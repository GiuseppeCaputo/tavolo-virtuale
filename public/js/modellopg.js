// Modello 3D caricato dal giocatore nella pagina del personaggio: il file GLB (umanoide con lo scheletro, da Meshy o da
// Mixamo) si prepara qui nel browser come lo strumento strumenti/modelli3d/meshy.mjs prepara le creature: controllo dello
// scheletro, nomi delle animazioni, mani chiuse a pugno per le armi, texture ridotte (webp) e geometria compressa
// (meshopt). Poi una foto di tre quarti per il ritratto della plancia. Le animazioni che mancano (camminata, guardia…)
// le presta lo zombi in gioco (creature3d.js), quindi basta anche un modello solo «riggato».
import * as THREE from 'three';
import { controllaUmanoide, nomiAnimazioni, chiudiMani } from './gioco/preparamodello.js';

export const MAX_FILE = 60 * 1024 * 1024;     // file caricato (quelli «animate» di Meshy pesano 15–25 MB)
export const MAX_GLB = 9 * 1024 * 1024;       // file preparato (in gioco lo scaricano tutti)
const MAX_TRI = 150000, LATO_TEX = 1024;

let gt = null;
const libreria = () => gt || (gt = import('./vendor/gltf-transform.js').then(async m => { await Promise.all([m.MeshoptEncoder.ready, m.MeshoptDecoder.ready]); return m; }));

// File → { glb: Uint8Array, animazioni, avvisi }. stato(testo) racconta a che punto è; errori con un messaggio da mostrare
export async function preparaModello(file, stato = () => {}) {
  if (!/\.glb$/i.test(file.name)) throw new Error('Serve un file .glb (glTF binario): su Meshy «Download» → GLB.');
  if (file.size > MAX_FILE) throw new Error('Il file è troppo grande (massimo ' + (MAX_FILE >> 20) + ' MB).');
  stato('Leggo il modello…');
  const G = await libreria();
  const io = new G.WebIO().registerExtensions(G.ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': G.MeshoptDecoder, 'meshopt.encoder': G.MeshoptEncoder });
  let doc;
  try { doc = await io.readBinary(new Uint8Array(await file.arrayBuffer())); } catch (e) { throw new Error('Il file non è un modello glTF leggibile.'); }
  const root = doc.getRoot(), avvisi = [];
  const c = controllaUmanoide(doc); if (!c.ok) throw new Error(c.motivo);
  let tri = 0; root.listMeshes().forEach(m => m.listPrimitives().forEach(p => { const I = p.getIndices(); tri += (I ? I.getCount() : p.getAttribute('POSITION').getCount()) / 3; }));
  if (tri > MAX_TRI) throw new Error('Il modello è troppo dettagliato (' + Math.round(tri / 1000) + ' mila triangoli, massimo ' + MAX_TRI / 1000 + ' mila): riducilo, per esempio con Remesh su Meshy.');
  stato('Sistemo animazioni e mani…');
  const anim = nomiAnimazioni(doc);
  const giaPugni = (root.listScenes()[0].getExtras() || {}).pugni;
  if (c.dita) avvisi.push('Lo scheletro ha le dita: le mani restano come sono e le armi non si vedono in mano.');
  else if (!giaPugni) {
    const p = chiudiMani(doc);
    if (!p.R) avvisi.push('Non ho trovato la mano destra da chiudere: le armi non si vedranno in mano.');
  }
  stato('Riduco le texture…');
  await textureWebp(doc, G);
  stato('Comprimo…');
  await doc.transform(G.resample({ tolerance: 1e-4 }), G.prune(), G.dedup(), G.weld(), G.meshopt({ encoder: G.MeshoptEncoder, level: 'medium' }));
  const glb = await io.writeBinary(doc);
  if (glb.byteLength > MAX_GLB) throw new Error('Anche compresso il modello pesa ' + (glb.byteLength / 1048576).toFixed(1) + ' MB (massimo ' + (MAX_GLB >> 20) + '): usa texture più piccole o meno poligoni.');
  return { glb, animazioni: anim, avvisi, triangoli: Math.round(tri) };
}

// texture al massimo 1024 px e in webp (jpeg se il browser non sa scrivere webp)
async function textureWebp(doc, G) {
  let webp = false;
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage(); if (!img) continue;
    let bmp; try { bmp = await createImageBitmap(new Blob([img], { type: tex.getMimeType() || 'image/png' })); } catch (e) { continue; }
    const k = Math.min(1, LATO_TEX / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close && bmp.close();
    let b = await new Promise(r => cv.toBlob(r, 'image/webp', .82));
    if (!b || b.type !== 'image/webp') b = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85));
    if (!b) continue;
    tex.setImage(new Uint8Array(await b.arrayBuffer())).setMimeType(b.type).setURI('');
    if (b.type === 'image/webp') webp = true;
  }
  if (webp) doc.createExtension(G.EXTTextureWebP).setRequired(true);
}

// Foto del modello (in piedi, di tre quarti) per il ritratto della plancia: Blob JPEG 600×800
export async function fotoModello(glb) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('./vendor/three/loaders/GLTFLoader.js'), import('./vendor/three/libs/meshopt_decoder.module.js')]);
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  const g = await new Promise((ok, ko) => l.parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, ko));
  const W = 600, H = 800, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.setClearColor(0x1f1c17);
  const sc = new THREE.Scene(); sc.add(g.scene);
  sc.add(new THREE.HemisphereLight(0xfff1dc, 0x2a2118, 1.4));
  const sole = new THREE.DirectionalLight(0xffe2b8, 2.2); sole.position.set(2, 4, 3); sc.add(sole);
  const ctrl = new THREE.DirectionalLight(0x9fb7ff, .6); ctrl.position.set(-3, 2, -2); sc.add(ctrl);
  // posa: la prima posa di Idle (o la camminata), altrimenti la posa a T del file
  const clip = g.animations.find(a => a.name === 'Idle') || g.animations.find(a => a.name === 'Walk');
  if (clip) { const mix = new THREE.AnimationMixer(g.scene); mix.clipAction(clip).play(); mix.update(.3); }
  g.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g.scene), sz = b.getSize(new THREE.Vector3()), ctr = b.getCenter(new THREE.Vector3());
  g.scene.position.sub(new THREE.Vector3(ctr.x, b.min.y, ctr.z));
  g.scene.rotation.y = -.45;                                     // di tre quarti
  const cam = new THREE.PerspectiveCamera(30, W / H, .01, 100), h = sz.y;
  const d = (h * 1.15 / 2) / Math.tan(THREE.MathUtils.degToRad(15));
  cam.position.set(0, h * .55, d); cam.lookAt(0, h * .5, 0);
  r.render(sc, cam);
  const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .88));
  r.dispose(); r.forceContextLoss();
  if (!blob) throw new Error('Non riesco a fare la foto del modello.');
  return blob;
}
