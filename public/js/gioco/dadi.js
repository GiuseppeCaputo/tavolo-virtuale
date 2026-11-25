// Dadi: formule (1d20+5, 4d6kh3, 2d20kl1…), storico condiviso e riquadro del risultato in basso.
// Per ora il tiro avviene nel browser di chi lancia; nel passo 3 lo farà il server.
import { db, doc, collection, setDoc, writeBatch } from '../firebase.js';
import { $, S, tid, isGm, on, emit, toast, errMsg, esc, confirmInline, memberName, userColor } from './stato.js';

function rnd(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + (a[0] % n); }
// Formula: termini separati da + o −, ognuno "NdM" (anche con khN / klN) oppure un numero
export function rollFormula(f) {
  const src = String(f).replace(/\s+/g, '').toLowerCase().replace(/−/g, '-');
  if (!src || src.length > 80) throw new Error('Formula non valida');
  const parts = [], re = /([+-]?)([^+-]+)/g; let m, total = 0, crit = '';
  while ((m = re.exec(src))) {
    const sign = m[1] === '-' ? -1 : 1, term = m[2];
    const dm = term.match(/^(\d*)d(\d+)(k[hl]\d+)?$/);
    if (dm) {
      const n = Math.max(1, Math.min(100, Number(dm[1] || 1))), sides = Number(dm[2]);
      if (sides < 2 || sides > 1000) throw new Error('Dado non valido: d' + sides);
      const dice = Array.from({ length: n }, () => ({ r: rnd(sides), k: true }));
      if (dm[3]) {
        const keep = Math.max(1, Math.min(n, Number(dm[3].slice(2)))), high = dm[3][1] === 'h';
        const order = dice.map((d, i) => i).sort((a, b) => high ? dice[b].r - dice[a].r : dice[a].r - dice[b].r);
        dice.forEach(d => d.k = false); order.slice(0, keep).forEach(i => dice[i].k = true);
      }
      const sum = dice.filter(d => d.k).reduce((a, d) => a + d.r, 0);
      total += sign * sum; parts.push({ sign, dice });
      const kept = dice.filter(d => d.k);
      if (sides === 20 && kept.length === 1) crit = kept[0].r === 20 ? 'max' : kept[0].r === 1 ? 'min' : crit;
    } else if (/^\d+$/.test(term)) { const v = Number(term); total += sign * v; parts.push({ sign, value: v }); }
    else throw new Error('Formula non valida: ' + term);
  }
  if (!parts.length) throw new Error('Formula non valida');
  return { total, parts, crit };
}

// secret: tiro segreto del Master, salvato in gmRolls (lo leggono solo i Master)
export async function roll(formula, label, secret) {
  let r;
  try { r = rollFormula(formula); } catch (er) { return toast(er.message, true); }
  if (label === undefined) { label = $('rollLabel').value.trim(); $('rollLabel').value = ''; }
  if (secret === undefined) secret = isGm() && $('secret').checked;
  const u = S.user, data = { by: u.uid, name: u.displayName || memberName(u.uid), formula: String(formula).slice(0, 80), label: String(label).slice(0, 40), total: r.total, parts: r.parts, crit: r.crit, ts: Date.now() };
  if (secret) data.secret = true;
  try { await setDoc(doc(collection(db, 'tables', tid, secret ? 'gmRolls' : 'rolls')), data); } catch (er) { toast(errMsg(er), true); }
}
// i tiri arrivano da due raccolte (pubblici e segreti): si uniscono in ordine di tempo
let pubRolls = [], gmRolls = [], loadedPub = false, loadedGm = false;
function mergeRolls() {
  S.rolls = pubRolls.concat(gmRolls).sort((a, b) => b.ts - a.ts).slice(0, 40);
  S.rollsLoaded = loadedPub && (loadedGm || !isGm());
  emit('tiri');
}
export function setRolls(list) { pubRolls = list; loadedPub = true; mergeRolls(); }
export function setGmRolls(list) { gmRolls = list; loadedGm = true; mergeRolls(); }
const modStr = () => { const m = parseInt($('mod').value, 10) || 0; return m ? (m > 0 ? '+' + m : String(m)) : ''; };
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => roll('1d' + b.dataset.d + modStr()));
$('advBtn').onclick = () => roll('2d20kh1' + modStr());
$('disBtn').onclick = () => roll('2d20kl1' + modStr());
$('rollBtn').onclick = () => { const f = $('formula').value.trim(); if (f) roll(f); };
$('formula').addEventListener('keydown', e => { if (e.key === 'Enter') $('rollBtn').click(); });
$('clearRolls').onclick = async e => {
  if (!confirmInline(e.currentTarget)) return;
  try { const b = writeBatch(db); S.rolls.forEach(r => b.delete(doc(db, 'tables', tid, r.secret ? 'gmRolls' : 'rolls', r.id))); await b.commit(); } catch (er) { toast(errMsg(er), true); }
};

/* ---------- storico e riquadro ---------- */
const detText = r => (r.parts || []).map((pt, i) => (i > 0 || pt.sign < 0 ? (pt.sign < 0 ? ' − ' : ' + ') : '') +
  (pt.dice ? '[' + pt.dice.map(x => x.k ? x.r : '(' + x.r + ')').join(', ') + ']' : pt.value)).join('');
let seenRolls = null;
function renderRolls() {
  const box = $('rolls'), rolls = S.rolls;
  // i tiri già presenti all'apertura finiscono solo nello storico; il riquadro compare per quelli nuovi
  const fresh = seenRolls ? rolls.filter(r => !seenRolls.has(r.id)) : [];
  if (S.rollsLoaded) seenRolls = new Set(rolls.map(r => r.id));
  fresh.slice(0, 4).reverse().forEach(rollPopup);
  box.innerHTML = rolls.map(r => '<div class="roll' + (r.crit ? ' ' + r.crit : '') + '" style="border-left-color:' + userColor(r.by) + '">' +
    '<div class="top"><div><span class="who" style="color:' + userColor(r.by) + '">' + esc(r.name || memberName(r.by)) + '</span>' + (r.label ? '<span class="small muted"> · ' + esc(r.label) + '</span>' : '') +
      (r.secret ? '<span class="badge">🔒 segreto</span>' : '') + (r.crit === 'max' ? '<span class="badge c">20 naturale!</span>' : r.crit === 'min' ? '<span class="badge">1 naturale</span>' : '') + '</div>' +
    '<div class="tot">' + esc(r.total) + '</div></div><div class="det">' + esc(r.formula + ' → ' + detText(r)) + ' · ' + new Date(r.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</div></div>').join('') ||
    '<p class="small muted">Nessun tiro ancora.</p>';
}
// riquadro in basso: resta circa 6 secondi (clic per chiuderlo subito)
function rollPopup(r) {
  const d = document.createElement('div');
  d.className = 'rpop' + (r.crit ? ' ' + r.crit : ''); d.style.borderLeftColor = userColor(r.by);
  d.innerHTML = '<span class="rt"></span><span class="ri"><div class="rw"></div><div class="rd"></div></span>';
  d.querySelector('.rt').textContent = r.total;
  const w = d.querySelector('.rw'); w.style.color = userColor(r.by);
  w.textContent = (r.name || memberName(r.by)) + (r.label ? ' · ' + r.label : '') + (r.secret ? '  🔒' : '') + (r.crit === 'max' ? '  · 20 naturale!' : r.crit === 'min' ? '  · 1 naturale' : '');
  d.querySelector('.rd').textContent = r.formula + ' → ' + detText(r);
  const box = $('rollPops'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 400); };
  d.onclick = close; setTimeout(close, 6000);
}
on('tiri', renderRolls);
on('membri', renderRolls);
