// Note segrete del Master: un blocco note per tavolo in tables/{id}/gm/notes (le regole lo fanno
// leggere e scrivere solo al Master). Si salva da solo 1,5 s dopo l'ultima modifica e quando si esce dal campo.
import { db, doc, setDoc, onSnapshot } from '../firebase.js';
import { $, tid, isGm, toast, errMsg } from './stato.js';

const MAX = 100000;
const ref = () => doc(db, 'tables', tid, 'gm', 'notes');
let dirty = false, timer = null, saving = false;

export function startNotes() {
  if (!isGm()) return;
  // le note arrivano anche da un altro dispositivo del Master; non si sovrascrive mentre si scrive
  onSnapshot(ref(), s => {
    const text = s.exists() ? String(s.data().text || '') : '';
    if (!dirty && document.activeElement !== $('notes')) $('notes').value = text;
  }, () => {});
}
async function save() {
  clearTimeout(timer);
  if (saving) { timer = setTimeout(save, 500); return; }
  const text = $('notes').value;
  if (text.length > MAX) { $('notesState').textContent = 'Troppo lunghe: massimo ' + MAX.toLocaleString('it-IT') + ' caratteri'; return; }
  saving = true;
  try {
    await setDoc(ref(), { text, ts: Date.now() });
    if ($('notes').value === text) { dirty = false; $('notesState').textContent = 'Salvate ✔'; }
  } catch (er) { $('notesState').textContent = 'Non salvate'; toast(errMsg(er), true); }
  saving = false;
}
$('notes').addEventListener('input', () => {
  dirty = true; $('notesState').textContent = 'Modifiche non salvate…';
  clearTimeout(timer); timer = setTimeout(save, 1500);
});
$('notes').addEventListener('blur', () => { if (dirty) save(); });
window.addEventListener('beforeunload', e => { if (dirty) { save(); e.preventDefault(); } });
