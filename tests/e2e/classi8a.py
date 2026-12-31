import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 8a, classi: Barbaro (Colpo brutale con due effetti al 17, Balzo istintivo), Guerriero (Mente tattica, Spostamento
# tattico, Attacchi studiati), Monaco (Raffica di colpi, Difesa paziente, Passo del vento, Elusione, Autorigenerazione).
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
      return Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('gob',{name:'Goblin',x:6,y:5},60,15,'goblin-warrior')]);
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
    # ---------- Barbaro 17 ----------
    scheda({'classes':[{'n':'Barbaro','lv':17}],'featList':[{'n':'Ira'},{'n':'Attacco irruento'},{'n':'Attacco extra'},{'n':'Colpo brutale'},{'n':'Balzo istintivo'},{'n':'Potenza indomabile'}],
      'res':[{'n':'Ira','auto':'ira','u':0}],'atk':[{'n':'Ascia bipenne','ab':'for','prof':True,'dmg':'1d12','addMod':True,'type':'taglienti','note':'Due mani, pesante'}]})
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    turno('e1',1); tab('tutto'); B.wait_for_timeout(300)
    ico('Ira'); B.wait_for_timeout(800); print('Balzo istintivo, movimento aperto:',MVon()); assert MVon()
    fineMV(); B.wait_for_timeout(300)
    ico('Attacco irruento'); B.wait_for_timeout(500); ico('Colpo brutale'); B.wait_for_timeout(500)
    B.screenshot(path=OUT+'classi_brutale.png')
    B.click('#modalBody [data-k=spinta]'); B.wait_for_timeout(300); B.click('#modalBody [data-k=tendini]'); B.wait_for_timeout(800)
    print('Colpo brutale:',SH()['attivi'].get('brutale')); assert SH()['attivi']['brutale']=='spinta+tendini'
    B.evaluate("window.__dado=15"); tab('armi') if B.locator('#hudBar .hbTabs [data-act="tab:armi"]').count() else None
    ico('Ascia bipenne'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('attacco:',{k:a.get(k) for k in ['cb','adv','dmg','nota','bon']}); assert a['cb']=='spinta+tendini' and '2d10' in a['dmg'] and a['adv']==0
    bon1=a['bon']
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(3500)
    g=TK('gob'); print('goblin dopo il colpo:',g['x'],g['ef']); assert g['x']==9 and g['ef'].get('tendini')=='pg'
    assert 'brutale' not in SH()['attivi'], 'si spegne dopo l\'attacco'
    # Colpo frantumante di un altro: +5 al mio attacco
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('gob',{ef:{frantuma:'xx'}}))"); A.wait_for_timeout(800)
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('gob',{x:6}))"); A.wait_for_timeout(800)
    ico('Ascia bipenne'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('frantumante:',a.get('bon'),a.get('nota')); assert a['bon']==bon1+5 and 'frantumante' in a.get('nota','')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    # ---------- Guerriero 13 ----------
    scheda({'classes':[{'n':'Guerriero','lv':13}],'featList':[{'n':'Recuperare energie'},{'n':'Mente tattica'},{'n':'Spostamento tattico'},{'n':'Attacchi studiati'},{'n':'Attacco extra'},{'n':'Due attacchi extra'}],
      'res':[{'n':'Recuperare energie','auto':'recen','u':0}],'skills':{'atletica':1},'atk':[{'n':'Spada lunga','ab':'for','prof':True,'dmg':'1d8','addMod':True,'type':'taglienti','note':'Versatile'}]})
    turno('e2',1); turno('e1',2); tab('prove'); B.wait_for_timeout(300)
    B.click('#hudBar [data-act="roll:sk:atletica"]'); B.wait_for_timeout(1500)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('dopo la prova:',pt.replace('\n',' | ')[:160]); assert 'Mente tattica' in pt
    B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(1500)
    print('uso speso:',SH()['res'][0]['u']); assert SH()['res'][0]['u']==1
    B.click('#propCarta [data-pk=torna]'); B.wait_for_timeout(800); print('uso tornato:',SH()['res'][0]['u']); assert SH()['res'][0]['u']==0
    tab('tutto'); B.wait_for_timeout(300); print('icone:',B.evaluate("Array.from(document.querySelectorAll('#hudBar .hbS[aria-label]')).map(e=>e.getAttribute('aria-label'))")); B.locator('#hudBar .hbS[aria-label="Recuperare energie"]').nth(1).click(); B.wait_for_timeout(1500); print('toast',B.inner_text('#toast') if B.is_visible('#toast') else '')
    print('Spostamento tattico:',MVon(),SH()['attivi']); assert MVon() and SH()['attivi'].get('disimpegno')
    fineMV(); B.wait_for_timeout(1500); assert not SH()['attivi'].get('disimpegno'), 'il Disimpegno è solo per quel tratto'
    # Attacchi studiati: mancato → vantaggio al prossimo contro di lui
    B.evaluate("window.__dado=2"); ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(3000)
    print('studiati:',SH()['attivi'].get('studiati'),TK('pg')['st'].get('stud')); assert SH()['attivi']['studiati']['id']=='gob' and TK('pg')['st'].get('stud')=='gob'
    B.evaluate("window.__dado=10"); ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('attacco studiato:',a.get('adv'),a.get('nota')); assert a['adv']==1 and 'Attacchi studiati' in a.get('nota','')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    # ---------- Monaco 10 ----------
    scheda({'classes':[{'n':'Monaco','lv':10}],'featList':[{'n':'Arti marziali'},{'n':'Concentrazione da monaco'},{'n':'Concentrazione superiore'},{'n':'Elusione'},{'n':'Autorigenerazione'}],
      'res':[{'n':'Punti focus','auto':'focus','u':0}],'atk':[]})
    turno('e2',2); turno('e1',3); tab('tutto'); B.wait_for_timeout(300)
    ico('Raffica di colpi'); B.wait_for_timeout(800); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('raffica 1:',a.get('arma'),'focus',SH()['res'][0]['u']); assert a['arma']=='Raffica 1/3' and SH()['res'][0]['u']==1
    B.screenshot(path=OUT+'classi_raffica.png')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(2000)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    print('raffica 2:',att()[-1].get('arma')); assert att()[-1]['arma']=='Raffica 2/3'
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500); B.keyboard.press('Escape'); B.wait_for_timeout(300)
    turno('e2',3); turno('e1',4); tab('tutto'); B.wait_for_timeout(300)
    ico('Difesa paziente'); B.wait_for_timeout(500); B.click('#modalBody [data-k=f]'); B.wait_for_timeout(800)
    print('Difesa paziente:',SH()['attivi']); assert SH()['attivi'].get('disimpegno') and SH()['attivi'].get('difendi')
    # Elusione sulla pedina, Autorigenerazione a fine turno
    print('pedina:',TK('pg')['st']); assert TK('pg')['st'].get('el') and TK('pg')['st'].get('ar')
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{conds:{spaventato:1,avvelenato:1}}))"); A.wait_for_timeout(800)
    turno('e2',4); c=TK('pg')['conds']; print('dopo il suo turno:',c); assert len([k for k in c if c[k]])==1
    print('errori',errs); assert not errs
    b.close()
