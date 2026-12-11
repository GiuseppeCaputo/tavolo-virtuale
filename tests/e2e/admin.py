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
    assert A.is_hidden('#adminLink'), 'il collegamento Amministrazione non deve vederlo un utente qualsiasi'
    A.click('#playLink'); A.wait_for_timeout(1500)                  # Giuseppe al tavolo: manda il segnale
    sig=A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.startsWith('attivita/')).map(([k,v])=>[v.name,v.where,v.tname,v.dev])"); print('segnale:',sig)
    assert ['Giuseppe','tavolo','La Cripta','computer'] in sig, sig
    # un utente qualsiasi che apre la pagina: niente dati
    A.goto('http://localhost:8123/admin.html'); A.wait_for_timeout(1200)
    assert A.is_visible('#adNo') and A.is_hidden('#adUi')
    # l'amministratore (il suo UID)
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B)
    B.goto('http://localhost:8123/'); B.evaluate("""(()=>{const u=JSON.parse(localStorage.fakeUsers||'{}');u['admin@t.it']={uid:'0CFIW3CrgYf5SarZ20jd1mJEPII3',email:'admin@t.it',pass:'segreta1',displayName:'Admin'};localStorage.fakeUsers=JSON.stringify(u);sessionStorage.setItem('fakeCur','0CFIW3CrgYf5SarZ20jd1mJEPII3');})()""")
    B.reload(); B.wait_for_timeout(1500)
    assert B.is_visible('#adminLink')
    B.click('#adminLink'); B.wait_for_timeout(2000)
    nums=B.inner_text('#adNums'); onl=B.inner_text('#adOnline'); us=B.inner_text('#adUsers'); ta=B.inner_text('#adTables')
    print('numeri:',nums.replace('\n',' | ')); print('in linea:',onl); print('tavoli:',ta.replace('\n',' | '))
    assert 'Giuseppe' in onl and 'La Cripta' in onl and 'Giuseppe' in us and 'La Cripta' in ta, (onl,us,ta)
    B.click('#adUsers th[data-sort="u:name"]'); B.wait_for_timeout(200)
    B.screenshot(path=OUT+'admin.png', full_page=True)
    print('errori',errs); assert not errs; b.close()
