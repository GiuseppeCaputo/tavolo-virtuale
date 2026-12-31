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
import { CREATURE, SCELTE_ARMA, okArma, modelliPer } from './creature3d.js';
import { ic } from '../icone.js';
import { db, doc, collection, updateDoc, setDoc, writeBatch, deleteField, chiama, onSnapshot } from '../firebase.js';
import { hpMax } from './regole.js';
import { $, vp, S, tid, isGm, grid, on, emit, select, toast, errMsg, esc, confirmInline, memberName, initials, svgEl, hooks } from './stato.js';
import { toWorld } from './camera.js';
import { onProp } from './oggetti.js';
import { undoable } from './annulla.js';
import { view, barRows, barsHTML, renderBarsEd, cleanBars } from './barre.js';
import { areaVisible, areaClear, fogOn } from './nebbia.js';
import { openCrop, uploadTokenImage, deleteTokenImage } from './immagini.js';
import { cleanConds, condIconsHTML } from './condizioni.js';
import { cleanDs, dsHTML } from './tirimorte.js';
import { esitoPf, regolePf } from './condregole.js';
import { auto } from './regoleauto.js';
const autoRegola = k => auto(k);
import { openTokMenu, refreshTokMenu } from './menupedina.js';
import { walk2D, tokAppear, tokGone } from './animazioni.js';
import { lightRowHTML, bindLightRow } from './luci.js';
import { imgCreatura } from './immaginicreature.js';
let rot = null;   // pedina che si sta girando con la maniglia (vedi «rotazione»)

export const groupOf = t => t && t.grp ? S.tokens.filter(o => o.grp === t.grp) : (t ? [t] : []);
export const canMove = t => isGm() || (!t.hidden && (t.owner === S.user.uid || (!!t.grp && groupOf(t).some(o => o.owner === S.user.uid && !o.hidden))));
const STEP = t => (t.size || 1) < 1 ? 0.5 : 1;            // le minuscole si fermano anche a metà casella
// a terra: PF a 0 (chi conosce i PF) oppure segnato nei dati pubblici
export const isDown = t => (t.maxHp > 0 && t.hp !== undefined && t.hp <= 0) || (!!t.down && !(t.maxHp > 0 && t.hp > 0));
const ref = (col, id) => doc(db, 'tables', tid, col, id);
export const isPlayer = uid => !!uid && S.members.some(m => m.id === uid && m.role === 'player');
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
    const t = Object.assign({}, p, pp, priv[p.id] || {}, local[p.id] || {}, moving[p.id] ? { x: moving[p.id].x, y: moving[p.id].y, pp: moving[p.id].pp } : {});
    t.id = p.id; t.owner = (local[p.id] && local[p.id].owner !== undefined ? local[p.id].owner : p.owner) || '';   // (il cambio di proprietario non ancora salvato vale)
    // giocatori: le pedine altrui nella nebbia non si mostrano (il Master le nasconde anche nei dati, vedi fogSync)
    if (!isGm() && t.owner !== S.user.uid && !areaVisible(t.x, t.y, t.size || 1)) return;
    list.push(t);
  });
  // h.off = vecchie pedine «pronte» (versione di prova): libreria.js le trasforma in modelli della libreria
  const old = [];
  Object.values(hid).forEach(h => {
    if (h.off) old.push(Object.assign({}, h, { id: h.id }));
    else if (inScene(h)) list.push(Object.assign({}, h, at(h), { hidden: true }, local[h.id] || {}, { id: h.id }));
  });
  // cambiato solo dove guardano (fy: chi gira la visuale in 3D lo manda anche 3 volte al secondo): si girano le pedine
  // e basta, senza ridisegnare tutto (luci con i muri, 3D, combattimento…) su ogni pagina del tavolo
  const firma = list.map(t => JSON.stringify(Object.assign({}, t, { fy: 0 }))).join('\n') + '|' + old.length;
  const fyPrima = Object.fromEntries(S.tokens.map(t => [t.id, t.fy]));
  const soloSguardo = firma === merge.firma && S.tokens.length === list.length && list.some(t => t.fy !== fyPrima[t.id]);
  merge.firma = firma;
  S.tokens = list;
  if (soloSguardo) { emit('sguardi'); return; }
  if (old.length && hooks.oldReady) hooks.oldReady(old);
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

// scelta della creatura 3D (vista 3D): sagoma o uno dei modelli animati
const m3Row = () => '<div class="row"><label>In 3D</label><select id="eM3"></select></div>' +
  // arma in mano della creatura 3D: automatica (dal bestiario o dalla plancia), nessuna, o scelta a mano
  '<div class="row" id="eArRow"><label>Arma</label><select id="eAr"><option value="">Automatica</option><option value="-">Nessuna</option>' +
  SCELTE_ARMA.map(([k, l]) => '<option value="' + k + '">' + esc(l) + '</option>').join('') + '</select></div>';
// collega i due menu della finestra (il menu «Arma» si vede solo con una creatura 3D)
function m3Wire(box, t, set) {
  const m3 = box.querySelector('#eM3'), ar = box.querySelector('#eAr'), row = box.querySelector('#eArRow');
  // modelli possibili: per una creatura del bestiario solo le varianti della sua famiglia (goblin: tirapiedi, guerriero, capo)
  if (okUrlModello(t.m3u)) {                                       // il personaggio ha il suo modello 3D (pagina del personaggio)
    m3.innerHTML = '<option>Modello del personaggio</option>'; m3.disabled = true;
    row.hidden = false; ar.value = t.ar && (t.ar === '-' || okArma(t.ar)) ? t.ar : ''; ar.onchange = e => set({ ar: e.target.value });
    return;
  }
  const ok = modelliPer(t);
  if (CREATURE[t.m3] && !ok.includes(t.m3)) ok.unshift(t.m3);       // quello che ha già resta nell'elenco
  m3.innerHTML = '<option value="">Sagoma (immagine)</option>' + ok.map(k => '<option value="' + k + '">' + esc(CREATURE[k][0]) + '</option>').join('');
  m3.value = CREATURE[t.m3] ? t.m3 : ''; ar.value = t.ar && (t.ar === '-' || okArma(t.ar)) ? t.ar : '';
  row.hidden = !m3.value;
  m3.onchange = e => { row.hidden = !e.target.value; set({ m3: e.target.value }); };
  ar.onchange = e => set({ ar: e.target.value });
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
  if (t.img) { o.img = t.img; o.imgPath = t.imgPath || ''; }   // immagine: il Master, o il giocatore sulla sua pedina
  if (CREATURE[t.m3]) o.m3 = t.m3;
  if (t.ar && (t.ar === '-' || okArma(t.ar))) o.ar = t.ar;     // arma in mano scelta a mano ('-' = nessuna)
  if (typeof t.ara === 'string' && okArma(t.ara)) o.ara = t.ara;   // arma automatica (bestiario o plancia)
  if (okUrlModello(t.m3u)) { o.m3u = t.m3u; if (typeof t.m3h === 'number') o.m3h = t.m3h; }   // modello 3D del personaggio
  if (typeof t.fy === 'number' && isFinite(t.fy)) o.fy = Math.round(t.fy * 100) / 100;   // dove guarda la creatura 3D (visuale di chi la impersona)                            // creatura 3D animata al posto della sagoma (creature3d.js)
  // luce che porta con sé (luci.js, la sceglie il Master; il giocatore solo quella degli oggetti in mano, plancia.js):
  // k = che luce è (torcia, lanterna… o incantesimo: in 3D la tiene in mano o fa l'alone), sch = lanterna schermata
  if (t.luce && (t.luce.b > 0 || t.luce.d > 0)) {
    o.luce = { b: t.luce.b, d: t.luce.d };
    if (typeof t.luce.k === 'string' && /^[a-z]{1,12}$/.test(t.luce.k)) o.luce.k = t.luce.k;
    if (t.luce.sch) o.luce.sch = true;
  }
  if (t.scuro > 0) o.scuro = t.scuro;                          // scurovisione in metri (luci.js, la sceglie il Master)
  // resistenze ai danni e stati attivi (Ira, Attacco irruento…) che la scheda del personaggio scrive per il Master
  if (Array.isArray(t.rx)) o.rx = t.rx.filter(x => typeof x === 'string').slice(0, 14).map(x => x.slice(0, 20));
  // lotta e padronanze delle armi: af = chi la tiene afferrata; ef = effetti a tempo (fiacca, lento: id di chi li ha
  // dati; vessa: { src, n }; afc: CD per liberarsi)
  if (typeof t.af === 'string' && t.af) o.af = t.af.slice(0, 40);
  if (t.ef && typeof t.ef === 'object' && Object.keys(t.ef).length) o.ef = t.ef;
  // un gesto da far vedere in 3D a tutti (bere una pozione: vista3d.js)
  if (t.gesto && typeof t.gesto.k === 'string' && /^[a-z]{1,12}$/.test(t.gesto.k) && Number.isInteger(t.gesto.ts)) o.gesto = { k: t.gesto.k, ts: t.gesto.ts };
  // (vc, ic: condizioni con vantaggio ai TS e immunità, testo «affascinato,spaventato»)
  if (t.st && typeof t.st === 'object') o.st = Object.fromEntries(Object.entries(t.st).filter(([k, v]) => /^\w{1,12}$/.test(k) && (v === true || (typeof v === 'string' && /^[\w,|]{1,80}$/.test(v)))).slice(0, 12));
  if (isPlayer(t.owner) && t.maxHp > 0) {
    if (t.hpHide) o.hpHide = true; else { o.hp = t.hp ?? 0; o.maxHp = t.maxHp; if (t.thp > 0) o.thp = Math.min(999, Math.floor(t.thp)); }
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
  if (t.thp > 0) o.thp = Math.min(999, Math.floor(t.thp));   // PF temporanei: si perdono per primi (condregole.js, regolePf)
  if (nameHidden(t)) o.name = t.name;                 // nome vero della creatura: solo Master (e proprietario)
  if (t.ca !== undefined && t.ca !== '') o.ca = t.ca;
  if (t.mon) o.mon = String(t.mon).slice(0, 80);     // creatura del bestiario: la sa solo il Master
  const sc = cleanConds(t.scond);
  if (Object.keys(sc).length) o.scond = sc;           // condizioni segrete del Master
  if (t.char && t.char.u && t.char.c) o.char = { u: t.char.u, c: t.char.c };   // personaggio dell'account collegato
  if (t.mst && typeof t.mst === 'object') o.mst = t.mst;  // azioni della creatura già usate (barramaster.js): ricariche, usi al giorno
  return o;
};
const fullForm = t => Object.assign(pubForm(t), privForm(t), { hidden: true }, t.fogHidden ? { fogHidden: true } : {});
const anyTok = id => S.tokens.find(x => x.id === id);
// i documenti di una pedina (per l'annulla: tutti, perché nascondere/mostrare la sposta da uno all'altro)
export const tokRefs = id => ['tokens', 'tokenPriv', 'gmTokens'].map(c => ref(c, id));
// salva la pedina dove deve stare: nascosta (solo Master) oppure visibile (dati pubblici + riservati)
// rec: etichetta per l'annulla (niente = non si registra: migrazioni e nebbia automatica)
// campi che il proprietario può cambiare (come nelle regole del database)
const OWN_PUB = ['hp', 'thp', 'maxHp', 'hpHide', 'bars', 'conds', 'down', 'ds', 'name', 'color', 'img', 'imgPath', 'size', 'm3', 'ar', 'ara', 'rx', 'st', 'af', 'ef', 'luce', 'gesto'];
const OWN_PRIV = ['hp', 'thp', 'maxHp', 'hpHide', 'bars'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function patch(cur, next, keys) {
  const up = {};
  keys.forEach(k => { if (!same(cur[k], next[k])) up[k] = next[k] === undefined ? deleteField() : next[k]; });
  return up;
}
async function save(t, wasHidden, rec) {
  if (rec) return undoable(rec, tokRefs(t.id), () => save(t, wasHidden));
  const b = writeBatch(db);
  if (isGm() && t.hidden) {
    b.set(ref('gmTokens', t.id), fullForm(t)); b.delete(ref('tokens', t.id)); b.delete(ref('tokenPriv', t.id));
  } else if (!isGm() && pub[t.id] && priv[t.id]) {
    // giocatore: scrive solo i campi che può cambiare e che sono cambiati (riscrivere tutto il documento toccherebbe
    // anche campi del Master o la posizione, e le regole rifiuterebbero l'operazione)
    const up1 = patch(pub[t.id], pubForm(t), OWN_PUB), up2 = patch(priv[t.id], privForm(t), OWN_PRIV);
    if (Object.keys(up1).length) b.update(ref('tokens', t.id), up1);
    if (Object.keys(up2).length) b.update(ref('tokenPriv', t.id), up2);
  } else {
    b.set(ref('tokens', t.id), pubForm(t)); b.set(ref('tokenPriv', t.id), privForm(t));
    if (wasHidden) b.delete(ref('gmTokens', t.id));
  }
  await b.commit();
}
// pedine nuove (bestiario): nascoste in gmTokens, oppure visibili (dati pubblici + riservati)
// (con l'annulla: un'unica azione «Aggiungi pedine»; restituisce gli id nuovi)
async function createTokens(list, label, given) {
  // creature del bestiario senza immagine: quella di default (si può sempre togliere o cambiare dalla pedina)
  list.forEach(t => { if (!t.img) { const d = imgCreatura(t.mon); if (d) { t.img = d; t.imgPath = ''; } } });
  const ids = given || list.map(() => doc(collection(db, 'tables', tid, 'gmTokens')).id);
  await undoable(label || (list.length > 1 ? 'Aggiungi ' + list.length + ' pedine' : 'Aggiungi pedina'), list.length <= 60 ? ids.flatMap(tokRefs) : [], async () => {
    for (let i = 0; i < list.length; i += 150) {
      const b = writeBatch(db);
      list.slice(i, i + 150).forEach((t, j) => {
        const id = ids[i + j];
        if (t.hidden) b.set(ref('gmTokens', id), fullForm(t));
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
// una pedina di qualsiasi scena (dati completi, per il Master): serve a portare un personaggio nella scena che si guarda
export function rawTok(id) { const p = pub[id] || hid[id]; return p ? Object.assign({}, p, priv[id] || {}, { id }) : null; }
export const allRaw = () => Object.keys(Object.assign({}, pub, hid)).map(rawTok).filter(t => t && !t.off);
// porta una pedina (un personaggio) nella scena che si guarda, nella casella x, y
export async function bringHere(t, x, y) {
  const nt = Object.assign({}, t, { x, y, scene: t.scene === '*' ? '*' : S.scene });
  if (nt.scene === '*') nt.pos = Object.assign({}, t.pos, { [S.scene]: { x, y } });
  await save(nt, !!hid[t.id], 'Porta «' + t.name + '» in questa scena');
}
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
hooks.cambiaPf = (id, hp, crit) => cambiaPf(id, hp, crit);
// modifica: subito a schermo, salvataggio dopo 0,4 s (più clic di fila = un solo salvataggio)
const timers = {};
// auto: modifica automatica (nebbia), che non va tra le azioni da annullare
const recFlag = {};
// direzione dello sguardo della creatura (vista 3D con gli occhi della pedina): un solo campo, senza annulla
export function setFacing(id, fy) {
  if (!anyTok(id)) return;
  updateDoc(ref(hid[id] ? 'gmTokens' : 'tokens', id), { fy: Math.round(fy * 100) / 100 }).catch(() => {});
}
// modello 3D caricato nella pagina del personaggio (Storage; in prova un indirizzo data:)
export const okUrlModello = u => typeof u === 'string' && /^(https:\/\/firebasestorage\.googleapis\.com\/|data:)/.test(u);
// la pedina del personaggio usa il suo modello 3D (la plancia lo tiene uguale a quello della pagina del personaggio)
export function setModelloPg(id, url, h) {
  const t = anyTok(id); if (!t) return;
  const u = okUrlModello(url) ? url : '', hh = Math.round(Math.min(4, Math.max(.5, +h || 1.75)) * 100) / 100;
  if ((t.m3u || '') === u && (!u || t.m3h === hh)) return;
  t.m3u = u; t.m3h = hh;
  updateDoc(ref(hid[id] ? 'gmTokens' : 'tokens', id), u ? { m3u: u, m3h: hh } : { m3u: deleteField(), m3h: deleteField() }).catch(() => {});
}
// arma automatica della creatura 3D (campo ara): la plancia la tiene uguale a quella equipaggiata dal personaggio
export function setArmaAuto(id, v) {
  const t = anyTok(id); if (!t || t.ara === v || !okArma(v)) return;
  t.ara = v;
  updateDoc(ref(hid[id] ? 'gmTokens' : 'tokens', id), { ara: v }).catch(() => {});
}
// cambia i PF di una pedina applicando le regole dei tiri contro la morte (danni a 0 PF, morte istantanea, cure)
export function cambiaPf(id, hp, crit) {
  const t = S.tokens.find(x => x.id === id); if (!t) return;
  // prima i PF temporanei e il cadere privi di sensi (regolePf), poi i tiri contro la morte sul danno che resta
  const pf = regolePf(t, hp, { svenire: auto('svenire'), pg: isPlayer(t.owner) });
  const [extra, frase] = auto('morte') ? esitoPf(t, pf.a, crit) : [{}, null];           // hp può essere sotto lo 0: serve per la morte istantanea
  pf.frasi.concat(frase ? [frase] : []).forEach(f => toast(f, /morto|morte/.test(f)));
  return change(id, Object.assign({ hp: Math.max(0, pf.a) }, pf.extra, extra), false, true);
}
// modifiche fatte qui e non ancora salvate (change aspetta 400 ms): plancia.js aspetta il Disimpegno prima di muovere
export const daSalvare = id => !!local[id];
export function change(id, f, auto, giaPf) {
  if (!anyTok(id)) return;
  // PF cambiati a mano (barre, scheda…): stesse regole di cambiaPf (PF temporanei, privo di sensi a 0 PF)
  if (!giaPf && f && typeof f.hp === 'number' && !('thp' in f)) {
    const pf = regolePf(anyTok(id), f.hp, { svenire: autoRegola('svenire'), pg: isPlayer(anyTok(id).owner) });
    if (pf.frasi.length) { pf.frasi.forEach(x => toast(x)); f = Object.assign({}, f, { hp: Math.max(0, pf.a) }, pf.extra); }
  }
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
// percorso (campo pp): [x0, y0, tappa1x, tappa1y, …, x, y] dalla casella di partenza a quella d'arrivo. Chi vede la
// pedina spostarsi da «from» a dov'è ora la fa camminare per le tappe, solo se il percorso parte e arriva lì
export function viaDi(t, from) {
  const p = t && t.pp;
  if (!Array.isArray(p) || p.length < 6 || p.length % 2 || p[0] !== from[0] || p[1] !== from[1] || p[p.length - 2] !== t.x || p[p.length - 1] !== t.y) return [];
  const v = []; for (let i = 2; i < p.length - 2; i += 2) v.push([p[i], p[i + 1]]);
  return v;
}
// In combattimento il giocatore con la barra in basso (plancia.js) si muove solo con «Muovi» (movimento.js), che
// conta i metri e passa daMuovi = true: trascinare la pedina o cliccare sul pavimento in 3D non la spostano.
export const soloConMuovi = t => !!t && !isGm() && document.body.classList.contains('hudOn') && !!(S.combatToks && S.combatToks.has(t.id));
export const AVVISO_MUOVI = 'In combattimento ti muovi con il pulsante «Muovi» della barra in basso';
export async function moveTo(t, x, y, solo, via, daMuovi) {
  if (!daMuovi && soloConMuovi(t)) throw new Error(AVVISO_MUOVI);
  const list = solo ? [t] : groupOf(S.tokens.find(o => o.id === t.id) || t);
  const from = stored(t);
  let dx = x - from.x, dy = y - from.y;
  via = (via || []).slice(0, 20);
  // percorso di ogni pedina del gruppo: le stesse tappe, spostate come lei
  const ppOf = p => via.length ? [p.x, p.y].concat(...via.map(([vx, vy]) => [p.x + vx - from.x, p.y + vy - from.y]), [p.x + dx, p.y + dy]) : deleteField();
  if (list.length > 1 && list.some(m => (m.size || 1) >= 1)) { dx = Math.round(dx); dy = Math.round(dy); }
  if (isGm()) {
    return undoable(list.length > 1 ? 'Sposta gruppo' : 'Sposta «' + t.name + '»', list.map(m => ref(m.hidden ? 'gmTokens' : 'tokens', m.id)), () => {
      const b = writeBatch(db);
      list.forEach(m => {
        const r = rawOf(m.id) || m, p = stored(m), nx = p.x + dx, ny = p.y + dy;
        b.update(ref(m.hidden ? 'gmTokens' : 'tokens', m.id), r.scene === '*' ? { ['pos.' + S.scene]: { x: nx, y: ny }, pp: ppOf(p) } : { x: nx, y: ny, pp: ppOf(p) });
      });
      return b.commit();
    });
  }
  // giocatori: se il percorso esce dalla portata di un nemico, prima l'avviso degli attacchi di opportunità (plancia.js)
  if (hooks.primaDiMuovere) {
    const cur = S.tokens.find(o => o.id === t.id);
    const ok = await hooks.primaDiMuovere(cur && Object.assign({}, cur, { x: from.x, y: from.y }), [from.x + dx, from.y + dy], via);
    if (!ok) { merge(); renderTokens(); const er = new Error(''); er.annullato = true; throw er; }
  }
  const mv = {};
  list.forEach(m => { const p = stored(m), pp = ppOf(p); mv[m.id] = moving[m.id] = { x: p.x + dx, y: p.y + dy, t: Date.now(), pp: Array.isArray(pp) ? pp : [] }; });
  merge();
  try { await chiama('muovi', Object.assign({ tid, id: t.id, x: from.x + dx, y: from.y + dy }, via.length ? { via } : {})); }
  catch (er) { Object.keys(mv).forEach(id => { if (moving[id] === mv[id]) delete moving[id]; }); merge(); throw er; }
}

// una volta per scena (Master): le creature già sulla mappa prima delle immagini di default le ricevono anche loro
const IMGDEF = 'tv_imgdef_' + tid + '_';
let imgDefTimer = 0;
function imgDefault() {
  if (!isGm() || imgDefTimer || !S.tokens.length) return;
  const k = IMGDEF + S.scene;
  try { if (localStorage.getItem(k)) return; } catch (e) { return; }
  imgDefTimer = setTimeout(() => {
    imgDefTimer = 0;
    try { if (localStorage.getItem(k) || k !== IMGDEF + S.scene) return; localStorage.setItem(k, '1'); } catch (e) { return; }
    S.tokens.filter(t => t.mon && !t.img && imgCreatura(t.mon)).forEach(t => change(t.id, { img: imgCreatura(t.mon), imgPath: '' }));
  }, 2500);
}
export function renderTokens() {
  imgDefault();
  const layer = $('tokens'), g = grid(), ids = new Set();
  S.tokens.forEach(t => {
    ids.add(t.id);
    let el = layer.querySelector('[data-id="' + t.id + '"]');
    if (!el) {
      el = document.createElement('div'); el.className = 'token'; el.dataset.id = t.id;
      el.innerHTML = '<img class="face" alt="" hidden draggable="false"><span class="ini"></span><span class="nm"></span><span class="eye" title="Nascosta ai giocatori">' + ic('nascosto') + '</span><span class="grpMark">' + ic('gruppo') + '</span><span class="bars"></span><span class="conds"></span><span class="ds"></span><span class="rot"><i></i></span>';
      el.addEventListener('pointerdown', tokenDown);
      el.querySelector('.rot i').addEventListener('pointerdown', rotDown);
      el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openTokMenu(el.dataset.id, e.clientX, e.clientY); });
      layer.appendChild(el); tokAppear(el);
    }
    if (hooks.darkTok) hooks.darkTok(el, t);          // al buio i giocatori non vedono mostri e PNG (luci.js)
    el.classList.remove('gone');
    if (el.classList.contains('dragging')) return;
    const s = (t.size || 1) * g.size;
    // cambio di casella visto da qui: la pedina scivola fino alla casella nuova (non per chi l'ha appena lasciata lì)
    const was = el.dataset.cx !== undefined && el.dataset.sc === S.scene ? [Number(el.dataset.cx), Number(el.dataset.cy)] : null;
    el.dataset.cx = t.x; el.dataset.cy = t.y; el.dataset.sc = S.scene;
    el.style.left = (g.ox + t.x * g.size) + 'px'; el.style.top = (g.oy + t.y * g.size) + 'px';
    if (was && (was[0] !== t.x || was[1] !== t.y)) walk2D(el, t, was, [t.x, t.y], viaDi(t, was));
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
    if (!rot || rot.el !== el) giraEl(el, typeof t.fy === 'number' ? -t.fy : POS0);   // orientamento (campo fy, come in 3D)
  });
  layer.querySelectorAll('.token').forEach(el => { if (!ids.has(el.dataset.id)) tokGone(el); });
  // la selezione resta anche se la pedina sparisce per un attimo (per esempio mentre diventa nascosta);
  // se viene eliminata, la scheda si chiude da sola perché la pedina non c'è più
}

/* ---------- rotazione (come in Roll20) ---------- */
// La pedina selezionata ha una maniglia (un pallino, a riposo in alto a destra): la direzione del pallino è quella in cui
// guarda la pedina, la stessa della creatura in 3D. Trascinandolo gira a scatti di 5° (passa anche da 45° e 90°, per
// allinearla alle caselle); l'immagine resta sempre dritta, gira solo il pallino. Campo fy, come in 3D: fy = −direzione (0 = verso l'alto della mappa).
const SCATTO = Math.PI / 36, POS0 = Math.PI / 4;      // POS0: dove sta il pallino con l'immagine dritta (gioco.css)
function giraEl(el, f) {                             // f = direzione in cui guarda (0 = su, in senso orario)
  const a = f - POS0, tr = Math.abs(a) > .01 ? 'rotate(' + a + 'rad)' : '';
  el.querySelector('.rot').style.transform = tr;        // l'immagine (.face) non gira: si legge sempre dritta
}
function rotDown(e) {
  e.stopPropagation(); e.preventDefault();
  const el = e.target.closest('.token'), t = S.tokens.find(x => x.id === el.dataset.id);
  if (!t || !canMove(t)) return;
  const ang = ev => { const r = el.getBoundingClientRect(); return Math.atan2(ev.clientX - (r.left + r.width / 2), (r.top + r.height / 2) - ev.clientY); };
  rot = { el, id: t.id, f: typeof t.fy === 'number' ? -t.fy : POS0, moved: false };
  e.target.setPointerCapture(e.pointerId);
  e.target.onpointermove = ev => { rot.f = Math.round(ang(ev) / SCATTO) * SCATTO; rot.moved = true; giraEl(el, rot.f); };
  e.target.onpointerup = e.target.onpointercancel = () => {
    e.target.onpointermove = e.target.onpointerup = e.target.onpointercancel = null;
    const r0 = rot; rot = null; if (!r0 || !r0.moved) return;
    let fy = -r0.f; fy = Math.round(Math.atan2(Math.sin(fy), Math.cos(fy)) * 1000) / 1000;      // tra −π e π
    const t2 = S.tokens.find(x => x.id === r0.id);
    if (t2 && (typeof t2.fy !== 'number' || Math.abs(t2.fy - fy) > 1e-3)) { t2.fy = fy; setFacing(r0.id, fy); }
  };
}

/* ---------- trascinamento ---------- */
let drag = null;
// il pizzico con due dita (camera.js) annulla il trascinamento: la pedina torna dov'era
hooks.cancelTokDrag = () => {
  if (!drag) return;
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  window.removeEventListener('contextmenu', tappa, true);
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  drag.el.classList.remove('dragging', 'blocked'); drag.others.forEach(o => o.el.classList.remove('dragging'));
  drag = null; document.body.classList.remove('noSel'); renderTokens();
};
function tokenDown(e) {
  if (e.button !== 0 || S.tool !== 'move' || S.pinching) return;      // con gli altri strumenti il clic passa alla mappa
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, t = S.tokens.find(x => x.id === el.dataset.id);
  if (!t) return;
  if (hooks.mira && hooks.mira(t.id)) return;            // si sta scegliendo il bersaglio di un attacco (attacchi.js)
  if (soloConMuovi(t)) { select(t.id); return toast(AVVISO_MUOVI); }   // in combattimento: solo con «Muovi»
  const solo = isGm() && (e.ctrlKey || e.metaKey);
  // pedina che fa parte di una selezione multipla: si trascina tutta la selezione
  if (!solo && hooks.selDrag && hooks.selDrag(e, t.id, () => select(t.id))) return;
  select(t.id);
  if (!canMove(t)) return;
  const w = toWorld(e);
  // il gruppo si trascina insieme (Ctrl per il Master: solo questa pedina)
  const others = (solo ? [] : groupOf(t).filter(o => o.id !== t.id)).map(o => {
    const oe = $('tokens').querySelector('[data-id="' + o.id + '"]');
    return oe && { t: o, el: oe, fx: o.x, fy: o.y, left: parseFloat(oe.style.left), top: parseFloat(oe.style.top) };
  }).filter(Boolean);
  drag = { id: t.id, el, sx: w.x, sy: w.y, left: parseFloat(el.style.left), top: parseFloat(el.style.top), moved: false, fx: t.x, fy: t.y, size: t.size || 1, color: tokColor(t), step: STEP(t), solo, others, via: [] };
  if (others.some(o => (o.t.size || 1) >= 1)) drag.step = 1;
  window.addEventListener('pointermove', dragMove);
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragEnd);
  clearTimeout(tappaT); window.addEventListener('contextmenu', tappa, true);
}
// percorso personalizzato (come in Roll20): mentre si trascina col tasto sinistro, ogni clic destro fissa una tappa
// nella casella sotto la pedina; un altro clic destro sulla stessa casella la toglie. Al rilascio la pedina passa di lì
function tappa(e) {
  e.preventDefault(); e.stopPropagation();
  if (!drag || !drag.moved) return;
  const c = drag.cur || [drag.fx, drag.fy], v = drag.via, last = v[v.length - 1];
  if (last && last[0] === c[0] && last[1] === c[1]) v.pop();
  else if (!(c[0] === drag.fx && c[1] === drag.fy && !v.length) && v.length < 20) v.push(c);
  dragMove(drag.lastE);
}
let tappaT = 0;
const BAD = (x, y, sz) => onProp(x, y, sz) || !areaClear(x, y, sz);
function dragMove(e) {
  if (!drag || !e) return;
  drag.lastE = e;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return dragEnd();
  const p = toWorld(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
  if (!drag.moved) { if ((Math.abs(dx) + Math.abs(dy)) * S.cam.z < 5) return; drag.moved = true; document.body.classList.add('noSel'); drag.el.classList.add('dragging'); drag.others.forEach(o => o.el.classList.add('dragging')); }
  drag.el.style.left = (drag.left + dx) + 'px'; drag.el.style.top = (drag.top + dy) + 'px';
  const [cx, cy] = snap(drag, dx, dy);
  drag.cur = [cx, cy];
  // il resto del gruppo segue il dito esattamente come la pedina trascinata (al rilascio tutti cadono sulla stessa casella di scarto)
  drag.others.forEach(o => { o.el.style.left = (o.left + dx) + 'px'; o.el.style.top = (o.top + dy) + 'px'; });
  // per i giocatori: casella con un oggetto o nella nebbia = pedina e freccia rosse (al rilascio la pedina torna indietro)
  // anche le tappe devono essere libere
  const blocked = !isGm() && [[cx, cy]].concat(drag.via).some(([x, y]) => BAD(x, y, drag.size) || drag.others.some(o => BAD(o.t.x + x - drag.fx, o.t.y + y - drag.fy, o.t.size || 1)));
  drag.el.classList.toggle('blocked', blocked);
  drawArrow([[drag.fx, drag.fy]].concat(drag.via, [[cx, cy]]), drag.size, blocked ? '#e5534b' : drag.color);
}
// casella (o mezza casella per le minuscole) dove cade la pedina trascinata di dx, dy pixel
function snap(d, dx, dy) {
  const g = grid(), q = v => Math.max(0, Math.round(v / d.step) * d.step);
  if (d.step === 1 && d.size < 1) return [d.fx + Math.round(dx / g.size), d.fy + Math.round(dy / g.size)].map(v => Math.max(0, v));   // minuscola in un gruppo: a caselle intere
  return [q((d.left + dx - g.ox) / g.size), q((d.top + dy - g.oy) / g.size)];
}
async function dragEnd(e) {
  window.removeEventListener('pointermove', dragMove); window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
  tappaT = setTimeout(() => window.removeEventListener('contextmenu', tappa, true), 300);   // un clic destro appena dopo non apre il menu
  const d = drag; drag = null; document.body.classList.remove('noSel');
  $('arrows').querySelectorAll('.live').forEach(x => x.remove());
  if (!d) return;
  d.el.classList.remove('dragging', 'blocked');
  d.others.forEach(o => o.el.classList.remove('dragging'));
  if (!d.moved) return renderTokens();
  const [x, y] = snap(d, parseFloat(d.el.style.left) - d.left, parseFloat(d.el.style.top) - d.top);
  const t = S.tokens.find(k => k.id === d.id);
  const via = d.via.filter(([vx, vy]) => vx !== x || vy !== y);     // una tappa sulla casella d'arrivo non serve
  if (t && !isGm()) {
    const all = [];
    via.concat([[x, y]]).forEach(([px, py]) => { const ddx = px - d.fx, ddy = py - d.fy; all.push({ x: px, y: py, sz: t.size || 1 }, ...d.others.map(o => ({ x: o.t.x + ddx, y: o.t.y + ddy, sz: o.t.size || 1 }))); });
    if (all.some(a => onProp(a.x, a.y, a.sz))) { renderTokens(); return toast('In quella casella c\'è un oggetto', true); }
    if (all.some(a => !areaClear(a.x, a.y, a.sz))) { renderTokens(); return toast('Lì c\'è la nebbia: non puoi andarci', true); }
  }
  if (t && isGm()) { const ddx = x - d.fx, ddy = y - d.fy; d.others.forEach(o => { const ot = S.tokens.find(k => k.id === o.t.id); if (ot) { ot.x += ddx; ot.y += ddy; } }); }
  if (t) { t.x = x; t.y = y; }
  // chi trascina non vede camminare la pedina: è già dove l'ha lasciata (con un percorso invece lo percorre tutto)
  d.el.dataset.cx = x; d.el.dataset.cy = y;
  d.others.forEach(o => { o.el.dataset.cx = o.fx + x - d.fx; o.el.dataset.cy = o.fy + y - d.fy; });
  renderTokens();
  if (via.length && t) {
    walk2D(d.el, t, [d.fx, d.fy], [x, y], via);
    d.others.forEach(o => walk2D(o.el, o.t, [o.fx, o.fy], [o.fx + x - d.fx, o.fy + y - d.fy], via.map(([vx, vy]) => [o.fx + vx - d.fx, o.fy + vy - d.fy])));
  }
  // Firestore mostra subito la modifica qui e la invia agli altri; se viene rifiutata, torna indietro da sola
  try { await moveTo(t || { id: d.id }, x, y, d.solo, via); }
  catch (er) { if (!er.annullato) toast(er.message || errMsg(er), true); }
}
// freccia di movimento (visibile solo a chi trascina), anche spezzata nelle tappe del percorso: su ogni tappa un pallino
// con i metri fatti fin lì, a metà dell'ultimo tratto il totale. Regola 2024: ogni casella costa 1,5 m, anche in diagonale
const metri = m => m.toLocaleString('it-IT', { maximumFractionDigits: 1 });
export function drawArrow(pts, size, color) {
  const sv = $('arrows'); sv.querySelectorAll('.live').forEach(x => x.remove());
  const [fx, fy] = pts[0], [tx, ty] = pts[pts.length - 1];
  if (pts.length === 2 && fx === tx && fy === ty) return;
  const g = grid(), half = (size || 1) / 2, P = ([x, y]) => [g.ox + (x + half) * g.size, g.oy + (y + half) * g.size];
  const w = Math.max(3, g.size * .09), head = Math.max(12, g.size * .38), fs = Math.max(13, g.size * .34);
  const grp = svgEl(sv, 'g', { class: 'live' });
  const xy = pts.map(P), tot = [0];
  for (let i = 1; i < pts.length; i++) tot.push(tot[i - 1] + Math.max(Math.abs(pts[i][0] - pts[i - 1][0]), Math.abs(pts[i][1] - pts[i - 1][1])) * 1.5);
  // l'ultimo tratto si ferma al bordo della pedina, con la punta
  let [x1, y1] = xy[xy.length - 2], [x2, y2] = xy[xy.length - 1];
  if (x1 === x2 && y1 === y2 && xy.length > 2) [x1, y1] = xy[xy.length - 3];
  const ang = Math.atan2(y2 - y1, x2 - x1); x2 -= Math.cos(ang) * half * g.size; y2 -= Math.sin(ang) * half * g.size;
  const ex = x2 - Math.cos(ang) * head * .9, ey = y2 - Math.sin(ang) * head * .9;
  const linea = xy.slice(0, -1).concat([[ex, ey]]).map(p => p.join(',')).join(' ');
  svgEl(grp, 'polyline', { points: linea, fill: 'none', stroke: '#000', 'stroke-width': w + 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: .55 });
  svgEl(grp, 'polyline', { points: linea, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': (w * 3) + ' ' + (w * 1.6) });
  svgEl(grp, 'polygon', { points: [[x2, y2], [x2 - Math.cos(ang - .45) * head, y2 - Math.sin(ang - .45) * head], [x2 - Math.cos(ang + .45) * head, y2 - Math.sin(ang + .45) * head]].map(p => p.join(',')).join(' '), fill: color, stroke: '#000', 'stroke-width': 1.5 });
  const testo = (x, y, s, f) => { svgEl(grp, 'text', { x, y: y + f * .06, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': f, 'font-weight': 700, 'font-family': 'Inter, sans-serif' }).textContent = s; };
  // tappe: pallino con i metri percorsi fin lì
  for (let i = 1; i < xy.length - 1; i++) {
    const s = metri(tot[i]), f = fs * .8, r = Math.max(f * .95, s.length * f * .33);
    svgEl(grp, 'circle', { cx: xy[i][0], cy: xy[i][1], r, fill: 'rgba(15,12,8,.9)', stroke: color, 'stroke-width': 2.5, class: 'tappa' });
    testo(xy[i][0], xy[i][1], s, f);
  }
  const label = metri(tot[tot.length - 1]) + ' m';
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - fs * .9, tw = label.length * fs * .58 + fs * .9;
  svgEl(grp, 'rect', { x: mx - tw / 2, y: my - fs * .85, width: tw, height: fs * 1.45, rx: fs * .5, fill: 'rgba(15,12,8,.88)', stroke: color, 'stroke-width': 2, class: 'totale' });
  testo(mx, my, label, fs);
}

/* ---------- elenco e scheda della pedina ---------- */
// Giocatore: nella scheda Pedine vede e gestisce solo le sue pedine (personaggio, compagni), e può crearne di nuove
const MAX_MINE = 4;
function renderMyList(box) {
  const mine = S.tokens.filter(t => t.owner === S.user.uid).sort((a, b) => shownName(a).localeCompare(shownName(b)));
  const h = document.createElement('div'); h.className = 'tsec'; h.textContent = 'Le mie pedine'; box.appendChild(h);
  mine.forEach(t => {
    const d = document.createElement('div'); d.className = 'titem' + (S.selected === t.id ? ' sel' : '');
    d.innerHTML = '<span class="sw"></span><span class="n"></span>';
    d.querySelector('.sw').style.background = t.img ? 'center/cover url("' + t.img.replace(/"/g, '%22') + '")' : tokColor(t);
    d.querySelector('.n').textContent = shownName(t);
    d.onclick = () => select(S.selected === t.id ? null : t.id);
    box.appendChild(d);
  });
  if (mine.length < MAX_MINE) {
    const b = document.createElement('button'); b.className = 'btn pri wide'; b.id = 'addMine';
    b.textContent = mine.length ? '＋ Crea un\'altra pedina (compagno, famiglio…)' : '＋ Crea la mia pedina';
    b.onclick = () => createMine(mine.length);
    box.appendChild(b);
  }
  const p = document.createElement('p'); p.className = 'small muted thint';
  p.textContent = mine.length ? 'Clic su una pedina per cambiarne nome, immagine e barre o aprire la scheda del personaggio.' : 'Crea la pedina del tuo personaggio: comparirà al centro della mappa, poi la muovi tu.';
  box.appendChild(p);
  charsSection(box, mine);
}
/* ---------- personaggi dell'account: «Porta al tavolo» ---------- */
// I personaggi stanno in users/{uid}/chars/{id} (la scheda intera, più immagine e ritaglio per la pedina).
// Portarlo al tavolo crea una pedina collegata (tokenPriv.char = { u, c }) e segna nel personaggio il tavolo (table),
// così il Master di quel tavolo può leggere e correggere la scheda. Un personaggio già in un altro tavolo si duplica
// (copia indipendente) oppure si sposta.
const CH = { list: null, unsub: null };
function watchChars() {
  if (CH.unsub || !S.user) return;
  CH.unsub = onSnapshot(collection(db, 'users', S.user.uid, 'chars'), sn => {
    CH.list = sn.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || '')));
    if (!isGm()) renderTokList();
  }, () => { CH.list = []; });
}
function charsSection(box, mine) {
  watchChars();
  const here = new Set(S.tokens.filter(t => t.char).map(t => t.char.c));
  const free = (CH.list || []).filter(c => !here.has(c.id));
  if (!free.length || mine.length >= MAX_MINE) return;
  const h = document.createElement('div'); h.className = 'tsec'; h.textContent = 'I miei personaggi'; box.appendChild(h);
  free.forEach(c => {
    const d = document.createElement('div'); d.className = 'titem charItem';
    const other = c.table && c.table !== tid;
    d.innerHTML = '<span class="sw"></span><span class="n"></span><span class="charBtns"></span>';
    d.querySelector('.sw').style.background = c.tokImg ? 'center/cover url("' + c.tokImg.replace(/"/g, '%22') + '")' : 'var(--panel2)';
    d.querySelector('.n').textContent = c.nome || 'Senza nome';
    const bt = (label, fn, title) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = label; b.title = title || ''; b.onclick = e => { e.stopPropagation(); fn(); }; d.querySelector('.charBtns').appendChild(b); };
    if (other) {
      bt('Duplica qui', () => bringChar(c, true), 'È già in un altro tavolo: qui arriva una copia indipendente');
      bt('Sposta qui', () => bringChar(c, false), 'Lo togli dall\'altro tavolo e lo porti in questo');
    } else bt('Porta al tavolo', () => bringChar(c, false));
    box.appendChild(d);
  });
}
async function bringChar(c, dup) {
  const u = S.user.uid;
  let cid = c.id;
  try {
    if (dup) {                                     // copia indipendente per questo tavolo (stesse immagini)
      cid = doc(collection(db, 'users', u, 'chars')).id;
      const copy = Object.assign({}, c); delete copy.id;
      await setDoc(doc(db, 'users', u, 'chars', cid), Object.assign(copy, { table: tid, ts: Date.now() }));
    } else await updateDoc(doc(db, 'users', u, 'chars', cid), { table: tid });
    const id = doc(collection(db, 'tables', tid, 'tokens')).id, cell = freeCellNearCenter(1), mx = hpMax(c);
    const t = { id, name: String(c.nome || 'Personaggio').slice(0, 40), color: '', x: cell.x, y: cell.y, size: 1, owner: u, scene: S.scene, hp: mx, maxHp: mx, hpHide: false, bars: [],
      createdAt: Date.now(), char: { u, c: cid } };
    if (c.tokImg) { t.img = c.tokImg; t.imgPath = c.tokImgPath || ''; }
    if (okUrlModello(c.m3url)) { t.m3u = c.m3url; t.m3h = +c.m3h || 1.75; }   // il suo modello 3D
    const b = writeBatch(db);
    b.set(ref('tokens', id), pubForm(t)); b.set(ref('tokenPriv', id), privForm(t));
    await b.commit();
    select(id); toast((c.nome || 'Il personaggio') + ' è al tavolo');
  } catch (er) { toast(errMsg(er), true); }
}
// pedina nuova del giocatore: nella scena in onda, nella casella libera più vicina al centro della sua vista
async function createMine(n) {
  const me = (S.members.find(m => m.id === S.user.uid) || {}).name || 'Personaggio', id = doc(collection(db, 'tables', tid, 'tokens')).id;
  const c = freeCellNearCenter(1);
  const t = { id, name: (n ? me + ' ' + (n + 1) : me).slice(0, 40), color: '', x: c.x, y: c.y, size: 1, owner: S.user.uid, scene: S.scene, hp: 10, maxHp: 10, hpHide: false, bars: [], createdAt: Date.now() };
  try {
    const b = writeBatch(db);
    b.set(ref('tokens', id), pubForm(t)); b.set(ref('tokenPriv', id), privForm(t));
    await b.commit();
    select(id); toast('Pedina creata: dalle un nome e un\'immagine');
  } catch (er) { toast(errMsg(er), true); }
}
// il giocatore elimina una sua pedina (con la scheda del personaggio)
async function deleteMine(t) {
  const b = writeBatch(db);
  b.delete(ref('tokens', t.id)); b.delete(ref('tokenPriv', t.id)); b.delete(ref('sheets', t.id));
  await b.commit();
  if (t.char && t.char.u === S.user.uid) updateDoc(doc(db, 'users', t.char.u, 'chars', t.char.c), { table: '' }).catch(() => {});   // il personaggio resta nell'account
  dropImage(t.imgPath, t.id);
}
// sezioni della scheda Pedine che si riducono con un clic sull'intestazione (si ricordano su questo dispositivo)
const SEC_KEY = 'tv_secShut', shutSecs = new Set((() => { try { return JSON.parse(localStorage.getItem(SEC_KEY)) || []; } catch (e) { return []; } })());
export const secShut = k => shutSecs.has(k);
export function secToggle(k) {
  if (shutSecs.has(k)) shutSecs.delete(k); else shutSecs.add(k);
  try { localStorage.setItem(SEC_KEY, JSON.stringify([...shutSecs])); } catch (e) { /* niente */ }
}
export function secHead(k, label, redraw) {
  const h = document.createElement('div'); h.className = 'tsec coll' + (secShut(k) ? ' shut' : ''); h.dataset.sec = k;
  h.innerHTML = '<span class="car">▾</span><span class="lbl"></span>'; h.querySelector('.lbl').textContent = label;
  h.title = secShut(k) ? 'Mostra' : 'Riduci';
  h.onclick = () => { secToggle(k); redraw(); };
  return h;
}
// Elenco delle pedine della scena che si guarda (sopra, per il Master, c'è la libreria: libreria.js)
function renderTokList() {
  const box = $('tlist');
  box.innerHTML = '';
  if (!isGm()) return renderMyList(box);
  if (isGm()) box.appendChild(secHead('scene', 'In questa scena (' + S.tokens.length + ')', renderTokList));
  const shut = isGm() && secShut('scene');
  if (!shut) S.tokens.slice().sort((a, b) => (a.owner ? 0 : 1) - (b.owner ? 0 : 1) || shownName(a).localeCompare(shownName(b))).forEach(t => {
    const d = document.createElement('div'); d.className = 'titem' + (S.selected === t.id ? ' sel' : '');
    d.innerHTML = '<span class="sw"></span><span class="n"></span>';
    d.querySelector('.sw').style.background = t.img ? 'center/cover url("' + t.img.replace(/"/g, '%22') + '")' : tokColor(t);
    d.querySelector('.n').textContent = shownName(t);
    d.onclick = () => select(S.selected === t.id ? null : t.id);   // clic apre la scheda, riclic la chiude (la mappa resta ferma)
    box.appendChild(d);
  });
  if (!S.tokens.length && !shut) { const p = document.createElement('p'); p.className = 'small muted'; p.textContent = isGm() ? 'Nessuna pedina sulla mappa: trascinane una dalla libreria.' : 'Il Master non ha ancora messo pedine.'; box.appendChild(p); }
  if (hooks.renderLib) hooks.renderLib();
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
    // il giocatore gestisce la sua pedina: nome, colore, immagine, taglia, scheda del personaggio, barre; può eliminarla
    ed.innerHTML =
      '<div class="row"><label>Nome</label><input type="text" id="eName" maxlength="40"><input type="color" id="eColor" title="Colore del contorno"><button class="btn" id="eColorDef" title="Contorno predefinito (verde)">↺</button></div>' +
      '<div class="row imgRow"><label>Immagine</label><img class="thumb" id="eThumb" alt="" hidden>' +
      '<label class="btn" style="min-width:0;margin:0">' + ic('immagine') + ' Scegli…<input type="file" id="eImg" accept="image/*" hidden></label>' +
      '<button class="btn danger" id="eImgDel" title="Togli l\'immagine">✕</button></div>' +
      '<div class="row"><label>Taglia</label>' + sizeSelect('eSize') + '</div>' + m3Row() +
      '<div class="row"><button class="btn wide" id="eChar">' + ic('scheda') + ' Scheda del personaggio</button></div>' +
      '<div id="barsEd"></div><p class="small muted">Condizioni: tasto destro sulla pedina.</p>' +
      '<div class="row" style="margin-top:8px"><button class="btn danger" id="eDel" style="margin-left:auto">' + ic('cestino') + ' Elimina la mia pedina</button></div>';
    const q = x => ed.querySelector(x);
    q('#eName').value = t.name; q('#eColor').value = tokColor(t); q('#eSize').value = String(t.size || 1);
    if (t.img) { q('#eThumb').src = t.img; q('#eThumb').hidden = false; }
    q('#eImgDel').hidden = !t.img; q('#eColorDef').hidden = !(t.color && t.color !== OLD_COLOR);
    q('#eName').onchange = e => set({ name: e.target.value.trim().slice(0, 40) || 'Personaggio' });
    q('#eColor').onchange = e => { set({ color: e.target.value }); q('#eColorDef').hidden = false; };
    q('#eColorDef').onclick = () => { set({ color: '' }); q('#eColorDef').hidden = true; q('#eColor').value = tokColor(Object.assign({}, t, { color: '' })); };
    q('#eSize').onchange = e => set({ size: Number(e.target.value) });
    m3Wire(ed, t, set);
    q('#eChar').onclick = () => hooks.openCharSheet && hooks.openCharSheet(t.id);
    q('#eImg').onchange = async e => {
      const file = e.target.files[0]; e.target.value = '';
      const blob = await openCrop(file); if (!blob) return;
      try {
        toast('Caricamento dell\'immagine…');
        const old = (anyTok(t.id) || {}).imgPath, up = await uploadTokenImage(blob, false);
        change(t.id, up); dropImage(old, t.id); toast('Immagine applicata ✔');
      } catch (er) { toast(errMsg(er), true); }
    };
    q('#eImgDel').onclick = () => { const old = t.imgPath; change(t.id, { img: '', imgPath: '' }); dropImage(old, t.id); };
    q('#eDel').onclick = async e => {
      if (!confirmInline(e.currentTarget)) return;
      try { if (hooks.avvisoSchede && !(await hooks.avvisoSchede([t]))) return; await deleteMine(t); select(null); toast('Pedina eliminata'); } catch (er) { toast(errMsg(er), true); }
    };
  } else {
    const opts = '<option value="">Master (PNG o mostro)</option>' + S.members.filter(m => m.role === 'player').map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    ed.innerHTML =
      '<div class="row"><label>Nome</label><input type="text" id="eName" maxlength="40"><input type="color" id="eColor" title="Colore del contorno"><button class="btn" id="eColorDef" title="Contorno predefinito (verde per i giocatori, rosso per le creature)">↺</button></div>' +
      '<div class="row"><label>CA</label><input type="number" id="eCa" style="width:80px;flex:none"><span class="small muted">vista solo da te e dal proprietario</span></div>' +
      '<div class="row imgRow"><label>Immagine</label><img class="thumb" id="eThumb" alt="" hidden>' +
      '<label class="btn" style="min-width:0;margin:0">' + ic('immagine') + ' Scegli…<input type="file" id="eImg" accept="image/*" hidden></label>' +
      '<button class="btn danger" id="eImgDel" title="Togli l\'immagine">✕</button></div>' +
      (t.mon ? '<div class="row"><label style="min-width:0"><input type="checkbox" id="eImgAll" checked> Usa l\'immagine per tutte le creature di questo tipo</label></div>' +
        '<div class="row"><button class="btn wide" id="eSheet">' + ic('diario') + ' Scheda della creatura e tiri</button></div>' : '') +
      '<div class="row"><label>Taglia</label>' + sizeSelect('eSize') + '</div>' + m3Row() + lightRowHTML() +
      '<div class="row"><label>Controllata da</label><select id="eOwner">' + opts + '</select></div>' +
      (isPlayer(t.owner) ? '' : '<div class="row"><label style="min-width:0"><input type="checkbox" id="eNv"> Nome visibile ai giocatori</label></div>') +
      '<div class="row"><label style="min-width:0"><input type="checkbox" id="eAll"> Presente in tutte le scene (PG, compagni)</label></div>' +
      '<div class="row"><label style="min-width:0"><input type="checkbox" id="eHid"> Nascosta ai giocatori' + (t.fogHidden ? ' (dalla nebbia)' : '') + '</label>' +
      '</div><div class="row">' + (isPlayer(t.owner) ? '' : '<button class="btn" id="eLib" title="Crea nella libreria un modello uguale a questa pedina, da trascinare sulla mappa quando serve">⤒ Salva nella libreria</button>') +
      '<button class="btn danger" id="eDel" style="margin-left:auto" title="Toglie la pedina dalla mappa (Canc); il modello nella libreria resta">' + ic('cestino') + ' Elimina</button></div>' +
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
    m3Wire(ed, t, set);
    bindLightRow(ed, t, set);
    // assegnata a un giocatore: deve vederla per poterla muovere, quindi diventa visibile (anche il nome)
    ed.querySelector('#eOwner').onchange = e => {
      const f = { owner: e.target.value };
      if (f.owner) { f.hidden = false; f.nv = true; ed.querySelector('#eHid').checked = false; const nv = ed.querySelector('#eNv'); if (nv) nv.checked = true; }
      set(f);
    };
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
    const lb = ed.querySelector('#eLib'); if (lb) lb.onclick = () => hooks.libFromTok && hooks.libFromTok(anyTok(t.id) || t);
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
  // barre: la scheda si ridisegna subito a ogni clic (− / ＋ partono dal valore aggiornato); i campi in cui si scrive non vengono toccati
  renderBarsEd(ed.querySelector('#barsEd'), t, f => change(t.id, f));
}

// pedina di un'altra scena (non in S.tokens): si aggiorna direttamente l'immagine nel database
function saveImgOther(p, up) {
  updateDoc(ref(hid[p.id] ? 'gmTokens' : 'tokens', p.id), up).catch(() => {});
}
// il file dell'immagine si elimina solo se nessun'altra pedina (di nessuna scena) lo usa
// (anche i modelli della libreria usano gli stessi file: le copie sulla mappa condividono l'immagine del modello)
export const imgInUse = (path, exceptId) => [...Object.values(pub), ...Object.values(hid)].some(p => p.id !== exceptId && p.imgPath === path)
  || !!(hooks.libImgUsed && hooks.libImgUsed(path, exceptId));
export function dropImage(path, exceptId) {
  if (path && !imgInUse(path, exceptId)) deleteTokenImage(path);
}
// nomi delle copie nuove: la numerazione continua quella delle pedine con lo stesso nome (in tutte le scene)
// «Goblin», poi «Goblin 2», «Goblin 3»…; se se ne creano più insieme e non ce n'è nessuna, partono da «Goblin 1»
export function nextNames(base, qty) {
  base = String(base || 'Creatura').replace(/\s+\d+$/, '').slice(0, 34) || 'Creatura';
  const rx = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: (\\d+))?$');
  let max = 0, any = false;
  allRaw().forEach(t => { const m = rx.exec(t.name || ''); if (m) { any = true; max = Math.max(max, m[1] ? Number(m[1]) : 1); } });
  if (!any && qty === 1) return [base];
  return Array.from({ length: qty }, (_, i) => base + ' ' + (max + i + 1));
}

// Trascinare qualcosa dall'elenco (un modello della libreria, un personaggio) sulla mappa: sopra la mappa si vede la
// pedina vera, centrata sotto il cursore; rilasciando, drop(casella) (la casella più vicina). look = { name, img, color, size }
export const listDrag = { justDropped: false };
export function dragOntoMap(e, look, drop) {
  if (e.button !== 0 || S.mode3d) return;
  e.preventDefault();                                   // niente selezione del testo del pannello mentre si trascina
  const sx = e.clientX, sy = e.clientY, sz = look.size >= 1 ? look.size : 1;
  let started = false, ghost = null, cell = null;
  const cellAt = ev => { const g = grid(), p = toWorld(ev); return { x: Math.max(0, Math.round((p.x - g.ox) / g.size - sz / 2)), y: Math.max(0, Math.round((p.y - g.oy) / g.size - sz / 2)) }; };
  const mk = () => {
    const g = grid(), s = sz * g.size, el = document.createElement('div');
    el.className = 'token listGhost' + (look.img ? ' hasImg' : '');
    el.innerHTML = '<img class="face" alt="" draggable="false"' + (look.img ? '' : ' hidden') + '><span class="ini"></span><span class="nm"></span>';
    if (look.img) el.querySelector('.face').src = look.img;
    el.querySelector('.ini').textContent = look.name ? initials(look.name) : '?';
    el.querySelector('.nm').textContent = look.name || '';
    el.style.width = el.style.height = s + 'px'; el.style.borderColor = tokColor(look); el.style.fontSize = Math.max(10, s * .36) + 'px';
    $('tokens').appendChild(el); return el;
  };
  const mv = ev => {
    if (!started) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; started = true; document.body.classList.add('noSel'); }
    ev.preventDefault();
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const onMap = !!(el && el.closest('#viewport') && !el.closest('#side, #toolbar, #propPanel'));
    if (!onMap) { if (ghost) ghost.hidden = true; cell = null; return; }
    if (!ghost) ghost = mk();
    const g = grid(), p = toWorld(ev), half = sz * g.size / 2; cell = cellAt(ev); ghost.hidden = false;
    ghost.style.left = (p.x - half) + 'px'; ghost.style.top = (p.y - half) + 'px';
  };
  const up = ev => {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    document.body.classList.remove('noSel');
    if (ghost) ghost.remove();
    if (!started) return;
    listDrag.justDropped = true; setTimeout(() => { listDrag.justDropped = false; }, 0);
    if (cell && ev.type === 'pointerup') drop(cell);
  };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
// casella libera più vicina al centro della vista (per «Sulla mappa» senza trascinare)
// caselle libere vicino al centro della vista, per n pedine di lato size (una accanto all'altra, senza sovrapporsi)
export function freeCells(n, size) {
  const r = vp.getBoundingClientRect(), g = grid(), c = toWorld({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  const sz = size >= 1 ? size : 1, x0 = Math.max(0, Math.floor((c.x - g.ox) / g.size)), y0 = Math.max(0, Math.floor((c.y - g.oy) / g.size));
  const taken = S.tokens.map(t => [t.x, t.y, t.size >= 1 ? t.size : 1]), out = [];
  const free = (x, y) => !taken.some(([tx, ty, ts]) => x < tx + ts && x + sz > tx && y < ty + ts && y + sz > ty);
  for (let rad = 0; rad < 40 && out.length < n; rad++) for (let dy = -rad; dy <= rad && out.length < n; dy++) for (let dx = -rad; dx <= rad && out.length < n; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
    const x = x0 + dx * sz, y = y0 + dy * sz;
    if (x < 0 || y < 0 || !free(x, y)) continue;
    out.push({ x, y }); taken.push([x, y, sz]);
  }
  while (out.length < n) out.push({ x: x0, y: y0 });
  return out;
}
export const freeCellNearCenter = size => freeCells(1, size)[0];
// PF tirati con i dadi vita («2d8+2»): 0 se la formula non ha dadi
export function rollHd(f) {
  let total = 0, ok = false;
  for (const m of String(f || '').replace(/\s/g, '').replace(/−/g, '-').matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    const sign = m[1] === '-' ? -1 : 1, t = m[2];
    if (t.includes('d')) {
      const [n, sd] = t.split('d').map(Number), arr = new Uint32Array(Math.min(100, n || 1));
      crypto.getRandomValues(arr); total += sign * arr.reduce((a, v) => a + (v % (sd || 1)) + 1, 0); ok = true;
    } else total += sign * Number(t);
  }
  return ok ? Math.max(1, total) : 0;
}
// tendina della taglia (scheda della pedina e scheda del modello della libreria)
export const sizeSelect = id => '<select id="' + id + '"><option value="0.5">Minuscola (¼ di casella)</option><option value="1">Media/Piccola (1)</option><option value="2">Grande (2×2)</option><option value="3">Enorme (3×3)</option><option value="4">Mastodontica (4×4)</option></select>';

const renderAll = () => { renderTokens(); renderTokList(); renderEditor(); };
on('pedine', () => { renderAll(); refreshTokMenu(); });
// solo l'orientamento è cambiato: si girano le pedine 2D (tranne quella che sto girando io a mano)
on('sguardi', () => S.tokens.forEach(t => {
  if (typeof t.fy !== 'number' || (rot && rot.id === t.id)) return;
  const el = $('tokens').querySelector('.token[data-id="' + t.id + '"]'); if (el) giraEl(el, -t.fy);
}));
on('membri', merge);               // il proprietario decide quali PF sono pubblici
on('scena', merge);                 // cambio di scena: si mostrano le pedine della nuova
on('nebbia', merge);                // la nebbia nasconde mostri e PNG ai giocatori
on('selezione', renderAll);
on('mappa', renderTokens);
on('turno', renderTokens);           // anello sulla pedina di turno
