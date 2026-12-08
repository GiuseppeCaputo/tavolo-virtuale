// Scheda del personaggio: armi e armature dell'SRD 5.2.1 in italiano (data/equipaggiamento_it.json, caricato
// alla prima apertura). «Aggiungi dal catalogo SRD» negli Attacchi crea l'attacco già compilato; il menu
// «Armatura» nella Classe Armatura imposta calcolo, base e Destrezza massima, e ricorda Furtività e Forza.
import { toast, esc } from './stato.js';
import * as R from './regole.js';
import { W, touch, render } from './scheda.js';

const EQ = { armi: null, armature: null, fonte: '', err: '', loading: null };
export function loadEquip() {
  if (EQ.armi || EQ.loading) return EQ.loading;
  EQ.loading = fetch('data/equipaggiamento_it.json').then(r => { if (!r.ok) throw new Error('equipaggiamento_it.json non trovato'); return r.json(); })
    .then(j => { EQ.armi = j.armi; EQ.armature = j.armature; EQ.fonte = j.fonte; }).catch(e => { EQ.err = e.message; EQ.loading = null; })
    .then(() => { if (W.s) render(); });
  return EQ.loading;
}

/* ---------- armi ---------- */
const FILTRI = [['', 'Tutte le armi'], ['semplice', 'Semplici'], ['guerra', 'Da guerra'], ['mischia', 'Da mischia'], ['distanza', 'A distanza']];
// arma del catalogo → attacco della scheda
export function fromWeapon(a) {
  const p = a.prop.toLowerCase(), vers = /versatile \((\d+d\d+)\)/.exec(p);
  return {
    n: a.n, ab: p.includes('accurata') ? 'acc' : a.tipo === 'distanza' ? 'des' : 'for', prof: true, mag: 0,
    dmg: a.dmg, dmg2: vers ? vers[1] : '', addMod: true, type: a.dt, mast: a.mast, note: a.prop,
  };
}
export function weaponCatalogHTML() {
  const f = W.wcat;
  if (!EQ.armi) { loadEquip(); return '<div class="shCat"><p class="small muted">' + (EQ.err ? 'Catalogo non disponibile: ' + esc(EQ.err) : 'Carico il catalogo…') + '</p></div>'; }
  const q = f.q.trim().toLowerCase(), have = new Set(W.s.atk.map(w => String(w.n).toLowerCase()));
  const hits = EQ.armi.filter(a => (!q || a.n.toLowerCase().includes(q)) && (!f.f || a.cat === f.f || a.tipo === f.f));
  const row = a => {
    const got = have.has(a.n.toLowerCase());
    const meta = [a.dmg + ' ' + a.dt, a.prop, a.mast].filter(Boolean).join(' · ');
    return '<li><div><b>' + esc(a.n) + '</b><span class="small muted">' + esc(meta) + '</span></div>' +
      '<button class="btn small' + (got ? '' : ' pri') + '" data-wadd="' + esc(a.n) + '">' + (got ? 'Aggiungi un\'altra' : 'Aggiungi') + '</button></li>';
  };
  return '<div class="shCat"><div class="shRowF"><input class="shWCatQ" placeholder="Cerca un\'arma…" value="' + esc(f.q) + '">' +
    '<select class="shWCatF">' + FILTRI.map(([k, l]) => '<option value="' + k + '"' + (k === f.f ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<ul class="shCatList">' + hits.map(row).join('') + '</ul>' + (hits.length ? '' : '<p class="small muted">Nessuna arma.</p>') +
    '<p class="shCatFonte small muted">' + esc(EQ.fonte) + '</p></div>';
}

/* ---------- armature ---------- */
const MODE = { leggera: 'light', media: 'medium', pesante: 'heavy' };
const caText = a => a.cat === 'scudo' ? '+' + a.ca : a.ca + (a.dex ? ' + Des' + (a.max ? ' (max ' + a.max + ')' : '') : '');
export function armorSelectHTML() {
  if (!EQ.armature) { loadEquip(); return ''; }
  const cur = W.s.ac.arm || '';
  const groups = ['leggera', 'media', 'pesante'].map(cat => '<optgroup label="Armature ' + (cat === 'leggera' ? 'leggere' : cat === 'media' ? 'medie' : 'pesanti') + '">' +
    EQ.armature.filter(a => a.cat === cat).map(a => '<option value="' + esc(a.n) + '"' + (a.n === cur ? ' selected' : '') + '>' + esc(a.n) + ' · CA ' + caText(a) + '</option>').join('') + '</optgroup>').join('');
  return '<label class="field"><span>Armatura dell\'SRD</span><select class="shArmSel"><option value="">' + (cur ? '— nessuna (valori a mano) —' : '— scegli —') + '</option>' + groups + '</select></label>';
}
function applyArmor(n) {
  const ac = W.s.ac, a = (EQ.armature || []).find(x => x.n === n);
  if (!a) { delete ac.arm; delete ac.furt; delete ac.forReq; return; }
  ac.mode = MODE[a.cat]; ac.base = a.ca; ac.maxDex = a.max === null ? '' : a.max;
  ac.arm = a.n; ac.furt = a.furt; ac.forReq = a.for || 0;
}
// avvisi dell'armatura indossata: svantaggio a Furtività, Forza minima (−3 m di velocità se non basta)
export const armorWorn = s => !!(s.ac && s.ac.arm && ['light', 'medium', 'heavy'].includes(s.ac.mode));
export const stealthDis = s => armorWorn(s) && !!s.ac.furt;
export const strengthShort = s => armorWorn(s) && s.ac.forReq > 0 && R.score(s, 'for') < s.ac.forReq;

export function wireEquip(win) {
  const b = win.querySelector('#shWCatBtn');
  if (b) b.onclick = () => { W.wcat.open = !W.wcat.open; render(); };
  const q = win.querySelector('.shWCatQ');
  if (q) q.oninput = () => { W.wcat.q = q.value; const pos = q.selectionStart; render(); const n = win.querySelector('.shWCatQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const f = win.querySelector('.shWCatF'); if (f) f.onchange = () => { W.wcat.f = f.value; render(); };
  win.querySelectorAll('[data-wadd]').forEach(x => x.onclick = () => {
    const a = (EQ.armi || []).find(z => z.n === x.dataset.wadd); if (!a) return;
    W.s.atk.push(fromWeapon(a)); touch(); render(); toast(a.n + ' aggiunta agli attacchi');
  });
  const sel = win.querySelector('.shArmSel');
  if (sel) sel.onchange = () => { applyArmor(sel.value); touch(); render(); };
}
