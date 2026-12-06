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
# Vista 3D sul PC: telecamera e ⚙️ nella barra in alto, sulla stessa riga degli altri pulsanti; niente riquadro
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName','Marco'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    print('2D: telecamera nascosta',not A.is_visible('#viewSel'),'| ⚙️',A.is_visible('#setBtn')); assert not A.is_visible('#viewSel') and A.is_visible('#setBtn')
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    vis=A.evaluate("[...document.querySelectorAll('#toolbar > *')].filter(b=>b.offsetParent).map(b=>[b.id||b.className,Math.round(b.getBoundingClientRect().top)])")
    print('3D, barra:',vis)
    ids=[v[0] for v in vis]; tops=set(v[1] for v in vis); assert 'setBtn' in ids and 'cbBtn' not in ids and 'toolBtn' not in ids and A.is_visible('#viewSel') and len(tops)==1
    print('niente riquadro:',A.locator('#hud3d').count()==0); assert A.locator('#hud3d').count()==0
    print('telecamere:',A.evaluate("[...document.querySelectorAll('#viewSel option')].map(o=>o.textContent)"))
    # barre sopra le pedine: dalle ⚙️ Impostazioni anche in 3D
    on0=A.evaluate("document.getElementById('bars2dBtn').classList.contains('on')"); A.click('#setBtn'); A.click('.setNav [data-s=map]'); A.click('#bars2dBtn'); A.wait_for_timeout(300); on1=A.evaluate("document.getElementById('bars2dBtn').classList.contains('on')")
    A.keyboard.press('Escape'); A.wait_for_timeout(150); print('📊:',on0,'→',on1,'| finestra chiusa con Esc',A.is_hidden('#setWin')); assert on0!=on1 and A.is_hidden('#setWin')
    # combattimento in corso: ⚔ compare anche in 3D
    A.evaluate("document.getElementById('cbBtn').classList.add('live')"); A.wait_for_timeout(100); print('⚔ in 3D durante il combattimento:',A.is_visible('#cbBtn')); assert A.is_visible('#cbBtn')
    A.evaluate("document.getElementById('cbBtn').classList.remove('live')")
    tid_=A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tokens[0].id})()"); A.select_option('#viewSel',tid_); A.wait_for_timeout(1200)
    print('guarda da Marco:',A.evaluate("(async()=>{const m=await import('/js/gioco/modelli3d.js');return m.v3.viewer})()")==tid_)
    A.screenshot(path=OUT+'barra3d.png')
    A.click('#view3dBtn'); A.wait_for_timeout(1500); print('di nuovo 2D: telecamera nascosta',not A.is_visible('#viewSel'))
    print('errori',errs); b.close()
