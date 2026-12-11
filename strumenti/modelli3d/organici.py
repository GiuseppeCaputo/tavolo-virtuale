# Texture generate da zero (ripetibili): pietra lavorata per i modelli fatti da noi (macerie, altari, torri).
# Carne, membrana e tendini sono fotografie fatte con ChatGPT: texture_gpt.py
# Uso: python3 organici.py /percorso/modelli-3d
#   <modelli-3d>/creati/T_Pietra_BaseColor.png, T_Pietra_Normal.png              per creati.mjs
import os, sys
import numpy as np
from PIL import Image

QUI = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/modelli-3d'
OUT = os.path.join(QUI, '..', '..', 'public', 'modelli', 'tex', 'muri')
CR = os.path.join(SRC, 'creati')
os.makedirs(OUT, exist_ok=True); os.makedirs(CR, exist_ok=True)
N = 1024

# rumore ripetibile: griglie periodiche ingrandite con interpolazione bicubica e bordi che si ripetono
def octave(n, g, r):
    grid = r.random((g, g)).astype(np.float32)
    big = np.array(Image.fromarray(np.tile(grid, (3, 3))).resize((n * 3, n * 3), Image.BICUBIC))
    return big[n:2 * n, n:2 * n]
def noise(n, oct=5, base=4, seed=0, gx=1, gy=1):
    """gx, gy: allunga il rumore (fibre) ripetendo meno volte la griglia in quella direzione"""
    r = np.random.default_rng(seed); out = np.zeros((n, n), np.float32); amp = 1; tot = 0
    for o in range(oct):
        g = base * 2 ** o
        a = octave(n, g, r)
        if gx != 1 or gy != 1:     # fibre: rumore con più celle in una direzione (sempre periodico)
            gg = (max(1, int(g * gx)), max(1, int(g * gy)))
            grid = r.random((gg[1], gg[0])).astype(np.float32)
            a = np.array(Image.fromarray(np.tile(grid, (3, 3))).resize((n * 3, n * 3), Image.BICUBIC))[n:2 * n, n:2 * n]
        out += a * amp; tot += amp; amp *= .5
    out /= tot; return (out - out.min()) / (out.max() - out.min() + 1e-9)
def warp(h, dx, dy, k):
    n = h.shape[0]; yy, xx = np.mgrid[0:n, 0:n]
    return h[((yy + (dy - .5) * k).astype(int)) % n, ((xx + (dx - .5) * k).astype(int)) % n]
def ridge(h, p):           # linee sottili dove il rumore passa per la metà (vene, crepe)
    return np.clip(1 - np.abs(h * 2 - 1), 0, 1) ** p
def normal_from_height(h, forza):
    p = np.pad(h, 1, mode='wrap'); gy, gx = np.gradient(p); gx, gy = gx[1:-1, 1:-1] * forza, gy[1:-1, 1:-1] * forza
    nz = np.ones_like(h); l = np.sqrt(gx * gx + gy * gy + nz * nz)
    return Image.fromarray((np.stack([(-gx / l + 1) / 2, (gy / l + 1) / 2, (nz / l + 1) / 2], -1) * 255).astype(np.uint8))
def mix(a, b, t): t = t[..., None]; return a * (1 - t) + b * t
def col(hexs): return np.array([int(hexs[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
def save(arr, path, size=1024, q=84):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)) if isinstance(arr, np.ndarray) else arr
    im = im.resize((size, size), Image.LANCZOS)
    if path.endswith('.png'): im.save(path)
    else: im.save(path, 'WEBP', quality=q, method=6)

# carne, membrana e tendini: ora sono fotografie fatte con ChatGPT (texture_gpt.py)

# ---------- pietra lavorata (grigio caldo, come i massi): per macerie, altari, torri ----------
g1, g2, g3 = noise(N, 6, 4, seed=31), noise(N, 5, 10, seed=32), noise(N, 3, 2, seed=33)
spk = np.random.default_rng(35).random((N, N)).astype(np.float32)          # grana fine
cr = ridge(warp(noise(N, 4, 3, seed=34), g3, g1, 50), 40) * np.clip((noise(N, 3, 3, seed=36) - .4) * 2.5, 0, 1)
base = mix(col('#6d665c'), col('#a59c8c'), np.clip(g1 * .7 + g2 * .4 - .1, 0, 1))
base = mix(base, col('#7c8466'), np.clip((g3 - .7) * 3, 0, 1) * .35)        # un po' di muschio
base = mix(base, col('#3f3a33'), cr * .7)
base = base * (.9 + spk[..., None] * .2)
h = g1 * .5 + g2 * .25 - cr * .5 + spk * .04
save(base, os.path.join(CR, 'T_Pietra_BaseColor.png')); save(normal_from_height(h, 6), os.path.join(CR, 'T_Pietra_Normal.png'))
print('ok')
