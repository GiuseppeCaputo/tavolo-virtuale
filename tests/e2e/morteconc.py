import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Concentrazione (TS con CD dai danni, persa a 0 PF) e tiri contro la morte automatici (danni a 0 PF, critico,
# morte istantanea, cura che azzera).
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
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',auto:'ira',u:1}],featList:[{n:'Ira'},{n:'Attacco extra'},{n:'Rami dell\\'albero',src:'Albero del Mondo 6',d:'Reazione: una creatura entro 9 m fa un TS di Forza o viene teletrasportata accanto a te.'}],ac:{mode:'barb'}}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{conc:true,morte:true,durate:true,azioni:true,padronanze:true,lotta:true,opportunita:true}))",tid); A.wait_for_timeout(1200)
    sh=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    pt=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id==='pg');return {hp:t.hp,ds:t.ds||null}})")
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{conc:'Benedizione'}))",tid); B.wait_for_timeout(1200)
    pf=lambda hp,c=False: (A.evaluate("([hp,c])=>import('/js/gioco/stato.js').then(s=>s.hooks.cambiaPf('pg',hp,c))",[hp,c]), A.wait_for_timeout(1500))
    h0=pt()['hp']; print('PF:',h0)
    pf(h0-24)                                   # 24 danni: CD 12
    q=B.evaluate("(document.querySelector('#hudBar [data-act=concts] .q')||{}).textContent"); print('TS concentrazione:',q); assert q=='CD 12'
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.roll=(f,l)=>Promise.resolve({total:7,formula:f,label:l})})")
    B.evaluate("document.querySelector('#hudBar [data-act=concts]').click()"); B.wait_for_timeout(1500)
    print('conc dopo il TS fallito:',repr(sh().get('conc'))); assert sh().get('conc')==''
    chat=A.evaluate("t=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('tables/'+t+'/chat/')).map(([k,v])=>v.text)",tid); assert any('concentrazione' in c for c in chat), chat
    # di nuovo concentrato: a 0 PF finisce da sola
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{conc:'Benedizione'}))",tid); B.wait_for_timeout(1200)
    pf(0); print('a 0 PF:',pt(),repr(sh().get('conc'))); assert sh().get('conc')=='' and pt()['ds'] is None
    pf(-5); print('danno a 0:',pt()); assert pt()['ds']=={'s':0,'f':1}
    pf(-5,True); print('critico a 0:',pt()); assert pt()['ds']=={'s':0,'f':3}
    pf(8); print('curato:',pt()); assert pt()['hp']==8 and pt()['ds'] is None
    pf(-50); print('morte istantanea:',pt()); assert pt()['hp']==0 and pt()['ds']=={'s':0,'f':3}
    print('errori', errs)
    b.close()
