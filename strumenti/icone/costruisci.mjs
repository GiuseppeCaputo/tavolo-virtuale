// Costruisce public/js/icone.js: le icone dell'app, tutte nello stesso stile (silhouette piena, 512×512).
// Quasi tutte vengono da Game-icons.net (https://game-icons.net, licenza CC BY 3.0: autori nei crediti dell'app);
// le poche che mancano (gomma, forme geometriche, sussurro…) sono disegnate qui sotto con forme semplici e piene.
// Uso: cd strumenti/icone && npm i && node costruisci.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const qui = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(qui, 'node_modules/@iconify-json/game-icons/icons.json'), 'utf8')).icons;

// nome nell'app → icona di Game-icons
const DA_GAME = {
  passi: 'footsteps', terreno: 'swamp', cintura: 'belt', mischia: 'broadsword', distanza: 'pocket-bow', munizioni: 'arrow-cluster', elmo: 'visored-helm', mantello: 'cape', armatura: 'breastplate', guanti: 'gauntlet', stivali: 'leather-boot', collana: 'gem-pendant', anello: 'diamond-ring',
  dadi: 'dice-twenty-faces-twenty', chat: 'talk', pedine: 'chess-pawn', diario: 'open-book', note: 'quill-ink',
  mappa: 'treasure-map', bestiario: 'dragon-head', musica: 'musical-notes', impostazioni: 'cog', combattimento: 'crossed-swords',
  scheda: 'scroll-unfurled', vista3d: 'cube', sposta: 'hand', righello: 'measure-tape', disegno: 'quill', muro: 'stone-wall',
  porta: 'wooden-door', finestra: 'window', segreta: 'secret-door', nebbia: 'fog', rivela: 'sun', copri: 'moon',
  luce: 'light-bulb', visibile: 'eyeball', nascosto: 'sight-disabled', lucchetto: 'padlock', sblocca: 'padlock-open',
  annulla: 'anticlockwise-rotation', ripeti: 'clockwise-rotation', volume: 'speaker', muto: 'speaker-off', ambiente: 'heavy-rain',
  inonda: 'megaphone', scena: 'film-strip', animazioni: 'sparkles', immagine: 'mona-lisa', master: 'crown', seleziona: 'select',
  ping: 'position-marker', cerca: 'magnifying-glass', barre: 'histogram', aspetto: 'palette', nomi: 'price-tag',
  costruisci: 'claw-hammer', oggetti: 'amphora', telecamera: 'video-camera', chiudi: 'cancel', ok: 'check-mark',
  cestino: 'trash-can', modifica: 'pencil', collega: 'paper-clip', morto: 'death-skull', gruppo: 'linked-rings',
  scuro: 'night-sky', chiaro: 'sun', auto: 'sun-cloud', fuoco: 'fire', fulmine: 'lightning-arc', veleno: 'poison-bottle',
  ghiaccio: 'snowflake-1', magia: 'crystal-ball', ragnatela: 'spider-web', pozione: 'potion-ball', catene: 'manacles',
  benda: 'bandage-roll', esplosione: 'explosion-rays', forbici: 'scissors', clessidra: 'hourglass', scudo: 'shield',
  cura: 'heart-plus', cartella: 'open-folder', copia: 'papers', candela: 'candle-flame', cubo: 'cube', cilindro: 'barrel',
  sfera: 'stone-sphere', emanazione: 'laser-burst', teschio: 'death-skull', tastiera: 'keyboard', chiave: 'key',
  rovine: 'castle-ruins', orrori: 'tentacles-skull',
  // condizioni
  accecato: 'blindfold', affascinato: 'charm', afferrato: 'grab', avvelenato: 'poison-bottle', incapacitato: 'broken-heart',
  invisibile: 'invisible', paralizzato: 'frozen-body', pietrificato: 'stone-bust', prono: 'falling', spaventato: 'terror',
  stordito: 'knockout', svenuto: 'sleepy', trattenuto: 'spider-web', esausto: 'tired-eye', concentrazione: 'brain', scurovisione: 'night-vision',
  // categorie degli oggetti di scena
  piante: 'oak', pietre: 'stone-pile', mobili: 'wooden-chair', contenitori: 'wooden-crate', statue: 'stone-bust', luci: 'candle-flame',
  esterni: 'shop', armi: 'battle-axe', libri: 'book-cover', tesori: 'coins',
};

// disegnate qui (stesso stile: forme piene, bordi morbidi, 512×512)
const P = d => `<path fill="currentColor" d="${d}"/>`;
const NOSTRE = {
  gomma: P('M300 72l140 140c12 12 12 32 0 44L268 428h148v36H180c-8 0-16-3-22-9L72 369c-12-12-12-32 0-44L256 72c12-12 32-12 44 0zM114 347l64 64c4 4 9 6 14 6h40l60-60-120-120z'),
  cono: P('M256 40L56 456c80 28 320 28 400 0zM256 122l132 296c-70 12-194 12-264 0z'),
  linea: P('M64 216h384a16 16 0 0 1 16 16v48a16 16 0 0 1-16 16H64a16 16 0 0 1-16-16v-48a16 16 0 0 1 16-16z'),
  sussurro: P('M256 64C141 64 48 138 48 230c0 50 28 95 72 125l-24 85 98-50c20 4 41 6 62 6 115 0 208-74 208-166S371 64 256 64zm-96 140a26 26 0 1 1 0 52 26 26 0 0 1 0-52zm96 0a26 26 0 1 1 0 52 26 26 0 0 1 0-52zm96 0a26 26 0 1 1 0 52 26 26 0 0 1 0-52z'),
  piu: P('M224 72h64v152h152v64H288v152h-64V288H72v-64h152z'),
  assordato: (G['human-ear'] ? G['human-ear'].body : '') + P('M78 50l384 384-28 28L50 78z'),
};

const out = {};
for (const [k, g] of Object.entries(DA_GAME)) { if (!G[g]) throw new Error('manca su Game-icons: ' + g); out[k] = G[g].body; }
Object.assign(out, NOSTRE);
const js = `// FILE GENERATO da strumenti/icone/costruisci.mjs: non modificarlo a mano.
// Icone dell'app (silhouette piena): Game-icons.net, CC BY 3.0 (https://game-icons.net, autori: Lorc, Delapouite e altri),
// più poche disegnate per il Tavolo virtuale (${Object.keys(NOSTRE).join(', ')}).
// Uso: <i class="ic" data-ic="nome"></i> nell'HTML (si riempie da solo), oppure ic('nome') nelle stringhe.
export const ICONE = ${JSON.stringify(out)};
export const ic = (n, cls) => '<i class="ic' + (cls ? ' ' + cls : '') + '" data-ic="' + n + '"><svg viewBox="0 0 512 512" aria-hidden="true">' + (ICONE[n] || '') + '</svg></i>';
const fill = el => { if (!el.firstChild && ICONE[el.dataset.ic]) el.innerHTML = '<svg viewBox="0 0 512 512" aria-hidden="true">' + ICONE[el.dataset.ic] + '</svg>'; };
// i tracciati di un'icona (per disegnarla su un canvas, per esempio in 3D)
export const iconPaths = n => [...(ICONE[n] || '').matchAll(/ d="([^"]+)"/g)].map(m => m[1]);
// icona dentro un disegno SVG (mappa 2D): centrata in (x, y), larga «size»
export function svgIcon(parent, n, x, y, size) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('x', x - size / 2); s.setAttribute('y', y - size / 2); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('viewBox', '0 0 512 512'); s.setAttribute('class', 'svgIc'); s.innerHTML = ICONE[n] || '';
  parent.appendChild(s); return s;
}
export function iconsIn(root) { (root || document).querySelectorAll('i.ic[data-ic]').forEach(fill); }
// riempie le icone dell'HTML e quelle aggiunte dopo (pannelli, menu, finestre)
if (typeof document !== 'undefined') {
  iconsIn(document);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType !== 1) return;
    if (n.matches('i.ic[data-ic]')) fill(n); else if (n.querySelector) iconsIn(n);
  }))).observe(document.documentElement, { childList: true, subtree: true });
}
`;
writeFileSync(join(qui, '../../public/js/icone.js'), js);
console.log('icone:', Object.keys(out).length, '·', Math.round(js.length / 1024), 'KB');
