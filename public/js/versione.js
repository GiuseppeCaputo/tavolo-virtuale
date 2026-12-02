// Versione del sito. A ogni pubblicazione si cambia il numero qui E in version.json (stesso valore).
// La pagina mostra la versione caricata in basso a sinistra e, ogni minuto, chiede al sito quella pubblicata:
// se è diversa compare l'avviso «È disponibile un aggiornamento» con il pulsante per ricaricare.
export const VERSION = '2026-12-02.05';

const badge = document.createElement('div');
badge.id = 'verBadge';
badge.textContent = 'v ' + VERSION;
badge.title = 'Versione del Tavolo virtuale caricata in questa pagina';
badge.style.cssText = 'position:fixed;left:8px;bottom:6px;font:11px/1 Inter,system-ui,sans-serif;color:#a39882;opacity:.6;z-index:5;pointer-events:none';
document.body.appendChild(badge);

let shown = false;
async function check() {
  if (shown) return;
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const { v } = await r.json();
    if (v && v !== VERSION) show(v);
  } catch (e) { /* offline: si riprova più tardi */ }
}
function show(v) {
  shown = true;
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:200;display:flex;gap:12px;align-items:center;' +
    'background:#2b261e;border:1px solid #d4a24c;color:#ece4d3;padding:8px 10px 8px 14px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.5);font:14px Inter,system-ui,sans-serif';
  bar.innerHTML = '<span>È disponibile un aggiornamento (v ' + String(v).replace(/[<>&"]/g, '') + ')</span>';
  const b = document.createElement('button');
  b.textContent = 'Ricarica';
  b.style.cssText = 'background:#d4a24c;color:#1a1611;border:none;border-radius:6px;padding:6px 12px;font-weight:600;cursor:pointer';
  b.onclick = () => location.reload();
  bar.appendChild(b);
  document.body.appendChild(bar);
}
check();
setInterval(check, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
