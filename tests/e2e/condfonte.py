# prova del pannello di destra senza plancia (2)
# Blocco 3: Spaventato e Affascinato con la fonte (svantaggio solo se la vedi, niente passi verso di lei, niente attacchi a chi ti affascina), Accecato nel tiro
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
def pos(pg,id,x,y): pg.evaluate("([id,x,y])=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{x,y}))",[id,x,y]); pg.wait_for_timeout(800)
with sync_playwright() as p:
    b,A,B,errs=avvia(p,barra=True)
    pg_guerriero(B); goblin(A,1)
    aid=tid_(A,'Aldo'); gid=tid_(A,'Goblin Tirapiedi')
    pos(A,aid,6,6); pos(A,gid,10,6)
    E=[{'id':'e1','toks':[aid],'name':'Aldo','pc':True,'ini':15,'set':True},{'id':'e2','toks':[gid],'name':'Goblin','pc':False,'ini':12,'set':True}]
    turno(A,'e1',1,E)
    # il Master: Aldo spaventato dal goblin (fonte scelta nel menu «Come finisce»)
    A.click('#tokens .token[data-id="%s"]'%aid, button='right'); A.wait_for_timeout(300); A.click('.tmItem[data-cat="conds"]'); A.wait_for_timeout(400)
    A.click('.tmSubBody .cchip[data-c="spaventato"]'); A.wait_for_timeout(800)
    A.select_option('.condFine[data-cf="spaventato"] .cfFoSel', gid); A.wait_for_timeout(1200)
    A.screenshot(path='/tmp/coll/b3_menu.png'); A.keyboard.press('Escape'); A.wait_for_timeout(300)
    d=tk(A,aid); print('Aldo:',d); assert d['conds'].get('spaventato') and d['d']['spaventato'].get('fo')==gid
    # vede la fonte: svantaggio alla prova (nel tiro il perché)
    B.evaluate("window.__dado=10"); B.evaluate("()=>{const b=document.createElement('button');b.dataset.act='roll:sk:atletica';document.querySelector('#plancia').appendChild(b);b.click()}"); B.wait_for_timeout(1500)
    nota=[x.get('nota','') for x in col(A,'rolls') if x.get('label','').startswith('Atletica')][-1]; print('nota:',nota); assert 'Svantaggio: Spaventato' in nota
    # Muovi: le caselle verso il goblin non si raggiungono, quelle lontane sì
    B.evaluate("import('/js/gioco/stato.js').then(s=>{})"); 
    ok=B.evaluate("id=>import('/js/gioco/movimento.js').then(m=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.id===id);m.avviaMuovi(t,9,()=>{});const r=[m.MV.f.dist.has('7,6'),m.MV.f.dist.has('5,6'),m.MV.f.dist.has('6,7')];m.fineMuovi();return r}))",aid)
    print('verso il goblin, lontano, di lato:',ok); assert ok==[False,True,True]
    # il goblin diventa invisibile: non lo vede, niente svantaggio né limiti
    A.evaluate("id=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{conds:{invisibile:1}}))",gid); B.wait_for_timeout(1200)
    ok2=B.evaluate("id=>import('/js/gioco/condregole.js').then(k=>import('/js/gioco/stato.js').then(s=>k.spaventatoAttivo(s.S.tokens.find(t=>t.id===id))))",aid); print('con la fonte invisibile:',ok2); assert ok2 is False
    A.evaluate("id=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{conds:{}}))",gid); B.wait_for_timeout(800)
    # Affascinato dal goblin: il giocatore non può attaccarlo
    metti(A,aid,{'affascinato':1},[['affascinato','',{'fo':gid}]])
    n0=len(col(A,'attacchi'))
    B.evaluate("([a,g])=>import('/js/gioco/stato.js').then(s=>{s.hooks.attacca(a,{arma:'Spada',bon:5,adv:0,dmg:'1d8'},true);return s.hooks.mira(g)})",[aid,gid]); B.wait_for_timeout(1200)
    assert len(col(A,'attacchi'))==n0, 'affascinato: niente attacco a chi lo affascina'
    B.keyboard.press('Escape')
    # Accecato: il promemoria nel tiro
    metti(A,aid,{'accecato':1},[])
    B.evaluate("()=>{const b=document.createElement('button');b.dataset.act='roll:sk:percezione';document.querySelector('#plancia').appendChild(b);b.click()}"); B.wait_for_timeout(1500)
    nota=[x.get('nota','') for x in col(A,'rolls') if x.get('label','').startswith('Percezione')][-1]; print('nota:',nota); assert 'Accecato: se la prova richiede la vista fallisce' in nota
    print('errori',errs); assert not errs; b.close()
