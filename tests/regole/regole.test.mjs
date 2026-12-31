// Prove delle regole di sicurezza (firestore.rules e storage.rules) con l'emulatore ufficiale di Firebase.
// Uso (serve Java):  cd tests && npm install && npm run regole
// Su GitHub girano da sole prima di ogni pubblicazione: se una regola fa entrare chi non deve,
// o chiude fuori chi deve entrare, la pubblicazione si ferma.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, addDoc, query, where, deleteField, arrayUnion, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let env;
const T = 'tables/T';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tavolo',
    firestore: { rules: readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8') },
    storage: { rules: readFileSync(path.join(ROOT, 'storage.rules'), 'utf8') },
  });
});
after(async () => { if (env) await env.cleanup(); });

// tavolo T: gm = Master, p1 e p2 = giocatori, x = estraneo; scena in onda S1, scena preparata S2
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    const put = (p, d) => setDoc(doc(db, p), d);
    await put(T, { name: 'Cripta', ownerUid: 'gm', active: 'S1' });
    await put(T + '/members/gm', { role: 'gm', name: 'Giuseppe' });
    await put(T + '/members/p1', { role: 'player', name: 'Marco' });
    await put(T + '/members/p2', { role: 'player', name: 'Anna' });
    await put(T + '/scenes/S1/board/main', { grid: 50 });
    await put(T + '/scenes/S2/board/main', { grid: 50 });
    await put(T + '/tokens/marco', { name: 'Marco', x: 1, y: 1, size: 1, owner: 'p1', scene: 'S1', hp: 10, maxHp: 10 });
    await put(T + '/tokenPriv/marco', { owner: 'p1', hp: 10, maxHp: 10, hpHide: false, bars: [] });
    await put(T + '/tokens/orco', { name: '', x: 4, y: 4, size: 1, owner: '', scene: 'S1' });
    await put(T + '/tokenPriv/orco', { owner: '', name: 'Orco', hp: 15, maxHp: 15, hpHide: true, bars: [] });
    await put(T + '/tokens/segreto', { name: 'Altro', x: 2, y: 2, size: 1, owner: '', scene: 'S2' });
    await put(T + '/gmTokens/nascosto', { name: 'Imboscata', x: 3, y: 3 });
    await put(T + '/library/goblin', { name: 'Goblin', size: 1, maxHp: 7 });
    await put(T + '/gm/notes', { text: 'il drago è nella cripta' });
    await put(T + '/rolls/r1', { by: 'p1', total: 12 });
    await put(T + '/attacchi/a1', { by: 'p1', da: 'marco', a: 'orco', stato: 'attesa', ts: 1 });
    await put(T + '/attacchi/a2', { by: 'p1', da: 'marco', a: 'orco', stato: 'attesa', ts: 1 });
    await put(T + '/gmRolls/r2', { by: 'gm', total: 20 });
    await put(T + '/gmRolls/r3', { by: 'p1', total: 7, secret: true });
    await put(T + '/scenes/S1/combatGm/main', { entries: [] });
    await put('invites/BUONO', { tableId: 'T', tableName: 'Cripta', createdBy: 'gm', active: true });
    await put('invites/SCADUTO', { tableId: 'T', tableName: 'Cripta', createdBy: 'gm', active: false });
  });
});
const db = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();

test('amministrazione: chi usa l\'app lo legge solo l\'amministratore; ognuno scrive solo il proprio segnale', async () => {
  const ADM = '0CFIW3CrgYf5SarZ20jd1mJEPII3', seg = { name: 'Marco', at: serverTimestamp(), where: 'tavolo', dev: 'telefono', ver: '2026-12-11.07', since: Date.now(), tid: 'T', tname: 'Cripta' };
  await assertSucceeds(setDoc(doc(db('p1'), 'attivita/p1'), seg));
  await assertFails(setDoc(doc(db('p1'), 'attivita/p2'), seg));                                   // non quello di un altro
  await assertFails(setDoc(doc(db('p1'), 'attivita/p1'), Object.assign({}, seg, { email: 'a@b.it' })));   // campi in più no
  await assertFails(setDoc(doc(db('p1'), 'attivita/p1'), Object.assign({}, seg, { at: 5 })));     // l'ora la mette il server
  await assertFails(getDoc(doc(db('p1'), 'attivita/p1')));                                        // neanche il proprio si legge
  await assertFails(getDocs(collection(db('gm'), 'attivita')));
  await assertSucceeds(getDocs(collection(db(ADM), 'attivita')));
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'users/p1'), { name: 'Marco' }));
  await assertSucceeds(getDocs(collection(db(ADM), 'users')));                                    // iscritti
  await assertFails(getDocs(collection(db('gm'), 'users')));
  await assertSucceeds(getDoc(doc(db(ADM), T)));                                                  // tavoli, membri, presenza: solo lettura
  await assertSucceeds(getDocs(collection(db(ADM), 'tables')));                                   // l'elenco di tutti i tavoli
  await assertFails(getDocs(collection(db('p1'), 'tables')));
  await assertSucceeds(getDocs(collection(db(ADM), 'users/p1/tables')));
  await assertSucceeds(getDocs(collection(db(ADM), T + '/presence')));
  await assertSucceeds(getDocs(collection(db(ADM), T + '/members')));
  await assertFails(getDoc(doc(db(ADM), T + '/gm/notes')));                                       // i segreti del Master no
  await assertFails(updateDoc(doc(db(ADM), T), { name: 'Rubato' }));
});

test('il tavolo lo vedono solo i membri', async () => {
  await assertSucceeds(getDoc(doc(db('p1'), T)));
  await assertFails(getDoc(doc(db('x'), T)));
  await assertFails(getDoc(doc(db(null), T)));
});

test('scene: i giocatori vedono solo quella in onda', async () => {
  await assertSucceeds(getDoc(doc(db('p1'), T + '/scenes/S1/board/main')));
  await assertFails(getDoc(doc(db('p1'), T + '/scenes/S2/board/main')));
  await assertSucceeds(getDoc(doc(db('gm'), T + '/scenes/S2/board/main')));
  await assertFails(getDoc(doc(db('p1'), T + '/tokens/segreto')));          // pedina della scena preparata
  await assertSucceeds(getDoc(doc(db('gm'), T + '/tokens/segreto')));
});

test('segreti del Master', async () => {
  for (const p of ['/gmTokens/nascosto', '/library/goblin', '/gm/notes', '/gmRolls/r2', '/scenes/S1/combatGm/main', '/tokenPriv/orco']) {
    await assertFails(getDoc(doc(db('p1'), T + p)));
    await assertSucceeds(getDoc(doc(db('gm'), T + p)));
  }
});

test('pedine: il Master le crea, il giocatore cambia solo PF e simili della sua, non la posizione', async () => {
  await assertFails(setDoc(doc(db('p1'), T + '/tokens/nuova'), { name: 'X', x: 0, y: 0 }));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/tokens/nuova'), { name: '', x: 0, y: 0 }));   // nome vuoto = nascosto
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { hp: 4, ds: { s: 1, f: 0 }, conds: { prono: true } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { x: 9 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { ds: { s: 1, f: 0, x: 1 } }));
  await assertFails(updateDoc(doc(db('p2'), T + '/tokens/marco'), { hp: 1 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/orco'), { hp: 1 }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/tokens/marco')));
});

test('luci: punti luce del Master (li vedono tutti); luce e scurovisione delle pedine solo dal Master', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/lights/l1'), { x: 100, y: 200, b: 6, d: 6 }));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/scenes/S1/lights/l1')));
  await assertFails(getDoc(doc(db('x'), T + '/scenes/S1/lights/l1')));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/lights/l2'), { x: 1, y: 1, b: 6, d: 6 }));
  await assertFails(setDoc(doc(db('gm'), T + '/scenes/S1/lights/l3'), { x: 1, y: 1, b: 6, d: 6, colore: 'rosso' }));
  // luce e scurovisione delle pedine le sceglie solo il Master
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: { b: 6, d: 6 } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { scuro: 18 }));
  await assertSucceeds(updateDoc(doc(db('gm'), T + '/tokens/marco'), { luce: { b: 6, d: 6 }, scuro: 18 }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { hp: 3 }));                // il resto come prima
});

test('pedine dei giocatori: ognuno crea, cambia (nome, immagine, taglia) ed elimina le sue, nella scena in onda', async () => {
  const mia = { name: 'Brakkar', color: '', x: 2, y: 2, size: 1, owner: 'p1', scene: 'S1', hp: 10, maxHp: 10, createdAt: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/tokens/b1'), mia));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/tokenPriv/b1'), { owner: 'p1', hp: 10, maxHp: 10, hpHide: false, bars: [] }));
  await assertFails(setDoc(doc(db('p1'), T + '/tokens/b2'), Object.assign({}, mia, { owner: 'p2' })));         // a nome di un altro
  await assertFails(setDoc(doc(db('p1'), T + '/tokens/b3'), Object.assign({}, mia, { scene: 'S2' })));         // scena non in onda
  await assertFails(setDoc(doc(db('p1'), T + '/tokens/b4'), Object.assign({}, mia, { nv: true })));            // campo del Master
  await assertFails(setDoc(doc(db('p1'), T + '/tokens/b5'), Object.assign({}, mia, { name: '' })));            // senza nome
  await assertFails(setDoc(doc(db('p1'), T + '/tokenPriv/b6'), { owner: 'p1', hp: 1, maxHp: 1, hpHide: false, bars: [], mon: 'x' }));
  await assertFails(setDoc(doc(db('x'), T + '/tokens/b7'), Object.assign({}, mia, { owner: 'x' })));           // estraneo
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/b1'), { name: 'Brakkar il Rosso', color: '#aa0000', img: 'https://x/y.jpg', imgPath: 'tables/T/tokens/u_p1_a.jpg', size: 2 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { size: 7 }));
  // creatura 3D della propria pedina: un nome di modello sì, altro no
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3: 'barbaro' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3: 'https://x/y.glb' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3: 5 }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/b1'), { fy: -1.57 }));   // dove guarda (visuale della pedina)
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { fy: 'nord' }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/b1'), { ar: 'spada+scudo', ara: '' }));   // arma in mano (3D)
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { ar: 'Spada <b>' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { ara: 7 }));
  // modello 3D del personaggio: solo un indirizzo dello Storage, altezza ragionevole
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3u: 'https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fp1%2Fchars%2Fa.glb?alt=media', m3h: 1.6 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3u: 'https://altro.sito/a.glb' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { m3h: 9 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { name: '' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/b1'), { owner: 'p2' }));
  await assertFails(updateDoc(doc(db('p2'), T + '/tokens/b1'), { name: 'Rubata' }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/tokens/b1')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/tokens/b1')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/tokenPriv/b1')));
  await assertFails(deleteDoc(doc(db('p2'), T + '/tokenPriv/marco')));
});

test('dati riservati della pedina (tokenPriv)', async () => {
  await assertSucceeds(getDoc(doc(db('p1'), T + '/tokenPriv/marco')));
  await assertFails(getDoc(doc(db('p2'), T + '/tokenPriv/marco')));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { hp: 3, maxHp: 82 }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { thp: 5 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { thp: 5000 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { owner: 'p2' }));
  // occhio sulla barra dei PF: il giocatore nasconde e rimostra i suoi PF (solo i campi cambiati)
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { hpHide: true, hp: deleteField(), maxHp: deleteField() }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { hpHide: true }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { hpHide: deleteField(), hp: 3, maxHp: 82 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { hpHide: true, x: 9 }));
});

test('tiri di dado: li scrive solo il server', async () => {
  await assertSucceeds(getDoc(doc(db('p2'), T + '/rolls/r1')));
  await assertFails(addDoc(collection(db('p1'), T + '/rolls'), { by: 'p1', total: 20 }));
  await assertFails(addDoc(collection(db('gm'), T + '/rolls'), { by: 'gm', total: 20 }));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/rolls/r1')));
});

test('attacchi: li crea il server; il Master dice com\'è andata, chi attacca può annullare', async () => {
  const A = id => doc(db('gm'), T + '/attacchi/' + id);
  await assertSucceeds(getDoc(doc(db('p2'), T + '/attacchi/a1')));
  await assertFails(addDoc(collection(db('p1'), T + '/attacchi'), { by: 'p1', stato: 'attesa' }));
  await assertFails(addDoc(collection(db('gm'), T + '/attacchi'), { by: 'gm', stato: 'attesa' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/attacchi/a1'), { stato: 'colpito', danni: 9 }));
  await assertFails(updateDoc(doc(db('p2'), T + '/attacchi/a1'), { stato: 'annullato' }));
  await assertFails(updateDoc(A('a1'), { stato: 'colpito', danni: -3 }));
  await assertFails(updateDoc(A('a1'), { stato: 'colpito', a: 'marco' }));
  await assertSucceeds(updateDoc(A('a1'), { stato: 'colpito', danni: 9, cri: true }));
  await assertFails(updateDoc(A('a1'), { stato: 'mancato' }));                 // già deciso
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/attacchi/a2'), { stato: 'annullato' }));
  await assertSucceeds(deleteDoc(A('a1')));
  await assertFails(deleteDoc(doc(db('p1'), T + '/attacchi/a2')));
});

test('tiri segreti dei giocatori: li vedono lui e il Master', async () => {
  await assertSucceeds(getDoc(doc(db('p1'), T + '/gmRolls/r3')));
  await assertSucceeds(getDoc(doc(db('gm'), T + '/gmRolls/r3')));
  await assertFails(getDoc(doc(db('p2'), T + '/gmRolls/r3')));
  await assertSucceeds(getDocs(query(collection(db('p1'), T + '/gmRolls'), where('by', '==', 'p1'))));
  await assertFails(getDocs(collection(db('p1'), T + '/gmRolls')));
  await assertFails(addDoc(collection(db('p1'), T + '/gmRolls'), { by: 'p1', total: 20 }));
  await assertFails(deleteDoc(doc(db('p1'), T + '/gmRolls/r3')));
});

test('scheda del personaggio: Master e proprietario', async () => {
  const sheet = { owner: 'p1', nome: 'Brakkar', ab: { for: 18 } };
  await assertSucceeds(getDoc(doc(db('p1'), T + '/sheets/marco')));                      // ancora non c'è: la può aprire
  await assertFails(getDoc(doc(db('p2'), T + '/sheets/marco')));
  await assertFails(setDoc(doc(db('p2'), T + '/sheets/marco'), { owner: 'p2' }));         // pedina non sua
  await assertSucceeds(setDoc(doc(db('p1'), T + '/sheets/marco'), sheet));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/sheets/marco')));
  await assertFails(getDoc(doc(db('p2'), T + '/sheets/marco')));
  await assertSucceeds(getDoc(doc(db('gm'), T + '/sheets/marco')));
  await assertSucceeds(updateDoc(doc(db('gm'), T + '/sheets/marco'), { nome: 'Brakkar il Nano' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/sheets/marco'), { owner: 'p2' }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/sheets/marco')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/sheets/marco')));                   // con la sua pedina
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/sheets/maiaperta')));               // non c'è: niente da fare
});

test('righello e «Termina turno»: solo i propri, solo nella scena in onda', async () => {
  const r = { a: [1, 1], b: [4, 2], ts: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/rulers/p1'), r));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/rulers/p2'), r));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S2/rulers/p1'), r));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/rulers/p1'), { a: [1, 1], b: [4, 2], ts: 1, x: 1 }));
  await assertSucceeds(getDoc(doc(db('p2'), T + '/scenes/S1/rulers/p1')));
  const q = { entry: 'e1', round: 2, ts: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/combatReq/p1'), q));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/combatReq/p2'), q));
  await assertFails(getDoc(doc(db('p2'), T + '/scenes/S1/combatReq/p1')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/scenes/S1/combatReq/p1')));
});

test('muri: lo stile (st) è una parola corta, facoltativa', async () => {
  const P = T + '/scenes/S1/walls/m1', base = { x1: 0, y1: 0, x2: 50, y2: 0, t: 'wall', open: false, locked: false };
  await assertSucceeds(setDoc(doc(db('gm'), P), base));
  await assertSucceeds(setDoc(doc(db('gm'), P), { ...base, st: 'muretto' }));
  await assertFails(setDoc(doc(db('gm'), P), { ...base, st: 3 }));
  await assertFails(setDoc(doc(db('gm'), P), { ...base, st: 'x'.repeat(21) }));
  await assertFails(setDoc(doc(db('p1'), P), { ...base, st: 'muretto' }));
});
test('oggetti di scena: il Master li mette (con v = versione), i giocatori no', async () => {
  const P = T + '/scenes/S1/props/o1';
  await assertSucceeds(setDoc(doc(db('gm'), P), { k: 'sedia', x: 10, y: 20, rot: 0, s: 1, v: 2 }));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/props/o2'), { k: 'tavolo', x: 10, y: 20, rot: 0, s: 1.25 }));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/props/o3'), { k: 'barile', x: 10, y: 20, rot: 0, s: 1, cop: 2 }));   // copertura scelta dal Master
  await assertFails(setDoc(doc(db('gm'), T + '/scenes/S1/props/o4'), { k: 'barile', x: 10, y: 20, rot: 0, s: 1, cop: 7 }));
  await assertFails(setDoc(doc(db('gm'), P), { k: 'sedia', x: 10, y: 20, rot: 0, s: 1, v: 'x' }));
  await assertFails(setDoc(doc(db('gm'), P), { k: 'sedia', x: 10, y: 20, rot: 0, s: 1, z: 1 }));
  await assertFails(setDoc(doc(db('p1'), P), { k: 'sedia', x: 10, y: 20, rot: 0, s: 1 }));
});
test('nebbia: la scrive e la cancella il Master (eliminare una scena con la nebbia)', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/fog/f'), { cells: ['1,1'] }));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/fog/f'), { cells: [] }));
  await assertFails(deleteDoc(doc(db('p1'), T + '/scenes/S1/fog/f')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/scenes/S1/fog/f')));
  // terreno difficile: lo segna il Master, lo leggono i giocatori
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/terreno/main'), { cells: ['2,3'], vis: false }));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/scenes/S1/terreno/main')));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/terreno/main'), { cells: [] }));
  await assertFails(setDoc(doc(db('gm'), T + '/scenes/S1/terreno/main'), { cells: [], x: 1 }));
  // esplorazione: il giocatore aggiunge caselle viste (anche insieme a un altro), ma non ne toglie e non tocca la nebbia del Master
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/fog/seen'), { c: arrayUnion('1,1', '1,2') }, { merge: true }));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/fog/seen'), { c: arrayUnion('2,2') }, { merge: true }));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/fog/seen'), { c: ['1,1'] }));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/fog/seen'), { c: arrayUnion('3,3'), x: 1 }, { merge: true }));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/fog/main'), { cells: arrayUnion('3,3') }, { merge: true }));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/scenes/S1/fog/seen'), { c: [] }));
});

test('disegni e ping: ognuno i propri', async () => {
  await assertSucceeds(addDoc(collection(db('p1'), T + '/scenes/S1/draws'), { by: 'p1', color: '#f00', kind: 'free', ts: 1, pts: [] }));
  await assertFails(addDoc(collection(db('p1'), T + '/scenes/S1/draws'), { by: 'p2', color: '#f00', kind: 'free', ts: 1, pts: [] }));
  // incantesimo ad area con chi lo lancia (da): il gesto in 3D
  await assertSucceeds(addDoc(collection(db('p1'), T + '/scenes/S1/draws'), { by: 'p1', color: '#f00', kind: 'area', ts: 1, shape: 'sfera', x: 0, y: 0, ang: 0, size: 6, exp: 9, da: 'tokP1' }));
  await assertFails(addDoc(collection(db('p1'), T + '/scenes/S1/draws'), { by: 'p1', color: '#f00', kind: 'area', ts: 1, shape: 'sfera', x: 0, y: 0, ang: 0, size: 6, exp: 9, da: 5 }));
  // temporaneo: chi lo disegna lo aggiorna; un disegno normale non si modifica; quello di un altro nemmeno
  const tmp = { by: 'p1', color: '#f00', kind: 'area', shape: 'cono', x: 1, y: 1, ang: 0, size: 3, ts: 1, exp: 99 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/draws/live1'), tmp));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/draws/live1'), Object.assign({}, tmp, { size: 6 })));
  await assertFails(setDoc(doc(db('p2'), T + '/scenes/S1/draws/live1'), Object.assign({}, tmp, { by: 'p2' })));
  const perm = { by: 'p1', color: '#f00', kind: 'free', ts: 1, pts: [] };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/draws/perm1'), perm));
  await assertFails(setDoc(doc(db('p1'), T + '/scenes/S1/draws/perm1'), Object.assign({}, perm, { ts: 2 })));
  // area con effetto: la mette il giocatore, la cancella lui o il Master, non un altro giocatore
  await assertSucceeds(setDoc(doc(db('p1'), T + '/scenes/S1/draws/fx1'), { by: 'p1', color: '#f00', kind: 'area', ts: 1, shape: 'sfera', x: 1, y: 1, ang: 0, size: 6, fx: 'fuoco' }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/scenes/S1/draws/fx1')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/scenes/S1/draws/fx1')));
  await assertSucceeds(addDoc(collection(db('p1'), T + '/scenes/S1/pings'), { by: 'p1', x: 1, y: 1, ts: 1 }));
  await assertFails(addDoc(collection(db('p1'), T + '/scenes/S2/pings'), { by: 'p1', x: 1, y: 1, ts: 1 }));
});

test('presenza: ognuno solo la sua ora', async () => {
  await assertSucceeds(setDoc(doc(db('p1'), T + '/presence/p1'), { ts: 123 }));
  await assertFails(setDoc(doc(db('p1'), T + '/presence/p2'), { ts: 123 }));
  await assertFails(setDoc(doc(db('p1'), T + '/presence/p1'), { ts: 123, nome: 'x' }));
});

test('ingresso nel tavolo: solo con un invito valido, e niente promozioni a Master', async () => {
  await assertSucceeds(setDoc(doc(db('nuovo'), T + '/members/nuovo'), { role: 'player', name: 'Luca', invite: 'BUONO' }));
  await assertFails(setDoc(doc(db('altro'), T + '/members/altro'), { role: 'player', name: 'Eva', invite: 'SCADUTO' }));
  await assertFails(setDoc(doc(db('altro'), T + '/members/altro'), { role: 'gm', name: 'Eva' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/members/p1'), { role: 'gm' }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/members/p1'), { name: 'Marco il Nano' }));
  await assertFails(getDoc(doc(db('x'), T + '/members/p1')));
});

test('chat del tavolo: tutti i membri la leggono, ognuno scrive a nome suo', async () => {
  const m = { by: 'p1', name: 'Marco', text: 'ciao', ts: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/chat/m1'), m));
  await assertSucceeds(getDocs(collection(db('p2'), T + '/chat')));
  await assertFails(getDocs(collection(db('x'), T + '/chat')));
  await assertFails(setDoc(doc(db('p2'), T + '/chat/m2'), m));                                  // a nome di un altro
  await assertFails(setDoc(doc(db('p1'), T + '/chat/m3'), Object.assign({}, m, { text: 'x'.repeat(501) })));
  await assertFails(setDoc(doc(db('x'), T + '/chat/m4'), { by: 'x', name: 'X', text: 'ciao', ts: 1 }));
  await assertFails(deleteDoc(doc(db('p1'), T + '/chat/m1')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/chat/m1')));
});

test('chat segrete: il Master con chi vuole, il giocatore solo con il Master', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/threads/p1_p2'), { members: ['p1', 'p2'], ts: 1 }));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/threads/p1'), { members: ['p1'], ts: 1 }));
  await assertFails(setDoc(doc(db('p1'), T + '/threads/p1_p2b'), { members: ['p1', 'p2'], ts: 1 }));   // tra giocatori no
  await assertFails(setDoc(doc(db('p2'), T + '/threads/p1b'), { members: ['p1'], ts: 1 }));
  await assertSucceeds(getDoc(doc(db('p2'), T + '/threads/p1_p2')));
  await assertFails(getDoc(doc(db('p2'), T + '/threads/p1')));
  await assertSucceeds(getDocs(query(collection(db('p2'), T + '/threads'), where('members', 'array-contains', 'p2'))));
  await assertFails(getDocs(collection(db('p2'), T + '/threads')));
  const m = by => ({ by, name: 'N', text: 'segreto', ts: 2 });
  await assertSucceeds(setDoc(doc(db('p1'), T + '/threads/p1/msgs/a'), m('p1')));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/threads/p1/msgs/b'), m('gm')));
  await assertFails(setDoc(doc(db('p2'), T + '/threads/p1/msgs/c'), m('p2')));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/threads/p1/msgs/b')));
  await assertFails(getDoc(doc(db('p2'), T + '/threads/p1/msgs/b')));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/threads/p1'), { ts: 3 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/threads/p1'), { members: ['p1', 'p2'] }));
  await assertFails(deleteDoc(doc(db('p1'), T + '/threads/p1')));
});

test('dispense: preparate solo dal Master, mostrate a tutti o ad alcuni', async () => {
  const h = (all, to) => ({ title: 'Lettera', text: 'Caro…', img: '', all, to, ts: 1 });
  await assertSucceeds(setDoc(doc(db('gm'), T + '/gmHandouts/h1'), { title: 'bozza' }));
  await assertFails(getDoc(doc(db('p1'), T + '/gmHandouts/h1')));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/handoutsPub/tutti'), h(true, [])));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/handoutsPub/marco'), h(false, ['p1'])));
  await assertFails(setDoc(doc(db('p1'), T + '/handoutsPub/fake'), h(true, [])));
  await assertSucceeds(getDoc(doc(db('p2'), T + '/handoutsPub/tutti')));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/handoutsPub/marco')));
  await assertFails(getDoc(doc(db('p2'), T + '/handoutsPub/marco')));
  await assertSucceeds(getDocs(query(collection(db('p2'), T + '/handoutsPub'), where('all', '==', true))));
  await assertSucceeds(getDocs(query(collection(db('p1'), T + '/handoutsPub'), where('to', 'array-contains', 'p1'))));
  await assertFails(getDocs(collection(db('p2'), T + '/handoutsPub')));
});

test('Storage: immagini delle mappe solo per i membri, le carica il Master', async () => {
  const st = uid => env.authenticatedContext(uid).storage();
  const img = new Uint8Array([137, 80, 78, 71]);
  await assertSucceeds(uploadBytes(ref(st('gm'), 'tables/T/maps/m.png'), img, { contentType: 'image/png' }));
  await assertFails(uploadBytes(ref(st('p1'), 'tables/T/maps/m2.png'), img, { contentType: 'image/png' }));
  await assertFails(uploadBytes(ref(st('gm'), 'tables/T/maps/m3.txt'), img, { contentType: 'text/plain' }));
  await assertSucceeds(getBytes(ref(st('p1'), 'tables/T/maps/m.png')));
  await assertFails(getBytes(ref(st('x'), 'tables/T/maps/m.png')));
});

test('Storage: immagini delle pedine, il giocatore solo i suoi file (u_<id>_…)', async () => {
  const st = uid => env.authenticatedContext(uid).storage();
  const img = new Uint8Array([255, 216, 255, 224]);
  await assertSucceeds(uploadBytes(ref(st('gm'), 'tables/T/tokens/a.jpg'), img, { contentType: 'image/jpeg' }));
  await assertSucceeds(uploadBytes(ref(st('p1'), 'tables/T/tokens/u_p1_b.jpg'), img, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(st('p1'), 'tables/T/tokens/c.jpg'), img, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(st('p1'), 'tables/T/tokens/u_p2_d.jpg'), img, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(st('x'), 'tables/T/tokens/u_x_e.jpg'), img, { contentType: 'image/jpeg' }));
  await assertFails(deleteObject(ref(st('p2'), 'tables/T/tokens/u_p1_b.jpg')));
  await assertSucceeds(deleteObject(ref(st('p1'), 'tables/T/tokens/u_p1_b.jpg')));
  await assertFails(deleteObject(ref(st('p1'), 'tables/T/tokens/a.jpg')));
});

test('musica: libreria e cosa suona le decide il Master, le sentono tutti i membri', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/music/b1'), { name: 'Locanda', cat: 'm', path: 'tables/T/music/b1_l.mp3', url: 'u', size: 10, ts: 1 }));
  await assertFails(setDoc(doc(db('p1'), T + '/music/b2'), { name: 'Mio', path: 'p', url: 'u', size: 10, ts: 1 }));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/music/b1')));
  await assertSucceeds(setDoc(doc(db('gm'), T + '/audio/now'), { music: { id: 'b1', t0: 1, paused: false } }));
  await assertFails(setDoc(doc(db('p1'), T + '/audio/now'), { music: null }, { merge: true }));
  await assertSucceeds(getDoc(doc(db('p2'), T + '/audio/now')));
  await assertFails(getDoc(doc(db('x'), T + '/audio/now')));
});

test('diario: tutti creano sessioni e scrivono nel foglio, il Master fa l\'istantanea e cancella', async () => {
  await assertSucceeds(setDoc(doc(db('p1'), T + '/diary/s1'), { title: 'Sessione 1', by: 'p1', ts: 1 }));
  await assertFails(setDoc(doc(db('p1'), T + '/diary/s2'), { title: 'Finta', by: 'p2', ts: 1 }));
  await assertFails(setDoc(doc(db('x'), T + '/diary/s3'), { title: 'Estraneo', by: 'x', ts: 1 }));
  await assertFails(updateDoc(doc(db('p2'), T + '/diary/s1'), { title: 'Cambiato' }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/diary/s1'), { title: 'Le miniere' }));
  await assertFails(updateDoc(doc(db('p1'), T + '/diary/s1'), { snap: 'AAA' }));
  await assertSucceeds(updateDoc(doc(db('gm'), T + '/diary/s1'), { snap: 'AAA', snapTs: 2, conv: true }));
  await assertSucceeds(setDoc(doc(db('p2'), T + '/diary/s1/ups/u1'), { u: 'AQID', by: 'p2', ts: 2 }));
  await assertFails(setDoc(doc(db('p1'), T + '/diary/s1/ups/u2'), { u: 'AQID', by: 'p2', ts: 3 }));
  await assertFails(setDoc(doc(db('x'), T + '/diary/s1/ups/u3'), { u: 'AQID', by: 'x', ts: 3 }));
  await assertSucceeds(getDocs(collection(db('p1'), T + '/diary/s1/ups')));
  await assertFails(deleteDoc(doc(db('p2'), T + '/diary/s1/ups/u1')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/diary/s1/ups/u1')));
  // chi ha creato la sessione la elimina (prima gli aggiornamenti di tutti, poi lei); gli altri giocatori no
  await assertSucceeds(setDoc(doc(db('p2'), T + '/diary/s1/ups/u4'), { u: 'AQID', by: 'p2', ts: 4 }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/diary/s1/ups/u4')));
  await assertFails(deleteDoc(doc(db('p2'), T + '/diary/s1')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/diary/s1/ups/u4')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/diary/s1')));
  await assertSucceeds(setDoc(doc(db('p2'), T + '/diary/s5'), { title: 'Di Marco', by: 'p2', ts: 5 }));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/diary/s5')));
});

test('note: segrete per chi le scrive (anche per il Master), condivise le leggono tutti', async () => {
  const n = (o, sh) => ({ owner: o, title: 'Sildar', text: 'PNG', shared: sh, ts: 1 });
  await assertSucceeds(setDoc(doc(db('p1'), T + '/notes/n1'), n('p1', false)));
  await assertFails(setDoc(doc(db('p1'), T + '/notes/n2'), n('p2', false)));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/notes/n1')));
  await assertFails(getDoc(doc(db('p2'), T + '/notes/n1')));
  await assertFails(getDoc(doc(db('gm'), T + '/notes/n1')));
  await assertSucceeds(getDocs(query(collection(db('p1'), T + '/notes'), where('owner', '==', 'p1'))));
  await assertFails(getDocs(collection(db('p2'), T + '/notes')));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/notes/n1'), { shared: true }));
  await assertSucceeds(getDoc(doc(db('p2'), T + '/notes/n1')));
  await assertSucceeds(getDocs(query(collection(db('gm'), T + '/notes'), where('shared', '==', true))));
  await assertFails(updateDoc(doc(db('p2'), T + '/notes/n1'), { text: 'cambiata' }));
  await assertFails(setDoc(doc(db('p2'), T + '/notes/n1'), n('p2', true)));
  await assertFails(deleteDoc(doc(db('gm'), T + '/notes/n1')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/notes/n1')));
});

test('Storage: brani musicali solo per i membri, li carica il Master (audio, massimo 15 MB)', async () => {
  const st = uid => env.authenticatedContext(uid).storage();
  const snd = new Uint8Array([73, 68, 51, 3]);
  await assertSucceeds(uploadBytes(ref(st('gm'), 'tables/T/music/a.mp3'), snd, { contentType: 'audio/mpeg' }));
  await assertFails(uploadBytes(ref(st('p1'), 'tables/T/music/b.mp3'), snd, { contentType: 'audio/mpeg' }));
  await assertFails(uploadBytes(ref(st('gm'), 'tables/T/music/c.png'), snd, { contentType: 'image/png' }));
  await assertSucceeds(getBytes(ref(st('p1'), 'tables/T/music/a.mp3')));
  await assertFails(getBytes(ref(st('x'), 'tables/T/music/a.mp3')));
  await assertSucceeds(deleteObject(ref(st('gm'), 'tables/T/music/a.mp3')));
});

test('personaggi dell\'account: il proprietario sempre, il Master del tavolo dove è in gioco', async () => {
  await env.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), 'users/p1/chars/k1'), { owner: 'p1', nome: 'KumBa', table: 'T' });
    await setDoc(doc(c.firestore(), 'users/p1/chars/k2'), { owner: 'p1', nome: 'Brakkar', table: '' });
  });
  const ch = (uid, id) => doc(db(uid), 'users/p1/chars/' + id);
  await assertSucceeds(getDoc(ch('p1', 'k1')));
  await assertSucceeds(getDoc(ch('gm', 'k1')));                                   // in gioco nel tavolo T
  await assertFails(getDoc(ch('gm', 'k2')));                                      // in nessun tavolo
  await assertFails(getDoc(ch('p2', 'k1')));
  await assertFails(getDoc(ch('x', 'k1')));
  await assertSucceeds(updateDoc(ch('gm', 'k1'), { nome: 'KumBa Turdumeo' }));
  await assertFails(updateDoc(ch('gm', 'k1'), { table: 'ALTRO' }));
  await assertFails(updateDoc(ch('gm', 'k1'), { owner: 'gm' }));
  await assertFails(deleteDoc(ch('gm', 'k1')));
  await assertSucceeds(setDoc(ch('p1', 'k3'), { owner: 'p1', nome: 'Nuovo', table: '' }));
  await assertFails(setDoc(ch('p1', 'k4'), { owner: 'p2', nome: 'Nuovo', table: '' }));
  await assertFails(setDoc(ch('p2', 'k5'), { owner: 'p1', nome: 'Intruso', table: '' }));
  await assertSucceeds(updateDoc(ch('p1', 'k2'), { table: 'T' }));
  await assertSucceeds(deleteDoc(ch('p1', 'k3')));
  // collegamento della pedina: solo a un personaggio proprio
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { char: { u: 'p1', c: 'k1' } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokenPriv/marco'), { char: { u: 'p2', c: 'k9' } }));
  await assertSucceeds(setDoc(doc(db('p2'), T + '/tokenPriv/nuova'), { owner: 'p2', hp: 5, maxHp: 5, hpHide: false, bars: [], char: { u: 'p2', c: 'z1' } }));
  await assertFails(setDoc(doc(db('p2'), T + '/tokenPriv/nuova2'), { owner: 'p2', hp: 5, maxHp: 5, hpHide: false, bars: [], char: { u: 'p1', c: 'k1' } }));
});

test('Storage: immagini dei personaggi, solo il proprietario le carica', async () => {
  const st = uid => env.authenticatedContext(uid).storage();
  const img = new Uint8Array([255, 216, 255, 224]);
  await assertSucceeds(uploadBytes(ref(st('p1'), 'users/p1/chars/k1-ritratto.jpg'), img, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(st('p2'), 'users/p1/chars/k1-x.jpg'), img, { contentType: 'image/jpeg' }));
  await assertSucceeds(getBytes(ref(st('gm'), 'users/p1/chars/k1-ritratto.jpg')));
  await assertFails(deleteObject(ref(st('p2'), 'users/p1/chars/k1-ritratto.jpg')));
  await assertSucceeds(deleteObject(ref(st('p1'), 'users/p1/chars/k1-ritratto.jpg')));
});

test('Compendio: oggetti del Master e oggetti in consegna ai giocatori', async () => {
  const og = { n: 'Zanna di Gruumsh', rar: 'raro', d: 'Segreto', cons: [] };
  await assertSucceeds(setDoc(doc(db('gm'), T + '/oggetti/o1'), og));
  await assertSucceeds(getDoc(doc(db('gm'), T + '/oggetti/o1')));
  await assertFails(getDoc(doc(db('p1'), T + '/oggetti/o1')));                          // i giocatori non vedono il catalogo
  await assertFails(setDoc(doc(db('p1'), T + '/oggetti/o2'), og));
  const dono = { to: 'p1', tok: 'marco', char: null, kind: 'dai', gid: 'g1', item: { n: 'Anello d\'argento', q: 1, nonId: true }, by: 'gm' };
  await assertFails(setDoc(doc(db('p1'), T + '/doni/g1'), Object.assign({}, dono, { by: 'p1' })));   // a se stesso no
  // un giocatore dà un oggetto del suo zaino a un altro giocatore del tavolo (non a chi non c'è, non identifica)
  const dalp1 = { to: 'p2', tok: 'elfa', char: null, kind: 'dai', gid: 'x1', item: { n: 'Corda', q: 1 }, by: 'p1', da: 'Marco' };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/doni/x1'), dalp1));
  await assertFails(setDoc(doc(db('p1'), T + '/doni/x2'), Object.assign({}, dalp1, { to: 'estraneo' })));
  await assertFails(setDoc(doc(db('p1'), T + '/doni/x3'), Object.assign({}, dalp1, { kind: 'id' })));
  await assertFails(setDoc(doc(db('p1'), T + '/doni/x4'), Object.assign({}, dalp1, { by: 'p2' })));
  await assertFails(setDoc(doc(db('p1'), T + '/doni/x5'), Object.assign({}, dalp1, { extra: 1 })));
  // incantesimo ad area di un giocatore: lo propone lui, il Master decide
  const area = { by: 'p1', da: 'elfa', nome: 'Palla di fuoco', ab: 'des', abN: 'Destrezza', cd: 15, dmg: '8d6', tipo: 'fuoco', meta: true, bersagli: ['g1', 'g2'], stato: 'attesa', ts: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/aree/a1'), area));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/a2'), Object.assign({}, area, { by: 'p2' })));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/a3'), Object.assign({}, area, { stato: 'fatto' })));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/aree/a4'), Object.assign({}, area, { cond: 'stordito', fine: 'is' })));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/a5'), Object.assign({}, area, { cond: 'stordito', fine: 'per sempre' })));
  await assertFails(updateDoc(doc(db('p1'), T + '/aree/a1'), { stato: 'fatto' }));
  await assertSucceeds(updateDoc(doc(db('gm'), T + '/aree/a1'), { stato: 'fatto' }));
  // mattoncini dopo un colpo: danni extra senza TS, oppure TS con una delle condizioni (non parole a caso)
  const colpo = { by: 'p1', da: 'elfa', nome: 'Colpo stordente', ab: 'cos', abN: 'Costituzione', cd: 15, dmg: '', tipo: '', meta: false, bersagli: ['g1'], stato: 'attesa', ts: 2, cond: 'stordito', effetto: 'Se supera: velocità dimezzata.' };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/aree/c1'), colpo));
  await assertSucceeds(setDoc(doc(db('p1'), T + '/aree/c2'), Object.assign({}, colpo, { nome: 'Punizione divina', ab: '', abN: '', cd: 0, dmg: '2d8', tipo: 'radiosi', cond: 'spaventato' })));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/c3'), Object.assign({}, colpo, { cond: 'morto' })));
  // reazione a un attacco: nota per la carta del Master (+CA, danni a metà, danni in meno), limiti sui numeri
  const reaz = { by: 'p1', da: 'elfa', nome: 'Devia attacchi', ab: '', abN: '', cd: 0, dmg: '', tipo: '', meta: false, bersagli: [], stato: 'attesa', ts: 3, effetto: 'danni −9', reaz: 'att1', caB: 0, rid: 9 };
  await assertSucceeds(setDoc(doc(db('p1'), T + '/aree/r1'), reaz));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/r2'), Object.assign({}, reaz, { rid: 5000 })));
  await assertFails(setDoc(doc(db('p1'), T + '/aree/r3'), Object.assign({}, reaz, { caB: 99 })));
  await assertFails(setDoc(doc(db('gm'), T + '/doni/g1'), Object.assign({}, dono, { by: 'p1' })));   // a nome suo
  await assertSucceeds(setDoc(doc(db('gm'), T + '/doni/g1'), dono));
  await assertSucceeds(getDocs(query(collection(db('p1'), T + '/doni'), where('to', '==', 'p1'))));
  await assertFails(getDocs(collection(db('p1'), T + '/doni')));                         // non quelli degli altri
  await assertFails(getDoc(doc(db('p2'), T + '/doni/g1')));
  await assertFails(updateDoc(doc(db('p1'), T + '/doni/g1'), { to: 'p2' }));
  await assertFails(deleteDoc(doc(db('p2'), T + '/doni/g1')));
  await assertSucceeds(deleteDoc(doc(db('p1'), T + '/doni/g1')));                        // ricevuto: lo cancella
  await assertSucceeds(setDoc(doc(db('gm'), T + '/doni/i1'), Object.assign({}, dono, { kind: 'img', item: { ik: 'teschio' } })));   // nuova immagine
  await assertSucceeds(setDoc(doc(db('gm'), T + '/doni/ie1'), Object.assign({}, dono, { kind: 'ie', item: {} })));   // Ispirazione eroica (blocco 9)
  await assertFails(setDoc(doc(db('p2'), T + '/doni/ie2'), Object.assign({}, dono, { by: 'p2', kind: 'ie', item: {} })));   // solo il Master
  await assertFails(setDoc(doc(db('gm'), T + '/doni/x1'), Object.assign({}, dono, { kind: 'altro' })));
});

test('creazione guidata: specie, background e talenti scritti a mano restano del proprietario', async () => {
  const db = u => env.authenticatedContext(u).firestore();
  const sp = { tipo: 'specie', n: 'Aasimar', taglia: ['Media'], vel: 9, scuro: 18, tratti: [{ n: 'Luce', d: 'Trucchetto luce' }], ts: 1 };
  await assertSucceeds(setDoc(doc(db('p1'), 'users/p1/origini/a'), sp));
  await assertSucceeds(getDoc(doc(db('p1'), 'users/p1/origini/a')));
  await assertFails(getDoc(doc(db('p2'), 'users/p1/origini/a')));
  await assertFails(setDoc(doc(db('p2'), 'users/p1/origini/b'), sp));
  await assertFails(setDoc(doc(db('p1'), 'users/p1/origini/c'), Object.assign({}, sp, { tipo: 'classe' })));
  await assertFails(setDoc(doc(db('p1'), 'users/p1/origini/d'), Object.assign({}, sp, { altro: 1 })));
  await assertFails(setDoc(doc(db('p1'), 'users/p1/origini/e'), Object.assign({}, sp, { n: '' })));
  await assertSucceeds(setDoc(doc(db('p1'), 'users/p1/origini/f'), { tipo: 'background', n: 'Marinaio', car: ['for', 'des', 'sag'], talento: 'Allerta', sk: ['atletica', 'percezione'], str: 'Strumenti da navigatore', eq: ['Corda'], mo: 10, oro: 50, ts: 1 }));
  await assertSucceeds(setDoc(doc(db('p1'), 'users/p1/origini/g'), { tipo: 'talento', n: 'Robusto', d: '+2 PF per livello', sk: 0, pf: 2, rip: false, ts: 1 }));
  await assertSucceeds(deleteDoc(doc(db('p1'), 'users/p1/origini/f')));
  await assertFails(deleteDoc(doc(db('p2'), 'users/p1/origini/a')));
});

test('regole del tavolo: le sceglie solo il Master, anche le automazioni dei privilegi', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/regole/auto'), { resleg: true, reazmostri: false, incmostri: true, economia: false, conc: true, svenire: false, ripetuti: false, promemoria: false, prono: false, copertura: false, proposte: false, reazioni: false, bersagli: true, passivi: false, unoslot: false, durataInc: true, gittataInc: false, addestramento: true, pesante: false, ricarica: true, carico: false, terreno: true, spazioAltrui: false, nonVisto: true, oscurita: false, leggendarie: true, barbaro: true, guerriero: false, monaco: true, paladino: true, ladro: false, halfling: true, bardo: true, chierico: false, ranger: true, stregone: true, warlock: false }));
  await assertFails(setDoc(doc(db('p1'), T + '/regole/auto'), { proposte: true }));
  await assertFails(setDoc(doc(db('gm'), T + '/regole/auto'), { altro: true }));
  await assertFails(setDoc(doc(db('gm'), T + '/regole/auto'), { plancia: 'no' }));
});

test('avvisi degli attacchi di opportunità: li scrive solo il Master, li leggono i membri', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/opp/o1'), { r: 'pg1', t: 'gob', ts: 1 }));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/opp/o1')));
  await assertFails(getDoc(doc(db('x'), T + '/opp/o1')));
  await assertFails(setDoc(doc(db('p1'), T + '/opp/o2'), { r: 'pg1', t: 'gob', ts: 1 }));
  await assertFails(setDoc(doc(db('gm'), T + '/opp/o3'), { r: 'pg1', t: 'gob', ts: 1, altro: 1 }));
  await assertFails(deleteDoc(doc(db('p1'), T + '/opp/o1')));
  await assertSucceeds(deleteDoc(doc(db('gm'), T + '/opp/o1')));
});

test('numeri dei danni delle aree: li scrive solo il Master, li leggono i membri', async () => {
  await assertSucceeds(setDoc(doc(db('gm'), T + '/esiti/e1'), { ts: 1, tipo: 'Fuoco', righe: [{ id: 'gob', v: 12, ok: false }] }));
  await assertSucceeds(getDoc(doc(db('p1'), T + '/esiti/e1')));
  await assertFails(getDoc(doc(db('x'), T + '/esiti/e1')));
  await assertFails(setDoc(doc(db('p1'), T + '/esiti/e2'), { ts: 1, tipo: 'Fuoco', righe: [] }));
  await assertFails(setDoc(doc(db('gm'), T + '/esiti/e3'), { ts: 1, tipo: 'Fuoco', righe: [], altro: 1 }));
});

test('luce della pedina: il giocatore solo quella degli oggetti in mano, il Master qualsiasi', async () => {
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: { b: 6, d: 6, k: 'torcia' } }));
  // il gesto da mostrare in 3D (bere una pozione): solo { k, ts }
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { gesto: { k: 'bere', ts: 1767000000000 } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { gesto: { k: 'BERE!', ts: 1 } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { gesto: { k: 'bere', ts: 1, altro: 1 } }));
  // PF temporanei: interi da 0 a 999, sui dati pubblici e riservati della sua pedina
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { thp: 8 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { thp: -1 }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { thp: 'tanti' }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: { b: 0, d: 1.5, k: 'lanterna', sch: true } }));
  await assertSucceeds(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: null }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: { b: 18, d: 18, k: 'giorno' } }));
  await assertFails(updateDoc(doc(db('p1'), T + '/tokens/marco'), { luce: { b: 60, d: 6, k: 'torcia' } }));
  await assertSucceeds(updateDoc(doc(db('gm'), T + '/tokens/marco'), { luce: { b: 18, d: 18, k: 'giorno' } }));
});
