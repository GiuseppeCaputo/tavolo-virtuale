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
# Gruppi di pedine (il Master li crea dal tasto destro) e pedine minuscole su mezze caselle
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def newtok(name, owner=None):
        A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.click('#lPlay'); A.wait_for_timeout(500); A.fill('#eName',name); A.press('#eName','Tab'); A.wait_for_timeout(300)
        if owner: A.select_option('#eOwner',label=owner); A.wait_for_timeout(300)
        A.uncheck('#eHid'); A.wait_for_timeout(700)
    def db(nm):
        pr={t['_id']:t for t in col(A,'tokenPriv')}
        for t in col(A,'tokens')+col(A,'gmTokens'):
            if t.get('name')==nm or pr.get(t['_id'],{}).get('name')==nm: return t
    def xy(nm): t=db(nm); return (t['x'],t['y'])
    def drag(pg,name,dx,dy,alt=False):
        sel='#tokens .token'+name if name.startswith('.') else '#tokens .token:has-text("%s")'%name
        e=pg.locator(sel).first.bounding_box()
        z=pg.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return [m.S.cam.z, m.grid().size]})()")
        st=z[0]*z[1]; x=e['x']+e['width']/2; y=e['y']+e['height']/2
        if alt: pg.keyboard.down('Control')
        pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x+dx*st/2,y+dy*st/2,steps=4); pg.mouse.move(x+dx*st,y+dy*st,steps=4); pg.mouse.up(); pg.wait_for_timeout(1500)
        if alt: pg.keyboard.up('Control')
    def nano_click(**kw):   # in alto a sinistra: il gatto sta sugli altri angoli
        bb=A.locator('#tokens .token:has-text("Marco il Nano")').first.bounding_box(); A.click('#tokens .token:has-text("Marco il Nano")', position={'x':7,'y':7}, **kw)
    newtok('Marco il Nano','Marco'); drag(A,'Marco il Nano',-3,0)
    newtok('Gatto'); A.select_option('#eSize','0.5'); A.wait_for_timeout(800)
    print('taglia minuscola:',db('Gatto').get('size'),'| larghezza 2D',A.evaluate("document.querySelector('#tokens .token.tiny')?.offsetWidth"),'vs',A.evaluate("document.querySelector('#tokens .token:not(.tiny)')?.offsetWidth"))
    mx,my=xy('Marco il Nano'); gx,gy=xy('Gatto')
    # il gatto sull'angolo in alto a destra del nano: mezze caselle
    drag(A,'.tiny',(mx+0.5)-gx,my-gy); print('gatto sulla spalla:',xy('Gatto'),'nano',(mx,my)); assert xy('Gatto')==(mx+0.5,my)
    # contorno: verde per la pedina del giocatore, rosso per la creatura
    bc=lambda nm: A.evaluate("[...document.querySelectorAll('#tokens .token')].find(e=>e.textContent.includes('%s')).style.borderColor"%nm)
    print('contorni:',bc('Marco il Nano'),bc('Gatto')); assert bc('Marco il Nano')=='rgb(63, 185, 80)' and bc('Gatto')=='rgb(210, 59, 59)'
    # gruppo: Seleziona le due pedine (Maiusc+clic), poi tasto destro → Raggruppa
    A.click('#toolBtn'); A.click('#toolMenu [data-tool=select]'); A.wait_for_timeout(200)
    nano_click(modifiers=['Shift']); A.click('#tokens .token.tiny', modifiers=['Shift']); A.wait_for_timeout(300)
    A.click('#tokens .token.tiny', button='right'); A.wait_for_timeout(300)
    print('voce:',A.inner_text('#tokMenu .tmItem[data-cat=grpMk]')); A.click('#tokMenu .tmItem[data-cat=grpMk]'); A.wait_for_timeout(1200)
    A.keyboard.press('Escape'); A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('move')})()"); A.wait_for_timeout(200)
    g=db('Gatto'); m=db('Marco il Nano'); print('gruppo:',bool(g.get('grp')) and g.get('grp')==m.get('grp'),'| icona 🔗:',A.locator('#tokens .token .grpMark:not([hidden])').count())
    assert g.get('grp') and g.get('grp')==m.get('grp')
    B.wait_for_timeout(800); A.screenshot(path=OUT+'gruppo_gm.png')
    # il giocatore muove il nano: il gatto segue
    drag(B,'Marco il Nano',2,1); print('giocatore muove il nano:',xy('Marco il Nano'),xy('Gatto')); assert xy('Gatto')==(xy('Marco il Nano')[0]+0.5,xy('Marco il Nano')[1])
    # e può trascinare anche il gatto (non suo) perché è nel suo gruppo: a caselle intere
    drag(B,'.tiny',1,1); print('giocatore muove il gatto:',xy('Marco il Nano'),xy('Gatto')); assert xy('Gatto')==(xy('Marco il Nano')[0]+0.5,xy('Marco il Nano')[1]) and xy('Marco il Nano')==(mx+3,my+2)
    B.screenshot(path=OUT+'gruppo_pl.png')
    # il Master muove il gruppo, poi con Ctrl solo il gatto
    drag(A,'Marco il Nano',0,1); print('Master muove il gruppo:',xy('Marco il Nano'),xy('Gatto'))
    n=xy('Marco il Nano'); drag(A,'.tiny',-0.5,0.5,alt=True); print('Master con Ctrl solo il gatto:',xy('Marco il Nano'),xy('Gatto')); assert xy('Marco il Nano')==n and xy('Gatto')==(n[0],n[1]+0.5)
    # 3D: si vedono tutte e due
    A.click('#view3dBtn'); A.wait_for_timeout(4000); print('3D sagome:',A.evaluate("(async()=>{const m=await import('/js/gioco/modelli3d.js');return Object.keys(m.v3.standees).length})()")); A.screenshot(path=OUT+'gruppo_3d.png'); A.click('#view3dBtn'); A.wait_for_timeout(1500)
    # sciogli
    nano_click(button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=grpOff]'); A.wait_for_timeout(1200)
    print('sciolto:',repr(db('Gatto').get('grp')),repr(db('Marco il Nano').get('grp'))); assert not db('Gatto').get('grp') and not db('Marco il Nano').get('grp')
    n=xy('Marco il Nano'); drag(B,'Marco il Nano',1,0); print('dopo: il nano va da solo',xy('Marco il Nano'),'gatto',xy('Gatto')); assert xy('Gatto')==(n[0],n[1]+0.5)
    # colore scelto dal Master = colore del contorno; ↺ torna al predefinito
    A.click('[data-pane=pTok]'); (A.locator('#tlist .titem.sel:has-text("Gatto")').count() or A.click('#tlist .titem:has-text("Gatto")')); A.wait_for_timeout(400)
    A.evaluate("(()=>{const c=document.getElementById('eColor');c.value='#2266ff';c.dispatchEvent(new Event('change'))})()"); A.wait_for_timeout(900)
    print('contorno scelto:',bc('Gatto')); assert bc('Gatto')=='rgb(34, 102, 255)'
    A.click('#eColorDef'); A.wait_for_timeout(900); print('predefinito:',bc('Gatto')); assert bc('Gatto')=='rgb(210, 59, 59)'
    # barra dei PF della creatura: 🙈 la toglie dalla mappa anche al Master
    pf=lambda: A.evaluate("[...document.querySelectorAll('#tokens .token')].find(e=>e.textContent.includes('Gatto')).querySelectorAll('.bars b').length")
    n1=pf(); A.click('#hpRow .bvis'); A.wait_for_timeout(1000); n2=pf(); print('barre del gatto:',n1,'→',n2,A.inner_text('#hpRow .bvis')); assert n1==1 and n2==0
    A.click('#hpRow .bvis'); A.wait_for_timeout(1000); assert pf()==1
    # durante il trascinamento la minuscola resta sopra
    print('z-index minuscola trascinata:',A.evaluate("(()=>{const e=document.querySelector('#tokens .token.tiny');e.classList.add('dragging');const z=getComputedStyle(e).zIndex;e.classList.remove('dragging');return z})()")); 
    # gruppo di tre: il Master lo trascina e tutti arrivano spostati della stessa quantità
    newtok('Lupo'); A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('select')})()"); A.wait_for_timeout(200)
    nano_click(modifiers=['Shift']); A.click('#tokens .token:has-text("Lupo")', modifiers=['Shift'])
    A.click('#tokens .token.tiny', modifiers=['Shift']); A.wait_for_timeout(300)
    A.click('#tokens .token:has-text("Lupo")', button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=grpMk]'); A.wait_for_timeout(1200)
    A.keyboard.press('Escape'); A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('move')})()"); A.wait_for_timeout(200)
    before={nm:xy(nm) for nm in ['Marco il Nano','Lupo','Gatto']}
    drag(A,'Lupo',2,-1); after={nm:xy(nm) for nm in before}; print('gruppo di 3:',before,'→',after)
    assert all(after[k]==(before[k][0]+2,before[k][1]-1) for k in before)
    # togli dal gruppo (con tre pedine) e annulla
    A.click('#tokens .token:has-text("Lupo")', button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=grpOut]'); A.wait_for_timeout(1200)
    print('Lupo fuori:',repr(db('Lupo').get('grp')),'altri insieme:',db('Gatto').get('grp')==db('Marco il Nano').get('grp')!=None); assert not db('Lupo').get('grp') and db('Gatto').get('grp')
    A.keyboard.press('Control+z'); A.wait_for_timeout(900); print('annulla: Lupo di nuovo nel gruppo',db('Lupo').get('grp')==db('Gatto').get('grp')); assert db('Lupo').get('grp')==db('Gatto').get('grp')
    A.click('#tokens .token:has-text("Lupo")', button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=grpOff]'); A.wait_for_timeout(1200)
    # taglia di nuovo normale: torna su una casella intera
    A.click('[data-pane=pTok]'); (A.locator('#tlist .titem.sel:has-text("Gatto")').count() or A.click('#tlist .titem:has-text("Gatto")')); A.wait_for_timeout(400); A.select_option('#eSize','1'); A.wait_for_timeout(900); print('gatto taglia 1:',xy('Gatto'))
    print('errori',errs); b.close()
