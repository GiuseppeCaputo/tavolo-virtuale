// Combattimento: ordine di iniziativa, turni e round, in una finestra fluttuante uguale per tutti
// (contenuti diversi per Master e giocatori).
//
// Dove stanno i dati (uno per scena: cambiando scena il combattimento resta in pausa nella sua):
//   scenes/{sid}/combatGm/main   tutto, solo per il Master: valori dei mostri, combattenti nascosti
//   scenes/{sid}/combat/main     ciò che vedono i giocatori: l'ordine, l'iniziativa dei personaggi,
//                                il turno; niente mostri nascosti né valori dei mostri
// Il Master tiene la versione completa e ne ricava ogni volta quella pubblica (publish).
// I mostri del bestiario tirano da soli (d20 + bonus della scheda, nel browser del Master, in segreto);
// i personaggi che tirano l'iniziativa dalla scheda entrano da soli nell'ordine (il tiro porta l'id della pedina:
// vale l'ultimo tiro, tranne se il Master ha scritto il valore a mano); le altre le scrive il Master. I turni li fa avanzare il Master; il giocatore di turno
// può premere «Termina turno»: lascia una richiesta in scenes/{sid}/combatReq/{uid} e la pagina del Master,
// dopo aver controllato che sia davvero il suo turno, passa al successivo.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, deleteDoc, onSnapshot } from '../firebase.js';
import { $, S, tid, sp, isGm, on, emit, toast, errMsg, esc, confirmInline, initials, phone, select, hooks } from './stato.js';
import { centerOn } from './camera.js';
import { loadBest, findMon } from './bestiario.js';
import { condIconsHTML } from './condizioni.js';
import { dsHTML } from './tirimorte.js';
import { nameHidden, tokColor } from './pedine.js';

const C = { pub: null, gm: null, mode: '', unsub: [], lastPub: '', min: false, open: false, prevTurn: undefined, prevOn: false, first: true };
// per gli attacchi (attacchi.js): c'è un combattimento in corso? è il turno di questa pedina?
export const combatOn = () => !!(C.pub && C.pub.on);
// in combattimento l'iniziativa si tira una volta sola: la pedina ha già il suo valore nell'ordine?
export function iniGiaTirata(id) {
  const p = C.pub, e = p && p.on && (p.entries || []).find(x => (x.toks || []).includes(id));
  return !!(e && e.set);
}
// la scheda (anche nella pagina del personaggio, senza mappa) la chiede da qui: non può importare questo modulo
hooks.iniGiaTirata = iniGiaTirata;
// Il Master legge lo stato completo: in quello pubblico il turno di una creatura è vuoto (per non svelare i
// mostri nascosti), e senza di lui gli attacchi di opportunità contro i mostri non partirebbero mai.
export function turnoDi(id) {
  if (isGm() && C.gm) { const g = C.gm, e = g.turn && (g.entries || []).find(x => x.id === g.turn); return !!e && (e.toks || []).includes(id); }
  const p = C.pub, e = p && p.on && p.turn && (p.entries || []).find(x => x.id === p.turn);
  return !!e && (e.toks || []).includes(id);
}
const floatWin = $('cbWin'), dockBox = $('cbDock');
let win = floatWin;                       // dove si disegna: la finestra fluttuante o il riquadro nel pannello
const pubRef = () => doc(db, ...sp('combat', 'main'));
const gmRef = () => doc(db, ...sp('combatGm', 'main'));
const reqRef = uid => doc(db, ...sp('combatReq', uid));
const d20 = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % 20 + 1; };
const tok = id => S.tokens.find(t => t.id === id);
const isPlayerTok = t => !!t && !!t.owner && S.members.some(m => m.id === t.owner && m.role === 'player');
const POS_KEY = 'tv_cbpos_' + tid, MIN_KEY = 'tv_cbmin_' + tid, DOCK_KEY = 'tv_cbdock_' + tid, SIZE_KEY = 'tv_cbsize_' + tid;
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
let docked = ls(DOCK_KEY) === '1';

/* ---------- ascolto (per scena) ---------- */
on('scena', () => {
  C.unsub.forEach(u => u()); C.unsub = []; ultimoTurno = undefined;
  C.pub = null; C.gm = null; C.gmLoaded = false; C.reqs = []; C.mode = ''; C.lastPub = ''; C.prevTurn = undefined; C.prevOn = false; C.first = true;
  if (!S.scene) return render();
  C.unsub.push(onSnapshot(pubRef(), s => { C.pub = s.exists() ? s.data() : null; onPub(); }, () => {}));
  if (isGm()) C.unsub.push(onSnapshot(gmRef(), s => {
    C.gm = s.exists() ? s.data() : null;
    C.gmLoaded = true;
    turnoCambiato(C.gm && C.gm.turn, true);
    if (C.gm) { C.mode = ''; publish(); applyIniRolls(); }   // anche i tiri d'iniziativa arrivati prima dello stato
    turnTokens(); render(); checkReqs();
  }, () => {}));
  if (isGm()) C.unsub.push(onSnapshot(collection(db, ...sp('combatReq')), s => { C.reqs = s.docs.map(d => [d.id, d.data()]); checkReqs(); }, () => {}));
  render();
});
on('pedine', () => { if (isGm() && C.gm) publish(); turnTokens(); render(); });
on('membri', () => render());
on('tiri', () => { if (isGm() && C.gm && C.gmLoaded) applyIniRolls(); });

// passa il turno: si seleziona la pedina che deve agire (il Master vede la sua scheda nel pannello, il giocatore la
// plancia) e in 3D la telecamera libera del Master ci va sopra. Solo quando il turno cambia davvero, non all'apertura.
let ultimoTurno;
function turnoCambiato(turn, gm) {
  if (gm) { const prima = ultimoTurno; ultimoTurno = turn || null; if (!turn || turn === prima || prima === undefined) return; }
  const e = ((gm ? C.gm : C.pub) || {}).entries; const voce = e && e.find(x => x.id === turn);
  const t = voce && voce.toks.map(tok).find(x => x && (gm || x.owner === S.user.uid));
  if (!t) return;
  select(t.id);
  if (gm) { centerOn(t); if (hooks.focus3D) hooks.focus3D(t.id); const tab = document.querySelector('.tab[data-pane="pTok"]'); if (tab && !phone()) tab.click(); }
}
/* ---------- Master: stato completo e versione pubblica ---------- */
const alive = e => e.toks.some(id => tok(id));
// sconfitto: tutte le sue pedine hanno PF a 0 (o non ci sono più)
function dead(e) {
  const ts = e.toks.map(tok).filter(Boolean);
  return !ts.length || ts.every(t => t.maxHp > 0 && (t.hp ?? 0) <= 0);
}
function entryName(e, ids) {
  const ts = (ids || e.toks).map(tok).filter(Boolean);
  if (e.toks.length > 1) return (e.base || (ts[0] && ts[0].name) || '?') + ' ×' + ts.length;
  return ts[0] ? ts[0].name : (e.base || '?');
}
// nome per i giocatori: le creature con il nome nascosto diventano «Creatura» («Creature ×3»)
function pubName(e, ids) {
  const ts = ids.map(tok).filter(Boolean);
  if (e.pc || !ts.length || !ts.every(nameHidden)) return entryName(e, ids);
  return ts.length > 1 || e.toks.length > 1 ? 'Creature ×' + ts.length : 'Creatura';
}
// Ai giocatori non si dice di chi è il turno, se non è un personaggio: così non si capisce
// quando agisce una creatura nascosta. turn/next = id del personaggio di turno / successivo, altrimenti ''.
function projection(g) {
  const out = { on: true, round: g.round || 1, hideOthers: !!g.hideOthers, started: !!g.turn, turn: '', next: '', entries: [] };
  g.entries.forEach(e => {
    const vis = e.toks.filter(id => { const t = tok(id); return t && !t.hidden; });
    if (!vis.length) return;                               // nascosto ai giocatori: non compare
    out.entries.push({ id: e.id, toks: vis, name: pubName(e, vis), pc: !!e.pc, ini: e.ini ?? null, set: e.ini != null, dead: dead(e) });
  });
  if (g.turn) {
    const L = g.entries, i = L.findIndex(e => e.id === g.turn), cur = L[i];
    if (cur && cur.pc) out.turn = cur.id;
    for (let n = 1; n <= L.length && i >= 0; n++) {
      const e = L[(i + n) % L.length];
      if (alive(e) && !dead(e)) { if (e.pc && e.id !== g.turn) out.next = e.id; break; }
    }
  }
  return out;
}
function publish() {
  if (!isGm() || !C.gm) return;
  const p = projection(C.gm), key = JSON.stringify(p);
  if (key === C.lastPub) return;
  C.lastPub = key;
  setDoc(pubRef(), p).catch(er => toast(errMsg(er), true));
}
async function save(g) {
  C.gm = g; C.lastPub = ''; C.mode = '';
  turnTokens(); render();
  try { await setDoc(gmRef(), g); publish(); } catch (er) { toast(errMsg(er), true); }
}
const clone = () => JSON.parse(JSON.stringify(C.gm));

// posizione nell'ordine: valore più alto prima; a parità, bonus più alto; senza valore in fondo
function place(list, e) {
  const i = list.findIndex(x => x.ini == null || (e.ini != null && (x.ini < e.ini || (x.ini === e.ini && (x.bonus ?? -99) < (e.bonus ?? -99)))));
  if (e.ini == null) list.push(e); else list.splice(i < 0 ? list.length : i, 0, e);
}
// combattenti da un elenco di pedine (con i mostri uguali raggruppati, se richiesto)
async function makeEntries(ids, group) {
  try { await loadBest(); } catch (er) { /* senza bestiario: niente tiri automatici */ }
  const ts = ids.map(tok).filter(Boolean), out = [], groups = {};
  ts.forEach(t => {
    const mon = !isPlayerTok(t) && t.mon ? t.mon : '';
    const key = group && mon ? 'm:' + mon : 't:' + t.id;
    if (groups[key]) { groups[key].toks.push(t.id); return; }
    const m = mon ? findMon(mon) : null;
    const bonus = m ? (m.ini !== undefined ? m.ini : Math.floor((((m.ab || [])[1] || 10) - 10) / 2)) : null;
    const e = groups[key] = {
      id: Math.random().toString(36).slice(2, 10), toks: [t.id], pc: isPlayerTok(t), mon: !!m,
      group: key.startsWith('m:'), base: m ? m.n : t.name.replace(/\s+\d+$/, ''), bonus, ini: m ? d20() + bonus : null,
    };
    out.push(e);
  });
  return out;
}

/* ---------- iniziativa tirata dalla scheda ---------- */
const INI_WINDOW = 15 * 60 * 1000;          // un tiro fatto poco prima dell'inizio del combattimento vale ancora
const iniRolls = () => S.rolls.filter(r => r.ini && !r.hid && typeof r.total === 'number');
// bonus = la parte fissa della formula (serve solo a decidere i pareggi)
const rollBonus = r => (r.parts || []).reduce((a, p) => p.value !== undefined ? a + (p.sign < 0 ? -p.value : p.value) : a, 0);
const lastIniFor = (ids, since) => iniRolls().filter(r => ids.includes(r.ini) && r.ts >= since).sort((a, b) => b.ts - a.ts)[0];
const useRoll = (e, r) => { e.ini = r.total; e.bonus = rollBonus(r); e.roll = r.id; e.rollTs = r.ts; };
// durante il combattimento: i tiri nuovi aggiornano (o aggiungono) i personaggi
let iniBusy = false;
async function applyIniRolls() {
  if (iniBusy) return;
  const g = clone(), since = g.startedAt || 0, names = [];
  let changed = false;
  for (const r of iniRolls().filter(x => x.ts >= since).sort((a, b) => a.ts - b.ts)) {
    const i = g.entries.findIndex(e => e.toks.includes(r.ini));
    if (i >= 0) {
      const e = g.entries[i];
      // già nell'ordine con la sua iniziativa: in combattimento non si rilancia (vale il primo tiro)
      if (!e.pc || e.manual || e.ini != null || e.roll === r.id || (e.rollTs || 0) >= r.ts) continue;
      g.entries.splice(i, 1); useRoll(e, r); place(g.entries, e);
      changed = true; names.push((tok(r.ini) || {}).name + ' ' + r.total);
    } else {
      const t = tok(r.ini);                            // non partecipa ancora: entra, se è un personaggio di questa scena
      if (!t || !isPlayerTok(t) || ((g.fuori || {})[t.id] || 0) >= r.ts) continue;   // tolto dal Master dopo quel tiro
      iniBusy = true;
      const [e] = await makeEntries([t.id], false);
      iniBusy = false;
      if (!e || g.entries.some(x => x.toks.includes(t.id))) continue;
      useRoll(e, r); place(g.entries, e);
      changed = true; names.push(t.name + ' ' + r.total + ' (entra)');
    }
  }
  if (!changed) return;
  toast('Iniziativa: ' + names.join(', '));
  save(g);
}

/* ---------- Master: comandi ---------- */
async function begin(ids, group, hideOthers) {
  if (!ids.length) return toast('Scegli almeno un partecipante', true);
  const list = [], now = Date.now();
  let fromSheet = 0;
  (await makeEntries(ids, group)).forEach(e => {
    const r = e.pc && lastIniFor(e.toks, now - INI_WINDOW);   // iniziativa già tirata dalla scheda
    if (r) { useRoll(e, r); fromSheet++; }
    place(list, e);
  });
  await save({ round: 1, turn: null, group: !!group, hideOthers: !!hideOthers, entries: list, startedAt: now });
  const missing = list.filter(e => e.ini == null).length;
  toast('Combattimento iniziato: i mostri hanno tirato' + (fromSheet ? ', ' + fromSheet + ' iniziative prese dalle schede' : '') +
    (missing ? '. Mancano ' + missing + ' iniziative: i giocatori possono tirarle dalla scheda, o scrivile tu' : ''));
}
// group: raggruppare le creature uguali tra quelle aggiunte (si sceglie ogni volta; di partenza come all'avvio)
async function addMore(ids, group) {
  if (!ids.length) return;
  const g = clone();
  (await makeEntries(ids, group)).forEach(e => place(g.entries, e));
  save(g);
}
function setIni(id, v) {
  const g = clone(), i = g.entries.findIndex(e => e.id === id);
  if (i < 0) return;
  const e = g.entries.splice(i, 1)[0];
  e.ini = v === '' || v == null || isNaN(v) ? null : Math.max(-20, Math.min(60, Math.round(Number(v))));
  e.manual = e.ini != null;            // scritto dal Master: i tiri successivi dalla scheda non lo cambiano più
  place(g.entries, e);
  save(g);
}
// turni: si saltano gli sconfitti; tornando in cima il round sale, tornando indietro oltre il primo scende
function step(dir) {
  const g = clone(), L = g.entries, ok = e => alive(e) && !dead(e);
  if (!L.some(ok)) return toast('Nessun combattente attivo', true);
  if (!g.turn) { g.turn = L.find(ok).id; g.round = 1; return save(g); }
  let i = L.findIndex(e => e.id === g.turn);
  for (let n = 0; n < L.length; n++) {
    i += dir;
    if (i >= L.length) { i = 0; g.round++; }
    if (i < 0) { if (g.round <= 1) return toast('Sei già al primo turno'); i = L.length - 1; g.round--; }
    if (ok(L[i])) break;
  }
  g.turn = L[i].id;
  save(g);
}
// richiesta «Termina turno» di un giocatore: vale solo se è davvero il turno della sua pedina, in questo round
function checkReqs() {
  if (!C.gmLoaded || !C.reqs || !C.reqs.length) return;      // si aspetta lo stato del combattimento
  const list = C.reqs; C.reqs = [];
  list.forEach(([uid, r]) => endRequest(uid, r));
}
function endRequest(uid, r) {
  deleteDoc(reqRef(uid)).catch(() => {});
  const g = C.gm;
  if (!g || !g.turn || r.entry !== g.turn || r.round !== g.round) return;
  const e = g.entries.find(x => x.id === g.turn);
  if (!e || !e.pc || !e.toks.some(id => { const t = tok(id); return t && t.owner === uid; })) return;
  const m = S.members.find(x => x.id === uid);
  toast((m ? m.name : 'Il giocatore') + ' ha terminato il turno');
  step(1);
}
function jump(id) { const g = clone(); g.turn = id; save(g); }
function removeEntry(id) {
  const g = clone(), i = g.entries.findIndex(e => e.id === id);
  if (i < 0) return;
  if (g.turn === id) { const nx = g.entries.slice(i + 1).concat(g.entries.slice(0, i)).find(e => alive(e) && !dead(e)); g.turn = nx ? nx.id : null; }
  // tolto a mano: il suo vecchio tiro d'iniziativa non lo rimette dentro (solo un tiro nuovo)
  g.fuori = Object.assign({}, g.fuori); g.entries[i].toks.forEach(t => { g.fuori[t] = Date.now(); });
  g.entries.splice(i, 1);
  save(g);
}
async function endCombat() {
  try { await Promise.all([deleteDoc(gmRef()), deleteDoc(pubRef())]); C.gm = null; C.lastPub = ''; C.mode = ''; turnTokens(); render(); toast('Combattimento finito'); }
  catch (er) { toast(errMsg(er), true); }
}

/* ---------- giocatori: avvisi e partecipazione ---------- */
// la mia voce nell'ordine di iniziativa: con più personaggi sullo stesso account, quella di turno (se è una delle mie)
const mieVoci = p => p ? (p.entries || []).filter(e => e.toks.some(id => { const t = tok(id); return t && t.owner === S.user.uid; })) : [];
const myEntry = p => { const v = mieVoci(p); return v.find(e => p.turn === e.id) || v[0]; };
function nextAfter(list, id) {
  const i = list.findIndex(e => e.id === id);
  for (let n = 1; n <= list.length; n++) { const e = list[(i + n) % list.length]; if (!e.dead) return e; }
  return null;
}
function onPub() {
  const p = C.pub, nowOn = !!(p && p.on);
  if (!isGm()) {
    const mine = myEntry(p);
    if (nowOn && !C.prevOn) {                                // il combattimento è iniziato (o c'era già entrando)
      C.open = true;
      C.min = !mine;                                         // chi non partecipa la trova ridotta
      if (mine && !C.first) toast('⚔ Inizia il combattimento!');
    }
    if (!nowOn) C.open = false;
    // entra o esce dal combattimento mentre è in corso: la finestra si apre o si riduce
    if (nowOn && C.prevOn && !C.first) {
      if (mine && !C.wasMine) { C.min = false; toast('⚔ Entri nel combattimento!'); }
      if (!mine && C.wasMine) C.min = true;
    }
    C.wasMine = !!mine;
    if (!myTurn(p, mine)) C.ended = '';                      // il turno è passato (o il Master è tornato indietro dopo)
    if (nowOn && !C.first && mine) {
      // «Tocca a te» lo dice già la scritta grande «È il tuo turno!» (animazioni.js): niente avviso doppio
      if (p.next === mine.id && C.prevNext !== mine.id && p.turn !== mine.id) toast('Sei il prossimo');
    }
    if (nowOn && mine && C.min && p.turn === mine.id && p.turn !== C.prevTurn) C.min = false;
    if (!isGm() && nowOn && mine && !C.first && p.turn === mine.id && C.prevTurn !== mine.id) turnoCambiato(mine.id, false);
  }
  C.prevOn = nowOn; C.prevTurn = nowOn ? p.turn : undefined; C.prevNext = nowOn ? p.next : undefined; C.first = false;
  turnTokens(); render();
}
// pedine di turno (anello in 2D e 3D); S.combatToks = tutte quelle nell'ordine (in 3D stanno in guardia)
function turnTokens() {
  // fine del combattimento: chi sta mirando, muovendo o decidendo qualcosa del combattimento smette (fineCombattimento)
  const ora = combatOn();
  if (C.eraOn && !ora) emit('fineCombattimento');
  C.eraOn = ora;
  const src = isGm() ? C.gm : (C.pub && C.pub.on ? C.pub : null);
  S.combatToks = new Set(src && src.entries ? src.entries.flatMap(e => e.toks || []) : []);
  let ids = [];
  if (isGm() && C.gm && C.gm.turn) { const e = C.gm.entries.find(x => x.id === C.gm.turn); if (e) ids = e.toks; }
  else if (!isGm() && C.pub && C.pub.on && C.pub.turn) { const e = C.pub.entries.find(x => x.id === C.pub.turn); if (e) ids = e.toks; }
  const key = ids.join(',');
  if (key === (S.turnToks ? [...S.turnToks].join(',') : '')) return;
  S.turnToks = new Set(ids);
  emit('turno');
}

/* ---------- finestra ---------- */
function avatar(id, color) {
  const t = tok(id);
  if (t && t.img) return '<span class="cbAv" style="background:center/cover url(&quot;' + esc(t.img) + '&quot;)"></span>';
  return '<span class="cbAv" style="background:' + esc(t ? tokColor(t) : (color || '#555')) + '">' + esc(t && t.name ? initials(t.name) : '?') + '</span>';
}
const condsOf = ids => { const t = tok(ids[0]); return t ? condIconsHTML(t, 4) + dsHTML(t) : ''; };

// Giocatori: al posto della finestra, la fila dei ritratti in alto (ordine dei turni, come in Baldur's Gate 3).
// Il turno si passa con «Fine turno» nella barra in basso (plancia.js); il Master tiene la sua finestra.
function renderStrip(p, mine, show) {
  let el = $('cbStrip');
  if (!el) { el = document.createElement('div'); el.id = 'cbStrip'; document.body.appendChild(el); }
  if (!show) { el.hidden = true; el.innerHTML = ''; document.body.classList.remove('stripOn'); return; }
  el.hidden = false; document.body.classList.add('stripOn');
  const ritratto = e => {
    const t = tok(e.toks[0]), cur = p.started && p.turn === e.id, me = mine && e.id === mine.id;
    const hp = t && typeof t.hp === 'number' && t.maxHp > 0 && e.pc ? '<i><b style="width:' + Math.max(0, Math.min(100, t.hp / t.maxHp * 100)) + '%"></b></i>' : '<i></i>';
    const face = t && t.img ? '<span class="sf" style="background-image:url(&quot;' + esc(t.img) + '&quot;)"></span>' : '<span class="sf" style="background:' + esc(t ? tokColor(t) : '#555') + '">' + esc(e.name ? initials(e.name) : '?') + '</span>';
    return '<button class="sp' + (cur ? ' on' : '') + (me ? ' me' : '') + (e.pc ? '' : ' en') + (e.dead ? ' dead' : '') + '" data-id="' + e.id + '" title="' + esc(e.name + (e.ini != null ? ' · iniziativa ' + e.ini : '')) + '">' +
      face + '<small>' + esc(e.name) + '</small>' + hp + (e.dead ? '<span class="sk">' + ic('morto') + '</span>' : '') + '</button>';
  };
  const testa = !p.started ? 'Iniziativa…' : 'Round ' + p.round;
  const aspetta = !p.started ? p.entries.filter(e => !e.set).map(e => e.name) : [];
  el.innerHTML = '<span class="sr">' + testa + '</span>' + p.entries.map(ritratto).join('') +
    (p.started && !p.turn ? '<span class="sr small">turno del Master</span>' : '') +
    (aspetta.length ? '<span class="sr small">in attesa: ' + esc(aspetta.join(', ')) + (mine && !mine.set ? ' · tira l\'iniziativa dalla barra' : '') + '</span>' : '');
  el.querySelectorAll('.sp').forEach(b => b.onclick = () => {
    const e = p.entries.find(x => x.id === b.dataset.id), t = e && e.toks.map(tok).find(Boolean); if (!t) return;
    centerOn(t); if (t.owner === S.user.uid) select(t.id);
  });
}
// per la barra in basso: chiave del turno (per azzerare azioni e movimento), è il mio turno?, passa il turno
export const turnoKey = () => { const p = C.pub; return p && p.on ? p.round + '|' + (p.turn || '') : ''; };
export const mioTurno = id => !!(C.pub && C.pub.started) && turnoDi(id);
hooks.fineTurno = () => endTurn();
hooks.passaTurno = () => step(1);                            // il Master passa al prossimo (barra del Master)
// le pedine di chi ha il turno adesso (una creatura o un gruppo)
// (per il Master dal combattimento suo, quello completo; per i giocatori da quello pubblicato)
export const turnoToks = () => {
  const p = isGm() ? C.gm : C.pub, e = p && (isGm() || p.on) && p.turn && (p.entries || []).find(x => x.id === p.turn);
  return e ? (e.toks || []) : [];
};
// per il Master (azioni leggendarie, barramaster.js): la chiave del turno dal combattimento completo (in quello pubblico
// il turno di una creatura è vuoto) e tutte le pedine in combattimento
export const turnoKeyGm = () => { const g = C.gm; return g && g.started && g.turn ? (g.round || 1) + '|' + g.turn : ''; };
export const inCombattimento = () => { const g = C.gm; return g ? (g.entries || []).flatMap(e => e.toks || []) : []; };
hooks.turnoFinito = () => !!(C.pub && C.ended === endKey(C.pub));
function render() {
  const gm = isGm(), g = C.gm, p = C.pub;
  const active = gm ? (!!g || !!C.mode) : !!(p && p.on);
  const mine = !gm && myEntry(p);
  const hiddenForMe = !gm && p && p.hideOthers && !mine;
  // giocatore con la barra in basso (plancia.js; schermo grande e scheda compilata): solo la fila dei ritratti.
  // Senza barra (telefono, pedina senza scheda) resta la finestra di prima, che ha «Termina turno».
  const conBarra = !gm && document.body.classList.contains('hudOn');
  renderStrip(p, mine, conBarra && active && !hiddenForMe);
  if (conBarra) {
    floatWin.hidden = true; dockBox.hidden = true; floatWin.innerHTML = dockBox.innerHTML = '';
    emit('turnoBarra');
    return;
  }
  if (!gm) emit('turnoBarra');
  if (!active || hiddenForMe || (!gm && !C.open)) { floatWin.hidden = true; dockBox.hidden = true; floatWin.innerHTML = dockBox.innerHTML = ''; $('cbBtn').classList.toggle('live', false); return; }
  $('cbBtn').classList.toggle('live', gm && !!g);
  win = docked ? dockBox : floatWin;
  const other = docked ? floatWin : dockBox, fresh = win.hidden;
  other.hidden = true; other.innerHTML = '';                 // niente doppioni di pulsanti nascosti
  win.hidden = false;
  if (!docked) applySize(fresh);
  win.classList.toggle('min', C.min);
  if (C.min) { if (!docked) placeWin(); return renderPill(gm, g, p, mine); }
  let h = '<div class="cbHead" id="cbHead"><span>' + ic('combattimento') + ' Combattimento' + (!gm && !mine ? ' <span class="muted small">· non partecipi</span>' : '') + '</span>' +
    '<button class="cbIcon" id="cbDockBtn" title="' + (docked ? 'Sgancia: torna finestra fluttuante' : 'Aggancia al pannello di destra') + '">' + (docked ? '⇱' : '⇥') + '</button>' +
    '<button class="cbIcon" id="cbMin" title="Riduci">–</button></div>';
  if (gm && C.mode) h += setupHTML();
  else if (gm) h += gmHTML(g);
  else h += playerHTML(p, mine);
  win.innerHTML = h;
  if (!docked) placeWin();
  wire(gm);
}
function turnLine(list, turn, round, started, mine, gm, next) {
  if (!started) return gm ? 'Scrivi le iniziative mancanti, poi premi <b>Inizia ▶</b>' : 'Iniziativa in corso…';
  if (!gm) return 'Round ' + round + (mine && turn === mine.id ? ' · <b>tocca a te!</b>' : mine && next === mine.id ? ' · poi tocca a te' : '');
  if (turn === '?') return 'Round ' + round + ' · turno del Master';
  const cur = list.find(e => e.id === turn), nx = cur && nextAfter(list, turn);
  if (!cur) return 'Round ' + round;
  if (mine && cur.id === mine.id) return 'Round ' + round + ' · <b>tocca a te!</b>';
  return 'Round ' + round + ' · turno di <b>' + esc(cur.name) + '</b>' + (nx ? (mine && nx.id === mine.id ? ' · poi tocca a te' : ' · poi ' + esc(nx.name)) : '');
}
function renderPill(gm, g, p, mine) {
  // in preparazione (Master, combattimento non ancora iniziato) non c'è ancora nessun elenco: g è vuoto
  const list = gm ? (g ? g.entries.map(e => ({ id: e.id, name: entryName(e), dead: dead(e) })) : []) : p.entries;
  const started = gm ? !!(g && g.turn) : p.started, turn = gm ? g && g.turn : p.turn, round = gm ? g && g.round : p.round;
  const txt = gm && (C.mode || !g) ? (C.mode === 'add' ? 'Aggiunta di partecipanti' : 'Preparazione') : turnLine(list, turn, round, started, mine, gm, gm ? '' : p.next).replace(/<[^>]+>/g, '');
  const me = mine && turn === mine.id;
  win.innerHTML = '<div class="cbPill' + (me ? ' me' : '') + '" id="cbHead"><span>' + ic('combattimento') + ' ' + esc(txt) + (!gm && !mine ? ' · non partecipi' : '') + '</span>' +
    (!gm && myTurn(p, mine) ? endBtn(p) : '') + '<button class="cbIcon" id="cbMax" title="Apri">▴</button></div>';
  win.querySelector('#cbMax').onclick = () => { C.min = false; saveMin(); render(); };
  const eb = win.querySelector('.cbEndTurn'); if (eb) eb.onclick = endTurn;
  if (!docked) dragWin(win.querySelector('#cbHead'));
}
function gmHTML(g) {
  const list = g.entries.map(e => ({ id: e.id, name: entryName(e), dead: dead(e) }));
  const waiting = g.entries.filter(e => e.ini == null).map(e => entryName(e));
  let h = '<div class="cbTurn">' + turnLine(list, g.turn, g.round, !!g.turn, null, true) + '</div><div class="cbList">';
  g.entries.forEach((e, i) => {
    const hidden = e.toks.every(id => { const t = tok(id); return !t || t.hidden; }), dd = dead(e);
    h += '<div class="cbRow gm' + (g.turn === e.id ? ' cur' : '') + (dd ? ' dead' : '') + (hidden ? ' hid' : '') + '" data-id="' + e.id + '" data-i="' + i + '">' +
      avatar(e.toks[0]) +
      '<span class="cbName" title="Centra sulla mappa"><span class="nmT">' + (dd ? ic('morto') + ' ' : '') + (hidden ? ic('nascosto') + ' ' : '') + esc(entryName(e)) + (e.bonus != null ? ' <span class="muted small">(' + (e.bonus >= 0 ? '+' : '') + e.bonus + ')</span>' : '') +
      '</span><span class="cbConds">' + condsOf(e.toks) + '</span></span>' +
      '<input class="cbIni' + (e.roll && !e.manual ? ' fromSheet' : '') + '" type="number" value="' + (e.ini ?? '') + '" placeholder="…" title="' + (e.roll && !e.manual ? 'Iniziativa tirata dalla scheda (scrivendo un valore lo fissi tu)' : 'Iniziativa') + '">' +
      '<span class="cbAct">' +
      '<button class="cbIcon" data-act="jump" title="Vai a questo turno">▶</button><button class="cbIcon" data-act="del" title="Togli dal combattimento">✕</button></span></div>';
  });
  h += '</div>' + (waiting.length ? '<div class="cbWait">In attesa di iniziativa: ' + esc(waiting.join(', ')) + '</div>' : '') +
    '<div class="cbFoot"><button class="btn" id="cbPrev" title="Turno precedente">◀ Indietro</button><button class="btn pri" id="cbNext">' + (g.turn ? 'Avanti ▶' : 'Inizia ▶') + '</button>' +
    '<button class="btn" id="cbAdd">＋ Aggiungi</button><button class="btn danger" id="cbEnd">Fine</button></div>' +
    '<label class="cbOpt"><input type="checkbox" id="cbHideOthers"' + (g.hideOthers ? ' checked' : '') + '> Nascondi il combattimento a chi non partecipa</label>';
  return h;
}
function playerHTML(p, mine) {
  const waiting = p.entries.filter(e => !e.set).map(e => e.name);
  let h = '<div class="cbTurn' + (mine && p.turn === mine.id ? ' me' : '') + '">' + turnLine(p.entries, p.turn, p.round, p.started, mine, false, p.next) + '</div><div class="cbList">';
  p.entries.forEach(e => {
    const me = mine && e.id === mine.id;
    h += '<div class="cbRow' + (p.turn === e.id ? ' cur' : '') + (e.dead ? ' dead' : '') + (me ? ' mine' : '') + '" data-id="' + e.id + '">' + avatar(e.toks[0]) +
      '<span class="cbName"><span class="nmT">' + (e.dead ? ic('morto') + ' ' : '') + esc(e.name) + (me ? ' (tu)' : '') + '</span><span class="cbConds">' + condsOf(e.toks) + '</span></span>' +
      '<span class="cbIniV">' + (e.ini ?? '…') + '</span></div>';
  });
  h += '</div>' + (waiting.length ? '<div class="cbWait">In attesa di iniziativa: ' + esc(waiting.join(', ')) + '</div>' : '');
  // la mia iniziativa non c'è ancora: il pulsante per tirarla (con i bonus della scheda, plancia.js)
  if (mine && !mine.set && !iniGiaTirata(mine.toks[0])) h += '<div class="cbFoot"><button class="btn pri cbIniBtn" data-tok="' + esc(mine.toks[0] || '') + '">' + ic('combattimento') + ' Tira l\'iniziativa</button></div>';
  if (myTurn(p, mine)) h += '<div class="cbFoot">' + endBtn(p) + '</div>';
  return h;
}
// «Termina turno»: solo per il giocatore di turno; dopo il clic resta in attesa finché il turno non passa
const myTurn = (p, mine) => !!(p && p.started && mine && p.turn === mine.id);
const endKey = p => p.round + '|' + p.turn;
const endBtn = p => C.ended === endKey(p) ? '<button class="btn pri cbEndTurn" disabled>Turno terminato…</button>' : '<button class="btn pri cbEndTurn">' + ic('ok') + ' Termina turno</button>';
async function endTurn() {
  const p = C.pub, mine = myEntry(p);
  if (!myTurn(p, mine) || C.ended === endKey(p)) return;
  C.ended = endKey(p); render();
  try { await setDoc(reqRef(S.user.uid), { entry: mine.id, round: p.round, ts: Date.now() }); }
  catch (er) { C.ended = ''; render(); toast(errMsg(er), true); }
}
// preparazione (avvio) e aggiunta di partecipanti
function setupHTML() {
  const inCombat = new Set(C.gm ? C.gm.entries.flatMap(e => e.toks) : []);
  const list = S.tokens.filter(t => !inCombat.has(t.id)).sort((a, b) => (isPlayerTok(b) - isPlayerTok(a)) || a.name.localeCompare(b.name));
  const adding = C.mode === 'add';
  let h = '<div class="cbTurn">' + (adding ? 'Chi si aggiunge al combattimento?' : 'Chi partecipa al combattimento?') + '</div><div class="cbList">';
  if (!list.length) h += '<div class="cbWait">Nessuna pedina ' + (adding ? 'da aggiungere' : 'in questa scena') + '.</div>';
  list.forEach(t => {
    const pre = adding ? S.selected === t.id : (!t.hidden || S.selected === t.id);
    h += '<label class="cbRow cbPick">' + '<input type="checkbox" value="' + t.id + '"' + (pre ? ' checked' : '') + '>' + avatar(t.id) +
      '<span class="cbName">' + (t.hidden ? ic('nascosto') + ' ' : '') + esc(t.name) + (isPlayerTok(t) ? ' <span class="muted small">· PG</span>' : t.mon ? ' <span class="muted small">· bestiario</span>' : '') + '</span></label>';
  });
  h += '</div>';
  h += '<label class="cbOpt"><input type="checkbox" id="cbGroup"' + (adding && C.gm.group ? ' checked' : '') + '> Raggruppa le creature uguali (un solo tiro)</label>';
  if (!adding) h += '<label class="cbOpt"><input type="checkbox" id="cbHideNew"> Nascondi il combattimento a chi non partecipa</label>';
  h += '<div class="cbFoot"><button class="btn" id="cbCancel">Annulla</button><button class="btn pri" id="cbGo">' + (adding ? 'Aggiungi' : ic('combattimento') + ' Inizia il combattimento') + '</button></div>';
  return h;
}
function wire(gm) {
  const q = s => win.querySelector(s);
  q('#cbMin').onclick = () => { C.min = true; saveMin(); render(); };
  q('#cbDockBtn').onclick = () => { docked = !docked; ls(DOCK_KEY, docked ? '1' : ''); C.min = false; render(); };
  if (!docked) dragWin(q('#cbHead'));
  win.querySelectorAll('.cbRow[data-id] .cbName').forEach(n => n.onclick = () => {
    const id = n.closest('.cbRow').dataset.id, e = (gm ? C.gm.entries : C.pub.entries).find(x => x.id === id);
    const t = e && e.toks.map(tok).find(Boolean); if (!t) return;
    centerOn(t); if (hooks.focus3D) hooks.focus3D(t.id);
    if (gm || t.owner === S.user.uid) select(t.id);        // il Master (o il giocatore con la sua) la seleziona: scheda o plancia
  });
  if (!gm) {
    const eb = q('.cbEndTurn'); if (eb) eb.onclick = endTurn;
    const ib = q('.cbIniBtn'); if (ib) ib.onclick = () => { const id = ib.dataset.tok; if (id) select(id); ib.disabled = true; setTimeout(() => hooks.tiraIniziativa && hooks.tiraIniziativa(id), 80); };
    return;
  }
  if (C.mode) {
    const picked = () => [...win.querySelectorAll('.cbPick input:checked')].map(i => i.value);
    q('#cbCancel').onclick = () => { C.mode = ''; render(); };
    q('#cbGo').onclick = () => C.mode === 'add' ? addMore(picked(), q('#cbGroup').checked) : begin(picked(), q('#cbGroup').checked, q('#cbHideNew').checked);
    return;
  }
  win.querySelectorAll('.cbIni').forEach(inp => {
    inp.onchange = () => setIni(inp.closest('.cbRow').dataset.id, inp.value === '' ? null : Number(inp.value));
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
  });
  win.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const id = b.closest('.cbRow').dataset.id;
    if (b.dataset.act === 'jump') jump(id);
    if (b.dataset.act === 'del') { if (confirmInline(b, '✕?')) removeEntry(id); }
  });
  q('#cbPrev').onclick = () => step(-1);
  q('#cbNext').onclick = () => step(1);
  q('#cbAdd').onclick = () => { C.mode = 'add'; render(); };
  q('#cbEnd').onclick = e => { if (confirmInline(e.currentTarget, 'Finire?')) endCombat(); };
  q('#cbHideOthers').onchange = e => { const g = clone(); g.hideOthers = e.target.checked; save(g); };
}

/* ---------- posizione, riduzione e trascinamento della finestra ---------- */
function loadPos() { try { return JSON.parse(localStorage.getItem(POS_KEY)); } catch (e) { return null; } }
function saveMin() { try { localStorage.setItem(MIN_KEY, C.min ? '1' : ''); } catch (e) { /* niente */ } }
// la finestra resta sempre dentro la pagina, anche quando la si rimpicciolisce
// telefono: la finestra parte in fondo alla mappa, larga quanto lo schermo (la mette il CSS); se la sposti col dito
// resta lì (posizione salvata a parte, così quella del PC non cambia)
const TEL_KEY = () => POS_KEY + '_tel';
function placeWin() {
  if (phone()) {
    let p = null; try { p = JSON.parse(ls(TEL_KEY())); } catch (e) { p = null; }
    floatWin.classList.toggle('moved', !!p);
    if (!p) { floatWin.style.left = floatWin.style.top = ''; return; }
    const h = floatWin.offsetHeight || 40;
    floatWin.style.left = Math.max(0, Math.min(p.x, window.innerWidth - 80)) + 'px';
    floatWin.style.top = Math.max(0, Math.min(p.y, window.innerHeight - Math.min(h, 60))) + 'px';
    return;
  }
  floatWin.classList.remove('moved');
  const p = loadPos(), vw = window.innerWidth, vh = window.innerHeight, w = floatWin.offsetWidth || 370, h = floatWin.offsetHeight || 60;
  const x = p ? p.x : vw - 380 - 360, y = p ? p.y : 64;
  floatWin.style.left = Math.max(4, Math.min(x, vw - Math.min(w, vw) - 4)) + 'px';
  floatWin.style.top = Math.max(4, Math.min(y, vh - Math.min(h, 80) - 4)) + 'px';
}
window.addEventListener('resize', () => { if (!floatWin.hidden) placeWin(); });
// dimensioni scelte trascinando l'angolo in basso a destra (ognuno le sue, su questo dispositivo)
// quando la finestra compare si adatta all'elenco (larga e alta quanto serve): le misure scelte prima si dimenticano
function applySize(fresh) {
  if (fresh) { ls(SIZE_KEY, ''); delete floatWin.dataset.user; }
  if (C.min || phone()) { floatWin.style.width = ''; floatWin.style.height = ''; return; }
  let sz = null; try { sz = JSON.parse(ls(SIZE_KEY)); } catch (e) { sz = null; }
  floatWin.style.width = sz && sz.w ? Math.min(sz.w, window.innerWidth - 8) + 'px' : '';
  floatWin.style.height = sz && sz.h ? Math.min(sz.h, window.innerHeight - 8) + 'px' : '';
}
let sizeT = 0;
new ResizeObserver(() => {
  if (floatWin.hidden || C.min || phone() || !floatWin.style.width && !floatWin.dataset.user) return;
  clearTimeout(sizeT);
  sizeT = setTimeout(() => ls(SIZE_KEY, JSON.stringify({ w: floatWin.offsetWidth, h: floatWin.offsetHeight })), 300);
}).observe(floatWin);
// il ridimensionamento parte dall'angolo: da lì in poi le misure sono quelle dell'utente
floatWin.addEventListener('pointerdown', e => {
  const r = floatWin.getBoundingClientRect();
  if (e.clientX > r.right - 18 && e.clientY > r.bottom - 18) floatWin.dataset.user = '1';
});
function dragWin(handle) {
  if (!handle) return;
  handle.onpointerdown = e => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const r = floatWin.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top, tel = phone();
    if (tel) { floatWin.style.left = r.left + 'px'; floatWin.style.top = r.top + 'px'; floatWin.classList.add('moved'); }
    const mv = ev => {
      floatWin.style.left = Math.max(0, Math.min(ev.clientX - ox, window.innerWidth - 60)) + 'px';
      floatWin.style.top = Math.max(0, Math.min(ev.clientY - oy, window.innerHeight - 40)) + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      ls(tel ? TEL_KEY() : POS_KEY, JSON.stringify({ x: parseFloat(floatWin.style.left), y: parseFloat(floatWin.style.top) }));
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
}

// pulsante ⚔ della barra in alto (Master): prepara il combattimento o riapre la finestra
$('cbBtn').onclick = () => {
  if (!isGm()) return;
  if (!C.gm) C.mode = C.mode ? '' : 'start';
  C.min = false; saveMin(); render();
};
on('hudCambiata', () => render());
