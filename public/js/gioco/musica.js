// Musica e suoni (blocco 18). Il Master carica i brani (Storage: tables/{tid}/music/…, documenti music/{id}) e
// decide cosa suona su due canali: musica e ambiente (in ciclo), più gli effetti che suonano una volta.
// Lo stato è in audio/now e lo sentono tutti nello stesso punto del brano, anche chi entra dopo
// (t0 = quando è partito; il punto si ricava dall'ora). Suoni d'ambiente generati nel browser: suoni.js.
// Ogni scena può avere la sua musica e il suo ambiente: partono quando la scena va in onda.
// Volume personale (musica, ambiente, effetti, silenzia) salvato nel browser.
import { db, doc, collection, setDoc, deleteDoc, onSnapshot, updateDoc, storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { $, S, tid, isGm, on, esc, toast, errMsg, confirmInline, hooks } from './stato.js';
import { GEN, makeAmb } from './suoni.js';

const T = (...p) => ['tables', tid, ...p];
const M = { lib: [], now: {}, first: true, lastSfx: 0 };
const MAX = 15 * 1024 * 1024, FADE = 1.5;

/* ---------- volume personale ---------- */
const vol = Object.assign({ m: .6, a: .5, s: .8, mute: false }, (() => { try { return JSON.parse(localStorage.getItem('tv_vol') || '{}'); } catch (e) { return {}; } })());
const saveVol = () => { try { localStorage.setItem('tv_vol', JSON.stringify(vol)); } catch (e) { /* niente */ } };
const lv = k => vol.mute ? 0 : vol[k];

/* ---------- riproduzione (per tutti) ---------- */
let ctx = null;
const actx = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());
// canale: { key: id+t0, el: <audio> o null, gen: suono generato o null, gain: per i generati, fade: 0..1 }
const ch = { m: null, a: null };
function setLocked(v) { $('audioUnlock').hidden = !v; }
function elVolume(c, k) { if (c && c.el) c.el.volume = Math.max(0, Math.min(1, lv(k) * c.fade)); if (c && c.gain) c.gain.gain.value = lv(k); }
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
  if (c.gen) { c.gen.stop(FADE); return; }
  if (c.el) fadeTo(c, k, 0, () => { c.el.pause(); c.el.src = ''; });
}
function play(k, st) {
  const key = st ? (st.id + '|' + st.t0) : '';
  const cur = ch[k];
  if (cur && cur.key === key) {                     // stesso brano: solo pausa / ripresa
    if (cur.el) { if (st.paused && !cur.el.paused) cur.el.pause(); else if (!st.paused && cur.el.paused) startEl(cur, st); }
    return;
  }
  stopCh(k);
  if (!st || st.paused && !st.id) return;
  if (st.id.startsWith('gen:')) {
    if (st.paused) return;
    const a = actx(), g = a.createGain(); g.gain.value = lv(k); g.connect(a.destination);
    if (a.state !== 'running') a.resume().catch(() => {}).then(() => { if (a.state !== 'running') setLocked(true); });
    ch[k] = { key, gen: makeAmb(a, st.id.slice(4), g), gain: g, fade: 1 };
    return;
  }
  const el = new Audio(); el.loop = st.loop !== false; el.preload = 'auto'; el.src = st.url;
  const c = ch[k] = { key, el, fade: 0 };
  el.addEventListener('loadedmetadata', () => { seek(c, st); if (!st.paused) startEl(c, st); }, { once: true });
  el.load();
}
// punto del brano in cui si trovano tutti: secondi da quando è partito (in pausa: dove si è fermato)
function seek(c, st) {
  const d = c.el.duration; if (!isFinite(d) || !d) return;
  let pos = st.paused ? (st.pos || 0) : (Date.now() - st.t0) / 1000;
  if (c.el.loop) pos %= d; else if (pos >= d) return;
  try { c.el.currentTime = Math.max(0, pos); } catch (e) { /* non ancora pronto */ }
}
function startEl(c, st) {
  seek(c, st);
  const k = ch.m === c ? 'm' : 'a';
  c.el.play().then(() => { setLocked(false); fadeTo(c, k, 1); }).catch(() => setLocked(true));
}
function sfx(st) {
  if (!st || !st.url || st.ts <= M.lastSfx) return;
  M.lastSfx = st.ts;
  if (M.first || Date.now() - st.ts > 10000) return;          // effetti vecchi (all'ingresso): niente
  const el = new Audio(st.url); el.volume = lv('s'); el.play().catch(() => setLocked(true));
}
function apply() {
  const n = M.now;
  play('m', n.music || null); play('a', n.amb || null); sfx(n.sfx);
  M.first = false;
  showNow();
}
$('audioUnlock').onclick = () => {
  setLocked(false);
  if (ctx) ctx.resume().catch(() => {});
  ['m', 'a'].forEach(k => { const c = ch[k], st = k === 'm' ? M.now.music : M.now.amb; if (c && c.el && st && !st.paused) startEl(c, st); });
  // i suoni generati partiti prima del clic: si rifanno (il contesto audio era bloccato)
  ['m', 'a'].forEach(k => { const c = ch[k]; if (c && c.gen && ctx && ctx.state !== 'running') { ch[k] = null; play(k, k === 'm' ? M.now.music : M.now.amb); } });
};

/* ---------- popup del volume (tutti) ---------- */
const pop = $('audioPop');
const nm = st => st ? (st.id.startsWith('gen:') ? GEN[st.id.slice(4)] || st.name : st.name) + (st.paused ? ' (in pausa)' : '') : '—';
function showNow() {
  $('apNow').innerHTML = '🎵 ' + esc(nm(M.now.music)) + '<br>🌧 ' + esc(nm(M.now.amb));
  $('audioBtn').textContent = vol.mute ? '🔇' : '🔊';
  $('audioBtn').classList.toggle('on', !!((M.now.music && !M.now.music.paused) || (M.now.amb && !M.now.amb.paused)));
  if (isGm()) renderNow();
}
$('audioBtn').onclick = e => {
  e.stopPropagation(); pop.hidden = !pop.hidden;
  if (!pop.hidden) { const r = $('audioBtn').getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - 240, r.left)) + 'px'; pop.style.top = (r.bottom + 6) + 'px'; }
};
document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== $('audioBtn')) pop.hidden = true; });
[['volM', 'm'], ['volA', 'a'], ['volS', 's']].forEach(([id, k]) => {
  const r = $(id); r.value = Math.round(vol[k] * 100);
  r.oninput = () => { vol[k] = r.value / 100; saveVol(); elVolume(ch.m, 'm'); elVolume(ch.a, 'a'); };
});
$('volMute').checked = vol.mute;
$('volMute').onchange = () => { vol.mute = $('volMute').checked; saveVol(); elVolume(ch.m, 'm'); elVolume(ch.a, 'a'); showNow(); };

/* ---------- Master: comandi ---------- */
const setNow = f => setDoc(doc(db, ...T('audio', 'now')), f, { merge: true }).catch(er => toast(errMsg(er), true));
const track = id => id.startsWith('gen:') ? { id, name: GEN[id.slice(4)], url: '' } : (() => { const t = M.lib.find(x => x.id === id); return t && { id, name: t.name, url: t.url }; })();
function start(chan, id) {
  const t = track(id); if (!t) return;
  setNow({ [chan]: Object.assign(t, { t0: Date.now(), paused: false, loop: true, pos: 0 }) });
}
function pauseToggle(chan) {
  const st = M.now[chan]; if (!st) return;
  if (st.paused) setNow({ [chan]: Object.assign({}, st, { paused: false, t0: Date.now() - (st.pos || 0) * 1000 }) });
  else setNow({ [chan]: Object.assign({}, st, { paused: true, pos: (Date.now() - st.t0) / 1000 }) });
}
const stop = chan => setNow({ [chan]: null });
const fx = id => { const t = track(id); if (t) setNow({ sfx: { url: t.url, name: t.name, ts: Date.now() } }); };

function renderNow() {
  const row = (chan, label) => {
    const st = M.now[chan];
    return '<div class="muRow"><span class="muN">' + label + ' <b>' + esc(st ? nm(st) : 'niente') + '</b></span>' +
      (st ? '<button class="cbIcon" data-act="pause" data-ch="' + chan + '" title="' + (st.paused ? 'Riprendi' : 'Pausa') + '">' + (st.paused ? '▶' : '⏸') + '</button>' +
        '<button class="cbIcon" data-act="stop" data-ch="' + chan + '" title="Ferma (sfuma)">⏹</button>' : '') + '</div>';
  };
  $('muNow').innerHTML = row('music', '🎵') + row('amb', '🌧');
}
function renderLib() {
  $('muGen').innerHTML = Object.entries(GEN).map(([k, n]) => '<div class="muRow"><span class="muN">' + n + '</span>' +
    '<button class="cbIcon" data-act="amb" data-id="gen:' + k + '" title="Fai partire come ambiente">🌧</button></div>').join('');
  $('muList').innerHTML = M.lib.length ? M.lib.map(t => '<div class="muRow" data-id="' + t.id + '"><span class="muN" title="' + esc(t.name) + '">' + esc(t.name) + '</span>' +
    '<button class="cbIcon" data-act="music" data-id="' + t.id + '" title="Fai partire come musica">▶</button>' +
    '<button class="cbIcon" data-act="amb" data-id="' + t.id + '" title="Fai partire come ambiente">🌧</button>' +
    '<button class="cbIcon" data-act="fx" data-id="' + t.id + '" title="Suona una volta come effetto">💥</button>' +
    '<button class="cbIcon" data-act="del" data-id="' + t.id + '" title="Elimina il brano">🗑</button></div>').join('')
    : '<p class="small muted">Nessun brano: caricane uno con «＋ Carica».</p>';
  sceneUI();
}
function sceneUI() {
  const sc = (S.scenes || []).find(x => x.id === S.scene), a = (sc && sc.audio) || {};
  const opts = (sel, gen) => '<option value="">— nessuna —</option>' + (gen ? Object.entries(GEN).map(([k, n]) => '<option value="gen:' + k + '">' + n + '</option>').join('') : '') +
    M.lib.map(t => '<option value="' + t.id + '">' + esc(t.name) + '</option>').join('');
  $('muScM').innerHTML = opts('m', false); $('muScA').innerHTML = opts('a', true);
  $('muScM').value = a.music || ''; $('muScA').value = a.amb || '';
}
async function saveScene() {
  if (!S.scene) return;
  try { await updateDoc(doc(db, ...T('scenes', S.scene)), { audio: { music: $('muScM').value, amb: $('muScA').value } }); }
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
async function upload(files) {
  for (const f of files) {
    if (!/^audio\//.test(f.type)) { toast(f.name + ': non è un file audio', true); continue; }
    if (f.size > MAX) { toast(f.name + ': più di 15 MB', true); continue; }
    const name = f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Brano';
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const path = 'tables/' + tid + '/music/' + id + '_' + f.name.replace(/[^\w.-]+/g, '_').slice(-60);
    try {
      toast('Carico «' + name + '»…');
      const r = storageRef(storage, path); await uploadBytes(r, f, { contentType: f.type });
      await setDoc(doc(db, ...T('music', id)), { name, path, url: await getDownloadURL(r), size: f.size, ts: Date.now() });
    } catch (er) { toast(errMsg(er), true); }
  }
}
function bindGm() {
  $('muUp').onclick = () => $('muFile').click();
  $('muFile').onchange = () => { upload([...$('muFile').files]); $('muFile').value = ''; };
  $('muScM').onchange = saveScene; $('muScA').onchange = saveScene;
  $('pMusic').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const { act, id } = b.dataset;
    if (act === 'music') start('music', id);
    else if (act === 'amb') start('amb', id);
    else if (act === 'fx') fx(id);
    else if (act === 'pause') pauseToggle(b.dataset.ch);
    else if (act === 'stop') stop(b.dataset.ch);
    else if (act === 'del' && confirmInline(b, 'Elimina?')) {
      const t = M.lib.find(x => x.id === id); if (!t) return;
      deleteDoc(doc(db, ...T('music', id))).then(() => {
        if (t.path) deleteObject(storageRef(storage, t.path)).catch(() => {});
        ['music', 'amb'].forEach(c => { if (M.now[c] && M.now[c].id === id) stop(c); });
      }).catch(er => toast(errMsg(er), true));
    }
  });
  on('scene', () => { sceneUI(); onAir(); });
  on('scena', sceneUI);
  on('tavolo', onAir);
}

// per le prove: cosa sta suonando davvero in questo browser
hooks.audioState = () => Object.fromEntries(['m', 'a'].map(k => { const c = ch[k]; return [k, c && { key: c.key, gen: !!c.gen, paused: c.el ? c.el.paused : false, t: c.el ? c.el.currentTime : 0, vol: c.el ? c.el.volume : c.gain.gain.value }]; }));
export function startMusic() {
  onSnapshot(doc(db, ...T('audio', 'now')), s => { M.now = s.exists() ? s.data() : {}; apply(); }, () => {});
  if (isGm()) {
    bindGm();
    onSnapshot(collection(db, ...T('music')), s => { M.lib = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); renderLib(); }, () => {});
    renderLib(); renderNow();
  }
  showNow();
}
