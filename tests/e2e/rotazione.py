import os, sys, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Girare le pedine: maniglia in 2D (scatti di 5°, sparisce mentre la pedina si sposta) e freccia sull'anello in 3D;
# l'angolo è il campo fy, lo stesso nelle due viste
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
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,name,x,y,m3)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),{name,x,y,size:1,owner:'',color:'',scene:s.S.scene,m3}),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:'',hp:10,maxHp:10,hpHide:false,bars:[]})]);
      return Promise.all([K('sch','Scheletro',5,4,'scheletro'),K('ban','Bandito',8,4,'bandito')]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    A.evaluate("import('/js/gioco/camera.js').then(c=>{ c.centerOn({x:5,y:4,size:1}); c.zoomTo(1.6); })"); A.wait_for_timeout(400)
    tok=A.locator('#tokens .token[data-id=sch]'); rot=tok.locator('.rot i')
    assert not rot.is_visible(), 'senza selezione niente maniglia'
    tok.click(); A.wait_for_timeout(300); assert rot.is_visible(), 'pedina selezionata: maniglia'
    fy=lambda id: A.evaluate("([t,id])=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/'+id].fy",[tid,id])
    def gira(dx,dy):
        k=rot.bounding_box(); r=tok.bounding_box(); cx=r['x']+r['width']/2; cy=r['y']+r['height']/2
        A.mouse.move(k['x']+k['width']/2,k['y']+k['height']/2); A.mouse.down(); A.mouse.move(cx+dx*.5,cy+dy*.5,steps=4); A.mouse.move(cx+dx,cy+dy,steps=4); A.mouse.up(); A.wait_for_timeout(500)
    r0=tok.bounding_box(); A.screenshot(path=OUT+'gira2d.png', clip={'x':r0['x']-80,'y':r0['y']-150,'width':260,'height':270})
    gira(200,0); v=fy('sch'); print('verso destra: fy',v); assert abs(v+1.5708)<.01   # il pallino indica dove guarda
    gira(round(200*math.sin(math.radians(22))),round(-200*math.cos(math.radians(22)))); v=fy('sch'); print('22°: fy',v,'(scatto a 20°)'); assert abs(v+.3491)<.01
    gira(141,-141); v=fy('sch'); print('45°: fy',v); assert abs(v+.7854)<.01
    tr=A.evaluate("document.querySelector('#tokens .token[data-id=sch] .face').style.transform+'|'+document.querySelector('#tokens .token[data-id=sch] .rot').style.transform"); print('2D:',tr); assert tr=='|', tr
    # girata: il pallino gira, l'immagine resta dritta
    A.evaluate("import('/js/gioco/pedine.js').then(p=>p.setFacing('sch',-Math.PI/2))"); A.wait_for_timeout(800)
    tr=A.evaluate("document.querySelector('#tokens .token[data-id=sch] .face').style.transform+'|'+document.querySelector('#tokens .token[data-id=sch] .rot').style.transform"); print('girata:',tr); assert tr.startswith('|rotate'), tr
    A.evaluate("import('/js/gioco/pedine.js').then(p=>p.setFacing('sch',-Math.PI/4))"); A.wait_for_timeout(800)   # a 45° (dove sta il pallino a riposo) l'immagine è dritta
    p0=A.evaluate("([t])=>{const d=JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/sch']; return [d.x,d.y]}",[tid])
    assert A.evaluate("document.querySelector('#tokens .token[data-id=sch]').classList.contains('sel')")
    # mentre si sposta la pedina la maniglia sparisce (come in Roll20)
    r=tok.bounding_box(); A.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2); A.mouse.down(); A.mouse.move(r['x']+r['width']/2+60,r['y']+r['height']/2+10,steps=6)
    A.wait_for_timeout(100); print('durante:',A.evaluate("document.querySelector('#tokens .token[data-id=sch]').className"), A.evaluate("document.elementFromPoint(%d,%d).className" % (r['x']+r['width']/2, r['y']+r['height']/2))); assert not rot.is_visible(), 'trascinando la pedina la maniglia non si vede'
    A.mouse.move(r['x']+r['width']*1.5+40,r['y']+r['height']/2,steps=4); A.mouse.up(); A.wait_for_timeout(600)
    assert abs(fy('sch')+0.785)<.01, 'spostarla non cambia l\'orientamento'
    # 3D: la creatura guarda da quella parte (fy −45° → verso nord-est) e il Master la gira con la freccia sull'anello
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    for i in range(40):
        if A.evaluate("import('/js/gioco/modelli3d.js').then(m=>!!(m.v3.standees.sch&&m.v3.standees.sch.cr&&m.v3.knob&&m.v3.knob.visible))"): break
        A.wait_for_timeout(400)
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.sch; Object.assign(m.v3.free,{x:s.pos[0],y:3.2,z:s.pos[1]+2.4}); m.v3.yaw=0; m.v3.pitch=-.9;})"); A.wait_for_timeout(900)
    w=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.sch.cr.want)"); print('want 3D',w); assert abs(((w-(-0.785+3.14159))+3.14159)%6.28318-3.14159)<.02
    def scr(js): return A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const T=m.v3.T; const p=("+js+"); p.project(m.v3.camera); const r=m.v3.renderer.domElement.getBoundingClientRect(); return [r.left+(p.x+1)/2*r.width, r.top+(1-p.y)/2*r.height]})")
    kp=scr("m.v3.knob.children[0].getWorldPosition(new T.Vector3())"); cp=scr("new T.Vector3(m.v3.standees.sch.pos[0],0,m.v3.standees.sch.pos[1])")
    A.screenshot(path=OUT+'gira3d.png', clip={'x':kp[0]-250,'y':kp[1]-300,'width':500,'height':450})
    A.mouse.move(kp[0],kp[1]); A.mouse.down(); A.mouse.move(cp[0]-80,cp[1]+5,steps=6)
    arc=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>!!m.v3.arc)"); assert arc, 'mentre si gira si vede lo spicchio'
    A.mouse.move(cp[0]-160,cp[1]+10,steps=4); A.mouse.up(); A.wait_for_timeout(600)
    v=fy('sch'); print('girato in 3D verso ovest: fy',v); assert abs(v-1.5708)<.25
    assert A.evaluate("import('/js/gioco/modelli3d.js').then(m=>!m.v3.arc)")
    print('errori',errs); assert not errs; b.close()
