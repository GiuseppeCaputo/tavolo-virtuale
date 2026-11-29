// Pannello a destra: si allarga trascinando il bordo sinistro (doppio clic: torna alla larghezza normale).
// La larghezza minima è quella normale; la massima lascia sempre almeno 320 px alla mappa.
// La scelta resta in questo browser (vale per tutti i tavoli).
const side = document.getElementById('side');
const KEY = 'tv_sidew', MIN = 350, MAP_MIN = 320;
const narrow = () => window.matchMedia('(max-width:800px)').matches;   // sul telefono il pannello sta sotto la mappa
const maxW = () => Math.max(MIN, window.innerWidth - MAP_MIN);
const load = () => { try { return Number(localStorage.getItem(KEY)) || MIN; } catch (e) { return MIN; } };
const store = w => { try { if (w > MIN) localStorage.setItem(KEY, String(w)); else localStorage.removeItem(KEY); } catch (e) { /* niente */ } };

function apply(w) {
  if (narrow()) { side.style.width = ''; return; }
  side.style.width = Math.round(Math.max(MIN, Math.min(w, maxW()))) + 'px';
}

export function initSidePanel() {
  const grip = document.createElement('div');
  grip.id = 'sideGrip';
  grip.title = 'Trascina per allargare il pannello (doppio clic: larghezza normale)';
  side.prepend(grip);
  apply(load());
  grip.addEventListener('pointerdown', e => {
    if (narrow()) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    document.body.classList.add('sideDrag');
    const x0 = e.clientX, w0 = side.offsetWidth;
    const mv = ev => apply(w0 + (x0 - ev.clientX));
    const up = () => {
      grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
      document.body.classList.remove('sideDrag');
      store(side.offsetWidth);
      window.dispatchEvent(new Event('resize'));
    };
    grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('dblclick', () => { apply(MIN); store(MIN); window.dispatchEvent(new Event('resize')); });
  window.addEventListener('resize', () => { if (!document.body.classList.contains('sideDrag')) apply(load()); });
}

/* ---------- telefono: pulsanti della mappa in una colonna di sole icone ---------- */
// Il CSS (solo schermi stretti) mostra di ogni pulsante solo data-ic, cioè la sua icona: il primo pezzo del testo
// («✋ Sposta ▾» → ✋). Il testo cambia (strumento scelto, 2D/3D, scena in onda): l'icona lo segue da sola.
// « riduce la colonna al solo pulsante » (la scelta resta in questo browser). Sul PC non cambia niente.
export function initRail() {
  const bar = document.getElementById('toolbar'), btn = document.getElementById('railBtn');
  const icons = () => bar.querySelectorAll(':scope > .tb, :scope > .tbwrap > .tb').forEach(b => {
    if (b === btn) return;
    const ic = (b.textContent || '').trim().split(/\s+/)[0] || '•';
    if (b.dataset.ic !== ic) b.dataset.ic = ic;
  });
  icons();
  new MutationObserver(icons).observe(bar, { childList: true, characterData: true, subtree: true });
  const KEY_R = 'tv_rail_min';
  const set = min => {
    bar.classList.toggle('railMin', min);
    btn.textContent = min ? '»' : '«';
    btn.title = min ? 'Mostra i pulsanti' : 'Nascondi i pulsanti';
    try { if (min) localStorage.setItem(KEY_R, '1'); else localStorage.removeItem(KEY_R); } catch (e) { /* niente */ }
  };
  let start = false; try { start = localStorage.getItem(KEY_R) === '1'; } catch (e) { /* niente */ }
  set(start);
  btn.onclick = () => set(!bar.classList.contains('railMin'));
}
