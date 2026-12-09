# Ritaglia le griglie di icone dipinte (generate con ChatGPT su fondo grigio chiaro uniforme) nelle immagini degli
# oggetti dello zaino: toglie il fondo (solo quello collegato ai bordi, così le parti chiare degli oggetti restano),
# separa gli oggetti, li assegna alla casella della griglia e salva public/modelli/oggetti/<chiave>.webp (128 px).
# Uso: python3 strumenti/oggetti/ritaglia.py griglia.png chiave1 chiave2 ... (righe da sinistra a destra; "-" = salta)
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

QUI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(QUI, '..', '..', 'public', 'modelli', 'oggetti')
LATO = 128


def taglia(path, chiavi, n=None, out=OUT, mg=0.12):
    im = np.array(Image.open(path).convert('RGB')).astype(np.float32)
    H, W, _ = im.shape
    n = n or int(round(len(chiavi) ** .5))
    bord = np.concatenate([im[:4].reshape(-1, 3), im[-4:].reshape(-1, 3), im[:, :4].reshape(-1, 3), im[:, -4:].reshape(-1, 3)])
    bg = np.median(bord, axis=0)
    d = np.sqrt(((im - bg) ** 2).sum(2))
    vicino = d < 16
    lab, _ = nd.label(vicino)
    edge_ids = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    fondo = np.isin(lab, list(edge_ids))
    # zone di fondo chiuse dentro un oggetto (dentro l'arco, l'anello, la balestra): grandi e quasi uguali al grigio
    ids = np.arange(1, lab.max() + 1)
    area = nd.sum(vicino, lab, ids); media = nd.mean(d, lab, ids)
    chiuse = [i for i, ar, me in zip(ids, area, media) if i not in edge_ids and ar > 250 and me < 9]
    fondo |= np.isin(lab, chiuse)
    # bordo morbido: nei pixel di fondo vicini all'oggetto l'opacità cresce con la differenza dal grigio
    a = np.where(fondo, np.clip((d - 5) / 14, 0, 1), 1.0)
    a = np.where(fondo & (nd.distance_transform_edt(fondo) > 3), 0, a)
    # toglie il grigio mescolato nei bordi
    aa = np.maximum(a, 1e-3)[..., None]
    rgb = np.clip((im - (1 - aa) * bg) / aa, 0, 255)
    alpha = (a * 255).astype(np.uint8)
    # oggetti: zone opache, assegnate alla casella del loro centro
    fg = alpha > 40
    comp, k = nd.label(nd.binary_closing(fg, iterations=2))
    cell_mask = {}
    sizes = nd.sum(fg, comp, range(1, k + 1))
    for i in range(1, k + 1):
        if sizes[i - 1] < 150: continue
        ys, xs = np.nonzero(comp == i)
        r, c = min(n - 1, int(ys.mean() / H * n)), min(n - 1, int(xs.mean() / W * n))
        cell_mask.setdefault((r, c), np.zeros_like(fg))
        cell_mask[(r, c)] |= comp == i
    rgba = np.dstack([rgb, alpha]).astype(np.uint8)
    os.makedirs(out, exist_ok=True)
    fatti = []
    for idx, key in enumerate(chiavi):
        if key == '-': continue
        r, c = idx // n, idx % n
        m = cell_mask.get((r, c))
        if m is None:
            # nessun oggetto con il centro qui (due oggetti uniti in un pezzo solo, o un oggetto molto chiaro):
            # si prende quello che c'è dentro la casella
            m = np.zeros_like(fg); y0, y1, x0, x1 = r * H // n, (r + 1) * H // n, c * W // n, (c + 1) * W // n
            m[y0:y1, x0:x1] = fg[y0:y1, x0:x1]
            if m.sum() < 150: print('manca', key); continue
            print('ritagliato dalla casella:', key)
        # niente pezzi della casella vicina: si tiene solo quello che sta nella casella (con un po' di margine)

        box = np.zeros_like(fg)
        box[max(0, int((r - mg) * H / n)):min(H, int((r + 1 + mg) * H / n)), max(0, int((c - mg) * W / n)):min(W, int((c + 1 + mg) * W / n))] = True
        m = m & box
        m = nd.binary_dilation(m, iterations=4) & box
        ys, xs = np.nonzero(m)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        part = rgba[y0:y1, x0:x1].copy(); part[..., 3] = np.where(m[y0:y1, x0:x1], part[..., 3], 0)
        p = Image.fromarray(part, 'RGBA'); w, h = p.size; s = int(max(w, h) * 1.06)
        sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(p, ((s - w) // 2, (s - h) // 2), p)
        sq.resize((LATO, LATO), Image.LANCZOS).save(os.path.join(out, key + '.webp'), quality=88, method=6)
        fatti.append(key)
    return fatti


if __name__ == '__main__':
    print(taglia(sys.argv[1], sys.argv[2:]))
