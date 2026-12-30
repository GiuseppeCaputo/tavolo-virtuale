// Tavolo virtuale – pagina di gioco. Questo file avvia tutto: controlla l'accesso, si mette in ascolto
// dei dati del tavolo su Firestore e avvisa i moduli quando cambiano.
// I dati di mappa, muri, oggetti, disegni, ping e nebbia appartengono a una SCENA: il Master guarda la scena
// che sta preparando, i giocatori sempre quella «in onda» (tables/{id}.active). Cambiando scena ci si ricollega.
import { ic } from '../icone.js';
import { auth, db, onAuthStateChanged, doc, collection, getDoc, onSnapshot, query, orderBy, limit, where } from '../firebase.js';
import { $, S, tid, DEFAULT_BOARD, isGm, emit, toast, errMsg, hooks, sp, select, esc } from './stato.js';
import './camera.js';
import './mappa.js';
import { setPubTokens, setPrivTokens, setHidTokens } from './pedine.js';
import { setRolls, setGmRolls } from './dadi.js';
import './menu.js';
import { setWallsData, setSecretsData } from './muri.js';
import { setLightsData } from './luci.js';
import { setPropsData } from './oggetti.js';
import { setDrawsData, setPingsData } from './disegni.js';
import { setFogData, setSeenData } from './nebbia.js';
import { setTerrenoData } from './terreno.js';
import { migrate, savedScene, saveScene } from './scene.js';
import './vista3d.js';
import './costruisci3d.js';
import './bestiario.js';
import './compendio.js';
import './doni.js';
import { segnala } from '../attivita.js';
import { startLibrary } from './libreria.js';
import { startPresence } from './presenza.js';
import { startNotes } from './note.js';
import './combattimento.js';
import './righello.js';
import './copertura.js';
import './scheda.js';
import './plancia.js';
import './barramaster.js';
import './lotta.js';
import './effettiatempo.js';
import './opportunita.js';
import './annulla.js';
import './selezione.js';
import { startChat } from './chat.js';
import { startAttacchi } from './attacchi.js';
import { startRegole } from './regoleauto.js';
import { startHandouts } from './dispense.js';
import { startMusic } from './musica.js';
import { startDiary } from './diario.js';
import './impostazioni.js';
import { initSidePanel, initRail, initSideFull } from './pannello.js';

initSidePanel();
initRail();
initSideFull();

if (!tid) location.replace('index.html');
onAuthStateChanged(auth, async u => {
  if (!u) { location.replace('index.html'); return; }
  S.user = u;
  try {
    const me = await getDoc(doc(db, 'tables', tid, 'members', u.uid));
    if (!me.exists()) { $('loading').textContent = 'Non fai parte di questo tavolo.'; return; }
    S.role = me.data().role; S.myName = me.data().name;
  } catch (e) { $('loading').textContent = 'Non puoi aprire questo tavolo.'; return; }
  document.querySelectorAll('.gmOnly').forEach(el => el.hidden = !isGm());
  $('secretWho').textContent = isGm() ? '(lo vedi solo tu)' : '(lo vedete tu e il Master)';   // casella 🔒 dei tiri
  $('viewport').classList.toggle('gmv', isGm());
  listen();
  startPresence();
  startNotes();
});

const leave = msg => { toast(msg, true); setTimeout(() => location.replace('index.html'), 1500); };
const fail = e => toast(errMsg(e), true);
const docs = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const T = (...p) => ['tables', tid, ...p];

function listen() {
  onSnapshot(doc(db, ...T()), s => {
    if (!s.exists()) return leave('Il tavolo è stato eliminato');
    S.table = s.data(); if (!S.segnalato) { S.segnalato = true; segnala(S.user, { name: S.myName || S.user.displayName, where: 'tavolo', tid, tname: S.table.name }); }   // pagina Amministrazione
    $('tableName').innerHTML = ic('combattimento') + ' ' + esc(S.table.name); document.title = S.table.name + ' – Tavolo virtuale';
    const active = S.table.active;
    if (isGm()) {
      if (!active) { migrate(); return; }                         // tavolo di una versione precedente: diventa «Scena 1»
      if (!S.scene) switchScene(savedScene() || active);
    } else if (!active) {
      $('loading').hidden = false; $('loading').textContent = 'In attesa che il Master apra il tavolo…';
    } else if (active !== S.scene) {
      if (S.scene) toast('Il Master ha cambiato scena');
      switchScene(active);
    }
    emit('tavolo');
  }, () => location.replace('index.html'));
  onSnapshot(collection(db, ...T('members')), s => {
    S.members = docs(s);
    if (!S.members.find(m => m.id === S.user.uid)) leave('Non fai più parte di questo tavolo');
    emit('membri');
  }, () => {});
  if (isGm()) {
    onSnapshot(query(collection(db, ...T('scenes')), orderBy('order')), s => {
      S.scenes = docs(s);
      if (S.scene && S.scenes.length && !S.scenes.some(x => x.id === S.scene) && S.table && S.table.active) switchScene(S.table.active);
      emit('scene');
    }, fail);
    // il Master riceve le pedine di tutte le scene (pedine.js tiene quelle della scena che guarda)
    onSnapshot(collection(db, ...T('tokens')), s => setPubTokens(docs(s)), fail);
    onSnapshot(collection(db, ...T('tokenPriv')), s => setPrivTokens(docs(s)), fail);
    onSnapshot(collection(db, ...T('gmTokens')), s => setHidTokens(docs(s)), fail);
    startLibrary();
  } else onSnapshot(query(collection(db, ...T('tokenPriv')), where('owner', '==', S.user.uid)), s => setPrivTokens(docs(s)), fail);
  // tiri: quelli di tutti, più quelli segreti (il Master li vede tutti, il giocatore solo i suoi;
  // per lui niente ordinamento nella richiesta, così non serve un indice apposta: li ordina dadi.js)
  onSnapshot(query(collection(db, ...T('rolls')), orderBy('ts', 'desc'), limit(40)), s => setRolls(docs(s)), fail);
  if (isGm()) onSnapshot(query(collection(db, ...T('gmRolls')), orderBy('ts', 'desc'), limit(40)), s => setGmRolls(docs(s)), fail);
  else onSnapshot(query(collection(db, ...T('gmRolls')), where('by', '==', S.user.uid)), s => setGmRolls(docs(s)), fail);
  startChat();          // chat del tavolo e chat segrete
  startAttacchi();      // attacchi con la conferma del Master
  startRegole();        // regole automatiche facoltative del tavolo (Impostazioni → Regole)
  startHandouts();      // dispense
  startMusic();         // musica e suoni
  startDiary();         // diario delle sessioni
}

/* ---------- cambio di scena: ci si stacca dalla vecchia e ci si collega alla nuova ---------- */
let unsub = [];
export function switchScene(sid) {
  unsub.forEach(f => f()); unsub = [];
  S.scene = sid; S.fitted = false; S.selected = null;
  if (isGm()) saveScene(sid);
  // svuota subito ciò che si vedeva della scena precedente
  S.board = Object.assign({}, DEFAULT_BOARD);
  setWallsData([]); if (isGm()) setSecretsData({}); setPropsData([]); setDrawsData([]); setPingsData([], true); setLightsData([]);
  emit('scena');
  // per i giocatori, un errore qui è quasi sempre la scena appena tolta dall'onda: ci si ricollega da soli
  const sub = (ref, fn) => unsub.push(onSnapshot(ref, fn, isGm() ? fail : () => {}));
  sub(doc(db, ...sp('board', 'main')), s => {
    const b = Object.assign({}, DEFAULT_BOARD, s.exists() ? s.data() : {});
    b.grid = Object.assign({}, DEFAULT_BOARD.grid, b.grid || {});
    S.board = b; $('loading').hidden = true;
    emit('mappa');
  });
  sub(doc(db, ...sp('fog', 'main')), s => setFogData(s.exists() ? s.data() : null));
  sub(doc(db, ...sp('fog', 'seen')), s => setSeenData(s.exists() ? s.data() : null));
  sub(doc(db, ...sp('terreno', 'main')), s => setTerrenoData(s.exists() ? s.data() : null));
  sub(collection(db, ...sp('walls')), s => setWallsData(docs(s)));
  if (isGm()) sub(collection(db, ...sp('secretWalls')), s => { const m = {}; s.docs.forEach(d => { m[d.id] = d.data(); }); setSecretsData(m); });
  sub(collection(db, ...sp('props')), s => setPropsData(docs(s)));
  sub(collection(db, ...sp('draws')), s => setDrawsData(docs(s)));
  sub(collection(db, ...sp('pings')), s => setPingsData(docs(s)));
  sub(collection(db, ...sp('lights')), s => setLightsData(docs(s)));
  // i giocatori ricevono solo le pedine della scena in onda e quelle presenti in tutte le scene
  if (!isGm()) sub(query(collection(db, ...T('tokens')), where('scene', 'in', [sid, '*'])), s => setPubTokens(docs(s)));
}
hooks.switchScene = switchScene;

/* ---------- schede della barra laterale ---------- */
export function showPane(id) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.dataset.pane === id));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === id));
}
// aprendo la scheda Pedine (con un clic vero) si chiude la scheda dell'ultima pedina: si vede l'elenco intero
document.querySelectorAll('.tab').forEach(t => t.onclick = e => {
  if (e.isTrusted && t.dataset.pane === 'pTok' && !t.classList.contains('on') && S.selected) select(null);
  showPane(t.dataset.pane);
});
