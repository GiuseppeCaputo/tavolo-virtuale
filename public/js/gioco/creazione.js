// Creazione guidata del personaggio (regole 2024, SRD 5.2.1): 8 passi — classe, background, specie, caratteristiche,
// competenze, equipaggiamento, incantesimi, dettagli e verifica. Ogni passo propone solo scelte valide e segnala in
// giallo quello che manca; il riepilogo a destra si ricalcola a ogni scelta con le stesse regole della scheda
// (regole.js). Le scelte restano in una bozza (in questo browser) e vanno nella scheda solo con «Crea il personaggio».
// Specie, background e talenti che non sono nell'SRD si aggiungono a mano: restano nell'account (users/{uid}/origini).
import { db, collection, getDocs, doc, setDoc, deleteDoc } from '../firebase.js';
import { S, toast, esc, errMsg } from './stato.js';
import * as R from './regole.js';
import { W, touch, render, autoPresets } from './scheda.js';
import { catalogoIncantesimi, fromCatalog } from './incantesimi.js';
import { oggettiDa, fromWeapon, loadEquip, ARM_MODE } from './equipaggiamento.js';

const D = { srd: null, miei: [], inc: [] };            // dati: origini SRD, aggiunte a mano, catalogo incantesimi
let G = null, box = null;                                  // bozza e finestra
const PASSI = ['Classe', 'Background', 'Specie', 'Caratteristiche', 'Competenze', 'Equipaggiamento', 'Incantesimi', 'Dettagli e verifica'];
const STD = [15, 14, 13, 12, 10, 8], COSTO = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const ALL = ['Legale buono', 'Neutrale buono', 'Caotico buono', 'Legale neutrale', 'Neutrale', 'Caotico neutrale', 'Legale malvagio', 'Neutrale malvagio', 'Caotico malvagio'];
const LINGUE = ['Comune dei segni', 'Draconico', 'Elfico', 'Gigante', 'Gnomesco', 'Goblin', 'Halfling', 'Nanico', 'Orchesco'];
const SKN = Object.fromEntries(R.SKILLS.map(([k, n]) => [k, n]));
const AB = R.ABIL.map(a => a[0]);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const kBozza = () => 'tv_crea_' + (W.char ? W.char.c : W.id || 'x');

/* ---------- dati ---------- */
async function carica() {
  if (!D.srd) D.srd = await fetch('data/origini_it.json').then(r => { if (!r.ok) throw new Error('origini_it.json non trovato'); return r.json(); });
  D.inc = await catalogoIncantesimi();
  if (!D.eqArmi) D.eqArmi = await fetch('data/equipaggiamento_it.json').then(r => r.json()).then(j => j.armi).catch(() => []);
  loadEquip();
  try {
    D.miei = (await getDocs(collection(db, 'users', S.user.uid, 'origini'))).docs.map(d => Object.assign({ id: d.id, mio: true }, d.data()))
      .map(x => (x.tipo === 'background' ? Object.assign(x, { eq: (x.eq || []).map(n => [n, 1]) }) : x));
  } catch (e) { D.miei = []; }
}
const specie = () => D.srd.specie.concat(D.miei.filter(x => x.tipo === 'specie'));
const backgrounds = () => D.srd.background.concat(D.miei.filter(x => x.tipo === 'background'));
const talenti = () => D.srd.talenti.concat(D.miei.filter(x => x.tipo === 'talento'));
const cl = () => G.classe ? D.srd.classi[G.classe] : null;
const bg = () => backgrounds().find(b => b.n === G.bg) || null;
const sp = () => specie().find(b => b.n === G.specie) || null;
const tal = n => talenti().find(t => t.n === n) || null;
const scelta = (lista, n) => (lista.opz || []).find(o => o[0] === n) || null;
// talenti d'origine del personaggio: quello del background e, per l'umano, quello a scelta
const talentiPg = () => [bg() && bg().talento, sp() && sp().talento && G.talSp].filter(Boolean).map(tal).filter(Boolean);

/* ---------- apertura e bozza ---------- */
export async function apriCreazione() {
  if (!W.s) return;
  try { await carica(); } catch (e) { return toast('Dati della creazione non disponibili: ' + e.message, true); }
  try { G = JSON.parse(localStorage.getItem(kBozza()) || 'null'); } catch (e) { G = null; }
  if (!G || G.v !== 1) G = nuovaBozza();
  box = document.getElementById('crWin');
  if (!box) { box = document.createElement('div'); box.id = 'crWin'; box.setAttribute('role', 'dialog'); document.body.appendChild(box); box.addEventListener('click', clic); box.addEventListener('change', cambia); box.addEventListener('input', scrive); }
  box.hidden = false; disegna();
}
function nuovaBozza() {
  const c = (W.s.classes || [])[0] || {};
  return { v: 1, passo: 0, classe: R.classInfo(c.n) ? Object.keys(R.CLASSES).find(k => R.CLASSES[k] === R.classInfo(c.n)) : '', sc: {}, bg: '', bgMode: '21', piu2: '', piu1: '', gioco: '',
    specie: '', spSc: '', spAb: 'car', taglia: '', talSp: '', metodo: 'std', base: {}, tiri: [], sk: [], skSp: [], skTal: [], maestria: [], padr: [],
    eqC: 0, eqB: 'A', trucchetti: [], prep: [], libro: [], ini: { lista: '', ab: 'sag', tr: [], inc: '' }, nome: W.s.nome || '', all: '', lingue: [], aspetto: '' };
}
const salvaBozza = () => { try { localStorage.setItem(kBozza(), JSON.stringify(G)); } catch (e) { /* niente */ } };
function chiudi() { if (box) box.hidden = true; salvaBozza(); }

/* ---------- regole della bozza ---------- */
// punteggi di base (prima del background) secondo il metodo scelto
function base() {
  const o = {};
  AB.forEach(a => { o[a] = G.metodo === 'punti' ? (num(G.base[a]) || 8) : G.base[a] === undefined || G.base[a] === '' ? null : num(G.base[a]); });
  return o;
}
function bonusBg() {
  const b = bg(), o = {}; if (!b) return o;
  if (G.bgMode === '111') b.car.forEach(a => { o[a] = 1; });
  else { if (G.piu2) o[G.piu2] = 2; if (G.piu1) o[G.piu1] = (o[G.piu1] || 0) + 1; }
  return o;
}
const punteggi = () => { const b = base(), x = bonusBg(), o = {}; AB.forEach(a => { o[a] = b[a] === null ? null : Math.min(20, b[a] + (x[a] || 0)); }); return o; };
const puntiSpesi = () => AB.reduce((t, a) => t + (COSTO[num(G.base[a]) || 8] || 0), 0);
const valoriDisponibili = () => G.metodo === 'tiri' ? G.tiri.slice() : STD.slice();
// abilità già date da background, specie e talenti (non si ripetono tra quelle della classe)
const skFisse = () => (bg() ? bg().sk || [] : []);
const skTutte = () => [...new Set([].concat(skFisse(), G.sk, G.skSp, G.skTal))];
const opzClasse = () => { const c = cl(); return c ? (c.scelte || []).map(s => scelta(s, G.sc[s.n])).filter(Boolean) : []; };
const extraTrucchetti = () => opzClasse().reduce((t, o) => t + num((o[2] || {}).trucchetti), 0);
const nTrucchetti = () => { const c = cl(); return c && c.trucchetti ? c.trucchetti[0] + extraTrucchetti() : 0; };
const nPrep = () => { const c = cl(); return c && c.prep ? c.prep[0] : 0; };
const nLibro = () => (G.classe === 'Mago' ? 2 : 0);          // il libro del mago ha 6 incantesimi: i 4 preparati più 2
const iniziato = () => talentiPg().some(t => t.magia);
const listaIniziato = () => { const b = bg(); return b && b.talento && tal(b.talento) && tal(b.talento).magia && b.lista ? b.lista : G.ini.lista; };
const nAbile = () => talentiPg().reduce((t, x) => t + num(x.sk), 0);
const spSceltaDati = () => { const s = sp(); const o = s && s.scelta ? scelta(s.scelta, G.spSc) : null; return o && o[2] ? o[2] : {}; };
const incantesimo = n => D.inc.find(c => c.n.toLowerCase() === String(n || '').toLowerCase()) || null;
const daLista = (lista, lv) => D.inc.filter(c => c.cl.includes(lista) && c.lv === lv).sort((a, b) => a.n.localeCompare(b.n, 'it'));

// problemi di un passo (vuoto = va bene)
function problemi(i) {
  const c = cl(), b = bg(), s = sp(), out = [];
  if (i === 0) {
    if (!c) out.push('Scegli una classe');
    else (c.scelte || []).forEach(x => { if (!G.sc[x.n]) out.push('Scegli: ' + x.n); });
  } else if (i === 1) {
    if (!b) out.push('Scegli un background');
    else if (G.bgMode === '21') {
      if (!G.piu2 || !G.piu1) out.push('Scegli a quale caratteristica dare +2 e a quale +1');
      else if (G.piu2 === G.piu1) out.push('+2 e +1 vanno a due caratteristiche diverse');
      else if (![G.piu2, G.piu1].every(a => b.car.includes(a))) out.push('Il ' + b.n + ' dà bonus solo a ' + b.car.map(a => R.ABIL_NAME[a]).join(', '));
    }
    if (b && /gioco a scelta/i.test(b.str || '') && !G.gioco.trim()) out.push('Scrivi il gioco in cui hai competenza');
  } else if (i === 2) {
    if (!s) out.push('Scegli una specie');
    else {
      if (s.scelta && !G.spSc) out.push('Scegli: ' + s.scelta.n);
      if ((s.taglia || []).length > 1 && !G.taglia) out.push('Scegli la taglia');
      if (s.talento && !G.talSp) out.push('Scegli il talento Origini');
    }
  } else if (i === 3) {
    const bs = base();
    if (AB.some(a => bs[a] === null)) out.push('Assegna un valore a tutte e sei le caratteristiche');
    if (G.metodo === 'punti' && puntiSpesi() > 27) out.push('Hai speso ' + puntiSpesi() + ' punti su 27');
    if (G.metodo !== 'punti') {
      const usati = AB.map(a => bs[a]).filter(v => v !== null), disp = valoriDisponibili();
      const ok = usati.every(v => { const j = disp.indexOf(v); if (j < 0) return false; disp.splice(j, 1); return true; });
      if (!ok) out.push('Ogni valore si usa una volta sola');
      if (G.metodo === 'tiri' && G.tiri.length < 6) out.push('Tira i sei punteggi');
    }
  } else if (i === 4) {
    if (c && G.sk.length !== c.skN) out.push('Scegli ' + c.skN + ' abilità della classe (' + G.sk.length + ' scelte)');
    if (G.sk.some(k => skFisse().includes(k))) out.push('Un\'abilità della classe è già data dal background: scegline un\'altra');
    if (s && s.sk && G.skSp.length !== s.sk.n) out.push('Scegli l\'abilità di ' + s.sk.da);
    if (nAbile() && G.skTal.length !== nAbile()) out.push('Scegli ' + nAbile() + ' abilità del talento Abile');
    if (c && c.maestria && G.maestria.length !== c.maestria) out.push('Scegli ' + c.maestria + ' abilità per la Maestria');
    if (G.maestria.some(k => !skTutte().includes(k))) out.push('La Maestria va su abilità in cui hai competenza');
    if (c && c.master && G.padr.length !== c.master) out.push('Scegli ' + c.master + ' armi per la Padronanza d\'armi');
  } else if (i === 5) {
    if (!c || !b) out.push('Scegli prima classe e background');
  } else if (i === 6) {
    if (nTrucchetti() && G.trucchetti.length !== nTrucchetti()) out.push('Scegli ' + nTrucchetti() + ' trucchetti (' + G.trucchetti.length + ' scelti)');
    if (nPrep() && G.prep.length !== nPrep()) out.push('Scegli ' + nPrep() + ' incantesimi di 1° livello da preparare (' + G.prep.length + ' scelti)');
    if (nLibro() && G.libro.length !== nLibro()) out.push('Scegli altri ' + nLibro() + ' incantesimi per il libro');
    if (iniziato()) {
      if (!listaIniziato()) out.push('Iniziato alla magia: scegli la lista (chierico, druido o mago)');
      if (G.ini.tr.length !== 2) out.push('Iniziato alla magia: scegli 2 trucchetti');
      if (!G.ini.inc) out.push('Iniziato alla magia: scegli l\'incantesimo di 1° livello');
    }
  } else if (i === 7) {
    if (!G.nome.trim()) out.push('Dai un nome al personaggio');
    if (G.lingue.length !== 2) out.push('Scegli 2 lingue oltre al Comune');
  }
  return out;
}
const passoFatto = i => i <= (G.max || 0) && !problemi(i).length;      // fatto: già visto e senza problemi

/* ---------- la bozza diventa una scheda ---------- */
async function costruisci(nome) {
  const s = R.blankSheet(nome || G.nome || 'Personaggio', W.s.owner || ''), c = cl(), b = bg(), e = sp(), dsc = spSceltaDati(), pt = punteggi();
  if (c) {
    const ci = R.classInfo(G.classe);
    s.classes = [{ n: G.classe, sub: '', lv: 1, hd: ci.hd, used: 0 }];
    ci.sv.forEach(a => { s.sv[a] = true; });
    s.spell.ab = ci.ab || '';
    s.prof.armi = [c.armi].concat(opzClasse().map(o => (o[2] || {}).armi).filter(Boolean)).filter(Boolean).join('; ');
    s.prof.arm = [c.arm].concat(opzClasse().map(o => (o[2] || {}).arm).filter(Boolean)).filter(Boolean).join('; ');
  }
  AB.forEach(a => { if (pt[a] !== null) s.ab[a] = pt[a]; });
  skTutte().forEach(k => { s.sk[k] = 1; });
  G.maestria.forEach(k => { s.sk[k] = 2; });
  s.prof.str = [b && (/gioco a scelta/i.test(b.str || '') ? G.gioco : b.str), c && c.str].filter(Boolean).join('; ');
  s.prof.lin = ['Comune'].concat(G.lingue).join(', ');
  if (e) {
    s.specie = e.n; s.size = G.taglia || (e.taglia || ['Media'])[0];
    s.speed = String(dsc.vel || e.vel || 9).replace('.', ',') + ' m';
    s.hp.extra = num(e.pfLv);
  }
  s.hp.extra = num(s.hp.extra) + talentiPg().reduce((t, x) => t + num(x.pf), 0);
  s.bg = b ? b.n : ''; s.all = G.all;
  if (talentiPg().some(t => t.alert)) s.ini.alert = true;
  // privilegi e tratti
  const f = (n, src, d) => s.featList.push({ n, src, d });
  if (c) {
    c.priv.forEach(p => f(p.n, G.classe + ' 1', p.d));
    (c.scelte || []).forEach(x => { const o = scelta(x, G.sc[x.n]); if (o) f(x.n + ': ' + o[0], G.classe + ' 1', o[1]); });
    if (G.padr.length) f('Armi padroneggiate', G.classe + ' 1', G.padr.join(', ') + '.');
  }
  if (e) {
    e.tratti.forEach(t => f(t.n, e.n, t.d));
    const o = e.scelta && scelta(e.scelta, G.spSc); if (o) f(e.scelta.n + ': ' + o[0], e.n, (e.scelta.campo ? 'Tipo di danno: ' : '') + o[1] + '.');
    if (e.mio && e.d) f(e.n, 'specie', e.d);
    (e.res || []).forEach(r => s.res.push({ n: r.n, mx: r.mx, rest: r.rest, u: 0 }));
  }
  talentiPg().forEach(t => f(t.n, 'talento' + (t.mio ? '' : ' Origini'), t.d));
  if (b && b.mio && b.d) f('Background: ' + b.n, 'background', b.d);
  // equipaggiamento: classe e background (A = dotazione, B = monete)
  const lista = [], eqC = c ? c.eq[G.eqC] || c.eq[0] : null;
  if (eqC) { (eqC.items || []).forEach(x => lista.push(x)); s.inv.coins.mo += num(eqC.mo); }
  if (b) { if (G.eqB === 'A') { (b.eq || []).forEach(x => lista.push(x)); s.inv.coins.mo += num(b.mo); } else s.inv.coins.mo += num(b.oro || 50); }
  if (b && /gioco a scelta/i.test(b.str || '') && G.eqB === 'A' && G.gioco.trim()) lista.push([G.gioco.trim(), 1]);
  const eq = await oggettiDa(lista);
  s.inv.items = eq.items;
  eq.armi.forEach(a => s.atk.push(fromWeapon(a)));
  const arm = eq.armature.find(a => a.cat !== 'scudo'), scudo = eq.armature.some(a => a.cat === 'scudo');
  if (arm) Object.assign(s.ac, { mode: ARM_MODE[arm.cat], base: arm.ca, maxDex: arm.max === null ? '' : arm.max, arm: arm.n, furt: arm.furt, forReq: arm.for || 0 });
  else s.ac.mode = c && c.acMode && !(c.acMode === 'monk' && scudo) ? c.acMode : 'none';
  s.ac.shield = scudo;
  s.ac.x = arm ? opzClasse().reduce((t, o) => t + num((o[2] || {}).acx), 0) : 0;
  // incantesimi: classe, specie (sempre preparati), Iniziato alla magia
  const metti = (n, prep, nota) => { const x = incantesimo(n); if (!x || s.spell.list.some(y => y.n === x.n)) return; const v = fromCatalog(x); v.prep = prep; if (nota) v.d = nota + '\n' + v.d; s.spell.list.push(v); };
  G.trucchetti.forEach(n => metti(n, true)); G.prep.forEach(n => metti(n, true)); G.libro.forEach(n => metti(n, false));
  (dsc.inc || []).forEach(n => metti(n, true, '(' + (e ? e.n : 'specie') + ')'));
  if (iniziato()) { G.ini.tr.forEach(n => metti(n, true, '(Iniziato alla magia)')); if (G.ini.inc) metti(G.ini.inc, true, '(Iniziato alla magia: gratis una volta per riposo lungo)'); }
  if (!s.spell.ab && s.spell.list.length) s.spell.ab = (e && e.scelta && e.scelta.ab && (dsc.inc || []).length) ? G.spAb : iniziato() ? G.ini.ab : '';
  s.notes = G.aspetto;
  return s;
}

/* ---------- disegno ---------- */
async function disegna() {
  if (!box || box.hidden) return;
  const p = G.passo; G.max = Math.max(G.max || 0, p);
  let prev = null; try { prev = await costruisci(); } catch (e) { prev = null; }
  const pr = problemi(p);
  box.innerHTML = '<div class="crIn"><div class="crHead"><b>Nuovo personaggio' + (G.nome ? ' · ' + esc(G.nome) : '') + '</b><span class="muted small">Passo ' + (p + 1) + ' di 8</span><button class="cbIcon" data-x title="Chiudi (la bozza resta)">✕</button></div>' +
    '<div class="crBar">' + PASSI.map((_, i) => '<i class="' + (i === p ? 'on' : passoFatto(i) ? 'ok' : '') + '"></i>').join('') + '</div>' +
    '<div class="crCols"><nav class="crPassi">' + PASSI.map((n, i) => '<button data-passo="' + i + '" class="' + (i === p ? 'on' : passoFatto(i) ? 'ok' : '') + '">' + (passoFatto(i) && i !== p ? '✓ ' : i === p ? '→ ' : '') + esc(n) + etichetta(i) + '</button>').join('') + '</nav>' +
    '<section class="crMain"><h3>' + esc(PASSI[p]) + '</h3>' + [pClasse, pBackground, pSpecie, pCar, pComp, pEquip, pInc, pDett][p]() +
    (pr.length ? '<ul class="crPb">' + pr.map(x => '<li>⚠ ' + esc(x) + '</li>').join('') + '</ul>' : '') + '</section>' +
    '<aside class="crRiep">' + riepilogo(prev) + '</aside></div>' +
    '<div class="crFoot"><button class="btn" data-prec' + (p ? '' : ' hidden') + '>Indietro</button><span class="shGrow"></span>' +
    (p < 7 ? '<button class="btn pri" data-succ>Avanti</button>' : '<button class="btn pri" data-crea>Crea il personaggio</button>') + '</div></div>';
}
const etichetta = i => { const v = [G.classe, G.bg, G.specie][i]; return v ? '<span class="muted">: ' + esc(v) + '</span>' : ''; };
function riepilogo(s) {
  if (!s) return '';
  const c = cl(), mods = AB.map(a => '<span>' + R.ABIL.find(x => x[0] === a)[2] + ' <b>' + s.ab[a] + '</b> (' + R.fmt(R.mod(s, a)) + ')</span>').join('');
  const sv = AB.filter(a => s.sv[a]).map(a => R.ABIL_NAME[a]).join(', ');
  const sc = s.specie ? (sp().scuro || 0) : 0, scuro = Math.max(sc, num(spSceltaDati().scuro));
  return '<b>Riepilogo</b><div class="crAb">' + mods + '</div>' +
    '<p>PF: <b>' + (c ? R.hpMax(s) : '—') + '</b></p><p>CA: <b>' + R.acValue(s) + '</b>' + (s.ac.arm ? ' <span class="muted">(' + esc(s.ac.arm) + (s.ac.shield ? ', scudo' : '') + ')</span>' : '') + '</p>' +
    '<p>Iniziativa: ' + R.fmt(R.mod(s, 'des') + (s.ini.alert ? R.prof(s) : 0)) + ' · Competenza ' + R.fmt(R.prof(s)) + '</p>' +
    '<p>Velocità: ' + esc(s.speed) + (scuro ? ' · Scurovisione ' + scuro + ' m' : '') + '</p>' +
    (sv ? '<p>TS: ' + esc(sv) + '</p>' : '') +
    (skTutte().length ? '<p>Abilità: ' + skTutte().map(k => esc(SKN[k]) + (G.maestria.includes(k) ? ' ★' : '')).join(', ') + '</p>' : '') +
    (R.spellAb(s) && s.spell.list.length ? '<p>Incantesimi: CD ' + R.spellDC(s) + ', attacco ' + R.fmt(R.spellAtk(s)) + '</p>' : '') +
    (s.inv.coins.mo ? '<p>Monete: ' + s.inv.coins.mo + ' mo</p>' : '') +
    '<p class="muted small">Si aggiorna a ogni scelta</p>';
}
const radio = (nome, val, cur, testo, sub) => '<label class="crOpt' + (val === cur ? ' on' : '') + '"><input type="radio" name="' + nome + '" value="' + esc(val) + '"' + (val === cur ? ' checked' : '') + '><span><b>' + esc(testo) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
const chip = (gruppo, val, on, testo, off) => '<button class="crChip' + (on ? ' on' : '') + (off ? ' off' : '') + '" data-chip="' + gruppo + '" data-v="' + esc(val) + '"' + (off ? ' title="' + esc(off) + '"' : '') + '>' + esc(testo) + '</button>';

function pClasse() {
  const c = cl();
  return '<p class="small muted">La classe decide dado vita, tiri salvezza, competenze ed equipaggiamento.</p><div class="crGrid">' +
    Object.keys(D.srd.classi).map(n => { const x = D.srd.classi[n], ci = R.CLASSES[n];
      return radio('classe', n, G.classe, n, esc(x.prim) + ' · d' + ci.hd + ' · TS ' + ci.sv.map(a => R.ABIL_NAME[a]).join(', ') + (ci.ab ? ' · incantesimi' : '')); }).join('') + '</div>' +
    (c ? '<div class="crBox"><p><b>Competenze</b>: ' + esc([c.armi, c.arm || 'nessuna armatura', c.str].filter(Boolean).join(' · ')) + '</p>' +
      '<p><b>Privilegi di 1° livello</b>: ' + c.priv.map(p => esc(p.n)).join(', ') + '</p>' +
      (c.scelte || []).map(x => '<p><b>' + esc(x.n) + '</b></p><div class="crGrid">' + x.opz.map(o => radio('sc:' + x.n, o[0], G.sc[x.n], o[0], esc(o[1]))).join('') + '</div>').join('') + '</div>' : '');
}
function lista(tipo, elenco, cur, sub) {
  return '<div class="crGrid">' + elenco.map(x => radio(tipo, x.n, cur, x.n + (x.mio ? ' (tuo)' : ''), sub(x) + (x.mio ? ' <a href="#" data-delmio="' + esc(x.id) + '">togli</a>' : ''))).join('') +
    '<button class="crOpt crAdd" data-nuovo="' + tipo + '"><span><b>+ Altro (scrivo io)</b><small>Non è nell\'SRD: aggiungilo a mano, resta nel tuo account</small></span></button></div>' + (G.form === tipo ? formMio(tipo) : '');
}
function pBackground() {
  const b = bg();
  return '<p class="small muted">Il background dà +2/+1 (o +1/+1/+1) a tre caratteristiche, un talento Origini, due abilità e uno strumento.</p>' +
    lista('bg', backgrounds(), G.bg, x => esc((x.car || []).map(a => R.ABIL_NAME[a]).join(', ') + ' · ' + (x.talento || '—') + ' · ' + (x.sk || []).map(k => SKN[k]).join(', '))) +
    (b ? '<div class="crBox"><p><b>Aumenti</b>: ' + radio('bgMode', '21', G.bgMode, '+2 e +1') + radio('bgMode', '111', G.bgMode, '+1 a tutte e tre') + '</p>' +
      (G.bgMode === '21' ? '<p>+2 a ' + b.car.map(a => chip('piu2', a, G.piu2 === a, R.ABIL_NAME[a])).join('') + '</p><p>+1 a ' + b.car.map(a => chip('piu1', a, G.piu1 === a, R.ABIL_NAME[a], G.piu2 === a ? 'Ha già il +2' : '')).join('') + '</p>' : '') +
      (/gioco a scelta/i.test(b.str || '') ? '<p><label>Gioco: <input data-campo="gioco" value="' + esc(G.gioco) + '" placeholder="Dadi, carte, scacchi dei draghi…" maxlength="40"></label></p>' : '') +
      '<p class="small">Talento: <b>' + esc(b.talento || '—') + '</b> · Strumento: ' + esc(b.str || '—') + '</p></div>' : '');
}
function pSpecie() {
  const s = sp();
  return '<p class="small muted">La specie decide taglia, velocità, sensi e tratti speciali.</p>' +
    lista('specie', specie(), G.specie, x => esc((x.taglia || ['Media']).join('/') + ' · ' + String(x.vel || 9).replace('.', ',') + ' m' + (x.scuro ? ' · scurovisione ' + x.scuro + ' m' : ''))) +
    (s ? '<div class="crBox">' + (s.tratti || []).map(t => '<p class="small"><b>' + esc(t.n) + '</b>. ' + esc(t.d) + '</p>').join('') +
      ((s.taglia || []).length > 1 ? '<p><b>Taglia</b> ' + s.taglia.map(t => chip('taglia', t, G.taglia === t, t)).join('') + '</p>' : '') +
      (s.scelta ? '<p><b>' + esc(s.scelta.n) + '</b></p><div class="crGrid">' + s.scelta.opz.map(o => radio('spSc', o[0], G.spSc, o[0], esc(o[1]))).join('') + '</div>' +
        (s.scelta.ab ? '<p>Caratteristica per questi incantesimi ' + ['int', 'sag', 'car'].map(a => chip('spAb', a, G.spAb === a, R.ABIL_NAME[a])).join('') + '</p>' : '') : '') +
      (s.talento ? '<p><b>Talento Origini</b> ' + talenti().map(t => chip('talSp', t.n, G.talSp === t.n, t.n + (t.mio ? ' (tuo)' : ''))).join('') + '</p>' +
        '<p class="small muted">Un talento che non c\'è? <a href="#" data-nuovo="talento">Aggiungilo a mano</a></p>' + (G.form === 'talento' ? formMio('talento') : '') : '') + '</div>' : '');
}
function pCar() {
  const b = base(), x = bonusBg(), c = cl(), disp = valoriDisponibili();
  const sel = a => {
    if (G.metodo === 'punti') return '<span class="crPt"><button class="btn small" data-pt="' + a + ':-1">−</button><b>' + (b[a] || 8) + '</b><button class="btn small" data-pt="' + a + ':1">+</button></span>';
    const usati = AB.filter(k => k !== a).map(k => b[k]).filter(v => v !== null);
    const rest = disp.slice(); usati.forEach(v => { const j = rest.indexOf(v); if (j >= 0) rest.splice(j, 1); });
    const opz = [...new Set(rest.concat(b[a] === null ? [] : [b[a]]))].sort((p, q) => q - p);
    return '<select data-base="' + a + '"><option value="">—</option>' + opz.map(v => '<option' + (v === b[a] ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>';
  };
  return '<p>Metodo ' + [['std', 'Serie standard'], ['punti', 'Acquisto a punti'], ['tiri', 'Tiri 4d6']].map(([k, l]) => chip('metodo', k, G.metodo === k, l)).join('') + '</p>' +
    '<p class="small muted">' + (G.metodo === 'std' ? 'Assegna 15, 14, 13, 12, 10 e 8, uno per caratteristica.' : G.metodo === 'punti' ? 'Ogni caratteristica parte da 8 e arriva al massimo a 15; hai 27 punti (spesi: ' + puntiSpesi() + ').' : 'Tira 4d6 sei volte e tieni i tre dadi più alti; poi assegna i risultati.') +
    (c ? ' Per un ' + esc(G.classe) + ' conta di più: ' + esc(c.prim) + '.' : '') + '</p>' +
    (G.metodo === 'tiri' ? '<p><button class="btn small" data-tira>' + (G.tiri.length ? 'Ritira' : 'Tira i sei punteggi') + '</button> ' + (G.tiri.length ? '<b>' + G.tiri.join(', ') + '</b>' : '') + '</p>' : '') +
    '<table class="crTab"><tr class="muted small"><td>Caratteristica</td><td>Valore</td><td>Background</td><td>Totale</td></tr>' +
    AB.map(a => { const t = b[a] === null ? null : Math.min(20, b[a] + (x[a] || 0)); return '<tr><td>' + R.ABIL_NAME[a] + '</td><td>' + sel(a) + '</td><td class="crPiu">' + (x[a] ? '+' + x[a] : '') + '</td><td><b>' + (t === null ? '—' : t + ' (' + R.fmt(Math.floor((t - 10) / 2)) + ')') + '</b></td></tr>'; }).join('') + '</table>';
}
function pComp() {
  const c = cl(), s = sp(), fisse = skFisse(), tutte = skTutte(), out = [];
  if (fisse.length) out.push('<p>Dal background: <b>' + fisse.map(k => esc(SKN[k])).join(', ') + '</b></p>');
  if (c) out.push('<p><b>Classe</b>: scegli ' + c.skN + ' (' + G.sk.length + ')</p><p>' + c.sk.map(k => chip('sk', k, G.sk.includes(k), SKN[k], fisse.includes(k) ? 'Già dal background' : '')).join('') + '</p>');
  if (s && s.sk) out.push('<p><b>' + esc(s.sk.da) + '</b> (' + esc(s.n) + '): scegli ' + s.sk.n + '</p><p>' + (s.sk.tra || R.SKILLS.map(x => x[0])).map(k => chip('skSp', k, G.skSp.includes(k), SKN[k], tutte.includes(k) && !G.skSp.includes(k) ? 'Ce l\'hai già' : '')).join('') + '</p>');
  if (nAbile()) out.push('<p><b>Abile</b>: scegli ' + nAbile() + '</p><p>' + R.SKILLS.map(x => chip('skTal', x[0], G.skTal.includes(x[0]), x[1], tutte.includes(x[0]) && !G.skTal.includes(x[0]) ? 'Ce l\'hai già' : '')).join('') + '</p>');
  if (c && c.maestria) out.push('<p><b>Maestria</b> (competenza raddoppiata): scegli ' + c.maestria + ' tra le tue abilità</p><p>' + tutte.map(k => chip('maestria', k, G.maestria.includes(k), SKN[k])).join('') + '</p>');
  if (c && c.master) {
    const armi = (D.eqArmi || []).filter(a => G.classe !== 'Barbaro' || a.tipo === 'mischia');
    out.push('<p><b>Padronanza d\'armi</b>: scegli ' + c.master + ' armi</p><p>' + armi.map(a => chip('padr', a.n, G.padr.includes(a.n), a.n + ' (' + a.mast + ')')).join('') + '</p>');
  }
  return out.join('') || '<p class="muted">Niente da scegliere.</p>';
}
function pEquip() {
  const c = cl(), b = bg(), vis = x => (x.items || []).map(([n, q]) => (q > 1 ? q + ' ' : '') + n).concat(x.mo ? [x.mo + ' mo'] : []).join(', ');
  return (c ? '<p><b>' + esc(G.classe) + '</b></p><div class="crGrid">' + c.eq.map((x, i) => radio('eqC', String(i), String(G.eqC), 'Opzione ' + 'ABC'[i], esc(vis(x)))).join('') + '</div>' : '') +
    (b ? '<p><b>' + esc(b.n) + '</b></p><div class="crGrid">' + radio('eqB', 'A', G.eqB, 'Opzione A', esc(vis({ items: b.eq || [], mo: b.mo }))) + radio('eqB', 'B', G.eqB, 'Opzione B', (b.oro || 50) + ' mo') + '</div>' : '') +
    '<p class="small muted">Armi e armatura vanno nello zaino e negli attacchi; la CA si calcola da sola (vedi il riepilogo).</p>';
}
function pInc() {
  const c = cl(), out = [], dsc = spSceltaDati();
  const scegli = (g, lv, lista, n, sel, extra) => '<p><b>' + (lv ? 'Incantesimi di 1° livello' : 'Trucchetti') + '</b>' + extra + ': scegli ' + n + ' (' + sel.length + ')</p><p>' +
    daLista(lista, lv).map(x => chip(g, x.n, sel.includes(x.n), x.n, '')).join('') + '</p>';
  if (c && c.lista) {
    if (nTrucchetti()) out.push(scegli('trucchetti', 0, c.lista, nTrucchetti(), G.trucchetti, ''));
    if (nPrep()) out.push(scegli('prep', 1, c.lista, nPrep(), G.prep, ' preparati'));
    if (nLibro()) out.push('<p><b>Libro degli incantesimi</b>: altri ' + nLibro() + ' di 1° livello (non preparati)</p><p>' + daLista('mago', 1).filter(x => !G.prep.includes(x.n)).map(x => chip('libro', x.n, G.libro.includes(x.n), x.n)).join('') + '</p>');
  }
  if ((dsc.inc || []).length) out.push('<p class="crBox small">Dalla specie, sempre preparati: <b>' + dsc.inc.join(', ') + '</b>' + (dsc.inc3 ? ' (al 3° livello: ' + esc(dsc.inc3) + ', al 5°: ' + esc(dsc.inc5) + ')' : '') + '</p>');
  if (iniziato()) {
    const l = listaIniziato();
    out.push('<div class="crBox"><p><b>Iniziato alla magia</b></p>' + (bg() && bg().lista && tal(bg().talento) && tal(bg().talento).magia ? '<p class="small">Lista: ' + esc(l) + ' (dal background)</p>' : '<p>Lista ' + ['chierico', 'druido', 'mago'].map(k => chip('iniLista', k, G.ini.lista === k, k)).join('') + '</p>') +
      '<p>Caratteristica ' + ['int', 'sag', 'car'].map(a => chip('iniAb', a, G.ini.ab === a, R.ABIL_NAME[a])).join('') + '</p>' +
      (l ? '<p>Trucchetti (2): ' + daLista(l, 0).map(x => chip('iniTr', x.n, G.ini.tr.includes(x.n), x.n)).join('') + '</p><p>1° livello (1): ' + daLista(l, 1).map(x => chip('iniInc', x.n, G.ini.inc === x.n, x.n)).join('') + '</p>' : '') + '</div>');
  }
  return out.join('') || '<p class="muted">Questo personaggio non ha incantesimi da scegliere. Vai avanti.</p>';
}
function pDett() {
  const tutti = PASSI.slice(0, 7).map((n, i) => [n, problemi(i)]).filter(x => x[1].length);
  G.max = 7;
  return '<p><label>Nome <input data-campo="nome" value="' + esc(G.nome) + '" maxlength="40"></label></p>' +
    '<p>Allineamento ' + ALL.map(a => chip('all', a, G.all === a, a)).join('') + '</p>' +
    '<p>Lingue (Comune più 2 a scelta) ' + LINGUE.map(l => chip('lingue', l, G.lingue.includes(l), l)).join('') + '</p>' +
    '<p><label>Aspetto e storia (facoltativo)<textarea data-campo="aspetto" rows="3" maxlength="1500">' + esc(G.aspetto) + '</textarea></label></p>' +
    '<div class="crBox"><b>Verifica</b>' + (tutti.length ? '<ul class="crPb">' + tutti.map(([n, pb]) => '<li><a href="#" data-passo="' + PASSI.indexOf(n) + '">' + esc(n) + '</a>: ' + pb.map(esc).join('; ') + '</li>').join('') + '</ul>' : '<p>✓ Tutti i passi sono a posto.</p>') + '</div>';
}

/* ---------- aggiunte a mano ---------- */
function formMio(tipo) {
  const ab = '<p>' + AB.map(a => '<label class="crChk"><input type="checkbox" data-mcar="' + a + '"> ' + R.ABIL_NAME[a] + '</label>').join('') + '</p>';
  const sk = k => '<select data-m="' + k + '"><option value="">—</option>' + R.SKILLS.map(x => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select>';
  const corpo = tipo === 'specie'
    ? '<p><label>Taglia <select data-m="taglia"><option>Media</option><option>Piccola</option><option value="Media,Piccola">Media o Piccola</option></select></label> <label>Velocità (m) <input data-m="vel" type="number" step="1.5" value="9" style="width:70px"></label> <label>Scurovisione (m) <select data-m="scuro"><option value="0">no</option><option>18</option><option>36</option></select></label></p>' +
      '<p><label>Tratti (uno per riga, «Nome: cosa fa»)<textarea data-m="tratti" rows="4" maxlength="1800"></textarea></label></p>'
    : tipo === 'bg'
      ? '<p>Le tre caratteristiche</p>' + ab + '<p><label>Talento Origini <select data-m="talento">' + talenti().map(t => '<option>' + esc(t.n) + '</option>').join('') + '<option value="__nuovo">Altro (scrivo io)…</option></select></label></p>' +
        '<div class="crNuovoTal" hidden><p class="small muted">Il talento nuovo si salva insieme al background e resta nel tuo account.</p>' + campiTalento('t') + '</div>' +
        '<p>Abilità ' + sk('sk1') + sk('sk2') + '</p><p><label>Strumento <input data-m="str" maxlength="60"></label></p><p><label>Equipaggiamento (A) <input data-m="eq" maxlength="300" placeholder="Pugnale, abiti da viaggiatore…"></label> <label>più mo <input data-m="mo" type="number" value="10" style="width:70px"></label></p>'
      : campiTalento('');
  return '<div class="crBox crForm"><p><b>' + (tipo === 'bg' ? 'Background' : tipo === 'specie' ? 'Specie' : 'Talento') + ' scritto a mano</b></p><p><label>Nome <input data-m="n" maxlength="60"></label></p>' + corpo +
    '<p><button class="btn small pri" data-salvamio="' + tipo + '">Salva</button> <button class="btn small" data-nuovo="">Annulla</button></p></div>';
}
// campi di un talento scritto a mano (pre: '' nel modulo del talento, 't' dentro quello del background)
const campiTalento = pre => (pre ? '<p><label>Nome del talento <input data-m="' + pre + 'n" maxlength="60"></label></p>' : '') +
  '<p><label>Cosa fa<textarea data-m="' + pre + 'd" rows="3" maxlength="1800"></textarea></label></p>' +
  '<p><label>Abilità a scelta che dà <select data-m="' + pre + 'nsk"><option>0</option><option>1</option><option>2</option><option>3</option></select></label> ' +
  '<label>PF massimi in più per livello <select data-m="' + pre + 'pf"><option>0</option><option>1</option><option>2</option></select></label></p>';
const talentoDa = (v, pre, n) => ({ tipo: 'talento', n, d: v(pre + 'd'), sk: num(v(pre + 'nsk')), pf: num(v(pre + 'pf')), rip: false, ts: Date.now() });
async function salvaDoc(o) {
  const r = doc(collection(db, 'users', S.user.uid, 'origini'));
  await setDoc(r, Object.assign({}, o, o.tipo === 'background' ? { eq: o.eq.map(x => x[0]) } : {}));
  D.miei.push(Object.assign({ id: r.id, mio: true }, o));
}
async function salvaMio(tipo) {
  const v = k => { const el = box.querySelector('[data-m="' + k + '"]'); return el ? el.value.trim() : ''; };
  const n = v('n'); if (!n) return toast('Dai un nome', true);
  const t = tipo === 'bg' ? 'background' : tipo;
  if (specie().concat(backgrounds(), talenti()).some(x => x.n.toLowerCase() === n.toLowerCase())) return toast('C\'è già qualcosa con questo nome', true);
  const o = { tipo: t, n, ts: Date.now() };
  if (t === 'specie') {
    o.taglia = v('taglia').split(','); o.vel = Math.max(0, num(v('vel'))) || 9; o.scuro = num(v('scuro'));
    o.tratti = v('tratti').split('\n').map(r => r.trim()).filter(Boolean).slice(0, 12).map(r => { const j = r.indexOf(':'); return j > 0 ? { n: r.slice(0, j).trim().slice(0, 60), d: r.slice(j + 1).trim().slice(0, 300) } : { n: r.slice(0, 60), d: '' }; });
  } else if (t === 'background') {
    o.car = [...box.querySelectorAll('[data-mcar]:checked')].map(x => x.dataset.mcar);
    if (o.car.length !== 3) return toast('Scegli esattamente tre caratteristiche', true);
    o.talento = v('talento'); o.sk = [v('sk1'), v('sk2')].filter(Boolean);
    if (o.talento === '__nuovo') {
      const tn = v('tn'); if (!tn) return toast('Dai un nome al talento nuovo', true);
      if (talenti().some(x => x.n.toLowerCase() === tn.toLowerCase())) return toast('C\'è già un talento con questo nome: sceglilo dall\'elenco', true);
      o.talento = tn; o.nuovoTal = talentoDa(v, 't', tn);
    }
    if (o.sk.length !== 2 || o.sk[0] === o.sk[1]) return toast('Scegli due abilità diverse', true);
    o.str = v('str'); o.eq = v('eq').split(',').map(x => x.trim()).filter(Boolean).slice(0, 20).map(x => [x.slice(0, 60), 1]); o.mo = Math.max(0, num(v('mo'))); o.oro = 50;
  } else Object.assign(o, talentoDa(v, '', n));
  try {
    if (o.nuovoTal) { await salvaDoc(o.nuovoTal); delete o.nuovoTal; }
    await salvaDoc(o);
    G.form = '';
    if (t === 'specie') G.specie = n; else if (t === 'background') G.bg = n; else G.talSp = n;
    toast(n + ' salvato nel tuo account'); disegna();
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- eventi ---------- */
const toggle = (arr, v, max) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else if (!max || arr.length < max) arr.push(v); else { arr.shift(); arr.push(v); } };
function clic(e) {
  const t = e.target.closest('button, a'); if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  const d = t.dataset;
  if (d.x !== undefined) return chiudi();
  if (d.passo !== undefined) { G.passo = Number(d.passo); return dopo(); }
  if (d.prec !== undefined) { G.passo = Math.max(0, G.passo - 1); return dopo(); }
  if (d.succ !== undefined) {
    const pb = problemi(G.passo); if (pb.length) { toast(pb[0], true); return; }
    G.passo = Math.min(7, G.passo + 1); return dopo();
  }
  if (d.crea !== undefined) return crea(t);
  if (d.nuovo !== undefined) { G.form = d.nuovo; return disegna(); }
  if (d.salvamio) return salvaMio(d.salvamio);
  if (d.delmio) return togliMio(d.delmio, t);
  if (d.tira !== undefined) { G.tiri = Array.from({ length: 6 }, () => { const r = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => b - a); return r[0] + r[1] + r[2]; }).sort((a, b) => b - a); G.base = {}; return dopo(); }
  if (d.pt) { const [a, k] = d.pt.split(':'); const v = Math.max(8, Math.min(15, (num(G.base[a]) || 8) + Number(k))); const old = G.base[a]; G.base[a] = v; if (puntiSpesi() > 27) { G.base[a] = old; toast('Punti finiti', true); } return dopo(); }
  if (d.chip) {
    const g = d.chip, v = d.v, c = cl(), s = sp();
    if (t.classList.contains('off') && !t.classList.contains('on')) { toast(t.title, true); return; }
    if (g === 'sk') toggle(G.sk, v, c ? c.skN : 0);
    else if (g === 'skSp') toggle(G.skSp, v, s && s.sk ? s.sk.n : 1);
    else if (g === 'skTal') toggle(G.skTal, v, nAbile());
    else if (g === 'maestria') toggle(G.maestria, v, c ? c.maestria : 0);
    else if (g === 'padr') toggle(G.padr, v, c ? c.master : 0);
    else if (g === 'trucchetti') toggle(G.trucchetti, v, nTrucchetti());
    else if (g === 'prep') { toggle(G.prep, v, nPrep()); G.libro = G.libro.filter(x => x !== v); }
    else if (g === 'libro') toggle(G.libro, v, nLibro());
    else if (g === 'lingue') toggle(G.lingue, v, 2);
    else if (g === 'iniTr') toggle(G.ini.tr, v, 2);
    else if (g === 'iniInc') G.ini.inc = v;
    else if (g === 'iniLista') { G.ini.lista = v; G.ini.tr = []; G.ini.inc = ''; }
    else if (g === 'iniAb') G.ini.ab = v;
    else if (g === 'metodo') { G.metodo = v; G.base = {}; }
    else if (g === 'piu2') { G.piu2 = v; if (G.piu1 === v) G.piu1 = ''; }
    else G[g] = v;                                  // piu1, taglia, spAb, talSp, all
    return dopo();
  }
}
function cambia(e) {
  const t = e.target;
  if (t.type === 'radio') {
    const n = t.name, v = t.value;
    if (n === 'classe') { if (G.classe !== v) { G.classe = v; G.sc = {}; G.sk = []; G.maestria = []; G.padr = []; G.trucchetti = []; G.prep = []; G.libro = []; G.eqC = 0; } }
    else if (n.startsWith('sc:')) { G.sc[n.slice(3)] = v; G.trucchetti = G.trucchetti.slice(0, nTrucchetti()); }
    else if (n === 'bg') { if (G.bg !== v) { G.bg = v; G.piu2 = G.piu1 = ''; G.sk = G.sk.filter(k => !skFisse().includes(k)); G.ini = { lista: '', ab: G.ini.ab, tr: [], inc: '' }; } }
    else if (n === 'specie') { if (G.specie !== v) { G.specie = v; G.spSc = ''; G.taglia = ''; G.skSp = []; G.talSp = ''; } }
    else if (n === 'eqC') G.eqC = Number(v);
    else G[n] = v;                                    // bgMode, spSc, eqB
    return dopo();
  }
  if (t.dataset.m === 'talento') { const n = box.querySelector('.crNuovoTal'); if (n) n.hidden = t.value !== '__nuovo'; return; }
  if (t.dataset.base) { G.base[t.dataset.base] = t.value === '' ? '' : Number(t.value); return dopo(); }
}
function scrive(e) {
  const t = e.target; if (!t.dataset.campo) return;
  G[t.dataset.campo] = t.value; salvaBozza();
  // il riepilogo e la verifica si ridisegnano quando si esce dal campo (non a ogni lettera: si perderebbe il cursore)
  clearTimeout(scrive.t); scrive.t = setTimeout(() => { const a = document.activeElement, k = a && a.dataset && a.dataset.campo, pos = a && a.selectionStart; disegna().then(() => { if (!k) return; const n = box.querySelector('[data-campo="' + k + '"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) { /* textarea */ } } }); }, 600);
}
async function togliMio(id, b) {
  if (!b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'sicuro?'; return; }
  try { await deleteDoc(doc(db, 'users', S.user.uid, 'origini', id)); D.miei = D.miei.filter(x => x.id !== id); disegna(); } catch (e) { toast(errMsg(e), true); }
}
function dopo() { salvaBozza(); disegna(); }
async function crea(b) {
  const tutti = PASSI.map((_, i) => problemi(i)).flat();
  if (tutti.length) { toast(tutti[0], true); return; }
  const piena = (W.s.classes || []).some(c => c.n) || (W.s.atk || []).length || (W.s.inv && W.s.inv.items.length);
  if (piena && !b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'La scheda ha già dei dati: sostituisco?'; return; }
  const s = await costruisci(G.nome.trim());
  Object.keys(s).forEach(k => { if (k !== 'owner' && k !== 'v') W.s[k] = s[k]; });
  W.s.resOff = []; autoPresets();
  touch(); render();
  try { localStorage.removeItem(kBozza()); } catch (e) { /* niente */ }
  box.hidden = true; G = null;
  toast('Personaggio creato: controlla la scheda');
}
