// Camera della vista 2D: trascinare lo sfondo, rotellina o barra laterale (+ / −) per lo zoom, W A S D o frecce per scorrere.
// Sul telefono/tablet: un dito sposta la vista, due dita (pizzico) zoomano e spostano, in 2D e in 3D.
import { $, vp, world, S, grid, select, tools, emit, on, hooks } from './stato.js';

const cam = S.cam;
// durante il movimento la mappa diventa un livello della scheda video (fluido sul telefono); poco dopo l'ultimo
// movimento torna normale e si ridisegna nitida alla nuova grandezza
let stillT = 0;
export function applyCam() {
  world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
  world.classList.add('moving'); clearTimeout(stillT); stillT = setTimeout(() => world.classList.remove('moving'), 250);
  emit('camera');
}
export function fit() {
  const r = vp.getBoundingClientRect(), b = S.board;
  cam.z = Math.max(.1, Math.min(3, Math.min(r.width / b.w, r.height / b.h) * .95));
  cam.x = (r.width - b.w * cam.z) / 2; cam.y = (r.height - b.h * cam.z) / 2; applyCam();
}
export function centerOn(t) {
  const r = vp.getBoundingClientRect(), g = grid(), s = (t.size || 1) / 2;
  cam.x = r.width / 2 - (g.ox + (t.x + s) * g.size) * cam.z; cam.y = r.height / 2 - (g.oy + (t.y + s) * g.size) * cam.z; applyCam();
}
// da coordinate dello schermo a coordinate della mappa (pixel dell'immagine)
export const toWorld = e => { const r = vp.getBoundingClientRect(); return { x: (e.clientX - r.left - cam.x) / cam.z, y: (e.clientY - r.top - cam.y) / cam.z }; };

// zoom verso un punto della vista (di base il centro): quel punto resta fermo sullo schermo
const Z_MIN = .1, Z_MAX = 4;
export function zoomTo(nz, mx, my) {
  const r = vp.getBoundingClientRect(); if (mx === undefined) { mx = r.width / 2; my = r.height / 2; }
  nz = Math.max(Z_MIN, Math.min(Z_MAX, nz));
  cam.x = mx - (mx - cam.x) * nz / cam.z; cam.y = my - (my - cam.y) * nz / cam.z; cam.z = nz; applyCam();
}
vp.addEventListener('wheel', e => {
  e.preventDefault();
  if (S.mode3d) return;                                       // in 3D la rotellina la usa vista3d.js
  const r = vp.getBoundingClientRect();
  zoomTo(cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

// barra dello zoom a lato della mappa (come in Roll20): + / − a scatti, il cursore in mezzo per scorrere.
// La scala è logaritmica: ogni tratto della barra ingrandisce dello stesso fattore.
const zr = $('zRange'), L0 = Math.log(Z_MIN), L1 = Math.log(Z_MAX);
const zToR = z => Math.round((Math.log(z) - L0) / (L1 - L0) * 100), rToZ = v => Math.exp(L0 + (L1 - L0) * v / 100);
zr.oninput = () => zoomTo(rToZ(Number(zr.value)));
$('zIn').onclick = () => zoomTo(cam.z * 1.25);
$('zOut').onclick = () => zoomTo(cam.z / 1.25);
['pointerdown', 'wheel', 'dblclick'].forEach(ev => $('zoomBar').addEventListener(ev, e => e.stopPropagation(), { passive: true }));
on('camera', () => { if (document.activeElement !== zr) zr.value = zToR(cam.z); });

/* ---------- pizzico con due dita ---------- */
// Si ascolta prima di tutto il resto (fase di cattura): il secondo dito annulla quello che stava facendo
// il primo (trascinare una pedina, spostare la vista, guardarsi intorno in 3D) e da lì in poi si zooma.
const touches = new Map();
let pinch = null;
const two = () => [...touches.values()].slice(0, 2);
const dist = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
const mid = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
vp.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || e.target.closest('#toolbar, #propPanel, #selBar')) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    pan = null; vp.classList.remove('panning');
    if (hooks.cancelTokDrag) hooks.cancelTokDrag();
    if (hooks.cancelHold) hooks.cancelHold();
    if (hooks.cancel3dLook) hooks.cancel3dLook();
    const r = vp.getBoundingClientRect(), p = two(), m = mid(p);
    pinch = { d: dist(p), mx: m.x - r.left, my: m.y - r.top, z: cam.z, cx: cam.x, cy: cam.y, fov: 1 };
    S.pinching = true;
    e.stopImmediatePropagation(); e.preventDefault();
  }
}, true);
window.addEventListener('pointermove', e => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinch || touches.size < 2) return;
  e.stopPropagation();
  const r = vp.getBoundingClientRect(), p = two(), m = mid(p), k = dist(p) / pinch.d;
  if (S.mode3d) { if (hooks.zoom3d) hooks.zoom3d(k / pinch.fov); pinch.fov = k; return; }
  const nz = Math.max(.1, Math.min(4, pinch.z * k)), mx = m.x - r.left, my = m.y - r.top;
  // il punto della mappa che stava sotto le dita resta sotto le dita
  cam.x = mx - (pinch.mx - pinch.cx) * nz / pinch.z; cam.y = my - (pinch.my - pinch.cy) * nz / pinch.z; cam.z = nz; applyCam();
}, true);
const lift = e => {
  if (!touches.delete(e.pointerId)) return;
  if (touches.size < 2 && pinch) { pinch = null; setTimeout(() => { if (!pinch) S.pinching = false; }, 0); }
};
window.addEventListener('pointerup', lift, true);
window.addEventListener('pointercancel', lift, true);

let pan = null;
vp.addEventListener('pointerdown', e => {
  if (S.pinching) return;
  if (S.mode3d || e.target.closest('#toolbar, #propPanel, #selBar')) return;     // pannelli sopra la mappa; in 3D comanda vista3d.js
  const tl = tools[S.tool];
  // strumento attivo (il tasto centrale sposta sempre la vista; con Seleziona anche il destro su un punto libero)
  const freeRight = tl && tl.panRight && e.button === 2 && !e.target.closest('.token');
  if (tl && e.button !== 1 && !freeRight) { e.preventDefault(); tl.down(e); return; }
  if (e.target.closest('.token') && e.button !== 1) return;  // le pedine si trascinano da sole (pedine.js)
  pan = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  vp.classList.add('panning'); vp.setPointerCapture(e.pointerId);
});
vp.addEventListener('pointermove', e => {
  if (S.pinching) return;
  const tl = tools[S.tool];
  if (tl && tl.move) tl.move(e);
  if (!pan) return;
  cam.x = pan.cx + e.clientX - pan.sx; cam.y = pan.cy + e.clientY - pan.sy;
  if (Math.abs(e.clientX - pan.sx) + Math.abs(e.clientY - pan.sy) > 4) pan.moved = true;
  applyCam();
});
vp.addEventListener('pointerup', () => {
  if (pan && !pan.moved && S.selected) select(null);     // clic sullo sfondo: deseleziona
  pan = null; vp.classList.remove('panning');
});
vp.addEventListener('contextmenu', e => e.preventDefault());
// Niente "trascina e rilascia" né selezione del testo del browser sulla mappa: se parte (per esempio fermandosi
// un attimo mentre si disegna) il browser si prende il mouse, compare il divieto e il disegno si interrompe.
document.addEventListener('dragstart', e => e.preventDefault());
document.addEventListener('selectstart', e => { if (e.target.closest && e.target.closest('#viewport') && !e.target.closest('input,textarea,select,[contenteditable]')) e.preventDefault(); });
vp.addEventListener('pointercancel', () => { pan = null; vp.classList.remove('panning'); });

// W A S D / frecce (Maiusc = più veloce); non mentre si scrive in un campo
const PAN_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [1, 0], arrowleft: [1, 0], d: [-1, 0], arrowright: [-1, 0] };
const held = {}; let panLoop = null;
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (S.mode3d || !PAN_KEYS[k] || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select,[contenteditable]')) return;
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
window.addEventListener('resize', () => { if (!S.fitted) fit(); });
$('fitBtn').onclick = fit;
applyCam();
