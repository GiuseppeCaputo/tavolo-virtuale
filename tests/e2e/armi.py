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
    def sheet(): return col(B,'sheets')[0]
    fillk(B,'nome','Brakkar'); fillk(B,'classes.0.n','Barbaro'); fillk(B,'classes.0.lv','7')
    for k,v in [('for',10),('des',14),('cos',16),('int',8),('sag',12),('car',8)]: fillk(B,'ab.'+k,v)
    # catalogo delle armi
    B.click('#shWCatBtn'); B.wait_for_timeout(1200)
    n=B.locator('#shWin .shCatList li').count(); print('armi nel catalogo:',n); assert n==38, n
    B.select_option('#shWin .shWCatF','guerra'); B.wait_for_timeout(200)
    B.fill('#shWin .shWCatQ','ascia bip'); B.wait_for_timeout(300)
    assert B.evaluate("document.activeElement.classList.contains('shWCatQ')"), 'fuoco perso'
    B.click('#shWin [data-wadd="Ascia bipenne"]'); B.wait_for_timeout(300)
    for nome in ['Spada lunga','Stocco']:
        B.fill('#shWin .shWCatQ',nome); B.wait_for_timeout(250); B.click('#shWin [data-wadd="%s"]'%nome); B.wait_for_timeout(250)
    B.select_option('#shWin .shWCatF','distanza'); B.fill('#shWin .shWCatQ','balestra leg'); B.wait_for_timeout(250); B.click('#shWin [data-wadd="Balestra leggera"]'); B.wait_for_timeout(250)
    print('fonte:',B.inner_text('#shWin .shCatFonte')[:40]); assert 'Creative Commons' in B.inner_text('#shWin .shCatFonte')
    B.locator('#shWin .shCat').screenshot(path=OUT+'armi.png')
    # armatura dal catalogo
    B.select_option('#shWin .shArmSel','Corazza a scaglie'); B.wait_for_timeout(1200)
    ac=sheet()['ac']; print('armatura:',ac); assert (ac['mode'],ac['base'],ac['maxDex'],ac['arm'],ac['furt'])==('medium',14,2,'Corazza a scaglie',True), ac
    atk={w['n']:w for w in sheet()['atk']}; print('attacchi:',[(w['n'],w['ab'],w['dmg'],w['dmg2'],w['type'],w['mast']) for w in atk.values()])
    a=atk['Ascia bipenne']; assert (a['ab'],a['dmg'],a['type'],a['mast'],a['note'])==('for','1d12','taglienti','Doppio fendente','Due mani, pesante'), a
    assert atk['Spada lunga']['dmg2']=='1d10' and atk['Stocco']['ab']=='acc' and atk['Balestra leggera']['ab']=='des'
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(500)
    ca=B.inner_text('#shWin .shVitals .shStat >> nth=1').replace('\n',' '); print('CA:',ca); assert '16' in ca and 'Corazza a scaglie' in ca, ca
    furt=B.inner_text('#shWin [data-roll="sk:furtivita"]'); print('Furtività:',furt.replace('\n',' ')); assert 'SVA' in furt
    txt=B.inner_text('#shWin .shWeap >> nth=0').replace('\n',' '); print('ascia:',txt); assert 'Doppio fendente' in txt and 'secondo attacco' in txt
    B.locator('#shWin [data-roll="sk:furtivita"]').dispatch_event('click'); B.wait_for_timeout(1500)
    log=B.inner_text('#shWin .shLog') if B.locator('#shWin .shLog').count() else B.inner_text('#shWin')
    assert 'Furtività (armatura)' in log, log[:300]
    # armatura pesante senza la Forza richiesta
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300)
    B.select_option('#shWin .shArmSel','Armatura a piastre'); B.wait_for_timeout(400)
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    ca=B.inner_text('#shWin .shVitals .shStat >> nth=1').replace('\n',' '); print('CA piastre:',ca); assert '18' in ca and 'Forza 15 richiesta' in ca, ca
    # valori a mano: l'armatura del catalogo si dimentica
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300); fillk(B,'ac.base',17); B.wait_for_timeout(1200)
    assert 'arm' not in sheet()['ac'], sheet()['ac']
    # zaino: armi e armature messe anche nello zaino (casella attiva di base), catalogo, dotazioni, peso
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300)
    inv={x['n']:x for x in sheet()['inv']['items']}; print('zaino:',[(x['n'],x['q'],x['w']) for x in inv.values()])
    assert inv['Ascia bipenne']['w']==3.5 and inv['Corazza a scaglie']['w']==22.5 and inv['Armatura a piastre']['w']==32.5, inv
    B.click('#shICatBtn'); B.wait_for_timeout(500)
    B.select_option('#shWin .shICatF','dotazioni'); B.wait_for_timeout(200)
    B.click('#shWin [data-iadd="Dotazione da esploratore"]'); B.wait_for_timeout(300)
    B.select_option('#shWin .shICatF',''); B.fill('#shWin .shICatQ','torcia'); B.wait_for_timeout(300)
    assert B.evaluate("document.activeElement.classList.contains('shICatQ')"), 'fuoco perso'
    B.click('#shWin [data-iadd="Torcia"]'); B.wait_for_timeout(300)
    B.locator('#shWin .shCat:has(.shICatQ)').screenshot(path=OUT+'zaino_cat.png')
    fillk(B,'inv.coins.mo',100); B.wait_for_timeout(1200)
    items=sheet()['inv']['items']; tor=[(x['q'],x.get('g')) for x in items if x['n']=='Torcia']; print('torce:',tor)
    assert sorted(tor)==[(1,''),(10,'Dotazione da esploratore')], tor
    assert any(x['n']=='Zaino' and x['w']==2.5 and x['g']=='Dotazione da esploratore' for x in items)
    grp=B.inner_text('#shWin details.shInvGrp > summary').replace('\n',' '); print('gruppo:',grp); assert 'Dotazione da esploratore' in grp and '8 oggetti' in grp and '27,5 kg' in grp, grp
    peso=B.inner_text('#shWin .shWeightTop').replace('\n',' '); print('peso:',peso); assert '92,5 / 75 kg' in peso, peso
    B.check('#shWin [data-k="inv.noCoins"]'); B.wait_for_timeout(300); B.check('#shWin [data-k="inv.big"]'); B.wait_for_timeout(300)
    peso=B.inner_text('#shWin .shWeightTop').replace('\n',' '); print('senza monete, taglia in più:',peso); assert '91,5 / 150 kg' in peso, peso
    # casella tolta: l'arma va solo negli attacchi
    B.uncheck('#shWin .shToBag >> nth=0'); B.wait_for_timeout(100)
    B.fill('#shWin .shWCatQ','pugnale'); B.select_option('#shWin .shWCatF',''); B.wait_for_timeout(300); B.click('#shWin [data-wadd="Pugnale"]'); B.wait_for_timeout(1200)
    assert not any(x['n']=='Pugnale' for x in sheet()['inv']['items']) and any(w['n']=='Pugnale' for w in sheet()['atk'])
    fillk(B,'inv.items.0.w','4.25'); B.wait_for_timeout(1200); assert sheet()['inv']['items'][0]['w']==4.25
    B.click('#shWin details.shInvGrp > summary'); B.wait_for_timeout(200)
    B.locator('#shWin details.shInvGrp').scroll_into_view_if_needed(); B.screenshot(path=OUT+'zaino.png')
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(300); B.locator('#shWin details.shInvGrp').scroll_into_view_if_needed(); B.screenshot(path=OUT+'zaino_gioca.png')
    assert B.evaluate("document.querySelector('#shWin details.shInvGrp').open"), 'gruppo richiuso'
    assert 'Note di campagna' not in B.inner_text('#shWin .shBody')
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300)
    # oggetti magici e strumenti musicali dal catalogo
    B.fill('#shWin .shICatQ',''); B.select_option('#shWin .shICatF','magici'); B.wait_for_timeout(1500)
    n_mag=B.locator('#shWin [data-madd]').count(); print('oggetti magici mostrati:',n_mag); assert n_mag>60, 'tutti, non più solo i primi 60'
    B.locator('#shWin .shCatD >> nth=0').click(); B.wait_for_timeout(200); B.locator('#shWin .shCat:has(.shICatQ)').screenshot(path=OUT+'zaino_magici.png')
    B.fill('#shWin .shICatQ','anello di protezione'); B.wait_for_timeout(400); B.click('#shWin [data-madd="Anello di protezione"]'); B.wait_for_timeout(300)
    B.select_option('#shWin .shICatF',''); B.fill('#shWin .shICatQ','liuto'); B.wait_for_timeout(400); B.click('#shWin [data-iadd="Liuto"]'); B.wait_for_timeout(1200)
    it=[x for x in sheet()['inv']['items'] if x['n']=='Anello di protezione'][0]; print('anello:',{k:it[k] for k in ('rar','cat','note','mag')})
    assert it['rar']=='raro' and it['mag']==1 and it['cat']=='anello' and 'Classe Armatura' in it['d'] and it['note']=='Richiede sintonia'
    assert any(x['n']=='Liuto' and x['w']==1 for x in sheet()['inv']['items'])
    # cornice della rarità: anello raro (blu); il liuto diventa leggendario dal menu Rarità
    assert B.locator('#shWin .shInvImg.r-ra').count()==1
    i_li=[x['n'] for x in sheet()['inv']['items']].index('Liuto')
    B.select_option('#shWin [data-k="inv.items.%d.rar"]'%i_li,'leggendario'); B.wait_for_timeout(900)
    assert sheet()['inv']['items'][i_li]['rar']=='leggendario' and B.locator('#shWin .shInvImg.r-le').count()==1
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(300)
    i_an=[x['n'] for x in sheet()['inv']['items']].index('Anello di protezione')
    B.click('#shWin [data-info="%d"]'%i_an); B.wait_for_timeout(300)
    assert '+1 alla Classe' in B.inner_text('#shWin .shItemD'), 'descrizione'
    assert 'anello_m.webp' in B.get_attribute('#shWin .shItem:has-text("Anello di protezione") img','src')
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300)
    # padronanze delle vecchie schede: nomi ufficiali
    print('campi mast:',B.evaluate("[...document.querySelectorAll('#shWin [data-k$=\".mast\"]')].map(e=>e.dataset.k+'='+e.value)"))
    fillk(B,'atk.0.mast','Ribaltare'); B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    txt=B.inner_text('#shWin .shWeap >> nth=0').replace('\n',' '); print('vecchio nome:',txt); assert 'Rovesciamento' in txt and 'prono' in txt
    print('errori',errs); b.close()
