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
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName','Orco');A.press('#eName','Tab');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    A.evaluate("(t=>{const db=JSON.parse(localStorage.fakeDb);for(const k in db) if(k.includes('/tokens/')){ if(db[k].name==='Orco'){db[k].x=13;db[k].y=6} else {db[k].x=11;db[k].y=10} };localStorage.fakeDb=JSON.stringify(db);})()")
    # stanza: muri a U con una porta, un forziere, una colonna, la pedina di Marco e un orco
    A.evaluate("""(t=>{const db=JSON.parse(localStorage.fakeDb);const P='tables/'+t+'/';
      const W=(id,x1,y1,x2,y2,ty)=>db[P+'walls/'+id]={x1,y1,x2,y2,t:ty,open:false,locked:false};
      W('w1',300,200,800,200,'wall');W('w2',300,200,300,600,'wall');W('w3',800,200,800,600,'wall');W('w4',300,600,500,600,'wall');W('d1',500,600,600,600,'door');W('w5',600,600,800,600,'wall');
      db[P+'props/p1']={k:'forziere',x:650,y:275,rot:0,s:1};db[P+'props/p2']={k:'colonna',x:425,y:325,rot:0,s:1};db[P+'props/p3']={k:'braciere',x:725,y:525,rot:0,s:1};
      db[P+'board/main']={w:1500,h:1000,grid:{size:50,ox:0,oy:0,show:true}};
      localStorage.fakeDb=JSON.stringify(db);})('%s')"""%tid)
    A.reload(); B.reload(); A.wait_for_timeout(1500); B.wait_for_timeout(1500)
    # Master: vista 3D, telecamera libera
    A.click('#view3dBtn'); A.wait_for_timeout(2500)
    print('Master 3D: canvas',A.evaluate("!!document.querySelector('#c3d') && getComputedStyle(document.querySelector('#c3d')).display"),'| pulsante',A.inner_text('#view3dBtn'),'| chi guarda:',A.evaluate("[...document.querySelectorAll('#viewSel option')].map(o=>o.textContent)"))
    A.screenshot(path=OUT+'v3_gm.png')
    # giocatore: guarda dalla sua pedina
    B.click('#view3dBtn'); B.wait_for_timeout(2500)
    print('giocatore 3D: chi guarda:',B.evaluate("[...document.querySelectorAll('#viewSel option')].map(o=>o.textContent)"))
    B.screenshot(path=OUT+'v3_pl.png')
    # il giocatore punta il pavimento davanti a sé e clicca: si sposta passando dal server
    before=[(t['x'],t['y']) for t in col(A,'tokens') if t['name']=='Marco il Nano']
    B.mouse.move(650,640); B.wait_for_timeout(300)
    print('casella puntata (etichetta visibile):',B.evaluate("!!document.querySelector('#c3d')"))
    B.mouse.down(); B.wait_for_timeout(80); B.mouse.up(); B.wait_for_timeout(1200)
    after=[(t['x'],t['y']) for t in col(A,'tokens') if t['name']=='Marco il Nano']
    print('spostamento in 3D:',before,'->',after,'| avviso:',B.inner_text('#toast'))
    B.screenshot(path=OUT+'v3_pl2.png')
    # ping tenendo premuto
    B.mouse.move(500,600); B.mouse.down(); B.wait_for_timeout(800); B.mouse.up(); B.wait_for_timeout(600)
    print('ping dal 3D: nel db',len(col(A,'pings')),'| visto dal Master in 3D?',A.evaluate("document.querySelectorAll('#arrows .ping').length"))
    A.mouse.click(210,500); A.wait_for_timeout(700)
    print('Master clicca la porta in 3D: aperta =',[w['open'] for w in col(A,'walls') if w['t']=='door'])
    A.wait_for_timeout(1500); A.screenshot(path=OUT+'v3_door.png')
    A.mouse.click(411,380); A.wait_for_timeout(500)
    print('Master clicca la sagoma: selezionata?',A.inner_text('#toast'),'| scheda aperta:',A.evaluate("!document.getElementById('editor').hidden"))
    # Master, telecamera libera: trascina l'orco di due caselle sul pavimento
    def scr3(cx,cy): return A.evaluate("([x,y])=>import('/js/gioco/modelli3d.js').then(m=>{const k=m.k3(),v=new m.v3.T.Vector3(x*k,.6,y*k).project(m.v3.camera),r=m.v3.renderer.domElement.getBoundingClientRect();return [r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]})",[cx,cy])
    def scrF(cx,cy): return A.evaluate("([x,y])=>import('/js/gioco/modelli3d.js').then(m=>{const k=m.k3(),v=new m.v3.T.Vector3(x*k,0,y*k).project(m.v3.camera),r=m.v3.renderer.domElement.getBoundingClientRect();return [r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]})",[cx,cy])
    orc=lambda: [(t['x'],t['y']) for t in col(A,'tokens') if not t.get('owner')][0]
    o0=orc(); x0,y0=scr3(o0[0]*50+25,o0[1]*50+25); x1,y1=scrF((o0[0]-2)*50+25,(o0[1]+2)*50+25)
    A.mouse.move(x0,y0); A.mouse.down(); A.mouse.move((x0+x1)/2,(y0+y1)/2,steps=5); A.mouse.move(x1,y1,steps=5); A.wait_for_timeout(200)
    lab=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.hlGrp.visible)")
    A.mouse.up(); A.wait_for_timeout(1200)
    print('Master trascina l\'orco in 3D:',o0,'->',orc(),'| casella evidenziata durante il trascinamento',lab); assert orc()==(o0[0]-2,o0[1]+2) and lab
    # la sagoma resta dove l'ho lasciata (prima, al primo trascinamento, tornava indietro)
    A.wait_for_timeout(800); sp=A.evaluate("([x,y])=>import('/js/gioco/modelli3d.js').then(m=>{const id=Object.keys(m.v3.standees).find(i=>{const s=m.v3.standees[i];return s.drag===null||s.drag===undefined});const k=m.k3();return Object.values(m.v3.standees).map(s=>[+(s.pos[0]/k).toFixed(0),+(s.pos[1]/k).toFixed(0),!!s.drag])})",[0,0])
    o1=orc(); print('sagome in 3D (x, y, trascinata):',sp,'| orco atteso a',(o1[0]*50+25,o1[1]*50+25)); assert any(abs(p[0]-(o1[0]*50+25))<3 and abs(p[1]-(o1[1]*50+25))<3 and not p[2] for p in sp)
    # Master: torna al 2D
    A.click('#view3dBtn'); A.wait_for_timeout(500)
    print('Master torna al 2D:',A.inner_text('#view3dBtn'),'| modalità 3D tolta:',A.evaluate("!document.getElementById('viewport').classList.contains('mode3d')"))
    m3=lambda pg: pg.evaluate("document.getElementById('viewport').classList.contains('mode3d')")
    vw=lambda pg: pg.evaluate("document.getElementById('viewSel').selectedOptions[0]?.textContent")
    print('giocatore ancora in 3D:',m3(B),'| guarda:',vw(B))
    # pedina di Marco in tutte le scene, poi il Master crea e manda in onda una nuova scena
    A.click('[data-pane=pTok]'); A.click('#tokens .token:has-text("Marco")'); A.wait_for_timeout(300); A.check('#eAll'); A.wait_for_timeout(800)
    A.click('[data-pane=pMap]'); A.fill('#newSceneName','Grotta'); A.check('#copyMap'); A.click('#addSceneBtn'); A.wait_for_timeout(1500)
    A.click('#showBtn'); A.wait_for_timeout(2000)
    print('cambio scena: giocatore in 3D?',m3(B),'| avviso:',B.inner_text('#toast'))
    B.click('#view3dBtn'); B.wait_for_timeout(2500)
    print('rientra in 3D: guarda',vw(B))
    print('errori',errs); b.close()
