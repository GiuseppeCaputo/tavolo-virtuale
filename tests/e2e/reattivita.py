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
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    def toks(pg): return pg.evaluate("[...document.querySelectorAll('#tokens .token')].map(e=>[e.querySelector('.nm').textContent, e.querySelector('.bars').innerText.replace(/\\n/g,' | '), e.classList.contains('hiddenTok')])")
    def cam(): return A.evaluate("import('/js/gioco/stato.js').then(s=>[Math.round(s.S.cam.x),Math.round(s.S.cam.y)])")
    ntok=lambda pg: pg.locator('#tokens .token').count()

    # ---- Reattività: tavolo carico (60 pedine, 40 modelli in libreria) e processore 4 volte più lento (come un telefono).
    # Ogni azione si misura nel browser: dal gesto a quando la pagina mostra il risultato. Soglie larghe: servono a
    # scoprire i rallentamenti grossi (come i PF che aspettavano il salvataggio), non a fare classifiche.
    A.click('[data-pane=pTok]')
    A.evaluate("""Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(async([f,s])=>{
      const b=f.writeBatch(f.db);
      for(let i=0;i<40;i++) b.set(f.doc(f.db,'tables',s.tid,'library','m'+i),{name:'Mostro '+i,size:1,maxHp:30,hd:'2d8',hidden:true,folder:i%3?'Cartella '+(i%4):'',createdAt:i,color:''});
      await b.commit();
      const l=[];for(let i=0;i<60;i++) l.push({name:(i<40?'Goblin ':'Scheletro ')+i,color:'',x:2+i%12,y:2+Math.floor(i/12)*2,size:1,owner:'',hp:150,maxHp:300,ca:12,bars:[{n:'Ki',c:'#3a7bd5',v:3,m:5,vis:true}],hidden:i%4===0,scene:s.S.scene});
      await s.hooks.createTokens(l);
      // scena buia con 6 punti luce (le luci si ridisegnano a ogni movimento e tremolano)
      await f.setDoc(f.doc(f.db,...s.sp('board','main')),{luce:'buia',dinamica:true},{merge:true});
      for(let i=0;i<6;i++) await f.setDoc(f.doc(f.db,...s.sp('lights','L'+i)),{x:100+i*220,y:300,b:6,d:6});})""")
    A.wait_for_timeout(3000)
    cdp=ctx.new_cdp_session(A); cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
    A.evaluate("""window.__t=async(act,cond,max)=>{max=max||5000;const t0=performance.now();await act();
      while(!cond()){await new Promise(r=>setTimeout(r,0));if(performance.now()-t0>max)return 99999}return Math.round(performance.now()-t0)};
      window.__long=[];try{new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__long.push(Math.round(e.duration)))).observe({type:'longtask'})}catch(e){}
      window.__pt=(el,type,x,y)=>(el||window).dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1,pointerType:'mouse',isPrimary:true,button:0,buttons:type==='pointerup'?0:1}))""")
    res={}
    def m(name, act, cond, limit):
        v=A.evaluate("([a,c])=>window.__t(new Function('return (async()=>{'+a+'})()'),new Function('return !!('+c+')'))",[act,cond]); res[name]=(v,limit); A.wait_for_timeout(300)
    tokSel="[...document.querySelectorAll('#tokens .token')].find(e=>e.querySelector('.nm').textContent==='Goblin 5')"
    # scegliere una pedina sulla mappa: la scheda si apre
    m('scegli pedina', f"const e={tokSel},r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;__pt(e,'pointerdown',x,y);__pt(null,'pointerup',x,y)",
      "!document.getElementById('editor').hidden && document.getElementById('eName') && document.getElementById('eName').value==='Goblin 5'", 250)
    # PF: 5 clic su − di fila, ognuno visibile subito
    for i in range(5): m('PF −1 (clic %d)'%(i+1), "document.querySelector('#hpRow .bm').click()", "document.querySelector('#hpRow .bv').value==='%d'"%(149-i), 150)
    # barra extra
    m('barra Ki −1', "document.querySelector('#barsEd .barRow[data-i=\"0\"] .bm').click()", "document.querySelector('#barsEd .barRow[data-i=\"0\"] .bv').value==='2'", 150)
    # trascinare una pedina di 3 caselle: ogni movimento del mouse e il rilascio
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Goblin 5');return [t.x,t.y,s.S.cam.z*s.grid().size]})")
    m('trascina pedina (10 movimenti + rilascio)', f"const e={tokSel},r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,d={g[2]};__pt(e,'pointerdown',x,y);for(let i=1;i<=10;i++){{__pt(null,'pointermove',x+d*3*i/10,y)}};__pt(null,'pointerup',x+d*3,y)",
      "true", 300)
    m2=A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Goblin 5');return [t.x,t.y]})"); print('pedina spostata:',g[:2],'→',m2); assert m2==[g[0]+3,g[1]]
    # aprire la scheda Pedine (40 modelli + 60 pedine nell'elenco) e la scheda Mappa
    m('apri scheda Mappa', "document.querySelector('.tab[data-pane=pMap]').click()", "!document.getElementById('pMap').hidden || document.getElementById('pMap').classList.contains('on') || getComputedStyle(document.getElementById('pMap')).display!=='none'", 250)
    m('apri scheda Pedine', "document.querySelector('.tab[data-pane=pTok]').click()", "getComputedStyle(document.getElementById('pTok')).display!=='none' && document.querySelectorAll('#tlist .titem').length>=60", 300)
    # modello della libreria: apri la sua scheda, mettine una copia sulla mappa
    m('apri modello libreria', "document.querySelector('#llist .titem.lit .n').click()", "!document.getElementById('libEd').hidden", 250)
    m('copia sulla mappa (▶)', "document.getElementById('lPlay').click()", "document.querySelectorAll('#tokens .token').length>=61", 600)
    # tiro di dadi: il riquadro «🎲 …» compare subito, poi il risultato
    m('tiro: riquadro subito', "import('/js/gioco/dadi.js').then(d=>{d.roll('1d20+3','prova',false)})", "document.querySelector('#rollPops').children.length>0", 250)
    A.wait_for_timeout(1500)
    # combattimento: preparazione e avvio con 61 pedine
    m('combattimento: preparazione', "document.getElementById('cbBtn').click()", "document.querySelectorAll('#cbWin .cbPick').length>=40", 400)
    m('combattimento: avvio', "document.getElementById('cbGo').click()", "document.querySelectorAll('#cbWin .cbRow:not(.cbPick)').length>=20", 1500)
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':1})
    print('REATTIVITÀ (ms, processore ×4 più lento):')
    for k,(v,lim) in res.items(): print('   %-42s %6s ms  (soglia %d)%s'%(k,v,lim,'' if v<=lim else '  ← TROPPO LENTO'))
    print('compiti lunghi (>50 ms):',sorted(A.evaluate('window.__long'))[-8:])
    slow=[k for k,(v,lim) in res.items() if v>lim]; assert not slow, 'troppo lento: '+', '.join(slow)
    print('errori',errs); assert not errs; b.close()
