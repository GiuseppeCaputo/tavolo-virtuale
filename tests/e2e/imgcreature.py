# immagini di default delle creature del bestiario
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
import json
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
def fillk(pg,k,v):
    el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
def avvia(p, barra=False, w=1300, h=800):
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':w,'height':h}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url)
    if not barra: B.evaluate("localStorage.setItem('tv_barra','0')")
    B.wait_for_timeout(500); reg(B,'Zelda','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1500)
    return b,A,B,errs
def tok(pg,nome): return pg.evaluate("n=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name===n);return t?{id:t.id,img:t.img||''}:null})",nome)
with sync_playwright() as p:
    b,A,B,errs=avvia(p)
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200)
    A.fill('#bQty','1'); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1500)
    t=tok(A,'Goblin Tirapiedi'); print('pedina:',t); assert t['img']=='/img/creature/goblin-minion.webp'
    # sulla mappa si vede (il Master e il giocatore)
    for pg in (A,B):
        ok=pg.evaluate("id=>{const f=document.querySelector('#tokens .token[data-id=\"'+id+'\"] img.face');return !!f&&!f.hidden&&f.complete&&f.naturalWidth>0}",t['id']); print('immagine visibile:',ok); assert ok
    A.wait_for_timeout(3000)
    # tolta dalla pedina resta tolta anche dopo aver ricaricato
    A.evaluate("id=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{img:'',imgPath:''}))",t['id']); A.wait_for_timeout(800)
    A.reload(); A.wait_for_timeout(5000); assert tok(A,'Goblin Tirapiedi')['img']=='', 'rimossa: non torna'
    # una creatura già sulla mappa prima di questa versione (senza segno della scena) la riceve
    A.evaluate("()=>Object.keys(localStorage).filter(k=>k.startsWith('tv_imgdef_')).forEach(k=>localStorage.removeItem(k))")
    A.reload(); A.wait_for_timeout(5000); g=tok(A,'Goblin Tirapiedi'); print('dopo la migrazione:',g); assert g['img'].endswith('goblin-minion.webp')
    print('errori',errs); assert not errs
    b.close()
