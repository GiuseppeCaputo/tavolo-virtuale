// Fiamme animate in 3D sugli oggetti che fanno luce (candele, candelieri, lampadari, lanterna, torcia, fuochi).
// Ogni fiamma è un piccolo foglio rivolto verso la telecamera con un disegno di fuoco calcolato dalla scheda video
// (rumore che sale, punta che oscilla, nucleo chiaro, alone): un solo materiale per tutte, quindi costa pochissimo.
// Le fiamme si posano da sole sulla cima delle candele del modello (vertici della cera raggruppati); per torcia,
// lanterna e fuochi la posizione dipende dalla forma dell'oggetto. Con le animazioni spente restano ferme.

// tipo di fiamma per oggetto: c = una fiamma per candela (cera del modello), top = in cima, lan = dentro la lanterna,
// cand = candeliere vuoto: ci mettiamo noi una candela di cera (CANDELA) e la fiamma in cima; fire = fuoco grande (più fiamme insieme)
// (top: altezza della fiamma in metri; fire: altezza rispetto alla larghezza, dove cercare la legna, punto della legna da cui parte)
export const FUOCO = {
  candela: 'c', candela_2: 'c', candela_3: 'c', candeliere: ['cand', .12], candeliere_a_tre_bracci: 'c', candelabro: 'c',
  lampadario: 'c', lampadario_grande: 'c', lanterna: 'lan', torcia: ['top', .42], focolare: ['fire', .8, .62, .9], fuoco_col_treppiede: ['fire', .55, .04, .6],
};

// candela messa da noi sul candeliere (metri)
export const CANDELA = { r: .018, h: .1 };
export function makeCandle(T, x, yTop) {
  const m = new T.Mesh(new T.CylinderGeometry(CANDELA.r, CANDELA.r * 1.05, CANDELA.h, 14), new T.MeshStandardMaterial({ color: 0xefe6cf, roughness: .55 }));
  m.position.set(x[0], yTop - CANDELA.h / 2, x[1]); m.castShadow = true; return m;
}

const VS = `
attribute float aSeed;
varying vec2 vUv; varying float vSeed;
void main() {
  vUv = uv; vSeed = aSeed;
  vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float sc = length(modelMatrix[0].xyz);
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) + camUp * 0.6);          // dritta, ma visibile anche guardando dall'alto
  vec3 wp = c + right * position.x * sc + up * position.y * sc;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const FS = `
uniform float uTime;
varying vec2 vUv; varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  float t = uTime + vSeed * 13.0, y = vUv.y;
  float n = fbm(vec2(vUv.x * 3.0 + vSeed * 7.0, y * 3.2 - t * 2.4));
  float sway = (noise(vec2(t * 1.1, vSeed * 5.0)) - 0.5) * 0.22 * y;
  float x = vUv.x - 0.5 + sway + (n - 0.5) * 0.24 * y;
  float h = (y - 0.06) / 0.78;
  float w = 0.27 * pow(max(0.0, 1.0 - h), 0.85) * smoothstep(0.0, 0.2, h) + 0.02 * smoothstep(0.0, 0.1, h);
  float body = smoothstep(w, w * 0.35, abs(x)) * step(0.0, h) * smoothstep(1.0, 0.7, h + (n - 0.5) * 0.4);
  float core = smoothstep(w * 0.6, 0.0, abs(x)) * smoothstep(0.62, 0.08, h) * step(0.0, h);
  vec3 col = mix(vec3(0.85, 0.18, 0.02), vec3(1.0, 0.55, 0.12), smoothstep(0.0, 0.8, body));
  col = mix(col, vec3(1.0, 0.93, 0.7), core);
  float d = length(vec2(vUv.x - 0.5, (y - 0.32) * 0.85));
  float glow = exp(-d * d * 16.0) * 0.18;
  gl_FragColor = vec4(col * body * 1.15 + vec3(1.0, 0.5, 0.18) * glow, 1.0);
}`;

let MAT = null;
function material(T) {
  if (!MAT) MAT = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  return MAT;
}
// una fiamma alta s metri, con la base nel punto (x, y, z)
export function makeFlame(T, x, y, z, s, seed, wide) {
  const g = new T.PlaneGeometry(.55 * (wide || 1), 1); g.translate(0, .5, 0);
  g.setAttribute('aSeed', new T.BufferAttribute(new Float32Array(4).fill(seed === undefined ? Math.random() : seed), 1));
  const m = new T.Mesh(g, material(T));
  m.position.set(x, y - s * .06, z); m.scale.setScalar(s); m.renderOrder = 5; m.frustumCulled = false;
  m.userData.fiamma = true;     // diag3d.js: si possono nascondere tutte
  return m;
}
// tempo delle fiamme (dal ciclo di disegno); con le animazioni spente non avanza
export function tickFlames(sec) { if (MAT) MAT.uniforms.uTime.value = sec; }

// dove mettere le fiamme di un modello appena caricato (coordinate del modello): [[x, y, z, altezza], …]
export function flameSpots(T, root, kind) {
  const [k1, a1, a2, a3] = Array.isArray(kind) ? kind : [kind];
  kind = k1;
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root), c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
  // centro (dall'alto) di un gruppo di vertici: metà tra il minimo e il massimo, non la media (che pende verso le parti più fitte)
  const mid = (a, i) => { let lo = Infinity, hi = -Infinity; a.forEach(q => { lo = Math.min(lo, q[i]); hi = Math.max(hi, q[i]); }); return (lo + hi) / 2; };
  // vertici di una parte del modello (per materiale e/o altezza), in coordinate del modello
  const verts = (matRe, maxY) => {
    const out = [], v = new T.Vector3();
    root.traverse(o => {
      if (!o.isMesh || !o.material || (matRe && !matRe.test(o.material.name || ''))) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (maxY === undefined || v.y < maxY) out.push([v.x, v.y, v.z]); }
    });
    return out;
  };
  const mean = (a, i) => a.reduce((s, q) => s + q[i], 0) / a.length;
  if (kind === 'top') {        // torcia: al centro della parte più alta (il cesto), non del supporto attaccato al muro
    const hi = verts(null).filter(q => q[1] > box.max.y - sz.y * .08);
    return [[hi.length ? mid(hi, 0) : c.x, box.max.y - sz.y * .07, hi.length ? mid(hi, 2) : c.z, a1]];
  }
  if (kind === 'cand') {       // candeliere: la candela va nel piattino in cima, la fiamma sulla candela
    // il piattino è al centro della base (il manico, più alto, sta di lato): centro dalla base, bordo del piattino = punto
    // più alto vicino a quel centro; la candela affonda di 1 cm nel piattino
    const all = verts(null), base = all.filter(q => q[1] < box.min.y + sz.y * .15);
    const x = base.length ? mid(base, 0) : c.x, z = base.length ? mid(base, 2) : c.z;
    const near = all.filter(q => Math.hypot(q[0] - x, q[2] - z) < .045), rim = near.length ? Math.max(...near.map(q => q[1])) : box.max.y;
    return [[x, rim - .01 + CANDELA.h, z, a1]];
  }
  if (kind === 'lan') {        // lanterna da muro: la gabbia è la parte più bassa del modello
    const low = verts(null, box.min.y + sz.y * .25);
    return [[low.length ? mid(low, 0) : c.x, box.min.y + sz.y * .17, low.length ? mid(low, 2) : c.z, .14]];
  }
  if (kind === 'fire') {       // fuoco: sopra la legna (materiale «Furniture»), in un mucchio di fiamme
    const wood = verts(/Furniture/, box.min.y + sz.y * a2 + .3);
    const x = wood.length ? mean(wood, 0) : c.x, z = wood.length ? mean(wood, 2) : c.z;
    const ys = wood.map(q => q[1]).sort((p, q) => p - q), y = ys.length ? ys[Math.floor(ys.length * a3)] : box.min.y + sz.y * a2;
    const r = Math.min(sz.x, sz.z) * .06, H = Math.min(sz.x, sz.z) * a1;
    return [[x, y, z, H, 1.3], [x + r, y, z + r * .3, H * .75, 1.2], [x - r * .8, y, z + r * .5, H * .8, 1.2], [x + r * .2, y, z - r, H * .7, 1.2], [x - r * .4, y, z - r * .5, H * .85, 1.2]];
  }
  // candele: vertici della cera (materiale «Props»), raggruppati per vicinanza vista dall'alto; la fiamma va sulla cima
  const pts = verts(/Props/);
  if (!pts.length) return [[c.x, box.max.y, c.z, .1]];
  const G = .015, cells = new Map();
  pts.forEach(q => { const k = Math.round(q[0] / G) + ',' + Math.round(q[2] / G); (cells.get(k) || cells.set(k, []).get(k)).push(q); });
  const seen = new Set(), out = [];
  cells.forEach((_, k0) => {
    if (seen.has(k0)) return;
    const st = [k0], comp = []; seen.add(k0);
    while (st.length) {
      const k = st.pop(), [a, b] = k.split(',').map(Number); comp.push(...cells.get(k));
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const nk = (a + dx) + ',' + (b + dz); if (cells.has(nk) && !seen.has(nk)) { seen.add(nk); st.push(nk); } }
    }
    // centro della candela (dall'alto) e cima dello stoppino: il punto più alto vicino al centro (il bordo della cera
    // sciolta è spesso più alto dello stoppino, e la fiamma finiva di lato)
    const x = mid(comp, 0), z = mid(comp, 2), r = Math.max(...comp.map(q => Math.hypot(q[0] - x, q[2] - z)));
    const wick = comp.filter(q => Math.hypot(q[0] - x, q[2] - z) < Math.max(.006, r * .22));
    const top = Math.max(...(wick.length ? wick : comp).map(q => q[1]));
    if (r < .2) out.push([x, top, z, Math.max(.07, Math.min(.15, r * 3.2))]);
  });
  return out.length ? out : [[c.x, box.max.y, c.z, .1]];
}
