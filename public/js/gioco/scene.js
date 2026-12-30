// Scene (solo Master): più mappe preparate in anticipo, ognuna con griglia, muri, oggetti, disegni e nebbia.
// I giocatori vedono solo la scena «in onda» (tables/{id}.active); il Master può lavorare su un'altra
// e poi mostrarla con «📢 Mostra ai giocatori». Qui c'è anche la conversione dei tavoli creati prima delle scene.
import { ic } from '../icone.js';
import { deleteTokenImage } from './immagini.js';
import { db, doc, collection, getDocs, updateDoc, writeBatch, storage, storageRef, deleteObject } from '../firebase.js';
import { $, S, tid, isGm, on, toast, errMsg, esc, confirmInline, hooks } from './stato.js';

// raccolte che appartengono a una scena
export const SCENE_COLS = ['board', 'lights', 'fog', 'walls', 'secretWalls', 'props', 'draws', 'pings', 'combat', 'combatGm', 'combatReq', 'rulers', 'terreno'];
const sref = (sid, ...p) => doc(db, 'tables', tid, 'scenes', sid, ...p);
const key = 'tv_scene_' + tid;
export const savedScene = () => { try { return sessionStorage.getItem(key); } catch (e) { return null; } };
export const saveScene = sid => { try { sessionStorage.setItem(key, sid); } catch (e) { } };

// scrive tante operazioni a blocchi (al massimo 500 per gruppo)
async function inBatches(ops) {
  for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit(); }
}

/* ---------- conversione: un tavolo di prima delle scene diventa «Scena 1» ---------- */
let migrating = false;
export async function migrate() {
  if (migrating || !isGm()) return;
  migrating = true;
  try {
    const sid = doc(collection(db, 'tables', tid, 'scenes')).id, ops = [];
    ops.push(b => b.set(sref(sid), { name: 'Scena 1', order: 0, createdAt: Date.now() }));
    const old = {};
    for (const c of ['board', 'walls', 'secretWalls', 'props', 'draws']) {
      old[c] = (await getDocs(collection(db, 'tables', tid, c))).docs;
      old[c].forEach(d => ops.push(b => b.set(sref(sid, c, d.id), d.data())));
    }
    for (const c of ['tokens', 'gmTokens']) {
      (await getDocs(collection(db, 'tables', tid, c))).docs.forEach(d => { if (!d.data().scene) ops.push(b => b.update(d.ref, { scene: sid })); });
    }
    await inBatches(ops);
    await updateDoc(doc(db, 'tables', tid), { active: sid });          // da qui i giocatori vedono la Scena 1
    const del = [];
    Object.values(old).forEach(list => list.forEach(d => del.push(b => b.delete(d.ref))));
    (await getDocs(collection(db, 'tables', tid, 'pings'))).docs.forEach(d => del.push(b => b.delete(d.ref)));
    await inBatches(del);
  } catch (er) { toast('Preparazione delle scene non riuscita: ' + errMsg(er), true); }
  migrating = false;
}

/* ---------- un'immagine di mappa si cancella dallo Storage solo se nessun'altra scena la usa ---------- */
export async function mapUsedElsewhere(path, exceptSid) {
  if (!path) return false;
  for (const sc of S.scenes) {
    if (sc.id === exceptSid) continue;
    const b = (await getDocs(collection(db, 'tables', tid, 'scenes', sc.id, 'board'))).docs[0];
    if (b && b.data().mapPath === path) return true;
  }
  return false;
}

/* ---------- interfaccia ---------- */
function render() {
  if (!isGm()) return;
  const sel = $('sceneSel'), active = S.table && S.table.active;
  sel.innerHTML = S.scenes.map(s => '<option value="' + esc(s.id) + '">' + (s.id === active ? '● ' : '') + esc(s.name) + '</option>').join('');
  sel.value = S.scene || '';
  const live = S.scene && S.scene === active;
  $('showBtn').classList.toggle('live', !!live);
  $('showBtn').innerHTML = ic('inonda') + (live ? ' In onda' : ' Mostra ai giocatori');
  $('sceneList').innerHTML = S.scenes.map(s => '<div class="scn' + (s.id === S.scene ? ' cur' : '') + '" data-id="' + esc(s.id) + '"><span class="n">' + esc(s.name) + '</span>' +
    (s.id === active ? '<span class="live">IN ONDA</span>' : '') + '</div>').join('');
  $('sceneList').querySelectorAll('.scn').forEach(d => d.onclick = () => go(d.dataset.id));
  const cur = S.scenes.find(s => s.id === S.scene);
  if (cur && document.activeElement !== $('renameScene')) $('renameScene').placeholder = 'Rinomina «' + cur.name + '»';
}
const go = sid => { if (sid && sid !== S.scene) hooks.switchScene(sid); };
$('sceneSel').onchange = e => go(e.target.value);
$('showBtn').onclick = async () => {
  if (!S.scene || S.scene === S.table.active) return;
  try { await updateDoc(doc(db, 'tables', tid), { active: S.scene }); toast('I giocatori ora vedono questa scena'); } catch (er) { toast(errMsg(er), true); }
};
$('addSceneBtn').onclick = async () => {
  const name = $('newSceneName').value.trim().slice(0, 40) || 'Scena ' + (S.scenes.length + 1);
  const sid = doc(collection(db, 'tables', tid, 'scenes')).id;
  const order = S.scenes.reduce((m, s) => Math.max(m, s.order || 0), 0) + 1;
  try {
    const b = writeBatch(db);
    b.set(sref(sid), { name, order, createdAt: Date.now() });
    if ($('copyMap').checked && S.board.mapUrl) {
      const bd = S.board;
      b.set(sref(sid, 'board', 'main'), { mapUrl: bd.mapUrl, mapPath: bd.mapPath || '', w: bd.w, h: bd.h, grid: bd.grid });
    }
    await b.commit();
    $('newSceneName').value = '';
    go(sid);
    toast('Scena creata: ora la stai preparando (i giocatori non la vedono)');
  } catch (er) { toast(errMsg(er), true); }
};
$('renameBtn').onclick = async () => {
  const n = $('renameScene').value.trim().slice(0, 40);
  if (!n || !S.scene) return;
  try { await updateDoc(sref(S.scene), { name: n }); $('renameScene').value = ''; } catch (er) { toast(errMsg(er), true); }
};
async function move(dir) {
  const i = S.scenes.findIndex(s => s.id === S.scene), j = i + dir;
  if (i < 0 || j < 0 || j >= S.scenes.length) return;
  const a = S.scenes[i], c = S.scenes[j];
  try { const b = writeBatch(db); b.update(sref(a.id), { order: c.order ?? j }); b.update(sref(c.id), { order: a.order ?? i }); await b.commit(); } catch (er) { toast(errMsg(er), true); }
}
$('sceneUp').onclick = () => move(-1);
$('sceneDown').onclick = () => move(1);
$('delScene').onclick = async e => {
  const sid = S.scene;
  if (!sid) return;
  if (sid === S.table.active) return toast('Non puoi eliminare la scena in onda: prima mostrane un\'altra', true);
  if (!confirmInline(e.currentTarget)) return;
  try {
    const ops = [];
    let mapPath = '';
    for (const c of SCENE_COLS) (await getDocs(collection(db, 'tables', tid, 'scenes', sid, c))).docs.forEach(d => {
      if (c === 'board') mapPath = d.data().mapPath || '';
      ops.push(b => b.delete(d.ref));
    });
    // le pedine di questa scena (non quelle presenti in tutte le scene); quelle dei giocatori si spostano
    const gone = [], kept = new Set();
    let moved = 0;          // immagini delle pedine eliminate / ancora usate da altre pedine
    for (const c of ['tokens', 'gmTokens']) (await getDocs(collection(db, 'tables', tid, c))).docs.forEach(d => {
      const v = d.data();
      if (v.scene === sid && v.owner && c === 'tokens') {      // pedina di un giocatore: non si perde, passa alla scena in onda
        ops.push(b => b.update(d.ref, { scene: S.table.active })); moved++;
        if (v.imgPath) kept.add(v.imgPath);
      } else if (v.scene === sid) { ops.push(b => b.delete(d.ref)); ops.push(b => b.delete(doc(db, 'tables', tid, 'tokenPriv', d.id))); if (v.imgPath) gone.push(v.imgPath); }
      else if (v.imgPath) kept.add(v.imgPath);
    });
    ops.push(b => b.delete(sref(sid)));
    hooks.switchScene(S.table.active);
    await inBatches(ops);
    if (mapPath && !(await mapUsedElsewhere(mapPath, sid))) deleteObject(storageRef(storage, mapPath)).catch(() => {});
    [...new Set(gone)].filter(p => !kept.has(p)).forEach(deleteTokenImage);
    toast('Scena eliminata' + (moved ? ' · ' + moved + (moved > 1 ? ' pedine dei giocatori spostate' : ' pedina di un giocatore spostata') + ' nella scena in onda' : ''));
  } catch (er) { toast(errMsg(er), true); }
};
on('scene', render);
on('scena', render);
on('tavolo', render);
