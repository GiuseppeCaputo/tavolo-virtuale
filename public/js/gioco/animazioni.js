// Animazioni del tavolo (blocco 17). Si spengono con «✨ Animazioni» nel menu Mostra/nascondi (vale solo per chi lo sceglie).
// Solo animazioni che vedono tutti e che dicono qualcosa al tavolo:
//  - pedine che si spostano (2D): gli altri le vedono scivolare in linea retta (chi trascina no: è già lì);
//  - pedine che compaiono (messe sulla mappa, rivelate) e che svaniscono (eliminate, nascoste);
//  - inizio del turno: «È il tuo turno!» in alto a chi tocca;
//  - nebbia che sfuma quando il Master svela o copre una zona (disegnata in nebbia.js);
//  - cambio di scena in dissolvenza per i giocatori;
//  - critici: il riquadro del tiro brilla d'oro con un 20 naturale, di rosso con un 1 (solo CSS, in dadi.js le classi).
// Provati e tolti (4 dicembre): numeri dei danni e delle cure sopra le pedine, anello sotto la pedina di turno.
import { $, S, grid, on, isGm } from './stato.js';
import { view } from './barre.js';
import { areaVisible } from './nebbia.js';

// kind: 'fx' (effetti animati delle aree), 'fire' (fiamme e luci che tremolano in 3D); senza: tutte le altre
export const animOn = kind => view.anim && (kind === 'fx' ? view.animFx : kind === 'fire' ? view.animFire : kind === 'cond' ? view.animCond : kind === 'condMod' ? view.animCondMod : true);

/* ---------- pedine che compaiono e svaniscono ---------- */
// niente animazioni mentre una scena si carica (le pedine arrivano tutte insieme)
let sceneT = 0, sceneOf = null;
export function sceneSettled() {
  if (sceneOf !== S.scene) { sceneOf = S.scene; sceneT = Date.now(); }
  return Date.now() - sceneT > 1500;
}
export function tokAppear(el) {
  if (!animOn() || !sceneSettled()) return;
  el.animate([{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.08)', offset: .7 }, { opacity: 1, transform: 'none' }],
    { duration: 380, easing: 'ease-out' });
}
// la pedina non c'è più: svanisce. Se ricompare subito (per esempio mentre diventa nascosta) torna come prima.
export function tokGone(el) {
  if (!animOn() || !sceneSettled()) { el.remove(); return; }
  if (el.classList.contains('gone')) return;
  el.classList.add('gone');
  setTimeout(() => { if (el.classList.contains('gone')) el.remove(); }, 600);
}

/* ---------- inizio del turno ---------- */
let lastTurn = '';
on('turno', () => {
  const ids = S.turnToks ? [...S.turnToks] : [], key = ids.join(',');
  if (!key || key === lastTurn) { lastTurn = key; return; }
  lastTurn = key;
  if (!animOn()) return;
  // a chi tocca: un avviso in alto per un momento
  if (!isGm() && ids.some(id => { const t = S.tokens.find(k => k.id === id); return t && t.owner === S.user.uid; })) {
    const b = document.createElement('div'); b.className = 'turnBanner'; b.textContent = 'È il tuo turno!';
    b.addEventListener('animationend', () => b.remove());
    $('viewport').appendChild(b);
  }
});

/* ---------- nebbia che sfuma: in nebbia.js (ogni casella svelata o coperta sfuma da sola) ---------- */

/* ---------- cambio di scena (giocatori) ---------- */
let shownScene = null;
on('scena', () => {
  const prev = shownScene; shownScene = S.scene;
  if (isGm() || !prev || prev === S.scene || !animOn()) return;
  const f = document.createElement('div'); f.className = 'sceneFade';
  f.addEventListener('animationend', () => f.remove());
  $('viewport').appendChild(f);
});

/* ---------- pedine che si spostano (2D) ---------- */
// In linea retta dal punto di partenza a quello d'arrivo (niente percorsi: in 2D si capisce meglio così).
// el: elemento della pedina, già messo nella casella nuova; from/to: caselle. Ritorna true se ha animato.
// via = tappe del percorso tracciato (vedi pedine.js): la pedina passa da una all'altra
// Passo delle pedine, uguale in 2D e in 3D (vista3d.js): costante, 3 caselle al secondo; uno spostamento lunghissimo
// non dura più di 8 secondi (va più svelto). Così chi guarda in 2D e chi guarda in 3D vede arrivare la pedina insieme.
export const PASSO_MS = 1000 / 3, MAX_PASSO = 8000;
export const durataPasso = caselle => Math.min(MAX_PASSO, Math.max(250, caselle * PASSO_MS));
export function walk2D(el, t, from, to, via) {
  el.getAnimations().forEach(a => a.cancel());
  if (!animOn()) return false;
  // da dove arriva non si vede (nebbia): niente animazione, non si rivela da dove viene
  if (!areaVisible(from[0], from[1], t.size || 1)) return false;
  const g = grid(), tr = (p, k) => `translate(${(p[0] - to[0]) * g.size}px,${(p[1] - to[1]) * g.size}px)` + (k ? ' scale(1.06)' : '');
  el.classList.add('walking');
  // a passo costante lungo i tratti (in linea retta: un tratto solo); le tappe arrivano quando tocca a loro
  const pts = [from].concat(via || [], [to]), len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = len[len.length - 1] || 1;
  const a = el.animate(pts.map((p, i) => ({ transform: i === pts.length - 1 ? 'none' : tr(p, i > 0), offset: len[i] / L })),
    { duration: durataPasso(L), easing: 'linear' });
  const end = () => el.classList.remove('walking');
  a.onfinish = end; a.oncancel = end;
  return true;
}
