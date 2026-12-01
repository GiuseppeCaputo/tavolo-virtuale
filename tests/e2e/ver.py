import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); routes(pg)
    pg.goto('http://localhost:8123/'); pg.wait_for_timeout(800)
    print('versione mostrata:',pg.evaluate("[...document.body.children].filter(e=>e.textContent.startsWith('v ')).map(e=>e.textContent)"))
    print('avviso prima:',pg.evaluate("document.body.innerText.includes('aggiornamento')"))
    orig=open(PUB+'version.json').read()                       # alla fine si rimette com'era
    open(PUB+'version.json','w').write('{ "v": "2099-01-01.1" }\n')
    pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(800)
    print('avviso dopo una nuova pubblicazione:',pg.evaluate("[...document.body.children].filter(e=>e.textContent.includes('aggiornamento')).map(e=>e.innerText)"))
    pg.screenshot(path=OUT+'ver.png')
    open(PUB+'version.json','w').write(orig)
    print('errori',errs); b.close()
