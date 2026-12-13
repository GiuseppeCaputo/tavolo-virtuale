// Armi generate con Meshy (oggetti fissi, senza scheletro): le porta alla misura reale, mette l'origine nel punto in cui
// la mano le impugna (asse dell'arma lungo +Y, dall'impugnatura verso la punta), rimpicciolisce le texture e comprime.
//
// Uso:  node armi.mjs /cartella/con/i/glb/di/Meshy
//   i file si chiamano come li scarica Meshy (Medieval_Sword.glb, …): l'elenco qui sotto dice quale file è quale arma.
// Scrive public/modelli/armi/<id>.glb
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = process.argv[2];
const OUT = path.join(ROOT, 'public/modelli/armi');
fs.mkdirSync(OUT, { recursive: true });
// id → [file, lunghezza reale in metri (lungo l'asse più lungo), presa: frazione dell'altezza dal basso]
const ARMI = {
  spada: ['Medieval_Sword', .95, .075],
  pugnale: ['Medieval_Dagger', .42, .13],
  scimitarra: ['Curved_Scimitar', .9, .075],
  ascia: ['Battle_Axe', .75, .12],
  arco: ['Recurve_Bow', 1.25, .5],
  scudo: ['Round_Shield', .7, .5],
};
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const [id, [file, len, presa]] of Object.entries(ARMI)) {
  const f = path.join(SRC, file + '.glb'); if (!fs.existsSync(f)) { console.log('manca', file); continue; }
  const doc = await io.read(f), root = doc.getRoot(), scene = root.listScenes()[0];
  const b = getBounds(scene), h = b.max[1] - b.min[1], k = len / h;
  const gy = b.min[1] + h * presa;
  // l'asse dell'impugnatura: il centro dei vertici all'altezza della presa (non il centro del riquadro: nell'ascia la
  // lama sporge da una parte e il manico finiva 10 cm fuori dalla mano)
  const fetta = [];
  for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const W = n.getWorldMatrix();
    for (const pr of m.listPrimitives()) { const a = pr.getAttribute('POSITION'), v = [];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v);
        const y = W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13];
        if (Math.abs(y - gy) < h * .03) fetta.push([W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14]]); } } }
  const mezzo = k2 => { const xs = fetta.map(q => q[k2]); return (Math.min(...xs) + Math.max(...xs)) / 2; };
  const cx = fetta.length ? mezzo(0) : (b.min[0] + b.max[0]) / 2, cz = fetta.length ? mezzo(1) : (b.min[2] + b.max[2]) / 2;
  console.log(id.padEnd(11), 'asse spostato di', ((cx - (b.min[0] + b.max[0]) / 2) * k * 100).toFixed(1), 'cm,', ((cz - (b.min[2] + b.max[2]) / 2) * k * 100).toFixed(1), 'cm');
  const wrap = doc.createNode(id).setScale([k, k, k]).setTranslation([-cx * k, -gy * k, -cz * k]);
  scene.listChildren().forEach(n => { scene.removeChild(n); wrap.addChild(n); });
  scene.addChild(wrap);
  await doc.transform(prune(), dedup(), weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, id + '.glb');
  await io.write(out, doc);
  console.log(id.padEnd(11), (fs.statSync(out).size / 1024).toFixed(0), 'KB');
}
