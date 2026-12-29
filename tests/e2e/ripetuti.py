# prova del pannello di destra senza plancia (2)
# Blocco 2: condizioni a tempo, TS ripetuti (il giocatore tira dalla plancia, i mostri da soli), Scudo che scade
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
import json
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
def fillk(pg,k,v):
    el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
def avvia(p, barra=False, w=1300, h=800):
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':w,'height':h}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url)
    if not barra: B.evaluate("localStorage.setItem('tv_barra','0')")
    B.wait_for_timeout(500); reg(B,'Aldo','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1500)
    return b,A,B,errs
def pg_guerriero(B):
    B.click('[data-pane=pTok]'); B.wait_for_timeout(300); B.click('#addMine'); B.wait_for_timeout(1200)
    B.click('#shBtn'); B.wait_for_timeout(900)
    fillk(B,'nome','Aldo'); fillk(B,'classes.0.n','Guerriero'); fillk(B,'classes.0.lv','3')
    for k,v in [('for',16),('des',14),('cos',14)]: fillk(B,'ab.'+k,v)
    B.click('#shWCatBtn'); B.wait_for_timeout(1000); B.fill('#shWin .shWCatQ','spada lunga'); B.wait_for_timeout(250); B.click('#shWin [data-wadd="Spada lunga"]'); B.wait_for_timeout(300)
    B.select_option('#shWin .shArmSel','Cotta di maglia'); B.wait_for_timeout(800)
    B.click('#shWin #shX'); B.wait_for_timeout(600)
def goblin(A,n=2,cerca='goblin tirapiedi'):
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    A.fill('#bSearch',cerca); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200)
    A.fill('#bQty',str(n)); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200)
def sposta(A,nome,x,y):
    A.evaluate("([n,x,y])=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name===n); return s.hooks.changeTok(t.id,{x,y});})",[nome,x,y]); A.wait_for_timeout(700)
def rows(pg): return pg.evaluate("[...document.querySelectorAll('#cbWin .cbRow')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())")
def tokbox(pg,nome): return pg.locator('#tokens .token:has(.nm:text-is("%s"))'%nome).first.bounding_box()
def trascina(pg,nome,dx,dy):
    bx=tokbox(pg,nome); cx=bx['x']+bx['width']/2; cy=bx['y']+bx['height']/2; c=bx['width']
    pg.mouse.move(cx,cy); pg.mouse.down(); 
    for i in range(1,11): pg.mouse.move(cx+dx*c*i/10, cy+dy*c*i/10); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(1200)
def pos(pg,nome): return pg.evaluate("n=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name===n);return [t.x,t.y]})",nome)
def toast(pg): 
    try: return pg.inner_text('#toast')
    except Exception: return ''
def tid_(pg,nome): return pg.evaluate("n=>import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.name===n).id)",nome)
def clicca(pg,A,nome,**kw): pg.click('#tokens .token[data-id="%s"]'%tid_(A,nome),**kw); pg.wait_for_timeout(1200)
def clic_cella(pg,A,nome,dx,dy):
    bx=pg.locator('#tokens .token[data-id="%s"]'%tid_(A,nome)).bounding_box(); c=bx['width']
    pg.mouse.click(bx['x']+c/2+dx*c, bx['y']+c/2+dy*c); pg.wait_for_timeout(1500)
def hp(A,nome): return A.evaluate("n=>import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.name===n).hp)",nome)
def regole(A,v):
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.evaluate("([t,v])=>import('/js/gioco/regoleauto.js').then(r=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),Object.fromEntries(r.AUTO.map(([k])=>[k,v])))))",[tid,v]); A.wait_for_timeout(1200)
def pg_mago(B, spells=('Palla di fuoco','Blocca persone','Dardo di fuoco')):
    B.click('[data-pane=pTok]'); B.wait_for_timeout(300); B.click('#addMine'); B.wait_for_timeout(1200)
    B.click('#shBtn'); B.wait_for_timeout(900)
    fillk(B,'nome','Zelda'); fillk(B,'classes.0.n','Mago'); fillk(B,'classes.0.lv','5')
    for k,v in [('int',18),('des',14),('cos',14)]: fillk(B,'ab.'+k,v)
    B.click('#shWin .shPager [data-tab=spells]:not(.next)'); B.wait_for_timeout(600)
    B.click('#shWin #shCatBtn'); B.wait_for_timeout(1200)
    for sp in spells:
        B.fill('#shWin .shCatQ',sp); B.wait_for_timeout(300)
        B.click('#shWin [data-catadd="%s"]'%sp); B.wait_for_timeout(300)
    B.wait_for_timeout(1200); B.click('#shWin #shX'); B.wait_for_timeout(600)

# Senza plancia: pulsante «Tira l'iniziativa» nella finestra del combattimento, nome della scheda sulla pedina, solo
# «Muovi» nella riga dei PF (spie e azioni di tutti restano nella plancia in basso; il conteggio non blocca), tiro
# contro la morte proposto a 0 PF nel proprio turno.
def regola(A,**kv):
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    A.evaluate("([t,v])=>import('/js/gioco/regoleauto.js').then(r=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),Object.assign(Object.fromEntries(r.AUTO.map(([k])=>[k,true])),v))))",[tid,kv]); A.wait_for_timeout(1200)
def tk(pg,id): return pg.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);return {conds:t.conds||{},d:(t.ef||{}).d||{}}})",id)
def turno(A,e,r,ents):
    A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
      return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,ents])
    A.wait_for_timeout(2500)
def metti(A,id,conds,fini):
    A.evaluate("""([id,conds,fini])=>import('/js/gioco/stato.js').then(s=>{let t=s.S.tokens.find(t=>t.id===id);t=Object.assign({},t,{conds:Object.assign({},t.conds,conds)});
      let ef=t.ef||{};for(const [c,f,o] of fini){ef=s.hooks.durataCond(Object.assign({},t,{ef}),c,f,o||{});}return s.hooks.changeTok(id,{conds:t.conds,ef})})""",[id,conds,fini])
    A.wait_for_timeout(1200)
with sync_playwright() as p:
    b,A,B,errs=avvia(p,barra=True)
    pg_guerriero(B); goblin(A,1)
    aid=tid_(A,'Aldo'); gid=tid_(A,'Goblin Tirapiedi')
    E=[{'id':'e1','toks':[aid],'name':'Aldo','pc':True,'ini':15,'set':True},{'id':'e2','toks':[gid],'name':'Goblin','pc':False,'ini':12,'set':True}]
    turno(A,'e1',1,E)
    # il Master: Aldo avvelenato con TS ripetuto Cos 13; il goblin paralizzato (TS Sag 30: non lo supera) e stordito fino alla fine del suo prossimo turno
    metti(A,aid,{'avvelenato':1},[['avvelenato','ts',{'ab':'cos','cd':13}]])
    metti(A,gid,{'paralizzato':1,'stordito':1},[['paralizzato','ts',{'ab':'sag','cd':30}],['stordito','ft',{}]])
    print('Aldo:',tk(A,aid)['d'])
    tit=A.get_attribute('#tokens .token[data-id="%s"] .ci'%aid,'title'); print('titolo icona:',tit); assert 'TS Cos CD 13 a fine turno' in tit
    # fine del turno di Aldo: il TS lo deve tirare lui (carta nella plancia)
    turno(A,'e2',1,E)
    assert tk(A,aid)['d']['avvelenato'].get('att'), 'da tirare'
    carta=B.locator('#combZona [data-z^="rip:"]'); assert carta.count()==1, 'la carta «Tira» nella plancia'
    B.screenshot(path=OUT+'ripetuto_carta.png')
    B.evaluate("window.__dado=18"); carta.click(); B.wait_for_timeout(2000)
    t=tk(A,aid); print('dopo il tiro (18):',t); assert not t['conds'].get('avvelenato') and 'avvelenato' not in t['d']
    assert B.locator('#combZona [data-z^="rip:"]').count()==0
    # fallito: resta, la carta sparisce fino al prossimo turno
    metti(A,aid,{'avvelenato':1},[['avvelenato','ts',{'ab':'cos','cd':13}]])
    turno(A,'e1',2,E); turno(A,'e2',2,E)
    B.evaluate("window.__dado=1"); B.click('#combZona [data-z^="rip:"]'); B.wait_for_timeout(2000)
    t=tk(A,aid); print('dopo il tiro (1):',t); assert t['conds'].get('avvelenato') and not t['d']['avvelenato'].get('att')
    # Scudo (reazione nel turno del goblin): +5 alla CA fino all'inizio del prossimo turno di Aldo
    B.evaluate("id=>import('/js/gioco/stato.js').then(s=>s.hooks.caATempo(s.S.tokens.find(t=>t.id===id),5,'Scudo'))",aid); B.wait_for_timeout(1500)
    assert tk(A,aid)['d'].get('scudo',{}).get('ca')==5
    assert 'piu' in (B.get_attribute('.hbCa','class') or ''), 'la CA della plancia mostra lo Scudo'
    # il goblin a fine turno ha tirato da solo (Sag 30: fallisce), lo stordimento è finito; inizio del turno di Aldo: Scudo finito
    A.evaluate("window.__dado=1"); turno(A,'e1',3,E)
    g=tk(A,gid); print('goblin:',g); assert g['conds'].get('paralizzato') and not g['conds'].get('stordito')
    assert 'scudo' not in tk(A,aid)['d'], 'lo Scudo finisce all\'inizio del turno di Aldo'
    print('errori',errs); assert not errs; b.close()
