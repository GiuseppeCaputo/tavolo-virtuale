# padronanze: Lentezza, TS richiesto al giocatore, Doppio fendente senza plancia
# prova del pannello di destra senza plancia (2)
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

# Padronanze completate: Lentezza toglie 3 m al movimento; chi riceve una richiesta di TS (qui Rovesciamento scritto dal
# Master) ha «Tira» nella zona «Da decidere»; Doppio fendente senza plancia: carta nella zona, secondo bersaglio diverso
# dal primo ed entro 1,5 m da lui.
with sync_playwright() as p:
    b,A,B,errs=avvia(p,barra=False)
    pg_guerriero(B); goblin(A,3)
    sposta(A,'Aldo',4,4); sposta(A,'Goblin Tirapiedi 1',5,4); sposta(A,'Goblin Tirapiedi 2',5,5); sposta(A,'Goblin Tirapiedi 3',5,7)
    A.click('#cbBtn'); A.wait_for_timeout(500); A.click('#cbGo'); A.wait_for_timeout(1500)
    for n_,v in (('Goblin Tirapiedi 1','5'),('Goblin Tirapiedi 2','4'),('Goblin Tirapiedi 3','3'),('Aldo','20')):
        A.fill('#cbWin .cbRow:has-text("%s") .cbIni'%n_,v); A.press('#cbWin .cbRow:has-text("%s") .cbIni'%n_,'Enter'); A.wait_for_timeout(400)
    A.click('#cbNext'); A.wait_for_timeout(1500)
    if not B.locator('#plancia.open').count(): B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(600)
    mv=lambda: B.get_attribute('#plancia .plMuovi','title') or ''
    assert '9 m' in mv(), mv()
    # Lentezza
    aid=tid_(A,'Aldo'); g1=tid_(A,'Goblin Tirapiedi 1')
    A.evaluate("([id,g])=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{ef:{lento:g}}))",[aid,g1]); A.wait_for_timeout(1500)
    B.click('#plancia .plHpRow .plCaret, #plancia [data-act=toggle]') if False else None
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.emit('pedine'))"); B.wait_for_timeout(500)
    assert '6 m' in mv(), 'Lentezza: ' + mv()
    A.evaluate("id=>import('/js/gioco/stato.js').then(s=>s.hooks.changeTok(id,{ef:{}}))",aid); A.wait_for_timeout(1200)
    # richiesta di TS dal Master (Rovesciamento contro un personaggio)
    A.evaluate("""([da,a])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.collection(f.db,'tables',s.tid,'aree')),{by:s.S.user.uid,da,nome:'Rovesciamento',ab:'cos',abN:'Costituzione',cd:14,dmg:'',tipo:'',meta:false,bersagli:[a],stato:'attesa',ts:Date.now(),cond:'prono',effetto:'Se fallisce cade prono'}))""",[g1,aid]); A.wait_for_timeout(2000)
    z=B.locator('#combZona.pan [data-z^="tsr:"]'); assert z.count()==1 and z.is_visible(), 'manca «Tira» per il TS richiesto'
    assert 'Costituzione' in B.inner_text('#combZona') and 'CD 14' in B.inner_text('#combZona')
    B.evaluate("window.__dado=3"); z.click(); B.wait_for_timeout(1500)
    assert 'Fallito' in toast(B), toast(B)
    assert B.locator('#combZona.pan [data-z^="tsr:"]').count()==0, 'il TS resta dopo il tiro'
    assert 'Rovesciamento' in A.inner_text('#tsCarta'), 'al Master la carta del TS'
    A.click('#tsCarta [data-c=no]'); A.wait_for_timeout(800)
    # Doppio fendente senza plancia
    B.evaluate("([da,a])=>import('/js/gioco/stato.js').then(s=>s.hooks.fendente({da,a,arma:'Spada lunga'}))",[aid,g1]); B.wait_for_timeout(800)
    f=B.locator('#combZona.pan [data-z=fendente]'); assert f.count()==1 and f.is_visible(), 'manca la carta di Doppio fendente'
    f.click(); B.wait_for_timeout(600); assert B.evaluate("document.body.classList.contains('mira')")
    clicca(B,A,'Goblin Tirapiedi 1'); assert 'altra creatura' in toast(B), toast(B)
    clicca(B,A,'Goblin Tirapiedi 3'); assert 'entro 1,5 m' in toast(B), toast(B)
    B.evaluate("window.__dado=12"); clicca(B,A,'Goblin Tirapiedi 2')
    assert 'Goblin Tirapiedi 2' in A.inner_text('#attCarte') or 'Spada lunga' in A.inner_text('#attCarte'), A.inner_text('#attCarte')
    assert not errs, errs; b.close()
print('errori', [])
