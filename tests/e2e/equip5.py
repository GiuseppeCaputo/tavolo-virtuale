import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 5, equipaggiamento: armatura e scudo senza addestramento, arma senza competenza, Pesante, Ricarica (un colpo
# per azione anche con Attacco extra), carico oltre la capacità (velocità 1,5 m). Con le regole spente: niente.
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
      return Promise.all([K('pg',{name:'Zelda',x:4,y:4,owner:u,m3:'bandito'},30,12),K('ban',{name:'Bandito',x:7,y:4,m3:'bandito'},20,12).then(()=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','ban'),{mon:'goblin-minion'}))]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    col=lambda c: A.evaluate("c=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]===c).map(([k,v])=>v)",c)
    def scheda(extra):
        base={'v':1,'nome':'Zelda','classes':[{'n':'Guerriero','lv':5}],'ab':{'for':8,'des':14,'cos':14,'int':12,'sag':10,'car':10},
          'prof':{'armi':'Armi semplici','arm':'Armature leggere'},'featList':[{'n':'Attacco extra'}],'ac':{'mode':'medium','base':14,'arm':'Corazza a scaglie','shield':False},
          'atk':[{'n':'Balestra a mano','ab':'des','prof':True,'dmg':'1d6','addMod':True,'type':'perforanti','note':'Leggera, munizioni (gittata 9/36; quadrello), ricarica'},
                 {'n':'Pugnale','ab':'acc','prof':True,'dmg':'1d4','addMod':True,'type':'perforanti','note':'Accurata, lancio (gittata 6/18), leggera'},
                 {'n':'Arco lungo','ab':'des','prof':True,'dmg':'1d8','addMod':True,'type':'perforanti','note':'Due mani, munizioni (gittata 45/180; freccia), pesante'}],
          'inv':{'items':[{'n':'Quadrelli','q':20,'w':0.075},{'n':'Masso','q':1,'w':70}],'noCoins':True},
          'hud':{'mel':1,'rng':0,'eq':{'munizioni':'Quadrelli'}},'spell':{'ab':'int','slots':[{'u':0}],'list':[{'n':'Dardo di fuoco','lv':0,'kind':'atk','r':'36 m','f':'2d10','d':'Un dardo di fuoco.'}]}}
        base.update(extra)
        A.evaluate("([t,s])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),s))",[tid,base]); A.wait_for_timeout(1500)
    scheda({}); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1800)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Zelda','pc':True,'ini':15,'set':True},{'id':'e2','toks':['ban'],'name':'Bandito','pc':False,'ini':12,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2500)
    toast=lambda pg: pg.inner_text('#toast') if pg.is_visible('#toast') else ''
    R="([k,a])=>import('/js/gioco/regole.js').then(R=>import('/js/gioco/stato.js').then(s=>{const sh=s.S.sheets&&s.S.sheets.pg; return null}))"
    # 1) fuori dal combattimento: il tiro col Pugnale (Accurata → Des) ha svantaggio per l'armatura media senza addestramento
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1000)
    B.click('#hudBar .hbS[aria-label="Pugnale"]'); B.wait_for_timeout(1500)
    r=[x for x in col('rolls') if x.get('label','').startswith('Pugnale')][-1]; print('pugnale:',r.get('formula'),'|',r.get('nota'))
    assert 'armatura senza addestramento' in r.get('nota','') and '2d20' in r.get('formula','')
    # 2) Balestra a mano (da guerra): niente competenza, Des +2 → +2 (con la competenza sarebbe +5)
    B.click('#hudBar .hbS[aria-label="Balestra a mano"]'); B.wait_for_timeout(1500)
    r=[x for x in col('rolls') if x.get('label','').startswith('Balestra')][-1]; print('balestra:',r.get('formula'),'|',r.get('nota'))
    assert '+2' in r.get('formula','') and 'senza competenza' in r.get('nota','')
    # 3) incantesimi bloccati dall'armatura
    B.click('#hudBar .hbS[aria-label="Dardo di fuoco"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:"]'); B.wait_for_timeout(800); tt=toast(B); print('incantesimo:',tt); assert 'Non puoi lanciare incantesimi' in tt
    B.keyboard.press('Escape'); B.wait_for_timeout(300)
    # 4) Pesante: Arco lungo con Des 14 nessuno svantaggio da Pesante; con For 8 lo Spadone sì (dalle funzioni)
    pes=B.evaluate("import('/js/gioco/regole.js').then(R=>[R.motivoPesante({ab:{for:8,des:14}},{note:'Due mani, pesante'}),R.motivoPesante({ab:{for:8,des:14}},{note:'Due mani, munizioni (gittata 45/180; freccia), pesante'})])")
    print('pesante:',pes); assert pes==['Pesante (For sotto 13)','']
    # 5) in combattimento: velocità 1,5 m per il carico (70 kg su 60), e la Balestra a mano spara una volta per azione
    turno('e1',1)
    mv=B.inner_text('#hudBar .hbMv'); print('movimento:',mv); assert '1,5 m' in mv
    B.click('#hudBar .hbS[aria-label="Balestra a mano"]'); B.wait_for_timeout(600); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('ban'))"); B.wait_for_timeout(1500)
    B.locator('#hudBar .hbS[aria-label="Balestra a mano"]').dispatch_event('click'); B.wait_for_timeout(500); tt=toast(B); print('secondo colpo:',tt); assert 'Ricarica' in tt
    B.screenshot(path=OUT+'equip_ricarica.png')
    # 6) scudo senza addestramento: niente +2 alla CA (14 + Des 2 = 16)
    scheda({'ac':{'mode':'light','base':11,'arm':'Armatura di cuoio','shield':True}})
    ca=B.evaluate("import('/js/gioco/regole.js').then(R=>import('/js/firebase.js').then(()=>0))")
    ca=A.evaluate("t=>import('/js/gioco/regole.js').then(R=>R.acValue(JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']))",tid); print('CA con lo scudo senza addestramento:',ca); assert ca==13
    B.locator('#hudBar .hbPort').dispatch_event('click'); B.wait_for_timeout(1500); B.screenshot(path=OUT+'equip_scheda.png')
    txt=B.inner_text('#shWin'); assert 'Scudo senza addestramento' in txt and 'Senza competenza' in txt, txt[:300]
    B.locator('#shWin #shX').dispatch_event('click'); B.wait_for_timeout(500)
    # 7) regole spente: niente svantaggio, competenza piena, velocità normale
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{addestramento:false,pesante:false,ricarica:false,carico:false}))",tid); B.wait_for_timeout(2000)
    turno('e2',1); turno('e1',2)
    mv=B.inner_text('#hudBar .hbMv'); print('movimento spento:',mv); assert '1,5 m' not in mv
    print('errori',errs); assert not errs
    b.close()
