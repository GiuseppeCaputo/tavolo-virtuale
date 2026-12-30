// Bestiario (solo Master): creature SRD 5.2 in italiano (data/bestiario_it.json), creature personalizzate,
// scheda stile manuale con tiri cliccabili, aggiunta delle creature alla scena, immagine per tipo di creatura.
//
// Dove stanno i dati:
//   data/bestiario_it.json                   le creature SRD (file statico del sito, uguale per tutti)
//   users/{uid}/creatures/{id}               creature personalizzate del Master (valgono in tutti i suoi tavoli)
//   users/{uid}/creatureImgs/{idCreatura}    immagine usata per tutte le creature di quel tipo
//   Storage users/{uid}/creatures/{file}     i file di quelle immagini
// Sulla pedina la creatura è il campo «mon», nei dati riservati: i giocatori non sanno che mostro è.
import { modelloPer, armaPer } from './creature3d.js';
import { ic } from '../icone.js';
import { db, doc, collection, getDocs, setDoc, deleteDoc } from '../firebase.js';
import { $, S, tid, isGm, on, toast, errMsg, esc, confirmInline, hooks, phone } from './stato.js';
import { roll } from './dadi.js';
import { analizza, pulito } from './azionimostri.js';
import { nameHidden, freeCells, rollHd, nextNames } from './pedine.js';

const SIZE_CELLS = { 'Minuscola': 1, 'Piccola': 1, 'Media': 1, 'Media o Piccola': 1, 'Grande': 2, 'Enorme': 3, 'Mastodontica': 4 };
const CR_LIST = ['0', '1/8', '1/4', '1/2'].concat(Array.from({ length: 30 }, (_, i) => String(i + 1)));
const crNum = c => String(c).indexOf('/') > 0 ? Number(String(c).split('/')[0]) / Number(String(c).split('/')[1]) : Number(c) || 0;
const modStr = v => { const m = Math.floor((v - 10) / 2); return (m >= 0 ? '+' : '') + m; };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ABN = ['FOR', 'DES', 'COS', 'INT', 'SAG', 'CAR'];
const SECTIONS = [['tr', 'Tratti'], ['az', 'Azioni'], ['bo', 'Azioni bonus'], ['re', 'Reazioni'], ['le', 'Azioni leggendarie']];

const B = { srd: [], custom: [], imgs: {}, list: [], loaded: false, loading: null, sel: null };
const uid = () => S.user.uid;
const cref = id => doc(db, 'users', uid(), 'creatures', id);

/* ---------- caricamento ---------- */
export function loadBest() {
  if (B.loaded) return Promise.resolve(B);
  if (B.loading) return B.loading;
  $('bestLoad').textContent = 'Caricamento del bestiario…';
  B.loading = (async () => {
    const [srd, cus, imgs] = await Promise.all([
      fetch('data/bestiario_it.json').then(r => { if (!r.ok) throw new Error('bestiario_it.json non trovato'); return r.json(); }),
      getDocs(collection(db, 'users', uid(), 'creatures')),
      getDocs(collection(db, 'users', uid(), 'creatureImgs')),
    ]);
    B.srd = srd;
    B.custom = cus.docs.map(d => Object.assign({}, d.data(), { id: d.id, custom: true }));
    B.imgs = Object.fromEntries(imgs.docs.map(d => [d.id, d.data()]));
    rebuild();
    B.loaded = true;
    $('bestLoad').hidden = true; $('bestUi').hidden = false;
    renderList();
    return B;
  })().catch(er => { B.loading = null; $('bestLoad').textContent = 'Errore: ' + errMsg(er); throw er; });
  return B.loading;
}
function rebuild() {
  B.custom.sort((a, b) => a.n.localeCompare(b.n));
  B.list = B.custom.concat(B.srd);
  const types = [...new Set(B.list.map(m => m.t).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const cur = $('bType').value;
  $('bType').innerHTML = '<option value="">Tutti i tipi</option>' + types.map(t => '<option>' + esc(t) + '</option>').join('');
  $('bType').value = types.includes(cur) ? cur : '';
  if (!$('bCr').options.length || $('bCr').options.length < 2)
    $('bCr').innerHTML = '<option value="">Qualsiasi GS</option>' + CR_LIST.map(c => '<option value="' + c + '">GS fino a ' + c + '</option>').join('');
}
export const findMon = id => B.list.find(m => m.id === id);

/* ---------- elenco e anteprima ---------- */
function renderList() {
  if (!B.loaded) return;
  const q = norm($('bSearch').value.trim()), ty = $('bType').value, cr = $('bCr').value;
  const max = cr === '' ? Infinity : crNum(cr);
  const res = B.list.filter(m => (!q || norm(m.n).includes(q) || norm(m.en).includes(q)) && (!ty || m.t === ty) && crNum(m.cr) <= max);
  const box = $('bList'); box.innerHTML = '';
  res.slice(0, 400).forEach(m => {
    const d = document.createElement('div');
    d.className = 'bitem' + (B.sel === m.id ? ' sel' : '');
    d.innerHTML = '<span class="nn"></span>' + (m.custom ? '<span class="p">personale</span>' : '') + (B.imgs[m.id] ? '<span class="pi" title="Ha un\'immagine per il tipo">' + ic('immagine') + '</span>' : '') + '<span class="m"></span>';
    d.querySelector('.nn').textContent = m.n;
    d.querySelector('.m').textContent = (m.t || '') + ' · GS ' + m.cr;
    d.onclick = () => { B.sel = m.id; renderList(); renderPrev(); };
    box.appendChild(d);
  });
  if (!res.length) box.innerHTML = '<div class="small muted">Nessuna creatura trovata.</div>';
  $('bCount').textContent = res.length + (res.length === 1 ? ' creatura' : ' creature') + (res.length > 400 ? ' (ne mostro 400: affina la ricerca)' : '');
}
['bSearch', 'bType', 'bCr'].forEach(id => $(id).addEventListener('input', renderList));

function renderPrev() {
  const m = findMon(B.sel), box = $('bPrev');
  if (!m) { box.innerHTML = ''; return; }
  box.innerHTML =
    '<div class="bAddBox">' +
    '<div class="bAddGrid"><label class="bfl">Quantità<input type="number" id="bQty" value="1" min="1" max="20"></label>' +
    '<label class="bfl">Punti ferita<select id="bHp"><option value="avg">Medi (' + esc(m.pf) + ')</option><option value="roll">Tirati (' + esc(m.dv || '—') + ')</option></select></label></div>' +
    '<div class="bChecks"><label class="bchk"><input type="checkbox" id="bHid" checked> Nascoste ai giocatori</label></div>' +
    '<div class="bBtns"><button class="btn pri" id="bAdd" title="Mette le pedine sulla mappa, al centro della vista">▶ Sulla mappa</button>' +
    '<button class="btn" id="bLib" title="Aggiunge la creatura alla libreria della scheda Pedine: poi la trascini sulla mappa quante volte vuoi">＋ Nella libreria</button></div></div>' +
    '<div class="bEditRow">' + (m.custom
      ? '<button class="btn small" id="bEdit">' + ic('modifica') + ' Modifica</button><button class="btn small danger" id="bDel">Elimina</button>'
      : '<button class="btn small" id="bDup">Duplica e modifica</button>') + '</div>' +
    '<p class="small muted">I tiri dalla scheda qui sotto sono segreti (li vedi solo tu).</p>' +
    statblockHTML(m, m.n);
  $('bAdd').onclick = () => createNow(m, Number($('bQty').value) || 1, $('bHp').value === 'roll', $('bHid').checked);
  $('bLib').onclick = () => toLibrary(m, $('bHp').value === 'roll', $('bHid').checked);
  if (m.custom) {
    $('bEdit').onclick = () => openCustomForm(m);
    $('bDel').onclick = async e => {
      if (!confirmInline(e.currentTarget)) return;
      try {
        await deleteDoc(cref(m.id));
        B.custom = B.custom.filter(x => x.id !== m.id); rebuild(); B.sel = null; renderList(); renderPrev();
        toast('Creatura eliminata');
      } catch (er) { toast(errMsg(er), true); }
    };
  } else $('bDup').onclick = () => openCustomForm(Object.assign(JSON.parse(JSON.stringify(m)), { id: '', n: m.n + ' (variante)', custom: false, from: m.id }));
}

/* ---------- scheda della creatura ---------- */
// Rende cliccabili: bonus per colpire, dadi dei danni, iniziativa, caratteristiche, tiri salvezza e abilità.
const dice = s => s.replace(/\s/g, '').replace(/−/g, '-');
function linkify(text, label) {
  let s = esc(text);
  s = s.replace(/(Tiro per Colpire[^:]*: )([+−-]\d+)/g, (m0, a, b) =>
    a + '<button class="rb" data-f="1d20' + dice(b) + '" data-l="' + esc(label) + ' (colpire)">' + b + '</button>');
  s = s.replace(/(\d+) \((\d+d\d+(?: [+−-] \d+)?)\)/g, (m0, avg, dc) =>
    avg + ' <button class="rb" data-f="' + dice(dc) + '" data-l="' + esc(label) + ' (danni)">(' + dc + ')</button>');
  return s.replace(/\n/g, '<br>');
}
function linkMods(str, who, what) {
  return esc(str).replace(/([A-Za-zÀ-ÿ' ]+?) ([+−-]\d+)/g, (m0, n, v) =>
    n + ' <button class="rb" data-f="1d20' + dice(v) + '" data-l="' + esc(who) + ': ' + esc((what ? what + ' ' : '') + n.trim()) + '">' + v + '</button>');
}
// attacco di un'azione della scheda («Tiro per Colpire …: +5 … 7 (1d8 + 3) danni taglienti»): bonus, danni e tipo
export function attDi(e) {
  const b = String(e.d || '').match(/Tiro per Colpire[^:]*: ([+−-]\d+)/); if (!b) return null;
  const d = String(e.d).match(/\d+ \((\d+d\d+(?: [+−-] \d+)?)\)/), t = String(e.d).match(/danni (\w+)/i);
  return { arma: String(e.n).replace(/\s*\(.*\)$/, '').slice(0, 40), bon: Number(dice(b[1])), dmg: d ? dice(d[1]) : '', tipo: t ? t[1] : '' };
}
// att: nella scheda della pedina (Master), accanto a ogni attacco il pulsante ⚔ per attaccare un bersaglio sulla mappa
export function statblockHTML(m, who, att) {
  const L = [];
  const ini = m.ini !== undefined ? m.ini : Math.floor(((m.ab || [10, 10])[1] - 10) / 2);
  const iniS = (ini >= 0 ? '+' : '') + ini;
  L.push('<div class="sb"><h2>' + esc(m.n) + (m.custom ? '<span class="tag">personale</span>' : '') + '</h2>');
  L.push('<div class="sub">' + esc([m.sz, m.t].filter(Boolean).join(' ')) + (m.al ? ', ' + esc(m.al) : '') + '</div><hr>');
  L.push('<p><b>CA</b> ' + esc(m.ca) + ' &nbsp; <b>Iniziativa</b> <button class="rb" data-f="1d20' + iniS + '" data-l="' + esc(who) + ': iniziativa">' + iniS + '</button> (' + (10 + ini) + ')</p>');
  L.push('<p><b>PF</b> ' + esc(m.pf) + (m.dv ? ' (<button class="rb" data-f="' + dice(m.dv) + '" data-l="' + esc(who) + ': PF">' + esc(m.dv) + '</button>)' : '') + '</p>');
  if (m.v) L.push('<p><b>Velocità</b> ' + esc(m.v) + '</p>');
  L.push('<div class="abt">' + (m.ab || []).map((v, i) =>
    '<div><small>' + ABN[i] + '</small>' + v + ' <button class="rb" data-f="1d20' + modStr(v) + '" data-l="' + esc(who) + ': prova di ' + ABN[i] + '">' + modStr(v) + '</button></div>').join('') + '</div>');
  if (m.ts) L.push('<p><b>Tiri salvezza</b> ' + linkMods(m.ts, who, 'TS') + '</p>');
  if (m.ab2) L.push('<p><b>Abilità</b> ' + linkMods(m.ab2, who, '') + '</p>');
  if (m.vul) L.push('<p><b>Vulnerabilità</b> ' + esc(m.vul) + '</p>');
  if (m.res) L.push('<p><b>Resistenze</b> ' + esc(m.res) + '</p>');
  if (m.imm || m.ic) L.push('<p><b>Immunità</b> ' + esc([m.imm, m.ic].filter(Boolean).join('; ')) + '</p>');
  if (m.se) L.push('<p><b>Sensi</b> ' + esc(m.se) + '</p>');
  if (m.lg) L.push('<p><b>Lingue</b> ' + esc(m.lg) + '</p>');
  L.push('<p><b>GS</b> ' + esc(m.cr) + (m.xp ? ' (PE ' + Number(m.xp).toLocaleString('it-IT') + (m.bc ? '; BC +' + m.bc : '') + ')' : '') + '</p>');
  SECTIONS.forEach(([k, title]) => {
    if (!m[k] || !m[k].length) return;
    L.push('<h4>' + title + '</h4>');
    m[k].forEach(e => {
      const a = att && attDi(e);
      // un'azione con tiro salvezza (soffio, sguardo, aura…): come dalla barra del Master, prima l'area o i bersagli, poi i TS
      const ts = att && !a && k !== 'tr' && analizza(e, k).tipo === 'ts';
      const bt = a ? '<button class="atkB" title="Attacca: poi tocca il bersaglio sulla mappa" data-a="' + esc(JSON.stringify(a)) + '">' + ic('armi') + ' Attacca</button> '
        : ts ? '<button class="atkB tsB" title="Usa: scegli l\'area o i bersagli sulla mappa, poi i tiri salvezza" data-tsn="' + esc(pulito(e.n)) + '">' + ic('magia') + ' Usa</button> ' : '';
      L.push('<p>' + bt + '<b><i>' + esc(e.n) + '.</i></b> ' + linkify(e.d, who + ' · ' + String(e.n).replace(/\s*\(.*\)$/, '')) + '</p>');
    });
  });
  L.push('</div>');
  return L.join('');
}

// un solo gestore per tutti i pulsanti di tiro (anteprima del bestiario e scheda della pedina)
let sheetSecret = true;                       // i tiri dei mostri partono segreti
let sheetAdv = 0;                             // vantaggio (1) / svantaggio (-1) per il prossimo tiro di d20 della scheda
const conAdv = f => sheetAdv && /^1d20/.test(f) ? (sheetAdv > 0 ? '2d20kh1' : '2d20kl1') + f.slice(4) : f;
const advHTML = () => '<div class="advSeg mbAdv">' + [[1, 'Vantaggio'], [0, 'Normale'], [-1, 'Svantaggio']].map(([v, l]) =>
  '<button type="button" data-madv="' + v + '"' + (sheetAdv === v ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>';
function usaAdv() { const a = sheetAdv; if (a) { sheetAdv = 0; const b = mbWin.querySelector('.mbAdv'); if (b) b.outerHTML = advHTML(); } return a; }
let sheetTok = null;                          // pedina della scheda aperta
document.addEventListener('click', e => {
  const at = e.target.closest && e.target.closest('#mbWin .sb .atkB:not(.tsB)');
  if (at && isGm() && sheetTok && hooks.attacca) { try { hooks.attacca(sheetTok.id, Object.assign(JSON.parse(at.dataset.a), { adv: usaAdv() }), true); } catch (er) { /* niente */ } return; }
  const tb = e.target.closest && e.target.closest('#mbWin .sb .tsB');
  if (tb && isGm() && sheetTok && hooks.tsDallaScheda) { hooks.tsDallaScheda(sheetTok.id, tb.dataset.tsn); return; }
  const ma = e.target.closest && e.target.closest('#mbWin [data-madv]');
  if (ma) { sheetAdv = Number(ma.dataset.madv) || 0; ma.parentNode.outerHTML = advHTML(); return; }
  const b = e.target.closest && e.target.closest('.sb .rb');
  if (!b || !isGm()) return;
  const inSheet = !!b.closest('#mbWin');
  const secret = inSheet ? sheetSecret : true;
  let label = b.dataset.l;
  // tiro visibile a tutti di una creatura con il nome nascosto: nell'etichetta niente nome
  if (!secret && inSheet && sheetTok && nameHidden(sheetTok) && sheetTok.name && label.startsWith(sheetTok.name)) label = 'Creatura' + label.slice(sheetTok.name.length);
  // vantaggio/svantaggio della scheda della pedina: vale per il prossimo d20, poi torna normale
  const f = inSheet && /^1d20/.test(b.dataset.f) ? conAdv(b.dataset.f) : b.dataset.f;
  if (f !== b.dataset.f) usaAdv();
  roll(f, label.slice(0, 40), secret);   // il risultato compare nel riquadro in basso
});

/* ---------- finestra (scheda e modulo) ---------- */
function openModal(html) { $('modalBody').innerHTML = html; $('modal').hidden = false; }
export function closeModal() { $('modal').hidden = true; $('modalBody').innerHTML = ''; }
$('modalClose').onclick = closeModal;
$('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden) closeModal(); });

/* ---------- scheda della creatura: finestra spostabile (si gioca sulla mappa con la scheda aperta) ---------- */
// Segue la pedina scelta: selezionando un'altra creatura del bestiario la scheda cambia da sola.
const mbWin = $('mbWin');
const MB_POS = 'tv_mbpos_' + tid, MB_SIZE = 'tv_mbsize_' + tid;
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* niente */ } };
async function openSheet(t) {
  try { await loadBest(); } catch (er) { return; }
  const m = findMon(t.mon);
  if (!m) return toast('Creatura non trovata nel bestiario (forse una creatura personale eliminata)', true);
  const first = mbWin.hidden;
  sheetTok = t;
  const sc = !first && mbWin.dataset.tok === t.id ? (mbWin.querySelector('.mbBody') || {}).scrollTop || 0 : 0;
  mbWin.dataset.tok = t.id;
  mbWin.innerHTML = '<div class="mbHead"><b class="mbName"></b><span class="small mbHp"></span><span class="shGrow"></span>' +
    '<label class="small" style="min-width:0"><input type="checkbox" id="mbSecret"' + (sheetSecret ? ' checked' : '') + '> ' + ic('lucchetto') + ' Tiri segreti</label>' +
    '<button class="cbIcon" id="mbX" title="Chiudi">✕</button></div><div class="mbBody">' + advHTML() + statblockHTML(m, t.name, true) + '</div>';
  mbHead();
  mbWin.hidden = false;
  if (first) mbPlace();
  mbWin.querySelector('.mbBody').scrollTop = sc;
  mbWin.querySelector('#mbX').onclick = closeSheet;
  mbWin.querySelector('#mbSecret').onchange = e => { sheetSecret = e.target.checked; };
  mbDrag(mbWin.querySelector('.mbHead'));
}
// nome, PF e CA sempre aggiornati (la pedina cambia mentre la scheda è aperta)
function mbHead() {
  const t = sheetTok && S.tokens.find(x => x.id === sheetTok.id);
  if (!t) return;
  sheetTok = t;
  mbWin.querySelector('.mbName').textContent = t.name;
  mbWin.querySelector('.mbHp').textContent = 'PF ' + (t.hp ?? '?') + '/' + (t.maxHp ?? '?') + (t.ca !== undefined && t.ca !== '' ? ' · CA ' + t.ca : '');
}
export function closeSheet() { mbWin.hidden = true; mbWin.innerHTML = ''; delete mbWin.dataset.tok; sheetTok = null; }
on('pedine', () => {
  if (mbWin.hidden || !sheetTok) return;
  if (!S.tokens.some(x => x.id === sheetTok.id)) return closeSheet();     // pedina eliminata (o cambio di scena)
  mbHead();
});
on('selezione', () => {
  if (mbWin.hidden || !S.selected || S.selected === mbWin.dataset.tok) return;
  const t = S.tokens.find(x => x.id === S.selected);
  if (t && t.mon) openSheet(t);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !mbWin.hidden && $('modal').hidden && !mbWin.contains(document.activeElement)) closeSheet(); });
// sul telefono la scheda è centrata e occupa lo schermo (la mette il CSS): niente posizione salvata né trascinamento
function mbPlace() {
  if (phone()) return;
  const z = lsGet(MB_SIZE);
  if (z) { mbWin.style.width = z.w + 'px'; mbWin.style.height = z.h + 'px'; }
  const p = lsGet(MB_POS), r = mbWin.getBoundingClientRect();
  const x = p ? p.x : Math.max(10, window.innerWidth - r.width - 400), y = p ? p.y : 70;
  mbWin.style.left = Math.max(0, Math.min(x, window.innerWidth - Math.min(r.width, 200))) + 'px';
  mbWin.style.top = Math.max(0, Math.min(y, window.innerHeight - 60)) + 'px';
}
window.addEventListener('resize', () => { if (!mbWin.hidden) mbPlace(); });
new ResizeObserver(() => { if (!mbWin.hidden && mbWin.offsetWidth && !phone()) lsSet(MB_SIZE, { w: mbWin.offsetWidth, h: mbWin.offsetHeight }); }).observe(mbWin);
function mbDrag(h) {
  h.onpointerdown = e => {
    if (phone() || e.target.closest('button,input,label')) return;
    e.preventDefault();
    const r = mbWin.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = ev => { mbWin.style.left = Math.max(0, Math.min(ev.clientX - ox, window.innerWidth - 120)) + 'px'; mbWin.style.top = Math.max(0, Math.min(ev.clientY - oy, window.innerHeight - 40)) + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); lsSet(MB_POS, { x: parseInt(mbWin.style.left), y: parseInt(mbWin.style.top) }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
}
hooks.openSheet = openSheet;

/* ---------- creare le pedine delle creature ---------- */
// ▶ Sulla mappa: le pedine vanno subito sulla mappa, al centro della vista (numerate dopo quelle con lo stesso nome)
async function createNow(m, qty, rolled, hidden) {
  qty = Math.max(1, Math.min(20, Math.round(qty)));
  const sz = Math.max(1, Math.min(4, m.c || SIZE_CELLS[m.sz] || 1)), img = B.imgs[m.id];
  const names = nextNames(String(m.n).slice(0, 34) || 'Creatura', qty), spots = freeCells(qty, sz);
  const list = names.map((name, i) => {
    const hp = (rolled && rollHd(m.dv)) || Number(m.pf) || 1;
    const t = { name, color: '', x: spots[i].x, y: spots[i].y, size: sz, owner: '', hp, maxHp: hp, ca: Number(m.ca) || 0, mon: m.id, bars: [], hidden, scene: S.scene };
    const m3 = modelloPer(m); if (m3) t.m3 = m3;                      // creatura 3D animata, se c'è un modello adatto
    t.ara = armaPer(m);                                                // l'arma in mano in 3D, dalle sue azioni
    const sv = String(m.se || '').match(/scurovisione (\d+(?:,\d+)?) m/i); if (sv) t.scuro = Math.min(72, parseFloat(sv[1].replace(',', '.')));   // per la luce e per «attaccare chi non vedi»
    if (img) { t.img = img.img; t.imgPath = img.imgPath; }
    return t;
  });
  try {
    await hooks.createTokens(list);
    toast((qty > 1 ? qty + ' pedine' : 'Pedina') + ' sulla mappa, al centro della vista' + (hidden ? ' (nascoste ai giocatori)' : ''));
  } catch (er) { toast(errMsg(er), true); }
}
// ＋ Nella libreria: un modello da cui creare copie (con «Tirati» i PF di ogni copia si tirano con i dadi vita)
async function toLibrary(m, rolled, hidden) {
  const img = B.imgs[m.id], e = { name: String(m.n).slice(0, 34) || 'Creatura', size: Math.max(1, Math.min(4, m.c || SIZE_CELLS[m.sz] || 1)),
    ca: Number(m.ca) || 0, maxHp: Number(m.pf) || 1, hd: rolled && m.dv ? m.dv : '', mon: m.id, hidden };
  if (modelloPer(m)) e.m3 = modelloPer(m);
  e.ara = armaPer(m);
  if (img) { e.img = img.img; e.imgPath = img.imgPath; }
  try { await hooks.libAdd(e); } catch (er) { toast(errMsg(er), true); }
}

/* ---------- immagine per tipo di creatura ---------- */
export async function setTypeImage(mon, up) {
  await loadBest();
  await setDoc(doc(db, 'users', uid(), 'creatureImgs', mon), up);
  const old = B.imgs[mon]; B.imgs[mon] = up;
  renderList();
  return old;
}
hooks.setTypeImage = setTypeImage;

/* ---------- creature personalizzate ---------- */
const entriesToText = arr => (arr || []).map(e => e.n + '\n' + e.d).join('\n\n');
const textToEntries = txt => String(txt || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).slice(0, 30).map(b => {
  const i = b.indexOf('\n');
  return i < 0 ? { n: b.slice(0, 80), d: '' } : { n: b.slice(0, i).trim().slice(0, 80), d: b.slice(i + 1).trim().slice(0, 3000) };
});
function openCustomForm(m) {
  m = m || { n: '', sz: 'Media', t: 'Umanoide', al: 'Neutrale', ca: 12, pf: 10, dv: '3d8', v: '9 m', ab: [10, 10, 10, 10, 10, 10], cr: '1', se: 'Percezione passiva 10', lg: 'Comune' };
  const f = (lab, id, val, type) => '<label>' + lab + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + esc(val === undefined ? '' : val) + '">';
  openModal('<h3 style="margin-top:0">' + (m.custom ? 'Modifica creatura' : 'Nuova creatura personalizzata') + '</h3><div class="cf">' +
    f('Nome', 'cfN', m.n) +
    '<div class="row"><div style="flex:1"><label>Taglia</label><select id="cfSz">' + Object.keys(SIZE_CELLS).map(s => '<option' + (s === m.sz ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div>' +
    '<div style="flex:1">' + f('Tipo', 'cfT', m.t) + '</div><div style="flex:1">' + f('Allineamento', 'cfAl', m.al) + '</div></div>' +
    '<div class="row"><div style="flex:1">' + f('CA', 'cfCa', m.ca, 'number') + '</div><div style="flex:1">' + f('PF', 'cfPf', m.pf, 'number') + '</div>' +
    '<div style="flex:1">' + f('Dadi vita', 'cfDv', m.dv) + '</div><div style="flex:1">' + f('GS', 'cfCr', m.cr) + '</div></div>' +
    f('Velocità', 'cfV', m.v) +
    '<label>Caratteristiche</label><div class="g6">' + ABN.map((a, i) => '<div><span class="small">' + a + '</span><input type="number" id="cfAb' + i + '" value="' + ((m.ab || [])[i] || 10) + '"></div>').join('') + '</div>' +
    f('Tiri salvezza (es. Des +5, Sag +3)', 'cfTs', m.ts) + f('Abilità (es. Furtività +6)', 'cfSk', m.ab2) +
    f('Vulnerabilità', 'cfVul', m.vul) + f('Resistenze', 'cfRes', m.res) + f('Immunità ai danni', 'cfImm', m.imm) + f('Immunità alle condizioni', 'cfIc', m.ic) +
    f('Sensi', 'cfSe', m.se) + f('Lingue', 'cfLg', m.lg) +
    '<p class="small muted">Tratti e azioni: una voce per blocco, separate da una riga vuota. Prima riga = nome, righe successive = descrizione. ' +
    'Scrivi gli attacchi come «Tiro per Colpire in Mischia: +5, portata 1,5 m. Colpito: 7 (1d8 + 3) danni taglienti.» per avere i tiri cliccabili.</p>' +
    SECTIONS.map(([k, lab]) => '<label>' + lab + '</label><textarea id="cf_' + k + '" rows="' + (k === 'az' ? 7 : 3) + '">' + esc(entriesToText(m[k])) + '</textarea>').join('') +
    '<div class="row" style="margin-top:10px"><button class="btn" id="cfCancel" style="flex:1">Annulla</button><button class="btn pri" id="cfSave" style="flex:1">Salva nel bestiario</button></div></div>');
  $('cfCancel').onclick = closeModal;
  $('cfSave').onclick = async () => {
    const v = id => $(id).value.trim();
    const sz = $('cfSz').value, ab = ABN.map((_, i) => Math.max(1, Math.min(30, Number($('cfAb' + i).value) || 10)));
    const c = {
      n: v('cfN').slice(0, 60), en: String(m.en || '').slice(0, 60), sz, c: SIZE_CELLS[sz] || 1, t: v('cfT').slice(0, 60), al: v('cfAl').slice(0, 60),
      ca: Number(v('cfCa')) || 10, pf: Math.max(1, Number(v('cfPf')) || 1), dv: v('cfDv').slice(0, 30), v: v('cfV').slice(0, 120), ab, ini: Math.floor((ab[1] - 10) / 2),
      cr: v('cfCr').slice(0, 5) || '0', se: v('cfSe').slice(0, 200), lg: v('cfLg').slice(0, 200), updatedAt: Date.now(),
    };
    [['cfTs', 'ts'], ['cfSk', 'ab2'], ['cfVul', 'vul'], ['cfRes', 'res'], ['cfImm', 'imm'], ['cfIc', 'ic']].forEach(([id, k]) => { if (v(id)) c[k] = v(id).slice(0, 300); });
    SECTIONS.forEach(([k]) => { const e = textToEntries($('cf_' + k).value); if (e.length) c[k] = e; });
    if (!c.n) return toast('Serve almeno il nome', true);
    const id = m.custom ? m.id : 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try {
      await setDoc(cref(id), c);
      const saved = Object.assign({}, c, { id, custom: true });
      B.custom = B.custom.filter(x => x.id !== id).concat(saved); rebuild();
      B.sel = id; closeModal();
      $('bSearch').value = ''; renderList(); renderPrev();
      toast('Creatura salvata nel bestiario ✔');
    } catch (er) { toast(errMsg(er), true); }
  };
}
$('bNew').onclick = () => openCustomForm(null);
// il bestiario si carica la prima volta che si apre la scheda
document.querySelector('.tab[data-pane="pBest"]').addEventListener('click', () => { if (isGm()) loadBest().catch(() => {}); });
