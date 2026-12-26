// Luci che le creature tengono in mano in 3D (creature3d.js, luceCreatura): torcia, lanterna schermabile, lanterna a
// lente, lampada, candela su un candeliere da mano. I modelli sono di Meshy (public/modelli/luci, preparati da
// strumenti/modelli3d/luci.mjs con l'origine nella presa; luci.json dice dov'è la fiamma); se non arrivano, quelli
// semplici fatti qui sotto. Misure in metri, per un umano; la fiamma è quella animata di
// fiamme3d.js (sempre dritta verso l'alto, anche se la mano si piega). L'origine è dove sta la mano: il manico della
// torcia, l'anello della lanterna (che pende sotto), il fondo del piattino. «p» è il punto della fiamma: lì luci3d.js
// mette la luce vera, che così segue la mano.
// L'alone degli incantesimi (Luce, Fiamma perenne, Luce diurna) è uno sprite luminoso sull'arma.
import { makeFlame } from './fiamme3d.js';

const mat = (T, c, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .8, metalness: 0 }, o));

let META = null;
const glb = {};
export async function makeLuceMano(T, k, schermata, spenta) {
  try {
    const { l, clone } = await import('./modelli3d.js').then(m => m.loaderGltf());
    if (!META) META = fetch('modelli/luci/luci.json').then(r => r.json());
    const meta = (await META)[k];
    if (!meta) throw new Error('senza modello');
    if (!glb[k]) glb[k] = l.loadAsync('modelli/luci/' + k + '.glb?v=1');
    const g = await glb[k], grp = new T.Group(), p = new T.Object3D(), m = clone(g.scene);
    m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    grp.add(m);
    p.position.fromArray(meta.f); grp.add(p);
    if (meta.s && !schermata && !spenta) { const fl = makeFlame(T, meta.f[0], meta.f[1], meta.f[2], meta.s, Math.random()); grp.add(fl); }
    // le lanterne accese: un bagliore caldo attorno al vetro (dentro il vetro dipinto la fiamma non si vedrebbe)
    if ((k === 'lanterna' || k === 'lente') && !schermata && !spenta) {
      const s = makeAlone(T, 'fiamma'); s.material.depthTest = false; s.material.opacity = .55; s.scale.setScalar(k === 'lente' ? .22 : .2);
      s.position.fromArray(meta.f); grp.add(s);
    }
    return { grp, p };
  } catch (e) { return semplice(T, k, schermata || spenta); }
}
function semplice(T, k, schermata) {
  const grp = new T.Group(), p = new T.Object3D();
  const add = (geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); grp.add(o); return o; };
  if (k === 'torcia') {
    const legno = mat(T, 0x6b4a2b), panno = mat(T, 0x2e2218, { roughness: 1 });
    add(new T.CylinderGeometry(.016, .021, .46, 10), legno, 0, .15, 0);                 // bastone (la mano a 8 cm dal fondo)
    add(new T.CylinderGeometry(.034, .027, .1, 12), panno, 0, .41, 0);                  // stracci con la pece
    add(new T.TorusGeometry(.03, .005, 6, 14), mat(T, 0x55504a, { metalness: .6, roughness: .5 }), 0, .37, 0).rotation.x = Math.PI / 2;
    grp.add(makeFlame(T, 0, .45, 0, .24, Math.random(), 1.2));
    p.position.set(0, .52, 0);
  } else if (k === 'lanterna') {
    // pende dall'anello (l'origine): sotto il cappello, il vetro con la fiamma, la base
    const ferro = mat(T, 0x3b3631, { metalness: .7, roughness: .45 });
    add(new T.TorusGeometry(.03, .004, 6, 16), ferro, 0, -.03, 0);
    add(new T.ConeGeometry(.062, .05, 12), ferro, 0, -.085, 0);
    const vetro = add(new T.CylinderGeometry(.046, .046, .11, 14, 1, true), new T.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa848, emissiveIntensity: schermata ? .08 : 1.1, transparent: true, opacity: schermata ? .85 : .45, roughness: .2, side: T.DoubleSide, depthWrite: false }), 0, -.165, 0);
    vetro.renderOrder = 4;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; add(new T.BoxGeometry(.007, .12, .007), ferro, Math.cos(a) * .049, -.165, Math.sin(a) * .049); }
    add(new T.CylinderGeometry(.056, .06, .022, 14), ferro, 0, -.232, 0);
    if (!schermata) grp.add(makeFlame(T, 0, -.205, 0, .065, Math.random()));
    p.position.set(0, -.16, 0);
  } else if (k === 'lente') {
    // pende dalla maniglia: corpo cilindrico con la lente davanti
    const ferro = mat(T, 0x3b3631, { metalness: .7, roughness: .45 }), ottone = mat(T, 0x9c7a3c, { metalness: .75, roughness: .4 });
    add(new T.TorusGeometry(.03, .004, 6, 16), ferro, 0, -.03, 0);
    add(new T.CylinderGeometry(.05, .05, .13, 16), ferro, 0, -.12, 0);
    add(new T.CylinderGeometry(.03, .045, .04, 12), ottone, 0, -.035, 0);
    const lente = add(new T.CircleGeometry(.035, 20), new T.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc060, emissiveIntensity: 1.2, roughness: .1 }), 0, -.12, .051);
    lente.renderOrder = 4;
    p.position.set(0, -.12, .06);
  } else if (k === 'lampada') {
    const ottone = mat(T, 0xa88440, { metalness: .8, roughness: .35 });
    const corpo = add(new T.SphereGeometry(.045, 16, 10), ottone, 0, .03, 0); corpo.scale.set(1.3, .6, 1);
    const becco = add(new T.ConeGeometry(.014, .07, 10), ottone, .075, .035, 0); becco.rotation.z = -Math.PI / 2;
    add(new T.TorusGeometry(.022, .005, 6, 12), ottone, -.065, .04, 0);
    grp.add(makeFlame(T, .11, .04, 0, .06, Math.random()));
    p.position.set(.11, .08, 0);
  } else if (k === 'candela') {
    const ottone = mat(T, 0x9c7a3c, { metalness: .75, roughness: .4 });
    add(new T.CylinderGeometry(.052, .045, .012, 16), ottone, 0, .02, 0);               // piattino sopra il pugno
    add(new T.TorusGeometry(.016, .004, 6, 12), ottone, .056, .02, 0).rotation.y = Math.PI / 2;
    add(new T.CylinderGeometry(.012, .013, .085, 12), mat(T, 0xefe6cf, { roughness: .55 }), 0, .068, 0);
    grp.add(makeFlame(T, 0, .113, 0, .07, Math.random()));
    p.position.set(0, .13, 0);
  }
  grp.add(p);
  grp.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  return { grp, p };
}

// alone luminoso (incantesimo Luce su un'arma o un oggetto): uno sprite che brilla appena, sempre verso chi guarda
let TEX = null;
const COL = { luce: 0xfff3d0, giorno: 0xfffbea, fiamma: 0xffb060 };
export function makeAlone(T, k) {
  if (!TEX) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); TEX = new T.CanvasTexture(c);
  }
  const s = new T.Sprite(new T.SpriteMaterial({ map: TEX, color: COL[k] || COL.luce, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .85 }));
  s.renderOrder = 6; s.frustumCulled = false;
  return s;
}
