// Compendio del Master (scheda «Compendio»): Creature (il bestiario, bestiario.js) | Oggetti (qui).
// Gli oggetti della campagna li crea il Master, anche partendo da un oggetto del catalogo SRD, e li dà ai giocatori:
//   tables/{tavolo}/oggetti/{id}   il catalogo del Master (lo vede solo lui): nome, peso, rarità, sintonia, magico,
//                                  descrizione, immagine, aspetto da «non identificato» (un) e le consegne (cons)
//   tables/{tavolo}/doni/{id}      un oggetto in consegna (kind 'dai') o un'identificazione (kind 'id') per un
//                                  personaggio: lo legge il giocatore destinatario (to), che lo mette nella sua scheda
//                                  e lo cancella (doni.js). Così il Master non scrive mai sopra una scheda aperta.
import { db, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, serverTimestamp } from '../firebase.js';
import { $, S, tid, isGm, toast, errMsg, esc, hooks, memberName } from './stato.js';
import { itemPic, pickItemImage, applyPick, rarCls, RARITA_LISTA } from './oggettiimg.js';
import { RARITA, srdItems } from './equipaggiamento.js';

const C = { list: [], loaded: false, wait: null, pend: new Set(), unsub: null, unsubG: null, sel: null, q: '', view: 'cre', srd: null };
const col = (...p) => collection(db, 'tables', tid, ...p);
const oref = id => doc(db, 'tables', tid, 'oggetti', id);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const players = () => S.tokens.filter(t => t.owner && S.members.some(m => m.id === t.owner && m.role === 'player'));
const kgTxt = w => (Number(w) || 0) ? String(Math.round(Number(w) * 100) / 100).replace('.', ',') + ' kg' : '';

/* ---------- interruttore Creature | Oggetti ---------- */
try { C.view = localStorage.getItem('tv_comp') === 'ogg' ? 'ogg' : 'cre'; } catch (e) { /* niente memoria nel browser */ }
function showView() {
  $('compCre').hidden = C.view !== 'cre'; $('compOgg').hidden = C.view !== 'ogg';
  document.querySelectorAll('#compSeg [data-comp]').forEach(b => b.classList.toggle('on', b.dataset.comp === C.view));
  if (C.view === 'ogg') { watch(); render(); }
}
$('compSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-comp]'); if (!b) return;
  C.view = b.dataset.comp; try { localStorage.setItem('tv_comp', C.view); } catch (er) { /* */ }
  showView();
});
document.querySelector('.tab[data-pane="pBest"]').addEventListener('click', () => { if (isGm()) showView(); });

/* ---------- immagine cambiata: arriva anche a chi ha già l'oggetto ---------- */
const imgKey = o => (o && (o.img || o.ik)) || '';
// per ogni consegna, un dono «img» al giocatore: doni.js cambia l'immagine degli oggetti con quel gid nella sua scheda
async function sendImg(o) {
  const item = {}; if (o.img) { item.img = o.img; item.imgPath = o.imgPath || ''; } if (o.ik) item.ik = o.ik;
  let n = 0;
  for (const c of o.cons || []) {
    if (!c.owner || !c.gid) continue;
    await setDoc(doc(db, 'tables', tid, 'doni', newId()), { to: c.owner, tok: c.tok, char: c.char || null, kind: 'img', gid: c.gid, item, by: S.user.uid, at: serverTimestamp() });
    n++;
  }
  return n;
}

/* ---------- dati ---------- */
function watch() {
  if (C.unsub || !isGm()) return;
  C.unsub = onSnapshot(col('oggetti'), s => {
    C.list = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })).sort((a, b) => String(a.n).localeCompare(String(b.n))); C.loaded = true; render();
    if (C.wait) { const w = C.wait; C.wait = null; openGive(null, w.tok); }   // «Dai un oggetto…» dal menu della pedina, prima che l'elenco fosse pronto
  },
    er => toast(errMsg(er), true));
  C.unsubG = onSnapshot(col('doni'), s => { C.pend = new Set(s.docs.map(d => d.data().gid)); render(); }, () => {});
}

/* ---------- elenco ---------- */
function render() {
  const box = $('ogUi'); if (!box || C.view !== 'ogg') return;
  const q = C.q.trim().toLowerCase(), hits = C.list.filter(o => !q || String(o.n).toLowerCase().includes(q));
  const sel = C.list.find(o => o.id === C.sel);
  box.innerHTML = '<div class="row"><input type="text" id="ogQ" placeholder="Cerca tra i tuoi oggetti…" value="' + esc(C.q) + '"></div>' +
    '<div class="row"><button class="btn wide" data-og="new">＋ Nuovo oggetto</button><button class="btn wide" data-og="srd">Parti da un oggetto SRD</button></div>' +
    '<div class="small muted">' + (C.list.length ? C.list.length + ' oggetti della campagna' : 'Nessun oggetto: creane uno, poi «Dai a…» per metterlo nello zaino di un giocatore.') + '</div>' +
    '<div class="ogList">' + hits.map(o => '<button class="ogRow' + (o.id === C.sel ? ' on' : '') + '" data-og="sel:' + o.id + '"><span class="ogPic' + rarCls(o) + '">' + itemPic(o, 20) + '</span>' +
      '<span class="ogN"' + (o.rar ? ' style="color:' + (RARITA[o.rar] || 'inherit') + '"' : '') + '>' + esc(o.n) + '</span><span class="small muted">' + ((o.cons || []).length ? (o.cons || []).length + ' dati' : '') + '</span></button>').join('') + '</div>' +
    (sel ? detailHTML(sel) : '');
  const qi = $('ogQ'); qi.oninput = () => { C.q = qi.value; const p = qi.selectionStart; render(); const n = $('ogQ'); n.focus(); n.setSelectionRange(p, p); };
}
function detailHTML(o) {
  const cons = o.cons || [];
  return '<div class="ogPrev"><div class="ogHead"><span class="ogBig' + rarCls(o) + '">' + itemPic(o, 34) + '</span><div><b' + (o.rar ? ' style="color:' + (RARITA[o.rar] || 'inherit') + '"' : '') + '>' + esc(o.n) + '</b>' +
    '<div class="small muted">' + [o.rar, o.mag ? 'magico' : '', o.sint ? 'richiede sintonia' : '', kgTxt(o.w)].filter(Boolean).map(esc).join(' · ') + '</div></div></div>' +
    (o.d ? '<div class="ogD small">' + esc(o.d).replace(/\n/g, '<br>') + '</div>' : '') +
    (o.un && o.un.n ? '<div class="small muted">Da non identificato: <b>' + esc(o.un.n) + '</b>' + (o.un.d ? ' — ' + esc(o.un.d) : '') + '</div>' : '') +
    '<div class="row"><button class="btn pri" data-og="give:' + o.id + '">Dai a…</button><button class="btn" data-og="edit:' + o.id + '">Modifica</button><button class="btn danger" data-og="del:' + o.id + '">Elimina</button></div>' +
    (cons.length ? '<div class="small muted">Consegne</div><div class="ogCons">' + cons.map((c, i) => '<div class="ogCon"><span>' + esc(c.nome) + (c.q > 1 ? ' ×' + c.q : '') +
      (C.pend.has(c.gid) ? ' <span class="muted">· in consegna</span>' : '') + (c.nonId ? ' <span class="ogNi">non identificato</span>' : '') + '</span>' +
      (c.nonId ? '<button class="btn small" data-og="ident:' + o.id + ':' + i + '">Identifica</button>' : '') + '</div>').join('') + '</div>' : '') + '</div>';
}

/* ---------- finestra (modulo, scelta dal catalogo SRD, «Dai a…») ---------- */
function modal(html) { $('modalBody').innerHTML = html; $('modal').hidden = false; return $('modalBody'); }
function closeModal() { $('modal').hidden = true; $('modalBody').innerHTML = ''; }

function formHTML(o) {
  return '<h3>' + (o.id ? 'Modifica oggetto' : 'Nuovo oggetto') + '</h3><div class="ogForm">' +
    '<div class="ogFormTop"><button class="ogBig ogImgBtn' + rarCls(o) + '" type="button" data-f="img" title="Immagine: tocca per cambiarla">' + itemPic(o, 34) + '</button>' +
    '<label>Nome<input type="text" id="ofN" maxlength="60" value="' + esc(o.n || '') + '"></label></div>' +
    '<div class="row"><label>Peso (kg)<input type="number" id="ofW" min="0" step="0.1" value="' + esc(o.w || 0) + '"></label>' +
    '<label>Rarità<select id="ofR"><option value="">—</option>' + RARITA_LISTA.map(r => '<option' + (o.rar === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label></div>' +
    '<div class="row"><label class="chk"><input type="checkbox" id="ofM"' + (o.mag ? ' checked' : '') + '> Magico</label><label class="chk"><input type="checkbox" id="ofS"' + (o.sint ? ' checked' : '') + '> Richiede sintonia</label></div>' +
    '<label>Note brevi<input type="text" id="ofNote" maxlength="80" value="' + esc(o.note || '') + '"></label>' +
    '<label>Descrizione<textarea id="ofD" rows="6">' + esc(o.d || '') + '</textarea></label>' +
    '<details' + (o.un && o.un.n ? ' open' : '') + '><summary class="small">Come appare se lo dai «non identificato»</summary>' +
    '<label>Nome generico<input type="text" id="ofUn" maxlength="60" placeholder="Es. Anello d\'argento" value="' + esc((o.un && o.un.n) || '') + '"></label>' +
    '<label>Descrizione dell\'aspetto<textarea id="ofUd" rows="2" placeholder="Es. Un semplice anello, freddo al tatto.">' + esc((o.un && o.un.d) || '') + '</textarea></label></details>' +
    '<div class="row"><button class="btn pri" data-f="save">Salva</button><button class="btn" data-f="x">Annulla</button></div></div>';
}
function openForm(o) {
  const cur = Object.assign({}, o);
  const box = modal(formHTML(cur));
  const read = () => Object.assign(cur, {
    n: $('ofN').value.trim().slice(0, 60), w: Math.max(0, Number($('ofW').value) || 0), rar: $('ofR').value, mag: $('ofM').checked ? 1 : 0, sint: $('ofS').checked,
    note: $('ofNote').value.trim().slice(0, 80), d: $('ofD').value.slice(0, 6000), un: { n: $('ofUn').value.trim().slice(0, 60), d: $('ofUd').value.slice(0, 600) },
  });
  box.onclick = async e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    if (b.dataset.f === 'x') return closeModal();
    if (b.dataset.f === 'img') {
      read();
      const v = await pickItemImage({ it: cur, portrait: '', char: null });
      if (v) { applyPick(cur, v, null); box.innerHTML = formHTML(cur); }
      return;
    }
    if (b.dataset.f === 'save') {
      read(); if (!cur.n) return toast('Scrivi il nome dell\'oggetto', true);
      const id = cur.id || newId(), data = Object.assign({}, cur); delete data.id;
      if (!data.sint) delete data.sint;
      if (!data.cat) data.cat = data.n;
      data.cons = data.cons || []; data.upd = serverTimestamp();
      C.sel = id;
      try {
        await setDoc(oref(id), data); closeModal(); render();
        const n = imgKey(o) !== imgKey(cur) ? await sendImg(data) : 0;
        toast('Oggetto salvato' + (n ? ': immagine aggiornata anche negli zaini (' + n + ')' : ''));
      } catch (er) { toast(errMsg(er), true); }
    }
  };
}
async function openSrd() {
  const box = modal('<h3>Parti da un oggetto SRD</h3><input type="text" id="osQ" placeholder="Cerca: spada lunga, mantello elfico, pozione…"><div class="ogList ogSrd" id="osL"><span class="small muted">Carico il catalogo…</span></div>' +
    '<div class="row"><button class="btn" data-f="x">Chiudi</button></div>');
  box.onclick = e => {
    const b = e.target.closest('[data-f],[data-srd]'); if (!b) return;
    if (b.dataset.f === 'x') return closeModal();
    const it = C.srd && C.srd.find(z => z.n === b.dataset.srd); if (!it) return;
    const o = Object.assign({}, it.item); delete o.q; delete o.att; delete o.g;
    openForm(o);                                       // si apre il modulo già compilato: si cambia quello che serve
  };
  try { C.srd = C.srd || await srdItems(); } catch (er) { return toast(errMsg(er), true); }
  const q = $('osQ'), L = $('osL'); if (!q) return;
  const draw = () => { const t = q.value.trim().toLowerCase(), hits = C.srd.filter(z => !t || z.n.toLowerCase().includes(t)).slice(0, 60);
    L.innerHTML = hits.map(z => '<button class="ogRow" data-srd="' + esc(z.n) + '"><span class="ogPic' + rarCls(z.item) + '">' + itemPic(z.item, 20) + '</span><span class="ogN"' + (z.rar ? ' style="color:' + (RARITA[z.rar] || 'inherit') + '"' : '') + '>' + esc(z.n) + '</span><span class="small muted">' + esc(z.sub) + '</span></button>').join('') || '<span class="small muted">Nessun oggetto</span>'; };
  q.oninput = draw; draw(); q.focus();
}

/* ---------- dare un oggetto ---------- */
// item: oggetto del catalogo del Master (o null: prima si sceglie quale); tok: pedina già scelta (dal menu della pedina)
function openGive(item, tok) {
  if (!item) {
    watch();
    if (!C.loaded) { C.wait = { tok: tok || null }; return; }
    const box = modal('<h3>Dai un oggetto' + (tok ? ' a ' + esc(tok.name) : '') + '</h3>' + (C.list.length
      ? '<div class="ogList">' + C.list.map(o => '<button class="ogRow" data-pick="' + o.id + '"><span class="ogPic' + rarCls(o) + '">' + itemPic(o, 20) + '</span><span class="ogN">' + esc(o.n) + '</span></button>').join('') + '</div>'
      : '<p class="small muted">Non hai ancora oggetti nel Compendio: aprilo (scheda Compendio → Oggetti) e creane uno.</p>') +
      '<div class="row"><button class="btn" data-f="x">Chiudi</button></div>');
    box.onclick = e => { const b = e.target.closest('[data-f],[data-pick]'); if (!b) return; if (b.dataset.f === 'x') return closeModal(); openGive(C.list.find(o => o.id === b.dataset.pick), tok); };
    return;
  }
  const ps = players();
  const box = modal('<h3>Dai «' + esc(item.n) + '»</h3>' + (ps.length
    ? '<div class="ogWho">' + ps.map(t => '<label class="chk"><input type="checkbox" value="' + t.id + '"' + (tok && tok.id === t.id ? ' checked' : '') + '> ' + esc(t.name) + ' <span class="small muted">(' + esc(memberName(t.owner)) + ')</span></label>').join('') + '</div>' +
      '<div class="row"><label>Quantità<input type="number" id="ogQt" min="1" max="999" value="1"></label><label class="chk"><input type="checkbox" id="ogNi"> Non identificato</label></div>' +
      '<p class="small muted" id="ogNiTxt" hidden>Il giocatore vedrà solo «' + esc((item.un && item.un.n) || 'Oggetto sconosciuto') + '»' + (item.un && item.un.n ? '' : ' (puoi scegliere il nome generico in «Modifica»)') + '; con «Identifica» scoprirà quello vero.</p>' +
      '<div class="row"><button class="btn pri" data-f="go">Dai</button><button class="btn" data-f="x">Annulla</button></div>'
    : '<p class="small muted">Nessuna pedina dei giocatori nel tavolo.</p><div class="row"><button class="btn" data-f="x">Chiudi</button></div>'));
  const ni = $('ogNi'); if (ni) ni.onchange = () => { $('ogNiTxt').hidden = !ni.checked; };
  box.onclick = async e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    if (b.dataset.f === 'x') return closeModal();
    const ids = [...box.querySelectorAll('.ogWho input:checked')].map(x => x.value); if (!ids.length) return toast('Scegli a chi darlo', true);
    const q = Math.max(1, Math.min(999, Number($('ogQt').value) || 1)), nonId = $('ogNi').checked;
    b.disabled = true;
    try { await give(item, ids.map(id => S.tokens.find(t => t.id === id)).filter(Boolean), q, nonId); closeModal(); } catch (er) { b.disabled = false; toast(errMsg(er), true); }
  };
}
// l'oggetto come lo vedrà il giocatore
function forPlayer(o, q, nonId, gid) {
  const base = { q, w: o.w || 0, att: false, g: '', gid, nuovo: true };
  if (o.img) { base.img = o.img; base.imgPath = o.imgPath; }   // il file resta del Master: il giocatore non lo cancella (applyPick lo controlla)
  if (o.ik) base.ik = o.ik;
  if (nonId) return Object.assign(base, { n: (o.un && o.un.n) || 'Oggetto sconosciuto', d: (o.un && o.un.d) || '', note: 'Non identificato', cat: o.cat || o.n, nonId: true });
  const it = Object.assign(base, { n: o.n, d: o.d || '', note: o.note || (o.sint ? 'Richiede sintonia' : ''), cat: o.cat || o.n });
  if (o.rar) it.rar = o.rar;
  if (o.mag) it.mag = 1;
  if (o.sint) it.sint = true;
  return it;
}
async function give(o, toks, q, nonId) {
  // prima si segna la consegna nel Compendio, poi parte l'oggetto (così l'elenco del Master è sempre completo)
  const cons = (o.cons || []).slice(), sends = toks.map(t => {
    const gid = newId(), char = t.char && t.char.u ? { u: t.char.u, c: t.char.c } : null;
    cons.push({ tok: t.id, nome: t.name, owner: t.owner, char, gid, q, nonId: !!nonId, at: Date.now() });
    return [gid, { to: t.owner, tok: t.id, char, kind: 'dai', gid, item: forPlayer(o, q, nonId, gid), by: S.user.uid, at: serverTimestamp() }];
  });
  await updateDoc(oref(o.id), { cons });
  for (const [gid, d] of sends) await setDoc(doc(db, 'tables', tid, 'doni', gid), d);
  toast('«' + o.n + '» dato a ' + toks.map(t => t.name).join(', ') + (nonId ? ' (non identificato)' : ''));
}
async function identify(o, i) {
  const c = (o.cons || [])[i]; if (!c) return;
  const it = forPlayer(o, c.q, false, c.gid); delete it.q; delete it.g; delete it.att;
  try {
    const cons = o.cons.slice(); cons[i] = Object.assign({}, c, { nonId: false });
    await updateDoc(oref(o.id), { cons });
    await setDoc(doc(db, 'tables', tid, 'doni', newId()), { to: c.owner, tok: c.tok, char: c.char || null, kind: 'id', gid: c.gid, item: it, by: S.user.uid, at: serverTimestamp() });
    toast(c.nome + ' ha identificato «' + o.n + '»');
  } catch (er) { toast(errMsg(er), true); }
}

/* ---------- clic ---------- */
$('ogUi').addEventListener('click', async e => {
  const b = e.target.closest('[data-og]'); if (!b) return;
  const [k, a, c] = b.dataset.og.split(':'), o = C.list.find(x => x.id === a);
  if (k === 'new') return openForm({ n: '', w: 0 });
  if (k === 'srd') return openSrd();
  if (k === 'sel') { C.sel = C.sel === a ? null : a; return render(); }
  if (!o) return;
  if (k === 'give') return openGive(o);
  if (k === 'edit') return openForm(o);
  if (k === 'ident') return identify(o, Number(c));
  if (k === 'del') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Elimina davvero'; return; }
    try { await deleteDoc(oref(o.id)); C.sel = null; toast('Oggetto eliminato dal Compendio (chi l\'ha già ricevuto lo tiene)'); } catch (er) { toast(errMsg(er), true); }
  }
});
// dal menu della pedina (tasto destro su un giocatore): «Dai un oggetto…»
hooks.giveTo = id => { if (!isGm()) return; const t = S.tokens.find(x => x.id === id); if (t) openGive(null, t); };
