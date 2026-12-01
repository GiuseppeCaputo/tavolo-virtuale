# Texture degli stili dei muri e delle porte (public/modelli/tex/muri/<stile>.webp e <stile>_n.webp per il rilievo).
# Base: texture CC0 di Quaternius «Medieval Village MegaKit» (mattoni, pietre, intonaco, legno); alcune composte qui
# (intonaco scrostato, assi vecchie) e la roccia delle grotte generata da zero. Tutte ripetibili (si affiancano senza giunte).
# Uso: python3 muri.py /percorso/modelli-3d
import os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance, ImageChops

SRC = os.path.join(sys.argv[1] if len(sys.argv) > 1 else '/home/claude/modelli-3d', 'medieval-village')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'modelli', 'tex', 'muri')
os.makedirs(OUT, exist_ok=True)
N = 512
rng = np.random.default_rng(7)

def tex(name, mode='RGB'): return Image.open(os.path.join(SRC, 'T_' + name + '.png')).convert(mode)
def save(img, nome, q=82):
    img.convert('RGB').resize((N, N), Image.LANCZOS).save(os.path.join(OUT, nome + '.webp'), 'WEBP', quality=q, method=6)

# rumore ripetibile (somma di ottave con griglia periodica)
def noise(n, oct=5, base=4, seed=0):
    r = np.random.default_rng(seed); out = np.zeros((n, n)); amp = 1; tot = 0
    for o in range(oct):
        g = base * 2 ** o
        grid = r.random((g, g))
        img = Image.fromarray((grid * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)
        # bordi periodici: la griglia si ripete, quindi il ridimensionamento con wrap
        a = np.array(Image.fromarray(np.tile(grid, (3, 3)) .astype(np.float32)).resize((n * 3, n * 3), Image.BICUBIC))[n:2 * n, n:2 * n]
        out += a * amp; tot += amp; amp *= .5
    out /= tot; return (out - out.min()) / (out.max() - out.min() + 1e-9)

def normal_from_height(h, forza=3.0):
    gy, gx = np.gradient(np.pad(h, 1, mode='wrap'))
    gx, gy = gx[1:-1, 1:-1] * forza, gy[1:-1, 1:-1] * forza
    nz = np.ones_like(h); l = np.sqrt(gx * gx + gy * gy + nz * nz)
    n = np.stack([(-gx / l + 1) / 2, (gy / l + 1) / 2, (nz / l + 1) / 2], -1)
    return Image.fromarray((n * 255).astype(np.uint8))

# 1) mattoni, mattoni rossi, pietre irregolari, intonaco: così come sono
save(tex('Brick_BaseColor'), 'mattoni'); save(tex('Brick_Normal'), 'mattoni_n')
save(tex('RedBrick_BaseColor'), 'mattoni_rossi')
save(tex('UnevenBrick_BaseColor'), 'pietre'); save(tex('UnevenBrick_Normal'), 'pietre_n')
save(tex('Plaster_BaseColor'), 'intonaco'); save(tex('Plaster_Normal'), 'intonaco_n')

# 2) intonaco scrostato: chiazze dove sotto si vedono i mattoni, bordo scuro intorno alle chiazze
P, B = tex('Plaster_BaseColor'), tex('Brick_BaseColor').resize((2048, 2048))
m = noise(2048, 5, 3, seed=3)
mask = (m > .62).astype(np.float32)
mk = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))
bordo = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(3))
sporco = ImageEnhance.Brightness(P).enhance(.82)
base = Image.composite(sporco, P, Image.fromarray((np.clip(noise(2048, 4, 2, seed=5) - .45, 0, 1) * 300).clip(0, 255).astype(np.uint8)))
base = Image.composite(Image.new('RGB', P.size, (70, 55, 40)), base, bordo.point(lambda v: int(v * .55)))
save(Image.composite(ImageEnhance.Brightness(B).enhance(.85), base, mk), 'rovinato')
PN, BN = tex('Plaster_Normal'), tex('Brick_Normal').resize((2048, 2048))
save(Image.composite(BN, PN, mk), 'rovinato_n')

# 3) assi di legno: la fascia scura delle assi di WoodTrim, impilata (4 file di assi) e ripetibile
W = tex('WoodTrim_BaseColor'); WN = tex('WoodTrim_Normal')
def assi(src, y0, y1, file=4, scuro=1.0, fessure=False, seed=1, normale=False):
    r = np.random.default_rng(seed)
    band = src.crop((0, y0, 2048, y1)); h = 2048 // file
    out = Image.new('RGB', (2048, 2048))
    for i in range(file):
        off = int(r.integers(0, 2048))
        b = band.resize((2048, h)); b = ImageChops.offset(b, off, 0)
        if scuro != 1: b = ImageEnhance.Brightness(b).enhance(scuro * (.92 + .16 * r.random()))
        out.paste(b, (0, i * h))
    # fessure scure tra le file (sottili nelle assi buone, larghe in quelle vecchie)
    d = np.zeros((2048, 2048), np.uint8); g = 7 if fessure else 3
    for i in range(file + 1): d[max(0, i * h - g):min(2048, i * h + g), :] = 255
    for i in range(file):          # giunte verticali tra un'asse e l'altra, sfalsate
        for x in r.integers(0, 2048, 2): d[i * h:(i + 1) * h, max(0, x - g):x + g] = 255
    if fessure:
        for _ in range(14):        # crepe
            y = int(r.integers(0, 2048)); x = int(r.integers(0, 1900)); L = int(r.integers(80, 400)); d[y:y + 5, x:x + L] = 255
    dm = Image.fromarray(d).filter(ImageFilter.GaussianBlur(1.5))
    out = Image.composite(Image.new('RGB', out.size, (24, 16, 10) if src.mode == 'RGB' and not normale else (128, 128, 255)), out, dm)
    if fessure and not normale:    # macchie di muffa e umidità
        mf = Image.fromarray((np.clip(noise(2048, 4, 3, seed=seed + 9) - .55, 0, 1) * 500).clip(0, 160).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
        out = Image.composite(Image.new('RGB', out.size, (52, 58, 40)), out, mf)
    return out
save(assi(W, 30, 590), 'assi')
save(assi(WN, 30, 590, normale=True), 'assi_n')
save(assi(W, 660, 1240, 5, .8, True, seed=4), 'assi_vecchie')
save(assi(WN, 660, 1240, 5, 1, True, seed=4, normale=True), 'assi_vecchie_n')

# 4) roccia delle grotte: generata, a lastre sfaccettate con crepe e rilievo forte
def ridged(n, oct, base, seed):
    v = noise(n, oct, base, seed); return 1 - np.abs(v * 2 - 1)
h = .55 * noise(1024, 6, 3, seed=11) + .45 * ridged(1024, 5, 4, seed=14)
h = np.round(h * 7) / 7 * .6 + h * .4                                         # gradini: lastre e sporgenze
cr = noise(1024, 4, 5, seed=12)
crepe = np.exp(-((cr - .5) / .006) ** 2) * (noise(1024, 3, 3, seed=16) > .45)       # poche crepe sottili, solo in alcune zone
alt = np.clip(h - crepe * .25, 0, 1)
macchie = noise(1024, 3, 2, seed=13); sabbia = noise(1024, 5, 8, seed=17)
v = (.55 + .55 * alt) * (.85 + .3 * macchie) * (.93 + .14 * sabbia)
col = np.stack([62 * v, 57 * v, 51 * v], -1) * 1.25 - crepe[..., None] * 25
save(Image.fromarray(col.clip(0, 255).astype(np.uint8)), 'roccia')
save(normal_from_height(alt, 14), 'roccia_n')
print('texture dei muri:', sorted(os.listdir(OUT)))
