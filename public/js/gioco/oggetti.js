// Oggetti di scena (colonne, tavoli, forzieri…): il Master li piazza, sposta, ruota e ridimensiona nella vista 2D.
// Tutti li vedono dall'alto; per i giocatori le caselle occupate da un oggetto sono ostacoli.
// La stessa forma e la stessa rotazione verranno usate dalla vista 3D.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, updateDoc, deleteDoc, writeBatch, deleteField } from '../firebase.js';
import { gradoOggetto, GRADI } from './copertura.js';
import { $, vp, S, sp, isGm, grid, on, emit, toast, errMsg, confirmInline, svgEl, SVGNS, hooks } from './stato.js';
import { setTool } from './menu.js';
import { pointVisible, cellsOf } from './nebbia.js';
import { undoable } from './annulla.js';
import { MODELLI, SOSTITUTI } from './catalogo3d.js';

// Oggetti fatti a mano (forme di three.js, vedi modelli3d.js) e modelli 3D dei pacchetti Quaternius (catalogo3d.js).
// PROP_FOOT: ingombro visto dall'alto in metri [x, z], forma ('c' = rotonda), lato frontale, non blocca il passaggio
const FATTI = {
  colonna: [[.95, .95, 'r', 0, 0], '', 'Colonna'], altare: [[1.8, 1.0, 'r', 1, 0], '', 'Altare'], statua: [[1.05, 1.05, 'r', 1, 0], '', 'Statua'],
  braciere: [[.75, .75, 'c', 0, 0], '', 'Braciere'], sarcofago: [[1.05, 2.2, 'r', 1, 0], '', 'Sarcofago'], ceppo: [[.8, .8, 'c', 0, 0], '', 'Ceppo'],
};
const MOD = Object.fromEntries(MODELLI.map(m => [m.id, m]));
export const PROP_FOOT = Object.assign(Object.fromEntries(Object.entries(FATTI).map(([k, v]) => [k, v[0]])),
  Object.fromEntries(MODELLI.map(m => [m.id, [m.foot[0], m.foot[1], m.tonda ? 'c' : 'r', m.fronte, m.pass]])));
export const PROP_INFO = Object.assign(Object.fromEntries(Object.entries(FATTI).map(([k, v]) => [k, [v[1], v[2]]])),
  Object.fromEntries(MODELLI.map(m => [m.id, ['', m.nome]])));
const icon = k => 'modelli/icone/' + k + '.webp';            // vista dall'alto del modello (per la mappa 2D)
const icon34 = k => 'modelli/icone34/' + k + '.webp';        // vista di tre quarti (pannello degli oggetti; icone34.py)
// categorie del pannello degli oggetti
export const PROP_CATS = [
  ['piante', 'piante', 'Piante e alberi'], ['pietre', 'pietre', 'Pietre e rocce'], ['mobili', 'mobili', 'Mobili'], ['contenitori', 'contenitori', 'Contenitori'],
  ['statue', 'statue', 'Statue e monumenti'], ['luci', 'luci', 'Luci'], ['esterni', 'esterni', 'Esterni e mercato'], ['armi', 'armi', 'Armi e attrezzi'],
  ['libri', 'libri', 'Libri e carte'], ['oggetti', 'tesori', 'Tesori e oggetti'], ['rovine', 'rovine', 'Rovine e costruzioni'], ['orrori', 'orrori', 'Carne e orrori'],
].map(([id, icn, nome]) => [id, ic(icn), nome, MODELLI.filter(m => m.cat === id).map(m => m.id)]);   // c[1]: icona (icone.js)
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
    // una casella è occupata solo se l'oggetto ne copre il centro: nelle caselle coperte solo in parte
    // (libreria, credenza, letto contro il muro…) la pedina ci può stare
  }
  return out;
}
// una pedina di lato sz messa in x,y finirebbe su un oggetto?
export function onProp(x, y, sz) {
  const busy = propCells();
  return cellsOf(x, y, sz).some(k => busy.has(k));
}
// pallino di rotazione: davanti all'oggetto (lato frontale)
let selId = null, lastKey = '';
let kind = null, rotP = 0, sP = 1;       // oggetto scelto nel pannello (nessuno = non si piazza niente), rotazione e grandezza
const editing = () => S.tool === 'props' && isGm() && !!S.mode3d;   // solo in 3D
const ICON_PAD = .08;                         // margine per lato delle icone (contorno già disegnato dentro, vedi icone.py)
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
    const pw = vw * (1 + 2 * ICON_PAD), pd = vd * (1 + 2 * ICON_PAD);
    const im = svgEl(grp, 'image', { x: -pw / 2, y: -pd / 2, width: pw, height: pd, preserveAspectRatio: 'none', class: 'pimg' });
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
  // si rifanno solo gli oggetti cambiati: gli altri restano (rifare tutte le immagini costava molto, per esempio a ogni
  // passo di un giocatore con la nebbia Esplorazione o spostando un solo oggetto)
  const keep = new Map(), next = [];
  list.forEach(o => {
    const msel = !!(hooks.isMsel && hooks.isMsel('prop', o.id));
    const sig = [o.k, o.x, o.y, o.rot || 0, o.s || 1, g.size, msel].join('|');
    let el = propEls.get(o.id);
    if (!el || el.sig !== sig) {
      if (el) el.nodes.forEach(n => n.remove());
      const grp = propShape(sv, o.k, o.x, o.y, o.rot || 0, o.s || 1, false), nodes = [grp];
      grp.setAttribute('class', 'pl'); grp.dataset.id = o.id;
      grp.appendChild(document.createElementNS(SVGNS, 'title')).textContent = (PROP_INFO[o.k] || ['', o.k])[1];
      if (msel) {           // nella selezione multipla (strumento Seleziona)
        const [W, D] = propSize(o.k, o.s), pad = g.size * .1;
        const m = svgEl(sv, 'g', { class: 'pl', transform: 'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ')' });
        svgEl(m, 'rect', { x: -W / 2 - pad, y: -D / 2 - pad, width: W + pad * 2, height: D + pad * 2, rx: pad, fill: 'rgba(255,210,122,.12)', stroke: '#ffd27a', 'stroke-width': 3 });
        nodes.push(m);
      }
      el = { sig, nodes };
    }
    keep.set(o.id, el); next.push(...el.nodes);
  });
  propEls.forEach((el, id) => { if (!keep.has(id)) el.nodes.forEach(n => n.remove()); });
  propEls = keep;
  // stesso ordine dell'elenco (chi sta sopra a chi); appendChild sposta i nodi senza ricaricare le immagini
  const cur = [...sv.querySelectorAll(':scope > .pl')];
  if (cur.length !== next.length || cur.some((n, i) => n !== next[i])) next.forEach(n => sv.appendChild(n));
  placeSel();
}
let propEls = new Map();      // id → { sig, nodes } degli oggetti disegnati in 2D
/* ---------- pannello e barra dell'oggetto selezionato ---------- */
let cat = (() => { try { return localStorage.getItem('tv_propcat') || ''; } catch { return ''; } })();
if (!PROP_CATS.some(c => c[0] === cat)) cat = (PROP_CATS.find(c => c[3].includes(kind)) || PROP_CATS[0])[0];
$('propCats').innerHTML = PROP_CATS.map(c => '<button data-c="' + c[0] + '" title="' + c[2] + '">' + c[1] + '</button>').join('');
function palUI() {
  const c = PROP_CATS.find(x => x[0] === cat);
  $('propCats').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === cat));
  $('propCatName').textContent = c[2];
  $('propPal').innerHTML = c[3].map(k => '<button data-k="' + k + '" title="' + PROP_INFO[k][1] + '"' + (k === kind ? ' class="on"' : '') + '>' + '<img src="' + icon34(k) + '" alt="" loading="lazy">' + '<span>' + PROP_INFO[k][1] + '</span></button>').join('');
  $('propRotLbl').textContent = rotP + '°' + (kind && sP !== 1 ? ' · ×' + sP : '');
}
$('propCats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  cat = b.dataset.c; try { localStorage.setItem('tv_propcat', cat); } catch { /* niente */ }
  palUI();
};
// clic su un oggetto del pannello: lo sceglie; di nuovo sullo stesso: lo toglie (e si torna a spostare quelli sulla mappa)
$('propPal').onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = kind === b.dataset.k ? null : b.dataset.k; sP = 1; rotP = 0; select(null); palUI(); };   // oggetto nuovo: rotazione da capo
export function dropKind() { if (!kind) return false; kind = null; sP = 1; rotP = 0; palUI(); return true; }
// duplica: l'oggetto selezionato passa «in mano» (stessa rotazione e grandezza), ogni clic ne piazza una copia
function duplicate(id) {
  const o = propsEff().find(x => x.id === id); if (!o) return;
  kind = o.k; rotP = o.rot || 0; sP = o.s || 1;
  const c = PROP_CATS.find(x => x[3].includes(o.k)); if (c) cat = c[0];
  select(null); palUI(); toast('Copia di ' + pname(o) + ': clic per piazzarla (tasto destro per smettere)');
}
function rotatePlacement(d) { rotP = ((rotP + d) % 360 + 360) % 360; palUI(); }
$('ppRotL').onclick = () => rotatePlacement(-45);
$('ppClose').onclick = () => setTool('move');       // chiude il pannello (sul telefono non c'è Esc)
$('ppRotR').onclick = () => rotatePlacement(45);
palUI();

function select(id) { selId = id; renderProps(); }
function placeSel() {
  const bar = $('propSel');
  const o = selId && editing() ? propsEff().find(x => x.id === selId) : null;
  if (!o || !hooks.project3d) { bar.hidden = true; return; }
  const r = vp.getBoundingClientRect(), q = hooks.project3d(o);      // sopra l'oggetto, dove lo vede la telecamera
  if (!q) { bar.hidden = true; return; }
  const info = PROP_INFO[o.k] || ['', o.k];
  $('psName').textContent = (info[0] ? info[0] + ' ' : '') + info[1] + ' · ' + (o.rot || 0) + '°' + ((o.s || 1) !== 1 ? ' · ×' + o.s : '');
  const scelta = Number.isInteger(o.cop), cop = scelta ? o.cop : gradoOggetto(o.k, o.s || 1);
  $('psCop').textContent = '🛡 ' + ['—', '½', '¾', 'tot.'][cop] + (scelta ? '' : '*');
  $('psCop').title = 'Copertura che dà: ' + GRADI[cop].toLowerCase() + (scelta ? ' (scelta dal Master)' : ' (automatica, dall\'altezza: *)') + '. Clic: cambia';
  bar.hidden = false;
  const w = bar.offsetWidth;
  bar.style.left = Math.max(6 + w / 2, Math.min(q.x, window.innerWidth - 6 - w / 2)) + 'px';
  bar.style.top = Math.max(r.top + 50, Math.min(q.y - 12, window.innerHeight - 10)) + 'px';
}

/* ---------- salvataggio ---------- */
async function update(id, f) {
  local[id] = Object.assign({}, local[id], f); renderProps();           // subito a schermo
  if (hooks.propLocal) hooks.propLocal(id, local[id]);                  // e in 3D, senza aspettare il salvataggio
  const o = S.props.find(x => x.id === id), lab = f.rot !== undefined ? 'Ruota ' : f.s !== undefined ? 'Ridimensiona ' : 'Sposta ';
  try { await undoable(lab + pname(o), [propRef(id)], () => updateDoc(propRef(id), f)); } catch (er) { toast(errMsg(er), true); }
  delete local[id]; renderProps();
}
function rotate(id, d) {
  const o = propsEff().find(x => x.id === id); if (!o) return;
  const rot = (((o.rot || 0) + d) % 360 + 360) % 360;
  // se era agganciato si riaggancia con la nuova rotazione; se era stato messo a mano libera (Ctrl) resta dov'è
  const [ax, ay] = snapProp(o.k, o.rot || 0, o.s, o.x, o.y), snapped = ax === o.x && ay === o.y;
  const [x, y] = snapped ? snapProp(o.k, rot, o.s, o.x, o.y) : [o.x, o.y];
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
$('psC').onclick = () => duplicate(selId);
// copertura che dà l'oggetto (strumento Copertura): automatica → nessuna → mezza → tre quarti → totale → automatica
$('psCop').onclick = () => {
  const o = selId && propsEff().find(x => x.id === selId); if (!o) return;
  const nx = !Number.isInteger(o.cop) ? 0 : o.cop >= 3 ? undefined : o.cop + 1;
  update(o.id, { cop: nx === undefined ? deleteField() : nx });
};

window.addEventListener('keydown', e => {
  if (!editing() || e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'r' || e.key === 'R') { const d = e.shiftKey ? -45 : 45; selId ? rotate(selId, d) : rotatePlacement(d); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); remove(selId); }
  else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D') && selId) { e.preventDefault(); duplicate(selId); }
  else if (e.key === 'Escape') { if (selId) select(null); else setTool('move'); }
});
$('propsClear').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  select(null);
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
  // solo gli oggetti senza «v» (messi prima dei modelli): quelli nuovi hanno v = 2 e restano dove li metti, anche a mano libera
  const upd = (S.rawProps || []).filter(o => !o.v && (SOSTITUTI[o.k] || OLD.includes(o.k))).map(o => {
    const k = SOSTITUTI[o.k] || o.k, [x, y] = snapProp(k, o.rot || 0, o.s || 1, o.x, o.y);
    return !migrating.has(o.id) && [o.id, { k, x, y, v: 2 }];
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
  editing, kind: () => kind, rot: () => rotP, scale: () => sP, duplicate, sel: () => selId, info: k => PROP_INFO[k], foot: k => PROP_FOOT[k], model: k => MOD[k],
  select, snap: snapProp, rotatePlacement, dropKind, setKind(k) { kind = k || null; palUI(); }, eff: () => propsEff(), placeSel,
  rotate: (id, d) => rotate(id, d),
  // piazza l'oggetto scelto in x, y (mappa); free = senza aggancio (Ctrl)
  place(x, y, rot = rotP) {
    if (!kind) return null;
    if (S.props.length >= MAX_OGGETTI) { toast('Troppi oggetti su questa mappa (massimo ' + MAX_OGGETTI + ')', true); return null; }
    const ref = doc(collection(db, ...sp('props'))), k = kind;
    undoable('Aggiungi ' + pname({ k }), [ref], () => setDoc(ref, { k, x: Math.round(x), y: Math.round(y), rot: Math.round(rot), s: sP, v: 2 })).catch(er => toast(errMsg(er), true));
    return ref.id;
  },
  move(id, x, y, rot) { const f = { x: Math.round(x), y: Math.round(y) }; if (rot !== undefined) f.rot = rot; update(id, f); },
};
// gli oggetti si mettono e si modificano solo in 3D (🏗️ Costruisci, costruisci3d.js): in 2D si vedono soltanto
on('strumento', () => {
  if (editing() && $('propPanel').hidden) { kind = null; palUI(); }      // si apre senza oggetto scelto
  $('propPanel').hidden = !editing();
  if (!editing()) selId = null;
  renderProps();
});
on('camera', placeSel);
on('mappa', () => { lastKey = ''; renderProps(); });
on('nebbia', renderProps);
