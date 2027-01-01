import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 9, le azioni che mancavano: Aiuto (vantaggio al prossimo tiro dell'alleato, segnato dal Master), Nascondersi
# (Furtività CD 15 → Invisibile, finisce attaccando), Preparare (al segnale, con la reazione), Atterrare senza uccidere
# (carta dei danni del Master), Stabilizzare un compagno a 0 PF, Ispirazione eroica (data dal Master, ritira il dado).
# La regola «Azioni di tutti» ora è accesa di partenza.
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
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca,mon)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),Object.assign({owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]},mon?{mon}:{}))]);
      return f.setDoc(f.doc(f.db,'tables',t,'members','pX'),{name:'Piero',role:'player'}).then(()=>Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('gob',{name:'Goblin',x:6,y:5},60,15,'goblin-warrior'),K('al',{name:'Aldo',x:5,y:6,owner:'pX'},40,12),K('zo',{name:'Zombi',x:7,y:7},22,8,'zombie')]));
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Brakkar','pc':True,'ini':20,'set':True},{'id':'e2','toks':['gob'],'name':'Goblin','pc':False,'ini':15,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2200)
    def scheda(d):
        base={'v':1,'nome':'Brakkar','ab':{'for':20,'des':16,'cos':16,'int':8,'sag':14,'car':10},'prof':{'armi':'Armi semplici e da guerra','arm':'Armature leggere e medie; scudi'},'attivi':{},'hud':{'mel':0}}
        base.update(d); A.evaluate("([t,s])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),s))",[tid,base]); A.wait_for_timeout(1500)
    SH=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    TK=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id===id);return {x:t.x,y:t.y,ef:t.ef||{},st:t.st||{},conds:t.conds||{}}})",id)
    att=lambda: A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)")
    MVon=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.MV.on)")
    fineMV=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.fineMuovi())")
    ico=lambda n: B.click('#hudBar .hbS[aria-label="%s"]'%n)
    tab=lambda k: B.click('#hudBar .hbTabs [data-act="tab:%s"]'%k)
    mira=lambda pg,da,info,forza='false': pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    HP=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id===id)||{}).hp)",id)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))")
    PRIV=lambda n: B.locator('#hudBar .hbS[aria-label="%s"]'%n).last.click()
    AREE=lambda: A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/aree/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)")
    icone=lambda: B.evaluate("[...document.querySelectorAll('#hudBar .hbS')].map(b=>b.getAttribute('aria-label'))")
    libAz=lambda k='az': B.locator('#hudBar .hbE.used[data-act="eco:%s"]'%k).count() and (B.click('#hudBar .hbE.used[data-act="eco:%s"]'%k), B.wait_for_timeout(300), B.click('#modalBody [data-k=si]'))   # riprendersela chiede conferma
    scheda({'classes':[{'n':'Ladro','lv':5}],'skills':{'furtivita':1,'medicina':0},'atk':[{'n':'Spada lunga','ab':'for','prof':True,'dmg':'1d8','addMod':True,'type':'taglienti','note':'Versatile (1d10)'}],
      'res':[],'conc':'','inv':{'items':[],'coins':{}},'featList':[]})
    turno('e1',1); B.wait_for_timeout(800)
    # ---------- la linguetta Azioni c'è (regola accesa di partenza) con Nascondersi, Preparare, Aiuto ----------
    tab('azioni'); B.wait_for_timeout(400); l=icone(); print('azioni:',l); assert all(n in l for n in ['Aiuto','Nascondersi','Preparare','Scatto'])
    B.screenshot(path=OUT+'azioni9_barra.png')
    # ---------- Aiuto ad Aldo (di un altro giocatore: lo segna il Master) ----------
    ico('Aiuto'); B.wait_for_timeout(600); B.click('#modalBody [data-k=al]'); B.wait_for_timeout(2500)
    print('aiuto ad Aldo:',TK('al')['ef']); assert TK('al')['ef'].get('aiu',{}).get('da')=='Brakkar'
    assert B.locator('#hudBar .hbE.used[data-act="eco:az"]').count()==1, 'Aiuto spende l\'Azione'
    # ---------- Nascondersi: Furtività 18 → Invisibile, CD per trovarlo; il Master vede il segno ----------
    libAz(); B.wait_for_timeout(300); B.evaluate("window.__dado=14"); ico('Nascondersi'); B.wait_for_timeout(2500)
    sh=SH(); print('nascosto:',sh['attivi'].get('nascosto'),TK('pg')['conds'],TK('pg')['st'].get('nas')); assert sh['attivi'].get('nascosto',0)>=15 and TK('pg')['conds'].get('invisibile')==1
    segno=A.evaluate("document.querySelectorAll('#tokens .token[data-id=\"pg\"] .ci.nas').length"); print('segno nascosto (Master):',segno); assert segno==1
    A.screenshot(path=OUT+'azioni9_nascosto_master.png')
    assert 'Esci dal nascondiglio' in icone()
    # attaccando esce dal nascondiglio
    libAz(); B.wait_for_timeout(300); B.evaluate("window.__dado=12"); tab('tutto'); B.wait_for_timeout(300); ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    print('dopo l\'attacco:',SH()['attivi'].get('nascosto'),TK('pg')['conds']); assert not SH()['attivi'].get('nascosto') and not TK('pg')['conds'].get('invisibile')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    # ---------- Aiuto ricevuto: il prossimo attacco ha vantaggio (Brakkar aiutato da sé tramite il Master) ----------
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{ef:{aiu:{da:'Aldo',r:1}}}))"); A.wait_for_timeout(1500)
    libAz(); B.wait_for_timeout(300); ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('con l\'aiuto:',a.get('adv'),a.get('nota')); assert a.get('adv')==1 and 'Aiuto di Aldo' in (a.get('nota') or '')
    A.wait_for_timeout(800); assert not TK('pg')['ef'].get('aiu'), 'l\'aiuto si consuma'
    # ---------- Atterrare senza uccidere: il goblin a 3 PF, colpito in mischia ----------
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('gob',{hp:3}))"); A.wait_for_timeout(1200)
    A.evaluate("window.__dado=6"); A.click('#attCarte [data-k=si]'); A.wait_for_timeout(2000)
    ko=A.locator('#attCarte [data-k=ko]').count(); print('bottone Atterra:',ko); assert ko==1
    A.screenshot(path=OUT+'azioni9_atterra.png')
    A.click('#attCarte [data-k=ko]'); A.wait_for_timeout(4000)
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id==='gob');return [t.hp,t.conds||{}]})"); print('goblin atterrato:',g); assert g[0]==1 and g[1].get('privo')==1
    # ---------- Preparare un attacco; al segnale (turno del goblin) si usa la reazione ----------
    turno('e1',2); B.wait_for_timeout(800); tab('azioni'); B.wait_for_timeout(300)
    ico('Preparare'); B.wait_for_timeout(600); B.click('#modalBody [data-k=atk0]'); B.wait_for_timeout(1500)
    print('preparato:',SH()['attivi'].get('preparato'),TK('pg')['st'].get('prep')); assert SH()['attivi']['preparato']['k']=='attacco' and TK('pg')['st'].get('prep')=='attacco'
    turno('e2',2); B.wait_for_timeout(800); tab('tutto'); B.wait_for_timeout(300)
    assert 'Il segnale è arrivato' in icone(), icone()
    n0=len(att()); ico('Il segnale è arrivato'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    print('attacco preparato:',len(att())-n0, att()[-1].get('a')); assert len(att())==n0+1 and att()[-1]['a']=='gob'
    assert not SH()['attivi'].get('preparato') and B.locator('#hudBar .hbE.used[data-act="eco:re"]').count()==1
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    # ---------- Stabilizzare Aldo a 0 PF (Medicina 15) ----------
    turno('e1',3); B.wait_for_timeout(800)
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('al',{hp:0}))"); A.wait_for_timeout(2000)
    tab('tutto'); B.wait_for_timeout(300); assert 'Stabilizza Aldo' in icone(), icone()
    B.evaluate("window.__dado=15"); ico('Stabilizza Aldo'); B.wait_for_timeout(3000)
    ds=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(o=>o.id==='al').ds||null)"); print('Aldo:',ds); assert ds and ds['s']==3
    assert 'Stabilizza Aldo' not in icone()
    # ---------- Ispirazione eroica: il Master la dà dal menu della pedina; dopo una prova si ritira ----------
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.tokMenu('pg',400,300))"); A.wait_for_timeout(400)
    A.click('#tokMenu .tmItem[data-cat=ie]'); A.wait_for_timeout(3000)
    print('ispirazione:',SH().get('insp'),TK('pg')['st'].get('ie')); assert SH().get('insp') and TK('pg')['st'].get('ie')
    assert B.is_visible('#hudBar .hbIe')
    B.screenshot(path=OUT+'azioni9_ispirazione.png')
    B.evaluate("window.__dado=3"); tab('prove'); B.wait_for_timeout(300); ico('Atletica'); B.wait_for_timeout(2000)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('carta:',pt.replace('\n',' | ')[:160]); assert 'Ispirazione eroica' in pt
    B.screenshot(path=OUT+'azioni9_ritira.png')
    nt=B.evaluate("document.querySelectorAll('.rollPop, #rollPops > *').length")
    B.evaluate("window.__dado=17"); B.click('#propCarta .propR:has-text("Ispirazione eroica") button'); B.wait_for_timeout(2500)
    print('dopo il ritiro:',SH().get('insp')); assert not SH().get('insp')
    print('errori',errs); assert not errs
    b.close()
