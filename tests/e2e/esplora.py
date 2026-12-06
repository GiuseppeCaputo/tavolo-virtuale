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
    import re as _re
    pg.click('#toolBtn'); pg.wait_for_timeout(100)
    m=_re.match(r"\[data-tool=wall\]\[data-wt=(\w+)\]",sel)
    if not pg.is_visible('#wallType' if m else sel): pg.click('.mgrp[data-g=walls] .mhead')
    if m: pg.select_option('#wallType',m.group(1)); pg.click('#wallUse')
    else: pg.click(sel)
    pg.wait_for_timeout(100)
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
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()


    # ---- Nebbia «Esplorazione» e «Memoria»: la nebbia si toglie dove le pedine dei giocatori vedono
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    dark=lambda P,cx,cy: P.evaluate("([x,y])=>{const c=document.getElementById('lightCv');if(!c.style.width)return 0;const b=c.width/parseFloat(c.style.width);return c.getContext('2d').getImageData(Math.floor(x*b),Math.floor(y*b),1,1).data[3]}",[ox+(cx+.5)*gs,oy+(cy+.5)*gs])
    fogpx=lambda P,cx,cy: P.evaluate("([x,y])=>document.getElementById('fogCv').getContext('2d').getImageData(Math.floor(x),Math.floor(y),1,1).data[3]",[ox+(cx+.5)*gs,oy+(cy+.5)*gs])
    seen=lambda: (col(A,'fog') and [f.get('c',[]) for f in col(A,'fog') if f['_id']=='seen'] or [[]])[0]
    def vis(nm):
        tid=[t['_id'] for t in col(A,'tokens')+col(A,'gmTokens') if not t.get('owner')][0]   # l'orco (unica pedina senza proprietario)
        return B.evaluate("i=>{const e=document.querySelector('#tokens .token[data-id=\"'+i+'\"]');return !!e&&!e.classList.contains('inDark')}",tid)
    # un corridoio chiuso da un muro con una porta: a sinistra Brakkar con la torcia, a destra (oltre il muro) un orco
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all([
      f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{t:'wall',x1:ox+12*gs,y1:oy+0*gs,x2:ox+12*gs,y2:oy+5*gs,open:false,locked:false}),
      f.setDoc(f.doc(f.db,...s.sp('walls','d1')),{t:'door',x1:ox+12*gs,y1:oy+5*gs,x2:ox+12*gs,y2:oy+6*gs,open:false,locked:false}),
      f.setDoc(f.doc(f.db,...s.sp('walls','w2')),{t:'wall',x1:ox+12*gs,y1:oy+6*gs,x2:ox+12*gs,y2:oy+16*gs,open:false,locked:false})]))""",[ox,oy,gs])
    A.evaluate("""([u])=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Brakkar',color:'',x:6,y:5,size:1,owner:u,hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene,luce:{b:6,d:6}},{name:'Orco',color:'',x:16,y:5,size:1,owner:'',hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene}]))""",[uid]); A.wait_for_timeout(1200)
    A.click('[data-pane=pMap]'); A.check('#dynOn'); A.wait_for_timeout(500); A.select_option('#lightLevel','buia'); A.wait_for_timeout(500)
    A.select_option('#fogMode','esplora'); A.wait_for_timeout(1500)
    print('esplorazione: riga Azzera',A.is_visible('#fogExplReset')); assert A.is_visible('#fogExplReset')
    s1=seen(); print('caselle esplorate:',len(s1),'| (6,5)',('6,5' in s1),'(9,5)',('9,5' in s1),'| oltre il muro (14,5)',('14,5' in s1),'| lontano (6,14)',('6,14' in s1))
    assert '6,5' in s1 and '9,5' in s1 and '14,5' not in s1 and '6,14' not in s1
    print('giocatore: nebbia (fogCv) vicino',fogpx(B,8,5),'| oltre il muro',fogpx(B,14,5),'| orco visibile',vis('Orco')); assert fogpx(B,8,5)==0 and fogpx(B,14,5)>200 and not vis('Orco')
    # il giocatore si sposta nel buio (la nebbia non lo ferma) e apre la porta: la stanza oltre si scopre, l'orco si vede
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens)")
    A.evaluate("""()=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.updateDoc(f.doc(f.db,...s.sp('walls','d1')),{open:true}))"""); A.wait_for_timeout(300)
    t=[t for t in col(A,'tokens') if t.get('owner')][0]
    A.evaluate("([id])=>import('/js/gioco/pedine.js').then(m=>import('/js/gioco/stato.js').then(s=>m.moveTo(s.S.tokens.find(t=>t.id===id),11,5)))",[t['_id']]); A.wait_for_timeout(1800)
    s2=seen(); print('porta aperta e pedina vicino: (14,5) esplorata',('14,5' in s2),'| orco visibile',vis('Orco')); assert '14,5' in s2 and vis('Orco')
    # torna indietro e chiude la porta: la stanza resta scoperta in penombra, l'orco sparisce
    A.evaluate("([id])=>import('/js/gioco/pedine.js').then(m=>import('/js/gioco/stato.js').then(s=>m.moveTo(s.S.tokens.find(t=>t.id===id),4,5)))",[t['_id']]); A.wait_for_timeout(600)
    A.evaluate("""()=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.updateDoc(f.doc(f.db,...s.sp('walls','d1')),{open:false}))"""); A.wait_for_timeout(1500)
    pen=dark(B,14,5); print('stanza già vista, ora fuori vista: penombra',pen,'| nebbia',fogpx(B,14,5),'| orco visibile',vis('Orco'),'| mai vista (20,14):',dark(B,20,14))
    assert 160<=pen<=200 and fogpx(B,14,5)==0 and not vis('Orco') and dark(B,20,14)==255
    B.screenshot(path=OUT+'esplora_penombra.png')
    # vista condivisa: un compagno (Luca) con la torcia nella stanza oltre la porta chiusa vede l'orco
    A.evaluate("""()=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',s.tid,'members','luca'),{role:'player',name:'Luca',ts:1}))"""); A.wait_for_timeout(500)
    A.evaluate("""()=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Luca',color:'',x:14,y:7,size:1,owner:'luca',hp:20,maxHp:20,bars:[],hidden:false,scene:s.S.scene,luce:{b:6,d:6}}]))"""); A.wait_for_timeout(1500)
    print('vista separata: Marco vede l\'orco',vis('Orco')); assert not vis('Orco')
    A.click('[data-pane=pMap]'); A.check('#sharedOn'); A.wait_for_timeout(1200)
    print('vista condivisa: Marco vede l\'orco',vis('Orco')); assert vis('Orco')
    A.uncheck('#sharedOn'); A.wait_for_timeout(1000); assert not vis('Orco')
    luca=[t['_id'] for t in col(A,'tokens') if t.get('owner')=='luca'][0]
    A.evaluate("([id])=>import('/js/gioco/pedine.js').then(m=>m.deleteTokens?m.deleteTokens([id]):null)",[luca]); A.wait_for_timeout(300)
    A.evaluate("""([id])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['tokens','tokenPriv'].map(c=>f.deleteDoc(f.doc(f.db,'tables',s.tid,c,id)))))""",[luca]); A.wait_for_timeout(1200)
    # Memoria: le zone già viste restano scoperte
    A.select_option('#fogMode','memoria'); A.wait_for_timeout(1200)
    print('memoria: stanza già vista',dark(B,14,5),'| orco visibile',vis('Orco'),'| mai vista',dark(B,20,14)); assert dark(B,14,5)==0 and not vis('Orco') and dark(B,20,14)==255
    B.screenshot(path=OUT+'esplora_memoria.png')
    # il Master ricopre una casella esplorata col pennello: sparisce anche dalle esplorate
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('cover'))"); A.wait_for_timeout(100)
    A.evaluate("()=>{document.getElementById('brush').value='1'}")
    x,y=scr(A,ox+14.5*gs,oy+5.5*gs); A.mouse.click(x,y); A.wait_for_timeout(900)
    print('coperta dal Master: (14,5) esplorata',('14,5' in seen()),'| nebbia per il giocatore',fogpx(B,14,5)); assert '14,5' not in seen() and fogpx(B,14,5)>200
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('move'))")
    # azzera l'esplorazione
    A.click('[data-pane=pMap]'); A.click('#fogExplReset'); A.click('#fogExplReset'); A.wait_for_timeout(1500)
    s3=seen(); print('azzerata: caselle esplorate',len(s3),'(si rifanno subito quelle che la pedina vede)'); assert len(s3)<len(s2) and '15,5' not in s3 and '4,5' in s3
    # nebbia a mano: niente più esplorazione automatica
    A.select_option('#fogMode','mano'); A.wait_for_timeout(800)
    print('a mano: niente pannello Azzera',not A.is_visible('#fogExplReset')); assert not A.is_visible('#fogExplReset')
    print('errori',errs); assert not errs; b.close()
