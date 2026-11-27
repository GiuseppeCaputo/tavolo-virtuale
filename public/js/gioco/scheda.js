// Scheda del personaggio (regole 2024): finestra spostabile e ridimensionabile con 4 pagine.
// ✏️ Modifica = si compila; 🎲 Gioca = i valori sono fissi e si clicca per tirare.
// La compila il giocatore (proprietario della pedina); il Master può aprirla e correggerla.
// Dati: tables/{tid}/sheets/{pedina} (li leggono il Master e il proprietario). I PF attuali, i tiri contro
// la morte e l'Indebolimento sono quelli della pedina; i PF massimi calcolati si copiano sulla pedina.
import { db, doc, setDoc, onSnapshot } from '../firebase.js';
import { $, S, tid, isGm, hooks, on, toast, errMsg, esc, confirmInline } from './stato.js';
import { roll } from './dadi.js';
import * as R from './regole.js';
import { cleanDs } from './tirimorte.js';

const win = $('shWin');
const W = { id: null, s: null, unsub: null, mode: 'play', page: 'main', adv: 0, saveT: 0, dirty: false, remote: null, crit: {} };
const ref = id => doc(db, 'tables', tid, 'sheets', id);
const tok = () => S.tokens.find(t => t.id === W.id);
const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const SIZES = ['Minuscola', 'Piccola', 'Media', 'Grande', 'Enorme', 'Mastodontica'];
const PAGES = [['main', 'Principale'], ['atk', 'Attacchi e incantesimi'], ['res', 'Risorse'], ['inv', 'Inventario e note']];
const SLV = ['Trucchetto', '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°'];

function blank(t) {
  return {
    v: 1, owner: t.owner || '', nome: t.name || '', specie: '', bg: '', all: '', size: 'Media', speed: '9 m',
    classes: [{ n: '', sub: '', lv: 1, hd: 8, used: 0 }],
    ab: { for: 10, des: 10, cos: 10, int: 10, sag: 10, car: 10 }, sv: {}, svx: {}, sk: {}, skx: {}, jack: false,
    ini: { alert: false, adv: false, x: 0 }, ac: { mode: 'manual', manual: 10, base: 11, maxDex: 2, shield: false, x: 0 },
    hp: { auto: true, extra: 0, manual: 10 }, insp: false, passX: 0, prof: { armi: '', arm: '', str: '', lin: '' },
    atk: [], spell: { ab: '', x: 0, slotAuto: true, slots: Array.from({ length: 9 }, () => ({ m: 0, u: 0 })), pact: { m: 0, lv: 0, u: 0 }, list: [] },
    res: [], inv: { items: [], coins: { mr: 0, ma: 0, me: 0, mo: 0, mp: 0 } }, feats: '', features: '', notes: '',
  };
}
// completa una scheda salvata con i campi che mancano (schede vecchie o parziali)
function fill(s, t) {
  const b = blank(t || {});
  for (const k in b) if (s[k] === undefined || s[k] === null) s[k] = b[k];
  ['ab', 'ini', 'ac', 'hp', 'prof', 'spell', 'inv'].forEach(k => { for (const j in b[k]) if (s[k][j] === undefined) s[k][j] = b[k][j]; });
  if (!Array.isArray(s.spell.slots) || s.spell.slots.length !== 9) s.spell.slots = b.spell.slots;
  for (const j in b.inv.coins) if (s.inv.coins[j] === undefined) s.inv.coins[j] = 0;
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
  W.id = id; W.s = null; W.page = 'main'; W.adv = 0; W.crit = {};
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
    (E() ? '' : '<span class="shAdv">' + [[1, 'Vantaggio'], [0, 'Normale'], [-1, 'Svantaggio']].map(([v, l]) => '<button data-adv="' + v + '" class="' + (W.adv === v ? 'on' : '') + '">' + l + '</button>').join('') + '</span>') +
    '<span class="shMode"><button data-mode="edit" class="' + (E() ? 'on' : '') + '">✏️ Modifica</button><button data-mode="play" class="' + (E() ? '' : 'on') + '">🎲 Gioca</button></span>' +
    '<button class="cbIcon" id="shX" title="Chiudi">✕</button></div>' +
    '<div class="shTabs">' + PAGES.map(([k, l]) => '<button data-page="' + k + '" class="' + (W.page === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
    '<div class="shBody">' + ({ main: pageMain, atk: pageAtk, res: pageRes, inv: pageInv }[W.page])() + '</div>' +
    '<datalist id="shClassList">' + Object.keys(R.CLASSES).map(k => '<option value="' + k + '">').join('') + '</datalist>';
  updateComputed();
  win.querySelector('.shBody').scrollTop = sc;
  dragHead(win.querySelector('.shHead'));
  win.querySelector('#shX').onclick = close;
  win.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { W.mode = b.dataset.mode; render(); });
  win.querySelectorAll('[data-page]').forEach(b => b.onclick = () => { W.page = b.dataset.page; render(); win.querySelector('.shBody').scrollTop = 0; });
  win.querySelectorAll('[data-adv]').forEach(b => b.onclick = () => { W.adv = Number(b.dataset.adv); render(); });
}

function pageMain() {
  const s = W.s, t = tok(), x = exh();
  const head = E()
    ? '<div class="shGrid g4">' + field('Nome del personaggio', inp('nome', { max: 60 })) + field('Specie', inp('specie', { max: 40 })) + field('Background', inp('bg', { max: 40 })) + field('Allineamento', inp('all', { max: 30 })) + '</div>' +
      '<div class="shSub">Classi <span class="muted small">(una riga per classe se multiclasse; il dado vita si imposta da solo per le classi dell\'SRD)</span></div>' +
      s.classes.map((cl, i) => '<div class="shRowF">' + field('Classe', inp('classes.' + i + '.n', { list: 'shClassList', max: 30, rerender: true })) + field('Sottoclasse', inp('classes.' + i + '.sub', { max: 40, rerender: true })) +
        field('Livello', inp('classes.' + i + '.lv', { type: 'num', min: 1, max: 20, rerender: true }), 'sm') +
        field('Dado vita', inp('classes.' + i + '.hd', { type: 'select', num: true, rerender: true, opts: [[6, 'd6'], [8, 'd8'], [10, 'd10'], [12, 'd12']] }), 'sm') +
        (s.classes.length > 1 ? '<button class="btn shDel" data-del="classes.' + i + '" title="Togli">✕</button>' : '') + '</div>').join('') +
      '<button class="btn small" data-add="classes">+ Classe</button>'
    : '<div class="shTop"><div><div class="shName">' + txt('nome', 'Senza nome') + '</div><div class="muted small">' +
      esc([s.classes.map(cl => (cl.n || '?') + (cl.sub ? ' (' + cl.sub + ')' : '') + ' ' + num(cl.lv)).join(' / '), s.specie, s.bg].filter(Boolean).join(' · ')) + '</div></div>' +
      '<label class="shInsp"><input type="checkbox" class="shIn" data-k="insp" data-t="b"' + (s.insp ? ' checked' : '') + '> Ispirazione eroica</label></div>';
  const abil = '<div class="shAbil">' + R.ABIL.map(([k, n]) => '<div class="shAb">' +
    (E() ? '<span class="lbl">' + n + '</span><div class="shMod">' + c('mod:' + k) + '</div>' + inp('ab.' + k, { type: 'num', min: 1, max: 30, cls: 'abIn' })
      : '<button class="shAbBtn" data-roll="ab:' + k + '"><span class="lbl">' + n + '</span><div class="shMod">' + c('mod:' + k) + '</div><span class="small muted">' + R.score(s, k) + '</span></button>') + '</div>').join('') + '</div>';
  const top = '<div class="shStats">' +
    stat('Classe Armatura', c('ac')) + stat('Iniziativa', E() ? c('ini') : '<button class="shRoll big" data-roll="ini">' + comp('ini') + (R.initAdv(s) ? ' <span class="small" title="Con vantaggio">vant.</span>' : '') + '</button>') +
    stat('Velocità', E() ? inp('speed', { max: 20, w: '70px' }) : esc(s.speed) + (x ? '<div class="small warn">−' + (x * R.EXH_SPEED).toLocaleString('it-IT') + ' m (Indebolimento)</div>' : '')) +
    stat('Bonus di competenza', c('pb')) + stat('Percezione passiva', c('pp')) + stat('Livello', c('lvl')) + '</div>' +
    (x ? '<div class="shWarn">😩 Indebolimento ' + x + ': −' + (2 * x) + ' a tutti i tiri di d20 della scheda (già sottratto).</div>' : '');
  const hp = '<div class="shBox"><div class="shSub">Punti ferita</div>' +
    '<div class="shHp"><span>Attuali</span><button class="btn" data-hp="-1">−</button><input type="number" class="shHpIn" value="' + num(t.hp) + '"><button class="btn" data-hp="1">+</button><span>/ <b>' + c('hpmax') + '</b></span></div>' +
    (E() ? '<div class="shRowF">' + field('Calcolo', inp('hp.auto', { type: 'select', rerender: true, opts: [['true', 'Media fissa (automatico)'], ['false', 'A mano']] })) +
      (s.hp.auto === false ? field('PF massimi', inp('hp.manual', { type: 'num', min: 1 }), 'sm') : field('PF extra per livello', inp('hp.extra', { type: 'num' }), 'sm')) + '</div>' +
      (s.hp.auto !== false ? '<p class="small muted">1° livello: massimo del dado; poi metà + 1. Più Costituzione a ogni livello. PF extra: Robustezza nanica +1, talento Robusto +2.</p>' : '') : '') +
    '<div class="shSub">Dadi vita</div>' + s.classes.map((cl, i) => '<div class="shHd">' + esc(cl.n || 'Classe') + ': ' + c('hd:' + i) +
      (E() ? '' : ' <button class="btn small" data-roll="hd:' + i + '"' + (num(cl.lv) - num(cl.used) > 0 ? '' : ' disabled') + '>Spendi (riposo breve)</button>') + '</div>').join('') +
    '<div class="shSub">Tiri contro la morte</div>' + dsPips(t) + '</div>';
  const ac = E() ? '<div class="shBox"><div class="shSub">Classe Armatura</div><div class="shRowF">' + field('Calcolo', inp('ac.mode', { type: 'select', rerender: true, opts: R.AC_MODES })) +
    (s.ac.mode === 'manual' ? field('CA', inp('ac.manual', { type: 'num' }), 'sm')
      : (['light', 'medium', 'heavy'].includes(s.ac.mode) ? field('Base armatura', inp('ac.base', { type: 'num' }), 'sm') : '') +
        (s.ac.mode === 'medium' ? field('Des massima', inp('ac.maxDex', { type: 'num' }), 'sm') : '') +
        field('Bonus magici', inp('ac.x', { type: 'num' }), 'sm') + (s.ac.mode !== 'monk' ? '<label class="shChk">' + inp('ac.shield', { type: 'check' }) + ' Scudo (+2)</label>' : '')) + '</div>' +
    '<p class="small muted">Armature dell\'SRD: imbottita 11, cuoio 11, cuoio borchiato 12 (leggere); pelle 12, giaco di maglia 13, scaglie 14, corazza di piastre 14, mezza armatura 15 (medie); anelli 14, cotta di maglia 16, stecche 17, armatura completa 18 (pesanti).</p></div>' : '';
  const saves = '<div class="shBox"><div class="shSub">Tiri salvezza</div>' + R.ABIL.map(([k, n]) => '<div class="shLine">' +
    (E() ? inp('sv.' + k, { type: 'check', title: 'Competenza' }) + ' ' + n + '<span class="shGrow"></span>' + inp('svx.' + k, { type: 'num', cls: 'xIn', ph: '±' }) + ' ' + c('sv:' + k)
      : '<button class="shRoll line" data-roll="sv:' + k + '">' + (s.sv[k] ? '●' : '○') + ' ' + n + '<span class="shGrow"></span><b>' + comp('sv:' + k) + '</b></button>') + '</div>').join('') + '</div>';
  const skills = '<div class="shBox"><div class="shSub">Abilità ' + (E() ? '<span class="small muted">(○ niente · ● competenza · ◉ maestria; il campo ± è per altri bonus)</span>' : '') + '</div><div class="shSkills">' +
    R.SKILLS.map(([k, n, a]) => { const p = num(s.sk[k]); return '<div class="shLine">' +
      (E() ? '<button class="shProf" data-prof="' + k + '" title="Clicca per cambiare">' + ['○', '●', '◉'][p] + '</button> ' + n + ' <span class="muted small">' + R.ABIL_SHORT[a] + '</span><span class="shGrow"></span>' + inp('skx.' + k, { type: 'num', cls: 'xIn', ph: '±' }) + ' ' + c('sk:' + k)
        : '<button class="shRoll line" data-roll="sk:' + k + '">' + ['○', '●', '◉'][p] + ' ' + n + ' <span class="muted small">' + R.ABIL_SHORT[a] + '</span><span class="shGrow"></span><b>' + comp('sk:' + k) + '</b></button>') + '</div>'; }).join('') + '</div>' +
    (E() ? '<label class="shChk wrap">' + inp('jack', { type: 'check' }) + ' Factotum (bardo): metà competenza alle prove di abilità senza competenza</label>' +
      '<div class="shRowF">' + field('Iniziativa: altri bonus', inp('ini.x', { type: 'num' }), 'sm') + '<label class="shChk">' + inp('ini.alert', { type: 'check' }) + ' Talento Allerta (+ competenza)</label>' +
      '<label class="shChk">' + inp('ini.adv', { type: 'check' }) + ' Vantaggio all\'iniziativa</label>' + field('Percezione passiva: altri bonus', inp('passX', { type: 'num' }), 'sm') + '</div>' +
      '<div class="shRowF">' + field('Taglia', inp('size', { type: 'select', opts: SIZES.map(z => [z, z]) }), 'sm') + '</div>' : '') + '</div>';
  return head + abil + top + '<div class="shCols"><div>' + hp + ac + saves + '</div><div>' + skills + '</div></div>';
}
const stat = (l, v) => '<div class="shStat"><span class="lbl">' + l + '</span><div class="shStatV">' + v + '</div></div>';
function dsPips(t) {
  const d = cleanDs(t.ds) || { s: 0, f: 0 };
  const row = (k, l) => '<span class="dsLbl">' + l + '</span>' + [1, 2, 3].map(i => '<button class="dsDot ' + k + (i <= d[k] ? ' on' : '') + '" data-ds="' + k + i + '"></button>').join('');
  return '<div class="dsRow">' + row('s', 'Successi') + '</div><div class="dsRow">' + row('f', 'Fallimenti') + '</div>';
}

function pageAtk() {
  const s = W.s;
  const atk = '<div class="shBox"><div class="shSub">Attacchi</div>' + (s.atk.length ? '' : '<p class="muted small">Nessun attacco. ' + (E() ? '' : 'Passa a ✏️ Modifica per aggiungerne.') + '</p>') +
    s.atk.map((w, i) => E()
      ? '<div class="shCard"><div class="shRowF">' + field('Nome', inp('atk.' + i + '.n', { max: 40 })) +
        field('Caratteristica', inp('atk.' + i + '.ab', { type: 'select', opts: [['for', 'Forza'], ['des', 'Destrezza'], ['acc', 'Accurata (For o Des)'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma'], ['', 'Nessuna']] })) +
        field('Danni (dadi)', inp('atk.' + i + '.dmg', { max: 30, ph: '1d8', w: '80px' }), 'sm') + field('Bonus magico', inp('atk.' + i + '.mag', { type: 'num' }), 'sm') +
        '<button class="btn shDel" data-del="atk.' + i + '" title="Togli">✕</button></div><div class="shRowF">' +
        field('Tipo di danno', inp('atk.' + i + '.type', { max: 20, ph: 'tagliente' }), 'sm') + field('Maestria / proprietà', inp('atk.' + i + '.mast', { max: 60, ph: 'Fendere, a due mani…' })) +
        '<label class="shChk">' + inp('atk.' + i + '.prof', { type: 'check' }) + ' Competenza</label><label class="shChk">' + inp('atk.' + i + '.addMod', { type: 'check' }) + ' Modificatore ai danni</label></div>' +
        '<div class="small muted">Colpire ' + c('atk:' + i) + ' · danni ' + c('dmg:' + i) + '</div></div>'
      : '<div class="shAtk"><b>' + esc(w.n || 'Attacco') + '</b><span class="muted small">' + esc([w.type, w.mast].filter(Boolean).join(' · ')) + '</span><span class="shGrow"></span>' +
        rbtn('atk:' + i, 'Colpire', comp('atk:' + i)) + rbtn('dmg:' + i, 'Danni', comp('dmg:' + i)) + rbtn('crit:' + i, 'Critico', R.dmgFormula(s, w, true)) + '</div>').join('') +
    (E() ? '<button class="btn small" data-add="atk">+ Attacco</button>' : '') + '</div>';
  const pm = R.pactMax(s);
  const slots = '<div class="shSub">Slot incantesimo ' + (E() ? '' : '<span class="small muted">(clicca per segnare quelli usati)</span>') + '</div>' +
    (E() ? '<div class="shRowF">' + field('Slot', inp('spell.slotAuto', { type: 'select', rerender: true, opts: [['true', 'Calcolati dalle classi'], ['false', 'A mano']] })) + '</div>' : '') +
    '<div class="shSlots">' + Array.from({ length: 9 }, (_, i) => {
      const m = R.slotMax(s, i), u = Math.min(num(s.spell.slots[i].u), m);
      if (E() && s.spell.slotAuto === false) return '<div class="shSlot"><span class="lbl">' + SLV[i + 1] + '</span>' + inp('spell.slots.' + i + '.m', { type: 'num', min: 0, max: 4, rerender: true }) + '</div>';
      if (!m) return '';
      return '<div class="shSlot"><span class="lbl">' + SLV[i + 1] + '</span><div>' + Array.from({ length: m }, (_, j) => '<button class="shPip' + (j < u ? ' used' : '') + '" data-slot="' + i + '.' + j + '"></button>').join('') + '</div></div>';
    }).join('') + '</div>' +
    (E() && s.spell.slotAuto === false ? '<div class="shRowF">' + field('Slot del patto', inp('spell.pact.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm') + field('Livello', inp('spell.pact.lv', { type: 'num', min: 0, max: 5, rerender: true }), 'sm') + '</div>' : '') +
    (pm.n ? '<div class="shSlot pact"><span class="lbl">Patto (' + pm.lv + '°)</span><div>' + Array.from({ length: pm.n }, (_, j) => '<button class="shPip' + (j < num(s.spell.pact.u) ? ' used' : '') + '" data-pact="' + j + '"></button>').join('') + '</div><span class="small muted">tornano con il riposo breve</span></div>' : '');
  const list = s.spell.list;
  const spells = '<div class="shSub">Incantesimi</div>' + (list.length ? '' : '<p class="muted small">Nessun incantesimo.</p>') +
    list.map((sp, i) => E()
      ? '<div class="shCard"><div class="shRowF">' + field('Nome', inp('spell.list.' + i + '.n', { max: 50 })) + field('Livello', inp('spell.list.' + i + '.lv', { type: 'select', num: true, opts: SLV.map((l, j) => [j, l]) }), 'sm') +
        field('Tiro (facoltativo)', inp('spell.list.' + i + '.f', { max: 40, ph: '8d6', w: '90px' }), 'sm') + '<button class="btn shDel" data-del="spell.list.' + i + '" title="Togli">✕</button></div>' +
        '<div class="shRowF"><label class="shChk">' + inp('spell.list.' + i + '.prep', { type: 'check' }) + ' Preparato</label><label class="shChk">' + inp('spell.list.' + i + '.conc', { type: 'check' }) + ' Concentrazione</label>' +
        '<label class="shChk">' + inp('spell.list.' + i + '.rit', { type: 'check' }) + ' Rituale</label>' + field('Tempo', inp('spell.list.' + i + '.t', { max: 30, w: '110px' }), 'sm') + field('Gittata', inp('spell.list.' + i + '.r', { max: 30, w: '90px' }), 'sm') + '</div>' +
        inp('spell.list.' + i + '.d', { type: 'area', rows: 2, ph: 'Descrizione o promemoria' }) + '</div>'
      : '<div class="shSpell"><div class="shAtk"><b>' + esc(sp.n || 'Incantesimo') + '</b><span class="small muted">' + SLV[num(sp.lv)] + [sp.prep && 'preparato', sp.conc && 'concentrazione', sp.rit && 'rituale', sp.t, sp.r].filter(Boolean).map(z => ' · ' + esc(z)).join('') +
        '</span><span class="shGrow"></span>' + (sp.f ? rbtn('spell:' + i, 'Tira', esc(sp.f)) : '') + '</div>' + (sp.d ? '<div class="small shDesc">' + esc(sp.d) + '</div>' : '') + '</div>').join('') +
    (E() ? '<button class="btn small" data-add="spell.list">+ Incantesimo</button>' : '');
  const cast = '<div class="shBox"><div class="shSub">Incantatore</div><div class="shRowF">' +
    (E() ? field('Caratteristica da incantatore', inp('spell.ab', { type: 'select', opts: [['', '—'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma']] })) + field('Altri bonus', inp('spell.x', { type: 'num' }), 'sm') : '') +
    stat('CD dei TS', c('dc')) + stat('Attacco con incantesimo', E() || !s.spell.ab ? c('satk') : '<button class="shRoll big" data-roll="satk">' + comp('satk') + '</button>') + '</div>' + slots + spells + '</div>';
  return atk + cast;
}

function pageRes() {
  const s = W.s;
  return '<div class="shBox"><div class="shSub">Risorse <span class="small muted">(Ira, Ki, Incanalare Divinità, Ispirazione bardica…)</span></div>' +
    (s.res.length ? '' : '<p class="muted small">Nessuna risorsa. ' + (E() ? '' : 'Passa a ✏️ Modifica per aggiungerne.') + '</p>') +
    s.res.map((r, i) => E()
      ? '<div class="shRowF">' + field('Nome', inp('res.' + i + '.n', { max: 40 })) + field('Massimo', inp('res.' + i + '.m', { type: 'num', min: 0, max: 99 }), 'sm') +
        field('Si ricarica', inp('res.' + i + '.rest', { type: 'select', opts: [['short', 'Riposo breve'], ['long', 'Riposo lungo'], ['', 'A mano']] }), 'sm') + '<button class="btn shDel" data-del="res.' + i + '" title="Togli">✕</button></div>'
      : '<div class="shRes"><b>' + esc(r.n || 'Risorsa') + '</b><span class="small muted">' + ({ short: 'riposo breve', long: 'riposo lungo' }[r.rest] || 'a mano') + '</span><span class="shGrow"></span>' +
        '<button class="btn" data-res="' + i + '.-1">−</button><b class="shResN">' + num(r.c) + ' / ' + num(r.m) + '</b><button class="btn" data-res="' + i + '.1">+</button></div>').join('') +
    (E() ? '<button class="btn small" data-add="res">+ Risorsa</button>' : '') + '</div>' +
    '<div class="shBox"><div class="shSub">Riposi</div><div class="shRowF"><button class="btn" id="shShort">Riposo breve</button><button class="btn pri" id="shLong">Riposo lungo</button></div>' +
    '<p class="small muted">Riposo breve: tornano le risorse «riposo breve» e gli slot del patto; i dadi vita si spendono dalla pagina Principale. Riposo lungo: PF al massimo, tutti i dadi vita, tutti gli slot e tutte le risorse, Indebolimento −1, tiri contro la morte azzerati.</p></div>';
}

function pageInv() {
  const s = W.s, co = [['mr', 'MR'], ['ma', 'MA'], ['me', 'ME'], ['mo', 'MO'], ['mp', 'MP']];
  const att = s.inv.items.filter(it => it.att).length;
  return '<div class="shBox"><div class="shSub">Monete</div><div class="shCoins">' + co.map(([k, l]) => field(l, inp('inv.coins.' + k, { type: 'num', min: 0 }), 'sm')).join('') + '</div></div>' +
    '<div class="shBox"><div class="shSub">Oggetti <span class="small ' + (att > 3 ? 'warn' : 'muted') + '">sintonia ' + att + '/3</span></div>' +
    (s.inv.items.length ? '' : '<p class="muted small">Nessun oggetto.</p>') +
    s.inv.items.map((it, i) => E()
      ? '<div class="shRowF">' + field('Oggetto', inp('inv.items.' + i + '.n', { max: 60 })) + field('Q.tà', inp('inv.items.' + i + '.q', { type: 'num', min: 0 }), 'sm') +
        '<label class="shChk">' + inp('inv.items.' + i + '.att', { type: 'check', rerender: true }) + ' Sintonia</label>' + field('Note', inp('inv.items.' + i + '.note', { max: 80 })) + '<button class="btn shDel" data-del="inv.items.' + i + '" title="Togli">✕</button></div>'
      : '<div class="shLine"><span>' + (it.att ? '✦ ' : '') + esc(it.n || 'Oggetto') + (num(it.q) > 1 ? ' ×' + num(it.q) : '') + '</span><span class="small muted" style="margin-left:8px">' + esc(it.note || '') + '</span></div>').join('') +
    (E() ? '<button class="btn small" data-add="inv.items">+ Oggetto</button>' : '') + '</div>' +
    '<div class="shBox"><div class="shSub">Competenze e lingue</div>' + (E()
      ? '<div class="shGrid g2">' + field('Armi', inp('prof.armi', { max: 200 })) + field('Armature', inp('prof.arm', { max: 200 })) + field('Strumenti', inp('prof.str', { max: 200 })) + field('Lingue', inp('prof.lin', { max: 200 })) + '</div>'
      : '<div class="small">' + [['Armi', 'armi'], ['Armature', 'arm'], ['Strumenti', 'str'], ['Lingue', 'lin']].map(([l, k]) => '<div><b>' + l + ':</b> ' + txt('prof.' + k) + '</div>').join('') + '</div>') + '</div>' +
    '<div class="shBox"><div class="shSub">Talenti</div>' + (E() ? inp('feats', { type: 'area', rows: 3 }) : '<div class="shPre">' + txt('feats') + '</div>') + '</div>' +
    '<div class="shBox"><div class="shSub">Privilegi di classe e tratti di specie</div>' + (E() ? inp('features', { type: 'area', rows: 5 }) : '<div class="shPre">' + txt('features') + '</div>') + '</div>' +
    '<div class="shBox"><div class="shSub">Note</div>' + inp('notes', { type: 'area', rows: 5, ph: 'Appunti della campagna, PNG, indizi…' }) + '</div>';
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
function onEdit(el, full) {
  const k = el.dataset.k;
  let v = readInput(el);
  if (k.startsWith('ab.')) v = Math.max(1, Math.min(30, v || 10));
  const rm = k.match(/^res\.(\d+)\.m$/);                 // nuovo massimo di una risorsa: se era piena resta piena
  if (rm) { const r = W.s.res[rm[1]]; if (num(r.c) >= num(r.m) || num(r.c) > v) r.c = Math.max(0, v); }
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
const newItem = { classes: () => ({ n: '', sub: '', lv: 1, hd: 8, used: 0 }), atk: () => ({ n: '', ab: 'for', prof: true, mag: 0, dmg: '1d8', addMod: true, type: '', mast: '' }),
  'spell.list': () => ({ n: '', lv: 1, prep: true, conc: false, rit: false, t: '1 azione', r: '', f: '', d: '' }), res: () => ({ n: '', c: 1, m: 1, rest: 'long' }),
  'inv.items': () => ({ n: '', q: 1, att: false, note: '' }) };

win.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !W.s) return;
  const s = W.s, t = tok();
  if (b.dataset.add) { get(b.dataset.add).push(newItem[b.dataset.add]()); touch(); return render(); }
  if (b.dataset.del) { const p = b.dataset.del.split('.'), i = Number(p.pop()); get(p.join('.')).splice(i, 1); touch(); return render(); }
  if (b.dataset.prof) { s.sk[b.dataset.prof] = (num(s.sk[b.dataset.prof]) + 1) % 3; touch(); return render(); }
  if (b.dataset.hp) return setHp(num(t.hp) + Number(b.dataset.hp));
  if (b.dataset.ds) {
    const d = cleanDs(t.ds) || { s: 0, f: 0 }, k = b.dataset.ds[0], n = Number(b.dataset.ds[1]);
    d[k] = d[k] === n ? n - 1 : n; return hooks.changeTok(t.id, { ds: d });
  }
  if (b.dataset.slot) { const [i, j] = b.dataset.slot.split('.').map(Number), sl = s.spell.slots[i]; sl.u = num(sl.u) > j ? j : j + 1; touch(); return render(); }
  if (b.dataset.pact !== undefined) { const j = Number(b.dataset.pact); s.spell.pact.u = num(s.spell.pact.u) > j ? j : j + 1; touch(); return render(); }
  if (b.dataset.res) { const [i, d] = b.dataset.res.split('.').map(Number), r = s.res[i]; r.c = Math.max(0, Math.min(num(r.m), num(r.c) + d)); touch(); return render(); }
  if (b.id === 'shShort') return rest(false);
  if (b.id === 'shLong') { if (!confirmInline(b, 'Confermi il riposo lungo?')) return; return rest(true); }
  if (b.dataset.roll) return doRoll(b.dataset.roll, b);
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
  const r = await roll('1d' + (num(cl.hd) || 8) + (R.mod(s, 'cos') ? (R.mod(s, 'cos') > 0 ? '+' : '') + R.mod(s, 'cos') : ''), 'Dado vita', false);
  if (!r || r.total === undefined) { btn.disabled = false; return; }
  cl.used = num(cl.used) + 1; touch(); render();
  const mx = R.hpMax(s);
  hooks.changeTok(t.id, { hp: Math.min(mx, num(t.hp) + Math.max(0, r.total)) });
}
function rest(long) {
  const s = W.s, t = tok();
  s.res.forEach(r => { if (r.rest === 'short' || (long && r.rest === 'long')) r.c = num(r.m); });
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
  toast(long ? 'Riposo lungo fatto' : 'Riposo breve: risorse e slot del patto recuperati');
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
