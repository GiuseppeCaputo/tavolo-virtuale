// Musica e suoni (blocco 18). Il Master carica i brani dando un nome e scegliendo se sono «musica» o «ambiente»
// (Storage: tables/{tid}/music/…, documenti music/{id} {name, cat}); poi li sceglie da due menu: un canale
// per la musica e uno per l'ambiente, entrambi in ciclo. Lo stato è in audio/now {music, amb} e lo sentono
// tutti nello stesso punto del brano, anche chi entra dopo (t0 = quando è partito; il punto si ricava dall'ora).
// Ogni scena può avere la sua musica e il suo ambiente («🎬 Collega alla scena»): partono quando va in onda.
// Volume personale (musica, ambiente, silenzia) salvato nel browser.
import { ic } from '../icone.js';
import { db, doc, collection, setDoc, deleteDoc, onSnapshot, updateDoc, storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { $, S, tid, isGm, on, esc, toast, errMsg, confirmInline, hooks } from './stato.js';

const T = (...p) => ['tables', tid, ...p];
const M = { lib: [], now: {} };
const MAX = 15 * 1024 * 1024, FADE = 1.5;

/* ---------- volume personale ---------- */
const vol = Object.assign({ m: .6, a: .5, mute: false }, (() => { try { return JSON.parse(localStorage.getItem('tv_vol') || '{}'); } catch (e) { return {}; } })());
const saveVol = () => { try { localStorage.setItem('tv_vol', JSON.stringify(vol)); } catch (e) { /* niente */ } };
const lv = k => vol.mute ? 0 : vol[k];

/* ---------- riproduzione (per tutti) ---------- */
// canale: { key: id+t0, el: <audio>, fade: 0..1 }
const ch = { m: null, a: null };
function setLocked(v) { $('audioUnlock').hidden = !v; }
function elVolume(c, k) { if (c) c.el.volume = Math.max(0, Math.min(1, lv(k) * c.fade)); }
function fadeTo(c, k, to, done) {
  const from = c.fade, t0 = performance.now();
  const step = () => {
    const u = Math.min(1, (performance.now() - t0) / (FADE * 1000));
    c.fade = from + (to - from) * u; elVolume(c, k);
    if (u < 1) requestAnimationFrame(step); else if (done) done();
  };
  step();
}
function stopCh(k) {
  const c = ch[k]; if (!c) return; ch[k] = null;
  fadeTo(c, k, 0, () => { c.el.pause(); c.el.removeAttribute('src'); });
}
function play(k, st) {
  const key = st ? (st.id + '|' + st.t0) : '';
  const cur = ch[k];
  if (cur && cur.key === key) {                     // stesso brano: solo pausa / ripresa
    if (st.paused && !cur.el.paused) cur.el.pause(); else if (!st.paused && cur.el.paused) startEl(cur, k, st);
    return;
  }
  stopCh(k);
  if (!st || !st.url) return;
  const el = new Audio(); el.loop = true; el.preload = 'auto'; el.src = st.url;
  const c = ch[k] = { key, el, fade: 0 };
  el.addEventListener('loadedmetadata', () => { seek(c, st); if (!st.paused) startEl(c, k, st); }, { once: true });
  el.load();
}
// punto del brano in cui si trovano tutti: secondi da quando è partito (in pausa: dove si è fermato)
function seek(c, st) {
  const d = c.el.duration; if (!isFinite(d) || !d) return;
  const pos = (st.paused ? (st.pos || 0) : (Date.now() - st.t0) / 1000) % d;
  try { c.el.currentTime = Math.max(0, pos); } catch (e) { /* non ancora pronto */ }
}
function startEl(c, k, st) {
  seek(c, st);
  c.el.play().then(() => { setLocked(false); fadeTo(c, k, 1); }).catch(() => setLocked(true));
}
function apply() {
  play('m', M.now.music || null); play('a', M.now.amb || null);
  showNow();
}
$('audioUnlock').onclick = () => {
  setLocked(false);
  [['m', M.now.music], ['a', M.now.amb]].forEach(([k, st]) => { const c = ch[k]; if (c && st && !st.paused) startEl(c, k, st); });
};

/* ---------- volumi (tutti): nelle ⚙️ Impostazioni → Audio ---------- */
const nm = st => st ? st.name + (st.paused ? ' (in pausa)' : '') : '—';
function showNow() {
  $('apNow').innerHTML = ic('musica') + ' ' + esc(nm(M.now.music)) + '<br>' + ic('ambiente') + ' ' + esc(nm(M.now.amb));
  $('audioBtn').innerHTML = ic(vol.mute ? 'muto' : 'volume');
  $('audioBtn').title = vol.mute ? 'Audio silenziato: clicca per riattivarlo' : 'Silenzia musica e suoni (i volumi sono nelle Impostazioni)';
  $('audioBtn').classList.toggle('on', !!((M.now.music && !M.now.music.paused) || (M.now.amb && !M.now.amb.paused)));
  if (isGm()) renderCh();
}
// 🔊 in alto: silenzia o riattiva tutto con un clic (i volumi sono nelle ⚙️ Impostazioni → Audio)
$('audioBtn').onclick = () => { vol.mute = !vol.mute; $('volMute').checked = vol.mute; saveVol(); elVolume(ch.m, 'm'); elVolume(ch.a, 'a'); showNow(); };
[['volM', 'm'], ['volA', 'a']].forEach(([id, k]) => {
  const r = $(id); r.value = Math.round(vol[k] * 100);
  r.oninput = () => { vol[k] = r.value / 100; saveVol(); elVolume(ch.m, 'm'); elVolume(ch.a, 'a'); };
});
$('volMute').checked = vol.mute;
$('volMute').onchange = () => { vol.mute = $('volMute').checked; saveVol(); elVolume(ch.m, 'm'); elVolume(ch.a, 'a'); showNow(); };

/* ---------- Master: comandi ---------- */
const setNow = f => setDoc(doc(db, ...T('audio', 'now')), f, { merge: true }).catch(er => toast(errMsg(er), true));
const byId = id => M.lib.find(x => x.id === id);
const sel = chan => $(chan === 'music' ? 'muSelM' : 'muSelA');
function start(chan, id) {
  const t = byId(id); if (!t) return;
  setNow({ [chan]: { id, name: t.name, url: t.url, t0: Date.now(), paused: false, pos: 0 } });
}
// ▶: se suona il brano scelto → pausa; se è in pausa → riprende; altrimenti parte il brano scelto
function playBtn(chan) {
  const st = M.now[chan], id = sel(chan).value;
  if (st && st.id === id) {
    if (st.paused) setNow({ [chan]: Object.assign({}, st, { paused: false, t0: Date.now() - (st.pos || 0) * 1000 }) });
    else setNow({ [chan]: Object.assign({}, st, { paused: true, pos: (Date.now() - st.t0) / 1000 }) });
  } else if (id) start(chan, id);
}
const stop = chan => setNow({ [chan]: null });

const options = cat => {
  const list = M.lib.filter(t => (t.cat || 'm') === cat);
  return list.length ? list.map(t => '<option value="' + t.id + '">' + esc(t.name) + '</option>').join('')
    : '<option value="">' + (cat === 'm' ? 'Nessuna musica caricata' : 'Nessun ambiente caricato') + '</option>';
};
function renderCh() {
  [['music', 'M'], ['amb', 'A']].forEach(([chan, X]) => {
    const st = M.now[chan], s = $('muSel' + X);
    if (st && document.activeElement !== s && [...s.options].some(o => o.value === st.id)) s.value = st.id;
    const playing = st && !st.paused && st.id === s.value;
    $('muPlay' + X).textContent = playing ? '⏸' : '▶';
    $('muPlay' + X).classList.toggle('on', !!(st && !st.paused));
    $('muStop' + X).disabled = !st;
  });
  sceneTxt();
}
function renderLib() {
  ['M', 'A'].forEach(X => { const s = $('muSel' + X), v = s.value; s.innerHTML = options(X === 'M' ? 'm' : 'a'); if ([...s.options].some(o => o.value === v)) s.value = v; });
  $('muList').innerHTML = M.lib.length ? M.lib.map(t => '<div class="muRow" data-id="' + t.id + '">' +
    '<input type="text" class="muName" maxlength="80" value="' + esc(t.name) + '" title="Nome del brano">' +
    '<select class="muCat" title="Musica o ambiente"><option value="m"' + ((t.cat || 'm') === 'm' ? ' selected' : '') + '>🎵</option><option value="a"' + (t.cat === 'a' ? ' selected' : '') + '>🌧</option></select>' +
    '<button class="cbIcon" data-act="del" title="Elimina il brano">' + ic('cestino') + '</button></div>').join('')
    : '<p class="small muted">Nessun brano caricato.</p>';
  renderCh();
}
function sceneTxt() {
  const sc = (S.scenes || []).find(x => x.id === S.scene), a = (sc && sc.audio) || {};
  const n = id => { const t = id && byId(id); return t ? esc(t.name) : ''; };
  const parts = [n(a.music), n(a.amb)].filter(Boolean);
  $('muScTxt').innerHTML = ic('scena') + ' Questa scena: ' + (parts.length ? parts.join(' · ') : 'niente');
  $('muScClr').hidden = !parts.length;
}
async function linkScene(clear) {
  if (!S.scene) return;
  const audio = clear ? { music: '', amb: '' } : { music: M.now.music ? M.now.music.id : $('muSelM').value, amb: M.now.amb ? M.now.amb.id : '' };
  try { await updateDoc(doc(db, ...T('scenes', S.scene)), { audio }); if (!clear) toast('Partiranno quando la scena va in onda'); }
  catch (er) { toast(errMsg(er), true); }
}
// la scena va in onda: partono la sua musica e il suo ambiente (se ne ha)
let lastActive = null;
function onAir() {
  const act = S.table && S.table.active;
  if (!act || act === lastActive) return;
  const first = lastActive === null; lastActive = act;
  if (first) return;                                    // all'apertura del tavolo non si cambia niente
  const sc = (S.scenes || []).find(x => x.id === act), a = sc && sc.audio;
  if (!a) return;
  if (a.music && (!M.now.music || M.now.music.id !== a.music)) start('music', a.music);
  if (a.amb && (!M.now.amb || M.now.amb.id !== a.amb)) start('amb', a.amb);
}
let upFile = null;
async function upload() {
  const f = upFile; if (!f) return;
  const name = $('muUpName').value.trim().slice(0, 80) || 'Brano', cat = $('muUpCat').value;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const path = 'tables/' + tid + '/music/' + id + '_' + f.name.replace(/[^\w.-]+/g, '_').slice(-60);
  $('muUpRow').hidden = true; upFile = null;
  try {
    toast('Carico «' + name + '»…');
    const r = storageRef(storage, path); await uploadBytes(r, f, { contentType: f.type });
    await setDoc(doc(db, ...T('music', id)), { name, cat, path, url: await getDownloadURL(r), size: f.size, ts: Date.now() });
    toast('«' + name + '» caricato');
  } catch (er) { toast(errMsg(er), true); }
}
function bindGm() {
  $('muSelM').onchange = () => { if (M.now.music && !M.now.music.paused) start('music', $('muSelM').value); else renderCh(); };
  $('muSelA').onchange = () => { if (M.now.amb && !M.now.amb.paused) start('amb', $('muSelA').value); else renderCh(); };
  $('muPlayM').onclick = () => playBtn('music'); $('muPlayA').onclick = () => playBtn('amb');
  $('muStopM').onclick = () => stop('music'); $('muStopA').onclick = () => stop('amb');
  $('muScSet').onclick = () => linkScene(false); $('muScClr').onclick = () => linkScene(true);
  $('muUp').onclick = () => $('muFile').click();
  $('muFile').onchange = () => {
    const f = $('muFile').files[0]; $('muFile').value = ''; if (!f) return;
    if (!/^audio\//.test(f.type)) return toast(f.name + ': non è un file audio', true);
    if (f.size > MAX) return toast(f.name + ': più di 15 MB', true);
    upFile = f; $('muUpName').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80);
    $('muUpRow').hidden = false; $('muUpName').focus(); $('muUpName').select();
  };
  $('muUpOk').onclick = upload;
  $('muUpName').onkeydown = e => { if (e.key === 'Enter') upload(); };
  $('muUpNo').onclick = () => { $('muUpRow').hidden = true; upFile = null; };
  $('muList').addEventListener('change', e => {
    const row = e.target.closest('.muRow'); if (!row) return;
    const f = e.target.classList.contains('muName') ? { name: e.target.value.trim().slice(0, 80) } : e.target.classList.contains('muCat') ? { cat: e.target.value } : null;
    if (!f || f.name === '') return;
    updateDoc(doc(db, ...T('music', row.dataset.id)), f).catch(er => toast(errMsg(er), true));
  });
  $('muList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act=del]'); if (!b || !confirmInline(b, 'Elimina?')) return;
    const id = b.closest('.muRow').dataset.id, t = byId(id); if (!t) return;
    deleteDoc(doc(db, ...T('music', id))).then(() => {
      if (t.path) deleteObject(storageRef(storage, t.path)).catch(() => {});
      ['music', 'amb'].forEach(c => { if (M.now[c] && M.now[c].id === id) stop(c); });
    }).catch(er => toast(errMsg(er), true));
  });
  on('scene', () => { sceneTxt(); onAir(); });
  on('scena', sceneTxt);
  on('tavolo', onAir);
}

// per le prove: cosa sta suonando davvero in questo browser
hooks.audioState = () => Object.fromEntries(['m', 'a'].map(k => { const c = ch[k]; return [k, c && { key: c.key, paused: c.el.paused, t: c.el.currentTime, vol: c.el.volume }]; }));
export function startMusic() {
  onSnapshot(doc(db, ...T('audio', 'now')), s => { M.now = s.exists() ? s.data() : {}; apply(); }, () => {});
  if (isGm()) {
    bindGm();
    onSnapshot(collection(db, ...T('music')), s => { M.lib = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); renderLib(); }, () => {});
    renderLib();
  }
  showNow();
}
