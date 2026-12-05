// Nebbia di guerra. Il Master la attiva per la scena e la toglie o la rimette trascinando un pennello
// (☀️ Rivela, 🌑 Copri). Lui la vede trasparente, i giocatori nera. Le pedine dei mostri e dei PNG coperte
// del tutto dalla nebbia vengono nascoste ai giocatori in automatico (pedine.js), e i giocatori non vedono
// muri e oggetti nelle zone coperte, né in 2D né in 3D.
import { db, doc, setDoc } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, vp, S, isGm, grid, on, emit, tools, toast, errMsg, confirmInline, sp } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { animOn } from './animazioni.js';

let rev = new Set(), revKey = null;
const revealed = () => { const k = S.fog.cells; if (k !== revKey) { rev = new Set(k); revKey = k; } return rev; };
export const fogOn = () => !!S.fog.on;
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
  if (!active()) return true;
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
  const key = [f.on, f.cells.length, f.cells.join(';'), b.w, b.h, g.size, g.ox, g.oy, isGm()].join('|');
  if (key === lastKey && !force) return;
  const same = lastScene === S.scene && lastKey !== '' && prevOn && f.on && prevCells;
  lastKey = key; lastScene = S.scene;
  const cur = new Set(f.cells), now = performance.now();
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
  f.cells.forEach(c => x.clearRect(...cell(c)));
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
  S.fog = { on: !!(f && f.on), cells: Array.isArray(f && f.cells) ? f.cells : [] };
  S.fogLoaded = true;
  renderFog(); renderFogPanel();
  emit('nebbia');
}
const fogRef = () => doc(db, ...sp('fog', 'main'));
async function saveFog(f) {
  const lab = f.on !== undefined && !f.cells ? (f.on ? 'Accendi la nebbia' : 'Spegni la nebbia') : 'Nebbia';
  try { await undoable(lab, [fogRef()], () => setDoc(fogRef(), f, { merge: true })); } catch (er) { toast(errMsg(er), true); }
}

/* ---------- pennello (solo Master) ---------- */
let paint = null;
function paintDown(e) {
  if (e.button !== 0) return;
  if (!S.fog.on) toast('La nebbia è spenta: accendila dalla scheda «Mappa»');
  paint = { cells: new Set(S.fog.cells), reveal: S.tool === 'reveal' };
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
    if (paint.reveal ? !paint.cells.has(k) : paint.cells.has(k)) { changed = true; paint.reveal ? paint.cells.add(k) : paint.cells.delete(k); }
  }
  if (changed) { S.fog = { on: S.fog.on, cells: Array.from(paint.cells) }; renderFog(true); }
}
function paintUp() {
  const p = paint; paint = null;
  if (p) saveFog({ cells: Array.from(p.cells) });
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
function renderFogPanel() { if (isGm()) $('fogOn').checked = !!S.fog.on; }
$('fogOn').onchange = e => saveFog({ on: e.target.checked, cells: S.fog.cells });
$('fogAllR').onclick = () => saveFog({ cells: allCells() });
$('fogAllC').onclick = e => { if (confirmInline(e.currentTarget)) saveFog({ cells: [] }); };

on('mappa', () => renderFog());
on('scena', () => { S.fog = { on: false, cells: [] }; S.fogLoaded = false; renderFog(true); });
