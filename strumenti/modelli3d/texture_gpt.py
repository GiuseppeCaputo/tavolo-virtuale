# Texture fotografiche fatte da Giuseppe con ChatGPT → texture dei muri (public/modelli/tex/muri/<nome>.webp e _n.webp).
# Le immagini di partenza stanno in texture_gpt/<nome>.jpg. Per ognuna:
#   1. luce uniforme: tolte le grandi chiazze chiare e scure (restano i dettagli)
#   2. colore: tinta e luminosità regolate per il muro (TINTA qui sotto)
#   3. ripetibile: i bordi si fondono con una copia spostata di mezza immagine (niente giunture sul muro)
#   4. rilievo: la mappa delle normali dalla luminosità (dettagli fini e forme medie)
# Uso: python3 texture_gpt.py [nome ...]
import os, sys
import numpy as np
import cv2
from PIL import Image

QUI = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(QUI, 'texture_gpt')
OUT = os.path.join(QUI, '..', '..', 'public', 'modelli', 'tex', 'muri')
N = 1024
# moltiplicatori RGB, gamma (>1 più scuro e contrastato), quanto appiattire la luce (0-1), forza del rilievo
TINTA = {
    'carne':    dict(mul=(.82, .58, .6), gamma=1.2, piatta=.7, rilievo=3),
    'membrana': dict(mul=(.86, .58, .78), gamma=1.15, piatta=.6, rilievo=4),
    'tendine':  dict(mul=(.95, .88, .86), gamma=1.05, piatta=.6, rilievo=4),
}

def blur(a, r):
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), r, borderType=cv2.BORDER_REFLECT)

def seamless(a):
    # copia spostata di mezza immagine: i suoi bordi sono il centro dell'originale, quindi si ripetono senza salti
    n = a.shape[0]; sh = np.roll(np.roll(a, n // 2, 0), n // 2, 1)
    t = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * .22)            # 0 sul bordo → 1 dentro
    w = np.clip(np.minimum.outer(t, t), 0, 1) ** 1.5
    if a.ndim == 3: w = w[..., None]
    return a * w + sh * (1 - w)

def normal(h, forza):
    p = np.pad(h, 1, mode='wrap'); gy, gx = np.gradient(p); gx, gy = gx[1:-1, 1:-1] * forza, gy[1:-1, 1:-1] * forza
    nz = np.ones_like(h); l = np.sqrt(gx * gx + gy * gy + nz * nz)
    return Image.fromarray((np.stack([(-gx / l + 1) / 2, (gy / l + 1) / 2, (nz / l + 1) / 2], -1) * 255).astype(np.uint8))

def fa(nome):
    t = TINTA[nome]
    im = Image.open(os.path.join(SRC, nome + '.jpg')).convert('RGB').resize((N, N), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    lum = a.mean(-1); big = blur(lum, N / 10)
    a = a / (1 + t['piatta'] * (big / big.mean() - 1))[..., None]          # luce uniforme
    a = np.clip(a * np.array(t['mul']), 0, 1) ** t['gamma']
    a = seamless(a)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, nome + '.webp'), 'WEBP', quality=86, method=6)
    g = seamless(lum)
    h = (g - blur(g, 24)) * 1.0 + (blur(g, 6) - blur(g, 40)) * .8               # dettagli + forme medie
    normal(h * 6, t['rilievo']).save(os.path.join(OUT, nome + '_n.webp'), 'WEBP', quality=88, method=6)
    print('ok', nome)

for n in sys.argv[1:] or TINTA: fa(n)
