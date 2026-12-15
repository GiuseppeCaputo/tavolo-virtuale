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
    A.click('.tab[data-pane=pBest]'); A.wait_for_timeout(1500)
    A.fill('#bSearch','goblin tirapiedi'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200)
    A.fill('#bQty','2'); A.uncheck('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200);
    A.fill('#bSearch','ogre'); A.wait_for_timeout(300); A.click('#bList .bitem'); A.wait_for_timeout(200); A.fill('#bQty','1'); A.check('#bHid'); A.click('#bAdd'); A.wait_for_timeout(1200);
    def icons(pg): return pg.evaluate("Object.fromEntries([...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent,[...e.querySelectorAll('.conds .ci')].map(c=>c.title)]))")
    # ---- condizioni (menu con il tasto destro)
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300); pg.click('#tokMenu .tmItem[data-cat=conds]'); pg.wait_for_timeout(200)
    rmenu(A,'Marco il Nano')
    print('menu aperto:',A.is_visible('#tokMenu'),A.inner_text('#tokMenu .tmHead'),'| scheda laterale senza condizioni:',A.locator('#editor .cchip').count())
    A.click('#tokSub .cchip[data-c=prono]'); A.wait_for_timeout(200)
    A.click('#tokSub .cchip[data-c=indebolimento]'); A.wait_for_timeout(200); A.click('#tokSub [data-exh="1"]'); A.wait_for_timeout(200)
    A.check('#tokSub #condSec'); A.wait_for_timeout(100); A.click('#tokSub .cchip[data-c=affascinato]'); A.wait_for_timeout(1200)
    A.keyboard.press('Escape'); A.wait_for_timeout(200); print('chiuso con Esc:',not A.is_visible('#tokMenu'))
    print('Marco: pubblico conds',[t.get('conds') for t in col(A,'tokens') if t['name']=='Marco il Nano'],'| riservato scond',[t.get('scond') for t in col(A,'tokenPriv') if t.get('scond')])
    rmenu(A,'Goblin Tirapiedi 1'); A.check('#tokSub #condSec'); A.click('#tokSub .cchip[data-c=invisibile]'); A.wait_for_timeout(200)
    A.uncheck('#tokSub #condSec'); A.click('#tokSub .cchip[data-c=avvelenato]'); A.wait_for_timeout(1200)
    A.mouse.click(5,790); A.wait_for_timeout(200); print('chiuso cliccando fuori:',not A.is_visible('#tokMenu'))
    print('icone Master:',icons(A))
    print('icone giocatore:',icons(B))
    rmenu(B,'Marco il Nano'); print('menu giocatore: condizioni',B.locator('#tokSub .cchip').count(),'| casella segrete',B.locator('#condSec').count())
    B.click('#tokSub .cchip[data-c=spaventato]'); B.wait_for_timeout(1200); B.keyboard.press('Escape')
    print('il giocatore aggiunge Spaventato: pubblico',[t.get('conds') for t in col(A,'tokens') if t['name']=='Marco il Nano'],'| Master vede',icons(A).get('Marco il Nano'))
    B.locator('#tokens .token:has(.nm[hidden])').first.click(button='right'); B.wait_for_timeout(300); print('menu sul goblin per il giocatore:',B.is_visible('#tokMenu'))
    # ---- combattimento
    print('giocatore: pulsante combattimento',B.is_visible('#cbBtn'),'| finestra',B.is_visible('#cbWin'))
    A.click('#cbBtn'); A.wait_for_timeout(400)
    pre=A.evaluate("[...document.querySelectorAll('#cbWin .cbPick')].map(l=>[l.innerText.trim(), l.querySelector('input').checked])")
    print('preparazione:',pre)
    print('raggruppa spenta di default:',not A.is_checked('#cbGroup')); assert not A.is_checked('#cbGroup')
    A.check('#cbGroup'); A.check('#cbWin .cbPick:has-text("Ogre") input'); A.click('#cbGo'); A.wait_for_timeout(1500)
    gm=[d for d in col(A,'combatGm')][0]; pub=[d for d in col(A,'combat')][0]
    print('Master: voci',[(e['base'],len(e['toks']),e['ini'],e.get('bonus')) for e in gm['entries']])
    print('pubblico: voci',[(e['name'],e['ini'],e['set'],e['pc']) for e in pub['entries']],'| turno',repr(pub['turn']),'started',pub['started'])
    def rows(pg): return pg.evaluate("[...document.querySelectorAll('#cbWin .cbRow')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())")
    print('finestra giocatore aperta:',B.is_visible('#cbWin'),'| righe',rows(B),'| riga turno',B.inner_text('#cbWin .cbTurn'))
    # iniziative a mano
    A.fill('#cbWin .cbRow:has-text("Marco") .cbIni','15'); A.press('#cbWin .cbRow:has-text("Marco") .cbIni','Enter'); A.wait_for_timeout(800)
    print('icona dado nella finestra:',A.locator('#cbWin [data-act=d20]').count())
    print('Master righe:',rows(A))
    print('giocatore righe:',rows(B),'| attesa',B.locator('#cbWin .cbWait').count())
    # imposto valori fissi per un ordine prevedibile: Ogre 20, Goblin 18, Marco 15, Guardia 5
    A.fill('#cbWin .cbRow:has-text("Ogre") .cbIni','20'); A.press('#cbWin .cbRow:has-text("Ogre") .cbIni','Enter'); A.wait_for_timeout(700)
    A.fill('#cbWin .cbRow:has-text("Goblin") .cbIni','18'); A.press('#cbWin .cbRow:has-text("Goblin") .cbIni','Enter'); A.wait_for_timeout(700)
    A.fill('#cbWin .cbRow:has-text("Guardia") .cbIni','5'); A.press('#cbWin .cbRow:has-text("Guardia") .cbIni','Enter'); A.wait_for_timeout(700)
    print('ordine Master:',[r.split(' ')[1] if False else r for r in rows(A)])
    A.click('#cbNext'); A.wait_for_timeout(900)
    print('Inizia → Master:',A.inner_text('#cbWin .cbTurn'),'| giocatore:',B.inner_text('#cbWin .cbTurn'))
    rb=rows(B); print('il giocatore vede le iniziative delle creature:',rb); assert any('×2' in r and r.endswith(' 18') for r in rb) and B.locator('#cbWin .ci .ic[data-ic=avvelenato]').count()>=1 and any(r.endswith('Creatura 5') for r in rb)
    A.click('#cbNext'); A.wait_for_timeout(900)
    print('Avanti → giocatore:',B.inner_text('#cbWin .cbTurn'),'| avviso',B.inner_text('#toast'))
    A.click('#cbNext'); A.wait_for_timeout(1000)
    print('Avanti → giocatore:',B.inner_text('#cbWin .cbTurn'),'| avviso',B.inner_text('#toast'),'| anello su',B.evaluate("[...document.querySelectorAll('#tokens .token.turn .nm')].map(e=>e.textContent)"))
    B.click('#cbMin'); B.wait_for_timeout(300); print('ridotta:',B.inner_text('#cbWin'),'| accesa',B.locator('#cbWin .cbPill.me').count())
    B.click('#cbMax'); B.wait_for_timeout(300)
    A.click('#cbNext'); A.wait_for_timeout(700); A.click('#cbNext'); A.wait_for_timeout(900)
    print('giro completo → Master:',A.inner_text('#cbWin .cbTurn'))
    A.click('#cbPrev'); A.wait_for_timeout(900); print('Indietro → Master:',A.inner_text('#cbWin .cbTurn'),'| giocatore',B.inner_text('#cbWin .cbTurn'))
    # goblin a 0 PF: saltati
    for n in ['Goblin Tirapiedi 1','Goblin Tirapiedi 2']:
        ttok(A,n); A.evaluate("(()=>{const i=document.querySelector('#barsEd input');})()")
    gb=[t for t in col(A,'tokenPriv') if t.get('mon')]
    A.evaluate("""(async()=>{})()""")
    # il modo più semplice: modifico i PF dal campo PF della scheda
    for n in ['Goblin Tirapiedi 1','Goblin Tirapiedi 2']:
        ttok(A,n); hp=A.locator('#barsEd input').first; hp.fill('0'); hp.press('Enter'); A.wait_for_timeout(700)
    A.wait_for_timeout(600)
    print('a terra 2D: Master',A.evaluate("[...document.querySelectorAll('#tokens .token.down .nm')].map(e=>e.textContent)"),'| giocatore',B.evaluate("[...document.querySelectorAll('#tokens .token.down .nm')].map(e=>e.textContent)"),'| down pubblico',[t['name'] for t in col(A,'tokens') if t.get('down')])
    print('goblin sconfitti: Master',[r for r in rows(A) if 'Goblin' in r],'| giocatore',[r for r in rows(B) if 'Goblin' in r])
    A.click('#cbWin .cbRow:has-text("Guardia") [data-act=jump]'); A.wait_for_timeout(700); A.click('#cbNext'); A.wait_for_timeout(900)
    print('dopo Guardia (ogre nascosto di turno) → giocatore:',B.inner_text('#cbWin .cbTurn'))
    A.click('#cbNext'); A.wait_for_timeout(900)
    print('goblin saltati → Master:',A.inner_text('#cbWin .cbTurn'))
    # mostro nascosto mostrato
    ttok(A,'Ogre'); A.uncheck('#eHid'); A.wait_for_timeout(1200)
    print('ogre mostrato → giocatore righe:',[r for r in rows(B) if 'Ogre' in r])
    A.screenshot(path=OUT+'cb_master.png'); B.screenshot(path=OUT+'cb_player.png')
    A.click('#view3dBtn'); A.wait_for_timeout(4500); A.screenshot(path=OUT+'cb3d.png'); A.click('#view3dBtn'); A.wait_for_timeout(800)
    # aggiungi
    A.click('#cbAdd'); A.wait_for_timeout(300); print('aggiungibili:',A.evaluate("[...document.querySelectorAll('#cbWin .cbPick')].map(l=>l.innerText.trim())")); A.click('#cbCancel'); A.wait_for_timeout(300)
    # togli Marco: diventa non partecipante
    A.click('#cbWin .cbRow:has-text("Marco") [data-act=del]'); A.click('#cbWin .cbRow:has-text("Marco") [data-act=del]'); A.wait_for_timeout(1000)
    print('Marco tolto → giocatore:',B.inner_text('#cbWin').replace('\n',' | ')[:120])
    # spostando la sua pedina non rientra (il vecchio tiro d'iniziativa non conta più)
    A.evaluate("import('/js/gioco/stato.js').then(s=>{ const t=s.S.tokens.find(x=>x.name==='Marco il Nano'); s.hooks.changeTok(t.id,{x:t.x+1}); })"); A.wait_for_timeout(1500)
    dentro=A.evaluate("import('/js/gioco/stato.js').then(s=>{ const t=s.S.tokens.find(x=>x.name==='Marco il Nano'); return Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/combatGm/')).some(([k,v])=>v.entries.some(e=>e.toks.includes(t.id))); })")
    print('Marco spostato, di nuovo nel combattimento?',dentro); assert not dentro
    A.check('#cbHideOthers'); A.wait_for_timeout(1000); print('nascondi a chi non partecipa → finestra giocatore visibile:',B.is_visible('#cbWin'))
    A.click('#cbDockBtn'); A.wait_for_timeout(400); print('agganciata: finestra',A.is_visible('#cbWin'),'| pannello',A.is_visible('#cbDock'),A.inner_text('#cbDock .cbTurn') if A.locator('#cbDock .cbTurn').count() else '')
    A.screenshot(path=OUT+'dock.png')
    A.click('#cbDockBtn'); A.wait_for_timeout(400); print('sganciata: finestra',A.is_visible('#cbWin'),'| pannello',A.is_visible('#cbDock'))
    A.evaluate("(()=>{const w=document.getElementById('cbWin');w.style.left='5000px';})()"); A.set_viewport_size({'width':900,'height':700}); A.wait_for_timeout(400)
    bx=A.locator('#cbWin').bounding_box(); print('dopo aver rimpicciolito la pagina, finestra dentro:',bx['x']+bx['width']<=900, bx['x'])
    A.set_viewport_size({'width':1300,'height':800})
    A.click('#cbEnd'); A.click('#cbEnd'); A.wait_for_timeout(1000)
    print('errori finora',errs)
    print('fine: Master finestra',A.is_visible('#cbWin'),'| giocatore',B.is_visible('#cbWin'),'| documenti',len(col(A,'combat')),len(col(A,'combatGm')),'| anelli',A.locator('#tokens .token.turn').count())
    print('errori',errs); b.close()
