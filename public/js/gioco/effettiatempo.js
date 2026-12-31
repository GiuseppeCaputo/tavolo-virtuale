// Effetti a tempo (blocco 2 del censimento delle meccaniche): condizioni che finiscono da sole o con un TS ripetuto,
// bonus a tempo alla CA (Scudo) e promemoria a inizio turno. I dati stanno sulla pedina in ef.d (condregole.js
// spiega le voci); le regole pure sono in condregole.js (voceFine, passoEffetti…), qui solo il motore:
// - il Master, al cambio di turno, fa scadere gli effetti, fa tirare i TS ripetuti ai mostri (in segreto) e segna
//   «da tirare» quelli dei personaggi;
// - il giocatore tira lui il suo TS dalla plancia (carta «Tira», plancia.js → hooks.tiraRipetuto): se raggiunge la
//   CD la condizione va via da sola, col perché in chat;
// - a inizio del proprio turno il giocatore vede i promemoria (Indebolimento alto, effetti che finiscono).
// Regole: «Condizioni a tempo e TS ripetuti» (ripetuti) e «Promemoria a inizio turno» (promemoria).
import { S, isGm, toast, hooks, on } from './stato.js';
import { turnoKey, turnoToks, mioTurno } from './combattimento.js';
import { change, isPlayer } from './pedine.js';
import { findMon } from './bestiario.js';
import { tsMostro } from './azionimostri.js';
import { CONDS, haCond, condTs, passoEffetti, voceFine, ABN, roundDurata, chiaveInc } from './condregole.js';
import { auto } from './regoleauto.js';

const nomeC = c => (CONDS.find(x => x[0] === c) || [])[1] || c;
const tok = id => S.tokens.find(t => t.id === id);
const nome = id => (tok(id) || {}).name || 'la creatura';
const pgDi = t => isPlayer(t.owner);
const conD = (t, d) => { const ef = Object.assign({}, t.ef); if (d && Object.keys(d).length) ef.d = d; else delete ef.d; return ef; };

// la voce di una condizione (menu del Master, lotta.js): fine = '' toglie la voce
hooks.durataCond = (t, c, fine, opz = {}) => {
  const d = Object.assign({}, (t.ef || {}).d);
  const v = fine || opz.fo || opz.lg ? voceFine(t.id, c, fine, Object.assign({ k: turnoKey() }, opz)) : null;
  if (v) d[c] = v; else delete d[c];
  return conD(t, d);
};
// Scudo e simili (plancia.js, reazione): +ca alla CA fino all'inizio del prossimo turno di chi reagisce
hooks.caATempo = (t, ca, da) => {
  if (!auto('ripetuti') || !t || !(ca > 0)) return;
  const d = Object.assign({}, (t.ef || {}).d, { scudo: { ca: Math.min(20, Math.round(ca)), fino: 'i', di: t.id, k: turnoKey(), da: String(da || 'Scudo').slice(0, 40) } });
  hooks.changeTok(t.id, { ef: conD(t, d) });
};

/* ---------- incantesimi in corso (blocco 4): una voce «inc…» sulla pedina di chi lancia ---------- */
// { inc:1, da: nome, r: round che restano (se la durata si conta), cc: 1 se è di concentrazione }. Le condizioni
// che l'incantesimo ha dato hanno lg { t: chi l'ha lanciato, k: la sua voce }: finita la voce, finiscono anche loro.
hooks.incIniziato = (tid, sp) => {
  const t = tok(tid); if (!t || !sp || !auto('durataInc')) return;
  const r = roundDurata(sp.dur); if (!r && !sp.conc) return;
  const d = Object.assign({}, (t.ef || {}).d);
  if (sp.conc) Object.keys(d).forEach(k => { if (d[k] && d[k].inc && d[k].cc) delete d[k]; });   // una sola concentrazione
  d[chiaveInc(sp.n)] = Object.assign({ k: turnoKey(), da: String(sp.n || 'Incantesimo').slice(0, 40), inc: 1 }, r ? { r } : {}, sp.conc ? { cc: 1 } : {});
  hooks.changeTok(tid, { ef: conD(t, d) });
};
// finisce (concentrazione persa o interrotta): senza nome, tutti quelli di concentrazione; '*' tutti (riposo lungo)
hooks.incFinito = (tid, n) => {
  const t = tok(tid); if (!t || !t.ef || !t.ef.d) return;
  const d = Object.assign({}, t.ef.d), via = Object.keys(d).filter(k => d[k] && d[k].inc && (n === '*' || (n ? k === chiaveInc(n) : d[k].cc)));
  if (!via.length) return;
  via.forEach(k => delete d[k]); hooks.changeTok(tid, { ef: conD(t, d) });
};
// un solo slot incantesimo per turno (regola «unoslot», in combattimento): k è l'opzione di lancio (s1…s9 slot, p patto,
// f gratis, c trucchetto). Ricordato per pedina e turno
const SLOT = {};
hooks.slotGiaSpeso = (tid, k) => {
  if (!auto('unoslot') || !tid || !/^(s\d|p)$/.test(k || '')) return '';
  const tk = turnoKey(); if (!tk) return '';
  return SLOT[tid] === tk ? 'Hai già speso uno slot incantesimo in questo turno: un solo slot per turno (trucchetti e lanci gratuiti sì)' : '';
};
hooks.segnaSlot = (tid, k) => { const tk = turnoKey(); if (tid && tk && /^(s\d|p)$/.test(k || '')) SLOT[tid] = tk; };
// la voce dell'incantesimo in corso di chi ha lanciato (per legare la condizione), o null
export const incInCorso = (tid, n) => { const t = tok(tid), k = chiaveInc(n); return t && t.ef && t.ef.d && t.ef.d[k] && t.ef.d[k].inc ? { t: tid, k } : null; };
hooks.incInCorso = incInCorso;

/* ---------- il motore (solo il Master scrive) ---------- */
let ultimo = '', prima = [];
async function giro() {
  if (!isGm()) return;
  // voci di condizioni che qualcuno ha tolto a mano: via anche la voce
  S.tokens.forEach(t => {
    const d = (t.ef || {}).d; if (!d) return;
    const via = Object.keys(d).filter(k => d[k] && d[k].c && !haCond(t, d[k].c));
    if (via.length) { const nd = Object.assign({}, d); via.forEach(k => delete nd[k]); change(t.id, { ef: conD(t, nd) }); }
  });
  // condizioni legate a un incantesimo che non c'è più (finito, concentrazione persa): via, col perché
  if (auto('durataInc')) S.tokens.forEach(t => {
    const d = (t.ef || {}).d; if (!d) return;
    const via = Object.keys(d).filter(k => { const l = d[k] && d[k].lg, c = l && tok(l.t); return l && c && !(((c.ef || {}).d || {})[l.k]); });
    if (!via.length) return;
    const nd = Object.assign({}, d), conds = Object.assign({}, t.conds);
    via.forEach(k => { const v = d[k]; delete nd[k]; if (v.c) delete conds[v.c]; toast(nome(t.id) + ': non è più ' + nomeC(v.c) + ' (' + (v.da || 'incantesimo') + ' finito)'); });
    change(t.id, { ef: conD(t, nd), conds });
  });
  const k = turnoKey();
  if (!k || k === ultimo) { if (!k) { ultimo = ''; prima = []; } return; }
  const kPrima = ultimo, finiti = prima, ora = turnoToks().slice();
  ultimo = k; prima = ora;
  // Autorigenerazione (monaco 10): alla fine del suo turno toglie una condizione tra Affascinato, Spaventato e Avvelenato
  if (kPrima && auto('monaco')) finiti.forEach(id => {
    const t = tok(id), c = t && t.st && t.st.ar && ['affascinato', 'spaventato', 'avvelenato'].find(x => haCond(t, x));
    if (!c) return;
    const conds = Object.assign({}, t.conds); delete conds[c];
    change(t.id, { conds }); toast(nome(t.id) + ': Autorigenerazione, non è più ' + nomeC(c));
  });
  if (!kPrima || !auto('ripetuti')) return;               // il primo turno visto (pagina appena aperta): niente eventi
  for (const t of S.tokens.slice()) {
    if (!t.ef || !t.ef.d) continue;
    const o = passoEffetti(t, finiti, ora, kPrima, k, pgDi(t));
    let conds = null;
    if (o.tolte.length) { conds = Object.assign({}, t.conds); o.tolte.forEach(c => delete conds[c]); }
    // i mostri tirano da soli (in segreto); se lo superano la condizione va via
    for (const key of o.tsMostro) {
      const v = o.d[key], m = findMon(t.mon), bon = m ? tsMostro(m, v.ts) : 0, dis = condTs(t, v.ts).dis;
      const r = hooks.roll ? await hooks.roll((dis ? '2d20kl1' : '1d20') + (bon ? (bon > 0 ? '+' : '') + bon : ''), (t.name || 'Creatura') + ': TS ' + ABN[v.ts] + ' (' + nomeC(v.c) + ')', true, { nota: 'TS ripetuto: CD ' + v.cd + (dis ? ' · Svantaggio: ' + dis : '') }) : null;
      if (!r || typeof r.total !== 'number') continue;
      if (r.total >= v.cd) {
        delete o.d[key]; if (v.c) { conds = conds || Object.assign({}, t.conds); delete conds[v.c]; }
        o.fatti.push(nome(t.id) + ' supera il TS (' + r.total + ' contro CD ' + v.cd + '): non è più ' + nomeC(v.c));
      } else o.fatti.push(nome(t.id) + ' fallisce il TS (' + r.total + ' contro CD ' + v.cd + '): resta ' + nomeC(v.c));
    }
    const prima_ = JSON.stringify((t.ef || {}).d || {});
    if (conds || JSON.stringify(o.d) !== prima_) change(t.id, Object.assign({ ef: conD(t, o.d) }, conds ? { conds } : {}));
    o.fatti.forEach(f => toast(f));
    o.tsPg.forEach(key => toast(nome(t.id) + ': deve tirare il TS ' + ABN[o.d[key].ts] + ' CD ' + o.d[key].cd + ' contro ' + nomeC(o.d[key].c)));
  }
}
on('turno', () => giro());
on('pedine', () => setTimeout(giro, 0));
setInterval(giro, 1000);                                   // il cambio di turno arriva anche senza eventi

/* ---------- il giocatore: TS ripetuti da tirare (plancia.js mostra la carta) ---------- */
// le mie pedine con un TS da tirare: [{ id, key, v }]
export function tsDaTirare() {
  if (isGm() || !auto('ripetuti')) return [];
  const out = [];
  S.tokens.filter(t => t.owner === S.user.uid && t.ef && t.ef.d).forEach(t => Object.keys(t.ef.d).forEach(key => {
    const v = t.ef.d[key]; if (v && v.ts && v.att && (!v.c || haCond(t, v.c))) out.push({ id: t.id, key, v });
  }));
  return out;
}
// il giocatore ha tirato (plancia.js): se raggiunge la CD la condizione va via (scelta A: il conto lo fa l'app)
hooks.esitoRipetuto = (id, key, tot) => {
  const t = tok(id); if (!t || !t.ef || !t.ef.d || !t.ef.d[key]) return;
  const v = t.ef.d[key], d = Object.assign({}, t.ef.d), ok = tot >= v.cd;
  let frase;
  if (ok) {
    delete d[key];
    const conds = Object.assign({}, t.conds); if (v.c) delete conds[v.c];
    hooks.changeTok(id, { ef: conD(t, d), conds });
    frase = nome(id) + ' supera il TS (' + tot + ' contro CD ' + v.cd + '): non è più ' + nomeC(v.c);
  } else {
    d[key] = Object.assign({}, v); delete d[key].att;
    hooks.changeTok(id, { ef: conD(t, d) });
    frase = nome(id) + ' fallisce il TS (' + tot + ' contro CD ' + v.cd + '): resta ' + nomeC(v.c);
  }
  toast(frase); if (hooks.chat) hooks.chat(frase);
};

/* ---------- promemoria a inizio turno (giocatore) ---------- */
let visto = '';
function promemoria() {
  if (isGm() || !auto('promemoria')) return;
  const k = turnoKey(); if (!k || k === visto) return;
  const miei = S.tokens.filter(t => t.owner === S.user.uid && mioTurno(t.id)); if (!miei.length) return;
  visto = k;
  miei.forEach(t => {
    const x = Number((t.conds || {}).indebolimento) || 0, n = t.name || 'Il tuo personaggio';
    if (x >= 4) toast(n + ': Indebolimento ' + x + ' (−' + 2 * x + ' ai d20, −' + (1.5 * x).toLocaleString('it-IT') + ' m)' + (x >= 5 ? ': al 6° livello si muore' : ''), x >= 5);
    Object.values((t.ef || {}).d || {}).forEach(v => {
      if (v.fino === 'f' && v.di === t.id && v.k !== k) toast(n + ': ' + (v.c ? nomeC(v.c) : v.da || 'effetto') + ' finisce alla fine di questo turno');
      if (v.r === 1) toast(n + ': ' + (v.c ? nomeC(v.c) : v.da || 'effetto') + ': ultimo round');
    });
  });
}
on('turno', promemoria);
setInterval(promemoria, 1500);
