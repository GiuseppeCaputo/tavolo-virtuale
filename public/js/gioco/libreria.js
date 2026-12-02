// Libreria delle pedine (solo Master): modelli riutilizzabili del tavolo (valgono per tutte le scene), raccolti in cartelle.
// Trascinando un modello sulla mappa si crea una COPIA numerata (Goblin 1, Goblin 2…); eliminare la copia dalla mappa
// non tocca il modello. I personaggi dei giocatori invece sono unici: trascinarli li sposta nella scena che si guarda.
//
// Dove stanno i dati: tables/{tavolo}/library/{id}
//   { name, color, img, imgPath, size, ca, maxHp, hd (dadi vita: se c'è, i PF si tirano per ogni copia), mon, nv, hidden, folder, createdAt }
import { db, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch } from '../firebase.js';
import { $, S, tid, isGm, on, toast, errMsg, esc, confirmInline, hooks, select } from './stato.js';
import { openCrop, uploadTokenImage } from './immagini.js';
import { tokColor, shownName, isPlayer, allRaw, secHead, secShut, secToggle, bringHere, dragOntoMap, listDrag, freeCellNearCenter, nextNames, dropImage, imgInUse } from './pedine.js';

let lib = [], open = null, started = false;
const closed = new Set();                 // cartelle chiuse (solo in questa sessione)
const lref = id => doc(db, 'tables', tid, 'library', id);
const newId = () => doc(collection(db, 'tables', tid, 'library')).id;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function startLibrary() {
  if (started || !isGm()) return; started = true;
  onSnapshot(collection(db, 'tables', tid, 'library'), s => {
    lib = s.docs.map(d => Object.assign({}, d.data(), { id: d.id }));
    if (open && !lib.some(e => e.id === open)) open = null;
    renderLib();
  }, er => toast(errMsg(er), true));
}
hooks.libImgUsed = (path, exceptId) => lib.some(e => e.id !== exceptId && e.imgPath === path);

// modello pulito (solo i campi che servono)
function entryForm(e) {
  const o = {
    name: String(e.name || 'Creatura').slice(0, 40), color: e.color || '', size: [0.5, 1, 2, 3, 4].includes(Number(e.size)) ? Number(e.size) : 1,
    ca: e.ca === '' || e.ca === undefined ? '' : clamp(Math.round(Number(e.ca) || 0), 0, 50),
    maxHp: clamp(Math.round(Number(e.maxHp) || 0), 0, 9999), hd: String(e.hd || '').slice(0, 30),
    nv: !!e.nv, hidden: e.hidden !== false, folder: String(e.folder || '').trim().slice(0, 30), createdAt: e.createdAt || Date.now(),
  };
  if (e.mon) o.mon = String(e.mon).slice(0, 80);
  if (e.img) { o.img = e.img; o.imgPath = e.imgPath || ''; }
  return o;
}
export async function addEntry(e, quiet) {
  const id = newId();
  await setDoc(lref(id), entryForm(e));
  if (!quiet) toast('«' + (e.name || 'Creatura') + '» aggiunta alla libreria ✔');
  return id;
}
hooks.libAdd = addEntry;
// «Salva nella libreria» dalla scheda di una pedina sulla mappa
hooks.libFromTok = async t => {
  try { await addEntry(Object.assign({}, t, { name: String(t.name || '').replace(/\s+\d+$/, ''), hidden: !!t.hidden, hd: '' })); }
  catch (er) { toast(errMsg(er), true); }
};

// PF di una copia: tirati con i dadi vita del modello, altrimenti i PF massimi
function rollHd(f) {
  let total = 0, ok = false;
  for (const m of String(f || '').replace(/\s/g, '').replace(/−/g, '-').matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    const sign = m[1] === '-' ? -1 : 1, t = m[2];
    if (t.includes('d')) {
      const [n, sd] = t.split('d').map(Number), arr = new Uint32Array(Math.min(100, n || 1));
      crypto.getRandomValues(arr); total += sign * arr.reduce((a, v) => a + (v % (sd || 1)) + 1, 0); ok = true;
    } else total += sign * Number(t);
  }
  return ok ? Math.max(1, total) : 0;
}
// crea sulla mappa una copia del modello nella casella data
async function placeCopy(e, cell) {
  const name = nextNames(e.name, 1)[0], hp = rollHd(e.hd) || e.maxHp || 0;
  const t = { name, color: e.color || '', x: cell.x, y: cell.y, size: e.size || 1, owner: '', hp, maxHp: hp, ca: e.ca ?? '', bars: [], hidden: e.hidden !== false, scene: S.scene, nv: !!e.nv };
  if (e.mon) t.mon = e.mon;
  if (e.img) { t.img = e.img; t.imgPath = e.imgPath || ''; }
  try { const [id] = await hooks.createTokens([t], 'Metti «' + name + '» sulla mappa'); select(id); }   // la scheda della copia prende il posto di quella del modello
  catch (er) { toast(errMsg(er), true); }
}

/* ---------- elenco ---------- */
function renderLib() {
  const box = $('llist'); if (!box) return;
  if (!isGm()) { box.innerHTML = ''; return; }
  box.innerHTML = '';
  const pbox = $('lpcs'); pbox.innerHTML = '';
  // intestazione «Libreria» (nell'HTML, con «＋ Nuova creatura»): un clic la riduce
  const head = $('libBox').querySelector('.lsec'), shut = secShut('lib');
  head.classList.toggle('shut', shut); head.title = shut ? 'Mostra' : 'Riduci'; head.querySelector('.lbl').textContent = 'Libreria' + (lib.length ? ' (' + lib.length + ')' : '');
  if (!shut) renderModels(box);
  // personaggi dei giocatori che sono in altre scene: trascinandoli si spostano qui
  const pcs = allRaw().filter(t => isPlayer(t.owner) && t.scene !== '*' && t.scene !== S.scene);
  if (pcs.length) {
    pbox.appendChild(secHead('pcs', 'Personaggi in altre scene (' + pcs.length + ')', renderLib));
    if (!secShut('pcs')) pcs.sort((a, b) => shownName(a).localeCompare(shownName(b))).forEach(t => {
      const d = item(t, ((S.scenes || []).find(s => s.id === t.scene) || {}).name || '');
      d.classList.add('pc'); d.title = 'Trascinalo sulla mappa (o ▶) per portarlo in questa scena';
      d.onpointerdown = ev => { if (!ev.target.closest('.lplay')) dragOntoMap(ev, t, cell => bring(t, cell)); };
      d.querySelector('.lplay').onclick = () => bring(t, freeCellNearCenter(t.size));
      pbox.appendChild(d);
    });
  }
  renderLibEd();
}
function renderModels(box) {
  // libreria, per cartelle (prima quelle con un nome, in ordine alfabetico; poi i modelli senza cartella)
  const groups = {};
  lib.forEach(e => (groups[e.folder || ''] = groups[e.folder || ''] || []).push(e));
  const names = Object.keys(groups).sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  names.forEach(f => {
    let host = box;
    if (f) {
      const h = document.createElement('div'); h.className = 'lfold' + (closed.has(f) ? ' shut' : '');
      h.innerHTML = '<span class="car">▾</span><span class="fn"></span><span class="meta"></span>';
      h.querySelector('.fn').textContent = '📁 ' + f; h.querySelector('.meta').textContent = groups[f].length;
      h.onclick = () => { if (closed.has(f)) closed.delete(f); else closed.add(f); renderLib(); };
      box.appendChild(h);
      if (closed.has(f)) return;
      host = document.createElement('div'); host.className = 'lin'; box.appendChild(host);
    }
    groups[f].sort((a, b) => a.name.localeCompare(b.name)).forEach(e => host.appendChild(libItem(e)));
  });
  if (!lib.length) { const p = document.createElement('p'); p.className = 'small muted thint'; p.textContent = 'La libreria è vuota: crea una creatura qui sopra o aggiungila dal Bestiario.'; box.appendChild(p); }
  else { const p = document.createElement('p'); p.className = 'small muted thint'; p.textContent = 'Trascina un modello sulla mappa (o ▶) per metterne una copia; clic per modificarlo.'; box.appendChild(p); }
}
hooks.renderLib = renderLib;
async function bring(t, cell) {
  try { await bringHere(t, cell.x, cell.y); select(t.id); toast('«' + shownName(t) + '» è in questa scena'); }
  catch (er) { toast(errMsg(er), true); }
}
function item(t, meta) {
  const d = document.createElement('div'); d.className = 'titem lit';
  d.innerHTML = '<span class="sw"></span><span class="n"></span><span class="meta"></span><button class="lplay" title="Metti sulla mappa, al centro della vista">▶</button>';
  d.querySelector('.sw').style.background = t.img ? 'center/cover url("' + t.img.replace(/"/g, '%22') + '")' : tokColor(t);
  d.querySelector('.n').textContent = shownName(t);
  d.querySelector('.meta').textContent = meta || '';
  return d;
}
function libItem(e) {
  const d = item(e, e.maxHp || e.hd ? (e.hd || e.maxHp) + ' PF' : '');
  d.dataset.id = e.id; if (open === e.id) d.classList.add('sel');
  d.onpointerdown = ev => { if (!ev.target.closest('.lplay')) dragOntoMap(ev, e, cell => placeCopy(e, cell)); };
  d.onclick = ev => { if (ev.target.closest('.lplay') || listDrag.justDropped) return; open = open === e.id ? null : e.id; if (open && S.selected) select(null); renderLib(); };
  d.querySelector('.lplay').onclick = () => placeCopy(e, freeCellNearCenter(e.size));
  return d;
}

/* ---------- modifica del modello ---------- */
function renderLibEd() {
  const ed = $('libEd'), e = !secShut('lib') && lib.find(x => x.id === open);
  if (!e) { ed.hidden = true; ed.dataset.id = ''; return; }
  if (ed.dataset.id === e.id && !ed.hidden && ed.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return;   // non disturbare mentre si scrive
  ed.hidden = false; ed.dataset.id = e.id;
  const folders = [...new Set(lib.map(x => x.folder).filter(Boolean))].sort();
  ed.innerHTML =
    '<div class="lhead">Modello della libreria<button class="btn" id="lClose" title="Chiudi">✕</button></div>' +
    '<div class="row"><label>Nome</label><input type="text" id="lName" maxlength="40"><input type="color" id="lColor" title="Colore del contorno"></div>' +
    '<div class="row imgRow"><label>Immagine</label><img class="thumb" id="lThumb" alt="" hidden>' +
    '<label class="btn" style="min-width:0;margin:0">🖼 Scegli…<input type="file" id="lImg" accept="image/*" hidden></label>' +
    '<button class="btn danger" id="lImgDel" title="Togli l\'immagine">✕</button></div>' +
    '<div class="row"><label>Taglia</label><select id="lSize"><option value="0.5">Minuscola (¼ di casella)</option><option value="1">Media/Piccola (1)</option><option value="2">Grande (2×2)</option><option value="3">Enorme (3×3)</option><option value="4">Mastodontica (4×4)</option></select></div>' +
    '<div class="row"><label>CA</label><input type="number" id="lCa" style="width:70px;flex:none"><label style="min-width:0">PF</label><input type="number" id="lHp" min="0" style="width:70px;flex:none"></div>' +
    '<div class="row"><label>Dadi vita</label><input type="text" id="lHd" maxlength="30" placeholder="es. 2d6 (vuoto: PF fissi)" title="Se compilato, i PF di ogni copia si tirano con questi dadi"></div>' +
    '<div class="row"><label>Cartella</label><input type="text" id="lFolder" maxlength="30" list="lFolders" placeholder="es. Cripta, PNG del villaggio"><datalist id="lFolders">' + folders.map(f => '<option value="' + esc(f) + '">').join('') + '</datalist></div>' +
    '<div class="row"><label style="min-width:0"><input type="checkbox" id="lNv"> Nome visibile ai giocatori</label></div>' +
    '<div class="row"><label style="min-width:0"><input type="checkbox" id="lHid"> Copie nascoste ai giocatori</label></div>' +
    '<div class="row"><button class="btn pri" id="lPlay" title="Mette una copia al centro della vista">▶ Sulla mappa</button>' +
    '<button class="btn danger" id="lDel" style="margin-left:auto" title="Elimina il modello; le copie già sulla mappa restano">🗑 Elimina dalla libreria</button></div>';
  const q = s => ed.querySelector(s);
  q('#lName').value = e.name; q('#lColor').value = tokColor(Object.assign({}, e, { owner: '' }));
  q('#lSize').value = String(e.size || 1); q('#lCa').value = e.ca ?? ''; q('#lHp').value = e.maxHp || 0; q('#lHd').value = e.hd || '';
  q('#lFolder').value = e.folder || ''; q('#lNv').checked = !!e.nv; q('#lHid').checked = e.hidden !== false;
  if (e.img) { q('#lThumb').src = e.img; q('#lThumb').hidden = false; }
  q('#lImgDel').hidden = !e.img;
  const set = async f => {
    Object.assign(e, f);
    try { await updateDoc(lref(e.id), f); } catch (er) { toast(errMsg(er), true); }
  };
  q('#lClose').onclick = () => { open = null; renderLib(); };
  q('#lName').onchange = ev => set({ name: ev.target.value.trim().slice(0, 40) || 'Creatura' });
  q('#lColor').onchange = ev => set({ color: ev.target.value });
  q('#lSize').onchange = ev => set({ size: Number(ev.target.value) });
  q('#lCa').onchange = ev => set({ ca: ev.target.value === '' ? '' : clamp(Math.round(Number(ev.target.value) || 0), 0, 50) });
  q('#lHp').onchange = ev => set({ maxHp: clamp(Math.round(Number(ev.target.value) || 0), 0, 9999) });
  q('#lHd').onchange = ev => set({ hd: ev.target.value.trim().slice(0, 30) });
  q('#lFolder').onchange = ev => set({ folder: ev.target.value.trim().slice(0, 30) });
  q('#lNv').onchange = ev => set({ nv: ev.target.checked });
  q('#lHid').onchange = ev => set({ hidden: ev.target.checked });
  q('#lImg').onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    const blob = await openCrop(file); if (!blob) return;
    try {
      toast('Caricamento dell\'immagine…');
      const old = e.imgPath, up = await uploadTokenImage(blob, false);
      await set(up); dropImage(old, e.id); ed.dataset.id = ''; renderLib();
    } catch (er) { toast(errMsg(er), true); }
  };
  q('#lImgDel').onclick = async () => { const old = e.imgPath; await set({ img: '', imgPath: '' }); dropImage(old, e.id); ed.dataset.id = ''; renderLib(); };
  q('#lPlay').onclick = () => placeCopy(e, freeCellNearCenter(e.size));
  q('#lDel').onclick = async ev => {
    if (!confirmInline(ev.currentTarget)) return;
    try {
      await deleteDoc(lref(e.id)); open = null;
      if (e.imgPath && !imgInUse(e.imgPath, e.id)) dropImage(e.imgPath, e.id);
      toast('«' + e.name + '» eliminata dalla libreria');
    } catch (er) { toast(errMsg(er), true); }
  };
}

$('libBox').querySelector('.lsec').onclick = e => { if (e.target.closest('button')) return; secToggle('lib'); renderLib(); };

// ＋ Nuova creatura: un modello vuoto nella libreria, aperto per la modifica
$('addTok').onclick = async () => {
  try {
    if (secShut('lib')) secToggle('lib');
    const id = await addEntry({ name: 'Creatura', size: 1, maxHp: 10, hidden: true, folder: (lib.find(x => x.id === open) || {}).folder || '' }, true);
    open = id; if (S.selected) select(null); renderLib();
    // il nome pronto da scrivere, ma non sul telefono (la tastiera aprirebbe il pannello a tutto schermo)
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => { const n = $('lName'); if (n) { n.focus(); n.select(); } }, 50);
  } catch (er) { toast(errMsg(er), true); }
};

// Le vecchie pedine «pronte» (fuori gioco, versione di prova) diventano modelli della libreria:
// uno per tipo (stessa creatura del bestiario o stesso nome senza numero), poi si eliminano
const migrating = new Set();
hooks.oldReady = async old => {
  if (!isGm()) return;
  const todo = old.filter(t => !migrating.has(t.id)); if (!todo.length) return;
  todo.forEach(t => migrating.add(t.id));
  const groups = {};
  todo.forEach(t => { const base = String(t.name || '').replace(/\s+\d+$/, ''), k = t.mon || base; (groups[k] = groups[k] || []).push(Object.assign({}, t, { name: base })); });
  try {
    const b = writeBatch(db);
    Object.values(groups).forEach(g => { const t = g[0]; b.set(lref(newId()), entryForm(Object.assign({}, t, { hidden: !!t.hidden, hd: '' }))); });
    todo.forEach(t => { b.delete(doc(db, 'tables', tid, 'gmTokens', t.id)); });
    await b.commit();
    toast('Le pedine pronte ora sono modelli nella libreria');
  } catch (er) { todo.forEach(t => migrating.delete(t.id)); }
};

on('membri', renderLib);
on('scena', renderLib);
on('selezione', () => { if (S.selected && open) { open = null; renderLib(); } });
