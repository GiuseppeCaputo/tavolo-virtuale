# Incantesimo ad area di un giocatore: Palla di fuoco dalla barra → la sfera si punta sulla mappa → la proposta arriva al
# Master (bersagli dentro, si possono togliere) → il Master tira i TS delle creature e i danni → Applica.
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
        A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',classes:[{n:'Mago',lv:5}],ab:{for:10,des:14,cos:14,int:18,sag:12,car:10},spell:{ab:'int',list:[{n:'Palla di fuoco',lv:3,prep:true,kind:'save',sab:'des',f:'8d6',up:'1d6',r:'45 m',d:\"Ogni creatura presente in una sfera dal raggio di 6 metri e centrata su quel punto deve effettuare un tiro salvezza su Destrezza, subendo 8d6 danni da fuoco in caso di fallimento, o la metà dei danni in caso di successo.\"}]}}))",tid)
        A.wait_for_timeout(1500)
        if A.evaluate("t=>!!JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid): break
    B.reload(); B.wait_for_timeout(3000)
    B.click('#tokens .token[data-id="pg"]'); B.wait_for_timeout(1200)
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))))",tid)
    B.wait_for_timeout(2500)
    nomi=B.evaluate("[...document.querySelectorAll('#hudBar .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('barra:',nomi)
    B.click('#hudBar .hbS[aria-label="Palla di fuoco"]'); B.wait_for_timeout(400)
    B.click('#hudBar [data-act^="cast:0:s3"]'); B.wait_for_timeout(500)
    assert B.evaluate("document.body.classList.contains('miraArea')"), 'si punta la sfera'
    # la sfera sul goblin (5,4) e sull'orco (8,8)? raggio 6 m = 4 caselle: centro in (7,6) prende goblin e orco, non Brakkar (4,4)? sì: 3 caselle → dentro
    xy=B.evaluate("([x,y])=>import('/js/gioco/stato.js').then(s=>{const g=s.grid(),r=s.vp.getBoundingClientRect(),cam=s.S.cam;return [r.left+cam.x+(g.ox+(x+.5)*g.size)*cam.z, r.top+cam.y+(g.oy+(y+.5)*g.size)*cam.z]})",[8,7])
    B.mouse.move(xy[0],xy[1]); B.wait_for_timeout(300); B.mouse.click(xy[0],xy[1]); B.wait_for_timeout(1500)
    aree=A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/aree/')).map(([k,v])=>v)"); print('proposta:',[(a['nome'],a['cd'],a['dmg'],a['bersagli'],a['stato']) for a in aree]); assert aree and aree[-1]['cd']==15 and aree[-1]['dmg']=='8d6' and 'orco' in aree[-1]['bersagli']
    A.wait_for_timeout(1500)
    carta=A.inner_text('#tsCarta'); print('carta del Master:',carta.replace('\n',' | ')); assert 'Brakkar' in carta and 'Palla di fuoco' in carta
    if os.environ.get('FOTO'): A.screenshot(path='/tmp/proposta.png')
    # il Master toglie Brakkar se c'è, tira (dadi a 1: l'orco fallisce, 8 danni)
    if 'pg' in aree[-1]['bersagli']: A.click('#tsCarta [data-fuori="%d"]'%[x for x in aree[-1]['bersagli'] if x in ('pg','gob','orco')].index('pg'))
    A.evaluate("window.__dado=1"); A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(3500); A.evaluate("window.__dado=0")
    carta=A.inner_text('#tsCarta'); print('esito:',carta.replace('\n',' | '))
    for k in range(3):
        if A.locator('#tsCarta [data-pg]').count(): A.click('#tsCarta [data-pg$=":0"]'); A.wait_for_timeout(300)
    hp0=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='orco').hp)")
    for pg in (A,B): pg.evaluate(SPIA)
    A.click('#tsCarta [data-c=applica]'); B.wait_for_timeout(500); B.screenshot(path=OUT+'area_numeri.png'); A.wait_for_timeout(1000)
    fx=B.evaluate("window.__fx"); print('numeri del giocatore:',fx); assert any('−8' in x for x in fx)
    fxA=A.evaluate("window.__fx"); print('numeri del Master:',fxA); assert any('−8' in x for x in fxA)
    hp1=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='orco').hp)"); print('PF orco:',hp0,'→',hp1); assert hp1==hp0-8
    st=A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/aree/')).map(([k,v])=>v.stato)"); print('stato:',st); assert st[-1]=='fatto'
    print('errori',errs); assert not errs
    b.close()
