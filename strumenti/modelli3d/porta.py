# Texture realistica per le porte di legno (public/modelli/tex/muri/porta.webp e porta_n.webp per il rilievo).
# Generata da zero (niente file esterni, nessun diritto): 4 assi orizzontali per ripetizione (in 3D vengono ruotate
# in verticale), venatura con anelli deformati, pori allungati, nodi, fughe scure con bordi smussati, un po' di sporco.
# Ripetibile in tutte e due le direzioni.  Uso: python3 porta.py
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'modelli', 'tex', 'muri')
N, ASSI = 1024, 4
H = N // ASSI
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float64)


def pnoise(gx, gy, seed, oct=5):
    """rumore periodico (si ripete ogni N pixel), anisotropo: gx celle in orizzontale, gy in verticale"""
    r = np.random.default_rng(seed); out = np.zeros((N, N)); amp, tot = 1.0, 0.0
    for o in range(oct):
        cx, cy = gx * 2 ** o, gy * 2 ** o
        g = r.random((cy, cx)).astype(np.float32)
        big = np.array(Image.fromarray(np.tile(g, (3, 3))).resize((N * 3, N * 3), Image.BICUBIC))[N:2 * N, N:2 * N]
        out += big * amp; tot += amp; amp *= .5
    out /= tot
    return (out - out.min()) / (out.max() - out.min() + 1e-9)


# coordinate dentro l'asse
row = (yy // H).astype(int)
ly = (yy % H) / H                                   # 0..1 attraverso l'asse

warp = pnoise(3, 24, 1)                             # deformazione lenta lungo l'asse
streak = pnoise(8, 220, 2, 5)                       # striature fini (pori allungati)
pores = pnoise(48, 512, 3, 2)                       # puntinatura dei pori
grime = pnoise(4, 4, 4, 5)                          # sporco e ombre larghe
tint = pnoise(2, 8, 5, 3)

phase = np.zeros((N, N)); base = np.zeros((N, N, 3)); knot_dark = np.zeros((N, N))
for a in range(ASSI):
    m = row == a
    off, freq = rng.random() * 10, 5 + rng.random() * 4                 # anelli diversi per ogni asse
    # anelli: curve leggermente bombate (taglio tangenziale) + deformazione
    ph = (ly * freq + off + 2.2 * warp + .6 * np.sin(xx / N * 2 * np.pi * (1 + a % 2) + off) * (ly - .5))
    # nodi: 0, 1 o 2 per asse; gli anelli ci girano intorno
    for _ in range(rng.integers(0, 2) if a % 2 else rng.integers(0, 3) // 2):
        kx, ky, kr = rng.random() * N, a * H + H * (.3 + rng.random() * .4), 6 + rng.random() * 8
        dx = (xx - kx + N / 2) % N - N / 2; dy = yy - ky
        d = np.sqrt((dx / 2.6) ** 2 + dy ** 2)
        ph += 1.6 * np.exp(-(d / (kr * 2.5)) ** 2)
        knot_dark = np.maximum(knot_dark, np.exp(-(d / kr) ** 2) * .9)
    phase[m] = ph[m]
    # colore di base dell'asse (rovere scurito dal tempo, ogni asse un po' diversa)
    c = np.array([112, 86, 64]) * (0.8 + rng.random() * .32) * np.array([1, 1 + (rng.random() - .5) * .06, 1 + (rng.random() - .5) * .12])
    base[m] = c

ring = np.abs(np.sin(phase * np.pi)) ** 3          # legno tardivo: righe sottili più scure
fine = np.abs(np.sin(phase * np.pi * 5 + 3 * streak)) ** 8   # venatura fine
lum = 1 - .22 * ring - .08 * fine - .26 * (streak - .5) - .10 * (pores > .62) - .25 * (grime - .5) - .55 * knot_dark
lum *= 0.92 + .16 * (tint - .5)

# fughe tra le assi e bordi smussati
e = np.minimum(ly, 1 - ly) * H                      # distanza dal bordo in pixel
gap = np.clip(1 - e / 2.2, 0, 1)
bevel = np.clip(1 - e / 9, 0, 1) ** 2
lum *= (1 - .35 * bevel) * (1 - .8 * gap)

col = base * lum[..., None]
g = col.mean(-1, keepdims=True); col = col * .8 + g * .2          # legno vecchio: colori spenti
img = np.clip(col, 0, 255).astype(np.uint8)
Image.fromarray(img).save(os.path.join(OUT, 'porta.webp'), 'WEBP', quality=86, method=6)

# rilievo: fughe incavate, bordi arrotondati, venatura appena in rilievo
h = .5 + .06 * (1 - ring) + .05 * (streak - .5) - .45 * gap - .25 * bevel - .12 * knot_dark
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 4; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 4
nz = np.ones_like(h); ln = np.sqrt(gx ** 2 + gy ** 2 + nz ** 2)
nrm = np.stack([-gx / ln, gy / ln, nz / ln], -1) * .5 + .5
Image.fromarray((nrm * 255).astype(np.uint8)).save(os.path.join(OUT, 'porta_n.webp'), 'WEBP', quality=88, method=6)
print('ok', OUT)
