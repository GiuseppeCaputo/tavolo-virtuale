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
# Correzioni: pannello a destra allargabile, raggruppamento in «Aggiungi», niente barra PF nel combattimento, trascinamento 3D invertito
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1400,'height':850}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    def sidew(): return A.evaluate("document.getElementById('side').offsetWidth")
    def drag(dx):
        g=A.locator('#sideGrip').bounding_box(); x=g['x']+g['width']/2; y=g['y']+300
        A.mouse.move(x,y); A.mouse.down(); A.mouse.move(x+dx,y,steps=8); A.mouse.up(); A.wait_for_timeout(300)
    w0=sidew(); drag(-200); w1=sidew(); drag(600); w2=sidew()
    print('pannello: normale',w0,'| allargato',w1,'| rimpicciolito oltre il minimo',w2); assert w0==350 and w1>=545 and w2==350
    drag(-1500); w3=sidew(); print('al massimo:',w3,'(la mappa tiene almeno 320 px)'); assert w3==1400-320
    drag(400); A.reload(); A.wait_for_timeout(1500); w4=sidew(); print('dopo ricarica:',w4); assert 370<w4<1100
    # pedine e bestiario nel pannello largo
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    for i in range(3):
        A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(900); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    A.screenshot(path=OUT+'fix12_largo.png'); print('barra in alto alta',A.evaluate("document.getElementById('toolbar').offsetHeight"))
    A.click('#side .tab[data-pane=pTok]'); A.wait_for_timeout(300); A.click('#addTok'); A.wait_for_timeout(600); A.click('#ePlay'); A.wait_for_timeout(500); A.fill('#eName','Guardia'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    # combattimento solo con la guardia, poi aggiunge i 3 goblin senza raggrupparli
    A.click('#cbBtn'); A.wait_for_timeout(500)
    for c in A.locator('#cbWin .cbPick input').all():
        if c.is_checked(): c.uncheck()
    A.locator('#cbWin .cbPick:has-text("Guardia") input').check(); A.click('#cbGo'); A.wait_for_timeout(1200)
    print('barre PF nella finestra:',A.locator('#cbWin .cbHp').count()); assert A.locator('#cbWin .cbHp').count()==0
    A.click('#cbAdd'); A.wait_for_timeout(500)
    print('casella raggruppa in Aggiungi:',A.is_visible('#cbGroup'),A.is_checked('#cbGroup')); assert A.is_visible('#cbGroup')
    for c in A.locator('#cbWin .cbPick input').all(): c.check()
    A.uncheck('#cbGroup'); A.click('#cbGo'); A.wait_for_timeout(1500)
    rows=A.evaluate("[...document.querySelectorAll('#cbWin .cbRow .nmT')].map(e=>e.innerText)"); print('voci:',rows); assert len(rows)==4
    A.screenshot(path=OUT+'fix12_cb.png')
    A.click('#cbAdd'); A.wait_for_timeout(400); A.click('#cbCancel')
    # 3D: trascinando a destra la visuale gira a destra (yaw cala), in basso guarda in basso
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    get="(async()=>{const m=await import('/js/gioco/modelli3d.js');return [m.v3.yaw,m.v3.pitch]})()"
    y0,p0=A.evaluate(get); A.mouse.move(400,400); A.mouse.down(); A.mouse.move(500,460,steps=10); A.mouse.up(); A.wait_for_timeout(300)
    y1,p1=A.evaluate(get); print('3D: yaw',round(y0,2),'→',round(y1,2),'| pitch',round(p0,2),'→',round(p1,2)); assert y1<y0 and p1<p0
    print('errori',errs); b.close()
