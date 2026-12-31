// Padronanze delle armi e lotta (regole 2024, SRD 5.2.1), dal lato del Master.
// - Quando il Master decide un attacco (attacchi.js → hooks.padronanza) applica l'effetto della padronanza dell'arma:
//   Rovesciamento (TS Costituzione o prono: per i mostri tira il gioco), Fiaccare e Lentezza (fino all'inizio del
//   prossimo turno di chi ha colpito), Vessazione (vantaggio al prossimo attacco contro quel bersaglio, fino alla fine
//   del suo prossimo turno), Spinta (3 m lontano), Colpo di striscio (danni anche se manca), Doppio fendente (avviso).
// - Gli effetti a tempo stanno sulla pedina colpita (campo ef) e scadono da soli al cambio di turno.
// - Afferrato (campo af = chi tiene): finisce da solo se chi tiene è incapacitato, sparisce o si allontana oltre 1,5 m.
// - Spinta e lotta proposte dai giocatori (aree con cond): barramaster.js chiama hooks.esitoLotta per chi fallisce.
import { S, tid, isGm, toast, hooks, on } from './stato.js';
import { db, doc, setDoc, collection } from '../firebase.js';
import { turnoKey, turnoToks, turnoDi } from './combattimento.js';
import { findMon } from './bestiario.js';
import { tsMostro } from './azionimostri.js';
import { change, moveTo } from './pedine.js';
import { incapacitato, haCond, CONDS, immuneCond } from './condregole.js';
import { auto } from './regoleauto.js';

const tok = id => S.tokens.find(t => t.id === id);
const nome = id => (tok(id) || {}).name || 'la creatura';
const distanza = (a, b) => {
  const sa = a.size || 1, sb = b.size || 1;
  const gx = Math.max(0, a.x - (b.x + sb), b.x - (a.x + sa)), gy = Math.max(0, a.y - (b.y + sb), b.y - (a.y + sa));
  return (Math.max(gx, gy) + 1) * 1.5;
};
const conEf = (t, k, v) => { const ef = Object.assign({}, t.ef || {}); if (v === undefined) delete ef[k]; else ef[k] = v; return ef; };

// spinge la pedina b lontano da a di n caselle (si ferma prima di caselle occupate o fuori mappa)
export function spingi(a, b, n) {
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  if (!dx && !dy) return false;
  const B = S.board || {}, g = B.grid || { size: 50, ox: 0, oy: 0 }, sz = b.size || 1;
  const cols = Math.ceil(((B.w || 1500) - (g.ox || 0)) / g.size), rows = Math.ceil(((B.h || 1000) - (g.oy || 0)) / g.size);
  const libera = (x, y) => x >= 0 && y >= 0 && x + sz <= cols && y + sz <= rows &&
    !S.tokens.some(o => o.id !== b.id && !o.hidden && x < o.x + (o.size || 1) && o.x < x + sz && y < o.y + (o.size || 1) && o.y < y + sz);
  let x = b.x, y = b.y;
  for (let i = 0; i < n && libera(x + dx, y + dy); i++) { x += dx; y += dy; }
  if (x === b.x && y === b.y) return false;
  moveTo(b, x, y, true).catch(() => {});
  return true;
}
// tiro salvezza di un mostro fatto dal gioco (segreto per il Master): true se lo supera
async function tsDelMostro(b, ab, cd, perche) {
  const m = findMon(b.mon), bon = m ? tsMostro(m, ab) : 0;
  const r = hooks.roll ? await hooks.roll('1d20' + (bon ? (bon > 0 ? '+' : '') + bon : ''), (b.name || 'Creatura') + ': TS ' + perche, true) : null;
  return r && typeof r.total === 'number' ? r.total >= cd : null;
}

// a = attacco deciso; colpito; danni inflitti
hooks.padronanza = async (a, colpito, danni) => {
  if (isGm() && a && a.cb && colpito) colpoBrutale(a);
  if (isGm() && a && a.ca && colpito) colpoAstuto(a);
  if (!isGm() || !a || !a.mast || !auto('padronanze')) return;
  const da = tok(a.da), b = tok(a.a); if (!da || !b) return;
  const m = a.mast;
  if (!colpito) {
    if (m === 'Colpo di striscio' && a.gmod > 0 && typeof b.hp === 'number') {
      toast('Colpo di striscio: ' + nome(b.id) + ' subisce comunque ' + a.gmod + ' danni');
      if (hooks.cambiaPf) hooks.cambiaPf(b.id, b.hp - a.gmod); else change(b.id, { hp: Math.max(0, b.hp - a.gmod) });
    }
    return;
  }
  if (m === 'Fiaccare') { change(b.id, { ef: conEf(b, 'fiacca', a.da) }); return toast('Fiaccare: ' + nome(b.id) + ' ha svantaggio al suo prossimo attacco'); }
  if (m === 'Lentezza' && danni > 0) { change(b.id, { ef: conEf(b, 'lento', a.da) }); return toast('Lentezza: ' + nome(b.id) + ' ha −3 m di velocità fino al prossimo turno di ' + nome(a.da)); }
  if (m === 'Vessazione' && danni > 0) { change(b.id, { ef: conEf(b, 'vessa', { src: a.da, n: 0 }) }); return toast('Vessazione: ' + nome(a.da) + ' ha vantaggio al prossimo attacco contro ' + nome(b.id)); }
  if (m === 'Spinta') { if ((b.size || 1) <= 2 && spingi(da, b, 2)) toast('Spinta: ' + nome(b.id) + ' spinto lontano 3 m'); else toast('Spinta: ' + nome(b.id) + ' non si sposta (troppo grande o niente spazio)'); return; }
  if (m === 'Doppio fendente') return toast('Doppio fendente: ' + nome(a.da) + ' può attaccare un\'altra creatura entro 1,5 m da ' + nome(b.id) + ' (danni senza modificatore)');
  if (m === 'Rovesciamento' && a.mcd) {
    if (haCond(b, 'prono')) return;
    if (immuneCond(b, 'prono', b.mon ? findMon(b.mon) : null)) return toast('Rovesciamento: ' + nome(b.id) + ' è immune a Prono');
    if (b.mon) {
      const ok = await tsDelMostro(b, 'cos', a.mcd, 'Costituzione (Rovesciamento)');
      if (ok === false) { change(b.id, { conds: Object.assign({}, b.conds || {}, { prono: 1 }) }); toast('Rovesciamento: ' + nome(b.id) + ' fallisce il TS e cade prono'); }
      else if (ok) toast('Rovesciamento: ' + nome(b.id) + ' supera il TS (CD ' + a.mcd + ')');
    } else {
      // un personaggio: la carta del TS al Master (barramaster.js) e il «Tira» al giocatore (plancia.js); se fallisce, prono
      setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: da.id, nome: 'Rovesciamento', ab: 'cos', abN: 'Costituzione', cd: a.mcd, dmg: '', tipo: '', meta: false,
        bersagli: [b.id], stato: 'attesa', ts: Date.now(), cond: 'prono', effetto: 'Se fallisce cade prono' }).catch(() => {});
      toast('Rovesciamento: ' + nome(b.id) + ' fa un TS di Costituzione CD ' + a.mcd + ' o cade prono');
    }
  }
};
// Colpo astuto (ladro): se l'attacco colpisce, i TS degli effetti scelti (la Ritirata la fa il giocatore, plancia.js).
// Le creature tirano da sole; i personaggi con la carta del TS (come il Rovesciamento)
async function colpoAstuto(a) {
  const da = tok(a.da), b = tok(a.a); if (!da || !b || !auto('ladro')) return;
  const cd = Number(a.cacd) || 10, E = {
    veleno: ['cos', 'avvelenato', 'ts', 'avvelenato per 1 minuto (ripete il TS a fine turno)'],
    inciampo: ['des', 'prono', '', 'cade prono'],
    stordimento: ['cos', '', '', 'nel suo prossimo turno fa solo una cosa: muoversi, azione o azione bonus'],
    svenimento: ['cos', 'privo', 'ts', 'privo di sensi per 1 minuto (ripete il TS a fine turno; finisce se subisce danni)'],
    offuscamento: ['des', 'accecato', 'ft', 'accecato fino alla fine del suo prossimo turno'],
  };
  for (const k of String(a.ca).split('+')) {
    const e = E[k]; if (!e) continue;
    const nomeE = 'Colpo astuto (' + k.charAt(0).toUpperCase() + k.slice(1) + ')';
    if (k === 'inciampo' && (b.size || 1) > 2) { toast(nomeE + ': ' + nome(b.id) + ' è troppo grande'); continue; }
    if (e[1] && immuneCond(b, e[1], b.mon ? findMon(b.mon) : null)) { toast(nomeE + ': ' + nome(b.id) + ' è immune'); continue; }
    if (b.mon) {
      const ok = await tsDelMostro(b, e[0], cd, (e[0] === 'cos' ? 'Costituzione' : 'Destrezza') + ' (' + nomeE + ')');
      if (ok === false) {
        if (e[1]) hooks.esitoLotta(e[1], a.da, b.id, cd, e[2], e[0], 'Colpo astuto');
        toast(nomeE + ': ' + nome(b.id) + ' fallisce il TS (CD ' + cd + '): ' + e[3]);
      } else if (ok) toast(nomeE + ': ' + nome(b.id) + ' supera il TS (CD ' + cd + ')');
    } else {
      setDoc(doc(collection(db, 'tables', tid, 'aree')), Object.assign({ by: S.user.uid, da: da.id, nome: nomeE, ab: e[0], abN: e[0] === 'cos' ? 'Costituzione' : 'Destrezza', cd, dmg: '', tipo: '', meta: false,
        bersagli: [b.id], stato: 'attesa', ts: Date.now(), effetto: 'Se fallisce: ' + e[3] }, e[1] ? { cond: e[1] } : {}, e[2] ? { fine: e[2] } : {})).catch(() => {});
      toast(nomeE + ': ' + nome(b.id) + ' fa un TS di ' + (e[0] === 'cos' ? 'Costituzione' : 'Destrezza') + ' CD ' + cd);
    }
  }
}
// Colpo brutale (barbaro): gli effetti scelti, se l'attacco colpisce. Spinta 4,5 m; ai tendini −4,5 m di velocità; sbilanciante
// (svantaggio al prossimo TS, niente attacchi di opportunità) e frantumante (+5 al prossimo attacco di un altro contro di
// lui): durano fino all'inizio del prossimo turno di chi ha colpito (controlla, qui sotto)
function colpoBrutale(a) {
  const da = tok(a.da), b = tok(a.a); if (!da || !b || !auto('barbaro')) return;
  String(a.cb).split('+').forEach(k => {
    if (k === 'spinta') { if (spingi(da, b, 3)) toast('Colpo brutale: ' + nome(b.id) + ' spinto via di 4,5 m'); else toast('Colpo brutale: ' + nome(b.id) + ' non si sposta (niente spazio)'); }
    if (k === 'tendini') { change(b.id, { ef: conEf(b, 'tendini', a.da) }); toast('Colpo brutale: ' + nome(b.id) + ' ha −4,5 m di velocità fino al prossimo turno di ' + nome(a.da)); }
    if (k === 'barcolla') { change(b.id, { ef: conEf(b, 'barcolla', a.da) }); toast('Colpo brutale: ' + nome(b.id) + ' ha svantaggio al prossimo TS e niente attacchi di opportunità'); }
    if (k === 'frantuma') { change(b.id, { ef: conEf(b, 'frantuma', a.da) }); toast('Colpo brutale: il prossimo attacco di un altro contro ' + nome(b.id) + ' ha +5'); }
  });
}
// esito della lotta proposta da un giocatore (barramaster.js): chi fallisce viene afferrato, buttato a terra o spinto
hooks.esitoLotta = (cond, srcId, id, cd, fine, ab, daNome, r) => {      // r: round massimi del TS ripetuto («dopo 1 minuto»)
  const src = tok(srcId), b = tok(id); if (!b) return;
  // immunità alle condizioni: del personaggio (Aura di coraggio, Ira incontenibile…: st.ic) o della creatura (bestiario)
  if (immuneCond(b, cond, b.mon ? findMon(b.mon) : null)) return toast(nome(id) + ' è immune: niente ' + (CONDS.find(c => c[0] === cond) || [0, cond])[1].toLowerCase());
  if (cond === 'afferrato') { change(id, { conds: Object.assign({}, b.conds || {}, { afferrato: 1 }), af: srcId, ef: conEf(b, 'afc', cd) }); return toast(nome(id) + ' è afferrato da ' + nome(srcId)); }
  if (cond === 'prono') { change(id, { conds: Object.assign({}, b.conds || {}, { prono: 1 }) }); return toast(nome(id) + ' cade prono'); }
  // le altre condizioni (Stordito da Colpo stordente, Spaventato… dai mattoncini): si mettono; con «fine» (effettiatempo.js)
  // finiscono da sole o col TS ripetuto, altrimenti restano finché qualcuno non le toglie
  if (CONDS.some(c => c[0] === cond)) {
    const f = { conds: Object.assign({}, b.conds || {}, { [cond]: 1 }) };
    // Spaventato e Affascinato ricordano chi li ha dati (fonte): niente passi verso di lei, niente attacchi a chi ti affascina
    const fo = cond === 'spaventato' || cond === 'affascinato' ? srcId : '';
    // data da un incantesimo ancora in corso (effettiatempo.js): finisce quando finisce lui (durata, concentrazione)
    const lg = daNome && hooks.incInCorso && auto('durataInc') ? hooks.incInCorso(srcId, daNome) : null;
    if (hooks.durataCond && ((fine && auto('ripetuti')) || fo || lg)) f.ef = hooks.durataCond(b, cond, fine && auto('ripetuti') ? fine : '', { di: srcId, ab, cd, da: daNome || nome(srcId), fo, lg, r });
    change(id, f); return toast(nome(id) + ': ' + CONDS.find(c => c[0] === cond)[1].toLowerCase());
  }
  if (cond === 'spinto' && src) { if (spingi(src, b, 1)) toast(nome(id) + ' spinto via di 1,5 m'); else toast(nome(id) + ': niente spazio per spingerlo', true); }
};
// il prossimo attacco di chi è fiaccato è quello: dopo, l'effetto è usato (lo toglie il Master quando lo decide)
hooks.attaccoDeciso = a => {
  if (!isGm() || !a) return;
  const da = tok(a.da), b = tok(a.a);
  if (da && da.ef && da.ef.fiacca) change(da.id, { ef: conEf(da, 'fiacca') });
  if (b && b.ef && b.ef.vessa && b.ef.vessa.src === a.da) change(b.id, { ef: conEf(b, 'vessa') });
  if (b && b.ef && b.ef.frantuma && b.ef.frantuma !== a.da) change(b.id, { ef: conEf(b, 'frantuma') });   // Colpo frantumante: usato
};

// scadenze al cambio di turno e lotta che finisce da sola (solo il Master scrive)
let ultimo = '';
const liberati = {};
function controlla() {
  if (!isGm()) return;
  const k = turnoKey();
  if (k && k !== ultimo) {
    ultimo = k;
    const ora = new Set(turnoToks().concat(S.tokens.filter(t => turnoDi(t.id)).map(t => t.id)));
    S.tokens.forEach(t => {
      if (!t.ef) return;
      let ef = Object.assign({}, t.ef), cambia = false;
      ['fiacca', 'lento', 'tendini', 'barcolla', 'frantuma'].forEach(x => { if (ef[x] && ora.has(ef[x])) { delete ef[x]; cambia = true; } });
      if (ef.vessa && ora.has(ef.vessa.src)) { const n = (ef.vessa.n || 0) + 1; if (n >= 2) delete ef.vessa; else ef.vessa = Object.assign({}, ef.vessa, { n }); cambia = true; }
      if (cambia) change(t.id, { ef });
    });
  }
  // afferrato: finisce se chi tiene non c'è più, è incapacitato o è oltre 1,5 m (una volta sola per pedina)
  S.tokens.forEach(t => {
    if (!t.af || !haCond(t, 'afferrato') || liberati[t.id] > Date.now() - 3000) return;
    const g = tok(t.af), via = !g ? 'chi lo teneva non c\'è più' : incapacitato(g) ? nome(g.id) + ' è ' + incapacitato(g).toLowerCase() : distanza(g, t) > 1.5 ? 'troppo lontano da ' + nome(g.id) : '';
    if (!via) return;
    liberati[t.id] = Date.now();
    const conds = Object.assign({}, t.conds || {}); delete conds.afferrato;
    change(t.id, { conds, af: '', ef: conEf(t, 'afc') });
    toast(nome(t.id) + ' non è più afferrato: ' + via);
  });
}
on('turno', controlla);
on('pedine', () => setTimeout(controlla, 0));
setInterval(controlla, 1000);                        // il cambio di turno arriva anche senza eventi (combattimento pubblicato)
