// Animazioni ed effetti delle condizioni in 3D, discreti: si capisce a colpo d'occhio senza coprire la scena. Si
// aggiungono alle icone sopra la testa (vista3d.js, standeeConds), che restano. In Impostazioni → Animazioni si
// spengono a parte gli effetti e i movimenti del modello.
// Il modello fa anche l'animazione della condizione (creature3d.js, condAnim; animazioni di Mixamo).
//   accecato      benda scura sugli occhi · si guarda intorno
//   affascinato   cuoricini rosa che salgono · contento, trasognato
//   afferrato     catena intorno alla vita
//   assordato     onde del suono che si spengono ai lati della testa
//   avvelenato    bollicine verdi e velo verde sul modello · ferito
//   incapacitato  alone grigio che gira sopra la testa · in ginocchio
//   indebolimento gocce di sudore e colori sbiaditi, di più a ogni livello · ferito
//   invisibile    il modello diventa trasparente e tremola (lo vede solo chi lo può vedere)
//   paralizzato   scintille azzurre, fermo
//   pietrificato  grigio pietra, fermo
//   privo di sensi «Z» che salgono · sdraiato sulla schiena
//   prono         cade, resta a terra a pancia in giù e si rialza (la sagoma si sdraia come a 0 PF)
//   spaventato    goccioline che schizzano · rannicchiato
//   stordito      tre stelline che girano sopra la testa · barcolla
//   trattenuto    corda avvolta intorno alle gambe
// s = sagoma di vista3d (s.grp nel mondo, s.cr = creatura 3D se c'è il modello, s.ht = altezza della sagoma, s.R = raggio
// della base); conds = insieme delle condizioni visibili a chi guarda (chiavi di condregole.js: 'privo' = privo di sensi).

const altezza = s => (s.cr ? s.cr.h : s.ht) || 1.6;
const aTerra = s => s.prono || s.down || s.condAn === 'svenuto';

function materiali(s) {
  if (!s.cr || s.cr.matC) return s.cr ? s.cr.matC : [];
  const out = [];
  s.cr.obj.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const nuovi = ms.map(m => {
      if (o.userData.luceMano || o.userData.fiamma) return m;      // torce e fiamme in mano: non si toccano
      const c = m.clone(), u = { uPietra: { value: 0 }, uVeleno: { value: 0 } };
      c.userData.op0 = c.opacity; c.userData.tr0 = c.transparent;
      c.userData.cond = u;
      c.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = 'uniform float uPietra;\nuniform float uVeleno;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          { float g = dot(diffuseColor.rgb, vec3(.299, .587, .114));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g) * vec3(.86, .84, .8) + .06, uPietra);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.7, 1.12, .62), uVeleno); }`);
      };
      c.customProgramCacheKey = () => 'cond3d';
      out.push(c);
      return c;
    });
    o.material = Array.isArray(o.material) ? nuovi : nuovi[0];
  });
  s.cr.matC = out;
  return out;
}

// ---------- disegni sulle piastrine (cuore, Z, goccia, scintilla, onde): una texture per tipo ----------
const TEX = {};
function tex(T, k) {
  if (TEX[k]) return TEX[k];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.translate(32, 32);
  if (k === 'cuore') { g.fillStyle = '#ff6fa8'; g.beginPath(); g.moveTo(0, 18); g.bezierCurveTo(-30, -2, -18, -26, 0, -10); g.bezierCurveTo(18, -26, 30, -2, 0, 18); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-9, -9, 5, 3, -.6, 0, 7); g.fill(); }
  if (k === 'z') { g.font = 'bold 46px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = 'rgba(20,24,40,.7)'; g.strokeText('Z', 0, 2); g.fillStyle = '#dfe8ff'; g.fillText('Z', 0, 2); }
  if (k === 'goccia') { g.fillStyle = '#a9d8ff'; g.beginPath(); g.moveTo(0, -22); g.bezierCurveTo(14, -2, 14, 18, 0, 18); g.bezierCurveTo(-14, 18, -14, -2, 0, -22); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-4, 6, 3, 5, 0, 0, 7); g.fill(); }
  if (k === 'scintilla') { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 28); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.25, '#9fe7ff'); gr.addColorStop(1, 'rgba(80,170,255,0)'); g.fillStyle = gr; g.fillRect(-32, -32, 64, 64); g.strokeStyle = '#e8fbff'; g.lineWidth = 3; g.beginPath(); g.moveTo(-14, -18); g.lineTo(2, -2); g.lineTo(-4, 2); g.lineTo(14, 18); g.stroke(); }
  if (k === 'onde') { g.strokeStyle = '#e9e2d4'; g.lineCap = 'round'; [10, 19, 28].forEach((r, i) => { g.globalAlpha = 1 - i * .25; g.lineWidth = 4; g.beginPath(); g.arc(-18, 0, r, -.7, .7); g.stroke(); }); g.globalAlpha = 1; g.strokeStyle = '#e06a5a'; g.lineWidth = 5; g.beginPath(); g.moveTo(-20, 20); g.lineTo(22, -20); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; TEX[k] = t; return t;
}
function piastrine(T, k, n, dim) {
  const g = new T.Group();
  for (let i = 0; i < n; i++) {
    const m = new T.Sprite(new T.SpriteMaterial({ map: tex(T, k), transparent: true, depthWrite: false, opacity: 0 }));
    m.userData = { f: i / n, a: Math.random() * Math.PI * 2, r: Math.random(), d: dim * (.8 + Math.random() * .4) };
    m.scale.setScalar(dim); g.add(m);
  }
  return g;
}

// ---------- pezzi ----------
function stella(T) {
  const sh = new T.Shape();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? .022 : .055, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  return new T.ShapeGeometry(sh);
}
const CREA = {
  stordito(T) {
    const g = new T.Group(), geo = stella(T), mat = new T.MeshBasicMaterial({ color: 0xffd75a, side: T.DoubleSide, transparent: true, opacity: .95, depthWrite: false });
    for (let i = 0; i < 3; i++) { const m = new T.Mesh(geo, mat); m.userData.i = i; g.add(m); }
    return g;
  },
  avvelenato(T) {
    const g = new T.Group(), geo = new T.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 7; i++) {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x8fe36a, transparent: true, opacity: 0, depthWrite: false }));
      m.userData = { f: i / 7, a: Math.random() * Math.PI * 2, r: .5 + Math.random() * .4, d: .018 + Math.random() * .016 };
      g.add(m);
    }
    return g;
  },
  afferrato: (T, s) => creaCatene(T, s),
  affascinato: T => piastrine(T, 'cuore', 4, .085),
  privo: T => piastrine(T, 'z', 3, .1),
  indebolimento: T => piastrine(T, 'goccia', 3, .05),
  spaventato: T => piastrine(T, 'goccia', 5, .04),
  paralizzato: T => piastrine(T, 'scintilla', 7, .09),
  assordato: T => piastrine(T, 'onde', 2, .17),
  accecato(T, s) {                                           // una benda scura intorno agli occhi
    const r = .108 * Math.max(.6, Math.min(1.5, altezza(s) / 1.75));
    const m = new T.Mesh(new T.CylinderGeometry(r, r * .96, r * .45, 28, 1, true), new T.MeshStandardMaterial({ color: 0x3a2e26, roughness: .85, side: T.DoubleSide }));
    const nodo = new T.Mesh(new T.SphereGeometry(r * .22, 10, 8), m.material); nodo.position.set(0, 0, -r * 1.02); m.add(nodo);   // il nodo dietro la testa
    const g = new T.Group(); g.add(m); g.userData.r = r; return g;
  },
  incapacitato(T, s) {                                       // alone grigio, spezzato, che gira piano sopra la testa
    const g = new T.Group(), r = .16 * Math.max(.6, Math.min(1.5, altezza(s) / 1.75));
    const mat = new T.MeshBasicMaterial({ color: 0xb8b2a8, transparent: true, opacity: .55, depthWrite: false });
    for (let i = 0; i < 6; i++) { const m = new T.Mesh(new T.TorusGeometry(r, .008, 6, 16, Math.PI / 4.5), mat); m.rotation.set(Math.PI / 2, 0, i / 6 * Math.PI * 2); g.add(m); }
    return g;
  },
  trattenuto(T, s) {                                         // una corda avvolta a spirale intorno alle gambe
    const R = (s.R || .63) * .24, h = altezza(s) * .34, giri = 5, pts = [];
    for (let i = 0; i <= 120; i++) { const u = i / 120, a = u * giri * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a) * R * (1 - .2 * Math.sin(u * Math.PI)) * (1 + .08 * Math.sin(a * 2.3)), .05 + u * h + Math.sin(a * 1.7) * .015, Math.sin(a) * R * .8)); }
    const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 240, .011, 6, false), new T.MeshStandardMaterial({ color: 0x8a6a42, roughness: .95 }));
    const g = new T.Group(); g.add(m); return g;
  },
};
function creaCatene(T, s) {
  // una catena vera: maglie ovali (anelli allungati) incastrate, una dritta e una di taglio, tutto intorno alla vita,
  // con un pezzo che pende sul fianco
  const g = new T.Group(), R = (s.R || .63) * .4, L = .062, passo = L * .62;
  const geo = new T.TorusGeometry(.024, .0075, 6, 14), mat = new T.MeshStandardMaterial({ color: 0x6a655c, metalness: .9, roughness: .35 });
  const maglia = (pos, dir, i) => {
    const m = new T.Mesh(geo, mat);
    m.scale.set(1.55, 1, 1);                               // ovale lungo la catena
    m.position.copy(pos);
    m.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), dir);
    if (i % 2) m.rotateX(Math.PI / 2);                    // una sì e una no di taglio: si incastrano
    g.add(m);
  };
  const n = Math.round(Math.PI * 2 * R / passo);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    maglia(new T.Vector3(Math.cos(a) * R, Math.sin(a * 3) * .012, Math.sin(a) * R), new T.Vector3(-Math.sin(a), 0, Math.cos(a)), i);
  }
  for (let i = 1; i <= 6; i++) {                           // il capo che pende sul fianco destro
    const p = new T.Vector3(R * 1.02 + Math.sin(i * .5) * .01, -i * passo, .02 * i * .3);
    maglia(p, new T.Vector3(0, -1, 0), i + 1);
  }
  g.position.y = altezza(s) * .55;
  return g;
}

function togli(s, k) {
  const o = s.condFx && s.condFx[k]; if (!o) return;
  s.grp.remove(o);
  o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });
  delete s.condFx[k];
}

// dopo ogni aggiornamento delle pedine: mette e toglie i pezzi secondo le condizioni (on = animazioni accese)
export function aggiornaCond3d(T, s, conds, on, mov) {
  // on = effetti (piastrine, catena, colori…), mov = movimenti del modello (cade, in ginocchio, barcolla…, e fermo)
  s.condFx = s.condFx || {};
  s.prono = mov && conds.has('prono');
  // animazione del modello per la condizione (creature3d.js): la più forte se ce n'è più d'una
  s.condAn = !mov ? '' : conds.has('privo') ? 'svenuto' : conds.has('incapacitato') ? 'inginocchiato' : conds.has('stordito') ? 'stordito'
    : conds.has('spaventato') ? 'spaventato' : conds.has('avvelenato') || conds.has('indebolimento') ? 'ferito' : conds.has('affascinato') ? 'affascinato'
    : conds.has('accecato') ? 'cieco' : '';
  if (s.cr) { s.cr.prono = s.prono; s.cr.cond = s.condAn; }
  for (const k in CREA) {
    const vuoi = on && conds.has(k);
    if (vuoi && !s.condFx[k]) { s.condFx[k] = CREA[k](T, s); s.grp.add(s.condFx[k]); }
    else if (!vuoi && s.condFx[k]) togli(s, k);
  }
  s.pietra = on && conds.has('pietrificato');
  s.fermo3 = mov && (conds.has('pietrificato') || conds.has('paralizzato'));
  s.veleno = on && conds.has('avvelenato');
  s.invis = on && conds.has('invisibile');
  s.sbiadito = on && conds.has('indebolimento') ? Math.min(.6, .12 * (Number(s.livIndeb) || 1)) : 0;
  if (s.cr && (s.pietra || s.veleno || s.invis || s.sbiadito || s.cr.matC)) materiali(s);
}

// la testa del modello (anche in ginocchio o a terra), nelle coordinate della sagoma
const _v = [];
function testa(s, T) {
  if (!_v.length) _v.push(new T.Vector3());
  const o = s.cr && s.cr.ossa && s.cr.ossa.head;
  if (o) { o.getWorldPosition(_v[0]); s.grp.worldToLocal(_v[0]); return _v[0]; }
  return _v[0].set(0, aTerra(s) ? .22 : altezza(s), 0);
}

// a ogni fotogramma (t in secondi)
export function tickCond3d(s, t, dt, T) {
  const fx = s.condFx || {}, h = altezza(s);
  if (s.cr && (s.cr.prono !== s.prono || s.cr.cond !== s.condAn)) { s.cr.prono = s.prono; s.cr.cond = s.condAn; }
  if (s.cr && !s.cr.matC && (s.pietra || s.veleno || s.invis || s.sbiadito)) materiali(s);
  const tp = testa(s, T), giu = aTerra(s), sc = Math.max(.6, Math.min(1.5, h / 1.75));
  if (fx.stordito) {
    fx.stordito.position.set(tp.x, tp.y + .2 * sc, tp.z);
    fx.stordito.children.forEach(m => {
      const a = t * 2.2 + m.userData.i * Math.PI * 2 / 3, r = .17 * sc;
      m.position.set(Math.cos(a) * r, Math.sin(t * 3 + m.userData.i) * .02, Math.sin(a) * r);
      m.rotation.set(0, -a, t * 3);
    });
  }
  if (fx.avvelenato) {
    fx.avvelenato.children.forEach(m => {
      const u = m.userData, f = (u.f + t * .28) % 1, y = (giu ? .1 : h * .35) + f * (giu ? .5 : h * .7);
      m.position.set(Math.cos(u.a + f * 2) * u.r * (s.R || .63) * .7, y, Math.sin(u.a + f * 2) * u.r * (s.R || .63) * .7);
      m.scale.setScalar(u.d * (.6 + f * .8));
      m.material.opacity = Math.sin(f * Math.PI) * .7;
    });
  }
  if (fx.afferrato) { fx.afferrato.rotation.y = Math.sin(t * .6) * .12; fx.afferrato.position.y = giu ? .12 : h * .55; }
  if (fx.affascinato) fx.affascinato.children.forEach(m => {        // cuori che salgono dondolando dalla testa
    const u = m.userData, f = (u.f + t * .32) % 1;
    m.position.set(tp.x + Math.sin(u.a + f * 5) * .12 * sc, tp.y + .05 + f * .45 * sc, tp.z + Math.cos(u.a) * .06);
    m.scale.setScalar(u.d * sc * (.7 + .5 * Math.sin(f * Math.PI)));
    m.material.opacity = Math.min(1, Math.sin(f * Math.PI) * 1.4) * .9;
  });
  if (fx.privo) fx.privo.children.forEach((m, i) => {               // Z che salgono di sbieco, sempre più grandi
    const f = (m.userData.f + t * .22) % 1;
    m.position.set(tp.x + f * .22 * sc, tp.y + .08 + f * .4 * sc, tp.z);
    m.scale.setScalar(m.userData.d * sc * (.6 + f * .9));
    m.material.opacity = Math.sin(f * Math.PI) * .95; m.material.rotation = -.3 + Math.sin(t + i) * .1;
  });
  if (fx.indebolimento) fx.indebolimento.children.forEach(m => {   // gocce che scendono piano dalla fronte
    const u = m.userData, f = (u.f + t * .4) % 1;
    m.position.set(tp.x + Math.cos(u.a) * .09 * sc, tp.y + .02 - f * .32 * sc, tp.z + Math.sin(u.a) * .09 * sc);
    m.material.opacity = Math.sin(f * Math.PI) * .85;
  });
  if (fx.spaventato) fx.spaventato.children.forEach(m => {         // goccioline che schizzano via dalla testa
    const u = m.userData, f = (u.f + t * .9) % 1;
    m.position.set(tp.x + Math.cos(u.a) * (.06 + f * .22) * sc, tp.y + .1 * sc + Math.sin(f * Math.PI) * .12 * sc - f * .08, tp.z + Math.sin(u.a) * (.06 + f * .22) * sc);
    m.material.opacity = (1 - f) * .9;
    if (f < .03) u.a = Math.random() * Math.PI * 2;
  });
  if (fx.paralizzato) fx.paralizzato.children.forEach(m => {       // scintille che si accendono qua e là sul corpo
    const u = m.userData, f = (u.f + t * 1.6) % 1;
    if (f < .05) { u.a = Math.random() * Math.PI * 2; u.r = Math.random(); }
    m.position.set(Math.cos(u.a) * (s.R || .63) * .35, (giu ? .1 + u.r * .25 : .15 + u.r * h * .85), Math.sin(u.a) * (s.R || .63) * .35);
    m.scale.setScalar(u.d * sc * (f < .5 ? 1 : .6));
    m.material.opacity = f < .35 ? 1 - f / .35 * .3 : Math.max(0, .7 - (f - .35) * 2.2);
  });
  if (fx.assordato) fx.assordato.children.forEach((m, i) => {      // onde ai lati della testa che si spengono
    const f = (m.userData.f + t * .5) % 1, lato = i ? -1 : 1;
    m.position.set(tp.x + lato * (.14 + f * .06) * sc, tp.y + .02, tp.z);
    m.material.rotation = lato > 0 ? 0 : Math.PI; m.scale.setScalar(m.userData.d * sc * (.8 + f * .4));
    m.material.opacity = Math.sin(f * Math.PI) * .9;
  });
  if (fx.accecato) {                                                // la benda sta sugli occhi e gira con la testa
    const o = s.cr && s.cr.ossa && s.cr.ossa.head;
    fx.accecato.position.set(tp.x, tp.y + (o ? .075 * sc : -.06), tp.z);
    if (o) { const q = new T.Quaternion(); o.getWorldQuaternion(q); const qg = new T.Quaternion(); s.grp.getWorldQuaternion(qg); fx.accecato.quaternion.copy(qg.invert().multiply(q)); }
  }
  if (fx.incapacitato) { fx.incapacitato.position.set(tp.x, tp.y + .2 * sc, tp.z); fx.incapacitato.rotation.y = t * .5; }
  if (fx.trattenuto) fx.trattenuto.position.y = giu ? -.3 : 0;
  if (s.cr && s.cr.matC) {
    const kP = s.pietra ? 1 : s.sbiadito || 0, kV = s.veleno && !s.pietra ? .55 + Math.sin(t * 2.4) * .2 : 0;
    const op = s.invis ? .28 + Math.sin(t * 3.1) * .08 + Math.sin(t * 7.3) * .04 : 1;
    s.cr.matC.forEach(m => {
      const u = m.userData.cond; u.uPietra.value += (kP - u.uPietra.value) * Math.min(1, dt * 3); u.uVeleno.value += (kV - u.uVeleno.value) * Math.min(1, dt * 4);
      const tr = s.invis || m.userData.tr0;
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !s.invis; m.needsUpdate = true; }
      m.opacity = s.invis ? op : m.userData.op0;
    });
    s.cr.mix.timeScale = s.fermo3 ? Math.max(0, s.cr.mix.timeScale - dt * 2) : Math.min(1, s.cr.mix.timeScale + dt * 2);
  }
}
