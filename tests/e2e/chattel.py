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
# Telefono: pannello a tutto schermo e chat: chat del tavolo, chat segrete del Master, /r, dispense
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':400,'height':820}, has_touch=True, is_mobile=True, device_scale_factor=2); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    side=lambda: A.evaluate("(()=>{const r=document.getElementById('side').getBoundingClientRect();return [Math.round(r.top),Math.round(r.height)]})()")
    s0=side(); A.tap('#sideFullBtn'); A.wait_for_timeout(300); s1=side(); txt=A.inner_text('#sideFullBtn')
    print('pannello:',s0,'→ tutto schermo',s1,txt); assert s0[0]>300 and s1[0]==0 and s1[1]>=800 and txt=='⤡'
    A.screenshot(path=OUT+'chattel_full.png'); A.tap('#sideFullBtn'); A.wait_for_timeout(300); print('di nuovo sotto:',side()); assert side()[0]>300
    # chat: toccando il campo il pannello si allarga, si scrive e si invia
    A.tap('.tab[data-pane=pChat]'); A.wait_for_timeout(300)
    A.tap('#chatText'); A.wait_for_timeout(300); print('mentre si scrive:',side(),A.evaluate("document.body.className")); assert side()[0]==0
    A.keyboard.type('ciao a tutti'); A.tap('#chatForm button'); A.wait_for_timeout(900)
    msgs=A.evaluate("[...document.querySelectorAll('#chatLog .cmsg')].map(m=>m.innerText)"); print('messaggi:',msgs); assert any('ciao a tutti' in m for m in msgs)
    A.evaluate("document.activeElement.blur()"); A.wait_for_timeout(600); print('dopo la tastiera:',side()); assert side()[0]>300
    A.screenshot(path=OUT+'chattel.png')
    print('errori',errs); b.close()
