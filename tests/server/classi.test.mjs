import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = await import('../../public/js/gioco/regole.js');
const sc = (o) => Object.assign({ ab: { for: 18, des: 14, cos: 16, int: 8, sag: 12, car: 10 }, prof: {}, ac: { mode: 'none' }, inv: { items: [] }, size: 'Media', featList: [], attivi: {}, atk: [] }, o);

test('Colpo brutale: niente vantaggio, +1d10 (2d10 al 17), effetti per livello', () => {
  const s = sc({ classes: [{ n: 'Barbaro', lv: 9 }], featList: [{ n: 'Colpo brutale' }, { n: 'Attacco irruento' }], attivi: { irruento: true, brutale: 'spinta' } });
  const w = { n: 'Ascia bipenne', ab: 'for', dmg: '1d12', addMod: true, prof: true };
  assert.equal(R.atkAdvAuto(s, w), 0);
  assert.match(R.dmgFormula(s, w), /\+1d10/);
  assert.deepEqual(R.effettiBrutali(s).map(e => e[0]), ['spinta', 'tendini']);
  s.classes[0].lv = 17; assert.match(R.dmgFormula(s, w), /\+2d10/); assert.equal(R.effettiBrutali(s).length, 4);
  delete s.attivi.brutale; assert.equal(R.atkAdvAuto(s, w), 1); assert.doesNotMatch(R.dmgFormula(s, w), /d10/);
  R.OPZ.barbaro = false; s.attivi.brutale = 'spinta'; assert.equal(R.atkAdvAuto(s, w), 1); R.OPZ.barbaro = true;
});
test('Potenza indomabile: il d20 vale almeno For − bonus', () => {
  const s = sc({ classes: [{ n: 'Barbaro', lv: 18 }], featList: [{ n: 'Potenza indomabile' }], ab: { for: 20 } });
  assert.equal(R.minForza(s, 'for', 9), 11); assert.equal(R.minForza(s, 'des', 2), 0);
  assert.equal(R.d20(9, 0, 0, R.minForza(s, 'for', 9)), '1d20m11+9');
});
test('Monaco: raffica, colpo senz\'armi, Elusione e Autorigenerazione sulla pedina', () => {
  const s = sc({ classes: [{ n: 'Monaco', lv: 10 }], featList: [{ n: 'Elusione' }, { n: 'Autorigenerazione' }, { n: 'Concentrazione superiore' }] });
  assert.equal(R.colpiRaffica(s), 3);
  assert.equal(R.colpoSenzArmi(s).n, 'Colpo senz\'armi');
  const st = R.datiPedina(s).st; assert.equal(st.el, true); assert.equal(st.ar, true);
  const g = sc({ classes: [{ n: 'Guerriero', lv: 13 }], attivi: { studiati: { id: 'gob', r: 2 } } });
  assert.equal(R.datiPedina(g).st.stud, 'gob');
});
test('Ladro: Colpo astuto toglie dadi, Mira ferma dà vantaggio, Inafferrabile sulla pedina', () => {
  const s = sc({ classes: [{ n: 'Ladro', lv: 14 }], featList: [{ n: 'Attacco furtivo' }, { n: 'Colpo astuto' }, { n: 'Colpo astuto migliorato' }, { n: 'Colpi infidi' }, { n: 'Mira ferma' }], attivi: { furtivo: true, astuto: 'veleno+offuscamento' } });
  const w = { n: 'Stocco', ab: 'acc', dmg: '1d8', addMod: true, prof: true, note: 'Accurata' };
  assert.equal(R.furtivoDadi(s), 7); assert.equal(R.costoAstuto(s), 4);
  assert.match(R.dmgFormula(s, w), /\+3d6/);
  assert.equal(R.effettiAstuti(s).length, 6); assert.equal(R.quantiAstuti(s), 2);
  assert.equal(R.cdAstuto(s), 8 + 2 + 5);
  s.attivi = { miraFerma: true }; assert.equal(R.atkAdvAuto(s, w), 1);
  const l = sc({ classes: [{ n: 'Ladro', lv: 18 }], featList: [{ n: 'Inafferrabile' }, { n: 'Elusione' }] });
  const st = R.datiPedina(l).st; assert.equal(st.inaf, true); assert.equal(st.el, true);
  R.OPZ.ladro = false; assert.equal(R.effettiAstuti(s).length, 0); R.OPZ.ladro = true;
});
test('promemoria 8c: Ispirazione, Bruciare, Marchio, Metamagia, Suppliche', () => {
  assert.equal(R.dadoIspirazione(sc({ classes: [{ n: 'Bardo', lv: 10 }] })), 'd10');
  assert.equal(R.dadiBruciare(sc({ classes: [{ n: 'Chierico', lv: 5 }], featList: [{ n: 'Bruciare i non morti' }], ab: { sag: 16 } })), '3d8');
  const rg = sc({ classes: [{ n: 'Ranger', lv: 17 }], featList: [{ n: 'Precisione del cacciatore' }], conc: 'Marchio del cacciatore' });
  assert.deepEqual(R.marchioCacciatore(rg), { d: '1d6', adv: true });
  const st = sc({ classes: [{ n: 'Stregone', lv: 3 }], featList: [{ n: 'Metamagia' }, { n: 'Incantesimo rapido' }, { n: 'Incantesimo intensificato' }] });
  const pf = { n: 'Palla di fuoco', lv: 3, kind: 'save', t: '1 azione', r: '45 m', f: '8d6', d: 'danni da fuoco' };
  assert.deepEqual(R.metamagiaPer(st, pf).map(m => m[0]), ['intensificato', 'rapido']);
  assert.equal(R.metamagiaPer(sc({ classes: [{ n: 'Stregone', lv: 3 }], featList: [{ n: 'Metamagia' }] }), pf).length, 7);
  const wl = sc({ classes: [{ n: 'Warlock', lv: 5 }], ab: { car: 18 }, featList: [{ n: 'Deflagrazione agonizzante' }, { n: 'Mente aliena', d: 'Puoi lanciare Individuazione dei pensieri senza slot.' }] });
  assert.deepEqual(R.supplichePer(wl, { n: 'Deflagrazione occulta', lv: 0, kind: 'atk', f: '1d10' }).map(x => x[0]), ['Deflagrazione agonizzante']);
  assert.deepEqual(R.supplichePer(wl, { n: 'Individuazione dei pensieri', lv: 2 }).map(x => x[0]), ['Mente aliena']);
});
