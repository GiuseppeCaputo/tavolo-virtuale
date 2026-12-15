import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Percorso personalizzato (come in Roll20): trascinando col sinistro, ogni clic destro fissa una tappa (un altro sulla
# stessa casella la toglie); sui pallini i metri fatti fin lì, il totale a metà dell'ultimo tratto; la pedina passa
# per le tappe, anche in 3D per chi guarda
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
STATO = "import('/js/gioco/modelli3d.js').then(m=>Object.fromEntries(Object.entries(m.v3.standees).map(([id,s])=>[id, s.cr ? [s.cr.cur, s.cr.arma, s.cr.armi.length] : 'sagoma'])))"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); A.on('console',lambda m: m.type=='error' and errs.append('A '+m.text)); routes(A)
    A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Tana');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all([
      f.setDoc(f.doc(f.db,'tables',t,'tokens','sch'),{name:'Scheletro',x:2,y:2,size:1,owner:'',color:'',scene:s.S.scene,m3:'scheletro'}),
      f.setDoc(f.doc(f.db,'tables',t,'tokenPriv','sch'),{owner:'',hp:10,maxHp:10,hpHide:false,bars:[]})]))""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    A.evaluate("import('/js/gioco/camera.js').then(c=>{ c.centerOn({x:4,y:3,size:1}); c.zoomTo(1); })"); A.wait_for_timeout(400)
    cell=lambda x,y: A.evaluate("([x,y])=>import('/js/gioco/stato.js').then(s=>{const g=s.grid(), r=document.getElementById('viewport').getBoundingClientRect(), c=s.S.cam; return [r.left+c.x+(g.ox+(x+.5)*g.size)*c.z, r.top+c.y+(g.oy+(y+.5)*g.size)*c.z]})",[x,y])
    def destro():
        A.mouse.down(button='right'); A.mouse.up(button='right'); A.wait_for_timeout(150)
    p0=cell(2,2); A.mouse.move(*p0); A.mouse.down()
    A.mouse.move(*cell(4,2),steps=6); destro()                       # tappa 1: 2 caselle = 3 m
    A.mouse.move(*cell(4,5),steps=6); destro()                       # tappa 2: +3 caselle = 7,5 m
    A.mouse.move(*cell(6,6),steps=6); destro(); destro()             # messa e tolta
    A.mouse.move(*cell(7,5),steps=6)
    info=A.evaluate("[[...document.querySelectorAll('#arrows .live circle.tappa')].length, [...document.querySelectorAll('#arrows .live text')].map(t=>t.textContent), !!document.querySelector('.ctxMenu:not([hidden]), #tokMenu:not([hidden])')]")
    print('durante:',info); assert info[0]==2 and info[1]==['3','7,5','12 m'], info
    assert not info[2], 'il clic destro non apre il menu della pedina'
    A.screenshot(path=OUT+'percorso.png', clip={'x':p0[0]-80,'y':p0[1]-80,'width':520,'height':380})
    A.mouse.up(); A.wait_for_timeout(200)
    an=A.evaluate("document.querySelector('#tokens .token[data-id=sch]').getAnimations().length"); print('animazioni sul percorso:',an)
    A.wait_for_timeout(800)
    d=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/sch']", tid); print('salvato:',d['x'],d['y'],d.get('pp'))
    assert (d['x'],d['y'])==(7,5) and d['pp']==[2,2,4,2,4,5,7,5]
    assert not A.evaluate("document.querySelector('#arrows .live')"), 'la freccia sparisce'
    # 3D: chi guarda vede la creatura passare per le tappe
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','sch'),{x:9,y:9,pp:[7,5,7,9,9,9]}))", tid); A.wait_for_timeout(300)
    q=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.sch; return [s.queue?s.queue.length:-1]})"); print('3D tappe in coda (tappe che restano + casella finale):',q); assert q[0]==2
    A.wait_for_timeout(3500)
    q=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.sch; return [s.queue?s.queue.length:-1, Math.hypot(s.pos[0]-s.target[0],s.pos[1]-s.target[1])]})"); print('3D dopo:',q); assert q[0]==0 and q[1]<.05
    # una mossa senza tappe svuota il percorso (GM: campo tolto)
    A.click('#view3dBtn'); A.wait_for_timeout(600)
    A.mouse.move(*cell(9,9)); A.mouse.down(); A.mouse.move(*cell(8,9),steps=6); A.mouse.up(); A.wait_for_timeout(700)
    d=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/sch']", tid); print('senza tappe:',d['x'],d.get('pp')); assert d['x']==8 and 'pp' not in d
    # spostata mentre il Master è in 2D: rientrando in 3D è già al suo posto (niente camminata di uno spostamento vecchio)
    A.click('#view3dBtn'); A.wait_for_timeout(1500); A.click('#view3dBtn'); A.wait_for_timeout(800)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','sch'),{x:3,y:3,pp:[]}))", tid); A.wait_for_timeout(1500)
    A.click('#view3dBtn'); A.wait_for_timeout(400)
    q=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.sch; return [s.queue?s.queue.length:0, Math.hypot(s.pos[0]-s.target[0],s.pos[1]-s.target[1])]})"); print('rientro in 3D: coda, distanza dall\'arrivo',q); assert q[0]==0 and q[1]<.01
    print('errori',errs); assert not errs; b.close()
