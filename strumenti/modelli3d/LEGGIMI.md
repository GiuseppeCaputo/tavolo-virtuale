# Modelli 3D del tavolo

I modelli arrivano dai pacchetti gratuiti di **Quaternius** (licenza CC0, uso libero anche commerciale):
- Fantasy Props MegaKit (Pro, acquistata)
- Modelli fatti da noi (creati.mjs) con le texture di Fantasy Props: banconi del locandiere componibili; costruisci.mjs li rigenera ogni volta in `modelli-3d/creati/`
- Strutture fatte da noi (strutture.mjs, scritte da creati.mjs): macerie, torri, altari, carrelli e binari, escrescenze.
  Pietra da `organici.py` (lancialo prima: scrive `T_Pietra_*` in `modelli-3d/creati/`), carne e tendini dalle texture
  dei muri (foto di ChatGPT, `texture_gpt.py`), legno e ferro di Fantasy Props; possono includere modelli del pacchetto (teschio)
- Stylized Nature MegaKit (Standard)

I file originali (glTF) stanno nel deposito privato `modelli-3d`, cartelle `fantasy-props-pro` e `stylized-nature` (in `fantasy-props-pro/` serve anche `Firepit.bin`, copia di `FirePit.bin`: il glTF lo cerca con la «p» minuscola).
Qui c'è solo quello che serve per prepararli per il sito.

## Aggiungere o cambiare un modello

1. In `scelta.mjs` aggiungi (o modifica) una riga: file sorgente, pacchetto, categoria, nome italiano, opzioni
   (altezza voluta, se blocca il passaggio, ingombro, ecc. — spiegate in cima al file).
2. Prepara i modelli e il catalogo:
   ```
   cd strumenti/modelli3d
   npm install
   node costruisci.mjs /percorso/del/deposito/modelli-3d
   ```
   Scrive `public/modelli/*.gltf|.bin`, le texture in `public/modelli/tex/`,
   `public/js/gioco/catalogo3d.js` (per il gioco) e `functions/catalogo3d.js` (per il server).
3. Le icone viste dall'alto per la mappa 2D (serve Python con Playwright, come per le prove):
   ```
   python3 icone.py
   ```
4. Prova, poi pubblica come sempre. Il server va ripubblicato anche lui (cambia `functions/catalogo3d.js`).

Il nome italiano diventa l'identificativo dell'oggetto (`Rastrelliera d'armi` → `rastrelliera_d_armi`):
se cambi un nome già usato nelle scene, aggiungi il vecchio identificativo in `SOSTITUTI`.

## Texture dei muri

`python3 muri.py /percorso/modelli-3d` scrive `public/modelli/tex/muri/` (stili dei muri e delle porte): mattoni, pietre, intonaco e legno dal Medieval Village; intonaco scrostato e assi vecchie ricomposti; roccia generata. Tutte ripetibili.

Dopo aver aggiunto modelli: `python3 icone.py` (vista dall'alto, mappa 2D) **e** `python3 icone34.py` (tre quarti, pannello Costruisci).
