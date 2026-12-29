// Blocco 2: effetti a tempo e TS ripetuti (public/js/gioco/condregole.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { voceFine, testoFine, passoEffetti, caEffetti, fineDaTesto } from '../../public/js/gioco/condregole.js';

test('voci e testi', () => {
  assert.deepEqual(voceFine('a', 'avvelenato', 'ts', { ab: 'cos', cd: 13, k: 'K1' }), { k: 'K1', c: 'avvelenato', ts: 'cos', cd: 13, q: 'f' });
  assert.equal(testoFine(voceFine('a', 'avvelenato', 'ts', { ab: 'cos', cd: 13 })), 'TS Cos CD 13 a fine turno');
  assert.equal(testoFine(voceFine('a', 'stordito', 'is', { di: 'm' }), id => id === 'm' ? 'Shu' : ''), "finisce all'inizio del prossimo turno di Shu");
  assert.equal(voceFine('a', 'prono', 'ts', { ab: 'xx', cd: 10 }), null);
  assert.equal(voceFine('a', 'prono', ''), null);
  assert.equal(caEffetti({ ef: { d: { scudo: { ca: 5 } } } }), 5);
  assert.equal(fineDaTesto('Il bersaglio ripete il tiro salvezza alla fine di ciascuno dei suoi turni'), 'ts');
  assert.equal(fineDaTesto("Stordito fino all'inizio del tuo prossimo turno"), 'is');
});
test('fine del prossimo turno: non quello in cui è stata messa', () => {
  const t = { id: 'a', name: 'Aldo', conds: { avvelenato: 1 }, ef: { d: { avvelenato: voceFine('a', 'avvelenato', 'ft', { k: 'K1' }) } } };
  let o = passoEffetti(t, ['a'], ['b'], 'K1', 'K2', true);       // finisce il turno di Aldo in cui l'ha presa: resta
  assert.deepEqual(o.tolte, []);
  o = passoEffetti(t, ['a'], ['b'], 'K5', 'K6', true);           // il turno dopo: finisce
  assert.deepEqual(o.tolte, ['avvelenato']); assert.match(o.fatti[0], /non è più Avvelenato/);
});
test('Scudo: finisce all\'inizio del prossimo turno di chi lo lancia', () => {
  const t = { id: 'a', name: 'Zelda', ef: { d: { scudo: { ca: 5, fino: 'i', di: 'a', k: 'K1', da: 'Scudo' } } } };
  assert.deepEqual(passoEffetti(t, ['g'], ['b'], 'K1', 'K2', true).fatti, []);
  const o = passoEffetti(t, ['b'], ['a'], 'K2', 'K3', true);
  assert.deepEqual(o.d, {}); assert.match(o.fatti[0], /Scudo finito \(CA −5\)/);
});
test('TS ripetuti: il giocatore lo deve tirare, il mostro lo tira il gioco', () => {
  const v = voceFine('a', 'paralizzato', 'ts', { ab: 'sag', cd: 15, k: 'K1' });
  const pg = passoEffetti({ id: 'a', ef: { d: { paralizzato: v } } }, ['a'], ['b'], 'K1', 'K2', true);
  assert.deepEqual(pg.tsPg, ['paralizzato']); assert.equal(pg.d.paralizzato.att, 'K2');
  const mo = passoEffetti({ id: 'g', ef: { d: { paralizzato: v } } }, ['g'], ['b'], 'K1', 'K2', false);
  assert.deepEqual(mo.tsMostro, ['paralizzato']);
  assert.deepEqual(passoEffetti({ id: 'a', ef: { d: { paralizzato: v } } }, ['x'], ['b'], 'K1', 'K2', true).tsPg, [], 'non è il suo turno');
});
test('1 minuto: 10 round', () => {
  let t = { id: 'a', ef: { d: { avvelenato: Object.assign(voceFine('a', 'avvelenato', 'm1'), { k: 'K0' }) } } };
  for (let i = 1; i <= 9; i++) { const o = passoEffetti(t, ['x'], ['a'], 'P' + i, 'R' + i, true); assert.deepEqual(o.tolte, []); t = { id: 'a', ef: { d: o.d } }; }
  assert.equal(t.ef.d.avvelenato.r, 1);
  assert.deepEqual(passoEffetti(t, ['x'], ['a'], 'P10', 'R10', true).tolte, ['avvelenato']);
});
test('Spaventato e Affascinato con la fonte; Accecato e Assordato nel tiro', async () => {
  const { setVede, spaventatoAttivo, nonAttacca, notaSensi, condProva, condAttacco } = await import('../../public/js/gioco/condregole.js');
  const pg = { id: 'a', conds: { spaventato: 1 }, ef: { d: { spaventato: { c: 'spaventato', fo: 'g' } } } };
  let vede = true; setVede(() => vede);
  assert.equal(spaventatoAttivo(pg), true); assert.equal(condProva(pg), 'Spaventato');
  assert.ok(condAttacco(pg, { id: 'x' }, 5).dis.some(m => /Spaventato/.test(m)));
  vede = false;
  assert.equal(spaventatoAttivo(pg), false, 'non vede la fonte: niente svantaggio'); assert.equal(condProva(pg), '');
  assert.equal(spaventatoAttivo({ conds: { spaventato: 1 } }), true, 'senza fonte segnata: come prima');
  setVede(null);
  const af = { conds: { affascinato: 1 }, ef: { d: { affascinato: { c: 'affascinato', fo: 'g' } } } };
  assert.equal(nonAttacca(af, { id: 'g' }), true); assert.equal(nonAttacca(af, { id: 'h' }), false);
  assert.match(notaSensi({ conds: { accecato: 1, assordato: 1 } }), /vista.*udito/);
  assert.equal(notaSensi({ conds: {} }), '');
});
test('incantesimi: TS ripetuto dal testo, durata in round, condizione legata', async () => {
  const { fineDaTesto, roundDurata, chiaveInc, voceFine } = await import('../../public/js/gioco/condregole.js');
  assert.equal(fineDaTesto("Alla fine\ndi ogni suo turno, il bersaglio ripete il tiro salvezza e, se lo supera, termina l'incantesimo su di sé."), 'ts');
  assert.equal(fineDaTesto('Per la durata, il bersaglio effettua un tiro salvezza su Saggezza alla fine di ogni suo turno.'), 'ts');
  assert.equal(roundDurata('Concentrazione, fino a 1 minuto'), 10); assert.equal(roundDurata('1 round'), 1);
  assert.equal(roundDurata('10 minuti'), 100); assert.equal(roundDurata('1 ora'), 600); assert.equal(roundDurata('Istantanea'), 0); assert.equal(roundDurata('8 ore'), 0);
  assert.equal(chiaveInc('Blocca persone'), 'incbloccapersone');
  assert.deepEqual(voceFine('b', 'paralizzato', '', { lg: { t: 'm', k: 'incbloccapersone' } }).lg, { t: 'm', k: 'incbloccapersone' });
});
