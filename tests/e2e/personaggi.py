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
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def fillk(pg,k,v):
        el=pg.locator('#shWin [data-k="%s"]'%k); el.fill(str(v)); el.dispatch_event('change'); pg.wait_for_timeout(150)
    # --- I miei personaggi (pagina iniziale) ---
    B.goto('http://localhost:8123/#/'); B.wait_for_timeout(900)
    print('lista vuota:',B.inner_text('#charList')[:60])
    B.fill('#newCharName','KumBa'); B.click('#newCharForm button'); B.wait_for_timeout(1500)
    print('pagina:',B.url.split('/')[-1][:24]); assert 'personaggio.html?c=' in B.url
    B.wait_for_timeout(800); assert B.is_visible('#crWin'), 'il personaggio nuovo parte dalla creazione guidata'
    B.click('#crWin [data-x]'); B.wait_for_timeout(300)
    assert B.locator('#shWin.solo').count()==1 and B.locator('#shWin [data-mode]').count()==0
    fillk(B,'classes.0.n','Chierico'); fillk(B,'classes.0.lv','7'); fillk(B,'ab.cos',16); fillk(B,'specie','Goliath'); B.wait_for_timeout(1200)
    ch=col(B,'chars'); print('personaggio:',[(c['nome'],c['classes'][0]['n'],c['owner'],c['table']) for c in ch]); assert len(ch)==1 and ch[0]['classes'][0]['n']=='Chierico'
    # immagine: ritratto e ritaglio per la pedina
    B.set_input_files('#pgFile', os.path.join(os.path.dirname(os.path.abspath(__file__)),'mappa_prova.jpg')); B.wait_for_timeout(1200)
    assert B.is_visible('#cropBox'); B.click('#cropOk'); B.wait_for_timeout(1800)
    ch=col(B,'chars')[0]; print('immagini:',bool(ch.get('img')),bool(ch.get('tokImg')),ch.get('imgPath','')[:30]); assert ch.get('img') and ch.get('tokImg') and ch['imgPath'].startswith('users/')
    assert ch['classes'][0]['n']=='Chierico'
    B.evaluate('window.scrollTo(0,0)'); B.wait_for_timeout(200); B.screenshot(path=OUT+'personaggio.png')
    B.click('text=← I miei personaggi'); B.wait_for_timeout(900)
    lst=B.inner_text('#charList'); print('lista:',lst.replace('\n',' ')[:80]); assert 'KumBa' in lst and 'Chierico 7' in lst
    B.click('#charList [data-dup]'); B.wait_for_timeout(900); assert len(col(B,'chars'))==2
    B.locator('#charList [data-del]').nth(1).click(); B.locator('#charList [data-del]').nth(1).click(); B.wait_for_timeout(900); assert len(col(B,'chars'))==1
    B.screenshot(path=OUT+'personaggi_lista.png')
    # --- al tavolo: Porta al tavolo ---
    B.click('#tableList .item'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1500)
    B.click('[data-pane=pTok]'); B.wait_for_timeout(500)
    assert B.locator('#tlist .charItem').count()==1, B.inner_text('#tlist')
    B.click('#tlist .charItem button'); B.wait_for_timeout(1500)
    tok=[t for t in col(B,'tokenPriv') if t.get('char')]; print('pedina collegata:',[(t['_id'][:6],t['char']['c'][:6],t['hp']) for t in tok]); assert len(tok)==1 and tok[0]['maxHp']==59
    pub=[t for t in col(B,'tokens') if t['_id']==tok[0]['_id']][0]; assert pub['name']=='KumBa' and pub.get('img'), pub.get('name')
    assert col(B,'chars')[0]['table'], 'tavolo non segnato'
    assert B.locator('#tlist .charItem').count()==0
    # la scheda al tavolo è quella dell'account
    B.click('#shBtn'); B.wait_for_timeout(1200)
    print('scheda al tavolo:',B.inner_text('#shWin .shBody')[:80].replace('\n',' ')); assert 'Chierico' in B.inner_text('#shWin .shBody')
    B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(300); fillk(B,'bg','Sapiente'); B.wait_for_timeout(1200)
    assert col(B,'chars')[0]['bg']=='Sapiente' and not col(B,'sheets'), 'scheda non nell\'account'
    B.click('#shWin #shX'); B.wait_for_timeout(300)
    # --- Salva nei miei personaggi (pedina creata a mano) ---
    B.click('[data-pane=pTok]'); B.wait_for_timeout(300); B.click('#addMine'); B.wait_for_timeout(1200)
    mine=[t for t in col(B,'tokenPriv') if t.get('owner') and not t.get('char')]; assert len(mine)==1
    B.click('#shBtn'); B.wait_for_timeout(1000)
    fillk(B,'nome','Brakkar'); fillk(B,'classes.0.n','Barbaro'); B.wait_for_timeout(1000)
    assert B.locator('#shToAcc').count()==1
    B.click('#shToAcc'); B.wait_for_timeout(2000)
    ch=col(B,'chars'); print('personaggi:',sorted(c['nome'] for c in ch)); assert sorted(c['nome'] for c in ch)==['Brakkar','KumBa']
    linked=[t for t in col(B,'tokenPriv') if t.get('char')]; assert len(linked)==2
    assert not col(B,'sheets'), col(B,'sheets')
    print('scheda riaperta:',B.inner_text('#shWin .shBody')[:60].replace('\n',' ')); assert 'Brakkar' in B.inner_text('#shWin')
    assert B.locator('#shToAcc').count()==0
    print('errori',errs); b.close()
