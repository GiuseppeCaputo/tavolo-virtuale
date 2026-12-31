// Barra del Master nel turno di una creatura (stile Baldur's Gate 3, come quella dei giocatori in plancia.js).
// Dalla barra la creatura fa tutto quello che c'è nella sua scheda del bestiario, il più possibile da sola
// (la lettura delle azioni è in azionimostri.js):
//   - attacchi: portata e gittata controllate (attacchi.js: bersagli fuori portata rifiutati, il Master può forzare con
//     un secondo clic; svantaggio da solo oltre la gittata normale o con un nemico a 1,5 m); l'azione si consuma
//     quando l'attacco parte
//   - Multiattacco: la sequenza dei suoi attacchi (1/3 → 2/3 → 3/3); finito un attacco parte da solo il successivo
//     (se c'è una sola scelta); l'Azione si consuma una volta; «Salta» e «Fine» per chiudere prima
//   - azioni con tiro salvezza (soffi, veleni, sguardi): le azioni ad area si mirano sulla mappa con la loro figura
//     (areamira.js: chi c'è dentro diventa bersaglio), le altre si scelgono toccando le pedine; i TS delle creature li
//     tira il gioco (bonus dal bestiario), quelli dei personaggi li tirano i giocatori (il Master segna superato o
//     fallito); i danni si tirano una volta; la carta mostra danni pieni / metà / zero (con resistenze e immunità) e
//     l'effetto da ricordare; «Applica» toglie i PF
//   - Ricarica (5–6, 6): usata, si spegne; a inizio turno della creatura il d6 la riaccende; «si ricarica dopo un
//     riposo» e «N/Giorno» contano gli usi. Clic destro su un'azione spenta: la riaccende (riposo, errore)
//   - Balzo («salta fino a 9 m spendendo 3 m di movimento»): si sceglie dove atterra, sopra oggetti e creature
//   - le altre azioni: si leggono e segnano l'azione
// Stato delle ricariche e degli usi: campo «mst» della pedina (dati riservati, solo Master).
// Compare solo al Master, nel turno di una creatura (dal combattimento suo, combatGm). Con un gruppo (più goblin nello
// stesso turno) vale la pedina selezionata del gruppo, altrimenti la prima ancora in piedi.
import { $, S, tid, isGm, hooks, on, toast, esc, phone } from './stato.js';
import { db, collection, query, where, onSnapshot, doc, updateDoc, setDoc } from '../firebase.js';
import { ICONE } from '../icone.js';
import { turnoKey, turnoToks, turnoKeyGm, inCombattimento } from './combattimento.js';
import { planciaMia, auto } from './regoleauto.js';
import { haCond, immuneCond, incapacitato, fineDaTesto } from './condregole.js';
import { loadBest, findMon } from './bestiario.js';
import { avviaMuovi, fineMuovi, MV, proneMuovi } from './movimento.js';
import { isDown } from './pedine.js';
import { condTs, CONDS } from './condizioni.js';
const COND_N = Object.fromEntries(CONDS.map(c => [c[0], c[1]]));
import { itemPic } from './oggettiimg.js';
import { azioniDi, tsMostro, velocita, MODI, pulito, resLeggendaria, haTana, reazioniCa, formaIncantesimo } from './azionimostri.js';
import { catalogoIncantesimi, tipoIncantesimo, gittataIncantesimo } from './incantesimi.js';
import { avviaAttacco, inAttesa, difese, VALORE } from './attacchi.js';
import { roll } from './dadi.js';
import { avviaArea, fineArea } from './areamira.js';

const svg = (n, sz = 18, col) => '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 512 512" aria-hidden="true"' + (col ? ' style="color:' + col + '"' : '') + '>' + (ICONE[n] || ICONE.oggetti) + '</svg>';
const G = { modo: {}, eco: { key: '', az: false, bo: false, re: false, mv: 0 }, adv: 0, list: [], tok: '', mon: '', az: [], seq: null, ts: null, carta: null, ric: '' };
let bar = null, tip = null;
const LAB = { az: 'Azione', bo: 'Azione bonus', re: 'Reazione', le: 'Azione leggendaria' };

// di chi è la barra adesso (o null): una creatura del Master con il turno
function chi() {
  if (!isGm() || phone()) return null;
  const ids = turnoToks(); if (!ids.length) return null;
  const toks = ids.map(id => S.tokens.find(t => t.id === id)).filter(t => t && t.mon);
  if (!toks.length) return null;
  return toks.find(t => t.id === S.selected) || toks.find(t => !isDown(t)) || toks[0];
}
function eco() {
  const k = turnoKey() + '|' + G.tok;
  if (G.eco.key !== k) G.eco = { key: k, az: false, bo: false, re: false, mv: 0 };
  return G.eco;
}
// come si muove adesso (creature con più velocità: a piedi, volando, nuotando…): scelto nella barra, di base la più veloce.
// Cambiando modo i metri già fatti si tolgono dalla nuova velocità (regole)
const modi = m => velocita(m);
function modoDi(t, m) {
  const v = modi(m), k = (G.modo && G.modo[t.id]) || mst(t).modo;      // scelto nella barra (ricordato sulla pedina)
  return v.find(x => x.k === k) || v.reduce((a, b) => (b.m > a.m ? b : a), v[0]);
}

/* ---------- ricariche e usi (campo mst della pedina) ---------- */
const mst = t => Object.assign({ s: {}, g: {}, k: '' }, t.mst || {});
const salvaMst = (t, m) => { t.mst = m; if (hooks.changeTok) hooks.changeTok(t.id, { mst: m }); };
function esaurita(t, a) {
  const m = mst(t);
  if ((a.ric || a.riposo) && m.s[a.n]) return a.ric ? 'si ricarica con ' + a.ric + (a.ric < 6 ? '–6' : '') + ' a inizio turno' : 'si ricarica dopo un riposo';
  if (a.giorno && (m.g[a.n] || 0) >= a.giorno) return 'usata ' + a.giorno + ' volte oggi';
  return '';
}
function usata(t, a) {
  if (!(a.ric || a.riposo || a.giorno)) return;
  const m = mst(t);
  if (a.ric || a.riposo) m.s = Object.assign({}, m.s, { [a.n]: 1 });
  if (a.giorno) m.g = Object.assign({}, m.g, { [a.n]: (m.g[a.n] || 0) + 1 });
  salvaMst(t, m);
}
function ripristina(t, a) {
  const m = mst(t), s = Object.assign({}, m.s), g = Object.assign({}, m.g); delete s[a.n]; delete g[a.n];
  salvaMst(t, Object.assign(m, { s, g })); toast(a.n + ': di nuovo disponibile'); draw();
}
// a inizio turno: il d6 per le azioni con Ricarica scariche (una volta per turno, anche ricaricando la pagina)
async function ricariche(t) {
  const k = turnoKey(); if (!k || G.ric === k + t.id) return;
  G.ric = k + t.id;
  const m = mst(t); if (m.k === k) return;
  const da = G.az.filter(a => a.ric && m.s[a.n]);
  m.k = k; salvaMst(t, m);
  for (const a of da) {
    const r = await roll('1d6', (t.name || 'Creatura') + ': ricarica ' + a.n, true);
    if (!r || r.total === undefined) continue;
    if (r.total >= a.ric) { const n = mst(t), s = Object.assign({}, n.s); delete s[a.n]; salvaMst(t, Object.assign(n, { s })); toast(a.n + ': ' + r.total + ' → di nuovo disponibile'); }
    else toast(a.n + ': ' + r.total + ' → ancora scarica');
    draw();
  }
}

/* ---------- le icone ---------- */
const ARMI_PIC = /arco|balestr|pugnal|spada|scimitarr|ascia|lancia|mazza|martell|giavellott|tridente|falcion|stocco/i;
function icone(t) {
  const out = [];
  G.az.forEach((a, i) => {
    const sp = esaurita(t, a), q = a.giorno ? Math.max(0, a.giorno - (mst(t).g[a.n] || 0)) + '/' + a.giorno : a.sez === 'le' && auto('leggendarie') ? restanoLeg(t) + '/' + usiLeg(t) : '';
    const base = { n: a.n, eco: a.eco, i, sp, q, d: a.d };
    if (a.tipo === 'att') {
      const x = a.att, dist = x.distanza && !x.mischia;
      out.push(Object.assign(base, { ic: dist ? 'distanza' : 'mischia', pic: ARMI_PIC.test(a.n) ? itemPic({ n: a.n }, 30) : '', act: 'att',
        tip: [['Colpire', (x.bon >= 0 ? '+' : '') + x.bon], ['Danni', (x.dmg || '—') + (x.tipo ? ' ' + x.tipo : '')], [x.mischia ? 'Portata' : 'Gittata', x.mischia ? String(x.portata).replace('.', ',') + ' m' + (x.gitt ? ' · lancio ' + x.gitt.join('/') + ' m' : '') : x.gitt ? x.gitt.join('/') + ' m' : '—']],
        g: LAB[a.sez] + ' · clic: scegli il bersaglio' }));
    } else if (a.tipo === 'ts') {
      const x = a.ts;
      out.push(Object.assign(base, { ic: /soffio|alito/i.test(a.n) ? 'fuoco' : 'magia', col: '#ff9a4a', act: 'ts',
        tip: [['Tiro salvezza', x.abN + ' CD ' + x.cd]].concat(x.dmg ? [['Danni', x.dmg + ' ' + x.tipo + (x.meta ? ' (metà se lo supera)' : '')]] : []).concat([['Bersagli', x.una ? 'una creatura' : 'più creature']])
          .concat(x.cond && COND_N[x.cond] ? [['Se fallisce', COND_N[x.cond] + ({ ts: ' · TS ripetuto a fine turno', ft: ' · fino alla fine del suo turno', fs: ' · fino alla fine del prossimo turno della creatura', is: ' · fino all\'inizio del prossimo turno della creatura', m1: ' · 1 minuto' }[x.fine] || '') + (x.r10 ? ', al massimo 1 minuto' : '')]] : []),
        g: LAB[a.sez] + ' · clic: scegli ' + (x.una ? 'il bersaglio' : 'i bersagli') + ', poi i tiri salvezza' }));
    } else if (a.tipo === 'salto') {
      out.push(Object.assign(base, { ic: 'passi', col: '#e8d48a', act: 'salto', tip: [['Salto', String(a.salto.m).replace('.', ',') + ' m'], ['Costa', String(a.salto.costo).replace('.', ',') + ' m di movimento']],
        g: LAB[a.sez] + ' · clic: scegli dove atterra (sopra oggetti e creature)' }));
    } else if (a.tipo === 'inc' && auto('incmostri')) {
      // blocco 11: un'icona per incantesimo (usi al giorno sul pallino; clic destro: di nuovo disponibile)
      const m = mst(t);
      a.inc.spells.forEach((x, k) => {
        const usati = m.g['✦' + x.base] || 0;
        out.push({ n: x.n, eco: a.eco, i, k, ic: 'magia', col: '#b48cff', act: 'inc', q: x.giorno ? Math.max(0, x.giorno - usati) + '/' + x.giorno : '', sp: x.giorno && usati >= x.giorno ? 'usato ' + x.giorno + (x.giorno > 1 ? ' volte' : ' volta') + ' oggi' : '',
          tip: [['Uso', x.giorno ? x.giorno + ' al giorno' : 'a volontà'], ['CD', String(a.inc.cd)], ['Per colpire', '+' + a.inc.bon]], g: LAB[a.sez] + ' · Incantesimi · clic: lo lancia (bersaglio, tiro salvezza o area)' });
      });
    } else if (a.tipo === 'multi') {
      out.push(Object.assign(base, { ic: 'combattimento', col: '#f0c060', act: 'multi', tip: a.passi ? [['Attacchi', a.passi.length]] : [],
        g: a.passi ? 'Azione · clic: gli attacchi uno dopo l\'altro' : 'Azione · da fare a mano (clic: segna l\'azione)' }));
    } else {
      out.push(Object.assign(base, { ic: a.sez === 'bo' ? 'fuoco' : a.sez === 're' ? 'scudo' : /incantesim/i.test(a.n) ? 'magia' : 'libri', col: '#c9bca6', act: 'usa', g: LAB[a.sez] + ' · clic: la usa (segna l\'azione)' }));
    }
  });
  // Resistenza leggendaria e tana (blocco 11)
  const mo = findMon(t.mon), tana = !!mst(t).tana, rl = auto('resleg') && resLeggendaria(mo, tana);
  if (rl) out.push({ ic: 'scudo', col: '#f0c060', n: 'Resistenza leggendaria', act: 'rl', q: Math.max(0, rl - (mst(t).g.RL || 0)) + '/' + rl, sp: (mst(t).g.RL || 0) >= rl ? 'finita per oggi' : '',
    g: 'Si usa da sola quando la creatura fallisce un tiro salvezza (sulla carta: clic sulla riga per toglierla) · clic destro: tutti gli usi di nuovo' });
  if (haTana(mo)) out.push({ ic: 'rovine', col: tana ? '#f0c060' : '#8a7f6e', n: tana ? 'Nella tana' : 'Fuori dalla tana', act: 'tana', g: 'Clic: ' + (tana ? 'fuori dalla tana' : 'nella tana') + ' (nella tana: più usi di Resistenza e azioni leggendarie)' });
  out.push({ ic: 'dadi', col: '#f0c060', n: 'Scheda: prove e tiri salvezza', act: 'scheda', g: 'Apre la scheda della creatura (tiri cliccabili)' });
  return out;
}

/* ---------- disegno ---------- */
function draw() {
  ascoltaAree();
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'hudBarGm'; document.body.appendChild(bar);
    bar.addEventListener('click', onAct); bar.addEventListener('contextmenu', onAlt); bar.addEventListener('mouseover', tipOn); bar.addEventListener('mouseout', tipOff);
  }
  const t = chi(), m = t && findMon(t.mon);
  if (t && !planciaMia()) {                            // tolta dal Master in Aspetto: le carte aperte restano
    if (!bar.hidden) { bar.hidden = true; bar.innerHTML = ''; document.body.classList.remove('hudGmOn'); }
    return;
  }
  if (!t || !m) {
    if (!bar.hidden) { bar.hidden = true; bar.innerHTML = ''; document.body.classList.remove('hudGmOn'); if (MV.on && MV.t && MV.t.mon) fineMuovi(); }
    if (G.seq || G.ts) chiudiTutto();
    if (t && !m) loadBest().then(() => { if (findMon(t.mon)) draw(); }).catch(() => {});
    return;
  }
  if (G.tok !== t.id || G.mon !== t.mon) { if (G.tok !== t.id) chiudiTutto(); G.tok = t.id; G.mon = t.mon; G.adv = 0; G.az = azioniDi(m); }
  ricariche(t);
  bar.hidden = false; document.body.classList.add('hudGmOn');
  const e = eco(), md = modoDi(t, m), vel = md.m, resta = Math.max(0, vel - e.mv), tutti = modi(m);
  const cur = Number(t.hp) || 0, mx = Number(t.maxHp) || Number(m.pf) || 1, img = t.img || '';
  const ritratto = '<button class="hbPort" data-act="scheda" title="Scheda della creatura">' + (img ? '<img alt="" src="' + esc(img) + '">' : '<span>' + esc(((t.name || '?').match(/\b\w/g) || ['?']).slice(0, 2).join('').toUpperCase()) + '</span>') + '</button>' +
    '<span class="hbCa" title="Classe armatura">' + esc(String(t.ca || m.ca || '?').replace(/\s.*$/, '')) + '</span>' +
    '<div class="hbHp" title="Punti ferita"><b style="width:' + Math.max(0, Math.min(100, cur / mx * 100)) + '%"></b><span>' + cur + ' / ' + mx + '</span></div>';
  const pip = (k, lab) => '<button class="hbE' + (e[k] ? ' used' : '') + '" data-act="eco:' + k + '" title="' + lab + (e[k] ? ' (usata: clic per ridarla)' : '') + '"><i class="' + k + '"></i>' + lab + '</button>';
  const risorse = '<div class="hbRes"><b class="hbNome">' + esc(t.name || m.n) + '</b>' + pip('az', 'Azione') + pip('bo', 'Bonus') + pip('re', 'Reazione') +
    '<span class="hbMv" title="Movimento rimasto in questo turno (' + esc(MODI[md.k] || md.k).toLowerCase() + ')">' + svg('passi', 15) + '<u><b style="width:' + (vel ? resta / vel * 100 : 0) + '%"></b></u>' + resta.toLocaleString('it-IT') + ' m</span>' +
    (tutti.length > 1 ? '<span class="hbModi">' + tutti.map(x => '<button class="' + (x.k === md.k ? 'on' : '') + '" data-act="modo:' + x.k + '" title="' + esc(MODI[x.k] || x.k) + ': ' + String(x.m).replace('.', ',') + ' m' + (x.fl ? ' (fluttua)' : '') + '">' + esc((MODI[x.k] || x.k).replace(/^A piedi$/, 'Piedi').replace(/ndo$/, '')) + ' ' + String(x.m).replace('.', ',') + '</button>').join('') + '</span>' : '') + '</div>';
  G.list = icone(t);
  const n = Math.max(12, Math.ceil(G.list.length / 12) * 12);
  // il Master non è mai bloccato: Azione / Bonus / Reazione sono solo un promemoria (l'icona resta accesa); un'azione
  // scarica o finita per oggi ha solo un segno, e si può usare lo stesso
  const cella = (o, i) => o ? '<button class="hbS' + (o.sp ? ' scarica' : '') + '" data-act="' + o.act + ':' + i + '" data-i="' + i + '" aria-label="' + esc(o.n) + '">' +
    (o.eco ? '<i class="ec ' + o.eco + '"></i>' : '') + (o.pic || svg(o.ic, 28, o.col)) + (o.q ? '<span class="q">' + esc(o.q) + '</span>' : '') + '</button>' : '<span class="hbS vuota"></span>';
  const griglia = '<div class="hbGrid">' + Array.from({ length: n }, (_, i) => cella(G.list[i], i)).join('') + '</div>';
  const adv = '<div class="hbAdv">' + [[1, 'V', 'Vantaggio'], [0, 'N', 'Normale'], [-1, 'S', 'Svantaggio']].map(([v, l, tt]) => '<button class="' + (G.adv === v ? 'on' : '') + '" data-act="adv:' + v + '" title="' + tt + ' (prossimo attacco)">' + l + '</button>').join('') + '</div>';
  const lato = '<div class="hbSide">' + adv + '<div class="hbRow"><button class="hbR' + (MV.on && MV.t && MV.t.id === t.id ? ' on' : '') + '" data-act="muovi" title="Muovi: le caselle che raggiunge e il percorso (puoi anche trascinarla come sempre)">' + svg('passi', 24) + '</button></div></div>' +
    '<button class="hbEnd" data-act="fine" title="Passa al prossimo nel giro dei turni">' + svg('clessidra', 26) + '<span>Fine turno</span></button>';
  bar.innerHTML = '<div class="hbPortW">' + ritratto + '</div><div class="hbCore">' + seqHTML() + risorse + '<div class="hbBar">' + griglia + '</div></div>' + lato;
}
// la riga del multiattacco in corso, sopra le risorse
function seqHTML() {
  const q = G.seq; if (!q || q.i >= q.passi.length) return '';
  const p = q.passi[q.i];
  const sc = p.scelte.map(j => '<button class="btn small' + (p.scelte.length === 1 ? ' pri' : '') + '" data-act="passo:' + j + '">' + esc(G.az[j].n) + '</button>').join(' ');
  return '<div class="hbMenu hbSeq"><b>' + esc(q.n) + '</b> · ' + (q.attesa ? 'attacco ' + q.i + ' di ' + q.passi.length + ' in corso…' : 'attacco ' + (q.i + 1) + ' di ' + q.passi.length + ': ' + sc) +
    ' <button class="btn small" data-act="salta">Salta</button> <button class="btn small" data-act="finemulti">Fine</button></div>';
}

/* ---------- azioni ---------- */
function onAct(ev) {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const [k, a] = b.dataset.act.split(':'), t = chi(); if (!t) return;
  if (tip) tip.hidden = true;
  if (MV.on && k !== 'muovi' && k !== 'eco') fineMuovi();
  if (k === 'eco') { const e = eco(); e[a] = !e[a]; return draw(); }
  if (k === 'adv') { G.adv = Number(b.dataset.act.slice(4)) || 0; return draw(); }
  if (k === 'scheda') return hooks.openSheet && hooks.openSheet(t);
  if (k === 'fine') { chiudiTutto(); if (hooks.passaTurno) hooks.passaTurno(); return; }
  if (k === 'modo') { G.modo[t.id] = a; salvaMst(t, Object.assign(mst(t), { modo: a })); if (MV.on) fineMuovi(); return draw(); }
  if (k === 'muovi') {
    if (MV.on) { fineMuovi(); return draw(); }
    const md = modoDi(t, findMon(t.mon)), vm = Math.max(0, md.m - (t.ef && t.ef.lento ? 3 : 0) - (t.ef && t.ef.tendini ? 4.5 : 0));   // Lentezza: −3 m; Colpo ai tendini: −4,5 m
    let resta = vm - eco().mv, costo = 1;
    if (auto('prono') && haCond(t, 'prono') && md.k !== 'volare') {      // prono: si rialza (metà) o striscia (doppio)
      const pr = proneMuovi(vm, eco().mv, () => { const c = Object.assign({}, t.conds || {}); delete c.prono; if (hooks.changeTok) hooks.changeTok(t.id, { conds: c }); });
      eco().mv += pr.spesi; resta = pr.resta; costo = pr.costo; toast(pr.msg.replace('Ti rialzi', (t.name || 'La creatura') + ' si rialza').replace('Non ti resta', 'Non le resta').replace(': strisci', ': striscia'));
      if (resta < 1.5) { draw(); return; }
    } else if (resta < 1.5) { resta = vm || md.m; toast('Il movimento del turno è finito: la muovi lo stesso (' + String(resta).replace('.', ',') + ' m)'); }
    avviaMuovi(t, resta, mt => { eco().mv += mt * costo; draw(); }, { vola: md.k === 'volare', scava: md.k === 'scavare', modo: MODI[md.k] });
    return draw();
  }
  if (k === 'passo') return passo(t, Number(a));
  if (k === 'salta') { if (G.seq) { G.seq.i++; G.seq.attesa = false; if (G.seq.i >= G.seq.passi.length) G.seq = null; } return draw(); }
  if (k === 'finemulti') { G.seq = null; return draw(); }
  const o = G.list[Number(a)]; if (!o) return;
  if (k === 'rl') return toast('Resistenza leggendaria: si usa da sola sulla carta dei tiri salvezza (restano ' + o.q + ')');
  if (k === 'tana') { const m = mst(t); m.tana = !m.tana; salvaMst(t, m); toast((t.name || 'La creatura') + (m.tana ? ' è nella sua tana' : ' è fuori dalla tana')); return draw(); }
  const az = G.az[o.i];
  if (k === 'inc') return lanciaInc(t, az, o.k);
  // un'azione leggendaria dalla barra: spende un uso come dalla carta (di regola si usa dopo il turno di un altro)
  if (az && az.sez === 'le' && auto('leggendarie')) { toast('Azione leggendaria: di regola dopo il turno di un\'altra creatura (la carta si apre da sola)'); const m = legDi(t); usaLeg(t, m ? azioniLeg(m).findIndex(x => x.n === az.n) : -1); return draw(); }
  if (az && o.sp) toast(az.n + ': ' + o.sp + ' · la usi lo stesso');
  if (k === 'att') return attacca(t, az, () => { if (az.eco) eco()[az.eco] = true; usata(t, az); draw(); });
  if (k === 'multi') {
    if (!az.passi) { eco().az = true; toast(az.n + ': ' + az.d.slice(0, 160)); return draw(); }
    G.seq = { n: az.n, passi: az.passi, i: 0, attesa: false, eco: false }; draw();
    const p = az.passi[0]; if (p.scelte.length === 1 && G.az[p.scelte[0]].tipo === 'att') passo(t, p.scelte[0]);
    return;
  }
  if (k === 'ts') return avviaTs(t, az);
  if (k === 'salto') {
    if (MV.on) fineMuovi();
    const md = modoDi(t, findMon(t.mon));
    // il Master non è bloccato: se i metri non bastano il balzo si fa lo stesso
    avviaMuovi(t, Math.max(md.m - eco().mv, az.salto.costo), costo => { eco().mv += costo; if (az.eco) eco()[az.eco] = true; usata(t, az); draw(); }, { salto: az.salto, modo: az.n });
    return draw();
  }
  if (k === 'usa') { if (az.eco) eco()[az.eco] = true; usata(t, az); toast(az.n + ': ' + String(az.d).slice(0, 180) + (az.d.length > 180 ? '…' : '')); return draw(); }
}
// clic destro: un'azione scarica (o finita per oggi) torna disponibile
function onAlt(ev) {
  const b = ev.target.closest && ev.target.closest('.hbS[data-i]'); if (!b) return;
  const o = G.list[Number(b.dataset.i)], t = chi(); if (!o || !t) return;
  if (o.act === 'rl') { ev.preventDefault(); const m = mst(t); m.g = Object.assign({}, m.g); delete m.g.RL; salvaMst(t, m); toast('Resistenza leggendaria: tutti gli usi di nuovo'); return draw(); }
  if (o.act === 'inc') { ev.preventDefault(); const x = G.az[o.i].inc.spells[o.k], m = mst(t); m.g = Object.assign({}, m.g); delete m.g['✦' + x.base]; salvaMst(t, m); toast(x.n + ': di nuovo disponibile'); return draw(); }
  if (o.i === undefined) return;
  ev.preventDefault();
  if (o.sp || mst(t).g[o.n]) ripristina(t, G.az[o.i]);
}
// dalla scheda della creatura (bestiario.js): un'azione con tiro salvezza (soffio del drago…), come dal pulsante della barra.
// Se non è la creatura di turno nella barra, il conteggio delle azioni della barra non si tocca.
hooks.tsDallaScheda = (id, nome) => {
  const t = S.tokens.find(x => x.id === id), m = t && findMon(t.mon);
  const az = m && azioniDi(m).find(a => a.tipo === 'ts' && pulito(a.n) === nome);
  if (!az) return toast('Questa azione va fatta a mano', true);
  const sp = esaurita(t, az); if (sp) toast(az.n + ': ' + sp + ' · la usi lo stesso');
  chiudiTutto();
  avviaTs(t, az, t.id === G.tok ? undefined : () => draw());
};
// attacco di opportunità di una creatura (opportunita.js): il suo primo attacco in mischia, subito contro chi si allontana
hooks.attaccoOpportunita = (rid, tid2) => {
  const t = S.tokens.find(x => x.id === rid), m = t && findMon(t.mon);
  const az = m && azioniDi(m).find(a => a.att && a.att.mischia);
  if (!az) return toast('Questa creatura non ha attacchi in mischia', true);
  if (inAttesa().length) return toast('C\'è già un attacco in attesa: decidi prima quello', true);
  const x = az.att;
  if (avviaAttacco(t.id, { arma: x.arma, bon: x.bon, dmg: x.dmg, tipo: x.tipo, adv: 0, reaz: true }, true) && hooks.mira) hooks.mira(tid2);
};
// blocco 11: un incantesimo della creatura (voce «Incantesimi»), con il catalogo SRD: attacco con incantesimo (bersaglio,
// il bonus della creatura), tiro salvezza (bersaglio o area, la CD della creatura, la condizione a chi fallisce), oppure
// da fare a mano (descrizione). Gli usi al giorno nel campo mst della pedina (g['✦nome'])
const AB_N = { for: 'Forza', des: 'Destrezza', cos: 'Costituzione', int: 'Intelligenza', sag: 'Saggezza', car: 'Carisma' };
async function lanciaInc(t, az, k) {
  const x = az && az.inc && az.inc.spells[k]; if (!x) return;
  const key = '✦' + x.base;
  if (x.giorno && (mst(t).g[key] || 0) >= x.giorno) toast(x.n + ': già usato ' + x.giorno + (x.giorno > 1 ? ' volte' : ' volta') + ' oggi · lo lanci lo stesso');
  const fatto = () => {
    if (az.eco) eco()[az.eco] = true;
    if (x.giorno) { const m = mst(t); m.g = Object.assign({}, m.g, { [key]: (m.g[key] || 0) + 1 }); salvaMst(t, m); }
    draw();
  };
  const sp = (await catalogoIncantesimi()).find(c => String(c.n).toLowerCase() === x.base.toLowerCase());
  if (!sp || !sp.kind) { fatto(); return toast(x.n + ': ' + (sp ? String(sp.d).slice(0, 200) + (String(sp.d).length > 200 ? '…' : '') : 'da fare a mano (non è nel catalogo)')); }
  const tipo = tipoIncantesimo(sp).toLowerCase(), dmg = String(sp.f || '').replace(/\s+/g, '');
  if (sp.kind === 'atk') {
    if (inAttesa().length) return toast('C\'è già un attacco in attesa: decidi prima quello', true);
    const adv = G.adv; G.adv = 0;
    avviaAttacco(t.id, Object.assign({ arma: x.base.slice(0, 40), bon: az.inc.bon, dmg, tipo, adv }, gittataIncantesimo(sp)), true, fatto);
    return draw();
  }
  const fo = formaIncantesimo(sp), cond = (hooks.condIncantesimo && hooks.condIncantesimo(sp)) || '';
  const effetto = (String(sp.d || '').match(/(?:in caso di (?:tiro salvezza )?fallit\w*|se lo fallisce|se fallisce|altrimenti)[^.]*\./i) || [''])[0].slice(0, 220);
  const ts = { ab: sp.sab || 'sag', abN: AB_N[sp.sab] || 'Saggezza', ab2: '', cd: az.inc.cd, dmg, tipo, meta: /met[àa] dei danni/i.test(sp.d || ''), una: !fo, area: '', forma: fo, effetto, da: t.id };
  if (cond) { ts.cond = cond; const f = fineDaTesto(sp.d); if (f) ts.fine = f; }
  avviaTs(t, { n: x.base, sez: az.sez, eco: az.eco, ts }, fatto);
}
// un attacco della creatura: bersaglio sulla mappa (portata e gittata controllate in attacchi.js)
function attacca(t, az, partito) {
  if (inAttesa().length) return toast('C\'è già un attacco in attesa: decidi prima quello', true);
  const x = az.att, adv = G.adv; G.adv = 0;
  avviaAttacco(t.id, { arma: x.arma, bon: x.bon, dmg: x.dmg, tipo: x.tipo, adv, mischia: x.mischia, portata: x.portata, distanza: x.distanza, gitt: x.gitt }, true, partito);
  draw();
}
// un passo del multiattacco: l'azione scelta (attacco, o tiro salvezza come «usa Stritolare»)
function passo(t, j) {
  const q = G.seq, az = G.az[j]; if (!q || !az) return;
  const avanti = () => {
    if (!q.eco) { q.eco = true; eco().az = true; }
    q.i++; q.attesa = q.i < q.passi.length; if (!q.attesa) G.seq = null; draw();
  };
  if (az.tipo === 'att') return attacca(t, az, avanti);
  if (az.tipo === 'ts') return avviaTs(t, az, avanti);
  if (az.tipo === 'inc') { toast('Al posto di un attacco: lancia l\'incantesimo dalla barra'); return avanti(); }
  usata(t, az); toast(az.n + ': ' + String(az.d).slice(0, 160)); avanti();
}
// finito un attacco della sequenza (deciso dal Master): parte da solo il prossimo, se è un attacco senza scelte
on('attacchi', () => {
  const q = G.seq; if (!q || !q.attesa || inAttesa().length) return;
  q.attesa = false; draw();
  const p = q.passi[q.i], t = chi();
  if (t && p && p.scelte.length === 1 && G.az[p.scelte[0]].tipo === 'att') setTimeout(() => { if (G.seq === q && !q.attesa && !inAttesa().length) passo(t, p.scelte[0]); }, 400);
});

/* ---------- tiri salvezza ---------- */
// si scelgono i bersagli sulla mappa (una creatura: basta un clic; più creature: clic per aggiungere/togliere, poi «Tira»)
function avviaTs(t, az, fatto, sel) {
  chiudiTs();
  // un'azione ad area (cono, linea, sfera…): prima si mira la figura, chi c'è dentro diventa il bersaglio
  if (az.ts.forma && !sel) return avviaArea(t, az.ts.forma, az.ts.tipo, az.n, ids => avviaTs(t, az, fatto, ids));
  G.ts = { da: t.id, az, fatto, sel: new Set(sel || []), prima: hooks.mira };
  hooks.mira = id => { sceltoTs(id); return true; };
  document.body.classList.add('mira');
  let b = $('attMira');
  if (!b) { b = document.createElement('div'); b.id = 'attMira'; document.body.appendChild(b); }
  b.hidden = false;
  bannerTs(); evidenzia();
}
// i bersagli scelti si vedono: in 2D un alone arancione, in 3D l'anello sotto la pedina (come le aree)
function evidenzia() {
  const q = G.ts, sel = q ? q.sel : new Set();
  document.querySelectorAll('#tokens .token').forEach(el => el.classList.toggle('bersaglio', sel.has(el.dataset.id)));
  setTimeout(() => { if (hooks.areaMarks3d) hooks.areaMarks3d(new Map([...((G.ts && G.ts.sel) || [])].map(id => [id, '#ff9a4a']))); }, 30);
}
function bannerTs() {
  const b = $('attMira'), q = G.ts; if (!b || !q) return;
  const x = q.az.ts, nomi = [...q.sel].map(id => [id, (S.tokens.find(o => o.id === id) || {}).name || '?']);
  const fig = x.forma ? ({ cono: 'Cono di ', linea: 'Linea di ', sfera: 'Sfera, raggio ', cilindro: 'Cilindro, raggio ', cubo: 'Cubo di ', emanazione: 'Emanazione di ' }[x.forma.shape] || '') +
    String(x.forma.size).replace('.', ',') + ' m' + (x.forma.shape === 'linea' ? ' × ' + String(x.forma.w || 1.5).replace('.', ',') + ' m' : '') : (x.una ? 'una creatura' : 'più creature');
  b.classList.add('tsBox');
  b.innerHTML = '<div class="tsH"><b class="tsN"></b><span class="tsCd">TS ' + esc(x.abN) + ' · CD ' + x.cd + '</span><span class="small muted">' + esc(fig) + '</span><button class="cbIcon" data-ts="x" title="Annulla (Esc)">✕</button></div>' +
    (x.una ? '<div class="small">Tocca la creatura da colpire.</div>'
      : '<div class="tsChips">' + (nomi.length ? nomi.map(([id, n]) => '<button class="tsChip" data-ts="via:' + esc(id) + '" title="Togli">' + esc(n) + ' <span>✕</span></button>').join('') : '<span class="small muted">Nessun bersaglio: tocca le pedine sulla mappa</span>') + '</div>' +
        '<div class="tsF"><span class="small muted">Tocca una pedina per aggiungerla o toglierla</span><button class="btn small pri" data-ts="tira"' + (q.sel.size ? '' : ' disabled') + '>Tira i TS (' + q.sel.size + ')</button></div>');
  b.querySelector('.tsN').textContent = q.az.n;
  b.onclick = e => {
    const k = e.target.closest('[data-ts]'); if (!k) return;
    const v = k.dataset.ts;
    if (v === 'x') return chiudiTs();
    if (v.startsWith('via:')) { q.sel.delete(v.slice(4)); evidenzia(); return bannerTs(); }
    tiraTs();
  };
}
function sceltoTs(id) {
  const q = G.ts; if (!q) return;
  if (id === q.da) return toast('Scegli i bersagli, non la creatura stessa');
  if (q.sel.has(id)) q.sel.delete(id); else q.sel.add(id);
  evidenzia();
  if (q.az.ts.una) return tiraTs();
  bannerTs();
}
function chiudiTs() {
  const q = G.ts; if (!q) return;
  hooks.mira = q.prima; G.ts = null;
  document.body.classList.remove('mira');
  document.querySelectorAll('#tokens .token.bersaglio').forEach(el => el.classList.remove('bersaglio'));
  if (hooks.areaMarks3d) hooks.areaMarks3d(new Map());
  const b = $('attMira'); if (b) { b.hidden = true; b.onclick = null; b.classList.remove('tsBox'); }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && G.ts) { e.stopPropagation(); chiudiTs(); } }, true);
// bonus al TS di una creatura del bestiario (i personaggi tirano da soli)
// «for|des» (lotta): la creatura sceglie la migliore
const bonusTs = (b, ab) => { const m = findMon(b.mon); return m ? Math.max(...String(ab).split('|').map(a => tsMostro(m, a))) : 0; };
async function tiraTs() {
  const q = G.ts; if (!q || !q.sel.size) return;
  const t = S.tokens.find(x => x.id === q.da), az = q.az, x = az.ts, ids = [...q.sel], fatto = q.fatto;
  chiudiTs();
  if (!t) return;
  if (az.eco && !fatto) eco()[az.eco] = true;
  usata(t, az); if (fatto) fatto();
  draw();
  G.carta = { az, x, righe: await tiraRighe(ids, x), danni: await tiraDanni(x, az.n), da: t.id };
  cartaTs();
}
// i TS di chi è dentro: le creature li tira il gioco (bonus dal bestiario), i personaggi li tirano i giocatori
async function tiraRighe(ids, x) {
  const righe = [];
  for (const id of ids) {
    const b = S.tokens.find(o => o.id === id); if (!b) continue;
    // danni extra senza tiro salvezza (punizioni, Colpo divino… dai mattoncini): li prende tutti
    if (!x.ab) { righe.push({ id, nome: b.name || 'Creatura', tot: '—', ok: false, senzaTs: true }); continue; }
    // i personaggi dei giocatori il TS lo tirano loro: nella carta il Master segna superato o fallito
    // condizioni: paralizzato, pietrificato, stordito, privo di sensi falliscono da soli i TS di Forza e Destrezza;
    // trattenuto ha svantaggio ai TS di Destrezza
    const cs = condTs(b, String(x.ab).split('|')[0]);
    if (cs.fail) { righe.push({ id, nome: b.name || (b.mon ? 'Creatura' : 'Personaggio'), tot: 'fallito (' + cs.fail + ')', ok: false, pg: !b.mon }); continue; }
    // vantaggio o immunità contro la condizione dell'effetto (tratti della specie, privilegi: st.vc / st.ic sulla pedina)
    const vc = x.cond && b.st && String(b.st.vc || '').split(',').includes(x.cond), ic = x.cond && b.st && String(b.st.ic || '').split(',').includes(x.cond);
    if (!b.mon) { righe.push({ id, nome: b.name || 'Personaggio', tot: ic ? 'immune a ' + x.cond : [cs.dis ? 'svantaggio (' + cs.dis + ')' : '', vc ? 'vantaggio (contro ' + x.cond + ')' : ''].filter(Boolean).join(', '), ok: null, pg: true }); continue; }
    // creatura immune alla condizione (bestiario): se l'effetto è solo la condizione, niente tiro
    if (x.cond && !x.dmg && immuneCond(b, x.cond, findMon(b.mon))) { righe.push({ id, nome: b.name || 'Creatura', tot: 'immune a ' + (COND_N[x.cond] || x.cond).toLowerCase(), ok: true }); continue; }
    const bon = bonusTs(b, x.ab);
    const r = await roll((cs.dis ? '2d20kl1' : '1d20') + (bon ? (bon > 0 ? '+' : '') + bon : ''), (b.name || 'Creatura') + ': TS ' + x.abN, !!b.mon);
    if (!r || r.total === undefined) continue;
    // Resistenza leggendaria (blocco 11): fallito, la usa da sola e lo supera (clic sulla riga per toglierla: l'uso torna)
    const rl = r.total < x.cd && auto('resleg') && resLeggendaria(findMon(b.mon), mst(b).tana) > (mst(b).g.RL || 0);
    if (rl) usaRL(b, 1);
    righe.push({ id, nome: b.name || 'Creatura', tot: r.total, ok: r.total >= x.cd || rl, rl });
  }
  return righe;
}
function usaRL(b, n) {
  const t = S.tokens.find(o => o.id === b.id) || b, m = mst(t);
  m.g = Object.assign({}, m.g, { RL: Math.max(0, (m.g.RL || 0) + n) }); salvaMst(t, m);
  const tot = resLeggendaria(findMon(t.mon), m.tana);
  toast((t.name || 'La creatura') + (n > 0 ? ' usa la Resistenza leggendaria' : ': Resistenza leggendaria restituita') + ' (restano ' + Math.max(0, tot - m.g.RL) + ')');
}
async function tiraDanni(x, nome) {
  if (!x.dmg) return 0;
  const r = await roll(x.dmg, nome + ': danni', false);
  return r && r.total !== undefined ? r.total : 0;
}

/* ---------- incantesimi ad area dei giocatori (plancia.js): il Master ha l'ultima parola ---------- */
// arrivano in coda («aree», stato attesa); la carta mostra prima la proposta (chi lancia, cosa, chi è dentro: si
// possono togliere bersagli), poi «Tira i TS e i danni» porta alla carta solita (superato / fallito, Applica)
let aSub = null;
function ascoltaAree() {
  if (aSub || !isGm()) return;
  aSub = onSnapshot(query(collection(db, 'tables', tid, 'aree'), where('stato', '==', 'attesa')), sn => {
    const tutte = sn.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    // le reazioni a un attacco (Scudo, Schivata prodigiosa…) non hanno carta: compaiono su quella dell'attacco (attacchi.js)
    // Imposizione delle mani su un'altra creatura (plancia.js, tipo «cura»): niente carta, si applica subito
    const DA_SOLE = ['cura', 'isp', 'aiuto', 'stab'];       // richieste dei giocatori che il Master applica da solo
    tutte.filter(g => DA_SOLE.includes(g.tipo) && !g.reaz).forEach(curaDaGiocatore);
    G.reaz = tutte.filter(g => g.reaz); G.coda = tutte.filter(g => !g.reaz && !DA_SOLE.includes(g.tipo));
    if (hooks.attRender) hooks.attRender();
    if (G.carta && G.carta.doc && !G.coda.some(g => g.id === G.carta.doc)) { G.carta = null; cartaTs(); }   // annullata dal giocatore
    prossima();
  }, () => {});
}
function curaDaGiocatore(g) {
  if (G.cure && G.cure.has(g.id)) return;
  (G.cure || (G.cure = new Set())).add(g.id);
  const b = S.tokens.find(o => o.id === (g.bersagli || [])[0]), n = Number(g.dmg) || 0, chi = (S.tokens.find(o => o.id === g.da) || {}).name || 'Un giocatore';
  // Ispirazione bardica: il dado segnato sulla pedina di chi lo riceve (ef.isp), lo usa lui dopo un tiro (plancia.js)
  // blocco 9: Aiuto (vantaggio al prossimo tiro, ef.aiu) e Stabilizzare (3 successi contro la morte) su un altro personaggio
  if (g.tipo === 'aiuto' || g.tipo === 'stab') {
    const ok = !!b && auto('azioni');
    if (ok && g.tipo === 'aiuto') { hooks.changeTok(b.id, { ef: Object.assign({}, b.ef, { aiu: { da: String(g.effetto || chi).slice(0, 40), r: Number(String(turnoKeyGm() || '').split('|')[0]) || 0 } }) }); toast(chi + ' aiuta ' + (b.name || '?')); }
    if (ok && g.tipo === 'stab') { hooks.changeTok(b.id, { ds: { s: 3, f: Number((b.ds || {}).f) || 0 } }); toast((b.name || '?') + ' è stabile (' + chi + ')'); }
    updateDoc(doc(db, 'tables', tid, 'aree', g.id), { stato: ok ? 'fatto' : 'annullato' }).catch(() => {});
    return;
  }
  if (g.tipo === 'isp') {
    const ok = b && auto('bardo') && /^d(6|8|10|12)$/.test(g.dmg || '');
    if (ok) { hooks.changeTok(b.id, { ef: Object.assign({}, b.ef, { isp: { d: g.dmg, da: String(g.effetto || chi).slice(0, 40) } }) }); toast(chi + ' dà un dado d\'Ispirazione bardica (' + g.dmg + ') a ' + (b.name || '?')); }
    updateDoc(doc(db, 'tables', tid, 'aree', g.id), { stato: ok ? 'fatto' : 'annullato' }).catch(() => {});
    return;
  }
  if (b && auto('paladino')) {
    if (n > 0 && typeof b.hp === 'number') (hooks.cambiaPf || ((i, hp) => hooks.changeTok(i, { hp })))(b.id, Math.min(b.maxHp || 9999, b.hp + n));
    if (/avvelenato/.test(g.effetto || '') && b.conds && b.conds.avvelenato) { const c = Object.assign({}, b.conds); delete c.avvelenato; hooks.changeTok(b.id, { conds: c }); }
    toast(chi + ' · ' + (g.nome || 'Cura') + ' su ' + (b.name || '?') + ': ' + (g.effetto || ''));
  }
  updateDoc(doc(db, 'tables', tid, 'aree', g.id), { stato: b && auto('paladino') ? 'fatto' : 'annullato' }).catch(() => {});
}
// Scacciare non morti: chi non è un non morto (dal bestiario) parte già fuori; il Master può rimetterlo
const nonMorto = t => { const m = t && t.mon && findMon(t.mon); return !!(m && /non morto/i.test(m.t || '')); };
function prossima() {
  if (G.carta || !(G.coda || []).length) return;
  const g = G.coda[0], chi = (S.tokens.find(o => o.id === g.da) || {}).name || 'Un giocatore';
  G.carta = { fase: 'proposta', doc: g.id, chi, az: { n: g.nome }, x: { abN: g.abN, ab: g.ab, cd: g.cd, dmg: g.dmg, tipo: g.tipo, meta: g.meta, effetto: g.effetto, cond: g.cond || '', fine: g.fine || '', da: g.da },
    righe: (g.bersagli || []).filter(id => S.tokens.some(o => o.id === id)).map(id => ({ id, nome: (S.tokens.find(o => o.id === id) || {}).name || '?', fuori: g.nome === 'Scacciare non morti' && !nonMorto(S.tokens.find(o => o.id === id)) })), danni: 0 };
  cartaTs();
}
hooks.reazioniDi = id => (G.reaz || []).filter(g => g.reaz === id);
hooks.chiudiReaz = id => (G.reaz || []).filter(g => g.reaz === id).forEach(g => updateDoc(doc(db, 'tables', tid, 'aree', g.id), { stato: 'fatto' }).catch(() => {}));
const chiudiDoc = (c, stato) => { if (c && c.doc) updateDoc(doc(db, 'tables', tid, 'aree', c.doc), { stato }).catch(() => {}); };
// la carta del Master: chi supera e chi no (clic sulla riga per cambiarlo), i danni per ognuno, l'effetto da ricordare
function cartaTs() {
  let box = $('tsCarta');
  if (!box) { box = document.createElement('div'); box.id = 'tsCarta'; document.body.appendChild(box); box.addEventListener('click', clicCarta); }
  const c = G.carta; if (!c) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  if (c.fase === 'proposta') {
    const dentro = c.righe.filter(r => !r.fuori).length;
    box.innerHTML = '<div class="attCarta"><div class="attT">' + svg('magia', 16, '#ff9a4a') + ' <b></b> ' + (c.x.ab ? 'lancia ' : 'usa ') + esc(c.az.n) + '</div>' +
      '<div class="small muted">' + (c.x.ab ? 'TS ' + esc(c.x.abN) + ' CD ' + c.x.cd : 'Senza tiro salvezza') + (c.x.cond && COND_N[c.x.cond] ? ' · se fallisce: ' + COND_N[c.x.cond] : '') + (c.x.dmg ? ' · danni ' + esc(c.x.dmg) + ' ' + esc(c.x.tipo || '') + (c.x.meta ? ' (metà a chi supera)' : '') : '') + '</div>' +
      '<div class="tsChips" style="margin:6px 0">' + (c.righe.length ? c.righe.map((r, i) => '<button class="tsChip' + (r.fuori ? ' fuori' : '') + '" data-fuori="' + i + '" title="' + (r.fuori ? 'Rimetti' : 'Togli') + '">' + esc(r.nome) + ' <span>' + (r.fuori ? '↺' : '✕') + '</span></button>').join('') : '<span class="small muted">Nessuno nell\'area</span>') + '</div>' +
      '<div class="attB"><button class="btn small ok" data-c="tira"' + (dentro ? '' : ' disabled') + '>' + (c.x.ab ? 'Tira i TS' + (c.x.dmg ? ' e i danni' : '') : 'Tira i danni') + ' (' + dentro + ')</button><button class="btn small" data-c="no">Annulla</button></div></div>';
    box.querySelector('.attT b').textContent = c.chi;
    return;
  }
  c.righe.forEach(r => {
    // Elusione (monaco, ladro 7): con un TS di Destrezza a metà danni, 0 se lo supera e metà se lo fallisce
    const bt = S.tokens.find(o => o.id === r.id), el = bt && bt.st && bt.st.el && c.x.ab === 'des' && c.x.meta && !incapacitato(bt);
    r.el = !!el;
    const base = !c.x.dmg || r.ok === null ? 0 : el ? (r.ok ? 0 : Math.floor(c.danni / 2)) : r.ok ? (c.x.meta ? Math.floor(c.danni / 2) : 0) : c.danni;
    r.val = VALORE[difese(S.tokens.find(o => o.id === r.id), c.x.tipo).sug || 'uno'](base);
  });
  box.innerHTML = '<div class="attCarta"><div class="attT">' + svg('fuoco', 16, '#ff9a4a') + ' ' + esc(c.az.n) + (c.x.ab ? ' · TS ' + esc(c.x.abN) + ' CD ' + c.x.cd : '') + '</div>' +
    (c.x.dmg ? '<div class="small muted">Danni ' + esc(c.x.dmg) + ' = <b>' + c.danni + '</b> ' + esc(c.x.tipo) + (!c.x.ab ? '' : c.x.meta ? ' · metà a chi supera' : ' · niente a chi supera') + '</div>' : '') +
    '<table class="tsT">' + c.righe.map((r, i) => r.pg && r.ok === null
      ? '<tr class="pg"><td>' + esc(r.nome) + '</td><td colspan="2" class="small muted">tira il giocatore (CD ' + c.x.cd + ')' + (r.tot ? ', con ' + esc(r.tot) : '') + '</td><td><button class="btn small ok" data-pg="' + i + ':1">Superato</button> <button class="btn small no" data-pg="' + i + ':0">Fallito</button></td></tr>'
      : (r.senzaTs ? '<tr><td>' + esc(r.nome) + '</td><td></td><td class="no">colpito</td>' : '<tr data-r="' + i + '" title="Clic per cambiare superato / fallito"><td>' + esc(r.nome) + (r.rl ? ' <span class="small tsRl" title="Ha usato la Resistenza leggendaria: clic sulla riga per toglierla">Resistenza leggendaria</span>' : '') + (r.el ? ' <span class="small muted" title="Supera: 0 danni · fallisce: metà">Elusione</span>' : '') + '</td><td><b>' + (r.pg && !r.tot ? '🎲' : esc(String(r.tot))) + '</b></td><td class="' + (r.ok ? 'ok' : 'no') + '">' + (r.ok ? 'superato' : 'fallito' + (c.x.cond && COND_N[c.x.cond] ? ' → ' + COND_N[c.x.cond] : '')) + '</td>') + '<td>' + (c.x.dmg ? '−' + r.val + ' PF' : '') + '</td></tr>').join('') + '</table>' +
    (c.x.effetto && c.x.effetto.length > 2 ? '<div class="small muted">' + (/^se /i.test(c.x.effetto) ? '' : c.x.ab ? 'Se fallisce: ' : 'Effetto: ') + esc(c.x.effetto) + '</div>' : '') +
    '<div class="attB">' + (c.x.dmg || c.x.cond ? '<button class="btn small ok" data-c="applica"' + (c.righe.some(r => r.ok === null) ? ' disabled title="Segna prima i tiri dei giocatori"' : '') + '>' + (c.x.dmg ? 'Applica i danni' : 'Applica') + '</button>' : '<button class="btn small ok" data-c="chiudi">Fatto</button>') + '<button class="cbIcon" data-c="x" title="Chiudi senza applicare">✕</button></div></div>';
}
async function clicCarta(e) {
  const c = G.carta; if (!c) return;
  const fu = e.target.closest('[data-fuori]'); if (fu) { const r = c.righe[Number(fu.dataset.fuori)]; r.fuori = !r.fuori; return cartaTs(); }
  const kk = e.target.closest('[data-c]');
  if (c.fase === 'proposta' && kk) {
    if (kk.dataset.c === 'no') { chiudiDoc(c, 'annullato'); G.carta = null; cartaTs(); return prossima(); }
    if (kk.dataset.c === 'tira') {
      kk.disabled = true;
      const ids = c.righe.filter(r => !r.fuori).map(r => r.id);
      c.righe = await tiraRighe(ids, c.x); c.danni = await tiraDanni(c.x, c.chi + ' · ' + c.az.n); c.fase = 'esito';
      return cartaTs();
    }
  }
  const pg = e.target.closest('[data-pg]'); if (pg) { const [i, v] = pg.dataset.pg.split(':'); c.righe[Number(i)].ok = v === '1'; return cartaTs(); }
  const r = e.target.closest('tr[data-r]'); if (r) { const x = c.righe[Number(r.dataset.r)]; x.ok = !x.ok; if (x.rl && !x.ok) { x.rl = false; const b = S.tokens.find(o => o.id === x.id); if (b) usaRL(b, -1); } return cartaTs(); }
  const k = e.target.closest('[data-c]'); if (!k) return;
  // lotta (Afferrare, Spingere): chi fallisce viene afferrato, buttato a terra o spinto (lotta.js)
  if (k.dataset.c === 'applica' && c.x && c.x.cond && hooks.esitoLotta) c.righe.forEach(x => { if (x.ok === false && !x.fuori) hooks.esitoLotta(c.x.cond, c.x.da || c.da, x.id, c.x.cd, c.x.fine, String(c.x.ab || '').split('|')[0], (c.az || {}).n || '', c.x.r10 ? 10 : 0); });
  if (k.dataset.c === 'applica') c.righe.forEach(x => { const b = S.tokens.find(o => o.id === x.id); if (b && x.val && typeof b.hp === 'number' && hooks.changeTok) (hooks.cambiaPf || ((i, hp) => hooks.changeTok(i, { hp: Math.max(0, hp) })))(b.id, b.hp - x.val); });
  // i numeri che salgono sopra le pedine, per tutti (attacchi.js, raccolta «esiti»)
  if (k.dataset.c === 'applica' && c.x && (c.x.dmg || c.x.ab)) {
    const righe = c.righe.filter(x => !x.fuori && (x.senzaTs || (x.ok !== null && x.ok !== undefined))).slice(0, 40).map(x => ({ id: x.id, v: Math.max(0, Math.round(Number(x.val) || 0)), ok: !x.senzaTs && !!x.ok }));
    if (righe.length) setDoc(doc(collection(db, 'tables', tid, 'esiti')), { ts: Date.now(), tipo: String(c.x.tipo || '').slice(0, 30), righe }).catch(() => {});
  }
  chiudiDoc(c, k.dataset.c === 'x' ? 'annullato' : 'fatto');
  G.carta = null; cartaTs(); prossima();
}
function chiudiTutto() { chiudiTs(); fineArea(); G.seq = null; }

/* ---------- dettaglio passandoci sopra (lo stesso riquadro della barra dei giocatori) ---------- */
function tipOn(ev) {
  const b = ev.target.closest && ev.target.closest('.hbS[data-i]'); if (!b) return;
  const o = G.list[Number(b.dataset.i)]; if (!o) return;
  tip = document.getElementById('hbTip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'hbTip'; document.body.appendChild(tip); }
  const ec = { az: '<i class="ec az"></i> Azione', bo: '<i class="ec bo"></i> Azione bonus', re: '<i class="ec re"></i> Reazione' }[o.eco] || '';
  tip.innerHTML = '<h5>' + esc(o.n) + '</h5>' + (ec ? '<div class="g">' + ec + '</div>' : '') +
    ((o.tip || []).length ? '<hr>' + o.tip.map(([x, v]) => '<div class="l"><span>' + esc(x) + '</span><b>' + esc(v) + '</b></div>').join('') : '') +
    (o.sp ? '<hr><div class="g">Scarica: ' + esc(o.sp) + ' · puoi usarla lo stesso · clic destro: di nuovo carica</div>' : '') +
    (o.d && (o.act === 'usa' || o.act === 'multi') ? '<hr><div class="g" style="display:block">' + esc(String(o.d).slice(0, 300)) + '</div>' : '') + (o.g ? '<hr><div class="g">' + esc(o.g) + '</div>' : '');
  const r = b.getBoundingClientRect(); tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(innerWidth - 270, r.left + r.width / 2 - 130)) + 'px'; tip.style.bottom = (innerHeight - r.top + 10) + 'px';
}
function tipOff(ev) { if (tip && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest('.hbS[data-i]'))) tip.hidden = true; }

['turno', 'turnoBarra', 'pedine', 'selezione', 'membri', 'regole'].forEach(e => on(e, draw));
window.addEventListener('resize', draw);

/* ---------- azioni leggendarie (blocco 7, regola «Azioni leggendarie») ----------
   Subito dopo il turno di un'altra creatura, a ogni creatura leggendaria in combattimento (in piedi, non incapacitata)
   con usi rimasti si apre la carta «Azioni leggendarie»: una sola azione per volta, poi la carta si chiude fino al turno
   dopo. 3 usi per round (clic sui pallini per cambiarli, per esempio 4 nella tana), che tornano tutti all'inizio del
   suo turno. Le azioni che dicono «non può effettuare di nuovo questa azione fino all'inizio del suo turno successivo»
   si spengono fino ad allora. «Effettua un attacco con X» e «usa X» fanno partire l'azione X della creatura; «si muove
   fino a metà della sua Velocità» prima la fa muovere. Gli incantesimi restano da fare a mano (il testo nella carta).
   Stato nel campo mst della pedina: lu = usi spesi, lk = chiave del suo turno, lx = azioni già fatte nel round, lm = usi. */
const LEG = { k: '', prima: [], carte: [], aperta: null, best: false };
const legDi = t => { const m = t && t.mon && findMon(t.mon); return m && (m.le || []).length ? m : null; };
const usiLeg = t => Number(mst(t).lm) || (mst(t).tana && haTana(t.mon && findMon(t.mon)) ? 4 : 3);   // nella tana: uno in più
const restanoLeg = t => Math.max(0, usiLeg(t) - (Number(mst(t).lu) || 0));
const unaVolta = a => /non può effettuare di nuovo questa azione fino all'inizio del suo turno/i.test(a.d || '');
const azioniLeg = m => azioniDi(m).filter(a => a.sez === 'le');
// l'azione a cui rimanda («effettua un attacco con Squarciare», «usa Sguardo Terribile», «Pugno Putrefacente o …»)
function rimando(m, a) {
  const tutte = azioniDi(m).filter(x => x.sez !== 'le'), d = String(a.d || '');
  const nomi = (d.match(/(?:attacco con|usa) ([^.]+)/i) || [])[1]; if (!nomi) return [];
  return nomi.split(/\s+o\s+/).map(n => tutte.find(x => pulito(x.n).toLowerCase() === pulito(n).toLowerCase().replace(/\s*\(.*$/, '').trim())).filter(Boolean);
}
function controllaLeg() {
  if (!isGm()) return;
  const k = turnoKeyGm();
  if (k === LEG.k) return;
  const prima = LEG.prima; LEG.k = k; LEG.prima = turnoToks().slice();
  if (!k) { LEG.carte = []; LEG.aperta = null; return cartaLeg(); }
  // all'inizio del suo turno tornano tutti gli usi (e le azioni «una volta per round»)
  LEG.prima.forEach(id => { const t = S.tokens.find(o => o.id === id); if (t && legDi(t)) { const m = mst(t); if (m.lk !== k) salvaMst(t, Object.assign(m, { lu: 0, lx: {}, lk: k })); } });
  // la reazione delle creature (Parata…) torna all'inizio del loro turno
  LEG.prima.forEach(id => { const t = S.tokens.find(o => o.id === id); if (t && t.mon && mst(t).rr) { const m = mst(t); delete m.rr; salvaMst(t, m); } });
  if (!auto('leggendarie') || !prima.length) { LEG.carte = []; return cartaLeg(); }
  // il bestiario non ancora caricato: si carica e si riprova (stesso cambio di turno)
  if (!LEG.best && inCombattimento().some(id => { const t = S.tokens.find(o => o.id === id); return t && t.mon && !findMon(t.mon); })) {
    LEG.best = true; LEG.k = ''; LEG.prima = prima; loadBest().then(() => controllaLeg()).catch(() => {}); return;
  }
  // dopo il turno di un'altra creatura: le carte delle leggendarie (non quella che ha appena finito né quella che comincia)
  LEG.carte = inCombattimento().map(id => S.tokens.find(o => o.id === id))
    .filter(t => t && legDi(t) && !prima.includes(t.id) && !LEG.prima.includes(t.id) && !isDown(t) && !incapacitato(t) && restanoLeg(t) > 0).map(t => t.id);
  LEG.aperta = null; cartaLeg();
}
function cartaLeg() {
  let box = $('legCarta');
  if (!box) { box = document.createElement('div'); box.id = 'legCarta'; document.body.appendChild(box); box.addEventListener('click', clicLeg); }
  const toks = LEG.carte.map(id => S.tokens.find(o => o.id === id)).filter(Boolean);
  if (!toks.length || !isGm()) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = toks.map(t => {
    const m = legDi(t), lx = mst(t).lx || {}, n = usiLeg(t), r = restanoLeg(t);
    const pall = Array.from({ length: n }, (_, i) => '<button class="legP' + (i < r ? ' on' : '') + '" data-l="usi:' + t.id + ':' + (i < r ? i : i + 1) + '" title="Usi rimasti in questo round: clic per cambiarli"></button>').join('') +
      '<button class="legP piu" data-l="max:' + t.id + '" title="Usi per round: ' + n + ' (clic: ' + (n === 3 ? '4, nella tana' : '3') + ')">' + n + '</button>';
    const az = m ? azioniLeg(m).map((a, i) => {
      const fatta = lx[a.n], rim = rimando(m, a);
      const tit = String(a.d || '').slice(0, 220) + (fatta ? ' · già fatta in questo round' : '');
      return '<button class="btn small' + (fatta ? ' fatta' : '') + '" data-l="az:' + t.id + ':' + i + '" title="' + esc(tit) + '">' + esc(a.n) +
        (a.tipo === 'ts' ? ' <span class="tsCd">CD ' + a.ts.cd + '</span>' : rim.length ? ' <span class="small muted">→ ' + esc(rim.map(x => x.n).join(' o ')) + '</span>' : '') + '</button>';
    }).join('') : '';
    return '<div class="attCarta legC"><div class="attT">' + svg('combattimento', 16, '#f0c060') + ' <b>' + esc(t.name || (m && m.n) || 'Creatura') + '</b> · azioni leggendarie <span class="legPs">' + pall + '</span></div>' +
      '<div class="small muted">Dopo il turno appena finito: una azione, poi tocca al prossimo</div><div class="legAz">' + az + '</div>' +
      '<div class="attB"><button class="btn small" data-l="no:' + t.id + '">Non ora</button></div></div>';
  }).join('');
}
function clicLeg(ev) {
  const b = ev.target.closest('[data-l]'); if (!b) return;
  const [k, id, x] = b.dataset.l.split(':'), t = S.tokens.find(o => o.id === id); if (!t) return;
  if (k === 'no') { LEG.carte = LEG.carte.filter(z => z !== id); return cartaLeg(); }
  if (k === 'usi') { const m = mst(t); m.lu = Math.max(0, usiLeg(t) - Number(x)); salvaMst(t, m); return cartaLeg(); }
  if (k === 'max') { const m = mst(t); m.lm = usiLeg(t) === 3 ? 4 : 3; salvaMst(t, m); return cartaLeg(); }
  if (k === 'az') usaLeg(t, Number(x));
}
// usa un'azione leggendaria: spende l'uso, chiude la carta di questa creatura e fa partire quello che dice
function usaLeg(t, i) {
  const m = legDi(t), a = m && azioniLeg(m)[i]; if (!a) return;
  const ms = mst(t);
  if ((ms.lx || {})[a.n]) toast(a.n + ': già fatta in questo round · la usi lo stesso');
  if (restanoLeg(t) <= 0) toast((t.name || 'La creatura') + ': usi finiti in questo round · la usi lo stesso');
  ms.lu = (Number(ms.lu) || 0) + 1; if (unaVolta(a)) ms.lx = Object.assign({}, ms.lx, { [a.n]: 1 }); salvaMst(t, ms);
  LEG.carte = LEG.carte.filter(z => z !== t.id); cartaLeg();
  const rim = rimando(m, a), att = rim.find(x => x.tipo === 'att'), ts = a.tipo === 'ts' ? a : rim.find(x => x.tipo === 'ts');
  const dopo = () => {
    if (a.tipo === 'att') return attacca(t, a, () => {});
    if (ts) return avviaTs(t, ts, () => {});
    if (att) return attacca(t, att, () => {});
    toast(a.n + ': ' + String(a.d || '').slice(0, 200));
  };
  // «si muove fino a metà della sua Velocità»: prima il movimento (il Master sceglie la casella), poi l'attacco
  if (/si muove fino a metà della sua velocità/i.test(a.d || '')) {
    const md = modoDi(t, m);
    toast(a.n + ': muovi ' + (t.name || 'la creatura') + ' (fino a ' + String(md.m / 2).replace('.', ',') + ' m), poi l\'attacco');
    avviaMuovi(t, md.m / 2, () => setTimeout(dopo, 50), { vola: md.k === 'volare', modo: a.n });
    return;
  }
  dopo();
}
on('turno', controllaLeg); on('turnoBarra', controllaLeg); on('pedine', () => { if (LEG.carte.length) cartaLeg(); });
setInterval(controllaLeg, 1000);
// prove (e2e)
hooks.legStato = () => ({ carte: LEG.carte.slice(), k: LEG.k });

// blocco 11, reazioni dei mostri sulla carta dell'attacco (attacchi.js): quelle che alzano la CA contro il colpo (Parata,
// Magia protettiva = Scudo…), se la creatura non ha già usato la reazione in questo round (mst.rr, torna al suo turno)
hooks.reazioniMostro = (t, mischia) => {
  if (!auto('reazmostri') || !t || !t.mon || incapacitato(t)) return [];
  return reazioniCa(findMon(t.mon)).filter(r => !r.solo || mischia).map(r => Object.assign({ usata: !!mst(t).rr }, r));
};
hooks.usaReazioneMostro = (t, si) => { const m = mst(t); if (si) m.rr = turnoKeyGm() || '1'; else delete m.rr; salvaMst(t, m); };
