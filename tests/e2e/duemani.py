import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Privilegi nella barra: uso in combattimento scelto nella scheda (Rami dell'albero: Reazione che costa 1 Ira),
# la Reazione si spende anche nel turno degli altri e torna all'inizio del proprio; messaggio in chat.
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
    # Brakkar: spadone (Due mani) in Mischia, spada lunga (Versatile) nello zaino, scudo nella seconda mano
    A.evaluate("""t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Guerriero',lv:3}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},
      ac:{mode:'manual',manual:16,shield:true},
      atk:[{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti',note:'Due mani, pesante'},{n:'Spada lunga',ab:'for',prof:true,dmg:'1d8',dmg2:'1d10',addMod:true,type:'Taglienti',note:'Versatile (1d10)'},
        {n:'Giavellotto',ab:'for',prof:true,dmg:'1d6',addMod:true,type:'Perforanti',note:'Da lancio (gittata 9/36)'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti',note:'Due mani, munizioni (gittata 24/96; freccia)'}],
      inv:{items:[{n:'Spadone',q:1,cat:'Spadone'},{n:'Spada lunga',q:1,cat:'Spada lunga'},{n:'Scudo',q:1,cat:'Scudo'},{n:'Torcia',q:1,cat:'Torcia'}]},
      hud:{mel:0,rng:-1,eq:{mano2:'Scudo'}}}))""",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1500)
    ico=lambda a: B.evaluate("a=>{const b=document.querySelector('#hudBar [data-act=\"'+a+'\"]'); return b&&[b.classList.contains('spent'), b.getAttribute('aria-label')]}",a)
    print('spadone con lo scudo:',ico('roll:atk:0:m')); assert ico('roll:atk:0:m')[0], 'grigio con lo scudo'
    toasts=lambda: B.evaluate("document.getElementById('toast').textContent")
    B.evaluate("document.querySelector('#hudBar [data-act=\"roll:atk:0:m\"]').click()"); B.wait_for_timeout(600)
    print('toast:',toasts()); assert 'due mani' in toasts() and 'Scudo' in toasts()
    assert att()==[], 'nessun attacco partito'
    def act(a): B.evaluate("a=>{const x=document.createElement('button'); x.dataset.act=a; document.querySelector('#plancia').appendChild(x); x.click(); x.remove()}",a); B.wait_for_timeout(900)
    # tolto lo scudo dalla plancia: la CA perde lo scudo, lo spadone si può usare
    act('unq:2')
    s1=sh(); print('dopo:',s1['hud']['eq'].get('mano2'),s1['ac']['shield']); assert s1['hud']['eq'].get('mano2')=='' and s1['ac']['shield']==False
    print('spadone libero:',ico('roll:atk:0:m')); assert not ico('roll:atk:0:m')[0]
    # spada lunga in Mischia: danni 1d10 con la seconda mano libera, 1d8 con la torcia
    act('wsel:mel:1')
    tipDanni=lambda: B.evaluate("""()=>{const b=document.querySelector('#hudBar [data-act="roll:atk:1:m"]'); b.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); const t=document.querySelector('.hbTip, #hbTip'); return t?t.textContent:''}""")
    t1=tipDanni(); print('tip libera:',t1); assert '1d10+4' in t1 and 'a due mani' in t1
    B.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{'hud.eq':{mano2:'Torcia'}}))",tid); B.wait_for_timeout(1200)
    t2=tipDanni(); print('tip torcia:',t2); assert '1d8+4' in t2 and 'una mano' in t2
    assert B.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='pg')||{}).ara)")=='spada+una', 'in 3D a una mano'
    # 3D con l'arma a distanza in mano: lo scudo resta al braccio col giavellotto, sparisce solo con l'arco (due mani)
    ara=lambda: B.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='pg')||{}).ara)")
    hud=lambda d: (B.evaluate("([t,d])=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'sheets','pg'),{hud:d}))",[tid,d]), B.wait_for_timeout(1500))
    hud({'mel':1,'rng':2,'mano':'rng','eq':{'mano2':'Scudo'}}); print('giavellotto e scudo:',ara()); assert ara()=='giavellotto+scudo'
    hud({'mel':1,'rng':3,'mano':'rng','eq':{'mano2':'Scudo'}}); print('arco:',ara()); assert ara()=='arco'
    hud({'mel':1,'rng':3,'mano':'mel','eq':{'mano2':'Scudo'}}); print('di nuovo in mischia:',ara()); assert ara()=='spada+scudo'
    print('errori', errs)
