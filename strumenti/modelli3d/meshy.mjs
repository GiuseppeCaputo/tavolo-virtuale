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
//   --pugni: chiude le mani a pugno e salva dove impugnano le armi (vedi chiudiMani in fondo)
//   --gambe: toglie la «membrana» che Meshy a volte lascia tra gli stivali (vedi separaGambe in fondo)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const argv = process.argv.slice(2), PUGNI = argv.includes('--pugni'), GAMBE = argv.includes('--gambe'), PALMO = (argv.find(a => a.startsWith('--palmo=')) || '').slice(8);
const POLLICE = (argv.find(a => a.startsWith('--pollice=')) || '').slice(10);
const [out, base, ...rest] = argv.filter(a => !a.startsWith('--'));
if (!out || !base) { console.error('Uso: node meshy.mjs uscita.glb modello.glb Walk=file ...'); process.exit(1); }
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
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
    if (m) { console.log('  +', m[0].padEnd(7), a.getName()); presi.add(m[0]); a.setName(m[0]); } else { console.log('  -', a.getName()); via(a); }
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

if (PUGNI) chiudiMani();
await doc.transform(
  resample({ tolerance: 1e-4 }), prune(), dedup(), weld(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
if (GAMBE) separaGambe();
await io.write(out, doc);
console.log(out, (fs.statSync(out).size / 1024).toFixed(0), 'KB');

// --pugni: i modelli di Meshy non hanno ossa delle dita e nascono con la mano aperta (posa a T, palmi in giù).
// Piego i punti delle dita verso il palmo attorno a un asse (come un pugno) e salvo, nello spazio dell'osso della
// mano, il centro del pugno e la direzione dell'impugnatura (verso il pollice) per infilarci un'arma (extras.pugni)
function chiudiMani() {
  const sk = root.listSkins()[0], J = sk.listJoints(), IBM = sk.getInverseBindMatrices();
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const P = prim.getAttribute('POSITION'), JO = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
  const N = prim.getAttribute('NORMAL');
  const inv = m => { const [a,b,c,,d,e,f,,g,h,i,,x,y,z] = m;   // inversa di una matrice affine (colonne)
    const A = e*i-f*h, B = -(d*i-f*g), C = d*h-e*g, det = a*A + b*B + c*C;
    const r = [A, -(b*i-c*h), b*f-c*e, B, a*i-c*g, -(a*f-c*d), C, -(a*h-b*g), a*e-b*d].map(v => v / det);
    const t = [-(r[0]*x + r[3]*y + r[6]*z), -(r[1]*x + r[4]*y + r[7]*z), -(r[2]*x + r[5]*y + r[8]*z)];
    return [r[0],r[1],r[2],0, r[3],r[4],r[5],0, r[6],r[7],r[8],0, t[0],t[1],t[2],1]; };
  const mulP = (m, v) => [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12], m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13], m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]];
  const mulD = (m, v) => [m[0]*v[0]+m[4]*v[1]+m[8]*v[2], m[1]*v[0]+m[5]*v[1]+m[9]*v[2], m[2]*v[0]+m[6]*v[1]+m[10]*v[2]];
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const nrm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const add = (...vs) => vs.reduce((s, v) => s.map((x, i) => x + v[i]));
  const mul = (v, k) => v.map(x => x * k);
  const out = {};
  for (const lato of ['Right', 'Left']) {
    const hi = J.findIndex(j => new RegExp(lato + 'Hand$').test(j.getName())); if (hi < 0) continue;
    const ibm = IBM.getElement(hi, []), bind = inv(ibm), wrist = [bind[12], bind[13], bind[14]];
    const ids = [], jj = [], ww = [], v = [];
    for (let i = 0; i < P.getCount(); i++) { JO.getElement(i, jj); W.getElement(i, ww);
      let w = 0; for (let k = 0; k < 4; k++) if (jj[k] === hi) w += ww[k];
      if (w > .5) ids.push(i); }
    const pts = ids.map(i => P.getElement(i, []));
    const cen = mul(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
    const f = nrm(sub(cen, wrist));                               // verso le dita
    // verso il palmo: l'asse più «sottile» della mano (PCA), con il verso scelto da --palmo (giù di base)
    const cov = [[0,0,0],[0,0,0],[0,0,0]];
    pts.forEach(p => { const q = sub(p, cen); const qq = sub(q, mul(f, dot(q, f))); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += qq[a] * qq[b]; });
    let ax = [1, 0, 0].map((_, k) => [0, 0, 0].map((__, j) => j === k ? 1 : 0)), best = null;
    // potenza inversa approssimata: provo le direzioni perpendicolari a f e tengo quella di varianza minima
    for (let a = 0; a < 180; a += 3) { const t = a * Math.PI / 180; const u0 = nrm(cross(f, Math.abs(f[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), u1 = cross(f, u0);
      const d = add(mul(u0, Math.cos(t)), mul(u1, Math.sin(t))); const v = [0,1,2].reduce((s, i) => s + d[i] * [0,1,2].reduce((s2, j) => s2 + cov[i][j] * d[j], 0), 0);
      if (!best || v < best.v) best = { v, d }; }
    let n = best.d; const PAL = { giu: [0, -1, 0], su: [0, 1, 0], avanti: [0, 0, 1], dietro: [0, 0, -1] }[PALMO] || [0, -1, 0];
    if (dot(n, PAL) < 0) n = mul(n, -1);
    console.log('  palmo', lato, n.map(v => v.toFixed(2)).join(','));
    let w = nrm(cross(f, n)); const POL = { avanti: [0, 0, 1], dietro: [0, 0, -1], su: [0, 1, 0], giu: [0, -1, 0] }[POLLICE] || [0, 0, 1];
    if (dot(w, POL) < 0) w = mul(w, -1);        // verso il pollice (in avanti di base)
    const S = pts.map(p => dot(sub(p, wrist), f)), L = Math.max(...S), s0 = L * .5;
    const fing = pts.filter((p, k) => S[k] > s0), hc = fing.reduce((a, p) => a + dot(sub(p, wrist), n), 0) / Math.max(1, fing.length);
    const wmax = Math.max(...pts.map(p => dot(sub(p, wrist), w)));
    const dmax = L - s0, r = dmax / 3.3, axis = add(wrist, mul(f, s0), mul(n, hc + r));
    let piegati = 0;
    ids.forEach((i, k) => {
      const p = pts[k], d = S[k] - s0; if (d <= 0) return;
      const rel = sub(p, wrist), wc = dot(rel, w);
      if (wc > wmax * .45 && S[k] < L * .8) return;                // il pollice resta com'è
      const t = dot(rel, n) - hc, th = d / r, rho = r - t;
      const np = add(axis, mul(f, rho * Math.sin(th)), mul(n, -rho * Math.cos(th)), mul(w, wc));
      P.setElement(i, np);
      if (N) { const nn = N.getElement(i, []), a = dot(nn, f), b = dot(nn, n), c = dot(nn, w);   // ruoto anche la normale
        N.setElement(i, nrm(add(mul(f, a * Math.cos(th) - b * Math.sin(th)), mul(n, a * Math.sin(th) + b * Math.cos(th)), mul(w, c)))); }
      piegati++;
    });
    out[lato[0]] = { p: mulP(ibm, axis), a: nrm(mulD(ibm, w)), e: nrm(mulD(ibm, f)) };
    console.log('  pugno', lato, piegati, 'punti');
  }
  root.listScenes()[0].setExtras(Object.assign({}, root.listScenes()[0].getExtras(), { pugni: out }));
}

// --gambe: con le gambe troppo vicine Meshy a volte unisce i due stivali con una pellicola di triangoli, che in guardia
// (gambe larghe) si vede tesa tra le caviglie. La tolgo: via i triangoli che toccano tutte e due le gambe (vertici legati
// per più del 40% a ossa della gamba sinistra e della destra) e, nella parte bassa, quelli con vertici «a metà».
function separaGambe() {
  const J = root.listSkins()[0].listJoints().map(j => j.getName());
  const lato = J.map(n => /Left(UpLeg|Leg|Foot|ToeBase)/.test(n) ? 'L' : /Right(UpLeg|Leg|Foot|ToeBase)/.test(n) ? 'R' : '');
  for (const prim of root.listMeshes().flatMap(m => m.listPrimitives())) {
    const JO = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), P = prim.getAttribute('POSITION'), I = prim.getIndices();
    if (!JO || !W || !I) continue;
    const lr = i => { const j = JO.getElement(i, []), w = W.getElement(i, []); let L = 0, R = 0; for (let k = 0; k < 4; k++) { if (lato[j[k]] === 'L') L += w[k]; if (lato[j[k]] === 'R') R += w[k]; } return [L, R]; };
    const y = i => P.getElement(i, [])[1];
    let ymin = Infinity, ymax = -Infinity; for (let i = 0; i < P.getCount(); i++) { const v = y(i); if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
    const tri = []; for (let t = 0; t < I.getCount(); t += 3) tri.push([I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)]);
    const ponte = v => { const s = v.map(lr); return s.some(([L]) => L > .4) && s.some(([, R]) => R > .4); };
    const alti = tri.filter(ponte).map(v => Math.max(...v.map(y)));
    if (!alti.length) { console.log('  gambe: già separate'); continue; }
    const lim = ymin + .55 * (Math.max(...alti) - ymin + .15 * (ymax - ymin));
    const keep = []; let tolti = 0;
    for (const v of tri) {
      const misto = v.some(i => { const [L, R] = lr(i); return L > .2 && R > .2; }) && Math.max(...v.map(y)) < lim;
      if (ponte(v) || misto) tolti++; else keep.push(...v);
    }
    I.setArray(I.getArray().length > 65535 || P.getCount() > 65535 ? new Uint32Array(keep) : new (I.getArray().constructor)(keep));
    console.log('  gambe: tolti', tolti, 'triangoli tra gli stivali');
  }
}
