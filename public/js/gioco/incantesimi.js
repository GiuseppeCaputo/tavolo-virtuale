// Scheda del personaggio, pagina 2: incantesimi (CD e attacco, concentrazione, slot e slot del patto,
// incantesimi per livello a scomparsa, ricerca, lancio con lo slot scelto, danni ai livelli superiori).
// Usa lo stato e i pezzi di interfaccia della scheda (scheda.js).
import { ic } from '../icone.js';
import { S, isGm, toast, esc, hooks } from './stato.js';
import * as R from './regole.js';
import { W, num, SLV, inp, field, c, comp, E, panelHead, touch, render, tok, exh, roll, close } from './scheda.js';

// slot incantesimo (anche nella banda della pagina principale)
export function slotsHTML() {
  const s = W.s, pm = R.pactMax(s);
  const row = Array.from({ length: 9 }, (_, i) => {
    const m = R.slotMax(s, i), u = Math.min(num(s.spell.slots[i].u), m);
    if (!m) return '';
    return '<div class="shCharges"><span class="lbl">' + SLV[i + 1] + '</span>' + Array.from({ length: m }, (_, j) => '<button class="shPip' + (j < m - u ? '' : ' used') + '" data-slot="' + i + '.' + j + '" aria-label="Slot di ' + (i + 1) + '° livello"></button>').join('') + '<span class="shChN">' + (m - u) + '/' + m + '</span></div>';
  }).join('') +
    (pm.n ? '<div class="shCharges"><span class="lbl">Patto ' + pm.lv + '°</span>' + Array.from({ length: pm.n }, (_, j) => '<button class="shPip pact' + (j < pm.n - num(s.spell.pact.u) ? '' : ' used') + '" data-pact="' + j + '"></button>').join('') + '<span class="shChN">' + (pm.n - num(s.spell.pact.u)) + '/' + pm.n + '</span></div>' : '');
  return row;
}
export const hasSpells = s => !!(R.spellAb(s) || s.spell.list.length || R.pactMax(s).n || Array.from({ length: 9 }, (_, i) => R.slotMax(s, i)).some(Boolean));
const TIMES = ['1 azione', '1 azione bonus', '1 reazione', '1 minuto', '10 minuti', '1 ora', '8 ore', '12 ore', '24 ore'];
// livelli di slot con cui si può lanciare un incantesimo di livello lv (anche quelli del patto); prima il lancio
// gratuito, se l'incantesimo ne ha uno (talenti e tratti: «una volta per riposo lungo senza slot»)
function castLevels(lv, sp) {
  const s = W.s, out = [];
  if (sp && sp.free && lv) out.push({ k: 'f', lv, left: num(sp.fu) ? 0 : 1, label: 'gratis' });
  for (let i = Math.max(1, lv); i <= 9; i++) { const m = R.slotMax(s, i - 1); if (m) out.push({ k: 's' + i, lv: i, left: m - Math.min(num(s.spell.slots[i - 1].u), m), label: 'slot ' + i + '°' }); }
  const pm = R.pactMax(s);
  if (pm.n && pm.lv >= lv) out.push({ k: 'p', lv: pm.lv, left: pm.n - num(s.spell.pact.u), label: 'patto ' + pm.lv + '°' });
  return out;
}
// pagina degli incantesimi: CD e attacco, concentrazione, slot, incantesimi per livello (a scomparsa)
export function spellPage() {
  const s = W.s, f = W.spf;
  const head = '<section class="shPanel">' + panelHead('Incantatore') +
    (E() ? '<div class="shRowF">' + field('Caratteristica da incantatore', inp('spell.ab', { type: 'select', rerender: true, opts: [['', R.spellAbAuto(s) ? 'Dalla classe: ' + R.ABIL_NAME[R.spellAb(s)] : '— (scegli)'], ['int', 'Intelligenza'], ['sag', 'Saggezza'], ['car', 'Carisma']] })) + field('Altri bonus', inp('spell.x', { type: 'num' }), 'sm') +
      field('Slot', inp('spell.slotAuto', { type: 'select', rerender: true, opts: [['true', 'Calcolati dalle classi'], ['false', 'A mano']] })) + '</div>' +
      (s.spell.slotAuto === false ? '<div class="shRowF">' + Array.from({ length: 9 }, (_, i) => field(SLV[i + 1], inp('spell.slots.' + i + '.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm')).join('') +
        field('Patto', inp('spell.pact.m', { type: 'num', min: 0, max: 4, rerender: true }), 'sm') + field('Livello patto', inp('spell.pact.lv', { type: 'num', min: 0, max: 5, rerender: true }), 'sm') + '</div>' : '') : '') +
    '<div class="shRowF shSpStats"><div class="shStat"><span class="lbl">CD dei TS</span><span class="big">' + c('dc') + '</span></div>' +
      '<div class="shStat">' + (E() || !R.spellAb(s) ? '<span class="lbl">Attacco</span><span class="big">' + c('satk') + '</span>' : '<button class="shStatRoll" data-roll="satk"><span class="lbl">Attacco</span><span class="big">' + comp('satk') + '</span></button>') + '</div>' +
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
    (E() ? '<div class="shRowF"><button class="btn small' + (W.cat.open ? ' on' : '') + '" id="shCatBtn">' + ic('libri') + (W.cat.open ? ' Chiudi il catalogo' : ' Aggiungi dal catalogo SRD') + '</button></div>' + (W.cat.open ? catalogHTML() : '') : '') +
    (groups.join('') || '<p class="small muted">' + (s.spell.list.length ? 'Nessun incantesimo con questi filtri.' : 'Nessun incantesimo. ' + (E() ? '' : 'Aggiungili da ' + ic('modifica') + ' Modifica.')) + '</p>') +
    (E() ? '<button class="btn small" data-add="spell.list">+ Incantesimo</button>' : '') + '</section>';
}
function concBox() {
  const s = W.s;
  return '<div class="shStat shConc' + (s.conc ? ' on' : '') + '"><span class="lbl">Concentrazione</span>' +
    (s.conc ? '<b>' + esc(s.conc) + '</b><span class="shRowF"><button class="btn small" data-roll="conc">TS Costituzione</button><button class="btn small ghost" id="shConcEnd">Termina</button></span>'
      : '<span class="small muted">nessun incantesimo attivo</span>') + '</div>';
}
// formula del tiro dell'incantesimo al livello dello slot (e trucchetti che crescono ai livelli 5, 11 e 17)
export function spellFormula(sp, lv, crit, sh = W.s) {
  let f = String(sp.f || '').replace(/\s+/g, '').toLowerCase();
  if (!f) return '';
  if (num(sp.lv) === 0 && sp.scale !== false) { const L = R.level(sh), k = 1 + (L >= 5) + (L >= 11) + (L >= 17); f = f.replace(/^(\d*)d(\d+)/, (m, n, d) => (k * (Number(n) || 1)) + 'd' + d); }
  const up = String(sp.up || '').replace(/\s+/g, '').toLowerCase(), extra = Math.max(0, lv - num(sp.lv));
  if (up && extra) {
    const m = up.match(/^(\d*)d(\d+)$/);
    if (m) {
      const add = extra * (Number(m[1]) || 1), b = f.match(/^(\d*)d(\d+)(.*)$/);
      f = b && b[2] === m[2] ? ((Number(b[1]) || 1) + add) + 'd' + b[2] + b[3] : f + '+' + add + 'd' + m[2];   // 4d6 + 1d6 → 5d6
    } else if (/^\d+$/.test(up)) f += '+' + extra * Number(up);
  }
  if (sp.addMod && R.spellAb(sh)) f = R.joinFormula(f, R.mod(sh, R.spellAb(sh)));
  if (crit) f = f.replace(/(\d*)d(\d+)/g, (m, n, d) => (2 * (Number(n) || 1)) + 'd' + d);
  return f;
}
function spellCard(sp, i) {
  const s = W.s, l = num(sp.lv), opts = l ? castLevels(l, sp) : [];
  let sel = W.lvSel[i]; if (!opts.some(o => o.k === sel)) sel = (opts.find(o => o.left > 0) || opts[0] || {}).k;
  const cur = opts.find(o => o.k === sel), clv = cur ? cur.lv : l;
  const tags = (sp.conc ? '<span class="shTag">C</span>' : '') + (sp.rit ? '<span class="shTag">R</span>' : '') + (l && !sp.prep ? '<span class="shTag dim">non preparato</span>' : '') + (l && sp.free ? '<span class="shTag" title="Una volta per riposo ' + (sp.free === 'short' ? 'breve' : 'lungo') + ' senza slot">gratis ' + (num(sp.fu) ? '0/1' : '1/1') + '</span>' : '');
  const meta = [sp.t, sp.r, sp.kind === 'save' ? 'TS ' + (R.ABIL_NAME[sp.sab] || '') : sp.kind === 'atk' ? 'attacco' : ''].filter(Boolean).join(' · ');
  const fml = spellFormula(sp, clv);
  return '<div class="shSp' + (s.conc && s.conc === sp.n ? ' conc' : '') + '"><div class="shWeapH"><h4>' + esc(sp.n || 'Incantesimo') + tags + '</h4><span>' + esc(meta) + '</span></div><div class="shWeapB">' +
    (l ? '<select class="shLvSel" data-i="' + i + '">' + opts.map(o => '<option value="' + o.k + '"' + (o.k === sel ? ' selected' : '') + '>' + o.label + ' (' + o.left + ')</option>').join('') + '</select>' : '') +
    '<button class="btn pri" data-cast="' + i + '"' + (l && !(cur && cur.left > 0) ? ' disabled' : '') + '>Lancia' + (sp.kind === 'atk' && R.spellAb(s) ? ' e colpisci <b>' + comp('satk') + '</b>' : sp.kind === 'save' && R.spellAb(s) ? ' · CD ' + comp('dc') : '') + '</button>' +
    (fml ? '<button class="btn" data-roll="spell:' + i + ':' + clv + '">' + (sp.heal ? 'Cura' : 'Danni') + ' <b>' + esc(fml) + '</b></button>' : '') +
    (fml && sp.kind === 'atk' ? '<button class="btn ghost" data-roll="scrit:' + i + ':' + clv + '">Critico</button>' : '') + '</div>' +
    (sp.d || sp.comp || sp.dur ? '<details class="shSpD"><summary>Descrizione</summary>' + spellInfo(sp) + (sp.d ? '<p>' + esc(sp.d) + '</p>' : '') + '</details>' : '') + '</div>';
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
    '<div class="shRowF"><label class="shChk">' + inp(p + 'prep', { type: 'check' }) + ' Preparato</label><label class="shChk">' + inp(p + 'conc', { type: 'check' }) + ' Concentrazione</label><label class="shChk">' + inp(p + 'rit', { type: 'check' }) + ' Rituale</label>' +
    (num(sp.lv) ? field('Lancio gratuito', inp(p + 'free', { type: 'select', opts: [['', 'No'], ['long', '1 volta per riposo lungo'], ['short', '1 volta per riposo breve']] }), 'sm') : '') + '</div>' +
    '<div class="shRowF">' + field('Componenti', inp(p + 'comp', { max: 200 })) + field('Durata', inp(p + 'dur', { max: 60 })) + '</div>' +
    inp(p + 'd', { type: 'area', rows: 2, ph: 'Descrizione o promemoria' }) + '</div>';
}

// scuola, componenti e durata (ci sono negli incantesimi presi dal catalogo; si possono anche scrivere a mano)
const spellInfo = sp => [sp.sc ? (num(sp.lv) ? sp.sc + ' di ' + sp.lv + '° livello' : 'Trucchetto di ' + sp.sc) : '', sp.comp ? 'Componenti: ' + sp.comp : '', sp.dur ? 'Durata: ' + sp.dur : '']
  .filter(Boolean).map(x => '<div class="shSpInfo">' + esc(x) + '</div>').join('');

/* ---------- catalogo SRD 5.2.1 (data/incantesimi_it.json, caricato alla prima apertura) ----------
   Si cerca per nome, si filtra per classe e livello; «Aggiungi» mette nella scheda l'incantesimo già compilato
   (tempo, gittata, tiro, danni o cura, livelli superiori, concentrazione, rituale, descrizione). */
const CAT = { list: null, fonte: '', err: '', loading: null };
const CAT_KEYS = ['n', 'lv', 'sc', 't', 'r', 'comp', 'dur', 'kind', 'sab', 'f', 'up', 'heal', 'addMod', 'scale', 'conc', 'rit', 'd'];
const CAT_CLASSES = ['bardo', 'chierico', 'druido', 'mago', 'paladino', 'ranger', 'stregone', 'warlock'];
// il catalogo intero (per la creazione guidata)
export const catalogoIncantesimi = () => Promise.resolve(loadCatalog()).then(() => CAT.list || []);
export function loadCatalog() {
  if (CAT.list || CAT.loading) return CAT.loading;
  CAT.loading = fetch('data/incantesimi_it.json').then(r => { if (!r.ok) throw new Error('incantesimi_it.json non trovato'); return r.json(); })
    .then(j => { CAT.list = j.incantesimi; CAT.fonte = j.fonte; }).catch(e => { CAT.err = e.message; CAT.loading = null; })
    .then(() => { if (W.s && W.cat.open) render(); });
  return CAT.loading;
}
// spell del catalogo → voce della scheda (i campi che mancano prendono i valori di un incantesimo nuovo)
export function fromCatalog(c) {
  const sp = { n: '', lv: 1, prep: true, conc: false, rit: false, t: '1 azione', r: '', kind: '', sab: 'des', f: '', up: '', heal: false, addMod: false, scale: false, d: '' };
  CAT_KEYS.forEach(k => { if (c[k] !== undefined) sp[k] = c[k]; });
  if (!TIMES.includes(sp.t)) { sp.d = 'Tempo di lancio: ' + sp.t + '.\n' + sp.d; sp.t = '1 azione'; }
  return sp;
}
// classe di partenza del filtro: la prima classe da incantatore della scheda
function defaultClass() {
  const k = (W.s.classes || []).map(x => String(x.n || '').trim().toLowerCase()).find(n => CAT_CLASSES.includes(n));
  return k || '';
}
function catalogHTML() {
  const f = W.cat;
  if (f.cl === null) f.cl = defaultClass();
  if (!CAT.list) { loadCatalog(); return '<div class="shCat"><p class="small muted">' + (CAT.err ? 'Catalogo non disponibile: ' + esc(CAT.err) : 'Carico il catalogo…') + '</p></div>'; }
  const q = f.q.trim().toLowerCase(), have = new Set(W.s.spell.list.map(x => String(x.n).toLowerCase()));
  const hits = CAT.list.filter(c => (!q || c.n.toLowerCase().includes(q)) && (!f.cl || c.cl.includes(f.cl)) && (f.lv === '' || c.lv === Number(f.lv)));
  const row = c => {
    const got = have.has(c.n.toLowerCase());
    const meta = [c.lv ? c.lv + '°' : 'trucchetto', c.sc, c.t, c.r, c.conc ? 'C' : '', c.rit ? 'R' : ''].filter(Boolean).join(' · ');
    return '<li><div><b>' + esc(c.n) + '</b><span class="small muted">' + esc(meta) + '</span></div>' +
      '<button class="btn small' + (got ? '' : ' pri') + '" data-catadd="' + esc(c.n) + '"' + (got ? ' disabled' : '') + '>' + (got ? 'Già nella scheda' : 'Aggiungi') + '</button></li>';
  };
  return '<div class="shCat"><div class="shRowF"><input class="shCatQ" placeholder="Cerca nel catalogo…" value="' + esc(f.q) + '">' +
    '<select class="shCatCl"><option value="">Tutte le classi</option>' + CAT_CLASSES.map(k => '<option value="' + k + '"' + (k === f.cl ? ' selected' : '') + '>' + k[0].toUpperCase() + k.slice(1) + '</option>').join('') + '</select>' +
    '<select class="shCatLv"><option value="">Tutti i livelli</option>' + SLV.map((l, j) => '<option value="' + j + '"' + (String(j) === String(f.lv) ? ' selected' : '') + '>' + (j ? 'Livello ' + l : 'Trucchetti') + '</option>').join('') + '</select></div>' +
    '<p class="small muted">' + hits.length + (hits.length === 1 ? ' incantesimo' : ' incantesimi') + '</p>' +
    '<ul class="shCatList">' + hits.map(row).join('') + '</ul>' +
    '<p class="shCatFonte small muted">' + esc(CAT.fonte) + '</p></div>';
}
export function wireCatalog(win) {
  const b = win.querySelector('#shCatBtn');
  if (b) b.onclick = () => { W.cat.open = !W.cat.open; render(); };
  const q = win.querySelector('.shCatQ');
  if (q) q.oninput = () => { W.cat.q = q.value; const pos = q.selectionStart; render(); const n = win.querySelector('.shCatQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const cl = win.querySelector('.shCatCl'); if (cl) cl.onchange = () => { W.cat.cl = cl.value; render(); };
  const lv = win.querySelector('.shCatLv'); if (lv) lv.onchange = () => { W.cat.lv = lv.value; render(); };
  win.querySelectorAll('[data-catadd]').forEach(x => x.onclick = () => {
    const c = (CAT.list || []).find(z => z.n === x.dataset.catadd); if (!c) return;
    W.s.spell.list.push(fromCatalog(c)); W.spOpen[c.lv] = true; touch(); render(); toast(c.n + ' aggiunto alla scheda');
  });
}

// lancio: usa lo slot scelto (o del patto), segna la concentrazione, tira l'attacco o ricorda la CD
// prima di lanciare: i campi che mancano (incantesimo scritto a mano con il nome del catalogo) si prendono dal catalogo;
// con tiro per colpire o tiro salvezza serve la caratteristica da incantatore (scheda o classe). → '' o il motivo del no
export async function controllaIncantesimo(s, sp) {
  const vuoto = v => v === undefined || v === null || v === '';
  if (vuoto(sp.kind) || vuoto(sp.r) || vuoto(sp.f) || vuoto(sp.d)) {
    await loadCatalog();
    const c = (CAT.list || []).find(x => x.n.toLowerCase() === String(sp.n || '').trim().toLowerCase());
    if (c) CAT_KEYS.forEach(k => { if (vuoto(sp[k]) && c[k] !== undefined) sp[k] = c[k]; });
  }
  if (R.senzaAddestramento(s).arm) return 'Non puoi lanciare incantesimi: indossi un\'armatura in cui non sei addestrato (' + ((s.ac || {}).arm || 'armatura') + ')';
  if ((sp.kind === 'atk' || sp.kind === 'save') && !R.spellAb(s)) return (sp.n || 'Incantesimo') + ': manca la caratteristica da incantatore. Sceglila nella scheda, linguetta Incantesimi (Intelligenza, Saggezza o Carisma)';
  return '';
}
export async function castSpell(i) {
  const s = W.s, sp = s.spell.list[i]; if (!sp) return;
  const no = await controllaIncantesimo(s, sp); if (no) return toast(no, true);
  const l = num(sp.lv); let lv = l, free = false, o = null;
  if (l) {
    const opts = castLevels(l, sp); let sel = W.lvSel[i]; if (!opts.some(x => x.k === sel)) sel = (opts.find(x => x.left > 0) || {}).k;
    o = opts.find(x => x.k === sel);
    if (!o || o.left <= 0) return toast('Nessuno slot libero a quel livello', true);
    lv = o.lv; free = o.k === 'f';
    const sl = !W.solo && hooks.slotGiaSpeso && hooks.slotGiaSpeso(W.id, o.k); if (sl) return toast(sl, true);
  }
  // sulla mappa, con la pedina del giocatore, «Lancia» fa quello che fa la plancia (plancia.js): area o bersaglio da
  // scegliere, carta del Master con i TS, attacco, azione spesa. La scheda si chiude se c'è da mirare sulla mappa.
  if (!W.solo && hooks.lanciaDallaScheda && await hooks.lanciaDallaScheda(W.id, i, l ? o.k : 'c', W.s)) {
    setTimeout(() => { const b = document.body.classList; if (b.contains('mira') || b.contains('miraArea')) close(); }, 60);
    return;
  }
  // slot e concentrazione: si spendono quando l'incantesimo parte davvero
  const consuma = () => {
    if (o) { if (o.k === 'f') sp.fu = 1; else if (o.k === 'p') s.spell.pact.u = num(s.spell.pact.u) + 1; else s.spell.slots[o.lv - 1].u = num(s.spell.slots[o.lv - 1].u) + 1; }
    if (sp.conc) { if (s.conc && s.conc !== sp.n) toast(s.conc + ' termina: ora sei concentrato su ' + sp.n); s.conc = sp.n; }
    if (!W.solo && o && hooks.segnaSlot) hooks.segnaSlot(W.id, o.k);
    if (!W.solo && hooks.incIniziato) hooks.incIniziato(W.id, sp);
    touch(); render();
  };
  const t = tok();
  // con tiro per colpire, in combattimento: come un attacco con l'arma (bersaglio, gittata, Master), vedi attacchi.js
  if (sp.kind === 'atk' && t && hooks.attacca) {
    const adv = W.adv || 0, info = Object.assign({ arma: String(sp.n || 'Incantesimo').slice(0, 40), bon: R.spellAtk(s) - 2 * exh(), adv,
      dmg: spellFormula(sp, lv, false, s), tipo: tipoIncantesimo(sp) }, gittataIncantesimo(sp));
    if (hooks.attacca(t.id, info, false, consuma)) { if (W.adv) { W.adv = 0; render(); } return; }
  }
  consuma();
  if (sp.kind === 'atk') {
    const gm = isGm() && t && t.owner !== S.user.uid;
    const adv = W.adv; if (W.adv) { W.adv = 0; render(); }
    await roll(R.d20(R.spellAtk(s), adv, exh()), ((gm ? (s.nome || '').split(' ')[0] + ': ' : '') + (sp.n || 'Incantesimo') + ': attacco').slice(0, 40));
  } else if (sp.kind === 'save') toast((sp.n || 'Incantesimo') + (lv > l ? ' (' + lv + '°)' : '') + ': TS su ' + (R.ABIL_NAME[sp.sab] || '?') + ', CD ' + R.spellDC(s));
  else toast((sp.n || 'Incantesimo') + ' lanciato' + (free ? ' (gratis)' : l ? ' (slot di ' + lv + '°)' : ''));
}
export const tipoIncantesimo = sp => (String(sp.d || '').match(/danni (?:da )?(\w+)/i) || [])[1] || '';
// portata o gittata di un incantesimo con tiro per colpire, per il controllo del bersaglio (attacchi.js):
// «36 m» → a distanza fino a 36 m; «contatto» → mischia (1,5 m); «incantatore» → mischia, o la gittata scritta nella
// descrizione se lo si scaglia (produrre fiamma). Quelli che attaccano da un'arma o una creatura evocata non si controllano.
export function gittataIncantesimo(sp) {
  const r = String(sp.r || '').toLowerCase(), d = String(sp.d || '').toLowerCase(), n = String(sp.n || '').toLowerCase();
  if (/arma spirituale|spada arcana|evoca/.test(n)) return { kind: 'affondo' };
  const m = r.match(/([\d,]+)\s*m/);
  // kind magia: in 3D il gesto dell'incantesimo e una sfera di luce verso il bersaglio
  if (m) { const g = parseFloat(m[1].replace(',', '.')); return { distanza: true, gitt: [g, g], kind: 'magia' }; }
  const sc = /scagli/.test(d) && d.match(/(?:entro|a) ([\d,]+) metri/);
  if (sc) { const g = parseFloat(sc[1].replace(',', '.')); return { mischia: true, portata: 1.5, distanza: true, gitt: [g, g], kind: 'magia' }; }
  return { mischia: true, portata: 1.5, kind: 'magia' };
}
