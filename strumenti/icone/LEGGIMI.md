# Icone

Tutte le icone dell'app (barra, schede, menu, condizioni, categorie degli oggetti…) sono in `public/js/icone.js`,
generato da `costruisci.mjs`:

    cd strumenti/icone && npm i && node costruisci.mjs

- Base: **Game-icons.net**, licenza CC BY 3.0: va citata nei crediti (`public/CREDITI.txt`).
- Le poche che mancano sono disegnate in `costruisci.mjs` (oggetto `NOSTRE`), forme piene su 512×512.
- Per aggiungerne una: un nome nell'oggetto `DA_GAME` (nome dell'app → nome su game-icons.net) e rilanciare.
- Nell'HTML: `<i class="ic" data-ic="nome"></i>` (si riempie da solo); nelle stringhe JS: `ic('nome')`;
  su un canvas (3D): `iconPaths('nome')`; dentro un SVG della mappa: `svgIcon(gruppo, 'nome', x, y, misura)`.

Gli oggetti di scena non usano icone: nel pannello hanno la loro immagine di tre quarti
(`public/modelli/icone34`, da `strumenti/modelli3d/icone34.py`), sulla mappa 2D quella vista dall'alto (`icone.py`).
