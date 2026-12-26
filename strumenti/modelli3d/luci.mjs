// Luci da tenere in mano generate con Meshy (oggetti fissi): misura reale, origine nel punto in cui la mano le tiene,
// girate come servono (la lente e il becco della lampada in avanti, +Z), triangoli ridotti, texture piccole.
// Scrive public/modelli/luci/<id>.glb e public/modelli/luci/luci.json (dove sta la fiamma, in metri, per ogni luce).
//
// Uso:  node luci.mjs /cartella/con/i/glb/di/Meshy   (i nomi come li scarica Meshy, senza «Meshy_AI_» e la data)
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, meshopt, textureCompress, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = process.argv[2];
const OUT = path.join(ROOT, 'public/modelli/luci');
fs.mkdirSync(OUT, { recursive: true });
// id → file, misura reale (m) lungo l'asse indicato, rotazione attorno a Y (gradi), presa, fiamma, grandezza della fiamma
//   presa: 'basso' (centro della fetta a quella frazione d'altezza), 'anello' (in cima), 'maniglia' (dietro, a metà),
//          'fondo' (sotto, al centro)
//   fiamma: 'cima' (il punto più alto), 'becco' (il punto più lontano dal centro verso -X), 'dentro' (dentro il vetro,
//           a quella frazione d'altezza), 'lente' (dietro la lente, verso +X)
const LUCI = {
  torcia: ['Burnt_Torch', .55, 'y', 0, ['basso', .16], ['cima'], .24],
  lanterna: ['Rustic_Candle_Lantern', .27, 'y', 0, ['anello'], ['dentro', .33], .06],
  lente: ['Brass_Sentinel_Lantern', .22, 'y', -90, ['maniglia'], ['lente'], 0],
  lampada: ['Golden_Genie_Lamp', .17, 'x', 90, ['fondo'], ['becco'], .055],
  candela: ['Midnight_Taper', .14, 'x', 0, ['fondo'], ['cima'], .06],
};
const TRI = 6000;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const meta = {};
for (const [id, [file, mis, asse, rot, presa, fiamma, sz]] of Object.entries(LUCI)) {
  const f = path.join(SRC, file + '.glb'); if (!fs.existsSync(f)) { console.log('manca', file); continue; }
  const doc = await io.read(f), root = doc.getRoot(), scene = root.listScenes()[0];
  const b = getBounds(scene), i = asse === 'x' ? 0 : 1, k = mis / (b.max[i] - b.min[i]);
  // tutti i vertici nel sistema del file (per trovare presa e fiamma)
  const V = [];
  for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const W = n.getWorldMatrix();
    for (const pr of m.listPrimitives()) { const a = pr.getAttribute('POSITION'), v = [];
      for (let j = 0; j < a.getCount(); j++) { a.getElement(j, v); V.push([W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13], W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14]]); } } }
  const h = b.max[1] - b.min[1], w = b.max[0] - b.min[0];
  const mezzo = (pts, c) => { let lo = Infinity, hi = -Infinity; pts.forEach(p => { lo = Math.min(lo, p[c]); hi = Math.max(hi, p[c]); }); return (lo + hi) / 2; };
  const media = (pts, c) => pts.reduce((s, p) => s + p[c], 0) / Math.max(1, pts.length);
  const fetta = y => V.filter(p => Math.abs(p[1] - y) < h * .03);
  let G;
  if (presa[0] === 'basso') { const y = b.min[1] + h * presa[1], s = fetta(y); G = [mezzo(s, 0), y, mezzo(s, 2)]; }
  else if (presa[0] === 'anello') { const y = b.max[1] - h * .05, s = fetta(y); G = [mezzo(s, 0), y, mezzo(s, 2)]; }
  else if (presa[0] === 'maniglia') { const s = V.filter(p => p[0] < b.min[0] + w * .08 && Math.abs(p[1] - (b.min[1] + h * .55)) < h * .15); G = [media(s, 0), media(s, 1), media(s, 2)]; }
  else { const s = V.filter(p => p[1] < b.min[1] + h * .04); G = [mezzo(s, 0), b.min[1], mezzo(s, 2)]; }
  let F;
  if (fiamma[0] === 'cima') { const top = V.reduce((a, p) => p[1] > a[1] ? p : a), s = V.filter(p => p[1] > top[1] - h * .03); F = [media(s, 0), top[1], media(s, 2)]; }
  else if (fiamma[0] === 'becco') { const tip = V.reduce((a, p) => p[0] < a[0] ? p : a), s = V.filter(p => p[0] < tip[0] + w * .03); F = [tip[0] + w * .01, Math.max(...s.map(p => p[1])), media(s, 2)]; }
  else if (fiamma[0] === 'dentro') F = [(b.min[0] + b.max[0]) / 2, b.min[1] + h * fiamma[1], (b.min[2] + b.max[2]) / 2];
  else { const s = V.filter(p => p[0] > b.max[0] - w * .06); F = [b.max[0] - w * .25, media(s, 1), media(s, 2)]; }
  // origine nella presa, scala reale, poi la rotazione attorno a Y (la presa resta nell'origine)
  const r = rot * Math.PI / 180, q = [0, Math.sin(r / 2), 0, Math.cos(r / 2)];
  const inner = doc.createNode(id + '_m').setScale([k, k, k]).setTranslation([-G[0] * k, -G[1] * k, -G[2] * k]);
  const wrap = doc.createNode(id).setRotation(q).addChild(inner);
  scene.listChildren().forEach(n => { scene.removeChild(n); inner.addChild(n); });
  scene.addChild(wrap);
  const fx = (F[0] - G[0]) * k, fy = (F[1] - G[1]) * k, fz = (F[2] - G[2]) * k;
  const c = Math.cos(r), sn = Math.sin(r);
  meta[id] = { f: [+(fx * c + fz * sn).toFixed(4), +fy.toFixed(4), +(-fx * sn + fz * c).toFixed(4)], s: sz };
  let tri = 0; root.listMeshes().forEach(m => m.listPrimitives().forEach(p => { const ix = p.getIndices(); tri += (ix ? ix.getCount() : p.getAttribute('POSITION').getCount()) / 3; }));
  await doc.transform(prune(), dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: TRI / tri, error: .01, lockBorder: false }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, id + '.glb');
  await io.write(out, doc);
  console.log(id.padEnd(9), (fs.statSync(out).size / 1024).toFixed(0), 'KB, da', tri, 'triangoli; fiamma', meta[id].f);
}
fs.writeFileSync(path.join(OUT, 'luci.json'), JSON.stringify(meta) + '\n');
