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
STL = "import('/js/gioco/modelli3d.js').then(m=>Object.fromEntries(Object.entries(m.v3.standees).map(([id,s])=>{const c=s.cr; if(!c) return [id,'sagoma']; const h=c.luceH; return [id,[c.arma, c.luceV, h&&h.parent?h.parent.name||h.parent.type:'', !!c.luceSu, !!c.alone]];})))"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); A.on('console',lambda m: m.type=='error' and errs.append('A '+m.text)); routes(A)
    A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    # torcia (con spada e scudo: lo scudo sparisce), lanterna con le mani occupate (alla cintura), lanterna schermata
    # in mano, candela, alone dell'incantesimo Luce sulla spada. Scena buia con la luce dinamica
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,name,x,y,m3,extra)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({name,x,y,size:1,owner:'',color:'',scene:s.S.scene,m3},extra)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:'',hp:10,maxHp:10,hpHide:false,bars:[]})]);
      return Promise.all([K('tor','Torcia',4,4,'bandito',{ar:'spada+scudo',luce:{b:6,d:6,k:'torcia'}}),K('lan','Lanterna',6,4,'bandito',{ar:'ascia+scudo',luce:{b:9,d:9,k:'lanterna'}}),
        K('lns','Schermata',8,4,'bandito',{ar:'scimitarra',luce:{b:0,d:1.5,k:'lanterna',sch:true}}),K('can','Candela',10,4,'bandito_capo',{ar:'pugnale',luce:{b:1.5,d:1.5,k:'candela'}}),
        K('alo','Luce',12,4,'assassino',{ar:'spada',luce:{b:6,d:6,k:'luce'}}),
        K('len','Lente',14,4,'bandito',{ar:'pugnale',luce:{b:18,d:18,k:'lente'}}),K('spe','Spenta',18,4,'bandito',{ar:'spada+scudo',st:{lm:'torcia'}}),K('lam','Lampada',16,4,'bandito',{ar:'',luce:{b:4.5,d:9,k:'lampada'}}),
        f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'board','main'),{dinamica:true,luce:'buia'},{merge:true})]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1500)
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    for i in range(40):
        st=A.evaluate(STL)
        if all(v!='sagoma' and v[1] for v in st.values()) and all(st[k][2] for k in st): break
        A.wait_for_timeout(500)
    print('luci in 3D:',st)
    assert st['tor'][0]=='spada' and 'LeftHand' in st['tor'][2] and st['tor'][3], st['tor']
    assert st['lan'][0]=='ascia+scudo' and st['lan'][2]=='Group' and not st['lan'][3], st['lan']        # alla cintura (holder)
    assert 'LeftHand' in st['lns'][2] and st['lns'][1].startswith('lanterna:s'), st['lns']
    assert 'LeftHand' in st['can'][2] and st['alo'][4], (st['can'], st['alo'])
    print('spenta:',st['spe']); assert st['spe'][0]=='spada' and st['spe'][1].startswith('torcia:x') and 'LeftHand' in st['spe'][2]
    assert A.evaluate("import('/js/gioco/modelli3d.js').then(m=>!m.v3.standees.spe.cr.luceP)")
    # la torcia resta dritta: l'asse della torcia nel mondo punta in su
    su=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const c=m.v3.standees.tor.cr, h=c.luceH; h.updateWorldMatrix(true,false); const e=h.matrixWorld.elements; const y=[e[4],e[5],e[6]], n=Math.hypot(...y); return Math.round(y[1]/n*100)/100;})""")
    print('torcia dritta (y dell\'asse):',su); assert su>.95
    # la luce vera segue la fiamma: una delle luci della scena sta sulla fiamma della torcia
    A.wait_for_timeout(800)
    dist=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{const c=m.v3.standees.tor.cr, P=c.luceP.getWorldPosition(c.luceP.position.clone()); return Math.min(...m.v3.pts.map(p=>p.position.distanceTo(P)))})""")
    print('luce più vicina alla fiamma (m):',round(dist,3)); assert dist<.05
    for nome,x in [('luci_mano_1',8.2),('luci_mano_2',12.7),('luci_mano_3',17.2),('luci_mano_4',23.2)]:
        A.evaluate("x=>import('/js/gioco/modelli3d.js').then(m=>{ if(m.v3.free){ Object.assign(m.v3.free,{x,y:1.6,z:10.2}); m.v3.yaw=0; m.v3.pitch=-.1; } })",x); A.wait_for_timeout(1200)
        A.screenshot(path=OUT+nome+'.png', clip={'x':0,'y':60,'width':950,'height':700})
    for nome,x in [('luci_vicino_torcia',6.95),('luci_vicino_lanterna',12.95),('luci_vicino_candela',15.95),('luci_vicino_lente',21.95),('luci_vicino_lampada',24.95)]:
        A.evaluate("x=>import('/js/gioco/modelli3d.js').then(m=>{ Object.assign(m.v3.free,{x,y:1.45,z:7.75}); m.v3.yaw=0; m.v3.pitch=-.12; })",x); A.wait_for_timeout(1000)
        A.screenshot(path=OUT+nome+'.png', clip={'x':250,'y':160,'width':500,'height':450})
    # dall'alto, come nella visuale del giocatore
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ Object.assign(m.v3.free,{x:7.6,y:3.0,z:7.9}); m.v3.yaw=.35; m.v3.pitch=-1.0; })"); A.wait_for_timeout(1000)
    A.screenshot(path=OUT+'luci_alto_torcia.png', clip={'x':250,'y':120,'width':500,'height':520})
    # riquadro delle prestazioni (Ctrl+Alt+P)
    A.keyboard.press('Control+Alt+p'); A.wait_for_timeout(2500)
    dg=A.inner_text('#diag3d'); print('prestazioni:',dg.replace('\n',' | ')); assert 'fotogrammi/s' in dg and 'luce in mano' in dg
    A.locator('#diag3d').screenshot(path=OUT+'diag3d.png')
    A.click('#diag3d input[data-d=noBraccio]'); A.wait_for_timeout(500)
    assert not A.evaluate("import('/js/gioco/creature3d.js').then(m=>m.OPZ3D.braccio)")
    A.click('#diag3d input[data-d=noBraccio]'); A.keyboard.press('Control+Alt+p'); A.wait_for_timeout(300); assert A.locator('#diag3d').count()==0
    # togliendo la luce: niente in mano, torna lo scudo
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','tor'),{luce:null}))",tid); A.wait_for_timeout(2500)
    st=A.evaluate(STL); print('senza luce:',st['tor']); assert st['tor'][0]=='spada+scudo' and not st['tor'][2]
    print('errori',errs); assert not errs
    b.close()
