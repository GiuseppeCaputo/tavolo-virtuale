#!/usr/bin/env python3
# Icone viste dall'alto dei modelli 3D, per la mappa 2D e il pannello degli oggetti.
# Uso (dopo costruisci.mjs):  python3 icone.py
# Disegna ogni modello di public/modelli dall'alto, inquadrato esattamente sulla sua misura vista dall'alto
# (vis del catalogo: x = larghezza dell'immagine, z = altezza, +z verso il basso come nella mappa) e scrive
# public/modelli/icone/<id>.webp (256 px sul lato lungo, sfondo trasparente).
import os, re, json, io, base64, threading, functools, http.server, socketserver
from PIL import Image
from playwright.sync_api import sync_playwright

QUI = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(QUI))
PUB = os.path.join(ROOT, 'public'); OUT = os.path.join(PUB, 'modelli', 'icone'); PORTA = 8141
THREE = os.path.join(ROOT, 'tests', 'node_modules', 'three', 'build', 'three.module.js')
os.makedirs(OUT, exist_ok=True)
cat = open(os.path.join(PUB, 'js', 'gioco', 'catalogo3d.js'), encoding='utf-8').read()
MODELLI = [json.loads(r) for r in re.findall(r'^  (\{.*\}),$', cat, re.M)]

h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=PUB); h.log_message = lambda *a: None
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORTA), h); threading.Thread(target=srv.serve_forever, daemon=True).start()

PAGINA = '''<!DOCTYPE html><html><head><script type="importmap">{"imports":{"three":"/__three.js"}}</script></head><body><script type="module">
import * as T from 'three';
import { GLTFLoader } from '/js/vendor/three/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/js/vendor/three/libs/meshopt_decoder.module.js';
const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
const R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); R.outputColorSpace = T.SRGBColorSpace;
window.icona = async (id, W, D) => {
  const g = await L.loadAsync('/modelli/' + id + '.gltf');
  g.scene.traverse(n => { if (n.isMesh && n.material && n.material.alphaTest) n.material.side = T.DoubleSide; });
  const sc = new T.Scene(); sc.add(g.scene);
  sc.add(new T.HemisphereLight(0xffffff, 0x8a7a66, 2.4)); const d = new T.DirectionalLight(0xffffff, 1.6); d.position.set(-2, 8, -3); sc.add(d);
  const S = 256, w = W >= D ? S : Math.max(8, Math.round(S * W / D)), h = D >= W ? S : Math.max(8, Math.round(S * D / W));
  R.setSize(w, h);
  const cam = new T.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, .01, 100);
  cam.position.set(0, 50, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  R.setClearColor(0, 0); R.render(sc, cam);
  return R.domElement.toDataURL('image/png');
};
window.pronto = true;
</script></body></html>'''

# Contorno scuro (e alone chiaro per gli oggetti sottili o piccoli) disegnato dentro l'icona: prima lo faceva il CSS
# con drop-shadow, che sul telefono rallentava molto lo spostamento della mappa. Margine PAD per lato
# (lo stesso ICON_PAD di oggetti.js, che allarga l'immagine della stessa quantità).
PAD = .08
def contorno(im, chiaro):
    from PIL import ImageFilter
    w, h = im.size; px, py = round(w * PAD), round(h * PAD)
    tela = Image.new('RGBA', (w + 2 * px, h + 2 * py), (0, 0, 0, 0)); tela.paste(im, (px, py))
    a = tela.getchannel('A'); r = max(2, round(max(w, h) * .012))
    def strato(col, rad, blur, forza):
        m = a.filter(ImageFilter.MaxFilter(rad * 2 + 1)).filter(ImageFilter.GaussianBlur(blur))
        m = m.point(lambda v: min(255, int(v * forza)))
        s = Image.new('RGBA', tela.size, col); s.putalpha(m); return s
    base = Image.new('RGBA', tela.size, (0, 0, 0, 0))
    base = Image.alpha_composite(base, strato((0, 0, 0, 255), r + 1, r * 1.2, .75))
    if chiaro: base = Image.alpha_composite(base, strato((255, 244, 214, 255), r, r * .6, 1.0))
    base = Image.alpha_composite(base, strato((0, 0, 0, 255), max(1, r // 2), .6, 1.0))
    return Image.alpha_composite(base, tela)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'])
    pg = b.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/__icone.html', lambda r: r.fulfill(body=PAGINA, headers={'Content-Type': 'text/html'}))
    pg.route('**/__three.js', lambda r: r.fulfill(path=THREE, headers={'Content-Type': 'application/javascript'}))
    pg.goto('http://127.0.0.1:%d/__icone.html' % PORTA); pg.wait_for_function('window.pronto')
    tot = 0
    for m in MODELLI:
        W, D = max(m['vis'][0], .05), max(m['vis'][1], .05)
        url = pg.evaluate('([i,w,d])=>icona(i,w,d)', [m['id'], W, D])
        im = Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')
        im = contorno(im, m.get('pass') or max(W, D) < .6)
        f = os.path.join(OUT, m['id'] + '.webp'); im.save(f, 'WEBP', quality=85, method=6); tot += os.path.getsize(f)
    print(len(MODELLI), 'icone,', round(tot / 1024), 'KB', '| errori', errs[:3])
    b.close()
srv.shutdown()
