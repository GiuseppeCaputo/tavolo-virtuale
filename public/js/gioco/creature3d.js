// Creature 3D animate al posto delle sagome. Sulla pedina il campo pubblico «m3» dice quale modello: le creature del
// bestiario lo ricevono da sole quando c'è un modello adatto (modelloPer); nella finestra della pedina si può cambiare,
// ma per una creatura del bestiario solo tra le varianti della sua famiglia (modelliPer). Senza m3, o se il modello non si carica, resta la sagoma.
// I modelli sono in public/modelli/creature: generati con Meshy (piano Pro, licenza privata) dalle immagini di Giuseppe,
// uniti e compressi con strumenti/modelli3d/meshy.mjs. Animazioni: Idle (ferma), Walk (cammina), Death (a terra),
// Hit (colpita), Attack (attacco, per ora non usata), Guardia e GuardiaNuda (in combattimento, con o senza arma: prese dallo
// zombi, valgono per tutti gli umanoidi di Meshy). Le mani sono chiuse a pugno (meshy.mjs --pugni) e il file dice dove
// impugnano (extras.pugni): lì si infila l'arma, un modello a parte in public/modelli/armi (strumenti/modelli3d/armi.mjs).
const loaderGltf = () => import('./modelli3d.js').then(m => m.loaderGltf());   // solo quando serve (la vista 3D)

// file → altezza in metri di una creatura di taglia 1 (le più grandi crescono con la taglia)
const FILE = { scheletro: 1.75, zombi: 1.75, goblin: 1.1, bandito: 1.75, troll: 1.75, cultista: 1.75 };
// versione di ogni file: i modelli restano nella cache del browser per giorni, quindi quando un file cambia si alza il
// suo numero (finisce nell'indirizzo, ?v=…) e i browser lo riscaricano
const VER = { scheletro: 8, zombi: 9, goblin: 9, bandito: 8, troll: 7, cultista: 7, spada: 2, pugnale: 2, scimitarra: 2, ascia: 2, arco: 2, scudo: 2,
  spadone: 1, lancia: 1, tridente: 1, alabarda: 1, maglio: 1, ascia_bipenne: 1, mazza: 1, mazza_chiodata: 1, falcetto: 1, balestra_leggera: 1 };
// id del modello sulla pedina → [nome nel menu, file, altezza (se diversa), variante, arma se la pedina non ne dice nessuna]
// Varianti dello stesso file (stessa famiglia): colori ricalcolati sulla texture e proporzioni/postura cambiate sulle
// ossa (vedi «varianti» più giù). Nel menu della pedina di una creatura del bestiario escono solo i modelli della sua famiglia.
const GOBLIN_TIRAPIEDI = { pelle: { h: -10, s: .95, l: 1.06 }, vesti: { s: .55, l: 1.1 }, metallo: { l: .9 }, gobbo: .22,
  ossa: { head: [1.12, 1.12, 1.12], leftarm: [.86, 1, .86], rightarm: [.86, 1, .86], leftupleg: [.88, 1, .88], rightupleg: [.88, 1, .88], spine2: [.92, 1, .92] } };
const GOBLIN_CAPO = { pelle: { h: 14, s: 1.1, l: .78 }, vesti: { s: .75, l: .6 }, metallo: { l: .75 }, gobbo: -.06,
  ossa: { spine2: [1.14, 1.04, 1.1], leftarm: [1.12, 1, 1.12], rightarm: [1.12, 1, 1.12], neck: [1.1, 1, 1.1], head: [.96, .96, .96], leftupleg: [1.08, 1, 1.08], rightupleg: [1.08, 1, 1.08] } };
const ZOMBI_OGRE = { pelle: { l: .85, s: 1.1 }, vesti: { l: .8 }, gobbo: .16,
  ossa: { spine2: [1.2, 1.05, 1.15], leftarm: [1.25, 1.05, 1.25], rightarm: [1.25, 1.05, 1.25], leftforearm: [1.15, 1, 1.15], rightforearm: [1.15, 1, 1.15], head: [.88, .88, .88], leftupleg: [1.15, 1, 1.15], rightupleg: [1.15, 1, 1.15] } };
// umani: la pelle è chiara e calda (il cuoio è più scuro)
const PELLE_UMANA = { tono: [8, 40], lmin: .42 };
const BANDITO_CAPO = { pelleTono: PELLE_UMANA, vesti: { verso: 5, k: .35, s: 1.1, l: .8 }, metallo: { l: .85 }, gobbo: -.05,
  ossa: { spine2: [1.1, 1.03, 1.08], leftarm: [1.08, 1, 1.08], rightarm: [1.08, 1, 1.08], neck: [1.06, 1, 1.06] } };
// il fanatico: i ricami rossi della tunica diventano d'oro (la tunica nera resta), più alto e impettito
const CULTISTA_FANATICO = { pelleTono: PELLE_UMANA, vesti: { da: [335, 15], smin: .35, verso: 44, k: .9, s: 1.15, l: 1.3 }, gobbo: -.05,
  ossa: { spine2: [1.06, 1.02, 1.05], leftarm: [1.04, 1, 1.04], rightarm: [1.04, 1, 1.04] } };
const ASSASSINO = { pelleTono: PELLE_UMANA, vesti: { s: .35, l: .5 }, metallo: { l: .7 }, gobbo: .06,
  ossa: { spine2: [.92, 1, .92], leftarm: [.9, 1, .9], rightarm: [.9, 1, .9], leftupleg: [.94, 1, .94], rightupleg: [.94, 1, .94] } };
export const CREATURE = {
  scheletro: ['Scheletro guerriero', 'scheletro', 0, null, 'spada_corta'],
  zombi: ['Zombi', 'zombi'], zombi_ogre: ['Zombi ogre', 'zombi', 1.45, ZOMBI_OGRE],
  goblin_tirapiedi: ['Goblin tirapiedi', 'goblin', 1, GOBLIN_TIRAPIEDI, 'pugnale'], goblin: ['Goblin guerriero', 'goblin', 0, null, 'scimitarra'],
  goblin_capo: ['Goblin capo', 'goblin', 1.25, GOBLIN_CAPO, 'scimitarra+scudo'],
  bandito: ['Bandito', 'bandito', 0, null, 'scimitarra'], bandito_capo: ['Capitano dei banditi', 'bandito', 1.85, BANDITO_CAPO, 'scimitarra'],
  assassino: ['Assassino / spia', 'bandito', 0, ASSASSINO, 'spada_corta'],
  cultista: ['Cultista', 'cultista', 0, null, 'pugnale'], cultista_fanatico: ['Cultista fanatico', 'cultista', 1.8, CULTISTA_FANATICO, 'pugnale'],
  troll: ['Troll', 'troll', 1.4],                 // grande (2 caselle): circa 2,8 m; artigli, niente armi
};
// modelli che si possono dare a una pedina: per una creatura del bestiario solo quelli della sua famiglia (stesso file),
// (nessuno se non ce n'è ancora uno adatto), per le altre pedine (personaggi, pedine fatte a mano) tutti
export function modelliPer(t) {
  if (!t || !t.mon) return Object.keys(CREATURE);
  const m = modelloPer({ id: t.mon });
  return m ? Object.keys(CREATURE).filter(k => CREATURE[k][1] === CREATURE[m][1]) : [];
}

/* ---------- armi in mano ---------- */
// id → [nome, file in modelli/armi, misura rispetto al file]. Sulla pedina l'arma è una stringa: '' (nessuna), un id,
// oppure «id+scudo»; lo scudo va sull'avambraccio sinistro, l'arco nella mano sinistra.
// Il quinto (−1) gira l'arma dall'altra parte su sé stessa: la lama dell'ascia sta da un solo lato e va verso il nemico.
// Il quarto numero sposta la presa (metri, per un umano) verso il mignolo, cioè più su lungo il manico: il centro del
// pugno chiuso sta un po' verso il pollice, e con la presa del file la mano finiva sul pomolo.
export const ARMI = {
  spada: ['Spada lunga', 'spada', 1, .045], spada_corta: ['Spada corta', 'spada', .74, .035], scimitarra: ['Scimitarra', 'scimitarra', 1, .045],
  pugnale: ['Pugnale', 'pugnale', 1, .015], ascia: ['Ascia', 'ascia', 1, .07, -1], arco: ['Arco', 'arco', 1, 0],
  // seconda tornata di Meshy (dicembre 2026); il giavellotto è la lancia più corta
  spadone: ['Spadone', 'spadone', 1, .05], lancia: ['Lancia', 'lancia', 1, 0], giavellotto: ['Giavellotto', 'lancia', .72, 0],
  tridente: ['Tridente', 'tridente', 1, 0], alabarda: ['Alabarda', 'alabarda', 1, 0, -1], maglio: ['Maglio', 'maglio', 1, .03],
  ascia_bipenne: ['Ascia bipenne', 'ascia_bipenne', 1, .03], mazza: ['Mazza', 'mazza', 1, .03], mazza_chiodata: ['Mazza chiodata', 'mazza_chiodata', 1, .03],
  falcetto: ['Falcetto', 'falcetto', 1, .02, -1], balestra_leggera: ['Balestra leggera', 'balestra_leggera', 1, 0],
};
// armi tenute nella mano sinistra, dritte (si tirano: arco e balestre)
const SINISTRA = new Set(['arco', 'balestra_leggera']);
// armi in asta: a riposo la punta in su (come un bastone), non verso terra
const ASTE = new Set(['lancia', 'giavellotto', 'tridente', 'alabarda']);
// a due mani (guardie GuardiaSpadone/GuardiaAsta e AttAsta da Mixamo, Att2Mani da Meshy): le armi «Due mani» sempre, le
// «Versatili» (spada lunga, lancia, tridente) se la seconda mano è libera (niente «+scudo», niente «+una» = la seconda
// mano tiene altro)
const DUE_MANI = new Set(['spadone', 'maglio', 'ascia_bipenne', 'alabarda']);
const VERSATILI = new Set(['spada', 'lancia', 'tridente']);
// scelte del menu «Arma» nella finestra della pedina
export const SCELTE_ARMA = [['spada', 'Spada lunga'], ['spada+scudo', 'Spada lunga e scudo'], ['spada_corta', 'Spada corta'],
  ['spada_corta+scudo', 'Spada corta e scudo'], ['scimitarra', 'Scimitarra'], ['scimitarra+scudo', 'Scimitarra e scudo'],
  ['pugnale', 'Pugnale'], ['ascia', 'Ascia'], ['ascia+scudo', 'Ascia e scudo'], ['arco', 'Arco'],
  ['spadone', 'Spadone'], ['ascia_bipenne', 'Ascia bipenne'], ['maglio', 'Maglio'], ['alabarda', 'Alabarda'],
  ['lancia', 'Lancia'], ['lancia+scudo', 'Lancia e scudo'], ['giavellotto', 'Giavellotto'], ['tridente', 'Tridente'], ['tridente+scudo', 'Tridente e scudo'],
  ['mazza', 'Mazza'], ['mazza+scudo', 'Mazza e scudo'], ['mazza_chiodata', 'Mazza chiodata'], ['mazza_chiodata+scudo', 'Mazza chiodata e scudo'],
  ['falcetto', 'Falcetto'], ['balestra_leggera', 'Balestra leggera'], ['scudo', 'Solo scudo']];
export const okArma = v => v === '' || /^[a-z_]{1,20}(\+scudo|\+una)?$/.test(v) && (v === 'scudo' || !!ARMI[v.split('+')[0]]);
// dai nomi delle armi (azioni del bestiario, caselle della plancia): la prima da mischia con un modello, lo scudo se c'è;
// l'arco solo se non c'è niente da mischia
const RX_ARMI = [['spada_corta', /spada corta|stocco/i], ['spadone', /spadone/i], ['spada', /spada/i], ['scimitarra', /scimitarr/i],
  ['pugnale', /pugnal/i], ['ascia_bipenne', /ascia bipenne|ascia a due mani/i], ['ascia', /ascia|asce/i],
  ['alabarda', /alabard/i], ['tridente', /tridente/i], ['giavellotto', /giavellott/i], ['lancia', /lancia(?! da cavaliere)/i],
  ['maglio', /maglio/i], ['mazza_chiodata', /mazza chiodat|morning ?star/i], ['mazza', /\bmazza\b(?!frusto)/i],
  ['falcetto', /falcett/i],
  // la lama del patto (warlock) diventa un pugnale
  ['pugnale', /lama del patto/i]];
export function armaDaNomi(nomi) {
  nomi = (nomi || []).map(n => String(n || '')).filter(Boolean);
  let main = '';
  for (const n of nomi) { const r = RX_ARMI.find(([, re]) => re.test(n)); if (r) { main = r[0]; break; } }
  const scudo = nomi.some(n => /scudo/i.test(n));
  if (!main && nomi.some(n => /\barco\b/i.test(n))) return 'arco';
  if (!main && nomi.some(n => /balestr/i.test(n))) return 'balestra_leggera';
  return main ? main + (scudo ? '+scudo' : '') : (scudo ? 'scudo' : '');
}
// arma di una creatura del bestiario (dalle sue azioni)
export const armaPer = m => armaDaNomi(((m && m.az) || []).map(a => a.n));
// arma da mostrare: scelta a mano (ar, '-' = nessuna), altrimenti quella automatica (ara: bestiario o plancia),
// altrimenti quella tipica del modello
export function armaDi(t) {
  if (!t) return '';
  if (t.ar && okArma(t.ar === '-' ? '' : t.ar)) return t.ar === '-' ? '' : t.ar;
  if (typeof t.ara === 'string' && okArma(t.ara)) return t.ara;
  return (CREATURE[t.m3] && CREATURE[t.m3][4]) || '';
}
export const nomeModello = id => CREATURE[id] ? CREATURE[id][0] : '';
export const okModello = id => !!CREATURE[id] || modelloPg(id);
// modello 3D di un personaggio (pagina del personaggio): chiave «@<altezza>@<indirizzo>»
const modelloPg = id => typeof id === 'string' && /^@[\d.]+@(https:|data:)/.test(id);
// quale modello mostra una pedina: quello del personaggio, altrimenti quello del campo m3
export function modelloDi(t) {
  if (t && typeof t.m3u === 'string' && /^(https:\/\/firebasestorage\.googleapis\.com\/|data:)/.test(t.m3u)) return '@' + (+t.m3h || 1.75) + '@' + t.m3u;
  return t && CREATURE[t.m3] ? t.m3 : '';
}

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
  if (id === 'troll') return 'troll';
  if (id === 'cultist') return 'cultista';
  if (id === 'cultist-fanatic') return 'cultista_fanatico';
  return '';
}

/* ---------- caricamento: ogni file si scarica una volta, poi si copia per ogni pedina ---------- */
const cache = {};
function loadFile(T, file) {
  const url = /^(https:|data:)/.test(file) ? file : 'modelli/creature/' + file + '.glb?v=' + (VER[file] || 1);
  if (!cache[file]) cache[file] = loaderGltf().then(({ l }) => l.loadAsync(url)).then(async g => {
    // le animazioni che mancano le presta lo zombi: ai personaggi dei giocatori e alle altre creature (le condizioni)
    if (file !== 'zombi') await prestaAnimazioni(T, g);
    // niente ombre delle creature: le ombre delle luci si rifanno solo quando cambiano muri e oggetti (luci3d.js), e una
    // creatura che si muove lascerebbe la sua ombra ferma sul muro
    g.scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
    // misura in piedi (prima posa di Idle): altezza, larghezza e profondità
    const mix = new T.AnimationMixer(g.scene), idle = g.animations.find(a => a.name === 'Idle');
    if (idle) { mix.clipAction(idle).play(); mix.update(0); }
    g.scene.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(g.scene), sz = b.getSize(new T.Vector3());
    mix.stopAllAction(); mix.uncacheRoot(g.scene);
    return { scene: g.scene, clips: g.animations, sz, min: b.min.clone(), ctr: b.getCenter(new T.Vector3()), pugni: (g.scene.userData || {}).pugni || null };
  });
  return cache[file];
}

// Le animazioni che un modello caricato da un giocatore non ha (camminata, guardia, colpita, a terra…) gliele presta lo
// zombi, che ha lo stesso scheletro umanoide: tracce rinominate sulle sue ossa, solo rotazioni (le proporzioni sono
// diverse) più l'altezza delle anche riportata alla sua
const SERVONO = ['Idle', 'Walk', 'Death', 'Hit', 'Guardia', 'GuardiaNuda', 'AttFendente', 'AttAffondo', 'AttArco', 'AttPugni', 'Parata', 'Schivata', 'ColpoForte', 'Att2Mani', 'Att2ManiB', 'Att2ManiCrit', 'GuardiaSpadone', 'GuardiaAsta', 'AttAsta', 'Lancio', 'Incanto', 'IncantoArea',
  'ProCade', 'ProTerra', 'ProSu', 'Svenuto', 'Stordito', 'Spaventato', 'Cieco', 'Corsa', 'Bere', 'Affascinato', 'Ferito', 'Inginocchiato'];   // condizioni e altro (da Mixamo)
async function prestaAnimazioni(T, g) {
  const manca = SERVONO.filter(n => !g.animations.some(a => a.name === n)); if (!manca.length) return;
  const z = await loadFile(T, 'zombi');
  const mie = {}; let hips = null;
  g.scene.traverse(o => { if (o.isBone) { mie[nomeOsso(o.name)] = o.name; if (nomeOsso(o.name) === 'hips') hips = o; } });
  let zh = null; z.scene.traverse(o => { if (o.isBone && nomeOsso(o.name) === 'hips') zh = o; });
  const k = hips && zh && zh.position.y ? hips.position.y / zh.position.y : 1;
  for (const n of manca) {
    const c = z.clips.find(a => a.name === n); if (!c) continue;
    const tracce = [];
    for (const tr of c.tracks) {
      const i = tr.name.lastIndexOf('.'), osso = nomeOsso(tr.name.slice(0, i)), prop = tr.name.slice(i + 1), mio = mie[osso];
      if (!mio || prop === 'scale' || (prop === 'position' && osso !== 'hips')) continue;
      const t2 = tr.clone(); t2.name = mio + '.' + prop;
      if (prop === 'position') t2.values = t2.values.map(v => v * k);
      tracce.push(t2);
    }
    g.animations.push(new T.AnimationClip(n, c.duration, tracce));
  }
}

// crea il modello di una pedina dentro «grp»: risolve con lo stato da animare (tick), o null se non si può
// (id: una chiave di CREATURE, oppure quella del modello di un personaggio, vedi modelloDi)
export async function creaCreatura(T, id, size, grp) {
  let def = CREATURE[id];
  if (!def && modelloPg(id)) { const [, h, u] = id.match(/^@([\d.]+)@(.*)$/); def = ['', u, +h, null, '']; }
  if (!def) return null;
  const [, file, h0, V] = def;
  const src = await loadFile(T, file), { clone } = await loaderGltf();
  const obj = clone(src.scene);
  if (V) coloraVariante(T, obj, id, V);
  const s = size || 1, cell = s * 1.5;
  const want = (h0 || FILE[file] || 1.7) * (def[0] ? Math.max(s, .5) : 1);   // un personaggio ha l'altezza scelta da lui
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
  const ossa = {}; obj.traverse(o => { if (o.isBone) ossa[nomeOsso(o.name)] = o; });
  const st = { T, holder, obj, mix, act, cur: null, h: src.sz.y * k, yaw: null, ossa, pugni: src.pugni, arma: '', armi: [], pw: 0, V };
  play(st, 'Idle', 0);
  if (act.Idle) act.Idle.time = Math.random() * act.Idle.getClip().duration;   // non tutte in sincrono
  return st;
}
/* ---------- varianti ---------- */
// Colori: la texture del modello ricalcolata una volta per variante (e tenuta per le altre pedine uguali). Ogni pixel è
// «pelle» (verde: goblin, zombi; per gli umani pelleTono = tinte calde chiare), «metallo» (grigio, poco saturo) o «vesti»
// (il resto: cuoio, stoffa); per ognuno h = gradi di tinta in più, s e l = saturazione e luminosità moltiplicate,
// verso/k = tinta verso cui spingere e di quanto; da = [tinta, tinta] e smin = cambia solo i pixel di quei colori.
const texVar = {};
function coloraVariante(T, obj, id, V) {
  obj.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.map) return;
    const map = o.material.map, key = id + '|' + map.uuid;
    if (!texVar[key]) texVar[key] = ricolora(T, map, V);
    o.material = o.material.clone(); o.material.map = texVar[key]; o.material.needsUpdate = true;
  });
}
function ricolora(T, map, V) {
  const img = map.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, PT = V.pelleTono;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn;
    let h = 0, sa = dd ? dd / (1 - Math.abs(2 * l - 1)) : 0;
    if (dd) { h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; if (h < 0) h += 360; }
    const pelle = PT ? h >= PT.tono[0] && h <= PT.tono[1] && l >= PT.lmin && sa > .15 : h > 48 && h < 175 && sa > .08;
    const o = pelle ? V.pelle : sa < .1 ? V.metallo : V.vesti; if (!o) continue;
    if (o.da && !(o.da[0] <= o.da[1] ? h >= o.da[0] && h <= o.da[1] : h >= o.da[0] || h <= o.da[1]) || (o.smin && sa < o.smin)) continue;   // solo quei colori
    h = (h + (o.h || 0) + 360) % 360;
    if (o.verso !== undefined) { const dh = ((o.verso - h + 540) % 360) - 180; h = (h + dh * o.k + 360) % 360; }
    sa = Math.min(1, sa * (o.s === undefined ? 1 : o.s)); const L = Math.min(1, l * (o.l === undefined ? 1 : o.l));
    const C = (1 - Math.abs(2 * L - 1)) * sa, X = C * (1 - Math.abs((h / 60) % 2 - 1)), m = L - C / 2;
    const [r1, g1, b1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
    p[i] = (r1 + m) * 255; p[i + 1] = (g1 + m) * 255; p[i + 2] = (b1 + m) * 255;
  }
  x.putImageData(d, 0, 0);
  const t = new T.CanvasTexture(cv); t.colorSpace = map.colorSpace; t.flipY = map.flipY; t.anisotropy = map.anisotropy;
  return t;
}
// proporzioni (scala delle ossa) e postura (gobbo: piega la schiena in avanti, la testa compensa) sopra ogni animazione
const _qv = [];
function formaVariante(st) {
  const V = st.V, O = st.ossa, T = st.T;
  if (V.ossa) for (const n in V.ossa) if (O[n]) O[n].scale.set(V.ossa[n][0], V.ossa[n][1], V.ossa[n][2]);
  if (V.gobbo) {
    if (!_qv.length) _qv.push(new T.Quaternion(), new T.Vector3(1, 0, 0));
    const [q, ax] = _qv;
    if (O.spine1) O.spine1.quaternion.multiply(q.setFromAxisAngle(ax, V.gobbo));
    if (O.neck) O.neck.quaternion.multiply(q.setFromAxisAngle(ax, -V.gobbo * .7));
    st.gobbo = true;
  }
}
// la gobba si aggiunge sopra l'animazione a ogni fotogramma: prima del fotogramma dopo va tolta. Finché un'animazione
// gira la riscrive lei; ma finita la caduta (Death ferma all'ultimo fotogramma) le ossa restano com'erano e la gobba
// si sommava all'infinito: il goblin a terra continuava a contorcersi
function togliGobba(st) {
  if (!st.gobbo) return;
  const V = st.V, O = st.ossa, [q, ax] = _qv;
  if (O.spine1) O.spine1.quaternion.multiply(q.setFromAxisAngle(ax, -V.gobbo));
  if (O.neck) O.neck.quaternion.multiply(q.setFromAxisAngle(ax, V.gobbo * .7));
  st.gobbo = false;
}
// nomi delle ossa: le esportazioni di Meshy li scrivono in due modi (mixamorig:Spine1 / Spine01)
const nomeOsso = n => String(n).replace(/^mixamorig:?/, '').toLowerCase().replace('spine01', 'spine1').replace('spine02', 'spine2');

const armiCache = {};
function loadArma(file) {
  if (!armiCache[file]) armiCache[file] = loaderGltf().then(({ l }) => l.loadAsync('modelli/armi/' + file + '.glb?v=' + (VER[file] || 1))).then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    return g.scene;
  });
  return armiCache[file];
}
// mette in mano l'arma «v» (vedi armaDi); se cambia, toglie quella di prima
export async function armaCreatura(st, v) {
  if (!st || !st.pugni || st.arma === v) return;
  st.arma = v; st.armi.forEach(h => h.parent && h.parent.remove(h)); st.armi = [];
  const T = st.T, [main, extra] = v.split('+'), scudo = main === 'scudo' || extra === 'scudo';
  const def = ARMI[main], arco = SINISTRA.has(main);
  // grandezza: quella vera per un umano; più piccola per i goblin, più grande per le creature grandi
  const f = Math.max(.6, Math.min(1.4, st.h / 1.75));
  const pezzi = [];
  if (def) pezzi.push(loadArma(def[1]).then(sc => ({ sc, k: def[2] * f, lato: arco ? 'L' : 'R', su: (def[3] || 0) * f, verso: def[4] || 1 })));
  if (scudo) pezzi.push(loadArma('scudo').then(sc => ({ sc, k: f, scudo: true })));
  const got = await Promise.all(pezzi);
  if (st.arma !== v || st.morta) return;             // cambiata di nuovo mentre arrivava
  const clone = (await loaderGltf()).clone;
  got.forEach(({ sc, k, lato, su, verso, scudo: isScudo }) => {
    const w = clone(sc), h = new T.Group(); h.add(w);
    if (isScudo) attaccaScudo(st, h); else attaccaMano(st, h, w, lato, su, verso);
    const ws = new T.Vector3(); h.parent.getWorldScale(ws);
    const ref = new T.Vector3(); st.holder.getWorldScale(ref);
    h.scale.setScalar(k * ref.x / ws.x);             // la scala del modello non deve ingrandire l'arma
    w.traverse(o => { o.userData.tokId = st.tokId; });
    st.armi.push(h);
  });
  st.lato = def ? (arco ? 'L' : 'R') : '';
  st.asta = ASTE.has(main);
  // dove va la mano sinistra sul manico, sotto la destra (metri per un umano): un po' più giù della presa spostata
  st.due = def && (DUE_MANI.has(main) || (VERSATILI.has(main) && !extra)) ? Math.max(.13, (def[3] || 0) * .85 + (st.asta ? .28 : .1)) * f : 0;
}
// Luce in mano (vista3d.js): «torcia», «candela», «lanterna» (con «:s» schermata) o «alone:luce|fiamma|giorno».
// Torcia e candela nella mano sinistra (vista3d.js toglie scudo o seconda arma, e niente presa a due mani); la lanterna
// nella sinistra se è libera, altrimenti appesa alla cintura. Restano dritte qualunque cosa faccia la mano (luceSu).
// L'alone brilla sull'arma (o sulla mano destra, se non ne ha). st.luceP = dove sta la fiamma (luci3d.js)
export async function luceCreatura(st, v) {
  if (!st || !st.pugni) return;
  const key = v + '|' + st.arma + '|' + (st.due ? 1 : 0);
  if (st.luceV === key) return;
  st.luceV = key;
  if (st.luceH && st.luceH.parent) st.luceH.parent.remove(st.luceH);
  st.luceH = st.luceP = st.alone = null; st.luceSu = st.luceMano = false;
  if (!v) return;
  const { makeLuceMano, makeAlone } = await import('./lucimano3d.js');
  if (st.luceV !== key || st.morta) return;
  const T = st.T, f = Math.max(.6, Math.min(1.4, st.h / 1.75)), [k, opt] = v.split(':');
  const ref = new T.Vector3(); st.holder.getWorldScale(ref);
  const scala = h => { const ws = new T.Vector3(); h.parent.getWorldScale(ws); h.scale.setScalar(f * ref.x / ws.x); };
  if (k === 'alone') {
    const s = makeAlone(T, opt), h = new T.Group(); h.add(s);
    const arma = st.armi.find(a => a.parent && a.parent !== st.ossa.leftforearm);
    if (arma) {                                           // al centro dell'arma
      arma.add(h); arma.updateWorldMatrix(true, true);
      const c = new T.Box3().setFromObject(arma.children[0]).getCenter(new T.Vector3());
      h.position.copy(arma.worldToLocal(c)); s.scale.setScalar(.55);
    } else if (st.ossa.righthand) { st.ossa.righthand.add(h); s.scale.setScalar(.45); }
    if (h.parent) scala(h);
    st.luceH = h; st.luceP = h; st.alone = s;
    return;
  }
  const m = await makeLuceMano(T, k, opt === 's', opt === 'x');
  if (st.luceV !== key || st.morta) return;
  const h = new T.Group(); h.add(m.grp);
  const occupata = /(\+scudo|\+una)$|^scudo$/.test(st.arma || '') || st.lato === 'L' || st.due > 0;
  if (k === 'lanterna' && occupata) {                      // appesa alla cintura, sul fianco sinistro
    st.holder.add(h); h.position.set(st.h * .11, st.h * .5, st.h * .02);
  } else {
    const G = st.pugni.L, osso = st.ossa.lefthand; if (!G || !osso) return;
    // nel palmo: a metà fra il polso e il punto del pugno chiuso (con la mano aperta quel punto cade sulle dita, e
    // la torcia restava staccata, sopra la mano)
    osso.add(h); h.position.fromArray(G.p).multiplyScalar(.55); st.luceSu = true; st.luceMano = true;
  }
  scala(h);
  h.traverse(o => { o.userData.tokId = st.tokId; });
  st.luceH = h; st.luceP = opt === 'x' ? null : m.p;     // spenta: nessuna luce da seguire
}
// chi tiene una luce in mano alza il braccio sinistro e la porta avanti, poco sotto la spalla: in piedi, camminando, in
// guardia e mentre attacca con la destra (sopra l'animazione, come la presa a due mani). Entra ed esce in un attimo
export const OPZ3D = { braccio: true };    // diag3d.js: si può spegnere per provare
function braccioLuce(st, dt) {
  const vuole = OPZ3D.braccio && st.luceMano && st.cur !== 'Death' && !st.prono && !st.cond ? 1 : 0;
  st.pl = (st.pl || 0) + (vuole - (st.pl || 0)) * Math.min(1, dt * 6);
  const T = st.T, O = st.ossa, a = O.leftarm, b = O.leftforearm, c = O.lefthand;
  if (st.pl < .01 || !a || !b || !c || !st.qH) return;
  st.holder.updateWorldMatrix(true, true);
  const ref = new T.Vector3(); st.holder.getWorldScale(ref);
  const m = ref.x * Math.max(.6, Math.min(1.4, st.h / 1.75));
  const avanti = new T.Vector3(0, 0, 1).applyQuaternion(st.qH), fuori = new T.Vector3(1, 0, 0).applyQuaternion(st.qH);
  const dove = a.getWorldPosition(new T.Vector3()).addScaledVector(avanti, .3 * m).addScaledVector(fuori, .09 * m);
  dove.y -= .16 * m;
  ik(st, a, b, c, dove, st.pl);
}
// la luce in mano resta dritta (e girata come la creatura): ogni fotogramma, dopo l'animazione
function luceDritta(st, dt) {
  if (st.alone) { st.ta = (st.ta || 0) + dt; st.alone.material.opacity = .7 + .15 * Math.sin(st.ta * 2.3); }
  if (!st.luceSu || !st.luceH || !st.luceH.parent || !st.qH) return;
  const q = qOsso(st, st.luceH.parent, new st.T.Quaternion()).invert();
  st.luceH.quaternion.copy(q.multiply(st.qH));
}
// nel pugno: l'impugnatura lungo l'asse del pugno, la lama dalla parte del pollice
function attaccaMano(st, h, w, lato, su, verso) {
  const T = st.T, G = st.pugni[lato], osso = st.ossa[lato === 'L' ? 'lefthand' : 'righthand']; if (!G || !osso) return;
  osso.add(h); osso.updateWorldMatrix(true, false);
  const z = new T.Vector3().fromArray(G.a).normalize(), y = new T.Vector3().fromArray(G.e);
  // il manico più su (verso il mignolo): misura in metri, nello spazio dell'osso
  const ws = new T.Vector3(); osso.getWorldScale(ws); const ref = new T.Vector3(); st.holder.getWorldScale(ref);
  const m = ref.x / ws.x;
  h.position.fromArray(G.p);
  if (lato === 'R') h.position.addScaledVector(z, -su * m);
  y.sub(z.clone().multiplyScalar(y.dot(z))).normalize();
  h.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y, z), y, z));
  // l'arma è lungo +Y: la giro lungo l'asse del pugno; le lame anche di un quarto di giro su sé stesse, perché il
  // filo stia dalla parte delle nocche (di taglio, non di piatto). L'arco resta com'è
  w.rotation.set(Math.PI / 2, lato === 'L' ? 0 : TAGLIO * verso, 0);
}
// scudo: sul dorso dell'avambraccio sinistro, verso il polso. Il posto si calcola nella posa a T del modello (bind):
// lì i palmi guardano in giù e il dorso dell'avambraccio in su
function attaccaScudo(st, h) {
  const T = st.T, fa = st.ossa.leftforearm, mano = st.ossa.lefthand; let sk = null;
  st.obj.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o.skeleton; });
  if (!fa || !mano || !sk) return;
  const i = sk.bones.indexOf(fa), j = sk.bones.indexOf(mano); if (i < 0 || j < 0) return;
  const inv = sk.boneInverses[i], mf = inv.clone().invert(), mh = sk.boneInverses[j].clone().invert();
  const pf = new T.Vector3().setFromMatrixPosition(mf), ph = new T.Vector3().setFromMatrixPosition(mh);
  const len = ph.distanceTo(pf), d = ph.clone().sub(pf).normalize();
  const c = pf.clone().addScaledVector(d, len * .55).add(new T.Vector3(0, len * .35, 0));
  const dir = d.clone().transformDirection(inv), out = new T.Vector3(0, 1, 0).transformDirection(inv);
  out.sub(dir.clone().multiplyScalar(out.dot(dir))).normalize();
  fa.add(h); h.position.copy(c.applyMatrix4(inv));
  // la faccia dello scudo (asse Z del modello) verso fuori, il suo «su» lungo l'avambraccio
  h.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(dir, out), dir, out));
}
// il polso si gira perché l'arma stia bene: a riposo la lama avanti e un po' in giù (non contro le gambe), in guardia
// avanti e un po' in su, verso il nemico; l'arco sempre dritto. A terra resta com'è nell'animazione; il passaggio è
// graduale (st.pw)
const _q = [], _v = [];
const TAGLIO = Math.PI / 2;
// rotazione nel mondo di un osso dalle rotazioni locali (creatura × catena delle ossa), senza la scala: le varianti
// (assassino, goblin…) allargano o stringono braccia e busto in modo diverso sui tre assi, e la rotazione ricavata dalla
// matrice del mondo, che con quelle scale è storta, cambiava con la direzione in cui la creatura guarda: girandola, il polso
// e l'arma si mettevano a ruotare
const _cat = [];
function qOsso(st, o, q = new st.T.Quaternion()) {
  let k = 0; for (let n = o; n && n !== st.holder; n = n.parent) _cat[k++] = n;
  q.copy(st.qH);
  while (k--) q.multiply(_cat[k].quaternion);
  return q;
}
const _m = [];
function polso(st, dt) {
  const g = st.cur === 'Guardia', vuole = st.lato && (g || st.cur === 'Idle' || st.cur === 'Walk') ? 1 : 0;
  if (vuole) st.pg = g;
  if (!vuole && st.pw < .02) st.pe = null;          // il dorso si riprende dall'animazione la prossima volta
  st.pw += (vuole - st.pw) * Math.min(1, dt * 6);
  if (st.pw < .01 || !st.lato) return;
  const T = st.T; if (!_q.length) { _q.push(new T.Quaternion(), new T.Quaternion(), new T.Quaternion(), new T.Quaternion()); _v.push(new T.Vector3(), new T.Vector3()); }
  const G = st.pugni[st.lato], osso = st.ossa[st.lato === 'L' ? 'lefthand' : 'righthand']; if (!G || !osso) return;
  const hw = qOsso(st, osso, _q[0]);
  const want = (st.lato === 'L' ? _v[1].set(0, 1, st.pg ? .3 : .15) : st.pg ? _v[1].set(-.3, .6, .75) : st.asta ? _v[1].set(0, .95, .3) : _v[1].set(0, -.55, .85)).normalize().applyQuaternion(st.holder.getWorldQuaternion(_q[1]));
  // orientamento completo del pugno, non solo l'asse: l'asse dell'arma su «want» e il dorso della mano (G.e) fermo,
  // preso dall'animazione la prima volta e poi tenuto (nello spazio della creatura). Prima si girava solo l'asse con la
  // rotazione più corta: quando l'animazione teneva il pugno quasi al contrario, quella rotazione cambiava di colpo da
  // un fotogramma all'altro e il polso (con l'arma) si metteva a ruotare
  const H = st.qH;
  if (!st.pe || st.peLato !== st.lato) { st.pe = new T.Vector3().fromArray(G.e).applyQuaternion(hw).applyQuaternion(_q[1].copy(H).invert()); st.peLato = st.lato; }
  if (!_m.length) _m.push(new T.Matrix4(), new T.Matrix4(), new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3());
  const [M1, M2, eW, a0, e0, c0, c1] = _m;
  eW.copy(st.pe).applyQuaternion(H);
  eW.addScaledVector(want, -eW.dot(want)); if (eW.lengthSq() < 1e-6) eW.set(0, 1, 0).addScaledVector(want, -want.y); eW.normalize();
  a0.fromArray(G.a).normalize(); e0.fromArray(G.e);
  e0.addScaledVector(a0, -e0.dot(a0)).normalize();
  M1.makeBasis(a0, e0, c0.crossVectors(a0, e0));
  M2.makeBasis(want, eW, c1.crossVectors(want, eW));
  const qw = _q[2].setFromRotationMatrix(M2.multiply(M1.transpose())), pq = qOsso(st, osso.parent, _q[3]).invert();
  osso.quaternion.slerp(pq.multiply(qw), st.pw);
}
// Due mani: in guardia e durante un attacco la mano sinistra va sul manico, sotto la destra (IK a due ossa del braccio:
// spalla-gomito-polso, poi il pugno sinistro girato lungo il manico). Il passaggio è graduale (st.p2)
// con le animazioni a due mani (GuardiaSpadone, Att2Mani…) le mani sono già sul manico: la sinistra si aggiusta.
// (Sulla guardia a una mano no: il braccio largo faceva passare il manico dentro il corpo)
// guardia a due mani (animazioni di Mixamo): da spadone (mani unite davanti) o da asta (lancia, tridente, alabarda)
const guardiaDi = st => aDueMani(st) ? (st.asta && st.act.GuardiaAsta ? 'GuardiaAsta' : st.act.GuardiaSpadone ? 'GuardiaSpadone' : 'Guardia') : 'Guardia';
export const aDueMani = st => !!(st && st.due && !st.luceMano && st.lato === 'R' && st.act.Att2Mani);
function dueManiPeso(st, dt) {
  const vuole = aDueMani(st) && st.pugni && /^(GuardiaSpadone|Att2Mani)/.test(st.cur || '') ? 1 : 0;
  st.p2 = (st.p2 || 0) + (vuole - (st.p2 || 0)) * Math.min(1, dt * 8);
}
// porta il polso dell'osso c (braccio a-b-c) sul punto t (mondo), con peso w (analitico, due passate)
function ik(st, a, b, c, t, w) {
  const T = st.T;
  const pa = new T.Vector3(), pb = new T.Vector3(), pc = new T.Vector3(), q = new T.Quaternion(), cl = x => Math.min(1, Math.max(-1, x));
  for (let it = 0; it < 2; it++) {
    a.getWorldPosition(pa); b.getWorldPosition(pb); c.getWorldPosition(pc);
    const lab = pb.distanceTo(pa), lcb = pc.distanceTo(pb), lat = Math.min(Math.max(t.distanceTo(pa), .01), (lab + lcb) * .999);
    const ac = pc.clone().sub(pa).normalize(), ab = pb.clone().sub(pa).normalize(), at = t.clone().sub(pa).normalize();
    const ba = pa.clone().sub(pb).normalize(), bc = pc.clone().sub(pb).normalize();
    const d0 = Math.acos(cl((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat))) - Math.acos(cl(ac.dot(ab)));
    const d1 = Math.acos(cl((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb))) - Math.acos(cl(ba.dot(bc)));
    const d2 = Math.acos(cl(ac.dot(at)));
    const ax0 = new T.Vector3().crossVectors(ac, ab); if (ax0.lengthSq() < 1e-8) return; ax0.normalize();
    const ax1 = new T.Vector3().crossVectors(ac, at), ok1 = ax1.lengthSq() > 1e-10; ax1.normalize();
    const agi = qOsso(st, a).invert(), bgi = qOsso(st, b).invert();
    const l0 = ax0.clone().applyQuaternion(agi), l0b = ax0.clone().applyQuaternion(bgi), l1 = ax1.clone().applyQuaternion(agi);
    a.quaternion.multiply(q.setFromAxisAngle(l0, d0 * w));
    b.quaternion.multiply(q.setFromAxisAngle(l0b, d1 * w));
    if (ok1) a.quaternion.multiply(q.setFromAxisAngle(l1, d2 * w));
    a.updateWorldMatrix(false, true);
  }
}
// armi in asta (GuardiaAsta e AttAsta, da Bayonet Stab): la destra indietro sul fianco, la sinistra avanti sull'asta.
// Le braccia restano come nell'animazione: è l'arma che va dalla mano destra verso la sinistra (oltre c'è la punta),
// e il pugno sinistro si gira lungo l'asta. (Prima la sinistra veniva tirata sotto la destra, come per uno spadone,
// e il braccio si storceva)
function asta(st, dt) {
  const vuole = st.asta && aDueMani(st) && /^(GuardiaAsta|AttAsta)$/.test(st.cur || '') ? 1 : 0;
  st.pm = (st.pm || 0) + (vuole - (st.pm || 0)) * Math.min(1, dt * 10);
  if (st.pm < .01) return;
  const T = st.T, mr = st.ossa.righthand, ml = st.ossa.lefthand, GR = st.pugni.R, GL = st.pugni.L; if (!mr || !ml || !GR || !GL) return;
  st.holder.updateWorldMatrix(true, true);
  const pR = mr.localToWorld(new T.Vector3().fromArray(GR.p)), pL = ml.localToWorld(new T.Vector3().fromArray(GL.p));
  const want = pL.sub(pR).normalize(), gira = (osso, G) => {
    const hw = qOsso(st, osso), aw = new T.Vector3().fromArray(G.a).applyQuaternion(hw).normalize();
    // il foro del pugno è una linea: si gira del meno possibile (anche al contrario)
    const q = new T.Quaternion().setFromUnitVectors(aw, aw.dot(want) < 0 && G === GL ? want.clone().negate() : want), pq = qOsso(st, osso.parent).invert();
    osso.quaternion.slerp(pq.multiply(q).multiply(hw), st.pm);
  };
  gira(mr, GR); gira(ml, GL);
}
function dueMani(st) {
  if ((st.p2 || 0) < .01) return;
  const T = st.T, O = st.ossa, GR = st.pugni.R, GL = st.pugni.L, mr = O.righthand, a = O.leftarm, b = O.leftforearm, c = O.lefthand;
  if (!GR || !GL || !mr || !a || !b || !c) return;
  st.holder.updateWorldMatrix(true, true);
  const ref = new T.Vector3(); st.holder.getWorldScale(ref); const m = ref.x;
  const hq = qOsso(st, mr), asse = new T.Vector3().fromArray(GR.a).applyQuaternion(hq).normalize();
  const pR = mr.localToWorld(new T.Vector3().fromArray(GR.p));
  // il punto del manico più vicino a dove l'animazione tiene già la mano sinistra (così il braccio si sposta il meno
  // possibile), sotto la destra, verso il pomolo: tra 7 cm e la lunghezza della presa
  c.updateWorldMatrix(true, false);
  const pL = c.localToWorld(new T.Vector3().fromArray(GL.p));
  const lungo = Math.max(st.due * 2, .25) * m, tt = Math.min(-.07 * m, Math.max(-lungo, pL.clone().sub(pR).dot(asse)));
  const presa = pR.clone().addScaledVector(asse, tt);
  // il pugno girato lungo il manico (stesso verso del destro): prima la rotazione voluta, poi dove finisce il centro del
  // pugno con quella rotazione; il polso va messo in modo che il pugno (non il polso) stia sul manico
  const hw = qOsso(st, c), aw = new T.Vector3().fromArray(GL.a).applyQuaternion(hw).normalize();
  const qd = new T.Quaternion().setFromUnitVectors(aw, asse).multiply(hw);
  const off = pL.sub(c.getWorldPosition(new T.Vector3())).applyQuaternion(hw.clone().invert()).applyQuaternion(qd);
  // la mano sinistra dei modelli non si chiude bene a pugno: spostata di 3 cm di lato le dita avvolgono il manico
  off.addScaledVector(new T.Vector3().crossVectors(asse, new T.Vector3().fromArray(GL.e).applyQuaternion(qd)).normalize(), -.03 * m);
  ik(st, a, b, c, presa.sub(off), st.p2);
  const pq = qOsso(st, c.parent).invert();
  c.quaternion.slerp(pq.multiply(qd), st.p2);
}
function play(st, name, fade = .25) {
  const a = st.act[name]; if (!a || st.cur === name) return;
  const old = st.cur && st.act[st.cur];
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
  if (old && fade) old.crossFadeTo(a, fade, false); else if (old) old.stop();
  st.cur = name;
}
/* ---------- condizioni (cond3d.js mette st.prono e st.cond) ----------
   Prono: cade (ProCade, una volta), resta a terra a pancia in giù (ProTerra, in loop) e quando finisce si rialza
   (ProSu, una volta). Le altre sono in loop da ferma: privo di sensi sdraiato, incapacitato in ginocchio, stordito che
   barcolla, spaventato, avvelenato o indebolito ferito, affascinato contento, accecato che si guarda intorno. Animazioni di Mixamo, passate allo zombi (strumenti/modelli3d/meshy.mjs) */
const CLIP_COND = { svenuto: 'Svenuto', stordito: 'Stordito', spaventato: 'Spaventato', cieco: 'Cieco', affascinato: 'Affascinato', ferito: 'Ferito', inginocchiato: 'Inginocchiato' };
function fermaCond(st) {                         // a terra (prono o privo di sensi): niente camminata né guardia
  if (st.prono && st.act.ProTerra) { play(st, 'ProTerra', .5); return true; }
  if (st.cond === 'svenuto' && st.act.Svenuto) { play(st, 'Svenuto', .6); return true; }
  return false;
}
function condAnim(st) {                          // cadere e rialzarsi: un'azione sola, quando cambia
  const ora = !!st.prono && !!st.act.ProTerra;
  if (st.eraProno === undefined) { st.eraProno = ora; return; }   // comparsa già prona: subito a terra
  if (ora === st.eraProno) return;
  st.eraProno = ora;
  if (st.cur === 'Death') return;
  if (ora && st.act.ProCade) azione(st, 'ProCade');
  else if (!ora && st.act.ProSu && (st.cur === 'ProTerra' || st.cur === 'ProCade')) azione(st, 'ProSu');
}
// un colpo: breve sussulto, poi torna a quello che faceva
export function colpita(st) {
  if (!st || !st.act.Hit || st.cur === 'Death') return;
  const a = st.act.Hit; a.reset(); a.setEffectiveWeight(1); a.play(); a.fadeOut(.6);
}
// un'azione che si fa una volta sola (attacco, parata, schivata, colpo forte): finché dura, la camminata e la guardia
// non la interrompono; poi torna a quello che faceva. Restituisce quanto dura (secondi), 0 se il modello non ce l'ha
export function azione(st, nome) {
  if (!st || st.morta || st.cur === 'Death') return 0;
  const a = st.act[nome]; if (!a) return 0;
  const T = st.T, old = st.cur && st.act[st.cur];
  a.reset(); a.setLoop(T.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.setEffectiveWeight(1); a.play();
  if (old && old !== a) old.crossFadeTo(a, .15, false);
  st.cur = nome;
  const d = a.getClip().duration;
  st.az = Math.max(.1, d - .2);                    // poco prima della fine si torna (sfumando) alla posa di prima
  return d;
}
// a ogni fotogramma: cammina se si sta spostando (girata verso dove va), a terra se è a 0 PF, altrimenti ferma.
// st.want = dove guarda da ferma: l'ultima direzione di marcia, o quella scelta da chi la «impersona» (giraVerso)
// guard = è nell'ordine di iniziativa: da ferma sta in guardia (con l'arma o a mani nude)
export function tickCreatura(st, dt, moving, dir, down, faceYaw, guard) {
    const g = guard && (st.arma ? st.act.Guardia : st.act.GuardiaNuda) ? (st.arma ? guardiaDi(st) : 'GuardiaNuda') : 'Idle';
  condAnim(st);                                  // cade o si rialza (prono): prima di scegliere la posa
  if (st.az > 0) st.az -= Math.min(dt, .1) * st.mix.timeScale;   // un'azione in corso (azione): finisce prima lei
  if (st.az > 0) { /* resta com'è */ }
  else if (down) play(st, 'Death', .2);
  else if (fermaCond(st)) { /* condizione con la sua animazione (condAnim): a terra non cammina */ }
  else if (moving) play(st, st.corri && st.act.Corsa ? 'Corsa' : st.act.Walk ? 'Walk' : 'Idle', .2);
  else if (st.cond && st.act[CLIP_COND[st.cond]]) play(st, CLIP_COND[st.cond], .4);
  else play(st, g, .35);
  if (st.az > 0) moving = false;
  if (moving && !down && dir) st.want = Math.atan2(dir[0], dir[1]);
  else if (st.mov) st.fw = st.want;              // arrivata: resta girata dove camminava (un nuovo fy la rigira)
  st.mov = moving && !down;
  if (st.want == null) st.want = faceYaw;        // appena comparsa: guarda verso chi la vede
  if (st.yaw === null) st.yaw = st.want;
  // a terra (morta o a 0 PF) non si gira più: né con la visuale di chi la impersona, né verso chi la attacca
  if (down && st.cur === 'Death') st.want = st.yaw;
  let d = st.want - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  st.yaw += d * Math.min(1, dt * 8);
  st.holder.rotation.y = st.yaw;
  togliGobba(st);
  st.mix.update(Math.min(dt, .1));
  if (st.V) formaVariante(st);
  // rotazione della creatura nel mondo, per qOsso (solo la creatura: lo scheletro non serve aggiornarlo per le rotazioni)
  if (!st.qH) st.qH = new st.T.Quaternion();
  st.holder.updateWorldMatrix(true, false); st.holder.getWorldQuaternion(st.qH);
  dueManiPeso(st, Math.min(dt, .1));
  polso(st, Math.min(dt, .1));
  if (st.pugni) { asta(st, Math.min(dt, .1)); dueMani(st); braccioLuce(st, Math.min(dt, .1)); luceDritta(st, Math.min(dt, .1)); }
}
// chi guarda con gli occhi della creatura gira la visuale: la creatura si gira con lui. fy = direzione della
// telecamera (v3.yaw, che guarda verso -Z); il modello guarda verso +Z, quindi mezzo giro in più
// È anche la direzione scelta con la maniglia (2D o anello in 3D): fy = −direzione sulla mappa (0 = verso l'alto)
export function giraVerso(st, fy) { if (st) st.want = st.fw = fy + Math.PI; }
export function liberaCreatura(st) { if (st) { st.morta = true; st.mix.stopAllAction(); st.mix.uncacheRoot(st.obj); } }
