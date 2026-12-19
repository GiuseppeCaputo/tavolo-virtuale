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
# Blocco 11b: iniziativa dalla scheda nel combattimento e tiri segreti dei giocatori
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    C=ctx.new_page(); C.on('pageerror',lambda e:errs.append('C '+str(e))); routes(C); C.goto(url); C.wait_for_timeout(500); reg(C,'Anna','a@t.it'); C.click('#joinBtn'); C.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200); C.click('#playLink'); C.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)
    newtok('Marco il Nano','Marco'); newtok('Anna Elfa','Anna'); newtok('Guardia')
    B.wait_for_timeout(1000)
    def hist(pg): return pg.evaluate("[...document.querySelectorAll('#rolls .roll')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())")

    # ---- tiri segreti del giocatore
    print('casella segreta visibile al giocatore:',B.is_visible('#secret'),'|',B.inner_text('#secretWho'),'| Master:',A.inner_text('#secretWho'))
    assert B.is_visible('#secret')
    B.check('#secret'); B.fill('#rollLabel','Furtività'); B.click('#rollGo'); B.wait_for_timeout(2000)
    print('storico Marco:',hist(B)); print('storico Master:',hist(A)); print('storico Anna:',hist(C))
    assert 'Furtività' in hist(B)[0] and 'segreto' in hist(B)[0]
    assert 'Furtività' in hist(A)[0] and '?' != hist(A)[0].split()[-1]
    assert len(hist(C))==0, 'gli altri giocatori non devono sapere nemmeno che c\'è stato un tiro segreto'
    assert len(hist(A))==1 and len(hist(B))==1
    print('db: pubblici',[(r.get('label'),r.get('total'),r.get('hid')) for r in col(A,'rolls')],'| segreti',[(r.get('label'),r.get('by')==r.get('by')) for r in col(A,'gmRolls')])
    B.uncheck('#secret')

    # ---- iniziativa dalla scheda, prima del combattimento
    def sheet(pg, name):
        pg.click('#shBtn'); pg.wait_for_timeout(1000)
        el=pg.locator('#shWin [data-k="nome"]'); el.fill(name); el.dispatch_event('change'); pg.wait_for_timeout(150)
        el=pg.locator('#shWin [data-k="ab.des"]'); el.fill('14'); el.dispatch_event('change'); pg.wait_for_timeout(300)
        pg.click('#shWin [data-mode=play]'); pg.wait_for_timeout(300)
    sheet(B,'Brakkar')
    print('pulsante lucchetto nella scheda:',B.inner_text('#shSec'))
    B.click('#shWin [data-roll="ini"]'); B.wait_for_timeout(1500)
    r1=[r for r in col(A,'rolls') if r.get('ini')]; print('tiro iniziativa:',[(r['label'],r['formula'],r['total'],r['ini'][:4]) for r in r1])
    assert len(r1)==1
    A.click('#cbBtn'); A.wait_for_timeout(400); A.click('#cbGo'); A.wait_for_timeout(1500)
    gm=col(A,'combatGm')[0]
    ent={e['base']:e for e in gm['entries']}
    print('Master: voci',[(e['base'],e['ini'],e.get('bonus'),bool(e.get('roll'))) for e in gm['entries']])
    assert ent['Marco il Nano']['ini']==r1[0]['total'] and ent['Marco il Nano']['bonus']==2
    assert ent['Anna Elfa']['ini'] is None
    print('casella dalla scheda evidenziata:',A.locator('#cbWin .cbIni.fromSheet').count())

    # ---- durante il combattimento: Anna (segreto) entra, Marco ritira
    sheet(C,'Lyra'); C.check('#secret'); C.wait_for_timeout(200); print('lucchetto Anna:',C.inner_text('#shSec'))
    C.click('#shWin [data-roll="ini"]'); C.wait_for_timeout(2500)
    ent={e['base']:e for e in col(A,'combatGm')[0]['entries']}
    ra=[r for r in col(A,'gmRolls') if r.get('ini')][0]
    print('Anna (tiro segreto) entra con',ent['Anna Elfa']['ini'],'tiro',ra['total'])
    assert ent['Anna Elfa']['ini']==ra['total']
    # Marco ha già la sua iniziativa: in combattimento non si rilancia (niente tiro, un avviso)
    n0=len([r for r in col(A,'rolls') if r.get('ini')])
    B.click('#shWin [data-roll="ini"]'); B.wait_for_timeout(1500)
    msg=B.evaluate("document.getElementById('toast').textContent"); print('Marco ritira:',msg)
    assert 'già tirato' in msg and len([r for r in col(A,'rolls') if r.get('ini')])==n0
    ent={e['base']:e for e in col(A,'combatGm')[0]['entries']}; assert ent['Marco il Nano']['ini']==r1[0]['total']
    # il Master scrive a mano: un nuovo tiro non lo cambia più
    inp=A.locator('#cbWin .cbRow:has-text("Marco il Nano") .cbIni'); inp.fill('30'); inp.dispatch_event('change'); A.wait_for_timeout(800)
    ent={e['base']:e for e in col(A,'combatGm')[0]['entries']}
    print('dopo il valore del Master:',ent['Marco il Nano']['ini'],ent['Marco il Nano'].get('manual'))
    assert ent['Marco il Nano']['ini']==30
    pub=col(A,'combat')[0]; print('ordine pubblico:',[(e['name'],e['ini']) for e in pub['entries']])
    A.screenshot(path=OUT+'ini_gm.png'); C.screenshot(path=OUT+'ini_anna.png')
    print('errori',errs); b.close()
