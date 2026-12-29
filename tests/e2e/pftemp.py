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
    B.wait_for_timeout(1200)
    print('btn B:',B.is_visible('#shBtn'),'btn A:',A.is_visible('#shBtn'))
    B.click('#shBtn'); B.wait_for_timeout(1000)
    def fillk(pg,k,v):
        el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
    def selk(pg,k,v): pg.select_option('#shWin [data-k="%s"]'%k, v); pg.wait_for_timeout(150)
    def sheet(): return col(B,'sheets')[0]
    def thp(): return max([t.get('thp',0) for t in col(B,'tokenPriv')+col(B,'tokens') if 'hp' in t] or [0])   # i PF temporanei stanno sulla pedina
    def hp(): return [t for t in col(B,'tokenPriv')+col(B,'tokens') if 'hp' in t][0]['hp']
    fillk(B,'nome','Brakkar'); fillk(B,'classes.0.n','Barbaro'); fillk(B,'classes.0.lv','7'); fillk(B,'ab.cos',16)
    B.wait_for_timeout(1200)
    assert B.locator('#shWin .shDef').count()==0
    fillk(B,'dres','veleno'); fillk(B,'dimm','paura'); B.wait_for_timeout(1000)
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(500)
    d=B.inner_text('#shWin .shDef').replace('\n',' '); print('difese:',d); assert 'Res. veleno' in d and 'Imm. paura' in d and 'Vuln' not in d, d
    big=lambda: int(B.inner_text('#shWin .shStat.hp .big'))
    h0=big(); print('PF:',h0)
    B.click('#shThp'); B.wait_for_timeout(200); B.fill('#shWin .shThpIn','8'); B.press('#shWin .shThpIn','Enter'); B.wait_for_timeout(600)
    t=B.inner_text('#shThp'); print('temp:',t); assert t=='+8 temp', t
    for _ in range(3): B.click('#shWin [data-hp="-1"]'); B.wait_for_timeout(300)
    B.wait_for_timeout(900); print('dopo 3 danni:',big(),thp()); assert big()==h0 and thp()==5
    B.fill('#shWin .shHpIn',str(h0-10)); B.press('#shWin .shHpIn','Enter'); B.wait_for_timeout(1200)
    print('dopo 10 danni:',big(),thp()); assert big()==h0-5 and thp()==0
    assert B.inner_text('#shThp')=='+ temp'
    B.click('#shWin [data-hp="1"]'); B.wait_for_timeout(500); assert big()==h0-4
    B.click('#shThp'); B.fill('#shWin .shThpIn','6'); B.press('#shWin .shThpIn','Enter'); B.wait_for_timeout(500)
    B.locator('#shWin .shVitals').screenshot(path=OUT+'pftemp.png'); B.evaluate("document.querySelector('#shWin .shBody').scrollTop=0"); B.screenshot(path=OUT+'pftemp_full.png')
    B.wait_for_timeout(600)                      # il campo dei PF temporanei si chiude e la scheda si ridisegna
    B.click('#shLong'); B.wait_for_timeout(150); B.click('#shLong'); B.wait_for_timeout(1200)
    assert not thp() and big()==h0, (thp(), big())
    print('errori',errs); b.close()
