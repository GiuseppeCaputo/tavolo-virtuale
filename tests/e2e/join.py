import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(1000)
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1000,'height':900}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append(str(e))); routes(A); A.goto('http://localhost:8123/'); A.wait_for_timeout(600)
    A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(600)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(500)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append(str(e))); routes(B); B.goto('http://localhost:8123/'); B.wait_for_timeout(600)
    reg(B,'Marco','m@t.it')
    B.fill('#joinInput','ciao');B.click('#joinForm button');B.wait_for_timeout(300);print('testo a caso:',B.inner_text('#toast'))
    B.fill('#joinInput',url);B.click('#joinForm button');B.wait_for_timeout(700)
    print('dopo aver incollato il link:',B.inner_text('#inviteCard').replace('\n',' | '))
    B.screenshot(path=OUT+'join.png',full_page=True)
    B.click('#joinBtn');B.wait_for_timeout(800);print('entrato:',B.inner_text('#tRole'))
    # solo codice
    C=ctx.new_page(); routes(C); C.goto('http://localhost:8123/'); C.wait_for_timeout(600); reg(C,'Luca','l@t.it')
    C.fill('#joinInput',url.split('=')[1]);C.click('#joinForm button');C.wait_for_timeout(700);C.click('#joinBtn');C.wait_for_timeout(800)
    print('con il solo codice:',C.inner_text('#tRole'))
    A.wait_for_timeout(600);print('membri visti dal Master:',A.inner_text('#memberList').replace('\n',' '))
    print('errori',errs);b.close()
