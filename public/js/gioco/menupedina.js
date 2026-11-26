// Menu della pedina (tasto destro sulla pedina, in 2D e in 3D). Per ora contiene le condizioni;
// qui andranno anche le altre azioni rapide sulla pedina.
// Lo apre il Master su qualsiasi pedina, il giocatore solo sulla propria.
import { $, S, isGm, hooks, esc } from './stato.js';
import { renderCondEd, condList } from './condizioni.js';

const menu = $('tokMenu');
let curId = null, open = { conds: true };

export function openTokMenu(id, clientX, clientY) {
  const t = S.tokens.find(x => x.id === id);
  if (!t || !(isGm() || t.owner === S.user.uid)) return;
  curId = id;
  render();
  menu.hidden = false;
  // dentro lo schermo
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(clientX, window.innerWidth - r.width - 6)) + 'px';
  menu.style.top = Math.max(6, Math.min(clientY, window.innerHeight - r.height - 6)) + 'px';
}
export function closeTokMenu() { menu.hidden = true; curId = null; }
hooks.tokMenu = openTokMenu;

function render() {
  const t = S.tokens.find(x => x.id === curId);
  if (!t) return closeTokMenu();
  const n = condList(t).length;
  menu.innerHTML = '<div class="tmHead"><b></b><button class="cbIcon" id="tmClose" title="Chiudi">✕</button></div>' +
    '<div class="tmItem" id="tmConds">🩹 Condizioni' + (n ? ' <span class="tmCount">' + n + '</span>' : '') + '<span class="tmArrow">' + (open.conds ? '▾' : '▸') + '</span></div>' +
    '<div id="tmCondBox"' + (open.conds ? '' : ' hidden') + '></div>';
  menu.querySelector('.tmHead b').textContent = t.name;
  menu.querySelector('#tmClose').onclick = closeTokMenu;
  menu.querySelector('#tmConds').onclick = () => { open.conds = !open.conds; render(); };
  if (open.conds) renderCondEd(menu.querySelector('#tmCondBox'), t, f => hooks.changeTok(t.id, f));
}
// si aggiorna se la pedina cambia (anche da un altro giocatore o dal Master)
export function refreshTokMenu() { if (!menu.hidden && curId) { if (!menu.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') render(); } }

document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target)) closeTokMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeTokMenu(); });
menu.addEventListener('contextmenu', e => e.preventDefault());
