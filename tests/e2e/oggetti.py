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
    def props_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/props\\//.test(k)).map(([k,v])=>[v.k,v.x,v.y,v.rot,v.s])")
    # pedina di Marco in (2,2) — griglia 50 px
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.evaluate(f"(async()=>{{const db=JSON.parse(localStorage.fakeDb);for(const k in db) if(k.includes('/tokens/')){{db[k].x=12;db[k].y=2}};localStorage.fakeDb=JSON.stringify(db);}})()")
    A.reload(); B.reload(); A.wait_for_timeout(1200); B.wait_for_timeout(1200)
    A.click('#toolBtn'); A.click('.mgrp[data-g=props] .mhead'); A.click('[data-tool=props]'); A.wait_for_timeout(200)
    print('pannello oggetti:',A.is_visible('#propPanel'),'| etichetta:',A.inner_text('#toolBtn'),'| in 2D si piazza in 3D:',A.is_visible('#propIn3d'))
    # gli oggetti si piazzano in 3D (costruisci.py); qui li mette direttamente il codice, con lo stesso aggancio del clic
    def put(k,wx,wy):
        A.evaluate("(async()=>{const m=await import('/js/gioco/oggetti.js');m.build.setKind('%s');const [x,y]=m.build.snap('%s',m.build.rot(),1,%d,%d);m.build.place(x,y);m.build.setKind(null)})()"%(k,k,wx,wy)); A.wait_for_timeout(500)
    put('tavolo',760,240)
    print('tavolo piazzato:',props_db(A))
    print('il giocatore vede oggetti:',B.evaluate("document.querySelectorAll('#propsLayer .pl').length"))
    # in 2D: clic su una casella vuota non piazza niente
    n0=len(props_db(A)); x,y=scr(A,775,525); A.mouse.click(x,y); A.wait_for_timeout(400); assert len(props_db(A))==n0
    # trascina il tavolo di 2 caselle a destra
    x,y=scr(A,750,225); A.mouse.click(x,y); A.wait_for_timeout(200); A.mouse.move(x,y); A.mouse.down()
    for i in range(1,6): x2,y2=scr(A,750+i*20,225); A.mouse.move(x2,y2); A.wait_for_timeout(30)
    A.mouse.up(); A.wait_for_timeout(500); print('dopo trascinamento:',props_db(A),'| barra selezione:',A.is_visible('#propSel'),A.inner_text('#psName'))
    A.keyboard.press('r'); A.wait_for_timeout(400); print('dopo R:',props_db(A))
    A.click('#psB'); A.wait_for_timeout(400); print('dopo ＋:',props_db(A))
    A.keyboard.press('Shift+R'); A.wait_for_timeout(400); print('dopo Maiusc+R:',props_db(A))
    # una cassa nella casella (4,2) accanto alla pedina
    A.keyboard.press('Escape'); put('cassa',725,125)
    print('oggetti:',props_db(A))
    # albero: una casella sola, al centro della casella
    nc=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().size)")
    put('quercia',905,305)
    tr=[p for p in props_db(A) if p[0]=='quercia']; nc2=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().size)")
    print('albero:',tr,'caselle occupate in più:',nc2-nc); assert nc2-nc==1 and tr[0][1]%50==25 and tr[0][2]%50==25
    A.keyboard.press('Escape'); A.keyboard.press('Escape'); A.wait_for_timeout(200); print('strumento dopo 2×Esc:',A.inner_text('#toolBtn'),'| pannello:',A.is_visible('#propPanel'))
    # il giocatore prova a mettere la pedina sulla cassa (casella 4,2)
    x,y=scr(B,625,125); B.mouse.move(x,y); B.mouse.down()
    for i in range(1,6): x2,y2=scr(B,625+i*20,125); B.mouse.move(x2,y2); B.wait_for_timeout(30)
    print('pedina rossa sulla cassa:',B.evaluate("document.querySelector('.token').classList.contains('blocked')"))
    B.screenshot(path=OUT+'o_block.png'); B.mouse.up(); B.wait_for_timeout(400)
    print('avviso:',B.inner_text('#toast'),'| posizione nel db:',B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/tokens/')).map(([k,v])=>[v.x,v.y])"))
    # e in una casella libera sì
    x,y=scr(B,625,125); B.mouse.move(x,y); B.mouse.down()
    for i in range(1,6): x2,y2=scr(B,625,125+i*20); B.mouse.move(x2,y2); B.wait_for_timeout(30)
    B.mouse.up(); B.wait_for_timeout(60)
    print('subito dopo il rilascio (server non ancora risposto) la pedina è in:',B.evaluate("document.querySelector('.token').style.top"))
    B.wait_for_timeout(500)
    print('casella libera:',B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/tokens/')).map(([k,v])=>[v.x,v.y])"))
    tid=B.evaluate("new URLSearchParams(location.search).get('t')"); tk=B.evaluate("document.querySelector('.token').dataset.id")
    print('server, giocatore sulla cassa aggirando il browser:',B.evaluate("import('/js/firebase.js').then(m=>m.chiama('muovi',{tid:'%s',id:'%s',x:14,y:2})).then(r=>'ACCETTATO '+JSON.stringify(r),e=>'RIFIUTATO: '+e.message)"%(tid,tk)))
    A.screenshot(path=OUT+'o_gm.png')
    # elimina con Canc, poi cancella tutto
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('[data-tool=props]'): A.click('.mgrp[data-g=props] .mhead')
    A.click('[data-tool=props]'); x,y=scr(A,725,125); A.mouse.click(x,y); A.wait_for_timeout(200); A.keyboard.press('Delete'); A.wait_for_timeout(400)
    print('dopo Canc:',[p[0] for p in props_db(A)])
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if not A.is_visible('#propsClear'): A.click('.mgrp[data-g=props] .mhead')
    A.click('#propsClear'); A.click('#propsClear'); A.wait_for_timeout(500); print('dopo cancella tutti:',props_db(A))
    # aggancio: sedia a un quarto di casella, calice a un quarto (anche accanto al muro), lanterna e libreria contro il muro
    put('sedia',760,365); se=[p for p in props_db(A) if p[0]=='sedia']; print('sedia:',se); assert se and se[0][1:3]==[763,363]
    put('calice',902,104); ca=[p for p in props_db(A) if p[0]=='calice']; print('calice:',ca); assert ca[0][1:3]==[913,113]
    put('lanterna',825,330); la=[p for p in props_db(A) if p[0]=='lanterna']; print('lanterna:',la); assert la and la[0][1]==825 and la[0][2]==322   # 1,3 m di braccio: il retro sulla linea a 300
    put('libreria',725,440); lb=[p for p in props_db(A) if p[0]=='libreria']; occ=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().has('14,8'))")
    print('libreria:',lb,'| casella occupata:',occ); assert lb and lb[0][1]==725 and 400 < lb[0][2] < 425 and occ
    # forziere: in 3D c'è davvero (prima la copia del modello perdeva le ossa del coperchio e spariva)
    put('forziere',575,425)
    A.keyboard.press('Escape'); A.keyboard.press('Escape'); A.click('#view3dBtn'); A.wait_for_timeout(4000)
    fz=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const T=m.v3.T;const g=m.v3.propGrp.children.find(c=>Math.abs(c.position.x-575*m.k3())<.01);if(!g)return 'manca';g.updateMatrixWorld(true);
      let n=0;g.traverse(o=>{if(o.isSkinnedMesh){n++;o.skeleton.update();}});const b=new T.Box3();g.traverse(o=>{if(o.isMesh){o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);b.union(bb)}});
      return [n, +(b.max.y-b.min.y).toFixed(2)]})""")
    print('forziere in 3D: mesh con ossa, altezza',fz); A.screenshot(path=OUT+'o_3d.png'); assert fz[0]>=1 and fz[1]>.3
    # tiro contro la morte dal sottomenu dei pallini (il giocatore sulla sua pedina): d20 e contatore aggiornato da solo
    B.click('.token', button='right'); B.wait_for_timeout(300); B.click('#tokMenu .tmItem[data-cat=ds]'); B.wait_for_timeout(300); B.click('#tokSub .dsRoll'); B.wait_for_timeout(1500)
    msg=B.inner_text('#toast'); ds=B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/tokens/')).map(([k,v])=>v.ds||null)")
    last=B.evaluate("[...document.querySelectorAll('#rolls .roll')].map(r=>r.innerText.split('\\n').join(' '))[0]||''")
    print('tiro contro la morte:',msg,'| contatore',ds,'| storico',last); assert '💀' in msg and 'Contro la morte' in last and (ds[0] or '20' in msg)
    print('errori',errs); b.close()
