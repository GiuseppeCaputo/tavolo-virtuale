// Passi di una casella con W A S D (o le frecce) nella vista 3D, guardando da una pedina: avanti, indietro e di lato
// rispetto a dove si guarda (la visuale si gira trascinando con il mouse). Fuori dal combattimento.
// Il passo lo controlla il server per i giocatori (funzione «muovi»: oggetti, nebbia, bordi); qui si fermano i muri.
// Un passo alla volta verso il server: mentre uno è in viaggio, gli altri tasti spostano la meta.
import { S, toast, grid } from './stato.js';
import { moveTo } from './pedine.js';
import { wallBlocks } from './muristili.js';

let busy = false, goal = null, warnT = 0;
// il segmento tra i centri attraversa un muro che blocca?
function crosses(ax, ay, bx, by) {
  const ccw = (p, q, r) => (r[1] - p[1]) * (q[0] - p[0]) > (q[1] - p[1]) * (r[0] - p[0]);
  return (S.walls || []).some(w => wallBlocks(w) && (() => {
    const A = [ax, ay], B = [bx, by], C = [w.x1, w.y1], D = [w.x2, w.y2];
    return ccw(A, C, D) !== ccw(B, C, D) && ccw(A, B, C) !== ccw(A, B, D);
  })());
}
export function passo(t, dx, dy) {
  if (!t || (!dx && !dy)) return;
  const from = goal && goal.id === t.id ? goal : { id: t.id, x: t.x, y: t.y };
  const nx = from.x + dx, ny = from.y + dy, sz = t.size || 1, gr = grid(), c = (v, o) => o + (v + sz / 2) * gr.size;
  if (crosses(c(from.x, gr.ox), c(from.y, gr.oy), c(nx, gr.ox), c(ny, gr.oy))) { if (Date.now() - warnT > 1500) { warnT = Date.now(); toast('Lì c\'è un muro'); } return; }
  if (nx < 0 || ny < 0) return;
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
    }
  } finally { busy = false; }
}
