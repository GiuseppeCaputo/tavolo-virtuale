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

    pass
    def rmenu(pg,name): pg.click('#tokens .token:has-text("%s")'%name, button='right'); pg.wait_for_timeout(300)
    B.wait_for_timeout(1200)
    print('btn B:',B.is_visible('#shBtn'),'btn A:',A.is_visible('#shBtn'))
    def sheet(): return [v for v in col(B,'sheets')][0]
    def fillk(pg,k,v):
        el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
    assert A.is_hidden('#plancia'), 'il Master non vede la plancia'
    B.click('[data-pane=pTok]'); B.wait_for_timeout(300); B.click('#addMine'); B.wait_for_timeout(1200)
    assert B.is_visible('#plancia .plStrip'); print('striscia senza scheda:',B.inner_text('#plancia').replace('\n',' '))
    B.click('#shBtn'); B.wait_for_timeout(900)
    fillk(B,'nome','Brakkar'); fillk(B,'classes.0.n','Barbaro'); fillk(B,'classes.0.lv','7')
    for k,v in [('for',18),('des',14),('cos',16)]: fillk(B,'ab.'+k,v)
    B.click('#shWCatBtn'); B.wait_for_timeout(1000); B.fill('#shWin .shWCatQ','tridente'); B.wait_for_timeout(250); B.click('#shWin [data-wadd="Tridente"]'); B.wait_for_timeout(300)
    B.select_option('#shWin .shArmSel','Giaco di maglia'); B.wait_for_timeout(500)
    B.click('#shICatBtn'); B.wait_for_timeout(500); B.fill('#shWin .shICatQ','pozione di guar'); B.wait_for_timeout(300); B.click('#shWin [data-iadd="Pozione di guarigione"]'); B.click('#shWin [data-iadd="Pozione di guarigione"]'); B.wait_for_timeout(300)
    B.fill('#shWin .shICatQ',''); B.select_option('#shWin .shICatF','dotazioni'); B.wait_for_timeout(300); B.click('#shWin [data-iadd="Dotazione da esploratore"]'); B.wait_for_timeout(1500)
    B.click('#shWin #shX'); B.wait_for_timeout(500)
    st=B.inner_text('#plancia .plStrip').replace('\n',' '); print('striscia:',st); assert 'Brakkar' in st and 'CA' in st and 'liv. 7' in st and 'Ira' in st
    B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(400)
    assert B.locator('#plancia .plFig').count()==1 and B.locator('#plancia .plSlot').count()==13
    w=B.inner_text('#plancia .plWs').replace('\n',' '); print('mischia/distanza:',w); assert w.count('Tridente')==2 and 'Colpire +7' in w
    print('celle zaino:',B.locator('#plancia .plCell:not(.empty)').count()); assert B.locator('#plancia .plCell:not(.empty)').count()==11
    assert B.locator('#plancia .plCell.eq').count()>=2, 'giaco e tridente evidenziati'
    B.locator('#plancia .plWs [data-act="roll:atk:0"]').first.click(); B.wait_for_timeout(1500)
    print('tiri:',[r.get('label') for r in col(B,'rolls')][:3]); assert any('Tridente: colpire' in (r.get('label') or '') for r in col(B,'rolls'))
    # barra rapida: Ira (carica) usata
    B.click('#plancia [data-act="fav:res:0"]'); B.wait_for_timeout(1000); assert sheet()['res'][0]['u']==1, sheet()['res'][0]
    # zaino: pozione usata
    i=[x['n'] for x in sheet()['inv']['items']].index('Pozione di guarigione')
    B.click('#plancia [data-act="item:%d"]'%i); B.wait_for_timeout(200); assert B.locator('#plancia .plCtx').count()==0, 'clic sinistro: niente menu'
    B.click('#plancia [data-act="item:%d"]'%i, button='right'); B.wait_for_timeout(300); assert B.locator('#plancia .plCtx').count()==1
    B.locator('#plancia').screenshot(path=OUT+'plancia_ctx.png'); B.click('#plancia .plCtx [data-act="use:%d"]'%i); B.wait_for_timeout(1500)
    assert sheet()['inv']['items'][i]['q']==1, sheet()['inv']['items'][i]
    # menu: metti in una casella
    k=[x['n'] for x in sheet()['inv']['items']].index('Zaino')
    B.click('#plancia [data-act="item:%d"]'%k, button='right'); B.wait_for_timeout(200); B.click('#plancia .plCtx [data-act=ctxSlots]'); B.wait_for_timeout(200)
    B.click('#plancia .plCtx [data-act="eq:mantello:%d"]'%k); B.wait_for_timeout(800); assert sheet()['hud']['eq']['mantello']=='Zaino' and B.locator('#plancia .plCtx').count()==0
    B.click('#plancia [data-act="item:%d"]'%k, button='right'); B.wait_for_timeout(200); B.keyboard.press('Escape'); B.wait_for_timeout(200); assert B.locator('#plancia .plCtx').count()==0
    # PF temporanei e danni
    B.click('#plancia [data-act=thp]'); B.fill('#plancia .plThpIn','5'); B.click('#plancia [data-act=thpOk]'); B.wait_for_timeout(800)
    B.click('#plancia [data-act="hp:-1"]'); B.wait_for_timeout(1000); assert sheet()['thp']==4, sheet().get('thp')
    # casella della vetrina
    B.click('#plancia [data-act="slot:testa"]'); B.wait_for_timeout(300)
    assert B.locator('#plancia .plFig .plPop.l').count()==1, 'finestrella accanto alla casella'
    B.locator('#plancia .plFig').screenshot(path=OUT+'plancia_pop.png')
    B.locator('#plancia .plPop .plPopI:has-text("Corda")').first.click(); B.wait_for_timeout(800)
    assert sheet()['hud']['eq']['testa']=='Corda'
    # armi in basso: Mischia e Distanza sono gli attacchi, seconda mano e munizioni oggetti dello zaino
    assert B.locator('#plancia .plWbar .plSlot').count()==4 and B.locator('#plancia .plWbar .plAc').count()==1
    assert B.locator('#plancia .plSlot[data-act="slot:mischia"] img').count()==1, 'tridente in Mischia'
    B.click('#plancia [data-act="slot:mischia"]'); B.wait_for_timeout(300); assert B.locator('#plancia .plPop.b').count()==1
    B.locator('#plancia').screenshot(path=OUT+'plancia_armi.png')
    B.click('#plancia [data-act="wsel:mel:-1"]'); B.wait_for_timeout(800); assert sheet()['hud']['mel']==-1 and B.locator('#plancia .plSlot[data-act="slot:mischia"].empty').count()==1
    B.click('#plancia [data-act="slot:mischia"]'); B.wait_for_timeout(300); B.click('#plancia [data-act="wsel:mel:0"]'); B.wait_for_timeout(800); assert sheet()['hud']['mel']==0
    B.click('#plancia [data-act="slot:cintura"]'); B.wait_for_timeout(300); assert B.locator('#plancia .plPop.r').count()==1; B.click('#plancia .plPopX'); B.wait_for_timeout(200)
    # armatura svuotata a mano: resta vuota
    B.click('#plancia [data-act="slot:armatura"]'); B.wait_for_timeout(300); B.click('#plancia [data-act="eq:armatura:-1"]'); B.wait_for_timeout(800)
    assert sheet()['hud']['eq']['armatura']=='' and B.locator('#plancia .plSlot[data-act="slot:armatura"].empty').count()==1
    B.click('#plancia [data-act="slot:armatura"]'); B.wait_for_timeout(300); B.locator('#plancia .plPop .plPopI:has-text("Giaco")').first.click(); B.wait_for_timeout(800)
    assert sheet()['hud']['eq']['armatura']=='Giaco di maglia'
    # la caselle piena mostra l'immagine dentro il quadratino
    bx=B.locator('#plancia .plSlot[data-act="slot:armatura"]').bounding_box(); ib=B.locator('#plancia .plSlot[data-act="slot:armatura"] img').bounding_box()
    assert ib['x']>=bx['x'] and ib['x']+ib['width']<=bx['x']+bx['width']+1, (bx,ib)
    # immagini degli oggetti (dai modelli 3D)
    srcs=B.evaluate("[...document.querySelectorAll('#plancia .plCell img')].map(i=>i.getAttribute('src'))"); print('immagini nello zaino:',len(srcs))
    assert any('pozione_rossa' in x for x in srcs) and any('/corda.webp' in x for x in srcs), srcs
    its=sheet()['inv']['items']; assert its[i].get('cat')=='Pozione di guarigione', its[i]
    assert B.locator('#plancia .plSlot[data-act="slot:testa"] img').count()==1 and B.locator('#plancia .plSlot.empty .plPlus').count()>=6
    # barra rapida a caselle: i pallini dell'Ira sulla casella, niente riga doppia; Scheda completa in alto
    assert B.locator('#plancia .plQ[data-act="fav:res:0"] .pp .plDm').count()>0 and B.locator('#plancia .plRes').count()==0
    assert B.locator('#plancia .plStrip [data-act=sheet]').count()==1
    # immagine scelta dalla galleria
    j=[x['n'] for x in its].index('Corda')
    B.click('#plancia [data-act="item:%d"]'%j, button='right'); B.wait_for_timeout(200); B.click('#plancia .plCtx [data-act="img:%d"]'%j); B.wait_for_timeout(300)
    assert B.is_visible('.oiBox .oiGrid'); B.click('.oiBox [data-oi="k:teschio"]'); B.wait_for_timeout(900)
    assert sheet()['inv']['items'][j].get('ik')=='teschio', sheet()['inv']['items'][j]
    assert 'teschio' in B.get_attribute('#plancia [data-act="item:%d"] img'%j,'src')
    # immagine propria: file caricato e ritagliato quadrato
    B.click('#plancia [data-act="item:%d"]'%j, button='right'); B.wait_for_timeout(200); B.click('#plancia .plCtx [data-act="img:%d"]'%j); B.wait_for_timeout(300)
    B.set_input_files('.oiBox .oiFile', ROOT+'/public/modelli/oggetti/forziere.webp'); B.wait_for_timeout(700)
    assert B.is_visible('#cropBox'); B.click('#cropOk'); B.wait_for_timeout(1500)
    it=sheet()['inv']['items'][j]; print('immagine propria:',it.get('imgPath')); assert it.get('img','').startswith('data:') and '/tokens/u_' in it.get('imgPath','') and not it.get('ik'), it
    assert B.locator('.oiBox').count()==0
    B.locator('#plancia').screenshot(path=OUT+'plancia.png'); B.locator('#plancia .plFig').screenshot(path=OUT+'plancia_fig.png')
    # Personalizza: Atletica nella barra
    B.click('#plancia [data-act=pers]'); B.wait_for_timeout(300)
    B.click('#plancia [data-act="favT:sk:atletica"]'); B.wait_for_timeout(800); assert 'sk:atletica' in sheet()['hud']['fav']
    B.locator('#plancia').screenshot(path=OUT+'plancia_pers.png')
    B.click('#plancia .plPers [data-act=pers]'); B.wait_for_timeout(300)
    B.click('#plancia [data-act="fav:sk:atletica"]'); B.wait_for_timeout(1500); assert any('Atletica' in (r.get('label') or '') for r in col(B,'rolls'))
    # riposo lungo
    B.click('#plancia [data-act="rest:1"]'); B.wait_for_timeout(1200)
    assert sheet()['res'][0]['u']==0 and not sheet().get('thp')
    # scheda: miniatura dell'oggetto che cambia mentre si scrive il nome
    B.click('#shBtn'); B.wait_for_timeout(900)
    if B.locator('#shWin [data-mode=edit]').count(): B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(400)
    n0=B.locator('#shWin .shInvImg').count(); B.locator('#shWin [data-add="inv.items"]').first.click(); B.wait_for_timeout(400)
    assert B.locator('#shWin .shInvImg').count()==n0+1
    B.locator('#shWin [data-k="inv.items.%d.n"]'%n0).fill('Pugnale avvelenato'); B.wait_for_timeout(300)
    assert 'pugnale' in (B.get_attribute('#shWin .shInvImg[data-invimg="%d"] img'%n0,'src') or ''), 'anteprima'
    B.locator('#shWin .shInvImg[data-invimg="%d"]'%n0).screenshot(path=OUT+'plancia_mini.png')
    # cornici della rarità nello zaino della plancia
    rr=['non comune','raro','molto raro','leggendario','artefatto']
    sels=B.locator('#shWin select[data-k$=".rar"]:visible'); nsel=min(sels.count(),len(rr))
    for q in range(nsel): B.locator('#shWin select[data-k$=".rar"]:visible').nth(q).select_option(rr[q]); B.wait_for_timeout(300)
    B.wait_for_timeout(800); B.click('#shWin #shX'); B.wait_for_timeout(500)
    print('cornici:',nsel, B.locator('#plancia .plCell[class*=" r-"]').count()); assert B.locator('#plancia .plCell[class*=" r-"]').count()>=nsel>=2
    B.locator('#plancia .plInv').screenshot(path=OUT+'plancia_rarita.png')
    B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(300); assert B.locator('#plancia .plFig').count()==0
    B.locator('#plancia').screenshot(path=OUT+'plancia_chiusa.png')
    print('errori',errs); b.close()
