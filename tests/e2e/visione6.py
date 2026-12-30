import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 6, visione e movimento: il Master segna il terreno difficile col pennello (visibile o nascosto ai giocatori,
# anche in 3D); entrarci costa il doppio, col perché; lo spazio delle altre creature; attaccare chi non vedi (buio,
# scurovisione, Oscurità). Con le regole spente: come prima.
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
def scr(pg,wx,wy):   # punto della mappa -> schermo
    return pg.evaluate(f"(()=>{{const r=document.getElementById('viewport').getBoundingClientRect();const m=document.getElementById('world').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\) scale\\(([\\d.]+)\\)/);return [r.left+ +m[1]+{wx}*m[3], r.top+ +m[2]+{wy}*m[3]]}})()")
with sync_playwright() as p:
    # (blocco A in mattoncini.py) Mattoncini, blocco D: passivi (vantaggio e immunità contro le condizioni sulla carta del Master) e recuperi quando si tira l'iniziativa.
    # Mattoncini: dopo un colpo a segno il giocatore vede le proposte (Punizione divina con lo slot, Colpo stordente,
    # un privilegio scritto a mano); confermando, al Master arriva la carta: danni extra senza TS, oppure TS + condizione.
    # Aggressore selvaggio: sulla carta dei danni del Master «ritira», una volta per turno.
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")

    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]})]);
      return Promise.all([K('pg',{name:'Zelda',x:4,y:4,owner:u},30,12),K('al',{name:'Aldo',x:5,y:7,owner:u},30,12),K('ban',{name:'Bandito',x:9,y:7},20,12)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500); B.wait_for_timeout(800)
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    C=lambda pg,c,r: scr(pg,ox+(c+.5)*gs,oy+(r+.5)*gs)
    # 1) il Master segna due caselle col pennello da 1
    A.click('#toolBtn'); A.wait_for_timeout(150); A.click('.mgrp[data-g=terreno] .mhead'); A.wait_for_timeout(150)
    A.click('#terrBrushRow button[data-v="1"]'); A.click('#terrToolRow [data-tool=terrSegna]'); A.wait_for_timeout(200)
    x0,y0=C(A,6,4); x1,y1=C(A,7,4); A.mouse.move(x0,y0); A.mouse.down(); A.mouse.move(x1,y1,steps=6); A.mouse.up(); A.wait_for_timeout(1200)
    d=A.evaluate("t=>import('/js/gioco/stato.js').then(s=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/scenes/'+s.S.scene+'/terreno/main'])",tid)
    print('terreno salvato:',d); assert sorted(d['cells'])==['6,4','7,4']
    A.screenshot(path=OUT+'terreno_master.png'); A.keyboard.press('Escape')
    TB="import('/js/gioco/stato.js').then(s=>[s.S.terreno.cells.slice().sort(),s.S.terreno.vis])"
    print('il giocatore lo riceve:',B.evaluate(TB)); assert B.evaluate(TB)==[['6,4','7,4'],True]
    pix=lambda pg: pg.evaluate("([c,r])=>import('/js/gioco/stato.js').then(s=>{const g=s.grid(),x=document.getElementById('terrCv').getContext('2d');return x.getImageData(g.ox+c*g.size+2,g.oy+r*g.size+g.size/2,g.size-4,1).data.filter((v,i)=>i%4===3&&v>0).length})",[6,4])
    print('tratteggio sul giocatore:',pix(B)); assert pix(B)>0
    # 2) movimento: da 4,4 a 8,4 passando per le due caselle = 1,5+3+3+1,5 = 9 m, col perché
    MV="""([x,y])=>Promise.all([import('/js/gioco/movimento.js'),import('/js/gioco/stato.js')]).then(([m,s])=>{const t=s.S.tokens.find(o=>o.id==='pg');
      m.avviaMuovi(t,30,()=>{});const c=m.passaSopra(x,y);const r=[m.MV.f.dist.get(x+','+y)*1.5,m.perche(c),c&&c.length];m.fineMuovi();return r})"""
    # verso 7,4 (dentro): gira attorno alla prima casella e paga solo l'ultima = 1,5 + 1,5 + 3 = 6 m
    r=B.evaluate(MV,[7,4]); print('verso 7,4:',r); assert r[0]==6 and 'terreno difficile +1,5 m' in r[1]
    B.evaluate("""()=>Promise.all([import('/js/gioco/movimento.js'),import('/js/gioco/stato.js')]).then(([m,s])=>{m.avviaMuovi(s.S.tokens.find(o=>o.id==='pg'),30,()=>{});m.passaSopra(7,4)})""")
    B.wait_for_timeout(300); B.screenshot(path=OUT+'terreno_giocatore.png')
    lab=B.evaluate("Array.from(document.querySelectorAll('#arrows .mvPerche')).map(e=>e.textContent)"); print('etichetta:',lab); assert lab and 'terreno difficile' in lab[0]
    B.evaluate("import('/js/gioco/movimento.js').then(m=>m.fineMuovi())")
    # 3) nascosto: il giocatore non lo vede più (né in 2D), ma il costo resta
    if not A.evaluate("document.getElementById('toolMenu').classList.contains('show')"): A.click('#toolBtn'); A.wait_for_timeout(150)
    if not A.is_visible('#terrVisRow'): A.click('.mgrp[data-g=terreno] .mhead'); A.wait_for_timeout(150)
    A.click('#terrVisRow button[data-v="0"]'); A.wait_for_timeout(1200); A.keyboard.press('Escape')
    print('nascosto:',B.evaluate(TB),'pixel',pix(B),'| Master',pix(A)); assert B.evaluate(TB)[1]==False and pix(B)==0 and pix(A)>0
    r=B.evaluate(MV,[7,4]); assert r[0]==6, r
    # 4) spazio delle altre creature: l'alleato si attraversa ma costa il doppio; il nemico no, a meno che sia incapacitato
    F="""([q])=>Promise.all([import('/js/gioco/movimento.js'),import('/js/gioco/stato.js')]).then(([m,s])=>{m.avviaMuovi(s.S.tokens.find(o=>o.id==='pg'),30,()=>{});const f=m.MV.f;const r=q.map(([x,y])=>[f.ok(x,y),f.cost(x,y),f.libera(x,y)]);m.fineMuovi();return r})"""
    r=B.evaluate(F,[[[5,7],[9,7],[3,3]]]); print('alleato, nemico, libera:',r); assert r[0]==[True,2,False] and r[1][0]==False and r[2]==[True,1,True]
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','ban'),{conds:{paralizzato:true}}))",tid); B.wait_for_timeout(1200)
    r=B.evaluate(F,[[[9,7]]]); print('nemico paralizzato:',r); assert r[0][:2]==[True,2]
    # 5) attaccare chi non vedi: scena buia con la luce dinamica; nessuno vede l'altro → vantaggio e svantaggio insieme
    A.evaluate("t=>import('/js/firebase.js').then(f=>import('/js/gioco/stato.js').then(s=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'board','main'),{dinamica:true,luce:'buia'},{merge:true})))",tid)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','ban'),{conds:{}}))",tid); B.wait_for_timeout(1500)
    NV="()=>Promise.all([import('/js/gioco/luci.js'),import('/js/gioco/condregole.js'),import('/js/gioco/stato.js')]).then(([L,K,s])=>{const a=s.S.tokens.find(o=>o.id==='pg'),b=s.S.tokens.find(o=>o.id==='ban');const c=K.condAttacco(a,b,9);return [L.nonVede(a,b),L.nonVede(b,a),c.adv,c.dis]})"
    r=B.evaluate(NV); print('al buio:',r); assert r[0]=='al buio' and r[1]=='al buio' and r[2] and r[3]
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens','pg'),{scuro:18}))",tid); B.wait_for_timeout(1500)
    r=B.evaluate(NV); print('con la scurovisione:',r); assert r[0]=='' and r[1]=='al buio' and r[2]==['il bersaglio non ti vede (al buio)'] and not r[3]
    # Oscurità sul bandito: la scurovisione non ci vede
    A.evaluate("t=>import('/js/firebase.js').then(f=>import('/js/gioco/stato.js').then(s=>{const g=s.grid();return f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'draws','osc'),{kind:'area',shape:'sfera',fx:'oscurita',x:g.ox+9.5*g.size,y:g.oy+7.5*g.size,size:3,color:'#000',by:'gm'})}))",tid); B.wait_for_timeout(1500)
    r=B.evaluate(NV); print('Oscurità:',r); assert r[0]=='area pesantemente oscurata'
    # 6) in 3D il terreno (di nuovo visibile) è sul pavimento
    if not A.evaluate("document.getElementById('toolMenu').classList.contains('show')"): A.click('#toolBtn'); A.wait_for_timeout(150)
    if not A.is_visible('#terrVisRow'): A.click('.mgrp[data-g=terreno] .mhead'); A.wait_for_timeout(150)
    A.click('#terrVisRow button[data-v="1"]'); A.wait_for_timeout(1000); A.keyboard.press('Escape')
    A.evaluate("t=>import('/js/firebase.js').then(f=>import('/js/gioco/stato.js').then(s=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'board','main'),{dinamica:false,luce:'luminosa'},{merge:true})))",tid)
    B.locator('#view3dBtn').dispatch_event('click'); B.wait_for_timeout(5000)
    k=B.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.floorKey)"); print('pavimento 3D:',k[-30:]); assert '6,4' in k
    B.screenshot(path=OUT+'terreno_3d.png'); B.locator('#view3dBtn').dispatch_event('click'); B.wait_for_timeout(1000)
    # 7) regole spente: niente costo doppio
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{terreno:false,spazioAltrui:false,nonVisto:false,oscurita:false}))",tid); B.wait_for_timeout(2000)
    r=B.evaluate(MV,[7,4]); print('regola spenta:',r); assert r[0]==4.5 and r[1]==''
    print('errori',errs); assert not errs
    b.close()
