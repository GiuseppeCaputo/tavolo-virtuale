import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Pannello a destra nascosto con la linguetta › e riaperto con ‹ (resta in questo browser); prima: condizioni dalle azioni dei mostri: Volto inquietante del doppelganger (TS Saggezza CD 12) → Spaventato con la fonte e
# il TS ripetuto a fine turno (al massimo 10 round); il giocatore ha la carta «Tira» e se lo supera la condizione va via.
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
    # (blocco A in mattoncini.py) Mattoncini, blocco D: passivi (vantaggio e immunità contro le condizioni sulla carta del Master) e recuperi quando si tira l'iniziativa.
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
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca,mon)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),Object.assign({owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]},mon?{mon}:{}))]);
      return f.setDoc(f.doc(f.db,'tables',t,'members','pX'),{name:'Piero',role:'player'}).then(()=>Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('dop',{name:'Doppelganger',x:7,y:5},52,14,'doppelganger')]));
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Brakkar','pc':True,'ini':20,'set':True},{'id':'e2','toks':['dop'],'name':'Doppelganger','pc':False,'ini':15,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2200)
    def scheda(d):
        base={'v':1,'nome':'Brakkar','ab':{'for':20,'des':16,'cos':16,'int':8,'sag':14,'car':10},'prof':{'armi':'Armi semplici e da guerra','arm':'Armature leggere e medie; scudi'},'attivi':{},'hud':{'mel':0}}
        base.update(d); A.evaluate("([t,s])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),s))",[tid,base]); A.wait_for_timeout(1500)
    SH=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    TK=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id===id);return {x:t.x,y:t.y,ef:t.ef||{},st:t.st||{},conds:t.conds||{}}})",id)
    att=lambda: A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)")
    MVon=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.MV.on)")
    fineMV=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.fineMuovi())")
    ico=lambda n: B.click('#hudBar .hbS[aria-label="%s"]'%n)
    tab=lambda k: B.click('#hudBar .hbTabs [data-act="tab:%s"]'%k)
    mira=lambda pg,da,info,forza='false': pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    HP=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id===id)||{}).hp)",id)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))")
    scheda({'classes':[{'n':'Guerriero','lv':5}],'atk':[],'res':[],'inv':{'items':[],'coins':{}},'featList':[]})
    turno('e1',1); A.wait_for_timeout(800)
    w0=A.evaluate("document.getElementById('viewport').getBoundingClientRect().width"); print('mappa prima:',w0)
    A.screenshot(path=OUT+'pannello_aperto.png')
    A.click('#sideHide'); A.wait_for_timeout(800)
    st=A.evaluate("[getComputedStyle(document.getElementById('side')).display, getComputedStyle(document.getElementById('sideShow')).display, document.getElementById('viewport').getBoundingClientRect().width, localStorage.tv_sidehid]")
    print('nascosto:',st); assert st[0]=='none' and st[1]=='block' and st[2]>w0+300 and st[3]=='1'
    A.screenshot(path=OUT+'pannello_chiuso.png')
    A.reload(); A.wait_for_timeout(2500)
    assert A.evaluate("document.body.classList.contains('sideHid')"), 'resta nascosto ricaricando'
    A.click('#sideShow'); A.wait_for_timeout(800)
    st=A.evaluate("[getComputedStyle(document.getElementById('side')).display, document.getElementById('viewport').getBoundingClientRect().width, localStorage.tv_sidehid||null]")
    print('riaperto:',st); assert st[0]!='none' and abs(st[1]-w0)<2 and st[2] is None
    # il giocatore: la barra in basso si allarga con la mappa
    B.click('#sideHide'); B.wait_for_timeout(800); B.screenshot(path=OUT+'pannello_giocatore.png')
    hb=B.evaluate("(()=>{const r=document.getElementById('hudBar').getBoundingClientRect();return [r.left,r.right,innerWidth]})()"); print('barra del giocatore:',hb); assert hb[1]<=hb[2]
    print('errori',errs); assert not errs
    b.close()
