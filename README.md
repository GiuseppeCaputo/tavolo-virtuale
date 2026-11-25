# Tavolo virtuale

Tavolo da gioco di ruolo online: account, tavoli con Master e giocatori, inviti tramite link,
mappa condivisa con pedine, dadi, muri, porte, oggetti di scena, disegni, aree e ping in tempo reale.

## Struttura

```
public/                  le pagine pubblicate su Firebase Hosting
  index.html             accesso, "I miei tavoli", inviti
  gioco.html             il tavolo da gioco
  css/
    style.css            stile delle pagine account e tavoli
    gioco.css            stile del tavolo da gioco
  js/
    firebase.js          collegamento a Firebase (configurazione pubblica)
    versione.js          numero di versione e avviso «È disponibile un aggiornamento»
    app.js               account, "I miei tavoli", inviti
    gioco/               il tavolo da gioco, un file per argomento
      main.js            avvio: accesso, ruolo, ascolto dei dati su Firestore
      stato.js           dati condivisi, avvisi tra moduli (on/emit), utilità
      camera.js          spostamento della vista, zoom, W A S D
      mappa.js           immagine della mappa, griglia, scheda «Mappa» del Master
      pedine.js          pedine (dati pubblici, riservati e nascosti), trascinamento, elenco, scheda
      barre.js           PF e barre extra con 👁/🙈, opzioni «Mostra / nascondi»
      dadi.js            formule, tiri, storico, riquadro del risultato
      menu.js            menu degli strumenti (Sposta, Muri e porte…)
      muri.js            muri, porte, finestre, porte segrete
      oggetti.js         oggetti di scena (piazzare, spostare, ruotare; ostacoli per i giocatori)
      disegni.js         disegni a mano libera, aree degli incantesimi, gomma, ping
firestore.rules          regole di sicurezza del database
storage.rules            regole di sicurezza delle immagini (mappe)
firebase.json            configurazione di Firebase (hosting senza cache vecchia, regole, emulatori)
public/version.json      versione pubblicata: stesso numero di js/versione.js
.firebaserc              progetto Firebase collegato: tavolo-virtuale
```

Come comunicano i moduli del gioco: `main.js` riceve i dati da Firestore, li mette in `S`
(in `stato.js`) e lancia un avviso, per esempio `emit('pedine')`. Ogni modulo si iscrive agli
avvisi che lo riguardano con `on('pedine', ...)` e ridisegna solo la sua parte.
Per aggiungere una funzione nuova (muri, oggetti, 3D…) si crea un file in `js/gioco/`,
lo si importa in `main.js` e ci si iscrive agli avvisi necessari.

## Dati nel database (Firestore)

| Percorso | Contenuto | Chi lo vede |
|---|---|---|
| `users/{uid}` | nome visibile agli altri | solo l'utente |
| `users/{uid}/tables/{id}` | elenco "I miei tavoli" (nome, ruolo) | solo l'utente |
| `tables/{id}` | nome del tavolo, proprietario, codice invito | membri del tavolo |
| `tables/{id}/members/{uid}` | ruolo (gm / player) e nome | membri del tavolo |
| `invites/{codice}` | tavolo a cui porta, attivo sì/no | chi conosce il codice (registrato) |
| `tables/{id}/board/main` | immagine della mappa, griglia | membri |
| `tables/{id}/tokens/{id}` | pedine: ciò che vedono tutti (PF solo dei giocatori e se non 🙈, barre 👁) | membri |
| `tables/{id}/tokenPriv/{id}` | dati completi delle pedine: PF, barre anche 🙈, CA | Master e proprietario |
| `tables/{id}/gmTokens/{id}` | pedine nascoste ai giocatori | solo il Master |
| `tables/{id}/rolls/{id}` | tiri di dado | membri |
| `tables/{id}/gmRolls/{id}` | tiri segreti del Master | solo il Master |
| `tables/{id}/walls/{id}` | muri, porte, finestre (le porte segrete appaiono come muri) | membri |
| `tables/{id}/props/{id}` | oggetti di scena (tipo, posizione, rotazione, scala) | membri |
| `tables/{id}/draws/{id}` | disegni a mano libera e aree degli incantesimi | membri |
| `tables/{id}/pings/{id}` | ping (si cancellano da soli dopo pochi secondi) | membri |
| `tables/{id}/secretWalls/{id}` | quali muri sono porte segrete | solo il Master |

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
