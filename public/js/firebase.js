// Collegamento a Firebase (Authentication + Firestore + Storage + Functions).
// La configurazione è pubblica per natura: la sicurezza dei dati la fanno le regole (firestore.rules).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, updateProfile, signOut, GoogleAuthProvider, signInWithPopup,
  signInWithRedirect, getRedirectResult,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocFromCache, setDoc, updateDoc, deleteDoc, onSnapshot,
  writeBatch, serverTimestamp, getDocs, query, orderBy, limit, where, deleteField, arrayUnion, runTransaction,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {
  getStorage, connectStorageEmulator, ref as storageRef, uploadBytes, getDownloadURL, deleteObject,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDrF48duhN6-1g8nfTyjDmRpUlCqz51NYc',
  authDomain: 'tavolo-virtuale.firebaseapp.com',
  projectId: 'tavolo-virtuale',
  storageBucket: 'tavolo-virtuale.firebasestorage.app',
  messagingSenderId: '179437721316',
  appId: '1:179437721316:web:74d9e8e3f47f8ec1f13ef1',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'it';                       // email di verifica e reset in italiano
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'europe-west1');   // stessa regione delle funzioni (functions/index.js)

// In locale (prove sul proprio PC con gli emulatori di Firebase) non si toccano i dati veri
if (['localhost', '127.0.0.1'].includes(location.hostname) && !new URLSearchParams(location.search).has('prod')) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

// Chiama una funzione del server (functions/index.js) e restituisce la sua risposta.
// In caso di errore il messaggio è già in italiano, scritto dal server.
const callables = {};
export async function chiama(nome, dati) {
  const f = callables[nome] || (callables[nome] = httpsCallable(functions, nome));
  try { return (await f(dati)).data; }
  catch (e) {
    const msg = e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Il server non risponde: riprova tra poco';
    const er = new Error(msg); er.code = e && e.code; throw er;
  }
}

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  sendEmailVerification, updateProfile, signOut, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  doc, collection, getDoc, getDocFromCache, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, serverTimestamp, getDocs,
  query, orderBy, limit, where, deleteField, arrayUnion, runTransaction, storageRef, uploadBytes, getDownloadURL, deleteObject,
};
