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
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    def props_db(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/props/')).map(([k,v])=>[v.k,v.x,v.y,v.rot||0])")
    # 3D: Costruisci
    A.click('#view3dBtn'); A.wait_for_timeout(2500)
    # telecamera libera che guarda giù (prima lo faceva il pulsante «Dall'alto», tolto)
    A.evaluate("Promise.all([import('/js/gioco/modelli3d.js'),import('/js/gioco/stato.js')]).then(([m,s])=>{const v=m.v3,k=m.k3(),b=s.S.board;v.viewer='';v.free={x:b.w*k/2,y:Math.max(b.w,b.h)*k*.9,z:b.h*k/2};v.yaw=0;v.pitch=-Math.PI/2+.001})"); A.wait_for_timeout(400)
    A.click('#build3dBtn'); A.wait_for_timeout(300)
    print('3D: pannello',A.is_visible('#propPanel'),'lista',A.is_visible('#propPal'),'| scelti',A.locator('#propPal button.on').count()); assert A.is_visible('#propPal') and A.locator('#propPal button.on').count()==0
    cv=A.locator('#c3d').bounding_box(); cx,cy=cv['x']+cv['width']*.5, cv['y']+cv['height']*.5
    cats=A.locator('#propCats button').count(); A.click('#propCats [data-c=piante]'); pl=A.inner_text('#propCatName'),A.locator('#propPal button').count()
    A.click('#propPal [data-k=quercia]'); on1=A.locator('#propPal button.on').count(); A.click('#propPal [data-k=quercia]'); on2=A.locator('#propPal button.on').count()
    sc=A.evaluate("(()=>{const p=document.getElementById('propPal'),w=document.getElementById('propPanel');return [p.scrollHeight<=p.clientHeight+1, w.scrollHeight<=w.clientHeight+1]})()")
    print('categorie:',cats,pl,'| scelta: clic',on1,'riclic',on2,'| niente barre (29 piante):',sc); assert cats==7 and pl[1]==29 and on1==1 and on2==0 and sc==[True,True]
    # senza oggetto scelto il clic non piazza niente
    A.mouse.click(cx,cy); A.wait_for_timeout(400); assert props_db()==[]
    A.click('#propCats [data-c=mobili]'); A.click('#propPal [data-k=tavolo]')
    A.mouse.move(cx,cy); A.mouse.move(cx+3,cy+2); A.wait_for_timeout(1500)
    gh=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const g=m.v3.scene.children.find(c=>c.userData.styled!==undefined);return g?[g.children.length>0,g.userData.bad]:null})")
    print('fantasma:',gh); assert gh and gh[0] and gh[1]==False
    A.mouse.click(cx+3,cy+2); A.wait_for_timeout(1200); pr=props_db(); print('piazzato:',pr); assert len(pr)==1 and pr[0][0]=='tavolo'
    # di nuovo nello stesso posto: rosso (sbatte)
    A.mouse.move(cx+5,cy+3); A.wait_for_timeout(300)
    bad=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const g=m.v3.scene.children.find(c=>c.userData.styled!==undefined);return g&&g.userData.bad})"); print('sopra il tavolo:',bad); assert bad==True
    # calice puntando il tavolo: ci va sopra
    A.click('#propCats [data-c=oggetti]'); A.click('#propPal [data-k=calice]'); A.mouse.move(cx+4,cy+2); A.wait_for_timeout(1200); A.mouse.click(cx+4,cy+2); A.wait_for_timeout(1500)
    lift=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const c=m.v3.propGrp.children.map(g=>+g.position.y.toFixed(2));return c})"); print('altezze in 3D:',lift,props_db()); assert len(props_db())==2 and max(lift)>.5
    # tasto destro: niente più scelto; clic sul tavolo: selezionato con la barra
    A.mouse.click(cx+300,cy+200,button='right'); A.wait_for_timeout(200); assert A.locator('#propPal button.on').count()==0
    A.mouse.click(cx-8,cy+8); A.wait_for_timeout(600); print('barra:',A.is_visible('#propSel'),A.inner_text('#psName') if A.is_visible('#propSel') else '')
    # trascina l'oggetto selezionato
    p0=props_db(); A.mouse.move(cx-8,cy+8); A.mouse.down(); A.mouse.move(cx+60,cy+8,steps=6); A.mouse.move(cx+120,cy+8,steps=6); A.mouse.up(); A.wait_for_timeout(1200)
    p1=props_db(); print('spostato:',p0,'→',p1); assert p0!=p1
    # Alt + rotella: ruota di 15°
    A.keyboard.down('Alt'); A.mouse.wheel(0,100); A.keyboard.up('Alt'); A.wait_for_timeout(900); print('ruotato:',props_db())
    A.keyboard.press('Control+z'); A.wait_for_timeout(600); print('annulla:',props_db())
    # barra: più grande, R, Canc; poi «Cancella tutti gli oggetti» (due clic)
    A.click('#psB'); A.wait_for_timeout(600); A.keyboard.press('r'); A.wait_for_timeout(600); print('＋ e R:',props_db()); assert any(p[0]=='tavolo' and p[3]==45 for p in props_db())
    A.keyboard.press('Delete'); A.wait_for_timeout(600); print('Canc:',props_db()); assert [p[0] for p in props_db()]==['calice']
    A.click('#propsClear'); A.click('#propsClear'); A.wait_for_timeout(700); print('cancella tutti:',props_db()); assert props_db()==[]
    A.screenshot(path=OUT+'costruisci.png')
    A.keyboard.press('Escape'); A.keyboard.press('Escape'); A.wait_for_timeout(300); print('Esc: strumento',A.evaluate("import('/js/gioco/stato.js').then(m=>m.S.tool)"))
    print('errori',errs); assert not errs; b.close()
