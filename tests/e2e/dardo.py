# Incantesimi con tiro per colpire di un giocatore (dardo di fuoco, stretta folgorante): dalla barra si sceglie il bersaglio
# come con le armi; gittata controllata; slot e Azione si consumano solo quando l'attacco parte.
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
    for _ in range(4):
        A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',classes:[{n:'Mago',lv:5}],ab:{for:10,des:14,cos:14,int:18,sag:12,car:10},atk:[{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'}],hud:{mel:-1,rng:0,eq:{}},inv:{items:[{n:'Frecce (20)',q:1}],coins:{}},spell:{ab:'',list:[{n:'Dardo di fuoco',lv:0,kind:'atk',f:'1d10',scale:true,r:'36 m',t:'1 azione',d:\"L'incantatore scaglia una scintilla di fuoco. Se il colpo va a segno, il bersaglio subisce 1d10 danni da fuoco.\"},{n:'Stretta folgorante',lv:0,kind:'atk',f:'1d8',scale:true,r:'contatto',t:'1 azione',d:\"Un fulmine scaturisce dalla mano. Se il colpo va a segno, il bersaglio subisce 1d8 danni da fulmine.\"}]}}))",tid)
        A.wait_for_timeout(1500)
        if A.evaluate("t=>!!JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid): break
    B.reload(); B.wait_for_timeout(3000)
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1200)
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))))",tid)
    B.wait_for_timeout(2500)
    usata=lambda: B.evaluate("!!document.querySelector('#hudBar .hbE.used')")
    def lancia(n):
        B.mouse.move(5,5); B.click('#hudBar .hbS[aria-label="%s"]'%n); B.wait_for_timeout(400)
        assert B.evaluate("!document.getElementById('hbTip')||document.getElementById('hbTip').hidden"), 'il dettaglio non copre il menu'
        B.click('#hudBar .hbMenu [data-act^="cast:"]'); B.wait_for_timeout(500)
    # Stretta folgorante (contatto): l'orco a 6 m è fuori portata → si resta a scegliere, niente speso
    lancia('Stretta folgorante'); assert B.evaluate("document.body.classList.contains('mira')"), 'si sceglie il bersaglio'
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('orco'))"); B.wait_for_timeout(500)
    assert B.evaluate("document.body.classList.contains('mira')") and not usata(), 'fuori portata: rifiutato, Azione non spesa'
    B.keyboard.press('Escape'); B.wait_for_timeout(300); assert (not B.evaluate("document.body.classList.contains('mira')")) and not usata(), 'Esc: niente speso'
    # dalla scheda («Lancia e colpisci»): stessa scelta del bersaglio
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.openCharSheet('pg'))"); B.wait_for_timeout(1200)
    B.click('#shWin [data-tab=spells] >> nth=0'); B.wait_for_timeout(400)
    B.click('#shWin [data-cast="1"]'); B.wait_for_timeout(500)
    assert B.evaluate("document.body.classList.contains('mira')"), 'dalla scheda si sceglie il bersaglio'
    assert not B.is_visible('#shWin'), 'la scheda si chiude per mirare sulla mappa'
    B.keyboard.press('Escape'); B.wait_for_timeout(300); assert (not B.evaluate("document.body.classList.contains('mira')"))
    # Dardo di fuoco (36 m) sull'orco: parte l'attacco (svantaggio: goblin a 1,5 m), Azione spesa
    lancia('Dardo di fuoco'); assert B.evaluate("document.body.classList.contains('mira')")
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('orco'))"); B.wait_for_timeout(2500)
    att=A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v)")
    print('attacco:',[(a['arma'],a['a'],a['dmg'],a['tipo'],a['kind'],a['adv']) for a in att])
    assert att and att[-1]['arma']=='Dardo di fuoco' and att[-1]['a']=='orco' and att[-1]['dmg']=='2d10' and att[-1]['tipo']=='fuoco' and att[-1]['kind']=='magia' and att[-1]['adv']==-1
    assert usata(), 'Azione spesa quando l\'attacco parte'
    # Brakkar annulla il dardo; poi l'arco corto: una freccia spesa quando l'attacco parte («Frecce (20)» → «Frecce» ×19)
    B.click('#attCarte [data-k=x]'); B.wait_for_timeout(1000)
    inv=lambda: B.evaluate("import('/js/gioco/stato.js').then(()=>Object.entries(JSON.parse(localStorage.fakeDb)).find(([k])=>k.endsWith('/sheets/pg'))[1].inv.items.map(i=>[i.n,i.q]))")
    # l'Azione è spesa (dardo): l'arco non parte finché non si libera la spia
    B.mouse.move(5,5); B.click('#hudBar .hbS[aria-label="Arco corto"]'); B.wait_for_timeout(500)
    assert (not B.evaluate("document.body.classList.contains('mira')")), 'Azione già usata: niente attacco'
    B.click('#hudBar [data-act="eco:az"]'); B.wait_for_timeout(300); B.wait_for_timeout(300); B.screenshot(path=OUT+'ridai_azione.png')
    sov=B.evaluate("(()=>{const a=document.getElementById('toast'),b=document.getElementById('modalCard');if(!a.classList.contains('show'))return false;const r=a.getBoundingClientRect(),q=b.getBoundingClientRect();return r.top<q.bottom&&r.bottom>q.top&&r.left<q.right&&r.right>q.left})()")
    print('avviso sopra la finestra:',sov); assert not sov, 'l\'avviso non copre la finestra'
    B.click('#modalBody [data-k=si]'); B.wait_for_timeout(500)
    assert 'si ridà' in B.evaluate("localStorage.fakeDb"), 'in chat lo vedono tutti'
    B.mouse.move(5,5); B.click('#hudBar .hbS[aria-label="Arco corto"]'); B.wait_for_timeout(500)
    assert B.evaluate("document.body.classList.contains('mira')"), 'con le frecce si mira'
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('orco'))"); B.wait_for_timeout(2500)
    print('zaino dopo il tiro:',inv()); assert ['Frecce',19] in inv()
    print('errori',errs); assert not errs
    b.close()
