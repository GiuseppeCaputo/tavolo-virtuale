# Tavolo virtuale

Tavolo da gioco di ruolo online: account, tavoli con Master e giocatori, inviti tramite link,
mappa condivisa con pedine, dadi, muri, porte, oggetti di scena, disegni, aree e ping in tempo reale.

## Struttura

```
public/                  le pagine pubblicate su Firebase Hosting
  index.html             accesso, "I miei tavoli", "I miei personaggi", inviti
  gioco.html             il tavolo da gioco
  personaggio.html       un personaggio dell'account: immagine, ritaglio per la pedina, scheda completa (js/personaggio.js)
  css/
    style.css            stile delle pagine account e tavoli
    gioco.css            stile del tavolo da gioco
  data/
    bestiario_it.json    le 341 creature dell'SRD 5.2 in italiano (licenza CC BY 4.0, attribuzione nella scheda Bestiario)
    incantesimi_it.json  i 339 incantesimi dell'SRD 5.2.1 in italiano (CC BY 4.0, attribuzione nel catalogo della scheda;
                         si rigenera dal PDF con strumenti/incantesimi/estrai.py)
    equipaggiamento_it.json  armi (38), armature (13), equipaggiamento (123 oggetti, con strumenti musicali e giochi)
                             e dotazioni (7) dell'SRD 5.2.1 (CC BY 4.0; strumenti/equipaggiamento/estrai.py)
    oggetti_magici_it.json   i 253 oggetti magici dell'SRD 5.2.1 con tipo, rarità, sintonia e descrizione
                             (CC BY 4.0; strumenti/oggetti_magici/estrai.py)
  js/
    firebase.js          collegamento a Firebase (configurazione pubblica)
    versione.js          numero di versione e avviso «È disponibile un aggiornamento»
    app.js               account, "I miei tavoli", inviti
    tema.js              tema scuro / chiaro / automatico di tutto il sito (scelta salvata nel browser)
    gioco/               il tavolo da gioco, un file per argomento
      main.js            avvio: accesso, ruolo, ascolto dei dati su Firestore
      stato.js           dati condivisi, avvisi tra moduli (on/emit), utilità
      camera.js          spostamento della vista e zoom (anche col tasto destro con Seleziona)
      mappa.js           immagine della mappa (file), rimuovi mappa, griglia, scheda «Mappa» del Master
      scene.js           più scene (mappe) per tavolo, scena «in onda», conversione dei tavoli vecchi
      nebbia.js          nebbia di guerra: pennello svela/copri, cosa vedono i giocatori
      luci.js            luci in 2D: illuminazione della scena, luce intensa/fioca/oscurità, punti luce, luce delle pedine, ombre dei muri
      luci3d.js          luci in 3D: illuminazione di base secondo la scena, luci vere sulle sorgenti (ombre sul PC), buio sul pavimento
      animazioni.js      animazioni (interruttore «✨ Animazioni»): pedine che scivolano, compaiono e svaniscono, «È il tuo turno!», cambio di scena, critici (la nebbia sfuma in nebbia.js)
      percorso.js        percorsi sulla griglia attorno ai muri (movimento a caselle in 3D)
      pedine.js          pedine (dati pubblici, riservati e nascosti), trascinamento, elenco «In questa scena», scheda, numerazione delle copie
      libreria.js        libreria del Master: modelli da cui creare copie sulla mappa, cartelle, personaggi in altre scene
      immagini.js        immagini delle pedine (solo Master): finestra di ritaglio, caricamento su Storage
      bestiario.js       bestiario (solo Master): creature SRD e personali, scheda con tiri, «Sulla mappa» o «Nella libreria»
      compendio.js       Compendio del Master: Creature (bestiario) | Oggetti della campagna (tables/{t}/oggetti), «Dai a…», non identificati e «Identifica»
      doni.js            il giocatore riceve gli oggetti dati dal Master (tables/{t}/doni) e li mette nella sua scheda con una transazione; anche le identificazioni e le nuove immagini scelte dal Master (kind 'id' e 'img')
      presenza.js        chi è al tavolo e chi è in linea (pallino verde)
      note.js            note segrete del Master con salvataggio automatico
      annulla.js         annulla e ripeti del Master (Ctrl+Z / Ctrl+Y, ↶ ↷ sul telefono)
      selezione.js       strumento Seleziona, copia, incolla, duplica, elimina più elementi; tasto destro → Raggruppa; Alt tenuto premuto = selezione al volo
      chat.js            chat del tavolo, chat segrete del Master con uno o più giocatori, /r per tirare
      dispense.js        dispense: preparate dal Master (in «Note»), mostrate a tutti o ad alcuni, ritirate
      condizioni.js      le 15 condizioni ufficiali: icone sulle pedine, riquadro per metterle e toglierle
      menupedina.js      menu della pedina con il tasto destro (2D e 3D): condizioni e tiri contro la morte
      tirimorte.js       contatore manuale dei tiri salvezza contro la morte (pallini su pedina, 3D, combattimento)
      righello.js        righello condiviso: distanza in metri, gli altri la vedono nel tuo colore
      incantesimi.js     scheda del personaggio, pagina 2: incantesimi (slot, concentrazione, lancio, danni ai livelli superiori, catalogo SRD)
      equipaggiamento.js scheda del personaggio: cataloghi SRD di armi (Attacchi), armature (Classe Armatura) e zaino
      scheda.js          scheda del personaggio (pagina 1 come la scheda ufficiale + pagina 2 Incantesimi da sfogliare; Modifica/Gioca, cariche colorate, slot, concentrazione, tiri, riposi, tema; anche in 3D)
      plancia.js         plancia del personaggio a destra (striscia chiusa, vetrina con 9 caselle, Mischia/Distanza, rapide con «Personalizza», cariche, slot, riposi, zaino a griglia); oggetti trascinati dallo zaino alle caselle (o alla barra rapida) e dalle caselle allo zaino, menu ridotto col tasto destro; solo giocatori
      oggettiimg.js      immagini degli oggetti dello zaino: propria (caricata o ritagliata dal ritratto) > galleria > dal nome o dal catalogo > icona; finestra di scelta
      regole.js          calcoli delle regole 2024 per la scheda (competenza, TS, abilità, CA, PF, slot, cariche delle classi, maestrie)
      pannello.js        pannello a destra allargabile (bordo sinistro)
      combattimento.js   iniziativa (anche presa dai tiri della scheda), turni e round nella finestra fluttuante
      barre.js           PF e barre extra con 👁/🙈, opzioni «Mostra / nascondi»
      dadi.js            formule, tiri, storico, riquadro del risultato
      menu.js            menu degli strumenti (Sposta, Muri e porte…)
      muri.js            muri, porte, finestre, porte segrete (con lo stile scelto prima di disegnare)
      (admin.js, attivita.js in public/js: pagina Amministrazione solo per l'UID dell'amministratore — vedi le regole, isAdmin)
      copertura.js       strumento Copertura (per tutti): linee dalla Guida del Master 2024, muri, oggetti, creature
      muristili.js       stili dei muri e delle porte: elenco, chi blocca, costruzione dei pezzi in 3D
                         (carne e membrana: pareti molli che pulsano, porte nascoste nel muro che si aprono da sole)
      oggetti.js         oggetti di scena divisi in categorie (piazzare, spostare, ruotare; ostacoli per i giocatori)
      disegni.js         disegni a mano libera, aree degli incantesimi, gomma, ping
      vista3d.js         vista 3D: scena, telecamera (si ricorda per scena), movimento a caselle, porte, ping
      costruisci3d.js    costruzione in 3D del Master: piazzare, spostare, ruotare gli oggetti (solo qui, non in 2D)
      modelli3d.js       caricamento dei modelli 3D dei pacchetti, oggetti fatti a mano (colonna, statua…), materiali
      catalogo3d.js      catalogo dei modelli 3D (GENERATO da strumenti/modelli3d)
functions/                funzioni del server (Cloud Functions), regione europe-west1
  index.js               le due funzioni: «tira» (dadi) e «muovi» (spostamenti dei giocatori)
  controlli.js           cosa fanno, con tutti i controlli (membro del tavolo, pedina propria, oggetti)
  logica.js              formule dei dadi, caselle occupate dagli oggetti
  package.json           librerie del server (si installano con npm install)
cors.json                permesso al sito di leggere le immagini dello Storage (serve alla vista 3D)
firestore.rules          regole di sicurezza del database
storage.rules            regole di sicurezza delle immagini (mappe e pedine)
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
| `users/{uid}/chars/{id}` | personaggi dell'account: scheda intera, ritratto (img), ritaglio per la pedina (tokImg), tavolo dove è in gioco (table) | il proprietario; il Master di quel tavolo legge e corregge |
| `users/{uid}/creatures/{id}` | creature personalizzate del bestiario (valgono in tutti i tavoli dell'utente) | solo l'utente |
| `users/{uid}/creatureImgs/{creatura}` | immagine usata per tutte le creature di quel tipo | solo l'utente |
| Storage `users/{uid}/creatures/…` | i file delle immagini per tipo di creatura | le carica solo l'utente |
| `tables/{id}` | nome del tavolo, proprietario, codice invito | membri del tavolo |
| `tables/{id}/members/{uid}` | ruolo (gm / player) e nome | membri del tavolo |
| `invites/{codice}` | tavolo a cui porta, attivo sì/no | chi conosce il codice (registrato) |
| `tables/{id}` → campo `active` | scena «in onda» che vedono i giocatori | membri |
| `tables/{id}/scenes/{sid}` | nome e ordine della scena | solo il Master |
| `tables/{id}/scenes/{sid}/board/main` | immagine della mappa, griglia | Master; giocatori solo se la scena è in onda |
| `tables/{id}/scenes/{sid}/fog/main` | nebbia: attiva sì/no, caselle svelate | come sopra |
| `tables/{id}/scenes/{sid}/walls/{id}` | muri, porte, finestre (le porte segrete appaiono come muri) | come sopra |
| `tables/{id}/scenes/{sid}/secretWalls/{id}` | quali muri sono porte segrete | solo il Master |
| `tables/{id}/scenes/{sid}/props/{id}` | oggetti di scena | come sopra |
| `tables/{id}/scenes/{sid}/draws/{id}` | disegni e aree degli incantesimi | come sopra |
| `tables/{id}/scenes/{sid}/pings/{id}` | ping (si cancellano da soli) | come sopra |
| `tables/{id}/scenes/{sid}/combat/main` | combattimento visto dai giocatori: ordine, round, turno, iniziativa dei personaggi | Master; giocatori se la scena è in onda |
| `tables/{id}/scenes/{sid}/combatGm/main` | combattimento completo: valori dei mostri, combattenti nascosti | solo il Master |
| `tables/{id}/sheets/{pedina}` | scheda del personaggio: classi, caratteristiche, competenze, CA, attacchi, incantesimi e slot, cariche (usate), privilegi e talenti, inventario, note (PF attuali, tiri contro la morte e Indebolimento restano sulla pedina) | Master e proprietario della pedina |
| `tables/{id}/scenes/{sid}/combatReq/{uid}` | richiesta «Termina turno» del giocatore di turno (pedina e round); la pagina del Master la controlla, passa al turno successivo e la cancella | la scrive solo il giocatore, la legge e cancella il Master |
| `tables/{id}/scenes/{sid}/rulers/{uid}` | righello in uso: caselle di partenza e arrivo (sparisce 2,5 s dopo il rilascio) | lo vedono quelli della scena, lo scrive solo chi misura |
| `tables/{id}/tokens/{id}` | pedine: ciò che vedono tutti (anche le condizioni, `conds`, e i tiri contro la morte, `ds` = {s, f}; `grp` = gruppo che si muove insieme (si crea selezionando le pedine e poi tasto destro → Raggruppa); `color` = colore del contorno scelto dal Master (vuoto = verde per i giocatori, rosso per le creature); `size` 0.5 = minuscola, anche su mezze caselle; per mostri e PNG il nome è vuoto finché il Master non spunta «Nome visibile ai giocatori», `nv`: il nome vero sta in `tokenPriv`); `scene` = scena della pedina (`*` = tutte, posizione in `pos.{sid}`) | Master; giocatori solo pedine della scena in onda |
| Storage `tables/{id}/maps/…` | immagini delle mappe (massimo 15 MB) | membri; le carica il Master |
| Storage `tables/{id}/tokens/…` | immagini delle pedine, JPEG 256×256 (campi `img` e `imgPath` della pedina) | membri; le carica solo il Master |
| `tables/{id}/tokenPriv/{id}` | dati completi delle pedine: PF, barre anche 🙈, CA, creatura del bestiario (`mon`), condizioni segrete del Master (`scond`) | Master e proprietario |
| `tables/{id}/gmTokens/{id}` | pedine nascoste ai giocatori (anche quelle coperte dalla nebbia) | solo il Master |
| `tables/{id}/rolls/{id}` | tiri di dado (`ini` = pedina, se è un tiro d'iniziativa dalla scheda) | membri |
| `tables/{id}/gmRolls/{id}` | tiri segreti: del Master e dei giocatori (per gli altri, in `rolls` resta un segnaposto senza risultato) | il Master tutti; ogni giocatore i propri |
| `tables/{id}/gm/notes` | note segrete del Master | solo il Master |
| `tables/{id}/chat/{id}` | chat del tavolo | tutti i membri (ognuno scrive a nome suo; il Master svuota) |
| `tables/{id}/threads/{id}` (+ `/msgs`) | chat segrete: `members` = i giocatori, il Master c'è sempre | il Master e quei giocatori; il giocatore apre solo la sua con il Master |
| `tables/{id}/gmHandouts/{id}` | dispense preparate | solo il Master |
| `tables/{id}/handoutsPub/{id}` | dispense mostrate: `all` oppure `to` | chi le ha ricevute (le scrive il Master) |
| `tables/{id}/presence/{uid}` | ora dell'ultimo segnale di ciascuno (in linea = negli ultimi 3 minuti) | membri; ognuno scrive solo il suo |

I vecchi `tables/{id}/board`, `walls`, `props`… (prima delle scene) vengono spostati in «Scena 1»
la prima volta che il Master apre il tavolo, poi cancellati.

## Pubblicare

**Da qualsiasi PC, senza installare niente:** ogni modifica su `main` pubblica tutto da sola
(`.github/workflows/firebase-hosting-merge.yml`):

1. **controlli**: analizzatore del codice (ESLint, `.eslintrc.json`); se trova errori veri si ferma tutto
   e il sito resta com'era;
2. **sito**: le pagine su Firebase Hosting;
3. **regole e funzioni**, solo se sono cambiati `firestore.rules`, `storage.rules`, `firebase.json`,
   `functions/` o il workflow: regole di Firestore, regole di Storage (direttamente con l'API delle regole)
   e funzioni, in tre passaggi separati.

Per ripubblicare tutto a mano: GitHub → **Actions** → «Pubblica su Firebase» → **Run workflow**.
L'esito si vede nella stessa pagina (✓ verde o ✗ rossa, con il dettaglio di ogni passaggio).

L'account di servizio usato da GitHub (`github-action-…@tavolo-virtuale.iam.gserviceaccount.com`, chiave
custodita nei segreti di GitHub) ha questi ruoli: API Keys Viewer, Artifact Registry Administrator,
Cloud Functions Admin, Cloud Run Admin, Firebase Authentication Admin, Firebase Hosting Admin,
Firebase Rules Admin, Service Account User, Service Usage Consumer, Cloud Storage for Firebase Viewer.

**Dal proprio PC (facoltativo, Windows):** Node.js LTS, poi `npm install -g firebase-tools`,
`firebase login` e nella cartella del progetto `firebase deploy`. Prima di modificare file in locale fare
sempre `git pull`, perché le modifiche arrivano anche da GitHub.

> Se PowerShell dice che l'esecuzione degli script è disabilitata:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e poi rispondere `S`.

## Prove automatiche (cartella `tests/`)

| Cosa | Dove | Quando girano su GitHub |
|---|---|---|
| Analizzatore del codice (ESLint) | `.eslintrc.json` | prima di ogni pubblicazione: se fallisce non si pubblica |
| Funzioni del server (dadi, movimento, nebbia) | `tests/server/` | prima di ogni pubblicazione |
| Regole di sicurezza Firestore e Storage, con l'emulatore ufficiale | `tests/regole/` | prima di ogni pubblicazione |
| Prove nel browser: Master e giocatore in due finestre, con finti moduli di Firebase | `tests/e2e/`, `tests/fake/` | a ogni modifica, anche sugli altri rami (workflow «Prove nel browser»; non bloccano) |

Per lanciarle sul proprio PC (facoltativo): Node.js, Python con `pip install playwright pillow` e
`python -m playwright install chromium`, Java per l'emulatore; poi
```
cd tests
npm install
npm run server        # funzioni del server
npm run regole        # regole di sicurezza (serve Java)
cd ..
python tests/esegui.py          # tutte le prove nel browser (oppure: python tests/esegui.py sch spl)
```
Una prova nel browser passa se finisce senza errori di Python e senza errori JavaScript nella pagina.
Le schermate finiscono in `tests/e2e/screenshots/` (non vanno su GitHub).

## Sicurezza

- La configurazione in `js/firebase.js` è pubblica per natura: la protezione la fanno le regole.
- I giocatori leggono solo la scena in onda: le altre scene il Master le prepara in segreto.
- Le pedine non giocanti finite nella nebbia vengono spostate tra quelle nascoste (`gmTokens`).
- Non caricare mai su GitHub chiavi private o file "account di servizio" (sono esclusi in `.gitignore`).

## Funzioni del server

Tiri di dado e spostamenti delle pedine dei giocatori li fa il server, così nessuno può barare dal proprio browser.
Si pubblicano da sole con GitHub quando cambia la cartella `functions` (vedi «Pubblicare»).

## Versione

A ogni pubblicazione cambia il numero in `public/js/versione.js` e in `public/version.json` (stesso valore):
chi ha la pagina aperta vede l'avviso «È disponibile un aggiornamento».

## Mappa nella vista 3D (CORS, una tantum)

Per disegnare l'immagine della mappa sul pavimento 3D il browser deve poterla leggere dallo Storage.
Si imposta una sola volta da Google Cloud Shell (console.cloud.google.com, progetto tavolo-virtuale):

```
gcloud storage buckets update gs://tavolo-virtuale.firebasestorage.app --cors-file=cors.json
```
(prima si crea cors.json in Cloud Shell con lo stesso contenuto del file del progetto)

## Modelli 3D

Gli oggetti di scena sono modelli dei pacchetti Quaternius (CC0) in `public/modelli/`, con le icone viste dall'alto
in `public/modelli/icone/`. Per aggiungerne o cambiarne: `strumenti/modelli3d/LEGGIMI.md`.
Le texture di carne, membrana e tendini sono foto fatte con ChatGPT (`strumenti/modelli3d/texture_gpt/`), rese
ripetibili e con il rilievo da `strumenti/modelli3d/texture_gpt.py`.

Le immagini degli oggetti dello zaino (plancia e scheda), in `public/modelli/oggetti/`, sono 224 icone dipinte generate
con ChatGPT in griglie 4×4 su fondo grigio uniforme (le originali in `strumenti/oggetti/griglie/`). Si ritagliano con
`python3 strumenti/oggetti/ritaglia.py strumenti/oggetti/griglie/grigliaNN.webp chiave1 chiave2 …` (16 chiavi, riga per
riga); le chiavi devono stare in GALLERIA di `public/js/gioco/oggettiimg.js`, dove PAROLE dice quale immagine prende
ogni nome di oggetto.
