import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Barra in basso (stile Baldur's Gate 3), fila dei turni del giocatore, «Muovi» con il percorso, «Fine turno».
# (impostazione presa dalla prova degli attacchi): il giocatore (solo nel suo turno) sceglie il bersaglio, il server tira, il Master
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

    # scheda del personaggio (pedina senza personaggio dell'account: la scheda sta nel tavolo)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',max:'4',u:1}]}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    assert B.is_visible('#hudBar'), 'barra in basso per il giocatore'
    assert A.is_hidden('#hudBar'), 'non per il Master (per ora)'
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('icone:',nomi)
    assert B.locator('#hudBar .hbS[aria-label="Pozione di guarigione"] .oiPic, #hudBar .hbS[aria-label="Pozione di guarigione"] svg').count()>=1
    assert 'Tridente' in nomi and 'Arco corto' in nomi and 'Ira' in nomi and 'Pozione di guarigione' in nomi and 'Corda di canapa' not in nomi
    # pozione dalla barra: conferma, poi la seconda (l'ultima) sparisce dallo zaino
    for k in range(2):
        B.click('#hudBar .hbS[aria-label="Pozione di guarigione"]'); B.wait_for_timeout(300); B.click('#modalBody [data-r=si]'); B.wait_for_timeout(1500)
    its=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].inv.items.map(i=>i.n)",tid); print('zaino dopo 2 pozioni:',its); assert 'Pozione di guarigione' not in its
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))")
    # armi stile BG3: solo quelle equipaggiate (lo spadone resta nello zaino), gli attacchi non-arma sempre; in mano il tridente
    print('armi nella barra:',[n for n in nomi if n in ('Tridente','Arco corto','Spadone','Morso')]); assert 'Spadone' not in nomi and 'Morso' in nomi
    assert B.get_attribute('#hudBar .hbS.inMano','aria-label')=='Tridente'
    # il tridente (da lancio) in Mischia è un attacco in mischia; il pugnale nella 2ª mano c'è, con l'azione bonus
    B.hover('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); print('tridente:',tip.replace('\n',' | ')); assert 'in mischia' in tip and 'distanza' not in tip
    assert 'Pugnale (2ª mano)' in nomi
    # portata e gittata: tridente (lancio 6/18) sull'orco a 6 m → lo lancia con svantaggio (il goblin è accanto); spadone a 6 m → no
    pr=B.evaluate("import('/js/gioco/attacchi.js').then(a=>import('/js/gioco/stato.js').then(s=>{const T=id=>s.S.tokens.find(t=>t.id===id);return [a.portata({mischia:true,portata:1.5,distanza:true,gitt:[6,18]},T('pg'),T('orco')),a.portata({mischia:true,portata:1.5},T('pg'),T('orco')),a.portata({mischia:true,portata:1.5},T('pg'),T('gob')),a.portata({},T('pg'),T('orco'))]}))")
    print('portata:',pr); assert pr[0]['ok'] and pr[0]['adv']==-1 and pr[0]['lancio'] and not pr[1]['ok'] and pr[2]['ok'] and pr[2]['adv']==0 and pr[3]['ok']
    B.hover('#hudBar .hbS[aria-label="Pugnale (2ª mano)"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); print('pugnale:',tip.replace('\n',' | ')); assert 'bonus' in tip and '1d4' in tip and '1d4+' not in tip
    assert B.is_disabled('#hudBar [data-act=muovi]') and B.is_disabled('#hudBar [data-act=fine]'), 'fuori dal combattimento: niente Muovi né Fine turno'
    assert B.locator('#plancia [data-act^="roll:atk"]').count()==0, 'il pannello di destra non tira più'
    B.click('#hudBar [data-act="tab:prove"]'); B.wait_for_timeout(200); assert B.locator('#hudBar .hbS[data-act^="roll:sk:"]').count()==18
    B.click('#hudBar [data-act="tab:tutto"]'); B.wait_for_timeout(200)
    # il dettaglio passando sopra
    B.hover('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); print('dettaglio:',tip.replace('\n',' | ')); assert 'Colpire' in tip and '+7' in tip
    # combattimento: tocca a Brakkar
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",tid)
    B.wait_for_timeout(1200)
    assert B.is_visible('#cbStrip') and B.locator('#cbStrip .sp').count()==2 and B.is_hidden('#cbWin'), 'il giocatore vede i ritratti, non la finestra'
    print('fila dei turni:',B.inner_text('#cbStrip').replace('\n',' | '))
    assert B.locator('#cbStrip .sp.on.me').count()==1
    risorse=B.inner_text('#hudBar .hbRes'); print('risorse:',risorse.replace('\n',' ')); assert '9 m' in risorse
    if os.environ.get('FOTO'): B.screenshot(path='/tmp/barra_2d.png')
    # in combattimento trascinare la pedina non la sposta: solo «Muovi»
    r=B.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>p.moveTo(s.S.tokens.find(t=>t.id==='pg'),4,6).then(()=>'mossa',e=>e.message)))"); print('spostamento normale in combattimento:',r)
    assert 'Muovi' in r
    # Muovi: caselle colorate, percorso attorno al goblin (5,4), conferma con un clic su (7,4)
    B.click('#hudBar [data-act=muovi]'); B.wait_for_timeout(400)
    n=B.locator('#arrows .muovi rect').count(); print('caselle raggiungibili:',n); assert n>20 and B.is_visible('#mvBanner')
    xy=B.evaluate("([x,y])=>Promise.all([import('/js/gioco/stato.js'),import('/js/gioco/camera.js')]).then(([s,c])=>{const g=s.grid(),r=s.vp.getBoundingClientRect(),cam=s.S.cam;return [r.left+cam.x+(g.ox+(x+.5)*g.size)*cam.z, r.top+cam.y+(g.oy+(y+.5)*g.size)*cam.z]})",[7,4])
    B.mouse.move(xy[0],xy[1]); B.wait_for_timeout(300)
    assert B.locator('#arrows .live circle').count()>6, 'percorso a pallini'
    if os.environ.get('FOTO'): B.screenshot(path='/tmp/barra_muovi.png')
    B.mouse.click(xy[0],xy[1]); B.wait_for_timeout(1500)
    d=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg']",tid); print('arrivata a',d['x'],d['y'],'tappe',d.get('pp'))
    assert [d['x'],d['y']]==[7,4] and d.get('pp'), 'arriva girando attorno al goblin'
    # Muovi resta attivo con i metri rimasti (il movimento si può spezzare)
    assert B.is_visible('#mvBanner') and '4,5 m' in B.inner_text('#mvBanner') and B.locator('#arrows .muovi rect').count()>5
    risorse=B.inner_text('#hudBar .hbRes'); print('dopo il passo:',risorse.replace('\n',' ')); assert '4,5 m' in risorse
    # in campo aperto va dritto: da (7,4) a (9,5) nessuna tappa in mezzo
    xy=B.evaluate("([x,y])=>import('/js/gioco/stato.js').then(s=>{const g=s.grid(),r=s.vp.getBoundingClientRect(),cam=s.S.cam;return [r.left+cam.x+(g.ox+(x+.5)*g.size)*cam.z, r.top+cam.y+(g.oy+(y+.5)*g.size)*cam.z]})",[9,5])
    B.mouse.move(xy[0],xy[1]); B.wait_for_timeout(200); B.mouse.click(xy[0],xy[1]); B.wait_for_timeout(1500)
    d=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg']",tid); print('dritto a',d['x'],d['y'],'tappe',d.get('pp'))
    assert [d['x'],d['y']]==[9,5] and len(d.get('pp') or [])<=4
    assert B.is_visible('#mvBanner') and '1,5 m' in B.inner_text('#mvBanner')
    # fuori portata: 1 casella rimasta → (9,9) non si raggiunge
    xy=B.evaluate("([x,y])=>Promise.all([import('/js/gioco/stato.js')]).then(([s])=>{const g=s.grid(),r=s.vp.getBoundingClientRect(),cam=s.S.cam;return [r.left+cam.x+(g.ox+(x+.5)*g.size)*cam.z, r.top+cam.y+(g.oy+(y+.5)*g.size)*cam.z]})",[9,9])
    B.mouse.click(xy[0],xy[1]); B.wait_for_timeout(500); d=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg']",tid); assert [d['x'],d['y']]==[9,5]
    # un attacco dalla barra chiude «Muovi» (si sceglie chi colpire)
    B.click('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(300); assert B.is_hidden('#mvBanner') and B.locator('#arrows .muovi').count()==0
    B.keyboard.press('Escape'); B.wait_for_timeout(200)
    # un attacco con l'arco: lo impugna (gratis), il tridente no più
    B.click('#hudBar .hbS[aria-label="Arco corto"]'); B.wait_for_timeout(600)
    assert (not B.evaluate("document.body.classList.contains('mira')")) and 'Niente frecce' in B.inner_text('#toast'), 'senza frecce l\'arco non tira'
    B.keyboard.press('Escape'); B.wait_for_timeout(600)
    assert B.get_attribute('#hudBar .hbS.inMano','aria-label')=='Arco corto'
    ara=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg'].ara",tid); print('in mano (3D):',ara); assert ara=='arco'
    B.click('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(600); B.keyboard.press('Escape'); B.wait_for_timeout(300)
    assert B.get_attribute('#hudBar .hbS.inMano','aria-label')=='Tridente'
    # Fine turno
    B.click('#hudBar [data-act=fine]'); B.wait_for_timeout(800)
    req=A.evaluate("()=>Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/combatReq/')||k.includes('/reqs/')||k.includes('combatReqs'))"); print('richiesta di fine turno:',req)
    assert 'In attesa' in B.inner_text('#hudBar .hbEnd')
    # in 3D (dall'alto) la barra resta; il menu in alto si nasconde (qui lo si prova: tv_menu3d)
    B.evaluate("localStorage.setItem('tv_menu3d','1')")
    B.click('#view3dBtn'); B.wait_for_timeout(3000); assert B.is_visible('#hudBar')
    op=B.evaluate("getComputedStyle(document.getElementById('toolbar')).opacity"); print('menu in alto in 3D, opacità:',op); assert float(op)<.1 and B.is_visible('#tbHandle')
    r=B.locator('#tbHandle').bounding_box(); B.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2); B.wait_for_timeout(400); assert float(B.evaluate("getComputedStyle(document.getElementById('toolbar')).opacity"))>.9
    B.mouse.move(500,500); B.wait_for_timeout(1200); assert float(B.evaluate("getComputedStyle(document.getElementById('toolbar')).opacity"))<.1
    B.click('#hudBar [data-act=muovi]'); B.wait_for_timeout(500)
    nt=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.mvTiles?m.v3.mvTiles.count:0)"); print('3D: caselle raggiungibili',nt); assert nt>5
    # nomi sopra le creature 3D (impostazione «Nomi»), e una creatura a terra non si gira più
    B.wait_for_timeout(1500)
    k=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.gob.barsKey)"); print('etichetta del goblin:',k); assert 'Goblin' in k
    assert 'Brakkar' not in B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.pg.barsKey||'')"), 'il proprio nome non serve'
    hy=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees.pg;return s.barsSpr?[+(s.barsSpr.position.y-s.barsSpr.scale.y/2).toFixed(2),+s.cr.h.toFixed(2)]:null})"); print('barre (base) / altezza modello:',hy); assert hy and hy[0]>hy[1]
    B.evaluate("document.getElementById('setBtn').click()"); B.click('.setNav [data-s=map]'); B.click('#namesBtn'); B.wait_for_timeout(500)
    assert 'Goblin' not in B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.gob.barsKey)")
    B.click('#namesBtn'); B.click('#setX'); B.wait_for_timeout(300)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','gob'),{hp:0,down:true}))",tid); B.wait_for_timeout(3500)
    print('stato goblin',B.evaluate("import('/js/gioco/modelli3d.js').then(m=>[m.v3.standees.gob.cr.cur,m.v3.standees.gob.down])"))
    y0=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.gob.cr.yaw)")
    A.evaluate("import('/js/gioco/pedine.js').then(p=>p.setFacing('gob',2.5))"); B.wait_for_timeout(1500)
    y1=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.standees.gob.cr.yaw)"); print('goblin a terra, rotazione prima/dopo:',y0,y1); assert abs(y1-y0)<.01
    # contatore FPS dalle impostazioni (Aspetto)
    mv_prima=B.evaluate("(()=>{const b=document.getElementById('mvBanner');return !!b&&!b.hidden&&getComputedStyle(b).display!=='none'})()")
    B.evaluate("document.getElementById('setBtn').click()"); B.click('.setNav [data-s=look]'); B.wait_for_timeout(300); B.screenshot(path=OUT+'barra_impostazioni_muovi.png')
    assert B.evaluate("(()=>{const b=document.getElementById('mvBanner');return !b||getComputedStyle(b).display==='none'})()"), 'il riquadro del movimento non copre le impostazioni'
    B.click('#fpsBtn'); B.click('#setX'); B.wait_for_timeout(1300)
    if mv_prima: assert B.evaluate("getComputedStyle(document.getElementById('mvBanner')).display!=='none'"), 'chiuse le impostazioni il riquadro torna'; B.screenshot(path=OUT+'barra_muovi_dopo.png')
    print('riquadro del movimento prima:',mv_prima)
    t=B.inner_text('#fpsBox'); print('contatore:',t); assert 'FPS' in t and 'scatti' in t and B.is_visible('#fpsBox')
    # telecamera dall'alto: sopra la testa del personaggio
    cy=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>[+m.v3.camera.position.y.toFixed(2),+m.v3.pitch.toFixed(2)])"); print('telecamera (altezza, inclinazione):',cy); assert cy[1]<=-.5
    if os.environ.get('FOTO'): B.screenshot(path='/tmp/barra_3d.png')
    B.evaluate("document.getElementById('setBtn').click()"); B.click('#fpsBtn'); B.click('#setX'); assert B.is_hidden('#fpsBox')
    B.keyboard.press('Escape'); B.wait_for_timeout(300); assert B.evaluate("import('/js/gioco/modelli3d.js').then(m=>!m.v3.mvTiles)")
    # girare la visuale manda solo l'orientamento: le pagine girano le pedine senza ridisegnare tutto (luci, 3D, combattimento)
    for pg in (A,B): pg.evaluate("import('/js/gioco/stato.js').then(s=>{window.__np=0;window.__ns=0;s.on('pedine',()=>window.__np++);s.on('sguardi',()=>window.__ns++)})")
    B.evaluate("import('/js/gioco/pedine.js').then(p=>p.setFacing('pg',1.23))"); A.wait_for_timeout(900)
    np=[pg.evaluate("[window.__np,window.__ns]") for pg in (A,B)]; print('ridisegni dopo una girata (pedine, sguardi):',np)
    assert all(x[0]==0 and x[1]>=1 for x in np)
    assert abs(A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='pg').fy)")-1.23)<.01
    print('errori',errs); assert not errs
    b.close()
