// Finto Storage: i file diventano data URL salvati in localStorage
export function getStorage(){ return {}; }
export function connectStorageEmulator(){}
export function ref(st, path){ return { path }; }
export async function uploadBytes(r, blob){ const url = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }); const m = JSON.parse(localStorage.getItem('fakeSt') || '{}'); m[r.path] = url; localStorage.setItem('fakeSt', JSON.stringify(m)); window.__uploads = (window.__uploads || 0) + 1; }
export async function getDownloadURL(r){ return JSON.parse(localStorage.getItem('fakeSt') || '{}')[r.path]; }
export async function deleteObject(r){ const m = JSON.parse(localStorage.getItem('fakeSt') || '{}'); delete m[r.path]; localStorage.setItem('fakeSt', JSON.stringify(m)); window.__deleted = (window.__deleted || 0) + 1; }
