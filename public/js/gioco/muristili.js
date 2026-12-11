// Stili dei muri e delle porte: elenco per i menu (2D) e costruzione dei pezzi in 3D.
// Ogni muro ha il campo st (stile). Senza st è «pietra», come prima.
// Texture in /modelli/tex/muri/ (strumenti/modelli3d/muri.py, base CC0 di Quaternius Medieval Village).

import { mats } from './modelli3d.js';

export const STILI_MURO = [
  ['pietra', 'Pietra (dungeon)'], ['pietre', 'Pietre irregolari'], ['mattoni', 'Mattoni'], ['mattoni_rossi', 'Mattoni rossi'],
  ['intonaco', 'Intonaco'], ['rovinato', 'Intonaco scrostato'], ['graticcio', 'Graticcio (travi e intonaco)'],
  ['assi', 'Assi di legno'], ['assi_vecchie', 'Assi vecchie'], ['roccia', 'Roccia (grotta)'], ['palizzata', 'Palizzata'],
  ['grata', 'Inferriata'], ['muretto', 'Muretto (si scavalca)'], ['staccionata', 'Staccionata (si scavalca)'],
  ['carne', 'Carne (pulsa)'], ['membrana', 'Membrana venata (pulsa)'],
];
export const STILI_PORTA = [['legno', 'Legno'], ['rinforzata', 'Rinforzata con il ferro'], ['ferro', 'Ferro'], ['cancello', 'Cancello'], ['malandata', 'Malandata'], ['carne', 'Carne'], ['membrana', 'Membrana']];
export const NOMI_STILE = Object.fromEntries(STILI_MURO.concat(STILI_PORTA));
const OK_MURO = new Set(STILI_MURO.map(s => s[0])), OK_PORTA = new Set(STILI_PORTA.map(s => s[0]));
// muretto e staccionata non fermano le pedine; inferriata e palizzata sì
export const BASSI = new Set(['muretto', 'staccionata']);
// stili fatti di pezzi (non una parete piena): una finestra o un architrave in questi stili usa la pietra
const FORME = new Set(['palizzata', 'grata', 'muretto', 'staccionata', 'roccia', 'graticcio']);
export const ORGANICI = new Set(['carne', 'membrana']);        // pareti molli e bitorzolute (la carne pulsa)
export const stileMuro = w => (w && OK_MURO.has(w.st) ? w.st : 'pietra');
export const stilePorta = w => (w && OK_PORTA.has(w.st) ? w.st : 'legno');
// blocca il passaggio delle pedine?
export const wallBlocks = w => (w.t === 'wall' && !BASSI.has(w.st)) || w.t === 'window' || w.t === 'secret' || (w.t === 'door' && !w.open);
// colore della linea in 2D (solo il Master la vede)
export const COLORE_STILE = {
  pietra: '#e8c170', pietre: '#d9b77e', mattoni: '#d7b98b', mattoni_rossi: '#e08a58', intonaco: '#efe2c0', rovinato: '#cdbd98',
  graticcio: '#c99b62', assi: '#c4874a', assi_vecchie: '#8f6a45', roccia: '#a3998c', palizzata: '#a8743f', grata: '#9aa3ad',
  muretto: '#d9b77e', staccionata: '#c4874a', carne: '#c0363f', membrana: '#b0607a',
};

/* ---------- 3D ---------- */
const TILE = { mattoni: 2, mattoni_rossi: 2, pietre: 2.2, intonaco: 3, rovinato: 3, assi: 1.6, assi_vecchie: 1.6, roccia: 3.2, carne: 2.2, membrana: 2 };
const NORMALI = new Set(['porta', 'mattoni', 'pietre', 'intonaco', 'rovinato', 'assi', 'assi_vecchie', 'roccia', 'carne', 'membrana']);

// Pulsazione della carne: i vertici si gonfiano e si sgonfiano piano (spessore e un po' l'altezza, scalati dal centro
// della parete: niente crepe tra le facce), con un leggero bagliore rosso. Il tempo lo dà vista3d (tickPulse).
const PULSO = { value: 0 };
export const tickPulse = t => { PULSO.value = t; };
function pulsante(mat) {
  // qua e là la parete si gonfia come una pustola e si sgonfia: macchie tonde (campo morbido nello spazio, niente crepe)
  // che si gonfiano ognuna per conto suo, brevemente e ogni tanto. Solo movimento, nessuna luce
  mat.onBeforeCompile = sh => {
    sh.uniforms.uPulse = PULSO;
    sh.vertexShader = 'uniform float uPulse;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wpP = modelMatrix * vec4(position, 1.0);
      float u = (wpP.x + wpP.z * 1.37) * 2.3 + 1.3, v = wpP.y * 2.6 + .4;      // lungo il muro (in qualsiasi direzione) e in altezza
      float mask = smoothstep(.3, .85, abs(sin(u) * sin(v)));                 // macchie tonde, zero tra una e l'altra
      float fase = fract(sin(floor(u / 3.1416) * 12.9898 + floor(v / 3.1416) * 78.233) * 43758.5) * 6.2832;
      float gonfia = pow(max(0.0, sin(uPulse * .8 + fase * 3.0)), 10.0);   // ognuna per conto suo, breve e ogni tanto
      transformed.z += sign(position.z) * mask * gonfia * .09;`);
  };
  mat.customProgramCacheKey = () => 'pustola';
  return mat;
}
let cache = null;
// materiali condivisi (le ripetizioni della texture stanno nelle coordinate UV dei pezzi, non nel materiale)
function M(T, v3) {
  if (cache && cache.T === T) return cache;
  const L = new T.TextureLoader(), m = { T };
  const tx = (f, srgb) => { const t = L.load('/modelli/tex/muri/' + f + '.webp'); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
  m.lazy = {};
  // tessuti vivi: materiale «fisico» con uno strato lucido sopra (umido), ombre nei solchi dai colori dei vertici
  const UMIDO = { carne: [.55, .35, .35], membrana: [.5, .45, .3], tendine: [.5, .4, .3] };
  m.tex = st => m.lazy[st] || (m.lazy[st] = (mt => (st === 'carne' || st === 'membrana' ? pulsante(mt) : mt))(UMIDO[st]
    ? new T.MeshPhysicalMaterial({
      map: tx(st, true), normalMap: tx(st + '_n'), normalScale: new T.Vector2(1.3, 1.3), vertexColors: true,
      roughness: UMIDO[st][0], clearcoat: UMIDO[st][1], clearcoatRoughness: UMIDO[st][2],
      emissive: st === 'membrana' ? new T.Color(0x2a0610) : new T.Color(0),                       // la membrana sembra illuminata da dietro
    })
    : new T.MeshStandardMaterial({
      map: tx(st, true), normalMap: NORMALI.has(st) ? tx(st + '_n') : null, roughness: .92,
      normalScale: new T.Vector2(st === 'roccia' ? 2 : 1, st === 'roccia' ? 2 : 1), flatShading: st === 'roccia',
    })));
  m.carneScura = () => m._cn || (m._cn = pulsante(Object.assign(m.tex('carne').clone(), { color: new T.Color(0x8a4f55), vertexColors: false })));
  m.tendine = () => m._td || (m._td = Object.assign(m.tex('tendine').clone(), { color: new T.Color(0x9a7d76), vertexColors: false }));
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
// parete molle (carne, membrana): bitorzoli morbidi che seguono le coordinate del mondo (pareti vicine combaciano),
// sporge un po' oltre le estremità per coprire le giunture (come la roccia, niente pilastri)
// quanto si gonfia la parete in un punto (metri verso l'esterno)
function gonfio(st, wx, y, wz, k) {
  const soft = { carne: 1, membrana: .1 }[st] || .5;
  const n = fbm(wx * .9, (y + 5) * .9, wz * .9) - .45, n2 = vnoise(wx * 2.6, y * 2.6, wz * 2.6) - .5;
  return (Math.max(0, n) * .5 + n2 * .1) * soft * k;
}
// passo = larghezza dei quadretti (più fitti per le porte, che si deformano aprendosi). Sulle due facce la texture segue
// la posizione nel mondo lungo il muro: pareti e porte una dopo l'altra continuano senza stacchi
function organicBlock(T, st, sx, sy, sz, place, passo = .2) {
  const geo = boxUV(T, sx, sy, sz, TILE[st], [Math.max(4, Math.ceil(sx / passo)), Math.ceil(sy / .06), 3]);
  const p = geo.attributes.position, uv = geo.attributes.uv, nr = geo.attributes.normal, ca = Math.cos(place.a || 0), sa = Math.sin(place.a || 0), soft = st === 'carne' ? 1 : .5;
  const sg = ca < -1e-6 || (Math.abs(ca) <= 1e-6 && sa > 0) ? -1 : 1, s0 = (place.x * ca - place.z * sa) * sg;   // stesso verso per muri tracciati al contrario
  const cl = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(nr.getZ(i)) > .5) uv.setX(i, (s0 + x * sg) / TILE[st]);          // facce davanti e dietro (dalla normale)
    const wx = place.x + x * ca + z * sa, wz = place.z - x * sa + z * ca, k = Math.min(1, (y + sy / 2) / .5);
    const g = gonfio(st, wx, y, wz, k);
    if (Math.abs(z) > 1e-4) p.setZ(i, z + Math.sign(z) * g);
    if (y > 0) p.setY(i, y + (fbm(wx * .8, 3, wz * .8) - .45) * .6 * soft * (y / (sy / 2)) ** 2);   // bordo in alto irregolare, sfumato verso il basso (niente pieghe a metà)
    const ao = Math.min(1, .5 + g * 2.6) * Math.min(1, .55 + (y + sy / 2) * .5);     // solchi e piede della parete più scuri
    cl[i * 3] = cl[i * 3 + 1] = cl[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new T.BufferAttribute(cl, 3));
  geo.computeVertexNormals();
  return geo;
}
// sulla carne: tendini che scendono lungo la parete, su tutte e due le facce
function tendini(T, m, G, len, H, Tk, place, yc) {
  const ca = Math.cos(place.a || 0), sa = Math.sin(place.a || 0), h0 = Math.round(place.x * 13 + place.z * 7);
  for (const sg of [-1, 1]) {
    const n = Math.max(1, Math.round(len / 1.8));
    for (let i = 0; i < n; i++) {
      const r = hash(h0, i, sg), x0 = -len / 2 + len * (i + .3 + r * .4) / n, pts = [];
      for (let j = 0; j <= 5; j++) {
        const y = -.05 + (H - .1) * j / 5, x = x0 + (hash(h0 + j, i, sg * 3) - .5) * .35;
        const wx = place.x + x * ca, wz = place.z - x * sa;
        pts.push(new T.Vector3(x, y, sg * (Tk * .9 + gonfio('carne', wx, y - yc, wz, Math.min(1, y / .5)) + .02)));
      }
      const tb = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, .03 + r * .03, 7), m.carneScura());
      G.add(tb);
    }
  }
}
// membrana: tendini nodosi ogni metro e mezzo circa, la membrana sottile tesa in mezzo
function pilastriMembrana(T, m, G, len, H, Tk, place) {
  const n = Math.max(1, Math.round(len / 1.5)), h0 = Math.round(place.x * 11 + place.z * 5);
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + len * i / n, pts = [];
    for (let j = 0; j <= 6; j++) pts.push(new T.Vector3(x + (hash(h0, i, j) - .5) * .12, -.05 + (H + .1) * j / 6, (hash(j, h0, i) - .5) * .08));
    const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, .14, 10);
    const pp = g.attributes.position;                                 // nodi lungo il pilastro
    for (let k = 0; k < pp.count; k++) { const y = pp.getY(k), f = 1 + Math.max(0, Math.sin(y * 4.5 + i)) * .35; const cx = x; pp.setX(k, cx + (pp.getX(k) - cx) * f); pp.setZ(k, pp.getZ(k) * f); }
    g.computeVertexNormals();
    const o = new T.Mesh(g, m.tendine()); G.add(o);
  }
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
  } else if (ORGANICI.has(st)) {
    const yc = (H + .25) / 2 - .05;
    add(organicBlock(T, st, len + Tk * 1.6, H + .25, st === 'membrana' ? Tk * .7 : Tk * 1.8, place), m.tex(st), 0, yc, 0);
    if (st === 'carne') tendini(T, m, G, len, H, Tk, place, yc);
    if (st === 'membrana') pilastriMembrana(T, m, G, len, H, Tk, place);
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
  if (ORGANICI.has(st)) {             // architrave e parti delle finestre molli come la parete (e pulsano)
    const m = M(T, v3), o = new T.Mesh(organicBlock(T, st, len + Tk * .6, h, st === 'membrana' ? Tk * .9 : Tk * 1.6, { x: len * 3.1 + y, z: h * 2.3, a: 0 }), m.tex(st));
    o.position.y = y; return o;
  }
  const m = M(T, v3), s = FORME.has(st) ? (st === 'graticcio' ? 'intonaco' : 'pietra') : st;
  const o = new T.Mesh(boxUV(T, len, h, Tk, s === 'pietra' ? 3 : TILE[s] || 2), matOf(m, s)); o.position.y = y; return o;
}
// pilastro su una giuntura: forma secondo lo stile
export function pillar(T, v3, st, H, Tk) {
  const m = M(T, v3);
  if (st === 'roccia' || ORGANICI.has(st)) return null;   // roccia e carne non hanno pilastri: ogni parete sporge già oltre la giuntura
  if (st === 'staccionata') { const o = new T.Mesh(boxUV(T, .13, 1.15, .13, 1.6), m.legnoScuro()); o.position.y = .575; return o; }
  if (st === 'muretto') { const o = new T.Mesh(boxUV(T, Tk * 2.4, 1, Tk * 2.4, 1.5), m.pietra); o.position.y = .5; return o; }
  if (st === 'grata') { const o = new T.Mesh(boxUV(T, .1, H, .1, 1), m.ferro); o.position.y = H / 2; return o; }
  if (st === 'palizzata') { const o = new T.Mesh(new T.CylinderGeometry(.17, .18, H * 1.02, 8), m.tronco()); o.position.y = H * .51; return o; }
  const s = st === 'graticcio' ? 'graticcio' : st, mat = s === 'graticcio' ? m.legnoScuro() : matOf(m, s);
  const o = new T.Mesh(boxUV(T, Tk * 1.3, H + .04, Tk * 1.3, s === 'pietra' ? 3 : TILE[s] || 1.6), mat); o.position.y = (H + .04) / 2; return o;
}
// quale pilastro vince su una giuntura con stili diversi
const PESO = { roccia: 9, carne: 8, membrana: 8, palizzata: 4, grata: 3, muretto: 2, staccionata: 1 };
export const pesoStile = st => PESO[st] || 6;

// Porta di carne o di membrana: chiusa è un pezzo di parete come le altre (stessi gonfiori e stessa texture, che continua
// da quella accanto: non si vede dove sia la porta). Aprendosi la parete si ritira: la carne con un buco al centro che si
// allarga (uno sfintere), la membrana con una fessura verticale che si spalanca ai lati. Solo il rettangolo della porta
// (largo w, alto h) si muove; sopra resta la parete. o = { len, H, Tk, place } come per wallPiece.
function organicDoor(T, v3, st, w, h, o) {
  const m = M(T, v3), G = new T.Group(), { len, H, Tk, place } = o;
  // il rettangolo che si apre scende sotto il pavimento (-0.3): la carne che si ritira in basso finisce sotto terra, non si ammassa al piede
  const sy = H + .25, yc = sy / 2 - .05, SOTTO = .3, cy = (h - SOTTO) / 2 - yc;
  const sz = (st === 'membrana' ? Tk * .7 : Tk * 1.8) - .012;      // un filo più sottile: dove si sovrappone ai muri accanto vincono loro
  const g = organicBlock(T, st, len + .02, sy, sz, place, .06), pos = g.attributes.position, base = Float32Array.from(pos.array);
  const mesh = new T.Mesh(g, m.tex(st)); mesh.position.y = yc; G.add(mesh);
  const hw = w / 2, hh = (h + SOTTO) / 2, idx0 = g.index.array.slice(), aperto = [];
  // per la porta aperta: via i triangoli che resterebbero tirati sopra il passaggio (al centro / a cavallo della fessura)
  for (let i = 0; i < idx0.length; i += 3) {
    const tri = [idx0[i], idx0[i + 1], idx0[i + 2]], X = tri.map(j => base[j * 3]), Y = tri.map(j => base[j * 3 + 1] - cy);
    const dentro = Y.every(y => Math.abs(y) < hh) && X.every(x => Math.abs(x) < hw);
    const via = st === 'carne' ? dentro && Math.max(...X.map(Math.abs)) < .07 && Math.max(...Y.map(Math.abs)) < .1 : dentro && Math.min(...X) < 1e-5 && Math.max(...X) > -1e-5;   // a cavallo della fessura o che la tocca
    if (!via) aperto.push(...tri);
  }
  let last = -1, chiuso = true;
  G.userData.apri = t => {
    if (Math.abs(t - last) < .004) return; last = t;
    const ap = t > .01;
    if (ap === chiuso) { g.setIndex(ap ? aperto : Array.from(idx0)); chiuso = !ap; }
    for (let i = 0; i < pos.count; i++) {
      let x = base[i * 3], y = base[i * 3 + 1] - cy; const z = base[i * 3 + 2];
      const nx = x / hw, ny = y / hh;
      if (Math.abs(nx) <= 1 && Math.abs(ny) <= 1 && t > 0) {
        if (st === 'carne') {                       // lungo il raggio verso il bordo del rettangolo, buco tondo che si allarga
          const ex = nx || 1e-4, d = Math.hypot(ex, ny), B = d / Math.max(Math.abs(ex), Math.abs(ny)), rho = t * 1.5;
          const f = Math.min(B, rho + d * (B - rho) / B) / d; x = ex * hw * f; y = ny * hh * f;
        } else {                                    // verso i lati: fessura che si spalanca, più aperta a metà altezza
          const r = t * (1.15 - .3 * ny * ny), ax = Math.abs(nx) || 1e-4;
          x = Math.sign(nx || 1) * Math.min(1, r + ax * (1 - r)) * hw;
        }
        pos.setXYZ(i, x, y + cy, z * (1 + t * 1.4));
      } else pos.setXYZ(i, x, y + cy, z);
    }
    pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  };
  return G;
}
// Anta della porta (larga w, alta h), centrata in basso a y = 0. Group: si sposta tutto insieme quando scorre.
export function doorPanel(T, v3, st, w, h, o) {
  if (ORGANICI.has(st) && o) return organicDoor(T, v3, st, w, h, o);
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
