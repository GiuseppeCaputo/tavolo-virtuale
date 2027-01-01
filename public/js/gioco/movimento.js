// «Muovi» (barra in basso, durante il combattimento): si colorano le caselle che la pedina raggiunge con i metri che le
// restano; passandoci sopra si vede il percorso più breve (gira attorno a muri, porte chiuse, oggetti che bloccano e
// pedine nemiche; tra gli alleati si passa) con i metri, e un clic lo conferma: la pedina cammina lungo il percorso.
// Ogni passo, anche in diagonale, vale 1,5 m (regole 2024). In 2D e in 3D (vista3d.js usa hooks.muovi3D).
import { $, S, grid, hooks, toast, svgEl, on } from './stato.js';
import { toWorld } from './camera.js';
import { stepField, stepBlocked } from './percorso.js';
import { onProp } from './oggetti.js';
import { areaClear } from './nebbia.js';
import { moveTo, isDown } from './pedine.js';
import { spaventatoAttivo, fonteDi, incapacitato } from './condregole.js';
import { suTerreno } from './terreno.js';
import { auto } from './regoleauto.js';

export const MV = { on: false };
const metri = m => m.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m';
const giocatore = t => !!t.owner && (S.members || []).some(m => m.id === t.owner && m.role !== 'gm');
const sopra = (o, x, y, sz) => o.x < x + sz && x < o.x + (o.size || 1) && o.y < y + sz && y < o.y + (o.size || 1);

// il calcolo: dove arriva con quei metri (passando tra gli alleati, non tra i nemici)
// taglia dalla pedina: ½ Minuscola, 1 Piccola o Media, 2 Grande, 3 Enorme, 4 Mastodontica (due taglie di differenza: si passa)
const taglia = t => { const z = t.size || 1; return z < 1 ? 0 : z < 2 ? 2 : z + 1; };
function campo(t, passi) {
  const sz = t.size || 1, altri = S.tokens.filter(o => o.id !== t.id && !o.hidden && !isDown(o));
  const sp = auto('spazioAltrui'), lato = giocatore(t);
  // regola «Spazio delle altre creature» (2024): si passa tra alleati, incapacitati e creature di due taglie diverse;
  // senza la regola, come prima: tra gli alleati sì, tra i nemici no (per una creatura i nemici sono i personaggi)
  const siPassa = o => giocatore(o) === lato || (sp && (!!incapacitato(o) || Math.abs(taglia(o) - taglia(t)) >= 2));
  const nemico = (x, y) => !MV.scava && altri.some(o => !siPassa(o) && sopra(o, x, y, sz));   // scavando passa sotto le creature
  // Spaventato (con la fonte segnata e in vista): non ci si avvicina alla fonte della paura
  const fo = spaventatoAttivo(t) && S.tokens.find(o => o.id === fonteDi(t, 'spaventato'));
  const dF = (x, y) => Math.max(Math.abs(x + sz / 2 - fo.x - (fo.size || 1) / 2), Math.abs(y + sz / 2 - fo.y - (fo.size || 1) / 2));
  const d0 = fo ? dF(t.x, t.y) : 0;
  const ok = (x, y) => (MV.vola || MV.scava || !onProp(x, y, sz)) && areaClear(x, y, sz) && !nemico(x, y) && (!fo || dF(x, y) >= d0 - 1e-6);   // volando passa sopra gli oggetti (non i muri)
  // quanto costa entrare in una casella: 2 passi nel terreno difficile e nello spazio di un'altra creatura
  // volando o scavando il terreno difficile (a terra) non costa di più
  const terr = (x, y) => !MV.vola && !MV.scava && suTerreno(x, y, sz), occ = (x, y) => sp && !MV.scava && altri.some(o => sopra(o, x, y, sz));
  const cost = (x, y) => (terr(x, y) || occ(x, y) ? 2 : 1);
  const { dist, prev } = stepField(t.x, t.y, sz, passi, ok, null, cost);
  // ci si può fermare solo dove non c'è nessuno (vivo)
  const libera = (x, y) => !altri.some(o => sopra(o, x, y, sz));
  return { dist, prev, libera, ok, sz, cost, terr, occ };
}
// il balzo: le caselle entro «passi» in linea retta senza muri in mezzo, dove si può stare (niente oggetti sotto)
function campoSalto(t, passi) {
  const sz = t.size || 1, altri = S.tokens.filter(o => o.id !== t.id && !o.hidden && !isDown(o)), dist = new Map();
  const ok = (x, y) => !onProp(x, y, sz) && areaClear(x, y, sz);
  for (let dx = -passi; dx <= passi; dx++) for (let dy = -passi; dy <= passi; dy++) {
    const x = t.x + dx, y = t.y + dy;
    if ((dx || dy) && ok(x, y) && !stepBlocked(t.x, t.y, x, y, sz)) dist.set(x + ',' + y, Math.max(Math.abs(dx), Math.abs(dy)));
  }
  return { dist, prev: new Map(), libera: (x, y) => !altri.some(o => sopra(o, x, y, sz)), ok, sz };
}
// percorso fino alla casella (caselle dal primo passo all'arrivo), o null se non ci arriva.
// Di percorsi lunghi uguali (in passi) ce ne sono tanti: si sceglie quello più vicino alla linea dritta
// dalla pedina all'arrivo (a pari merito: senza cambiare direzione), così non fa zig-zag strani.
function percorso(x, y) {
  const f = MV.f, t = MV.t, k = x + ',' + y;
  if (MV.salto) return f.dist.has(k) && f.libera(x, y) ? [[x, y]] : null;   // balzo: dritto all'arrivo
  if (!f.dist.has(k) || (x === t.x && y === t.y) || !f.libera(x, y)) return null;
  const lx = x - t.x, ly = y - t.y, L = Math.hypot(lx, ly) || 1;
  const scarto = (cx, cy) => Math.abs((cx - t.x) * ly - (cy - t.y) * lx) / L;   // distanza dalla linea dritta
  const out = [[x, y]];
  let cx = x, cy = y, dir = null;
  for (let d = f.dist.get(k); d > 0;) {
    const pd = d - (f.cost ? f.cost(cx, cy) : 1);       // entrare in questa casella è costato 1 o 2 passi
    let best = null, bv = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (f.dist.get(nx + ',' + ny) !== pd || stepBlocked(nx, ny, cx, cy, f.sz)) continue;
      const v = scarto(nx, ny) + (dir && (dir[0] !== dx || dir[1] !== dy) ? .01 : 0);
      if (v < bv) { bv = v; best = [nx, ny, dx, dy]; }
    }
    if (!best) return null;
    cx = best[0]; cy = best[1]; dir = [best[2], best[3]]; d = pd;
    if (d > 0) out.unshift([cx, cy]);
  }
  return out;
}
// si può andare dritti da a a b? niente muri sulla linea, e ogni casella che attraversa è percorribile
function dritto(a, b) {
  const f = MV.f;
  if (stepBlocked(a[0], a[1], b[0], b[1], f.sz)) return false;
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4);
  for (let i = 1; i < n; i++) {
    const px = a[0] + (b[0] - a[0]) * i / n, py = a[1] + (b[1] - a[1]) * i / n;
    // la pedina occupa le caselle che tocca: con le coordinate non intere si controllano entrambe
    for (const cx of new Set([Math.floor(px + 1e-6), Math.ceil(px - 1e-6)])) for (const cy of new Set([Math.floor(py + 1e-6), Math.ceil(py - 1e-6)])) {
      if (!f.ok(cx, cy) || (f.cost && f.cost(cx, cy) > 1 && !(cx === b[0] && cy === b[1]))) return false;
    }
  }
  return true;
}
// le tappe da mandare al server: solo gli angoli veri. Si cammina dritti finché si può (niente muri, oggetti
// o nemici sulla linea) e si gira solo dove serve; al massimo 20 tappe
function angoli(cells, da) {
  const pts = [da].concat(cells), via = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !dritto(pts[i], pts[j])) j--;
    if (j < pts.length - 1) via.push(pts[j]);
    i = j;
  }
  return via.slice(0, 20);
}
// il tracciato da disegnare (pallini): partenza, angoli, arrivo
export function tracciato(cells) {
  const da = [MV.t.x, MV.t.y];
  return [da].concat(angoli(cells, da), [cells[cells.length - 1]]);
}

/* ---------- avvio e fine ---------- */
// t: la pedina, metriRimasti: quanto può ancora muoversi, fatto(m): metri usati quando si sposta
// opz.vola: volando (creature): passa sopra gli oggetti e il terreno difficile; opz.scava: scavando passa sotto oggetti,
// creature e terreno difficile (ci si ferma solo dove non c'è nessuno); opz.modo: la scritta del banner («volando»)
// opz.salto { m, costo }: un balzo (creature): atterra dove vuole entro m metri in linea retta, sopra oggetti e creature
// (non attraverso i muri); costa «costo» metri di movimento, che devono restare
export function avviaMuovi(t, metriRimasti, fatto, opz) {
  fineMuovi();
  // scegliendo Muovi mentre si mira un attacco o un'area, la mira si annulla (come con Esc): niente si consuma
  if (hooks.fineMira) hooks.fineMira();
  if (hooks.fineArea) hooks.fineArea();
  MV.vola = !!(opz && opz.vola); MV.scava = !!(opz && opz.scava); MV.salto = (opz && opz.salto) || null;
  if (MV.salto) {
    if (metriRimasti < MV.salto.costo) { toast('Per il balzo servono ' + metri(MV.salto.costo) + ' di movimento: ne restano ' + metri(Math.max(0, metriRimasti)), true); return false; }
    MV.on = true; MV.t = t; MV.fatto = fatto; MV.f = campoSalto(t, Math.floor(MV.salto.m / 1.5 + 1e-6)); MV.cur = null;
    document.body.classList.add('muovi');
    let b = $('mvBanner');
    if (!b) { b = document.createElement('div'); b.id = 'mvBanner'; document.body.appendChild(b); }
    b.innerHTML = (opz.modo || 'Balzo') + ': scegli dove atterra · fino a <b>' + metri(MV.salto.m) + '</b> (costa ' + metri(MV.salto.costo) + ' di movimento) <span class="small">· Esc per annullare</span> <button class="cbIcon" title="Annulla">✕</button>';
    b.querySelector('button').onclick = fineMuovi; b.hidden = false;
    disegna2D();
    if (hooks.muovi3D) hooks.muovi3D(MV);
    return true;
  }
  const passi = Math.floor(metriRimasti / 1.5 + 1e-6);
  if (passi < 1) { toast('Non ti restano metri di movimento in questo turno', true); return false; }
  MV.on = true; MV.t = t; MV.passi = passi; MV.fatto = fatto; MV.f = campo(t, passi); MV.cur = null;
  document.body.classList.add('muovi');
  let b = $('mvBanner');
  if (!b) { b = document.createElement('div'); b.id = 'mvBanner'; document.body.appendChild(b); }
  const paura = spaventatoAttivo(t) && fonteDi(t, 'spaventato') ? (S.tokens.find(o => o.id === fonteDi(t, 'spaventato')) || {}).name : '';
  b.innerHTML = 'Muovi' + (opz && opz.modo ? ' ' + opz.modo.toLowerCase() : '') + ': scegli la casella · ti restano <b>' + metri(passi * 1.5) + '</b>' + (paura ? ' <span class="small">· Spaventato: non ti avvicini a ' + paura.replace(/[<>&]/g, '') + '</span>' : '') + ' <span class="small">· Esc per annullare</span> <button class="cbIcon" title="Annulla">✕</button>';
  b.querySelector('button').onclick = fineMuovi; b.hidden = false;
  disegna2D();
  if (hooks.muovi3D) hooks.muovi3D(MV);
  return true;
}
on('fineCombattimento', () => fineMuovi());
export function fineMuovi() {
  if (!MV.on) return;
  MV.on = false; MV.cur = null; MV.salto = null;
  document.body.classList.remove('muovi');
  const b = $('mvBanner'); if (b) b.hidden = true;
  const sv = $('arrows'); if (sv) sv.querySelectorAll('.muovi, .live').forEach(x => x.remove());
  if (hooks.muovi3D) hooks.muovi3D(null);
}
// passando sopra una casella: il percorso (2D: freccia con i metri; 3D: lo disegna vista3d)
export function passaSopra(x, y) {
  if (!MV.on) return null;
  const c = percorso(x, y), key = x + ',' + y + '|' + !!c;
  if (MV.cur === key) return c;
  MV.cur = key;
  const sv = $('arrows'); if (sv) sv.querySelectorAll('.live').forEach(e => e.remove());
  if (c && sv && !S.mode3d) pallini2D(sv, tracciato(c), MV.t.size || 1, MV.f.dist.get(x + ',' + y) * 1.5, perche(c));
  return c;
}
// clic sulla casella: si va (true se ci va)
export function scegli(x, y) {
  if (!MV.on) return false;
  const c = percorso(x, y);
  if (!c) { toast(MV.f.dist.has(x + ',' + y) ? 'La casella è occupata' : MV.salto ? 'Il balzo non arriva lì (o c\'è un muro in mezzo)' : 'Lì non ci arrivi con il movimento che ti resta', true); return false; }
  const t = MV.t, via = MV.salto ? [] : angoli(c, [t.x, t.y]), m = MV.salto ? MV.salto.costo : MV.f.dist.get(x + ',' + y) * 1.5, fatto = MV.fatto;
  fineMuovi();
  moveTo(t, x, y, true, via, true).then(() => { if (fatto) fatto(m); }).catch(er => { if (!er.annullato) toast(er.message || 'Spostamento non salvato, riprova', true); });
  return true;
}

// il perché dei metri in più lungo il percorso c: «terreno difficile +3 m · spazio di un'altra creatura +1,5 m»
export function perche(c) {
  const f = MV.f; if (!c || MV.salto || !f.cost) return '';
  let t = 0, o = 0;
  c.forEach(([x, y]) => { if (f.terr(x, y)) t++; else if (f.occ(x, y)) o++; });
  return [t ? 'terreno difficile +' + metri(t * 1.5) : '', o ? 'spazio di un\'altra creatura +' + metri(o * 1.5) : ''].filter(Boolean).join(' · ');
}
// percorso a pallini bianchi (come in Baldur's Gate 3), un anello sulla casella d'arrivo e i metri
export function puntiPercorso(cells, passo) {
  const out = [];
  for (let i = 1; i < cells.length; i++) {
    const [ax, ay] = cells[i - 1], [bx, by] = cells[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / passo));
    for (let j = i === 1 ? 1 : 0; j < n; j++) out.push([ax + (bx - ax) * j / n, ay + (by - ay) * j / n]);
  }
  return out;
}
function pallini2D(sv, cells, sz, m, nota) {
  const g = grid(), h = sz / 2, grp = svgEl(sv, 'g', { class: 'live' }), P = ([x, y]) => [g.ox + (x + h) * g.size, g.oy + (y + h) * g.size];
  const r = Math.max(2.5, g.size * .07);
  puntiPercorso(cells, .3).forEach(p => { const [cx, cy] = P(p); svgEl(grp, 'circle', { cx, cy, r: r + 1.2, fill: 'rgba(0,0,0,.45)' }); svgEl(grp, 'circle', { cx, cy, r, fill: '#fff' }); });
  const [ex, ey] = P(cells[cells.length - 1]);
  svgEl(grp, 'circle', { cx: ex, cy: ey, r: g.size * sz * .36, fill: 'none', stroke: '#fff', 'stroke-width': Math.max(2, g.size * .05), opacity: .9 });
  const fs = Math.max(12, g.size * .3), t = svgEl(grp, 'text', { x: ex, y: ey - g.size * sz * .5, 'text-anchor': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 800, 'font-family': 'Inter, sans-serif', stroke: '#000', 'stroke-width': 3, 'paint-order': 'stroke' });
  t.textContent = metri(m);
  if (nota) {   // il perché dei metri in più, sotto la cifra, in arancione
    const n = svgEl(grp, 'text', { x: ex, y: ey + g.size * sz * .5 + fs * .9, 'text-anchor': 'middle', fill: '#ffb35c', 'font-size': Math.max(11, fs * .62), 'font-weight': 700, 'font-family': 'Inter, sans-serif', stroke: '#000', 'stroke-width': 3, 'paint-order': 'stroke', class: 'mvPerche' });
    n.textContent = nota;
  }
}

/* ---------- 2D: caselle colorate e clic sulla mappa ---------- */
// le caselle che la pedina può occupare arrivando (una creatura Grande ne copre 2×2: si colorano tutte, una volta sola,
// senza quadrati sovrapposti)
export function caselleRaggiunte(mv) {
  const sz = mv.t.size || 1, set = new Set();
  mv.f.dist.forEach((d, k) => {
    const [x, y] = k.split(',').map(Number);
    if (!d || !mv.f.libera(x, y)) return;
    for (let i = 0; i < sz; i++) for (let j = 0; j < sz; j++) set.add((x + i) + ',' + (y + j));
  });
  return [...set].map(k => k.split(',').map(Number));
}
function disegna2D() {
  const sv = $('arrows'); if (!sv) return;
  sv.querySelectorAll('.muovi').forEach(x => x.remove());
  const g = grid(), grp = svgEl(sv, 'g', { class: 'muovi' });
  caselleRaggiunte(MV).forEach(([x, y]) => {
    svgEl(grp, 'rect', { x: g.ox + x * g.size + 2, y: g.oy + y * g.size + 2, width: g.size - 4, height: g.size - 4, rx: 4, fill: 'rgba(255,200,87,.16)', stroke: 'rgba(255,200,87,.45)', 'stroke-width': 1.5 });
  });
}
const cella = e => { const p = toWorld(e), g = grid(), sz = MV.t.size || 1; return [Math.floor((p.x - g.ox) / g.size - (sz - 1) / 2), Math.floor((p.y - g.oy) / g.size - (sz - 1) / 2)]; };
const vp = $('viewport');
if (vp) {
  vp.addEventListener('pointermove', e => { if (MV.on && !S.mode3d) { const [x, y] = cella(e); passaSopra(x, y); } });
  vp.addEventListener('pointerdown', e => {
    if (!MV.on || S.mode3d || e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const [x, y] = cella(e); scegli(x, y);
  }, true);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && MV.on) { e.stopPropagation(); fineMuovi(); } }, true);

// Prono (regola «Prono: rialzarsi e strisciare», regoleauto.js): con «Muovi» chi è a terra si rialza spendendo metà
// della sua velocità; se i metri rimasti non bastano striscia, e ogni metro costa il doppio. Restituisce i metri da
// dare a avviaMuovi e quanto costa ogni metro (plancia.js per i giocatori, barramaster.js per i mostri del Master).
// vel = velocità del turno, usati = metri già spesi, togliProno(): toglie la condizione dalla pedina
export function proneMuovi(vel, usati, togliProno) {
  const meta = Math.ceil(vel / 2 / 1.5) * 1.5, resta = vel - usati;
  if (vel > 0 && resta >= meta) { togliProno(); return { resta: resta - meta, costo: 1, spesi: meta, msg: 'Ti rialzi: metà del movimento (' + String(meta).replace('.', ',') + ' m)' }; }
  return { resta: resta / 2, costo: 2, spesi: 0, msg: 'Non ti resta abbastanza movimento per rialzarti: strisci (ogni metro costa il doppio)' };
}
