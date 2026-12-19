// Condizioni (regole 2024, SRD 5.2.1): effetti sui tiri calcolati da public/js/gioco/condizioni.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../../public/js/gioco/condregole.js';

const T = (...c) => ({ conds: Object.fromEntries(c.map(x => [x, 1])) });
test('attacchi: condizioni di chi attacca e del bersaglio', () => {
  assert.deepEqual(K.condAttacco(T('avvelenato'), T(), 1.5).dis, ['Avvelenato']);
  assert.deepEqual(K.condAttacco(T('invisibile'), T('accecato'), 9).adv, ['Invisibile', 'Accecato (bersaglio)']);
  assert.deepEqual(K.condAttacco(T(), T('invisibile'), 1.5).dis, ['Invisibile (bersaglio)']);
  const prono = T('prono');
  assert.equal(K.condAttacco(T(), prono, 1.5).adv.length, 1); assert.equal(K.condAttacco(T(), prono, 9).dis.length, 1);
  assert.equal(K.condAttacco(T(), T('paralizzato'), 1.5).crit, 'Paralizzato');
  assert.equal(K.condAttacco(T(), T('paralizzato'), 3).crit, '', 'il critico automatico solo entro 1,5 m');
  assert.equal(K.condAttacco(T(), { scond: { privo: 1 } }, 1.5).crit, 'Privo di sensi', 'anche le condizioni segrete');
  assert.deepEqual(K.condAttacco(T('trattenuto'), T('trattenuto'), 1.5), { adv: ['Trattenuto (bersaglio)'], dis: ['Trattenuto'], crit: '' });
});
test('tiri salvezza, prove, iniziativa, velocità, azioni', () => {
  assert.deepEqual(K.condTs(T('stordito'), 'des'), { fail: 'Stordito' }); assert.deepEqual(K.condTs(T('stordito'), 'sag'), {});
  assert.deepEqual(K.condTs(T('trattenuto'), 'des'), { dis: 'Trattenuto' });
  assert.equal(K.condProva(T('spaventato')), 'Spaventato'); assert.equal(K.condProva(T('prono')), '');
  assert.deepEqual(K.condIni(T('invisibile')), { adv: 'Invisibile', dis: '' }); assert.equal(K.condIni(T('paralizzato')).dis, 'Paralizzato');
  assert.equal(K.fermo(T('afferrato')), 'Afferrato'); assert.equal(K.fermo(T('prono')), '');
  assert.equal(K.incapacitato(T('stordito')), 'Stordito'); assert.equal(K.incapacitato(T('avvelenato')), '');
  assert.ok(K.resisteTutto(T('pietrificato')));
  assert.equal(K.somma(1, -1), 0); assert.equal(K.somma(1, 1, 0), 1); assert.equal(K.somma(0, -1), -1);
});

test('tiri contro la morte: danni a 0 PF, critico, morte istantanea, cure', () => {
  const pg = (hp, ds) => ({ name: 'Ndrugno', hp, maxHp: 30, ds });
  assert.deepEqual(K.esitoPf(pg(0), -4)[0], { ds: { s: 0, f: 1 } });
  assert.deepEqual(K.esitoPf(pg(0, { s: 1, f: 1 }), -9, true)[0], { ds: { s: 1, f: 3 } });
  assert.deepEqual(K.esitoPf(pg(10), 0)[0], {}, 'scendere a 0 non è un fallimento');
  assert.deepEqual(K.esitoPf(pg(10), 0, false)[0], {});
  assert.deepEqual(K.esitoPf({ hp: 10, maxHp: 30 }, 0)[0], {});
  const m = K.esitoPf(pg(10), 0); assert.equal(m[1], null);
  // 45 danni con 10 PF: ne avanzano 35 ≥ 30 → morte istantanea (chi chiama passa a = 0 e il danno vero)
  assert.deepEqual(K.esitoPf(pg(10), -35)[0], { ds: { s: 0, f: 3 } });
  assert.deepEqual(K.esitoPf(pg(0, { s: 2, f: 1 }), 5)[0], { ds: { s: 0, f: 0 } });
  assert.deepEqual(K.esitoPf({ hp: 0, maxHp: 30, mon: 'orco' }, 0)[0], {}, 'i mostri no');
});

test('afferrato e padronanze sui tiri per colpire', () => {
  const g = { id: 'g', conds: { afferrato: 1 }, af: 'p' };
  assert.deepEqual(K.condAttacco(g, { id: 'p' }, 1.5).dis, [], 'contro chi lo tiene: normale');
  assert.deepEqual(K.condAttacco(g, { id: 'o' }, 1.5).dis, ['Afferrato (non attacchi chi ti tiene)']);
  assert.deepEqual(K.condAttacco({ id: 'g', ef: { fiacca: 'p' } }, { id: 'p' }, 1.5).dis, ['Fiaccato']);
  assert.deepEqual(K.condAttacco({ id: 'p' }, { id: 'g', ef: { vessa: { src: 'p', n: 0 } } }, 1.5).adv, ['Vessazione']);
  assert.deepEqual(K.condAttacco({ id: 'x' }, { id: 'g', ef: { vessa: { src: 'p', n: 0 } } }, 1.5).adv, []);
  assert.deepEqual(K.condAttacco({ id: 'x' }, { id: 'p', st: { difendi: true } }, 1.5).dis, ['Difendi (bersaglio)']);
  assert.deepEqual(K.condAttacco({ id: 'x' }, { id: 'p', st: { difendi: true }, conds: { afferrato: 1 } }, 1.5).dis, [], 'Difendi non vale con velocità 0');
});
