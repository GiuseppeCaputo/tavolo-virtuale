// Scheda del personaggio, pagina 2: incantesimi (CD e attacco, concentrazione, slot e slot del patto,
// incantesimi per livello a scomparsa, ricerca, lancio con lo slot scelto, danni ai livelli superiori).
// Usa lo stato e i pezzi di interfaccia della scheda (scheda.js).
import { ic } from '../icone.js';
import { S, isGm, toast, esc } from './stato.js';
import * as R from './regole.js';
import { W, num, SLV, inp, field, c, comp, E, panelHead, touch, render, tok, exh, roll } from './scheda.js';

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
export const hasSpells = s => !!(s.spell.ab || s.spell.list.length || R.pactMax(s).n || Array.from({ length: 9 }, (_, i) => R.slotMax(s, i)).some(Boolean));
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
export function spellPage() {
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
export function spellFormula(sp, lv, crit) {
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

// lancio: usa lo slot scelto (o del patto), segna la concentrazione, tira l'attacco o ricorda la CD
export async function castSpell(i) {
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
    await roll(R.d20(R.spellAtk(s), adv, exh()), ((gm ? (s.nome || '').split(' ')[0] + ': ' : '') + (sp.n || 'Incantesimo') + ': attacco').slice(0, 40));
  } else if (sp.kind === 'save' && s.spell.ab) toast((sp.n || 'Incantesimo') + (lv > l ? ' (' + lv + '°)' : '') + ': TS su ' + (R.ABIL_NAME[sp.sab] || '?') + ', CD ' + R.spellDC(s));
  else toast((sp.n || 'Incantesimo') + ' lanciato' + (l ? ' (slot di ' + lv + '°)' : ''));
}
