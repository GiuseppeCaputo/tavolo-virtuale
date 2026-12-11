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
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    # menu: scegliendo il muro di carne anche le porte diventano di carne (e tornando alla pietra, legno)
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#wallType'): A.click('.mgrp[data-g=walls] .mhead'); A.wait_for_timeout(150)
    A.select_option('#wallType','wall'); opts=A.evaluate("[...document.querySelectorAll('#wallSt option')].map(o=>o.value)"); assert 'carne' in opts and 'membrana' in opts, opts
    A.select_option('#wallSt','carne'); st=json.loads(A.evaluate("localStorage.tv_stilemuri")); print('stili dopo «carne»:',st); assert st['p']=='carne'
    A.select_option('#wallSt','pietra'); st=json.loads(A.evaluate("localStorage.tv_stilemuri")); assert st['p']=='legno', st
    A.select_option('#wallSt','membrana'); st=json.loads(A.evaluate("localStorage.tv_stilemuri")); assert st['p']=='membrana', st
    A.keyboard.press('Escape')
    # stanza: muri di carne con una porta di carne, muri di membrana con una porta di membrana
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const W=(id,x1,y1,x2,y2,ty,st)=>f.setDoc(f.doc(f.db,...s.sp('walls',id)),{x1,y1,x2,y2,t:ty,st,open:false,locked:false});
      return Promise.all([W('w1',300,300,500,300,'wall','carne'),W('d1',500,300,600,300,'door','carne'),W('w2',600,300,800,300,'wall','carne'),
        W('w3',800,300,800,700,'wall','membrana'),W('d2',800,700,700,700,'door','membrana'),W('w4',700,700,300,700,'wall','membrana'),W('w5',300,700,300,300,'wall','carne')]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    print('muri nel db:',len(walls_db(A)))
    A.click('#view3dBtn'); A.wait_for_timeout(3000)
    info=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>(m.v3.slidingDoors||[]).map(p=>[p.userData.wallId,!!p.userData.apri,p.userData.at]))"); print('porte in 3D (id, si apre da sola, stato):',info)
    assert sorted(info)==[['d1',True,0],['d2',True,0]], info
    A.screenshot(path=OUT+'carne_chiusa.png')
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['d1','d2'].map(id=>f.updateDoc(f.doc(f.db,...s.sp('walls',id)),{open:true}))))", tid)
    A.wait_for_timeout(350)
    mid=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>(m.v3.slidingDoors||[]).map(p=>Math.round(p.userData.at*100)/100))"); print('a metà apertura:',mid)
    assert all(0<a<.97 for a in mid), 'la porta deve aprirsi piano, non di colpo'
    A.wait_for_timeout(3200)
    info=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>(m.v3.slidingDoors||[]).map(p=>[p.userData.wallId,Math.round(p.userData.at*100)/100]))"); print('dopo l\'apertura:',info)
    assert all(a>.95 for _,a in info), info
    A.screenshot(path=OUT+'carne_aperta.png')
    print('errori',errs); assert not errs; b.close()
