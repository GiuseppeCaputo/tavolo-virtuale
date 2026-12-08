# Immagini degli oggetti dello zaino (plancia e scheda): dalle viste di 3/4 dei modelli (public/modelli/icone34),
# ritagliate attorno all'oggetto, le armi lunghe girate in diagonale, quadrate da 96 px in public/modelli/oggetti.
# Le immagini dipinte (strumenti/oggetti/ritaglia.py) sostituiscono man mano queste: le loro chiavi non stanno più qui.
# Uso: python3 strumenti/modelli3d/oggetti.py   (l'elenco delle chiavi deve restare uguale a GALLERIA in oggettiimg.js)
import os
from PIL import Image

QUI = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(QUI, '..', '..', 'public', 'modelli', 'icone34')
OUT = os.path.join(QUI, '..', '..', 'public', 'modelli', 'oggetti')
LATO = 96

# chiave: (immagine di partenza, rotazione in gradi in senso antiorario)
OGGETTI = {
    'spada': ('spada_d_acciaio', 30), 'spada_antica': ('spada', 30), 'pugnale': ('pugnale_d_acciaio', 30),
    'ascia': ('ascia_d_acciaio', 40), 'ascia_bipenne': ('ascia_bipenne', 40), 'martello': ('martelletto', 40),
    'maglio': ('martello_grande', 40), 'piccone': ('piccone_d_acciaio', 40), 'pala': ('pala', 40),
    'scudo_ferro': ('scudo_di_ferro', 0),
    'pozione_rubino': ('pozione_2', 0), 'pozione_verde': ('pozione', 0),
    'pozione_viola': ('pozione_3', 0), 'pozione_blu': ('pozione_6', 0), 'pozione_arancio': ('pozione_5', 0),
    'fiala': ('pozione_4', 0), 'pozione_cuore': ('pozione_7', 0), 'boccette': ('boccette', 0),
    'bottiglia': ('bottiglia', 0), 'bottiglia_scura': ('bottiglia_2', 0), 'anfora': ('anfora', 0),
    'boccale': ('boccale', 0), 'calice_oro': ('calice_d_oro', 0), 'calice': ('calice', 0),
    'catena': ('catena', 0),
    'borsellino': ('borsellino', 0), 'sacco': ('sacco', 0), 'sacco_oro': ('sacco_2', 0),
    'forziere': ('forziere', 0), 'cassettina': ('cassettina', 0),
    'moneta': ('moneta', 0), 'monete': ('mucchio_di_monete', 0),
    'pergamena': ('pergamena_arrotolata', 0), 'pergamena_sigillo': ('pergamena', 0), 'fogli': ('risma_di_fogli', 0),
    'libro': ('libro', 0), 'libro_verde': ('libro_rosso', 0), 'tomo': ('tomo', 0), 'libro_aperto': ('libro_aperto', 0),
    'chiave': ('chiave', 25), 'chiave_oro': ('chiave_d_oro', 25), 'candela': ('candela', 0),
    'teschio': ('teschio', 0), 'pentola': ('pentola', 0), 'padella': ('padella', 0), 'secchio': ('secchio', 0),
    'carota': ('carota', 0),
}


def fai(chiave, nome, rot):
    im = Image.open(os.path.join(SRC, nome + '.webp')).convert('RGBA')
    im = im.resize((im.width * 3, im.height * 3), Image.LANCZOS)
    if rot:
        im = im.rotate(rot, resample=Image.BICUBIC, expand=True)
    bb = im.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
    im = im.crop(bb)
    w, h = im.size
    s = int(max(w, h) * 1.1)
    c = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    c.paste(im, ((s - w) // 2, (s - h) // 2), im)
    c.resize((LATO, LATO), Image.LANCZOS).save(os.path.join(OUT, chiave + '.webp'), quality=86, method=6)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k, (n, r) in OGGETTI.items():
        fai(k, n, r)
    print(len(OGGETTI), 'immagini in', os.path.normpath(OUT))
