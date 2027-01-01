// Stato condiviso del tavolo da gioco e piccole utilità usate da tutti i moduli.
// Gli altri file leggono e scrivono S.qualcosa; quando un dato cambia si "avvisa" con emit()
// e ogni modulo ridisegna la sua parte (vedi on()).

export const $ = id => document.getElementById(id);
export const vp = $('viewport'), world = $('world');
export const tid = new URLSearchParams(location.search).get('t');
export const SVGNS = 'http://www.w3.org/2000/svg';
export const DEFAULT_BOARD = { w: 1500, h: 1000, grid: { size: 50, ox: 0, oy: 0, show: true }, mapUrl: '', mapPath: '' };

export const S = {
  user: null, role: null, table: null,
  board: DEFAULT_BOARD, tokens: [], members: [], rolls: [], rollsLoaded: false,
  scene: null, scenes: [],       // scena che si sta guardando (per i giocatori: quella in onda); elenco delle scene (solo Master)
  fog: { on: false, cells: [], seen: [], mode: 'mano', rev: [] }, // nebbia di guerra della scena: caselle rivelate «colonna,riga» (rev = rivelate + esplorate)
  walls: [], props: [], draws: [],                     // muri come li vede chi guarda (il Master vede anche le porte segrete)
  cam: { x: 0, y: 0, z: 1 }, fitted: false, selected: null,
  tool: 'move',                  // strumento in uso (vedi menu.js)
  mode3d: false,                 // vista 3D aperta (vista3d.js)
};
// Strumenti della mappa: ogni modulo registra qui cosa fare con il puntatore quando il suo strumento è attivo.
// tools.nome = { down(e), move(e) }  – down riceve anche tasto destro e centrale.
export const tools = {};
// Agganci tra moduli che non si importano a vicenda (per esempio: il ping mostrato anche nella vista 3D)
export const hooks = {};
export const isGm = () => S.role === 'gm';
// percorso dei dati della scena che si sta guardando: tables/{tavolo}/scenes/{scena}/...
export const sp = (...p) => ['tables', tid, 'scenes', S.scene, ...p];
export const grid = () => S.board.grid || DEFAULT_BOARD.grid;
// telefono (schermo stretto): stessa soglia delle regole @media (max-width:800px) del CSS
// si sta scrivendo in un campo (lì Ctrl+Z, Canc… restano quelli del testo); caselle e pulsanti non contano
export const typing = e => !!(e.target && e.target.closest && e.target.closest('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]):not([type=color]), textarea, select, [contenteditable]'));
export const phone = () => window.matchMedia('(max-width:800px)').matches;

/* ---------- avvisi tra moduli ---------- */
// Eventi: 'tavolo', 'membri', 'mappa', 'pedine', 'tiri', 'selezione', 'muri', 'oggetti', 'disegni', 'strumento', 'camera', 'scena', 'scene', 'nebbia'
const handlers = {};
export function on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); }
export function emit(evt) { (handlers[evt] || []).forEach(fn => fn()); }

export function select(id) { S.selected = id; emit('selezione'); }

/* ---------- utilità ---------- */
export function toast(msg, err) {
  const t = $('toast'); t.textContent = String(msg).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]\uFE0F?(\u200D[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?)*\s?/gu, '').trim(); t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; clearInterval(toast.p); }, 2800);
  // anche se una finestra si apre mentre l'avviso è visibile, l'avviso si sposta
  posToast(t); clearInterval(toast.p); toast.p = setInterval(() => posToast(t), 200);
}
// l'avviso non si sovrappone a finestre e carte aperte: scende sotto quella che coprirebbe (o sale sopra); se non c'è
// spazio, va in fondo allo schermo
const FINESTRE = '#modalCard, #cropCard, #setWin .setBox, #crWin .crIn, #lvWin .crIn, #vfWin .crIn, #attCarte, #tsCarta, #legCarta, #attMira, #mvBanner, #propCarta, #scWin, #cbFloat';
function posToast(t) {
  const prima = t.style.top; t.style.top = '';
  const r = t.getBoundingClientRect(); if (!r.height) { t.style.top = prima; return; }
  const vis = e => !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const boxes = [...document.querySelectorAll(FINESTRE)].filter(vis).map(e => e.getBoundingClientRect()).filter(b => b.width && b.height);
  const tocca = y => boxes.find(b => y < b.bottom + 6 && y + r.height > b.top - 6 && r.left < b.right && r.right > b.left);
  let y = r.top, b, n = 0;
  while ((b = tocca(y)) && n++ < 10) y = b.bottom + 10;
  if (y + r.height > innerHeight - 8) {                          // sotto non c'è spazio: sopra la prima che copriva, o in fondo
    const sopra = tocca(r.top), su = sopra ? sopra.top - r.height - 10 : -1;
    y = su >= 8 && !tocca(su) ? su : innerHeight - r.height - 8;
  }
  if (Math.abs(y - r.top) > 1) t.style.top = Math.round(y) + 'px';
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ERR = { 'permission-denied': 'Operazione non permessa', 'storage/unauthorized': 'Caricamento dell\'immagine rifiutato dallo Storage (permessi o regole dello Storage non aggiornate)',
  'storage/quota-exceeded': 'Spazio esaurito', 'unavailable': 'Connessione assente: riprovo appena torna' };
export const errMsg = e => ERR[e && e.code] || (e && e.message) || 'Errore';
// conferma senza finestre: il primo clic arma il pulsante, il secondo esegue
export function confirmInline(btn, text = 'Sicuro?') {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 2500);
  return false;
}
export const memberName = uid => (S.members.find(m => m.id === uid) || {}).name || '?';
// colore stabile per ogni utente (tiri, frecce, ping)
export function userColor(uid) {
  let h = 0; for (const c of String(uid)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 'hsl(' + (h % 360) + ',65%,62%)';
}
export const initials = n => { const w = String(n || '?').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); };
// crea un elemento SVG con i suoi attributi e lo aggiunge a parent
export function svgEl(parent, tag, attrs) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e); return e;
}
