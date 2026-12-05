// Effetti delle aree degli incantesimi (blocco 17): l'aspetto di cono, sfera, linea, cubo, cilindro ed emanazione.
// «Nessun effetto» = la sagoma del colore di chi la mette, come sempre. Con un effetto la sagoma si riempie con un
// disegno (fiamme, cristalli di ghiaccio, nebbia…) fatto qui su un piccolo canvas, lo stesso in 2D e in 3D;
// il bordo resta del colore di chi l'ha messa.
// Con la luce dinamica accesa (luci.js): il Fuoco fa luce, la Nebbia blocca la vista dei giocatori.
// Dati: draws/{id}.fx (chiave di FX). Animazione: comparsa breve (0,5 s), poi ferma.

// nome, colore di fondo, colore principale dei segni, opacità della sagoma
export const FX = {
  fuoco:     { n: '🔥 Fuoco', bg: '#ff5a14', c: '#ffd24a', c2: '#b81d08', op: 0.8 },
  gelo:      { n: '❄️ Gelo', bg: '#6fc8f5', c: '#ffffff', c2: '#2f86c9', op: 0.72 },
  fulmine:   { n: '⚡ Fulmine', bg: '#7b6cff', c: '#fff79a', c2: '#ffffff', op: 0.7 },
  acido:     { n: '🧪 Acido/Veleno', bg: '#5fcf2e', c: '#e9ffb0', c2: '#2f7d12', op: 0.75 },
  necrotico: { n: '💀 Necrotico', bg: '#2a1433', c: '#8dffa0', c2: '#6b3b80', op: 0.8 },
  radioso:   { n: '✨ Radioso', bg: '#ffe98a', c: '#ffffff', c2: '#ffb93a', op: 0.7 },
  forza:     { n: '🔮 Forza/Arcano', bg: '#5b62f0', c: '#d6dbff', c2: '#9aa2ff', op: 0.68 },
  nebbia:    { n: '🌫 Nebbia', bg: '#c3c8d0', c: '#ffffff', c2: '#9aa0aa', op: .92 },
  oscurita:  { n: '🌑 Oscurità', bg: '#050308', c: '#2a1d3a', c2: '#14101c', op: .9 },
  ragnatela: { n: '🕸 Ragnatela/Rovi', bg: '#7d805c', c: '#f2f2e4', c2: '#4b5a2a', op: 0.75 },
};
export const fxOf = d => (d && d.fx && FX[d.fx]) || null;

// disegno di una piastrella (256 px, si ripete senza cuciture): fondo a nuvole di colore + segni dell'effetto.
// Sempre uguale (numeri pseudo-casuali fissi). In 2D la piastrella copre 2,5 caselle, in 3D lo stesso.
const TILE = 256, tiles = {};
export function fxTile(key) {
  if (tiles[key]) return tiles[key];
  const f = FX[key], c = document.createElement('canvas'); c.width = c.height = TILE;
  const x = c.getContext('2d');
  let seed = 0x9e3779b9;                          // mulberry32: punti ben sparsi, sempre gli stessi
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // ogni segno si disegna anche sui bordi opposti, così la piastrella si ripete senza cuciture
  const wrap = (px, py, fn) => { for (const dx of [-TILE, 0, TILE]) for (const dy of [-TILE, 0, TILE]) { x.save(); x.translate(px + dx, py + dy); fn(); x.restore(); } };
  const N = (n, fn) => { for (let i = 0; i < n; i++) { const px = rnd() * TILE, py = rnd() * TILE, s = .7 + rnd() * .8, r = rnd(); wrap(px, py, () => fn(s, r)); } };
  const blob = (col, a, r0, r1) => (s, r) => {
    const R = r0 + (r1 - r0) * r, g = x.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
  };
  // fondo: colore base con nuvole più scure e più chiare (niente colore piatto)
  x.fillStyle = f.bg; x.fillRect(0, 0, TILE, TILE);
  const cl = { nebbia: [.55, .5, 40], oscurita: [.5, .25, 30] }[key] || [.45, .35, 26];
  N(cl[2], blob(f.c2, cl[0], 30, 90));
  N(cl[2], blob(f.c, cl[1], 20, 70));
  x.lineCap = 'round'; x.lineJoin = 'round';
  const flame = (h, w, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, -h); x.bezierCurveTo(w * .9, -h * .35, w, h * .35, 0, h * .55); x.bezierCurveTo(-w, h * .35, -w * .9, -h * .35, 0, -h); x.fill(); };
  const bolt = (len, depth) => {             // saetta che si ramifica
    let px = 0, py = 0; x.beginPath(); x.moveTo(0, 0);
    for (let i = 0; i < 6; i++) {
      const nx = px + (rnd() - .5) * 18, ny = py + len / 6; x.lineTo(nx, ny);
      if (depth && rnd() < .35) { x.save(); x.translate(nx, ny); x.rotate((rnd() - .5) * 1.6); x.stroke(); bolt(len * .45, 0); x.restore(); x.beginPath(); x.moveTo(nx, ny); }
      px = nx; py = ny;
    }
    x.stroke();
  };
  const fns = {
    fuoco: () => N(16, (s, r) => {              // fiamme a tre strati
      x.scale(s, s); x.rotate((r - .5) * .4);
      x.shadowColor = f.c; x.shadowBlur = 10;
      flame(30, 15, rgba(f.c2, .85)); flame(22, 10, rgba(f.bg, .95)); flame(13, 6, rgba(f.c, 1));
    }),
    gelo: () => {
      N(14, (s, r) => {                         // schegge di ghiaccio
        x.scale(s, s); x.rotate(r * 6.3); x.fillStyle = rgba(f.c, .75); x.strokeStyle = rgba(f.c2, .9); x.lineWidth = 1.2;
        x.beginPath(); x.moveTo(0, -24); x.lineTo(5, 0); x.lineTo(0, 10); x.lineTo(-5, 0); x.closePath(); x.fill(); x.stroke();
      });
      N(10, (s, r) => {                         // fiocchi
        x.scale(s, s); x.rotate(r); x.strokeStyle = f.c; x.lineWidth = 2; x.shadowColor = '#fff'; x.shadowBlur = 6;
        for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 14); x.moveTo(0, 8); x.lineTo(4, 12); x.moveTo(0, 8); x.lineTo(-4, 12); x.stroke(); }
      });
    },
    fulmine: () => N(6, (s, r) => {
      x.rotate(r * 6.3); x.shadowColor = f.c; x.shadowBlur = 12;
      x.strokeStyle = rgba(f.c, .9); x.lineWidth = 4 * s; bolt(110 * s, 1);
      x.shadowBlur = 0; x.strokeStyle = '#fff'; x.lineWidth = 1.4 * s; bolt(110 * s, 0);
    }),
    acido: () => {
      N(10, blob(f.c2, .55, 18, 34));            // pozze più scure
      N(26, (s, r) => {                          // bolle lucide
        const R = 4 + s * 9; x.strokeStyle = rgba(r < .6 ? f.c : f.c2, .9); x.lineWidth = 2; x.beginPath(); x.arc(0, 0, R, 0, 7); x.stroke();
        x.fillStyle = rgba(f.c, .25); x.fill(); x.fillStyle = rgba('#ffffff', .8); x.beginPath(); x.arc(-R * .35, -R * .35, R * .22, 0, 7); x.fill();
      });
    },
    necrotico: () => {
      N(14, blob('#000000', .45, 20, 45));
      N(14, (s, r) => {                          // filamenti che si contorcono
        x.scale(s, s); x.rotate(r * 6.3); x.strokeStyle = rgba(r < .5 ? f.c : f.c2, .85); x.lineWidth = 2.2; x.shadowColor = f.c; x.shadowBlur = 8;
        x.beginPath(); x.moveTo(-26, 10); x.bezierCurveTo(-10, -20, 6, 22, 26, -10); x.stroke();
        x.fillStyle = f.c; x.beginPath(); x.arc(26, -10, 2.4, 0, 7); x.fill();
      });
    },
    radioso: () => {
      N(18, blob('#ffffff', .5, 12, 30));
      N(16, (s, r) => {                          // scintille
        x.scale(s * 1.4, s * 1.4); x.rotate(r); x.fillStyle = r < .5 ? '#ffffff' : f.c2; x.shadowColor = '#fff'; x.shadowBlur = 10;
        x.beginPath(); x.moveTo(0, -12); x.lineTo(2.5, -2.5); x.lineTo(12, 0); x.lineTo(2.5, 2.5); x.lineTo(0, 12); x.lineTo(-2.5, 2.5); x.lineTo(-12, 0); x.lineTo(-2.5, -2.5); x.closePath(); x.fill();
      });
    },
    forza: () => N(8, (s, r) => {               // cerchi arcani con rune
      x.scale(s * 1.3, s * 1.3); x.rotate(r * 6.3); x.strokeStyle = rgba(r < .5 ? f.c : f.c2, .9); x.lineWidth = 1.6; x.shadowColor = f.c; x.shadowBlur = 8;
      x.beginPath(); x.arc(0, 0, 18, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 13, 0, 7); x.stroke();
      x.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * Math.PI * 4 / 6 - Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 13, Math.sin(a) * 13); } x.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; x.fillStyle = x.strokeStyle; x.fillRect(Math.cos(a) * 15.5 - 1, Math.sin(a) * 15.5 - 1, 2, 2); }
    }),
    nebbia: () => { N(30, blob('#ffffff', .6, 25, 60)); N(14, blob(f.c2, .35, 20, 45)); },
    oscurita: () => { N(20, blob('#000000', .8, 25, 60)); N(8, blob(f.c, .5, 15, 35)); },
    ragnatela: () => {                            // ragnatela con spine
      x.strokeStyle = rgba(f.c, .85); x.lineWidth = 1.3; x.shadowColor = '#fff'; x.shadowBlur = 3;
      const cx = TILE / 2, cy = TILE / 2;
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + (rnd() - .5) * .15; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * TILE, cy + Math.sin(a) * TILE); x.stroke(); }
      for (let r = 14; r < TILE * .72; r += 16) { x.beginPath(); for (let i = 0; i <= 12; i++) { const a = i * Math.PI / 6; const rr = r * (.92 + ((i * 7 + r) % 5) * .03); x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.stroke(); }
      x.shadowBlur = 0; N(10, (s, r) => { x.rotate(r * 6.3); x.strokeStyle = rgba(f.c2, .95); x.lineWidth = 3; x.beginPath(); x.moveTo(-16 * s, 0); x.quadraticCurveTo(0, -12 * s, 16 * s, 0); x.stroke(); x.fillStyle = rgba(f.c2, 1); x.beginPath(); x.moveTo(0, -7 * s); x.lineTo(3, -14 * s); x.lineTo(-3, -9 * s); x.fill(); });
    },
  };
  fns[key]();
  return (tiles[key] = c);
}
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
const urls = {};
export const fxUrl = key => urls[key] || (urls[key] = fxTile(key).toDataURL());

// <pattern> per l'SVG (una per effetto e grandezza della griglia, nei <defs> dello stesso SVG): la piastrella copre 2,5 caselle
const NS = 'http://www.w3.org/2000/svg';
const defsOf = svg => svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
const mk = (parent, tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); parent.appendChild(e); return e; };
export function fxPatternId(svg, key, cell) {
  const P = Math.round(cell * 2.5), id = 'fx-' + key + '-' + P;
  if (svg.querySelector('#' + id)) return id;
  const pat = mk(defsOf(svg), 'pattern', { id, patternUnits: 'userSpaceOnUse', width: P, height: P });
  mk(pat, 'image', { href: fxUrl(key), width: P, height: P });
  return id;
}
// bordo sfumato: la sagoma si fa trasparente verso il bordo (sfocatura della sua forma)
export function fxSoftId(svg, cell) {
  const sd = Math.max(3, Math.round(cell * .4)), id = 'fxsoft-' + sd;
  if (svg.querySelector('#' + id)) return id;
  const fl = mk(defsOf(svg), 'filter', { id, x: '-10%', y: '-10%', width: '120%', height: '120%' });
  mk(fl, 'feGaussianBlur', { in: 'SourceAlpha', stdDeviation: sd, result: 'b' });
  mk(fl, 'feComposite', { in: 'SourceGraphic', in2: 'b', operator: 'in' });
  return id;
}
// bagliore al centro (più chiaro; per l'Oscurità più scuro)
export function fxGlowId(svg, key) {
  const id = 'fxglow-' + key;
  if (svg.querySelector('#' + id)) return id;
  const f = FX[key], col = key === 'oscurita' ? '#000000' : key === 'nebbia' ? '#ffffff' : f.c;
  const g = mk(defsOf(svg), 'radialGradient', { id, cx: '50%', cy: '50%', r: '55%' });
  mk(g, 'stop', { offset: '0', 'stop-color': col, 'stop-opacity': key === 'nebbia' ? .5 : .85 });
  mk(g, 'stop', { offset: '.5', 'stop-color': col, 'stop-opacity': .3 });
  mk(g, 'stop', { offset: '1', 'stop-color': col, 'stop-opacity': 0 });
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
