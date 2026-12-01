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


    def ttok(pg,name): pg.click('[data-pane=pTok]'); pg.click('#tlist .titem:has-text("%s")'%name); pg.wait_for_timeout(400)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)

    newtok('Marco il Nano','Marco'); newtok('Guardia')
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300)
    B.wait_for_timeout(1000)
    # righello del giocatore
    pick(B,'#toolMenu [data-tool=ruler]','x')
    x1,y1=scr(B,125,125); x2,y2=scr(B,425,325)
    B.mouse.move(x1,y1); B.mouse.down(); B.mouse.move((x1+x2)/2,(y1+y2)/2,steps=4); B.mouse.move(x2,y2,steps=4); B.wait_for_timeout(600)
    print('B label:',B.evaluate("[...document.querySelectorAll('#arrows g.rulers text')].map(t=>t.textContent)"))
    print('A vede:',A.evaluate("[...document.querySelectorAll('#arrows g.rulers text')].map(t=>t.textContent)"), A.evaluate("[...document.querySelectorAll('#arrows g.rulers line')].map(l=>l.getAttribute('stroke'))"))
    A.screenshot(path=OUT+'ruler_gm.png')
    B.mouse.up(); B.wait_for_timeout(150); nb=B.evaluate("document.querySelectorAll('#arrows g.rulers text').length")
    B.wait_for_timeout(500); na=A.evaluate("document.querySelectorAll('#arrows g.rulers text').length")
    print('rilasciato: B',nb,'A',na,'db',len(col(A,'rulers'))); assert nb==0 and na==0 and len(col(A,'rulers'))==0
    pick(B,'#toolMenu [data-tool=move]','x')
    # W A S D in 3D: un passo rispetto a dove si guarda (la visuale con il mouse); in 2D i tasti non fanno niente
    def pos(): t=[t for t in col(A,'tokens') if t['name']=='Marco il Nano'][0]; return [t['x'],t['y']]
    p0=pos(); B.keyboard.press('d'); B.wait_for_timeout(600); assert pos()==p0, '2D: i tasti non devono muovere'
    B.click('#view3dBtn'); B.wait_for_timeout(2500); B.evaluate("import('/js/gioco/modelli3d.js').then(m=>{m.v3.yaw=0})")
    B.keyboard.press('w'); B.wait_for_timeout(700); B.keyboard.press('d'); B.wait_for_timeout(700)
    p1=pos(); print('WASD in 3D (guardando a nord):',p0,'→',p1); assert p1==[p0[0]+1,p0[1]-1]
    B.evaluate("import('/js/gioco/modelli3d.js').then(m=>{m.v3.yaw=Math.PI/2})")              # ora guarda a ovest: avanti = x-1
    B.keyboard.press('w'); B.wait_for_timeout(700); p2=pos(); print('guardando a ovest, W:',p2); assert p2==[p1[0]-1,p1[1]]
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    A.evaluate("([a,b,c,d])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','wasd')),{x1:a,y1:b,x2:c,y2:d,t:'wall',open:false,locked:false}))",[ox+p2[0]*gs,oy+(p2[1]-2)*gs,ox+p2[0]*gs,oy+(p2[1]+3)*gs]); B.wait_for_timeout(800)
    B.keyboard.press('w'); B.wait_for_timeout(700); p3=pos(); print('contro il muro:',p3,B.inner_text('#toast')); assert p3==p2
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.deleteDoc(f.doc(f.db,...s.sp('walls','wasd'))))"); B.wait_for_timeout(500)
    B.click('#view3dBtn'); B.wait_for_timeout(800)
    # tiri contro la morte dal giocatore
    rmenu(B,'Marco il Nano'); print('menu B:',B.inner_text('#tokMenu').replace('\n',' | '))
    B.click('#tokMenu .tmItem[data-cat=ds]'); B.wait_for_timeout(200)
    B.click('#tokSub .dsDot.s[data-n="2"]'); B.wait_for_timeout(300); B.click('#tokSub .dsDot.f[data-n="1"]'); B.wait_for_timeout(1200)
    print('menu B dopo:',B.inner_text('#tokMenu').replace('\n',' | '), B.locator('#tokSub .dsDot.on').count())
    B.screenshot(path=OUT+'ds_pl.png'); B.keyboard.press('Escape')
    print('db ds:',[t.get('ds') for t in col(A,'tokens')])
    print('A pips:',A.evaluate("[...document.querySelectorAll('#tokens .token .ds .dsPips')].map(p=>p.title)"))
    # master: 3 successi su guardia e azzera
    rmenu(A,'Guardia'); A.click('#tokMenu .tmItem[data-cat=ds]'); A.wait_for_timeout(200)
    A.click('#tokSub .dsDot.s[data-n="3"]'); A.wait_for_timeout(300); print('stato:',A.inner_text('#tokSub .dsState'))
    A.click('#tokSub .dsDot.f[data-n="3"]'); A.wait_for_timeout(300); print('stato:',A.inner_text('#tokSub .dsState'))
    A.click('#tokSub .dsDot.f[data-n="3"]'); A.wait_for_timeout(300); print('tolto ultimo f:',A.locator('#tokSub .dsDot.f.on').count())
    A.keyboard.press('Escape'); A.wait_for_timeout(1200); A.screenshot(path=OUT+'ds_gm.png')
    # combattimento
    A.click('#cbBtn'); A.wait_for_timeout(500); A.click('#cbWin button:has-text("Inizia")'); A.wait_for_timeout(800); A.screenshot(path=OUT+'ds_cb.png'); B.wait_for_timeout(500); B.screenshot(path=OUT+'ds_cbB.png')
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    A.evaluate("""(async()=>{const m=await import('/js/gioco/modelli3d.js');const v3=m.v3;const ss=Object.values(v3.standees);const cx=ss.reduce((a,s)=>a+s.pos[0],0)/ss.length, cz=ss.reduce((a,s)=>a+s.pos[1],0)/ss.length;v3.free={x:cx+0.4,y:2.6,z:cz+3.4};v3.yaw=0.1;v3.pitch=-0.55;})()""")
    A.wait_for_timeout(1500); print('3d:',A.evaluate("(async()=>{const m=await import('/js/gioco/modelli3d.js');return Object.values(m.v3.standees).map(s=>[s.dsKey,!!s.dsMesh,s.dsMesh&&s.dsMesh.visible, s.dsMesh&&s.dsMesh.position.toArray()])})()")); A.screenshot(path=OUT+'ds3d.png')
    rmenu2=None
    rmenu(A,'Guardia') if False else None
    A.click('#view3dBtn'); A.wait_for_timeout(300)
    # azzera
    rmenu(A,'Guardia'); A.click('#tokMenu .tmItem[data-cat=ds]'); A.wait_for_timeout(200); A.click('#tokSub .dsReset'); A.wait_for_timeout(1200)
    print('dopo azzera:',[ (t['name'],t.get('ds')) for t in col(A,'tokens')])
    print('errori',errs); b.close()
