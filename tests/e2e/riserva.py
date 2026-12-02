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
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.querySelector('.bars').innerText.replace(/\\n/g,' | '), e.classList.contains('hiddenTok')])")
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()
    # Nuova pedina: va nell'elenco, pronta e fuori gioco (non sulla mappa)
    A.click('[data-pane=pTok]'); n0=ntok(A); nb0=ntok(B)
    A.click('#addTok'); A.wait_for_timeout(700); A.fill('#eName','Goblin arciere'); A.press('#eName','Tab'); A.wait_for_timeout(300); A.uncheck('#eHid'); A.wait_for_timeout(700)
    A.click('#addTok'); A.wait_for_timeout(700); A.fill('#eName','Ogre'); A.press('#eName','Tab'); A.wait_for_timeout(700)
    off=[(t['name'],t.get('off'),t.get('vis')) for t in col(A,'gmTokens')]; print('pronte:',off,'| sulla mappa:',ntok(A)-n0); assert sorted(off)==[('Goblin arciere',True,True),('Ogre',True,False)] and ntok(A)==n0
    print('elenco:',A.inner_text('#tlist').replace('\n',' | ')); assert 'PRONTE' in A.inner_text('#tlist').upper() and A.locator('#tlist .titem.off').count()==2 and A.locator('#tlist .tplay').count()==0
    # clic nell'elenco: si apre la scheda, la mappa non si sposta
    c0=cam(); A.click('#tlist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(400); print('mappa ferma:',c0,cam()); assert c0==cam() and A.is_visible('#editor')
    # ▶ In gioco: sulla mappa, visibile ai giocatori se non era «nascosta»
    # riclic sulla stessa pedina: la scheda si chiude; di nuovo: si riapre
    A.click('#tlist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(300); chiusa=not A.is_visible('#editor')
    A.click('#tlist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(300); print('riclic chiude:',chiusa,'| riapre:',A.is_visible('#editor')); assert chiusa and A.is_visible('#editor')
    A.click('#ePlay'); A.wait_for_timeout(1200)
    print('dopo In gioco: mappa',ntok(A)-n0,'| giocatore vede',ntok(B)-nb0); assert ntok(A)==n0+1 and ntok(B)==nb0+1
    A.click('#tlist .titem:has-text("Ogre") .n'); A.wait_for_timeout(300); A.click('#ePlay'); A.wait_for_timeout(1200)
    og=[t for t in col(A,'gmTokens') if t['name']=='Ogre'][0]; print('Ogre in gioco nascosto:',og.get('off'),og.get('hidden')); assert not og.get('off') and og.get('hidden') and ntok(A)==n0+2
    # annulla: l'Ogre torna tra le pronte
    A.mouse.click(700,400); A.keyboard.press('Control+z'); A.wait_for_timeout(1200); og=[t for t in col(A,'gmTokens') if t['name']=='Ogre'][0]; print('annullato:',og.get('off')); assert og.get('off') and ntok(A)==n0+1
    A.click('#tokens .token >> nth=0'); A.wait_for_timeout(300); A.click('.tab[data-pane=pMap]'); A.click('.tab[data-pane=pTok]'); A.wait_for_timeout(300)
    print('scheda Pedine aperta: dettagli chiusi',not A.is_visible('#editor')); assert not A.is_visible('#editor')
    # clic su una pedina della mappa (da un'altra scheda): si apre la scheda Pedine con i suoi dettagli
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(200); A.click('#tokens .token >> nth=0'); A.wait_for_timeout(400)
    print('clic sulla mappa → scheda Pedine:',A.evaluate("document.querySelector('.tab[data-pane=pTok]').classList.contains('on')"),'| dettagli',A.is_visible('#editor')); assert A.evaluate("document.querySelector('.tab[data-pane=pTok]').classList.contains('on')") and A.is_visible('#editor')
    # togli dal campo (dalla scheda): il Goblin torna tra le pronte con i suoi dati; elimina del tutto: sparisce
    A.click('#tokens .token >> nth=0'); A.wait_for_timeout(300)
    nm=A.evaluate("import('/js/gioco/stato.js').then(m=>(m.S.tokens.find(t=>t.id===m.S.selected)||{}).name)")
    A.click('#eRet'); A.wait_for_timeout(1000); r=A.evaluate("import('/js/gioco/stato.js').then(m=>(m.S.reserve||[]).map(t=>t.name).sort())"); print('tolta dal campo:',nm,'| pronte',r); assert nm in r and ntok(A)==n0
    A.click('#tlist .titem:has-text("Ogre") .n'); A.wait_for_timeout(300); A.click('#eDel'); A.click('#eDel'); A.wait_for_timeout(1000)
    r=A.evaluate("import('/js/gioco/stato.js').then(m=>(m.S.reserve||[]).map(t=>t.name))"); print('Ogre eliminato del tutto:',r); assert 'Ogre' not in r
    # trascinare dall'elenco alla mappa: entra in gioco dove la lasci; dalla mappa al pannello: torna tra le pronte
    A.click('#addTok'); A.wait_for_timeout(700); A.fill('#eName','Lupo'); A.press('#eName','Tab'); A.wait_for_timeout(700)
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    A.locator('#tlist .titem.off:has-text("Lupo")').scroll_into_view_if_needed(); it=A.locator('#tlist .titem.off:has-text("Lupo") .n').bounding_box(); tx,ty=scr(A,ox+6.5*gs,oy+4.5*gs)
    A.mouse.move(it['x']+10,it['y']+8); A.mouse.down(); A.mouse.move(it['x']-40,it['y']+8,steps=4); A.mouse.move(tx,ty,steps=10); tr=A.evaluate("getComputedStyle(document.querySelector('#tokens .listGhost')).transitionDuration"); print('fantasma senza animazione:',tr); assert tr in ('0s','0s, 0s'); A.mouse.up(); A.wait_for_timeout(1200)
    lp=[t for t in A.evaluate("import('/js/gioco/stato.js').then(m=>m.S.tokens.map(t=>[t.name,t.x,t.y]))") if t[0]=='Lupo']; print('Lupo trascinato sulla mappa:',lp); assert lp==[['Lupo',6,4]]
    el=A.locator('#tokens .token:has-text("Lupo")').bounding_box(); sd=A.locator('#side').bounding_box()
    A.mouse.move(el['x']+el['width']/2,el['y']+el['height']/2); A.mouse.down(); A.mouse.move(sd['x']+80,sd['y']+300,steps=12); out=A.evaluate("document.getElementById('side').classList.contains('dropOut')"); A.mouse.up(); A.wait_for_timeout(1200)
    r=A.evaluate("import('/js/gioco/stato.js').then(m=>[(m.S.reserve||[]).map(t=>t.name),m.S.tokens.map(t=>t.name)])"); print('Lupo portato sul pannello (evidenziato',out,'):',r); assert out and 'Lupo' in r[0] and 'Lupo' not in r[1]
    # Seleziona: tasto destro su un punto libero sposta la mappa; clic su un muro apre la sua finestrella
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('select'))"); A.wait_for_timeout(200)
    c0=cam(); A.mouse.move(900,600); A.mouse.down(button='right'); A.mouse.move(800,550,steps=5); A.mouse.up(button='right'); A.wait_for_timeout(200)
    c1=cam(); print('destro trascina:',c0,'→',c1); assert c1==[c0[0]-100,c0[1]-50]
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    A.evaluate("([a,b,c,d])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','wsel')),{x1:a,y1:b,x2:c,y2:d,t:'wall',open:false,locked:false}))",[ox+12*gs,oy+3*gs,ox+12*gs,oy+6*gs]); A.wait_for_timeout(600)
    x,y=scr(A,ox+12*gs,oy+4.5*gs); A.mouse.click(x,y); A.wait_for_timeout(300); print('finestrella muro:',A.is_visible('#wallPop')); assert A.is_visible('#wallPop') and A.is_visible('#wpT')
    A.mouse.click(x-250,y+150); A.wait_for_timeout(300); print('clic altrove la chiude:',not A.is_visible('#wallPop')); assert not A.is_visible('#wallPop')
    print('errori',errs); assert not errs; b.close()
