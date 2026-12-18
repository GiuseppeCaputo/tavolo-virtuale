// Pagina di un personaggio dell'account (personaggio.html?c=<id>): immagine a figura intera (per la plancia), ritaglio
// rotondo per la pedina e la scheda completa, la stessa del tavolo, in Modifica. I dati stanno in users/{uid}/chars/{id}.
import { auth, db, onAuthStateChanged, doc, getDoc, onSnapshot, updateDoc, collection, getDocs, storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from './firebase.js';
import { S, toast, errMsg } from './gioco/stato.js';
import { openAccountSheet, W } from './gioco/scheda.js';
import { openCrop } from './gioco/immagini.js';
import { segnala } from './attivita.js';

const $ = id => document.getElementById(id);
const cid = new URLSearchParams(location.search).get('c') || '';
let ch = null, uid = '';
const PORTRAIT = 1400, MAXB = 2.8e6;          // lato lungo del ritratto (px) e peso massimo del file

// modello 3D: si prepara nel browser solo quando serve (modellopg.js e glTF-Transform pesano)
const m3mod = () => import('./modellopg.js');

onAuthStateChanged(auth, u => {
  if (!u) { location.href = 'index.html'; return; }
  if (uid) return;
  uid = u.uid; S.user = u;
  getDoc(doc(db, 'users', uid)).then(sn => segnala(u, { name: (sn.data() || {}).name || u.displayName, where: 'personaggio' }), () => {});   // pagina Amministrazione
  if (!cid) { $('pgImg').hidden = true; toast('Personaggio non indicato', true); return; }
  openAccountSheet(uid, cid);
  // personaggio appena creato: si apre la creazione guidata appena la scheda è caricata (creazione.js)
  if (new URLSearchParams(location.search).get('guida') === '1') {
    const t0 = Date.now(), aspetta = () => { if (W.s) { history.replaceState(null, '', 'personaggio.html?c=' + encodeURIComponent(cid)); import('./gioco/creazione.js').then(m => m.apriCreazione()); } else if (Date.now() - t0 < 15000) setTimeout(aspetta, 200); };
    aspetta();
  }
  onSnapshot(doc(db, 'users', uid, 'chars', cid), sn => { ch = sn.exists() ? sn.data() : null; drawImg(); }, er => toast(errMsg(er), true));
});

function drawImg() {
  const p = $('pgPortrait'), t = $('pgTok');
  p.innerHTML = ch && ch.img ? '<img alt="Ritratto" src="' + ch.img.replace(/"/g, '%22') + '">' : '<span class="muted small">Nessuna immagine</span>';
  t.style.backgroundImage = ch && ch.tokImg ? 'url("' + ch.tokImg.replace(/"/g, '%22') + '")' : '';
  $('pgRecrop').hidden = $('pgImgDel').hidden = !(ch && ch.img);
  const m3 = !!(ch && ch.m3url);
  $('pgM3Foto').innerHTML = m3 && ch.m3img ? '<img alt="Modello 3D" src="' + ch.m3img.replace(/"/g, '%22') + '">' : '<span class="muted small">' + (m3 ? 'Modello 3D caricato' : 'Nessun modello 3D') + '</span>';
  $('pgM3Del').hidden = !m3;
  if (document.activeElement !== $('pgM3H')) $('pgM3H').value = (ch && ch.m3h) || 1.75;
  document.title = 'Tavolo virtuale – ' + ((ch && ch.nome) || 'personaggio');
}

// ritratto ridotto nel browser (JPEG), così resta leggero da scaricare al tavolo
async function shrink(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Immagine non leggibile')); i.src = url; });
  const k = Math.min(1, PORTRAIT / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  for (const q of [0.88, 0.8, 0.7, 0.6]) {
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size < MAXB) return b;
  }
  throw new Error('Immagine troppo grande');
}
async function put(blob, kind) {
  const path = 'users/' + uid + '/chars/' + cid + '-' + kind + '-' + Date.now() + '.jpg', r = storageRef(storage, path);
  await uploadBytes(r, blob, { contentType: 'image/jpeg' });
  return { url: await getDownloadURL(r), path };
}
// le immagini vecchie si cancellano se nessun altro personaggio (una copia) le usa
async function dropOld(paths) {
  paths = paths.filter(Boolean); if (!paths.length) return;
  let used = new Set();
  try { (await getDocs(collection(db, 'users', uid, 'chars'))).forEach(d => { if (d.id !== cid) { used.add(d.data().imgPath); used.add(d.data().tokImgPath); used.add(d.data().m3path); used.add(d.data().m3imgPath); } }); } catch (e) { return; }
  paths.filter(p => !used.has(p) && p.startsWith('users/' + uid + '/chars/')).forEach(p => deleteObject(storageRef(storage, p)).catch(() => {}));
}
async function save(fields) {
  if (W.s) Object.assign(W.s, fields);          // la scheda aperta salva l'intero documento: deve avere già i campi nuovi
  await updateDoc(doc(db, 'users', uid, 'chars', cid), fields);
}

$('pgFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (!/^image\//.test(file.type)) return toast('Scegli un file immagine (jpg, png, webp)', true);
  try {
    const big = await shrink(file);
    const tokBlob = await openCrop(file);
    if (!tokBlob) return;
    toast('Carico l\'immagine…');
    const [a, b] = await Promise.all([put(big, 'ritratto'), put(tokBlob, 'pedina')]);
    const old = [ch && ch.imgPath, ch && ch.tokImgPath];
    await save({ img: a.url, imgPath: a.path, tokImg: b.url, tokImgPath: b.path });
    dropOld(old);
    toast('Immagine salvata');
  } catch (er) { toast(errMsg(er), true); }
};
$('pgRecrop').onclick = async () => {
  if (!ch || !ch.img) return;
  try {
    const blob = await (await fetch(ch.img)).blob();
    const tokBlob = await openCrop(new File([blob], 'ritratto.jpg', { type: blob.type || 'image/jpeg' }));
    if (!tokBlob) return;
    const b = await put(tokBlob, 'pedina'), old = ch.tokImgPath;
    await save({ tokImg: b.url, tokImgPath: b.path });
    dropOld([old]);
    toast('Ritaglio della pedina salvato');
  } catch (er) { toast(errMsg(er), true); }
};
$('pgImgDel').onclick = async () => {
  const b = $('pgImgDel');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Sicuro?'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Togli l\'immagine'; }, 2500); return; }
  const old = [ch && ch.imgPath, ch && ch.tokImgPath];
  try { await save({ img: '', imgPath: '', tokImg: '', tokImgPath: '' }); dropOld(old); } catch (er) { toast(errMsg(er), true); }
};

/* ---------- modello 3D ---------- */
const m3Stato = (t, err) => { const e = $('pgM3Stato'); e.textContent = t || ''; e.style.color = err ? 'var(--red)' : ''; };
const altezza = () => { const v = parseFloat($('pgM3H').value); return Math.min(3.5, Math.max(.6, isFinite(v) ? v : 1.75)); };
$('pgM3File').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const lbl = $('pgM3Lbl'); lbl.classList.add('dis');
  try {
    const { preparaModello, fotoModello } = await m3mod();
    const r = await preparaModello(file, t => m3Stato(t));
    m3Stato('Faccio la foto per la plancia…');
    const foto = await fotoModello(r.glb);
    m3Stato('Carico…');
    const ts = Date.now(), pm = 'users/' + uid + '/chars/' + cid + '-modello-' + ts + '.glb', rm = storageRef(storage, pm);
    await uploadBytes(rm, new Blob([r.glb], { type: 'model/gltf-binary' }), { contentType: 'model/gltf-binary' });
    const f = await put(foto, 'modello');
    const old = [ch && ch.m3path, ch && ch.m3imgPath];
    await save({ m3url: await getDownloadURL(rm), m3path: pm, m3img: f.url, m3imgPath: f.path, m3h: altezza() });
    dropOld(old);
    m3Stato('Modello 3D salvato (' + (r.glb.byteLength / 1048576).toFixed(1) + ' MB' + (r.animazioni.length ? ', animazioni: ' + r.animazioni.join(', ') : '') + ').' + (r.avvisi.length ? ' ' + r.avvisi.join(' ') : ''));
  } catch (er) { m3Stato(er && er.message ? er.message : errMsg(er), true); }
  finally { lbl.classList.remove('dis'); }
};
$('pgM3H').onchange = () => { if (ch && ch.m3url) save({ m3h: altezza() }).catch(er => toast(errMsg(er), true)); };
$('pgM3Del').onclick = async () => {
  const b = $('pgM3Del');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Sicuro?'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Togli il modello 3D'; }, 2500); return; }
  const old = [ch && ch.m3path, ch && ch.m3imgPath];
  try { await save({ m3url: '', m3path: '', m3img: '', m3imgPath: '' }); dropOld(old); m3Stato(''); } catch (er) { toast(errMsg(er), true); }
};
