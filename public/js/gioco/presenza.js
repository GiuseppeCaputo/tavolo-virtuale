// Chi è al tavolo e chi è in linea (pallino verde). Ogni browser aperto sul tavolo scrive ogni minuto
// l'ora in tables/{id}/presence/{uid}; è «in linea» chi si è fatto sentire negli ultimi 3 minuti.
// Chiudendo la pagina si prova a segnare subito l'uscita (non sempre il browser fa in tempo).
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, onSnapshot } from '../firebase.js';
import { $, S, tid, on, emit, userColor, esc } from './stato.js';

const BEAT = 60000, WINDOW = 180000;
let seen = {};
const me = () => doc(db, 'tables', tid, 'presence', S.user.uid);
const beat = (ts = Date.now()) => setDoc(me(), { ts }).catch(() => {});

export function startPresence() {
  beat();
  setInterval(() => { if (document.visibilityState === 'visible') beat(); }, BEAT);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat(); });
  window.addEventListener('pagehide', () => beat(Date.now() - WINDOW - 1000));   // subito «non collegato», ma resta l'ora (Amministrazione: ultima partita)
  onSnapshot(collection(db, 'tables', tid, 'presence'), s => {
    seen = {}; s.docs.forEach(d => { seen[d.id] = d.data().ts || 0; });
    emit('presenza');
  }, () => {});
  setInterval(render, 30000);           // chi smette di farsi sentire diventa grigio anche senza novità
}
export const isOnline = uid => uid === S.user.uid || Date.now() - (seen[uid] || 0) < WINDOW;

function render() {
  const box = $('people'); if (!box) return;
  const list = S.members.slice().sort((a, b) => (a.role === 'gm' ? 0 : 1) - (b.role === 'gm' ? 0 : 1) || String(a.name).localeCompare(String(b.name)));
  box.innerHTML = list.map(m => {
    const onl = isOnline(m.id);
    return '<span class="pp' + (onl ? ' on' : '') + '" title="' + esc(m.name) + (onl ? ' · in linea' : ' · non collegato') + '">' +
      '<i></i><b style="color:' + userColor(m.id) + '">' + (m.role === 'gm' ? ic('master') + ' ' : '') + esc(m.name) + '</b></span>';
  }).join('');
}
on('membri', render);
on('presenza', render);
