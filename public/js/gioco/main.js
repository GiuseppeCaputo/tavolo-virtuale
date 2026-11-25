// Tavolo virtuale – pagina di gioco. Questo file avvia tutto: controlla l'accesso,
// si mette in ascolto dei dati del tavolo su Firestore e avvisa i moduli quando cambiano.
import { auth, db, onAuthStateChanged, doc, collection, getDoc, onSnapshot, query, orderBy, limit, where } from '../firebase.js';
import { $, S, tid, DEFAULT_BOARD, isGm, emit, toast, errMsg } from './stato.js';
import './camera.js';
import './mappa.js';
import { setPubTokens, setPrivTokens, setHidTokens } from './pedine.js';
import { setRolls, setGmRolls } from './dadi.js';
import './menu.js';
import { setWallsData, setSecretsData } from './muri.js';
import { setPropsData } from './oggetti.js';
import { setDrawsData, setPingsData } from './disegni.js';
import './vista3d.js';

if (!tid) location.replace('index.html');
onAuthStateChanged(auth, async u => {
  if (!u) { location.replace('index.html'); return; }
  S.user = u;
  try {
    const me = await getDoc(doc(db, 'tables', tid, 'members', u.uid));
    if (!me.exists()) { $('loading').textContent = 'Non fai parte di questo tavolo.'; return; }
    S.role = me.data().role;
  } catch (e) { $('loading').textContent = 'Non puoi aprire questo tavolo.'; return; }
  document.querySelectorAll('.gmOnly').forEach(el => el.hidden = !isGm());
  $('viewport').classList.toggle('gmv', isGm());
  $('who').textContent = (isGm() ? '👑 Master' : '🎲 Giocatore') + ' · ' + (u.displayName || u.email);
  listen();
});

const leave = msg => { toast(msg, true); setTimeout(() => location.replace('index.html'), 1500); };
const fail = e => toast(errMsg(e), true);
function listen() {
  const T = (...p) => ['tables', tid, ...p];
  onSnapshot(doc(db, ...T()), s => {
    if (!s.exists()) return leave('Il tavolo è stato eliminato');
    S.table = s.data(); $('tableName').textContent = '⚔ ' + S.table.name; document.title = S.table.name + ' – Tavolo virtuale';
    emit('tavolo');
  }, () => location.replace('index.html'));
  onSnapshot(collection(db, ...T('members')), s => {
    S.members = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!S.members.find(m => m.id === S.user.uid)) leave('Non fai più parte di questo tavolo');
    emit('membri');
  }, () => {});
  onSnapshot(doc(db, ...T('board', 'main')), s => {
    const b = Object.assign({}, DEFAULT_BOARD, s.exists() ? s.data() : {});
    b.grid = Object.assign({}, DEFAULT_BOARD.grid, b.grid || {});
    S.board = b; $('loading').hidden = true;
    emit('mappa');
  }, fail);
  const docs = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  // pedine: parte pubblica per tutti; dati riservati del Master e del proprietario; pedine nascoste solo al Master
  onSnapshot(collection(db, ...T('tokens')), s => setPubTokens(docs(s)), fail);
  if (isGm()) {
    onSnapshot(collection(db, ...T('tokenPriv')), s => setPrivTokens(docs(s)), fail);
    onSnapshot(collection(db, ...T('gmTokens')), s => setHidTokens(docs(s)), fail);
  } else onSnapshot(query(collection(db, ...T('tokenPriv')), where('owner', '==', S.user.uid)), s => setPrivTokens(docs(s)), fail);
  onSnapshot(collection(db, ...T('draws')), s => setDrawsData(s.docs.map(d => ({ id: d.id, ...d.data() }))), fail);
  onSnapshot(collection(db, ...T('pings')), s => setPingsData(s.docs.map(d => ({ id: d.id, ...d.data() }))), fail);
  onSnapshot(collection(db, ...T('props')), s => setPropsData(s.docs.map(d => ({ id: d.id, ...d.data() }))), fail);
  onSnapshot(collection(db, ...T('walls')), s => setWallsData(s.docs.map(d => ({ id: d.id, ...d.data() }))), fail);
  if (isGm()) onSnapshot(collection(db, ...T('secretWalls')), s => {
    const m = {}; s.docs.forEach(d => { m[d.id] = d.data(); }); setSecretsData(m);
  }, fail);
  // tiri: quelli di tutti, più quelli segreti del Master (solo per lui)
  onSnapshot(query(collection(db, ...T('rolls')), orderBy('ts', 'desc'), limit(40)), s => setRolls(docs(s)), fail);
  if (isGm()) onSnapshot(query(collection(db, ...T('gmRolls')), orderBy('ts', 'desc'), limit(40)), s => setGmRolls(docs(s)), fail);
}

/* ---------- schede della barra laterale ---------- */
export function showPane(id) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.dataset.pane === id));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === id));
}
document.querySelectorAll('.tab').forEach(t => t.onclick = () => showPane(t.dataset.pane));
