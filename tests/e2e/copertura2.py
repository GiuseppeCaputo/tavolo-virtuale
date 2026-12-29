import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
# Copertura automatica nei tiri per colpire (regola «Copertura automatica») e il perché scritto nel tiro
from playwright.sync_api import sync_playwright
import json
def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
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
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    # scena: chi attacca in (4,4); bersagli dietro un barile, un muretto, un muro, un goblin, una colonna; uno allo scoperto
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const W=(id,x1,y1,x2,y2,ty,st)=>f.setDoc(f.doc(f.db,...s.sp('walls',id)),{x1,y1,x2,y2,t:ty,st,open:false,locked:false});
      const P=(id,k,x,y)=>f.setDoc(f.doc(f.db,...s.sp('props',id)),{k,x,y,rot:0,s:1});
      const K=(id,name,x,y,size)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),{name,x,y,size,owner:'',color:'#c33',scene:s.S.scene}),f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),{ca:13,hp:20,maxHp:20})]);
      return Promise.all([f.setDoc(f.doc(f.db,...s.sp('board','main')),{w:1500,h:1000,grid:{size:50,ox:0,oy:0,show:true}},{merge:true}),
        K('eroe','Eroe',12,10,1),
        P('b1','barile',725,225), K('t1','Orco A',16,4,1),                 // barile a metà strada sulla riga 4
        W('m1',750,500,750,550,'wall','muretto'), K('t2','Orco B',16,10,1), // muretto davanti, riga 10
        W('m2',850,700,850,800,'wall','pietra'), K('t3','Orco C',18,14,1), // muro pieno tra le righe 14 e 15
        K('gob','Goblin',14,4,1),                                           // un goblin tra l'eroe e l'orco A? no: riga 4 colonna 6
        K('t5','Orco D',8,4,1), W('m3',900,450,900,600,'wall','pietra'), K('t6','Orco E',19,10,1),                                            // allo scoperto, a sinistra
      ]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1800)
    def att(bersaglio):
        A.evaluate("b=>import('/js/gioco/stato.js').then(s=>{s.hooks.attacca('eroe',{arma:'Spada',bon:5,adv:0,dmg:'1d8+3',tipo:'taglienti',mischia:false,distanza:true,gitt:[30,120],pp:{scelto:-1}},true);return s.hooks.mira(b)})",bersaglio)
        A.wait_for_timeout(1500); print('toast:', A.evaluate("[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' / ')"))
    def chiudi():
        for x in A.locator('#attCarte [data-k=x]').all(): x.click(); A.wait_for_timeout(500)
    def ultimo(): return sorted([a for a in col(A,'attacchi')], key=lambda a:a['ts'])[-1]
    # dietro il muretto: mezza copertura, CA 13 → 15, scritta nel tiro
    att('t2'); a=ultimo(); print('attacco:',a.get('cop'),a.get('nota')); assert a.get('cop')==1 and 'Mezza copertura' in a.get('nota','') and 'scelto' in a.get('nota','')
    carta=A.inner_text('#attCarte .attCarta'); print('carta:',carta.replace('\n',' | ')); assert 'CA 15' in carta and 'mezza copertura +2' in carta
    A.screenshot(path=OUT+'copertura_carta.png')
    A.click('#attCarte .attCop'); A.wait_for_timeout(200); assert 'CA 13' in A.inner_text('#attCarte .attCarta'), 'il Master la ignora con un clic'
    A.click('#attCarte .attCop'); A.wait_for_timeout(200); assert 'CA 15' in A.inner_text('#attCarte .attCarta')
    assert A.locator('#rolls .rn').count()>=1 and 'Mezza copertura' in A.inner_text('#rolls .rn >> nth=0'), 'il perché nello storico dei tiri'
    chiudi()
    # dietro il muro: copertura totale, il Master deve cliccare due volte
    A.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.attacca('eroe',{arma:'Spada',bon:5,adv:0,dmg:'1d8'},true);return s.hooks.mira('t6')})"); A.wait_for_timeout(800)
    n=len(col(A,'attacchi')); print('dopo il primo clic:',n); assert n==1, 'copertura totale: il primo clic non attacca'
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('t6'))"); A.wait_for_timeout(1500)
    assert len(col(A,'attacchi'))==2, 'secondo clic: il Master attacca lo stesso'
    chiudi()
    # regola spenta: niente copertura
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{copertura:false},{merge:true}))",tid); A.wait_for_timeout(800)
    att('t2'); a=ultimo(); print('regola spenta:',a.get('cop'),a.get('nota')); assert not a.get('cop') and 'copertura' not in a.get('nota','').lower()
    print('errori',errs); assert not errs; b.close()
