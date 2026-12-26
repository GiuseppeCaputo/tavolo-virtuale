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
    import re as _re
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    m=_re.match(r"\[data-tool=wall\]\[data-wt=(\w+)\]",sel)
    if not pg.is_visible('#wallType' if m else sel): pg.click('.mgrp[data-g=walls] .mhead')
    if m: pg.select_option('#wallType',m.group(1)); pg.click('#wallUse')
    else: pg.click(sel)
    pg.wait_for_timeout(100)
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
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()

    # ---- Luci in 2D: illuminazione della scena, punti luce del Master, luce delle pedine, muri che fanno ombra
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    # alfa dell'oscurità (0–255) nel centro della casella (cx, cy)
    dark=lambda P,cx,cy: P.evaluate("([x,y])=>{const c=document.getElementById('lightCv');if(!c.style.width)return 0;const b=c.width/parseFloat(c.style.width);return c.getContext('2d').getImageData(Math.floor(x*b),Math.floor(y*b),1,1).data[3]}",[ox+(cx+.5)*gs,oy+(cy+.5)*gs])
    print('scena luminosa: oscurità',dark(B,3,3)); assert dark(B,3,3)==0
    A.click('[data-pane=pMap]'); print('livello disattivato con la luce dinamica spenta:',A.is_disabled('#lightLevel')); assert A.is_disabled('#lightLevel')
    A.check('#dynOn'); A.wait_for_timeout(500); A.select_option('#lightLevel','buia'); A.wait_for_timeout(900)
    print('buia: giocatore',dark(B,3,3),'| Master',dark(A,3,3)); assert dark(B,3,3)==255 and 90<=dark(A,3,3)<=120
    # punto luce del Master (torcia: 6 m intensa + 6 m fioca = 4 + 4 caselle) al centro della casella (10,6)
    tool(A,'[data-tool=light]'); x,y=scr(A,ox+10.5*gs,oy+6.5*gs); A.mouse.click(x,y); A.wait_for_timeout(1000)
    print('punto luce:',[(round(l['x']),round(l['y']),l['b'],l['d']) for l in col(A,'lights')],'| finestra',A.is_visible('#lightPop')); assert len(col(A,'lights'))==1 and A.is_visible('#lightPop')
    near,dim,far=dark(B,12,6),dark(B,16,6),dark(B,20,6)
    print('dalla luce: 2 caselle',near,'| 6 caselle (fioca)',dim,'| 10 caselle',far); assert near<15 and 110<dim<145 and far==255
    # un muro tra la luce e la casella (13,6): ombra dietro il muro, luce davanti
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{t:'wall',x1:ox+12*gs,y1:oy+3*gs,x2:ox+12*gs,y2:oy+10*gs,open:false,locked:false}))""",[ox,oy,gs]); B.wait_for_timeout(900)
    print('muro: davanti',dark(B,11,6),'| dietro',dark(B,13,6)); assert dark(B,11,6)<15 and dark(B,13,6)==255
    # muro lungo che attraversa tutto il cerchio della luce (estremi fuori dal cerchio): dietro, buio ovunque
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w9')),{t:'wall',x1:ox+0*gs,y1:oy+9*gs,x2:ox+28*gs,y2:oy+9*gs,open:false,locked:false}))""",[ox,oy,gs]); B.wait_for_timeout(900)
    behind=[dark(B,cx,10) for cx in range(4,18)]; print('dietro un muro lungo (riga 10):',behind); assert all(v==255 for v in behind)
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.deleteDoc(f.doc(f.db,...s.sp('walls','w9'))))"); B.wait_for_timeout(600)
    # porta aperta nello stesso punto: la luce passa
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{t:'door',x1:ox+12*gs,y1:oy+3*gs,x2:ox+12*gs,y2:oy+10*gs,open:true,locked:false}))""",[ox,oy,gs]); B.wait_for_timeout(900)
    print('porta aperta: dietro',dark(B,13,6)); assert dark(B,13,6)<15
    # cambiare il punto luce dalla sua finestra: lanterna (9 + 9 m)
    A.select_option('#lpPre','lanterna'); A.wait_for_timeout(800); l=col(A,'lights')[0]; print('lanterna:',l['b'],l['d']); assert (l['b'],l['d'])==(9,9)
    print('lanterna, 5 caselle:',dark(B,15,6)); assert dark(B,15,6)<15
    A.click('#lpDel'); A.wait_for_timeout(800); assert col(A,'lights')==[] and dark(B,12,6)==255
    A.keyboard.press('Escape')
    # nessuna «linea» di buio che esce dalla luce: tutto intorno, a 2,5 caselle, è luce intensa
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('lights','L9')),{x:%d,y:%d,b:6,d:6}))"%(ox+20.5*gs,oy+14.5*gs)); B.wait_for_timeout(900)
    import math
    ring=[dark(B,20+2.5*math.cos(a*math.pi/12),14+2.5*math.sin(a*math.pi/12)) for a in range(24)]; print('anello intorno alla luce:',ring); assert max(ring)<15
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.deleteDoc(f.doc(f.db,...s.sp('lights','L9'))))"); B.wait_for_timeout(600)
    # la luce e la scurovisione delle pedine le sceglie solo il Master
    A.evaluate("""([u])=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Brakkar',color:'',x:4,y:12,size:1,owner:u,hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene},{name:'Orco',color:'',x:9,y:12,size:1,owner:'',hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene}]))""",[uid]); A.wait_for_timeout(1200)
    B.click('[data-pane=pTok]'); B.click('#tlist .titem:has-text("Brakkar")'); B.wait_for_timeout(300)
    print('giocatore: campo Luce',B.locator('#eLight').count(),'| Scurovisione',B.locator('#eDark').count()); assert B.locator('#eLight').count()==0 and B.locator('#eDark').count()==0
    # al buio il giocatore non vede l'Orco (il suo personaggio sì)
    vis=lambda n: B.evaluate("(n)=>[...document.querySelectorAll('#tokens .token')].filter(e=>getComputedStyle(e).display!=='none').length",n)
    print('al buio: pedine visibili al giocatore',vis('x'),'(solo la sua)'); assert vis('x')==1
    # il Master dà una torcia a Brakkar: la luce lo segue e l'Orco (a 5 caselle, nella luce fioca) si vede
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('move'))")
    A.click('[data-pane=pTok]'); A.click('#tokens .token:has-text("Brakkar")'); A.wait_for_timeout(300); A.select_option('#eLight','torcia'); A.wait_for_timeout(1200)
    t=[t for t in col(A,'tokens') if t.get('owner')][0]; print('torcia su Brakkar:',t.get('luce'),'| intorno',dark(B,6,12),'| pedine visibili',vis('x')); assert t.get('luce')=={'b':6,'d':6,'k':'torcia'} and dark(B,6,12)<15 and vis('x')==2
    A.select_option('#eLight',''); A.wait_for_timeout(1000)
    # scurovisione 18 m (12 caselle): il buio intorno a Brakkar diventa luce fioca, solo per il suo giocatore
    A.select_option('#eDark','18'); A.wait_for_timeout(1200)
    t=[t for t in col(A,'tokens') if t.get('owner')][0]; print('scurovisione:',t.get('scuro'),'| a 8 caselle',dark(B,12,12),'| a 16',dark(B,20,12),'| Master',dark(A,12,12)); assert t.get('scuro')==18 and 110<dark(B,12,12)<145 and dark(B,20,12)==255 and vis('x')==2
    A.select_option('#eLight','torcia'); A.wait_for_timeout(1000)
    # luce e scurovisione anche dal menu del tasto destro sulla pedina
    tb=A.locator('#tokens .token:has-text("Brakkar")').bounding_box(); A.mouse.click(tb['x']+tb['width']/2,tb['y']+tb['height']/2,button='right'); A.wait_for_timeout(300)
    A.click('.tmItem[data-cat=luce]'); A.wait_for_timeout(300); A.locator('.tmSubBody #eDark').select_option('36'); A.wait_for_timeout(1000)
    t=[t for t in col(A,'tokens') if t.get('owner')][0]; print('dal tasto destro: scurovisione',t.get('scuro')); assert t.get('scuro')==36
    A.keyboard.press('Escape'); A.wait_for_timeout(200)
    # niente cerchi tratteggiati delle luci per il Master
    assert A.locator('#lightsLayer circle.lb, #lightsLayer circle.ld').count()==0
    # scena fioca con la scurovisione di 36 m: per il giocatore la luce fioca diventa intensa
    A.click('[data-pane=pMap]'); A.select_option('#lightLevel','fioca'); A.wait_for_timeout(900)
    print('fioca + scurovisione: a 16 caselle',dark(B,20,12)); assert dark(B,20,12)<15
    A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Brakkar');s.hooks.changeTok(t.id,{scuro:0})})"); A.wait_for_timeout(1200)
    # scena fioca: dove non arriva luce è luce fioca (metà oscurità)
    A.click('[data-pane=pMap]'); A.select_option('#lightLevel','fioca'); A.wait_for_timeout(900)
    print('fioca: lontano',dark(B,20,2),'| vicino alla torcia',dark(B,5,12)); assert 115<dark(B,20,2)<140 and dark(B,5,12)<15
    # linea di vista: la porta chiusa ferma la vista di Brakkar; l'Orco dietro la porta non si vede
    A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Orco');s.hooks.changeTok(t.id,{x:14,y:6})})"); A.wait_for_timeout(600)
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{open:false},{merge:true}))"); B.wait_for_timeout(1000)
    print('porta chiusa: dietro',dark(B,14,6),'| davanti',dark(B,8,9),'| pedine visibili',vis('x'),'| Master',dark(A,14,6)); assert dark(B,14,6)==255 and dark(B,8,9)<200 and vis('x')==1 and dark(A,14,6)<200
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{open:true},{merge:true}))"); B.wait_for_timeout(1000)
    print('porta aperta: dietro',dark(B,14,6),'| pedine visibili',vis('x')); assert dark(B,14,6)<200 and vis('x')==2
    # luce dinamica spenta: tutto come prima, niente buio e niente linea di vista
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{open:false},{merge:true}))"); A.wait_for_timeout(600)
    A.click('[data-pane=pMap]'); A.uncheck('#dynOn'); A.wait_for_timeout(1000)
    print('spenta: dietro la porta',dark(B,14,6),'| pedine visibili',vis('x')); assert dark(B,14,6)==0 and vis('x')==2
    print('errori',errs); assert not errs; b.close()
