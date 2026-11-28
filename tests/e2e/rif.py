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
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.route('https://example.com/**', lambda r: r.fulfill(path=QUI+'/prova.png', headers={'Content-Type':'image/png'})); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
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


    def ppl(pg): return pg.evaluate("[...document.querySelectorAll('#people .pp')].map(e=>[e.innerText.trim(), e.classList.contains('on')])")
    A.wait_for_timeout(800)
    print('chi è al tavolo (Master):',ppl(A),'| (giocatore):',ppl(B))
    print('giocatore: scheda Note',B.is_visible('.tab[data-pane=pNotes]'),'| Master:',A.is_visible('.tab[data-pane=pNotes]'))
    A.click('.tab[data-pane=pNotes]'); A.fill('#notes','Il cultista nasconde la chiave nel sarcofago.'); A.wait_for_timeout(2200)
    print('note:',A.inner_text('#notesState'),'| db',[v.get('text') for k,v in A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb))") if k.endswith('/gm/notes')])
    A.reload(); A.wait_for_timeout(2500); A.click('.tab[data-pane=pNotes]'); print('dopo ricarica:',A.input_value('#notes'))
    # mappa da link e rimuovi
    A.click('.tab[data-pane=pMap]'); print('rimuovi visibile senza mappa:',A.is_visible('#mapDel'))
    A.fill('#mapUrl','http://example.com/x.png'); A.click('#mapUrlBtn'); A.wait_for_timeout(300); print('http rifiutato:',A.inner_text('#toast'))
    A.fill('#mapUrl','https://example.com/mappa.png'); A.click('#mapUrlBtn'); A.wait_for_timeout(1500)
    print('da link:',A.inner_text('#mapState'),'| img',A.evaluate("document.getElementById('mapImg').getAttribute('src')"),'| giocatore img',B.evaluate("document.getElementById('mapImg').getAttribute('src')"))
    # carica un file, poi rimuovi: il file si cancella
    A.set_input_files('#mapFile',QUI+'/prova.png'); A.wait_for_timeout(2000)
    print('file caricato:',A.inner_text('#mapState'),'| file storage',[k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeSt||'{}'))") if '/maps/' in k])
    A.click('#mapDel'); A.click('#mapDel'); A.wait_for_timeout(1200)
    print('rimossa:',A.inner_text('#mapState'),'| file storage',[k for k in A.evaluate("Object.keys(JSON.parse(localStorage.fakeSt||'{}'))") if '/maps/' in k],'| giocatore vede img',B.evaluate("!document.getElementById('mapImg').hidden"))
    # il giocatore chiude la pagina
    B.close(); A.wait_for_timeout(1000)
    print('giocatore uscito, Master vede:',ppl(A))
    A.screenshot(path=OUT+'rif.png')
    print('errori',errs); b.close()
