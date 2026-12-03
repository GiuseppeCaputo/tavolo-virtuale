import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
F=FAKE
def routes(pg):
    def mk(f):
        return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]:
        pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1100,'height':800}); ctx.add_init_script(NOANIM)
    errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A)
    A.goto('http://localhost:8123/'); A.wait_for_timeout(800)
    print('vista iniziale:',A.evaluate("[...document.querySelectorAll('.view')].find(v=>!v.hidden).id"))
    A.screenshot(path=OUT+'s1_login.png')
    # errore di accesso
    A.fill('#aEmail','x@x.it');A.fill('#aPass','sbagliata');A.click('#authSubmit');A.wait_for_timeout(400)
    print('accesso sbagliato:',A.inner_text('#toast'))
    # registrazione Master
    A.click('[data-auth=register]');A.fill('#aName','Giuseppe');A.fill('#aEmail','giuseppe@test.it');A.fill('#aPass','segreta1');A.fill('#aPass2','segreta1');A.click('#authSubmit');A.wait_for_timeout(1000)
    print('dopo registrazione:',A.evaluate("[...document.querySelectorAll('.view')].find(v=>!v.hidden).id"),'| nome in alto:',A.inner_text('#userName'),'| email di verifica:',A.evaluate('window.__verif'))
    A.fill('#newTableName','La Cripta di Ghiaccio');A.click('#newTableForm button');A.wait_for_timeout(800)
    print('tavolo creato -> vista:',A.evaluate("location.hash"),'| ruolo:',A.inner_text('#tRole'),'| membri:',A.inner_text('#memberList').replace('\n',' '))
    A.click('#mkInv');A.wait_for_timeout(600)
    url=A.inner_text('#invUrl');print('link invito:',url)
    A.screenshot(path=OUT+'s2_table_gm.png')
    # giocatore
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B)
    B.goto(url);B.wait_for_timeout(800)
    print('giocatore, avviso invito:',B.inner_text('#inviteHint'))
    B.click('[data-auth=register]');B.fill('#aName','Marco');B.fill('#aEmail','marco@test.it');B.fill('#aPass','segreta2');B.fill('#aPass2','segreta2');B.click('#authSubmit');B.wait_for_timeout(1200)
    print('scheda invito:',B.inner_text('#inviteCard').replace('\n',' | '))
    B.screenshot(path=OUT+'s3_invite.png')
    B.click('#joinBtn');B.wait_for_timeout(900)
    print('giocatore entrato:',B.evaluate("location.hash"),'| ruolo:',B.inner_text('#tRole'),'| strumenti Master visibili:',B.evaluate("!$('gmTools').hidden") if False else B.evaluate("!document.getElementById('gmTools').hidden"))
    A.wait_for_timeout(800)
    print('il Master vede:',A.inner_text('#memberList').replace('\n',' '))
    # link nuovo: il vecchio smette di valere
    A.click('#newInv');A.click('#newInv');A.wait_for_timeout(700)
    C=ctx.new_page(); routes(C); C.goto(url);C.wait_for_timeout(500)
    C.click('[data-auth=register]');C.fill('#aName','Luca');C.fill('#aEmail','luca@test.it');C.fill('#aPass','segreta3');C.fill('#aPass2','segreta3');C.click('#authSubmit');C.wait_for_timeout(1200)
    print('vecchio link dopo il rinnovo:',C.inner_text('#inviteCard'))
    # allontanare
    A.click('[data-kick]');A.click('[data-kick]');A.wait_for_timeout(1500)
    print('giocatore allontanato -> vista:',B.evaluate("location.hash||'(I miei tavoli)'"),'| lista:',B.inner_text('#tableList')[:80])
    # rinomina ed elimina
    A.fill('#renameInput','Cripta 2');A.click('#renameBtn');A.wait_for_timeout(500);print('rinominato:',A.inner_text('#tName'))
    A.click('#deleteBtn');A.click('#deleteBtn');A.wait_for_timeout(900)
    print('dopo eliminazione:',A.evaluate("location.hash||'(I miei tavoli)'"),'|',A.inner_text('#tableList')[:60])
    # Google + uscita
    A.click('#logoutBtn');A.wait_for_timeout(400);A.click('#googleBtn');A.wait_for_timeout(800)
    print('accesso Google:',A.inner_text('#userName'))
    A.click('#logoutBtn');A.wait_for_timeout(300);A.fill('#aEmail','giuseppe@test.it');A.click('#forgotBtn');A.wait_for_timeout(300);print('reset password:',A.evaluate('window.__reset'),'|',A.inner_text('#toast'))
    print('errori',errs);b.close()
