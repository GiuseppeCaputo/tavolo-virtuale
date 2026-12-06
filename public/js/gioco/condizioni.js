// Condizioni (le 15 ufficiali del manuale 2024): icone piccole sulla pedina in 2D, in 3D e nella finestra
// del combattimento. Sono manuali: restano finché qualcuno non le toglie.
//   conds  (dati pubblici della pedina)   { codice: livello }  → le vedono tutti
//   scond  (dati riservati, tokenPriv)    { codice: livello }  → segrete del Master: le vedono il Master e il proprietario
// Il Master le mette e le toglie su tutte le pedine, il giocatore sulla propria (solo quelle visibili).
// Il livello serve solo per Indebolimento (1–6); per le altre vale 1.
import { ic } from '../icone.js';
import { isGm, esc } from './stato.js';

export const CONDS = [
  ['accecato', 'Accecato', 'accecato'], ['affascinato', 'Affascinato', 'affascinato'], ['afferrato', 'Afferrato', 'afferrato'],
  ['assordato', 'Assordato', 'assordato'], ['avvelenato', 'Avvelenato', 'avvelenato'], ['incapacitato', 'Incapacitato', 'incapacitato'],
  ['indebolimento', 'Indebolimento', 'esausto'], ['invisibile', 'Invisibile', 'invisibile'], ['paralizzato', 'Paralizzato', 'paralizzato'],
  ['pietrificato', 'Pietrificato', 'pietrificato'], ['privo', 'Privo di sensi', 'svenuto'], ['prono', 'Prono', 'prono'],
  ['spaventato', 'Spaventato', 'spaventato'], ['stordito', 'Stordito', 'stordito'], ['trattenuto', 'Trattenuto', 'trattenuto'],   // icona (icone.js)
];
const INFO = Object.fromEntries(CONDS.map(([c, n, i]) => [c, { n, i }]));
export const EXH_MAX = 6;

// dati puliti da salvare (solo codici noti, livelli interi)
export function cleanConds(m) {
  const o = {};
  if (m && typeof m === 'object') Object.keys(m).forEach(k => {
    if (!INFO[k]) return;
    const v = Math.round(Number(m[k]) || 0);
    if (v > 0) o[k] = k === 'indebolimento' ? Math.min(EXH_MAX, v) : 1;
  });
  return o;
}
// elenco da mostrare: pubbliche + (per chi le può leggere) segrete
export function condList(t) {
  const out = [];
  const add = (m, secret) => CONDS.forEach(([c]) => { if (m && m[c] > 0) out.push({ c, n: INFO[c].n, i: INFO[c].i, lvl: m[c], secret }); });
  add(t.conds, false);
  add(t.scond, true);
  return out;
}
export const condLabel = x => x.n + (x.c === 'indebolimento' ? ' ' + x.lvl : '') + (x.secret ? ' (segreta)' : '');
// icone in HTML (2D e finestra del combattimento): al massimo «max», poi «+N»
export function condIconsHTML(t, max) {
  const l = condList(t);
  if (!l.length) return '';
  const shown = max && l.length > max ? l.slice(0, max - 1) : l;
  return shown.map(x => '<span class="ci' + (x.secret ? ' sec' : '') + '" title="' + esc(condLabel(x)) + '">' + ic(x.i) +
    (x.c === 'indebolimento' ? '<b>' + x.lvl + '</b>' : '') + '</span>').join('') +
    (shown.length < l.length ? '<span class="ci more" title="' + esc(l.slice(shown.length).map(condLabel).join(', ')) + '">+' + (l.length - shown.length) + '</span>' : '');
}

// riquadro «Condizioni» nella scheda della pedina
const secMode = {};              // modalità «segrete» scelta dal Master, per pedina (resta tra un ridisegno e l'altro)
export function renderCondEd(box, t, change) {
  if (!box) return;
  const gm = isGm();
  let secretMode = !!secMode[t.id] && gm;
  const draw = () => {
    const cur = secretMode ? (t.scond || {}) : (t.conds || {});
    box.innerHTML = '<div class="condHead"><b>Condizioni</b>' +
      (gm ? '<label class="small" style="margin-left:auto;min-width:0"><input type="checkbox" id="condSec"' + (secretMode ? ' checked' : '') + '> ' + ic('lucchetto') + ' Segrete (solo Master)</label>' : '') + '</div>' +
      '<div class="condGrid">' + CONDS.map(([c, n, i]) => '<button class="cchip' + (cur[c] > 0 ? ' on' : '') + (secretMode ? ' sec' : '') + '" data-c="' + c + '" title="' + n + '">' + ic(i) + n + '</button>').join('') + '</div>' +
      (cur.indebolimento > 0 ? '<div class="row exhRow"><span class="small">Livello di Indebolimento</span><button class="btn" data-exh="-1">−</button><b>' + cur.indebolimento + '</b><button class="btn" data-exh="1">+</button><span class="small muted">−2 ai tiri d20 per livello</span></div>' : '') +
      (!gm && Object.keys(t.scond || {}).length ? '<p class="small muted">Il Master ti ha applicato anche: ' + esc(condList({ scond: t.scond }).map(condLabel).join(', ')) + '</p>' : '');
    const key = secretMode ? 'scond' : 'conds';
    box.querySelectorAll('.cchip').forEach(b => b.onclick = () => {
      const m = Object.assign({}, cur), c = b.dataset.c;
      if (m[c] > 0) delete m[c]; else m[c] = 1;
      t[key] = cleanConds(m); change({ [key]: t[key] }); draw();
    });
    box.querySelectorAll('[data-exh]').forEach(b => b.onclick = () => {
      const m = Object.assign({}, cur), v = (m.indebolimento || 0) + Number(b.dataset.exh);
      if (v <= 0) delete m.indebolimento; else m.indebolimento = Math.min(EXH_MAX, v);
      t[key] = cleanConds(m); change({ [key]: t[key] }); draw();
    });
    const sec = box.querySelector('#condSec');
    if (sec) sec.onchange = e => { secretMode = secMode[t.id] = e.target.checked; draw(); };
  };
  draw();
}
