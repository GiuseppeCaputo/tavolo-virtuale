import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Armatura tolta dalla casella della plancia: la CA torna senza armatura, spariscono svantaggi e divieto di lanciare;
# rimessa, torna tutto come prima.
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
SPIA = "window.__fx=[]; new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{ if(n.classList&&(n.classList.contains('fxN')||n.classList.contains('fxDolore'))) window.__fx.push(n.className+' '+n.textContent); }))).observe(document.body,{childList:true});"
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]})]);
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'scimitarra'},30,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},20,15),K('orco',{name:'Orco',x:8,y:8},15,13)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    def att(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v)")
    sh=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    # un mago con la corazza a scaglie (niente addestramento nelle armature)
    A.evaluate('''t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Sandrone',speed:'9 m',classes:[{n:'Mago',lv:3}],ab:{for:10,des:14,cos:12,int:16,sag:12,car:10},
      prof:{arm:'',armi:'Armi semplici'},ac:{mode:'medium',base:14,maxDex:2,arm:'Corazza a scaglie',furt:true,forReq:0,shield:false},
      atk:[],spells:[{n:'Dardo incantato',lv:1,prep:true}],slots:{1:{max:2,used:0}},
      inv:{items:[{n:'Corazza a scaglie',q:1,cat:'Corazza a scaglie'}]},hud:{mel:-1,rng:-1,eq:{armatura:'Corazza a scaglie'}}}))''',tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    def act(a): B.evaluate("a=>{const x=document.createElement('button'); x.dataset.act=a; document.querySelector('#plancia').appendChild(x); x.click(); x.remove()}",a); B.wait_for_timeout(900)
    R=lambda: B.evaluate("Promise.all([import('/js/gioco/regole.js'),import('/js/gioco/plancia.js')]).then(([R])=>{const s=JSON.parse(localStorage.fakeDb)['tables/'+new URLSearchParams(location.search).get('t')+'/sheets/pg'];return [R.senzaAddestramento(s).arm, R.acValue(s), s.ac.mode, s.ac.arm||'']})")
    print('con la corazza:',R()); assert R()[0] and R()[1]==16
    act('unq:0'); B.wait_for_timeout(800)
    r=R(); print('tolta:',r, B.evaluate("document.getElementById('toast').textContent")); assert not r[0] and r[1]==12 and r[2]=='none'
    B.locator('#plancia').screenshot(path=OUT+'armatura_tolta.png')
    # rimessa dalla casella: torna la corazza
    if not B.locator('#plancia .plSlot').count(): B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(400)
    def drag(src, dst, check=None):
        a=B.locator(src).first; a.scroll_into_view_if_needed(); a=a.bounding_box()
        B.mouse.move(a['x']+a['width']/2, a['y']+a['height']/2); B.mouse.down(); B.mouse.move(a['x']+a['width']/2+12, a['y']+a['height']/2)
        for q in range(60):                     # verso il bersaglio; se è fuori dal pannello, sul bordo finché il pannello scorre
            z=B.locator(dst).first.bounding_box(); pr=B.evaluate("(()=>{let e=document.getElementById('plancia');while(e&&!/(auto|scroll)/.test(getComputedStyle(e).overflowY))e=e.parentElement;const r=(e||document.body).getBoundingClientRect();return [r.top,r.bottom]})()")
            cy=z['y']+z['height']/2
            if pr[0]+70<cy<pr[1]-70:
                B.mouse.move(z['x']+z['width']/2, cy, steps=4); B.wait_for_timeout(150)
                z=B.locator(dst).first.bounding_box(); B.mouse.move(z['x']+z['width']/2, z['y']+z['height']/2); break
            B.mouse.move(z['x']+z['width']/2, pr[0]+8 if cy<pr[0]+70 else pr[1]-8); B.wait_for_timeout(60)
        B.wait_for_timeout(100)
        if check: check()
        B.mouse.up(); B.wait_for_timeout(900)
    drag('#plancia [data-act="item:0"]', '#plancia [data-act="slot:armatura"]'); B.wait_for_timeout(600)
    r=R(); print('rimessa:',r); assert r[0] and r[1]==16 and r[3]=='Corazza a scaglie'
    print('errori',errs); assert not errs
    b.close()
