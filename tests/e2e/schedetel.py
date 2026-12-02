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
# Telefono: scheda del personaggio e della creatura centrate e grandi quanto lo schermo; sul PC restano com'erano
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); errs=[]
    ctx=b.new_context(viewport={'width':400,'height':820}, has_touch=True, is_mobile=True, device_scale_factor=2)
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#ePlay'); A.wait_for_timeout(500); A.fill('#eName','Brakkar'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    def box(sel): r=A.locator(sel).bounding_box(); return [round(r['x']),round(r['y']),round(r['width']),round(r['height'])]
    A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');m.hooks.openCharSheet(m.S.tokens[0].id)})()"); A.wait_for_timeout(1200)
    s=box('#shWin'); print('scheda personaggio sul telefono:',s); assert s[0]==6 and s[2]==388 and s[3]>780
    A.screenshot(path=OUT+'tel_scheda.png'); A.click('#shX'); A.wait_for_timeout(300)
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    A.click('[data-pane=pTok]'); (A.locator('#tlist .titem.sel:has-text("Goblin")').count() or A.click('#tlist .titem:has-text("Goblin")')); A.wait_for_timeout(400); A.click('#eSheet'); A.wait_for_timeout(900)
    m=box('#mbWin'); print('scheda creatura sul telefono:',m); assert m[0]==6 and m[2]==388 and m[3]>780
    A.screenshot(path=OUT+'tel_creatura.png')
    saved=A.evaluate("Object.keys(localStorage).filter(k=>/tv_(sh|mb)(pos|size)/.test(k))"); print('misure salvate dal telefono:',saved); assert not saved
    # PC: come prima (finestra spostabile della sua misura)
    A.set_viewport_size({'width':1400,'height':850}); A.wait_for_timeout(600)
    m2=box('#mbWin'); print('stessa scheda su schermo largo:',m2); assert m2[2]==480 and m2[3]==600
    print('errori',errs); b.close()
