// Modelli 3D degli oggetti di scena e materiali (legno, pietra, ferro, marmo…), tutti disegnati con il codice:
// nessun file da scaricare. Portati dal vecchio Tavolo D&D. Li usa vista3d.js.
import { grid } from './stato.js';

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
function leafSet() {
  const size = 256, rnd = seeded('foglie'), [c, x] = cnv(size), [hc, hx] = cnv(size);
  x.fillStyle = '#2f4f22'; x.fillRect(0, 0, size, size); hx.fillStyle = '#404040'; hx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const px = rnd() * size, py = rnd() * size, a = rnd() * 6.3, l = 5 + rnd() * 7, g = 70 + rnd() * 70;
    x.fillStyle = 'rgb(' + Math.round(g * .45) + ',' + Math.round(g) + ',' + Math.round(g * .3) + ')';
    hx.fillStyle = 'rgba(220,220,220,.8)';
    [x, hx].forEach(ctx => { ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, l, l * .45, 0, 0, 7); ctx.fill(); ctx.restore(); });
  }
  return texSet(c, hc, 3);
}
function quiltSet() {
  const size = 256, [c, x] = cnv(size), [hc, hx] = cnv(size), n = 4, s = size / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    x.fillStyle = (i + j) % 2 ? '#7a2630' : '#8e3540'; x.fillRect(i * s, j * s, s, s);
    const gr = hx.createRadialGradient(i * s + s / 2, j * s + s / 2, 2, i * s + s / 2, j * s + s / 2, s * .7);
    gr.addColorStop(0, '#e8e8e8'); gr.addColorStop(1, '#505050'); hx.fillStyle = gr; hx.fillRect(i * s, j * s, s, s);
  }
  x.strokeStyle = 'rgba(230,200,120,.7)'; x.setLineDash([4, 3]); x.lineWidth = 2;
  for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, size); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(size, i * s); x.stroke(); }
  return texSet(c, hc, 3);
}
function linenSet() {
  const size = 128, [c, x] = cnv(size), [hc, hx] = cnv(size);
  x.fillStyle = '#e3d9c3'; x.fillRect(0, 0, size, size); hx.fillStyle = '#808080'; hx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 2) { x.fillStyle = 'rgba(150,135,110,.12)'; x.fillRect(i, 0, 1, size); x.fillRect(0, i, size, 1); hx.fillStyle = 'rgba(40,40,40,.3)'; hx.fillRect(i, 0, 1, size); hx.fillRect(0, i, size, 1); }
  return texSet(c, hc, 1.5);
}
function rockSet() {
  const size = 256, rnd = seeded('roccia'), nz = noiseCanvas(size, 6, 5, rnd), [c, x] = cnv(size);
  x.fillStyle = '#76726a'; x.fillRect(0, 0, size, size);
  x.globalAlpha = .6; x.globalCompositeOperation = 'overlay'; x.drawImage(nz, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  for (let i = 0; i < 1500; i++) { const v = rnd() < .5 ? 40 : 190; x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + rnd() * .25 + ')'; x.fillRect(rnd() * size, rnd() * size, 2, 2); }
  for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(80,100,60,' + rnd() * .25 + ')'; x.beginPath(); x.arc(rnd() * size, rnd() * size, 4 + rnd() * 12, 0, 7); x.fill(); }   // muschio
  return texSet(c, nz, 4);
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
function crateSet() {   // cassa: assi orizzontali con cornice, diagonale e chiodi
  const s = woodSet(256, 4, false, [150, 108, 62]), c = s.map.image, x = c.getContext('2d');
  const [hc, hx] = cnv(256); hx.drawImage(s.normal ? c : c, 0, 0); hx.fillStyle = 'rgba(128,128,128,1)'; hx.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#5c3b1c'; x.lineWidth = 26; x.strokeRect(13, 13, 230, 230); x.lineWidth = 20; x.beginPath(); x.moveTo(26, 26); x.lineTo(230, 230); x.stroke();
  hx.strokeStyle = '#f0f0f0'; hx.lineWidth = 26; hx.strokeRect(13, 13, 230, 230); hx.lineWidth = 20; hx.beginPath(); hx.moveTo(26, 26); hx.lineTo(230, 230); hx.stroke();
  x.fillStyle = '#2b2b2b'; [[14, 14], [242, 14], [14, 242], [242, 242], [128, 14], [128, 242], [14, 128], [242, 128]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 3.5, 0, 7); x.fill(); });
  return texSet(c, hc, 4);
}
const SPINE_CACHE = {};
function spineTex(color) {
  if (SPINE_CACHE[color]) return SPINE_CACHE[color];
  const [c, x] = cnv(32, 128);
  x.fillStyle = '#' + color.toString(16).padStart(6, '0'); x.fillRect(0, 0, 32, 128);
  x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, 4, 128); x.fillRect(28, 0, 4, 128);
  x.fillStyle = '#d4a24c'; [14, 20, 104, 110].forEach(y => x.fillRect(3, y, 26, 3));
  x.fillRect(10, 50, 12, 24);
  return (SPINE_CACHE[color] = texFrom(c));
}

export function mats() {
  if (v3.mats) return v3.mats;
  const T = v3.T, M = o => new T.MeshStandardMaterial(o);
  const wood = woodSet(512, 5, false), dark = woodSet(512, 5, false, [86, 54, 30]), staves = woodSet(512, 8, true, [128, 86, 48]);
  const iron = ironSet(), marble = marbleSet(), pillar = stoneSet(256, 4, 2, [150, 142, 128], true);
  v3.mats = {
    wood: matOf(wood, { roughness: .78 }), darkWood: matOf(dark, { roughness: .78 }), staves: matOf(staves, { roughness: .8 }),
    crate: matOf(crateSet(), { roughness: .85 }),
    door: v3.doorMat || (v3.doorMat = makeDoorMat()),
    stone: matOf(v3.stoneSet), carved: matOf(pillar, { roughness: .9 }),
    marble: matOf(marble, { roughness: .6 }),
    metal: matOf(iron, { metalness: .65, roughness: .5 }),
    gold: M({ color: 0xc9a227, metalness: .85, roughness: .32 }),
    quilt: matOf(quiltSet(), { roughness: 1 }), linen: matOf(linenSet(), { roughness: 1 }), cloth: matOf(clothSet(), { roughness: .95 }),
    leaf: matOf(leafSet(), { roughness: 1 }), bark: matOf(barkSet(), { roughness: 1 }), rock: matOf(rockSet(), { roughness: 1 }),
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

function flame(G, x, y, z, s) {      // fiamma a due strati che tremola (animata nel ciclo di disegno)
  const T = v3.T;
  const outer = new T.Mesh(new T.ConeGeometry(.09 * s, .32 * s, 10, 1, true), new T.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .75, blending: T.AdditiveBlending, depthWrite: false }));
  const inner = new T.Mesh(new T.ConeGeometry(.05 * s, .2 * s, 8, 1, true), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false }));
  outer.position.set(x, y + .16 * s, z); inner.position.set(x, y + .1 * s, z);
  G.add(outer, inner);
  outer.userData.flame = Math.random() * 10; inner.userData.flame = Math.random() * 10;
  v3.flames.push(outer, inner);
}

export function buildProp(o) {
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
  const turnedLeg = (h, r, mat, x, z) => lathe([[r * .7, 0], [r, .04 * h], [r * .75, .12 * h], [r * 1.1, .3 * h], [r * .7, .45 * h], [r * .85, .8 * h], [r * 1.15, .88 * h], [r * 1.15, h], [0, h]], mat, x, 0, z, 12);
  // sasso irregolare (icosaedro deformato) appoggiato a terra
  const lump = (r, det, sy, x, z) => {
    const g = new T.IcosahedronGeometry(r, det), p = g.attributes.position, sd = rnd() * 100;
    for (let i = 0; i < p.count; i++) {
      const x0 = p.getX(i), y0 = p.getY(i), z0 = p.getZ(i);
      const n = Math.sin(x0 * 5 / r * .6 + sd) * Math.cos(z0 * 4 / r * .6 + sd) * .5 + Math.sin(y0 * 7 / r * .6 + sd * 2) * .3;
      const f = .82 + n * .18;
      p.setXYZ(i, x0 * f, Math.max(-r * .25, y0 * f * sy), z0 * f);
    }
    g.computeVertexNormals();
    return put(new T.Mesh(g, m.rock), x, r * sy * .55, z);
  };
  const rivets = (pts, r) => pts.forEach(([x, y, z]) => sph(r || .018, m.metal, x, y, z, 8, 6));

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
    case 'tavolo':
      rbox(2.4, .09, 1.1, .03, m.wood, 0, .8);
      [[-1.05, -.43], [1.05, -.43], [-1.05, .43], [1.05, .43]].forEach(([x, z]) => turnedLeg(.76, .045, m.darkWood, x, z));
      box(2.0, .12, .03, m.darkWood, 0, .69, -.43); box(2.0, .12, .03, m.darkWood, 0, .69, .43);   // fasce sotto il piano
      box(.03, .12, .75, m.darkWood, -1.05, .69, 0); box(.03, .12, .75, m.darkWood, 1.05, .69, 0);
      box(2.0, .05, .05, m.darkWood, 0, .18, 0);                                                     // traversa
      box(.04, .05, .8, m.darkWood, -1.05, .18, 0); box(.04, .05, .8, m.darkWood, 1.05, .18, 0);
      break;
    case 'sedia':
      rbox(.48, .05, .46, .02, m.wood, 0, .46);
      [[-.2, -.19], [.2, -.19], [-.2, .19], [.2, .19]].forEach(([x, z]) => turnedLeg(.44, .022, m.darkWood, x, z));
      [-.2, .2].forEach(x => { cyl(.022, .022, .58, m.darkWood, x, .77, -.2, 10); sph(.03, m.darkWood, x, 1.07, -.2, 10, 8); });   // montanti dello schienale
      rbox(.46, .07, .035, .015, m.wood, 0, 1.0, -.2);                                                                  // traverso alto
      [-.1, 0, .1].forEach(x => box(.035, .42, .02, m.wood, x, .76, -.2));                                             // stecche
      box(.4, .03, .03, m.darkWood, 0, .14, .19); box(.4, .03, .03, m.darkWood, 0, .14, -.19);
      break;
    case 'forziere': {   // forziere classico: assi, coperchio bombato, cinghie di ferro, lucchetto (fronte verso +z)
      const W = 1.0, D = .62, H = .48, R = D / 2, y0 = .06;                       // y0: altezza dei piedini
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => box(.09, y0, .09, m.darkWood, sx * (W / 2 - .05), y0 / 2, sz * (D / 2 - .05)));
      const bodyWood = m.wood.clone(); bodyWood.map = m.wood.map.clone(); bodyWood.map.repeat.set(1, 1.2); bodyWood.map.needsUpdate = true;
      box(W, H, D, bodyWood, 0, y0 + H / 2);
      box(W + .02, .035, D + .02, m.darkWood, 0, y0 + H - .0175);                // bordo superiore della cassa
      // coperchio: mezzo cilindro con l'asse lungo x, assi che seguono la curva
      const lidMat = m.staves.clone(); lidMat.map = m.staves.map.clone(); lidMat.map.repeat.set(1.4, 1); lidMat.map.needsUpdate = true;
      if (m.staves.normalMap) { lidMat.normalMap = m.staves.normalMap.clone(); lidMat.normalMap.repeat.set(1.4, 1); lidMat.normalMap.needsUpdate = true; }
      const lidG = new T.CylinderGeometry(R, R, W, 28, 1, true, 0, Math.PI); lidG.rotateZ(Math.PI / 2);
      put(new T.Mesh(lidG, lidMat), 0, y0 + H, 0);
      [-1, 1].forEach(s => {                                                      // fianchi del coperchio (mezzi dischi) con bordo di ferro
        const cap = new T.Mesh(new T.CircleGeometry(R, 28, 0, Math.PI), m.darkWood);   // metà superiore del disco
        cap.rotation.y = s * Math.PI / 2; cap.position.set(s * W / 2, y0 + H, 0);
        G.add(cap);
        const rim = new T.Mesh(new T.TorusGeometry(R, .016, 6, 28, Math.PI), m.metal);
        rim.rotation.y = Math.PI / 2; rim.position.set(s * (W / 2 - .005), y0 + H, 0); G.add(rim);
      });
      box(W + .03, .03, D + .03, m.darkWood, 0, y0 + H + .015);                  // labbro del coperchio
      // cinghie di ferro continue: davanti, sopra, dietro
      [-.3, .3].forEach(x => {
        box(.075, H, .012, m.metal, x, y0 + H / 2, D / 2 + .006);
        box(.075, H, .012, m.metal, x, y0 + H / 2, -D / 2 - .006);
        const sg = new T.CylinderGeometry(R + .008, R + .008, .075, 28, 1, true, 0, Math.PI); sg.rotateZ(Math.PI / 2);
        put(new T.Mesh(sg, m.metal), x, y0 + H, 0);
        rivets([[x, y0 + .07, D / 2 + .014], [x, y0 + H / 2, D / 2 + .014], [x, y0 + H - .07, D / 2 + .014],
                [x, y0 + .07, -D / 2 - .014], [x, y0 + H - .07, -D / 2 - .014], [x, y0 + H + R + .01, 0]], .014);
      });
      // angolari a L sugli spigoli della cassa
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => [y0 + .07, y0 + H - .07].forEach(y => {
        box(.12, .12, .01, m.metal, sx * (W / 2 - .06), y, sz * (D / 2 + .006));
        box(.01, .12, .12, m.metal, sx * (W / 2 + .006), y, sz * (D / 2 - .06));
        rivets([[sx * (W / 2 - .04), y, sz * (D / 2 + .013)]], .011);
      }));
      // piastra che scende dal coperchio e lucchetto
      box(.11, .17, .012, m.metal, 0, y0 + H + .01, D / 2 + .012);
      rivets([[0, y0 + H + .07, D / 2 + .02]], .013);
      box(.035, .02, .03, m.metal, 0, y0 + H - .08, D / 2 + .025);                // occhiello
      const lockY = y0 + H - .17;
      rbox(.1, .11, .045, .015, m.gold, 0, lockY, D / 2 + .045);                  // corpo del lucchetto
      put(new T.Mesh(new T.TorusGeometry(.032, .009, 6, 16, Math.PI), m.metal), 0, lockY + .055, D / 2 + .045);
      sph(.012, m.coal, 0, lockY - .015, D / 2 + .069, 8, 6);                     // foro della chiave
      // maniglie ad anello sui fianchi, con piastrina
      [-1, 1].forEach(s => {
        box(.012, .1, .14, m.metal, s * (W / 2 + .007), y0 + H * .62, 0);
        const ring = put(new T.Mesh(new T.TorusGeometry(.065, .011, 6, 18, Math.PI), m.metal), s * (W / 2 + .03), y0 + H * .62 - .01, 0);
        ring.rotation.set(0, Math.PI / 2, Math.PI);
      });
      break;
    }
    case 'cassa':
      box(.98, .98, .98, m.crate, 0, .5);
      rivets([[-.47, .03, .5], [.47, .03, .5], [-.47, .97, .5], [.47, .97, .5]], .012);
      break;
    case 'barile': {
      const prof = []; for (let i = 0; i <= 14; i++) { const t = i / 14; prof.push([.33 + Math.sin(t * Math.PI) * .09, t * 1.05]); }
      const st = m.staves.clone(); st.map = m.staves.map.clone(); st.map.repeat.set(3, 1); st.map.needsUpdate = true;
      if (m.staves.normalMap) { st.normalMap = m.staves.normalMap.clone(); st.normalMap.repeat.set(3, 1); st.normalMap.needsUpdate = true; }
      lathe(prof, st, 0, 0, 0, 28);
      cyl(.31, .31, .02, m.darkWood, 0, 1.0, 0, 24); cyl(.31, .31, .02, m.darkWood, 0, .05, 0, 24);
      [.1, .3, .75, .95].forEach(y => { const r = .33 + Math.sin(y / 1.05 * Math.PI) * .09 + .012; const t = put(new T.Mesh(new T.TorusGeometry(r, .016, 6, 32), m.metal), 0, y, 0); t.rotation.x = Math.PI / 2; });
      box(.04, .02, .5, m.darkWood, -.08, 1.02, 0); box(.04, .02, .5, m.darkWood, .08, 1.02, 0);
      break;
    }
    case 'libreria': {
      box(1.4, 2.2, .04, m.darkWood, 0, 1.12, -.18);                               // fondo
      [-.68, .68].forEach(x => box(.05, 2.2, .42, m.darkWood, x, 1.1));
      rbox(1.5, .08, .48, .02, m.darkWood, 0, 2.24); rbox(1.46, .1, .46, .02, m.darkWood, 0, .05);   // cornice e zoccolo
      const shelves = [.1, .62, 1.14, 1.66, 2.18];
      shelves.forEach(y => box(1.32, .035, .4, m.darkWood, 0, y));
      const cols = [0x7a2630, 0x2d4f7a, 0x3d6b3a, 0x8a6a2a, 0x5a3a6a, 0x6b3a22, 0x2c2c2c, 0x7a5a1a];
      shelves.slice(0, 4).forEach(y => {
        let x = -.64;
        while (x < .6) {
          if (rnd() < .07) { x += .08 + rnd() * .12; continue; }                // un vuoto ogni tanto
          const w = .035 + rnd() * .05, h = .28 + rnd() * .17, col = cols[Math.floor(rnd() * cols.length)];
          if (x + w > .64) break;
          const mats6 = new T.MeshStandardMaterial({ color: col, roughness: .85 }), spine = new T.MeshStandardMaterial({ map: spineTex(col), roughness: .8 }), pages = new T.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 1 });
          const b = new T.Mesh(new T.BoxGeometry(w, h, .26), [mats6, mats6, pages, mats6, spine, mats6]);
          const lean = rnd() < .12 && x > -.55 ? (rnd() < .5 ? -1 : 1) * .25 : 0;
          b.position.set(x + w / 2 + (lean ? .04 : 0), y + .018 + h / 2 * Math.cos(lean), .05); b.rotation.z = lean; G.add(b);
          x += w + .004 + (lean ? .06 : 0);
        }
      });
      break;
    }
    case 'letto': {
      rbox(1.1, .18, 2.1, .03, m.darkWood, 0, .28);                                 // telaio
      [[-.52, -1.02, 1.15], [.52, -1.02, 1.15], [-.52, 1.02, .75], [.52, 1.02, .75]].forEach(([x, z, h]) => { turnedLeg(h, .04, m.darkWood, x, z); sph(.055, m.darkWood, x, h + .03, z, 10, 8); });
      box(1.0, .5, .05, m.darkWood, 0, .8, -1.02);                                  // testiera a pannelli
      [-.3, 0, .3].forEach(x => box(.24, .36, .02, m.wood, x, .8, -.99));
      box(1.0, .3, .05, m.darkWood, 0, .55, 1.02);                                  // pediera
      rbox(.98, .2, 1.96, .07, m.linen, 0, .47, 0);                                 // materasso
      const pil = sph(.2, m.linen, 0, .64, -.78, 16, 10); pil.scale.set(1.9, .45, .8);   // cuscino
      rbox(1.04, .06, 1.35, .03, m.quilt, 0, .6, .3);                               // coperta trapuntata
      box(1.04, .3, .03, m.quilt, 0, .45, .985);                                    // coperta che ricade ai piedi
      [-1, 1].forEach(s => box(.03, .28, 1.35, m.quilt, s * .535, .46, .3));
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
    case 'roccia': {
      lump(.6, 3, .75, 0, 0).rotation.y = rnd() * 6;
      for (let i = 0; i < 4; i++) { const a = rnd() * 6.28, d = .55 + rnd() * .25; lump(.08 + rnd() * .12, 1, .7, Math.cos(a) * d, Math.sin(a) * d); }
      break;
    }
    case 'masso': {      // grande masso con due rocce appoggiate
      lump(1.2, 4, .7, 0, 0).rotation.y = rnd() * 6;
      lump(.55, 3, .8, .9, .5); lump(.4, 3, .8, -.8, -.7);
      for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, d = 1.1 + rnd() * .2; lump(.08 + rnd() * .1, 1, .7, Math.cos(a) * d, Math.sin(a) * d); }
      break;
    }
    case 'sassi': {      // gruppetto di pietre basse
      for (let i = 0; i < 7; i++) { const a = rnd() * 6.28, d = rnd() * .4; lump(.12 + rnd() * .14, 2, .6, Math.cos(a) * d, Math.sin(a) * d).rotation.y = rnd() * 6; }
      break;
    }
    case 'pino': {       // conifera: tronco e palchi di aghi a cono
      const bk = m.bark;
      put(new T.Mesh(new T.CylinderGeometry(.1, .2, 1.4, 12), bk), 0, .7, 0);
      for (let i = 0; i < 4; i++) {
        const r = .95 - i * .2, h = 1.2 - i * .12, g = new T.ConeGeometry(r, h, 14, 2), q = g.attributes.position;
        for (let j = 0; j < q.count; j++) { const f = .9 + rnd() * .2; q.setX(j, q.getX(j) * f); q.setZ(j, q.getZ(j) * f); }
        g.computeVertexNormals();
        const lf = m.leaf.clone(); lf.color = new T.Color().setHSL(.33 + rnd() * .04, .4, .38 + i * .04);
        put(new T.Mesh(g, lf), 0, 1.3 + i * .62, 0).rotation.y = rnd() * 6;
      }
      break;
    }
    case 'cespuglio': {  // ciuffi di foglie bassi
      for (let i = 0; i < 6; i++) {
        const a = rnd() * 6.28, d = i ? .22 + rnd() * .15 : 0, r = .3 + rnd() * .14, g = new T.IcosahedronGeometry(r, 2), q = g.attributes.position;
        for (let j = 0; j < q.count; j++) { const f = .85 + rnd() * .3; q.setXYZ(j, q.getX(j) * f, q.getY(j) * f * .8, q.getZ(j) * f); }
        g.computeVertexNormals();
        const lf = m.leaf.clone(); lf.color = new T.Color().setHSL(.26 + rnd() * .06, .38, .55 + rnd() * .12);
        put(new T.Mesh(g, lf), Math.cos(a) * d, r * .75 + (i ? 0 : .12), Math.sin(a) * d);
      }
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
    case 'albero': {     // occupa una casella sola: modello rimpicciolito, la chioma sporge appena
      fit = .72;
      const trunk = new T.CylinderGeometry(.14, .26, 2.3, 14, 8), p = trunk.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), tw = Math.sin(y * 2.2) * .04; p.setX(i, p.getX(i) + tw); p.setZ(i, p.getZ(i) + Math.cos(y * 1.7) * .03); }
      trunk.computeVertexNormals();
      const bk = m.bark.clone(); bk.map = m.bark.map.clone(); bk.map.repeat.set(2, 3); bk.map.needsUpdate = true;
      if (m.bark.normalMap) { bk.normalMap = m.bark.normalMap.clone(); bk.normalMap.repeat.set(2, 3); bk.normalMap.needsUpdate = true; }
      put(new T.Mesh(trunk, bk), 0, 1.15, 0);
      for (let i = 0; i < 5; i++) {                                                 // radici
        const a = i / 5 * 6.28 + rnd() * .5, c = Math.cos(a), s = Math.sin(a);
        G.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(c * .12, .35, s * .12), V(c * .3, .1, s * .3), V(c * .5, .01, s * .5)]), 8, .06, 6), bk));
      }
      const tips = [];
      for (let i = 0; i < 4; i++) {                                                 // rami
        const a = i / 4 * 6.28 + rnd(), c = Math.cos(a), s = Math.sin(a), y0 = 1.7 + rnd() * .5;
        const tip = V(c * (.7 + rnd() * .3), y0 + .5 + rnd() * .3, s * (.7 + rnd() * .3));
        G.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(c * .05, y0, s * .05), V(c * .35, y0 + .3, s * .35), tip]), 8, .045, 6), bk));
        tips.push(tip);
      }
      tips.concat([V(0, 3.1, 0), V(.35, 2.7, .3), V(-.4, 2.6, -.25), V(.1, 2.45, -.45)]).forEach((t, i) => {             // chioma a ciuffi
        const g = new T.IcosahedronGeometry(.75 + rnd() * .35, 2), q = g.attributes.position;
        for (let j = 0; j < q.count; j++) { const f = .85 + rnd() * .3; q.setXYZ(j, q.getX(j) * f, q.getY(j) * f * .85, q.getZ(j) * f); }
        g.computeVertexNormals();
        const lf = m.leaf.clone(); lf.color = new T.Color().setHSL(.25 + rnd() * .06, .35, .68 + rnd() * .12);
        put(new T.Mesh(g, lf), t.x, t.y + .15, t.z).rotation.set(rnd() * 3, rnd() * 3, 0);
      });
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
