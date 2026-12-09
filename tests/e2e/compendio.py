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
    newtok('Ndrugno','Marco'); A.wait_for_timeout(800)
    tid_=[t['_id'] for t in col(A,'tokens') if t.get('name')=='Ndrugno'][0]
    def sheetB(): return A.evaluate("JSON.parse(localStorage.fakeDb)[Object.keys(JSON.parse(localStorage.fakeDb)).find(k=>k.endsWith('/sheets/%s'))]||null"%tid_)
    # il Compendio al posto del Bestiario, con Creature | Oggetti
    A.click('[data-pane=pBest]'); A.wait_for_timeout(500)
    assert 'Compendio' in A.inner_text('.tab[data-pane=pBest]') and A.is_visible('#compSeg')
    A.click('#compSeg [data-comp=ogg]'); A.wait_for_timeout(400); assert A.is_visible('#ogUi') and not A.is_visible('#bList')
    # nuovo oggetto
    A.click('[data-og=new]'); A.wait_for_timeout(300)
    A.fill('#ofN','Zanna di Gruumsh'); A.select_option('#ofR','raro'); A.check('#ofM'); A.check('#ofS'); A.fill('#ofW','1.5')
    A.fill('#ofD','Una lama ricurva che brucia di odio. +1 ai tiri per colpire e ai danni.')
    A.click('#modalBody details summary'); A.fill('#ofUn','Lama ricurva annerita'); A.fill('#ofUd','Calda al tatto.')
    A.click('[data-f=save]'); A.wait_for_timeout(800)
    og=[o for o in col(A,'oggetti')]; print('oggetti:',[(o['n'],o.get('rar')) for o in og]); assert len(og)==1 and og[0]['un']['n']=='Lama ricurva annerita'
    # i giocatori non vedono il Compendio
    assert not B.is_visible('.tab[data-pane=pBest]')
    # «Dai a…» non identificato
    if not A.locator('.ogPrev').count(): A.click('.ogRow:has-text("Zanna")'); A.wait_for_timeout(300)
    A.locator('#ogUi').screenshot(path=OUT+'compendio.png')
    A.click('[data-og^="give:"]'); A.wait_for_timeout(300)
    A.check('.ogWho input[value="%s"]'%tid_); A.check('#ogNi'); A.click('[data-f=go]'); A.wait_for_timeout(2500)
    s=sheetB(); its=(s or {}).get('inv',{}).get('items',[]); print('zaino di Ndrugno:',[(i['n'],i.get('nonId'),i.get('nuovo')) for i in its])
    assert any(i['n']=='Lama ricurva annerita' and i.get('nonId') and not i.get('rar') and 'brucia' not in i.get('d','') for i in its), 'arrivato non identificato'
    assert len(col(A,'doni'))==0, 'consegnato e cancellato'
    # identifica
    A.wait_for_timeout(500); A.click('[data-og^="ident:"]'); A.wait_for_timeout(2500)
    its=sheetB()['inv']['items']; z=[i for i in its if i.get('gid')][0]; print('identificato:',z['n'],z.get('rar'),z.get('nonId'))
    assert z['n']=='Zanna di Gruumsh' and z['rar']=='raro' and not z.get('nonId') and 'brucia' in z['d'] and z['w']==1.5
    assert A.locator('[data-og^="ident:"]').count()==0
    # partire da un oggetto SRD
    A.click('[data-og=srd]'); A.wait_for_timeout(1500); A.fill('#osQ','mantello elfico'); A.wait_for_timeout(300); A.click('[data-srd="Mantello elfico"]'); A.wait_for_timeout(300)
    assert A.input_value('#ofN')=='Mantello elfico' and A.input_value('#ofR')=='non comune' and 'furtiv' in A.input_value('#ofD').lower()
    A.click('[data-f=save]'); A.wait_for_timeout(800); assert len(col(A,'oggetti'))==2
    # dal menu della pedina: «Dai un oggetto…»
    A.click('[data-pane=pTok]'); A.wait_for_timeout(300)
    rmenu(A,'Ndrugno'); A.click('#tokMenu >> text=Dai un oggetto'); A.wait_for_timeout(600)
    A.click('[data-pick]:has-text("Mantello elfico")'); A.wait_for_timeout(300)
    assert A.is_checked('.ogWho input[value="%s"]'%tid_), 'pedina già scelta'
    A.fill('#ogQt','2'); A.click('[data-f=go]'); A.wait_for_timeout(2500)
    its=sheetB()['inv']['items']; m=[i for i in its if i['n']=='Mantello elfico'][0]; assert m['q']==2 and m.get('mag')==1 and m.get('nuovo')
    # il giocatore lo vede nella plancia con il segno «Nuovo», che sparisce col tasto destro
    B.wait_for_timeout(800)
    if B.locator('#plancia [data-act=toggle]').count() and not B.locator('#plancia .plFig').count(): B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(400)
    n_new=B.locator('#plancia .plCell.nuovo').count(); print('nuovi nella plancia:',n_new); assert n_new==2
    B.locator('#plancia').screenshot(path=OUT+'compendio_giocatore.png')
    B.locator('#plancia .plCell.nuovo').first.click(button='right'); B.wait_for_timeout(1200); B.keyboard.press('Escape')
    assert B.locator('#plancia .plCell.nuovo').count()==1
    # un'arma data dal Master si mette nella casella Mischia (diventa un attacco)
    A.click('[data-pane=pBest]'); A.wait_for_timeout(300)
    A.click('[data-og=srd]'); A.wait_for_timeout(1200); A.fill('#osQ','ascia bipenne'); A.wait_for_timeout(300); A.click('[data-srd="Ascia bipenne"]'); A.wait_for_timeout(300)
    A.click('[data-f=save]'); A.wait_for_timeout(800)
    if not A.locator('.ogPrev:has-text("Ascia bipenne")').count(): A.click('.ogRow:has-text("Ascia bipenne")'); A.wait_for_timeout(300)
    A.click('[data-og^="give:"]'); A.wait_for_timeout(300); A.check('.ogWho input[value="%s"]'%tid_); A.click('[data-f=go]'); A.wait_for_timeout(2500)
    B.click('#plancia [data-act="slot:mischia"]'); B.wait_for_timeout(800)
    B.locator('#plancia').screenshot(path=OUT+'compendio_arma.png')
    B.click('#plancia [data-act^="wadd:mel:"]'); B.wait_for_timeout(1200)
    s=sheetB(); print('attacchi:',[(a['n'],a['dmg']) for a in s['atk']], 'mel',s['hud']['mel'])
    assert s['atk'][s['hud']['mel']]['n']=='Ascia bipenne' and s['atk'][s['hud']['mel']]['dmg']=='1d12'
    assert B.locator('#plancia .plSlot[data-act="slot:mischia"] img').count()==1
    # il Master cambia l'immagine del Mantello elfico nel Compendio: cambia anche nello zaino del giocatore
    if not A.locator('.ogPrev:has-text("Mantello elfico")').count(): A.click('.ogRow:has-text("Mantello elfico")'); A.wait_for_timeout(300)
    A.click('[data-og^="edit:"]'); A.wait_for_timeout(300); A.click('#modalBody [data-f=img]'); A.wait_for_timeout(400)
    A.click('.oiBox [data-oi="k:teschio"]'); A.wait_for_timeout(500); A.click('#modalBody [data-f=save]'); A.wait_for_timeout(3000)
    m=[i for i in sheetB()['inv']['items'] if i['n']=='Mantello elfico'][0]; print('immagine nel zaino:',m.get('ik')); assert m.get('ik')=='teschio', m
    assert len(col(A,'doni'))==0
    B.wait_for_timeout(500); mi=[i['n'] for i in sheetB()['inv']['items']].index('Mantello elfico')
    assert 'teschio' in (B.get_attribute('#plancia [data-act="item:%d"] img'%mi,'src') or '')
    print('errori',errs); assert not errs
    b.close()
