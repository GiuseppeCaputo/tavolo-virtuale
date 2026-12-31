// Condizioni (le 15 ufficiali del manuale 2024): icone piccole sulla pedina in 2D, in 3D e nella finestra
// del combattimento. Sono manuali: restano finché qualcuno non le toglie.
//   conds  (dati pubblici della pedina)   { codice: livello }  → le vedono tutti
//   scond  (dati riservati, tokenPriv)    { codice: livello }  → segrete del Master: le vedono il Master e il proprietario
// Il Master le mette e le toglie su tutte le pedine, il giocatore sulla propria (solo quelle visibili).
// Il livello serve solo per Indebolimento (1–6); per le altre vale 1.
import { ic } from '../icone.js';
import { S, isGm, esc, hooks } from './stato.js';

import { CONDS, testoFine, ABC } from './condregole.js';
export { CONDS };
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
// il segno del Marchio del cacciatore (pedina di un ranger con st.mk = «bersaglio|…»): sulla creatura marchiata
const marchioHTML = t => { const r = (S.tokens || []).find(o => o.st && typeof o.st.mk === 'string' && o.st.mk.split('|')[0] === t.id); return r ? '<span class="ci mk" title="' + esc('Marchio del cacciatore di ' + (r.name || 'un ranger')) + '">' + ic('distanza') + '</span>' : ''; };
// blocco 9, per il Master (e il giocatore sulla sua pedina): nascosto (con la CD per trovarlo), azione preparata, Ispirazione eroica
const PREP = { attacco: 'un attacco', incantesimo: 'un incantesimo', movimento: 'un movimento', altro: 'un\'azione' };
function azioniHTML(t) {
  const st = t && t.st; if (!st || !(isGm() || (S.user && t.owner === S.user.uid))) return '';
  return (st.nas ? '<span class="ci nas" title="' + esc('Nascosto · per trovarlo: Percezione CD ' + st.nas) + '">' + ic('nascosto') + '</span>' : '') +
    (st.prep ? '<span class="ci prep" title="' + esc('Ha preparato ' + (PREP[st.prep] || PREP.altro)) + '">' + ic('clessidra') + '</span>' : '') +
    (st.ie ? '<span class="ci ie" title="Ispirazione eroica">★</span>' : '');
}
export function condIconsHTML(t, max) {
  const l = condList(t), mk = marchioHTML(t) + azioniHTML(t);
  if (!l.length) return mk;
  const shown = max && l.length > max ? l.slice(0, max - 1) : l;
  return mk + shown.map(x => '<span class="ci' + (x.secret ? ' sec' : '') + '" title="' + esc(condLabel(x) + fineDi(t, x.c)) + '">' + ic(x.i) +
    (x.c === 'indebolimento' ? '<b>' + x.lvl + '</b>' : '') + '</span>').join('') +
    (shown.length < l.length ? '<span class="ci more" title="' + esc(l.slice(shown.length).map(condLabel).join(', ')) + '">+' + (l.length - shown.length) + '</span>' : '');
}

// da dove viene e come finisce (effetti a tempo, effettiatempo.js): nel titolo dell'icona
const nomeTok = id => ((S.tokens || []).find(o => o.id === id) || {}).name || '';
function fineDi(t, c) {
  const v = t && t.ef && t.ef.d && t.ef.d[c]; if (!v) return '';
  return (v.da ? '\nDa: ' + v.da : '') + (v.fo ? '\nFonte: ' + (nomeTok(v.fo) || '—') : '') + (testoFine(v, nomeTok) ? '\n' + testoFine(v, nomeTok).replace(/^finisce/, 'Finisce') : '');
}
// come finisce una condizione, scelto dal Master (menu della pedina): '' resta, ft/it fine/inizio del suo prossimo
// turno, m1 1 minuto, ts TS ripetuto (caratteristica, CD, fine o inizio turno); fs/is = di chi l'ha data (dai privilegi)
const FINI = [['', 'Resta finché la togli'], ['ft', 'Fine del suo prossimo turno'], ['it', 'Inizio del suo prossimo turno'], ['m1', '1 minuto (10 round)'], ['ts', 'TS ripetuto']];
function fineCorrente(t, c) {
  const v = t.ef && t.ef.d && t.ef.d[c]; if (!v) return '';
  if (v.ts) return 'ts'; if (v.r) return 'm1';
  if (v.fino) return (v.fino === 'f' ? 'f' : 'i') + (v.di === t.id ? 't' : 's');
  return '';
}
function fineEdHTML(t, cur) {
  return Object.keys(cur).filter(c => c !== 'indebolimento' && cur[c] > 0).map(c => {
    const f = fineCorrente(t, c), v = (t.ef && t.ef.d && t.ef.d[c]) || {}, n = (INFO[c] || {}).n || c;
    const opz = FINI.concat(f === 'fs' || f === 'is' ? [[f, testoFine(v, nomeTok).replace(/^finisce /, '')]] : []);
    return '<div class="condFine" data-cf="' + c + '"><span>' + esc(n) + '</span><select class="cfSel" aria-label="Come finisce ' + esc(n) + '">' +
      opz.map(([k, l]) => '<option value="' + k + '"' + (k === f ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>' +
      (f === 'ts' ? '<span class="cfTs"><select class="cfAb" aria-label="Caratteristica">' + Object.keys(ABC).map(a => '<option value="' + a + '"' + (v.ts === a ? ' selected' : '') + '>' + ABC[a] + '</option>').join('') + '</select>' +
        '<input class="cfCd" type="number" min="1" max="40" value="' + (v.cd || 13) + '" aria-label="CD" title="CD">' +
        '<select class="cfQ" aria-label="Quando"><option value="f"' + (v.q !== 'i' ? ' selected' : '') + '>fine turno</option><option value="i"' + (v.q === 'i' ? ' selected' : '') + '>inizio turno</option></select></span>' : '') +
      (c === 'spaventato' || c === 'affascinato' ? '<span class="cfFo"><select class="cfFoSel" aria-label="Fonte" title="Chi l\'ha ' + (c === 'spaventato' ? 'spaventato' : 'affascinato') + '"><option value="">fonte: nessuna</option>' +
        (S.tokens || []).filter(o => o.id !== t.id).map(o => '<option value="' + o.id + '"' + (v.fo === o.id ? ' selected' : '') + '>fonte: ' + esc(o.name || 'pedina') + '</option>').join('') + '</select></span>' : '') +
      (v.da ? '<small class="muted">da ' + esc(v.da) + '</small>' : '') + '</div>';
  }).join('');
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
      (gm && !secretMode && hooks.durataCond && Object.keys(cur).some(c => c !== 'indebolimento') ? '<div class="condFineL"><span class="small muted">Come finisce</span>' + fineEdHTML(t, cur) + '</div>' : '') +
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
    // come finisce (solo Master): si salva subito sulla pedina (ef.d)
    box.querySelectorAll('.condFine').forEach(r => {
      const c = r.dataset.cf, salva = () => {
        const fine = r.querySelector('.cfSel').value, ab = r.querySelector('.cfAb'), cd = r.querySelector('.cfCd'), q = r.querySelector('.cfQ'), fo = r.querySelector('.cfFoSel');
        const v0 = (t.ef && t.ef.d && t.ef.d[c]) || {};
        if ((fine === 'fs' || fine === 'is') && fo && fo.value !== (v0.fo || '')) { t.ef = Object.assign({}, t.ef, { d: Object.assign({}, t.ef.d, { [c]: Object.assign({}, v0, { fo: fo.value || undefined }) }) }); if (!fo.value) delete t.ef.d[c].fo; change({ ef: t.ef }); return draw(); }
        if (fine === 'fs' || fine === 'is') return;                 // quella del privilegio: resta com'è
        t.ef = hooks.durataCond(t, c, fine, { ab: ab ? ab.value : 'cos', cd: cd ? Number(cd.value) || 13 : 13, q: q ? q.value : 'f', da: v0.da || '', fo: fo ? fo.value : '' });
        change({ ef: t.ef }); draw();
      };
      r.querySelectorAll('select, input').forEach(el => { el.onchange = salva; });
    });
    const sec = box.querySelector('#condSec');
    if (sec) sec.onchange = e => { secretMode = secMode[t.id] = e.target.checked; draw(); };
  };
  draw();
}
// effetti sui tiri: condregole.js (senza dipendenze, si prova anche fuori dal browser)
export * from './condregole.js';
