// Finto Firebase Auth per le prove (utenti in localStorage)
const LS = () => JSON.parse(localStorage.getItem('fakeUsers') || '{}');
const save = u => localStorage.setItem('fakeUsers', JSON.stringify(u));
let listeners = [], current = null;
const auth = { languageCode:'', get currentUser(){ return current; } };
function setUser(u){ current = u; if (u) sessionStorage.setItem('fakeCur', u.uid); else sessionStorage.removeItem('fakeCur'); setTimeout(()=>listeners.forEach(f=>f(u))); }
const mk = r => ({ uid:r.uid, email:r.email, displayName:r.displayName||null });
export function getAuth(){ const id=sessionStorage.getItem('fakeCur'); const r=id && Object.values(LS()).find(x=>x.uid===id); if(r) current=mk(r); return auth; }
export function connectAuthEmulator(){}
export function onAuthStateChanged(a,f){ listeners.push(f); setTimeout(()=>f(current)); return ()=>{}; }
export async function createUserWithEmailAndPassword(a,email,pass){ const u=LS(); if(u[email]) throw {code:'auth/email-already-in-use'}; if(pass.length<6) throw {code:'auth/weak-password'}; u[email]={uid:'u'+Math.random().toString(36).slice(2,8),email,pass}; save(u); const user=mk(u[email]); setUser(user); return {user}; }
export async function signInWithEmailAndPassword(a,email,pass){ const r=LS()[email]; if(!r||r.pass!==pass) throw {code:'auth/invalid-credential'}; setUser(mk(r)); return {user:current}; }
export async function updateProfile(user,p){ const u=LS(); const r=Object.values(u).find(x=>x.uid===user.uid); r.displayName=p.displayName; save(u); user.displayName=p.displayName; }
export async function sendEmailVerification(){ window.__verif=(window.__verif||0)+1; }
export async function sendPasswordResetEmail(a,e){ window.__reset=e; }
export async function signOut(){ setUser(null); }
export class GoogleAuthProvider{}
export async function signInWithPopup(){ const u=LS(); const email='google.user@gmail.com'; if(!u[email]){u[email]={uid:'ug'+Math.random().toString(36).slice(2,6),email,pass:'x',displayName:'Utente Google'};save(u);} setUser(mk(u[email])); }
export async function signInWithRedirect(){}
export async function getRedirectResult(){ return null; }
