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
