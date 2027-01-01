// Mira delle azioni ad area delle creature (soffi, esplosioni, emanazioni…) dalla barra del Master (barramaster.js).
// La figura (disegni.js: cono, linea, sfera, cilindro, cubo, emanazione) segue il mouse, in 2D e in 3D:
//   cono e linea partono dal bordo della creatura verso il mouse; sfera e cilindro si centrano sul mouse (non oltre la
//   distanza scritta nella scheda, «entro 36 m»); cubo davanti alla creatura; l'emanazione sta ferma sulla creatura.
// Le pedine dentro si illuminano mentre si mira (come per le aree disegnate). Un clic conferma: chi è dentro diventa
// il bersaglio (poi il Master può ancora togliere o aggiungere), e l'area resta sulla mappa per tutti qualche secondo,
// con l'effetto del tipo di danno (fuoco, gelo, fulmine…). Esc o tasto destro: annulla.
// Mentre si mira l'area è un disegno solo locale (id «__mira», con scadenza: niente lampo da area nuova).
import { $, S, grid, sp, toast, hooks, on } from './stato.js';
import { toWorld } from './camera.js';
import { areaGeom, setDrawsData, setMira } from './disegni.js';
import { tokensIn, FX } from './effetti.js';
import { db, doc, collection, setDoc, deleteDoc } from '../firebase.js';
import { auto } from './regoleauto.js';

const AM = { on: false };
const FX_DI = { fuoco: 'fuoco', freddo: 'gelo', fulmine: 'fulmine', necrotici: 'necrotico', acido: 'acido', veleno: 'veleno', tuono: 'tuono', radiosi: 'radioso', forza: 'forza', psichici: 'psichico' };
export const areaAttiva = () => AM.on;

// t: la creatura; f: { shape, size, w, gitt } (azionimostri.forma); tipo: tipo di danno; fatto(ids) alla conferma
export function avviaArea(t, f, tipo, nomeAz, fatto) {
  fineArea();
  const k = FX_DI[String(tipo || '').toLowerCase()];
  Object.assign(AM, { on: true, t, f, fx: FX[k] ? k : '', nome: nomeAz, fatto, d: null, p: null, raf: 0 });
  document.body.classList.add('miraArea');
  let b = $('attMira');
  if (!b) { b = document.createElement('div'); b.id = 'attMira'; document.body.appendChild(b); }
  b.hidden = false;
  b.classList.remove('tsBox');
  b.innerHTML = '<b></b>: ' + (f.shape === 'emanazione' ? 'clic per confermare' : 'punta con il mouse, clic per confermare') + ' <span class="small">· Esc per annullare</span> <span class="amGitt small"></span> <button class="cbIcon" title="Annulla">✕</button>';
  b.querySelector('b').textContent = nomeAz;
  b.querySelector('button').onclick = fineArea;
  if (f.shape === 'emanazione') aggiorna(null);
}
on('fineCombattimento', () => { if (AM.on) fineArea(); });
hooks.fineArea = () => fineArea();      // Muovi annulla la mira dell'area (movimento.js)
export function fineArea() {
  if (!AM.on) return;
  AM.on = false; cancelAnimationFrame(AM.raf);
  document.body.classList.remove('miraArea');
  const b = $('attMira'); if (b) b.hidden = true;
  togliAnteprima();
}
function togliAnteprima() {
  if (AM.ema) setDrawsData((S.draws || []).filter(d => d.id !== '__mira'));
  else setMira(null);
  AM.ema = false;
}
// la figura per un punto della mappa (pixel)
function figura(p) {
  const t = AM.t, f = AM.f, g = grid(), half = (t.size || 1) / 2, unit = g.size / 1.5;
  const cx = g.ox + (t.x + half) * g.size, cy = g.oy + (t.y + half) * g.size;
  const d = { id: '__mira', kind: 'area', shape: f.shape, size: f.size, color: '#ff9a4a', by: S.user.uid, ts: Date.now(), exp: Date.now() + 3600e3 };
  if (AM.fx) d.fx = AM.fx;
  if (f.shape === 'emanazione') return Object.assign(d, { x: cx, y: cy, ang: 0, tok: t.id, r0: half * g.size });
  if (!p) return null;
  const ang = Math.atan2(p.y - cy, p.x - cx);
  if (f.shape === 'sfera' || f.shape === 'cilindro') {
    let x = p.x, y = p.y; const max = (f.gitt || 0) * unit + half * g.size, dd = Math.hypot(x - cx, y - cy);
    const oltre = f.gitt && dd > max;
    if (oltre) { x = cx + (x - cx) * max / dd; y = cy + (y - cy) * max / dd; }
    gittataVista(f.gitt, oltre);
    return Object.assign(d, { x, y, ang: 0 });
  }
  // cono, linea, cubo: dal bordo della creatura verso il mouse
  const r = half * g.size;
  return Object.assign(d, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, ang, w: f.w || 1.5 });
}
// gittata (regola «Gittata degli incantesimi»): oltre, l'area si ferma al limite e il banner lo dice
function gittataVista(g, oltre) {
  const e = document.querySelector('#attMira .amGitt'); if (!e) return;
  const on = g && auto('gittataInc');
  e.textContent = on ? '· gittata ' + String(g).replace('.', ',') + ' m' + (oltre ? ': oltre, si ferma al limite' : '') : '';
  e.classList.toggle('oltre', !!(on && oltre));
}
function aggiorna(p) {
  const d = figura(p); if (!d) return;
  AM.d = d;
  // l'emanazione non si muove (una volta sola, anche in 3D sulla creatura); le altre seguono il mouse: anteprima leggera
  if (d.shape === 'emanazione') { AM.ema = true; setDrawsData((S.draws || []).filter(x => x.id !== '__mira').concat([d])); }
  else setMira(d);
}
// il punto della mappa sotto il mouse: in 3D dal pavimento (vista3d.js), in 2D dalla camera
const punto = e => (S.mode3d ? (hooks.punto3D && hooks.punto3D(e)) : toWorld(e));
document.addEventListener('pointermove', e => {
  if (!AM.on || AM.f.shape === 'emanazione') return;
  if (!e.target.closest || !e.target.closest('#viewport')) return;
  const p = punto(e); if (!p) return;
  AM.p = p;
  if (!AM.raf) AM.raf = requestAnimationFrame(() => { AM.raf = 0; if (AM.on && AM.p) aggiorna(AM.p); });
}, true);
document.addEventListener('pointerdown', e => {
  if (!AM.on) return;
  if (!e.target.closest || !e.target.closest('#viewport')) return;
  e.stopPropagation(); e.preventDefault();
  if (e.button === 2) return fineArea();
  if (e.button !== 0) return;
  if (AM.f.shape !== 'emanazione') { const p = punto(e); if (p) aggiorna(p); }
  conferma();
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && AM.on) { e.stopPropagation(); fineArea(); } }, true);
document.addEventListener('contextmenu', e => { if (AM.on && e.target.closest && e.target.closest('#viewport')) e.preventDefault(); }, true);

function conferma() {
  const d = AM.d; if (!d) return toast('Punta l\'area sulla mappa', true);
  const ids = tokensIn(areaGeom(d), S.tokens, grid(), AM.t.id).map(t => t.id);
  const fatto = AM.fatto, chi = AM.t && AM.t.id;
  fineArea();
  // l'area resta qualche secondo per tutti (con l'effetto), poi sparisce da sola
  const data = { by: S.user.uid, color: d.color, kind: 'area', ts: Date.now(), shape: d.shape, x: Math.round(d.x), y: Math.round(d.y), ang: Math.round(d.ang * 1000) / 1000, size: d.size, exp: Date.now() + 8000 };
  if (d.shape === 'linea') data.w = d.w;
  if (d.tok) { data.tok = d.tok; data.r0 = Math.round(d.r0); }
  if (chi) data.da = chi;          // chi la lancia: in 3D fa il gesto dell'incantesimo ad area
  if (d.fx) data.fx = d.fx;
  const r = doc(collection(db, ...sp('draws')));
  setDoc(r, data).then(() => setTimeout(() => deleteDoc(r).catch(() => {}), 8500)).catch(() => {});
  if (fatto) fatto(ids);
}
