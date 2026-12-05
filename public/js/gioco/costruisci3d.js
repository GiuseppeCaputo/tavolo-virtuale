// Costruzione in 3D (solo Master, solo da PC): «🏗️ Costruisci» nella vista 3D apre la finestra degli oggetti.
// - Scegli un oggetto: il modello vero segue il mouse sul pavimento, verde se si può mettere, rosso se sbatte contro
//   un muro o un oggetto che blocca. Clic per piazzarlo (si continua finché non lo togli: riclic o tasto destro).
// - Puntando un tavolo (o un mobile) gli oggetti piccoli ci vanno sopra.
// - Aggancio come in 2D (casella, quarto di casella); i mobili da muro e gli oggetti appesi vicino a un muro
//   si girano da soli con il retro contro il muro. Ctrl tenuto premuto = posizione libera.
// - Con un oggetto scelto il clic piazza sempre, anche puntando un oggetto già messo (niente selezione).
// - Clic su un oggetto: selezionato (riquadro giallo e barra con ruota/grandezza/elimina); trascinalo per spostarlo.
//   R / Maiusc+R ruota di 45°, Alt + rotella di 15°, Canc elimina, Ctrl+D (o ⧉) duplica, Esc deseleziona (di nuovo: esce).
// I dati e il salvataggio (con annulla) sono quelli di oggetti.js; qui solo il puntatore e la grafica in 3D.
import { $, S, isGm, grid, on, hooks, phone } from './stato.js';
import { setTool } from './menu.js';
import { build, propCells, cellsOfProp } from './oggetti.js';
import { v3, k3, buildProp, liftOf, WALL_T } from './modelli3d.js';

const active = () => !!S.mode3d && S.tool === 'props' && isGm() && !phone();
let drag = null, placing = null, lastE = null, ctrl = false;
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
function candidate(e, free = e.ctrlKey) {
  const k = build.kind(); if (!k) return null;
  const md = build.model(k);
  let p = null;
  if (md && md.sopra) { const h = propHit(e); if (h && isSurface(h.id)) p = h; }   // puntando un mobile: sul suo piano
  if (!p) p = floorAt(e);
  if (!p) return null;
  const rot = build.rot(), s = build.scale();
  if (!free && md && md.muro) { const w = wallSnap(k, s, p.x, p.y); if (w) return { k, x: w.x, y: w.y, rot: w.rot, s }; }
  const [x, y] = free ? [Math.round(p.x), Math.round(p.y)] : build.snap(k, rot, s, p.x, p.y);
  return { k, x, y, rot, s };
}
// mobili da muro e oggetti appesi: il muro più vicino al mouse (entro circa una casella) decide
// rotazione (retro contro il muro, davanti verso la stanza) e posizione (appoggiato alla faccia del muro;
// lungo i muri dritti a mezza casella, senza uscire dal muro)
function wallSnap(k, s, px, py) {
  const f = build.foot(k); if (!f) return null;
  const g = grid(), u = g.size / 1.5 * (s || 1), W = f[0] * u, D = f[1] * u, reach = Math.max(g.size, D / 2 + g.size * .6);
  let best = null;
  (S.walls || []).forEach(w => {
    if (w.t === 'door' || w.t === 'secret') return;            // sulle porte niente mobili
    if (['muretto', 'staccionata', 'grata'].includes(w.st)) return;   // né su muretti, staccionate e inferriate
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1, L = Math.hypot(dx, dy); if (L < 1) return;
    const t = Math.max(0, Math.min(1, ((px - w.x1) * dx + (py - w.y1) * dy) / (L * L)));
    const d = Math.hypot(px - (w.x1 + dx * t), py - (w.y1 + dy * t));
    if (d <= reach && (!best || d < best.d)) best = { w, dx, dy, L, t, d };
  });
  if (!best) return null;
  const { w, dx, dy, L } = best, ux = dx / L, uy = dy / L;
  let nx = -uy, ny = ux;                                         // normale verso il lato del mouse
  if ((px - w.x1) * nx + (py - w.y1) * ny < 0) { nx = -nx; ny = -ny; }
  let a = ((px - w.x1) * ux + (py - w.y1) * uy);                 // distanza lungo il muro
  const q = g.size / 2;
  const half = (v, o) => o + Math.round((v - o) / q) * q;        // mezza casella della griglia
  if (Math.abs(uy) < 1e-6) a = (half(w.x1 + a * ux, g.ox) - w.x1) * Math.sign(ux);
  else if (Math.abs(ux) < 1e-6) a = (half(w.y1 + a * uy, g.oy) - w.y1) * Math.sign(uy);
  a = L > W ? Math.max(W / 2, Math.min(L - W / 2, a)) : L / 2;
  const off = D / 2 + WALL_T / 2 / k3();
  const x = w.x1 + ux * a + nx * off, y = w.y1 + uy * a + ny * off;
  const rot = ((Math.round(Math.atan2(-nx, ny) * 180 / Math.PI) % 360) + 360) % 360;
  return { x: Math.round(x), y: Math.round(y), rot };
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
  ghost.scale.setScalar(c.s || 1);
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
    const h = propHit(e), k = build.kind();
    if (h && !k) {                                             // niente in mano: l'oggetto puntato si seleziona e si trascina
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
      const md = build.model(o.k), ws = !e.ctrlKey && md && md.muro ? wallSnap(o.k, o.s, px, py) : null;
      const [x, y] = ws ? [ws.x, ws.y] : e.ctrlKey ? [Math.round(px), Math.round(py)] : build.snap(o.k, o.rot || 0, o.s, px, py);
      drag.res = { x, y, rot: ws ? ws.rot : (o.rot || 0) };
      const G = groupOf(o.id), k = k3();
      if (G) { G.position.x = x * k; G.position.z = y * k; G.rotation.y = -drag.res.rot * Math.PI / 180; }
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
      if (d.moved && d.res && (d.res.x !== d.o.x || d.res.y !== d.o.y || d.res.rot !== (d.o.rot || 0))) build.move(d.id, d.res.x, d.res.y, d.res.rot);
      build.placeSel();
      return true;
    }
    if (placing) {
      const p = placing; placing = null;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) {
        const c = candidate(e);
        if (c) { const id = build.place(c.x, c.y, c.rot); if (id) build.select(null); }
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
    if (build.sel()) build.rotate(build.sel(), d); else { build.rotatePlacement(d); if (lastE) showGhost(candidate(lastE, ctrl)); }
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

// Ctrl premuto o lasciato senza muovere il mouse: il fantasma passa subito tra libero e agganciato
function ctrlKey(e) {
  if (e.key !== 'Control' || e.repeat) return;
  ctrl = e.type === 'keydown';
  if (active() && lastE && build.kind() && !drag) showGhost(candidate(lastE, ctrl));
}
window.addEventListener('keydown', ctrlKey);
// R: il fantasma gira subito (prima aspettava che si muovesse il mouse)
window.addEventListener('keydown', e => {
  if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && active() && lastE && build.kind() && !drag && !e.target.closest('input,textarea,select,[contenteditable]')) showGhost(candidate(lastE, ctrl));
});
// modifiche non ancora salvate (ruota, grandezza, sposta): l'oggetto in 3D cambia subito
hooks.propLocal = (id, f) => {
  const G = groupOf(id), k = k3(); if (!G) return;
  if (f.x !== undefined) G.position.x = f.x * k;
  if (f.y !== undefined) G.position.z = f.y * k;
  if (f.rot !== undefined) G.rotation.y = -f.rot * Math.PI / 180;
  if (f.s !== undefined) G.scale.setScalar(f.s);
};
window.addEventListener('keyup', ctrlKey);
window.addEventListener('blur', () => { ctrl = false; });

/* ---------- pulsanti ---------- */
$('build3dBtn').onclick = () => setTool(S.tool === 'props' ? 'move' : 'props');
function ui() {
  $('build3dBtn').classList.toggle('on', S.tool === 'props' && !!S.mode3d);
  if (!active()) { dropGhost(); drag = null; placing = null; }
}
on('strumento', ui);
let leaveOn = false;
on('modo3d', () => {
  if (!leaveOn && v3.renderer) { leaveOn = true; v3.renderer.domElement.addEventListener('pointerleave', () => { if (!drag) dropGhost(); }); }
  ui();
});
