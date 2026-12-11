// Segnale «sto usando l'app» per la pagina Amministrazione: ogni pagina aperta (home, tavolo, scheda personaggio)
// scrive ogni minuto in attivita/{uid} dove si trova l'utente e che dispositivo usa. Lo legge solo l'amministratore
// (regole di Firestore: isAdmin); ognuno scrive solo il proprio.
import { db, doc, setDoc, serverTimestamp } from './firebase.js';
import { VERSION } from './versione.js';

// UID degli amministratori (anche nelle regole di Firestore: tenerli uguali). Non è un segreto: senza le regole non apre niente
export const ADMIN = ['0CFIW3CrgYf5SarZ20jd1mJEPII3'];
export const isAdmin = u => !!u && ADMIN.includes(u.uid);

let timer = null, cur = null;
const since = Date.now();                  // inizio di questa visita (da quanto è collegato)
const visibile = () => document.visibilityState === 'visible';

// info = { name, where: 'home' | 'tavolo' | 'personaggio' | 'admin', tid?, tname? }
export function segnala(user, info) {
  cur = { user, info }; manda();
  if (timer) return;
  timer = setInterval(() => { if (visibile()) manda(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (visibile()) manda(); });
}
export function fermaSegnale() { clearInterval(timer); timer = null; cur = null; }

function manda() {
  if (!cur || !cur.user) return;
  const i = cur.info, d = {
    name: String(i.name || '?').slice(0, 40) || '?', at: serverTimestamp(), where: i.where, ver: VERSION, since,
    dev: matchMedia('(pointer: coarse)').matches ? 'telefono' : 'computer',
  };
  if (i.tid) { d.tid = String(i.tid).slice(0, 60); d.tname = String(i.tname || '').slice(0, 60); }
  setDoc(doc(db, 'attivita', cur.user.uid), d).catch(() => {});
}
