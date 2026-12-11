// Strutture fatte da noi (macerie, torri, altari, carrelli, escrescenze): forme costruite con three.js e scritte in glTF
// da creati.mjs. Materiali (MATERIALI in fondo):
//   pietra, pietraScura, macchia   texture generata da organici.py (T_Pietra_*), proiettata dai tre assi in metri
//   wood, metal                    trim sheet di Quaternius Fantasy Props, come i banconi
//   carne, tendine                 le foto fatte con ChatGPT per i muri (texture_gpt.py), proiettate come la pietra
//   colori pieni                   cera, fiamma (luminosa), osso, sclera, iride, pupilla, pus, buio
// Si possono inserire anche modelli di Fantasy Props (teschio, candele…): G.inc = [[file, matrice], …].
// Tutto è deterministico (numeri casuali con un seme): rigenerando, i modelli escono uguali.
import * as T from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// zone del trim del legno e del metallo (come in creati.mjs): u0, v0, u1, v1 (v dall'alto, come in glTF)
const R = { plank: [0, .085, 1, .175], end: [.012, .748, .118, .84], beam: [.515, .556, .955, .61], iron: [0, .015, 1, .1], lamiera: [.05, .62, .5, .7] };
const TILE = { pietra: 1.3, carne: 1, tendine: .8 };

export function rng(seed) {    // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hash = (x, y, z, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };

// per ogni materiale: posizioni, normali, UV di triangoli sciolti. liscio = normali morbide (carne), altrimenti piatte (low-poly)
function put(G, mat, geo, uvf, liscio) {
  let g = geo;
  if (liscio) { g = g.clone(); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4); g.computeVertexNormals(); g = g.toNonIndexed(); } else { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); }
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const o = G[mat] || (G[mat] = { p: [], n: [], t: [] });
  for (let i = 0; i < p.count; i += 3) {
    const a = new T.Vector3().fromBufferAttribute(p, i), b = new T.Vector3().fromBufferAttribute(p, i + 1), c = new T.Vector3().fromBufferAttribute(p, i + 2);
    const fn = new T.Vector3().subVectors(c, b).cross(new T.Vector3().subVectors(a, b)).normalize();
    for (let k = 0; k < 3; k++) {
      o.p.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); o.n.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
      o.t.push(...uvf(p, i + k, fn, uv));
    }
  }
}
// UV dal piano più vicino alla faccia (in metri / tile)
const tri = tl => (p, i, fn) => {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
  if (ay >= ax && ay >= az) return [x / tl, z / tl];
  if (ax >= az) return [z / tl, y / tl];
  return [x / tl, y / tl];
};
const triplanar = tri(TILE.pietra);
const spigoli = (geo, chip, seed) => {           // sposta a caso i vertici (stesso punto, stesso spostamento: le facce restano unite)
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = [x, y, z].map(v => Math.round(v * 1000));
    p.setXYZ(i, x + (hash(...k, seed) - .5) * chip * 2, y + (hash(k[1], k[2], k[0], seed + 1) - .5) * chip * 2, z + (hash(k[2], k[0], k[1], seed + 2) - .5) * chip * 2);
  }
  return geo;
};
// blocco di pietra squadrato e sbeccato (si spostano solo gli angoli: spigoli netti)
export function sasso(G, sx, sy, sz, m, chip = .04, seed = 1, mat = 'pietra') {
  const g = spigoli(new T.BoxGeometry(sx, sy, sz), chip, seed); g.applyMatrix4(m); put(G, mat, g, triplanar);
}
// forma qualsiasi di pietra (cilindri, cupole…)
export function pietra(G, geo, m, chip = 0, seed = 1, mat = 'pietra') {
  if (chip) spigoli(geo, chip, seed);
  geo.applyMatrix4(m); put(G, mat, geo, triplanar);
}
// colore pieno (cera, osso…) o tessuto molle (carne, tendine: morbido)
export function forma(G, geo, m, mat, liscio = true) {
  geo.applyMatrix4(m); put(G, mat, geo, tri(TILE[mat] || 1), liscio);
}
// trave o asse di legno lungo x (venatura lungo x); le testate con gli anelli del legno. reg = zona del trim
export function legno(G, sx, sy, sz, m, reg = 'beam', seed = 0) {
  const g = new T.BoxGeometry(sx, sy, sz), uv = g.attributes.uv, [u0, v0, u1, v1] = R[reg], [e0, f0, e1, f1] = R.end;
  const per = uv.count / 6, off = hash(seed, 1, 2) * .5;
  for (let f = 0; f < 6; f++) for (let i = f * per; i < (f + 1) * per; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (f < 2) uv.setXY(i, e0 + u * (e1 - e0), f1 - v * (f1 - f0));                    // testate
    else { const across = f < 4 ? sz : sy, span = Math.min(.5, (v1 - v0) * sx / Math.max(across, .02)); uv.setXY(i, u0 + (off + u * span) * (u1 - u0), v1 - v * (v1 - v0)); }
  }
  g.applyMatrix4(m); put(G, 'wood', g, (p, i, fn, a) => [a.getX(i), a.getY(i)]);
}
// ferro: forme qualsiasi con la zona «lamiera» (o «iron» per le fasce)
export function ferro(G, geo, m, reg = 'lamiera') {
  const [u0, v0, u1, v1] = R[reg], uv = geo.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (uv.getX(i) % 1) * (u1 - u0), v0 + (uv.getY(i) % 1) * (v1 - v0));
  geo.applyMatrix4(m); put(G, 'metal', geo, (p, i, fn, a) => (a ? [a.getX(i), a.getY(i)] : [u0, v0]));
}
// matrice da posizione e rotazione (radianti, ordine YXZ)
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1));
const MS = (x, y, z, rx, ry, rz, sx, sy, sz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));
// trave tra due punti (per tiranti, pali inclinati, raggi)
function traveTra(G, a, b, s1, s2, reg = 'beam', seed = 0) {
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = new T.Vector3().subVectors(B, A), L = d.length();
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(1, 0, 0), d.clone().normalize());
  legno(G, L, s1, s2, new T.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), q, new T.Vector3(1, 1, 1)), reg, seed);
}
// gonfia una forma con il rumore (tessuti molli)
function bozzi(geo, amp, freq, seed) {
  const p = geo.attributes.position, v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    const k = (hash(Math.round(v.x * freq), Math.round(v.y * freq), Math.round(v.z * freq), seed) - .5) * .4 + Math.sin(v.x * freq * 1.7 + seed) * Math.sin(v.y * freq * 1.3) * Math.sin(v.z * freq * 1.9 + seed) * .6;
    v.addScaledVector(n, k * amp); p.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
// ruota di legno con cerchione di ferro: raggio r, larghezza w, nel piano xy (asse z)
function ruota(G, r, w, m, seed = 0) {
  const n = 10;
  for (let i = 0; i < n; i++) {                                   // cerchio di legno a segmenti
    const a = i / n * Math.PI * 2, L = 2 * r * Math.sin(Math.PI / n) * 1.05;
    legno(G, L, .07, w, m.clone().multiply(M(Math.cos(a + Math.PI / n) * (r - .04), Math.sin(a + Math.PI / n) * (r - .04), 0, 0, 0, a + Math.PI / n + Math.PI / 2)), 'beam', seed + i);
  }
  const fer = new T.TorusGeometry(r, .018, 4, 20); ferro(G, fer, m.clone().multiply(M(0, 0, w / 2 - .01)), 'iron');
  const fer2 = new T.TorusGeometry(r, .018, 4, 20); ferro(G, fer2, m.clone().multiply(M(0, 0, -w / 2 + .01)), 'iron');
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; legno(G, r - .06, .045, .045, m.clone().multiply(M(Math.cos(a) * (r - .06) / 2, Math.sin(a) * (r - .06) / 2, 0, 0, 0, a)), 'beam', seed + 20 + i); }
  const mozzo = new T.CylinderGeometry(r * .18, r * .18, w * 1.6, 8); mozzo.rotateX(Math.PI / 2); ferro(G, mozzo, m.clone(), 'lamiera');
}

/* ================= macerie ================= */

// mucchio: nucleo basso di pietrisco, blocchi squadrati sparsi e inclinati, sassi ai bordi, travi spezzate.
function mucchio(G, Rg, H, seed, travi, assi = 0) {
  const r = rng(seed);
  const core = new T.IcosahedronGeometry(1, 1); core.scale(Rg * .82, H * .62, Rg * .82);
  pietra(G, core, M(0, 0, 0), .07, seed, 'pietraScura');
  const hh = d => H * Math.max(0, 1 - (d / Rg) ** 2);
  const n = Math.round(10 + Rg * Rg * 14);
  for (let i = 0; i < n; i++) {
    const d = Math.sqrt(r()) * Rg, an = r() * Math.PI * 2, x = Math.cos(an) * d, z = Math.sin(an) * d;
    const s = .18 + r() * .28, sx = s * (1 + r() * .6), sy = s * (.5 + r() * .4), sz = s * (.7 + r() * .5);
    sasso(G, sx, sy, sz, M(x, hh(d) * (.55 + r() * .4) - sy * .15, z, (r() - .5) * .9, r() * 6.3, (r() - .5) * .9), .035, seed * 100 + i, r() < .25 ? 'pietraScura' : 'pietra');
  }
  for (let i = 0; i < n * .8; i++) {
    const d = Rg * (.6 + r() * .55), an = r() * Math.PI * 2, s = .06 + r() * .1;
    sasso(G, s * 1.3, s * .8, s, M(Math.cos(an) * d, s * .3, Math.sin(an) * d, r(), r() * 6, r()), .02, seed * 300 + i, r() < .5 ? 'pietra' : 'pietraScura');
  }
  for (let i = 0; i < travi; i++) {
    const an = r() * Math.PI * 2, L = 1 + r() * 1.1, d = Rg * (.2 + r() * .3);
    legno(G, L, .16, .2, M(Math.cos(an) * d, H * .6 + .05, Math.sin(an) * d, 0, an + Math.PI / 2 + (r() - .5), (r() > .5 ? 1 : -1) * (.25 + r() * .35)), 'beam', seed + i);
  }
  for (let i = 0; i < assi; i++) {               // assi spezzate (soffitto crollato)
    const an = r() * Math.PI * 2, d = Rg * (.3 + r() * .7);
    legno(G, .6 + r() * .7, .04, .22, M(Math.cos(an) * d, hh(d) * .8 + .03, Math.sin(an) * d, (r() - .5) * .6, r() * 6.3, (r() - .5) * .8), 'plank', seed + 50 + i);
  }
}
// colonna crollata: base con il moncone spezzato, rocchi rotolati in fila, il capitello a terra
function colonnaCrollata(G) {
  const r = rng(41), R0 = .3;
  sasso(G, .9, .2, .9, M(0, .1, -1.1), .015, 1);
  pietra(G, new T.CylinderGeometry(R0, R0 * 1.05, .9, 12, 3), M(0, .2 + .45, -1.1), .03, 2);
  for (let k = 0; k < 4; k++) sasso(G, .2 + r() * .12, .12, .2, M((r() - .5) * .3, 1.12 + r() * .05, -1.1 + (r() - .5) * .3, r(), r() * 6, r()), .03, 10 + k);   // cima spezzata
  [[.05, -.2, .75, .3], [.15, .55, .7, .9], [-.05, 1.25, .6, 1.4]].forEach(([x, z, L, ry], i) => {
    pietra(G, new T.CylinderGeometry(R0 * .98, R0, L, 12, 2), M(x, R0 * .95, z, 0, ry, Math.PI / 2), .025, 20 + i);
  });
  sasso(G, .8, .25, .8, M(.35, .14, 1.85, .25, .4, .05), .02, 30);                       // capitello
  sasso(G, .6, .12, .6, M(.35, .3, 1.85, .25, .4, .05), .02, 31, 'pietraScura');
  for (let i = 0; i < 14; i++) { const s = .06 + r() * .12; sasso(G, s * 1.4, s * .8, s, M((r() - .5) * 1.4, s * .3, (r() - .5) * 3.6, r(), r() * 6, r()), .02, 40 + i, r() < .5 ? 'pietra' : 'pietraScura'); }
}
// muro sbrecciato: filari di blocchi, la cima che scende a gradini verso la breccia, macerie ai piedi
function muroSbrecciato(G) {
  const r = rng(51), L = 2.9, TH = .55, CH = .3;
  const top = x => 2.5 - Math.max(0, 1.6 - Math.abs(x - .45) * 2.2) - (x < -1 ? .3 : 0);     // profilo della cima: breccia a destra del centro
  for (let row = 0; row * CH < 2.5; row++) {
    const y = row * CH + CH / 2; let x = -L / 2 + (row % 2 ? -.2 : 0);
    while (x < L / 2) {
      const w = .45 + r() * .3, cx = Math.min(x + w, L / 2) / 2 + Math.max(x, -L / 2) / 2, ww = Math.min(x + w, L / 2) - Math.max(x, -L / 2);
      if (ww > .08 && y + CH / 2 < top(cx) + (row % 3 === 0 ? .12 : 0)) for (const z of [-TH / 4, TH / 4]) sasso(G, ww - .02, CH - .02, TH / 2 - .01, M(cx, y, z), .02, row * 100 + Math.round(x * 50) + (z > 0 ? 7 : 0), r() < .3 ? 'pietraScura' : 'pietra');
      x += w;
    }
  }
  for (const sg of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const x = .5 + (r() - .5) * 1.8, s = .14 + r() * .2;
      sasso(G, s * 1.4, s * .7, s, M(x, s * .3, sg * (TH / 2 + .15 + r() * .6), r() * .8, r() * 6, r() * .8), .03, 600 + i * 3 + sg, r() < .4 ? 'pietraScura' : 'pietra');
    }
  }
}

/* ================= torri ================= */

// anello di blocchi (muro di una torre) da y0 a y1; alto(a) = altezza della cima all'angolo a (rudere)
function anello(G, R, sp, y0, y1, seed, alto, finestre) {
  const n = Math.round(R * 2 * Math.PI / .55), CH = .36, r = rng(seed);
  for (let row = 0; y0 + row * CH < y1; row++) {
    const y = y0 + row * CH + CH / 2;
    for (let i = 0; i < n; i++) {
      const a = (i + (row % 2) * .5) / n * Math.PI * 2, top = alto ? alto(a) : y1;
      if (y + CH / 2 > top + r() * .3) continue;
      if (finestre && finestre(a, y)) continue;
      const w = 2 * R * Math.sin(Math.PI / n) + .03;
      sasso(G, w, CH - .012, sp, M(Math.cos(a) * R, y, Math.sin(a) * R, 0, -a + Math.PI / 2, 0), .01, seed + row * 97 + i, r() < .2 ? 'pietraScura' : 'pietra');
    }
  }
}
function torre(G) {
  const R = 1.9, H = 8.5;
  pietra(G, new T.CylinderGeometry(R + .25, R + .35, .5, 20), M(0, .25, 0), .02, 1, 'pietraScura');      // zoccolo
  anello(G, R, .55, .5, H, 3, null, (a, y) => (Math.abs(((a - Math.PI / 2) + Math.PI * 4) % (Math.PI * 2) - Math.PI) > Math.PI - .25 && y < 2.4)      // porta (verso +z)
    || ([[0, 3.6], [2.1, 5.4], [4.2, 3.6], [1, 7], [3.2, 7], [5.3, 5.4]].some(([fa, fy]) => Math.abs(((a - fa) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < .16 && Math.abs(y - fy) < .5)));
  // buio dentro (chi guarda dalla porta o dalle finestre non vede il cielo)
  forma(G, new T.CylinderGeometry(R - .3, R - .3, H - .6, 16, 1, true), M(0, H / 2, 0), 'buio', false);
  forma(G, new T.CircleGeometry(R - .3, 16), M(0, H - .9, 0, Math.PI / 2), 'buio', false);
  // porta di legno con le fasce
  for (let i = 0; i < 4; i++) legno(G, .05, 2.2, .26, M(-.39 + i * .26, 1.6, R - .05, 0, Math.PI / 2, 0), 'plank', i);
  // beccatelli e merli in cima
  pietra(G, new T.CylinderGeometry(R + .45, R + .1, .35, 20), M(0, H + .17, 0), .015, 7, 'pietraScura');
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    sasso(G, .25, .55, .35, M(Math.cos(a) * (R + .25), H - .25, Math.sin(a) * (R + .25), 0, -a + Math.PI / 2, 0), .01, 200 + i, 'pietraScura');
    if (i % 2 === 0) sasso(G, .62, .7, .42, M(Math.cos(a) * (R + .22), H + .35 + .35, Math.sin(a) * (R + .22), 0, -a + Math.PI / 2, 0), .02, 300 + i);
  }
  pietra(G, new T.CircleGeometry(R + .3, 20), M(0, H + .3, 0, -Math.PI / 2), 0, 9, 'pietraScura');       // terrazza
}
function rudereTorre(G) {
  const R = 1.9, r = rng(71);
  pietra(G, new T.CylinderGeometry(R + .25, R + .35, .4, 20), M(0, .2, 0), .03, 1, 'pietraScura');
  const alto = a => .8 + 4.8 * Math.max(0, Math.cos(a - .6)) ** 1.3 + Math.sin(a * 5) * .25;     // crollata da un lato: dall'altro restano pochi filari
  anello(G, R, .55, .4, 6, 5, alto, (a, y) => Math.abs(((a - 2.6) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < .18 && Math.abs(y - 3.4) < .5);
  for (let i = 0; i < 40; i++) {                    // macerie dentro e fuori, soprattutto dal lato crollato
    const a = Math.PI + .6 + (r() - .5) * 2.4, d = r() < .5 ? R * r() * .8 : R + .4 + r() * 1.4, s = .15 + r() * .25;
    sasso(G, s * 1.5, s * .7, s, M(Math.cos(a) * d, s * .3 + (d < R ? .1 : 0), Math.sin(a) * d, r() * .9, r() * 6, r() * .9), .03, 900 + i, r() < .4 ? 'pietraScura' : 'pietra');
  }
  const mc = new T.IcosahedronGeometry(1, 1); mc.scale(1.5, .45, 1.1); pietra(G, mc, M(Math.cos(Math.PI + .6) * (R + .9), 0, Math.sin(Math.PI + .6) * (R + .9)), .08, 3, 'pietraScura');
}
// torretta di guardia in legno: quattro pali, croci, piattaforma con parapetto, tettoia a due falde, scala a pioli
function torretta(G) {
  const S = 1.15, Hp = 4, Ht = 6.2;
  for (const [x, z] of [[-S, -S], [S, -S], [-S, S], [S, S]]) legno(G, Ht, .2, .2, M(x, Ht / 2, z, 0, 0, Math.PI / 2), 'beam', x * 3 + z);
  for (const [a, b] of [[[-S, -S], [S, -S]], [[S, -S], [S, S]], [[S, S], [-S, S]], [[-S, S], [-S, -S]]]) {
    traveTra(G, [a[0], .5, a[1]], [b[0], Hp - .3, b[1]], .1, .08, 'beam', a[0] + b[1]);
    traveTra(G, [b[0], .5, b[1]], [a[0], Hp - .3, a[1]], .1, .08, 'beam', a[1] + b[0] + 3);
    traveTra(G, [a[0], Hp - .1, a[1]], [b[0], Hp - .1, b[1]], .16, .16, 'beam', a[0] * 7 + b[1]);
    traveTra(G, [a[0], Hp + 1, a[1]], [b[0], Hp + 1, b[1]], .1, .1, 'beam', a[0] * 5 + b[1]);          // parapetto
    for (let k = 1; k < 4; k++) { const t = k / 4, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; legno(G, 1, .06, .06, M(x, Hp + .5, z, 0, 0, Math.PI / 2), 'beam', k + a[0]); }
  }
  for (let i = 0; i < 9; i++) legno(G, 2 * S + .4, .06, .27, M(0, Hp + .05, -S - .1 + i * .29), 'plank', i);      // pavimento
  for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) legno(G, 1.55, .05, .3, M(sx * .72, Ht + .45 - .0, -S - .25 + i * .3, sx * 0, 0, -sx * .62), 'plank', 30 + i + sx);   // tettoia
  legno(G, .14, .14, 2 * S + .7, M(0, Ht + .92, 0), 'beam', 9);
  for (const sx of [-1, 1]) traveTra(G, [sx * .3, 0, S + .9], [sx * .3, Hp + .1, S + .05], .07, .07, 'beam', sx + 40);   // scala
  for (let k = 0; k < 12; k++) { const t = (k + .5) / 12; legno(G, .62, .04, .04, M(0, t * (Hp + .1), S + .9 - .85 * t), 'beam', 60 + k); }
}

/* ================= altari ================= */

// altare di pietra: gradino, corpo con il pannello scolpito, lastra in cima che sporge, due colonnine
function altare(G) {
  sasso(G, 1.9, .14, 1.15, M(0, .07, 0), .015, 11, 'pietraScura');
  sasso(G, 1.42, .78, .74, M(0, .14 + .39, 0), .012, 12);
  sasso(G, 1.62, .13, .92, M(0, .92 + .065, 0), .014, 13);
  sasso(G, 1.5, .06, .82, M(0, .92 - .03, 0), .01, 14, 'pietraScura');
  sasso(G, 1.06, .48, .04, M(0, .53, .37), .006, 15, 'pietraScura');
  sasso(G, .9, .06, .03, M(0, .53, .395), .004, 16);
  for (const y of [.36, .7]) sasso(G, .96, .035, .03, M(0, y, .395), .004, 17 + y * 10);
  for (const x of [-.63, .63]) {
    pietra(G, new T.CylinderGeometry(.075, .085, .74, 8), M(x, .14 + .37, .33), .006, 20 + x);
    sasso(G, .2, .06, .2, M(x, .17, .33), .006, 22 + x);
    sasso(G, .2, .06, .2, M(x, .86, .33), .006, 24 + x);
  }
}
// candela di cera (con la cera colata) e la fiammella luminosa
function candela(G, x, y, z, h, r) {
  forma(G, new T.CylinderGeometry(r, r * 1.08, h, 8), M(x, y + h / 2, z), 'cera', false);
  forma(G, new T.CylinderGeometry(r * 1.6, r * 1.9, .02, 8), M(x, y + .01, z), 'cera', false);
  const f = new T.SphereGeometry(r * .55, 6, 5); f.scale(1, 2.2, 1); forma(G, f, M(x, y + h + r * 1.1, z), 'fiamma', false);
}
function altareCandele(G) {
  altare(G);
  const r = rng(81), top = 1.045;
  [[-.62, .25, .34], [-.48, -.25, .22], [.6, .28, .3], [.5, -.22, .42], [-.3, .3, .14], [.3, .32, .18], [.05, -.3, .26]].forEach(([x, z, h]) => candela(G, x, top, z, h, .032 + r() * .012));
  G.inc = [['Skull', MS(0, top, .05, 0, -.15, 0, 1, 1, 1)]];
}
// pietra sacrificale: lastra sopra un blocco, canali scolpiti macchiati che portano a un beccuccio e a una conca
function pietraSacrificale(G) {
  sasso(G, 1.2, .7, .7, M(0, .35, 0), .03, 1, 'pietraScura');
  sasso(G, 2.1, .28, 1.05, M(0, .84, 0), .02, 2);
  const yT = .98 + .003;
  for (const z of [-.3, -.1, .1, .3]) sasso(G, 1.7, .006, .035, M(0, yT, z), .002, 10 + z * 10, 'macchia');
  sasso(G, .035, .006, .64, M(-.85, yT, 0), .002, 20, 'macchia'); sasso(G, .035, .006, .64, M(.85, yT, 0), .002, 21, 'macchia');
  sasso(G, .5, .006, .05, M(1.1, yT, 0), .002, 22, 'macchia');
  sasso(G, .22, .08, .14, M(1.13, .9, 0), .01, 23);                                     // beccuccio
  const conca = new T.CylinderGeometry(.32, .26, .3, 12, 1, true); pietra(G, conca, M(1.35, .15, 0), .01, 24);
  forma(G, new T.CircleGeometry(.29, 12), M(1.35, .26, 0, -Math.PI / 2), 'macchia', false);
  for (let i = 0; i < 5; i++) sasso(G, .3, .006, .2, M(-.6 + i * .3 + (hash(i, 2, 3) - .5) * .2, yT, (hash(i, 5, 1) - .5) * .5, 0, hash(i, 1, 1) * 3, 0), .004, 30 + i, 'macchia');
}
// altare di carne: un ammasso molle con la cima un po' concava, tendini che scendono, una lastra d'osso sopra
function altareCarne(G) {
  const b = new T.SphereGeometry(1, 30, 20);
  const p = b.attributes.position;
  for (let i = 0; i < p.count; i++) {                 // un blocco arrotondato (sfera «quadrata»), più largo in basso
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const q = 1 / Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) ** .55;
    x *= q; y *= q; z *= q; p.setXYZ(i, x * .78 * (1 + (y < 0 ? -y * .2 : 0)), y * .5 + (y > .6 ? -(y - .6) * .25 : 0), z * .45 * (1 + (y < 0 ? -y * .2 : 0)));
  }
  bozzi(b, .07, 3.5, 3);
  forma(G, b, M(0, .5, 0), 'carne');
  const pz = new T.CircleGeometry(.42, 20); pz.scale(1, .55, 1); forma(G, pz, M(0, .95, 0, -Math.PI / 2), 'macchia', false);   // pozza scura in cima
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + .3, pts = [];
    for (let j = 0; j <= 6; j++) { const y = .97 - j * .16, sc = 1.02 + (1 - y) * .2; pts.push(new T.Vector3(Math.cos(a) * .7 * sc + Math.sin(j * 1.7 + i) * .03, Math.max(.03, y), Math.sin(a) * .41 * sc)); }
    forma(G, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 18, .03 + hash(i, 1, 2) * .02, 6), M(), 'tendine');
  }
}

/* ================= carrelli ================= */

// carrello da miniera: cassone di assi rastremato con gli angoli e il bordo di ferro, quattro ruote di ferro (scartamento 0.6 m)
function carrelloMiniera(G) {
  const L = 1.25, W = .8, Hc = .62, y0 = .32;
  for (let i = 0; i < 4; i++) legno(G, L - .08, .03, W / 4 - .01, M(0, y0, -W * .375 + i * W / 4), 'plank', i);          // fondo
  for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) legno(G, L + .06 * k, Hc / 3 - .01, .035, M(0, y0 + Hc / 6 + k * Hc / 3, sz * (W / 2 + .03 * k), sz * .15, 0, 0), 'plank', 10 + k + sz);
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) legno(G, .035, Hc / 3 - .01, W + .06 * k, M(sx * (L / 2 + .03 * k), y0 + Hc / 6 + k * Hc / 3, 0, 0, 0, -sx * .15), 'plank', 20 + k + sx);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ferro(G, new T.BoxGeometry(.05, Hc + .02, .05), M(sx * (L / 2 + .05), y0 + Hc / 2, sz * (W / 2 + .05), sz * .15, 0, -sx * .15), 'iron');
  for (const sz of [-1, 1]) ferro(G, new T.BoxGeometry(L + .26, .045, .05), M(0, y0 + Hc + .01, sz * (W / 2 + .1)), 'iron');
  for (const sx of [-1, 1]) ferro(G, new T.BoxGeometry(.05, .045, W + .26), M(sx * (L / 2 + .1), y0 + Hc + .01, 0), 'iron');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wh = new T.CylinderGeometry(.16, .16, .06, 14); wh.rotateX(Math.PI / 2); ferro(G, wh, M(sx * .38, .16, sz * .3), 'lamiera');
    const fl = new T.CylinderGeometry(.19, .19, .015, 14); fl.rotateX(Math.PI / 2); ferro(G, fl, M(sx * .38, .16, sz * .3 - sz * .035), 'iron');   // bordino che sta sul binario
  }
  for (const sx of [-1, 1]) { const ax = new T.CylinderGeometry(.03, .03, .7, 6); ax.rotateX(Math.PI / 2); ferro(G, ax, M(sx * .38, .16, 0), 'iron'); }
  ferro(G, new T.BoxGeometry(L - .1, .07, .12), M(0, .28, 0), 'iron');
}
// binari: due rotaie di ferro (scartamento 0.6 m) sulle traversine, lunghi una casella (1.5 m); curva: quarto di cerchio
function binari(G, curva) {
  const rot = curva ? 1.5 : 0;
  if (!curva) {
    for (let i = 0; i < 4; i++) legno(G, .9, .07, .16, M(0, .035, -.56 + i * .375, 0, 0, 0), 'beam', i);
    for (const x of [-.3, .3]) ferro(G, new T.BoxGeometry(.05, .07, 1.5), M(x, .105, 0), 'iron');
    return;
  }
  // curva di 90° con il centro nell'angolo (-0.75, -0.75): entra dal lato −x… esce dal lato −z (raggio medio 0.75)
  const cx = -.75, cz = -.75;
  for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * Math.PI / 2; legno(G, .9, .07, .16, M(cx + Math.cos(a) * rot / 2, .035, cz + Math.sin(a) * rot / 2, 0, -a, 0), 'beam', i); }
  for (const rr of [.45, 1.05]) { const g = new T.TorusGeometry(rr, .03, 4, 12, Math.PI / 2); g.rotateX(Math.PI / 2); ferro(G, g, M(cx, .105, cz), 'iron'); }
}
// carriola: cassone di assi rastremato, una ruota davanti, due stanghe e due piedi
function carriola(G) {
  for (const sz of [-1, 1]) legno(G, 1.65, .06, .06, M(-.15, .48, sz * .26, 0, 0, -.12), 'beam', sz);
  for (let i = 0; i < 4; i++) legno(G, .8, .025, .14, M(0, .58, -.21 + i * .14), 'plank', i);
  for (const sz of [-1, 1]) legno(G, .9, .25, .025, M(0, .7, sz * .33, sz * .3, 0, 0), 'plank', 10 + sz);
  legno(G, .025, .25, .62, M(.43, .7, 0, 0, 0, -.45), 'plank', 13); legno(G, .025, .25, .62, M(-.42, .7, 0, 0, 0, .25), 'plank', 14);
  ruota(G, .22, .07, M(.62, .22, 0), 3);
  for (const sz of [-1, 1]) legno(G, .38, .05, .05, M(-.38, .22, sz * .24, 0, 0, Math.PI / 2 - .1), 'beam', 20 + sz);
}
// carro rotto: pianale di assi con le sponde, inclinato su un lato dove manca la ruota (a terra, spezzata), assi sparse
function carroRotto(G) {
  const r = rng(91), m0 = M(0, .62, 0, 0, 0, .18);                   // tutto il carro inclinato verso −x
  const sub = (x, y, z, rx = 0, ry = 0, rz = 0) => m0.clone().multiply(M(x, y, z, rx, ry, rz));
  for (let i = 0; i < 6; i++) legno(G, 2.6, .05, .22, sub(0, 0, -.57 + i * .228), 'plank', i);
  for (const sz of [-1, 1]) { legno(G, 2.6, .3, .05, sub(0, .17, sz * .66), 'plank', 10 + sz); legno(G, 2.7, .1, .1, sub(0, -.08, sz * .45), 'beam', 12 + sz); }
  legno(G, .05, .3, 1.3, sub(1.28, .17, 0), 'plank', 15);
  legno(G, 1.6, .08, .08, sub(1.95, -.05, .15, 0, .25, 0), 'beam', 16); legno(G, 1.6, .08, .08, sub(1.95, -.05, -.15, 0, -.25, 0), 'beam', 17);   // timone
  ruota(G, .48, .08, sub(.75, -.15, .72), 1);                          // ruota ancora attaccata (lato alto)
  ruota(G, .48, .08, M(-.4, .04, 1.25, -Math.PI / 2, 0, 0), 2);         // ruota caduta a terra
  ruota(G, .48, .08, sub(.75, -.15, -.72), 4);
  for (let i = 0; i < 5; i++) legno(G, .4 + r() * .6, .04, .2, M(-1.4 + r() * .9, .03, (r() - .5) * 1.8, 0, r() * 6, 0), 'plank', 40 + i);
  ferro(G, new T.CylinderGeometry(.04, .04, 1.5, 6), M(-1.15, .16, 0, Math.PI / 2, 0, .1), 'iron');   // asse spezzato
}

/* ================= escrescenze ================= */

function escrescenze(G) {
  const r = rng(101);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = r() * .55, s = .18 + r() * .25, g = new T.SphereGeometry(s, 16, 12);
    g.scale(1, .55 + r() * .5, 1); bozzi(g, s * .18, 9, i);
    forma(G, g, M(Math.cos(a) * d, s * .25, Math.sin(a) * d), 'carne');
  }
  for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, d = r() * .5; forma(G, new T.SphereGeometry(.025 + r() * .025, 10, 8), M(Math.cos(a) * d, .25 + r() * .2, Math.sin(a) * d), 'pus'); }
}
// pustole sul muro: una chiazza di carne piatta con le vesciche gialle (si appende al muro)
function pustole(G) {
  const r = rng(111), pa = new T.SphereGeometry(1, 20, 14); pa.scale(.6, .55, .12); bozzi(pa, .03, 7, 2);
  forma(G, pa, M(0, 0, 0), 'carne');
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * .42, x = Math.cos(a) * d, y = Math.sin(a) * d * .9, s = .035 + r() * .05;
    forma(G, new T.SphereGeometry(s * 1.4, 10, 7), MS(x, y, .08, 0, 0, 0, 1, 1, .6), 'carne');
    forma(G, new T.SphereGeometry(s, 10, 7), M(x, y, .1 + s * .3), 'pus');
  }
}
// occhio nel muro: palpebre di carne attorno a un bulbo con l'iride, venuzze nel bianco
function occhio(G) {
  const pa = new T.SphereGeometry(1, 22, 16); pa.scale(.5, .42, .14); bozzi(pa, .025, 6, 5); forma(G, pa, M(0, 0, 0), 'carne');
  const lid = new T.TorusGeometry(.2, .07, 10, 24); lid.scale(1.25, .8, 1); forma(G, lid, M(0, 0, .12), 'carne');
  forma(G, new T.SphereGeometry(.19, 20, 16), M(0, 0, .1), 'sclera');
  forma(G, new T.CircleGeometry(.085, 20), M(0, 0, .29), 'iride', false);
  const pu = new T.CircleGeometry(.045, 16); pu.scale(.45, 1, 1); forma(G, pu, M(0, 0, .292), 'pupilla', false);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .4, pts = [];
    for (let j = 0; j < 4; j++) { const rr = .1 + j * .03, an = a + Math.sin(j * 2 + i) * .15; pts.push(new T.Vector3(Math.cos(an) * rr * .95, Math.sin(an) * rr * .95, .1 + Math.sqrt(Math.max(0, .036 - rr * rr)) + .004)); }
    forma(G, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 8, .004, 4), M(), 'macchia', false);
  }
}

// nome del file → funzione che lo costruisce
export const STRUTTURE = {
  Macerie: G => mucchio(G, .7, .55, 3, 1),
  Macerie_Grandi: G => mucchio(G, 1.35, 1, 7, 3, 4),
  Colonna_Crollata: colonnaCrollata,
  Crollo_Soffitto: G => mucchio(G, 1.15, .75, 13, 5, 9),
  Muro_Sbrecciato: muroSbrecciato,
  Torre_Pietra: torre,
  Rudere_Torre: rudereTorre,
  Torretta_Guardia: torretta,
  Altare_Pietra: altare,
  Altare_Candele: altareCandele,
  Pietra_Sacrificale: pietraSacrificale,
  Altare_Carne: altareCarne,
  Carrello_Miniera: carrelloMiniera,
  Binari: G => binari(G, false),
  Binari_Curva: G => binari(G, true),
  Carriola: carriola,
  Carro_Rotto: carroRotto,
  Escrescenze: escrescenze,
  Pustole: pustole,
  Occhio_Muro: occhio,
};
// materiali a colore pieno (r, g, b, ruvidità, luce propria)
export const COLORI = {
  cera: [.93, .88, .74, .7], fiamma: [1, .72, .3, 1, [1, .62, .22]], osso: [.86, .8, .68, .8], sclera: [.93, .86, .82, .25],
  iride: [.62, .5, .12, .3, [.12, .09, .01]], pupilla: [.02, .01, .01, .2], pus: [.62, .55, .26, .35], buio: [.01, .01, .01, 1],
};
