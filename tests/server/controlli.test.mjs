// Prove delle funzioni del server (functions/controlli.js): tiri di dado e spostamenti dei giocatori.
// Usa un database finto con la stessa forma di firebase-admin, quindi non serve nessun emulatore.
// Uso: cd tests && node --test server/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tira, muovi } from '../../functions/controlli.js';

function nuovoDb() {
  const D = {};
  const snap = p => ({ exists: p in D, data: () => JSON.parse(JSON.stringify(D[p])), id: p.split('/').pop() });
  let n = 0;
  const upd = (o, d) => { for (const k in d) { if (k.includes('.')) { const [a, b] = k.split('.'); o[a] = o[a] || {}; o[a][b] = d[k]; } else o[k] = d[k]; } };
  const db = {
    doc: p => ({ get: async () => snap(p), update: async o => { if (!(p in D)) throw new Error('nf'); upd(D[p], o); }, set: async o => { D[p] = o; } }),
    collection: c => ({
      get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && k.split('/').length === c.split('/').length + 1).map(snap) }),
      doc: () => { const id = 'r' + (++n), p = c + '/' + id; return { id, set: async o => { D[p] = o; } }; },
    }),
  };
  D['tables/T'] = { name: 'Cripta', active: 'S1' };
  D['tables/T/members/gm'] = { role: 'gm', name: 'Giuseppe' };
  D['tables/T/members/p1'] = { role: 'player', name: 'Marco' };
  D['tables/T/tokens/marco'] = { name: 'Marco', x: 2, y: 2, size: 1, owner: 'p1', scene: 'S1' };
  D['tables/T/tokens/eroe'] = { name: 'Eroe', x: 1, y: 1, size: 1, owner: 'p1', scene: '*', pos: { S0: { x: 9, y: 9 } } };
  D['tables/T/tokens/altra'] = { name: 'Altra', x: 1, y: 1, size: 1, owner: 'p1', scene: 'S2' };
  D['tables/T/tokens/grosso'] = { name: 'Grosso', x: 8, y: 8, size: 2, owner: 'p1', scene: 'S1' };
  D['tables/T/tokens/orco'] = { name: 'Orco', x: 5, y: 5, size: 1, owner: '', scene: 'S1' };
  D['tables/T/tokens/gatto'] = { name: 'Gatto', x: 2, y: 2, size: 1, owner: 'p1', scene: 'S1', carry: 'marco' };
  D['tables/T/gmTokens/folletto'] = { name: 'Folletto', x: 1, y: 1, size: 1, owner: '', scene: '*', carry: 'eroe', hidden: true };
  D['tables/T/tokens/sasso'] = { name: 'Sasso', x: 0, y: 0, size: 1, owner: '', scene: 'S2', carry: 'eroe' };
  D['tables/T/scenes/S1/props/cassa'] = { k: 'cassa', x: 175, y: 125, rot: 0, s: 1 };     // casella (3,2)
  return { db, D };
}
const rnd = n => n;      // dadi truccati: sempre il massimo
const errore = async (f, code) => { await assert.rejects(f, e => { assert.equal(e.code, code); return true; }); };

test('tiri di dado', async () => {
  const { db, D } = nuovoDb();
  const r = await tira(db, 'p1', { tid: 'T', formula: '1d20+5', label: 'Attacco' }, rnd);
  assert.equal(r.total, 25); assert.equal(r.name, 'Marco'); assert.equal(r.crit, 'max');
  const s = await tira(db, 'p1', { tid: 'T', formula: '2d6', label: 'Furtività', secret: true }, rnd);
  assert.equal(s.secret, true); assert.equal(s.total, 12); assert.ok(s.stub, 'segnaposto pubblico');
  const ph = D['tables/T/rolls/' + s.stub];
  assert.equal(ph.total, null); assert.equal(ph.label, ''); assert.equal(ph.hid, true, 'il segnaposto non dice né il risultato né il motivo');
  assert.equal(D['tables/T/gmRolls/' + s.id].by, 'p1');
  const g = await tira(db, 'gm', { tid: 'T', formula: '4d6kh3', secret: true }, rnd);
  assert.equal(g.total, 18); assert.equal(g.secret, true);
  const vant = await tira(db, 'p1', { tid: 'T', formula: '2d20kh1+3' }, rnd);
  assert.equal(vant.total, 23);
  assert.equal(Object.keys(D).filter(k => k.includes('/rolls/')).length, 3);      // 2 pubblici + 1 segnaposto
  assert.equal(Object.keys(D).filter(k => k.includes('/gmRolls/')).length, 2);
  // iniziativa: solo per la propria pedina (il Master per tutte)
  const i1 = await tira(db, 'p1', { tid: 'T', formula: '1d20+2', label: 'Iniziativa', ini: 'marco' }, rnd);
  assert.equal(i1.ini, 'marco');
  await errore(() => tira(db, 'p1', { tid: 'T', formula: '1d20', ini: 'orco' }, rnd), 'permission-denied');
  await errore(() => tira(db, 'p1', { tid: 'T', formula: '1d20', ini: 'nessuna' }, rnd), 'not-found');
  await errore(() => tira(db, 'p1', { tid: 'T', formula: '1d20', ini: '../x' }, rnd), 'invalid-argument');
  assert.equal((await tira(db, 'gm', { tid: 'T', formula: '1d20', ini: 'orco' }, rnd)).ini, 'orco');
  await errore(() => tira(db, 'p1', { tid: 'T', formula: 'ciao' }, rnd), 'invalid-argument');
  await errore(() => tira(db, 'p1', { tid: 'T', formula: '100d6+100d6+100d6' }, rnd), 'invalid-argument');
  await errore(() => tira(db, 'x', { tid: 'T', formula: '1d20' }, rnd), 'permission-denied');
  await errore(() => tira(db, undefined, { tid: 'T', formula: '1d20' }, rnd), 'unauthenticated');
});

test('spostamenti dei giocatori', async () => {
  const { db, D } = nuovoDb();
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 2, y: 3 }), { x: 2, y: 3 });
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 3, y: 2 }), 'failed-precondition');      // sulla cassa
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'orco', x: 6, y: 6 }), 'permission-denied');        // non è sua
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 30, y: 2 }), 'out-of-range');
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 1.5, y: 2 }), 'invalid-argument');
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'altra', x: 2, y: 2 }), 'failed-precondition');     // altra scena
  assert.deepEqual(await muovi(db, 'gm', { tid: 'T', id: 'orco', x: 3, y: 2 }), { x: 3, y: 2 });          // il Master può
  await muovi(db, 'p1', { tid: 'T', id: 'eroe', x: 4, y: 4 });
  assert.deepEqual(D['tables/T/tokens/eroe'].pos.S1, { x: 4, y: 4 }, 'pedina in tutte le scene: posizione per scena');
});

test('in spalla: chi è portato segue chi lo porta', async () => {
  const { db, D } = nuovoDb();
  await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 4, y: 3 });
  assert.equal(D['tables/T/tokens/gatto'].x, 4); assert.equal(D['tables/T/tokens/gatto'].y, 3);
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'gatto', x: 6, y: 6 }), 'failed-precondition');     // lo porta Marco
  await muovi(db, 'p1', { tid: 'T', id: 'eroe', x: 5, y: 5 });
  assert.deepEqual(D['tables/T/gmTokens/folletto'].pos.S1, { x: 5, y: 5 }, 'anche le pedine nascoste in spalla');
  assert.equal(D['tables/T/tokens/sasso'].x, 0, 'una pedina di un\'altra scena non si muove');
  delete D['tables/T/tokens/marco'];
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'gatto', x: 6, y: 6 }), { x: 6, y: 6 });         // portatore sparito: torna libera
});

test('nebbia: niente pedine dei giocatori sulle caselle coperte', async () => {
  const { db, D } = nuovoDb();
  D['tables/T/scenes/S1/fog/main'] = { on: true, cells: ['2,2', '2,3', '4,4', '8,8', '9,8', '8,9'] };
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 2, y: 3 }), { x: 2, y: 3 });           // rivelata
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 6, y: 6 }), 'failed-precondition');      // coperta
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'grosso', x: 8, y: 8 }), 'failed-precondition');     // 2×2: (9,9) coperta
  D['tables/T/scenes/S1/fog/main'].cells.push('9,9');
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'grosso', x: 8, y: 8 }), { x: 8, y: 8 });
  assert.deepEqual(await muovi(db, 'gm', { tid: 'T', id: 'orco', x: 6, y: 6 }), { x: 6, y: 6 });          // il Master sì
  D['tables/T/scenes/S1/fog/main'].on = false;
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 6, y: 7 }), { x: 6, y: 7 });          // nebbia spenta
});
