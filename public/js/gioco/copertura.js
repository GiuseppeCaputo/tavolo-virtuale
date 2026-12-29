// Strumento «Copertura» (per tutti): si trascina da chi attacca al bersaglio e l'app dice che copertura ha il bersaglio,
// con la regola della griglia della Guida del Master 2024: da un angolo della casella di chi attacca si tracciano le linee
// verso i quattro angoli di una casella del bersaglio. 1-2 linee bloccate = mezza copertura (+2 CA e TS Destrezza),
// 3-4 = tre quarti (+5), tutte bloccate da qualcosa che copre del tutto = totale. Si sceglie l'angolo e la casella che
// conviene di più a chi attacca. Un ostacolo non dà più copertura di quella che può dare (un barile al massimo mezza).
// Ostacoli: muri (muretto e staccionata mezza, inferriata tre quarti, gli altri totale; porte chiuse e finestre totale),
// oggetti di scena (grado dal catalogo in base ad altezza e ingombro, o quello scelto dal Master), creature in mezzo
// (mezza; tre quarti se sono due taglie o più più grandi del bersaglio; le minuscole niente).
// Il risultato resta sulla mappa finché non si misura di nuovo o si cambia strumento; non si manda agli altri.
import { $, S, grid, on, tools, svgEl, userColor, isGm } from './stato.js';
import { toWorld } from './camera.js';
import { wallBlocks, BASSI } from './muristili.js';
import { MODELLI } from './catalogo3d.js';
import { nameHidden } from './pedine.js';
import { setVede, haCond } from './condregole.js';

export const GRADI = ['Nessuna copertura', 'Mezza copertura', 'Tre quarti di copertura', 'Copertura totale'];
const EFFETTO = ['', '+2 alla CA e ai TS su Destrezza', '+5 alla CA e ai TS su Destrezza', 'non si può bersagliare direttamente'];
const MOD = Object.fromEntries(MODELLI.map(m => [m.id, m]));

// grado di un oggetto di scena: quello scelto dal Master (o.cop) o dal catalogo, in base ad altezza e ingombro
export function gradoOggetto(k, s = 1) {
  const m = MOD[k]; if (!m || m.pass || m.sopra || m.y) return 0;     // si passa, sta sopra un mobile, è appeso
  const h = (m.h || 1) * s, lato = Math.min(m.foot[0], m.foot[1]) * s;
  if (h < .45) return 0;                    // tappeti, monete, cose basse
  if (h < 1.3) return 1;                    // barili, casse, tavoli, muretti, altari
  if (h >= 2.2 && lato >= 1.4) return 3;    // grande e largo: torri, massi enormi, case
  return 2;                                 // alto ma stretto: colonne, statue, alberi, librerie
}
const gradoMuro = w => (w.t === 'door' ? (w.open ? 0 : 3) : w.t === 'wall' && BASSI.has(w.st) ? 1 : w.t === 'wall' && w.st === 'grata' ? 2 : wallBlocks(w) ? 3 : 0);
const TAGLIA = sz => (sz < 1 ? 0 : sz < 2 ? 2 : sz < 3 ? 3 : sz < 4 ? 4 : 5);        // minuscola 0 · media 2 · grande 3 · enorme 4 · mastodontica 5

// ---------- geometria ----------
function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {          // i due segmenti si incrociano (punti interni)?
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}
function segForma(ax, ay, bx, by, f) {                     // il segmento passa nella forma (rettangolo o ellisse ruotati)?
  const tr = (x, y) => { const dx = x - f.x, dy = y - f.y; return [dx * f.ca + dy * f.sa, -dx * f.sa + dy * f.ca]; };
  let [x1, y1] = tr(ax, ay), [x2, y2] = tr(bx, by);
  if (f.tonda) {
    x1 /= f.W; y1 /= f.D; x2 /= f.W; y2 /= f.D;            // ellisse → cerchio di raggio 1
    const ex = x2 - x1, ey = y2 - y1, L = ex * ex + ey * ey, t = Math.max(0, Math.min(1, -(x1 * ex + y1 * ey) / (L || 1)));
    return Math.hypot(x1 + ex * t, y1 + ey * t) < 1;
  }
  let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;    // ritaglio del segmento sul rettangolo
  for (const [p, q] of [[-dx, x1 + f.W], [dx, f.W - x1], [-dy, y1 + f.D], [dy, f.D - y1]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return t1 - t0 > 1e-4;
}

// ---------- ostacoli visibili a chi misura ----------
function tokVisibile(t) {
  if (isGm()) return true;
  if (t.hidden) return false;
  const el = document.querySelector('#tokens .token[data-id="' + t.id + '"]');
  return !!el && !el.classList.contains('gone') && !el.classList.contains('inDark');
}
const tokAt = (c, r) => (S.tokens || []).filter(t => tokVisibile(t)).find(t => { const s = Math.max(1, t.size || 1); return c >= Math.floor(t.x) && c < Math.floor(t.x) + s && r >= Math.floor(t.y) && r < Math.floor(t.y) + s; });
function caselle(t, c, r) {                                 // caselle occupate (una pedina grande ne occupa più d'una)
  if (!t) return [[c, r]];
  const s = Math.max(1, Math.round(t.size || 1)), out = [];
  for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) out.push([Math.floor(t.x) + i, Math.floor(t.y) + j]);
  return out;
}
function ostacoli(att, ber) {
  const g = grid(), u = g.size / 1.5, out = [];
  (S.walls || []).forEach(w => { const d = gradoMuro(w); if (d) out.push({ d, nome: w.t === 'door' ? 'una porta' : w.t === 'window' ? 'una finestra' : 'un muro', seg: [w.x1, w.y1, w.x2, w.y2] }); });
  (S.props || []).forEach(o => {
    const d = Number.isInteger(o.cop) ? o.cop : gradoOggetto(o.k, o.s || 1), m = MOD[o.k]; if (!d || !m) return;
    const a = (o.rot || 0) * Math.PI / 180;
    // ingombro intero: una linea che passa sull'oggetto, anche di striscio, conta
    out.push({ d, nome: m.nome.toLowerCase(), f: { x: o.x, y: o.y, W: m.foot[0] * u * (o.s || 1) * .5, D: m.foot[1] * u * (o.s || 1) * .5, ca: Math.cos(a), sa: Math.sin(a), tonda: !!m.tonda } });
  });
  const tb = ber ? TAGLIA(ber.size || 1) : 2;
  (S.tokens || []).forEach(t => {
    if (!tokVisibile(t) || (att && t.id === att.id) || (ber && t.id === ber.id) || t.scene && t.scene !== S.scene) return;
    const tg = TAGLIA(t.size || 1); if (!tg) return;
    const s = (t.size || 1) * g.size, R = s * .4;
    out.push({ d: tg >= tb + 2 ? 2 : 1, nome: !isGm() && nameHidden(t) ? 'una creatura' : (t.name || 'una creatura'), f: { x: g.ox + t.x * g.size + s / 2, y: g.oy + t.y * g.size + s / 2, W: R, D: R, ca: 1, sa: 0, tonda: true } });
  });
  return out;
}

// ---------- calcolo ----------
export function copertura(a, b) {          // a, b = [colonna, riga] di chi attacca e del bersaglio
  const g = grid(), att = tokAt(a[0], a[1]), ber = tokAt(b[0], b[1]);
  const A = caselle(att, a[0], a[1]), B = caselle(ber, b[0], b[1]), obs = ostacoli(att, ber);
  const ang = (c, r) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => [g.ox + (c + i) * g.size, g.oy + (r + j) * g.size, g.ox + (c + .5) * g.size, g.oy + (r + .5) * g.size]);
  const dentro = ([x, y, cx, cy]) => [x + (cx - x) * .04, y + (cy - y) * .04];      // appena dentro la casella: niente linee radenti
  let best = null;
  for (const [ac, ar] of A) for (const p0 of ang(ac, ar)) for (const [bc, br] of B) {
    const P = dentro(p0), linee = ang(bc, br).map(q0 => {
      const Q = dentro(q0), chi = obs.filter(o => (o.seg ? segSeg(P[0], P[1], Q[0], Q[1], ...o.seg) : segForma(P[0], P[1], Q[0], Q[1], o.f)));
      return { P, Q, chi, d: Math.max(0, ...chi.map(o => o.d)) };
    });
    const n = linee.filter(l => l.d).length, max = Math.max(0, ...linee.map(l => l.d));
    let grado = n === 0 ? 0 : n <= 2 ? 1 : 2;
    if (n === 4 && linee.every(l => l.d === 3)) grado = 3;
    grado = Math.min(grado, max);
    const score = grado * 10 + n;
    if (!best || score < best.score) best = { score, grado, linee, n };
  }
  const chi = [...new Set(best.linee.flatMap(l => l.chi.map(o => o.nome)))];
  return { grado: best.grado, linee: best.linee, chi, testo: GRADI[best.grado], effetto: EFFETTO[best.grado], stessa: A.some(([c, r]) => B.some(([x, y]) => x === c && y === r)) };
}

// ---------- strumento ----------
let cur = null;                              // { a, b, ris }
const cellOf = w => { const g = grid(); return [Math.max(0, Math.floor((w.x - g.ox) / g.size)), Math.max(0, Math.floor((w.y - g.oy) / g.size))]; };
function down(e) {
  if (e.button === 2) { cur = null; draw(); return; }        // tasto destro: toglie la misura
  if (e.button !== 0) return;
  const c = cellOf(toWorld(e)); cur = { a: c, b: c, ris: null }; draw();
  const move = ev => { if (ev.pointerType === 'mouse' && (ev.buttons & 1) === 0) return up(); const d = cellOf(toWorld(ev)); if (d[0] === cur.b[0] && d[1] === cur.b[1]) return; cur.b = d; cur.ris = d[0] === cur.a[0] && d[1] === cur.a[1] ? null : copertura(cur.a, d); draw(); };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
tools.copertura = { down, move: () => {} };     // (tools.cover è il pennello della nebbia)

function draw() {
  const sv = $('arrows'); let gEl = sv.querySelector('g.cover');
  if (!gEl) gEl = svgEl(sv, 'g', { class: 'cover' });
  gEl.innerHTML = '';
  if (!cur || S.tool !== 'copertura') return;
  const g = grid(), z = S.cam.z || 1, col = userColor(S.user.uid), w = Math.max(g.size * .035, 2 / z);
  const box = ([c, r], colr) => svgEl(gEl, 'rect', { x: g.ox + c * g.size, y: g.oy + r * g.size, width: g.size, height: g.size, fill: 'none', stroke: colr, 'stroke-width': w * 1.6, rx: g.size * .08 });
  box(cur.a, col);
  if (!cur.ris) return;
  box(cur.b, '#f5d27a');
  cur.ris.linee.forEach(l => {
    svgEl(gEl, 'line', { x1: l.P[0], y1: l.P[1], x2: l.Q[0], y2: l.Q[1], stroke: '#000', 'stroke-width': w + 2, opacity: .45 });
    svgEl(gEl, 'line', { x1: l.P[0], y1: l.P[1], x2: l.Q[0], y2: l.Q[1], stroke: l.d ? '#e5484d' : '#3fb950', 'stroke-width': w, 'stroke-dasharray': l.d ? '' : (w * 3) + ' ' + (w * 2) });
  });
  const r = cur.ris, txt = r.testo, sub = '';                    // solo il tipo di copertura (scelta di Giuseppe)
  const fs = Math.max(g.size * .26, 13 / z), tw = Math.max(txt.length, sub.length) * fs * .52 + fs * 1.4, lh = fs * 1.35;
  const lx = g.ox + (cur.b[0] + .5) * g.size, ly = g.oy + cur.b[1] * g.size - fs * (sub ? 2.4 : 1.4), hh = lh * (sub ? 2 : 1) + fs * .5;
  const colr = ['#3fb950', '#f5d27a', '#f0883e', '#e5484d'][r.grado];
  svgEl(gEl, 'rect', { x: lx - tw / 2, y: ly - fs * .9, width: tw, height: hh, rx: fs * .5, fill: 'rgba(15,12,8,.92)', stroke: colr, 'stroke-width': 2 });
  svgEl(gEl, 'text', { x: lx, y: ly, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: colr, 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = txt;
  if (sub) svgEl(gEl, 'text', { x: lx, y: ly + lh, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#ddd', 'font-size': fs * .85, 'font-family': 'Inter, sans-serif' }).textContent = sub;
}
on('strumento', () => { if (S.tool !== 'copertura') cur = null; draw(); });
on('scena', () => { cur = null; draw(); });
on('camera', () => { if (cur) draw(); });
const ricalcola = () => { if (cur && cur.ris) cur.ris = copertura(cur.a, cur.b); draw(); };   // qualcosa si è mosso
['mappa', 'pedine', 'muri', 'oggetti'].forEach(ev => on(ev, ricalcola));

// chi è Spaventato vede la fonte della paura? (condregole.js): no se la fonte non c'è (altra scena, eliminata), è
// Invisibile, chi ha paura è Accecato, o un muro la copre del tutto (copertura totale tra le due pedine)
setVede((t, id) => {
  const f = S.tokens.find(o => o.id === id); if (!t || !f) return false;
  if (haCond(f, 'invisibile') || haCond(t, 'accecato')) return false;
  try { return copertura([Math.floor(t.x), Math.floor(t.y)], [Math.floor(f.x), Math.floor(f.y)]).grado !== 3; } catch (e) { return true; }
});
