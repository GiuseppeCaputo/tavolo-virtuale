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
    import re as _re
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    m=_re.match(r"\[data-tool=wall\]\[data-wt=(\w+)\]",sel)
    if not pg.is_visible('#wallType' if m else sel): pg.click('.mgrp[data-g=walls] .mhead')
    if m: pg.select_option('#wallType',m.group(1)); pg.click('#wallUse')
    else: pg.click(sel)
    pg.wait_for_timeout(100)
def walls_db(pg): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>/\\/walls\\//.test(k)).map(([k,v])=>[k.split('/').pop(),v.t,v.open,v.locked])")
def secrets_db(pg): return pg.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>/secretWalls/.test(k)).length")
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    def db(pg): return pg.evaluate("JSON.parse(localStorage.fakeDb)")
    def col(pg,path): return {k.split('/')[-1]:v for k,v in db(pg).items() if k.startswith(path+'/') and k.count('/')==path.count('/')+1}
    def scr(pg,wx,wy):
        return pg.evaluate(f"(()=>{{const r=document.getElementById('viewport').getBoundingClientRect();const m=document.getElementById('world').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/);return [r.left+ +m[1]+{wx}*m[3], r.top+ +m[2]+{wy}*m[3]]}})()")
    def tool(pg,sel,g):
        import re as _re
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        m=_re.match(r"\[data-tool=wall\]\[data-wt=(\w+)\]",sel)
        if not pg.is_visible('#wallType' if m else sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        if m: pg.select_option('#wallType',m.group(1)); pg.click('#wallUse')
        else: pg.click(sel)
        pg.wait_for_timeout(100)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>e.querySelector('.nm').textContent)")
    tid=A.evaluate("new URL(document.getElementById('playLink').href).searchParams.get('t')")
    T='tables/'+tid
    # tavolo «vecchio»: dati al livello del tavolo, pedine senza scena
    A.evaluate("""(t=>{const db=JSON.parse(localStorage.fakeDb);const P='tables/'+t+'/';
      db[P+'board/main']={w:1500,h:1000,grid:{size:50,ox:0,oy:0,show:true}};
      db[P+'walls/w1']={x1:300,y1:200,x2:800,y2:200,t:'wall',open:false,locked:false};
      db[P+'walls/d1']={x1:500,y1:600,x2:600,y2:600,t:'wall',open:false,locked:false}; db[P+'secretWalls/d1']={locked:false};
      db[P+'props/p1']={k:'cassa',x:425,y:325,rot:0,s:1};
      db[P+'tokens/orco']={name:'Orco',color:'#7f1d1d',x:10,y:10,size:1,owner:''}; db[P+'tokenPriv/orco']={owner:'',hp:7,maxHp:7,hpHide:false,bars:[]};
      localStorage.fakeDb=JSON.stringify(db);})('%s')"""%tid)
    A.click('#playLink'); A.wait_for_timeout(2500)
    d=db(A); act=d[T].get('active')
    print('conversione: scena in onda',bool(act),'| scene',[v['name'] for v in col(A,T+'/scenes').values()],'| muri spostati',len(col(A,T+'/scenes/'+act+'/walls')),'| muri vecchi rimasti',len(col(A,T+'/walls')),'| segreta',list(col(A,T+'/scenes/'+act+'/secretWalls')),'| orco scena',d[T+'/tokens/orco'].get('scene')==act)
    print('Master: selettore scene',A.evaluate("[...document.querySelectorAll('#sceneSel option')].map(o=>o.textContent)"),'|',A.inner_text('#showBtn'))
    # pedina di Marco, presente in tutte le scene
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(300);A.uncheck('#eHid');A.wait_for_timeout(700)
    A.check('#eAll'); A.wait_for_timeout(700)
    B.click('#playLink'); B.wait_for_timeout(2000)
    print('giocatore vede:',toks(B),'| porte (la segreta è un muro):',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"))
    # nuova scena con la stessa mappa
    A.click('[data-pane=pMap]'); A.fill('#newSceneName','Cripta'); A.check('#copyMap'); A.click('#addSceneBtn'); A.wait_for_timeout(1500)
    print('Master ora prepara:',A.evaluate("document.getElementById('sceneSel').selectedOptions[0].textContent"),'|',A.inner_text('#showBtn'),'| pedine nella Cripta:',toks(A))
    tool(A,'[data-tool=wall][data-wt=door]','walls')
    for wx,wy in [(200,400),(300,400)]: x,y=scr(A,wx,wy); A.mouse.click(x,y); A.wait_for_timeout(80)
    A.keyboard.press('Escape'); A.wait_for_timeout(300); A.keyboard.press('Escape')
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName','Scheletro'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(800)
    print('il giocatore intanto vede ancora:',toks(B),'| porte',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"))
    # in onda
    A.click('#showBtn'); A.wait_for_timeout(1500)
    print('Cripta in onda: giocatore vede',toks(B),'| porte',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"),'| avviso',B.inner_text('#toast'))
    # Marco si muove nella Cripta (passa dal server): posizione per scena
    tk=B.evaluate("[...document.querySelectorAll('.token')].find(e=>e.querySelector('.nm').textContent==='Marco il Nano').dataset.id")
    print('server, muovi Marco nella Cripta:',B.evaluate("import('/js/firebase.js').then(m=>m.chiama('muovi',{tid:'%s',id:'%s',x:3,y:3})).then(r=>JSON.stringify(r),e=>'RIFIUTATO '+e.message)"%(tid,tk)))
    B.wait_for_timeout(500)
    print('posizioni di Marco per scena:',db(A)[T+'/tokens/'+tk].get('pos'))
    # nebbia nella Cripta
    A.click('[data-pane=pMap]'); A.select_option('#fogMode','mano'); A.wait_for_timeout(1200)
    print('nebbia accesa: giocatore vede',toks(B),'| scheletro nascosto dalla nebbia:',[ (v['name'],v.get('fogHidden')) for v in col(A,T+'/gmTokens').values()],'| porte visibili al giocatore',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"))
    # il Master rivela tutto
    A.click('#fogAllR'); A.wait_for_timeout(1500)
    print('rivelato tutto: giocatore vede',toks(B),'| porte',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"))
    # copre col pennello la zona dello scheletro
    sk=[v for v in col(A,T+'/tokens').values() if v['name'] in ('Scheletro','') and not v.get('owner')][0]
    tool(A,'[data-tool=cover]','fog'); x,y=scr(A,sk['x']*50+25,sk['y']*50+25); A.mouse.move(x,y); A.mouse.down(); A.mouse.move(x+10,y+5,steps=3); A.mouse.up(); A.wait_for_timeout(1500)
    print('pennello «Copri» sullo scheletro: giocatore vede',toks(B),'| caselle rivelate',len(db(A)[T+'/scenes/'+[k for k,v in col(A,T+'/scenes').items() if v['name']=='Cripta'][0]+'/fog/main']['cells']))
    A.keyboard.press('Escape')
    A.screenshot(path=OUT+'sc_gm.png'); B.screenshot(path=OUT+'sc_pl.png')
    # torna alla Scena 1: Marco al suo posto di prima
    A.select_option('#sceneSel',index=0); A.wait_for_timeout(1500)
    print('Master torna alla Scena 1: pedine',toks(A),'| Marco in',A.evaluate("[...document.querySelectorAll('.token')].find(e=>e.querySelector('.nm').textContent==='Marco il Nano').style.left"))
    # rinomina ed elimina la Cripta? (è in onda: non si può)
    A.select_option('#sceneSel',index=1); A.wait_for_timeout(1200)
    A.fill('#renameScene','Cripta antica'); A.click('#renameBtn'); A.wait_for_timeout(500)
    A.click('#delScene'); A.wait_for_timeout(200); print('elimina scena in onda:',A.inner_text('#toast'))
    A.select_option('#sceneSel',index=0); A.wait_for_timeout(800); A.click('#showBtn'); A.wait_for_timeout(1200)
    A.select_option('#sceneSel',index=1); A.wait_for_timeout(1200); A.click('#delScene'); A.click('#delScene'); A.wait_for_timeout(1500)
    print('avviso:',A.inner_text('#toast')); assert 'Marco il Nano' in [v['name'] for v in col(A,T+'/tokens').values()], 'la pedina del giocatore non deve sparire'
    print('dopo elimina: scene',[v['name'] for v in col(A,T+'/scenes').values()],'| pedine rimaste',[v['name'] for v in col(A,T+'/tokens').values()]+[v['name'] for v in col(A,T+'/gmTokens').values()],'| giocatore vede',toks(B))
    st="[document.getElementById('world').style.visibility||'visibile', document.getElementById('mapImg').hidden, !!document.getElementById('mapImg').getAttribute('src')]"
    A.select_option('#sceneSel',index=0); vis0=A.evaluate(st); A.wait_for_timeout(1200)
    print('cambio scena: subito',vis0,'| dopo',A.evaluate(st),'| giocatore',B.evaluate(st))
    print('errori',errs); b.close()
