// Muri, porte, finestre e porte segrete (vista 2D).
// Il Master li traccia a catena sugli angoli della griglia e li modifica; solo lui apre e chiude le porte.
// I giocatori vedono sulla mappa solo i pulsanti delle porte (i muri sono già disegnati sull'immagine).
// Le porte segrete, per i giocatori, sono muri qualsiasi finché il Master non le apre.
import { svgIcon } from '../icone.js';
import { db, doc, collection, writeBatch } from '../firebase.js';
import { undoable } from './annulla.js';
import { $, S, sp, isGm, grid, on, emit, tools, hooks, toast, errMsg, confirmInline, svgEl, SVGNS } from './stato.js';
import { toWorld } from './camera.js';
import { setTool, closeMenu } from './menu.js';
import { segVisible } from './nebbia.js';
import { STILI_MURO, STILI_PORTA, NOMI_STILE, COLORE_STILE, BASSI, stileMuro, stilePorta, ORGANICI as ORGANICI_MURO } from './muristili.js';

export const WALL_NAMES = { wall: 'Muro', door: 'Porta', window: 'Finestra', secret: 'Porta segreta' };
const WALL_COLORS = { wall: '#e8c170', door: '#4cc38a', window: '#5ab4e8', secret: '#b48cff' };
const MAX_MURI = 1500;
const fmtM = v => v.toLocaleString('it-IT', { maximumFractionDigits: 1 });

/* ---------- dati ---------- */
let pubWalls = [], secrets = {};       // muri come stanno nel database, porte segrete (solo Master)
export function setWallsData(list) { pubWalls = list; merge(); }
export function setSecretsData(map) { secrets = map; merge(); }
function merge() {
  // il Master vede le porte segrete per quello che sono
  S.walls = pubWalls.map(w => secrets[w.id] ? Object.assign({}, w, { t: 'secret', locked: !!secrets[w.id].locked }) : w);
  renderWalls();
  emit('muri');
}
const wallRef = id => doc(db, ...sp('walls', id));
const secretRef = id => doc(db, ...sp('secretWalls', id));
// come appare un muro nel database (quindi ai giocatori): una porta segreta chiusa è un muro, aperta è una porta
function publicForm(w) {
  const base = { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 };
  if (w.st) base.st = w.st;                 // stile (pietra, mattoni… legno, ferro…)
  if (w.t === 'secret') return Object.assign(base, { t: w.open ? 'door' : 'wall', open: !!w.open, locked: false });
  return Object.assign(base, { t: w.t, open: !!w.open, locked: !!w.locked });
}
// rec: etichetta per l'annulla (aprire e chiudere le porte durante il gioco non si registra)
async function saveWall(w, wasSecret, rec) {
  try {
    await undoable(rec || '', rec ? [wallRef(w.id), secretRef(w.id)] : [], () => {
      const b = writeBatch(db);
      b.set(wallRef(w.id), publicForm(w));
      if (w.t === 'secret') b.set(secretRef(w.id), { locked: !!w.locked });
      else if (wasSecret) b.delete(secretRef(w.id));
      return b.commit();
    });
  } catch (er) { toast(errMsg(er), true); }
}
async function addWalls(list) {
  if (S.walls.length + list.length > MAX_MURI) return toast('Troppi muri su questa mappa (massimo ' + MAX_MURI + ')', true);
  try {
    const ids = list.map(() => doc(collection(db, ...sp('walls'))).id);
    await undoable(list.length > 1 ? 'Traccia ' + list.length + ' muri' : 'Traccia muro', ids.flatMap(id => [wallRef(id), secretRef(id)]), () => {
      const b = writeBatch(db);
      list.forEach((w, i) => {
        b.set(wallRef(ids[i]), publicForm(Object.assign({ open: false, locked: false }, w)));
        if (w.t === 'secret') b.set(secretRef(ids[i]), { locked: false });
      });
      return b.commit();
    });
  } catch (er) { toast(errMsg(er), true); }
}
async function delWall(w) {
  try {
    await undoable('Elimina muro', [wallRef(w.id), secretRef(w.id)], () => { const b = writeBatch(db); b.delete(wallRef(w.id)); if (w.t === 'secret') b.delete(secretRef(w.id)); return b.commit(); });
  } catch (er) { toast(errMsg(er), true); }
}
export function toggleDoor(w) {
  if (!isGm()) return toast('Solo il Master può aprire e chiudere le porte: chiedi a lui (magari con una prova)', true);
  if (w.t !== 'door' && w.t !== 'secret') return;
  saveWall(Object.assign({}, w, { open: !w.open }), w.t === 'secret');
}

/* ---------- disegno ---------- */
let lastKey = '';
function renderWalls() {
  const sv = $('wallsLayer'), g = grid(), editing = S.tool === 'wall' || S.tool === 'walledit';
  const key = JSON.stringify([S.walls, g.size, isGm(), editing, S.fog]);
  if (key === lastKey) return;
  lastKey = key;
  sv.querySelectorAll('.wl').forEach(e => e.remove());
  const w0 = Math.max(3, g.size * .08);
  S.walls.forEach(w => {
    if (!isGm() && (w.t !== 'door' || !segVisible(w))) return;   // ai giocatori solo i pulsanti delle porte, e non nella nebbia
    const grp = svgEl(sv, 'g', { class: 'wl', 'data-id': w.id });
    if (isGm()) {
      // muri: colore dello stile; muretti e staccionate più sottili e tratteggiati (non bloccano), inferriata a puntini
      const low = w.t === 'wall' && BASSI.has(w.st), col = w.t === 'wall' ? COLORE_STILE[stileMuro(w)] : (WALL_COLORS[w.t] || '#ccc'), ww = low ? w0 * .6 : w0;
      svgEl(grp, 'line', { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, stroke: '#000', 'stroke-opacity': .6, 'stroke-width': ww + 3, 'stroke-linecap': 'round' });
      svgEl(grp, 'line', { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, stroke: col, 'stroke-width': ww, 'stroke-linecap': 'round',
        'stroke-dasharray': w.t === 'secret' ? (w0 * 2) + ' ' + w0 : w.t === 'window' ? (w0 * .8) + ' ' + (w0 * .8) : low ? (w0 * 1.6) + ' ' + w0 : w.st === 'grata' ? '0 ' + (w0 * 1.4) : 'none', opacity: w.open ? .45 : 1 });
    }
    if (w.t === 'door' || w.t === 'secret') {          // pulsante della porta: apri / chiudi con un clic
      const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, r = Math.max(8, g.size * .2);
      // Master: le porte nella nebbia si vedono appena (i giocatori non le vedono proprio)
      const b = svgEl(grp, 'g', { class: 'doorbtn' + (isGm() && !segVisible(w) ? ' inFog' : ''), 'data-id': w.id });
      svgEl(b, 'circle', { cx: mx, cy: my, r, fill: w.open ? '#244d2b' : (w.locked ? '#5b2420' : '#3a2a16'), stroke: '#fff', 'stroke-width': 1.5 });
      svgIcon(b, !w.open && w.locked ? 'lucchetto' : 'porta', mx, my, r * 1.25);
      b.appendChild(document.createElementNS(SVGNS, 'title')).textContent = (w.open ? 'Porta aperta' : w.locked ? 'Porta chiusa a chiave' : 'Porta chiusa') +
        (w.t === 'secret' ? ' (segreta)' : '') + (isGm() ? ' – clic per ' + (w.open ? 'chiudere' : 'aprire') : ' – solo il Master può aprirla');
      if (!isGm()) b.style.cursor = 'help';
      b.addEventListener('pointerdown', ev => {
        if (S.tool !== 'move') return;
        ev.stopPropagation(); ev.preventDefault();
        toggleDoor(S.walls.find(x => x.id === w.id) || w);
      });
    }
  });
  const tmp = sv.querySelector('[data-k="wtmp"]'); if (tmp) sv.appendChild(tmp);
  if (hooks.darkDoors) hooks.darkDoors();
}

/* ---------- tracciamento a catena ---------- */
// clic su un angolo della griglia, clic sul successivo… doppio clic, stesso punto due volte, Esc o tasto destro per finire
let chain = null;
function snapCorner(p) {
  const g = grid();
  return { x: g.ox + Math.round((p.x - g.ox) / g.size) * g.size, y: g.oy + Math.round((p.y - g.oy) / g.size) * g.size };
}
const wallType = () => S.toolOpt.wt || 'wall';
// stile scelto nel menu (prima di disegnare): uno per i muri (anche finestre e porte segrete) e uno per le porte
const STILE_KEY = 'tv_stilemuri';
let stile = { m: 'pietra', p: 'legno' };
try { Object.assign(stile, JSON.parse(localStorage.getItem(STILE_KEY) || '{}')); } catch (e) { /* niente */ }
const opts = (list, cur) => list.map(([k, n]) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + n + '</option>').join('');
// menu compatto: tipo in una tendina (sceglierlo attiva lo strumento), lo stile accanto per muri, porte e porte segrete
const saveStile = () => { try { localStorage.setItem(STILE_KEY, JSON.stringify(stile)); } catch (er) { /* niente */ } };
function stileUI() {
  const t = $('wallType').value, porta = t === 'door';
  $('wallStRow').hidden = t === 'window';               // la finestra prende lo stile del muro accanto
  $('wallSt').innerHTML = porta ? opts(STILI_PORTA, stile.p) : opts(STILI_MURO, stile.m);
  $('wallUse').classList.toggle('on', S.tool === 'wall');
}
function useType() { const o = $('wallType').selectedOptions[0]; setTool('wall', o); stileUI(); }
$('wallType').value = stile.t || 'wall';
$('wallType').onchange = () => { stile.t = $('wallType').value; saveStile(); useType(); };
$('wallUse').onclick = e => { e.stopPropagation(); useType(); closeMenu(); };
// aprendo la sezione Muri e porte si traccia subito il tipo scelto (e il tasto destro elimina), senza premere «Usa»
document.querySelector('.mgrp[data-g=walls] .mhead').addEventListener('click', () => setTimeout(() => {
  if ($('wallType').closest('.mgrp').classList.contains('open') && S.tool !== 'wall' && S.tool !== 'walledit') useType();
}));
$('wallSt').onchange = e => {
  const v = e.target.value, porta = $('wallType').value === 'door';
  stile[porta ? 'p' : 'm'] = v;
  // muri di carne o membrana: anche le porte che si disegnano dopo sono di quello stile (e tornando a un muro normale, legno)
  if (!porta && STILI_PORTA.some(([k]) => k === v) && ORGANICI_MURO.has(v)) stile.p = v;
  else if (!porta && ORGANICI_MURO.has(stile.p)) stile.p = 'legno';
  saveStile();
};
on('strumento', () => { if (S.tool === 'wall' && S.toolOpt.wt && $('wallType').value !== S.toolOpt.wt) $('wallType').value = S.toolOpt.wt; stileUI(); });
stileUI();
// la finestra non ha uno stile suo: prende quello del muro accanto (in 3D)
const stileDi = t => (t === 'door' ? stile.p : t === 'window' ? undefined : stile.m);
// tasto destro: mentre si traccia finisce la catena; altrimenti, sopra un muro, lo elimina (Ctrl+Z per riaverlo)
function wallDown(e) {
  if (e.button === 2) {
    if (chain) return finishChain();
    const w = wallAt(e); if (!w) return;
    hoverWall(null); delWall(w); toast('🗑 Eliminato: ' + WALL_NAMES[w.t].toLowerCase() + ' · Ctrl+Z per annullare');
    return;
  }
  if (e.button !== 0) return;
  const p = snapCorner(toWorld(e));
  if (!chain) chain = { pts: [[p.x, p.y]], cur: [p.x, p.y], t: wallType(), st: stileDi(wallType()) };
  else {
    const last = chain.pts[chain.pts.length - 1];
    if (last[0] === p.x && last[1] === p.y) return finishChain();
    chain.pts.push([p.x, p.y]);
  }
  drawChain();
}
// con lo strumento muro, il muro sotto il puntatore si accende di rosso: tasto destro per eliminarlo
let hovered = '';
function hoverWall(w) {
  const id = w ? w.id : '';
  if (id === hovered) return;
  const sv = $('wallsLayer'), old = hovered && sv.querySelector('.wl[data-id="' + hovered + '"]'); if (old) old.classList.remove('wHover');
  hovered = id;
  const el = id && sv.querySelector('.wl[data-id="' + id + '"]'); if (el) el.classList.add('wHover');
  $('viewport').title = id ? 'Tasto destro: elimina' : '';
}
function wallMove(e) {
  if (!chain) { hoverWall(wallAt(e)); return; }
  hoverWall(null);
  const p = snapCorner(toWorld(e));
  chain.cur = [p.x, p.y];
  drawChain();
}
function drawChain() {
  const sv = $('wallsLayer'), g = grid();
  let grp = sv.querySelector('[data-k="wtmp"]');
  if (!grp) grp = svgEl(sv, 'g', { 'data-k': 'wtmp' });
  grp.innerHTML = '';
  if (!chain) return;
  const pts = chain.pts.concat([chain.cur]), col = chain.t === 'wall' ? COLORE_STILE[chain.st] || WALL_COLORS.wall : WALL_COLORS[chain.t], w0 = Math.max(3, g.size * .08);
  svgEl(grp, 'polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: col, 'stroke-width': w0, 'stroke-dasharray': '6 4', 'stroke-linecap': 'round' });
  pts.forEach(p => svgEl(grp, 'circle', { cx: p[0], cy: p[1], r: w0 * 1.3, fill: col, stroke: '#000' }));
  const a = chain.pts[chain.pts.length - 1], b = chain.cur;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / g.size * 1.5;
  if (len > 0) {
    const fs = Math.max(12, g.size * .28);
    svgEl(grp, 'text', { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 - fs * .6, 'text-anchor': 'middle', fill: '#fff', stroke: '#000', 'stroke-width': 3, 'paint-order': 'stroke', 'font-size': fs, 'font-weight': 700 })
      .textContent = WALL_NAMES[chain.t] + ' · ' + (NOMI_STILE[chain.st] || '') + ' ' + fmtM(Math.round(len * 10) / 10) + ' m';
  }
}
function finishChain() {
  const c = chain; chain = null;
  const tmp = $('wallsLayer').querySelector('[data-k="wtmp"]'); if (tmp) tmp.remove();
  if (!c || c.pts.length < 2) return;
  const list = [];
  for (let i = 1; i < c.pts.length; i++) list.push({ x1: c.pts[i - 1][0], y1: c.pts[i - 1][1], x2: c.pts[i][0], y2: c.pts[i][1], t: c.t, st: c.st });
  addWalls(list);
}

/* ---------- modifica: clic vicino a un muro ---------- */
function distSeg(px, py, w) {
  const dx = w.x2 - w.x1, dy = w.y2 - w.y1, L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - w.x1) * dx + (py - w.y1) * dy) / L2));
  return Math.hypot(px - (w.x1 + t * dx), py - (w.y1 + t * dy));
}
// muro sotto il puntatore (entro 12 pixel dello schermo)
function wallAt(e) {
  const p = toWorld(e);
  let best = null, bd = 12 / S.cam.z;
  S.walls.forEach(w => { const d = distSeg(p.x, p.y, w); if (d < bd) { bd = d; best = w; } });
  return best;
}
function editDown(e) {
  if (e.button !== 0) return;
  const best = wallAt(e);
  if (!best) return hidePop();
  showPop(best, e.clientX, e.clientY);
}
// anche lo strumento Seleziona apre la finestrella dei muri (clic su un muro)
hooks.wallAt = wallAt;
hooks.wallPop = (w, x, y) => (w ? showPop(w, x, y) : hidePop());
function showPop(w, x, y) {
  const pop = $('wallPop');
  const porta = w.t === 'door';
  pop.innerHTML = '<div class="row"><b>' + WALL_NAMES[w.t] + '</b></div>' +
    '<div class="row"><select id="wpT">' + Object.keys(WALL_NAMES).map(k => '<option value="' + k + '"' + (k === w.t ? ' selected' : '') + '>' + WALL_NAMES[k] + '</option>').join('') + '</select></div>' +
    (w.t === 'window' ? '' : '<div class="row"><select id="wpS" title="Stile">' + opts(porta ? STILI_PORTA : STILI_MURO, porta ? stilePorta(w) : stileMuro(w)) + '</select></div>') +
    (w.t === 'door' || w.t === 'secret' ? '<div class="row"><label style="min-width:0"><input type="checkbox" id="wpO"' + (w.open ? ' checked' : '') + '> Aperta</label>' +
      '<label style="min-width:0;margin-left:8px"><input type="checkbox" id="wpL"' + (w.locked ? ' checked' : '') + '> Chiusa a chiave</label></div>' : '') +
    '<div class="row"><button class="btn danger" id="wpDel" style="flex:1">Elimina</button><button class="btn" id="wpX">Chiudi</button></div>';
  pop.style.left = Math.min(x + 10, window.innerWidth - 220) + 'px'; pop.style.top = Math.min(y + 10, window.innerHeight - 160) + 'px';
  pop.hidden = false;
  const cur = () => S.walls.find(o => o.id === w.id) || w;
  // cambiando tipo lo stile passa a quello scelto nel menu per quel tipo (una porta di «mattoni» non esiste)
  $('wpT').onchange = ev => { const c = cur(), t = ev.target.value; saveWall(Object.assign({}, c, { t, open: false, st: (t === 'door') === (c.t === 'door') ? c.st : stileDi(t) }), c.t === 'secret', 'Cambia muro'); hidePop(); };
  if ($('wpS')) $('wpS').onchange = ev => { const c = cur(); saveWall(Object.assign({}, c, { st: ev.target.value }), c.t === 'secret', 'Cambia stile'); hidePop(); };
  if ($('wpO')) $('wpO').onchange = ev => { const c = cur(); saveWall(Object.assign({}, c, { open: ev.target.checked }), c.t === 'secret', 'Apri/chiudi porta'); };
  if ($('wpL')) $('wpL').onchange = ev => { const c = cur(); saveWall(Object.assign({}, c, { locked: ev.target.checked }), c.t === 'secret', 'Chiudi a chiave'); };
  $('wpDel').onclick = () => { delWall(cur()); hidePop(); };
  $('wpX').onclick = hidePop;
}
const hidePop = () => { $('wallPop').hidden = true; };

$('wallsClear').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  closeMenu();
  try {
    const list = S.walls.slice();
    await undoable('Cancella tutti i muri', list.length <= 200 ? list.flatMap(w => [wallRef(w.id), secretRef(w.id)]) : [], async () => {
      for (let i = 0; i < list.length; i += 200) {      // al massimo 500 scritture per gruppo: muro + eventuale segreto
        const b = writeBatch(db);
        list.slice(i, i + 200).forEach(w => { b.delete(wallRef(w.id)); if (w.t === 'secret') b.delete(secretRef(w.id)); });
        await b.commit();
      }
    });
    toast('Muri cancellati');
  } catch (er) { toast(errMsg(er), true); }
};

tools.wall = { down: wallDown, move: wallMove };
tools.walledit = { down: editDown };
$('viewport').addEventListener('dblclick', () => { if (S.tool === 'wall') finishChain(); });
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (chain) return finishChain();
  if (!$('wallPop').hidden) return hidePop();
  if (S.tool === 'wall' || S.tool === 'walledit') setTool('move');
});
on('strumento', () => { hoverWall(null); if (chain) finishChain(); if (S.tool !== 'walledit' && S.tool !== 'select') hidePop(); renderWalls(); });
on('mappa', () => { lastKey = ''; renderWalls(); });
on('nebbia', renderWalls);
