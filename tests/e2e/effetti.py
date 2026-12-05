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
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()

    # ---- Effetti delle aree: scelta nel menu, disegno, chi è dentro, Fuoco che fa luce, Nebbia che blocca la vista
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    dark=lambda P,cx,cy: P.evaluate("([x,y])=>{const c=document.getElementById('lightCv');if(!c.style.width)return 0;const b=c.width/parseFloat(c.style.width);return c.getContext('2d').getImageData(Math.floor(x*b),Math.floor(y*b),1,1).data[3]}",[ox+(cx+.5)*gs,oy+(cy+.5)*gs])
    A.evaluate("""([u])=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Brakkar',color:'',x:4,y:12,size:1,owner:u,hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene},{name:'Orco',color:'',x:12,y:12,size:1,owner:'',hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene},{name:'Goblin',color:'',x:20,y:4,size:1,owner:'',hp:7,maxHp:7,bars:[],hidden:false,scene:s.S.scene}]))""",[uid]); A.wait_for_timeout(1200)
    opts=B.evaluate("[...document.querySelectorAll('#areaFx option')].map(o=>o.value)"); print('effetti:',opts,'| scelto',repr(B.input_value('#areaFx'))); assert len(opts)==11 and opts[0]=='' and B.input_value('#areaFx')==''
    def area(pg,shape,fx,cx,cy,rcells):   # sfera/cilindro: dal centro della casella (cx,cy), raggio in caselle
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible('#drawShape'): pg.click('.mgrp[data-g=draw] .mhead')
        pg.select_option('#drawShape',shape); pg.select_option('#areaFx',fx); pg.click('#drawFrom button[data-v=c]'); pg.click('#drawUse'); pg.wait_for_timeout(150)
        x0,y0=scr(pg,ox+(cx+.5)*gs,oy+(cy+.5)*gs); x1,y1=scr(pg,ox+(cx+.5+rcells)*gs,oy+(cy+.5)*gs)
        pg.mouse.move(x0,y0); pg.mouse.down(); pg.mouse.move((x0+x1)/2,y0,steps=4); pg.mouse.move(x1,y1,steps=4); pg.mouse.up(); pg.wait_for_timeout(250)
    # area senza effetto: come sempre, nel colore di chi la mette
    area(B,'sfera','',20,4,1)
    d=[d for d in col(A,'draws')][0]; print('senza effetto:',d.get('fx'),'| riempimento',B.evaluate("document.querySelector('#drawsLayer .draw .ashape').getAttribute('fill')")); assert 'fx' not in d and not B.evaluate("document.querySelector('#drawsLayer .draw .ashape').getAttribute('fill')").startswith('url(')
    print('Goblin dentro (Master):',A.evaluate("document.querySelector('.token:has(.nm)') && [...document.querySelectorAll('#tokens .token.areaHit .nm')].map(e=>e.textContent)")); assert A.evaluate("[...document.querySelectorAll('#tokens .token.areaHit .nm')].map(e=>e.textContent)")==['Goblin']
    A.wait_for_timeout(1700); inA=A.evaluate("[...document.querySelectorAll('#tokens .token.inArea .nm')].map(e=>e.textContent)")
    print('dopo 1,7 s: lampo finito',A.locator('#tokens .token.areaHit').count(),'| evidenziate finché c\'è l\'area',inA); assert A.locator('#tokens .token.areaHit').count()==0 and inA==['Goblin']
    # annullare mentre si disegna: tasto destro, oppure tornare al punto di partenza
    n0=len(col(A,'draws'))
    B.click('#toolBtn'); B.wait_for_timeout(100); B.select_option('#drawShape','sfera'); B.click('#drawUse'); B.wait_for_timeout(150)
    x0,y0=scr(B,ox+12.5*gs,oy+12.5*gs); x1,y1=scr(B,ox+15.5*gs,oy+12.5*gs)
    B.mouse.move(x0,y0); B.mouse.down(); B.mouse.move(x1,y1,steps=5)
    hitB=B.evaluate("[...document.querySelectorAll('#tokens .token.inArea')].length"); print('mentre disegno: pedine evidenziate',hitB); assert hitB>=1
    B.mouse.down(button='right'); B.mouse.up(button='right'); B.mouse.up(); B.wait_for_timeout(600)
    print('tasto destro: aree',len(col(A,'draws')),'(prima',n0,') | anteprima',B.locator('#drawsLayer [data-k=tmp] *').count(),'| menu tasto destro',B.is_visible('#tokMenu') if B.locator('#tokMenu').count() else False)
    assert len(col(A,'draws'))==n0 and B.locator('#drawsLayer [data-k=tmp] *').count()==0
    B.click('#toolBtn'); B.wait_for_timeout(100); B.select_option('#drawShape','sfera'); B.click('#drawUse'); B.wait_for_timeout(150)
    B.mouse.move(x0,y0); B.mouse.down(); B.mouse.move(x1,y1,steps=5); B.mouse.move(x0+3,y0+2,steps=5); B.mouse.up(); B.wait_for_timeout(600)
    print('ritorno al punto di partenza: aree',len(col(A,'draws'))); assert len(col(A,'draws'))==n0
    print('pedine evidenziate dopo gli annullamenti (giocatore):',B.evaluate("[...document.querySelectorAll('#tokens .token.inArea')].length")); assert B.evaluate("[...document.querySelectorAll('#tokens .token.inArea')].length")==1
    # Fuoco sull'Orco (raggio 3 m): disegno a fiamme, l'Orco si illumina, Brakkar no
    area(B,'sfera','fuoco',12,12,2)
    d=[d for d in col(A,'draws') if d.get('fx')][0]; fill=A.evaluate("[...document.querySelectorAll('#drawsLayer .draw .ashape')].map(e=>e.getAttribute('fill')).find(f=>f.startsWith('url('))")
    hit=A.evaluate("[...document.querySelectorAll('#tokens .token.areaHit .nm')].map(e=>e.textContent)")
    print('fuoco:',d['fx'],d['size'],'m | riempimento',fill,'| dentro',hit); assert d['fx']=='fuoco' and d['size']==3 and fill.startswith('url(#fx-fuoco') and hit==['Orco']
    # luce dinamica, scena buia: il Fuoco fa luce
    A.click('[data-pane=pMap]'); A.check('#dynOn'); A.wait_for_timeout(400); A.select_option('#lightLevel','buia'); A.wait_for_timeout(1000)
    print('buia: dentro il fuoco',dark(B,12,12),dark(B,13,12),'| oltre (3 caselle, fioca)',dark(B,15,12),'| lontano',dark(B,12,4)); assert dark(B,12,12)<15 and dark(B,13,12)<15 and 100<dark(B,15,12)<160 and dark(B,12,4)==255
    vis=lambda: B.evaluate("import('/js/gioco/stato.js').then(s=>[...document.querySelectorAll('#tokens .token')].filter(e=>getComputedStyle(e).display!=='none').map(e=>{const t=s.S.tokens.find(t=>t.id===e.dataset.id)||{};return t.owner?'Brakkar':t.x===12?'Orco':t.x===20?'Goblin':'?'}).sort())")
    print('il giocatore vede:',vis()); assert vis()==['Brakkar','Orco']
    # Nebbia (raggio 1,5 m) tra Brakkar e l'Orco: l'Orco sparisce, dietro la nebbia è nero
    area(B,'sfera','nebbia',8,12,1)
    print('nebbia: il giocatore vede',vis(),'| dietro',dark(B,12,12),'| davanti',dark(B,6,12)); assert vis()==['Brakkar'] and dark(B,12,12)==255
    print('il Master vede tutto:',A.evaluate("[...document.querySelectorAll('#tokens .token')].filter(e=>getComputedStyle(e).display!=='none').length")); assert A.evaluate("[...document.querySelectorAll('#tokens .token')].filter(e=>getComputedStyle(e).display!=='none').length")==3
    # dentro la nebbia non si vede niente (solo la propria casella), neanche chi l'ha lanciata
    mv=lambda x,y: A.evaluate("([x,y])=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Brakkar');s.hooks.changeTok(t.id,{x:x,y:y})})",[x,y])
    mv(8,12); B.wait_for_timeout(900)
    print('Brakkar dentro la nebbia: vede',vis(),'| fuori dalla nube',dark(B,4,12)); assert vis()==['Brakkar'] and dark(B,4,12)==255
    mv(4,12); B.wait_for_timeout(900)
    # in 3D le aree con effetto si costruiscono senza errori
    A.click('#view3dBtn'); A.wait_for_timeout(2500); A.click('#view3dBtn'); A.wait_for_timeout(800)
    # la gomma: il giocatore cancella la sua nebbia, l'Orco ricompare
    B.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('erase'))"); B.wait_for_timeout(100)
    nid=[d['_id'] for d in col(B,'draws') if d.get('fx')=='nebbia'][0]
    bb=B.locator('#drawsLayer .draw[data-id="%s"] .ashape'%nid).bounding_box(); B.mouse.click(bb['x']+bb['width']*.5,bb['y']+bb['height']*.8); B.wait_for_timeout(900)
    print('nebbia cancellata:',[d.get('fx') for d in col(A,'draws')],'| vede',vis()); assert 'nebbia' not in [d.get('fx') for d in col(A,'draws')] and vis()==['Brakkar','Orco']
    print('errori',errs); assert not errs; b.close()
