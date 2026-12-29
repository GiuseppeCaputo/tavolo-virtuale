// Barre sopra le pedine: PF più barre extra (PF temporanei, cariche d'ira, ki…), ognuna con 👁 / 🙈.
// 👁 = visibile sopra la pedina a tutti · 🙈 = invisibile sulla mappa per tutti i giocatori, proprietario compreso
// (la vede e la modifica solo nella scheda). Il Master sceglie se vedere sulla mappa le barre 🙈; i PF delle creature con 🙈 invece sono nascosti anche a lui.
// Qui ci sono anche le opzioni «Mostra / nascondi» (nomi, barre), che valgono solo per chi le sceglie.
import { ic } from '../icone.js';
import { $, isGm, esc, confirmInline, emit } from './stato.js';

// (niente più barra «PF temporanei»: i PF temporanei sono un campo della pedina, t.thp, che i danni consumano da soli)
export const BAR_PRESETS = [
  ['Cariche d\'ira', '#e5534b', 3], ['Punti focus (ki)', '#b48cff', 5],
  ['Slot incantesimo', '#4f7bff', 4], ['Ispirazione bardica', '#e3b341', 3], ['Dadi vita', '#5fbf6a', 5],
  ['Incanalare Divinità', '#f0e68c', 2], ['Personalizzata', '#cccccc', 5],
];
const MAX_BARRE = 6;
export const hpColor = pct => pct > .5 ? '#3fb950' : pct > .25 ? '#d29922' : '#f85149';

/* ---------- opzioni personali (salvate nel browser) ---------- */
const pref = (k, def) => { try { const v = localStorage.getItem(k); return v === null ? def : v === '1'; } catch (e) { return def; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) { } };
export const view = { names: pref('tv_names', true), bars: pref('tv_bars', true), hidBars: pref('tv_hidbars', true), anim: pref('tv_anim', true),
  animFx: pref('tv_anim_fx', true), animFire: pref('tv_anim_fire', true), animCond: pref('tv_anim_cond', true), animCondMod: pref('tv_anim_condmod', true) };
function viewUI() {
  $('tokens').classList.toggle('nonames', !view.names);
  document.body.classList.toggle('noanim', !view.anim);
  document.body.classList.toggle('noanimfx', !view.anim || !view.animFx);
  [['namesBtn', view.names], ['bars2dBtn', view.bars], ['hidBars2dBtn', view.hidBars], ['animBtn', view.anim], ['animFxBtn', view.animFx], ['animFireBtn', view.animFire], ['animCondBtn', view.animCond], ['animCondModBtn', view.animCondMod]].forEach(([id, on]) => $(id).classList.toggle('on', on));
  ['animFxBtn', 'animFireBtn', 'animCondBtn', 'animCondModBtn'].forEach(id => $(id).classList.toggle('dim', !view.anim));
}
[['namesBtn', 'names', 'tv_names'], ['bars2dBtn', 'bars', 'tv_bars'], ['hidBars2dBtn', 'hidBars', 'tv_hidbars'], ['animBtn', 'anim', 'tv_anim'],
  ['animFxBtn', 'animFx', 'tv_anim_fx'], ['animFireBtn', 'animFire', 'tv_anim_fire'], ['animCondBtn', 'animCond', 'tv_anim_cond'], ['animCondModBtn', 'animCondMod', 'tv_anim_condmod']].forEach(([id, k, key]) => {
  $(id).onclick = () => { view[k] = !view[k]; setPref(key, view[k]); viewUI(); emit('pedine'); };
});
viewUI();

// righe da mostrare sopra la pedina: PF (se noti) e barre extra; quelle 🙈 solo al Master, se le vuole vedere
export function barRows(t) {
  const rows = [];
  if (t.maxHp > 0 && t.hp !== undefined) {
    const pct = Math.max(0, Math.min(1, t.hp / t.maxHp));
    // PF delle creature con 🙈: i giocatori non li vedono comunque, quindi li nasconde anche al Master (pedine sovrapposte)
    if (t.owner || !t.hpHide) rows.push({ n: 'PF', v: t.hp, m: t.maxHp, c: hpColor(pct), vis: !t.hpHide });
  }
  (t.bars || []).forEach(b => rows.push(b));
  return rows.filter(b => b.vis !== false || (isGm() && view.hidBars));
}
export function barsHTML(rows) {
  return rows.map(b => '<b class="' + (b.vis === false ? 'priv' : '') + '"><i style="width:' + (b.m > 0 ? Math.max(0, Math.min(1, b.v / b.m)) * 100 : 0) + '%;background:' + esc(b.c) + '"></i>' +
    '<span>' + esc(b.n) + (b.vis === false ? ' ' + ic('nascosto') : '') + '</span><span>' + esc(b.v) + (b.m ? '/' + esc(b.m) : '') + '</span></b>').join('');
}

/* ---------- scheda: modifica di PF e barre ---------- */
// change(campi) salva (con un piccolo ritardo, così più clic di fila diventano un solo salvataggio)
export function renderBarsEd(box, t, change) {
  const gm = isGm(), bars = (t.bars || []).map(b => Object.assign({}, b));
  const pct = t.maxHp > 0 ? Math.max(0, Math.min(1, (t.hp || 0) / t.maxHp)) : 0, col = hpColor(pct);
  // 👁/🙈 sui PF: per le pedine dei giocatori nasconde ai giocatori; per le creature (PF già segreti) li toglie dalla mappa anche al Master
  const hpVisBtn = !!t.owner || gm, monHp = !t.owner;
  const hpTitle = t.hpHide ? (monHp ? 'Nascosta sulla mappa, anche a te (clic: visibile)' : 'Invisibile sulla mappa (clic: visibile)')
    : (monHp ? 'Visibile sulla mappa solo a te (clic: nascondila anche a te)' : 'Visibile sulla mappa (clic: invisibile)');
  box.innerHTML = '<h3 style="margin:12px 0 6px">Barre</h3>' +
    '<div class="barRow" id="hpRow"><div class="l1"><span class="hpDot" style="background:' + col + '"></span><b style="flex:1">Punti ferita</b>' +
      (hpVisBtn ? '<button class="btn bvis' + (t.hpHide ? ' off' : '') + '" title="' + hpTitle + '">' + (t.hpHide ? ic('nascosto') : ic('visibile')) + '</button>' : '') + '</div>' +
    '<div class="l2"><button class="btn bm" title="−1">−</button><input type="number" class="bv"><span class="small">/</span>' +
      (gm ? '<input type="number" class="bx" title="Massimo">' : '<b class="bx">' + (t.maxHp || 0) + '</b>') +
      '<button class="btn bp" title="+1">＋</button><span class="track"><i style="width:' + pct * 100 + '%;background:' + col + '"></i></span></div></div>' +
    bars.map((b, i) => '<div class="barRow" data-i="' + i + '"><div class="l1">' +
      '<input type="color" class="bc" title="Colore"><input type="text" class="bn" maxlength="24">' +
      '<button class="btn bvis' + (b.vis ? '' : ' off') + '" title="' + (b.vis ? 'Visibile sulla mappa (clic: invisibile)' : 'Invisibile sulla mappa (clic: visibile)') + '">' + (b.vis ? ic('visibile') : ic('nascosto')) + '</button>' +
      '<button class="btn danger bdel" title="Elimina la barra">✕</button></div>' +
      '<div class="l2"><button class="btn bm" title="−1">−</button><input type="number" class="bv"><span class="small">/</span><input type="number" class="bx" title="Massimo">' +
      '<button class="btn bp" title="+1">＋</button><span class="track"><i style="width:' + (b.m > 0 ? Math.max(0, Math.min(1, b.v / b.m)) * 100 : 0) + '%;background:' + esc(b.c) + '"></i></span></div></div>').join('') +
    (bars.length < MAX_BARRE ? '<div class="row"><select id="barPreset">' + BAR_PRESETS.map((p, i) => '<option value="' + i + '">' + esc(p[0]) + '</option>').join('') +
      '</select><button class="btn pri" id="barAdd">＋ Aggiungi</button></div>' : '');
  const hr = box.querySelector('#hpRow');
  hr.querySelector('.bv').value = t.hp ?? 0;
  const mx = hr.querySelector('input.bx'); if (mx) mx.value = t.maxHp || 0;
  hr.querySelector('.bv').onchange = e => change({ hp: Math.round(Number(e.target.value) || 0) });
  if (mx) mx.onchange = e => change({ maxHp: Math.max(0, Math.round(Number(e.target.value) || 0)) });
  hr.querySelector('.bm').onclick = () => change({ hp: (t.hp || 0) - 1 });
  hr.querySelector('.bp').onclick = () => change({ hp: t.maxHp ? Math.min(t.maxHp, (t.hp || 0) + 1) : (t.hp || 0) + 1 });
  if (hr.querySelector('.bvis')) hr.querySelector('.bvis').onclick = () => change({ hpHide: !t.hpHide });
  box.querySelectorAll('.barRow[data-i]').forEach(row => {
    const i = Number(row.dataset.i), b = bars[i];
    row.querySelector('.bc').value = b.c; row.querySelector('.bn').value = b.n; row.querySelector('.bv').value = b.v; row.querySelector('.bx').value = b.m;
    const upd = f => { Object.assign(bars[i], f); change({ bars }); };
    row.querySelector('.bc').onchange = e => upd({ c: e.target.value });
    row.querySelector('.bn').onchange = e => upd({ n: e.target.value.trim().slice(0, 24) || 'Barra' });
    row.querySelector('.bv').onchange = e => upd({ v: Math.round(Number(e.target.value) || 0) });
    row.querySelector('.bx').onchange = e => { const m = Math.max(0, Math.round(Number(e.target.value) || 0)); upd({ m, v: Math.min(b.v, m) }); };
    row.querySelector('.bm').onclick = () => upd({ v: Math.max(0, b.v - 1) });
    row.querySelector('.bp').onclick = () => upd({ v: b.m ? Math.min(b.m, b.v + 1) : b.v + 1 });
    row.querySelector('.bvis').onclick = () => upd({ vis: !b.vis });
    row.querySelector('.bdel').onclick = e => { if (confirmInline(e.currentTarget)) { bars.splice(i, 1); change({ bars }); } };
  });
  // la barra a destra segue subito il numero (anche con le freccette del campo, mentre la scheda resta aperta)
  box.querySelectorAll('#hpRow, .barRow[data-i]').forEach(row => {
    // il massimo è un campo (Master, barre extra) oppure solo un numero scritto (PF per il giocatore)
    const v = row.querySelector('input.bv'), m = row.querySelector('input.bx'), mt = row.querySelector('b.bx'), tr = row.querySelector('.track i');
    if (!v || !tr) return;
    const live = () => {
      const vv = Number(v.value) || 0, mm = m ? Number(m.value) || 0 : mt ? Number(mt.textContent) || 0 : 0, pct = mm > 0 ? Math.max(0, Math.min(1, vv / mm)) : 0;
      tr.style.width = pct * 100 + '%';
      if (row.id === 'hpRow') { tr.style.background = hpColor(pct); const dot = row.querySelector('.hpDot'); if (dot) dot.style.background = hpColor(pct); }
    };
    v.addEventListener('input', live); if (m) m.addEventListener('input', live);
  });
  const add = box.querySelector('#barAdd');
  if (add) add.onclick = () => {
    const p = BAR_PRESETS[Number(box.querySelector('#barPreset').value) || 0];
    bars.push({ id: 'b' + Date.now().toString(36), n: p[0] === 'Personalizzata' ? 'Nuova barra' : p[0], v: p[2], m: p[2], c: p[1], vis: true });
    change({ bars });
  };
}
// pulizia dei dati di una barra prima del salvataggio
export const cleanBars = list => (Array.isArray(list) ? list : []).slice(0, MAX_BARRE).map((b, i) => ({
  id: /^[\w-]{1,16}$/.test(String(b.id || '')) ? String(b.id) : 'b' + i + Date.now().toString(36),
  n: String(b.n || 'Barra').slice(0, 24), v: Math.max(-999, Math.min(9999, Math.round(Number(b.v) || 0))),
  m: Math.max(0, Math.min(9999, Math.round(Number(b.m) || 0))),
  c: /^#[0-9a-f]{6}$/i.test(String(b.c || '')) ? b.c : '#5ab4ff', vis: b.vis !== false,
}));
