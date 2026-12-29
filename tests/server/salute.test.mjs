// Blocco 1, Salute: PF temporanei, privo di sensi a 0 PF, immunità alle condizioni (public/js/gioco/condregole.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { regolePf, immuneCond } from '../../public/js/gioco/condregole.js';

const pg = (o = {}) => Object.assign({ name: 'Aldo', hp: 20, maxHp: 30, conds: {} }, o);
test('i PF temporanei si perdono per primi', () => {
  let r = regolePf(pg({ thp: 5 }), 12);                     // 8 danni: 5 ai temporanei, 3 ai PF
  assert.equal(r.a, 17); assert.equal(r.extra.thp, 0); assert.match(r.frasi[0], /5 danni assorbiti/);
  r = regolePf(pg({ thp: 10 }), 16);                        // 4 danni: tutti ai temporanei
  assert.equal(r.a, 20); assert.equal(r.extra.thp, 6); assert.match(r.frasi[0], /ne restano 6/);
  r = regolePf(pg({ thp: 5 }), 25);                         // una cura non li tocca
  assert.equal(r.a, 25); assert.equal(r.extra.thp, undefined);
  r = regolePf(pg({ hp: 4, thp: 3 }), -20);                 // danno oltre lo 0: il resto sotto lo 0 (morte istantanea)
  assert.equal(r.a, -17);
});
test('a 0 PF: privo di sensi e prono; curato non è più privo di sensi', () => {
  let r = regolePf(pg({ hp: 5 }), -3, { svenire: true, pg: true });
  assert.deepEqual(r.extra.conds, { privo: 1, prono: 1 }); assert.match(r.frasi[0], /Privo di sensi e Prono/);
  r = regolePf(pg({ hp: 0, conds: { privo: 1, prono: 1, avvelenato: 1 } }), 4, { svenire: true, pg: true });
  assert.deepEqual(r.extra.conds, { prono: 1, avvelenato: 1 });
  assert.deepEqual(regolePf(pg({ hp: 5 }), 0, {}).extra, {}, 'regola spenta');
  assert.deepEqual(regolePf(pg({ hp: 5, mon: 'goblin-minion' }), 0, { svenire: true }).extra, {}, 'mostri e PNG del Master a 0 PF muoiono');
  assert.deepEqual(regolePf(pg({ hp: 0, conds: { privo: 1 } }), 0, { svenire: true, pg: true }).extra, {}, 'resta a 0: niente cambia');
});
test('immunità alle condizioni', () => {
  assert.equal(immuneCond({ st: { ic: 'spaventato,affascinato' } }, 'spaventato'), true);
  assert.equal(immuneCond({ st: { ic: 'spaventato' } }, 'prono'), false);
  const scheletro = { ic: 'Indebolimento, Avvelenato' };
  assert.equal(immuneCond({ mon: 'skeleton' }, 'avvelenato', scheletro), true);
  assert.equal(immuneCond({ mon: 'skeleton' }, 'prono', scheletro), false);
  assert.equal(immuneCond({ mon: 'x' }, 'prono', null), false);
});
