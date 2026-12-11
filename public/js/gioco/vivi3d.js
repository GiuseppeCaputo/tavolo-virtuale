// Oggetti «vivi» in 3D: le pustole (sul muro e nelle escrescenze) si gonfiano ognuna per conto suo, ogni tanto;
// l'occhio nel muro si guarda intorno a scatti e sbatte la palpebra. Si muovono solo con le animazioni accese.
// Le parti si riconoscono dal nome del materiale nel modello (strutture.mjs: pus, sclera, iride, pupilla, Macchia = venuzze).
export const VIVI = { pustole_sul_muro: 'pus', escrescenze: 'pus', occhio_nel_muro: 'occhio' };
const vivi = new Set();
const h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// pezzi staccati di una geometria con indice (ogni pustola è una sfera a sé): geometrie centrate + centro
function pezzi(T, geo) {
  if (geo.userData.pezzi) return geo.userData.pezzi;
  const pos = geo.attributes.position, nor = geo.attributes.normal, par = new Int32Array(pos.count).map((_, i) => i);
  let idx = geo.index && geo.index.array;
  if (!idx) idx = Array.from({ length: pos.count }, (_, i) => i);                // triangoli sciolti: si uniscono i vertici nello stesso punto
  const stesso = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
    if (stesso.has(key)) par[i] = stesso.get(key); else stesso.set(key, i);
  }
  const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); par[find(idx[i + 1])] = a; par[find(idx[i + 2])] = a; }
  const gruppi = new Map();
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]); if (!gruppi.has(r)) gruppi.set(r, []); gruppi.get(r).push(idx[i], idx[i + 1], idx[i + 2]); }
  const out = [];
  for (const tri of gruppi.values()) {
    const p = [], n = [], c = new T.Vector3();
    tri.forEach(j => c.add(new T.Vector3(pos.getX(j), pos.getY(j), pos.getZ(j))));
    c.divideScalar(tri.length);
    tri.forEach(j => { p.push(pos.getX(j) - c.x, pos.getY(j) - c.y, pos.getZ(j) - c.z); if (nor) n.push(nor.getX(j), nor.getY(j), nor.getZ(j)); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    if (nor) g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); else g.computeVertexNormals();
    out.push({ g, c });
  }
  return (geo.userData.pezzi = out);
}
// la mesh va in un gruppo con la sua stessa posizione (così i figli si possono muovere ognuno per conto suo)
function alPostoDi(T, m) {
  const g = new T.Group(); g.position.copy(m.position); g.quaternion.copy(m.quaternion); g.scale.copy(m.scale);
  m.parent.add(g); m.parent.remove(m); return g;
}

// dopo il caricamento del modello (root = la copia messa nella scena)
export function rendiVivo(T, G, root, k, seed) {
  const tipo = VIVI[k]; if (!tipo) return;
  const parti = [], ms = []; root.traverse(o => { if (o.isMesh) ms.push(o); });
  if (tipo === 'pus') {
    ms.filter(m => m.material && m.material.name === 'pus').forEach(m => {
      const g = alPostoDi(T, m);
      pezzi(T, m.geometry).forEach(({ g: geo, c }, i) => { const o = new T.Mesh(geo, m.material); o.position.copy(c); g.add(o); parti.push({ o, f: h(i, seed) * 6.2832, v: .7 + h(seed, i) * .5 }); });
    });
    G.userData.vivo = t => parti.forEach(p => { const s = 1 + .45 * Math.max(0, Math.sin(t * p.v + p.f * 3)) ** 12; p.o.scale.setScalar(s); });
  } else {
    const occ = ms.filter(m => m.material && ['sclera', 'iride', 'pupilla', 'Macchia'].includes(m.material.name)), sc = occ.find(m => m.material.name === 'sclera');
    if (!sc) return;
    sc.geometry.computeBoundingSphere();
    const c = sc.geometry.boundingSphere.center.clone(), P = new T.Group();
    P.position.copy(c).applyMatrix4(sc.matrix); sc.parent.add(P);
    occ.forEach(m => { const g = alPostoDi(T, m); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); g.add(m); P.add(g); g.position.sub(P.position); });
    // dove guarda: ogni 1-3 secondi un punto nuovo, raggiunto in fretta (a scatti); ogni 3-6 secondi sbatte la palpebra
    let prossimo = 0, mira = [0, 0], blink = 1 + h(seed, 3) * 3;
    G.userData.vivo = (t, dt) => {
      if (t > prossimo) { prossimo = t + 1 + h(Math.floor(t * 10), seed) * 2; mira = [(h(t, seed + 1) - .5) * .7, (h(seed + 2, t) - .5) * .9]; }
      P.rotation.x += (mira[0] - P.rotation.x) * Math.min(1, dt * 14); P.rotation.y += (mira[1] - P.rotation.y) * Math.min(1, dt * 14);
      if (t > blink) blink = t + 3 + h(seed, Math.floor(t)) * 3;
      const b = blink - t; P.scale.y = b < .16 ? Math.max(.08, Math.abs(b - .08) / .08) : 1;   // si chiude e si riapre in 0,16 s
    };
  }
  vivi.add(G);
}
// a ogni fotogramma (vista3d), con le animazioni accese; chi non è più nella scena si dimentica
export function tickVivi(scene, t, dt) {
  for (const G of vivi) {
    let r = G; while (r.parent) r = r.parent;
    if (r !== scene) { if (!G.parent) vivi.delete(G); continue; }
    G.userData.vivo(t, dt);
  }
}
