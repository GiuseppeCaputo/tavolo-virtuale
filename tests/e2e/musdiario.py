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
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e)+' || '+(e.stack or '')[:600])); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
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
    assert len(lab(A))==8 and len(lab(B))==5 and sum(1 for _,v in lab(A) if v)==1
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
    B.click('#setBtn'); B.click('.setNav [data-s=audio]'); B.wait_for_timeout(150); assert B.is_visible('#volM')
    print('popup:',B.inner_text('#apNow').replace('\n',' | ')); assert 'locanda' in B.inner_text('#apNow').lower()
    B.evaluate("(()=>{const r=document.getElementById('volM');r.value=20;r.dispatchEvent(new Event('input'))})()"); B.wait_for_timeout(1700)
    v=B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)"); print('volume musica al 20%:',round(v,2)); assert abs(v-.2)<.03
    B.check('#volMute'); B.wait_for_timeout(100); assert B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)")==0; B.uncheck('#volMute')
    B.click('#setX'); B.wait_for_timeout(100)
    # 🔊 in alto: silenzia e riattiva con un clic
    B.click('#audioBtn'); B.wait_for_timeout(100); assert B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)")==0 and B.locator('#audioBtn .ic[data-ic=muto]').count()==1
    B.click('#audioBtn'); B.wait_for_timeout(1700); assert B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.audioState().m.vol)")>0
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
    # ---- NOTE: anche il giocatore ha le sue, segrete (neanche il Master le vede)
    B.click('.tab[data-pane=pNotes]'); B.wait_for_timeout(200)
    print('giocatore, scheda Note: dispense visibili?',B.is_visible('#hoNew')); assert not B.is_visible('#hoNew') and B.is_visible('#ntNew')
    def nota(pg,title,text):
        pg.click('#ntNew'); pg.wait_for_timeout(500); pg.fill('#ntTitle',title); pg.fill('#ntText',text); pg.click('#ntBack'); pg.wait_for_timeout(600)
    nota(B,'PNG: Sildar','Cavaliere dell\'Alleanza, ferito.'); nota(B,'Il mio segreto','Sono il figlio del re.')
    print('note di Marco:',B.evaluate("[...document.querySelectorAll('#ntList .ntRow')].map(r=>r.textContent)"))
    A.click('.tab[data-pane=pNotes]'); A.wait_for_timeout(300)
    print('il Master vede:',A.evaluate("[...document.querySelectorAll('#ntList .ntRow')].map(r=>r.textContent)")); assert A.locator('#ntList .ntRow').count()==0
    # ---- DIARIO: un foglio condiviso per sessione
    A.click('.tab[data-pane=pDiary]'); B.click('.tab[data-pane=pDiary]'); A.wait_for_timeout(200)
    assert A.is_visible('#dyEmpty')
    B.click('#dyNew'); B.fill('#dyNewTitle','Le miniere di Phandelver'); B.press('#dyNewTitle','Enter'); B.wait_for_timeout(1500)
    print('sessione (Master):',A.inner_text('#dySessName')); assert 'Le miniere di Phandelver' in A.inner_text('#dySessName')
    A.wait_for_timeout(1000); assert A.is_visible('#dyEditor .ql-editor')
    ed=lambda pg: pg.inner_html('#dyEditor .ql-editor')
    B.click('#dyEditor .ql-editor'); B.keyboard.type('Arrivo a Phandalin'); B.keyboard.press('Shift+Home'); B.click('#dyBar .ql-bold'); B.keyboard.press('End'); B.keyboard.press('Enter')
    B.keyboard.type('Il gruppo incontra '); B.wait_for_timeout(1200)
    print('foglio visto dal Master:',ed(A)); assert '<strong>Arrivo a Phandalin</strong>' in ed(A) and 'Il gruppo incontra' in ed(A)
    # il Master scrive anche lui, nello stesso momento
    A.click('#dyEditor .ql-editor'); A.keyboard.press('Control+End'); A.keyboard.press('Enter'); A.keyboard.type('Piove a dirotto.')
    B.keyboard.type('un cavaliere ferito.'); A.wait_for_timeout(1500)
    print('Marco:',ed(B)); print('Master:',ed(A)); assert ed(A)==ed(B) and 'Piove a dirotto.' in ed(B) and 'un cavaliere ferito.' in ed(A)
    # sottolineato, colore, evidenziatore, elenco
    B.keyboard.press('Control+End'); B.keyboard.press('Enter'); B.keyboard.type('bottino'); B.keyboard.press('Shift+Home')
    B.click('#dyBar .ql-underline'); B.click('#dyBar .ql-background .ql-picker-label'); B.wait_for_timeout(200)
    B.click('#dyBar .ql-background .ql-picker-item[data-value="#ffff00"]'); B.wait_for_timeout(200)
    print('formato:',B.evaluate("import('/js/gioco/diario.js').then(m=>{const q=m.diaryState().quill;return [JSON.stringify(q.getSelection()),JSON.stringify(q.getFormat())]})"))
    B.click('#dyBar .ql-list[value=bullet]'); B.wait_for_timeout(300)
    B.keyboard.press('Home'); B.click('#dyBar .ql-header .ql-picker-label'); B.click('#dyBar .ql-header .ql-picker-item[data-value="3"]'); B.wait_for_timeout(1200)
    h=ed(A); print('formattazione:',h[-200:]); assert '<u' in h and 'background-color: rgb(255, 255, 0)' in h and '<h3>' in h
    A.screenshot(path=OUT+'diario.png')
    # 📎 collegamento a una nota segreta: Marco la condivide al momento
    B.keyboard.press('End'); B.keyboard.press('Enter'); B.keyboard.type('Vedi ')
    B.click('#dyBar .ql-notelink'); B.wait_for_timeout(200)
    print('note collegabili:',B.evaluate("[...document.querySelectorAll('#dyNotePop .dnpR')].map(r=>r.textContent)")); assert B.locator('#dyNotePop .dnpR').count()==2
    B.locator('#dyNotePop .dnpR',has_text='Sildar').click(); B.wait_for_timeout(150)
    assert 'segreta' in B.inner_text('#dyNotePop'); B.click('#dyNotePop [data-yes]'); B.wait_for_timeout(1200)
    print('collegamento nel foglio del Master:',A.evaluate("[...document.querySelectorAll('#dyEditor a.noteLink')].map(a=>a.textContent+(a.classList.contains('locked')?' (chiusa)':''))"))
    assert A.locator('#dyEditor a.noteLink:not(.locked)').count()==1 and A.inner_text('#dyEditor a.noteLink').strip()=='PNG: Sildar'   # l'icona la mette il CSS
    A.click('#dyEditor a.noteLink'); A.wait_for_timeout(400)
    print('il Master apre la nota:',A.input_value('#ntTitle'),'|',A.input_value('#ntText'),'| sola lettura',A.evaluate("document.getElementById('ntText').readOnly")); assert A.input_value('#ntTitle')=='PNG: Sildar' and A.evaluate("document.getElementById('ntText').readOnly")
    # nota segreta collegata senza condividerla: per gli altri resta chiusa
    B.keyboard.type(' e '); B.click('#dyBar .ql-notelink'); B.wait_for_timeout(200); B.locator('#dyNotePop .dnpR',has_text='segreto').click(); B.wait_for_timeout(150); B.click('#dyNotePop [data-keep]'); B.wait_for_timeout(1200)
    A.click('.tab[data-pane=pDiary]'); A.wait_for_timeout(300)
    locked=A.locator('#dyEditor a.noteLink.locked'); print('collegamento chiuso per il Master:',locked.count()); assert locked.count()==1
    locked.click(); A.wait_for_timeout(300); assert A.locator('.tab[data-pane=pDiary]').get_attribute('class').find('on')>=0
    assert [n for n in col(A,'notes') if n['title']=='Il mio segreto'][0]['shared'] is False
    # 📜 collegamento a una dispensa: il Master la collega prima di mostrarla, il giocatore la apre solo dopo
    A.click('.tab[data-pane=pNotes]'); A.wait_for_timeout(200); A.click('#hoNew'); A.wait_for_timeout(200)
    A.fill('#hoTitle','Lettera di Sildar'); A.fill('#hoTextIn','Venite a Phandalin.'); A.click('#hoSave'); A.wait_for_timeout(800)
    A.click('.tab[data-pane=pDiary]'); A.wait_for_timeout(300); A.click('#dyEditor .ql-editor'); A.keyboard.press('Control+End'); A.keyboard.press('Enter'); A.keyboard.type('Lettera: ')
    A.click('#dyBar .ql-notelink'); A.wait_for_timeout(200); print('il Master può collegare:',A.inner_text('#dyNotePop').replace('\n',' | '))
    A.locator('#dyNotePop .dnpR[data-h]').first.click(); A.wait_for_timeout(150); assert 'non è ancora mostrata' in A.inner_text('#dyNotePop'); A.click('#dyNotePop [data-keep]'); A.wait_for_timeout(1200)
    hl=B.locator('#dyEditor a.noteLink[data-note^="h:"]'); print('dispensa per Marco: chiusa?',hl.get_attribute('class')); assert 'locked' in hl.get_attribute('class')
    # il Master la mostra a tutti: il collegamento si apre anche per Marco
    A.click('.tab[data-pane=pNotes]'); A.wait_for_timeout(200); A.locator('#hoList [data-show]').first.click(); A.wait_for_timeout(200)
    A.locator('.hoShow .hoAll').check(); A.click('.hoShow .hoGo'); A.wait_for_timeout(1200)
    if B.is_visible('#hoWin'): B.click('#hoX')
    print('dispensa per Marco dopo averla mostrata: chiusa?',hl.get_attribute('class')); assert 'locked' not in hl.get_attribute('class')
    hl.click(); B.wait_for_timeout(400); print('Marco apre la dispensa:',B.inner_text('#hoWin').replace('\n',' | ')); assert 'Lettera di Sildar' in B.inner_text('#hoWin'); B.click('#hoX')
    A.click('.tab[data-pane=pDiary]'); A.wait_for_timeout(200)
    # il foglio resta dopo aver ricaricato la pagina
    before=ed(B); B.reload(); B.wait_for_timeout(2500); B.click('.tab[data-pane=pDiary]'); B.wait_for_timeout(1500)
    nt=lambda h: h.replace('<p><br></p>','')
    print('dopo il ricaricamento uguale?',nt(ed(B))==nt(before)); assert nt(ed(B))==nt(before)
    # seconda sessione e archivio
    A.click('#dyNew'); A.fill('#dyNewTitle','Il castello Cragmaw'); A.click('#dyNewOk'); A.wait_for_timeout(1200)
    A.click('#dySessBtn'); A.wait_for_timeout(150); print('elenco sessioni:',A.evaluate("[...document.querySelectorAll('#dySessList .dsR')].map(r=>r.innerText.replace(/\\n/g,' '))")); assert A.locator('#dySessList .dsR').count()==2
    A.fill('#dySessFind','miniere'); A.wait_for_timeout(100); assert A.locator('#dySessList .dsR').count()==1
    A.fill('#dySessFind',''); A.press('#dySessFind','Escape'); assert A.evaluate("document.querySelector('#dyEditor .ql-editor').classList.contains('ql-blank')")
    first=[s['_id'] for s in col(A,'diary') if s.get('title')=='Le miniere di Phandelver'][0]
    A.click('#dySessBtn'); A.fill('#dySessFind','miniere'); A.press('#dySessFind','Enter'); A.wait_for_timeout(1200); assert 'Piove a dirotto' in ed(A) and A.inner_text('#dySessName')=='Le miniere di Phandelver'
    # chi ha creato la sessione (Marco) la elimina, con gli aggiornamenti di tutti; il Master può sempre
    assert A.is_visible('#dyDel')
    B.click('#dySessBtn'); B.fill('#dySessFind','miniere'); B.press('#dySessFind','Enter'); B.wait_for_timeout(800)
    print('Marco può eliminare la sua sessione:',B.is_visible('#dyDel')); assert B.is_visible('#dyDel')
    B.click('#dyDel'); B.click('#dyDel'); B.wait_for_timeout(1200)
    left=[s.get('title') for s in col(A,'diary')]; ups=[k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb))") if '/diary/'+first+'/' in k]
    print('dopo l\'eliminazione:',left,'| aggiornamenti rimasti',len(ups)); assert left==['Il castello Cragmaw'] and not ups
    B.click('#dySessBtn'); B.fill('#dySessFind','castello'); B.press('#dySessFind','Enter'); B.wait_for_timeout(800)
    print('Marco sulla sessione del Master, elimina visibile:',B.is_visible('#dyDel')); assert not B.is_visible('#dyDel')
    print('errori',errs); assert not errs; b.close()
