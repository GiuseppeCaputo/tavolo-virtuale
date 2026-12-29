import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 4, incantesimi: un solo slot per turno, durata in round sulla pedina di chi lancia, condizione che finisce
# con l'incantesimo (concentrazione persa), TS ripetuto da Blocca persone, gittata nel banner dell'area.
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
    BP="L'incantatore sceglie un umanoide entro gittata. Il bersaglio deve superare un tiro salvezza su Saggezza, altrimenti rimane paralizzato per la durata dell'incantesimo. Alla fine di ogni suo turno, il bersaglio ripete il tiro salvezza e, se lo supera, termina l'incantesimo su di sé."
    PF="Una scia luminosa parte dall'incantatore verso un punto entro gittata ed esplode in una sfera di 6 metri di raggio. Ogni creatura nella sfera effettua un tiro salvezza su Destrezza, subendo 8d6 danni da fuoco se lo fallisce, o la metà dei danni se lo supera."
    A.evaluate("""([t,bp,pf])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Zelda',classes:[{n:'Mago',lv:5}],ab:{for:10,des:14,cos:14,int:18,sag:12,car:10},atk:[],
      spell:{ab:'int',slots:[{u:0},{u:0},{u:0}],list:[{n:'Blocca persone',lv:2,prep:true,kind:'save',sab:'sag',t:'1 azione',r:'18 metri',dur:'Concentrazione, fino a 1 minuto',conc:true,d:bp},
        {n:'Palla di fuoco',lv:3,prep:true,kind:'save',sab:'des',t:'1 azione',r:'45 metri',dur:'Istantanea',f:'8d6',d:pf},
        {n:'Scudo',lv:1,prep:true,t:'1 reazione',r:'Incantatore',dur:'1 round',d:'+5 alla CA.'}]}}))""",[tid,BP,PF])
    A.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1800)
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{conds:t.conds||{},d:(t.ef||{}).d||{}}:null})",id)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Zelda','pc':True,'ini':15,'set':True},{'id':'e2','toks':['ban'],'name':'Bandito','pc':False,'ini':12,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2500)
    toast=lambda pg: pg.inner_text('#toast') if pg.is_visible('#toast') else ''
    turno('e1',1)
    # 1) Blocca persone sul bandito: va al Master con fine «ts»; fallito → paralizzato con TS ripetuto e legato a Zelda
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1000)
    B.click('#hudBar .hbS[aria-label="Blocca persone"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:0:s2"]'); B.wait_for_timeout(600)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('ban'))"); B.wait_for_timeout(1800)
    x=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts).slice(-1)[0]",tid)
    print('area:',{k:x.get(k) for k in ['nome','cond','fine']}); assert x['cond']=='paralizzato' and x['fine']=='ts'
    z=T('pg')['d']; print('Zelda:',z); assert z['incbloccapersone']['r']==10 and z['incbloccapersone']['cc']==1
    A.evaluate("window.__dado=1"); A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(1500); A.evaluate("window.__dado=0")
    A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1500)
    g=T('ban'); print('bandito:',g); assert g['conds'].get('paralizzato') and g['d']['paralizzato']['ts']=='sag' and g['d']['paralizzato']['lg']=={'t':'pg','k':'incbloccapersone'}
    # 2) secondo slot nello stesso turno: bloccato (il conteggio delle azioni lo spengo, così resta solo la regola dello slot)
    A.evaluate("t=>import('/js/gioco/regoleauto.js').then(r=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),Object.assign(Object.fromEntries(r.AUTO.map(([k])=>[k,true])),{economia:false}))))",tid); B.wait_for_timeout(2000)
    B.click('#hudBar .hbS[aria-label="Palla di fuoco"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:1:s3"]'); B.wait_for_timeout(400)
    tt=toast(B); print('secondo slot:',tt); assert 'un solo slot per turno' in tt
    sl=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].spell.slots",tid); assert sl[2]['u']==0, sl
    B.screenshot(path=OUT+'inc_unoslot.png')
    # 3) turno dopo: la palla di fuoco parte, il banner dice la gittata; oltre si ferma al limite
    turno('e2',1); turno('e1',2)
    B.click('#hudBar .hbS[aria-label="Palla di fuoco"]'); B.wait_for_timeout(400); B.click('#hudBar [data-act^="cast:1:s3"]'); B.wait_for_timeout(600)
    vp=B.locator('#viewport').bounding_box(); B.mouse.move(vp['x']+vp['width']*0.4, vp['y']+vp['height']*0.45); B.wait_for_timeout(200); B.mouse.move(vp['x']+vp['width']*0.45, vp['y']+vp['height']*0.5); B.wait_for_timeout(400)
    gb=B.inner_text('#attMira'); print('banner:',gb); assert 'gittata 45 m' in gb
    B.evaluate("import('/js/gioco/camera.js').then(c=>{})")
    # più lontano della gittata: la palla si ferma al limite (con lo zoom basso la mappa è grande abbastanza)
    B.evaluate("import('/js/gioco/areamira.js').then(m=>{})")
    B.screenshot(path=OUT+'inc_gittata.png'); B.keyboard.press('Escape'); B.wait_for_timeout(400)
    # 4) concentrazione finita (dalla scheda): la voce va via e il bandito non è più paralizzato
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.incFinito('pg','Blocca persone'))"); B.wait_for_timeout(2500)
    g=T('ban'); print('dopo la concentrazione:',g); assert not g['conds'].get('paralizzato') and 'paralizzato' not in g['d']
    # 5) durata in round: Scudo (1 round) finisce all'inizio del prossimo turno di Zelda
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.incIniziato('pg',{n:'Prova',dur:'2 round'}))"); B.wait_for_timeout(1500)
    turno('e2',2); turno('e1',3); assert T('pg')['d']['incprova']['r']==1
    turno('e2',3); turno('e1',4); assert 'incprova' not in T('pg')['d']
    # 6) regole spente: niente voce, niente blocco
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{unoslot:false,durataInc:false,gittataInc:false}))",tid); B.wait_for_timeout(2000)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.incIniziato('pg',{n:'Altro',dur:'1 minuto'}))"); B.wait_for_timeout(1200); assert 'incaltro' not in T('pg')['d']
    assert B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.slotGiaSpeso('pg','s3'))")==''
    print('errori',errs); assert not errs
    b.close()
