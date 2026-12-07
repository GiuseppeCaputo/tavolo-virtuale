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
    libn=lambda: sorted(e['name'] for e in col(A,'library'))
    # ＋ Nuova creatura: un modello nella libreria (niente sulla mappa), aperto per la modifica
    A.click('[data-pane=pTok]'); n0=ntok(A); nb0=ntok(B)
    A.click('#addTok'); A.wait_for_timeout(700); assert A.is_visible('#libEd'); A.fill('#lName','Goblin arciere'); A.press('#lName','Tab'); A.fill('#lHp','7'); A.press('#lHp','Tab'); A.uncheck('#lHid'); A.wait_for_timeout(600)
    A.click('#addTok'); A.wait_for_timeout(700); A.fill('#lName','Ogre'); A.press('#lName','Tab'); A.fill('#lHd','2d4+10'); A.press('#lHd','Tab'); A.fill('#lFolder','Giganti'); A.press('#lFolder','Tab'); A.wait_for_timeout(700)
    print('libreria:',libn(),'| sulla mappa:',ntok(A)-n0,'| elenco:',A.inner_text('#llist').replace('\n',' | ')); assert libn()==['Goblin arciere','Ogre'] and ntok(A)==n0 and A.locator('#llist .lfold').count()==1
    # clic su un modello: apre/chiude la sua scheda, la mappa resta ferma
    c0=cam(); A.click('#lClose'); A.wait_for_timeout(200); A.click('#llist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(300); ap=A.is_visible('#libEd')
    A.click('#llist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(300); print('clic apre:',ap,'| riclic chiude:',not A.is_visible('#libEd'),'| mappa ferma',c0==cam()); assert ap and not A.is_visible('#libEd') and c0==cam()
    # trascinare un modello sulla mappa: una copia dove la lasci (la pedina vera sotto il cursore); di nuovo: copia numerata
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    def dragLib(name,cx,cy):
        A.locator('#llist .titem:has-text("%s") .n'%name).scroll_into_view_if_needed()   # la scheda della copia appena messa spinge giù l'elenco
        it=A.locator('#llist .titem:has-text("%s") .n'%name).bounding_box(); tx,ty=scr(A,ox+cx*gs,oy+cy*gs)
        A.mouse.move(it['x']+10,it['y']+8); A.mouse.down(); A.mouse.move(it['x']-40,it['y']+8,steps=4); A.mouse.move(tx,ty,steps=10)
        tr=A.evaluate("getComputedStyle(document.querySelector('#tokens .listGhost')).transitionDuration"); A.mouse.up(); A.wait_for_timeout(1200); return tr
    tr=dragLib('Goblin arciere',6.5,4.5); print('fantasma senza animazione:',tr); assert tr in ('0s','0s, 0s')
    dragLib('Goblin arciere',8.5,4.5)
    tk=lambda: sorted(A.evaluate("import('/js/gioco/stato.js').then(m=>m.S.tokens.map(t=>[t.name,t.x,t.y,t.maxHp,!!t.hidden]))"))
    print('copie:',tk(),'| giocatore vede',ntok(B)-nb0); assert [t[:3] for t in tk()]==[['Goblin arciere',6,4],['Goblin arciere 2',8,4]] and tk()[0][3]==7 and ntok(B)==nb0+2
    # ▶ sul modello: copia al centro della vista; i PF si tirano con i dadi vita; nascosta ai giocatori
    A.click('#llist .titem:has-text("Ogre") .lplay'); A.wait_for_timeout(1200)
    og=[t for t in tk() if t[0]=='Ogre']; print('Ogre con ▶:',og); assert len(og)==1 and 12<=og[0][3]<=18 and og[0][4] and ntok(B)==nb0+2
    # elimina una copia: il modello resta
    A.click('#tokens .token:has-text("Goblin arciere 2")'); A.wait_for_timeout(300); A.click('#eDel'); A.click('#eDel'); A.wait_for_timeout(1000)
    print('copia eliminata:',[t[0] for t in tk()],'| libreria',libn()); assert 'Goblin arciere 2' not in [t[0] for t in tk()] and libn()==['Goblin arciere','Ogre']
    A.click('#tokens .token >> nth=0'); A.wait_for_timeout(300); A.click('.tab[data-pane=pMap]'); A.click('.tab[data-pane=pTok]'); A.wait_for_timeout(300)
    print('scheda Pedine aperta: dettagli chiusi',not A.is_visible('#editor')); assert not A.is_visible('#editor')
    # Salva nella libreria (dalla scheda di una pedina) ed Elimina dalla libreria (le copie restano)
    A.click('#tokens .token:has-text("Goblin arciere")'); A.wait_for_timeout(300); A.fill('#eName','Capo goblin'); A.press('#eName','Tab'); A.wait_for_timeout(500); A.click('#eLib'); A.wait_for_timeout(900)
    print('salvata nella libreria:',libn()); assert libn()==['Capo goblin','Goblin arciere','Ogre']
    A.click('#llist .titem:has-text("Ogre") .n'); A.wait_for_timeout(300); A.click('#lDel'); A.click('#lDel'); A.wait_for_timeout(900)
    print('Ogre tolto dalla libreria:',libn(),'| copia resta',[t[0] for t in tk()]); assert libn()==['Capo goblin','Goblin arciere'] and 'Ogre' in [t[0] for t in tk()]
    # le vecchie pedine «pronte» (off) diventano modelli della libreria
    A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',s.tid,'gmTokens','vecchia'),{name:'Scheletro 3',off:true,hidden:true,x:0,y:0,size:1,owner:'',scene:s.S.scene,hp:13,maxHp:13,bars:[]}))"); A.wait_for_timeout(1500)
    print('migrata:',libn(),'| gmTokens vecchia',any(t['_id']=='vecchia' for t in col(A,'gmTokens'))); assert 'Scheletro' in libn() and not any(t['_id']=='vecchia' for t in col(A,'gmTokens'))
    # personaggio di un giocatore in un'altra scena: compare sotto la libreria; ▶ lo porta in questa scena
    uid=[m['_id'] for m in col(A,'members') if m.get('role')=='player'][0]
    A.evaluate("([u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all([f.setDoc(f.doc(f.db,'tables',s.tid,'tokens','pg1'),{name:'Brakkar',color:'',x:1,y:1,size:1,owner:u,scene:'altrove'}),f.setDoc(f.doc(f.db,'tables',s.tid,'tokenPriv','pg1'),{owner:u,hp:20,maxHp:20,hpHide:false,bars:[]})]))",[uid]); A.wait_for_timeout(1200)
    print('PG in altre scene:',A.inner_text('#llist').split('\n')[-3:]); assert A.locator('#lpcs .titem.pc:has-text("Brakkar")').count()==1
    A.click('#lpcs .titem.pc:has-text("Brakkar") .lplay'); A.wait_for_timeout(1200)
    print('PG portato qui:',[t[0] for t in tk()],'| ancora in elenco',A.locator('#lpcs .titem.pc').count()); assert 'Brakkar' in [t[0] for t in tk()] and A.locator('#lpcs .titem.pc').count()==0
    # copia nascosta assegnata a un giocatore: diventa visibile e lui può muoverla
    A.click('#llist .titem:has-text("Capo goblin") .n'); A.wait_for_timeout(300); A.check('#lHid'); A.wait_for_timeout(500); A.click('#lPlay'); A.wait_for_timeout(1200); A.select_option('#eOwner',uid); A.wait_for_timeout(1500)
    pc=[t for t in col(A,'tokens') if t.get('owner')==uid and t['_id']!='pg1']; print('assegnata al giocatore:',[(t['name'],t.get('hidden')) for t in pc],'| il giocatore la vede',B.locator('#tokens .token:has-text("Capo goblin")').count()); assert len(pc)==1 and not pc[0].get('hidden') and B.locator('#tokens .token:has-text("Capo goblin")').count()>=1
    # una sola scheda aperta alla volta: pedina sulla mappa oppure modello della libreria
    A.click('#llist .titem:has-text("Goblin arciere") .n'); A.wait_for_timeout(300); s1=(A.is_visible('#libEd'),A.is_visible('#editor'))
    A.click('#tokens .token:has-text("Capo goblin") >> nth=0'); A.wait_for_timeout(300); s2=(A.is_visible('#libEd'),A.is_visible('#editor'))
    print('una scheda alla volta: modello',s1,'| pedina',s2); assert s1==(True,False) and s2==(False,True)
    # sezioni che si riducono: Libreria e In questa scena
    n1=A.locator('#tlist .titem').count(); A.click('#tlist .tsec.coll'); A.wait_for_timeout(300); n2=A.locator('#tlist .titem').count()
    A.click('#libBox .lsec .lbl'); A.wait_for_timeout(300); l2=A.locator('#llist .titem').count()
    print('riduci: scena',n1,'→',n2,'| libreria →',l2); assert n1>0 and n2==0 and l2==0
    A.click('#tlist .tsec.coll'); A.click('#libBox .lsec .lbl'); A.wait_for_timeout(300); assert A.locator('#tlist .titem').count()==n1 and A.locator('#llist .titem').count()>0
    # Seleziona: tasto destro su un punto libero sposta la mappa; clic su un muro apre la sua finestrella
    A.evaluate("import('/js/gioco/menu.js').then(m=>m.setTool('select'))"); A.wait_for_timeout(200)
    c0=cam(); A.mouse.move(900,600); A.mouse.down(button='right'); A.mouse.move(800,550,steps=5); A.mouse.up(button='right'); A.wait_for_timeout(200)
    c1=cam(); print('destro trascina:',c0,'→',c1); assert c1==[c0[0]-100,c0[1]-50]
    g=A.evaluate("import('/js/gioco/stato.js').then(s=>{const g=s.grid();return [g.ox,g.oy,g.size]})"); ox,oy,gs=g
    A.evaluate("([a,b,c,d])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,...s.sp('walls','wsel')),{x1:a,y1:b,x2:c,y2:d,t:'wall',open:false,locked:false}))",[ox+12*gs,oy+3*gs,ox+12*gs,oy+6*gs]); A.wait_for_timeout(600)
    x,y=scr(A,ox+12*gs,oy+4.5*gs); A.mouse.click(x,y); A.wait_for_timeout(300); print('finestrella muro:',A.is_visible('#wallPop')); assert A.is_visible('#wallPop') and A.is_visible('#wpT')
    A.mouse.click(x-250,y+150); A.wait_for_timeout(300); print('clic altrove la chiude:',not A.is_visible('#wallPop')); assert not A.is_visible('#wallPop')
    print('errori',errs); assert not errs; b.close()
