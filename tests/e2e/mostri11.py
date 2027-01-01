import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 11, mostri: incantesimi dei mostri nella barra del Master (TS su un bersaglio con condizione, attacco con
# incantesimo, usi al giorno), Resistenza leggendaria automatica (e tolta con un clic), tana (usi in più), Parata
# sulla carta dell'attacco (+2 CA, una reazione per round), scavare (passa sotto le creature).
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
      return f.setDoc(f.doc(f.db,'tables',t,'members','pX'),{name:'Piero',role:'player'}).then(()=>Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('cap',{name:'Capitano',x:6,y:5},65,15,'bandit-captain'),K('cul',{name:'Cultista',x:9,y:5},33,13,'cultist-fanatic'),K('dr',{name:'Drago Nero',x:10,y:8,size:2},195,19,'adult-black-dragon'),K('bul',{name:'Bulette',x:2,y:9,size:2},94,17,'bulette')]));
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Brakkar','pc':True,'ini':20,'set':True},{'id':'e2','toks':['cul'],'name':'Cultista','pc':False,'ini':15,'set':True},{'id':'e3','toks':['cap'],'name':'Capitano','pc':False,'ini':14,'set':True},
           {'id':'e4','toks':['dr'],'name':'Drago Nero','pc':False,'ini':12,'set':True},{'id':'e5','toks':['bul'],'name':'Bulette','pc':False,'ini':10,'set':True}]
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
    MST=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id===id);return t.mst||{}})",id)
    gm=lambda: A.evaluate("[...document.querySelectorAll('#hudBarGm .hbS')].map(b=>b.getAttribute('aria-label')+'|'+((b.querySelector('.q')||{}).textContent||''))")
    gmIco=lambda n: A.click('#hudBarGm .hbS[aria-label="%s"]'%n)
    scheda({'classes':[{'n':'Guerriero','lv':5}],'atk':[{'n':'Spada lunga','ab':'for','prof':True,'dmg':'1d8','addMod':True,'type':'taglienti','note':''}],'res':[],'inv':{'items':[],'coins':{}},'featList':[]})
    # ---------- 1. il Cultista: gli incantesimi nella barra, uno per icona, con gli usi al giorno ----------
    turno('e2',1); A.wait_for_timeout(1500)
    l=gm(); print('barra del cultista:',l); assert 'Blocca Persone|1/1' in l and 'Comando|2/2' in l and 'Luce|' in l
    A.screenshot(path=OUT+'mostri11_barra.png')
    # Blocca Persone su Brakkar: TS Saggezza CD 12, lo tira il giocatore; fallito → Paralizzato
    gmIco('Blocca Persone'); A.wait_for_timeout(600); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(2500)
    c=A.inner_text('#tsCarta'); print('carta:',c.replace('\n',' | ')[:200]); assert 'Blocca Persone' in c and 'CD 12' in c
    A.click('#tsCarta [data-pg="0:0"]'); A.wait_for_timeout(300); A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(2000)
    print('Brakkar:',TK('pg')['conds']); assert TK('pg')['conds'].get('paralizzato')
    print('usi:',MST('cul').get('g')); assert MST('cul')['g'].get('✦Blocca Persone')==1 and 'Blocca Persone|0/1' in gm()
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{conds:{}}))"); A.wait_for_timeout(800)
    # ---------- 2. Resistenza leggendaria: Comando sul drago, il drago fallisce (2) → la usa e supera ----------
    A.evaluate("window.__dado=2"); gmIco('Comando'); A.wait_for_timeout(600); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('dr'))"); A.wait_for_timeout(2500)
    c=A.inner_text('#tsCarta'); print('carta del drago:',c.replace('\n',' | ')[:220]); assert 'Resistenza leggendaria' in c and 'superato' in c
    print('RL:',MST('dr').get('g')); assert MST('dr')['g'].get('RL')==1
    A.screenshot(path=OUT+'mostri11_resleg.png')
    A.click('#tsCarta tr[data-r="0"]'); A.wait_for_timeout(1200)
    c=A.inner_text('#tsCarta'); print('tolta:',c.replace('\n',' | ')[:160], MST('dr').get('g')); assert 'fallito' in c and MST('dr')['g'].get('RL')==0
    A.click('#tsCarta [data-c=chiudi]'); A.wait_for_timeout(1200)
    # ---------- 3. il drago: Resistenza 3/3, nella tana 4/4; Freccia acida è un attacco con incantesimo (+9) ----------
    turno('e4',1); A.wait_for_timeout(1500)
    l=gm(); print('barra del drago:',[x for x in l if 'Resist' in x or 'tana' in x or 'Freccia' in x]); assert 'Resistenza leggendaria|3/3' in l and 'Fuori dalla tana|' in l
    gmIco('Fuori dalla tana'); A.wait_for_timeout(1200); l=gm(); assert 'Resistenza leggendaria|4/4' in l and 'Nella tana|' in l and MST('dr').get('tana')
    A.evaluate("window.__dado=10"); gmIco('Freccia Acida'); A.wait_for_timeout(600); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(2500)
    a=att()[-1]; c=A.inner_text('#attCarte'); print('Freccia acida:',a.get('arma'),a.get('dmg'),c.replace('\n',' | ')[:160]); assert a['arma']=='Freccia Acida' and a['dmg']=='4d4' and '+ 9' in c
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1200)
    # ---------- 4. Parata: Brakkar colpisce il Capitano in mischia; il Master usa la Parata (+2 CA) ----------
    turno('e1',2); B.wait_for_timeout(800)
    B.evaluate("window.__dado=10"); tab('tutto'); B.wait_for_timeout(300); ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('cap'))"); A.wait_for_timeout(2500)
    c=A.inner_text('#attCarte'); print('carta:',c.replace('\n',' | ')[:220]); assert 'Parata +2 CA' in c and 'contro CA 15' in c
    A.click('#attCarte [data-k=rzm]'); A.wait_for_timeout(1200)
    c=A.inner_text('#attCarte'); print('con la parata:',c.replace('\n',' | ')[:200]); assert 'contro CA 17' in c and MST('cap').get('rr')
    A.screenshot(path=OUT+'mostri11_parata.png')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1200)
    # un secondo attacco nello stesso round: la reazione è già usata
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok)"); 
    if B.locator('#hudBar .hbE.used[data-act="eco:az"]').count(): B.click('#hudBar .hbE.used[data-act="eco:az"]'); B.wait_for_timeout(300); B.click('#modalBody [data-k=si]')
    B.wait_for_timeout(300)
    ico('Spada lunga'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('cap'))"); A.wait_for_timeout(2500)
    c=A.inner_text('#attCarte'); print('seconda:',c.replace('\n',' | ')[:200]); assert 'già usata' in c
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1200)
    # al turno del Capitano la reazione torna
    turno('e3',2); A.wait_for_timeout(1000); print('rr:',MST('cap').get('rr')); assert not MST('cap').get('rr')
    # ---------- 5. la Bulette scava: il modo resta sulla pedina e il Muovi passa sotto le creature ----------
    turno('e5',2); A.wait_for_timeout(1500)
    A.click('#hudBarGm [data-act="modo:scavare"]'); A.wait_for_timeout(800); print('modo:',MST('bul').get('modo')); assert MST('bul').get('modo')=='scavare'
    A.click('#hudBarGm [data-act=muovi]'); A.wait_for_timeout(800)
    sv=A.evaluate("import('/js/gioco/movimento.js').then(m=>[m.MV.on,m.MV.scava])"); print('muovi:',sv); assert sv==[True,True]
    A.evaluate("import('/js/gioco/movimento.js').then(m=>m.fineMuovi())")
    print('errori',errs); assert not errs
    b.close()
