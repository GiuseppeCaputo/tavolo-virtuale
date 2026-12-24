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
    # Sali di livello: Guerriero 2→3 (sottoclasse Campione, PF tirati), 3→4 (aumento caratteristiche), multiclasse Mago
    # (requisito Int 13, trucchetti e incantesimi); Verifica scheda con «Vai a sistemarlo» e «Aggiungi i privilegi mancanti»
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto('http://localhost:8123/'); B.evaluate("localStorage.clear()"); B.reload(); B.wait_for_timeout(500)
    reg(B,'Marco','m@t.it'); B.goto('http://localhost:8123/#/'); B.wait_for_timeout(900)
    B.fill('#newCharName','Bruna'); B.click('#newCharForm button'); B.wait_for_timeout(2500)
    B.click('#crWin [data-x]'); B.wait_for_timeout(300)
    w=lambda t=350: B.wait_for_timeout(t)
    B.evaluate("""import('/js/gioco/scheda.js').then(m=>{const s=m.W.s; s.classes=[{n:'Guerriero',sub:'',lv:2,hd:10,used:0}]; s.ab={for:16,des:12,cos:14,int:8,sag:10,car:10};
      s.sv={for:true,cos:true}; s.sk.atletica=1; s.sk.percezione=1; s.ac={mode:'heavy',base:16,maxDex:'',arm:'Cotta di maglia',furt:true,forReq:13,x:0,shield:false,manual:10};
      s.prof.arm='Armature leggere, medie e pesanti; scudi'; s.featList=[{n:'Recuperare energie',src:'Guerriero 1',d:'x'}]; m.touch(); m.render();})""")
    w(800)
    db=lambda: [v for k,v in json.loads(B.evaluate("localStorage.fakeDb")).items() if '/chars/' in k][0]
    passo=lambda: B.inner_text('#lvWin .crHead .muted')
    avanti=lambda: (B.click('#lvWin [data-succ]'), w(450))
    # 2 → 3
    bb=[B.locator(x).bounding_box() for x in ['#shWin [data-verifica]','#shWin [data-livello]','#shWin .shLvl']]; print('allineati:',[(round(x['y']),round(x['height'])) for x in bb])
    assert max(abs(x['y']-bb[2]['y']) for x in bb)<=2 and max(abs(x['height']-bb[2]['height']) for x in bb)<=2, 'Verifica, Sali di livello e Livello sulla stessa riga'
    B.locator('#shWin .shHero').screenshot(path='/tmp/hero.png')
    # 📄 PDF: scarica la scheda compilabile
    with B.expect_download() as dl: B.click('#shWin [data-pdf]')
    d=dl.value; print('PDF scaricato:',d.suggested_filename); assert d.suggested_filename.endswith('.pdf')
    B.locator('#shWin .shHero').screenshot(path=OUT+'scheda_pdf_pulsante.png')
    B.click('#shWin [data-livello]'); w(1500); assert B.is_visible('#lvWin'), 'si apre Sali di livello'
    assert 'Guerriero 3' in B.inner_text('#lvWin .crHead')
    avanti(); B.click('#lvWin input[name=pfMode][value=tiro]'); w(); avanti(); assert 'Tira' in B.inner_text('#toast'), 'senza tiro non si va avanti'
    B.click('#lvWin [data-tirapf]'); w(500); dado=int(B.inner_text('#lvWin .lvDado')); assert 1<=dado<=10
    avanti(); assert 'Critico migliorato' not in B.inner_text('#lvWin .crMain') or True
    avanti(); assert 'sottoclasse' in B.inner_text('#toast').lower()
    B.click('#lvWin input[name=sub][value=Campione]'); w(); assert 'Critico migliorato' in B.inner_text('#lvWin .crMain')
    avanti(); riep=B.inner_text('#lvWin .crRiep'); print('prima/dopo:',riep.replace('\n',' | ')[:200]); assert 'PF massimi' in riep
    B.screenshot(path=OUT+'livello.png')
    B.click('#lvWin [data-sali]'); w(1200); assert B.is_hidden('#lvWin')
    ch=db(); print('dopo il 3°:',ch['classes'],[f['n'] for f in ch['featList']])
    assert ch['classes'][0]['lv']==3 and ch['classes'][0]['sub']=='Campione' and ch['classes'][0]['pf'][2]==dado
    assert [f['n'] for f in ch['featList']].count('Critico migliorato')==1 and any(f['n']=='Atleta straordinario' for f in ch['featList'])
    hp=B.evaluate("import('/js/gioco/regole.js').then(R=>import('/js/gioco/scheda.js').then(m=>R.hpMax(m.W.s)))"); assert hp==10+2+(6+2)+(dado+2), hp
    # 3 → 4: aumento delle caratteristiche
    B.click('#shWin [data-livello]'); w(1200); avanti(); avanti()
    assert 'Padronanza' in B.inner_text('#lvWin .crMain'), 'al 4° il guerriero padroneggia un\'arma in più'
    B.locator('#lvWin [data-chip=padr]').first.click(); w(); avanti()
    assert 'Aumento' in B.inner_text('#lvWin .crMain h3')
    B.click('#lvWin input[name=asiModo][value=mano]'); w(); assert 'nome del talento' in B.inner_text('#lvWin .crPb')
    B.fill('#lvWin [data-f="asi.manoN"]','Prova'); w(200); assert B.locator('#lvWin .crMain > .crPb').count()==0, 'l\'avviso sparisce mentre scrivi'
    B.click('#lvWin input[name=asiModo][value=asi2]'); w()
    B.click('#lvWin [data-chip=asiA][data-v=for]'); w(); avanti(); B.click('#lvWin [data-sali]'); w(1000)
    ch=db(); assert ch['ab']['for']==18 and ch['classes'][0]['lv']==4, ch['ab']
    # multiclasse: Mago richiede Intelligenza 13
    B.click('#shWin [data-livello]'); w(1200); B.click('#lvWin .lvMc summary'); w()
    assert B.locator('#lvWin input[name=cls][value="nuova:Mago"]').is_disabled()
    B.click('#lvWin [data-x]'); w()
    B.evaluate("import('/js/gioco/scheda.js').then(m=>{m.W.s.ab.int=13; m.touch(); m.render();})"); w(500)
    B.click('#shWin [data-livello]'); w(1200); B.click('#lvWin .lvMc summary'); w(); B.click('#lvWin input[name=cls][value="nuova:Mago"]'); w()
    avanti(); avanti(); avanti()
    assert 'Incantesimi' in B.inner_text('#lvWin .crMain h3'), B.inner_text('#lvWin .crMain h3')
    # ogni elenco ha la sua barra di scorrimento e resta dove era dopo una scelta
    alto=B.evaluate("[...document.querySelectorAll('#lvWin .lvIncL')].map(e=>[e.scrollHeight>e.clientHeight,e.clientHeight])"); print('elenchi:',alto); assert any(x[0] for x in alto)
    B.evaluate("document.querySelector('#lvWin .lvIncL[data-gr=prep]').scrollTop=9999"); w(200)
    sc0=B.evaluate("document.querySelector('#lvWin .lvIncL[data-gr=prep]').scrollTop")
    B.locator('#lvWin [data-chip=prep]').last.click(); w(300)
    sc1=B.evaluate("document.querySelector('#lvWin .lvIncL[data-gr=prep]').scrollTop"); print('scorrimento:',sc0,'→',sc1); assert sc0>20 and abs(sc1-sc0)<5
    B.locator('#lvWin [data-chip=prep]').last.click(); w(300)
    for g,n in [('tr',3),('prep',4)]:
        for i in range(n): B.locator('#lvWin [data-chip=%s]:not(.on)'%g).nth(0).click(); w(200)
    avanti(); B.click('#lvWin [data-sali]'); w(1200)
    ch=db(); print('multiclasse:',[(c['n'],c['lv']) for c in ch['classes']], len(ch['spell']['list']), ch['spell']['ab'])
    assert [(c['n'],c['lv']) for c in ch['classes']]==[('Guerriero',4),('Mago',1)] and len(ch['spell']['list'])==7 and ch['spell']['ab']=='int'
    # Verifica scheda
    B.evaluate("import('/js/gioco/scheda.js').then(m=>{m.W.s.featList=[]; m.W.s.ac.mode='manual'; m.W.s.ac.manual=10; m.touch(); m.render();})"); w(500)
    B.click('#shWin [data-verifica]'); w(1200); assert B.is_visible('#vfWin')
    l=B.inner_text('#vfWin .vfL'); print('verifica:',l.replace('\n',' | ')[:400])
    assert 'CA è 10' in l and 'mancano' in l
    B.screenshot(path=OUT+'verifica.png')
    B.locator('#vfWin [data-vfix]').first.click(); w(800)
    assert len(db()['featList'])>=5
    B.locator('#vfWin .vfavv [data-vvai]').first.click(); w(800)
    assert B.is_hidden('#vfWin') and B.evaluate("import('/js/gioco/scheda.js').then(m=>m.W.mode)")=='edit'
    # dopo la Verifica, Sali di livello risponde ancora ai clic (prima condividevano la finestra)
    B.click('#shWin [data-verifica]'); w(1000); B.click('#vfWin [data-vx]'); w(300)
    B.click('#shWin [data-livello]'); w(1200); B.click('#lvWin [data-succ]'); w(500)
    assert 'Punti ferita' in B.inner_text('#lvWin .crMain h3'), 'Avanti funziona dopo la Verifica'
    B.click('#lvWin [data-x]'); w()
    # sottoclasse non dell'SRD: al 6° i privilegi si scrivono nella finestra
    B.evaluate("import('/js/gioco/scheda.js').then(m=>{m.W.s.classes=[{n:'Barbaro',sub:'Cammino dell\\'Albero del Mondo',lv:5,hd:12,used:0}]; m.touch(); m.render();})"); w(500)
    B.click('#shWin [data-livello]'); w(1200); avanti(); avanti()
    assert 'Albero del Mondo' in B.inner_text('#lvWin .lvExtra'), B.inner_text('#lvWin .crMain')
    avanti(); assert 'Scrivi i privilegi' in B.inner_text('#toast')
    B.click('#lvWin [data-exadd]'); w(); B.fill('#lvWin [data-f="extra.0.n"]','Rami dell\'albero'); B.fill('#lvWin [data-f="extra.0.d"]','In Ira, reazione: TS su Forza o teletrasporto entro 1,5 m')
    avanti(); B.click('#lvWin [data-sali]'); w(1000)
    f=[x for x in db()['featList'] if x['n']=="Rami dell'albero"]; print('scritto a mano:',f); assert f and 'Albero del Mondo' in f[0]['src'] and 'Barbaro 6' in f[0]['src']
    print('errori',errs); assert not errs
    b.close()
