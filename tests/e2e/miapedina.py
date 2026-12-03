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

    # ---- Il giocatore crea e gestisce la sua pedina dalla scheda Pedine (vede solo le sue)
    A.evaluate("""import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Orco',color:'',x:3,y:3,size:1,owner:'',hp:15,maxHp:15,ca:12,bars:[],hidden:false,scene:s.S.scene}]))"""); A.wait_for_timeout(1200)
    B.click('[data-pane=pTok]'); B.wait_for_timeout(300)
    print('giocatore, elenco iniziale:',B.inner_text('#tlist').replace('\n',' | ')); assert 'Orco' not in B.inner_text('#tlist') and B.is_visible('#addMine')
    B.click('#addMine'); B.wait_for_timeout(1500)
    mine=[t for t in col(A,'tokens') if t.get('owner')]; print('creata:',[(t['name'],t['scene'],t.get('hp'),t.get('maxHp')) for t in mine]); assert len(mine)==1 and mine[0]['name']=='Marco'
    print('Master la vede:',ntok(A)); assert A.locator('#tokens .token:has-text("Marco")').count()==1
    assert B.is_visible('#editor') and B.input_value('#eName')=='Marco'
    B.fill('#eName','Brakkar'); B.press('#eName','Tab'); B.select_option('#eSize','2'); B.wait_for_timeout(1200)
    t=[t for t in col(A,'tokens') if t.get('owner')][0]; print('nome e taglia:',t['name'],t['size']); assert t['name']=='Brakkar' and t['size']==2
    B.click('#barAdd'); B.wait_for_timeout(1000); pr=[p for p in col(A,'tokenPriv') if p.get('owner')][0]; print('barre:',len(pr['bars'])); assert len(pr['bars'])==1
    B.click('#eChar'); B.wait_for_timeout(800); print('scheda del personaggio aperta:',B.is_visible('#shWin')); assert B.is_visible('#shWin'); B.keyboard.press('Escape'); B.evaluate("document.getElementById('shWin') && (document.getElementById('shWin').hidden=true)")
    # una seconda pedina (compagno), poi elimina la prima
    B.click('#tlist .titem:has-text("Brakkar")'); B.wait_for_timeout(300); B.click('#addMine'); B.wait_for_timeout(1500)
    print('seconda:',[t['name'] for t in col(A,'tokens') if t.get('owner')]); assert sorted(t['name'] for t in col(A,'tokens') if t.get('owner'))==['Brakkar','Marco 2']
    B.click('#tlist .titem:has-text("Brakkar")'); B.wait_for_timeout(300); B.click('#eDel'); B.click('#eDel'); B.wait_for_timeout(1200)
    left=[t['name'] for t in col(A,'tokens') if t.get('owner')]; print('dopo elimina:',left,'| elenco',B.inner_text('#tlist').replace('\n',' | ')); assert left==['Marco 2']
    print('errori',errs); assert not errs; b.close()
