// Pagina Amministrazione (solo per l'amministratore, attivita.js → ADMIN; le regole di Firestore rifiutano gli altri):
// chi è in linea adesso e dove, gli iscritti con l'ultima volta che hanno usato l'app, i tavoli. Solo da guardare.
import { ic } from './icone.js';
import { auth, db, onAuthStateChanged, collection, getDocs, onSnapshot } from './firebase.js';
import { isAdmin, segnala } from './attivita.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ms = v => (v && v.toMillis ? v.toMillis() : typeof v === 'number' ? v : 0);
const ONLINE = 3 * 60000, DAY = 86400000;
const A = { att: {}, users: [], tables: [], err: [], sort: { u: ['last', -1], t: ['last', -1] } };
document.querySelectorAll('.ic[data-ic]').forEach(el => { el.outerHTML = ic(el.dataset.ic); });

function quando(t) {
  if (!t) return '<span class="muted">mai</span>';
  const d = Date.now() - t;
  if (d < ONLINE) return '<b class="adOn">adesso</b>';
  if (d < 3600000) return Math.round(d / 60000) + ' min fa';
  if (d < DAY) return Math.round(d / 3600000) + ' ore fa';
  if (d < 30 * DAY) return Math.round(d / DAY) + (Math.round(d / DAY) === 1 ? ' giorno fa' : ' giorni fa');
  return new Date(t).toLocaleDateString('it-IT');
}
const durata = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const data = t => (t ? new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dove = a => (a.where === 'tavolo' ? 'al tavolo «' + esc(a.tname || '?') + '»' : a.where === 'personaggio' ? 'nella scheda di un personaggio' : a.where === 'admin' ? 'in Amministrazione' : 'nella home');

onAuthStateChanged(auth, async u => {
  if (!u) { location.replace('index.html'); return; }
  if (!isAdmin(u)) { $('adLoad').hidden = true; $('adNo').hidden = false; return; }
  segnala(u, { name: u.displayName || 'Amministratore', where: 'admin' });
  try {
    onSnapshot(collection(db, 'attivita'), qs => { A.att = {}; qs.docs.forEach(d => { A.att[d.id] = d.data(); }); draw(); }, e => { A.err.push('chi è in linea: ' + e.message); draw(); });
    await load();
    $('adLoad').hidden = true; $('adUi').hidden = false; draw();
    setInterval(draw, 30000);                          // «adesso / 2 min fa» si aggiorna da solo
  } catch (e) { $('adLoad').textContent = 'Non riesco a leggere i dati: ' + e.message; }
});

async function load() {
  // ogni elenco per conto suo: se uno non si legge, gli altri si vedono lo stesso (e si sa quale manca)
  const prova = (nome, p) => p.catch(e => { A.err.push(nome + ': ' + e.message); return { docs: [] }; });
  const [us, ts] = await Promise.all([prova('iscritti', getDocs(collection(db, 'users'))), prova('tavoli', getDocs(collection(db, 'tables')))]);
  A.users = await Promise.all(us.docs.map(async d => {
    const tt = await getDocs(collection(db, 'users', d.id, 'tables')).catch(() => null);
    const tab = tt ? tt.docs.map(x => x.data()) : [];
    return { id: d.id, name: d.data().name, created: ms(d.data().createdAt), nt: tab.length, ngm: tab.filter(x => x.role === 'gm').length };
  }));
  A.tables = await Promise.all(ts.docs.map(async d => {
    const t = d.data(), [mm, pr] = await Promise.all([getDocs(collection(db, 'tables', d.id, 'members')).catch(() => null), getDocs(collection(db, 'tables', d.id, 'presence')).catch(() => null)]);
    const mem = mm ? mm.docs.map(x => Object.assign({ id: x.id }, x.data())) : [], gm = mem.find(x => x.role === 'gm');
    const last = pr ? Math.max(0, ...pr.docs.map(x => x.data().ts || 0)) : 0;
    return { id: d.id, name: t.name, created: ms(t.createdAt), gm: gm ? gm.name : '?', np: mem.filter(x => x.role !== 'gm').length, last };
  }));
}

function tabella(id, cols, rows, key) {
  const [sk, dir] = A.sort[key];
  rows = rows.slice().sort((a, b) => { const x = a[sk], y = b[sk]; return (typeof x === 'string' ? String(x).localeCompare(y) : (x || 0) - (y || 0)) * dir; });
  $(id).innerHTML = '<div class="adTab"><table><thead><tr>' + cols.map(([k, t]) => '<th data-sort="' + key + ':' + k + '"' + (k === sk ? ' class="on"' : '') + '>' + t + (k === sk ? (dir > 0 ? ' ▲' : ' ▼') : '') + '</th>').join('') + '</tr></thead><tbody>'
    + (rows.length ? rows.map(r => '<tr>' + cols.map(([k, , f]) => '<td>' + (f ? f(r) : esc(r[k])) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + cols.length + '" class="muted">Nessuno</td></tr>')
    + '</tbody></table></div>';
}
document.addEventListener('click', e => {
  const th = e.target.closest('th[data-sort]'); if (!th) return;
  const [key, k] = th.dataset.sort.split(':'), cur = A.sort[key];
  A.sort[key] = [k, cur[0] === k ? -cur[1] : (k === 'name' || k === 'gm' ? 1 : -1)]; draw();
});

function draw() {
  if ($('adUi').hidden) return;
  const now = Date.now(), att = A.att, last = id => ms((att[id] || {}).at);
  const online = Object.entries(att).filter(([, a]) => now - ms(a.at) < ONLINE);
  const attivi = d => Object.values(att).filter(a => now - ms(a.at) < d).length;
  $('adErr').hidden = !A.err.length; $('adErr').textContent = 'Non riesco a leggere: ' + [...new Set(A.err)].join(' · ');
  $('adNums').innerHTML = [['In linea adesso', online.length], ['Attivi 24 ore', attivi(DAY)], ['Attivi 7 giorni', attivi(7 * DAY)], ['Attivi 30 giorni', attivi(30 * DAY)], ['Iscritti', A.users.length], ['Tavoli', A.tables.length]]
    .map(([t, n]) => '<div class="adNum"><b>' + n + '</b><span>' + t + '</span></div>').join('');
  $('adOnline').innerHTML = online.length
    ? '<ul class="adList">' + online.sort((a, b) => ms(b[1].since) - ms(a[1].since)).map(([, a]) => '<li><span class="adDot"></span><b>' + esc(a.name) + '</b> ' + dove(a)
      + ' <span class="muted">· ' + (a.dev === 'telefono' ? 'telefono' : 'computer') + ' · collegato da ' + durata(ms(a.since)) + (a.ver ? ' · v ' + esc(a.ver) : '') + '</span></li>').join('') + '</ul>'
    : '<p class="muted">Nessuno in questo momento.</p>';
  A.users.forEach(u => { u.last = last(u.id); u.dov = att[u.id] ? dove(att[u.id]) : ''; });
  tabella('adUsers', [['name', 'Nome'], ['created', 'Iscritto il', r => data(r.created)], ['last', 'Ultima volta', r => quando(r.last) + (r.last && now - r.last < 7 * DAY ? ' <span class="muted small">' + r.dov + '</span>' : '')], ['nt', 'Tavoli'], ['ngm', 'Da Master']], A.users, 'u');
  tabella('adTables', [['name', 'Nome'], ['gm', 'Master'], ['np', 'Giocatori'], ['created', 'Creato il', r => data(r.created)], ['last', 'Ultima partita', r => quando(r.last)]], A.tables, 't');
}
