// Immagini delle pedine (solo il Master): finestra di ritaglio rotonda, caricamento su Storage
// come JPEG 256×256, eliminazione delle immagini che non usa più nessuna pedina.
// Le pedine tengono l'indirizzo dell'immagine (img) e il percorso del file (imgPath).
import { storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { $, S, tid, isGm, toast, errMsg } from './stato.js';

const CROP = 600, OUT = 256;              // canvas interno 600 px (mostrato a 300 per nitidezza); file finale 256 px
const crop = { img: null, z: 1, cx: 0, cy: 0, drag: null, done: null };
const cv = $('cropCv');

const base = () => Math.min(crop.img.naturalWidth, crop.img.naturalHeight);   // lato visibile a zoom 1
function clamp() {
  const half = base() / crop.z / 2, W = crop.img.naturalWidth, H = crop.img.naturalHeight;
  crop.cx = Math.min(W - half, Math.max(half, crop.cx));
  crop.cy = Math.min(H - half, Math.max(half, crop.cy));
}
function draw() {
  clamp();
  const x = cv.getContext('2d'), side = base() / crop.z;
  x.clearRect(0, 0, CROP, CROP);
  x.drawImage(crop.img, crop.cx - side / 2, crop.cy - side / 2, side, side, 0, 0, CROP, CROP);
  // fuori dal cerchio: velato (la pedina in 2D è rotonda)
  x.fillStyle = 'rgba(0,0,0,.55)';
  x.beginPath(); x.rect(0, 0, CROP, CROP); x.arc(CROP / 2, CROP / 2, CROP / 2 - 4, 0, Math.PI * 2, true); x.fill('evenodd');
  x.strokeStyle = '#d4a24c'; x.lineWidth = 4; x.beginPath(); x.arc(CROP / 2, CROP / 2, CROP / 2 - 4, 0, Math.PI * 2); x.stroke();
}
function close(result) {
  $('cropBox').hidden = true;
  const done = crop.done; crop.img = null; crop.done = null; crop.drag = null;
  if (done) done(result);
}

// Apre la finestra di ritaglio per il file scelto. Restituisce il JPEG ritagliato, o null se si annulla.
export function openCrop(file) {
  return new Promise(async res => {
    if (!file) return res(null);
    if (!/^image\//.test(file.type)) { toast('Scegli un file immagine (jpg, png, webp)', true); return res(null); }
    if (file.size > 25e6) { toast('Immagine troppo grande (massimo 25 MB)', true); return res(null); }
    try {
      const url = URL.createObjectURL(file);
      crop.img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Immagine non leggibile')); i.src = url; });
    } catch (er) { toast(errMsg(er), true); return res(null); }
    if (crop.done) crop.done(null);           // una finestra rimasta aperta si chiude
    crop.done = res; crop.z = 1; $('cropZoom').value = 1;
    crop.cx = crop.img.naturalWidth / 2;
    // ritratti verticali: di solito il volto è in alto
    crop.cy = crop.img.naturalHeight > crop.img.naturalWidth ? base() / 2 + (crop.img.naturalHeight - base()) * 0.15 : crop.img.naturalHeight / 2;
    $('cropBox').hidden = false;
    draw();
  });
}
const scale = () => base() / crop.z / cv.getBoundingClientRect().width;   // px dell'immagine per px dello schermo
cv.addEventListener('pointerdown', e => { if (!crop.img) return; crop.drag = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy }; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
cv.addEventListener('pointermove', e => {
  if (!crop.drag) return;
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) { crop.drag = null; return; }
  const s = scale();
  crop.cx = crop.drag.cx - (e.clientX - crop.drag.x) * s;
  crop.cy = crop.drag.cy - (e.clientY - crop.drag.y) * s;
  draw();
});
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => cv.addEventListener(ev, () => { crop.drag = null; }));
cv.addEventListener('wheel', e => {
  if (!crop.img) return;
  e.preventDefault();
  crop.z = Math.max(1, Math.min(5, crop.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  $('cropZoom').value = crop.z; draw();
}, { passive: false });
$('cropZoom').oninput = e => { if (crop.img) { crop.z = Number(e.target.value); draw(); } };
$('cropCancel').onclick = () => close(null);
$('cropBox').addEventListener('keydown', e => { if (e.key === 'Escape') close(null); });
$('cropOk').onclick = () => {
  if (!crop.img) return close(null);
  const side = base() / crop.z, c = document.createElement('canvas'); c.width = c.height = OUT;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, OUT, OUT);
  x.drawImage(crop.img, crop.cx - side / 2, crop.cy - side / 2, side, side, 0, 0, OUT, OUT);
  c.toBlob(b => close(b), 'image/jpeg', 0.88);
};

// Carica il JPEG ritagliato: restituisce { img: indirizzo, imgPath: percorso del file }
// forType: immagine per tutte le creature di un tipo → nella cartella del Master (vale in tutti i suoi tavoli)
export async function uploadTokenImage(blob, forType) {
  // i file caricati da un giocatore (per la sua pedina) portano il suo id nel nome: le regole gli lasciano toccare solo quelli
  const mine = !isGm() ? 'u_' + S.user.uid + '_' : '';
  const path = (forType ? 'users/' + S.user.uid + '/creatures/' : 'tables/' + tid + '/tokens/' + mine) + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.jpg';
  const r = storageRef(storage, path);
  await uploadBytes(r, blob, { contentType: 'image/jpeg' });
  return { img: await getDownloadURL(r), imgPath: path };
}
// Elimina il file (se nessun'altra pedina lo usa: lo decide chi chiama)
export function deleteTokenImage(path) {
  if (path && path.startsWith('tables/' + tid + '/tokens/' + (isGm() ? '' : 'u_' + S.user.uid + '_'))) deleteObject(storageRef(storage, path)).catch(() => {});
}
