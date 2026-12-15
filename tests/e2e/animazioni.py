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

    # ---- Animazioni: numeri dei danni e pedine che camminano (visti dal giocatore B e dal Master A)
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    # muro verticale tra la colonna 3 e la 4, dalla riga 0 alla 4 (si passa sotto, dalla riga 5)
    A.evaluate("""([ox,oy,gs])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','w1')),{t:'wall',x1:ox+4*gs,y1:oy,x2:ox+4*gs,y2:oy+5*gs,open:false,locked:false}))""",[ox,oy,gs])
    A.evaluate("""([u])=>import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([
       {name:'Orco',color:'',x:2,y:2,size:1,owner:'',hp:20,maxHp:20,ca:12,bars:[],hidden:false,scene:s.S.scene},
       {name:'Brakkar',color:'',x:8,y:8,size:1,owner:u,hp:30,maxHp:30,bars:[],hidden:false,scene:s.S.scene}]))""",[uid]); A.wait_for_timeout(1500)
    # l'Orco si sposta dall'altra parte del muro: il giocatore lo vede scivolare in linea retta (3 tappe: partenza, metà, arrivo),
    # il Master che lo trascina no
    tid_of=lambda n: A.evaluate("(n)=>import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.name===n).id)",n)
    walk=lambda P,n: P.evaluate("(i)=>{const e=[...document.querySelectorAll('#tokens .token')].find(e=>e.dataset.id===i);const a=e.getAnimations().filter(a=>a.effect.getKeyframes().some(k=>k.transform&&k.transform.includes('translate')));return a.length?a[0].effect.getKeyframes().map(k=>k.transform):[]}",tid_of(n))
    tok=A.locator('#tokens .token:has-text("Orco")').bounding_box(); tx,ty=scr(A,ox+6.5*gs,oy+2.5*gs)
    A.mouse.move(tok['x']+tok['width']/2,tok['y']+tok['height']/2); A.mouse.down(); A.mouse.move(tx,ty,steps=8); A.mouse.up(); A.wait_for_timeout(150)
    wa=walk(A,'Orco'); B.wait_for_timeout(200); wb=walk(B,'Orco')
    print('Master (che trascina):',wa,'| giocatore:',wb); assert wa==[] and len(wb)==2 and wb[0].startswith('translate(-') and wb[0].endswith(', 0px)')
    assert wb[-1]=='none'                                 # dritta e a passo costante: da dov'era a dove va, nient'altro
    tim=B.evaluate("(i)=>{const e=[...document.querySelectorAll('#tokens .token')].find(e=>e.dataset.id===i);const a=e.getAnimations()[0];return a?[a.effect.getTiming().easing,a.effect.getTiming().duration]:null}",tid_of('Orco'))
    print('passo:',tim); assert tim and tim[0]=='linear'
    B.wait_for_timeout(1000)
    pos=A.evaluate("import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Orco');return [t.x,t.y]})"); print('arrivato:',pos); assert pos==[6,2]
    # barra dello zoom (Master): + avvicina, − allontana, il cursore va dove si vuole
    z=lambda: A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.cam.z)")
    z0=z(); A.click('#zIn'); z1=z(); A.click('#zOut'); A.click('#zOut'); z2=z()
    A.evaluate("(()=>{const r=document.getElementById('zRange');r.value=100;r.dispatchEvent(new Event('input'))})()"); z3=z()
    print('zoom: +',round(z0,2),'→',round(z1,2),'| − −',round(z2,2),'| barra in cima',round(z3,2)); assert z1>z0 and z2<z0 and abs(z3-4)<.01
    A.evaluate("(()=>{const r=document.getElementById('zRange');r.value=60;r.dispatchEvent(new Event('input'))})()")
    # 1) comparsa e scomparsa: il giocatore vede la pedina nuova crescere e quella eliminata svanire
    A.evaluate("""import('/js/gioco/stato.js').then(s=>s.hooks.createTokens([{name:'Lupo',color:'',x:10,y:4,size:1,owner:'',hp:11,maxHp:11,ca:13,bars:[],hidden:false,scene:s.S.scene}]))"""); B.wait_for_timeout(120)
    ap=B.evaluate("[...document.querySelectorAll('#tokens .token')].filter(e=>e.getAnimations().some(a=>a.effect.getKeyframes().some(k=>k.opacity==='0'))).length")
    print('comparsa (pedine che crescono):',ap); assert ap==1
    B.wait_for_timeout(600)
    A.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>p.deleteTokens([s.S.tokens.find(t=>t.name==='Lupo').id])))"); B.wait_for_timeout(300)
    gone=B.locator('#tokens .token.gone').count(); B.wait_for_timeout(700); after=B.locator('#tokens .token.gone').count()
    print('scomparsa: svanisce',gone,'→ poi tolta',after); assert gone==1 and after==0
    # 2) inizio del turno: «È il tuo turno!» al suo giocatore (l'anello sotto la pedina è stato tolto)
    pc=tid_of('Brakkar')
    B.evaluate("(id)=>import('/js/gioco/stato.js').then(s=>{s.S.turnToks=new Set([id]);s.emit('turno')})",pc); B.wait_for_timeout(150)
    print('turno: avviso',B.locator('.turnBanner').count() and B.inner_text('.turnBanner'),'| anelli',B.locator('.turnRing').count()); assert B.inner_text('.turnBanner')=='È il tuo turno!' and B.locator('.turnRing').count()==0
    B.wait_for_timeout(2400); assert B.locator('.turnBanner').count()==0
    # 3) nebbia che sfuma: la casella svelata passa da coperta a trasparente in mezzo secondo, sullo stesso disegno (nessuna copia sovrapposta)
    fogA=lambda P,cx,cy: P.evaluate("([x,y])=>document.getElementById('fogCv').getContext('2d').getImageData(x,y,1,1).data[3]",[int(ox+(cx+.5)*gs),int(oy+(cy+.5)*gs)])
    ncv=lambda P: P.locator('#world canvas').count()
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('fog','main')),{on:true,cells:['8,8','9,8']}))"); B.wait_for_timeout(1200)
    c0=ncv(B); a0=fogA(B,10,8)
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('fog','main')),{on:true,cells:['8,8','9,8','10,8','11,8']}))"); B.wait_for_timeout(230)
    a1=fogA(B,10,8); c1=ncv(B); B.wait_for_timeout(700); a2=fogA(B,10,8)
    print('nebbia sulla casella svelata (opacità 0–255): prima',a0,'| durante',a1,'| dopo',a2,'| disegni',c0,c1); assert a0==255 and 0<a1<255 and a2==0 and c0==c1
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('fog','main')),{on:false,cells:[]}))"); B.wait_for_timeout(900)
    # 4) cambio di scena: il giocatore vede la dissolvenza
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(async([f,s])=>{await f.setDoc(f.doc(f.db,'tables',s.tid,'scenes','sc2'),{name:'Scena 2',order:1,createdAt:2});await f.updateDoc(f.doc(f.db,'tables',s.tid),{active:'sc2'})})"); B.wait_for_timeout(250)
    print('cambio di scena: dissolvenza',B.locator('#viewport .sceneFade').count()); assert B.locator('#viewport .sceneFade').count()==1
    B.wait_for_timeout(1000); assert B.locator('#viewport .sceneFade').count()==0
    # 5) critici: il riquadro del tiro con 20 naturale brilla d'oro, con 1 naturale trema rosso
    cr=B.evaluate("(()=>{const out=[];for(const c of ['max','min']){const d=document.createElement('div');d.className='rpop '+c;document.body.appendChild(d);out.push(getComputedStyle(d).animationName);d.remove()}return out})()")
    print('critici:',cr); assert cr==['critMax','critMin']
    # animazioni spente (solo per il giocatore): niente scivolata, niente anello, niente dissolvenza
    B.click('#setBtn'); B.click('.setNav [data-s=anim]'); B.click('#animBtn'); B.keyboard.press('Escape'); B.wait_for_timeout(200)
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.updateDoc(f.doc(f.db,'tables',s.tid),{active:s.S.scene}))"); B.wait_for_timeout(1500)
    A.evaluate("import('/js/gioco/pedine.js').then(p=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(t=>t.name==='Brakkar');p.moveTo(t,9,8)}))"); B.wait_for_timeout(200)
    B.evaluate("(id)=>import('/js/gioco/stato.js').then(s=>{s.S.turnToks=new Set();s.emit('turno');s.S.turnToks=new Set([id]);s.emit('turno')})",pc); B.wait_for_timeout(100)
    print('spente: scivolata',walk(B,'Brakkar'),'| avviso',B.locator('.turnBanner').count()); assert walk(B,'Brakkar')==[] and B.locator('.turnBanner:visible').count()==0
    print('errori',errs); assert not errs; b.close()
