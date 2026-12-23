// Disegni a mano libera, aree degli incantesimi, gomma e ping. Li usano tutti, Master e giocatori.
// Ogni disegno ha il colore di chi l'ha fatto; ognuno cancella i propri, il Master anche quelli degli altri.
// Opzioni nel menu: Durata (permanente, o temporaneo: gli altri lo vedono mentre lo disegni e sparisce appena lasci il mouse)
// e Partenza delle figure (cono, linea, sfera, cubo, cilindro): dal centro della casella o dal bordo (incrocio delle linee).
// Effetto delle aree (Nessuno, Fuoco, Gelo…: effetti.js), scelto nel menu. Le pedine dentro un'area restano evidenziate
// finché l'area c'è (e già mentre la si disegna); appena messa, un lampo in più. Mentre si disegna una figura,
// il tasto destro (o Esc) la annulla, e anche riportare il mouse al punto di partenza e lasciare.
// Ping: tieni premuto mezzo secondo su un punto della mappa (strumento Sposta): a tutti compaiono degli anelli del tuo colore (senza nome).
import { db, doc, collection, setDoc, deleteDoc, writeBatch } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, vp, S, sp, isGm, grid, on, emit, tools, hooks, toast, errMsg, confirmInline, svgEl, SVGNS, memberName, userColor } from './stato.js';
import { toWorld } from './camera.js';
import { setTool, closeMenu } from './menu.js';
import { FX, fxOf, fxPatternId, fxSoftId, fxGlowId, tokensIn } from './effetti.js';

export const AREA_NAMES = { cono: 'Cono', sfera: 'Sfera', linea: 'Linea', cubo: 'Cubo', cilindro: 'Cilindro', emanazione: 'Emanazione' };
const MAX_DISEGNI = 300;
const fmtM = v => v.toLocaleString('it-IT', { maximumFractionDigits: 1 });
const drawRef = id => doc(db, ...sp('draws', id));
const myColor = () => userColor(S.user.uid);
const LIVE_MS = 60000;            // disegno temporaneo: se chi disegna si disconnette, sparisce comunque dopo un minuto
// opzioni scelte nel menu (restano per la prossima volta)
const opt = { dur: 'p', from: 'e', fx: '', shape: 'free', w: 1.5, size: 0 };
try { Object.assign(opt, JSON.parse(localStorage.getItem('tv_drawopt2') || '{}')); } catch (e) { /* niente */ }
const saveOpt = () => { try { localStorage.setItem('tv_drawopt2', JSON.stringify(opt)); } catch (er) { /* niente */ } };
function optUI() {
  [['drawDur', 'dur'], ['drawFrom', 'from']].forEach(([id, k]) => $(id).querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.v === opt[k]);
    b.onclick = ev => { ev.stopPropagation(); opt[k] = b.dataset.v; saveOpt(); optUI(); };
  }));
  // larghezza della Linea: tre misure rapide o una scritta a mano
  $('lineWRow').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === opt.w));
  if (document.activeElement !== $('lineW')) $('lineW').value = opt.w;
  // misura fissa delle aree (0 = libera, si decide trascinando)
  $('sizeRow').querySelector('button').classList.toggle('on', !opt.size);
  if (document.activeElement !== $('areaSize')) $('areaSize').value = opt.size || '';
  // si vedono solo le opzioni della forma scelta
  const sh = opt.shape, area = sh !== 'free';
  document.querySelectorAll('#toolMenu .dOptA').forEach(el => { el.hidden = !area; });
  $('drawFrom').hidden = !area || sh === 'emanazione';
  $('lineWRow').hidden = sh !== 'linea';
  if ($('drawShape').value !== sh) $('drawShape').value = sh;
  $('drawUse').classList.toggle('on', S.tool === 'draw' || S.tool === 'area');
}
// la forma scelta diventa subito lo strumento (il menu resta aperto per le opzioni)
function useShape() {
  const o = $('drawShape').selectedOptions[0];
  setTool(o.dataset.tool, o); optUI();
}
$('drawShape').onchange = () => { opt.shape = $('drawShape').value; saveOpt(); useShape(); };
$('drawUse').onclick = ev => { ev.stopPropagation(); useShape(); closeMenu(); };
// aprendo la sezione Disegno si può disegnare subito con l'ultima forma (il menu resta aperto per le opzioni)
document.querySelector('.mgrp[data-g=draw] .mhead').addEventListener('click', () => setTimeout(() => {
  if ($('drawShape').closest('.mgrp').classList.contains('open') && S.tool !== 'draw' && S.tool !== 'area') useShape();
}));
$('lineWRow').querySelectorAll('button').forEach(b => { b.onclick = ev => { ev.stopPropagation(); opt.w = Number(b.dataset.v); saveOpt(); optUI(); }; });
$('lineW').onchange = () => { const v = Math.max(.5, Math.min(60, Math.round(Number($('lineW').value) * 2) / 2 || 1.5)); opt.w = v; saveOpt(); optUI(); };
$('sizeRow').querySelector('button').onclick = ev => { ev.stopPropagation(); opt.size = 0; saveOpt(); optUI(); };
$('areaSize').onchange = () => { const v = Math.round(Number($('areaSize').value) / 1.5) * 1.5; opt.size = v >= 1.5 ? Math.min(300, v) : 0; saveOpt(); optUI(); };
['lineW', 'areaSize'].forEach(id => { $(id).addEventListener('click', e => e.stopPropagation()); $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $(id).blur(); }); });
on('strumento', () => {
  // strumento scelto altrove (scorciatoie, annulla…): la tendina segue
  if (S.tool === 'draw') opt.shape = 'free'; else if (S.tool === 'area' && S.toolOpt.shape) opt.shape = S.toolOpt.shape;
  optUI();
});
optUI();
// effetto delle aree (si parte da «Nessun effetto»)
const fxSel = $('areaFx');
fxSel.innerHTML = '<option value="">Nessun effetto</option>' + Object.entries(FX).map(([k, f]) => '<option value="' + k + '">' + f.n + '</option>').join('');
fxSel.value = FX[opt.fx] ? opt.fx : '';
fxSel.onclick = e => e.stopPropagation();
fxSel.onchange = () => { opt.fx = fxSel.value; try { localStorage.setItem('tv_drawopt2', JSON.stringify(opt)); } catch (er) { /* niente */ } };

/* ---------- geometria delle aree (pixel della mappa; 1 casella = 1,5 m) ---------- */
export function areaGeom(d) {
  const g = grid(), unit = g.size / 1.5, L = d.size * unit;
  if (d.shape === 'sfera' || d.shape === 'cilindro') return { circle: true, cx: d.x, cy: d.y, r: L };
  if (d.shape === 'emanazione') {
    const t = d.tok && S.tokens.find(x => x.id === d.tok);      // segue la pedina
    if (t) { const half = (t.size || 1) / 2; return { circle: true, cx: g.ox + (t.x + half) * g.size, cy: g.oy + (t.y + half) * g.size, r: L + half * g.size }; }
    return { circle: true, cx: d.x, cy: d.y, r: L + (d.r0 || 0) };
  }
  const c = Math.cos(d.ang), s = Math.sin(d.ang), px = -s, py = c;
  if (d.shape === 'cono') {   // la larghezza in fondo è uguale alla lunghezza
    return { pts: [[d.x, d.y], [d.x + c * L + px * L / 2, d.y + s * L + py * L / 2], [d.x + c * L - px * L / 2, d.y + s * L - py * L / 2]] };
  }
  const W = (d.shape === 'cubo' ? d.size : (d.w || 1.5)) * unit;
  return { pts: [[d.x + px * W / 2, d.y + py * W / 2], [d.x + px * W / 2 + c * L, d.y + py * W / 2 + s * L],
                 [d.x - px * W / 2 + c * L, d.y - py * W / 2 + s * L], [d.x - px * W / 2, d.y - py * W / 2]] };
}
function areaLabel(d) {
  const f = fxOf(d), n = (f ? f.n + ' · ' : '') + AREA_NAMES[d.shape];
  if (d.shape === 'sfera' || d.shape === 'cilindro') return n + ', raggio ' + fmtM(d.size) + ' m';
  if (d.shape === 'linea') return n + ' ' + fmtM(d.size) + ' × ' + fmtM(d.w || 1.5) + ' m';
  return n + ' ' + fmtM(d.size) + ' m';
}
function drawShape(parent, d, color, preview) {
  const g = grid();
  if (d.kind === 'free') {
    const pts = []; for (let i = 0; i < d.pts.length; i += 2) pts.push(d.pts[i] + ',' + d.pts[i + 1]);
    const w = Math.max(3, g.size * .07), line = { points: pts.join(' '), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    svgEl(parent, 'polyline', Object.assign({ stroke: 'rgba(0,0,0,0)', 'stroke-width': w + 14 }, line));     // fascia larga invisibile: facile da cliccare con la gomma
    svgEl(parent, 'polyline', Object.assign({ stroke: '#000', 'stroke-opacity': .5, 'stroke-width': w + 3 }, line));
    svgEl(parent, 'polyline', Object.assign({ stroke: color, 'stroke-width': w }, line));
    return;
  }
  const geo = areaGeom(d);
  const f = fxOf(d), svg = parent.ownerSVGElement || parent;
  const shape = (st) => geo.circle ? svgEl(parent, 'circle', Object.assign({ cx: geo.cx, cy: geo.cy, r: geo.r }, st))
    : svgEl(parent, 'polygon', Object.assign({ points: geo.pts.map(p => p.join(',')).join(' ') }, st));
  const sw = Math.max(2, g.size * .05), dash = preview ? '8 5' : 'none';
  if (f) {
    // effetto: disegno dell'effetto col bordo sfumato, bagliore al centro, contorno sottile del colore di chi l'ha messa
    const soft = 'url(#' + fxSoftId(svg, g.size) + ')', op = preview ? f.op * .75 : f.op;
    shape({ class: 'ashape', fill: 'url(#' + fxPatternId(svg, d.fx, g.size) + ')', 'fill-opacity': op, filter: soft });
    shape({ class: 'aglow', fill: 'url(#' + fxGlowId(svg, d.fx) + ')', filter: soft, 'pointer-events': 'none', style: d.fx === 'oscurita' ? '' : 'mix-blend-mode:screen' });
    shape({ class: 'aedge', fill: 'none', stroke: color, 'stroke-width': sw * .6, 'stroke-opacity': .75, 'stroke-dasharray': dash });
  } else shape({ class: 'ashape', fill: color, 'fill-opacity': preview ? .22 : .3, stroke: color, 'stroke-width': sw, 'stroke-dasharray': dash });
  svgEl(parent, 'circle', { cx: geo.circle ? geo.cx : d.x, cy: geo.circle ? geo.cy : d.y, r: Math.max(3, g.size * .07), fill: color, stroke: '#000', 'stroke-width': 1 });
  if (!preview) return;      // nome e misura solo mentre si disegna: una volta confermata l'area resta pulita
  const fs = Math.max(12, g.size * .3), label = areaLabel(d);
  let lx = geo.circle ? geo.cx : d.x, ly = geo.circle ? geo.cy - geo.r - fs * .9 : d.y;
  if (!geo.circle) { lx = geo.pts.reduce((a, p) => a + p[0], 0) / geo.pts.length; ly = geo.pts.reduce((a, p) => a + p[1], 0) / geo.pts.length; }
  const tw = label.length * fs * .56 + fs;
  svgEl(parent, 'rect', { x: lx - tw / 2, y: ly - fs * .8, width: tw, height: fs * 1.4, rx: fs * .5, fill: 'rgba(15,12,8,.85)', stroke: color, 'stroke-width': 1.5 });
  svgEl(parent, 'text', { x: lx, y: ly, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = label;
}

/* ---------- disegni salvati ---------- */
let lastKey = '', liveId = '';
// disegni da mostrare: i temporanei degli altri sì (finché li stanno disegnando), il mio temporaneo no (c'è già l'anteprima),
// quelli rimasti orfani (chi disegnava si è disconnesso) no, e li cancella il Master
export const visibleDraws = () => { const now = Date.now(); return (S.draws || []).filter(d => !(d.exp && (d.exp <= now || d.id === liveId))); };
function renderDraws() {
  const sv = $('drawsLayer'), g = grid(), list = visibleDraws();
  if (isGm()) S.draws.filter(d => d.exp && d.exp <= Date.now()).forEach(d => deleteDoc(drawRef(d.id)).catch(() => {}));
  const emaPos = S.draws.filter(d => d.tok).map(d => { const t = S.tokens.find(x => x.id === d.tok); return t ? [t.x, t.y, t.size] : 0; });
  const key = JSON.stringify([list, g.size, g.ox, g.oy, emaPos]);
  if (key === lastKey) return;
  lastKey = key;
  sv.querySelectorAll('.draw').forEach(e => e.remove());
  list.forEach(d => {
    const grp = svgEl(sv, 'g', { class: 'draw' + (d.by === S.user.uid ? ' mine' : '') + (d.exp ? ' temp' : ''), 'data-id': d.id });
    drawShape(grp, d, d.color || '#ccc', false);
    grp.appendChild(document.createElementNS(SVGNS, 'title')).textContent = 'Disegno di ' + memberName(d.by);
  });
  const tmp = sv.querySelector('[data-k="tmp"]'); if (tmp) sv.appendChild(tmp);
}
// aree nuove (non quelle già presenti quando si apre la scena): compaiono con un breve «scoppio»
// e le pedine che ci finiscono dentro si illuminano per un momento, per tutti
let seenDraws = null;
on('scena', () => { seenDraws = null; });
const gesti = new Set();
function newAreas() {
  // incantesimo ad area appena lanciato (con «da»): chi lo lancia fa il gesto in 3D (una volta sola per area)
  (S.draws || []).forEach(d => { if (d.kind === 'area' && d.da && !gesti.has(d.id)) { gesti.add(d.id); if (Date.now() - (d.ts || 0) < 6000 && hooks.incantoArea) hooks.incantoArea(d.da); } });
  const now = Date.now(), list = (S.draws || []).filter(d => !(d.exp && d.exp > now - LIVE_MS * 2));
  if (!seenDraws) { seenDraws = new Set(list.map(d => d.id)); return; }
  list.filter(d => !seenDraws.has(d.id)).forEach(d => {
    seenDraws.add(d.id);
    if (d.kind !== 'area') return;
    const el = $('drawsLayer').querySelector('.draw[data-id="' + d.id + '"]');
    if (el) { el.classList.add('fxIn'); setTimeout(() => el.classList.remove('fxIn'), 700); }
    const f = fxOf(d), col = f ? f.bg : (d.color || '#ffc857');
    const hit = tokensIn(areaGeom(d), S.tokens, grid(), d.tok);
    hit.forEach(t => {
      const te = $('tokens').querySelector('.token[data-id="' + t.id + '"]'); if (!te) return;
      te.style.setProperty('--hit', col); te.classList.remove('areaHit'); void te.offsetWidth; te.classList.add('areaHit');
      clearTimeout(te._hitT); te._hitT = setTimeout(() => te.classList.remove('areaHit'), 1600);
    });
    if (hit.length && hooks.areaHit3d) hooks.areaHit3d(hit.map(t => t.id), col);
  });
}
// pedine dentro le aree (e dentro la figura che sto disegnando): anello del colore dell'effetto, finché l'area c'è
let markT = 0;
export function markAreaTokens() {
  clearTimeout(markT);
  markT = setTimeout(() => {
    const g = grid(), hit = new Map();
    const areas = visibleDraws().filter(d => d.kind === 'area');
    if (sketch && sketch.kind === 'area') areas.push(Object.assign({ color: myColor() }, sketch));
    areas.forEach(d => { const f = fxOf(d), col = f ? f.bg : (d.color || '#ffc857'); tokensIn(areaGeom(d), S.tokens, g, d.tok).forEach(t => hit.set(t.id, col)); });
    $('tokens').querySelectorAll('.token').forEach(el => {
      const col = hit.get(el.dataset.id);
      el.classList.toggle('inArea', !!col);
      if (col) el.style.setProperty('--hit', col);
    });
    if (hooks.areaMarks3d) hooks.areaMarks3d(hit);
  }, 0);
}
// anteprima di chi mira un'area (areamira.js): cambia a ogni movimento del mouse, quindi niente evento «disegni»
// (rifarebbe luci, nebbia e tutta la vista 3D a ogni fotogramma): solo i disegni 2D, gli anelli e la figura 3D
export function setMira(d) {
  S.draws = (S.draws || []).filter(x => x.id !== '__mira').concat(d ? [d] : []);
  renderDraws(); markAreaTokens();
  if (hooks.mira3d) hooks.mira3d(d);
}
export function setDrawsData(list) { S.draws = list.sort((a, b) => (a.ts || 0) - (b.ts || 0)); renderDraws(); newAreas(); markAreaTokens(); emit('disegni'); }

/* ---------- disegnare ---------- */
let sketch = null;
function drawDown(e) {
  if (e.button !== 0) return;
  const w = toWorld(e), tool = S.tool;
  if (tool === 'erase') return eraseAt(e);
  if (S.draws.length >= MAX_DISEGNI) return toast('Troppi disegni sulla mappa: cancellane qualcuno', true);
  if (tool === 'draw') sketch = { kind: 'free', pts: [w.x, w.y] };
  else if (tool === 'area') {
    const shape = S.toolOpt.shape || 'cono';
    if (shape === 'emanazione') {
      const tEl = e.target.closest && e.target.closest('.token');
      const tk = tEl && S.tokens.find(t => t.id === tEl.dataset.id);
      if (!tk) return toast('Per l\'Emanazione clicca su una pedina e trascina', true);
      const g = grid(), half = (tk.size || 1) / 2;
      sketch = { kind: 'area', shape, x: g.ox + (tk.x + half) * g.size, y: g.oy + (tk.y + half) * g.size, ang: 0, size: opt.size || 1.5, fixed: !!opt.size, r0: half * g.size, tok: tk.id, fx: opt.fx };
    } else {
      // partenza: incrocio delle linee (bordo) o centro della casella
      const g = grid(), at = (p, o) => opt.from === 'c' ? o + (Math.floor((p - o) / g.size) + .5) * g.size : o + Math.round((p - o) / g.size) * g.size;
      sketch = { kind: 'area', shape, x: at(w.x, g.ox), y: at(w.y, g.oy), ang: 0, size: opt.size || 1.5, fixed: !!opt.size, w: opt.w || 1.5, fx: opt.fx };
    }
  }
  vp.setPointerCapture(e.pointerId);
  if (opt.dur === 't') { live = doc(collection(db, ...sp('draws'))); liveId = live.id; liveT = 0; }
  drawSketch();
}
// disegno temporaneo: si manda mentre lo si disegna (al massimo ~6 volte al secondo), così gli altri lo vedono
let live = null, liveT = 0, liveBusy = false;
function sendLive() {
  if (!live || !sketch || liveBusy || Date.now() - liveT < 160) return;
  if (sketch.kind === 'free' && sketch.pts.length < 4) return;
  liveT = Date.now(); liveBusy = true;
  const r = live, data = toData(sketch); data.exp = Date.now() + LIVE_MS;
  // se nel frattempo il mouse è stato lasciato, l'ultimo invio non deve far ricomparire il disegno
  setDoc(r, data).catch(() => {}).finally(() => { liveBusy = false; if (live !== r) deleteDoc(r).catch(() => {}); });
}
// annulla la figura che sto disegnando (niente da cancellare poi con la gomma)
function cancelSketch() {
  if (!sketch) return;
  sketch = null; drawSketch();
  if (live) { const r = live; live = null; if (!liveBusy) deleteDoc(r).catch(() => {}); setTimeout(() => { if (liveId === r.id) liveId = ''; }, 3000); }
}
function drawMove(e) {
  if (!sketch) return;
  if (e.buttons & 2) return cancelSketch();          // tasto destro mentre si disegna
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return drawUp();
  const w = toWorld(e);
  if (sketch.kind === 'free') {
    const n = sketch.pts.length;
    if (Math.hypot(w.x - sketch.pts[n - 2], w.y - sketch.pts[n - 1]) * S.cam.z < 3) return;
    sketch.pts.push(w.x, w.y);
  } else {
    const unit = grid().size / 1.5, dist = Math.hypot(w.x - sketch.x, w.y - sketch.y) - (sketch.r0 || 0);
    if (!sketch.fixed) sketch.size = Math.max(1.5, Math.round(dist / unit / 1.5) * 1.5);   // passi di 1,5 m (con la misura fissa resta quella)
    sketch.raw = dist;                                                    // per «ritorno al punto di partenza = annulla»
    if (!sketch.fixed || dist > grid().size * .3) sketch.ang = Math.atan2(w.y - sketch.y, w.x - sketch.x);
  }
  drawSketch();
  sendLive();
}
// dati da salvare di un disegno
function toData(d) {
  const data = { by: S.user.uid, color: myColor(), kind: d.kind, ts: Date.now() };
  if (d.kind === 'free') data.pts = simplify(d.pts).map(v => Math.round(v));
  else {
    Object.assign(data, { shape: d.shape, x: Math.round(d.x), y: Math.round(d.y), ang: Math.round(d.ang * 1000) / 1000, size: d.size });
    if (d.shape === 'linea') data.w = d.w;
    if (d.tok) { data.tok = d.tok; data.r0 = Math.round(d.r0); }
    if (FX[d.fx]) data.fx = d.fx;
  }
  return data;
}
async function drawUp() {
  const d = sketch; sketch = null;
  const tmp = () => { const t = $('drawsLayer').querySelector('[data-k="tmp"]'); if (t) t.remove(); markAreaTokens(); };
  if (live) {                                       // temporaneo: appena lasci il mouse sparisce, per tutti
    const r = live; live = null; tmp();
    if (!liveBusy) deleteDoc(r).catch(() => {});      // se un invio è in viaggio, lo cancella lui appena arriva
    setTimeout(() => { if (liveId === r.id) liveId = ''; }, 3000);
    return;
  }
  if (!d || (d.kind === 'free' && d.pts.length < 4)) return tmp();
  if (d.kind === 'area' && !d.fixed && !(d.raw > grid().size * .5)) return tmp();   // riportata al punto di partenza (o solo un clic): annullata
  // (con la misura fissa basta un clic: l'area si mette lì)
  const data = toData(d);
  tmp();
  const r = doc(collection(db, ...sp('draws')));
  try { await undoable(data.shape ? 'Area' : 'Disegno', [r], () => setDoc(r, data)); } catch (er) { toast(errMsg(er), true); }
}
function drawSketch() {
  const sv = $('drawsLayer');
  let grp = sv.querySelector('[data-k="tmp"]');
  if (!grp) grp = svgEl(sv, 'g', { 'data-k': 'tmp' });
  grp.innerHTML = '';
  if (sketch) drawShape(grp, sketch, myColor(), true);
  markAreaTokens();
}
// semplifica il tratto a mano libera (Ramer–Douglas–Peucker): al massimo 300 punti
function simplify(flat) {
  const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const rdp = (arr, eps) => {
    if (arr.length < 3) return arr;
    const [ax, ay] = arr[0], [bx, by] = arr[arr.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
    let idx = 0, dmax = 0;
    for (let i = 1; i < arr.length - 1; i++) {
      const dd = Math.abs((by - ay) * arr[i][0] - (bx - ax) * arr[i][1] + bx * ay - by * ax) / L;
      if (dd > dmax) { dmax = dd; idx = i; }
    }
    if (dmax <= eps) return [arr[0], arr[arr.length - 1]];
    return rdp(arr.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(arr.slice(idx), eps));
  };
  let eps = 1.5, out = rdp(pts, eps);
  while (out.length > 300) { eps *= 1.6; out = rdp(pts, eps); }
  return [].concat(...out);
}

/* ---------- gomma e pulizia ---------- */
async function eraseAt(e) {
  const el = e.target.closest && e.target.closest('.draw');
  if (!el) return;
  const d = S.draws.find(x => x.id === el.dataset.id);
  if (!d) return;
  if (!isGm() && d.by !== S.user.uid) return toast('Puoi cancellare solo i tuoi disegni', true);
  el.remove();
  try { await undoable('Cancella disegno', [drawRef(d.id)], () => deleteDoc(drawRef(d.id))); } catch (er) { toast(errMsg(er), true); }
}
async function clearDraws(all) {
  const list = S.draws.filter(d => all || d.by === S.user.uid);
  try {
    await undoable('Cancella disegni', list.length <= 300 ? list.map(d => drawRef(d.id)) : [], async () => {
      for (let i = 0; i < list.length; i += 400) { const b = writeBatch(db); list.slice(i, i + 400).forEach(d => b.delete(drawRef(d.id))); await b.commit(); }
    });
    toast(list.length ? 'Disegni cancellati' : 'Nessun disegno da cancellare');
  } catch (er) { toast(errMsg(er), true); }
}
$('eraseMine').onclick = e => { if (confirmInline(e.currentTarget)) { closeMenu(); clearDraws(false); } };
$('eraseAll').onclick = e => { if (confirmInline(e.currentTarget)) { closeMenu(); clearDraws(true); } };

/* ---------- ping ---------- */
const HOLD_MS = 600, PING_LIFE = 8000;
let hold = null, seenPings = null;
// il pizzico con due dita (camera.js) non è un «tieni premuto»: niente ping
hooks.cancelHold = () => cancelHold();
function startHold(e) {
  cancelHold();
  const w = toWorld(e);
  // niente anello di caricamento: dopo HOLD_MS fermi il ping parte e basta
  hold = { sx: e.clientX, sy: e.clientY, x: Math.round(w.x), y: Math.round(w.y) };
  hold.t2 = setTimeout(() => { if (!hold) return; const h = hold; cancelHold(); sendPing(h.x, h.y); }, HOLD_MS);
}
function cancelHold() {
  if (!hold) return;
  clearTimeout(hold.t2);
  hold = null;
}
export async function sendPing(x, y) {
  const ref = doc(collection(db, ...sp('pings')));
  if (seenPings) seenPings.add(ref.id);
  showPing({ id: ref.id, by: S.user.uid, x, y });                 // subito qui, senza aspettare il database
  try {
    await setDoc(ref, { by: S.user.uid, x, y, ts: Date.now() });
    setTimeout(() => deleteDoc(ref).catch(() => {}), PING_LIFE);  // il ping si cancella da solo
  } catch (er) { toast(errMsg(er), true); }
}
function showPing(p) {
  const color = userColor(p.by), g = grid(), r = Math.max(30, g.size * 1.2);
  const grp = svgEl($('arrows'), 'g', { class: 'ping' });
  svgEl(grp, 'circle', { cx: p.x, cy: p.y, r, fill: 'none', stroke: color, 'stroke-width': Math.max(4, g.size * .1) });
  svgEl(grp, 'circle', { class: 'r2', cx: p.x, cy: p.y, r, fill: 'none', stroke: color, 'stroke-width': Math.max(3, g.size * .07) });
  svgEl(grp, 'circle', { cx: p.x, cy: p.y, r: Math.max(5, g.size * .12), fill: color, stroke: '#000', 'stroke-width': 1.5 });
  setTimeout(() => grp.remove(), 4800);
  if (hooks.ping3d) hooks.ping3d(p, color, '');      // anche nella vista 3D
}
// arrivano tutti i ping del tavolo: si mostrano solo quelli nuovi (non quelli già presenti all'apertura)
export function setPingsData(list, reset) {
  if (reset) { seenPings = null; return; }        // cambio di scena: i ping della nuova scena già presenti non si mostrano
  const fresh = list.filter(p => Date.now() - (p.ts || 0) < PING_LIFE);
  // il Master fa pulizia dei ping rimasti (per esempio se chi li ha mandati ha chiuso la pagina subito)
  if (isGm()) list.filter(p => Date.now() - (p.ts || 0) > 60000).forEach(p => deleteDoc(doc(db, ...sp('pings', p.id))).catch(() => {}));
  if (seenPings === null) { seenPings = new Set(list.map(p => p.id)); return; }
  fresh.forEach(p => { if (!seenPings.has(p.id)) { seenPings.add(p.id); showPing(p); } });
}
// il ping parte con lo strumento Sposta, sulla mappa o su una pedina (fase di cattura: prima delle pedine)
vp.addEventListener('pointerdown', e => {
  if (S.mode3d || S.pinching || S.tool !== 'move' || e.button !== 0 || e.target.closest('#toolbar, #propPanel, #selBar')) return;   // in 3D il ping lo gestisce vista3d.js
  startHold(e);
}, true);
window.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.sx, e.clientY - hold.sy) > 6) cancelHold(); });
window.addEventListener('pointerup', cancelHold);
window.addEventListener('pointercancel', cancelHold);

/* ---------- strumenti ---------- */
const drawTool = { down: drawDown, move: drawMove };
tools.draw = drawTool; tools.area = drawTool; tools.erase = { down: drawDown };
vp.addEventListener('pointerup', () => { if (sketch) drawUp(); });
// tasto destro mentre si disegna: annulla (e niente menu del tasto destro)
vp.addEventListener('contextmenu', e => { if (sketch) { e.preventDefault(); e.stopPropagation(); cancelSketch(); } }, true);
vp.addEventListener('pointerdown', e => { if (sketch && e.button === 2) { e.preventDefault(); e.stopPropagation(); cancelSketch(); } }, true);
// se il browser interrompe il puntatore, il tratto fatto fin lì si salva comunque
vp.addEventListener('pointercancel', () => { if (sketch) drawUp(); });
vp.addEventListener('lostpointercapture', () => { if (sketch) drawUp(); });
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (sketch) { cancelSketch(); return; }
  if (['draw', 'area', 'erase'].includes(S.tool)) setTool('move');
});
on('strumento', () => { vp.classList.toggle('erasing', S.tool === 'erase'); if (sketch) { sketch = null; drawSketch(); } });
on('pedine', () => { renderDraws(); markAreaTokens(); });          // le emanazioni seguono le pedine
on('mappa', () => { lastKey = ''; renderDraws(); });
