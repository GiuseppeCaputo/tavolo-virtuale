// Creature 3D animate al posto delle sagome (campione). Sulla pedina il campo pubblico «m3» dice quale modello:
// lo sceglie il Master (o il giocatore per la sua pedina) nella finestra della pedina; le creature del bestiario
// lo ricevono da sole quando c'è un modello adatto (modelloPer). Senza m3, o se il modello non si carica, resta la sagoma.
// I modelli sono in public/modelli/creature (preparati da strumenti/modelli3d/creature.mjs, pacchetti CC0:
// Quaternius e KayKit). Ognuno ha 3-4 animazioni: Idle (ferma), Walk (cammina), Death (a terra), Hit (colpita).
const loaderGltf = () => import('./modelli3d.js').then(m => m.loaderGltf());   // solo quando serve (la vista 3D)

// file → altezza in metri di una creatura di taglia 1 (le più grandi crescono con la taglia)
const FILE = { drago: 1.3, orco: 1.9, demone: 1.9, lupo: .95, ragno: .55, scheletro: 1.7, scheletro_mago: 1.7, guerriero: 1.7, barbaro: 1.7, mago: 1.7, ladro: 1.7 };
const DRAGHI = { nero: '#4a4550', blu: '#5a86d6', verde: '#5fa35a', rosso: '#d0503c', bianco: '#eef2f6', oro: '#e8c25a', argento: '#c9d1da', ottone: '#d8a95a', bronzo: '#b07a3e', rame: '#c8744a' };
// id del modello sulla pedina → [nome nel menu, file, altezza (se diversa), colore]
export const CREATURE = Object.assign({
  drago: ['Drago', 'drago'],
  lupo: ['Lupo', 'lupo'], lupo_bianco: ['Lupo bianco', 'lupo', 0, '#f2f4f8'], lupo_scuro: ['Lupo scuro (worg)', 'lupo', 0, '#6b5a48'],
  ragno: ['Ragno', 'ragno'],
  scheletro: ['Scheletro guerriero', 'scheletro'], scheletro_mago: ['Scheletro mago', 'scheletro_mago'],
  goblin: ['Goblin', 'orco', 1.1], orco: ['Orco / bugbear', 'orco'], ogre: ['Ogre', 'orco', 1.5, '#c9b48a'],
  demone: ['Demone / diavolo', 'demone'],
  guerriero: ['Guerriero', 'guerriero'], barbaro: ['Barbaro', 'barbaro'], mago: ['Mago', 'mago'], ladro: ['Ladro', 'ladro'],
}, Object.fromEntries(Object.entries(DRAGHI).map(([c, hex]) => ['drago_' + c, ['Drago ' + c, 'drago', 0, hex]])));
export const nomeModello = id => CREATURE[id] ? CREATURE[id][0] : '';
export const okModello = id => !!CREATURE[id];

// modello adatto a una creatura del bestiario (id inglese «m.id», nome italiano «m.n», tipo «m.t»); '' se non c'è
export function modelloPer(m) {
  if (!m) return '';
  const id = m.id || '', n = (m.n || '').toLowerCase();
  if (m.t === 'Drago' && /drago|wyrmling/.test(n) && !/tartaruga|mezzo/.test(n)) {
    const c = Object.keys(DRAGHI).find(k => n.includes(k === 'oro' ? "d'oro" : k));
    return c ? 'drago_' + c : 'drago';
  }
  if (id === 'skeleton') return 'scheletro';
  if (id === 'wight') return 'scheletro_mago';
  if (id === 'winter-wolf') return 'lupo_bianco';
  if (id === 'worg' || id === 'hell-hound') return 'lupo_scuro';
  if (/^(wolf|dire-wolf|werewolf-wolf)$/.test(id)) return 'lupo';
  if (/spider/.test(id)) return 'ragno';
  if (/^goblin/.test(id)) return 'goblin';
  if (/^(hobgoblin|bugbear)/.test(id)) return 'orco';
  if (/^(ogre|troll)$/.test(id)) return 'ogre';
  if (/devil|^(balor|glabrezu|hezrou|nalfeshnee|vrock|pit-fiend|imp|quasit|dretch|lemure)$/.test(id)) return 'demone';
  if (m.t === 'Umanoide') {
    if (/^(knight|guard|warrior|gladiator|noble|pirate)/.test(id)) return 'guerriero';
    if (/^(bandit|berserker|tough)/.test(id)) return 'barbaro';
    if (/^(mage|archmage|cultist|priest|druid)/.test(id)) return 'mago';
    return 'ladro';
  }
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
  const k = Math.min(want / src.sz.y, cell * (file === 'drago' ? 1.3 : 1.02) / Math.max(src.sz.x, src.sz.z, .01));
  const holder = new T.Group();                  // gira verso dove cammina
  obj.scale.setScalar(k);
  obj.position.set(-src.ctr.x * k, -src.min.y * k + .06, -src.ctr.z * k);
  holder.add(obj); grp.add(holder);
  const mix = new T.AnimationMixer(obj), act = {};
  src.clips.forEach(c => { act[c.name] = mix.clipAction(c); });
  if (act.Death) { act.Death.setLoop(T.LoopOnce); act.Death.clampWhenFinished = true; }
  if (act.Hit) { act.Hit.setLoop(T.LoopOnce); }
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
export function tickCreatura(st, dt, moving, dir, down, faceYaw) {
  if (down) play(st, 'Death', .2);
  else if (moving) play(st, st.act.Walk ? 'Walk' : 'Idle', .2);
  else play(st, 'Idle', .35);
  let want = st.yaw;
  if (moving && !down && dir) want = Math.atan2(dir[0], dir[1]);
  if (want === null) want = faceYaw;             // appena comparsa: guarda verso chi la vede
  if (st.yaw === null) st.yaw = want;
  let d = want - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  st.yaw += d * Math.min(1, dt * 8);
  st.holder.rotation.y = st.yaw;
  st.mix.update(Math.min(dt, .1));
}
export function liberaCreatura(st) { if (st) { st.mix.stopAllAction(); st.mix.uncacheRoot(st.obj); } }
