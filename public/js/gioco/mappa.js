// Mappa e griglia: disegno sulla vista 2D e scheda «Mappa» del Master (immagine, griglia, dimensioni).
import { storage, db, doc, setDoc, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { $, S, tid, sp, isGm, grid, on, toast, errMsg, confirmInline } from './stato.js';
import { fit } from './camera.js';
import { mapUsedElsewhere } from './scene.js';

let lastMapKey = '', lastGridKey = '';
// Cambio di scena: la mappa resta coperta finché non sono arrivati i dati della scena nuova, l'immagine
// è caricata e la nebbia è nota, così non si vede per un attimo la scena vecchia (né quella nuova senza nebbia).
let waiting = false, boardSeen = false, imgReady = true, fallback = 0;
function reveal() {
  if (!waiting || !boardSeen || !imgReady || !S.fogLoaded) return;
  waiting = false; clearTimeout(fallback);
  $('world').style.visibility = '';
}
function renderMap() {
  const b = S.board, key = b.mapUrl + '|' + b.w + '|' + b.h;
  if (key === lastMapKey) return;
  lastMapKey = key;
  const img = $('mapImg'), bg = $('mapBg');
  [img, bg].forEach(el => { el.style.width = b.w + 'px'; el.style.height = b.h + 'px'; });
  if (b.mapUrl) {
    const url = b.mapUrl;
    imgReady = false;
    // l'immagine nuova si mostra solo quando è caricata: fino ad allora niente avanzi della precedente
    const done = () => { if (img.getAttribute('src') !== url) return; img.hidden = false; imgReady = true; reveal(); };
    img.hidden = true;
    img.onload = done;
    img.onerror = () => { imgReady = true; reveal(); toast('Impossibile caricare l\'immagine della mappa', true); };
    img.src = url;
    if (img.complete && img.naturalWidth) done();
  } else { img.onload = img.onerror = null; img.removeAttribute('src'); img.hidden = true; imgReady = true; }
  $('emptyMap').hidden = !!b.mapUrl;
  $('emptyText').textContent = isGm() ? 'Carica l\'immagine della mappa dalla scheda «Mappa» qui a destra, oppure usa la griglia vuota.' : 'Il Master non ha ancora caricato una mappa.';
}
function renderGrid() {
  const b = S.board, g = grid(), key = [b.w, b.h, g.size, g.ox, g.oy, g.show].join('|');
  if (key === lastGridKey) return;
  lastGridKey = key;
  const cv = $('gridCv'); cv.width = b.w; cv.height = b.h;
  const x = cv.getContext('2d'); x.clearRect(0, 0, b.w, b.h);
  // i livelli SVG sopra la mappa hanno le stesse dimensioni dell'immagine
  document.querySelectorAll('#world svg').forEach(sv => { sv.setAttribute('width', b.w); sv.setAttribute('height', b.h); sv.setAttribute('viewBox', '0 0 ' + b.w + ' ' + b.h); });
  if (!g.show) return;
  // linea scura più spessa con un filo chiaro al centro: si vede sia sulle mappe chiare sia su quelle scure
  x.beginPath();
  for (let gx = g.ox; gx <= b.w; gx += g.size) { x.moveTo(gx, g.oy); x.lineTo(gx, b.h); }
  for (let gy = g.oy; gy <= b.h; gy += g.size) { x.moveTo(g.ox, gy); x.lineTo(b.w, gy); }
  const w = Math.max(2, Math.min(5, g.size * .035));
  x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = w; x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = Math.max(1, w * .35); x.stroke();
}

/* ---------- scheda «Mappa» (Master) ---------- */
function renderMapPanel() {
  if (!isGm()) return;
  const b = S.board, g = grid(), idle = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  idle('gSize', g.size); idle('gOx', g.ox); idle('gOy', g.oy); idle('gW', b.w); idle('gH', b.h);
  $('gShow').checked = !!g.show;
  $('mapState').textContent = b.mapUrl ? '✔ Mappa ' + (b.mapPath ? 'caricata' : 'da link') + ' (' + b.w + ' × ' + b.h + ' px)' : 'Nessuna immagine: si usa la griglia vuota.';
  $('mapDel').hidden = !b.mapUrl;
}
export const saveBoard = async f => { try { await setDoc(doc(db, ...sp('board', 'main')), f, { merge: true }); } catch (er) { toast(errMsg(er), true); } };
['gSize', 'gOx', 'gOy'].forEach(id => $(id).addEventListener('change', () => saveBoard({ grid: {
  size: Math.max(10, Math.min(500, Number($('gSize').value) || 50)), ox: Math.max(0, Number($('gOx').value) || 0), oy: Math.max(0, Number($('gOy').value) || 0), show: $('gShow').checked } })));
$('gShow').onchange = () => saveBoard({ grid: Object.assign({}, grid(), { show: $('gShow').checked }) });
$('gWHBtn').onclick = () => saveBoard({ w: Math.max(100, Math.min(20000, Number($('gW').value) || 1500)), h: Math.max(100, Math.min(20000, Number($('gH').value) || 1000)) });

function imageInfo(file) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight, img }); img.onerror = () => rej(new Error('Immagine non leggibile')); img.src = URL.createObjectURL(file); });
}
$('mapFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (!/^image\//.test(file.type)) return toast('Scegli un file immagine (jpg, png, webp)', true);
  try {
    toast('Preparazione della mappa…');
    let blob = file, { w, h, img } = await imageInfo(file);
    // immagini enormi: ridotte a 6000 px di lato e ricompresse (più veloci da scaricare per tutti)
    if (file.size > 8e6 || Math.max(w, h) > 6000) {
      const k = Math.min(1, 6000 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
      blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', .9));
    }
    if (blob.size > 15e6) return toast('Immagine troppo grande anche dopo la compressione (massimo 15 MB)', true);
    toast('Caricamento della mappa…');
    const path = 'tables/' + tid + '/maps/' + Date.now() + '-' + file.name.replace(/[^\w.-]+/g, '_').slice(-60);
    const r = storageRef(storage, path);
    await uploadBytes(r, blob, { contentType: blob.type || file.type });
    const url = await getDownloadURL(r);
    const old = S.board.mapPath;
    await saveBoard({ mapUrl: url, mapPath: path, w, h });
    if (old !== path) dropMap(old);   // la vecchia immagine non serve più (se nessun'altra scena la usa)
    S.fitted = false; fit(); S.fitted = true;
    toast('Mappa caricata ✔');
  } catch (er) { toast(errMsg(er), true); }
};

// la vecchia immagine caricata si cancella dallo Storage solo se nessun'altra scena la usa
async function dropMap(old) {
  if (old && !(await mapUsedElsewhere(old, S.scene))) deleteObject(storageRef(storage, old)).catch(() => {});
}
// mappa da link: un'immagine https su un altro sito (non occupa spazio nello Storage)
$('mapUrlBtn').onclick = async () => {
  const url = $('mapUrl').value.trim();
  if (!/^https:\/\/\S+$/i.test(url) || url.length > 1500) return toast('Incolla un link che inizi con https://', true);
  toast('Apertura del link…');
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('x')); i.src = url; });
    let w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) throw new Error('x');
    const k = Math.min(1, 8000 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    const old = S.board.mapPath;
    await saveBoard({ mapUrl: url, mapPath: '', w, h });
    dropMap(old);
    $('mapUrl').value = '';
    S.fitted = false; fit(); S.fitted = true;
    toast('Mappa impostata dal link ✔ (in 3D si vede solo se il sito lo permette)');
  } catch (er) { toast('Non riesco ad aprire quel link come immagine', true); }
};
$('mapUrl').addEventListener('keydown', e => { if (e.key === 'Enter') $('mapUrlBtn').click(); });
// rimuovi mappa: la scena resta con la griglia vuota (stesse misure)
$('mapDel').onclick = async e => {
  if (!confirmInline(e.currentTarget, 'Rimuovere la mappa?')) return;
  const old = S.board.mapPath;
  await saveBoard({ mapUrl: '', mapPath: '' });
  dropMap(old);
  toast('Mappa rimossa');
};

on('scena', () => {
  lastMapKey = ''; lastGridKey = '';
  const img = $('mapImg'); img.onload = img.onerror = null; img.removeAttribute('src'); img.hidden = true;
  waiting = true; boardSeen = false; imgReady = false;
  $('world').style.visibility = 'hidden';
  clearTimeout(fallback);
  // rete lenta: dopo qualche secondo si mostra comunque (la nebbia invece si aspetta sempre)
  fallback = setTimeout(() => { imgReady = true; reveal(); }, 6000);
});
on('mappa', () => {
  boardSeen = true;
  renderMap(); renderGrid(); renderMapPanel();
  if (!S.fitted) { fit(); S.fitted = true; }
  reveal();
});
on('nebbia', reveal);
