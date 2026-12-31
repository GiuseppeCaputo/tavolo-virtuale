// Pannello a destra: si allarga trascinando il bordo sinistro (doppio clic: torna alla larghezza normale).
// La larghezza minima è quella normale; la massima lascia sempre almeno 320 px alla mappa.
// La scelta resta in questo browser (vale per tutti i tavoli). Con la linguetta › sul bordo si nasconde a destra.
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
  // nascondere il pannello sulla destra (solo su schermo grande): la linguetta › sul bordo lo chiude, ‹ lo riapre.
  // La scelta resta in questo browser
  const KH = 'tv_sidehid', chiudi = document.createElement('button'), apri = document.createElement('button');
  chiudi.id = 'sideHide'; chiudi.title = 'Nascondi il pannello'; chiudi.setAttribute('aria-label', 'Nascondi il pannello'); chiudi.textContent = '›';
  apri.id = 'sideShow'; apri.title = 'Mostra il pannello'; apri.setAttribute('aria-label', 'Mostra il pannello'); apri.textContent = '‹';
  side.prepend(chiudi); document.body.appendChild(apri);
  const nascosto = on => {
    document.body.classList.toggle('sideHid', on);
    try { if (on) localStorage.setItem(KH, '1'); else localStorage.removeItem(KH); } catch (e) { /* niente */ }
    window.dispatchEvent(new Event('resize'));
  };
  chiudi.addEventListener('click', () => nascosto(true));
  apri.addEventListener('click', () => nascosto(false));
  try { if (localStorage.getItem(KH) === '1') document.body.classList.add('sideHid'); } catch (e) { /* niente */ }
  window.addEventListener('resize', () => { if (!document.body.classList.contains('sideDrag')) apply(load()); });
}

/* ---------- telefono: pannello a tutto schermo e tastiera ---------- */
// ⤢ in alto nel pannello lo allarga a tutto lo schermo (sopra la mappa), ⤡ lo riporta sotto.
// Scrivendo in un campo del pannello (chat, note…) si allarga da solo finché c'è la tastiera, e l'altezza segue la parte
// di schermo che la tastiera lascia libera: così il campo resta sempre visibile sopra la tastiera.
export function initSideFull() {
  const btn = document.getElementById('sideFullBtn'), body = document.body, KF = 'tv_sidefull';
  const ui = () => { const on = body.classList.contains('sideFull'); btn.textContent = on ? '⤡' : '⤢'; btn.title = on ? 'Riporta il pannello sotto la mappa' : 'Pannello a tutto schermo'; };
  btn.hidden = false;
  try { if (localStorage.getItem(KF) === '1') body.classList.add('sideFull'); } catch (e) { /* niente */ }
  ui();
  btn.onclick = () => {
    body.classList.toggle('sideFull'); ui();
    try { localStorage.setItem(KF, body.classList.contains('sideFull') ? '1' : '0'); } catch (e) { /* niente */ }
    window.dispatchEvent(new Event('resize'));
  };
  const isText = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|color|range|file)$/.test(el.type)));
  side.addEventListener('focusin', e => { if (narrow() && isText(e.target)) body.classList.add('kbFull'); });
  // si chiude un po' dopo: toccando «Invia» il campo perde il fuoco prima del clic, e il pulsante non deve spostarsi
  side.addEventListener('focusout', () => setTimeout(() => { if (!isText(document.activeElement) || !side.contains(document.activeElement)) body.classList.remove('kbFull'); }, 400));
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      if (!narrow()) { document.documentElement.style.removeProperty('--vvh'); return; }
      document.documentElement.style.setProperty('--vvh', Math.round(vv.height) + 'px');
      if (body.classList.contains('kbFull')) window.scrollTo(0, 0);     // iPhone: la pagina non deve scivolare via
    };
    vv.addEventListener('resize', fit); fit();
  }
}

/* ---------- telefono: pulsanti della mappa in una colonna di sole icone ---------- */
// Il CSS (solo schermi stretti) mostra di ogni pulsante solo data-ic, cioè la sua icona: il primo pezzo del testo
// («✋ Sposta ▾» → ✋). Il testo cambia (strumento scelto, 2D/3D, scena in onda): l'icona lo segue da sola.
// « riduce la colonna al solo pulsante » (la scelta resta in questo browser). Sul PC non cambia niente.
export function initRail() {
  const bar = document.getElementById('toolbar'), btn = document.getElementById('railBtn');
  const icons = () => bar.querySelectorAll(':scope > .tb, :scope > .tbwrap > .tb').forEach(b => {
    if (b === btn) return;
    if (b.querySelector('.ic')) { if (b.dataset.ic) delete b.dataset.ic; return; }   // ha già la sua icona disegnata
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
