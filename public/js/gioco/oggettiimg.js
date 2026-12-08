// Immagini degli oggetti dello zaino (plancia e scheda). In ordine vince:
//  1. l'immagine del giocatore (img: caricata o ritagliata dal ritratto, su Storage),
//  2. quella scelta dalla galleria (ik),
//  3. quella trovata dal nome; se il nome non dice niente, dal nome del catalogo (cat: così un oggetto rinominato
//     — «Pozione di guarigione» → «Lacrima di fenice» — tiene la sua immagine),
//  4. altrimenti l'icona della categoria (ITEM_IC), come prima.
// Le immagini della galleria (public/modelli/oggetti) sono icone dipinte, generate a griglie e ritagliate con
// strumenti/oggetti/ritaglia.py; quelle non ancora rifatte sono viste dei modelli 3D (strumenti/modelli3d/oggetti.py).
import { storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { ICONE } from '../icone.js';
import { S, tid, isGm, toast, errMsg, esc } from './stato.js';
import { openCrop } from './immagini.js';

const DIR = 'modelli/oggetti/';
export const GALLERIA = [
  ['pugnale', 'Pugnale'], ['spada_corta', 'Spada corta'], ['spada', 'Spada lunga'], ['stocco', 'Stocco'], ['scimitarra', 'Scimitarra'], ['spadone', 'Spadone'],
  ['ascia', 'Ascia'], ['ascia_bipenne', 'Ascia bipenne'], ['martello', 'Martello leggero'], ['martello_guerra', 'Martello da guerra'], ['maglio', 'Maglio'],
  ['mazza', 'Mazza'], ['mazza_chiodata', 'Mazza chiodata'], ['mazzafrusto', 'Mazzafrusto'], ['randello', 'Randello'], ['randello_pesante', 'Randello pesante'],
  ['bastone', 'Bastone'], ['falcetto', 'Falcetto'], ['giavellotto', 'Giavellotto'], ['picca', 'Picca'], ['alabarda', 'Alabarda'], ['falcione', 'Falcione'],
  ['lancia_cavaliere', 'Lancia da cavaliere'], ['frusta', 'Frusta'], ['arco_corto', 'Arco corto'], ['balestra_mano', 'Balestra a mano'], ['balestra_pesante', 'Balestra pesante'],
  ['fionda', 'Fionda'], ['cerbottana', 'Cerbottana'], ['dardi', 'Dardi'], ['piccone_guerra', 'Piccone da guerra'], ['guanto_chiodato', 'Guanto chiodato'],
  ['tridente', 'Tridente'], ['arco_lungo', 'Arco'], ['lancia', 'Lancia'], ['balestra', 'Balestra'], ['armatura_cuoio', 'Armatura di cuoio'],
  ['giaco_maglia', 'Maglia di ferro'], ['armatura_piastre', 'Armatura di piastre'], ['bacchetta', 'Bacchetta'], ['amuleto', 'Amuleto'], ['anello', 'Anello'],
  ['faretra', 'Faretra'], ['torcia', 'Torcia'],
  ['spada_antica', 'Spada antica'], ['piccone', 'Piccone'], ['pala', 'Pala'], ['scudo', 'Scudo di legno'], ['scudo_ferro', 'Scudo di ferro'],
  ['pozione_rossa', 'Pozione rossa'], ['pozione_rubino', 'Pozione scura'], ['pozione_verde', 'Pozione verde'], ['pozione_viola', 'Pozione viola'],
  ['pozione_blu', 'Pozione blu'], ['pozione_arancio', 'Pozione arancione'], ['pozione_cuore', 'Pozione a cuore'], ['fiala', 'Fiala'], ['boccette', 'Boccette'],
  ['bottiglia', 'Bottiglia'], ['bottiglia_scura', 'Bottiglia scura'], ['anfora', 'Anfora'], ['boccale', 'Boccale'], ['calice_oro', 'Calice d\'oro'], ['calice', 'Calice'],
  ['corda', 'Corda'], ['catena', 'Catena'], ['zaino', 'Zaino'], ['borsellino', 'Borsa'], ['sacco', 'Sacco'], ['sacco_oro', 'Sacchetto'],
  ['forziere', 'Forziere'], ['cassettina', 'Cassettina'], ['moneta', 'Moneta'], ['monete', 'Monete'],
  ['pergamena', 'Pergamena'], ['pergamena_sigillo', 'Pergamena sigillata'], ['fogli', 'Fogli'], ['libro', 'Libro'], ['libro_verde', 'Libro verde'],
  ['tomo', 'Tomo'], ['libro_aperto', 'Libro aperto'], ['chiave', 'Chiave'], ['chiave_oro', 'Chiave d\'oro'], ['candela', 'Candela'],
  ['teschio', 'Teschio'], ['pentola', 'Pentola'], ['padella', 'Padella'], ['secchio', 'Secchio'], ['carota', 'Cibo'],
];
const KEYS = new Set(GALLERIA.map(g => g[0]));
// parole del nome → immagine (vince la prima che corrisponde)
const PAROLE = [
  [/spada corta/i, 'spada_corta'], [/stocco/i, 'stocco'], [/scimitarr/i, 'scimitarra'], [/spadone/i, 'spadone'],
  [/martello da guerra/i, 'martello_guerra'], [/mazza chiodata|morning/i, 'mazza_chiodata'], [/mazzafrust/i, 'mazzafrusto'], [/\bmazza\b/i, 'mazza'],
  [/randello pesante/i, 'randello_pesante'], [/randell/i, 'randello'], [/\bbastone\b/i, 'bastone'], [/falcett/i, 'falcetto'], [/giavellott/i, 'giavellotto'],
  [/\bpicca\b/i, 'picca'], [/alabard/i, 'alabarda'], [/falcion/i, 'falcione'], [/lancia da cavaliere/i, 'lancia_cavaliere'], [/frusta/i, 'frusta'],
  [/arco corto/i, 'arco_corto'], [/balestra a mano/i, 'balestra_mano'], [/balestra pesante/i, 'balestra_pesante'], [/fionda/i, 'fionda'],
  [/cerbottana|\baghi\b/i, 'cerbottana'], [/\bdard/i, 'dardi'], [/piccone da guerra/i, 'piccone_guerra'], [/guanto chiodato|guanto d.arme/i, 'guanto_chiodato'],
  [/tridente/i, 'tridente'], [/\barco\b/i, 'arco_lungo'], [/balestr|quadrell/i, 'balestra'], [/\blancia\b/i, 'lancia'],
  [/cuoio|armatura di pelle|imbottit/i, 'armatura_cuoio'], [/giaco|maglia|anelli\b|scaglie/i, 'giaco_maglia'],
  [/piastre|corazza|mezza armatura|strisce/i, 'armatura_piastre'],
  [/bacchetta|verga/i, 'bacchetta'], [/amuleto|simbolo sacro|emblema|reliquiario|collana|medaglion/i, 'amuleto'], [/\banell/i, 'anello'],
  [/faretra|frecce/i, 'faretra'], [/torcia/i, 'torcia'],
  [/pozione di guarigione/i, 'pozione_rossa'], [/pozione.*(forza|gigante|eroismo|crescita)/i, 'pozione_arancio'],
  [/pozione.*(invisib|volo|respirare|acqua|resistenza)/i, 'pozione_blu'], [/pozione.*(amore|amicizia|charme)/i, 'pozione_cuore'],
  [/pozione|elisir|filtro/i, 'pozione_viola'], [/antitossina|veleno|tossina/i, 'pozione_verde'],
  [/acido|fuoco dell.alchimista|olio|fiala|ampolla|acqua santa|profumo/i, 'fiala'], [/inchiostro/i, 'bottiglia_scura'],
  [/otre|borraccia|bottiglia|brocca|caraffa/i, 'bottiglia'], [/boccale|tazza/i, 'boccale'], [/calice|coppa/i, 'calice_oro'],
  [/pugnal|stilett/i, 'pugnale'], [/spada|stocco|scimitarr/i, 'spada'],
  [/ascia bipenne|ascia da battaglia|ascia grande|ascia bipenne/i, 'ascia_bipenne'], [/ascia|accetta/i, 'ascia'],
  [/maglio|martello da guerra|martello grande/i, 'maglio'], [/martell/i, 'martello'], [/piccon|piede di porco/i, 'piccone'], [/\bpala\b|vanga/i, 'pala'],
  [/scudo/i, 'scudo'], [/corda|rampino/i, 'corda'], [/catena|manette/i, 'catena'],
  [/zaino/i, 'zaino'], [/borsell|\bborsa\b|sacchett/i, 'borsellino'], [/sacco/i, 'sacco'],
  [/forziere|baule|\bcassa\b/i, 'forziere'], [/scatol|cassett|custodia/i, 'cassettina'],
  [/monet|\bmo\b|pezzi d.(oro|argento|rame|platino)/i, 'monete'],
  [/pergamena/i, 'pergamena'], [/mappa|carta|foglio|fogli|lettera|documento/i, 'fogli'],
  [/tomo|grimorio|libro degli incantesimi|libro di preghiere/i, 'tomo'], [/libro|diario|manuale|registro/i, 'libro'],
  [/chiave/i, 'chiave'], [/candel/i, 'candela'], [/teschio|cranio/i, 'teschio'],
  [/pentol|calderon|kit da cucina|utensili da cucina/i, 'pentola'], [/padella/i, 'padella'], [/secchio/i, 'secchio'],
  [/razion|cibo|frutta|carota|verdur|pane\b/i, 'carota'],
];
export function autoKey(n) { const m = PAROLE.find(([re]) => re.test(String(n || ''))); return m ? m[1] : ''; }
export const keyUrl = k => (KEYS.has(k) ? DIR + k + '.webp' : '');
// indirizzo dell'immagine dell'oggetto ('' = nessuna: si usa l'icona)
export function itemImg(it) {
  if (!it) return '';
  if (it.img) return it.img;
  if (it.ik) return keyUrl(it.ik);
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
