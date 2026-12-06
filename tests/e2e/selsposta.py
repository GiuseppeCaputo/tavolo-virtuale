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
# Blocco 14: annulla/ripeti, strumento Seleziona, copia/incolla/duplica/elimina
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    def toks(): return A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tokens.map(t=>[t.name,t.x,t.y]).sort()})()")
    def drag(name,dc,dr):
        e=A.locator('#tokens .token:has-text("%s")'%name).first.bounding_box(); z=A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.cam.z*m.grid().size})()")
        A.evaluate('window.__lat=800'); x=e['x']+e['width']/2; y=e['y']+e['height']/2; A.mouse.move(x,y); A.mouse.down(); A.mouse.move(x+dc*z/2,y+dr*z/2,steps=4); A.mouse.move(x+dc*z,y+dr*z,steps=4); A.mouse.up()
        res=[]
        for ms in (100,300,1500):
            A.wait_for_timeout(ms); A.evaluate("(async()=>{const m=await import('/js/gioco/pedine.js');m.renderTokens()})()")
            res.append((toks()[0][1:], A.evaluate("document.querySelector('#tokens .token').style.left"))); print('  dopo',ms,res[-1])
        return res
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(900); A.click('#lPlay'); A.wait_for_timeout(800)
    A.keyboard.press('Escape')
    A.click('#toolBtn'); A.click('#toolMenu [data-tool=select]'); A.wait_for_timeout(200)
    # Seleziona: trascinando una pedina con la rete lenta (lettura per l'annulla) la pedina non deve tornare indietro nell'attesa
    p0=toks()[0][1:]; print('prima',p0); r=drag('',2,1)
    assert all(x==[p0[0]+2,p0[1]+1] for x,_ in r) and len({l for _,l in r})==1
    r=drag('',2,1); assert all(x==[p0[0]+4,p0[1]+2] for x,_ in r)
    print('errori',errs)
