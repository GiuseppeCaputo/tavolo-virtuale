// Prepara i modelli 3D per il sito: li scala in metri, li appoggia a terra al centro, rimpicciolisce le texture
// (512 px, formato webp, condivise tra i modelli) e scrive il catalogo per il gioco e per il server.
//
// Uso (da questa cartella, dopo «npm install»):
//   node costruisci.mjs /percorso/del/deposito/modelli-3d
// Scrive:
//   public/modelli/<id>.gltf + .bin        un modello per oggetto (geometria compressa con meshopt)
//   public/modelli/tex/*.webp              texture condivise (il browser le scarica una volta sola)
//   public/js/gioco/catalogo3d.js          catalogo per il gioco (nomi, categorie, ingombri, altezze)
//   functions/catalogo3d.js                ingombri per il controllo dei movimenti sul server
// Le icone viste dall'alto per il 2D le fa icone.mjs (serve un browser).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup, getBounds, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCELTA, SOSTITUTI } from './scelta.mjs';
import { creaModelli } from './creati.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(QUI, '../..');
const SRC = process.argv[2];
if (!SRC) { console.error('Uso: node costruisci.mjs /percorso/modelli-3d'); process.exit(1); }
const DIR = { fp: 'fantasy-props-pro', sn: 'stylized-nature', cr: 'creati' };
const TEXPACK = { cr: 'fp' };            // i modelli fatti da noi usano le texture di Fantasy Props: stessi file
await creaModelli(SRC);
const OUT = path.join(ROOT, 'public/modelli');
fs.mkdirSync(path.join(OUT, 'tex'), { recursive: true });

export const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const r2 = v => Math.round(v * 100) / 100;
const cat = [], seen = new Set();

for (const [file, pack, categoria, nome, op] of SCELTA) {
  const id = slug(nome);
  if (seen.has(id)) throw new Error('nome doppio: ' + nome);
  seen.add(id);
  const doc = await io.read(path.join(SRC, DIR[pack], file + '.gltf'));
  const root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
  if (op.steso) {   // oggetto lungo (spada, attrezzo): lo sdraia, la punta verso -z
    const g = doc.createNode('steso').setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    scene.listChildren().forEach(n => { scene.removeChild(n); g.addChild(n); });
    scene.addChild(g);
  }
  // misura originale → scala voluta
  const b0 = getBounds(scene), sz = [0, 1, 2].map(i => b0.max[i] - b0.min[i]);
  const s = op.h ? op.h / sz[1] : op.w ? op.w / Math.max(sz[0], sz[2]) : 1;
  // nuovo nodo radice: scala, centro in x/z, base a terra (più l'altezza da terra per gli oggetti appesi)
  // nocentro: il modello resta dov'è in x/z (pezzi componibili, allineati alla casella e non al loro ingombro)
  const cx = op.nocentro ? 0 : b0.min[0] + sz[0] / 2, cz = op.nocentro ? 0 : b0.min[2] + sz[2] / 2;
  const radice = doc.createNode('radice').setScale([s, s, s])
    .setTranslation([-cx * s, -b0.min[1] * s + (op.y || 0), -cz * s]);
  scene.listChildren().forEach(n => { scene.removeChild(n); radice.addChild(n); });
  scene.addChild(radice);
  // texture: 512 px webp, nomi condivisi tra i modelli dello stesso pacchetto
  await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));   // geometria compressa (il gioco la apre con MeshoptDecoder)
  root.listTextures().forEach(t => {
    const base = path.basename(t.getURI() || t.getName() || 'tex', path.extname(t.getURI() || '')).replace(/[^A-Za-z0-9_-]/g, '_');
    t.setURI('tex/' + (TEXPACK[pack] || pack) + '_' + base + '.webp');
  });
  root.listBuffers().forEach(bu => bu.setURI(id + '.bin'));
  await io.write(path.join(OUT, id + '.gltf'), doc);
  let W = sz[0] * s, D = sz[2] * s; const H = sz[1] * s;
  if (op.nocentro) { W = 2 * Math.max(-b0.min[0], b0.max[0]) * s; D = 2 * Math.max(-b0.min[2], b0.max[2]) * s; }   // icona centrata sull'origine
  cat.push({
    id, nome, cat: categoria,
    foot: op.foot ? op.foot.map(r2) : [r2(Math.max(W, .2)), r2(Math.max(D, .2))],
    vis: [r2(W), r2(D)], h: r2(H + (op.y || 0)),
    tonda: op.tonda ? 1 : 0, fronte: op.fronte ? 1 : 0, pass: op.pass ? 1 : 0, sopra: op.sopra ? 1 : 0, y: op.y || 0,
    muro: op.muro || (op.y && op.fronte) ? 1 : 0, fine: op.fine ? 1 : 0,
  });
  console.log(id.padEnd(26), [W, H, D].map(v => v.toFixed(2)).join(' × '), 'm');
}

const intest = '// Catalogo dei modelli 3D: FILE GENERATO da strumenti/modelli3d/costruisci.mjs, non modificarlo a mano.\n' +
  '// foot = ingombro a terra [x, z] in metri · vis = misura vista dall\'alto · h = altezza · pass = non blocca il passaggio\n' +
  '// sopra = oggetto piccolo che sale sui mobili · y = altezza da terra (oggetti appesi) · muro = si attacca al muro · fine = aggancio a un quarto di casella\n';
fs.writeFileSync(path.join(ROOT, 'public/js/gioco/catalogo3d.js'), intest +
  'export const MODELLI = [\n' + cat.map(c => '  ' + JSON.stringify(c)).join(',\n') + ',\n];\n' +
  '// vecchi oggetti fatti a mano sostituiti da un modello\nexport const SOSTITUTI = ' + JSON.stringify(SOSTITUTI) + ';\n');
fs.writeFileSync(path.join(ROOT, 'functions/catalogo3d.js'), '// Ingombri dei modelli 3D [x, z in metri, forma, non blocca]: FILE GENERATO da strumenti/modelli3d/costruisci.mjs\n' +
  'export const FOOT3D = ' + JSON.stringify(Object.fromEntries(cat.map(c => [c.id, [c.foot[0], c.foot[1], c.tonda ? 'c' : 'r', c.pass]]))) + ';\n');
// pesi
const tot = fs.readdirSync(OUT, { recursive: true }).map(f => path.join(OUT, f)).filter(f => fs.statSync(f).isFile()).reduce((a, f) => a + fs.statSync(f).size, 0);
console.log(cat.length + ' modelli, ' + (tot / 1048576).toFixed(1) + ' MB in public/modelli');
