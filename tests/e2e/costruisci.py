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
    print('categorie:',cats,pl,'| scelta: clic',on1,'riclic',on2,'| niente barre (29 piante):',sc); assert cats==12 and pl[1]==29 and on1==1 and on2==0 and sc==[True,True]
    # senza oggetto scelto il clic non piazza niente
    A.mouse.click(cx,cy); A.wait_for_timeout(400); assert props_db()==[]
    A.click('#propCats [data-c=mobili]'); A.click('#propPal [data-k=tavolo]')
    A.mouse.move(cx,cy); A.mouse.move(cx+3,cy+2)
    # il modello si scarica: su GitHub a volte ci mette più di un secondo e mezzo
    for _ in range(30):
        A.wait_for_timeout(250)
        if A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const g=m.v3.scene.children.find(c=>c.userData.styled!==undefined);return !!(g&&g.children.length)})"): break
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
    # Ctrl: posizione libera, e resta lì (prima la sedia tornava in griglia)
    def full(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/props/')).map(([k,v])=>[v.k,v.x,v.y,v.rot||0,v.s,v.v])")
    A.click('#propCats [data-c=mobili]'); A.click('#propPal [data-k=sedia]')
    A.keyboard.down('Control'); A.mouse.move(cx+37,cy+23); A.mouse.move(cx+38,cy+23); A.wait_for_timeout(900); A.mouse.click(cx+38,cy+23); A.keyboard.up('Control'); A.wait_for_timeout(2000)
    se=full(); snap=A.evaluate("([x,y])=>import('/js/gioco/oggetti.js').then(m=>m.build.snap('sedia',0,1,x,y))",[se[0][1],se[0][2]])
    print('Ctrl libero:',se,'agganciato sarebbe',snap); assert len(se)==1 and se[0][5]==2 and [se[0][1],se[0][2]]!=snap
    # duplica (Ctrl+D): la sedia passa in mano con la stessa rotazione, il clic piazza la copia
    A.mouse.click(cx+300,cy+200,button='right'); A.wait_for_timeout(200)
    A.mouse.click(cx+38,cy+23); A.wait_for_timeout(500); A.click('#psR'); A.wait_for_timeout(700)
    A.mouse.click(cx+38,cy+23); A.wait_for_timeout(400); A.keyboard.press('Control+d'); A.wait_for_timeout(300)
    kd=A.evaluate("import('/js/gioco/oggetti.js').then(m=>[m.build.kind(),m.build.rot(),m.build.sel()])"); print('duplica:',kd); assert kd==['sedia',45,None]
    A.mouse.move(cx+150,cy+100); A.mouse.move(cx+151,cy+100); A.wait_for_timeout(500); A.mouse.click(cx+151,cy+100); A.wait_for_timeout(1200)
    du=full(); print('copie:',du); assert len(du)==2 and all(d[0]=='sedia' and d[3]==45 for d in du)
    # muro: la libreria si gira da sola con il retro contro il muro, da tutti e due i lati
    G=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size,s.S.board.w,s.S.board.h]})"); ox,oy,gs,bw,bh=G; y0=oy+round((bh/2-oy)/gs-3)*gs; ox=ox+round((bw*.6-ox)/gs-6)*gs
    A.evaluate("([a,b,c,d])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','wtest')),{x1:a,y1:b,x2:c,y2:d,t:'wall',open:false,locked:false}))",[ox,y0,ox+12*gs,y0]); A.wait_for_timeout(800)
    def toScr(x,y): return A.evaluate("([x,y])=>import('/js/gioco/modelli3d.js').then(m=>{const k=m.k3(),v=new m.v3.T.Vector3(x*k,0,y*k).project(m.v3.camera),r=m.v3.renderer.domElement.getBoundingClientRect();return [r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]})",[x,y])
    A.mouse.click(cx+300,cy+200,button='right'); A.wait_for_timeout(200)
    A.click('#propPal [data-k=libreria]'); r0=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.build.rot())"); print('rotazione azzerata cambiando oggetto:',r0); assert r0==0
    for side,dy in (('sud',.45),('nord',-.45)):
        sx,sy=toScr(ox+6.3*gs,y0+dy*gs); A.mouse.move(sx,sy); A.mouse.move(sx+1,sy); A.wait_for_timeout(700); print(side,round(sx),round(sy)); A.mouse.click(sx+1,sy); A.wait_for_timeout(900)
    lib=[d for d in full() if d[0]=='libreria']; print('librerie sul muro:',lib,'muro y',y0); assert len(lib)==2 and sorted(d[3] for d in lib)==[0,180] and all(abs(d[2]-y0)<gs*.6 and d[2]!=y0 for d in lib)
    # con un oggetto in mano il clic su un oggetto già messo piazza, non seleziona; R gira subito il fantasma
    A.click('#propPal [data-k=tavolo]'); n0=len(full())
    sx,sy=toScr(ox+8.5*gs,y0+1.5*gs); A.mouse.move(sx,sy); A.mouse.move(sx+1,sy); A.wait_for_timeout(1200)
    A.keyboard.press('r'); gr=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const g=m.v3.scene.children.find(c=>c.userData.styled!==undefined);return Math.round(-g.rotation.y*180/Math.PI)})"); print('R subito sul fantasma:',gr); assert gr==45
    A.keyboard.press('Shift+R'); A.wait_for_timeout(200)
    sx,sy=toScr(ox+6.3*gs,y0+.45*gs+gs*.2); A.mouse.move(sx,sy); A.mouse.move(sx+1,sy); A.wait_for_timeout(500); A.mouse.click(sx+1,sy); A.wait_for_timeout(900)
    sel=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.build.sel())"); print('clic sopra la libreria con il tavolo in mano:',len(full())-n0,'nuovi, selezionato',sel); assert len(full())==n0+1 and sel is None
    A.screenshot(path=OUT+'costruisci.png')
    A.keyboard.press('Escape'); A.keyboard.press('Escape'); A.wait_for_timeout(300); print('Esc: strumento',A.evaluate("import('/js/gioco/stato.js').then(m=>m.S.tool)"))
    # telecamera libera: la rotella si avvicina fino quasi al pavimento; tornando al 3D riparte da lì
    y0=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.free.y)")
    for i in range(80): A.mouse.wheel(0,-100)
    A.wait_for_timeout(500); y1=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.free.y)"); print('zoom:',round(y0,2),'→',round(y1,2)); assert y1<0.3
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{m.v3.free.x+=1.5;m.v3.yaw=.7})"); c0=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.free.x,m.v3.free.y,m.v3.free.z,m.v3.yaw].map(v=>+v.toFixed(2)))")
    A.click('#view3dBtn'); A.wait_for_timeout(500); A.click('#view3dBtn'); A.wait_for_timeout(1500)
    c1=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.free.x,m.v3.free.y,m.v3.free.z,m.v3.yaw].map(v=>+v.toFixed(2)))"); print('telecamera ricordata:',c0,c1); assert c0==c1
    print('errori',errs); assert not errs; b.close()
