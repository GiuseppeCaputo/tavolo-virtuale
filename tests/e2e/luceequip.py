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
    luce=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg'].luce||null",tid)
    eq=lambda v: (B.evaluate("([t,v])=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{hud:{mel:0,rng:1,eq:{mano2:v}}}))",[tid,v]), B.wait_for_timeout(3000))
    # la torcia nella 2ª mano accende la luce della pedina (la scrive il giocatore), toglierla la spegne
    print('prima:',luce()); assert luce() is None
    eq('Torcia')
    l=luce(); print('torcia:',l); assert l=={'b':6,'d':6,'k':'torcia'}
    lm=lambda: A.evaluate("t=>(JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/pg'].st||{}).lm||''",tid)
    print('in mano:',lm()); assert lm()=='torcia'
    # Spegni: la torcia resta in mano, la luce no; Accendi la riaccende
    B.evaluate("window.__tab && window.__tab('tutto')"); B.wait_for_timeout(300)
    t0=B.inner_text('#hudBar [data-act=accendi]') if B.locator('#hudBar [data-act=accendi]').count() else B.get_attribute('#hudBar [data-act=accendi]','aria-label')
    B.click('#hudBar [data-act=accendi]'); B.wait_for_timeout(1500); print('spenta:',luce(),lm()); assert luce() is None and lm()=='torcia'
    B.click('#hudBar [data-act=accendi]'); B.wait_for_timeout(1500); print('riaccesa:',luce()); assert luce()=={'b':6,'d':6,'k':'torcia'}
    eq('Lanterna schermabile'); l=luce(); print('lanterna:',l); assert l['k']=='lanterna' and l['b']==9
    # il pulsante dello schermo nella barra
    B.evaluate("window.__tab && window.__tab('tutto')"); B.wait_for_timeout(300)
    assert B.locator('#hudBar [data-act=schermo]').count()==1
    B.click('#hudBar [data-act=schermo]'); B.wait_for_timeout(1500); l=luce(); print('schermata:',l); assert l.get('sch') and l['b']==0 and l['d']==1.5
    B.click('#hudBar [data-act=schermo]'); B.wait_for_timeout(1500); l=luce(); print('di nuovo aperta:',l); assert not l.get('sch') and l['b']==9
    eq(''); print('tolta:',luce(),repr(lm())); assert luce() is None and lm()==''
    # una luce del Master (incantesimo Luce) non la tocca il giocatore che cambia la 2ª mano
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','pg'),{luce:{b:6,d:6,k:'luce'}}))",tid); A.wait_for_timeout(1000)
    eq('Torcia'); eq(''); l=luce(); print('luce del Master:',l); assert l=={'b':6,'d':6,'k':'luce'}
    print('errori',errs); assert not errs
    b.close()
