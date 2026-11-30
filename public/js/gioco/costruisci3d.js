// Costruzione in 3D (solo Master, solo da PC): «🏗️ Costruisci» nella vista 3D apre la finestra degli oggetti.
// - Scegli un oggetto: il modello vero segue il mouse sul pavimento, verde se si può mettere, rosso se sbatte contro
//   un muro o un oggetto che blocca. Clic per piazzarlo (si continua finché non lo togli: riclic o tasto destro).
// - Puntando un tavolo (o un mobile) gli oggetti piccoli ci vanno sopra.
// - Aggancio come in 2D (casella, quarto di casella, retro sul muro); Ctrl tenuto premuto = posizione libera.
// - Clic su un oggetto: selezionato (riquadro giallo e barra con ruota/grandezza/elimina); trascinalo per spostarlo.
//   R / Maiusc+R ruota di 45°, Alt + rotella di 15°, Canc elimina, Esc deseleziona (di nuovo: esce).
// - «⬇️ Dall'alto»: telecamera che guarda giù sulla mappa; di nuovo: torna com'eri.
// I dati e il salvataggio (con annulla) sono quelli di oggetti.js; qui solo il puntatore e la grafica in 3D.
import { $, S, isGm, grid, on, hooks, phone } from './stato.js';
import { setTool } from './menu.js';
import { build, propCells, cellsOfProp } from './oggetti.js';
import { v3, k3, buildProp, liftOf } from './modelli3d.js';

const active = () => !!S.mode3d && S.tool === 'props' && isGm() && !phone();
let drag = null, placing = null, lastE = null;
let ghost = null, ghostKey = '', ghostMats = [], ghostBad = null;
let helper = null, helperId = '', frame = 0;

/* ---------- raggi: punto sul pavimento e oggetto sotto il mouse ---------- */
function ray(e) {
  const r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new v3.T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  return v3.ray.ray;
}
// punto del pavimento (coordinate della mappa) sotto il mouse
function floorAt(e) {
  const rr = ray(e), k = k3();
  if (rr.direction.y > -1e-4) return null;
  const t = -rr.origin.y / rr.direction.y;
  return { x: (rr.origin.x + rr.direction.x * t) / k, y: (rr.origin.z + rr.direction.z * t) / k };
}
// oggetto della scena sotto il mouse: [id, punto colpito (mappa)]
function propHit(e) {
  if (!v3.propGrp) return null;
  ray(e);
  const h = v3.ray.intersectObjects(v3.propGrp.children, true)[0];
  if (!h) return null;
  let o = h.object; while (o && !o.userData.propId) o = o.parent;
  return o ? { id: o.userData.propId, x: h.point.x / k3(), y: h.point.z / k3() } : null;
}
const isSurface = id => { const o = S.props.find(p => p.id === id), m = o && build.model(o.k); return m && !m.pass && !m.sopra; };

/* ---------- dove andrebbe l'oggetto scelto ---------- */
function candidate(e) {
  const k = build.kind(); if (!k) return null;
  const md = build.model(k);
  let p = null;
  if (md && md.sopra) { const h = propHit(e); if (h && isSurface(h.id)) p = h; }   // puntando un mobile: sul suo piano
  if (!p) p = floorAt(e);
  if (!p) return null;
  const rot = build.rot();
  const [x, y] = e.ctrlKey ? [Math.round(p.x), Math.round(p.y)] : build.snap(k, rot, 1, p.x, p.y);
  return { k, x, y, rot, s: 1 };
}
// sbatte? (oggetti che bloccano: caselle già occupate, o un muro che attraversa l'ingombro)
function blocked(o) {
  const f = build.foot(o.k); if (!f || f[4]) return false;
  const busy = propCells();
  for (const c of cellsOfProp(o)) if (busy.has(c)) return true;
  return hitsWall(o, f);
}
function hitsWall(o, f) {
  const g = grid(), u = g.size / 1.5 * (o.s || 1), W = f[0] * u / 2 - 2, D = f[1] * u / 2 - 2;
  const a = (o.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const loc = (x, y) => { const dx = x - o.x, dy = y - o.y; return [dx * ca + dy * sa, -dx * sa + dy * ca]; };
  return (S.walls || []).some(w => {
    if (w.t === 'door' && w.open) return false;
    const [x1, y1] = loc(w.x1, w.y1), [x2, y2] = loc(w.x2, w.y2);
    // segmento contro rettangolo [-W, W] × [-D, D] (taglio di Liang-Barsky)
    let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
    for (const [p, q] of [[-dx, x1 + W], [dx, W - x1], [-dy, y1 + D], [dy, D - y1]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  });
}

/* ---------- fantasma dell'oggetto scelto ---------- */
function dropGhost() { if (ghost) { v3.scene.remove(ghost); ghost = null; ghostKey = ''; ghostMats = []; ghostBad = null; } }
function showGhost(c) {
  if (!c) { dropGhost(); return; }
  if (ghostKey !== c.k) {
    dropGhost();
    ghost = buildProp({ k: c.k, x: 0, y: 0, rot: 0, s: 1 }, 0);   // il modello arriva quando è scaricato
    ghost.userData.styled = false; ghostKey = c.k;
    v3.scene.add(ghost);
  }
  const k = k3();
  ghost.position.set(c.x * k, liftOf(Object.assign({ id: '' }, c), S.props), c.y * k);
  ghost.rotation.y = -(c.rot || 0) * Math.PI / 180;
  const bad = blocked(c);
  if (ghost.userData.styled && bad !== ghostBad) paintGhost(bad);
  ghost.userData.bad = bad;
}
// materiali propri (copiati), trasparenti e colorati: verde = si può, rosso = sbatte
function styleGhost() {
  if (!ghost || ghost.userData.styled || !ghost.children.length) return;
  let any = false;
  ghost.traverse(m => {
    if (!m.isMesh) return;
    any = true;
    const mat = m.material.clone(); mat.transparent = true; mat.opacity = .62; mat.depthWrite = false;
    m.material = mat; ghostMats.push(mat);
  });
  if (!any) return;
  ghost.userData.styled = true; ghostBad = null;
  paintGhost(!!ghost.userData.bad);
}
function paintGhost(bad) {
  ghostBad = bad;
  ghostMats.forEach(m => { if (m.emissive) { m.emissive.set(bad ? 0xd23b3b : 0x3fb950); m.emissiveIntensity = .55; } else if (m.color) m.color.set(bad ? 0xd23b3b : 0x3fb950); });
}

/* ---------- selezione: riquadro giallo intorno all'oggetto ---------- */
const groupOf = id => v3.propGrp && v3.propGrp.children.find(g => g.userData.propId === id);
function updHelper() {
  const id = active() ? build.sel() : null, G = id && groupOf(id);
  if (!G) { if (helper) { v3.scene.remove(helper); helper = null; helperId = ''; } return; }
  if (!helper || helperId !== id || helper.object !== G) {
    if (helper) v3.scene.remove(helper);
    helper = new v3.T.BoxHelper(G, 0xffd34d); helper.material.depthTest = false; helper.renderOrder = 10;
    helperId = id; v3.scene.add(helper);
  }
  helper.update();
}

/* ---------- puntatore (chiamato da vista3d.js) ---------- */
hooks.build3d = {
  active,
  down(e) {
    if (e.button !== 0) return false;
    lastE = e;
    const h = propHit(e), k = build.kind(), md = k && build.model(k);
    if (h && !(md && md.sopra && isSurface(h.id))) {           // oggetto esistente: selezionalo e trascinalo
      const o = build.eff().find(p => p.id === h.id); if (!o) return false;
      build.select(h.id);
      const f = floorAt(e) || { x: o.x, y: o.y };
      drag = { id: o.id, o, dx: o.x - f.x, dy: o.y - f.y, sx: e.clientX, sy: e.clientY, moved: false };
      return true;
    }
    if (k) { placing = { sx: e.clientX, sy: e.clientY }; return true; }
    return false;                                              // vuoto e niente scelto: la telecamera si gira
  },
  move(e, camDrag) {
    lastE = e;
    if (drag) {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return true;
      drag.moved = true;
      const f = floorAt(e); if (!f) return true;
      const o = drag.o, px = f.x + drag.dx, py = f.y + drag.dy;
      const [x, y] = e.ctrlKey ? [Math.round(px), Math.round(py)] : build.snap(o.k, o.rot || 0, o.s, px, py);
      drag.res = { x, y };
      const G = groupOf(o.id), k = k3();
      if (G) { G.position.x = x * k; G.position.z = y * k; }
      $('propSel').hidden = true;
      return true;
    }
    showGhost(candidate(e));
    v3.renderer.domElement.style.cursor = build.kind() ? 'crosshair' : (propHit(e) ? 'pointer' : '');
    return !camDrag;                                           // senza tasto premuto: niente evidenziazione di pedine e caselle
  },
  up(e, camDrag) {
    if (drag) {
      const d = drag; drag = null;
      if (d.moved && d.res && (d.res.x !== d.o.x || d.res.y !== d.o.y)) build.move(d.id, d.res.x, d.res.y);
      build.placeSel();
      return true;
    }
    if (placing) {
      const p = placing; placing = null;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) {
        const c = candidate(e);
        if (c) { const id = build.place(c.x, c.y); if (id) build.select(null); }
      }
      return true;
    }
    if (camDrag && !camDrag.moved && e.button === 0 && build.sel()) build.select(null);   // clic sul vuoto: deseleziona
    return true;
  },
  context() { return build.dropKind(); },
  wheel(e) {
    if (!e.altKey) return false;
    const d = e.deltaY > 0 ? 15 : -15;
    if (build.sel()) build.rotate(build.sel(), d); else { build.rotatePlacement(d); if (lastE) showGhost(candidate(lastE)); }
    return true;
  },
  rebuilt() { if (helper) { v3.scene.remove(helper); helper = null; helperId = ''; } },
  tick() {
    if (!active()) { if (ghost) dropGhost(); if (helper) updHelper(); return; }
    styleGhost();
    if (!build.kind() && ghost) dropGhost();
    updHelper();
    if (++frame % 3 === 0 && build.sel() && !drag) build.placeSel();    // la barra segue l'oggetto mentre la telecamera si muove
  },
};
// posizione sullo schermo di un oggetto (per la barra sopra l'oggetto selezionato)
hooks.project3d = o => {
  if (!v3.camera) return null;
  const md = build.model(o.k), k = k3(), r = v3.renderer.domElement.getBoundingClientRect();
  const v = new v3.T.Vector3(o.x * k, ((md ? md.h : 1.2) + .25) * (o.s || 1) + liftOf(o, S.props), o.y * k).project(v3.camera);
  if (v.z > 1 || v.z < -1) return null;
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
};

/* ---------- pulsanti ---------- */
$('build3dBtn').onclick = () => setTool(S.tool === 'props' ? 'move' : 'props');
// vista dall'alto: la telecamera libera sopra il centro della mappa, che guarda giù
$('top3dBtn').onclick = () => {
  if (v3.top) {
    const t = v3.top; v3.top = null;
    Object.assign(v3, { viewer: t.viewer, yaw: t.yaw, pitch: t.pitch }); v3.free = t.free;
    if (!t.viewer) v3.camPos = null;
  } else {
    v3.top = { viewer: v3.viewer, free: v3.free && Object.assign({}, v3.free), yaw: v3.yaw, pitch: v3.pitch };
    const m = S.board, k = k3();
    v3.viewer = ''; v3.camPos = null;
    v3.free = { x: m.w * k / 2, y: Math.max(m.w, m.h) * k * .9, z: m.h * k / 2 };
    v3.yaw = 0; v3.pitch = -Math.PI / 2 + .001;
  }
  ui();
};
function ui() {
  $('build3dBtn').classList.toggle('on', S.tool === 'props' && !!S.mode3d);
  $('top3dBtn').classList.toggle('on', !!v3.top);
  if (!active()) { dropGhost(); drag = null; placing = null; }
}
on('strumento', ui);
let leaveOn = false;
on('modo3d', () => {
  if (!leaveOn && v3.renderer) { leaveOn = true; v3.renderer.domElement.addEventListener('pointerleave', () => { if (!drag) dropGhost(); }); }
  ui();
});
