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
# In spalla: il Master fa portare una creatura a un personaggio; si muovono insieme
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)
    def pos(name):
        t=[t for t in col(A,'tokens')+col(A,'gmTokens') if t.get('name')==name or (A.evaluate("1") and False)]
        return t
    def db(nm):
        allt=col(A,'tokens')+col(A,'gmTokens'); pr={t['_id']:t for t in col(A,'tokenPriv')}
        for t in allt:
            if t.get('name')==nm or pr.get(t['_id'],{}).get('name')==nm: return t
    def drag(pg,name,dx,dy):
        e=pg.locator('#tokens .token:has-text("%s")'%name).first.bounding_box(); g=pg.evaluate("S=>0") or 0
        z=pg.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return [m.S.cam.z, m.grid().size]})()")
        st=z[0]*z[1]; x=e['x']+e['width']/2; y=e['y']+e['height']/2
        pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x+dx*st/2,y+dy*st/2,steps=4); pg.mouse.move(x+dx*st,y+dy*st,steps=4); pg.mouse.up(); pg.wait_for_timeout(1500)
    newtok('Marco il Nano','Marco'); drag(A,'Marco il Nano',-3,0)
    newtok('Gatto')
    m=db('Marco il Nano'); g=db('Gatto'); print('prima: Marco',(m['x'],m['y']),'Gatto',(g['x'],g['y']))
    # menu del tasto destro sul gatto → In spalla → Marco
    A.click('#tokens .token:has-text("Gatto")', button='right'); A.wait_for_timeout(300)
    print('voce nel menu:',A.is_visible('#tokMenu .tmItem[data-cat=carry]')); A.click('#tokMenu .tmItem[data-cat=carry]'); A.wait_for_timeout(300)
    print('scelte:',A.inner_text('#tokSub').replace('\n',' | ')[:160])
    A.click('#tokSub [data-on]:has-text("Marco il Nano")'); A.wait_for_timeout(1200); A.keyboard.press('Escape')
    g=db('Gatto'); m=db('Marco il Nano'); print('in spalla: carry',g.get('carry')==m['_id'],'posizione',(g['x'],g['y']),'=',(m['x'],m['y']))
    assert g.get('carry')==m['_id'] and (g['x'],g['y'])==(m['x'],m['y'])
    B.wait_for_timeout(800)
    print('2D giocatore: gatto sopra Marco',B.evaluate("[...document.querySelectorAll('#tokens .token.carried')].length"), '| titolo',B.evaluate("document.querySelector('#tokens .token.carried')?.title"))
    A.screenshot(path=OUT+'spalla_gm.png')
    # il giocatore muove Marco: il gatto lo segue
    drag(B,'Marco il Nano',2,1); m=db('Marco il Nano'); g=db('Gatto'); print('dopo la mossa del giocatore: Marco',(m['x'],m['y']),'Gatto',(g['x'],g['y']))
    assert (g['x'],g['y'])==(m['x'],m['y'])
    B.screenshot(path=OUT+'spalla_pl.png')
    # il Master muove Marco
    drag(A,'Marco il Nano',0,2); m=db('Marco il Nano'); g=db('Gatto'); print('dopo la mossa del Master:',(m['x'],m['y']),(g['x'],g['y'])); assert (g['x'],g['y'])==(m['x'],m['y'])
    # 3D: sollevato e senza base
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    r=A.evaluate("(async()=>{const m=await import('/js/gioco/modelli3d.js');return Object.values(m.v3.standees).map(s=>[+s.lift.toFixed(2),+s.scale.toFixed(2),s.grp.children[0].visible])})()"); print('3D [sollevata, scala, base]:',r)
    assert any(x[0]>0 and not x[2] for x in r)
    A.screenshot(path=OUT+'spalla_3d.png'); A.click('#view3dBtn'); A.wait_for_timeout(1500)
    # fa scendere: torna libera accanto
    A.click('#tokens .token.carried', button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=carry]'); A.wait_for_timeout(300)
    A.click('#tokSub [data-off]'); A.wait_for_timeout(1200); A.keyboard.press('Escape')
    g=db('Gatto'); m=db('Marco il Nano'); print('sceso: carry',repr(g.get('carry')),'Gatto',(g['x'],g['y']),'Marco',(m['x'],m['y']))
    assert not g.get('carry') and (g['x'],g['y'])!=(m['x'],m['y'])
    print('errori',errs); b.close()
