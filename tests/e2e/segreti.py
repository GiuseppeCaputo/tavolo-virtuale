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
        if g=='view':   # nomi e barre: ora nelle ⚙️ Impostazioni → Mappa
            pg.click('#setBtn'); pg.click('.setNav [data-s=map]'); pg.click(sel); pg.wait_for_timeout(150); pg.click('#setX'); return
        pg.click('#toolBtn'); pg.wait_for_timeout(100)
        if not pg.is_visible(sel): pg.click('.mgrp[data-g=%s] .mhead'%g)
        pg.click(sel); pg.wait_for_timeout(150)
    A.click('[data-pane=pTok]'); B.click('[data-pane=pTok]')
    # 1) pedina nuova: nasce nascosta
    A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500)
    print('nuova pedina, Master:',toks(A),'| giocatore:',toks(B),'| gmTokens:',len(col(A,'gmTokens')),'tokens:',len(col(A,'tokens')))
    A.fill('#eName','Orco'); A.press('#eName','Tab'); A.wait_for_timeout(600)
    A.fill('#eCa','13'); A.press('#eCa','Tab'); A.wait_for_timeout(600)
    A.uncheck('#eHid'); A.wait_for_timeout(800)
    print('Orco mostrato, il giocatore vede:',toks(B),'| pubblico:',[{k:v for k,v in t.items() if k not in ('_id',)} for t in col(A,'tokens')])
    print('riservato:',[{k:v for k,v in t.items() if k!='_id'} for t in col(A,'tokenPriv')])
    # 2) pedina di Marco
    A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano'); A.press('#eName','Tab'); A.wait_for_timeout(500)
    A.select_option('#eOwner',label='Marco'); A.wait_for_timeout(500); A.uncheck('#eHid'); A.wait_for_timeout(800)
    print('il giocatore vede:',toks(B))
    # il giocatore apre la sua pedina, aggiunge una barra e la rende 🙈
    B.click('.titem:has-text("Marco il Nano")'); B.wait_for_timeout(300)
    print('scheda del giocatore: righe',B.evaluate("document.querySelectorAll('#editor .barRow').length"),'| massimo PF modificabile?',B.evaluate("!!document.querySelector('#hpRow input.bx')"))
    B.select_option('#barPreset',index=1); B.click('#barAdd'); B.wait_for_timeout(800)
    print('barra aggiunta, il Master vede:',[t for t in toks(A) if t[0]=='Marco il Nano'])
    B.click('.barRow[data-i="0"] .bvis'); B.wait_for_timeout(800)
    print('barra 🙈: giocatore',[t for t in toks(B) if t[0]=='Marco il Nano'],'| Master',[t for t in toks(A) if t[0]=='Marco il Nano'])
    print('barre nella parte pubblica:',[t.get('bars') for t in col(A,'tokens') if t['name']=='Marco il Nano'],'| nella riservata:',[len(t.get('bars',[])) for t in col(A,'tokenPriv') if t['owner']])
    # PF: 3 clic veloci su −
    for i in range(3): B.click('#hpRow .bm'); B.wait_for_timeout(60)
    B.wait_for_timeout(900); print('PF dopo 3 × − : riservato',[t['hp'] for t in col(A,'tokenPriv') if t['owner']],'| pubblico',[t.get('hp') for t in col(A,'tokens') if t['name']=='Marco il Nano'])
    B.click('#hpRow .bvis'); B.wait_for_timeout(900)
    print('PF 🙈: pubblico',[ {k:t.get(k) for k in ('hp','maxHp','hpHide')} for t in col(A,'tokens') if t['name']=='Marco il Nano'],'| Master vede',[t for t in toks(A) if t[0]=='Marco il Nano'])
    pp=[t for t in col(A,'tokens') if t['name']=='Marco il Nano'][0]; assert pp.get('hpHide') and 'hp' not in pp and 'maxHp' not in pp, pp
    # il Master non vuole vedere le barre invisibili
    pick(A,'#hidBars2dBtn','view'); A.keyboard.press('Escape'); A.mouse.click(5,790)
    print('barretta PF sotto le pedine (Master, giocatore):',A.evaluate("document.querySelectorAll('.token .hp').length"),B.evaluate("document.querySelectorAll('.token .hp').length"))
    print('Master senza barre invisibili:',[t for t in toks(A) if t[0]=='Marco il Nano'])
    pick(B,'#namesBtn','view'); print('giocatore senza nomi: nomi visibili',B.evaluate("[...document.querySelectorAll('.token .nm')].filter(e=>e.offsetParent).length")); B.mouse.click(5,790)
    # 3) tiro segreto
    A.click('[data-pane=pDice]'); B.click('[data-pane=pDice]')
    A.check('#secret'); A.fill('#mod','7'); A.fill('#rollLabel','Furtività orco'); A.click('#rollGo'); A.wait_for_timeout(700)
    print('tiro segreto: Master',A.evaluate("[...document.querySelectorAll('#rolls .roll')].map(r=>r.innerText.split('\\n')[0])"),'| giocatore',B.evaluate("document.querySelectorAll('#rolls .roll').length"),'| gmRolls',len(col(A,'gmRolls')),'rolls',len(col(A,'rolls')))
    A.uncheck('#secret'); A.fill('#mod','0'); A.select_option('#dDie','6'); A.click('#rollGo'); A.wait_for_timeout(700)
    print('tiro normale visto dal giocatore:',B.evaluate("[...document.querySelectorAll('#rolls .roll')].map(r=>r.innerText.split('\\n')[0])"))
    A.screenshot(path=OUT+'s_gm.png'); B.screenshot(path=OUT+'s_pl.png')
    # 4) il Master nasconde di nuovo l'orco e lo sposta
    A.click('[data-pane=pTok]'); A.click('.titem:has-text("Orco")'); A.wait_for_timeout(200); A.check('#eHid'); A.wait_for_timeout(800)
    print('Orco nascosto: giocatore vede',[t[0] for t in toks(B)],'| tokens',[t['name'] for t in col(A,'tokens')],'| gmTokens',[t['name'] for t in col(A,'gmTokens')],'| riservati',len(col(A,'tokenPriv')))
    print('errori',errs); b.close()
