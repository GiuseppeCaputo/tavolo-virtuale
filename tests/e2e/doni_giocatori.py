import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Un giocatore dà un oggetto del suo zaino a un altro giocatore (tasto destro sull'oggetto → «Dai a un giocatore…»):
# arriva nello zaino dell'altro (anche sommato a uno uguale), sparisce dal suo. «Elimina 1» / «Elimina tutti».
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
    C=ctx.new_page(); C.on('pageerror',lambda e:errs.append('C '+str(e))); routes(C); C.goto(url); C.wait_for_timeout(500); reg(C,'Anna','a@t.it'); C.click('#joinBtn'); C.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200); C.click('#playLink'); C.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)"); uC=C.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    for pg in (A,B,C): pg.evaluate("localStorage.setItem('tv_barra','0')")
    A.evaluate("""([t,b,c])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:o.owner,hp,maxHp:hp,hpHide:false,bars:[]})]);
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:b},30),K('pg2',{name:'Lyra',x:6,y:4,owner:c},20)]);
    })""",[tid,uB,uC])
    A.wait_for_timeout(1500)
    db=lambda k: A.evaluate("k=>JSON.parse(localStorage.fakeDb)[k]||null",k)
    for _ in range(4):
        A.evaluate("t=>import('/js/firebase.js').then(f=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',inv:{items:[{n:'Pozione di guarigione',q:3},{n:'Corda di canapa',q:1},{n:'Torcia',q:2}]}}),f.setDoc(f.doc(f.db,'tables',t,'sheets','pg2'),{v:1,nome:'Lyra',inv:{items:[{n:'Pozione di guarigione',q:1}]}})]))",tid)
        A.wait_for_timeout(1500)
        if db('tables/'+tid+'/sheets/pg') and db('tables/'+tid+'/sheets/pg2'): break
    for pg in (B,C): pg.reload(); pg.wait_for_timeout(2500)
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1200)
    if B.locator('#plancia [data-act=toggle]').count() and not B.locator('#plancia .plCell').count(): B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(400)
    C.evaluate("globalThis.__lat=900")   # il database finto delle prove: chi riceve scrive dopo (nel vero ogni documento è a sé)
    cella=lambda n: '#plancia .plCell[title^="%s"]'%n
    # dai 2 pozioni a Lyra
    B.click(cella('Pozione di guarigione'),button='right'); B.wait_for_timeout(300)
    voci=B.locator('#plancia .plCtx .plCtxI').all_inner_texts(); print('menu:',voci); assert any('Dai a' in v for v in voci) and any('Elimina tutti' in v for v in voci)
    B.click('#plancia .plCtx [data-act^="dai:"]'); B.wait_for_timeout(200)
    B.click('#plancia .plCtx [data-act^="daiN:"]'); B.wait_for_timeout(200)          # tutti (3)
    B.click('#plancia .plCtx [data-act^="daiN:"]'); B.wait_for_timeout(200)          # di nuovo solo 1
    voci=B.locator('#plancia .plCtx .plCtxI').all_inner_texts(); print('a chi:',voci); assert any('Lyra' in v for v in voci)
    B.click('#plancia .plCtx [data-act="daiA:0:pg2"]'); B.wait_for_timeout(2500)
    sB=db('tables/'+tid+'/sheets/pg'); sC=db('tables/'+tid+'/sheets/pg2')
    print('zaino Brakkar:',[(i['n'],i.get('q')) for i in sB['inv']['items']]); print('zaino Lyra:',[(i['n'],i.get('q')) for i in sC['inv']['items']])
    assert [i.get('q') for i in sB['inv']['items'] if i['n']=='Pozione di guarigione']==[2]
    assert [i.get('q') for i in sC['inv']['items'] if i['n']=='Pozione di guarigione']==[2], 'sommata a quella che aveva'
    assert not [k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb))") if '/doni/' in k], 'consegna presa e cancellata'
    # dai tutta la corda
    B.click(cella('Corda di canapa'),button='right'); B.wait_for_timeout(300); B.click('#plancia .plCtx [data-act^="dai:"]'); B.wait_for_timeout(200)
    B.click('#plancia .plCtx [data-act$=":pg2"]'); B.wait_for_timeout(2500)
    sB=db('tables/'+tid+'/sheets/pg'); sC=db('tables/'+tid+'/sheets/pg2')
    assert not any(i['n']=='Corda di canapa' for i in sB['inv']['items']) and any(i['n']=='Corda di canapa' for i in sC['inv']['items'])
    # elimina: 1 torcia, poi tutte (con conferma: due clic)
    B.click(cella('Torcia'),button='right'); B.wait_for_timeout(300)
    B.click('#plancia .plCtx [data-act$=":1"][data-act^="delIt"]'); B.wait_for_timeout(200); B.click('#plancia .plCtx [data-act$=":1"][data-act^="delIt"]'); B.wait_for_timeout(1200)
    assert [i.get('q') for i in db('tables/'+tid+'/sheets/pg')['inv']['items'] if i['n']=='Torcia']==[1]
    B.click(cella('Torcia'),button='right'); B.wait_for_timeout(300)
    B.click('#plancia .plCtx [data-act^="delIt"]'); B.wait_for_timeout(200); B.click('#plancia .plCtx [data-act^="delIt"]'); B.wait_for_timeout(1200)
    sB=db('tables/'+tid+'/sheets/pg'); print('zaino Brakkar alla fine:',[(i['n'],i.get('q')) for i in sB['inv']['items']]); assert not any(i['n']=='Torcia' for i in sB['inv']['items'])
    print('errori',errs); assert not errs
    b.close()
