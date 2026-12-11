// Strutture fatte da noi (macerie, altari, torri, carrelli…): forme costruite con three.js e scritte in glTF da creati.mjs.
// Pietra: texture generata da organici.py (T_Pietra_*), proiettata dai tre assi in metri (stessa grandezza su tutti i pezzi).
// Legno e ferro: le texture (trim sheet) di Quaternius Fantasy Props, come i banconi.
// Tutto è deterministico (numeri casuali con un seme): rigenerando, i modelli escono uguali.
import * as T from 'three';

// zone del trim del legno e del metallo (come in creati.mjs): u0, v0, u1, v1
const R = { plank: [0, .085, 1, .175], end: [.012, .748, .118, .84], beam: [.515, .556, .955, .61], iron: [0, .015, 1, .1] };
const TILE_PIETRA = 1.3;      // metri per ripetizione della texture della pietra

export function rng(seed) {    // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hash = (x, y, z, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };

// contenitore dei pezzi: per ogni materiale posizioni, normali, UV (triangoli sciolti: ombreggiatura piatta, low-poly)
export function nuovo() { return {}; }
function put(G, mat, geo, uvf) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const o = G[mat] || (G[mat] = { p: [], n: [], t: [] });
  for (let i = 0; i < p.count; i += 3) {
    // normale della faccia per la proiezione della texture
    const a = new T.Vector3().fromBufferAttribute(p, i), b = new T.Vector3().fromBufferAttribute(p, i + 1), c = new T.Vector3().fromBufferAttribute(p, i + 2);
    const fn = new T.Vector3().subVectors(c, b).cross(new T.Vector3().subVectors(a, b)).normalize();
    for (let k = 0; k < 3; k++) {
      o.p.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); o.n.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
      o.t.push(...uvf(p, i + k, fn, uv));
    }
  }
}
// pietra: UV dal piano più vicino alla faccia
const triplanar = (p, i, fn) => {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
  if (ay >= ax && ay >= az) return [x / TILE_PIETRA, z / TILE_PIETRA];
  if (ax >= az) return [z / TILE_PIETRA, y / TILE_PIETRA];
  return [x / TILE_PIETRA, y / TILE_PIETRA];
};

// blocco di pietra squadrato e sbeccato: gli spigoli si spostano a caso (lo stesso spostamento per lo stesso punto,
// così le facce restano unite). chip = quanto è rovinato (metri). m = matrice (posizione, rotazione).
export function sasso(G, sx, sy, sz, m, chip = .04, seed = 1, mat = 'pietra') {
  const g = new T.BoxGeometry(sx, sy, sz), p = g.attributes.position;          // spigoli netti: si spostano solo gli angoli
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = [x, y, z].map(v => Math.round(v * 1000));
    p.setXYZ(i, x + (hash(...k, seed) - .5) * chip * 2, y + (hash(k[1], k[2], k[0], seed + 1) - .5) * chip * 2, z + (hash(k[2], k[0], k[1], seed + 2) - .5) * chip * 2);
  }
  g.applyMatrix4(m); put(G, mat, g, triplanar);
}
// forma qualsiasi di pietra (cilindri, cupole…), già spostata con m
export function pietra(G, geo, m, chip = 0, seed = 1, mat = 'pietra') {
  if (chip) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = [x, y, z].map(v => Math.round(v * 1000));
      p.setXYZ(i, x + (hash(...k, seed) - .5) * chip * 2, y + (hash(k[1], k[2], k[0], seed + 1) - .5) * chip * 2, z + (hash(k[2], k[0], k[1], seed + 2) - .5) * chip * 2);
    }
  }
  geo.applyMatrix4(m); put(G, mat, geo, triplanar);
}
// trave o asse di legno lungo x (venatura lungo x); le testate con gli anelli del legno. reg = zona del trim
export function legno(G, sx, sy, sz, m, reg = 'beam', seed = 0) {
  const g = new T.BoxGeometry(sx, sy, sz), uv = g.attributes.uv, [u0, v0, u1, v1] = R[reg], [e0, f0, e1, f1] = R.end;
  const per = uv.count / 6, off = hash(seed, 1, 2) * .6;
  for (let f = 0; f < 6; f++) for (let i = f * per; i < (f + 1) * per; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (f < 2) uv.setXY(i, e0 + u * (e1 - e0), f1 - v * (f1 - f0));                    // testate
    else { const across = f < 4 ? sz : sy, span = Math.min(1, (v1 - v0) * sx / Math.max(across, .02)); uv.setXY(i, u0 + off + u * span * (u1 - u0), v1 - v * (v1 - v0)); }
  }
  g.applyMatrix4(m); put(G, 'wood', g, (p, i, fn, a) => [a.getX(i), a.getY(i)]);
}
export function ferro(G, geo, m) {
  const [u0, v0, u1, v1] = R.iron, uv = geo.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0) * 3, v0 + uv.getY(i) * (v1 - v0));
  geo.applyMatrix4(m); put(G, 'metal', geo, (p, i, fn, a) => (a ? [a.getX(i), a.getY(i)] : [0, 0]));
}
// matrice da posizione, rotazione (x, y, z in radianti) e scala
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1));

/* ---------------- modelli ---------------- */

// mucchio di macerie: un nucleo basso di pietrisco, sopra blocchi squadrati sparsi e inclinati, sassi piccoli ai bordi,
// qualche trave spezzata. R = raggio, H = altezza del mucchio
function mucchio(G, Rg, H, seed, travi) {
  const r = rng(seed);
  const core = new T.IcosahedronGeometry(1, 1); core.scale(Rg * .82, H * .62, Rg * .82);
  pietra(G, core, M(0, 0, 0), .07, seed, 'pietraScura');
  const hh = d => H * Math.max(0, 1 - (d / Rg) ** 2);
  const n = Math.round(10 + Rg * Rg * 14);
  for (let i = 0; i < n; i++) {
    const d = Math.sqrt(r()) * Rg, an = r() * Math.PI * 2, x = Math.cos(an) * d, z = Math.sin(an) * d;
    const s = .18 + r() * .28, sx = s * (1 + r() * .6), sy = s * (.5 + r() * .4), sz = s * (.7 + r() * .5);
    const y = hh(d) * (.55 + r() * .4) - sy * .15;
    sasso(G, sx, sy, sz, M(x, y, z, (r() - .5) * .9, r() * 6.3, (r() - .5) * .9), .035, seed * 100 + i);
  }
  for (let i = 0; i < n * .8; i++) {              // sassi piccoli
    const d = Rg * (.6 + r() * .55), an = r() * Math.PI * 2, s = .06 + r() * .1;
    sasso(G, s * 1.3, s * .8, s, M(Math.cos(an) * d, s * .3, Math.sin(an) * d, r(), r() * 6, r()), .02, seed * 300 + i, r() < .5 ? 'pietra' : 'pietraScura');
  }
  for (let i = 0; i < travi; i++) {              // travi spezzate appoggiate al mucchio
    const an = r() * Math.PI * 2, L = 1 + r() * .9, d = Rg * .35;
    legno(G, L, .16, .2, M(Math.cos(an) * d, H * .55 + .05, Math.sin(an) * d, 0, an + Math.PI / 2 + (r() - .5), (r() > .5 ? 1 : -1) * (.25 + r() * .3)), 'beam', seed + i);
  }
}
// altare di pietra: gradino, corpo con il pannello scolpito davanti, lastra in cima che sporge, due colonnine
function altare(G) {
  sasso(G, 1.9, .14, 1.15, M(0, .07, 0), .015, 11, 'pietraScura');                 // gradino
  sasso(G, 1.42, .78, .74, M(0, .14 + .39, 0), .012, 12);                           // corpo
  sasso(G, 1.62, .13, .92, M(0, .92 + .065, 0), .014, 13);                         // lastra
  sasso(G, 1.5, .06, .82, M(0, .92 - .03, 0), .01, 14, 'pietraScura');             // cornice sotto la lastra
  sasso(G, 1.06, .48, .04, M(0, .53, .37), .006, 15, 'pietraScura');               // pannello scolpito
  sasso(G, .9, .06, .03, M(0, .53, .395), .004, 16);                               // fascia in rilievo
  for (const y of [.36, .7]) sasso(G, .96, .035, .03, M(0, y, .395), .004, 17 + y * 10);
  for (const x of [-.63, .63]) {                                                   // colonnine agli angoli davanti
    pietra(G, new T.CylinderGeometry(.075, .085, .74, 8), M(x, .14 + .37, .33), .006, 20 + x);
    sasso(G, .2, .06, .2, M(x, .17, .33), .006, 22 + x);
    sasso(G, .2, .06, .2, M(x, .86, .33), .006, 24 + x);
  }
}

// nome del file → funzione che lo costruisce
export const STRUTTURE = {
  Macerie: G => mucchio(G, .7, .55, 3, 1),
  Altare_Pietra: G => altare(G),
};
