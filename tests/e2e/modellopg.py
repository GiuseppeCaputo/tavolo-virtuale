import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
import json
# Modello 3D del personaggio: caricato nella pagina del personaggio (preparato nel browser: scheletro, pugni, compressione,
# foto per la plancia), in gioco sulla sua pedina con le animazioni prestate dallo zombi e l'arma in mano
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
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); B.on('console',lambda m: m.type=='error' and errs.append('B '+m.text)); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    def col(pg,c): return pg.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.split('/').slice(-2,-1)[0]==='%s').map(([k,v])=>Object.assign({_id:k.split('/').pop()},v))"%c)
    B.goto('http://localhost:8123/#/'); B.wait_for_timeout(900)
    B.fill('#newCharName','Kael'); B.click('#newCharForm button'); B.wait_for_timeout(1500)
    assert 'personaggio.html?c=' in B.url
    def attendi(testo, t=60):
        for i in range(t*2):
            st=B.inner_text('#pgM3Stato')
            if testo in st or 'rror' in st or (B.evaluate("getComputedStyle(document.getElementById('pgM3Stato')).color")!='' and 'mancano' in st): return st
            B.wait_for_timeout(500)
        return B.inner_text('#pgM3Stato')
    # un file che non è un umanoide con lo scheletro: rifiutato con il motivo
    B.set_input_files('#pgM3File', os.path.join(ROOT,'public','modelli','armi','spada.glb'))
    for i in range(40):
        st=B.inner_text('#pgM3Stato')
        if 'scheletro' in st: break
        B.wait_for_timeout(500)
    print('file sbagliato:',st); assert 'scheletro' in st and not col(B,'chars')[0].get('m3url')
    # il modello giusto (un umanoide di Meshy, ridotto per la prova)
    B.fill('#pgM3H','1.6')
    B.set_input_files('#pgM3File', os.path.join(ROOT,'tests','fixture','umanoide.glb'))
    st=attendi('salvato'); print('modello:',st); assert 'salvato' in st, st
    ch=col(B,'chars')[0]; print('campi:',ch.get('m3url','')[:30],ch.get('m3path'),ch.get('m3h'),bool(ch.get('m3img')))
    assert ch['m3url'].startswith('data:') and ch['m3path'].endswith('.glb') and ch['m3h']==1.6 and ch.get('m3img')
    assert B.locator('#pgM3Foto img').count()==1
    B.evaluate('window.scrollTo(0,0)'); B.wait_for_timeout(300); B.screenshot(path=OUT+'personaggio_modello3d.png', full_page=True)
    # al tavolo: la pedina del personaggio usa il modello
    B.click('text=← I miei personaggi'); B.wait_for_timeout(900)
    B.click('#tableList .item'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1500)
    B.click('[data-pane=pTok]'); B.wait_for_timeout(500)
    B.click('#tlist .charItem button'); B.wait_for_timeout(1500)
    tok=[t for t in col(B,'tokenPriv') if t.get('char')][0]; pub=[t for t in col(B,'tokens') if t['_id']==tok['_id']][0]
    print('pedina:',pub.get('m3u','')[:20],pub.get('m3h')); assert pub.get('m3u')==ch['m3url'] and pub.get('m3h')==1.6
    if B.locator('#plancia .plFig').count()==0: B.click('#plancia [data-act=toggle]'); B.wait_for_timeout(500)
    fig=B.evaluate("(document.querySelector('#plancia .plFig img')||{}).src||''"); print('plancia:',fig[:30]); assert fig==ch['m3img']
    B.evaluate("([t,id])=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokens',id),{ar:'spada'}))",[B.evaluate("new URLSearchParams(location.search).get('t')"),tok['_id']])
    A.reload(); A.wait_for_timeout(1500); A.click('#view3dBtn'); A.wait_for_timeout(1500)   # il Master la vede in 3D
    id=tok['_id']
    for i in range(60):
        r=A.evaluate("id=>import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees[id]; return s&&s.cr?[Object.keys(s.cr.act).sort(),s.cr.armi.length,+s.cr.h.toFixed(2),!!s.cr.pugni]:null})",id)
        if r and r[1]: break
        A.wait_for_timeout(500)
    print('in 3D:',r); assert r and all(n in r[0] for n in ['Idle','Walk','Guardia','GuardiaNuda','Death','Hit']) and r[1]==1 and abs(r[2]-1.6)<.15 and r[3]
    A.evaluate("import('/js/gioco/stato.js').then(s=>{ s.S.combatToks=new Set([%r]); })"%id); B.wait_for_timeout(1200)
    cur=A.evaluate("id=>import('/js/gioco/modelli3d.js').then(m=>m.v3.standees[id].cr.cur)",id); print('in combattimento:',cur); assert cur=='Guardia'
    A.evaluate("id=>import('/js/gioco/modelli3d.js').then(m=>{const s=m.v3.standees[id]; s.cr.want=0; s.cr.fw=0; Object.assign(m.v3.free,{x:s.pos[0],y:1.1,z:s.pos[1]+2.6}); m.v3.yaw=0; m.v3.pitch=-.08; m.v3.tokGrp.traverse(o=>{ if(o.isSprite) o.visible=false; });})",id); B.wait_for_timeout(900)
    B.screenshot(path=OUT+'modello3d_pg.png')
    print('errori',errs); assert not errs; b.close()
