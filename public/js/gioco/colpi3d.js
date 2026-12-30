// Attacchi in 3D: l'attaccante fa il colpo (fendente, affondo, arco o pugni), il bersaglio para, schiva o lo subisce,
// con gli effetti all'impatto: lampo sul corpo, pausa d'impatto, numero dei danni e un segno per tipo di danno
// (taglio luminoso per i taglienti, stella per i perforanti, onda e polvere per i contundenti). Sul critico: taglio
// dorato, stella, scossa della visuale e reazione forte. Lo vedono tutti allo stesso modo (attacchi.js decide quando).
import { v3 } from './modelli3d.js';
import { azione, aDueMani } from './creature3d.js';
import { iconPaths } from '../icone.js';
import { hooks } from './stato.js';

// puntatore a forma di spada (punta in alto a sinistra) mentre si sceglie il bersaglio: lo usa anche attacchi.js
export const SPADA_CUR = (() => {
  // l'icona «mischia» del gioco (stesso stile delle altre), oro con il bordo scuro; la punta in alto a destra
  const d = iconPaths('mischia').map(x => '<path d="' + x + '"/>').join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 512 512"><g fill="#e2b35a" stroke="#1b1408" stroke-width="30" paint-order="stroke" stroke-linejoin="round">' + d + '</g></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") 30 2, crosshair';
})();
const CLIP = { fendente: ['AttFendente', .58], affondo: ['AttAffondo', .5], arco: ['AttArco', .55], pugni: ['AttPugni', .35], magia: ['Incanto', .42] };
// attacchi a distanza: un proiettile vola da chi attacca al bersaglio (frecce, armi lanciate, incantesimi)
const DISTANZA = new Set(['arco', 'magia']);
// lancio: in mano un'arma che non è un arco o una balestra (giavellotto, tridente, ascia, pugnale…)
const lancia = A => !!(A.cr && A.cr.arma && A.cr.act.Lancio && !/^(arco|balestra)/.test(A.cr.arma) && A.cr.armi.length);
const now = () => performance.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
// animazione a fotogrammi; finisce comunque dopo «dur» anche se la pagina non disegna (scheda in secondo piano), così
// gli attacchi in coda non restano bloccati e non arrivano in ritardo
const anima = (dur, f) => new Promise(ok => {
  const t0 = now(); let fine = false;
  const chiudi = () => { if (fine) return; fine = true; f(1); ok(); };
  const g = () => { if (fine) return; const u = Math.min(1, (now() - t0) / dur); if (u >= 1) return chiudi(); f(u); requestAnimationFrame(g); };
  setTimeout(chiudi, dur + 150); g();
});

// pedine che stanno subendo un attacco (vista3d.js lo chiede qui): tieni = fino all'impatto non cade;
// reaz = fino a fine reazione niente sussulto automatico quando scendono i PF (la reazione la fa l'attacco)
export const tieni = {}, reaz = {};

// punto sullo schermo di un punto 3D
function schermo(p) {
  const c = v3.renderer.domElement, r = c.getBoundingClientRect(), q = p.clone().project(v3.camera);
  return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height, q.z < 1];
}
// numeri e scritte che salgono sopra il bersaglio (li vedono tutti)
export function scritta(punto, html, cls, dur = 1300) {
  const e = document.createElement('div'); e.className = 'fxN ' + cls; e.innerHTML = html; document.body.appendChild(e);
  anima(dur, u => {
    const [x, y, ok] = schermo(punto()); const k = u < .12 ? .6 + u / .12 * .7 : 1.3 - Math.min(.3, (u - .12) * 1.5);
    e.style.left = x + 'px'; e.style.top = (y - 10 - u * 60) + 'px'; e.style.opacity = !ok ? 0 : u < .7 ? 1 : 1 - (u - .7) / .3;
    e.style.transform = 'translate(-50%,-50%) scale(' + k + ')';
  }).then(() => e.remove());
}

/* ---------- texture degli effetti (disegnate una volta) ---------- */
let TX = null;
function texture() {
  if (TX) return TX;
  const T = v3.T, tela = f => { const c = document.createElement('canvas'); c.width = c.height = 256; f(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  TX = {
    taglio: tela(x => { x.shadowColor = '#ffb04a'; x.shadowBlur = 18; const g = x.createLinearGradient(0, 40, 0, 216); g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(.5, '#fffaf0'); g.addColorStop(1, 'rgba(255,190,90,0)');
      x.fillStyle = g; x.beginPath(); x.arc(110, 128, 96, -1.25, 1.25); x.arc(70, 128, 74, 1.05, -1.05, true); x.closePath(); x.fill(); }),
    stella: tela(x => { x.shadowColor = '#ffcf7a'; x.shadowBlur = 14; const g = x.createRadialGradient(128, 128, 4, 128, 128, 118); g.addColorStop(0, '#ffffff'); g.addColorStop(.35, '#fff0c8'); g.addColorStop(1, 'rgba(255,170,70,0)');
      x.fillStyle = g; x.beginPath(); const n = 12; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? 16 : (i % 4 ? 70 : 118), a = i * Math.PI / n; x.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } x.closePath(); x.fill(); }),
    anello: tela(x => { x.strokeStyle = '#fff3d6'; x.lineWidth = 10; x.shadowColor = '#ffb04a'; x.shadowBlur = 14; x.beginPath(); x.arc(128, 128, 104, 0, 7); x.stroke(); }),
    fumo: tela(x => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 126); g.addColorStop(0, 'rgba(170,150,120,.75)'); g.addColorStop(1, 'rgba(120,105,85,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }),
  };
  return TX;
}
function sprite(tx, p, add = true) {
  const T = v3.T, sm = new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false, blending: add ? T.AdditiveBlending : T.NormalBlending });
  const s = new T.Sprite(sm); s.position.copy(p); s.renderOrder = 999; v3.scene.add(s); return s;
}
const via = s => { v3.scene.remove(s); s.material.dispose(); };

// taglio luminoso (armi taglienti): mezzaluna che si apre lungo il fendente
function fxTaglio(p, U, k = 1, col = 0xffffff) {
  const s = sprite(texture().taglio, p); s.material.color.set(col); s.material.rotation = -.6;
  anima(300, u => { const e = u < .3 ? u / .3 : 1; s.scale.setScalar(U * k * (.5 + .7 * e)); s.material.opacity = u < .35 ? 1 : 1 - (u - .35) / .65; }).then(() => via(s));
}
// stella d'impatto (perforanti, frecce e tutto il resto): scoppio breve e appuntito con un anello
function fxStella(p, U, k = 1, col = 0xffffff) {
  const s = sprite(texture().stella, p), r = sprite(texture().anello, p); s.material.color.set(col); s.material.rotation = Math.random() * 3;
  anima(220, u => { s.scale.setScalar(U * k * (u < .25 ? .2 + u / .25 * .55 : .75)); s.material.opacity = u < .3 ? 1 : 1 - (u - .3) / .7; }).then(() => via(s));
  anima(320, u => { r.scale.setScalar(U * k * (.15 + u * .75)); r.material.opacity = .8 * (1 - u); }).then(() => via(r));
}
// onda e polvere (contundenti): anello a terra sotto i piedi e sbuffi di polvere
function fxOnda(p, piedi, U, k = 1) {
  const T = v3.T, g = new T.Mesh(new T.RingGeometry(.8, 1, 48), new T.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
  g.rotation.x = -Math.PI / 2; g.position.set(piedi.x, .03, piedi.z); v3.scene.add(g);
  anima(480, u => { g.scale.setScalar(U * k * (.2 + u * .9)); g.material.opacity = .7 * (1 - u); }).then(() => { v3.scene.remove(g); g.geometry.dispose(); g.material.dispose(); });
  fxStella(p, U, .55 * k);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.28 + Math.random() * .4, f = sprite(texture().fumo, new T.Vector3(piedi.x, .1 * U, piedi.z), false), d0 = [Math.cos(a), Math.sin(a)];
    anima(750, u => { const d = U * k * (.15 + u * .55); f.position.set(piedi.x + d0[0] * d, U * (.08 + u * .25), piedi.z + d0[1] * d); f.scale.setScalar(U * k * (.25 + u * .45)); f.material.opacity = .55 * (1 - u); }).then(() => via(f));
  }
}
// scia della lama durante il colpo (la lama va lungo +Z del supporto dell'arma)
function scia(cr, durata) {
  const h = cr && cr.armi && cr.armi[0]; if (!h) return;
  const T = v3.T, N = 14, tips = [], bases = [], geo = new T.BufferGeometry(), pos = new Float32Array(N * 6), al = new Float32Array(N * 2), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(idx); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('al', new T.BufferAttribute(al, 1));
  const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: 'attribute float al; varying float vA; void main(){ vA=al; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(1.0,0.85,0.55,vA*vA*0.55);}' });
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; v3.scene.add(mesh);
  anima(durata, u => {
    tips.unshift(h.localToWorld(new T.Vector3(0, 0, .92))); bases.unshift(h.localToWorld(new T.Vector3(0, 0, .55))); if (tips.length > N) { tips.pop(); bases.pop(); }
    for (let i = 0; i < N; i++) { const t = tips[Math.min(i, tips.length - 1)], b = bases[Math.min(i, bases.length - 1)]; pos.set([t.x, t.y, t.z], i * 6); pos.set([b.x, b.y, b.z], i * 6 + 3); al[i * 2] = (1 - i / N) * (u < .85 ? 1 : (1 - u) / .15); al[i * 2 + 1] = 0; }
    geo.attributes.position.needsUpdate = true; geo.attributes.al.needsUpdate = true;
  }).then(() => { v3.scene.remove(mesh); geo.dispose(); mat.dispose(); });
}
// freccia con la scia, dall'arciere al bersaglio
function freccia(A, B, U) {
  const T = v3.T, G = new T.Group(), legno = new T.MeshStandardMaterial({ color: 0x7a5533 }), ferro = new T.MeshStandardMaterial({ color: 0xb9c2c9, metalness: .8, roughness: .3 });
  G.add(new T.Mesh(new T.CylinderGeometry(.008, .008, .7, 6), legno));
  const pu = new T.Mesh(new T.ConeGeometry(.022, .08, 8), ferro); pu.position.y = .39; G.add(pu);
  for (let i = 0; i < 3; i++) { const p = new T.Mesh(new T.PlaneGeometry(.035, .1), new T.MeshStandardMaterial({ color: 0xd9d2c0, side: T.DoubleSide })); p.position.y = -.3; p.rotation.y = i * Math.PI / 3; G.add(p); }
  G.scale.setScalar(U);
  const p0 = new T.Vector3(A.pos[0], .95 * U, A.pos[1]), p1 = new T.Vector3(B.pos[0], (B.cr ? B.cr.h * .6 : U), B.pos[1]);
  G.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), p1.clone().sub(p0).normalize()); v3.scene.add(G);
  const tr = new T.Line(new T.BufferGeometry().setFromPoints([p0, p0]), new T.LineBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: .6 })); v3.scene.add(tr);
  const dur = durFreccia(A, B, U);
  return anima(dur, u => { G.position.lerpVectors(p0, p1, u); tr.geometry.setFromPoints([p0.clone().lerp(p1, Math.max(0, u - .35)), G.position.clone()]); tr.material.opacity = .6 * (1 - u * .5); })
    .then(() => { v3.scene.remove(tr); tr.geometry.dispose(); setTimeout(() => { v3.scene.remove(G); G.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }, 900); });
}
// l'arma lanciata: una copia di quella in mano vola al bersaglio, girando se non è da punta (ascia, martello)
function armaVola(A, B, U) {
  const T = v3.T, src = A.cr.armi[0], G = new T.Group(), w = src.clone(true);
  src.updateWorldMatrix(true, true); const sc = new T.Vector3(); src.getWorldScale(sc);
  w.position.set(0, 0, 0); w.quaternion.identity(); w.scale.copy(sc); G.add(w);
  const punta = A.cr.asta, p0 = new T.Vector3(A.pos[0], 1.5 * U, A.pos[1]), p1 = new T.Vector3(B.pos[0], (B.cr ? B.cr.h * .6 : U), B.pos[1]);
  const dir = p1.clone().sub(p0).normalize(); v3.scene.add(G); src.visible = false;
  const dur = durFreccia(A, B, U) * 1.3, ax = new T.Vector3().crossVectors(dir, new T.Vector3(0, 1, 0)).normalize();
  return anima(dur, u => {
    G.position.lerpVectors(p0, p1, u); G.position.y += Math.sin(u * Math.PI) * .35 * U;
    // da punta: la punta (asse Z della presa) verso il bersaglio; le altre girano su se stesse
    if (punta) G.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), dir);
    else G.quaternion.setFromAxisAngle(ax, u * Math.PI * 4);
  }).then(() => { setTimeout(() => { v3.scene.remove(G); src.visible = true; }, 500); });
}
// l'incantesimo: una sfera di luce dalla mano al bersaglio, con una scia
function sfera(A, B, U) {
  const T = v3.T, G = new T.Mesh(new T.SphereGeometry(.09 * U, 16, 12), new T.MeshBasicMaterial({ color: 0xbfe3ff }));
  const alone = new T.Mesh(new T.SphereGeometry(.2 * U, 16, 12), new T.MeshBasicMaterial({ color: 0x7ab8ff, transparent: true, opacity: .35, depthWrite: false }));
  G.add(alone);
  const p0 = new T.Vector3(A.pos[0], 1.25 * U, A.pos[1]), p1 = new T.Vector3(B.pos[0], (B.cr ? B.cr.h * .6 : U), B.pos[1]);
  const tr = new T.Line(new T.BufferGeometry().setFromPoints([p0, p0]), new T.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: .7 }));
  v3.scene.add(G); v3.scene.add(tr);
  return anima(durFreccia(A, B, U), u => { G.position.lerpVectors(p0, p1, u); alone.scale.setScalar(1 + Math.sin(u * 20) * .15); tr.geometry.setFromPoints([p0.clone().lerp(p1, Math.max(0, u - .3)), G.position.clone()]); })
    .then(() => { [G, tr].forEach(o => { v3.scene.remove(o); o.geometry.dispose(); }); alone.geometry.dispose(); });
}
// incantesimo ad area: il gesto di chi lo lancia (le braccia in alto, poi giù)
hooks.incantoArea = id => incantoArea(id);
export function incantoArea(id) {
  const A = v3.standees[id];
  if (v3.on && A && A.cr && A.cr.act.IncantoArea && A.cr.cur !== 'Death') azione(A.cr, 'IncantoArea');
}
const durFreccia = (A, B, U) => Math.min(600, 120 + Math.hypot(A.pos[0] - B.pos[0], A.pos[1] - B.pos[1]) / U * 60);
// lampo sul corpo del bersaglio (rosso: colpito, oro: critico)
function lampo(cr, col, dur) {
  if (!cr) return;
  const ms = []; cr.obj.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { if (!o.userData.mc) { o.material = o.material.clone(); o.userData.mc = 1; } ms.push(o.material); } });
  const c = new v3.T.Color(col);
  anima(dur, u => ms.forEach(m => m.emissive.copy(c).multiplyScalar((1 - u) * .5))).then(() => ms.forEach(m => m.emissive.setRGB(0, 0, 0)));
}
// pausa d'impatto: le due creature quasi ferme per un attimo
function pausa(crs, ms) { crs.forEach(c => { if (c) c.mix.timeScale = .06; }); setTimeout(() => crs.forEach(c => { if (c) c.mix.timeScale = 1; }), ms); }
// scossa della visuale sul critico
function scossa(ms, px) {
  const c = v3.renderer && v3.renderer.domElement; if (!c) return;
  anima(ms, u => { const k = (1 - u) * px; c.style.transform = 'translate(' + ((Math.random() - .5) * k).toFixed(1) + 'px,' + ((Math.random() - .5) * k).toFixed(1) + 'px)'; }).then(() => { c.style.transform = ''; });
}
// chi ha dichiarato un attacco si gira verso il bersaglio mentre aspetta il Master
export function giraContro(da, a) {
  const A = v3.standees[da], B = v3.standees[a] || (a === v3.viewer ? finto(a) : null);
  if (v3.on && A && B && A.pos && B.pos) gira(A, B);
}
const gira = (A, B) => { if (A.cr) A.cr.want = Math.atan2(B.pos[0] - A.pos[0], B.pos[1] - A.pos[1]); };

/* L'attacco in scena. a = { da, a, kind, tipo }, e = { colpito, cri, danni, forte (colpo pesante) }
   impatto(): chiamata nel momento del colpo (il Master toglie lì i PF). Restituisce una promessa che finisce col colpo. */
// la pedina con cui guardo (prima persona) non ha una sagoma: al suo posto un punto alla sua casella
function finto(id) { const p = v3.posDi && v3.posDi(id); return p ? { pos: p, cr: null, io: true } : null; }
// numero sopra una pedina in 3D (danni delle aree, attacchi.js): false se la pedina non si vede
export function numero3D(id, html, cls, dur) {
  const B = v3.standees[id] || (id === v3.viewer ? finto(id) : null);
  if (!v3.on || !B || !B.pos) return false;
  const U = B.cr ? B.cr.h / 1.75 : 1;
  scritta(() => testa(B, U), html, cls, dur);
  return true;
}
export async function attacco3D(a, e, impatto) {
  const A = v3.standees[a.da] || (a.da === v3.viewer ? finto(a.da) : null), B = v3.standees[a.a] || (a.a === v3.viewer ? finto(a.a) : null);
  if (!v3.on || !A || !B || !A.pos || !B.pos) { if (impatto) impatto(); return false; }
  const U = (A.cr || B.cr) ? (A.cr || B.cr).h / 1.75 : 1;      // le misure degli effetti seguono la taglia
  tieni[a.a] = reaz[a.a] = now() + 8000;
  gira(A, B); gira(B, A);
  await wait(250);
  let [clip, imp] = CLIP[a.kind] || CLIP.pugni;
  if (a.kind === 'magia' && !(A.cr && A.cr.act.Incanto)) [clip, imp] = CLIP.arco;
  const lancio = a.kind === 'arco' && lancia(A);
  if (lancio) [clip, imp] = ['Lancio', .45];
  // arma impugnata a due mani: in asta (lancia, tridente, alabarda) un affondo; le altre un colpo dall'alto (due varianti),
  // e sul critico il colpo pesante
  if (A.cr && aDueMani(A.cr) && (a.kind === 'fendente' || a.kind === 'affondo')) {
    if (A.cr.asta && A.cr.act.AttAsta) [clip, imp] = ['AttAsta', .33];
    else if (e.cri && A.cr.act.Att2ManiCrit) [clip, imp] = ['Att2ManiCrit', .5];
    else [clip, imp] = Math.random() < .5 || !A.cr.act.Att2ManiB ? ['Att2Mani', .5] : ['Att2ManiB', .78];
  }
  const volo = (A2, B2, U2) => a.kind === 'magia' ? sfera(A2, B2, U2) : lancio ? armaVola(A2, B2, U2) : freccia(A2, B2, U2);
  const d = A.cr ? azione(A.cr, clip) : 0;
  if (d && (a.kind === 'fendente' || a.kind === 'affondo') && A.cr.arma) setTimeout(() => scia(A.cr, d * 1000 * .4), d * 1000 * Math.max(0, imp - .22));
  const tImp = d ? d * imp * 1000 : 250;
  if (!e.colpito) {                                       // mancato: parata con un'arma in mano, altrimenti schivata
    // per chi guarda, il gesto di difesa deve arrivare insieme al colpo: la schivata dà il meglio a metà (parte 0,6 s
    // prima), la parata verso un terzo (0,5 s prima); con l'arco si conta l'arrivo della freccia
    const para = B.cr && B.cr.arma && !DISTANZA.has(a.kind) && B.cr.act.Parata, prima = para ? 500 : 600;
    const difesa = () => { if (B.cr) azione(B.cr, para ? 'Parata' : 'Schivata'); };
    if (DISTANZA.has(a.kind)) {
      await wait(tImp); const df = durFreccia(A, B, U);
      setTimeout(difesa, Math.max(0, df - prima)); await volo(A, B, U); await wait(Math.max(0, prima - df));
    } else { await wait(Math.max(0, tImp - prima)); difesa(); await wait(Math.min(prima, tImp)); }
    if (para) pausa([A.cr, B.cr], 70);
    scritta(() => testa(B, U), para ? 'Parato' : 'Mancato', para ? 'par' : 'man');
    delete tieni[a.a]; reaz[a.a] = now() + 1500;
    if (impatto) impatto();
    await wait(d ? d * (1 - imp) * 1000 : 400);
    return true;
  }
  await wait(tImp);
  if (DISTANZA.has(a.kind)) await volo(A, B, U);
  const T = v3.T, p = new T.Vector3(B.pos[0] + (A.pos[0] - B.pos[0]) * .25, (B.cr ? B.cr.h : 1.75 * U) * .62, B.pos[1] + (A.pos[1] - B.pos[1]) * .25), piedi = new T.Vector3(B.pos[0], 0, B.pos[1]);
  const cri = !!e.cri, tipo = String(a.tipo || '').toLowerCase();
  pausa([A.cr, B.cr], cri ? 140 : 80);
  lampo(B.cr, cri ? 0xffc84a : 0xff3a1a, cri ? 380 : 260);
  if (/tagli/.test(tipo)) fxTaglio(p, U, cri ? 1.5 : 1, cri ? 0xffd27a : 0xffffff);
  else if (/contund/.test(tipo)) fxOnda(p, piedi, U, cri ? 1.4 : 1);
  else fxStella(p, U, cri ? 1.4 : 1);
  if (cri) { fxStella(p, U, 1.1, 0xffd27a); scossa(300, 14); }
  scritta(() => testa(B, U), (cri ? 'CRITICO!<br>' : '') + '−' + (e.danni || 0) + (tipo ? '<small>' + tipo.replace(/[<>&"]/g, '') + '</small>' : ''), cri ? 'cri' : 'dan', cri ? 1700 : 1300);
  if (B.io) dolore(cri);                                  // colpito io (prima persona): lo schermo si arrossa
  delete tieni[a.a]; reaz[a.a] = now() + 2500;
  if (impatto) impatto();
  if (B.cr && !e.morto && B.cr.cur !== 'Death') { if (cri || e.forte) azione(B.cr, 'ColpoForte'); else { const h = B.cr.act.Hit; if (h) { h.reset(); h.setEffectiveWeight(1); h.play(); h.fadeOut(.7); } } }
  await wait(d ? d * (1 - imp) * 1000 + 300 : 600);
  return true;
}
// sopra la testa; per la pedina con cui guardo, davanti agli occhi un po' in basso
function testa(s, U) {
  if (s.io) { const c = v3.camera, d = new v3.T.Vector3(); c.getWorldDirection(d); return c.position.clone().addScaledVector(d, 1.6).add(new v3.T.Vector3(0, -.25, 0)); }
  return new v3.T.Vector3(s.pos[0], (s.cr ? s.cr.h : 1.75 * U) * 1.08, s.pos[1]);
}
function dolore(cri) {
  const d = document.createElement('div'); d.className = 'fxDolore' + (cri ? ' cri' : ''); document.body.appendChild(d);
  setTimeout(() => d.remove(), 900);
}

/* ---------- mira in 3D: puntatore a mirino e anello rosso sotto la pedina che si punta ---------- */
let M = null;
export function mira3D(da) {
  if (M) { M.c.removeEventListener('pointermove', M.f); M.c.style.cursor = ''; if (M.r) { v3.scene.remove(M.r); M.r.geometry.dispose(); M.r.material.dispose(); } cancelAnimationFrame(M.raf); M = null; }
  if (!da || !v3.on || !v3.renderer) return;
  const T = v3.T, c = v3.renderer.domElement;
  const r = new T.Mesh(new T.RingGeometry(.55, .7, 48), new T.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, depthWrite: false, side: T.DoubleSide }));
  r.rotation.x = -Math.PI / 2; r.visible = false; r.renderOrder = 998; v3.scene.add(r);
  M = { c, r, id: '', raf: 0, f: e => {
    const b = c.getBoundingClientRect();
    v3.ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), v3.camera);
    const h = v3.ray.intersectObjects(v3.tokGrp.children, true).find(x => x.object.userData.tokId);
    M.id = h && h.object.userData.tokId !== da ? h.object.userData.tokId : '';
  } };
  c.style.cursor = SPADA_CUR; c.addEventListener('pointermove', M.f);
  const giro = () => {
    if (!M) return;
    const s = M.id && v3.standees[M.id];
    M.r.visible = !!(s && s.pos);
    if (s && s.pos) {                                     // sotto il modello (le animazioni lo spostano un po' dalla casella)
      const k = .8 + .12 * Math.sin(now() / 120), h = s.cr && s.cr.ossa && s.cr.ossa.hips, w = h ? h.getWorldPosition(new T.Vector3()) : null;
      M.r.position.set(w ? w.x : s.pos[0], .05, w ? w.z : s.pos[1]); M.r.scale.setScalar(k * (s.ht ? s.ht / 1.6 : 1));
    }
    M.raf = requestAnimationFrame(giro);
  };
  giro();
}
