// Plancia del personaggio (solo giocatori), in cima al pannello destro.
// Chiusa: striscia con ritaglio della pedina, nome, PF (+ temporanei), CA, una carica e livello.
// Aperta: vetrina in stile gioco di ruolo — figura con le caselle dell'equipaggiamento (solo da guardare), CA,
// Mischia e Distanza cliccabili, barra rapida personalizzabile, cariche e slot, riposi, zaino a griglia con il peso.
// I dati sono quelli della scheda del personaggio (stesso documento: nel tavolo o nell'account): la plancia li legge
// e cambia solo ciò che si usa giocando (PF, cariche, slot, quantità) e le sue scelte (campo hud della scheda).
import { ICONE, ic } from '../icone.js';
import * as MT from './mattoncini.js';
import { db, doc, setDoc, onSnapshot, updateDoc, serverTimestamp, collection, query, where } from '../firebase.js';
import { avviaArea } from './areamira.js';
import { formaIncantesimo } from './azionimostri.js';
import { $, S, tid, isGm, hooks, on, emit, toast, errMsg, esc, phone, confirmInline, memberName, select } from './stato.js';
import * as R from './regole.js';
import { fill, sheetRef, restSheet } from './scheda.js';
import { spellFormula, tipoIncantesimo, gittataIncantesimo, controllaIncantesimo } from './incantesimi.js';
import { fineDaTesto } from './condregole.js';
import { stealthDis, strengthShort, weaponOf, isRangedWeapon, fromWeapon, loadEquip, togliArmatura, indossaArmatura } from './equipaggiamento.js';
import { itemIcon, itemPic, rarCls } from './oggettiimg.js';
import { armaDaNomi } from './creature3d.js';
import { setArmaAuto, setModelloPg, daSalvare, isDown, isPlayer } from './pedine.js';
import { turnoKey, mioTurno, combatOn, iniGiaTirata } from './combattimento.js';
import { scegliBersaglio } from './attacchi.js';
import * as K from './condizioni.js';
import { auto, planciaMia } from './regoleauto.js';
import { avviaMuovi, fineMuovi, MV, proneMuovi } from './movimento.js';
import { provocherebbe } from './opportunita.js';
import { LUCI, luceSu } from './luci.js';
import { dsState, dsCount } from './tirimorte.js';
import { notaTiro } from './perche.js';
import { tsDaTirare } from './effettiatempo.js';

const box = $('plancia');
const P = { id: null, key: '', ref: null, unsub: null, s: null, pers: false, menu: null, ctx: null, bg: {}, drag: null, adv: 0, tab: 'tutto', eco: { key: '', az: false, bo: false, re: false, mv: 0 } };
const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const OPEN_KEY = 'tv_plancia';
const isOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch (e) { return false; } };
const setOpen = v => { try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch (e) { /* niente */ } };
const svg = (n, s = 18, col) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 512 512" aria-hidden="true"' + (col ? ' style="color:' + col + '"' : '') + '>' + (ICONE[n] || ICONE.oggetti) + '</svg>';

/* ---------- quale pedina ---------- */
const myToks = () => S.tokens.filter(t => t.owner === S.user.uid && !t.mon);
function pickTok() {
  const m = myToks(); if (!m.length) return null;
  return m.find(t => t.id === S.selected) || m.find(t => t.char) || m[0];
}
const tok = () => S.tokens.find(t => t.id === P.id);
function watch() {
  if (!box) return;
  if (!S.user || isGm()) { stop(); box.hidden = true; return; }
  const t = pickTok();
  const key = t ? t.id + '|' + (t.char ? t.char.u + '/' + t.char.c : '') : '';
  if (key !== P.key) {
    stop(); P.key = key; P.id = t ? t.id : null;
    if (t && hooks.pgAttivo) hooks.pgAttivo(t.id);     // vista 3D: la telecamera passa al personaggio scelto
    if (t) {
      P.ref = sheetRef(t);
      loadEquip();                                   // serve per riconoscere le armi dello zaino (trascinamento)
      P.unsub = onSnapshot(P.ref, sn => { P.s = sn.exists() ? fill(sn.data(), tok() || {}) : null; draw(); armaInMano(); if (P.s && tok() && tok().owner === S.user.uid) sincPedina(P.s); }, () => { P.s = null; draw(); });
    }
  }
  draw();
}
// in 3D la creatura della pedina tiene in mano l'arma di Mischia (o della seconda mano), lo scudo e, senza armi da
// mischia, l'arco della Distanza (campo «ara» della pedina, se il giocatore non ha scelto l'arma a mano)
function armaInMano() {
  const t = tok(); if (!t || !P.s) return;
  const s = P.s, h = hud(), at = i => (i >= 0 && s.atk && s.atk[i] ? s.atk[i].n : '');
  // in mano quella del momento (stile Baldur's Gate 3): l'arma a distanza se l'ultimo attacco è stato a distanza. Lo scudo
  // della seconda mano resta al braccio, tranne con le armi a due mani (arco, balestra): prima spariva con qualsiasi
  // arma a distanza e rimetterlo nella casella non serviva a niente
  let a3;
  if (manoAttiva(h) === 'rng' && at(h.rng)) {
    const r = armaDaNomi([at(h.rng)]);
    a3 = !r ? armaDaNomi([h.eq.mano2]) : R.dueMani(s.atk[h.rng]) || /^(arco|balestra)/.test(r) ? r : armaDaNomi([at(h.rng), h.eq.mano2]);
  } else a3 = armaDaNomi([at(h.mel), h.eq.mano2, at(h.rng)]);
  if (a3 && !a3.includes('+') && !/^(arco|balestra)/.test(a3) && R.secondaMano(s) && !/scudo/i.test(R.secondaMano(s))) a3 += '+una';   // la seconda mano tiene altro: a una mano
  setArmaAuto(t.id, a3);
  // modello 3D della pagina del personaggio sulla sua pedina (solo per i personaggi dell'account)
  if (t.char) setModelloPg(t.id, s.m3url || '', s.m3h);
}
function stop() { if (P.unsub) P.unsub(); P.unsub = null; P.s = null; P.ref = null; P.id = null; P.key = ''; P.menu = null; }

/* ---------- scelte della plancia (scheda.hud) ---------- */
const SLOT_IC = { testa: 'elmo', mantello: 'mantello', armatura: 'armatura', guanti: 'guanti', stivali: 'stivali', amuleto: 'collana', anello1: 'anello', anello2: 'anello',
  cintura: 'cintura', mano2: 'scudo', munizioni: 'munizioni', mischia: 'mischia', distanza: 'distanza' };
// caselle dell'equipaggiamento (scheda.hud.eq): 5 a sinistra, 4 a destra, seconda mano e munizioni in basso.
// In basso ci sono anche Mischia e Distanza, che sono gli attacchi delle carte sotto (hud.mel e hud.rng).
const SLOTS = [['testa', 'Testa'], ['mantello', 'Mantello'], ['armatura', 'Armatura'], ['guanti', 'Guanti'], ['stivali', 'Stivali'],
  ['amuleto', 'Amuleto'], ['anello1', 'Anello'], ['anello2', 'Anello'], ['cintura', 'Cintura'], ['mano2', 'Seconda mano'], ['munizioni', 'Munizioni']];
const WSLOT = { mischia: ['mel', 'Mischia'], distanza: ['rng', 'Distanza'] };
// DA FARE (decisione di Giuseppe, 9 dicembre): armi a due mani (seconda mano occupata) e versatili (danni a due mani
// quando la seconda mano è vuota) — per ora la vetrina non ne tiene conto.
function hud() {
  const s = P.s, h = Object.assign({ fav: null, mel: null, rng: null, fig: 'big', eqOn: true, resOn: true, invOn: true, eq: {} }, s.hud || {});
  h.eq = Object.assign({}, h.eq || {});
  if (h.eq.armatura === undefined && s.ac && s.ac.arm) h.eq.armatura = s.ac.arm;   // svuotata a mano: '' e resta vuota          // l'armatura della scheda, se non scelta a mano
  if (!h.eq.mano2 && s.ac && s.ac.shield) h.eq.mano2 = 'Scudo';   // lo scudo spuntato nella scheda
  if (!Array.isArray(h.fav)) h.fav = defaultFav(s);
  if (h.mel === null || (h.mel >= 0 && !s.atk[h.mel])) h.mel = s.atk.findIndex(w => !isRanged(w));
  if (h.rng === null || (h.rng >= 0 && !s.atk[h.rng])) { h.rng = s.atk.findIndex(isRanged); if (h.rng < 0) h.rng = s.atk.findIndex(isThrown); }
  return h;
}
// Armi stile Baldur's Gate 3: si attacca solo con le armi equipaggiate (Mischia e Distanza, insieme nella barra);
// passare dall'una all'altra è gratis (clic sull'attacco: la impugna da sola, campo hud.mano 'mel' | 'rng');
// le armi dello zaino non compaiono e in combattimento equipaggiarne una costa l'Azione. Gli attacchi che non sono
// armi del catalogo (artigli, morso, attacchi scritti a mano) restano sempre.
// l'attacco dell'arma nella seconda mano (casella «2ª mano»), se è un'arma: quello della scheda con lo stesso nome o
// quello del catalogo; ai danni niente modificatore di caratteristica
function armaSeconda(s, h) {
  const n = h.eq && h.eq.mano2; if (!n || /scudo/i.test(n)) return null;
  const it = s.inv.items.find(x => low(x.n) === low(n)), wp = weaponOf(it || { n }); if (!wp) return null;
  const w = s.atk.find(x => low(x.n) === low(n)) || Object.assign(fromWeapon(wp), { n });
  // Combattere con due armi: il modificatore torna nei danni della seconda arma
  return Object.assign({}, w, { addMod: auto('passivi') && R.ha(s, 'Combattere con due armi'), dmg2: '' });
}
// portata e gittata di un'arma per il controllo del bersaglio (attacchi.js): solo per le armi che si conoscono (catalogo,
// o proprietà scritte nella nota); gli attacchi scritti a mano senza proprietà non si controllano.
// In Mischia: 1,5 m (3 m con «Portata»), e se è da lancio oltre la portata la si lancia con la sua gittata.
function raggio(w, dist) {
  const nota = String(w.note || '') + ' ' + String((weaponOf({ n: w.n, cat: w.cat }) || {}).prop || '');
  const g = nota.match(/gittata ([\d,]+)\/([\d,]+)/i), gitt = g ? [parseFloat(g[1].replace(',', '.')), parseFloat(g[2].replace(',', '.'))] : null;
  if (!eArma(w) && !/portata|gittata/i.test(nota)) return {};
  if (dist) return { mischia: false, distanza: true, gitt, kind: 'arco' };   // a distanza (anche un'arma lanciata): animazione del tiro
  // in mischia si colpisce solo entro la portata: per lanciarla si usa la casella Distanza
  return { mischia: true, portata: /\bportata\b/i.test(nota) ? 3 : 1.5 };
}
// arma «Due mani» con la seconda mano occupata (scudo, torcia, un'altra arma): non si attacca
const dueManiMsg = (s, w) => (w.n || 'Quest\'arma') + ' è a due mani: togli «' + R.secondaMano(s) + '» dalla seconda mano per attaccare';
const manoAttiva = h => (h.mano === 'rng' && h.rng >= 0) || h.mel < 0 ? 'rng' : 'mel';
const eArma = w => !!(weaponOf({ n: w.n, cat: w.cat }) || (P.s && weaponOf(P.s.inv.items.find(x => low(x.n) === low(w.n)))));   // anche rinominata («Ascia arrugginita»)
// armi a distanza (munizioni); quelle da lancio valgono per la mischia e, se non c'è altro, anche per la distanza
const isRanged = w => /munizioni/i.test(String(w.note || '')) || (w.ab === 'des' && !/lancio/i.test(String(w.note || '')));
const isThrown = w => /lancio/i.test(String(w.note || ''));
// dove può andare un oggetto dello zaino trascinato: le armi (dal catalogo) in Mischia, 2ª mano e/o Distanza,
// il resto riconosciuto dal nome; un oggetto che non si riconosce può andare in tutte le caselle del corpo
const SLOT_RX = [['munizioni', /^(aghi|frecc|proiettil|quadrell|dard)|munizion/i], ['mano2', /scudo|torc|lantern|candel|lampad/i],
  ['testa', /elmo|cappell|corona|diadem|cerchiet|fascia|occhial|lenti|maschera|cappuccio|copricapo|turbante|tiara/i],
  ['mantello', /mantell|\bcappa\b|\bmanto\b/i], ['guanti', /guant|manopol|bracciali|bracciale|polsier/i], ['stivali', /stival|calzar|scarp|pantofol|sandal/i],
  ['amuleto', /amulet|collan|medaglion|pendent|talisman|scarabeo|periapt|ciondol|spilla/i], ['anello', /anell/i], ['cintura', /cintur|\bcinto\b/i],
  ['armatura', /armatura|corazza|cotta|giaco|brigantin|piastre/i]];
const BODY = ['testa', 'mantello', 'armatura', 'guanti', 'stivali', 'amuleto', 'anello1', 'anello2', 'cintura', 'mano2'];
function slotsFor(it) {
  if (!it) return [];
  const w = !it.nonId && weaponOf(it);
  if (w) { const out = []; if (w.tipo !== 'distanza') out.push('mischia', 'mano2'); if (isRangedWeapon(w)) out.push('distanza'); return out; }
  const txt = it.nonId ? String(it.n) : it.n + ' ' + (it.cat || ''), hit = SLOT_RX.find(([, rx]) => rx.test(txt));
  return hit ? (hit[0] === 'anello' ? ['anello1', 'anello2'] : [hit[0]]) : consumable(it) ? [] : BODY;
}
// oggetti che si consumano usandoli: «Usa» nel menu e posto nella barra rapida
const CONS_RX = /pozion|pergamen|filtro|elisir|\bolio\b|veleno|antidoto|acqua santa|fuoco dell|razion|torc|candel|kit del guaritore|bacc|polvere|unguento|acido|biglie|^(aghi|frecc|proiettil|quadrell|dard)|munizion/i;
const consumable = it => !!it && CONS_RX.test(it.n + ' ' + (it.cat || ''));
const low = x => String(x || '').toLowerCase();
// caselle dove l'oggetto è messo adesso (nome uguale)
function whereIs(it, h) {
  const s = P.s, n = low(it.n), out = Object.keys(h.eq).filter(k => h.eq[k] && low(h.eq[k]) === n);
  if (h.mel >= 0 && s.atk[h.mel] && low(s.atk[h.mel].n) === n) out.push('mischia');
  if (h.rng >= 0 && s.atk[h.rng] && low(s.atk[h.rng].n) === n) out.push('distanza');
  return out;
}
const slotName = k => (WSLOT[k] || SLOTS.find(x => x[0] === k) || [, k])[1];
// mette l'oggetto i dello zaino nella casella k (un'arma in Mischia/Distanza diventa l'attacco di quella carta)
// in combattimento prendere un'arma dallo zaino (Mischia, 2ª mano, Distanza) si fa nel proprio turno e costa l'Azione
function costoCambio(k, it) {
  const t = tok();
  if (!(WSLOT[k] || k === 'mano2') || !t || !combatOn() || !(S.combatToks && S.combatToks.has(t.id))) return true;
  if (!weaponOf(it) && !/scudo/i.test(it.n)) return true;
  if (!mioTurno(t.id)) { toast('In combattimento cambi arma solo nel tuo turno', true); return false; }
  if (eco().az) { toast('Hai già usato l\'Azione: prendere un\'arma dallo zaino la richiede', true); return false; }
  usaEco('az'); toast('Hai usato l\'Azione per prendere ' + it.n);
  return true;
}
// luce in mano e armi a due mani non vanno insieme: con un'arma che si usa per forza a due mani (in mano adesso) non
// si mette una luce nella 2ª mano, e con una luce nella 2ª mano non si prende un'arma a due mani. Le versatili sì:
// con la luce in mano fanno i danni a una mano (R.twoHanded). Il Master può comunque dare luce a chiunque (luci.js)
const luceNome = R.luceDaNome;
function dueManiConLuce(k, it) {
  const s = P.s, h = hud();
  if (k === 'mano2' && luceNome(it.n)) {
    const w = s.atk[manoAttiva(h) === 'rng' ? h.rng : h.mel];
    if (w && R.dueMani(w)) { toast(w.n + ' si usa a due mani: per tenere ' + it.n + ' prima prendi un\'arma a una mano', true); return true; }
  }
  if (WSLOT[k] && luceNome((h.eq || {}).mano2)) {
    const wp = s.atk.find(x => low(x.n) === low(it.n)) || (weaponOf(it) && fromWeapon(weaponOf(it)));
    if (wp && R.dueMani(wp)) { toast(it.n + ' si usa a due mani: prima togli ' + h.eq.mano2 + ' dalla 2ª mano', true); return true; }
  }
  return false;
}
function putIn(k, i) {
  const s = P.s, it = s.inv.items[i], h = hud(); if (!it) return;
  if (dueManiConLuce(k, it)) return;
  if (!costoCambio(k, it)) return;
  if (WSLOT[k]) {
    const a = WSLOT[k][0]; let j = s.atk.findIndex(x => low(x.n) === low(it.n));
    const patch = {};
    if (j < 0) { const wp = weaponOf(it); if (!wp) return; s.atk = s.atk.concat([Object.assign(fromWeapon(wp), { n: it.n })]); j = s.atk.length - 1; patch.atk = s.atk; }
    s.hud = Object.assign({}, h, { [a]: j, mano: a === 'rng' ? 'rng' : 'mel' }); patch.hud = s.hud; draw();
    return save(patch).then(() => toast(it.n + ' → ' + slotName(k)));
  }
  const eq = Object.assign({}, h.eq);
  if (num(it.q) <= 1) Object.keys(eq).forEach(x => { if (low(eq[x]) === low(it.n)) eq[x] = ''; });   // uno solo: si sposta
  eq[k] = it.n;
  return saveHud({ eq });
}
// toglie dalle caselle (l'oggetto resta nello zaino)
function takeOut(keys) {
  const h = hud(), eq = Object.assign({}, h.eq), patch = { eq };
  keys.forEach(k => { if (WSLOT[k]) patch[WSLOT[k][0]] = -1; else eq[k] = ''; });
  return saveHud(patch);
}
function defaultFav(s) {
  const f = [];
  s.res.slice(0, 3).forEach((r, i) => f.push('res:' + i));
  s.inv.items.forEach((it, i) => { if (/pozione/i.test(it.n) && f.length < 6) f.push('item:' + i); });
  if (f.length < 6) f.push('ini');
  return f;
}
async function saveHud(patch) {
  const h = Object.assign({}, P.s.hud || {}, patch), f = { hud: h };
  // lo scudo nella seconda mano è quello della CA (scheda): messo o tolto dalla plancia, la CA cambia con lui
  const sc = /scudo/i.test(String((h.eq || {}).mano2 || ''));
  if (patch.eq && P.s.ac && !!P.s.ac.shield !== sc) { P.s.ac = Object.assign({}, P.s.ac, { shield: sc }); f['ac.shield'] = sc; }
  // lo stesso per l'armatura: tolta dalla casella, la CA torna senza armatura (niente svantaggi né divieto di lanciare);
  // rimessa (o messa un'altra del catalogo), la CA torna quella dell'armatura
  const eqPrima = ((P.s.hud || {}).eq || {}).armatura, prima = eqPrima === undefined ? ((P.s.ac || {}).arm || '') : eqPrima;
  if (patch.eq && 'armatura' in patch.eq && String(patch.eq.armatura || '') !== String(prima || '')) {
    const n = patch.eq.armatura, ac = Object.assign({}, P.s.ac || {}), s2 = Object.assign({}, P.s, { ac });
    const cambia = !n ? togliArmatura(s2) : (ac.arm || '').toLowerCase() !== String(n).toLowerCase() && indossaArmatura(s2, n);
    if (cambia) { P.s.ac = s2.ac; f.ac = s2.ac; delete f['ac.shield']; toast(n ? 'Indossi ' + n + ': CA ' + R.acValue(P.s) : 'Senza armatura: CA ' + R.acValue(P.s)); }
  }
  P.s.hud = h; draw(); armaInMano();
  try { await updateDoc(P.ref, f); } catch (er) { toast(errMsg(er), true); }
}
async function save(fields) {
  try { await updateDoc(P.ref, fields); } catch (er) { toast(errMsg(er), true); }
}

/* ---------- azioni ---------- */
const exh = t => Math.max(num(((t || {}).conds || {}).indebolimento), num(((t || {}).scond || {}).indebolimento));
const label = l => String(l).slice(0, 40);
const roll = (f, l, opt) => hooks.roll ? hooks.roll(f, label(l), undefined, opt) : null;
function setHp(v) {
  const t = tok(); if (!t || !hooks.changeTok) return;
  // i PF temporanei (sulla pedina, t.thp) li consuma cambiaPf (pedine.js → condregole.js, regolePf)
  const s = P.s, cur = num(t.hp), mx = s ? R.hpMax(s) : (t.maxHp || cur);
  const hp = Math.min(mx, v);
  if (hooks.cambiaPf) hooks.cambiaPf(t.id, hp); else hooks.changeTok(t.id, { hp: Math.max(0, hp) });   // tiri contro la morte (danni a 0, cure)
}
/* ---------- concentrazione (regole 2024) ----------
   Danni mentre ti concentri: TS di Costituzione, CD 10 o metà dei danni (massimo 30). A 0 PF o incapacitato finisce. */
const concCD = dmg => Math.min(30, Math.max(10, Math.floor(dmg / 2)));
function finisciConc(perche) {
  const s = P.s; if (!s || !s.conc) return;
  toast('Concentrazione su ' + s.conc + ' finita: ' + perche, true);
  if (hooks.incFinito && P.id) hooks.incFinito(P.id, s.conc);   // con lei finiscono le condizioni che dava (effettiatempo.js)
  s.conc = ''; save({ conc: '' }); if (hooks.chat) hooks.chat((s.nome || 'Il personaggio') + ' perde la concentrazione (' + perche + ')');
  draw();
}
function controllaConc(t) {
  const s = P.s, hp = num(t.hp), prima = P.hpPrima && P.hpPrima.id === t.id ? P.hpPrima.hp : undefined;
  P.hpPrima = { id: t.id, hp };
  if (!s || !s.conc || !auto('conc')) { P.concTS = null; return; }
  if ((num(t.maxHp) > 0 && hp <= 0) || K.incapacitato(t)) return finisciConc(hp <= 0 ? 'a 0 punti ferita' : K.incapacitato(t).toLowerCase());
  if (prima !== undefined && hp < prima) {
    const cd = concCD(prima - hp);
    P.concTS = { cd: Math.max(cd, P.concTS ? P.concTS.cd : 0), n: (P.concTS ? P.concTS.n : 0) + 1 };
    toast('Hai subito ' + (prima - hp) + ' danni mentre ti concentri su ' + s.conc + ': TS di Costituzione CD ' + cd);
  }
}
function controllaIra(t) {
  const s = P.s; if (!auto('durate') || !R.attivo(s, 'ira')) return;
  const perche = K.incapacitato(t) ? K.incapacitato(t).toLowerCase() : (s.ac || {}).mode === 'heavy' ? 'con l\'armatura pesante' : num(t.maxHp) > 0 && num(t.hp) <= 0 ? 'a 0 punti ferita' : '';
  if (!perche) return;
  delete s.attivi.ira; save({ attivi: s.attivi }); sincPedina(s);
  toast('Ira finita: ' + perche, true);
}
async function tiraConc() {
  const s = P.s, c = P.concTS; if (!s || !c) return;
  P.concTS = null; drawBar();
  const adv = s.concAdv ? 1 : 0, r = await roll(R.d20(R.saveBonus(s, 'cos'), adv, exh(tok())), 'TS concentrazione (CD ' + c.cd + ')');
  if (!r || typeof r.total !== 'number') return;
  if (r.total >= c.cd) toast('Concentrazione mantenuta (' + r.total + ' contro CD ' + c.cd + ')'); else finisciConc('TS fallito, ' + r.total + ' contro CD ' + c.cd);
}
// vantaggio e svantaggio: uno qualsiasi di ciascuno si annullano
const unisci = (...v) => { const p = v.some(x => x > 0), m = v.some(x => x < 0); return p && m ? 0 : p ? 1 : m ? -1 : 0; };
// stati attivi (Ira, Attacco irruento, Attacco furtivo, Stregoneria innata): la scheda li ricorda, la pedina li mostra al Master
function sincPedina(s) {
  const t = tok(); if (!t || !hooks.changeTok || !s) return;
  const d = R.datiPedina(s);
  // PF temporanei di prima (nella scheda): ora stanno sulla pedina, dove li consuma qualsiasi danno
  if (num(s.thp) > 0) { if (!num(t.thp)) hooks.changeTok(t.id, { thp: Math.min(999, Math.floor(num(s.thp))) }); s.thp = 0; save({ thp: 0 }); }
  if (JSON.stringify(t.rx || []) !== JSON.stringify(d.rx) || JSON.stringify(t.st || {}) !== JSON.stringify(d.st)) hooks.changeTok(t.id, d);
}
function statoAttiva(k) {
  const s = P.s; if (!s) return;
  const st = R.statiDisponibili(s).find(x => x.k === k); if (!st) return;
  const on_ = !R.attivo(s, k);
  const t = tok();
  if (!on_ && k === 'ira' && auto('durate') && combatOn() && t && mioTurno(t.id) && !P.iraOk) {
    if (!libera('bo')) return;
    usaEco('bo'); P.iraOk = true; drawBar();
    return toast('Ira prolungata (azione bonus): dura fino alla fine del tuo prossimo turno');
  }
  if (on_ && k === 'ira') { P.iraNuova = true; P.iraOk = false; }
  if (on_ && k === 'brutale') return scegliBrutale(s);
  if (on_ && k === 'furtivo' && auto('ladro') && R.effettiAstuti(s).length) setTimeout(() => scegliAstuto(s), 50);   // dopo l'attivazione
  if (on_ && st.eco && !libera(st.eco)) return;
  if (on_ && st.res) {
    const i = s.res.findIndex(r => st.res.test(String(r.n || '')));
    if (i >= 0 && R.resMax(s, s.res[i]) > 0 && R.resLeft(s, s.res[i]) <= 0) return toast(st.n + ': nessun utilizzo rimasto (si recupera col riposo)', true);
    if (i >= 0) s.res[i].u = num(s.res[i].u) + 1;
  }
  if (on_ && st.eco) usaEco(st.eco);
  s.attivi = Object.assign({}, s.attivi || {}, { [k]: on_ });
  if (!on_) delete s.attivi[k];
  save({ attivi: s.attivi, res: s.res }); sincPedina(s); draw();
  toast(st.n + (on_ ? ': attiva' : ': finita'));
  // Balzo istintivo (barbaro 7): entrando in ira ti muovi fino a metà della velocità (non conta nel movimento del turno)
  if (on_ && k === 'ira' && auto('barbaro') && R.classLevel(s, 'Barbaro') >= 7 && R.ha(s, 'Balzo istintivo') && t && !K.fermo(t)) {
    const m = Math.floor(velocita(s, t) / 2 / 1.5) * 1.5;
    if (m >= 1.5) { if (MV.on) fineMuovi(); toast('Balzo istintivo: puoi muoverti fino a ' + m.toLocaleString('it-IT') + ' m (non conta nel movimento del turno)'); avviaMuovi(t, m, () => draw()); }
  }
}
// Colpo astuto (ladro 5): attivato l'Attacco furtivo, si può rinunciare a dadi per un effetto (due dall'11)
async function scegliAstuto(s) {
  const n = R.furtivoDadi(s), scelti = [];
  for (let i = 0; i < R.quantiAstuti(s); i++) {
    const resto = n - scelti.reduce((t, k) => t + R.EFFETTI_ASTUTI.find(e => e[0] === k)[2], 0);
    const el = R.effettiAstuti(s).filter(e => !scelti.includes(e[0]) && e[2] < resto).map(e => [e[0], e[1] + ' (−' + e[2] + 'd6)', e[5]]);
    if (!el.length) break;
    const k = await scegli('Colpo astuto' + (i ? ' · secondo effetto' : '') + ': rinunci a dadi dell\'Attacco furtivo (ne hai ' + resto + 'd6) · CD ' + R.cdAstuto(s), [['', 'Nessuno', 'tutti i dadi ai danni']].concat(el));
    if (!k) break;
    scelti.push(k);
  }
  if (!P.s || !R.attivo(P.s, 'furtivo')) return;
  if (scelti.length) P.s.attivi.astuto = scelti.join('+'); else delete P.s.attivi.astuto;
  save({ attivi: P.s.attivi }); sincPedina(P.s); draw();
  if (scelti.length) toast('Colpo astuto: ' + scelti.map(k => R.EFFETTI_ASTUTI.find(e => e[0] === k)[1]).join(' e ') + ' · Attacco furtivo ' + (R.furtivoDadi(s) - R.costoAstuto(P.s)) + 'd6');
}
// mezzo movimento senza attacchi di opportunità (Spostamento tattico, Ritirata del Colpo astuto): Disimpegno solo per quel tratto
function muoviSenzaOA(s, t, perche) {
  const m = Math.floor(velocitaBase(s, t) / 2 / 1.5) * 1.5, giaD = R.attivo(s, 'disimpegno');
  if (m < 1.5) return;
  if (!giaD) { s.attivi = Object.assign({}, s.attivi || {}, { disimpegno: true }); save({ attivi: s.attivi }); sincPedina(s); }
  if (MV.on) fineMuovi();
  toast(perche + ': fino a ' + m.toLocaleString('it-IT') + ' m senza attacchi di opportunità (non conta nel movimento)');
  avviaMuovi(t, m, () => draw());
  const fine = () => { if (MV.on) return setTimeout(fine, 400); if (!giaD && P.s) { delete P.s.attivi.disimpegno; save({ attivi: P.s.attivi }); sincPedina(P.s); draw(); } };
  setTimeout(fine, 400);
}
// Colpo brutale (barbaro 9): con l'Attacco irruento attivo si sceglie l'effetto (due dal 17); il prossimo attacco con la
// Forza rinuncia al vantaggio e, se colpisce, +1d10 (2d10) e l'effetto (lotta.js, dal Master)
async function scegliBrutale(s) {
  if (!R.attivo(s, 'irruento')) return toast('Colpo brutale: prima usa l\'Attacco irruento (serve il suo vantaggio, a cui rinunci)', true);
  const due = R.classLevel(s, 'Barbaro') >= 17, el = R.effettiBrutali(s);
  const scelti = [];
  for (let i = 0; i < (due ? 2 : 1); i++) {
    const k = await scegli('Colpo brutale' + (due ? ' · effetto ' + (i + 1) + ' di 2' : '') + ': +' + R.brutaleDadi(s) + ' se colpisce', el.filter(e => !scelti.includes(e[0])).map(e => [e[0], e[1], e[2]]));
    if (!k) return;
    scelti.push(k);
  }
  s.attivi = Object.assign({}, s.attivi || {}, { brutale: scelti.join('+') });
  save({ attivi: s.attivi }); sincPedina(s); draw();
  toast('Colpo brutale sul prossimo attacco con la Forza: ' + scelti.map(k => R.EFFETTI_BRUTALI.find(e => e[0] === k)[1]).join(' e '));
}
// finestrella di scelta (Colpo brutale, Difesa paziente, Passo del vento): [[k, nome, spiegazione]] → k o null
function scegli(titolo, opz) {
  return new Promise(res => {
    const m = $('modal'), body = $('modalBody');
    body.innerHTML = '<h3 style="margin-top:0"></h3><div class="sceltaL">' + opz.map(o => '<button class="btn" data-k="' + esc(o[0]) + '"><b>' + esc(o[1]) + '</b><small>' + esc(o[2] || '') + '</small></button>').join('') + '</div>' +
      '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-k="">Annulla</button></div>';
    body.querySelector('h3').textContent = titolo;
    m.hidden = false;
    let fatto = false;
    const chiudi = k => { if (fatto) return; fatto = true; clearInterval(iv); m.hidden = true; if (body.onclick === clic) body.onclick = null; res(k || null); };
    const clic = e => { const b = e.target.closest('[data-k]'); if (b) chiudi(b.dataset.k); };
    body.onclick = clic;
    const iv = setInterval(() => { if (m.hidden || body.onclick !== clic) chiudi(null); }, 300);   // chiusa con la ✕ o da un'altra finestra
  });
}
// usare un privilegio dalla barra: controlla e spende l'azione e l'utilizzo, e lo dice in chat al tavolo
function usaPriv(i) {
  const s = P.s, f0 = s.featList[i], f = Object.assign({ n: f0 && f0.n }, R.usoDi(f0)); if (!f0 || !f.uso) return;
  if (/^Imposizione delle mani$/i.test(f.n) && auto('paladino')) return imposizione(s);
  if (/^Ispirazione bardica$/i.test(f.n) && auto('bardo')) return ispirazione(s, f0);
  if (/^Incanalare divinità$/i.test(f.n) && auto('chierico') && R.classLevel(s, 'Chierico') >= 2 && !P.scacciaFatto) return scacciare(s, i);
  if (/^Scaltrezza magica$/i.test(f.n) && auto('warlock')) return scaltrezza(s);
  const r = R.costoPriv(s, f0);
  if (r && R.resMax(s, r) && !R.resLeft(s, r)) return toast('Nessun utilizzo di «' + r.n + '» rimasto (si recupera col riposo)', true);
  if (f.uso !== 'gr' && !libera(f.uso)) return;
  if (r) { r.u = num(r.u) + 1; save({ res: s.res }); }
  if (f.uso !== 'gr') usaEco(f.uso);
  // effetti dell'SRD: Azione impetuosa ridà l'Azione; Recuperare energie cura 1d10 + livello da guerriero
  if (/^Azione impetuosa$/i.test(f.n) && combatOn()) { const e = eco(); e.az = false; e.att = 0; }
  if (/^Recuperare energie$/i.test(f.n)) {
    Promise.resolve(roll('1d10+' + R.classLevel(s, 'Guerriero'), 'Recuperare energie (PF)')).then(r => { if (r && r.total > 0) { setHp(num(tok().hp) + r.total); toast('Recuperare energie: +' + r.total + ' PF'); } });
    // Spostamento tattico (guerriero 5): fino a metà della velocità senza attacchi di opportunità (Disimpegno solo per quel tratto)
    const t = tok();
    if (auto('guerriero') && R.classLevel(s, 'Guerriero') >= 5 && R.ha(s, 'Spostamento tattico') && t && !K.fermo(t)) muoviSenzaOA(s, t, 'Spostamento tattico');
  }
  if (hooks.chat) hooks.chat((s.nome || tok().name || 'Il personaggio') + ' usa ' + (f.n || 'un privilegio') + (r ? ' (−1 ' + r.n + ')' : ''));
  toast((f.n || 'Privilegio') + ': usato' + (r ? ' · ' + r.n + ' ' + R.resLeft(s, r) + '/' + R.resMax(s, r) : ''));
  draw();
}
function useRes(i) {
  const s = P.s, r = s.res[i]; if (!r) return;
  const st = R.statiDisponibili(s).find(x => x.res && x.res.test(String(r.n || '')));
  if (st && !R.attivo(s, st.k)) return statoAttiva(st.k);        // «Ira» dalla barra: entra in ira (carica + effetti)
  if (R.resLeft(s, r) <= 0) return toast((r.n || 'Carica') + ': nessuna carica rimasta', true);
  r.u = num(r.u) + 1; save({ res: s.res }); draw();
  toast((r.n || 'Carica') + ': usata (' + R.resLeft(s, r) + ' rimaste)');
}
// la finestrella «Usare …?» (Usa / Annulla); risponde true se si conferma
function confermaUso(it) {
  return new Promise(res => {
    const m = $('modal'), body = $('modalBody'), q = Math.max(1, num(it.q));
    body.innerHTML = '<h3 style="margin-top:0"></h3><p class="small muted">Si consuma: ' + (q > 1 ? 'ne resteranno ' + (q - 1) + '.' : 'era l\'ultimo, sparisce dallo zaino.') + '</p>' +
      '<div class="row" style="justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn" data-r="no">Annulla</button><button class="btn pri" data-r="si">' + (/pozione|elisir|antitossina/i.test(it.n) ? 'Bevi' : 'Usa') + '</button></div>';
    body.querySelector('h3').textContent = (/pozione|elisir|antitossina/i.test(it.n) ? 'Bere ' : 'Usare ') + it.n + '?';
    m.hidden = false;
    const fine = v => { m.hidden = true; body.innerHTML = ''; $('modalClose').removeEventListener('click', no); res(v); };
    const no = () => fine(false);
    $('modalClose').addEventListener('click', no);
    body.querySelector('[data-r=no]').onclick = no;
    body.querySelector('[data-r=si]').onclick = () => fine(true);
    body.querySelector('[data-r=si]').focus();
  });
}
async function useItem(i) {
  const s = P.s, it = s.inv.items[i], t = tok(); if (!it) return;
  if (num(it.q) <= 0) return toast(it.n + ': finito', true);
  const resta = Math.max(1, num(it.q)) - 1;
  togliOggetto(i, 1);                               // uno in meno; l'ultimo sparisce dallo zaino (e dalle caselle)
  // in 3D chi beve fa il gesto (vista3d.js, animazione «Bere»): tutti lo vedono
  if (t && /pozione|elisir|antitossina|filtro/i.test(it.n) && hooks.changeTok) hooks.changeTok(t.id, { gesto: { k: 'bere', ts: Date.now() } });
  const heal = /pozione di guarigione superiore/i.test(it.n) ? '4d4+4' : /pozione di guarigione/i.test(it.n) ? '2d4+2' : '';
  if (heal && t) { const r = await roll(heal, it.n + ': cura'); if (r && r.total !== undefined) setHp(num((tok() || t).hp) + r.total); }
  else toast(it.n + ' usato' + (resta ? ' (' + resta + ' rimasti)' : ': era l\'ultimo'));
}
// livelli con cui si può lanciare un incantesimo: prima il lancio gratuito, poi slot e slot del patto
function castOpts(sp) {
  const s = P.s, l = num(sp.lv), out = [];
  if (!l) return [{ k: 'c', lv: 0, left: 1, label: 'Lancia' }];
  if (sp.free && !num(sp.fu)) out.push({ k: 'f', lv: l, left: 1, label: 'Gratis' });
  for (let i = l; i <= 9; i++) { const m = R.slotMax(s, i - 1); if (m) out.push({ k: 's' + i, lv: i, left: m - Math.min(num(s.spell.slots[i - 1].u), m), label: 'Slot ' + i + '°' }); }
  const pm = R.pactMax(s); if (pm.n && pm.lv >= l) out.push({ k: 'p', lv: pm.lv, left: pm.n - num(s.spell.pact.u), label: 'Patto ' + pm.lv + '°' });
  return out;
}
// «Lancia» nella scheda completa (incantesimi.js): se la scheda è della pedina della plancia, si lancia da qui
hooks.lanciaDallaScheda = async (id, i, k, sch) => {
  if (isGm() || !P.s || P.id !== id) return false;
  if (sch) P.s = sch;                      // la copia della scheda aperta è la più fresca (modifiche non ancora salvate)
  const sp = P.s.spell.list[i]; if (!sp) return false;
  const ek = /bonus/i.test(sp.t || '') ? 'bo' : /reazione/i.test(sp.t || '') ? 're' : 'az';
  if (libera(ek)) await cast(i, k, () => usaEco(ek));
  return true;
};
async function cast(i, k, ec) {
  const s = P.s, sp = s.spell.list[i], t = tok(); if (!sp) return;
  const o = castOpts(sp).find(x => x.k === k); if (!o || o.left <= 0) return toast('Nessuno slot libero', true);
  const no = await controllaIncantesimo(s, sp); if (no) { P.menu = null; draw(); return toast(no, true); }
  const sl = hooks.slotGiaSpeso && hooks.slotGiaSpeso(P.id, k); if (sl) { P.menu = null; draw(); return toast(sl, true); }
  const lv = o.lv || num(sp.lv);
  // slot (o lancio gratuito), concentrazione e azione: si consumano quando l'incantesimo parte davvero
  const consuma = () => {
    if (k === 'f') sp.fu = 1; else if (k === 'p') s.spell.pact.u = num(s.spell.pact.u) + 1; else if (k[0] === 's') s.spell.slots[o.lv - 1].u = num(s.spell.slots[o.lv - 1].u) + 1;
    if (sp.conc) { if (s.conc && s.conc !== sp.n) toast(s.conc + ' termina: ora sei concentrato su ' + sp.n); s.conc = sp.n; }
    save({ 'spell.list': s.spell.list, 'spell.slots': s.spell.slots, 'spell.pact': s.spell.pact, conc: s.conc || '' });
    if (hooks.segnaSlot) hooks.segnaSlot(P.id, k);
    if (hooks.incIniziato && P.id) hooks.incIniziato(P.id, sp);   // durata in round, concentrazione (effettiatempo.js)
    if (ec) ec();
    if (R.attivo(s, 'nascosto')) esciNascondiglio('magia');
    dopoLancio(s, sp);
    if (/^marchio del cacciatore$/i.test(String(sp.n || '').trim()) && auto('ranger')) setTimeout(() => scegliMarchio(s), 60);
  };
  // un incantesimo ad area con tiro salvezza (palla di fuoco, mani brucianti…): si punta la figura sulla mappa, chi è
  // dentro va al Master come proposta (barramaster.js), e i danni li tira lui. Esc: niente area (si fa a voce)
  const fa = t && sp.kind === 'save' && formaIncantesimo(sp);
  if (fa) { consuma(); draw(); return areaIncantesimo(t, sp, fa, lv); }
  // un incantesimo con tiro per colpire (dardo di fuoco, raggio rovente, stretta folgorante…): come un attacco con
  // l'arma, si sceglie il bersaglio (gittata controllata), il server tira per colpire e il Master conferma e tira i danni.
  // Lo slot e l'azione si consumano solo quando l'attacco parte (Esc o bersaglio troppo lontano: niente di speso)
  if (sp.kind === 'atk' && t && hooks.attacca) {
    const adv = P.adv || 0, info = Object.assign({ arma: String(sp.n || 'Incantesimo').slice(0, 40), bon: R.spellAtk(s) - 2 * exh(t), adv: unisci(adv, R.attivo(s, 'stregInn') ? 1 : 0),
      dmg: spellFormula(sp, lv, false, s), tipo: tipoIncantesimo(sp), pp: { scelto: adv, pro: R.attivo(s, 'stregInn') ? ['Stregoneria innata'] : [], x: exh(t) } }, gittataIncantesimo(sp));
    if (hooks.attacca(t.id, info, false, consuma)) { if (adv) { P.adv = 0; } P.menu = null; draw(); return; }
  }
  // un incantesimo con tiro salvezza su uno o più bersagli senza area (Comando, Blocca persone, Raggio di gelo…): si sceglie
  // il bersaglio sulla mappa (gittata controllata) e va al Master come le aree: lui tira il TS (o lo fa tirare al
  // giocatore), i danni, e mette la condizione a chi fallisce. Esc: niente di speso, si fa a voce
  if (sp.kind === 'save' && t && hooks.attacca && auto('bersagli')) {
    const info = Object.assign({ arma: String(sp.n || 'Incantesimo').slice(0, 40), kind: 'magia' }, gittataIncantesimo(sp));
    if (scegliBersaglio(t.id, info, id => { consuma(); draw(); incantesimoTs(t, sp, lv, id); }, true)) { P.menu = null; draw(); return; }
  }
  consuma();
  P.menu = { kind: 'dmg', i, lv }; draw();
  if (sp.kind === 'atk') { const adv = unisci(P.adv || 0, R.attivo(s, 'stregInn') ? 1 : 0); P.adv = 0; draw(); await roll(R.d20(R.spellAtk(s), adv, exh(t)), (sp.n || 'Incantesimo') + ': attacco'); }
  else if (sp.kind === 'save') toast((sp.n || 'Incantesimo') + ': TS su ' + (R.ABIL_NAME[sp.sab] || '?') + ', CD ' + R.spellDC(s));
  else toast((sp.n || 'Incantesimo') + ' lanciato' + (k === 'f' ? ' (gratis)' : k === 'p' ? ' (slot del patto, ' + lv + '°)' : lv ? ' (slot di ' + lv + '°)' : ''));
}
// la condizione che l'incantesimo dà a chi fallisce il TS (la prima nominata nella frase del fallimento), '' se nessuna
function condIncantesimo(sp) {
  const m = String(sp.d || '').match(/(?:altrimenti|in caso di fallimento,?)\s+(?:il bersaglio\s+|la creatura\s+)?(?:rimane|è|diventa|cade|resta|ottiene la condizione)\s+(\w+)/i); if (!m) return '';
  const w = m[1].toLowerCase(), c = K.CONDS.find(x => x[0] !== 'indebolimento' && w.startsWith(x[1].toLowerCase().slice(0, -1).split(' ')[0]));
  return c ? c[0] : '';
}
hooks.condIncantesimo = condIncantesimo;      // anche per gli incantesimi dei mostri (barramaster.js)
function incantesimoTs(t, sp, lv, id) {
  const s = P.s, tipo = (String(sp.d || '').match(/danni (?:da )?(\w+)/i) || [])[1] || '', cd = R.spellDC(s), abN = R.ABIL_NAME[sp.sab] || 'Saggezza';
  const dmg = sp.f ? spellFormula(sp, lv, false, s) : '', cond = condIncantesimo(sp);
  const effetto = (String(sp.d || '').match(/(?:in caso di (?:tiro salvezza )?fallit|se lo fallisce|se fallisce)[^.]*\./i) || [''])[0].slice(0, 240);
  const d = { by: S.user.uid, da: t.id, nome: String(sp.n || 'Incantesimo').slice(0, 60), ab: sp.sab || 'sag', abN, cd, dmg: String(dmg).slice(0, 40), tipo: tipo.toLowerCase(),
    meta: /met[àa] dei danni/i.test(sp.d || ''), bersagli: [id], stato: 'attesa', ts: Date.now(), effetto };
  if (cond) { d.cond = cond; const f = fineDaTesto(sp.d); if (f) d.fine = f; }
  setDoc(doc(collection(db, 'tables', tid, 'aree')), d).then(() => toast(sp.n + ': TS ' + abN + ' CD ' + cd + ' · decide il Master')).catch(er => toast(errMsg(er), true));
}
function areaIncantesimo(t, sp, fa, lv) {
  const s = P.s, tipo = (String(sp.d || '').match(/danni (?:da )?(\w+)/i) || [])[1] || '', cd = R.spellDC(s), abN = R.ABIL_NAME[sp.sab] || 'Destrezza';
  const dmg = sp.f ? spellFormula(sp, lv, false, s) : '';
  avviaArea(t, fa, tipo, sp.n + ' · TS ' + abN + ' CD ' + cd, ids => {
    const effetto = (String(sp.d || '').match(/(?:in caso di fallimento|se lo fallisce)[^.]*\./i) || [''])[0].slice(0, 240);
    setDoc(doc(collection(db, 'tables', tid, 'aree')), Object.assign({ by: S.user.uid, da: t.id, nome: String(sp.n || 'Incantesimo').slice(0, 60), ab: sp.sab || 'des', abN, cd,
      dmg: String(dmg).slice(0, 40), tipo: tipo.toLowerCase(), meta: /met[àa] dei danni/i.test(sp.d || ''), bersagli: ids.slice(0, 40), stato: 'attesa', ts: Date.now(), effetto }, condIncantesimo(sp) ? { cond: condIncantesimo(sp) } : {}, condIncantesimo(sp) && fineDaTesto(sp.d) ? { fine: fineDaTesto(sp.d) } : {}))
      .then(() => toast(sp.n + ': ' + (ids.length ? ids.length + (ids.length > 1 ? ' bersagli' : ' bersaglio') : 'nessuno nell\'area') + ' · decide il Master'))
      .catch(er => toast(errMsg(er), true));
  });
}
// munizioni di un'arma (dalle proprietà: «munizioni (gittata 24/96; freccia)»): prima quelle nella casella Munizioni,
// poi qualsiasi del tipo giusto nello zaino. null se l'arma non ne usa; { nome, it } (it null se non ce ne sono)
const MUN = { freccia: ['frecce', /^frecc/i], quadrello: ['quadrelli', /^quadrell/i], proiettile: ['proiettili', /^proiettil/i], ago: ['aghi', /^ag(o|hi)\b/i] };
function munizioniPer(s, w, h) {
  const nota = String(w.note || '') + ' ' + String((weaponOf({ n: w.n, cat: w.cat }) || {}).prop || '');
  const m = nota.match(/munizioni \([^)]*;\s*(freccia|quadrello|proiettile|ago)\)/i); if (!m) return null;
  const [nome, rx] = MUN[m[1].toLowerCase()], ok = it => it && rx.test(String(it.n || '')) && num(it.q) > 0;
  const inCasella = s.inv.items.find(it => low(it.n) === low(h.eq.munizioni || ''));
  return { nome, it: ok(inCasella) ? inCasella : s.inv.items.find(ok) || null };
}
// spende una munizione: «Frecce (20)» ×1 diventa «Frecce» ×19 (si contano una per una), poi giù di una alla volta
const munTip = (s, w, h) => { const mu = munizioniPer(s, w, h); if (!mu) return []; const m = mu.it && String(mu.it.n).match(/\((\d+)\)\s*$/);
  return [['Munizioni', mu.it ? Math.max(1, num(mu.it.q)) * (m ? Number(m[1]) : 1) + ' ' + mu.nome : 'finite']]; };
function spendiMunizione(it) {
  const s = P.s, m = String(it.n).match(/^(.*?)\s*\((\d+)\)\s*$/);
  if (!m) { const i = s.inv.items.indexOf(it); if (i >= 0) togliOggetto(i, 1); return; }
  const vecchio = it.n, nome = m[1].trim(), resta = Math.max(1, num(it.q)) * Number(m[2]) - 1;
  const mut = sc => { const x = sc.inv && sc.inv.items && sc.inv.items.find(y => y.n === vecchio && (y.gid || '') === (it.gid || '')); if (x) { x.n = nome; x.q = resta; x.cat = x.cat || vecchio; } };
  mut(s);
  const patch = { 'inv.items': s.inv.items }, h = hud();
  if (h.eq.munizioni === vecchio) { const nh = Object.assign({}, s.hud || {}, { eq: Object.assign({}, h.eq, { munizioni: nome }) }); s.hud = nh; patch.hud = nh; }
  if (hooks.sheetLocal && P.ref) hooks.sheetLocal(P.ref.path, mut);
  save(patch); draw();
}
// padronanza dell'arma per il Master (lotta.js): nome, CD di Rovesciamento, danni di Colpo di striscio
function infoMast(s, w) {
  const cb = R.brutaleSu(s, w) ? { cb: String(s.attivi.brutale).split('+').filter(k => R.EFFETTI_BRUTALI.some(e => e[0] === k)).slice(0, 2).join('+') } : {};
  if (R.furtivoOk(w) && R.astutiScelti(s).length) Object.assign(cb, { ca: R.astutiScelti(s).slice(0, 2).join('+'), cacd: R.cdAstuto(s) });   // Colpo astuto (lotta.js)
  const m = R.masteryName(w.mast || ''); if (!R.MASTERIES[m] || !auto('padronanze')) return cb;
  return Object.assign({ mast: m, mcd: 8 + R.atkMod(s, w) + R.prof(s), gmod: Math.max(0, R.atkMod(s, w)) }, cb);
}
// Attacco furtivo: una volta per turno, si spegne dopo l'attacco che lo ha usato
function dopoAttacco(s, w) {
  if (R.attivo(s, 'nascosto')) esciNascondiglio('attacco');      // attaccando ci si fa vedere
  if (R.attivo(s, 'furtivo') && R.furtivoOk(w)) { delete s.attivi.furtivo; delete s.attivi.astuto; save({ attivi: s.attivi }); sincPedina(s); draw(); }
  if (R.attivo(s, 'miraFerma')) { delete s.attivi.miraFerma; save({ attivi: s.attivi }); sincPedina(s); draw(); }   // Mira ferma: un attacco
  if (R.brutaleSu(s, w)) { delete s.attivi.brutale; save({ attivi: s.attivi }); sincPedina(s); draw(); }    // Colpo brutale: un attacco
}
// «Tira l'iniziativa» nella finestra del combattimento (combattimento.js): con la scheda i suoi bonus, senza un d20
hooks.tiraIniziativa = id => {
  if (P.s && (!id || P.id === id)) return rollKey('ini');
  return roll('1d20', 'Iniziativa', id ? { ini: id } : undefined);
};
function rollKey(key) {
  const s = P.s, t = tok(), [k, a, qual] = key.split(':'), x = exh(t), adv = P.adv || 0;
  // il vantaggio scelto vale per un tiro di d20, poi si torna a «Normale»
  if (adv && ['atk', 'off', 'sv', 'sk', 'ini'].includes(k)) { P.adv = 0; draw(); }
  if (k === 'atk') {
    const w = s.atk[a]; if (!w) return;
    if (R.manoOccupata(s, w)) { toast(dueManiMsg(s, w), true); return; }
    if (!libera('az')) return;
    // in combattimento si attacca solo con le armi equipaggiate (Mischia, Distanza): da ovunque parta il tiro
    const h = hud(), i = Number(a);
    if (t && combatOn() && S.combatToks && S.combatToks.has(t.id) && eArma(w) && i !== h.mel && i !== h.rng) {
      toast('Non hai in mano ' + (w.n || 'quest\'arma') + ': mettila in Mischia o Distanza (in combattimento, nel tuo turno, costa l\'Azione)', true); return;
    }
    // in combattimento: si sceglie il bersaglio e l'attacco passa dal Master (attacchi.js); fuori, il tiro di sempre
    const dist = qual === 'r' ? true : qual === 'm' ? false : i === h.mel ? false : i === h.rng ? true : RANGED(w);
    // un'arma con munizioni (archi, balestre, fionde…), in combattimento: ci vogliono le munizioni giuste, e una si spende
    const mu = t && combatOn() && S.combatToks && S.combatToks.has(t.id) ? munizioniPer(s, w, h) : null;
    if (mu && !mu.it) { toast('Niente ' + mu.nome + ' nello zaino: ' + (w.n || 'quest\'arma') + ' non può tirare', true); return; }
    // Ricarica: un colpo solo per azione, anche con Attacco extra (Esperto di balestre no)
    const ric = t && combatOn() && mioTurno(t.id) && R.ricarica(s, w);
    if (ric && eco().ric) { toast((w.n || 'Quest\'arma') + ': Ricarica, un solo colpo per azione', true); return; }
    const da = R.atkDisAuto(s, w, dist);    // Pesante senza For/Des 13, armatura senza addestramento
    const aiu = aiutoMio(t);      // Aiuto ricevuto: vantaggio a questo attacco (poi finisce)
    const ca = K.condAttacco(t, null, 99), av = unisci(adv, R.atkAdvAuto(s, w), ca.adv.length || aiu ? 1 : 0, ca.dis.length || da.length ? -1 : 0), dmg = R.dmgFormula(s, w);
    const pp = { scelto: adv, pro: R.atkAdvAuto(s, w) ? [R.attivo(s, 'miraFerma') ? 'Mira ferma' : 'Attacco irruento'] : [], contro: da, x, altro: [R.competenzaArma(s, w) === false ? 'senza competenza nell\'arma' : '', R.brutaleSu(s, w) ? 'Colpo brutale: senza il vantaggio dell\'Attacco irruento, +' + R.brutaleDadi(s) + ' se colpisce' : '', marchioNota(s)] };
    if (aiu) { pp.pro.push('Aiuto di ' + aiu); consumaAiuto(t); }
    if (ric) eco().ric = true;
    if (t && hooks.attacca && hooks.attacca(t.id, Object.assign({ arma: String(w.n || 'Attacco').slice(0, 40), bon: R.atkBonus(s, w) - 2 * x, adv: av, dmg, tipo: w.type || '', cr: R.critMin(s), pp }, infoMast(s, w), raggio(w, dist), P.prepara ? { reaz: true } : {}), false, () => { usaAttacco(s); if (mu) spendiMunizione(mu.it); dopoAttacco(s, w); })) return;   // l'Azione (e la munizione) si consuma quando l'attacco parte
    dopoAttacco(s, w);
    return roll(R.d20(R.atkBonus(s, w), av, x), (w.n || 'Attacco') + ': colpire', { nota: notaTiro({ scelto: adv, pro: pp.pro.concat(ca.adv), contro: ca.dis.concat(da), x, altro: [R.competenzaArma(s, w) === false ? 'senza competenza nell\'arma' : ''] }) });
  }
  if (k === 'dmg') { const w = s.atk[a]; return w && roll(R.dmgFormula(s, w), (w.n || 'Attacco') + ': danni'); }
  if (k === 'off' || k === 'offd') {
    const w = armaSeconda(s, hud()); if (!w) return;
    // Graffio: l'attacco della seconda mano rientra nell'azione Attacco (una volta per turno), non costa l'azione bonus
    const graffio = k === 'off' && auto('padronanze') && R.masteryName(w.mast || '') === 'Graffio' && (eco().att > 0 || eco().az) && !eco().graffio && combatOn();
    if (k === 'off' && !graffio && !libera('bo')) return;
    if (k === 'offd') return roll(R.dmgFormula(s, w), w.n + ' (2ª mano): danni');
    const da = R.atkDisAuto(s, w, false);
    const aiu = aiutoMio(t);
    const ca = K.condAttacco(t, null, 99), av = unisci(adv, R.atkAdvAuto(s, w), ca.adv.length || aiu ? 1 : 0, ca.dis.length || da.length ? -1 : 0);
    const pp = { scelto: adv, pro: (R.atkAdvAuto(s, w) ? ['Attacco irruento'] : []).concat(aiu ? ['Aiuto di ' + aiu] : []), contro: da, x };
    if (aiu) consumaAiuto(t);
    if (t && hooks.attacca && hooks.attacca(t.id, Object.assign({ arma: String(w.n).slice(0, 40), bon: R.atkBonus(s, w) - 2 * x, adv: av, dmg: R.dmgFormula(s, w), tipo: w.type || '', cr: R.critMin(s), pp }, infoMast(s, w), raggio(w, false)), false, () => { if (graffio) { eco().graffio = true; toast('Graffio: l\'attacco con la seconda mano rientra nell\'azione Attacco'); } else usaEco('bo'); dopoAttacco(s, w); })) return;
    dopoAttacco(s, w);
    return roll(R.d20(R.atkBonus(s, w), av, x), w.n + ' (2ª mano): colpire', { nota: notaTiro({ scelto: adv, pro: pp.pro.concat(ca.adv), contro: ca.dis, x }) });
  }
  if (k === 'sv') {
    const c = K.condTs(t, a);
    if (c.fail) { toast('TS ' + R.ABIL_NAME[a] + ': fallito automaticamente (' + c.fail + ')', true); return roll('0', 'TS ' + R.ABIL_NAME[a] + ': fallito (' + c.fail + ')'); }
    const ad = R.disForDes(s, a), v = unisci(adv, R.saveAdv(s, a) ? 1 : 0, c.dis || ad ? -1 : 0);
    const pi = R.minForza(s, a, R.saveBonus(s, a));   // Potenza indomabile
    return rollPoi('ts', R.d20(R.saveBonus(s, a), v, x, pi), 'TS ' + R.ABIL_NAME[a] + (v > 0 ? ' (vantaggio)' : v < 0 ? ' (svantaggio)' : ''), { nota: notaTiro({ scelto: adv, pro: [R.saveAdv(s, a) || ''], contro: [c.dis || '', ad], x, altro: [pi ? 'Potenza indomabile: vale almeno ' + R.score(s, 'for') : ''] }) });
  }
  if (k === 'sk') {
    const arm = a === 'furtivita' && stealthDis(s), sa = (R.SKILLS.find(z => z[0] === a) || [])[2], pr = R.checkAdv(s, sa, a), cp = K.condProva(t), ad = R.disForDes(s, sa), mf = R.minForza(s, sa, R.skillBonus(s, a)), mp = Math.max(R.minProva(s, a), mf);
    const aiu = aiutoMio(t); if (aiu) consumaAiuto(t);      // Aiuto ricevuto: vantaggio a questa prova
    const nota = notaTiro({ scelto: adv, pro: [pr ? (R.attivo(s, 'ira') ? 'Ira' : 'privilegio') : '', aiu ? 'Aiuto di ' + aiu : ''], contro: [arm ? 'armatura' : '', cp || '', ad], x, altro: [mf && mp === mf ? 'Potenza indomabile: vale almeno ' + R.score(s, 'for') : mp ? 'Dote affidabile: il d20 vale almeno ' + mp : '', K.notaSensi(t), oscuroPerc(a, t)] });
    // dopo la prova: Mente tattica (guerriero) se è fallita (lo dice il giocatore)
    return Promise.resolve(roll(R.d20(R.skillBonus(s, a), unisci(adv, arm || ad ? -1 : 0, pr || aiu ? 1 : 0, cp ? -1 : 0), x, mp), (R.SKILLS.find(z => z[0] === a) || [])[1] + (arm ? ' (armatura)' : ''), { nota }))
      .then(r => { if (r && typeof r.total === 'number') proponi('prova', { r }); return r; });
  }
  if (k === 'ini' && t && !isGm() && iniGiaTirata(t.id)) return toast('Hai già tirato l\'iniziativa per questo combattimento', true);
  if (k === 'ini') {
    const ci = K.condIni(t), ia = R.initAdv(s), ad = R.disForDes(s, 'des'), nota = notaTiro({ scelto: adv, pro: [ia ? 'privilegio' : '', ci.adv || ''], contro: [ci.dis || '', ad], x });
    return roll(R.d20(R.initBonus(s), unisci(adv, ia || ci.adv ? 1 : 0, ci.dis || ad ? -1 : 0), x), 'Iniziativa', t ? { ini: t.id, nota } : { nota });
  }
  if (k === 'sdmg') { const sp = s.spell.list[a], lv = Number(key.split(':')[2]) || num(sp.lv); return roll(spellFormula(sp, lv, false, s), (sp.n || 'Incantesimo') + (sp.heal ? ': cura' : ': danni')); }
}
function rest(long) {
  const s = P.s, t = tok(); if (!s) return;
  const f = restSheet(s, t, long);
  save({ res: s.res, spell: s.spell, classes: s.classes, conc: s.conc || '', attivi: {} }); sincPedina(s);
  if (f && t && hooks.changeTok) hooks.changeTok(t.id, f);
  draw(); toast(long ? 'Riposo lungo fatto' : 'Riposo breve: cariche e slot del patto recuperati');
}

/* ---------- scorciatoie ---------- */
// ogni scorciatoia: chiave → { n: nome, ic: icona, sub: testo piccolo, hot: carica (colore), act: cosa fa il clic }
function favInfo(key) {
  const s = P.s, [k, a] = key.split(':');
  if (k === 'res') { const r = s.res[a]; return r && { n: r.n || 'Carica', ic: 'fuoco', sub: R.resLeft(s, r) + '/' + R.resMax(s, r), hot: true, pips: [R.resLeft(s, r), R.resMax(s, r)] }; }
  if (k === 'atk') { const w = s.atk[a]; return w && { n: w.n || 'Attacco', ic: 'armi', sub: R.fmt(R.atkBonus(s, w)), menu: true }; }
  if (k === 'spell') { const sp = s.spell.list[a]; return sp && { n: sp.n || 'Incantesimo', ic: 'magia', sub: num(sp.lv) ? num(sp.lv) + '°' : 'trucch.', menu: true }; }
  if (k === 'item') { const it = s.inv.items[a]; return it && { n: it.n || 'Oggetto', ic: itemIcon(it.n)[0], pic: itemPic(it, 22), sub: '×' + num(it.q), rc: rarCls(it) }; }
  if (k === 'sk') { const sk = R.SKILLS.find(z => z[0] === a); return sk && { n: sk[1], ic: 'dadi', sub: R.fmt(R.skillBonus(s, a)) }; }
  if (k === 'sv') return R.ABIL_NAME[a] && { n: 'TS ' + R.ABIL.find(z => z[0] === a)[2], ic: 'scudo', sub: R.fmt(R.saveBonus(s, a)) + (R.saveAdv(s, a) ? ' · vant.' : '') };
  if (k === 'ini') return { n: 'Iniziativa', ic: 'combattimento', sub: R.fmt(R.initBonus(s)) };
  return null;
}
function allFavs() {
  const s = P.s, out = [];
  s.atk.forEach((w, i) => out.push(['Attacchi', 'atk:' + i]));
  s.spell.list.forEach((sp, i) => { if (!num(sp.lv) || sp.prep) out.push(['Incantesimi', 'spell:' + i]); });
  s.res.forEach((r, i) => out.push(['Cariche', 'res:' + i]));
  s.inv.items.forEach((it, i) => out.push(['Oggetti', 'item:' + i]));
  out.push(['Prove e tiri salvezza', 'ini']);
  R.ABIL.forEach(a => out.push(['Prove e tiri salvezza', 'sv:' + a[0]]));
  R.SKILLS.forEach(k => out.push(['Prove e tiri salvezza', 'sk:' + k[0]]));
  return out;
}

/* ---------- disegno ---------- */
let inDraw = false, panFirma = '';
// senza plancia, nel mio turno: «Muovi» in fondo alla riga dei PF (caselle raggiungibili e percorso tratteggiato,
// movimento.js). Le spie e le azioni di tutti restano solo nella plancia in basso
function muoviPan(s, t) {
  if (barOn() || !combatOn() || !mioTurno(t.id)) return '';
  const resta = Math.max(0, velocita(s, t) - eco().mv), m = String(Math.round(resta * 10) / 10).replace('.', ',') + ' m';
  return '<button class="btn small plMuovi' + (MV.on ? ' on' : '') + '" data-act="muovi" title="' + (MV.on ? 'Fine movimento' : 'Muovi: ' + m + ' rimasti') + '"' + (!MV.on && resta < 1.5 ? ' disabled' : '') + '>' + ic('passi') + (MV.on ? ' Fine' : ' Muovi') + '</button>';
}
function draw() {
  if (!box) return;
  const t = tok();
  if (t && P.s && !isGm()) { controllaConc(t); controllaIra(t); }
  inDraw = true; try { drawBar(); } finally { inDraw = false; }
  if (P.s && combatOn() && t) { const e0 = eco(); panFirma = [e0.az, e0.bo, e0.re, e0.att, e0.mv, MV.on, mioTurno(t.id)].join(); }
  if (!t || isGm()) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const s = P.s, open = isOpen();
  box.classList.toggle('open', open);
  box.innerHTML = strip(t, s, open) + (open ? (s ? (P.pers ? persHTML() : body(t, s)) : '<p class="plEmpty small muted">La scheda di questa pedina è vuota: apri la <button class="link" data-act="sheet">scheda completa</button> per compilarla.</p>') : '');
  if (P.ctx && open && s && !P.pers) box.insertAdjacentHTML('beforeend', ctxHTML());
  if (P.drag) dragMarks();
  if (P.menu) placeMenu();
}
function strip(t, s, open) {
  const cur = num(t.hp), mx = num(t.maxHp) || (s ? R.hpMax(s) : cur) || 1, tmp = num(t.thp);
  const pct = Math.max(0, Math.min(100, cur / mx * 100)), tp = Math.max(0, Math.min(100 - pct, tmp / mx * 100));
  const face = t.img ? '<span class="plFace" style="background-image:url(&quot;' + esc(t.img) + '&quot;)"></span>' : '<span class="plFace none">' + esc((t.name || '?').slice(0, 1)) + '</span>';
  return '<div class="plStrip">' + face +
    '<div class="plMid"><div class="plRow1"><b class="plName">' + esc((s && s.nome) || t.name || 'Personaggio') + '</b><span class="plHp"><b>' + cur + '</b><span class="muted"> / ' + mx + '</span>' + (tmp ? ' <span class="plTmp">+' + tmp + ' temp</span>' : '') + '</span></div>' +
    '<div class="plBar"><i style="width:' + pct + '%"></i><i class="t" style="width:' + tp + '%"></i></div>' +
    '<div class="plChips">' + (s ? '<span class="plCh">CA <b>' + (R.acValue(s) + K.caEffetti(t)) + '</b>' + (K.caEffetti(t) ? ' <small>(+' + K.caEffetti(t) + ')</small>' : '') + '</span><span class="plCh">liv. ' + R.level(s) + '</span>' : '<span class="plCh">scheda da compilare</span>') + '</div></div>' +
    (open ? '<button class="plTog" data-act="sheet" title="Scheda completa" aria-label="Scheda completa">' + svg('scheda', 16) + '</button>' : '') +
    '<button class="plTog" data-act="toggle" title="' + (open ? 'Chiudi la plancia' : 'Apri la plancia') + '" aria-label="' + (open ? 'Chiudi la plancia' : 'Apri la plancia') + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="' + (open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6') + '"/></svg></button></div>';
}
function body(t, s) {
  const h = hud(), cls = R.classes(s).map(c => c.n + (c.sub ? ' (' + c.sub + ')' : '')).join(' / ');
  let o = '<div class="plBody">';
  o += '<div class="plSub">' + esc([s.specie, cls].filter(Boolean).join(' · ')) + '</div>';
  o += '<div class="plHpRow"><button class="btn small" data-act="hp:-1">−1</button><input type="number" class="plHpIn" value="' + num(t.hp) + '" aria-label="PF attuali"><button class="btn small" data-act="hp:1">+1</button><button class="btn small" data-act="thp">' + (num(t.thp) ? '+' + num(t.thp) + ' temp' : '+ temp') + '</button>' + muoviPan(s, t) + '</div>';
  if (P.menu && P.menu.kind === 'thp') o += '<div class="plMenuInline"><input type="number" min="0" class="plThpIn" value="' + (num(t.thp) || '') + '" placeholder="PF temporanei"><button class="btn small" data-act="thpOk">OK</button></div>';
  // figura con le caselle
  if (h.fig !== 'off') {
    const img = s.m3img || s.img || t.img || '';      // con un modello 3D, la sua foto al posto dell'immagine
    const bg = img ? figBg(img) : '';
    o += '<div class="plFig ' + (h.fig === 'small' ? 'small' : '') + '"' + (bg ? ' style="background:' + bg + '"' : '') + '>' + (img ? '<img alt="" src="' + esc(img) + '">' : '<span class="small muted plNoImg">Carica l\'immagine dalla pagina del personaggio</span>');
    const ac = '<div class="plAc"><svg viewBox="0 0 56 64" aria-hidden="true"><path d="M28 2 4 10v20c0 16 11 27 24 32 13-5 24-16 24-32V10z"/></svg><span>CA</span><b>' + R.acValue(s) + '</b></div>';
    if (h.eqOn) {
      const inv = n => s.inv.items.find(it => String(it.n).toLowerCase() === String(n).toLowerCase());
      const pic = n => itemPic(inv(n) || { n }, 18), plus = '<svg class="plPlus" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      const qty = n => { const it = inv(n); return it && num(it.q) > 1 ? '<span class="q">' + num(it.q) + '</span>' : ''; };
      const one = (k, l, big) => {
        const w = WSLOT[k], name = w ? ((s.atk[h[w[0]]] || {}).n || '') : (h.eq[k] || '');
        return '<button class="plSlot' + (name ? ' on' + rarCls(inv(name)) : ' empty') + (big ? ' big' : '') + '" data-act="slot:' + k + '" title="' + esc(l + ': ' + (name || (w ? 'vuota, tocca per scegliere un attacco' : 'vuota, tocca per metterci un oggetto dello zaino'))) + '" aria-label="' + esc(l + ': ' + (name || 'vuota')) + '">' +
          (name ? pic(name) + (k === 'munizioni' || k === 'distanza' ? qty(name) : '') : svg(SLOT_IC[k], big ? 20 : 18) + plus) + '</button>';
      };
      const col = (list, side) => '<div class="plSlots ' + side + '">' + list.map(([k, l]) => one(k, l)).join('') + '</div>';
      const low = (k, l) => '<div class="plWs1">' + one(k, l, true) + '<span class="plWl">' + l + '</span></div>';
      o += col(SLOTS.slice(0, 5), 'l') + col(SLOTS.slice(5, 9), 'r') +
        '<div class="plWbar">' + low('mischia', 'Mischia') + low('mano2', '2ª mano') + ac + low('distanza', 'Distanza') + low('munizioni', 'Munizioni') + '</div>';
      if (P.menu && P.menu.kind === 'slot') o += slotPop(s, h, P.menu.slot);
    } else o += '<div class="plWbar">' + ac + '</div>';
    o += '</div>';
  } else o += '<div class="plAcLine">CA <b>' + R.acValue(s) + '</b></div>';
  // mischia e distanza
  const wcard = (lbl, i) => {
    const w = s.atk[i]; if (!w) return '<div class="plW empty"><span class="plH">' + lbl + '</span><span class="small muted">nessun attacco</span></div>';
    const f = R.dmgFormula(s, w), m = /^(\d*)d(\d+)([+-]\d+)?$/.exec(f), rng = m ? ((Number(m[1]) || 1) + num(m[3])) + '–' + ((Number(m[1]) || 1) * Number(m[2]) + num(m[3])) : f;
    const occ = R.manoOccupata(s, w), pr = R.dueMani(w) || R.twoHanded(s, w) ? '2 mani' : w.dmg2 ? '1 mano' : '';
    return '<div class="plW' + (occ ? ' occ' : '') + '"' + (occ ? ' title="' + esc(dueManiMsg(s, w)) + '"' : '') + '><span class="plH">' + lbl + (pr ? ' <i class="plPresa">' + pr + '</i>' : '') + '</span><b class="plWn">' + esc(w.n || 'Attacco') + '</b><div class="plWb"><button class="btn small" data-act="roll:atk:' + i + '">Colpire ' + R.fmt(R.atkBonus(s, w)) + '</button><button class="btn small" data-act="roll:dmg:' + i + '" title="' + esc(f) + '">' + esc(rng) + '</button></div></div>';
  };
  const bar = barOn();       // con la barra in basso il pannello è solo da guardare: i tiri e gli usi stanno nella barra
  if (!bar) o += '<div class="plWs">' + wcard('Mischia', h.mel) + wcard('Distanza', h.rng) + '</div>';
  // vantaggio / svantaggio per il prossimo tiro di d20 (attacco, tiro salvezza, prova, iniziativa); poi torna normale
  if (!bar) o += '<div class="advSeg plAdv" role="group" aria-label="Prossimo tiro">' + [[1, 'Vantaggio'], [0, 'Normale'], [-1, 'Svantaggio']].map(([v, l]) =>
    '<button class="' + (P.adv === v ? 'on' : '') + '" data-act="adv:' + v + '">' + l + '</button>').join('') + '</div>';
  // barra rapida
  if (!bar) o += '<div class="plHead"><span class="plH">Barra rapida</span><button class="plPersBtn" data-act="pers">Personalizza</button></div><div class="plQuick">' +
    (h.fav.map(k => [k, favInfo(k)]).filter(x => x[1]).map(([k, f]) => '<button class="plQ' + (f.hot ? ' hot' : '') + (f.rc || '') + (f.pips && !f.pips[0] ? ' spent' : '') + '" data-act="fav:' + k + '" title="' + esc(f.n + ' · ' + f.sub) + '" aria-label="' + esc(f.n + ' ' + f.sub) + '">' + (f.pic || svg(f.ic, 22)) +
      (f.pips ? '<span class="pp">' + Array.from({ length: Math.min(6, f.pips[1]) }, (_, j) => '<i class="plDm' + (j < f.pips[0] ? '' : ' u') + '"></i>').join('') + '</span>' : '<span class="b">' + esc(f.sub) + '</span>') + '</button>').join('')) + '</div>';
  if (!bar && P.menu && P.menu.kind === 'fav' && !P.menu.inc) o += menuHTML();
  // incantesimi pronti (trucchetti e preparati), senza doverli mettere nella barra rapida: con nome, livello e slot
  if (!bar) {
    const sps = s.spell.list.map((sp, i) => [sp, i]).filter(([sp, i]) => sp.n && (!num(sp.lv) || sp.prep || sp.free) && !h.fav.includes('spell:' + i));
    if (sps.length) o += '<div class="plHead"><span class="plH">Incantesimi</span></div><div class="plInc">' + sps.map(([sp, i]) => {
      const lv = num(sp.lv), vuoto = lv && !castOpts(sp).some(x => x.left > 0), on_ = P.menu && P.menu.inc && P.menu.key === 'spell:' + i;
      return '<button class="plIncB' + (on_ ? ' on' : '') + '" data-act="inc:' + i + '"' + (vuoto ? ' title="Nessuno slot rimasto"' : '') + '><span class="n">' + esc(sp.n) + '</span><span class="lv' + (vuoto ? ' u' : '') + '">' + (lv ? lv + '°' : 'trucchetto') + (/concentrazione/i.test(sp.d || '') || sp.conc ? ' · C' : '') + '</span></button>' + (on_ ? menuHTML() : '');
    }).join('') + '</div>';
  }
  if (!bar && P.menu && P.menu.kind === 'dmg') { const sp = s.spell.list[P.menu.i], f = sp && spellFormula(sp, P.menu.lv, false, s); if (f) o += '<div class="plMenuInline"><button class="btn small pri" data-act="roll:sdmg:' + P.menu.i + ':' + P.menu.lv + '">' + (sp.heal ? 'Cura ' : 'Danni ') + esc(f) + '</button><button class="btn small" data-act="close">Chiudi</button></div>'; }
  // cariche e slot
  if (h.resOn) {
    const rs = s.res.map((r, i) => !bar && h.fav.includes('res:' + i) ? '' : '<div class="plRes"><span>' + esc(r.n || 'Carica') + '</span><span class="pips">' + Array.from({ length: Math.min(12, R.resMax(s, r)) }, (_, j) => '<i class="plDm' + (j < R.resLeft(s, r) ? '' : ' u') + '"></i>').join('') + '</span>' + (bar ? '' : '<button class="btn small" data-act="res:' + i + '"' + (R.resLeft(s, r) ? '' : ' disabled') + '>Usa</button>') + '</div>').join('');
    const sl = Array.from({ length: 9 }, (_, i) => { const m = R.slotMax(s, i); if (!m) return ''; const u = Math.min(num(s.spell.slots[i].u), m); return '<span class="plSl"><b>' + (i + 1) + '°</b>' + Array.from({ length: m }, (_, j) => '<i class="plPip' + (j < m - u ? '' : ' u') + '"></i>').join('') + '</span>'; }).join('');
    const pm = R.pactMax(s), pc = pm.n ? '<span class="plSl"><b>Patto</b>' + Array.from({ length: pm.n }, (_, j) => '<i class="plPip' + (j < pm.n - num(s.spell.pact.u) ? '' : ' u') + '"></i>').join('') + '</span>' : '';
    if (rs || sl || pc) o += '<div class="plHead"><span class="plH">' + (rs ? 'Cariche e slot' : 'Slot degli incantesimi') + '</span></div>' + rs + (sl || pc ? '<div class="plSls">' + sl + pc + '</div>' : '');
  }
  if (!bar) o += '<div class="plRest"><button class="btn small" data-act="rest:0">Riposo breve</button><button class="btn small" data-act="rest:1">Riposo lungo</button></div>';
  // zaino
  if (h.invOn) {
    const eqNames = new Set(Object.values(h.eq).filter(Boolean).map(x => x.toLowerCase()).concat([h.mel, h.rng].filter(i => i >= 0 && s.atk[i]).map(i => String(s.atk[i].n).toLowerCase())));
    const cells = s.inv.items.map((it, i) => '<button class="plCell' + (eqNames.has(String(it.n).toLowerCase()) ? ' eq' : '') + rarCls(it) + (it.nuovo ? ' nuovo' : '') + '" data-act="item:' + i + '" title="' + esc(it.n + (num(it.q) > 1 ? ' ×' + num(it.q) : '') + (it.g ? ' · ' + it.g : '')) + '">' + itemPic(it, 24) + (num(it.q) > 1 ? '<span class="q">' + num(it.q) + '</span>' : '') + '</button>');
    while (cells.length < 21 || cells.length % 7) cells.push('<span class="plCell empty"></span>');
    const w = R.invWeight(s), m = R.carryMax(s) || 1, p = Math.min(100, w / m * 100);
    o += '<div class="plHead"><span class="plH">Zaino</span><span class="small muted">' + s.inv.items.length + ' oggetti · ✦ ' + s.inv.items.filter(x => x.att).length + '/3</span></div>' +
      '<div class="plInv"><div class="plGrid">' + cells.join('') + '</div></div>';
    o += '<div class="plWt" title="Peso trasportato"><span class="ico">' + svg('pietre', 16) + '</span><div class="bar"><i style="width:' + p + '%"' + (w > m ? ' class="over"' : '') + '></i><span class="mk" style="left:' + p + '%"></span><span class="v" style="left:' + p + '%">' + R.fmtKg(w) + '</span></div><b>' + R.fmtKg(m) + '</b></div>';
  }
  return o + '</div>';
}
// menu piccolo sotto il blocco che l'ha aperto
function menuHTML() {
  const s = P.s, m = P.menu;
  let inner = '';
  if (m.kind === 'fav') {
    const [k, a] = m.key.split(':');
    if (k === 'atk') inner = '<button class="btn small pri" data-act="roll:atk:' + a + '">Colpire ' + R.fmt(R.atkBonus(s, s.atk[a])) + '</button><button class="btn small" data-act="roll:dmg:' + a + '">Danni ' + esc(R.dmgFormula(s, s.atk[a])) + '</button>';
    if (k === 'spell') inner = castOpts(s.spell.list[a]).map(o => '<button class="btn small' + (o.left > 0 ? ' pri' : '') + '" data-act="cast:' + a + ':' + o.k + '"' + (o.left > 0 ? '' : ' disabled') + '>' + o.label + (o.k[0] === 's' || o.k === 'p' ? ' (' + o.left + ')' : '') + '</button>').join('');
  }
  return '<div class="plMenuInline">' + inner + '<button class="btn small" data-act="close" aria-label="Chiudi">✕</button></div>';
}
// finestrella accanto alla casella toccata: gli oggetti dello zaino da metterci (con l'immagine) e «Svuota»
function slotPop(s, h, slot) {
  const w = WSLOT[slot], i = SLOTS.findIndex(x => x[0] === slot); if (i < 0 && !w) return '';
  const label = w ? w[1] : SLOTS[i][1], bottom = w || slot === 'mano2' || slot === 'munizioni', right = slot === 'distanza' || slot === 'munizioni';
  const pos = bottom ? 'b ' + (right ? 'br' : 'bl') : (i < 5 ? 'l' : 'r'), style = bottom ? '' : ' style="top:' + (6 + (i < 5 ? i : i - 5) * (h.fig === 'small' ? 38 : 50)) + 'px"';
  let list = '', cur = '';
  if (w) {                                     // Mischia e Distanza: gli attacchi della scheda
    const ci = h[w[0]];
    cur = ci >= 0 && s.atk[ci] ? 'x' : '';
    list = s.atk.map((a, j) => '<button class="plPopI' + (j === ci ? ' on' : '') + '" data-act="wsel:' + w[0] + ':' + j + '"><span class="pic">' + itemPic(s.inv.items.find(it => String(it.n).toLowerCase() === String(a.n).toLowerCase()) || { n: a.n }, 16) + '</span><span class="n">' + esc(a.n || 'Attacco') + '</span></button>').join('');
    // armi dello zaino che non sono ancora negli attacchi (per esempio date dal Master): scegliendole diventano un attacco
    const have = new Set(s.atk.map(a => String(a.n).toLowerCase()));
    const extra = s.inv.items.map((it, j) => [it, j, weaponOf(it)]).filter(([it, , a]) => a && !it.nonId && !have.has(String(it.n).toLowerCase()) && (w[0] === 'rng' ? isRangedWeapon(a) : a.tipo !== 'distanza'));
    if (extra.length) list += '<span class="plPopS small muted">Dallo zaino</span>' + extra.map(([it, j]) => '<button class="plPopI" data-act="wadd:' + w[0] + ':' + j + '"><span class="pic' + rarCls(it) + '">' + itemPic(it, 16) + '</span><span class="n">' + esc(it.n) + '</span></button>').join('');
    if (!list) list = '<span class="small muted">Nessun attacco nella scheda</span>';
    Promise.resolve(loadEquip()).then(() => { if (P.menu && P.menu.kind === 'slot' && WSLOT[P.menu.slot] && !P.armiOk) { P.armiOk = true; draw(); } });
    return '<div class="plPop ' + pos + '" role="dialog" aria-label="' + esc(label) + '"><div class="plPopH"><b>' + esc(label) + '</b><button class="plPopX" data-act="close" aria-label="Chiudi">✕</button></div><div class="plPopL">' + list + '</div>' +
      (cur ? '<button class="plPopI empty" data-act="wsel:' + w[0] + ':-1"><span class="n">Svuota la casella</span></button>' : '') + '</div>';
  }
  cur = String(h.eq[slot] || '').toLowerCase();
  const seen = new Set(), items = s.inv.items.map((it, j) => [it, j]).filter(([it]) => it.n && !seen.has(String(it.n).toLowerCase()) && seen.add(String(it.n).toLowerCase()));
  return '<div class="plPop ' + pos + '"' + style + ' role="dialog" aria-label="' + esc(label) + '">' +
    '<div class="plPopH"><b>' + esc(label) + '</b><button class="plPopX" data-act="close" aria-label="Chiudi">✕</button></div><div class="plPopL">' +
    (items.length ? items.map(([it, j]) => '<button class="plPopI' + (String(it.n).toLowerCase() === cur ? ' on' : '') + '" data-act="eq:' + slot + ':' + j + '"><span class="pic' + rarCls(it) + '">' + itemPic(it, 16) + '</span><span class="n">' + esc(it.n) + '</span></button>').join('') : '<span class="small muted">Lo zaino è vuoto</span>') +
    '</div>' + (cur ? '<button class="plPopI empty" data-act="eq:' + slot + ':-1"><span class="n">Svuota la casella</span></button>' : '') + '</div>';
}
// colore dei bordi del ritratto (di solito il suo sfondo): riempie tutto il riquadro della figura, anche dietro le caselle
function figBg(url) {
  if (P.bg[url] !== undefined) return P.bg[url];
  P.bg[url] = '';
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => {
    try {
      const W = im.naturalWidth, H = im.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (const [px, py] of [[0, 0], [W - 6, 0], [0, H - 6], [W - 6, H - 6]]) {
        const d = x.getImageData(Math.max(0, px), Math.max(0, py), 6, 6).data;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++; }
      }
      P.bg[url] = a / n > 200 ? 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')' : '';   // PNG trasparente: resta lo sfondo della plancia
    } catch (e) { P.bg[url] = ''; }
    if (P.bg[url]) draw();
  };
  im.src = url;
  return '';
}
// menu di un oggetto dello zaino: tasto destro (sul telefono: tieni premuto e stacca), vicino al punto toccato.
// Poche voci: per equipaggiare si trascina l'oggetto sulla casella.
function ctxHTML() {
  const s = P.s, c = P.ctx, it = s && s.inv.items[c.i]; if (!it) return '';
  const h = hud(), at = whereIs(it, h), row = (act, txt, dis) => '<button class="plCtxI" role="menuitem" data-act="' + act + '"' + (dis ? ' disabled' : '') + '>' + txt + '</button>';
  // menu snello: niente immagine e nome (si vedono già nella casella), solo le azioni e una riga di descrizione
  let o = '<div class="plCtx" role="menu" aria-label="' + esc(it.n) + '" style="left:' + c.x + 'px;top:' + c.y + 'px">';
  if (consumable(it)) o += row('use:' + c.i, 'Usa', num(it.q) <= 0);
  if (at.length) o += row('unq:' + c.i, 'Togli dalla casella <span class="muted">(' + esc(at.map(slotName).join(', ')) + ')</span>');
  const desc = [it.rar, it.note, it.d].filter(Boolean).join(' · ');
  if (desc) o += '<div class="plCtxD" title="' + esc(desc) + '">' + esc(desc) + '</div>';
  // dare a un altro giocatore del tavolo (il suo personaggio), o eliminare; con più pezzi: uno o tutti
  const q = Math.max(1, num(it.q)), chi = destinatari();
  if (c.dai) {
    o += '<div class="plCtxT small muted">Dai ' + (q > 1 ? (c.tutti ? 'tutti (' + q + ')' : '1') : '') + ' a…</div>';
    if (q > 1) o += row('daiN:' + c.i, c.tutti ? 'Solo 1' : 'Tutti (' + q + ')');
    o += chi.length ? chi.map(t => row('daiA:' + c.i + ':' + t.id, esc(t.name || 'Personaggio') + ' <span class="muted">(' + esc(memberName(t.owner)) + ')</span>')).join('') : '<div class="plCtxT small muted">Nessun altro giocatore con un personaggio in questa scena</div>';
  } else {
    if (!isGm()) o += row('dai:' + c.i, 'Dai a un giocatore…');
    o += row('delIt:' + c.i + ':1', q > 1 ? 'Elimina 1' : 'Elimina');
    if (q > 1) o += row('delIt:' + c.i + ':' + q, 'Elimina tutti (' + q + ')');
  }
  return o + '</div>';
}
function openCtx(i, x, y) {
  P.menu = null;
  const it = P.s && P.s.inv.items[i];
  if (it && it.nuovo) { delete it.nuovo; save({ 'inv.items': P.s.inv.items }); }   // visto: via il segno «Nuovo»
  P.ctx = { i, x: Math.max(4, Math.min(x, innerWidth - 240)), y: Math.max(4, Math.min(y, innerHeight - 260)) };
  draw();
  const m = box.querySelector('.plCtx'); if (m) { const r = m.getBoundingClientRect(); if (r.bottom > innerHeight - 4) m.style.top = Math.max(4, innerHeight - r.height - 4) + 'px'; const f = m.querySelector('.plCtxI'); if (f) f.focus(); }
}
// personaggi degli altri giocatori in questa scena (a chi si può dare un oggetto)
function destinatari() {
  const io = tok();
  return S.tokens.filter(t => t.owner && t.owner !== S.user.uid && !t.hidden && (!io || t.id !== io.id) &&
    (S.members || []).some(m => m.id === t.owner && m.role !== 'gm'));
}
// toglie q pezzi dell'oggetto i dallo zaino (tutti se q ≥ quantità); se non ne resta nessuno con quel nome, lo
// toglie anche dalle caselle. Vale anche per la scheda aperta (sennò il suo prossimo salvataggio lo rimetterebbe).
// Risponde con l'oggetto tolto (con la quantità tolta)
function togliOggetto(i, q) {
  const s = P.s, it = s.inv.items[i]; if (!it) return null;
  const tot = Math.max(1, num(it.q)), tutto = q >= tot, tolto = Object.assign({}, it, { q: tutto ? tot : q });
  delete tolto.nuovo;
  const mut = sc => {
    const its = sc.inv && sc.inv.items; if (!its) return;
    const j = its.findIndex(x => x.n === it.n && (x.gid || '') === (it.gid || '')); if (j < 0) return;
    if (tutto) its.splice(j, 1); else its[j].q = num(its[j].q) - q;
  };
  mut(s);
  const patch = { 'inv.items': s.inv.items };
  if (tutto && !s.inv.items.some(x => low(x.n) === low(it.n))) {
    const h = hud(), at = whereIs(it, h);
    if (at.length) {
      const nh = Object.assign({}, s.hud || {}), eq = Object.assign({}, h.eq);
      at.forEach(k => { if (WSLOT[k]) nh[WSLOT[k][0]] = -1; else eq[k] = ''; });
      nh.eq = eq; s.hud = nh; patch.hud = nh;
    }
  }
  if (hooks.sheetLocal && P.ref) hooks.sheetLocal(P.ref.path, mut);
  save(patch); draw();
  return tolto;
}
// lo consegna al personaggio di un altro giocatore (doni.js lo mette nel suo zaino, anche se adesso non c'è)
async function daiOggetto(i, tokId, q) {
  const t = S.tokens.find(x => x.id === tokId), it = P.s && P.s.inv.items[i]; if (!t || !it) return;
  const gid = doc(db, 'tables', tid, 'doni', 'x').id + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const item = Object.assign({}, it, { q: Math.min(q, Math.max(1, num(it.q))) }); delete item.nuovo; delete item.att;
  const io = tok();
  try {
    await setDoc(doc(db, 'tables', tid, 'doni', gid), { to: t.owner, tok: t.id, char: null, kind: 'dai', gid, item, by: S.user.uid,
      da: String((io && io.name) || memberName(S.user.uid)).slice(0, 60), at: serverTimestamp() });
    togliOggetto(i, item.q);
    toast('Hai dato ' + it.n + (item.q > 1 ? ' ×' + item.q : '') + ' a ' + (t.name || 'Personaggio'));
  } catch (er) { toast(errMsg(er), true); }
}
function closeCtx() { if (P.ctx) { P.ctx = null; draw(); } }
function placeMenu() { /* il menu è disegnato in linea, sotto il blocco: niente da posizionare */ }
function persHTML() {
  const s = P.s, h = hud(), favs = h.fav.filter(k => favInfo(k));
  let o = '<div class="plBody plPers"><div class="plHead"><b class="plTitle">Personalizza la plancia</b><button class="btn small pri" data-act="pers">Fatto</button></div>' +
    '<p class="small muted">La stellina mette la scorciatoia nella barra rapida; le frecce cambiano l\'ordine. La scheda del personaggio non cambia.</p>' +
    '<div class="plH">Barra rapida (' + favs.length + ')</div>' +
    favs.map((k, i) => '<div class="plPr"><span class="n">' + esc(favInfo(k).n) + '</span><button class="btn small" data-act="mv:' + i + ':-1"' + (i ? '' : ' disabled') + ' aria-label="Su">▲</button><button class="btn small" data-act="mv:' + i + ':1"' + (i < favs.length - 1 ? '' : ' disabled') + ' aria-label="Giù">▼</button><button class="plStar on" data-act="favT:' + k + '" aria-label="Togli dalla barra">★</button></div>').join('');
  let grp = '';
  allFavs().filter(([, k]) => !h.fav.includes(k)).forEach(([g, k]) => {
    const f = favInfo(k); if (!f) return;
    if (g !== grp) { o += '<div class="plH">' + g + '</div>'; grp = g; }
    o += '<div class="plPr"><span class="n">' + esc(f.n) + '</span><span class="small muted">' + esc(f.sub) + '</span><button class="plStar" data-act="favT:' + k + '" aria-label="Metti nella barra">☆</button></div>';
  });
  const opt = (sel, cur) => '<option value="-1">— nessuno —</option>' + s.atk.map((w, i) => '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + esc(w.n || 'Attacco') + '</option>').join('');
  o += '<div class="plH">Mischia e distanza</div><div class="plPr"><span class="n">Mischia</span><select data-hud="mel">' + opt('mel', h.mel) + '</select></div><div class="plPr"><span class="n">Distanza</span><select data-hud="rng">' + opt('rng', h.rng) + '</select></div>';
  o += '<div class="plH">Cosa mostrare</div><div class="plPr"><span class="n">Figura</span><select data-hud="fig"><option value="big"' + (h.fig === 'big' ? ' selected' : '') + '>Grande</option><option value="small"' + (h.fig === 'small' ? ' selected' : '') + '>Piccola</option><option value="off"' + (h.fig === 'off' ? ' selected' : '') + '>Nascosta</option></select></div>' +
    [['eqOn', 'Caselle dell\'equipaggiamento'], ['resOn', 'Cariche e slot'], ['invOn', 'Zaino']].map(([k, l]) => '<label class="plPr"><span class="n">' + l + '</span><input type="checkbox" data-hud="' + k + '"' + (h[k] ? ' checked' : '') + '></label>').join('');
  return o + '</div>';
}

/* ---------- trascinare ---------- */
// Dallo zaino a una casella (o alla barra rapida, se si consuma), da una casella di nuovo allo zaino per toglierlo.
// Mouse: si preme e si sposta. Telefono: si tiene premuto (l'oggetto si solleva) e poi si sposta; se si stacca senza
// spostarsi si apre il menu. Mentre si trascina si accendono solo i posti dove l'oggetto può andare.
const D = { st: null, after: false };
function dragDown(e) {
  if (e.button || !P.s || P.pers) return;
  const cell = e.target.closest('.plCell[data-act^="item:"]'), slot = !cell && e.target.closest('.plSlot.on[data-act^="slot:"]');
  if (!cell && !slot) return;
  const touch = e.pointerType !== 'mouse';
  D.st = { src: cell ? { i: Number(cell.dataset.act.split(':')[1]) } : { slot: slot.dataset.act.slice(5) }, x: e.clientX, y: e.clientY, id: e.pointerId, touch, armed: !touch, on: false };
  if (touch) D.st.t = setTimeout(() => { if (!D.st) return; D.st.armed = true; (cell || slot).classList.add('lift'); if (navigator.vibrate) navigator.vibrate(15); }, 350);
}
function dragMove(e) {
  const st = D.st; if (!st || e.pointerId !== st.id) return;
  const d = Math.hypot(e.clientX - st.x, e.clientY - st.y);
  if (!st.on) {
    if (!st.armed) { if (d > 10) dragStop(); return; }                    // telefono: si è mosso subito, sta scorrendo
    if (d < 7) return;
    dragStart(st);
  }
  st.ghost.style.left = e.clientX + 'px'; st.ghost.style.top = e.clientY + 'px'; st.cx = e.clientX; st.cy = e.clientY;
  dragHover(st);
}
// la casella sotto il dito (solo quelle accese)
function dragHover(st) {
  const el = document.elementFromPoint(st.cx, st.cy), tg = el && el.closest('#plancia .dropOk');
  if (tg !== st.hov) { if (st.hov) st.hov.classList.remove('dropHov'); st.hov = tg; if (tg) tg.classList.add('dropHov'); }
}
function dragStart(st) {
  const s = P.s, it = st.src.slot ? null : s.inv.items[st.src.i];
  if (!st.src.slot && !it) return dragStop();
  st.on = true; st.tg = st.src.slot ? { slots: [], quick: false, inv: true } : { slots: slotsFor(it), quick: consumable(it), inv: false };
  P.ctx = null; P.menu = null; P.drag = st.tg; draw();
  const h = hud(), name = st.src.slot ? (WSLOT[st.src.slot] ? (s.atk[h[WSLOT[st.src.slot][0]]] || {}).n : h.eq[st.src.slot]) : it.n;
  const pi = it || s.inv.items.find(x => low(x.n) === low(name)) || { n: name };
  st.ghost = document.createElement('div'); st.ghost.className = 'plGhost' + rarCls(pi); st.ghost.innerHTML = itemPic(pi, 28);
  document.body.appendChild(st.ghost);
  // vicino al bordo del pannello la pagina scorre da sola (lo zaino è in basso, la figura in alto)
  let sc = box; while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
  st.sc = sc && sc !== document.body ? sc : document.scrollingElement;
  const tick = () => {
    if (D.st !== st) return;
    if (st.cy !== undefined) {
      const r = st.sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : st.sc.getBoundingClientRect();
      const v = st.cy < r.top + 48 ? -Math.ceil((r.top + 48 - st.cy) / 4) : st.cy > r.bottom - 48 ? Math.ceil((st.cy - r.bottom + 48) / 4) : 0;
      if (v) { st.sc.scrollTop += v; dragHover(st); }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function dragMarks() {                     // dopo ogni disegno, mentre si trascina
  const tg = P.drag; if (!tg) return;
  box.classList.add('dragging');
  box.querySelectorAll('.plSlot[data-act^="slot:"]').forEach(b => b.classList.toggle('dropOk', tg.slots.includes(b.dataset.act.slice(5))));
  const q = box.querySelector('.plQuick'); if (q) q.classList.toggle('dropOk', tg.quick);
  const v = box.querySelector('.plInv'); if (v) v.classList.toggle('dropOk', tg.inv);
}
function dragStop() {
  const st = D.st; if (!st) return;
  clearTimeout(st.t); D.st = null;
  if (st.ghost) st.ghost.remove();
  box.querySelectorAll('.lift').forEach(x => x.classList.remove('lift'));
  if (st.on) { P.drag = null; box.classList.remove('dragging'); D.after = true; setTimeout(() => { D.after = false; }, 0); draw(); }
}
function dragEnd(e, drop) {
  const st = D.st; if (!st || e.pointerId !== st.id) return;
  const tg = st.on && drop && st.hov, src = st.src;
  if (!st.on && st.touch && st.armed && drop && src.i !== undefined) { dragStop(); return openCtx(src.i, e.clientX, e.clientY); }   // tenuto premuto senza spostarsi
  dragStop();
  if (!tg) return;
  if (tg.classList.contains('plSlot')) return putIn(tg.dataset.act.slice(5), src.i);
  if (tg.classList.contains('plQuick')) { const h = hud(), key = 'item:' + src.i; if (h.fav.includes(key)) return; toast(P.s.inv.items[src.i].n + ' nella barra rapida'); return saveHud({ fav: h.fav.concat([key]) }); }
  if (tg.classList.contains('plInv') && src.slot) return takeOut([src.slot]);
}


/* ---------- barra in basso, in stile Baldur's Gate 3 (giocatori, schermi grandi) ---------- */
// Al centro in basso: ritratto (CA, PF; clic = scheda completa), risorse del turno (Azione, Azione bonus, Reazione,
// movimento: solo in combattimento, si azzerano a ogni turno), linguette e due righe di icone prese dalla scheda
// (attacchi, incantesimi, cariche, oggetti da usare, prove), a destra vantaggio, Muovi, Difendi e Fine turno.
// Il clic su un'icona fa quello che faceva la plancia (stesse funzioni: rollKey, cast, useRes, useItem, rest).
let bar = null, tipEl = null;
// accesa o spenta da ognuno per sé in Impostazioni → Aspetto (regoleauto.js). Spenta: la plancia di destra fa tutto
// come sul telefono
const barOn = () => !isGm() && !phone() && planciaMia() && !!P.s && !!tok();
const TABS = [['tutto', 'Tutto', 'combattimento'], ['armi', 'Armi', 'armi'], ['magie', 'Magie', 'magia'], ['oggetti', 'Oggetti', 'pozione'], ['azioni', 'Azioni', 'passi'], ['prove', 'Prove', 'dadi']];
// la linguetta Azioni (Scatto, Disimpegno, Aiuto, lotta) c'è solo in combattimento con quelle regole accese
const tabVisibile = k => k !== 'azioni' || (combatOn() && (auto('azioni') || auto('lotta')));
const RANGED = w => /arco|balestr|fionda|giavellott|dardo|freccia|cerbottana/i.test(w.n || '') || /munizioni|gittata/i.test(w.note || '');
const COL_M = '#ff8f70', COL_D = '#8fd88a';      // attacco in mischia (rosso) e a distanza (verde) nella barra
const CONSUMA = /pozione|pergamena|olio|antitossina|fuoco dell'alchimista|acqua santa|bomba|elisir|razione|kit del guaritore/i;
// azioni del turno: si azzerano quando cambia il turno
function eco() {
  const k = turnoKey();
  // la Reazione resta spesa per tutto il round: torna libera solo all'inizio del proprio turno
  if (P.eco.key !== k) {
    const t = tok(), ora = !!(t && combatOn() && mioTurno(t.id)), era = !!P.eco.mio;
    const re = !!P.eco.re && !ora;
    P.eco = { key: k, az: false, bo: false, re, mv: 0, att: 0, mio: ora };
    if (era && !ora) setTimeout(fineMioTurno, 0);      // dopo il ridisegno in corso
    if (ora) setTimeout(inizioMioTurno, 0);
  }
  return P.eco;
}
// «Muovi»: dopo uno spostamento resta attivo con i metri che restano (il movimento si può spezzare: un pezzo,
// un attacco, il resto); si chiude con Esc, con lo stesso pulsante, a metri finiti o a fine turno
function muovi(s, t) {
  let resta = velocita(s, t) - eco().mv, costo = 1;
  const cr = R.velocitaCarico(s);   // il perché, una volta per turno
  if (cr && combatOn() && !eco().caricoDetto) { eco().caricoDetto = true; toast('Velocità al massimo ' + String(cr.max).replace('.', ',') + ' m: ' + cr.perche, true); }
  if (auto('prono') && combatOn() && K.haCond(t, 'prono')) {
    const pr = proneMuovi(velocita(s, t), eco().mv, () => { const c = Object.assign({}, t.conds || {}); delete c.prono; if (hooks.changeTok) hooks.changeTok(t.id, { conds: c }); });
    eco().mv += pr.spesi; resta = pr.resta; costo = pr.costo; toast(pr.msg); drawBar();
    if (resta < 1.5 && costo === 1) { if (!barOn()) draw(); return; }
  }
  avviaMuovi(t, resta, m => {
    eco().mv += m * costo; drawBar();
    const ora = S.tokens.find(x => x.id === t.id), sc = P.s;
    if (ora && sc && combatOn() && mioTurno(ora.id) && velocita(sc, ora) - eco().mv >= 1.5) { muovi(sc, ora); drawBar(); }
    if (!barOn()) draw();
  });
}
// Attacco extra: l'azione Attacco comprende più attacchi (2, 3 o 4); l'Azione è spesa dopo l'ultimo
// durate (regole 2024): all'inizio del proprio turno finiscono Difendi, Disimpegno e Attacco irruento; l'Ira finisce
// alla fine del turno se non hai attaccato, non hai costretto un nemico a un TS e non l'hai prolungata (azione bonus)
const FINO_AL_TURNO = ['difendi', 'disimpegno', 'irruento', 'miraFerma', 'preparato'];
// Difendi, Scatto, Disimpegno, Aiuto
function azioneStd(k) {
  const s = P.s, t = tok(); if (!s || !t) return;
  const ek = (k === 'scatto' || k === 'disimpegno') && R.ha(s, 'Azione scaltra') && eco().az ? 'bo' : 'az';
  if (!libera(ek)) return;
  if (k === 'aiuto') return aiuto(s.nome || t.name || 'Il personaggio', () => usaEco(ek));
  usaEco(ek);
  if (k === 'scatto') { if (combatOn()) eco().mv -= velocita(s, t); if (MV.on) { fineMuovi(); muovi(s, t); } drawBar(); return toast('Scatto: +' + velocita(s, t).toLocaleString('it-IT') + ' m di movimento in questo turno'); }
  s.attivi = Object.assign({}, s.attivi || {}, { [k]: true });
  save({ attivi: s.attivi }); sincPedina(s); draw();
  toast(k === 'difendi' ? 'Difendi: fino al tuo prossimo turno chi ti attacca ha svantaggio e hai vantaggio ai TS di Destrezza' : 'Disimpegno: in questo turno puoi muoverti senza attacchi di opportunità');
}
/* ---------- blocco 9: le azioni che mancavano (regola «Azioni di tutti») ---------- */
const metriDa = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 1.5;
const roundOra = () => num(String(turnoKey() || '').split('|')[0]);
// la pedina di un altro la segna il Master (raccolta «aree», barramaster.js); la mia la scrivo io
function alMaster(t, o, tipo, nome, effetto) {
  return setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome, ab: '', abN: '', cd: 0, dmg: '', tipo, meta: false, bersagli: [o.id], stato: 'attesa', ts: Date.now(), effetto: String(effetto).slice(0, 60) })
    .then(() => true, er => { toast(errMsg(er), true); return false; });
}
// Aiuto: l'alleato scelto ha vantaggio al suo prossimo tiro per colpire o alla prossima prova (ef.aiu sulla sua pedina;
// vale fino all'inizio del mio prossimo turno: al più il round dopo)
async function aiuto(nome, spendi) {
  const t = tok(); if (!t) return;
  const alleati = S.tokens.filter(o => !o.hidden && o.id !== t.id && !isDown(o) && isPlayer(o.owner));
  if (!alleati.length) return toast('Aiuto: nessun alleato in scena', true);
  const k = await scegli('Aiuto · chi aiuti?', alleati.map(o => [o.id, o.name || '?', metriDa(t, o).toLocaleString('it-IT') + ' m' + (o.ef && o.ef.aiu ? ' · ha già un aiuto' : '')]));
  const o = k && S.tokens.find(x => x.id === k); if (!o) return;
  if (o.owner === S.user.uid) hooks.changeTok(o.id, { ef: Object.assign({}, o.ef, { aiu: { da: String(nome).slice(0, 40), r: roundOra() } }) });
  else if (!(await alMaster(t, o, 'aiuto', 'Aiuto', nome))) return;
  if (spendi) spendi();
  if (hooks.chat) hooks.chat(nome + ' aiuta ' + (o.name || '?') + ': vantaggio al prossimo tiro per colpire o alla prossima prova');
  toast('Aiuto: ' + (o.name || '?') + ' ha vantaggio al prossimo tiro per colpire o alla prossima prova'); draw();
}
// l'Aiuto ricevuto, se vale ancora: chi l'ha dato (per la nota del tiro); consumaAiuto lo toglie dopo il tiro
function aiutoMio(t) {
  const a = auto('azioni') && t && t.ef && t.ef.aiu; if (!a) return '';
  if (combatOn() && roundOra() - num(a.r) > 1) { consumaAiuto(t); return ''; }
  return a.da || 'un alleato';
}
function consumaAiuto(t) { if (!t || !t.ef || !t.ef.aiu) return; const ef = Object.assign({}, t.ef); delete ef.aiu; hooks.changeTok(t.id, { ef }); }
// Nascondersi: Furtività CD 15; riuscito, Invisibile finché non attacchi, lanci un incantesimo o ti trovano (il Master
// toglie la condizione). Il totale è la CD per trovarti: il Master lo vede sulla pedina
async function nascondersi() {
  const s = P.s, t = tok(); if (!s || !t) return;
  if (R.attivo(s, 'nascosto')) return esciNascondiglio('esci');
  const ek = R.ha(s, 'Azione scaltra') && eco().az ? 'bo' : 'az';
  if (!libera(ek)) return;
  const r = await rollKey('sk:furtivita'); if (!r || typeof r.total !== 'number') return;
  usaEco(ek);
  const nome = s.nome || t.name || 'Il personaggio', cur = tok() || t;
  if (r.total < 15) { if (hooks.chat) hooks.chat(nome + ' prova a nascondersi, ma non ci riesce (' + r.total + ')'); toast('Nascondersi: ' + r.total + ', serve almeno 15', true); return draw(); }
  const gia = K.haCond(cur, 'invisibile');
  if (!gia) hooks.changeTok(cur.id, { conds: Object.assign({}, cur.conds, { invisibile: 1 }) });     // prima la condizione, poi lo stato
  s.attivi = Object.assign({}, s.attivi || {}, { nascosto: r.total }); if (!gia) s.attivi.nasInv = true;
  save({ attivi: s.attivi }); sincPedina(s);
  if (hooks.chat) hooks.chat(nome + ' si nasconde (Furtività ' + r.total + '): per trovarlo serve Percezione CD ' + r.total);
  toast('Nascosto: hai la condizione Invisibile finché non attacchi, lanci un incantesimo o ti trovano'); draw();
}
function esciNascondiglio(perche) {
  const s = P.s, t = tok(); if (!s || !t || !R.attivo(s, 'nascosto')) return;
  const inv = s.attivi.nasInv; delete s.attivi.nascosto; delete s.attivi.nasInv;
  save({ attivi: s.attivi }); sincPedina(s);
  if (inv && perche !== 'trovato' && K.haCond(t, 'invisibile')) { const c = Object.assign({}, t.conds); delete c.invisibile; hooks.changeTok(t.id, { conds: c }); }
  const nome = s.nome || t.name || 'Il personaggio';
  const frase = { esci: ' esce dal nascondiglio', attacco: ' attacca: non è più nascosto', magia: ' lancia un incantesimo: non è più nascosto', trovato: '' }[perche];
  if (frase && hooks.chat) hooks.chat(nome + frase);
  toast(perche === 'trovato' ? 'Ti hanno trovato: non sei più nascosto' : 'Non sei più nascosto'); draw();
}
// Preparare: si sceglie cosa fare al segnale (l'Azione si spende ora); al segnale si clicca di nuovo e si usa la reazione.
// Finisce all'inizio del mio prossimo turno (FINO_AL_TURNO)
const PREP_N = { attacco: 'un attacco', incantesimo: 'un incantesimo', movimento: 'un movimento', altro: 'un\'altra azione' };
async function preparare() {
  const s = P.s, t = tok(); if (!s || !t) return;
  if (R.attivo(s, 'preparato')) return scattaPreparato();
  if (!libera('az')) return;
  const h = hud(), armi = [h.mel, h.rng].filter((i, j, a) => typeof i === 'number' && s.atk[i] && a.indexOf(i) === j);
  const opz = armi.map(i => ['atk' + i, 'Un attacco con ' + (s.atk[i].n || 'l\'arma'), 'al segnale attacchi'])
    .concat([['incantesimo', 'Un incantesimo', 'al segnale lo lanci dalla barra'], ['movimento', 'Un movimento', 'al segnale ti muovi fino alla tua velocità'], ['altro', 'Un\'altra azione', 'la descrivi al Master']]);
  const k = await scegli('Preparare · cosa farai al segnale?', opz); if (!k) return;
  if (!libera('az')) return;
  usaEco('az');
  const pr = k.startsWith('atk') ? { k: 'attacco', i: Number(k.slice(3)) } : { k };
  s.attivi = Object.assign({}, s.attivi || {}, { preparato: pr });
  save({ attivi: s.attivi }); sincPedina(s);
  const nome = s.nome || t.name || 'Il personaggio', cosa = pr.k === 'attacco' ? 'un attacco con ' + (s.atk[pr.i].n || 'l\'arma') : PREP_N[pr.k];
  if (hooks.chat) hooks.chat(nome + ' prepara ' + cosa + ': dice al Master il segnale');
  toast('Preparato: quando arriva il segnale clicca di nuovo l\'icona (usa la reazione)'); draw();
}
function scattaPreparato() {
  const s = P.s, t = tok(); if (!s || !t) return;
  const pr = s.attivi.preparato; if (!pr) return;
  if (!libera('re')) return;
  delete s.attivi.preparato; save({ attivi: s.attivi }); sincPedina(s);
  usaEco('re');
  const nome = s.nome || t.name || 'Il personaggio';
  if (hooks.chat) hooks.chat(nome + ': arriva il segnale, usa l\'azione preparata (reazione)');
  if (pr.k === 'attacco' && s.atk[pr.i]) { draw(); P.prepara = true; try { return rollKey('atk:' + pr.i); } finally { P.prepara = false; } }   // fuori dal mio turno: come una reazione
  toast(pr.k === 'incantesimo' ? 'Lancia l\'incantesimo dalla barra: la reazione è già segnata' : pr.k === 'movimento' ? 'Muoviti fino alla tua velocità (Muovi)' : 'Fai l\'azione preparata: la reazione è segnata');
  draw();
}
// Stabilizzare: un compagno a 0 PF entro 1,5 m. Kit da guaritore (niente prova) o Medicina CD 10; riuscito, non tira
// più contro la morte (3 successi)
const daStabilizzare = t => S.tokens.filter(o => o.id !== t.id && !o.hidden && isPlayer(o.owner) && isDown(o) && !['stable', 'dead'].includes(dsState(o)) && metriDa(t, o) <= 1.5);
async function stabilizza(id) {
  const s = P.s, t = tok(), o = S.tokens.find(x => x.id === id); if (!s || !t || !o) return;
  if (!libera('az')) return;
  const kit = ((s.inv && s.inv.items) || []).some(it => /kit da guaritore/i.test(it.n || '') && num(it.q) > 0);
  const k = kit ? await scegli('Stabilizzare ' + (o.name || '?'), [['kit', 'Kit da guaritore', 'riesce senza prova'], ['med', 'Prova di Medicina', 'CD 10']]) : 'med';
  if (!k) return;
  let ok = true, come = 'con il kit da guaritore';
  if (k === 'med') { const r = await rollKey('sk:medicina'); if (!r || typeof r.total !== 'number') return; ok = r.total >= 10; come = 'Medicina ' + r.total; }
  usaEco('az');
  const nome = s.nome || t.name || 'Il personaggio';
  if (!ok) { if (hooks.chat) hooks.chat(nome + ' prova a stabilizzare ' + (o.name || '?') + ', ma non ci riesce (' + come + ')'); toast('Stabilizzare: ' + come + ', serve almeno 10', true); return draw(); }
  if (o.owner === S.user.uid) hooks.changeTok(o.id, { ds: { s: 3, f: num((o.ds || {}).f) } });
  else if (!(await alMaster(t, o, 'stab', 'Stabilizzare', nome))) return;
  if (hooks.chat) hooks.chat(nome + ' stabilizza ' + (o.name || '?') + ' (' + come + '): non tira più contro la morte');
  toast((o.name || '?') + ' è stabile'); draw();
}
// Ispirazione eroica (dal Master, kind «ie» in doni.js): dopo un tiro (prova, TS, attacco) si ritira il dado
hooks.mioAttaccoTirato = a => {
  const s = P.s, t = tok(); if (!s || !s.insp || !t || a.da !== t.id || !auto('proposte') || P.noUno) return;
  if (a.d20 === 1 && auto('halfling')) return;      // la carta del 1 naturale c'è già, con l'Ispirazione dentro
  P.prop = { momento: 'prova', key: turnoKey(), ts: Date.now(), r: { attacco: a.id, label: a.arma || 'Attacco', formula: '' }, lista: proposteExtra(t, 'prova'), ctx: { usati: new Set() } };
  drawProp();
};
function inizioMioTurno() {
  const s = P.s; if (!s) return;
  // Attacchi studiati: dura fino alla fine del tuo prossimo turno (scaduto se è di due round fa)
  const stu = s.attivi && s.attivi.studiati, rr = num(turnoKey().split('|')[0]);
  if (stu && typeof stu === 'object' && rr - num(stu.r) >= 2) { delete s.attivi.studiati; save({ attivi: s.attivi }); sincPedina(s); }
  const via = FINO_AL_TURNO.filter(k => R.attivo(s, k) && (k !== 'irruento' || auto('durate')));
  P.iraOk = false;
  if (!via.length) return;
  via.forEach(k => delete s.attivi[k]);
  save({ attivi: s.attivi }); sincPedina(s); draw();
  toast('Inizio del turno: finisce ' + via.map(k => ({ difendi: 'Difendi', disimpegno: 'Disimpegno', irruento: 'Attacco irruento', miraFerma: 'Mira ferma', preparato: 'l\'azione preparata' })[k]).join(', '));
}
function fineMioTurno() {
  const s = P.s; if (!s || !auto('durate') || !R.attivo(s, 'ira')) return;
  if (P.iraOk || P.iraNuova) { P.iraNuova = false; return; }
  delete s.attivi.ira; save({ attivi: s.attivi }); sincPedina(s); draw();
  toast('Ira finita: in questo turno non hai attaccato, non hai costretto un nemico a un tiro salvezza e non l\'hai prolungata', true);
  if (hooks.chat) hooks.chat((s.nome || 'Il personaggio') + ': l\'Ira finisce');
}
// attacchi di opportunità (opportunita.js): la portata della mia arma in Mischia; quando un nemico esce dalla
// portata compare per 15 secondi un'icona: clic = attacco in mischia con la Reazione
hooks.portataMischia = id => {
  const t = tok(), s = P.s; if (!t || t.id !== id || !s) return 1.5;
  const h = hud(), w = h.mel !== undefined && h.mel !== null ? s.atk[h.mel] : null;
  return w ? raggio(w, false).portata || 1.5 : 1.5;   // senz'armi: colpo senz'armi a 1,5 m
};
/* ---------- zona del combattimento: in basso a destra, tra la plancia e il pannello ----------
   In alto «Da decidere»: l'attacco di opportunità, il TS di concentrazione e il riquadro dei privilegi (propCarta).
   Le schede restano finché non decidi (o passa il turno). Se lo spazio a destra è troppo stretto, si mette sopra la plancia. */
const nomeDi = id => (S.tokens.find(x => x.id === id) || {}).name || 'una creatura';   // nomi nascosti dal Master: vuoti
const maiusc = t => t.charAt(0).toUpperCase() + t.slice(1);
function zona() {
  let z = $('combZona');
  if (!z) {
    z = document.createElement('div'); z.id = 'combZona'; z.hidden = true;
    z.innerHTML = '<div class="czT">Da decidere</div><div class="czCarte"></div><div class="czProp"></div>';
    document.body.appendChild(z); z.addEventListener('click', clicZona);
  }
  return z;
}
function posZona(z) {
  const hb = bar && !bar.hidden ? bar.getBoundingClientRect() : null, sd = $('side'), sr = sd && sd.offsetWidth ? sd.getBoundingClientRect() : null;
  const bordo = sr && sr.left > 0 ? sr.left : innerWidth;
  const sinistra = hb ? hb.right + 12 : 12, largo = bordo - 12 - sinistra;
  if (hb && largo >= 210) {
    Object.assign(z.style, { left: sinistra + 'px', right: 'auto', width: Math.min(300, largo) + 'px', bottom: Math.max(8, innerHeight - hb.bottom) + 'px', transform: '' });
    z.classList.remove('sopra');
  } else {      // niente spazio a destra: sopra la plancia, al centro
    Object.assign(z.style, { left: '50%', right: 'auto', width: 'min(420px, calc(100vw - 24px))', bottom: (hb ? innerHeight - hb.top + 8 : 128) + 'px', transform: 'translateX(-50%)' });
    z.classList.add('sopra');
  }
}
function drawZona() {
  const z = zona(), t = tok(), s = P.s;
  if (isGm() || !bar) { z.hidden = true; return; }
  // senza la plancia in basso (e sul telefono) le stesse carte stanno in cima al pannello di destra, sopra la plancia
  const pan = bar.hidden, dove = pan ? box.parentNode : document.body;
  if (pan && !t) { z.hidden = true; return; }
  if (z.parentNode !== dove || (pan && z.nextSibling !== box)) { if (pan) dove.insertBefore(z, box); else dove.appendChild(z); z.removeAttribute('style'); }
  z.classList.toggle('pan', pan);
  if (P.opp && Date.now() - P.opp.ts >= 15000) P.opp = null;
  const carte = [];
  if (P.opp && t) carte.push('<div class="czC urg"><b>' + esc(maiusc(nomeDi(P.opp.a))) + ' esce dalla tua portata</b><small>Attacco di opportunità · Reazione</small>' +
    '<span><button class="btn small pri" data-z="opp">Attacca</button><button class="btn small" data-z="oppno">No</button></span></div>');
  if (P.concTS && s && s.conc) carte.push('<div class="czC"><b>TS di concentrazione</b><small>Costituzione · CD ' + P.concTS.cd + ' · ' + esc(s.conc) + (s.concAdv ? ' · con vantaggio' : '') + '</small>' +
    '<span><button class="btn small pri" data-z="concts">Tira</button></span></div>');
  // il Master chiede un tiro salvezza a una mia pedina (incantesimo, lotta, Rovesciamento…): «Tira», poi lo segna lui
  ascoltaTs();
  (P.tsReq || []).forEach((q, i) => carte.push('<div class="czC"><b>' + esc(q.nome) + ': tiro salvezza</b><small>' + esc(q.abN) + ' · CD ' + q.cd + (q.chi ? ' · ' + esc(q.chi) : '') + '</small>' +
    '<span><button class="btn small pri" data-z="tsr:' + i + '">Tira</button></span></div>'));
  // TS ripetuti da tirare (effettiatempo.js): lo tira il giocatore, il conto con la CD lo fa l'app
  tsDaTirare().forEach(q => carte.push('<div class="czC"><b>' + esc(K.CONDS.find(c => c[0] === q.v.c) ? K.CONDS.find(c => c[0] === q.v.c)[1] : q.v.da || 'Effetto') + ': tiro salvezza</b><small>' +
    esc(R.ABIL_NAME[q.v.ts] || q.v.ts) + ' · CD ' + q.v.cd + ' per liberarti' + (S.tokens.filter(o => o.owner === S.user.uid).length > 1 ? ' · ' + esc((S.tokens.find(o => o.id === q.id) || {}).name || '') : '') + '</small>' +
    '<span><button class="btn small pri" data-z="rip:' + q.id + ':' + q.key + '">Tira</button></span></div>'));
  // Doppio fendente senza plancia: il secondo attacco dalla zona (con la plancia è un'icona nella barra)
  if (!barOn() && P.fendente && P.fendente.key === turnoKey() && P.s && P.s.atk[P.fendente.i]) carte.push('<div class="czC"><b>Doppio fendente</b><small>' + esc(P.s.atk[P.fendente.i].n || 'Arma') + ': un\'altra creatura entro 1,5 m · danni senza modificatore</small>' +
    '<span><button class="btn small pri" data-z="fendente">Attacca</button><button class="btn small" data-z="nofendente">No</button></span></div>');
  // a 0 PF nel mio turno, con la regola accesa: il tiro contro la morte (uno per turno; stabile o morto: niente)
  const mt = morteDaTirare(t);
  if (mt) carte.push('<div class="czC urg"><b>Sei a 0 PF: tiro contro la morte</b><small>d20 · 10 o più è un successo' + (dsCount(t) ? ' · ' + dsCount(t) : '') + '</small>' +
    '<span><button class="btn small pri" data-z="morte">Tira</button></span></div>');
  const prop = !!P.prop;
  z.querySelector('.czCarte').innerHTML = carte.join('');
  z.querySelector('.czT').hidden = !carte.length && !prop;
  z.hidden = !carte.length && !prop;
  if (!z.hidden && !pan) posZona(z);
  // nel pannello una carta nuova si fa notare (sul telefono il pannello può essere chiuso)
  const firma = carte.length + (prop ? 1 : 0) + (P.opp ? 'o' + P.opp.ts : '') + (P.concTS ? 'c' : '');
  if (pan && firma !== zonaFirma && P.opp && t) toast(maiusc(nomeDi(P.opp.a)) + ' esce dalla tua portata: attacco di opportunità nel pannello');
  zonaFirma = firma;
}
let zonaFirma = '';
function clicZona(e) {
  const b = e.target.closest('[data-z]'); if (!b) return;
  const k = b.dataset.z;
  if (k === 'opp') return opportunita();
  if (k === 'oppno') { P.opp = null; drawBar(); return; }
  if (k === 'concts') return tiraConc();
  if (k.startsWith('tsr:')) return tiraTsRichiesto(P.tsReq[Number(k.slice(4))]);
  if (k.startsWith('rip:')) { const [, id, key] = k.split(':'); return tiraRipetuto(id, key); }
  if (k === 'fendente') return doppioFendente();
  if (k === 'nofendente') { P.fendente = null; return drawBar(); }
  if (k === 'morte') { const t = tok(); if (!t || !hooks.tiroMorte) return; P.morteFatto = turnoKey(); drawBar(); return hooks.tiroMorte(t); }
}
// richieste di tiro salvezza (raccolta «aree» in attesa, scritte da chi lancia o dal Master): solo per le mie pedine
let tsSub = null;
const tsFatti = new Set();
function ascoltaTs() {
  if (tsSub || isGm() || !tid) return;
  tsSub = onSnapshot(query(collection(db, 'tables', tid, 'aree'), where('stato', '==', 'attesa')), sn => {
    const miei = new Set(S.tokens.filter(o => o.owner === S.user.uid).map(o => o.id)), out = [];
    sn.docs.forEach(d => {
      const g = d.data(); if (!g.ab || g.reaz || miei.has(g.da)) return;
      (g.bersagli || []).filter(id => miei.has(id)).forEach(id => {
        if (tsFatti.has(d.id + id)) return;
        out.push({ k: d.id + id, id, nome: g.nome || 'Tiro salvezza', ab: String(g.ab).split('|'), abN: g.abN || '', cd: g.cd, chi: (S.tokens.find(o => o.id === g.da) || {}).name || '' });
      });
    });
    P.tsReq = out; drawBar();
  }, () => {});
}
async function tiraTsRichiesto(q) {
  if (!q) return;
  tsFatti.add(q.k); P.tsReq = (P.tsReq || []).filter(x => x.k !== q.k); drawBar();
  const t = S.tokens.find(o => o.id === q.id), s = P.s && P.id === q.id ? P.s : null;
  // con la scheda: il bonus migliore tra le caratteristiche possibili (Forza o Destrezza per la lotta)
  const bon = s ? Math.max(...q.ab.map(a => R.saveBonus(s, a))) : 0;
  const r = await roll(s ? R.d20(bon, P.adv || 0, exh(t)) : '1d20', 'TS ' + q.abN + ' · ' + q.nome + ' (CD ' + q.cd + ')' + (t && t.name ? ' · ' + t.name : ''));
  if (r && typeof r.total === 'number') toast((r.total >= q.cd ? 'Superato' : 'Fallito') + ': ' + r.total + ' contro CD ' + q.cd + ' · lo segna il Master');
}
// TS ripetuto (effettiatempo.js): il d20 lo tira il giocatore, poi hooks.esitoRipetuto confronta con la CD
const ripInCorso = new Set();
async function tiraRipetuto(id, key) {
  const t = S.tokens.find(o => o.id === id), v = t && t.ef && t.ef.d && t.ef.d[key]; if (!v || ripInCorso.has(id + key)) return;
  ripInCorso.add(id + key);
  try {
    const s = P.s && P.id === id ? P.s : null, cs = K.condTs(t, v.ts), sa = s ? R.saveAdv(s, v.ts) : '', adv = P.adv || 0;
    const nc = (K.CONDS.find(c => c[0] === v.c) || [])[1] || v.da || 'effetto';
    const nota = notaTiro({ scelto: adv, pro: [sa || ''], contro: [cs.dis || ''], x: exh(t), altro: ['TS ripetuto contro ' + nc + ': CD ' + v.cd] });
    const r = await roll(s ? R.d20(R.saveBonus(s, v.ts), unisci(adv, sa ? 1 : 0, cs.dis ? -1 : 0), exh(t)) : '1d20', 'TS ' + R.ABIL_NAME[v.ts] + ' · ' + nc, { nota });
    if (r && typeof r.total === 'number' && hooks.esitoRipetuto) hooks.esitoRipetuto(id, key, r.total);
  } finally { ripInCorso.delete(id + key); }
}
function morteDaTirare(t) {
  if (!t || isGm() || !auto('morte') || !combatOn() || !mioTurno(t.id) || num(t.hp) > 0 || t.owner !== S.user.uid) return false;
  const st = dsState(t);
  return st !== 'dead' && st !== 'stable' && P.morteFatto !== turnoKey();
}
addEventListener('resize', () => { const z = $('combZona'); if (z && !z.hidden && !z.classList.contains('pan')) posZona(z); });

// prima di muovermi (pedine.js, moveTo): se esco dalla portata di uno o più nemici, il movimento si ferma e chiedo.
// Solo per la mia pedina, in combattimento e nel mio turno. «Usa Disimpegno» spende l'azione (o l'azione bonus con
// Azione scaltra) e poi muove; «Annulla» lascia la pedina dov'era senza spendere movimento.
hooks.primaDiMuovere = (t, a, via) => new Promise(res => {
  if (isGm() || !t || t.owner !== S.user.uid || !combatOn() || !mioTurno(t.id)) return res(true);
  const chi = provocherebbe(t, a, via);
  if (!chi.length) return res(true);
  const s = P.s, ek = s && R.ha(s, 'Azione scaltra') && eco().az ? 'bo' : 'az';
  const puoDis = !!s && t.id === P.id && !eco()[ek] && !K.incapacitato(t);
  let box = $('movAvviso');
  if (!box) { box = document.createElement('div'); box.id = 'movAvviso'; document.body.appendChild(box); }
  const nomi = chi.map(r => '<b>' + esc(r.name || 'una creatura') + '</b>');
  box.innerHTML = '<div class="mvaC" role="alertdialog" aria-labelledby="mvaT"><p id="mvaT" class="mvaT">' + ic('mischia') + ' Provochi ' + (chi.length > 1 ? chi.length + ' attacchi' : 'un attacco') + ' di opportunità</p>' +
    '<p class="mvaD">Uscendo dalla portata di ' + (nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0]) + (chi.length > 1 ? ', che possono' : ', che può') + ' usare la Reazione per attaccarti.</p>' +
    '<div class="mvaB"><button class="btn" data-mv="si">Muoviti comunque</button>' +
    (puoDis ? '<button class="btn" data-mv="dis">Usa Disimpegno e muoviti <small>(' + (ek === 'bo' ? 'azione bonus' : 'azione') + ')</small></button>' : '') +
    '<button class="btn pri" data-mv="no">Annulla</button></div></div>';
  box.hidden = false;
  const chiudi = v => { box.hidden = true; box.innerHTML = ''; document.removeEventListener('keydown', esc_); res(v); };
  const esc_ = e => { if (e.key === 'Escape') chiudi(false); };
  document.addEventListener('keydown', esc_);
  box.onclick = async e => {
    const b = e.target.closest('[data-mv]'); if (!b) { if (e.target === box) chiudi(false); return; }
    const k = b.dataset.mv;
    if (k === 'no') return chiudi(false);
    if (k === 'si') return chiudi(true);
    azioneStd('disimpegno');
    // aspetta che il Disimpegno sia salvato sulla pedina (chi guarda il percorso lo legge da lì), al massimo 4 secondi
    for (let i = 0; i < 40 && (!((tok() || {}).st || {}).disimpegno || daSalvare(t.id)); i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    chiudi(true);
  };
  const def = box.querySelector('[data-mv="no"]'); if (def) def.focus();
});
// fine del combattimento: via le carte da decidere (attacco di opportunità, reazioni, privilegi) e l'avviso di movimento
on('fineCombattimento', () => {
  P.opp = null; P.prop = null;
  const mv = $('movAvviso'); if (mv && !mv.hidden) { const b = mv.querySelector('[data-mv="no"]'); if (b) b.click(); }
  drawProp(); drawBar();
});
hooks.opportunita = (rid, bid) => {
  const t = tok(); if (!t || t.id !== rid || eco().re || K.incapacitato(t)) return;
  if (P.opp && P.opp.a === bid && Date.now() - P.opp.ts < 15000) return;     // già arrivato (dal mio schermo o dal Master)
  P.opp = { a: bid, ts: Date.now() }; drawBar();
  setTimeout(() => { if (P.opp && Date.now() - P.opp.ts >= 15000) { P.opp = null; drawBar(); } }, 15100);
};
function opportunita() {
  const s = P.s, t = tok(), o = P.opp; P.opp = null; drawBar();
  if (!s || !t || !o) return;
  const h = hud(), w = h.mel !== undefined && h.mel !== null && h.mel >= 0 && s.atk[h.mel] ? s.atk[h.mel] : { n: 'Colpo senz\'armi', dmg: '1', type: 'Contundenti', addMod: true, prof: true };
  if (R.manoOccupata(s, w)) return toast(dueManiMsg(s, w), true);
  if (!libera('re')) return;
  const info = Object.assign({ arma: String(w.n || 'Attacco').slice(0, 40), bon: R.atkBonus(s, w) - 2 * exh(t), adv: P.adv || 0, pp: { scelto: P.adv || 0, x: exh(t) }, dmg: R.dmgFormula(s, w), tipo: w.type || '', cr: R.critMin(s), reaz: true }, infoMast(s, w));
  if (hooks.attacca(t.id, info, true, () => usaEco('re')) && hooks.mira) hooks.mira(o.a);
}
// Doppio fendente: dopo un colpo, un secondo attacco con la stessa arma contro un'altra creatura vicina, senza
// modificatore ai danni (una volta per turno, non costa azioni)
hooks.fendente = a => {
  const s = P.s, t = tok(); if (!s || !t || a.da !== t.id) return;
  const i = s.atk.findIndex(w => String(w.n || '').slice(0, 40) === a.arma); if (i < 0) return;
  P.fendente = { i, key: turnoKey(), primo: a.a }; drawBar();
  toast('Doppio fendente: puoi attaccare un\'altra creatura entro 1,5 m da quella colpita (' + (barOn() ? 'icona nella barra' : 'nel pannello') + ')');
};
// mattoncini (mattoncini.js): dopo un mio colpo a segno, un riquadro con ciò che posso usare (punizioni, Colpo
// stordente, privilegi scritti a mano…). Non blocca niente: sparisce col turno o con ✕. Confermando, si spende il
// costo e al Master arriva la carta (raccolta «aree»): danni extra, TS e condizione li decide lui
const ecoLibera = k => { const t = tok(); if (K.incapacitato(t) && combatOn()) return false; return !combatOn() || !t || (k !== 're' && !mioTurno(t.id)) || !eco()[k] || !auto('economia') || !barOn(); };
function proponi(momento, extra) {
  const s = P.s, t = tok(); if (!s || !t || t.owner !== S.user.uid) return;
  if (!auto(momento === 'attaccato' || momento === 'ferito' ? 'reazioni' : 'proposte')) return;     // spente dal Master
  const k = turnoKey(); if (!P.usatiMt || P.usatiMt.key !== k) P.usatiMt = { key: k, set: new Set() };
  const ctx = Object.assign({ kind: '', cri: false, usati: P.usatiMt.set, opzSlot: castOpts, ecoLibera, usiSess: P.usiSess || (P.usiSess = {}) }, extra.ctx || {});
  const lista = MT.proposte(s, momento, ctx).concat(proposteExtra(t, momento));
  if (!lista.length) return;
  P.prop = Object.assign({}, extra, { momento, key: k, lista, ctx, ts: Date.now() }); drawProp();
}
hooks.colpoMio = a => {
  const t = tok(); if (!(t && a.da === t.id)) return;
  // Colpo astuto, Ritirata: dopo il colpo mezzo movimento senza attacchi di opportunità
  if (a.ca && /ritirata/.test(a.ca) && P.s && auto('ladro') && !K.fermo(t)) muoviSenzaOA(P.s, t, 'Ritirata');
  proponi('colpo', { a, ctx: { kind: a.kind || '', cri: !!a.cri } });
};
// Fortuna dell'halfling sui tiri per colpire (attacchi.js): 1 naturale nel mio attacco in attesa → si ritira
hooks.unoAttacco = a => { if (auto('halfling') && !P.noUno) proponi('uno', { r: { attacco: a.id, label: a.arma || 'Attacco', formula: '' } }); };
// attacchi contro di me (attacchi.js): prima dell'esito le reazioni difensive, dopo il colpo quelle verso chi mi ha colpito
// Attacchi studiati (guerriero 13): mancata una creatura, il prossimo attacco contro di lei ha vantaggio (fino alla fine
// del tuo prossimo turno); l'attacco dopo lo consuma, colpito o no
hooks.decisoMio = a => {
  const s = P.s, t = tok(); if (!s || !t || a.da !== t.id) return;
  if (P.raffica && P.raffica.n > 0 && /^Raffica /.test(a.arma || '')) setTimeout(colpoRaffica, 700);
  // Colpo di fortuna (ladro 20): l'attacco mancato può diventare un 20
  if (a.stato === 'mancato' && auto('ladro') && R.classLevel(s, 'Ladro') >= 20) proponi('prova', { r: { attacco: a.id, label: (a.arma || 'attacco') + ' (mancato)', total: a.tot, d20: a.d20 }, ctx: { attacco: true } });
  const st = s.attivi && s.attivi.studiati;
  let cambia = false;
  if (st && typeof st === 'object' && st.id === a.a && st.att !== a.id) { delete s.attivi.studiati; cambia = true; }
  if (a.stato === 'mancato' && auto('guerriero') && R.classLevel(s, 'Guerriero') >= 13 && R.ha(s, 'Attacchi studiati')) {
    s.attivi = Object.assign({}, s.attivi || {}, { studiati: { id: a.a, att: a.id, r: num((turnoKey().split('|')[0])) } }); cambia = true;
    toast('Attacchi studiati: il prossimo attacco contro ' + ((S.tokens.find(x => x.id === a.a) || {}).name || 'quella creatura') + ' ha vantaggio');
  }
  if (cambia) { save({ attivi: s.attivi }); sincPedina(s); draw(); }
};
hooks.attaccatoMio = a => { const t = tok(); if (t && a.a === t.id) proponi('attaccato', { a, ctx: { tipo: a.tipo || '' } }); };
hooks.feritoMio = a => { const t = tok(); if (t && a.a === t.id && a.danni > 0) proponi('ferito', { a }); };
hooks.attaccoChiuso = id => { if (P.prop && P.prop.momento === 'attaccato' && P.prop.a && P.prop.a.id === id) { P.prop = null; drawProp(); } };
// 1 naturale con un d20 tirato da me (dadi.js): Fortuna dell'halfling e simili
hooks.unoMio = r => { if (!P.noUno) proponi('uno', { r }); };
// 0 PF e inizio del mio turno: si guardano a ogni disegno della barra
// luce in mano: torcia, lanterna, candela o lampada nella casella «2ª mano» accendono la luce della pedina (e in 3D la
// creatura la impugna); tolte, la spengono. Solo quando la casella cambia, e senza toccare una luce diversa messa dal
// Master (un incantesimo, una luce a misura): quella resta sua. La lanterna schermabile ha il pulsante dello schermo
const LUCE_MANO = new Set(R.LUCE_OGG.map(x => x[1]));
const luceDaEq = s => R.luceDaNome((((s && s.hud) || {}).eq || {}).mano2);
function luceEquip(t) {
  const k = luceDaEq(P.s), chi = t.id + '|' + k;
  if (P.luceEq === undefined || P.luceEq.split('|')[0] !== t.id) { P.luceEq = chi; return; }   // appena aperta: com'è
  if (P.luceEq === chi) return;
  P.luceEq = chi;
  const cur = t.luce;
  if (cur && !(cur.k && LUCE_MANO.has(cur.k))) return;
  if (hooks.changeTok) hooks.changeTok(t.id, { luce: k ? { b: LUCI[k][1], d: LUCI[k][2], k } : null });
}
// Privo di sensi: lascia cadere ciò che tiene. La luce in mano si spegne; per le armi un avviso (restano nelle caselle,
// da riprendere quando si rialza: l'app non sa dove cadono)
function privoMani(t) {
  const pv = K.haCond(t, 'privo');
  if (!pv) { if (P.privoT === t.id) P.privoT = ''; return; }
  if (P.privoT === t.id) return;
  P.privoT = t.id;
  if (t.luce && t.luce.k && LUCE_MANO.has(t.luce.k) && hooks.changeTok) hooks.changeTok(t.id, { luce: null });
  toast((t.name || 'Il tuo personaggio') + ' è privo di sensi: lascia cadere ciò che tiene' + (t.luce && LUCE_MANO.has(t.luce.k) ? ' (la luce si spegne)' : ''), true);
}
// accendere e spegnere la luce che ha in mano (spenta resta in mano, senza fiamma)
function accendi() {
  const t = tok(), k = luceDaEq(P.s), l = t && t.luce; if (!t || !k || !hooks.changeTok) return;
  if (l && l.k === k) hooks.changeTok(t.id, { luce: null });
  else if (!l || LUCE_MANO.has(l.k)) hooks.changeTok(t.id, { luce: { b: LUCI[k][1], d: LUCI[k][2], k } });
  else toast('Il Master ti ha dato un\'altra luce: la può cambiare solo lui', true);
}
function schermo() {
  const t = tok(), l = t && t.luce; if (!l || l.k !== 'lanterna' || !hooks.changeTok) return;
  hooks.changeTok(t.id, { luce: l.sch ? { b: LUCI.lanterna[1], d: LUCI.lanterna[2], k: 'lanterna' } : { b: 0, d: 1.5, k: 'lanterna', sch: true } });
}
function momentiPedina() {
  const t = tok(); if (!t || !P.s) return;
  if (t.owner === S.user.uid) { luceEquip(t); privoMani(t); }
  // nascosto: se il Master toglie l'Invisibile, ti hanno trovato
  if (t.owner === S.user.uid && R.attivo(P.s, 'nascosto') && P.s.attivi.nasInv && !K.haCond(t, 'invisibile') && !daSalvare(t.id)) esciNascondiglio('trovato');
  // resistenze e stati sulla pedina: se un'altra scrittura li ha riportati indietro, si rimettono (solo se diversi)
  if (t.owner === S.user.uid && !P.sincT) { P.sincT = setTimeout(() => { P.sincT = 0; if (P.s) sincPedina(P.s); }, 1500); }
  const hp = num(t.hp);
  if (P.hpMt && P.hpMt.id === t.id && P.hpMt.hp > 0 && hp <= 0) proponi('zero', {});
  P.hpMt = { id: t.id, hp };
  // iniziativa tirata (o messa dal Master): i recuperi «quando tiri l'iniziativa»
  const ini = combatOn() && iniGiaTirata(t.id);
  if (ini && P.iniPrima === false) proponi('iniziativa', {});
  P.iniPrima = ini;
  const k = combatOn() && mioTurno(t.id) ? turnoKey() : '';
  if (k && P.turnoVisto !== undefined && P.turnoVisto !== k) proponi('turno', {});
  P.turnoVisto = k;
}
function drawProp() {
  let box = $('propCarta');
  const p = P.prop;
  if (p && (p.key !== turnoKey() || Date.now() - p.ts > 90000)) P.prop = null;
  if (!P.prop) { if (box) { box.hidden = true; box.innerHTML = ''; } drawZona(); return; }
  if (!box) { box = document.createElement('div'); box.id = 'propCarta'; zona().querySelector('.czProp').appendChild(box); box.addEventListener('click', clicProp); }
  const b = p.a ? S.tokens.find(x => x.id === (p.momento === 'colpo' ? p.a.a : p.a.da)) : null;
  box.hidden = false;
  const tit = esc(MT.TITOLO[p.momento]).replace('&lt;b&gt;&lt;/b&gt;', '<b></b>').replace('{c}', p.momento === 'attaccato' ? (p.a.tot !== undefined ? ' <em>· ' + esc(String(p.a.tot)) + ' al tiro</em>' : '') : p.a && p.a.cri ? ' <em>· critico</em>' : '').replace('{l}', esc(p.r ? p.r.label || p.r.formula || '' : ''));
  box.innerHTML = '<div class="propT">' + ic(p.momento === 'iniziativa' ? 'combattimento' : p.momento === 'colpo' || p.momento === 'ferito' ? 'armi' : p.momento === 'attaccato' ? 'scudo' : p.momento === 'zero' ? 'cura' : p.momento === 'uno' ? 'dadi' : 'clessidra') + ' <span>' + tit + '</span><button class="cbIcon" data-px title="Chiudi">✕</button></div>' +
    p.lista.map((x, i) => '<div class="propR"><div><b>' + esc(x.n) + '</b><small>' + esc(x.sotto) + '</small></div><span>' + x.opz.map(o => '<button class="btn small" data-pi="' + i + '" data-pk="' + esc(o.k) + '">' + esc(o.label) + '</button>').join('') + '</span></div>').join('');
  const nb = box.querySelector('.propT b'); if (nb) nb.textContent = b ? b.name || 'la creatura' : 'la creatura';
  drawZona();
}
async function clicProp(e) {
  const p = P.prop; if (!p) return;
  if (e.target.closest('[data-px]')) { P.prop = null; return drawProp(); }
  const bt = e.target.closest('[data-pi]'); if (!bt) return;
  const x = p.lista[Number(bt.dataset.pi)], k = bt.dataset.pk, s = P.s, t = tok(); if (!x || !s || !t) return;
  if (p.momento === 'attaccato') return reagisci(p, x, k);
  if (x.key && /^(mm:|sup:|isp$|ie$)/.test(x.key)) return clicSpeciale(p, x, k);
  if (x.key === 'mt2') { const rc = k === 'torna' && p.mt2 && MT.caricaDi(s, p.mt2); if (rc) { rc.u = Math.max(0, num(rc.u) - 1); save({ res: s.res }); toast('Mente tattica: l\'uso torna'); } P.prop = null; drawProp(); return draw(); }
  if (!MT.VERSO_ALTRI[p.momento]) return usaSuDiMe(p, x, k);
  const c = MT.costo(s, x, k);
  if (c.eco && !libera(c.eco)) return;
  if (c.carica && R.resLeft(s, c.carica) <= 0) return toast('Nessun utilizzo di «' + c.carica.n + '» rimasto', true);
  const ef = MT.effetto(s, x, k, p.ctx, (sp, lv) => spellFormula(sp, lv, false, s));
  try {
    const d = Object.assign({ by: S.user.uid, da: t.id, bersagli: [p.momento === 'ferito' ? p.a.da : p.a.a], stato: 'attesa', ts: Date.now() }, ef); if (!d.cond) delete d.cond;
    await setDoc(doc(collection(db, 'tables', tid, 'aree')), d);
  } catch (er) { return toast(errMsg(er), true); }
  // speso solo quando la proposta è partita
  if (c.carica) c.carica.u = num(c.carica.u) + 1;
  if (c.slot) { const sp = s.spell.list[x.sp], o = castOpts(sp).find(y => y.k === c.slot); if (c.slot === 'f') sp.fu = 1; else if (c.slot === 'p') s.spell.pact.u = num(s.spell.pact.u) + 1; else if (o) s.spell.slots[o.lv - 1].u = num(s.spell.slots[o.lv - 1].u) + 1; }
  save({ res: s.res, 'spell.list': s.spell.list, 'spell.slots': s.spell.slots, 'spell.pact': s.spell.pact });
  if (c.eco) usaEco(c.eco);
  p.ctx.usati.add(x.key);
  if (hooks.chat) hooks.chat((s.nome || t.name || 'Il personaggio') + ' usa ' + ef.nome);
  toast(ef.nome + ': al Master per i danni' + (ef.ab ? ' e il tiro salvezza' : ''));
  // la stessa proposta non si ripete: le altre restano (una punizione e Colpo stordente insieme si possono)
  p.lista = MT.proposte(s, p.momento, p.ctx).filter(y => y.key !== x.key && !(x.sp !== undefined && y.sp !== undefined));
  if (!p.lista.length) P.prop = null;
  drawProp(); draw();
}
// reazione a un attacco in attesa (Scudo, Schivata prodigiosa, Devia attacchi…): si spende la reazione (e lo slot o la
// carica) e sulla carta del Master compare la nota (raccolta «aree» con reaz = id dell'attacco): lui decide
async function reagisci(p, x, k) {
  const s = P.s, t = tok(), c = MT.costo(s, x, k), m = MT.mattProposta(s, x) || {};
  if (c.eco && !libera(c.eco)) return;
  if (c.carica && R.resLeft(s, c.carica) <= 0) return toast('Nessun utilizzo di «' + c.carica.n + '» rimasto', true);
  let rid = 0;
  if (m.rid) { const r = await roll(m.rid, x.n + ': danni in meno'); if (!r) return; rid = Math.max(0, Math.min(999, r.total)); }
  const caB = x.caB || num(m.caB), meta = !!m.meta;
  const nota = [caB ? '+' + caB + ' alla CA' : '', meta ? 'danni a metà se colpisce' : '', rid ? 'danni −' + rid + ' se colpisce' : '', m.ok || ''].filter(Boolean).join(' · ') || 'reazione';
  try {
    await setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome: String(x.n).slice(0, 60), ab: '', abN: '', cd: 0, dmg: '', tipo: '', meta, bersagli: [],
      stato: 'attesa', ts: Date.now(), effetto: nota.slice(0, 240), reaz: p.a.id, caB: Math.min(20, caB), rid });
  } catch (er) { return toast(errMsg(er), true); }
  if (caB > 0 && hooks.caATempo) hooks.caATempo(t, caB, x.n);     // Scudo: +CA fino all'inizio del mio prossimo turno (effettiatempo.js)
  if (c.carica) c.carica.u = num(c.carica.u) + 1;
  if (c.slot) { const sp = s.spell.list[x.sp], o = castOpts(sp).find(y => y.k === c.slot); if (c.slot === 'f') sp.fu = 1; else if (c.slot === 'p') s.spell.pact.u = num(s.spell.pact.u) + 1; else if (o) s.spell.slots[o.lv - 1].u = num(s.spell.slots[o.lv - 1].u) + 1; }
  save({ res: s.res, 'spell.list': s.spell.list, 'spell.slots': s.spell.slots, 'spell.pact': s.spell.pact });
  if (c.eco) usaEco(c.eco);
  if (hooks.chat) hooks.chat((s.nome || t.name || 'Il personaggio') + ' reagisce: ' + x.n + ' (' + nota + ')');
  toast(x.n + ': al Master');
  P.prop = null; drawProp(); draw();      // una sola reazione
}
// zero, uno, turno: agiscono sul mio personaggio (PF, ritiro del d20, cura, promemoria); al Master arriva la chat
async function usaSuDiMe(p, x, k) {
  const s = P.s, t = tok(), m = MT.mattProposta(s, x) || {}, c = MT.costo(s, x, k), nome = x.n;
  if (c.eco && !libera(c.eco)) return;
  if (c.carica && R.resLeft(s, c.carica) <= 0) return toast('Nessun utilizzo di «' + c.carica.n + '» rimasto', true);
  const chi = s.nome || t.name || 'Il personaggio';
  if (p.momento !== 'uno') p.ctx.usati.add(x.key);
  p.lista = p.lista.filter(y => y !== x); if (!p.lista.length) P.prop = null; drawProp();
  if (c.carica) { c.carica.u = num(c.carica.u) + 1; save({ res: s.res }); }
  if (c.eco) usaEco(c.eco);
  if (k === 'ritira' && p.r && p.r.attacco) { if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ' e ritira il d20 dell\'attacco'); return hooks.ritiraAttacco && hooks.ritiraAttacco(p.r.attacco); }
  if (k === 'ritira' && p.r) {    // il nuovo tiro va tenuto anche se è di nuovo 1: niente proposta per quello
    if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ' e ritira il d20');
    P.noUno = true; try { return await hooks.roll(p.r.formula, label((p.r.label || 'Tiro') + ' · ' + nome), p.r.secret); } finally { P.noUno = false; }
  }
  if (k === 'ts') {
    P.usiSess[x.key] = (P.usiSess[x.key] || 0) + 1;
    const r = await roll('1d20' + (R.saveBonus(s, m.tsMio) >= 0 ? '+' : '') + R.saveBonus(s, m.tsMio), 'TS ' + (R.ABIL_NAME[m.tsMio] || '') + ' · ' + nome);
    if (!r) return;
    if (r.total >= x.cdMio) { setHp(num(m.pf)); toast(nome + ': superato, resti a ' + num(m.pf) + ' PF'); if (hooks.chat) hooks.chat(chi + ' resiste con ' + nome + ' (' + num(m.pf) + ' PF)'); }
    else toast(nome + ': non superato (CD ' + x.cdMio + ')', true);
    return draw();
  }
  if (m.ricN) {
    const rc = MT.caricaDi(s, m.ricN);
    if (rc) { const mx = R.resMax(s, rc), fino = num(m.ricFino); rc.u = fino ? Math.min(num(rc.u), Math.max(0, mx - fino)) : 0; save({ res: s.res }); }
    if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ': recupera ' + m.ricN);
  }
  if (m.pf) { setHp(num(m.pf)); if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ': resta a ' + num(m.pf) + ' PF'); }
  // Colpo di fortuna (ladro 20): il d20 diventa 20; per un attacco mancato lo dice al Master (che applica i danni)
  if (m.venti && p.r) {
    if (p.r.attacco) { if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ': il d20 dell\'attacco ' + (p.r.label || '') + ' diventa 20 (totale ' + (num(p.r.total) - num(p.r.d20) + 20) + '): il Master applica il colpo'); toast(nome + ': detto al Master'); return draw(); }
    const d = num(((((p.r.parts || [])[0] || {}).dice || []).find(z => z.k) || {}).r), tot = d ? num(p.r.total) - d + 20 : 0;
    if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ': ' + (p.r.label || 'il tiro') + ', il d20 diventa 20' + (tot ? ' (totale ' + tot + ')' : ''));
    toast(nome + ': il d20 diventa 20' + (tot ? ' · totale ' + tot : '')); return draw();
  }
  // Mente tattica: il dado si aggiunge alla prova; se fallisce ancora l'uso torna (domanda subito dopo)
  if (m.agg && p.r) {
    const r = await roll(m.dadi, nome + ': +alla prova');
    if (!r) return;
    const tot = num(p.r.total) + r.total;
    if (hooks.chat) hooks.chat(chi + ' usa ' + nome + ': ' + p.r.total + ' + ' + r.total + ' = ' + tot);
    P.prop = { momento: 'prova', key: turnoKey(), ts: Date.now(), r: Object.assign({}, p.r, { label: (p.r.label || 'Prova') + ' · totale ' + tot }), ctx: p.ctx, mt2: c.carica ? c.carica.n : '',
      lista: [{ key: 'mt2', n: 'Con ' + tot + ' la prova riesce?', sotto: 'Se fallisce ancora, l\'uso di ' + (c.carica ? c.carica.n : 'Recuperare energie') + ' torna', opz: [{ k: 'riesce', label: 'Sì' }, { k: 'torna', label: 'No, ridammi l\'uso' }] }] };
    drawProp(); return draw();
  }
  if (m.dadi && p.momento !== 'colpo') { const r = await roll(m.dadi, nome + ': cura'); if (r) setHp(num(tok().hp) + Math.max(0, r.total)); }
  if (k === 'ok' || (!m.pf && !m.dadi && !m.ricN)) { if (hooks.chat) hooks.chat(chi + ': ' + nome + (m.ok ? ' — ' + m.ok : '')); }
  draw();
}
// un tiro dopo cui si propone qualcosa se è fallito (Ispirazione bardica ricevuta): TS
function rollPoi(tipo, f, l, opt) {
  return Promise.resolve(roll(f, l, opt)).then(r => { if (r && typeof r.total === 'number') proponi('prova', { r, ctx: { ts: tipo === 'ts' } }); return r; });
}
// proposte che non vengono dai privilegi: il dado d'Ispirazione bardica ricevuto da un bardo (sulla mia pedina)
function proposteExtra(t, momento) {
  const ip = t && t.ef && t.ef.isp, out = [];
  if (momento === 'prova' && ip && auto('bardo')) out.push({ key: 'isp', n: 'Ispirazione bardica (' + (ip.d || 'd6') + ')', sotto: 'da ' + (ip.da || 'un bardo') + ': se il tiro è fallito, aggiungi il dado', opz: [{ k: 'usa', label: '+' + (ip.d || 'd6') }] });
  // Ispirazione eroica: si ritira il dado e vale il nuovo risultato
  if ((momento === 'prova' || momento === 'uno') && P.s && P.s.insp) out.push({ key: 'ie', n: 'Ispirazione eroica ★', sotto: 'ritira il dado: vale il nuovo risultato', opz: [{ k: 'usa', label: 'Ritira' }] });
  return out;
}
// le voci della carta che non sono privilegi: Metamagia (mm:k), Suppliche (sup:i), Ispirazione bardica ricevuta (isp)
async function clicSpeciale(p, x, k) {
  const s = P.s, t = tok(); if (!s || !t) return;
  const chi = s.nome || t.name || 'Il personaggio';
  p.lista = p.lista.filter(y => y !== x); if (!p.lista.length) P.prop = null; drawProp();
  if (x.key === 'ie') {
    if (!s.insp) return;
    s.insp = false; save({ insp: false }); sincPedina(s); draw();
    if (hooks.chat) hooks.chat(chi + ' usa l\'Ispirazione eroica e ritira ' + ((p.r && p.r.label) || 'il tiro'));
    if (p.r && p.r.attacco) return hooks.ritiraAttacco && hooks.ritiraAttacco(p.r.attacco, 'Ispirazione eroica');
    if (p.r && p.r.formula) { P.noUno = true; try { await hooks.roll(p.r.formula, label((p.r.label || 'Tiro') + ' · Ispirazione eroica'), p.r.secret); } finally { P.noUno = false; } }
    return;
  }
  if (x.key === 'isp') {
    const ip = t.ef && t.ef.isp; if (!ip) return;
    const r = await roll('1' + (ip.d || 'd6'), 'Ispirazione bardica');
    const ef = Object.assign({}, t.ef); delete ef.isp; hooks.changeTok(t.id, { ef });
    if (r && hooks.chat) hooks.chat(chi + ' usa l\'Ispirazione bardica: +' + r.total + (p.r && typeof p.r.total === 'number' ? ' (totale ' + (num(p.r.total) + r.total) + ')' : ''));
    return draw();
  }
  if (x.key.startsWith('mm:') && k === 'usa') {
    const m = R.METAMAGIA.find(z => z[0] === x.key.slice(3)), rs = (s.res || []).find(r => /^punti stregoneria$/i.test(String(r.n || '')));
    if (!m) return;
    if (rs && R.resLeft(s, rs) < m[2]) return toast('Punti stregoneria insufficienti (servono ' + m[2] + ')', true);
    if (rs) { rs.u = num(rs.u) + m[2]; save({ res: s.res }); }
    // Incantesimo rapido: l'azione torna, si spende l'azione bonus
    if (m[0] === 'rapido' && combatOn()) { const e = eco(); if (e.az && libera('bo')) { e.az = false; usaEco('bo'); } }
    if (hooks.chat) hooks.chat(chi + ' usa ' + m[1] + ' (' + m[2] + ' punti stregoneria)' + (p.r ? ' su ' + p.r.label : '') + ': ' + m[4]);
    toast(m[1] + ': ' + m[4] + (rs ? ' · punti stregoneria ' + R.resLeft(s, rs) : ''));
    return draw();
  }
}
// dopo un lancio: le opzioni di Metamagia (stregone) e le Suppliche che riguardano l'incantesimo (warlock)
function dopoLancio(s, sp) {
  const lista = [];
  if (auto('stregone')) {
    const rs = (s.res || []).find(r => /^punti stregoneria$/i.test(String(r.n || ''))), left = rs ? R.resLeft(s, rs) : 0;
    R.metamagiaPer(s, sp).forEach(m => lista.push({ key: 'mm:' + m[0], n: m[1] + ' · ' + m[2] + ' punt' + (m[2] > 1 ? 'i' : 'o'), sotto: m[4] + (rs ? ' · ne hai ' + left : ''), opz: [{ k: 'usa', label: 'Usa' }] }));
  }
  if (auto('warlock')) R.supplichePer(s, sp).forEach((u, i) => lista.push({ key: 'sup:' + i, n: u[0], sotto: u[1], opz: [{ k: 'ok', label: 'Ok' }] }));
  if (!lista.length || !auto('proposte')) return;
  P.prop = { momento: 'lancio', key: turnoKey(), ts: Date.now(), r: { label: sp.n || 'l\'incantesimo' }, lista, ctx: { usati: new Set() } };
  drawProp();
}
// Ispirazione bardica (bardo): azione bonus, una creatura entro 18 m (non te) riceve il dado; lo vede sulla sua pedina e
// lo usa dopo un tiro fallito (proposteExtra). Le pedine degli altri le segna il Master (aree, tipo «isp»)
async function ispirazione(s, f0) {
  const t = tok(); if (!t) return;
  const rs = R.costoPriv(s, f0);
  if (rs && R.resMax(s, rs) && !R.resLeft(s, rs)) return toast('Nessun utilizzo di Ispirazione bardica rimasto', true);
  const d = R.dadoIspirazione(s), vicini = S.tokens.filter(o => !o.hidden && o.id !== t.id && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) * 1.5 <= 18);
  if (!vicini.length) return toast('Ispirazione bardica: nessuna creatura entro 18 m', true);
  const k = await scegli('Ispirazione bardica (' + d + ') · a chi?', vicini.map(o => [o.id, o.name || '?', o.ef && o.ef.isp ? 'ha già un dado' : '']));
  if (!k) return;
  if (!libera('bo')) return;
  usaEco('bo'); if (rs) { rs.u = num(rs.u) + 1; save({ res: s.res }); }
  const o = S.tokens.find(x => x.id === k), chi = s.nome || t.name || 'Il bardo';
  if (o && o.owner === S.user.uid) hooks.changeTok(o.id, { ef: Object.assign({}, o.ef, { isp: { d, da: chi } }) });
  else setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome: 'Ispirazione bardica', ab: '', abN: '', cd: 0, dmg: d, tipo: 'isp', meta: false, bersagli: [k], stato: 'attesa', ts: Date.now(), effetto: chi }).catch(er => toast(errMsg(er), true));
  if (hooks.chat) hooks.chat(chi + ' dà un dado d\'Ispirazione bardica (' + d + ') a ' + ((o && o.name) || '?'));
  toast('Ispirazione bardica a ' + ((o && o.name) || '?') + ' (' + d + ')'); draw();
}
// Incanalare divinità del chierico: Scacciare non morti (chi è entro 9 m va alla carta del TS del Master, che toglie chi
// non è un non morto) oppure un altro uso, come prima
async function scacciare(s, i) {
  const t = tok(); if (!t) return;
  const c = await scegli('Incanalare divinità', [['scaccia', 'Scacciare non morti', 'azione: i non morti entro 9 m fanno un TS di Saggezza (CD ' + R.spellDC(s) + ') o sono spaventati e incapacitati per 1 minuto' + (R.dadiBruciare(s) ? '; Bruciare i non morti: ' + R.dadiBruciare(s) + ' radiosi a chi fallisce' : '')], ['altro', 'Un altro uso', 'come Scintilla divina o un uso della sottoclasse']]);
  if (!c) return;
  if (c === 'altro') { P.scacciaFatto = true; try { usaPriv(i); } finally { P.scacciaFatto = false; } return; }
  const vicini = S.tokens.filter(o => !o.hidden && o.id !== t.id && o.owner !== S.user.uid && !isDown(o) && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) * 1.5 <= 9);
  P.scacciaFatto = true; try { usaPriv(i); } finally { P.scacciaFatto = false; }      // spende l'uso e l'azione
  if (!vicini.length) return toast('Scacciare non morti: nessuna creatura entro 9 m');
  setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome: 'Scacciare non morti', ab: 'sag', abN: 'Saggezza', cd: R.spellDC(s), dmg: R.dadiBruciare(s), tipo: R.dadiBruciare(s) ? 'radiosi' : '', meta: false,
    bersagli: vicini.map(o => o.id).slice(0, 40), stato: 'attesa', ts: Date.now(), cond: 'spaventato', fine: 'm1', effetto: 'Se fallisce: spaventato e incapacitato per 1 minuto (finisce se subisce danni)' }).catch(er => toast(errMsg(er), true));
  toast('Scacciare non morti: alla carta del Master (TS di Saggezza CD ' + R.spellDC(s) + ')');
}
// Scaltrezza magica (warlock 2): un rito di 1 minuto, tornano fino a metà degli slot del patto; una volta per riposo lungo
function scaltrezza(s) {
  const pm = R.pactMax(s), rs = (s.res || []).find(r => /^(astuzia|scaltrezza) magica$/i.test(String(r.n || '')));
  if (!pm.n) return toast('Nessuno slot del patto', true);
  if (rs && R.resMax(s, rs) && !R.resLeft(s, rs)) return toast('Scaltrezza magica: già usata (torna col riposo lungo)', true);
  const usati = num(s.spell.pact.u), torna = Math.min(usati, Math.ceil(pm.n / 2));
  if (!torna) return toast('Scaltrezza magica: gli slot del patto sono già tutti liberi');
  s.spell.pact.u = usati - torna; if (rs) rs.u = num(rs.u) + 1;
  save({ 'spell.pact': s.spell.pact, res: s.res });
  if (hooks.chat) hooks.chat((s.nome || 'Il warlock') + ' usa Scaltrezza magica: tornano ' + torna + ' slot del patto');
  toast('Scaltrezza magica: +' + torna + ' slot del patto (un rito di 1 minuto)'); draw();
}
// Marchio del cacciatore (ranger, promemoria): nel tiro i danni in più e il vantaggio dal 17°
const marchioNota = s => { const m = auto('ranger') && !s.marchio && R.marchioCacciatore(s); return m ? 'Marchio del cacciatore: se è il bersaglio marchiato +' + m.d + ' danni da forza' + (m.adv ? ' e vantaggio' : '') : ''; };
// il bersaglio del Marchio del cacciatore: una creatura che vedi entro 27 m. Si segna nella scheda (marchio) e sulla
// pedina del ranger (st.mk): sulla creatura compare il segno, e attaccandola i danni in più entrano da soli (attacchi.js)
async function scegliMarchio(s, sposta) {
  const t = tok(); if (!t || !P.s) return;
  const vicini = S.tokens.filter(o => !o.hidden && o.id !== t.id && !isDown(o) && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) * 1.5 <= 27);
  if (!vicini.length) return toast('Marchio del cacciatore: nessuna creatura entro 27 m', true);
  const k = await scegli('Marchio del cacciatore · chi marchi?', vicini.map(o => [o.id, o.name || '?', Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) * 1.5 + ' m']));
  if (!k) return toast('Marchio del cacciatore: nessun bersaglio segnato (puoi sceglierlo dalla barra)');
  if (sposta) { if (!libera('bo')) return; usaEco('bo'); }
  P.s.marchio = k; save({ marchio: k }); sincPedina(P.s); draw();
  const o = S.tokens.find(x => x.id === k);
  if (hooks.chat) hooks.chat((P.s.nome || t.name || 'Il ranger') + (sposta ? ' sposta' : ' mette') + ' il Marchio del cacciatore su ' + ((o && o.name) || '?'));
  toast('Marchio del cacciatore su ' + ((o && o.name) || '?') + ': attaccandolo +' + (R.marchioCacciatore(P.s) || { d: '1d6' }).d + ' danni');
}
// Mira ferma (ladro 3)
function miraFerma() {
  const s = P.s, t = tok(); if (!s || !t) return;
  if (R.attivo(s, 'miraFerma')) return toast('Mira ferma: già attiva (vantaggio al prossimo attacco)');
  if (combatOn() && eco().mv > 0) return toast('Mira ferma: solo se non ti sei mosso in questo turno', true);
  if (!libera('bo')) return;
  usaEco('bo');
  s.attivi = Object.assign({}, s.attivi || {}, { miraFerma: true }); save({ attivi: s.attivi }); sincPedina(s);
  if (MV.on) fineMuovi();
  if (hooks.chat) hooks.chat((s.nome || t.name || 'Il personaggio') + ' usa Mira ferma');
  toast('Mira ferma: vantaggio al prossimo attacco · velocità 0 fino alla fine del turno'); draw();
}
// Imposizione delle mani (paladino): azione bonus, tocchi una creatura (te o una entro 1,5 m) e le dai PF dalla riserva,
// oppure spendi 5 punti per togliere Avvelenato. Le tue pedine le cura la plancia; le altre il Master (aree, tipo «cura»)
async function imposizione(s) {
  const t = tok(); if (!t) return;
  const rs = (s.res || []).find(r => /^imposizione delle mani/i.test(String(r.n || ''))), left = rs ? R.resLeft(s, rs) : 0;
  if (!rs || left <= 0) return toast('Imposizione delle mani: riserva vuota (torna col riposo lungo)', true);
  // entro 1,5 m: tra i bordi delle pedine nessuna casella libera
  const sz = o => o.size || 1, gap = (a, b) => Math.max(0, b.x - (a.x + sz(a)), a.x - (b.x + sz(b)), b.y - (a.y + sz(a)), a.y - (b.y + sz(b)));
  const vicini = S.tokens.filter(o => !o.hidden && (o.id === t.id || gap(t, o) < 1));
  const m = $('modal'), body = $('modalBody');
  body.innerHTML = '<h3 style="margin-top:0">Imposizione delle mani · riserva ' + left + ' PF</h3>' +
    '<label class="small">Chi tocchi</label><select id="impChi" class="inp">' + vicini.map(o => '<option value="' + esc(o.id) + '">' + esc(o.id === t.id ? (o.name || 'Tu') + ' (tu)' : o.name || '?') + (typeof o.hp === 'number' && o.maxHp ? ' · ' + o.hp + '/' + o.maxHp + ' PF' : '') + (o.conds && o.conds.avvelenato ? ' · avvelenato' : '') + '</option>').join('') + '</select>' +
    '<label class="small" style="display:block;margin-top:8px">PF da dare</label><input id="impPf" class="inp" type="number" min="1" max="' + left + '" value="' + Math.min(left, 5) + '">' +
    '<div class="row" style="justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn" data-k="">Annulla</button>' + (left >= 5 ? '<button class="btn" data-k="veleno" title="Spende 5 punti">Togli Avvelenato (5)</button>' : '') + '<button class="btn pri" data-k="cura">Cura</button></div>';
  const chi = $('impChi'), pf = $('impPf');
  const proponiPf = () => { const o = S.tokens.find(x => x.id === chi.value); if (o && typeof o.hp === 'number' && o.maxHp) pf.value = Math.max(1, Math.min(left, o.maxHp - o.hp || 1)); };
  chi.onchange = proponiPf; proponiPf();
  m.hidden = false;
  const k = await new Promise(res => { body.onclick = e => { const b = e.target.closest('[data-k]'); if (b) res(b.dataset.k); }; const iv = setInterval(() => { if (m.hidden) { clearInterval(iv); res(''); } }, 300); });
  const id = chi.value, n = k === 'veleno' ? 5 : Math.max(1, Math.min(left, Math.floor(num(pf.value))));
  m.hidden = true; body.onclick = null;
  if (!k) return;
  const o = S.tokens.find(x => x.id === id); if (!o) return;
  if (k === 'veleno' && !(o.conds && o.conds.avvelenato)) return toast((o.name || 'La creatura') + ' non è avvelenata');
  if (!libera('bo')) return;
  usaEco('bo'); rs.u = num(rs.u) + n; save({ res: s.res });
  const nome = s.nome || t.name || 'Il paladino', dove = o.id === t.id ? 'su di sé' : 'su ' + (o.name || '?');
  if (o.id === t.id) {
    if (k === 'cura') setHp(Math.min(num(tok().maxHp) || 9999, num(tok().hp) + n));
    else { const c = Object.assign({}, t.conds); delete c.avvelenato; hooks.changeTok(t.id, { conds: c }); }
  } else {
    // un'altra creatura: lo applica il Master (barramaster.js)
    setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome: 'Imposizione delle mani', ab: '', abN: '', cd: 0, dmg: k === 'cura' ? String(n) : '0', tipo: 'cura', meta: false,
      bersagli: [o.id], stato: 'attesa', ts: Date.now(), effetto: k === 'veleno' ? 'togli avvelenato' : '+' + n + ' PF' }).catch(er => toast(errMsg(er), true));
  }
  if (hooks.chat) hooks.chat(nome + ' usa Imposizione delle mani ' + dove + ': ' + (k === 'cura' ? '+' + n + ' PF' : 'non è più avvelenato') + ' (riserva ' + R.resLeft(s, rs) + ')');
  toast('Imposizione delle mani ' + dove + ': ' + (k === 'cura' ? '+' + n + ' PF' : 'via Avvelenato') + ' · riserva ' + R.resLeft(s, rs));
  draw();
}
// le azioni bonus del monaco: costano l'azione bonus (e 1 punto focus dove serve)
const focusRes = s => (s.res || []).find(r => /^punti (focus|concentrazione)$/i.test(String(r.n || '').trim())) || null;
async function azioneMonaco(k) {
  const s = P.s, t = tok(); if (!s || !t) return;
  const fc = focusRes(s), punti = fc ? R.resLeft(s, fc) : 0;
  let conFocus = k === 'raffica';
  if (k !== 'raffica') {
    const opz = k === 'paziente' ? [['g', 'Disimpegno', 'gratis'], ['f', 'Disimpegno e Difendi', '1 punto focus' + (fc ? ' (ne hai ' + punti + ')' : '')]]
      : [['g', 'Scatto', 'gratis'], ['f', 'Disimpegno e Scatto', '1 punto focus' + (fc ? ' (ne hai ' + punti + ')' : '')]];
    const c = await scegli(k === 'paziente' ? 'Difesa paziente' : 'Passo del vento', opz); if (!c) return;
    conFocus = c === 'f';
  }
  if (conFocus && fc && punti <= 0) return toast('Nessun punto focus rimasto (tornano col riposo breve)', true);
  if (!libera('bo')) return;
  usaEco('bo');
  if (conFocus && fc) { fc.u = num(fc.u) + 1; save({ res: s.res }); }
  const nome = s.nome || t.name || 'Il personaggio', ff = conFocus ? ' (1 punto focus)' : '';
  if (k === 'raffica') {
    P.raffica = { n: R.colpiRaffica(s), key: turnoKey() };
    if (hooks.chat) hooks.chat(nome + ' usa Raffica di colpi' + ff);
    return colpoRaffica();
  }
  const metti = []; if (k === 'paziente') metti.push('disimpegno'); if (k === 'paziente' && conFocus) metti.push('difendi'); if (k === 'vento' && conFocus) metti.push('disimpegno');
  if (metti.length) { s.attivi = Object.assign({}, s.attivi || {}, Object.fromEntries(metti.map(x => [x, true]))); save({ attivi: s.attivi }); sincPedina(s); }
  if (k === 'vento' && combatOn()) { eco().mv -= velocita(s, t); if (MV.on) { fineMuovi(); muovi(s, t); } }
  if (hooks.chat) hooks.chat(nome + ' usa ' + (k === 'paziente' ? 'Difesa paziente' : 'Passo del vento') + ff);
  toast((k === 'paziente' ? 'Difesa paziente: ' + (conFocus ? 'Disimpegno e Difendi' : 'Disimpegno') : 'Passo del vento: Scatto' + (conFocus ? ' e Disimpegno' : '') + ' (+' + velocita(s, t).toLocaleString('it-IT') + ' m)'));
  draw();
}
// Raffica di colpi: i colpi senz'armi uno dopo l'altro (deciso uno dal Master, parte la mira del successivo)
function colpoRaffica() {
  const s = P.s, t = tok(), f = P.raffica; if (!s || !t || !f || f.key !== turnoKey() || f.n <= 0) { P.raffica = null; return drawBar(); }
  const w = R.colpoSenzArmi(s), tot = R.colpiRaffica(s), i = tot - f.n + 1;
  f.n--;
  toast('Raffica di colpi: colpo ' + i + ' di ' + tot + ' · scegli il bersaglio');
  hooks.attacca(t.id, Object.assign({ arma: ('Raffica ' + i + '/' + tot).slice(0, 40), bon: R.atkBonus(s, w) - 2 * exh(t), adv: P.adv || 0, pp: { scelto: P.adv || 0, x: exh(t) }, dmg: R.dmgFormula(s, w), tipo: w.type || 'contundenti', cr: R.critMin(s) }, raggio(w, false)), false, () => { if (P.raffica && P.raffica.n <= 0) P.raffica = null; });   // il colpo dopo parte quando il Master ha deciso (decisoMio)
}
function doppioFendente() {
  const s = P.s, t = tok(), f = P.fendente; if (!s || !t || !f || f.key !== turnoKey()) { P.fendente = null; return drawBar(); }
  const w = Object.assign({}, s.atk[f.i], { addMod: false }); P.fendente = null; drawBar();
  hooks.attacca(t.id, Object.assign({ arma: String(w.n || 'Attacco').slice(0, 40), bon: R.atkBonus(s, w) - 2 * exh(t), adv: P.adv || 0, pp: { scelto: P.adv || 0, x: exh(t) }, dmg: R.dmgFormula(s, w), tipo: w.type || '', cr: R.critMin(s), vicinoA: f.primo }, raggio(w, false)), false, () => {});
}
// Afferrare e Spingere (colpo senz'armi, regole 2024): una parte dell'azione Attacco; il bersaglio (non più di una
// taglia più grande, a portata) fa un TS di Forza o Destrezza (sceglie lui il migliore) contro 8 + For + competenza.
// Va al Master come le aree (barramaster.js): per chi fallisce lotta.js mette Afferrato, Prono o lo spinge via
function lotta(cond) {
  const s = P.s, t = tok(); if (!s || !t) return;
  if (!libera('az')) return;
  const cd = 8 + R.mod(s, 'for') + R.prof(s), nomi = { afferrato: 'Afferrare', prono: 'Spingere a terra', spinto: 'Spingere via' };
  const ok = scegliBersaglio(t.id, { arma: nomi[cond], mischia: true, portata: 1.5 }, id => {
    const b = S.tokens.find(x => x.id === id); if (!b) return;
    if ((b.size || 1) > (t.size || 1) * 2) return toast(nomi[cond] + ': ' + (b.name || 'il bersaglio') + ' è troppo grande (più di una taglia sopra la tua)', true);
    usaAttacco(s);
    setDoc(doc(collection(db, 'tables', tid, 'aree')), { by: S.user.uid, da: t.id, nome: nomi[cond], ab: 'for|des', abN: 'Forza o Destrezza', cd, dmg: '', tipo: '', meta: false,
      bersagli: [id], stato: 'attesa', ts: Date.now(), effetto: cond === 'afferrato' ? 'Afferrato (velocità 0) da ' + (s.nome || t.name) : cond === 'prono' ? 'Cade prono' : 'Spinto via di 1,5 m', cond })
      .then(() => toast(nomi[cond] + ': ' + (b.name || 'il bersaglio') + ' fa un TS di Forza o Destrezza CD ' + cd + ' · decide il Master'))
      .catch(er => toast(errMsg(er), true));
  });
  if (!ok) toast('Afferrare e Spingere: in combattimento, nel tuo turno', true);
}
// afferrato: Azione per liberarsi, prova di Atletica o Acrobazia (la migliore) contro la CD di chi ti tiene
function liberati() {
  const s = P.s, t = tok(); if (!s || !t || !libera('az')) return;
  usaEco('az');
  const sk = R.skillBonus(s, 'atletica') >= R.skillBonus(s, 'acrobazia') ? 'atletica' : 'acrobazia', cd = t.ef && t.ef.afc;
  Promise.resolve(roll(R.d20(R.skillBonus(s, sk), P.adv || 0, exh(t)), 'Liberarsi (' + (sk === 'atletica' ? 'Atletica' : 'Acrobazia') + (cd ? ', CD ' + cd : '') + ')')).then(r => {
    if (!r || typeof r.total !== 'number' || !cd) return;
    if (r.total >= cd) { const conds = Object.assign({}, t.conds || {}); delete conds.afferrato; hooks.changeTok(t.id, { conds, af: '' }); toast('Ti sei liberato (' + r.total + ' contro CD ' + cd + ')'); }
    else toast('Non ti liberi (' + r.total + ' contro CD ' + cd + ')', true);
  });
}
function usaAttacco(s) {
  P.iraOk = true;                                    // attaccare tiene viva l'Ira
  const t = tok(); if (!combatOn() || !t || !mioTurno(t.id)) return;
  const e = eco(), n = R.numAttacchi(s);
  e.att = (e.att || 0) + 1;
  if (e.att >= n) e.az = true; else toast('Attacco ' + e.att + ' di ' + n + ': puoi attaccare ancora con la stessa Azione');
  drawBar();
}
// economia delle azioni rispettata in automatico (in combattimento, nel proprio turno): con l'Azione o il Bonus già
// spesi non si fa ciò che li richiede. Una regola che ne dà un'altra (Azione impetuosa, Velocità) o il Master: clic sulla spia
const ECO_N = { az: 'l\'Azione', bo: 'l\'azione bonus', re: 'la Reazione' };
function libera(k) {
  const t = tok(), inc = K.incapacitato(t);
  if (inc && combatOn()) { toast(inc + ': non puoi fare azioni, azioni bonus né reazioni', true); return false; }
  // spento dal Master, o senza plancia (le spie non si vedono, non si possono ridare): si conta, non si blocca
  if (!combatOn() || !t || (k !== 're' && !mioTurno(t.id)) || !eco()[k] || !auto('economia') || !barOn()) return true;
  toast('Hai già usato ' + ECO_N[k] + (k === 're' ? ' in questo round (torna all\'inizio del tuo turno)' : ' in questo turno') + (k === 'az' && R.numAttacchi(P.s) > 1 ? ' (' + R.numAttacchi(P.s) + ' attacchi su ' + R.numAttacchi(P.s) + ')' : '') + '. Se una regola te ne dà un\'altra, clicca sulla spia per riprenderla (in chat lo vedono tutti)', true);
  return false;
}
function usaEco(k) { const t = tok(); if (!combatOn() || !t || (k !== 're' && !mioTurno(t.id))) return; eco()[k] = true; drawBar(); }
// velocità della scheda, meno l'Indebolimento e −3 m con un'armatura pesante senza la Forza richiesta
const velocita = (s, t) => { const v = velocitaBase(s, t), c = R.velocitaCarico(s); return c ? Math.min(v, c.max) : v; };   // carico (blocco 5)
const velocitaBase = (s, t) => K.fermo(t) ? 0 : Math.max(0, (parseFloat(String(s.speed || '9').replace(',', '.')) || 9) + R.velExtra(s) - exh(t) * R.EXH_SPEED - (strengthShort(s) ? 3 : 0) - (t && t.ef && t.ef.lento ? 3 : 0) - (t && t.ef && t.ef.tendini ? 4.5 : 0)) * (R.attivo(s, 'miraFerma') ? 0 : 1);   // Lentezza: −3 m (lotta.js)   // + Movimento veloce, Girovago, Movimento senza armatura
// le icone della barra: { ic, col, n (nome), sub, act, alt (tasto destro), eco ('az'|'bo'|'re'), q (numero), tip }
// area leggermente oscurata (luce fioca): promemoria sulla Percezione con la vista (regola «Aree oscurate»)
const oscuroPerc = (a, t) => a === 'percezione' && auto('oscurita') && t && luceSu(t) < 1 ? 'luce fioca o area leggermente oscurata: svantaggio se ti serve la vista' : '';
// avvisi dell'equipaggiamento sull'arma (blocco 5): senza competenza, svantaggi automatici, Ricarica
const avvisiArma = (s, w, dist) => [R.competenzaArma(s, w) === false ? ['Competenza', 'no: non aggiunge il bonus di competenza'] : null,
  R.atkDisAuto(s, w, dist).length ? ['Svantaggio', R.atkDisAuto(s, w, dist).join(', ')] : null,
  R.ricarica(s, w) ? ['Ricarica', 'un solo colpo per azione'] : null].filter(Boolean);
function icone(s, t, tab) {
  const out = [], h = hud();
  // un'arma da lancio (tridente, giavellotto, ascia, pugnale) in Mischia è da mischia; a distanza solo nella casella
  // Distanza. La stessa arma in tutte e due (due tridenti): due icone, una per la mischia e una per il lancio
  const slot = [];
  s.atk.forEach((w, i) => {
    if (eArma(w) && i !== h.mel && i !== h.rng) return;            // nello zaino: prima si equipaggia
    if (!eArma(w)) return slot.push([w, i, RANGED(w)]);
    if (i === h.mel) slot.push([w, i, false]);
    if (i === h.rng) slot.push([w, i, true]);
  });
  if (tab === 'tutto' || tab === 'armi') slot.forEach(([w, i, dist]) => {
    const f = R.dmgFormula(s, w), mano = eArma(w) && (manoAttiva(h) === 'rng') === dist;
    const due = h.mel === h.rng && eArma(w), occ = R.manoOccupata(s, w);
    const presa = R.dueMani(w) ? [['Impugnatura', 'a due mani']] : w.dmg2 ? [['Impugnatura', R.twoHanded(s, w) ? 'a due mani (versatile)' : 'a una mano (2ª mano occupata)']] : [];
    // icona uguale per tutti: spada per la mischia, arco per la distanza (il nome dell'arma è nel dettaglio)
    out.push({ ic: dist ? 'distanza' : 'mischia', col: dist ? COL_D : COL_M, rc: dist ? ' atkD' : ' atkM', n: (w.n || 'Attacco') + (due ? (dist ? ' (lancio)' : ' (mischia)') : ''), act: 'roll:atk:' + i + (eArma(w) ? (dist ? ':r' : ':m') : ''), alt: 'roll:dmg:' + i, eco: 'az', mano,
      spent: !!occ, no: occ ? dueManiMsg(s, w) : '',
      tip: [['Colpire', R.fmt(R.atkBonus(s, w))], ['Danni', f + (w.type ? ' ' + String(w.type).toLowerCase() : '')]].concat(presa, munTip(s, w, h), avvisiArma(s, w, dist)), g: (dist ? 'Attacco a distanza' : 'Attacco in mischia') + (mano ? ' · in mano' : eArma(w) ? ' · la impugna (gratis)' : '') + ' · clic destro: solo danni' });
  });
  // l'arma nella seconda mano: un attacco con l'azione bonus (senza il modificatore ai danni, regole 2024)
  const off = armaSeconda(s, h);
  if (off && (tab === 'tutto' || tab === 'armi')) {
    const mano = manoAttiva(h) === 'mel';
    out.push({ ic: 'mischia', col: COL_M, rc: ' atkM', n: off.n + ' (2ª mano)', act: 'roll:off', alt: 'roll:offd', eco: 'bo', mano,
      tip: [['Colpire', R.fmt(R.atkBonus(s, off))], ['Danni', R.dmgFormula(s, off) + (off.type ? ' ' + String(off.type).toLowerCase() : '')]],
      g: 'Seconda mano · azione bonus' + (/leggera/i.test(off.note || '') ? '' : ' (le regole la vogliono «Leggera»)') + ' · clic destro: solo danni' });
  }
  if (tab === 'tutto' || tab === 'magie') s.spell.list.forEach((sp, i) => {
    if (num(sp.lv) && !sp.prep) return;
    out.push({ ic: 'magia', col: '#9fc6ff', n: sp.n || 'Incantesimo', act: 'bspell:' + i, eco: /bonus/i.test(sp.t || '') ? 'bo' : /reazione/i.test(sp.t || '') ? 're' : 'az',
      q: num(sp.lv) ? num(sp.lv) + '°' : '', tip: [['Livello', num(sp.lv) ? num(sp.lv) + '°' : 'trucchetto']].concat(sp.kind === 'atk' ? [['Tiro per colpire', R.fmt(R.spellAtk(s))]] : sp.kind === 'save' ? [['Tiro salvezza', (R.ABIL_NAME[sp.sab] || '?') + ', CD ' + R.spellDC(s)]] : []),
      g: 'Incantesimo · clic: scegli lo slot' });
  });
  // uno stato che usa una carica (Ira, Stregoneria innata) prende il posto della carica: un'icona sola, col numero rimasto
  const carica = st => st.res ? s.res.find(r => st.res.test(String(r.n || ''))) : null;
  if (tab === 'tutto') R.statiDisponibili(s).forEach(st => out.push({ q: carica(st) && R.resMax(s, carica(st)) ? R.resLeft(s, carica(st)) + '/' + R.resMax(s, carica(st)) : '', ic: st.k === 'ira' ? 'fuoco' : st.k === 'stregInn' ? 'magia' : st.k === 'furtivo' ? 'nascosto' : 'esplosione', col: R.attivo(s, st.k) ? '#ff5a3a' : '#c9bca6',
    n: st.n + (R.attivo(s, st.k) ? ' (attiva)' : ''), act: 'stato:' + st.k, eco: R.attivo(s, st.k) ? '' : st.eco, mano: R.attivo(s, st.k), tip: [['Stato', R.attivo(s, st.k) ? 'attivo: clic per finirlo' : 'spento: clic per attivarlo']].concat(carica(st) && R.resMax(s, carica(st)) ? [['Utilizzi', R.resLeft(s, carica(st)) + ' su ' + R.resMax(s, carica(st))]] : []), g: st.g }));
  const giaStato = r => R.statiDisponibili(s).some(st => st.res && st.res.test(String(r.n || '')));
  if (tab === 'tutto') s.res.forEach((r, i) => !giaStato(r) && out.push({ ic: 'fuoco', col: '#ff9a4a', n: r.n || 'Carica', act: 'res:' + i, eco: 'bo', q: R.resLeft(s, r) + '/' + R.resMax(s, r), spent: !R.resLeft(s, r), tip: [['Cariche', R.resLeft(s, r) + ' su ' + R.resMax(s, r)]], g: 'Capacità · clic: usa una carica' }));
  // privilegi e talenti messi nella barra dalla scheda (anche quelli scritti a mano): spendono la loro azione e il costo
  if (tab === 'tutto') s.featList.forEach((f0, i) => {
    const f = R.usoDi(f0); f.n = f0.n; f.d = f0.d;
    if (!f.bar || !f.uso) return;
    const r = R.costoPriv(s, f), q = r && R.resMax(s, r) ? R.resLeft(s, r) + '/' + R.resMax(s, r) : '';
    out.push({ ic: 'diario', col: { az: '#f0c060', bo: '#ff9a4a', re: '#7ab8ff', gr: '#c9bca6' }[f.uso], n: f.n || 'Privilegio', act: 'priv:' + i, eco: f.uso === 'gr' ? '' : f.uso, q,
      spent: !!(r && R.resMax(s, r) && !R.resLeft(s, r)), no: r && R.resMax(s, r) && !R.resLeft(s, r) ? 'Nessun utilizzo di «' + r.n + '» rimasto' : '',
      tip: [['Uso', { az: 'Azione', bo: 'Azione bonus', re: 'Reazione', gr: 'Gratuito' }[f.uso]]].concat(r ? [['Costo', '1 di «' + r.n + '»' + (q ? ' (' + q + ')' : '')]] : []), g: f.d || '' });
  });
  if (tab === 'tutto' || tab === 'oggetti') s.inv.items.forEach((it, i) => {
    if (num(it.q) <= 0 || !(tab === 'oggetti' || CONSUMA.test(it.n) || h.fav.includes('item:' + i))) return;
    const [ic, col] = itemIcon(it.n);
    out.push({ ic, col, pic: itemPic(it, 30), rc: rarCls(it), n: it.n, act: 'use:' + i, eco: /pozione/i.test(it.n) ? 'bo' : 'az', q: num(it.q) > 1 ? num(it.q) : '', tip: [['Quantità', num(it.q)]].concat(it.g ? [['Note', it.g]] : []), g: 'Oggetto · clic: usa' });
  });
  // azioni di tutti (regole 2024): Scatto, Disimpegno, Aiuto (Azione; Scatto e Disimpegno anche bonus con Azione scaltra)
  if ((tab === 'azioni' || tab === 'tutto') && combatOn()) {
    const az = tab === 'azioni', scaltra = R.ha(s, 'Azione scaltra') && eco().az ? 'bo' : 'az';
    if (az && auto('azioni')) out.push({ ic: 'passi', col: '#8fd88a', n: 'Scatto', act: 'std:scatto', eco: scaltra, tip: [['Effetto', '+' + velocita(s, t).toLocaleString('it-IT') + ' m di movimento in questo turno']], g: 'Azione' + (scaltra === 'bo' ? ' bonus (Azione scaltra)' : '') + ': raddoppi il movimento del turno' });
    if (az && auto('azioni')) out.push({ ic: 'annulla', col: '#8fd88a', n: 'Disimpegno', act: 'std:disimpegno', eco: scaltra, tip: [['Effetto', 'niente attacchi di opportunità fino alla fine del turno']], g: 'Azione' + (scaltra === 'bo' ? ' bonus (Azione scaltra)' : '') + ': ti allontani senza attacchi di opportunità' });
    // monaco (Concentrazione da monaco, 2): Raffica di colpi, Difesa paziente, Passo del vento (azioni bonus)
    // ranger: il Marchio del cacciatore senza bersaglio, o col bersaglio a 0 PF, si (s)posta dalla barra
    const mc = auto('ranger') && R.marchioCacciatore(s), mt = mc && s.marchio && S.tokens.find(o => o.id === s.marchio);
    if (mc && (!s.marchio || !mt || isDown(mt))) out.push({ ic: 'distanza', col: '#f0c060', n: s.marchio ? 'Sposta il marchio' : 'Scegli il marchio', act: 'ranger:' + (s.marchio ? 'sposta' : 'scegli'), eco: s.marchio ? 'bo' : '', tip: [['Marchio del cacciatore', s.marchio ? 'il bersaglio è a 0 PF: azione bonus per spostarlo' : 'scegli la creatura marchiata']], g: s.marchio ? 'Azione bonus: sposta il Marchio su un\'altra creatura' : 'Scegli la creatura marchiata' });
    // ladro 3: Mira ferma (azione bonus, solo se non ti sei mosso: vantaggio al prossimo attacco, velocità 0)
    if (auto('ladro') && R.classLevel(s, 'Ladro') >= 3 && R.ha(s, 'Mira ferma')) out.push({ ic: 'distanza', col: R.attivo(s, 'miraFerma') ? '#f0c060' : '#8fd88a', rc: R.attivo(s, 'miraFerma') ? ' on' : '', n: 'Mira ferma', act: 'ladro:mira', eco: 'bo', tip: [['Solo se', 'non ti sei mosso in questo turno'], ['Effetto', 'vantaggio al prossimo attacco, velocità 0']], g: 'Azione bonus: vantaggio al prossimo attacco di questo turno; la velocità va a 0' });
    if (auto('monaco') && R.classLevel(s, 'Monaco') >= 2 && R.ha(s, 'Concentrazione da monaco')) {      // anche in «Tutto»: le Azioni di tutti possono essere spente
      const fc = focusRes(s), q = fc ? R.resLeft(s, fc) + '/' + R.resMax(s, fc) : '';
      out.push({ ic: 'mischia', col: '#8fd0ff', rc: ' atkM', n: 'Raffica di colpi', act: 'monaco:raffica', eco: 'bo', q, tip: [['Costa', '1 punto focus'], ['Colpi', R.colpiRaffica(s) + ' senz\'armi']], g: 'Azione bonus: ' + R.colpiRaffica(s) + ' colpi senz\'armi uno dopo l\'altro' });
      out.push({ ic: 'scudo', col: '#8fd0ff', n: 'Difesa paziente', act: 'monaco:paziente', eco: 'bo', q, tip: [['Gratis', 'Disimpegno'], ['1 punto focus', 'Disimpegno e Difendi']], g: 'Azione bonus: Disimpegno; con 1 punto focus anche Difendi' });
      out.push({ ic: 'passi', col: '#8fd0ff', n: 'Passo del vento', act: 'monaco:vento', eco: 'bo', q, tip: [['Gratis', 'Scatto'], ['1 punto focus', 'Disimpegno e Scatto']], g: 'Azione bonus: Scatto; con 1 punto focus anche Disimpegno' });
    }
    if (az && auto('lotta')) out.push({ ic: 'afferrato', col: '#ff8f70', n: 'Afferrare', act: 'lotta:afferrato', eco: 'az', rc: ' atkM', tip: [['TS', 'Forza o Destrezza, CD ' + (8 + R.mod(s, 'for') + R.prof(s))]], g: 'Parte dell\'azione Attacco: il bersaglio a portata (non più di una taglia sopra la tua) fa un TS o è afferrato (velocità 0)' });
    if (az && auto('lotta')) out.push({ ic: 'prono', col: '#ff8f70', n: 'Spingere a terra', act: 'lotta:prono', eco: 'az', rc: ' atkM', tip: [['TS', 'Forza o Destrezza, CD ' + (8 + R.mod(s, 'for') + R.prof(s))]], g: 'Parte dell\'azione Attacco: il bersaglio a portata fa un TS o cade prono' });
    if (az && auto('lotta')) out.push({ ic: 'sposta', col: '#ff8f70', n: 'Spingere via', act: 'lotta:spinto', eco: 'az', rc: ' atkM', tip: [['TS', 'Forza o Destrezza, CD ' + (8 + R.mod(s, 'for') + R.prof(s))]], g: 'Parte dell\'azione Attacco: il bersaglio a portata fa un TS o viene spinto via di 1,5 m' });
    if (auto('lotta') && K.haCond(t, 'afferrato')) out.push({ ic: 'catene', col: '#ffcf5a', n: 'Liberati', act: 'liberati', eco: 'az', g: 'Azione: prova di Atletica o Acrobazia contro la CD di chi ti tiene' + (t.ef && t.ef.afc ? ' (' + t.ef.afc + ')' : '') });
    if (!az && P.fendente && P.fendente.key === turnoKey()) out.push({ ic: 'mischia', col: COL_M, rc: ' atkM', n: 'Doppio fendente', act: 'fendente', g: 'Secondo attacco contro un\'altra creatura entro 1,5 m dalla prima, senza modificatore ai danni. Non costa azioni' });
    if (az && auto('azioni')) out.push({ ic: 'gruppo', col: '#8fd88a', n: 'Aiuto', act: 'std:aiuto', eco: 'az', g: 'Azione: scegli un alleato; il suo prossimo tiro per colpire o la sua prossima prova ha vantaggio' });
    // blocco 9: Nascondersi e Preparare; nascosto o preparato, l'icona accesa si vede anche in «Tutto» (per uscire, o al segnale)
    const nas = R.attivo(s, 'nascosto'), prep = R.attivo(s, 'preparato') && s.attivi.preparato;
    if (auto('azioni') && (az || nas)) out.push({ ic: 'nascosto', col: nas ? '#b9a7ff' : '#8fd88a', rc: nas ? ' on' : '', n: nas ? 'Esci dal nascondiglio' : 'Nascondersi', act: 'std9:nasc', eco: nas ? '' : scaltra,
      tip: nas ? [['Per trovarti', 'Percezione CD ' + num(s.attivi.nascosto)]] : [['Prova', 'Furtività CD 15']], g: nas ? 'Sei nascosto (Invisibile): attaccando o lanciando un incantesimo esci da solo' : 'Azione: prova di Furtività CD 15; riuscita, sei Invisibile finché non attacchi, lanci un incantesimo o ti trovano' });
    if (auto('azioni') && (az || prep)) out.push({ ic: 'clessidra', col: prep ? '#f0c060' : '#8fd88a', rc: prep ? ' on' : '', n: prep ? 'Il segnale è arrivato' : 'Preparare', act: 'std9:prep', eco: prep ? 're' : 'az',
      tip: prep ? [['Preparato', prep.k === 'attacco' && s.atk[prep.i] ? 'attacco con ' + (s.atk[prep.i].n || 'l\'arma') : PREP_N[prep.k] || PREP_N.altro]] : [], g: prep ? 'Reazione: fai l\'azione preparata. Finisce all\'inizio del tuo prossimo turno' : 'Azione: scegli cosa farai quando arriva un segnale; al segnale la fai con la reazione' });
  }
  // Stabilizzare un compagno a 0 PF entro 1,5 m (anche fuori dal combattimento)
  if ((tab === 'azioni' || tab === 'tutto') && auto('azioni')) daStabilizzare(t).forEach(o => out.push({ ic: 'cura', col: '#8fd88a', n: 'Stabilizza ' + (o.name || '?'), act: 'std9:stab:' + o.id, eco: combatOn() ? 'az' : '',
    tip: [['Prova', 'Medicina CD 10 (o kit da guaritore)']], g: 'Azione: riuscita, non tira più contro la morte' }));
  if (tab === 'tutto') {
    out.push({ ic: 'combattimento', col: '#f0c060', n: 'Iniziativa', act: 'roll:ini', tip: [['Bonus', R.fmt(R.initBonus(s))]], g: 'Prova · tira l\'iniziativa' });
    out.push({ ic: 'dadi', col: '#f0c060', n: 'Prove e tiri salvezza', act: 'tab:prove', g: 'Apre la linguetta Prove' });
    out.push({ ic: 'clessidra', col: '#c9bca6', n: 'Riposo breve', act: 'rest:0', g: 'Recupera cariche e slot del patto' });
    out.push({ ic: 'scuro', col: '#c9bca6', n: 'Riposo lungo', act: 'rest:1', g: 'Recupera PF, cariche e slot' });
  }
  if (tab === 'prove') {
    out.push({ ic: 'combattimento', col: '#f0c060', n: 'Iniziativa', act: 'roll:ini', tip: [['Bonus', R.fmt(R.initBonus(s))]], g: 'Prova' });
    R.ABIL.forEach(a => out.push({ ic: 'scudo', col: '#f0c060', n: 'TS ' + a[2], act: 'roll:sv:' + a[0], tip: [['Bonus', R.fmt(R.saveBonus(s, a[0]))]], g: 'Tiro salvezza' }));
    R.SKILLS.forEach(k => out.push({ ic: 'dadi', col: '#e9dcc0', n: k[1], act: 'roll:sk:' + k[0], tip: [['Bonus', R.fmt(R.skillBonus(s, k[0]))]], g: 'Prova di abilità' }));
  }
  return out;
}
// ciò che ora non si può usare diventa grigio, e il dettaglio dice perché (resta cliccabile: il clic spiega con un avviso)
function grigie(s, lista, cb, mio, e) {
  lista.forEach(o => {
    let no = '';
    if (/^rest:/.test(o.act) && cb) no = 'Non durante il combattimento';
    else if (/^stato:/.test(o.act) && !R.attivo(s, o.act.slice(6)) && /^0\//.test(String(o.q || ''))) no = 'Nessun utilizzo rimasto: si recupera col riposo';
    else if (/^bspell:/.test(o.act)) { const sp = s.spell.list[Number(o.act.slice(7))]; if (sp && !castOpts(sp).some(x => x.left > 0)) no = 'Nessuno slot rimasto per questo incantesimo'; }
    if (!no && cb && o.eco && K.incapacitato(tok())) no = K.incapacitato(tok()) + ': niente azioni, azioni bonus né reazioni';
    if (!no && cb && o.eco && !(/^stato:/.test(o.act) && R.attivo(s, o.act.slice(6)))) {
      if (!mio && o.eco !== 're') no = 'Non è il tuo turno';
      else if ((mio || o.eco === 're') && e[o.eco]) no = 'Hai già usato ' + ECO_N[o.eco] + ' (clic sulla spia per liberarla)';
    }
    if (no) { o.spent = true; o.no = no; }
  });
  return lista;
}
/* ---------- barra personalizzabile (linguetta Tutto) ----------
   ✎ sulla barra: si trascinano le icone per riordinarle, ⊘ le nasconde (restano nella loro linguetta, 👁 le riporta),
   📌 «Aggiungi da…» fissa in Tutto qualcosa di un'altra linguetta. Salvato nella scheda: s.barra = { ord, nasc, fissi }
   (chiavi «tipo|nome», stabili anche se armi e oggetti cambiano posto). ↺ Ripristina torna alla barra di partenza. */
const chiave = o => String(o.act).split(':')[0] + '|' + o.n;
const ALTRE = ['armi', 'magie', 'oggetti', 'azioni', 'prove'];
function personalizza(s, t, base) {
  const c = s.barra || {}, nasc = new Set(c.nasc || []), fissi = c.fissi || [];
  const qui = new Set(base.map(chiave)), extra = [];
  if (fissi.length) ALTRE.forEach(tb => icone(s, t, tb).forEach(o => { const k = chiave(o); if (fissi.includes(k) && !qui.has(k)) { qui.add(k); extra.push(Object.assign(o, { pin: true })); } }));
  let l = base.concat(extra);
  l.forEach(o => { if (nasc.has(chiave(o))) o.hid = true; });
  if (!P.edit) l = l.filter(o => !o.hid);
  const ord = c.ord || [], pos = k => { const i = ord.indexOf(k); return i < 0 ? 1e6 : i; };
  return l.map((o, i) => [o, i]).sort((a, b) => (pos(chiave(a[0])) - pos(chiave(b[0]))) || a[1] - b[1]).map(x => x[0]);
}
function salvaBarra(c) { const s = P.s; s.barra = c; save({ barra: c }); drawBar(); }
function modificaBarra(e) {
  const ed = e.target.closest('[data-ed]'); if (!ed) return false;
  const s = P.s, c = Object.assign({ ord: [], nasc: [], fissi: [] }, s.barra || {}), k = ed.dataset.k, cosa = ed.dataset.ed;
  e.stopPropagation();
  if (cosa === 'on') { P.edit = true; P.tab = 'tutto'; P.aggiungi = false; return drawBar() || true; }
  if (cosa === 'fatto') { P.edit = false; P.aggiungi = false; drawBar(); return true; }
  if (cosa === 'reset') { P.aggiungi = false; salvaBarra({}); toast('Barra come all\'inizio'); return true; }
  if (cosa === 'add') { P.aggiungi = !P.aggiungi; drawBar(); return true; }
  if (cosa === 'nascondi') { c.nasc = c.nasc.includes(k) ? c.nasc.filter(x => x !== k) : c.nasc.concat([k]); salvaBarra(c); return true; }
  if (cosa === 'stacca') { c.fissi = c.fissi.filter(x => x !== k); salvaBarra(c); return true; }
  if (cosa === 'fissa') { if (!c.fissi.includes(k)) c.fissi = c.fissi.concat([k]); c.nasc = c.nasc.filter(x => x !== k); salvaBarra(c); return true; }
  return true;
}
// trascinare un'icona su un'altra casella (mouse e dita): pointerdown → pointerup sulla casella d'arrivo
function trascinaGiu(e) {
  if (!P.edit || e.target.closest('[data-ed]')) return;
  const b = e.target.closest('.hbS[data-i]'); if (!b) return;
  P.trasc = Number(b.dataset.i); b.classList.add('presa'); e.preventDefault();
}
function trascinaSu(e) {
  if (P.trasc === undefined || P.trasc === null) return;
  const da = P.trasc; P.trasc = null;
  const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest && el.closest('#hudBar .hbS[data-i], #hudBar .hbS.vuota');
  const chiavi = (P.barList || []).map(chiave);                     // in modifica non ci sono le icone del momento
  const a = b ? (b.dataset.i !== undefined ? Number(b.dataset.i) : chiavi.length - 1) : -1, d = da;
  if (a < 0 || d < 0 || a === d || d >= chiavi.length) return drawBar();
  const [k] = chiavi.splice(d, 1); chiavi.splice(Math.min(a, chiavi.length), 0, k);
  salvaBarra(Object.assign({}, P.s.barra || {}, { ord: chiavi }));
}
document.addEventListener('pointerup', trascinaSu);
function drawBar() {
  if (!bar) { bar = document.createElement('div'); bar.id = 'hudBar'; document.body.appendChild(bar); bar.addEventListener('click', onAct); bar.addEventListener('pointerdown', trascinaGiu); bar.addEventListener('contextmenu', onAlt); bar.addEventListener('mouseover', tipOn); bar.addEventListener('mouseout', tipOff); }
  const on_ = barOn(); bar.hidden = !on_;
  // senza plancia il pannello mostra spie, movimento e Muovi: si ridisegna quando cambiano (non a ogni drawBar)
  if (!on_ && !inDraw && P.s && combatOn()) {
    const t0 = tok(), e0 = eco(), firma = [e0.az, e0.bo, e0.re, e0.att, e0.mv, MV.on, t0 && mioTurno(t0.id)].join();
    if (firma !== panFirma) { panFirma = firma; queueMicrotask(draw); }
  }
  momentiPedina();
  if (P.prop) drawProp();
  if (document.body.classList.contains('hudOn') !== on_) { document.body.classList.toggle('hudOn', on_); emit('hudCambiata'); }   // combattimento.js: fila o finestra
  drawZona();
  if (!on_) { bar.innerHTML = ''; return; }
  if (!tabVisibile(P.tab)) P.tab = 'tutto';
  const s = P.s, t = tok(), cb = combatOn(), mio = cb && mioTurno(t.id), e = eco(), vel = velocita(s, t), resta = Math.max(0, vel - e.mv);
  const cur = num(t.hp), mx = num(t.maxHp) || R.hpMax(s) || 1, tmp = num(t.thp), img = s.m3img || s.img || t.img || '';
  const ritratto = '<button class="hbPort" data-act="sheet" title="Scheda completa">' + (img ? '<img alt="" src="' + esc(img) + '">' : '<span>' + esc(((s.nome || t.name || '?').match(/\b\w/g) || ['?']).slice(0, 2).join('').toUpperCase()) + '</span>') + '</button>' +
    '<span class="hbCa' + (K.caEffetti(t) ? ' piu' : '') + '" title="' + esc('Classe armatura' + (K.caEffetti(t) ? ': ' + R.acValue(s) + ' + ' + Object.values((t.ef || {}).d || {}).filter(v => v.ca).map(v => (v.da || 'effetto') + ' ' + v.ca).join(', ') + ' (fino al tuo prossimo turno)' : '')) + '">' + (R.acValue(s) + K.caEffetti(t)) + '</span>' +
    '<div class="hbHp" title="Punti ferita"><b style="width:' + Math.max(0, Math.min(100, cur / mx * 100)) + '%"></b><span>' + cur + ' / ' + mx + (tmp ? ' +' + tmp : '') + '</span></div>';
  const pip = (k, cls, lab) => '<button class="hbE' + (e[k] ? ' used' : '') + '" data-act="eco:' + k + '" title="' + lab + (e[k] ? ' (usata: clic per ridarla)' : '') + '"><i class="' + cls + '"></i>' + lab + '</button>';
  const risorse = cb ? '<div class="hbRes">' + pip('az', 'az', 'Azione' + (R.numAttacchi(s) > 1 && e.att && !e.az ? ' ' + e.att + '/' + R.numAttacchi(s) : '')) + pip('bo', 'bo', 'Bonus') + pip('re', 're', 'Reazione') +
    '<span class="hbMv' + (R.velocitaCarico(s) ? ' carico' : '') + '" title="' + esc('Movimento rimasto in questo turno' + (R.velocitaCarico(s) ? ': al massimo ' + String(R.velocitaCarico(s).max).replace('.', ',') + ' m, ' + R.velocitaCarico(s).perche : '')) + '">' + svg('passi', 15) + '<u><b style="width:' + (vel ? Math.min(100, resta / vel * 100) : 0) + '%"></b></u>' + resta.toLocaleString('it-IT') + ' m</span></div>' : '';
  const opp = [];     // l'attacco di opportunità sta nella zona del combattimento (drawZona)
  const lt = tok() && tok().luce, lk = luceDaEq(s), accesa = !!(lt && lt.k === lk);
  if (lk) { const nome = (s.hud.eq.mano2 || '').toLowerCase(); opp.push({ ic: 'luce', col: accesa ? '#ffcf5a' : '#8a7a5a', n: (accesa ? 'Spegni ' : 'Accendi ') + nome, act: 'accendi', q: '', tip: [[s.hud.eq.mano2, accesa ? 'accesa: ' + LUCI[lk][1] + ' m di luce intensa e ' + LUCI[lk][2] + ' di fioca' : 'spenta (resta in mano)']] }); }
  if (lt && lt.k === 'lanterna' && lk === 'lanterna') opp.push({ ic: 'luce', col: lt.sch ? '#8a7a5a' : '#ffcf5a', n: lt.sch ? 'Alza lo schermo' : 'Abbassa lo schermo', act: 'schermo', q: '', tip: [['Lanterna schermabile', lt.sch ? 'schermata: 1,5 m di luce fioca' : '9 m di luce intensa e 9 di fioca']] });
  let lista = opp.concat(P.concTS && s.conc ? [{ ic: 'concentrazione', col: '#ffcf5a', rc: ' concTs', n: 'TS concentrazione', act: 'concts', q: 'CD ' + P.concTS.cd, tip: [['Concentrazione', s.conc], ['Tiro', 'Costituzione, CD ' + P.concTS.cd + (s.concAdv ? ', con vantaggio' : '')]], g: 'Hai subito danni: clic per tirare. Se fallisci la concentrazione finisce da sola' }] : []).concat(grigie(s, P.tab === 'tutto' ? personalizza(s, t, icone(s, t, 'tutto')) : icone(s, t, P.tab), cb, mio, e)).filter(o => !P.edit || (o.act !== 'opp' && o.act !== 'concts')), n = Math.max(24, Math.ceil(lista.length / 12) * 12);
  const ed = P.edit && P.tab === 'tutto';
  const badge = o => !ed ? '' : '<span class="hbEd' + (o.hid ? ' vedi' : '') + '" data-ed="' + (o.pin ? 'stacca' : 'nascondi') + '" data-k="' + esc(chiave(o)) + '" title="' + (o.pin ? 'Togli da Tutto' : o.hid ? 'Mostra di nuovo' : 'Nascondi (in modifica lo ritrovi grigio, 👁 lo riporta)') + '">' + (o.pin ? '📌' : o.hid ? '👁' : '⊘') + '</span>';
  const cella = (o, i) => o ? '<button class="hbS' + (o.spent ? ' spent' : '') + (o.mano ? ' inMano' : '') + (ed ? ' ed' : '') + (o.hid ? ' hid' : '') + (o.rc || '') + '" data-act="' + o.act + '"' + (o.alt ? ' data-alt="' + o.alt + '"' : '') + ' data-i="' + i + '" aria-label="' + esc(o.n) + '">' +
    (o.eco ? '<i class="ec ' + o.eco + '"></i>' : '') + (o.pic || svg(o.ic, 28, o.col)) + (o.q !== '' && o.q !== undefined ? '<span class="q">' + esc(o.q) + '</span>' : '') + badge(o) + '</button>' : '<span class="hbS vuota"></span>';
  P.barList = lista;
  const strumenti = P.tab !== 'tutto' ? '' : P.edit
    ? '<span class="hbTools"><button data-ed="add" class="' + (P.aggiungi ? 'on' : '') + '" title="Fissa in Tutto qualcosa di un\'altra linguetta">📌 Aggiungi</button><button data-ed="reset" title="Ripristina la barra di partenza">↺</button><button data-ed="fatto" class="ok">✓ Fatto</button></span>'
    : '<span class="hbTools"><button data-ed="on" title="Personalizza la barra: riordina, nascondi, aggiungi">✎</button></span>';
  let agg = '';
  if (ed && P.aggiungi) {
    const qui = new Set(lista.map(chiave)), nomiT = { armi: 'Armi', magie: 'Magie', oggetti: 'Oggetti', azioni: 'Azioni', prove: 'Prove' };
    agg = '<div class="hbMenu hbAgg"><b>Fissa in «Tutto»</b>' + ALTRE.map(tb => { const v = icone(s, t, tb).filter(o => !qui.has(chiave(o)) && !/^tab:/.test(o.act)); return v.length ? '<div class="hbAggT">' + nomiT[tb] + '</div><div class="hbAggL">' + v.map(o => '<button data-ed="fissa" data-k="' + esc(chiave(o)) + '">' + svg(o.ic, 16, o.col) + esc(o.n) + '</button>').join('') + '</div>' : ''; }).join('') + '</div>';
  }
  const tabs = '<div class="hbTabs">' + TABS.filter(([k]) => tabVisibile(k)).map(([k, l, ic]) => '<button class="' + (P.tab === k ? 'on' : '') + '" data-act="tab:' + k + '" title="' + l + '">' + svg(ic, 14) + l + '</button>').join('') + strumenti + '</div>';
  const griglia = '<div class="hbGrid">' + Array.from({ length: n }, (_, i) => cella(lista[i], i)).join('') + '</div>';
  const adv = '<div class="hbAdv">' + [[1, 'V', 'Vantaggio'], [0, 'N', 'Normale'], [-1, 'S', 'Svantaggio']].map(([v, l, tt]) => '<button class="' + (P.adv === v ? 'on' : '') + '" data-act="adv:' + v + '" title="' + tt + ' (prossimo tiro di d20)">' + l + '</button>').join('') + '</div>';
  const fin = hooks.turnoFinito && hooks.turnoFinito();
  const lato = '<div class="hbSide">' + adv + '<div class="hbRow"><button class="hbR' + (MV.on ? ' on' : '') + '" data-act="muovi"' + (mio ? '' : ' disabled') + ' title="' + (mio ? 'Muovi: scegli la casella' : 'Muovi: nel tuo turno di combattimento (fuori ti muovi come sempre)') + '">' + svg('passi', 24) + '</button>' +
    '<button class="hbR" data-act="difendi"' + (mio ? '' : ' disabled') + ' title="Difendi (Schivata): chi ti attacca ha svantaggio fino al tuo prossimo turno">' + svg('scudo', 22) + '</button></div></div>' +
    '<button class="hbEnd" data-act="fine"' + (mio && !fin ? '' : ' disabled') + ' title="' + (fin ? 'Turno terminato: aspetta il Master' : mio ? 'Passa il turno' : 'Fine turno: nel tuo turno') + '">' + svg('clessidra', 26) + '<span>' + (fin ? 'In attesa' : 'Fine turno') + '</span></button>';
  let menu = '';
  if (P.menu && P.menu.bar && P.menu.kind === 'fav') menu = '<div class="hbMenu">' + menuHTML() + '</div>';
  if (P.menu && P.menu.kind === 'dmg') { const sp = s.spell.list[P.menu.i], f = sp && spellFormula(sp, P.menu.lv, false, s); if (f) menu = '<div class="hbMenu"><div class="plMenuInline"><button class="btn small pri" data-act="roll:sdmg:' + P.menu.i + ':' + P.menu.lv + '">' + (sp.heal ? 'Cura ' : 'Danni ') + esc(f) + '</button><button class="btn small" data-act="close">Chiudi</button></div></div>'; }
  const stella = s.insp ? '<span class="hbIe" title="Ispirazione eroica: dopo un tiro puoi ritirare il dado">★</span>' : '';
  bar.innerHTML = '<div class="hbPortW">' + ritratto + stella + '</div><div class="hbCore">' + menu + agg + risorse + tabs + '<div class="hbBar">' + griglia + '</div></div>' + lato;
}
// dettaglio di un'icona passandoci sopra
function tipOn(e) {
  if (P.menu && P.menu.bar) return;                       // col menu degli slot aperto il dettaglio lo coprirebbe
  const b = e.target.closest && e.target.closest('.hbS[data-i]'); if (!b) return;
  const o = (P.barList || [])[Number(b.dataset.i)]; if (!o) return;
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'hbTip'; document.body.appendChild(tipEl); }
  const ec = { az: '<i class="ec az"></i> Azione', bo: '<i class="ec bo"></i> Azione bonus', re: '<i class="ec re"></i> Reazione' }[o.eco] || '';
  tipEl.innerHTML = '<h5>' + esc(o.n) + '</h5>' + (ec ? '<div class="g">' + ec + '</div>' : '') + ((o.tip || []).length ? '<hr>' + o.tip.map(([a, v]) => '<div class="l"><span>' + esc(a) + '</span><b>' + esc(v) + '</b></div>').join('') : '') + (o.g ? '<hr><div class="g">' + esc(o.g) + '</div>' : '') + (o.no ? '<hr><div class="g no">' + esc(o.no) + '</div>' : '');
  const r = b.getBoundingClientRect(); tipEl.hidden = false;
  tipEl.style.left = Math.max(8, Math.min(innerWidth - 270, r.left + r.width / 2 - 130)) + 'px'; tipEl.style.bottom = (innerHeight - r.top + 10) + 'px';
}
function tipOff(e) { if (tipEl && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.hbS[data-i]'))) tipEl.hidden = true; }
function onAlt(e) {
  const b = e.target.closest && e.target.closest('[data-alt]'); if (!b || !P.s) return;
  e.preventDefault(); rollKey(b.dataset.alt.slice(5));
}

/* ---------- eventi ---------- */
function onAct(e) {
    if (D.after) return;
    if (e.currentTarget === bar && modificaBarra(e)) return;              // ✎ personalizzazione della barra
    if (e.currentTarget === bar && P.edit && e.target.closest('.hbGrid')) return;   // in modifica le icone non fanno niente                                                    // fine di un trascinamento, non un clic
    const root = e.currentTarget, b = e.target.closest('[data-act]'); if (!b || !root.contains(b)) return;
    const [k, a, c] = b.dataset.act.split(':'), s = P.s, t = tok(), h = s ? hud() : null;
    if (tipEl) tipEl.hidden = true;
    // solo nella barra in basso
    if (k === 'tab') { P.tab = a; P.menu = null; return drawBar(); }
    if (k === 'eco') {
      const ee = eco();
      if (!ee[a]) { ee[a] = true; drawBar(); if (!barOn()) draw(); return; }        // segnarla come usata: libero (es. azione a voce)
      // riprendersela: con conferma, e in chat lo vedono tutti (il Master può dire di no al tavolo)
      return scegli('Riprenderti ' + ECO_N[a] + '?', [['si', 'Sì, ridammela', 'in chat lo vedono tutti']]).then(r => {
        if (r !== 'si') return;
        const e2 = eco(); e2[a] = false; if (a === 'az') e2.att = 0;
        const t = tok();
        if (hooks.chat) hooks.chat(((P.s && P.s.nome) || (t && t.name) || 'Il personaggio') + ' si ridà ' + ECO_N[a]);
        drawBar(); if (!barOn()) draw();
      });
    }
    // un'altra azione (attacco, incantesimo, oggetto, prova, fine turno…) chiude «Muovi»; cambiare scheda della barra no
    if (MV.on && k !== 'muovi' && k !== 'tab' && k !== 'eco') { fineMuovi(); drawBar(); }
    if (k === 'muovi') { if (MV.on) fineMuovi(); else if (s && t) muovi(s, t); drawBar(); if (!barOn()) draw(); return; }
    if (k === 'difendi') { if (auto('azioni')) return azioneStd('difendi'); if (!libera('az')) return; usaEco('az'); return toast('Difendi (Schivata): fino al tuo prossimo turno chi ti attacca ha svantaggio'); }
    if (k === 'std') return azioneStd(a);
    if (k === 'std9') return a === 'nasc' ? nascondersi() : a === 'prep' ? preparare() : a === 'stab' ? stabilizza(c) : undefined;
    if (k === 'monaco') return azioneMonaco(a);
    if (k === 'ladro' && a === 'mira') return miraFerma();
    if (k === 'ranger') return scegliMarchio(P.s, a === 'sposta');
    if (k === 'lotta') return lotta(a);
    if (k === 'liberati') return liberati();
    if (k === 'fendente') return doppioFendente();
    if (k === 'opp') return opportunita();
    if (k === 'fine') { if (hooks.fineTurno) hooks.fineTurno(); return; }
    if (k === 'bspell') { const key = 'spell:' + a; P.menu = P.menu && P.menu.key === key ? null : { kind: 'fav', key, bar: true }; return draw(); }
    if (k === 'toggle') { setOpen(!isOpen()); P.menu = null; P.pers = false; return draw(); }
    if (k === 'sheet') { if (t && hooks.openCharSheet) hooks.openCharSheet(t.id); return; }
    // sali di livello: si apre la scheda e, appena caricata, la procedura (livello.js)
    if (k === 'lvup') {
      if (!t || !hooks.openCharSheet) return;
      hooks.openCharSheet(t.id);
      const t0 = Date.now(), via = () => import('./scheda.js').then(m => { if (m.W.s && m.W.id === t.id) import('./livello.js').then(l => l.apriLivello()); else if (Date.now() - t0 < 8000) setTimeout(via, 200); });
      return via();
    }
    if (!s) return;
    if (k === 'close') { P.menu = null; return draw(); }
    if (k === 'hp') return setHp(num((t || {}).hp) + Number(a));
    if (k === 'thp') { P.menu = P.menu && P.menu.kind === 'thp' ? null : { kind: 'thp' }; draw(); const n = box.querySelector('.plThpIn'); if (n) n.focus(); return; }
    if (k === 'thpOk') { const n = box.querySelector('.plThpIn'); P.menu = null; if (t && hooks.changeTok) hooks.changeTok(t.id, { thp: Math.min(999, Math.max(0, Math.floor(num(n && n.value)))) }); return draw(); }
    if (k === 'adv') { P.adv = Number(b.dataset.act.slice(4)) || 0; return draw(); }
    if (k === 'roll' && (a === 'atk' || a === 'dmg' || a === 'off' || a === 'offd') && s) {   // impugna l'arma dell'attacco (gratis)
      const q = b.dataset.act.split(':')[3], i = Number(c), h = hud(), m = a === 'off' || a === 'offd' ? 'mel' : q === 'r' ? 'rng' : q === 'm' ? 'mel' : i === h.rng && i !== h.mel ? 'rng' : i === h.mel ? 'mel' : '';
      if (m && manoAttiva(h) !== m) { s.hud = Object.assign({}, s.hud || {}, { mano: m }); save({ hud: s.hud }); armaInMano(); }
    }
    if (k === 'roll') { const key = b.dataset.act.slice(5); if (P.menu && P.menu.kind !== 'dmg') P.menu = null; draw(); return rollKey(key); }
    if (k === 'stato') return statoAttiva(a);
    if (k === 'concts') return tiraConc();
    if (k === 'schermo') return schermo();
    if (k === 'accendi') return accendi();
    if (k === 'priv') return usaPriv(Number(a));
    if (k === 'res') { const st = R.statiDisponibili(s).find(x => x.res && x.res.test(String((s.res[a] || {}).n || ''))); if (root === bar && !st) usaEco('bo'); return useRes(Number(a)); }
    if (k === 'use') {
      P.menu = null; P.ctx = null; draw();
      const it = s.inv.items[Number(a)]; if (!it) return;
      // prima di bere o usare: conferma (l'oggetto si consuma); l'azione si segna solo se si conferma
      if (!libera(/pozione/i.test(it.n || '') ? 'bo' : 'az')) return;
      return confermaUso(it).then(ok => { if (!ok) return; usaEco(/pozione/i.test(it.n || '') ? 'bo' : 'az'); useItem(s.inv.items.indexOf(it)); });
    }
    if (k === 'dai') { P.ctx.dai = true; P.ctx.tutti = false; return draw(); }
    if (k === 'daiN') { P.ctx.tutti = !P.ctx.tutti; return draw(); }
    if (k === 'daiA') { const it = s.inv.items[Number(a)], n = P.ctx && P.ctx.tutti && it ? Math.max(1, num(it.q)) : 1; P.ctx = null; draw(); return daiOggetto(Number(a), c, n); }
    if (k === 'delIt') { if (!confirmInline(b, 'Sicuro? Clicca ancora')) return; P.ctx = null; const it = togliOggetto(Number(a), Number(c)); if (it) toast('Eliminato: ' + it.n + (it.q > 1 ? ' ×' + it.q : '')); return; }
    if (k === 'unq') { const it = s.inv.items[Number(a)]; P.ctx = null; return it && takeOut(whereIs(it, h)); }
    if (k === 'wsel') { P.menu = null; return saveHud({ [a]: Number(c) }); }
    if (k === 'wadd') {
      const it = s.inv.items[Number(c)], wp = weaponOf(it); if (!it || !wp) return;
      const atk = s.atk.concat([Object.assign(fromWeapon(wp), { n: it.n })]), hd = Object.assign({}, hud(), { [a]: atk.length - 1 });
      P.menu = null; s.atk = atk; s.hud = hd; draw();
      return save({ atk, hud: hd }).then(() => toast(it.n + ' ora è tra gli attacchi'));
    }
    if (k === 'eq') { const it = s.inv.items[Number(c)], eq = Object.assign({}, h.eq, { [a]: Number(c) >= 0 && it ? it.n : '' }); P.menu = null; P.ctx = null; return saveHud({ eq }); }
    if (k === 'cast') { const sp = s.spell.list[Number(a)] || {}, ek = /bonus/i.test(sp.t || '') ? 'bo' : /reazione/i.test(sp.t || '') ? 're' : 'az'; if (!libera(ek)) return; return cast(Number(a), c, () => usaEco(ek)); }
    if (k === 'rest') { if (combatOn()) return toast('Non puoi riposare durante il combattimento', true); return rest(a === '1'); }
    if (k === 'pers') { P.pers = !P.pers; P.menu = null; return draw(); }
    if (k === 'slot') { P.menu = P.menu && P.menu.slot === a ? null : { kind: 'slot', slot: a }; return draw(); }
    if (k === 'item') { if (P.ctx) closeCtx(); return; }                  // il menu si apre col tasto destro
    if (k === 'inc') { const key = 'spell:' + a; P.menu = P.menu && P.menu.key === key ? null : { kind: 'fav', key, inc: true }; return draw(); }
    if (k === 'fav') {
      const key = b.dataset.act.slice(4), [fk, fa] = key.split(':');
      if (fk === 'atk' || fk === 'spell') { P.menu = P.menu && P.menu.key === key ? null : { kind: 'fav', key }; return draw(); }
      if (fk === 'res') return useRes(Number(fa));
      if (fk === 'item') { const it = s.inv.items[Number(fa)]; if (!it) return; const ek = /pozione/i.test(it.n || '') ? 'bo' : 'az'; if (!libera(ek)) return; return confermaUso(it).then(ok => { if (!ok) return; usaEco(ek); useItem(s.inv.items.indexOf(it)); }); }
      return rollKey(key);
    }
    if (k === 'favT' && P.ctx) P.ctx = null;
    if (k === 'favT') { const key = b.dataset.act.slice(5), f = h.fav.slice(); const i = f.indexOf(key); if (i >= 0) f.splice(i, 1); else f.push(key); return saveHud({ fav: f }); }
    if (k === 'mv') { const f = h.fav.filter(x => favInfo(x)), i = Number(a), j = i + Number(c); if (j < 0 || j >= f.length) return; [f[i], f[j]] = [f[j], f[i]]; return saveHud({ fav: f }); }
}
if (box) {
  box.addEventListener('click', onAct);
  box.addEventListener('change', e => {
    const el = e.target, s = P.s; if (!s) return;
    if (el.classList.contains('plHpIn')) return setHp(num(el.value));
    if (el.dataset.hud) { const k = el.dataset.hud, v = el.type === 'checkbox' ? el.checked : (k === 'mel' || k === 'rng') ? Number(el.value) : el.value; return saveHud({ [k]: v }); }
  });
  box.addEventListener('contextmenu', e => {
    const c = e.target.closest('.plCell[data-act^="item:"]'); if (!c || !P.s) return;
    e.preventDefault();
    if (D.st && D.st.touch) return;                                          // telefono: il menu lo apre il rilascio senza spostarsi
    const r = c.getBoundingClientRect(), kb = !e.clientX && !e.clientY;     // da tastiera: accanto alla casella
    openCtx(Number(c.dataset.act.split(':')[1]), kb ? r.right : e.clientX, kb ? r.top : e.clientY);
  });
  box.addEventListener('dragstart', e => e.preventDefault());               // niente trascinamento nativo delle immagini
  box.addEventListener('pointerdown', dragDown);
  document.addEventListener('pointermove', dragMove);
  document.addEventListener('pointerup', e => dragEnd(e, true));
  document.addEventListener('pointercancel', e => dragEnd(e, false));
  document.addEventListener('touchmove', e => { if (D.st && (D.st.armed || D.st.on)) e.preventDefault(); }, { passive: false });   // mentre si trascina la pagina non scorre
  document.addEventListener('pointerdown', e => { if (P.ctx && !e.target.closest('.plCtx') && !e.target.closest('.plCell')) closeCtx(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && P.ctx) closeCtx(); });
  document.addEventListener('wheel', e => { if (P.ctx && !e.target.closest('.plCtx')) closeCtx(); }, { passive: true });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('plThpIn')) { e.preventDefault(); box.querySelector('[data-act="thpOk"]').click(); } });
}
on('pedine', watch);
on('selezione', watch);
on('membri', watch);
on('tavolo', watch);
// a fine turno (o fuori dal combattimento) «Muovi» si chiude
const chiudiMuovi = () => { if (MV.on && !(combatOn() && MV.t && mioTurno(MV.t.id))) fineMuovi(); };
on('turnoBarra', () => {
  chiudiMuovi();
  // più personaggi sullo stesso account: tocca a uno dei miei → la barra passa a lui (poi si può cambiare a mano)
  const m = !isGm() && combatOn() && myToks().find(t => mioTurno(t.id));
  if (m && P.id !== m.id && P.turnoSel !== turnoKey()) { P.turnoSel = turnoKey(); select(m.id); }
  drawBar();
});
on('regole', () => { if (box) draw(); });          // il Master ha acceso o spento una regola automatica
on('turno', () => { chiudiMuovi(); drawBar(); });
window.addEventListener('resize', () => drawBar());
