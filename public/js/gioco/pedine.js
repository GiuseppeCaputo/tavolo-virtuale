// Pedine: disegno sulla mappa, trascinamento con freccia e metri, elenco, scheda di modifica.
import { db, doc, collection, setDoc, updateDoc, deleteDoc, serverTimestamp } from '../firebase.js';
import { $, vp, S, tid, isGm, grid, on, select, toast, errMsg, esc, confirmInline, memberName, initials, svgEl } from './stato.js';
import { toWorld, centerOn } from './camera.js';
import { onProp } from './oggetti.js';

export const canMove = t => isGm() || t.owner === S.user.uid;
const tokRef = id => doc(db, 'tables', tid, 'tokens', id);

export function renderTokens() {
  const layer = $('tokens'), g = grid(), ids = new Set();
  S.tokens.forEach(t => {
    ids.add(t.id);
    let el = layer.querySelector('[data-id="' + t.id + '"]');
    if (!el) {
      el = document.createElement('div'); el.className = 'token'; el.dataset.id = t.id;
      el.innerHTML = '<span class="ini"></span><span class="nm"></span><span class="hp"><i></i></span>';
      el.addEventListener('pointerdown', tokenDown);
      layer.appendChild(el);
    }
    if (el.classList.contains('dragging')) return;
    const s = (t.size || 1) * g.size;
    el.style.left = (g.ox + t.x * g.size) + 'px'; el.style.top = (g.oy + t.y * g.size) + 'px';
    el.style.width = el.style.height = s + 'px';
    el.style.background = t.color || '#7f1d1d';
    el.style.fontSize = Math.max(10, s * .36) + 'px';
    el.querySelector('.ini').textContent = initials(t.name);
    el.querySelector('.nm').textContent = t.name;
    el.title = t.name + (t.owner ? ' · ' + memberName(t.owner) : '');
    const hp = el.querySelector('.hp');
    if (t.maxHp > 0) {
      hp.hidden = false;
      const pct = Math.max(0, Math.min(1, (t.hp ?? 0) / t.maxHp));
      hp.firstChild.style.width = pct * 100 + '%';
      hp.firstChild.style.background = pct > .5 ? '#3fb950' : pct > .25 ? '#d29922' : '#f85149';
    } else hp.hidden = true;
    el.classList.toggle('mine', canMove(t));
    el.classList.toggle('sel', S.selected === t.id);
  });
  layer.querySelectorAll('.token').forEach(el => { if (!ids.has(el.dataset.id)) el.remove(); });
  if (S.selected && !ids.has(S.selected)) S.selected = null;
}

/* ---------- trascinamento ---------- */
let drag = null;
function tokenDown(e) {
  if (e.button !== 0 || S.tool !== 'move') return;      // con gli altri strumenti il clic passa alla mappa
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, t = S.tokens.find(x => x.id === el.dataset.id);
  if (!t) return;
  select(t.id);
  if (!canMove(t)) return;
  const w = toWorld(e);
  drag = { id: t.id, el, sx: w.x, sy: w.y, left: parseFloat(el.style.left), top: parseFloat(el.style.top), moved: false, fx: t.x, fy: t.y, size: t.size || 1, color: t.color };
  window.addEventListener('pointermove', dragMove);
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragEnd);
}
function dragMove(e) {
  if (!drag) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return dragEnd();
  const p = toWorld(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
  if (!drag.moved) { if ((Math.abs(dx) + Math.abs(dy)) * S.cam.z < 5) return; drag.moved = true; drag.el.classList.add('dragging'); }
  drag.el.style.left = (drag.left + dx) + 'px'; drag.el.style.top = (drag.top + dy) + 'px';
  const g = grid(), cx = Math.max(0, Math.round((drag.left + dx - g.ox) / g.size)), cy = Math.max(0, Math.round((drag.top + dy - g.oy) / g.size));
  // per i giocatori: casella con un oggetto = pedina e freccia rosse (al rilascio la pedina torna indietro)
  const blocked = !isGm() && onProp(cx, cy, drag.size);
  drag.el.classList.toggle('blocked', blocked);
  drawArrow(drag.fx, drag.fy, cx, cy, drag.size, blocked ? '#e5534b' : drag.color);
}
async function dragEnd() {
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  const d = drag; drag = null;
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  if (!d) return;
  d.el.classList.remove('dragging', 'blocked');
  if (!d.moved) return renderTokens();
  const g = grid();
  const x = Math.max(0, Math.round((parseFloat(d.el.style.left) - g.ox) / g.size));
  const y = Math.max(0, Math.round((parseFloat(d.el.style.top) - g.oy) / g.size));
  const t = S.tokens.find(k => k.id === d.id);
  if (t && !isGm() && onProp(x, y, t.size || 1)) { renderTokens(); return toast('In quella casella c\'è un oggetto', true); }
  if (t) { t.x = x; t.y = y; }
  renderTokens();
  // Firestore mostra subito la modifica qui e la invia agli altri; se viene rifiutata, torna indietro da sola
  try { await updateDoc(tokRef(d.id), { x, y }); }
  catch (er) { toast(errMsg(er), true); }
}
// freccia di movimento (visibile solo a chi trascina). Regola 2024: ogni casella costa 1,5 m, anche in diagonale
function drawArrow(fx, fy, tx, ty, size, color) {
  const sv = $('arrows'); sv.querySelectorAll('.live').forEach(x => x.remove());
  if (fx === tx && fy === ty) return;
  const g = grid(), half = (size || 1) / 2;
  const x1 = g.ox + (fx + half) * g.size, y1 = g.oy + (fy + half) * g.size;
  let x2 = g.ox + (tx + half) * g.size, y2 = g.oy + (ty + half) * g.size;
  const ang = Math.atan2(y2 - y1, x2 - x1); x2 -= Math.cos(ang) * half * g.size; y2 -= Math.sin(ang) * half * g.size;
  const w = Math.max(3, g.size * .09), head = Math.max(12, g.size * .38);
  const grp = svgEl(sv, 'g', { class: 'live' });
  const ex = x2 - Math.cos(ang) * head * .9, ey = y2 - Math.sin(ang) * head * .9;
  svgEl(grp, 'line', { x1, y1, x2: ex, y2: ey, stroke: '#000', 'stroke-width': w + 3, 'stroke-linecap': 'round', opacity: .55 });
  svgEl(grp, 'line', { x1, y1, x2: ex, y2: ey, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-dasharray': (w * 3) + ' ' + (w * 1.6) });
  svgEl(grp, 'polygon', { points: [[x2, y2], [x2 - Math.cos(ang - .45) * head, y2 - Math.sin(ang - .45) * head], [x2 - Math.cos(ang + .45) * head, y2 - Math.sin(ang + .45) * head]].map(p => p.join(',')).join(' '), fill: color, stroke: '#000', 'stroke-width': 1.5 });
  const label = (Math.max(Math.abs(tx - fx), Math.abs(ty - fy)) * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m';
  const fs = Math.max(13, g.size * .34), mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - fs * .9, tw = label.length * fs * .58 + fs * .9;
  svgEl(grp, 'rect', { x: mx - tw / 2, y: my - fs * .85, width: tw, height: fs * 1.45, rx: fs * .5, fill: 'rgba(15,12,8,.88)', stroke: color, 'stroke-width': 2 });
  svgEl(grp, 'text', { x: mx, y: my + fs * .12, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = label;
}

/* ---------- elenco e scheda della pedina ---------- */
function renderTokList() {
  const box = $('tlist'); box.innerHTML = '';
  S.tokens.slice().sort((a, b) => (a.owner ? 0 : 1) - (b.owner ? 0 : 1) || a.name.localeCompare(b.name)).forEach(t => {
    const d = document.createElement('div'); d.className = 'titem' + (S.selected === t.id ? ' sel' : '');
    d.innerHTML = '<span class="sw"></span><span class="n"></span><span class="meta"></span>';
    d.querySelector('.sw').style.background = t.color || '#7f1d1d';
    d.querySelector('.n').textContent = t.name;
    d.querySelector('.meta').textContent = [t.maxHp > 0 ? (t.hp ?? 0) + '/' + t.maxHp + ' PF' : '', t.owner ? memberName(t.owner) : 'Master'].filter(Boolean).join(' · ');
    d.onclick = () => { select(t.id); centerOn(t); };
    box.appendChild(d);
  });
  if (!S.tokens.length) box.innerHTML = '<p class="small muted">' + (isGm() ? 'Nessuna pedina: creane una con il pulsante qui sopra.' : 'Il Master non ha ancora messo pedine.') + '</p>';
}
function renderEditor() {
  const ed = $('editor'), t = S.tokens.find(x => x.id === S.selected);
  if (!t || (!isGm() && t.owner !== S.user.uid)) { ed.hidden = true; ed.dataset.id = ''; return; }
  ed.hidden = false;
  if (ed.dataset.id === t.id && ed.contains(document.activeElement)) return;   // non disturbare mentre si scrive
  ed.dataset.id = t.id;
  const upd = async f => { try { await updateDoc(tokRef(t.id), f); } catch (er) { toast(errMsg(er), true); } };
  if (!isGm()) {
    ed.innerHTML = '<h3 style="margin-top:0"></h3><div class="row"><label>PF</label><button class="btn" id="hpM">−</button><input type="number" id="eHp" style="width:70px"><span class="small muted">/ ' + (t.maxHp || 0) + '</span><button class="btn" id="hpP">＋</button></div>';
    ed.querySelector('h3').textContent = t.name;
  } else {
    const opts = '<option value="">Master (PNG o mostro)</option>' + S.members.filter(m => m.role === 'player').map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    ed.innerHTML =
      '<div class="row"><label>Nome</label><input type="text" id="eName" maxlength="40"><input type="color" id="eColor"></div>' +
      '<div class="row"><label>PF</label><button class="btn" id="hpM">−</button><input type="number" id="eHp"><span>/</span><input type="number" id="eMax"><button class="btn" id="hpP">＋</button></div>' +
      '<div class="row"><label>Taglia</label><select id="eSize"><option value="1">Media/Piccola (1)</option><option value="2">Grande (2×2)</option><option value="3">Enorme (3×3)</option><option value="4">Mastodontica (4×4)</option></select></div>' +
      '<div class="row"><label>Controllata da</label><select id="eOwner">' + opts + '</select></div>' +
      '<div class="row"><button class="btn danger" id="eDel" style="margin-left:auto">Elimina pedina</button></div>';
    ed.querySelector('#eName').value = t.name; ed.querySelector('#eColor').value = t.color || '#7f1d1d';
    ed.querySelector('#eMax').value = t.maxHp || 0; ed.querySelector('#eSize').value = String(t.size || 1); ed.querySelector('#eOwner').value = t.owner || '';
    ed.querySelector('#eName').onchange = e => upd({ name: e.target.value.trim().slice(0, 40) || 'Pedina' });
    ed.querySelector('#eColor').onchange = e => upd({ color: e.target.value });
    ed.querySelector('#eMax').onchange = e => upd({ maxHp: Math.max(0, Math.round(Number(e.target.value) || 0)) });
    ed.querySelector('#eSize').onchange = e => upd({ size: Number(e.target.value) });
    ed.querySelector('#eOwner').onchange = e => upd({ owner: e.target.value });
    ed.querySelector('#eDel').onclick = async e => {
      if (!confirmInline(e.currentTarget)) return;
      try { await deleteDoc(tokRef(t.id)); select(null); } catch (er) { toast(errMsg(er), true); }
    };
  }
  ed.querySelector('#eHp').value = t.hp ?? 0;
  ed.querySelector('#eHp').onchange = e => upd({ hp: Math.round(Number(e.target.value) || 0) });
  // − / ＋: lo schermo cambia subito; più clic di fila diventano un solo salvataggio
  let pendingHp = null, hpTimer = null;
  const bump = d => {
    const cur = pendingHp ?? (t.hp ?? 0), nv = t.maxHp ? Math.min(t.maxHp, cur + d) : cur + d;
    pendingHp = nv; ed.querySelector('#eHp').value = nv;
    clearTimeout(hpTimer); hpTimer = setTimeout(() => { upd({ hp: pendingHp }); pendingHp = null; }, 400);
  };
  ed.querySelector('#hpM').onclick = () => bump(-1);
  ed.querySelector('#hpP').onclick = () => bump(1);
}

$('addTok').onclick = async () => {
  const r = vp.getBoundingClientRect(), g = grid(), c = toWorld({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  let x = Math.max(0, Math.floor((c.x - g.ox) / g.size)), y = Math.max(0, Math.floor((c.y - g.oy) / g.size));
  // casella libera più vicina al centro, così le pedine nuove non si sovrappongono
  const busy = (cx, cy) => S.tokens.some(t => cx >= t.x && cx < t.x + (t.size || 1) && cy >= t.y && cy < t.y + (t.size || 1));
  search: for (let rad = 0; rad < 30; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad || x + dx < 0 || y + dy < 0) continue;
    if (!busy(x + dx, y + dy)) { x += dx; y += dy; break search; }
  }
  const ref = doc(collection(db, 'tables', tid, 'tokens'));
  try {
    await setDoc(ref, { name: 'Pedina', color: '#7f1d1d', x, y, size: 1, owner: '', hp: 10, maxHp: 10, createdAt: serverTimestamp() });
    select(ref.id);
  } catch (er) { toast(errMsg(er), true); }
};
$('meBtn').onclick = () => { const t = S.tokens.find(x => x.owner === S.user.uid); if (t) { centerOn(t); select(t.id); } };

const renderAll = () => { renderTokens(); renderTokList(); renderEditor(); };
on('pedine', () => { renderAll(); $('meBtn').hidden = !S.tokens.some(t => t.owner === S.user.uid); });
on('membri', renderAll);
on('selezione', renderAll);
on('mappa', renderTokens);
