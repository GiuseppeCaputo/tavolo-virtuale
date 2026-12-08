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
    mostrata=pg.evaluate("[...document.body.children].filter(e=>e.textContent.startsWith('v ')).map(e=>e.textContent)"); print('versione mostrata:',mostrata)
    import json as _j, re as _re
    pub=_j.load(open(PUB+'version.json'))['v']; js=_re.search(r"VERSION = '([^']+)'", open(PUB+'js/versione.js').read())
    assert js and js.group(1)==pub, ('versione.js e version.json diversi o vuoti', pub, js and js.group(1))
    assert mostrata==['v '+pub], mostrata
    print('avviso prima:',pg.evaluate("document.body.innerText.includes('aggiornamento')"))
    orig=open(PUB+'version.json').read()                       # alla fine si rimette com'era
    open(PUB+'version.json','w').write('{ "v": "2099-01-01.1" }\n')
    pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(800)
    avv=pg.evaluate("[...document.body.children].filter(e=>e.textContent.includes('aggiornamento')).map(e=>e.innerText)"); print('avviso dopo una nuova pubblicazione:',avv)
    assert avv and 'Ricarica' in avv[0], avv
    pg.screenshot(path=OUT+'ver.png')
    open(PUB+'version.json','w').write(orig)
    print('errori',errs); b.close()
