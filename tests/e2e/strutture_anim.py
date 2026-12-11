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
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); A.on('console',lambda m: m.type=='error' and errs.append('C '+m.text[:300])); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    A.click('#playLink'); A.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    # le strutture nuove (strutture.mjs) nel catalogo e in 3D, accanto a un muro di carne
    cat=A.evaluate("import('/js/gioco/catalogo3d.js').then(m=>m.MODELLI.filter(x=>['rovine','orrori'].includes(x.cat)).map(x=>x.id))"); print('rovine e orrori:',cat); assert 'torre_di_pietra' in cat and 'occhio_nel_muro' in cat
    A.evaluate("""t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const W=(id,x1,y1,x2,y2,ty,st)=>f.setDoc(f.doc(f.db,...s.sp('walls',id)),{x1,y1,x2,y2,t:ty,st,open:false,locked:false});
      const P=(id,k,x,y,rot=0)=>f.setDoc(f.doc(f.db,...s.sp('props',id)),{k,x,y,rot,s:1});
      return Promise.all([W('w1',200,200,1200,200,'wall','carne'),
        P('a','macerie',300,350),P('b','torre_di_pietra',1050,450),P('c','altare_con_candele',650,300),P('d','binari',475,575),P('e','binari',475,650),P('f','carrello_da_miniera',475,600),
        P('g','occhio_nel_muro',800,225),P('h','escrescenze',900,300),P('l','pustole_sul_muro',400,225),P('i','rudere_di_torre',300,700),P('j','carro_rotto',800,700),P('k','pietra_sacrificale',650,500)]);
    })""", tid)
    A.wait_for_timeout(800); A.reload(); A.wait_for_timeout(1800)
    A.screenshot(path=OUT+'strutture_2d.png')
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    n=A.evaluate("import('/js/gioco/modelli3d.js').then(m=>m.v3.propGrp.children.length)"); print('oggetti in 3D:',n); assert n>=11
    A.screenshot(path=OUT+'strutture_3d.png')
    # oggetti vivi: le pustole sono sfere staccate che si gonfiano, l'occhio si muove (pupilla) e sbatte la palpebra
    r=A.evaluate("""import('/js/gioco/modelli3d.js').then(m=>{
      const T=m.v3.T, out={}; m.v3.propGrp.traverse(G=>{ if(!G.userData.vivo) return;
        const meshes=[]; G.traverse(o=>{ if(o.isMesh) meshes.push(o); });
        const pu=meshes.find(o=>o.material.name==='pupilla'), pus=meshes.filter(o=>o.material.name==='pus');
        if(pu){ const a=pu.getWorldPosition(new T.Vector3()); for(let i=0;i<40;i++) G.userData.vivo(2.5+i*.05,.05); const b=pu.getWorldPosition(new T.Vector3()); out.occhio=[a.distanceTo(b)>.002, meshes.length]; }
        else { let gonf=0; for(let i=0;i<200;i++){ G.userData.vivo(i*.1,.1); gonf=Math.max(gonf,...pus.map(p=>p.scale.x)); } out.pus=[pus.length,Math.round(gonf*100)/100]; }
      }); return out; })"""); print('vivi:',r)
    assert r['occhio'][0] and r['pus'][0]>3 and r['pus'][1]>1.2, r
    for i,t in enumerate([2.0,4.6,7.3]):
        d=A.evaluate("""t=>import('/js/gioco/modelli3d.js').then(m=>{const T=m.v3.T;let E=null;m.v3.propGrp.traverse(G=>{if(G.userData.vivo){G.traverse(x=>{if(x.isMesh&&x.material.name==='pupilla')E=G})}});
          const p=E.getWorldPosition(new T.Vector3()); const pu=[];E.traverse(x=>{if(x.isMesh&&x.material.name==='sclera')pu.push(x)}); const c=pu[0].getWorldPosition(new T.Vector3());
          for(let i=0;i<30;i++) E.userData.vivo(t+i*.03,.03);
          m.v3.camera.position.set(c.x,c.y,c.z+1.1); m.v3.camera.lookAt(c); m.v3.renderer.render(m.v3.scene,m.v3.camera); return m.v3.renderer.domElement.toDataURL('image/jpeg',.9);})""", t)
        import base64; open(OUT+'occhio_%d.jpg'%i,'wb').write(base64.b64decode(d.split(',')[1]))
    A.wait_for_timeout(3000); A.screenshot(path=OUT+'strutture_anim.png'); print('errori',errs); assert not errs; b.close()
