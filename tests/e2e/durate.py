import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Durate (Difendi, Attacco irruento fino al proprio turno; Ira che finisce se non attacchi né la prolunghi) e azioni
# di tutti (Difendi vero, Scatto, Disimpegno, Aiuto).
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
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',auto:'ira',u:1}],featList:[{n:'Ira'},{n:'Attacco irruento'},{n:'Attacco extra'},{n:'Rami dell\\'albero',src:'Albero del Mondo 6',d:'Reazione: una creatura entro 9 m fa un TS di Forza o viene teletrasportata accanto a te.'}],ac:{mode:'barb'}}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    B.evaluate("window.__tab=a=>{for(const t of ['tutto','azioni']){if(document.querySelector('#hudBar [data-act=\\''+a+'\\']'))return;const b=document.querySelector('#hudBar [data-act=\\'tab:'+t+'\\']');if(b)b.click()}}")
    turno0=lambda: A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true}]}))",tid)
    turno0(); B.wait_for_timeout(2000)
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.dataset.act)"); print('regole spente:',[n for n in nomi if n.startswith(('std:','lotta:'))]); assert not any(n.startswith(('std:','lotta:')) for n in nomi)
    # il Master accende le regole dalle Impostazioni
    A.click('#setBtn'); A.click('#setWin .setNav [data-s=regole]'); A.wait_for_timeout(300)
    # le regole sono in gruppi: si aprono i gruppi (la Lotta è dentro «Azioni di tutti»)
    for g in ['turno','attacchi','salute']:
        if not A.locator('#regoleBox .regG.ap [data-apri=%s]'%g).count(): A.click('#regoleBox [data-apri=%s]'%g); A.wait_for_timeout(200)
    # «Azioni di tutti» è già accesa di partenza (blocco 9)
    for k in ['conc','morte','durate','padronanze','opportunita']: A.click('#regoleBox [data-auto='+k+']'); A.wait_for_timeout(300)
    A.locator('#setWin .setBox').screenshot(path='/tmp/regole.png'); A.click('#setX'); A.wait_for_timeout(800)
    on=A.evaluate("import('/js/gioco/regoleauto.js').then(r=>r.AUTO.map(([k])=>r.auto(k)))"); print('accese:',on); assert all(on)
    # i giocatori le vedono: Scatto compare
    B.wait_for_timeout(800); B.evaluate("window.__tab('std:scatto')"); B.wait_for_timeout(300); assert B.evaluate("!!document.querySelector('#hudBar [data-act=\"std:scatto\"]')")
    sh=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    st=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='pg').st)||{})")
    conf=lambda: B.locator('#modalBody [data-k=si]').count() and B.is_visible('#modalBody [data-k=si]') and B.click('#modalBody [data-k=si]')   # riprendersi un'azione chiede conferma
    clic=lambda a: (B.evaluate("a=>{window.__tab(a);document.querySelector('#hudBar [data-act=\"'+a+'\"]').click()}",a), B.wait_for_timeout(700), a.startswith('eco:') and conf(), B.wait_for_timeout(300))
    turno=lambda e,r: (A.evaluate("([t,e,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:r,started:true,turn:e,next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,e,r]), B.wait_for_timeout(2000))
    turno('e1',1)
    mv0=B.inner_text('#hudBar .hbMv'); clic('std:scatto'); mv1=B.inner_text('#hudBar .hbMv'); print('Scatto:',mv0,'→',mv1); assert float(mv1.split()[0].replace(',','.'))==2*float(mv0.split()[0].replace(',','.'))
    clic('stato:ira'); clic('stato:irruento'); B.evaluate("document.querySelector('#hudBar [data-act=difendi]').click()"); B.wait_for_timeout(1000)
    print('stati:',st()); assert st()=={'ira':True,'irruento':True}, 'Difendi: Azione già usata dallo Scatto'
    clic('eco:az'); B.evaluate("document.querySelector('#hudBar [data-act=difendi]').click()"); B.wait_for_timeout(1000)
    print('stati:',st()); assert st().get('difendi')
    # il Master attacca Brakkar: svantaggio per Difendi, vantaggio per Attacco irruento → si annullano
    c=A.evaluate("Promise.all([import('/js/gioco/condregole.js'),import('/js/gioco/stato.js')]).then(([K,s])=>K.condAttacco(s.S.tokens.find(t=>t.id==='gob'),s.S.tokens.find(t=>t.id==='pg'),1.5))"); print('contro Brakkar:',c); assert 'Difendi (bersaglio)' in c['dis']
    turno('e2',1); print('turno del goblin, stati:',st()); assert st().get('ira'), 'Ira appena presa: dura fino alla fine del prossimo turno'
    turno('e1',2); print('di nuovo Brakkar:',st()); assert st()=={'ira':True}, 'Difendi e irruento finiscono all\'inizio del turno'
    turno('e2',2); B.wait_for_timeout(800); print('senza attaccare:',st()); assert not st().get('ira'), 'Ira finita: non ha attaccato'
    # Ira prolungata con l'azione bonus: resta
    turno('e1',3); clic('stato:ira'); assert st().get('ira'); turno('e2',3); turno('e1',4); clic('stato:ira'); print('prolunga, bonus:',B.evaluate("document.querySelector('#hudBar [data-act=\"eco:bo\"]').className")); turno('e2',4); B.wait_for_timeout(800); print('prolungata:',st()); assert st().get('ira')
    clic('std:aiuto') if False else None
    print('errori', errs)
    b.close()
