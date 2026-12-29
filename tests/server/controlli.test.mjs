// Prove delle funzioni del server (functions/controlli.js): tiri di dado e spostamenti dei giocatori.
// Usa un database finto con la stessa forma di firebase-admin, quindi non serve nessun emulatore.
// Uso: cd tests && node --test server/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tira, muovi, attacca } from '../../functions/controlli.js';
import { rollFormula } from '../../functions/logica.js';

function nuovoDb() {
  const D = {};
  const snap = p => ({ exists: p in D, data: () => JSON.parse(JSON.stringify(D[p])), id: p.split('/').pop() });
  let n = 0;
  const upd = (o, d) => { for (const k in d) { if (k.includes('.')) { const [a, b] = k.split('.'); o[a] = o[a] || {}; o[a][b] = d[k]; } else o[k] = d[k]; } };
  const db = {
    doc: p => ({ p, get: async () => snap(p), update: async o => { if (!(p in D)) throw new Error('nf'); upd(D[p], o); }, set: async o => { D[p] = o; } }),
    // scrittura in blocco: si applica tutta al commit (e se un documento manca non cambia niente)
    batch: () => { const ops = []; return { update: (r, o) => ops.push([r.p, o]), commit: async () => { if (ops.some(([p]) => !(p in D))) throw new Error('nf'); ops.forEach(([p, o]) => upd(D[p], o)); } }; },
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
  // gruppo «g1»: il nano di Marco con un gatto minuscolo sulla spalla e un folletto nascosto ai giocatori
  D['tables/T/tokens/nano'] = { name: 'Nano', x: 10, y: 4, size: 1, owner: 'p1', scene: 'S1', grp: 'g1' };
  D['tables/T/tokens/gatto'] = { name: 'Gatto', x: 10.5, y: 4, size: 0.5, owner: '', scene: 'S1', grp: 'g1' };
  D['tables/T/gmTokens/folletto'] = { name: 'Folletto', x: 11, y: 4, size: 1, owner: '', scene: '*', pos: { S1: { x: 11, y: 5 } }, grp: 'g1', hidden: true };
  D['tables/T/tokens/sasso'] = { name: 'Sasso', x: 0, y: 0, size: 1, owner: '', scene: 'S2', grp: 'g1' };
  D['tables/T/tokens/topo'] = { name: 'Topo', x: 12, y: 8, size: 0.5, owner: 'p1', scene: 'S1' };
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
  assert.equal(s.secret, true); assert.equal(s.total, 12); assert.ok(!s.stub, 'nessun segnaposto');
  assert.equal(Object.keys(D).filter(k => k.startsWith('tables/T/rolls/')).length, 1, 'gli altri non vedono niente del tiro segreto');
  assert.equal(D['tables/T/gmRolls/' + s.id].by, 'p1');
  const g = await tira(db, 'gm', { tid: 'T', formula: '4d6kh3', secret: true }, rnd);
  assert.equal(g.total, 18); assert.equal(g.secret, true);
  const vant = await tira(db, 'p1', { tid: 'T', formula: '2d20kh1+3', nota: '  Vantaggio:   Ira ' }, rnd);
  assert.equal(vant.total, 23); assert.equal(vant.nota, 'Vantaggio: Ira', 'il perché del tiro, ripulito');
  assert.equal((await tira(db, 'p1', { tid: 'T', formula: '1d4', nota: 'x'.repeat(500) }, rnd)).nota.length, 140);
  assert.equal(Object.keys(D).filter(k => k.includes('/rolls/')).length, 3);      // solo i 3 pubblici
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

test('dadi con un minimo (Combattere con armi possenti, Dote affidabile)', () => {
  const uno = () => 1, r = rollFormula('2d6m3+2', uno);
  assert.equal(r.total, 8); assert.deepEqual(r.parts[0].dice.map(d => [d.r, d.v]), [[1, 3], [1, 3]]);
  const d = rollFormula('1d20m10+4', uno); assert.equal(d.total, 14); assert.equal(d.crit, 'min', 'il d20 vero resta 1');
  assert.equal(rollFormula('1d6m3', () => 5).total, 5);
  assert.equal(rollFormula('1d4m9', uno).total, 4, 'il minimo non supera le facce');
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
  // percorso tracciato: le tappe restano sulla pedina (pp) per chi guarda; una tappa sulla cassa non va
  await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 4, y: 4, via: [[2, 4], [3, 5]] });
  assert.deepEqual(D['tables/T/tokens/marco'].pp, [2, 3, 2, 4, 3, 5, 4, 4]);
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 4, y: 3, via: [[3, 2]] }), 'failed-precondition');
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 4, y: 3, via: [[3, 'x']] }), 'invalid-argument');
  await muovi(db, 'p1', { tid: 'T', id: 'marco', x: 4, y: 3 });
  assert.deepEqual(D['tables/T/tokens/marco'].pp, [], 'senza tappe il percorso si svuota');
  // personaggio presente in tutte le scene: il percorso c'è lo stesso
  await muovi(db, 'p1', { tid: 'T', id: 'eroe', x: 6, y: 4, via: [[5, 5]] });
  assert.deepEqual(D['tables/T/tokens/eroe'].pp, [4, 4, 5, 5, 6, 4]);
});

test('gruppi e pedine minuscole', async () => {
  const { db, D } = nuovoDb();
  // il giocatore muove il gatto (non suo) perché nel gruppo c'è il suo nano: si muovono tutti di +1,+1
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'gatto', x: 11.5, y: 5 }), { x: 11.5, y: 5 });
  assert.deepEqual([D['tables/T/tokens/nano'].x, D['tables/T/tokens/nano'].y], [11, 5]);
  assert.deepEqual(D['tables/T/gmTokens/folletto'].pos.S1, { x: 12, y: 6 }, 'anche le pedine nascoste del gruppo');
  assert.equal(D['tables/T/tokens/sasso'].x, 0, 'una pedina del gruppo in un\'altra scena resta ferma');
  // un gruppo con pedine normali si sposta solo di caselle intere
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'gatto', x: 12, y: 5 }), 'invalid-argument');
  // il gruppo non entra se una delle pedine finirebbe sulla cassa (3,2)
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'nano', x: 2, y: 1 }), 'failed-precondition');   // il folletto finirebbe su (3,2)
  // pedina minuscola da sola: mezze caselle sì, ma non mezza dentro la cassa
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'topo', x: 6.5, y: 7.5 }), { x: 6.5, y: 7.5 });
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'topo', x: 3.5, y: 2.5 }), 'failed-precondition');
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'marco', x: 2.5, y: 2 }), 'invalid-argument');       // taglia 1: caselle intere
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'topo', x: 6.3, y: 7 }), 'invalid-argument');
  // nebbia: la pedina minuscola deve stare in caselle rivelate
  D['tables/T/scenes/S1/fog/main'] = { on: true, cells: ['6,7'] };
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'topo', x: 6, y: 7.5 }), { x: 6, y: 7.5 });
  assert.deepEqual(await muovi(db, 'p1', { tid: 'T', id: 'topo', x: 6.5, y: 7.5 }), { x: 6.5, y: 7.5 });     // sempre dentro (6,7)
  await errore(() => muovi(db, 'p1', { tid: 'T', id: 'topo', x: 7, y: 7.5 }), 'failed-precondition');      // (7,7) coperta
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

test('attacchi: tiro del server, in attesa del Master, solo nel proprio turno', async () => {
  const { db, D } = nuovoDb();
  const att = o => attacca(db, 'p1', Object.assign({ tid: 'T', da: 'marco', a: 'orco', bon: 5, arma: 'Spada lunga', kind: 'fendente', tipo: 'taglienti', dmg: '1d8+3' }, o), rnd);
  // nessun combattimento: il giocatore non può attaccare
  await errore(() => att(), 'failed-precondition');
  D['tables/T/scenes/S1/combat/main'] = { on: true, turn: 'e1', entries: [{ id: 'e1', toks: ['marco'] }, { id: 'e2', toks: ['orco'] }] };
  const decidi = () => Object.keys(D).filter(k => k.includes('/attacchi/')).forEach(k => { D[k].stato = 'mancato'; });
  const r = await att();
  // un attacco alla volta: finché il Master non risponde, non ne parte un altro
  await errore(() => att(), 'failed-precondition');
  await errore(() => attacca(db, 'gm', { tid: 'T', da: 'orco', a: 'marco' }, rnd), 'failed-precondition');
  decidi();
  assert.equal(r.d20, 20); assert.equal(r.tot, 25); assert.equal(r.crit, 'max'); assert.equal(r.stato, 'attesa');
  assert.equal(D['tables/T/attacchi/' + r.id].a, 'orco');
  assert.equal(D['tables/T/rolls/' + r.roll].label, 'Spada lunga: colpire');      // il tiro lo vedono tutti
  assert.equal(D['tables/T/attacchi/' + r.id].dmg, '1d8+3');
  // vantaggio: due d20, tiene il più alto
  assert.equal((await att({ adv: 1 })).tot, 25); decidi();
  // il perché e la copertura (1 mezza, 2 tre quarti): sull'attacco e sul tiro; altri valori ignorati
  const cp = await att({ adv: -1, nota: 'Svantaggio: Avvelenato · Mezza copertura: CA +2', cop: 1 }); decidi();
  assert.equal(cp.cop, 1); assert.equal(D['tables/T/attacchi/' + cp.id].nota, 'Svantaggio: Avvelenato · Mezza copertura: CA +2');
  assert.equal(D['tables/T/rolls/' + cp.roll].nota, 'Svantaggio: Avvelenato · Mezza copertura: CA +2');
  const c3 = await att({ cop: 3 }); decidi(); assert.equal(c3.cop, undefined);
  // Critico migliorato: con cr 19 anche un 19 è critico; con 20 no; valori strani rifiutati
  const r19 = n => n === 20 ? 19 : n;
  const c19 = await attacca(db, 'p1', { tid: 'T', da: 'marco', a: 'orco', bon: 5, cr: 19 }, r19); decidi();
  assert.equal(c19.d20, 19); assert.equal(c19.crit, 'max');
  const n19 = await attacca(db, 'p1', { tid: 'T', da: 'marco', a: 'orco', bon: 5 }, r19); decidi();
  assert.equal(n19.crit, '');
  await errore(() => att({ cr: 2 }), 'invalid-argument');
  // non è il suo turno
  D['tables/T/scenes/S1/combat/main'].turn = 'e2';
  await errore(() => att(), 'failed-precondition');
  D['tables/T/scenes/S1/combat/main'].turn = 'e1';
  // pedina non sua, bersaglio nascosto o inesistente, dati sbagliati
  await errore(() => att({ da: 'orco', a: 'marco' }), 'permission-denied');
  await errore(() => att({ a: 'folletto' }), 'not-found');
  await errore(() => att({ a: 'sasso' }), 'failed-precondition');
  await errore(() => att({ a: 'marco' }), 'invalid-argument');
  await errore(() => att({ bon: 99 }), 'invalid-argument');
  await errore(() => att({ dmg: 'ciao' }), 'invalid-argument');
  await errore(() => attacca(db, 'x', { tid: 'T', da: 'marco', a: 'orco' }, rnd), 'permission-denied');
  // il Master: qualsiasi pedina, anche nascosta, senza turno; il tiro è segreto
  D['tables/T/scenes/S1/combat/main'].on = false;
  decidi();
  const g = await attacca(db, 'gm', { tid: 'T', da: 'folletto', a: 'marco', bon: 3, kind: 'boh' }, rnd);
  assert.equal(g.kind, 'pugni'); assert.equal(g.gm, true);
  assert.ok(D['tables/T/gmRolls/' + g.roll].secret);
});
