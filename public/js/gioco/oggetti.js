// Oggetti di scena (colonne, tavoli, forzieri…): il Master li piazza, sposta, ruota e ridimensiona nella vista 2D.
// Tutti li vedono dall'alto; per i giocatori le caselle occupate da un oggetto sono ostacoli.
// La stessa forma e la stessa rotazione verranno usate dalla vista 3D.
import { db, doc, collection, setDoc, updateDoc, deleteDoc, writeBatch } from '../firebase.js';
import { $, vp, S, sp, isGm, grid, on, emit, tools, toast, errMsg, confirmInline, svgEl, SVGNS, hooks } from './stato.js';
import { toWorld } from './camera.js';
import { setTool, closeMenu } from './menu.js';
import { pointVisible, cellsOf } from './nebbia.js';
import { undoable } from './annulla.js';
import { MODELLI, SOSTITUTI } from './catalogo3d.js';

// Oggetti fatti a mano (forme di three.js, vedi modelli3d.js) e modelli 3D dei pacchetti Quaternius (catalogo3d.js).
// PROP_FOOT: ingombro visto dall'alto in metri [x, z], forma ('c' = rotonda), lato frontale, non blocca il passaggio
const FATTI = {
  colonna: [[.95, .95, 'r', 0, 0], '🏛️', 'Colonna'], altare: [[1.8, 1.0, 'r', 1, 0], '⛩️', 'Altare'], statua: [[1.05, 1.05, 'r', 1, 0], '🗿', 'Statua'],
  braciere: [[.75, .75, 'c', 0, 0], '🔥', 'Braciere'], sarcofago: [[1.05, 2.2, 'r', 1, 0], '⚰️', 'Sarcofago'], ceppo: [[.8, .8, 'c', 0, 0], '🪵', 'Ceppo'],
};
const MOD = Object.fromEntries(MODELLI.map(m => [m.id, m]));
export const PROP_FOOT = Object.assign(Object.fromEntries(Object.entries(FATTI).map(([k, v]) => [k, v[0]])),
  Object.fromEntries(MODELLI.map(m => [m.id, [m.foot[0], m.foot[1], m.tonda ? 'c' : 'r', m.fronte, m.pass]])));
export const PROP_INFO = Object.assign(Object.fromEntries(Object.entries(FATTI).map(([k, v]) => [k, [v[1], v[2]]])),
  Object.fromEntries(MODELLI.map(m => [m.id, ['', m.nome]])));
const icon = k => 'modelli/icone/' + k + '.webp';            // vista dall'alto del modello (per il 2D e il pannello)
// categorie del pannello degli oggetti
export const PROP_CATS = [
  ['piante', '🌳', 'Piante e alberi'], ['pietre', '🪨', 'Pietre e rocce'], ['mobili', '🪑', 'Mobili'], ['contenitori', '📦', 'Contenitori'],
  ['statue', '🗿', 'Statue e monumenti'], ['luci', '🕯️', 'Luci'], ['oggetti', '💰', 'Tesori e oggetti'],
].map(([id, ic, nome]) => [id, ic, nome, MODELLI.filter(m => m.cat === id).map(m => m.id)]);
[['piante', 'ceppo'], ['statue', 'statua'], ['statue', 'altare'], ['statue', 'sarcofago'], ['statue', 'colonna'], ['luci', 'braciere']]
  .forEach(([c, k]) => PROP_CATS.find(x => x[0] === c)[3].push(k));
const MAX_OGGETTI = 300;
export const propRef = id => doc(db, ...sp('props', id));
const pname = o => (PROP_INFO[o && o.k] || ['', 'oggetto'])[1].toLowerCase();

/* ---------- geometria ---------- */
let local = {};                         // modifiche in corso di trascinamento (non ancora salvate)
const eff = o => local[o.id] ? Object.assign({}, o, local[o.id]) : o;
const propsEff = () => S.props.map(eff);
// ingombro in pixel della mappa
export function propSize(k, s) {
  const g = grid(), u = g.size / 1.5 * (s || 1), f = PROP_FOOT[k] || [1, 1, 'r', 0];
  return [Math.max(f[0] * u, 10), Math.max(f[1] * u, 10)];
}
// aggancio alla griglia: un lato che occupa un numero pari di caselle si centra su una linea, dispari al centro della casella.
// Oggetti piccoli (calice, candela, libro…): un quarto di casella. Oggetti appesi (lanterna, torcia, mensola, stendardo) e
// mobili da muro (libreria, credenza, comodino, letto…): il retro sul bordo della casella cliccata, contro il muro.
function snapProp(k, rot, s, px, py) {
  const g = grid(), f = PROP_FOOT[k] || [1, 1], r = ((rot % 180) + 180) % 180, md = MOD[k];
  if (md && (md.sopra || md.fine)) {             // piccoli e sedie/sgabelli/panche: un quarto di casella
    const q = g.size / 2, at = (p, o) => Math.round(o + (Math.floor((p - o) / q) + .5) * q);
    return [at(px, g.ox), at(py, g.oy)];
  }
  if (md && md.muro && rot % 90 === 0) {
    const a = rot * Math.PI / 180, bx = Math.round(Math.sin(a)), by = Math.round(-Math.cos(a));   // verso del retro
    const hd = f[1] * (s || 1) * g.size / 1.5 / 2;
    const edge = (p, o, b) => o + (Math.floor((p - o) / g.size) + (b > 0 ? 1 : 0)) * g.size - b * hd;
    const [nx, ny] = snapGrid(f, r, s, px, py);        // l'altro lato si aggancia come al solito
    return [Math.round(bx ? edge(px, g.ox, bx) : nx), Math.round(by ? edge(py, g.oy, by) : ny)];
  }
  return snapGrid(f, r, s, px, py);
}
function snapGrid(f, r, s, px, py) {
  const g = grid();
  let w = f[0] * (s || 1), d = f[1] * (s || 1);
  if (r === 90) [w, d] = [d, w];
  const straight = r % 90 === 0;
  const n = m => Math.max(1, Math.ceil(m / 1.5 - 0.15));
  const ax = (p, o, m) => (straight && n(m) % 2 === 0) ? o + Math.round((p - o) / g.size - 1e-6) * g.size : o + (Math.floor((p - o) / g.size) + .5) * g.size;
  return [Math.round(ax(px, g.ox, w)), Math.round(ax(py, g.oy, d))];
}
// caselle occupate dagli oggetti: il centro della casella cade dentro la sagoma ruotata
let cellsCache = { key: '', set: new Set() };
export function propCells() {
  const g = grid(), key = JSON.stringify([S.props, g.size, g.ox, g.oy]);
  if (cellsCache.key === key) return cellsCache.set;
  const out = new Set();
  S.props.forEach(o => cellsOfProp(o).forEach(c => out.add(c)));
  cellsCache = { key, set: out };
  return out;
}
// caselle occupate da un oggetto (nessuna se non blocca)
export function cellsOfProp(o) {
  const g = grid(), out = new Set();
  {
    const f = PROP_FOOT[o.k] || [1, 1, 'r'];
    if (f[4]) return out;                               // fiori, sentieri, oggetti piccoli e appesi: non bloccano
    const [W2, D2] = propSize(o.k, o.s), W = W2 / 2, D = D2 / 2, R = Math.hypot(W, D);
    const a = (o.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let c = Math.floor((o.x - R - g.ox) / g.size); c <= Math.floor((o.x + R - g.ox) / g.size); c++)
      for (let r = Math.floor((o.y - R - g.oy) / g.size); r <= Math.floor((o.y + R - g.oy) / g.size); r++) {
        const dx = g.ox + (c + .5) * g.size - o.x, dy = g.oy + (r + .5) * g.size - o.y;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (f[2] === 'c' ? (lx * lx) / (W * W) + (ly * ly) / (D * D) <= 1 : Math.abs(lx) <= W && Math.abs(ly) <= D) out.add(c + ',' + r);
      }
    // la casella dove sta il centro è sempre occupata (mobili sottili contro il muro: libreria, credenza…)
    out.add(Math.floor((o.x - g.ox) / g.size) + ',' + Math.floor((o.y - g.oy) / g.size));
  }
  return out;
}
// una pedina di lato sz messa in x,y finirebbe su un oggetto?
export function onProp(x, y, sz) {
  const busy = propCells();
  return cellsOf(x, y, sz).some(k => busy.has(k));
}
// l'oggetto sotto il punto (forma e rotazione comprese); vince quello disegnato sopra
export function propAt(p) {
  const list = propsEff(), pad = 4 / S.cam.z;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i], a = (o.rot || 0) * Math.PI / 180, [W, D] = propSize(o.k, o.s);
    const dx = p.x - o.x, dy = p.y - o.y;
    const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= W / 2 + pad && Math.abs(ly) <= D / 2 + pad) return o;
  }
  return null;
}
// pallino di rotazione: davanti all'oggetto (lato frontale)
function knobPos(o) {
  const g = grid(), [, D] = propSize(o.k, o.s), a = (o.rot || 0) * Math.PI / 180, R = D / 2 + g.size * .5;
  return [o.x - R * Math.sin(a), o.y + R * Math.cos(a), g.size * .22];
}

/* ---------- disegno dall'alto ---------- */
let selId = null, op = null, lastKey = '', lastEv = null;
let kind = null, rotP = 0;                // oggetto scelto nel pannello (nessuno = non si piazza niente) e rotazione
const editing = () => S.tool === 'props' && isGm();
function propShape(parent, k, x, y, rot, s, ghost) {
  const g = grid(), u = g.size / 1.5 * s, f = PROP_FOOT[k] || [1, 1, 'r', 0];
  const W = Math.max(f[0] * u, 10), D = Math.max(f[1] * u, 10);
  const grp = svgEl(parent, 'g', { transform: 'translate(' + x + ' ' + y + ') rotate(' + rot + ')', opacity: ghost ? .6 : 1 });
  const md = MOD[k];
  if (md) {             // modello: la sua immagine vista dall'alto, grande quanto è davvero
    // gli oggetti molto piccoli (monete, chiavi, candele…) si disegnano più grandi, almeno 0,6 m, per vederli
    const big = Math.max(md.vis[0], md.vis[1]), up = big < .6 ? .6 / big : 1;
    const vw = Math.max(md.vis[0] * up * u, 8), vd = Math.max(md.vis[1] * up * u, 8);
    if (ghost) svgEl(grp, md.tonda ? 'ellipse' : 'rect', md.tonda ? { cx: 0, cy: 0, rx: W / 2, ry: D / 2, fill: 'rgba(212,162,76,.18)', stroke: '#d4a24c', 'stroke-dasharray': '4 3' }
      : { x: -W / 2, y: -D / 2, width: W, height: D, fill: 'rgba(212,162,76,.18)', stroke: '#d4a24c', 'stroke-dasharray': '4 3' });
    const im = svgEl(grp, 'image', { x: -vw / 2, y: -vd / 2, width: vw, height: vd, preserveAspectRatio: 'none', class: 'pimg' + (up > 1 || md.pass ? ' pthin' : '') });
    im.setAttribute('href', icon(k));
    return grp;
  }
  const st = { fill: ghost ? 'rgba(212,162,76,.25)' : 'rgba(20,16,10,.72)', stroke: '#d4a24c', 'stroke-width': 1.5, 'stroke-dasharray': ghost ? '4 3' : 'none' };
  if (f[2] === 'c') svgEl(grp, 'ellipse', Object.assign({ cx: 0, cy: 0, rx: W / 2, ry: D / 2 }, st));
  else svgEl(grp, 'rect', Object.assign({ x: -W / 2, y: -D / 2, width: W, height: D, rx: Math.min(W, D) * .08 }, st));
  if (f[3]) {           // freccia sul lato frontale
    const a = Math.max(6, Math.min(W, u) * .22);
    svgEl(grp, 'polygon', { points: (-a) + ',' + (D / 2 - a * .2) + ' ' + a + ',' + (D / 2 - a * .2) + ' 0,' + (D / 2 + a * 1.1), fill: '#d4a24c', stroke: '#000', 'stroke-width': 1 });
  }
  const fs = Math.max(11, Math.min(W, D, g.size) * .55);
  svgEl(grp, 'text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fs, transform: 'rotate(' + (-rot) + ')' }).textContent = (PROP_INFO[k] || ['?'])[0];
  return grp;
}
function renderProps() {
  const sv = $('propsLayer'), g = grid(), list = propsEff().filter(o => isGm() || pointVisible(o.x, o.y));
  if (selId && !list.find(o => o.id === selId)) selId = null;
  const msel = hooks.mselKey ? hooks.mselKey() : '';
  const key = JSON.stringify([list, g.size, selId, editing(), isGm() ? 0 : S.fog, msel]);
  if (key === lastKey) { placeSel(); return; }
  lastKey = key;
  sv.querySelectorAll('.pl').forEach(e => e.remove());
  list.forEach(o => {
    const grp = propShape(sv, o.k, o.x, o.y, o.rot || 0, o.s || 1, false);
    grp.setAttribute('class', 'pl'); grp.dataset.id = o.id;
    grp.appendChild(document.createElementNS(SVGNS, 'title')).textContent = (PROP_INFO[o.k] || ['', o.k])[1];
    if (hooks.isMsel && hooks.isMsel('prop', o.id)) {           // nella selezione multipla (strumento Seleziona)
      const [W, D] = propSize(o.k, o.s), pad = g.size * .1;
      const m = svgEl(sv, 'g', { class: 'pl', transform: 'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ')' });
      svgEl(m, 'rect', { x: -W / 2 - pad, y: -D / 2 - pad, width: W + pad * 2, height: D + pad * 2, rx: pad, fill: 'rgba(255,210,122,.12)', stroke: '#ffd27a', 'stroke-width': 3 });
    }
    if (o.id === selId && editing()) {
      const [W, D] = propSize(o.k, o.s), pad = g.size * .08, [kx, ky, kr] = knobPos(o);
      const sel = svgEl(sv, 'g', { class: 'pl', transform: 'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ')' });
      svgEl(sel, 'rect', { x: -W / 2 - pad, y: -D / 2 - pad, width: W + pad * 2, height: D + pad * 2, rx: pad, fill: 'none', stroke: '#ffd27a', 'stroke-width': 2.5, 'stroke-dasharray': '7 4' });
      const h = svgEl(sv, 'g', { class: 'pl' });
      svgEl(h, 'line', { x1: o.x, y1: o.y, x2: kx, y2: ky, stroke: '#ffd27a', 'stroke-width': 2 });
      svgEl(h, 'circle', { cx: kx, cy: ky, r: kr, fill: '#ffd27a', stroke: '#1a1611', 'stroke-width': 2 });
      svgEl(h, 'text', { x: kx, y: ky, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': kr * 1.3, fill: '#1a1611', 'font-weight': 700 }).textContent = '↻';
    }
  });
  const gh = sv.querySelector('[data-k="pghost"]'); if (gh) sv.appendChild(gh);
  placeSel();
}
// anteprima del prossimo oggetto che segue il mouse
function ghost(e) {
  const sv = $('propsLayer'); let gh = sv.querySelector('[data-k="pghost"]');
  if (gh) gh.remove();
  if (!editing() || !e || op) return;
  const p = toWorld(e);
  const h = propAt(p);
  if (!kind) { vp.style.cursor = h ? 'move' : ''; return; }
  if (h && !(MOD[kind] && MOD[kind].sopra && !(MOD[h.k] && MOD[h.k].sopra) && h.id !== selId)) { vp.style.cursor = 'move'; return; }
  const so = selId && propsEff().find(o => o.id === selId);
  if (so) { const [kx, ky, kr] = knobPos(so); if (Math.hypot(p.x - kx, p.y - ky) < kr * 1.4) { vp.style.cursor = 'grab'; return; } }
  vp.style.cursor = '';
  const [cx, cy] = snapProp(kind, rotP, 1, p.x, p.y);
  gh = propShape(sv, kind, cx, cy, rotP, 1, true); gh.dataset.k = 'pghost';
}

/* ---------- pannello e barra dell'oggetto selezionato ---------- */
let cat = (() => { try { return localStorage.getItem('tv_propcat') || ''; } catch { return ''; } })();
if (!PROP_CATS.some(c => c[0] === cat)) cat = (PROP_CATS.find(c => c[3].includes(kind)) || PROP_CATS[0])[0];
$('propCats').innerHTML = PROP_CATS.map(c => '<button data-c="' + c[0] + '" title="' + c[2] + '">' + c[1] + '</button>').join('');
function palUI() {
  const c = PROP_CATS.find(x => x[0] === cat);
  $('propCats').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === cat));
  $('propCatName').textContent = c[2];
  $('propPal').innerHTML = c[3].map(k => '<button data-k="' + k + '" title="' + PROP_INFO[k][1] + '"' + (k === kind ? ' class="on"' : '') + '>' + (PROP_INFO[k][0] || '<img src="' + icon(k) + '" alt="" loading="lazy">') + '<span>' + PROP_INFO[k][1] + '</span></button>').join('');
  $('propRotLbl').textContent = rotP + '°';
}
$('propCats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  cat = b.dataset.c; try { localStorage.setItem('tv_propcat', cat); } catch { /* niente */ }
  palUI(); if (lastEv) ghost(lastEv);
};
// clic su un oggetto del pannello: lo sceglie; di nuovo sullo stesso: lo toglie (e si torna a spostare quelli sulla mappa)
$('propPal').onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = kind === b.dataset.k ? null : b.dataset.k; select(null); palUI(); };
export function dropKind() { if (!kind) return false; kind = null; palUI(); ghost(lastEv); return true; }
// tasto destro sulla mappa: toglie l'oggetto scelto
vp.addEventListener('contextmenu', e => { if (editing() && kind) { e.preventDefault(); e.stopPropagation(); dropKind(); } }, true);
function rotatePlacement(d) { rotP = ((rotP + d) % 360 + 360) % 360; palUI(); if (lastEv) ghost(lastEv); }
$('ppRotL').onclick = () => rotatePlacement(-45);
$('ppClose').onclick = () => setTool('move');       // chiude il pannello (sul telefono non c'è Esc)
$('ppRotR').onclick = () => rotatePlacement(45);
palUI();

function select(id) { selId = id; renderProps(); }
function placeSel() {
  const bar = $('propSel');
  const o = selId && editing() && !op ? propsEff().find(x => x.id === selId) : null;
  if (!o || (S.mode3d && !hooks.project3d)) { bar.hidden = true; return; }
  const r = vp.getBoundingClientRect(), [W, D] = propSize(o.k, o.s), cam = S.cam;
  if (S.mode3d) {                               // in 3D: sopra l'oggetto, dove lo vede la telecamera
    const q = hooks.project3d(o);
    if (!q) { bar.hidden = true; return; }
    const info3 = PROP_INFO[o.k] || ['', o.k];
    $('psName').textContent = (info3[0] ? info3[0] + ' ' : '') + info3[1] + ' · ' + (o.rot || 0) + '°' + ((o.s || 1) !== 1 ? ' · ×' + o.s : '');
    bar.hidden = false;
    const w3 = bar.offsetWidth;
    bar.style.left = Math.max(6 + w3 / 2, Math.min(q.x, window.innerWidth - 6 - w3 / 2)) + 'px';
    bar.style.top = Math.max(r.top + 50, Math.min(q.y - 12, window.innerHeight - 10)) + 'px';
    return;
  }
  const top = o.y - Math.max(W, D) / 2 - grid().size * .25;
  const info = PROP_INFO[o.k] || ['', o.k];
  $('psName').textContent = (info[0] ? info[0] + ' ' : '') + info[1] + ' · ' + (o.rot || 0) + '°' + ((o.s || 1) !== 1 ? ' · ×' + o.s : '');
  bar.hidden = false;
  // sopra l'oggetto, ma sempre tutta dentro lo schermo (sul telefono altrimenti il cestino finiva fuori)
  const w = bar.offsetWidth, x = r.left + cam.x + o.x * cam.z;
  bar.style.left = Math.max(6 + w / 2, Math.min(x, window.innerWidth - 6 - w / 2)) + 'px';
  bar.style.top = Math.max(r.top + 50, Math.min(r.top + cam.y + top * cam.z, window.innerHeight - 10)) + 'px';
}

/* ---------- salvataggio ---------- */
async function update(id, f) {
  local[id] = Object.assign({}, local[id], f); renderProps();           // subito a schermo
  const o = S.props.find(x => x.id === id), lab = f.rot !== undefined ? 'Ruota ' : f.s !== undefined ? 'Ridimensiona ' : 'Sposta ';
  try { await undoable(lab + pname(o), [propRef(id)], () => updateDoc(propRef(id), f)); } catch (er) { toast(errMsg(er), true); }
  delete local[id]; renderProps();
}
function rotate(id, d) {
  const o = propsEff().find(x => x.id === id); if (!o) return;
  const rot = (((o.rot || 0) + d) % 360 + 360) % 360, [x, y] = snapProp(o.k, rot, o.s, o.x, o.y);
  update(id, { rot, x, y });
}
function resize(id, d) {
  const o = propsEff().find(x => x.id === id); if (!o) return;
  update(id, { s: Math.max(.5, Math.min(3, (o.s || 1) + d)) });
}
async function remove(id) {
  select(null);
  const o = S.props.find(x => x.id === id);
  try { await undoable('Elimina ' + pname(o), [propRef(id)], () => deleteDoc(propRef(id))); } catch (er) { toast(errMsg(er), true); }
}
$('psL').onclick = () => rotate(selId, -45);
$('psR').onclick = () => rotate(selId, 45);
$('psS').onclick = () => resize(selId, -.25);
$('psB').onclick = () => resize(selId, .25);
$('psD').onclick = () => remove(selId);

/* ---------- puntatore ---------- */
function propDown(e) {
  if (e.button !== 0) return;
  const p = toWorld(e);
  // 1) pallino di rotazione dell'oggetto selezionato
  const sel = selId && propsEff().find(o => o.id === selId);
  if (sel) {
    const [kx, ky, kr] = knobPos(sel);
    if (Math.hypot(p.x - kx, p.y - ky) < kr * 1.4) return startOp(e, { mode: 'rot', o: sel });
  }
  // 2) oggetto esistente: selezione e trascinamento
  const hit = propAt(p);
  // con un oggetto piccolo scelto nel pannello, il clic su un mobile ce lo appoggia sopra (invece di prendere il mobile)
  const onTop = hit && MOD[kind] && MOD[kind].sopra && !(MOD[hit.k] && MOD[hit.k].sopra) && hit.id !== selId;
  if (hit && !onTop) { select(hit.id); return startOp(e, { mode: 'move', o: hit, dx: hit.x - p.x, dy: hit.y - p.y }); }
  // 3) casella vuota: il primo clic fuori deseleziona soltanto, poi si piazza (se nel pannello è scelto un oggetto)
  if (selId) return select(null);
  if (!kind || S.mode3d) return;
  if (S.props.length >= MAX_OGGETTI) return toast('Troppi oggetti su questa mappa (massimo ' + MAX_OGGETTI + ')', true);
  const [x, y] = snapProp(kind, rotP, 1, p.x, p.y);
  const ref = doc(collection(db, ...sp('props')));
  undoable('Aggiungi ' + pname({ k: kind }), [ref], () => setDoc(ref, { k: kind, x, y, rot: rotP, s: 1 })).catch(er => toast(errMsg(er), true));
  select(ref.id);
}
function startOp(e, o) {
  e.preventDefault();
  op = Object.assign(o, { moved: false, sx: e.clientX, sy: e.clientY });
  ghost(null); placeSel();
  window.addEventListener('pointermove', opMove);
  window.addEventListener('pointerup', opUp);
  window.addEventListener('pointercancel', opUp);
}
function opMove(e) {
  if (!op) return;
  if (!op.moved && Math.hypot(e.clientX - op.sx, e.clientY - op.sy) < 4) return;
  op.moved = true;
  const p = toWorld(e), o = op.o;
  if (op.mode === 'move') {
    const [x, y] = snapProp(o.k, o.rot || 0, o.s, p.x + op.dx, p.y + op.dy);
    op.res = { x, y };
  } else {
    let a = Math.atan2(-(p.x - o.x), p.y - o.y) * 180 / Math.PI;     // 0° = lato frontale in basso
    a = ((Math.round(a / 15) * 15) % 360 + 360) % 360;                // scatti di 15°
    const [x, y] = snapProp(o.k, a, o.s, o.x, o.y);
    op.res = { rot: a, x, y };
  }
  local[o.id] = Object.assign({}, local[o.id], op.res);
  vp.style.cursor = op.mode === 'move' ? 'move' : 'grabbing';
  renderProps();
}
function opUp() {
  window.removeEventListener('pointermove', opMove); window.removeEventListener('pointerup', opUp); window.removeEventListener('pointercancel', opUp);
  const o = op; op = null;
  vp.style.cursor = '';
  if (o && o.moved && o.res) {
    const r = o.res, b = o.o;
    if (r.x !== b.x || r.y !== b.y || (r.rot !== undefined && r.rot !== (b.rot || 0))) update(b.id, r);
    else { delete local[b.id]; renderProps(); }
  }
  placeSel();
}

tools.props = { down: propDown, move: e => { lastEv = e; ghost(e); } };
vp.addEventListener('pointerleave', () => { ghost(null); if (S.tool === 'props') vp.style.cursor = ''; });
window.addEventListener('keydown', e => {
  if (!editing() || e.target.closest('input,textarea,select')) return;
  if (e.key === 'r' || e.key === 'R') { const d = e.shiftKey ? -45 : 45; selId ? rotate(selId, d) : rotatePlacement(d); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); remove(selId); }
  else if (e.key === 'Escape') { if (selId) select(null); else setTool('move'); }
});
$('propsClear').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  closeMenu(); select(null);
  try {
    const list = S.props.slice();
    await undoable('Cancella tutti gli oggetti', list.length <= 300 ? list.map(o => propRef(o.id)) : [], async () => {
      for (let i = 0; i < list.length; i += 400) { const b = writeBatch(db); list.slice(i, i + 400).forEach(o => b.delete(propRef(o.id))); await b.commit(); }
    });
    toast('Oggetti cancellati');
  } catch (er) { toast(errMsg(er), true); }
};

export function setPropsData(list) {
  S.rawProps = list;
  S.props = list.map(o => SOSTITUTI[o.k] ? Object.assign({}, o, { k: SOSTITUTI[o.k] }) : o);
  renderProps(); emit('oggetti'); migrateOld();
}
// vecchi oggetti fatti a mano → modelli dei pacchetti: il Master li aggiorna una volta (tipo e aggancio alla griglia),
// intanto tutti li vedono già come modello
const migrating = new Set();             // oggetti già in aggiornamento (non riscriverli a ogni novità)
function migrateOld() {
  if (!isGm()) return;
  // nomi cambiati, oppure stesso nome ma ingombro nuovo (il vecchio aggancio alla griglia non va più bene)
  const OLD = ['tavolo', 'sedia', 'libreria', 'letto', 'forziere', 'cassa', 'barile', 'pino', 'cespuglio', 'masso'];
  const upd = (S.rawProps || []).filter(o => SOSTITUTI[o.k] || OLD.includes(o.k)).map(o => {
    const k = SOSTITUTI[o.k] || o.k, [x, y] = snapProp(k, o.rot || 0, o.s || 1, o.x, o.y);
    return (k !== o.k || x !== o.x || y !== o.y) && !migrating.has(o.id) && [o.id, { k, x, y }];
  }).filter(Boolean);
  if (!upd.length) return;
  upd.forEach(([id]) => migrating.add(id));
  const b = writeBatch(db);
  upd.forEach(([id, f]) => b.update(propRef(id), f));
  b.commit().catch(() => {});
}
export const refreshProps = () => renderProps();

/* ---------- per la costruzione in 3D (costruisci3d.js) ---------- */
export const build = {
  editing, kind: () => kind, rot: () => rotP, sel: () => selId, info: k => PROP_INFO[k], foot: k => PROP_FOOT[k], model: k => MOD[k],
  select, snap: snapProp, rotatePlacement, dropKind, setKind(k) { kind = k || null; palUI(); }, eff: () => propsEff(), placeSel,
  rotate: (id, d) => rotate(id, d),
  // piazza l'oggetto scelto in x, y (mappa); free = senza aggancio (Ctrl)
  place(x, y) {
    if (!kind) return null;
    if (S.props.length >= MAX_OGGETTI) { toast('Troppi oggetti su questa mappa (massimo ' + MAX_OGGETTI + ')', true); return null; }
    const ref = doc(collection(db, ...sp('props'))), k = kind;
    undoable('Aggiungi ' + pname({ k }), [ref], () => setDoc(ref, { k, x: Math.round(x), y: Math.round(y), rot: rotP, s: 1 })).catch(er => toast(errMsg(er), true));
    return ref.id;
  },
  move(id, x, y, rot) { const f = { x: Math.round(x), y: Math.round(y) }; if (rot !== undefined) f.rot = rot; update(id, f); },
};
// in 2D gli oggetti si spostano, ruotano ed eliminano; si aggiungono solo in 3D (🏗️ Costruisci)
function panelMode() {
  const in3 = !!S.mode3d;
  $('propPanel').classList.toggle('p3d', in3);
  $('propIn3d').hidden = in3;
  ['propCats', 'propCatName', 'propPal'].forEach(id => { $(id).hidden = !in3; });
  document.querySelector('#propPanel .ppRot').hidden = !in3;
  if (!in3 && kind) { kind = null; palUI(); }
}
on('modo3d', () => { panelMode(); ghost(null); renderProps(); });
on('strumento', () => {
  if (editing() && $('propPanel').hidden) { kind = null; palUI(); }      // si apre senza oggetto scelto
  panelMode();
  $('propPanel').hidden = !editing();
  if (!editing()) { selId = null; ghost(null); vp.style.cursor = ''; }
  renderProps();
});
on('camera', placeSel);
on('mappa', () => { lastKey = ''; renderProps(); });
on('nebbia', renderProps);
