// Pedine: dati, disegno sulla mappa, trascinamento con freccia e metri, elenco, scheda di modifica.
//
// Dove stanno i dati (così i segreti del Master restano segreti anche a chi curiosa nel database):
//   tokens/{id}     ciò che vedono tutti: nome, colore, posizione, taglia, proprietario, barre 👁,
//                   PF solo per le pedine dei giocatori e solo se non sono 🙈
//   tokenPriv/{id}  i dati completi (PF, barre anche 🙈, CA): li leggono il Master e il proprietario
//   gmTokens/{id}   le pedine nascoste ai giocatori, per intero: solo il Master
// Gruppo: grp = id del gruppo (il Master sceglie le pedine con «Seleziona», poi tasto destro → Raggruppa). Spostando una pedina si spostano tutte quelle
// del gruppo; lo muove il Master e ogni giocatore che ci ha una pedina sua. Taglia ½ = minuscola (¼ di casella):
// sta anche sulle mezze caselle, per esempio sull'angolo di una pedina più grande («in spalla», con un gruppo).
import { db, doc, collection, updateDoc, writeBatch, chiama } from '../firebase.js';
import { $, vp, S, tid, isGm, grid, on, emit, select, toast, errMsg, esc, confirmInline, memberName, initials, svgEl, hooks } from './stato.js';
import { toWorld, centerOn } from './camera.js';
import { onProp } from './oggetti.js';
import { undoable } from './annulla.js';
import { view, barRows, barsHTML, renderBarsEd, cleanBars } from './barre.js';
import { areaVisible, areaClear, fogOn } from './nebbia.js';
import { openCrop, uploadTokenImage, deleteTokenImage } from './immagini.js';
import { cleanConds, condIconsHTML } from './condizioni.js';
import { cleanDs, dsHTML } from './tirimorte.js';
import { openTokMenu, refreshTokMenu } from './menupedina.js';

export const groupOf = t => t && t.grp ? S.tokens.filter(o => o.grp === t.grp) : (t ? [t] : []);
export const canMove = t => isGm() || (!t.hidden && (t.owner === S.user.uid || (!!t.grp && groupOf(t).some(o => o.owner === S.user.uid && !o.hidden))));
const STEP = t => (t.size || 1) < 1 ? 0.5 : 1;            // le minuscole si fermano anche a metà casella
// a terra: PF a 0 (chi conosce i PF) oppure segnato nei dati pubblici
export const isDown = t => (t.maxHp > 0 && t.hp !== undefined && t.hp <= 0) || (!!t.down && !(t.maxHp > 0 && t.hp > 0));
const ref = (col, id) => doc(db, 'tables', tid, col, id);
const isPlayer = uid => !!uid && S.members.some(m => m.id === uid && m.role === 'player');
// Nome delle creature (mostri e PNG): nascosto ai giocatori finché il Master non spunta «Nome visibile ai
// giocatori» (nv). Il nome vero sta nei dati riservati; in quelli pubblici il nome è vuoto.
// colore del contorno: quello scelto dal Master, altrimenti verde per le pedine dei giocatori e rosso per le creature
// (il vecchio rosso scuro di prima conta come «non scelto»)
export const OLD_COLOR = '#7f1d1d', PG_COLOR = '#3fb950', MON_COLOR = '#d23b3b';
export const tokColor = t => (t && t.color && t.color !== OLD_COLOR) ? t.color : (t && isPlayer(t.owner) ? PG_COLOR : MON_COLOR);
export const nameHidden = t => !!t && !isPlayer(t.owner) && !t.nv;
export const shownName = t => (t && t.name) || 'Creatura';

/* ---------- dati ---------- */
let pub = {}, priv = {}, hid = {}, local = {};
let moving = {};          // spostamenti dei giocatori in attesa della conferma del server: id -> {x, y, t}
const loaded = { pub: false, priv: false, hid: false };
// le pedine «presenti in tutte le scene» (scene = '*') hanno una posizione per ogni scena (pos.{scena})
const at = p => p.scene === '*' && p.pos && p.pos[S.scene] ? p.pos[S.scene] : { x: p.x, y: p.y };
const inScene = p => !p.scene || p.scene === S.scene || p.scene === '*';
function merge() {
  const list = [];
  Object.values(pub).filter(inScene).forEach(p => {
    const pp = at(p), mv = moving[p.id];
    // la pedina resta dove l'ho lasciata finché il database non la mostra lì (niente salti indietro)
    if (mv && ((pp.x === mv.x && pp.y === mv.y) || Date.now() - mv.t > 15000)) delete moving[p.id];
    const t = Object.assign({}, p, pp, priv[p.id] || {}, local[p.id] || {}, moving[p.id] ? { x: moving[p.id].x, y: moving[p.id].y } : {});
    t.id = p.id; t.owner = p.owner || '';
    // giocatori: le pedine altrui nella nebbia non si mostrano (il Master le nasconde anche nei dati, vedi fogSync)
    if (!isGm() && t.owner !== S.user.uid && !areaVisible(t.x, t.y, t.size || 1)) return;
    list.push(t);
  });
  // pedine pronte ma non ancora in gioco (off): solo nell'elenco del Master, in qualsiasi scena; «hidden» qui vuol dire
  // «entrerà nascosta» (vis = entrerà visibile)
  const reserve = [];
  Object.values(hid).forEach(h => {
    if (h.off) reserve.push(Object.assign({}, h, { hidden: !h.vis }, local[h.id] || {}, { id: h.id, off: true }));
    else if (inScene(h)) list.push(Object.assign({}, h, at(h), { hidden: true }, local[h.id] || {}, { id: h.id }));
  });
  S.tokens = list; S.reserve = reserve;
  emit('pedine');
  if (isGm() && loaded.pub && loaded.priv && loaded.hid && S.members.length && !merge.migrated) { merge.migrated = true; migrate(); }
  if (isGm()) fogSync();
}
const byId = list => Object.fromEntries(list.map(d => [d.id, d]));
export function setPubTokens(list) { pub = byId(list); loaded.pub = true; merge(); }
export function setPrivTokens(list) { priv = byId(list); loaded.priv = true; merge(); }
export function setHidTokens(list) { hid = byId(list); loaded.hid = true; merge(); }
// pedine create prima di questa versione: PF e barre passano nei dati riservati
function migrate() {
  S.tokens.filter(t => !t.hidden && !priv[t.id]).forEach(t => save(t, false).catch(() => {}));
  // nomi delle creature: da questa versione sono nascosti ai giocatori finché il Master non li mostra
  S.tokens.filter(t => !t.hidden && priv[t.id] && nameHidden(t) && pub[t.id] && pub[t.id].name).forEach(t => save(t, false).catch(() => {}));
}

// come appare la pedina a tutti, e i suoi dati completi
function pubForm(t) {
  const hideName = nameHidden(t);
  // il giocatore salva la posizione com'è nel database (la cambia solo il server, anche quella del suo gruppo)
  const raw = !isGm() && pub[t.id] ? at(pub[t.id]) : t;
  const o = { name: hideName ? '' : t.name, color: (t.color && t.color !== OLD_COLOR) ? t.color : '', x: raw.x, y: raw.y, size: t.size || 1, owner: t.owner || '', scene: t.scene || S.scene };
  if (o.scene === '*') o.pos = Object.assign({}, t.pos, { [S.scene]: { x: raw.x, y: raw.y } });   // posizione in questa scena
  if (t.grp) o.grp = t.grp;                                    // gruppo: si muove insieme
  if (t.createdAt) o.createdAt = t.createdAt;
  if (!hideName && !isPlayer(t.owner)) o.nv = true;            // nome della creatura mostrato ai giocatori
  if (t.img) { o.img = t.img; o.imgPath = t.imgPath || ''; }   // immagine: la cambia solo il Master
  if (isPlayer(t.owner) && t.maxHp > 0) {
    if (t.hpHide) o.hpHide = true; else { o.hp = t.hp ?? 0; o.maxHp = t.maxHp; }
  }
  const vis = cleanBars(t.bars).filter(b => b.vis);
  if (vis.length) o.bars = vis;
  const cd = cleanConds(t.conds);
  if (Object.keys(cd).length) o.conds = cd;                    // condizioni visibili a tutti
  if (t.maxHp > 0 && (t.hp ?? 0) <= 0) o.down = true;          // a terra (0 PF): lo vedono tutti, anche per i mostri
  const ds = cleanDs(t.ds);
  if (ds) o.ds = ds;                                           // tiri contro la morte (contatore manuale)
  return o;
}
const privForm = t => {
  const o = { owner: t.owner || '', hp: t.hp ?? 0, maxHp: t.maxHp || 0, hpHide: !!t.hpHide, bars: cleanBars(t.bars) };
  if (nameHidden(t)) o.name = t.name;                 // nome vero della creatura: solo Master (e proprietario)
  if (t.ca !== undefined && t.ca !== '') o.ca = t.ca;
  if (t.mon) o.mon = String(t.mon).slice(0, 80);     // creatura del bestiario: la sa solo il Master
  const sc = cleanConds(t.scond);
  if (Object.keys(sc).length) o.scond = sc;           // condizioni segrete del Master
  return o;
};
const fullForm = t => Object.assign(pubForm(t), privForm(t), { hidden: true }, t.fogHidden ? { fogHidden: true } : {}, t.off ? { off: true, vis: !t.hidden } : {});
const anyTok = id => S.tokens.find(x => x.id === id) || (S.reserve || []).find(x => x.id === id);
// i documenti di una pedina (per l'annulla: tutti, perché nascondere/mostrare la sposta da uno all'altro)
export const tokRefs = id => ['tokens', 'tokenPriv', 'gmTokens'].map(c => ref(c, id));
// salva la pedina dove deve stare: nascosta (solo Master) oppure visibile (dati pubblici + riservati)
// rec: etichetta per l'annulla (niente = non si registra: migrazioni e nebbia automatica)
async function save(t, wasHidden, rec) {
  if (rec) return undoable(rec, tokRefs(t.id), () => save(t, wasHidden));
  const b = writeBatch(db);
  if (isGm() && (t.hidden || t.off)) {             // le pedine fuori gioco stanno sempre tra quelle del Master
    b.set(ref('gmTokens', t.id), fullForm(t)); b.delete(ref('tokens', t.id)); b.delete(ref('tokenPriv', t.id));
  } else {
    b.set(ref('tokens', t.id), pubForm(t)); b.set(ref('tokenPriv', t.id), privForm(t));
    if (wasHidden) b.delete(ref('gmTokens', t.id));
  }
  await b.commit();
}
// pedine nuove (bestiario): nascoste in gmTokens, oppure visibili (dati pubblici + riservati)
// (con l'annulla: un'unica azione «Aggiungi pedine»; restituisce gli id nuovi)
async function createTokens(list, label, given) {
  const ids = given || list.map(() => doc(collection(db, 'tables', tid, 'gmTokens')).id);
  await undoable(label || (list.length > 1 ? 'Aggiungi ' + list.length + ' pedine' : 'Aggiungi pedina'), list.length <= 60 ? ids.flatMap(tokRefs) : [], async () => {
    for (let i = 0; i < list.length; i += 150) {
      const b = writeBatch(db);
      list.slice(i, i + 150).forEach((t, j) => {
        const id = ids[i + j];
        if (t.hidden || t.off) b.set(ref('gmTokens', id), fullForm(t));
        else { b.set(ref('tokens', id), pubForm(t)); b.set(ref('tokenPriv', id), privForm(t)); }
      });
      await b.commit();
    }
  });
  return ids;
}
hooks.createTokens = createTokens;
// elimina pedine (anche la scheda del personaggio), come un'unica azione da annullare
export async function deleteTokens(ids) {
  const refs = ids.flatMap(id => tokRefs(id).concat([ref('sheets', id)]));
  await undoable(ids.length > 1 ? 'Elimina ' + ids.length + ' pedine' : 'Elimina pedina', refs, async () => {
    for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
  });
}
// toglie pedine dal campo: tornano tra le «Pronte (fuori gioco)» con tutti i loro dati, da rimettere in gioco con ▶
// (entreranno come sono ora: nascoste o visibili). Un gruppo rimasto con una sola pedina si scioglie.
export async function retireTokens(ids) {
  const toks = ids.map(id => S.tokens.find(t => t.id === id)).filter(Boolean); if (!toks.length) return;
  const gone = new Set(toks.map(t => t.id)), lone = [];
  toks.forEach(t => { const rest = groupOf(t).filter(o => !gone.has(o.id)); if (rest.length === 1 && !lone.includes(rest[0].id)) lone.push(rest[0].id); });
  await undoable(toks.length > 1 ? 'Togli dal campo ' + toks.length + ' pedine' : 'Togli dal campo «' + toks[0].name + '»', toks.flatMap(t => tokRefs(t.id)), async () => {
    for (let i = 0; i < toks.length; i += 120) {
      const b = writeBatch(db);
      toks.slice(i, i + 120).forEach(t => {
        const o = Object.assign({}, t, { off: true, grp: '' }); delete o.pos; delete local[t.id];
        b.set(ref('gmTokens', t.id), fullForm(o)); b.delete(ref('tokens', t.id)); b.delete(ref('tokenPriv', t.id));
      });
      await b.commit();
    }
  });
  lone.forEach(id => change(id, { grp: '' }));
}
hooks.retireTokens = retireTokens;
export { createTokens, pubForm, fullForm, privForm };
// sposta più pedine della stessa distanza in caselle (strumento Seleziona): scritture senza annulla, le registra chi chiama
export function moveTokensBy(ids, dc, dr) {
  const b = writeBatch(db);
  ids.forEach(id => {
    const t = S.tokens.find(x => x.id === id), r = rawOf(id); if (!t || !r) return;
    const p = stored(t), nx = Math.max(0, p.x + dc), ny = Math.max(0, p.y + dr);
    b.update(ref(t.hidden ? 'gmTokens' : 'tokens', id), r.scene === '*' ? { ['pos.' + S.scene]: { x: nx, y: ny } } : { x: nx, y: ny });
  });
  return b.commit();
}
export const tokPosRef = t => ref(t.hidden ? 'gmTokens' : 'tokens', t.id);

/* ---------- gruppi (solo Master: si scelgono le pedine con «Seleziona», poi tasto destro → Raggruppa) ---------- */
// scrive il campo grp di più pedine in un colpo solo, come un'unica azione da annullare
async function setGroups(map, label) {
  const ids = Object.keys(map).filter(id => S.tokens.some(t => t.id === id));
  if (!ids.length) return;
  await undoable(label, ids.flatMap(tokRefs), async () => {
    const b = writeBatch(db);
    ids.forEach(id => {
      const t = Object.assign({}, S.tokens.find(x => x.id === id), { grp: map[id] || '' });
      if (!t.grp) delete t.grp;
      if (t.hidden) b.set(ref('gmTokens', id), fullForm(t));
      else { b.set(ref('tokens', id), pubForm(t)); b.set(ref('tokenPriv', id), privForm(t)); }
    });
    await b.commit();
  });
}
// unisce le pedine in un gruppo nuovo; un vecchio gruppo che resta con una sola pedina si scioglie
export async function groupTokens(ids) {
  if (ids.length < 2) return;
  const gid = doc(collection(db, 'tables', tid, 'tokens')).id, map = {}, inNew = new Set(ids);
  ids.forEach(id => { map[id] = gid; });
  new Set(ids.map(id => (S.tokens.find(t => t.id === id) || {}).grp).filter(Boolean)).forEach(old => {
    const rest = S.tokens.filter(t => t.grp === old && !inNew.has(t.id));
    if (rest.length === 1) map[rest[0].id] = '';
  });
  await setGroups(map, 'Raggruppa ' + ids.length + ' pedine');
}
// toglie una pedina dal suo gruppo (se ne resta una sola, il gruppo si scioglie)
export async function ungroupToken(id) {
  const t = S.tokens.find(x => x.id === id); if (!t || !t.grp) return;
  const rest = groupOf(t).filter(o => o.id !== id), map = { [id]: '' };
  if (rest.length === 1) map[rest[0].id] = '';
  await setGroups(map, 'Togli dal gruppo');
}
export async function dissolveGroup(id) {
  const t = S.tokens.find(x => x.id === id); if (!t || !t.grp) return;
  const map = {}; groupOf(t).forEach(o => { map[o.id] = ''; });
  await setGroups(map, 'Sciogli il gruppo');
}
hooks.changeTok = (id, f) => change(id, f);
// modifica: subito a schermo, salvataggio dopo 0,4 s (più clic di fila = un solo salvataggio)
const timers = {};
// auto: modifica automatica (nebbia), che non va tra le azioni da annullare
const recFlag = {};
export function change(id, f, auto) {
  if (!anyTok(id)) return;
  local[id] = Object.assign({}, local[id], f);
  if (!auto) recFlag[id] = true;
  merge();
  clearTimeout(timers[id]);
  timers[id] = setTimeout(async () => {
    const mine = local[id], t = anyTok(id), rec = recFlag[id];
    delete recFlag[id];
    if (!t) return;
    try { await save(t, !!hid[id], rec ? 'Modifica «' + t.name + '»' : ''); } catch (er) { toast(errMsg(er), true); }   // !!hid[id]: era nascosta, va tolta da gmTokens
    if (local[id] === mine) { delete local[id]; merge(); }
  }, f.hidden !== undefined ? 0 : 400);
}
// Nebbia (solo Master): i mostri e i PNG coperti del tutto dalla nebbia diventano nascosti ai giocatori
// (fogHidden), e tornano visibili quando il Master rivela la loro zona. Le pedine dei giocatori non si toccano.
function fogSync() {
  if (!S.fogLoaded || !loaded.pub || !loaded.hid || !S.members.length) return;
  S.tokens.forEach(t => {
    if (isPlayer(t.owner) || t.scene === '*' || local[t.id]) return;
    const vis = areaVisible(t.x, t.y, t.size || 1);
    if (!t.hidden && fogOn() && !vis) change(t.id, { hidden: true, fogHidden: true }, true);
    else if (t.hidden && t.fogHidden && vis) change(t.id, { hidden: false, fogHidden: false }, true);
  });
}
// Il Master sposta direttamente; il giocatore chiede al server (funzione «muovi»), che controlla
// che la pedina sia sua (o del suo gruppo) e che nelle caselle non ci siano oggetti o nebbia.
// Con un gruppo si spostano tutte le pedine della stessa distanza (a caselle intere se ce n'è una normale);
// solo = il Master sposta solo quella pedina (Ctrl mentre trascina), per sistemare il gruppo.
const rawOf = id => pub[id] || hid[id];
const stored = t => { const r = rawOf(t.id); return r ? at(r) : { x: t.x, y: t.y }; };
export async function moveTo(t, x, y, solo) {
  const list = solo ? [t] : groupOf(S.tokens.find(o => o.id === t.id) || t);
  const from = stored(t);
  let dx = x - from.x, dy = y - from.y;
  if (list.length > 1 && list.some(m => (m.size || 1) >= 1)) { dx = Math.round(dx); dy = Math.round(dy); }
  if (isGm()) {
    return undoable(list.length > 1 ? 'Sposta gruppo' : 'Sposta «' + t.name + '»', list.map(m => ref(m.hidden ? 'gmTokens' : 'tokens', m.id)), () => {
      const b = writeBatch(db);
      list.forEach(m => {
        const r = rawOf(m.id) || m, p = stored(m), nx = p.x + dx, ny = p.y + dy;
        b.update(ref(m.hidden ? 'gmTokens' : 'tokens', m.id), r.scene === '*' ? { ['pos.' + S.scene]: { x: nx, y: ny } } : { x: nx, y: ny });
      });
      return b.commit();
    });
  }
  const mv = {};
  list.forEach(m => { const p = stored(m); mv[m.id] = moving[m.id] = { x: p.x + dx, y: p.y + dy, t: Date.now() }; });
  merge();
  try { await chiama('muovi', { tid, id: t.id, x: from.x + dx, y: from.y + dy }); }
  catch (er) { Object.keys(mv).forEach(id => { if (moving[id] === mv[id]) delete moving[id]; }); merge(); throw er; }
}

export function renderTokens() {
  const layer = $('tokens'), g = grid(), ids = new Set();
  S.tokens.forEach(t => {
    ids.add(t.id);
    let el = layer.querySelector('[data-id="' + t.id + '"]');
    if (!el) {
      el = document.createElement('div'); el.className = 'token'; el.dataset.id = t.id;
      el.innerHTML = '<img class="face" alt="" hidden draggable="false"><span class="ini"></span><span class="nm"></span><span class="eye" title="Nascosta ai giocatori">👁‍🗨</span><span class="grpMark">🔗</span><span class="bars"></span><span class="conds"></span><span class="ds"></span>';
      el.addEventListener('pointerdown', tokenDown);
      el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openTokMenu(el.dataset.id, e.clientX, e.clientY); });
      layer.appendChild(el);
    }
    if (el.classList.contains('dragging')) return;
    const s = (t.size || 1) * g.size;
    el.style.left = (g.ox + t.x * g.size) + 'px'; el.style.top = (g.oy + t.y * g.size) + 'px';
    el.style.width = el.style.height = s + 'px';
    el.style.borderColor = tokColor(t);
    el.style.fontSize = Math.max(10, s * .36) + 'px';
    el.querySelector('.ini').textContent = t.name ? initials(t.name) : '?';
    const face = el.querySelector('.face');
    if (face.dataset.src !== (t.img || '')) {
      face.dataset.src = t.img || '';
      if (t.img) { face.onerror = () => { face.hidden = true; el.classList.remove('hasImg'); }; face.src = t.img; face.hidden = false; }
      else { face.removeAttribute('src'); face.hidden = true; }
      el.classList.toggle('hasImg', !!t.img);
    }
    const nm = el.querySelector('.nm'), nh = isGm() && nameHidden(t);
    nm.textContent = t.name; nm.hidden = !t.name;
    nm.classList.toggle('nh', nh);                                 // Master: nome che i giocatori non vedono
    const gr = groupOf(t).filter(o => o.id !== t.id);
    el.title = shownName(t) + (nh ? ' · nome nascosto ai giocatori' : '') + (t.owner ? ' · ' + memberName(t.owner) : '') + (t.hidden ? ' · nascosta ai giocatori' : '') +
      (gr.length ? ' · in gruppo con ' + gr.map(shownName).join(', ') : '');
    // etichetta con PF e barre (nome e valori); «Barre sopra le pedine» la nasconde
    const rows = barRows(t), bEl = el.querySelector('.bars');
    const bk = view.bars && rows.length ? JSON.stringify([rows, g.size, s]) : '';
    if (bEl.dataset.k !== bk) {
      bEl.dataset.k = bk;
      bEl.style.fontSize = Math.max(5, g.size * .13) + 'px';      // piccole: si leggono avvicinando lo zoom
      bEl.style.width = Math.max(s * 1.15, g.size * 1.35) + 'px';
      bEl.innerHTML = bk ? barsHTML(rows) : '';
    }
    // condizioni: icone piccole sul bordo in basso della pedina
    const cEl = el.querySelector('.conds'), ck = condIconsHTML(t, 4) + '|' + s;
    if (cEl.dataset.k !== ck) { cEl.dataset.k = ck; cEl.innerHTML = condIconsHTML(t, 4); cEl.style.fontSize = Math.max(7, g.size * .22) + 'px'; }
    // tiri contro la morte: pallini sotto le condizioni
    const dEl = el.querySelector('.ds'), dk = dsHTML(t) + '|' + s;
    if (dEl.dataset.k !== dk) { dEl.dataset.k = dk; dEl.innerHTML = dsHTML(t); dEl.style.fontSize = Math.max(8, g.size * .22) + 'px'; }
    el.classList.toggle('turn', !!(S.turnToks && S.turnToks.has(t.id)));
    el.classList.toggle('down', isDown(t));   // di turno nel combattimento
    el.querySelector('.eye').hidden = !t.hidden;
    const gm = groupOf(t);
    el.querySelector('.grpMark').hidden = gm.length < 2;
    el.classList.toggle('tiny', (t.size || 1) < 1);
    el.classList.toggle('msel', !!(hooks.isMsel && hooks.isMsel('tok', t.id)));   // selezione multipla
    el.classList.toggle('hiddenTok', !!t.hidden);
    el.classList.toggle('mine', canMove(t));
    el.classList.toggle('sel', S.selected === t.id);
  });
  layer.querySelectorAll('.token').forEach(el => { if (!ids.has(el.dataset.id)) el.remove(); });
  // la selezione resta anche se la pedina sparisce per un attimo (per esempio mentre diventa nascosta);
  // se viene eliminata, la scheda si chiude da sola perché la pedina non c'è più
}

/* ---------- trascinamento ---------- */
let drag = null;
// il pizzico con due dita (camera.js) annulla il trascinamento: la pedina torna dov'era
hooks.cancelTokDrag = () => {
  if (!drag) return;
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  drag.el.classList.remove('dragging', 'blocked'); drag.others.forEach(o => o.el.classList.remove('dragging'));
  drag = null; document.body.classList.remove('noSel'); renderTokens();
};
function tokenDown(e) {
  if (e.button !== 0 || S.tool !== 'move' || S.pinching) return;      // con gli altri strumenti il clic passa alla mappa
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, t = S.tokens.find(x => x.id === el.dataset.id);
  if (!t) return;
  const solo = isGm() && (e.ctrlKey || e.metaKey);
  // pedina che fa parte di una selezione multipla: si trascina tutta la selezione
  if (!solo && hooks.selDrag && hooks.selDrag(e, t.id, () => select(t.id))) return;
  select(t.id);
  if (!canMove(t)) return;
  const w = toWorld(e);
  // il gruppo si trascina insieme (Ctrl per il Master: solo questa pedina)
  const others = (solo ? [] : groupOf(t).filter(o => o.id !== t.id)).map(o => {
    const oe = $('tokens').querySelector('[data-id="' + o.id + '"]');
    return oe && { t: o, el: oe, left: parseFloat(oe.style.left), top: parseFloat(oe.style.top) };
  }).filter(Boolean);
  drag = { id: t.id, el, sx: w.x, sy: w.y, left: parseFloat(el.style.left), top: parseFloat(el.style.top), moved: false, fx: t.x, fy: t.y, size: t.size || 1, color: tokColor(t), step: STEP(t), solo, others };
  if (others.some(o => (o.t.size || 1) >= 1)) drag.step = 1;
  window.addEventListener('pointermove', dragMove);
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragEnd);
}
function dragMove(e) {
  if (!drag) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return dragEnd();
  const p = toWorld(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
  if (!drag.moved) { if ((Math.abs(dx) + Math.abs(dy)) * S.cam.z < 5) return; drag.moved = true; document.body.classList.add('noSel'); drag.el.classList.add('dragging'); drag.others.forEach(o => o.el.classList.add('dragging')); }
  drag.el.style.left = (drag.left + dx) + 'px'; drag.el.style.top = (drag.top + dy) + 'px';
  const [cx, cy] = snap(drag, dx, dy);
  const ddx = cx - drag.fx, ddy = cy - drag.fy;
  // il resto del gruppo segue il dito esattamente come la pedina trascinata (al rilascio tutti cadono sulla stessa casella di scarto)
  drag.others.forEach(o => { o.el.style.left = (o.left + dx) + 'px'; o.el.style.top = (o.top + dy) + 'px'; });
  // per i giocatori: casella con un oggetto o nella nebbia = pedina e freccia rosse (al rilascio la pedina torna indietro)
  const bad = (x, y, sz) => onProp(x, y, sz) || !areaClear(x, y, sz);
  const blocked = !isGm() && (bad(cx, cy, drag.size) || drag.others.some(o => bad(o.t.x + ddx, o.t.y + ddy, o.t.size || 1)));
  drag.el.classList.toggle('blocked', blocked);
  if (isGm()) $('side').classList.toggle('dropOut', overSide(e));     // sopra il pannello: rilasciando torna tra le pronte
  drawArrow(drag.fx, drag.fy, cx, cy, drag.size, blocked ? '#e5534b' : drag.color);
}
// casella (o mezza casella per le minuscole) dove cade la pedina trascinata di dx, dy pixel
function snap(d, dx, dy) {
  const g = grid(), q = v => Math.max(0, Math.round(v / d.step) * d.step);
  if (d.step === 1 && d.size < 1) return [d.fx + Math.round(dx / g.size), d.fy + Math.round(dy / g.size)].map(v => Math.max(0, v));   // minuscola in un gruppo: a caselle intere
  return [q((d.left + dx - g.ox) / g.size), q((d.top + dy - g.oy) / g.size)];
}
// il puntatore è sopra il pannello laterale (elenco delle pedine…)?
const overSide = e => { const el = e && document.elementFromPoint(e.clientX, e.clientY); return !!(el && el.closest('#side')); };
async function dragEnd(e) {
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  const d = drag; drag = null; $('side').classList.remove('dropOut'); document.body.classList.remove('noSel');
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  if (!d) return;
  d.el.classList.remove('dragging', 'blocked');
  d.others.forEach(o => o.el.classList.remove('dragging'));
  if (!d.moved) return renderTokens();
  // Master: pedina lasciata sul pannello laterale = togli dal campo (con il suo gruppo, se si trascinava insieme)
  if (isGm() && e && e.type === 'pointerup' && overSide(e)) {
    renderTokens();
    try { await retireTokens([d.id].concat(d.others.map(o => o.t.id))); toast('Tornata tra le pedine pronte (Ctrl+Z per annullare)'); } catch (er) { toast(errMsg(er), true); }
    return;
  }
  const [x, y] = snap(d, parseFloat(d.el.style.left) - d.left, parseFloat(d.el.style.top) - d.top);
  const t = S.tokens.find(k => k.id === d.id);
  if (t && !isGm()) {
    const ddx = x - d.fx, ddy = y - d.fy, all = [{ x, y, sz: t.size || 1 }].concat(d.others.map(o => ({ x: o.t.x + ddx, y: o.t.y + ddy, sz: o.t.size || 1 })));
    if (all.some(a => onProp(a.x, a.y, a.sz))) { renderTokens(); return toast('In quella casella c\'è un oggetto', true); }
    if (all.some(a => !areaClear(a.x, a.y, a.sz))) { renderTokens(); return toast('Lì c\'è la nebbia: non puoi andarci', true); }
  }
  if (t && isGm()) { const ddx = x - d.fx, ddy = y - d.fy; d.others.forEach(o => { const ot = S.tokens.find(k => k.id === o.t.id); if (ot) { ot.x += ddx; ot.y += ddy; } }); }
  if (t) { t.x = x; t.y = y; }
  renderTokens();
  // Firestore mostra subito la modifica qui e la invia agli altri; se viene rifiutata, torna indietro da sola
  try { await moveTo(t || { id: d.id }, x, y, d.solo); }
  catch (er) { toast(er.message || errMsg(er), true); }
}
// freccia di movimento (visibile solo a chi trascina). Regola 2024: ogni casella costa 1,5 m, anche in diagonale
function drawArrow(fx, fy, tx, ty, size, color) {
  const sv = $('arrows'); sv.querySelectorAll('.live').forEach(x => x.remove());
  if (fx === tx && fy === ty) return;
  const g = grid(), half = (size || 1) / 2;
  const x1 = g.ox + (fx + half) * g.size, y1 = g.oy + (fy + half) * g.size;
  let x2 = g.ox + (tx + half) * g.size, y2 = g.oy + (ty + half) * g.size;
  const ang = Math.atan2(y2 - y1, x2 - x1); x2 -= Math.cos(ang) * half * g.size; y2 -= Math.sin(ang) * half * g.size;
  const w = Math.max(3, g.size * .09), head = Math.max(12, g.size * .38);
  const grp = svgEl(sv, 'g', { class: 'live' });
  const ex = x2 - Math.cos(ang) * head * .9, ey = y2 - Math.sin(ang) * head * .9;
  svgEl(grp, 'line', { x1, y1, x2: ex, y2: ey, stroke: '#000', 'stroke-width': w + 3, 'stroke-linecap': 'round', opacity: .55 });
  svgEl(grp, 'line', { x1, y1, x2: ex, y2: ey, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-dasharray': (w * 3) + ' ' + (w * 1.6) });
  svgEl(grp, 'polygon', { points: [[x2, y2], [x2 - Math.cos(ang - .45) * head, y2 - Math.sin(ang - .45) * head], [x2 - Math.cos(ang + .45) * head, y2 - Math.sin(ang + .45) * head]].map(p => p.join(',')).join(' '), fill: color, stroke: '#000', 'stroke-width': 1.5 });
  const label = (Math.max(Math.abs(tx - fx), Math.abs(ty - fy)) * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m';
  const fs = Math.max(13, g.size * .34), mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - fs * .9, tw = label.length * fs * .58 + fs * .9;
  svgEl(grp, 'rect', { x: mx - tw / 2, y: my - fs * .85, width: tw, height: fs * 1.45, rx: fs * .5, fill: 'rgba(15,12,8,.88)', stroke: color, 'stroke-width': 2 });
  svgEl(grp, 'text', { x: mx, y: my + fs * .12, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': fs, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = label;
}

/* ---------- elenco e scheda della pedina ---------- */
// Elenco: pronte (fuori gioco) e in gioco. La scheda della pedina scelta (#editor) si apre subito sotto di lei:
// l'elemento #editor resta fermo dentro l'elenco e le righe si mettono prima e dopo (spostarlo farebbe perdere il cursore)
function renderTokList() {
  const box = $('tlist'), ed = $('editor');
  if (ed.parentNode !== box) box.appendChild(ed);
  [...box.children].forEach(c => { if (c !== ed) c.remove(); });
  const sorted = list => list.slice().sort((a, b) => (a.owner ? 0 : 1) - (b.owner ? 0 : 1) || shownName(a).localeCompare(shownName(b)));
  const nodes = []; let selAt = -1;
  const item = t => {
    const d = document.createElement('div'); d.className = 'titem' + (S.selected === t.id ? ' sel' : '') + (t.off ? ' off' : '');
    d.innerHTML = (t.off ? '<span class="tpause" title="Fuori gioco">⏸</span>' : '') + '<span class="sw"></span><span class="n"></span>';
    d.querySelector('.sw').style.background = t.img ? 'center/cover url("' + t.img.replace(/"/g, '%22') + '")' : tokColor(t);
    d.querySelector('.n').textContent = shownName(t);
    d.onclick = () => { if (listDrag.justDropped) return; select(t.id); };   // solo la scheda: la mappa resta dov'è
    if (t.off) d.addEventListener('pointerdown', e => listDown(e, t));
    if (S.selected === t.id) selAt = nodes.length;
    nodes.push(d);
  };
  const add = (cls, text, tag) => { const h = document.createElement(tag || 'div'); h.className = cls; h.textContent = text; nodes.push(h); };
  const res = isGm() ? S.reserve || [] : [];
  if (res.length) {
    add('tsec', 'Pronte (fuori gioco)');
    add('small muted thint', 'Trascinale sulla mappa per metterle in gioco (o «▶ In gioco» nella loro scheda); trascina una pedina dalla mappa qui per toglierla dal campo.', 'p');
    sorted(res).forEach(item);
  }
  if (res.length && S.tokens.length) add('tsec', 'In gioco');
  sorted(S.tokens).forEach(item);
  if (!S.tokens.length && !res.length) add('small muted', isGm() ? 'Nessuna pedina: creane una con il pulsante qui sopra.' : 'Il Master non ha ancora messo pedine.', 'p');
  // righe fino alla pedina scelta prima della scheda, le altre dopo (senza scelta la scheda è nascosta, in fondo)
  nodes.forEach((n, k) => { if (selAt >= 0 && k <= selAt) box.insertBefore(n, ed); else box.appendChild(n); });
}
let editing = false;
function renderEditor() {
  const ed = $('editor'), t = anyTok(S.selected);
  if (editing && t && ed.dataset.id === t.id) return;
  if (!t) { if (ed.dataset.id && ed.dataset.id === S.selected && !ed.hidden) return; ed.hidden = true; ed.dataset.id = ''; return; }   // sparita per un attimo: la scheda resta
  if (!isGm() && t.owner !== S.user.uid) { ed.hidden = true; ed.dataset.id = ''; return; }
  ed.hidden = false;
  if (ed.dataset.id === t.id && ed.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return;   // non disturbare mentre si scrive
  ed.dataset.id = t.id;
  // modifica fatta dalla scheda stessa: la scheda già mostra il valore nuovo, non va ridisegnata (perderebbe il cursore,
  // per esempio passando dal nome al campo dopo con Tab)
  const set = f => { editing = true; try { change(t.id, f); } finally { editing = false; } };
  if (!isGm()) {
    ed.innerHTML = '<h3 style="margin-top:0"></h3><div id="barsEd"></div><p class="small muted">Condizioni: tasto destro sulla pedina.</p>';
    ed.querySelector('h3').textContent = t.name;
  } else {
    const opts = '<option value="">Master (PNG o mostro)</option>' + S.members.filter(m => m.role === 'player').map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    ed.innerHTML =
      '<div class="row"><label>Nome</label><input type="text" id="eName" maxlength="40"><input type="color" id="eColor" title="Colore del contorno"><button class="btn" id="eColorDef" title="Contorno predefinito (verde per i giocatori, rosso per le creature)">↺</button></div>' +
      '<div class="row"><label>CA</label><input type="number" id="eCa" style="width:80px;flex:none"><span class="small muted">vista solo da te e dal proprietario</span></div>' +
      '<div class="row imgRow"><label>Immagine</label><img class="thumb" id="eThumb" alt="" hidden>' +
      '<label class="btn" style="min-width:0;margin:0">🖼 Scegli…<input type="file" id="eImg" accept="image/*" hidden></label>' +
      '<button class="btn danger" id="eImgDel" title="Togli l\'immagine">✕</button></div>' +
      (t.mon ? '<div class="row"><label style="min-width:0"><input type="checkbox" id="eImgAll" checked> Usa l\'immagine per tutte le creature di questo tipo</label></div>' +
        '<div class="row"><button class="btn wide" id="eSheet">📖 Scheda della creatura e tiri</button></div>' : '') +
      '<div class="row"><label>Taglia</label><select id="eSize"><option value="0.5">Minuscola (¼ di casella)</option><option value="1">Media/Piccola (1)</option><option value="2">Grande (2×2)</option><option value="3">Enorme (3×3)</option><option value="4">Mastodontica (4×4)</option></select></div>' +
      '<div class="row"><label>Controllata da</label><select id="eOwner">' + opts + '</select></div>' +
      (isPlayer(t.owner) ? '' : '<div class="row"><label style="min-width:0"><input type="checkbox" id="eNv"> Nome visibile ai giocatori</label></div>') +
      '<div class="row"><label style="min-width:0"><input type="checkbox" id="eAll"> Presente in tutte le scene (PG, compagni)</label></div>' +
      '<div class="row"><label style="min-width:0"><input type="checkbox" id="eHid"> ' + (t.off ? 'Entra in gioco nascosta' : 'Nascosta ai giocatori') + (t.fogHidden ? ' (dalla nebbia)' : '') + '</label>' +
      '</div><div class="row">' + (t.off ? '<button class="btn pri" id="ePlay" title="Mette la pedina sulla mappa, al centro della vista (puoi anche trascinarla dall\'elenco)">▶ In gioco</button>' : '<button class="btn" id="eRet" title="La pedina torna tra le pronte, con tutti i suoi dati (Canc)">⤓ Togli dal campo</button>') +
      '<button class="btn danger" id="eDel" style="margin-left:auto" title="Cancella la pedina del tutto">🗑 Elimina del tutto</button></div>' +
      '<div id="barsEd"></div>';
    ed.querySelector('#eName').value = t.name; ed.querySelector('#eColor').value = tokColor(t);
    ed.querySelector('#eCa').value = t.ca ?? ''; ed.querySelector('#eSize').value = String(t.size || 1);
    ed.querySelector('#eOwner').value = t.owner || ''; ed.querySelector('#eHid').checked = !!t.hidden;
    ed.querySelector('#eAll').checked = t.scene === '*';
    if (ed.querySelector('#eNv')) { ed.querySelector('#eNv').checked = !!t.nv; ed.querySelector('#eNv').onchange = e => set({ nv: e.target.checked }); }
    const th = ed.querySelector('#eThumb');
    if (t.img) { th.src = t.img; th.hidden = false; }
    ed.querySelector('#eImgDel').hidden = !t.img;
    ed.querySelector('#eImg').onchange = async e => {
      const file = e.target.files[0]; e.target.value = '';
      const blob = await openCrop(file);
      if (!blob) return;
      try {
        toast('Caricamento dell\'immagine…');
        const old = (S.tokens.find(x => x.id === t.id) || {}).imgPath;
        const all = t.mon && ed.querySelector('#eImgAll') && ed.querySelector('#eImgAll').checked;
        const up = await uploadTokenImage(blob, all);
        change(t.id, up);
        dropImage(old, t.id);
        if (all) {
          // stessa immagine per le altre creature di questo tipo (di tutte le scene) senza immagine o con quella del tipo
          const prev = await hooks.setTypeImage(t.mon, up);
          [...Object.values(pub), ...Object.values(hid)].forEach(p => {
            const mon = (priv[p.id] || p).mon, cur = (local[p.id] && local[p.id].img !== undefined) ? local[p.id].img : p.img;
            if (p.id === t.id || mon !== t.mon) return;
            if (!cur || (prev && cur === prev.img)) { if (S.tokens.some(x => x.id === p.id)) change(p.id, up); else saveImgOther(p, up); }
          });
        }
        toast(all ? 'Immagine applicata a tutte le creature di questo tipo ✔' : 'Immagine applicata ✔');
      } catch (er) { toast(errMsg(er), true); }
    };
    if (t.mon) ed.querySelector('#eSheet').onclick = () => hooks.openSheet && hooks.openSheet(t);
    ed.querySelector('#eImgDel').onclick = () => { const old = t.imgPath; change(t.id, { img: '', imgPath: '' }); dropImage(old, t.id); };
    ed.querySelector('#eName').onchange = e => set({ name: e.target.value.trim().slice(0, 40) || 'Pedina' });
    ed.querySelector('#eColor').onchange = e => set({ color: e.target.value });
    const cDef = ed.querySelector('#eColorDef');
    cDef.hidden = !(t.color && t.color !== OLD_COLOR);
    cDef.onclick = () => { set({ color: '' }); cDef.hidden = true; ed.querySelector('#eColor').value = tokColor(Object.assign({}, t, { color: '' })); };
    ed.querySelector('#eCa').onchange = e => set({ ca: e.target.value === '' ? '' : Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))) });
    // da minuscola a più grande: torna su una casella intera
    ed.querySelector('#eSize').onchange = e => { const v = Number(e.target.value); set(v >= 1 ? { size: v, x: Math.floor(t.x), y: Math.floor(t.y) } : { size: v }); };
    ed.querySelector('#eOwner').onchange = e => set({ owner: e.target.value });
    ed.querySelector('#eHid').onchange = e => set({ hidden: e.target.checked, fogHidden: false });
    // Togliendo la spunta, la pedina di un giocatore resta nella scena IN ONDA (dove giocano i giocatori),
    // anche se il Master ne sta guardando un'altra; le altre pedine restano nella scena che si sta guardando.
    ed.querySelector('#eAll').onchange = async e => {
      if (e.target.checked) return set({ scene: '*' });
      const active = S.table && S.table.active, keep = isPlayer(t.owner) && active ? active : S.scene;
      const p = (t.pos && t.pos[keep]) || { x: t.x, y: t.y };
      const nt = Object.assign({}, t, { scene: keep, x: p.x, y: p.y }); delete nt.pos;
      if (keep === S.scene) return set({ scene: keep, x: p.x, y: p.y, pos: null });
      try {
        await save(nt, !!hid[t.id]); select(null);
        const sc = (S.scenes || []).find(x => x.id === keep);
        toast('«' + t.name + '» ora è solo nella scena in onda' + (sc ? ' «' + sc.name + '»' : '') + ', dove giocano i giocatori');
      } catch (er) { toast(errMsg(er), true); e.target.checked = true; }
    };
    const pl = ed.querySelector('#ePlay'); if (pl) pl.onclick = () => playTok(t);
    const ret = ed.querySelector('#eRet');
    if (ret) ret.onclick = async () => { try { await retireTokens([t.id]); toast('«' + t.name + '» è tra le pedine pronte (Ctrl+Z per annullare)'); } catch (er) { toast(errMsg(er), true); } };
    ed.querySelector('#eDel').onclick = async e => {
      if (!confirmInline(e.currentTarget)) return;
      try {
        const rest = groupOf(t).filter(o => o.id !== t.id);
        await deleteTokens([t.id]); select(null);
        if (rest.length === 1) change(rest[0].id, { grp: '' });             // gruppo rimasto con una sola pedina: si scioglie
        dropImage(t.imgPath, t.id);
      } catch (er) { toast(errMsg(er), true); }
    };
  }
  renderBarsEd(ed.querySelector('#barsEd'), t, set);
}

// pedina di un'altra scena (non in S.tokens): si aggiorna direttamente l'immagine nel database
function saveImgOther(p, up) {
  updateDoc(ref(hid[p.id] ? 'gmTokens' : 'tokens', p.id), up).catch(() => {});
}
// il file dell'immagine si elimina solo se nessun'altra pedina (di nessuna scena) lo usa
function dropImage(path, exceptId) {
  if (!path) return;
  const used = [...Object.values(pub), ...Object.values(hid)].some(p => p.id !== exceptId && p.imgPath === path);
  if (!used) deleteTokenImage(path);
}

// Nuova pedina: va nell'elenco, pronta ma fuori gioco; il Master la compila e poi la mette sulla mappa con «▶ In gioco»
$('addTok').onclick = async () => {
  try {
    const [id] = await createTokens([{ name: 'Mostro', color: '', x: 0, y: 0, size: 1, owner: '', hp: 10, maxHp: 10, bars: [], scene: S.scene, hidden: true, off: true }], 'Nuova pedina');
    select(id);
  } catch (er) { toast(errMsg(er), true); }
};
// mette in gioco una pedina pronta: casella libera più vicina al centro della vista, nella scena che si sta guardando
// trascinare una pedina pronta dall'elenco alla mappa: sopra la mappa si vede la pedina vera, nella casella dove cadrà
const listDrag = { justDropped: false };
function listDown(e, t) {
  if (e.button !== 0 || e.target.closest('.tplay') || S.mode3d) return;
  e.preventDefault();                                   // niente selezione del testo del pannello mentre si trascina
  const sx = e.clientX, sy = e.clientY, sz = t.size >= 1 ? t.size : 1;
  let started = false, ghost = null, cell = null;
  const cellAt = ev => { const g = grid(), p = toWorld(ev); return { x: Math.max(0, Math.round((p.x - g.ox) / g.size - sz / 2)), y: Math.max(0, Math.round((p.y - g.oy) / g.size - sz / 2)) }; };
  const mk = () => {
    const g = grid(), s = sz * g.size, el = document.createElement('div');
    el.className = 'token listGhost' + (t.img ? ' hasImg' : '');
    el.innerHTML = '<img class="face" alt="" draggable="false"' + (t.img ? '' : ' hidden') + '><span class="ini"></span><span class="nm"></span>';
    if (t.img) el.querySelector('.face').src = t.img;
    el.querySelector('.ini').textContent = t.name ? initials(t.name) : '?';
    el.querySelector('.nm').textContent = t.name;
    el.style.width = el.style.height = s + 'px'; el.style.borderColor = tokColor(t); el.style.fontSize = Math.max(10, s * .36) + 'px';
    $('tokens').appendChild(el); return el;
  };
  const mv = ev => {
    if (!started) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; started = true; document.body.classList.add('noSel'); }
    ev.preventDefault();
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const onMap = !!(el && el.closest('#viewport') && !el.closest('#side, #toolbar, #propPanel'));
    if (!onMap) { if (ghost) ghost.hidden = true; cell = null; return; }
    if (!ghost) ghost = mk();
    // la pedina sta sotto il cursore (centrata), senza scatti; rilasciando cade nella casella più vicina
    const g = grid(), p = toWorld(ev), half = sz * g.size / 2; cell = cellAt(ev); ghost.hidden = false;
    ghost.style.left = (p.x - half) + 'px'; ghost.style.top = (p.y - half) + 'px';
  };
  const up = ev => {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    document.body.classList.remove('noSel');
    if (ghost) ghost.remove();
    if (!started) return;
    listDrag.justDropped = true; setTimeout(() => { listDrag.justDropped = false; }, 0);
    if (cell && ev.type === 'pointerup') playTok(t, cell);
  };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
// at = { x, y } casella scelta (trascinata sulla mappa); senza, la casella libera più vicina al centro della vista
async function playTok(t, at) {
  const r = vp.getBoundingClientRect(), g = grid(), c = toWorld({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  let x = Math.max(0, Math.floor((c.x - g.ox) / g.size)), y = Math.max(0, Math.floor((c.y - g.oy) / g.size));
  if (at) { x = at.x; y = at.y; }
  // casella libera più vicina al centro, così le pedine nuove non si sovrappongono
  const sz = t.size >= 1 ? t.size : 1, busy = (cx, cy) => S.tokens.some(o => cx < o.x + (o.size || 1) && cx + sz > o.x && cy < o.y + (o.size || 1) && cy + sz > o.y);
  if (!at) search: for (let rad = 0; rad < 30; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad || x + dx < 0 || y + dy < 0) continue;
    if (!busy(x + dx, y + dy)) { x += dx; y += dy; break search; }
  }
  const nt = Object.assign({}, t, { x, y, scene: t.scene === '*' ? '*' : S.scene, off: false });
  delete local[t.id];
  try { await save(nt, true, 'Metti in gioco «' + t.name + '»'); select(t.id); }
  catch (er) { toast(errMsg(er), true); }
}
$('meBtn').onclick = () => { const t = S.tokens.find(x => x.owner === S.user.uid && !x.hidden); if (t) { centerOn(t); select(t.id); } };

const renderAll = () => { renderTokens(); renderTokList(); renderEditor(); };
on('pedine', () => { renderAll(); refreshTokMenu(); $('meBtn').hidden = !S.tokens.some(t => t.owner === S.user.uid); });
on('membri', merge);               // il proprietario decide quali PF sono pubblici
on('scena', merge);                 // cambio di scena: si mostrano le pedine della nuova
on('nebbia', merge);                // la nebbia nasconde mostri e PNG ai giocatori
on('selezione', renderAll);
on('mappa', renderTokens);
on('turno', renderTokens);           // anello sulla pedina di turno
