// Luci in 3D: le stesse del 2D (luci.js). Pavimento, muri, oggetti e sagome sono illuminati da luci vere (calde)
// poste sulle sorgenti; sul pavimento c'è anche lo stesso disegno della luce del 2D (buio dove la luce non arriva,
// ombre dei muri comprese). L'illuminazione di base si abbassa con la scena: fioca = penombra, buia = nero ai giocatori.
// Sul PC le luci più vicine alla telecamera fanno anche ombra (i muri le fermano); sul telefono niente ombre.
import { S, hooks, isGm } from './stato.js';
import { v3, k3 } from './modelli3d.js';
import { level, sources, lightAt } from './luci.js';

const POOL = 6, SHADOWS = 3;                       // luci vere al massimo (le più vicine alla telecamera), di cui con ombra
const phone = () => matchMedia('(pointer: coarse)').matches;
// quanto resta dell'illuminazione di base: luminosa = tutta; fioca = penombra; buia = niente ai giocatori, poca al Master
const baseOf = lv => lv === 'luminosa' ? 1 : lv === 'fioca' ? .38 : (isGm() ? .3 : 0);

export function initLights3D(T, sc, r, hemi, dl, dl2) {
  v3.amb = { hemi, dl, dl2, h0: hemi.intensity, d0: dl.intensity, d20: dl2.intensity };
  r.shadowMap.enabled = false; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false;
  v3.pts = [];
  for (let i = 0; i < POOL; i++) {
    const p = new T.PointLight(0xffb36b, 0, 10, 1.2);
    if (i < SHADOWS && !phone()) { p.castShadow = true; p.shadow.mapSize.set(512, 512); p.shadow.bias = -0.004; p.shadow.camera.near = 0.2; }
    sc.add(p); v3.pts.push(p);
  }
}

// da richiamare quando cambia qualcosa (luci, muri, oggetti, pedine, illuminazione) e ogni tanto mentre ci si muove
export function applyLights3D() {
  if (!v3.on || !v3.amb) return;
  const T = v3.T, lv = level(), f = baseOf(lv), dark = lv !== 'luminosa', k = k3(), m = S.board;
  const a = v3.amb; a.hemi.intensity = a.h0 * f; a.dl.intensity = a.d0 * f; a.dl2.intensity = a.d20 * f;
  // ombre: solo al buio o in penombra, sul PC; muri e oggetti le fanno
  const wantSh = dark && !phone();
  if (v3.renderer.shadowMap.enabled !== wantSh) {
    v3.renderer.shadowMap.enabled = wantSh;
    v3.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(mm => { mm.needsUpdate = true; }); });
  }
  if (wantSh) [v3.wallGrp, v3.propGrp].forEach(g => g && g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }));
  // pavimento: illuminato dalle luci vere (la luce cala allontanandosi) e coperto dallo stesso disegno della luce
  // del 2D, che mette il buio dove la luce non arriva (anche dietro i muri, come in 2D)
  const W = m.w * k, H = m.h * k, cv = document.getElementById('lightCv');
  if (!v3.darkMesh || v3.darkMesh.userData.W !== W || v3.darkMesh.userData.H !== H) {
    if (v3.darkMesh) { v3.scene.remove(v3.darkMesh); v3.darkMesh.material.map.dispose(); v3.darkMesh.material.dispose(); v3.darkMesh.geometry.dispose(); }
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(W / 2, 0.012, H / 2); mesh.renderOrder = 1;
    mesh.userData = { W, H }; v3.darkMesh = mesh; v3.scene.add(mesh);
  }
  v3.darkMesh.visible = dark;
  if (dark && v3.lightTexDirty) { v3.darkMesh.material.map.needsUpdate = true; v3.lightTexDirty = false; }
  // luci vere sulle sorgenti più vicine alla telecamera
  const cam = v3.camera.position, src = dark ? sources() : [];
  const list = src.map(s => {
    const x = s.x * k, z = s.y * k, y = s.k[0] === 't' ? 1.6 : s.k[0] === 'l' ? 2.2 : 1.1;
    return { x, y, z, R: (s.b + s.d) * k, b: s.b * k, dd: (x - cam.x) ** 2 + (z - cam.z) ** 2 };
  }).sort((p, q) => p.dd - q.dd).slice(0, POOL);
  v3.pts.forEach((p, i) => {
    const s = list[i];
    if (!s) { p.intensity = 0; return; }
    p.position.set(s.x, s.y, s.z); p.distance = s.R * 1.05;
    p.intensity = 2.2 + s.b * 0.8 + (s.R - s.b) * 0.25;
    if (p.castShadow) p.shadow.camera.far = s.R * 1.1;
  });
  if (wantSh) v3.renderer.shadowMap.needsUpdate = true;
  // sagome: al buio completo i giocatori non le vedono
  Object.entries(v3.standees || {}).forEach(([id, st]) => {
    const t = S.tokens.find(x => x.id === id); if (!t) return;
    const g = S.board && t ? lightAt(st.pos[0] / k, st.pos[1] / k) : 1;
    st.grp.visible = isGm() || !dark || g > .04;
  });
}
hooks.lights3D = () => { v3.lightTexDirty = true; applyLights3D(); };
