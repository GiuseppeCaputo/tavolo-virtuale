// Logica pura (niente Firebase): formule dei dadi e caselle occupate dagli oggetti di scena.
// La usano le funzioni del server; le prove la eseguono anche nel browser.

// Formula: termini separati da + o −, ognuno "NdM" (anche con khN / klN) oppure un numero.
// rnd(n) deve restituire un intero casuale da 1 a n.
export function rollFormula(f, rnd) {
  const src = String(f).replace(/\s+/g, '').toLowerCase().replace(/−/g, '-');
  if (!src || src.length > 80) throw new Error('Formula non valida');
  const parts = [], re = /([+-]?)([^+-]+)/g; let m, total = 0, crit = '', nDice = 0;
  while ((m = re.exec(src))) {
    const sign = m[1] === '-' ? -1 : 1, term = m[2];
    const dm = term.match(/^(\d*)d(\d+)(k[hl]\d+)?$/);
    if (dm) {
      const n = Math.max(1, Math.min(100, Number(dm[1] || 1))), sides = Number(dm[2]);
      if (sides < 2 || sides > 1000) throw new Error('Dado non valido: d' + sides);
      if ((nDice += n) > 200) throw new Error('Troppi dadi in un solo tiro');
      const dice = Array.from({ length: n }, () => ({ r: rnd(sides), k: true }));
      if (dm[3]) {
        const keep = Math.max(1, Math.min(n, Number(dm[3].slice(2)))), high = dm[3][1] === 'h';
        const order = dice.map((d, i) => i).sort((a, b) => high ? dice[b].r - dice[a].r : dice[a].r - dice[b].r);
        dice.forEach(d => d.k = false); order.slice(0, keep).forEach(i => dice[i].k = true);
      }
      const kept = dice.filter(d => d.k);
      total += sign * kept.reduce((a, d) => a + d.r, 0); parts.push({ sign, dice });
      if (sides === 20 && kept.length === 1) crit = kept[0].r === 20 ? 'max' : kept[0].r === 1 ? 'min' : crit;
    } else if (/^\d+$/.test(term)) { const v = Math.min(9999, Number(term)); total += sign * v; parts.push({ sign, value: v }); }
    else throw new Error('Formula non valida: ' + term);
    if (parts.length > 20) throw new Error('Formula troppo lunga');
  }
  if (!parts.length) throw new Error('Formula non valida');
  return { total, parts, crit };
}

// ingombro visto dall'alto in metri [larghezza, profondità, forma ('c' = rotonda)] — come nel gioco (oggetti.js)
export const PROP_FOOT = {
  colonna: [.95, .95, 'r'], tavolo: [2.4, 1.1, 'r'], sedia: [.5, .5, 'r'], forziere: [1.0, .62, 'r'],
  cassa: [1.0, 1.0, 'r'], barile: [.84, .84, 'c'], libreria: [1.4, .4, 'r'], letto: [1.1, 2.1, 'r'],
  altare: [1.8, 1.0, 'r'], statua: [1.05, 1.05, 'r'], braciere: [.75, .75, 'c'], roccia: [1.1, 1.1, 'c'],
  albero: [1.4, 1.4, 'c'], sarcofago: [1.05, 2.2, 'r'],
  pino: [1.3, 1.3, 'c'], cespuglio: [1.0, 1.0, 'c'], ceppo: [.8, .8, 'c'], masso: [2.6, 2.6, 'c'], sassi: [1.2, 1.2, 'c'],
};
// caselle occupate: il centro della casella cade dentro la sagoma ruotata dell'oggetto
export function propCells(props, g) {
  const out = new Set();
  props.forEach(o => {
    const f = PROP_FOOT[o.k] || [1, 1, 'r'], u = g.size / 1.5 * (o.s || 1);
    const W = Math.max(f[0] * u, 10) / 2, D = Math.max(f[1] * u, 10) / 2, R = Math.hypot(W, D);
    const a = (o.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let c = Math.floor((o.x - R - g.ox) / g.size); c <= Math.floor((o.x + R - g.ox) / g.size); c++)
      for (let r = Math.floor((o.y - R - g.oy) / g.size); r <= Math.floor((o.y + R - g.oy) / g.size); r++) {
        const dx = g.ox + (c + .5) * g.size - o.x, dy = g.oy + (r + .5) * g.size - o.y;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (f[2] === 'c' ? (lx * lx) / (W * W) + (ly * ly) / (D * D) <= 1 : Math.abs(lx) <= W && Math.abs(ly) <= D) out.add(c + ',' + r);
      }
  });
  return out;
}
// caselle toccate da una pedina di lato sz in x,y (anche la pedina minuscola da ½ casella su mezze caselle)
export function cellsOf(x, y, sz) {
  const out = [], s = sz || 1;
  for (let c = Math.floor(x); c < Math.ceil(x + s); c++) for (let r = Math.floor(y); r < Math.ceil(y + s); r++) out.push(c + ',' + r);
  return out;
}
export function onPropCells(cells, x, y, sz) {
  return cellsOf(x, y, sz).some(k => cells.has(k));
}
