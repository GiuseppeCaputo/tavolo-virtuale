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
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def props_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/props\\//.test(k)).map(([k,v])=>[v.k,v.x,v.y,v.rot,v.s])")
    # pedina di Marco in (2,2) — griglia 50 px
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.evaluate(f"(async()=>{{const db=JSON.parse(localStorage.fakeDb);for(const k in db) if(k.includes('/tokens/')){{db[k].x=12;db[k].y=2}};localStorage.fakeDb=JSON.stringify(db);}})()")
    A.reload(); B.reload(); A.wait_for_timeout(1200); B.wait_for_timeout(1200)
    # in 2D niente strumento oggetti: si mettono e si modificano solo in 3D
    A.click('#toolBtn'); A.wait_for_timeout(100); print('gruppo oggetti nel menu 2D:',A.locator('.mgrp[data-g=props]').count()); assert A.locator('.mgrp[data-g=props]').count()==0; A.keyboard.press('Escape')
    # gli oggetti si piazzano in 3D (costruisci.py); qui li mette direttamente il codice, con lo stesso aggancio del clic
    def put(k,wx,wy):
        A.evaluate("(async()=>{const m=await import('/js/gioco/oggetti.js');m.build.setKind('%s');const [x,y]=m.build.snap('%s',m.build.rot(),1,%d,%d);m.build.place(x,y);m.build.setKind(null)})()"%(k,k,wx,wy)); A.wait_for_timeout(500)
    put('tavolo',760,240)
    print('tavolo piazzato:',props_db(A))
    print('il giocatore vede oggetti:',B.evaluate("document.querySelectorAll('#propsLayer .pl').length"))
    # una cassa nella casella (4,2) accanto alla pedina
    put('cassa',725,125)
    print('oggetti:',props_db(A))
    # albero: una casella sola, al centro della casella
    nc=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().size)")
    put('quercia',905,305)
    tr=[p for p in props_db(A) if p[0]=='quercia']; nc2=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().size)")
    print('albero:',tr,'caselle occupate in più:',nc2-nc); assert nc2-nc==1 and tr[0][1]%50==25 and tr[0][2]%50==25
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
    A.evaluate("(async()=>{const f=await import('/js/firebase.js');const st=await import('/js/gioco/stato.js');for(const o of st.S.props) await f.deleteDoc(f.doc(f.db,...st.sp('props',o.id)))})()"); A.wait_for_timeout(500)
    # aggancio: sedia a un quarto di casella, calice a un quarto (anche accanto al muro), lanterna e libreria contro il muro
    put('sedia',760,365); se=[p for p in props_db(A) if p[0]=='sedia']; print('sedia:',se); assert se and se[0][1:3]==[763,363]
    put('calice',902,104); ca=[p for p in props_db(A) if p[0]=='calice']; print('calice:',ca); assert ca[0][1:3]==[913,113]
    put('lanterna',825,330); la=[p for p in props_db(A) if p[0]=='lanterna']; print('lanterna:',la); assert la and la[0][1]==825 and la[0][2]==322   # 1,3 m di braccio: il retro sulla linea a 300
    put('libreria',725,440); lb=[p for p in props_db(A) if p[0]=='libreria']; occ=A.evaluate("import('/js/gioco/oggetti.js').then(m=>m.propCells().has('14,8'))")
    print('libreria:',lb,'| casella occupata (solo in parte: la pedina ci può stare):',occ); assert lb and lb[0][1]==725 and 400 < lb[0][2] < 425 and not occ
    # forziere: in 3D c'è davvero (prima la copia del modello perdeva le ossa del coperchio e spariva)
    put('forziere',575,425)
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    fz=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const T=m.v3.T;const g=m.v3.propGrp.children.find(c=>Math.abs(c.position.x-575*m.k3())<.01);if(!g)return 'manca';g.updateMatrixWorld(true);
      let n=0;g.traverse(o=>{if(o.isSkinnedMesh){n++;o.skeleton.update();}});const b=new T.Box3();g.traverse(o=>{if(o.isMesh){o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);b.union(bb)}});
      return [n, +(b.max.y-b.min.y).toFixed(2)]})""")
    print('forziere in 3D: mesh con ossa, altezza',fz); A.screenshot(path=OUT+'o_3d.png'); assert fz[0]>=1 and fz[1]>.3
    # la lanterna ha la sua fiamma animata (fiamme3d.js); il tempo delle fiamme avanza
    fl=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const g=m.v3.propGrp.children.find(c=>Math.abs(c.position.x-825*m.k3())<.01);if(!g)return null;let n=0,t=0;g.traverse(o=>{if(o.isMesh&&o.material&&o.material.isShaderMaterial&&o.material.uniforms.uTime){n++;t=o.material.uniforms.uTime.value}});return [n,t]})""")
    A.wait_for_timeout(400); fl2=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{let t=0;m.v3.propGrp.traverse(o=>{if(o.isMesh&&o.material&&o.material.isShaderMaterial&&o.material.uniforms.uTime)t=o.material.uniforms.uTime.value});return t})")
    print('lanterna: fiamme',fl,'| tempo poi',round(fl2,2)); assert fl and fl[0]==1
    # tiro contro la morte dal sottomenu dei pallini (il giocatore sulla sua pedina): d20 e contatore aggiornato da solo
    B.click('.token', button='right'); B.wait_for_timeout(300); B.click('#tokMenu .tmItem[data-cat=ds]'); B.wait_for_timeout(300); B.click('#tokSub .dsRoll'); B.wait_for_timeout(1500)
    msg=B.inner_text('#toast'); ds=B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/tokens/')).map(([k,v])=>v.ds||null)")
    last=B.evaluate("[...document.querySelectorAll('#rolls .roll')].map(r=>r.innerText.split('\\n').join(' '))[0]||''")
    print('tiro contro la morte:',msg,'| contatore',ds,'| storico',last); assert '💀' in msg and 'Contro la morte' in last and (ds[0] or '20' in msg)
    print('errori',errs); b.close()
