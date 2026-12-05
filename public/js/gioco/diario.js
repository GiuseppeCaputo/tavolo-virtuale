// Diario della campagna (blocco 18): una sessione per volta (titolo, data), scelta da un elenco (archivio).
// Ogni sessione è un foglio di testo su cui scrivono tutti insieme, in tempo reale, come in un documento condiviso:
// Quill (testo con grassetto, corsivo, sottolineato, colore, evidenziatore, elenchi, titoli) + Yjs, che unisce
// le modifiche di chi scrive nello stesso momento senza che si cancellino a vicenda (js/lib/editor.bundle.js,
// caricato solo quando serve). Ogni modifica è un piccolo aggiornamento Yjs in diary/{s}/ups/{id}; il Master,
// quando sono tanti, li riassume in un'istantanea (diary/{s}.snap) e cancella quelli riassunti.
// 📎 collega una nota (note.js): solo note che chi scrive può aprire; una nota segreta si può condividere lì per lì.
// Chi clicca un collegamento apre la nota, se può; le note segrete di altri compaiono con il lucchetto.
import { db, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, getDocs } from '../firebase.js';
import { $, S, tid, isGm, esc, toast, errMsg, confirmInline, on } from './stato.js';
import { notesList, noteById, openNote, shareNote } from './note.js';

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
  D.lib = await import('../lib/editor.bundle.js');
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
    e.preventDefault(); openNote(a.dataset.note);
  });
  D.quill.on('text-change', markLinks);
  return D.quill;
}
// collegamenti a note che non posso aprire: lucchetto
function markLinks() {
  if (!D.quill) return;
  D.quill.root.querySelectorAll('a.noteLink').forEach(a => a.classList.toggle('locked', !noteById(a.dataset.note)));
}
on('note', markLinks);

/* ---------- 📎 scegli la nota da collegare ---------- */
function notePicker() {
  const q = D.quill, pop = $('dyNotePop'), range = q.getSelection(true);
  const list = notesList();
  const close = () => { pop.hidden = true; q.focus(); };
  const insert = n => {
    const at = range ? range.index : q.getLength() - 1, label = '📎 ' + n.title;
    if (range && range.length) q.deleteText(at, range.length, 'user');
    q.insertText(at, label, { notelink: n.id }, 'user');
    q.insertText(at + label.length, ' ', { notelink: false }, 'user');
    close(); q.setSelection(at + label.length + 1, 0, 'user');
  };
  pop.innerHTML = '<div class="dnpH">📎 Collega una nota <button class="cbIcon" data-x>✕</button></div>' + (list.length
    ? list.map(n => '<div class="dnpR" data-id="' + n.id + '">' + (n.shared ? '👁 ' : '🔒 ') + esc(n.title || 'Senza titolo') + '</div>').join('')
    : '<p class="small muted">Non hai note: creale nella scheda 📝 Note.</p>');
  pop.hidden = false;
  pop.onclick = e => {
    if (e.target.closest('[data-x]')) return close();
    const r = e.target.closest('.dnpR'); if (!r) return;
    const n = noteById(r.dataset.id); if (!n) return;
    if (n.owner !== S.user.uid || n.shared) return insert(n);
    // nota segreta: condividerla con il tavolo, o collegarla lo stesso (la potrà aprire solo chi l'ha scritta)
    pop.innerHTML = '<div class="dnpH">🔒 «' + esc(n.title) + '» è segreta</div><p class="small">Se non la condividi, gli altri vedranno il collegamento ma non potranno aprirla.</p>' +
      '<div class="dnpB"><button class="btn small primary" data-share>👁 Condividila con il tavolo</button><button class="btn small" data-keep>Collega lo stesso</button><button class="btn small" data-x>Annulla</button></div>';
    pop.onclick = async ev => {
      if (ev.target.closest('[data-x]')) return close();
      if (ev.target.closest('[data-share]')) { if (await shareNote(n.id)) insert(n); }
      else if (ev.target.closest('[data-keep]')) insert(n);
    };
  };
}

/* ---------- sessioni ---------- */
function renderSel() {
  const sel = $('dySel');
  sel.innerHTML = D.sessions.length ? D.sessions.map(s => '<option value="' + s.id + '">' + esc(s.title) + '</option>').join('') : '<option value="">Nessuna sessione</option>';
  sel.value = D.cur || '';
  const s = D.sessions.find(x => x.id === D.cur);
  $('dyTitleRow').hidden = !s; $('dyDoc').hidden = !s; $('dyEmpty').hidden = !!s;
  if (s) {
    if (document.activeElement !== $('dyTitle')) $('dyTitle').value = s.title;
    $('dyTitle').disabled = !(isGm() || s.by === S.user.uid);
    $('dyDate').textContent = dataIt(s.ts);
    $('dyDel').hidden = !isGm();
  }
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
  $('dySel').onchange = () => open($('dySel').value);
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
