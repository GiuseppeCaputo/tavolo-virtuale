// Stili dei muri e delle porte: elenco per i menu (2D) e costruzione dei pezzi in 3D.
// Ogni muro ha il campo st (stile). Senza st è «pietra», come prima.
// Texture in /modelli/tex/muri/ (strumenti/modelli3d/muri.py, base CC0 di Quaternius Medieval Village).

import { mats } from './modelli3d.js';

export const STILI_MURO = [
  ['pietra', 'Pietra (dungeon)'], ['pietre', 'Pietre irregolari'], ['mattoni', 'Mattoni'], ['mattoni_rossi', 'Mattoni rossi'],
  ['intonaco', 'Intonaco'], ['rovinato', 'Intonaco scrostato'], ['graticcio', 'Graticcio (travi e intonaco)'],
  ['assi', 'Assi di legno'], ['assi_vecchie', 'Assi vecchie'], ['roccia', 'Roccia (grotta)'], ['palizzata', 'Palizzata'],
  ['grata', 'Inferriata'], ['muretto', 'Muretto (si scavalca)'], ['staccionata', 'Staccionata (si scavalca)'],
];
export const STILI_PORTA = [['legno', 'Legno'], ['rinforzata', 'Rinforzata con il ferro'], ['ferro', 'Ferro'], ['cancello', 'Cancello'], ['malandata', 'Malandata']];
export const NOMI_STILE = Object.fromEntries(STILI_MURO.concat(STILI_PORTA));
const OK_MURO = new Set(STILI_MURO.map(s => s[0])), OK_PORTA = new Set(STILI_PORTA.map(s => s[0]));
// muretto e staccionata non fermano le pedine; inferriata e palizzata sì
export const BASSI = new Set(['muretto', 'staccionata']);
// stili fatti di pezzi (non una parete piena): una finestra o un architrave in questi stili usa la pietra
const FORME = new Set(['palizzata', 'grata', 'muretto', 'staccionata', 'roccia', 'graticcio']);
export const stileMuro = w => (w && OK_MURO.has(w.st) ? w.st : 'pietra');
export const stilePorta = w => (w && OK_PORTA.has(w.st) ? w.st : 'legno');
// blocca il passaggio delle pedine?
export const wallBlocks = w => (w.t === 'wall' && !BASSI.has(w.st)) || w.t === 'window' || w.t === 'secret' || (w.t === 'door' && !w.open);
// colore della linea in 2D (solo il Master la vede)
export const COLORE_STILE = {
  pietra: '#e8c170', pietre: '#d9b77e', mattoni: '#d7b98b', mattoni_rossi: '#e08a58', intonaco: '#efe2c0', rovinato: '#cdbd98',
  graticcio: '#c99b62', assi: '#c4874a', assi_vecchie: '#8f6a45', roccia: '#a3998c', palizzata: '#a8743f', grata: '#9aa3ad',
  muretto: '#d9b77e', staccionata: '#c4874a',
};

/* ---------- 3D ---------- */
const TILE = { mattoni: 2, mattoni_rossi: 2, pietre: 2.2, intonaco: 3, rovinato: 3, assi: 1.6, assi_vecchie: 1.6, roccia: 3.2 };
const NORMALI = new Set(['porta', 'mattoni', 'pietre', 'intonaco', 'rovinato', 'assi', 'assi_vecchie', 'roccia']);
let cache = null;
// materiali condivisi (le ripetizioni della texture stanno nelle coordinate UV dei pezzi, non nel materiale)
function M(T, v3) {
  if (cache && cache.T === T) return cache;
  const L = new T.TextureLoader(), m = { T };
  const tx = (f, srgb) => { const t = L.load('/modelli/tex/muri/' + f + '.webp'); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
  m.lazy = {};
  m.tex = st => m.lazy[st] || (m.lazy[st] = new T.MeshStandardMaterial({
    map: tx(st, true), normalMap: NORMALI.has(st) ? tx(st + '_n') : null, roughness: .92,
    normalScale: new T.Vector2(st === 'roccia' ? 2 : 1, st === 'roccia' ? 2 : 1), flatShading: st === 'roccia',
  }));
  const sm = v3.stoneSet.map.clone(), sn = v3.stoneSet.normal.clone();
  [sm, sn].forEach(t => { t.repeat.set(1, 1); t.needsUpdate = true; });
  m.pietra = new T.MeshStandardMaterial({ map: sm, normalMap: sn, normalScale: new T.Vector2(1.2, 1.2), roughness: .95 });
  m.portaScura = () => m._ps || (m._ps = Object.assign(m.tex('porta').clone(), { color: new T.Color(0x86684e) }));   // traverse della porta
  m.portaVecchia = () => m._pv || (m._pv = Object.assign(m.tex('porta').clone(), { color: new T.Color(0xa49c92) }));   // porta malandata: legno ingrigito
  m.legnoScuro = () => m._ls || (m._ls = Object.assign(m.tex('assi').clone(), { color: new T.Color(0x6e4c32) }));
  m.ferro = new T.MeshStandardMaterial({ color: 0x4a4e55, metalness: .3, roughness: .55 });          // poco metallico: senza riflessi da specchiare il metallo pieno viene nero
  m.ferroChiaro = new T.MeshStandardMaterial({ color: 0x7d828a, metalness: .3, roughness: .5 });
  m.tronco = () => m._tr || (m._tr = Object.assign(m.tex('assi_vecchie').clone(), { color: new T.Color(0xb08a66) }));
  cache = m; return m;
}
const matOf = (m, st) => (st === 'pietra' ? m.pietra : m.tex(st));

// parallelepipedo con le UV in metri / TILE (così la texture ha la stessa grandezza su tutti i pezzi)
function boxUV(T, sx, sy, sz, tile, segs) {
  const g = segs ? new T.BoxGeometry(sx, sy, sz, segs[0], segs[1], segs[2]) : new T.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv, per = uv.count / 6;
  // facce: +x, -x (u lungo z), +y, -y (u lungo x, v lungo z), +z, -z (u lungo x, v lungo y)
  const sc = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  if (segs) {        // con le suddivisioni le facce hanno numeri di vertici diversi: uso i gruppi
    g.groups.forEach((gr, f) => {
      const idx = g.index.array.slice(gr.start, gr.start + gr.count), done = new Set();
      idx.forEach(i => { if (done.has(i)) return; done.add(i); uv.setXY(i, uv.getX(i) * sc[f][0] / tile, uv.getY(i) * sc[f][1] / tile); });
    });
  } else for (let f = 0; f < 6; f++) for (let i = f * per; i < (f + 1) * per; i++) uv.setXY(i, uv.getX(i) * sc[f][0] / tile, uv.getY(i) * sc[f][1] / tile);
  return g;
}
// rumore semplice in 3D (per la roccia): uguale per le stesse coordinate del mondo, così i muri vicini combaciano
function hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const f = t => t * t * (3 - 2 * t), u = f(xf), v = f(yf), w = f(zf);
  let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++)
    r += hash(xi + a, yi + b, zi + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return r;
}
const fbm = (x, y, z) => vnoise(x, y, z) * .6 + vnoise(x * 2.3, y * 2.3, z * 2.3) * .3 + vnoise(x * 5.1, y * 5.1, z * 5.1) * .1;

// blocco di roccia irregolare: i vertici si spostano secondo il rumore delle coordinate del mondo (muri vicini combaciano)
function rockBlock(T, sx, sy, sz, place) {
  const geo = boxUV(T, sx, sy, sz, TILE.roccia, [Math.max(3, Math.ceil(sx / .3)), 9, Math.max(2, Math.ceil(sz / .3))]);
  const p = geo.attributes.position, ca = Math.cos(place.a || 0), sa = Math.sin(place.a || 0);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const wx = place.x + x * ca + z * sa, wz = place.z - x * sa + z * ca, f = 2.1;
    const n = fbm(wx * f, (y + 9) * f, wz * f) - .45, n2 = vnoise(wx * 4.7, y * 4.7, wz * 4.7) - .5;
    const k = 1 + (n * .55 + n2 * .18) / Math.max(sz / 2, .2);           // spinge in fuori/dentro dal centro
    p.setX(i, x * (Math.abs(Math.abs(x) - sx / 2) < 1e-4 ? 1 + n * .25 : 1)); p.setZ(i, z * k);
    if (y > 0) p.setY(i, y + (fbm(wx * 1.4, 7, wz * 1.4) - .45) * .5 + n2 * .12);
  }
  geo.computeVertexNormals();
  return geo;
}
// Una parete lunga len (lungo x, centrata), alta H, spessa Tk. place = { x, z, a }: dove sta nel mondo (per la roccia).
// Restituisce un Group; il tipo di stile decide la forma.
export function wallPiece(T, v3, st, len, H, Tk, place) {
  const m = M(T, v3), G = new T.Group();
  const add = (geo, mat, x, y, z, ry = 0, rz = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(0, ry, rz); G.add(o); return o; };
  if (st === 'muretto') {
    add(boxUV(T, len, .85, Tk * 2, TILE.pietre), m.tex('pietre'), 0, .425, 0);
    add(boxUV(T, len + .02, .1, Tk * 2.3, 1.5), m.pietra, 0, .9, 0);
  } else if (st === 'staccionata') {
    const n = Math.max(1, Math.ceil(len / 1.5));
    for (let i = 0; i <= n; i++) add(boxUV(T, .1, 1.1, .1, 1.6), m.legnoScuro(), -len / 2 + len * i / n, .55, 0);
    for (const y of [.42, .88]) add(boxUV(T, len, .09, .05, 1.6), m.tex('assi'), 0, y, .06);
  } else if (st === 'palizzata') {
    const n = Math.max(2, Math.round(len / .27)), w = len / n;
    for (let i = 0; i < n; i++) {
      const h = H * .92 + (hash(place.x + i, place.z, 3) - .5) * .35, r = w / 2 * .95;
      const lg = new T.CylinderGeometry(r, r * 1.05, h, 7);
      add(lg, m.tronco(), -len / 2 + w * (i + .5), h / 2, 0, hash(i, 1, 2) * 3);
      add(new T.ConeGeometry(r, .32, 7), m.tronco(), -len / 2 + w * (i + .5), h + .16, 0);
    }
    for (const y of [.5, H * .7]) add(boxUV(T, len, .1, .08, 1.6), m.legnoScuro(), 0, y, -w * .45);
  } else if (st === 'grata') {
    add(boxUV(T, len, .08, .08, 1), m.ferro, 0, .04, 0); add(boxUV(T, len, .08, .08, 1), m.ferro, 0, H - .04, 0);
    add(boxUV(T, len, .05, .05, 1), m.ferro, 0, H * .55, 0);
    const n = Math.max(2, Math.round(len / .16));
    for (let i = 1; i < n; i++) add(new T.CylinderGeometry(.018, .018, H, 6), m.ferro, -len / 2 + len * i / n, H / 2, 0);
  } else if (st === 'roccia') {
    add(rockBlock(T, len + Tk * 2.2, H + .4, Tk * 2.2, place), m.tex('roccia'), 0, (H + .4) / 2 - .1, 0);
  } else if (st === 'graticcio') {
    add(boxUV(T, len, H, Tk, TILE.intonaco), m.tex('intonaco'), 0, H / 2, 0);
    const B = m.legnoScuro(), d = Tk + .05, bw = .16;
    add(boxUV(T, len, bw, d, 1.6), B, 0, bw / 2, 0); add(boxUV(T, len, bw, d, 1.6), B, 0, H - bw / 2, 0);
    add(boxUV(T, len, bw * .8, d, 1.6), B, 0, H * .52, 0);
    const n = Math.max(1, Math.round(len / 1.5)), bay = len / n;
    for (let i = 0; i <= n; i++) add(boxUV(T, bw, H, d, 1.6), B, -len / 2 + bay * i, H / 2, 0);
    for (let i = 0; i < n; i++) {        // controventi in diagonale nella parte bassa, alternati
      const h = H * .52 - bw, L = Math.hypot(bay - bw, h), ang = Math.atan2(h, bay - bw) * (i % 2 ? -1 : 1);
      add(boxUV(T, L, bw * .75, d - .01, 1.6), B, -len / 2 + bay * (i + .5), bw + h / 2, 0, 0, ang);
    }
  } else {
    add(boxUV(T, len, H, Tk, st === 'pietra' ? 3 : TILE[st] || 2), matOf(m, st), 0, H / 2, 0);
  }
  return G;
}
// parete di una finestra o architrave di una porta: solo stili «pieni» (gli altri usano la pietra)
export function wallBlock(T, v3, st, len, h, Tk, y) {
  const m = M(T, v3), s = FORME.has(st) ? (st === 'graticcio' ? 'intonaco' : 'pietra') : st;
  const o = new T.Mesh(boxUV(T, len, h, Tk, s === 'pietra' ? 3 : TILE[s] || 2), matOf(m, s)); o.position.y = y; return o;
}
// pilastro su una giuntura: forma secondo lo stile
export function pillar(T, v3, st, H, Tk) {
  const m = M(T, v3);
  if (st === 'roccia') return null;          // la roccia non ha pilastri: ogni parete sporge già oltre la giuntura
  if (st === 'staccionata') { const o = new T.Mesh(boxUV(T, .13, 1.15, .13, 1.6), m.legnoScuro()); o.position.y = .575; return o; }
  if (st === 'muretto') { const o = new T.Mesh(boxUV(T, Tk * 2.4, 1, Tk * 2.4, 1.5), m.pietra); o.position.y = .5; return o; }
  if (st === 'grata') { const o = new T.Mesh(boxUV(T, .1, H, .1, 1), m.ferro); o.position.y = H / 2; return o; }
  if (st === 'palizzata') { const o = new T.Mesh(new T.CylinderGeometry(.17, .18, H * 1.02, 8), m.tronco()); o.position.y = H * .51; return o; }
  const s = st === 'graticcio' ? 'graticcio' : st, mat = s === 'graticcio' ? m.legnoScuro() : matOf(m, s);
  const o = new T.Mesh(boxUV(T, Tk * 1.3, H + .04, Tk * 1.3, s === 'pietra' ? 3 : TILE[s] || 1.6), mat); o.position.y = (H + .04) / 2; return o;
}
// quale pilastro vince su una giuntura con stili diversi
const PESO = { roccia: 9, palizzata: 4, grata: 3, muretto: 2, staccionata: 1 };
export const pesoStile = st => PESO[st] || 6;

// Anta della porta (larga w, alta h), centrata in basso a y = 0. Group: si sposta tutto insieme quando scorre.
export function doorPanel(T, v3, st, w, h) {
  const m = M(T, v3), G = new T.Group();
  const add = (geo, mat, x, y, z, rz = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.z = rz; G.add(o); return o; };
  const assiV = (s, ww, hh, d, tile = 1.6, mat) => { const g = boxUV(T, hh, ww, d, tile); g.rotateZ(Math.PI / 2); return new T.Mesh(g, mat || m.tex(s)); };   // venatura verticale
  if (st === 'ferro') {
    add(boxUV(T, w, h, .07, 1), m.ferroChiaro, 0, h / 2, 0);
    for (const y of [.25, h / 2, h - .25]) for (const z of [-.04, .04]) add(boxUV(T, w * .96, .07, .02, 1), m.ferro, 0, y, z);
    for (let i = 0; i < 7; i++) for (const z of [-.05, .05]) for (const y of [.25, h - .25]) add(new T.SphereGeometry(.022, 6, 4), m.ferro, -w * .43 + w * .86 * i / 6, y, z);
  } else if (st === 'cancello') {
    for (const y of [.08, h * .5, h - .06]) add(boxUV(T, w, .06, .05, 1), m.ferro, 0, y, 0);
    const n = Math.max(3, Math.round(w / .14));
    for (let i = 0; i <= n; i++) add(new T.CylinderGeometry(.017, .017, h + .1, 6), m.ferro, -w / 2 + w * i / n, h / 2 + .05, 0);
    for (let i = 0; i <= n; i++) add(new T.ConeGeometry(.035, .1, 6), m.ferro, -w / 2 + w * i / n, h + .14, 0);
  } else if (st === 'malandata') {
    // assi vecchie storte, con un'asse in meno in alto e una spaccata
    const n = Math.max(3, Math.round(w / .2)), aw = w / n;
    for (let i = 0; i < n; i++) {
      const hh = i === n - 2 ? h * .62 : h * (.94 + hash(i, 5, 1) * .06);
      const o = assiV('porta', aw - .015, hh, .06, 1, m.portaVecchia()); o.position.set(-w / 2 + aw * (i + .5), hh / 2, 0); o.rotation.z += (hash(i, 2, 7) - .5) * .05; G.add(o);
    }
    for (const y of [.35, h * .7]) add(boxUV(T, w * .98, .12, .05, 1), m.portaVecchia(), 0, y, .055, (hash(y, 1, 1) - .5) * .12);
  } else if (st !== 'rinforzata') {
    // Legno: la porta delle prime versioni (scelta di Giuseppe), con le due bande di ferro, le borchie e la maniglia ad anello
    // disegnate nella texture (makeDoorMat in modelli3d.js)
    add(new T.BoxGeometry(w, h, .08), mats().door, 0, h / 2, 0);
  } else {
    // rinforzata: legno realistico (porta.webp, strumenti/modelli3d/porta.py): assi da circa 25 cm, traverse più scure
    const o = assiV('porta', w, h, .07, 1); o.position.set(0, h / 2, 0); G.add(o);
    for (const z of [-.045, .045]) for (const y of [.3, h - .3]) add(boxUV(T, w * .94, .12, .025, 1), st === 'rinforzata' ? m.ferro : m.portaScura(), 0, y, z);
    if (st === 'rinforzata') {
      add(boxUV(T, .07, h * .9, .02, 1), m.ferro, -w * .25, h / 2, .045); add(boxUV(T, .07, h * .9, .02, 1), m.ferro, w * .25, h / 2, .045);
      for (let i = 0; i < 5; i++) for (const y of [.3, h - .3]) add(new T.SphereGeometry(.024, 6, 4), m.ferroChiaro, -w * .4 + w * .8 * i / 4, y, .06);
    }
  }
  return G;
}
