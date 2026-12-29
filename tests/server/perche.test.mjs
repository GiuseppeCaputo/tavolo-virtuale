// Il perché dei tiri (public/js/gioco/perche.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { notaTiro } from '../../public/js/gioco/perche.js';

test('vantaggio, svantaggio e il loro annullarsi', () => {
  assert.equal(notaTiro({}), '');
  assert.equal(notaTiro({ contro: ['Avvelenato', ''] }), 'Svantaggio: Avvelenato');
  assert.equal(notaTiro({ scelto: 1, pro: ['Ira'] }), 'Vantaggio: scelto, Ira');
  assert.equal(notaTiro({ pro: ['Invisibile'], contro: ['Prono'] }), 'Vantaggio (Invisibile) e svantaggio (Prono) si annullano');
  assert.equal(notaTiro({ contro: ['Avvelenato', 'Avvelenato'] }), 'Svantaggio: Avvelenato', 'i motivi uguali una volta sola');
});
test('Indebolimento, copertura e lunghezza', () => {
  assert.equal(notaTiro({ x: 2, altro: ['Mezza copertura: CA +2'] }), 'Indebolimento 2: −4 · Mezza copertura: CA +2');
  assert.ok(notaTiro({ contro: ['x'.repeat(300)] }).length <= 140);
});
