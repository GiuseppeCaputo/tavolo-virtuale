import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Creature 3D animate (campione): al posto della sagoma, ferme / camminano / a terra; scelta nella finestra della pedina;
# le creature del bestiario ricevono il modello da sole
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
STATO = "import('/js/gioco/modelli3d.js').then(m=>Object.fromEntries(Object.entries(m.v3.standees).map(([id,s])=>[id, s.cr ? s.cr.cur : 'sagoma'])))"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); A.on('console',lambda m: m.type=='error' and errs.append('A '+m.text)); routes(A)
    A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Tana');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    # modello scelto dal bestiario
    mp=A.evaluate("""fetch('/data/bestiario_it.json').then(r=>r.json()).then(d=>import('/js/gioco/creature3d.js').then(c=>{
      const by=Object.fromEntries(d.map(m=>[m.id,m])); const o={}; ['skeleton','wolf','aboleth','zombie','ogre-zombie','goblin-boss','goblin-minion','bandit-captain','spy','troll','cultist-fanatic'].forEach(k=>o[k]=c.modelloPer(by[k]));
      o.copertura=d.filter(m=>c.modelloPer(m)).length; return o;}))""")
    print('modelli dal bestiario:',mp)
    assert mp['skeleton']=='scheletro' and mp['wolf']=='' and mp['zombie']=='zombi' and mp['ogre-zombie']=='zombi_ogre' and mp['goblin-boss']=='goblin_capo' and mp['goblin-minion']=='goblin_tirapiedi' and mp['bandit-captain']=='bandito_capo' and mp['spy']=='assassino' and mp['troll']=='troll' and mp['cultist-fanatic']=='cultista_fanatico' and mp['copertura']>=1
    # pedine: tre scheletri (uno grande, uno a terra a 0 PF), una senza modello, una con un modello che non esiste
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,name,x,y,size,m3,hp)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({name,x,y,size,owner:'',color:'',scene:s.S.scene},m3?{m3}:{},hp===0?{down:true}:{})),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:'',hp,maxHp:10,hpHide:false,bars:[]})]);
      return Promise.all([K('lupo','Scheletro A',4,4,1,'scheletro',10),K('drago','Zombi Ogre',6,3,2,'zombi_ogre',10),K('sch','Scheletro',9,4,1,'scheletro',10),
        K('cav','Scheletro Caduto',4,6,1,'scheletro',0),K('gob','Goblin',7,4,1,'goblin_capo',10),K('pop','Popolano',7,6,1,'',10),K('nn','Strano',9,6,1,'inesistente',10)]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    for i in range(30):
        st=A.evaluate(STATO)
        if sum(1 for v in st.values() if v!='sagoma')>=4: break
        A.wait_for_timeout(500)
    A.wait_for_timeout(600); st=A.evaluate(STATO)
    print('in 3D:',st)
    assert st['lupo']=='Idle' and st['drago']=='Idle' and st['sch']=='Idle', st
    assert st['cav']=='Death', 'a 0 PF la creatura è a terra: '+str(st)
    assert st['pop']=='sagoma' and st['nn']=='sagoma', 'senza modello (o con uno che non esiste) resta la sagoma'
    inv=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees; return [s.lupo.card.material.colorWrite, s.pop.card.material.colorWrite, Math.round(s.drago.cr.h*10)/10, Math.round(s.lupo.cr.h*10)/10]})")
    print('sagoma A visibile, del popolano visibile, altezza grande, normale:',inv)
    assert inv[0] is False and inv[1] is True and inv[2]>inv[3]
    # si sposta: cammina, poi si ferma girata verso dove è andata
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','lupo'),{x:1,y:4}))", tid)
    A.wait_for_timeout(250); st=A.evaluate(STATO); print('mentre va:',st['lupo']); assert st['lupo']=='Walk'
    A.wait_for_timeout(2500); st=A.evaluate(STATO); yaw=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.lupo.cr.yaw)"); print('arrivato:',st['lupo'],'verso',round(yaw,2))
    assert st['lupo']=='Idle' and abs(abs(yaw)-1.5708)<.3, 'dopo essere andato a ovest guarda a ovest'
    # torna in piedi quando riprende PF
    A.evaluate("t=>import('/js/firebase.js').then(f=>Promise.all([f.updateDoc(f.doc(f.db,'tables',t,'tokens','cav'),{down:false}),f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','cav'),{hp:5})]))", tid)
    A.wait_for_timeout(800); st=A.evaluate(STATO); print('cavaliere curato:',st['cav']); assert st['cav']=='Idle'
    # la base colorata resta solo per le sagome
    bs=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees; const b=x=>x.grp.children.find(c=>c.geometry&&c.geometry.type==='CylinderGeometry'); return [b(s.sch).visible, b(s.pop).visible]})")
    print('base visibile: scheletro, popolano', bs); assert bs==[False, True]
    # chi impersona la creatura gira la visuale → la creatura si gira (campo fy, per tutti)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','sch'),{fy:1.2}))", tid); A.wait_for_timeout(1200)
    w=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const c=m.v3.standees.sch.cr; return [c.want, c.yaw]})"); print('girata (want, yaw):',[round(x,2) for x in w])
    assert abs(w[0]-(1.2+3.14159))<.01 and abs(((w[1]-w[0]+3.14159)%6.28318)-3.14159)<.1
    # il Master guarda con gli occhi dello scheletro e gira la visuale: si salva fy
    A.select_option('#viewSel','sch'); A.wait_for_timeout(600)
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{m.v3.yaw=-0.8})"); A.wait_for_timeout(1800)
    fy=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/sch'].fy", tid); print('fy salvato:',fy); assert abs(fy-(-0.8))<.02
    A.select_option('#viewSel',''); A.wait_for_timeout(600)
    A.screenshot(path=OUT+'creature3d.png')
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ if(m.v3.free){ Object.assign(m.v3.free,{x:10.5,y:3.2,z:16}); m.v3.yaw=0.12; m.v3.pitch=-.32; } })"); A.wait_for_timeout(700)
    A.screenshot(path=OUT+'creature3d_vicino.png', clip={'x':0,'y':60,'width':950,'height':700})
    # finestra della pedina (in 2D): il Master cambia la creatura
    A.click('#view3dBtn'); A.wait_for_timeout(500)
    A.click('[data-pane=pTok]'); A.wait_for_timeout(300); A.click('#tlist .titem:has-text("Popolano")'); A.wait_for_timeout(400)
    opts=A.evaluate("[...document.querySelectorAll('#eM3 option')].map(o=>o.value)"); print('scelte:',len(opts)); assert '' in opts and 'scheletro' in opts
    A.select_option('#eM3','scheletro'); A.wait_for_timeout(600)
    db=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pop']", tid); print('nel database:',db.get('m3')); assert db.get('m3')=='scheletro'
    A.click('#view3dBtn'); A.wait_for_timeout(800)
    for i in range(20):
        st=A.evaluate(STATO)
        if st['pop']!='sagoma': break
        A.wait_for_timeout(300)
    print('popolano ora:',st['pop']); assert st['pop']=='Idle'
    A.click('#view3dBtn'); A.wait_for_timeout(500); A.select_option('#eM3',''); A.wait_for_timeout(500); A.click('#view3dBtn'); A.wait_for_timeout(800)
    db=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pop']", tid); assert 'm3' not in db, db
    st=A.evaluate(STATO); assert st['pop']=='sagoma', st
    print('errori',errs); assert not errs; b.close()
