// Vista 3D in prima persona (portata dal vecchio Tavolo D&D).
// Giocatori: guardano dalla propria pedina (visuale trascinando il mouse) e si spostano cliccando le caselle del
// pavimento; il percorso gira intorno a muri, porte chiuse e (per i giocatori) oggetti. Master: telecamera libera (W A S D, Q/E),
// clic su una pedina per selezionarla, clic su una porta per aprirla o chiuderla. Tieni premuto: ping.
// La libreria three.js si scarica dal web solo quando si apre la vista 3D.
import { ic, iconPaths } from '../icone.js';
import { $, vp, S, tid, isGm, grid, on, emit, select, toast, esc, initials, hooks } from './stato.js';
import { v3, k3, WALL_H, WALL_T, EYE, cnv, stoneSet, buildProp, liftOf } from './modelli3d.js';
import { wallPiece, wallBlock, doorPanel, pillar, pesoStile, stileMuro, stilePorta, tickPulse, ORGANICI } from './muristili.js';
const FORMA_PIENA = st => !['palizzata', 'grata', 'muretto', 'staccionata', 'roccia', 'graticcio'].includes(st);
import { setTool } from './menu.js';
import { toggleDoor } from './muri.js';
import { onProp } from './oggetti.js';
import { areaGeom, sendPing } from './disegni.js';
import { fxOf, fxTile } from './effetti.js';
import { fxParticles, fxTick3d, softEdgeTex, fxFloorMat } from './fx3d.js';
import { animOn, durataPasso } from './animazioni.js';
import { stepField } from './percorso.js';
import { MV, passaSopra, scegli, puntiPercorso, tracciato, caselleRaggiunte, perche } from './movimento.js';
import { terrenoVisibile, tratteggio } from './terreno.js';
import { initLights3D, applyLights3D, flickerLights3D } from './luci3d.js';
import { tickFlames } from './fiamme3d.js';
import { tickVivi } from './vivi3d.js';
import { inizioFotogramma, fineFotogramma, contaUpdate } from './diag3d.js';
import { modelloDi, creaCreatura, tickCreatura, colpita, liberaCreatura, giraVerso, armaCreatura, armaDi, luceCreatura, azione } from './creature3d.js';
// luce della pedina in 3D (luci.js, campo luce.k): in mano (torcia, candela, lanterna) o alone sull'arma (incantesimi)
const MANO = /^(torcia|candela|lente|lampada|lanterna)$/;
const luceDi = t => {
  const l = t && t.luce, k = l && l.k, lm = t && t.st && typeof t.st.lm === 'string' && MANO.test(t.st.lm) ? t.st.lm : '';
  if (k && MANO.test(k)) return k + (k === 'lanterna' && l.sch ? ':s' : '');    // accesa (dall'oggetto in mano o dal Master)
  if (lm) return lm + ':x';                                                      // in mano ma spenta
  return k && /^(luce|fiamma|giorno)$/.test(k) ? 'alone:' + k : '';
};
// torcia e candela occupano la mano sinistra: niente scudo né seconda arma in mano (lo scudo non conta, attacchi.js)
const armaCon = t => { const a = armaDi(t); return /^(torcia|candela)(:|$)/.test(luceDi(t)) ? (a === 'scudo' ? '' : a.replace(/\+(scudo|una)$/, '')) : a; };
const armaELuce = (cr, t) => armaCreatura(cr, armaCon(t)).then(() => luceCreatura(cr, luceDi(t)));
import { tieni, reaz, SPADA_CUR } from './colpi3d.js';
import { canMove, moveTo, isDown, tokColor, setFacing, viaDi, soloConMuovi, AVVISO_MUOVI } from './pedine.js';
import { view, barRows } from './barre.js';
import { pointVisible, segVisible, exploring } from './nebbia.js';
import { condList } from './condizioni.js';
import { aggiornaCond3d, tickCond3d } from './cond3d.js';
import { cleanDs } from './tirimorte.js';

const HOLD_MS = 600;
const MOVE_MAX_STEPS = 80;       // fin dove si calcola il percorso (in caselle)
// Si guarda, si aprono le porte e ci si sposta cliccando sulle caselle del pavimento (stessa griglia del 2D).
// Unità: metri. 1 casella = 1,5 m. Il punto (x, y) della mappa in pixel diventa (x*k, 0, y*k).
const THREE_URLS = ['https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js',
                    'https://unpkg.com/three@0.160.0/build/three.module.min.js'];

async function loadThree() {
  if (v3.T) return v3.T;
  for (const u of THREE_URLS) {
    try { v3.T = await import(u); return v3.T; } catch (e) { /* prova la fonte successiva */ }
  }
  throw new Error('Non riesco a caricare la grafica 3D (serve la connessione a internet)');
}

async function toggle3D() {
  if (v3.on) return exit3D();
  try {
    toast('Preparazione della vista 3D…');
    const T = await loadThree();
    if (!v3.renderer) init3D(T);
    v3.on = true; S.mode3d = true;
    v3.salta = true;     // rientrando in 3D le pedine sono già dove stanno ora: niente camminate di spostamenti vecchi
    vp.classList.add('mode3d');
    menuScompare();
    $('view3dBtn').innerHTML = ic('mappa') + ' Torna al 2D';
    setTool('move');
    v3.floorKey = ''; v3.wallsKey = ''; v3.propsKey = ''; v3.emaKey = ''; v3.drawKey = '';
    if (!isGm()) v3.fov = 95;                    // il giocatore entra con la visuale più larga (tutto «zoomato indietro»)
    resetViewer(true);
    update3D();
    resize3D();
    // i materiali si preparano tutti prima del primo fotogramma (sul PC in parallelo): niente scatti all'inizio
    if (v3.renderer.compileAsync) {
      v3.renderer.domElement.style.visibility = 'hidden';
      v3.compila = [];                             // materiali tolti mentre si preparano: si buttano dopo (three li sta guardando)
      try { await v3.renderer.compileAsync(v3.scene, v3.camera); } catch (e) { /* si prepareranno al primo disegno */ }
      v3.compila.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); v3.compila = null;
      v3.renderer.domElement.style.visibility = '';
      if (!v3.on) return;
    }
    v3.lastT = performance.now();
    emit('modo3d');
    requestAnimationFrame(loop3D);
  } catch (e) { toast(e.message || 'Errore 3D', true); }
}
// telecamera libera: l'ultima posizione si ricorda per ogni scena (anche dopo aver ricaricato la pagina)
const CAM_KEY = 'tv_cam3d';
function camSaved() { try { return JSON.parse(localStorage.getItem(CAM_KEY) || '{}'); } catch (e) { return {}; } }
function saveCam() {
  if (v3.viewer || !v3.free || !S.scene) return;
  const all = camSaved(), f = v3.free, r = n => Math.round(n * 1000) / 1000;
  all[S.scene] = { x: r(f.x), y: r(f.y), z: r(f.z), yaw: r(v3.yaw), pitch: r(v3.pitch), fov: v3.fov };
  try { localStorage.setItem(CAM_KEY, JSON.stringify(all)); } catch (e) { /* memoria del browser piena o bloccata */ }
}
window.addEventListener('pagehide', () => { if (v3.on) saveCam(); });
const FLOOR_Y = 0.15;                          // la telecamera libera scende fin quasi al pavimento
// zoom della telecamera libera: si avvicina (o allontana) lungo la direzione in cui guarda
function dolly(amount) {
  const f = v3.free; if (!f) return;
  const step = amount * Math.max(0.25, Math.min(4, f.y * 0.35 + 0.2));
  const cp = Math.cos(v3.pitch);
  f.x += -Math.sin(v3.yaw) * cp * step; f.z += -Math.cos(v3.yaw) * cp * step;
  f.y = Math.max(FLOOR_Y, Math.min(60, f.y + Math.sin(v3.pitch) * step));
}
function exit3D() {
  saveCam();
  v3.on = false; S.mode3d = false;
  clearHover3D(); cancelHold3D();
  vp.classList.remove('mode3d');
  $('view3dBtn').innerHTML = ic('vista3d') + ' Vista 3D';
  if (S.tool === 'props') setTool('move');      // gli oggetti si modificano solo in 3D
  emit('modo3d');
}

function init3D(T) {
  const r = new T.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.domElement.id = 'c3d';
  vp.appendChild(r.domElement);
  v3.renderer = r;
  // chi disegna davvero: se il browser non usa la scheda video (accelerazione spenta o scheda esclusa dopo un errore)
  // il 3D lo fa il processore, va a scatti e lo porta al 100%: lo diciamo subito, con cosa fare
  try {
    const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    v3.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    if (/swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(v3.gpu)) {
      toast('Il browser sta disegnando il 3D senza la scheda video (' + v3.gpu.replace(/\s*\(.*$/, '').slice(0, 40) + '): andrà a scatti. In Chrome: Impostazioni → Sistema → attiva «Usa l\'accelerazione grafica», poi riavvia il browser', true);
    }
  } catch { v3.gpu = ''; }
  const sc = new T.Scene();
  sc.background = new T.Color(0x0d0c0a);
  sc.fog = new T.Fog(0x0d0c0a, 18, 70);
  v3.scene = sc;
  v3.camera = new T.PerspectiveCamera(v3.fov, 1, 0.05, 400);
  v3.camera.rotation.order = 'YXZ';
  // illuminazione di base (si abbassa con l'illuminazione della scena) e luci vere sulle sorgenti: luci3d.js
  const hemi = new T.HemisphereLight(0xfff2dd, 0x2a241c, 1.05); sc.add(hemi);
  const dl = new T.DirectionalLight(0xfff4e6, 0.9); dl.position.set(18, 30, 12); sc.add(dl);
  const dl2 = new T.DirectionalLight(0xcfd8ff, 0.3); dl2.position.set(-15, 20, -18); sc.add(dl2);
  initLights3D(T, sc, r, hemi, dl, dl2);
  v3.floorGrp = new T.Group(); v3.wallGrp = new T.Group(); v3.tokGrp = new T.Group(); v3.hlGrp = new T.Group();
  sc.add(v3.floorGrp, v3.wallGrp, v3.tokGrp, v3.hlGrp);
  v3.stoneSet = stoneSet(512, 8, 4);          // pietra dei muri, con rilievo
  v3.stone = v3.stoneSet.map;
  v3.ray = new T.Raycaster();

  // guardarsi intorno trascinando; clic senza trascinare = aprire/chiudere una porta
  const cv = r.domElement;
  let dragL = null;
  // costruzione in 3D (costruisci3d.js): se il Master sta costruendo, il puntatore lo gestisce lei quando serve
  const B = () => hooks.build3d && hooks.build3d.active() ? hooks.build3d : null;
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (B() && B().context(e)) return;
    const r = cv.getBoundingClientRect();
    v3.ray.setFromCamera(new v3.T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
    const th = v3.ray.intersectObjects(v3.tokGrp.children, true)[0], id = th && th.object.userData.tokId;
    if (id && hooks.tokMenu) hooks.tokMenu(id, e.clientX, e.clientY);
  });
  cv.addEventListener('pointerdown', e => {
    if (S.pinching) return;
    if (B() && B().down(e)) { cv.setPointerCapture(e.pointerId); return; }
    if (giraStart(e)) { cv.setPointerCapture(e.pointerId); return; }    // maniglia per girare la creatura
    if (e.button === 0 && tokDragStart(e)) { cv.setPointerCapture(e.pointerId); return; }
    dragL = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    cv.setPointerCapture(e.pointerId);
    if (e.button === 0) startHold3D(e);
  });
  cv.addEventListener('pointermove', e => {
    if (gira3) return giraMove(e);
    if (tokDrag) return tokDragMove(e);
    if (B() && B().move(e, !!dragL)) return;
    if (!dragL) { hover3D(e); hoverStandee(e); return; }
    const dx = e.clientX - dragL.x, dy = e.clientY - dragL.y;
    if (Math.hypot(e.clientX - dragL.sx, e.clientY - dragL.sy) > 6) cancelHold3D();
    if (Math.abs(dx) + Math.abs(dy) > 3) dragL.moved = true;
    v3.yaw -= dx * 0.005; v3.pitch = v3.alto ? Math.max(-1.45, Math.min(-.5, v3.pitch - dy * 0.005)) : Math.max(-1.3, Math.min(1.3, v3.pitch - dy * 0.005));
    dragL.x = e.clientX; dragL.y = e.clientY;
  });
  cv.addEventListener('pointerup', e => {
    if (gira3) return giraEnd();
    if (tokDrag) return tokDragEnd(e);
    if (S.pinching) { dragL = null; return; }
    if (B() && B().up(e, dragL)) { dragL = null; return; }
    const pinged = hold3 && hold3.fired; cancelHold3D();
    if (dragL && !dragL.moved && !pinged && e.button !== 2) click3D(e);   // dopo un ping il rilascio non conta come clic
    dragL = null;
    if (e.pointerType !== 'touch') hover3D(e);    // col dito non c'è il «passarci sopra»: la casella la mostra il tocco
  });
  cv.addEventListener('pointercancel', () => { cancelHold3D(); dragL = null; tokDragStop(); gira3 = null; arco3D(null); });
  cv.addEventListener('pointerleave', e => { if (!dragL && e.pointerType !== 'touch') clearHover3D(); });
  cv.addEventListener('wheel', e => {
    e.preventDefault(); if (B() && B().wheel(e)) return;
    if (!v3.viewer && v3.free) dolly(e.deltaY > 0 ? -1 : 1);        // telecamera libera: si avvicina davvero, fino al pavimento
    else if (v3.alto) v3.orb = Math.max(ORB_MIN, Math.min(ORB_MAX, v3.orb * (e.deltaY > 0 ? 1.12 : 1 / 1.12)));   // dall'alto: più vicino o lontano
    else v3.fov = Math.max(20, Math.min(95, v3.fov + (e.deltaY > 0 ? 4 : -4)));
  }, { passive: false });
  // pizzico con due dita (camera.js): dita che si allontanano = zoom avanti
  hooks.zoom3d = f => {
    if (!v3.viewer && v3.free) dolly(Math.log(f) * 6);
    else if (v3.alto) v3.orb = Math.max(ORB_MIN, Math.min(ORB_MAX, v3.orb / f));
    else v3.fov = Math.max(20, Math.min(95, v3.fov / f));
  };
  hooks.cancel3dLook = () => { cancelHold3D(); dragL = null; };
  window.addEventListener('keydown', e => { if (v3.on && !e.target.closest('input,textarea,select,[contenteditable]')) v3.keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', e => { v3.keys[e.key.toLowerCase()] = false; });
  new ResizeObserver(() => { if (v3.on) resize3D(); }).observe(vp);
  $('viewSel').onchange = e => {
    const v = e.target.value, alto = v.startsWith('alto:');
    v3.viewer = alto ? v.slice(5) : v; v3.alto = alto; salvaModo(); resetViewer(false); e.target.blur();
  };
}
function resize3D() {
  const w = vp.clientWidth, h = vp.clientHeight;
  v3.renderer.setSize(w, h, false);
  v3.renderer.domElement.style.width = w + 'px'; v3.renderer.domElement.style.height = h + 'px';
  v3.camera.aspect = w / Math.max(1, h); v3.camera.updateProjectionMatrix();
  // si ridisegna subito: cambiare dimensione svuota l'immagine, e fino al fotogramma dopo si vedeva nero
  if (v3.scene) v3.renderer.render(v3.scene, v3.camera);
}


/* ---------- immagine della mappa per il pavimento ---------- */
// Per disegnarla in 3D il browser deve poterla leggere: lo Storage deve permetterlo (impostazione CORS, una tantum).
const imgCache = {};
function loadImg(src) {
  if (!imgCache[src]) imgCache[src] = new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return imgCache[src];
}

/* ---------- pavimento: mappa + griglia leggera + nebbia ---------- */
async function buildFloor() {
  const m = S.board, g = grid();
  // finché la nebbia della scena non è arrivata, per i giocatori il pavimento è tutto coperto
  const fogAll = !isGm() && !S.fogLoaded;
  const tv = terrenoVisibile() ? S.terreno.cells.length + (S.terreno.vis === false ? 'n' : 'v') + S.terreno.cells.join(';') : '';
  const key = [m.mapUrl, m.w, m.h, g.size, g.ox, g.oy, isGm(), S.fog.on, fogAll, S.fog.rev.length, S.fog.rev.join(';'), tv].join('|');
  if (key === v3.floorKey) return;
  v3.floorKey = key;
  let img = null;
  if (m.mapUrl) {
    // mappa diversa da quella di prima (cambio di scena): subito un pavimento senza immagine, niente avanzi
    if (v3.floorMap !== m.mapUrl) drawFloor(null, fogAll);
    img = await loadImg(m.mapUrl).catch(() => null);
    if (key !== v3.floorKey) return;            // nel frattempo è cambiato qualcosa
    if (!img && !v3.warnedCors) { v3.warnedCors = true; toast('La mappa non si vede in 3D: lo Storage non permette ancora al browser di leggerla (impostazione CORS)', true); }
  }
  drawFloor(img, fogAll);
  v3.floorMap = m.mapUrl;
}
function drawFloor(img, fogAll) {
  const T = v3.T, m = S.board, g = grid();
  const maxSide = 4096, sc = Math.min(1, maxSide / Math.max(m.w, m.h));
  const c = document.createElement('canvas'); c.width = Math.round(m.w * sc); c.height = Math.round(m.h * sc);
  const x = c.getContext('2d');
  if (img) x.drawImage(img, 0, 0, c.width, c.height);
  else { x.fillStyle = '#3b3428'; x.fillRect(0, 0, c.width, c.height); }
  x.scale(sc, sc);
  x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 1 / sc;
  x.beginPath();
  for (let gx = g.ox; gx <= m.w; gx += g.size) { x.moveTo(gx, g.oy); x.lineTo(gx, m.h); }
  for (let gy = g.oy; gy <= m.h; gy += g.size) { x.moveTo(g.ox, gy); x.lineTo(m.w, gy); }
  x.stroke();
  // terreno difficile (terreno.js): la stessa tinta tratteggiata della 2D, sotto la nebbia; nascosto lo vede solo il Master
  if (terrenoVisibile()) {
    const a = S.terreno.vis === false ? .55 : 1;
    S.terreno.cells.forEach(k => {
      const [cc, rr] = k.split(',').map(Number), px = g.ox + cc * g.size, py = g.oy + rr * g.size;
      x.fillStyle = 'rgba(214,160,72,' + (.16 * a) + ')'; x.fillRect(px, py, g.size, g.size);
      tratteggio(x, px, py, g.size, a);
    });
  }
  if (fogAll) { x.fillStyle = '#000'; x.fillRect(0, 0, m.w, m.h); }
  else if (S.fog.on) {                           // nebbia di guerra: trasparente per il Master, nera per i giocatori
    const rev = new Set(S.fog.rev);
    x.fillStyle = isGm() ? 'rgba(10,10,30,.45)' : '#000';
    const cols = Math.ceil((m.w - g.ox) / g.size), rows = Math.ceil((m.h - g.oy) / g.size);
    for (let cc = 0; cc < cols; cc++) for (let rr = 0; rr < rows; rr++)
      if (!rev.has(cc + ',' + rr)) x.fillRect(g.ox + cc * g.size, g.oy + rr * g.size, g.size + .5, g.size + .5);
    if (!isGm()) { x.fillRect(0, 0, m.w, g.oy); x.fillRect(0, 0, g.ox, m.h); }
  }
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const k = k3(), W = m.w * k, H = m.h * k;
  v3.floorGrp.clear();
  const pl = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshStandardMaterial({ map: tex, roughness: 1 }));
  pl.rotation.x = -Math.PI / 2; pl.position.set(W / 2, 0, H / 2);
  v3.floorGrp.add(pl); v3.floorMesh = pl;
  applyLights3D(true);
  // terreno scuro tutto intorno, per non "cadere nel vuoto"
  const ground = new T.Mesh(new T.PlaneGeometry(W + 400, H + 400), new T.MeshStandardMaterial({ color: 0x14110d, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, -0.02, H / 2);
  v3.floorGrp.add(ground);
}


function buildProps() {
  const props = (S.props || []).filter(o => isGm() || pointVisible(o.x, o.y));   // ai giocatori niente oggetti nella nebbia
  const key = JSON.stringify([props, grid().size]);
  if (key === v3.propsKey) return;
  v3.propsKey = key;
  if (!v3.propGrp) { v3.propGrp = new v3.T.Group(); v3.scene.add(v3.propGrp); }
  v3.propGrp.clear();
  v3.flames = [];
  props.forEach(o => { const G = buildProp(o, liftOf(o, props)); G.userData.propId = o.id; v3.propGrp.add(G); });   // gli oggetti piccoli salgono sui mobili
  if (hooks.build3d) hooks.build3d.rebuilt();
}

/* ---------- muri, porte, finestre ---------- */
function buildWalls() {
  const T = v3.T, k = k3();
  const walls = (S.walls || []).filter(w => isGm() || segVisible(w));          // ai giocatori niente muri nella nebbia
  const key = JSON.stringify([walls, grid().size, isGm()]);
  if (key === v3.wallsKey) return;
  v3.wallsKey = key;
  v3.wallGrp.clear();
  v3.doorMeshes = [];
  v3.slidingDoors = [];
  const joints = {};
  const box = (len, h, t, mat) => new T.Mesh(new T.BoxGeometry(len, h, t), mat);
  const glassMat = new T.MeshStandardMaterial({ color: 0x9fd3ff, transparent: true, opacity: .25, roughness: .1 });
  const secretMat = new T.MeshStandardMaterial({ color: 0x8a6cc8, transparent: true, opacity: .55 });
  // lo stile di un muro vicino (per l'architrave delle porte): il primo muro che tocca un'estremità
  const near = w => { const o = (S.walls || []).find(o => o.id !== w.id && o.t === 'wall' && [[w.x1, w.y1], [w.x2, w.y2]].some(([px, py]) =>
    (Math.abs(o.x1 - px) < 1 && Math.abs(o.y1 - py) < 1) || (Math.abs(o.x2 - px) < 1 && Math.abs(o.y2 - py) < 1))); return o ? stileMuro(o) : 'pietra'; };
  const joint = (x, z, st) => {
    const key = x.toFixed(2) + ',' + z.toFixed(2), j = joints[key];
    if (!j || pesoStile(st) > pesoStile(j[2])) joints[key] = [x, z, st];
  };
  walls.forEach(w => {
    const x1 = w.x1 * k, z1 = w.y1 * k, x2 = w.x2 * k, z2 = w.y2 * k;
    const len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.01) return;
    const grp = new T.Group(), a = -Math.atan2(z2 - z1, x2 - x1);
    grp.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    grp.rotation.y = a;
    const add = (mesh, y) => { mesh.position.y = y; grp.add(mesh); return mesh; };
    const st = w.t === 'door' || w.t === 'window' ? near(w) : stileMuro(w);    // porte e finestre: lo stile del muro accanto
    // lunghezza esatta: niente sovrapposizioni tra pareti (causavano lo sfarfallio agli angoli)
    if (w.t === 'wall') grp.add(wallPiece(T, v3, st, len, WALL_H, WALL_T, { x: (x1 + x2) / 2, z: (z1 + z2) / 2, a }));
    else if (w.t === 'window') {
      grp.add(wallBlock(T, v3, st, len, 1, WALL_T, 0.5));
      grp.add(wallBlock(T, v3, st, len, WALL_H - 2.2, WALL_T, 2.2 + (WALL_H - 2.2) / 2));
      add(box(len, 1.2, 0.04, glassMat), 1.6);
    } else {   // porta scorrevole (o porta segreta vista dal Master): aperta, scorre dentro il muro accanto
      const sp = stilePorta(w), molle = w.t !== 'secret' && ORGANICI.has(sp);
      // carne e membrana: la porta è un pezzo di parete alto come il muro, niente architrave
      const lintel = molle ? new T.Group() : wallBlock(T, v3, st, len, WALL_H - 2.4, WALL_T, 2.4 + (WALL_H - 2.4) / 2); grp.add(lintel);
      let panel;
      if (w.t === 'secret') panel = box(len * 0.96, 2.4, 0.08, secretMat), panel.position.y = 1.2;
      else {
        panel = new T.Group();
        const d = doorPanel(T, v3, sp, len * 0.96, 2.4, { len, H: WALL_H, Tk: WALL_T, place: { x: (x1 + x2) / 2, z: (z1 + z2) / 2, a } });
        panel.add(d); panel.userData.apri = d.userData.apri;
      }
      // scorre verso il lato dove c'è un altro muro (così sparisce dentro); se non ce n'è, verso la fine
      const touches = (px, py) => (S.walls || []).some(o => o.id !== w.id && ((Math.abs(o.x1 - px) < 1 && Math.abs(o.y1 - py) < 1) || (Math.abs(o.x2 - px) < 1 && Math.abs(o.y2 - py) < 1)));
      const dir = touches(w.x2, w.y2) ? 1 : touches(w.x1, w.y1) ? -1 : 1;
      const apri = panel.userData && panel.userData.apri;           // carne e membrana: non scorrono, si aprono da sole
      const target = apri ? (w.open ? 1 : 0) : w.open ? dir * len * 0.98 : 0;
      v3.doorPos = v3.doorPos || {};
      const start = v3.doorPos[w.id] !== undefined ? v3.doorPos[w.id] : target;
      if (apri) apri(start); else panel.position.x = start;
      v3.doorPos[w.id] = start;                       // ricordato subito: quando la porta cambia, i muri si ricostruiscono e l'animazione parte da qui
      panel.userData = { wallId: w.id, slide: target, apri, at: start };
      grp.add(panel);
      lintel.userData.wallId = w.id;               // l'architrave resta cliccabile anche a porta aperta
      panel.traverse(o => { if (o.isMesh) { o.userData.wallId = w.id; v3.doorMeshes.push(o); } });
      v3.doorMeshes.push(lintel);
      v3.slidingDoors.push(panel);
    }
    v3.wallGrp.add(grp);
    const js = w.t === 'wall' ? st : (FORMA_PIENA(st) ? st : 'pietra');
    joint(x1, z1, js); joint(x2, z2, js);
  });
  // un pilastro su ogni giuntura e su ogni estremità: copre l'incastro tra le pareti (forma secondo lo stile)
  Object.values(joints).forEach(([x, z, st]) => {
    const p = pillar(T, v3, st, WALL_H, WALL_T); if (!p) return;
    p.position.x = x; p.position.z = z;
    v3.wallGrp.add(p);
  });
}

/* ---------- sagome delle pedine ---------- */
function standeeTexture(t, img) {
  const T = v3.T, W = 256, H = 336;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = tokColor(t); x.beginPath(); x.roundRect(0, 0, W, H, 18); x.fill();
  x.fillStyle = '#1c1812'; x.beginPath(); x.roundRect(10, 10, W - 20, W - 20, 12); x.fill();
  if (img) { x.save(); x.beginPath(); x.roundRect(10, 10, W - 20, W - 20, 12); x.clip(); x.drawImage(img, 10, 10, W - 20, W - 20); x.restore(); }
  else {
    x.fillStyle = '#2b261e'; x.beginPath(); x.arc(W / 2, W / 2, 90, 0, 7); x.fill();
    x.strokeStyle = tokColor(t); x.lineWidth = 8; x.stroke();
    x.fillStyle = '#fff'; x.font = 'bold 84px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(t.name ? initials(t.name) : '?', W / 2, W / 2 + 4);
  }
  // targhetta del nome (vuota se ai giocatori il nome della creatura è nascosto)
  x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(10, W - 4, W - 20, H - W - 6);
  if (t.name) {
    x.fillStyle = '#fff'; x.font = 'bold 30px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let name = t.name; while (x.measureText(name).width > W - 30 && name.length > 3) name = name.slice(0, -2) + '…';
    x.fillText(name, W / 2, W + (H - W) / 2 - 4);
  }
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
// La pedina va verso la sua casella a passo costante (come il 2D, animazioni.js durataPasso): stessa durata per tutto
// il tragitto, tappe del percorso tracciato comprese. Vale per le sagome e per la pedina con cui guardo (v3.io).
function cammino(s, t, W) {
  const g = grid();
  s.target = W(t.x, t.y);
  if (!s.pos || v3.salta) { s.pos = s.target.slice(); s.queue = null; }
  if (s.cell && (s.cell[0] !== t.x || s.cell[1] !== t.y)) {
    s.queue = viaDi(t, s.cell).map(([x, y]) => W(x, y)).concat([s.target]);
    let L = 0, p0 = s.pos; s.queue.forEach(p => { L += Math.hypot(p[0] - p0[0], p[1] - p0[1]); p0 = p; });
    const cas = L / (g.size * k3());                       // caselle da percorrere
    if (cas > 60) { s.pos = s.target.slice(); s.queue = null; s.vel = 0; }   // salto enorme (altra stanza, teletrasporto)
    else s.vel = L / (durataPasso(cas) / 1000);            // metri al secondo
  }
  s.cell = [t.x, t.y];
}
// un fotogramma di cammino: passo costante, una tappa dopo l'altra (un fotogramma lungo può superarne una)
function passo(s, dt) {
  let step = dt * (s.vel || 3 * grid().size * k3());
  while (step > 0 && s.queue && s.queue.length) {
    const q = s.queue[0], ex = q[0] - s.pos[0], ez = q[1] - s.pos[1], d = Math.hypot(ex, ez);
    if (d <= step) { s.pos[0] = q[0]; s.pos[1] = q[1]; s.queue.shift(); step -= d; } else { s.pos[0] += ex / d * step; s.pos[1] += ez / d * step; step = 0; }
  }
  if (!s.queue || !s.queue.length) { s.pos[0] = s.target[0]; s.pos[1] = s.target[1]; }
}
function syncTokens() {
  const T = v3.T, g = grid(), k = k3();
  const ids = new Set();
  S.tokens.forEach(t => {
    if (t.id === v3.viewer && !v3.alto) {           // in prima persona la mia pedina non la vedo: sono io
      if (!v3.io || v3.io.id !== t.id) v3.io = { id: t.id };   // ma cammina, e la telecamera va con lei
      const h = (t.size || 1) / 2; cammino(v3.io, t, (x, y) => [(g.ox + (x + h) * g.size) * k, (g.oy + (y + h) * g.size) * k]);
      return;
    }
    ids.add(t.id);
    let s = v3.standees[t.id];
    // il nome non c'è: cambiando i PF di un mostro, per un attimo il nome (dati riservati) può mancare, e ricreare il
    // modello lo farebbe rialzare; un nome nuovo ridisegna solo l'etichetta della sagoma (più sotto)
    const look = [tokColor(t), t.img, t.size, !!t.hidden, modelloDi(t)].join('|');
    if (!s || s.look !== look) {
      if (s) { v3.tokGrp.remove(s.grp); liberaCreatura(s.cr); }
      const size = t.size || 1, wd = size * 1.5 * 0.85, ht = wd * 1.31;
      const grp = new T.Group();
      const base = new T.Mesh(new T.CylinderGeometry(size * 1.5 * 0.42, size * 1.5 * 0.45, 0.06, 32), new T.MeshStandardMaterial({ color: tokColor(t) }));
      base.position.y = 0.03; grp.add(base);
      const mat = new T.MeshStandardMaterial({ map: standeeTexture(t, null), side: T.DoubleSide, transparent: true, opacity: t.hidden ? 0.5 : 1, roughness: .7 });
      // la sagoma è appesa a un perno sul bordo inferiore: così, a terra, cade all'indietro e resta sdraiata
      const pivot = new T.Group(); pivot.rotation.order = 'YXZ'; pivot.position.y = 0.06; grp.add(pivot);
      const card = new T.Mesh(new T.PlaneGeometry(wd, ht), mat);
      card.position.y = ht / 2; pivot.add(card);
      v3.tokGrp.add(grp);
      // a terra la sagoma resta sdraiata sopra la sua base, rimpicciolita per starci dentro: niente pezzi
      // sotto la base, sotto gli oggetti vicini o nelle caselle accanto
      const R = size * 1.5 * 0.42, lieK = Math.min(1, 0.92 * 2 * R / ht);
      s = v3.standees[t.id] = { id: t.id, grp, pivot, card, look, pos: null, fall: 0, yaw: 0, ht, lieK, R, nm: t.name || '', imgEl: null };
      grp.traverse(o => { o.userData.tokId = t.id; });
      if (t.img) {                                 // immagine della pedina: arriva dallo Storage (serve il CORS, come la mappa)
        const tok = Object.assign({}, t), me = s;
        loadImg(t.img).then(img => {
          if (img && v3.standees[tok.id] === me) { me.imgEl = img; mat.map.dispose(); mat.map = standeeTexture(Object.assign(tok, { name: me.nm }), img); mat.needsUpdate = true; }
        }).catch(() => {});
      }
      // creatura 3D animata: appena il modello è arrivato la sagoma diventa invisibile (resta per il clic,
      // le condizioni e i tiri contro la morte); se il modello non arriva resta la sagoma
      const mod = modelloDi(t);
      if (mod) {
        const me = s, op = mat.opacity;
        creaCreatura(T, mod, size, grp).then(cr => {
          if (!cr) return;
          if (v3.standees[t.id] !== me) { grp.remove(cr.holder); liberaCreatura(cr); return; }
          cr.obj.traverse(o => { o.userData.tokId = t.id; if (o.isMesh && t.hidden) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = op; } });
          me.cr = cr; mat.colorWrite = false; mat.depthWrite = false; mat.needsUpdate = true;
          base.visible = false;                    // la base colorata resta solo per la sagoma
          const now = S.tokens.find(x => x.id === t.id);
          if (now && typeof now.fy === 'number') giraVerso(cr, now.fy);
          cr.tokId = t.id; armaELuce(cr, now || t).catch(e => console.warn('arma 3D', e));   // l'arma (e la luce) in mano
          if (now) standeeBars(me, now);           // il nome sopra la testa, ora che c'è il modello
        }).catch(e => console.warn('creatura 3D', mod.slice(0, 80), e));
      }
    }
    if (t.name && t.name !== s.nm) {            // nome cambiato: solo l'etichetta (un nome vuoto per un attimo non conta)
      s.nm = t.name; const m = s.card.material; m.map.dispose(); m.map = standeeTexture(t, s.imgEl); m.needsUpdate = true;
    }
    const half = (t.size || 1) / 2, W = (x, y) => [(g.ox + (x + half) * g.size) * k, (g.oy + (y + half) * g.size) * k];
    cammino(s, t, W);
    s.down = isDown(t);
    // colpita: sussulta (se è dentro un attacco in scena, la reazione la fa l'attacco al momento dell'impatto)
    if (s.cr && typeof t.hp === 'number' && typeof s.lastHp === 'number' && t.hp < s.lastHp && !s.down && !(reaz[t.id] > performance.now())) colpita(s.cr);
    s.lastHp = t.hp;
    if (s.cr && typeof t.fy === 'number' && t.fy !== s.lastFy) giraVerso(s.cr, t.fy);   // chi la impersona ha girato la visuale
    s.lastFy = t.fy;
    if (s.cr) armaELuce(s.cr, t).catch(() => {});   // arma o luce cambiata (finestra della pedina o plancia)
    standeeBars(s, t);
    standeeConds(s, t);
    // un gesto recente (bere una pozione, plancia.js): l'animazione una volta, se i movimenti dei modelli sono accesi
    if (t.gesto && t.gesto.ts !== s.gestoTs) {
      const nuovo = s.gestoTs !== undefined && Date.now() - t.gesto.ts < 15000; s.gestoTs = t.gesto.ts;
      if (nuovo && t.gesto.k === 'bere' && s.cr && s.cr.act.Bere && animOn('condMod') && !s.down) azione(s.cr, 'Bere');
    } else if (s.gestoTs === undefined) s.gestoTs = t.gesto ? t.gesto.ts : 0;
    { const cl = condList(t), ex = cl.find(k => k.c === 'indebolimento'); s.livIndeb = ex ? ex.lvl : 0;
      aggiornaCond3d(T, s, new Set(cl.map(k => k.c)), animOn('cond'), animOn('condMod')); }   // animazioni delle condizioni (cond3d.js)
    standeeDs(s, t);
    turnRing(s, t);
    if (s.card.material.color) s.card.material.color.setHex(s.down ? 0x777777 : 0xffffff);
  });
  v3.salta = false;
  Object.keys(v3.standees).forEach(id => { if (!ids.has(id)) { v3.tokGrp.remove(v3.standees[id].grp); liberaCreatura(v3.standees[id].cr); delete v3.standees[id]; } });
}

/* ---------- chi guarda ---------- */
function viewerOptions() {
  const sel = $('viewSel'), mine = S.tokens.filter(t => isGm() || t.owner === S.user.uid);
  // giocatori: ogni pedina dall'alto (la telecamera gira attorno alla pedina) o in prima persona
  const opts = (isGm() ? [['', 'Telecamera libera']].concat(mine.map(t => [t.id, t.name])) : mine.flatMap(t => [['alto:' + t.id, t.name + ' · dall\'alto'], [t.id, t.name + ' · prima persona']]));
  const key = JSON.stringify(opts);
  if (sel.dataset.k !== key) {
    sel.dataset.k = key;
    sel.innerHTML = opts.map(o => '<option value="' + o[0] + '">' + esc(o[1]) + '</option>').join('');
  }
  if (!isGm() && !opts.length) sel.innerHTML = '<option value="">Telecamera libera</option>';
  sel.value = (v3.alto ? 'alto:' : '') + v3.viewer;
}
// visuale scelta dal giocatore (dall'alto o prima persona), ricordata in questo browser
const MODO_KEY = 'tv_vista3d_' + tid;
function salvaModo() { try { localStorage.setItem(MODO_KEY, v3.alto ? 'alto' : 'prima'); } catch (e) { /* niente */ } }
function modoSalvato() { try { return localStorage.getItem(MODO_KEY) !== 'prima'; } catch (e) { return true; } }
// il giocatore con più personaggi passa a un altro (plancia.js): la telecamera lo segue, con la stessa visuale
hooks.pgAttivo = id => {
  if (!v3.on || isGm() || v3.viewer === id) return;
  const t = S.tokens.find(x => x.id === id);
  if (!t || t.owner !== S.user.uid) return;
  v3.viewer = id; resetViewer(false); viewerOptions();
};
function resetViewer(first) {
  if (first) {
    const own = S.tokens.find(t => t.owner === S.user.uid);
    v3.viewer = isGm() ? '' : (own ? own.id : '');        // il Master parte dalla telecamera libera
    v3.alto = !isGm() && modoSalvato();                   // il giocatore dall'alto, se non ha scelto la prima persona
  }
  const t = S.tokens.find(x => x.id === v3.viewer);
  if (!t) {
    v3.viewer = ''; v3.alto = false;
    const m = S.board, k = k3(), c = first && camSaved()[S.scene];
    if (c) { v3.free = { x: c.x, y: c.y, z: c.z }; v3.yaw = c.yaw; v3.pitch = c.pitch; if (c.fov) v3.fov = c.fov; }
    else { v3.free = { x: m.w * k / 2, y: 10, z: m.h * k * 0.95 }; v3.yaw = 0; v3.pitch = -0.5; }
  } else {
    v3.camPos = null; v3.io = null;
    if (v3.alto) { v3.pitch = Math.min(-.5, Math.max(-1.45, v3.pitch < -.5 ? v3.pitch : -1)); if (!v3.orb) v3.orb = 9; }
    else if (v3.pitch < -.6) v3.pitch = -.15;            // tornando in prima persona si guarda davanti
  }
  viewerOptions();
  syncTokens();
}

function update3D() {
  contaUpdate();
  if (!v3.on) return;
  const step = (name, fn) => {
    try { fn(); }
    catch (e) { if (!v3.errs) v3.errs = {}; if (!v3.errs[name]) { v3.errs[name] = 1; toast('Vista 3D, errore in ' + name + ': ' + (e.message || e), true); console.error(e); } }
  };
  step('pavimento', () => buildFloor().catch(e => toast('Vista 3D, errore nel pavimento: ' + e.message, true)));
  step('muri', buildWalls);
  step('oggetti', buildProps);
  step('aree', buildEmanations);
  step('disegni', buildDraws3d);
  if (v3.viewer && !S.tokens.find(t => t.id === v3.viewer)) resetViewer(true);   // la pedina è sparita o è nella nebbia
  // giocatore senza pedina inquadrata (era sparita per un attimo): appena la sua pedina c'è, si torna in prima persona
  if (!isGm() && !v3.viewer && S.tokens.some(t => t.owner === S.user.uid && !t.hidden)) resetViewer(true);
  syncTokens();
  viewerOptions();
  step('luci', () => applyLights3D(true));
  if (hooks.areaMarks3d) hooks.areaMarks3d(v3.areaHit || new Map());   // anelli delle pedine dentro le aree
}

function loop3D(now) {
  if (!v3.on) return;
  const d0 = inizioFotogramma(now);
  const dt = Math.min(0.1, (now - v3.lastT) / 1000); v3.lastT = now;
  if (now - (v3.lightT || 0) > 500) { v3.lightT = now; applyLights3D(false); }   // le luci vere seguono la telecamera (solo se si è spostata)
  const cam = v3.camera, g = grid(), k = k3();
  const kk = v3.keys;
  if (v3.viewer) {
    const t = S.tokens.find(x => x.id === v3.viewer);
    if (t) {
      const half = (t.size || 1) / 2, eye = EYE + ((t.size || 1) - 1) * 1.2;
      const tx = (g.ox + (t.x + half) * g.size) * k, tz = (g.oy + (t.y + half) * g.size) * k;
      // la telecamera va con la pedina mentre cammina (la sua sagoma dall'alto, il «me» che cammina in prima persona)
      const io = v3.alto ? v3.standees[t.id] : v3.io;
      if (io && io.pos && io.id === t.id) {
        if (!v3.alto) passo(v3.io, dt);
        v3.camPos = io.pos.slice();
      } else {
        if (!v3.camPos) v3.camPos = [tx, tz];
        v3.camPos[0] += (tx - v3.camPos[0]) * Math.min(1, dt * 6);   // non c'è ancora: scivola alla casella
        v3.camPos[1] += (tz - v3.camPos[1]) * Math.min(1, dt * 6);
      }
      if (v3.alto) {                                // dall'alto: gira attorno alla pedina, a distanza v3.orb, guardandola
        const cp = Math.cos(v3.pitch), d = v3.orb || 9, hy = 2.1 * Math.max(1, t.size || 1);   // guarda sopra la testa: il personaggio sta un po' sotto il centro e non copre la visuale
        cam.position.set(v3.camPos[0] + Math.sin(v3.yaw) * cp * d, hy - Math.sin(v3.pitch) * d, v3.camPos[1] + Math.cos(v3.yaw) * cp * d);
      } else cam.position.set(v3.camPos[0], eye, v3.camPos[1]);
    }
  } else if (v3.free) {
    const sp = (kk['shift'] ? 16 : 7) * dt, f = v3.free;
    const fx = -Math.sin(v3.yaw), fz = -Math.cos(v3.yaw);
    if (kk['w'] || kk['arrowup']) { f.x += fx * sp; f.z += fz * sp; }
    if (kk['s'] || kk['arrowdown']) { f.x -= fx * sp; f.z -= fz * sp; }
    if (kk['a'] || kk['arrowleft']) { f.x += fz * sp; f.z -= fx * sp; }
    if (kk['d'] || kk['arrowright']) { f.x -= fz * sp; f.z += fx * sp; }
    if (kk['e']) f.y += sp; if (kk['q']) f.y = Math.max(FLOOR_Y, f.y - sp);
    cam.position.set(f.x, f.y, f.z);
  }
  cam.rotation.set(v3.pitch, v3.yaw, 0);
  sguardo();
  if (hooks.build3d) hooks.build3d.tick();
  if (cam.fov !== v3.fov) { cam.fov = v3.fov; cam.updateProjectionMatrix(); }
  v3.condT = (v3.condT || 0) + Math.min(dt, .1);   // orologio delle animazioni delle condizioni
  // sagome: scivolano verso la nuova casella e si girano verso chi guarda
  Object.values(v3.standees).forEach(s => {
    let tg = s.drag || s.target;                  // trascinata dal Master: segue il puntatore
    if (s.drag) {
      s.pos[0] += (tg[0] - s.pos[0]) * Math.min(1, dt * 14);
      s.pos[1] += (tg[1] - s.pos[1]) * Math.min(1, dt * 14);
    } else { passo(s, dt); if (s.queue && s.queue.length) tg = s.queue[0]; }   // in cammino: verso la prossima tappa
    s.grp.position.set(s.pos[0], 0, s.pos[1]);
    // la telecamera libera del Master segue la pedina selezionata mentre cammina (non mentre la trascina lui)
    if (S.selected === s.id && v3.free && !v3.viewer && !s.drag && s.prevPos) { v3.free.x += s.pos[0] - s.prevPos[0]; v3.free.z += s.pos[1] - s.prevPos[1]; }
    s.prevPos = s.pos.slice();
    if (s.cr) {                                   // creatura 3D: cammina verso la casella, a terra a 0 PF
      // finché ha tappe davanti cammina (anche passando sopra una tappa: niente fermate di un fotogramma, che la
      // mettevano in guardia e la giravano per un attimo); se è sopra una tappa guarda già verso la successiva
      const cammina = !!(s.queue && s.queue.length) && !s.drag;
      let dx = tg[0] - s.pos[0], dz = tg[1] - s.pos[1];
      if (cammina && dx * dx + dz * dz < .0016 && s.queue.length > 1) { dx = s.queue[1][0] - s.pos[0]; dz = s.queue[1][1] - s.pos[1]; }
      // ultimi ~0,2 s dell'ultima tappa: la camminata comincia già a sfumare nella posa da ferma, così arrivando non
      // «scatta» (le gambe a metà passo che si fermano di colpo)
      const resto = cammina && s.queue.length === 1 ? Math.hypot(s.queue[0][0] - s.pos[0], s.queue[0][1] - s.pos[1]) : Infinity;
      const muove = (cammina && !(s.vel && resto < s.vel * .2)) || (!cammina && dx * dx + dz * dz > .0016);
      // gambe al passo: se lo spostamento è lunghissimo (più svelto del solito) anche la camminata accelera
      const rv = s.vel ? s.vel / (3 * grid().size * k3()) : 1;
      s.cr.corri = rv > 1.7 && !!s.cr.act.Corsa;    // spostamento lungo (uno Scatto): corre, invece di camminare svelto
      if (s.cr.act.Walk) s.cr.act.Walk.timeScale = Math.max(1, Math.min(2.5, rv));
      tickCreatura(s.cr, dt, muove, dx * dx + dz * dz > 1e-6 ? [dx, dz] : null, s.down && !(tieni[s.id] > performance.now() && s.cr.cur !== 'Death'),   // già caduta (i PF a 0 arrivati prima della scena): resta giù, niente seconda caduta
      Math.atan2(cam.position.x - s.pos[0], cam.position.z - s.pos[1]),
        !!(S.combatToks && S.combatToks.has(s.id)));   // nell'ordine di iniziativa: in guardia
    }
    // in piedi si gira verso chi guarda; a terra cade all'indietro e resta sdraiata sopra la base.
    // Il perno scivola verso il bordo anteriore della base e la sagoma si rimpicciolisce mentre cade,
    // così da sdraiata è centrata sulla base e non esce dal suo cerchio.
    const aTerra = s.down || (s.prono && !s.cr);    // a 0 PF, o prono senza modello (il modello ha le sue animazioni)
    if (!aTerra || s.fall === 0) s.yaw = Math.atan2(cam.position.x - s.pos[0], cam.position.z - s.pos[1]);
    s.fall += ((aTerra ? 1 : 0) - s.fall) * Math.min(1, dt * 5);
    if (Math.abs(s.fall - (aTerra ? 1 : 0)) < 0.002) s.fall = aTerra ? 1 : 0;
    if (s.condFx || (s.cr && s.cr.matC)) tickCond3d(s, v3.condT, Math.min(dt, .1), v3.T);
    const f = s.fall * s.fall * (3 - 2 * s.fall), sc = 1 + (s.lieK - 1) * f, off = f * s.ht * s.lieK / 2;
    s.pivot.rotation.set(-Math.PI / 2 * f, s.yaw, 0);
    s.pivot.position.set(Math.sin(s.yaw) * off, 0.06 + 0.012 * f, Math.cos(s.yaw) * off);
    s.pivot.scale.setScalar(sc);
  });
  // fiamme e luci del fuoco che tremolano (ferme con le animazioni spente)
  if (animOn('fire')) { v3.fireT = (v3.fireT || 0) + Math.min(dt, .1); tickFlames(v3.fireT); }
  flickerLights3D(animOn('fire') ? v3.fireT : null);
  if (animOn('fx')) { v3.pulseT = (v3.pulseT || 0) + dt; tickPulse(v3.pulseT); tickVivi(v3.scene, v3.pulseT, Math.min(dt, .1)); }   // carne che pulsa, pustole e occhi
  (v3.slidingDoors || []).forEach(p => {            // porte che scorrono
    const u = p.userData;
    if (u.apri) {                                   // si apre o si chiude piano (un po' più lenta di una porta che scorre)
      const d = u.slide - u.at; if (Math.abs(d) < .002) { if (u.at === u.slide) return; u.at = u.slide; } else u.at += d * Math.min(1, dt * 2.5);
      u.apri(u.at); v3.doorPos[u.wallId] = u.at; return;
    }
    const d = u.slide - p.position.x;
    if (Math.abs(d) > .001) p.position.x += d * Math.min(1, dt * 4); else p.position.x = u.slide;
    v3.doorPos[u.wallId] = p.position.x;
  });
  selRing3D(now);
  ping3DTick(now);
  emaTick(now);
  fxTick3d(dt, now, cam);                        // particelle degli effetti delle aree
  if (animOn('fx')) [v3.drawGrp, v3.emaGrp].forEach(G => G && G.traverse(o => {   // il disegno a terra scorre piano
    const m = o.material; if (m && m.map && m.userData.scroll) m.map.offset.y += m.userData.scroll * dt;
  }));
  if (v3.hl && v3.hl.on) {                       // la casella puntata pulsa
    const pulse = .5 + .5 * Math.sin(now / 180);
    v3.hl.main.material.opacity = .38 + .22 * pulse;
    v3.hl.edge.material.opacity = .7 + .3 * pulse;
  }
  v3.renderer.render(v3.scene, cam);
  fineFotogramma(d0);
  requestAnimationFrame(loop3D);
}

function click3D(e) {
  if (document.body.classList.contains('miraArea')) return;          // si mira un'area (areamira.js): il clic lo gestisce lei
  const r = v3.renderer.domElement.getBoundingClientRect();
  const p = new v3.T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  v3.ray.setFromCamera(p, v3.camera);
  // «Muovi» (movimento.js): il clic sceglie la casella d'arrivo, e basta
  if (MV.on) { const c = floorCellAt(e, MV.t); if (c) scegli(c[0], c[1]); return; }
  // si sta scegliendo il bersaglio di un attacco (attacchi.js): il clic su una pedina è il bersaglio
  if (document.body.classList.contains('mira') && hooks.mira) {
    const th = v3.ray.intersectObjects(v3.tokGrp.children, true).find(h => h.object.userData.tokId);
    if (th) hooks.mira(th.object.userData.tokId);
    return;                                                 // mirando, un clic altrove non sposta niente
  }
  const hit = (v3.doorMeshes && v3.doorMeshes.length) ? v3.ray.intersectObjects(v3.doorMeshes, false)[0] : null;
  if (isGm()) {                     // il Master seleziona pedine e creature per vederne le statistiche
    const th = v3.ray.intersectObjects(v3.tokGrp.children, true)[0];
    if (th && (!hit || th.distance < hit.distance)) {
      const id = th.object.userData.tokId;
      if (id) { select(id); hooks.focus3D(id); const tab = document.querySelector('.tab[data-pane="pTok"]'); if (tab) tab.click(); const t = S.tokens.find(x => x.id === id); if (t) toast('Selezionata: ' + t.name); }
      return;
    }
  }
  // guardando da una pedina la porta va toccata da vicino; con la telecamera libera (Master) a qualsiasi distanza
  if (!hit || (v3.viewer && hit.distance > (v3.alto ? v3.orb + 8 : 12))) return moveClick3D(e);
  const w = (S.walls || []).find(x => x.id === hit.object.userData.wallId);
  if (!w) return;
  toggleDoor(w);           // solo il Master: per i giocatori mostra l'avviso
}
$('view3dBtn').onclick = toggle3D;


// etichetta con PF e barre sopra la sagoma (stesse righe della vista 2D, barre.js)
// icone delle condizioni sulla sagoma: in alto a sinistra, sopra l'immagine (righe da 5)
function standeeConds(s, t) {
  const cl = condList(t), key = JSON.stringify(cl);
  if (s.condKey === key) return;
  s.condKey = key;
  if (s.condMesh) { s.card.remove(s.condMesh); s.condMesh.material.map.dispose(); s.condMesh.material.dispose(); s.condMesh.geometry.dispose(); s.condMesh = null; }
  if (!cl.length) return;
  const T = v3.T, CELL = 46, PER = 5, rowsN = Math.ceil(cl.length / PER), cols = Math.min(PER, cl.length);
  const W = cols * CELL + 6, H = rowsN * CELL + 6;
  const [c, x] = cnv(W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  cl.forEach((k, i) => {
    const cx = 3 + (i % PER) * CELL + CELL / 2, cy = 3 + Math.floor(i / PER) * CELL + CELL / 2;
    x.fillStyle = 'rgba(15,12,8,.85)'; x.beginPath(); x.arc(cx, cy, CELL / 2 - 2, 0, 7); x.fill();
    x.lineWidth = 2.5; x.strokeStyle = k.secret ? '#d4a24c' : '#6b5b3e'; if (k.secret) x.setLineDash([5, 4]);
    x.beginPath(); x.arc(cx, cy, CELL / 2 - 2, 0, 7); x.stroke(); x.setLineDash([]);
    x.save(); x.translate(cx - 14, cy - 14); x.scale(28 / 512, 28 / 512); x.fillStyle = k.secret ? '#d4a24c' : '#ece4d3';   // icona della condizione
    iconPaths(k.i).forEach(d => x.fill(new Path2D(d))); x.restore();
    if (k.c === 'indebolimento') { x.font = 'bold 17px Inter, sans-serif'; x.lineWidth = 4; x.strokeStyle = '#000'; x.strokeText(k.lvl, cx + 14, cy + 14); x.fillStyle = '#fff'; x.fillText(k.lvl, cx + 14, cy + 14); }
  });
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const p = s.card.geometry.parameters, px = p.width / 256;           // 1 pixel della sagoma (256 px di larghezza)
  const w = W * px * 0.9, h = H * px * 0.9;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.position.set(-p.width / 2 + 12 * px + w / 2, p.height / 2 - 12 * px - h / 2, 0.004);
  m.userData.tokId = t.id; m.renderOrder = 2;
  s.card.add(m); s.condMesh = m;
}
// tiri contro la morte: una fila di pallini (3 verdi, 3 rossi) in basso sulla sagoma
function standeeDs(s, t) {
  const d = cleanDs(t.ds), key = d ? d.s + '/' + d.f : '';
  if (s.dsKey === key) return;
  s.dsKey = key;
  if (s.dsMesh) { s.card.remove(s.dsMesh); s.dsMesh.material.map.dispose(); s.dsMesh.material.dispose(); s.dsMesh.geometry.dispose(); s.dsMesh = null; }
  if (!d) return;
  const T = v3.T, R = 15, GAP = 6, W = 6 * (2 * R) + 5 * GAP + 18 + 16, H = 2 * R + 12;
  const [c, x] = cnv(W, H);
  x.fillStyle = 'rgba(15,12,8,.88)'; x.beginPath(); x.roundRect(1, 1, W - 2, H - 2, H / 2); x.fill();
  if (d.f >= 3 || d.s >= 3) { x.lineWidth = 3; x.strokeStyle = d.f >= 3 ? '#f87171' : '#4ade80'; x.stroke(); }
  for (let i = 0; i < 6; i++) {
    const ok = i < 3, n = ok ? i : i - 3, on = n < (ok ? d.s : d.f), col = ok ? '#4ade80' : '#f87171';
    const cx = 8 + R + i * (2 * R + GAP) + (ok ? 0 : 18), cy = H / 2;
    x.beginPath(); x.arc(cx, cy, R - 2, 0, 7);
    if (on) { x.fillStyle = col; x.fill(); }
    x.lineWidth = 3.5; x.strokeStyle = col; x.stroke();
  }
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const p = s.card.geometry.parameters, w = p.width * 0.8, h = w * H / W;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.position.set(0, -p.height / 2 + p.height * 0.19 + h / 2, 0.005);   // appena sopra la targhetta del nome
  m.userData.tokId = t.id; m.renderOrder = 2;          // sopra la sagoma (anche lei trasparente)
  s.card.add(m); s.dsMesh = m;
}
// anello dorato alla base della pedina di turno nel combattimento
function turnRing(s, t) {
  const on = !!(S.turnToks && S.turnToks.has(t.id));
  if (!!s.ring === on) return;
  if (!on) { s.grp.remove(s.ring); s.ring.geometry.dispose(); s.ring.material.dispose(); s.ring = null; return; }
  const T = v3.T, r = (t.size || 1) * 1.5 * 0.5;
  s.ring = new T.Mesh(new T.TorusGeometry(r, 0.05, 8, 48), new T.MeshBasicMaterial({ color: 0xf2c14e }));
  s.ring.rotation.x = Math.PI / 2; s.ring.position.y = 0.08;
  s.grp.add(s.ring);
}
// barre sopra la sagoma (se sono attive)
function standeeBars(s, t) {
  const rows = view.bars && !s.down ? barRows(t) : [];
  // nome sopra le creature 3D (la sagoma col nome scritto è nascosta): si accende e spegne con «Nomi» nelle impostazioni
  // (il proprio personaggio no: il giocatore sa chi è)
  const nome = view.names && s.cr && t.name && !(t.owner && t.owner === S.user.uid && !isGm()) ? t.name : '';
  const key = JSON.stringify([rows, nome, s.cr ? Math.round(s.cr.h * 10) : 0]);
  if (s.barsKey === key) return;
  s.barsKey = key;
  if (s.barsSpr) {
    s.grp.remove(s.barsSpr);
    if (v3.compila) v3.compila.push(s.barsSpr.material); else { s.barsSpr.material.map.dispose(); s.barsSpr.material.dispose(); }
    s.barsSpr = null;
  }
  if (!rows.length && !nome) return;
  const T = v3.T, W = 320, RH = 40, CH = nome ? 38 : 0, H = rows.length * RH + CH + (rows.length ? 8 : 4);
  const [c, x] = cnv(W, H);
  // sfondo solo dietro le barre; il nome è solo scritta (bordata di nero, si legge su ogni pavimento)
  if (rows.length) { x.fillStyle = 'rgba(12,10,8,.78)'; x.beginPath(); x.roundRect(0, CH, W, H - CH, 12); x.fill(); }
  if (nome) {
    x.font = 'bold 27px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let n = nome; while (x.measureText(n).width > W - 24 && n.length > 3) n = n.slice(0, -2) + '…';
    x.lineJoin = 'round'; x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(n, W / 2, 2 + CH / 2); x.fillStyle = s.down ? '#a39882' : '#f2e6cf'; x.fillText(n, W / 2, 2 + CH / 2);
  }
  rows.forEach((b, i) => {
    const y = CH + 4 + i * RH, pct = b.m > 0 ? Math.max(0, Math.min(1, b.v / b.m)) : 0;
    x.fillStyle = '#000a'; x.beginPath(); x.roundRect(8, y + 4, W - 16, RH - 8, 7); x.fill();
    x.fillStyle = b.c; x.globalAlpha = b.vis === false ? .55 : 1;
    x.beginPath(); x.roundRect(8, y + 4, Math.max(0, (W - 16) * pct), RH - 8, 7); x.fill(); x.globalAlpha = 1;
    x.font = 'bold 23px Inter, sans-serif'; x.textBaseline = 'middle'; x.lineWidth = 5; x.strokeStyle = '#000';
    const label = b.n + (b.vis === false ? ' (nascosta)' : ''), val = b.v + (b.m ? '/' + b.m : '');
    x.textAlign = 'left'; x.strokeText(label, 16, y + RH / 2); x.fillStyle = '#fff'; x.fillText(label, 16, y + RH / 2);
    x.textAlign = 'right'; x.strokeText(val, W - 16, y + RH / 2); x.fillText(val, W - 16, y + RH / 2);
  });
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const spr = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
  const w = Math.max(1.6, (t.size || 1) * 1.6);
  spr.scale.set(w, w * H / W, 1);
  // sopra la testa: l'altezza del modello 3D (alcuni sono più alti della sagoma) o quella della sagoma; dalla misura,
  // non dalla posizione (che cambia quando cade). Un po' di margine: attaccando alzano le braccia
  const testa = s.cr ? s.cr.h + .06 + .25 : 0.06 + s.card.geometry.parameters.height + .12;
  spr.position.y = Math.max(testa, 0.06 + s.card.geometry.parameters.height * .5) + w * H / W / 2;
  spr.userData.tokId = t.id;
  s.grp.add(spr); s.barsSpr = spr;
}

/* ---------- 3D: aree di Emanazione ---------- */
function buildEmanations() {
  const T = v3.T, g = grid(), k = k3();
  const list = (S.draws || []).filter(d => d.kind === 'area' && d.shape === 'emanazione');
  const key = JSON.stringify([list, g.size, list.map(d => { const t = d.tok && S.tokens.find(x => x.id === d.tok); return t ? t.size || 1 : 0; })]);
  if (v3.emaKey === key) return;
  v3.emaKey = key;
  if (!v3.emaGrp) { v3.emaGrp = new T.Group(); v3.scene.add(v3.emaGrp); }
  v3.emaGrp.children.slice().forEach(o => { v3.emaGrp.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); });
  if (!v3.emaFade) {                                // muro di luce che sfuma verso l'alto
    const [c, x] = cnv(4, 64), gr = x.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 64);
    v3.emaFade = new T.CanvasTexture(c);
  }
  list.forEach(d => {
    const r = areaGeom(d).r * k, f = fxOf(d), col = new T.Color(f ? f.bg : d.color || '#ccc');
    const mat = (o) => new T.MeshBasicMaterial(Object.assign({ color: col, transparent: true, depthWrite: false, side: T.DoubleSide }, o));
    const grp = new T.Group();
    const disc = new T.Mesh(new T.CircleGeometry(r, 64), f ? fxMat(d, 2 * r / cellK()) : mat({ opacity: .16 })); disc.rotation.x = -Math.PI / 2; disc.position.y = .015; if (f) disc.renderOrder = 3;
    const ring = new T.Mesh(new T.RingGeometry(r - .06, r, 96), mat({ opacity: .85 })); ring.rotation.x = -Math.PI / 2; ring.position.y = .02;
    const wall = new T.Mesh(new T.CylinderGeometry(r, r, 1.4, 96, 1, true), mat({ opacity: .32, map: v3.emaFade, blending: T.AdditiveBlending })); wall.position.y = .7;
    grp.add(disc, ring, wall);
    if (f) { const a = areaGeom(d), p = fxPart(d, a); if (p) { p.position.set(0, 0, 0); grp.add(p); } }
    grp.userData.d = d;
    v3.emaGrp.add(grp);
  });
  emaTick(performance.now());
}
// l'area segue la sagoma (anche mentre scivola) o, se è la mia pedina, la mia posizione
function emaTick(now) {
  if (!v3.emaGrp) return;
  const k = k3();
  v3.emaGrp.children.forEach(grp => {
    const d = grp.userData.d, s = d.tok && v3.standees[d.tok];
    if (s && s.pos) grp.position.set(s.pos[0], 0, s.pos[1]);
    else { const a = areaGeom(d); grp.position.set(a.cx * k, 0, a.cy * k); }
    grp.children[2].material.opacity = .26 + .08 * Math.sin(now / 400);
  });
}


/* ---------- 3D: effetti delle aree (effetti.js) ---------- */
// lato di una piastrella del disegno dell'effetto, in unità 3D (come in 2D: 2,5 caselle)
const cellK = () => grid().size * k3() * 2.5;
// materiale col disegno dell'effetto; rep = quante piastrelle per unità di UV (ShapeGeometry ha le UV in unità 3D)
function fxMat(d, rep, worldUV) {
  const T = v3.T, f = fxOf(d), round = !worldUV;
  // tutti tranne l'Oscurità: shader con rumore animato (fx3d.js), niente piastrelle; rep = diametro in caselle (cerchi)
  if (d.fx !== 'oscurita') return fxFloorMat(T, d.fx, round ? { circle: true, rc: rep * 2.5 / 2 } : { circle: false, k: 1 / (grid().size * k3()) });
  v3.fxTex = v3.fxTex || {};
  const base = v3.fxTex[d.fx] || (v3.fxTex[d.fx] = new T.CanvasTexture(fxTile(d.fx)));
  const tex = base.clone(); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.needsUpdate = true;
  tex.colorSpace = T.SRGBColorSpace;
  tex.repeat.set(rep, worldUV ? -rep : rep);
  const m = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: Math.min(.95, f.op + .1), depthWrite: false, side: T.DoubleSide });
  if (round) m.alphaMap = softEdgeTex(T);           // cerchi: bordo sfumato
  m.userData.scroll = { nebbia: .03, oscurita: .02, ragnatela: 0 }[d.fx] ?? .012;   // il disegno scorre piano
  return m;
}
// particelle dell'effetto (fx3d.js) per un'area
const phone = () => matchMedia('(pointer: coarse)').matches;
const fxPart = (d, geo) => fxParticles(v3.T, d.fx, geo, k3(), grid().size * k3(), grid().size, phone());
// pedine dentro un'area, finché l'area c'è: anello fisso del colore dell'effetto sotto la sagoma
hooks.areaMarks3d = hit => {
  v3.areaHit = hit;
  if (!S.mode3d || !v3.T) return;
  const T = v3.T;
  Object.entries(v3.standees).forEach(([id, s]) => {
    const col = hit.get(id);
    if (s.areaRing && (!col || s.areaRing.userData.col !== col)) { s.grp.remove(s.areaRing); s.areaRing.geometry.dispose(); s.areaRing.material.dispose(); s.areaRing = null; }
    if (!col || s.areaRing) return;
    const t = S.tokens.find(x => x.id === id), r = (t && t.size || 1) * grid().size * k3() * .58;
    const m = new T.Mesh(new T.RingGeometry(r * .78, r, 48), new T.MeshBasicMaterial({ color: new T.Color(col), transparent: true, opacity: .95, depthWrite: false, side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = .035; m.userData.col = col; m.renderOrder = 3;
    s.grp.add(m); s.areaRing = m;
  });
};
// pedine appena finite dentro un'area: un anello del colore dell'effetto che si allarga e svanisce
hooks.areaHit3d = (ids, color) => {
  if (!S.mode3d || !v3.T) return;
  const T = v3.T;
  ids.forEach(id => {
    const s = v3.standees[id]; if (!s || !s.pos) return;
    const t = S.tokens.find(x => x.id === id), r = (t && t.size || 1) * grid().size * k3() * .55;
    const m = new T.Mesh(new T.RingGeometry(r * .8, r, 40), new T.MeshBasicMaterial({ color: new T.Color(color), transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.set(s.pos[0], .04, s.pos[1]); v3.scene.add(m);
    const t0 = performance.now();
    const step = () => {
      const u = (performance.now() - t0) / 1500;
      if (u >= 1 || !S.mode3d) { v3.scene.remove(m); m.geometry.dispose(); m.material.dispose(); return; }
      m.scale.setScalar(1 + u * .5); m.material.opacity = 1 - u; requestAnimationFrame(step);
    };
    step();
  });
};

/* ---------- 3D: disegni e aree (tranne l'Emanazione, qui sopra) ---------- */
// mano libera: nastro colorato appena sopra il pavimento · cono e linea: sagoma a terra col bordo ·
// sfera: cupola trasparente · cilindro: cilindro alto 3 m · cubo: cubo trasparente
function buildDraws3d() {
  const g = grid(), now = Date.now();
  // l'anteprima di chi mira un'area (__mira) ha il suo gruppo (mira3d): qui non c'entra, così non si ricostruisce tutto
  const list = (S.draws || []).filter(d => d.id !== '__mira' && !(d.kind === 'area' && d.shape === 'emanazione') && !(d.exp && d.exp < now));
  const key = JSON.stringify([list.map(d => d.exp ? d : d.id), g.size, g.ox, g.oy]);   // i temporanei cambiano mentre li disegnano
  if (v3.drawKey === key) return;
  v3.drawKey = key;
  if (!v3.drawGrp) { v3.drawGrp = new v3.T.Group(); v3.scene.add(v3.drawGrp); }
  svuota(v3.drawGrp);
  list.forEach(d => { const grp = meshDisegno(d); if (grp) v3.drawGrp.add(grp); });
}
const svuota = grp => grp.children.slice().forEach(o => { grp.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); });
// mentre si mira un'area (areamira.js) la figura segue il mouse: si rifà solo lei, senza effetti (fuoco, gelo…)
hooks.mira3d = d => {
  if (!v3.on || !v3.T) return;
  if (!v3.miraGrp) { v3.miraGrp = new v3.T.Group(); v3.scene.add(v3.miraGrp); }
  svuota(v3.miraGrp);
  if (d && !(d.kind === 'area' && d.shape === 'emanazione')) { const grp = meshDisegno(Object.assign({}, d, { fx: '' })); if (grp) v3.miraGrp.add(grp); }
};
// un disegno o un'area in 3D (null se non c'è niente da disegnare)
function meshDisegno(d) {
  const T = v3.T, g = grid(), k = k3();
  const f = fxOf(d), col = new T.Color(d.color || '#ccc'), vcol = new T.Color(f ? f.bg : d.color || '#ccc');
  const mat = o => new T.MeshBasicMaterial(Object.assign({ color: col, transparent: true, depthWrite: false, side: T.DoubleSide }, o));
  const vmat = o => new T.MeshBasicMaterial(Object.assign({ color: vcol, transparent: true, depthWrite: false, side: T.DoubleSide }, o));
  const grp = new T.Group();
  if (d.kind === 'free') {
    const pts = []; for (let i = 0; i < d.pts.length; i += 2) pts.push(new T.Vector3(d.pts[i] * k, .05, d.pts[i + 1] * k));
    if (pts.length < 2) return null;
    const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
    grp.add(new T.Mesh(new T.TubeGeometry(curve, Math.min(600, pts.length * 4), .045, 6, false), mat({ opacity: .95, depthWrite: true })));
  } else {
    const a = areaGeom(d), L = d.size / 1.5 * g.size * k;
    if (a.circle) {
      const r = a.r * k, cx = a.cx * k, cz = a.cy * k;
      const disc = new T.Mesh(new T.CircleGeometry(r, 64), f ? fxMat(d, 2 * r / cellK()) : mat({ opacity: .18 })); disc.rotation.x = -Math.PI / 2; disc.position.set(cx, .015, cz); if (f) disc.renderOrder = 3;
      const ring = new T.Mesh(new T.RingGeometry(Math.max(0, r - .06), r, 96), mat({ opacity: .85 })); ring.rotation.x = -Math.PI / 2; ring.position.set(cx, .02, cz);
      if (f) { grp.add(disc, ring); const p = fxPart(d, a); if (p) grp.add(p); return grp; }
      const vol = d.shape === 'cilindro'
        ? new T.Mesh(new T.CylinderGeometry(r, r, 3, 64, 1, true), vmat({ opacity: f ? f.op * .35 : .16 }))
        : new T.Mesh(new T.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), vmat({ opacity: f ? f.op * .3 : .14 }));
      vol.position.set(cx, d.shape === 'cilindro' ? 1.5 : 0, cz);
      grp.add(disc, ring, vol);
    } else {
      const sh = new T.Shape(a.pts.map(p => new T.Vector2(p[0] * k, p[1] * k)));
      const flat = new T.Mesh(new T.ShapeGeometry(sh), f ? fxMat(d, 1 / cellK(), true) : mat({ opacity: d.shape === 'cubo' ? .1 : .26 }));
      flat.rotation.x = Math.PI / 2; flat.position.y = .02; if (f) flat.renderOrder = 3;            // la forma è in (x, y della mappa) → (x, z)
      const edge = new T.LineLoop(new T.BufferGeometry().setFromPoints(a.pts.map(p => new T.Vector3(p[0] * k, .03, p[1] * k))), new T.LineBasicMaterial({ color: col }));
      grp.add(flat, edge);
      if (f) { const p = fxPart(d, a); if (p) grp.add(p); }
      else if (d.shape === 'cubo') {                                       // il cubo è alto quanto è largo
        const cxm = a.pts.reduce((s2, p) => s2 + p[0], 0) / 4 * k, czm = a.pts.reduce((s2, p) => s2 + p[1], 0) / 4 * k;
        const box = new T.Mesh(new T.BoxGeometry(L, L, L), vmat({ opacity: f ? f.op * .3 : .12 })); box.position.set(cxm, L / 2, czm); box.rotation.y = -d.ang;
        grp.add(box);
      }
    }
  }
  return grp;
}

/* ---------- 3D: selezione delle pedine (Master), ping a pressione prolungata ---------- */
function hoverStandee(e) {
  if (!isGm() || !v3.T) return;
  const r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new v3.T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  const on = !!v3.ray.intersectObjects(v3.tokGrp.children, true)[0];
  v3.renderer.domElement.style.cursor = document.body.classList.contains('mira') ? SPADA_CUR : on ? 'pointer' : '';   // mirando: la spada
}
// anello dorato sotto la pedina selezionata
function selRing3D(now) {
  const T = v3.T, selected = S.selected, s = selected && v3.standees[selected];
  if (!v3.selRing) {
    v3.selRing = new T.Mesh(new T.RingGeometry(1, 1.22, 48), new T.MeshBasicMaterial({ color: 0xffc857, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    v3.selRing.rotation.x = -Math.PI / 2; v3.scene.add(v3.selRing);
  }
  const t = s && S.tokens.find(x => x.id === selected);
  v3.selRing.visible = !!(s && t && isGm());
  if (!v3.selRing.visible) { if (v3.knob) v3.knob.visible = false; if (gira3) { gira3 = null; arco3D(null); } return; }
  const sz = (t.size || 1) * .74 * (1 + .06 * Math.sin(now / 200));     // appena fuori dalla base della sagoma
  v3.selRing.scale.set(sz, sz, 1);
  v3.selRing.position.set(s.pos[0], .07, s.pos[1]);
  v3.selRing.material.opacity = .7 + .3 * Math.sin(now / 200);
  maniglia3D(s, t);
}
// creatura 3D selezionata: sull'anello una freccia che indica dove guarda; trascinandola lungo l'anello la si gira
// (il Master; salva fy come la maniglia in 2D). Mentre si gira, uno spicchio dorato mostra di quanto
function maniglia3D(s, t) {
  const T = v3.T;
  if (!v3.knob) {
    const oro = new T.MeshBasicMaterial({ color: 0xfff1cf });   // più chiara dell'anello, per staccarsi
    v3.knob = new T.Group();
    const palla = new T.Mesh(new T.SphereGeometry(.1, 20, 14), oro), punta = new T.Mesh(new T.ConeGeometry(.1, .22, 20), oro);
    palla.position.z = 1.36; punta.rotation.x = Math.PI / 2; punta.position.z = 1.55;   // appena fuori dall'anello
    v3.knob.add(palla, punta); v3.knob.userData.maniglia = true;
    v3.knob.traverse(o => { o.userData.maniglia = true; });
    v3.arcMat = new T.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: .4, side: T.DoubleSide, depthWrite: false });
    v3.scene.add(v3.knob);
  }
  const ok = !!(s.cr && !s.down);
  v3.knob.visible = ok; if (!ok) { arco3D(null); return; }
  const k = (t.size || 1) * .74;
  v3.knob.position.set(s.pos[0], .09, s.pos[1]); v3.knob.scale.setScalar(k);
  v3.knob.rotation.y = typeof s.cr.yaw === 'number' ? s.cr.yaw : 0;
  arco3D(gira3 && gira3.id === t.id ? [s, k, gira3.a0, gira3.a] : null);
}
function arco3D(a) {
  if (v3.arc) { v3.scene.remove(v3.arc); v3.arc.geometry.dispose(); v3.arc = null; }
  if (!a) return;
  const [s, k, a0, a1] = a, d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); if (Math.abs(d) < .02) return;
  // angolo a (0 = verso +Z) sul cerchio disegnato nel piano XY e poi steso a terra: θ = a − π/2
  v3.arc = new v3.T.Mesh(new v3.T.RingGeometry(.25, 1.0, 48, 1, Math.min(a0, a0 + d) - Math.PI / 2, Math.abs(d)), v3.arcMat);
  v3.arc.rotation.x = -Math.PI / 2; v3.arc.position.set(s.pos[0], .085, s.pos[1]); v3.arc.scale.setScalar(k);
  v3.scene.add(v3.arc);
}
let gira3 = null;
function puntoATerra(e) {
  const T = v3.T, r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  const o = v3.ray.ray.origin, d = v3.ray.ray.direction; if (d.y > -1e-4) return null;
  const k = -o.y / d.y; return [o.x + d.x * k, o.z + d.z * k];
}
function giraStart(e) {
  if (!v3.knob || !v3.knob.visible || e.button !== 0) return false;
  const T = v3.T, r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  if (!v3.ray.intersectObject(v3.knob, true).length) return false;
  const s = v3.standees[S.selected]; if (!s || !s.cr) return false;
  const a = typeof s.cr.yaw === 'number' ? s.cr.yaw : 0;
  gira3 = { id: S.selected, a0: a, a };
  return true;
}
function giraMove(e) {
  const s = v3.standees[gira3.id], p = puntoATerra(e); if (!s || !s.cr || !p) return;
  gira3.a = Math.atan2(p[0] - s.pos[0], p[1] - s.pos[1]);
  s.cr.want = gira3.a;                           // la creatura la segue subito
}
function giraEnd() {
  const g = gira3; gira3 = null; arco3D(null); if (!g) return;
  const fy = Math.round(Math.atan2(Math.sin(g.a - Math.PI), Math.cos(g.a - Math.PI)) * 1000) / 1000;
  const t = S.tokens.find(x => x.id === g.id);
  if (t && Math.abs(Math.atan2(Math.sin(g.a - g.a0), Math.cos(g.a - g.a0))) > .01) { t.fy = fy; const st = v3.standees[g.id]; st.lastFy = fy; if (st.cr) st.cr.fw = g.a; setFacing(g.id, fy); }
}
// punto della mappa (pixel) sotto il puntatore: pavimento, oppure il muro colpito
function mapPointAt(e) {
  const T = v3.T, r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  const o = v3.ray.ray.origin, d = v3.ray.ray.direction, k = k3();
  let dist = d.y < -1e-4 ? -o.y / d.y : Infinity;
  const hits = v3.ray.intersectObjects([v3.wallGrp, v3.tokGrp, v3.propGrp].filter(Boolean), true);
  if (hits[0] && hits[0].distance < dist) dist = hits[0].distance;
  if (!isFinite(dist) || dist > 120) return null;
  const x = (o.x + d.x * dist) / k, y = (o.z + d.z * dist) / k;
  if (x < 0 || y < 0 || x > S.board.w || y > S.board.h) return null;
  return { x: Math.round(x), y: Math.round(y) };
}
let hold3 = null;
function startHold3D(e) {
  cancelHold3D();
  const pt = mapPointAt(e);
  if (!pt) return;
  hold3 = { pt, fired: false };                  // niente anello di caricamento: il ping parte e basta
  hold3.t2 = setTimeout(() => {
    if (!hold3) return;
    hold3.fired = true;
    sendPing(hold3.pt.x, hold3.pt.y);
  }, HOLD_MS);
}
function cancelHold3D() {
  if (!hold3) return;
  clearTimeout(hold3.t2);
  if (!hold3.fired) hold3 = null;
  else setTimeout(() => { hold3 = null; }, 0);
}
// ping visibile in 3D: colonna di luce e anelli che si allargano sul pavimento (senza nome)
function showPing3D(p, pl) {
  const T = v3.T, k = k3(), col = new T.Color(pl.color || '#fff');
  const grp = new T.Group(); grp.position.set(p.x * k, 0, p.y * k);
  const glow = () => new T.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const beam = new T.Mesh(new T.CylinderGeometry(.12, .3, 7, 16, 1, true), glow()); beam.position.y = 3.5; beam.material.opacity = .55;
  const r1 = new T.Mesh(new T.RingGeometry(.55, .75, 48), glow()); r1.rotation.x = -Math.PI / 2; r1.position.y = .04;
  const r2 = new T.Mesh(new T.RingGeometry(.55, .7, 48), glow()); r2.rotation.x = -Math.PI / 2; r2.position.y = .05;
  const dot = new T.Mesh(new T.CircleGeometry(.22, 24), glow()); dot.rotation.x = -Math.PI / 2; dot.position.y = .06; dot.material.opacity = .9;
  const [lc, lx] = cnv(256, 64);
  lx.font = 'bold 34px Inter, sans-serif'; lx.textAlign = 'center'; lx.textBaseline = 'middle';
  lx.lineWidth = 7; lx.strokeStyle = '#000'; lx.strokeText(pl.name || '', 128, 32); lx.fillStyle = '#fff'; lx.fillText(pl.name || '', 128, 32);
  const lt = new T.CanvasTexture(lc); lt.colorSpace = T.SRGBColorSpace;
  const label = new T.Sprite(new T.SpriteMaterial({ map: lt, transparent: true, depthTest: false }));
  label.scale.set(2, .5, 1); label.position.y = 2.4; label.renderOrder = 11;
  grp.add(beam, r1, r2, dot);
  if (pl.name) grp.add(label);
  v3.scene.add(grp);
  (v3.pings3 = v3.pings3 || []).push({ grp, beam, r1, r2, t0: performance.now() });
}
function ping3DTick(now) {
  if (!v3.pings3 || !v3.pings3.length) return;
  v3.pings3 = v3.pings3.filter(pg => {
    const a = (now - pg.t0) / 1000;
    if (a > 4.8) { v3.scene.remove(pg.grp); pg.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); return false; }
    const fade = a > 3.8 ? 1 - (a - 3.8) : 1;
    const ph1 = (a % 1.2) / 1.2, ph2 = ((a + .6) % 1.2) / 1.2;
    pg.r1.scale.setScalar(1 + ph1 * 2.2); pg.r1.material.opacity = (1 - ph1) * fade;
    pg.r2.scale.setScalar(1 + ph2 * 2.2); pg.r2.material.opacity = (1 - ph2) * fade;
    pg.beam.material.opacity = .55 * fade * (.8 + .2 * Math.sin(a * 8));
    pg.grp.children.forEach(o => { if (o.isSprite) o.material.opacity = fade; });
    return true;
  });
}


/* ---------- movimento a caselle in 3D ---------- */
// Si punta il pavimento: la casella si illumina (oro = raggiungibile, rosso = no) con i metri da percorrere.
// Il percorso gira intorno a muri, finestre e porte chiuse; ogni passo costa 1,5 m, anche in diagonale (regole 2024).
// Calcola, a partire dalla pedina, la distanza in passi di ogni casella raggiungibile
function moveField(t) {
  const g = grid(), m = S.board, sz = t.size || 1;
  const cols = Math.ceil((m.w - g.ox) / g.size), rows = Math.ceil((m.h - g.oy) / g.size);
  const fogOn = S.fog.on && !isGm() && !exploring(), rev = fogOn ? new Set(S.fog.cells) : null;   // i giocatori non entrano nella nebbia (con l'esplorazione sì)
  const propsBlock = !isGm();          // per i giocatori gli oggetti di scena sono ostacoli
  const key = [t.id, t.x, t.y, sz, g.size, g.ox, g.oy, cols, rows, JSON.stringify(S.walls || []), fogOn ? S.fog.cells.length + S.fog.cells.join(';') : '', propsBlock ? JSON.stringify(S.props || []) : ''].join('|');
  if (v3.field && v3.field.key === key) return v3.field;
  const visible = (x, y) => {
    if (!rev) return true;
    for (let a = 0; a < sz; a++) for (let b = 0; b < sz; b++) if (!rev.has((x + a) + ',' + (y + b))) return false;
    return true;
  };
  const { dist, prev } = stepField(t.x, t.y, sz, MOVE_MAX_STEPS, (x, y) => visible(x, y) && !(propsBlock && onProp(x, y, sz)));
  v3.field = { key, dist, prev };
  return v3.field;
}

// Pedina che sto guidando in 3D (solo se posso muoverla)
/* ---------- Master, telecamera libera: trascinare una pedina sul pavimento ---------- */
// Si preme sulla pedina e la si trascina: segue il puntatore casella per casella, con la casella evidenziata e i metri
// dal punto di partenza (rossa se occupata). Al rilascio si sposta come in 2D (anche oltre i muri, gruppi compresi,
// Ctrl+Z annulla). Un clic senza trascinare la seleziona soltanto. Premendo sul vuoto la telecamera ruota come prima.
let tokDrag = null;
function tokDragStart(e) {
  if (!isGm() || v3.viewer || !v3.tokGrp || (hooks.build3d && hooks.build3d.active())) return false;
  const r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new v3.T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  const th = v3.ray.intersectObjects(v3.tokGrp.children, true)[0], id = th && th.object.userData.tokId;
  const t = id && S.tokens.find(x => x.id === id), st = id && v3.standees[id];
  if (!t || !st) return false;
  tokDrag = { t, st, sx: e.clientX, sy: e.clientY, moved: false, cell: null };
  return true;
}
function tokDragMove(e) {
  const d = tokDrag;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
  if (!d.moved) { d.moved = true; select(d.t.id); }
  const t = d.t, cell = floorCellAt(e, t);
  if (!cell) return;                                       // fuori mappa o dietro un muro: resta dov'era
  const g = grid(), k = k3(), sz = t.size || 1;
  const cols = Math.floor((S.board.w - g.ox) / g.size), rows = Math.floor((S.board.h - g.oy) / g.size);
  cell[0] = Math.min(cell[0], cols - sz); cell[1] = Math.min(cell[1], rows - sz);
  d.cell = cell;
  d.st.drag = [(g.ox + (cell[0] + sz / 2) * g.size) * k, (g.oy + (cell[1] + sz / 2) * g.size) * k];
  const occupied = S.tokens.some(o => o.id !== t.id && !(t.grp && o.grp === t.grp) && !isDown(o) && o.x < cell[0] + sz && cell[0] < o.x + (o.size || 1) && o.y < cell[1] + sz && cell[1] < o.y + (o.size || 1));
  d.ok = !occupied;
  const steps = Math.max(Math.abs(cell[0] - t.x), Math.abs(cell[1] - t.y));
  showCell3D(cell, sz, d.ok, d.ok ? (steps * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m' : '✕');
}
function tokDragEnd(e) {
  const d = tokDrag, at = d.st.drag; tokDragStop();
  if (!d.moved) return click3D(e);                        // semplice clic: seleziona, come prima
  if (!d.cell || (d.cell[0] === d.t.x && d.cell[1] === d.t.y)) return;
  if (!d.ok) return toast('La casella è occupata', true);
  if (at) d.st.target = at.slice();                       // resta dove l'ho lasciata (non torna indietro aspettando il salvataggio)
  moveTo(d.t, d.cell[0], d.cell[1]).catch(er => toast(er.message || 'Spostamento non salvato, riprova', true));
}
function tokDragStop() { if (tokDrag) { tokDrag.st.drag = null; tokDrag = null; clearHover3D(); } }

function moverToken() {
  if (!v3.viewer) return null;
  const t = S.tokens.find(x => x.id === v3.viewer);
  return t && canMove(t) && !soloConMuovi(t) ? t : null;     // in combattimento solo con «Muovi» (movimento.js)
}

// Casella del pavimento sotto il puntatore (null se fuori dalla mappa o dietro un muro)
// il punto della mappa (pixel 2D) sotto il mouse in 3D, sul pavimento (per mirare le aree: areamira.js)
hooks.punto3D = e => {
  if (!v3.on || !v3.T) return null;
  const T = v3.T, r = v3.renderer.domElement.getBoundingClientRect();
  v3.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v3.camera);
  const o = v3.ray.ray.origin, d = v3.ray.ray.direction;
  if (d.y >= -1e-4) return null;
  const dist = -o.y / d.y, k = k3();
  return { x: (o.x + d.x * dist) / k, y: (o.z + d.z * dist) / k };
};
function floorCellAt(e, t) {
  const T = v3.T, r = v3.renderer.domElement.getBoundingClientRect();
  const p = new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  v3.ray.setFromCamera(p, v3.camera);
  const o = v3.ray.ray.origin, d = v3.ray.ray.direction;
  if (d.y >= -1e-4) return null;
  const dist = -o.y / d.y;
  if (dist > 60) return null;
  const wh = v3.ray.intersectObjects(v3.wallGrp.children, true)[0];
  if (wh && wh.distance < dist - 0.05) return null;          // il muro copre il pavimento
  const g = grid(), k = k3(), px = (o.x + d.x * dist) / k, py = (o.z + d.z * dist) / k;
  const sz = t.size || 1;
  const cx = Math.floor((px - g.ox) / g.size - (sz - 1) / 2), cy = Math.floor((py - g.oy) / g.size - (sz - 1) / 2);
  if (cx < 0 || cy < 0) return null;
  return [cx, cy];
}

function hlMeshes() {
  if (v3.hl) return v3.hl;
  const T = v3.T;
  const glow = c => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .5, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const main = new T.Mesh(new T.PlaneGeometry(1, 1), glow(0xffc857));
  main.rotation.x = -Math.PI / 2;
  const edgeG = new T.EdgesGeometry(new T.PlaneGeometry(1, 1));
  const edge = new T.LineSegments(edgeG, new T.LineBasicMaterial({ color: 0xffe2a0, transparent: true, depthWrite: false }));
  edge.rotation.x = -Math.PI / 2;
  const [lc] = cnv(256, 96);
  const ltex = new T.CanvasTexture(lc); ltex.colorSpace = T.SRGBColorSpace;
  const label = new T.Sprite(new T.SpriteMaterial({ map: ltex, depthTest: false, transparent: true }));
  label.renderOrder = 10;
  v3.hl = { main, edge, label, lc, ltex, key: '', on: false };
  v3.hlGrp.add(main, edge, label);
  return v3.hl;
}
function clearHover3D() {
  if (!v3.hl) return;
  v3.hl.on = false; v3.hl.key = ''; v3.hl.target = null;
  v3.hlGrp.visible = false;
}
function hover3D(e) {
  if (document.body.classList.contains('mira') || document.body.classList.contains('miraArea')) return clearHover3D();   // si sceglie il bersaglio (o si mira un'area): niente casella
  if (MV.on) return hoverMuovi(e);
  const t = moverToken();
  if (!t || !v3.T) return clearHover3D();
  const cell = floorCellAt(e, t);
  if (!cell || (cell[0] === t.x && cell[1] === t.y)) return clearHover3D();
  const f = moveField(t), hl = hlMeshes(), sz = t.size || 1;
  const ck = cell[0] + ',' + cell[1];
  // occupata da una pedina viva (sopra le pedine a terra ci si può fermare, come in 2D)
  const occupied = S.tokens.some(o => o.id !== t.id && !o.hidden && !isDown(o) && o.x < cell[0] + sz && cell[0] < o.x + (o.size || 1) && o.y < cell[1] + sz && cell[1] < o.y + (o.size || 1));
  const steps = f.dist.get(ck), propHere = !isGm() && onProp(cell[0], cell[1], sz);
  const ok = steps !== undefined && !occupied && !propHere;
  const key = ck + '|' + f.key + '|' + occupied + '|' + propHere;
  hl.on = true; v3.hlGrp.visible = true;
  hl.target = ok ? { x: cell[0], y: cell[1], steps } : { x: cell[0], y: cell[1], why: occupied ? 'La casella è occupata' : propHere ? 'In quella casella c\'è un oggetto' : 'Non ci puoi arrivare: muri, porte chiuse o oggetti bloccano il passaggio' };
  if (key === hl.key) return;
  hl.key = key;
  showCell3D(cell, sz, ok, ok ? (steps * 1.5).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m' : '✕');
}
// «Muovi»: casella puntata con i metri del percorso più breve, e il percorso disegnato sul pavimento
function hoverMuovi(e) {
  const c = floorCellAt(e, MV.t), sz = MV.t.size || 1;
  if (!c) { clearHover3D(); linea3D(null); return; }
  const via = passaSopra(c[0], c[1]);
  const mt = via && MV.f.dist.get(c[0] + ',' + c[1]) * 1.5, pc = via ? perche(via) : '';   // col terreno difficile i passi costano il doppio; il balzo: la distanza in linea retta
  showCell3D(c, sz, !!via, via ? mt.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' m' + (pc ? ' · ' + pc : '') : '✕');
  linea3D(via ? tracciato(via) : null, sz);
}
// le caselle raggiungibili (mv = stato di movimento.js, null = via) e la linea del percorso
const W3 = (x, y, sz) => { const g = grid(), k = k3(); return [(g.ox + (x + sz / 2) * g.size) * k, (g.oy + (y + sz / 2) * g.size) * k]; };
function linea3D(cells, sz) {
  const T = v3.T; if (!T) return;
  if (v3.mvLine) { v3.scene.remove(v3.mvLine); v3.mvLine.geometry.dispose(); v3.mvLine.material.dispose(); v3.mvLine = null; }
  if (!cells) return;
  // pallini bianchi lungo il percorso (come in 2D)
  const pts = puntiPercorso(cells, .3), cw = grid().size * k3();
  const geo = new T.CircleGeometry(cw * .06, 12); geo.rotateX(-Math.PI / 2);
  const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthTest: false }), Math.max(1, pts.length));
  const M = new T.Matrix4();
  pts.forEach(([x, y], i) => { const [a, b] = W3(x, y, sz || 1); M.makeTranslation(a, .06, b); m.setMatrixAt(i, M); });
  m.count = pts.length; m.renderOrder = 9; v3.mvLine = m; v3.scene.add(m);
}
hooks.muovi3D = mv => {
  if (!v3.T || !v3.scene) return;
  if (v3.mvTiles) { v3.scene.remove(v3.mvTiles); v3.mvTiles.geometry.dispose(); v3.mvTiles.material.dispose(); v3.mvTiles = null; }
  linea3D(null); clearHover3D();
  if (!mv) return;
  const T = v3.T, side = grid().size * k3() * .92, celle = caselleRaggiunte(mv);   // caselle singole, senza sovrapposizioni
  const geo = new T.PlaneGeometry(side, side); geo.rotateX(-Math.PI / 2);
  const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: .22, depthWrite: false }), Math.max(1, celle.length));
  const M = new T.Matrix4();
  celle.forEach(([x, y], i) => { const [a, b] = W3(x, y, 1); M.makeTranslation(a, .02, b); m.setMatrixAt(i, M); });
  m.count = celle.length; m.renderOrder = 2; v3.mvTiles = m; v3.scene.add(m);
};
// casella evidenziata sul pavimento con l'etichetta (metri o ✕)
function showCell3D(cell, sz, ok, text) {
  const hl = hlMeshes(), g = grid(), k = k3();
  hl.on = true; v3.hlGrp.visible = true;
  const cellW = g.size * k, side = cellW * sz;
  const cxm = (g.ox + (cell[0] + sz / 2) * g.size) * k, czm = (g.oy + (cell[1] + sz / 2) * g.size) * k;
  const col = ok ? 0xffc857 : 0xff4a3a;
  hl.main.material.color.setHex(col); hl.edge.material.color.setHex(ok ? 0xffe2a0 : 0xff9a8a);
  hl.main.scale.set(side * .96, side * .96, 1); hl.main.position.set(cxm, 0.025, czm);
  hl.edge.scale.set(side * .96, side * .96, 1); hl.edge.position.set(cxm, 0.03, czm);
  // etichetta con i metri
  const x = hl.lc.getContext('2d');
  x.clearRect(0, 0, 256, 96);
  x.fillStyle = 'rgba(15,12,8,.82)'; x.beginPath(); x.roundRect(8, 14, 240, 68, 18); x.fill();
  x.strokeStyle = ok ? '#ffc857' : '#ff6a5a'; x.lineWidth = 4; x.stroke();
  x.fillStyle = ok ? '#ffe9b8' : '#ffb4a8'; x.font = 'bold 40px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 50);
  hl.ltex.needsUpdate = true;
  hl.label.scale.set(1.1, 1.1 * 96 / 256, 1);
  hl.label.position.set(cxm, 0.55, czm);
}
// Col mouse: la casella si vede passandoci sopra, il clic sposta. Col dito (telefono, tablet): il primo tocco mostra
// la casella con i metri, un secondo tocco sulla stessa casella sposta la pedina (toccandone un'altra si cambia).
let touchPick = null;
function moveClick3D(e) {
  hover3D(e);
  const t = moverToken(), h = v3.hl && v3.hl.on && v3.hl.target;
  if (!t) { const io = S.tokens.find(x => x.id === v3.viewer); if (io && soloConMuovi(io)) toast(AVVISO_MUOVI); }
  if (!t || !h) { touchPick = null; return; }
  if (e.pointerType === 'touch') {
    const key = t.id + ':' + h.x + ',' + h.y;
    if (!touchPick || touchPick.key !== key || Date.now() - touchPick.t > 8000) {
      touchPick = { key, t: Date.now() };
      if (h.why) toast(h.why, true);
      else if (!v3.touchHint) { v3.touchHint = true; toast('Tocca di nuovo la casella per andarci'); }
      return;
    }
    touchPick = null;
  }
  if (h.why) return toast(h.why, true);
  const x = h.x, y = h.y;
  clearHover3D();
  // come in 2D: il Master sposta direttamente, il giocatore passa dal server (la pedina resta ferma lì nel frattempo)
  moveTo(t, x, y).catch(er => toast(er.message || 'Spostamento non salvato, riprova', true));
}

/* ---------- collegamenti con il resto del gioco ---------- */
hooks.ping3d = (p, color, name) => { if (v3.T && v3.scene) showPing3D(p, { color, name }); };
['pedine', 'mappa', 'muri', 'oggetti', 'disegni', 'membri', 'nebbia', 'scena', 'terreno'].forEach(ev => on(ev, () => { if (v3.on) update3D(); }));
// solo l'orientamento è cambiato (pedine.js): si girano le creature 3D, senza ricostruire la scena
on('sguardi', () => {
  if (!v3.on) return;
  S.tokens.forEach(t => {
    const s = v3.standees[t.id];
    if (s && s.cr && typeof t.fy === 'number' && t.fy !== s.lastFy) { s.lastFy = t.fy; giraVerso(s.cr, t.fy); }
  });
});
on('selezione', () => { if (v3.on) syncTokens(); });
on('turno', () => { if (v3.on) syncTokens(); });
// il Master cambia la scena in onda: il giocatore torna alla vista 2D (la scena nuova la vede prima dall'alto)
on('scena', () => {
  if (!v3.on || isGm()) return;
  exit3D();
  toast('Il Master ha cambiato scena: sei tornato alla vista 2D («Vista 3D» per rientrare)');
});
// 📊 e 🙈 nella barra in alto (solo in 3D): le stesse opzioni del menu «Mostra / nascondi»


// con gli occhi di una creatura 3D: quando si gira la visuale, la creatura si gira per tutti (campo fy della pedina,
// al massimo ~3 scritture al secondo mentre si gira, più una finale quando ci si ferma)
function sguardo() {
  if (!v3.viewer) return;
  const t = S.tokens.find(x => x.id === v3.viewer);
  if (!t || !modelloDi(t)) return;
  const fy = Math.atan2(Math.sin(v3.yaw), Math.cos(v3.yaw)), now = performance.now();
  // dall'alto il mio modello si gira subito dove guarda la visuale (agli altri arriva con setFacing, qui sotto)
  // (solo quando la visuale gira davvero: così un attacco o la camminata possono girarlo altrove finché non la muovo)
  const me = v3.alto && v3.standees[t.id];
  if (me && me.cr && v3.yawSg !== v3.yaw) { giraVerso(me.cr, fy); me.lastFy = fy; }
  v3.yawSg = v3.yaw;
  const last = typeof v3.fySent === 'number' && v3.fyTok === t.id ? v3.fySent : (typeof t.fy === 'number' ? t.fy : null);
  const d = last === null ? 9 : Math.abs(Math.atan2(Math.sin(fy - last), Math.cos(fy - last)));
  if ((d > .12 && now - (v3.fyT || 0) > 350) || (d > .02 && now - (v3.fyT || 0) > 1200)) {
    v3.fySent = fy; v3.fyTok = t.id; v3.fyT = now; setFacing(t.id, fy);
  }
}

// punto a terra (x, z) della casella di una pedina, anche senza sagoma (la pedina con cui guardo): per gli attacchi
v3.posDi = id => {
  const t = S.tokens.find(x => x.id === id); if (!t) return null;
  const g = grid(), k = k3(), h = (t.size || 1) / 2;
  return [(g.ox + (t.x + h) * g.size) * k, (g.oy + (t.y + h) * g.size) * k];
};
// telecamera libera (Master): scivola fino ad avere la pedina al centro, con la stessa altezza e inclinazione
// (selezione con un clic, dalla finestra del combattimento, o quando passa il turno)
let fuoco = 0;
const ORB_MIN = 1.5, ORB_MAX = 20;                      // dall'alto (giocatori): distanza minima e massima dalla pedina
hooks.focus3D = id => {
  if (!v3.on || v3.viewer || !v3.free) return;
  const s = v3.standees[id], p = (s && s.pos) || v3.posDi(id); if (!p) return;
  // dall'alto e un po' dietro il modello (come piace al Master: si vede la pedina e lo spazio attorno), guardando dove
  // guarda lui (il modello guarda verso +Z girato di cr.yaw; la telecamera verso -Z girata di v3.yaw: yaw + π).
  // Senza modello: la direzione della pedina (fy), se c'è. Se un muro sta in mezzo, gira attorno finché la vede.
  const t = S.tokens.find(x => x.id === id), U = s && s.cr ? s.cr.h / 1.75 : 1;
  let y1 = s && s.cr && s.cr.yaw != null ? s.cr.yaw + Math.PI : (t && typeof t.fy === 'number' ? t.fy : v3.yaw);
  let d = 3.6 + 1.2 * U, alto = 5.6 + 1.2 * U;
  const T = v3.T, occhio = new T.Vector3(p[0], 1.1 * U, p[1]), muri = v3.wallGrp ? [v3.wallGrp] : [];
  const libera = (yy, dd, hh) => {
    if (!muri.length) return true;
    const c = new T.Vector3(p[0] + Math.sin(yy) * dd, hh, p[1] + Math.cos(yy) * dd), dir = c.clone().sub(occhio), L = dir.length();
    return !new T.Raycaster(occhio, dir.normalize(), 0.3, L).intersectObjects(muri, true).length;
  };
  if (!libera(y1, d, alto)) {
    const prova = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map(k => y1 + k * Math.PI / 6).find(yy => libera(yy, d, alto));
    if (prova !== undefined) y1 = prova; else { d = 1.4; alto = 8; }      // chiusa tra i muri: quasi dall'alto
  }
  const fx = -Math.sin(y1), fz = -Math.cos(y1);
  const f = v3.free, x0 = f.x, y0 = f.y, z0 = f.z, w0 = v3.yaw, q0 = v3.pitch;
  const x1 = p[0] - fx * d, z1 = p[1] - fz * d, h1 = alto, q1 = -Math.atan2(alto - 1.1 * U, d);
  const dw = Math.atan2(Math.sin(y1 - w0), Math.cos(y1 - w0)), t0 = performance.now(), mio = ++fuoco;
  const passo = () => {
    if (mio !== fuoco || !v3.free) return;
    const u = Math.min(1, (performance.now() - t0) / 600), e = u * u * (3 - 2 * u);
    v3.free.x = x0 + (x1 - x0) * e; v3.free.z = z0 + (z1 - z0) * e; v3.free.y = y0 + (h1 - y0) * e;
    v3.yaw = w0 + dw * e; v3.pitch = q0 + (q1 - q0) * e;
    if (u < 1) requestAnimationFrame(passo);
  };
  passo();
};

// In 3D il menu in alto (#toolbar) si nasconde: compare portando il mouse in cima, toccando la linguetta «Menu»,
// o finché si usa (un menu a tendina aperto); se ne va poco dopo che il mouse è uscito
let tbT = 0;
function menuScompare() {
  const tb = $('toolbar'); if (!tb || $('tbHandle')) return;
  // nel browser automatico delle prove resta fermo (cliccano i pulsanti), salvo chi prova proprio questo (tv_menu3d)
  let prova = false; try { prova = localStorage.getItem('tv_menu3d') === '1'; } catch (e) { /* niente */ }
  if (navigator.webdriver && !prova) return;
  document.body.classList.add('menu3dScompare');
  const h = document.createElement('div'); h.id = 'tbHandle'; h.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>Menu';
  vp.appendChild(h);
  const mostra = () => { clearTimeout(tbT); tb.classList.add('vis'); vp.classList.add('tbVis'); };
  const nascondi = (ms = 700) => { clearTimeout(tbT); tbT = setTimeout(() => { if (tb.matches(':focus-within') || tb.matches(':hover')) return; tb.classList.remove('vis'); vp.classList.remove('tbVis'); }, ms); };
  h.addEventListener('mouseenter', mostra);
  h.addEventListener('click', () => (tb.classList.contains('vis') ? nascondi(0) : mostra()));
  tb.addEventListener('mouseenter', () => { if (vp.classList.contains('mode3d')) mostra(); });
  tb.addEventListener('mouseleave', () => { if (vp.classList.contains('mode3d')) nascondi(); });
  tb.addEventListener('focusout', () => { if (vp.classList.contains('mode3d')) nascondi(); });
  vp.addEventListener('pointermove', e => {
    if (!vp.classList.contains('mode3d') || e.pointerType === 'touch') return;
    if (e.clientY - vp.getBoundingClientRect().top < 14) mostra();
  });
  // toccando il 3D (telefono, tablet) il menu aperto si richiude
  vp.addEventListener('pointerdown', e => { if (vp.classList.contains('mode3d') && !tb.contains(e.target) && e.target !== h) nascondi(0); });
}
