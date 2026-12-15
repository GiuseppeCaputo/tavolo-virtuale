// Funzioni del server del Tavolo virtuale (Cloud Functions, 2ª generazione).
// Si pubblicano con:  firebase deploy --only functions
import { onCall, HttpsError } from 'firebase-functions/https';
import { setGlobalOptions } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { randomInt } from 'node:crypto';
import { tira as tiraImpl, muovi as muoviImpl, attacca as attaccaImpl, Errore } from './controlli.js';

initializeApp();
const db = getFirestore();
// Europa, e al massimo 10 copie attive: un limite di sicurezza contro un uso anomalo (e la spesa)
setGlobalOptions({ region: 'europe-west1', maxInstances: 10, memory: '256MiB' });

const rnd = n => randomInt(1, n + 1);          // casualità crittografica del server
const wrap = fn => async req => {
  try { return await fn(req.auth && req.auth.uid, req.data); }
  catch (e) {
    if (e instanceof Errore) throw new HttpsError(e.code, e.message);
    console.error(e);
    throw new HttpsError('internal', 'Errore del server');
  }
};

export const tira = onCall(wrap((uid, data) => tiraImpl(db, uid, data, rnd)));
export const muovi = onCall(wrap((uid, data) => muoviImpl(db, uid, data)));
export const attacca = onCall(wrap((uid, data) => attaccaImpl(db, uid, data, rnd)));
