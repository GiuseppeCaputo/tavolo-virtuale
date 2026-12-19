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
SPIA = "window.__fx=[]; new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{ if(n.classList&&(n.classList.contains('fxN')||n.classList.contains('fxDolore'))) window.__fx.push(n.className+' '+n.textContent); }))).observe(document.body,{childList:true});"
with sync_playwright() as p:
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
    T=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return t?{x:t.x,y:t.y,hp:t.hp,ef:t.ef||null,af:t.af||null,conds:t.conds||{}}:null})",id)
    turno=lambda e,r: (A.evaluate("([t,e,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:r,started:true,turn:e,next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))",[tid,e,r]), A.wait_for_timeout(2000))
    pad=lambda a,c,d: (A.evaluate("([a,c,d])=>import('/js/gioco/stato.js').then(s=>s.hooks.padronanza(a,c,d))",[a,c,d]), A.wait_for_timeout(1500))
    turno('e1',1)
    # l'arma con la padronanza: l'attacco porta mast, CD e danni di striscio al Master
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{'atk':[{n:'Tridente',dmg:'1d8',dmg2:'1d10',type:'Perforanti',note:'Lancio (gittata 6/18), versatile',prof:true,addMod:true,mast:'Rovesciamento'}],hud:{mel:0}}))",tid); B.wait_for_timeout(1500)
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.attacca=(d,i)=>{window.__i=i;return true}})")
    B.evaluate("document.querySelector('#hudBar [data-act^=\"roll:atk:0\"]').click()"); B.wait_for_timeout(500)
    i=B.evaluate("window.__i"); print('info attacco:',{k:i.get(k) for k in ['mast','mcd','gmod']}); assert i['mast']=='Rovesciamento' and i['mcd']==8+4+3 and i['gmod']==4
    # Fiaccare sul goblin: il suo prossimo attacco ha svantaggio; scade all'inizio del turno di Brakkar
    pad({'da':'pg','a':'gob','mast':'Fiaccare'},True,5); print('fiaccato:',T('gob')['ef']); assert T('gob')['ef']=={'fiacca':'pg'}
    c=A.evaluate("Promise.all([import('/js/gioco/condregole.js'),import('/js/gioco/stato.js')]).then(([K,s])=>K.condAttacco(s.S.tokens.find(t=>t.id==='gob'),s.S.tokens.find(t=>t.id==='pg'),1.5))"); assert 'Fiaccato' in c['dis']
    turno('e2',1); assert T('gob')['ef']=={'fiacca':'pg'}; turno('e1',2); print('dopo il turno di Brakkar:',T('gob')['ef']); assert not T('gob')['ef']
    # Vessazione: vantaggio di Brakkar contro il goblin; dura fino alla fine del suo prossimo turno
    pad({'da':'pg','a':'gob','mast':'Vessazione'},True,5); assert T('gob')['ef']['vessa']['src']=='pg'
    turno('e2',2); turno('e1',3); assert T('gob')['ef'] and T('gob')['ef']['vessa']['n']==1
    turno('e2',3); turno('e1',4); print('vessazione scaduta:',T('gob')['ef']); assert not T('gob')['ef']
    # Colpo di striscio: anche mancando, danni pari al modificatore
    h=T('gob')['hp']; pad({'da':'pg','a':'gob','mast':'Colpo di striscio','gmod':3},False,0); print('striscio:',h,'→',T('gob')['hp']); assert T('gob')['hp']==h-3
    # Spinta: 3 m lontano (da 5,4 a 7,4)
    pad({'da':'pg','a':'gob','mast':'Spinta'},True,4); print('spinta:',T('gob')['x'],T('gob')['y']); assert (T('gob')['x'],T('gob')['y'])==(7,4)
    A.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>p.moveTo(s.S.tokens.find(t=>t.id==='gob'),5,4,true)))"); A.wait_for_timeout(1500)
    # Afferrare dalla barra: proposta al Master con la CD; il Master applica: il goblin è afferrato da Brakkar
    B.evaluate("window.__tab('lotta:afferrato');document.querySelector('#hudBar [data-act=\"lotta:afferrato\"]').click()"); B.wait_for_timeout(500)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(1500)
    ar=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/aree/')).map(([k,v])=>v)",tid); print('proposta:',[(x['nome'],x['ab'],x['cd'],x.get('cond')) for x in ar]); assert ar[-1]['cond']=='afferrato' and ar[-1]['cd']==15
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.esitoLotta('afferrato','pg','gob',15))"); A.wait_for_timeout(1500)
    g=T('gob'); print('goblin:',g['conds'],g['af'],g['ef']); assert g['conds'].get('afferrato') and g['af']=='pg'
    c=A.evaluate("Promise.all([import('/js/gioco/condregole.js'),import('/js/gioco/stato.js')]).then(([K,s])=>K.condAttacco(s.S.tokens.find(t=>t.id==='gob'),s.S.tokens.find(t=>t.id==='orco'),1.5))"); assert c['dis']==['Afferrato (non attacchi chi ti tiene)'], c
    mv=B.inner_text('#hudBar .hbMv'); print('Brakkar muove ancora:',mv)
    # Brakkar si allontana: il goblin non è più afferrato
    A.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>p.moveTo(s.S.tokens.find(t=>t.id==='pg'),1,1,true)))"); A.wait_for_timeout(2500)
    g=T('gob'); print('libero:',g['conds'],g['af']); assert not g['conds'].get('afferrato') and not g['af']
    print('errori', errs)
    b.close()
