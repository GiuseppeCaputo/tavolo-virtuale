import { ic } from './icone.js';
// Tema del sito: scuro, chiaro o automatico (come il sistema). La scelta resta nel browser (tv_theme).
// L'attributo data-theme su <html> lo imposta già uno script nella pagina, prima che si disegni.
const KEY = 'tv_theme', ORDER = ['dark', 'light', 'auto'];
const LABEL = { dark: 'Tema scuro', light: 'Tema chiaro', auto: 'Tema automatico (come il sistema)' }, ICON = { dark: 'scuro', light: 'chiaro', auto: 'auto' };   // icone (icone.js)
const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
export function themePref() { let v = 'dark'; try { v = localStorage.getItem(KEY) || 'dark'; } catch (e) {} return ORDER.includes(v) ? v : 'dark'; }
export function applyTheme() {
  const p = themePref();
  document.documentElement.dataset.theme = p === 'auto' ? (mq && mq.matches ? 'light' : 'dark') : p;
  document.querySelectorAll('.themeBtn').forEach(b => { b.innerHTML = ic(ICON[p]); b.title = LABEL[p] + ' · clicca per cambiare'; });
}
export function setTheme(p) { if (!ORDER.includes(p)) return; try { localStorage.setItem(KEY, p); } catch (e) {} applyTheme(); }
export function bindThemeButton(btn) {
  if (!btn) return;
  btn.classList.add('themeBtn');
  btn.onclick = () => { const n = ORDER[(ORDER.indexOf(themePref()) + 1) % ORDER.length]; try { localStorage.setItem(KEY, n); } catch (e) {} applyTheme(); };
  applyTheme();
}
if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (themePref() === 'auto') applyTheme(); });
applyTheme();
