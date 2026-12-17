// Valori dedotti dalla scheda compilata a mano (public/js/gioco/regole.js): quello che le regole fissano non va riscritto
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../public/js/gioco/regole.js';

const scheda = o => Object.assign(R.blankSheet('Prova'), o);

test('caratteristica da incantatore: dalla scheda, se no dalla classe', () => {
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'Mago', lv: 5 }] })), 'int');
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'maga', lv: 5 }] })), 'int');
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'Wizard', lv: 5 }] })), 'int');
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'Guerriero', lv: 3 }, { n: 'Chierico', lv: 1 }] })), 'sag');
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'Guerriero', sub: 'Cavaliere mistico', lv: 3 }] })), 'int');
  assert.equal(R.spellAb(scheda({ classes: [{ n: 'Barbaro', lv: 3 }] })), '');
  const s = scheda({ classes: [{ n: 'Mago', lv: 5 }], ab: { for: 10, des: 14, cos: 14, int: 18, sag: 12, car: 10 } });
  assert.equal(R.spellAtk(s), 7); assert.equal(R.spellDC(s), 15); assert.ok(R.spellAbAuto(s));
  s.spell.ab = 'car'; assert.equal(R.spellAtk(s), 3); assert.ok(!R.spellAbAuto(s));
});

test('tiri salvezza: senza nessuna competenza segnata, quelli della prima classe', () => {
  const s = scheda({ classes: [{ n: 'Mago', lv: 1 }] });
  assert.ok(R.svProf(s, 'int') && R.svProf(s, 'sag') && !R.svProf(s, 'for'));
  s.sv = { des: true }; assert.ok(R.svProf(s, 'des') && !R.svProf(s, 'int'));
});

test('dado vita dalla classe', () => {
  assert.equal(R.hpMax(scheda({ classes: [{ n: 'Barbaro', lv: 1, hd: 8 }], ab: { cos: 10 } })), 12);
});

test('caratteristica degli attacchi scritti a mano', () => {
  assert.equal(R.atkAb({ note: 'Accurata, leggera' }), 'acc');
  assert.equal(R.atkAb({ note: 'Due mani, munizioni (gittata 24/96; freccia)' }), 'des');
  assert.equal(R.atkAb({}), 'for');
  assert.equal(R.atkAb({ ab: '' }), '');
});
