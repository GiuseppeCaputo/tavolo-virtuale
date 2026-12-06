// Nebbia di guerra. Il Master la attiva per la scena e la toglie o la rimette trascinando un pennello
// (☀️ Rivela, 🌑 Copri). Lui la vede trasparente, i giocatori nera. Le pedine dei mostri e dei PNG coperte
// del tutto dalla nebbia vengono nascoste ai giocatori in automatico (pedine.js), e i giocatori non vedono
// muri e oggetti nelle zone coperte, né in 2D né in 3D.
// Modalità (fog/main.mode): «a mano» (solo il pennello), «esplora» ed «memoria»: la nebbia si toglie da sola dove le
// pedine dei giocatori vedono (luci.js scrive le caselle in fog/seen.c, in comune per tutto il gruppo). Con
// Esplorazione le zone già viste e ora fuori vista restano in penombra, con Memoria scoperte; in tutte e due
// i mostri fuori vista non si vedono, e la nebbia non ferma i passi dei giocatori (si va avanti al buio).
import { db, doc, setDoc, arrayUnion } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, vp, S, isGm, grid, on, emit, tools, toast, errMsg, confirmInline, sp } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { animOn } from './animazioni.js';

let rev = new Set(), revKey = null;
const revealed = () => { const k = S.fog.rev; if (k !== revKey) { rev = new Set(k); revKey = k; } return rev; };
export const fogOn = () => !!S.fog.on;
const EXPL = ['esplora', 'memoria'];
export const fogMode = () => (!S.fog.on ? 'spenta' : EXPL.includes(S.fog.mode) ? S.fog.mode : 'mano');
export const exploring = () => EXPL.includes(fogMode());
export const isRevealed = k => revealed().has(k);
// caselle visibili ai giocatori: quelle rivelate dal Master, più quelle esplorate (tolte quelle appena ricoperte)
function calcRev(skip) {
  const f = S.fog;
  f.rev = exploring() && f.seen.length ? Array.from(new Set(f.cells.concat(skip ? f.seen.filter(k => !skip.has(k)) : f.seen))) : f.cells;
}
// per i giocatori, finché la nebbia della scena non è arrivata si considera tutto coperto
const active = () => S.fog.on || (!isGm() && !S.fogLoaded);
// la casella (colonna, riga) è visibile ai giocatori?
export const cellVisible = (c, r) => !active() || revealed().has(c + ',' + r);
// una pedina (o un'area di lato sz) è visibile se almeno una sua casella è rivelata
// caselle toccate da una pedina di lato sz in x,y (le minuscole, da ½, stanno anche su mezze caselle)
export function cellsOf(x, y, sz) {
  const out = [], s = sz || 1;
  for (let c = Math.floor(x); c < Math.ceil(x + s); c++) for (let r = Math.floor(y); r < Math.ceil(y + s); r++) out.push(c + ',' + r);
  return out;
}
export function areaVisible(x, y, sz) {
  if (!active()) return true;
  return cellsOf(x, y, sz).some(k => revealed().has(k));
}
// tutte le caselle dell'area sono rivelate? (dove un giocatore può lasciare la sua pedina)
export function areaClear(x, y, sz) {
  if (!active() || exploring()) return true;
  return cellsOf(x, y, sz).every(k => revealed().has(k));
}
// un punto della mappa (pixel) è in una casella rivelata?
export function pointVisible(px, py) {
  const g = grid();
  return cellVisible(Math.floor((px - g.ox) / g.size), Math.floor((py - g.oy) / g.size));
}
// un muro è visibile ai giocatori se tocca una zona rivelata (si controllano punti lungo il segmento)
export function segVisible(w) {
  if (!active()) return true;
  const g = grid(), n = Math.max(1, Math.ceil(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / (g.size / 2)));
  for (let i = 0; i <= n; i++) {
    const px = w.x1 + (w.x2 - w.x1) * i / n, py = w.y1 + (w.y2 - w.y1) * i / n;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (pointVisible(px + dx * g.size * .3, py + dy * g.size * .3)) return true;
  }
  return false;
}

/* ---------- disegno della nebbia ---------- */
// Quando il Master svela o copre delle caselle, ognuna sfuma in mezzo secondo (se le animazioni sono accese):
// tutto sullo stesso disegno, una casella alla volta, senza copie sovrapposte (che facevano lampeggiare la mappa).
const FADE_MS = 500;
let lastKey = '', lastScene = null, prevCells = null, prevOn = false, raf = 0;
const fades = new Map();                                    // casella → { t0, rev: true se svelata, false se coperta }
function renderFog(force) {
  const b = S.board, g = grid(), f = S.fog;
  const key = [f.on, f.rev.length, f.rev.join(';'), b.w, b.h, g.size, g.ox, g.oy, isGm()].join('|');
  if (key === lastKey && !force) return;
  const same = lastScene === S.scene && lastKey !== '' && prevOn && f.on && prevCells;
  lastKey = key; lastScene = S.scene;
  const cur = new Set(f.rev), now = performance.now();
  if (same && animOn()) {
    cur.forEach(c => { if (!prevCells.has(c)) fades.set(c, { t0: now, rev: true }); });
    prevCells.forEach(c => { if (!cur.has(c)) fades.set(c, { t0: now, rev: false }); });
  } else fades.clear();
  prevCells = cur; prevOn = f.on;
  drawFog();
}
function drawFog() {
  cancelAnimationFrame(raf); raf = 0;
  const b = S.board, g = grid(), f = S.fog, cv = $('fogCv');
  if (cv.width !== b.w || cv.height !== b.h) { cv.width = b.w; cv.height = b.h; }
  const x = cv.getContext('2d'); x.clearRect(0, 0, b.w, b.h);
  if (!f.on) return;
  x.fillStyle = isGm() ? 'rgba(10,10,30,.5)' : '#0b0a08';
  x.fillRect(0, 0, b.w, b.h);
  const cell = c => { const [cx, cy] = c.split(',').map(Number); return [g.ox + cx * g.size, g.oy + cy * g.size, g.size, g.size]; };
  f.rev.forEach(c => x.clearRect(...cell(c)));
  const now = performance.now();
  fades.forEach((d, c) => {
    const k = (now - d.t0) / FADE_MS;
    if (k >= 1) { fades.delete(c); return; }
    const r = cell(c); x.clearRect(...r);
    x.globalAlpha = d.rev ? 1 - k : k; x.fillRect(...r); x.globalAlpha = 1;
  });
  if (fades.size) raf = requestAnimationFrame(drawFog);
}
export function setFogData(f) {
  Object.assign(S.fog, { on: !!(f && f.on), cells: Array.isArray(f && f.cells) ? f.cells : [], mode: (f && f.mode) || 'mano' });
  S.fogLoaded = true; fogChanged();
}
export function setSeenData(d) { S.fog.seen = d && Array.isArray(d.c) ? d.c : []; fogChanged(); }
function fogChanged() { if (paint) return; calcRev(); renderFog(); renderFogPanel(); emit('nebbia'); }
const fogRef = () => doc(db, ...sp('fog', 'main'));
const seenRef = () => doc(db, ...sp('fog', 'seen'));
async function saveFog(f, lab, seen) {
  lab = lab || (f.on !== undefined && !f.cells ? (f.on ? 'Accendi la nebbia' : 'Spegni la nebbia') : 'Nebbia');
  const refs = seen ? [fogRef(), seenRef()] : [fogRef()];
  try {
    await undoable(lab, refs, () => Promise.all([setDoc(fogRef(), f, { merge: true }), seen ? setDoc(seenRef(), { c: seen }) : null]));
  } catch (er) { toast(errMsg(er), true); }
}
// caselle appena esplorate (luci.js): si aggiungono a quelle già viste, anche se due scrivono insieme
let addQ = new Set(), addT = 0;
export function addSeen(list) {
  list.forEach(k => { if (!S.fog.seen.includes(k)) addQ.add(k); });
  if (!addQ.size || addT) return;
  addT = setTimeout(() => {
    const ks = Array.from(addQ); addQ = new Set(); addT = 0;
    if (!ks.length || !exploring()) return;
    S.fog.seen = S.fog.seen.concat(ks); fogChanged();                     // subito sullo schermo, senza aspettare il database
    setDoc(seenRef(), { c: arrayUnion(...ks) }, { merge: true }).catch(er => console.warn('esplorazione', er));
  }, 300);
}

/* ---------- pennello (solo Master) ---------- */
let paint = null;
function paintDown(e) {
  if (e.button !== 0) return;
  if (!S.fog.on) toast('La nebbia è spenta: accendila dalla scheda «Mappa»');
  paint = { cells: new Set(S.fog.cells), removed: new Set(), reveal: S.tool === 'reveal' };
  vp.setPointerCapture(e.pointerId);
  paintAt(e);
}
function paintAt(e) {
  if (!paint) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return paintUp();
  const w = toWorld(e), g = grid();
  const c = Math.floor((w.x - g.ox) / g.size), r = Math.floor((w.y - g.oy) / g.size);
  const b = Number($('brush').value) || 1, h = Math.floor(b / 2);
  let changed = false;
  for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) {
    const cc = c + dx, rr = r + dy;
    if (cc < 0 || rr < 0) continue;
    const k = cc + ',' + rr;
    if (paint.reveal) { if (!paint.cells.has(k)) { changed = true; paint.cells.add(k); } paint.removed.delete(k); }
    else if (paint.cells.has(k) || (isRevealed(k) && !paint.removed.has(k))) { changed = true; paint.cells.delete(k); paint.removed.add(k); }
  }
  if (changed) { S.fog.cells = Array.from(paint.cells); calcRev(paint.removed); renderFog(true); }
}
function paintUp() {
  const p = paint; paint = null;
  if (!p) return;
  // coprendo zone già esplorate si tolgono anche dalle caselle viste
  const seen = S.fog.seen.some(k => p.removed.has(k)) ? S.fog.seen.filter(k => !p.removed.has(k)) : null;
  saveFog({ cells: Array.from(p.cells) }, '', seen);
}
// grandezza del pennello: 1, 3×3 o 5×5 (si ricorda nel browser)
try { $('brush').value = localStorage.getItem('tv_brush') || '3'; } catch (e) { /* niente */ }
const brushUI = () => $('brushRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === $('brush').value));
$('brushRow').querySelectorAll('button').forEach(b => { b.onclick = e => { e.stopPropagation(); $('brush').value = b.dataset.v; try { localStorage.setItem('tv_brush', b.dataset.v); } catch (er) { /* niente */ } brushUI(); }; });
brushUI();
const brushTool = { down: paintDown, move: paintAt };
tools.reveal = brushTool; tools.cover = brushTool;
vp.addEventListener('pointerup', () => { if (paint) paintUp(); });
vp.addEventListener('pointercancel', () => { if (paint) paintUp(); });
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ['reveal', 'cover'].includes(S.tool) && !e.target.closest('input,textarea,select,[contenteditable]')) setTool('move');
});

/* ---------- scheda «Mappa»: accendere, rivelare o coprire tutto ---------- */
function allCells() {
  const b = S.board, g = grid(), out = [];
  const cols = Math.ceil((b.w - g.ox) / g.size), rows = Math.ceil((b.h - g.oy) / g.size);
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) out.push(c + ',' + r);
  return out;
}
function renderFogPanel() {
  if (!isGm()) return;
  $('fogMode').value = fogMode();
  $('fogExplRow').hidden = !exploring();
}
const NOMI_MODO = { spenta: 'Spegni la nebbia', mano: 'Nebbia a mano', esplora: 'Nebbia: esplorazione', memoria: 'Nebbia: memoria' };
$('fogMode').onchange = e => {
  const m = e.target.value;
  saveFog(m === 'spenta' ? { on: false } : { on: true, mode: m, cells: S.fog.cells }, NOMI_MODO[m]);
  // l'esplorazione si basa su quello che vedono le pedine: serve la luce dinamica
  if (EXPL.includes(m) && !(S.board && S.board.dinamica)) {
    setDoc(doc(db, ...sp('board', 'main')), { dinamica: true }, { merge: true }).catch(er => toast(errMsg(er), true));
    toast('Ho acceso anche «Luce dinamica e linea di vista»: serve per sapere cosa vedono le pedine');
  }
};
$('fogAllR').onclick = () => saveFog({ cells: allCells() });
$('fogAllC').onclick = e => { if (confirmInline(e.currentTarget)) saveFog({ cells: [] }, '', S.fog.seen.length ? [] : null); };
$('fogExplReset').onclick = e => { if (confirmInline(e.currentTarget, 'Azzera?')) saveFog({}, 'Azzera l\'esplorazione', []); };

on('mappa', () => renderFog());
on('scena', () => { S.fog = { on: false, cells: [], seen: [], mode: 'mano', rev: [] }; S.fogLoaded = false; renderFog(true); });
