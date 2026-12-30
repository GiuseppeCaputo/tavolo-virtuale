// Terreno difficile (blocco 6). Il Master lo segna sulla mappa con un pennello, come la nebbia (menu degli strumenti,
// gruppo «Terreno difficile»: Segna / Togli, grandezza, «Lo vedono» o «Nascosto» per i giocatori). Ogni scena ha il suo:
// scenes/{id}/terreno/main = { cells: ['x,y'…], vis: true|false }. Entrare in una casella segnata costa il doppio
// (movimento.js, regola «Terreno difficile»); nascosto, i giocatori non lo vedono ma il costo vale lo stesso.
// In 2D si disegna tratteggiato in oro sotto la nebbia; in 3D è una tinta sul pavimento (vista3d.js, terrenoSulPavimento).
import { db, doc, setDoc } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, vp, S, isGm, grid, on, emit, tools, toast, errMsg, confirmInline, sp } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { auto } from './regoleauto.js';

S.terreno = { cells: [], vis: true };
let celle = new Set();
export const terrenoVisibile = () => isGm() || S.terreno.vis !== false;
// la pedina di lato sz in x,y tocca il terreno difficile? (basta una casella)
export function suTerreno(x, y, sz) {
  if (!celle.size || !auto('terreno')) return false;
  const s = sz || 1;
  for (let c = Math.floor(x); c < Math.ceil(x + s); c++) for (let r = Math.floor(y); r < Math.ceil(y + s); r++) if (celle.has(c + ',' + r)) return true;
  return false;
}
export function setTerrenoData(d) {
  S.terreno = { cells: d && Array.isArray(d.cells) ? d.cells : [], vis: !(d && d.vis === false) };
  if (paint) return;
  celle = new Set(S.terreno.cells); disegna(); pannello(); emit('terreno');
}
const ref = () => doc(db, ...sp('terreno', 'main'));
async function salva(f, lab) {
  try { await undoable(lab || 'Terreno difficile', [ref()], () => setDoc(ref(), f, { merge: true })); }
  catch (er) { toast(errMsg(er), true); }
}

/* ---------- disegno 2D: tratteggio in oro (per il Master più chiaro e a puntini se è nascosto ai giocatori) ---------- */
export function tratteggio(x, px, py, s, alpha) {
  x.save(); x.beginPath(); x.rect(px, py, s, s); x.clip();
  x.strokeStyle = 'rgba(214,160,72,' + (alpha * .75) + ')'; x.lineWidth = Math.max(2, s * .07);
  for (let k = -s; k < s; k += s / 4) { x.beginPath(); x.moveTo(px + k, py + s); x.lineTo(px + k + s, py); x.stroke(); }
  x.restore();
}
function disegna() {
  const b = S.board, g = grid(), cv = $('terrCv'); if (!cv || !b) return;
  if (cv.width !== b.w || cv.height !== b.h) { cv.width = b.w; cv.height = b.h; }
  const x = cv.getContext('2d'); x.clearRect(0, 0, b.w, b.h);
  if (!terrenoVisibile() || !celle.size) return;
  const nasc = S.terreno.vis === false, a = nasc ? .55 : 1;
  x.strokeStyle = 'rgba(214,160,72,' + (.55 * a) + ')';
  celle.forEach(k => {
    const [c, r] = k.split(',').map(Number), px = g.ox + c * g.size, py = g.oy + r * g.size;
    x.fillStyle = 'rgba(214,160,72,' + (.1 * a) + ')'; x.fillRect(px, py, g.size, g.size);
    tratteggio(x, px, py, g.size, a);
    x.setLineDash(nasc ? [4, 4] : []); x.lineWidth = 1; x.strokeRect(px + .5, py + .5, g.size - 1, g.size - 1);
  });
  x.setLineDash([]);
}
['mappa', 'scena', 'membri'].forEach(ev => on(ev, disegna));

/* ---------- pennello (solo Master) ---------- */
let paint = null;
function giu(e) {
  if (e.button !== 0) return;
  paint = { cells: new Set(celle), segna: S.tool === 'terrSegna' };
  vp.setPointerCapture(e.pointerId);
  muovi(e);
}
function muovi(e) {
  if (!paint) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return su();
  const w = toWorld(e), g = grid();
  const c = Math.floor((w.x - g.ox) / g.size), r = Math.floor((w.y - g.oy) / g.size);
  const b = Number($('terrBrush').value) || 1, h = Math.floor(b / 2);
  let cambiato = false;
  for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) {
    const cc = c + dx, rr = r + dy; if (cc < 0 || rr < 0) continue;
    const k = cc + ',' + rr;
    if (paint.segna ? !paint.cells.has(k) : paint.cells.has(k)) { cambiato = true; if (paint.segna) paint.cells.add(k); else paint.cells.delete(k); }
  }
  if (cambiato) { celle = paint.cells; disegna(); }
}
function su() {
  const p = paint; paint = null; if (!p) return;
  celle = p.cells; S.terreno.cells = Array.from(p.cells); emit('terreno');
  salva({ cells: S.terreno.cells }, p.segna ? 'Segna terreno difficile' : 'Togli terreno difficile');
}
const pennello = { down: giu, move: muovi };
tools.terrSegna = pennello; tools.terrTogli = pennello;
vp.addEventListener('pointerup', () => { if (paint) su(); });
vp.addEventListener('pointercancel', () => { if (paint) su(); });
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ['terrSegna', 'terrTogli'].includes(S.tool) && !e.target.closest('input,textarea,select,[contenteditable]')) setTool('move');
});

/* ---------- le opzioni nel menu ---------- */
function pannello() {
  if (!$('terrVisRow')) return;
  $('terrVisRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.v === '1') === (S.terreno.vis !== false)));
}
if ($('terrBrushRow')) {
  try { $('terrBrush').value = localStorage.getItem('tv_terrBrush') || '1'; } catch (e) { /* niente */ }
  const ui = () => $('terrBrushRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === $('terrBrush').value));
  $('terrBrushRow').querySelectorAll('button').forEach(b => { b.onclick = e => { e.stopPropagation(); $('terrBrush').value = b.dataset.v; try { localStorage.setItem('tv_terrBrush', b.dataset.v); } catch (er) { /* niente */ } ui(); }; });
  ui();
  $('terrVisRow').querySelectorAll('button').forEach(b => { b.onclick = e => {
    e.stopPropagation(); const vis = b.dataset.v === '1';
    S.terreno.vis = vis; pannello(); disegna(); emit('terreno');
    salva({ vis }, vis ? 'Terreno difficile visibile ai giocatori' : 'Terreno difficile nascosto ai giocatori');
  }; });
  $('terrClear').onclick = e => {
    e.stopPropagation();
    if (!celle.size) return toast('In questa scena non c\'è terreno difficile');
    if (confirmInline(e.currentTarget, 'Cancello?')) { celle = new Set(); S.terreno.cells = []; disegna(); emit('terreno'); salva({ cells: [] }, 'Cancella il terreno difficile'); }
  };
  pannello();
}
