// Selezione multipla, copia e incolla (solo Master).
// Strumento «⬚ Seleziona»: trascinando sullo sfondo si disegna un rettangolo e si scelgono le pedine (gli oggetti di scena si modificano solo in 3D)
// che tocca; Maiusc+clic (col dito: un tocco) aggiunge o toglie un elemento; trascinando un elemento scelto si
// sposta tutta la selezione. La barra in fondo alla mappa dice quanti sono e ha Copia, Duplica, Mostra/Nascondi,
// Elimina. Tasto destro su una pedina scelta: Duplica / Elimina valgono per tutte, «Raggruppa» le mette in un gruppo.
// Alt tenuto premuto (strumento Sposta): diventa «Seleziona» finché non lo lasci; clic con Alt = aggiungi/togli.
// Tasti: Canc elimina, Ctrl+C copia, Ctrl+V incolla dove c'è il mouse, Ctrl+D duplica, Esc deseleziona.
// Senza selezione, Ctrl+C / Ctrl+D / Canc valgono per la pedina scelta (strumento Sposta).
// Le copie dei mostri prendono il numero dopo («Goblin 3»), PF pieni, senza condizioni né gruppo.
// Tutto passa dall'annulla (annulla.js): spostare, incollare, eliminare sono una sola azione ciascuno.
import { db, doc, collection, writeBatch } from '../firebase.js';
import { $, vp, S, sp, tid, isGm, grid, on, tools, hooks, toast, errMsg, typing, select } from './stato.js';
import { toWorld } from './camera.js';
import { setTool } from './menu.js';
import { propSize, propRef, refreshProps } from './oggetti.js';
import { createTokens, deleteTokens, retireTokens, tokRefs, moveTokensBy, tokPosRef, change, renderTokens, groupTokens, ungroupToken, dissolveGroup } from './pedine.js';
import { undoable } from './annulla.js';

const sel = { tok: new Set(), prop: new Set() };
let op = null, clip = null, lastW = null;
const count = () => sel.tok.size + sel.prop.size;
hooks.isMsel = (k, id) => sel[k].has(id);
hooks.selToks = () => [...sel.tok];
hooks.selCount = () => count();
hooks.mselKey = () => [...sel.tok].join(',') + '|' + [...sel.prop].join(',');
const layer = (() => { const d = document.createElement('div'); d.id = 'selLayer'; $('world').appendChild(d); return d; })();

function refresh() {
  // via ciò che non c'è più (eliminato, altra scena)
  sel.tok.forEach(id => { if (!S.tokens.some(t => t.id === id)) sel.tok.delete(id); });
  sel.prop.forEach(id => { if (!S.props.some(o => o.id === id)) sel.prop.delete(id); });
  renderTokens(); refreshProps(); bar();
}
export function clearSel() { if (!count()) return; sel.tok.clear(); sel.prop.clear(); refresh(); }

/* ---------- barra della selezione ---------- */
function bar() {
  const b = $('selBar'), n = count();
  b.hidden = !n || !isGm() || S.mode3d;
  if (b.hidden) return;
  const tk = sel.tok.size, pr = sel.prop.size, toks = [...sel.tok].map(id => S.tokens.find(t => t.id === id)).filter(Boolean);
  const allHidden = toks.length && toks.every(t => t.hidden);
  b.innerHTML = '<span class="sbN">' + [tk ? tk + (tk === 1 ? ' pedina' : ' pedine') : '', pr ? pr + (pr === 1 ? ' oggetto' : ' oggetti') : ''].filter(Boolean).join(' · ') + '</span>' +
    '<button class="btn small" data-a="copy" title="Copia (Ctrl+C)">📋 Copia</button>' +
    '<button class="btn small" data-a="dup" title="Duplica (Ctrl+D)">⧉ Duplica</button>' +
    (tk ? '<button class="btn small" data-a="vis" title="Mostra o nascondi ai giocatori">' + (allHidden ? '👁 Mostra' : '🙈 Nascondi') + '</button>' : '') +
    (tk ? '<button class="btn small" data-a="ret" title="Tornano tra le pedine pronte (Canc)">⤓ Togli dal campo</button>' : '') +
    '<button class="btn small danger" data-a="del" title="Cancella del tutto">🗑 Elimina</button>' +
    '<button class="cbIcon" data-a="none" title="Deseleziona (Esc)">✕</button>';
  b.querySelector('[data-a=copy]').onclick = () => copy();
  b.querySelector('[data-a=dup]').onclick = () => duplicate();
  const v = b.querySelector('[data-a=vis]'); if (v) v.onclick = () => toks.forEach(t => change(t.id, { hidden: !allHidden }));
  b.querySelector('[data-a=del]').onclick = () => removeSel();
  const rb = b.querySelector('[data-a=ret]'); if (rb) rb.onclick = () => retireSel();
  b.querySelector('[data-a=none]').onclick = clearSel;
}

/* ---------- strumento «Seleziona» ---------- */
const selEls = () => [...sel.tok].map(id => { const el = $('tokens').querySelector('[data-id="' + id + '"]'); return el && [el, parseFloat(el.style.left), parseFloat(el.style.top)]; }).filter(Boolean);
const tokAt = e => { const el = e.target.closest && e.target.closest('.token'); return el ? el.dataset.id : null; };
function down(e) {
  if (!isGm() || e.button === 2 || (e.target.closest && e.target.closest('#selBar'))) return;
  const w = toWorld(e), tid = tokAt(e), pr = null;      // gli oggetti di scena si modificano solo in 3D
  const hit = tid ? ['tok', tid] : pr ? ['prop', pr.id] : null;
  const add = e.shiftKey || e.altKey || e.pointerType === 'touch';   // Alt tenuto premuto: clic una per una
  if (hit) {
    const has = sel[hit[0]].has(hit[1]);
    if (add && has && e.pointerType !== 'touch') { sel[hit[0]].delete(hit[1]); refresh(); return; }
    if (!has) { if (!add) { sel.tok.clear(); sel.prop.clear(); } sel[hit[0]].add(hit[1]); refresh(); }
    op = { mode: 'drag', sx: w.x, sy: w.y, hit, toggle: e.pointerType === 'touch' && has, moved: false, els: selEls() };
  } else {
    if (!add) { sel.tok.clear(); sel.prop.clear(); refresh(); }
    // su un muro: se è un clic (senza trascinare) si apre la sua finestrella, come con «Modifica muri»
    op = { mode: 'rect', sx: w.x, sy: w.y, x: w.x, y: w.y, wall: hooks.wallAt ? hooks.wallAt(e) : null, cx: e.clientX, cy: e.clientY };
  }
  vp.setPointerCapture(e.pointerId);
}
function move(e) {
  lastW = toWorld(e);
  if (!op) return;
  const w = lastW, g = grid();
  if (op.mode === 'rect') {
    op.x = w.x; op.y = w.y;
    const x = Math.min(op.sx, w.x), y = Math.min(op.sy, w.y);
    layer.innerHTML = '<div class="selRect" style="left:' + x + 'px;top:' + y + 'px;width:' + Math.abs(w.x - op.sx) + 'px;height:' + Math.abs(w.y - op.sy) + 'px"></div>';
    return;
  }
  // trascina la selezione: a caselle intere, così pedine e oggetti restano allineati alla griglia
  const dc = Math.round((w.x - op.sx) / g.size), dr = Math.round((w.y - op.sy) / g.size);
  if (Math.abs(w.x - op.sx) + Math.abs(w.y - op.sy) > 4 / S.cam.z) op.moved = true;
  op.dc = dc; op.dr = dr;
  op.els.forEach(([el, l, t]) => { el.style.left = (l + dc * g.size) + 'px'; el.style.top = (t + dr * g.size) + 'px'; el.classList.add('dragging'); });
  layer.innerHTML = [...sel.prop].map(id => S.props.find(o => o.id === id)).filter(Boolean).map(o => {
    const [W, D] = propSize(o.k, o.s);
    return '<div class="selGhost" style="left:' + (o.x + dc * g.size - W / 2) + 'px;top:' + (o.y + dr * g.size - D / 2) + 'px;width:' + W + 'px;height:' + D + 'px;transform:rotate(' + (o.rot || 0) + 'deg)"></div>';
  }).join('');
}
async function up() {
  if (!op) return;
  const o = op; op = null; layer.innerHTML = '';
  if (o.mode === 'rect') {
    const x1 = Math.min(o.sx, o.x), x2 = Math.max(o.sx, o.x), y1 = Math.min(o.sy, o.y), y2 = Math.max(o.sy, o.y);
    if (x2 - x1 < 3 && y2 - y1 < 3) { if (hooks.wallPop) hooks.wallPop(o.wall, o.cx, o.cy); return; }
    if (hooks.wallPop) hooks.wallPop(null);
    const g = grid();
    S.tokens.forEach(t => {
      const tx1 = g.ox + t.x * g.size, ty1 = g.oy + t.y * g.size, s = (t.size || 1) * g.size;
      if (tx1 < x2 && tx1 + s > x1 && ty1 < y2 && ty1 + s > y1) sel.tok.add(t.id);
    });
    refresh(); return;
  }
  o.els.forEach(([el]) => el.classList.remove('dragging'));
  if (!o.moved || (!o.dc && !o.dr)) {
    if (o.click) o.click();
    if (o.toggle) sel[o.hit[0]].delete(o.hit[1]);          // tocco su un elemento già scelto: lo toglie
    refresh(); return;
  }
  await moveSel(o.dc, o.dr);
}
async function moveSel(dc, dr) {
  const g = grid(), toks = [...sel.tok].map(id => S.tokens.find(t => t.id === id)).filter(Boolean);
  const props = [...sel.prop].map(id => S.props.find(p => p.id === id)).filter(Boolean);
  try {
    await undoable('Sposta selezione', toks.map(tokPosRef).concat(props.map(p => propRef(p.id))), async () => {
      if (toks.length) await moveTokensBy(toks.map(t => t.id), dc, dr);
      if (props.length) {
        const b = writeBatch(db);
        props.forEach(p => b.update(propRef(p.id), { x: p.x + dc * g.size, y: p.y + dr * g.size }));
        await b.commit();
      }
    });
  } catch (e) { toast(errMsg(e), true); }
  refresh();
}
tools.select = { down, move, panRight: true };       // tasto destro su un punto libero: sposta la mappa
// strumento Sposta (per esempio dopo aver scelto con Alt): trascinando una pedina della selezione si sposta tutta la selezione.
// click = cosa fare se non la si muove (aprire la sua scheda, come un clic normale)
hooks.selDrag = (e, id, click) => {
  if (!isGm() || !sel.tok.has(id) || count() < 2) return false;
  const w = toWorld(e);
  op = { mode: 'drag', sx: w.x, sy: w.y, hit: ['tok', id], toggle: false, moved: false, els: selEls(), click };
  const mv = ev => move(ev), end = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); up(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end);
  return true;
};
vp.addEventListener('pointerup', () => { if (S.tool === 'select') up().finally(altBack); });

/* ---------- Alt tenuto premuto: selezione al volo dallo strumento Sposta ---------- */
// premi Alt → «Seleziona» (trascina per il rettangolo, clic per aggiungere/togliere una pedina); lasci Alt → torna «Sposta».
// La selezione resta: poi tasto destro → Raggruppa, Duplica, Elimina…
let altOn = false, altHeld = false;
function altBack() { if (altOn && !altHeld && !op) { altOn = false; setTool('move'); } }
window.addEventListener('keydown', e => {
  if (e.key !== 'Alt' || e.repeat || !isGm() || S.mode3d || typing(e)) return;
  e.preventDefault();                                     // niente barra dei menu del browser
  altHeld = true;
  if (S.tool !== 'move' || document.querySelector('#tokens .token.dragging')) return;
  altOn = true; setTool('select');
});
const altUp = e => { if (e && e.key !== 'Alt') return; if (e) e.preventDefault(); altHeld = false; altBack(); };
window.addEventListener('keyup', altUp);
window.addEventListener('blur', () => altUp());
vp.addEventListener('pointercancel', () => { if (op) { op.els && op.els.forEach(([el]) => el.classList.remove('dragging')); op = null; layer.innerHTML = ''; renderTokens(); } });
vp.addEventListener('pointermove', e => { if (S.tool !== 'select') lastW = toWorld(e); });

/* ---------- copia, incolla, duplica, elimina ---------- */
// cosa si copia: la selezione, oppure la pedina scelta con Sposta
function sources(only) {
  if (only) { const t = S.tokens.find(x => x.id === only); return { toks: t ? [t] : [], props: [] }; }
  if (count()) return { toks: [...sel.tok].map(id => S.tokens.find(t => t.id === id)).filter(Boolean), props: [...sel.prop].map(id => S.props.find(p => p.id === id)).filter(Boolean) };
  const t = S.selected && S.tokens.find(x => x.id === S.selected);
  return { toks: t ? [t] : [], props: [] };
}
function copy(silent, only) {
  const { toks, props } = sources(only);
  if (!toks.length && !props.length) { if (!silent) toast('Niente da copiare: scegli pedine o oggetti', true); return null; }
  const g = grid();
  // punto di riferimento: l'angolo in alto a sinistra di tutto ciò che si copia (in pixel della mappa)
  const xs = toks.map(t => g.ox + t.x * g.size).concat(props.map(p => p.x)), ys = toks.map(t => g.oy + t.y * g.size).concat(props.map(p => p.y));
  const ax = Math.min(...xs), ay = Math.min(...ys);
  clip = {
    toks: toks.map(t => ({ t: JSON.parse(JSON.stringify(t)), dx: g.ox + t.x * g.size - ax, dy: g.oy + t.y * g.size - ay })),
    props: props.map(p => ({ p: JSON.parse(JSON.stringify(p)), dx: p.x - ax, dy: p.y - ay })),
    ax, ay,
  };
  if (!silent) toast('Copiat' + (toks.length + props.length > 1 ? 'i ' + (toks.length + props.length) + ' elementi' : 'o') + ': Ctrl+V per incollare');
  return clip;
}
// nome della copia: «Goblin» → «Goblin 2», «Goblin 3» → il primo numero libero dopo il più alto della scena
function copyName(name, used) {
  const base = String(name || 'Pedina').replace(/\s+\d+$/, '');
  let n = 1;
  S.tokens.concat(used).forEach(t => { const m = String(t.name || '').match(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\s+(\\d+))?$')); if (m) n = Math.max(n, Number(m[1] || 1)); });
  return base + ' ' + (n + 1);
}
async function paste(at, keepSel) {
  if (!clip) return toast('Niente da incollare: prima copia (Ctrl+C)', true);
  const g = grid(), p0 = at || lastW || { x: clip.ax + g.size, y: clip.ay + g.size };
  // l'angolo in alto a sinistra va sulla casella sotto il mouse
  const ax = g.ox + Math.floor((p0.x - g.ox) / g.size) * g.size, ay = g.oy + Math.floor((p0.y - g.oy) / g.size) * g.size;
  const used = [], toks = clip.toks.map(({ t, dx, dy }) => {
    const c = Object.assign({}, t);
    ['id', 'carriedBy', 'pos', 'grp', 'cond', 'scond', 'ds', 'fogHidden', 'conc'].forEach(k => delete c[k]);
    if (!c.owner) { c.name = copyName(t.name, used); used.push(c); }         // mostri e PNG: numerati
    if (c.maxHp) c.hp = c.maxHp;
    c.scene = S.scene;
    c.x = Math.max(0, Math.round((ax + dx - g.ox) / g.size)); c.y = Math.max(0, Math.round((ay + dy - g.oy) / g.size));
    return c;
  });
  const ids = toks.map(() => doc(collection(db, 'tables', tid, 'gmTokens')).id);
  const prefs = clip.props.map(() => doc(collection(db, ...sp('props'))));
  const n = toks.length + prefs.length;
  try {
    await undoable(n > 1 ? 'Incolla ' + n + ' elementi' : 'Incolla', ids.flatMap(tokRefs).concat(prefs), async () => {
      if (toks.length) await createTokens(toks, '', ids);
      if (prefs.length) {
        const b = writeBatch(db);
        clip.props.forEach(({ p, dx, dy }, i) => { const c = Object.assign({}, p); delete c.id; c.x = ax + dx; c.y = ay + dy; b.set(prefs[i], c); });
        await b.commit();
      }
    });
    // la selezione passa alle copie (così si spostano subito tutte insieme)
    if (!keepSel) { sel.tok = new Set(ids); sel.prop = new Set(prefs.map(r => r.id)); }
    setTimeout(refresh, 300);
  } catch (e) { toast(errMsg(e), true); }
}
async function duplicate(only) {
  const c = copy(true, only); if (!c) return toast('Niente da duplicare', true);
  const g = grid();
  // accanto: una casella a destra di tutto ciò che si duplica
  const right = Math.max(...c.toks.map(x => x.dx + (x.t.size || 1) * g.size).concat(c.props.map(x => x.dx + propSize(x.p.k, x.p.s)[0] / 2)), g.size);
  await paste({ x: c.ax + right + 1, y: c.ay + 1 }, !!only);
}
async function removeSel(only) {
  const { toks, props } = sources(only);
  if (!toks.length && !props.length) return;
  const n = toks.length + props.length;
  try {
    await undoable(n > 1 ? 'Elimina ' + n + ' elementi' : 'Elimina', toks.flatMap(t => tokRefs(t.id)).concat(props.map(p => propRef(p.id))), async () => {
      if (toks.length) await deleteTokens(toks.map(t => t.id));
      if (props.length) { const b = writeBatch(db); props.forEach(p => b.delete(propRef(p.id))); await b.commit(); }
    });
    if (only) sel.tok.delete(only); else { sel.tok.clear(); sel.prop.clear(); }
    refresh();
    toast(n > 1 ? n + ' elementi eliminati (Ctrl+Z per annullare)' : 'Eliminato (Ctrl+Z per annullare)');
  } catch (e) { toast(errMsg(e), true); }
}
// togli dal campo: le pedine tornano tra le pronte (gli oggetti di scena non c'entrano)
async function retireSel(only) {
  const { toks } = sources(only);
  if (!toks.length) return;
  try {
    await retireTokens(toks.map(t => t.id));
    if (only) sel.tok.delete(only); else { sel.tok.clear(); sel.prop.clear(); }
    select(null); refresh();
    toast(toks.length > 1 ? toks.length + ' pedine tornate tra le pronte (Ctrl+Z per annullare)' : 'Tornata tra le pedine pronte (Ctrl+Z per annullare)');
  } catch (e) { toast(errMsg(e), true); }
}
// tasto destro su una pedina: se fa parte della selezione (2 o più) vale per tutta la selezione, altrimenti solo per lei
// (e la selezione resta com'è)
const inSel = id => sel.tok.has(id) && count() > 1;
hooks.dupTok = id => inSel(id) ? duplicate() : duplicate(id);
hooks.delTok = id => inSel(id) ? removeSel() : removeSel(id);
hooks.retTok = id => inSel(id) ? retireSel() : retireSel(id);
const grpErr = e => toast(errMsg(e), true);
hooks.groupSel = id => {
  const ids = [...sel.tok]; if (!ids.includes(id) || ids.length < 2) return;
  groupTokens(ids).then(() => { toast('🔗 ' + ids.length + ' pedine in gruppo: si muovono insieme'); setTimeout(refresh, 200); }, grpErr);
};
hooks.ungroupTok = id => ungroupToken(id).then(() => setTimeout(refresh, 200), grpErr);
hooks.dissolveGrp = id => dissolveGroup(id).then(() => { toast('Gruppo sciolto'); setTimeout(refresh, 200); }, grpErr);

window.addEventListener('keydown', e => {
  if (!isGm() || S.mode3d || typing(e)) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === 'c') { if (copy()) e.preventDefault(); }
  else if (ctrl && k === 'v') { e.preventDefault(); paste(); }
  else if (ctrl && k === 'd') { e.preventDefault(); duplicate(); }
  else if ((k === 'delete' || k === 'backspace') && !ctrl && (count() || (S.selected && S.tool === 'move'))) { e.preventDefault(); retireSel(); }   // Canc: togli dal campo (Elimina del tutto solo con il pulsante)
  else if (k === 'escape' && count()) { clearSel(); if (S.tool === 'select') setTool('move'); }
});
['pedine', 'oggetti', 'scena', 'strumento'].forEach(ev => on(ev, () => { if (ev === 'scena') { sel.tok.clear(); sel.prop.clear(); } if (count() || ev !== 'pedine') bar(); }));
hooks.afterUndo = () => setTimeout(refresh, 200);
