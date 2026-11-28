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
