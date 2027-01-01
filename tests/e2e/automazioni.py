import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Automazioni dei privilegi dell'SRD: Ira dalla barra (carica, danni +2, resistenze sulla pedina per il Master),
# Attacco extra (Azione 1/2), velocità con Movimento veloce, stati nella scheda, riposo che li spegne.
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
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',auto:'ira',u:1}],featList:[{n:'Ira'},{n:'Attacco irruento'},{n:'Attacco extra'},{n:'Movimento veloce'}],ac:{mode:'barb'}}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    sh=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    pt=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id==='pg');return {rx:t.rx||null,st:t.st||null}})")
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('icone:',nomi)
    assert nomi.count('Ira')==1 and 'Attacco irruento' in nomi, 'una sola icona per l\'Ira (stato e carica insieme)'
    assert B.inner_text('#hudBar .hbS[data-act="stato:ira"] .q')=='3/4'
    B.hover('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); print('prima:',tip.replace('\n',' | ')); assert '1d8+4' in tip
    B.click('#hudBar .hbS[data-act="stato:ira"]'); B.wait_for_timeout(1500)
    s=sh(); print('attivi:',s.get('attivi'),'ira usate:',s['res'][0]['u']); assert s['attivi']=={'ira':True} and s['res'][0]['u']==2
    assert B.inner_text('#hudBar .hbS[data-act="stato:ira"] .q')=='2/4'
    B.hover('#hudBar .hbS[aria-label="Tridente"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); print('in ira:',tip.replace('\n',' | ')); assert '1d8+2+4' in tip
    B.hover('#hudBar .hbS[aria-label="Arco corto"]'); B.wait_for_timeout(200); tip=B.inner_text('#hbTip'); assert '1d6+2 ' in tip or tip.strip().endswith('1d6+2 perforanti'), tip
    p=pt(); print('pedina:',p); assert p['st']=={'ira':True} and 'taglienti' in p['rx']
    # il Master che applica i danni: resistenza suggerita (½)
    d=A.evaluate("import('/js/gioco/attacchi.js').then(a=>import('/js/gioco/stato.js').then(s=>a.difese(s.S.tokens.find(t=>t.id==='pg'),'Taglienti')))"); print('difese:',d); assert d['sug']=='mezzo'
    # scheda: stati e automatici
    B.click('#hudBar .hbPort'); B.wait_for_timeout(1200)
    txt=B.inner_text('#shWin .shStati'); print('scheda:',txt.replace('\n',' | ')); assert 'Ira' in txt and '2 attacchi' in txt and 'velocità +3' in txt
    assert B.locator('#shWin .shStato.on[data-stato="ira"]').count()==1
    assert '+3 m' in B.inner_text('#shWin .shVitals')
    B.click('#shWin .shStato[data-stato="ira"]'); B.wait_for_timeout(1800)
    assert not sh().get('attivi',{}).get('ira'); p=pt(); print('dopo:',p); assert p['st']=={}
    # due tridenti: uno in Mischia e uno in Distanza → due icone; in mischia niente lancio (portata 1,5 m)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{hud:{mel:0,rng:0,eq:{mano2:'Pugnale'}}}))",tid); B.wait_for_timeout(1500)
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.getAttribute('aria-label')+'='+b.dataset.act)"); print('due tridenti:',nomi)
    B.keyboard.press('Escape'); B.wait_for_timeout(300); B.locator('#hudBar').screenshot(path='/tmp/barra.png')
    assert B.locator('#hudBar .hbS.atkM svg').count()>=2 and B.locator('#hudBar .hbS.atkD svg').count()==1 and B.locator('#hudBar .hbS.atkM img, #hudBar .hbS.atkM .oiPic').count()==0
    assert 'Tridente (mischia)=roll:atk:0:m' in nomi and 'Tridente (lancio)=roll:atk:0:r' in nomi
    info=[]
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.__a=s.hooks.attacca;s.hooks.attacca=(d,i)=>{window.__i=(window.__i||[]).concat([i]);return true}})")
    B.evaluate("document.querySelector('#hudBar .hbS[data-act=\\'roll:atk:0:m\\']').click()"); B.wait_for_timeout(400); B.evaluate("document.querySelector('#hudBar .hbS[data-act=\\'roll:atk:0:r\\']').click()"); B.wait_for_timeout(400)
    info=B.evaluate("window.__i"); print('info:',info)
    assert info and len(info)==2
    if info:
        assert info[0].get('mischia') and not info[0].get('distanza') and info[0].get('portata')==1.5
        assert info[1].get('distanza') and info[1].get('gitt')==[6,18]
    # combattimento, turno di Brakkar: con l'Azione spesa niente attacchi; clic sulla spia e torna libera
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",tid); B.wait_for_timeout(1800)
    conf=lambda: B.locator('#modalBody [data-k=si]').count() and B.is_visible('#modalBody [data-k=si]') and B.click('#modalBody [data-k=si]')   # riprendersi un'azione chiede conferma
    clic=lambda a: (B.evaluate("a=>document.querySelector('#hudBar [data-act=\"'+a+'\"]').click()",a), B.wait_for_timeout(400), a.startswith('eco:') and conf(), B.wait_for_timeout(200))
    n0=len(B.evaluate("window.__i||[]")); clic('roll:atk:0:m'); assert len(B.evaluate("window.__i"))==n0+1, 'Azione libera: attacca'
    clic('eco:az'); clic('roll:atk:0:m'); assert len(B.evaluate("window.__i"))==n0+1, 'Azione spesa: niente attacco'
    clic('eco:az'); clic('roll:atk:0:m'); assert len(B.evaluate("window.__i"))==n0+2, 'spia cliccata: di nuovo libera'
    # Bonus speso: niente Ira e niente seconda mano
    clic('eco:bo'); clic('stato:ira'); assert not (sh().get('attivi') or {}).get('ira'), 'Ira bloccata col Bonus speso'
    clic('roll:off'); assert len(B.evaluate("window.__i"))==n0+2
    # grigi: Bonus speso → seconda mano e Ira grigie; riposi grigi in combattimento; attacchi ancora colorati
    g=B.evaluate("Object.fromEntries([...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>[b.dataset.act,b.classList.contains('spent')]))"); print('grigi:',g)
    assert g['roll:off'] and g['stato:ira'] and g['rest:0'] and g['rest:1'] and not g['roll:atk:0:m']
    B.hover('#hudBar .hbS[data-act="rest:1"]'); B.wait_for_timeout(200); assert 'combattimento' in B.inner_text('#hbTip')
    clic('rest:1'); assert sh()['res'][0]['u']>0, 'niente riposo in combattimento'
    B.locator('#hudBar').screenshot(path='/tmp/barra_grigi.png')
    # condizioni: il goblin privo di sensi accanto → vantaggio (attacco vero, col server); Brakkar avvelenato → svantaggio,
    # insieme si annullano
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.attacca=s.hooks.__a})")
    def condi(id,c): A.evaluate("([t,id,c])=>import('/js/gioco/pedine.js').then(p=>p.change(id,{conds:c}))",[tid,id,c]); A.wait_for_timeout(1500)
    condi('gob',{'privo':1})
    clic('roll:atk:0:m'); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    ultimo=lambda: A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v&&v.arma&&v.stato).sort((a,b)=>a.ts-b.ts).pop()")
    u=ultimo(); print('attacco sul goblin privo di sensi:',u['adv'],u['stato']); assert u['adv']==1
    A.evaluate("t=>import('/js/firebase.js').then(f=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k,v])=>k.includes('/attacchi/')&&v.stato==='attesa').forEach(([k])=>f.updateDoc(f.doc(f.db,...k.split('/')),{stato:'annullato'})))",tid); B.wait_for_timeout(1200)
    # Brakkar stordito: tutto grigio, niente azioni, TS Destrezza fallito da solo; afferrato: velocità 0
    condi('pg',{'stordito':1,'afferrato':1}); B.wait_for_timeout(500)
    g=B.evaluate("Object.fromEntries([...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>[b.dataset.act,b.classList.contains('spent')]))"); print('stordito, grigi:',g)
    assert g['roll:atk:0:m'] and g['roll:atk:0:r']
    n0=len(att()); clic('eco:az'); clic('eco:az'); clic('roll:atk:0:m'); assert len(att())==n0 and (not B.evaluate("document.body.classList.contains('mira')")), 'stordito: niente attacco'
    mv=B.inner_text('#hudBar .hbMv'); print('movimento afferrato:',mv); assert mv.strip().startswith('0')
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.__r=s.hooks.roll;s.hooks.roll=(f,l)=>{window.__r=[f,l];return null}})")
    clic('tab:prove'); clic('roll:sv:des'); r=B.evaluate("window.__r"); print('TS Destrezza stordito:',r); assert r[0]=='0' and 'fallito' in r[1]
    clic('roll:sv:sag'); r=B.evaluate("window.__r"); assert r[0]!='0'
    condi('pg',{'avvelenato':1}); clic('roll:sk:atletica'); r=B.evaluate("window.__r"); print('Atletica avvelenato:',r); assert 'kl1' in r[0]
    print('errori', errs)
    b.close()
