// Diario della campagna (blocco 18): una pagina per sessione, con titolo, scelta da un elenco (archivio).
// Ci scrivono tutti durante la sessione, in tempo reale: ognuno aggiunge le sue righe (niente conflitti se due
// scrivono insieme), le può correggere o eliminare; il Master può correggere tutto ed eliminare una sessione.
// Formattazione semplice: # Titolo, **grassetto**, *corsivo*, - elenco.
// Dati: diary/{sessione} {title, by, ts} e diary/{sessione}/entries/{riga} {by, name, text, ts, ed}.
import { db, doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, getDocs } from '../firebase.js';
import { $, S, tid, isGm, esc, toast, errMsg, userColor, confirmInline, memberName } from './stato.js';

const T = (...p) => ['tables', tid, ...p];
const D = { sessions: [], cur: '', entries: [], unsub: null, seen: {}, editing: '' };
const KEY = 'tv_diary_' + tid;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dataIt = ts => new Date(ts).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

// formattazione semplice → HTML (il testo è sempre ripulito prima)
function fmt(text) {
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  let html = '', list = false;
  text.split('\n').forEach(l => {
    const li = /^\s*[-•]\s+(.*)/.exec(l);
    if (li) { if (!list) { html += '<ul>'; list = true; } html += '<li>' + inl(li[1]) + '</li>'; return; }
    if (list) { html += '</ul>'; list = false; }
    const h = /^\s*#{1,3}\s+(.*)/.exec(l);
    html += h ? '<h4>' + inl(h[1]) + '</h4>' : (l.trim() ? '<p>' + inl(l) + '</p>' : '');
  });
  return html + (list ? '</ul>' : '');
}

function renderSel() {
  const sel = $('dySel');
  sel.innerHTML = D.sessions.length ? D.sessions.map(s => '<option value="' + s.id + '">' + esc(s.title) + '</option>').join('')
    : '<option value="">Nessuna sessione</option>';
  sel.value = D.cur || '';
  const s = D.sessions.find(x => x.id === D.cur);
  $('dyTitleRow').hidden = !s; $('dyComp').hidden = !s;
  if (s) {
    if (document.activeElement !== $('dyTitle')) $('dyTitle').value = s.title;
    $('dyTitle').disabled = !(isGm() || s.by === S.user.uid);
    $('dyDate').textContent = dataIt(s.ts);
    $('dyDel').hidden = !isGm();
  }
}
function renderList() {
  const box = $('dyList');
  if (!D.cur) { box.innerHTML = '<p class="small muted">Nessuna sessione: creane una con «＋ Sessione».</p>'; return; }
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  if (!D.entries.length) box.innerHTML = '<p class="small muted">La pagina è vuota: scrivi qui sotto. Le righe di tutti compaiono man mano.</p>';
  else box.innerHTML = D.entries.map(e => {
    const mine = e.by === S.user.uid, can = mine || isGm();
    if (D.editing === e.id) return '<div class="dyE editing" data-id="' + e.id + '"><textarea class="dyEd" maxlength="8000">' + esc(e.text) + '</textarea>' +
      '<div class="dyEdBtns"><button class="btn small primary" data-act="save">Salva</button><button class="btn small" data-act="cancel">Annulla</button></div></div>';
    return '<div class="dyE" data-id="' + e.id + '"><div class="dyWho"><span style="color:' + userColor(e.by) + '">' + esc(e.name || memberName(e.by) || '?') + '</span>' +
      '<span class="muted"> · ' + new Date(e.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + (e.ed ? ' · modificato' : '') + '</span>' +
      (can ? '<span class="dyAct"><button class="cbIcon" data-act="edit" title="Correggi">✏️</button><button class="cbIcon" data-act="del" title="Elimina">🗑</button></span>' : '') +
      '</div><div class="dyTx">' + fmt(e.text) + '</div></div>';
  }).join('');
  if (atEnd || D.jump) { box.scrollTop = box.scrollHeight; D.jump = false; }
  const ta = box.querySelector('.dyEd'); if (ta && document.activeElement !== ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}
function open(id) {
  if (D.unsub) { D.unsub(); D.unsub = null; }
  D.cur = id; D.entries = []; D.editing = ''; D.jump = true;
  try { localStorage.setItem(KEY, id || ''); } catch (e) { /* niente */ }
  renderSel(); renderList();
  if (!id) return;
  D.unsub = onSnapshot(query(collection(db, ...T('diary', id, 'entries')), orderBy('ts')), s => {
    D.entries = s.docs.map(d => ({ id: d.id, ...d.data() }));
    badge();
    renderList();
  }, () => {});
}
// pallino sulla scheda quando qualcuno scrive e il Diario non è aperto
function badge() {
  const n = D.entries.filter(e => e.by !== S.user.uid && e.ts > (D.seen[D.cur] || 0)).length;
  const on = $('pDiary').classList.contains('on');
  if (on) D.seen[D.cur] = Math.max(D.seen[D.cur] || 0, ...D.entries.map(e => e.ts), 0);
  $('diaryBadge').hidden = on || !n; $('diaryBadge').textContent = n > 9 ? '9+' : n;
}

async function addEntry() {
  const ta = $('dyText'), text = ta.value.trim(); if (!text || !D.cur) return;
  ta.value = '';
  try { await setDoc(doc(db, ...T('diary', D.cur, 'entries', newId())), { by: S.user.uid, name: memberName(S.user.uid) || 'Giocatore', text, ts: Date.now() }); D.jump = true; }
  catch (er) { ta.value = text; toast(errMsg(er), true); }
}
async function newSession() {
  const title = $('dyNewTitle').value.trim(); if (!title) return $('dyNewTitle').focus();
  const id = newId();
  try {
    await setDoc(doc(db, ...T('diary', id)), { title, by: S.user.uid, ts: Date.now() });
    $('dyNewRow').hidden = true; $('dyNewTitle').value = '';
    open(id); $('dyText').focus();
  } catch (er) { toast(errMsg(er), true); }
}

export function startDiary() {
  onSnapshot(collection(db, ...T('diary')), s => {
    D.sessions = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.ts - a.ts);
    if (D.cur && !D.sessions.some(x => x.id === D.cur)) D.cur = '';
    if (!D.cur && D.sessions.length) {
      let saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch (e) { /* niente */ }
      return open(D.sessions.some(x => x.id === saved) ? saved : D.sessions[0].id);
    }
    renderSel(); if (!D.cur) renderList();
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
      const es = await getDocs(collection(db, ...T('diary', id, 'entries')));
      await Promise.all(es.docs.map(d => deleteDoc(d.ref)));
      await deleteDoc(doc(db, ...T('diary', id)));
      try { localStorage.removeItem(KEY); } catch (e) { /* niente */ }
    } catch (er) { toast(errMsg(er), true); }
  };
  $('dyText').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addEntry(); } };
  $('dyList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'), row = e.target.closest('.dyE'); if (!b || !row) return;
    const id = row.dataset.id, en = D.entries.find(x => x.id === id), ref = doc(db, ...T('diary', D.cur, 'entries', id));
    if (b.dataset.act === 'edit') { D.editing = id; renderList(); }
    else if (b.dataset.act === 'cancel') { D.editing = ''; renderList(); }
    else if (b.dataset.act === 'save') {
      const text = row.querySelector('.dyEd').value.trim(); D.editing = '';
      if (!text) deleteDoc(ref).catch(er => toast(errMsg(er), true));
      else if (en && text !== en.text) updateDoc(ref, { text, ed: Date.now() }).catch(er => toast(errMsg(er), true));
      renderList();
    } else if (b.dataset.act === 'del' && confirmInline(b, 'Elimina?')) deleteDoc(ref).catch(er => toast(errMsg(er), true));
  });
  $('dyList').addEventListener('keydown', e => {
    if (!e.target.classList.contains('dyEd')) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.target.closest('.dyE').querySelector('[data-act=save]').click(); }
    if (e.key === 'Escape') { D.editing = ''; renderList(); }
  });
  document.querySelector('.tab[data-pane="pDiary"]').addEventListener('click', () => setTimeout(() => { badge(); D.jump = true; renderList(); }));
}
