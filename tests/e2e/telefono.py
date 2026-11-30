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
# Telefono: oggetti di scena (pannello chiudibile, barra dell'oggetto dentro lo schermo, cestino), versione e tiri
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); errs=[]
    ctx=b.new_context(viewport={'width':400,'height':820}, has_touch=True, is_mobile=True, device_scale_factor=2)
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    # pulsanti della mappa: colonna di icone a sinistra
    ics=A.evaluate("[...document.querySelectorAll('#toolbar > .tb, #toolbar > .tbwrap > .tb, #toolbar > .selWrap')].filter(b=>b.offsetParent).map(b=>(b.dataset.ic||b.textContent).trim()+':'+b.offsetWidth)")
    print('icone:',ics); assert all(x.endswith(':40') for x in ics if not x.startswith('«'))
    A.screenshot(path=OUT+'tel_icone.png')
    A.tap('#toolBtn'); A.wait_for_timeout(300); mb=A.locator('#toolMenu').bounding_box(); tb=A.locator('#toolbar').bounding_box()
    print('menu strumenti a destra della colonna:',round(mb['x']),'>',round(tb['x']+tb['width'])); assert mb['x']>=tb['x']+tb['width']
    A.screenshot(path=OUT+'tel_icone_menu.png'); A.tap('#toolBtn'); A.wait_for_timeout(200)
    print('↶ ↷ nella colonna:',A.is_visible('#undoBtn'),A.is_visible('#redoBtn')); assert A.is_visible('#undoBtn')
    A.tap('#railBtn'); A.wait_for_timeout(200); vis=A.evaluate("[...document.querySelectorAll('#toolbar > *')].filter(b=>b.offsetParent).map(b=>b.id)"); print('ridotta:',vis); assert vis==['railBtn']
    A.reload(); A.wait_for_timeout(1500); print('ridotta anche dopo ricarica:',A.evaluate("document.getElementById('toolbar').classList.contains('railMin')")); A.tap('#railBtn'); A.wait_for_timeout(200)
    # scena: il pulsante 🎬 apre la scelta (select trasparente sopra l'icona)
    print('scena:',A.evaluate("(()=>{const w=document.querySelector('.selWrap'),s=document.getElementById('sceneSel');return [w.dataset.ic,!w.hidden,Math.round(s.getBoundingClientRect().width)]})()"))
    print('icona vista (assi):',A.evaluate("getComputedStyle(document.getElementById('view3dBtn'),'::before').maskImage.slice(0,30)"))
    A.tap('#toolBtn'); A.wait_for_timeout(200); A.locator('#toolMenu .mgrp[data-g=props] .mhead').tap(); A.wait_for_timeout(200); A.locator('#toolMenu [data-tool=props]').tap(); A.wait_for_timeout(400)
    vr=A.locator('#viewport').bounding_box(); pr=A.locator('#propPanel').bounding_box(); tb=A.locator('#toolBtn').bounding_box()
    print('pannello:',pr,tb,'| in fondo alla mappa:',round(pr['y']+pr['height']),'≤',round(vr['y']+vr['height']),'| non copre il pulsante strumenti:',pr['y']>tb['y']+tb['height'])
    assert pr['y']>tb['y']+tb['height'] and pr['y']+pr['height']<=vr['y']+vr['height']+1
    # sul telefono si piazza solo da PC in 3D: qui un oggetto lo mette il codice, poi lo si tocca per selezionarlo
    x,y=vr['x']+vr['width']*0.9, vr['y']+vr['height']*0.3
    A.evaluate("(async()=>{const m=await import('/js/gioco/oggetti.js');const s=await import('/js/gioco/stato.js');const c=s.S.cam,vr=document.getElementById('viewport').getBoundingClientRect();const wx=(%f-vr.left-c.x)/c.z,wy=(%f-vr.top-c.y)/c.z;m.build.setKind('colonna');const [px,py]=m.build.snap('colonna',0,1,wx,wy);m.build.place(px,py);m.build.setKind(null)})()"%(x,y)); A.wait_for_timeout(800)
    A.mouse.click(x,y); A.wait_for_timeout(500)
    r=A.evaluate("(()=>{const r=document.getElementById('propSel').getBoundingClientRect();return [r.left,r.right,innerWidth,!document.getElementById('propSel').hidden]})()"); print('barra dell\'oggetto:',[round(v) if type(v)!=bool else v for v in r]); assert r[3] and r[0]>=0 and r[1]<=r[2]
    A.screenshot(path=OUT+'tel_oggetti.png')
    A.tap('#psD'); A.wait_for_timeout(800); n=A.evaluate("Object.keys(JSON.parse(localStorage.fakeDb)).filter(k=>k.includes('/props/')).length"); print('oggetti dopo il cestino:',n); assert n==0
    A.tap('#ppClose'); A.wait_for_timeout(300); print('pannello chiuso con ✕:',not A.is_visible('#propPanel'),'| strumento',A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tool})()")); assert not A.is_visible('#propPanel')
    # versione e riquadri dei tiri sopra il pannello, non sui comandi dei dadi
    A.click('#rollGo'); A.wait_for_timeout(1000)
    side=A.locator('#side').bounding_box()['y']; vb=A.locator('#verBadge').bounding_box(); rp=A.locator('#rollPops').bounding_box()
    print('versione e tiri sopra il pannello:',round(vb['y']+vb['height']),round(rp['y']+rp['height']),'≤',round(side)); assert vb['y']+vb['height']<=side+1 and rp['y']+rp['height']<=side+1
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(600); A.fill('#eName','Marco'); A.press('#eName','Tab'); A.uncheck('#eHid'); A.wait_for_timeout(700)
    A.click('#view3dBtn'); A.wait_for_timeout(4000); A.screenshot(path=OUT+'tel_icone_3d.png')
    # 3D col dito: primo tocco = casella e metri, secondo tocco sulla stessa casella = la pedina ci va
    tid_=A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tokens[0].id})()")
    A.select_option('#viewSel', tid_); A.wait_for_timeout(1500)
    pos="(async()=>{const m=await import('/js/gioco/stato.js');return [m.S.tokens[0].x,m.S.tokens[0].y]})()"
    hl="(async()=>{const m=await import('/js/gioco/modelli3d.js');return m.v3.hl?[m.v3.hl.on,m.v3.hlGrp.visible,m.v3.hl.target]:null})()"
    p0=A.evaluate(pos); vr=A.locator('#viewport').bounding_box(); tx,ty=vr['x']+vr['width']*0.55, vr['y']+vr['height']*0.8
    A.tap('#c3d', position={'x':tx-vr['x'],'y':ty-vr['y']}); A.wait_for_timeout(700)
    h1=A.evaluate(hl); print('primo tocco:',h1,'| pedina',A.evaluate(pos)); assert h1 and h1[0] and h1[1] and A.evaluate(pos)==p0
    A.screenshot(path=OUT+'tel_3d_casella.png')
    if h1[2] and 'steps' in h1[2]:
        A.tap('#c3d', position={'x':tx-vr['x'],'y':ty-vr['y']}); A.wait_for_timeout(1500)
        p1=A.evaluate(pos); print('secondo tocco: pedina',p0,'→',p1); assert p1==[h1[2]['x'],h1[2]['y']]
    print('3D icone:',A.evaluate("[...document.querySelectorAll('#toolbar > .tb')].filter(b=>b.offsetParent).map(b=>b.dataset.ic||b.textContent.trim())"))
    print('errori',errs); b.close()
