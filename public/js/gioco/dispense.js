// Dispense: lettere, ritratti, mappe del tesoro… che il Master prepara e mostra a tutti o ad alcuni giocatori.
//   tables/{id}/gmHandouts/{h}   la dispensa preparata (solo il Master): title, text, img, imgPath, ts
//   tables/{id}/handoutsPub/{h}  la copia mostrata: title, text, img, all (a tutti) oppure to (i giocatori), ts
// Le regole fanno leggere la copia solo a chi l'ha ricevuta. Ritirarla = eliminare la copia.
// Le immagini si caricano dal computer o dal telefono, ridotte nel browser (lato lungo 1600 px, JPEG),
// in Storage sotto tables/{id}/handouts/.
// Chi riceve una dispensa nuova la vede subito in una finestra; nella scheda «Chat» c'è l'elenco per riaprirle.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, deleteDoc, onSnapshot, query, where, storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { $, S, tid, isGm, on, emit, esc, toast, errMsg, memberName, userColor, confirmInline, phone } from './stato.js';

const T = (...p) => ['tables', tid, ...p];
const H = { drafts: [], pub: {}, recv: { all: [], to: [] }, started: Date.now(), edit: null, showFor: null };
const players = () => S.members.filter(m => m.role === 'player');
const seenKey = id => 'tv_hoseen_' + tid + '_' + S.user.uid + '_' + id;
const seenTs = id => { try { return Number(localStorage.getItem(seenKey(id))) || 0; } catch (e) { return 0; } };
const markSeen = h => { try { localStorage.setItem(seenKey(h.id), String(h.ts)); } catch (e) { /* niente */ } };

/* ---------- ascolto ---------- */
export function startHandouts() {
  if (isGm()) {
    onSnapshot(collection(db, ...T('gmHandouts')), s => { H.drafts = s.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.ts || 0) - (a.ts || 0)); renderGm(); emit('dispense'); }, e => console.warn('dispense', e));
    onSnapshot(collection(db, ...T('handoutsPub')), s => { H.pub = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); renderGm(); emit('dispense'); }, e => console.warn('dispense', e));
    return;
  }
  // giocatore: quelle per tutti e quelle per lui (due richieste: le regole vogliono il filtro nella richiesta)
  const got = k => s => { H.recv[k] = s.docs.map(d => Object.assign({ id: d.id }, d.data())); received(); emit('dispense'); };
  onSnapshot(query(collection(db, ...T('handoutsPub')), where('all', '==', true)), got('all'), e => console.warn('dispense', e));
  onSnapshot(query(collection(db, ...T('handoutsPub')), where('to', 'array-contains', S.user.uid)), got('to'), e => console.warn('dispense', e));
}
// dispense che posso aprire (per i collegamenti nel diario): il Master tutte le sue, il giocatore quelle ricevute.
// shown = la vedono anche i giocatori (almeno uno)
export function handoutsList() {
  if (isGm()) return H.drafts.map(h => ({ id: h.id, title: h.title || 'Dispensa', shown: !!H.pub[h.id] }));
  return recvList().map(h => ({ id: h.id, title: h.title || 'Dispensa', shown: true }));
}
export const handoutById = id => handoutsList().find(h => h.id === id);
export function openHandout(id) {
  const h = isGm() ? H.drafts.find(x => x.id === id) : recvList().find(x => x.id === id);
  if (!h) { toast('Questa dispensa non ti è stata mostrata', true); return false; }
  openWin(h); return true;
}
const recvList = () => {
  const m = {};
  H.recv.all.concat(H.recv.to).forEach(h => { m[h.id] = h; });
  return Object.values(m).sort((a, b) => b.ts - a.ts);
};
// dispensa nuova (o aggiornata) per il giocatore: si apre da sola
function received() {
  const list = recvList();
  const fresh = list.filter(h => h.ts > seenTs(h.id) && h.ts > H.started - 60000);
  if (fresh.length) openWin(fresh[0]);
  // aperta una dispensa che il Master ha ritirato: la finestra si chiude
  const open = $('hoWin').dataset.id;
  if (open && !list.some(h => h.id === open)) closeWin();
  renderRecv(list);
}

/* ---------- giocatore: elenco nella scheda «Chat» ---------- */
function renderRecv(list) {
  const box = $('hoRecv');
  box.hidden = !list.length;
  if (!list.length) { box.innerHTML = ''; return; }
  const was = box.querySelector('details'), op = was ? was.open : false;
  box.innerHTML = '<details class="hoRecv"' + (op ? ' open' : '') + '><summary>' + ic('scheda') + ' Dispense ricevute (' + list.length + ')</summary>' +
    list.map(h => '<button class="hoItem" data-h="' + esc(h.id) + '">' + (h.img ? '<img src="' + esc(h.img) + '" alt="">' : '<span class="hoIc">' + ic('scheda') + '</span>') +
      '<span>' + esc(h.title) + (h.ts > seenTs(h.id) ? ' <b class="cbadge">nuova</b>' : '') + '</span></button>').join('') + '</details>';
  box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const h = list.find(x => x.id === b.dataset.h); if (h) openWin(h); });
}

/* ---------- finestra della dispensa ---------- */
function openWin(h) {
  const w = $('hoWin');
  w.dataset.id = h.id;
  w.innerHTML = '<div class="hoWHead"><b></b><button class="cbIcon" id="hoX" title="Chiudi">✕</button></div><div class="hoWBody">' +
    (h.img ? '<img class="hoImg" alt="" title="Tocca per ingrandire">' : '') + (h.text ? '<div class="hoText"></div>' : '') + '</div>';
  w.querySelector('b').innerHTML = ic('scheda') + ' ' + esc(h.title);
  if (h.img) { const im = w.querySelector('.hoImg'); im.src = h.img; im.onclick = () => w.classList.toggle('zoom'); }
  if (h.text) w.querySelector('.hoText').textContent = h.text;
  w.classList.remove('zoom');
  w.hidden = false;
  w.querySelector('#hoX').onclick = closeWin;
  if (!isGm()) { markSeen(h); renderRecv(recvList()); }
}
function closeWin() { const w = $('hoWin'); w.hidden = true; w.innerHTML = ''; delete w.dataset.id; }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('hoWin').hidden) closeWin(); });

/* ---------- Master: elenco, modifica, mostra/ritira ---------- */
function shownTo(id) {
  const p = H.pub[id];
  if (!p) return '';
  return p.all ? 'mostrata a tutti' : 'mostrata a ' + p.to.map(memberName).join(', ');
}
function renderGm() {
  if (!isGm()) return;
  const box = $('hoList');
  box.innerHTML = H.drafts.length ? H.drafts.map(h => {
    const sh = shownTo(h.id);
    return '<div class="hoRow"><div class="hoTop">' + (h.img ? '<img src="' + esc(h.img) + '" alt="">' : '<span class="hoIc">' + ic('scheda') + '</span>') +
      '<span class="hoT"><b>' + esc(h.title) + '</b>' + (sh ? '<span class="small hoLive">' + ic('visibile') + ' ' + esc(sh) + '</span>' : '<span class="small muted">non mostrata</span>') + '</span></div>' +
      '<div class="hoBtns"><button class="btn small pri" data-show="' + esc(h.id) + '">' + ic('visibile') + ' Mostra…</button>' +
      (sh ? '<button class="btn small" data-hide="' + esc(h.id) + '">Ritira</button>' : '') +
      '<button class="btn small" data-view="' + esc(h.id) + '" title="Guarda come la vedono i giocatori">' + ic('cerca') + '</button>' +
      '<button class="btn small" data-edit="' + esc(h.id) + '" title="Modifica">' + ic('modifica') + '</button>' +
      '<button class="btn small danger" data-del="' + esc(h.id) + '" title="Elimina">' + ic('cestino') + '</button></div>' +
      (H.showFor === h.id ? showForm(h) : '') + '</div>';
  }).join('') : '<p class="small muted">Nessuna dispensa. Con «＋ Nuova» prepari una lettera, un ritratto o una mappa da mostrare ai giocatori quando serve.</p>';
  const byId = id => H.drafts.find(h => h.id === id);
  box.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { H.showFor = H.showFor === b.dataset.show ? null : b.dataset.show; renderGm(); });
  box.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => deleteDoc(doc(db, ...T('handoutsPub', b.dataset.hide))).then(() => toast('Dispensa ritirata')).catch(e => toast(errMsg(e), true)));
  box.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { const h = byId(b.dataset.view); if (h) openWin(h); });
  box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { const h = byId(b.dataset.edit); if (h) openEd(h); });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const h = byId(b.dataset.del); if (h && await confirmInline(b, 'Eliminare?')) removeHandout(h); });
  const f = box.querySelector('.hoShow');
  if (f) wireShow(f, byId(H.showFor));
}
// a chi mostrarla: tutti, oppure i giocatori spuntati
function showForm(h) {
  const p = H.pub[h.id], all = !p || p.all;
  return '<div class="hoShow"><label class="grpRow"><input type="checkbox" class="hoAll"' + (all ? ' checked' : '') + '><span><b>Tutti</b></span></label>' +
    players().map(pl => '<label class="grpRow"><input type="checkbox" class="hoTo" value="' + esc(pl.id) + '"' + (p && !p.all && p.to.includes(pl.id) ? ' checked' : '') + (all ? ' disabled' : '') +
      '><span style="color:' + userColor(pl.id) + '">' + esc(pl.name) + '</span></label>').join('') +
    '<button class="btn pri wide hoGo">' + ic('visibile') + ' Mostra ora</button></div>';
}
function wireShow(f, h) {
  const allC = f.querySelector('.hoAll'), tos = [...f.querySelectorAll('.hoTo')];
  allC.onchange = () => tos.forEach(c => { c.disabled = allC.checked; });
  f.querySelector('.hoGo').onclick = async () => {
    const to = allC.checked ? [] : tos.filter(c => c.checked).map(c => c.value);
    if (!allC.checked && !to.length) return toast('Scegli a chi mostrarla', true);
    try {
      await setDoc(doc(db, ...T('handoutsPub', h.id)), { title: h.title, text: h.text || '', img: h.img || '', all: allC.checked, to, ts: Date.now() });
      H.showFor = null; renderGm();
      toast('Dispensa mostrata a ' + (allC.checked ? 'tutti' : to.map(memberName).join(', ')));
    } catch (e) { toast(errMsg(e), true); }
  };
}
async function removeHandout(h) {
  try {
    await deleteDoc(doc(db, ...T('handoutsPub', h.id)));
    await deleteDoc(doc(db, ...T('gmHandouts', h.id)));
    if (h.imgPath) deleteObject(storageRef(storage, h.imgPath)).catch(() => {});
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- Master: nuova dispensa / modifica ---------- */
function openEd(h) {
  H.edit = h ? Object.assign({}, h) : { id: doc(collection(db, ...T('gmHandouts'))).id, title: '', text: '', img: '', imgPath: '', isNew: true };
  const e = H.edit, ed = $('hoEd');
  ed.hidden = false;
  ed.innerHTML = '<input type="text" id="hoTitle" maxlength="80" placeholder="Titolo (es. Lettera del barone)">' +
    '<textarea id="hoTextIn" rows="5" maxlength="5000" placeholder="Testo (facoltativo)"></textarea>' +
    '<div class="hoImgRow">' + (e.img ? '<img src="' + esc(e.img) + '" alt="">' : '') +
    '<label class="btn small">' + ic('immagine') + ' ' + (e.img ? 'Cambia immagine' : 'Carica immagine') + '<input type="file" id="hoFile" accept="image/*" hidden></label>' +
    (e.img ? '<button class="btn small ghost" id="hoNoImg">Togli immagine</button>' : '') + '</div>' +
    '<div class="hoBtns"><button class="btn pri" id="hoSave">Salva</button><button class="btn ghost" id="hoCancel">Annulla</button></div>' +
    (H.pub[e.id] ? '<p class="small muted">È già stata mostrata: salvando si aggiorna anche per chi l\'ha ricevuta.</p>' : '');
  $('hoTitle').value = e.title; $('hoTextIn').value = e.text || '';
  $('hoCancel').onclick = closeEd;
  $('hoSave').onclick = saveEd;
  $('hoFile').onchange = ev => { const f = ev.target.files[0]; if (f) uploadImg(f); };
  const no = $('hoNoImg'); if (no) no.onclick = () => { e.oldPath = e.oldPath || e.imgPath; e.img = ''; e.imgPath = ''; keepTyped(); openEd(e); };
  if (!phone()) $('hoTitle').focus();
}
const keepTyped = () => { if (!H.edit) return; H.edit.title = $('hoTitle').value; H.edit.text = $('hoTextIn').value; };
function closeEd() { H.edit = null; $('hoEd').hidden = true; $('hoEd').innerHTML = ''; }
async function saveEd() {
  keepTyped();
  const e = H.edit, title = e.title.trim();
  if (!title) return toast('Scrivi un titolo', true);
  const data = { title: title.slice(0, 80), text: (e.text || '').slice(0, 5000), img: e.img || '', imgPath: e.imgPath || '', ts: e.ts || Date.now() };
  try {
    await setDoc(doc(db, ...T('gmHandouts', e.id)), data);
    // già mostrata: la copia dei giocatori si aggiorna (e per loro torna «nuova»)
    const p = H.pub[e.id];
    if (p) await setDoc(doc(db, ...T('handoutsPub', e.id)), { title: data.title, text: data.text, img: data.img, all: p.all, to: p.to, ts: Date.now() });
    if (e.oldPath && e.oldPath !== data.imgPath) deleteObject(storageRef(storage, e.oldPath)).catch(() => {});
    closeEd();
  } catch (er) { toast(errMsg(er), true); }
}
// immagine: ridotta nel browser (lato lungo massimo 1600 px), JPEG
async function uploadImg(file) {
  keepTyped();
  const e = H.edit;
  try {
    toast('Carico l\'immagine…');
    const blob = await shrink(file, 1600);
    const path = 'tables/' + tid + '/handouts/' + e.id + '-' + Date.now() + '.jpg';
    await uploadBytes(storageRef(storage, path), blob, { contentType: 'image/jpeg' });
    e.oldPath = e.oldPath || e.imgPath;
    e.img = await getDownloadURL(storageRef(storage, path)); e.imgPath = path;
    if (H.edit === e) openEd(e);
  } catch (er) { toast('Immagine non caricata: ' + (er.message || er), true); }
}
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('immagine non leggibile')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(url); }
}

$('hoNew').onclick = () => openEd(null);
on('membri', () => { renderGm(); if (!isGm()) renderRecv(recvList()); });
