// Oggetti dati dal Master (compendio.js): il giocatore riceve in tables/{tavolo}/doni i documenti a lui destinati
// e li mette nella scheda del personaggio, poi li cancella. Lo fa una transazione: se il giocatore ha il tavolo aperto
// su più dispositivi, l'oggetto arriva una volta sola. Se ha la scheda aperta, l'oggetto entra anche lì (sennò il
// prossimo salvataggio della scheda aperta lo cancellerebbe).
//   kind 'dai'  item = l'oggetto da aggiungere allo zaino (gid lo lega alla consegna del Master)
//   kind 'id'   item = l'oggetto vero: sostituisce quello «non identificato» con lo stesso gid
//   kind 'img'  item = { img, imgPath | ik }: la nuova immagine scelta dal Master per l'oggetto con quel gid
//   kind 'ie'   l'Ispirazione eroica (blocco 9): s.insp = true
import { db, doc, collection, query, where, onSnapshot, runTransaction } from '../firebase.js';
import { S, tid, isGm, toast, errMsg, hooks, on } from './stato.js';
import { blankSheet } from './regole.js';

let unsub = null, busy = Promise.resolve();
const seen = new Set();

function apply(s, g) {
  s.inv = s.inv || { items: [], coins: {} }; s.inv.items = s.inv.items || [];
  const items = s.inv.items;
  if (g.kind === 'dai') {
    if (items.some(it => it.gid === g.gid || (it.dono && it.dono === g.gid))) return '';
    if (g.da) {                                     // da un altro giocatore: si somma a uno uguale che c'è già
      const same = items.find(it => it.n === g.item.n && (it.gid || '') === (g.item.gid || '') && !it.nonId && !g.item.nonId);
      if (same) { same.q = (Number(same.q) || 1) + (Number(g.item.q) || 1); same.dono = g.gid; }
      else items.push(Object.assign({}, g.item, { dono: g.gid, nuovo: true }));
      return g.da + ' ti ha dato: ' + g.item.n + (g.item.q > 1 ? ' ×' + g.item.q : '');
    }
    items.push(Object.assign({}, g.item));
    return 'Il Master ti ha dato: ' + g.item.n + (g.item.q > 1 ? ' ×' + g.item.q : '');
  }
  if (g.kind === 'ie') {                           // Ispirazione eroica dal Master (menu della pedina): una sola alla volta
    if (s.insp) return ' ';
    s.insp = true; return 'Il Master ti ha dato l\'Ispirazione eroica ★: dopo un tiro puoi ritirare il dado';
  }
  if (g.kind === 'img') {                          // il Master ha cambiato l'immagine dell'oggetto nel Compendio
    const its = items.filter(x => x.gid === g.gid); if (!its.length) return '';
    its.forEach(x => { delete x.img; delete x.imgPath; delete x.ik; Object.assign(x, g.item); });
    return ' ';                                     // cambiato, ma senza avviso
  }
  const it = items.find(x => x.gid === g.gid); if (!it) return '';
  const old = it.n;
  ['nonId', 'rar', 'mag', 'sint', 'img', 'imgPath', 'ik'].forEach(k => delete it[k]);
  Object.assign(it, g.item, { q: it.q, g: it.g || '', att: !!it.att, nuovo: true });
  // le caselle della plancia che puntavano al nome vecchio
  const eq = s.hud && s.hud.eq;
  if (eq) Object.keys(eq).forEach(k => { if (eq[k] === old) eq[k] = it.n; });
  return 'Oggetto identificato: ' + old + ' → ' + it.n;
}

async function take(d) {
  const g = d.data();
  // il collegamento al personaggio dell'account lo sa il Master; da un altro giocatore no: lo si legge dalla propria pedina
  const t = S.tokens.find(x => x.id === g.tok), ch = g.char && g.char.u ? g.char : t && t.char && t.char.u === S.user.uid ? t.char : null;
  const sref = ch ? doc(db, 'users', ch.u, 'chars', ch.c) : doc(db, 'tables', tid, 'sheets', g.tok);
  const msg = await runTransaction(db, async tx => {
    const gs = await tx.get(d.ref); if (!gs.exists()) return '';
    const ss = await tx.get(sref);
    const s = ss.exists() ? ss.data() : blankSheet((t && t.name) || 'Personaggio', S.user.uid);
    const m = apply(s, g);
    tx.set(sref, s); tx.delete(d.ref);
    return m;
  });
  if (msg) { if (hooks.sheetLocal) hooks.sheetLocal(sref.path, s => apply(s, g)); if (msg.trim()) toast(msg); }
}

function start() {
  if (unsub || !S.user || isGm()) return;
  unsub = onSnapshot(query(collection(db, 'tables', tid, 'doni'), where('to', '==', S.user.uid)), s => {
    s.docs.forEach(d => {
      if (seen.has(d.id)) return; seen.add(d.id);
      busy = busy.then(() => take(d)).catch(er => { seen.delete(d.id); toast(errMsg(er), true); });
    });
  }, () => {});
}
on('tavolo', start);
on('membri', start);
