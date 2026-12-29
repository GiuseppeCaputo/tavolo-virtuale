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
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.evaluate("localStorage.setItem('tv_barra','0')"); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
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
    def thp(): return max([t.get('thp',0) for t in col(B,'tokens')+col(B,'tokenPriv')] or [0])   # PF temporanei sulla pedina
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
    st=B.inner_text('#plancia .plStrip').replace('\n',' '); print('striscia:',st); assert 'Brakkar' in st and 'CA' in st and 'liv. 7' in st and 'Ira' not in st, 'sotto i PF solo CA e livello'
    B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(400)
    assert B.locator('#plancia .plFig').count()==1 and B.locator('#plancia .plSlot').count()==13
    w=B.inner_text('#plancia .plWs').replace('\n',' '); print('mischia/distanza:',w); assert w.count('Tridente')==2 and 'Colpire +7' in w
    print('celle zaino:',B.locator('#plancia .plCell:not(.empty)').count()); assert B.locator('#plancia .plCell:not(.empty)').count()==11
    assert B.locator('#plancia .plCell.eq').count()>=2, 'giaco e tridente evidenziati'
    B.click('#plancia [data-act="adv:1"]'); B.wait_for_timeout(200); assert 'on' in B.get_attribute('#plancia [data-act="adv:1"]','class')
    B.locator('#plancia .plWs [data-act="roll:atk:0"]').first.click(); B.wait_for_timeout(1500)
    print('tiri:',[r.get('label') for r in col(B,'rolls')][:3]); assert any('Tridente: colpire' in (r.get('label') or '') and r['formula'].startswith('2d20kh1') for r in col(B,'rolls')), 'con vantaggio'
    assert 'on' in B.get_attribute('#plancia [data-act="adv:0"]','class'), 'dopo il tiro torna Normale'
    # barra rapida: Ira (carica) usata
    B.click('#plancia [data-act="fav:res:0"]'); B.wait_for_timeout(1000); assert sheet()['res'][0]['u']==1, sheet()['res'][0]
    # zaino: pozione usata
    i=[x['n'] for x in sheet()['inv']['items']].index('Pozione di guarigione')
    B.click('#plancia [data-act="item:%d"]'%i); B.wait_for_timeout(200); assert B.locator('#plancia .plCtx').count()==0, 'clic sinistro: niente menu'
    B.click('#plancia [data-act="item:%d"]'%i, button='right'); B.wait_for_timeout(300); assert B.locator('#plancia .plCtx').count()==1
    B.locator('#plancia').screenshot(path=OUT+'plancia_ctx.png'); B.click('#plancia .plCtx [data-act="use:%d"]'%i); B.wait_for_timeout(400)
    # conferma prima di bere: Annulla non consuma
    assert B.is_visible('#modal') and 'Bere Pozione di guarigione?' in B.inner_text('#modalBody'); B.click('#modalBody [data-r=no]'); B.wait_for_timeout(500)
    assert sheet()['inv']['items'][i]['q']==2
    B.click('#plancia [data-act="item:%d"]'%i, button='right'); B.wait_for_timeout(300); B.click('#plancia .plCtx [data-act="use:%d"]'%i); B.wait_for_timeout(300)
    B.click('#modalBody [data-r=si]'); B.wait_for_timeout(1500)
    assert sheet()['inv']['items'][i]['q']==1, sheet()['inv']['items'][i]
    # trascinare: dallo zaino alla casella (si accendono solo i posti giusti), dalla casella allo zaino
    def drag(src, dst, check=None):
        a=B.locator(src).first; a.scroll_into_view_if_needed(); a=a.bounding_box()
        B.mouse.move(a['x']+a['width']/2, a['y']+a['height']/2); B.mouse.down(); B.mouse.move(a['x']+a['width']/2+12, a['y']+a['height']/2)
        for q in range(60):                     # verso il bersaglio; se è fuori dal pannello, sul bordo finché il pannello scorre
            z=B.locator(dst).first.bounding_box(); pr=B.evaluate("(()=>{let e=document.getElementById('plancia');while(e&&!/(auto|scroll)/.test(getComputedStyle(e).overflowY))e=e.parentElement;const r=(e||document.body).getBoundingClientRect();return [r.top,r.bottom]})()")
            cy=z['y']+z['height']/2
            if pr[0]+70<cy<pr[1]-70:
                B.mouse.move(z['x']+z['width']/2, cy, steps=4); B.wait_for_timeout(150)
                z=B.locator(dst).first.bounding_box(); B.mouse.move(z['x']+z['width']/2, z['y']+z['height']/2); break
            B.mouse.move(z['x']+z['width']/2, pr[0]+8 if cy<pr[0]+70 else pr[1]-8); B.wait_for_timeout(60)
        B.wait_for_timeout(100)
        if check: check()
        B.mouse.up(); B.wait_for_timeout(900)
    names=[x['n'] for x in sheet()['inv']['items']]; k=names.index('Zaino'); i=names.index('Pozione di guarigione')
    def lit_pot():
        assert B.locator('#plancia .plSlot.dropOk').count()==0 and B.locator('#plancia .plQuick.dropOk').count()==1, 'pozione: solo la barra rapida'
        assert B.locator('.plGhost').count()==1
        B.locator('#plancia').screenshot(path=OUT+'plancia_drag.png')
    drag('#plancia [data-act="item:%d"]'%i, '#plancia .plQuick', lit_pot)
    assert B.locator('#plancia .plQ[data-act="fav:item:%d"]'%i).count()==1 and B.locator('.plGhost').count()==0 and B.locator('#plancia.dragging').count()==0
    drag('#plancia [data-act="item:%d"]'%k, '#plancia [data-act="slot:mantello"]')
    assert sheet()['hud']['eq'].get('mantello')=='Zaino', sheet()['hud']
    tri=names.index('Tridente')
    def lit_tri():
        assert B.locator('#plancia .plSlot.dropOk[data-act="slot:mischia"]').count()==1 and B.locator('#plancia .plSlot.dropOk[data-act="slot:testa"]').count()==0
        assert B.locator('#plancia .plSlot.dropOk[data-act="slot:distanza"]').count()==1, 'il tridente si lancia'
    drag('#plancia [data-act="item:%d"]'%tri, '#plancia [data-act="slot:mano2"]', lit_tri)
    assert sheet()['hud']['eq']['mano2']=='Tridente'
    drag('#plancia [data-act="slot:mano2"]', '#plancia .plInv')
    assert sheet()['hud']['eq']['mano2']=='', sheet()['hud']['eq']
    # luce in mano: la torcia va nella 2ª mano; con la torcia in mano niente arma a due mani, e viceversa
    sid=B.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).find(k=>/\\/sheets\\//.test(k))")
    B.evaluate("k=>import('/js/firebase.js').then(f=>{const s=JSON.parse(localStorage.fakeDb)[k]; s.inv.items.push({n:'Torcia',q:3},{n:'Ascia bipenne',q:1}); return f.updateDoc(f.doc(f.db,...k.split('/')),{inv:s.inv})})",sid); B.wait_for_timeout(1500)
    names=[x['n'] for x in sheet()['inv']['items']]; to=names.index('Torcia'); ab=names.index('Ascia bipenne')
    def lit_tor(): assert B.locator('#plancia .plSlot.dropOk[data-act="slot:mano2"]').count()==1, 'la torcia va nella 2ª mano'
    drag('#plancia [data-act="item:%d"]'%to, '#plancia [data-act="slot:mano2"]', lit_tor)
    print('2ª mano:',sheet()['hud']['eq']['mano2']); assert sheet()['hud']['eq']['mano2']=='Torcia'
    mel=sheet()['hud'].get('mel')
    drag('#plancia [data-act="item:%d"]'%ab, '#plancia [data-act="slot:mischia"]')
    print('ascia bipenne con la torcia in mano:',sheet()['hud'].get('mel'),'(prima',mel,')'); assert sheet()['hud'].get('mel')==mel
    drag('#plancia [data-act="slot:mano2"]', '#plancia .plInv'); assert sheet()['hud']['eq']['mano2']==''
    drag('#plancia [data-act="item:%d"]'%ab, '#plancia [data-act="slot:mischia"]')
    w=sheet()['atk'][sheet()['hud']['mel']]['n']; print('in mischia:',w); assert w=='Ascia bipenne'
    drag('#plancia [data-act="item:%d"]'%to, '#plancia [data-act="slot:mano2"]')
    print('torcia con l\'ascia bipenne:',repr(sheet()['hud']['eq']['mano2'])); assert sheet()['hud']['eq']['mano2']==''
    drag('#plancia [data-act="item:%d"]'%tri, '#plancia [data-act="slot:mischia"]')
    # menu ridotto: niente immagine né «metti in una casella»; «Togli dalla casella» se è equipaggiato
    B.click('#plancia [data-act="item:%d"]'%k, button='right'); B.wait_for_timeout(300)
    acts=B.evaluate("[...document.querySelectorAll('#plancia .plCtx [data-act]')].map(b=>b.dataset.act)"); print('menu:',acts)
    assert not any(x.startswith(('img','ctxSlots','favT','use')) for x in acts) and 'unq:%d'%k in acts, acts
    B.locator('#plancia').screenshot(path=OUT+'plancia_ctx2.png')
    B.click('#plancia .plCtx [data-act="unq:%d"]'%k); B.wait_for_timeout(800); assert sheet()['hud']['eq']['mantello']=='' and B.locator('#plancia .plCtx').count()==0
    B.click('#plancia [data-act="item:%d"]'%k, button='right'); B.wait_for_timeout(200); B.keyboard.press('Escape'); B.wait_for_timeout(200); assert B.locator('#plancia .plCtx').count()==0
    # PF temporanei e danni
    B.click('#plancia [data-act=thp]'); B.fill('#plancia .plThpIn','5'); B.click('#plancia [data-act=thpOk]'); B.wait_for_timeout(800)
    B.click('#plancia [data-act="hp:-1"]'); B.wait_for_timeout(1000); assert thp()==4, thp()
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
    # la pedina del personaggio porta l'arma per la vista 3D (campo ara: il tridente, dal modello di Meshy)
    tk=[v for v in col(B,'tokens') if v.get('owner') and 'ara' in v]; print('arma 3D sulla pedina:',[v['ara'] for v in tk]); assert tk and tk[0]['ara']=='tridente'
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
    B.locator('#plancia').screenshot(path=OUT+'plancia.png'); B.locator('#plancia .plFig').screenshot(path=OUT+'plancia_fig.png')
    # Personalizza: Atletica nella barra
    B.click('#plancia [data-act=pers]'); B.wait_for_timeout(300)
    B.click('#plancia [data-act="favT:sk:atletica"]'); B.wait_for_timeout(800); assert 'sk:atletica' in sheet()['hud']['fav']
    B.locator('#plancia').screenshot(path=OUT+'plancia_pers.png')
    B.click('#plancia .plPers [data-act=pers]'); B.wait_for_timeout(300)
    B.click('#plancia [data-act="fav:sk:atletica"]'); B.wait_for_timeout(1500); assert any('Atletica' in (r.get('label') or '') for r in col(B,'rolls'))
    # riposo lungo
    B.click('#plancia [data-act="rest:1"]'); B.wait_for_timeout(1200)
    assert sheet()['res'][0]['u']==0 and not thp()
    # scheda: miniatura dell'oggetto che cambia mentre si scrive il nome
    B.click('#shBtn'); B.wait_for_timeout(900)
    if B.locator('#shWin [data-mode=edit]').count(): B.click('#shWin [data-mode=edit]'); B.wait_for_timeout(400)
    n0=B.locator('#shWin .shInvImg').count(); B.locator('#shWin [data-add="inv.items"]').first.click(); B.wait_for_timeout(400)
    assert B.locator('#shWin .shInvImg').count()==n0+1
    B.locator('#shWin [data-k="inv.items.%d.n"]'%n0).fill('Pugnale avvelenato'); B.wait_for_timeout(300)
    assert 'pugnale' in (B.get_attribute('#shWin .shInvImg[data-ii="%d"] img'%n0,'src') or ''), 'anteprima'
    assert B.locator('#shWin .shInvImg[data-invimg]').count()==0, 'il giocatore non cambia le immagini'
    B.locator('#shWin .shInvImg[data-ii="%d"]'%n0).screenshot(path=OUT+'plancia_mini.png')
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
