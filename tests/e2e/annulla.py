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
# Blocco 14: annulla/ripeti, strumento Seleziona, copia/incolla/duplica/elimina
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1500)
    def toks(): return A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.tokens.map(t=>[t.name,t.x,t.y,t.hp,t.maxHp,!!t.hidden]).sort()})()")
    def props(): return A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.props.map(o=>[o.k,o.x,o.y]).sort()})()")
    def key(k): A.locator('#viewport').hover(); A.keyboard.press(k); A.wait_for_timeout(900)
    def drag(name,dc,dr):
        e=A.locator('#tokens .token:has-text("%s")'%name).first.bounding_box(); z=A.evaluate("(async()=>{const m=await import('/js/gioco/stato.js');return m.S.cam.z*m.grid().size})()")
        x=e['x']+e['width']/2; y=e['y']+e['height']/2; A.mouse.move(x,y); A.mouse.down(); A.mouse.move(x+dc*z/2,y+dr*z/2,steps=4); A.mouse.move(x+dc*z,y+dr*z,steps=4); A.mouse.up(); A.wait_for_timeout(1200)
    # nuova pedina → annulla → ripeti
    A.click('[data-pane=pTok]'); A.click('#addTok'); A.wait_for_timeout(900); A.click('#tlist .titem.off .tplay'); A.wait_for_timeout(500); print('creata:',toks())
    key('Control+z'); print('Ctrl+Z:',toks(),'|',A.inner_text('#toast')); assert toks()==[]
    key('Control+y'); print('Ctrl+Y:',toks()); assert len(toks())==1
    # nome, poi annulla
    A.click('#tlist .titem'); A.wait_for_timeout(300); A.fill('#eName','Goblin'); A.press('#eName','Tab'); A.wait_for_timeout(1300); A.uncheck('#eHid'); A.wait_for_timeout(1300)
    print('nome e visibile:',toks()); key('Control+z'); print('annulla «mostra»:',toks()); assert toks()[0][5]==True
    key('Control+y'); A.wait_for_timeout(300)
    # sposta e annulla
    p0=toks()[0][1:3]; drag('Goblin',2,1); p1=toks()[0][1:3]; print('spostata',p0,'→',p1); key('Control+z'); print('annulla spostamento:',toks()[0][1:3]); assert toks()[0][1:3]==p0
    # oggetto
    A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('props')})()"); A.wait_for_timeout(300)
    A.evaluate("(async()=>{const m=await import('/js/gioco/oggetti.js');const vr=document.getElementById('viewport').getBoundingClientRect();const s=await import('/js/gioco/stato.js');const c=s.S.cam;const wx=(vr.width*.75-c.x)/c.z,wy=(vr.height*.5-c.y)/c.z;m.build.setKind('colonna');const [x,y]=m.build.snap('colonna',0,1,wx,wy);m.build.place(x,y);m.build.setKind(null)})()"); A.wait_for_timeout(900); print('oggetto:',props()); vr=A.locator('#viewport').bounding_box()
    key('Control+z'); print('annulla oggetto:',props()); assert props()==[]
    key('Control+y'); A.wait_for_timeout(300); A.keyboard.press('Escape'); A.keyboard.press('Escape'); A.wait_for_timeout(300)
    # seconda pedina
    A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('move')})()"); A.click('#addTok'); A.wait_for_timeout(900); A.click('#tlist .titem.off .tplay'); A.wait_for_timeout(500)
    print('pedine:',toks(),'oggetti',props())
    # strumento Seleziona: rettangolo su tutto
    A.click('#toolBtn'); A.click('#toolMenu [data-tool=select]'); A.wait_for_timeout(200)
    A.mouse.move(vr['x']+40,vr['y']+120); A.mouse.down(); A.mouse.move(vr['x']+vr['width']-40,vr['y']+vr['height']-40,steps=8); A.mouse.up(); A.wait_for_timeout(500)
    print('barra:',A.inner_text('#selBar').replace('\n',' | ')); assert '2 pedine' in A.inner_text('#selBar') and 'oggett' not in A.inner_text('#selBar')   # gli oggetti si modificano solo in 3D
    A.screenshot(path=OUT+'sel_rett.png')
    t0=toks(); o0=props(); drag('Goblin',-2,1); t1=toks(); o1=props(); print('selezione spostata: pedine',t0,'→',t1,'| oggetto',o0,'→',o1)
    assert all(a[1]-2==bb[1] and a[2]+1==bb[2] for a,bb in zip(t0,t1)) and o1==o0
    key('Control+z'); print('annulla spostamento selezione:',toks()==t0 and props()==o0); assert toks()==t0 and props()==o0
    # copia e incolla
    key('Control+c'); A.mouse.move(vr['x']+200,vr['y']+500); A.keyboard.press('Control+v'); A.wait_for_timeout(1500)
    print('dopo incolla:',toks(),props()); names=[t[0] for t in toks()]; assert len(toks())==4 and len(props())==1 and 'Goblin 2' in names
    print('barra sulle copie:',A.inner_text('#selBar').split('\n')[0])
    key('Control+z'); print('annulla incolla:',len(toks()),len(props())); assert len(toks())==2 and len(props())==1
    # duplica una pedina dal menu del tasto destro (strumento Sposta)
    A.keyboard.press('Escape'); A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('move')})()"); A.wait_for_timeout(200)
    A.click('#tokens .token:has-text("Goblin")', button='right'); A.wait_for_timeout(300); A.click('#tokMenu .tmItem[data-cat=dup]'); A.wait_for_timeout(1500)
    print('duplicata dal menu:',[t[0] for t in toks()]); assert len(toks())==3
    # Canc dopo una selezione: le pedine tornano tra le pronte; poi annulla (torna tutto, anche i dati riservati)
    A.click('#toolBtn'); A.click('#toolMenu [data-tool=select]'); A.wait_for_timeout(200)
    A.mouse.move(vr['x']+40,vr['y']+120); A.mouse.down(); A.mouse.move(vr['x']+vr['width']-40,vr['y']+vr['height']-40,steps=8); A.mouse.up(); A.wait_for_timeout(500)
    before=toks(); key('Delete'); res=A.evaluate("import('/js/gioco/stato.js').then(m=>(m.S.reserve||[]).length)")
    print('Canc (togli dal campo):',toks(),props(),'| pronte',res); assert toks()==[] and len(props())==1 and res==len(before)
    key('Control+z'); A.wait_for_timeout(500); print('annulla eliminazione:',toks()==before,len(props())); assert toks()==before and len(props())==1
    # barra della selezione: i pulsanti funzionano (prima il clic arrivava alla mappa e svuotava la selezione)
    A.click('#toolBtn'); A.click('#toolMenu [data-tool=select]'); A.wait_for_timeout(200)
    A.mouse.move(vr['x']+40,vr['y']+120); A.mouse.down(); A.mouse.move(vr['x']+vr['width']-40,vr['y']+vr['height']-40,steps=8); A.mouse.up(); A.wait_for_timeout(500)
    n0=len(toks()); A.click('#selBar [data-a=dup]'); A.wait_for_timeout(1500); print('barra Duplica:',n0,'→',len(toks()),len(props())); assert len(toks())==2*n0 and len(props())==1
    key('Control+z'); assert len(toks())==n0
    A.mouse.move(vr['x']+40,vr['y']+120); A.mouse.down(); A.mouse.move(vr['x']+vr['width']-40,vr['y']+vr['height']-40,steps=8); A.mouse.up(); A.wait_for_timeout(500)
    A.click('#selBar [data-a=vis]'); A.wait_for_timeout(1200); print('barra Mostra/Nascondi:',A.inner_text('#selBar [data-a=vis]'))
    # tasto destro su una pedina della selezione: Elimina vale per tutte le pedine scelte
    A.click('#tokens .token.msel >> nth=0', button='right'); A.wait_for_timeout(300)
    lb=A.inner_text('#tokMenu .tmItem[data-cat=del]'); print('voce:',lb); assert str(n0)+' pedine' in lb
    A.click('#tokMenu .tmItem[data-cat=del]'); A.wait_for_timeout(1200); print('dopo Elimina dal tasto destro:',len(toks()),'oggetti',len(props())); assert len(toks())==0 and len(props())==1
    key('Control+z'); A.wait_for_timeout(500); assert len(toks())==n0 and len(props())==1
    # Alt tenuto premuto: selezione al volo, poi si torna a Sposta e la selezione resta
    A.evaluate("(async()=>{const m=await import('/js/gioco/menu.js');m.setTool('move')})()"); A.keyboard.press('Escape'); A.wait_for_timeout(200)
    A.keyboard.down('Alt'); A.wait_for_timeout(150); tool=A.evaluate("document.getElementById('toolBtn').textContent")
    A.click('#tokens .token >> nth=0', modifiers=['Alt']); A.click('#tokens .token >> nth=1', modifiers=['Alt']); A.wait_for_timeout(200)
    A.keyboard.up('Alt'); A.wait_for_timeout(200)
    print('con Alt:',tool,'| dopo:',A.evaluate("document.getElementById('toolBtn').textContent"),'| scelte:',A.locator('#tokens .token.msel').count())
    assert 'Seleziona' in tool and 'Sposta' in A.evaluate("document.getElementById('toolBtn').textContent") and A.locator('#tokens .token.msel').count()==2
    # dopo Alt, con «Sposta»: trascinando una pedina scelta si sposta tutta la selezione
    t0=toks(); bb=A.locator('#tokens .token.msel >> nth=0').bounding_box(); cx,cy=bb['x']+bb['width']/2,bb['y']+bb['height']/2; cell=bb['width']
    A.mouse.move(cx,cy); A.mouse.down(); A.mouse.move(cx+cell*.5,cy,steps=4); A.mouse.move(cx+cell*1.1,cy,steps=4); A.mouse.up(); A.wait_for_timeout(1200)
    t1=toks(); moved=[(a[0],a[1],b[1]) for a,b in zip(t0,t1) if a[1]!=b[1]]; print('spostate insieme:',moved); assert len(moved)==2 and all(b-a==1 for _,a,b in moved)
    print('errori',errs); b.close()
