// Note (blocco 18): ognuno ha le sue note, con un titolo, in un elenco (tables/{id}/notes/{n} {owner, title,
// text, shared, ts}). Sono segrete: le vede solo chi le scrive, neanche il Master. Con «👁 Condivisa» le possono
// leggere tutti al tavolo (non modificare). Si salvano da sole 1,2 s dopo l'ultima modifica e quando si esce dal campo.
// Il diario può contenere collegamenti alle note (diario.js): openNote() le apre, shareNote() le condivide.
// Il vecchio blocco note unico del Master (gm/notes) diventa la sua prima nota.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, getDoc } from '../firebase.js';
import { $, S, tid, isGm, toast, errMsg, emit, memberName, confirmInline, esc } from './stato.js';

const MAX = 100000;
const N = { mine: [], shared: [], cur: '', dirty: false, timer: null };
const T = (...p) => ['tables', tid, ...p];
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// tutte le note che posso aprire (le mie e quelle condivise dagli altri)
export function notesList() {
  const m = new Map(); N.shared.concat(N.mine).forEach(n => m.set(n.id, n));
  return [...m.values()].sort((a, b) => a.title.localeCompare(b.title));
}
export const noteById = id => notesList().find(n => n.id === id);

function renderList() {
  const list = notesList();
  $('ntList').innerHTML = list.length ? list.map(n => {
    const mine = n.owner === S.user.uid;
    return '<div class="ntRow" data-id="' + n.id + '"><span class="ntT">' + esc(n.title || 'Senza titolo') + '</span>' +
      (n.shared ? '<span class="ntTag" title="Condivisa con il tavolo">' + ic('visibile') + '</span>' : '<span class="ntTag" title="Segreta: la vedi solo tu">' + ic('lucchetto') + '</span>') +
      (mine ? '' : '<span class="small muted">' + esc(memberName(n.owner) || '') + '</span>') + '</div>';
  }).join('') : '<p class="small muted">Nessuna nota. Le tue note le vedi solo tu, a meno che tu non le condivida.</p>';
}
function showEd(on) { $('ntBox').hidden = on; $('ntEd').hidden = !on; }
export function openNote(id) {
  const n = noteById(id);
  if (!n) { toast('Questa nota è segreta: la può aprire solo chi l\'ha scritta', true); return false; }
  const tab = document.querySelector('.tab[data-pane="pNotes"]'); if (tab && !tab.classList.contains('on')) tab.click();
  flush(); N.cur = id;
  const mine = n.owner === S.user.uid;
  $('ntTitle').value = n.title || ''; $('ntText').value = n.text || ''; $('ntShared').checked = !!n.shared;
  $('ntTitle').readOnly = $('ntText').readOnly = !mine;
  $('ntShared').parentElement.hidden = !mine; $('ntDel').hidden = !mine;
  $('ntOwner').hidden = mine; $('ntOwner').innerHTML = ic('visibile') + ' Nota condivisa da ' + esc(memberName(n.owner) || 'un giocatore') + ' (solo lettura)';
  $('ntState').textContent = '';
  showEd(true);
  if (mine && !n.title) $('ntTitle').focus();
  return true;
}
export async function shareNote(id) {
  try { await updateDoc(doc(db, ...T('notes', id)), { shared: true, ts: Date.now() }); return true; }
  catch (er) { toast(errMsg(er), true); return false; }
}
async function save() {
  clearTimeout(N.timer);
  const id = N.cur, n = N.mine.find(x => x.id === id); if (!n || !N.dirty) return;
  const title = $('ntTitle').value.trim().slice(0, 80) || 'Senza titolo', text = $('ntText').value;
  if (text.length > MAX) { $('ntState').textContent = 'Troppo lunga'; return; }
  N.dirty = false;
  try {
    await setDoc(doc(db, ...T('notes', id)), { owner: S.user.uid, title, text, shared: $('ntShared').checked, ts: Date.now() });
    if (N.cur === id && !N.dirty) $('ntState').textContent = 'Salvata ✔';
  } catch (er) { N.dirty = true; $('ntState').textContent = 'Non salvata'; toast(errMsg(er), true); }
}
const flush = () => { if (N.dirty) save(); };
const changed = () => { N.dirty = true; $('ntState').textContent = 'Modifiche non salvate…'; clearTimeout(N.timer); N.timer = setTimeout(save, 1200); };

async function newNote(title, text) {
  const id = newId();
  try {
    await setDoc(doc(db, ...T('notes', id)), { owner: S.user.uid, title: title || 'Nuova nota', text: text || '', shared: false, ts: Date.now() });
    return id;
  } catch (er) { toast(errMsg(er), true); return ''; }
}
// il blocco note unico del Master delle versioni precedenti diventa la sua prima nota (una volta sola)
async function migrateGm() {
  try {
    const s = await getDoc(doc(db, 'tables', tid, 'gm', 'notes'));
    const text = s.exists() ? String(s.data().text || '') : '';
    if (text.trim() && !s.data().moved) {
      await newNote('Note del Master', text);
      await setDoc(doc(db, 'tables', tid, 'gm', 'notes'), { text, moved: true, ts: Date.now() });
    }
  } catch (e) { /* niente */ }
}

export function startNotes() {
  const upd = () => {
    renderList(); emit('note');
    // la nota aperta è stata eliminata (o non è più condivisa): si torna all'elenco
    if (N.cur && !noteById(N.cur)) { N.cur = ''; showEd(false); }
    else if (N.cur && !N.dirty) {                    // aggiornata da un altro dispositivo o dall'autore (se non la sto scrivendo)
      const n = noteById(N.cur);
      if (document.activeElement !== $('ntText')) $('ntText').value = n.text || '';
      if (document.activeElement !== $('ntTitle')) $('ntTitle').value = n.title || '';
      $('ntShared').checked = !!n.shared;
    }
  };
  const docs = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  let first = true;
  onSnapshot(query(collection(db, ...T('notes')), where('owner', '==', S.user.uid)), s => {
    N.mine = docs(s); upd();
    if (first) { first = false; if (isGm() && !N.mine.length) migrateGm(); }
  }, () => {});
  onSnapshot(query(collection(db, ...T('notes')), where('shared', '==', true)), s => { N.shared = docs(s); upd(); }, () => {});
  $('ntNew').onclick = async () => { const id = await newNote('', ''); if (id) setTimeout(() => { openNote(id); $('ntTitle').select(); }, 50); };
  $('ntList').addEventListener('click', e => { const r = e.target.closest('.ntRow'); if (r) openNote(r.dataset.id); });
  $('ntBack').onclick = () => { flush(); N.cur = ''; showEd(false); };
  $('ntTitle').addEventListener('input', changed); $('ntText').addEventListener('input', changed);
  $('ntShared').addEventListener('change', () => { changed(); save(); });
  $('ntTitle').addEventListener('blur', flush); $('ntText').addEventListener('blur', flush);
  $('ntDel').onclick = () => {
    if (!N.cur || !confirmInline($('ntDel'), 'Elimina?')) return;
    const id = N.cur; N.dirty = false; N.cur = ''; showEd(false);
    deleteDoc(doc(db, ...T('notes', id))).catch(er => toast(errMsg(er), true));
  };
  window.addEventListener('beforeunload', e => { if (N.dirty) { save(); e.preventDefault(); } });
}
