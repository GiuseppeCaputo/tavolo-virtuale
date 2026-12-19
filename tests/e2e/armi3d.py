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
    # arma dalle azioni del bestiario e dai nomi della plancia
    ar=A.evaluate("""fetch('/data/bestiario_it.json').then(r=>r.json()).then(d=>import('/js/gioco/creature3d.js').then(c=>{
      const by=Object.fromEntries(d.map(m=>[m.id,m])); const o={}; ['skeleton','zombie','goblin-minion','goblin-warrior','bandit','tough','spy','scout','cultist'].forEach(k=>o[k]=c.armaPer(by[k]));
      o.pg1=c.armaDaNomi(['Spada lunga','Scudo','Arco lungo']); o.pg2=c.armaDaNomi(['Mazza','','Arco corto']); o.pg3=c.armaDaNomi(['','','Arco lungo']); o.pg4=c.armaDaNomi(['Ascia bipenne']);
      o.ok=[c.okArma(''),c.okArma('spada+scudo'),c.okArma('scudo'),c.okArma('lancia'),c.okArma('spada+arco')];
      o.fam=[c.modelliPer({mon:'goblin-warrior'}), c.modelliPer({mon:'spy'}), c.modelliPer({mon:'wolf'}), c.modelliPer({}).length]; return o;}))""")
    print('modelli possibili:',ar['fam'])
    assert ar['fam'][0]==['goblin_tirapiedi','goblin','goblin_capo'] and ar['fam'][1]==['bandito','bandito_capo','assassino'] and ar['fam'][2]==[] and ar['fam'][3]>=9
    print('armi:',ar)
    assert ar['skeleton']=='spada_corta' and ar['zombie']=='' and ar['goblin-minion']=='pugnale' and ar['goblin-warrior']=='scimitarra'
    assert ar['bandit']=='scimitarra' and ar['tough']=='mazza' and ar['spy']=='spada_corta' and ar['scout']=='spada_corta' and ar['cultist']=='falcetto'
    assert ar['pg1']=='spada+scudo' and ar['pg2']=='mazza' and ar['pg3']=='arco' and ar['pg4']=='ascia_bipenne' and ar['ok']==[True,True,True,True,False]
    # pedine: scheletro senza arma sulla pedina (quella tipica del modello), bandito con ascia e scudo scelti a mano,
    # goblin con l'arco (automatica), zombi senza, capitano disarmato a mano
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,name,x,y,m3,extra)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({name,x,y,size:1,owner:'',color:'',scene:s.S.scene,m3},extra)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:'',hp:10,maxHp:10,hpHide:false,bars:[]})]);
      return Promise.all([K('sch','Scheletro',4,4,'scheletro',{}),K('ban','Bandito',6,4,'bandito',{ar:'ascia+scudo',ara:'scimitarra'}),K('gob','Goblin',8,4,'goblin',{ara:'arco'}),
        K('zom','Zombi',10,4,'zombi',{}),K('cap','Capitano',12,4,'bandito_capo',{ar:'-',ara:'scimitarra'})]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    for i in range(40):
        st=A.evaluate(STATO)
        if all(v!='sagoma' for v in st.values()) and st['ban'][2]==2 and st['sch'][2]==1 and st['gob'][2]==1: break
        A.wait_for_timeout(500)
    print('in 3D:',st)
    assert st['sch'][1:]==['spada_corta',1] and st['ban'][1:]==['ascia+scudo',2] and st['gob'][1:]==['arco',1] and st['zom'][1:]==['',0] and st['cap'][1:]==['',0], st
    assert all(v[0]=='Idle' for v in st.values()), 'fuori dal combattimento stanno ferme, non in guardia'
    # in 3D il Master può avviare il combattimento dal pulsante della barra in alto
    vis=A.evaluate("getComputedStyle(document.getElementById('cbBtn')).display"); print('pulsante Combattimento in 3D:',vis); assert vis!='none'
    A.click('#cbBtn'); A.wait_for_timeout(500); assert A.locator('#cbGo').count()==1, 'si apre la scelta di chi partecipa'
    A.click('#cbCancel'); A.wait_for_timeout(300)
    # le armi stanno nella mano (destra; l'arco nella sinistra), lo scudo vicino al polso sinistro
    d=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees, V=()=>new s.sch.grp.position.constructor(), o={};
      for (const id of ['sch','ban','gob']) { const c=s[id].cr; c.holder.updateWorldMatrix(true,true);
        o[id]=c.armi.map(h=>{ const p=h.getWorldPosition(V()), mano=c.ossa[h.parent.name && /left/i.test(h.parent.name)?'lefthand':'righthand'].getWorldPosition(V()); return [h.parent.name, Math.round(p.distanceTo(mano)*100)]; }); }
      return o;})""")
    print('arma → osso, distanza dalla mano (cm):',d)
    assert 'Right' in d['sch'][0][0] and d['sch'][0][1]<16 and 'Left' in d['gob'][0][0] and d['gob'][0][1]<12
    assert any('ForeArm' in x[0] for x in d['ban']) and any('RightHand' in x[0] for x in d['ban'])
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ if(m.v3.free){ Object.assign(m.v3.free,{x:12,y:2.2,z:10.6}); m.v3.yaw=0; m.v3.pitch=-.18; } })"); A.wait_for_timeout(900)
    A.screenshot(path=OUT+'armi3d_riposo.png', clip={'x':0,'y':60,'width':1000,'height':700})
    # in combattimento: guardia (con l'arma) o guardia a mani nude
    A.evaluate("import('/js/gioco/stato.js').then(s=>{ s.S.combatToks=new Set(['sch','ban','gob','zom','cap']); })"); A.wait_for_timeout(1200)
    st=A.evaluate(STATO); print('in combattimento:',st)
    assert st['sch'][0]=='Guardia' and st['ban'][0]=='Guardia' and st['zom'][0]=='GuardiaNuda' and st['cap'][0]=='GuardiaNuda'
    A.screenshot(path=OUT+'armi3d_guardia.png', clip={'x':0,'y':60,'width':1000,'height':700})
    A.evaluate("import('/js/gioco/stato.js').then(s=>{ s.S.combatToks=new Set(); })"); A.wait_for_timeout(800)
    st=A.evaluate(STATO); assert st['sch'][0]=='Idle', st
    # finestra della pedina: il Master sceglie l'arma (Automatica torna a quella del bestiario)
    A.click('#view3dBtn'); A.wait_for_timeout(500)
    A.click('[data-pane=pTok]'); A.wait_for_timeout(300); A.click('#tlist .titem:has-text("Capitano")'); A.wait_for_timeout(400)
    vis=A.evaluate("[!document.querySelector('#eArRow').hidden, document.querySelector('#eAr').value, document.querySelectorAll('#eAr option').length]"); print('menu Arma:',vis)
    assert vis[0] and vis[1]=='-' and vis[2]>=10
    A.select_option('#eAr',''); A.wait_for_timeout(600)
    db=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/cap']", tid); print('Automatica:',db.get('ar'),db.get('ara')); assert 'ar' not in db and db['ara']=='scimitarra'
    A.select_option('#eAr','spada+scudo'); A.wait_for_timeout(600)
    db=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/cap']", tid); assert db.get('ar')=='spada+scudo', db
    A.click('#view3dBtn'); A.wait_for_timeout(800)
    for i in range(20):
        st=A.evaluate(STATO)
        if st['cap']!='sagoma' and st['cap'][2]==2: break
        A.wait_for_timeout(300)
    print('capitano ora:',st['cap']); assert st['cap'][1:]==['spada+scudo',2]
    # senza creatura 3D il menu Arma non si vede
    A.click('#view3dBtn'); A.wait_for_timeout(500); A.select_option('#eM3',''); A.wait_for_timeout(500)
    assert A.evaluate("document.querySelector('#eArRow').hidden")
    print('errori',errs); assert not errs; b.close()
