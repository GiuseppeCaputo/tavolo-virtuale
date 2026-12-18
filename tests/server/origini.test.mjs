// Dati della creazione guidata (public/data/origini_it.json) coerenti con il resto: classi, abilità, talenti,
// oggetti del catalogo dell'equipaggiamento e incantesimi del catalogo
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../../public/js/gioco/regole.js';

const J = f => JSON.parse(fs.readFileSync(new URL('../../public/data/' + f, import.meta.url)));
const O = J('origini_it.json'), EQ = J('equipaggiamento_it.json'), INC = J('incantesimi_it.json').incantesimi;
const SK = new Set(R.SKILLS.map(s => s[0]));
const oggetti = new Set([].concat(EQ.oggetti.map(o => o.n), EQ.armi.map(o => o.n), EQ.armature.map(o => o.n), EQ.dotazioni.map(o => o.n)));
const LIBERI = /^(Libro|Veste|Libro degli incantesimi|Strumento)/;   // senza un oggetto preciso nel catalogo
const inc = n => INC.find(x => x.n.toLowerCase() === n.toLowerCase());

test('classi: tutte e 12, abilità valide, equipaggiamento nel catalogo', () => {
  assert.deepEqual(Object.keys(O.classi).sort(), Object.keys(R.CLASSES).sort());
  for (const [n, c] of Object.entries(O.classi)) {
    assert.ok(c.sk.length >= c.skN && c.sk.every(k => SK.has(k)), n + ': abilità');
    for (const op of c.eq) for (const [o] of op.items || []) assert.ok(oggetti.has(o) || LIBERI.test(o), n + ': ' + o);
    if (c.lista) {
      assert.ok(INC.filter(x => x.cl.includes(c.lista) && x.lv === 0).length >= (c.trucchetti[0] + 1) || !c.trucchetti[0], n + ': trucchetti');
      assert.ok(INC.filter(x => x.cl.includes(c.lista) && x.lv === 1).length >= c.prep[0], n + ': incantesimi');
      assert.equal(c.prep.length, 20); assert.equal(c.trucchetti.length, 20);
    }
  }
});

test('background: abilità, talenti ed equipaggiamento esistono', () => {
  const tal = new Set(O.talenti.map(t => t.n));
  for (const b of O.background) {
    assert.equal(b.car.length, 3); assert.ok(b.sk.every(k => SK.has(k)), b.n); assert.ok(tal.has(b.talento), b.n + ': ' + b.talento);
    for (const [o] of b.eq) assert.ok(oggetti.has(o) || LIBERI.test(o), b.n + ': ' + o);
  }
});

test('specie: gli incantesimi dei lignaggi sono nel catalogo', () => {
  assert.equal(O.specie.length, 9);
  for (const s of O.specie) for (const o of (s.scelta || {}).opz || []) {
    const x = o[2] || {};
    for (const n of [].concat(x.inc || [], x.inc3 || [], x.inc5 || [])) assert.ok(inc(n), s.n + ' ' + o[0] + ': ' + n);
  }
});

test('consigli per chi inizia: caratteristiche, abilità e incantesimi validi', () => {
  for (const [n, c] of Object.entries(O.classi)) {
    assert.deepEqual([...c.cons.ord].sort(), ['car', 'cos', 'des', 'for', 'int', 'sag'], n);
    assert.ok(c.cons.sk.every(k => c.sk.includes(k)), n + ': abilità consigliate tra quelle della classe');
    for (const x of c.cons.tr) assert.ok(inc(x) && inc(x).lv === 0 && inc(x).cl.includes(c.lista), n + ': ' + x);
    for (const x of c.cons.inc) assert.ok(inc(x) && inc(x).lv === 1 && inc(x).cl.includes(c.lista), n + ': ' + x);
    if (c.trucchetti) assert.ok(c.cons.tr.length <= c.trucchetti[0] + 1 && c.cons.inc.length <= c.prep[0], n);
  }
});

const LIV = J('livelli_it.json');
test('livelli: privilegi dall\'SRD per ogni classe, sottoclassi, incantesimi delle sottoclassi nel catalogo', () => {
  assert.deepEqual(Object.keys(LIV.classi).sort(), Object.keys(R.CLASSES).sort());
  for (const [n, c] of Object.entries(LIV.classi)) {
    assert.ok(c.priv.length >= 9 && c.priv.every(p => p.lv >= 1 && p.lv <= 20 && p.n && p.d.length > 30), n + ': privilegi');
    assert.ok(c.priv.some(p => p.lv === 3 && /^Sottoclasse/.test(p.n)), n + ': sottoclasse al 3°');
    assert.ok(c.sub && c.sub.n && c.sub.priv.length >= 4 && c.sub.priv.every(p => p.d.length > 30), n + ': ' + (c.sub || {}).n);
    for (const l of Object.values(c.sub.inc || {})) for (const x of l) assert.ok(inc(x), n + ' ' + c.sub.n + ': ' + x);
    for (const t of Object.values(c.sub.terre || {})) for (const l of Object.values(t)) for (const x of l) assert.ok(inc(x), n + ' terra: ' + x);
    assert.ok(c.asi.includes(4) && c.req.length >= 1);
  }
  const t = LIV.talenti.map(x => x.n);
  for (const x of ['Aumento dei punteggi di caratteristica', 'Lottatore', 'Difesa', 'Tiro', 'Dono del fato']) assert.ok(t.includes(x), x);
});
