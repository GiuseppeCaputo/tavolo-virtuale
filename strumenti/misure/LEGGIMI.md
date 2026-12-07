# Misure di velocità

`python3 strumenti/misure/misura.py <nome>` apre il tavolo con il Firebase finto delle prove su un server locale
HTTP/2 (come Firebase Hosting: compressione, intestazioni di cache di `firebase.json`, risposte 304) con una rete da
telefono 4G simulata (80 ms di latenza, 10 Mbit/s), e misura:

- apertura del tavolo la prima volta e le volte successive (mediana di 5), anche con il processore 4 volte più lento;
- richieste, dati scaricati, file solo ricontrollati (304);
- documenti letti da Firestore all'apertura (ogni documento della prima risposta di un ascolto è una lettura pagata);
- fluidità di 2D e 3D (fotogrammi al secondo con il processore 4 volte più lento; il 3D usa la scheda video
  simulata, quindi conta il confronto tra due misure, non il numero in sé);
- apertura del 3D e numero di disegni per fotogramma.

Scena di prova: 40 pedine, 70 muri e porte, 120 oggetti, 6 luci, mappa caricata.
I risultati vanno in `strumenti/misure/<nome>.json`: `prima.json` e `dopo.json` sono quelli dell'ottimizzazione del
7 dicembre 2026. Variabili utili: `PESI=1` (file più pesanti), `PROFILO=1` (funzioni che lavorano di più),
`ELENCO=1` (tutte le richieste), `TEMPI=1` (momenti dell'apertura).

I tempi veri dipendono anche da Firebase (accesso e prima risposta del database), che qui non c'è: servono per
confrontare due versioni dell'app, non come tempi assoluti.
