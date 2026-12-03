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
# Blocco 13: chat del tavolo, chat segrete del Master, /r, dispense
QUI=os.path.dirname(os.path.abspath(__file__))
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    C=ctx.new_page(); C.on('pageerror',lambda e:errs.append('C '+str(e))); routes(C); C.goto(url); C.wait_for_timeout(500); reg(C,'Anna','a@t.it'); C.click('#joinBtn'); C.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200); C.click('#playLink'); C.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop(),_k:k},v))"%c)
    def log(pg): return pg.evaluate("[...document.querySelectorAll('#chatLog .cmsg')].map(m=>m.innerText.replace(/\\s+/g,' ').trim())")
    def tabs(pg): return pg.evaluate("[...document.querySelectorAll('#chatTabs .chatTab')].map(m=>m.innerText.replace(/\\s+/g,' ').trim())")
    def say(pg,t): pg.fill('#chatText',t); pg.press('#chatText','Enter'); pg.wait_for_timeout(900)
    # ---- chat del tavolo
    A.click('.tab[data-pane=pChat]'); B.click('.tab[data-pane=pChat]'); A.wait_for_timeout(300)
    say(A,'Entrate nella cripta, c\'è odore di zolfo https://esempio.it')
    print('Marco vede:',log(B)); assert 'odore di zolfo' in log(B)[0]
    print('link cliccabile:',B.locator('#chatLog a[href="https://esempio.it"]').count()==1)
    badge=C.inner_text('#chatBadge') if C.is_visible('#chatBadge') else ''; pop=C.evaluate("[...document.querySelectorAll('#rollPops .cpop')].map(p=>p.innerText.replace(/\\s+/g,' '))")
    print('Anna (su un\'altra scheda): numero',badge,'| riquadro',pop); assert badge=='1' and pop and 'zolfo' in pop[0]
    C.locator('#rollPops .cpop').first.click(); C.wait_for_timeout(400); print('clic sul riquadro → chat aperta:',C.is_visible('#chatLog'),'| numero sparito',not C.is_visible('#chatBadge')); assert C.is_visible('#chatLog') and not C.is_visible('#chatBadge')
    say(B,'Controllo se ci sono trappole')
    # /r dalla chat
    say(B,'/r 1d20+2 Indagare'); r=[x for x in col(A,'rolls') if x.get('label')=='Indagare']; print('/r → tiro:',[(x['formula'],x['total']) for x in r]); assert len(r)==1
    print('il /r non finisce tra i messaggi:',len(col(A,'chat'))==2); assert len(col(A,'chat'))==2
    # ---- chat segreta del Master con Marco
    A.click('#chatAdd'); A.wait_for_timeout(200); A.locator('#chatNewList .grpRow:has-text("Marco") input').check(); A.click('#chatNewGo'); A.wait_for_timeout(800)
    print('Master, linguette:',tabs(A)); say(A,'Senti una voce nella tua testa…')
    B.wait_for_timeout(1500); print('Marco, linguette:',tabs(B),B.evaluate("[...document.querySelectorAll('#rollPops .cpop')].map(p=>p.innerText)"),B.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('tv_chatseen')).map(k=>k.slice(-12)+'='+localStorage[k])")); assert any('🔒 Master' in t and '1' in t for t in tabs(B))
    print('Anna, linguette:',tabs(C)); assert not any('🔒' in t and 'Master' in t and 'Marco' in t for t in tabs(C)) and len([t for t in tabs(C) if t.startswith('🔒 Master')])==0
    B.locator('#chatTabs .chatTab:has-text("🔒 Master")').click(); B.wait_for_timeout(300); print('Marco nella chat segreta:',log(B)); assert 'voce nella tua testa' in log(B)[0]
    say(B,'Chi sei?'); A.wait_for_timeout(400); print('Master riceve:',log(A)); assert any('Chi sei?' in m for m in log(A))
    say(B,'/r 1d20 Saggezza'); g=[x for x in col(A,'gmRolls') if x.get('label')=='Saggezza']; print('/r nella chat segreta → tiro segreto:',len(g)==1); assert len(g)==1
    th=col(A,'threads'); print('chat segrete nel database:',[(t['_id'][:6],t['members']) for t in th])
    # Anna scrive in privato al Master
    C.click('#chatAdd'); C.wait_for_timeout(600); say(C,'Rubo la gemma mentre nessuno guarda')
    A.wait_for_timeout(500); print('Master, linguette:',tabs(A)); assert any('Anna' in t for t in tabs(A))
    print('Marco non vede la chat di Anna:',not any('Anna' in t for t in tabs(B))); assert not any('Anna' in t for t in tabs(B))
    A.screenshot(path=OUT+'chat_gm.png'); B.screenshot(path=OUT+'chat_marco.png')
    # ---- dispense
    A.click('.tab[data-pane=pNotes]'); A.wait_for_timeout(300); A.click('#hoNew'); A.wait_for_timeout(200)
    A.fill('#hoTitle','Lettera del barone'); A.fill('#hoTextIn','Venite al castello prima del tramonto.')
    A.set_input_files('#hoFile',QUI+'/mappa_prova.jpg'); A.wait_for_timeout(2500); print('immagine caricata:',A.locator('#hoEd .hoImgRow img').count()==1)
    A.click('#hoSave'); A.wait_for_timeout(800); print('dispense:',A.inner_text('#hoList').replace('\n',' | ')[:120])
    A.click('[data-show]'); A.wait_for_timeout(300); A.uncheck('.hoShow .hoAll'); A.locator('.hoShow .grpRow:has-text("Anna") .hoTo').check(); A.click('.hoGo'); A.wait_for_timeout(1500)
    print('Anna: finestra aperta',C.is_visible('#hoWin'),'|',C.inner_text('#hoWin .hoWHead'),'| immagine',C.locator('#hoWin .hoImg').count()); assert C.is_visible('#hoWin') and 'barone' in C.inner_text('#hoWin')
    print('Marco non la riceve:',not B.is_visible('#hoWin'),'| elenco',B.is_visible('#hoRecv')); assert not B.is_visible('#hoWin') and not B.is_visible('#hoRecv')
    C.screenshot(path=OUT+'chat_dispensa.png')
    C.click('#hoX'); C.wait_for_timeout(200); print('Anna, dispense ricevute:',C.inner_text('#hoRecv').replace('\n',' | '))
    print('stato per il Master:',A.inner_text('#hoList .hoLive'))
    A.click('[data-hide]'); A.wait_for_timeout(1200); print('ritirata: elenco di Anna',C.is_visible('#hoRecv')); assert not C.is_visible('#hoRecv')
    # mostrata a tutti
    A.click('[data-show]'); A.wait_for_timeout(300); A.click('.hoGo'); A.wait_for_timeout(1500); print('a tutti: Marco',B.is_visible('#hoWin'),'Anna',C.is_visible('#hoWin')); assert B.is_visible('#hoWin') and C.is_visible('#hoWin')
    # ---- il Master svuota la chat del tavolo
    A.click('.tab[data-pane=pChat]'); A.locator('#chatTabs .chatTab').first.click(); A.wait_for_timeout(200)
    A.click('#chatClear'); A.wait_for_timeout(200); A.click('#chatClear'); A.wait_for_timeout(1200)
    print('chat svuotata:',len(col(A,'chat')),'| Marco vede',log(B) if B.is_visible('#chatLog') else '-'); assert len(col(A,'chat'))==0
    print('errori',errs); b.close()
