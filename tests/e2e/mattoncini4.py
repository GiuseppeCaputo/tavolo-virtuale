import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Padronanze delle armi (Fiaccare, Vessazione, Spinta, Colpo di striscio, scadenze al cambio di turno) e lotta
# (Afferrare dalla barra → proposta al Master → afferrato; svantaggio contro altri; si libera allontanandosi).
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
with sync_playwright() as p:
    # (blocco A in mattoncini.py) Mattoncini, blocco D: passivi (vantaggio e immunità contro le condizioni sulla carta del Master) e recuperi quando si tira l'iniziativa.
    # Mattoncini: dopo un colpo a segno il giocatore vede le proposte (Punizione divina con lo slot, Colpo stordente,
    # un privilegio scritto a mano); confermando, al Master arriva la carta: danni extra senza TS, oppure TS + condizione.
    # Aggressore selvaggio: sulla carta dei danni del Master «ritira», una volta per turno.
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
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'spada'},40,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},60,12).then(()=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{mon:'goblin-minion'}))]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    A.evaluate("""t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Monaco',lv:4},{n:'Paladino',lv:10}],ab:{for:10,des:16,cos:14,int:10,sag:14,car:12},
      atk:[],res:[{n:'Punti focus',auto:'focus',u:3},{n:'Metabolismo straordinario',auto:'metab',u:0}],
      featList:[{n:'Metabolismo straordinario',src:'Monaco 2',d:'x'},{n:'Retaggio fatato',src:'Elfo',d:'x'},{n:'Aura di coraggio',src:'Paladino 10',d:'x'}],
      spell:{ab:'car',list:[{n:'Blocca persone',lv:2,prep:true,kind:'save',sab:'sag',t:'1 azione',r:'18 metri',d:"L'incantatore sceglie un umanoide entro gittata. Il bersaglio deve superare un tiro salvezza su Saggezza, altrimenti rimane paralizzato per la durata dell'incantesimo."}]}}))""",tid)
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{hp:20}))")
    A.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1800)
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{hp:t.hp,st:t.st||{},conds:t.conds||{}}:null})",id)
    P=lambda: B.inner_text('#propCarta').replace('\n',' | ') if B.is_visible('#propCarta') else ''
    st=T('pg')['st']; print('pedina:',st); assert st.get('vc')=='affascinato' and st.get('ic')=='spaventato'
    # 1) combattimento: quando l'iniziativa di Brakkar c'è, Metabolismo straordinario (punti focus e PF)
    comb=lambda ini: (A.evaluate("([t,i])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,started:false,turn:'',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:i,set:i!==null},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,ini]), A.wait_for_timeout(1800))
    comb(None); assert P()==''
    comb(15); pr=P(); print('iniziativa:',pr); assert 'Inizia il combattimento' in pr and 'Metabolismo straordinario' in pr and '1d6+4' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_iniziativa.png')
    h=T('pg')['hp']; B.evaluate("window.__dado=3"); B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(2000); B.evaluate("window.__dado=0")
    res=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].res",tid); print('cariche:',res); assert res[0]['u']==0 and res[1]['u']==1
    print('PF:',h,'→',T('pg')['hp']); assert T('pg')['hp']==min(h+7, 40+0) or T('pg')['hp']==h+7
    # 2) carta del Master: un effetto con Affascinato → «vantaggio»; con Spaventato → «immune» e la condizione non si mette
    def effetto(cond):
        B.evaluate("([t,c])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.collection(f.db,'tables',t,'aree')),{by:f.auth.currentUser.uid,da:'gob',nome:'Prova',ab:'sag',abN:'Saggezza',cd:14,dmg:'',tipo:'',meta:false,bersagli:['pg'],stato:'attesa',ts:Date.now(),effetto:'',cond:c}))",[tid,cond]); A.wait_for_timeout(1500)
        A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(1500); return A.inner_text('#tsCarta').replace('\n',' | ')
    c=effetto('affascinato'); print('affascinato:',c); assert 'vantaggio (contro affascinato)' in c
    A.click('#tsCarta [data-pg="0:0"]'); A.wait_for_timeout(500); A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1200); assert T('pg')['conds'].get('affascinato')
    c=effetto('spaventato'); print('spaventato:',c); assert 'immune a spaventato' in c
    A.locator('#tsCarta').screenshot(path=OUT+'mattoncini_immune.png')
    A.click('#tsCarta [data-pg="0:0"]'); A.wait_for_timeout(500); A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1200); print('condizioni:',T('pg')['conds']); assert not T('pg')['conds'].get('spaventato')
    # 3) incantesimo con TS su un bersaglio: si sceglie il bersaglio, va al Master con TS, CD e la condizione (Paralizzato)
    A.evaluate("([t])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:false,entries:[]}))",[tid]); A.wait_for_timeout(1500)
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1000)
    B.click('#hudBar .hbS[aria-label="Blocca persone"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:s2"]'); B.wait_for_timeout(600)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(1800)
    x=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts).slice(-1)[0]",tid)
    print('incantesimo:',{k:x.get(k) for k in ['nome','ab','cd','bersagli','cond']}); assert x['nome']=='Blocca persone' and x['ab']=='sag' and x['bersagli']==['gob'] and x['cond']=='paralizzato' and x['cd']==8+5+1
    sl=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].spell.slots",tid); assert sl[1]['u']==1, sl
    A.evaluate("window.__dado=1"); A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(1500); A.evaluate("window.__dado=0")
    c=A.inner_text('#tsCarta').replace('\n',' | '); print('carta:',c); assert 'fallito → Paralizzato' in c
    A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1200); assert T('gob')['conds'].get('paralizzato')
    # 4) il Master spegne «Incantesimi su un bersaglio» e «Privilegi passivi» (Impostazioni → Regole)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{bersagli:false,passivi:false}))",tid); B.wait_for_timeout(2500)
    n=len([1 for k in A.evaluate("t=>Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.startsWith('tables/'+t+'/aree/'))",tid)])
    B.click('#hudBar .hbS[aria-label="Blocca persone"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:s2"]'); B.wait_for_timeout(800)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(1500)
    n2=len(A.evaluate("t=>Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.startsWith('tables/'+t+'/aree/'))",tid)); print('aree:',n,'→',n2); assert n2==n, 'niente scelta del bersaglio: si fa a voce'
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(2500)
    st=T('pg')['st']; print('pedina senza passivi:',st); assert 'vc' not in st and 'ic' not in st
    A.click('#setBtn'); A.click('#setWin .setNav [data-s=regole]'); A.wait_for_timeout(500)
    A.locator('#setWin .setBox').screenshot(path=OUT+'mattoncini_regole.png')
    A.click('#regoleBox [data-tutte="0"]'); A.wait_for_timeout(1000)
    on=A.evaluate("import('/js/gioco/regoleauto.js').then(r=>r.AUTO.map(([k])=>r.auto(k)))"); print('tutto manuale:',on); assert not any(on)
    print('errori',errs); assert not errs
    b.close()
