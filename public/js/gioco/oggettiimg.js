// Immagini degli oggetti dello zaino (plancia e scheda). In ordine vince:
//  1. l'immagine del giocatore (img: caricata o ritagliata dal ritratto, su Storage),
//  2. quella scelta dalla galleria (ik),
//  3. quella trovata dal nome; se il nome non dice niente, dal nome del catalogo (cat: così un oggetto rinominato
//     — «Pozione di guarigione» → «Lacrima di fenice» — tiene la sua immagine),
//  4. altrimenti l'icona della categoria (ITEM_IC), come prima.
// Le immagini della galleria (public/modelli/oggetti) sono icone dipinte, generate con ChatGPT in griglie 4×4 e
// ritagliate con strumenti/oggetti/ritaglia.py (le griglie originali in strumenti/oggetti/griglie).
import { storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { ICONE } from '../icone.js';
import { S, tid, isGm, toast, errMsg, esc } from './stato.js';
import { openCrop } from './immagini.js';

const DIR = 'modelli/oggetti/';
export const GALLERIA = [
  // armi
  ['pugnale', 'Pugnale'], ['spada_corta', 'Spada corta'], ['spada', 'Spada lunga'], ['stocco', 'Stocco'], ['scimitarra', 'Scimitarra'], ['spadone', 'Spadone'],
  ['ascia', 'Ascia'], ['ascia_bipenne', 'Ascia bipenne'], ['martello', 'Martello leggero'], ['martello_guerra', 'Martello da guerra'], ['maglio', 'Maglio'],
  ['mazza', 'Mazza'], ['mazza_chiodata', 'Mazza chiodata'], ['mazzafrusto', 'Mazzafrusto'], ['randello', 'Randello'], ['randello_pesante', 'Randello pesante'],
  ['bastone', 'Bastone'], ['falcetto', 'Falcetto'], ['giavellotto', 'Giavellotto'], ['lancia', 'Lancia'], ['picca', 'Picca'], ['tridente', 'Tridente'],
  ['alabarda', 'Alabarda'], ['falcione', 'Falcione'], ['lancia_cavaliere', 'Lancia da cavaliere'], ['frusta', 'Frusta'], ['piccone_guerra', 'Piccone da guerra'],
  ['guanto_chiodato', 'Guanto chiodato'], ['arco_corto', 'Arco corto'], ['arco_lungo', 'Arco lungo'], ['balestra_mano', 'Balestra a mano'], ['balestra', 'Balestra leggera'],
  ['balestra_pesante', 'Balestra pesante'], ['fionda', 'Fionda'], ['cerbottana', 'Cerbottana'], ['dardi', 'Dardi'],
  ['frecce', 'Frecce'], ['faretra', 'Faretra'], ['quadrelli', 'Quadrelli'], ['proiettili_fionda', 'Proiettili da fionda'], ['proiettili_fuoco', 'Polvere e proiettili'], ['aghi', 'Aghi'],
  // armature e vestiti
  ['armatura_imbottita', 'Armatura imbottita'], ['armatura_cuoio', 'Armatura di cuoio'], ['armatura_borchiata', 'Cuoio borchiato'], ['armatura_pelle', 'Armatura di pelle'],
  ['giaco_maglia', 'Giaco di maglia'], ['cotta_maglia', 'Cotta di maglia'], ['corazza_scaglie', 'Corazza a scaglie'], ['corazza_anelli', 'Corazza ad anelli'],
  ['corazza', 'Corazza'], ['mezza_armatura', 'Mezza armatura'], ['corazza_strisce', 'Corazza a strisce'], ['armatura_piastre', 'Armatura a piastre'],
  ['scudo', 'Scudo di legno'], ['scudo_ferro', 'Scudo di ferro'], ['elmo', 'Elmo'], ['stivali', 'Stivali'], ['guanti', 'Guanti'], ['mantello', 'Mantello'],
  ['tunica', 'Tunica'], ['abiti_viaggio', 'Abiti da viaggio'], ['abiti_eleganti', 'Abiti eleganti'], ['costume', 'Costume'],
  // gioielli e focus
  ['anello', 'Anello'], ['amuleto', 'Amuleto'], ['emblema', 'Emblema'], ['reliquiario', 'Reliquiario'], ['gemma', 'Gemma'], ['cristallo', 'Cristallo'], ['globo', 'Globo'],
  ['bacchetta', 'Bacchetta'], ['verga', 'Verga'], ['bastone_arcano', 'Bastone arcano'], ['bacchetta_druido', 'Bacchetta di tasso'], ['vischio', 'Vischio'],
  // pozioni e recipienti
  ['pozione_rossa', 'Pozione rossa'], ['pozione_blu', 'Pozione blu'], ['pozione_verde', 'Pozione verde'], ['pozione_viola', 'Pozione viola'], ['pozione_arancio', 'Pozione arancione'],
  ['fiala', 'Fiala'], ['olio', 'Olio'], ['acido', 'Acido'], ['acqua_santa', 'Acqua santa'], ['veleno', 'Veleno'], ['profumo', 'Profumo'], ['bottiglia', 'Bottiglia'],
  ['brocca', 'Brocca'], ['otre', 'Otre'], ['inchiostro', 'Inchiostro'], ['boccale', 'Boccale'], ['calice_oro', 'Calice'],
  // luce, accampamento, cucina
  ['torcia', 'Torcia'], ['candela', 'Candela'], ['lampada', 'Lampada'], ['lanterna_schermabile', 'Lanterna'], ['lanterna_lente', 'Lanterna a lente'], ['acciarino', 'Acciarino'],
  ['giaciglio', 'Giaciglio'], ['coperta', 'Coperta'], ['tenda', 'Tenda'], ['razioni', 'Razioni'], ['pentola', 'Pentola'], ['utensili_cuoco', 'Utensili da cuoco'],
  ['secchio', 'Secchio'], ['barile', 'Barile'], ['cesto', 'Cesto'], ['scala', 'Scala a pioli'], ['pala', 'Pala'], ['piccone', 'Piccone'],
  // attrezzi
  ['corda', 'Corda'], ['spago', 'Spago'], ['rete', 'Rete'], ['asta', 'Asta'], ['piede_di_porco', 'Piede di porco'], ['rampino', 'Rampino'], ['catena', 'Catena'],
  ['manette', 'Manette'], ['serratura', 'Serratura'], ['chiave', 'Chiave'], ['triboli', 'Triboli'], ['sfere', 'Sfere metalliche'], ['spuntoni', 'Spuntoni'],
  ['tagliola', 'Tagliola'], ['carrucola', 'Carrucola'], ['ariete', 'Ariete'], ['attrezzi_scalatore', 'Attrezzi da scalatore'], ['cannocchiale', 'Cannocchiale'],
  ['lente', 'Lente'], ['specchio', 'Specchio'], ['arnesi_scasso', 'Arnesi da scasso'], ['kit_alchimista', 'Scorte da alchimista'], ['kit_scrittura', 'Kit da calligrafo'],
  ['strumenti_navigatore', 'Strumenti da navigatore'], ['rotolo_attrezzi', 'Rotolo di attrezzi'], ['cassetta_attrezzi', 'Cassetta degli attrezzi'],
  // borse, contenitori, carta
  ['zaino', 'Zaino'], ['borsellino', 'Borsa'], ['borsa_componenti', 'Borsa per componenti'], ['borsa_guaritore', 'Borsa del guaritore'], ['borsa_erborista', 'Borsa da erborista'],
  ['sacco', 'Sacco'], ['forziere', 'Forziere'], ['cassettina', 'Scatola'], ['custodia', 'Custodia per pergamene'], ['pergamena', 'Pergamena'], ['pergamena_magica', 'Pergamena magica'],
  ['carta', 'Carta'], ['mappa', 'Mappa'], ['libro', 'Libro'], ['tomo', 'Libro degli incantesimi'],
  // varie
  ['monete', 'Monete'], ['monete_oro', 'Monete d\'oro'], ['teschio', 'Teschio'], ['campanella', 'Campanella'], ['fischietto', 'Fischietto'], ['liuto', 'Liuto'], ['flauto', 'Flauto'], ['dadi', 'Dadi'],
];
const KEYS = new Set(GALLERIA.map(g => g[0]));
// chiavi delle prime immagini (modelli 3D), sostituite: chi le aveva scelte dalla galleria vede la nuova
const VECCHIE = { spada_antica: 'spada', pozione_rubino: 'pozione_rossa', pozione_cuore: 'profumo', boccette: 'kit_alchimista', bottiglia_scura: 'inchiostro',
  anfora: 'brocca', calice: 'calice_oro', sacco_oro: 'borsellino', moneta: 'monete', pergamena_sigillo: 'pergamena', fogli: 'carta', libro_verde: 'libro',
  libro_aperto: 'libro', chiave_oro: 'chiave', padella: 'utensili_cuoco', carota: 'razioni' };
// parole del nome → immagine (vince la prima che corrisponde: prima le più precise)
const PAROLE = [
  // strumenti e scorte (prima delle parole generiche come «carta», «veleno», «lente»)
  [/scorte da alchimista|scorte da birraio|sostanze da avvelenatore|alchimi/i, 'kit_alchimista'], [/calligrafo|cartografo|falsario|pittore/i, 'kit_scrittura'],
  [/arnesi da scasso|grimaldell/i, 'arnesi_scasso'], [/navigatore|sestante|bussola/i, 'strumenti_navigatore'], [/scalatore/i, 'attrezzi_scalatore'],
  [/calzolaio|conciatore|tessitore|gioielliere|intagliatore/i, 'rotolo_attrezzi'], [/fabbro|falegname|muratore|inventore|vasaio|soffiatore/i, 'cassetta_attrezzi'],
  [/lanterna a lente|lanterna cieca/i, 'lanterna_lente'], [/lanterna/i, 'lanterna_schermabile'], [/custodia per quadrell|quadrell/i, 'quadrelli'],
  [/borsa per componenti/i, 'borsa_componenti'], [/guaritore|bende/i, 'borsa_guaritore'], [/erborist/i, 'borsa_erborista'],
  // armi
  [/spada corta/i, 'spada_corta'], [/stocco/i, 'stocco'], [/scimitarr/i, 'scimitarra'], [/spadone/i, 'spadone'], [/pugnal|stilett/i, 'pugnale'], [/spada|lama/i, 'spada'],
  [/martello da guerra/i, 'martello_guerra'], [/maglio/i, 'maglio'], [/martell/i, 'martello'], [/mazza chiodata|morning/i, 'mazza_chiodata'], [/mazzafrust/i, 'mazzafrusto'],
  [/\bmazza\b/i, 'mazza'], [/randello pesante/i, 'randello_pesante'], [/randell/i, 'randello'], [/ascia bipenne|ascia da battaglia|ascia grande/i, 'ascia_bipenne'],
  [/ascia|accetta/i, 'ascia'], [/bastone.*arcano|bastone da mago/i, 'bastone_arcano'], [/\bbastone\b/i, 'bastone'], [/falcett/i, 'falcetto'],
  [/giavellott/i, 'giavellotto'], [/lancia da cavaliere/i, 'lancia_cavaliere'], [/\blancia\b/i, 'lancia'], [/\bpicca\b/i, 'picca'], [/tridente/i, 'tridente'],
  [/alabard/i, 'alabarda'], [/falcion/i, 'falcione'], [/frusta/i, 'frusta'], [/piccone da guerra/i, 'piccone_guerra'], [/guanto chiodato|guanto d.arme/i, 'guanto_chiodato'],
  [/arco corto/i, 'arco_corto'], [/\barco\b/i, 'arco_lungo'], [/balestra a mano/i, 'balestra_mano'], [/balestra pesante/i, 'balestra_pesante'], [/balestr/i, 'balestra'],
  [/proiettili da fionda|proiettili per fionda/i, 'proiettili_fionda'], [/armi da fuoco|polvere da sparo/i, 'proiettili_fuoco'], [/fionda/i, 'fionda'],
  [/\baghi\b/i, 'aghi'], [/cerbottana/i, 'cerbottana'], [/\bdard/i, 'dardi'], [/frecc/i, 'frecce'], [/faretra/i, 'faretra'],
  // armature e vestiti
  [/imbottit/i, 'armatura_imbottita'], [/borchiat/i, 'armatura_borchiata'], [/armatura di pelle|pelliccia/i, 'armatura_pelle'], [/cuoio/i, 'armatura_cuoio'],
  [/cotta di maglia/i, 'cotta_maglia'], [/giaco|maglia/i, 'giaco_maglia'], [/scaglie/i, 'corazza_scaglie'], [/mezza armatura/i, 'mezza_armatura'],
  [/corazza ad anelli/i, 'corazza_anelli'], [/strisce/i, 'corazza_strisce'], [/corazza di piastre/i, 'corazza'], [/piastre|armatura completa/i, 'armatura_piastre'], [/corazza/i, 'corazza'],
  [/scudo di ferro|scudo d.acciaio|scudo a goccia/i, 'scudo_ferro'], [/scudo/i, 'scudo'], [/elmo|elmetto/i, 'elmo'], [/stival/i, 'stivali'], [/guant/i, 'guanti'],
  [/mantello|cappa/i, 'mantello'], [/tunica|saio|veste/i, 'tunica'], [/abiti eleganti|abiti pregiati/i, 'abiti_eleganti'], [/abiti|vestiti/i, 'abiti_viaggio'], [/costume|maschera/i, 'costume'],
  // gioielli e focus
  [/gemm|rubino|smeraldo|zaffiro|diamante|pietra preziosa/i, 'gemma'], [/cristallo/i, 'cristallo'], [/globo/i, 'globo'], [/legno di tasso|bacchetta.*druid/i, 'bacchetta_druido'],
  [/bacchetta/i, 'bacchetta'], [/verga/i, 'verga'], [/vischio/i, 'vischio'], [/emblema/i, 'emblema'], [/reliquiario/i, 'reliquiario'],
  [/amuleto|simbolo sacro|collana|medaglion|ciondolo/i, 'amuleto'], [/\banell/i, 'anello'],
  // pozioni e recipienti
  [/pozione di guarigione/i, 'pozione_rossa'], [/pozione.*(forza|gigante|eroismo|crescita|fuoco)/i, 'pozione_arancio'],
  [/pozione.*(invisib|volo|respirare|acqua|resistenza|velocit)/i, 'pozione_blu'], [/antitossina/i, 'pozione_verde'], [/pozione|elisir|filtro/i, 'pozione_viola'],
  [/acqua santa/i, 'acqua_santa'], [/acido/i, 'acido'], [/veleno|tossina/i, 'veleno'], [/\bolio\b/i, 'olio'], [/profumo/i, 'profumo'], [/fiala|ampolla/i, 'fiala'],
  [/inchiostro|pennino|calamaio/i, 'inchiostro'], [/otre|borraccia/i, 'otre'], [/brocca|caraffa|anfora/i, 'brocca'], [/bottiglia/i, 'bottiglia'],
  [/boccale|tazza|birra/i, 'boccale'], [/calice|coppa/i, 'calice_oro'],
  // luce, accampamento, cucina
  [/lampada/i, 'lampada'], [/candel/i, 'candela'], [/torcia/i, 'torcia'], [/acciarino|esca/i, 'acciarino'], [/giaciglio|sacco a pelo/i, 'giaciglio'],
  [/coperta/i, 'coperta'], [/tenda/i, 'tenda'], [/razion|cibo|\bpane\b|formaggio|frutta|carne/i, 'razioni'], [/utensili da cuoco|kit da cucina|gavetta|padella/i, 'utensili_cuoco'],
  [/pentol|calderon/i, 'pentola'], [/secchio/i, 'secchio'], [/barile|botte/i, 'barile'], [/cesto|cesta/i, 'cesto'], [/scala/i, 'scala'], [/\bpala\b|vanga/i, 'pala'], [/piccon/i, 'piccone'],
  // attrezzi
  [/corda/i, 'corda'], [/spago/i, 'spago'], [/\brete\b/i, 'rete'], [/\basta\b|pertica/i, 'asta'], [/piede di porco/i, 'piede_di_porco'], [/rampino/i, 'rampino'],
  [/manette/i, 'manette'], [/catena/i, 'catena'], [/serratura|lucchetto/i, 'serratura'], [/chiave/i, 'chiave'], [/triboli/i, 'triboli'], [/sfere/i, 'sfere'],
  [/spuntoni|chiodi/i, 'spuntoni'], [/tagliola|trappola/i, 'tagliola'], [/carrucola|paranco/i, 'carrucola'], [/ariete/i, 'ariete'], [/cannocchiale/i, 'cannocchiale'],
  [/lente/i, 'lente'], [/specchio/i, 'specchio'], [/attrezzi|strumenti da|arnesi/i, 'cassetta_attrezzi'],
  // borse, contenitori, carta
  [/zaino/i, 'zaino'], [/borsell|\bborsa\b|sacchett/i, 'borsellino'], [/sacco/i, 'sacco'], [/forziere|baule|\bcassa\b/i, 'forziere'],
  [/custodia per mappe|custodia per pergamene|portapergamene/i, 'custodia'], [/scatol|cassett|custodia/i, 'cassettina'],
  [/pergamena magica|pergamena di /i, 'pergamena_magica'], [/pergamena/i, 'pergamena'], [/mappa/i, 'mappa'], [/\bcarta\b|foglio|fogli|lettera|documento/i, 'carta'],
  [/libro degli incantesimi|tomo|grimorio|libro di preghiere/i, 'tomo'], [/libro|diario|manuale|registro/i, 'libro'],
  // varie
  [/monete d.oro|pezzi d.oro/i, 'monete_oro'], [/monet|\bmo\b|pezzi d.(argento|rame|platino)/i, 'monete'], [/teschio|cranio/i, 'teschio'],
  [/campanell/i, 'campanella'], [/fischietto/i, 'fischietto'], [/liuto|lira|arpa|mandolino/i, 'liuto'], [/flauto|zufolo|cornamusa/i, 'flauto'], [/dadi|carte da gioco|set da gioco/i, 'dadi'],
];
export function autoKey(n) { const m = PAROLE.find(([re]) => re.test(String(n || ''))); return m ? m[1] : ''; }
export const keyUrl = k => { k = VECCHIE[k] || k; return KEYS.has(k) ? DIR + k + '.webp' : ''; };
// indirizzo dell'immagine dell'oggetto ('' = nessuna: si usa l'icona)
export function itemImg(it) {
  if (!it) return '';
  if (it.img) return it.img;
  if (it.ik) return keyUrl(it.ik);
  // oggetti magici: per bastoni, verghe, bacchette e anelli conta il tipo («Bastone dei boschi» non è un bastone ferrato)
  if (it.mag && /^(bastone arcano|verga|bacchetta|anello)$/.test(it.cat || '')) return keyUrl(autoKey(it.cat));
  return keyUrl(autoKey(it.n) || autoKey(it.cat));
}

/* ---------- icone di ripiego (le stesse di prima, per categoria) ---------- */
export const ITEM_IC = [
  [/armatura|corazza|cotta|giaco|scudo/i, 'scudo', '#9fb2c4'],
  [/spad|ascia|martell|mazz|pugnal|lancia|tridente|falc|frust|picc|stocco|scimitar|randell|bastone|maglio|alabard|giavell|arco|balestr|dardo|fionda|cerbottana|moschett|pistola/i, 'armi', '#cfc8bb'],
  [/pozione|elisir/i, 'pozione', '#e0625b'], [/olio|acido|fuoco dell/i, 'pozione', '#d9a441'], [/otre|acqua|fiala|ampolla|bottiglia|brocca/i, 'pozione', '#6fa3d9'],
  [/antitossina|veleno/i, 'veleno', '#7cc46a'], [/monet|gemma|anello|amuleto|gioiell|perla|oro\b/i, 'tesori', '#e8c25a'],
  [/torcia|lanterna|lampada/i, 'luce', '#f0b84c'], [/candel/i, 'candela', '#efe3c0'], [/acciarino|esca/i, 'fuoco', '#f08a3c'],
  [/razion|cibo|pane|frutta/i, 'piante', '#a7c46a'], [/zaino|sacco|borsa|forziere|cesto|barile|faretra|custodia|dotazione/i, 'contenitori', '#d4a86a'],
  [/libro|pergamena|mappa|carta|diario|inchiostro|pennino/i, 'libri', '#c79a6a'], [/corda|catena|manette|rampino/i, 'catene', '#b9a888'],
  [/giaciglio|coperta|tenda|tunica|abiti|costume/i, 'mobili', '#b9a888'], [/kit|guaritore|benda/i, 'cura', '#e7e2d6'],
  [/chiave|strumenti|arnesi|scorte|utensili|attrezzi|piede di porco|serratura|martello/i, 'chiave', '#aab4bd'],
  [/simbolo sacro|focus|bacchetta|verga|globo|cristallo|reliquiario|emblema|acqua santa/i, 'magia', '#8fb3ff'],
  [/teschio|osso/i, 'teschio', '#e7e2d6'],
];
export const itemIcon = n => { const m = ITEM_IC.find(([re]) => re.test(String(n || ''))); return m ? [m[1], m[2]] : ['oggetti', '#c9bca6']; };
const svgIc = (k, px, col) => '<svg width="' + px + '" height="' + px + '" viewBox="0 0 512 512" aria-hidden="true" style="color:' + col + '">' + (ICONE[k] || ICONE.oggetti) + '</svg>';
// immagine (o icona) dell'oggetto, pronta da mettere in una casella
export function itemPic(it, px = 24) {
  const u = itemImg(it);
  if (u) return '<img class="oiPic" alt="" loading="lazy" src="' + esc(u) + '">';
  const n = (it && it.n) || '', [k, c] = itemIcon(itemIcon(n)[0] === 'oggetti' && it && it.cat ? it.cat : n);
  return svgIc(k, px, c);
}

/* ---------- immagine propria: caricata o ritagliata ---------- */
// Dove si salva: personaggio dell'account (il proprietario) → users/{uid}/chars; pedina del tavolo → tables/{tid}/tokens
// (il giocatore con il suo id nel nome del file, come per l'immagine della pedina). Le regole di Storage sono già quelle.
function folder(char) {
  const me = S.user && S.user.uid; if (!me) return '';
  if (char && char.u === me) return 'users/' + me + '/chars/';
  if (tid) return 'tables/' + tid + '/tokens/' + (isGm() ? '' : 'u_' + me + '_');
  return '';
}
async function upload(blob, char) {
  const dir = folder(char); if (!dir) throw new Error('Qui non posso salvare l\'immagine');
  const path = dir + 'ogg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg', r = storageRef(storage, path);
  await uploadBytes(r, blob, { contentType: 'image/jpeg' });
  return { img: await getDownloadURL(r), imgPath: path };
}
// toglie il vecchio file dell'immagine propria (solo se è uno di quelli che l'utente può toccare)
export function dropItemFile(it, char) {
  const p = it && it.imgPath, dir = folder(char);
  if (p && dir && p.startsWith(dir)) deleteObject(storageRef(storage, p)).catch(() => {});
}

/* ---------- finestra di scelta ---------- */
let open = null;
// o = { it: oggetto, portrait: indirizzo del ritratto (per ritagliare), char: { u, c } se è un personaggio dell'account }
// Restituisce le modifiche da applicare all'oggetto ({ ik } / { img, imgPath } / { auto: true }) o null se si annulla.
export function pickItemImage(o) {
  if (open) open(null);
  const it = o.it || {}, auto = autoKey(it.n) || autoKey(it.cat);
  const box = document.createElement('div');
  box.className = 'oiBox'; box.tabIndex = -1;
  box.innerHTML = '<div class="oiCard" role="dialog" aria-label="Immagine dell\'oggetto"><div class="oiTop"><b>Immagine: ' + esc(it.n || 'oggetto') + '</b><button class="btn small" data-oi="x" aria-label="Chiudi">✕</button></div>' +
    '<div class="oiBtns"><button class="btn small' + (!it.img && !it.ik ? ' pri' : '') + '" data-oi="auto">Automatica' + (auto ? '' : ' (icona)') + '</button>' +
    '<label class="btn small">Carica un file<input type="file" accept="image/*" hidden class="oiFile"></label>' +
    (o.portrait ? '<button class="btn small" data-oi="crop">Ritaglia dal ritratto</button>' : '') + '</div>' +
    '<div class="oiGrid">' + GALLERIA.map(([k, l]) => '<button class="oiG' + (it.ik === k || (!it.ik && !it.img && auto === k) ? ' on' : '') + '" data-oi="k:' + k + '" title="' + esc(l) + '"><img alt="' + esc(l) + '" loading="lazy" src="' + DIR + k + '.webp"></button>').join('') + '</div>' +
    '<p class="small muted">L\'immagine vale solo per questo oggetto di questo personaggio.</p></div>';
  document.body.appendChild(box);
  box.focus();
  return new Promise(res => {
    const done = v => { open = null; box.remove(); res(v); };
    open = done;
    const cropAndSave = async src => {
      const blob = await openCrop(src, { square: true }); if (!blob) return;
      try { done(await upload(blob, o.char)); toast('Immagine salvata'); } catch (er) { toast(errMsg(er), true); }
    };
    box.addEventListener('click', e => {
      if (e.target === box) return done(null);
      const b = e.target.closest('[data-oi]'); if (!b) return;
      const a = b.dataset.oi;
      if (a === 'x') return done(null);
      if (a === 'auto') return done({ auto: true });
      if (a.startsWith('k:')) return done({ ik: a.slice(2) });
      if (a === 'crop') { box.hidden = true; cropAndSave(o.portrait).then(() => { if (open === done) box.hidden = false; }); }
    });
    box.querySelector('.oiFile').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      box.hidden = true; cropAndSave(f).then(() => { if (open === done) box.hidden = false; });
    });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
  });
}
// applica all'oggetto le modifiche scelte (toglie il file vecchio se non serve più)
export function applyPick(it, v, char) {
  if (!v) return false;
  if (it.imgPath && (v.auto || v.ik || v.img)) dropItemFile(it, char);
  delete it.img; delete it.imgPath; delete it.ik;
  if (v.ik) it.ik = v.ik;
  if (v.img) { it.img = v.img; it.imgPath = v.imgPath; }
  return true;
}
