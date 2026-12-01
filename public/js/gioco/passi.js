// Giocatori: W A S D (o le frecce) muovono la propria pedina di una casella, fuori dal combattimento.
// Due tasti insieme (W + D) = diagonale. In combattimento si trascina come sempre (niente passi per sbaglio).
// Quale pedina: l'ultima che il giocatore ha toccato; se ne ha una sola, quella.
// Il passo lo controlla il server (funzione «muovi»: oggetti, nebbia, bordi); qui si fermano i muri.
// Un passo alla volta verso il server: mentre uno è in viaggio, gli altri tasti spostano la meta.
import { $, S, isGm, toast, grid } from './stato.js';
import { moveTo } from './pedine.js';
import { combatOn } from './combattimento.js';
import { centerOn } from './camera.js';
import { wallBlocks } from './muristili.js';

const KEYS = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0], arrowdown: [0, 1], arrowright: [1, 0] };
const held = new Set();
let lastId = null, busy = false, goal = null, warned = 0;

const mine = () => S.tokens.filter(t => t.owner === S.user.uid);
$('tokens').addEventListener('pointerdown', e => { const el = e.target.closest('.token'); if (el) { const t = S.tokens.find(o => o.id === el.dataset.id); if (t && t.owner === S.user.uid) lastId = t.id; } }, true);
function pick() {
  const own = mine(); if (!own.length) return null;
  return own.find(t => t.id === lastId) || (own.length === 1 ? own[0] : null);
}
// il segmento tra i centri attraversa un muro che blocca?
function crosses(ax, ay, bx, by) {
  const ccw = (p, q, r) => (r[1] - p[1]) * (q[0] - p[0]) > (q[1] - p[1]) * (r[0] - p[0]);
  return (S.walls || []).some(w => wallBlocks(w) && (() => {
    const A = [ax, ay], B = [bx, by], C = [w.x1, w.y1], D = [w.x2, w.y2];
    return ccw(A, C, D) !== ccw(B, C, D) && ccw(A, B, C) !== ccw(A, B, D);
  })());
}
function step(dx, dy) {
  const t = pick();
  if (!t) { if (mine().length > 1) toast('Tocca la pedina che vuoi muovere, poi usa W A S D'); return; }
  const from = goal && goal.id === t.id ? goal : { id: t.id, x: t.x, y: t.y };
  const nx = from.x + dx, ny = from.y + dy, sz = t.size || 1, gr = grid(), c = (v, o) => o + (v + sz / 2) * gr.size;
  if (crosses(c(from.x, gr.ox), c(from.y, gr.oy), c(nx, gr.ox), c(ny, gr.oy))) { toast('Lì c\'è un muro'); return; }
  goal = { id: t.id, x: nx, y: ny };
  send(t);
}
async function send(t) {
  if (busy) return;
  busy = true;
  try {
    while (goal && goal.id === t.id) {
      const g = goal, cur = S.tokens.find(o => o.id === t.id) || t;
      if (cur.x === g.x && cur.y === g.y) { goal = null; break; }
      try { await moveTo(cur, g.x, g.y); } catch (er) { toast(er.message || 'Non puoi andare lì', true); goal = null; break; }
      if (goal === g) goal = null;
      follow(t.id);
    }
  } finally { busy = false; }
}
// se la pedina esce dalla parte centrale dello schermo, la mappa la segue
function follow(id) {
  const el = $('tokens').querySelector('[data-id="' + id + '"]'), vp = $('viewport'); if (!el || !vp) return;
  const r = el.getBoundingClientRect(), v = vp.getBoundingClientRect(), mx = v.width * .18, my = v.height * .18;
  if (r.left < v.left + mx || r.right > v.right - mx || r.top < v.top + my || r.bottom > v.bottom - my) centerOn(S.tokens.find(o => o.id === id));
}
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!KEYS[k] || isGm() || S.mode3d || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  if (combatOn()) { if (Date.now() - warned > 4000) { warned = Date.now(); toast('In combattimento la pedina si muove trascinandola'); } return; }
  held.add(k);
  let dx = 0, dy = 0;
  held.forEach(h => { dx += KEYS[h][0]; dy += KEYS[h][1]; });
  dx = Math.sign(dx); dy = Math.sign(dy);
  if (dx || dy) step(dx, dy);
});
window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => held.clear());
