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
    def draws_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/draws\\//.test(k)).map(([k,v])=>[v.kind,v.shape||'',v.size||'',(v.pts||[]).length, v.by.slice(0,4)])")
    def pick(pg,sel,g='draw'):
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible(sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        pg.click(sel); pg.wait_for_timeout(100)
    def drag(pg,pts,steps=6):
        x,y=scr(pg,*pts[0]); pg.mouse.move(x,y); pg.mouse.down()
        for (a,b) in pts[1:]:
            x,y=scr(pg,a,b); pg.mouse.move(x,y,steps=steps); pg.wait_for_timeout(30)
    # pedina di Marco in (12,8)
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    A.evaluate("(()=>{const db=JSON.parse(localStorage.fakeDb);for(const k in db) if(k.includes('/tokens/')){db[k].x=12;db[k].y=8};localStorage.fakeDb=JSON.stringify(db);})()")
    A.reload(); B.reload(); A.wait_for_timeout(1200); B.wait_for_timeout(1200)
    B.click('#toolBtn'); B.wait_for_timeout(100)
    print('giocatore: menu visibile',B.is_visible('#toolMenu'),'| gruppi visibili:',B.evaluate("[...document.querySelectorAll('#toolMenu .mgrp')].filter(g=>!g.hidden).map(g=>g.dataset.g)"),'| "disegni di tutti":',B.evaluate("!document.getElementById('eraseAll').hidden"))
    B.keyboard.press('Escape'); B.mouse.click(5,790)
    # il giocatore disegna a mano libera
    pick(B,'[data-tool=draw]'); drag(B,[(700,200),(760,240),(820,220),(880,280)]); B.mouse.up(); B.wait_for_timeout(500)
    print('mano libera del giocatore:',draws_db(B),'| il Master la vede:',A.evaluate("document.querySelectorAll('#drawsLayer .draw').length"))
    # tratto con una pausa di 1,5 s in mezzo: deve restare un solo disegno e la vista non si deve spostare
    pick(A,'[data-tool=draw]'); cam0=A.evaluate("document.getElementById('world').style.transform")
    drag(A,[(700,600),(760,620)]); A.wait_for_timeout(1500); 
    for (a1,b1) in [(800,650),(850,640),(900,700)]: x,y=scr(A,a1,b1); A.mouse.move(x,y,steps=6); A.wait_for_timeout(30)
    A.mouse.up(); A.wait_for_timeout(500)
    print('tratto con pausa: punti',[d[3] for d in draws_db(A) if d[4]!=draws_db(B)[0][4]],'| vista ferma:',cam0==A.evaluate("document.getElementById('world').style.transform"))
    print('trascina del browser bloccato:',A.evaluate("!document.getElementById('mapBg').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}))"),'| selezione bloccata:',A.evaluate("!document.getElementById('emptyText').dispatchEvent(new Event('selectstart',{bubbles:true,cancelable:true}))"))
    A.keyboard.press('Escape')
    # il Master disegna un cono: etichetta mentre disegna
    pick(A,'[data-tool=area][data-shape=cono]'); print('etichetta strumento:',A.inner_text('#toolBtn'))
    drag(A,[(650,500),(800,500)])
    print('etichetta durante il disegno:',A.evaluate("[...document.querySelectorAll('[data-k=tmp] text')].map(t=>t.textContent)"))
    A.mouse.up(); A.wait_for_timeout(500)
    print('dopo il rilascio: etichette',A.evaluate("document.querySelectorAll('#drawsLayer text').length"),'| db',draws_db(A))
    # linea larga 3 m
    A.click('#toolBtn'); A.select_option('#lineW','3'); A.click('[data-tool=area][data-shape=linea]'); A.wait_for_timeout(100)
    drag(A,[(650,600),(650,750)]); A.mouse.up(); A.wait_for_timeout(400)
    print('linea:',[d for d in draws_db(A) if d[1]=='linea'], A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v.shape==='linea').map(v=>v.w)"))
    # emanazione dalla pedina di Marco (cella 12,8 -> centro 625,425)
    pick(A,'[data-tool=area][data-shape=emanazione]'); drag(A,[(625,425),(725,425)]); A.mouse.up(); A.wait_for_timeout(400)
    cx0=B.evaluate("[...document.querySelectorAll('#drawsLayer .draw')].map(g=>g.querySelector('circle')).filter(c=>c&&+c.getAttribute('r')>60).map(c=>c.getAttribute('cx'))")
    # Marco sposta la pedina: l'emanazione la segue
    B.keyboard.press('Escape'); B.wait_for_timeout(100)
    drag(B,[(625,425),(725,425)]); B.mouse.up(); B.wait_for_timeout(600)
    cx1=B.evaluate("[...document.querySelectorAll('#drawsLayer .draw')].map(g=>g.querySelector('circle')).filter(c=>c&&+c.getAttribute('r')>60).map(c=>c.getAttribute('cx'))")
    print('emanazione: centro prima',cx0,'dopo lo spostamento',cx1)
    # gomma: il giocatore prova sul cono del Master, poi sul suo disegno
    pick(B,'[data-tool=erase]')
    x,y=scr(B,760,500); B.mouse.click(x,y); B.wait_for_timeout(300); print('gomma sul cono del Master:',B.inner_text('#toast'))
    x,y=scr(B,820,220); B.mouse.click(x,y); B.wait_for_timeout(400); print('dopo gomma sul proprio:',[d[0] for d in draws_db(B)])
    B.keyboard.press('Escape'); B.wait_for_timeout(100); print('Esc ->',B.inner_text('#toolBtn'))
    A.screenshot(path=OUT+'d_gm.png')
    # ping del giocatore: tieni premuto
    x,y=scr(B,900,300); B.mouse.move(x,y); B.mouse.down(); B.wait_for_timeout(300)
    print('niente anello di attesa:',not B.evaluate("!!document.querySelector('#arrows .hold')")); B.wait_for_timeout(500); B.mouse.up(); B.wait_for_timeout(500)
    print('ping visto dal Master:',A.evaluate("[...document.querySelectorAll('#arrows .ping text')].map(t=>t.textContent)"),'| nel db:',A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"))
    A.screenshot(path=OUT+'d_ping.png')
    # clic veloce: niente ping
    x,y=scr(B,950,350); B.mouse.click(x,y); B.wait_for_timeout(800); print('clic veloce, ping totali nel db:',A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"))
    # il Master cancella i disegni di tutti
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#eraseAll'): A.click('.mgrp[data-g=draw] .mhead')
    A.click('#eraseAll'); A.click('#eraseAll'); A.wait_for_timeout(600); print('dopo "disegni di tutti":',draws_db(A))
    # sfera dal bordo: si trascina dal bordo al lato opposto (150 px = 4,5 m di diametro → raggio 3 m, centro a metà)
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#drawFrom'): A.click('.mgrp[data-g=draw] .mhead')
    A.click('#drawFrom [data-v=e]'); print('menu ancora aperto dopo l\'opzione:',A.is_visible('#toolMenu')); A.click('[data-tool=area][data-shape=sfera]'); A.wait_for_timeout(100)
    drag(A,[(500,300),(650,300)]); A.mouse.up(); A.wait_for_timeout(500)
    sf=A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v.shape==='sfera').map(v=>[v.from,v.size,v.x,v.y])")
    circ=A.evaluate("[...document.querySelectorAll('#drawsLayer .draw circle')].map(c=>[Math.round(+c.getAttribute('cx')),Math.round(+c.getAttribute('r'))]).filter(c=>c[1]>20)")
    print('sfera dal bordo:',sf,'cerchio',circ); assert sf[0][0]=='e' and sf[0][1]==3 and circ[0][0]==600 and circ[0][1]==100
    # cubo dal centro: 2 m di trascinamento = metà lato → lato 4,5 m centrato
    A.click('#toolBtn'); A.wait_for_timeout(100); A.click('#drawFrom [data-v=c]'); A.click('[data-tool=area][data-shape=cubo]'); A.wait_for_timeout(100)
    drag(A,[(800,500),(875,500)]); A.mouse.up(); A.wait_for_timeout(500)
    cu=A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v.shape==='cubo').map(v=>[v.from,v.size])"); print('cubo dal centro:',cu); assert cu[0]==['c',4.5]
    # in 3D: un gruppo per ogni disegno
    A.click('#view3dBtn'); A.wait_for_timeout(2500)
    n3=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.drawGrp?m.v3.drawGrp.children.length:-1)"); print('disegni in 3D:',n3); assert n3==2
    A.screenshot(path=OUT+'d_3d.png'); A.click('#view3dBtn'); A.wait_for_timeout(800)
    # temporaneo: sparisce da solo dopo 15 secondi (e si cancella dal database)
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#drawDur'): A.click('.mgrp[data-g=draw] .mhead')
    A.click('#drawDur [data-v=t]'); A.click('[data-tool=draw]'); A.wait_for_timeout(100)
    drag(A,[(300,600),(350,650),(400,620)]); A.mouse.up(); A.wait_for_timeout(600)
    t0=A.evaluate("document.querySelectorAll('#drawsLayer .draw.temp').length"); tb=B.evaluate("document.querySelectorAll('#drawsLayer .draw.temp').length")
    A.wait_for_timeout(15500); t1=A.evaluate("document.querySelectorAll('#drawsLayer .draw.temp').length"); n=len(draws_db(A))
    print('temporaneo: subito',t0,'(giocatore',tb,') dopo 15 s',t1,'| nel db restano',n); assert t0==1 and tb==1 and t1==0 and n==2
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#drawDur'): A.click('.mgrp[data-g=draw] .mhead')
    A.click('#drawDur [data-v=p]'); A.keyboard.press('Escape')
    B.wait_for_timeout(8000); print('ping cancellato dopo 8 s:',A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"))
    print('errori',errs); b.close()
