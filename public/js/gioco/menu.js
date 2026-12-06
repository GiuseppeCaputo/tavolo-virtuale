// Menu degli strumenti (in alto a sinistra): Sposta, Muri e porte… diviso in gruppi che si aprono uno alla volta.
// Ogni voce ha data-tool (e facoltativi data-wt, data-label); la scelta finisce in S.tool e si avvisa con emit('strumento').
import { $, vp, S, emit } from './stato.js';
import { ic } from '../icone.js';

let lastItem = null;
export function setTool(tool, item) {
  S.tool = tool;
  S.toolOpt = item ? Object.assign({}, item.dataset) : {};
  lastItem = item || document.querySelector('#toolMenu [data-tool="' + tool + '"]');
  vp.classList.toggle('tooling', tool !== 'move');
  updateToolUI();
  emit('strumento');
}
function updateToolUI() {
  const label = lastItem ? (lastItem.dataset.label || lastItem.textContent.trim()) : 'Sposta';
  const icn = lastItem ? lastItem.dataset.ic || 'sposta' : 'sposta';
  $('toolBtn').innerHTML = ic(icn) + ' ' + label + ' ▾';
  document.querySelectorAll('#toolMenu [data-tool]').forEach(x => x.classList.toggle('on', x === lastItem));
  document.querySelectorAll('#toolMenu .mgrp').forEach(g => g.classList.toggle('active', !!(lastItem && g.contains(lastItem))));
}
const openGroup = g => document.querySelectorAll('#toolMenu .mgrp').forEach(x => x.classList.toggle('open', x.dataset.g === g));

$('toolBtn').onclick = e => {
  e.stopPropagation();
  const m = $('toolMenu');
  if (!m.classList.contains('show')) openGroup(lastItem && lastItem.closest('.mgrp') ? lastItem.closest('.mgrp').dataset.g : '');
  m.classList.toggle('show');
  fitMenu();
};
// il menu non esce dalla mappa (sul telefono la mappa è bassa): quello che non ci sta si scorre col dito
function fitMenu() {
  const m = $('toolMenu');
  if (!m.classList.contains('show')) return;
  m.style.maxHeight = '';
  const vr = document.getElementById('viewport').getBoundingClientRect(), top = m.getBoundingClientRect().top;
  m.style.maxHeight = Math.max(160, vr.bottom - top - 8) + 'px';
}
window.addEventListener('resize', fitMenu);
document.querySelectorAll('#toolMenu .mhead').forEach(h => h.onclick = e => {
  e.stopPropagation();
  const g = h.parentNode; openGroup(g.classList.contains('open') ? '' : g.dataset.g);
});
$('toolMenu').addEventListener('click', e => {
  if (e.target.closest('select')) return;              // la tendina della larghezza della Linea non chiude il menu
  const it = e.target.closest('[data-tool]');
  if (it) { setTool(it.dataset.tool, it); $('toolMenu').classList.remove('show'); }
});
export const closeMenu = () => $('toolMenu').classList.remove('show');
document.addEventListener('pointerdown', e => { if (!e.target.closest('.tbwrap')) closeMenu(); });
