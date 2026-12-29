// Dadi: formule (1d20+5, 4d6kh3, 2d20kl1…), storico condiviso e riquadro del risultato in basso.
// I tiri li fa il server (functions/controlli.js): il browser manda solo la formula.
import { ic } from '../icone.js';
import { db, doc, writeBatch, chiama, collection, getDocs } from '../firebase.js';
import { $, S, tid, on, emit, toast, errMsg, esc, confirmInline, memberName, userColor, hooks } from './stato.js';

// Il tiro lo fa il server (funzione «tira»): nessuno può truccare il risultato dal proprio browser.
// secret: tiro segreto, salvato in gmRolls. Del Master: lo vede solo lui. Di un giocatore: lo vedono lui e il Master,
//   gli altri non vedono niente. Se non è indicato, vale la casella 🔒 del pannello.
// opt.ini: id della pedina, se è il tiro d'iniziativa (il combattimento lo usa da solo)
// la formula come la legge chi gioca (come su Roll20): «2d20kl1+1» → «2d20+1»; il dado scartato resta tra parentesi nei dettagli
export const formulaVista = f => String(f || '').replace(/(\d*d\d+)k[hl]\d+/gi, '$1');
hooks.formulaVista = formulaVista;
let busy = 0;
const shown = new Set();          // tiri già mostrati nel riquadro (dalla risposta del server o dal database: mai due volte)
export async function roll(formula, label, secret, opt) {
  if (label === undefined) { label = $('rollLabel').value.trim(); $('rollLabel').value = ''; }
  if (secret === undefined) secret = $('secret').checked;
  if (busy > 3) return toast('Un attimo: i tiri precedenti sono ancora in viaggio', true);
  busy++;
  const wait = pendingPopup(formula, label);                 // subito un riquadro «🎲 …»
  try {
    const data = { tid, formula: String(formula).slice(0, 80), label: String(label).slice(0, 40), secret: !!secret };
    if (opt && opt.ini) data.ini = opt.ini;
    if (opt && opt.nota) data.nota = String(opt.nota).slice(0, 140);
    const r = await chiama('tira', data);
    wait.remove();
    if (r && r.stub) shown.add(r.stub);
    // il risultato si mostra appena risponde il server, senza aspettare che arrivi dal database
    if (r && r.id && r.total !== undefined && !shown.has(r.id)) { shown.add(r.id); rollPopup(r); }
    // 1 naturale col d20: le proposte del mio personaggio (Fortuna dell'halfling…: plancia.js)
    if (r && r.crit === 'min' && hooks.unoMio && /d20/.test(formula)) hooks.unoMio({ formula: String(formula), label: String(label || ''), secret: !!secret });
    return r;
  } catch (er) { wait.remove(); toast(er.message, true); return null; }
  finally { busy--; }
}
function pendingPopup(formula, label) {
  const d = document.createElement('div');
  d.className = 'rpop wait'; d.style.borderLeftColor = userColor(S.user.uid);
  d.innerHTML = '<span class="rt">' + ic('dadi') + '</span><span class="ri"><div class="rw"></div><div class="rd">tiro in corso…</div></span>';
  d.querySelector('.rw').textContent = (label ? label + ' · ' : '') + formulaVista(formula);
  $('rollPops').appendChild(d);
  return d;
}
// all'apertura del tavolo e poi ogni 10 minuti (con la pagina in primo piano) si «sveglia» il server dei dadi,
// così il primo tiro non aspetta qualche secondo che parta
function warm() { if (document.visibilityState === 'visible') { chiama('tira', { warm: true }).catch(() => {}); chiama('muovi', { warm: true }).catch(() => {}); chiama('attacca', { warm: true }).catch(() => {}); } }
hooks.roll = (...a) => roll(...a);
hooks.detText = r => detText(r);
setTimeout(warm, 1500);
setInterval(warm, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') warm(); });
// i tiri arrivano da due raccolte (pubblici e segreti): si uniscono in ordine di tempo
let pubRolls = [], gmRolls = [], loadedPub = false, loadedGm = false;
// (i vecchi segnaposto «ha fatto un tiro segreto» di prima non si mostrano più)
function mergeRolls() {
  S.rolls = pubRolls.filter(r => !r.hid).concat(gmRolls).sort((a, b) => b.ts - a.ts).slice(0, 40);
  S.rollsLoaded = loadedPub && loadedGm;
  emit('tiri');
}
export function setRolls(list) { pubRolls = list; loadedPub = true; mergeRolls(); }
export function setGmRolls(list) { gmRolls = list; loadedGm = true; mergeRolls(); }
/* ---------- pannello: [n] [dado] + [mod], vantaggio/normale/svantaggio, motivo, segreto, Lancia ---------- */
// La formula esce da qui (es. 2d6+3); vantaggio e svantaggio valgono solo per un d20 (2d20kh1 / 2d20kl1).
// Formule libere (4d6kh3, 1d8+1d6…): dalla chat con /r.
const num = (id, lo, hi) => Math.max(lo, Math.min(hi, parseInt($(id).value, 10) || 0));
let adv = '';
function diceUI() {
  const d20 = $('dDie').value === '20';
  if (!d20) adv = '';
  $('advSeg').querySelectorAll('[data-adv]').forEach(b => { b.classList.toggle('on', b.dataset.adv === adv); b.disabled = !d20 && !!b.dataset.adv; });
  $('dCount').disabled = !!adv;                     // con vantaggio/svantaggio si tira un d20 (due, tenendone uno)
}
function diceFormula() {
  const n = num('dCount', 1, 20), die = $('dDie').value, m = num('mod', -30, 30);
  const base = adv ? (adv === 'adv' ? '2d20kh1' : '2d20kl1') : n + 'd' + die;
  return base + (m ? (m > 0 ? '+' + m : String(m)) : '');
}
$('advSeg').querySelectorAll('[data-adv]').forEach(b => b.onclick = () => { adv = b.dataset.adv; diceUI(); });
$('dDie').onchange = diceUI;
// frecce ▴▾ accanto ai numeri (sul telefono le frecce del campo non ci sono)
document.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => {
  const i = $(b.dataset.sp); if (i.disabled) return;
  i.value = Math.max(+i.min, Math.min(+i.max, (parseInt(i.value, 10) || 0) + Number(b.dataset.v)));
});
['dCount', 'mod'].forEach(id => $(id).addEventListener('change', e => { const i = e.target; i.value = num(id, +i.min, +i.max); }));
$('rollGo').onclick = () => roll(diceFormula());
$('rollLabel').addEventListener('keydown', e => { if (e.key === 'Enter') $('rollGo').click(); });
diceUI();
$('clearRolls').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  // tutto: tiri pubblici (anche i vecchi segnaposto), segreti del Master e dei giocatori
  // anche quelli più vecchi degli ultimi 40 che si vedono (solo il Master svuota: li legge tutti)
  let refs = [];
  try { refs = (await Promise.all(['rolls', 'gmRolls'].map(c => getDocs(collection(db, 'tables', tid, c))))).flatMap(q => q.docs.map(d => d.ref)); }
  catch { refs = pubRolls.map(r => doc(db, 'tables', tid, 'rolls', r.id)).concat(gmRolls.map(r => doc(db, 'tables', tid, 'gmRolls', r.id))); }
  try { for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); } } catch (er) { toast(errMsg(er), true); }
};

/* ---------- storico e riquadro ---------- */
export const detText = r => (r.parts || []).map((pt, i) => (i > 0 || pt.sign < 0 ? (pt.sign < 0 ? ' − ' : ' + ') : '') +
  (pt.dice ? '[' + pt.dice.map(x => x.k ? (x.v ? x.r + '→' + x.v : x.r) : '(' + x.r + ')').join(', ') + ']' : pt.value)).join('');
let seenRolls = null, ultimoTs = 0;
function renderRolls() {
  const box = $('rolls'), rolls = S.rolls;
  // i tiri già presenti all'apertura finiscono solo nello storico; il riquadro compare per quelli nuovi.
  // Nuovo = mai visto e più recente di tutti quelli visti: svuotando lo storico rientrano nell'elenco (che mostra gli
  // ultimi 40) i tiri più vecchi, e prima comparivano al centro come se fossero stati appena tirati
  const fresh = seenRolls ? rolls.filter(r => !seenRolls.has(r.id) && !shown.has(r.id) && (r.ts || 0) > ultimoTs) : [];
  if (S.rollsLoaded) { seenRolls = new Set(rolls.map(r => r.id)); rolls.forEach(r => { if ((r.ts || 0) > ultimoTs) ultimoTs = r.ts || 0; }); }
  fresh.slice(0, 4).reverse().forEach(r => {
    shown.add(r.id);
    rollPopup(r);
  });
  box.innerHTML = rolls.map(r => '<div class="roll' + (r.crit ? ' ' + r.crit : '') + '" style="border-left-color:' + userColor(r.by) + '">' +
    '<div class="top"><div><span class="who" style="color:' + userColor(r.by) + '">' + esc(r.name || memberName(r.by)) + '</span>' + (r.label ? '<span class="small muted"> · ' + esc(r.label) + '</span>' : '') +
      (r.secret ? '<span class="badge">' + ic('lucchetto') + ' segreto</span>' : '') + (r.crit === 'max' ? '<span class="badge c">20 naturale!</span>' : r.crit === 'min' ? '<span class="badge">1 naturale</span>' : '') + '</div>' +
    '<div class="tot">' + esc(r.total) + '</div></div><div class="det">' + esc(formulaVista(r.formula) + ' → ' + detText(r)) + ' · ' + new Date(r.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</div>' +
    (r.nota ? '<div class="det rn">' + esc(r.nota) + '</div>' : '') + '</div>').join('') ||
    '<p class="small muted">Nessun tiro ancora.</p>';
}
// riquadro in basso: resta circa 6 secondi (clic per chiuderlo subito)
function rollPopup(r) {
  const d = document.createElement('div');
  d.className = 'rpop' + (r.crit ? ' ' + r.crit : ''); d.style.borderLeftColor = userColor(r.by);
  d.innerHTML = '<span class="rt"></span><span class="ri"><div class="rw"></div><div class="rd"></div></span>';
  d.querySelector('.rt').textContent = r.total;
  const w = d.querySelector('.rw'); w.style.color = userColor(r.by);
  w.textContent = (r.name || memberName(r.by)) + (r.label ? ' · ' + r.label : '') + (r.secret ? '  · segreto' : '') + (r.crit === 'max' ? '  · 20 naturale!' : r.crit === 'min' ? '  · 1 naturale' : '');
  d.querySelector('.rd').textContent = r.parts.length ? formulaVista(r.formula) + ' → ' + detText(r) : formulaVista(r.formula);
  if (r.nota) { const n = document.createElement('div'); n.className = 'rn'; n.textContent = r.nota; d.querySelector('.ri').appendChild(n); }
  const box = $('rollPops'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 400); };
  d.onclick = close; setTimeout(close, 6000);
}
on('tiri', renderRolls);
on('membri', renderRolls);
