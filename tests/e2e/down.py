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
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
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


    def ttok(pg,name): pg.click('[data-pane=pTok]'); (pg.locator('#tlist .titem.sel:has-text("%s")'%name).count() or pg.click('#tlist .titem:has-text("%s")'%name)); pg.wait_for_timeout(400)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)

    newtok('Marco il Nano','Marco'); newtok('Guardia')
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300)
    rmenu(A,'Marco il Nano')
    print('menu categorie:',A.inner_text('#tokMenu').replace('\n',' | '),'| sottomenu visibile',A.is_visible('#tokSub'))
    A.click('#tokMenu .tmItem[data-cat=conds]'); A.wait_for_timeout(200); print('sottomenu dopo il clic:',A.is_visible('#tokSub'),A.locator('#tokSub .cchip').count())
    A.screenshot(path=OUT+'menu.png')
    for c in ['prono','avvelenato','spaventato','affascinato','indebolimento','stordito','trattenuto']: A.click('#tokSub .cchip[data-c=%s]'%c); A.wait_for_timeout(120)
    A.keyboard.press('Escape')
    ttok(A,'Guardia'); hp=A.locator('#barsEd input').first; hp.fill('0'); hp.press('Enter'); A.wait_for_timeout(1000)
    A.screenshot(path=OUT+'down2d.png')
    ttok(A,'Guardia'); A.check('#eHid'); A.wait_for_timeout(1500); print('nascosta: scheda ancora aperta',A.is_visible('#editor'),A.input_value('#eName'))
    A.uncheck('#eHid'); A.wait_for_timeout(1500); print('mostrata: scheda ancora aperta',A.is_visible('#editor'),A.input_value('#eName'))
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    A.evaluate("""(async()=>{const m=await import('/js/gioco/modelli3d.js');const v3=m.v3;const ss=Object.values(v3.standees);const cx=ss.reduce((a,s)=>a+s.pos[0],0)/ss.length, cz=ss.reduce((a,s)=>a+s.pos[1],0)/ss.length;v3.free={x:cx+0.4,y:2.6,z:cz+3.4};v3.yaw=0.1;v3.pitch=-0.55;})()""")
    A.wait_for_timeout(1500); A.screenshot(path=OUT+'down3d.png')
    A.click('[data-pane=pTok]'); (A.locator('#tlist .titem.sel:has-text("Guardia")').count() or A.click('#tlist .titem:has-text("Guardia")')); A.wait_for_timeout(300)
    hp=A.locator('#barsEd input').first; hp.fill('6'); hp.press('Enter'); A.wait_for_timeout(2000); A.screenshot(path=OUT+'up3d.png')
    A.mouse.click(400,450,button='right'); A.wait_for_timeout(400)
    print('menu 3D:',A.is_visible('#tokMenu'), A.inner_text('#tokMenu') if A.is_visible('#tokMenu') else '')
    # tasto destro in 3D su una sagoma
    A.click('#view3dBtn'); A.wait_for_timeout(500)
    print('errori',errs); b.close()
