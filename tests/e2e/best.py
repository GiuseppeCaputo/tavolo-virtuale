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
    def pick(pg,sel,g):
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible(sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        pg.click(sel); pg.wait_for_timeout(150)


    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>e.querySelector('.nm').textContent)")
    def faces(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.classList.contains('hasImg')])")
    print('giocatore: scheda Bestiario visibile?',B.is_visible('.tab[data-pane=pBest]'))
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    print('caricato:',A.inner_text('#bCount'))
    A.fill('#bSearch','goblin'); A.wait_for_timeout(300)
    print('ricerca goblin:',A.evaluate("[...document.querySelectorAll('#bList .bitem .nn')].map(e=>e.textContent)"))
    A.fill('#bSearch','wolf'); A.wait_for_timeout(300)
    print('ricerca in inglese wolf:',A.evaluate("[...document.querySelectorAll('#bList .bitem .nn')].map(e=>e.textContent)")[:4])
    A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(300)
    print('anteprima:',A.inner_text('#bPrev .sb h2'),'| pulsanti di tiro:',A.locator('#bPrev .rb').count())
    A.click('#bPrev .rb >> nth=0'); A.wait_for_timeout(1200)
    print('tiro dall\'anteprima: gmRolls',len(col(A,'gmRolls')),'rolls',len(col(A,'rolls')),'| ultimo',[ (r['label'],r['formula']) for r in col(A,'gmRolls')][-1:])
    assert A.is_checked('#bNow'); A.uncheck('#bNow'); A.fill('#bQty','3'); A.select_option('#bHp','roll'); A.click('#bAdd'); A.wait_for_timeout(1500)
    pr=A.evaluate("import('/js/gioco/stato.js').then(m=>[(m.S.reserve||[]).length,m.S.tokens.length])"); print('Crea pedina: pronte, in gioco',pr); assert pr==[3,0] and 'Crea pedina' in A.inner_text('#bAdd')
    A.fill('#bQty','1'); A.check('#bNow'); A.click('#bAdd'); A.wait_for_timeout(1200); pr2=A.evaluate("import('/js/gioco/stato.js').then(m=>[(m.S.reserve||[]).length,m.S.tokens.length])"); print('Metti subito in gioco:',pr2); assert pr2==[3,1]
    A.evaluate("import('/js/gioco/pedine.js').then(m=>import('/js/gioco/stato.js').then(s=>m.deleteTokens(s.S.tokens.map(t=>t.id))))"); A.wait_for_timeout(800); A.uncheck('#bNow'); A.fill('#bQty','3')
    A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    g=col(A,'gmTokens'); print('aggiunti 3 nascosti:',sorted((t['name'],t['hp'],t['mon'],t['size']) for t in g),'| giocatore vede',toks(B))
    A.fill('#bQty','1'); A.select_option('#bHp','avg'); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1500); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    print('aggiunto visibile: pubblico',[ (t['name'], 'mon' in t) for t in col(A,'tokens')],'| riservato mon',[t.get('mon') for t in col(A,'tokenPriv')],'| giocatore vede',toks(B))
    # orco grande
    A.fill('#bSearch','ogre'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.click('#bAdd'); A.wait_for_timeout(1200); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    print('ogre: taglia',[t['size'] for t in col(A,'gmTokens') if 'Ogre' in t['name'] or 'Orco' in t['name']], [t['name'] for t in col(A,'gmTokens')][-1:])
    print('sovrapposizioni:',A.evaluate("(()=>{const t=[...document.querySelectorAll('#tokens .token')].map(e=>e.getBoundingClientRect());let n=0;for(let i=0;i<t.length;i++)for(let j=i+1;j<t.length;j++){const a=t[i],b=t[j];if(a.left<b.right-2&&b.left<a.right-2&&a.top<b.bottom-2&&b.top<a.bottom-2)n++}return n})()"))
    # scheda dalla pedina
    A.click('[data-pane=pTok]'); A.click('#tokens .token:has-text("Goblin Tirapiedi 4")'); A.wait_for_timeout(400)
    print('pulsante scheda:',A.is_visible('#eSheet'),'| casella tipo:',A.is_visible('#eImgAll'))
    A.click('#eSheet'); A.wait_for_timeout(600)
    print('finestra:',A.is_visible('#mbWin'),A.inner_text('#mbWin .mbName'),A.inner_text('#mbWin .mbHp'))
    A.uncheck('#mbSecret'); A.click('#mbWin .rb >> nth=1'); A.wait_for_timeout(1200)
    print('tiro pubblico dalla scheda: rolls',[ (r['label'],r['formula']) for r in col(A,'rolls')],'| giocatore lo vede:',B.locator('#rolls .roll').count() if B.locator('#rolls .roll').count() else B.inner_text('#rolls')[:60])
    A.keyboard.press('Escape'); A.wait_for_timeout(200); print('chiusa con Esc:',not A.is_visible('#mbWin'))
    # immagine per tipo
    A.set_input_files('#eImg',QUI+'/prova.png'); A.wait_for_timeout(400); A.click('#cropOk'); A.wait_for_timeout(2500)
    print('immagine per tipo: creatureImgs',[k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb))") if 'creatureImgs' in k],'| file',[k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeSt||'{}'))")])
    print('pedine con immagine (Master):',faces(A))
    A.click('.tab[data-pane=pBest]'); A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.click('#bAdd'); A.wait_for_timeout(1300); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    print('goblin nuovo prende l\'immagine del tipo:',[f for f in faces(A) if f[0].endswith(' 5')])
    # creatura personalizzata
    A.click('#bNew'); A.wait_for_timeout(300)
    A.fill('#cfN','Cultista del Teschio'); A.fill('#cfCa','13'); A.fill('#cfPf','22')
    A.fill('#cf_az','Pugnale rituale\nTiro per Colpire in Mischia: +5, portata 1,5 m. Colpito: 6 (1d4 + 4) danni perforanti.')
    A.click('#cfSave'); A.wait_for_timeout(1000)
    print('personale salvata:',[ (k.split('/')[-1][:3], v['n']) for k,v in A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb))") if '/creatures/' in k],'| anteprima',A.inner_text('#bPrev .sb h2'),'| tiri',A.locator('#bPrev .rb').count())
    A.click('#bEdit'); A.wait_for_timeout(300); A.fill('#cfCa','15'); A.click('#cfSave'); A.wait_for_timeout(800)
    print('modificata CA:',[v['ca'] for k,v in A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb))") if '/creatures/' in k])
    A.fill('#bSearch','troll'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.click('#bDup'); A.wait_for_timeout(300)
    print('duplica: nome proposto',A.input_value('#cfN')); A.click('#cfSave'); A.wait_for_timeout(800)
    A.fill('#bSearch',''); A.wait_for_timeout(300)
    print('personali in cima:',A.evaluate("[...document.querySelectorAll('#bList .bitem')].slice(0,3).map(e=>e.innerText.replace(/\\n/g,' '))"))
    A.fill('#bSearch','cultista'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.click('#bDel'); A.click('#bDel'); A.wait_for_timeout(800)
    print('eliminata: rimaste',[v['n'] for k,v in A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb))") if '/creatures/' in k])
    A.screenshot(path=OUT+'best.png')
    print('errori',errs); b.close()
