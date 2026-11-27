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
const W = { id: null, s: null, unsub: null, mode: 'play', adv: 0, saveT: 0, dirty: false, remote: null };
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
  W.id = id; W.s = null; W.adv = 0;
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
  const gmOther = isGm() && t.owner !== S.user.uid;
  win.innerHTML =
    '<div class="shHead"><b class="shTitle"></b>' + (gmOther ? '<span class="small muted">(Master)</span>' : '') + '<span class="shGrow"></span>' +
    (E() ? '' : '<span class="shAdv" title="Vale per il prossimo tiro">' + [[0, 'Normale'], [1, 'Vantaggio'], [-1, 'Svantaggio']].map(([v, l]) => '<button data-adv="' + v + '" class="' + (W.adv === v ? 'on' : '') + '">' + l + '</button>').join('') + '</span>') +
    '<span class="shMode"><button data-mode="edit" class="' + (E() ? 'on' : '') + '">✏️ Modifica</button><button data-mode="play" class="' + (E() ? '' : 'on') + '">🎲 Gioca</button></span>' +
    '<button class="cbIcon" id="shX" title="Chiudi">✕</button></div>' +
    '<div class="shBody' + (E() ? ' editing' : '') + '">' +
      hero(t) + (E() ? setup() : '') + vitals(t) + band() +
      '<div class="shCols"><section class="shPanel">' + abilities() + '</section><div class="shStack">' + attacks() + spells() + '</div></div>' +
      '<div class="shCols"><section class="shPanel">' + feats() + '</section><section class="shPanel">' + restInv() + '</section></div>' +
    '</div>' +
    '<datalist id="shClassList">' + Object.keys(R.CLASSES).map(k => '<option value="' + k + '">').join('') + '</datalist>' +
    '<datalist id="shMastList">' + Object.keys(R.MASTERIES).map(k => '<option value="' + k + '">').join('') + '</datalist>';
  updateComputed();
  win.querySelector('.shBody').scrollTop = sc;
  dragHead(win.querySelector('.shHead'));
  win.querySelector('#shX').onclick = close;
  win.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { W.mode = b.dataset.mode; render(); });
  win.querySelectorAll('[data-adv]').forEach(b => b.onclick = () => { W.adv = Number(b.dataset.adv); render(); });
}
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
        ? '<div class="shRowF shResEd"><b>' + esc(r.n) + '</b><span class="small muted">massimo ' + R.resMax(s, r) + ' · ' + R.REST_LABEL[R.resRest(s, r)] + ' (dal regolamento)</span><span class="shGrow"></span><button class="btn shDel" data-del="res.' + i + '" title="Togli">✕</button></div>'
        : '<div class="shRowF shResEd">' + field('Nome', inp('res.' + i + '.n', { max: 40 })) + field('Massimo', inp('res.' + i + '.m', { type: 'num', min: 0, max: 99, rerender: true }), 'sm') +
          field('Si ricarica', inp('res.' + i + '.rest', { type: 'select', opts: [['short1', '1 al breve, tutte al lungo'], ['short', 'Riposo breve'], ['long', 'Riposo lungo'], ['', 'A mano']] }), 'sm') +
          '<button class="btn shDel" data-del="res.' + i + '" title="Togli">✕</button></div>').join('') +
      '<div class="shRowF"><button class="btn small" data-add="res">+ Carica</button>' +
      (avail.length ? '<button class="btn small" id="shPresets">+ ' + esc(avail.map(p => p.n).join(', ')) + '</button>' : '') + '</div></section>';
  }
  const items = s.res.map((r, i) => {
    const m = R.resMax(s, r), left = R.resLeft(s, r), rest = R.resRest(s, r);
    const pips = m <= 12 ? Array.from({ length: m }, (_, j) => '<button class="shCharge' + (j < left ? '' : ' used') + '" data-charge="' + i + '.' + j + '" aria-label="Carica ' + (j + 1) + '"></button>').join('')
      : '<button class="btn" data-use="' + i + '.1">−</button><button class="btn" data-use="' + i + '.-1">+</button>';
    return '<div class="shCharges" title="' + esc(R.REST_LABEL[rest]) + '"><span class="lbl">' + esc(r.n || 'Carica') + '</span>' + pips + '<span class="shChN">' + left + '/' + m + '</span></div>';
  }).join('');
  return '<section class="shBand">' + (items || '<span class="small muted">Nessuna carica: aggiungile da ✏️ Modifica.</span>') +
    '<button class="shToggle' + (s.insp ? ' on' : '') + '" id="shInsp">Ispirazione eroica</button></section>';
}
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
// incantesimi: compare se il personaggio è un incantatore (o in Modifica)
function spells() {
  const s = W.s, pm = R.pactMax(s), anySlot = Array.from({ length: 9 }, (_, i) => R.slotMax(s, i)).some(Boolean);
  if (!E() && !s.spell.ab && !s.spell.list.length && !anySlot && !pm.n) return '';
  const slots = '<div class="shSlots">' + Array.from({ length: 9 }, (_, i) => {
    const m = R.slotMax(s, i), u = Math.min(num(s.spell.slots[i].u), m);
    if (E() && s.spell.slotAuto === false) return '<div class="shSlot"><span class="lbl">' + SLV[i + 1] + '</span>' + inp('spell.slots.' + i + '.m', { type: 'num', min: 0, max: 4, rerender: true }) + '</div>';
    if (!m) return '';
    return '<div class="shSlot"><span class="lbl">' + SLV[i + 1] + '</span><div>' + Array.from({ length: m }, (_, j) => '<button class="shPip' + (j < m - u ? '' : ' used') + '" data-slot="' + i + '.' + j + '"></button>').join('') + '</div></div>';
  }).join('') +
    (pm.n ? '<div class="shSlot pact"><span class="lbl">Patto ' + pm.lv + '°</span><div>' + Array.from({ length: pm.n }, (_, j) => '<button class="shPip' + (j < pm.n - num(s.spell.pact.u) ? '' : ' used') + '" data-pact="' + j + '"></button>').join('') + '</div></div>' : '') + '</div>';
  const list = s.spell.list.map((sp, i) => E()
    ? '<div class="shWeap form"><div class="shRowF">' + field('Nome', inp('spell.list.' + i + '.n', { max: 50 })) + field('Livello', inp('spell.list.' + i + '.lv', { type: 'select', num: true, opts: SLV.map((l, j) => [j, l]) }), 'sm') +
      field('Tiro (facoltativo)', inp('spell.list.' + i + '.f', { max: 40, ph: '8d6', w: '90px' }), 'sm') + '<button class="btn shDel" data-del="spell.list.' + i + '" title="Togli">✕</button></div>' +
      '<div class="shRowF"><label class="shChk">' + inp('spell.list.' + i + '.prep', { type: 'check' }) + ' Preparato</label><label class="shChk">' + inp('spell.list.' + i + '.conc', { type: 'check' }) + ' Concentrazione</label>' +
      '<label class="shChk">' + inp('spell.list.' + i + '.rit', { type: 'check' }) + ' Rituale</label>' + field('Tempo', inp('spell.list.' + i + '.t', { max: 30, w: '110px' }), 'sm') + field('Gittata', inp('spell.list.' + i + '.r', { max: 30, w: '90px' }), 'sm') + '</div>' +
      inp('spell.list.' + i + '.d', { type: 'area', rows: 2, ph: 'Descrizione o promemoria' }) + '</div>'
    : '<details class="shFeat"><summary>' + esc(sp.n || 'Incantesimo') + '<span>' + SLV[num(sp.lv)] + [sp.conc && 'C', sp.rit && 'R'].filter(Boolean).map(z => ' · ' + z).join('') + (sp.f ? ' <button class="btn small" data-roll="spell:' + i + '">' + esc(sp.f) + '</button>' : '') + '</span></summary>' +
      '<p>' + esc([sp.t, sp.r, sp.prep ? 'preparato' : ''].filter(Boolean).join(' · ')) + (sp.d ? '<br>' + esc(sp.d) : '') + '</p></details>').join('');
  return '<section class="shPanel">' + panelHead('Incantesimi') +
    (E() ? '<div class="shRowF">' + field('Caratteristica da incantatore', inp('spell.ab', { type: 'select', rerender: true, opts: [['', '—'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma']] })) + field('Altri bonus', inp('spell.x', { type: 'num' }), 'sm') +
      field('Slot', inp('spell.slotAuto', { type: 'select', rerender: true, opts: [['true', 'Calcolati dalle classi'], ['false', 'A mano']] })) + '</div>' +
      (s.spell.slotAuto === false ? '<div class="shRowF">' + field('Slot del patto', inp('spell.pact.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm') + field('Livello', inp('spell.pact.lv', { type: 'num', min: 0, max: 5, rerender: true }), 'sm') + '</div>' : '') : '') +
    (s.spell.ab ? '<div class="shRowF"><span>CD dei TS <b>' + c('dc') + '</b></span>' + (E() ? '<span>Attacco <b>' + c('satk') + '</b></span>' : '<button class="btn" data-roll="satk">Attacco con incantesimo <b>' + comp('satk') + '</b></button>') + '</div>' : '') +
    slots + (list || '<p class="small muted">Nessun incantesimo.</p>') + (E() ? '<button class="btn small" data-add="spell.list">+ Incantesimo</button>' : '') + '</section>';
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
  'spell.list': () => ({ n: '', lv: 1, prep: true, conc: false, rit: false, t: '1 azione', r: '', f: '', d: '' }), res: () => ({ n: '', m: 1, u: 0, rest: 'long' }),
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
    case 'spell': f = String(s.spell.list[a].f || '').replace(/\s+/g, ''); label = s.spell.list[a].n || 'Incantesimo'; break;
    case 'hd': return spendHd(Number(a), btn);
    default: return;
  }
  if (W.adv) { W.adv = 0; render(); }             // vantaggio e svantaggio valgono per un solo tiro
  await roll(f, lab(label), false);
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
