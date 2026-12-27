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
//   Nome=file.glb@animazione#v1.5#fermo: 1,5 volte più veloce, senza spostarsi; #da2: dal secondo 2; #terra: girata
//   sopra un letto o un rialzo, riportata sul pavimento (anche da Mixamo: FBX convertito in GLB con FBX2glTF)
//   --via=A,B: toglie quelle animazioni dal file base (con --tieni, per sostituirne una)
//   --gambe: toglie la «membrana» che Meshy a volte lascia tra gli stivali (separaGambe, nello stesso file)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
// solo la matematica (matrici e quaternioni) per riportare le animazioni da uno scheletro all'altro
import * as THREE from '../../tests/node_modules/three/build/three.module.js';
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
// --via=A,B: toglie quelle animazioni dal file base (con --tieni: per sostituirne una vecchia)
const VIA = (argv.find(x => x.startsWith('--via=')) || '').slice(6).split(',').filter(Boolean);
root.listAnimations().forEach(x => { if (VIA.includes(x.getName())) { console.log('  -', x.getName()); via(x); } });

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
// modificatori dopo l'animazione: #v1.5 = 1,5 volte più veloce; #fermo = senza spostamento in avanti/di lato (le anche
// restano sulla loro verticale: chi lancia non esce dalla sua casella)
for (const [nome, spec] of Object.entries(clips)) {
  const [file, ...mod] = spec.split('#'), opz = { v: 1, fermo: mod.includes('fermo'), terra: mod.includes('terra') };
  mod.forEach(m => { if (/^v[\d.]+$/.test(m)) opz.v = parseFloat(m.slice(1)); if (/^da[\d.]+$/.test(m)) opz.da = parseFloat(m.slice(2)); });
  if (file.includes('@')) { const [f, c, t] = file.split('@'); await prendi(nome, f, c, t, opz); } else copia(await io.read(file), nome);
}
if (!unico && !clips.Idle && clips.Walk) idleDaWalk(await io.read(clips.Walk));

// un'animazione presa da un altro umanoide (Meshy o Mixamo): ossa abbinate per nome (mixamorig:Spine1 = Spine01).
// Riportata nello spazio del mondo: per ogni osso la rotazione rispetto alla sua posa di riposo, applicata alla posa
// di riposo del mio (così funziona anche se i due scheletri hanno ossa orientate diversamente, come Mixamo e Meshy);
// dello spostamento solo quello delle anche, in proporzione all'altezza.
// Con un tempo (Nome=file@animazione@secondi) non l'animazione ma la posa di quell'istante, ferma con il respiro
// (Guardia2M: la posa di partenza di un attacco a due mani, con le mani già unite sul manico)
async function prendi(nome, file, clip, tPosa, opz = {}) {
  const NB = n => String(n).replace(/^mixamorig:?/, '').toLowerCase().replace('spine01', 'spine1').replace('spine02', 'spine2');
  const src = await io.read(file), a = src.getRoot().listAnimations().find(x => x.getName() === clip);
  if (!a) throw new Error(file + ': manca l\'animazione ' + clip);
  const grafo = r => {   // nodi con genitore e posa di riposo
    const L = r.listNodes(), par = new Map();
    L.forEach(n => n.listChildren().forEach(c => par.set(c, n)));
    return { L, par, byNb: new Map(L.map(n => [NB(n.getName()), n])) };
  };
  const GS = grafo(src.getRoot()), GT = grafo(root);
  const canali = new Map();   // nodo sorgente -> { rotation, translation }
  a.listChannels().forEach(ch => { const n = ch.getTargetNode(); if (!n) return; if (!canali.has(n)) canali.set(n, {}); canali.get(n)[ch.getTargetPath()] = ch.getSampler(); });
  const M = (n, rot, pos) => new THREE.Matrix4().compose(new THREE.Vector3(...(pos || n.getTranslation())), new THREE.Quaternion(...(rot || n.getRotation())), new THREE.Vector3(...n.getScale()));
  // matrici del mondo (memo) con le rotazioni/posizioni locali date da loc(n) -> [rot, pos] o null (riposo)
  function mondo(G, loc) {
    const W = new Map();
    const w = n => { if (W.has(n)) return W.get(n); const l = loc ? loc(n) : null, m = M(n, l && l[0], l && l[1]), p = G.par.get(n); const r = p ? w(p).clone().multiply(m) : m; W.set(n, r); return r; };
    G.L.forEach(w); return W;
  }
  const qW = m => { const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); m.decompose(p, q, s); return q; };
  const pW = m => new THREE.Vector3().setFromMatrixPosition(m);
  const RS = mondo(GS), RT = mondo(GT);
  // il riposo vero della sorgente è la posa del legame della pelle (inverseBindMatrices), non la posa dei nodi nel file:
  // un FBX convertito ha i nodi già nella posa dell'animazione (con una guardia quasi ferma non si muoveva più niente)
  for (const sk of src.getRoot().listSkins()) {
    const ibm = sk.getInverseBindMatrices(); if (!ibm) continue;
    const mesh = GS.L.find(n => n.getSkin() === sk), mw = mesh ? RS.get(mesh) : new THREE.Matrix4();
    sk.listJoints().forEach((j, i) => RS.set(j, mw.clone().multiply(new THREE.Matrix4().fromArray(ibm.getElement(i, [])).invert())));
  }
  const coppie = [...GT.byNb].filter(([k]) => GS.byNb.has(k) && canali.has(GS.byNb.get(k))).map(([k, t]) => [k, t, GS.byNb.get(k)]);
  const hipsS = GS.byNb.get('hips'), hipsT = GT.byNb.get('hips');
  const k = hipsS && hipsT ? pW(RT.get(hipsT)).y / Math.max(1e-6, pW(RS.get(hipsS)).y) : 1;
  const posa = t => {   // rotazioni locali (e posizione delle anche) del mio scheletro al tempo t
    const WS = mondo(GS, n => { const c = canali.get(n); return c ? [c.rotation ? campiona(c.rotation, t) : null, c.translation ? campiona(c.translation, t) : null] : null; });
    const out = new Map(), WT = new Map();
    const w = n => {
      if (WT.has(n)) return WT.get(n);
      const p = GT.par.get(n), pm = p ? w(p) : new THREE.Matrix4(), cp = coppie.find(c => c[1] === n);
      let m;
      if (cp) {
        const s = cp[2], d = qW(WS.get(s)).multiply(qW(RS.get(s)).invert());       // rotazione rispetto al riposo (mondo)
        const qw = d.multiply(qW(RT.get(n)));                                          // applicata al mio riposo
        const ql = qW(pm).invert().multiply(qw);
        let pos = n.getTranslation();
        if (n === hipsT) {   // anche: spostamento del mondo in proporzione, riportato nel genitore
          const dw = pW(WS.get(s)).sub(pW(RS.get(s))).multiplyScalar(k);
          if (opz.fermo) { dw.x = 0; dw.z = 0; }
          if (opz.terraY) dw.y -= opz.terraY * k;   // #terra: girata sopra un letto, riportata sul pavimento
          const pw = pW(RT.get(n)).add(dw);
          pos = pw.applyMatrix4(pm.clone().invert()).toArray();
        }
        out.set(n, [ql.toArray(), pos]);
        m = pm.clone().multiply(M(n, ql.toArray(), pos));
      } else m = pm.clone().multiply(M(n));
      WT.set(n, m); return m;
    };
    GT.L.forEach(w); return out;
  };
  const dur = Math.max(...a.listSamplers().map(x => { const t = x.getInput().getArray(); return t[t.length - 1]; }));
  const da = Math.min(opz.da || 0, dur - .1);   // #da2.5: comincia da quel secondo (via l'inizio in piedi)
  if (opz.terra) {                              // l'osso più basso all'inizio: quanto è sollevata dal pavimento
    const W0 = mondo(GS, n => { const c = canali.get(n); return c ? [c.rotation ? campiona(c.rotation, da) : null, c.translation ? campiona(c.translation, da) : null] : null; });
    opz.terraY = Math.min(...coppie.map(c => pW(W0.get(c[2])).y)) - .04;
  }
  const RESP = { spine: .02, spine1: .025, spine2: .025, neck: .015, head: .01 };
  let tempi, pose;
  if (tPosa !== undefined) {
    const p0 = posa(Number(tPosa)), N = 31, D = 3; tempi = []; pose = [];
    for (let f = 0; f < N; f++) {
      const t = f / (N - 1) * D, wv = Math.sin(t / D * Math.PI * 2), p = new Map();
      p0.forEach(([r, ps], n) => { const nn = NB(n.getName()); p.set(n, [RESP[nn] ? qmul(r, qax(1, 0, 0, RESP[nn] * wv)) : r, ps]); });
      tempi.push(t); pose.push(p);
    }
  } else {
    const N = Math.max(2, Math.round((dur - da) * 30) + 1); tempi = []; pose = [];
    for (let f = 0; f < N; f++) { const t = da + (dur - da) * f / (N - 1); tempi.push((t - da) / (opz.v || 1)); pose.push(posa(t)); }
  }
  const anim = doc.createAnimation(nome), ai = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(tempi)).setBuffer(buf);
  for (const [, n] of coppie) {
    const rv = new Float32Array(tempi.length * 4); pose.forEach((p, f) => rv.set(p.get(n)[0], f * 4));
    const ao = doc.createAccessor().setType('VEC4').setArray(rv).setBuffer(buf), ns = doc.createAnimationSampler().setInput(ai).setOutput(ao).setInterpolation('LINEAR');
    anim.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(n).setTargetPath('rotation').setSampler(ns));
    if (n === hipsT) {
      const tv = new Float32Array(tempi.length * 3); pose.forEach((p, f) => tv.set(p.get(n)[1], f * 3));
      const at = doc.createAccessor().setType('VEC3').setArray(tv).setBuffer(buf), nt = doc.createAnimationSampler().setInput(ai).setOutput(at).setInterpolation('LINEAR');
      anim.addSampler(nt).addChannel(doc.createAnimationChannel().setTargetNode(n).setTargetPath('translation').setSampler(nt));
    }
  }
  console.log('  +', nome.padEnd(7), clip + (tPosa !== undefined ? ' (posa a ' + tPosa + ' s)' : ''), '(da ' + file.split('/').pop() + ', ' + coppie.length + ' ossa)');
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
