// Prepara le creature animate per la vista 3D (campione): da ogni modello tiene solo le animazioni che servono
// (Idle = ferma, Walk = cammina, Death = a terra, Hit = colpita), le rinomina, toglie armi e pezzi in più,
// rimpicciolisce le texture e comprime geometria e animazioni (meshopt).
//
// Uso (da questa cartella):  node creature.mjs /percorso/dei/pacchetti
//   la cartella deve contenere: quaternius-monsters/ (Ultimate Monsters), quaternius-animals/ (Wolf.glb, Spider.glb),
//   kaykit/ (KayKit Skeletons e KayKit Adventurers). Tutti CC0.
// Scrive public/modelli/creature/<id>.glb. L'elenco per il gioco (nomi, altezze) è in public/js/gioco/creature3d.js.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(QUI, '../..');
const SRC = process.argv[2];
if (!SRC) { console.error('Uso: node creature.mjs /percorso/dei/pacchetti'); process.exit(1); }
const OUT = path.join(ROOT, 'public/modelli/creature');
fs.mkdirSync(OUT, { recursive: true });

const KK = { Idle: 'Idle', Walk: 'Walking_A', Death: 'Death_A', Hit: 'Hit_A' };
const KKS = { Idle: 'Idle', Walk: 'Walking_D_Skeletons', Death: 'Death_C_Skeletons', Hit: 'Hit_A' };
const QM = { Idle: 'Idle', Walk: 'Walk', Death: 'Death', Hit: 'HitReact' };
// id → [file, animazioni, pezzi da togliere]
const LISTA = {
  drago:     ['quaternius-monsters/Dragon_Evolved.gltf', { Idle: 'Flying_Idle', Walk: 'Fast_Flying', Death: 'Death', Hit: 'HitReact' }],
  orco:      ['quaternius-monsters/Orc.gltf', QM],
  demone:    ['quaternius-monsters/Demon.gltf', QM],
  lupo:      ['quaternius-animals/Wolf.glb', { Idle: 'AnimalArmature|Idle', Walk: 'AnimalArmature|Walk', Death: 'AnimalArmature|Death', Hit: 'AnimalArmature|Idle_HitReact_Left' }],
  ragno:     ['quaternius-animals/Spider.glb', { Idle: 'SpiderArmature|Spider_Idle', Walk: 'SpiderArmature|Spider_Walk', Death: 'SpiderArmature|Spider_Death' }],
  scheletro: ['kaykit/KayKit Skeletons/characters/Skeleton_Warrior.glb', KKS],
  scheletro_mago: ['kaykit/KayKit Skeletons/characters/Skeleton_Mage.glb', KKS],
  guerriero: ['kaykit/KayKit Adventurers/Characters/Knight.glb', KK, ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Spike_Shield', '2H_Sword']],
  barbaro:   ['kaykit/KayKit Adventurers/Characters/Barbarian.glb', KK, ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '2H_Axe', 'Mug']],
  mago:      ['kaykit/KayKit Adventurers/Characters/Mage.glb', KK, ['Spellbook', 'Spellbook_open', '1H_Wand']],
  ladro:     ['kaykit/KayKit Adventurers/Characters/Rogue_Hooded.glb', KK, ['1H_Crossbow', '2H_Crossbow', 'Throwable']],
};

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const solo = process.argv.slice(3);
for (const [id, [file, clips, via = []]] of Object.entries(LISTA)) {
  if (solo.length && !solo.includes(id)) continue;
  const doc = await io.read(path.join(SRC, file)), root = doc.getRoot();
  const keep = new Map(Object.entries(clips).map(([nuovo, vecchio]) => [vecchio, nuovo]));
  root.listAnimations().forEach(a => { if (keep.has(a.getName())) a.setName(keep.get(a.getName())); else { a.listSamplers().forEach(x => x.dispose()); a.listChannels().forEach(x => x.dispose()); a.dispose(); } });   // senza i campionatori i dati restano
  const mancano = Object.keys(clips).filter(n => !root.listAnimations().some(a => a.getName() === n));
  if (mancano.length) throw new Error(id + ': animazioni mancanti ' + mancano.join(', '));
  root.listNodes().forEach(n => { if (via.includes(n.getName())) n.dispose(); });
  await doc.transform(resample({ tolerance: 1e-4 }), prune(), dedup(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [256, 256], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, id + '.glb');
  await io.write(out, doc);
  console.log(id.padEnd(15), (fs.statSync(out).size / 1024).toFixed(0).padStart(5), 'KB');
}
