// Unisce i GLB scaricati da Meshy (un file per animazione, stesso scheletro) in un solo GLB leggero per il gioco:
// prende il modello dal primo file, copia le animazioni degli altri (abbinando le ossa per nome) con i nomi del gioco,
// rimpicciolisce le texture (webp) e comprime geometria e animazioni (meshopt).
//
// Uso:  node meshy.mjs <uscita.glb> <modello.glb> Walk=<file> Death=<file> Hit=<file> Attack=<file> [Idle=<file>]
//   oppure con un solo file «animate» di Meshy che contiene già tutte le animazioni:  node meshy.mjs <uscita.glb> <file.glb>
//   (le riconosce dal nome: walk, idle, dead/death, hit, attack/slash/punch/bite, run)
//   Idle mancante → la ricavo dalla camminata: media tra passo destro e sinistro (gambe unite) + respiro e ondeggiamento.
//   Nome=<file>@<animazione>: prende quell'animazione da un altro umanoide di Meshy (stesso scheletro a 24 ossa, nomi
//   abbinati anche tra esportazioni diverse; dei movimenti tiene solo quello delle anche, riportato all'altezza di questo).
//   Es. Guardia=zombi2.glb@Combat_Stance
//   --pugni: chiude le mani a pugno e salva dove impugnano le armi (chiudiMani, in public/js/gioco/preparamodello.js)
//   --tieni: con un GLB del gioco come base (anche già compresso) tiene tutte le sue animazioni e aggiunge le nuove
//   --gambe: toglie la «membrana» che Meshy a volte lascia tra gli stivali (separaGambe, nello stesso file)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
// chiudiMani e separaGambe sono le stesse che usa il browser per i modelli caricati dai giocatori
import { chiudiMani, separaGambe } from '../../public/js/gioco/preparamodello.js';

const argv = process.argv.slice(2), TIENI = argv.includes('--tieni'), PUGNI = argv.includes('--pugni'), GAMBE = argv.includes('--gambe'), PALMO = (argv.find(a => a.startsWith('--palmo=')) || '').slice(8);
const POLLICE = (argv.find(a => a.startsWith('--pollice=')) || '').slice(10);
const [out, base, ...rest] = argv.filter(a => !a.startsWith('--'));
if (!out || !base) { console.error('Uso: node meshy.mjs uscita.glb modello.glb Walk=file ...'); process.exit(1); }
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(base), root = doc.getRoot();
const buf = root.listBuffers()[0];
const nodeByName = new Map(root.listNodes().map(n => [n.getName(), n]));
const NOMI = [['Walk', /walk/i], ['Idle', /idle/i], ['Death', /dead|death|dying/i], ['Hit', /hit|react/i], ['Attack', /attack|slash|punch|bite|combo|strike|swipe/i], ['Run', /run/i]];
const clips = Object.fromEntries(rest.map(x => x.split('=')));
const unico = Object.values(clips).every(f => f.includes('@')) && root.listAnimations().length > 1;
const via = a => { a.listSamplers().forEach(s => s.dispose()); a.listChannels().forEach(c => c.dispose()); a.dispose(); };
if (unico) {   // file unico: rinomino le animazioni che servono, tolgo le altre (e i doppioni)
  const presi = new Set();
  root.listAnimations().forEach(a => {
    const m = NOMI.find(([n, re]) => re.test(a.getName()) && !presi.has(n));
    if (m) { console.log('  +', m[0].padEnd(7), a.getName()); presi.add(m[0]); a.setName(m[0]); } else if (TIENI) console.log('  =', a.getName()); else { console.log('  -', a.getName()); via(a); }
  });
} else root.listAnimations().forEach(via);   // via le animazioni del file base (Meshy ci mette una posa di un fotogramma)

function copia(src, nome, soloPrimo = false) {
  const a = src.getRoot().listAnimations()[0];
  const anim = doc.createAnimation(nome);
  for (const ch of a.listChannels()) {
    const tgt = nodeByName.get(ch.getTargetNode()?.getName()); if (!tgt) continue;
    const s = ch.getSampler(), inp = s.getInput(), outp = s.getOutput();
    let ti = inp.getArray().slice(), to = outp.getArray().slice();
    if (soloPrimo) { const k = outp.getElementSize(); ti = new Float32Array([0, 2]); to = new Float32Array([...to.slice(0, k), ...to.slice(0, k)]); }
    const ai = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(ti)).setBuffer(buf);
    const ao = doc.createAccessor().setType(outp.getType()).setArray(new Float32Array(to)).setBuffer(buf);
    const ns = doc.createAnimationSampler().setInput(ai).setOutput(ao).setInterpolation(s.getInterpolation());
    anim.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(tgt).setTargetPath(ch.getTargetPath()).setSampler(ns));
  }
  console.log('  +', nome.padEnd(7), a.getName());
}
for (const [nome, file] of Object.entries(clips)) if (file.includes('@')) await prendi(nome, ...file.split('@')); else copia(await io.read(file), nome);
if (!unico && !clips.Idle && clips.Walk) idleDaWalk(await io.read(clips.Walk));

// un'animazione presa da un altro umanoide di Meshy: ossa abbinate per nome (mixamorig:Spine1 = Spine01)
async function prendi(nome, file, clip) {
  const NB = n => String(n).replace(/^mixamorig:?/, '').toLowerCase().replace('spine01', 'spine1').replace('spine02', 'spine2');
  const mie = new Map(root.listNodes().map(n => [NB(n.getName()), n]));
  const src = await io.read(file), a = src.getRoot().listAnimations().find(x => x.getName() === clip);
  if (!a) throw new Error(file + ': manca l\'animazione ' + clip);
  const hipsSrc = a.listChannels().find(c => NB(c.getTargetNode()?.getName()) === 'hips' && c.getTargetPath() === 'translation');
  const k = hipsSrc ? mie.get('hips').getTranslation()[1] / hipsSrc.getSampler().getOutput().getArray()[1] : 1;
  const anim = doc.createAnimation(nome);
  for (const ch of a.listChannels()) {
    const nn = NB(ch.getTargetNode()?.getName()), tgt = mie.get(nn), path = ch.getTargetPath(); if (!tgt) continue;
    if (path === 'scale' || (path === 'translation' && nn !== 'hips')) continue;   // proporzioni diverse: solo rotazioni
    const s = ch.getSampler(), to = s.getOutput().getArray().slice();
    if (path === 'translation') for (let i = 0; i < to.length; i++) to[i] *= k;
    const ai = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(s.getInput().getArray())).setBuffer(buf);
    const ao = doc.createAccessor().setType(s.getOutput().getType()).setArray(new Float32Array(to)).setBuffer(buf);
    const ns = doc.createAnimationSampler().setInput(ai).setOutput(ao).setInterpolation(s.getInterpolation());
    anim.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(tgt).setTargetPath(path).setSampler(ns));
  }
  console.log('  +', nome.padEnd(7), clip, '(da ' + file.split('/').pop() + ')');
}

// valore di un canale al tempo t (interpolazione lineare; per le rotazioni slerp)
function campiona(s, t) {
  const ti = s.getInput().getArray(), to = s.getOutput().getArray(), k = s.getOutput().getElementSize();
  let i = 0; while (i < ti.length - 1 && ti[i + 1] < t) i++;
  const j = Math.min(i + 1, ti.length - 1), u = ti[j] > ti[i] ? Math.min(1, Math.max(0, (t - ti[i]) / (ti[j] - ti[i]))) : 0;
  const a = Array.from(to.slice(i * k, i * k + k)), b = Array.from(to.slice(j * k, j * k + k));
  return k === 4 ? slerp(a, b, u) : a.map((v, n) => v + (b[n] - v) * u);
}
function slerp(a, b, u) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > .9995) { const r = a.map((v, n) => v + (b[n] - v) * u), l = Math.hypot(...r); return r.map(v => v / l); }
  const th = Math.acos(d), s0 = Math.sin((1 - u) * th) / Math.sin(th), s1 = Math.sin(u * th) / Math.sin(th);
  return a.map((v, n) => v * s0 + b[n] * s1);
}
function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
function qax(x, y, z, ang) { const s = Math.sin(ang / 2); return [x * s, y * s, z * s, Math.cos(ang / 2)]; }
function idleDaWalk(src) {
  const a = src.getRoot().listAnimations()[0], D = 3, N = 31;
  const T = Math.max(...a.listSamplers().map(s => s.getInput().getMax([])[0]));
  const anim = doc.createAnimation('Idle');
  // ossa che respirano / ondeggiano (nomi dello scheletro di Meshy)
  const RESP = { Spine: .025, Spine01: .03, Spine02: .03, neck: .02, Head: .015 }, BRACCIA = { LeftArm: 1, RightArm: -1 };
  for (const ch of a.listChannels()) {
    const tgt = nodeByName.get(ch.getTargetNode()?.getName()); if (!tgt) continue;
    const s = ch.getSampler(), path = ch.getTargetPath(), k = s.getOutput().getElementSize();
    const p0 = campiona(s, 0), p1 = campiona(s, T / 2);
    const base = k === 4 ? slerp(p0, p1, .5) : p0.map((v, n) => (v + p1[n]) / 2);
    const times = new Float32Array(N), vals = new Float32Array(N * k), nome = tgt.getName();
    for (let f = 0; f < N; f++) {
      const t = f / (N - 1) * D, w = Math.sin(t / D * Math.PI * 2);
      let v = base;
      if (path === 'rotation' && RESP[nome]) v = qmul(base, qax(1, 0, 0, RESP[nome] * w));
      if (path === 'rotation' && BRACCIA[nome]) v = qmul(base, qax(0, 0, 1, .03 * BRACCIA[nome] * w));
      if (path === 'rotation' && nome === 'Hips') v = qmul(base, qax(0, 1, 0, .02 * Math.sin(t / D * Math.PI * 2 + 1)));
      times[f] = t; vals.set(v, f * k);
    }
    const ai = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buf);
    const ao = doc.createAccessor().setType(s.getOutput().getType()).setArray(vals).setBuffer(buf);
    const ns = doc.createAnimationSampler().setInput(ai).setOutput(ao).setInterpolation('LINEAR');
    anim.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(tgt).setTargetPath(path).setSampler(ns));
  }
  console.log('  + Idle    (dalla camminata, con respiro)');
}

if (PUGNI) chiudiMani(doc, { palmo: PALMO, pollice: POLLICE }, m => console.log('  ' + m));
await doc.transform(
  resample({ tolerance: 1e-4 }), prune(), dedup(), weld(),
  // con --tieni le texture sono già quelle del gioco (webp): ricomprimerle le peggiorerebbe e basta
  ...(TIENI ? [] : [textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 })]),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
if (GAMBE) separaGambe(doc, m => console.log('  ' + m));
await io.write(out, doc);
console.log(out, (fs.statSync(out).size / 1024).toFixed(0), 'KB');
