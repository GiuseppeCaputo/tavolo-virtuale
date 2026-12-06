// Impostazioni personali (pulsante ⚙️ in alto, in 2D e in 3D): tema, nomi e barre sulla mappa, animazioni, volumi,
// promemoria dei comandi. Valgono solo per chi le sceglie, in questo browser. Le singole opzioni le gestiscono i loro
// moduli (barre.js: nomi, barre, animazioni; musica.js: volumi; tema.js: tema): qui c'è la finestra.
// Anche le sezioni della scheda Mappa (a scomparsa, resta aperta l'ultima usata) stanno qui.
import { $ } from './stato.js';
import { themePref, setTheme } from '../tema.js';

const win = $('setWin');
function show(sec) {
  win.querySelectorAll('.setNav button').forEach(b => b.classList.toggle('on', b.dataset.s === sec));
  win.querySelectorAll('.setBody section').forEach(s => { s.hidden = s.dataset.s !== sec; });
  try { localStorage.setItem('tv_setsec', sec); } catch (e) { /* niente */ }
}
export function openSettings(sec) {
  let last = 'look'; try { last = localStorage.getItem('tv_setsec') || 'look'; } catch (e) { /* niente */ }
  $('themeSel').value = themePref();
  show(sec || last);
  win.hidden = false;
}
export const closeSettings = () => { win.hidden = true; };
$('setBtn').onclick = () => (win.hidden ? openSettings() : closeSettings());
$('setX').onclick = closeSettings;
win.addEventListener('pointerdown', e => { if (e.target === win) closeSettings(); });          // clic fuori dalla finestra
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !win.hidden) { e.stopPropagation(); closeSettings(); } }, true);
win.querySelectorAll('.setNav button').forEach(b => { b.onclick = () => show(b.dataset.s); });
$('themeSel').onchange = e => setTheme(e.target.value);

/* ---------- scheda Mappa: sezioni a scomparsa, resta aperta l'ultima usata ---------- */
const secs = [...document.querySelectorAll('#pMap details.mapSec')];
let open = 'scene'; try { open = localStorage.getItem('tv_mapsec') || 'scene'; } catch (e) { /* niente */ }
secs.forEach(d => { d.open = open === '*' || d.dataset.k === open; });         // '*': tutte aperte (usato dalle prove)
secs.forEach(d => d.addEventListener('toggle', () => {
  if (!d.open || open === '*') return;
  secs.forEach(o => { if (o !== d) o.open = false; });
  try { localStorage.setItem('tv_mapsec', d.dataset.k); } catch (e) { /* niente */ }
}));
