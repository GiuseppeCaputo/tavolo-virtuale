# prova del pannello di destra senza plancia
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
    B.wait_for_timeout(500); reg(B,'Zelda','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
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

# Senza la plancia in basso (pannello di destra, come sul telefono): «Muovi» nella riga dei PF con le caselle, incantesimi pronti nel
# pannello, «Lancia» della scheda con mira e carta del Master, zona «Da decidere» (attacco di opportunità, TS di
# concentrazione) in cima al pannello.
with sync_playwright() as p:
    b,A,B,errs=avvia(p)
    pg_mago(B); goblin(A,3); regole(A,True)
    sposta(A,'Zelda',3,4)
    for i,(x,y) in enumerate([(8,4),(9,4),(4,9)]): sposta(A,'Goblin Tirapiedi %d'%(i+1),x,y)
    A.click('#cbBtn'); A.wait_for_timeout(500); A.click('#cbGo'); A.wait_for_timeout(1500)
    for n_,v in [('Goblin Tirapiedi %d'%i,str(10-i)) for i in range(1,4)]+[('Zelda','20')]:
        A.fill('#cbWin .cbRow:has-text("%s") .cbIni'%n_,v); A.press('#cbWin .cbRow:has-text("%s") .cbIni'%n_,'Enter'); A.wait_for_timeout(400)
    A.click('#cbNext'); A.wait_for_timeout(1500)
    if not B.locator('#plancia.open').count(): B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(600)
    # Muovi: caselle e percorso, poi resta il movimento che avanza
    assert B.locator('#plancia [data-act=muovi]').count()==1, 'manca Muovi nel pannello'
    B.click('#plancia [data-act=muovi]'); B.wait_for_timeout(800)
    clic_cella(B,A,'Zelda',0,-1)
    assert pos(A,'Zelda')==[3,3], pos(A,'Zelda')
    if 'Fine' in B.inner_text('#plancia [data-act=muovi]'): B.click('#plancia [data-act=muovi]'); B.wait_for_timeout(400)
    assert '7,5 m' in (B.get_attribute('#plancia .plHpRow .plMuovi','title') or ''), B.get_attribute('#plancia .plHpRow .plMuovi','title')
    # incantesimi pronti nel pannello, senza Personalizza
    nomi=B.evaluate("[...document.querySelectorAll('#plancia .plIncB .n')].map(e=>e.textContent)")
    assert set(nomi)>={'Palla di fuoco','Blocca persone','Dardo di fuoco'}, nomi
    # Lancia dalla scheda completa: la scheda si chiude, mira dell'area, carta del Master
    B.click('#shBtn'); B.wait_for_timeout(900); B.click('#shWin .shPager [data-tab=spells]:not(.next)'); B.wait_for_timeout(600)
    B.locator('#shWin [data-cast="0"]').click(); B.wait_for_timeout(900)
    assert not B.is_visible('#shWin') and 'miraArea' in B.evaluate("document.body.className"), 'niente mira dalla scheda'
    clic_cella(B,A,'Goblin Tirapiedi 1',0,0)
    c=A.inner_text('#tsCarta'); assert 'Palla di fuoco' in c and 'CD 15' in c, c
    A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(2500); A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1500)
    # Blocca persone dalla scheda (bersaglio singolo): serve un'altra azione → turno dopo
    B.click('#cbWin button:has-text("Termina turno")'); B.wait_for_timeout(1200)
    for _ in range(3):
        if 'tocca a te!' in B.inner_text('#cbWin .cbTurn'): break
        A.click('#cbNext'); A.wait_for_timeout(1200)
    B.click('#shBtn'); B.wait_for_timeout(900); B.click('#shWin .shPager [data-tab=spells]:not(.next)'); B.wait_for_timeout(600)
    B.locator('#shWin [data-cast="1"]').click(); B.wait_for_timeout(900)
    assert not B.is_visible('#shWin') and B.evaluate("document.body.classList.contains('mira')"), 'Blocca persone dalla scheda: niente bersaglio · '+toast(B)+' · '+B.inner_text('#cbWin .cbTurn')
    clicca(B,A,'Goblin Tirapiedi 3')
    assert 'Blocca persone' in A.inner_text('#tsCarta'), A.inner_text('#tsCarta')
    A.click('#tsCarta [data-c=tira]'); A.wait_for_timeout(2500); A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1500)
    # danni al mago concentrato: la carta del TS sta in cima al pannello
    A.evaluate("n=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name===n); return s.hooks.changeTok(t.id,{hp:t.hp-6})})",'Zelda'); A.wait_for_timeout(2500)
    z=B.locator('#combZona.pan [data-z=concts]')
    assert z.count()==1 and z.is_visible(), 'manca il TS di concentrazione nel pannello'
    assert B.evaluate("document.getElementById('combZona').nextElementSibling===document.getElementById('plancia')"), 'la zona non è in cima al pannello'
    z.click(); B.wait_for_timeout(1200)
    assert not B.locator('#combZona.pan [data-z=concts]').count() or not B.locator('#combZona.pan [data-z=concts]').is_visible()
    assert not errs, errs; b.close()
print('errori', [])
