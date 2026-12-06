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
# Vista 3D sul PC: telecamera e ⚙️ nella barra in alto, sulla stessa riga degli altri pulsanti; niente riquadro
# ⚙️ Impostazioni (tema, mappa, animazioni, audio, comandi), schede in ordine d'uso, scheda Mappa a scomparsa
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    tabs=A.evaluate("[...document.querySelectorAll('#tabs .tab')].map(t=>t.dataset.pane)"); print('schede:',tabs)
    assert tabs==['pDice','pChat','pTok','pDiary','pNotes','pMap','pBest','pMusic']
    print('Mostra/nascondi tolto dal menu:',A.locator('#toolMenu [data-g=view]').count()==0); assert A.locator('#toolMenu [data-g=view]').count()==0
    A.screenshot(path=OUT+'imp_2d.png')
    # finestra
    A.click('#setBtn'); A.wait_for_timeout(200); assert A.is_visible('#setWin') and A.is_visible('#themeSel')
    A.select_option('#themeSel','light'); A.wait_for_timeout(200); th=A.evaluate("document.documentElement.dataset.theme"); print('tema:',th); assert th=='light'
    A.screenshot(path=OUT+'imp_aspetto.png')
    A.click('.setNav [data-s=map]'); A.wait_for_timeout(100); A.screenshot(path=OUT+'imp_mappa.png')
    A.click('.setNav [data-s=anim]'); A.wait_for_timeout(100)
    A.click('#animFireBtn'); A.wait_for_timeout(100)
    st=A.evaluate("import('/js/gioco/animazioni.js').then(m=>[m.animOn(),m.animOn('fire'),m.animOn('fx')])"); print('animazioni (tutte, fuoco, aree):',st); assert st==[True,False,True]
    A.screenshot(path=OUT+'imp_anim.png')
    A.click('#animBtn'); A.wait_for_timeout(100); st=A.evaluate("import('/js/gioco/animazioni.js').then(m=>[m.animOn(),m.animOn('fx')])"); print('tutte spente:',st); assert st==[False,False]
    A.click('.setNav [data-s=audio]'); A.wait_for_timeout(100); assert A.is_visible('#volM'); A.screenshot(path=OUT+'imp_audio.png')
    A.click('.setNav [data-s=keys]'); A.wait_for_timeout(100); A.screenshot(path=OUT+'imp_comandi.png')
    A.keyboard.press('Escape'); A.wait_for_timeout(150); assert A.is_hidden('#setWin')
    A.click('#setBtn'); A.wait_for_timeout(150); print('riapre l\'ultima sezione:',A.is_visible('.setKeys')); assert A.is_visible('.setKeys')
    A.mouse.click(10,10); A.wait_for_timeout(150); assert A.is_hidden('#setWin')
    # scheda Mappa: sezioni a scomparsa, una aperta per volta, ricordata
    A.click('[data-pane=pMap]'); A.wait_for_timeout(200)
    op=A.evaluate("[...document.querySelectorAll('#pMap details.mapSec')].map(d=>[d.dataset.k,d.open])"); print('sezioni Mappa:',op); assert [k for k,o in op if o]==['scene']
    A.click('#pMap details.mapSec[data-k=luce] > summary'); A.wait_for_timeout(150)
    op=A.evaluate("[...document.querySelectorAll('#pMap details.mapSec')].filter(d=>d.open).map(d=>d.dataset.k)"); print('aperta Luce:',op); assert op==['luce']
    A.screenshot(path=OUT+'imp_mappa_scheda.png')
    A.reload(); A.wait_for_timeout(1500); A.click('[data-pane=pMap]'); A.wait_for_timeout(200)
    op=A.evaluate("[...document.querySelectorAll('#pMap details.mapSec')].filter(d=>d.open).map(d=>d.dataset.k)"); print('dopo ricarica:',op); assert op==['luce']
    print('errori',errs); assert not errs; b.close()
