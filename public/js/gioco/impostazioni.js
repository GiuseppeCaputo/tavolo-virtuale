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


// Contatore FPS (Aspetto): immagini al secondo, tempo medio di un fotogramma e «scatti» (fotogrammi oltre 50 ms)
// dell'ultimo secondo. Misura il giro di disegno del browser: vale in 2D e in 3D.
let fpsOn = false; try { fpsOn = localStorage.getItem('tv_fps') === '1'; } catch (e) { /* niente */ }
const fpsBox = document.createElement('div'); fpsBox.id = 'fpsBox'; fpsBox.hidden = true; $('viewport').appendChild(fpsBox);
let fpsRaf = 0, fr = [], prev = 0, lastShow = 0;
function fpsTick(now) {
  if (prev) fr.push(now - prev); prev = now;
  if (now - lastShow > 500) {                       // si aggiorna due volte al secondo, sull'ultimo secondo
    lastShow = now;
    let sum = 0, n = 0, worst = 0, slow = 0;
    for (let i = fr.length - 1; i >= 0 && sum < 1000; i--) { const d = fr[i]; sum += d; n++; worst = Math.max(worst, d); if (d > 50) slow++; }
    fr = fr.slice(-n);
    const fps = sum ? Math.round(n * 1000 / sum) : 0;
    fpsBox.className = fps >= 50 && !slow ? 'ok' : fps >= 30 ? 'mid' : 'bad';
    fpsBox.innerHTML = '<b>' + fps + '</b> FPS <span>' + (n ? (sum / n).toFixed(1) : '–') + ' ms · max ' + Math.round(worst) + ' ms · scatti ' + slow + '</span>';
  }
  fpsRaf = requestAnimationFrame(fpsTick);
}
function fpsUI() {
  $('fpsBtn').classList.toggle('on', fpsOn);
  fpsBox.hidden = !fpsOn;
  cancelAnimationFrame(fpsRaf); fpsRaf = 0; fr = []; prev = 0;
  if (fpsOn) fpsRaf = requestAnimationFrame(fpsTick);
}
$('fpsBtn').onclick = () => { fpsOn = !fpsOn; try { localStorage.setItem('tv_fps', fpsOn ? '1' : '0'); } catch (e) { /* niente */ } fpsUI(); };
fpsUI();
