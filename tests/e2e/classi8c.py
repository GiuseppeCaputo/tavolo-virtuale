import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 8c, promemoria delle classi: Ispirazione bardica (data e usata dopo un TS), Scacciare non morti alla carta del
# Master, Marchio del cacciatore nel tiro, Metamagia dopo il lancio, Suppliche e Scaltrezza magica del warlock.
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
      return Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('gob',{name:'Goblin',x:6,y:5},60,15,'goblin-warrior'),K('al',{name:'Aldo',x:5,y:6},40,12),K('zo',{name:'Zombi',x:7,y:7},22,8,'zombie')]);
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
    # ---------- Bardo 5: Ispirazione bardica ad Aldo (lo segna il Master) ----------
    scheda({'classes':[{'n':'Bardo','lv':5}],'ab':{'for':8,'des':14,'cos':12,'int':10,'sag':12,'car':16},'featList':[{'n':'Ispirazione bardica'}],'res':[{'n':'Ispirazione bardica','auto':'ispbard','u':0}],'atk':[]})
    turno('e1',1); tab('tutto'); B.wait_for_timeout(300)
    PRIV('Ispirazione bardica'); B.wait_for_timeout(600); B.click('#modalBody [data-k=al]'); B.wait_for_timeout(3000)
    print('Aldo:',TK('al')['ef'].get('isp')); assert TK('al')['ef']['isp']['d']=='d8'
    # Brakkar ne ha uno: dopo un TS compare il pulsante
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{ef:{isp:{d:'d8',da:'Lira'}}}))"); A.wait_for_timeout(1000)
    tab('prove'); B.wait_for_timeout(300); B.click('#hudBar [data-act="roll:sv:des"]'); B.wait_for_timeout(1500)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('dopo il TS:',pt.replace('\n',' | ')[:150]); assert 'Ispirazione bardica (d8)' in pt
    B.screenshot(path=OUT+'classi_ispirazione.png')
    B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(1500); print('dado usato:',TK('pg')['ef']); assert 'isp' not in TK('pg')['ef']
    # ---------- Chierico 5: Scacciare non morti ----------
    scheda({'classes':[{'n':'Chierico','lv':5}],'ab':{'for':10,'des':10,'cos':14,'int':10,'sag':16,'car':12},'featList':[{'n':'Incanalare divinità'},{'n':'Bruciare i non morti'}],'res':[{'n':'Incanalare Divinità','auto':'incdivc','u':0}],'atk':[],'spell':{'ab':'sag','list':[]}})
    turno('e2',1); turno('e1',2); tab('tutto'); B.wait_for_timeout(300)
    PRIV('Incanalare divinità'); B.wait_for_timeout(600); B.click('#modalBody [data-k=scaccia]'); B.wait_for_timeout(2500)
    g=AREE()[-1]; print('alla carta:',{k:g.get(k) for k in ['nome','ab','cd','dmg','cond','fine','bersagli']}); assert g['nome']=='Scacciare non morti' and g['cd']==14 and g['dmg']=='3d8' and set(g['bersagli'])>={'gob','zo'}
    A.wait_for_timeout(800); ct=A.inner_text('#tsCarta'); print('carta del Master:',ct.replace('\n',' | ')[:200])
    fu=A.evaluate("Array.from(document.querySelectorAll('#tsCarta .tsChip')).map(e=>[e.textContent.trim(),e.classList.contains('fuori')])"); print('bersagli:',fu)
    assert any('Zombi' in x[0] and not x[1] for x in fu) and any('Goblin' in x[0] and x[1] for x in fu)
    A.screenshot(path=OUT+'classi_scacciare.png')
    A.click('#tsCarta [data-c=no]') if A.locator('#tsCarta [data-c=no]').count() else A.evaluate("document.querySelectorAll('#tsCarta button').forEach(b=>{if(/Annulla/.test(b.textContent))b.click()})"); A.wait_for_timeout(800)
    print('uso speso:',SH()['res'][0]['u']); assert SH()['res'][0]['u']==1
    # ---------- Ranger 17: Marchio del cacciatore (bersaglio scelto al lancio) ----------
    scheda({'classes':[{'n':'Ranger','lv':17}],'featList':[{'n':'Precisione del cacciatore'}],'conc':'','res':[],'ab':{'for':12,'des':18,'cos':14,'int':10,'sag':14,'car':10},
      'spell':{'ab':'sag','slots':[{'u':0},{'u':0}],'list':[{'n':'Marchio del cacciatore','lv':1,'prep':True,'t':'1 azione bonus','r':'27 m','dur':'Concentrazione, fino a 1 ora','conc':True,'d':'Marchi una creatura.'}]},
      'atk':[{'n':'Arco lungo','ab':'des','prof':True,'dmg':'1d8','addMod':True,'type':'perforanti','note':'Munizioni (gittata 45/180; freccia), pesante, due mani'}],'inv':{'items':[{'n':'Frecce','q':20,'w':0.025}]},'hud':{'rng':0,'eq':{'munizioni':'Frecce'}}})
    turno('e2',2); turno('e1',3); tab('tutto'); B.wait_for_timeout(300)
    B.click('#hudBar .hbS[aria-label="Marchio del cacciatore"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:s"]'); B.wait_for_timeout(1000)
    B.screenshot(path=OUT+'classi_marchio.png')
    B.click('#modalBody [data-k=zo]'); B.wait_for_timeout(1500)
    print('marchio:',SH().get('marchio'),TK('pg')['st'].get('mk')); assert SH()['marchio']=='zo' and TK('pg')['st']['mk']=='zo|1d6|1'
    segno=A.evaluate("document.querySelectorAll('#tokens .token[data-id=\"zo\"] .ci.mk').length"); print('segno sullo zombi (Master):',segno); assert segno==1
    B.evaluate("window.__dado=12"); ico('Arco lungo'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('zo'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('contro lo zombi:',a.get('dmg'),a.get('adv'),a.get('nota')); assert a['dmg'].endswith('+1d6') and 'Precisione del cacciatore' in a.get('nota','') and 'Marchio del cacciatore' in a.get('nota','')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    B.click('#hudBar .hbE.used[data-act="eco:az"]'); B.wait_for_timeout(300); B.click('#modalBody [data-k=si]'); B.wait_for_timeout(400); ico('Arco lungo'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    print('n att',len(att()),B.inner_text('#toast') if B.is_visible('#toast') else ''); a=att()[-1]; print('contro il goblin:',a.get('dmg'),a.get('bersaglio') or a.get('t')); assert '1d6' not in a['dmg']
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('zo',{hp:0}))"); A.wait_for_timeout(1500)
    print('icone:',B.evaluate("Array.from(document.querySelectorAll('#hudBar .hbS[aria-label]')).map(e=>e.getAttribute('aria-label'))")); assert B.locator('#hudBar .hbS[aria-label="Sposta il marchio"]').count()==1
    if B.locator('#hudBar .hbE.used[data-act="eco:bo"]').count(): B.click('#hudBar .hbE.used[data-act="eco:bo"]'); B.wait_for_timeout(300); B.click('#modalBody [data-k=si]'); B.wait_for_timeout(400)
    ico('Sposta il marchio'); B.wait_for_timeout(600); B.click('#modalBody [data-k=gob]'); B.wait_for_timeout(1200); print('spostato:',SH().get('marchio')); assert SH()['marchio']=='gob'
    # ---------- Stregone 3: Metamagia dopo il lancio ----------
    PF="Una scia luminosa esplode in una sfera di 6 metri di raggio. Ogni creatura nella sfera effettua un tiro salvezza su Destrezza, subendo 8d6 danni da fuoco se lo fallisce, o la metà se lo supera."
    scheda({'classes':[{'n':'Stregone','lv':5}],'ab':{'for':8,'des':14,'cos':14,'int':10,'sag':10,'car':16},'featList':[{'n':'Metamagia'},{'n':'Incantesimo intensificato'},{'n':'Incantesimo rapido'}],
      'res':[{'n':'Punti stregoneria','auto':'puntistr','u':0}],'atk':[],'conc':'','spell':{'ab':'car','slots':[{'u':0},{'u':0},{'u':0}],'list':[{'n':'Palla di fuoco','lv':3,'prep':True,'kind':'save','sab':'des','t':'1 azione','r':'45 m','dur':'Istantanea','f':'8d6','d':PF}]}})
    turno('e2',3); turno('e1',4); tab('tutto'); B.wait_for_timeout(300)
    B.click('#hudBar .hbS[aria-label="Palla di fuoco"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:s"]'); B.wait_for_timeout(1000)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('dopo il lancio:',pt.replace('\n',' | ')[:220]); assert 'Incantesimo intensificato' in pt and 'Incantesimo rapido' in pt
    B.screenshot(path=OUT+'classi_metamagia.png')
    B.keyboard.press('Escape'); B.wait_for_timeout(300)
    B.locator('#propCarta .propR:has-text("Incantesimo rapido") [data-pk=usa]').click(); B.wait_for_timeout(800)
    print('punti:',SH()['res'][0]['u']); assert SH()['res'][0]['u']==2
    # ---------- Warlock 5: Suppliche e Scaltrezza magica ----------
    scheda({'classes':[{'n':'Warlock','lv':5}],'ab':{'for':8,'des':14,'cos':14,'int':10,'sag':10,'car':18},'featList':[{'n':'Deflagrazione agonizzante'},{'n':'Scaltrezza magica'}],
      'res':[{'n':'Astuzia magica','auto':'astmag','u':0}],'atk':[],'conc':'','spell':{'ab':'car','slotAuto':True,'pact':{'m':0,'lv':0,'u':2},'list':[{'n':'Deflagrazione occulta','lv':0,'prep':True,'kind':'atk','r':'36 m','f':'1d10','d':'Un raggio di energia crepitante: 1d10 danni da forza.'}]}})
    turno('e2',4); turno('e1',5); tab('tutto'); B.wait_for_timeout(300)
    B.evaluate("window.__dado=12"); B.click('#hudBar .hbS[aria-label="Deflagrazione occulta"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:"]'); B.wait_for_timeout(600)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('zo'))"); B.wait_for_timeout(2500)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('suppliche:',pt.replace('\n',' | ')[:200]); assert 'Deflagrazione agonizzante' in pt and '+4' in pt
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    PRIV('Scaltrezza magica'); B.wait_for_timeout(1000); print('patto:',SH()['spell']['pact']); assert SH()['spell']['pact']['u']==1
    print('errori',errs); assert not errs
    b.close()
