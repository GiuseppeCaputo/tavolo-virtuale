import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Attacchi di opportunità: il goblin si allontana da Brakkar nel suo turno → icona per Brakkar (Reazione, attacco
# fuori turno accettato dal server); Brakkar si allontana dal goblin → riquadro del Master; Disimpegno li evita.
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
SPIA = "window.__fx=[]; new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{ if(n.classList&&(n.classList.contains('fxN')||n.classList.contains('fxDolore'))) window.__fx.push(n.className+' '+n.textContent); }))).observe(document.body,{childList:true});"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1920,'height':1000}); ctx.add_init_script(NOANIM); errs=[]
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
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'scimitarra'},30,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},20,15),K('orco',{name:'Orco',x:8,y:8},15,13)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    for pg in (A,B): pg.evaluate(SPIA)
    def att(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>Object.assign({_id:k.split('/').pop()},v)).sort((a,b)=>a.ts-b.ts)")
    def hp(id): return A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='%s')||{}).hp)"%id)
    def mira(pg,da,info,forza='false'): return pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    def clicca(pg,id): pg.click('#tokens .token[data-id="%s"]'%id); pg.wait_for_timeout(1200)
    SPADA={'arma':'Scimitarra','bon':5,'dmg':'1d6+3','tipo':'Taglienti'}

    # scheda del personaggio (pedina senza personaggio dell'account: la scheda sta nel tavolo)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',auto:'ira',u:1}],featList:[{n:'Ira'},{n:'Attacco irruento'},{n:'Attacco extra'},{n:'Rami dell\\'albero',src:'Albero del Mondo 6',d:'Reazione: una creatura entro 9 m fa un TS di Forza o viene teletrasportata accanto a te.'}],ac:{mode:'barb'}}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    B.evaluate("window.__tab=a=>{for(const t of ['tutto','azioni']){if(document.querySelector('#hudBar [data-act=\\''+a+'\\']'))return;const b=document.querySelector('#hudBar [data-act=\\'tab:'+t+'\\']');if(b)b.click()}}")
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{conc:true,morte:true,durate:true,azioni:true,padronanze:true,lotta:true,opportunita:true}))",tid); A.wait_for_timeout(1200)
    turno=lambda e,r: (A.evaluate("([t,e,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:r,started:true,turn:e,next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,e,r]), A.wait_for_timeout(2000))
    vai=lambda P,id,x,y: (P.evaluate("([id,x,y])=>{Promise.all([import('/js/gioco/pedine.js'),import('/js/gioco/stato.js')]).then(([p,s])=>p.moveTo(s.S.tokens.find(t=>t.id===id),x,y,true,[],true)).catch(()=>{})}",[id,x,y]), P.wait_for_timeout(1500))
    sposta=lambda P,id,x,y: (P.evaluate("([id,x,y])=>Promise.all([import('/js/gioco/pedine.js'),import('/js/gioco/stato.js')]).then(([p,s])=>p.moveTo(s.S.tokens.find(t=>t.id===id),x,y,true,[],true))",[id,x,y]), P.wait_for_timeout(2000))
    att=lambda: A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/attacchi/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)",tid)
    A.evaluate("import('/js/gioco/bestiario.js').then(b=>b.loadBest()).then(()=>import('/js/gioco/pedine.js')).then(p=>p.change('gob',{mon:'goblin-warrior'}))"); A.wait_for_timeout(1500)
    turno('e2',1)
    sposta(A,'gob',8,4)
    icona=B.evaluate("!!document.querySelector('#combZona [data-z=opp]')"); print('icona per Brakkar:',icona); assert icona
    B.screenshot(path=OUT+'opp_zona.png'); B.evaluate("document.querySelector('#combZona [data-z=opp]').click()"); B.wait_for_timeout(2500)
    a=att()[-1]; print('attacco di opportunità:',a['arma'],a.get('reaz'),a['stato'],a['a']); assert a.get('reaz') and a['a']=='gob'
    re=B.evaluate("document.querySelector('#hudBar [data-act=\"eco:re\"]').className"); print('reazione:',re); assert 'used' in re
    A.evaluate("t=>import('/js/firebase.js').then(f=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k,v])=>k.includes('/attacchi/')&&v.stato==='attesa').forEach(([k])=>f.updateDoc(f.doc(f.db,...k.split('/')),{stato:'annullato'})))",tid); A.wait_for_timeout(1500)
    # Brakkar nel suo turno si allontana dal goblin (rimesso accanto): il Master vede il riquadro
    sposta(A,'gob',5,4); turno('e1',2)
    # prima di muoversi: l'avviso. Annulla → la pedina resta dov'è e al Master non arriva niente
    vai(B,'pg',1,4)
    av=B.evaluate("(document.getElementById('movAvviso')||{}).innerText||''"); print('avviso:',av.replace('\n',' | ')); assert 'creatura' in av and 'Disimpegno' in av
    B.screenshot(path=OUT+'opp_avviso.png')
    B.evaluate("document.querySelector('#movAvviso [data-mv=no]').click()"); B.wait_for_timeout(1500)
    pos=B.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id==='pg');return [t.x,t.y]})"); print('dopo Annulla:',pos); assert pos==[4,4]
    assert not A.evaluate("!!document.getElementById('oppBox')&&!document.getElementById('oppBox').hidden")
    # Muoviti comunque → si muove e il Master vede il riquadro
    vai(B,'pg',1,4); B.evaluate("document.querySelector('#movAvviso [data-mv=si]').click()"); B.wait_for_timeout(2000)
    box=A.evaluate("(document.getElementById('oppBox')||{}).innerText||''"); print('Master:',box.replace('\n',' | ')); assert 'Goblin' in box and 'Brakkar' in box
    A.evaluate("document.querySelector('#oppBox [data-o^=si]').click()"); A.wait_for_timeout(2500)
    a=att()[-1]; print('il goblin attacca:',a['arma'],a.get('reaz'),a['da'],'→',a['a']); assert a['da']=='gob' and a['a']=='pg' and a.get('reaz')
    A.evaluate("t=>import('/js/firebase.js').then(f=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k,v])=>k.includes('/attacchi/')&&v.stato==='attesa').forEach(([k])=>f.updateDoc(f.doc(f.db,...k.split('/')),{stato:'annullato'})))",tid); A.wait_for_timeout(1500)
    # con Disimpegno niente attacco di opportunità
    sposta(A,'pg',4,4); turno('e2',2); turno('e1',3)
    B.evaluate("window.__tab('std:disimpegno');document.querySelector('#hudBar [data-act=\"std:disimpegno\"]').click()"); B.wait_for_timeout(1500)
    n=len(A.evaluate("[...document.querySelectorAll('#oppBox .oppR')]")) if A.evaluate("!!document.getElementById('oppBox')&&!document.getElementById('oppBox').hidden") else 0
    sposta(B,'pg',1,4)
    vis=A.evaluate("!!document.getElementById('oppBox')&&!document.getElementById('oppBox').hidden"); print('Disimpegno, riquadro del Master:',vis); assert not vis
    # il Master avvisa anche lui il giocatore (raccolta opp), per quando il mostro sparisce dalla sua vista
    n=A.evaluate("t=>Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.startsWith('tables/'+t+'/opp/')).length",tid); print('avvisi del Master:',n); assert n>=1
    # dall'avviso: «Usa Disimpegno e muoviti» → si muove, Disimpegno attivo, nessun attacco
    sposta(A,'pg',4,4); turno('e2',3); turno('e1',4)
    vai(B,'pg',1,4); assert B.evaluate("!!document.querySelector('#movAvviso [data-mv=dis]')")
    B.evaluate("document.querySelector('#movAvviso [data-mv=dis]').click()"); B.wait_for_timeout(2500)
    pos=B.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id==='pg');return [t.x,t.y,(t.st||{}).disimpegno]})"); print('con Disimpegno:',pos); assert pos[:2]==[1,4] and pos[2]
    vis=A.evaluate("!!document.getElementById('oppBox')&&!document.getElementById('oppBox').hidden"); assert not vis
    # avviso che arriva solo dal Master (il mostro è sparito nella nebbia per il giocatore): la scheda compare lo stesso
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'opp','x1'),{r:'pg',t:'gob',ts:Date.now()}))",tid); B.wait_for_timeout(1500)
    rel=B.evaluate("!!document.querySelector('#combZona [data-z=opp]')"); print('avviso dal Master:',rel); assert rel
    B.evaluate("document.querySelector('#combZona [data-z=oppno]').click()"); B.wait_for_timeout(500); assert not B.evaluate("!!document.querySelector('#combZona [data-z=opp]')")
    # cronaca: un attacco deciso compare nella riga del round
    A.evaluate("([t,u])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'attacchi','cr1'),{da:'gob',a:'pg',arma:'Scimitarra',stato:'colpito',danni:6,ts:Date.now(),by:u}))",[tid,A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")]); B.wait_for_timeout(1500)
    B.evaluate("document.querySelector('#combZona [data-z=cronaca]').click()"); B.wait_for_timeout(500)
    cr=B.evaluate("document.querySelector('#combZona .czCr').innerText"); print('cronaca:',cr.replace('\n',' | ')); assert 'Una creatura attacca Brakkar (Scimitarra): colpito, 6 danni' in cr and 'Turno di' in cr
    B.screenshot(path=OUT+'opp_cronaca.png')
    print('errori', errs)
    b.close()
