// Modelli fatti da noi con le texture (trim sheet) di Quaternius Fantasy Props: legno, borchie e ferro uguali ai suoi.
// Li chiama costruisci.mjs prima di preparare il catalogo: scrive i glTF in <modelli-3d>/creati/.
//
// Banconi del locandiere, componibili: ogni pezzo da una casella (1,5 m) ha il lato clienti verso +z e il corpo
// centrato sulla linea della casella, così due pezzi vicini si uniscono senza giunte (ai bordi ci sono mezzi montanti
// che insieme ne fanno uno intero). Angolo ad L: entra da ovest ed esce verso nord, con i clienti all'esterno.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const QUI = path.dirname(fileURLToPath(import.meta.url));
import { STRUTTURE, COLORI } from './strutture.mjs';
const APPESI = new Set(['Pustole', 'Occhio_Muro']);
import { mergeDocuments } from '@gltf-transform/functions';
import sharp from 'sharp';

// zone della texture del legno e del metallo (u0, v0, u1, v1); tile = si ripete lungo la venatura
const R = {
  plank: [0, .085, 1, .175, 'tile'], edge: [0, .004, 1, .028, 'tile'],
  beam: [.515, .556, .955, .61, 'fit'], studs: [0, .862, 1, .9, 'tile'], end: [.012, .748, .118, .84, 'fit'],
  iron: [0, .015, 1, .1, 'tile'],
};
const H = 1.05, BD = .62, FZ = BD / 2;          // altezza, profondità del corpo, faccia dei clienti
const TOP0 = -.39, TOP1 = .53;                   // il piano va da -0,39 (locandiere) a +0,53 (sporge verso i clienti)

function nuovo() { return { wood: { p: [], n: [], t: [], i: [] }, metal: { p: [], n: [], t: [], i: [] }, rot: 0 }; }
// rotazione attorno a y di multipli di 90° (sistema di three.js: +90 porta +z su +x)
const rotP = (G, [x, y, z]) => { const r = G.rot; return r === 0 ? [x, y, z] : r === 90 ? [z, y, -x] : r === 180 ? [-x, y, -z] : [-z, y, x]; };
function face(G, m, o, a, la, b, lb, nn, reg, grain) {
  const g = G[m], base = g.p.length / 3, [u0, v0, u1, v1, mode] = R[reg];
  const along = grain === 'b' ? lb : la, across = grain === 'b' ? la : lb;
  const uSpan = mode === 'fit' ? (u1 - u0) : (v1 - v0) * along / across;
  const off = mode === 'tile' ? ((o[0] * 7.3 + o[1] * 3.1 + o[2] * 5.7) % 1 + 1) % 1 : 0;   // venature non tutte uguali
  const N = rotP(G, nn);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([s, t]) => {
    g.p.push(...rotP(G, [o[0] + a[0] * la * s + b[0] * lb * t, o[1] + a[1] * la * s + b[1] * lb * t, o[2] + a[2] * la * s + b[2] * lb * t]));
    g.n.push(...N);
    const al = grain === 'b' ? t : s, ac = grain === 'b' ? s : t;
    g.t.push(u0 + off + al * uSpan, v1 - ac * (v1 - v0));
  });
  g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
// parallelepipedo da x0..x1, y0..y1, z0..z1 (coordinate del braccio, prima della rotazione)
function box(G, m, [x0, x1], [y0, y1], [z0, z1], reg, grain = 'x') {
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, r = k => reg[k] || reg.side || reg.all, gv = grain === 'y';
  face(G, m, [x0, y1, z1], [1, 0, 0], sx, [0, 0, -1], sz, [0, 1, 0], r('top'), sx >= sz ? 'a' : 'b');
  face(G, m, [x0, y0, z0], [1, 0, 0], sx, [0, 0, 1], sz, [0, -1, 0], r('top'), sx >= sz ? 'a' : 'b');
  face(G, m, [x0, y0, z1], [1, 0, 0], sx, [0, 1, 0], sy, [0, 0, 1], r('front'), gv ? 'b' : 'a');
  face(G, m, [x1, y0, z0], [-1, 0, 0], sx, [0, 1, 0], sy, [0, 0, -1], r('back') || r('front'), gv ? 'b' : 'a');
  face(G, m, [x1, y0, z1], [0, 0, -1], sz, [0, 1, 0], sy, [1, 0, 0], r('side'), gv ? 'b' : 'a');
  face(G, m, [x0, y0, z0], [0, 0, 1], sz, [0, 1, 0], sy, [-1, 0, 0], r('side'), gv ? 'b' : 'a');
}
// braccio dritto lungo x. o = { a, b } estremi del corpo; ta, tb estremi del piano; fa, fb estremi della facciata;
// capA / capB = testata chiusa (fianco e montante intero); halfA / halfB = mezzo montante al bordo (per unire i pezzi)
function braccio(G, o) {
  const { a, b } = o, ta = o.ta ?? a, tb = o.tb ?? b;
  // piano: tre tavole spesse con fessure
  const TD = TOP1 - TOP0, tw = TD / 3;
  for (let i = 0; i < 3; i++) box(G, 'wood', [ta, tb], [H - .07 - (i === 1 ? .004 : 0), H - (i === 1 ? .004 : 0)], [TOP0 + tw * i + .006, TOP0 + tw * (i + 1) - .006], { top: 'plank', side: 'edge', front: 'edge' });
  const fa = o.fa ?? a, fb = o.fb ?? b;
  if (fb - fa > .05) {
    // fascia borchiata sotto il piano, zoccolo
    box(G, 'wood', [fa, fb], [H - .16, H - .07], [FZ - .04, FZ + .01], { top: 'edge', front: 'studs', side: 'edge' });
    box(G, 'wood', [fa, fb], [0, .12], [FZ - .035, FZ + .035], { top: 'edge', front: 'plank', side: 'edge' });
    // assi verticali della facciata (tra i montanti) e fascia di ferro
    const pa = fa + (o.capA ? .13 : o.halfA ? .065 : 0), pb = fb - (o.capB ? .13 : o.halfB ? .065 : 0), span = pb - pa;
    const n = Math.max(1, Math.round(span / .19)), w = span / n;
    for (let i = 0; i < n; i++) box(G, 'wood', [pa + w * i + .006, pa + w * (i + 1) - .006], [.12, .92 - (i % 3) * .006], [FZ - .05 + (i % 2) * .004, FZ - .015 + (i % 2) * .004], { top: 'end', front: 'plank', side: 'edge' }, 'y');
    if (span > .3) box(G, 'metal', [pa + .03, pb - .03], [.355, .405], [FZ - .015, FZ - .003], { all: 'iron' });
  }
  // montanti davanti e dietro: interi alle testate, mezzi ai bordi da unire
  const post = (x0, x1) => {
    box(G, 'wood', [x0, x1], [0, H - .07], [FZ - .085, FZ + .045], { top: 'end', front: 'beam', side: 'beam' }, 'y');
    box(G, 'wood', [x0, x1], [0, H - .07], [-FZ, -FZ + .12], { top: 'end', front: 'beam', side: 'beam' }, 'y');
  };
  if (o.capA) post(a, a + .13); else if (o.halfA) post(a, a + .065);
  if (o.capB) post(b - .13, b); else if (o.halfB) post(b - .065, b);
  (o.mid || []).forEach(x => post(x - .065, x + .065));
  // angolo esterno dell'L: solo il montante davanti (dietro c'è l'altro braccio)
  if (o.corner !== undefined) box(G, 'wood', [o.corner - .065, o.corner + .065], [0, H - .07], [FZ - .085, FZ + .045], { top: 'end', front: 'beam', side: 'beam' }, 'y');
  // fianchi delle testate (assi orizzontali) e angolari di ferro sul piano
  const fianco = x => { for (let i = 0; i < 4; i++) box(G, 'wood', [x - .0175, x + .0175], [.12 + i * .2, .31 + i * .2], [-FZ + .12, FZ - .085], { top: 'edge', side: 'plank', front: 'end' }); };
  if (o.capA) { fianco(a + .05); box(G, 'metal', [ta - .015, ta + .015], [H - .078, H + .008], [TOP1 - .14, TOP1], { all: 'iron' }); }
  if (o.capB) { fianco(b - .05); box(G, 'metal', [tb - .015, tb + .015], [H - .078, H + .008], [TOP1 - .14, TOP1], { all: 'iron' }); }
  // lato del locandiere: fondo e mensola per bottiglie e boccali (due assi ciascuno)
  const sa = o.sa ?? a + (o.capA ? .07 : 0), sb = o.sb ?? b - (o.capB ? .07 : 0);
  if (sb - sa > .05) for (const [y, z0, z1] of [[.01, -FZ + .01, FZ - .09], [.5, -FZ + .01, FZ - .2]]) {
    const zm = (z0 + z1) / 2;
    box(G, 'wood', [sa, sb], [y, y + .04], [z0, zm - .005], { top: 'plank', side: 'edge', front: 'edge' });
    box(G, 'wood', [sa, sb], [y, y + .04], [zm + .005, z1], { top: 'plank', side: 'edge', front: 'edge' });
  }
}

const C = .75;                                 // mezza casella
export const BANCONI = {
  Bancone: [{ a: -1.5, b: 1.5, ta: -1.55, tb: 1.55, capA: 1, capB: 1, mid: [0] }],
  Bancone_Prolunga: [{ a: -C, b: C, halfA: 1, halfB: 1 }],
  Bancone_Fine_Sinistra: [{ a: -C, b: C, ta: -C - .05, capA: 1, halfB: 1 }],
  Bancone_Fine_Destra: [{ a: -C, b: C, tb: C + .05, halfA: 1, capB: 1 }],
  // angolo: braccio da ovest fino all'angolo esterno, poi braccio verso nord (ruotato di 90°: +z del braccio → +x)
  Bancone_Angolo: [
    { a: -C, b: FZ, tb: TOP1, halfA: 1, sb: -FZ, corner: FZ - .02 },
    { rot: 90, a: -TOP1, b: C, ta: -TOP0, fa: -FZ, halfB: 1, sa: FZ, sb: C },
  ],
};

export async function creaModelli(SRC) {
  const FP = path.join(SRC, 'fantasy-props-pro'), OUT = path.join(SRC, 'creati');
  fs.mkdirSync(OUT, { recursive: true });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  for (const [nome, bracci] of Object.entries(BANCONI)) {
    const doc = await io.read(path.join(FP, 'Cabinet.gltf'));          // ne prendo solo i materiali (legno e metallo)
    const root = doc.getRoot(), scene = root.listScenes()[0];
    const mats = Object.fromEntries(root.listMaterials().map(m => [m.getName().includes('Metal') ? 'metal' : 'wood', m]));
    scene.listChildren().forEach(n => n.dispose()); root.listMeshes().forEach(m => m.dispose());
    const G = nuovo();
    bracci.forEach(o => { G.rot = o.rot || 0; braccio(G, o); });
    const mesh = doc.createMesh(nome);
    for (const [m, g] of Object.entries(G)) {
      if (!g.p || !g.p.length) continue;
      mesh.addPrimitive(doc.createPrimitive().setMaterial(mats[m])
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.p)))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.n)))
        .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.t)))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(g.i))));
    }
    scene.addChild(doc.createNode(nome).setMesh(mesh));
    // modelli di Fantasy Props messi dentro (teschio, candele…): copiati nel documento, nella posizione voluta
    for (const [file, m] of G.inc || []) {
      const src = await io.read(path.join(FP, file + '.gltf'));
      const map = mergeDocuments(doc, src), sc = map.get(src.getRoot().listScenes()[0]);
      const wrap = doc.createNode(file).setMatrix(m.elements);
      sc.listChildren().forEach(c => { sc.removeChild(c); wrap.addChild(c); });
      scene.addChild(wrap); sc.dispose();
    }
    const buf0 = root.listBuffers()[0];
    root.listAccessors().forEach(a => a.setBuffer(buf0)); root.listBuffers().slice(1).forEach(b => b.dispose());
    await doc.transform(prune());
    root.listBuffers().forEach(b => b.setURI(nome + '.bin'));
    root.listTextures().forEach(t => fs.copyFileSync(path.join(FP, t.getURI()), path.join(OUT, t.getURI())));
    await io.write(path.join(OUT, nome + '.gltf'), doc);
  }
  // strutture (strutture.mjs): pietra generata da organici.py, legno e ferro di Fantasy Props
  for (const [nome, fa] of Object.entries(STRUTTURE)) {
    const doc = await io.read(path.join(FP, 'Cabinet.gltf'));
    const root = doc.getRoot(), scene = root.listScenes()[0];
    const mats = Object.fromEntries(root.listMaterials().map(m => [m.getName().includes('Metal') ? 'metal' : 'wood', m]));
    scene.listChildren().forEach(n => n.dispose()); root.listMeshes().forEach(m => m.dispose());
    const tx = (f, buf) => doc.createTexture(f).setURI(f + '.png').setMimeType('image/png').setImage(buf || fs.readFileSync(path.join(OUT, f + '.png')));
    const pc = tx('T_Pietra_BaseColor'), pn = tx('T_Pietra_Normal');
    const stone = (n, c) => doc.createMaterial(n).setBaseColorTexture(pc).setNormalTexture(pn).setBaseColorFactor(c).setRoughnessFactor(.95).setMetallicFactor(0);
    mats.pietra = stone('Pietra', [.8, .76, .7, 1]); mats.pietraScura = stone('PietraScura', [.52, .49, .46, 1]); mats.macchia = stone('Macchia', [.36, .07, .06, 1]);
    // carne e tendini: le stesse texture dei muri (foto fatte con ChatGPT), lucide
    for (const [k, nome] of [['carne', 'Carne'], ['tendine', 'Tendine']]) {
      {
        const MU = path.join(QUI, '..', '..', 'public', 'modelli', 'tex', 'muri');
        const bc = tx('T_' + nome + '_BaseColor', await sharp(path.join(MU, k + '.webp')).resize(512, 512).png().toBuffer());
        const nn = tx('T_' + nome + '_Normal', await sharp(path.join(MU, k + '_n.webp')).resize(512, 512).png().toBuffer());
        mats[k] = doc.createMaterial(nome).setBaseColorTexture(bc).setNormalTexture(nn).setRoughnessFactor(.45).setMetallicFactor(0);
      }
    }
    for (const [k, [r, g, b, ro, em]] of Object.entries(COLORI)) {
      mats[k] = doc.createMaterial(k).setBaseColorFactor([r, g, b, 1]).setRoughnessFactor(ro).setMetallicFactor(0);
      if (em) mats[k].setEmissiveFactor(em);
    }
    const G = {}; fa(G);
    // appoggiati a terra: i pezzi che affondano (sassi girati a caso) si tagliano al pavimento, altrimenti costruisci.mjs
    // alzerebbe tutto il modello fino al punto più basso e il resto resterebbe sospeso. Non per quelli da appendere al muro
    if (!APPESI.has(nome)) {
      let giu = 0;
      for (const [m, g] of Object.entries(G)) if (m !== 'inc') for (let i = 1; i < g.p.length; i += 3) if (g.p[i] < 0) { giu = Math.min(giu, g.p[i]); g.p[i] = 0; }
      if (giu < -.005) console.log('  ', nome, 'tagliato al pavimento (scendeva fino a', giu.toFixed(2), 'm)');
    }
    const mesh = doc.createMesh(nome);
    for (const [m, g] of Object.entries(G)) {
      if (m === 'inc' || !g.p.length) continue;
      mesh.addPrimitive(doc.createPrimitive().setMaterial(mats[m])
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.p)))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.n)))
        .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.t))));
    }
    scene.addChild(doc.createNode(nome).setMesh(mesh));
    // modelli di Fantasy Props messi dentro (teschio, candele…): copiati nel documento, nella posizione voluta
    for (const [file, m] of G.inc || []) {
      const src = await io.read(path.join(FP, file + '.gltf'));
      const map = mergeDocuments(doc, src), sc = map.get(src.getRoot().listScenes()[0]);
      const wrap = doc.createNode(file).setMatrix(m.elements);
      sc.listChildren().forEach(c => { sc.removeChild(c); wrap.addChild(c); });
      scene.addChild(wrap); sc.dispose();
    }
    const buf0 = root.listBuffers()[0];
    root.listAccessors().forEach(x => x.setBuffer(buf0)); root.listBuffers().slice(1).forEach(x => x.dispose());
    await doc.transform(prune());
    root.listBuffers().forEach(b => b.setURI(nome + '.bin'));
    root.listTextures().forEach(t => { const f = path.join(FP, t.getURI()); if (fs.existsSync(f)) fs.copyFileSync(f, path.join(OUT, t.getURI())); });
    await io.write(path.join(OUT, nome + '.gltf'), doc);
    console.log('creato', nome, Object.entries(G).filter(([m]) => m !== 'inc').map(([m, g]) => m + ' ' + g.p.length / 3).join(', '));
  }
}
