// Effetti delle aree degli incantesimi (blocco 17): l'aspetto di cono, sfera, linea, cubo, cilindro ed emanazione.
// «Nessun effetto» = la sagoma del colore di chi la mette, come sempre. Con un effetto la sagoma si riempie con un
// disegno (fiamme, cristalli di ghiaccio, nebbia…) fatto qui su un piccolo canvas, lo stesso in 2D e in 3D;
// il bordo resta del colore di chi l'ha messa.
// Con la luce dinamica accesa (luci.js): il Fuoco fa luce, la Nebbia blocca la vista dei giocatori.
// Dati: draws/{id}.fx (chiave di FX). Animazione: comparsa breve (0,5 s), poi ferma.

// nome, colore di fondo, colore principale dei segni, opacità della sagoma
export const FX = {
  fuoco:     { n: '🔥 Fuoco', bg: '#ff5a14', c: '#ffd24a', c2: '#b81d08', op: .5 },
  gelo:      { n: '❄️ Gelo', bg: '#6fc8f5', c: '#ffffff', c2: '#2f86c9', op: .45 },
  fulmine:   { n: '⚡ Fulmine', bg: '#7b6cff', c: '#fff79a', c2: '#ffffff', op: .45 },
  acido:     { n: '🧪 Acido/Veleno', bg: '#5fcf2e', c: '#e9ffb0', c2: '#2f7d12', op: .48 },
  necrotico: { n: '💀 Necrotico', bg: '#2a1433', c: '#8dffa0', c2: '#6b3b80', op: .6 },
  radioso:   { n: '✨ Radioso', bg: '#ffe98a', c: '#ffffff', c2: '#ffb93a', op: .45 },
  forza:     { n: '🔮 Forza/Arcano', bg: '#5b62f0', c: '#d6dbff', c2: '#9aa2ff', op: .42 },
  nebbia:    { n: '🌫 Nebbia', bg: '#c3c8d0', c: '#ffffff', c2: '#9aa0aa', op: .92 },
  oscurita:  { n: '🌑 Oscurità', bg: '#050308', c: '#2a1d3a', c2: '#14101c', op: .9 },
  ragnatela: { n: '🕸 Ragnatela/Rovi', bg: '#7d805c', c: '#f2f2e4', c2: '#4b5a2a', op: .5 },
};
export const fxOf = d => (d && d.fx && FX[d.fx]) || null;

// disegno di una piastrella (128 px, si ripete): fondo pieno + segni dell'effetto. Sempre uguale (numeri pseudo-casuali fissi).
const TILE = 128, tiles = {};
export function fxTile(key) {
  if (tiles[key]) return tiles[key];
  const f = FX[key], c = document.createElement('canvas'); c.width = c.height = TILE;
  const x = c.getContext('2d');
  let seed = 0x9e3779b9;                          // mulberry32: punti ben sparsi, sempre gli stessi
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  x.fillStyle = f.bg; x.fillRect(0, 0, TILE, TILE);
  // ogni segno si disegna anche sui bordi opposti, così la piastrella si ripete senza cuciture
  const wrap = (px, py, fn) => { for (const dx of [-TILE, 0, TILE]) for (const dy of [-TILE, 0, TILE]) { x.save(); x.translate(px + dx, py + dy); fn(); x.restore(); } };
  const N = (n, fn) => { for (let i = 0; i < n; i++) { const px = rnd() * TILE, py = rnd() * TILE, s = .6 + rnd() * .7, r = rnd(); wrap(px, py, () => fn(s, r)); } };
  x.lineCap = 'round'; x.lineJoin = 'round';
  const fns = {
    fuoco: () => N(14, (s, r) => {              // lingue di fuoco
      x.scale(s, s);
      x.fillStyle = r < .5 ? f.c2 : f.c; x.beginPath(); x.moveTo(0, -16); x.bezierCurveTo(9, -4, 8, 8, 0, 10); x.bezierCurveTo(-8, 8, -9, -4, 0, -16); x.fill();
      x.fillStyle = f.c; x.globalAlpha = .9; x.beginPath(); x.moveTo(0, -6); x.bezierCurveTo(4, 0, 4, 6, 0, 8); x.bezierCurveTo(-4, 6, -4, 0, 0, -6); x.fill();
    }),
    gelo: () => N(10, (s, r) => {               // cristalli
      x.scale(s, s); x.rotate(r); x.strokeStyle = f.c; x.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 11); x.moveTo(0, 6); x.lineTo(3, 9); x.moveTo(0, 6); x.lineTo(-3, 9); x.stroke(); }
      x.fillStyle = f.c2; x.beginPath(); x.arc(0, 0, 1.8, 0, 7); x.fill();
    }),
    fulmine: () => N(7, (s, r) => {             // saette
      x.scale(s, s); x.rotate(r * 6); x.strokeStyle = f.c; x.lineWidth = 2.4; x.shadowColor = f.c2; x.shadowBlur = 4;
      x.beginPath(); x.moveTo(-14, -10); x.lineTo(-3, -3); x.lineTo(-7, 2); x.lineTo(6, 6); x.lineTo(2, 10); x.lineTo(14, 14); x.stroke();
    }),
    acido: () => N(18, (s, r) => {              // bolle
      x.strokeStyle = r < .6 ? f.c : f.c2; x.lineWidth = 1.6; x.beginPath(); x.arc(0, 0, 3 + s * 6, 0, 7); x.stroke();
      x.fillStyle = f.c; x.globalAlpha = .7; x.beginPath(); x.arc(-s * 2, -s * 2, 1.2, 0, 7); x.fill();
    }),
    necrotico: () => N(11, (s, r) => {          // filamenti
      x.scale(s, s); x.rotate(r * 6); x.strokeStyle = r < .5 ? f.c : f.c2; x.globalAlpha = .75; x.lineWidth = 1.8;
      x.beginPath(); x.moveTo(-12, 6); x.bezierCurveTo(-6, -8, 4, 10, 12, -6); x.stroke();
      x.fillStyle = f.c; x.beginPath(); x.arc(12, -6, 1.6, 0, 7); x.fill();
    }),
    radioso: () => N(12, (s, r) => {            // scintille
      x.scale(s, s); x.fillStyle = r < .5 ? f.c : f.c2;
      x.beginPath(); x.moveTo(0, -10); x.lineTo(2, -2); x.lineTo(10, 0); x.lineTo(2, 2); x.lineTo(0, 10); x.lineTo(-2, 2); x.lineTo(-10, 0); x.lineTo(-2, -2); x.closePath(); x.fill();
    }),
    forza: () => N(9, (s, r) => {               // cerchi arcani
      x.scale(s, s); x.rotate(r * 6); x.strokeStyle = r < .5 ? f.c : f.c2; x.lineWidth = 1.5; x.globalAlpha = .9;
      x.beginPath(); x.arc(0, 0, 12, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 8, 0, 7); x.stroke();
      x.beginPath(); for (let i = 0; i <= 3; i++) { const a = i * Math.PI * 2 / 3 - Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 8, Math.sin(a) * 8); } x.stroke();
    }),
    nebbia: () => N(16, (s, r) => {             // sbuffi morbidi
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 22 * s); g.addColorStop(0, r < .6 ? 'rgba(255,255,255,.7)' : 'rgba(150,156,166,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, 22 * s, 0, 7); x.fill();
    }),
    oscurita: () => N(10, (s) => {              // vortici scuri
      x.strokeStyle = f.c; x.lineWidth = 2; x.globalAlpha = .8; x.beginPath();
      for (let a = 0; a < 9; a += .3) x.lineTo(Math.cos(a) * a * 1.4 * s, Math.sin(a) * a * 1.4 * s);
      x.stroke();
    }),
    ragnatela: () => {                            // ragnatela: raggi e cerchi, più qualche spina
      x.strokeStyle = f.c; x.lineWidth = 1.1; x.globalAlpha = .85;
      const cx = TILE / 2, cy = TILE / 2;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * TILE, cy + Math.sin(a) * TILE); x.stroke(); }
      for (let r = 12; r < TILE * .75; r += 14) { x.beginPath(); for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 4; x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.stroke(); }
      x.globalAlpha = 1; N(6, (s, r) => { x.rotate(r * 6); x.strokeStyle = f.c2; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-9 * s, 0); x.quadraticCurveTo(0, -7 * s, 9 * s, 0); x.stroke(); });
    },
  };
  fns[key]();
  return (tiles[key] = c);
}
const urls = {};
export const fxUrl = key => urls[key] || (urls[key] = fxTile(key).toDataURL());

// <pattern> per l'SVG (una per effetto e grandezza della griglia, nei <defs> dello stesso SVG)
export function fxPatternId(svg, key, cell) {
  const P = Math.round(cell * 1.25), id = 'fx-' + key + '-' + P;
  if (svg.querySelector('#' + id)) return id;
  const NS = 'http://www.w3.org/2000/svg';
  let defs = svg.querySelector('defs'); if (!defs) defs = svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
  const pat = document.createElementNS(NS, 'pattern');
  pat.setAttribute('id', id); pat.setAttribute('patternUnits', 'userSpaceOnUse'); pat.setAttribute('width', P); pat.setAttribute('height', P);
  const im = document.createElementNS(NS, 'image');
  im.setAttribute('href', fxUrl(key)); im.setAttribute('width', P); im.setAttribute('height', P);
  pat.appendChild(im); defs.appendChild(pat);
  return id;
}

/* ---------- chi è dentro un'area ---------- */
const inPts = (pts, x, y) => {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
};
export const inGeom = (geo, x, y) => geo.circle ? Math.hypot(x - geo.cx, y - geo.cy) <= geo.r + .5 : inPts(geo.pts, x, y);
// una pedina è dentro se almeno il centro di una delle sue caselle è dentro
export function tokensIn(geo, tokens, g, skip) {
  return tokens.filter(t => {
    if (t.id === skip) return false;
    const n = t.size || 1;
    if (inGeom(geo, g.ox + (t.x + n / 2) * g.size, g.oy + (t.y + n / 2) * g.size)) return true;
    for (let i = 0; i < Math.ceil(n); i++) for (let j = 0; j < Math.ceil(n); j++)
      if (inGeom(geo, g.ox + (t.x + i + .5) * g.size, g.oy + (t.y + j + .5) * g.size)) return true;
    return false;
  });
}
// i bordi di un'area come segmenti (la Nebbia blocca la vista); i cerchi diventano poligoni da 40 lati
export function geomSegs(geo) {
  let pts = geo.pts;
  if (geo.circle) { pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; pts.push([geo.cx + Math.cos(a) * geo.r, geo.cy + Math.sin(a) * geo.r]); } }
  return pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return [p[0], p[1], q[0], q[1]]; });
}
