// Tavolo virtuale – passo 2: il tavolo da gioco in tempo reale (mappa, pedine, dadi).
// I dati vivono in Firestore: ogni modifica arriva a tutti gli altri in una frazione di secondo.
import {
  auth, db, storage, onAuthStateChanged, doc, collection, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot,
  writeBatch, serverTimestamp, query, orderBy, limit, storageRef, uploadBytes, getDownloadURL, deleteObject,
} from './firebase.js';

const $ = id => document.getElementById(id);
const vp = $('viewport'), world = $('world');
const tid = new URLSearchParams(location.search).get('t');
const SVGNS = 'http://www.w3.org/2000/svg';
const DEFAULT_BOARD = { w: 1500, h: 1000, grid: { size: 50, ox: 0, oy: 0, show: true }, mapUrl: '', mapPath: '' };

let user = null, myRole = null, table = null;
let board = DEFAULT_BOARD, tokens = [], members = [], rolls = [];
let cam = { x: 0, y: 0, z: 1 }, fitted = false, selected = null;
const isGm = () => myRole === 'gm';
const grid = () => board.grid || DEFAULT_BOARD.grid;

/* ---------- utilità ---------- */
function toast(msg, err) {
  const t = $('toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2800);
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ERR = { 'permission-denied': 'Operazione non permessa', 'storage/unauthorized': 'Non hai il permesso di caricare immagini qui',
  'storage/quota-exceeded': 'Spazio esaurito', 'unavailable': 'Connessione assente: riprovo appena torna' };
const errMsg = e => ERR[e && e.code] || (e && e.message) || 'Errore';
function confirmInline(btn, text = 'Sicuro?') {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 2500);
  return false;
}
const memberName = uid => (members.find(m => m.id === uid) || {}).name || '?';
// colore stabile per ogni utente (per i tiri e le frecce)
function userColor(uid) {
  let h = 0; for (const c of String(uid)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 'hsl(' + (h % 360) + ',65%,62%)';
}
const initials = n => { const w = String(n || '?').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); };

/* ---------- avvio ---------- */
if (!tid) location.replace('index.html');
onAuthStateChanged(auth, async u => {
  if (!u) { location.replace('index.html'); return; }
  user = u;
  try {
    const me = await getDoc(doc(db, 'tables', tid, 'members', u.uid));
    if (!me.exists()) { $('loading').textContent = 'Non fai parte di questo tavolo.'; return; }
    myRole = me.data().role;
  } catch (e) { $('loading').textContent = 'Non puoi aprire questo tavolo.'; return; }
  document.querySelectorAll('.gmOnly').forEach(el => el.hidden = !isGm());
  $('who').textContent = (isGm() ? '👑 Master' : '🎲 Giocatore') + ' · ' + (u.displayName || u.email);
  listen();
});

function listen() {
  onSnapshot(doc(db, 'tables', tid), s => {
    if (!s.exists()) { toast('Il tavolo è stato eliminato', true); setTimeout(() => location.replace('index.html'), 1500); return; }
    table = s.data(); $('tableName').textContent = '⚔ ' + table.name; document.title = table.name + ' – Tavolo virtuale';
  }, () => location.replace('index.html'));
  onSnapshot(collection(db, 'tables', tid, 'members'), s => {
    members = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!members.find(m => m.id === user.uid)) { toast('Non fai più parte di questo tavolo', true); setTimeout(() => location.replace('index.html'), 1500); }
    renderTokens(); renderTokList(); renderEditor(); renderRolls();
  }, () => {});
  onSnapshot(doc(db, 'tables', tid, 'board', 'main'), s => {
    board = Object.assign({}, DEFAULT_BOARD, s.exists() ? s.data() : {});
    board.grid = Object.assign({}, DEFAULT_BOARD.grid, board.grid || {});
    $('loading').hidden = true;
    renderMap(); renderGrid(); renderTokens(); renderMapPanel();
    if (!fitted) { fit(); fitted = true; }
  }, e => toast(errMsg(e), true));
  onSnapshot(collection(db, 'tables', tid, 'tokens'), s => {
    tokens = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderTokens(); renderTokList(); renderEditor();
    $('meBtn').hidden = !tokens.some(t => t.owner === user.uid);
  }, e => toast(errMsg(e), true));
  onSnapshot(query(collection(db, 'tables', tid, 'rolls'), orderBy('ts', 'desc'), limit(40)), s => {
    rolls = s.docs.map(d => ({ id: d.id, ...d.data() }));
    rollsLoaded = true; renderRolls();
  }, e => toast(errMsg(e), true));
}

/* ---------- mappa e griglia ---------- */
let lastMapKey = '', lastGridKey = '';
function renderMap() {
  const key = board.mapUrl + '|' + board.w + '|' + board.h;
  if (key === lastMapKey) return;
  lastMapKey = key;
  const img = $('mapImg'), bg = $('mapBg');
  [img, bg].forEach(el => { el.style.width = board.w + 'px'; el.style.height = board.h + 'px'; });
  if (board.mapUrl) { img.src = board.mapUrl; img.hidden = false; img.onerror = () => toast('Impossibile caricare l\'immagine della mappa', true); }
  else { img.removeAttribute('src'); img.hidden = true; }
  $('emptyMap').hidden = !!board.mapUrl;
  $('emptyText').textContent = isGm() ? 'Carica l\'immagine della mappa dalla scheda «Mappa» qui a destra, oppure usa la griglia vuota.' : 'Il Master non ha ancora caricato una mappa.';
}
function renderGrid() {
  const g = grid(), key = [board.w, board.h, g.size, g.ox, g.oy, g.show].join('|');
  if (key === lastGridKey) return;
  lastGridKey = key;
  const cv = $('gridCv'); cv.width = board.w; cv.height = board.h;
  const x = cv.getContext('2d'); x.clearRect(0, 0, board.w, board.h);
  if (!g.show) return;
  x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 1; x.beginPath();
  for (let gx = g.ox; gx <= board.w; gx += g.size) { x.moveTo(gx + .5, g.oy); x.lineTo(gx + .5, board.h); }
  for (let gy = g.oy; gy <= board.h; gy += g.size) { x.moveTo(g.ox, gy + .5); x.lineTo(board.w, gy + .5); }
  x.stroke();
  const sv = $('arrows'); sv.setAttribute('width', board.w); sv.setAttribute('height', board.h); sv.setAttribute('viewBox', '0 0 ' + board.w + ' ' + board.h);
}

/* ---------- camera: trascina lo sfondo, rotellina, W A S D ---------- */
function applyCam() { world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`; }
function fit() {
  const r = vp.getBoundingClientRect();
  cam.z = Math.max(.1, Math.min(3, Math.min(r.width / board.w, r.height / board.h) * .95));
  cam.x = (r.width - board.w * cam.z) / 2; cam.y = (r.height - board.h * cam.z) / 2; applyCam();
}
function centerOn(t) {
  const r = vp.getBoundingClientRect(), g = grid(), s = (t.size || 1) / 2;
  cam.x = r.width / 2 - (g.ox + (t.x + s) * g.size) * cam.z; cam.y = r.height / 2 - (g.oy + (t.y + s) * g.size) * cam.z; applyCam();
}
const toWorld = e => { const r = vp.getBoundingClientRect(); return { x: (e.clientX - r.left - cam.x) / cam.z, y: (e.clientY - r.top - cam.y) / cam.z }; };
vp.addEventListener('wheel', e => {
  e.preventDefault();
  const r = vp.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const nz = Math.max(.1, Math.min(4, cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
  cam.x = mx - (mx - cam.x) * nz / cam.z; cam.y = my - (my - cam.y) * nz / cam.z; cam.z = nz; applyCam();
}, { passive: false });
let pan = null;
vp.addEventListener('pointerdown', e => {
  if (e.target.closest('#toolbar') || e.target.closest('.token') || e.target.closest('#emptyMap .card')) return;
  pan = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  vp.classList.add('panning'); vp.setPointerCapture(e.pointerId);
});
vp.addEventListener('pointermove', e => {
  if (!pan) return;
  cam.x = pan.cx + e.clientX - pan.sx; cam.y = pan.cy + e.clientY - pan.sy;
  if (Math.abs(e.clientX - pan.sx) + Math.abs(e.clientY - pan.sy) > 4) pan.moved = true;
  applyCam();
});
vp.addEventListener('pointerup', () => {
  if (pan && !pan.moved && selected) select(null);
  pan = null; vp.classList.remove('panning');
});
vp.addEventListener('contextmenu', e => e.preventDefault());
const PAN_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [1, 0], arrowleft: [1, 0], d: [-1, 0], arrowright: [-1, 0] };
const held = {}; let panLoop = null;
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!PAN_KEYS[k] || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select')) return;
  e.preventDefault(); held[k] = true; held.fast = e.shiftKey;
  if (panLoop) return;
  let last = performance.now();
  panLoop = requestAnimationFrame(function step(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let dx = 0, dy = 0; for (const key in PAN_KEYS) if (held[key]) { dx += PAN_KEYS[key][0]; dy += PAN_KEYS[key][1]; }
    if (!dx && !dy) { panLoop = null; return; }
    const sp = (held.fast ? 1500 : 700) * dt; cam.x += dx * sp; cam.y += dy * sp; applyCam();
    panLoop = requestAnimationFrame(step);
  });
});
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (PAN_KEYS[k]) held[k] = false; if (e.key === 'Shift') held.fast = false; });
window.addEventListener('blur', () => { for (const k in held) held[k] = false; });
window.addEventListener('resize', () => { if (!fitted) fit(); });
$('fitBtn').onclick = fit;
$('meBtn').onclick = () => { const t = tokens.find(x => x.owner === user.uid); if (t) { centerOn(t); select(t.id); } };

/* ---------- pedine ---------- */
const canMove = t => isGm() || t.owner === user.uid;
function renderTokens() {
  const layer = $('tokens'), g = grid(), ids = new Set();
  tokens.forEach(t => {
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
    el.classList.toggle('sel', selected === t.id);
  });
  layer.querySelectorAll('.token').forEach(el => { if (!ids.has(el.dataset.id)) el.remove(); });
  if (selected && !ids.has(selected)) selected = null;
}
let drag = null;
function tokenDown(e) {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, t = tokens.find(x => x.id === el.dataset.id);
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
  if (!drag.moved) { if ((Math.abs(dx) + Math.abs(dy)) * cam.z < 5) return; drag.moved = true; drag.el.classList.add('dragging'); }
  drag.el.style.left = (drag.left + dx) + 'px'; drag.el.style.top = (drag.top + dy) + 'px';
  const g = grid();
  drawArrow(drag.fx, drag.fy, Math.max(0, Math.round((drag.left + dx - g.ox) / g.size)), Math.max(0, Math.round((drag.top + dy - g.oy) / g.size)), drag.size, drag.color);
}
async function dragEnd() {
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  const d = drag; drag = null;
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  if (!d) return;
  d.el.classList.remove('dragging');
  if (!d.moved) return renderTokens();
  const g = grid();
  const x = Math.max(0, Math.round((parseFloat(d.el.style.left) - g.ox) / g.size));
  const y = Math.max(0, Math.round((parseFloat(d.el.style.top) - g.oy) / g.size));
  const t = tokens.find(k => k.id === d.id); if (t) { t.x = x; t.y = y; }
  renderTokens();
  // Firestore mostra subito la modifica qui e la invia agli altri; se viene rifiutata, torna indietro da sola
  try { await updateDoc(doc(db, 'tables', tid, 'tokens', d.id), { x, y }); }
  catch (er) { toast(errMsg(er), true); }
}
function drawArrow(fx, fy, tx, ty, size, color) {
  const sv = $('arrows'); sv.querySelectorAll('.live').forEach(x => x.remove());
  if (fx === tx && fy === ty) return;
  const g = grid(), half = (size || 1) / 2;
  const x1 = g.ox + (fx + half) * g.size, y1 = g.oy + (fy + half) * g.size;
  let x2 = g.ox + (tx + half) * g.size, y2 = g.oy + (ty + half) * g.size;
  const ang = Math.atan2(y2 - y1, x2 - x1); x2 -= Math.cos(ang) * half * g.size; y2 -= Math.sin(ang) * half * g.size;
  const w = Math.max(3, g.size * .09), head = Math.max(12, g.size * .38);
  const grp = document.createElementNS(SVGNS, 'g'); grp.setAttribute('class', 'live'); sv.appendChild(grp);
  const mk = (tag, a) => { const el = document.createElementNS(SVGNS, tag); for (const k in a) el.setAttribute(k, a[k]); grp.appendChild(el); return el; };
  const ex = x2 - Math.cos(ang) * head * .9, ey = y2 - Math.sin(ang) * head * .9;
  mk('line', { x1, y1, x2: ex, y2: ey, stroke: '#000', 'stroke-width': w + 3, 'stroke-linecap': 'round', opacity: .55 });
  mk('line', { x1, y1, x2: ex, y2: ey, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-dasharray': (w * 3) + ' ' + (w * 1.6) });
  mk('polygon', { points: [[x2, y2], [x2 - Math.cos(ang - .45) * head, y2 - Math.sin(ang - .45) * head], [x2 - Math.cos(ang + .45) * head, y2 - Math.sin(ang + .45) * head]].map(p => p.join(',')).join(' '), fill: color, stroke: '#000', 'stroke-width': 1.5 });
  // regola 2024: ogni casella costa 1,5 m, anche in diagonale
  const label = (Math.max(Math.abs(tx - fx), Math.abs(ty - fy)) * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m';
  const fs = Math.max(13, g.size * .34), mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - fs * .9, tw = label.length * fs * .58 + fs * .9;
  mk('rect', { x: mx - tw / 2, y: my - fs * .85, width: tw, height: fs * 1.45, rx: fs * .5, fill: 'rgba(15,12,8,.88)', stroke: color, 'stroke-width': 2 });
  mk('text', { x: mx, y: my + fs * .12, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = label;
}
function select(id) { selected = id; renderTokens(); renderTokList(); renderEditor(); }
function renderTokList() {
  const box = $('tlist'); box.innerHTML = '';
  tokens.slice().sort((a, b) => (a.owner ? 0 : 1) - (b.owner ? 0 : 1) || a.name.localeCompare(b.name)).forEach(t => {
    const d = document.createElement('div'); d.className = 'titem' + (selected === t.id ? ' sel' : '');
    d.innerHTML = '<span class="sw"></span><span class="n"></span><span class="meta"></span>';
    d.querySelector('.sw').style.background = t.color || '#7f1d1d';
    d.querySelector('.n').textContent = t.name;
    d.querySelector('.meta').textContent = [t.maxHp > 0 ? (t.hp ?? 0) + '/' + t.maxHp + ' PF' : '', t.owner ? memberName(t.owner) : 'Master'].filter(Boolean).join(' · ');
    d.onclick = () => { select(t.id); centerOn(t); };
    box.appendChild(d);
  });
  if (!tokens.length) box.innerHTML = '<p class="small muted">' + (isGm() ? 'Nessuna pedina: creane una con il pulsante qui sopra.' : 'Il Master non ha ancora messo pedine.') + '</p>';
}
function renderEditor() {
  const ed = $('editor'), t = tokens.find(x => x.id === selected);
  if (!t || (!isGm() && t.owner !== user.uid)) { ed.hidden = true; ed.dataset.id = ''; return; }
  ed.hidden = false;
  if (ed.dataset.id === t.id && ed.contains(document.activeElement)) return;   // non disturbare mentre si scrive
  ed.dataset.id = t.id;
  const upd = async f => { try { await updateDoc(doc(db, 'tables', tid, 'tokens', t.id), f); } catch (er) { toast(errMsg(er), true); } };
  if (!isGm()) {
    ed.innerHTML = '<h3 style="margin-top:0"></h3><div class="row"><label>PF</label><button class="btn" id="hpM">−</button><input type="number" id="eHp" style="width:70px"><span class="small muted">/ ' + (t.maxHp || 0) + '</span><button class="btn" id="hpP">＋</button></div>';
    ed.querySelector('h3').textContent = t.name;
  } else {
    const opts = '<option value="">Master (PNG o mostro)</option>' + members.filter(m => m.role === 'player').map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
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
      try { await deleteDoc(doc(db, 'tables', tid, 'tokens', t.id)); select(null); } catch (er) { toast(errMsg(er), true); }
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
  const busy = (cx, cy) => tokens.some(t => cx >= t.x && cx < t.x + (t.size || 1) && cy >= t.y && cy < t.y + (t.size || 1));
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

/* ---------- impostazioni della mappa (Master) ---------- */
function renderMapPanel() {
  if (!isGm()) return;
  const g = grid(), idle = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  idle('gSize', g.size); idle('gOx', g.ox); idle('gOy', g.oy); idle('gW', board.w); idle('gH', board.h);
  $('gShow').checked = !!g.show;
  $('mapState').textContent = board.mapUrl ? '✔ Mappa caricata (' + board.w + ' × ' + board.h + ' px)' : 'Nessuna immagine: si usa la griglia vuota.';
}
const saveBoard = async f => { try { await setDoc(doc(db, 'tables', tid, 'board', 'main'), f, { merge: true }); } catch (er) { toast(errMsg(er), true); } };
['gSize', 'gOx', 'gOy'].forEach(id => $(id).addEventListener('change', () => saveBoard({ grid: {
  size: Math.max(10, Math.min(500, Number($('gSize').value) || 50)), ox: Math.max(0, Number($('gOx').value) || 0), oy: Math.max(0, Number($('gOy').value) || 0), show: $('gShow').checked } })));
$('gShow').onchange = () => saveBoard({ grid: Object.assign({}, grid(), { show: $('gShow').checked }) });
$('gWHBtn').onclick = () => saveBoard({ w: Math.max(100, Math.min(20000, Number($('gW').value) || 1500)), h: Math.max(100, Math.min(20000, Number($('gH').value) || 1000)) });
$('mapFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (!/^image\//.test(file.type)) return toast('Scegli un file immagine (jpg, png, webp)', true);
  try {
    toast('Preparazione della mappa…');
    let blob = file, { w, h, img } = await imageInfo(file);
    // immagini enormi: ridotte a 6000 px di lato e ricompresse (più veloci da scaricare per tutti)
    if (file.size > 8e6 || Math.max(w, h) > 6000) {
      const k = Math.min(1, 6000 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
      blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', .9));
    }
    if (blob.size > 15e6) return toast('Immagine troppo grande anche dopo la compressione (massimo 15 MB)', true);
    toast('Caricamento della mappa…');
    const path = 'tables/' + tid + '/maps/' + Date.now() + '-' + file.name.replace(/[^\w.-]+/g, '_').slice(-60);
    const r = storageRef(storage, path);
    await uploadBytes(r, blob, { contentType: blob.type || file.type });
    const url = await getDownloadURL(r);
    const old = board.mapPath;
    await saveBoard({ mapUrl: url, mapPath: path, w, h });
    if (old) deleteObject(storageRef(storage, old)).catch(() => {});      // la vecchia immagine non serve più
    fitted = false; fit(); fitted = true;
    toast('Mappa caricata ✔');
  } catch (er) { toast(errMsg(er), true); }
};
function imageInfo(file) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight, img }); img.onerror = () => rej(new Error('Immagine non leggibile')); img.src = URL.createObjectURL(file); });
}

/* ---------- dadi ---------- */
// Formula: termini separati da + o −, ognuno "NdM" (anche con khN / klN) oppure un numero. Es. 1d20+5, 4d6kh3, 2d20kl1-1
function rnd(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + (a[0] % n); }
function rollFormula(f) {
  const src = String(f).replace(/\s+/g, '').toLowerCase().replace(/−/g, '-');
  if (!src || src.length > 80) throw new Error('Formula non valida');
  const parts = [], re = /([+-]?)([^+-]+)/g; let m, total = 0, crit = '';
  while ((m = re.exec(src))) {
    const sign = m[1] === '-' ? -1 : 1, term = m[2];
    const dm = term.match(/^(\d*)d(\d+)(k[hl]\d+)?$/);
    if (dm) {
      const n = Math.max(1, Math.min(100, Number(dm[1] || 1))), sides = Number(dm[2]);
      if (sides < 2 || sides > 1000) throw new Error('Dado non valido: d' + sides);
      const dice = Array.from({ length: n }, () => ({ r: rnd(sides), k: true }));
      if (dm[3]) {
        const keep = Math.max(1, Math.min(n, Number(dm[3].slice(2)))), high = dm[3][1] === 'h';
        const order = dice.map((d, i) => i).sort((a, b) => high ? dice[b].r - dice[a].r : dice[a].r - dice[b].r);
        dice.forEach(d => d.k = false); order.slice(0, keep).forEach(i => dice[i].k = true);
      }
      const sum = dice.filter(d => d.k).reduce((a, d) => a + d.r, 0);
      total += sign * sum; parts.push({ sign, dice });
      const kept = dice.filter(d => d.k);
      if (sides === 20 && kept.length === 1) crit = kept[0].r === 20 ? 'max' : kept[0].r === 1 ? 'min' : crit;
    } else if (/^\d+$/.test(term)) { const v = Number(term); total += sign * v; parts.push({ sign, value: v }); }
    else throw new Error('Formula non valida: ' + term);
  }
  if (!parts.length) throw new Error('Formula non valida');
  return { total, parts, crit };
}
const modStr = () => { const m = parseInt($('mod').value, 10) || 0; return m ? (m > 0 ? '+' + m : String(m)) : ''; };
async function roll(formula) {
  let r;
  try { r = rollFormula(formula); } catch (er) { return toast(er.message, true); }
  const label = $('rollLabel').value.trim().slice(0, 40); $('rollLabel').value = '';
  try {
    await setDoc(doc(collection(db, 'tables', tid, 'rolls')), { by: user.uid, name: user.displayName || memberName(user.uid), formula: String(formula).slice(0, 80), label, total: r.total, parts: r.parts, crit: r.crit, ts: Date.now() });
  } catch (er) { toast(errMsg(er), true); }
}
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => roll('1d' + b.dataset.d + modStr()));
$('advBtn').onclick = () => roll('2d20kh1' + modStr());
$('disBtn').onclick = () => roll('2d20kl1' + modStr());
$('rollBtn').onclick = () => { const f = $('formula').value.trim(); if (f) roll(f); };
$('formula').addEventListener('keydown', e => { if (e.key === 'Enter') $('rollBtn').click(); });
$('clearRolls').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  try { const b = writeBatch(db); rolls.forEach(r => b.delete(doc(db, 'tables', tid, 'rolls', r.id))); await b.commit(); } catch (er) { toast(errMsg(er), true); }
};
const detText = r => (r.parts || []).map((pt, i) => (i > 0 || pt.sign < 0 ? (pt.sign < 0 ? ' − ' : ' + ') : '') +
  (pt.dice ? '[' + pt.dice.map(x => x.k ? x.r : '(' + x.r + ')').join(', ') + ']' : pt.value)).join('');
let seenRolls = null, rollsLoaded = false;
function renderRolls() {
  const box = $('rolls');
  // i tiri già presenti all'apertura finiscono solo nello storico; il riquadro compare per quelli nuovi
  const fresh = seenRolls ? rolls.filter(r => !seenRolls.has(r.id)) : [];
  if (rollsLoaded) seenRolls = new Set(rolls.map(r => r.id));
  fresh.slice(0, 4).reverse().forEach(rollPopup);
  box.innerHTML = rolls.map(r => '<div class="roll' + (r.crit ? ' ' + r.crit : '') + '" style="border-left-color:' + userColor(r.by) + '">' +
    '<div class="top"><div><span class="who" style="color:' + userColor(r.by) + '">' + esc(r.name || memberName(r.by)) + '</span>' + (r.label ? '<span class="small muted"> · ' + esc(r.label) + '</span>' : '') + '</div>' +
    '<div class="tot">' + esc(r.total) + '</div></div><div class="det">' + esc(r.formula + ' → ' + detText(r)) + ' · ' + new Date(r.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</div></div>').join('') ||
    '<p class="small muted">Nessun tiro ancora.</p>';
}
function rollPopup(r) {
  const d = document.createElement('div');
  d.className = 'rpop' + (r.crit ? ' ' + r.crit : ''); d.style.borderLeftColor = userColor(r.by);
  d.innerHTML = '<span class="rt"></span><span class="ri"><div class="rw"></div><div class="rd"></div></span>';
  d.querySelector('.rt').textContent = r.total;
  const w = d.querySelector('.rw'); w.style.color = userColor(r.by);
  w.textContent = (r.name || memberName(r.by)) + (r.label ? ' · ' + r.label : '') + (r.crit === 'max' ? '  · 20 naturale!' : r.crit === 'min' ? '  · 1 naturale' : '');
  d.querySelector('.rd').textContent = r.formula + ' → ' + detText(r);
  const box = $('rollPops'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 400); };
  d.onclick = close; setTimeout(close, 6000);
}

/* ---------- schede ---------- */
document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === t.dataset.pane));
});
applyCam();
