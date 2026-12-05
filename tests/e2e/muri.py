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
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    print('menu strumenti: Master',A.is_visible('#toolBtn'),'| giocatore',B.is_visible('#toolBtn'))
    # griglia 50 px: muro a L da (100,100) a (400,100) a (400,300)
    tool(A,'[data-tool=wall][data-wt=wall]'); print('etichetta strumento:',A.inner_text('#toolBtn'))
    for wx,wy in [(102,98),(397,104),(401,296)]:
        x,y=scr(A,wx,wy); A.mouse.click(x,y); A.wait_for_timeout(80)
    x,y=scr(A,450,350); A.mouse.move(x,y); A.wait_for_timeout(100)
    print('anteprima con misura:',A.evaluate("[...document.querySelectorAll('[data-k=wtmp] text')].map(t=>t.textContent)"))
    A.mouse.click(x,y,button='right'); A.wait_for_timeout(500)
    print('muri nel database:',walls_db(A))
    # porta (400,300)->(500,300), chiusa con Esc
    tool(A,'[data-tool=wall][data-wt=door]')
    for wx,wy in [(400,300),(500,300)]: x,y=scr(A,wx,wy); A.mouse.click(x,y); A.wait_for_timeout(80)
    A.keyboard.press('Escape'); A.wait_for_timeout(400)
    # porta segreta (100,100)->(100,200), chiusa con doppio clic sull'ultimo punto
    tool(A,'[data-tool=wall][data-wt=secret]')
    x,y=scr(A,100,100); A.mouse.click(x,y); A.wait_for_timeout(80); x,y=scr(A,100,200); A.mouse.dblclick(x,y); A.wait_for_timeout(500)
    print('dopo porta e porta segreta:',walls_db(A),'| segreti:',secrets_db(A))
    print('il Master vede:',A.evaluate("[...document.querySelectorAll('#wallsLayer .wl')].length"),'segmenti,',A.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"),'pulsanti porta')
    print('il giocatore vede:',B.evaluate("[...document.querySelectorAll('#wallsLayer .wl')].length"),'segmenti,',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"),'pulsanti porta')
    # Esc torna a Sposta; il Master apre la porta
    A.keyboard.press('Escape'); A.wait_for_timeout(100); print('dopo Esc:',A.inner_text('#toolBtn'))
    x,y=scr(A,450,300); A.mouse.click(x,y); A.wait_for_timeout(500)
    print('porta aperta? db:',[w for w in walls_db(A) if w[1]=='door'],'| titolo per il giocatore:',B.evaluate("document.querySelector('#wallsLayer .doorbtn title').textContent"))
    # il giocatore prova ad aprirla
    x,y=scr(B,450,300); B.mouse.click(x,y); B.wait_for_timeout(300); print('giocatore clicca la porta:',B.inner_text('#toast'))
    # il Master apre la porta segreta (strumento Sposta, pulsante a metà)
    x,y=scr(A,100,150); A.mouse.click(x,y); A.wait_for_timeout(500)
    print('porta segreta aperta, db:',walls_db(A),'| il giocatore ora vede',B.evaluate("document.querySelectorAll('#wallsLayer .doorbtn').length"),'pulsanti')
    A.screenshot(path=OUT+'m_gm.png'); B.screenshot(path=OUT+'m_pl.png')
    # modifica: clic sul muro orizzontale, diventa finestra; poi elimina il verticale
    tool(A,'[data-tool=walledit]'); x,y=scr(A,250,101); A.mouse.click(x,y); A.wait_for_timeout(200)
    print('finestrella:',A.inner_text('#wallPop').replace('\n',' | '))
    A.select_option('#wpT','window'); A.wait_for_timeout(400)
    x,y=scr(A,399,200); A.mouse.click(x,y); A.wait_for_timeout(200); A.click('#wpDel'); A.wait_for_timeout(400)
    print('dopo modifica ed eliminazione:',sorted(w[1] for w in walls_db(A)))
    # porta segreta -> porta normale: il segreto sparisce
    x,y=scr(A,100,170); A.mouse.click(x,y); A.wait_for_timeout(200); A.select_option('#wpT','door'); A.wait_for_timeout(400)
    print('segreta diventata porta: segreti',secrets_db(A),'| tipi',sorted(w[1] for w in walls_db(A)))
    # cancella tutto
    A.click('#toolBtn'); A.wait_for_timeout(100); A.click('#wallsClear'); A.click('#wallsClear'); A.wait_for_timeout(600)
    print('dopo "cancella tutti":',walls_db(A),secrets_db(A))
    # il Master con lo strumento muro non trascina le pedine e non sposta la vista
    # stili: si scelgono nel menu prima di disegnare; muretto e staccionata non bloccano le pedine
    A.click('#toolBtn'); A.wait_for_timeout(100)
    if A.is_visible('#wallType'): A.click('.mgrp[data-g=walls] .mhead'); A.wait_for_timeout(100)   # chiusa, poi riaperta
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('move'))"); A.wait_for_timeout(100)
    if not A.is_visible('#toolMenu'): A.click('#toolBtn'); A.wait_for_timeout(100)
    A.click('.mgrp[data-g=walls] .mhead'); A.wait_for_timeout(150)
    st=A.evaluate("import('/js/gioco/stato.js').then(m=>m.S.tool)"); print('aprendo Muri e porte lo strumento è:',st); assert st=='wall'
    A.select_option('#wallType','window'); print('stile per la finestra visibile?',A.is_visible('#wallSt')); assert not A.is_visible('#wallSt')
    A.select_option('#wallType','door'); A.select_option('#wallSt','ferro'); A.select_option('#wallType','wall'); A.select_option('#wallSt','muretto')
    A.screenshot(path=OUT+'menu_muri.png'); A.click('#wallUse'); A.wait_for_timeout(100)
    for wx,wy in [(100,400),(250,400)]: x,y=scr(A,wx,wy); A.mouse.click(x,y); A.wait_for_timeout(80)
    A.keyboard.press('Escape'); A.wait_for_timeout(500)
    tool(A,'[data-tool=wall][data-wt=door]')
    for wx,wy in [(250,400),(300,400)]: x,y=scr(A,wx,wy); A.mouse.click(x,y); A.wait_for_timeout(80)
    A.keyboard.press('Escape'); A.wait_for_timeout(500)
    st=A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v&&v.x1!==undefined&&v.y1===400).map(v=>[v.t,v.st]).sort()"); print('stili salvati:',st); assert st==[['door','ferro'],['wall','muretto']]
    bl=A.evaluate("import('/js/gioco/muristili.js').then(m=>[m.wallBlocks({t:'wall',st:'muretto'}),m.wallBlocks({t:'wall',st:'staccionata'}),m.wallBlocks({t:'wall',st:'grata'}),m.wallBlocks({t:'wall'})])"); print('bloccano (muretto, staccionata, inferriata, pietra):',bl); assert bl==[False,False,True,True]
    sel=A.evaluate("localStorage.tv_stilemuri"); print('stile ricordato:',sel); assert 'muretto' in sel
    # modifica: si cambia lo stile dalla finestrella
    tool(A,'[data-tool=walledit]'); x,y=scr(A,175,401); A.mouse.click(x,y); A.wait_for_timeout(200)
    A.select_option('#wpS','roccia'); A.wait_for_timeout(500)
    st2=A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v&&v.t==='wall'&&v.y1===400).map(v=>v.st)"); print('dopo modifica:',st2); assert st2==['roccia']
    A.keyboard.press('Escape')
    # tasto destro su un muro con lo strumento muro: si accende di rosso e si elimina; Ctrl+Z lo riporta
    n0=len(walls_db(A)); tool(A,'[data-tool=wall][data-wt=wall]'); x,y=scr(A,175,401)
    A.mouse.move(x,y); A.wait_for_timeout(150); hov=A.locator('#wallsLayer .wl.wHover').count(); print('muro acceso sotto il puntatore:',hov); assert hov==1
    A.mouse.click(x,y,button='right'); A.wait_for_timeout(700)
    print('tasto destro: muri',n0,'->',len(walls_db(A))); assert len(walls_db(A))==n0-1
    A.keyboard.press('Control+z'); A.wait_for_timeout(800); print('Ctrl+Z:',len(walls_db(A))); assert len(walls_db(A))==n0
    # mentre si traccia, il tasto destro finisce la catena e non elimina niente
    x1,y1=scr(A,100,600); x2,y2=scr(A,300,600); A.mouse.click(x1,y1); A.mouse.click(x2,y2); A.mouse.click(x2,y2,button='right'); A.wait_for_timeout(700)
    print('catena finita col tasto destro:',len(walls_db(A))); assert len(walls_db(A))==n0+1
    print('errori',errs); assert not errs; b.close()
