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
def scr(pg,wx,wy):   # punto della mappa -> schermo
    return pg.evaluate(f"(()=>{{const r=document.getElementById('viewport').getBoundingClientRect();const m=document.getElementById('world').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/);return [r.left+ +m[1]+{wx}*m[3], r.top+ +m[2]+{wy}*m[3]]}})()")
def tool(pg,sel):
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    if not pg.is_visible(sel): pg.click('.mgrp[data-g=walls] .mhead')
    pg.click(sel); pg.wait_for_timeout(100)
def walls_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/walls\\//.test(k)).map(([k,v])=>[k.split('/').pop(),v.t,v.open,v.locked])")
def secrets_db(pg): return pg.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>/secretWalls/.test(k)).length")
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.querySelector('.bars').innerText.replace(/\\n/g,' | '), e.classList.contains('hiddenTok')])")
    def pick(pg,sel,g):
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible(sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        pg.click(sel); pg.wait_for_timeout(150)


    def ttok(pg,name): pg.click('[data-pane=pTok]'); (pg.locator('#tlist .titem.sel:has-text("%s")'%name).count() or pg.click('#tlist .titem:has-text("%s")'%name)); pg.wait_for_timeout(400)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)

    newtok('Marco il Nano','Marco'); newtok('Guardia')
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300)
    B.wait_for_timeout(1200)
    print('btn B:',B.is_visible('#shBtn'),'btn A:',A.is_visible('#shBtn'))
    B.click('#shBtn'); B.wait_for_timeout(1000)
    print('modo:',B.inner_text('#shWin .shMode button.on'))
    def fillk(pg,k,v):
        el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
    fillk(B,'nome','Brakkar'); fillk(B,'specie','Nano'); fillk(B,'bg','Contadino')   # la pedina prende il nome della scheda
    fillk(B,'classes.0.n','Barbaro'); fillk(B,'classes.0.lv','7')
    for k,v in [('for',18),('des',14),('cos',16),('int',8),('sag',12),('car',10)]: fillk(B,'ab.'+k,v)
    for k,n in [('atletica',1),('percezione',1),('sopravvivenza',2)]:
        for _ in range(n): B.click('#shWin [data-prof=%s]'%k); B.wait_for_timeout(120)
    B.select_option('#shWin [data-k="ac.mode"]','barb'); B.wait_for_timeout(200); B.check('#shWin [data-k="ac.shield"]'); B.wait_for_timeout(200)
    fillk(B,'hp.extra','1'); B.check('#shWin [data-k="ini.adv"]'); B.wait_for_timeout(1500)
    comp=B.evaluate("Object.fromEntries([...document.querySelectorAll('#shWin [data-c]')].map(e=>[e.dataset.c,e.textContent]))")
    print('calcolati:',{k:comp.get(k) for k in ['pb','lvl','sv:for','sv:cos','sk:atletica','sk:sopravvivenza','pp','ini','ac','hpmax','hd:0','mod:for']})
    B.evaluate("document.querySelector('#shWin .shBody').scrollTop=0"); B.wait_for_timeout(200); B.screenshot(path=OUT+'sh_edit.png'); B.evaluate("document.querySelector('#shWin .shBody').scrollTop=500"); B.wait_for_timeout(200); B.screenshot(path=OUT+'sh_edit2.png')
    sh=col(A,'sheets'); print('db sheets:',len(sh), sh and (sh[0]['nome'],sh[0]['owner'][:4],sh[0]['classes']))
    print('pedina maxHp:',[(t.get('maxHp'),t.get('hp')) for t in col(A,'tokens') if t.get('name')=='Brakkar'])
    print('cariche (modifica):',B.inner_text('#shWin .shBand').replace('\n',' | ')[:300])
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400); B.evaluate("document.querySelector('#shWin .shBody').scrollTop=0"); B.wait_for_timeout(200); B.screenshot(path=OUT+'sh_play.png')
    print('banda:',B.inner_text('#shWin .shBand').replace('\n',' | '))
    B.click('#shWin [data-roll="sk:atletica"]'); B.wait_for_timeout(1500)
    B.click('#shWin [data-adv="-1"]'); B.click('#shWin [data-roll="ini"]'); B.wait_for_timeout(1500)
    print('tiri:',[(r.get('label'),r.get('formula'),r.get('total')) for r in col(A,'rolls')])
    B.locator('#shWin [data-charge="1.3"]').dispatch_event('click'); B.wait_for_timeout(300); print('ira dopo un uso:',B.inner_text('#shWin .shCharges >> nth=1'))
    B.locator('#shWin [data-charge="1.1"]').dispatch_event('click'); B.wait_for_timeout(300); print('ira dopo clic sulla 2a:',B.inner_text('#shWin .shCharges >> nth=1'))
    B.click('#shShort'); B.wait_for_timeout(400); print('dopo riposo breve:',B.inner_text('#shWin .shBand').replace('\n',' | '))
    # attacco
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(200); B.click('#shWin [data-add=atk]'); B.wait_for_timeout(200)
    fillk(B,'atk.0.n','Tridente'); fillk(B,'atk.0.dmg','1d8'); fillk(B,'atk.0.dmg2','1d10'); fillk(B,'atk.0.type','perforanti'); fillk(B,'atk.0.mast','Ribaltare')
    B.click('#shWin [data-add=featList]'); B.wait_for_timeout(200); fillk(B,'featList.0.n','Istinto ferino'); fillk(B,'featList.0.src','Barbaro 7'); fillk(B,'featList.0.d','Vantaggio ai tiri di iniziativa.')
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(300)
    print('attacco:',B.inner_text('#shWin .shWeap').replace('\n',' | '))
    B.click('#shWin [data-roll="crit:0"]'); B.wait_for_timeout(1500)
    B.evaluate("document.querySelector('#shWin .shBody').scrollTop=600"); B.wait_for_timeout(200); B.screenshot(path=OUT+'sh_atk.png')
    B.locator('#shWin [data-hp="-1"]').dispatch_event('click'); B.wait_for_timeout(500)
    B.locator('#shWin .shHpIn').fill('40'); B.locator('#shWin .shHpIn').dispatch_event('change'); B.wait_for_timeout(800)
    B.locator('#shWin [data-roll="hd:0"]').dispatch_event('click'); B.wait_for_timeout(1800)
    print('dopo dado vita: pf',[t.get('hp') for t in col(A,'tokens') if t.get('name')=='Brakkar'],'hd',B.inner_text('#shWin [data-c="hd:0"]'))
    B.locator('#shLong').dispatch_event('click'); B.locator('#shLong').dispatch_event('click'); B.wait_for_timeout(1200)
    print('dopo riposo lungo: pf',[(t.get('hp'),t.get('maxHp')) for t in col(A,'tokens') if t.get('name')=='Brakkar'],'banda',B.inner_text('#shWin .shBand').replace('\n',' | '))
    # 3D: il pulsante resta
    B.click('#shWin #shX'); B.click('#view3dBtn'); B.wait_for_timeout(3000); print('3D: pulsante scheda visibile',B.is_visible('#shBtn'))
    B.click('#shBtn'); B.wait_for_timeout(800); print('3D: scheda aperta',B.is_visible('#shWin')); B.screenshot(path=OUT+'sh_3d.png'); B.click('#shWin #shX'); B.click('#view3dBtn'); B.wait_for_timeout(800); B.click('#shBtn'); B.wait_for_timeout(800)
    # il Master apre la scheda
    A.click('#tokens .token:has-text("Brakkar")', button='right'); A.wait_for_timeout(300); print('menu A:',A.inner_text('#tokMenu').replace('\n',' | '))
    A.click('#tokMenu .tmItem[data-cat=sheet]'); A.wait_for_timeout(1200)
    print('A scheda:',A.inner_text('#shWin .shName'), A.inner_text('#shWin .shHead').replace('\n',' '))
    A.click('#shWin [data-roll="sv:for"]'); A.wait_for_timeout(1500); print('ultimo tiro A:',[(r.get('label'),r.get('formula')) for r in col(A,'rolls')][-1:])
    # la Guardia (non bestiario) per il Master: voce scheda c'è; il giocatore non apre la scheda altrui
    r=B.evaluate("(async()=>{const st=await import('/js/gioco/stato.js');const g=st.S.tokens.find(t=>t.owner!==st.S.user.uid);st.hooks.openCharSheet(g.id);return document.getElementById('toast').textContent})()"); print('B su altra pedina:',r)
    A.click('#shWin #shX'); A.wait_for_timeout(300)
    # pagina stretta
    B.evaluate("document.getElementById('shWin').style.width='480px'"); B.wait_for_timeout(500); B.screenshot(path=OUT+'sh_narrow.png')
    print('errori',errs); b.close()
