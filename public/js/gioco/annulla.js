// Annulla e ripeti per il Master: Ctrl+Z / Ctrl+Y (o Ctrl+Maiusc+Z), sul telefono ↶ ↷ nella colonna di icone.
// Ogni azione registrata ricorda, per ciascun documento che tocca, com'era prima e com'è dopo; annullare
// riscrive il «prima» (o elimina il documento, se prima non c'era), ripetere riscrive il «dopo».
// Le azioni sono solo quelle del Master in questo browser, divise per scena (si annulla nella scena aperta),
// al massimo 50 per scena; ricaricando la pagina si perdono. Tiri, chat e combattimento non si annullano.
//
// Uso: await undoable('Sposta pedina', [ref1, ref2…], async () => { …scritture… });
// Più modifiche di fila agli stessi documenti con la stessa etichetta (entro 2 s) diventano una sola azione.
import { db, getDoc, getDocFromCache, writeBatch } from '../firebase.js';
import { $, S, isGm, on, toast, errMsg, hooks, typing } from './stato.js';

const MAX = 50, MERGE_MS = 2000;
const undo = {}, redo = {};
const stack = (m, sc) => (m[sc] = m[sc] || []);
let busy = false, depth = 0;      // depth: un'azione dentro un'altra (incolla = pedine + oggetti) resta una sola

// il documento com'è adesso (dalla copia locale che Firestore tiene già per le pagine aperte; se manca, dal server)
async function read(r) {
  try { const s = await getDocFromCache(r); return s.exists() ? s.data() : null; }
  catch (e) { try { const s = await getDoc(r); return s.exists() ? s.data() : null; } catch (e2) { return null; } }
}
const readAll = refs => Promise.all(refs.map(read));

export async function undoable(label, refs, fn) {
  if (!isGm() || busy || depth || !refs.length) return fn();
  const sc = S.scene, before = await readAll(refs);
  let res;
  depth++;
  try { res = await fn(); } finally { depth--; }
  const after = await readAll(refs);
  const items = refs.map((r, i) => ({ r, before: before[i], after: after[i] }));
  if (items.every(it => JSON.stringify(it.before) === JSON.stringify(it.after))) return res;   // non è cambiato niente
  const u = stack(undo, sc), top = u[u.length - 1], key = refs.map(r => r.path).join('|');
  if (top && top.label === label && top.key === key && Date.now() - top.ts < MERGE_MS) {
    top.items.forEach((it, i) => { it.after = items[i].after; }); top.ts = Date.now();       // stessa azione che continua
  } else {
    u.push({ label, key, items, ts: Date.now() });
    if (u.length > MAX) u.shift();
  }
  redo[sc] = [];
  ui();
  return res;
}

async function apply(op, which) {
  const b = writeBatch(db);
  op.items.forEach(it => { const d = it[which]; if (d) b.set(it.r, d); else b.delete(it.r); });
  await b.commit();
}
export async function undoLast() {
  const u = stack(undo, S.scene), op = u.pop();
  if (!op) return toast('Niente da annullare');
  busy = true;
  try { await apply(op, 'before'); stack(redo, S.scene).push(op); toast('↶ Annullato: ' + op.label); }
  catch (e) { u.push(op); toast(errMsg(e), true); }
  finally { busy = false; ui(); if (hooks.afterUndo) hooks.afterUndo(); }
}
export async function redoLast() {
  const r = stack(redo, S.scene), op = r.pop();
  if (!op) return toast('Niente da ripetere');
  busy = true;
  try { await apply(op, 'after'); stack(undo, S.scene).push(op); toast('↷ Ripetuto: ' + op.label); }
  catch (e) { r.push(op); toast(errMsg(e), true); }
  finally { busy = false; ui(); if (hooks.afterUndo) hooks.afterUndo(); }
}
function ui() {
  const u = stack(undo, S.scene), r = stack(redo, S.scene);
  $('undoBtn').classList.toggle('dim', !u.length); $('redoBtn').classList.toggle('dim', !r.length);
  $('undoBtn').title = u.length ? 'Annulla: ' + u[u.length - 1].label + ' (Ctrl+Z)' : 'Niente da annullare';
  $('redoBtn').title = r.length ? 'Ripeti: ' + r[r.length - 1].label + ' (Ctrl+Y)' : 'Niente da ripetere';
}
hooks.undoUI = ui;
on('scena', ui);

window.addEventListener('keydown', e => {
  if (!isGm() || !(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (typing(e)) return;   // nei campi resta l'annulla del testo
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoLast(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoLast(); }
});
$('undoBtn').onclick = undoLast;
$('redoBtn').onclick = redoLast;
