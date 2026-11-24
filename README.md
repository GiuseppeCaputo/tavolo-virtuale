# Tavolo virtuale

Tavolo da gioco di ruolo online: account, tavoli con Master e giocatori, inviti tramite link.
(Passo 1 di 5: la mappa condivisa arriverà nel passo 2.)

## Struttura

```
public/            la pagina pubblicata su Firebase Hosting
  index.html
  style.css
  js/firebase.js   collegamento a Firebase (configurazione pubblica)
  js/app.js        account, "I miei tavoli", inviti
firestore.rules    regole di sicurezza del database (chi può leggere/scrivere cosa)
firebase.json      configurazione di Firebase (hosting, regole, emulatori)
.firebaserc        progetto Firebase collegato: tavolo-virtuale
```

## Dati nel database (Firestore)

| Percorso | Contenuto | Chi lo vede |
|---|---|---|
| `users/{uid}` | nome visibile agli altri | solo l'utente |
| `users/{uid}/tables/{id}` | elenco "I miei tavoli" (nome, ruolo) | solo l'utente |
| `tables/{id}` | nome del tavolo, proprietario, codice invito | membri del tavolo |
| `tables/{id}/members/{uid}` | ruolo (gm / player) e nome | membri del tavolo |
| `invites/{codice}` | tavolo a cui porta, attivo sì/no | chi conosce il codice (registrato) |

## Pubblicare (dal proprio PC, Windows)

1. Installare **Node.js LTS** da https://nodejs.org (avanti, avanti, fine).
2. Aprire **PowerShell** e installare gli strumenti di Firebase (una volta sola):
   ```
   npm install -g firebase-tools
   firebase login
   ```
3. Entrare nella cartella del progetto e pubblicare:
   ```
   cd "C:\percorso\della\cartella\tavolo-virtuale"
   firebase deploy --only firestore:rules,hosting
   ```
4. L'indirizzo dell'app è **https://tavolo-virtuale.web.app**

> Se PowerShell dice che l'esecuzione degli script è disabilitata:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e poi rispondere `S`.

## Prove in locale (facoltative, senza toccare i dati veri)

```
firebase emulators:start
```
e aprire http://localhost:5000 — in locale la pagina usa gli emulatori (serve Java installato).
Per provare in locale con i dati veri: http://localhost:5000/?prod

## Sicurezza

- La configurazione in `js/firebase.js` è pubblica per natura: la protezione la fanno le regole.
- Non caricare mai su GitHub chiavi private o file "account di servizio" (sono esclusi in `.gitignore`).
