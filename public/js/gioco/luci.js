// Luci in 2D (blocco 17), con le regole 2024: vicino alla sorgente luce intensa, poi luce fioca, oltre oscurità.
// Sorgenti: pedine con «Luce» (torcia, lanterna, incantesimo Luce…), oggetti 3D che fanno luce (torce a muro,
// candele, focolari…) e punti luce del Master (strumento «💡 Luce»). I muri, le porte segrete e le porte chiuse
// fermano la luce; finestre, porte aperte, muretti e staccionate la lasciano passare.
// Illuminazione della scena (scheda Mappa): luminosa (niente oscurità), fioca (tutto in luce fioca), buia.
// I giocatori vedono l'oscurità nera; il Master la vede leggera. In 3D: vista3d.js usa
// lo stesso disegno sul pavimento, lightAt() per le sagome e sources() per le luci vere.
// Dati: board/main.luce della scena, lights/{id} {x, y, b, d} (pixel della mappa, metri), pedine: luce {b, d}.
import { ic, svgIcon } from '../icone.js';
import { db, doc, collection, setDoc, deleteDoc } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, S, sp, isGm, grid, on, emit, tools, hooks, toast, errMsg, svgEl } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { BASSI } from './muristili.js';
import { areaGeom } from './disegni.js';
import { geomSegs, inGeom } from './effetti.js';
import { exploring, fogMode, isRevealed, addSeen } from './nebbia.js';
import { auto } from './regoleauto.js';
import { setNonVede } from './condregole.js';

// sorgenti già pronte (metri di luce intensa e di luce fioca in più), dal Manuale del giocatore 2024
export const LUCI = {
  candela: ['Candela', 1.5, 1.5], torcia: ['Torcia', 6, 6], lanterna: ['Lanterna schermabile', 9, 9],
  lente: ['Lanterna a lente', 18, 18], lampada: ['Lampada', 4.5, 9],
  luce: ['Incantesimo Luce', 6, 6], fiamma: ['Fiamma perenne', 6, 6], danzanti: ['Luci danzanti (una)', 0, 3],
  giorno: ['Luce diurna', 18, 18], fioca: ['Solo luce fioca', 0, 6],
};
// oggetti 3D che fanno luce da soli
export const PROP_LUCE = {
  candela: [1.5, 1.5], candela_2: [1.5, 1.5], candela_3: [1.5, 1.5], candeliere: [1.5, 1.5], candeliere_a_tre_bracci: [3, 3],
  candelabro: [3, 3], lanterna: [9, 9], torcia: [6, 6], lampadario: [6, 6], lampadario_grande: [9, 9],
  focolare: [6, 6], fuoco_col_treppiede: [6, 6], braciere: [6, 6],
};
export const LIVELLI = { luminosa: 'Luminosa (giorno, all\'aperto)', fioca: 'Fioca (crepuscolo, interni poco illuminati)', buia: 'Buia (notte, grotte, sotterranei)' };

S.lights = [];
export function setLightsData(list) { S.lights = list; emit('luci'); }
const lref = id => doc(db, ...sp('lights', id));
// «Luce dinamica e linea di vista» (scheda Mappa, per scena): spenta = tutto come prima (il Master usa la nebbia)
export const dynOn = () => !!(S.board && S.board.dinamica);
export const level = () => (dynOn() && LIVELLI[S.board.luce]) ? S.board.luce : 'luminosa';

/* ---------- le sorgenti della scena ---------- */
export function sources() {
  const g = grid(), m = g.size / 1.5, out = [];             // metri → pixel della mappa
  S.tokens.forEach(t => {
    const l = t.luce; if (!l || !(l.b > 0 || l.d > 0)) return;
    const s = (t.size || 1) * g.size;
    out.push({ x: g.ox + t.x * g.size + s / 2, y: g.oy + t.y * g.size + s / 2, b: l.b * m, d: l.d * m, k: 't' + t.id });
  });
  (S.props || []).forEach(o => { const l = PROP_LUCE[o.k]; if (l) out.push({ x: o.x, y: o.y, b: l[0] * m, d: l[1] * m, k: 'p' + o.id }); });
  S.lights.forEach(l => out.push({ x: l.x, y: l.y, b: (l.b || 0) * m, d: (l.d || 0) * m, k: 'l' + l.id }));
  // aree di Fuoco: luce intensa su tutta l'area e 3 m di luce fioca oltre
  fxAreas('fuoco').forEach(d => {
    const a = areaGeom(d);
    if (a.circle) return out.push({ x: a.cx, y: a.cy, b: a.r, d: 3 * m, k: 'd' + d.id });
    const cx = a.pts.reduce((s, p) => s + p[0], 0) / a.pts.length, cy = a.pts.reduce((s, p) => s + p[1], 0) / a.pts.length;
    out.push({ x: cx, y: cy, b: Math.max(...a.pts.map(p => Math.hypot(p[0] - cx, p[1] - cy))), d: 3 * m, k: 'd' + d.id });
  });
  return out.filter(s => s.b + s.d > 0);
}

const fxAreas = fx => { const now = Date.now(); return (S.draws || []).filter(d => d.kind === 'area' && d.fx === fx && !(d.exp && d.exp < now)); };
// aree pesantemente oscurate (regole 2024): Nebbia e Oscurità (la scurovisione non ci vede, regola «Aree oscurate»)
const oscuranti = () => fxAreas('nebbia').concat(auto('oscurita') ? fxAreas('oscurita') : []);
// aree di Nebbia: i loro bordi fermano la vista dei giocatori (non la luce)
let fogKey = null, fogVal = null, fogVer = 0;
function fogSegs() {
  const list = oscuranti(); if (!list.length) return null;
  const g = grid(), geos = list.map(areaGeom), key = JSON.stringify([geos, g.size]);
  if (key !== fogKey) { fogKey = key; fogVal = { k: ++fogVer, s: [].concat(...geos.map(geomSegs)) }; }
  return fogVal;
}

/* ---------- dove arriva la luce: poligono di visibilità (i muri fanno ombra) ---------- */
const blocksLight = w => (w.t === 'wall' && !BASSI.has(w.st)) || w.t === 'secret' || (w.t === 'door' && !w.open);
let wallKey = '', segsAll = [];
function segments() {
  const key = JSON.stringify(S.walls || []);
  if (key !== wallKey) { wallKey = key; segsAll = (S.walls || []).filter(blocksLight).map(w => [w.x1, w.y1, w.x2, w.y2]); polyCache.clear(); }
  return segsAll;
}
const polyCache = new Map();
function visPoly(cx, cy, R, extra) {
  const all = extra ? segments().concat(extra.s) : segments();   // prima: se i muri sono cambiati svuota la cache
  const key = Math.round(cx) + ',' + Math.round(cy) + ',' + Math.round(R) + (extra ? '|f' + extra.k : '');
  const hit = polyCache.get(key); if (hit) return hit;
  const segs = all.filter(([x1, y1, x2, y2]) => Math.max(x1, x2) >= cx - R && Math.min(x1, x2) <= cx + R && Math.max(y1, y2) >= cy - R && Math.min(y1, y2) <= cy + R);
  const angs = [];
  for (let i = 0; i < 96; i++) angs.push(i / 96 * Math.PI * 2 - Math.PI);    // il bordo del cerchio (stessi angoli di atan2: −π…π)
  const addAng = (px, py) => { const a = Math.atan2(py - cy, px - cx); angs.push(a - 1e-4, a, a + 1e-4); };
  segs.forEach(([x1, y1, x2, y2]) => {
    [[x1, y1], [x2, y2]].forEach(([px, py]) => { if (Math.hypot(px - cx, py - cy) <= R * 1.01) addAng(px, py); });
    // dove il muro taglia il bordo del cerchio: senza questi raggi la luce «scavalcava» i muri lunghi a spicchi
    const dx = x2 - x1, dy = y2 - y1, fx = x1 - cx, fy = y1 - cy, A2 = dx * dx + dy * dy;
    if (A2 < 1e-9) return;
    const B2 = 2 * (fx * dx + fy * dy), C2 = fx * fx + fy * fy - R * R, disc = B2 * B2 - 4 * A2 * C2;
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    [(-B2 - sq) / (2 * A2), (-B2 + sq) / (2 * A2)].forEach(u => { if (u > 0 && u < 1) addAng(x1 + u * dx, y1 + u * dy); });
  });
  const pts = angs.map(a => {
    const dx = Math.cos(a), dy = Math.sin(a); let best = R;
    for (const [x1, y1, x2, y2] of segs) {
      const sx = x2 - x1, sy = y2 - y1, den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - cx) * sy - (y1 - cy) * sx) / den, u = ((x1 - cx) * dy - (y1 - cy) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return [a, cx + dx * best, cy + dy * best];
  }).sort((p, q) => p[0] - q[0]);
  if (polyCache.size > 400) polyCache.clear();
  polyCache.set(key, pts);
  return pts;
}

/* ---------- disegno ---------- */
// quanta luce c'è in un punto della mappa per chi guarda: 1 = luce intensa (o scena luminosa), .5 = fioca, 0 = buio.
// Calcolata dalle sorgenti (e dalla scurovisione delle proprie pedine), senza leggere il disegno.
const inPoly = (P, x, y) => {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const xi = P[i][1], yi = P[i][2], xj = P[j][1], yj = P[j][2];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
export function lightAt(px, py, dark) {
  const lv = level(); if (lv === 'luminosa') return 1;
  let v = lv === 'fioca' ? .5 : 0;
  for (const s of sources().concat(dark || darkSources())) {
    const d = Math.hypot(px - s.x, py - s.y), R = s.b + s.d;
    if (d > R || !inPoly(visPoly(s.x, s.y, R + 2), px, py)) continue;
    v = Math.max(v, s.dv ? (lv === 'fioca' ? 1 : .5) : d <= s.b ? 1 : .5);
    if (v >= 1) break;
  }
  return v;
}
// scurovisione delle pedine di chi guarda (giocatori): il buio diventa luce fioca, la luce fioca intensa
// vista condivisa (board.condivisa): ogni giocatore vede anche quello che vedono le pedine dei compagni, mostri compresi
export const sharedView = () => !!(S.board && S.board.condivisa);
const eyes = () => S.tokens.filter(t => t.owner === S.user.uid || (sharedView() && isPlayerTok(t) && !t.hidden));
function darkSources() {
  if (isGm()) return [];
  const g = grid(), m = g.size / 1.5;
  return eyes().filter(t => t.scuro > 0).map(t => {
    const s = (t.size || 1) * g.size;
    return { x: g.ox + t.x * g.size + s / 2, y: g.oy + t.y * g.size + s / 2, b: 0, d: t.scuro * m, dv: true };
  });
}
/* ---------- linea di vista (giocatori, con la luce dinamica accesa): solo ciò che vede la propria pedina ---------- */
// i muri, le porte chiuse e le porte segrete fermano la vista; finestre, porte aperte, muretti e staccionate no
// Nebbia (Nube di nebbia, regole 2024): area pesantemente oscurata. Chi è dentro non vede niente (solo sé stesso),
// da fuori non si vede né dentro né attraverso; vale per tutti, anche per chi l'ha lanciata e per gli alleati.
const inFog = (px, py) => { return oscuranti().some(d => inGeom(areaGeom(d), px, py)); };
function losPolys(noFog) {
  if (isGm() || !dynOn()) return null;
  const g = grid(), R = Math.hypot(S.board.w || 1, S.board.h || 1);
  const mine = eyes();
  if (!S.tokens.some(t => t.owner === S.user.uid)) return null;                       // giocatore senza pedina in scena: nessun limite di vista
  const fog = noFog ? null : fogSegs();                // la Nebbia blocca la vista
  return mine.map(t => {
    const s = (t.size || 1) * g.size, x0 = g.ox + t.x * g.size, y0 = g.oy + t.y * g.size;
    if (fog && inFog(x0 + s / 2, y0 + s / 2)) return [[0, x0, y0], [0, x0 + s, y0], [0, x0 + s, y0 + s], [0, x0, y0 + s]];   // dentro la nebbia: solo la propria casella
    return visPoly(x0 + s / 2, y0 + s / 2, R, fog);
  });
}
export function inSight(px, py, noFog) {
  const P = losPolys(noFog);
  return !P || P.some(p => inPoly(p, px, py));
}
// la nebbia nasconde questo punto? (dentro una nube, o visibile solo se la nebbia non ci fosse)
const fogHides = (px, py) => !!fogSegs() && (inFog(px, py) || (!inSight(px, py) && inSight(px, py, true)));
// si vede (giocatori): in linea di vista e almeno in luce fioca
export const seenAt = (px, py) => inSight(px, py) && lightAt(px, py) >= .25;
// i giocatori non vedono mostri e PNG al buio o fuori dalla vista della loro pedina (le pedine dei personaggi sì)
// le pedine degli altri personaggi restano visibili (muri e buio compresi), ma la nebbia nasconde anche loro
export function tokHidden(t) {
  if (isGm() || !dynOn() || t.owner === S.user.uid) return false;
  const g = grid(), s = (t.size || 1) * g.size, px = g.ox + t.x * g.size + s / 2, py = g.oy + t.y * g.size + s / 2;
  return isPlayerTok(t) ? fogHides(px, py) : !seenAt(px, py);
}
// la pedina a vede la pedina b? (per «attaccare chi non vedi», condregole.js): '' se la vede, altrimenti il perché.
// Area pesantemente oscurata (Nebbia, Oscurità) tra le due o attorno a una; con la luce dinamica, b al buio per
// gli occhi di a (con la sua scurovisione). I muri no: lì decide la copertura totale.
export function nonVede(a, b) {
  if (!a || !b || !auto('nonVisto')) return '';
  const g = grid(), c = t => { const s = (t.size || 1) * g.size; return [g.ox + t.x * g.size + s / 2, g.oy + t.y * g.size + s / 2]; };
  const [ax, ay] = c(a), [bx, by] = c(b), fog = fogSegs();
  if (fog && (inFog(ax, ay) || inFog(bx, by) || !inPoly(visPoly(ax, ay, Math.hypot(bx - ax, by - ay) + g.size, fog), bx, by))) return 'area pesantemente oscurata';
  if (dynOn()) {
    const dark = a.scuro > 0 ? [{ x: ax, y: ay, b: 0, d: a.scuro * g.size / 1.5, dv: true }] : [];
    if (lightAt(bx, by, dark) < .25) return 'al buio';
  }
  return '';
}
setNonVede(nonVede);
// luce dove sta la pedina (per il promemoria «area leggermente oscurata» sulla Percezione): 1, .5 o 0
export function luceSu(t) {
  if (!t || !dynOn()) return 1;
  const g = grid(), s = (t.size || 1) * g.size;
  return lightAt(g.ox + t.x * g.size + s / 2, g.oy + t.y * g.size + s / 2, []);
}
export function darkTok(el, t) { el.classList.toggle('inDark', tokHidden(t)); }
const isPlayerTok = t => !!t.owner && (S.members || []).some(m => m.id === t.owner && m.role !== 'gm');
function darkTokens() {
  const layer = $('tokens');
  S.tokens.forEach(t => { const el = layer.querySelector('.token[data-id="' + t.id + '"]'); if (el) darkTok(el, t); });
  darkDoors();
}
// porte: i giocatori non vedono il pulsante di quelle al buio o fuori dalla vista della loro pedina
// (basta vederne un lato: il centro della porta spostato di poco da una parte o dall'altra)
function darkDoors() {
  const sv = $('wallsLayer'); if (!sv || isGm()) return;
  const dyn = dynOn(), off = grid().size * .3;
  sv.querySelectorAll('.doorbtn').forEach(el => {
    const w = S.walls.find(x => x.id === el.dataset.id);
    let hide = false;
    if (dyn && w) {
      const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      const nx = -(w.y2 - w.y1) / len * off, ny = (w.x2 - w.x1) / len * off;
      hide = !seenAt(mx + nx, my + ny) && !seenAt(mx - nx, my - ny);
    }
    el.classList.toggle('inDark', hide);
  });
}
hooks.darkDoors = darkDoors;

/* ---------- esplorazione (nebbia «Esplorazione» o «Memoria»): la nebbia si toglie dove le pedine dei giocatori vedono ---------- */
// Ogni giocatore controlla le sue pedine, il Master quelle di tutti i giocatori (così si esplora anche se il giocatore
// non è collegato). Una casella è vista se il suo centro o uno dei quattro punti vicini è in linea di vista e in luce
// (almeno fioca, scurovisione della pedina compresa). Le caselle viste valgono per tutto il gruppo.
let exT = 0;
function explore() {
  exT = 0;
  if (!exploring() || !dynOn() || !S.fogLoaded) return;
  const g = grid(), b = S.board, m = g.size / 1.5, R = Math.hypot(b.w || 1, b.h || 1);
  const cols = Math.ceil((b.w - g.ox) / g.size), rows = Math.ceil((b.h - g.oy) / g.size);
  const who = S.tokens.filter(t => (isGm() ? isPlayerTok(t) : t.owner === S.user.uid) && !t.hidden);
  if (!who.length) return;
  const fog = fogSegs(), lv = level(), lights = lv === 'buia' ? sources() : null, found = new Set();   // in luce fioca si vede ovunque
  const offs = [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]];
  who.forEach(t => {
    const s = (t.size || 1) * g.size, cx = g.ox + t.x * g.size + s / 2, cy = g.oy + t.y * g.size + s / 2;
    if (fog && inFog(cx, cy)) return;                                  // dentro una nube non si vede niente
    const P = visPoly(cx, cy, R, fog), dark = t.scuro > 0 ? [{ x: cx, y: cy, b: 0, d: t.scuro * m, dv: true }] : [];
    // dove guardare: tutta la vista in una scena luminosa, altrimenti solo vicino alle luci e alla scurovisione
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    P.forEach(([, px, py]) => { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); });
    if (lights) {   // scena buia: solo vicino alle luci e alla scurovisione
      let lx0 = Infinity, ly0 = Infinity, lx1 = -Infinity, ly1 = -Infinity;
      lights.concat(dark).forEach(l => { const r = l.b + l.d; lx0 = Math.min(lx0, l.x - r); ly0 = Math.min(ly0, l.y - r); lx1 = Math.max(lx1, l.x + r); ly1 = Math.max(ly1, l.y + r); });
      { x0 = Math.max(x0, lx0); y0 = Math.max(y0, ly0); x1 = Math.min(x1, lx1); y1 = Math.min(y1, ly1); }
    }
    const c0 = Math.max(0, Math.floor((x0 - g.ox) / g.size)), c1 = Math.min(cols - 1, Math.floor((x1 - g.ox) / g.size));
    const r0 = Math.max(0, Math.floor((y0 - g.oy) / g.size)), r1 = Math.min(rows - 1, Math.floor((y1 - g.oy) / g.size));
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
      const k = c + ',' + r; if (found.has(k) || isRevealed(k)) continue;
      for (const [ox, oy] of offs) {
        const px = g.ox + (c + ox) * g.size, py = g.oy + (r + oy) * g.size;
        if (inPoly(P, px, py) && (!lights || lightAt(px, py, dark) >= .25)) { found.add(k); break; }
      }
    }
  });
  if (found.size) addSeen(Array.from(found));
}
const scheduleExplore = () => { if (!exT) exT = setTimeout(explore, 250); };
['pedine', 'muri', 'oggetti', 'luci', 'mappa', 'nebbia', 'disegni', 'membri'].forEach(ev => on(ev, scheduleExplore));
hooks.darkTok = darkTok;
// oscurità piena: per i giocatori nero completo; per il Master leggera, per lavorare sulla mappa
const DARK = () => isGm() ? .42 : 1;
let raf = 0;
// (un timer e non requestAnimationFrame: così il disegno parte anche se la finestra non è in primo piano)
export function renderLights() { if (!raf) raf = setTimeout(draw, 16); }
function draw() {
  raf = 0;
  const cv = $('lightCv'), b = S.board, lv = level();
  const k = Math.min(1, 1024 / Math.max(b.w || 1, b.h || 1));             // disegno a risoluzione ridotta: bordi morbidi, poco lavoro
  const W = Math.max(1, Math.round(b.w * k)), H = Math.max(1, Math.round(b.h * k));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = b.w + 'px'; cv.style.height = b.h + 'px';
  const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
  drawMarks([]);
  const los = losPolys();
  if (lv === 'luminosa' && !los) { darkTokens(); if (hooks.lights3D) hooks.lights3D(); return; }
  const A = DARK(), base = lv === 'luminosa' ? 0 : lv === 'fioca' ? .5 : 1;   // quanto è scuro dove non arriva nessuna luce
  x.fillStyle = 'rgba(4,5,10,' + (A * base) + ')'; x.fillRect(0, 0, W, H);
  x.setTransform(k, 0, 0, k, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  const src = lv === 'luminosa' ? [] : sources();
  src.forEach(s => {
    const R = s.b + s.d, rb = s.b, soft = Math.min(R * .12, grid().size * .4);
    const dimCut = lv === 'fioca' ? 0 : .5;                                 // nella luce fioca: quanto «toglie» di oscurità
    const gr = x.createRadialGradient(s.x, s.y, 0, s.x, s.y, R), f = v => Math.max(0, Math.min(1, v / R));
    if (rb > 0) { gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(f(rb - soft / 2), 'rgba(0,0,0,1)'); gr.addColorStop(f(rb + soft / 2), 'rgba(0,0,0,' + dimCut + ')'); }
    else gr.addColorStop(0, 'rgba(0,0,0,' + dimCut + ')');
    gr.addColorStop(f(R - soft), 'rgba(0,0,0,' + dimCut + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    const P = visPoly(s.x, s.y, R + 2);
    x.save(); x.beginPath(); P.forEach(([, px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.clip();
    x.fillStyle = gr; x.fillRect(s.x - R, s.y - R, R * 2, R * 2); x.restore();
  });
  // scurovisione delle mie pedine (giocatori): fino a quella distanza il buio è luce fioca, la fioca è intensa
  (lv === 'luminosa' ? [] : darkSources()).forEach(s => {
    const R = s.d, P = visPoly(s.x, s.y, R + 2), cut = lv === 'fioca' ? 1 : .5;
    const gr = x.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
    gr.addColorStop(0, 'rgba(0,0,0,' + cut + ')'); gr.addColorStop(.92, 'rgba(0,0,0,' + cut + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.save(); x.beginPath(); P.forEach(([, px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.clip();
    x.fillStyle = gr; x.fillRect(s.x - R, s.y - R, R * 2, R * 2); x.restore();
  });
  x.globalCompositeOperation = 'source-over';
  // fuori dalla linea di vista della propria pedina: nero
  if (los) {
    const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
    const mx = mk.getContext('2d'); mx.fillStyle = '#04050a'; mx.fillRect(0, 0, W, H);
    mx.setTransform(k, 0, 0, k, 0, 0); mx.globalCompositeOperation = 'destination-out'; mx.fillStyle = '#000';
    const poly = P => { mx.beginPath(); P.forEach(([, px, py], i) => (i ? mx.lineTo(px, py) : mx.moveTo(px, py))); mx.closePath(); };
    los.forEach(P => { poly(P); mx.fill(); });
    // la nube di nebbia si vede (non è un buco nero): niente nero sotto le nubi che la pedina vedrebbe senza nebbia
    const fogs = oscuranti();
    if (fogs.length) (losPolys(true) || []).forEach(P => {
      mx.save(); poly(P); mx.clip();
      fogs.forEach(d => { const a = areaGeom(d); mx.beginPath(); if (a.circle) mx.arc(a.cx, a.cy, a.r, 0, 7); else a.pts.forEach(([px, py], i) => (i ? mx.lineTo(px, py) : mx.moveTo(px, py))); mx.closePath(); mx.fill(); });
      mx.restore();
    });
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(mk, 0, 0);
  }
  if (!isGm() && exploring()) remembered(x, W, H, k);
  drawMarks(src);
  darkTokens();
  if (hooks.lights3D) hooks.lights3D();                     // la vista 3D usa lo stesso disegno per il pavimento
}
// zone già esplorate che ora la pedina non vede (buie o fuori vista): in penombra con Esplorazione, scoperte con Memoria.
// Si lavora sui pixel del disegno (a risoluzione ridotta): dove è più scuro della penombra lo si schiarisce.
const PENOMBRA = .7;
function remembered(x, W, H, k) {
  const g = grid(), cap = Math.round((fogMode() === 'memoria' ? 0 : PENOMBRA) * 255);
  const img = x.getImageData(0, 0, W, H), d = img.data, gs = g.size * k, ox = g.ox * k, oy = g.oy * k;
  const cols = Math.ceil((W - ox) / gs) + 1, rows = Math.ceil((H - oy) / gs) + 1, known = new Uint8Array(cols * rows);
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (isRevealed(c + ',' + r)) known[r * cols + c] = 1;
  for (let py = 0; py < H; py++) {
    const r = Math.floor((py + .5 - oy) / gs); if (r < 0 || r >= rows) continue;
    for (let px = 0; px < W; px++) {
      const c = Math.floor((px + .5 - ox) / gs); if (c < 0 || c >= cols || !known[r * cols + c]) continue;
      const i = (py * W + px) * 4 + 3;
      if (d[i] > cap) { d[i - 3] = 4; d[i - 2] = 5; d[i - 1] = 10; d[i] = cap; }
    }
  }
  x.putImageData(img, 0, 0);
}
// Master: i punti luce (💡), che si cliccano con lo strumento «💡 Luce»
function drawMarks(src) {
  const sv = $('lightsLayer'); if (!sv) return;
  sv.innerHTML = '';
  if (!isGm() || level() === 'luminosa') return;
  const b = S.board; sv.setAttribute('width', b.w); sv.setAttribute('height', b.h);
  const g = grid();
  S.lights.forEach(l => {
    const gg = svgEl(sv, 'g', { class: 'lpt', 'data-id': l.id, transform: 'translate(' + l.x + ',' + l.y + ')' });
    svgEl(gg, 'circle', { r: g.size * .28 });
    svgIcon(gg, 'luce', 0, 0, g.size * .34);
  });
}
['pedine', 'muri', 'oggetti', 'luci', 'mappa', 'scena', 'disegni', 'nebbia'].forEach(ev => on(ev, renderLights));

/* ---------- illuminazione della scena (scheda Mappa) ---------- */
const lvSel = $('lightLevel'), dynCb = $('dynOn'), shCb = $('sharedOn');
lvSel.innerHTML = Object.entries(LIVELLI).map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join('');
const saveB = f => setDoc(doc(db, ...sp('board', 'main')), f, { merge: true }).catch(er => toast(errMsg(er), true));
lvSel.onchange = () => saveB({ luce: lvSel.value });
dynCb.onchange = () => saveB({ dinamica: dynCb.checked });
shCb.onchange = () => saveB({ condivisa: shCb.checked });
const showLv = () => {
  dynCb.checked = dynOn(); lvSel.disabled = !dynOn(); shCb.checked = sharedView(); shCb.disabled = !dynOn();
  lvSel.value = (S.board && LIVELLI[S.board.luce]) ? S.board.luce : 'luminosa';
};
on('mappa', showLv); on('scena', showLv);

/* ---------- strumento «💡 Luce» del Master: clic per mettere un punto luce, clic su un punto per cambiarlo ---------- */
const pop = $('lightPop');
function closePop() { pop.hidden = true; }
function openPop(l, cx, cy) {
  const opts = Object.entries(LUCI).map(([k, v]) => '<option value="' + k + '">' + v[0] + ' (' + v[1] + ' + ' + v[2] + ' m)</option>').join('');
  pop.innerHTML = '<div class="row"><b>' + ic('luce') + ' Punto luce</b><button class="btn" id="lpX" style="margin-left:auto">✕</button></div>' +
    '<div class="row"><select id="lpPre"><option value="">Scegli…</option>' + opts + '</select></div>' +
    '<div class="row"><label style="min-width:0">Intensa</label><input type="number" id="lpB" min="0" max="36" step="1.5" style="width:62px"> m' +
    '<label style="min-width:0;margin-left:6px">Fioca</label><input type="number" id="lpD" min="0" max="36" step="1.5" style="width:62px"> m</div>' +
    '<div class="row"><button class="btn danger" id="lpDel">' + ic('cestino') + ' Elimina</button></div>';
  const q = s => pop.querySelector(s);
  q('#lpB').value = l.b; q('#lpD').value = l.d;
  const save = f => undoable('Punto luce', [lref(l.id)], () => setDoc(lref(l.id), Object.assign({ x: l.x, y: l.y, b: l.b, d: l.d }, f))).catch(er => toast(errMsg(er), true));
  q('#lpPre').onchange = e => { const v = LUCI[e.target.value]; if (!v) return; q('#lpB').value = v[1]; q('#lpD').value = v[2]; save({ b: v[1], d: v[2] }); };
  q('#lpB').onchange = e => save({ b: Math.max(0, Math.min(36, Number(e.target.value) || 0)) });
  q('#lpD').onchange = e => save({ d: Math.max(0, Math.min(36, Number(e.target.value) || 0)) });
  q('#lpDel').onclick = () => { closePop(); undoable('Elimina punto luce', [lref(l.id)], () => deleteDoc(lref(l.id))).catch(er => toast(errMsg(er), true)); };
  q('#lpX').onclick = closePop;
  pop.hidden = false;
  pop.style.left = Math.min(innerWidth - 260, cx + 10) + 'px'; pop.style.top = Math.min(innerHeight - 170, cy + 10) + 'px';
}
tools.light = {
  down(e) {
    if (e.button !== 0) return;
    const p = toWorld(e), g = grid();
    const near = S.lights.find(l => Math.hypot(l.x - p.x, l.y - p.y) < g.size * .45);
    if (near) return openPop(near, e.clientX, e.clientY);
    const id = doc(collection(db, ...sp('lights'))).id, l = { id, x: Math.round(p.x), y: Math.round(p.y), b: 6, d: 6 };
    undoable('Punto luce', [lref(id)], () => setDoc(lref(id), { x: l.x, y: l.y, b: l.b, d: l.d }))
      .then(() => openPop(l, e.clientX, e.clientY)).catch(er => toast(errMsg(er), true));
    if (level() === 'luminosa') toast('La scena è luminosa: scegli «Fioca» o «Buia» nella scheda Mappa per vedere le luci');
  },
};
on('strumento', () => { if (S.tool !== 'light') closePop(); });
on('scena', closePop);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { closePop(); if (S.tool === 'light') setTool('move'); } });

/* ---------- «Luce» nella scheda della pedina e nel menu del tasto destro (solo il Master): luce e scurovisione insieme ---------- */
export function lightRowHTML() {
  const opts = Object.entries(LUCI).map(([k, v]) => '<option value="' + k + '">' + v[0] + ' (' + v[1] + ' + ' + v[2] + ' m)</option>').join('');
  return '<div class="row lrow"><label>Luce</label><div class="lcol">' +
    '<select id="eLight" title="Luce che la pedina porta con sé"><option value="">Nessuna luce</option>' + opts + '<option value="custom">Personalizzata…</option></select>' +
    '<div class="lsub" id="eLightC" hidden><span>Intensa</span><input type="number" id="eLB" min="0" max="36" step="1.5"> m<span>Fioca</span><input type="number" id="eLD" min="0" max="36" step="1.5"> m</div>' +
    '<label class="lsub" id="eLSchR" hidden><input type="checkbox" id="eLSch"> Schermata (solo 1,5 m di luce fioca)</label>' +
    '<select id="eDark" title="Scurovisione: il buio è luce fioca, la luce fioca è intensa"><option value="0">Nessuna scurovisione</option><option value="18">Scurovisione 18 m</option><option value="36">Scurovisione 36 m</option><option value="custom">Scurovisione personalizzata…</option></select>' +
    '<div class="lsub" id="eDarkC" hidden><span>Scurovisione</span><input type="number" id="eDarkM" min="0" max="72" step="1.5"> m</div></div></div>';
}
export function bindLightRow(ed, t, set) {
  const q = s => ed.querySelector(s), l = t.luce, cl = (v, mx) => Math.max(0, Math.min(mx, Number(v) || 0));
  const pre = l ? (l.k && LUCI[l.k] ? l.k : Object.keys(LUCI).find(k => LUCI[k][1] === l.b && LUCI[k][2] === l.d)) : '';
  q('#eLight').value = !l ? '' : (pre || 'custom');
  q('#eLightC').hidden = !(l && !pre);
  q('#eLB').value = l ? l.b : 6; q('#eLD').value = l ? l.d : 6;
  const custom = () => set({ luce: { b: cl(q('#eLB').value, 36), d: cl(q('#eLD').value, 36) } });
  // lanterna schermabile: con lo schermo abbassato solo 1,5 m di luce fioca
  const sch = q('#eLSch'), schRow = q('#eLSchR');
  const lanterna = on_ => set({ luce: on_ ? { b: 0, d: 1.5, k: 'lanterna', sch: true } : { b: LUCI.lanterna[1], d: LUCI.lanterna[2], k: 'lanterna' } });
  schRow.hidden = pre !== 'lanterna'; sch.checked = !!(l && l.sch);
  sch.onchange = () => lanterna(sch.checked);
  q('#eLight').onchange = e => {
    const v = e.target.value; q('#eLightC').hidden = v !== 'custom'; schRow.hidden = v !== 'lanterna'; sch.checked = false;
    if (!v) set({ luce: null }); else if (v === 'custom') custom(); else set({ luce: { b: LUCI[v][1], d: LUCI[v][2], k: v } });
    // torcia e candela occupano una mano: se aveva lo scudo, finché la tiene lo scudo non conta (attacchi.js) e in 3D non si vede
    if ((v === 'torcia' || v === 'candela') && (t.owner || /scudo/.test(String(t.ar || t.ara || '')))) toast((t.name || 'La pedina') + ' tiene ' + (v === 'torcia' ? 'la torcia' : 'la candela') + ' nella mano sinistra: se ha uno scudo, finché la tiene non conta per la CA');
  };
  q('#eLB').onchange = custom; q('#eLD').onchange = custom;
  const dv = Number(t.scuro) || 0, dpre = [0, 18, 36].includes(dv);
  q('#eDark').value = dpre ? String(dv) : 'custom'; q('#eDarkM').value = dv || 18; q('#eDarkC').hidden = dpre;
  q('#eDark').onchange = e => {
    const c = e.target.value === 'custom'; q('#eDarkC').hidden = !c;
    set({ scuro: c ? cl(q('#eDarkM').value, 72) : Number(e.target.value) });
  };
  q('#eDarkM').onchange = e => set({ scuro: cl(e.target.value, 72) });
}
