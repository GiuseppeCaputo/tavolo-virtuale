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
    # (blocco A in mattoncini.py) Mattoncini, blocco B: a 0 PF, col d20 a 1 e a inizio turno.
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
    A.evaluate("""t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:11}],ab:{for:16,des:14,cos:16,int:8,sag:12,car:10},
      atk:[{n:'Ascia',ab:'for',prof:true,dmg:'1d12',addMod:true,type:'Taglienti'}],res:[{n:'Ira',auto:'ira',u:0},{n:'Resistenza implacabile',auto:'implac',u:0}],attivi:{ira:true},
      featList:[{n:'Ira implacabile',src:'Barbaro 11',d:'x'},{n:'Resistenza implacabile',src:'Orco',d:'x'},{n:'Fortuna',src:'Halfling',d:'x'},
        {n:'Respiro del lupo',src:'mio',d:'scritto da me',mt:{q:'turno',ok:'Tira 1d4 in più al primo attacco'}}]}))""",tid)
    A.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    turno=lambda e,r: (A.evaluate("([t,e,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:r,started:true,turn:e,next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,e,r]), A.wait_for_timeout(1800))
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{hp:t.hp,conds:t.conds||{}}:null})",id)
    P=lambda: B.inner_text('#propCarta').replace('\n',' | ') if B.is_visible('#propCarta') else ''
    # 1) inizio del mio turno: il promemoria del privilegio scritto a mano
    turno('e2',1); assert P()=='', 'niente al caricamento né nel turno degli altri'
    turno('e1',1); pr=P(); print('inizio turno:',pr); assert 'Inizia il tuo turno' in pr and 'Respiro del lupo' in pr and 'Tira 1d4' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_turno.png')
    B.click('#propCarta [data-pk=ok]'); B.wait_for_timeout(800); assert P()==''
    # 2) a 0 PF: Resistenza implacabile (carica) e Ira implacabile (TS Cos CD 10, poi 15)
    hp0=lambda: (A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','pg'),{hp:0}))",tid), B.wait_for_timeout(1800))
    hp0(); pr=P(); print('a 0 PF:',pr); assert 'Sei sceso a 0 PF' in pr and 'Resistenza implacabile' in pr and 'Ira implacabile' in pr and 'CD 10' in pr and 'resti a 22 PF' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_zero.png')
    B.click('#propCarta .propR:has-text("Resistenza implacabile") [data-pk=usa]'); B.wait_for_timeout(1800)
    print('PF dopo Resistenza implacabile:',T('pg')['hp']); assert T('pg')['hp']==1
    res=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].res",tid); assert res[1]['u']==1, res
    turno('e2',1); turno('e1',2); B.click('#propCarta [data-px]') if B.is_visible('#propCarta') else None
    hp0(); pr=P(); print('di nuovo a 0:',pr); assert 'Resistenza implacabile' not in pr and 'CD 10' in pr
    B.evaluate("window.__dado=12"); B.click('#propCarta [data-pk=ts]'); B.wait_for_timeout(2000); B.evaluate("window.__dado=0")
    print('PF dopo Ira implacabile:',T('pg')['hp']); assert T('pg')['hp']==22
    hp0(); pr=P(); print('terza volta:',pr); assert 'CD 15' in pr, 'la CD sale di 5'
    B.click('#propCarta [data-px]'); B.wait_for_timeout(500)
    # 3) 1 naturale col d20: Fortuna dell'halfling ritira; il nuovo tiro si tiene anche se è 1
    B.evaluate("window.__dado=1"); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.roll('1d20+5','Atletica'))"); B.wait_for_timeout(1800)
    pr=P(); print('1 naturale:',pr); assert 'Hai fatto 1 col d20 (Atletica)' in pr and 'Fortuna' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_uno.png')
    B.click('#propCarta [data-pk=ritira]'); B.wait_for_timeout(2000); B.evaluate("window.__dado=0")
    assert P()=='', 'niente proposta sul nuovo tiro'
    ul=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/rolls/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts).slice(-1)[0].label",tid); print('ultimo tiro:',ul); assert 'Atletica · Fortuna' in ul
    print('errori',errs); assert not errs
    b.close()
