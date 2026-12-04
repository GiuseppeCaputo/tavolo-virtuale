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
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.querySelector('.bars').innerText.replace(/\\n/g,' | '), e.classList.contains('hiddenTok')])")
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()

    # ---- Animazioni: numeri dei danni e pedine che camminano (visti dal giocatore B e dal Master A)
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    # muro verticale tra la colonna 3 e la 4, dalla riga 0 alla 4 (si passa sotto, dalla riga 5)
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{t:'wall',x1:ox+4*gs,y1:oy,x2:ox+4*gs,y2:oy+5*gs,open:false,locked:false}))""",[ox,oy,gs])
    A.evaluate("""([u])=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([
       {name:'Orco',color:'',x:2,y:2,size:1,owner:'',hp:20,maxHp:20,ca:12,bars:[],hidden:false,scene:s.S.scene},
       {name:'Brakkar',color:'',x:8,y:8,size:1,owner:u,hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene}]))""",[uid]); A.wait_for_timeout(1500)
    nums=lambda P: P.evaluate("[...document.querySelectorAll('#tokens .dmgNum')].map(e=>e.textContent)")
    # Master: 3 clic veloci su − dell'Orco → un solo numero «−3»
    A.click('[data-pane=pTok]'); A.click('#tokens .token:has-text("Orco")'); A.wait_for_timeout(300)
    A.evaluate("(async()=>{for(let i=0;i<3;i++){document.querySelector('#hpRow .bm').click();await new Promise(r=>setTimeout(r,180))}})()")
    A.wait_for_timeout(200); na=nums(A); print('Master, 3 clic:',na); assert na==['−3']
    A.wait_for_timeout(1500); nb=nums(B); print('giocatore (PF del mostro nascosti):',nb); assert nb==[]
    # PF del personaggio del giocatore: lui vede il numero
    A.evaluate("""import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Brakkar');s.hooks.changeTok(t.id,{hp:22})}))"""); B.wait_for_timeout(900)
    nb=nums(B); print('giocatore, danni al suo personaggio:',nb); assert '−8' in nb
    # l'Orco va a terra: il giocatore vede «A terra!»
    A.evaluate("""import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Orco');s.hooks.changeTok(t.id,{hp:0})})"""); B.wait_for_timeout(900)
    nb=nums(B); print('a terra:',nb); assert any('A terra' in n for n in nb)
    B.wait_for_timeout(1500)
    # l'Orco si sposta dall'altra parte del muro: il giocatore lo vede scivolare in linea retta (3 tappe: partenza, metà, arrivo),
    # il Master che lo trascina no
    tid_of=lambda n: A.evaluate("(n)=>import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.name===n).id)",n)
    walk=lambda P,n: P.evaluate("(i)=>{const e=[...document.querySelectorAll('#tokens .token')].find(e=>e.dataset.id===i);const a=e.getAnimations().filter(a=>a.effect.getKeyframes().some(k=>k.transform&&k.transform.includes('translate')));return a.length?a[0].effect.getKeyframes().map(k=>k.transform):[]}",tid_of(n))
    tok=A.locator('#tokens .token:has-text("Orco")').bounding_box(); tx,ty=scr(A,ox+6.5*gs,oy+2.5*gs)
    A.mouse.move(tok['x']+tok['width']/2,tok['y']+tok['height']/2); A.mouse.down(); A.mouse.move(tx,ty,steps=8); A.mouse.up(); A.wait_for_timeout(150)
    wa=walk(A,'Orco'); B.wait_for_timeout(200); wb=walk(B,'Orco')
    print('Master (che trascina):',wa,'| giocatore:',wb); assert wa==[] and len(wb)==3 and wb[0].startswith('translate(-') and wb[0].endswith(', 0px)')
    assert wb[-1]=='none' and ', 0px)' in wb[1]          # dritta: nessuno spostamento in verticale
    B.wait_for_timeout(1000)
    pos=A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Orco');return [t.x,t.y]})"); print('arrivato:',pos); assert pos==[6,2]
    # barra dello zoom (Master): + avvicina, − allontana, il cursore va dove si vuole
    z=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.cam.z)")
    z0=z(); A.click('#zIn'); z1=z(); A.click('#zOut'); A.click('#zOut'); z2=z()
    A.evaluate("(()=>{const r=document.getElementById('zRange');r.value=100;r.dispatchEvent(new Event('input'))})()"); z3=z()
    print('zoom: +',round(z0,2),'→',round(z1,2),'| − −',round(z2,2),'| barra in cima',round(z3,2)); assert z1>z0 and z2<z0 and abs(z3-4)<.01
    A.evaluate("(()=>{const r=document.getElementById('zRange');r.value=60;r.dispatchEvent(new Event('input'))})()")
    # animazioni spente (solo per il giocatore): niente cammino, niente numeri
    B.click('#toolBtn'); B.click('.mgrp[data-g=view] .mhead'); B.click('#animBtn'); B.keyboard.press('Escape'); B.wait_for_timeout(200)
    A.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Brakkar');p.moveTo(t,9,8);s.hooks.changeTok(t.id,{hp:12})}))"); B.wait_for_timeout(200)
    print('spente: tappe',walk(B,'Brakkar'),'numeri',nums(B)); assert walk(B,'Brakkar')==[] and nums(B)==[]
    print('errori',errs); assert not errs; b.close()
