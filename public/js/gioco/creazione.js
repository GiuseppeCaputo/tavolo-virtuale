// Creazione guidata del personaggio (regole 2024, SRD 5.2.1): 8 passi — classe, background, specie, caratteristiche,
// competenze, equipaggiamento, incantesimi, dettagli e verifica. Ogni passo propone solo scelte valide e segnala in
// giallo quello che manca; il riepilogo a destra si ricalcola a ogni scelta con le stesse regole della scheda
// (regole.js). Le scelte restano in una bozza (in questo browser) e vanno nella scheda solo con «Crea il personaggio».
// Specie, background e talenti che non sono nell'SRD si aggiungono a mano: restano nell'account (users/{uid}/origini).
import { db, collection, getDocs, doc, setDoc, deleteDoc } from '../firebase.js';
import { S, toast, esc, errMsg } from './stato.js';
import * as R from './regole.js';
import { W, touch, render, autoPresets, nomeSuPedina } from './scheda.js';
import { catalogoIncantesimi, fromCatalog } from './incantesimi.js';
import { oggettiDa, fromWeapon, loadEquip, ARM_MODE } from './equipaggiamento.js';
import * as M from './creazionemano.js';

const D = { srd: null, miei: [], inc: [] };            // dati: origini SRD, aggiunte a mano, catalogo incantesimi
let G = null, box = null;                                  // bozza e finestra
const PASSI = ['Classe', 'Background', 'Specie', 'Caratteristiche', 'Competenze', 'Equipaggiamento', 'Incantesimi', 'Dettagli e verifica'];
const STD = [15, 14, 13, 12, 10, 8], COSTO = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const ALL = ['Legale buono', 'Neutrale buono', 'Caotico buono', 'Legale neutrale', 'Neutrale', 'Caotico neutrale', 'Legale malvagio', 'Neutrale malvagio', 'Caotico malvagio'];
const LINGUE = ['Comune dei segni', 'Draconico', 'Elfico', 'Gigante', 'Gnomesco', 'Goblin', 'Halfling', 'Nanico', 'Orchesco'];
const SKN = Object.fromEntries(R.SKILLS.map(([k, n]) => [k, n]));
const AB = R.ABIL.map(a => a[0]);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
// modalità «Per chi inizia» (facoltativa, ricordata in questo browser): spiegazioni, consigli ★, termini spiegati
let princ = (() => { try { return localStorage.getItem('tv_principiante') !== '0'; } catch (e) { return true; } })();
const GLOS = {
  'modificatore': 'Il numero che si somma ai tiri: (punteggio − 10) ÷ 2, arrotondato per difetto. 15 → +2.',
  'bonus di competenza': '+2 al 1° livello: si somma a tutto ciò in cui hai competenza (abilità, armi, tiri salvezza).',
  'competenza': 'Sei addestrato: al tiro aggiungi il bonus di competenza (+2 al 1° livello).',
  'tiri salvezza': 'Il tiro per resistere a un pericolo (un veleno, un incantesimo): d20 + modificatore, + competenza se è della tua classe.',
  'dado vita': 'Il dado dei punti ferita della classe: al 1° livello prendi il massimo + il modificatore di Costituzione.',
  'trucchetti': 'Incantesimi di livello 0: si lanciano quante volte vuoi, senza consumare niente.',
  'preparati': 'Gli incantesimi che puoi lanciare oggi, usando gli slot. Dopo un riposo lungo puoi cambiarli.',
  'slot': 'Le «cariche» per lanciare gli incantesimi di 1° livello o più; tornano con il riposo lungo.',
  'classe armatura': 'CA: quanto è difficile colpirti. Un attacco colpisce se il tiro è almeno uguale alla tua CA.',
  'talento': 'Una capacità speciale: quello d\'origine arriva dal background.',
  'riposo lungo': '8 ore di sonno: tornano i punti ferita, gli slot e quasi tutte le capacità.',
  'scurovisione': 'Nel buio vedi come in penombra (in bianco e nero) fino a quella distanza.',
  'abilità': 'Cose che sai fare (Furtività, Persuasione…): d20 + modificatore della caratteristica, + competenza se ce l\'hai.',
};
const gl = t => { const fatti = new Set(); return t.replace(new RegExp('(?<![\\wàèéìòù])(' + Object.keys(GLOS).sort((a, b) => b.length - a.length).join('|') + ')(?![\\wàèéìòù])', 'gi'), m => { const k = m.toLowerCase(); if (fatti.has(k)) return m; fatti.add(k); return '<abbr class="crGl" title="' + esc(GLOS[k]) + '">' + m + '</abbr>'; }); };
const AIUTO = [
  'La classe è il «mestiere» del personaggio: decide quanto è resistente (dado vita), in quali tiri salvezza è bravo, che armi e armature usa e se lancia incantesimi. Per iniziare: Guerriero e Barbaro sono i più semplici, Chierico e Mago i più ricchi di scelte.',
  'Il background è cosa faceva il personaggio prima dell\'avventura. Dà un talento, la competenza in due abilità e in uno strumento, e alza tre caratteristiche. Scegline uno che aumenti la caratteristica principale della tua classe.',
  'La specie dà taglia, velocità e tratti speciali (per esempio la scurovisione). Non cambia le caratteristiche: quelle arrivano dal background. Per iniziare va bene qualunque specie: scegli quella che ti piace.',
  'Le sei caratteristiche dicono quanto il personaggio è forte, agile, robusto, intelligente, saggio e carismatico. Il numero che conta nei tiri è il modificatore. Metti il valore più alto nella caratteristica principale della classe; «Assegna per me» lo fa al posto tuo.',
  'Le abilità con competenza sono quelle in cui il personaggio è addestrato: ai tiri aggiunge il bonus di competenza. Le ★ sono le più utili per la tua classe.',
  'Ogni classe e ogni background offrono un equipaggiamento pronto (opzione A) oppure monete d\'oro per comprarlo da te (B). Per iniziare scegli sempre A: armi e armatura finiscono già nella scheda e la classe armatura si calcola da sola.',
  'I trucchetti si lanciano senza limiti; gli incantesimi preparati usano gli slot, che tornano con il riposo lungo. Le ★ sono una buona scelta per iniziare: «Scegli per me» le prende al posto tuo.',
  'Dai un nome al personaggio e scegli le lingue. Nella verifica vedi se manca qualcosa: «Vai a sistemarlo» ti porta nel punto giusto.',
];
const kBozza = () => 'tv_crea_' + (W.char ? W.char.c : W.id || 'x');

/* ---------- dati ---------- */
async function carica() {
  if (!D.srd) D.srd = await fetch('data/origini_it.json').then(r => { if (!r.ok) throw new Error('origini_it.json non trovato'); return r.json(); });
  D.inc = await catalogoIncantesimi();
  if (!D.eqArmi) {
    const j = await fetch('data/equipaggiamento_it.json').then(r => r.json()).catch(() => ({ armi: [], armature: [], oggetti: [], dotazioni: [] }));
    D.eqArmi = j.armi; D.eqNomi = [...new Set([].concat(j.oggetti, j.armi, j.armature, j.dotazioni).map(o => o.n))].sort((a, b) => a.localeCompare(b, 'it'));
  }
  loadEquip();
  try {
    D.miei = (await getDocs(collection(db, 'users', S.user.uid, 'origini'))).docs.map(d => Object.assign({ id: d.id, mio: true }, d.data()))
      .map(x => (x.tipo === 'background' ? Object.assign(x, { eq: eqGiu(x.eq) }) : x));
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
  if (!box) { box = document.createElement('div'); box.id = 'crWin'; box.setAttribute('role', 'dialog'); document.body.appendChild(box); box.addEventListener('click', clic); box.addEventListener('change', cambia); box.addEventListener('input', scrive);
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'eqN') { e.preventDefault(); M.input(e.target); if (M.azione('eqAdd')) disegna().then(() => { const n = box.querySelector('[data-f="eqN"]'); if (n) n.focus(); }); } }); }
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
const ANC = {};                                            // messaggio → dove sistemarlo (data-anc)
function problemi(i) {
  const c = cl(), b = bg(), s = sp(), out = [];
  const add = (m, anc) => { out.push(m); ANC[m] = anc; };
  if (i === 0) {
    if (!c) add('Scegli una classe', 'classe');
    else (c.scelte || []).forEach(x => { if (!G.sc[x.n]) add('Scegli: ' + x.n, 'scelte'); });
  } else if (i === 1) {
    if (!b) add('Scegli un background', 'bg');
    else if (G.bgMode === '21') {
      if (!G.piu2 || !G.piu1) add('Scegli a quale caratteristica dare +2 e a quale +1', 'aumenti');
      else if (G.piu2 === G.piu1) add('+2 e +1 vanno a due caratteristiche diverse', 'aumenti');
      else if (![G.piu2, G.piu1].every(a => b.car.includes(a))) add('Il ' + b.n + ' dà bonus solo a ' + b.car.map(a => R.ABIL_NAME[a]).join(', '), 'aumenti');
    }
    if (b && /gioco a scelta/i.test(b.str || '') && !G.gioco.trim()) add('Scrivi il gioco in cui hai competenza', 'gioco');
  } else if (i === 2) {
    if (!s) add('Scegli una specie', 'specie');
    else {
      if (s.scelta && !G.spSc) add('Scegli: ' + s.scelta.n, 'spsc');
      if ((s.taglia || []).length > 1 && !G.taglia) add('Scegli la taglia', 'taglia');
      if (s.talento && !G.talSp) add('Scegli il talento Origini', 'talsp');
    }
  } else if (i === 3) {
    const bs = base();
    if (AB.some(a => bs[a] === null)) add('Assegna un valore a tutte e sei le caratteristiche', 'car');
    if (G.metodo === 'punti' && puntiSpesi() > 27) add('Hai speso ' + puntiSpesi() + ' punti su 27', 'car');
    if (G.metodo !== 'punti') {
      const usati = AB.map(a => bs[a]).filter(v => v !== null), disp = valoriDisponibili();
      const ok = usati.every(v => { const j = disp.indexOf(v); if (j < 0) return false; disp.splice(j, 1); return true; });
      if (!ok) add('Ogni valore si usa una volta sola', 'car');
      if (G.metodo === 'tiri' && G.tiri.length < 6) add('Tira i sei punteggi', 'car');
    }
  } else if (i === 4) {
    if (c && G.sk.length !== c.skN) add('Scegli ' + c.skN + ' abilità della classe (' + G.sk.length + ' scelte)', 'sk');
    if (G.sk.some(k => skFisse().includes(k))) add('Un\'abilità della classe è già data dal background: scegline un\'altra', 'sk');
    if (s && s.sk && G.skSp.length !== s.sk.n) add('Scegli l\'abilità di ' + s.sk.da, 'sksp');
    if (nAbile() && G.skTal.length !== nAbile()) add('Scegli ' + nAbile() + ' abilità del talento Abile', 'sktal');
    if (c && c.maestria && G.maestria.length !== c.maestria) add('Scegli ' + c.maestria + ' abilità per la Maestria', 'maestria');
    if (G.maestria.some(k => !skTutte().includes(k))) add('La Maestria va su abilità in cui hai competenza', 'maestria');
    if (c && c.master && G.padr.length !== c.master) add('Scegli ' + c.master + ' armi per la Padronanza d\'armi', 'padr');
  } else if (i === 5) {
    if (!c || !b) add('Scegli prima classe e background', 'eq');
  } else if (i === 6) {
    if (nTrucchetti() && G.trucchetti.length !== nTrucchetti()) add('Scegli ' + nTrucchetti() + ' trucchetti (' + G.trucchetti.length + ' scelti)', 'trucchetti');
    if (nPrep() && G.prep.length !== nPrep()) add('Scegli ' + nPrep() + ' incantesimi di 1° livello da preparare (' + G.prep.length + ' scelti)', 'prep');
    if (nLibro() && G.libro.length !== nLibro()) add('Scegli altri ' + nLibro() + ' incantesimi per il libro', 'libro');
    if (iniziato()) {
      if (!listaIniziato()) add('Iniziato alla magia: scegli la lista (chierico, druido o mago)', 'ini');
      if (G.ini.tr.length !== 2) add('Iniziato alla magia: scegli 2 trucchetti', 'ini');
      if (!G.ini.inc) add('Iniziato alla magia: scegli l\'incantesimo di 1° livello', 'ini');
    }
  } else if (i === 7) {
    if (!G.nome.trim()) add('Dai un nome al personaggio', 'nome');
    if (G.lingue.length !== 2) add('Scegli 2 lingue oltre al Comune', 'lingue');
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
  // ridisegnando lo stesso passo (una scelta, un talento, una caratteristica) le colonne restano dove erano
  const sc = G.ultimoPasso === p ? ['.crMain', '.crRiep', '.crPassi', '.crCols'].map(c => { const el = box.querySelector(c); return el ? el.scrollTop : 0; }) : null;
  // anche gli elenchi degli incantesimi (ognuno con la sua barra): restano sull'incantesimo appena scelto
  const scL = G.ultimoPasso === p ? [...box.querySelectorAll('[data-gr] .crScelL, [data-gr] .crScelD')].map(el => [el.closest('[data-gr]').dataset.gr + '|' + el.className, el.scrollTop]) : [];
  G.ultimoPasso = p;
  box.innerHTML = '<div class="crIn"><div class="crHead"><b>Nuovo personaggio' + (G.nome ? ' · ' + esc(G.nome) : '') + '</b><span class="muted small">Passo ' + (p + 1) + ' di 8</span><button class="crPrinc' + (princ ? ' on' : '') + '" data-princ title="Spiegazioni, consigli e parole spiegate per chi è alle prime armi">Per chi inizia: ' + (princ ? 'sì' : 'no') + '</button><button class="cbIcon" data-x title="Chiudi (la bozza resta)">✕</button></div>' +
    '<div class="crBar">' + PASSI.map((_, i) => '<i class="' + (i === p ? 'on' : passoFatto(i) ? 'ok' : '') + '"></i>').join('') + '</div>' +
    '<div class="crCols"><nav class="crPassi">' + PASSI.map((n, i) => '<button data-passo="' + i + '" class="' + (i === p ? 'on' : passoFatto(i) ? 'ok' : '') + '">' + (passoFatto(i) && i !== p ? '✓ ' : i === p ? '→ ' : '') + esc(n) + etichetta(i) + '</button>').join('') + '</nav>' +
    '<section class="crMain"><h3>' + esc(PASSI[p]) + '</h3>' + (princ ? '<div class="crAiuto"><b>Per chi inizia</b> ' + gl(AIUTO[p]) + '</div>' : '') + [pClasse, pBackground, pSpecie, pCar, pComp, pEquip, pInc, pDett][p]() +
    (pr.length ? '<ul class="crPb">' + pr.map(x => '<li>⚠ ' + esc(x) + (ANC[x] ? ' <a href="#" data-vai="' + p + '|' + ANC[x] + '">mostra</a>' : '') + '</li>').join('') + '</ul>' : '') + '</section>' +
    '<aside class="crRiep">' + riepilogo(prev) + '</aside></div>' +
    '<div class="crFoot"><button class="btn" data-prec' + (p ? '' : ' hidden') + '>Indietro</button><span class="shGrow"></span>' +
    (p < 7 ? '<button class="btn pri" data-succ>Avanti</button>' : '<button class="btn pri" data-crea>Crea il personaggio</button>') + '</div></div>';
  if (sc) ['.crMain', '.crRiep', '.crPassi', '.crCols'].forEach((c, i) => { const el = box.querySelector(c); if (el) el.scrollTop = sc[i]; });
  scL.forEach(([k, v]) => { const [g, cls] = k.split('|'), el = box.querySelector('[data-gr="' + g + '"] .' + cls.split(' ')[0]); if (el) el.scrollTop = v; });
}
const etichetta = i => { const v = [G.classe, G.bg, G.specie][i]; return v ? '<span class="muted">: ' + esc(v) + '</span>' : ''; };
function riepilogo(s) {
  if (!s) return '';
  const c = cl(), mods = AB.map(a => '<span>' + R.ABIL.find(x => x[0] === a)[2] + ' <b>' + s.ab[a] + '</b> (' + R.fmt(R.mod(s, a)) + ')</span>').join('');
  const sv = AB.filter(a => s.sv[a]).map(a => R.ABIL_NAME[a]).join(', ');
  const sc = s.specie ? (sp().scuro || 0) : 0, scuro = Math.max(sc, num(spSceltaDati().scuro));
  return '<b>Riepilogo</b><div class="crAb">' + mods + '</div>' +
    '<p><abbr class="crGl" title="Punti ferita: a 0 cadi a terra privo di sensi.">PF</abbr>: <b>' + (c ? R.hpMax(s) : '—') + '</b></p><p><abbr class="crGl" title="' + esc(GLOS['classe armatura']) + '">CA</abbr>: <b>' + R.acValue(s) + '</b>' + (s.ac.arm ? ' <span class="muted">(' + esc(s.ac.arm) + (s.ac.shield ? ', scudo' : '') + ')</span>' : '') + '</p>' +
    '<p>Iniziativa: ' + R.fmt(R.mod(s, 'des') + (s.ini.alert ? R.prof(s) : 0)) + ' · Competenza ' + R.fmt(R.prof(s)) + '</p>' +
    '<p>Velocità: ' + esc(s.speed) + (scuro ? ' · Scurovisione ' + scuro + ' m' : '') + '</p>' +
    (sv ? '<p><abbr class="crGl" title="' + esc(GLOS['tiri salvezza']) + '">TS</abbr>: ' + esc(sv) + '</p>' : '') +
    (skTutte().length ? '<p>Abilità: ' + skTutte().map(k => esc(SKN[k]) + (G.maestria.includes(k) ? ' ★' : '')).join(', ') + '</p>' : '') +
    (R.spellAb(s) && s.spell.list.length ? '<p>Incantesimi: CD ' + R.spellDC(s) + ', attacco ' + R.fmt(R.spellAtk(s)) + '</p>' : '') +
    (s.inv.coins.mo ? '<p>Monete: ' + s.inv.coins.mo + ' mo</p>' : '') +
    '<p class="muted small">Si aggiorna a ogni scelta</p>';
}
const radio = (nome, val, cur, testo, sub) => '<label class="crOpt' + (val === cur ? ' on' : '') + '"><input type="radio" name="' + nome + '" value="' + esc(val) + '"' + (val === cur ? ' checked' : '') + '><span><b>' + esc(testo) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
const chip = (gruppo, val, on, testo, off, inc) => '<button class="crChip' + (on ? ' on' : '') + (off ? ' off' : '') + '" data-chip="' + gruppo + '" data-v="' + esc(val) + '"' +
  (off ? ' title="' + esc(off) + '"' : inc ? ' title="' + esc((inc.t ? inc.t + ' · ' : '') + (inc.r ? inc.r + ' · ' : '') + String(inc.d || '').slice(0, 220)) + '"' : '') + '>' + esc(testo) + '</button>';

function pClasse() {
  const c = cl();
  return '<p class="small muted">La classe decide dado vita, tiri salvezza, competenze ed equipaggiamento.</p><div class="crGrid" data-anc="classe">' +
    Object.keys(D.srd.classi).map(n => { const x = D.srd.classi[n], ci = R.CLASSES[n];
      return radio('classe', n, G.classe, n, esc(x.prim) + ' · d' + ci.hd + ' · TS ' + ci.sv.map(a => R.ABIL_NAME[a]).join(', ') + (ci.ab ? ' · incantesimi' : '')); }).join('') + '</div>' +
    (c ? '<div class="crBox"><p><b>Competenze</b>: ' + esc([c.armi, c.arm || 'nessuna armatura', c.str].filter(Boolean).join(' · ')) + '</p>' +
      '<p><b>Privilegi di 1° livello</b>: ' + c.priv.map(p => esc(p.n)).join(', ') + '</p>' +
      (c.scelte || []).map(x => '<p data-anc="scelte"><b>' + esc(x.n) + '</b></p><div class="crGrid">' + x.opz.map(o => radio('sc:' + x.n, o[0], G.sc[x.n], o[0], esc(o[1]))).join('') + '</div>').join('') + '</div>' : '');
}
function lista(tipo, elenco, cur, sub) {
  return '<div class="crGrid" data-anc="' + tipo + '">' + elenco.map(x => radio(tipo, x.n, cur, x.n + (x.mio ? ' (tuo)' : ''), sub(x) + (x.mio ? ' <a href="#" data-delmio="' + esc(x.id) + '">togli</a>' : ''))).join('') +
    '<button class="crOpt crAdd" data-nuovo="' + tipo + '"><span><b>+ Altro (scrivo io)</b><small>Non è nell\'SRD: aggiungilo a mano, resta nel tuo account</small></span></button></div>' + (G.form === tipo ? formMio(tipo) : '');
}
function pBackground() {
  const b = bg();
  return '<p class="small muted">Il background dà +2/+1 (o +1/+1/+1) a tre caratteristiche, un talento Origini, due abilità e uno strumento.</p>' +
    lista('bg', backgrounds(), G.bg, x => esc((x.car || []).map(a => R.ABIL_NAME[a]).join(', ') + ' · ' + (x.talento || '—') + ' · ' + (x.sk || []).map(k => SKN[k]).join(', '))) +
    (b ? '<div class="crBox" data-anc="aumenti"><p><b>Aumenti</b>: ' + radio('bgMode', '21', G.bgMode, '+2 e +1') + radio('bgMode', '111', G.bgMode, '+1 a tutte e tre') + '</p>' +
      (G.bgMode === '21' ? '<p>+2 a ' + b.car.map(a => chip('piu2', a, G.piu2 === a, R.ABIL_NAME[a])).join('') + '</p><p>+1 a ' + b.car.map(a => chip('piu1', a, G.piu1 === a, R.ABIL_NAME[a], G.piu2 === a ? 'Ha già il +2' : '')).join('') + '</p>' : '') +
      (/gioco a scelta/i.test(b.str || '') ? '<p data-anc="gioco"><label>Gioco: <input data-campo="gioco" value="' + esc(G.gioco) + '" placeholder="Dadi, carte, scacchi dei draghi…" maxlength="40"></label></p>' : '') +
      '<p class="small">Talento: <b>' + esc(b.talento || '—') + '</b> · Strumento: ' + esc(b.str || '—') + '</p></div>' : '');
}
function pSpecie() {
  const s = sp();
  return '<p class="small muted">La specie decide taglia, velocità, sensi e tratti speciali.</p>' +
    lista('specie', specie(), G.specie, x => esc((x.taglia || ['Media']).join('/') + ' · ' + String(x.vel || 9).replace('.', ',') + ' m' + (x.scuro ? ' · scurovisione ' + x.scuro + ' m' : ''))) +
    (s ? '<div class="crBox">' + (s.tratti || []).map(t => '<p class="small"><b>' + esc(t.n) + '</b>. ' + esc(t.d) + '</p>').join('') +
      ((s.taglia || []).length > 1 ? '<p data-anc="taglia"><b>Taglia</b> ' + s.taglia.map(t => chip('taglia', t, G.taglia === t, t)).join('') + '</p>' : '') +
      (s.scelta ? '<p data-anc="spsc"><b>' + esc(s.scelta.n) + '</b></p><div class="crGrid">' + s.scelta.opz.map(o => radio('spSc', o[0], G.spSc, o[0], esc(o[1]))).join('') + '</div>' +
        (s.scelta.ab ? '<p>Caratteristica per questi incantesimi ' + ['int', 'sag', 'car'].map(a => chip('spAb', a, G.spAb === a, R.ABIL_NAME[a])).join('') + '</p>' : '') : '') +
      (s.talento ? '<p data-anc="talsp"><b>Talento Origini</b> ' + talenti().map(t => chip('talSp', t.n, G.talSp === t.n, t.n + (t.mio ? ' (tuo)' : ''))).join('') + '</p>' +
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
    (G.metodo === 'punti' ? '<p class="small muted">Punti spesi: ' + puntiSpesi() + ' su 27 (ogni caratteristica da 8 a 15)</p>' : '') +
    (c && (G.metodo !== 'tiri' || G.tiri.length === 6) ? '<p><button class="btn small" data-assegna>✨ Assegna per me</button></p>' : '') +
    (G.metodo === 'tiri' ? '<p><button class="btn small" data-tira>' + (G.tiri.length ? 'Ritira' : 'Tira i sei punteggi') + '</button> ' + (G.tiri.length ? '<b>' + G.tiri.join(', ') + '</b>' : '') + '</p>' : '') +
    '<table class="crTab" data-anc="car"><tr class="muted small"><td>Caratteristica</td><td>Valore</td><td>Background</td><td>Totale</td></tr>' +
    AB.map(a => { const t = b[a] === null ? null : Math.min(20, b[a] + (x[a] || 0)); return '<tr><td>' + R.ABIL_NAME[a] + '</td><td>' + sel(a) + '</td><td class="crPiu">' + (x[a] ? '+' + x[a] : '') + '</td><td><b>' + (t === null ? '—' : t + ' (' + R.fmt(Math.floor((t - 10) / 2)) + ')') + '</b></td></tr>'; }).join('') + '</table>';
}
function pComp() {
  const c = cl(), s = sp(), fisse = skFisse(), tutte = skTutte(), out = [];
  if (fisse.length) out.push('<p>Dal background: <b>' + fisse.map(k => esc(SKN[k])).join(', ') + '</b></p>');
  if (c) out.push('<p data-anc="sk"><b>Classe</b>: scegli ' + c.skN + ' (' + G.sk.length + ')' + (princ ? ' <button class="btn small" data-perme="sk">✨ Scegli per me</button>' : '') + '</p><p>' + c.sk.map(k => chip('sk', k, G.sk.includes(k), SKN[k] + (princ && c.cons.sk.includes(k) ? ' ★' : ''), fisse.includes(k) ? 'Già dal background' : '')).join('') + '</p>');
  if (s && s.sk) out.push('<p data-anc="sksp"><b>' + esc(s.sk.da) + '</b> (' + esc(s.n) + '): scegli ' + s.sk.n + '</p><p>' + (s.sk.tra || R.SKILLS.map(x => x[0])).map(k => chip('skSp', k, G.skSp.includes(k), SKN[k], tutte.includes(k) && !G.skSp.includes(k) ? 'Ce l\'hai già' : '')).join('') + '</p>');
  if (nAbile()) out.push('<p data-anc="sktal"><b>Abile</b>: scegli ' + nAbile() + '</p><p>' + R.SKILLS.map(x => chip('skTal', x[0], G.skTal.includes(x[0]), x[1], tutte.includes(x[0]) && !G.skTal.includes(x[0]) ? 'Ce l\'hai già' : '')).join('') + '</p>');
  if (c && c.maestria) out.push('<p data-anc="maestria"><b>Maestria</b> (competenza raddoppiata): scegli ' + c.maestria + ' tra le tue abilità</p><p>' + tutte.map(k => chip('maestria', k, G.maestria.includes(k), SKN[k])).join('') + '</p>');
  if (c && c.master) {
    const armi = (D.eqArmi || []).filter(a => G.classe !== 'Barbaro' || a.tipo === 'mischia');
    out.push('<p data-anc="padr"><b>Padronanza d\'armi</b>: scegli ' + c.master + ' armi</p><p>' + armi.map(a => chip('padr', a.n, G.padr.includes(a.n), a.n + ' (' + a.mast + ')')).join('') + '</p>');
  }
  return out.join('') || '<p class="muted">Niente da scegliere.</p>';
}
function pEquip() {
  const c = cl(), b = bg(), vis = x => (x.items || []).map(([n, q]) => (q > 1 ? q + ' ' : '') + n).concat(x.mo ? [x.mo + ' mo'] : []).join(', ');
  return (c ? '<p><b>' + esc(G.classe) + '</b></p><div class="crGrid">' + c.eq.map((x, i) => radio('eqC', String(i), String(G.eqC), 'Opzione ' + 'ABC'[i], esc(vis(x)))).join('') + '</div>' : '') +
    (b ? '<p><b>' + esc(b.n) + '</b></p><div class="crGrid">' + radio('eqB', 'A', G.eqB, 'Opzione A', esc(vis({ items: b.eq || [], mo: b.mo }))) + radio('eqB', 'B', G.eqB, 'Opzione B', (b.oro || 50) + ' mo') + '</div>' : '') +
    '<p class="small muted">Armi e armatura vanno nello zaino e negli attacchi; la CA si calcola da sola (vedi il riepilogo).</p>';
}
// scelta di incantesimi a scomparsa: titolo con quanti ne hai scelti (e quali), dentro l'elenco con le caselle e,
// toccando un nome, la sua spiegazione accanto. Resta aperta la sezione che stai usando.
const apri = (g, pieno) => { const a = G.aperte || {}; return g in a ? a[g] : !pieno; };   // aperta finché non hai scelto, o come l'hai lasciata
function sceltaInc(g, titolo, n, sel, lista, stella, perme, singolo) {
  const vista = (G.info || {})[g], x = vista && lista.find(o => o.n === vista);
  const meta = c => [c.lv ? c.lv + '° livello' : 'trucchetto', c.sc, c.t, c.r, c.dur, c.conc ? 'concentrazione' : '', c.rit ? 'rituale' : ''].filter(Boolean).join(' · ');
  const pieno = sel.length >= n;
  return '<details class="crScel' + (pieno ? ' ok' : '') + '" data-anc="' + g + '" data-gr="' + g + '"' + (apri(g, pieno) ? ' open' : '') + '><summary><b>' + titolo + '</b> <span class="crScelN">' + sel.length + ' / ' + n + '</span>' +
    (sel.length ? '<span class="crScelS">' + sel.map(esc).join(', ') + '</span>' : '<span class="crScelS muted">nessuno scelto</span>') + '</summary>' +
    (perme ? '<p class="crScelPer"><button class="btn small" data-perme="' + perme + '">✨ Scegli per me</button></p>' : '') +
    '<div class="crScelB"><ul class="crScelL">' + lista.map(c => {
      const on = sel.includes(c.n);
      return '<li class="' + (on ? 'on' : '') + (vista === c.n ? ' vista' : '') + '"><button class="crTick" data-chip="' + g + '" data-v="' + esc(c.n) + '" title="' + (on ? 'Togli' : 'Scegli') + '">' + (on ? (singolo ? '●' : '☑') : (singolo ? '○' : '☐')) + '</button>' +
        '<button class="crNome" data-info="' + g + '|' + esc(c.n) + '">' + esc(c.n) + (stella && stella.includes(c.n) ? ' ★' : '') + '<small>' + esc(meta(c)) + '</small></button></li>';
    }).join('') + '</ul>' +
    '<div class="crScelD">' + (x ? '<b>' + esc(x.n) + '</b><div class="small muted">' + esc(meta(x)) + (x.comp ? ' · ' + esc(x.comp) : '') + '</div><p>' + esc(x.d || '') + '</p>' +
      '<button class="btn small' + (sel.includes(x.n) ? '' : ' pri') + '" data-chip="' + g + '" data-v="' + esc(x.n) + '">' + (sel.includes(x.n) ? 'Togli' : 'Scegli') + '</button>'
      : '<p class="muted small">Tocca il nome di un incantesimo per leggere cosa fa.</p>') + '</div></div></details>';
}
function pInc() {
  const c = cl(), out = [], dsc = spSceltaDati();
  const cons = c ? (c.cons || {}) : {};
  const scegli = (g, lv, lista, n, sel, extra) => sceltaInc(g, (lv ? 'Incantesimi di 1° livello' : 'Trucchetti') + extra, n, sel, daLista(lista, lv), princ ? (lv ? cons.inc : cons.tr) || [] : null, princ ? g : '');
  if (c && c.lista) {
    if (nTrucchetti()) out.push(scegli('trucchetti', 0, c.lista, nTrucchetti(), G.trucchetti, ''));
    if (nPrep()) out.push(scegli('prep', 1, c.lista, nPrep(), G.prep, ' preparati'));
    if (nLibro()) out.push(sceltaInc('libro', 'Libro degli incantesimi (altri di 1° livello, non preparati)', nLibro(), G.libro, daLista('mago', 1).filter(x => !G.prep.includes(x.n)), null, princ ? 'libro' : ''));
  }
  if ((dsc.inc || []).length) out.push('<p class="crBox small">Dalla specie, sempre preparati: <b>' + dsc.inc.join(', ') + '</b>' + (dsc.inc3 ? ' (al 3° livello: ' + esc(dsc.inc3) + ', al 5°: ' + esc(dsc.inc5) + ')' : '') + '</p>');
  if (iniziato()) {
    const l = listaIniziato();
    out.push('<div class="crBox" data-anc="ini"><p><b>Iniziato alla magia</b></p>' + (bg() && bg().lista && tal(bg().talento) && tal(bg().talento).magia ? '<p class="small">Lista: ' + esc(l) + ' (dal background)</p>' : '<p>Lista ' + ['chierico', 'druido', 'mago'].map(k => chip('iniLista', k, G.ini.lista === k, k)).join('') + '</p>') +
      '<p>Caratteristica ' + ['int', 'sag', 'car'].map(a => chip('iniAb', a, G.ini.ab === a, R.ABIL_NAME[a])).join('') + '</p>' +
      (l ? sceltaInc('iniTr', 'Trucchetti', 2, G.ini.tr, daLista(l, 0), null, '') + sceltaInc('iniInc', 'Incantesimo di 1° livello', 1, G.ini.inc ? [G.ini.inc] : [], daLista(l, 1), null, '', true) : '') + '</div>');
  }
  return out.join('') || '<p class="muted">Questo personaggio non ha incantesimi da scegliere. Vai avanti.</p>';
}
function pDett() {
  const tutti = PASSI.slice(0, 7).map((n, i) => [n, problemi(i)]).filter(x => x[1].length);
  G.max = 7;
  return '<p data-anc="nome"><label>Nome <input data-campo="nome" value="' + esc(G.nome) + '" maxlength="40"></label></p>' +
    '<p>Allineamento ' + ALL.map(a => chip('all', a, G.all === a, a)).join('') + '</p>' +
    '<p data-anc="lingue">Lingue (Comune più 2 a scelta) ' + LINGUE.map(l => chip('lingue', l, G.lingue.includes(l), l)).join('') + '</p>' +
    '<p><label>Aspetto e storia (facoltativo)<textarea data-campo="aspetto" rows="3" maxlength="1500">' + esc(G.aspetto) + '</textarea></label></p>' +
    '<div class="crBox" data-anc="verifica"><b>Verifica</b>' + (tutti.length ? '<ul class="crPb">' + tutti.map(([n, pb]) => pb.map(x => '<li><b>' + esc(n) + '</b>: ' + esc(x) + ' <button class="btn small" data-vai="' + PASSI.indexOf(n) + '|' + (ANC[x] || '') + '">Vai a sistemarlo</button></li>').join('')).join('') + '</ul>' : '<p>✓ Tutti i passi sono a posto.</p>') + '</div>';
}

/* ---------- aggiunte a mano (creazionemano.js) ---------- */
const ctxMano = () => ({ talenti: talenti(), nomiCatalogo: D.eqNomi || [], catalogo: new Set(D.eqNomi || []),
  esiste: n => specie().concat(backgrounds(), talenti()).some(x => x.n.toLowerCase() === n.toLowerCase()) });
const formMio = tipo => (M.F.tipo === tipo ? M.formHtml(ctxMano()) : '');
// in Firestore non ci sono liste di liste: l'equipaggiamento si salva come «Pugnale ×2»
const eqSu = eq => eq.map(([n, q]) => (q > 1 ? n + ' ×' + q : n));
const eqGiu = eq => (eq || []).map(x => { if (Array.isArray(x)) return x; const m = String(x).match(/^(.*?) ×(\d+)$/); return m ? [m[1], Number(m[2])] : [String(x), 1]; });
async function salvaMio() {
  const r = M.documenti(ctxMano()); if (r.errore) return toast(r.errore, true);
  try {
    for (const o of r.docs) {
      const ref = doc(collection(db, 'users', S.user.uid, 'origini'));
      await setDoc(ref, Object.assign({}, o, o.tipo === 'background' ? { eq: eqSu(o.eq) } : {}));
      D.miei.push(Object.assign({ id: ref.id, mio: true }, o));
    }
    const o = r.docs[r.docs.length - 1];
    if (o.tipo === 'specie') G.specie = o.n; else if (o.tipo === 'background') { G.bg = o.n; G.piu2 = G.piu1 = ''; } else G.talSp = o.n;
    M.chiudiForm(); G.form = '';
    toast(o.n + ' salvato nel tuo account'); disegna();
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- eventi ---------- */
const toggle = (arr, v, max) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else if (!max || arr.length < max) arr.push(v); else { arr.shift(); arr.push(v); } };
function clic(e) {
  const sm = e.target.closest('summary'), dt = sm && sm.parentElement;
  if (dt && dt.dataset.gr) { G.aperte = Object.assign({}, G.aperte || {}, { [dt.dataset.gr]: !dt.open }); salvaBozza(); return; }
  const t = e.target.closest('button, a'); if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  const d = t.dataset;
  if (d.x !== undefined) return chiudi();
  if (d.princ !== undefined) { princ = !princ; try { localStorage.setItem('tv_principiante', princ ? '1' : '0'); } catch (er) { /* niente */ } return disegna(); }
  if (d.vai) { const [ps, an] = d.vai.split('|'); G.passo = Number(ps); salvaBozza(); disegna().then(() => vaiA(an)); return; }
  if (d.assegna !== undefined) return assegnaPerMe();
  if (d.perme) return sceltePerMe(d.perme);
  if (d.info) { const [g, n] = d.info.split('|'); G.info = Object.assign({}, G.info || {}, { [g]: n }); return disegna(); }
  if (d.passo !== undefined) { G.passo = Number(d.passo); return dopo(); }
  if (d.prec !== undefined) { G.passo = Math.max(0, G.passo - 1); return dopo(); }
  if (d.succ !== undefined) {
    const pb = problemi(G.passo); if (pb.length) { toast(pb[0], true); return; }
    G.passo = Math.min(7, G.passo + 1); return dopo();
  }
  if (d.crea !== undefined) return crea(t);
  if (d.nuovo !== undefined) { G.form = d.nuovo; M.apriForm(d.nuovo); disegna().then(() => vaiA('form')); return; }
  if (d.annullaform !== undefined) { M.chiudiForm(); G.form = ''; return disegna(); }
  if (d.fa) { if (M.azione(d.fa)) disegna().then(() => { const n = box.querySelector('[data-f="eqN"]'); if (d.fa === 'eqAdd' && n) n.focus(); }); return; }
  if (d.salvamio) return salvaMio();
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
  if (t.dataset.f) { M.input(t); if (t.dataset.ridisegna !== undefined) disegna(); else M.aggiorna(box, ctxMano()); return; }
  if (t.dataset.base) { G.base[t.dataset.base] = t.value === '' ? '' : Number(t.value); return dopo(); }
}
function scrive(e) {
  const t = e.target;
  if (t.dataset.f) { M.input(t); if (t.dataset.ridisegna === undefined) M.aggiorna(box, ctxMano()); return; }
  if (!t.dataset.campo) return;
  G[t.dataset.campo] = t.value; salvaBozza();
  // il riepilogo e la verifica si ridisegnano quando si esce dal campo (non a ogni lettera: si perderebbe il cursore)
  clearTimeout(scrive.t); scrive.t = setTimeout(() => { const a = document.activeElement, k = a && a.dataset && a.dataset.campo, pos = a && a.selectionStart; disegna().then(() => { if (!k) return; const n = box.querySelector('[data-campo="' + k + '"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) { /* textarea */ } } }); }, 600);
}
async function togliMio(id, b) {
  if (!b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'sicuro?'; return; }
  try { await deleteDoc(doc(db, 'users', S.user.uid, 'origini', id)); D.miei = D.miei.filter(x => x.id !== id); disegna(); } catch (e) { toast(errMsg(e), true); }
}
function dopo() { salvaBozza(); disegna(); }
// porta al punto da sistemare e lo fa lampeggiare
function vaiA(anc) {
  const el = anc && box.querySelector('[data-anc="' + anc + '"]'); if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('crFlash'); setTimeout(() => el.classList.remove('crFlash'), 1600);
}
// «Assegna per me»: i valori più alti nelle caratteristiche più utili alla classe
function assegnaPerMe() {
  const c = cl(); if (!c) return;
  const val = G.metodo === 'tiri' ? G.tiri.slice().sort((a, b) => b - a) : STD.slice();
  G.base = {}; c.cons.ord.forEach((a, i) => { G.base[a] = val[i]; });
  const b = bg();                       // e i bonus del background sulla caratteristica principale, se può
  if (b && G.bgMode === '21') { const o = c.cons.ord.filter(a => b.car.includes(a)); if (o.length >= 2) { G.piu2 = o[0]; G.piu1 = o[1]; } }
  // dice cosa ha fatto: i punteggi si possono sempre cambiare a mano
  const x = bonusBg(), pt = punteggi();
  toast('Assegnati: ' + c.cons.ord.slice(0, 3).map(a => R.ABIL_NAME[a] + ' ' + G.base[a] + (x[a] ? ' +' + x[a] + ' = ' + pt[a] : '')).join(', ') + '. Puoi cambiarli');
  dopo();
}
// «Scegli per me»: prima i consigliati, poi i primi liberi fino al numero giusto
function sceltePerMe(g) {
  const c = cl(); if (!c) return;
  const riempi = (arr, cons, tutti, n) => { arr.length = 0; cons.concat(tutti).forEach(x => { if (arr.length < n && !arr.includes(x)) arr.push(x); }); };
  if (g === 'sk') riempi(G.sk, c.cons.sk.filter(k => !skFisse().includes(k)), c.sk.filter(k => !skFisse().includes(k)), c.skN);
  else if (g === 'trucchetti') riempi(G.trucchetti, c.cons.tr, daLista(c.lista, 0).map(x => x.n), nTrucchetti());
  else if (g === 'prep') { riempi(G.prep, c.cons.inc, daLista(c.lista, 1).map(x => x.n), nPrep()); G.libro = G.libro.filter(x => !G.prep.includes(x)); }
  else if (g === 'libro') riempi(G.libro, [], daLista('mago', 1).map(x => x.n).filter(n => !G.prep.includes(n)), nLibro());
  dopo();
}
async function crea(b) {
  const tutti = PASSI.map((_, i) => problemi(i)).flat();
  if (tutti.length) { toast(tutti[0], true); return; }
  const piena = (W.s.classes || []).some(c => c.n) || (W.s.atk || []).length || (W.s.inv && W.s.inv.items.length);
  if (piena && !b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'La scheda ha già dei dati: sostituisco?'; return; }
  const s = await costruisci(G.nome.trim());
  Object.keys(s).forEach(k => { if (k !== 'owner' && k !== 'v') W.s[k] = s[k]; });
  W.s.resOff = []; autoPresets();
  touch(); render();
  nomeSuPedina();
  try { localStorage.removeItem(kBozza()); } catch (e) { /* niente */ }
  box.hidden = true; G = null;
  toast('Personaggio creato: controlla la scheda');
}
