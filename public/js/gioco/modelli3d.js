// Modelli 3D degli oggetti di scena e materiali (legno, pietra, ferro, marmo…), tutti disegnati con il codice:
// nessun file da scaricare. Portati dal vecchio Tavolo D&D. Li usa vista3d.js.
import { grid } from './stato.js';
import { MODELLI } from './catalogo3d.js';
import { FUOCO, flameSpots, makeFlame, makeCandle } from './fiamme3d.js';
import { VIVI, rendiVivo } from './vivi3d.js';

// stato della vista 3D, condiviso con vista3d.js
export const WALL_H = 3, WALL_T = 0.2, EYE = 1.6;
export const v3 = { on: false, T: null, standees: {}, yaw: 0, pitch: 0, fov: 70,
                    free: null, viewer: '', keys: {}, floorKey: '', wallsKey: '', lastT: 0 };
export const k3 = () => 1.5 / grid().size;   // metri per pixel della mappa

/* ---------- texture procedurali con rilievo (normal map calcolata dall'altezza) ---------- */
export function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return [c, c.getContext('2d')]; }
// rumore morbido: griglia casuale piccola ingrandita con interpolazione, più ottave sovrapposte
function noiseCanvas(size, cells, octaves, rnd) {
  const [c, x] = cnv(size);
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  for (let o = 0; o < (octaves || 3); o++) {
    const n = (cells || 8) * Math.pow(2, o), [s, sx] = cnv(n);
    const img = sx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const v = (rnd ? rnd() : Math.random()) * 255; img.data.set([v, v, v, 255], i * 4); }
    sx.putImageData(img, 0, 0);
    x.globalAlpha = 0.55 / (o + 1); x.imageSmoothingEnabled = true;
    // disegno 3×3 per avere bordi che si ripetono senza cuciture
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) x.drawImage(s, a * size, b * size, size, size);
  }
  x.globalAlpha = 1;
  return c;
}
function normalFrom(hc, strength) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, x] = cnv(w, h), out = x.createImageData(w, h);
  const H = (i, j) => src[((((j % h) + h) % h) * w + (((i % w) + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), p = (j * w + i) * 4;
    out.data[p] = (-dx / l * .5 + .5) * 255; out.data[p + 1] = (dy / l * .5 + .5) * 255; out.data[p + 2] = (1 / l * .5 + .5) * 255; out.data[p + 3] = 255;
  }
  x.putImageData(out, 0, 0);
  return c;
}
export function texFrom(canvas, rx, ry, isColor) {
  const T = v3.T, t = new T.CanvasTexture(canvas);
  if (isColor !== false) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 4;
  return t;
}
function texSet(color, height, strength) {
  return { map: texFrom(color), normal: height ? texFrom(normalFrom(height, strength || 3), 1, 1, false) : null };
}
function matOf(set, extra) {
  const T = v3.T, o = Object.assign({ map: set.map, roughness: .85 }, extra || {});
  if (set.normal) { o.normalMap = set.normal; o.normalScale = new T.Vector2(1, 1); }
  return new T.MeshStandardMaterial(o);
}

// legno ad assi: colore e altezza disegnati insieme (fughe basse, nodi, venature)
function woodSet(size, planks, vertical, base) {
  const [c, x] = cnv(size), [hc, hx] = cnv(size), rnd = seeded('legno' + size + planks + vertical + base);
  const [r0, g0, b0] = base || [122, 80, 44];
  x.fillStyle = 'rgb(' + r0 + ',' + g0 + ',' + b0 + ')'; x.fillRect(0, 0, size, size);
  hx.fillStyle = '#c8c8c8'; hx.fillRect(0, 0, size, size);
  const step = size / planks;
  for (let i = 0; i < planks; i++) {
    const d = Math.floor(rnd() * 34) - 17, a = i * step;
    x.fillStyle = 'rgb(' + (r0 + d) + ',' + Math.round(g0 + d * .7) + ',' + Math.round(b0 + d * .45) + ')';
    if (vertical) x.fillRect(a, 0, step, size); else x.fillRect(0, a, size, step);
    for (let k = 0; k < 18; k++) {                      // venature
      const off = a + rnd() * step, wob = 2 + rnd() * 5, dark = .12 + rnd() * .22;
      x.strokeStyle = 'rgba(45,25,10,' + dark + ')'; x.lineWidth = .6 + rnd() * 1.4;
      hx.strokeStyle = 'rgba(150,150,150,.5)'; hx.lineWidth = 1;
      [x, hx].forEach(ctx => {
        ctx.beginPath();
        for (let t = 0; t <= size; t += 8) { const v = off + Math.sin(t / (20 + k * 3) + k) * wob; if (vertical) ctx.lineTo(v, t); else ctx.lineTo(t, v); }
        ctx.stroke();
      });
    }
    if (rnd() < .55) {                                   // un nodo
      const kx = vertical ? a + step * (.3 + rnd() * .4) : rnd() * size, ky = vertical ? rnd() * size : a + step * (.3 + rnd() * .4), rr = 3 + rnd() * step * .12;
      const gr = x.createRadialGradient(kx, ky, 0, kx, ky, rr * 2.2); gr.addColorStop(0, 'rgba(40,20,8,.85)'); gr.addColorStop(1, 'rgba(40,20,8,0)');
      x.fillStyle = gr; x.beginPath(); x.ellipse(kx, ky, vertical ? rr : rr * 2.2, vertical ? rr * 2.2 : rr, 0, 0, 7); x.fill();
      hx.fillStyle = 'rgba(90,90,90,.7)'; hx.beginPath(); hx.ellipse(kx, ky, rr, rr, 0, 0, 7); hx.fill();
    }
    // fuga tra un'asse e l'altra
    x.fillStyle = 'rgba(25,12,5,.75)'; hx.fillStyle = '#202020';
    if (vertical) { x.fillRect(a, 0, 2, size); hx.fillRect(a, 0, 3, size); } else { x.fillRect(0, a, size, 2); hx.fillRect(0, a, size, 3); }
  }
  return texSet(c, hc, 4);
}
// conci di pietra con malta
export function stoneSet(size, rows, perRow, base, light) {
  const [c, x] = cnv(size), [hc, hx] = cnv(size), rnd = seeded('pietra' + size + rows + perRow + base);
  const [r0, g0, b0] = base || [104, 96, 84];
  x.fillStyle = 'rgb(' + (r0 - 40) + ',' + (g0 - 40) + ',' + (b0 - 40) + ')'; x.fillRect(0, 0, size, size);
  hx.fillStyle = '#303030'; hx.fillRect(0, 0, size, size);
  const bh = size / rows, bw = size / perRow, gap = Math.max(2, size / 128);
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw / 2;
    for (let cc = -1; cc <= perRow; cc++) {
      const bx = cc * bw + off + gap, by = r * bh + gap, w = bw - gap * 2, h = bh - gap * 2;
      const d = Math.floor(rnd() * 36) - 18 + (light ? 40 : 0);
      x.fillStyle = 'rgb(' + (r0 + d) + ',' + (g0 + d - 3) + ',' + (b0 + d - 8) + ')'; x.fillRect(bx, by, w, h);
      const gr = hx.createLinearGradient(bx, by, bx + w, by + h); gr.addColorStop(0, '#e0e0e0'); gr.addColorStop(.5, '#c8c8c8'); gr.addColorStop(1, '#a8a8a8');
      hx.fillStyle = gr; hx.fillRect(bx, by, w, h);
      hx.fillStyle = '#909090'; hx.fillRect(bx, by, w, gap); hx.fillRect(bx, by, gap, h);
    }
  }
  const nz = noiseCanvas(size, 16, 3, rnd);
  x.globalAlpha = .25; x.globalCompositeOperation = 'overlay'; x.drawImage(nz, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  hx.globalAlpha = .35; hx.drawImage(nz, 0, 0); hx.globalAlpha = 1;
  for (let i = 0; i < size * 6; i++) { x.fillStyle = 'rgba(0,0,0,' + rnd() * .15 + ')'; x.fillRect(rnd() * size, rnd() * size, 2, 2); }
  return texSet(c, hc, 5);
}
function ironSet() {
  const size = 256, rnd = seeded('ferro'), nz = noiseCanvas(size, 8, 4, rnd);
  const [c, x] = cnv(size); x.fillStyle = '#3a3a3e'; x.fillRect(0, 0, size, size);
  x.globalAlpha = .45; x.globalCompositeOperation = 'overlay'; x.drawImage(nz, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  for (let i = 0; i < 300; i++) { x.fillStyle = 'rgba(120,70,40,' + rnd() * .18 + ')'; x.beginPath(); x.arc(rnd() * size, rnd() * size, rnd() * 6, 0, 7); x.fill(); }   // ruggine
  const [hc, hx] = cnv(size); hx.drawImage(nz, 0, 0);
  for (let i = 0; i < 90; i++) { const gr = hx.createRadialGradient(0, 0, 0, 0, 0, 10); const px = rnd() * size, py = rnd() * size; hx.save(); hx.translate(px, py); gr.addColorStop(0, 'rgba(60,60,60,.6)'); gr.addColorStop(1, 'rgba(60,60,60,0)'); hx.fillStyle = gr; hx.fillRect(-10, -10, 20, 20); hx.restore(); }   // martellature
  return texSet(c, hc, 2.5);
}
function marbleSet() {
  const size = 256, rnd = seeded('marmo'), [c, x] = cnv(size);
  x.fillStyle = '#cfc9bc'; x.fillRect(0, 0, size, size);
  const nz = noiseCanvas(size, 6, 4, rnd);
  x.globalAlpha = .35; x.globalCompositeOperation = 'overlay'; x.drawImage(nz, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  x.strokeStyle = 'rgba(105,98,88,.4)'; x.lineWidth = 1.1;
  for (let i = 0; i < 10; i++) { x.beginPath(); let px = rnd() * size, py = 0; x.moveTo(px, py); while (py < size) { px += rnd() * 18 - 9; py += 9; x.lineTo(px, py); } x.stroke(); }
  const [hc, hx] = cnv(size); hx.drawImage(nz, 0, 0);
  return texSet(c, hc, 1.2);
}
function barkSet() {
  const size = 256, rnd = seeded('corteccia'), [c, x] = cnv(size), [hc, hx] = cnv(size);
  x.fillStyle = '#5b4029'; x.fillRect(0, 0, size, size); hx.fillStyle = '#b0b0b0'; hx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    let px = rnd() * size; const w = 1.5 + rnd() * 4, sh = 25 + rnd() * 40;
    x.strokeStyle = 'rgba(25,15,8,' + (.35 + rnd() * .4) + ')'; x.lineWidth = w; hx.strokeStyle = 'rgba(30,30,30,.8)'; hx.lineWidth = w;
    [x, hx].forEach(ctx => { ctx.beginPath(); let qx = px; ctx.moveTo(qx, -10); for (let y = 0; y <= size + 10; y += sh / 3) { qx += rnd() * 6 - 3; ctx.lineTo(qx, y); } ctx.stroke(); });
  }
  for (let i = 0; i < 200; i++) { x.fillStyle = 'rgba(140,110,80,' + rnd() * .2 + ')'; x.fillRect(rnd() * size, rnd() * size, 3, 6); }
  return texSet(c, hc, 5);
}
function clothSet() {   // drappo dell'altare con bordo ricamato
  const [c, x] = cnv(256), [hc, hx] = cnv(256);
  x.fillStyle = '#6b1d26'; x.fillRect(0, 0, 256, 256); hx.fillStyle = '#808080'; hx.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#d4a24c'; x.lineWidth = 6; x.strokeRect(14, 14, 228, 228); x.lineWidth = 2; x.strokeRect(26, 26, 204, 204);
  hx.strokeStyle = '#e0e0e0'; hx.lineWidth = 6; hx.strokeRect(14, 14, 228, 228);
  x.fillStyle = '#d4a24c'; x.beginPath(); x.moveTo(128, 70); x.lineTo(160, 128); x.lineTo(128, 186); x.lineTo(96, 128); x.closePath(); x.fill();
  hx.fillStyle = '#e0e0e0'; hx.beginPath(); hx.moveTo(128, 70); hx.lineTo(160, 128); hx.lineTo(128, 186); hx.lineTo(96, 128); hx.closePath(); hx.fill();
  return texSet(c, hc, 2);
}

export function mats() {
  if (v3.mats) return v3.mats;
  const T = v3.T, M = o => new T.MeshStandardMaterial(o);
  const iron = ironSet(), marble = marbleSet(), pillar = stoneSet(256, 4, 2, [150, 142, 128], true);
  v3.mats = {
    door: v3.doorMat || (v3.doorMat = makeDoorMat()),
    stone: matOf(v3.stoneSet), carved: matOf(pillar, { roughness: .9 }),
    marble: matOf(marble, { roughness: .6 }),
    metal: matOf(iron, { metalness: .65, roughness: .5 }),
    gold: M({ color: 0xc9a227, metalness: .85, roughness: .32 }),
    cloth: matOf(clothSet(), { roughness: .95 }), bark: matOf(barkSet(), { roughness: 1 }),
    wax: M({ color: 0xefe6cf, roughness: .7 }),
    coal: M({ color: 0x1e1410, roughness: 1 }),
    ember: M({ color: 0x3a1a0a, emissive: 0xff4a0a, emissiveIntensity: 1.2, roughness: 1 }),
  };
  return v3.mats;
}
function makeDoorMat() {
  const s = woodSet(512, 5, true, [118, 74, 38]), c = s.map.image, x = c.getContext('2d');
  const [hc, hx] = cnv(512); hx.fillStyle = '#808080'; hx.fillRect(0, 0, 512, 512);
  [80, 400].forEach(y => {                 // bande di ferro con borchie
    x.fillStyle = '#2f2f33'; x.fillRect(0, y, 512, 40); hx.fillStyle = '#e8e8e8'; hx.fillRect(0, y, 512, 40);
    for (let i = 24; i < 512; i += 64) { x.fillStyle = '#5a5a62'; x.beginPath(); x.arc(i, y + 20, 9, 0, 7); x.fill(); hx.fillStyle = '#ffffff'; hx.beginPath(); hx.arc(i, y + 20, 9, 0, 7); hx.fill(); }
  });
  x.lineWidth = 10; x.strokeStyle = '#3a3a40'; x.beginPath(); x.arc(410, 270, 26, 0, 7); x.stroke();
  hx.lineWidth = 10; hx.strokeStyle = '#ffffff'; hx.beginPath(); hx.arc(410, 270, 26, 0, 7); hx.stroke();
  x.fillStyle = '#3a3a40'; x.fillRect(394, 222, 32, 22);
  return matOf({ map: s.map, normal: texFrom(normalFrom(hc, 4), 1, 1, false) }, { roughness: .75 });
}
// numeri pseudo-casuali stabili per oggetto (stessi libri e rocce per tutti, a ogni ricarica)
export function seeded(str) { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296); }

// ingombro visto dall'alto in metri [larghezza x, profondità z], forma ('c' = rotonda) e se ha un lato frontale (+z)

function flame(G, x, y, z, s) { G.add(makeFlame(v3.T, x, y, z, .3 * s)); }    // fiamma animata (fiamme3d.js)

/* ---------- modelli 3D dei pacchetti (public/modelli, preparati da strumenti/modelli3d) ---------- */
const MOD = Object.fromEntries(MODELLI.map(m => [m.id, m]));
let loaderP = null, skClone = null;     // skClone: copia che tiene insieme ossa e mesh (es. il coperchio del forziere)
const cacheMod = {};                    // id → Promise della scena caricata (si scarica una volta sola, poi si copia)
function gltfLoader() {
  if (!loaderP) loaderP = Promise.all([import('../vendor/three/loaders/GLTFLoader.js'), import('../vendor/three/libs/meshopt_decoder.module.js'), import('../vendor/three/utils/SkeletonUtils.js')])
    .then(([{ GLTFLoader }, { MeshoptDecoder }, SU]) => { v3.T.Cache.enabled = true; skClone = SU.clone; const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l; });
  return loaderP;
}
// caricatore condiviso (creature3d.js): GLTFLoader con meshopt e la copia che tiene insieme ossa e mesh
export function loaderGltf() { return gltfLoader().then(l => ({ l, clone: skClone })); }
export function loadModel(id) {
  if (!cacheMod[id]) cacheMod[id] = gltfLoader().then(l => l.loadAsync('modelli/' + id + '.gltf')).then(g => {
    let skin = false;
    g.scene.traverse(n => { if (n.isSkinnedMesh) { skin = true; n.frustumCulled = false; } if (n.isMesh && n.material && n.material.alphaTest) n.material.side = v3.T.DoubleSide; });   // foglie viste da entrambi i lati
    g.scene.userData.skin = skin;
    return g.scene;
  });
  return cacheMod[id];
}
// oggetto da un pacchetto: il gruppo c'è subito, il modello arriva appena scaricato (se non arriva, resta un segnaposto)
function buildModel(o, lift) {
  const T = v3.T, G = new T.Group(), md = MOD[o.k];
  loadModel(o.k).then(sc => {
    const cp = sc.userData.skin ? skClone(sc) : sc.clone(true); G.add(cp);
    if (VIVI[o.k]) rendiVivo(v3.T, G, cp, o.k, ((o.id || '').charCodeAt(0) || 1) * .37 + ((o.id || '').charCodeAt(1) || 0) * .11);   // pustole e occhi che si muovono
    // oggetti col fuoco: fiamme animate sulle candele / nella torcia / sulla legna (posizioni calcolate una volta per modello)
    if (FUOCO[o.k]) {
      if (!sc.userData.flames) sc.userData.flames = flameSpots(v3.T, sc, FUOCO[o.k]);
      sc.userData.flames.forEach(([x, y, z, h, w], i) => G.add(makeFlame(v3.T, x, y, z, h, ((o.id || '').charCodeAt(0) || 0) * .13 + i * .37, w)));
      if (FUOCO[o.k][0] === 'cand') sc.userData.flames.forEach(([x, y, z]) => G.add(makeCandle(v3.T, [x, z], y)));
    }
  }, () => {
    G.add(new T.Mesh(new T.BoxGeometry(md.foot[0], Math.max(.1, md.h - md.y), md.foot[1]), new T.MeshStandardMaterial({ color: 0x6b5a44, roughness: .9 })));
    G.children[0].position.y = md.y + (md.h - md.y) / 2;
  });
  const k = k3();
  G.position.set(o.x * k, lift || 0, o.y * k);
  G.rotation.y = -(o.rot || 0) * Math.PI / 180;
  G.scale.setScalar(o.s || 1);
  return G;
}
// altezza del piano su cui appoggiare un oggetto piccolo (il mobile più alto che ha sotto, se c'è)
export function liftOf(o, props) {
  const md = MOD[o.k]; if (!md || !md.sopra) return 0;
  const k = k3(); let top = 0;
  props.forEach(p => {
    const mp = MOD[p.k]; if (!mp || mp.pass || p.id === o.id) return;
    const a = (p.rot || 0) * Math.PI / 180, dx = (o.x - p.x) * k, dy = (o.y - p.y) * k, s = p.s || 1;
    const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= mp.vis[0] * s / 2 && Math.abs(ly) <= mp.vis[1] * s / 2) top = Math.max(top, mp.h * s);
  });
  return top;
}

export function buildProp(o, lift) {
  if (MOD[o.k]) return buildModel(o, lift);
  const T = v3.T, m = mats(), G = new T.Group(), rnd = seeded(o.id), V = (x, y, z) => new T.Vector3(x, y, z);
  const put = (mesh, x, y, z) => { mesh.position.set(x || 0, y || 0, z || 0); G.add(mesh); return mesh; };
  const box = (w, h, d, mat, x, y, z) => put(new T.Mesh(new T.BoxGeometry(w, h, d), mat), x, y, z);
  const cyl = (rt, rb, h, mat, x, y, z, seg) => put(new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 20), mat), x, y, z);
  const sph = (r, mat, x, y, z, ws, hs) => put(new T.Mesh(new T.SphereGeometry(r, ws || 16, hs || 12), mat), x, y, z);
  const lathe = (prof, mat, x, y, z, seg) => put(new T.Mesh(new T.LatheGeometry(prof.map(([r, h]) => new T.Vector2(r, h)), seg || 24), mat), x, y, z);
  // parallelepipedo con spigoli arrotondati (estrusione smussata)
  const rbox = (w, h, d, r, mat, x, y, z) => {
    const s = new T.Shape(), a = w / 2 - r, b = d / 2 - r;
    s.moveTo(-a, -d / 2); s.lineTo(a, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -b); s.lineTo(w / 2, b); s.quadraticCurveTo(w / 2, d / 2, a, d / 2);
    s.lineTo(-a, d / 2); s.quadraticCurveTo(-w / 2, d / 2, -w / 2, b); s.lineTo(-w / 2, -b); s.quadraticCurveTo(-w / 2, -d / 2, -a, -d / 2);
    const bev = Math.min(r, h / 3), g = new T.ExtrudeGeometry(s, { depth: Math.max(.001, h - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .8, bevelSegments: 3, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, bev - h / 2, 0);
    return put(new T.Mesh(g, mat), x, y, z);
  };
  const limb = (a, b, r1, r2, mat) => {
    const d = new T.Vector3().subVectors(b, a), len = d.length();
    const e = new T.Mesh(new T.CylinderGeometry(r2, r1, len, 12), mat);
    e.position.copy(a).addScaledVector(d, .5); e.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); G.add(e); return e;
  };
  let fit = 1;                        // riduzione del modello per farlo stare nel suo ingombro
  switch (o.k) {
    case 'colonna': {
      box(1.0, .14, 1.0, m.carved, 0, .07);
      lathe([[.46, 0], [.46, .05], [.42, .08], [.44, .12], [.38, .17], [.37, .2]], m.marble, 0, .14, 0, 32);   // base con tori
      // fusto scanalato e leggermente rastremato (entasi)
      const g = new T.CylinderGeometry(.3, .34, 2.3, 48, 12), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x);
        const f = 1 - .045 * Math.max(0, Math.cos(a * 16)) + .02 * Math.cos(y * 1.2);
        p.setX(i, x * f); p.setZ(i, z * f);         // (il centro dei tappi ha raggio 0: niente divisioni)
      }
      g.computeVertexNormals();
      put(new T.Mesh(g, m.marble), 0, .34 + 1.15, 0);
      lathe([[.31, 0], [.36, .06], [.44, .14], [.47, .2]], m.marble, 0, 2.64, 0, 32);   // echino
      box(1.0, .16, 1.0, m.carved, 0, 2.92);                                          // abaco
      break;
    }
    case 'altare': {
      rbox(1.6, .85, .9, .04, m.carved, 0, .5);
      rbox(1.86, .12, 1.04, .03, m.marble, 0, .99);                                 // piano
      rbox(1.7, .1, .98, .02, m.carved, 0, .05);                                    // zoccolo
      box(.6, 1.06, .015, m.cloth, 0, .53, .5); box(.6, .015, .6, m.cloth, 0, 1.06, .2);   // drappo che scende sul davanti
      [-.6, .6].forEach(x => { cyl(.035, .04, .26, m.wax, x, 1.18, -.2, 12); cyl(.07, .08, .03, m.gold, x, 1.06, -.2, 14); flame(G, x, 1.31, -.2, .6); });
      cyl(.1, .12, .08, m.gold, 0, 1.09, -.25, 16); sph(.07, m.gold, 0, 1.15, -.25, 12, 8);   // calice/reliquiario
      break;
    }
    case 'statua': {   // guardiano con le mani sull'elsa della spada (il fronte guarda verso +z)
      const sm = m.marble;
      rbox(1.05, .14, 1.05, .02, m.carved, 0, .07); rbox(.86, .34, .86, .02, m.carved, 0, .31); rbox(.98, .08, .98, .02, m.carved, 0, .52);
      const robe = lathe([[.36, 0], [.37, .08], [.3, .45], [.25, .85], [.24, .95]], sm, 0, .56, 0, 28); robe.scale.z = .85;
      const torso = lathe([[.24, 0], [.27, .1], [.31, .3], [.29, .42], [.17, .52], [.08, .56]], sm, 0, 1.5, 0, 28); torso.scale.z = .72;
      const belt = put(new T.Mesh(new T.TorusGeometry(.245, .03, 8, 28), sm), 0, 1.5, 0); belt.rotation.x = Math.PI / 2;
      put(new T.Mesh(new T.CylinderGeometry(.3, .42, 1.42, 20, 1, true, Math.PI * .55, Math.PI * .9), new T.MeshStandardMaterial({ map: sm.map, normalMap: sm.normalMap, roughness: .9, side: T.DoubleSide })), 0, 1.3, -.02);
      [-1, 1].forEach(s => { const sp = put(new T.Mesh(new T.SphereGeometry(.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * .6), sm), s * .29, 1.94, 0); sp.scale.set(1.15, 1, 1); });
      sph(.135, sm, 0, 2.2, .01, 18, 14).scale.set(.95, 1.12, 1);
      put(new T.Mesh(new T.SphereGeometry(.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * .55), sm), 0, 2.21, 0);
      box(.035, .12, .04, sm, 0, 2.2, .14); box(.03, .1, .26, sm, 0, 2.38, -.01);
      [-1, 1].forEach(s => {
        const sh = V(s * .29, 1.9, 0), el = V(s * .27, 1.6, .1), hd = V(s * .055, 1.47, .25);
        limb(sh, el, .075, .065, sm); limb(el, hd, .065, .05, sm); sph(.07, sm, el.x, el.y, el.z, 10, 8); sph(.058, sm, hd.x, hd.y, hd.z, 10, 8);
      });
      sph(.04, sm, 0, 1.6, .27, 10, 8); cyl(.025, .025, .22, sm, 0, 1.47, .27, 8); box(.32, .04, .05, sm, 0, 1.35, .27); box(.075, .72, .02, sm, 0, .98, .27);
      put(new T.Mesh(new T.ConeGeometry(.038, .08, 4), sm), 0, .58, .27).rotation.x = Math.PI;
      break;
    }
    case 'braciere': {
      for (let i = 0; i < 3; i++) {                                                  // gambe curve
        const a = i / 3 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const curve = new T.CatmullRomCurve3([V(c * .34, 0, s * .34), V(c * .2, .35, s * .2), V(c * .16, .7, s * .16), V(c * .3, .98, s * .3)]);
        G.add(new T.Mesh(new T.TubeGeometry(curve, 16, .022, 6), m.metal));
        sph(.035, m.metal, c * .34, .02, s * .34, 8, 6);
      }
      put(new T.Mesh(new T.TorusGeometry(.17, .02, 6, 20), m.metal), 0, .55, 0).rotation.x = Math.PI / 2;   // anello di rinforzo
      const bowl = put(new T.Mesh(new T.SphereGeometry(.38, 22, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new T.MeshStandardMaterial({ map: m.metal.map, normalMap: m.metal.normalMap, metalness: .65, roughness: .5, side: T.DoubleSide })), 0, 1.16, 0);
      bowl.scale.y = .55;
      put(new T.Mesh(new T.TorusGeometry(.38, .025, 8, 28), m.metal), 0, 1.16, 0).rotation.x = Math.PI / 2;
      for (let i = 0; i < 26; i++) {                                                 // braci
        const r = rnd() * .27, a = rnd() * 6.28, hot = rnd() < .55;
        const c = put(new T.Mesh(new T.DodecahedronGeometry(.05 + rnd() * .04, 0), hot ? m.ember : m.coal), Math.cos(a) * r, 1.08 + rnd() * .05, Math.sin(a) * r);
        c.rotation.set(rnd() * 3, rnd() * 3, 0);
      }
      flame(G, 0, 1.12, 0, 1.6); flame(G, .1, 1.1, .06, 1.1); flame(G, -.09, 1.1, -.05, 1.2); flame(G, .02, 1.1, -.11, .9);
      break;
    }
    case 'ceppo': {      // ceppo tagliato con anelli sul taglio
      const st = new T.CylinderGeometry(.3, .36, .5, 18, 3), p = st.attributes.position;
      for (let i = 0; i < p.count; i++) { const f = .94 + rnd() * .1; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
      st.computeVertexNormals();
      put(new T.Mesh(st, m.bark), 0, .25, 0);
      const [c, x] = cnv(128); x.fillStyle = '#b08a5a'; x.fillRect(0, 0, 128, 128);
      x.strokeStyle = 'rgba(90,60,30,.6)'; for (let r = 6; r < 64; r += 7) { x.lineWidth = 1 + rnd() * 1.5; x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); }
      put(new T.Mesh(new T.CircleGeometry(.29, 20), new T.MeshStandardMaterial({ map: texFrom(c, 1, 1, true), roughness: .9 })), 0, .505, 0).rotation.x = -Math.PI / 2;
      for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + rnd(), cc = Math.cos(a), ss = Math.sin(a);
        G.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(cc * .25, .2, ss * .25), V(cc * .42, .06, ss * .42), V(cc * .55, .01, ss * .55)]), 6, .05, 6), m.bark)); }
      break;
    }
    case 'sarcofago': {
      rbox(.95, .66, 2.1, .03, m.carved, 0, .38);
      rbox(1.02, .1, 2.18, .03, m.carved, 0, .05);                                   // zoccolo
      rbox(1.06, .12, 2.22, .04, m.marble, 0, .77);                                  // coperchio smussato
      // figura scolpita distesa sul coperchio (testa verso -z)
      const fig = (geo, x, y, z) => put(new T.Mesh(geo, m.marble), x, y, z);
      const body = fig(new T.CapsuleGeometry(.17, 1.05, 6, 14), 0, .9, .15); body.rotation.x = Math.PI / 2; body.scale.set(1, 1, .55);
      fig(new T.SphereGeometry(.13, 16, 12), 0, .9, -.62).scale.set(1, .75, 1.05);
      fig(new T.BoxGeometry(.26, .04, .3), 0, .88, -.68);                             // cuscino di pietra
      [-1, 1].forEach(s => { const a = fig(new T.CapsuleGeometry(.045, .3, 4, 8), s * .07, .99, -.12); a.rotation.set(Math.PI / 2, 0, s * .9); });   // braccia incrociate
      fig(new T.BoxGeometry(.05, .03, .55), 0, 1.0, .25);                            // spada sul petto
      fig(new T.BoxGeometry(.18, .03, .04), 0, 1.0, -.02);
      break;
    }
  }
  const k = k3();
  G.position.set(o.x * k, 0, o.y * k);
  G.rotation.y = -(o.rot || 0) * Math.PI / 180;
  G.scale.setScalar((o.s || 1) * fit);
  return G;
}
