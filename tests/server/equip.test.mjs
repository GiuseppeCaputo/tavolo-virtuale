import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = await import('../../public/js/gioco/regole.js');
const sc = (o) => Object.assign({ ab: { for: 10, des: 14, cos: 12, int: 16, sag: 10, car: 10 }, prof: { armi: '', arm: '' }, ac: { mode: 'none' }, inv: { items: [] }, size: 'Media', classes: [{ n: 'Mago', lv: 1 }], priv: [] }, o);

test('competenza nelle armi dalle competenze della scheda', () => {
  const mago = sc({ prof: { armi: 'Armi semplici', arm: '' } });
  assert.equal(R.competenzaArma(mago, { n: 'Pugnale' }), true);
  assert.equal(R.competenzaArma(mago, { n: 'Spada lunga +1' }), false);
  assert.equal(R.competenzaArma(mago, { n: 'Dardo di fuoco' }), null);       // non è un'arma del manuale
  const ladro = sc({ prof: { armi: 'Armi semplici e armi da guerra con la proprietà accurata o leggera' } });
  assert.equal(R.competenzaArma(ladro, { n: 'Stocco', note: 'Accurata' }), true);
  assert.equal(R.competenzaArma(ladro, { n: 'Spada lunga', note: 'Versatile (1d10)' }), false);
  assert.equal(R.competenzaArma(sc({ prof: { armi: 'Armi semplici, spade lunghe, balestre a mano' } }), { n: 'Spada lunga' }), true);
  assert.equal(R.competenzaArma(sc(), { n: 'Spada lunga' }), null);           // scheda senza competenze: non si sa
  const pb = R.prof(mago);
  assert.equal(R.atkBonus(mago, { n: 'Spada lunga', ab: 'for', prof: true }), 0);
  assert.equal(R.atkBonus(mago, { n: 'Pugnale', ab: 'for', prof: true }), pb);
});
test('addestramento nelle armature e scudo', () => {
  const mago = sc({ prof: { armi: 'Armi semplici', arm: '' }, ac: { mode: 'medium', base: 14, arm: 'Corazza a scaglie', shield: true } });
  assert.deepEqual(R.senzaAddestramento(mago), { arm: true, scudo: true });
  assert.equal(R.disForDes(mago, 'des'), 'armatura senza addestramento');
  assert.equal(R.disForDes(mago, 'int'), '');
  assert.equal(R.acValue(mago), 16);                                          // 14 + Des 2, lo scudo non conta
  const chierico = sc({ prof: { armi: 'Armi semplici', arm: 'Armature leggere e medie; scudi' }, ac: { mode: 'medium', base: 14, shield: true } });
  assert.deepEqual(R.senzaAddestramento(chierico), { arm: false, scudo: false });
  assert.equal(R.acValue(chierico), 18);
});
test('Pesante, Ricarica, carico', () => {
  const s = sc({ ab: { for: 12, des: 14 } }), sp = { n: 'Spadone', note: 'Due mani, pesante', ab: 'for' };
  assert.equal(R.motivoPesante(s, sp), 'Pesante (For sotto 13)');
  assert.deepEqual(R.atkDisAuto(s, sp), ['Pesante (For sotto 13)']);
  assert.equal(R.motivoPesante(sc({ ab: { for: 13 } }), sp), '');
  assert.equal(R.motivoPesante(s, { n: 'Arco lungo', note: 'Due mani, munizioni (gittata 45/180; freccia), pesante' }), '');   // Des 14
  assert.equal(R.ricarica(s, { note: 'Leggera, munizioni (gittata 9/36; quadrello), ricarica' }), true);
  assert.equal(R.ricarica(sc({ featList: [{ n: 'Esperto di balestre' }] }), { note: 'ricarica' }), false);
  const c = sc({ ab: { for: 8 }, inv: { items: [{ n: 'Masso', w: 70, q: 1 }], noCoins: true } });     // capacità 60 kg
  assert.equal(R.velocitaCarico(c).max, 1.5);
  c.inv.items[0].w = 130; assert.equal(R.velocitaCarico(c).max, 0);
  c.inv.items[0].w = 50; assert.equal(R.velocitaCarico(c), null);
  R.OPZ.carico = false; c.inv.items[0].w = 130; assert.equal(R.velocitaCarico(c), null); R.OPZ.carico = true;
});
test('attaccare chi non vedi (blocco 6)', async () => {
  const K = await import('../../public/js/gioco/condregole.js');
  const a = { id: 'a', conds: {} }, b = { id: 'b', conds: {} };
  K.setNonVede((x, y) => (x.id === 'a' && y.id === 'b' ? 'al buio' : ''));
  let r = K.condAttacco(a, b, 9);
  assert.deepEqual(r.dis, ['non vedi il bersaglio (al buio)']); assert.deepEqual(r.adv, []);
  r = K.condAttacco(b, a, 9); assert.deepEqual(r.adv, ['il bersaglio non ti vede (al buio)']);
  b.conds = { invisibile: true }; r = K.condAttacco(a, b, 9);       // già contato da Invisibile: niente doppione
  assert.ok(!r.dis.some(x => x.startsWith('non vedi')));
  K.setNonVede(null);
});
