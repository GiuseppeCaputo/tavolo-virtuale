import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
F=FAKE
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=F+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
def tok(pg,i): return pg.evaluate(f"(()=>{{const e=document.querySelectorAll('.token')[{i}];const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,e.dataset.id]}})()")
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl'); tid=A.evaluate("location.hash.split('/')[2]")
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    # Master al tavolo
    A.click('#playLink'); A.wait_for_timeout(1200)
    print('Master: titolo',A.inner_text('#tableName'),'| scheda Mappa visibile:',A.evaluate("!document.querySelector('[data-pane=pMap]').hidden"),'| avviso mappa vuota:',A.evaluate("!$=0") if False else A.evaluate("!document.getElementById('emptyMap').hidden"))
    A.click('[data-pane=pMap]'); A.set_input_files('#mapFile',QUI+'/mappa_prova.jpg'); A.wait_for_timeout(1500)
    print('mappa caricata:',A.inner_text('#mapState'),'| file caricati:',A.evaluate('window.__uploads'))
    A.fill('#gSize','100');A.press('#gSize','Tab');A.wait_for_timeout(400)
    A.click('[data-pane=pTok]');A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500)
    A.fill('#eName','Marco il Nano');A.press('#eName','Tab');A.select_option('#eOwner',label='Marco');A.wait_for_timeout(400);A.uncheck('#eHid');A.wait_for_timeout(700)
    A.click('#addTok'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(500);A.fill('#eName','Orco');A.press('#eName','Tab');A.wait_for_timeout(400);A.uncheck('#eHid');A.wait_for_timeout(700)
    print('pedine del Master:',A.inner_text('#tlist').replace('\n',' | '))
    A.screenshot(path=OUT+'b_gm.png')
    # giocatore al tavolo
    B.click('#playLink'); B.wait_for_timeout(1500)
    print('Giocatore: scheda Mappa visibile:',B.evaluate("!document.querySelector('[data-pane=pMap]').hidden"),'| mappa:',B.evaluate("!document.getElementById('mapImg').hidden"),'| pedine:',B.evaluate("document.querySelectorAll('.token').length"),'| griglia:',B.evaluate("document.getElementById('gridCv').width"))
    ids=B.evaluate("[...document.querySelectorAll('.token')].map(e=>[e.dataset.id,e.classList.contains('mine'),e.title])");print('pedine viste dal giocatore:',ids)
    mine=[i for i,x in enumerate(ids) if x[1]][0]; other=[i for i,x in enumerate(ids) if not x[1]][0]
    x,y,id_=tok(B,mine); print('sotto il puntatore del giocatore:',B.evaluate(f"(()=>{{const e=document.elementFromPoint({x},{y});return (e.closest('.token')||e).className}})()")); before=A.evaluate(f"(()=>{{const e=document.querySelector('.token[data-id=\"{id_}\"]');return [e.style.left,e.style.top]}})()")
    B.evaluate("window.__ev=[];['pointerdown','pointermove','pointerup'].forEach(t=>window.addEventListener(t,e=>__ev.push(t+':'+(e.target.className||e.target.id)+':'+e.buttons),true))")
    B.bring_to_front();B.mouse.move(x,y);B.mouse.down()
    for i in range(1,9): B.mouse.move(x+i*20,y+i*12);B.wait_for_timeout(20)
    print('freccia con i metri:',B.evaluate("[...document.querySelectorAll('#arrows text')].map(t=>t.textContent)"))
    print('eventi:',B.evaluate('__ev.slice(0,6)'),len(B.evaluate('__ev')),'| classe:',B.evaluate(f"document.querySelector('.token[data-id=\"{id_}\"]').className"))
    B.screenshot(path=OUT+'b_drag.png'); B.mouse.up(); B.wait_for_timeout(900)
    after=A.evaluate(f"(()=>{{const e=document.querySelector('.token[data-id=\"{id_}\"]');return [e.style.left,e.style.top]}})()")
    print('il Master vede la pedina spostata:',before,'->',after)
    x,y,oid=tok(B,other);B.mouse.move(x,y);B.mouse.down();B.mouse.move(x+80,y+80);B.mouse.up();B.wait_for_timeout(500)
    print('il giocatore non muove l\'orco:',B.evaluate(f"document.querySelector('.token[data-id=\"{oid}\"]').classList.contains('dragging')"),'| editor visibile per l\'orco:',B.evaluate("!document.getElementById('editor').hidden"))
    # PF del giocatore
    B.evaluate(f"document.querySelector('.titem')")
    B.click('[data-pane=pTok]'); (B.locator('#tlist .titem.sel:has-text("Marco il Nano")').count() or B.click('#tlist .titem:has-text("Marco il Nano")')); B.wait_for_timeout(300)   # aprendo la scheda Pedine i dettagli si chiudono: si sceglie dall'elenco
    for i in range(3): B.click('#hpRow .bm');B.wait_for_timeout(60)
    B.wait_for_timeout(900);print('PF dopo 3 × − (visti dal Master):',A.inner_text('#tlist').replace('\n',' | '))
    # dadi
    B.click('[data-pane=pDice]');B.fill('#rollLabel','Attacco');B.click('#rollGo');B.wait_for_timeout(900)
    print('riquadro del tiro sul Master:',A.evaluate("[...document.querySelectorAll('.rpop')].map(x=>x.innerText.replace(/\\n/g,' | '))"))
    A.click('[data-pane=pDice]');A.fill('#dCount','4');A.select_option('#dDie','6');A.fill('#mod','2');A.click('#rollGo');A.wait_for_timeout(800)
    print('formula del pannello:',[r['formula'] for r in A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v.formula)")][-1:])
    # vantaggio: solo con il d20 (con un altro dado i pulsanti sono spenti)
    print('vantaggio con D6 spento:',A.is_disabled('#advSeg [data-adv=adv]')); A.select_option('#dDie','20'); A.click('#advSeg [data-adv=adv]'); A.fill('#mod','5'); A.click('#rollGo'); A.wait_for_timeout(800)
    print('vantaggio:',[r['formula'] for r in A.evaluate("Object.values(JSON.parse(localStorage.fakeDb)).filter(v=>v.formula)") if 'kh1' in r['formula']])
    A.click('#advSeg [data-adv=""]'); A.fill('#mod','0'); A.fill('#dCount','1')
    print('storico del giocatore:',B.evaluate("[...document.querySelectorAll('.roll')].map(r=>r.innerText.replace(/\\n/g,' '))"))
    A.screenshot(path=OUT+'b_gm2.png')
    print('errori',errs);b.close()
