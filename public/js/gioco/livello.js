// «Sali di livello» (regole 2024, SRD 5.2.1): procedura a passi come la creazione guidata (creazione.js) —
// classe (anche multiclasse, con i requisiti), punti ferita (media o tiro, salvati in classes[i].pf), nuovi privilegi
// con il testo dell'SRD, sottoclasse al 3° (SRD o scritta a mano), stile di combattimento, maestria, padronanza d'armi,
// aumento delle caratteristiche o talento, incantesimi nuovi; in fondo il confronto prima/dopo. Si applica alla
// scheda solo con «Sali al livello N». I dati vengono da public/data/livelli_it.json (strumenti/origini).
import { toast, esc } from './stato.js';
import * as R from './regole.js';
import { W, touch, render, autoPresets, roll } from './scheda.js';
import { catalogoIncantesimi, fromCatalog } from './incantesimi.js';

const D = { liv: null, orig: null, inc: [], armi: [] };
let G = null, box = null;
const AB = R.ABIL.map(a => a[0]);
const SKN = Object.fromEntries(R.SKILLS.map(([k, n]) => [k, n]));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const clone = o => JSON.parse(JSON.stringify(o));
const NOMI = { passo: { classe: 'Classe', pf: 'Punti ferita', priv: 'Privilegi', asi: 'Aumento o talento', inc: 'Incantesimi', riep: 'Riepilogo' } };

async function carica() {
  if (!D.liv) D.liv = await fetch('data/livelli_it.json').then(r => { if (!r.ok) throw new Error('livelli_it.json non trovato'); return r.json(); });
  if (!D.orig) D.orig = await fetch('data/origini_it.json').then(r => r.json());
  D.inc = await catalogoIncantesimi();
  if (!D.armi.length) D.armi = await fetch('data/equipaggiamento_it.json').then(r => r.json()).then(j => j.armi).catch(() => []);
}
const nomeClasse = n => Object.keys(R.CLASSES).find(k => R.CLASSES[k] === R.classInfo(n)) || '';

/* ---------- apertura ---------- */
export async function apriLivello() {
  if (!W.s) return;
  if (R.level(W.s) >= 20) return toast('Il personaggio è già al 20° livello', true);
  if (!(W.s.classes || []).some(c => nomeClasse(c.n))) return toast('Prima scegli una classe (procedura guidata o scheda)', true);
  try { await carica(); } catch (e) { return toast('Dati dei livelli non disponibili: ' + e.message, true); }
  const i = W.s.classes.findIndex(c => nomeClasse(c.n));
  G = { passo: 0, cls: String(i), pfMode: 'media', pfVal: 0, sub: '', subMano: '', terra: '', stile: '', maestria: [], padr: [], mcSk: [],
    asi: { modo: 'asi2', a: '', b: '', tal: '', talAb: '', manoN: '', manoD: '' }, tr: [], prep: [], libro: [], arc: '', extra: [] };
  box = document.getElementById('lvWin');
  if (!box) { box = document.createElement('div'); box.id = 'lvWin'; box.setAttribute('role', 'dialog'); document.body.appendChild(box); }
  box.onclick = clic; box.onchange = cambia; box.oninput = scrive;      // a ogni apertura: la finestra può essere già esistita
  box.hidden = false; disegna();
}

/* ---------- cosa comporta il livello scelto ---------- */
// classe che sale: indice esistente o «nuova:Nome» (multiclasse)
function bersaglio() {
  const s = W.s;
  if (G.cls.startsWith('nuova:')) { const n = G.cls.slice(6); return { n, nuova: true, da: 0, a: 1, cl: { n, sub: '', lv: 0, hd: R.CLASSES[n].hd } }; }
  const cl = s.classes[Number(G.cls)], n = nomeClasse(cl.n);
  return { n, nuova: false, da: num(cl.lv), a: num(cl.lv) + 1, cl, i: Number(G.cls) };
}
const dati = () => D.liv.classi[bersaglio().n];
const subNome = () => { const b = bersaglio(); return b.cl.sub || G.sub || G.subMano; };
const subSrd = () => { const d = dati(), n = subNome(); return d.sub && n && n === d.sub.n ? d.sub : null; };
const privNuovi = () => {
  const b = bersaglio(), d = dati();
  const base = d.priv.filter(p => p.lv === b.a);
  const ss = subSrd(); return base.concat(ss ? ss.priv.filter(p => p.lv === b.a).map(p => Object.assign({ sub: true }, p)) : []);
};
// sottoclasse non dell'SRD (scritta a mano): i suoi privilegi si scrivono qui, ai livelli in cui la classe ne dà
const subMano = () => !!subNome() && !subSrd();
const livelliSub = () => [...new Set(dati().sub.priv.map(p => p.lv))];
const subOraMano = () => subMano() && livelliSub().includes(bersaglio().a);
const asiOra = () => { const b = bersaglio(), d = dati(); return d.asi.includes(b.a) || b.a === 19; };
// anche il Campione al 7° (Stile di combattimento aggiuntivo, privilegio della sottoclasse)
const stileOra = () => dati().stile.includes(bersaglio().a) || privNuovi().some(p => p.n === 'Stile di combattimento aggiuntivo');
const maestriaOra = () => num(dati().maestria[bersaglio().a]);
const padrOra = () => { const p = dati().padr, a = bersaglio().a, da = bersaglio().da; const n = l => Object.keys(p).filter(k => Number(k) <= l).reduce((m, k) => Math.max(m, p[k]), 0); return n(a) - n(da); };
const subOra = () => bersaglio().a === 3 && !bersaglio().cl.sub;
const terraOra = () => bersaglio().n === 'Druido' && subNome() === 'Circolo della Terra' && (bersaglio().a === 3 || !bersaglio().cl.terra);
// incantesimi: quanti nuovi trucchetti / preparati, fino a che livello di incantesimo
const maxLvInc = (n, l) => (['Paladino', 'Ranger'].includes(n) ? (l < 1 ? 0 : l <= 4 ? 1 : l <= 8 ? 2 : l <= 12 ? 3 : l <= 16 ? 4 : 5) : n === 'Warlock' ? Math.min(5, Math.ceil(l / 2)) : Math.min(9, Math.ceil(l / 2)));
function nuoviInc() {
  const b = bersaglio(), d = dati(); if (!d.lista) return { tr: 0, prep: 0, libro: 0, arc: 0 };
  const t = l => (l ? num((d.trucchetti || [])[l - 1]) : 0), p = l => (l ? num((d.prep || [])[l - 1]) : 0);
  const arc = b.n === 'Warlock' ? ({ 11: 6, 13: 7, 15: 8, 17: 9 })[b.a] || 0 : 0;
  return { tr: Math.max(0, t(b.a) - t(b.da)), prep: Math.max(0, p(b.a) - p(b.da)), libro: b.n === 'Mago' && !b.nuova ? 2 : 0, arc, max: maxLvInc(b.n, b.a) };
}
const haInc = () => { const x = nuoviInc(); return x.tr + x.prep + x.libro + (x.arc ? 1 : 0) > 0; };
const passi = () => ['classe', 'pf', 'priv'].concat(asiOra() ? ['asi'] : [], haInc() ? ['inc'] : [], ['riep']);
const pfMedia = () => bersaglio().cl.hd / 2 + 1;
const conosciuto = n => (W.s.spell.list || []).some(x => x.n.toLowerCase() === n.toLowerCase());
const daLista = (lista, lvMin, lvMax) => D.inc.filter(c => c.cl.includes(lista) && c.lv >= lvMin && c.lv <= lvMax && !conosciuto(c.n)).sort((a, b) => a.lv - b.lv || a.n.localeCompare(b.n, 'it'));
const taliGenerali = () => {
  const b = bersaglio(), s = W.s, haStile = s.featList.some(f => /Stile di combattimento/i.test(f.n)) || stileOra();
  return D.liv.talenti.filter(t => {
    if (t.cat === 'Origini') return false;
    if (t.cat === 'Dono epico') return R.level(s) + 1 >= 19;
    if (t.cat === 'Stile di combattimento') return haStile && !s.featList.some(f => f.n === t.n || f.n === 'Stile di combattimento: ' + t.n);
    if (t.n === 'Lottatore') return Math.max(num(s.ab.for), num(s.ab.des)) >= 13;
    return t.n !== 'Aumento dei punteggi di caratteristica' && b;
  });
};
const abTalento = t => (!t ? [] : /Forza o Destrezza/.test(t.d) ? ['for', 'des'] : /Intelligenza, Saggezza o Carisma/.test(t.d) ? ['int', 'sag', 'car'] : /caratteristica a (?:sua )?scelta aumenta di 1/.test(t.d) ? AB : []);
const maxAb = () => (G.asi.modo === 'tal' && D.liv.talenti.find(t => t.n === G.asi.tal && t.cat === 'Dono epico') ? 30 : 20);
// requisiti di multiclasse: 13 nella caratteristica principale della classe nuova e di quelle che già ha
function reqOk(n, s) {
  const ok = req => req.every(gruppo => gruppo.some(a => num(s.ab[a]) >= 13));
  return ok(D.liv.classi[n].req) && s.classes.every(c => !nomeClasse(c.n) || ok(D.liv.classi[nomeClasse(c.n)].req));
}
const reqTesto = n => D.liv.classi[n].req.map(g => g.map(a => R.ABIL_NAME[a]).join(' o ')).join(' e ') + ' 13';

/* ---------- problemi per passo ---------- */
function problemi(id) {
  const out = [], b = bersaglio();
  if (id === 'classe' && b.nuova && !reqOk(b.n, W.s)) out.push('Per prendere un livello da ' + b.n + ' servono ' + reqTesto(b.n) + ' (anche nelle classi che hai già)');
  if (id === 'classe' && b.nuova && dati().mc.skN && G.mcSk.length !== dati().mc.skN) out.push('Scegli l\'abilità che dà la classe nuova');
  if (id === 'pf' && G.pfMode === 'tiro' && !G.pfVal) out.push('Tira il dado vita');
  if (id === 'priv') {
    if (subOra() && !G.sub && !G.subMano.trim()) out.push('Scegli la sottoclasse');
    if (terraOra() && !G.terra) out.push('Scegli il tipo di terra del Circolo');
    if (stileOra() && !G.stile) out.push('Scegli lo stile di combattimento');
    if (maestriaOra() && G.maestria.length !== maestriaOra()) out.push('Scegli ' + maestriaOra() + ' abilità per la Maestria');
    if (padrOra() > 0 && G.padr.length !== padrOra()) out.push('Scegli ' + padrOra() + ' arma/e in più per la Padronanza d\'armi');
    if ((subOraMano() || (subOra() && G.subMano.trim() && !G.sub)) && !G.extra.some(x => String(x.n).trim())) out.push('Scrivi i privilegi di «' + subNome() + '» al ' + b.a + '° livello (nel riquadro in fondo)');
    if (b.a === 3 && b.n === 'Bardo' && subNome() === 'Collegio della Sapienza' && G.mcSk.length !== 3) out.push('Collegio della Sapienza: scegli 3 abilità');
  }
  if (id === 'asi') {
    const a = G.asi, max = maxAb();
    if (a.modo === 'asi2') { if (!a.a) out.push('Scegli la caratteristica da aumentare di 2'); else if (num(W.s.ab[a.a]) + 2 > 20) out.push(R.ABIL_NAME[a.a] + ' supererebbe 20'); }
    if (a.modo === 'asi11') { if (!a.a || !a.b || a.a === a.b) out.push('Scegli due caratteristiche diverse da aumentare di 1'); else if ([a.a, a.b].some(x => num(W.s.ab[x]) + 1 > 20)) out.push('Una caratteristica supererebbe 20'); }
    if (a.modo === 'tal') {
      const t = D.liv.talenti.find(x => x.n === a.tal); if (!t) out.push('Scegli il talento');
      else if (abTalento(t).length && !a.talAb) out.push('Scegli la caratteristica che aumenta di 1');
      else if (a.talAb && num(W.s.ab[a.talAb]) + 1 > max) out.push(R.ABIL_NAME[a.talAb] + ' supererebbe ' + max);
    }
    if (a.modo === 'mano' && !a.manoN.trim()) out.push('Scrivi il nome del talento');
  }
  if (id === 'inc') {
    const x = nuoviInc();
    if (G.tr.length !== x.tr) out.push('Scegli ' + x.tr + ' trucchetto/i nuovo/i');
    if (G.prep.length !== x.prep) out.push('Scegli ' + x.prep + ' incantesimo/i nuovo/i da preparare');
    if (G.libro.length !== x.libro) out.push('Scegli ' + x.libro + ' incantesimi da aggiungere al libro');
    if (x.arc && !G.arc) out.push('Scegli l\'incantesimo dell\'Arcanum mistico (' + x.arc + '° livello)');
  }
  return out;
}
const tuttiProblemi = () => passi().filter(p => p !== 'riep').map(p => [p, problemi(p)]).filter(x => x[1].length);

/* ---------- applicazione ---------- */
const incantesimo = n => D.inc.find(c => c.n.toLowerCase() === String(n).toLowerCase());
function applica(s) {
  // tutto quello che dipende dal livello si calcola prima di cambiare la classe (dopo, bersaglio() vedrebbe il livello nuovo)
  const b = bersaglio(), d = dati(), lab = b.n + ' ' + b.a, sO = subOra(), tO = terraOra(), stO = stileOra(), aO = asiOra(), nuoviP = privNuovi(), subN = subNome();
  let cl;
  if (b.nuova) {
    cl = { n: b.n, sub: '', lv: 1, hd: R.CLASSES[b.n].hd, used: 0, pf: [G.pfMode === 'tiro' ? G.pfVal : 0] };
    s.classes.push(cl);
    const mc = d.mc, add = (k, v) => { if (v && !String(s.prof[k] || '').toLowerCase().includes(v.toLowerCase())) s.prof[k] = [s.prof[k], v].filter(Boolean).join('; '); };
    add('armi', mc.armi); add('arm', mc.arm); add('str', mc.str);
    G.mcSk.forEach(k => { if (!num(s.sk[k])) s.sk[k] = 1; });
    d.priv.filter(p => p.lv === 1).forEach(p => s.featList.push({ n: p.n, src: lab, d: p.d }));
  } else {
    cl = s.classes[b.i]; cl.lv = b.a;
    if (!Array.isArray(cl.pf)) cl.pf = [];
    cl.pf[b.a - 1] = G.pfMode === 'tiro' ? G.pfVal : 0;
    for (let i = 0; i < cl.pf.length; i++) if (cl.pf[i] === undefined || cl.pf[i] === null) cl.pf[i] = 0;
    nuoviP.filter(p => !/^Sottoclasse/.test(p.n) && !/^Aumento dei punteggi/.test(p.n) && !/^Dono epico$/.test(p.n)).forEach(p => s.featList.push({ n: p.n, src: (p.sub ? subN + ' ' : '') + lab, d: p.d }));
    // 20° livello: Campione primordiale (barbaro, Forza e Costituzione) e Corpo e mente (monaco, Destrezza e Saggezza) +4, fino a 25
    const piu4 = { 'Campione primordiale': ['for', 'cos'], 'Corpo e mente': ['des', 'sag'] };
    nuoviP.forEach(p => (piu4[p.n] || []).forEach(a => { s.ab[a] = Math.min(25, Math.max(num(s.ab[a]), Math.min(25, num(s.ab[a]) + 4))); }));
  }
  if (sO) {
    cl.sub = G.sub || G.subMano.trim();
    const ss0 = D.liv.classi[b.n].sub; if (ss0 && cl.sub === ss0.n) ss0.priv.filter(p => p.lv < b.a).forEach(p => s.featList.push({ n: p.n, src: ss0.n + ' ' + p.lv, d: p.d }));
    if (b.n === 'Bardo' && cl.sub === 'Collegio della Sapienza') G.mcSk.forEach(k => { if (!num(s.sk[k])) s.sk[k] = 1; });
  }
  if (tO) { cl.terra = G.terra; s.featList.push({ n: 'Circolo della Terra: ' + G.terra, src: lab, d: 'Incantesimi del Circolo della ' + G.terra.toLowerCase() + ', sempre preparati.' }); }
  // incantesimi sempre preparati della sottoclasse fino al livello raggiunto
  const ss = d.sub && (cl.sub || subN) === d.sub.n ? d.sub : null;
  if (ss) {
    const tab = b.n === 'Druido' ? (ss.terre || {})[cl.terra || G.terra] : ss.inc;
    Object.entries(tab || {}).filter(([l]) => Number(l) <= b.a).forEach(([, l]) => l.forEach(n => mettiInc(s, n, true, '(' + ss.n + ', sempre preparato)')));
  }
  if (stO) { const t = D.liv.talenti.find(x => x.n === G.stile); s.featList.push({ n: 'Stile di combattimento: ' + G.stile, src: lab, d: t ? t.d : '' }); if (G.stile === 'Difesa') s.ac.x = num(s.ac.x) + 1; }
  G.extra.filter(x => String(x.n).trim()).forEach(x => s.featList.push({ n: String(x.n).trim().slice(0, 60), src: (x.sub ? subN + ' ' : '') + lab, d: String(x.d || '').trim() }));
  G.maestria.forEach(k => { s.sk[k] = 2; });
  if (G.padr.length) { const f = s.featList.find(x => x.n === 'Armi padroneggiate'); if (f) f.d = f.d.replace(/\.$/, '') + ', ' + G.padr.join(', ') + '.'; else s.featList.push({ n: 'Armi padroneggiate', src: lab, d: G.padr.join(', ') + '.' }); }
  if (aO) {
    const a = G.asi, up = (k, v, max) => { s.ab[k] = Math.min(max || 20, num(s.ab[k]) + v); };
    if (a.modo === 'asi2') { up(a.a, 2); s.featList.push({ n: 'Aumento dei punteggi di caratteristica', src: lab, d: R.ABIL_NAME[a.a] + ' +2.' }); }
    else if (a.modo === 'asi11') { up(a.a, 1); up(a.b, 1); s.featList.push({ n: 'Aumento dei punteggi di caratteristica', src: lab, d: R.ABIL_NAME[a.a] + ' +1, ' + R.ABIL_NAME[a.b] + ' +1.' }); }
    else if (a.modo === 'tal') {
      const t = D.liv.talenti.find(x => x.n === a.tal); if (a.talAb) up(a.talAb, 1, maxAb());
      s.featList.push({ n: t.n, src: 'talento ' + t.cat + ' · ' + lab, d: t.d });
      if (t.n === 'Difesa') s.ac.x = num(s.ac.x) + 1;
    } else { if (a.talAb) up(a.talAb, 1); s.featList.push({ n: a.manoN.trim(), src: 'talento · ' + lab, d: a.manoD.trim() }); }
  }
  G.tr.forEach(n => mettiInc(s, n, true)); G.prep.forEach(n => mettiInc(s, n, true)); G.libro.forEach(n => mettiInc(s, n, false));
  if (G.arc) mettiInc(s, G.arc, true, '(Arcanum mistico: una volta per riposo lungo, senza slot)');
  if (!s.spell.ab && (G.tr.length || G.prep.length)) s.spell.ab = R.CLASSES[b.n].ab || '';
  return s;
}
function mettiInc(s, n, prep, nota) {
  const x = incantesimo(n); if (!x || s.spell.list.some(y => y.n === x.n)) return;
  const v = fromCatalog(x); v.prep = prep; if (nota) v.d = nota + '\n' + v.d; s.spell.list.push(v);
}

/* ---------- disegno ---------- */
const radio = (nome, val, cur, testo, sub, off) => '<label class="crOpt' + (val === cur ? ' on' : '') + (off ? ' off' : '') + '"' + (off ? ' title="' + esc(off) + '"' : '') + '><input type="radio" name="' + nome + '" value="' + esc(val) + '"' + (val === cur ? ' checked' : '') + (off ? ' disabled' : '') + '><span><b>' + esc(testo) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
const chip = (g, v, on, t, title) => '<button class="crChip' + (on ? ' on' : '') + '" data-chip="' + g + '" data-v="' + esc(v) + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(t) + '</button>';
const testo = d => esc(d).replace(/\n/g, '<br>').replace(/•\s*/g, '<br>• ');
const priv = (p, aperto) => '<details class="lvPriv"' + (aperto ? ' open' : '') + '><summary><b>' + esc(p.n) + '</b>' + (p.sub ? ' <span class="muted small">(' + esc(subNome()) + ')</span>' : '') + '</summary><div class="small">' + testo(p.d) + '</div></details>';

function disegna() {
  if (!box || box.hidden) return;
  const ps = passi(); G.passo = Math.min(G.passo, ps.length - 1);
  const id = ps[G.passo], b = bersaglio(), pr = id === 'riep' ? [] : problemi(id);
  const corpo = { classe: pClasse, pf: pPf, priv: pPriv, asi: pAsi, inc: pInc, riep: pRiep }[id]();
  // ridisegnando lo stesso passo (una scelta) le colonne e gli elenchi degli incantesimi restano dove erano
  const sc = G.ultimoPasso === id ? [...box.querySelectorAll('.crMain, .crRiep, .lvIncL')].map(el => [el.className.split(' ')[0] + '|' + (el.dataset.gr || ''), el.scrollTop]) : [];
  G.ultimoPasso = id;
  box.innerHTML = '<div class="crIn"><div class="crHead"><b>Sali di livello · ' + esc(W.s.nome || '') + ' → ' + esc(b.n) + ' ' + b.a + '</b><span class="muted small">Passo ' + (G.passo + 1) + ' di ' + ps.length + '</span><button class="cbIcon" data-x title="Chiudi senza cambiare niente">✕</button></div>' +
    '<div class="crBar">' + ps.map((p, i) => '<i class="' + (i === G.passo ? 'on' : i < G.passo && !problemi(p).length ? 'ok' : '') + '"></i>').join('') + '</div>' +
    '<div class="crCols"><nav class="crPassi">' + ps.map((p, i) => '<button data-passo="' + i + '" class="' + (i === G.passo ? 'on' : i < G.passo && !problemi(p).length ? 'ok' : '') + '">' + (i === G.passo ? '→ ' : i < G.passo && !problemi(p).length ? '✓ ' : '') + NOMI.passo[p] + '</button>').join('') + '</nav>' +
    '<section class="crMain"><h3>' + NOMI.passo[id] + '</h3>' + corpo + (pr.length ? '<ul class="crPb">' + pr.map(x => '<li>⚠ ' + esc(x) + '</li>').join('') + '</ul>' : '') + '</section>' +
    '<aside class="crRiep">' + riepilogo() + '</aside></div>' +
    '<div class="crFoot"><button class="btn" data-prec' + (G.passo ? '' : ' hidden') + '>Indietro</button><span class="shGrow"></span>' +
    (id !== 'riep' ? '<button class="btn pri" data-succ>Avanti</button>' : '<button class="btn pri" data-sali>Sali al livello ' + (R.level(W.s) + 1) + '</button>') + '</div></div>';
  sc.forEach(([k, v]) => { const [c, g] = k.split('|'), el = box.querySelector('.' + c + (g ? '[data-gr="' + g + '"]' : '')); if (el) el.scrollTop = v; });
}
function riepilogo() {
  const prima = W.s; let dopo = null; try { dopo = applica(clone(W.s)); } catch (e) { dopo = null; }
  const riga = (n, a, b2) => '<tr><td>' + n + '</td><td>' + a + '</td><td><b' + (String(a) !== String(b2) ? ' class="lvSu"' : '') + '>' + b2 + '</b></td></tr>';
  const sl = s => R.autoSlots(s).map((n, i) => (n ? (i + 1) + '°×' + n : '')).filter(Boolean).join(' ') || '—';
  return '<b>Prima e dopo</b><table class="lvTab"><tr class="muted small"><td></td><td>ora</td><td>dopo</td></tr>' +
    riga('Livello', R.level(prima), dopo ? R.level(dopo) : '?') + riga('PF massimi', R.hpMax(prima), dopo ? R.hpMax(dopo) : '?') +
    riga('Competenza', R.fmt(R.prof(prima)), dopo ? R.fmt(R.prof(dopo)) : '?') + riga('CA', R.acValue(prima), dopo ? R.acValue(dopo) : '?') +
    (R.spellAb(prima) || (dopo && R.spellAb(dopo)) ? riga('CD incantesimi', R.spellAb(prima) ? R.spellDC(prima) : '—', dopo && R.spellAb(dopo) ? R.spellDC(dopo) : '—') + riga('Slot', sl(prima), dopo ? sl(dopo) : '?') : '') +
    AB.map(a => (dopo && num(dopo.ab[a]) !== num(prima.ab[a]) ? riga(R.ABIL_NAME[a], prima.ab[a], dopo.ab[a]) : '')).join('') + '</table>' +
    (dopo ? '<p class="small muted">Privilegi nuovi: ' + (dopo.featList.length - prima.featList.length) + ' · Incantesimi nuovi: ' + (dopo.spell.list.length - prima.spell.list.length) + '</p>' : '');
}
function pClasse() {
  const s = W.s, b = bersaglio();
  const esistenti = s.classes.map((c, i) => [c, i]).filter(([c]) => nomeClasse(c.n)).map(([c, i]) => radio('cls', String(i), G.cls, nomeClasse(c.n) + (c.sub ? ' (' + c.sub + ')' : ''), 'dal ' + num(c.lv) + '° al ' + (num(c.lv) + 1) + '° livello'));
  const altre = Object.keys(D.liv.classi).filter(n => !s.classes.some(c => nomeClasse(c.n) === n)).map(n => radio('cls', 'nuova:' + n, G.cls, n, 'multiclasse · serve ' + reqTesto(n), reqOk(n, s) ? '' : 'Servono ' + reqTesto(n)));
  const mc = b.nuova ? dati().mc : null;
  return '<p class="small muted">In quale classe sale il personaggio? Di solito si continua nella stessa; la multiclasse (una classe nuova) richiede 13 nella caratteristica principale.</p><div class="crGrid">' + esistenti.join('') + '</div>' +
    '<details class="lvMc"' + (b.nuova ? ' open' : '') + '><summary>Multiclasse: prendi un livello in un\'altra classe</summary><div class="crGrid">' + altre.join('') + '</div></details>' +
    (mc ? '<div class="crBox small"><b>Entrando nella classe ottieni</b>: dado vita d' + R.CLASSES[b.n].hd + (mc.armi ? ', ' + esc(mc.armi.toLowerCase()) : '') + (mc.arm ? ', ' + esc(mc.arm.toLowerCase()) : '') + (mc.str ? ', ' + esc(mc.str.toLowerCase()) : '') + ' e i privilegi di 1° livello.' +
      (mc.skN ? '<p>Abilità (1): ' + (b.n === 'Bardo' ? R.SKILLS.map(x => x[0]) : D.orig.classi[b.n].sk).map(k => chip('mcSk', k, G.mcSk.includes(k), SKN[k])).join('') + '</p>' : '') + '</div>' : '');
}
function pPf() {
  const b = bersaglio(), hd = b.cl.hd, m = pfMedia(), cos = R.mod(W.s, 'cos');
  return '<p class="small muted">A ogni livello i punti ferita massimi crescono del dado vita della classe (d' + hd + ') più il modificatore di Costituzione (' + R.fmt(cos) + '). Puoi prendere la media, sicura, o tirare il dado.</p>' +
    '<div class="crGrid">' + radio('pfMode', 'media', G.pfMode, 'Media: ' + m, '+' + Math.max(1, m + cos) + ' PF') + radio('pfMode', 'tiro', G.pfMode, 'Tira 1d' + hd, G.pfVal ? 'uscito ' + G.pfVal + ' → +' + Math.max(1, G.pfVal + cos) + ' PF' : 'da 1 a ' + hd) + '</div>' +
    (G.pfMode === 'tiro' ? '<p><button class="btn" data-tirapf' + (G.pfVal ? ' disabled title="Il dado si tira una volta sola"' : '') + '>🎲 Tira 1d' + hd + '</button>' + (G.pfVal ? ' <b class="lvDado">' + G.pfVal + '</b>' : '') + '</p>' : '');
}
function pPriv() {
  const b = bersaglio(), d = dati(), nuovi = privNuovi(), out = [];
  out.push(nuovi.length ? nuovi.map(p => priv(p, nuovi.length <= 2)).join('') : '<p class="muted">A questo livello la classe non dà privilegi nuovi.</p>');
  if (subOra()) {
    const ss = d.sub;
    out.push('<div class="crBox"><p><b>Sottoclasse</b></p><div class="crGrid">' + radio('sub', ss.n, G.sub, ss.n, 'dall\'SRD · ' + ss.priv.map(p => p.lv + '° ' + p.n).join(', ')) +
      '<label class="crOpt' + (G.sub === '' && G.subMano ? ' on' : '') + '"><span><b>Altra (scrivo io)</b><small>Nome della sottoclasse del Manuale; i privilegi li aggiungi nella scheda</small><input data-f="subMano" value="' + esc(G.subMano) + '" maxlength="60" placeholder="Cammino del cuore selvaggio"></span></label></div>' +
      (G.sub ? ss.priv.filter(p => p.lv === 3).map(p => priv(Object.assign({ sub: true }, p), false)).join('') : '') + '</div>');
  }
  if (terraOra()) out.push('<div class="crBox"><p><b>Tipo di terra</b> (decide gli incantesimi del Circolo)</p><p>' + Object.keys(d.sub.terre).map(t => chip('terra', t, G.terra === t, t, Object.entries(d.sub.terre[t]).map(([l, x]) => l + '°: ' + x.join(', ')).join(' · '))).join('') + '</p></div>');
  if (b.n === 'Bardo' && b.a === 3 && subNome() === 'Collegio della Sapienza') out.push('<div class="crBox"><p><b>Competenze bonus</b>: 3 abilità a scelta</p><p>' + R.SKILLS.filter(x => !num(W.s.sk[x[0]])).map(x => chip('mcSk', x[0], G.mcSk.includes(x[0]), x[1])).join('') + '</p></div>');
  if (stileOra()) out.push('<div class="crBox"><p><b>Stile di combattimento</b></p><div class="crGrid">' + D.liv.talenti.filter(t => t.cat === 'Stile di combattimento' && !W.s.featList.some(f => f.n === t.n || f.n === 'Stile di combattimento: ' + t.n)).map(t => radio('stile', t.n, G.stile, t.n, esc(t.d.slice(0, 160)))).join('') + '</div></div>');
  if (maestriaOra()) out.push('<div class="crBox"><p><b>Maestria</b>: competenza raddoppiata in ' + maestriaOra() + ' abilità</p><p>' + R.SKILLS.filter(x => num(W.s.sk[x[0]]) === 1).map(x => chip('maestria', x[0], G.maestria.includes(x[0]), x[1])).join('') + '</p></div>');
  if (padrOra() > 0) out.push('<div class="crBox"><p><b>Padronanza d\'armi</b>: ' + padrOra() + ' arma/e in più</p><p>' + D.armi.filter(a => b.n !== 'Barbaro' || a.tipo === 'mischia').map(a => chip('padr', a.n, G.padr.includes(a.n), a.n + ' (' + a.mast + ')')).join('') + '</p></div>');
  const mano = subOraMano() || (subOra() && G.subMano.trim() && !G.sub);
  out.push('<div class="crBox lvExtra"><p><b>' + (mano ? 'Privilegi di «' + esc(subNome()) + '» al ' + b.a + '° livello' : 'Altri privilegi') + '</b></p>' +
    '<p class="small muted">' + (mano ? 'La sottoclasse non è nell\'SRD: scrivi qui i privilegi che il Manuale le dà a questo livello (nome e cosa fa, con parole tue). Finiscono nella scheda insieme agli altri.' : 'Se a questo livello ottieni qualcosa che non è nell\'elenco (per esempio una supplica occulta o un privilegio del Manuale), aggiungilo qui.') + '</p>' +
    G.extra.map((x, i) => '<div class="crTr"><input data-f="extra.' + i + '.n" value="' + esc(x.n) + '" maxlength="60" placeholder="Nome (es. Rami dell\'albero)"><textarea data-f="extra.' + i + '.d" rows="3" maxlength="1800" placeholder="Cosa fa">' + esc(x.d) + '</textarea><button class="cbIcon" data-exdel="' + i + '" title="Togli">✕</button></div>').join('') +
    '<p><button class="btn small" data-exadd="' + (mano ? 'sub' : '') + '">+ Aggiungi ' + (mano ? 'un privilegio della sottoclasse' : 'un privilegio') + '</button></p></div>');
  if (b.n === 'Warlock' && d.suppliche) { const n = d.suppliche[b.a - 1] - (b.da ? d.suppliche[b.da - 1] : 0); if (n > 0) out.push('<p class="crBox small">Suppliche occulte: ne ottieni <b>' + n + '</b> in più. Aggiungile nella scheda, tra i privilegi.</p>'); }
  return out.join('');
}
function pAsi() {
  const a = G.asi, s = W.s, b = bersaglio();
  const scelte = (g, cur, ok) => AB.map(k => chip(g, k, cur === k, R.ABIL_NAME[k] + ' ' + num(s.ab[k]), ok && !ok(k) ? 'Arriverebbe oltre il massimo' : '')).join('');
  const tali = taliGenerali(), t = D.liv.talenti.find(x => x.n === a.tal), abT = abTalento(t);
  return '<p class="small muted">' + (b.a === 19 ? 'Al 19° livello arriva un Dono epico, oppure un altro talento o l\'aumento delle caratteristiche.' : 'Puoi aumentare le caratteristiche oppure prendere un talento.') + '</p><div class="crGrid">' +
    radio('asiModo', 'asi2', a.modo, '+2 a una caratteristica', 'massimo 20') + radio('asiModo', 'asi11', a.modo, '+1 a due caratteristiche', 'massimo 20') +
    radio('asiModo', 'tal', a.modo, 'Un talento dell\'SRD', tali.map(x => x.n).slice(0, 4).join(', ') + (tali.length > 4 ? '…' : '')) + radio('asiModo', 'mano', a.modo, 'Un talento scritto a mano', 'dal Manuale') + '</div>' +
    (a.modo === 'asi2' ? '<p>+2 a ' + scelte('asiA', a.a, k => num(s.ab[k]) + 2 <= 20) + '</p>' : '') +
    (a.modo === 'asi11' ? '<p>+1 a ' + scelte('asiA', a.a, k => num(s.ab[k]) < 20) + '</p><p>+1 a ' + scelte('asiB', a.b, k => num(s.ab[k]) < 20) + '</p>' : '') +
    (a.modo === 'tal' ? '<div class="crGrid">' + tali.map(x => radio('asiTal', x.n, a.tal, x.n, esc(x.cat + (x.pre ? ' · ' + x.pre : '')))).join('') + '</div>' + (t ? priv(t, true) + (abT.length ? '<p>+1 a ' + abT.map(k => chip('talAb', k, a.talAb === k, R.ABIL_NAME[k] + ' ' + num(s.ab[k]))).join('') + '</p>' : '') : '') : '') +
    (a.modo === 'mano' ? '<div class="crBox"><p><label>Nome del talento <input data-f="asi.manoN" value="' + esc(a.manoN) + '" maxlength="60"></label></p><p><label>Cosa fa<textarea data-f="asi.manoD" rows="3" maxlength="1800">' + esc(a.manoD) + '</textarea></label></p>' +
      '<p class="small">Se dà +1 a una caratteristica: ' + AB.map(k => chip('talAb', k, a.talAb === k, R.ABIL_NAME[k])).join('') + '</p></div>' : '');
}
function pInc() {
  const d = dati(), x = nuoviInc(), cons = d.cons || {}, out = [];
  const lista = (g, sel, lvMin, lvMax, n) => '<p><b>' + (lvMax === 0 ? 'Trucchetti' : g === 'libro' ? 'Libro degli incantesimi' : g === 'arc' ? 'Arcanum mistico' : 'Incantesimi da preparare') + '</b>: scegli ' + n + (lvMax ? ' (fino al ' + lvMax + '° livello)' : '') + ' — ' + (Array.isArray(sel) ? sel.length : sel ? 1 : 0) + ' scelti</p><div class="lvIncL" data-gr="' + g + '">' +
    daLista(d.lista, lvMin, lvMax).filter(c => (g !== 'libro' || !G.prep.includes(c.n)) && (g !== 'prep' || !G.libro.includes(c.n))).map(c => chip(g, c.n, Array.isArray(sel) ? sel.includes(c.n) : sel === c.n, c.n + (c.lv ? ' ' + c.lv + '°' : '') + ((cons.inc || []).concat(cons.tr || []).includes(c.n) ? ' ★' : ''), (c.t ? c.t + ' · ' : '') + String(c.d || '').slice(0, 200))).join('') + '</div>';
  if (x.tr) out.push(lista('tr', G.tr, 0, 0, x.tr));
  if (x.prep) out.push(lista('prep', G.prep, 1, x.max, x.prep));
  if (x.libro) out.push(lista('libro', G.libro, 1, x.max, x.libro));
  if (x.arc) out.push(lista('arc', G.arc, x.arc, x.arc, 1));
  return '<p class="small muted">Gli incantesimi che conosci già non compaiono. Passa sopra un nome per leggere cosa fa.</p>' + out.join('');
}
function pRiep() {
  const tp = tuttiProblemi(), b = bersaglio();
  return '<p>Il personaggio sale al <b>' + (R.level(W.s) + 1) + '° livello</b> (' + esc(b.n) + ' ' + b.a + (subNome() ? ', ' + esc(subNome()) : '') + ').</p>' +
    (tp.length ? '<ul class="crPb">' + tp.map(([p, l]) => l.map(m => '<li><b>' + NOMI.passo[p] + '</b>: ' + esc(m) + ' <button class="btn small" data-vai="' + passi().indexOf(p) + '">Vai a sistemarlo</button></li>').join('')).join('') + '</ul>' : '<p class="crOkT">✓ Tutto pronto. Controlla il confronto a destra e premi «Sali al livello».</p>') +
    '<p class="small muted">Le risorse (ire, slot, incanalare divinità…) si aggiornano da sole con il livello.</p>';
}

/* ---------- eventi ---------- */
const toggle = (arr, v, max) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else if (arr.length < max) arr.push(v); else { arr.shift(); arr.push(v); } };
async function clic(e) {
  const t = e.target.closest('button, a'); if (!t) return;
  const d = t.dataset;
  if (d.x !== undefined) { box.hidden = true; return; }
  if (d.passo !== undefined) { G.passo = Number(d.passo); return disegna(); }
  if (d.vai !== undefined) { G.passo = Number(d.vai); return disegna(); }
  if (d.prec !== undefined) { G.passo = Math.max(0, G.passo - 1); return disegna(); }
  if (d.succ !== undefined) { const pb = problemi(passi()[G.passo]); if (pb.length) return toast(pb[0], true); G.passo++; return disegna(); }
  if (d.sali !== undefined) return sali();
  if (d.exadd !== undefined) { G.extra.push({ n: '', d: '', sub: d.exadd === 'sub' }); disegna(); const n = box.querySelectorAll('.lvExtra input'); if (n.length) n[n.length - 1].focus(); return; }
  if (d.exdel !== undefined) { G.extra.splice(Number(d.exdel), 1); return disegna(); }
  if (d.tirapf !== undefined) {
    if (G.pfVal) return;
    const hd = bersaglio().cl.hd, r = await roll('1d' + hd, 'Punti ferita: dado vita (livello ' + (R.level(W.s) + 1) + ')');
    G.pfVal = r && r.total ? Math.max(1, Math.min(hd, r.total)) : 1 + Math.floor(Math.random() * hd);
    return disegna();
  }
  if (d.chip) {
    const g = d.chip, v = d.v, x = nuoviInc();
    if (g === 'mcSk') toggle(G.mcSk, v, bersaglio().nuova ? num(dati().mc.skN) : 3);
    else if (g === 'maestria') toggle(G.maestria, v, maestriaOra());
    else if (g === 'padr') toggle(G.padr, v, padrOra());
    else if (g === 'tr') toggle(G.tr, v, x.tr);
    else if (g === 'prep') { toggle(G.prep, v, x.prep); G.libro = G.libro.filter(n => n !== v); }
    else if (g === 'libro') { toggle(G.libro, v, x.libro); G.prep = G.prep.filter(n => n !== v); }
    else if (g === 'arc') G.arc = v;
    else if (g === 'terra') G.terra = v;
    else if (g === 'asiA') G.asi.a = v;
    else if (g === 'asiB') G.asi.b = v;
    else if (g === 'talAb') G.asi.talAb = G.asi.talAb === v ? '' : v;
    return disegna();
  }
}
function cambia(e) {
  const t = e.target; if (t.type !== 'radio') return;
  const n = t.name, v = t.value;
  if (n === 'cls') { if (G.cls !== v) { const pm = G.pfMode; G = Object.assign({}, G, { cls: v, pfVal: 0, pfMode: pm, sub: '', subMano: '', terra: '', stile: '', maestria: [], padr: [], mcSk: [], tr: [], prep: [], libro: [], arc: '', extra: [], asi: { modo: 'asi2', a: '', b: '', tal: '', talAb: '', manoN: '', manoD: '' } }); } }
  else if (n === 'pfMode') G.pfMode = v;
  else if (n === 'sub') { G.sub = v; G.subMano = ''; }
  else if (n === 'stile') G.stile = v;
  else if (n === 'asiModo') { G.asi.modo = v; G.asi.talAb = ''; }
  else if (n === 'asiTal') { G.asi.tal = v; G.asi.talAb = ''; }
  disegna();
}
function scrive(e) {
  const t = e.target, f = t.dataset.f; if (!f) return;
  if (f === 'subMano') { G.subMano = t.value; if (t.value) G.sub = ''; }
  else if (f.startsWith('asi.')) G.asi[f.slice(4)] = t.value;
  else if (f.startsWith('extra.')) { const [, i, k] = f.split('.'); if (G.extra[i]) G.extra[i][k] = t.value; }
  // gli avvisi si aggiornano mentre scrivi, senza ridisegnare i campi (il cursore resta dov'è)
  const pr = problemi(passi()[G.passo]), main = box.querySelector('.crMain'); let ul = main && main.querySelector(':scope > .crPb');
  if (!main) return;
  if (!pr.length) { if (ul) ul.remove(); return; }
  if (!ul) { ul = document.createElement('ul'); ul.className = 'crPb'; main.appendChild(ul); }
  ul.innerHTML = pr.map(x => '<li>⚠ ' + esc(x) + '</li>').join('');
}
function sali() {
  const tp = tuttiProblemi(); if (tp.length) { toast(tp[0][1][0], true); G.passo = passi().indexOf(tp[0][0]); return disegna(); }
  const prima = R.level(W.s), pf = R.hpMax(W.s);
  applica(W.s); autoPresets(); touch(); render();
  box.hidden = true;
  toast('Livello ' + (prima + 1) + '! PF massimi ' + pf + ' → ' + R.hpMax(W.s));
}
