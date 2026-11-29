// Menu della pedina (tasto destro sulla pedina, in 2D e in 3D): un elenco di categorie; cliccandone una
// si apre accanto il suo sottomenu. Ci sono «Scheda del personaggio», «Condizioni», «Tiri contro la morte» e «Gruppo» (Master);
// qui andranno le altre azioni rapide.
// Lo apre il Master su qualsiasi pedina, il giocatore solo sulla propria.
import { $, S, isGm, hooks } from './stato.js';
import { renderCondEd, condList } from './condizioni.js';
import { renderDsEd, dsCount } from './tirimorte.js';

const menu = $('tokMenu'), sub = $('tokSub');
let curId = null, curSub = '';

// categorie del menu: etichetta, conteggio (facoltativo) e contenuto del sottomenu;
// oppure una voce «azione» (act) che fa subito qualcosa e chiude il menu; show = quando compare
const CATS = [
  { id: 'sheet', label: '📜 Scheda del personaggio', show: t => !t.mon, act: t => hooks.openCharSheet && hooks.openCharSheet(t.id) },
  { id: 'conds', label: '🩹 Condizioni', count: t => condList(t).length, fill: (box, t) => renderCondEd(box, t, f => hooks.changeTok(t.id, f)) },
  { id: 'ds', label: '💀 Tiri contro la morte', count: dsCount, fill: (box, t) => renderDsEd(box, t, f => hooks.changeTok(t.id, f)) },
  // gruppo: il Master unisce pedine che si muovono insieme (anche una minuscola sopra una grande, «in spalla»)
  { id: 'dup', label: '⧉ Duplica', show: () => isGm(), act: t => hooks.dupTok && hooks.dupTok(t.id) },
  { id: 'del', label: '🗑 Elimina', show: () => isGm(), act: t => hooks.delTok && hooks.delTok(t.id) },
  { id: 'grp', label: '🔗 Gruppo', show: () => isGm(), count: t => t.grp ? S.tokens.filter(x => x.grp === t.grp).length : 0, fill: (box, t) => hooks.groupEd(box, t) },
];

export function openTokMenu(id, clientX, clientY) {
  const t = S.tokens.find(x => x.id === id);
  if (!t || !(isGm() || t.owner === S.user.uid)) return;
  curId = id; curSub = '';
  renderMenu();
  sub.hidden = true;
  menu.hidden = false;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(clientX, window.innerWidth - r.width - 6)) + 'px';
  menu.style.top = Math.max(6, Math.min(clientY, window.innerHeight - r.height - 6)) + 'px';
}
export function closeTokMenu() { menu.hidden = true; sub.hidden = true; curId = null; curSub = ''; }
hooks.tokMenu = openTokMenu;

function renderMenu() {
  const t = S.tokens.find(x => x.id === curId);
  if (!t) return closeTokMenu();
  menu.innerHTML = '<div class="tmHead"></div>' + CATS.filter(c => !c.show || c.show(t)).map(c => {
    const n = c.count ? c.count(t) : 0;
    return '<div class="tmItem' + (curSub === c.id ? ' on' : '') + '" data-cat="' + c.id + '">' + c.label + (n ? ' <span class="tmCount">' + n + '</span>' : '') + (c.act ? '' : '<span class="tmArrow">▸</span>') + '</div>';
  }).join('');
  menu.querySelector('.tmHead').textContent = t.name;
  menu.querySelectorAll('.tmItem').forEach(it => it.onclick = () => {
    const c = CATS.find(x => x.id === it.dataset.cat);
    if (c && c.act) { const tt = S.tokens.find(x => x.id === curId); closeTokMenu(); if (tt) c.act(tt); return; }
    curSub = curSub === it.dataset.cat ? '' : it.dataset.cat;
    renderMenu(); renderSub();
  });
}
function renderSub() {
  const t = S.tokens.find(x => x.id === curId), cat = CATS.find(c => c.id === curSub);
  if (!t || !cat) { sub.hidden = true; return; }
  sub.innerHTML = '<div class="tmHead">' + cat.label + '</div><div class="tmSubBody"></div>';
  cat.fill(sub.querySelector('.tmSubBody'), t);
  sub.hidden = false;
  // accanto alla voce: a destra del menu, oppure a sinistra se non c'è spazio
  const item = menu.querySelector('.tmItem[data-cat="' + curSub + '"]'), mr = menu.getBoundingClientRect(), ir = item.getBoundingClientRect(), sr = sub.getBoundingClientRect();
  const left = mr.right + 4 + sr.width <= window.innerWidth - 6 ? mr.right + 4 : Math.max(6, mr.left - 4 - sr.width);
  sub.style.left = left + 'px';
  sub.style.top = Math.max(6, Math.min(ir.top - 6, window.innerHeight - sr.height - 6)) + 'px';
}
// si aggiorna se la pedina cambia (anche da un altro giocatore o dal Master)
export function refreshTokMenu() {
  if (menu.hidden || !curId) return;
  if (!S.tokens.some(x => x.id === curId)) return closeTokMenu();
  renderMenu();
  if (curSub && !(sub.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON')) {
    const top = sub.style.top, left = sub.style.left;
    renderSub(); sub.style.top = top; sub.style.left = left;
  }
}

document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !sub.contains(e.target)) closeTokMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeTokMenu(); });
[menu, sub].forEach(el => el.addEventListener('contextmenu', e => e.preventDefault()));
