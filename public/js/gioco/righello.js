// Righello condiviso: strumento «📏 Righello». Si trascina da una casella all'altra e compare la distanza
// in metri e caselle (regola 2024: ogni casella 1,5 m, anche in diagonale). Mentre misuri, gli altri
// vedono la tua linea nel tuo colore; quando rilasci resta un paio di secondi e poi sparisce.
// Dati: scenes/{sid}/rulers/{uid} = { a: [colonna, riga], b: [colonna, riga], ts } (uno per persona).
import { db, doc, collection, setDoc, deleteDoc, onSnapshot } from '../firebase.js';
import { $, S, sp, grid, on, tools, svgEl, userColor } from './stato.js';
import { toWorld } from './camera.js';

const KEEP = 2500, SEND = 120;
let mine = null, others = {}, unsub = null, lastSend = 0, sendT = 0, clearT = 0;
const myRef = () => doc(db, ...sp('rulers', S.user.uid));
const cellOf = w => { const g = grid(); return [Math.max(0, Math.floor((w.x - g.ox) / g.size)), Math.max(0, Math.floor((w.y - g.oy) / g.size))]; };

// strumento
function down(e) {
  if (e.button !== 0) return;
  clearTimeout(clearT);
  const c = cellOf(toWorld(e));
  mine = { a: c, b: c.slice() };
  draw(); send(true);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
function move(e) {
  if (!mine) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return up();
  const c = cellOf(toWorld(e));
  if (c[0] === mine.b[0] && c[1] === mine.b[1]) return;
  mine.b = c; draw(); send(false);
}
function up() {
  window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
  if (!mine) return;
  send(true);
  clearT = setTimeout(() => { mine = null; draw(); deleteDoc(myRef()).catch(() => {}); }, KEEP);
}
// invio agli altri al massimo ogni 120 ms
function send(now) {
  clearTimeout(sendT);
  const go = () => { lastSend = Date.now(); if (mine) setDoc(myRef(), { a: mine.a, b: mine.b, ts: Date.now() }).catch(() => {}); };
  if (now || Date.now() - lastSend > SEND) go(); else sendT = setTimeout(go, SEND);
}
tools.ruler = { down, move: () => {} };

// disegno: la mia linea e quelle degli altri
function line(gEl, r, color) {
  const g = grid(), cx = c => g.ox + (c + .5) * g.size;
  const x1 = cx(r.a[0]), y1 = g.oy + (r.a[1] + .5) * g.size, x2 = cx(r.b[0]), y2 = g.oy + (r.b[1] + .5) * g.size;
  const cells = Math.max(Math.abs(r.b[0] - r.a[0]), Math.abs(r.b[1] - r.a[1]));
  const z = S.cam.z || 1, w = Math.max(g.size * .07, 3 / z), dot = Math.max(g.size * .12, 5 / z);
  svgEl(gEl, 'line', { x1, y1, x2, y2, stroke: '#000', 'stroke-width': w + 3, 'stroke-linecap': 'round', opacity: .5 });
  svgEl(gEl, 'line', { x1, y1, x2, y2, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-dasharray': (w * 2.5) + ' ' + (w * 1.5) });
  svgEl(gEl, 'circle', { cx: x1, cy: y1, r: dot, fill: color, stroke: '#000', 'stroke-width': 1.5 });
  svgEl(gEl, 'circle', { cx: x2, cy: y2, r: dot, fill: color, stroke: '#000', 'stroke-width': 1.5 });
  const label = (cells * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m · ' + cells + (cells === 1 ? ' casella' : ' caselle');
  const fs = Math.max(g.size * .3, 14 / z), tw = label.length * fs * .56 + fs, lx = x2, ly = y2 - dot - fs * 1.1;
  svgEl(gEl, 'rect', { x: lx - tw / 2, y: ly - fs * .85, width: tw, height: fs * 1.45, rx: fs * .5, fill: 'rgba(15,12,8,.9)', stroke: color, 'stroke-width': 2 });
  svgEl(gEl, 'text', { x: lx, y: ly + fs * .1, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = label;
}
function draw() {
  const sv = $('arrows');
  let gEl = sv.querySelector('g.rulers');
  if (!gEl) gEl = svgEl(sv, 'g', { class: 'rulers' });
  gEl.innerHTML = '';
  Object.entries(others).forEach(([uid, r]) => line(gEl, r, userColor(uid)));
  if (mine) line(gEl, mine, userColor(S.user.uid));
}

// righelli degli altri (della scena che si sta guardando)
on('scena', () => {
  if (unsub) unsub(); others = {}; draw();
  if (!S.scene) return;
  unsub = onSnapshot(collection(db, ...sp('rulers')), s => {
    others = {};
    s.docs.forEach(d => {
      const r = d.data();
      if (d.id === S.user.uid || !Array.isArray(r.a) || !Array.isArray(r.b)) return;
      if (Date.now() - (r.ts || 0) > 60000) return;           // rimasto lì da una pagina chiusa di colpo
      others[d.id] = r;
    });
    draw();
  }, () => {});
});
on('mappa', draw);
on('camera', () => { if (mine || Object.keys(others).length) draw(); });
