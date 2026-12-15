// Attacchi con la conferma del Master.
//  1. Chi attacca sceglie l'attacco (plancia del personaggio, o ⚔ nella scheda della creatura per il Master) e poi
//     tocca il bersaglio sulla mappa, in 2D o in 3D. Il giocatore solo nel suo turno di combattimento.
//  2. Il server tira per colpire (funzione «attacca», functions/controlli.js) e lascia l'attacco «in attesa»:
//     il giocatore vede subito il tiro, il tiro del Master resta segreto.
//  3. Il Master vede una carta: Colpito (Critico col 20 naturale) / Mancato / Modifica (danni scritti a mano) / ✕.
//     Confermando, i danni si tirano da soli (raddoppiando i dadi sul critico) e i PF scendono al momento del colpo.
//  4. Tutti vedono l'attacco in scena: in 3D animazioni ed effetti (colpi3d.js), in 2D affondo, lampo e numeri.
// Dati: tables/{t}/attacchi/{id} (li crea il server; il Master scrive solo stato, danni e cri).
import { ic } from '../icone.js';
import { db, doc, collection, onSnapshot, query, orderBy, limit, updateDoc, writeBatch, chiama } from '../firebase.js';
import { $, S, tid, isGm, toast, errMsg, esc, hooks } from './stato.js';
import { v3 } from './modelli3d.js';
import { attacco3D } from './colpi3d.js';
import { combatOn, turnoDi } from './combattimento.js';
import { armaDi } from './creature3d.js';
import { nameHidden } from './pedine.js';

const A = { list: [], primo: true, giocati: new Set(), occupati: new Set(), mod: '', applica: {}, coda: Promise.resolve(), mira: null };
const ref = id => doc(db, 'tables', tid, 'attacchi', id);
const tok = id => S.tokens.find(t => t.id === id);
const nome = id => { const t = tok(id); return !t ? '?' : (!isGm() && nameHidden(t)) ? 'Creatura' : (t.name || 'Creatura'); };
// critico: si raddoppiano i dadi, non i bonus (come la scheda)
export const raddoppia = f => String(f || '').replace(/(\d*)d(\d+)/g, (m, n, s) => (2 * (Number(n) || 1)) + 'd' + s);

/* ---------- che colpo è (animazione) e che danno fa (effetto) ---------- */
const RX = [
  ['arco', /arco|balestr|frecci|dardo|fionda|giavellott|lancia(?!re)|sputo|raggio/i],
  ['affondo', /pugnal|stocco|tridente|morso|pungiglion|corno|becco|forcone|picca|rapier/i],
  ['fendente', /spada|scimitarr|ascia|scure|falc|mazza|martell|alabard|bastone|randell|clava|frusta|artigl|coda|mazzafrust|maglio|tirapugni|lama/i],
];
export function kindDi(nomeArma, t) {
  const n = String(nomeArma || '');
  for (const [k, re] of RX) if (re.test(n)) return k;
  const a = t ? armaDi(t) : '';                          // l'arma in mano alla creatura 3D
  return a === 'arco' ? 'arco' : a === 'pugnale' ? 'affondo' : a && a !== '-' ? 'fendente' : 'pugni';
}
export const tipoDi = (testo, kind) => {
  const m = String(testo || '').toLowerCase().match(/taglient|perforant|contundent|fuoco|freddo|fulmine|tuono|acido|veleno|necrotic|radios|psichic|forza/);
  if (m) return ({ taglient: 'taglienti', perforant: 'perforanti', contundent: 'contundenti', necrotic: 'necrotici', radios: 'radiosi', psichic: 'psichici' })[m[0]] || m[0];
  return kind === 'fendente' ? 'taglienti' : kind === 'pugni' ? 'contundenti' : 'perforanti';
};

/* ---------- 1. scelta del bersaglio ---------- */
// info = { arma, bon, adv, dmg, tipo, kind }. forza: il Master dalla scheda della creatura, anche fuori combattimento.
// Restituisce true se se ne occupa (altrimenti chi chiama fa il tiro semplice di prima).
export function avviaAttacco(da, info, forza) {
  const t = tok(da); if (!t) return false;
  if (!forza && !combatOn()) return false;
  if (!isGm() && !turnoDi(da)) { toast('Puoi attaccare solo nel tuo turno', true); return true; }
  const kind = info.kind || kindDi(info.arma, t);
  A.mira = { da, info: Object.assign({}, info, { kind, tipo: tipoDi(info.tipo, kind) }) };
  let b = $('attMira');
  if (!b) { b = document.createElement('div'); b.id = 'attMira'; document.body.appendChild(b); }
  b.innerHTML = ic('armi') + ' <b></b>: tocca il bersaglio <span class="small">· Esc per annullare</span> <button class="cbIcon" title="Annulla">✕</button>';
  b.querySelector('b').textContent = info.arma || 'Attacco';
  b.querySelector('button').onclick = fineMira;
  b.hidden = false;
  document.body.classList.add('mira');
  return true;
}
function fineMira() { A.mira = null; const b = $('attMira'); if (b) b.hidden = true; document.body.classList.remove('mira'); }
// clic su una pedina mentre si sceglie il bersaglio (pedine.js in 2D, vista3d.js in 3D)
hooks.mira = id => {
  if (!A.mira) return false;
  if (id === A.mira.da) { toast('Scegli un bersaglio diverso da chi attacca'); return true; }
  const m = A.mira; fineMira();
  chiama('attacca', Object.assign({ tid, da: m.da, a: id }, m.info)).catch(er => toast(errMsg(er), true));
  return true;
};
hooks.attacca = (da, info, forza) => avviaAttacco(da, info, forza);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && A.mira) { e.stopPropagation(); fineMira(); } }, true);

/* ---------- 2. ascolto ---------- */
export function startAttacchi() {
  onSnapshot(query(collection(db, 'tables', tid, 'attacchi'), orderBy('ts', 'desc'), limit(20)), s => {
    A.list = s.docs.map(d => Object.assign({ id: d.id }, d.data()));
    // all'apertura del tavolo gli attacchi già decisi non si rivedono
    if (A.primo) { A.list.forEach(a => { if (a.stato !== 'attesa') A.giocati.add(a.id); }); A.primo = false; }
    render(); gioca(); pulisci();
  }, () => {});
}

/* ---------- 3. carte del Master e attesa di chi ha attaccato ---------- */
// tiro per colpire: nell'attacco (giocatori) o nel tiro segreto del Master (gmRolls, già tra i tiri)
function tiroDi(a) {
  if (a.tot !== undefined) return { d20: a.d20, tot: a.tot, crit: a.crit, bon: a.bon };
  const r = (S.rolls || []).find(x => x.id === a.roll); if (!r) return null;
  const d = (r.parts[0] && r.parts[0].dice || []).filter(x => x.k)[0];
  return { d20: d ? d.r : '?', tot: r.total, crit: r.crit, bon: d ? r.total - d.r : 0 };
}
function render() {
  let box = $('attCarte');
  if (!box) { box = document.createElement('div'); box.id = 'attCarte'; document.body.appendChild(box); }
  const vecchio = Date.now() - 30 * 60 * 1000;
  const att = A.list.filter(a => a.stato === 'attesa' && a.ts > vecchio && (isGm() || a.by === S.user.uid)).reverse();
  box.innerHTML = att.map(a => {
    if (!isGm()) return '<div class="attCarta mia" data-id="' + a.id + '">' + ic('armi') + ' <b>' + esc(a.arma) + '</b> su ' + esc(nome(a.a)) + ': <b>' + esc(a.tot) + '</b>' +
      '<span class="small"> · in attesa del Master…</span> <button class="btn small" data-k="x">Annulla</button></div>';
    const r = tiroDi(a), t = tok(a.a), ca = t && Number(t.ca) > 0 ? Number(t.ca) : 0, cri = r && r.crit === 'max', uno = r && r.crit === 'min';
    const sug = r && ca ? (cri || (!uno && r.tot >= ca) ? 'si' : 'no') : '';
    const mod = A.mod === a.id;
    return '<div class="attCarta" data-id="' + a.id + '"><div class="attT">' + ic('armi') + ' ' + esc(nome(a.da)) + ' attacca ' + esc(nome(a.a)) + '</div>' +
      '<div class="attR">' + esc(a.arma) + ': ' + (r ? '🎲 <b>' + esc(r.d20) + '</b> ' + (r.bon < 0 ? '− ' + Math.abs(r.bon) : '+ ' + r.bon) + ' = <b class="attTot">' + esc(r.tot) + '</b>' : '…') +
        (ca ? ' contro CA ' + ca : '') + (cri ? ' <span class="attCri">· 20 naturale!</span>' : uno ? ' <span class="small">· 1 naturale</span>' : '') + '</div>' +
      (a.dmg ? '<div class="small muted">Danni: ' + esc(cri ? raddoppia(a.dmg) : a.dmg) + (a.tipo ? ' ' + esc(a.tipo) : '') + '</div>' : '') +
      '<div class="attB"><button class="btn small ok' + (sug === 'si' ? ' sug' : '') + '" data-k="si">' + (cri ? 'Critico' : 'Colpito') + '</button>' +
        '<button class="btn small no' + (sug === 'no' ? ' sug' : '') + '" data-k="no">Mancato</button>' +
        '<button class="btn small' + (mod ? ' on' : '') + '" data-k="mod">Modifica</button><button class="cbIcon" data-k="x" title="Annulla l\'attacco">✕</button></div>' +
      (mod ? '<div class="attMod"><input type="number" min="0" max="9999" class="attDan" placeholder="Danni" aria-label="Danni">' +
        '<label class="small"><input type="checkbox" class="attCriC"' + (cri ? ' checked' : '') + '> critico</label><button class="btn small pri" data-k="modOk">Colpito</button></div>' : '') +
      '</div>';
  }).join('');
  if (A.mod) { const i = box.querySelector('.attDan'); if (i && document.activeElement !== i) i.focus(); }
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#attCarte [data-k]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id, a = A.list.find(x => x.id === id); if (!a) return;
  const k = b.dataset.k;
  if (k === 'x') return updateDoc(ref(id), { stato: 'annullato' }).catch(er => toast(errMsg(er), true));
  if (!isGm()) return;
  if (k === 'mod') { A.mod = A.mod === id ? '' : id; return render(); }
  if (k === 'modOk') {
    const c = b.closest('.attCarta'), v = parseInt(c.querySelector('.attDan').value, 10);
    if (!(v >= 0)) return toast('Scrivi i danni', true);
    return decidi(a, true, v, c.querySelector('.attCriC').checked);
  }
  decidi(a, k === 'si');
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('attDan')) { const b = e.target.closest('.attCarta').querySelector('[data-k="modOk"]'); if (b) b.click(); } });

// il Master decide: i danni (tirati, o scritti a mano) e lo stato; i PF li toglie al momento del colpo (gioca)
async function decidi(a, colpito, fissi, criFisso) {
  if (A.occupati.has(a.id)) return;
  A.occupati.add(a.id);
  try {
    const r = tiroDi(a), cri = fissi !== undefined ? !!criFisso : !!(r && r.crit === 'max');
    let danni = 0;
    if (colpito) {
      if (fissi !== undefined) danni = fissi;
      else if (a.dmg) {
        const t = tok(a.da), lab = ((t && nameHidden(t) ? '' : (t ? t.name + ' · ' : '')) + a.arma + (cri ? ': critico' : ': danni')).slice(0, 40);
        const rr = hooks.roll ? await hooks.roll(cri ? raddoppia(a.dmg) : a.dmg, lab, !!a.gm) : null;
        if (!rr) return;
        danni = Math.max(0, rr.total);
      } else { A.mod = a.id; render(); toast('Scrivi i danni e premi Colpito'); return; }
    }
    A.mod = '';
    A.applica[a.id] = colpito ? danni : 0;
    setTimeout(() => applica(a.id), 9000);                // se la scena non parte (altra scena, pagina nascosta…)
    await updateDoc(ref(a.id), colpito ? { stato: 'colpito', danni, cri } : { stato: 'mancato' });
  } catch (er) { toast(errMsg(er), true); delete A.applica[a.id]; }
  finally { A.occupati.delete(a.id); }
}
function applica(id) {
  if (!(id in A.applica)) return;
  const danni = A.applica[id], a = A.list.find(x => x.id === id); delete A.applica[id];
  const t = a && tok(a.a);
  if (!danni || !t || typeof t.hp !== 'number' || !hooks.changeTok) return;
  hooks.changeTok(t.id, { hp: Math.max(0, t.hp - danni) });
}
// il Master tiene pulita la raccolta: via gli attacchi decisi da più di 2 minuti
let pulito = 0;
function pulisci() {
  if (!isGm() || Date.now() - pulito < 60000) return;
  pulito = Date.now();
  const via = A.list.filter(a => a.stato !== 'attesa' && a.ts < Date.now() - 2 * 60 * 1000);
  if (!via.length) return;
  const b = writeBatch(db); via.forEach(a => b.delete(ref(a.id))); b.commit().catch(() => {});
}

/* ---------- 4. l'attacco in scena, per tutti ---------- */
function gioca() {
  A.list.slice().reverse().forEach(a => {
    if (a.stato === 'attesa' || A.giocati.has(a.id)) return;
    A.giocati.add(a.id);
    if (a.stato === 'annullato') return;
    A.coda = A.coda.then(() => scena(a)).catch(() => {});
  });
}
async function scena(a) {
  const t = tok(a.a), dan = a.danni || 0, hp = t && typeof t.hp === 'number' ? t.hp : null;
  // a terra dopo il colpo: niente reazione, cade e basta (chi ha deciso sa i PF di prima; gli altri lo sanno se sono già scesi)
  const morto = hp !== null && (a.id in A.applica ? hp - dan <= 0 : hp <= 0);
  const e = { colpito: a.stato === 'colpito', cri: !!a.cri, danni: dan, forte: !!(t && t.maxHp > 0 && dan >= t.maxHp / 2), morto };
  const impatto = () => applica(a.id);
  if (a.scene !== S.scene) return impatto();
  if (v3.on) { if (await attacco3D(a, e, impatto)) return; }
  else await attacco2D(a, e, impatto);
}

/* ---------- in 2D: affondo verso il bersaglio, lampo, numeri ---------- */
const tokEl = id => $('tokens') && $('tokens').querySelector('[data-id="' + id + '"]');
const wait = ms => new Promise(r => setTimeout(r, ms));
function scritta2D(el, html, cls, dur = 1300) {
  const d = document.createElement('div'); d.className = 'fxN ' + cls; d.innerHTML = html; document.body.appendChild(d);
  const t0 = performance.now();
  const f = () => {
    const u = Math.min(1, (performance.now() - t0) / dur), r = el.getBoundingClientRect(), k = u < .12 ? .6 + u / .12 * .7 : 1.3 - Math.min(.3, (u - .12) * 1.5);
    d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top - 8 - u * 50) + 'px'; d.style.opacity = u < .7 ? 1 : 1 - (u - .7) / .3;
    d.style.transform = 'translate(-50%,-50%) scale(' + k + ')';
    if (u < 1) requestAnimationFrame(f); else d.remove();
  }; f();
}
async function attacco2D(a, e, impatto) {
  const ea = tokEl(a.da), eb = tokEl(a.a);
  if (!eb) { impatto(); return; }
  const ra = ea && ea.getBoundingClientRect(), rb = eb.getBoundingClientRect();
  const dx = ra ? (rb.left + rb.width / 2) - (ra.left + ra.width / 2) : 0, dy = ra ? (rb.top + rb.height / 2) - (ra.top + ra.height / 2) : 0;
  if (ea && a.kind === 'arco') {
    ea.animate([{ translate: '0 0' }, { translate: (-dx * .06) + 'px ' + (-dy * .06) + 'px' }, { translate: '0 0' }], { duration: 260 });
    const f = document.createElement('div'); f.className = 'fx2Freccia'; document.body.appendChild(f);
    const x0 = ra.left + ra.width / 2, y0 = ra.top + ra.height / 2, ang = Math.atan2(dy, dx) * 180 / Math.PI;
    await f.animate([{ transform: 'translate(' + x0 + 'px,' + y0 + 'px) rotate(' + ang + 'deg)' }, { transform: 'translate(' + (x0 + dx) + 'px,' + (y0 + dy) + 'px) rotate(' + ang + 'deg)' }],
      { duration: Math.min(450, 120 + Math.hypot(dx, dy) * .6), easing: 'linear' }).finished.catch(() => {});
    f.remove();
  } else if (ea) {
    const k = Math.min(.45, 40 / Math.max(1, Math.hypot(dx, dy)) + .2);
    ea.animate([{ translate: '0 0' }, { translate: (dx * k) + 'px ' + (dy * k) + 'px', offset: .45 }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' });
    await wait(170);
  }
  if (!e.colpito) {
    const s = Math.max(8, rb.width * .25), lx = -dy / (Math.hypot(dx, dy) || 1) * s, ly = dx / (Math.hypot(dx, dy) || 1) * s;
    eb.animate([{ translate: '0 0' }, { translate: lx + 'px ' + ly + 'px', offset: .35 }, { translate: '0 0' }], { duration: 420, easing: 'ease-out' });
    scritta2D(eb, 'Mancato', 'man');
    impatto(); await wait(400); return;
  }
  eb.animate([{ filter: 'none' }, { filter: 'brightness(1.6) sepia(1) saturate(6) hue-rotate(-30deg) drop-shadow(0 0 10px ' + (e.cri ? '#ffc84a' : '#ff3a1a') + ')', offset: .15 }, { filter: 'none' }], { duration: e.cri ? 480 : 340 });
  const anello = document.createElement('div'); anello.className = 'fx2Anello' + (e.cri ? ' cri' : '');
  anello.style.left = (rb.left + rb.width / 2) + 'px'; anello.style.top = (rb.top + rb.height / 2) + 'px'; anello.style.width = anello.style.height = rb.width + 'px';
  document.body.appendChild(anello); setTimeout(() => anello.remove(), 500);
  if (e.cri) { const vp = $('viewport'); if (vp) vp.animate([{ translate: '0 0' }, { translate: '6px -4px' }, { translate: '-5px 5px' }, { translate: '4px 3px' }, { translate: '0 0' }], { duration: 300 }); }
  const tipo = esc(a.tipo || '');
  scritta2D(eb, (e.cri ? 'CRITICO!<br>' : '') + '−' + e.danni + (tipo ? '<small>' + tipo + '</small>' : ''), e.cri ? 'cri' : 'dan', e.cri ? 1700 : 1300);
  impatto();
  await wait(500);
}
