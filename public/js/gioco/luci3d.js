// Luci in 3D: le stesse del 2D (luci.js). Pavimento, muri, oggetti e sagome sono illuminati da luci vere (calde)
// poste sulle sorgenti; sul pavimento c'è anche lo stesso disegno della luce del 2D (buio dove la luce non arriva,
// ombre dei muri comprese). L'illuminazione di base si abbassa con la scena: fioca = penombra, buia = nero ai giocatori.
// Sul PC le luci più vicine alla telecamera fanno anche ombra (morbida); accanto a ognuna una luce più debole senza
// ombra fa da «luce di rimbalzo», così le facce in ombra non sono nere. L'oggetto che fa luce non fa ombra a sé stesso.
// Si ricalcola solo quando serve (luci, muri, oggetti spostati, telecamera che si allontana): niente scatti.
import { S, hooks, isGm } from './stato.js';
import { v3, k3 } from './modelli3d.js';
import { level, sources, tokHidden, PROP_LUCE } from './luci.js';
import { exploring } from './nebbia.js';

// luci vere al massimo (le più vicine al punto che si guarda), di cui con ombra. Sul telefono meno (costano a ogni pixel)
const phone = () => matchMedia('(pointer: coarse)').matches;
const POOL = phone() ? 4 : 8, SHADOWS = 2;
// luce di fondo: al buio i giocatori vedono solo ciò che le luci illuminano. Con la nebbia «Esplorazione» o «Memoria»
// resta un filo di luce (il «ricordo»): le zone già esplorate e ora fuori vista si intravedono in penombra, come in 2D.
// Quelle mai viste restano nere comunque (pavimento coperto, muri e oggetti non disegnati), le creature fuori vista nascoste.
const RICORDO = .3;
const baseOf = lv => lv === 'luminosa' ? 1 : lv === 'fioca' ? .38 : (isGm() ? .3 : exploring() ? RICORDO : 0);
// altezza della fiamma sopra il pavimento (metri), per oggetto
const ALTEZZA = { candela: .3, candela_2: .3, candela_3: .3, candeliere: .35, candeliere_a_tre_bracci: .6, candelabro: 1.5, lanterna: 1.1,
  torcia: 1.9, lampadario: 2.6, lampadario_grande: 2.6, focolare: .9, fuoco_col_treppiede: 1, braciere: 1.45 };

export function initLights3D(T, sc, r, hemi, dl, dl2) {
  v3.amb = { hemi, dl, dl2, h0: hemi.intensity, d0: dl.intensity, d20: dl2.intensity };
  // le ombre si accendono subito (sul PC): cambiarle dopo vorrebbe dire ricompilare tutti i materiali (lento)
  r.shadowMap.enabled = !phone(); r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false;
  v3.pts = []; v3.fills = [];
}
// le luci vere si creano la prima volta che serve (scena fioca o buia): con la scena luminosa non costano niente
function makePool() {
  const T = v3.T, sc = v3.scene;
  for (let i = 0; i < POOL; i++) {
    const p = new T.PointLight(0xffb36b, 0, 10, 1.2);
    if (i < SHADOWS && !phone()) {
      p.castShadow = true; p.shadow.mapSize.set(512, 512); p.shadow.bias = -0.002; p.shadow.normalBias = 0.03; p.shadow.camera.near = 0.1; p.shadow.radius = 3;
      const f = new T.PointLight(0xffb36b, 0, 10, 1.6); sc.add(f); v3.fills.push(f);       // rimbalzo, senza ombra
    }
    sc.add(p); v3.pts.push(p);
  }
}

let lastCam = null, shKey = '';
// force: qualcosa è cambiato (luci, muri, oggetti, pedine, illuminazione); senza: controllo periodico della telecamera
export function applyLights3D(force) {
  if (!v3.on || !v3.amb) return;
  // il punto che si guarda (centro dello schermo sul pavimento): girando la visuale attorno al personaggio resta lo
  // stesso, così le luci non si accendono e spengono a seconda di dove sta la telecamera
  const cam = guardato();
  if (!force && lastCam && Math.hypot(cam.x - lastCam[0], cam.z - lastCam[1]) < 4) return;    // poco spostata: niente da rifare
  lastCam = [cam.x, cam.z];
  const T = v3.T, lv = level(), f = baseOf(lv), dark = lv !== 'luminosa', k = k3(), m = S.board;
  const a = v3.amb; a.hemi.intensity = a.h0 * f; a.dl.intensity = a.d0 * f; a.dl2.intensity = a.d20 * f;
  // ombre: solo al buio o in penombra, sul PC (con la scena luminosa le luci vere sono spente e le ombre non si rifanno)
  const wantSh = dark && !phone();
  // chi fa ombra: muri e oggetti, tranne gli oggetti che fanno luce (la fiamma è dentro di loro); solo se cambiano
  const geoKey = wantSh + '|' + v3.wallsKey + '|' + v3.propsKey;
  if (wantSh && geoKey !== shKey) {
    shKey = geoKey;
    if (v3.wallGrp) v3.wallGrp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    if (v3.propGrp) v3.propGrp.children.forEach(G => {
      const o = (S.props || []).find(p => p.id === G.userData.propId), lit = o && PROP_LUCE[o.k];
      G.traverse(x => { if (x.isMesh) { x.castShadow = !lit; x.receiveShadow = true; } });
    });
    if (v3.floorMesh) v3.floorMesh.receiveShadow = true;
    v3.renderer.shadowMap.needsUpdate = true;           // muri o oggetti cambiati: le ombre si rifanno
  }
  // buio sul pavimento: lo stesso disegno della luce del 2D
  const W = m.w * k, H = m.h * k, cv = document.getElementById('lightCv');
  if (!v3.darkMesh || v3.darkMesh.userData.W !== W || v3.darkMesh.userData.H !== H) {
    if (v3.darkMesh) { v3.scene.remove(v3.darkMesh); v3.darkMesh.material.map.dispose(); v3.darkMesh.material.dispose(); v3.darkMesh.geometry.dispose(); }
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(W / 2, 0.012, H / 2); mesh.renderOrder = 1;
    mesh.userData = { W, H }; v3.darkMesh = mesh; v3.scene.add(mesh);
  }
  v3.darkMesh.visible = dark;
  // col ricordo il velo scuro sul pavimento è un po' più leggero, così le stanze esplorate si leggono anche dall'alto
  v3.darkMesh.material.opacity = !isGm() && exploring() ? .82 : 1;
  if (dark && v3.lightTexDirty) { v3.darkMesh.material.map.needsUpdate = true; v3.lightTexDirty = false; }
  // luci vere sulle sorgenti più vicine alla telecamera
  if (dark && !v3.pts.length) makePool();
  const props = S.props || [];
  const all = (dark ? sources() : []).map(s => {
    let y = 1.6;
    if (s.k[0] === 'l') y = 2.2;
    else if (s.k[0] === 'p') { const o = props.find(p => 'p' + p.id === s.k); y = (o && ALTEZZA[o.k]) || 1.1; }
    const x = s.x * k, z = s.y * k;
    return { id: s.k, x, y, z, R: (s.b + s.d) * k, b: s.b * k, dd: (x - cam.x) ** 2 + (z - cam.z) ** 2 };
  }).sort((p, q) => (p.dd * (inUso(p.id) ? .55 : 1)) - (q.dd * (inUso(q.id) ? .55 : 1)));   // chi è già accesa resta, se non è molto più lontana
  // ogni luce resta nel suo «posto» finché è tra le più vicine: così le ombre non si rifanno a ogni passo
  const want = all.slice(0, POOL), byId = Object.fromEntries(all.map(s => [s.id, s]));
  const slots = v3.slots || (v3.slots = []);
  for (let i = 0; i < POOL; i++) if (slots[i] && !want.some(s => s.id === slots[i])) slots[i] = null;
  want.forEach(s => { if (!slots.includes(s.id)) { const free = slots.findIndex((x, i) => !x && i < POOL); slots[free >= 0 ? free : slots.length] = s.id; } });
  let shadowDirty = false;
  v3.pts.forEach((p, i) => {
    const s = slots[i] && byId[slots[i]], fl = v3.fills[i];
    const sk = s ? [s.id, s.x.toFixed(2), s.z.toFixed(2), s.R.toFixed(2)].join('|') : '';
    if (p.userData.sk === sk && !force) return;
    if (p.castShadow && p.userData.sk !== sk) shadowDirty = true;
    if (s && String(p.userData.sk || '').split('|')[0] !== s.id) p.userData.t0 = performance.now();   // luce nuova in questo posto: compare piano
    p.userData.sk = sk;
    if (!s) { p.intensity = p.userData.I = 0; if (fl) fl.intensity = fl.userData.I = 0; return; }
    const I = 2.2 + s.b * 0.8 + (s.R - s.b) * 0.25;
    p.position.set(s.x, s.y, s.z); p.distance = s.R * 1.05; p.intensity = p.userData.I = fl ? I * .8 : I;
    // fiamme (oggetti, torce e candele delle pedine): tremolano; lanterna e incantesimi no
    const lk = s.id[0] === 't' ? ((S.tokens.find(x => 't' + x.id === s.id) || {}).luce || {}).k : '';
    p.userData.fire = s.id[0] === 'p' || (s.id[0] === 't' && (!lk || lk === 'torcia' || lk === 'candela'));
    if (p.castShadow) p.shadow.camera.far = s.R * 1.1;
    if (fl) { fl.position.set(s.x, s.y, s.z); fl.distance = s.R * .75; fl.intensity = fl.userData.I = I * .3; fl.userData.fire = p.userData.fire; fl.userData.t0 = p.userData.t0; }
  });
  if (wantSh && shadowDirty) v3.renderer.shadowMap.needsUpdate = true;
  // sagome: come in 2D (mostri e PNG al buio o fuori vista, chiunque dentro o dietro la nebbia)
  Object.entries(v3.standees || {}).forEach(([id, st]) => {
    const t = S.tokens.find(x => x.id === id); if (t) st.grp.visible = !tokHidden(t);
  });
}
// luci del fuoco che tremolano appena (solo l'intensità: le ombre non si rifanno); t = null: ferme.
// Una luce appena accesa in un posto compare in mezzo secondo (niente scatti quando cambiano le luci vicine)
export function flickerLights3D(t) {
  if (!v3.pts) return;
  const now = performance.now();
  // la luce di chi la tiene in mano (torcia, lanterna, candela) o sull'arma segue la fiamma, non il centro della pedina
  if (!(v3.diag && v3.diag.noSegui)) v3.pts.forEach((p, i) => {
    const id = (v3.slots || [])[i]; if (!id || id[0] !== 't') return;
    const s = v3.standees && v3.standees[id.slice(1)], c = s && s.cr;
    if (!c || !c.luceP || !c.luceP.parent) return;
    c.luceP.getWorldPosition(p.position);
    const fl = v3.fills && v3.fills[i]; if (fl) fl.position.copy(p.position);
  });
  v3.pts.concat(v3.fills || []).forEach((p, i) => {
    if (p.userData.I === undefined) return;
    const f = p.userData.t0 ? Math.min(1, (now - p.userData.t0) / 500) : 1, e = f * f * (3 - 2 * f);
    p.intensity = e * (t === null || !p.userData.fire ? p.userData.I : p.userData.I * (1 + .06 * Math.sin(t * 7.3 + i * 1.7) + .04 * Math.sin(t * 13.1 + i * 2.9) + .03 * Math.sin(t * 23.7 + i)));
  });
}
const inUso = id => (v3.slots || []).includes(id);
// il punto del pavimento al centro dello schermo (o la telecamera stessa, se guarda in alto)
function guardato() {
  const c = v3.camera, T = v3.T, d = new T.Vector3(); c.getWorldDirection(d);
  if (d.y < -0.05) { const k = -c.position.y / d.y; if (k < 80) return { x: c.position.x + d.x * k, z: c.position.z + d.z * k }; }
  return { x: c.position.x, z: c.position.z };
}
hooks.lights3D = () => { v3.lightTexDirty = true; applyLights3D(true); };
