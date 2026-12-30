import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Seconda caduta: i PF a 0 arrivano prima della scena dell'attacco (chi guarda è indietro rispetto al Master): la
# creatura già caduta resta giù, non si rialza per la scena e non ricade.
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
    D="import('/js/gioco/modelli3d.js').then(m=>{const c=m.v3.standees.g1.cr;return [c.cur,+c.act.Death.time.toFixed(2)]})"
    A.wait_for_timeout(2500); d0=A.evaluate(D); print('caduta:',d0); assert d0[0]=='Death'
    # comincia la scena di un attacco contro il goblin già a terra (tieni = «fino all'impatto non cade»)
    A.evaluate("import('/js/gioco/colpi3d.js').then(c=>{c.tieni.g1=performance.now()+3000})"); A.wait_for_timeout(1500)
    d1=A.evaluate(D); print('durante la scena:',d1); assert d1[0]=='Death' and d1[1]>=d0[1], 'resta a terra, la caduta non riparte'
    A.wait_for_timeout(2500); d2=A.evaluate(D); print('dopo:',d2); assert d2[0]=='Death' and d2[1]>=d1[1]
    print('errori', errs); assert not errs
    b.close()
