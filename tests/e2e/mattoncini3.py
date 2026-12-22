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
    # (blocco A in mattoncini.py) Mattoncini, blocco C: reazioni quando ti attaccano (nota sulla carta del Master) e quando ti colpiscono.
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
    SCUDO="Si lancia quando è colpito da un tiro per colpire o bersagliato dall'incantesimo dardo incantato. Fino all'inizio del suo prossimo turno ottiene +5 alla CA."
    A.evaluate("""([t,sc])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Monaco',lv:5},{n:'Mago',lv:3}],ab:{for:10,des:16,cos:14,int:14,sag:14,car:8},
      ac:{mode:'monk'},atk:[],res:[{n:'Punti focus',auto:'focus',u:0}],
      featList:[{n:'Devia attacchi',src:'Monaco 3',d:'x'},{n:'Spine del rovo',src:'mio',d:'scritto da me',mt:{q:'ferito',dadi:'1d6',tipo:'perforanti',ts:'des',cdAb:'sag',ok:''}}],
      spell:{ab:'int',list:[{n:'Scudo',lv:1,prep:true,t:'1 reazione',d:sc}]}}))""",[tid,SCUDO])
    A.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{hp:t.hp}:null})",id)
    P=lambda: B.inner_text('#propCarta').replace('\n',' | ') if B.is_visible('#propCarta') else ''
    def attacco():
        A.evaluate("window.__dado=12"); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.attacca('gob',{arma:'Scimitarra',bon:4,dmg:'1d6+2',tipo:'taglienti',kind:'fendente'},true))"); A.wait_for_timeout(300)
        A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(2500); A.evaluate("window.__dado=0")
    # 1) il goblin attacca Brakkar: Brakkar vede Scudo (slot) e Devia attacchi (reazione)
    attacco(); pr=P(); print('ti attaccano:',pr); assert 'ti attacca' in pr and 'Scudo' in pr and '+5 alla CA' in pr and 'Devia attacchi' in pr and '1d10+8' in pr
    B.locator('#propCarta').screenshot(path=OUT+'mattoncini_attaccato.png')
    B.evaluate("window.__dado=6"); B.click('#propCarta .propR:has-text("Devia attacchi") [data-pk=usa]'); B.wait_for_timeout(2000); B.evaluate("window.__dado=0")
    assert P()=='', 'una sola reazione'
    c=A.inner_text('#attCarte'); print('carta del Master:',c.replace('\n',' | ')); assert 'reagisce: Devia attacchi' in c and 'danni −14' in c
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1500)
    c=A.inner_text('#attCarte'); print('carta dei danni:',c.replace('\n',' | ')); assert 'Con la reazione 0' in c
    A.locator('#attCarte').screenshot(path=OUT+'mattoncini_reazione_master.png')
    h=T('pg')['hp']; A.click('#attCarte [data-k=danR]'); A.wait_for_timeout(3500); print('PF:',h,'→',T('pg')['hp']); assert T('pg')['hp']==h
    ar=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v)",tid); assert all(x['stato']=='fatto' for x in ar if x.get('reaz')), ar
    # 2) di nuovo: Scudo → +5 alla CA nella carta del Master (CA 15 → 20)
    attacco(); B.click('#propCarta .propR:has-text("Scudo") [data-pk=s1]'); B.wait_for_timeout(1800)
    c=A.inner_text('#attCarte'); print('con Scudo:',c.replace('\n',' | ')); assert 'reagisce: Scudo' in c and 'contro CA 20' in c
    sl=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg'].spell.slots",tid); assert sl[0]['u']==1, sl
    # 3) colpisce lo stesso: dopo il colpo la reazione verso chi ha colpito (scritta a mano) va al Master sul goblin
    A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1500); A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(4500)
    pr=P(); print('ti hanno colpito:',pr); assert 'ti ha colpito' in pr and 'Spine del rovo' in pr
    B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(1800)
    x=[v for v in A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)",tid)][-1]
    print('al Master:',{k:x.get(k) for k in ['nome','bersagli','ab','cd','dmg','tipo']}); assert x['bersagli']==['gob'] and x['ab']=='des' and x['cd']==13 and x['dmg']=='1d6'
    print('errori',errs); assert not errs
    b.close()
