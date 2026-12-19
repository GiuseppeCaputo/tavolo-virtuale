import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Armi in mano alle creature 3D: dal bestiario (azioni), dalla plancia, scelta a mano nella finestra della pedina;
# guardia solo per chi è nell'ordine di iniziativa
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
      f.setDoc(f.doc(f.db,'tables',t,'tokens','g1'),{name:'Goblin',x:4,y:4,size:1,owner:'',color:'',scene:s.S.scene,m3:'goblin_tirapiedi',ar:'pugnale'}),
      f.setDoc(f.doc(f.db,'tables',t,'tokenPriv','g1'),{owner:'',hp:7,maxHp:7,hpHide:false,bars:[]})]))""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500); A.click('#view3dBtn'); A.wait_for_timeout(1500)
    for i in range(40):
        if A.evaluate("import('/js/gioco/modelli3d.js').then(m=>!!(m.v3.standees.g1&&m.v3.standees.g1.cr))"): break
        A.wait_for_timeout(500)
    A.evaluate("import('/js/gioco/stato.js').then(s=>{ s.S.combatToks=new Set(['g1']); })")
    A.wait_for_timeout(1000)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','g1'),{hp:0}))", tid)
    R="import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.g1, c=s.cr, v=new m.v3.T.Vector3(); c.ossa.head.getWorldPosition(v); const a=c.act.Death; return [c.cur, +a.time.toFixed(2), a.isRunning(), +a.getEffectiveWeight().toFixed(2), Object.entries(c.act).filter(([k,x])=>x.isRunning()&&x.getEffectiveWeight()>0.01).map(([k,x])=>k+':'+x.getEffectiveWeight().toFixed(2)).join(','), +v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3), +c.holder.rotation.y.toFixed(3)]})"
    p=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const h=m.v3.standees.g1.cr.holder, v=new m.v3.T.Vector3(); h.getWorldPosition(v); return [v.x,v.y,v.z];})")
    A.evaluate("c=>import('/js/gioco/modelli3d.js').then(m=>{ Object.assign(m.v3.free,{x:c[0]+1.5,y:1.6,z:c[2]+2.2}); m.v3.yaw=.5; m.v3.pitch=-.45; })", p)
    # goblin tirapiedi (variante con la gobba): finita la caduta resta fermo (prima la gobba si sommava a ogni fotogramma)
    A.wait_for_timeout(3000); v=[]
    for k in range(5): A.wait_for_timeout(500); v.append(A.evaluate(R))
    print('a terra:',v[0],v[-1]); assert v[0][1]==2.2 and all(x[5:8]==v[0][5:8] for x in v), 'il goblin morto non si muove più'
    print('errori', errs)
