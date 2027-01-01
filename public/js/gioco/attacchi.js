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
import { db, doc, collection, onSnapshot, query, orderBy, limit, updateDoc, writeBatch, getDoc, chiama } from '../firebase.js';
import { $, S, tid, isGm, toast, errMsg, esc, hooks, emit, on } from './stato.js';
import { v3 } from './modelli3d.js';
import { attacco3D, mira3D, giraContro, SPADA_CUR, numero3D } from './colpi3d.js';
import { sheetRef, fill } from './scheda.js';
import { acValue } from './regole.js';
import { findMon, loadBest } from './bestiario.js';
import { combatOn, turnoDi, turnoKey } from './combattimento.js';
import { armaDi } from './creature3d.js';
import { nameHidden, isDown } from './pedine.js';
import { fineMuovi } from './movimento.js';
import { condAttacco, somma, resisteTutto, caEffetti, nonAttacca } from './condizioni.js';
import { incapacitato } from './condregole.js';
import { auto } from './regoleauto.js';
import { copertura } from './copertura.js';
import { notaTiro } from './perche.js';

const A = { list: [], primo: true, giocati: new Set(), occupati: new Set(), mod: '', applica: {}, coda: Promise.resolve(), mira: null, fase: {}, ca: {}, girati: new Set(), noCop: new Set() };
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
// partito: chiamata quando l'attacco è davvero partito (bersaglio scelto e accettato dal server): solo allora si
// consuma l'Azione (plancia.js, barramaster.js); annullando la mira non si consuma niente
export function avviaAttacco(da, info, forza, partito) {
  const t = tok(da); if (!t) return false;
  if (!forza && !combatOn()) return false;
  if (!isGm() && !turnoDi(da) && !info.reaz) { toast('Puoi attaccare solo nel tuo turno', true); return true; }
  if (inAttesa().length) { toast('C\'è già un attacco in attesa del Master', true); return true; }
  const kind = info.kind || kindDi(info.arma, t);
  A.mira = { da, partito, info: Object.assign({}, info, { kind, tipo: tipoDi(info.tipo, kind) }) };
  chiama('attacca', { warm: true }).catch(() => {});   // sveglia il server mentre si sceglie il bersaglio
  let b = $('attMira');
  if (!b) { b = document.createElement('div'); b.id = 'attMira'; document.body.appendChild(b); }
  b.classList.remove('tsBox');
  b.innerHTML = ic('armi') + ' <b></b>: tocca il bersaglio <span class="small">· Esc per annullare</span> <button class="cbIcon" title="Annulla">✕</button>';
  b.querySelector('b').textContent = info.arma || 'Attacco';
  b.querySelector('button').onclick = fineMira;
  b.hidden = isGm() ? false : true;              // il giocatore lo sa già (ha appena premuto l'attacco): basta il mirino; Esc annulla
  fineMuovi();                                   // scegliendo chi colpire, «Muovi» si chiude
  document.body.classList.add('mira');
  document.querySelectorAll('#tokens .token.attaccante').forEach(x => x.classList.remove('attaccante'));
  const el = tokEl(da); if (el) el.classList.add('attaccante');
  mira3D(da);
  return true;
}
// scegliere un bersaglio a portata per un'azione che non è un attacco (Afferrare, Spingere): cb(id) col bersaglio
// fuori: anche fuori dal combattimento (incantesimi con TS su un bersaglio)
export function scegliBersaglio(da, info, cb, fuori) {
  if (!avviaAttacco(da, Object.assign({ kind: 'pugni' }, info, fuori && !combatOn() ? { reaz: true } : {}), fuori && !combatOn())) return false;
  if (A.mira) A.mira.cb = cb;
  return true;
}
// fine del combattimento: niente più mira, e il Master chiude gli attacchi ancora da decidere
on('fineCombattimento', () => {
  if (A.mira) fineMira();
  if (isGm()) A.list.filter(a => a.stato === 'attesa').forEach(a => updateDoc(ref(a.id), { stato: 'annullato' }).catch(() => {}));
});
function fineMira() {
  A.mira = null; const b = $('attMira'); if (b) b.hidden = true; document.body.classList.remove('mira');
  document.querySelectorAll('#tokens .token.attaccante').forEach(x => x.classList.remove('attaccante'));
  mira3D(null);
}
/* ---------- portata e gittata ---------- */
// distanza in metri tra due pedine, da bordo a bordo (caselle da 1,5 m, le diagonali contano una casella)
export function distanza(a, b) {
  const sa = a.size || 1, sb = b.size || 1;
  const gx = Math.max(0, a.x - (b.x + sb), b.x - (a.x + sa)), gy = Math.max(0, a.y - (b.y + sb), b.y - (a.y + sa));
  return (Math.max(gx, gy) + 1) * 1.5;
}
const giocatore = t => !!t.owner && (S.members || []).some(m => m.id === t.owner && m.role !== 'gm');
// l'attacco arriva al bersaglio? info: { mischia, portata (m), distanza, gitt: [normale, lunga] } (senza: non si controlla)
// → { ok, adv (-1 se svantaggio), perche, lancio (arma da mischia lanciata) }
export function portata(info, da, bt) {
  if (info.mischia === undefined && info.distanza === undefined && !info.gitt) return { ok: true, adv: 0 };
  const d = distanza(da, bt), m = n => n.toLocaleString('it-IT') + ' m', por = info.portata || 1.5;
  if (info.mischia && d <= por) return { ok: true, adv: 0 };
  if (info.gitt || info.distanza) {
    const [g1, g2] = info.gitt || [Infinity, Infinity];
    if (d > g2) return { ok: false, perche: nome(bt.id) + ' è a ' + m(d) + ': fuori gittata (' + m(g2) + ')' };
    const motivi = [];
    if (d > g1) motivi.push('oltre ' + m(g1));
    // un nemico a 1,5 m da chi tira (in piedi, visibile): svantaggio
    const vicino = S.tokens.some(o => o.id !== da.id && !o.hidden && !isDown(o) && giocatore(o) !== giocatore(da) && distanza(o, da) <= 1.5);
    if (vicino) motivi.push('un nemico a 1,5 m');
    return { ok: true, adv: motivi.length ? -1 : 0, perche: motivi.join(', '), lancio: !!info.mischia };
  }
  return { ok: false, perche: nome(bt.id) + ' è a ' + m(d) + ': fuori portata (' + m(por) + ')' };
}
// clic su una pedina mentre si sceglie il bersaglio (pedine.js in 2D, vista3d.js in 3D)
hooks.mira = id => {
  if (!A.mira) return false;
  if (id === A.mira.da) { toast('Scegli un bersaglio diverso da chi attacca'); return true; }
  const da = tok(A.mira.da), bt = tok(id);
  // Doppio fendente (plancia.js): un'altra creatura, entro 1,5 m da quella colpita
  const vic = A.mira.info.vicinoA && tok(A.mira.info.vicinoA);
  if (vic && bt && (id === vic.id || distanza(vic, bt) > 1.5)) { toast(id === vic.id ? 'Doppio fendente: scegli un\'altra creatura' : 'Doppio fendente: dev\'essere entro 1,5 m da ' + nome(vic.id), true); return true; }
  if (da && bt) {
    const p = portata(A.mira.info, da, bt);
    if (!p.ok) {
      // il giocatore sceglie un altro bersaglio; il Master può forzare con un secondo clic sullo stesso
      if (!isGm()) { toast(p.perche + ': scegli un altro bersaglio', true); return true; }
      if (A.mira.forza !== id) { A.mira.forza = id; toast(p.perche + ' · clicca di nuovo per attaccare lo stesso', true); return true; }
    }
    if (A.mira.cb) { const cb = A.mira.cb; fineMira(); cb(id); return true; }   // non un attacco col server: lotta (scegliBersaglio)
    // Affascinato: non si attacca chi ti ha affascinato (il Master può forzare con un secondo clic)
    if (nonAttacca(da, bt)) {
      const pa = nome(A.mira.da) + ' è affascinato da ' + nome(id);
      if (!isGm()) { toast(pa + ': non può attaccarlo', true); return true; }
      if (A.mira.forzaFa !== id) { A.mira.forzaFa = id; toast(pa + ' · clicca di nuovo per attaccarlo lo stesso', true); return true; }
    }
    // copertura del bersaglio (regola «Copertura automatica»): mezza +2, tre quarti +5 alla CA; totale = non si bersaglia
    A.mira.cop = 0;
    if (auto('copertura')) {
      let g = 0; try { g = copertura([Math.floor(da.x), Math.floor(da.y)], [Math.floor(bt.x), Math.floor(bt.y)]).grado; } catch (e) { g = 0; }
      if (g === 3) {
        const pc = nome(id) + ' ha copertura totale';
        if (!isGm()) { toast(pc + ': non puoi bersagliarlo, scegli un altro bersaglio', true); return true; }
        if (A.mira.forzaCop !== id) { A.mira.forzaCop = id; toast(pc + ' · clicca di nuovo per attaccarlo lo stesso', true); return true; }
      } else A.mira.cop = g;
    }
    // vantaggio e svantaggio: gittata, Attacco irruento del bersaglio, condizioni di chi attacca e del bersaglio
    const c = condAttacco(da, bt, distanza(da, bt)), pro = c.adv.slice(), contro = c.dis.slice();
    if (bt.st && bt.st.irruento) pro.push(nome(id) + ' ha usato Attacco irruento');
    if (da.st && da.st.stud && da.st.stud === id) pro.push('Attacchi studiati');     // l'hai mancato: vantaggio (guerriero 13)
    // Marchio del cacciatore (ranger): contro il bersaglio marchiato +1d6 (1d10) danni, vantaggio dal 17°
    const mk = auto('ranger') && da.st && typeof da.st.mk === 'string' ? da.st.mk.split('|') : null;
    if (mk && mk[0] === id && !A.mira.mk) {
      A.mira.mk = true;
      A.mira.info = Object.assign({}, A.mira.info, { dmg: String(A.mira.info.dmg || '') + '+' + mk[1], pp: Object.assign({}, A.mira.info.pp || {}, { altro: ((A.mira.info.pp || {}).altro || []).concat('Marchio del cacciatore: +' + mk[1] + ' danni') }) });
      if (mk[2] === '1') pro.push('Precisione del cacciatore');
    }
    // Colpo frantumante (barbaro): +5 al prossimo attacco di un altro contro di lui
    if (bt.ef && bt.ef.frantuma && bt.ef.frantuma !== da.id && !A.mira.fran) { A.mira.fran = true; A.mira.info = Object.assign({}, A.mira.info, { bon: (Number(A.mira.info.bon) || 0) + 5, pp: Object.assign({}, A.mira.info.pp || {}, { altro: ((A.mira.info.pp || {}).altro || []).concat('Colpo frantumante: +5') }) }); }
    if (p.ok && p.adv < 0) contro.push(p.perche);
    // il perché, scritto nel tiro (lo vedono tutti nel riquadro del tiro e il Master sulla carta)
    // pp: il perché che arriva da chi attacca (plancia: vantaggio scelto, Attacco irruento, Indebolimento…)
    const pp = A.mira.info.pp || {};
    // Inafferrabile (ladro 18): nessun attacco contro di lui ha vantaggio, a meno che sia incapacitato (resta lo svantaggio)
    const inaf = bt.st && bt.st.inaf && auto('ladro') && !incapacitato(bt) && ((A.mira.info.adv || 0) > 0 || pro.length > 0 || (pp.pro || []).length > 0);
    if (inaf) { A.mira.info = Object.assign({}, A.mira.info, { adv: (A.mira.info.adv || 0) < 0 || contro.length || (pp.contro || []).length ? -1 : 0 }); pro.length = 0; }
    else if (pro.length || contro.length) {
      const adv = somma(A.mira.info.adv || 0, pro.length ? 1 : 0, contro.length ? -1 : 0);
      A.mira.info = Object.assign({}, A.mira.info, { adv });
    }
    const nota = notaTiro({ pro: inaf ? [] : (pp.pro || []).concat(pro), contro: (pp.contro || []).concat(contro), scelto: pp.scelto || 0, x: pp.x || 0,
      altro: [A.mira.cop === 1 ? 'Mezza copertura: CA +2' : A.mira.cop === 2 ? 'Tre quarti di copertura: CA +5' : '', inaf ? nome(id) + ' è inafferrabile: niente vantaggio' : ''].concat(pp.altro || []) });
    A.mira.info = Object.assign({}, A.mira.info, { nota, cop: A.mira.cop || 0 });
    if (p.lancio && distanza(da, bt) > (A.mira.info.portata || 1.5)) A.mira.info = Object.assign({}, A.mira.info, { kind: 'arco' });   // la lancia
  }
  const m = A.mira; fineMira();
  // subito una carta «tiro in corso…» (la vera arriva dal server poco dopo)
  A.invio = { da: m.da, a: id, arma: m.info.arma, ts: Date.now(), prima: new Set(A.list.map(a => a.id)) }; render();
  const inv = Object.assign({ tid, da: m.da, a: id }, m.info); delete inv.vicinoA; delete inv.pp; if (!inv.nota) delete inv.nota; if (!inv.cop) delete inv.cop;
  A.ultimoInv = Object.assign({}, inv);           // per ritirarlo (Fortuna dell'halfling)
  chiama('attacca', inv)
    .then(() => { if (m.partito) m.partito(); })
    .catch(er => { A.invio = null; render(); toast(errMsg(er), true); });
  return true;
};
hooks.attacca = (da, info, forza, partito) => avviaAttacco(da, info, forza, partito);
// ritira il mio attacco in attesa (Fortuna dell'halfling): annullato quello, lo stesso tiro di nuovo (l'azione non si spende di nuovo)
hooks.ritiraAttacco = (id, perche) => {
  const a = A.list.find(x => x.id === id), inv = A.ultimoInv;
  if (!a || a.stato !== 'attesa' || !inv || inv.da !== a.da || inv.a !== a.a) return toast('Questo attacco non si può più ritirare', true);
  updateDoc(ref(id), { stato: 'annullato' }).then(() => chiama('attacca', Object.assign({}, inv, { nota: ((inv.nota ? inv.nota + ' · ' : '') + (perche || 'Fortuna') + ': d20 ritirato').slice(0, 140) })))
    .catch(er => toast(errMsg(er), true));
};
document.body.style.setProperty('--curMira', SPADA_CUR);      // puntatore della mira (gioco.css)
document.addEventListener('keydown', e => { if (e.key === 'Escape' && A.mira) { e.stopPropagation(); fineMira(); } }, true);
hooks.fineMira = () => { if (A.mira) fineMira(); };      // Muovi annulla la mira (movimento.js)

/* ---------- 2. ascolto ---------- */
export function startAttacchi() {
  ascoltaEsiti();
  onSnapshot(query(collection(db, 'tables', tid, 'attacchi'), orderBy('ts', 'desc'), limit(20)), s => {
    A.list = s.docs.map(d => Object.assign({ id: d.id }, d.data()));
    // all'apertura del tavolo gli attacchi già decisi non si rivedono
    if (A.primo) { A.list.forEach(a => { if (a.stato !== 'attesa') A.giocati.add(a.id); }); A.primo = false; }
    // Doppio fendente: il mio attacco colpito → secondo attacco (plancia.js)
    A.list.forEach(a => { if (a.stato === 'colpito' && a.mast === 'Doppio fendente' && a.by === S.user.uid && !A.giocati.has(a.id) && !(A.fendenti || (A.fendenti = new Set())).has(a.id)) { A.fendenti.add(a.id); if (hooks.fendente) hooks.fendente(a); } });
    // mattoncini: attacchi contro una mia pedina → reazioni (prima dell'esito) e reazioni dopo il colpo (plancia.js)
    const mia = id => { const t = tok(id); return !!(t && t.owner === S.user.uid); };
    if (!A.visti) A.visti = new Set(A.list.map(a => a.id + a.stato));
    A.list.forEach(a => {
      const k = a.id + a.stato; if (A.visti.has(k) || isGm() || !mia(a.a)) { A.visti.add(k); return; }
      A.visti.add(k);
      if (a.stato === 'attesa' && hooks.attaccatoMio) hooks.attaccatoMio(a);
      else if (a.stato === 'colpito' && hooks.feritoMio) setTimeout(() => hooks.feritoMio(a), 1500);
      if (a.stato !== 'attesa' && hooks.attaccoChiuso) hooks.attaccoChiuso(a.id);
    });
    // mattoncini: il mio colpo a segno → le proposte (punizioni, Colpo stordente…: plancia.js)
    A.list.forEach(a => { if (a.stato === 'colpito' && a.by === S.user.uid && !isGm() && !A.giocati.has(a.id) && !(A.colpi || (A.colpi = new Set())).has(a.id)) { A.colpi.add(a.id); if (hooks.colpoMio) setTimeout(() => hooks.colpoMio(a), 1200); } });
    // 1 naturale nel mio attacco ancora in attesa: la Fortuna dell'halfling (plancia.js) può ritirarlo
    A.list.forEach(a => { if (a.stato === 'attesa' && a.d20 === 1 && a.by === S.user.uid && !isGm() && !(A.uni || (A.uni = new Set())).has(a.id)) { A.uni.add(a.id); if (hooks.unoAttacco && Date.now() - (a.ts || 0) < 60000) hooks.unoAttacco(a); } });
    // il mio attacco appena tirato, ancora in attesa: l'Ispirazione eroica può ritirarlo (plancia.js)
    A.list.forEach(a => { if (a.stato === 'attesa' && a.by === S.user.uid && !isGm() && !(A.ieV || (A.ieV = new Set())).has(a.id)) { A.ieV.add(a.id); if (hooks.mioAttaccoTirato && Date.now() - (a.ts || 0) < 60000) hooks.mioAttaccoTirato(a); } });
    // i miei attacchi decisi (Attacchi studiati del guerriero, plancia.js): colpito o mancato
    A.list.forEach(a => { if ((a.stato === 'colpito' || a.stato === 'mancato') && a.by === S.user.uid && !isGm() && !(A.decisi || (A.decisi = new Set())).has(a.id)) { A.decisi.add(a.id); if (hooks.decisoMio && Date.now() - (a.ts || 0) < 120000) hooks.decisoMio(a); } });
    A.list.forEach(a => { if (a.stato === 'attesa' && !A.girati.has(a.id)) { A.girati.add(a.id); delete A.ca[a.a]; giraContro(a.da, a.a); } });
    render(); gioca(); pulisci(); emit('attacchi');
  }, () => {});
}

/* ---------- 3. carte del Master e attesa di chi ha attaccato ---------- */
// un attacco alla volta: finché il Master non risponde, nessuno ne fa partire un altro (lo controlla anche il server)
export const inAttesa = () => A.list.filter(a => a.stato === 'attesa' && a.ts > Date.now() - 30 * 60 * 1000);
// CA del bersaglio: quella della pedina (mostri) o della scheda del personaggio (il Master la può leggere)
function caDi(t) {
  if (!t) return 0;
  // i personaggi dei giocatori: vale la scheda (armatura, scudo, Destrezza…), se la CA non è quella di partenza (10 a mano)
  if (!t.owner && Number(t.ca) > 0) return Number(t.ca);
  if (!isGm()) return Number(t.ca) || 0;
  const c = A.ca[t.id];
  if (c === undefined) {
    A.ca[t.id] = 0;
    getDoc(sheetRef(t)).then(d => {
      if (!d.exists()) return;
      const s = d.data(); fill(s, t); const a = s.ac || {}, nuova = (a.mode || 'manual') === 'manual' && (Number(a.manual) || 10) === 10 && !Number(a.x) && !a.shield;
      // torcia o candela in mano (luci.js): la mano dello scudo è occupata, lo scudo non conta
      const tt = S.tokens.find(x => x.id === t.id) || t, mano = /^(torcia|candela)$/.test((tt.luce || {}).k || '') || /^(torcia|candela)$/.test((tt.st || {}).lm || '');
      A.ca[t.id] = nuova ? 0 : acValue(mano && a.shield ? Object.assign({}, s, { ac: Object.assign({}, a, { shield: false }) }) : s) || 0; render();
    }).catch(() => {});
  }
  return c || Number(t.ca) || 0;
}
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
  // la carta provvisoria finché non arriva quella vera (o al massimo 20 s)
  if (A.invio && (Date.now() - A.invio.ts > 20000 || A.list.some(a => !A.invio.prima.has(a.id) && a.da === A.invio.da && a.a === A.invio.a && a.by === S.user.uid))) A.invio = null;
  const prov = A.invio ? '<div class="attCarta mia">' + ic('armi') + ' <b>' + esc(A.invio.arma || 'Attacco') + '</b>: ' + esc(nome(A.invio.da)) + ' attacca ' + esc(nome(A.invio.a)) + '<span class="small"> · tiro in corso…</span></div>' : '';
  box.innerHTML = prov + att.map(a => {
    if (!isGm()) return '<div class="attCarta mia" data-id="' + a.id + '">' + ic('armi') + ' <b>' + esc(a.arma) + '</b> su ' + esc(nome(a.a)) + ': <b>' + esc(a.tot) + '</b>' +
      (a.cop ? '<span class="small"> · ' + (a.cop === 1 ? 'mezza copertura' : 'tre quarti di copertura') + '</span>' : '') + '<span class="small"> · in attesa del Master…</span> <button class="btn small" data-k="x">Annulla</button></div>';
    const r = tiroDi(a), t = tok(a.a), rz = reazioni(a), cb = a.cop && !A.noCop.has(a.id) ? (a.cop === 1 ? 2 : 5) : 0;
    // Scudo: la reazione di questo attacco (rz.caB) o quella di prima che dura ancora (effettiatempo.js): non si sommano
    // blocco 11: la reazione della creatura colpita (Parata +2, Magia protettiva = Scudo +5…), scelta dal Master qui
    const rzm = (A.rzm || {})[a.id] || 0;
    const ca = caDi(t) ? caDi(t) + Math.max(rz.caB, caEffetti(t)) + cb + rzm : 0, cri = r && r.crit === 'max', uno = r && r.crit === 'min';
    const sug = r && ca ? (cri || (!uno && r.tot >= ca) ? 'si' : 'no') : '';
    const mod = A.mod === a.id, f = A.fase[a.id];
    if (f) return cartaDanni(a, f, mod);
    return '<div class="attCarta" data-id="' + a.id + '"><div class="attT">' + ic('armi') + ' ' + esc(nome(a.da)) + ' attacca ' + esc(nome(a.a)) + '</div>' +
      '<div class="attR">' + esc(a.arma) + ': ' + (r ? '🎲 <b>' + esc(r.d20) + '</b> ' + (r.bon < 0 ? '− ' + Math.abs(r.bon) : '+ ' + r.bon) + ' = <b class="attTot">' + esc(r.tot) + '</b>' : '…') +
        (ca ? ' contro CA ' + ca : '') + (a.cop ? ' <button class="attCop' + (cb ? '' : ' off') + '" data-k="cop" title="' + (cb ? 'Clic per ignorare la copertura' : 'Copertura ignorata: clic per rimetterla') + '">' + (a.cop === 1 ? 'mezza copertura +2' : 'tre quarti +5') + '</button>' : '') +
        (a.adv ? ' <span class="small">· ' + (a.adv > 0 ? 'vantaggio' : 'svantaggio') + '</span>' : '') + (cri ? ' <span class="attCri">· 20 naturale!</span>' : uno ? ' <span class="small">· 1 naturale</span>' : '') + '</div>' +
      (a.nota ? '<div class="small muted attPerche">' + ic('cerca') + ' ' + esc(a.nota) + '</div>' : '') +
      (a.dmg ? '<div class="small muted">Danni: ' + esc(cri ? raddoppia(a.dmg) : a.dmg) + (a.tipo ? ' ' + esc(a.tipo) : '') + '</div>' : '') + rz.html + reazMostroHTML(a, t, r, ca, cri) +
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
  if (k === 'cop') { if (A.noCop.has(id)) A.noCop.delete(id); else A.noCop.add(id); return render(); }
  if (k === 'indietro') { delete A.fase[id]; A.mod = ''; return render(); }
  const f = A.fase[id];
  if (k === 'dan' && f) return decidi(a, true, VALORE[b.dataset.v](f.tot), f.cri);
  if (k === 'modOk') {
    const c = b.closest('.attCarta'), v = parseInt(c.querySelector('.attDan').value, 10);
    if (!(v >= 0)) return toast('Scrivi i danni', true);
    const cc = c.querySelector('.attCriC');
    return decidi(a, true, v, f ? f.cri : !!(cc && cc.checked));
  }
  if (k === 'aggr' && f) return ritira(a, f);
  if (k === 'rzm') {
    const t = tok(a.a), l = hooks.reazioniMostro ? hooks.reazioniMostro(t, mischiaDi(a)) : [], x = l[Number(b.dataset.v)]; if (!t || !x) return;
    A.rzm = A.rzm || {};
    const togli = A.rzm[a.id] === x.caB;
    if (togli) delete A.rzm[a.id]; else A.rzm[a.id] = x.caB;
    if (hooks.usaReazioneMostro) hooks.usaReazioneMostro(t, !togli);
    toast((t.name || 'La creatura') + (togli ? ': reazione tolta' : ' reagisce: ' + x.n + ' (+' + x.caB + ' CA)'));
    return render();
  }
  if (k === 'ko' && f) { const t = tok(a.a); if (!t || !(t.hp > 0)) return; (A.ko || (A.ko = new Set())).add(id); return decidi(a, true, t.hp - 1, f.cri); }
  if (k === 'danR' && f) { const t = tok(a.a), d = difese(t, a.tipo); return decidi(a, true, reazioni(a).val(VALORE[d.sug || 'uno'](f.tot)), f.cri); }
  if (k === 'si') return tiraDanni(a);
  if (k === 'no') decidi(a, false);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('attDan')) { const b = e.target.closest('.attCarta').querySelector('[data-k="modOk"]'); if (b) b.click(); } });

// resistenze, immunità e vulnerabilità del bersaglio (scheda del bestiario) per quel tipo di danno
export function difese(t, tipo) {
  const r = String(tipo || '').toLowerCase().slice(0, 6), has = v => !!r && String(v || '').toLowerCase().includes(r);
  if (resisteTutto(t)) return { righe: [['Resistente', 'tutti i danni (Pietrificato)', true]], sug: 'mezzo' };
  // personaggio: le resistenze le scrive la sua scheda sulla pedina (Ira, specie, campo Resistenze)
  if (t && Array.isArray(t.rx) && !t.mon) {
    const v = t.rx.join(', '), si = has(v), ira = t.st && t.st.ira && /^(conton|perfor|taglie)/.test(r);
    return { righe: v ? [['Resistente', v + (ira ? ' (Ira)' : ''), si]] : [], sug: si ? 'mezzo' : 'uno' };
  }
  const m = t && t.mon ? findMon(t.mon) : null; if (!m) return { righe: [], sug: '' };
  const righe = [['Immune', m.imm], ['Resistente', m.res], ['Vulnerabile', m.vul]].filter(([, v]) => v).map(([n, v]) => [n, v, has(v)]);
  const sug = has(m.imm) ? 'zero' : has(m.res) ? 'mezzo' : has(m.vul) ? 'doppio' : 'uno';
  return { righe, sug };
}
export const VALORE = { uno: n => n, mezzo: n => Math.floor(n / 2), doppio: n => n * 2, zero: () => 0 };
// seconda carta: i danni tirati, da confermare (resistenze, danni in più scritti a mano…); poi l'attacco va in scena
// reazioni del bersaglio (plancia.js → raccolta «aree» con reaz): +CA (Scudo), danni a metà (Schivata prodigiosa),
// danni in meno (Devia attacchi). Il Master le vede sulla carta e decide; «con la reazione» fa il conto
function reazioni(a) {
  const l = hooks.reazioniDi ? hooks.reazioniDi(a.id) : [];
  const caB = l.reduce((t, g) => t + (Number(g.caB) || 0), 0), meta = l.some(g => g.meta), rid = l.reduce((t, g) => t + (Number(g.rid) || 0), 0);
  const html = l.map(g => '<div class="small attReaz">' + ic('scudo') + ' ' + esc(nome(g.da)) + ' reagisce: <b>' + esc(g.nome) + '</b> · ' + esc(g.effetto || '') + '</div>').join('');
  return { l, caB, meta, rid, html, val: n => Math.max(0, (meta ? Math.floor(n / 2) : n) - rid) };
}
hooks.attRender = () => render();
// i pulsanti delle reazioni della creatura colpita: solo se il colpo andrebbe a segno (o se la reazione è già scelta)
const mischiaDi = a => a.mischia === true || (a.kind ? !['arco', 'magia'].includes(a.kind) : !a.distanza);
function reazMostroHTML(a, t, r, ca, cri) {
  const l = hooks.reazioniMostro ? hooks.reazioniMostro(t, mischiaDi(a)) : [], su = (A.rzm || {})[a.id];
  if (!l.length || !r || cri) return '';
  if (!su && !(r.tot >= ca)) return '';
  return '<div class="attB attRzm">' + l.map((x, i) => '<button class="btn small' + (su === x.caB ? ' on' : '') + '" data-k="rzm" data-v="' + i + '"' + (x.usata && su !== x.caB ? ' disabled title="Ha già usato la reazione in questo round"' : ' title="Reazione della creatura: +' + x.caB + ' alla CA contro questo attacco (clic di nuovo per toglierla)"') + '>' +
    ic('scudo') + ' ' + esc(x.n) + ' +' + x.caB + ' CA' + (x.usata && su !== x.caB ? ' · già usata' : '') + '</button>').join('') + '</div>';
}
// Atterrare senza uccidere (regola «Azioni di tutti»): un attacco in mischia che porterebbe a 0 PF; chi attacca lo dice al Master
const puoAtterrare = (a, t, danni) => auto('azioni') && !['arco', 'magia'].includes(a.kind) && !!t && typeof t.hp === 'number' && t.hp > 0 && danni >= t.hp;
function cartaDanni(a, f, mod) {
  const t = tok(a.a), d = difese(t, a.tipo), rz = reazioni(a), sug = rz.l.length && (rz.meta || rz.rid) ? '' : d.sug || 'uno', n = f.tot;
  const bt = (k, lab) => '<button class="btn small' + (k === sug ? ' sug' : '') + '" data-k="dan" data-v="' + k + '">' + lab + ' <b>' + VALORE[k](n) + '</b></button>';
  return '<div class="attCarta" data-id="' + a.id + '"><div class="attT">' + ic('armi') + ' ' + esc(nome(a.da)) + ' colpisce ' + esc(nome(a.a)) + (f.cri ? ' <span class="attCri">· critico</span>' : '') + '</div>' +
    '<div class="attR">Danni: ' + esc(f.formula) + ' → <b>' + n + '</b> ' + esc(a.tipo || '') + '</div>' +
    d.righe.map(([k, v, si]) => '<div class="small' + (si ? ' attDif' : ' muted') + '">' + k + ': ' + esc(v) + '</div>').join('') +
    (f.alt !== undefined ? '<div class="small muted">Aggressore selvaggio: ritirati, ' + f.prima + ' e ' + f.alt + ' → tiene ' + n + '</div>' : '') +
    rz.html + (rz.meta || rz.rid ? '<div class="attB"><button class="btn small sug" data-k="danR" title="Danni dopo la reazione del bersaglio">Con la reazione <b>' + rz.val(VALORE[d.sug || 'uno'](n)) + '</b></button></div>' : '') +
    (aggrOk(a) && f.formula !== '—' ? '<div class="attB"><button class="btn small" data-k="aggr" title="Talento Aggressore selvaggio: una volta per turno si tirano di nuovo i dadi dei danni dell\'arma e si tiene il risultato migliore">Aggressore selvaggio: ritira</button></div>' : '') +
    '<div class="attB attB2">' + bt('uno', 'Applica') + bt('mezzo', '½') + bt('doppio', '×2') + bt('zero', 'Immune') + '</div>' +
    (puoAtterrare(a, t, VALORE[sug || 'uno'](n)) ? '<div class="attB"><button class="btn small" data-k="ko" title="Atterrare senza uccidere (attacco in mischia): il bersaglio resta a 1 PF, Privo di sensi">' + ic('svenuto') + ' Atterra senza uccidere</button></div>' : '') +
    '<div class="attB"><button class="btn small' + (mod ? ' on' : '') + '" data-k="mod">Modifica</button><button class="btn small" data-k="indietro">Indietro</button><button class="cbIcon" data-k="x" title="Annulla l\'attacco">✕</button></div>' +
    (mod ? '<div class="attMod"><input type="number" min="0" max="9999" class="attDan" placeholder="Danni" aria-label="Danni" value="' + n + '">' +
      '<button class="btn small pri" data-k="modOk">Applica</button></div>' : '') + '</div>';
}
// il Master decide: i danni (tirati, o scritti a mano) e lo stato; i PF li toglie al momento del colpo (gioca)
async function decidi(a, colpito, fissi, criFisso) {
  if (A.occupati.has(a.id)) return;
  A.occupati.add(a.id);
  try {
    const cri = !!criFisso, danni = colpito ? Math.max(0, fissi || 0) : 0;
    A.mod = ''; delete A.fase[a.id];
    A.applica[a.id] = colpito ? danni : 0; A.cri = Object.assign(A.cri || {}, { [a.id]: cri });
    setTimeout(() => applica(a.id), 9000);                // se la scena non parte (altra scena, pagina nascosta…)
    await updateDoc(ref(a.id), colpito ? { stato: 'colpito', danni, cri } : { stato: 'mancato' });
    if (hooks.chiudiReaz) hooks.chiudiReaz(a.id);       // le reazioni a questo attacco sono state usate
    // padronanza dell'arma e effetti usati (Fiaccare, Vessazione): lotta.js
    if (hooks.attaccoDeciso) hooks.attaccoDeciso(a);
    if (hooks.padronanza) setTimeout(() => hooks.padronanza(a, colpito, danni), colpito ? 1500 : 300);
  } catch (er) { toast(errMsg(er), true); delete A.applica[a.id]; }
  finally { A.occupati.delete(a.id); }
}
// Aggressore selvaggio (talento d'origine): chi attacca ha il talento (st.ag sulla pedina), un'arma, una volta per turno
const aggrOk = a => { const t = tok(a.da); return auto('proposte') && !!(t && t.st && t.st.ag) && a.kind !== 'magia' && (A.aggr || {})[a.da] !== (combatOn() ? turnoKey() : 'fuori:' + a.id); };
async function ritira(a, f) {
  if (!aggrOk(a) || A.occupati.has(a.id)) return;
  A.aggr = Object.assign(A.aggr || {}, { [a.da]: combatOn() ? turnoKey() : 'fuori:' + a.id });
  const rr = hooks.roll ? await hooks.roll(f.formula, (a.arma + ': Aggressore selvaggio').slice(0, 40), !!a.gm) : null;
  if (!rr) return;
  f.prima = f.tot; f.alt = Math.max(0, rr.total); f.tot = Math.max(f.prima, f.alt);
  render();
}
// Colpito: si tirano i danni (dadi raddoppiati sul critico) e si passa alla carta dei danni
async function tiraDanni(a) {
  if (A.occupati.has(a.id)) return;
  // critico: 20 naturale (o 19–18 del Campione, deciso dal server), oppure bersaglio paralizzato o privo di sensi a 1,5 m
  const ta = tok(a.da), tb = tok(a.a), auto = ta && tb ? condAttacco(ta, tb, distanza(ta, tb)).crit : '';
  const r = tiroDi(a), cri = !!(r && r.crit === 'max') || !!auto;
  if (auto && !(r && r.crit === 'max')) toast('Critico automatico: ' + nome(a.a) + ' è ' + auto.toLowerCase() + ' e a 1,5 m');
  if (!a.dmg) { A.fase[a.id] = { tot: 0, formula: '—', cri }; A.mod = a.id; render(); toast('Scrivi i danni e premi Applica'); return; }
  A.occupati.add(a.id);
  try {
    const t = tok(a.da), f = cri ? raddoppia(a.dmg) : a.dmg, lab = ((t && nameHidden(t) ? '' : (t ? t.name + ' · ' : '')) + a.arma + (cri ? ': critico' : ': danni')).slice(0, 40);
    const rr = hooks.roll ? await hooks.roll(f, lab, !!a.gm) : null;
    if (!rr) return;
    A.fase[a.id] = { tot: Math.max(0, rr.total), formula: f, cri };
    if (tok(a.a) && tok(a.a).mon) loadBest().then(render).catch(() => {});   // le difese stanno nel bestiario
    render();
  } finally { A.occupati.delete(a.id); }
}
function applica(id) {
  if (!(id in A.applica)) return;
  const danni = A.applica[id], a = A.list.find(x => x.id === id); delete A.applica[id];
  const t = a && tok(a.a);
  // atterrato senza ucciderlo (Atterra sulla carta dei danni): a 1 PF, Privo di sensi
  const ko = !!(A.ko && A.ko.delete(id));
  if (ko && t && hooks.changeTok) { hooks.changeTok(t.id, { conds: Object.assign({}, t.conds, { privo: 1 }) }); toast((t.name || 'La creatura') + ' è atterrata: 1 PF, priva di sensi'); }
  if (!danni || !t || typeof t.hp !== 'number' || !hooks.changeTok) return;
  const cri = !!(A.cri || {})[id]; if (A.cri) delete A.cri[id];
  if (hooks.cambiaPf) hooks.cambiaPf(t.id, t.hp - danni, cri); else hooks.changeTok(t.id, { hp: Math.max(0, t.hp - danni) });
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
    // una scena alla volta, ma mai più di 9 secondi: un attacco non deve far aspettare quelli dopo
    const fine = () => { if (a.id in A.applica) applica(a.id); };
    A.coda = A.coda.then(() => Promise.race([scena(a), new Promise(r => setTimeout(r, 9000))])).then(fine, fine);
  });
}
async function scena(a) {
  const t = tok(a.a), dan = a.danni || 0, hp = t && typeof t.hp === 'number' ? t.hp : null;
  // a terra dopo il colpo: niente reazione, cade e basta (chi ha deciso sa i PF di prima; gli altri lo sanno se sono già scesi)
  // (i PF dei mostri nascosti ai giocatori: vale anche «a terra» già arrivato dal Master)
  const morto = (hp !== null && (a.id in A.applica ? hp - dan <= 0 : hp <= 0)) || !!(t && !(a.id in A.applica) && isDown(t));
  const e = { colpito: a.stato === 'colpito', cri: !!a.cri, danni: dan, forte: !!(t && t.maxHp > 0 && dan >= t.maxHp / 2), morto };
  const impatto = () => applica(a.id);
  // altra scena, o pagina in secondo piano (non disegna): niente scena, i PF scendono subito
  if (a.scene !== S.scene || document.hidden) return impatto();
  if (v3.on) { if (await attacco3D(a, e, impatto)) return; }
  else await attacco2D(a, e, impatto);
}

// danni delle aree e dei tiri salvezza (barramaster.js, «Applica»): i numeri salgono sopra ogni pedina, come negli attacchi.
// Chi ha superato e non prende danni: «Superato». Quelli che c'erano già aprendo il tavolo non si rivedono.
function ascoltaEsiti() {
  let primo = true; const visti = new Set();
  onSnapshot(query(collection(db, 'tables', tid, 'esiti'), orderBy('ts', 'desc'), limit(5)), s => {
    s.docs.forEach(d => {
      if (visti.has(d.id)) return; visti.add(d.id);
      if (primo || document.hidden) return;
      const e = d.data(), tipo = esc(e.tipo || '');
      (e.righe || []).forEach((r, i) => setTimeout(() => {
        const [html, cls] = r.v > 0 ? ['−' + r.v + (tipo ? '<small>' + tipo + '</small>' : ''), 'dan'] : r.ok ? ['Superato', 'man'] : ['', ''];
        if (!html) return;
        if (v3.on && numero3D(r.id, html, cls)) return;
        const el = tokEl(r.id); if (!el) return;
        if (r.v > 0) el.animate([{ filter: 'none' }, { filter: 'brightness(1.6) sepia(1) saturate(6) hue-rotate(-30deg) drop-shadow(0 0 10px #ff3a1a)', offset: .15 }, { filter: 'none' }], { duration: 500 });
        scritta2D(el, html, cls);
      }, i * 90));      // uno dopo l'altro, appena sfalsati
    });
    primo = false;
  }, () => {});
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
  if (ea && (a.kind === 'arco' || a.kind === 'magia')) {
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
