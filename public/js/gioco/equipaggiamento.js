// Scheda del personaggio: armi, armature ed equipaggiamento dell'SRD 5.2.1 in italiano (data/equipaggiamento_it.json,
// caricato alla prima apertura). «Aggiungi dal catalogo SRD» negli Attacchi crea l'attacco già compilato; il menu
// «Armatura» nella Classe Armatura imposta calcolo, base e Destrezza massima, e ricorda Furtività e Forza; nello
// zaino il catalogo aggiunge oggetti con il loro peso (le dotazioni si aprono nei singoli oggetti). Armi e armature
// possono finire anche nello zaino (casella «Metti anche nello zaino», ricordata in questo browser).
import { toast, esc } from './stato.js';
import * as R from './regole.js';
import { W, touch, render } from './scheda.js';

const EQ = { armi: null, armature: null, oggetti: null, dotazioni: null, fonte: '', err: '', loading: null };
export function loadEquip() {
  if (EQ.armi || EQ.loading) return EQ.loading;
  EQ.loading = fetch('data/equipaggiamento_it.json').then(r => { if (!r.ok) throw new Error('equipaggiamento_it.json non trovato'); return r.json(); })
    .then(j => { EQ.armi = j.armi; EQ.armature = j.armature; EQ.oggetti = j.oggetti || []; EQ.dotazioni = j.dotazioni || []; EQ.fonte = j.fonte; }).catch(e => { EQ.err = e.message; EQ.loading = null; })
    .then(() => { if (W.s) render(); });
  return EQ.loading;
}

/* ---------- zaino ---------- */
const kg = t => { const m = /^([\d,.]+) kg$/.exec(String(t || '').trim()); return m ? Number(m[1].replace(',', '.')) : 0; };
const toBag = () => { try { return localStorage.getItem('tv_zaino') !== '0'; } catch (e) { return true; } };
const setToBag = v => { try { localStorage.setItem('tv_zaino', v ? '1' : '0'); } catch (e) { /* niente */ } };
// mette un oggetto nello zaino (g = gruppo, per esempio la dotazione): se c'è già con lo stesso nome nello stesso
// gruppo ne aumenta la quantità
function addToBag(n, w, q = 1, g = '') {
  const items = W.s.inv.items, it = items.find(x => String(x.n).toLowerCase() === n.toLowerCase() && String(x.g || '') === g);
  if (it) { it.q = Math.max(0, Number(it.q) || 0) + q; if (!Number(it.w) && w) it.w = w; } else items.push({ n, q, w, att: false, note: '', g, cat: n });   // cat: nome del catalogo (per l'immagine)
}
const bagBox = () => '<label class="shChk"><input type="checkbox" class="shToBag"' + (toBag() ? ' checked' : '') + '> Metti anche nello zaino</label>';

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
    '<select class="shWCatF">' + FILTRI.map(([k, l]) => '<option value="' + k + '"' + (k === f.f ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' + bagBox() + '</div>' +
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
  return '<label class="shF"><span>Armatura dell\'SRD</span><select class="shArmSel"><option value="">' + (cur ? '— nessuna (valori a mano) —' : '— scegli —') + '</option>' + groups + '</select></label>' + bagBox();
}
function applyArmor(n) {
  const ac = W.s.ac, a = (EQ.armature || []).find(x => x.n === n);
  if (!a) { delete ac.arm; delete ac.furt; delete ac.forReq; return; }
  if (toBag()) addToBag(a.n, kg(a.peso));
  ac.mode = MODE[a.cat]; ac.base = a.ca; ac.maxDex = a.max === null ? '' : a.max;
  ac.arm = a.n; ac.furt = a.furt; ac.forReq = a.for || 0;
}
// avvisi dell'armatura indossata: svantaggio a Furtività, Forza minima (−3 m di velocità se non basta)
export const armorWorn = s => !!(s.ac && s.ac.arm && ['light', 'medium', 'heavy'].includes(s.ac.mode));
export const stealthDis = s => armorWorn(s) && !!s.ac.furt;
export const strengthShort = s => armorWorn(s) && s.ac.forReq > 0 && R.score(s, 'for') < s.ac.forReq;

/* ---------- catalogo dello zaino ---------- */
const IFILTRI = [['', 'Tutto'], ['avventura', 'Equipaggiamento d\'avventura'], ['dotazioni', 'Dotazioni'], ['strumenti', 'Strumenti'], ['focus', 'Focus e simboli sacri'],
  ['munizioni', 'Munizioni'], ['armi', 'Armi'], ['armature', 'Armature e scudo']];
function itemList() {
  return [].concat(
    EQ.oggetti.map(o => ({ n: o.n, w: o.peso, costo: o.costo, cat: o.cat })),
    EQ.dotazioni.map(d => ({ n: d.n, costo: d.costo, cat: 'dotazioni', items: d.items, w: d.items.reduce((t, [n, q]) => t + q * ((EQ.oggetti.find(o => o.n === n) || {}).peso || 0), 0) })),
    EQ.armi.map(a => ({ n: a.n, w: kg(a.peso), costo: a.costo, cat: 'armi' })),
    EQ.armature.map(a => ({ n: a.n, w: kg(a.peso), costo: a.costo, cat: 'armature' })));
}
export function itemCatalogHTML() {
  const f = W.icat;
  if (!EQ.armi) { loadEquip(); return '<div class="shCat"><p class="small muted">' + (EQ.err ? 'Catalogo non disponibile: ' + esc(EQ.err) : 'Carico il catalogo…') + '</p></div>'; }
  const q = f.q.trim().toLowerCase();
  const hits = itemList().filter(o => (!q || o.n.toLowerCase().includes(q)) && (!f.f || o.cat === f.f)).sort((a, b) => a.n.localeCompare(b.n, 'it'));
  const row = o => '<li><div><b>' + esc(o.n) + '</b><span class="small muted">' + esc([o.w ? R.fmtKg(o.w) + ' kg' : '—', o.costo, o.items ? o.items.map(([n, k]) => (k > 1 ? k + ' ' : '') + n.toLowerCase()).join(', ') : ''].filter(Boolean).join(' · ')) + '</span></div>' +
    '<button class="btn small pri" data-iadd="' + esc(o.n) + '">Aggiungi</button></li>';
  return '<div class="shCat"><div class="shRowF"><input class="shICatQ" placeholder="Cerca un oggetto…" value="' + esc(f.q) + '">' +
    '<select class="shICatF">' + IFILTRI.map(([k, l]) => '<option value="' + k + '"' + (k === f.f ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<p class="small muted">' + hits.length + (hits.length === 1 ? ' oggetto' : ' oggetti') + (hits.length > 60 ? ' · ne mostro 60, restringi la ricerca' : '') + '</p>' +
    '<ul class="shCatList">' + hits.slice(0, 60).map(row).join('') + '</ul><p class="shCatFonte small muted">' + esc(EQ.fonte) + '</p></div>';
}

export function wireEquip(win) {
  win.querySelectorAll('.shToBag').forEach(x => x.onchange = () => { setToBag(x.checked); win.querySelectorAll('.shToBag').forEach(y => { y.checked = x.checked; }); });
  const ib = win.querySelector('#shICatBtn');
  if (ib) ib.onclick = () => { W.icat.open = !W.icat.open; render(); };
  const iq = win.querySelector('.shICatQ');
  if (iq) iq.oninput = () => { W.icat.q = iq.value; const pos = iq.selectionStart; render(); const n = win.querySelector('.shICatQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const iff = win.querySelector('.shICatF'); if (iff) iff.onchange = () => { W.icat.f = iff.value; render(); };
  win.querySelectorAll('[data-iadd]').forEach(x => x.onclick = () => {
    const o = itemList().find(z => z.n === x.dataset.iadd); if (!o) return;
    if (o.items) o.items.forEach(([n, q]) => addToBag(n, (EQ.oggetti.find(z => z.n === n) || {}).peso || 0, q, o.n));   // dotazione: i singoli oggetti, nel suo gruppo
    else addToBag(o.n, o.w || 0);
    touch(); render(); toast(o.n + ' nello zaino');
  });
  const b = win.querySelector('#shWCatBtn');
  if (b) b.onclick = () => { W.wcat.open = !W.wcat.open; render(); };
  const q = win.querySelector('.shWCatQ');
  if (q) q.oninput = () => { W.wcat.q = q.value; const pos = q.selectionStart; render(); const n = win.querySelector('.shWCatQ'); n.focus(); n.setSelectionRange(pos, pos); };
  const f = win.querySelector('.shWCatF'); if (f) f.onchange = () => { W.wcat.f = f.value; render(); };
  win.querySelectorAll('[data-wadd]').forEach(x => x.onclick = () => {
    const a = (EQ.armi || []).find(z => z.n === x.dataset.wadd); if (!a) return;
    W.s.atk.push(fromWeapon(a)); if (toBag()) addToBag(a.n, kg(a.peso));
    touch(); render(); toast(a.n + ' aggiunta agli attacchi' + (toBag() ? ' e allo zaino' : ''));
  });
  const sel = win.querySelector('.shArmSel');
  if (sel) sel.onchange = () => { applyArmor(sel.value); touch(); render(); };
}
