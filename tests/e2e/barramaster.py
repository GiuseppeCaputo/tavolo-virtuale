# Barra del Master nel turno di una creatura: compare solo al Master (non al giocatore), con le azioni del bestiario
# (l'attacco apre la mira, le altre segnano l'azione), Muovi con i metri della creatura e la scheda completa.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Barra in basso (stile Baldur's Gate 3), fila dei turni del giocatore, «Muovi» con il percorso, «Fine turno».
# (impostazione presa dalla prova degli attacchi): il giocatore (solo nel suo turno) sceglie il bersaglio, il server tira, il Master
# conferma (Colpito / Mancato / Modifica), i danni si tirano e i PF scendono; tutti vedono l'attacco (2D e 3D).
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
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'scimitarra'},30,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},20,15).then(()=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{mon:'goblin-minion'})),K('orco',{name:'Orco',x:8,y:8},15,13)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    for pg in (A,B): pg.evaluate("localStorage.setItem('tv_barra','0')") if False else None
    assert A.is_hidden('#hudBarGm') if A.locator('#hudBarGm').count() else True, 'fuori dal combattimento niente barra'
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{on:true,round:1,started:true,turn:'e2',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))))",tid)
    A.wait_for_timeout(2500)
    assert A.is_visible('#hudBarGm'), 'barra del Master nel turno del goblin'
    assert B.locator('#hudBarGm').count()==0 or B.is_hidden('#hudBarGm'), 'il giocatore non la vede'
    nomi=A.evaluate("[...document.querySelectorAll('#hudBarGm .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('azioni del goblin:',nomi)
    assert 'Pugnale' in nomi and 'Fuga Agile' in nomi
    print('risorse:',A.inner_text('#hudBarGm .hbRes').replace('\n',' ')); assert '9 m' in A.inner_text('#hudBarGm .hbRes')
    A.hover('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(200); tip=A.inner_text('#hbTip'); print('pugnale:',tip.replace('\n',' | ')); assert '+4' in tip and '1d4+2' in tip
    # attacco: si sceglie il bersaglio (mira); Esc annulla
    A.click('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(500)
    assert A.evaluate("document.body.classList.contains('mira')"); A.keyboard.press('Escape'); A.wait_for_timeout(300)
    assert A.locator('#hudBarGm .hbE.used').count()==0, 'mira annullata: l\'azione non si consuma'
    # attacco vero: bersaglio Brakkar → carta subito («tiro in corso…» o quella vera) e l'azione consumata
    A.click('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(300); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))")
    A.wait_for_timeout(150); print('carta:',A.inner_text('#attCarte')[:80].replace('\n',' ')); assert A.locator('#attCarte .attCarta').count()>=1
    A.wait_for_timeout(1500); assert A.locator('#hudBarGm .hbE.used[data-act="eco:az"]').count()==1
    A.click('#attCarte [data-k=x]'); A.wait_for_timeout(800)
    # un'azione da leggere: segna l'azione bonus
    A.click('#hudBarGm .hbS[aria-label="Fuga Agile"]'); A.wait_for_timeout(300)
    assert A.locator('#hudBarGm .hbE.used[data-act="eco:bo"]').count()==1
    # Muovi: le caselle del goblin (9 m = 6 caselle)
    A.click('#hudBarGm [data-act=muovi]'); A.wait_for_timeout(400); assert A.is_visible('#mvBanner') and '9 m' in A.inner_text('#mvBanner')
    A.keyboard.press('Escape'); A.wait_for_timeout(200)
    # la scheda completa
    A.click('#hudBarGm .hbS[aria-label^="Scheda"]'); A.wait_for_timeout(1000); assert A.is_visible('#mbWin')
    # turno del giocatore: la barra del Master sparisce
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{turn:'e1'}))))",tid)
    A.wait_for_timeout(1500); assert A.is_hidden('#hudBarGm')
    if os.environ.get('FOTO'):
        A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{turn:'e2'}))))",tid); A.wait_for_timeout(1500); A.screenshot(path='/tmp/barra_master.png')
    print('errori',errs); assert not errs
    b.close()
