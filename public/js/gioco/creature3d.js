// Creature 3D animate al posto delle sagome. Sulla pedina il campo pubblico «m3» dice quale modello:
// lo sceglie il Master (o il giocatore per la sua pedina) nella finestra della pedina; le creature del bestiario
// lo ricevono da sole quando c'è un modello adatto (modelloPer). Senza m3, o se il modello non si carica, resta la sagoma.
// I modelli sono in public/modelli/creature: generati con Meshy (piano Pro, licenza privata) dalle immagini di Giuseppe,
// uniti e compressi con strumenti/modelli3d/meshy.mjs. Animazioni: Idle (ferma), Walk (cammina), Death (a terra),
// Hit (colpita), Attack (attacco, per ora non usata).
const loaderGltf = () => import('./modelli3d.js').then(m => m.loaderGltf());   // solo quando serve (la vista 3D)

// file → altezza in metri di una creatura di taglia 1 (le più grandi crescono con la taglia)
const FILE = { scheletro: 1.75, zombi: 1.75, goblin: 1.1, bandito: 1.75 };
// id del modello sulla pedina → [nome nel menu, file, altezza (se diversa), colore]
export const CREATURE = {
  scheletro: ['Scheletro guerriero', 'scheletro'],
  zombi: ['Zombi', 'zombi'], zombi_ogre: ['Zombi ogre', 'zombi', 1.45, '#c8d6b0'],
  // varianti dello stesso modello: un po' più piccole e spente o più grandi e scure, per riconoscerle
  goblin_tirapiedi: ['Goblin tirapiedi', 'goblin', 1, '#c9c6b8'], goblin: ['Goblin guerriero', 'goblin'], goblin_capo: ['Goblin capo', 'goblin', 1.25, '#e6c9a8'],
  bandito: ['Bandito', 'bandito'], bandito_capo: ['Capitano dei banditi', 'bandito', 1.85, '#d9c4b0'],
  assassino: ['Assassino / spia', 'bandito', 0, '#9a98a6'],
};
export const nomeModello = id => CREATURE[id] ? CREATURE[id][0] : '';
export const okModello = id => !!CREATURE[id];

// modello adatto a una creatura del bestiario (id inglese «m.id», nome italiano «m.n», tipo «m.t»); '' se non c'è
export function modelloPer(m) {
  if (!m) return '';
  const id = m.id || '';
  if (id === 'skeleton') return 'scheletro';
  if (id === 'zombie') return 'zombi';
  if (id === 'ogre-zombie') return 'zombi_ogre';
  if (id === 'goblin-minion') return 'goblin_tirapiedi';
  if (id === 'goblin-warrior') return 'goblin';
  if (id === 'goblin-boss') return 'goblin_capo';
  if (id === 'bandit' || id === 'tough') return 'bandito';
  if (id === 'bandit-captain') return 'bandito_capo';
  if (/^(assassin|spy|scout)$/.test(id)) return 'assassino';
  return '';
}

/* ---------- caricamento: ogni file si scarica una volta, poi si copia per ogni pedina ---------- */
const cache = {};
function loadFile(T, file) {
  if (!cache[file]) cache[file] = loaderGltf().then(({ l }) => l.loadAsync('modelli/creature/' + file + '.glb')).then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; } });
    // misura in piedi (prima posa di Idle): altezza, larghezza e profondità
    const mix = new T.AnimationMixer(g.scene), idle = g.animations.find(a => a.name === 'Idle');
    if (idle) { mix.clipAction(idle).play(); mix.update(0); }
    g.scene.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(g.scene), sz = b.getSize(new T.Vector3());
    mix.stopAllAction(); mix.uncacheRoot(g.scene);
    return { scene: g.scene, clips: g.animations, sz, min: b.min.clone(), ctr: b.getCenter(new T.Vector3()) };
  });
  return cache[file];
}

// crea il modello di una pedina dentro «grp»: risolve con lo stato da animare (tick), o null se non si può
export async function creaCreatura(T, id, size, grp) {
  const def = CREATURE[id]; if (!def) return null;
  const [, file, h0, tint] = def;
  const src = await loadFile(T, file), { clone } = await loaderGltf();
  const obj = clone(src.scene);
  if (tint) {                                    // colore: le texture della creatura tinte (draghi, lupi, ogre)
    const col = new T.Color(tint);
    obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.copy(col); } });
  }
  const s = size || 1, cell = s * 1.5;
  const want = (h0 || FILE[file] || 1.7) * Math.max(s, .5);
  // in altezza come deve essere, ma senza uscire troppo dalle sue caselle (le ali del drago possono sporgere un po')
  const k = Math.min(want / src.sz.y, cell * 1.02 / Math.max(src.sz.x, src.sz.z, .01));
  const holder = new T.Group();                  // gira verso dove cammina
  obj.scale.setScalar(k);
  obj.position.set(-src.ctr.x * k, -src.min.y * k + .06, -src.ctr.z * k);
  holder.add(obj); grp.add(holder);
  const mix = new T.AnimationMixer(obj), act = {};
  src.clips.forEach(c => { act[c.name] = mix.clipAction(c); });
  if (act.Death) { act.Death.setLoop(T.LoopOnce); act.Death.clampWhenFinished = true; }
  if (act.Hit) { act.Hit.setLoop(T.LoopOnce); }
  if (act.Attack) { act.Attack.setLoop(T.LoopOnce); }
  const st = { holder, obj, mix, act, cur: null, h: src.sz.y * k, yaw: null };
  play(st, 'Idle', 0);
  if (act.Idle) act.Idle.time = Math.random() * act.Idle.getClip().duration;   // non tutte in sincrono
  return st;
}
function play(st, name, fade = .25) {
  const a = st.act[name]; if (!a || st.cur === name) return;
  const old = st.cur && st.act[st.cur];
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
  if (old && fade) old.crossFadeTo(a, fade, false); else if (old) old.stop();
  st.cur = name;
}
// un colpo: breve sussulto, poi torna a quello che faceva
export function colpita(st) {
  if (!st || !st.act.Hit || st.cur === 'Death') return;
  const a = st.act.Hit; a.reset(); a.setEffectiveWeight(1); a.play(); a.fadeOut(.6);
}
// a ogni fotogramma: cammina se si sta spostando (girata verso dove va), a terra se è a 0 PF, altrimenti ferma
// a ogni fotogramma: cammina se si sta spostando (girata verso dove va), a terra se è a 0 PF, altrimenti ferma.
// st.want = dove guarda da ferma: l'ultima direzione di marcia, o quella scelta da chi la «impersona» (giraVerso)
export function tickCreatura(st, dt, moving, dir, down, faceYaw) {
  if (down) play(st, 'Death', .2);
  else if (moving) play(st, st.act.Walk ? 'Walk' : 'Idle', .2);
  else play(st, 'Idle', .35);
  if (moving && !down && dir) st.want = Math.atan2(dir[0], dir[1]);
  if (st.want == null) st.want = faceYaw;        // appena comparsa: guarda verso chi la vede
  if (st.yaw === null) st.yaw = st.want;
  let d = st.want - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  st.yaw += d * Math.min(1, dt * 8);
  st.holder.rotation.y = st.yaw;
  st.mix.update(Math.min(dt, .1));
}
// chi guarda con gli occhi della creatura gira la visuale: la creatura si gira con lui. fy = direzione della
// telecamera (v3.yaw, che guarda verso -Z); il modello guarda verso +Z, quindi mezzo giro in più
export function giraVerso(st, fy) { if (st) st.want = fy + Math.PI; }
export function liberaCreatura(st) { if (st) { st.mix.stopAllAction(); st.mix.uncacheRoot(st.obj); } }
