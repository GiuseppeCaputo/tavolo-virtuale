// Percorsi sulla griglia: da una casella alle altre girando intorno a muri, finestre e porte chiuse.
// Ogni passo (anche in diagonale) vale una casella, come nelle regole 2024. Lo usa il movimento a caselle in 3D.
import { S, grid } from './stato.js';
import { wallBlocks } from './muristili.js';

// i due segmenti si toccano (estremi compresi)?
export function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const on = (px, py, qx, qy, rx, ry) => Math.min(px, qx) - .01 <= rx && rx <= Math.max(px, qx) + .01 && Math.min(py, qy) - .01 <= ry && ry <= Math.max(py, qy) + .01;
  const o1 = o(ax, ay, bx, by, cx, cy), o2 = o(ax, ay, bx, by, dx, dy), o3 = o(cx, cy, dx, dy, ax, ay), o4 = o(cx, cy, dx, dy, bx, by);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && on(ax, ay, bx, by, cx, cy)) || (o2 === 0 && on(ax, ay, bx, by, dx, dy)) ||
         (o3 === 0 && on(cx, cy, dx, dy, ax, ay)) || (o4 === 0 && on(cx, cy, dx, dy, bx, by));
}

// muri della scena divisi in «secchi» (per controllare solo quelli vicini); si rifanno solo se i muri cambiano
let wb = { key: null };
function wallBuckets(g) {
  const key = JSON.stringify(S.walls || []) + '|' + g.size;
  if (wb.key === key) return wb;
  const B = g.size * 2, buckets = {};
  (S.walls || []).filter(wallBlocks).forEach(w => {
    for (let bx = Math.floor(Math.min(w.x1, w.x2) / B); bx <= Math.floor(Math.max(w.x1, w.x2) / B); bx++)
      for (let by = Math.floor(Math.min(w.y1, w.y2) / B); by <= Math.floor(Math.max(w.y1, w.y2) / B); by++)
        (buckets[bx + ',' + by] = buckets[bx + ',' + by] || []).push(w);
  });
  wb = { key, B, buckets };
  return wb;
}

// il passo dalla casella (x1,y1) a (x2,y2) di una pedina di lato sz attraversa un muro?
export function stepBlocked(x1, y1, x2, y2, sz) {
  const g = grid(), { B, buckets } = wallBuckets(g);
  const ctr = (x, y) => [g.ox + (x + sz / 2) * g.size, g.oy + (y + sz / 2) * g.size];
  const [ax, ay] = ctr(x1, y1), [bx, by] = ctr(x2, y2), seen = new Set();
  for (let i = Math.floor(Math.min(ax, bx) / B); i <= Math.floor(Math.max(ax, bx) / B); i++)
    for (let j = Math.floor(Math.min(ay, by) / B); j <= Math.floor(Math.max(ay, by) / B); j++)
      for (const w of (buckets[i + ',' + j] || [])) {
        if (seen.has(w)) continue; seen.add(w);
        if (segHit(ax, ay, bx, by, w.x1, w.y1, w.x2, w.y2)) return true;
      }
  return false;
}

// Distanza in passi da (x0,y0) di ogni casella raggiungibile, con la casella da cui ci si arriva (prev).
// ok(x, y): la pedina può stare lì (nebbia, oggetti…); stop: casella d'arrivo, per fermarsi appena trovata.
export function stepField(x0, y0, sz, maxSteps, ok, stop, cost) {
  const g = grid(), m = S.board;
  const cols = Math.ceil((m.w - g.ox) / g.size), rows = Math.ceil((m.h - g.oy) / g.size);
  const dist = new Map(), prev = new Map(), id = (x, y) => x + ',' + y;
  dist.set(id(x0, y0), 0);
  // con un costo per casella (terreno difficile: 2 passi per entrarci) la distanza è in passi da 1,5 m: si espande
  // a secchi, dal più vicino (i costi sono 1 o 2)
  if (cost) {
    const B = [[[x0, y0]]];
    for (let d = 0; d < B.length && d <= maxSteps; d++) for (const [x, y] of (B[d] || [])) {
      if (dist.get(id(x, y)) !== d) continue;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy, nk = id(nx, ny);
        if (nx < 0 || ny < 0 || nx + sz > cols || ny + sz > rows) continue;
        const nd = d + cost(nx, ny);
        if (nd > maxSteps || (dist.has(nk) && dist.get(nk) <= nd)) continue;
        if ((ok && !ok(nx, ny)) || stepBlocked(x, y, nx, ny, sz)) continue;
        dist.set(nk, nd); prev.set(nk, id(x, y)); (B[nd] || (B[nd] = [])).push([nx, ny]);
      }
    }
    return { dist, prev };
  }
  const q = [[x0, y0]];
  for (let qi = 0; qi < q.length; qi++) {
    const [x, y] = q[qi], d = dist.get(id(x, y));
    if (d >= maxSteps) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy, nk = id(nx, ny);
      if (nx < 0 || ny < 0 || nx + sz > cols || ny + sz > rows || dist.has(nk)) continue;
      if ((ok && !ok(nx, ny)) || stepBlocked(x, y, nx, ny, sz)) continue;
      dist.set(nk, d + 1); prev.set(nk, id(x, y)); q.push([nx, ny]);
      if (stop && nx === stop[0] && ny === stop[1]) return { dist, prev };
    }
  }
  return { dist, prev };
}
