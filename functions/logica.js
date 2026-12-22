// Logica pura (niente Firebase): formule dei dadi e caselle occupate dagli oggetti di scena.
// La usano le funzioni del server; le prove la eseguono anche nel browser.
import { FOOT3D } from './catalogo3d.js';

// Formula: termini separati da + o −, ognuno "NdM" (anche con khN / klN, e mN = ogni dado vale almeno N: Combattere con
// armi possenti 1d12m3, Dote affidabile 1d20m10) oppure un numero. Il dado tirato resta quello vero (r), v = quanto conta.
// rnd(n) deve restituire un intero casuale da 1 a n.
export function rollFormula(f, rnd) {
  const src = String(f).replace(/\s+/g, '').toLowerCase().replace(/−/g, '-');
  if (!src || src.length > 80) throw new Error('Formula non valida');
  const parts = [], re = /([+-]?)([^+-]+)/g; let m, total = 0, crit = '', nDice = 0;
  while ((m = re.exec(src))) {
    const sign = m[1] === '-' ? -1 : 1, term = m[2];
    const dm = term.match(/^(\d*)d(\d+)(k[hl]\d+)?(m\d+)?$/);
    if (dm) {
      const n = Math.max(1, Math.min(100, Number(dm[1] || 1))), sides = Number(dm[2]);
      if (sides < 2 || sides > 1000) throw new Error('Dado non valido: d' + sides);
      if ((nDice += n) > 200) throw new Error('Troppi dadi in un solo tiro');
      const dice = Array.from({ length: n }, () => ({ r: rnd(sides), k: true }));
      if (dm[4]) { const mn = Math.min(sides, Number(dm[4].slice(1))); dice.forEach(d => { if (d.r < mn) d.v = mn; }); }
      if (dm[3]) {
        const keep = Math.max(1, Math.min(n, Number(dm[3].slice(2)))), high = dm[3][1] === 'h';
        const order = dice.map((d, i) => i).sort((a, b) => high ? dice[b].r - dice[a].r : dice[a].r - dice[b].r);
        dice.forEach(d => d.k = false); order.slice(0, keep).forEach(i => dice[i].k = true);
      }
      const kept = dice.filter(d => d.k);
      total += sign * kept.reduce((a, d) => a + (d.v || d.r), 0); parts.push({ sign, dice });
      if (sides === 20 && kept.length === 1) crit = kept[0].r === 20 ? 'max' : kept[0].r === 1 ? 'min' : crit;
    } else if (/^\d+$/.test(term)) { const v = Math.min(9999, Number(term)); total += sign * v; parts.push({ sign, value: v }); }
    else throw new Error('Formula non valida: ' + term);
    if (parts.length > 20) throw new Error('Formula troppo lunga');
  }
  if (!parts.length) throw new Error('Formula non valida');
  return { total, parts, crit };
}

// ingombro visto dall'alto in metri [larghezza, profondità, forma ('c' = rotonda)] — come nel gioco (oggetti.js)
// i vecchi oggetti fatti a mano restano (scene non ancora aggiornate dal Master); i modelli 3D arrivano dal catalogo
export const PROP_FOOT = {
  colonna: [.95, .95, 'r'], altare: [1.8, 1.0, 'r'], statua: [1.05, 1.05, 'r'], braciere: [.75, .75, 'c'], sarcofago: [1.05, 2.2, 'r'], ceppo: [.8, .8, 'c'],
  albero: [1.2, 1.2, 'c'], roccia: [1.6, 1.6, 'c'], sassi: [1.3, 1.3, 'c', 1],
};
// caselle occupate: il centro della casella cade dentro la sagoma ruotata dell'oggetto
export function propCells(props, g) {
  const out = new Set();
  props.forEach(o => {
    const f = PROP_FOOT[o.k] || FOOT3D[o.k] || [1, 1, 'r'], u = g.size / 1.5 * (o.s || 1);
    if (f[3]) return;                               // fiori, sentieri, oggetti piccoli: non bloccano
    const W = Math.max(f[0] * u, 10) / 2, D = Math.max(f[1] * u, 10) / 2, R = Math.hypot(W, D);
    const a = (o.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let c = Math.floor((o.x - R - g.ox) / g.size); c <= Math.floor((o.x + R - g.ox) / g.size); c++)
      for (let r = Math.floor((o.y - R - g.oy) / g.size); r <= Math.floor((o.y + R - g.oy) / g.size); r++) {
        const dx = g.ox + (c + .5) * g.size - o.x, dy = g.oy + (r + .5) * g.size - o.y;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (f[2] === 'c' ? (lx * lx) / (W * W) + (ly * ly) / (D * D) <= 1 : Math.abs(lx) <= W && Math.abs(ly) <= D) out.add(c + ',' + r);
      }
    // una casella è occupata solo se l'oggetto ne copre il centro: nelle caselle coperte solo in parte
    // (libreria, credenza, letto contro il muro…) la pedina ci può stare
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
