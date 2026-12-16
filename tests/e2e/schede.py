import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Schede rimaste solo nel tavolo: eliminando la pedina compare l'avviso; «Salva nei miei personaggi ed elimina» la mette
# nell'account (giocatore: la sua pedina; Master: un PNG). Il Master può salvare nei suoi personaggi la scheda di un PNG.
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
    for _ in range(4):
        A.evaluate("t=>import('/js/firebase.js').then(f=>Promise.all([['pg',{nome:'Brakkar',cls:'Barbaro'}],['gob',{nome:'Goblin capo'}],['orco',{nome:'Orco'}]].map(([i,d])=>f.setDoc(f.doc(f.db,'tables',t,'sheets',i),d))))",tid)
        A.wait_for_timeout(1500)
        sh=B.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/sheets/'))")
        if len(sh)==3: break
    print('schede nel db:',sh); assert len(sh)==3
    chars=lambda u: A.evaluate("u=>Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('users/'+u+'/chars/')).map(([k,v])=>v)",u)
    db=lambda k: A.evaluate("k=>JSON.parse(localStorage.fakeDb)[k]||null",k)
    # giocatore: elimina la sua pedina → avviso → salva ed elimina
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(800)
    B.evaluate("document.getElementById('eDel').click()"); B.evaluate("document.getElementById('eDel').click()"); B.wait_for_timeout(800)
    assert B.is_visible('#modal') and 'Brakkar' in B.inner_text('#modalBody'); print('avviso:',B.inner_text('#modalBody').split('\n')[1][:90])
    B.click('#modalBody [data-r=save]'); B.wait_for_timeout(1200)
    c=chars(uidB); print('personaggi del giocatore:',[(x.get('nome'),x.get('cls'),x.get('table')) for x in c])
    assert any(x.get('nome')=='Brakkar' and x.get('cls')=='Barbaro' and x.get('table')=='' for x in c)
    assert db('tables/'+tid+'/tokens/pg') is None and db('tables/'+tid+'/sheets/pg') is None
    # Master: elimina un PNG → Annulla non elimina; «Elimina anche la scheda» la toglie
    uidA=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.delTok('orco');return 1})"); A.wait_for_timeout(800)
    assert A.is_visible('#modal'); A.click('#modalBody [data-r=no]'); A.wait_for_timeout(500); assert db('tables/'+tid+'/tokens/orco')
    A.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.delTok('orco');return 1})"); A.wait_for_timeout(800)
    A.click('#modalBody [data-r=del]'); A.wait_for_timeout(1000); assert db('tables/'+tid+'/tokens/orco') is None and db('tables/'+tid+'/sheets/orco') is None
    # Master: salva nei suoi personaggi la scheda di un PNG, dalla scheda
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.openCharSheet('gob'))"); A.wait_for_timeout(1200)
    A.click('#sheetWin [data-mode=edit]' if A.locator('#sheetWin [data-mode=edit]').count() else '[data-mode=edit]'); A.wait_for_timeout(500)
    assert A.is_visible('#shToAcc'); A.click('#shToAcc'); A.wait_for_timeout(1500)
    c=chars(uidA); print('personaggi del Master:',[(x.get('nome'),x.get('table')) for x in c]); assert any(x.get('nome')=='Goblin capo' and x.get('table')==tid for x in c)
    # ora la pedina è collegata: eliminandola niente avviso, il personaggio resta
    A.keyboard.press('Escape'); A.wait_for_timeout(300)
    A.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.delTok('gob');return 1})"); A.wait_for_timeout(1000)
    assert A.is_hidden('#modal') and db('tables/'+tid+'/tokens/gob') is None and len(chars(uidA))==1
    print('errori',errs); assert not errs
    b.close()
