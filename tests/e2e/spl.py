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
    fillk(B,'nome','KumBa Turdumeo'); fillk(B,'specie','Goliath'); fillk(B,'classes.0.n','Chierico'); fillk(B,'classes.0.lv','7')
    for k,v in [('for',10),('des',14),('cos',16),('int',8),('sag',18),('car',8)]: fillk(B,'ab.'+k,v)
    print('cariche:',B.inner_text('#shWin .shBand').replace('\n',' | ')[:200])
    # colore della carica
    B.locator('#shWin [data-col="0.#5b9bd5"]').dispatch_event('click'); B.wait_for_timeout(200)
    B.click('#shWin [data-tab=spells] >> nth=0'); B.wait_for_timeout(300)
    spells=[('Guida',0,dict(conc=True)),('Rintocco dei morti',0,dict(kind='save',sab='sag',f='1d8')),('Dardo tracciante',1,dict(kind='atk',f='4d6',up='1d6')),('Parola guaritrice',1,dict(f='2d4',up='2d4',heal=True,addMod=True,t='1 azione bonus')),('Palla di fuoco',3,dict(kind='save',sab='des',f='8d6',up='1d6'))]
    for i,(n,lv,o) in enumerate(spells):
        B.click('#shWin [data-add="spell.list"]'); B.wait_for_timeout(200)
        fillk(B,'spell.list.%d.n'%i,n); selk(B,'spell.list.%d.lv'%i,str(lv))
        if o.get('kind'): selk(B,'spell.list.%d.kind'%i,o['kind'])
        if o.get('sab'): selk(B,'spell.list.%d.sab'%i,o['sab'])
        if o.get('t'): selk(B,'spell.list.%d.t'%i,o['t'])
        for k in ['f','up']:
            if o.get(k): fillk(B,'spell.list.%d.%s'%(i,k),o[k])
        for k in ['conc','heal','addMod']:
            if o.get(k): B.check('#shWin [data-k="spell.list.%d.%s"]'%(i,k)); B.wait_for_timeout(150)
    B.wait_for_timeout(1000)
    B.click('#shWin [data-mode=play]'); B.wait_for_timeout(400)
    print('pagina incantesimi:',B.inner_text('#shWin .shBody').replace('\n',' | ')[:900])
    B.screenshot(path=OUT+'sp_play.png')
    print('barra visibile in alto e in fondo:', B.evaluate("(()=>{const b=document.querySelector('#shWin .shBody'),p=document.querySelector('#shWin .shPager'),w=document.getElementById('shWin').getBoundingClientRect();const r=[];for(const t of [0,99999]){b.scrollTop=t;const q=p.getBoundingClientRect();r.push(q.top>=w.top&&q.bottom<=w.bottom+1&&q.height>0)}b.scrollTop=0;return r})()"))
    # Dardo tracciante con slot di 2°
    sel=B.locator('#shWin .shLvSel[data-i="2"]'); sel.select_option('s2'); B.wait_for_timeout(300)
    print('danni al 2°:',B.inner_text('#shWin [data-roll^="spell:2:"]'))
    B.locator('#shWin [data-cast="2"]').dispatch_event('click'); B.wait_for_timeout(1500)
    # sulla mappa «Lancia» di un incantesimo d'attacco apre la mira e chiude la scheda: Esc e si riapre
    print('dalla scheda, mira e scheda chiusa:', B.evaluate("document.body.classList.contains('mira')"), not B.is_visible('#shWin'))
    B.keyboard.press('Escape'); B.wait_for_timeout(300)
    if not B.is_visible('#shWin'):
        B.click('#shBtn'); B.wait_for_timeout(1000); B.click('#shWin [data-tab=spells] >> nth=0'); B.wait_for_timeout(300)
    B.locator('#shWin [data-roll^="spell:2:"]').dispatch_event('click'); B.wait_for_timeout(1500)
    B.locator('#shWin [data-cast="4"]').dispatch_event('click'); B.wait_for_timeout(900)
    # Palla di fuoco dalla scheda: mira dell'area sulla mappa, come dalla plancia (la scheda si chiude)
    print('palla dalla scheda: mira area', 'miraArea' in B.evaluate("document.body.className"), '| scheda chiusa', not B.is_visible('#shWin'))
    B.keyboard.press('Escape'); B.wait_for_timeout(300)
    if not B.is_visible('#shWin'):
        B.click('#shBtn'); B.wait_for_timeout(1000); B.click('#shWin [data-tab=spells] >> nth=0'); B.wait_for_timeout(300)
    B.locator('#shWin [data-cast="0"]').dispatch_event('click'); B.wait_for_timeout(600)
    B.locator('#shWin [data-roll^="spell:1:"]').dispatch_event('click'); B.wait_for_timeout(1500)
    B.locator('#shWin [data-roll^="spell:3:"]').dispatch_event('click'); B.wait_for_timeout(1500)
    print('tiri:',[(r.get('label'),r.get('formula')) for r in col(A,'rolls')])
    print('slot:',B.inner_text('#shWin .shSlotsRow').replace('\n',' '),'| conc:',B.inner_text('#shWin .shConc').replace('\n',' '))
    B.fill('#shWin .shSpQ','palla'); B.wait_for_timeout(300); print('cerca palla:',B.locator('#shWin .shSp').count())
    B.fill('#shWin .shSpQ',''); B.wait_for_timeout(300)
    B.click('#shWin details.shLvGroup[data-lv="0"] > summary'); B.wait_for_timeout(200); print('trucchetti aperti:',B.evaluate("document.querySelector('#shWin details.shLvGroup[data-lv=\"0\"]').open"))
    B.click('#shWin [data-tab=main] >> nth=0'); B.wait_for_timeout(300)
    print('banda:',B.inner_text('#shWin .shBand').replace('\n',' | '))
    print('colore:',B.evaluate("getComputedStyle(document.querySelector('#shWin .shCharge')).borderTopColor"))
    B.evaluate("document.querySelector('#shWin .shBody').scrollTop=99999"); B.wait_for_timeout(200); B.screenshot(path=OUT+'sp_main.png')
    # tema
    B.click('#setBtn'); B.click('.setNav [data-s=look]'); B.select_option('#themeSel','light'); B.click('#setX'); B.wait_for_timeout(300); print('tema sito:',B.evaluate("document.documentElement.dataset.theme"))
    B.screenshot(path=OUT+'th_light.png')
    B.click('#shTheme'); B.wait_for_timeout(200); B.click('#shTheme'); B.wait_for_timeout(300); print('tema scheda:',B.evaluate("document.getElementById('shWin').dataset.theme"))
    B.screenshot(path=OUT+'th_mix.png')
    B.click('#shWin #shX'); B.wait_for_timeout(200); B.goto(B.url); B.wait_for_timeout(1500); print('dopo ricarica:',B.evaluate("document.documentElement.dataset.theme"))
    print('errori',errs); b.close()
