// Effetti delle aree in 3D (blocco 17). Niente disegnini ripetuti e niente pallini: tutto è fatto con rumore
// procedurale animato negli shader, così sembra materia (fuoco, brina, fumo…) e si vede anche dall'alto.
//  · a terra (fxFloorMat): Fuoco = braci e lingue che scorrono · Gelo = brina con crepe e luccichii ·
//    Fulmine = venature che lampeggiano · Acido = pozza con bolle · Necrotico = fumo scuro che ruota ·
//    Radioso = bagliore dorato con raggi · Forza = increspature viola · Ragnatela = fili · Nebbia = velo leggero
//  · sopra (fxParticles): fiamme (Fuoco), foschia bassa (Gelo, Acido), filamenti che salgono (Necrotico),
//    archi elettrici (Fulmine), colonna di luce (Radioso, solo cerchi), banchi di nebbia (Nebbia).
//  · Oscurità: come prima (disegno a terra + banchi di fumo nero), andava bene.
// Con «✨ Animazioni» spento il tempo degli shader si ferma: tutto resta fermo.
import { FX, inGeom } from './effetti.js';
import { animOn } from './animazioni.js';

const live = new Set();                    // gruppi da animare (escono da soli quando vengono tolti dalla scena)
const uT = { value: 0 };                   // tempo comune a tutti gli shader degli effetti
const texs = {};
function canvasTex(T, key, size, draw) {
  if (texs[key]) return texs[key];
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return (texs[key] = t);
}
const smokeTex = T => canvasTex(T, 'smoke', 128, (x, n) => {
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 14; i++) {
    const px = n * (.3 + r() * .4), py = n * (.3 + r() * .4), R = n * (.15 + r() * .2), g = x.createRadialGradient(px, py, 0, px, py, R);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n);
  }
});
// bordo sfumato del disegno a terra dell'Oscurità (cerchi): alphaMap radiale
export const softEdgeTex = T => canvasTex(T, 'edge', 128, (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(.72, '#fff'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, n, n);
});

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 1.7; a *= .5; } return v; }
float ridge(vec2 p){ return 1. - abs(fbm(p) * 2. - 1.); }
`;
const FX_ID = { fuoco: 0, gelo: 1, fulmine: 2, acido: 3, necrotico: 4, radioso: 5, forza: 6, ragnatela: 7, nebbia: 8 };
// colori: scuro, medio, chiaro
const PAL = {
  fuoco: ['#5a0a00', '#ff4a0a', '#ffd25a'], gelo: ['#3d7fb8', '#bfe6ff', '#ffffff'], fulmine: ['#1a1640', '#7b6cff', '#fffbe0'],
  acido: ['#1f4a08', '#5fcf2e', '#e9ffb0'], necrotico: ['#0a040e', '#3a1650', '#8dffa0'], radioso: ['#8a5a10', '#ffd36b', '#fffbe8'],
  forza: ['#1c1f6e', '#5b62f0', '#e0e4ff'], ragnatela: ['#2e3020', '#8c8f6a', '#f4f4ea'], nebbia: ['#9aa0aa', '#d8dce2', '#ffffff'],
};

/* ---------- a terra ---------- */
const FLOOR_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FLOOR_FS = NOISE + `
uniform float uT, uOp, uR, uK; uniform int uFx; uniform bool uCircle; uniform vec3 uA, uB, uC;
varying vec2 vUv;
void main(){
  vec2 p, q = vec2(0.); float edge = 1., d = 0.;
  if (uCircle) { q = (vUv - .5) * 2.; d = length(q); edge = 1. - smoothstep(.7, 1., d); p = q * uR; }
  else { p = vUv * uK; }
  vec3 col = uB; float a = 0.;
  if (uFx == 0) {                                   // fuoco: braci e lingue che scorrono
    vec2 w = p * 1.2 + vec2(fbm(p * 1.4 + uT * .35), fbm(p * 1.4 - uT * .3)) * 1.6;
    float n = fbm(w + vec2(0., -uT * .7));
    col = mix(uA, uB, smoothstep(.25, .6, n)); col = mix(col, uC, smoothstep(.62, .85, n));
    a = .35 + .65 * smoothstep(.3, .75, n);
  } else if (uFx == 1) {                            // gelo: brina, crepe, luccichii
    float n = fbm(p * 2.2), cr = pow(ridge(p * 2.8), 10.);
    float gl = step(.992, hash(floor(p * 14.) + floor(uT * 1.5))) * .9;
    col = mix(uA, uB, n) + uC * cr * .7 + vec3(gl);
    a = .35 + .45 * n + cr * .4 + gl;
  } else if (uFx == 2) {                            // fulmine: venature che lampeggiano
    float v = pow(ridge(p * 1.4 + vec2(uT * .45, -uT * .32)), 16.);      // lente (prima 5 volte più veloci)
    float fl = .55 + .45 * step(.4, hash(vec2(floor(uT * 3.), 3.)));
    col = mix(uA, uC, clamp(v * 1.5, 0., 1.)) + uB * .15;
    a = .18 + v * 1.4 * fl;
  } else if (uFx == 3) {                            // acido: pozza con bolle che si gonfiano
    float n = fbm(p * 1.8 + uT * .15);
    vec2 g = p * 2.2, ip = floor(g), fp = fract(g); float md = 1.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y)), h = vec2(hash(ip + o), hash(ip + o + 7.1));
      float rr = .18 + .14 * sin(uT * 1.7 + h.x * 6.28);
      md = min(md, abs(length(o + h - fp) - rr));
    }
    float rim = 1. - smoothstep(.0, .05, md);
    col = mix(uA, uB, n) + uC * rim * .8; a = .55 + .3 * n + rim * .3;
  } else if (uFx == 4) {                            // necrotico: fumo scuro che ruota
    vec2 r = vec2(fbm(p + uT * .12), fbm(p + vec2(5.2, 1.3) - uT * .1));
    float n = fbm(p + 2.2 * r);
    col = mix(uA, uB, n) + uC * pow(smoothstep(.62, .9, n), 3.) * .7; a = .55 + .35 * n;
  } else if (uFx == 5) {                            // radioso: bagliore dorato con raggi
    float ang = atan(q.y, q.x), base = uCircle ? 1. - d : .7;
    float ray = noise(vec2(ang * 7., uT * .6)) * noise(vec2(ang * 13., -uT * .4));
    float sh = fbm(p * 1.5 + uT * .2);
    col = mix(uB, uC, base * .7 + ray * .4); a = .2 + .55 * base * (.6 + .6 * ray) + .15 * sh;
  } else if (uFx == 6) {                            // forza: increspature viola
    float rings = pow(.5 + .5 * sin(length(p) * 5. - uT * 2.2), 8.), sh = fbm(p * 1.6 + uT * .25);
    col = mix(uA, uB, sh) + uC * rings * .6; a = .28 + .3 * sh + .35 * rings;
  } else if (uFx == 7) {                            // ragnatela: fili radiali e cerchi irregolari
    float ang = atan(p.y, p.x), rr = length(p);
    float rad = smoothstep(.985, 1., cos(ang * 9. + noise(p * 2.) * .5));
    float ring = smoothstep(.94, 1., cos(rr * 7. + noise(p * 3.) * 1.2));
    float web = max(rad, ring) * smoothstep(.0, .3, rr);
    col = mix(uA, uC, web); a = .18 + .08 * fbm(p * 2.) + web * .75;
  } else {                                           // nebbia: velo leggero che si muove
    float n = fbm(p * .9 + vec2(uT * .08, uT * .05));
    col = mix(uB, uC, n); a = .35 + .4 * n;
  }
  gl_FragColor = vec4(col, clamp(a, 0., 1.) * edge * uOp);
}`;
// geo: { circle: true, rc: raggio in caselle } oppure { circle: false, k: caselle per unità 3D }
export function fxFloorMat(T, fx, geo) {
  const pal = (PAL[fx] || PAL.forza).map(h => new T.Color(h));
  return new T.ShaderMaterial({
    uniforms: { uT, uOp: { value: fx === 'nebbia' ? .55 : .92 }, uR: { value: geo.rc || 1 }, uK: { value: geo.k || 1 }, uFx: { value: FX_ID[fx] ?? 6 },
      uCircle: { value: !!geo.circle }, uA: { value: pal[0] }, uB: { value: pal[1] }, uC: { value: pal[2] } },
    vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS, transparent: true, depthWrite: false, side: T.DoubleSide,
  });
}

/* ---------- sopra: quadrati rivolti alla telecamera con fiamme o fumo nello shader ---------- */
const BB_VS = `varying vec2 vUv; void main(){ vUv = uv;
  vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
  mv.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  gl_Position = projectionMatrix * mv; }`;
const BB_FS = NOISE + `
uniform float uT, uOp, uSeed; uniform bool uFlame; uniform vec3 uA, uB, uC;
varying vec2 vUv;
void main(){
  vec2 q = vUv - .5; vec3 col; float a;
  if (uFlame) {
    float y = vUv.y, w = mix(.46, .1, pow(y, 1.2));
    float wob = (fbm(vec2(vUv.x * 2. + uSeed, y * 1.6 - uT * 2.)) - .5) * .4 * y;
    float shape = 1. - smoothstep(w * .15, w, abs(q.x + wob));
    float n = fbm(vec2(vUv.x * 4. + uSeed, y * 3.5 - uT * 2.8));
    float inten = shape * pow(1. - y, .9) * (.55 + .9 * n);
    col = mix(uA, uB, smoothstep(.1, .55, inten)); col = mix(col, uC, smoothstep(.6, 1.1, inten));
    a = clamp(inten * 1.6, 0., 1.) * smoothstep(0., .1, y);
  } else {
    float r = length(q) * 2.;
    float n = fbm(q * 2.6 + vec2(uSeed, uSeed * .7) + vec2(uT * .07, -uT * .05));
    a = (1. - smoothstep(.25, 1., r)) * smoothstep(.28, .72, n);
    col = mix(uB, uC, n);
  }
  gl_FragColor = vec4(col, a * uOp);
}`;
function bbMat(T, fx, flame, op, add) {
  const pal = (PAL[fx] || PAL.nebbia).map(h => new T.Color(h));
  return new T.ShaderMaterial({
    uniforms: { uT, uOp: { value: op }, uSeed: { value: Math.random() * 50 }, uFlame: { value: flame }, uA: { value: pal[0] }, uB: { value: pal[1] }, uC: { value: pal[2] } },
    vertexShader: BB_VS, fragmentShader: BB_FS, transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending,
  });
}
// colonna di luce del Radioso (solo cerchi): cilindro aperto, luce che sfuma verso l'alto e raggi che scorrono
const COL_FS = NOISE + `uniform float uT; uniform vec3 uB, uC; varying vec2 vUv;
void main(){ float r = noise(vec2(vUv.x * 40., vUv.y * 2. - uT * .8)) * .7 + .3;
  float a = pow(1. - vUv.y, 2.2) * .35 * r; gl_FragColor = vec4(mix(uB, uC, r), a); }`;

// geo: forma dell'area in pixel della mappa (areaGeom); k: unità 3D per pixel; cw: lato di una casella in unità 3D; cell: lato in pixel
export function fxParticles(T, fx, geo, k, cw, cell, phone) {
  if (!FX[fx] || fx === 'ragnatela' || fx === 'forza') return null;
  let x0, y0, x1, y1, cx, cy;
  if (geo.circle) { x0 = geo.cx - geo.r; x1 = geo.cx + geo.r; y0 = geo.cy - geo.r; y1 = geo.cy + geo.r; cx = geo.cx; cy = geo.cy; }
  else {
    x0 = Math.min(...geo.pts.map(p => p[0])); x1 = Math.max(...geo.pts.map(p => p[0]));
    y0 = Math.min(...geo.pts.map(p => p[1])); y1 = Math.max(...geo.pts.map(p => p[1]));
    cx = geo.pts.reduce((s, p) => s + p[0], 0) / geo.pts.length; cy = geo.pts.reduce((s, p) => s + p[1], 0) / geo.pts.length;
  }
  const m2 = (geo.circle ? Math.PI * geo.r * geo.r : (x1 - x0) * (y1 - y0) * .6) / (cell * cell) * 2.25;
  const cnt = (dens, lo, hi) => Math.max(lo, Math.min(hi, Math.round(m2 * dens * (phone ? .5 : 1))));
  const pick = () => {                       // punto a caso dentro l'area, in unità 3D rispetto al centro
    for (let i = 0; i < 20; i++) { const px = x0 + Math.random() * (x1 - x0), py = y0 + Math.random() * (y1 - y0); if (inGeom(geo, px, py)) return [(px - cx) * k, (py - cy) * k]; }
    return [0, 0];
  };
  const grp = new T.Group(); grp.position.set(cx * k, 0, cy * k);
  const quad = new T.PlaneGeometry(1, 1);
  const ticks = [];
  // quadrati con fiamma o fumo; move: 'still' / 'drift' / 'rise'
  const cloud = (n, flame, op, add, w, h, ya, yb, move) => {
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(quad, bbMat(T, fx, flame, op, add)), [px, pz] = pick(), s = .75 + Math.random() * .5;
      m.scale.set(w * cw * s, h * cw * s, 1); m.renderOrder = 5; m.frustumCulled = false;
      const b = { hx: px, hz: pz, y: (ya + Math.random() * (yb - ya)) * cw, ph: Math.random() * 6.3 };
      if (flame) b.y = h * cw * s / 2;                // le fiamme partono da terra
      m.position.set(px, b.y, pz); grp.add(m);
      if (move === 'drift') ticks.push((dt, t) => { m.position.x = b.hx + Math.sin(t / 4 + b.ph) * cw * .4; m.position.z = b.hz + Math.cos(t / 5 + b.ph) * cw * .4; });
      if (move === 'rise') ticks.push(dt => {
        b.y += dt * cw * .25; if (b.y > yb * cw) { const [x, z] = pick(); b.hx = x; b.hz = z; b.y = ya * cw; }
        m.position.set(b.hx, b.y, b.hz); m.material.uniforms.uOp.value = op * Math.sin(Math.PI * (b.y / cw - ya) / (yb - ya));
      });
    }
  };
  if (fx === 'fuoco') cloud(cnt(.4, 4, 26), true, 1, true, .9, 1.5, 0, 0, 'still');           // fiamme
  else if (fx === 'gelo') cloud(cnt(.22, 3, 14), false, .45, false, 1.8, 1, .25, .45, 'drift');  // foschia gelida bassa
  else if (fx === 'acido') cloud(cnt(.2, 3, 12), false, .4, false, 1.6, .9, .2, .4, 'drift');    // vapori verdi
  else if (fx === 'necrotico') cloud(cnt(.25, 3, 14), false, .7, false, 1.1, 1.3, .2, 1.6, 'rise');   // filamenti scuri che salgono
  else if (fx === 'nebbia') { cloud(cnt(.55, 6, 40), false, .8, false, 2, 1.5, .2, 1.4, 'drift'); cloud(cnt(.25, 3, 18), false, .9, false, 2.4, 1.2, .1, .3, 'drift'); }
  else if (fx === 'oscurita') {               // come prima: banchi di fumo nero
    const mat = new T.MeshBasicMaterial({ map: smokeTex(T), color: new T.Color('#020104'), transparent: true, opacity: .7, depthWrite: false });
    for (let i = 0; i < cnt(.45, 3, 24); i++) {
      const m = new T.Mesh(quad, mat), [px, pz] = pick(), s = 1.6 * cw * (.7 + Math.random() * .6), ph = Math.random() * 6.3;
      m.scale.set(s, s * .7, 1); m.position.set(px, 1.1 * cw * (.25 + Math.random() * .6), pz); m.renderOrder = 5; grp.add(m);
      ticks.push((dt, t, cam) => { m.quaternion.copy(cam.quaternion); m.position.x = px + Math.sin(t / 4 + ph) * cw * .5; m.position.z = pz + Math.cos(t / 5 + ph) * cw * .5; });
    }
  } else if (fx === 'radioso' && geo.circle) {
    const r = geo.r * k, pal = PAL.radioso.map(h => new T.Color(h));
    const c = new T.Mesh(new T.CylinderGeometry(r * .97, r * .97, 2.2 * cw, 64, 1, true), new T.ShaderMaterial({
      uniforms: { uT, uB: { value: pal[1] }, uC: { value: pal[2] } }, vertexShader: FLOOR_VS, fragmentShader: COL_FS,
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    c.position.y = 1.1 * cw; c.renderOrder = 5; grp.add(c);
  } else if (fx === 'fulmine') {              // archi elettrici che cambiano di continuo
    const N = cnt(.12, 2, 8), SEG = 10, pos = new Float32Array(N * SEG * 2 * 3);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const mat = new T.LineBasicMaterial({ color: new T.Color('#f4f0ff'), transparent: true, opacity: .95, blending: T.AdditiveBlending, depthWrite: false });
    const lines = new T.LineSegments(g, mat); lines.renderOrder = 6; lines.frustumCulled = false; grp.add(lines);
    const regen = () => {
      let o = 0;
      for (let i = 0; i < N; i++) {
        const [ax, az] = pick(), [bx, bz] = pick(), h = (.15 + Math.random() * .9) * cw;
        let px = ax, py = h, pz = az;
        for (let s = 1; s <= SEG; s++) {
          const u = s / SEG, j = s === SEG ? 0 : cw * .22;
          const nx = ax + (bx - ax) * u + (Math.random() - .5) * j, nz = az + (bz - az) * u + (Math.random() - .5) * j, ny = h + Math.sin(u * Math.PI) * cw * .3 + (Math.random() - .5) * j;
          pos.set([px, py, pz, nx, ny, nz], o); o += 6; px = nx; py = ny; pz = nz;
        }
      }
      g.attributes.position.needsUpdate = true;
    };
    regen(); let acc = 0;
    ticks.push(dt => { acc += dt; if (acc > .09) { acc = 0; regen(); mat.opacity = Math.random() < .25 ? .15 : .95; } });
  }
  grp.userData.tick = (dt, t, cam) => ticks.forEach(f => f(dt, t, cam));
  live.add(grp);
  return grp;
}

// da chiamare a ogni fotogramma della vista 3D (con le animazioni spente il tempo si ferma e tutto resta fermo)
export function fxTick3d(dt, now, cam) {
  const d = animOn('fx') ? dt : 0;
  uT.value += d;
  live.forEach(g => {
    let o = g; while (o.parent) o = o.parent;
    if (!o.isScene) { live.delete(g); return; }        // tolto dalla scena
    g.userData.tick(d, uT.value, cam);
  });
}
