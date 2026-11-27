// Scheda del personaggio (regole 2024): finestra spostabile e ridimensionabile, una pagina sola come la
// scheda ufficiale (valori principali, cariche, caratteristiche con TS e abilità, attacchi, incantesimi,
// privilegi, riposi e zaino). ✏️ Modifica = si compila; 🎲 Gioca = i valori sono fissi e si clicca per tirare.
// La compila il giocatore (proprietario della pedina); il Master può aprirla e correggerla.
// Dati: tables/{tid}/sheets/{pedina} (li leggono il Master e il proprietario). I PF attuali, i tiri contro
// la morte e l'Indebolimento sono quelli della pedina; i PF massimi calcolati si copiano sulla pedina.
import { db, doc, setDoc, onSnapshot } from '../firebase.js';
import { $, S, tid, isGm, hooks, on, toast, errMsg, esc, confirmInline } from './stato.js';
import { roll } from './dadi.js';
import * as R from './regole.js';
import { cleanDs } from './tirimorte.js';

const win = $('shWin');
const W = { id: null, s: null, unsub: null, mode: 'play', tab: 'main', adv: 0, saveT: 0, dirty: false, remote: null, lvSel: {}, spOpen: {}, spf: { q: '', prep: false } };
const ref = id => doc(db, 'tables', tid, 'sheets', id);
const tok = () => S.tokens.find(t => t.id === W.id);
const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const SIZES = ['Minuscola', 'Piccola', 'Media', 'Grande', 'Enorme', 'Mastodontica'];
const SLV = ['Trucchetto', '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°'];

function blank(t) {
  return {
    v: 1, owner: t.owner || '', nome: t.name || '', specie: '', bg: '', all: '', size: 'Media', speed: '9 m',
    classes: [{ n: '', sub: '', lv: 1, hd: 8, used: 0 }],
    ab: { for: 10, des: 10, cos: 10, int: 10, sag: 10, car: 10 }, sv: {}, svx: {}, sk: {}, skx: {}, jack: false,
    ini: { alert: false, adv: false, x: 0 }, ac: { mode: 'manual', manual: 10, base: 11, maxDex: 2, shield: false, x: 0 },
    hp: { auto: true, extra: 0, manual: 10 }, insp: false, passX: 0, prof: { armi: '', arm: '', str: '', lin: '' },
    atk: [], spell: { ab: '', x: 0, slotAuto: true, slots: Array.from({ length: 9 }, () => ({ m: 0, u: 0 })), pact: { m: 0, lv: 0, u: 0 }, list: [] },
    res: [], resOff: [], inv: { items: [], coins: { mr: 0, ma: 0, me: 0, mo: 0, mp: 0 } }, featList: [], notes: '',
  };
}
// completa una scheda salvata con i campi che mancano (schede vecchie o parziali)
function fill(s, t) {
  const b = blank(t || {});
  for (const k in b) if (s[k] === undefined || s[k] === null) s[k] = b[k];
  ['ab', 'ini', 'ac', 'hp', 'prof', 'spell', 'inv'].forEach(k => { for (const j in b[k]) if (s[k][j] === undefined) s[k][j] = b[k][j]; });
  if (!Array.isArray(s.spell.slots) || s.spell.slots.length !== 9) s.spell.slots = b.spell.slots;
  for (const j in b.inv.coins) if (s.inv.coins[j] === undefined) s.inv.coins[j] = 0;
  // versione precedente: risorse con «c» (rimaste) → «u» (usate); privilegi e talenti in testo libero → elenco
  s.spell.list.forEach(sp => { ['kind', 'up'].forEach(k => { if (sp[k] === undefined) sp[k] = ''; }); if (!sp.sab) sp.sab = 'des'; if (sp.scale === undefined) sp.scale = true; });
  if (typeof s.conc !== 'string') s.conc = '';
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
  W.id = id; W.s = null; W.adv = 0; W.tab = 'main'; W.lvSel = {}; W.spOpen = {}; W.spf = { q: '', prep: false };
  win.hidden = false; place();
  win.innerHTML = '<div class="shHead"><b>📜 Scheda</b><span class="shGrow"></span><button class="cbIcon" id="shX" title="Chiudi">✕</button></div><div class="shBody"><p class="muted small" style="padding:12px">Caricamento…</p></div>';
  win.querySelector('#shX').onclick = close;
  W.unsub = onSnapshot(ref(id), snap => {
    const tt = tok();
    if (!snap.exists()) {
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
export function close() {
  if (W.unsub) W.unsub(); W.unsub = null;
  if (W.dirty) save(true);
  W.id = null; W.s = null; win.hidden = true; win.innerHTML = '';
}
win.addEventListener('focusout', () => setTimeout(() => {
  if (W.remote && !win.contains(document.activeElement)) { W.s = W.remote; W.remote = null; render(); }
}, 0));

/* ---------- salvataggio ---------- */
function touch() { W.dirty = true; clearTimeout(W.saveT); W.saveT = setTimeout(() => save(), 700); }
async function save(now) {
  clearTimeout(W.saveT);
  if (!W.s || !W.id) return;
  const id = W.id, data = JSON.parse(JSON.stringify(W.s));
  W.dirty = false;
  try { await setDoc(ref(id), data); } catch (er) { toast(errMsg(er), true); }
  syncTok(data, id);
}
// PF massimi calcolati → pedina
function syncTok(s, id) {
  const t = S.tokens.find(x => x.id === id); if (!t || !hooks.changeTok) return;
  const mx = R.hpMax(s);
  if (t.maxHp === mx) return;
  const full = !t.maxHp || (t.hp ?? 0) >= t.maxHp;               // era al massimo: resta al massimo
  hooks.changeTok(id, { maxHp: mx, hp: full ? mx : Math.min(t.hp ?? mx, mx) });
}

/* ---------- finestra ---------- */
const POS = () => 'tv_shpos_' + tid, SIZE = () => 'tv_shsize_' + tid;
function place() {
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
  try { localStorage.setItem(SIZE(), JSON.stringify({ w: win.offsetWidth, h: win.offsetHeight })); } catch (e) {}
}).observe(win);
function dragHead(h) {
  h.onpointerdown = e => {
    if (e.target.closest('button,input,select,label')) return;
    e.preventDefault();
    const r = win.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = ev => { win.style.left = Math.max(0, Math.min(ev.clientX - ox, window.innerWidth - 120)) + 'px'; win.style.top = Math.max(0, Math.min(ev.clientY - oy, window.innerHeight - 40)) + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      try { localStorage.setItem(POS(), JSON.stringify({ x: parseInt(win.style.left), y: parseInt(win.style.top) })); } catch (er) {} };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
}

/* ---------- piccoli pezzi di HTML ---------- */
const E = () => W.mode === 'edit';
const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), W.s);
function inp(path, o = {}) {           // campo collegato alla scheda (data-k = percorso, data-t = tipo)
  const v = get(path), t = o.type || 'text';
  const cls = 'shIn' + (o.cls ? ' ' + o.cls : ''), r = o.rerender ? ' data-r="1"' : '';
  if (t === 'check') return '<input type="checkbox" class="' + cls + '" data-k="' + path + '" data-t="b"' + (v ? ' checked' : '') + r + (o.title ? ' title="' + esc(o.title) + '"' : '') + '>';
  if (t === 'area') return '<textarea class="' + cls + '" data-k="' + path + '" data-t="s" rows="' + (o.rows || 4) + '" placeholder="' + esc(o.ph || '') + '">' + esc(v) + '</textarea>';
  if (t === 'select') return '<select class="' + cls + '" data-k="' + path + '" data-t="' + (o.num ? 'n' : 's') + '"' + r + '>' + o.opts.map(([k, l]) => '<option value="' + esc(k) + '"' + (String(v ?? '') === String(k) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
  return '<input class="' + cls + '"' + (t === 'num' ? ' type="number"' + (o.min !== undefined ? ' min="' + o.min + '"' : '') + (o.max !== undefined ? ' max="' + o.max + '"' : '') : '') +
    ' data-k="' + path + '" data-t="' + (t === 'num' ? 'n' : 's') + '" value="' + esc(v ?? '') + '"' + r + (o.list ? ' list="' + o.list + '"' : '') +
    (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.w ? ' style="width:' + o.w + '"' : '') + (o.max && t !== 'num' ? ' maxlength="' + o.max + '"' : '') + '>';
}
const txt = (path, ph = '—') => { const v = get(path); return v === '' || v == null ? '<span class="muted">' + ph + '</span>' : esc(v); };
const field = (label, inner, cls = '') => '<label class="shF ' + cls + '"><span>' + label + '</span>' + inner + '</label>';
const c = (key) => '<span data-c="' + key + '">' + esc(comp(key)) + '</span>';      // valore calcolato
const rbtn = (key, label, val, extra = '') => E() ? '' : '<button class="shRoll" data-roll="' + key + '"' + extra + '>' + label + (val !== undefined ? ' <b>' + val + '</b>' : '') + '</button>';

/* ---------- valori calcolati ---------- */
function exh() {
  const t = tok(); if (!t) return 0;
  return Math.max(num((t.conds || {}).indebolimento), num((t.scond || {}).indebolimento));
}
function comp(key) {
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
    case 'dc': return s.spell.ab ? String(R.spellDC(s)) : '—';
    case 'satk': return s.spell.ab ? R.fmt(R.spellAtk(s)) : '—';
    case 'cd': return s.spell.ab ? 'CD incantesimi ' + R.spellDC(s) : '';
    case 'hd': { const cl = s.classes[a] || {}; return Math.max(0, num(cl.lv) - num(cl.used)) + '/' + num(cl.lv) + ' d' + (num(cl.hd) || 8); }
    default: return '';
  }
}
function updateComputed() {
  win.querySelectorAll('[data-c]').forEach(el => { el.textContent = comp(el.dataset.c); });
  const h = win.querySelector('.shTitle'); if (h) h.textContent = W.s.nome || 'Scheda';
}

/* ---------- disegno ---------- */
function render() {
  if (!W.s) return;
  const t = tok();
  if (!t) { close(); return; }
  const sc = win.querySelector('.shBody') ? win.querySelector('.shBody').scrollTop : 0;
  const gmOther = isGm() && t.owner !== S.user.uid, spellsTab = E() || hasSpells(W.s);
  if (W.tab !== W.lastTab) { W.lastTab = W.tab; }
  win.innerHTML =
    '<div class="shHead"><b class="shTitle"></b>' + (gmOther ? '<span class="small muted">(Master)</span>' : '') + '<span class="shGrow"></span>' +
    (E() ? '' : '<span class="shAdv" title="Vale per il prossimo tiro">' + [[0, 'Normale'], [1, 'Vantaggio'], [-1, 'Svantaggio']].map(([v, l]) => '<button data-adv="' + v + '" class="' + (W.adv === v ? 'on' : '') + '">' + l + '</button>').join('') + '</span>') +
    '<span class="shMode"><button data-mode="edit" class="' + (E() ? 'on' : '') + '">✏️ Modifica</button><button data-mode="play" class="' + (E() ? '' : 'on') + '">🎲 Gioca</button></span>' +
    '<button class="cbIcon" id="shTheme" title="Tema della scheda: ' + THEME_LABEL[shTheme()] + '">' + THEME_ICON[shTheme()] + '</button>' +
    '<button class="cbIcon" id="shX" title="Chiudi">✕</button></div>' +
    '<div class="shBody' + (E() ? ' editing' : '') + '">' + (W.tab === 'spells' && spellsTab ? pager(true, true) + spellPage() + pager(true) :
      hero(t) + (E() ? setup() : '') + vitals(t) + band() +
      '<div class="shCols"><section class="shPanel">' + abilities() + '</section><div class="shStack">' + attacks() + '</div></div>' +
      '<div class="shCols"><section class="shPanel">' + feats() + '</section><section class="shPanel">' + restInv() + '</section></div>' + (spellsTab ? pager(false) : '')) +
    '</div>' +
    '<datalist id="shClassList">' + Object.keys(R.CLASSES).map(k => '<option value="' + k + '">').join('') + '</datalist>' +
    '<datalist id="shMastList">' + Object.keys(R.MASTERIES).map(k => '<option value="' + k + '">').join('') + '</datalist>';
  updateComputed();
  win.querySelector('.shBody').scrollTop = sc;
  dragHead(win.querySelector('.shHead'));
  win.querySelector('#shX').onclick = close;
  win.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { W.mode = b.dataset.mode; render(); });
  win.querySelectorAll('[data-adv]').forEach(b => b.onclick = () => { W.adv = Number(b.dataset.adv); render(); });
  win.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { W.tab = b.dataset.tab; render(); win.querySelector('.shBody').scrollTop = 0; });
  win.querySelector('#shTheme').onclick = () => { const k = THEMES[(THEMES.indexOf(shTheme()) + 1) % THEMES.length]; try { localStorage.setItem('tv_shtheme', k); } catch (e) {} applyShTheme(); render(); };
  win.querySelectorAll('.shLvGroup').forEach(d => d.ontoggle = () => { W.spOpen[d.dataset.lv] = d.open; });
  const q = win.querySelector('.shSpQ');
  if (q) q.oninput = () => { W.spf.q = q.value; const pos = q.selectionStart; render(); const n = win.querySelector('.shSpQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const pr = win.querySelector('.shSpPrep'); if (pr) pr.onchange = () => { W.spf.prep = pr.checked; render(); };
  win.querySelectorAll('.shLvSel').forEach(sl => sl.onchange = () => { W.lvSel[sl.dataset.i] = sl.value; render(); });
}
// tema solo della scheda: come il sito, chiaro o scuro
const THEMES = ['site', 'light', 'dark'], THEME_LABEL = { site: 'come il sito', light: 'chiaro', dark: 'scuro' }, THEME_ICON = { site: '🌗', light: '☀️', dark: '🌙' };
const shTheme = () => { let v = 'site'; try { v = localStorage.getItem('tv_shtheme') || 'site'; } catch (e) {} return THEMES.includes(v) ? v : 'site'; };
function applyShTheme() { const v = shTheme(); if (v === 'site') delete win.dataset.theme; else win.dataset.theme = v; }
applyShTheme();
// pagine da sfogliare, come il PDF ufficiale: 1 = personaggio, 2 = incantesimi
const pager = (on2, top) => top ? '<div class="shPager top"><button data-tab="main">← Pagina 1 · Personaggio</button></div>'
  : '<nav class="shPager"><button data-tab="main" class="' + (on2 ? '' : 'on') + '"><i></i>Pagina 1 · Personaggio</button><button data-tab="spells" class="' + (on2 ? 'on' : '') + '"><i></i>Pagina 2 · Incantesimi</button>' +
    (on2 ? '' : '<button data-tab="spells" class="next">→</button>') + '</nav>';
const panelHead = (title, right = '') => '<div class="shPHead"><h3>' + title + '</h3>' + right + '</div>';

// intestazione: nome, specie · classi · background, livello
function hero() {
  const s = W.s, one = s.classes.length === 1;
  const sub = [s.specie, s.classes.map(cl => (cl.n || 'Classe') + (cl.sub ? ', ' + cl.sub : '') + (s.classes.length > 1 ? ' ' + num(cl.lv) : '')).join(' / '), s.bg].filter(Boolean).join(' · ');
  return '<header class="shHero"><div class="shHeroId"><span class="lbl">Personaggio</span><div class="shName">' + txt('nome', 'Senza nome') + '</div><div class="shHeroSub">' + esc(sub) + '</div></div>' +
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
    '<div class="shSub">Classe Armatura</div><div class="shRowF">' + field('Calcolo', inp('ac.mode', { type: 'select', rerender: true, opts: R.AC_MODES })) +
      (s.ac.mode === 'manual' ? field('CA', inp('ac.manual', { type: 'num' }), 'sm')
        : (['light', 'medium', 'heavy'].includes(s.ac.mode) ? field('Base armatura', inp('ac.base', { type: 'num' }), 'sm') : '') +
          (s.ac.mode === 'medium' ? field('Des massima', inp('ac.maxDex', { type: 'num' }), 'sm') : '') +
          field('Bonus magici', inp('ac.x', { type: 'num' }), 'sm') + (s.ac.mode !== 'monk' ? '<label class="shChk">' + inp('ac.shield', { type: 'check', rerender: true }) + ' Scudo (+2)</label>' : '')) + '</div>' +
    '<p class="small muted">Armature dell\'SRD: imbottita 11, cuoio 11, cuoio borchiato 12 (leggere); pelle 12, giaco di maglia 13, scaglie 14, corazza di piastre 14, mezza armatura 15 (medie); anelli 14, cotta di maglia 16, stecche 17, armatura completa 18 (pesanti).</p>' +
    '<div class="shSub">Punti ferita massimi</div><div class="shRowF">' + field('Calcolo', inp('hp.auto', { type: 'select', rerender: true, opts: [['true', 'Media fissa (automatico)'], ['false', 'A mano']] })) +
      (s.hp.auto === false ? field('PF massimi', inp('hp.manual', { type: 'num', min: 1 }), 'sm') : field('PF extra per livello', inp('hp.extra', { type: 'num' }), 'sm')) + '</div>' +
    (s.hp.auto !== false ? '<p class="small muted">1° livello: massimo del dado; poi metà + 1. Più Costituzione a ogni livello. PF extra: Robustezza nanica +1, talento Robusto +2.</p>' : '') +
    '<div class="shSub">Altri bonus</div><div class="shRowF">' + field('Iniziativa', inp('ini.x', { type: 'num' }), 'sm') + '<label class="shChk">' + inp('ini.alert', { type: 'check' }) + ' Talento Allerta (+ competenza)</label>' +
      '<label class="shChk">' + inp('ini.adv', { type: 'check' }) + ' Vantaggio all\'iniziativa</label>' + field('Percezione passiva', inp('passX', { type: 'num' }), 'sm') + '</div>' +
    '<label class="shChk wrap">' + inp('concAdv', { type: 'check' }) + ' Vantaggio ai TS di concentrazione (talento Incantatore di guerra)</label>' +
    '<label class="shChk wrap">' + inp('jack', { type: 'check' }) + ' Factotum (bardo): metà competenza alle prove di abilità senza competenza</label></section>';
}
// riga dei valori principali
function vitals(t) {
  const s = W.s, x = exh(), mx = R.hpMax(s), hp = num(t.hp), pct = Math.max(0, Math.min(100, hp / mx * 100));
  const d = cleanDs(t.ds), showDs = hp <= 0 || d;
  const acNote = (R.AC_MODES.find(m => m[0] === (s.ac.mode || 'manual')) || [])[1] || '';
  return '<section class="shVitals">' +
    '<div class="shStat hp"><span class="lbl">Punti ferita</span><div class="shHpTop"><span class="big">' + hp + '</span><span>/ <b>' + c('hpmax') + '</b> massimi</span></div>' +
      '<div class="shBar"><i class="' + (pct <= 25 ? 'crit' : pct <= 50 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' +
      '<div class="shHp"><button class="btn" data-hp="-1">−1</button><input type="number" class="shHpIn" value="' + hp + '" title="PF attuali"><button class="btn" data-hp="1">+1</button></div>' +
      (showDs ? '<div class="shDeath"><span class="lbl">Tiri contro la morte</span>' + dsPips(t) + '</div>' : '') + '</div>' +
    '<div class="shStat"><span class="lbl">Classe Armatura</span><span class="big">' + c('ac') + '</span><small>' + esc(s.ac.mode === 'manual' ? '' : acNote.replace(/ \(.*\)/, '')) + (s.ac.shield && s.ac.mode !== 'monk' ? ' · scudo' : '') + '</small></div>' +
    '<div class="shStat">' + (E() ? '<span class="lbl">Iniziativa</span><span class="big">' + c('ini') + '</span>' : '<button class="shStatRoll" data-roll="ini"><span class="lbl">Iniziativa</span><span class="big">' + comp('ini') + '</span></button>') + '<small>' + (R.initAdv(s) ? 'con vantaggio' : '') + '</small></div>' +
    '<div class="shStat"><span class="lbl">Velocità</span><span class="big">' + esc(s.speed || '—') + '</span><small>' + (x ? '−' + (x * R.EXH_SPEED).toLocaleString('it-IT') + ' m per Indebolimento' : esc(s.size || '')) + '</small></div>' +
    '<div class="shStat"><span class="lbl">Competenza</span><span class="big">' + c('pb') + '</span><small>' + c('cd') + '</small></div>' +
    '<div class="shStat"><span class="lbl">Percezione passiva</span><span class="big">' + c('pp') + '</span><small></small></div></section>' +
    (x ? '<div class="shWarn">😩 Indebolimento ' + x + ': −' + (2 * x) + ' a tutti i tiri di d20 della scheda (già sottratto).</div>' : '');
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
        : '<div class="shRowF shResEd">' + field('Nome', inp('res.' + i + '.n', { max: 40 })) + field('Massimo', inp('res.' + i + '.m', { type: 'num', min: 0, max: 99, rerender: true }), 'sm') +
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
  return '<section class="shBand">' + (items || '<span class="small muted">Nessuna carica: aggiungile da ✏️ Modifica.</span>') +
    '<button class="shToggle' + (s.insp ? ' on' : '') + '" id="shInsp">Ispirazione eroica</button>' +
    (slots || s.conc ? '<div class="shBandRow">' + (slots ? '<span class="lbl">Slot</span>' + slots : '') + (s.conc ? '<span class="shConcChip">🔆 Concentrazione: <b>' + esc(s.conc) + '</b> <button class="btn small ghost" id="shConcEnd">Termina</button></span>' : '') + '</div>' : '') + '</section>';
}
// colori dei rombi
const COLORS = [['#e0525c', 'rosso'], ['#d4a24c', 'oro'], ['#e08a3c', 'arancio'], ['#5cbf7d', 'verde'], ['#5b9bd5', 'blu'], ['#a77bdb', 'viola'], ['#8fb3c9', 'acciaio'], ['#e5e1d8', 'bianco']];
const PRESET_COL = { ira: '#e0525c', ispbard: '#a77bdb', incdivc: '#d4a24c', formasel: '#5cbf7d', recen: '#e08a3c', azimp: '#e08a3c', indom: '#8fb3c9', focus: '#5b9bd5', imposiz: '#d4a24c', incdivp: '#d4a24c', nemico: '#5cbf7d', stregInn: '#a77bdb', puntistr: '#a77bdb', recarc: '#5b9bd5', astmag: '#a77bdb', pietra: '#8fb3c9' };
const resColor = r => (COLORS.some(x => x[0] === r.col) ? r.col : null) || PRESET_COL[r.auto] || '#e0525c';
const swatches = i => '<span class="shSw">' + COLORS.map(([h, n]) => '<button class="shSwB' + (resColor(W.s.res[i]) === h ? ' on' : '') + '" style="--c:' + h + '" data-col="' + i + '.' + h + '" title="' + n + '"></button>').join('') + '</span>';
// caratteristiche, ognuna con il suo tiro salvezza e le sue abilità (come sulla scheda ufficiale)
function abilities() {
  const s = W.s, DOT = ['', ' on', ' exp'];
  return panelHead('Caratteristiche e abilità', '<span class="small muted">' + (E() ? 'clicca il pallino: ○ niente · ● competenza · ◉ maestria' : 'clicca un nome per tirare') + '</span>') +
    '<div class="shAbils">' + R.ABIL.map(([k, n]) => {
      const rows = ['<div class="shRow">' + (E() ? '<button class="shDot' + (s.sv[k] ? ' on' : '') + '" data-sv="' + k + '" title="Competenza"></button>' : '<span class="shDot' + (s.sv[k] ? ' on' : '') + '"></span>') +
        (E() ? '<span class="shRowN"><b>Tiro salvezza</b></span>' + inp('svx.' + k, { type: 'num', cls: 'xIn', ph: '±' }) + c('sv:' + k)
          : '<button class="shRollRow" data-roll="sv:' + k + '"><span><b>Tiro salvezza</b></span><b>' + comp('sv:' + k) + '</b></button>') + '</div>']
        .concat(R.SKILLS.filter(z => z[2] === k).map(([sk, sn]) => {
          const p = num(s.sk[sk]);
          return '<div class="shRow">' + (E() ? '<button class="shDot' + DOT[p] + '" data-prof="' + sk + '" title="Competenza / maestria"></button>' : '<span class="shDot' + DOT[p] + '"></span>') +
            (E() ? '<span class="shRowN">' + sn + '</span>' + inp('skx.' + sk, { type: 'num', cls: 'xIn', ph: '±' }) + c('sk:' + sk)
              : '<button class="shRollRow" data-roll="sk:' + sk + '"><span>' + sn + (p === 2 ? '<span class="shTag">MAE</span>' : '') + '</span><b>' + comp('sk:' + sk) + '</b></button>') + '</div>';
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
      field('Maestria', inp('atk.' + i + '.mast', { max: 30, list: 'shMastList', w: '110px' }), 'sm') + '</div><div class="shRowF">' +
      '<label class="shChk">' + inp('atk.' + i + '.prof', { type: 'check' }) + ' Competenza</label><label class="shChk">' + inp('atk.' + i + '.addMod', { type: 'check' }) + ' Modificatore ai danni</label>' +
      field('Note', inp('atk.' + i + '.note', { max: 120, ph: 'Da lancio (6/18 m), portata…' })) + '</div>' +
      '<div class="small muted">Colpire ' + c('atk:' + i) + ' · danni ' + c('dmg:' + i) + '</div></div>';
    const two = R.twoHanded(s, w), mt = R.masteryText(s, w);
    return '<div class="shWeap"><div class="shWeapH"><h4>' + esc(w.n || 'Attacco') + '</h4><span>' + esc([w.mast, w.type, w.dmg2 ? (two ? 'a due mani' : 'a una mano') : ''].filter(Boolean).join(' · ')) + '</span></div>' +
      '<div class="shWeapB"><button class="btn" data-roll="atk:' + i + '">Colpire <b>' + comp('atk:' + i) + '</b></button><button class="btn" data-roll="dmg:' + i + '">Danni <b>' + comp('dmg:' + i) + '</b></button>' +
      '<button class="btn ghost" data-roll="crit:' + i + '">Critico</button></div>' +
      ((w.note || mt) ? '<p>' + esc([w.note, mt ? w.mast + ': ' + mt : ''].filter(Boolean).join(' ')) + '</p>' : '') + '</div>';
  }).join('');
  return '<section class="shPanel">' + panelHead('Attacchi') + (list || '<p class="small muted">Nessun attacco. ' + (E() ? '' : 'Aggiungili da ✏️ Modifica.') + '</p>') +
    (E() ? '<button class="btn small" data-add="atk">+ Attacco</button>' : '') + '</section>';
}
// slot incantesimo (anche nella banda della pagina principale)
function slotsHTML() {
  const s = W.s, pm = R.pactMax(s);
  const row = Array.from({ length: 9 }, (_, i) => {
    const m = R.slotMax(s, i), u = Math.min(num(s.spell.slots[i].u), m);
    if (!m) return '';
    return '<div class="shCharges"><span class="lbl">' + SLV[i + 1] + '</span>' + Array.from({ length: m }, (_, j) => '<button class="shPip' + (j < m - u ? '' : ' used') + '" data-slot="' + i + '.' + j + '" aria-label="Slot di ' + (i + 1) + '° livello"></button>').join('') + '<span class="shChN">' + (m - u) + '/' + m + '</span></div>';
  }).join('') +
    (pm.n ? '<div class="shCharges"><span class="lbl">Patto ' + pm.lv + '°</span>' + Array.from({ length: pm.n }, (_, j) => '<button class="shPip pact' + (j < pm.n - num(s.spell.pact.u) ? '' : ' used') + '" data-pact="' + j + '"></button>').join('') + '<span class="shChN">' + (pm.n - num(s.spell.pact.u)) + '/' + pm.n + '</span></div>' : '');
  return row;
}
const hasSpells = s => !!(s.spell.ab || s.spell.list.length || R.pactMax(s).n || Array.from({ length: 9 }, (_, i) => R.slotMax(s, i)).some(Boolean));
const TIMES = ['1 azione', '1 azione bonus', '1 reazione', '1 minuto', '10 minuti', '1 ora', '8 ore'];
// livelli di slot con cui si può lanciare un incantesimo di livello lv (anche quelli del patto)
function castLevels(lv) {
  const s = W.s, out = [];
  for (let i = Math.max(1, lv); i <= 9; i++) { const m = R.slotMax(s, i - 1); if (m) out.push({ k: 's' + i, lv: i, left: m - Math.min(num(s.spell.slots[i - 1].u), m), label: 'slot ' + i + '°' }); }
  const pm = R.pactMax(s);
  if (pm.n && pm.lv >= lv) out.push({ k: 'p', lv: pm.lv, left: pm.n - num(s.spell.pact.u), label: 'patto ' + pm.lv + '°' });
  return out;
}
// pagina degli incantesimi: CD e attacco, concentrazione, slot, incantesimi per livello (a scomparsa)
function spellPage() {
  const s = W.s, f = W.spf;
  const head = '<section class="shPanel">' + panelHead('Incantatore') +
    (E() ? '<div class="shRowF">' + field('Caratteristica da incantatore', inp('spell.ab', { type: 'select', rerender: true, opts: [['', '—'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma']] })) + field('Altri bonus', inp('spell.x', { type: 'num' }), 'sm') +
      field('Slot', inp('spell.slotAuto', { type: 'select', rerender: true, opts: [['true', 'Calcolati dalle classi'], ['false', 'A mano']] })) + '</div>' +
      (s.spell.slotAuto === false ? '<div class="shRowF">' + Array.from({ length: 9 }, (_, i) => field(SLV[i + 1], inp('spell.slots.' + i + '.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm')).join('') +
        field('Patto', inp('spell.pact.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm') + field('Livello patto', inp('spell.pact.lv', { type: 'num', min: 0, max: 5, rerender: true }), 'sm') + '</div>' : '') : '') +
    '<div class="shRowF shSpStats"><div class="shStat"><span class="lbl">CD dei TS</span><span class="big">' + c('dc') + '</span></div>' +
      '<div class="shStat">' + (E() || !s.spell.ab ? '<span class="lbl">Attacco</span><span class="big">' + c('satk') + '</span>' : '<button class="shStatRoll" data-roll="satk"><span class="lbl">Attacco</span><span class="big">' + comp('satk') + '</span></button>') + '</div>' +
      concBox() + '</div>' +
    '<div class="shSlotsRow">' + (slotsHTML() || '<span class="small muted">Nessuno slot.</span>') + '</div></section>';
  const q = f.q.trim().toLowerCase();
  const tools = E() ? '' : '<div class="shRowF shSpTools"><input class="shSpQ" placeholder="Cerca un incantesimo…" value="' + esc(f.q) + '"><label class="shChk"><input type="checkbox" class="shSpPrep"' + (f.prep ? ' checked' : '') + '> Solo preparati</label></div>';
  const groups = [];
  for (let l = 0; l <= 9; l++) {
    const items = s.spell.list.map((sp, i) => [sp, i]).filter(([sp]) => num(sp.lv) === l && (E() || ((!q || String(sp.n).toLowerCase().includes(q)) && (!f.prep || l === 0 || sp.prep))));
    if (!items.length) continue;
    const sum = l === 0 ? 'Trucchetti' : 'Livello ' + l;
    const m = l ? R.slotMax(s, l - 1) : 0, left = m - Math.min(num((s.spell.slots[l - 1] || {}).u), m);
    const open = W.spOpen[l] !== false;
    groups.push('<details class="shLvGroup" data-lv="' + l + '"' + (open ? ' open' : '') + '><summary><b>' + sum + '</b><span class="small muted">' + items.length + (items.length === 1 ? ' incantesimo' : ' incantesimi') + (m ? ' · slot ' + left + '/' + m : '') + '</span></summary>' +
      '<div class="shSpGrid">' + items.map(([sp, i]) => E() ? spellForm(sp, i) : spellCard(sp, i)).join('') + '</div></details>');
  }
  return head + '<section class="shPanel">' + panelHead('Incantesimi', '<span class="small muted">C = concentrazione · R = rituale</span>') + tools +
    (groups.join('') || '<p class="small muted">' + (s.spell.list.length ? 'Nessun incantesimo con questi filtri.' : 'Nessun incantesimo. ' + (E() ? '' : 'Aggiungili da ✏️ Modifica.')) + '</p>') +
    (E() ? '<button class="btn small" data-add="spell.list">+ Incantesimo</button>' : '') + '</section>';
}
function concBox() {
  const s = W.s;
  return '<div class="shStat shConc' + (s.conc ? ' on' : '') + '"><span class="lbl">Concentrazione</span>' +
    (s.conc ? '<b>' + esc(s.conc) + '</b><span class="shRowF"><button class="btn small" data-roll="conc">TS Costituzione</button><button class="btn small ghost" id="shConcEnd">Termina</button></span>'
      : '<span class="small muted">nessun incantesimo attivo</span>') + '</div>';
}
// formula del tiro dell'incantesimo al livello dello slot (e trucchetti che crescono ai livelli 5, 11 e 17)
function spellFormula(sp, lv, crit) {
  let f = String(sp.f || '').replace(/\s+/g, '').toLowerCase();
  if (!f) return '';
  if (num(sp.lv) === 0 && sp.scale !== false) { const L = R.level(W.s), k = 1 + (L >= 5) + (L >= 11) + (L >= 17); f = f.replace(/^(\d*)d(\d+)/, (m, n, d) => (k * (Number(n) || 1)) + 'd' + d); }
  const up = String(sp.up || '').replace(/\s+/g, '').toLowerCase(), extra = Math.max(0, lv - num(sp.lv));
  if (up && extra) {
    const m = up.match(/^(\d*)d(\d+)$/);
    if (m) {
      const add = extra * (Number(m[1]) || 1), b = f.match(/^(\d*)d(\d+)(.*)$/);
      f = b && b[2] === m[2] ? ((Number(b[1]) || 1) + add) + 'd' + b[2] + b[3] : f + '+' + add + 'd' + m[2];   // 4d6 + 1d6 → 5d6
    } else if (/^\d+$/.test(up)) f += '+' + extra * Number(up);
  }
  if (sp.addMod && W.s.spell.ab) f = R.joinFormula(f, R.mod(W.s, W.s.spell.ab));
  if (crit) f = f.replace(/(\d*)d(\d+)/g, (m, n, d) => (2 * (Number(n) || 1)) + 'd' + d);
  return f;
}
function spellCard(sp, i) {
  const s = W.s, l = num(sp.lv), opts = l ? castLevels(l) : [];
  let sel = W.lvSel[i]; if (!opts.some(o => o.k === sel)) sel = (opts.find(o => o.left > 0) || opts[0] || {}).k;
  const cur = opts.find(o => o.k === sel), clv = cur ? cur.lv : l;
  const tags = (sp.conc ? '<span class="shTag">C</span>' : '') + (sp.rit ? '<span class="shTag">R</span>' : '') + (l && !sp.prep ? '<span class="shTag dim">non preparato</span>' : '');
  const meta = [sp.t, sp.r, sp.kind === 'save' ? 'TS ' + (R.ABIL_NAME[sp.sab] || '') : sp.kind === 'atk' ? 'attacco' : ''].filter(Boolean).join(' · ');
  const fml = spellFormula(sp, clv);
  return '<div class="shSp' + (s.conc && s.conc === sp.n ? ' conc' : '') + '"><div class="shWeapH"><h4>' + esc(sp.n || 'Incantesimo') + tags + '</h4><span>' + esc(meta) + '</span></div><div class="shWeapB">' +
    (l ? '<select class="shLvSel" data-i="' + i + '">' + opts.map(o => '<option value="' + o.k + '"' + (o.k === sel ? ' selected' : '') + '>' + o.label + ' (' + o.left + ')</option>').join('') + '</select>' : '') +
    '<button class="btn pri" data-cast="' + i + '"' + (l && !(cur && cur.left > 0) ? ' disabled' : '') + '>Lancia' + (sp.kind === 'atk' && s.spell.ab ? ' e colpisci <b>' + comp('satk') + '</b>' : sp.kind === 'save' && s.spell.ab ? ' · CD ' + comp('dc') : '') + '</button>' +
    (fml ? '<button class="btn" data-roll="spell:' + i + ':' + clv + '">' + (sp.heal ? 'Cura' : 'Danni') + ' <b>' + esc(fml) + '</b></button>' : '') +
    (fml && sp.kind === 'atk' ? '<button class="btn ghost" data-roll="scrit:' + i + ':' + clv + '">Critico</button>' : '') + '</div>' +
    (sp.d ? '<details class="shSpD"><summary>Descrizione</summary><p>' + esc(sp.d) + '</p></details>' : '') + '</div>';
}
function spellForm(sp, i) {
  const p = 'spell.list.' + i + '.';
  return '<div class="shWeap form"><div class="shRowF">' + field('Nome', inp(p + 'n', { max: 50 })) + field('Livello', inp(p + 'lv', { type: 'select', num: true, rerender: true, opts: SLV.map((l, j) => [j, l]) }), 'sm') +
    '<button class="btn shDel" data-del="spell.list.' + i + '" title="Togli">✕</button></div>' +
    '<div class="shRowF">' + field('Tempo', inp(p + 't', { type: 'select', opts: TIMES.map(z => [z, z]) }), 'sm') + field('Gittata', inp(p + 'r', { max: 30, w: '90px' }), 'sm') +
    field('Effetto', inp(p + 'kind', { type: 'select', rerender: true, opts: [['', 'Nessun tiro'], ['atk', 'Attacco con incantesimo'], ['save', 'Tiro salvezza']] }), 'sm') +
    (sp.kind === 'save' ? field('TS su', inp(p + 'sab', { type: 'select', opts: R.ABIL.map(a => [a[0], a[1]]) }), 'sm') : '') + '</div>' +
    '<div class="shRowF">' + field(sp.heal ? 'Cura (dadi)' : 'Danni (dadi)', inp(p + 'f', { max: 40, ph: '8d6', w: '80px' }), 'sm') + field('Per livello in più', inp(p + 'up', { max: 10, ph: '1d6', w: '70px' }), 'sm') +
    '<label class="shChk">' + inp(p + 'heal', { type: 'check', rerender: true }) + ' È una cura</label><label class="shChk">' + inp(p + 'addMod', { type: 'check' }) + ' + caratteristica</label>' +
    (num(sp.lv) === 0 ? '<label class="shChk">' + inp(p + 'scale', { type: 'check' }) + ' Cresce ai livelli 5, 11, 17</label>' : '') + '</div>' +
    '<div class="shRowF"><label class="shChk">' + inp(p + 'prep', { type: 'check' }) + ' Preparato</label><label class="shChk">' + inp(p + 'conc', { type: 'check' }) + ' Concentrazione</label><label class="shChk">' + inp(p + 'rit', { type: 'check' }) + ' Rituale</label></div>' +
    inp(p + 'd', { type: 'area', rows: 2, ph: 'Descrizione o promemoria' }) + '</div>';
}
// privilegi, tratti e talenti; competenze e lingue
function feats() {
  const s = W.s;
  const list = s.featList.map((f, i) => E()
    ? '<div class="shWeap form"><div class="shRowF">' + field('Nome', inp('featList.' + i + '.n', { max: 60 })) + field('Origine', inp('featList.' + i + '.src', { max: 30, ph: 'Barbaro 3, Nano, talento…', w: '150px' }), 'sm') +
      '<button class="btn shDel" data-del="featList.' + i + '" title="Togli">✕</button></div>' + inp('featList.' + i + '.d', { type: 'area', rows: 2, ph: 'Cosa fa' }) + '</div>'
    : '<details class="shFeat"><summary>' + esc(f.n || 'Privilegio') + '<span>' + esc(f.src || '') + '</span></summary><p>' + esc(f.d || '') + '</p></details>').join('');
  return panelHead('Privilegi, tratti e talenti') + (list || '<p class="small muted">Niente ancora. ' + (E() ? '' : 'Aggiungili da ✏️ Modifica.') + '</p>') +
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
    '<div class="shRowF"><button class="btn" id="shShort">Riposo breve</button><button class="btn" id="shLong">Riposo lungo</button></div>' +
    s.classes.map((cl, i) => '<div class="shHd">Dadi vita' + (s.classes.length > 1 ? ' (' + esc(cl.n || 'classe') + ')' : '') + ': <b>' + c('hd:' + i) + '</b>' +
      (E() ? '' : ' <button class="btn small" data-roll="hd:' + i + '"' + (num(cl.lv) - num(cl.used) > 0 ? '' : ' disabled') + '>Spendi un dado vita</button>') + '</div>').join('') +
    '<p class="small muted">Riposo breve: si spendono i dadi vita e tornano le cariche «riposo breve» e gli slot del patto. Riposo lungo: PF al massimo, tutti i dadi vita, slot e cariche, Indebolimento −1, tiri contro la morte azzerati.</p>' +
    '<div class="shCoins">' + co.map(([k, l]) => field(l, inp('inv.coins.' + k, { type: 'num', min: 0 }), 'sm')).join('') + '</div>' +
    '<div class="shSub">Equipaggiamento <span class="small ' + (att > 3 ? 'warn' : 'muted') + '">sintonia ' + att + '/3</span></div>' +
    (s.inv.items.length ? '' : '<p class="muted small">Nessun oggetto.</p>') +
    s.inv.items.map((it, i) => E()
      ? '<div class="shRowF">' + field('Oggetto', inp('inv.items.' + i + '.n', { max: 60 })) + field('Q.tà', inp('inv.items.' + i + '.q', { type: 'num', min: 0 }), 'sm') +
        '<label class="shChk">' + inp('inv.items.' + i + '.att', { type: 'check', rerender: true }) + ' Sintonia</label>' + field('Note', inp('inv.items.' + i + '.note', { max: 80 })) + '<button class="btn shDel" data-del="inv.items.' + i + '" title="Togli">✕</button></div>'
      : '<div class="shItem"><span>' + (it.att ? '✦ ' : '') + esc(it.n || 'Oggetto') + (num(it.q) > 1 ? ' ×' + num(it.q) : '') + '</span><span class="small muted">' + esc(it.note || '') + '</span></div>').join('') +
    (E() ? '<button class="btn small" data-add="inv.items">+ Oggetto</button>' : '') +
    '<div class="shSub">Note di campagna</div>' + inp('notes', { type: 'area', rows: 4, ph: 'PNG, indizi, luoghi…' });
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
  if (el.dataset.k === 'hp.auto' || el.dataset.k === 'spell.slotAuto') return el.value !== 'false';
  return el.value;
}
// cariche della classe e della specie: si aggiungono da sole (tranne quelle che il giocatore ha tolto)
function autoPresets() {
  const s = W.s;
  R.presetsFor(s).forEach(p => {
    if (!s.res.some(r => r.auto === p.k) && !s.resOff.includes(p.k)) s.res.push({ n: p.n, auto: p.k, u: 0 });
  });
}
function onEdit(el, full) {
  const k = el.dataset.k;
  let v = readInput(el);
  if (k.startsWith('ab.')) v = Math.max(1, Math.min(30, v || 10));
  if (/^classes\.\d+\.lv$/.test(k)) v = Math.max(1, Math.min(20, v || 1));
  setPath(k, v);
  // classe dell'SRD: dado vita, e alla prima classe tiri salvezza e caratteristica da incantatore suggeriti
  const m = k.match(/^classes\.(\d+)\.n$/);
  if (m) {
    const ci = R.classInfo(v);
    if (ci) {
      W.s.classes[m[1]].hd = ci.hd;
      if (m[1] === '0' && !Object.values(W.s.sv).some(Boolean)) ci.sv.forEach(a => { W.s.sv[a] = true; });
      if (ci.ab && !W.s.spell.ab) W.s.spell.ab = ci.ab;
    }
  }
  if (/^classes\.|^specie$/.test(k)) autoPresets();
  touch();
  if (full || el.dataset.r) render(); else updateComputed();
}
win.addEventListener('input', e => {
  const el = e.target;
  if (el.classList.contains('shHpIn')) return;
  if (el.dataset && el.dataset.k && !el.dataset.r && el.tagName !== 'SELECT' && el.type !== 'checkbox') onEdit(el);
});
win.addEventListener('change', e => {
  const el = e.target;
  if (el.classList.contains('shHpIn')) return setHp(num(el.value));
  if (el.dataset && el.dataset.k && (el.dataset.r || el.tagName === 'SELECT' || el.type === 'checkbox')) onEdit(el, el.dataset.r);
});

function setHp(v) {
  const t = tok(); if (!t) return;
  const mx = R.hpMax(W.s);
  hooks.changeTok(t.id, { hp: Math.max(0, Math.min(mx, v)) });
}
const newItem = { classes: () => ({ n: '', sub: '', lv: 1, hd: 8, used: 0 }), atk: () => ({ n: '', ab: 'for', prof: true, mag: 0, dmg: '1d8', dmg2: '', addMod: true, type: '', mast: '', note: '' }),
  'spell.list': () => ({ n: '', lv: 1, prep: true, conc: false, rit: false, t: '1 azione', r: '', kind: '', sab: 'des', f: '', up: '', heal: false, addMod: false, scale: true, d: '' }), res: () => ({ n: '', m: 1, u: 0, rest: 'long' }),
  'inv.items': () => ({ n: '', q: 1, att: false, note: '' }), featList: () => ({ n: '', src: '', d: '' }) };

win.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !W.s || !win.contains(b)) return;
  const s = W.s, t = tok();
  if (b.dataset.add) { get(b.dataset.add).push(newItem[b.dataset.add]()); touch(); return render(); }
  if (b.dataset.del) {
    const p = b.dataset.del.split('.'), i = Number(p.pop()), arr = get(p.join('.'));
    if (p.join('.') === 'res' && arr[i] && arr[i].auto && !s.resOff.includes(arr[i].auto)) s.resOff.push(arr[i].auto);   // tolta a mano: non torna da sola
    arr.splice(i, 1); touch(); return render();
  }
  if (b.id === 'shPresets') { R.presetsFor(s).forEach(p => { s.resOff = s.resOff.filter(k => k !== p.k); }); autoPresets(); touch(); return render(); }
  if (b.dataset.lvl) { const cl = s.classes[0]; cl.lv = Math.max(1, Math.min(20, num(cl.lv) + Number(b.dataset.lvl))); cl.used = Math.min(num(cl.used), cl.lv); autoPresets(); touch(); return render(); }
  if (b.dataset.sv) { s.sv[b.dataset.sv] = !s.sv[b.dataset.sv]; touch(); return render(); }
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
  if (b.id === 'shInsp') { s.insp = !s.insp; touch(); return render(); }
  if (b.dataset.col) { const [i, h] = b.dataset.col.split('.'); s.res[i].col = h; touch(); return render(); }
  if (b.id === 'shConcEnd') { toast(s.conc + ': concentrazione terminata'); s.conc = ''; touch(); return render(); }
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
  let adv = W.adv, f, label;
  const lab = l => { const gm = isGm() && t && t.owner !== S.user.uid; return ((gm ? (s.nome || t.name || '').split(' ')[0] + ': ' : '') + l).slice(0, 40); };
  switch (k) {
    case 'ab': f = R.d20(R.mod(s, a), adv, x); label = 'Prova di ' + R.ABIL_NAME[a]; break;
    case 'sv': f = R.d20(R.saveBonus(s, a), adv, x); label = 'TS ' + R.ABIL_NAME[a]; break;
    case 'sk': f = R.d20(R.skillBonus(s, a), adv, x); label = (R.SKILLS.find(z => z[0] === a) || [])[1]; break;
    case 'ini': if (R.initAdv(s)) adv = Math.min(1, adv + 1); f = R.d20(R.initBonus(s), adv, x); label = 'Iniziativa'; break;
    case 'atk': f = R.d20(R.atkBonus(s, s.atk[a]), adv, x); label = (s.atk[a].n || 'Attacco') + ': colpire'; break;
    case 'dmg': f = R.dmgFormula(s, s.atk[a]); label = (s.atk[a].n || 'Attacco') + ': danni'; break;
    case 'crit': f = R.dmgFormula(s, s.atk[a], true); label = (s.atk[a].n || 'Attacco') + ': critico'; break;
    case 'satk': f = R.d20(R.spellAtk(s), adv, x); label = 'Attacco con incantesimo'; break;
    case 'spell': case 'scrit': { const sp = s.spell.list[a], lv = Number(key.split(':')[2]) || num(sp.lv);
      f = spellFormula(sp, lv, k === 'scrit'); label = (sp.n || 'Incantesimo') + (k === 'scrit' ? ': critico' : sp.heal ? ': cura' : ': danni') + (lv > num(sp.lv) ? ' (' + lv + '°)' : ''); break; }
    case 'conc': if (s.concAdv) adv = Math.min(1, adv + 1); f = R.d20(R.saveBonus(s, 'cos'), adv, x); label = 'TS concentrazione'; break;
    case 'hd': return spendHd(Number(a), btn);
    default: return;
  }
  if (W.adv) { W.adv = 0; render(); }             // vantaggio e svantaggio valgono per un solo tiro
  await roll(f, lab(label), false);
}
// lancio: usa lo slot scelto (o del patto), segna la concentrazione, tira l'attacco o ricorda la CD
async function castSpell(i) {
  const s = W.s, sp = s.spell.list[i]; if (!sp) return;
  const l = num(sp.lv); let lv = l;
  if (l) {
    const opts = castLevels(l); let sel = W.lvSel[i]; if (!opts.some(o => o.k === sel)) sel = (opts.find(o => o.left > 0) || {}).k;
    const o = opts.find(x => x.k === sel);
    if (!o || o.left <= 0) return toast('Nessuno slot libero a quel livello', true);
    if (o.k === 'p') s.spell.pact.u = num(s.spell.pact.u) + 1; else s.spell.slots[o.lv - 1].u = num(s.spell.slots[o.lv - 1].u) + 1;
    lv = o.lv;
  }
  if (sp.conc) { if (s.conc && s.conc !== sp.n) toast(s.conc + ' termina: ora sei concentrato su ' + sp.n); s.conc = sp.n; }
  touch(); render();
  if (sp.kind === 'atk' && s.spell.ab) {
    const t = tok(), gm = isGm() && t && t.owner !== S.user.uid;
    const adv = W.adv; if (W.adv) { W.adv = 0; render(); }
    await roll(R.d20(R.spellAtk(s), adv, exh()), ((gm ? (s.nome || '').split(' ')[0] + ': ' : '') + (sp.n || 'Incantesimo') + ': attacco').slice(0, 40), false);
  } else if (sp.kind === 'save' && s.spell.ab) toast((sp.n || 'Incantesimo') + (lv > l ? ' (' + lv + '°)' : '') + ': TS su ' + (R.ABIL_NAME[sp.sab] || '?') + ', CD ' + R.spellDC(s));
  else toast((sp.n || 'Incantesimo') + ' lanciato' + (l ? ' (slot di ' + lv + '°)' : ''));
}
async function spendHd(i, btn) {
  const s = W.s, cl = s.classes[i], t = tok();
  if (!cl || num(cl.lv) - num(cl.used) <= 0) return;
  btn.disabled = true;
  const cm = R.mod(s, 'cos');
  const r = await roll('1d' + (num(cl.hd) || 8) + (cm ? (cm > 0 ? '+' : '') + cm : ''), 'Dado vita', false);
  if (!r || r.total === undefined) { btn.disabled = false; return; }
  cl.used = num(cl.used) + 1; touch(); render();
  const mx = R.hpMax(s);
  hooks.changeTok(t.id, { hp: Math.min(mx, num(t.hp) + Math.max(0, r.total)) });
}
function rest(long) {
  const s = W.s, t = tok();
  s.res.forEach(r => {
    const how = R.resRest(s, r);
    if (long ? how !== '' : how === 'short') r.u = 0;
    else if (!long && how === 'short1') r.u = Math.max(0, num(r.u) - 1);
  });
  s.spell.pact.u = 0;
  if (long) {
    s.spell.slots.forEach(sl => { sl.u = 0; });
    s.classes.forEach(cl => { cl.used = 0; });
    s.conc = '';
    const f = { hp: R.hpMax(s), ds: { s: 0, f: 0 } };
    const cd = Object.assign({}, t.conds || {});
    if (cd.indebolimento) { if (cd.indebolimento > 1) cd.indebolimento--; else delete cd.indebolimento; f.conds = cd; }
    hooks.changeTok(t.id, f);
  }
  touch(); render();
  toast(long ? 'Riposo lungo fatto' : 'Riposo breve: cariche e slot del patto recuperati');
}

/* ---------- aggiornamenti dalla pedina ---------- */
on('pedine', () => {
  if (win.hidden || !W.s) return;
  if (!tok()) return close();
  if (win.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { updateComputed(); return; }
  render();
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
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !win.hidden && !win.contains(document.activeElement)) close(); });
