// Prestazioni della vista 3D (Ctrl+Alt+P mentre si è in 3D): un riquadro con fotogrammi al secondo, il fotogramma
// peggiore, quanto lavora il programma per fotogramma, cosa disegna la scheda video, luci e ombre, quante volte si
// ricostruisce la scena. Con le caselle si spengono al volo ombre, luci che seguono la mano, braccio alzato e fiamme,
// per capire cosa pesa sul computer di chi gioca. Non salva niente: ricaricando torna tutto com'era.
import { v3 } from './modelli3d.js';
import { OPZ3D } from './creature3d.js';

const D = v3.diag = v3.diag || { on: false, fr: 0, js: 0, peggio: 0, sh: 0, up: 0, prev: 0 };
let box = null, timer = 0;

export function inizioFotogramma(now) {
  if (!D.on) return 0;
  D.fr++; if (D.prev) D.peggio = Math.max(D.peggio, now - D.prev); D.prev = now;
  return performance.now();
}
export function fineFotogramma(t0) { if (D.on && t0) D.js += performance.now() - t0; }
export function contaUpdate() { if (D.on) D.up++; }

function avvolgiOmbre() {
  const sm = v3.renderer && v3.renderer.shadowMap; if (!sm || sm.__diag) return;
  const o = sm.render.bind(sm); sm.__diag = true;
  sm.render = (...a) => { if (D.on && sm.enabled && (sm.needsUpdate || sm.autoUpdate)) D.sh++; return o(...a); };
}
const casella = (k, t) => '<label><input type="checkbox" data-d="' + k + '"' + (D[k] ? '' : ' checked') + '> ' + t + '</label>';
function disegna() {
  if (!box || !v3.renderer) return;
  const i = v3.renderer.info, sec = Math.max(.001, (performance.now() - D.t0) / 1000), fps = D.fr / sec;
  const luci = (v3.pts || []).filter(p => p.intensity > 0).length, ombre = (v3.pts || []).filter(p => p.castShadow && p.intensity > 0).length;
  const cr = Object.values(v3.standees || {}).filter(s => s.cr), mano = cr.filter(s => s.cr.luceMano).length;
  box.querySelector('.dgV').innerHTML =
    '<b>' + fps.toFixed(0) + '</b> fotogrammi/s · peggiore ' + D.peggio.toFixed(0) + ' ms<br>' +
    'programma: ' + (D.fr ? (D.js / D.fr).toFixed(1) : '0') + ' ms per fotogramma<br>' +
    'disegno: ' + i.render.calls + ' chiamate · ' + Math.round(i.render.triangles / 1000) + 'k triangoli<br>' +
    'memoria: ' + i.memory.geometries + ' geometrie · ' + i.memory.textures + ' texture · ' + (i.programs ? i.programs.length : '?') + ' shader<br>' +
    'luci accese ' + luci + ' (con ombre ' + ombre + ') · ombre rifatte ' + (D.sh / sec).toFixed(1) + '/s<br>' +
    'scena ricostruita ' + (D.up / sec).toFixed(1) + '/s · creature ' + cr.length + ' (luce in mano ' + mano + ')<br>' +
    'schermo ' + innerWidth + '×' + innerHeight + ' · densità ' + v3.renderer.getPixelRatio().toFixed(2) + '<br>' +
    'scheda video: ' + (v3.gpu || '?').replace(/</g, '&lt;').slice(0, 70);
  D.fr = D.js = D.peggio = D.sh = D.up = 0; D.t0 = performance.now();
}
export function apriDiag() {
  D.on = !D.on;
  if (!D.on) { clearInterval(timer); if (box) box.remove(); box = null; return; }
  avvolgiOmbre();
  box = document.createElement('div'); box.id = 'diag3d';
  box.innerHTML = '<div class="dgT">Prestazioni 3D <button class="btn small" data-d="chiudi" aria-label="Chiudi">✕</button></div><div class="dgV"></div>' +
    '<div class="dgC">' + casella('noOmbre', 'Ombre') + casella('noSegui', 'Luce che segue la mano') + casella('noBraccio', 'Braccio alzato') + casella('noFiamme', 'Fiamme') + '</div>';
  document.body.appendChild(box);
  box.addEventListener('click', e => { if (e.target.closest('[data-d="chiudi"]')) apriDiag(); });
  box.addEventListener('change', e => {
    const c = e.target.closest('input[data-d]'); if (!c) return;
    D[c.dataset.d] = !c.checked;
    if (c.dataset.d === 'noBraccio') OPZ3D.braccio = c.checked;
    if (c.dataset.d === 'noOmbre' && v3.renderer) { v3.renderer.shadowMap.enabled = c.checked; v3.renderer.shadowMap.needsUpdate = true; v3.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); }
    if (c.dataset.d === 'noFiamme' && v3.scene) v3.scene.traverse(o => { if (o.userData && o.userData.fiamma) o.visible = c.checked; });
  });
  D.fr = D.js = D.peggio = D.sh = D.up = 0; D.t0 = performance.now(); D.prev = 0;
  timer = setInterval(disegna, 1000);
}
addEventListener('keydown', e => { if (e.ctrlKey && e.altKey && (e.key === 'p' || e.key === 'P') && v3.on) { e.preventDefault(); apriDiag(); } });
