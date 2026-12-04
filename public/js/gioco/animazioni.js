// Animazioni del tavolo (blocco 17). Si spengono con «✨ Animazioni» nel menu Mostra/nascondi (vale solo per chi lo sceglie).
//  - numeri dei danni: quando i PF di una pedina cambiano, sopra di lei compare «−7» (rosso) o «+5» (verde);
//    se va a terra, una scossa e «A terra!». Dove i PF non si vedono (mostri per i giocatori) resta solo «A terra!».
//  - pedine che si spostano (2D): quando una pedina cambia casella, gli altri la vedono scivolare in linea retta
//    dalla casella di partenza a quella d'arrivo (chi la trascina no: è già lì).
import { S, grid, hooks } from './stato.js';
import { view } from './barre.js';
import { areaVisible } from './nebbia.js';

export const animOn = () => view.anim;

/* ---------- numeri dei danni ---------- */
// ultimo stato visto di ogni pedina della scena: PF e «a terra»
let last = {}, lastScene = null;
// chiamata dopo ogni aggiornamento delle pedine: confronta con lo stato di prima
export function noteTokens(list, isDownFn) {
  if (lastScene !== S.scene) { last = {}; lastScene = S.scene; }
  const next = {};
  list.forEach(t => {
    const hp = t.hp === undefined ? null : Number(t.hp), dn = !!isDownFn(t), p = last[t.id];
    next[t.id] = { hp, dn };
    if (!p || !animOn()) return;
    const d = hp !== null && p.hp !== null ? hp - p.hp : 0;
    if (d || (dn && !p.dn)) pop(t, d, dn && !p.dn);
  });
  last = next;
}
// numeri in volo: un clic dopo l'altro sulla stessa pedina somma il numero invece di impilarne tanti
const live = {};
function pop(t, d, fell) {
  const cur = live[t.id];
  if (cur && Date.now() - cur.t < 900 && d && Math.sign(cur.d) === Math.sign(d) && !fell) {
    cur.d += d; cur.t = Date.now(); cur.show(cur.d, false); return;
  }
  const rec = live[t.id] = { d, t: Date.now(), show: null };
  rec.show = (dd, f) => { show2D(t.id, dd, f); if (hooks.pop3D) hooks.pop3D(t.id, dd, f); };
  rec.show(d, fell);
}
function show2D(id, d, fell) {
  const layer = document.getElementById('tokens'), el = layer && layer.querySelector('.token[data-id="' + id + '"]');
  if (!el || el.offsetParent === null) return;
  const g = grid(), s = parseFloat(el.style.width) || g.size;
  let n = layer.querySelector('.dmgNum[data-id="' + id + '"]');
  if (n && !fell) n.remove();                                  // il numero aggiornato riparte da capo
  n = document.createElement('div'); n.className = 'dmgNum' + (d > 0 ? ' heal' : '') + (fell ? ' fell' : ''); n.dataset.id = id;
  n.textContent = fell ? (d ? (d > 0 ? '+' : '−') + Math.abs(d) + ' · ' : '') + 'A terra!' : (d > 0 ? '+' : '−') + Math.abs(d);
  n.style.left = (parseFloat(el.style.left) + s / 2) + 'px'; n.style.top = parseFloat(el.style.top) + 'px';
  n.style.fontSize = Math.max(12, g.size * (fell ? .3 : .42)) + 'px';
  n.addEventListener('animationend', () => n.remove());
  layer.appendChild(n);
  el.classList.remove('hit', 'healed'); void el.offsetWidth;   // la scossa riparte anche se c'era già
  el.classList.add(d > 0 ? 'healed' : 'hit');
  setTimeout(() => el.classList.remove('hit', 'healed'), 600);
}

/* ---------- pedine che si spostano (2D) ---------- */
// In linea retta dal punto di partenza a quello d'arrivo (niente percorsi: in 2D si capisce meglio così).
// el: elemento della pedina, già messo nella casella nuova; from/to: caselle. Ritorna true se ha animato.
export function walk2D(el, t, from, to) {
  el.getAnimations().forEach(a => a.cancel());
  if (!animOn()) return false;
  // da dove arriva non si vede (nebbia): niente animazione, non si rivela da dove viene
  if (!areaVisible(from[0], from[1], t.size || 1)) return false;
  const g = grid(), cells = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const dur = Math.max(200, Math.min(700, 140 + cells * 70));
  el.classList.add('walking');
  const a = el.animate([
    { transform: `translate(${(from[0] - to[0]) * g.size}px,${(from[1] - to[1]) * g.size}px)` },
    { transform: `translate(${(from[0] - to[0]) * g.size * .5}px,${(from[1] - to[1]) * g.size * .5}px) scale(1.06)`, offset: .5 },
    { transform: 'none' }], { duration: dur, easing: 'ease-in-out' });
  const end = () => el.classList.remove('walking');
  a.onfinish = end; a.oncancel = end;
  return true;
}
