// Chat: la chat del tavolo (tutti i membri) e le chat segrete del Master con uno o più giocatori.
//   tables/{id}/chat/{msg}                 chat del tavolo
//   tables/{id}/threads/{th}               chat segreta: members = i giocatori (il Master c'è sempre)
//   tables/{id}/threads/{th}/msgs/{msg}    i suoi messaggi
// L'id della chat segreta è l'elenco dei giocatori in ordine, unito da «_»: aprire di nuovo la chat con le
// stesse persone ritrova la stessa conversazione. Il Master apre chat con chi vuole; il giocatore solo con il
// Master (members = [sé stesso]); le regole impediscono le chat tra giocatori.
// «/r 1d20+5 furtività» tira i dadi: nella chat del tavolo un tiro normale, in una chat segreta un tiro segreto.
// Non letti: si contano in questo browser (localStorage); numero sulla scheda «Chat» e riquadro in fondo alla mappa.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, deleteDoc, onSnapshot, query, orderBy, limit, where, writeBatch, getDocs } from '../firebase.js';
import { $, S, tid, isGm, on, esc, toast, errMsg, memberName, userColor, confirmInline, hooks } from './stato.js';
import { roll } from './dadi.js';

const MAX = 500, KEEP = 100;
const C = { conv: 'all', msgs: { all: [] }, threads: [], subs: {}, started: Date.now(), shown: new Set(), newOpen: false };
const T = (...p) => ['tables', tid, ...p];
const seenKey = c => 'tv_chatseen_' + tid + '_' + S.user.uid + '_' + c;   // per utente: anche sullo stesso browser
const seen = c => { try { return Number(localStorage.getItem(seenKey(c))) || 0; } catch (e) { return 0; } };
const markSeen = c => { const m = C.msgs[c] || [], last = m.length ? m[m.length - 1].ts : 0; try { localStorage.setItem(seenKey(c), String(Math.max(last, seen(c)))); } catch (e) { /* niente */ } };
const players = () => S.members.filter(m => m.role === 'player');
const paneOn = () => $('pChat').classList.contains('on');
const unread = c => (C.msgs[c] || []).filter(m => m.by !== S.user.uid && m.ts > seen(c)).length;

// nome della chat segreta: per il Master i giocatori, per il giocatore «Master» (più gli altri giocatori del gruppo)
function threadName(th) {
  const others = th.members.filter(u => u !== S.user.uid).map(memberName);
  return isGm() ? others.join(', ') : ['Master'].concat(others).join(', ');
}
const threadId = uids => uids.slice().sort().join('_');

/* ---------- ascolto ---------- */
export function startChat() {
  onSnapshot(query(collection(db, ...T('chat')), orderBy('ts', 'desc'), limit(KEEP)), s => {
    C.msgs.all = s.docs.map(d => Object.assign({ id: d.id }, d.data())).reverse();
    arrived('all');
  }, e => console.warn('chat', e));
  const q = isGm() ? collection(db, ...T('threads')) : query(collection(db, ...T('threads')), where('members', 'array-contains', S.user.uid));
  onSnapshot(q, s => {
    C.threads = s.docs.map(d => Object.assign({ id: d.id }, d.data()));
    const ids = new Set(C.threads.map(t => t.id));
    // una sottoscrizione ai messaggi per ogni chat segreta; quelle chiuse dal Master spariscono
    C.threads.forEach(t => {
      if (C.subs[t.id]) return;
      C.subs[t.id] = onSnapshot(query(collection(db, ...T('threads', t.id, 'msgs')), orderBy('ts', 'desc'), limit(KEEP)), s2 => {
        C.msgs[t.id] = s2.docs.map(d => Object.assign({ id: d.id }, d.data())).reverse();
        arrived(t.id);
      }, e => console.warn('chat segreta', e));
    });
    Object.keys(C.subs).forEach(id => { if (!ids.has(id)) { C.subs[id](); delete C.subs[id]; delete C.msgs[id]; } });
    if (C.conv !== 'all' && !ids.has(C.conv)) C.conv = 'all';
    render();
  }, e => console.warn('chat segrete', e));
}

// messaggi nuovi: se la chat è sotto gli occhi si segnano come letti, altrimenti riquadro e numero
function arrived(c) {
  const fresh = (C.msgs[c] || []).filter(m => m.ts > C.started && m.by !== S.user.uid && !C.shown.has(m.id));
  fresh.forEach(m => C.shown.add(m.id));
  const looking = paneOn() && C.conv === c && document.visibilityState === 'visible';
  if (looking) markSeen(c);
  else fresh.slice(-3).forEach(m => chatPopup(m, c));
  render();
}

/* ---------- disegno ---------- */
const linkify = t => esc(t).replace(/https?:\/\/[^\s<]+/g, u => '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>');
const hhmm = ts => new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
function render() {
  // linguette: Tutti + le chat segrete (+ apri una chat segreta)
  const tabs = [['all', 'Tutti', 'chat']].concat(C.threads.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).map(t => [t.id, threadName(t), 'lucchetto']));
  const mineToGm = !isGm() && C.threads.some(t => t.id === S.user.uid);
  $('chatTabs').innerHTML = tabs.map(([id, n, icn]) => {
    const u = id === C.conv ? 0 : unread(id);
    return '<button class="chatTab' + (id === C.conv ? ' on' : '') + '" data-c="' + esc(id) + '">' + ic(icn) + ' ' + esc(n) + (u ? ' <b class="cbadge">' + u + '</b>' : '') + '</button>';
  }).join('') +
    (isGm() ? '<button class="chatTab add" id="chatAdd" title="Apri una chat segreta con uno o più giocatori">＋ ' + ic('lucchetto') + '</button>'
      : mineToGm ? '' : '<button class="chatTab add" id="chatAdd" title="Scrivi in privato al Master">＋ ' + ic('lucchetto') + ' Master</button>');
  $('chatTabs').querySelectorAll('[data-c]').forEach(b => b.onclick = () => openConv(b.dataset.c));
  const add = $('chatAdd');
  if (add) add.onclick = () => (isGm() ? toggleNew() : openThread([S.user.uid]));
  // nuova chat segreta (Master): spunta i giocatori
  $('chatNew').hidden = !(isGm() && C.newOpen);
  // messaggi
  const list = C.msgs[C.conv] || [], log = $('chatLog');
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const th = C.threads.find(t => t.id === C.conv);
  log.innerHTML = (th ? '<p class="small muted chatInfo">' + ic('lucchetto') + ' Chat segreta: la leggete solo ' + esc(isGm() ? 'tu e ' + threadName(th) : 'tu, il Master' + (th.members.length > 1 ? ' e ' + th.members.filter(u => u !== S.user.uid).map(memberName).join(', ') : '')) + '. Qui /r fa un tiro segreto.</p>' : '') +
    (list.length ? list.map(m => '<div class="cmsg' + (m.by === S.user.uid ? ' me' : '') + '"><span class="cwho" style="color:' + userColor(m.by) + '">' + esc(m.name || memberName(m.by)) +
      '</span><span class="ctime">' + hhmm(m.ts) + '</span><div class="ctext">' + linkify(m.text) + '</div></div>').join('')
      : '<p class="small muted">' + (th ? 'Nessun messaggio.' : 'Nessun messaggio. Scrivi qui sotto; con /r 1d20+5 tiri i dadi.') + '</p>');
  if (atEnd || C.jump) { log.scrollTop = log.scrollHeight; C.jump = false; }
  $('chatClear').hidden = !isGm() || (!list.length && !th);
  if (!$('chatClear').dataset.armed) $('chatClear').textContent = th ? 'Chiudi questa chat' : 'Svuota la chat';
  $('chatText').placeholder = th ? 'Messaggio segreto… (/r per un tiro segreto)' : 'Scrivi a tutti… (/r 1d20+5 per tirare)';
  // numero sulla scheda «Chat»
  const tot = ['all'].concat(C.threads.map(t => t.id)).reduce((a, c) => a + (paneOn() && c === C.conv ? 0 : unread(c)), 0);
  $('chatBadge').hidden = !tot; $('chatBadge').textContent = tot > 99 ? '99+' : tot;
}
function openConv(c) {
  C.conv = c; C.jump = true; C.newOpen = false;
  markSeen(c); render();
  if (!window.matchMedia('(pointer:coarse)').matches) $('chatText').focus();   // sul telefono la tastiera non si apre da sola
}
function toggleNew() {
  C.newOpen = !C.newOpen;
  $('chatNewList').innerHTML = players().length ? players().map(p => '<label class="grpRow"><input type="checkbox" value="' + esc(p.id) + '"><span style="color:' + userColor(p.id) + '">' + esc(p.name) + '</span></label>').join('')
    : '<p class="small muted">Nessun giocatore al tavolo.</p>';
  render();
}
async function openThread(uids) {
  if (!uids.length) return toast('Scegli almeno un giocatore', true);
  const id = threadId(uids);
  try {
    await setDoc(doc(db, ...T('threads', id)), { members: uids.slice().sort(), ts: Date.now() }, { merge: true });
    C.newOpen = false; openConv(id);
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- invio ---------- */
// messaggio al tavolo (chat di tutti) scritto dall'app per conto del giocatore: «Ndrugno usa Rami dell'albero»
export async function annuncia(text) {
  const me = S.members.find(m => m.id === S.user.uid);
  const msg = { by: S.user.uid, name: String((me && me.name) || S.user.displayName || '?').slice(0, 40), text: String(text).slice(0, MAX), ts: Date.now() };
  try { await setDoc(doc(collection(db, ...T('chat'))), msg); } catch (er) { toast(errMsg(er), true); }
}
hooks.chat = annuncia;
async function send(e) {
  e.preventDefault();
  const inp = $('chatText'), text = inp.value.trim();
  if (!text) return;
  const th = C.threads.find(t => t.id === C.conv);
  // /r formula motivo → tiro dal server (in una chat segreta: tiro segreto)
  const r = text.match(/^\/r(?:oll)?\s+(\S+)(?:\s+(.*))?$/i);
  if (r) {
    inp.value = '';
    try { await roll(r[1], (r[2] || '').slice(0, 40), !!th); } catch (er) { toast(errMsg(er), true); }
    return;
  }
  if (text.length > MAX) return toast('Messaggio troppo lungo: massimo ' + MAX + ' caratteri', true);
  const me = S.members.find(m => m.id === S.user.uid);
  const msg = { by: S.user.uid, name: String((me && me.name) || S.user.displayName || '?').slice(0, 40), text, ts: Date.now() };
  inp.value = '';
  try {
    if (th) {
      await setDoc(doc(collection(db, ...T('threads', th.id, 'msgs'))), msg);
      setDoc(doc(db, ...T('threads', th.id)), { ts: msg.ts }, { merge: true }).catch(() => {});   // la chat sale in cima
    } else await setDoc(doc(collection(db, ...T('chat'))), msg);
  } catch (er) { inp.value = text; toast(errMsg(er), true); }
}

// Master: svuota la chat del tavolo o chiude (elimina) la chat segreta aperta
async function clear() {
  const th = C.threads.find(t => t.id === C.conv);
  const ok = await confirmInline($('chatClear'), th ? 'Chiudere ed eliminare?' : 'Svuotare per tutti?');
  if (!ok) return;
  try {
    const col = th ? T('threads', th.id, 'msgs') : T('chat');
    const all = await getDocs(collection(db, ...col));
    for (let i = 0; i < all.docs.length; i += 400) {
      const b = writeBatch(db);
      all.docs.slice(i, i + 400).forEach(d => b.delete(doc(db, ...col, d.id)));
      await b.commit();
    }
    if (th) { await deleteDoc(doc(db, ...T('threads', th.id))); C.conv = 'all'; }
    render();
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- riquadro del messaggio nuovo (in fondo alla mappa, come i tiri) ---------- */
function chatPopup(m, c) {
  const th = C.threads.find(t => t.id === c);
  const d = document.createElement('div');
  d.className = 'rpop cpop'; d.style.borderLeftColor = userColor(m.by);
  d.innerHTML = '<span class="rt">' + (th ? ic('lucchetto') : ic('chat')) + '</span><span class="ri"><div class="rw"></div><div class="rd"></div></span>';
  const w = d.querySelector('.rw'); w.style.color = userColor(m.by);
  w.textContent = (m.name || memberName(m.by)) + (th ? ' · chat segreta' : '');
  d.querySelector('.rd').textContent = m.text.length > 120 ? m.text.slice(0, 117) + '…' : m.text;
  const box = $('rollPops'); box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 400); };
  // clic: apre la chat su quella conversazione
  d.onclick = () => { close(); document.querySelector('.tab[data-pane="pChat"]').click(); openConv(c); };
  setTimeout(close, 7000);
}

/* ---------- collegamenti ---------- */
$('chatForm').onsubmit = send;
$('chatClear').onclick = clear;
$('chatNewGo').onclick = () => openThread([...$('chatNewList').querySelectorAll('input:checked')].map(i => i.value));
// aprendo la scheda «Chat» la conversazione visibile diventa letta
document.querySelector('.tab[data-pane="pChat"]').addEventListener('click', () => { C.jump = true; markSeen(C.conv); setTimeout(render); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && paneOn()) { markSeen(C.conv); render(); } });
on('membri', render);
