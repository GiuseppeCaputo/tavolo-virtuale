// Effetti delle aree in 3D (blocco 17): poche particelle leggere sopra il disegno a terra, al posto delle cupole.
// Fuoco: scintille che salgono · Gelo: fiocchi che scendono · Fulmine: lampi che compaiono e spariscono ·
// Acido: bolle che salgono · Necrotico: filamenti scuri · Radioso: puntini luminosi · Forza: rune che girano piano ·
// Nebbia e Oscurità: banchi di fumo morbido alti quanto le pedine, che si spostano lentamente · Ragnatela: niente.
// Qualche decina di punti per area (metà sul telefono); con «✨ Animazioni» spento restano fermi.
import { FX, inGeom } from './effetti.js';
import { animOn } from './animazioni.js';

const live = new Set();                // gruppi da animare (escono da soli quando vengono tolti dalla scena)
const texs = {};
function canvasTex(T, key, size, draw) {
  if (texs[key]) return texs[key];
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return (texs[key] = t);
}
const dotTex = T => canvasTex(T, 'dot', 64, (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, n, n);
});
const runeTex = T => canvasTex(T, 'rune', 64, (x, n) => {
  x.strokeStyle = '#fff'; x.lineWidth = 3; x.shadowColor = '#fff'; x.shadowBlur = 6;
  x.beginPath(); x.arc(n / 2, n / 2, n * .34, 0, 7); x.stroke();
  x.beginPath(); for (let i = 0; i <= 3; i++) { const a = i * Math.PI * 2 / 3 - Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](n / 2 + Math.cos(a) * n * .26, n / 2 + Math.sin(a) * n * .26); } x.stroke();
});
const smokeTex = T => canvasTex(T, 'smoke', 128, (x, n) => {
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 14; i++) {
    const px = n * (.3 + r() * .4), py = n * (.3 + r() * .4), R = n * (.15 + r() * .2), g = x.createRadialGradient(px, py, 0, px, py, R);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n);
  }
});
// bordo sfumato del disegno a terra (cerchi): alphaMap radiale
export const softEdgeTex = T => canvasTex(T, 'edge', 128, (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(.72, '#fff'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, n, n);
});

// mode: rise / fall / blink / orbit; dens = particelle per m²; h = altezza in caselle; v = velocità in caselle/s; sz = grandezza in caselle
const CFG = {
  fuoco:     { mode: 'rise', dens: 1.4, h: 1.3, v: .9, sz: .26, cols: ['#ffd24a', '#ff8a1e', '#ff4a10'], add: true },
  gelo:      { mode: 'fall', dens: 1.1, h: 1.4, v: .35, sz: .17, cols: ['#ffffff', '#cfefff'], add: false },
  fulmine:   { mode: 'blink', dens: .5, h: 1.2, v: 0, sz: .34, cols: ['#fff79a', '#ffffff', '#b9b0ff'], add: true },
  acido:     { mode: 'rise', dens: .9, h: .7, v: .3, sz: .18, cols: ['#d8ff8a', '#7fe03a'], add: false },
  necrotico: { mode: 'rise', dens: .9, h: 1.1, v: .25, sz: .26, cols: ['#2a1433', '#6b3b80', '#8dffa0'], add: false },
  radioso:   { mode: 'rise', dens: 1.1, h: 1.4, v: .35, sz: .2, cols: ['#ffffff', '#ffe98a', '#ffc24a'], add: true },
  forza:     { mode: 'orbit', dens: .3, h: 1, v: .25, sz: .4, cols: ['#d6dbff', '#9aa2ff'], add: true, tex: 'rune' },
  nebbia:    { mode: 'smoke', dens: .45, h: 1.1, v: .12, sz: 1.6, cols: ['#e6e9ee'], op: .55 },
  oscurita:  { mode: 'smoke', dens: .45, h: 1.1, v: .1, sz: 1.6, cols: ['#020104'], op: .7 },
};

// geo: forma dell'area in pixel della mappa (areaGeom); k: unità 3D per pixel; cw: lato di una casella in unità 3D; cell: lato in pixel
export function fxParticles(T, fx, geo, k, cw, cell, phone) {
  const c = CFG[fx]; if (!c || !FX[fx]) return null;
  // contorno e centro in pixel
  let x0, y0, x1, y1, cx, cy;
  if (geo.circle) { x0 = geo.cx - geo.r; x1 = geo.cx + geo.r; y0 = geo.cy - geo.r; y1 = geo.cy + geo.r; cx = geo.cx; cy = geo.cy; }
  else {
    x0 = Math.min(...geo.pts.map(p => p[0])); x1 = Math.max(...geo.pts.map(p => p[0]));
    y0 = Math.min(...geo.pts.map(p => p[1])); y1 = Math.max(...geo.pts.map(p => p[1]));
    cx = geo.pts.reduce((s, p) => s + p[0], 0) / geo.pts.length; cy = geo.pts.reduce((s, p) => s + p[1], 0) / geo.pts.length;
  }
  const area = geo.circle ? Math.PI * geo.r * geo.r : (x1 - x0) * (y1 - y0) * .6;
  const m2 = area / (cell * cell) * 2.25;
  const n = Math.max(c.mode === 'smoke' ? 3 : 8, Math.min(c.mode === 'smoke' ? 24 : 90, Math.round(m2 * c.dens * (phone ? .5 : 1))));
  const pick = () => {                   // punto a caso dentro l'area, in unità 3D rispetto al centro
    for (let i = 0; i < 20; i++) { const px = x0 + Math.random() * (x1 - x0), py = y0 + Math.random() * (y1 - y0); if (inGeom(geo, px, py)) return [(px - cx) * k, (py - cy) * k]; }
    return [0, 0];
  };
  const grp = new T.Group(); grp.position.set(cx * k, 0, cy * k);
  const H = c.h * cw;
  if (c.mode === 'smoke') {               // banchi di fumo: piani morbidi rivolti alla telecamera
    const mat = new T.MeshBasicMaterial({ map: smokeTex(T), color: new T.Color(c.cols[0]), transparent: true, opacity: c.op, depthWrite: false });
    const geom = new T.PlaneGeometry(1, 1);
    const banks = [];
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(geom, mat), [px, pz] = pick(), s = c.sz * cw * (.7 + Math.random() * .6);
      m.scale.set(s, s * .7, 1); m.position.set(px, H * (.25 + Math.random() * .6), pz); m.renderOrder = 4;
      banks.push({ m, ph: Math.random() * 6.3, vx: (Math.random() - .5) * c.v * cw, vz: (Math.random() - .5) * c.v * cw, hx: px, hz: pz });
      grp.add(m);
    }
    grp.userData.tick = (dt, now, cam) => {
      banks.forEach(b => {
        b.m.quaternion.copy(cam.quaternion);
        if (!animOn()) return;
        b.m.position.x = b.hx + Math.sin(now / 4000 + b.ph) * cw * .5;
        b.m.position.z = b.hz + Math.cos(now / 5000 + b.ph) * cw * .5;
        b.m.material.opacity = c.op;
      });
    };
    live.add(grp);
    return grp;
  }
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), P = [];
  const cols = c.cols.map(h => new T.Color(h));
  for (let i = 0; i < n; i++) {
    const [px, pz] = pick(), cc = cols[i % cols.length];
    P.push({ x: px, z: pz, y: Math.random() * H, ph: Math.random() * 6.3, a: Math.atan2(pz, px), r: Math.hypot(px, pz) });
    col.set([cc.r, cc.g, cc.b], i * 3);
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.BufferAttribute(pos, 3)); geom.setAttribute('color', new T.BufferAttribute(col, 3));
  const mat = new T.PointsMaterial({ size: c.sz * cw, map: c.tex === 'rune' ? runeTex(T) : dotTex(T), vertexColors: true, transparent: true, depthWrite: false,
    blending: c.add ? T.AdditiveBlending : T.NormalBlending, opacity: .95, sizeAttenuation: true });
  const pts = new T.Points(geom, mat); pts.renderOrder = 4; pts.frustumCulled = false;
  grp.add(pts);
  const write = () => { P.forEach((p, i) => { pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; }); geom.attributes.position.needsUpdate = true; };
  write();
  grp.userData.tick = (dt, now) => {
    if (!animOn()) return;
    const v = c.v * cw * dt;
    P.forEach(p => {
      if (c.mode === 'rise') {
        p.y += v * (.6 + .4 * Math.sin(p.ph)); p.x += Math.sin(now / 600 + p.ph) * cw * .08 * dt;
        if (p.y > H) { const [x, z] = pick(); p.x = x; p.z = z; p.y = 0; }
      } else if (c.mode === 'fall') {
        p.y -= v; p.x += Math.sin(now / 900 + p.ph) * cw * .12 * dt;
        if (p.y < 0) { const [x, z] = pick(); p.x = x; p.z = z; p.y = H; }
      } else if (c.mode === 'blink') {
        if (Math.random() < dt * 5) { const [x, z] = pick(); p.x = x; p.z = z; p.y = Math.random() * H; }
      } else if (c.mode === 'orbit') {
        p.a += dt * c.v * (p.ph > 3 ? 1 : -1); p.x = Math.cos(p.a) * p.r; p.z = Math.sin(p.a) * p.r;
        p.y = H * (.35 + .25 * Math.sin(now / 1200 + p.ph));
      }
    });
    if (c.mode === 'blink') mat.opacity = .5 + Math.random() * .5;
    write();
  };
  live.add(grp);
  return grp;
}

// da chiamare a ogni fotogramma della vista 3D
export function fxTick3d(dt, now, cam) {
  live.forEach(g => {
    let o = g; while (o.parent) o = o.parent;
    if (!o.isScene) { live.delete(g); return; }        // tolto dalla scena
    g.userData.tick(dt, now, cam);
  });
}
