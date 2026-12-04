// Luci in 2D (blocco 17), con le regole 2024: vicino alla sorgente luce intensa, poi luce fioca, oltre oscurità.
// Sorgenti: pedine con «Luce» (torcia, lanterna, incantesimo Luce…), oggetti 3D che fanno luce (torce a muro,
// candele, focolari…) e punti luce del Master (strumento «💡 Luce»). I muri, le porte segrete e le porte chiuse
// fermano la luce; finestre, porte aperte, muretti e staccionate la lasciano passare.
// Illuminazione della scena (scheda Mappa): luminosa (niente oscurità), fioca (tutto in luce fioca), buia.
// I giocatori vedono l'oscurità nera; il Master la vede leggera, con i cerchi delle luci. In 3D: vista3d.js usa
// lo stesso disegno sul pavimento, lightAt() per le sagome e sources() per le luci vere.
// Dati: board/main.luce della scena, lights/{id} {x, y, b, d} (pixel della mappa, metri), pedine: luce {b, d}.
import { db, doc, collection, setDoc, deleteDoc } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, S, sp, isGm, grid, on, emit, tools, hooks, toast, errMsg, svgEl } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { BASSI } from './muristili.js';

// sorgenti già pronte (metri di luce intensa e di luce fioca in più), dal Manuale del giocatore 2024
export const LUCI = {
  candela: ['Candela', 1.5, 1.5], torcia: ['Torcia', 6, 6], lanterna: ['Lanterna schermabile', 9, 9],
  luce: ['Incantesimo Luce', 6, 6], fiamma: ['Fiamma perenne', 6, 6], danzanti: ['Luci danzanti (una)', 0, 3],
  giorno: ['Luce diurna', 18, 18], fioca: ['Solo luce fioca', 0, 6],
};
// oggetti 3D che fanno luce da soli
const PROP_LUCE = {
  candela: [1.5, 1.5], candela_2: [1.5, 1.5], candela_3: [1.5, 1.5], candeliere: [1.5, 1.5], candeliere_a_tre_bracci: [3, 3],
  candelabro: [3, 3], lanterna: [9, 9], torcia: [6, 6], lampadario: [6, 6], lampadario_grande: [9, 9],
  focolare: [6, 6], fuoco_col_treppiede: [6, 6], braciere: [6, 6],
};
export const LIVELLI = { luminosa: 'Luminosa (giorno, all\'aperto)', fioca: 'Fioca (crepuscolo, interni poco illuminati)', buia: 'Buia (notte, grotte, sotterranei)' };

S.lights = [];
export function setLightsData(list) { S.lights = list; emit('luci'); }
const lref = id => doc(db, ...sp('lights', id));
export const level = () => (S.board && LIVELLI[S.board.luce]) ? S.board.luce : 'luminosa';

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
  return out.filter(s => s.b + s.d > 0);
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
function visPoly(cx, cy, R) {
  const all = segments();                                     // prima: se i muri sono cambiati svuota la cache
  const key = Math.round(cx) + ',' + Math.round(cy) + ',' + Math.round(R);
  const hit = polyCache.get(key); if (hit) return hit;
  const segs = all.filter(([x1, y1, x2, y2]) => Math.max(x1, x2) >= cx - R && Math.min(x1, x2) <= cx + R && Math.max(y1, y2) >= cy - R && Math.min(y1, y2) <= cy + R);
  const angs = [];
  for (let i = 0; i < 96; i++) angs.push(i / 96 * Math.PI * 2);              // il bordo del cerchio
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
// quanta luce c'è in un punto della mappa (1 = luce intensa o scena luminosa, 0 = buio completo per chi guarda)
let drawn = 0, pixCache = { n: -1, data: null, w: 0, h: 0 };
export function lightAt(px, py) {
  if (level() === 'luminosa') return 1;
  const cv = $('lightCv'); if (!cv.width) return 1;
  if (pixCache.n !== drawn) pixCache = { n: drawn, data: cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
  const k = pixCache.w / (S.board.w || 1), x = Math.max(0, Math.min(pixCache.w - 1, Math.floor(px * k))), y = Math.max(0, Math.min(pixCache.h - 1, Math.floor(py * k)));
  return 1 - pixCache.data[(y * pixCache.w + x) * 4 + 3] / 255;
}
// oscurità piena: per i giocatori nero completo; per il Master leggera, per lavorare sulla mappa
const DARK = () => isGm() ? .42 : 1;
let raf = 0;
export function renderLights() { if (!raf) raf = requestAnimationFrame(draw); }
function draw() {
  raf = 0;
  const cv = $('lightCv'), b = S.board, lv = level();
  const k = Math.min(1, 1400 / Math.max(b.w || 1, b.h || 1));             // disegno a risoluzione ridotta: bordi morbidi, poco lavoro
  const W = Math.max(1, Math.round(b.w * k)), H = Math.max(1, Math.round(b.h * k));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = b.w + 'px'; cv.style.height = b.h + 'px';
  const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
  drawMarks([]);
  if (lv === 'luminosa') return;
  const A = DARK(), base = lv === 'fioca' ? .5 : 1;                       // quanto è scuro dove non arriva nessuna luce
  x.fillStyle = 'rgba(4,5,10,' + (A * base) + ')'; x.fillRect(0, 0, W, H);
  x.setTransform(k, 0, 0, k, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  const src = sources();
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
  x.globalCompositeOperation = 'source-over';
  drawMarks(src);
  drawn++;
  if (hooks.lights3D) hooks.lights3D();                     // la vista 3D usa lo stesso disegno per il pavimento
}
// Master: cerchi tratteggiati delle luci (intensa e fioca) e i punti luce, che si cliccano con lo strumento «💡 Luce»
function drawMarks(src) {
  const sv = $('lightsLayer'); if (!sv) return;
  sv.innerHTML = '';
  if (!isGm() || level() === 'luminosa') return;
  const b = S.board; sv.setAttribute('width', b.w); sv.setAttribute('height', b.h);
  const g = grid();
  src.forEach(s => {
    if (s.b > 0) svgEl(sv, 'circle', { cx: s.x, cy: s.y, r: s.b, class: 'lb' });
    svgEl(sv, 'circle', { cx: s.x, cy: s.y, r: s.b + s.d, class: 'ld' });
  });
  S.lights.forEach(l => {
    const gg = svgEl(sv, 'g', { class: 'lpt', 'data-id': l.id, transform: 'translate(' + l.x + ',' + l.y + ')' });
    svgEl(gg, 'circle', { r: g.size * .28 });
    svgEl(gg, 'text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': g.size * .32 }).textContent = '💡';
  });
}
['pedine', 'muri', 'oggetti', 'luci', 'mappa', 'scena'].forEach(ev => on(ev, renderLights));

/* ---------- illuminazione della scena (scheda Mappa) ---------- */
const lvSel = $('lightLevel');
lvSel.innerHTML = Object.entries(LIVELLI).map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join('');
lvSel.onchange = async () => {
  try { await setDoc(doc(db, ...sp('board', 'main')), { luce: lvSel.value }, { merge: true }); }
  catch (er) { toast(errMsg(er), true); }
};
on('mappa', () => { lvSel.value = level(); });
on('scena', () => { lvSel.value = level(); });

/* ---------- strumento «💡 Luce» del Master: clic per mettere un punto luce, clic su un punto per cambiarlo ---------- */
const pop = $('lightPop');
function closePop() { pop.hidden = true; }
function openPop(l, cx, cy) {
  const opts = Object.entries(LUCI).map(([k, v]) => '<option value="' + k + '">' + v[0] + ' (' + v[1] + ' + ' + v[2] + ' m)</option>').join('');
  pop.innerHTML = '<div class="row"><b>💡 Punto luce</b><button class="btn" id="lpX" style="margin-left:auto">✕</button></div>' +
    '<div class="row"><select id="lpPre"><option value="">Scegli…</option>' + opts + '</select></div>' +
    '<div class="row"><label style="min-width:0">Intensa</label><input type="number" id="lpB" min="0" max="36" step="1.5" style="width:62px"> m' +
    '<label style="min-width:0;margin-left:6px">Fioca</label><input type="number" id="lpD" min="0" max="36" step="1.5" style="width:62px"> m</div>' +
    '<div class="row"><button class="btn danger" id="lpDel">🗑 Elimina</button></div>';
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

/* ---------- «Luce» nella scheda della pedina ---------- */
export function lightRowHTML() {
  const opts = Object.entries(LUCI).map(([k, v]) => '<option value="' + k + '">' + v[0] + ' (' + v[1] + ' + ' + v[2] + ' m)</option>').join('');
  return '<div class="row"><label>Luce</label><select id="eLight"><option value="">Nessuna</option>' + opts + '<option value="custom">Personalizzata…</option></select></div>' +
    '<div class="row" id="eLightC" hidden><label style="min-width:0">Intensa</label><input type="number" id="eLB" min="0" max="36" step="1.5" style="width:62px"> m' +
    '<label style="min-width:0;margin-left:6px">Fioca</label><input type="number" id="eLD" min="0" max="36" step="1.5" style="width:62px"> m</div>';
}
export function bindLightRow(ed, t, set) {
  const q = s => ed.querySelector(s), l = t.luce;
  const pre = l ? Object.keys(LUCI).find(k => LUCI[k][1] === l.b && LUCI[k][2] === l.d) : '';
  q('#eLight').value = !l ? '' : (pre || 'custom');
  q('#eLightC').hidden = !(l && !pre);
  q('#eLB').value = l ? l.b : 6; q('#eLD').value = l ? l.d : 6;
  const cl = v => Math.max(0, Math.min(36, Number(v) || 0));
  q('#eLight').onchange = e => {
    const v = e.target.value; q('#eLightC').hidden = v !== 'custom';
    if (!v) set({ luce: null });
    else if (v === 'custom') set({ luce: { b: cl(q('#eLB').value), d: cl(q('#eLD').value) } });
    else set({ luce: { b: LUCI[v][1], d: LUCI[v][2] } });
  };
  q('#eLB').onchange = () => set({ luce: { b: cl(q('#eLB').value), d: cl(q('#eLD').value) } });
  q('#eLD').onchange = () => set({ luce: { b: cl(q('#eLB').value), d: cl(q('#eLD').value) } });
}
