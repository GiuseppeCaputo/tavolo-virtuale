// Finte Cloud Functions per le prove: eseguono nel browser lo STESSO codice di controllo del server
// (functions/controlli.js) su un adattatore che imita firebase-admin sopra il Firestore finto.
import { tira, muovi, attacca } from '/functions/controlli.js';
import { getDoc, setDoc, updateDoc, getDocs, doc, collection, writeBatch } from './firebase-firestore.js';
const adm = {
  doc: p => { const r = doc(null, p); return {
    get: async () => { const s = await getDoc(r); return { exists: s.exists(), data: () => s.data() }; },
    update: o => updateDoc(r, o), set: o => setDoc(r, o), _r: r }; },
  batch: () => { const b = writeBatch(); return { update: (d, o) => b.update(d._r, o), commit: () => b.commit() }; },
  collection: c => ({
    get: async () => ({ docs: (await getDocs(collection(null, c))).docs.map(s => ({ id: s.id, data: () => s.data() })) }),
    doc: () => { const r = doc(collection(null, c)); return { id: r.id, set: o => setDoc(r, o) }; } }),
};
// window.__dado: le prove possono truccare i dadi (sempre quel numero, al massimo le facce del dado)
const rnd = n => { if (window.__dado) return Math.min(n, window.__dado); const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + (a[0] % n); };
const IMPL = { tira: (uid, d) => tira(adm, uid, d, rnd), muovi: (uid, d) => muovi(adm, uid, d), attacca: (uid, d) => attacca(adm, uid, d, rnd) };
export function getFunctions() { return {}; }
export function connectFunctionsEmulator() {}
export function httpsCallable(f, name) {
  return async data => {
    await new Promise(r => setTimeout(r, 300));                 // come una vera chiamata in rete
    try { return { data: await IMPL[name](sessionStorage.getItem('fakeCur'), JSON.parse(JSON.stringify(data))) }; }
    catch (e) { const er = new Error(e.message); er.code = 'functions/' + e.code; throw er; }
  };
}
