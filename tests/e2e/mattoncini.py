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
    PUN="Si lancia subito dopo aver colpito un bersaglio con un'arma da mischia o con un colpo senz'armi.\\nIl bersaglio subisce 2d8 danni radiosi extra dall'attacco."
    A.evaluate("""([t,pun])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Paladino',lv:5},{n:'Monaco',lv:5}],ab:{for:16,des:14,cos:14,int:8,sag:14,car:14},
      atk:[{n:'Spada lunga',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Taglienti'}],hud:{mel:0},res:[{n:'Punti focus',auto:'focus',u:0}],
      featList:[{n:'Colpo stordente',src:'Monaco 5',d:'x'},{n:'Aggressore selvaggio',src:'talento',d:'x'},{n:"Rami dell'albero",src:'Barbaro 6',d:'scritto da me',mt:{q:'colpo',turno:true,dadi:'1d6',tipo:'contundenti',ts:'for',cdAb:'for',cond:'prono',ok:'Se supera: niente.'}}],
      spell:{ab:'car',list:[{n:'Punizione divina',lv:1,prep:true,t:'1 azione bonus',f:'2d8',up:'1d8',d:pun}]}}))""",[tid,PUN])
    A.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    turno=lambda e,r: (A.evaluate("([t,e,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:r,started:true,turn:e,next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,e,r]), A.wait_for_timeout(1500))
    turno('e1',1)
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{hp:t.hp,conds:t.conds||{},st:t.st||{}}:null})",id)
    aree=lambda: A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)",tid)
    print('pedina:',T('pg')['st']); assert T('pg')['st'].get('ag'), 'Aggressore selvaggio sulla pedina per il Master'
    def colpo():
        B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.attacca('pg',{arma:'Spada lunga',bon:7,dmg:'1d8+3',tipo:'taglienti',kind:'fendente'},false))"); B.wait_for_timeout(300)
        B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2000)
        A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1500)
    # 1) colpo: il Master ritira con Aggressore selvaggio (una volta sola), poi applica
    colpo()
    carta=A.inner_text('#attCarte'); print('carta danni:',carta.replace('\n',' | ')); assert 'Aggressore selvaggio: ritira' in carta
    A.click('#attCarte [data-k=aggr]'); A.wait_for_timeout(1200)
    carta=A.inner_text('#attCarte'); print('dopo ritira:',carta.replace('\n',' | ')); assert 'ritirati' in carta and A.locator('#attCarte [data-k=aggr]').count()==0
    A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(3500)
    # 2) il giocatore vede le proposte
    assert B.is_visible('#propCarta'), 'proposte dopo il colpo'
    pr=B.inner_text('#propCarta'); print('proposte:',pr.replace('\n',' | '))
    assert 'Punizione divina' in pr and 'Colpo stordente' in pr and "Rami dell'albero" in pr and 'CD 15' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_proposte.png'); B.screenshot(path=OUT+'mattoncini_giocatore.png')
    # Punizione divina con uno slot di 2°: 3d8 radiosi senza TS, slot e azione bonus spesi
    B.click('#propCarta [data-pk=s2]'); B.wait_for_timeout(1500); print('toast:', B.evaluate("[...document.querySelectorAll('.toast,#toasts *')].map(x=>x.textContent).join(' | ')"), errs)
    x=aree()[-1]; print('al Master:',{k:x.get(k) for k in ['nome','ab','cd','dmg','tipo','bersagli','cond']}); assert x['nome']=='Punizione divina' and x['dmg']=='3d8' and x['ab']=='' and x['tipo']=='radiosi' and x['bersagli']==['gob']
    sl=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].spell.slots",tid); print('slot:',sl[:2]); assert sl[1]['u']==1
    pr=B.inner_text('#propCarta'); assert 'Punizione divina' not in pr and 'Colpo stordente' in pr, 'la punizione non si ripete, il resto resta'
    A.wait_for_timeout(1000); c=A.inner_text('#tsCarta'); print('carta Master:',c.replace('\n',' | ')); assert 'usa Punizione divina' in c and 'Senza tiro salvezza' in c
    A.screenshot(path=OUT+'mattoncini_master1.png')
    h=T('gob')['hp']; A.evaluate("window.__dado=4"); A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(2500); A.evaluate("window.__dado=0")
    c=A.inner_text('#tsCarta'); print('esito:',c.replace('\n',' | ')); assert 'colpito' in c
    A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1500); print('PF goblin:',h,'→',T('gob')['hp']); assert T('gob')['hp']==h-12
    # Colpo stordente: 1 punto focus, TS Costituzione CD 8+4+2 = 14, se fallisce Stordito
    B.click('#propCarta .propR:has-text("Colpo stordente") [data-pk=usa]'); B.wait_for_timeout(1500)
    x=aree()[-1]; print('stordente:',{k:x.get(k) for k in ['nome','ab','cd','dmg','cond','effetto']}); assert x['ab']=='cos' and x['cd']==14 and x['cond']=='stordito' and not x['dmg']
    fo=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].res",tid); assert fo[0]['u']==1, fo
    A.wait_for_timeout(1000); A.evaluate("window.__dado=1"); A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(2500); A.evaluate("window.__dado=0")
    c=A.inner_text('#tsCarta'); print('esito:',c.replace('\n',' | ')); assert 'fallito → Stordito' in c and 'Se supera' in c
    A.screenshot(path=OUT+'mattoncini_master2.png')
    A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1500); print('condizioni goblin:',T('gob')['conds']); assert T('gob')['conds'].get('stordito')
    # Rami dell'albero (scritto a mano): 1d6 contundenti + TS Forza CD 8+4+3 = 15, se fallisce Prono
    B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(1500)
    x=aree()[-1]; print('rami:',{k:x.get(k) for k in ['nome','ab','cd','dmg','tipo','cond']}); assert x['nome']=="Rami dell'albero" and x['ab']=='for' and x['cd']==15 and x['dmg']=='1d6' and x['cond']=='prono'
    assert B.is_hidden('#propCarta'), 'proposte finite'
    A.wait_for_timeout(1000); A.click('#tsCarta [data-c=no]'); A.wait_for_timeout(800)
    # 3) un secondo colpo nello stesso turno: Colpo stordente e Rami (una volta per turno) non tornano, la punizione sì; niente più Aggressore selvaggio
    colpo(); carta=A.inner_text('#attCarte'); assert A.locator('#attCarte [data-k=aggr]').count()==0, 'una volta per turno'
    A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(3500)
    pr=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('secondo colpo:',pr.replace('\n',' | '))
    assert 'Colpo stordente' not in pr and 'Rami' not in pr
    # 4) la scheda: in modifica i mattoncini del privilegio scritto a mano; in lettura il riassunto
    B.evaluate("import('/js/gioco/scheda.js').then(m=>m.openSheet('pg'))"); B.wait_for_timeout(2000)
    B.evaluate("import('/js/gioco/scheda.js').then(m=>{m.W.tab='main';m.render()})"); B.wait_for_timeout(500)
    t=B.inner_text('#shWin'); i=t.find('Rami'); print('scheda:',t[i:i+200].replace('\n',' | '))
    B.evaluate("import('/js/gioco/scheda.js').then(m=>{m.W.mode='edit';m.render()})"); B.wait_for_timeout(800)
    sel=B.evaluate("[...document.querySelectorAll('#shWin [data-k$=\".mt.q\"]')].map(x=>x.dataset.k+'='+x.value)"); print('mattoncini in modifica:',sel)
    assert 'featList.2.mt.q=colpo' in sel and 'featList.0.mt.q=colpo' in sel, 'Rami scritto a mano e Colpo stordente dell\'SRD già impostato'
    el=B.locator('#shWin .shMt').first; el.scroll_into_view_if_needed(); B.wait_for_timeout(300)
    box=B.locator('#shWin .shWeap.form').filter(has=B.locator('[data-k="featList.2.n"]')); box.scroll_into_view_if_needed(); box.screenshot(path=OUT+'mattoncini_scheda.png')
    print('errori',errs); assert not errs
    b.close()
