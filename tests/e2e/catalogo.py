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
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300)
    B.wait_for_timeout(1200)
    print('btn B:',B.is_visible('#shBtn'),'btn A:',A.is_visible('#shBtn'))
    B.click('#shBtn'); B.wait_for_timeout(1000)
    def fillk(pg,k,v):
        el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
    def selk(pg,k,v): pg.select_option('#shWin [data-k="%s"]'%k, v); pg.wait_for_timeout(150)
    fillk(B,'nome','KumBa Turdumeo'); fillk(B,'specie','Goliath'); fillk(B,'classes.0.n','Chierico')
    print('avviso TS:',B.inner_text('#toast')); assert 'segnati dalla classe' in B.inner_text('#toast')
    fillk(B,'classes.0.lv','7')
    for k,v in [('for',10),('des',14),('cos',16),('int',8),('sag',18),('car',8)]: fillk(B,'ab.'+k,v)
    def sheet(): return col(B,'sheets')[0]
    # TS dati dalla classe: segnati con il nome della classe; il primo clic avvisa, il secondo toglie
    print('segno classe:',B.inner_text('#shWin .shFrom >> nth=0')); assert B.locator('#shWin .shFrom').count()==2
    B.click('#shWin [data-sv="sag"]'); B.wait_for_timeout(1200); assert sheet()['sv'].get('sag') is True, 'tolta al primo clic'
    print('avviso:',B.inner_text('#toast'))
    B.click('#shWin [data-sv="sag"]'); B.wait_for_timeout(1200); assert sheet()['sv'].get('sag') is False
    B.click('#shWin [data-sv="sag"]'); B.wait_for_timeout(1200); assert sheet()['sv'].get('sag') is True
    # carica che segue il modificatore di Saggezza
    B.click('#shWin [data-add="res"]'); B.wait_for_timeout(200)
    ri=B.evaluate("Math.max(...[...document.querySelectorAll('#shWin [data-k$=\".mx\"]')].map(e=>+e.dataset.k.split('.')[1]))")
    fillk(B,'res.%d.n'%ri,'Bagliore di interdizione'); selk(B,'res.%d.mx'%ri,'mod:sag')
    band=B.inner_text('#shWin .shBand').replace('\n',' '); assert '= 4' in band, band
    fillk(B,'ab.sag',20); band=B.inner_text('#shWin .shBand').replace('\n',' '); assert '= 5' in band, band
    fillk(B,'ab.sag',18)
    B.click('#shWin [data-tab=spells] >> nth=0'); B.wait_for_timeout(300)
    # catalogo: si apre in Modifica, filtro di partenza = classe della scheda
    B.click('#shCatBtn'); B.wait_for_timeout(1200)
    cl=B.evaluate("document.querySelector('#shWin .shCatCl').value"); print('classe filtro:',cl); assert cl=='chierico', cl
    B.fill('#shWin .shCatQ','palla di'); B.wait_for_timeout(300)
    nomi=B.evaluate("[...document.querySelectorAll('#shWin .shCatList b')].map(e=>e.textContent)"); print('palla di (chierico):',nomi); assert nomi==[], nomi
    assert B.evaluate("document.activeElement.classList.contains('shCatQ')"), 'fuoco perso sulla ricerca'
    B.select_option('#shWin .shCatCl',''); B.wait_for_timeout(300)
    # senza ricerca la lista è intera (prima si fermava ai primi 40, alla «C»)
    B.fill('#shWin .shCatQ',''); B.wait_for_timeout(300)
    n=B.locator('#shWin .shCatList li').count(); tot=B.evaluate("fetch('/data/incantesimi_it.json').then(r=>r.json()).then(d=>d.incantesimi.length)"); print('catalogo intero:',n,'/',tot); assert n==tot and n>300, n
    ult=B.evaluate("[...document.querySelectorAll('#shWin .shCatList b')].pop().textContent"); print('ultimo:',ult); assert ult[0] in 'TUVZ', ult
    B.fill('#shWin .shCatQ','palla di'); B.wait_for_timeout(300)
    nomi=B.evaluate("[...document.querySelectorAll('#shWin .shCatList b')].map(e=>e.textContent)"); print('palla di (tutte):',nomi); assert 'Palla di fuoco' in nomi, nomi
    B.click('#shWin [data-catadd="Palla di fuoco"]'); B.wait_for_timeout(300)
    B.fill('#shWin .shCatQ','cura ferite'); B.select_option('#shWin .shCatLv','1'); B.wait_for_timeout(300)
    B.click('#shWin [data-catadd="Cura ferite"]'); B.wait_for_timeout(300)
    B.fill('#shWin .shCatQ','scudo'); B.select_option('#shWin .shCatLv',''); B.wait_for_timeout(300)
    B.click('#shWin [data-catadd="Scudo"]'); B.wait_for_timeout(300)
    B.fill('#shWin .shCatQ','fiamma sacra'); B.wait_for_timeout(300)
    B.click('#shWin [data-catadd="Fiamma sacra"]'); B.wait_for_timeout(300)
    print('già nella scheda:',B.inner_text('#shWin [data-catadd="Fiamma sacra"]')); assert B.is_disabled('#shWin [data-catadd="Fiamma sacra"]')
    print('fonte:',B.inner_text('#shWin .shCatFonte')[:60]); assert 'Creative Commons' in B.inner_text('#shWin .shCatFonte')
    B.screenshot(path=OUT+'catalogo.png')
    B.wait_for_timeout(1200)
    sh=[v for v in col(B,'sheets')][0]['spell']['list']
    by={x['n']:x for x in sh}; print('nella scheda:',[(x['n'],x['lv'],x['t'],x.get('kind'),x.get('f'),x.get('up'),x.get('heal'),x.get('scale')) for x in sh])
    pf=by['Palla di fuoco']; assert (pf['lv'],pf['kind'],pf['sab'],pf['f'],pf['up'],pf['prep'])==(3,'save','des','8d6','1d6',True), pf
    cf=by['Cura ferite']; assert cf['heal'] and cf['addMod'] and cf['f']=='2d8', cf
    assert by['Scudo']['t']=='1 reazione' and by['Scudo']['d'].startswith('Si lancia'), by['Scudo']
    assert by['Fiamma sacra']['lv']==0 and by['Fiamma sacra']['scale'], by['Fiamma sacra']
    # in Gioca: card con componenti e durata, danni al livello giusto
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    txt=B.inner_text('#shWin .shBody'); print('gioca:',txt.replace('\n',' | ')[:500])
    i=[x['n'] for x in sh].index('Palla di fuoco')
    print('danni palla:',B.inner_text('#shWin [data-roll^="spell:%d:"]'%i))
    assert B.locator('#shWin .shSpInfo:has-text("Durata: istantanea")').count()>=1
    # lancio gratuito: Scudo una volta per riposo lungo senza slot
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300)
    si=[x['n'] for x in sh].index('Scudo'); selk(B,'spell.list.%d.free'%si,'long')
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    slots=lambda: B.inner_text('#shWin .shSlotsRow').replace('\n',' ')
    s0=slots(); B.locator('#shWin [data-cast="%d"]'%si).dispatch_event('click'); B.wait_for_timeout(500)
    print('Scudo gratis:',B.inner_text('#toast'),'|',slots()); assert '(gratis)' in B.inner_text('#toast') and slots()==s0
    B.locator('#shWin [data-cast="%d"]'%si).dispatch_event('click'); B.wait_for_timeout(500)
    print('Scudo di nuovo:',B.inner_text('#toast'),'|',slots()); assert 'slot di 1°' in B.inner_text('#toast') and slots()!=s0
    B.click('#shWin [data-tab=main] >> nth=0'); B.wait_for_timeout(300)
    band=B.inner_text('#shWin .shBand').replace('\n',' ').upper(); print('banda in gioco:',band[:120]); assert 'BAGLIORE DI INTERDIZIONE 4/4' in band, band
    B.click('#shLong'); B.click('#shLong'); B.wait_for_timeout(1200)
    assert not sheet()['spell']['list'][si].get('fu'), 'lancio gratuito non tornato col riposo lungo'
    # catalogo: Preghiera di guarigione cura 2d8
    import json as _j; cat={x['n']:x for x in _j.load(open(os.path.join(ROOT,'public','data','incantesimi_it.json'),encoding='utf-8'))['incantesimi']}
    assert cat['Preghiera di guarigione'].get('heal') and cat['Preghiera di guarigione'].get('f')=='2d8'
    print('errori',errs); b.close()
