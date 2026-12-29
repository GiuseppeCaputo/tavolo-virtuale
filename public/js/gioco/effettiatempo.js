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
import { CONDS, haCond, condTs, passoEffetti, voceFine, ABN } from './condregole.js';
import { auto } from './regoleauto.js';

const nomeC = c => (CONDS.find(x => x[0] === c) || [])[1] || c;
const tok = id => S.tokens.find(t => t.id === id);
const nome = id => (tok(id) || {}).name || 'la creatura';
const pgDi = t => isPlayer(t.owner);
const conD = (t, d) => { const ef = Object.assign({}, t.ef); if (d && Object.keys(d).length) ef.d = d; else delete ef.d; return ef; };

// la voce di una condizione (menu del Master, lotta.js): fine = '' toglie la voce
hooks.durataCond = (t, c, fine, opz = {}) => {
  const d = Object.assign({}, (t.ef || {}).d);
  const v = fine || opz.fo ? voceFine(t.id, c, fine, Object.assign({ k: turnoKey() }, opz)) : null;
  if (v) d[c] = v; else delete d[c];
  return conD(t, d);
};
// Scudo e simili (plancia.js, reazione): +ca alla CA fino all'inizio del prossimo turno di chi reagisce
hooks.caATempo = (t, ca, da) => {
  if (!auto('ripetuti') || !t || !(ca > 0)) return;
  const d = Object.assign({}, (t.ef || {}).d, { scudo: { ca: Math.min(20, Math.round(ca)), fino: 'i', di: t.id, k: turnoKey(), da: String(da || 'Scudo').slice(0, 40) } });
  hooks.changeTok(t.id, { ef: conD(t, d) });
};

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
  const k = turnoKey();
  if (!k || k === ultimo) { if (!k) { ultimo = ''; prima = []; } return; }
  const kPrima = ultimo, finiti = prima, ora = turnoToks().slice();
  ultimo = k; prima = ora;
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
