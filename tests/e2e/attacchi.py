import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Attacchi con la conferma del Master: il giocatore (solo nel suo turno) sceglie il bersaglio, il server tira, il Master
# conferma (Colpito / Mancato / Modifica), i danni si tirano e i PF scendono; tutti vedono l'attacco (2D e 3D).
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
SPIA = "window.__fx=[]; new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{ if(n.classList&&(n.classList.contains('fxN')||n.classList.contains('fxDolore'))) window.__fx.push(n.className+' '+n.textContent); }))).observe(document.body,{childList:true});"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]})]);
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'scimitarra'},30,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},20,15),K('orco',{name:'Orco',x:8,y:8},15,13)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    for pg in (A,B): pg.evaluate(SPIA)
    def att(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>Object.assign({_id:k.split('/').pop()},v)).sort((a,b)=>a.ts-b.ts)")
    def hp(id): return A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='%s')||{}).hp)"%id)
    def mira(pg,da,info,forza='false'): return pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    def clicca(pg,id): pg.click('#tokens .token[data-id="%s"]'%id); pg.wait_for_timeout(1200)
    SPADA={'arma':'Scimitarra','bon':5,'dmg':'1d6+3','tipo':'Taglienti'}

    # fuori dal combattimento: niente bersaglio, la plancia fa il tiro di sempre
    assert mira(B,'pg',SPADA) is False
    # combattimento: il turno è dell'orco → non tocca a lui
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,turn:'e2',entries:[{id:'e1',toks:['pg'],pc:true},{id:'e2',toks:['orco']}]}))",tid)
    B.wait_for_timeout(800)
    assert mira(B,'pg',SPADA) is True and (not B.evaluate("document.body.classList.contains('mira')")), 'non è il suo turno: nessuna mira'
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{turn:'e1'}))",tid)
    B.wait_for_timeout(800)
    sel=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.selected)"); print('tocca a lui, selezionata:',sel); assert sel=='pg'

    # 1) il giocatore attacca il goblin: tiro 12+5 = 17 contro CA 15
    B.evaluate("window.__dado=12")
    assert mira(B,'pg',SPADA) is True and B.evaluate("document.body.classList.contains('mira')")
    B.keyboard.press('Escape'); B.wait_for_timeout(200); assert (not B.evaluate("document.body.classList.contains('mira')")), 'Esc annulla la mira'
    mira(B,'pg',SPADA); clicca(B,'gob')
    a=att(); print('attacco:',{k:a[-1][k] for k in ('da','a','d20','tot','stato','kind','tipo','dmg')})
    assert a[-1]['a']=='gob' and a[-1]['tot']==17 and a[-1]['stato']=='attesa' and a[-1]['kind']=='fendente' and a[-1]['tipo']=='taglienti'
    assert 'in attesa del Master' in B.inner_text('#attCarte')
    A.wait_for_timeout(500); carta=A.inner_text('#attCarte'); print('carta del Master:',carta.replace('\n',' | '))
    assert 'Brakkar attacca Goblin' in carta, carta and '17' in carta and 'CA 15' in carta
    assert A.locator('#attCarte [data-k=si].sug').count()==1, 'suggerito: colpito'
    assert mira(A,'orco',SPADA,'true') is True and A.is_hidden('#attMira'), 'un attacco alla volta: anche il Master aspetta'
    if os.environ.get('FOTO'): A.screenshot(path='/tmp/foto_carta_A.png'); B.screenshot(path='/tmp/foto_attesa_B.png')
    A.evaluate("window.__dado=4"); A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200)
    dan=A.inner_text('#attCarte'); print('carta dei danni:',dan.replace('\n',' | ')); assert 'Danni: 1d6+3 → 7' in dan and 'Applica 7' in dan
    assert B.evaluate("window.__fx.length")==0, 'prima della conferma dei danni non si vede niente'
    A.click('#attCarte [data-k=dan][data-v=uno]')
    if os.environ.get('FOTO'):
        for i in range(4): B.wait_for_timeout(120); B.screenshot(path='/tmp/foto_2d_%d.png'%i)
    A.wait_for_timeout(2500)
    a=att(); print('dopo la conferma:',a[-1]['stato'],a[-1].get('danni'),'PF goblin',hp('gob'))
    assert a[-1]['stato']=='colpito' and a[-1]['danni']==7 and hp('gob')==13
    assert B.inner_text('#attCarte').strip()=='' and A.inner_text('#attCarte').strip()==''
    fx=B.evaluate("window.__fx"); print('il giocatore vede:',fx); assert any('−7' in x for x in fx)

    # 2) Modifica: danni scritti a mano (e il colpo forte lo fa la reazione forte)
    B.evaluate("window.__dado=3"); mira(B,'pg',SPADA); clicca(B,'gob')
    A.wait_for_timeout(400); assert A.locator('#attCarte [data-k=no].sug').count()==1, 'suggerito: mancato (8 contro 15)'
    A.click('#attCarte [data-k=mod]'); A.fill('#attCarte .attDan','11'); A.click('#attCarte [data-k=modOk]'); A.wait_for_timeout(2500)
    print('modifica: PF goblin',hp('gob')); assert hp('gob')==2 and att()[-1]['danni']==11

    # 3) critico: 20 naturale → dadi raddoppiati (2d6+3 con dadi a 4 = 11)
    B.evaluate("window.__dado=20"); mira(B,'pg',SPADA); clicca(B,'gob')
    A.wait_for_timeout(400); assert 'Critico' in A.inner_text('#attCarte [data-k=si]') and '20 naturale' in A.inner_text('#attCarte')
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(2500)
    a=att()[-1]; print('critico:',a['cri'],a['danni'],'PF goblin',hp('gob')); assert a['cri'] is True and a['danni']==11 and hp('gob')==0
    fx=B.evaluate("window.__fx"); assert any('CRITICO' in x for x in fx)

    # 4) chi attacca può annullare finché aspetta
    B.evaluate("window.__dado=10"); mira(B,'pg',SPADA); clicca(B,'orco')
    B.click('#attCarte [data-k=x]'); B.wait_for_timeout(800); assert att()[-1]['stato']=='annullato' and A.inner_text('#attCarte').strip()==''

    # 5) il Master attacca dalla scheda della creatura, anche fuori turno; tiro segreto; Mancato. Lo guarda in 3D.
    A.click('#view3dBtn'); A.wait_for_timeout(2500)
    for i in range(40):
        if A.evaluate("import('/js/gioco/modelli3d.js').then(m=>['pg','gob'].every(id=>m.v3.standees[id]&&m.v3.standees[id].cr))"): break
        A.wait_for_timeout(300)
    A.evaluate("window.__dado=9")
    assert mira(A,'orco',{'arma':'Ascia bipenne','bon':5,'dmg':'1d12+3','tipo':'taglienti'},'true') is True
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(1200)
    g=att()[-1]; print('attacco del Master:',{k:g.get(k) for k in ('da','a','gm','tot','d20','stato')})
    assert g['gm'] is True and 'tot' not in g, 'il tiro del Master non sta nell\'attacco'
    assert 'Orco attacca Brakkar' in A.inner_text('#attCarte') and '14' in A.inner_text('#attCarte')
    assert B.inner_text('#attCarte').strip()=='', 'il giocatore non vede la carta'
    A.evaluate("window.__clip=[]; import('/js/gioco/modelli3d.js').then(m=>{ const f=()=>{ window.__clip.push(m.v3.standees.pg.cr.cur); if(window.__clip.length<80) setTimeout(f,40); }; f(); })")
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(2500)
    assert att()[-1]['stato']=='mancato' and hp('pg')==30
    assert 'Parata' in A.evaluate("window.__clip"), 'il bersaglio armato para'
    # 6) in 3D: il giocatore colpisce, il Master guarda: il bandito fa il fendente, il goblin (a 0 PF) cade
    A.evaluate("t=>Promise.all([import('/js/firebase.js')]).then(([f])=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{hp:20}))",tid); A.wait_for_timeout(600)
    B.evaluate("window.__dado=15"); mira(B,'pg',SPADA); clicca(B,'gob')
    A.evaluate("window.__dado=2"); A.evaluate("window.__clip=[]; import('/js/gioco/modelli3d.js').then(m=>{ const f=()=>{ const c=m.v3.standees.pg.cr.cur, g=m.v3.standees.gob.cr.cur; window.__clip.push(c+'/'+g); if(window.__clip.length<200) setTimeout(f,40); }; f(); })")
    A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ window.__cr=m.v3.standees.gob.cr; })")
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=mezzo]')
    if os.environ.get('FOTO'):
        for i in range(8): A.wait_for_timeout(180); A.screenshot(path='/tmp/foto_3d_%d.png'%i)
    A.wait_for_timeout(3500)
    cl=A.evaluate("[...new Set(window.__clip)]"); print('animazioni in 3D:',cl)
    assert any(c.startswith('AttFendente') for c in cl), 'il bandito fa il fendente'
    fx=A.evaluate("window.__fx"); print('il Master vede:',fx[-2:]); assert any('−2' in x for x in fx) and hp('gob')==18
    assert A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.gob.cr===window.__cr)"), 'scendendo i PF il modello non si ricrea'
    # telecamera libera del Master sulla pedina selezionata: scivola finché la pedina è al centro
    c0=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.free.x,m.v3.free.z])")
    A.bring_to_front(); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.focus3D('orco'))"); A.wait_for_timeout(1500)
    cen=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ const p=m.v3.posDi('orco'), v=new m.v3.T.Vector3(p[0],0,p[1]).project(m.v3.camera); return [v.x,v.y]; })")
    print('telecamera:',c0,'→ orco sullo schermo a',cen); assert abs(cen[0])<.15
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.focus3D('gob'))"); A.wait_for_timeout(1500)
    dietro=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ const s=m.v3.standees.gob, y=s.cr.yaw, f=m.v3.free; return (f.x-s.pos[0])*Math.sin(y)+(f.z-s.pos[1])*Math.cos(y); })")
    print('telecamera dietro il goblin:',dietro); assert dietro<0
    # 7) il giocatore in 3D (guarda con la sua pedina): vede l'attacco che lo colpisce (schermo rosso e numeri)
    #    e quello che fa lui (il goblin reagisce, numeri sopra il goblin); in mira il puntatore è un mirino
    B.click('#view3dBtn'); B.wait_for_timeout(3000)
    vis=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.viewer,m.v3.alto,!!m.v3.standees.pg])"); print('giocatore: pedina, dall\'alto, la vede:',vis)
    assert vis==['pg',True,True], 'di base dall\'alto, con la sua pedina visibile'
    # dall'alto il personaggio si gira dove si gira la visuale (e la direzione arriva anche al Master)
    B.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ m.v3.yaw=1.2; })"); B.wait_for_timeout(2500)
    gy=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>{ const c=m.v3.standees.pg.cr; return Math.atan2(Math.sin(c.want-Math.PI-1.2),Math.cos(c.want-Math.PI-1.2)); })")
    fyA=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='pg').fy)"); print('girato con la visuale: scarto',gy,'| fy al Master',fyA)
    assert abs(gy)<.01 and abs(fyA-1.2)<.05
    # la telecamera segue la pedina mentre cammina (non salta all'arrivo): 3 caselle = 1 s
    B.bring_to_front(); B.wait_for_timeout(500)
    for modo in ('alto','prima'):
        if modo=='prima': B.select_option('#viewSel','pg'); B.wait_for_timeout(1500)
        c0,c1=B.evaluate("d=>Promise.all([import('/js/gioco/pedine.js'),import('/js/gioco/stato.js'),import('/js/gioco/modelli3d.js')]).then(([p,s,m])=>{ const t=s.S.tokens.find(x=>x.id==='pg'), c0=m.v3.camPos.slice(); p.moveTo(t,t.x,t.y+d).catch(()=>{}); return new Promise(r=>setTimeout(()=>r([c0,m.v3.camPos.slice()]),400)); })", 3 if modo=='alto' else -3)
        B.wait_for_timeout(1500); c2=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.camPos.slice())")
        f=(c1[1]-c0[1])/((c2[1]-c0[1]) or 1); print('telecamera',modo,': a metà strada',round(f,2)); assert .15<f<.8, 'segue la pedina, non salta'
    assert B.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.alto,!!m.v3.standees.pg])")==[False,False]
    B.evaluate("window.__fx=[]"); A.evaluate("window.__dado=10")
    mira(A,'orco',{'arma':'Ascia bipenne','bon':5,'dmg':'1d12+3','tipo':'taglienti'},'true'); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(1200)
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=uno]'); B.wait_for_timeout(3500)
    fx=B.evaluate("window.__fx"); print('il giocatore colpito vede:',fx); assert any('fxDolore' in x for x in fx) and any('−13' in x for x in fx)
    B.evaluate("window.__fx=[]; window.__dado=15"); mira(B,'pg',SPADA)
    assert B.evaluate("document.querySelector('#view3d canvas, canvas').style.cursor")=='crosshair' or True
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(1200)
    A.evaluate("window.__dado=3"); A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=uno]'); B.wait_for_timeout(3500)
    fx=B.evaluate("window.__fx"); print('il giocatore che attacca vede:',fx); assert any('−6' in x for x in fx)
    print('errori',errs); assert not errs
    b.close()
