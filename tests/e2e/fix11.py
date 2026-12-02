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
# Correzioni: scheda delle creature spostabile che segue la pedina scelta, barre con le freccette, risultati nella scheda
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1400,'height':850}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#ePlay'); A.wait_for_timeout(500); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)
    newtok('Marco il Nano','Marco')
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")
    A.fill('#bSearch','ogre'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200); A.evaluate("(async()=>{for(let i=0;i<30;i++){const it=document.querySelector('#tlist .titem.off');if(!it)break;if(!it.classList.contains('sel'))it.click();await new Promise(r=>setTimeout(r,250));const b=document.getElementById('ePlay');if(!b)break;b.click();await new Promise(r=>setTimeout(r,500))}})()")

    # ---- scheda della creatura
    A.click('[data-pane=pTok]'); A.click('#tokens .token:has-text("Goblin")'); A.wait_for_timeout(400); A.click('#eSheet'); A.wait_for_timeout(700)
    n1=A.inner_text('#mbWin .mbName'); print('scheda aperta:',A.is_visible('#mbWin'),n1,'| finestra bloccante:',A.is_visible('#modal'))
    assert A.is_visible('#mbWin') and not A.is_visible('#modal')
    h=A.locator('#mbWin .mbHead').bounding_box(); x0=A.locator('#mbWin').bounding_box()['x']
    A.mouse.move(h['x']+40,h['y']+10); A.mouse.down(); A.mouse.move(h['x']-160,h['y']+60,steps=6); A.mouse.up(); A.wait_for_timeout(200)
    x1=A.locator('#mbWin').bounding_box()['x']; print('trascinata: x',round(x0),'→',round(x1)); assert x1 < x0-100
    (A.locator('#tlist .titem.sel:has-text("Ogre")').count() or A.click('#tlist .titem:has-text("Ogre")')); A.wait_for_timeout(900)
    n2=A.inner_text('#mbWin .mbName'); print('altra creatura scelta → scheda:',n2, '| statblock:',A.inner_text('#mbWin .sb h2'))
    assert n2!=n1 and A.is_visible('#mbWin')
    (A.locator('#tlist .titem.sel:has-text("Marco il Nano")').count() or A.click('#tlist .titem:has-text("Marco il Nano")')); A.wait_for_timeout(500)
    print('scelto un personaggio: la scheda della creatura resta',A.inner_text('#mbWin .mbName'))
    (A.locator('#tlist .titem.sel:has-text("Goblin")').count() or A.click('#tlist .titem:has-text("Goblin")')); A.wait_for_timeout(700); A.fill('#hpRow input.bv','2'); A.dispatch_event('#hpRow input.bv','change'); A.wait_for_timeout(1200)
    print('PF nella scheda dopo la modifica:',A.inner_text('#mbWin .mbHp')); assert 'PF 2/' in A.inner_text('#mbWin .mbHp')
    A.screenshot(path=OUT+'fix11_mostro.png')

    # ---- barre: freccette nel campo (giocatore, il massimo non è un campo)
    B.wait_for_timeout(500); B.click('[data-pane=pTok]'); (B.locator('#tlist .titem.sel:has-text("Marco il Nano")').count() or B.click('#tlist .titem:has-text("Marco il Nano")')); B.wait_for_timeout(500)
    for pg,who in [(B,'giocatore'),(A,'Master')]:
        if pg is A: A.click('[data-pane=pTok]'); (A.locator('#tlist .titem.sel:has-text("Marco il Nano")').count() or A.click('#tlist .titem:has-text("Marco il Nano")')); A.wait_for_timeout(800)
        inp=pg.locator('#hpRow input.bv'); inp.focus(); inp.press('ArrowDown'); inp.press('ArrowDown'); pg.wait_for_timeout(1500)
        w=pg.evaluate("document.querySelector('#hpRow .track i').style.width"); print(who,': freccette → valore',inp.input_value(),'| barra',w)
        assert w not in ('0%','') , 'la barra non deve azzerarsi'

    # ---- risultati dei tiri nella scheda del giocatore
    B.click('#shBtn'); B.wait_for_timeout(1000)
    el=B.locator('#shWin [data-k="nome"]'); el.fill('Brakkar'); el.dispatch_event('change'); B.wait_for_timeout(200)
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    print('riquadro risultati:',B.is_visible('#shWin .shLog'),'|',B.inner_text('#shWin .shLog').replace('\n',' | ')[:80])
    B.click('#shWin [data-roll="ini"]'); B.wait_for_timeout(1500); B.click('#shWin [data-roll="ab:for"]'); B.wait_for_timeout(1500)
    rows=B.evaluate("[...document.querySelectorAll('#shWin .shLogR')].map(r=>r.innerText.replace(/\\s+/g,' '))"); print('risultati:',rows)
    assert len(rows)==2 and 'Prova di Forza' in rows[0]
    B.evaluate("document.querySelector('#shWin .shLog').scrollIntoView()"); B.wait_for_timeout(200); B.screenshot(path=OUT+'fix11_risultati.png')
    B.click('#shLogClr'); B.wait_for_timeout(300); print('dopo Svuota:',B.locator('#shWin .shLogR').count(),'| storico del tavolo intatto:',B.locator('#rolls .roll').count())
    assert B.locator('#shWin .shLogR').count()==0 and B.locator('#rolls .roll').count()>=2
    print('errori',errs); b.close()
