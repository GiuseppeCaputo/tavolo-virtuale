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
    def tk(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.ini').textContent, e.querySelector('.nm').textContent, e.querySelector('.nm').hidden, e.querySelector('.nm').classList.contains('nh')])")
    print('NOMI B:',tk(B)); print('NOMI A:',tk(A))
    print('db pub:',[(t.get('name'),t.get('nv')) for t in col(A,'tokens')],'priv:',[t.get('name') for t in col(A,'tokenPriv')])
    ttok(A,'Guardia'); A.check('#eNv'); A.wait_for_timeout(1200); print('nv on B:',tk(B))
    A.uncheck('#eNv'); A.wait_for_timeout(1200); print('nv off B:',tk(B))
    # combattimento
    A.click('#cbBtn'); A.wait_for_timeout(500); A.click('#cbGo'); A.wait_for_timeout(800)
    inis=A.locator('#cbWin .cbIni')
    names=A.evaluate("[...document.querySelectorAll('#cbWin .cbRow .nmT')].map(e=>e.textContent)"); print('A cb:',names)
    for i,n in enumerate(names):
        A.locator('#cbWin .cbIni').nth(i).fill('20' if 'Marco' in n else '10'); A.locator('#cbWin .cbIni').nth(i).press('Enter'); A.wait_for_timeout(500)
    A.click('#cbNext'); A.wait_for_timeout(1200)
    print('B cb:',B.evaluate("[...document.querySelectorAll('#cbWin .cbRow')].map(e=>e.innerText.replace(/\\n/g,' '))"), 'btn:',B.locator('#cbWin .cbEndTurn').count())
    print('pub combat:',[ [e['name'] for e in c.get('entries',[])] for c in col(A,'combat')])
    B.screenshot(path=OUT+'endturn_B.png')
    B.click('#cbWin .cbEndTurn'); B.wait_for_timeout(1500)
    print('A turno:',A.inner_text('#cbWin .cbTurn'),'| B btn:',B.locator('#cbWin .cbEndTurn').count(),'| req db:',len(col(A,'combatReq')))
    A.click('#cbPrev'); A.wait_for_timeout(1200); print('A indietro:',A.inner_text('#cbWin .cbTurn'),'B btn',B.locator('#cbWin .cbEndTurn').count())
    B.click('#cbWin #cbMin'); B.wait_for_timeout(300); print('pill btn',B.locator('#cbWin .cbPill .cbEndTurn').count()); B.click('#cbWin .cbPill .cbEndTurn'); B.wait_for_timeout(1500); print('dopo pill A:',A.inner_text('#cbWin .cbTurn'))
    A.click('#cbEnd'); A.click('#cbEnd'); A.wait_for_timeout(800)
    # nebbia
    A.click('[data-pane=pMap]'); A.select_option('#fogMode','mano'); A.wait_for_timeout(800); A.click('#fogAllR'); A.wait_for_timeout(1200)
    m=[t for t in col(A,'tokens') if t.get('name')=='Marco il Nano'][0]; mx,my=m['x'],m['y']; print('Marco a',mx,my)
    tool(A,'[data-tool=cover]') if False else None
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('[data-tool=cover]'): A.click('.mgrp[data-g=fog] .mhead')
    A.click('[data-tool=cover]'); A.wait_for_timeout(100)
    x,y=scr(A,(mx+3)*50+25,my*50+25); A.mouse.move(x,y); A.mouse.down(); A.mouse.move(x+3,y+2,steps=2); A.mouse.up(); A.wait_for_timeout(1500)
    fog=[v for v in col(A,'fog')][0]; print('coperta?', str(mx+3)+','+str(my) in fog['cells'], len(fog['cells']))
    def drag(pg,fx,fy,tx,ty):
        a=scr(pg,fx*50+25,fy*50+25); c=scr(pg,tx*50+25,ty*50+25); pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move((a[0]+c[0])/2,(a[1]+c[1])/2,steps=4); pg.mouse.move(*c,steps=4); pg.wait_for_timeout(200)
        bl=pg.evaluate("document.querySelector('#tokens .token.dragging')?.classList.contains('blocked')"); pg.mouse.up(); pg.wait_for_timeout(1500); return bl
    print('drag in nebbia blocked=',drag(B,mx,my,mx+3,my),'toast:',B.evaluate("[...document.querySelectorAll('.toast')].map(t=>t.textContent).slice(-1)"), [ (t['x'],t['y']) for t in col(A,'tokens') if t.get('name')=='Marco il Nano'])
    print('drag libero blocked=',drag(B,mx,my,mx+1,my+1), [ (t['x'],t['y']) for t in col(A,'tokens') if t.get('name')=='Marco il Nano'])
    r=B.evaluate("(async()=>{const m=await import('/js/gioco/pedine.js');const st=await import('/js/gioco/stato.js');const t=st.S.tokens.find(x=>x.name==='Marco il Nano');try{await m.moveTo(t,%d,%d);return 'ok'}catch(e){return 'ERR '+e.message}})()"%(mx+3,my))
    print('server diretto in nebbia:',r)
    print('errori',errs); b.close()
