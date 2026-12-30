import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 7, azioni leggendarie: dopo il turno di un'altra creatura si apre la carta (3 usi per round, tornano
# all'inizio del suo turno), azioni «una volta per round», rimandi ad attacchi e TS, regola spenta.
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
      return Promise.all([K('pg',{name:'Zelda',x:4,y:4,owner:u},30,12),K('gob',{name:'Goblin',x:8,y:4},10,15,'goblin-warrior'),K('dr',{name:'Drago Nero',x:10,y:8,size:2},195,19,'adult-black-dragon')]);
    })""", [tid,uidB])
    A.wait_for_timeout(2500)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Zelda','pc':True,'ini':20,'set':True},{'id':'e2','toks':['gob'],'name':'Goblin','pc':False,'ini':15,'set':True},{'id':'e3','toks':['dr'],'name':'Drago Nero','pc':False,'ini':10,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2500)
    carte=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.legStato().carte)")
    MST=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id==='dr');return t.mst||{}})")
    turno('e1',1); print('turno di Zelda (inizio):',carte()); assert carte()==[]
    # 1) finito il turno di Zelda: la carta del drago (il goblin non è leggendario)
    turno('e2',1); print('dopo Zelda:',carte()); assert carte()==['dr']
    txt=A.inner_text('#legCarta'); print(txt.replace('\n',' | ')[:300]); assert 'Nube di Insetti' in txt and 'Balzo Predatorio' in txt and '→ Squarciare' in txt
    A.screenshot(path=OUT+'leggendarie.png')
    # Presenza Terrificante: una volta per round (si spegne), un uso speso, la carta si chiude
    A.click('#legCarta .legAz button:has-text("Presenza Terrificante")'); A.wait_for_timeout(1200)
    m=MST(); print('dopo Presenza Terrificante:',{k:m.get(k) for k in ['lu','lx']}); assert m['lu']==1 and m['lx'].get('Presenza Terrificante')==1 and carte()==[]
    # 2) dopo il goblin (ora tocca al drago): la carta non si apre per chi comincia il turno; all'inizio del suo turno gli usi tornano
    turno('e3',1); m=MST(); print('turno del drago:',carte(),m.get('lu'),m.get('lx')); assert carte()==[] and m['lu']==0 and m['lx']=={}
    # 3) round 2: finito il turno del drago nessuna carta per lui; finito Zelda sì. Nube di Insetti (TS): parte la scelta dei bersagli
    turno('e1',2); assert carte()==[]
    turno('e2',2); assert carte()==['dr']
    A.click('#legCarta .legAz button:has-text("Nube di Insetti")'); A.wait_for_timeout(1200)
    mb=A.inner_text('#attMira') if A.is_visible('#attMira') else ''; print('TS:',mb[:120].replace('\n',' ')); assert 'Nube di Insetti' in mb
    A.keyboard.press('Escape'); A.wait_for_timeout(500)
    # 4) usi finiti: con 0 usi la carta non si apre; il clic sul numero passa a 4 (tana)
    A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id==='dr');s.hooks.changeTok('dr',{mst:Object.assign({},t.mst,{lu:3})})})"); A.wait_for_timeout(800)
    turno('e3',2); turno('e1',3)
    A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id==='dr');s.hooks.changeTok('dr',{mst:Object.assign({},t.mst,{lu:3})})})"); A.wait_for_timeout(800)
    turno('e2',3); print('usi finiti:',carte()); assert carte()==[]
    # 5) regola spenta: niente carta
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{leggendarie:false}))",tid); A.wait_for_timeout(1500)
    turno('e3',3); turno('e1',4); turno('e2',4); print('regola spenta:',carte()); assert carte()==[]
    print('errori',errs); assert not errs
    b.close()
