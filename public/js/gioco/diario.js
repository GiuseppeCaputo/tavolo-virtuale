// Diario della campagna (blocco 18): una sessione per volta (titolo, data), scelta da un elenco (archivio).
// Ogni sessione è un foglio di testo su cui scrivono tutti insieme, in tempo reale, come in un documento condiviso:
// Quill (testo con grassetto, corsivo, sottolineato, colore, evidenziatore, elenchi, titoli) + Yjs, che unisce
// le modifiche di chi scrive nello stesso momento senza che si cancellino a vicenda (js/lib/editor.bundle.js,
// caricato solo quando serve). Ogni modifica è un piccolo aggiornamento Yjs in diary/{s}/ups/{id}; il Master,
// quando sono tanti, li riassume in un'istantanea (diary/{s}.snap) e cancella quelli riassunti.
// 📎 collega una nota (note.js) o una dispensa (dispense.js): solo quelle che chi scrive può aprire; una nota segreta
// si può condividere lì per lì. Chi clicca un collegamento le apre, se può; le altre compaiono con il lucchetto.
// Nel collegamento: data-note = id della nota, oppure «h:» + id della dispensa.
// Le sessioni si scelgono da un elenco con la ricerca (titolo o data), non da un menu a tendina.
import { ic, ICONE } from '../icone.js';
import { db, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, getDocs } from '../firebase.js';
import { $, S, tid, isGm, esc, toast, errMsg, confirmInline, on } from './stato.js';
import { notesList, noteById, openNote, shareNote } from './note.js';
import { handoutsList, handoutById, openHandout } from './dispense.js';

const T = (...p) => ['tables', tid, ...p];
const D = { sessions: [], cur: '', lib: null, quill: null, ydoc: null, binding: null, unsubUps: null, seen: new Set(), pending: [], flushT: 0, snap: '', loaded: false, compacting: false };
const KEY = 'tv_diary_' + tid;
const COMPACT = 120;                                  // oltre questi aggiornamenti il Master fa un'istantanea
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dataIt = ts => new Date(ts).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* ---------- editor (caricato la prima volta che serve) ---------- */
async function editor() {
  if (D.quill) return D.quill;
  // lo stile dell'editor si scarica insieme all'editor (non all'apertura del tavolo)
  const css = new Promise(res => {
    if (document.getElementById('quillCss')) return res();
    const l = Object.assign(document.createElement('link'), { id: 'quillCss', rel: 'stylesheet', href: 'css/quill.snow.css', onload: res, onerror: res });
    document.head.insertBefore(l, document.querySelector('link[href="css/gioco.css"]'));   // prima di gioco.css, che lo corregge
  });
  [D.lib] = await Promise.all([import('../lib/editor.bundle.js'), css]);
  // icone dei collegamenti (CSS mask): graffetta per le note, pergamena per le dispense, lucchetto per quelli chiusi
  const url = n => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">' + ICONE[n] + '</svg>') + '")';
  [['--icNote', 'collega'], ['--icHo', 'scheda'], ['--icLock', 'lucchetto']].forEach(([v, n]) => document.documentElement.style.setProperty(v, url(n)));
  const { Quill } = D.lib;
  // collegamento a una nota: <a class="noteLink" data-note="id">📎 Titolo</a>
  const Inline = Quill.import('blots/inline');
  class NoteLink extends Inline {
    static create(id) { const n = super.create(); n.setAttribute('data-note', id); n.setAttribute('href', '#'); return n; }
    static formats(n) { return n.getAttribute('data-note'); }
  }
  NoteLink.blotName = 'notelink'; NoteLink.tagName = 'A'; NoteLink.className = 'noteLink';
  Quill.register(NoteLink, true);
  D.quill = new Quill('#dyEditor', {
    theme: 'snow', placeholder: 'Scrivete qui il racconto della sessione…',
    formats: ['header', 'bold', 'italic', 'underline', 'color', 'background', 'list', 'notelink'],
    modules: { toolbar: { container: '#dyBar', handlers: {
      notelink: notePicker,
      // elenco e «togli formattazione» con la selezione ripresa (il gestore standard qui la trovava vuota)
      list(v) { if (this.quill.getSelection(true)) this.quill.format('list', v, 'user'); },
      clean() { const r = this.quill.getSelection(true); if (r) this.quill.removeFormat(r.index, r.length, 'user'); },
    } }, history: { userOnly: true } },
  });
  D.quill.disable();
  // i pulsanti e i menu della barra non tolgono il cursore dal foglio (altrimenti colore ed evidenziatore non si applicano)
  $('dyBar').addEventListener('mousedown', e => e.preventDefault());
  // voci dei menu (stile, colore, evidenziatore): le applichiamo noi. Il menu di Quill qui sceglieva la voce sbagliata
  // (indice -1) e non cambiava niente
  $('dyBar').addEventListener('click', e => {
    const it = e.target.closest('.ql-picker-item'); if (!it) return;
    const pk = it.closest('.ql-picker'), fmt = ['header', 'color', 'background'].find(f => pk.classList.contains('ql-' + f)); if (!fmt) return;
    e.stopPropagation();
    const v = it.dataset.value || false;
    D.quill.focus();
    D.quill.format(fmt, fmt === 'header' ? (v ? Number(v) : false) : v, 'user');
    pk.classList.remove('ql-expanded');
  }, true);
  D.quill.root.addEventListener('click', e => {
    const a = e.target.closest('a.noteLink'); if (!a) return;
    e.preventDefault(); const id = a.dataset.note; if (id.startsWith('h:')) openHandout(id.slice(2)); else openNote(id);
  });
  D.quill.on('text-change', markLinks);
  return D.quill;
}
// collegamenti a note che non posso aprire: lucchetto
function markLinks() {
  if (!D.quill) return;
  // collegamenti fatti con la v .08: l'icona era finita nel testo come HTML; la togliamo (una volta, poi non c'è più)
  const txt = D.quill.getText(), re = /<i class="ic"[^>]*>(?:<svg[\s\S]*?<\/svg>)?<\/i> ?/g; let m; const cut = [];
  while ((m = re.exec(txt))) cut.push([m.index, m[0].length]);
  cut.reverse().forEach(([i, l]) => D.quill.deleteText(i, l, 'api'));
  D.quill.root.querySelectorAll('a.noteLink').forEach(a => { const id = a.dataset.note; a.classList.toggle('locked', !(id.startsWith('h:') ? handoutById(id.slice(2)) : noteById(id))); a.classList.toggle('ho', id.startsWith('h:')); });
}
on('note', markLinks); on('dispense', markLinks);

/* ---------- 📎 scegli la nota o la dispensa da collegare ---------- */
function notePicker() {
  const q = D.quill, pop = $('dyNotePop'), range = q.getSelection(true);
  const notes = notesList(), hos = handoutsList();
  const close = () => { pop.hidden = true; q.focus(); };
  const insert = (key, title) => {
    const at = range ? range.index : q.getLength() - 1, label = title;   // l'icona la mette il CSS (data-k)
    if (range && range.length) q.deleteText(at, range.length, 'user');
    q.insertText(at, label, { notelink: key }, 'user');
    q.insertText(at + label.length, ' ', { notelink: false }, 'user');
    close(); q.setSelection(at + label.length + 1, 0, 'user');
  };
  const ask = (html, onYes, yesLabel) => {               // domanda prima di collegare
    pop.innerHTML = html + '<div class="dnpB">' + (yesLabel ? '<button class="btn small primary" data-yes>' + yesLabel + '</button>' : '') +
      '<button class="btn small" data-keep>Collega lo stesso</button><button class="btn small" data-x>Annulla</button></div>';
    pop.onclick = async ev => {
      if (ev.target.closest('[data-x]')) return close();
      if (ev.target.closest('[data-yes]')) await onYes();
      else if (ev.target.closest('[data-keep]')) onYes.keep();
    };
  };
  pop.innerHTML = '<div class="dnpH">' + ic('collega') + ' Collega <button class="cbIcon" data-x>✕</button></div>' +
    '<div class="dnpS">' + ic('note') + ' Note</div>' + (notes.length ? notes.map(n => '<div class="dnpR" data-n="' + n.id + '">' + (n.shared ? ic('visibile') + ' ' : ic('lucchetto') + ' ') + esc(n.title || 'Senza titolo') + '</div>').join('')
      : '<p class="small muted">Nessuna nota: creale nella scheda ' + ic('note') + ' Note.</p>') +
    '<div class="dnpS">' + ic('scheda') + ' Dispense</div>' + (hos.length ? hos.map(h => '<div class="dnpR" data-h="' + h.id + '">' + ic('scheda') + ' ' + esc(h.title) + (h.shown ? '' : ' <span class="small muted">(non mostrata)</span>') + '</div>').join('')
      : '<p class="small muted">' + (isGm() ? 'Nessuna dispensa.' : 'Nessuna dispensa ricevuta.') + '</p>');
  pop.hidden = false;
  pop.onclick = e => {
    if (e.target.closest('[data-x]')) return close();
    const r = e.target.closest('.dnpR'); if (!r) return;
    if (r.dataset.h) {
      const h = handoutById(r.dataset.h); if (!h) return;
      if (h.shown) return insert('h:' + h.id, h.title, ic('scheda'));
      // dispensa del Master non ancora mostrata: i giocatori la apriranno quando la mostrerà
      const go = () => insert('h:' + h.id, h.title, ic('scheda')); go.keep = go;
      return ask('<div class="dnpH">' + ic('scheda') + ' «' + esc(h.title) + '» non è ancora mostrata</div><p class="small">I giocatori vedranno il collegamento ma potranno aprirla solo dopo che l\'avrai mostrata.</p>', go, '');
    }
    const n = noteById(r.dataset.n); if (!n) return;
    if (n.owner !== S.user.uid || n.shared) return insert(n.id, n.title, ic('collega'));
    // nota segreta: condividerla con il tavolo, o collegarla lo stesso (la potrà aprire solo chi l'ha scritta)
    const share = async () => { if (await shareNote(n.id)) insert(n.id, n.title, ic('collega')); };
    share.keep = () => insert(n.id, n.title, ic('collega'));
    ask('<div class="dnpH">' + ic('lucchetto') + ' «' + esc(n.title) + '» è segreta</div><p class="small">Se non la condividi, gli altri vedranno il collegamento ma non potranno aprirla.</p>', share, ic('visibile') + ' Condividila con il tavolo');
  };
}

/* ---------- sessioni ---------- */
function renderSel() {
  const s = D.sessions.find(x => x.id === D.cur);
  $('dySessName').textContent = s ? s.title : (D.sessions.length ? 'Scegli una sessione' : 'Nessuna sessione');
  $('dyTitleRow').hidden = !s; $('dyDoc').hidden = !s; $('dyEmpty').hidden = !!s;
  if (s) {
    if (document.activeElement !== $('dyTitle')) $('dyTitle').value = s.title;
    $('dyTitle').disabled = !(isGm() || s.by === S.user.uid);
    $('dyDate').textContent = dataIt(s.ts);
    $('dyDel').hidden = !(isGm() || s.by === S.user.uid);   // elimina: il Master e chi ha creato la sessione
  }
  if (!$('dySessPop').hidden) renderSessList();
}
// elenco delle sessioni con la ricerca: dalla più recente, numerate (la prima sessione è la n. 1)
function renderSessList() {
  const f = $('dySessFind').value.trim().toLowerCase(), n = D.sessions.length;
  const rows = D.sessions.map((s, i) => ({ s, num: n - i, date: new Date(s.ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) }))
    .filter(r => !f || r.s.title.toLowerCase().includes(f) || r.date.toLowerCase().includes(f) || String(r.num) === f);
  $('dySessList').innerHTML = rows.length ? rows.map(r => '<div class="dsR' + (r.s.id === D.cur ? ' on' : '') + '" data-id="' + r.s.id + '"><span class="dsN">' + r.num + '</span><span class="dsT">' + esc(r.s.title) + '</span><span class="dsD">' + r.date + '</span></div>').join('')
    : '<p class="small muted">Nessuna sessione trovata.</p>';
}
function sessPop(show) {
  const p = $('dySessPop'); p.hidden = !show;
  if (show) { $('dySessFind').value = ''; renderSessList(); $('dySessFind').focus(); }
}
function teardown() {
  flushUps();
  if (D.unsubUps) { D.unsubUps(); D.unsubUps = null; }
  if (D.binding) { D.binding.destroy(); D.binding = null; }
  if (D.ydoc) { D.ydoc.destroy(); D.ydoc = null; }
  D.seen = new Set(); D.pending = []; D.snap = ''; D.loaded = false;
}
async function open(id) {
  teardown();
  D.cur = id;
  try { localStorage.setItem(KEY, id || ''); } catch (e) { /* niente */ }
  renderSel();
  if (!id) return;
  const q = await editor(); if (D.cur !== id) return;
  const { Y, QuillBinding } = D.lib;
  q.disable(); q.setContents([], 'silent');
  const ydoc = D.ydoc = new Y.Doc(), ytext = ydoc.getText('quill');
  D.binding = new QuillBinding(ytext, q);
  applySnap();
  ydoc.on('update', (u, origin) => {
    if (origin === 'remote' || origin === 'snap') return;
    D.pending.push(u); clearTimeout(D.flushT); D.flushT = setTimeout(flushUps, 350);
  });
  D.unsubUps = onSnapshot(query(collection(db, ...T('diary', id, 'ups')), orderBy('ts')), s => {
    if (D.ydoc !== ydoc) return;
    s.docs.forEach(d => { if (D.seen.has(d.id)) return; D.seen.add(d.id); try { Y.applyUpdate(ydoc, unb64(d.data().u), 'remote'); } catch (e) { /* aggiornamento rovinato: si salta */ } });
    if (!D.loaded) { D.loaded = true; q.enable(); markLinks(); migrateEntries(id); }
    if (isGm() && s.docs.length > COMPACT) compact(id, s.docs.map(d => d.id));
  }, () => {});
}
function flushUps() {
  clearTimeout(D.flushT);
  if (!D.pending.length || !D.cur || !D.lib) return;
  const u = D.lib.Y.mergeUpdates(D.pending); D.pending = [];
  const id = newId(); D.seen.add(id);
  setDoc(doc(db, ...T('diary', D.cur, 'ups', id)), { u: b64(u), by: S.user.uid, ts: Date.now() }).catch(er => toast(errMsg(er), true));
}
// istantanea della sessione (nel documento della sessione): si applica appena arriva o cambia
function applySnap() {
  const s = D.sessions.find(x => x.id === D.cur);
  if (!s || !s.snap || s.snap === D.snap || !D.ydoc) return;
  D.snap = s.snap;
  try { D.lib.Y.applyUpdate(D.ydoc, unb64(s.snap), 'snap'); } catch (e) { /* niente */ }
}
// il Master riassume gli aggiornamenti in un'istantanea e cancella quelli riassunti (sono già dentro)
async function compact(id, ids) {
  if (D.compacting || D.cur !== id) return;
  D.compacting = true;
  try {
    const snap = b64(D.lib.Y.encodeStateAsUpdate(D.ydoc));
    if (snap.length < 900000) {
      await updateDoc(doc(db, ...T('diary', id)), { snap, snapTs: Date.now() });
      D.snap = snap;
      for (let i = 0; i < ids.length; i += 50) await Promise.all(ids.slice(i, i + 50).map(u => deleteDoc(doc(db, ...T('diary', id, 'ups', u)))));
    }
  } catch (e) { /* si riproverà */ }
  D.compacting = false;
}
// sessioni scritte con la prima versione del diario (righe separate): il Master le porta nel foglio, una volta
async function migrateEntries(id) {
  const s = D.sessions.find(x => x.id === id);
  if (!isGm() || !s || s.conv || D.quill.getLength() > 1) return;
  try {
    const es = await getDocs(collection(db, ...T('diary', id, 'entries')));
    const list = es.docs.map(d => d.data()).sort((a, b) => a.ts - b.ts);
    if (list.length && D.cur === id && D.quill.getLength() <= 1) {
      const q = D.quill;
      list.forEach(e => e.text.split('\n').forEach(l => {
        const at = q.getLength() - 1, h = /^\s*#{1,3}\s+(.*)/.exec(l), li = /^\s*[-•]\s+(.*)/.exec(l);
        const txt = (h ? h[1] : li ? li[1] : l).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
        q.insertText(at, txt + '\n', 'user');
        if (h) q.formatLine(at, 1, 'header', 2, 'user'); else if (li) q.formatLine(at, 1, 'list', 'bullet', 'user');
      }));
    }
    await updateDoc(doc(db, ...T('diary', id)), { conv: true });
  } catch (e) { /* niente */ }
}

async function newSession() {
  const title = $('dyNewTitle').value.trim(); if (!title) return $('dyNewTitle').focus();
  const id = newId();
  try {
    await setDoc(doc(db, ...T('diary', id)), { title, by: S.user.uid, ts: Date.now() });
    $('dyNewRow').hidden = true; $('dyNewTitle').value = '';
    await open(id); D.quill.focus();
  } catch (er) { toast(errMsg(er), true); }
}

export function startDiary() {
  onSnapshot(collection(db, ...T('diary')), s => {
    D.sessions = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.ts - a.ts);
    if (D.cur && !D.sessions.some(x => x.id === D.cur)) { teardown(); D.cur = ''; }
    if (!D.cur && D.sessions.length) {
      let saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch (e) { /* niente */ }
      open(D.sessions.some(x => x.id === saved) ? saved : D.sessions[0].id);
      return;
    }
    renderSel(); applySnap();
  }, () => {});
  $('dySessBtn').onclick = e => { e.stopPropagation(); sessPop($('dySessPop').hidden); };
  $('dySessFind').oninput = renderSessList;
  $('dySessFind').onkeydown = e => {
    if (e.key === 'Escape') sessPop(false);
    if (e.key === 'Enter') { const r = $('dySessList').querySelector('.dsR'); if (r) { open(r.dataset.id); sessPop(false); } }
  };
  $('dySessList').addEventListener('click', e => { const r = e.target.closest('.dsR'); if (r) { open(r.dataset.id); sessPop(false); } });
  document.addEventListener('pointerdown', e => { if (!$('dySessPop').hidden && !$('dySessPop').contains(e.target) && !$('dySessBtn').contains(e.target)) sessPop(false); });
  $('dyNew').onclick = () => { $('dyNewRow').hidden = false; $('dyNewTitle').focus(); };
  $('dyNewNo').onclick = () => { $('dyNewRow').hidden = true; };
  $('dyNewOk').onclick = newSession;
  $('dyNewTitle').onkeydown = e => { if (e.key === 'Enter') newSession(); if (e.key === 'Escape') $('dyNewRow').hidden = true; };
  $('dyTitle').onchange = () => {
    const t = $('dyTitle').value.trim(); if (!t || !D.cur) return;
    updateDoc(doc(db, ...T('diary', D.cur)), { title: t }).catch(er => toast(errMsg(er), true));
  };
  $('dyDel').onclick = async () => {
    if (!D.cur || !confirmInline($('dyDel'), 'Elimina la sessione?')) return;
    const id = D.cur;
    try {
      for (const sub of ['ups', 'entries']) {
        const es = await getDocs(collection(db, ...T('diary', id, sub)));
        await Promise.all(es.docs.map(d => deleteDoc(d.ref)));
      }
      await deleteDoc(doc(db, ...T('diary', id)));
      try { localStorage.removeItem(KEY); } catch (e) { /* niente */ }
    } catch (er) { toast(errMsg(er), true); }
  };
  window.addEventListener('beforeunload', flushUps);
}
// per le prove
export const diaryState = () => D;
