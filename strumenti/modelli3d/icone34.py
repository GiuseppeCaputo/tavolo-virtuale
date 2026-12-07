#!/usr/bin/env python3
# Icone di tre quarti degli oggetti di scena, per il pannello degli oggetti (la mappa 2D usa quelle dall'alto, icone.py).
# Uso:  python3 icone34.py      (serve Python con Playwright e le dipendenze delle prove: cd tests && npm i)
# Apre il tavolo da gioco con il Firebase finto delle prove, passa al 3D e disegna ogni oggetto (modelli del catalogo e
# oggetti fatti a mano) leggermente dall'alto e di lato, con la stessa luce; scrive public/modelli/icone34/<id>.webp
# (160 × 160 px, sfondo trasparente).
import os, sys, io, base64
QUI = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(QUI))
sys.path.insert(0, os.path.join(ROOT, 'tests')); sys.path.insert(0, os.path.join(ROOT, 'tests', 'e2e'))
from percorsi import *
import esegui
from PIL import Image
from playwright.sync_api import sync_playwright
OUTD = os.path.join(ROOT, 'public', 'modelli', 'icone34'); os.makedirs(OUTD, exist_ok=True)
F=FAKE
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
def scr(pg,wx,wy):   # punto della mappa -> schermo
    return pg.evaluate(f"(()=>{{const r=document.getElementById('viewport').getBoundingClientRect();const m=document.getElementById('world').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/);return [r.left+ +m[1]+{wx}*m[3], r.top+ +m[2]+{wy}*m[3]]}})()")
def tool(pg,sel):
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    if not pg.is_visible(sel): pg.click('.mgrp[data-g=walls] .mhead')
    pg.click(sel); pg.wait_for_timeout(100)
def walls_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/walls\\//.test(k)).map(([k,v])=>[k.split('/').pop(),v.t,v.open,v.locked])")
# Vista 3D sul PC: telecamera e ⚙️ nella barra in alto, sulla stessa riga degli altri pulsanti; niente riquadro

JS = """async ([k, S]) => {
  const m = await import('/js/gioco/modelli3d.js'), o = await import('/js/gioco/oggetti.js'), T = m.v3.T;
  if (!window.__R) { window.__R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); window.__R.outputColorSpace = T.SRGBColorSpace; window.__R.toneMapping = T.ACESFilmicToneMapping; window.__R.toneMappingExposure = 1.05; }
  const R = window.__R; R.setSize(S, S); R.setClearColor(0, 0);
  const sc = new T.Scene();
  sc.add(new T.HemisphereLight(0xfff4e0, 0x5a4a38, 2.2));
  const d = new T.DirectionalLight(0xffffff, 2.2); d.position.set(3, 6, 4); sc.add(d);
  const d2 = new T.DirectionalLight(0xbfd4ff, .6); d2.position.set(-4, 3, -2); sc.add(d2);
  const G = m.buildProp({ id: 'icona_' + k, k, x: 0, y: 0, rot: 0, s: 1 }, 0);
  G.position.set(0, 0, 0); G.rotation.set(0, 0, 0); G.scale.setScalar(1); sc.add(G);
  for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 50)); const bb = new T.Box3().setFromObject(G); if (!bb.isEmpty()) { await new Promise(r => setTimeout(r, 120)); break; } }
  G.traverse(n => { if (n.isMesh && n.material && n.material.isShaderMaterial) n.visible = false; });   // fiamme animate: su sfondo trasparente farebbero un riquadro nero
  G.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(G), c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
  const cam = new T.PerspectiveCamera(26, 1, .01, 500);
  const dir = new T.Vector3(.9, .75, 1.25).normalize(), rad = sz.length() / 2;
  const dist = rad / Math.sin(13 * Math.PI / 180) * 1.02;
  cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c); cam.updateProjectionMatrix();
  R.render(sc, cam);
  return R.domElement.toDataURL('image/png');
}"""

esegui.server()
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append(str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','Icone');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500); A.click('#view3dBtn'); A.wait_for_timeout(4000)
    ks=A.evaluate("import('/js/gioco/oggetti.js').then(o=>o.PROP_CATS.flatMap(c=>c[3]))")
    if len(sys.argv)>1: ks=[k for k in ks if k in sys.argv[1:]]   # solo gli oggetti indicati (es.: python3 icone34.py candeliere)
    tot=0
    for k in ks:
        url=A.evaluate(JS,[k,320])
        im=Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')
        bb=im.getbbox()
        if bb:   # ritaglia ai bordi dell'oggetto e lo rimette quadrato, con un po' di margine
            im=im.crop(bb); s=int(max(im.size)*1.08); t=Image.new('RGBA',(s,s),(0,0,0,0)); t.paste(im,((s-im.size[0])//2,(s-im.size[1])//2)); im=t
        im=im.resize((160,160),Image.LANCZOS)
        f=os.path.join(OUTD,k+'.webp'); im.save(f,'WEBP',quality=86,method=6); tot+=os.path.getsize(f)
    print(len(ks),'icone,',round(tot/1024),'KB | errori',errs[:3])
    b.close()
