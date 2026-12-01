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
def scr(pg,wx,wy):   # punto della mappa -> schermo
    return pg.evaluate(f"(()=>{{const r=document.getElementById('viewport').getBoundingClientRect();const m=document.getElementById('world').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/);return [r.left+ +m[1]+{wx}*m[3], r.top+ +m[2]+{wy}*m[3]]}})()")
def tool(pg,sel):
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    if not pg.is_visible(sel): pg.click('.mgrp[data-g=walls] .mhead')
    pg.click(sel); pg.wait_for_timeout(100)
def walls_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/walls\\//.test(k)).map(([k,v])=>[k.split('/').pop(),v.t,v.open,v.locked])")
def secrets_db(pg): return pg.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>/secretWalls/.test(k)).length")
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.querySelector('.bars').innerText.replace(/\\n/g,' | '), e.classList.contains('hiddenTok')])")
    def pick(pg,sel,g):
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible(sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        pg.click(sel); pg.wait_for_timeout(150)

    A.click('[data-pane=pTok]'); B.click('[data-pane=pTok]')
    # immagine di prova: un PNG 400x300 rosso con un cerchio blu
    png=A.evaluate("(()=>{const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle='#c00';x.fillRect(0,0,400,300);x.fillStyle='#00f';x.beginPath();x.arc(200,150,80,0,7);x.fill();return c.toDataURL('image/png').split(',')[1]})()")
    import base64; open(OUT+'prova.png','wb').write(base64.b64decode(png))
    def st(pg): return pg.evaluate("Object.keys(JSON.parse(localStorage.fakeSt||'{}')).filter(k=>/\\/tokens\\//.test(k))")
    def faces(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, !e.querySelector('.face').hidden && !!e.querySelector('.face').getAttribute('src'), e.classList.contains('hasImg'), getComputedStyle(e.querySelector('.ini')).display])")
    A.click('#addTok'); A.wait_for_timeout(600); A.click('#tlist .titem.off .tplay'); A.wait_for_timeout(500)
    A.fill('#eName','Orco'); A.press('#eName','Tab'); A.wait_for_timeout(600)
    print('riga immagine (Master):',A.is_visible('#eImg') or A.locator('#eImg').count()==1,'| ✕ visibile:',A.is_visible('#eImgDel'))
    A.set_input_files('#eImg',OUT+'prova.png'); A.wait_for_timeout(500)
    print('finestra di ritaglio aperta:',A.is_visible('#cropBox'))
    # trascina e zoom
    bb=A.locator('#cropCv').bounding_box(); A.mouse.move(bb['x']+150,bb['y']+150); A.mouse.down(); A.mouse.move(bb['x']+100,bb['y']+150,steps=5); A.mouse.up()
    A.fill('#cropZoom','2'); A.dispatch_event('#cropZoom','input'); A.wait_for_timeout(100)
    A.click('#cropOk'); A.wait_for_timeout(1500)
    g=[t for t in col(A,'gmTokens') if t.get('name')=='Orco']
    print('chiusa:',not A.is_visible('#cropBox'),'| gmTokens img:',bool(g and g[0].get('img')),g and g[0].get('imgPath','')[:30],'| file:',len(st(A)))
    sz=A.evaluate("(async()=>{const u=document.querySelector('#tokens .token .face').src;const i=new Image();i.src=u;await i.decode();return [i.naturalWidth,i.naturalHeight]})()")
    print('2D Master:',faces(A),'| dimensione immagine',sz,'| miniatura nella scheda:',A.is_visible('#eThumb'))
    print('giocatore prima di mostrarla:',faces(B))
    A.uncheck('#eHid'); A.wait_for_timeout(900)
    print('giocatore dopo:',faces(B),'| tokens pubblico img:',[bool(t.get('img')) for t in col(A,'tokens')])
    # annulla: nessun nuovo file
    A.set_input_files('#eImg',OUT+'prova.png'); A.wait_for_timeout(400); A.click('#cropCancel'); A.wait_for_timeout(500)
    print('annulla: file',len(st(A)),'| finestra chiusa',not A.is_visible('#cropBox'))
    # sostituisci: il vecchio file si elimina
    old=st(A)
    A.set_input_files('#eImg',OUT+'prova.png'); A.wait_for_timeout(400); A.click('#cropOk'); A.wait_for_timeout(1500)
    new=st(A); print('sostituita: file',len(new),'| vecchio eliminato',old[0] not in new)
    # il giocatore non ha la riga dell'immagine nella scheda della sua pedina
    A.click('#addTok'); A.wait_for_timeout(600); A.click('#tlist .titem.off .tplay'); A.wait_for_timeout(500); A.fill('#eName','Marco il Nano'); A.press('#eName','Tab'); A.wait_for_timeout(400)
    A.select_option('#eOwner',label='Marco'); A.wait_for_timeout(400); A.uncheck('#eHid'); A.wait_for_timeout(900)
    B.click('#tokens .token:has-text("Marco il Nano")'); B.wait_for_timeout(400)
    print('scheda giocatore: riga immagine',B.locator('#editor #eImg').count(),'| barre',B.locator('#editor #barsEd').count())
    # il giocatore prova a cambiare l'immagine nel database: le regole lo vietano (affectedKeys) -> qui solo controllo che la UI non lo permetta
    # vista 3D: la sagoma usa l'immagine
    B.click('#view3dBtn'); B.wait_for_timeout(4000)
    tex=B.evaluate("(()=>{try{const m=window.__v3?null:null;return document.querySelector('#viewport').classList.contains('mode3d')}catch(e){return String(e)}})()")
    print('3D giocatore attivo:',tex)
    B.click('#view3dBtn'); B.wait_for_timeout(800)
    # togli l'immagine
    A.click('#tokens .token:has-text("Orco")'); A.wait_for_timeout(400); A.click('#eImgDel'); A.wait_for_timeout(1200)
    print('tolta: Master',faces(A)[:1],'| giocatore',[f for f in faces(B) if f[0]=='Orco'],'| file',len(st(A)))
    # elimina pedina con immagine: file eliminato
    A.set_input_files('#eImg',OUT+'prova.png'); A.wait_for_timeout(400); A.click('#cropOk'); A.wait_for_timeout(1500)
    n1=len(st(A)); A.click('#eDel'); A.click('#eDel'); A.wait_for_timeout(1000)
    print('elimina pedina: file prima',n1,'dopo',len(st(A)))
    print('errori',errs); b.close()
