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
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()


    import base64, struct, math
    # file WAV di 3 s (8 kHz, 8 bit) da caricare come brano
    n=8000*3; data=bytes(int(128+60*math.sin(2*math.pi*440*i/8000)) for i in range(n))
    wav=b'RIFF'+struct.pack('<I',36+n)+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,8000,8000,1,8)+b'data'+struct.pack('<I',n)+data
    open('/tmp/locanda.wav','wb').write(wav)
    # ---- schede con le icone: nome solo su quella aperta
    lab=lambda pg: pg.evaluate("[...document.querySelectorAll('#tabs .tab')].filter(t=>!t.hidden).map(t=>[t.querySelector('.ti').textContent, getComputedStyle(t.querySelector('.tl')).display!=='none'])")
    print('schede Master:',lab(A)); print('schede giocatore:',lab(B))
    assert len(lab(A))==8 and len(lab(B))==4 and sum(1 for _,v in lab(A) if v)==1
    # ---- MUSICA: il Master carica un brano (nome e tipo) e lo sceglie dal menu; il giocatore lo sente nello stesso punto
    A.click('.tab[data-pane=pMusic]'); A.wait_for_timeout(200)
    print('menu musica:',A.inner_text('#muSelM'),'| ambiente:',A.inner_text('#muSelA')); assert 'Nessuna musica' in A.inner_text('#muSelM')
    A.click('#muMan summary'); A.set_input_files('#muFile','/tmp/locanda.wav'); A.wait_for_timeout(200)
    print('nome proposto:',A.input_value('#muUpName')); assert A.input_value('#muUpName')=='locanda'
    A.fill('#muUpName','La locanda del Drago'); A.click('#muUpOk'); A.wait_for_timeout(1200)
    A.set_input_files('#muFile','/tmp/locanda.wav'); A.fill('#muUpName','Pioggia'); A.select_option('#muUpCat','a'); A.click('#muUpOk'); A.wait_for_timeout(1200)
    lib=col(A,'music'); print('libreria:',sorted((m['name'],m['cat']) for m in lib)); assert sorted((m['name'],m['cat']) for m in lib)==[('La locanda del Drago','m'),('Pioggia','a')]
    print('menu musica:',A.inner_text('#muSelM'),'| ambiente:',A.inner_text('#muSelA')); assert A.inner_text('#muSelM').strip()=='La locanda del Drago' and A.inner_text('#muSelA').strip()=='Pioggia'
    A.click('#muPlayM'); A.wait_for_timeout(800)
    now=[d for d in col(A,'audio')][0]; print('ora suona:',now['music']['name']); assert now['music']['name']=='La locanda del Drago' and not now['music']['paused']
    assert A.inner_text('#muPlayM')=='⏸'
    B.wait_for_timeout(800)
    if B.is_visible('#audioUnlock'): print('giocatore: chiede di attivare l\'audio'); B.click('#audioUnlock'); B.wait_for_timeout(800)
    st=B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState())"); print('giocatore suona:',st); assert st['m'] and not st['m']['paused'] and st['m']['t']>0
    # volume personale
    B.click('#audioBtn'); B.wait_for_timeout(150); assert B.is_visible('#audioPop')
    print('popup:',B.inner_text('#apNow').replace('\n',' | ')); assert 'locanda' in B.inner_text('#apNow').lower()
    B.evaluate("(()=>{const r=document.getElementById('volM');r.value=20;r.dispatchEvent(new Event('input'))})()"); B.wait_for_timeout(1700)
    v=B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)"); print('volume musica al 20%:',round(v,2)); assert abs(v-.2)<.03
    B.check('#volMute'); B.wait_for_timeout(100); assert B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)")==0; B.uncheck('#volMute')
    B.mouse.click(600,700); B.wait_for_timeout(100)
    # pausa e ripresa con lo stesso pulsante
    A.click('#muPlayM'); A.wait_for_timeout(800)
    st=B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState())"); print('in pausa:',st['m']['paused']); assert st['m']['paused'] and A.inner_text('#muPlayM')=='▶'
    A.click('#muPlayM'); A.wait_for_timeout(800)
    assert not B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.paused)")
    # ambiente sul secondo canale
    A.click('#muPlayA'); A.wait_for_timeout(800)
    st=B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState())"); print('ambiente:',st['a']); assert st['a'] and st['m'] and not st['m']['paused']
    # musica legata alla scena: si collega quella che suona, la scena nuova va in onda e riparte
    A.click('.tab[data-pane=pMap]'); A.fill('#newSceneName','Grotta'); A.click('#addSceneBtn'); A.wait_for_timeout(1500)
    A.click('.tab[data-pane=pMusic]'); A.wait_for_timeout(200)
    A.click('#muScSet'); A.wait_for_timeout(600)
    sc=[s for s in col(A,'scenes') if s.get('name')=='Grotta'][0]; print('scena Grotta:',sc.get('audio'),'|',A.inner_text('#muScTxt')); assert sc['audio']['music'] and sc['audio']['amb'] and 'Pioggia' in A.inner_text('#muScTxt')
    A.click('#muStopM'); A.click('#muStopA'); A.wait_for_timeout(600); n0=[d for d in col(A,'audio')][0]; assert not n0.get('music') and not n0.get('amb')
    A.click('#showBtn'); A.wait_for_timeout(1200)
    now=[d for d in col(A,'audio')][0]; print('in onda la Grotta: musica',now['music']['name'],'| ambiente',now['amb']['name']); assert now['music']['name']=='La locanda del Drago' and now['amb']['name']=='Pioggia'
    # rinominare e cambiare tipo dalla gestione dei brani
    row=A.locator('#muList .muRow').filter(has=A.locator('input[value="Pioggia"]'))
    row.locator('.muName').fill('Pioggia battente'); row.locator('.muName').press('Enter'); A.wait_for_timeout(600)
    assert 'Pioggia battente' in [m['name'] for m in col(A,'music')]
    # ---- DIARIO: sessioni con titolo, tutti scrivono in tempo reale
    A.click('.tab[data-pane=pDiary]'); B.click('.tab[data-pane=pDiary]'); A.wait_for_timeout(200)
    assert 'Nessuna sessione' in A.inner_text('#dyList')
    B.click('#dyNew'); B.fill('#dyNewTitle','Le miniere di Phandelver'); B.press('#dyNewTitle','Enter'); B.wait_for_timeout(800)
    print('sessioni (Master):',A.evaluate("[...document.querySelectorAll('#dySel option')].map(o=>o.textContent)")); assert 'Le miniere di Phandelver' in A.inner_text('#dySel')
    B.fill('#dyText','# Arrivo a Phandalin\nIl gruppo arriva in **città** al tramonto.\n- incontra Sildar\n- trova la locanda'); B.press('#dyText','Enter'); B.wait_for_timeout(700)
    A.fill('#dyText','Il Master aggiunge: *piove a dirotto*.'); A.press('#dyText','Enter'); A.wait_for_timeout(700)
    rowsB=B.evaluate("[...document.querySelectorAll('#dyList .dyE')].map(e=>e.querySelector('.dyWho').textContent.split('·')[0].trim()+': '+e.querySelector('.dyTx').innerHTML)")
    print('diario visto da Marco:'); [print('   ',r) for r in rowsB]
    assert len(rowsB)==2 and '<h4>Arrivo a Phandalin</h4>' in rowsB[0] and '<b>città</b>' in rowsB[0] and '<li>incontra Sildar</li>' in rowsB[0] and '<i>piove a dirotto</i>' in rowsB[1]
    # Marco non può correggere la riga del Master, il Master sì quella di Marco
    print('Marco: matita sulla riga del Master?',B.locator('#dyList .dyE').nth(1).locator('[data-act=edit]').count()); assert B.locator('#dyList .dyE').nth(1).locator('[data-act=edit]').count()==0
    A.locator('#dyList .dyE').first.hover(); A.locator('#dyList .dyE').first.locator('[data-act=edit]').click(); A.wait_for_timeout(200)
    A.fill('#dyList .dyEd','# Arrivo a Phandalin\nIl gruppo arriva al tramonto.'); A.click('#dyList [data-act=save]'); A.wait_for_timeout(700)
    t=B.inner_text('#dyList .dyE >> nth=0'); print('dopo la correzione del Master:',t.replace('\n',' | ')); assert 'modificato' in t and 'città' not in t
    # seconda sessione e archivio
    A.click('#dyNew'); A.fill('#dyNewTitle','Il castello Cragmaw'); A.click('#dyNewOk'); A.wait_for_timeout(800)
    print('sessioni:',A.evaluate("[...document.querySelectorAll('#dySel option')].map(o=>o.textContent.split(' · ')[0])")); assert A.locator('#dySel option').count()==2 and 'vuota' in A.inner_text('#dyList')
    first=[s['_id'] for s in col(A,'diary') if s.get('title')=='Le miniere di Phandelver'][0]
    A.select_option('#dySel',first); A.wait_for_timeout(500); assert A.locator('#dyList .dyE').count()==2
    # il Master elimina una sessione (con le sue righe)
    A.click('#dyDel'); A.click('#dyDel'); A.wait_for_timeout(900)
    left=[s.get('title') for s in col(A,'diary')]; print('dopo l\'eliminazione:',left); assert left==['Il castello Cragmaw']
    print('errori',errs); assert not errs; b.close()
