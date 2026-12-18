// Tavolo virtuale – passo 1: account, "I miei tavoli", inviti.
import { ic } from './icone.js';
import {
  auth, db, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  sendEmailVerification, updateProfile, signOut, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  doc, collection, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, serverTimestamp, getDocs,
  storage, storageRef, deleteObject,
} from './firebase.js';
import { bindThemeButton } from './tema.js';
import { segnala, fermaSegnale, isAdmin } from './attivita.js';
import { blankSheet } from './gioco/regole.js';

const $ = id => document.getElementById(id);
bindThemeButton($('themeBtn'));
let user = null, profile = null;
let unsubs = [];                       // ascoltatori attivi della vista corrente
const stopAll = () => { unsubs.forEach(u => u()); unsubs = []; };

/* ---------- utilità ---------- */
function toast(msg, err) {
  const t = $('toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 3200);
}
function show(view) {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== view);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function randomCode(n = 12) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, x => abc[x % abc.length]).join('');
}
function confirmInline(btn, text = 'Sicuro?') {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 2500);
  return false;
}
const ERR = {
  'auth/invalid-credential': 'Email o password non corrette',
  'auth/wrong-password': 'Email o password non corrette',
  'auth/user-not-found': 'Email o password non corrette',
  'auth/invalid-email': 'Indirizzo email non valido',
  'auth/email-already-in-use': 'Esiste già un account con questa email: prova ad accedere',
  'auth/weak-password': 'Password troppo debole: almeno 6 caratteri',
  'auth/too-many-requests': 'Troppi tentativi: riprova tra qualche minuto',
  'auth/popup-closed-by-user': 'Accesso con Google annullato',
  'auth/cancelled-popup-request': 'Accesso con Google annullato',
  'auth/network-request-failed': 'Problema di connessione: controlla internet',
  'auth/account-exists-with-different-credential': 'Questa email è già registrata con un altro metodo di accesso',
  'permission-denied': 'Operazione non permessa',
};
const errMsg = e => ERR[e && e.code] || (e && e.message) || 'Errore';
const invitoParam = () => new URLSearchParams(location.search).get('invito');

/* ---------- ACCESSO ---------- */
let authMode = 'login';
document.querySelectorAll('[data-auth]').forEach(b => b.onclick = () => {
  authMode = b.dataset.auth;
  document.querySelectorAll('[data-auth]').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.regOnly').forEach(x => x.hidden = authMode !== 'register');
  $('aName').required = $('aPass2').required = authMode === 'register';
  $('aPass').autocomplete = authMode === 'register' ? 'new-password' : 'current-password';
  $('authSubmit').textContent = authMode === 'register' ? 'Crea l\'account' : 'Accedi';
});
$('authForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('aEmail').value.trim(), pass = $('aPass').value;
  $('authSubmit').disabled = true;
  try {
    if (authMode === 'register') {
      const name = $('aName').value.trim();
      if (!name) throw { message: 'Scrivi il nome che vedranno gli altri' };
      if (pass !== $('aPass2').value) throw { message: 'Le due password non coincidono' };
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      await ensureProfile(cred.user, name);
      sendEmailVerification(cred.user).catch(() => {});
      toast('Account creato! Ti abbiamo mandato un\'email per confermare l\'indirizzo');
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (er) { toast(errMsg(er), true); }
  $('authSubmit').disabled = false;
};
$('forgotBtn').onclick = async () => {
  const email = $('aEmail').value.trim();
  if (!email) return toast('Scrivi prima la tua email nel campo qui sopra', true);
  try { await sendPasswordResetEmail(auth, email); toast('Se l\'email è registrata, ti abbiamo mandato il link per una nuova password'); }
  catch (er) { toast(errMsg(er), true); }
};
$('googleBtn').onclick = async () => {
  const provider = new GoogleAuthProvider();
  try { await signInWithPopup(auth, provider); }
  catch (er) {
    if (er.code === 'auth/popup-blocked') return signInWithRedirect(auth, provider);   // finestre bloccate: si passa dalla pagina di Google
    toast(errMsg(er), true);
  }
};
getRedirectResult(auth).catch(er => toast(errMsg(er), true));
$('logoutBtn').onclick = () => signOut(auth);

// Profilo pubblico minimo: solo il nome che vedono gli altri
async function ensureProfile(u, nameHint) {
  const ref = doc(db, 'users', u.uid), snap = await getDoc(ref);
  if (snap.exists()) { profile = snap.data(); return profile; }
  const name = (nameHint || u.displayName || (u.email || 'Giocatore').split('@')[0]).slice(0, 40);
  profile = { name, createdAt: serverTimestamp() };
  await setDoc(ref, profile);
  return profile;
}
$('editNameBtn').onclick = async () => {
  const n = (prompt('Il nome che vedranno gli altri giocatori:', profile?.name || '') || '').trim().slice(0, 40);
  if (!n || n === profile?.name) return;
  try {
    await updateDoc(doc(db, 'users', user.uid), { name: n });
    await updateProfile(user, { displayName: n });
    profile.name = n; $('userName').textContent = n;
    // aggiorna il nome anche nei tavoli in cui gioco
    const mine = await getDocs(collection(db, 'users', user.uid, 'tables'));
    await Promise.all(mine.docs.map(d => updateDoc(doc(db, 'tables', d.id, 'members', user.uid), { name: n }).catch(() => {})));
    toast('Nome aggiornato');
  } catch (er) { toast(errMsg(er), true); }
};

onAuthStateChanged(auth, async u => {
  stopAll();
  user = u;
  $('userBox').hidden = !u;
  if (!u) {
    profile = null; fermaSegnale();
    const inv = invitoParam();
    $('inviteHint').hidden = !inv;
    $('inviteHint').textContent = 'Sei stato invitato a un tavolo: accedi o registrati per unirti.';
    return show('vAuth');
  }
  try { await ensureProfile(u); } catch (er) { toast(errMsg(er), true); }
  $('userName').textContent = profile?.name || u.email;
  $('adminLink').hidden = !isAdmin(u);                              // solo per lo sviluppatore
  segnala(u, { name: profile?.name || u.displayName, where: 'home' });
  route();
});

/* ---------- NAVIGAZIONE ---------- */
window.addEventListener('hashchange', () => { if (user) route(); });
function route() {
  stopAll();
  const m = location.hash.match(/^#\/t\/([\w-]+)/);
  if (m) openTable(m[1]); else openTables();
}
$('backBtn').onclick = () => { location.hash = ''; };

/* ---------- I MIEI TAVOLI ---------- */
function openTables() {
  show('vTables');
  showInvite();
  unsubs.push(onSnapshot(collection(db, 'users', user.uid, 'tables'), snap => {
    const box = $('tableList');
    if (snap.empty) { box.innerHTML = '<p class="muted">Non hai ancora tavoli: creane uno qui sotto, oppure incolla il link di invito di un amico in «Unisciti a un tavolo».</p>'; return; }
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name));
    box.innerHTML = rows.map(t => '<div class="item click" data-id="' + esc(t.id) + '"><span>' + ic(t.role === 'gm' ? 'master' : 'dadi') + '</span>' +
      '<span class="grow">' + esc(t.name) + '</span><span class="badge ' + (t.role === 'gm' ? '' : 'player') + '">' + (t.role === 'gm' ? 'Master' : 'Giocatore') + '</span></div>').join('');
    tableNames = Object.fromEntries(rows.map(t => [t.id, t.name]));
    box.querySelectorAll('.item').forEach(el => el.onclick = () => { location.hash = '#/t/' + el.dataset.id; });
    drawChars();
  }, er => toast(errMsg(er), true)));
  unsubs.push(onSnapshot(collection(db, 'users', user.uid, 'chars'), snap => {
    chars = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || '')));
    drawChars();
  }, er => toast(errMsg(er), true)));
}

/* ---------- I MIEI PERSONAGGI (users/{uid}/chars/{id}: scheda intera, ritratto e ritaglio per la pedina) ---------- */
let chars = null, tableNames = {};
function drawChars() {
  const box = $('charList'); if (!box || !chars) return;
  if (!chars.length) { box.innerHTML = '<p class="muted">Nessun personaggio: creane uno qui sotto, compila la scheda e carica la sua immagine.</p>'; return; }
  box.innerHTML = chars.map(c => {
    const cl = (c.classes || []).filter(x => x.n).map(x => x.n + ' ' + (x.lv || 1)).join(' / ');
    const where = c.table ? (tableNames[c.table] ? 'al tavolo ' + tableNames[c.table] : 'in un tavolo') : '';
    return '<div class="item click charRow" data-id="' + esc(c.id) + '"><span class="charPic"' + (c.tokImg ? ' style="background-image:url(&quot;' + esc(c.tokImg) + '&quot;)"' : '') + '></span>' +
      '<span class="grow"><b>' + esc(c.nome || 'Senza nome') + '</b><br><span class="muted small">' + esc([c.specie, cl, where].filter(Boolean).join(' · ')) + '</span></span>' +
      '<button class="btn small" data-dup="' + esc(c.id) + '">Duplica</button><button class="btn small danger" data-del="' + esc(c.id) + '">Elimina</button></div>';
  }).join('');
  box.querySelectorAll('.charRow').forEach(el => el.onclick = e => { if (!e.target.closest('button')) location.href = 'personaggio.html?c=' + encodeURIComponent(el.dataset.id); });
  box.querySelectorAll('[data-dup]').forEach(b => b.onclick = async () => {
    const c = chars.find(x => x.id === b.dataset.dup); if (!c) return;
    const copy = { ...c }; delete copy.id;
    try {
      await setDoc(doc(collection(db, 'users', user.uid, 'chars')), Object.assign(copy, { nome: (String(c.nome || 'Personaggio') + ' (copia)').slice(0, 40), table: '', ts: Date.now() }));
      toast('Copia creata');
    } catch (er) { toast(errMsg(er), true); }
  });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirmInline(b, 'Elimino?')) return;
    const c = chars.find(x => x.id === b.dataset.del); if (!c) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'chars', c.id));
      // immagini: si cancellano se nessun altro personaggio (per esempio una copia) le usa
      [c.imgPath, c.tokImgPath].filter(Boolean).forEach(pth => {
        if (pth.startsWith('users/' + user.uid + '/chars/') && !chars.some(x => x.id !== c.id && (x.imgPath === pth || x.tokImgPath === pth))) deleteObject(storageRef(storage, pth)).catch(() => {});
      });
      toast('Personaggio eliminato');
    } catch (er) { toast(errMsg(er), true); }
  });
}
$('newCharForm').onsubmit = async e => {
  e.preventDefault();
  const name = $('newCharName').value.trim().slice(0, 40);
  if (!name) return toast('Dai un nome al personaggio', true);
  try {
    const r = doc(collection(db, 'users', user.uid, 'chars'));
    await setDoc(r, Object.assign(blankSheet(name, user.uid), { table: '', img: '', imgPath: '', tokImg: '', tokImgPath: '', ts: Date.now() }));
    location.href = 'personaggio.html?c=' + encodeURIComponent(r.id) + '&guida=1';   // la scheda nuova parte dalla creazione guidata
  } catch (er) { toast(errMsg(er), true); }
};
$('newTableForm').onsubmit = async e => {
  e.preventDefault();
  const name = $('newTableName').value.trim().slice(0, 60);
  if (!name) return toast('Dai un nome al tavolo', true);
  try {
    const tRef = doc(collection(db, 'tables'));
    const b = writeBatch(db);
    b.set(tRef, { name, ownerUid: user.uid, createdAt: serverTimestamp() });
    b.set(doc(db, 'tables', tRef.id, 'members', user.uid), { role: 'gm', name: profile.name, joinedAt: serverTimestamp() });
    b.set(doc(db, 'users', user.uid, 'tables', tRef.id), { name, role: 'gm' });
    await b.commit();
    $('newTableName').value = '';
    location.hash = '#/t/' + tRef.id;
  } catch (er) { toast(errMsg(er), true); }
};

/* ---------- INVITO (link ?invito=codice, oppure incollato nel campo "Unisciti a un tavolo") ---------- */
$('joinForm').onsubmit = e => {
  e.preventDefault();
  const v = $('joinInput').value.trim();
  if (!v) return toast('Incolla il link di invito che ti ha mandato il Master', true);
  let code = v;
  try { if (/^https?:\/\//i.test(v)) code = new URL(v).searchParams.get('invito') || ''; } catch (er) { code = ''; }
  code = (code || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (code.length < 6) return toast('Questo non sembra un link di invito valido', true);
  $('joinInput').value = '';
  showInvite(code);
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
async function showInvite(fromField) {
  const code = fromField || invitoParam(), card = $('inviteCard');
  card.hidden = true;
  if (!code) return;
  try {
    const snap = await getDoc(doc(db, 'invites', code));
    const inv = snap.exists() ? snap.data() : null;
    if (!inv || !inv.active) {
      card.innerHTML = '<b>Questo link di invito non è più valido.</b> <span class="muted">Chiedi al Master un link nuovo.</span>';
      card.hidden = false; return clearInviteParam();
    }
    const already = await getDoc(doc(db, 'users', user.uid, 'tables', inv.tableId));
    if (already.exists()) { clearInviteParam(); location.hash = '#/t/' + inv.tableId; return; }
    card.innerHTML = '<h2>Sei stato invitato!</h2><p>Tavolo: <b>' + esc(inv.tableName) + '</b></p>' +
      '<div class="row"><button class="btn pri" id="joinBtn">Unisciti come giocatore</button><button class="btn" id="noJoinBtn">No, grazie</button></div>';
    card.hidden = false;
    $('noJoinBtn').onclick = () => { card.hidden = true; clearInviteParam(); };
    $('joinBtn').onclick = async () => {
      try {
        const b = writeBatch(db);
        b.set(doc(db, 'tables', inv.tableId, 'members', user.uid), { role: 'player', name: profile.name, joinedAt: serverTimestamp(), invite: code });
        b.set(doc(db, 'users', user.uid, 'tables', inv.tableId), { name: inv.tableName, role: 'player' });
        await b.commit();
        clearInviteParam();
        toast('Benvenuto al tavolo!');
        location.hash = '#/t/' + inv.tableId;
      } catch (er) { toast(errMsg(er), true); }
    };
  } catch (er) { toast(errMsg(er), true); }
}
function clearInviteParam() { history.replaceState(null, '', location.pathname + location.hash); }

/* ---------- UN TAVOLO ---------- */
function openTable(tid) {
  show('vTable');
  let table = null, members = [], myRole = null;
  const render = () => {
    if (!table) return;
    $('tName').textContent = table.name;
    $('playLink').href = 'gioco.html?t=' + encodeURIComponent(tid);
    $('tRole').innerHTML = myRole === 'gm' ? ic('master') + ' Master' : ic('dadi') + ' Giocatore';
    $('tRole').className = 'badge ' + (myRole === 'gm' ? '' : 'player');
    const gm = myRole === 'gm', owner = table.ownerUid === user.uid;
    $('gmTools').hidden = !gm;
    $('leaveBtn').hidden = gm;
    $('deleteBtn').hidden = !owner;
    if (document.activeElement !== $('renameInput')) $('renameInput').value = table.name;
    // invito
    const ib = $('inviteBox');
    if (gm) {
      if (table.invite) {
        const url = location.origin + location.pathname + '?invito=' + table.invite;
        ib.innerHTML = '<div class="row"><span class="code" id="invUrl"></span><button class="btn pri" id="copyInv">Copia</button></div>' +
          '<div class="row"><button class="btn small" id="newInv">Genera un link nuovo</button><button class="btn small danger" id="stopInv">Disattiva il link</button></div>';
        $('invUrl').textContent = url;
        $('copyInv').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link copiato: incollalo su Discord'), () => toast('Copia non riuscita: selezionalo a mano', true));
        $('newInv').onclick = e => { if (confirmInline(e.currentTarget, 'Il vecchio smetterà di funzionare: sicuro?')) makeInvite(tid, table); };
        $('stopInv').onclick = e => { if (confirmInline(e.currentTarget)) stopInvite(tid, table); };
      } else {
        ib.innerHTML = '<button class="btn pri" id="mkInv">Crea il link di invito</button>';
        $('mkInv').onclick = () => makeInvite(tid, table);
      }
    }
    // membri
    const ml = $('memberList');
    ml.innerHTML = members.sort((a, b) => (a.role === 'gm' ? -1 : 1) - (b.role === 'gm' ? -1 : 1) || a.name.localeCompare(b.name)).map(m =>
      '<div class="item"><span>' + ic(m.role === 'gm' ? 'master' : 'dadi') + '</span><span class="grow">' + esc(m.name) + (m.id === user.uid ? ' <span class="muted">(tu)</span>' : '') + '</span>' +
      '<span class="badge ' + (m.role === 'gm' ? '' : 'player') + '">' + (m.role === 'gm' ? 'Master' : 'Giocatore') + '</span>' +
      (gm && m.role === 'player' ? '<button class="btn small danger" data-kick="' + esc(m.id) + '">Allontana</button>' : '') + '</div>').join('');
    ml.querySelectorAll('[data-kick]').forEach(b => b.onclick = async e => {
      if (!confirmInline(e.currentTarget)) return;
      try { const bb = writeBatch(db); bb.delete(doc(db, 'tables', tid, 'members', b.dataset.kick)); await bb.commit(); toast('Giocatore allontanato'); }
      catch (er) { toast(errMsg(er), true); }
    });
  };
  unsubs.push(onSnapshot(doc(db, 'tables', tid), snap => {
    if (!snap.exists()) return tableGone(tid);
    table = snap.data(); render();
  }, () => tableGone(tid)));
  unsubs.push(onSnapshot(collection(db, 'tables', tid, 'members'), snap => {
    members = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const me = members.find(m => m.id === user.uid);
    if (!me) return tableGone(tid);
    myRole = me.role; render();
  }, () => {}));

  $('renameBtn').onclick = async () => {
    const n = $('renameInput').value.trim().slice(0, 60);
    if (!n || !table || n === table.name) return;
    try {
      await updateDoc(doc(db, 'tables', tid), { name: n });
      await setDoc(doc(db, 'users', user.uid, 'tables', tid), { name: n, role: 'gm' });
      if (table.invite) await updateDoc(doc(db, 'invites', table.invite), { tableName: n }).catch(() => {});
      toast('Tavolo rinominato');
    } catch (er) { toast(errMsg(er), true); }
  };
  $('leaveBtn').onclick = async e => {
    if (!confirmInline(e.currentTarget)) return;
    try {
      const b = writeBatch(db);
      b.delete(doc(db, 'tables', tid, 'members', user.uid));
      b.delete(doc(db, 'users', user.uid, 'tables', tid));
      await b.commit();
      location.hash = '';
    } catch (er) { toast(errMsg(er), true); }
  };
  $('deleteBtn').onclick = async e => {
    if (!confirmInline(e.currentTarget, 'Eliminare per sempre?')) return;
    try {
      // via anche pedine, tiri, segreti del Master, scene (con mappa, muri, oggetti, disegni, nebbia) e immagini di mappe e pedine
      const get = (...p) => getDocs(collection(db, 'tables', tid, ...p)).catch(() => ({ docs: [] }));
      const lists = await Promise.all(['tokens', 'tokenPriv', 'gmTokens', 'sheets', 'rolls', 'gmRolls', 'board', 'walls', 'secretWalls', 'props', 'draws', 'pings', 'gm', 'presence', 'scenes'].map(c => get(c)));
      const scenes = lists[lists.length - 1].docs;
      for (const sc of scenes) for (const c of ['board', 'fog', 'walls', 'secretWalls', 'props', 'draws', 'pings', 'combat', 'combatGm', 'combatReq', 'rulers']) lists.push(await get('scenes', sc.id, c));
      const refs = lists.flatMap(q => q.docs);
      const mapPaths = [...new Set(refs.filter(d => /\/board\/main$/.test(d.ref.path)).map(d => (d.data() || {}).mapPath).filter(Boolean))];
      // immagini delle pedine (tokens e gmTokens hanno imgPath)
      const imgPaths = [...new Set(refs.filter(d => /\/(tokens|gmTokens)\/[^/]+$/.test(d.ref.path)).map(d => (d.data() || {}).imgPath).filter(p => p && p.startsWith('tables/' + tid + '/')))];   // le immagini per tipo del bestiario restano
      // un gruppo di scritture ne contiene al massimo 500: i documenti si cancellano a blocchi
      for (let i = 0; i < refs.length; i += 450) {
        const bb = writeBatch(db); refs.slice(i, i + 450).forEach(d => bb.delete(d.ref)); await bb.commit();
      }
      for (const mp of mapPaths.concat(imgPaths)) await deleteObject(storageRef(storage, mp)).catch(() => {});   // anche le immagini di mappe e pedine
      const b = writeBatch(db);
      members.forEach(m => b.delete(doc(db, 'tables', tid, 'members', m.id)));
      if (table && table.invite) b.delete(doc(db, 'invites', table.invite));
      b.delete(doc(db, 'tables', tid));
      b.delete(doc(db, 'users', user.uid, 'tables', tid));
      stopAll();
      await b.commit();
      toast('Tavolo eliminato');
      location.hash = '';
    } catch (er) { toast(errMsg(er), true); route(); }
  };
}
async function makeInvite(tid, table) {
  try {
    const code = randomCode();
    const b = writeBatch(db);
    if (table.invite) b.update(doc(db, 'invites', table.invite), { active: false });
    b.set(doc(db, 'invites', code), { tableId: tid, tableName: table.name, createdBy: user.uid, createdAt: serverTimestamp(), active: true });
    b.update(doc(db, 'tables', tid), { invite: code });
    await b.commit();
    toast('Link di invito pronto');
  } catch (er) { toast(errMsg(er), true); }
}
async function stopInvite(tid, table) {
  try {
    const b = writeBatch(db);
    b.update(doc(db, 'invites', table.invite), { active: false });
    b.update(doc(db, 'tables', tid), { invite: '' });
    await b.commit();
    toast('Link disattivato: chi lo apre non può più entrare');
  } catch (er) { toast(errMsg(er), true); }
}
// il tavolo è stato eliminato, oppure mi hanno allontanato
async function tableGone(tid) {
  stopAll();
  try { const b = writeBatch(db); b.delete(doc(db, 'users', user.uid, 'tables', tid)); await b.commit(); } catch (er) { /* già tolto */ }
  toast('Questo tavolo non è più disponibile', true);
  location.hash = '';
}
