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
# Telefono: finestra del combattimento, riduci a icona e riapri (fluttuante e agganciata)
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); errs=[]
    ctx=b.new_context(viewport={'width':400,'height':820}, has_touch=True, is_mobile=True, device_scale_factor=2)
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.fill('#eName','Marco il Nano'); A.press('#eName','Tab'); A.select_option('#eOwner',label='Marco'); A.wait_for_timeout(300); A.uncheck('#eHid'); A.wait_for_timeout(700)
    A.click('#addTok'); A.wait_for_timeout(600); A.fill('#eName','Guardia'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    A.click('#cbBtn'); A.wait_for_timeout(500)
    # riduci durante la preparazione (combattimento non ancora iniziato): era qui che si rompeva
    A.tap('#cbMin'); A.wait_for_timeout(600); pre=A.evaluate("(()=>{const w=document.getElementById('cbWin');return [w.classList.contains('min'),!!w.querySelector('.cbPill'),w.querySelector('.cbPill')?.innerText,w.querySelectorAll('.cbPick').length]})()")
    print('preparazione ridotta:',pre); assert pre[0] and pre[1] and pre[3]==0; A.screenshot(path=OUT+'cbtel_prep.png')
    A.tap('#cbMax'); A.wait_for_timeout(500); A.click('#cbGo'); A.wait_for_timeout(1200)
    for inp in A.locator('#cbWin .cbIni').all():
        if not inp.input_value(): inp.fill('12'); inp.dispatch_event('change'); A.wait_for_timeout(400)
    A.tap('#cbNext'); A.wait_for_timeout(1200)
    def st(pg): return pg.evaluate("(()=>{const w=document.getElementById('cbWin'),r=w.getBoundingClientRect();return {win:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],hidden:w.hidden,min:w.classList.contains('min'),pill:!!w.querySelector('.cbPill'),rows:w.querySelectorAll('.cbRow').length}})()")
    for pg,nm in [(A,'Master'),(B,'giocatore')]:
        pg.wait_for_timeout(800); print(nm,'aperta:',st(pg)); pg.screenshot(path=OUT+'cbtel_'+nm+'1.png')
        o=st(pg); assert o['win'][0]==6 and o['win'][2]==388 and o['win'][1]>200, 'in fondo alla mappa, larga quanto lo schermo'
        pg.tap('#cbMin'); pg.wait_for_timeout(800); o=st(pg); print(nm,'dopo riduci:',o); pg.screenshot(path=OUT+'cbtel_'+nm+'2.png'); assert o['min'] and o['pill'] and o['win'][3]<60
        pg.tap('#cbMax'); pg.wait_for_timeout(600); o=st(pg); print(nm,'riaperta:',o); assert not o['min'] and o['rows']==2
    # riduci anche in «Aggiungi»
    A.tap('#cbAdd'); A.wait_for_timeout(400); A.tap('#cbMin'); A.wait_for_timeout(500); print('aggiunta ridotta:',A.inner_text('#cbWin .cbPill')); A.tap('#cbMax'); A.wait_for_timeout(400); A.tap('#cbCancel'); A.wait_for_timeout(400)
    # 3D (Master): riduci e riapri
    A.evaluate("document.getElementById('view3dBtn').click()"); A.wait_for_timeout(4000)
    A.tap('#cbMin'); A.wait_for_timeout(800); o=st(A); print('3D dopo riduci:',o); assert o['pill']; A.screenshot(path=OUT+'cbtel_3d.png')
    print('pulsanti in alto liberi:',A.evaluate("(()=>{const r=document.getElementById('view3dBtn').getBoundingClientRect();const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el && el.closest('#view3dBtn')!==null})()"))
    # PC: finestra come prima
    A.set_viewport_size({'width':1300,'height':800}); A.wait_for_timeout(500); A.tap('#cbMax'); A.wait_for_timeout(600); print('schermo largo:',st(A))
    print('errori',errs); b.close()
