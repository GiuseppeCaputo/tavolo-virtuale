// Scheda del personaggio (regole 2024): finestra spostabile e ridimensionabile, una pagina sola come la
// scheda ufficiale (valori principali, cariche, caratteristiche con TS e abilità, attacchi, incantesimi,
// privilegi, riposi e zaino). ✏️ Modifica = si compila; 🎲 Gioca = i valori sono fissi e si clicca per tirare.
// La compila il giocatore (proprietario della pedina); il Master può aprirla e correggerla.
// Dati: tables/{tid}/sheets/{pedina} (li leggono il Master e il proprietario). I PF attuali, i tiri contro
// la morte e l'Indebolimento sono quelli della pedina; i PF massimi calcolati si copiano sulla pedina.
import { luceSu } from './luci.js';
import { auto } from './regoleauto.js';
import { ic } from '../icone.js';
import { db, doc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, getDoc } from '../firebase.js';
import { $, S, tid, isGm, hooks, on, toast, errMsg, esc, confirmInline, phone } from './stato.js';
import * as R from './regole.js';
import * as K from './condizioni.js';
import * as MT from './mattoncini.js';
import { cleanDs } from './tirimorte.js';
import { slotsHTML, hasSpells, spellPage, spellFormula, castSpell, wireCatalog } from './incantesimi.js';
import { itemPic, pickItemImage, applyPick, rarCls, RARITA_LISTA } from './oggettiimg.js';
import { RARITA, weaponCatalogHTML, armorSelectHTML, itemCatalogHTML, wireEquip, armorWorn, stealthDis, strengthShort } from './equipaggiamento.js';
import { notaTiro } from './perche.js';

export const win = $('shWin');
export const W = { id: null, s: null, unsub: null, mode: 'play', tab: 'main', adv: 0, saveT: 0, dirty: false, remote: null, lvSel: {}, spOpen: {}, spf: { q: '', prep: false }, cat: { open: false, q: '', cl: null, lv: '' }, wcat: { open: false, q: '', f: '' }, icat: { open: false, q: '', f: '' }, invOpen: {}, invInfo: {} };
// dove sta la scheda: nell'account del giocatore se la pedina è collegata a un suo personaggio (t.char = { u, c }),
// altrimenti nel tavolo (tables/{tid}/sheets/{pedina})
const ref = id => doc(db, 'tables', tid, 'sheets', id);
const charRef = ch => doc(db, 'users', ch.u, 'chars', ch.c);
export const sheetRef = t => t && t.char && t.char.u && t.char.c ? charRef(t.char) : ref(t.id);
// fuori dal tavolo (pagina del personaggio) non c'è una pedina: se ne usa una finta, con i PF al massimo
export const tok = () => W.solo ? W.fake : S.tokens.find(t => t.id === W.id);
export const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const SIZES = ['Minuscola', 'Piccola', 'Media', 'Grande', 'Enorme', 'Mastodontica'];
export const SLV = ['Trucchetto', '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°'];

const blank = t => R.blankSheet(t.name, t.owner);
// completa una scheda salvata con i campi che mancano (schede vecchie o parziali)
export function fill(s, t) {
  const b = blank(t || {});
  for (const k in b) if (s[k] === undefined || s[k] === null) s[k] = b[k];
  ['ab', 'ini', 'ac', 'hp', 'prof', 'spell', 'inv'].forEach(k => { for (const j in b[k]) if (s[k][j] === undefined) s[k][j] = b[k][j]; });
  if (!Array.isArray(s.spell.slots) || s.spell.slots.length !== 9) s.spell.slots = b.spell.slots;
  for (const j in b.inv.coins) if (s.inv.coins[j] === undefined) s.inv.coins[j] = 0;
  // versione precedente: risorse con «c» (rimaste) → «u» (usate); privilegi e talenti in testo libero → elenco
  s.spell.list.forEach(sp => { ['kind', 'up'].forEach(k => { if (sp[k] === undefined) sp[k] = ''; }); if (!sp.sab) sp.sab = 'des'; if (sp.scale === undefined) sp.scale = true; });
  if (typeof s.conc !== 'string') s.conc = '';
  s.atk.forEach(w => { if (w.mast) w.mast = R.masteryName(w.mast); });     // padronanze con i nomi ufficiali
  s.res.forEach(r => { if (r.u === undefined) { r.u = Math.max(0, (Number(r.m) || 0) - (Number(r.c) || 0)); delete r.c; } });
  if (typeof s.features === 'string' || typeof s.feats === 'string') {
    if (s.feats) s.featList.push({ n: 'Talenti', src: '', d: s.feats });
    if (s.features) s.featList.push({ n: 'Privilegi e tratti', src: '', d: s.features });
    delete s.feats; delete s.features;
  }
  return s;
}

/* ---------- apertura ---------- */
export function openSheet(id) {
  const t = S.tokens.find(x => x.id === id);
  if (!t) return;
  if (!isGm() && t.owner !== S.user.uid) return toast('Puoi aprire solo la scheda della tua pedina', true);
  if (t.mon) return hooks.openSheet && hooks.openSheet(t);       // creatura del bestiario: la sua scheda
  if (W.id === id && !win.hidden) return;
  close();
  W.id = id; W.s = null; W.adv = 0; W.tab = 'main'; W.lvSel = {}; W.spOpen = {}; W.spf = { q: '', prep: false }; W.cat = { open: false, q: '', cl: null, lv: '' }; W.wcat = { open: false, q: '', f: '' }; W.icat = { open: false, q: '', f: '' }; W.invOpen = {};
  win.hidden = false; place();
  win.innerHTML = '<div class="shHead"><b>' + ic('scheda') + ' Scheda</b><span class="shGrow"></span><button class="cbIcon" id="shX" title="Chiudi">✕</button></div><div class="shBody"><p class="muted small" style="padding:12px">Caricamento…</p></div>';
  win.querySelector('#shX').onclick = close;
  W.ref = sheetRef(t); W.char = t.char || null;
  W.unsub = onSnapshot(W.ref, snap => {
    const tt = tok();
    if (!snap.exists()) {
      if (W.char && !W.s) { toast('Il personaggio collegato a questa pedina non c\'è più', true); W.char = null; W.ref = ref(id); }
      if (!W.s) { W.s = blank(tt || {}); W.mode = 'edit'; render(); }
      return;
    }
    const data = fill(snap.data(), tt);
    if (!W.s) {
      W.s = data; W.mode = 'play'; render();
      if (isGm() && tt && data.owner !== (tt.owner || '')) { W.s.owner = tt.owner || ''; touch(); }   // la pedina ha cambiato proprietario
      return;
    }
    if (W.dirty || (snap.metadata && snap.metadata.hasPendingWrites)) return;      // le mie modifiche non ancora salvate vincono
    if (win.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { W.remote = data; return; }
    W.s = data; render();
  }, er => { toast(errMsg(er), true); close(); });
}
hooks.openCharSheet = openSheet;
// pagina del personaggio (personaggio.html): la scheda dell'account, solo in Modifica, a tutta pagina
export function openAccountSheet(u, c) {
  W.solo = true; W.id = 'solo'; W.mode = 'edit'; W.s = null; W.char = { u, c }; W.ref = charRef(W.char);
  W.fake = { id: 'solo', owner: u, name: '', hp: 0 };
  hooks.changeTok = hooks.changeTok || ((id, f) => { Object.assign(W.fake, f); render(); });
  win.hidden = false; win.classList.add('solo');
  win.innerHTML = '<div class="shBody"><p class="muted small" style="padding:12px">Caricamento…</p></div>';
  W.unsub = onSnapshot(W.ref, snap => {
    if (!snap.exists()) { win.innerHTML = '<div class="shBody"><p class="muted" style="padding:16px">Personaggio non trovato.</p></div>'; return; }
    const data = fill(snap.data(), W.fake);
    if (!W.s) { W.s = data; render(); return; }
    if (W.dirty || (snap.metadata && snap.metadata.hasPendingWrites)) return;
    if (win.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { W.remote = data; return; }
    W.s = data; render();
  }, er => toast(errMsg(er), true));
}
// una scheda rimasta solo nel tavolo diventa un personaggio dell'account di chi la salva (giocatore, o Master per i
// suoi PNG). data: la scheda (se manca si legge); table: il tavolo dove resta collegata ('' se la pedina se ne va)
export async function schedaInAccount(t, data, table) {
  if (!data) { const sn = await getDoc(ref(t.id)); if (!sn.exists()) return null; data = sn.data(); }
  const u = S.user.uid, c = doc(collection(db, 'users', u, 'chars')).id;
  await setDoc(charRef({ u, c }), Object.assign(JSON.parse(JSON.stringify(data)), { owner: u, table: table === undefined ? tid : table,
    nome: String(data.nome || t.name || 'Personaggio').slice(0, 40), img: data.img || '', imgPath: data.imgPath || '', tokImg: t.img || '', tokImgPath: t.imgPath || '', ts: Date.now() }));
  return { u, c };
}
// la scheda di una pedina diventa un personaggio dell'account (resta collegata alla pedina di questo tavolo)
async function toAccount(t) {
  try {
    const ch = await schedaInAccount(t, W.s);
    await updateDoc(doc(db, 'tables', tid, 'tokenPriv', t.id), { char: ch });
    await deleteDoc(ref(t.id)).catch(() => {});
    t.char = ch;
    W.dirty = false; const id = t.id; close(); openSheet(id);
    toast('Scheda salvata nei tuoi personaggi');
  } catch (er) { toast(errMsg(er), true); }
}
// Prima di eliminare pedine: quelle con una scheda rimasta solo nel tavolo (non salvata in un account) la perderebbero.
// Avvisa e lascia scegliere: salvarle nei propri personaggi (le proprie pedine; il Master anche i PNG) ed eliminare,
// eliminare tutto, o annullare. Risponde true se si può procedere con l'eliminazione.
export async function avvisoSchede(toks) {
  const sole = [];
  for (const t of toks.filter(x => !x.char)) {
    try { const sn = await getDoc(ref(t.id)); if (sn.exists()) sole.push([t, sn.data()]); } catch (e) { /* non leggibile: niente avviso */ }
  }
  if (!sole.length) return true;
  const mia = t => t.owner === S.user.uid || (isGm() && !t.owner);
  const salvabili = sole.filter(([t]) => mia(t)), altre = sole.filter(([t]) => !mia(t));
  return new Promise(res => {
    const m = $('modal'), body = $('modalBody');
    const nomi = l => l.map(([t]) => '<b>' + esc(t.name || 'Senza nome') + '</b>').join(', ');
    body.innerHTML = '<h3 style="margin-top:0">' + ic('scheda') + ' Scheda non salvata</h3>' +
      (salvabili.length ? '<p>' + nomi(salvabili) + ': la scheda è solo in questo tavolo. Eliminando la pedina si perde, a meno che non la salvi nei tuoi personaggi (la ritrovi nella pagina iniziale e la riporti in qualsiasi tavolo).</p>' : '') +
      (altre.length ? '<p>' + nomi(altre) + ': la scheda è solo in questo tavolo e appartiene a un giocatore: eliminando la pedina si perde' + (isGm() ? ' (puoi annullare con Ctrl+Z)' : '') + '.</p>' : '') +
      '<div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px">' +
      '<button class="btn" data-r="no">Annulla</button><button class="btn danger" data-r="del">Elimina anche la scheda</button>' +
      (salvabili.length ? '<button class="btn pri" data-r="save">' + ic('scheda') + ' Salva nei miei personaggi ed elimina</button>' : '') + '</div>';
    m.hidden = false;
    const fine = v => { m.hidden = true; body.innerHTML = ''; $('modalClose').removeEventListener('click', chiudi); res(v); };
    const chiudi = () => fine(false);
    $('modalClose').addEventListener('click', chiudi);
    body.querySelectorAll('[data-r]').forEach(b => { b.onclick = async () => {
      const r = b.dataset.r;
      if (r === 'no') return fine(false);
      if (r === 'del') return fine(true);
      b.disabled = true;
      try {
        for (const [t, d] of salvabili) await schedaInAccount(t, d, '');
        toast(salvabili.length > 1 ? salvabili.length + ' schede salvate nei tuoi personaggi' : 'Scheda salvata nei tuoi personaggi');
        fine(true);
      } catch (er) { b.disabled = false; toast(errMsg(er), true); }
    }; });
  });
}
export function close() {
  if (W.solo) { if (W.dirty) save(true); location.href = 'index.html'; return; }
  if (W.unsub) W.unsub(); W.unsub = null;
  if (W.dirty) save(true);
  W.id = null; W.s = null; win.hidden = true; win.innerHTML = '';
}
win.addEventListener('focusout', () => setTimeout(() => {
  if (W.remote && !W.dirty && !win.contains(document.activeElement)) { W.s = W.remote; W.remote = null; render(); }
}, 0));

/* ---------- salvataggio ---------- */
// una modifica mia rende vecchia la copia remota messa da parte mentre scrivevo (si salva comunque la scheda intera)
// oggetto arrivato dal Master (doni.js) mentre la scheda di quel personaggio è aperta: entra anche qui
hooks.sheetLocal = (path, fn) => {
  if (!W.s || !W.id) return;
  const r = W.ref || ref(W.id); if (!r || r.path !== path) return;
  fn(W.s); W.remote = null; render();
};
export function touch() { W.dirty = true; W.remote = null; clearTimeout(W.saveT); W.saveT = setTimeout(() => save(), 700); }
async function save(now) {
  clearTimeout(W.saveT);
  if (!W.s || !W.id) return;
  const id = W.id, data = JSON.parse(JSON.stringify(W.s));
  W.dirty = false;
  try { await setDoc(W.ref || ref(id), data); } catch (er) { toast(errMsg(er), true); }
  if (!W.solo) syncTok(data, id);
}
// PF massimi calcolati → pedina
function syncTok(s, id) {
  const t = S.tokens.find(x => x.id === id); if (!t || !hooks.changeTok) return;
  // resistenze e stati attivi (Ira…) per il Master che applica i danni
  const d = R.datiPedina(s);
  if (JSON.stringify(t.rx || []) !== JSON.stringify(d.rx) || JSON.stringify(t.st || {}) !== JSON.stringify(d.st)) hooks.changeTok(id, d);
  const mx = R.hpMax(s);
  if (t.maxHp === mx) return;
  const full = !t.maxHp || (t.hp ?? 0) >= t.maxHp;               // era al massimo: resta al massimo
  hooks.changeTok(id, { maxHp: mx, hp: full ? mx : Math.min(t.hp ?? mx, mx) });
}

/* ---------- finestra ---------- */
const POS = () => 'tv_shpos_' + tid, SIZE = () => 'tv_shsize_' + tid;
// sul telefono la scheda è centrata e occupa lo schermo (la mette il CSS): niente posizione salvata né trascinamento
function place() {
  if (phone() || W.solo) return;
  try { const z = JSON.parse(localStorage.getItem(SIZE()) || 'null'); if (z) { win.style.width = z.w + 'px'; win.style.height = z.h + 'px'; } } catch (e) {}
  let p = null; try { p = JSON.parse(localStorage.getItem(POS()) || 'null'); } catch (e) {}
  const r = win.getBoundingClientRect();
  const x = p ? p.x : Math.max(10, (window.innerWidth - r.width) / 2 - 150), y = p ? p.y : 60;
  win.style.left = Math.max(0, Math.min(x, window.innerWidth - Math.min(r.width, 200))) + 'px';
  win.style.top = Math.max(0, Math.min(y, window.innerHeight - 60)) + 'px';
}
window.addEventListener('resize', () => { if (!win.hidden) place(); });
new ResizeObserver(() => {
  if (win.hidden || !win.offsetWidth) return;
  win.classList.toggle('narrow', win.offsetWidth < 640);
  if (phone()) return;                       // la misura del telefono non diventa quella salvata
  try { localStorage.setItem(SIZE(), JSON.stringify({ w: win.offsetWidth, h: win.offsetHeight })); } catch (e) {}
}).observe(win);
function dragHead(h) {
  h.onpointerdown = e => {
    if (phone() || e.target.closest('button,input,select,label')) return;
    e.preventDefault();
    const r = win.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = ev => { win.style.left = Math.max(0, Math.min(ev.clientX - ox, window.innerWidth - 120)) + 'px'; win.style.top = Math.max(0, Math.min(ev.clientY - oy, window.innerHeight - 40)) + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      try { localStorage.setItem(POS(), JSON.stringify({ x: parseInt(win.style.left), y: parseInt(win.style.top) })); } catch (er) {} };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
}

/* ---------- risultati dei tiri fatti dalla scheda ---------- */
// Ogni scheda tiene i suoi ultimi risultati in questo browser (sotto gli attacchi); «Svuota» li toglie solo da qui,
// lo storico dei tiri del tavolo resta com'è.
const LOG_MAX = 30;
const logKey = () => 'tv_shlog_' + tid + '_' + W.id;
function logGet() { try { const a = JSON.parse(localStorage.getItem(logKey()) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function logSet(a) { try { localStorage.setItem(logKey(), JSON.stringify(a.slice(0, LOG_MAX))); } catch (e) { /* niente */ } }
// tiro dalla scheda: come quello del pannello dei dadi, più la riga tra i risultati della scheda
export async function roll(f, label, secret, opt) {
  if (!hooks.roll) { toast('I tiri si fanno al tavolo da gioco'); return null; }
  const id = W.id, r = await hooks.roll(f, label, secret, opt);
  if (r && r.total !== undefined && id && W.id === id) {
    logSet([{ l: r.label, f: r.formula, t: r.total, d: hooks.detText(r), c: r.crit || '', s: !!r.secret, ts: r.ts }].concat(logGet()));
    const box = win.querySelector('.shLog'); if (box) { box.outerHTML = logHTML(); wireLog(); }
  }
  return r;
}
function logHTML() {
  const a = logGet();
  return '<section class="shPanel shLog">' + panelHead('Risultati dei tiri', a.length ? '<button class="btn small ghost" id="shLogClr">Svuota</button>' : '') +
    (a.length ? '<div class="shLogL">' + a.map(x => '<div class="shLogR' + (x.c ? ' ' + x.c : '') + '"><b>' + esc(x.t) + '</b><span><span class="shLogN">' + esc(x.l || x.f) + (x.s ? ' ' + ic('lucchetto') : '') +
      (x.c === 'max' ? ' · 20 naturale!' : x.c === 'min' ? ' · 1 naturale' : '') + '</span><small>' + esc((hooks.formulaVista ? hooks.formulaVista(x.f) : x.f) + ' → ' + x.d) + ' · ' +
      new Date(x.ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '</small></span></div>').join('') + '</div>'
      : '<p class="small muted">I tiri fatti da questa scheda compaiono qui.</p>') + '</section>';
}
function wireLog() { const b = win.querySelector('#shLogClr'); if (b) b.onclick = () => { logSet([]); const box = win.querySelector('.shLog'); if (box) { box.outerHTML = logHTML(); wireLog(); } }; }

/* ---------- piccoli pezzi di HTML ---------- */
export const E = () => W.mode === 'edit';
const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), W.s);
export function inp(path, o = {}) {           // campo collegato alla scheda (data-k = percorso, data-t = tipo)
  const v = get(path), t = o.type || 'text';
  const cls = 'shIn' + (o.cls ? ' ' + o.cls : ''), r = o.rerender ? ' data-r="1"' : '';
  if (t === 'dec') return '<input class="' + cls + '" type="number" step="any" min="0" data-k="' + path + '" data-t="d" value="' + esc(v ?? '') + '"' + r + (o.w ? ' style="width:' + o.w + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + '>';
  if (t === 'check') return '<input type="checkbox" class="' + cls + '" data-k="' + path + '" data-t="b"' + (v ? ' checked' : '') + r + (o.title ? ' title="' + esc(o.title) + '"' : '') + '>';
  if (t === 'area') return '<textarea class="' + cls + '" data-k="' + path + '" data-t="s" rows="' + (o.rows || 4) + '" placeholder="' + esc(o.ph || '') + '">' + esc(v) + '</textarea>';
  if (t === 'select') return '<select class="' + cls + '" data-k="' + path + '" data-t="' + (o.num ? 'n' : 's') + '"' + r + '>' + o.opts.map(([k, l]) => '<option value="' + esc(k) + '"' + (String(v ?? '') === String(k) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
  return '<input class="' + cls + '"' + (t === 'num' ? ' type="number"' + (o.min !== undefined ? ' min="' + o.min + '"' : '') + (o.max !== undefined ? ' max="' + o.max + '"' : '') : '') +
    ' data-k="' + path + '" data-t="' + (t === 'num' ? 'n' : 's') + '" value="' + esc(v ?? '') + '"' + r + (o.list ? ' list="' + o.list + '"' : '') +
    (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.w ? ' style="width:' + o.w + '"' : '') + (o.max && t !== 'num' ? ' maxlength="' + o.max + '"' : '') + '>';
}
const txt = (path, ph = '—') => { const v = get(path); return v === '' || v == null ? '<span class="muted">' + ph + '</span>' : esc(v); };
export const field = (label, inner, cls = '') => '<label class="shF ' + cls + '"><span>' + label + '</span>' + inner + '</label>';
export const c = (key) => '<span data-c="' + key + '">' + esc(comp(key)) + '</span>';      // valore calcolato

/* ---------- valori calcolati ---------- */
export function exh() {
  const t = tok(); if (!t) return 0;
  return Math.max(num((t.conds || {}).indebolimento), num((t.scond || {}).indebolimento));
}
export function comp(key) {
  const s = W.s, [k, a] = key.split(':');
  switch (k) {
    case 'mod': return R.fmt(R.mod(s, a));
    case 'sv': return R.fmt(R.saveBonus(s, a));
    case 'sk': return R.fmt(R.skillBonus(s, a));
    case 'pb': return R.fmt(R.prof(s));
    case 'lvl': return String(R.level(s));
    case 'ini': return R.fmt(R.initBonus(s));
    case 'ac': return String(R.acValue(s));
    case 'hpmax': return String(R.hpMax(s));
    case 'pp': return String(R.passive(s));
    case 'atk': return R.fmt(R.atkBonus(s, s.atk[a] || {}));
    case 'dmg': return R.dmgFormula(s, s.atk[a] || {});
    case 'dc': return R.spellAb(s) ? String(R.spellDC(s)) : '—';
    case 'invw': return R.fmtKg(R.invWeight(s)) + ' / ' + R.fmtKg(R.carryMax(s)) + ' kg';
    case 'resmax': return String(s.res[a] ? R.resMax(s, s.res[a]) : 0);
    case 'satk': return R.spellAb(s) ? R.fmt(R.spellAtk(s)) : '—';
    case 'cd': return R.spellAb(s) ? 'CD incantesimi ' + R.spellDC(s) : '';
    case 'hd': { const cl = s.classes[a] || {}; return Math.max(0, num(cl.lv) - num(cl.used)) + '/' + num(cl.lv) + ' d' + (num(cl.hd) || 8); }
    default: return '';
  }
}
function updateComputed() {
  win.querySelectorAll('[data-c]').forEach(el => { el.textContent = comp(el.dataset.c); });
  const h = win.querySelector('.shTitle'); if (h) h.textContent = W.s.nome || 'Scheda';
}

/* ---------- disegno ---------- */
export function render() {
  if (!W.s) return;
  if (W.solo) Object.assign(W.fake, { name: W.s.nome || '', hp: R.hpMax(W.s), maxHp: R.hpMax(W.s) });
  const t = tok();
  if (!t) { close(); return; }
  const sc = win.querySelector('.shBody') ? win.querySelector('.shBody').scrollTop : 0;
  const gmOther = isGm() && t.owner !== S.user.uid, spellsTab = E() || hasSpells(W.s);
  if (W.tab !== W.lastTab) { W.lastTab = W.tab; }
  win.innerHTML =
    '<div class="shHead"><b class="shTitle"></b>' + (gmOther ? '<span class="small muted">(Master)</span>' : '') + '<span class="shGrow"></span>' +
    (E() ? '' : '<span class="shAdv" title="Vale per il prossimo tiro">' + [[0, 'Normale'], [1, 'Vantaggio'], [-1, 'Svantaggio']].map(([v, l]) => '<button data-adv="' + v + '" class="' + (W.adv === v ? 'on' : '') + '">' + l + '</button>').join('') + '</span>') +
    (W.solo ? '' : '<span class="shMode"><button data-mode="edit" class="' + (E() ? 'on' : '') + '">' + ic('modifica') + ' Modifica</button><button data-mode="play" class="' + (E() ? '' : 'on') + '">' + ic('dadi') + ' Gioca</button></span>') +
    (E() && !W.solo && !W.char && (t.owner === S.user.uid || (isGm() && !t.owner)) ? '<button class="btn small" id="shToAcc" title="Sposta questa scheda nei tuoi personaggi: la ritrovi in tutti i tavoli">' + ic('scheda') + ' Salva nei miei personaggi</button>' : '') +
    (E() ? '' : '<button class="cbIcon shSecBtn' + (secretOn() ? ' on' : '') + '" id="shSec" title="' + (secretOn() ? 'Tiri segreti: attivi (' + (isGm() ? 'li vedi solo tu' : 'li vedete tu e il Master') + ')' : 'Tiri segreti: no (li vedono tutti)') + '">' + (secretOn() ? ic('lucchetto') : ic('sblocca')) + '</button>') +
    '<button class="cbIcon" id="shTheme" title="Tema della scheda: ' + THEME_LABEL[shTheme()] + '">' + THEME_ICON[shTheme()] + '</button>' +
    '<button class="cbIcon" id="shX" title="Chiudi">✕</button></div>' +
    '<div class="shBody' + (E() ? ' editing' : '') + '">' + (W.tab === 'spells' && spellsTab ? spellPage() :
      guidaBanner(t) + hero(t) + (E() ? setup() : '') + vitals(t) + band() +
      '<div class="shCols"><section class="shPanel">' + abilities() + '</section><div class="shStack">' + attacks() + (E() ? '' : logHTML()) + '</div></div>' +
      '<div class="shCols"><section class="shPanel">' + feats() + '</section><section class="shPanel">' + restInv() + '</section></div>') +
    '</div>' + (spellsTab ? pager(W.tab === 'spells') : '') +
    '<datalist id="shClassList">' + Object.keys(R.CLASSES).map(k => '<option value="' + k + '">').join('') + '</datalist>' +
    '<datalist id="shMastList">' + Object.keys(R.MASTERIES).map(k => '<option value="' + k + '">').join('') + '</datalist>';
  updateComputed();
  win.querySelector('.shBody').scrollTop = sc;
  if (!W.solo) dragHead(win.querySelector('.shHead'));
  const ta = win.querySelector('#shToAcc'); if (ta) ta.onclick = () => toAccount(t);
  win.querySelector('#shX').onclick = close;
  wireLog();
  win.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { W.mode = b.dataset.mode; render(); });
  win.querySelectorAll('[data-adv]').forEach(b => b.onclick = () => { W.adv = Number(b.dataset.adv); render(); });
  win.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { W.tab = b.dataset.tab; render(); win.querySelector('.shBody').scrollTop = 0; });
  const sb = win.querySelector('#shSec');
  if (sb) sb.onclick = () => { const c = document.getElementById('secret'); c.checked = !c.checked; render(); };
  win.querySelector('#shTheme').onclick = () => { const k = THEMES[(THEMES.indexOf(shTheme()) + 1) % THEMES.length]; try { localStorage.setItem('tv_shtheme', k); } catch (e) {} applyShTheme(); render(); };
  win.querySelectorAll('.shLvGroup').forEach(d => d.ontoggle = () => { W.spOpen[d.dataset.lv] = d.open; });
  win.querySelectorAll('.shInvGrp').forEach(d => d.ontoggle = () => { W.invOpen[d.dataset.g] = d.open; });
  const q = win.querySelector('.shSpQ');
  if (q) q.oninput = () => { W.spf.q = q.value; const pos = q.selectionStart; render(); const n = win.querySelector('.shSpQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const pr = win.querySelector('.shSpPrep'); if (pr) pr.onchange = () => { W.spf.prep = pr.checked; render(); };
  win.querySelectorAll('.shLvSel').forEach(sl => sl.onchange = () => { W.lvSel[sl.dataset.i] = sl.value; render(); });
  wireCatalog(win); wireEquip(win);
  win.querySelectorAll('[data-guida]').forEach(b => b.onclick = () => import('./creazione.js').then(m => m.apriCreazione()));
  win.querySelectorAll('[data-livello]').forEach(b => b.onclick = () => import('./livello.js').then(m => m.apriLivello()));
  win.querySelectorAll('[data-pdf]').forEach(b => b.onclick = async () => {
    b.disabled = true; const t0 = b.textContent; b.textContent = '…';
    try { await (await import('./schedapdf.js')).esportaPdf(W.s, tok()); }
    catch (er) { toast('PDF non creato: ' + (er.message || er), true); }
    b.disabled = false; b.textContent = t0;
  });
  win.querySelectorAll('[data-verifica]').forEach(b => b.onclick = () => import('./verifica.js').then(m => m.apriVerifica()));
}
// tema solo della scheda: come il sito, chiaro o scuro
const THEMES = ['site', 'light', 'dark'], THEME_LABEL = { site: 'come il sito', light: 'chiaro', dark: 'scuro' }, THEME_ICON = { site: ic('auto'), light: ic('chiaro'), dark: ic('scuro') };
// tiri segreti: la scheda usa la stessa casella 🔒 del pannello dei dadi (cambiarla da una parte la cambia anche dall'altra)
const secretOn = () => { const c = document.getElementById('secret'); return !!(c && c.checked); };
document.getElementById('secret').addEventListener('change', () => { if (win && !win.hidden && W.s) render(); });
const shTheme = () => { let v = 'site'; try { v = localStorage.getItem('tv_shtheme') || 'site'; } catch (e) {} return THEMES.includes(v) ? v : 'site'; };
function applyShTheme() { const v = shTheme(); if (v === 'site') delete win.dataset.theme; else win.dataset.theme = v; }
applyShTheme();
// pagine da sfogliare, come il PDF ufficiale: 1 = personaggio, 2 = incantesimi (barra sempre visibile in fondo alla finestra)
const pager = on2 => '<nav class="shPager">' + (on2 ? '<button data-tab="main" class="next">←</button>' : '') + '<button data-tab="main" class="' + (on2 ? '' : 'on') + '"><i></i>Pagina 1 · Personaggio</button><button data-tab="spells" class="' + (on2 ? 'on' : '') + '"><i></i>Pagina 2 · Incantesimi</button>' +
    (on2 ? '' : '<button data-tab="spells" class="next">→</button>') + '</nav>';
export const panelHead = (title, right = '') => '<div class="shPHead"><h3>' + title + '</h3>' + right + '</div>';

// intestazione: nome, specie · classi · background, livello
// creazione guidata (creazione.js): sulla scheda senza classe c'è l'invito; in Modifica il pulsante c'è sempre
const puoGuidare = t => W.solo || t.owner === S.user.uid || isGm();
// scheda vuota: in alto l'invito alla procedura guidata; compilata: Verifica e Sali di livello stanno accanto al livello
const guidaBanner = t => !puoGuidare(t) || (W.s.classes || []).some(c => String(c.n || '').trim()) ? ''
  : '<div class="shGuida"><span>Scheda vuota: ti guido passo per passo, senza errori.</span><button class="btn pri" data-guida>Crea con la procedura guidata</button></div>';
// «PDF»: la scheda in PDF compilabile (schedapdf.js), per chiunque la possa vedere
const PDF_BTN = '<button class="btn small" data-pdf title="Scarica la scheda in PDF compilabile (A4)">📄 PDF</button>';
const guidaBottoni = t => !puoGuidare(t) || !(W.s.classes || []).some(c => String(c.n || '').trim()) ? '<div class="shHeroBtn">' + PDF_BTN + '</div>' : '<div class="shHeroBtn">' + PDF_BTN +
  (E() ? '<button class="btn small" data-guida>Rifai da capo</button>' : '') + '<button class="btn small" data-verifica>✓ Verifica</button>' +
  (R.level(W.s) < 20 ? '<button class="btn small pri" data-livello>⬆ Sali di livello</button>' : '') + '</div>';
function hero(t) {
  const s = W.s, one = s.classes.length === 1;
  const sub = [s.specie, s.classes.map(cl => (cl.n || 'Classe') + (cl.sub ? ', ' + cl.sub : '') + (s.classes.length > 1 ? ' ' + num(cl.lv) : '')).join(' / '), s.bg].filter(Boolean).join(' · ');
  return '<header class="shHero"><div class="shHeroId"><span class="lbl">Personaggio</span><div class="shName">' + txt('nome', 'Senza nome') + '</div><div class="shHeroSub">' + esc(sub) + '</div></div>' + guidaBottoni(t) +
    '<div class="shLvl"><span class="lbl">Livello</span>' + (E() && one ? '<button class="shStep" data-lvl="-1">−</button>' : '') + '<b>' + c('lvl') + '</b>' + (E() && one ? '<button class="shStep" data-lvl="1">+</button>' : '') + '</div></header>';
}
// solo in Modifica: dati del personaggio, classi, calcolo di CA e PF, bonus vari
function setup() {
  const s = W.s;
  return '<section class="shPanel shSetup">' + panelHead('Dati del personaggio') +
    '<div class="shGrid g4">' + field('Nome', inp('nome', { max: 60 })) + field('Specie', inp('specie', { max: 40, rerender: true })) + field('Background', inp('bg', { max: 40 })) + field('Allineamento', inp('all', { max: 30 })) + '</div>' +
    '<div class="shGrid g4">' + field('Taglia', inp('size', { type: 'select', opts: SIZES.map(z => [z, z]) })) + field('Velocità', inp('speed', { max: 20 })) + '</div>' +
    '<div class="shSub">Classi <span class="muted small">(una riga per classe se multiclasse; con le classi dell\'SRD dado vita, TS e cariche si impostano da soli)</span></div>' +
    s.classes.map((cl, i) => '<div class="shRowF">' + field('Classe', inp('classes.' + i + '.n', { list: 'shClassList', max: 30, rerender: true })) + field('Sottoclasse', inp('classes.' + i + '.sub', { max: 40, rerender: true })) +
      field('Livello', inp('classes.' + i + '.lv', { type: 'num', min: 1, max: 20, rerender: true }), 'sm') +
      field('Dado vita', inp('classes.' + i + '.hd', { type: 'select', num: true, rerender: true, opts: [[6, 'd6'], [8, 'd8'], [10, 'd10'], [12, 'd12']] }), 'sm') +
      (s.classes.length > 1 ? '<button class="btn shDel" data-del="classes.' + i + '" title="Togli">✕</button>' : '') + '</div>').join('') +
    '<button class="btn small" data-add="classes">+ Classe</button>' +
    '<div class="shSub">Classe Armatura</div><div class="shRowF">' + armorSelectHTML() + field('Calcolo', inp('ac.mode', { type: 'select', rerender: true, opts: R.AC_MODES })) +
      (s.ac.mode === 'manual' ? field('CA', inp('ac.manual', { type: 'num' }), 'sm')
        : (['light', 'medium', 'heavy'].includes(s.ac.mode) ? field('Base armatura', inp('ac.base', { type: 'num', rerender: true }), 'sm') : '') +
          (s.ac.mode === 'medium' ? field('Des massima', inp('ac.maxDex', { type: 'num', rerender: true }), 'sm') : '') +
          field('Bonus magici', inp('ac.x', { type: 'num' }), 'sm') + (s.ac.mode !== 'monk' ? '<label class="shChk">' + inp('ac.shield', { type: 'check', rerender: true }) + ' Scudo (+2)</label>' : '')) + '</div>' +
    (armorWorn(s) ? '<p class="small muted">' + esc(s.ac.arm) + (s.ac.furt ? ': svantaggio alle prove di Furtività' : '') + (s.ac.forReq ? (s.ac.furt ? '; ' : ': ') + 'serve Forza ' + s.ac.forReq + ', altrimenti velocità −3 m' : '') + '.</p>' : '') +
    '<div class="shSub">Punti ferita massimi</div><div class="shRowF">' + field('Calcolo', inp('hp.auto', { type: 'select', rerender: true, opts: [['true', 'Media fissa (automatico)'], ['false', 'A mano']] })) +
      (s.hp.auto === false ? field('PF massimi', inp('hp.manual', { type: 'num', min: 1 }), 'sm') : field('PF extra per livello', inp('hp.extra', { type: 'num' }), 'sm')) + '</div>' +
    (s.hp.auto !== false ? '<p class="small muted">1° livello: massimo del dado; poi metà + 1. Più Costituzione a ogni livello. PF extra: Robustezza nanica +1, talento Robusto +2.</p>' : '') +
    '<div class="shSub">Altri bonus</div><div class="shRowF">' + field('Iniziativa', inp('ini.x', { type: 'num' }), 'sm') + '<label class="shChk">' + inp('ini.alert', { type: 'check' }) + ' Talento Allerta (+ competenza)</label>' +
      '<label class="shChk">' + inp('ini.adv', { type: 'check' }) + ' Vantaggio all\'iniziativa</label>' + field('Percezione passiva', inp('passX', { type: 'num' }), 'sm') + '</div>' +
    '<label class="shChk wrap">' + inp('concAdv', { type: 'check' }) + ' Vantaggio ai TS di concentrazione (talento Incantatore di guerra)</label>' +
    '<div class="shSub">Resistenze e immunità ai danni</div><div class="shRowF">' + field('Resistenze', inp('dres', { max: 80, ph: 'veleno' })) +
      field('Immunità', inp('dimm', { max: 80 })) + field('Vulnerabilità', inp('dvul', { max: 80 })) + '</div>' +
    '<label class="shChk wrap">' + inp('jack', { type: 'check' }) + ' Factotum (bardo): metà competenza alle prove di abilità senza competenza</label></section>';
}
// riga dei valori principali
function vitals(t) {
  const s = W.s, x = exh(), mx = R.hpMax(s), hp = num(t.hp), pct = Math.max(0, Math.min(100, hp / mx * 100));
  const d = cleanDs(t.ds), showDs = hp <= 0 || d;
  const acNote = (R.AC_MODES.find(m => m[0] === (s.ac.mode || 'manual')) || [])[1] || '';
  return '<section class="shVitals">' +
    '<div class="shStat hp"><span class="lbl">Punti ferita</span><div class="shHpTop"><span class="big">' + hp + '</span><span>/ <b>' + c('hpmax') + '</b> massimi</span>' + thpHTML() + '</div>' +
      '<div class="shBar"><i class="' + (pct <= 25 ? 'crit' : pct <= 50 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' +
      '<div class="shHp"><button class="btn" data-hp="-1">−1</button><input type="number" class="shHpIn" value="' + hp + '" title="PF attuali"><button class="btn" data-hp="1">+1</button></div>' +
      (showDs ? '<div class="shDeath"><span class="lbl">Tiri contro la morte</span>' + dsPips(t) + '</div>' : '') + '</div>' +
    '<div class="shStat"><span class="lbl">Classe Armatura</span><span class="big">' + c('ac') + '</span><small>' + esc(s.ac.mode === 'manual' ? '' : armorWorn(s) ? s.ac.arm : acNote.replace(/ \(.*\)/, '')) + (s.ac.shield && s.ac.mode !== 'monk' ? ' · scudo' : '') +
      (strengthShort(s) ? '<br><span class="warn">Forza ' + s.ac.forReq + ' richiesta: velocità −3 m</span>' : '') +
      (R.senzaAddestramento(s).arm ? '<br><span class="warn">Armatura senza addestramento: svantaggio a Forza e Destrezza, niente incantesimi</span>' : '') +
      (R.senzaAddestramento(s).scudo ? '<br><span class="warn">Scudo senza addestramento: niente +2 alla CA</span>' : '') + '</small></div>' +
    '<div class="shStat">' + (E() ? '<span class="lbl">Iniziativa</span><span class="big">' + c('ini') + '</span>' : '<button class="shStatRoll" data-roll="ini"><span class="lbl">Iniziativa</span><span class="big">' + comp('ini') + '</span></button>') + '<small>' + (R.initAdv(s) ? 'con vantaggio' + (!(s.ini || {}).adv ? ' (' + (R.ha(s, 'Istinto ferino') ? 'Istinto ferino' : 'Atleta straordinario') + ')' : '') : '') + '</small></div>' +
    '<div class="shStat"><span class="lbl">Velocità</span><span class="big">' + esc(s.speed || '—') + (R.velExtra(s) ? ' <span class="shPlus">+' + R.velExtra(s).toLocaleString('it-IT') + ' m</span>' : '') + '</span><small>' + (x ? '−' + (x * R.EXH_SPEED).toLocaleString('it-IT') + ' m per Indebolimento' : R.velExtra(s) ? 'dai privilegi di classe' : esc(s.size || '')) + '</small></div>' +
    '<div class="shStat"><span class="lbl">Competenza</span><span class="big">' + c('pb') + '</span><small>' + c('cd') + '</small></div>' +
    '<div class="shStat"><span class="lbl">Percezione passiva</span><span class="big">' + c('pp') + '</span><small></small></div></section>' + (E() ? '' : statiHTML() + defensesHTML()) +
    (x ? '<div class="shWarn">' + ic('esausto') + ' Indebolimento ' + x + ': −' + (2 * x) + ' a tutti i tiri di d20 della scheda (già sottratto).</div>' : '');
}
// PF temporanei (nella scheda): «+ temp» quando sono zero, «+8» quando ci sono; un clic apre il campo per cambiarli
function thpHTML() {
  const t = tok(), n = t ? num(t.thp) : num(W.s.thp);     // sulla pedina (le consuma qualsiasi danno: pedine.js); senza pedina nella scheda
  if (W.thpEd) return '<input type="number" min="0" class="shThpIn" value="' + (n || '') + '" placeholder="0" title="PF temporanei">';
  return n ? '<button class="shThp on" id="shThp" title="PF temporanei: si consumano per primi">+' + n + ' temp</button>'
    : '<button class="shThp" id="shThp" title="Aggiungi PF temporanei">+ temp</button>';
}
// resistenze, immunità e vulnerabilità ai danni: solo promemoria, in Gioca solo se scritte
// stati attivabili (Ira, Attacco irruento, Attacco furtivo, Stregoneria innata) e cosa fanno quando sono accesi
function statiHTML() {
  const s = W.s, st = R.statiDisponibili(s); if (!st.length) return '';
  const auto = R.autoPassivi(s);
  return '<div class="shStati">' + st.map(x => '<button class="shStato' + (R.attivo(s, x.k) ? ' on' : '') + '" data-stato="' + x.k + '" title="' + esc(x.g) + '">' + (R.attivo(s, x.k) ? '● ' : '○ ') + esc(x.n) + '</button>').join('') +
    (R.effettiAttivi(s).length ? '<div class="shStatiE">' + R.effettiAttivi(s).map(esc).join('<br>') + '</div>' : '') +
    (auto.length ? '<div class="shStatiA small muted">Automatici: ' + auto.map(esc).join(' · ') + '</div>' : '') + '</div>';
}
function defensesHTML() {
  const s = W.s, d = [['dres', 'Res.'], ['dimm', 'Imm.'], ['dvul', 'Vuln.']].filter(([k]) => String(s[k] || '').trim());
  return d.length ? '<div class="shDef">' + d.map(([k, l]) => '<span class="shDefT ' + k + '"><b>' + l + '</b> ' + esc(s[k]) + '</span>').join('') + '</div>' : '';
}
function dsPips(t) {
  const d = cleanDs(t.ds) || { s: 0, f: 0 };
  const row = (k, l) => '<span class="shDsRow"><span class="small">' + l + '</span>' + [1, 2, 3].map(i => '<button class="shPipR ' + k + (i <= d[k] ? ' on' : '') + '" data-ds="' + k + i + '" aria-label="' + l + ' ' + i + '"></button>').join('') + '</span>';
  return '<div class="shDs">' + row('s', 'Successi') + row('f', 'Fallimenti') + '</div>';
}
// banda delle cariche (Ira, Incanalare Divinità…) e Ispirazione eroica
function band() {
  const s = W.s;
  if (E()) {
    const avail = R.presetsFor(s).filter(p => !s.res.some(r => r.auto === p.k));
    return '<section class="shBand edit">' + panelHead('Cariche e risorse', '<span class="small muted">si ricaricano con i riposi</span>') +
      (s.res.length ? '' : '<p class="small muted">Nessuna carica. Con le classi dell\'SRD compaiono da sole; puoi aggiungerne altre (oggetti magici, talenti…).</p>') +
      s.res.map((r, i) => r.auto
        ? '<div class="shRowF shResEd"><b>' + esc(r.n) + '</b><span class="small muted">massimo ' + R.resMax(s, r) + ' · ' + R.REST_LABEL[R.resRest(s, r)] + ' (dal regolamento)</span><span class="shGrow"></span>' + swatches(i) + '<button class="btn shDel" data-del="res.' + i + '" title="Togli">✕</button></div>'
        : '<div class="shRowF shResEd">' + field('Nome', inp('res.' + i + '.n', { max: 40 })) + field('Massimo', inp('res.' + i + '.mx', { type: 'select', rerender: true, opts: R.RES_MX }), 'sm') +
          (r.mx ? '<span class="small muted shResMx">= ' + c('resmax:' + i) + '</span>' : field('Quante', inp('res.' + i + '.m', { type: 'num', min: 0, max: 99, rerender: true }), 'sm')) +
          field('Si ricarica', inp('res.' + i + '.rest', { type: 'select', opts: [['short1', '1 al breve, tutte al lungo'], ['short', 'Riposo breve'], ['long', 'Riposo lungo'], ['', 'A mano']] }), 'sm') +
          swatches(i) + '<button class="btn shDel" data-del="res.' + i + '" title="Togli">✕</button></div>').join('') +
      '<div class="shRowF"><button class="btn small" data-add="res">+ Carica</button>' +
      (avail.length ? '<button class="btn small" id="shPresets">+ ' + esc(avail.map(p => p.n).join(', ')) + '</button>' : '') + '</div></section>';
  }
  const items = s.res.map((r, i) => {
    const m = R.resMax(s, r), left = R.resLeft(s, r), rest = R.resRest(s, r);
    const pips = m <= 12 ? Array.from({ length: m }, (_, j) => '<button class="shCharge' + (j < left ? '' : ' used') + '" style="--c:' + resColor(r) + '" data-charge="' + i + '.' + j + '" aria-label="Carica ' + (j + 1) + '"></button>').join('')
      : '<button class="btn" data-use="' + i + '.1">−</button><button class="btn" data-use="' + i + '.-1">+</button>';
    return '<div class="shCharges" title="' + esc(R.REST_LABEL[rest]) + '"><span class="lbl">' + esc(r.n || 'Carica') + '</span>' + pips + '<span class="shChN">' + left + '/' + m + '</span></div>';
  }).join('');
  const slots = slotsHTML();
  return '<section class="shBand">' + (items || '<span class="small muted">Nessuna carica: aggiungile da ' + ic('modifica') + ' Modifica.</span>') +
    '<button class="shToggle' + (s.insp ? ' on' : '') + '" id="shInsp">Ispirazione eroica</button>' +
    (slots || s.conc ? '<div class="shBandRow">' + (slots ? '<span class="lbl">Slot</span>' + slots : '') + (s.conc ? '<span class="shConcChip">' + ic('concentrazione') + ' Concentrazione: <b>' + esc(s.conc) + '</b> <button class="btn small ghost" id="shConcEnd">Termina</button></span>' : '') + '</div>' : '') + '</section>';
}
// colori dei rombi
const COLORS = [['#e0525c', 'rosso'], ['#d4a24c', 'oro'], ['#e08a3c', 'arancio'], ['#5cbf7d', 'verde'], ['#5b9bd5', 'blu'], ['#a77bdb', 'viola'], ['#8fb3c9', 'acciaio'], ['#e5e1d8', 'bianco']];
const PRESET_COL = { ira: '#e0525c', ispbard: '#a77bdb', incdivc: '#d4a24c', formasel: '#5cbf7d', recen: '#e08a3c', azimp: '#e08a3c', indom: '#8fb3c9', focus: '#5b9bd5', imposiz: '#d4a24c', incdivp: '#d4a24c', nemico: '#5cbf7d', stregInn: '#a77bdb', puntistr: '#a77bdb', recarc: '#5b9bd5', astmag: '#a77bdb', pietra: '#8fb3c9' };
const resColor = r => (COLORS.some(x => x[0] === r.col) ? r.col : null) || PRESET_COL[r.auto] || '#e0525c';
const swatches = i => '<span class="shSw">' + COLORS.map(([h, n]) => '<button class="shSwB' + (resColor(W.s.res[i]) === h ? ' on' : '') + '" style="--c:' + h + '" data-col="' + i + '.' + h + '" title="' + n + '"></button>').join('') + '</span>';
let svArm = {};
// tiro salvezza che la prima classe dà per regolamento (nome della classe, oppure '')
function classSave(k) {
  const n = String((W.s.classes[0] || {}).n || '').trim(), ci = R.classInfo(n);
  return ci && ci.sv.includes(k) ? n : '';
}
// caratteristiche, ognuna con il suo tiro salvezza e le sue abilità (come sulla scheda ufficiale)
function abilities() {
  const s = W.s, DOT = ['', ' on', ' exp'];
  return panelHead('Caratteristiche e abilità', '<span class="small muted">' + (E() ? 'clicca il pallino: ○ niente · ● competenza · ◉ maestria' : 'clicca un nome per tirare') + '</span>') +
    '<div class="shAbils">' + R.ABIL.map(([k, n]) => {
      const rows = ['<div class="shRow">' + (E() ? '<button class="shDot' + (R.svProf(s, k) ? ' on' : '') + '" data-sv="' + k + '" title="Competenza' + (classSave(k) ? ' (dalla classe ' + esc(classSave(k)) + ')' : '') + '"></button>' : '<span class="shDot' + (R.svProf(s, k) ? ' on' : '') + '"></span>') +
        (E() ? '<span class="shRowN"><b>Tiro salvezza</b>' + (classSave(k) ? ' <span class="shFrom">' + esc(classSave(k)) + '</span>' : '') + (R.saveAdv(s, k) ? ' <span class="shFrom" title="' + esc(R.saveAdv(s, k)) + '">vantaggio</span>' : '') + '</span>' + inp('svx.' + k, { type: 'num', cls: 'xIn', ph: '±' }) + c('sv:' + k)
          : '<button class="shRollRow" data-roll="sv:' + k + '"><span><b>Tiro salvezza</b>' + (R.saveAdv(s, k) ? '<span class="shTag" title="' + esc(R.saveAdv(s, k)) + '">VAN</span>' : '') + '</span><b>' + comp('sv:' + k) + '</b></button>') + '</div>']
        .concat(R.SKILLS.filter(z => z[2] === k).map(([sk, sn]) => {
          const p = num(s.sk[sk]);
          return '<div class="shRow">' + (E() ? '<button class="shDot' + DOT[p] + '" data-prof="' + sk + '" title="Competenza / maestria"></button>' : '<span class="shDot' + DOT[p] + '"></span>') +
            (E() ? '<span class="shRowN">' + sn + (sk === 'furtivita' && stealthDis(s) ? ' <span class="shFrom">svantaggio</span>' : '') + '</span>' + inp('skx.' + sk, { type: 'num', cls: 'xIn', ph: '±' }) + c('sk:' + sk)
              : '<button class="shRollRow" data-roll="sk:' + sk + '"><span>' + sn + (p === 2 ? '<span class="shTag">MAE</span>' : '') + (sk === 'furtivita' && stealthDis(s) ? '<span class="shTag dim" title="' + esc(s.ac.arm) + '">SVA</span>' : '') + '</span><b>' + comp('sk:' + sk) + '</b></button>') + '</div>';
        }));
      return '<div class="shAbil"><div class="shAbilTop"><span class="shAbilN">' + n + '</span>' +
        (E() ? inp('ab.' + k, { type: 'num', min: 1, max: 30, cls: 'abIn' }) : '<span class="small muted">' + R.score(s, k) + '</span>') +
        (E() ? '<span class="shMod">' + c('mod:' + k) + '</span>' : '<button class="shMod" data-roll="ab:' + k + '" title="Prova di ' + n + '">' + comp('mod:' + k) + '</button>') + '</div>' +
        '<div class="shRows">' + rows.join('') + '</div></div>';
    }).join('') + '</div>';
}
// attacchi con le armi
function attacks() {
  const s = W.s;
  const list = s.atk.map((w, i) => {
    if (E()) return '<div class="shWeap form"><div class="shRowF">' + field('Nome', inp('atk.' + i + '.n', { max: 40 })) +
      field('Caratteristica', inp('atk.' + i + '.ab', { type: 'select', opts: [['for', 'Forza'], ['des', 'Destrezza'], ['acc', 'Accurata (For o Des)'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma'], ['', 'Nessuna']] })) +
      '<button class="btn shDel" data-del="atk.' + i + '" title="Togli">✕</button></div><div class="shRowF">' +
      field('Danni', inp('atk.' + i + '.dmg', { max: 30, ph: '1d8', w: '80px' }), 'sm') + field('A due mani (versatile)', inp('atk.' + i + '.dmg2', { max: 30, ph: '1d10', w: '80px' }), 'sm') +
      field('Tipo', inp('atk.' + i + '.type', { max: 20, ph: 'taglienti', w: '100px' }), 'sm') + field('Bonus magico', inp('atk.' + i + '.mag', { type: 'num' }), 'sm') +
      field('Padronanza', inp('atk.' + i + '.mast', { max: 30, list: 'shMastList', w: '110px' }), 'sm') + '</div><div class="shRowF">' +
      '<label class="shChk">' + inp('atk.' + i + '.prof', { type: 'check' }) + ' Competenza</label><label class="shChk">' + inp('atk.' + i + '.addMod', { type: 'check' }) + ' Modificatore ai danni</label>' +
      field('Note', inp('atk.' + i + '.note', { max: 120, ph: 'Da lancio (6/18 m), portata…' })) + '</div>' +
      '<div class="small muted">Colpire ' + c('atk:' + i) + ' · danni ' + c('dmg:' + i) + '</div></div>';
    const two = R.twoHanded(s, w), mt = R.masteryText(s, w);
    return '<div class="shWeap"><div class="shWeapH"><h4>' + esc(w.n || 'Attacco') + '</h4><span>' + esc([R.masteryName(w.mast), w.type, w.dmg2 ? (two ? 'a due mani' : 'a una mano') : R.dueMani(w) ? 'a due mani' : ''].filter(Boolean).join(' · ')) + '</span></div>' +
      avvisiArmaScheda(s, w) +
      (R.manoOccupata(s, w) ? '<p class="shWarn">A due mani: con «' + esc(R.secondaMano(s)) + '» nella seconda mano non puoi attaccare.</p>' : '') +
      '<div class="shWeapB"><button class="btn" data-roll="atk:' + i + '">Colpire <b>' + comp('atk:' + i) + '</b></button><button class="btn" data-roll="dmg:' + i + '">Danni <b>' + comp('dmg:' + i) + '</b></button>' +
      '<button class="btn ghost" data-roll="crit:' + i + '">Critico</button></div>' +
      ((w.note || mt) ? '<p>' + esc([w.note, mt ? R.masteryName(w.mast) + ': ' + mt : ''].filter(Boolean).join(' ')) + '</p>' : '') + '</div>';
  }).join('');
  return '<section class="shPanel">' + panelHead('Attacchi') + (list || '<p class="small muted">Nessun attacco. ' + (E() ? '' : 'Aggiungili da ' + ic('modifica') + ' Modifica.') + '</p>') +
    (E() ? '<div class="shRowF"><button class="btn small" data-add="atk">+ Attacco</button><button class="btn small' + (W.wcat.open ? ' on' : '') + '" id="shWCatBtn">' + ic('armi') + (W.wcat.open ? ' Chiudi il catalogo' : ' Aggiungi dal catalogo SRD') + '</button></div>' + (W.wcat.open ? weaponCatalogHTML() : '') : '') + '</section>';
}
// peso trasportato rispetto alla capacità (solo indicazione: niente avvisi né velocità cambiata)
function weightBar() {
  const s = W.s, w = R.invWeight(s), m = R.carryMax(s), pct = m ? Math.min(100, w / m * 100) : 0;
  return '<div class="shWeight"><div class="shWeightTop"><span class="lbl">Peso trasportato</span><b>' + c('invw') + '</b></div>' +
    '<div class="shBar"><i class="' + (w > m ? 'crit' : w > m / 2 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' +
    (E() ? '<div class="shRowF"><label class="shChk">' + inp('inv.big', { type: 'check', rerender: true }) + ' Conta come una taglia più grande (es. Goliath)</label>' +
      '<label class="shChk">' + inp('inv.noCoins', { type: 'check', rerender: true }) + ' Escludi il peso delle monete</label></div>' : '') + '</div>';
}
// in combattimento: quale azione costa, se spende una carica e se va nella barra in basso (una riga sola, discreta)
const USO_N = { az: 'Azione', bo: 'Bonus', re: 'Reazione', gr: 'Gratuito' };
function usoPriv(f, i) {
  const p = 'featList.' + i + '.', s = W.s;
  if (f.uso === undefined && R.usoDi(f).uso) Object.assign(f, R.usoDi(f));   // privilegio dell'SRD: parte già impostato
  const cariche = (s.res || []).filter(r => r.n).map(r => [r.n, '1 di ' + r.n]);
  return '<div class="shUso"><span class="lbl">In combattimento</span>' +
    inp(p + 'uso', { type: 'select', rerender: true, opts: [['', 'Non si usa (passivo)'], ['az', 'Azione'], ['bo', 'Azione bonus'], ['re', 'Reazione'], ['gr', 'Gratuito']] }) +
    (f.uso ? inp(p + 'costo', { type: 'select', rerender: true, opts: [['', 'Nessun costo']].concat(cariche) }) +
      '<label class="shChk" title="Un\'icona nella barra in basso: con un clic spende l\'azione e il costo e lo scrive in chat">' + inp(p + 'bar', { type: 'check', rerender: true }) + ' Nella barra</label>' : '') +
    '</div>' + mattPriv(f, i);
}
// mattoncini (mattoncini.js): quando l'app lo propone in partita e cosa fa. I privilegi dell'SRD che l'app conosce
// partono già impostati (si possono cambiare); per gli altri si sceglie qui
function mattPriv(f, i) {
  const s = W.s, p = 'featList.' + i + '.mt.', pre = MT.presetSrd(s, f);
  if (!f.mt) f.mt = pre ? { q: pre.q, turno: !!pre.turno, mischia: !!pre.mischia, ira: !!pre.ira, meta: !!pre.meta, dadi: '', tipo: pre.tipo || '', ts: pre.ts || '', cd: '', cdAb: 'sag', cond: pre.cond || '', ok: pre.ok || '', srd: 1 } : { q: '' };
  const m = f.mt, AB = R.ABIL.map(a => [a[0], a[1]]);
  return '<div class="shUso shMt"><span class="lbl">Proponi in partita</span>' + inp(p + 'q', { type: 'select', rerender: true, opts: MT.MOMENTI }) +
    (m.q === 'attaccato' ? '<label class="shChk">' + inp(p + 'ira', { type: 'check' }) + ' Solo in Ira</label></div>' +
      '<div class="shRowF shMt"><label class="shChk">' + inp(p + 'meta', { type: 'check' }) + ' Danni a metà</label>' + field('Danni in meno', inp(p + 'rid', { max: 20, ph: pre && pre.rid || '1d10+3', w: '80px' }), 'sm') +
      field('+ CA', inp(p + 'caB', { type: 'num', w: '50px', ph: '0' }), 'sm') + '</div>' +
      '<div class="shRowF shMt">' + field('Da ricordare al Master', inp(p + 'ok', { max: 240, ph: '(facoltativo)' })) + '</div>' :
    m.q && !MT.VERSO_ALTRI[m.q] ? '<label class="shChk">' + inp(p + 'ira', { type: 'check' }) + ' Solo in Ira</label></div>' +
      '<div class="shRowF shMt">' + (m.q === 'zero' ? field('Resti a PF', inp(p + 'pf', { type: 'num', w: '60px', ph: pre && pre.pf || '1' }), 'sm') : '') +
      (m.q !== 'uno' ? field(m.q === 'zero' ? 'oppure recuperi' : 'Recuperi PF', inp(p + 'dadi', { max: 20, ph: '1d10', w: '70px' }), 'sm') : '<span class="small muted">Con «Ritira» si tira di nuovo lo stesso d20 e si tiene il nuovo risultato.</span>') +
      (m.q === 'iniziativa' || m.q === 'turno' ? field('Ricarica', inp(p + 'ricN', { type: 'select', opts: [['', '—']].concat((s.res || []).filter(r => r.n).map(r => [r.n, r.n])) }), 'sm') + field('fino a', inp(p + 'ricFino', { type: 'num', w: '50px', ph: 'tutti' }), 'sm') : '') + '</div>' +
      '<div class="shRowF shMt">' + field(m.q === 'turno' ? 'Promemoria' : 'Nota', inp(p + 'ok', { max: 240, ph: m.q === 'turno' ? 'Cosa ricordarti a inizio turno' : '(facoltativa)' })) + '</div>' :
    m.q ? '<label class="shChk">' + inp(p + 'turno', { type: 'check' }) + ' Una volta per turno</label><label class="shChk">' + inp(p + 'mischia', { type: 'check' }) + ' Solo in mischia</label><label class="shChk">' + inp(p + 'ira', { type: 'check' }) + ' Solo in Ira</label></div>' +
      '<div class="shRowF shMt">' + field('Danni extra', inp(p + 'dadi', { max: 20, ph: pre && pre.dadi || '1d8', w: '70px' }), 'sm') + field('Tipo', inp(p + 'tipo', { type: 'select', opts: [['', '—']].concat(MT.TIPI.map(t => [t, t])) }), 'sm') +
      field('Tiro salvezza', inp(p + 'ts', { type: 'select', rerender: true, opts: [['', 'Nessuno']].concat(AB) }), 'sm') +
      (m.ts ? field('CD', inp(p + 'cdAb', { type: 'select', opts: AB.map(([k, n]) => [k, '8 + comp. + ' + n.slice(0, 3)]) }), 'sm') + field('o fissa', inp(p + 'cd', { type: 'num', w: '50px', ph: String(MT.cdFissa(s, Object.assign({}, m, { cd: '' }))) }), 'sm') +
        field('Se fallisce', inp(p + 'cond', { type: 'select', opts: [['', 'Nessuna condizione']].concat(MT.CONDIZIONI) }), 'sm') : '') + '</div>' +
      '<div class="shRowF shMt">' + field('Da ricordare al Master', inp(p + 'ok', { max: 240, ph: 'Se supera: … (facoltativo)' })) + '</div>'
      : '</div>');
}
// privilegi, tratti e talenti; competenze e lingue
function feats() {
  const s = W.s;
  const list = s.featList.map((f, i) => E()
    ? '<div class="shWeap form"><div class="shRowF">' + field('Nome', inp('featList.' + i + '.n', { max: 60 })) + field('Origine', inp('featList.' + i + '.src', { max: 30, ph: 'Barbaro 3, Nano, talento…', w: '150px' }), 'sm') +
      '<button class="btn shDel" data-del="featList.' + i + '" title="Togli">✕</button></div>' + inp('featList.' + i + '.d', { type: 'area', rows: 2, ph: 'Cosa fa' }) + usoPriv(f, i) + '</div>'
    : '<details class="shFeat"><summary>' + esc(f.n || 'Privilegio') + (R.usoDi(f).uso ? '<em class="shUsoT ' + R.usoDi(f).uso + '">' + USO_N[R.usoDi(f).uso] + '</em>' : '') + '<span>' + esc(f.src || '') + '</span></summary><p>' + esc(f.d || '') + '</p>' + (MT.mattDi(s, f) ? '<p class="small shMtR">' + ic('armi') + ' In partita l\'app lo propone (' + esc(((MT.MOMENTI.find(x => x[0] === MT.mattDi(s, f).q) || [])[1] || '').toLowerCase()) + '): ' + esc(MT.riassunto(s, MT.mattDi(s, f)) || 'senza effetti da tirare') + '</p>' : '') + '</details>').join('');
  return panelHead('Privilegi, tratti e talenti') + (list || '<p class="small muted">Niente ancora. ' + (E() ? '' : 'Aggiungili da ' + ic('modifica') + ' Modifica.') + '</p>') +
    (E() ? '<button class="btn small" data-add="featList">+ Privilegio o talento</button>' : '') +
    '<div class="shSub">Competenze e lingue</div>' + (E()
      ? '<div class="shGrid g2">' + field('Armi', inp('prof.armi', { max: 200 })) + field('Armature', inp('prof.arm', { max: 200 })) + field('Strumenti', inp('prof.str', { max: 200 })) + field('Lingue', inp('prof.lin', { max: 200 })) + '</div>'
      : '<div class="small">' + [['Armi', 'armi'], ['Armature', 'arm'], ['Strumenti', 'str'], ['Lingue', 'lin']].map(([l, k]) => '<div><b>' + l + ':</b> ' + txt('prof.' + k) + '</div>').join('') + '</div>');
}
// riposi, dadi vita, monete, zaino, note
function restInv() {
  const s = W.s, co = [['mp', 'Platino'], ['mo', 'Oro'], ['me', 'Electrum'], ['ma', 'Argento'], ['mr', 'Rame']];
  const att = s.inv.items.filter(it => it.att).length;
  return panelHead('Riposi, monete e zaino') +
    // riposi e dadi vita sulla stessa riga (un pulsante per classe se sono più d'una)
    '<div class="shRowF"><button class="btn" id="shShort">Riposo breve</button><button class="btn" id="shLong">Riposo lungo</button>' +
      (E() ? '' : s.classes.map((cl, i) => '<button class="btn" data-roll="hd:' + i + '"' + (num(cl.lv) - num(cl.used) > 0 ? '' : ' disabled') + '>Spendi un dado vita' +
        (s.classes.length > 1 ? ' (' + esc(cl.n || 'classe') + ')' : '') + '</button>').join('')) + '</div>' +
    s.classes.map((cl, i) => '<div class="shHd">Dadi vita' + (s.classes.length > 1 ? ' (' + esc(cl.n || 'classe') + ')' : '') + ': <b>' + c('hd:' + i) + '</b></div>').join('') +
    '<p class="small muted">Riposo breve: si spendono i dadi vita e tornano le cariche «riposo breve» e gli slot del patto. Riposo lungo: PF al massimo, tutti i dadi vita, slot e cariche, Indebolimento −1, tiri contro la morte azzerati.</p>' +
    '<div class="shCoins">' + co.map(([k, l]) => field(l, inp('inv.coins.' + k, { type: 'num', min: 0, rerender: true }), 'sm')).join('') + '</div>' +
    '<div class="shSub">Equipaggiamento <span class="small ' + (att > 3 ? 'warn' : 'muted') + '">sintonia ' + att + '/3</span></div>' + weightBar() +
    (s.inv.items.length ? invList() : '<p class="muted small">Nessun oggetto.</p>') +
    (E() ? '<div class="shRowF"><button class="btn small" data-add="inv.items">+ Oggetto</button><button class="btn small' + (W.icat.open ? ' on' : '') + '" id="shICatBtn">' + ic('contenitori') + (W.icat.open ? ' Chiudi il catalogo' : ' Aggiungi dal catalogo SRD') + '</button></div>' + (W.icat.open ? itemCatalogHTML() : '') : '') +
    // le note di campagna stanno nel pannello Note a destra: qui resta solo il testo scritto prima, finché c'è
    (String(s.notes || '').trim() ? '<div class="shSub">Note di campagna <span class="small muted">(vecchie: spostale nelle Note del pannello a destra)</span></div>' + inp('notes', { type: 'area', rows: 3 }) : '');
}
// zaino: oggetti sciolti e gruppi richiudibili (dotazioni, contenitori), ognuno con quantità e peso
const CONTENITORI = ['Zaino', 'Sacco', 'Borsa', 'Forziere', 'Faretra', 'Cesto', 'Barile', 'Custodia per mappe o pergamene'];
function invList() {
  const s = W.s, items = s.inv.items.map((it, i) => [it, i]);
  const groups = [...new Set(items.map(([it]) => String(it.g || '').trim()).filter(Boolean))];
  const kgOf = arr => arr.reduce((t, [it]) => t + (Number(it.w) || 0) * Math.max(0, num(it.q)), 0);
  const row = ([it, i]) => {
    const p = 'inv.items.' + i + '.';
    if (E()) return '<div class="shInvRow"><div class="shInvL1">' + (isGm()   // l'immagine la sceglie solo il Master; per il giocatore è quella automatica (dal nome) o quella data dal Master
      ? '<button class="shInvImg' + rarCls(it) + '" data-ii="' + i + '" data-invimg="' + i + '" title="Immagine: tocca per cambiarla" aria-label="Cambia l\'immagine di ' + esc(it.n || 'questo oggetto') + '">' + itemPic(it, 18) + '<span class="cg">Cambia</span></button>'
      : '<span class="shInvImg ro' + rarCls(it) + '" data-ii="' + i + '">' + itemPic(it, 18) + '</span>') + inp(p + 'n', { max: 60, ph: 'Oggetto' }) + inp(p + 'q', { type: 'num', min: 0, rerender: true, cls: 'q' }) +
      inp(p + 'w', { type: 'dec', rerender: true, ph: 'kg' }) + '<label class="shChk" title="Sintonia">' + inp(p + 'att', { type: 'check', rerender: true }) + ' ✦</label>' +
      '<button class="btn shDel" data-del="inv.items.' + i + '" title="Togli">✕</button></div>' +
      '<div class="shInvL2">' + inp(p + 'note', { max: 80, ph: 'Note' }) + inp(p + 'g', { max: 40, ph: 'Gruppo / contenitore', list: 'shInvGroups', rerender: true }) +
        '<span title="Rarità (colora la casella)">' + inp(p + 'rar', { type: 'select', rerender: true, opts: [['', 'Rarità —']].concat(RARITA_LISTA.map(r => [r, r])) }) + '</span></div></div>';
    const w = (Number(it.w) || 0) * Math.max(1, num(it.q));
    const rc = it.rar ? RARITA[it.rar] : '';
    return '<div class="shItem"><span><span class="shItemPic' + rarCls(it) + '">' + itemPic(it, 16) + '</span>' + (it.att ? '✦ ' : '') + '<span' + (rc ? ' style="color:' + rc + '"' : '') + '>' + esc(it.n || 'Oggetto') + '</span>' + (num(it.q) > 1 ? ' <b>×' + num(it.q) + '</b>' : '') + '</span><span class="small muted">' + esc(it.note || '') + '</span>' +
      '<span class="shGrow"></span><span class="small muted">' + (w ? R.fmtKg(w) + ' kg' : '') + '</span>' +
      (it.d ? '<button class="btn small shInfo" data-info="' + i + '" title="Descrizione" aria-label="Descrizione di ' + esc(it.n || 'oggetto') + '">?</button>' : '') +
      (it.nuovo ? '<button class="shNew" data-nuovo="' + i + '" title="Arrivato dal Master: tocca per segnarlo come visto">Nuovo</button>' : '') + '</div>' +
      (it.d && W.invInfo[i] ? '<div class="shItemD small">' + (it.rar ? '<b style="color:' + rc + '">' + esc(it.rar) + '</b> · ' : '') + esc(it.d).replace(/\n/g, '<br>') + '</div>' : '');
  };
  const loose = items.filter(([it]) => !String(it.g || '').trim());
  return (E() ? '<div class="shInvHead small muted"><span></span><span>Oggetto</span><span>Q.tà</span><span>Kg (uno)</span></div>' : '') +
    loose.map(row).join('') +
    groups.map(g => {
      const its = items.filter(([it]) => String(it.g || '').trim() === g), open = !!W.invOpen[g];
      return '<details class="shInvGrp" data-g="' + esc(g) + '"' + (open ? ' open' : '') + '><summary><b>' + esc(g) + '</b><span class="small muted">' + its.length + (its.length === 1 ? ' oggetto' : ' oggetti') +
        ' · ' + R.fmtKg(kgOf(its)) + ' kg</span></summary>' + its.map(row).join('') + '</details>';
    }).join('') +
    (E() ? '<datalist id="shInvGroups">' + [...new Set(groups.concat(CONTENITORI))].map(g => '<option value="' + esc(g) + '">').join('') + '</datalist>' : '');
}

/* ---------- modifiche ---------- */
function setPath(path, val) {
  const ks = path.split('.'); let o = W.s;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = val;
}
function readInput(el) {
  const t = el.dataset.t;
  if (t === 'b') return el.checked;
  if (t === 'n') return el.value === '' ? 0 : num(el.value);
  if (t === 'd') { const d = Number(String(el.value).replace(',', '.')); return Number.isFinite(d) && d > 0 ? Math.round(d * 1000) / 1000 : 0; }
  if (el.dataset.k === 'hp.auto' || el.dataset.k === 'spell.slotAuto') return el.value !== 'false';
  return el.value;
}
// cariche della classe e della specie: si aggiungono da sole (tranne quelle che il giocatore ha tolto)
export function autoPresets() {
  const s = W.s;
  R.presetsFor(s).forEach(p => {
    if (!s.res.some(r => r.auto === p.k) && !s.resOff.includes(p.k)) s.res.push({ n: p.n, auto: p.k, u: 0 });
  });
}
// il nome della scheda va anche sulla pedina (mappa, turni, 3D): solo la pedina di chi la usa o del Master
export function nomeSuPedina() {
  if (W.solo) return;
  const t = tok(), n = String((W.s && W.s.nome) || '').trim().slice(0, 40);
  if (t && n && t.name !== n && !t.mon && (isGm() || t.owner === S.user.uid)) hooks.changeTok(t.id, { name: n });
}
function onEdit(el, full) {
  const k = el.dataset.k;
  let v = readInput(el);
  if (k.startsWith('ab.')) v = Math.max(1, Math.min(30, v || 10));
  if (/^classes\.\d+\.lv$/.test(k)) v = Math.max(1, Math.min(20, v || 1));
  setPath(k, v);
  if (k === 'nome') nomeSuPedina();
  // classe dell'SRD: dado vita, e alla prima classe tiri salvezza e caratteristica da incantatore suggeriti
  const m = k.match(/^classes\.(\d+)\.n$/);
  if (m) {
    const ci = R.classInfo(v);
    if (ci) {
      W.s.classes[m[1]].hd = ci.hd;
      if (m[1] === '0' && !Object.values(W.s.sv).some(Boolean)) {
        ci.sv.forEach(a => { W.s.sv[a] = true; });
        toast('Tiri salvezza di ' + ci.sv.map(a => R.ABIL_NAME[a]).join(' e ') + ' segnati dalla classe ' + String(v).trim());
      }
      if (ci.ab && !W.s.spell.ab) W.s.spell.ab = ci.ab;
    }
  }
  if (/^classes\.|^specie$/.test(k)) autoPresets();
  // lo scudo della CA è quello della seconda mano della plancia: tolto qui, lascia libera anche quella
  if (k === 'ac.shield' && !v && W.s.hud && W.s.hud.eq && /scudo/i.test(String(W.s.hud.eq.mano2 || ''))) W.s.hud = Object.assign({}, W.s.hud, { eq: Object.assign({}, W.s.hud.eq, { mano2: '' }) });
  if (/^ac\.(mode|base|maxDex)$/.test(k)) { delete W.s.ac.arm; delete W.s.ac.furt; delete W.s.ac.forReq; }   // valori a mano: non è più l'armatura del catalogo
  touch();
  if (full || el.dataset.r) render(); else updateComputed();
}
win.addEventListener('focusout', e => { if (e.target.classList && e.target.classList.contains('shThpIn') && W.thpEd) setTimeout(() => { if (W.thpEd) { W.thpEd = false; render(); } }, 150); });
win.addEventListener('input', e => {
  const el = e.target;
  if (el.classList.contains('shHpIn') || el.classList.contains('shThpIn')) return;
  if (el.dataset && el.dataset.k && !el.dataset.r && el.tagName !== 'SELECT' && el.type !== 'checkbox') onEdit(el);
  // nome di un oggetto: l'immagine indovinata si aggiorna mentre si scrive
  const m = el.dataset && /^inv\.items\.(\d+)\.n$/.exec(el.dataset.k || '');
  if (m) { const b = win.querySelector('.shInvImg[data-ii="' + m[1] + '"]'), it = W.s && W.s.inv.items[m[1]]; if (b && it) b.innerHTML = itemPic(it, 18) + (b.dataset.invimg !== undefined ? '<span class="cg">Cambia</span>' : ''); }
});
win.addEventListener('change', e => {
  const el = e.target;
  if (el.classList.contains('shHpIn')) return setHp(num(el.value));
  if (el.classList.contains('shThpIn')) {
    const v = Math.min(999, Math.max(0, Math.floor(num(el.value)))), t = tok(); W.thpEd = false;
    if (t && hooks.changeTok) hooks.changeTok(t.id, { thp: v }); else { W.s.thp = v; touch(); }
    return render();
  }
  if (el.dataset && el.dataset.k && (el.dataset.r || el.tagName === 'SELECT' || el.type === 'checkbox')) onEdit(el, el.dataset.r);
});

function setHp(v) {
  const t = tok(); if (!t) return;
  const mx = R.hpMax(W.s);
  // PF temporanei, privo di sensi a 0 PF, tiri contro la morte: cambiaPf (pedine.js)
  if (hooks.cambiaPf) hooks.cambiaPf(t.id, Math.min(mx, v)); else hooks.changeTok(t.id, { hp: Math.max(0, Math.min(mx, v)) });
  render();                                       // subito (anche col campo dei PF ancora attivo)
}
const newItem = { classes: () => ({ n: '', sub: '', lv: 1, hd: 8, used: 0 }), atk: () => ({ n: '', ab: 'for', prof: true, mag: 0, dmg: '1d8', dmg2: '', addMod: true, type: '', mast: '', note: '' }),
  'spell.list': () => ({ n: '', lv: 1, prep: true, conc: false, rit: false, t: '1 azione', r: '', kind: '', sab: 'des', f: '', up: '', heal: false, addMod: false, scale: true, d: '' }), res: () => ({ n: '', m: 1, u: 0, rest: 'long' }),
  'inv.items': () => ({ n: '', q: 1, w: 0, att: false, note: '', g: '' }), featList: () => ({ n: '', src: '', d: '' }) };

win.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !W.s || !win.contains(b)) return;
  const s = W.s, t = tok();
  if (b.dataset.add) { get(b.dataset.add).push(newItem[b.dataset.add]()); touch(); return render(); }
  if (b.dataset.del) {
    const p = b.dataset.del.split('.'), i = Number(p.pop()), arr = get(p.join('.'));
    if (p.join('.') === 'res' && arr[i] && arr[i].auto && !s.resOff.includes(arr[i].auto)) s.resOff.push(arr[i].auto);   // tolta a mano: non torna da sola
    arr.splice(i, 1); touch(); return render();
  }
  if (b.dataset.stato) {
    const k = b.dataset.stato, st = R.statiDisponibili(s).find(x => x.k === k); if (!st) return;
    const on_ = !R.attivo(s, k);
    if (on_ && st.res) {
      const r = s.res.find(z => st.res.test(String(z.n || '')));
      if (r && R.resMax(s, r) > 0 && R.resLeft(s, r) <= 0) return toast(st.n + ': nessun utilizzo rimasto (si recupera col riposo)', true);
      if (r) r.u = num(r.u) + 1;
    }
    s.attivi = Object.assign({}, s.attivi || {}); if (on_) s.attivi[k] = true; else delete s.attivi[k];
    touch(); render(); return toast(st.n + (on_ ? ': attiva' : ': finita'));
  }
  if (b.dataset.nuovo !== undefined) { const it = s.inv.items[b.dataset.nuovo]; if (it) { delete it.nuovo; touch(); render(); } return; }
  if (b.dataset.info !== undefined) { W.invInfo[b.dataset.info] = !W.invInfo[b.dataset.info]; return render(); }
  if (b.dataset.invimg !== undefined && isGm()) {
    const i = Number(b.dataset.invimg), it = s.inv.items[i]; if (!it) return;
    const v = await pickItemImage({ it, portrait: s.img || (t && t.img) || '', char: W.char });
    if (!v || W.s !== s || !s.inv.items[i]) return;
    applyPick(s.inv.items[i], v, W.char); touch(); return render();
  }
    if (b.id === 'shPresets') { R.presetsFor(s).forEach(p => { s.resOff = s.resOff.filter(k => k !== p.k); }); autoPresets(); touch(); return render(); }
  if (b.dataset.lvl) { const cl = s.classes[0]; cl.lv = Math.max(1, Math.min(20, num(cl.lv) + Number(b.dataset.lvl))); cl.used = Math.min(num(cl.used), cl.lv); autoPresets(); touch(); return render(); }
  if (b.dataset.sv) {
    const k = b.dataset.sv, from = classSave(k);
    if (!Object.values(s.sv).some(Boolean)) R.ABIL.forEach(([a]) => { if (R.svProf(s, a)) s.sv[a] = true; });   // quelle della classe diventano scritte
    if (s.sv[k] && from && !(svArm.k === k && Date.now() - svArm.t < 4000)) {   // competenza data dalla classe: il primo clic avvisa
      svArm = { k, t: Date.now() };
      return toast('La competenza nel TS di ' + R.ABIL_NAME[k] + ' viene dalla classe ' + from + ': clicca di nuovo per toglierla', true);
    }
    s.sv[k] = !s.sv[k]; touch(); return render();
  }
  if (b.dataset.prof) { s.sk[b.dataset.prof] = (num(s.sk[b.dataset.prof]) + 1) % 3; touch(); return render(); }
  if (b.dataset.hp) return setHp(num(t.hp) + Number(b.dataset.hp));
  if (b.dataset.ds) {
    const d = cleanDs(t.ds) || { s: 0, f: 0 }, k = b.dataset.ds[0], n = Number(b.dataset.ds[1]);
    d[k] = d[k] === n ? n - 1 : n; return hooks.changeTok(t.id, { ds: d });
  }
  // cariche: clic su una piena = la usi (con quelle dopo), clic su una vuota = la recuperi
  if (b.dataset.charge) {
    const [i, j] = b.dataset.charge.split('.').map(Number), r = s.res[i], m = R.resMax(s, r), left = R.resLeft(s, r);
    r.u = Math.max(0, Math.min(m, j < left ? m - j : m - j - 1)); touch(); return render();
  }
  if (b.dataset.use) { const [i, d] = b.dataset.use.split('.').map(Number), r = s.res[i]; r.u = Math.max(0, Math.min(R.resMax(s, r), num(r.u) + d)); touch(); return render(); }
  if (b.id === 'shThp') { W.thpEd = true; render(); const n = win.querySelector('.shThpIn'); if (n) { n.focus(); n.select(); } return; }
  if (b.id === 'shInsp') { s.insp = !s.insp; touch(); return render(); }
  if (b.dataset.col) { const [i, h] = b.dataset.col.split('.'); s.res[i].col = h; touch(); return render(); }
  if (b.id === 'shConcEnd') { toast(s.conc + ': concentrazione terminata'); if (!W.solo && hooks.incFinito) hooks.incFinito(W.id, s.conc); s.conc = ''; touch(); return render(); }
  if (b.dataset.cast !== undefined) return castSpell(Number(b.dataset.cast));
  if (b.dataset.slot) { const [i, j] = b.dataset.slot.split('.').map(Number), m = R.slotMax(s, i), sl = s.spell.slots[i], left = m - Math.min(num(sl.u), m); sl.u = j < left ? m - j : m - j - 1; touch(); return render(); }
  if (b.dataset.pact !== undefined) { const j = Number(b.dataset.pact), m = R.pactMax(s).n, left = m - Math.min(num(s.spell.pact.u), m); s.spell.pact.u = j < left ? m - j : m - j - 1; touch(); return render(); }
  if (b.id === 'shShort') return rest(false);
  if (b.id === 'shLong') { if (!confirmInline(b, 'Confermi il riposo lungo?')) return; return rest(true); }
  if (b.dataset.roll) { e.preventDefault(); return doRoll(b.dataset.roll, b); }
});

/* ---------- tiri ---------- */
async function doRoll(key, btn) {
  const s = W.s, t = tok(), [k, a] = key.split(':'), x = exh();
  let adv = W.adv, f, label, nota = '';
  const scelto = W.adv || 0;
  const lab = l => { const gm = isGm() && t && t.owner !== S.user.uid; return ((gm ? (s.nome || t.name || '').split(' ')[0] + ': ' : '') + l).slice(0, 40); };
  switch (k) {
    case 'ab': { const ad = R.disForDes(s, a); adv = R.unisci(adv, R.checkAdv(s, a) ? 1 : 0, K.condProva(t) || ad ? -1 : 0); f = R.d20(R.mod(s, a), adv, x); label = 'Prova di ' + R.ABIL_NAME[a];
      nota = notaTiro({ scelto, pro: [R.checkAdv(s, a) ? 'Ira' : ''], contro: [K.condProva(t) || '', ad], x, altro: [K.notaSensi(t)] }); break; }
    case 'sv': {
      const cs = K.condTs(t, a);
      if (cs.fail) { toast('TS ' + R.ABIL_NAME[a] + ': fallito automaticamente (' + cs.fail + ')', true); f = '0'; label = 'TS ' + R.ABIL_NAME[a] + ': fallito (' + cs.fail + ')'; break; }
      const ad = R.disForDes(s, a);
      adv = R.unisci(adv, R.saveAdv(s, a) ? 1 : 0, cs.dis || ad ? -1 : 0); f = R.d20(R.saveBonus(s, a), adv, x); label = 'TS ' + R.ABIL_NAME[a];
      nota = notaTiro({ scelto, pro: [R.saveAdv(s, a) || ''], contro: [cs.dis || '', ad], x }); break;
    }
    case 'sk': {
      const arm = a === 'furtivita' && stealthDis(s), pro = R.checkAdv(s, (R.SKILLS.find(z => z[0] === a) || [])[2], a), ad = R.disForDes(s, (R.SKILLS.find(z => z[0] === a) || [])[2]);
      adv = R.unisci(adv, arm || ad ? -1 : 0, pro ? 1 : 0, K.condProva(t) ? -1 : 0);   // armatura: svantaggio; Ira (Forza), Atleta straordinario: vantaggio; si annullano
      f = R.d20(R.skillBonus(s, a), adv, x); label = (R.SKILLS.find(z => z[0] === a) || [])[1] + (arm ? ' (armatura)' : '');
      nota = notaTiro({ scelto, pro: [pro ? (R.attivo(s, 'ira') ? 'Ira' : 'privilegio') : ''], contro: [arm ? 'armatura' : '', K.condProva(t) || '', ad], x, altro: [K.notaSensi(t), a === 'percezione' && auto('oscurita') && t && luceSu(t) < 1 ? 'luce fioca o area leggermente oscurata: svantaggio se ti serve la vista' : ''] }); break;
    }
    case 'ini': if (t && !isGm() && hooks.iniGiaTirata && hooks.iniGiaTirata(t.id)) return toast('Hai già tirato l\'iniziativa per questo combattimento', true);
      adv = R.unisci(adv, R.initAdv(s) || K.condIni(t).adv ? 1 : 0, K.condIni(t).dis || R.disForDes(s, 'des') ? -1 : 0); f = R.d20(R.initBonus(s), adv, x); label = 'Iniziativa';
      nota = notaTiro({ scelto, pro: [R.initAdv(s) ? 'privilegio' : '', K.condIni(t).adv || ''], contro: [K.condIni(t).dis || '', R.disForDes(s, 'des')], x }); break;
    case 'atk': { const da = R.atkDisAuto(s, s.atk[a]);   // Pesante, armatura senza addestramento
      adv = R.unisci(adv, R.atkAdvAuto(s, s.atk[a]), K.condAttacco(t, null, 99).adv.length ? 1 : 0, K.condAttacco(t, null, 99).dis.length || da.length ? -1 : 0); f = R.d20(R.atkBonus(s, s.atk[a]), adv, x); label = (s.atk[a].n || 'Attacco') + ': colpire';
      nota = notaTiro({ scelto, pro: [R.atkAdvAuto(s, s.atk[a]) ? (R.attivo(s, 'miraFerma') ? 'Mira ferma' : 'Attacco irruento') : ''].concat(K.condAttacco(t, null, 99).adv), contro: K.condAttacco(t, null, 99).dis.concat(da), x, altro: [R.competenzaArma(s, s.atk[a]) === false ? 'senza competenza nell\'arma' : ''] }); break; }
    case 'dmg': f = R.dmgFormula(s, s.atk[a]); label = (s.atk[a].n || 'Attacco') + ': danni'; break;
    case 'crit': f = R.dmgFormula(s, s.atk[a], true); label = (s.atk[a].n || 'Attacco') + ': critico'; break;
    case 'satk': adv = R.unisci(adv, R.attivo(s, 'stregInn') ? 1 : 0); f = R.d20(R.spellAtk(s), adv, x); label = 'Attacco con incantesimo';
      nota = notaTiro({ scelto, pro: [R.attivo(s, 'stregInn') ? 'Stregoneria innata' : ''], x }); break;
    case 'spell': case 'scrit': { const sp = s.spell.list[a], lv = Number(key.split(':')[2]) || num(sp.lv);
      f = spellFormula(sp, lv, k === 'scrit'); label = (sp.n || 'Incantesimo') + (k === 'scrit' ? ': critico' : sp.heal ? ': cura' : ': danni') + (lv > num(sp.lv) ? ' (' + lv + '°)' : ''); break; }
    case 'conc': if (s.concAdv) adv = Math.min(1, adv + 1); f = R.d20(R.saveBonus(s, 'cos'), adv, x); label = 'TS concentrazione';
      nota = notaTiro({ scelto, pro: [s.concAdv ? 'Incantatore di guerra' : ''], x }); break;
    case 'hd': return spendHd(Number(a), btn);
    default: return;
  }
  if (W.adv) { W.adv = 0; render(); }             // vantaggio e svantaggio valgono per un solo tiro
  // l'iniziativa porta con sé la pedina: il combattimento la mette da solo nell'ordine dei turni
  await roll(f, lab(label), undefined, Object.assign(k === 'ini' && t ? { ini: t.id } : {}, nota ? { nota } : {}));
}
async function spendHd(i, btn) {
  const s = W.s, cl = s.classes[i], t = tok();
  if (!cl || num(cl.lv) - num(cl.used) <= 0) return;
  btn.disabled = true;
  const cm = R.mod(s, 'cos');
  const r = await roll('1d' + (num(cl.hd) || 8) + (cm ? (cm > 0 ? '+' : '') + cm : ''), 'Dado vita');
  if (!r || r.total === undefined) { btn.disabled = false; return; }
  cl.used = num(cl.used) + 1; touch(); render();
  const mx = R.hpMax(s);
  hooks.changeTok(t.id, { hp: Math.min(mx, num(t.hp) + Math.max(0, r.total)) });
}
function rest(long) {
  const t0 = tok();
  if (!isGm() && t0 && S.combatToks && S.combatToks.has(t0.id)) return toast('Non puoi riposare durante il combattimento', true);
  const f = restSheet(W.s, tok(), long);
  if (f) hooks.changeTok(tok().id, f);
  touch(); render();
  toast(long ? 'Riposo lungo fatto' : 'Riposo breve: cariche e slot del patto recuperati');
}
// riposo sulla scheda s (anche dalla plancia): cambia la scheda e restituisce cosa cambiare sulla pedina t (o null)
export function restSheet(s, t, long) {
  s.attivi = {};                                   // dopo un riposo Ira, Attacco irruento e gli altri stati sono finiti
  s.res.forEach(r => {
    const how = R.resRest(s, r);
    if (long ? how !== '' : how === 'short') r.u = 0;
    else if (!long && how === 'short1') r.u = Math.max(0, num(r.u) - 1);
  });
  s.spell.pact.u = 0;
  s.spell.list.forEach(sp => { if (sp.free && (long || sp.free === 'short')) sp.fu = 0; });   // lanci gratuiti
  if (long) {
    s.spell.slots.forEach(sl => { sl.u = 0; });
    s.classes.forEach(cl => { cl.used = 0; });
    s.conc = ''; s.thp = 0;
    if (!W.solo && t && hooks.incFinito) hooks.incFinito(t.id, '*');   // col riposo lungo finiscono gli incantesimi in corso
    const f = { hp: R.hpMax(s), thp: 0, ds: { s: 0, f: 0 } };
    const cd = Object.assign({}, (t && t.conds) || {});
    if (cd.indebolimento) { if (cd.indebolimento > 1) cd.indebolimento--; else delete cd.indebolimento; f.conds = cd; }
    return t ? f : null;
  }
  return null;
}

/* ---------- aggiornamenti dalla pedina ---------- */
on('pedine', () => {
  if (win.hidden || !W.s) return;
  if (!tok()) return close();
  if (win.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { updateComputed(); return; }
  render();
});

// Master con la scheda aperta: scegliendo la pedina di un altro personaggio, la scheda passa a quello
on('selezione', () => {
  if (win.hidden || !isGm() || !S.selected || S.selected === W.id) return;
  const t = S.tokens.find(x => x.id === S.selected);
  if (t && !t.mon && t.owner) openSheet(t.id);
});

/* ---------- pulsante «📜 Scheda» per il giocatore ---------- */
const btn = $('shBtn');
function myToks() { return S.tokens.filter(t => t.owner === S.user.uid && !t.mon); }
on('pedine', () => { if (btn) btn.hidden = isGm() || !myToks().length; });
if (btn) btn.onclick = () => {
  const mine = myToks();
  if (!mine.length) return toast('Non hai ancora una pedina: chiedila al Master', true);
  const sel = mine.find(t => t.id === S.selected) || mine[0];
  if (!win.hidden && W.id === sel.id) return close();
  openSheet(sel.id);
};
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !W.solo && !win.hidden && !win.contains(document.activeElement)) close(); });

hooks.avvisoSchede = avvisoSchede;
// avvisi dell'equipaggiamento sull'arma (blocco 5): competenza dalle competenze della scheda, Pesante, Ricarica
function avvisiArmaScheda(s, w) {
  const a = [R.competenzaArma(s, w) === false ? 'Senza competenza (secondo le competenze della scheda): niente bonus di competenza' : '',
    R.motivoPesante(s, w) ? 'Pesante: svantaggio (' + (R.motivoPesante(s, w).match(/\((.*)\)/) || ['', ''])[1] + ')' : ''].filter(Boolean);
  return a.length ? '<p class="shWarn">' + a.map(esc).join('<br>') + '</p>' : '';
}
