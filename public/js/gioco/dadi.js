// Dadi: formule (1d20+5, 4d6kh3, 2d20kl1…), storico condiviso e riquadro del risultato in basso.
// I tiri li fa il server (functions/controlli.js): il browser manda solo la formula.
import { db, doc, writeBatch, chiama } from '../firebase.js';
import { $, S, tid, on, emit, toast, errMsg, esc, confirmInline, memberName, userColor } from './stato.js';

// Il tiro lo fa il server (funzione «tira»): nessuno può truccare il risultato dal proprio browser.
// secret: tiro segreto, salvato in gmRolls. Del Master: lo vede solo lui. Di un giocatore: lo vedono lui e il Master,
//   gli altri vedono solo un segnaposto («ha fatto un tiro segreto»). Se non è indicato, vale la casella 🔒 del pannello.
// opt.ini: id della pedina, se è il tiro d'iniziativa (il combattimento lo usa da solo)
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
    const r = await chiama('tira', data);
    wait.remove();
    if (r && r.stub) shown.add(r.stub);
    // il risultato si mostra appena risponde il server, senza aspettare che arrivi dal database
    if (r && r.id && r.total !== undefined && !shown.has(r.id)) { shown.add(r.id); rollPopup(r); }
    return r;
  } catch (er) { wait.remove(); toast(er.message, true); return null; }
  finally { busy--; }
}
function pendingPopup(formula, label) {
  const d = document.createElement('div');
  d.className = 'rpop wait'; d.style.borderLeftColor = userColor(S.user.uid);
  d.innerHTML = '<span class="rt">🎲</span><span class="ri"><div class="rw"></div><div class="rd">tiro in corso…</div></span>';
  d.querySelector('.rw').textContent = (label ? label + ' · ' : '') + formula;
  $('rollPops').appendChild(d);
  return d;
}
// all'apertura del tavolo e poi ogni 10 minuti (con la pagina in primo piano) si «sveglia» il server dei dadi,
// così il primo tiro non aspetta qualche secondo che parta
function warm() { if (document.visibilityState === 'visible') { chiama('tira', { warm: true }).catch(() => {}); chiama('muovi', { warm: true }).catch(() => {}); } }
setTimeout(warm, 1500);
setInterval(warm, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') warm(); });
// i tiri arrivano da due raccolte (pubblici e segreti): si uniscono in ordine di tempo
let pubRolls = [], gmRolls = [], loadedPub = false, loadedGm = false;
// il segnaposto di un tiro segreto sparisce per chi vede anche il tiro vero (il Master e chi l'ha fatto)
function mergeRolls() {
  const real = new Set(gmRolls.map(r => r.stub).filter(Boolean));
  S.rolls = pubRolls.filter(r => !real.has(r.id)).concat(gmRolls).sort((a, b) => b.ts - a.ts).slice(0, 40);
  S.rollsLoaded = loadedPub && loadedGm;
  emit('tiri');
}
const isStub = r => !!r.hid;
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
  try { const b = writeBatch(db); S.rolls.forEach(r => b.delete(doc(db, 'tables', tid, r.secret ? 'gmRolls' : 'rolls', r.id))); await b.commit(); } catch (er) { toast(errMsg(er), true); }
};

/* ---------- storico e riquadro ---------- */
export const detText = r => (r.parts || []).map((pt, i) => (i > 0 || pt.sign < 0 ? (pt.sign < 0 ? ' − ' : ' + ') : '') +
  (pt.dice ? '[' + pt.dice.map(x => x.k ? x.r : '(' + x.r + ')').join(', ') + ']' : pt.value)).join('');
let seenRolls = null;
function renderRolls() {
  const box = $('rolls'), rolls = S.rolls;
  // i tiri già presenti all'apertura finiscono solo nello storico; il riquadro compare per quelli nuovi
  const fresh = seenRolls ? rolls.filter(r => !seenRolls.has(r.id) && !shown.has(r.id)) : [];
  if (S.rollsLoaded) seenRolls = new Set(rolls.map(r => r.id));
  fresh.slice(0, 4).reverse().forEach(r => {
    shown.add(r.id);
    // il segnaposto aspetta un attimo: se nel frattempo arriva il tiro vero (Master), si mostra solo quello
    if (isStub(r)) setTimeout(() => { if (S.rolls.some(x => x.id === r.id)) rollPopup(r); }, 900);
    else rollPopup(r);
  });
  box.innerHTML = rolls.map(r => isStub(r) ? stubHTML(r) : '<div class="roll' + (r.crit ? ' ' + r.crit : '') + '" style="border-left-color:' + userColor(r.by) + '">' +
    '<div class="top"><div><span class="who" style="color:' + userColor(r.by) + '">' + esc(r.name || memberName(r.by)) + '</span>' + (r.label ? '<span class="small muted"> · ' + esc(r.label) + '</span>' : '') +
      (r.secret ? '<span class="badge">🔒 segreto</span>' : '') + (r.crit === 'max' ? '<span class="badge c">20 naturale!</span>' : r.crit === 'min' ? '<span class="badge">1 naturale</span>' : '') + '</div>' +
    '<div class="tot">' + esc(r.total) + '</div></div><div class="det">' + esc(r.formula + ' → ' + detText(r)) + ' · ' + new Date(r.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</div></div>').join('') ||
    '<p class="small muted">Nessun tiro ancora.</p>';
}
function stubHTML(r) {
  return '<div class="roll stub" style="border-left-color:' + userColor(r.by) + '"><div class="top"><div><span class="who" style="color:' + userColor(r.by) + '">' + esc(r.name || memberName(r.by)) + '</span>' +
    '<span class="small muted"> · tiro segreto</span><span class="badge">🔒</span></div><div class="tot">?</div></div>' +
    '<div class="det">lo vede solo il Master · ' + new Date(r.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</div></div>';
}
// riquadro in basso: resta circa 6 secondi (clic per chiuderlo subito)
function rollPopup(r) {
  if (isStub(r)) r = Object.assign({}, r, { total: '?', label: 'tiro segreto', formula: 'lo vede solo il Master', parts: [] });
  const d = document.createElement('div');
  d.className = 'rpop' + (r.crit ? ' ' + r.crit : ''); d.style.borderLeftColor = userColor(r.by);
  d.innerHTML = '<span class="rt"></span><span class="ri"><div class="rw"></div><div class="rd"></div></span>';
  d.querySelector('.rt').textContent = r.total;
  const w = d.querySelector('.rw'); w.style.color = userColor(r.by);
  w.textContent = (r.name || memberName(r.by)) + (r.label ? ' · ' + r.label : '') + (r.secret ? '  🔒' : '') + (r.crit === 'max' ? '  · 20 naturale!' : r.crit === 'min' ? '  · 1 naturale' : '');
  d.querySelector('.rd').textContent = r.parts.length ? r.formula + ' → ' + detText(r) : r.formula;
  const box = $('rollPops'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 400); };
  d.onclick = close; setTimeout(close, 6000);
}
on('tiri', renderRolls);
on('membri', renderRolls);
