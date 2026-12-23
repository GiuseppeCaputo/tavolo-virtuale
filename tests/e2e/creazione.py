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
    # Creazione guidata: Mago, Sapiente, Elfo alto; una specie scritta a mano; blocchi sugli errori; la scheda finale
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto('http://localhost:8123/'); B.evaluate("localStorage.clear()"); B.reload(); B.wait_for_timeout(500)
    reg(B,'Marco','m@t.it'); B.goto('http://localhost:8123/#/'); B.wait_for_timeout(900)
    B.fill('#newCharName','Elarion'); B.click('#newCharForm button'); B.wait_for_timeout(2500)
    assert B.is_visible('#crWin'), 'la creazione guidata si apre'
    w=lambda t=350: B.wait_for_timeout(t)
    passo=lambda: B.inner_text('#crWin .crHead .muted')
    avanti=lambda: (B.click('#crWin [data-succ]'), w(500))
    toast=lambda: B.inner_text('#toast')
    # 1) senza classe non si va avanti
    avanti(); assert 'Passo 1' in passo() and 'classe' in toast().lower(), toast()
    B.click('#crWin input[name=classe][value=Mago]'); w(); B.screenshot(path=OUT+'creazione1.png'); avanti(); assert 'Passo 2' in passo()
    # 2) Sapiente: +2 e +1 solo tra Costituzione, Intelligenza, Saggezza
    # background scritto a mano, voce per voce, con un talento nuovo (Contadino con Robusto)
    assert B.is_visible('#crWin .crAiuto'), 'per chi inizia: spiegazione del passo'
    B.click('#crWin [data-nuovo=bg]'); w(500)
    assert '0 di 6' in B.inner_text('#crWin [data-fatti]')
    B.fill('#crWin [data-f=n]','Contadino'); w(200)
    assert '1 di 6' in B.inner_text('#crWin [data-fatti]'), 'la spunta arriva mentre scrivi'
    for a in ['for','cos','sag']: B.click('#crWin [data-fa="car:%s"]'%a); w(250)
    B.select_option('#crWin [data-f=tal]','__nuovo'); w(500); assert B.is_visible('#crWin [data-f="t.n"]')
    B.fill('#crWin [data-f="t.n"]','Robusto'); B.check('#crWin [data-f="t.pfOn"]'); w(500)
    B.select_option('#crWin [data-f="t.pf"]','2'); B.fill('#crWin [data-f="t.d"]','+2 PF massimi per livello')
    B.select_option('#crWin [data-f=sk1]','addestrare'); B.select_option('#crWin [data-f=sk2]','addestrare'); w(200)
    assert 'diverse' in B.inner_text('#crWin [data-fmsg]'), B.inner_text('#crWin [data-fmsg]')
    B.select_option('#crWin [data-f=sk2]','natura')
    B.fill('#crWin [data-f=str]','Strumenti da falegname')
    for it in ['Falcetto','Pala','Zappa magica']: B.fill('#crWin [data-f=eqN]',it); B.press('#crWin [data-f=eqN]','Enter'); w(400)
    B.fill('#crWin [data-f=mo]','30'); w(200)
    msg=B.inner_text('#crWin [data-fmsg]'); print('modulo:',msg); assert 'Zappa magica' in msg and 'non nel catalogo' in B.inner_text('#crWin .crEqL')
    ant=B.inner_text('#crWin [data-anteprima]'); print('anteprima:',ant.replace('\n',' | ')); assert 'Robusto' in ant and 'Falcetto' in ant and '30 mo' in ant
    B.screenshot(path=OUT+'creazione_bg.png')
    B.click('#crWin [data-salvamio=bg]'); w(900)
    mie=B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/origini/')).map(([k,v])=>[v.tipo,v.n,v.talento||'',v.pf||0,(v.eq||[]).join(',')])"); print('contadino:',mie)
    assert ['talento','Robusto','',2,''] in mie and ['background','Contadino','Robusto',0,'Falcetto,Pala,Zappa magica'] in mie
    assert B.locator('#crWin input[name=bg][value=Contadino]').is_checked()
    B.click('#crWin input[name=bg][value=Sapiente]'); w()
    assert B.locator('#crWin [data-chip=piu2][data-v=for]').count()==0
    B.click('#crWin [data-chip=piu2][data-v=int]'); w(); B.click('#crWin [data-chip=piu1][data-v=cos]'); w(); avanti(); assert 'Passo 3' in passo()
    # 3) specie scritta a mano (resta nell'account), poi Elfo alto
    B.click('#crWin [data-nuovo=specie]'); w(500)
    B.fill('#crWin [data-f=n]','Aasimar'); B.fill('#crWin [data-f="tratti.0.n"]','Luce celestiale'); B.fill('#crWin [data-f="tratti.0.d"]','Trucchetto luce')
    B.click('#crWin [data-fa=trAdd]'); w(400); B.fill('#crWin [data-f="tratti.1.n"]','Resistenza celestiale'); B.fill('#crWin [data-f="tratti.1.d"]','Radiosi e necrotici')
    B.select_option('#crWin [data-f=scuro]','18'); B.click('#crWin [data-salvamio=specie]'); w(900)
    mie=B.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/origini/')).filter(([k,v])=>v.tipo=='specie').map(([k,v])=>[v.tipo,v.n,v.tratti.length,v.scuro])"); print('aggiunte a mano:',mie); assert ['specie','Aasimar',2,18] in mie
    assert B.locator('#crWin input[name=specie][value=Aasimar]').is_checked()
    B.click('#crWin input[name=specie][value=Elfo]'); w(); avanti(); assert 'Passo 3' in passo() and 'Lignaggio' in toast(), toast()
    B.click('#crWin input[name=spSc][value="Elfo alto"]'); w(); B.click('#crWin [data-chip=spAb][data-v=int]'); w(); avanti(); assert 'Passo 4' in passo()
    # 4) serie standard: un valore una volta sola
    B.click('#crWin [data-assegna]'); w(500)
    vals={a:B.eval_on_selector('#crWin select[data-base=%s]'%a,'e=>e.value') for a in ['int','cos','des','sag','car','for']}; print('assegna per me:',vals); assert vals['int']=='15' and vals['cos']=='14'
    riep=B.inner_text('#crWin .crRiep'); print('riepilogo:',riep.replace('\n',' | ')[:160]); assert 'Int 17' in riep and 'Cos 15' in riep
    B.screenshot(path=OUT+'creazione4.png'); avanti(); assert 'Passo 5' in passo()
    # 5) le abilità del background non si ripetono
    assert 'off' in B.get_attribute('#crWin [data-chip=sk][data-v=arcano]','class')
    B.click('#crWin [data-chip=sk][data-v=indagare]'); B.click('#crWin [data-chip=sk][data-v=medicina]'); w()
    B.click('#crWin [data-chip=skSp][data-v=percezione]'); w(); avanti(); assert 'Passo 6' in passo()
    avanti(); assert 'Passo 7' in passo()
    # 7) incantesimi: 3 trucchetti, 4 preparati, 2 nel libro; Iniziato alla magia (lista del mago dal Sapiente)
    B.click('#crWin [data-perme=trucchetti]'); w(400); B.click('#crWin [data-perme=prep]'); w(400)
    tr=B.locator('#crWin [data-gr=trucchetti] li.on .crNome').all_text_contents(); pr=B.locator('#crWin [data-gr=prep] li.on .crNome').all_text_contents(); print('scelti per me:',tr,pr)
    assert len(tr)==3 and len(pr)==4 and any('Dardo incantato' in x for x in pr) and all('★' in x for x in pr)
    # scelta multipla: in fondo all'elenco, scelgo il primo dei due e la barra resta lì
    B.evaluate("document.querySelector('#crWin [data-gr=libro] .crScelL').scrollTop=9999"); w(200)
    l0=B.evaluate("document.querySelector('#crWin [data-gr=libro] .crScelL').scrollTop")
    B.locator('#crWin [data-gr=libro] li:not(.on) .crTick').last.click(); w(300)
    l1=B.evaluate("document.querySelector('#crWin [data-gr=libro] .crScelL').scrollTop"); print('libro, scorrimento:',l0,'→',l1); assert l0>50 and abs(l1-l0)<5
    B.locator('#crWin [data-gr=libro] li:not(.on) .crTick').nth(0).click(); w(200)
    B.click('#crWin [data-chip=iniAb][data-v=int]'); w()
    for i in range(2): B.locator('#crWin [data-gr=iniTr] li:not(.on) .crTick').nth(5).click(); w(200)
    # l'elenco resta dove era: scorro in fondo, scelgo, la barra non torna su
    B.evaluate("document.querySelector('#crWin [data-gr=iniInc] .crScelL').scrollTop=9999"); w(200)
    sc0=B.evaluate("document.querySelector('#crWin [data-gr=iniInc] .crScelL').scrollTop")
    B.locator('#crWin [data-gr=iniInc] .crTick').last.click(); w()
    sc1=B.evaluate("document.querySelector('#crWin [data-gr=iniInc] .crScelL') ? document.querySelector('#crWin [data-gr=iniInc] .crScelL').scrollTop : -1")
    print('scorrimento elenco:',sc0,'→',sc1); assert sc0>50 and (sc1==-1 or abs(sc1-sc0)<5)
    # la sezione piena si chiude da sola; riaprendola, toccando un nome si legge l'incantesimo accanto
    B.click('#crWin [data-gr=trucchetti] > summary'); w(300)
    B.locator('#crWin [data-gr=trucchetti] .crNome').first.click(); w(500)
    d=B.inner_text('#crWin [data-gr=trucchetti] .crScelD'); print('spiegazione:',d[:80].replace('\n',' | ')); assert len(d)>40
    B.locator('#crWin [data-gr=trucchetti]').screenshot(path='/tmp/scelta_incantesimi.png')
    pb=B.locator('#crWin .crMain .crPb').count(); assert pb==0, B.inner_text('#crWin .crMain .crPb')
    avanti(); assert 'Passo 8' in passo()
    B.click('#crWin [data-crea]'); w(); assert B.is_visible('#crWin') and 'lingue' in toast().lower(), toast()
    vai=B.locator('#crWin .crMain [data-vai]'); assert vai.count()>=1, 'verifica con Vai a sistemarlo'
    # Per chi inizia si spegne (e resta spento)
    B.click('#crWin [data-princ]'); w(400); assert not B.is_visible('#crWin .crAiuto'); assert B.evaluate("localStorage.tv_principiante")=='0'
    B.click('#crWin [data-princ]'); w(400); assert B.is_visible('#crWin .crAiuto')
    B.click('#crWin [data-chip=lingue][data-v=Elfico]'); B.click('#crWin [data-chip=lingue][data-v=Draconico]'); w()
    B.click('#crWin [data-chip=all][data-v="Neutrale buono"]'); w()
    B.screenshot(path=OUT+'creazione.png')
    B.click('#crWin [data-crea]'); w(2500); assert B.is_hidden('#crWin')
    ch=[v for k,v in json.loads(B.evaluate("localStorage.fakeDb")).items() if '/chars/' in k][0]
    sk=sorted(k for k,v in ch['sk'].items() if v)
    print('scheda:',ch['classes'][0]['n'],ch['specie'],ch['bg'],ch['ab'],sk,ch['ac']['mode'],ch['inv']['coins']['mo'],len(ch['spell']['list']),ch['spell']['ab'],ch['prof']['lin'])
    assert ch['classes'][0]['n']=='Mago' and ch['classes'][0]['hd']==6 and ch['sv'].get('int') and ch['sv'].get('sag')
    assert ch['ab']=={'for':8,'des':13,'cos':15,'int':17,'sag':12,'car':10}
    assert sk==['arcano','indagare','medicina','percezione','storia'] and ch['specie']=='Elfo' and ch['bg']=='Sapiente'
    assert ch['spell']['ab']=='int' and ch['inv']['coins']['mo']==13 and ch['ac']['mode']=='none' and ch['all']=='Neutrale buono'
    nomi=[s['n'] for s in ch['spell']['list']]; assert 'Prestidigitazione' in nomi and len(ch['spell']['list'])>=11, nomi
    assert any(i['n']=='Pugnale' and i['q']==2 for i in ch['inv']['items']) and any(a['n']=='Pugnale' for a in ch['atk'])
    assert any(f['n'].startswith('Lignaggio elfico: Elfo alto') for f in ch['featList'])
    hp=B.evaluate("import('/js/gioco/regole.js').then(R=>import('/js/gioco/scheda.js').then(s=>[R.hpMax(s.W.s),R.acValue(s.W.s),R.spellDC(s.W.s)]))"); print('PF, CA, CD:',hp); assert hp==[8,11,13]
    B.screenshot(path=OUT+'creazione_scheda.png')
    # sul telefono: una colonna, i passi in alto
    T=b.new_context(viewport={'width':390,'height':780},is_mobile=True,has_touch=True).new_page(); T.on('pageerror',lambda e:errs.append('T '+str(e))); routes(T)
    T.goto('http://localhost:8123/'); T.evaluate("localStorage.clear()"); T.reload(); T.wait_for_timeout(500); reg(T,'Anna','a@t.it'); T.goto('http://localhost:8123/#/'); T.wait_for_timeout(900)
    T.fill('#newCharName','Tara'); T.click('#newCharForm button'); T.wait_for_timeout(2500)
    assert T.is_visible('#crWin'); T.click('#crWin input[name=classe][value=Ladro]'); T.wait_for_timeout(400)
    wd=T.evaluate("document.querySelector('#crWin .crIn').getBoundingClientRect().width"); assert wd<=390, wd
    T.screenshot(path=OUT+'creazione_tel.png')
    print('errori',errs); assert not errs
    b.close()
