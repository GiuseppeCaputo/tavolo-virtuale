// Menu della pedina (tasto destro sulla pedina, in 2D e in 3D): un elenco di categorie; cliccandone una
// si apre accanto il suo sottomenu. Ci sono «Scheda del personaggio», «Condizioni», «Tiri contro la morte» e, per il Master, Duplica, Elimina e i comandi del gruppo;
// qui andranno le altre azioni rapide.
// Lo apre il Master su qualsiasi pedina, il giocatore solo sulla propria.
import { ic } from '../icone.js';
import { $, S, tid, isGm, hooks, toast, errMsg } from './stato.js';
import { db, doc, setDoc, serverTimestamp } from '../firebase.js';
import { renderCondEd, condList } from './condizioni.js';
import { renderDsEd, dsCount, deathRollResult } from './tirimorte.js';
import { roll } from './dadi.js';
import { lightRowHTML, bindLightRow } from './luci.js';

const menu = $('tokMenu'), sub = $('tokSub');
let curId = null, curSub = '';

// categorie del menu: etichetta, conteggio (facoltativo) e contenuto del sottomenu;
// oppure una voce «azione» (act) che fa subito qualcosa e chiude il menu; show = quando compare
// pedine scelte con «Seleziona» (0 se questa pedina non ne fa parte)
const selN = t => { const ids = hooks.selToks ? hooks.selToks() : []; return ids.length > 1 && ids.includes(t.id) ? ids.length : 0; };
// «Elimina 3 pedine», oppure «Elimina 4 elementi» se nella selezione ci sono anche oggetti
const selLabel = t => { if (!selN(t)) return ''; const n = hooks.selCount(); return n > selN(t) ? ' ' + n + ' elementi' : ' ' + n + ' pedine'; };
const groupN = t => t.grp ? S.tokens.filter(x => x.grp === t.grp).length : 0;
// la selezione è già esattamente un gruppo: niente «Raggruppa»
const sameGroup = t => { const ids = hooks.selToks(); return !!t.grp && groupN(t) === ids.length && ids.every(id => (S.tokens.find(x => x.id === id) || {}).grp === t.grp); };
// tiro salvezza contro la morte: d20 dal server (segreto se è spuntata la casella 🔒 dei dadi), poi il contatore si aggiorna da solo
async function deathRoll(t) {
  const r = await roll('1d20', ('Contro la morte · ' + t.name).slice(0, 40));
  const nat = r && r.parts && r.parts[0] && r.parts[0].dice && r.parts[0].dice[0] && r.parts[0].dice[0].r;
  if (!nat) return;
  const cur = S.tokens.find(x => x.id === t.id) || t, [f, msg] = deathRollResult(cur, nat);
  hooks.changeTok(t.id, f);
  toast('💀 ' + t.name + ' · ' + msg);
}
hooks.tiroMorte = deathRoll;
async function daiIspirazione(t) {
  if (t.st && t.st.ie) return toast((t.name || 'Il personaggio') + ' ha già l\'Ispirazione eroica');
  try {
    await setDoc(doc(db, 'tables', tid, 'doni', 'ie_' + t.id + '_' + Date.now().toString(36)), { to: t.owner, tok: t.id, char: t.char || null, kind: 'ie', gid: 'ie', item: {}, by: S.user.uid, at: serverTimestamp() });
    toast('Ispirazione eroica data a ' + (t.name || 'il personaggio'));
    if (hooks.chat) hooks.chat('Il Master dà l\'Ispirazione eroica a ' + (t.name || 'un personaggio'));
  } catch (er) { toast(errMsg(er), true); }
}   // la carta «Tira» a 0 PF nel proprio turno (plancia.js, zona «Da decidere»)
const CATS = [
  { id: 'sheet', label: ic('scheda') + ' Scheda del personaggio', show: t => !t.mon, act: t => hooks.openCharSheet && hooks.openCharSheet(t.id) },
  { id: 'conds', label: ic('benda') + ' Condizioni', count: t => condList(t).length, fill: (box, t) => renderCondEd(box, t, f => hooks.changeTok(t.id, f)) },
  { id: 'ds', label: ic('morto') + ' Tiri contro la morte', count: dsCount, fill: (box, t) => renderDsEd(box, t, f => hooks.changeTok(t.id, f), () => deathRoll(t)) },
  // luce e scurovisione (le sceglie il Master): come nella scheda della pedina
  { id: 'luce', label: ic('luce') + ' Luce e scurovisione', show: () => isGm(), count: t => (t.luce ? 1 : 0) + (t.scuro > 0 ? 1 : 0), fill: (box, t) => { box.innerHTML = lightRowHTML(); bindLightRow(box, t, f => hooks.changeTok(t.id, f)); } },
  // Duplica / Elimina: se la pedina fa parte di una selezione di più pedine, valgono per tutta la selezione
  // dare un oggetto del Compendio a un giocatore (compendio.js)
  { id: 'gift', label: ic('tesori') + ' Dai un oggetto…', show: t => isGm() && !!t.owner && S.members.some(m => m.id === t.owner && m.role === 'player'), act: t => hooks.giveTo && hooks.giveTo(t.id) },
  // Ispirazione eroica (blocco 9): arriva nella scheda del giocatore (doni.js, kind «ie»); la stella sulla pedina dice chi ce l'ha
  { id: 'ie', label: t => '★ ' + (t.st && t.st.ie ? 'Ha l\'Ispirazione eroica' : 'Dai l\'Ispirazione eroica'), show: t => isGm() && !!t.owner && S.members.some(m => m.id === t.owner && m.role === 'player'), act: t => daiIspirazione(t) },
  { id: 'dup', label: t => '⧉ Duplica' + selLabel(t), show: () => isGm(), act: t => hooks.dupTok && hooks.dupTok(t.id) },
  { id: 'del', label: t => ic('cestino') + ' Elimina' + selLabel(t), show: () => isGm(), act: t => hooks.delTok && hooks.delTok(t.id) },
  // gruppo: si scelgono le pedine con lo strumento «Seleziona», poi tasto destro su una di loro
  { id: 'grpMk', label: t => ic('gruppo') + ' Raggruppa le ' + selN(t) + ' pedine', show: t => isGm() && selN(t) >= 2 && !sameGroup(t), act: t => hooks.groupSel && hooks.groupSel(t.id) },
  { id: 'grpOut', label: ic('catene') + ' Togli dal gruppo', show: t => isGm() && groupN(t) >= 3, act: t => hooks.ungroupTok && hooks.ungroupTok(t.id) },
  { id: 'grpOff', label: t => ic('forbici') + ' Sciogli il gruppo (' + groupN(t) + ')', show: t => isGm() && groupN(t) >= 2, act: t => hooks.dissolveGrp && hooks.dissolveGrp(t.id) },
];

export function openTokMenu(id, clientX, clientY) {
  const t = S.tokens.find(x => x.id === id);
  if (!t || !(isGm() || t.owner === S.user.uid)) return;
  curId = id; curSub = '';
  renderMenu();
  sub.hidden = true;
  menu.hidden = false;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(clientX, window.innerWidth - r.width - 6)) + 'px';
  menu.style.top = Math.max(6, Math.min(clientY, window.innerHeight - r.height - 6)) + 'px';
}
export function closeTokMenu() { menu.hidden = true; sub.hidden = true; curId = null; curSub = ''; }
hooks.tokMenu = openTokMenu;

function renderMenu() {
  const t = S.tokens.find(x => x.id === curId);
  if (!t) return closeTokMenu();
  menu.innerHTML = '<div class="tmHead"></div>' + CATS.filter(c => !c.show || c.show(t)).map(c => {
    const n = c.count ? c.count(t) : 0, lb = typeof c.label === 'function' ? c.label(t) : c.label;
    return '<div class="tmItem' + (curSub === c.id ? ' on' : '') + '" data-cat="' + c.id + '">' + lb + (n ? ' <span class="tmCount">' + n + '</span>' : '') + (c.act ? '' : '<span class="tmArrow">▸</span>') + '</div>';
  }).join('');
  menu.querySelector('.tmHead').textContent = t.name;
  menu.querySelectorAll('.tmItem').forEach(it => it.onclick = () => {
    const c = CATS.find(x => x.id === it.dataset.cat);
    if (c && c.act) { const tt = S.tokens.find(x => x.id === curId); closeTokMenu(); if (tt) c.act(tt); return; }
    curSub = curSub === it.dataset.cat ? '' : it.dataset.cat;
    renderMenu(); renderSub();
  });
}
function renderSub() {
  const t = S.tokens.find(x => x.id === curId), cat = CATS.find(c => c.id === curSub);
  if (!t || !cat) { sub.hidden = true; return; }
  sub.innerHTML = '<div class="tmHead">' + (typeof cat.label === 'function' ? cat.label(t) : cat.label) + '</div><div class="tmSubBody"></div>';
  cat.fill(sub.querySelector('.tmSubBody'), t);
  sub.hidden = false;
  // accanto alla voce: a destra del menu, oppure a sinistra se non c'è spazio
  const item = menu.querySelector('.tmItem[data-cat="' + curSub + '"]'), mr = menu.getBoundingClientRect(), ir = item.getBoundingClientRect(), sr = sub.getBoundingClientRect();
  const left = mr.right + 4 + sr.width <= window.innerWidth - 6 ? mr.right + 4 : Math.max(6, mr.left - 4 - sr.width);
  sub.style.left = left + 'px';
  sub.style.top = Math.max(6, Math.min(ir.top - 6, window.innerHeight - sr.height - 6)) + 'px';
}
// si aggiorna se la pedina cambia (anche da un altro giocatore o dal Master)
export function refreshTokMenu() {
  if (menu.hidden || !curId) return;
  if (!S.tokens.some(x => x.id === curId)) return closeTokMenu();
  renderMenu();
  if (curSub && !(sub.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON')) {
    const top = sub.style.top, left = sub.style.left;
    renderSub(); sub.style.top = top; sub.style.left = left;
  }
}

document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !sub.contains(e.target)) closeTokMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeTokMenu(); });
[menu, sub].forEach(el => el.addEventListener('contextmenu', e => e.preventDefault()));
