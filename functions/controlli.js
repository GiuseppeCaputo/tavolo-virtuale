// Cosa fanno le funzioni del server, con tutti i controlli. Ricevono il database (Firestore di firebase-admin,
// o quello finto delle prove), l'utente che chiama e i dati inviati dal browser.
import { rollFormula, propCells, onPropCells, cellsOf } from './logica.js';

export class Errore extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const DEFAULT_GRID = { size: 50, ox: 0, oy: 0 };
const idOk = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

// il ruolo dell'utente nel tavolo ('gm' o 'player'), oppure errore se non ne fa parte
async function membro(db, tid, uid) {
  if (!uid) throw new Errore('unauthenticated', 'Devi accedere');
  if (!idOk(tid)) throw new Errore('invalid-argument', 'Tavolo non valido');
  const m = await db.doc('tables/' + tid + '/members/' + uid).get();
  if (!m.exists) throw new Errore('permission-denied', 'Non fai parte di questo tavolo');
  return m.data();
}

/* Tiro di dado: {tid, formula, label, secret, ini} → il risultato viene scritto in rolls, o in gmRolls se segreto.
   Segreto del Master: lo vede solo il Master. Segreto di un giocatore: lo vedono lui e il Master; gli altri non sanno
   nemmeno che c'è stato.
   ini: id della pedina di cui è il tiro d'iniziativa (solo il proprietario o il Master) → il combattimento lo usa. */
export async function tira(db, uid, data, rnd) {
  // «riscaldamento»: il browser chiama la funzione a vuoto all'apertura del tavolo, così il primo tiro
  // vero non aspetta l'avvio del server (che dopo un po' di inattività si spegne)
  if (data && data.warm) return { ok: true };
  const d = data || {}, me = await membro(db, d.tid, uid);
  const formula = String(d.formula || '').slice(0, 80), label = String(d.label || '').trim().slice(0, 40);
  const secret = !!d.secret, gm = me.role === 'gm';
  let ini = '';
  if (d.ini !== undefined && d.ini !== null && d.ini !== '') {
    if (!idOk(d.ini)) throw new Errore('invalid-argument', 'Pedina non valida');
    const t = await db.doc('tables/' + d.tid + '/tokens/' + d.ini).get();
    if (!t.exists) throw new Errore('not-found', 'Pedina non trovata');
    if (!gm && t.data().owner !== uid) throw new Errore('permission-denied', 'Non è la tua pedina');
    ini = d.ini;
  }
  let r;
  try { r = rollFormula(formula, rnd); } catch (e) { throw new Errore('invalid-argument', e.message); }
  const name = String(me.name || '?').slice(0, 40), ts = Date.now();
  const doc = { by: uid, name, formula, label, total: r.total, parts: r.parts, crit: r.crit, ts };
  if (ini) doc.ini = ini;
  if (secret) doc.secret = true;
  const ref = db.collection('tables/' + d.tid + '/' + (secret ? 'gmRolls' : 'rolls')).doc();
  await ref.set(doc);
  return Object.assign({ id: ref.id }, doc);       // il risultato completo: il browser lo mostra subito
}

/* Spostamento di una pedina da parte di un giocatore: {tid, id, x, y}
   Controlla che la pedina sia sua, visibile e nella scena in onda, che la casella sia dentro la mappa
   e che non ci sia un oggetto. Le pedine «presenti in tutte le scene» hanno una posizione per scena (pos.{scena}). */
// Spostamento: {tid, id, x, y}. Le pedine minuscole (taglia ½) vanno anche sulle mezze caselle.
// Gruppo (grp): spostando una pedina si spostano tutte quelle del gruppo nella scena, della stessa distanza;
// il giocatore muove un gruppo se ci ha almeno una pedina sua, e ogni pedina deve finire in un posto libero.
export async function muovi(db, uid, data) {
  if (data && data.warm) return { ok: true };
  const d = data || {}, me = await membro(db, d.tid, uid);
  if (!idOk(d.id)) throw new Errore('invalid-argument', 'Pedina non valida');
  const x = d.x, y = d.y, half = v => Number.isInteger(v * 2);
  if (typeof x !== 'number' || typeof y !== 'number' || !half(x) || !half(y) || x < 0 || y < 0 || x > 2000 || y > 2000) throw new Errore('invalid-argument', 'Posizione non valida');
  // percorso tracciato (tappe tra la partenza e l'arrivo): al massimo 20 caselle valide
  const via = d.via === undefined ? [] : d.via;
  if (!Array.isArray(via) || via.length > 20 || via.some(p => !Array.isArray(p) || p.length !== 2 || p.some(v => typeof v !== 'number' || !half(v) || v < 0 || v > 2000)))
    throw new Errore('invalid-argument', 'Percorso non valido');
  const base = 'tables/' + d.tid;
  const tav = await db.doc(base).get(), active = tav.exists ? tav.data().active : '';
  if (!active) throw new Errore('failed-precondition', 'Il Master non ha ancora aperto il tavolo');
  const t = await db.doc(base + '/tokens/' + d.id).get();
  if (!t.exists) throw new Errore('not-found', 'Pedina non trovata');
  const tok = t.data(), scena = tok.scene || active, gm = me.role === 'gm';
  const posOf = p => p.scene === '*' && p.pos && p.pos[active] ? p.pos[active] : { x: p.x, y: p.y };
  const here = p => p.scene === '*' || (p.scene || active) === active;
  // chi si muove: la pedina, oppure tutto il suo gruppo in questa scena (anche le pedine nascoste ai giocatori)
  let list = [{ col: 'tokens', id: d.id, p: tok }];
  if (tok.grp) {
    list = [];
    for (const col of ['tokens', 'gmTokens'])
      (await db.collection(base + '/' + col).get()).docs.forEach(s2 => { const p = s2.data(); if (p.grp === tok.grp && (s2.id === d.id || here(p))) list.push({ col, id: s2.id, p }); });
  }
  const from = posOf(tok), dx = x - from.x, dy = y - from.y;
  if (list.some(m => (m.p.size || 1) >= 1) && (!Number.isInteger(dx) || !Number.isInteger(dy))) throw new Errore('invalid-argument', 'Posizione non valida');
  if (!gm) {
    if (!list.some(m => m.col === 'tokens' && m.p.owner === uid)) throw new Errore('permission-denied', 'Non puoi muovere questa pedina');
    if (scena !== active && scena !== '*') throw new Errore('failed-precondition', 'Questa pedina non è nella scena in onda');
    const b = await db.doc(base + '/scenes/' + active + '/board/main').get();
    const board = b.exists ? b.data() : {}, g = Object.assign({}, DEFAULT_GRID, board.grid || {});
    const cols = Math.ceil(((board.w || 1500) - g.ox) / g.size), rows = Math.ceil(((board.h || 1000) - g.oy) / g.size);
    const pc = propCells((await db.collection(base + '/scenes/' + active + '/props').get()).docs.map(p => p.data()), g);
    // nebbia di guerra: il giocatore non può lasciare le pedine su caselle coperte (tutte devono essere rivelate);
    // con Esplorazione e Memoria la nebbia si toglie camminando, quindi non ferma i passi
    const f = await db.doc(base + '/scenes/' + active + '/fog/main').get(), fog = f.exists ? f.data() : {};
    if (fog.mode === 'esplora' || fog.mode === 'memoria') fog.on = false;
    const rev = new Set(Array.isArray(fog.cells) ? fog.cells : []);
    // l'arrivo e ogni tappa, per tutte le pedine del gruppo
    for (const [vx, vy] of via.concat([[x, y]])) for (const m of list) {
      const p0 = posOf(m.p), nx = p0.x + vx - from.x, ny = p0.y + vy - from.y, sz = m.p.size || 1;
      if (nx < 0 || ny < 0 || nx + sz > cols || ny + sz > rows) throw new Errore('out-of-range', 'Fuori dalla mappa');
      if (onPropCells(pc, nx, ny, sz)) throw new Errore('failed-precondition', 'In quella casella c\'è un oggetto');
      if (fog.on && cellsOf(nx, ny, sz).some(k => !rev.has(k))) throw new Errore('failed-precondition', 'Lì c\'è la nebbia: non puoi andarci');
    }
  }
  // tutte insieme in un'unica scrittura: chi guarda vede il gruppo muoversi in blocco, non una pedina alla volta
  const b = db.batch();
  for (const m of list) {
    const p0 = posOf(m.p), nx = p0.x + dx, ny = p0.y + dy;
    // il percorso (pp: partenza, tappe, arrivo) serve a chi guarda per farla camminare di lì; senza tappe resta vuoto
    const pp = via.length ? [p0.x, p0.y].concat(...via.map(([vx, vy]) => [p0.x + vx - from.x, p0.y + vy - from.y]), [nx, ny]) : [];
    b.update(db.doc(base + '/' + m.col + '/' + m.id), m.p.scene === '*' ? { ['pos.' + active]: { x: nx, y: ny }, pp } : { x: nx, y: ny, pp });   // anche le pedine presenti in tutte le scene (i personaggi)
  }
  await b.commit();
  return { x, y };
}
