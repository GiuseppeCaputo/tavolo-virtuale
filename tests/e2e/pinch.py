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
# Telefono: zoom con due dita (pizzico) sulla mappa 2D e nella vista 3D
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); errs=[]
    ctx=b.new_context(viewport={'width':400,'height':820}, has_touch=True, is_mobile=True, device_scale_factor=2); ctx.add_init_script(NOANIM)
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName','Marco'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    cdp=ctx.new_cdp_session(A)
    def touch(kind, pts): cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i} for i,(x,y) in enumerate(pts)]})
    def pinch(cx,cy,d0,d1,steps=8):
        touch('touchStart',[(cx-d0/2,cy)]); A.wait_for_timeout(30)
        touch('touchMove',[(cx-d0/2,cy),(cx+d0/2,cy)]) if False else None
        touch('touchStart',[(cx-d0/2,cy),(cx+d0/2,cy)]); A.wait_for_timeout(30)
        for i in range(1,steps+1):
            d=d0+(d1-d0)*i/steps; touch('touchMove',[(cx-d/2,cy),(cx+d/2,cy)]); A.wait_for_timeout(25)
        touch('touchEnd',[]); A.wait_for_timeout(300)
    cam="(async()=>{const m=await import('/js/gioco/stato.js');return [m.S.cam.z,m.S.cam.x,m.S.cam.y]})()"
    tok="(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tokens.map(t=>[t.x,t.y])})()"
    vp=A.locator('#viewport').bounding_box(); cx=vp['x']+vp['width']/2; cy=vp['y']+vp['height']/2
    t0=A.evaluate(tok); z0=A.evaluate(cam)[0]
    pinch(cx,cy,60,240); z1=A.evaluate(cam)[0]; print('2D: zoom',round(z0,2),'→',round(z1,2)); assert z1>z0*2.5
    pinch(cx,cy,240,80); z2=A.evaluate(cam)[0]; print('2D: zoom indietro',round(z1,2),'→',round(z2,2)); assert z2<z1/2
    # pizzico partito sopra una pedina: la pedina non si sposta
    e=A.locator('#tokens .token').first.bounding_box(); pinch(e['x']+e['width']/2+20,e['y']+e['height']/2,40,200)
    print('pedina ferma dopo il pizzico:',A.evaluate(tok),'(prima',t0,')'); assert A.evaluate(tok)==t0
    # un dito: sposta la vista
    c1=A.evaluate(cam); touch('touchStart',[(cx,cy)]); [ (touch('touchMove',[(cx+i*10,cy+i*5)]),A.wait_for_timeout(20)) for i in range(1,8)]; touch('touchEnd',[]); A.wait_for_timeout(300)
    c2=A.evaluate(cam); print('un dito sposta la vista: x',round(c1[1]),'→',round(c2[1])); assert c2[1]>c1[1]+40 and abs(c2[0]-c1[0])<1e-6
    # pizzico lento (più del «tieni premuto»): niente ping
    def pinch_slow(cx,cy,d0,d1):
        touch('touchStart',[(cx-d0/2,cy)]); A.wait_for_timeout(30); touch('touchStart',[(cx-d0/2,cy),(cx+d0/2,cy)])
        for i in range(1,16): d=d0+(d1-d0)*i/15; touch('touchMove',[(cx-d/2,cy),(cx+d/2,cy)]); A.wait_for_timeout(120)
        A.wait_for_timeout(800); touch('touchEnd',[]); A.wait_for_timeout(1200)
    pinch_slow(cx,cy,80,160)
    pings=A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"); rings=A.locator('#arrows .hold').count()
    print('ping dopo un pizzico lento:',pings,'| anelli',rings); assert pings==0 and rings==0
    # tanti giocatori: restano su una riga (scorrono di lato)
    A.evaluate("(()=>{const b=document.getElementById('people');for(const n of ['Emanuele Mesiani','Defteros','giuseppecaputo1994','Nicola De Sanctis'])b.insertAdjacentHTML('beforeend','<span class=\"pp\"><i></i><b>'+n+'</b></span>')})()")
    hh=A.evaluate("document.getElementById('head').offsetHeight"); print('intestazione del pannello alta',hh,'px con 5 giocatori'); assert hh<50
    # tieni premuto un dito: il ping parte, senza anello di caricamento
    touch('touchStart',[(cx+60,cy+60)]); A.wait_for_timeout(350); ring=A.locator('#arrows .hold, .hold3').count(); A.wait_for_timeout(500); touch('touchEnd',[]); A.wait_for_timeout(600)
    pings=A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"); print('tieni premuto: ping',pings,'| anello',ring); assert pings==1 and ring==0
    A.wait_for_timeout(8500)
    A.screenshot(path=OUT+'pinch_2d.png')
    # 3D
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    ics=A.evaluate("[...document.querySelectorAll('#toolbar > *')].filter(b=>b.offsetParent).map(b=>b.id||b.dataset.ic)"); print('3D telefono, colonna:',ics)
    assert 'setBtn' in ics and A.evaluate("!!document.querySelector('#toolbar > .selWrap.v3Only').offsetParent")
    A.screenshot(path=OUT+'pinch_hud.png')
    # telecamera libera: il pizzico avvicina davvero la telecamera (prima stringeva il campo visivo)
    fov="(async()=>{const m=await import('/js/gioco/modelli3d.js');return m.v3.viewer?[m.v3.fov,m.v3.yaw]:[m.v3.free.y,m.v3.yaw]})()"
    f0=A.evaluate(fov); pinch(cx,cy,60,240); f1=A.evaluate(fov); print('3D: zoom',round(f0[0],2),'→',round(f1[0],2),'| rotazione invariata',round(f0[1],3)==round(f1[1],3)); assert f1[0]<f0[0] and round(f0[1],3)==round(f1[1],3)
    pinch_slow(cx,cy,80,160)
    pings=A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/pings/')).length"); print('3D: ping dopo un pizzico lento:',pings); assert pings==0
    A.screenshot(path=OUT+'pinch_3d.png')
    print('errori',errs); b.close()
