// Finto Firestore per le prove (dati in localStorage, ascoltatori che si aggiornano)
const load = () => JSON.parse(localStorage.getItem('fakeDb') || '{}');
let DB = load(); const subs = new Set();
const persist = () => { localStorage.setItem('fakeDb', JSON.stringify(DB)); subs.forEach(s => s()); };
window.addEventListener('storage', e => { if (e.key === 'fakeDb') { DB = load(); subs.forEach(s => s()); } });
export function getFirestore(){ return {}; }
export function connectFirestoreEmulator(){}
const join = (...p) => p.filter(Boolean).join('/');
export function collection(db, ...p){ return { type:'col', path: join(...p) }; }
export function doc(a, ...p){
  if (a && a.type === 'col' && !p.length) return { type:'doc', path: a.path + '/' + Math.random().toString(36).slice(2, 12), get id(){ return this.path.split('/').pop(); } };
  const path = a && a.type === 'col' ? join(a.path, ...p) : join(...p);
  return { type:'doc', path, get id(){ return path.split('/').pop(); } };
}
const snapDoc = path => ({ id: path.split('/').pop(), ref: { type:'doc', path }, exists: () => path in DB, data: () => DB[path] && JSON.parse(JSON.stringify(DB[path])) });
const childrenOf = col => Object.keys(DB).filter(k => k.startsWith(col + '/') && k.slice(col.length + 1).indexOf('/') < 0);
const snapCol = (col, q) => { let docs = childrenOf(col).map(snapDoc); if (q && q.wh) docs = docs.filter(d => { const v = d.data()[q.wh[0]]; return q.wh[1] === 'in' ? q.wh[2].includes(v) : q.wh[1] === 'array-contains' ? Array.isArray(v) && v.includes(q.wh[2]) : v === q.wh[2]; });
  if (q && q.ob) docs.sort((a, b) => (a.data()[q.ob] - b.data()[q.ob]) * (q.dir === 'desc' ? -1 : 1));
  if (q && q.lim) docs = docs.slice(0, q.lim);
  return { empty: !docs.length, docs }; };
export function query(c, ...cons){ const q = { type:'col', path: c.path }; cons.forEach(f => Object.assign(q, f)); return q; }
export const orderBy = (f, dir) => ({ ob: f, dir: dir || 'asc' });
export const limit = n => ({ lim: n });
export const where = (f, op, v) => ({ wh: [f, op, v] });
export const serverTimestamp = () => Date.now();
export const deleteField = () => ({ __del: true });
export const arrayUnion = (...v) => ({ __union: v });
export async function getDoc(r){ if (globalThis.__lat) await new Promise(res => setTimeout(res, globalThis.__lat)); return snapDoc(r.path); }   // __lat: ritardo di rete simulato
export const getDocFromCache = getDoc;
export async function getDocs(c){ return snapCol(c.path); }
const unions = (cur, d) => { const out = {}; for (const k in d) { const v = d[k]; out[k] = v && v.__union ? (Array.isArray(cur && cur[k]) ? cur[k] : []).concat(v.__union.filter(x => !(cur && Array.isArray(cur[k]) && cur[k].includes(x)))) : v; } return out; };
export async function setDoc(r, d, o){ DB[r.path] = o && o.merge ? Object.assign({}, DB[r.path], JSON.parse(JSON.stringify(unions(DB[r.path], d)))) : JSON.parse(JSON.stringify(unions(null, d))); persist(); }
const applyUpd = (o, d) => { for (const k in d) { if (d[k] && d[k].__del) { delete o[k]; continue; } if (d[k] && d[k].__union) { const a = Array.isArray(o[k]) ? o[k] : []; o[k] = a.concat(d[k].__union.filter(x => !a.includes(x))); continue; } const v = JSON.parse(JSON.stringify(d[k])); if (k.includes('.')) { const ps = k.split('.'); let c = o; ps.slice(0, -1).forEach(p => { c[p] = c[p] && typeof c[p] === 'object' ? c[p] : {}; c = c[p]; }); c[ps[ps.length - 1]] = v; } else o[k] = v; } };
export async function updateDoc(r, d){ if (!(r.path in DB)) throw { code:'not-found', message:'not found' }; applyUpd(DB[r.path], d); persist(); }
export async function deleteDoc(r){ delete DB[r.path]; persist(); }
// transazione: qui basta eseguire in ordine (un solo browser alla volta scrive lo stesso documento)
export async function runTransaction(db, fn){ const tx = { get: getDoc, set(r, d, o){ setDoc(r, d, o); return tx; }, update(r, d){ updateDoc(r, d); return tx; }, delete(r){ deleteDoc(r); return tx; } }; return fn(tx); }
export function writeBatch(){ const ops = []; return {
  set(r, d, o){ ops.push(() => { DB[r.path] = o && o.merge ? Object.assign({}, DB[r.path], d) : Object.assign({}, d); }); },
  update(r, d){ ops.push(() => { if (!(r.path in DB)) throw { code:'not-found' }; applyUpd(DB[r.path], d); }); },
  delete(r){ ops.push(() => { delete DB[r.path]; }); },
  async commit(){ ops.forEach(f => f()); persist(); } }; }
// conteggi per le misure (strumenti/misure): ascolti aperti e documenti letti alla prima risposta di ciascuno
// (su Firestore vero ogni documento della prima risposta è una lettura pagata)
const ST = globalThis.__fs = { ascolti: 0, letture: 0, perRaccolta: {} };
export function onSnapshot(r, cb){
  let last = null, first = true; ST.ascolti++;
  const run = () => { const s = r.type === 'doc' ? snapDoc(r.path) : snapCol(r.path, r); const k = JSON.stringify(r.type === 'doc' ? [s.exists(), s.data()] : s.docs.map(d => [d.id, d.data()]));
    if (first) { first = false; const n = r.type === 'doc' ? 1 : Math.max(1, s.docs.length), c = r.path.split('/').filter((_, i) => i % 2 === 0).pop(); ST.letture += n; ST.perRaccolta[c] = (ST.perRaccolta[c] || 0) + n; }
    if (k !== last) { last = k; cb(s); } };
  subs.add(run); setTimeout(run); return () => subs.delete(run);
}
