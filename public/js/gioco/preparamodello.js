// Preparazione di un modello 3D umanoide (glTF, con lo scheletro) per il gioco. La usano sia il browser (modello caricato
// da un giocatore nella pagina del personaggio, vedi modellopg.js) sia lo strumento strumenti/modelli3d/meshy.mjs che
// prepara le creature. Lavora su un Document di glTF-Transform, senza dipendere da Node o dal browser.
//
// - controllaUmanoide: ci sono le ossa che servono (scheletro alla Mixamo/Meshy, con o senza «mixamorig:» nei nomi)?
// - nomiAnimazioni: rinomina le animazioni riconosciute (Walk, Idle, Death, Hit, Attack, Run) e toglie le altre
// - chiudiMani: chiude le mani a pugno (modelli senza ossa delle dita) e salva dove impugnano le armi (extras.pugni)
// - separaGambe: toglie la «membrana» che Meshy a volte lascia tra gli stivali

// nome di un osso senza prefisso e in minuscolo; Spine01/Spine02 (Meshy) = Spine1/Spine2 (Mixamo)
export const nomeOsso = n => String(n || '').replace(/^mixamorig\d*:?/i, '').toLowerCase().replace('spine01', 'spine1').replace('spine02', 'spine2');

const OSSA = ['hips', 'spine', 'head', 'leftarm', 'leftforearm', 'lefthand', 'rightarm', 'rightforearm', 'righthand',
  'leftupleg', 'leftleg', 'leftfoot', 'rightupleg', 'rightleg', 'rightfoot'];
const NOMI_OSSA = { hips: 'bacino', spine: 'schiena', head: 'testa', leftarm: 'braccio sinistro', leftforearm: 'avambraccio sinistro',
  lefthand: 'mano sinistra', rightarm: 'braccio destro', rightforearm: 'avambraccio destro', righthand: 'mano destra',
  leftupleg: 'coscia sinistra', leftleg: 'gamba sinistra', leftfoot: 'piede sinistro', rightupleg: 'coscia destra',
  rightleg: 'gamba destra', rightfoot: 'piede destro' };

// { ok, motivo, dita } — dita: lo scheletro ha le ossa delle dita (Mixamo): le mani non si chiudono piegando la mesh
export function controllaUmanoide(doc) {
  const root = doc.getRoot(), skins = root.listSkins();
  if (!root.listMeshes().length) return { ok: false, motivo: 'Il file non contiene un modello.' };
  if (!skins.length) return { ok: false, motivo: 'Il modello non ha lo scheletro: va «riggato» (su Meshy con Rig, oppure con Mixamo).' };
  const nomi = new Set(skins[0].listJoints().map(j => nomeOsso(j.getName())));
  const manca = OSSA.filter(o => !nomi.has(o));
  if (manca.length) return { ok: false, motivo: 'Lo scheletro non è quello di un umanoide come serve: mancano ' + manca.map(o => NOMI_OSSA[o]).join(', ') + '.' };
  return { ok: true, dita: [...nomi].some(n => /hand(index|middle|ring|pinky|thumb)/.test(n)) };
}

const NOMI = [['Walk', /walk/i], ['Idle', /idle/i], ['Death', /dead|death|dying/i], ['Hit', /hit|react/i],
  ['Attack', /attack|slash|punch|bite|combo|strike|swipe/i], ['Run', /run/i]];
const via = a => { a.listSamplers().forEach(s => s.dispose()); a.listChannels().forEach(c => c.dispose()); a.dispose(); };
// le animazioni che il gioco usa prendono il nome giusto, le altre (e i doppioni) vanno via; quelle già col nome del
// gioco (Guardia, GuardiaNuda…) restano. Ritorna l'elenco dei nomi tenuti
export function nomiAnimazioni(doc, log = () => {}) {
  const presi = new Set(), tieni = new Set(['Walk', 'Idle', 'Death', 'Hit', 'Attack', 'Run', 'Guardia', 'GuardiaNuda']);
  doc.getRoot().listAnimations().forEach(a => { if (tieni.has(a.getName())) presi.add(a.getName()); });
  doc.getRoot().listAnimations().forEach(a => {
    if (tieni.has(a.getName())) return;
    const m = NOMI.find(([n, re]) => re.test(a.getName()) && !presi.has(n));
    if (m) { log('+ ' + m[0] + ' ← ' + a.getName()); presi.add(m[0]); a.setName(m[0]); } else { log('- ' + a.getName()); via(a); }
  });
  return [...presi];
}

// I modelli di Meshy non hanno ossa delle dita e nascono con la mano aperta (posa a T, palmi in giù). Piego i punti delle
// dita verso il palmo attorno a un asse (come un pugno) e salvo, nello spazio dell'osso della mano, il centro del pugno e
// la direzione dell'impugnatura (verso il pollice) per infilarci un'arma (extras.pugni della scena).
// opt.palmo / opt.pollice: 'giu' | 'su' | 'avanti' | 'dietro' (di base palmo giù, pollice avanti)
export function chiudiMani(doc, opt = {}, log = () => {}) {
  const root = doc.getRoot();
  const sk = root.listSkins()[0], J = sk.listJoints(), IBM = sk.getInverseBindMatrices();
  const prims = root.listMeshes().flatMap(m => m.listPrimitives()).filter(p => p.getAttribute('JOINTS_0'));
  const inv = m => { const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m;   // inversa di una matrice affine (colonne)
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    const r = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
    const t = [-(r[0] * x + r[3] * y + r[6] * z), -(r[1] * x + r[4] * y + r[7] * z), -(r[2] * x + r[5] * y + r[8] * z)];
    return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, t[0], t[1], t[2], 1]; };
  const mulP = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
  const mulD = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (...vs) => vs.reduce((s, v) => s.map((x, i) => x + v[i]));
  const mul = (v, k) => v.map(x => x * k);
  const DIR = { giu: [0, -1, 0], su: [0, 1, 0], avanti: [0, 0, 1], dietro: [0, 0, -1] };
  const out = {};
  for (const lato of ['Right', 'Left']) {
    const hi = J.findIndex(j => nomeOsso(j.getName()) === lato.toLowerCase() + 'hand'); if (hi < 0) continue;
    const ibm = IBM.getElement(hi, []), bind = inv(ibm), wrist = [bind[12], bind[13], bind[14]];
    // punti legati alla mano (in tutte le parti del modello)
    const sel = [];
    for (const prim of prims) {
      const P = prim.getAttribute('POSITION'), JO = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), jj = [], ww = [];
      for (let i = 0; i < P.getCount(); i++) { JO.getElement(i, jj); W.getElement(i, ww);
        let w = 0; for (let k = 0; k < 4; k++) if (jj[k] === hi) w += ww[k];
        if (w > .5) sel.push({ prim, i, p: P.getElement(i, []) }); }
    }
    if (sel.length < 10) continue;
    const pts = sel.map(s => s.p);
    const cen = mul(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
    const f = nrm(sub(cen, wrist));                               // verso le dita
    // verso il palmo: la direzione perpendicolare a f in cui la mano è più «sottile»
    const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    pts.forEach(p => { const q = sub(p, cen); const qq = sub(q, mul(f, dot(q, f))); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += qq[a] * qq[b]; });
    let best = null;
    for (let a = 0; a < 180; a += 3) { const t = a * Math.PI / 180; const u0 = nrm(cross(f, Math.abs(f[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), u1 = cross(f, u0);
      const d = add(mul(u0, Math.cos(t)), mul(u1, Math.sin(t))); const v = [0, 1, 2].reduce((s, i) => s + d[i] * [0, 1, 2].reduce((s2, j) => s2 + cov[i][j] * d[j], 0), 0);
      if (!best || v < best.v) best = { v, d }; }
    let n = best.d; if (dot(n, DIR[opt.palmo] || DIR.giu) < 0) n = mul(n, -1);
    let w = nrm(cross(f, n)); if (dot(w, DIR[opt.pollice] || DIR.avanti) < 0) w = mul(w, -1);   // verso il pollice
    const S = pts.map(p => dot(sub(p, wrist), f)), L = Math.max(...S), s0 = L * .5;
    const fing = pts.filter((p, k) => S[k] > s0), hc = fing.reduce((a, p) => a + dot(sub(p, wrist), n), 0) / Math.max(1, fing.length);
    const wmax = Math.max(...pts.map(p => dot(sub(p, wrist), w)));
    const dmax = L - s0, r = dmax / 3.3, axis = add(wrist, mul(f, s0), mul(n, hc + r));
    let piegati = 0;
    sel.forEach(({ prim, i }, k) => {
      const p = pts[k], d = S[k] - s0; if (d <= 0) return;
      const rel = sub(p, wrist), wc = dot(rel, w);
      if (wc > wmax * .45 && S[k] < L * .8) return;                // il pollice resta com'è
      const t = dot(rel, n) - hc, th = d / r, rho = r - t;
      prim.getAttribute('POSITION').setElement(i, add(axis, mul(f, rho * Math.sin(th)), mul(n, -rho * Math.cos(th)), mul(w, wc)));
      const N = prim.getAttribute('NORMAL');
      if (N) { const nn = N.getElement(i, []), a = dot(nn, f), b = dot(nn, n), c = dot(nn, w);   // ruoto anche la normale
        N.setElement(i, nrm(add(mul(f, a * Math.cos(th) - b * Math.sin(th)), mul(n, a * Math.sin(th) + b * Math.cos(th)), mul(w, c)))); }
      piegati++;
    });
    out[lato[0]] = { p: mulP(ibm, axis), a: nrm(mulD(ibm, w)), e: nrm(mulD(ibm, f)) };
    log('pugno ' + lato + ': ' + piegati + ' punti (palmo ' + n.map(v => v.toFixed(2)).join(',') + ')');
  }
  const sc = root.listScenes()[0];
  sc.setExtras(Object.assign({}, sc.getExtras(), { pugni: out }));
  return out;
}

// Con le gambe troppo vicine Meshy a volte unisce i due stivali con una pellicola di triangoli, che in guardia (gambe
// larghe) si vede tesa tra le caviglie. La tolgo: via i triangoli che toccano tutte e due le gambe (vertici legati per più
// del 40% a ossa della gamba sinistra e della destra) e, nella parte bassa, quelli con vertici «a metà».
export function separaGambe(doc, log = () => {}) {
  const root = doc.getRoot();
  const J = root.listSkins()[0].listJoints().map(j => nomeOsso(j.getName()));
  const lato = J.map(n => /^left(upleg|leg|foot|toebase)$/.test(n) ? 'L' : /^right(upleg|leg|foot|toebase)$/.test(n) ? 'R' : '');
  let totale = 0;
  for (const prim of root.listMeshes().flatMap(m => m.listPrimitives())) {
    const JO = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), P = prim.getAttribute('POSITION'), I = prim.getIndices();
    if (!JO || !W || !I) continue;
    const lr = i => { const j = JO.getElement(i, []), w = W.getElement(i, []); let L = 0, R = 0; for (let k = 0; k < 4; k++) { if (lato[j[k]] === 'L') L += w[k]; if (lato[j[k]] === 'R') R += w[k]; } return [L, R]; };
    const y = i => P.getElement(i, [])[1];
    let ymin = Infinity, ymax = -Infinity; for (let i = 0; i < P.getCount(); i++) { const v = y(i); if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
    const tri = []; for (let t = 0; t < I.getCount(); t += 3) tri.push([I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)]);
    const ponte = v => { const s = v.map(lr); return s.some(([L]) => L > .4) && s.some(([, R]) => R > .4); };
    const alti = tri.filter(ponte).map(v => Math.max(...v.map(y)));
    if (!alti.length) continue;
    const lim = ymin + .55 * (Math.max(...alti) - ymin + .15 * (ymax - ymin));
    const keep = []; let tolti = 0;
    for (const v of tri) {
      const misto = v.some(i => { const [L, R] = lr(i); return L > .2 && R > .2; }) && Math.max(...v.map(y)) < lim;
      if (ponte(v) || misto) tolti++; else keep.push(...v);
    }
    I.setArray(P.getCount() > 65535 ? new Uint32Array(keep) : new (I.getArray().constructor)(keep));
    totale += tolti;
  }
  log(totale ? 'gambe: tolti ' + totale + ' triangoli tra gli stivali' : 'gambe: già separate');
  return totale;
}
