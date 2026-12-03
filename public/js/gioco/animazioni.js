// Animazioni del tavolo (blocco 17). Si spengono con «✨ Animazioni» nel menu Mostra/nascondi (vale solo per chi lo sceglie).
//  - numeri dei danni: quando i PF di una pedina cambiano, sopra di lei compare «−7» (rosso) o «+5» (verde);
//    se va a terra, una scossa e «A terra!». Dove i PF non si vedono (mostri per i giocatori) resta solo «A terra!».
//  - pedine che camminano (2D): quando una pedina cambia casella, gli altri la vedono fare la strada vera,
//    casella per casella, girando intorno ai muri (stesso percorso del 3D); senza strada scivola dritta.
import { S, grid, hooks } from './stato.js';
import { view } from './barre.js';
import { pathBetween } from './percorso.js';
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

/* ---------- pedine che camminano (2D) ---------- */
const MAX_WALK = 30;          // oltre: salto diretto
// el: elemento della pedina, già messo nella casella nuova; from/to: caselle. Ritorna true se ha animato.
export function walk2D(el, t, from, to) {
  el.getAnimations().forEach(a => a.cancel());
  if (!animOn()) return false;
  const sz = t.size || 1, far = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
  if (far > MAX_WALK) return false;
  // da dove arriva non si vede (nebbia): niente animazione, non si rivela la strada
  if (!areaVisible(from[0], from[1], sz)) return false;
  const path = pathBetween(from, to, sz, Math.min(MAX_WALK + 10, far * 3 + 6));
  const g = grid();
  if (!path || path.length < 2) {                           // nessuna strada: scivola dritta
    el.animate([{ transform: `translate(${(from[0] - to[0]) * g.size}px,${(from[1] - to[1]) * g.size}px)` }, { transform: 'none' }],
      { duration: 250, easing: 'ease-out' });
    return true;
  }
  const steps = path.length - 1, per = Math.max(45, Math.min(110, 900 / steps));
  const frames = path.map(([x, y], i) => {
    const lift = i === 0 || i === steps ? 1 : 1.08;
    return { transform: `translate(${(x - to[0]) * g.size}px,${(y - to[1]) * g.size}px) scale(${lift})`, offset: i / steps };
  });
  el.classList.add('walking');
  const a = el.animate(frames, { duration: per * steps, easing: 'linear' });
  const end = () => el.classList.remove('walking');
  a.onfinish = end; a.oncancel = end;
  return true;
}
