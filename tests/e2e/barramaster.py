# Barra del Master nel turno di una creatura: compare solo al Master (non al giocatore), con le azioni del bestiario
# (l'attacco apre la mira, le altre segnano l'azione), Muovi con i metri della creatura e la scheda completa.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Barra in basso (stile Baldur's Gate 3), fila dei turni del giocatore, «Muovi» con il percorso, «Fine turno».
# (impostazione presa dalla prova degli attacchi): il giocatore (solo nel suo turno) sceglie il bersaglio, il server tira, il Master
# conferma (Colpito / Mancato / Modifica), i danni si tirano e i PF scendono; tutti vedono l'attacco (2D e 3D).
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
      return Promise.all([K('pg',{name:'Brakkar',x:4,y:4,owner:u,m3:'bandito',ar:'scimitarra'},30,16),K('gob',{name:'Goblin',x:5,y:4,m3:'goblin',ar:'scimitarra'},20,15).then(()=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{mon:'goblin-minion'})),K('orco',{name:'Orco',x:8,y:8},15,13)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    for pg in (A,B): pg.evaluate("localStorage.setItem('tv_barra','0')") if False else None
    assert A.is_hidden('#hudBarGm') if A.locator('#hudBarGm').count() else True, 'fuori dal combattimento niente barra'
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{on:true,round:1,started:true,turn:'e2',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true},{id:'e2',toks:['gob'],name:'Goblin',pc:false,ini:12,set:true}]}))))",tid)
    A.wait_for_timeout(2500)
    assert A.is_visible('#hudBarGm'), 'barra del Master nel turno del goblin'
    assert B.locator('#hudBarGm').count()==0 or B.is_hidden('#hudBarGm'), 'il giocatore non la vede'
    nomi=A.evaluate("[...document.querySelectorAll('#hudBarGm .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('azioni del goblin:',nomi)
    assert 'Pugnale' in nomi and 'Fuga Agile' in nomi
    print('risorse:',A.inner_text('#hudBarGm .hbRes').replace('\n',' ')); assert '9 m' in A.inner_text('#hudBarGm .hbRes')
    A.hover('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(200); tip=A.inner_text('#hbTip'); print('pugnale:',tip.replace('\n',' | ')); assert '+4' in tip and '1d4+2' in tip
    # attacco: si sceglie il bersaglio (mira); Esc annulla
    A.click('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(500)
    assert A.evaluate("document.body.classList.contains('mira')"); A.keyboard.press('Escape'); A.wait_for_timeout(300)
    assert A.locator('#hudBarGm .hbE.used').count()==0, 'mira annullata: l\'azione non si consuma'
    # attacco vero: bersaglio Brakkar → carta subito («tiro in corso…» o quella vera) e l'azione consumata
    A.click('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(300); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))")
    A.wait_for_timeout(150); print('carta:',A.inner_text('#attCarte')[:80].replace('\n',' ')); assert A.locator('#attCarte .attCarta').count()>=1
    A.wait_for_timeout(1500); assert A.locator('#hudBarGm .hbE.used[data-act="eco:az"]').count()==1
    A.click('#attCarte [data-k=x]'); A.wait_for_timeout(800)
    # un'azione da leggere: segna l'azione bonus
    A.click('#hudBarGm .hbS[aria-label="Fuga Agile"]'); A.wait_for_timeout(300)
    assert A.locator('#hudBarGm .hbE.used[data-act="eco:bo"]').count()==1
    # Muovi: le caselle del goblin (9 m = 6 caselle)
    A.click('#hudBarGm [data-act=muovi]'); A.wait_for_timeout(400); assert A.is_visible('#mvBanner') and '9 m' in A.inner_text('#mvBanner')
    A.keyboard.press('Escape'); A.wait_for_timeout(200)
    # la scheda completa
    A.click('#hudBarGm .hbS[aria-label^="Scheda"]'); A.wait_for_timeout(1000); assert A.is_visible('#mbWin')
    A.keyboard.press('Escape'); A.wait_for_timeout(300)
    mon=lambda m: A.evaluate("([t,m])=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{mon:m}))",[tid,m])
    att=lambda: A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)")
    for _ in range(10):
        if not att() or att()[-1]['stato']!='attesa': break
        A.click('#attCarte [data-k=x]'); A.wait_for_timeout(600)
    # portata: il pugnale del goblin (portata 1,5 m, lancio 6/18 m) sull'orco a 6 m: lo lancia, con svantaggio (Brakkar è accanto)
    A.click('#hudBarGm .hbS[aria-label="Pugnale"]'); A.wait_for_timeout(300); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('orco'))"); A.wait_for_timeout(1500)
    a=att()[-1]; print('pugnale lanciato:',a.get('kind'),'adv',a.get('adv')); assert a['a']=='orco' and a.get('adv')==-1 and a.get('kind')=='arco'
    A.click('#attCarte [data-k=x]'); A.wait_for_timeout(800)
    # il troll: Squarciare (portata 3 m) e Multiattacco in sequenza (1/3 → 2/3 → 3/3)
    mon('troll'); A.wait_for_timeout(1800)
    nomi=A.evaluate("[...document.querySelectorAll('#hudBarGm .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))"); print('azioni del troll:',nomi); assert 'Multiattacco' in nomi and 'Squarciare' in nomi
    # fuori portata (l'orco a 6 m, Squarciare 3 m): avviso sotto il riquadro della mira, senza sovrapporsi
    A.click('#hudBarGm .hbS[aria-label="Squarciare"]'); A.wait_for_timeout(300); A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('orco'))"); A.wait_for_timeout(300)
    rt=A.evaluate("['attMira','toast'].map(i=>{const r=document.getElementById(i).getBoundingClientRect();return [r.top,r.bottom]})"); print('mira / avviso:',rt, A.inner_text('#toast'))
    assert 'fuori portata' in A.inner_text('#toast') and rt[1][0] >= rt[0][1]
    A.keyboard.press('Escape'); A.wait_for_timeout(300)
    A.click('#hudBarGm .hbS[aria-label="Multiattacco"]'); A.wait_for_timeout(500)
    assert A.evaluate("document.body.classList.contains('mira')"), 'parte da solo il primo Squarciare'
    for k in range(3):
        A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('pg'))"); A.wait_for_timeout(1500)
        print('passo',k+1,':',A.inner_text('#hudBarGm .hbSeq') if A.locator('#hudBarGm .hbSeq').count() else 'finito')
        A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1600)
        if k<2: assert A.evaluate("document.body.classList.contains('mira')"), 'il prossimo parte da solo'
    sq=[x for x in att() if x['arma']=='Squarciare']; print('Squarciare lanciati:',len(sq)); assert len(sq)==3
    assert A.locator('#hudBarGm .hbSeq').count()==0 and A.locator('#hudBarGm .hbE.used[data-act="eco:az"]').count()==1
    # il mephit: Soffio di Fuoco (TS Destrezza CD 11, Ricarica 6) su Brakkar; dadi truccati a 1: fallisce
    mon('magma-mephit'); A.wait_for_timeout(1800)
    hp0=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='pg').hp)")
    A.evaluate("window.__dado=1")
    A.click('#hudBarGm .hbS[aria-label="Soffio di Fuoco"]'); A.wait_for_timeout(300)
    assert A.evaluate("document.body.classList.contains('miraArea')"), 'si mira il cono'
    # il mouse su Brakkar (4,4): il cono parte dal mephit (5,4) verso di lui e lo prende
    xy=A.evaluate("([x,y])=>import('/js/gioco/stato.js').then(s=>{const g=s.grid(),r=s.vp.getBoundingClientRect(),cam=s.S.cam;return [r.left+cam.x+(g.ox+(x+.5)*g.size)*cam.z, r.top+cam.y+(g.oy+(y+.5)*g.size)*cam.z]})",[3,4])
    A.mouse.move(xy[0],xy[1]); A.wait_for_timeout(300)
    dentro=A.evaluate("[...document.querySelectorAll('#tokens .token.inArea')].map(e=>e.dataset.id)"); print('nel cono:',dentro); assert 'pg' in dentro
    if os.environ.get('FOTO'): A.screenshot(path='/tmp/cono2d.png')
    A.mouse.click(xy[0],xy[1]); A.wait_for_timeout(600)
    bt=' '.join(A.text_content('#attMira').split()); print('bersagli:',bt); assert 'Brakkar' in bt
    if os.environ.get('FOTO'): A.screenshot(path='/tmp/tsbox.png')
    assert A.locator('#attMira .tsChip').count()==1 and 'Tira i TS (1)' in A.inner_text('#attMira')
    assert A.evaluate("!!document.querySelector('#tokens .token[data-id=pg].bersaglio')"), 'Brakkar evidenziato'
    A.click('#attMira [data-ts=tira]'); A.wait_for_timeout(2500)
    carta=A.inner_text('#tsCarta'); print('carta TS:',carta.replace('\n',' | ')); assert 'tira il giocatore' in carta and A.is_disabled('#tsCarta [data-c=applica]')
    A.click('#tsCarta [data-pg="0:0"]'); A.wait_for_timeout(300); assert 'fallito' in A.inner_text('#tsCarta')
    A.click('#tsCarta [data-c=applica]'); A.wait_for_timeout(1200); A.evaluate("window.__dado=0")
    hp1=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='pg').hp)"); print('PF di Brakkar:',hp0,'→',hp1); assert hp1==hp0-2
    assert 'scarica' in A.get_attribute('#hudBarGm .hbS[aria-label="Soffio di Fuoco"]','class'), 'scarica (ma cliccabile)'
    A.click('#hudBarGm .hbS[aria-label="Soffio di Fuoco"]',button='right'); A.wait_for_timeout(500)
    ms=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='gob').mst)"); print('stato ricariche:',ms); assert not (ms.get('s') or {}).get('Soffio di Fuoco'), 'clic destro: ricaricata'
    # in 3D: il cono segue il mouse sul pavimento
    A.click('#view3dBtn'); A.wait_for_timeout(4000)
    A.click('#hudBarGm .hbS[aria-label="Soffio di Fuoco"]'); A.wait_for_timeout(300)
    vb=A.locator('#viewport').bounding_box(); A.mouse.move(vb['x']+vb['width']*.45, vb['y']+vb['height']*.6); A.wait_for_timeout(600)
    m3=A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.draws||[]).filter(d=>d.id==='__mira').length)"); print('anteprima 3D:',m3); assert m3==1
    if os.environ.get('FOTO'): A.screenshot(path='/tmp/cono3d.png')
    A.keyboard.press('Escape'); A.wait_for_timeout(300)
    assert A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.draws||[]).filter(d=>d.id==='__mira').length)")==0
    A.click('#view3dBtn'); A.wait_for_timeout(1500)
    # dalla scheda della creatura: «Usa» accanto al Soffio fa la stessa cosa del pulsante della barra
    A.click('#hudBarGm .hbS[aria-label^="Scheda"]'); A.wait_for_timeout(1000)
    assert A.locator('#mbWin .sb .tsB').count()>=1, 'pulsante Usa nella scheda'
    A.click('#mbWin .sb .tsB'); A.wait_for_timeout(300)
    assert A.evaluate("document.body.classList.contains('miraArea')"), 'dalla scheda si mira il cono'
    A.keyboard.press('Escape'); A.wait_for_timeout(300); A.keyboard.press('Escape'); A.wait_for_timeout(300)
    # ricarica a inizio turno: scarico, il giro passa, torna al mephit con il d6 truccato a 6 → di nuovo disponibile
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.updateDoc(f.doc(f.db,'tables',t,'tokenPriv','gob'),{mst:{s:{'Soffio di Fuoco':1},g:{},k:''}}))",tid); A.wait_for_timeout(800)
    gira=lambda turn,rnd: A.evaluate("([t,turn,r])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{turn,round:r}))))",[tid,turn,rnd])
    gira('e1',1); A.wait_for_timeout(1000); A.evaluate("window.__dado=6"); gira('e2',2); A.wait_for_timeout(3500); A.evaluate("window.__dado=0")
    ms=A.evaluate("import('/js/gioco/stato.js').then(s=>s.S.tokens.find(t=>t.id==='gob').mst)"); print('dopo la ricarica:',ms); assert not (ms.get('s') or {}).get('Soffio di Fuoco')
    # l'hezrou: Balzo (9 m, costa 3 m) sopra Brakkar fino a (2,4)
    mon('hezrou'); A.wait_for_timeout(1800)
    A.click('#hudBarGm .hbS[aria-label="Balzo"]'); A.wait_for_timeout(400); bt=' '.join(A.text_content('#mvBanner').split()); print('balzo:',bt); assert 'fino a 9 m' in bt
    A.evaluate("import('/js/gioco/movimento.js').then(m=>m.scegli(2,4))"); A.wait_for_timeout(2500)
    p=A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/tokens/gob']",tid); print('atterra in',p['x'],p['y'],'·',A.inner_text('#hudBarGm .hbMv'))
    assert [p['x'],p['y']]==[2,4] and '6 m' in A.inner_text('#hudBarGm .hbMv') and A.locator('#hudBarGm .hbE.used[data-act="eco:bo"]').count()==1
    # il wraith: a piedi 1,5 m, volando 18 m → di base vola; si può scegliere
    mon('wraith'); A.wait_for_timeout(1800)
    modi=A.locator('#hudBarGm .hbModi button').all_inner_texts(); print('modi:',modi, A.inner_text('#hudBarGm .hbMv'))
    assert len(modi)==2 and 'on' in A.get_attribute('#hudBarGm .hbModi [data-act="modo:volare"]','class') and '15 m' in A.inner_text('#hudBarGm .hbMv'), 'stesso turno: 3 m già usati dal balzo'
    A.click('#hudBarGm [data-act=muovi]'); A.wait_for_timeout(400); bt=' '.join(A.text_content('#mvBanner').split()); print('muovi:',bt); assert 'volando' in bt and '15 m' in bt
    A.click('#hudBarGm [data-act="modo:camminare"]'); A.wait_for_timeout(300); assert A.inner_text('#hudBarGm .hbMv').strip().startswith('0 m') and A.is_hidden('#mvBanner'), 'a piedi 1,5 m meno i 3 già fatti'
    # turno del giocatore: la barra del Master sparisce
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{turn:'e1'}))))",tid)
    A.wait_for_timeout(1500); assert A.is_hidden('#hudBarGm')
    if os.environ.get('FOTO'):
        A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>Promise.all(['combat','combatGm'].map(c=>f.updateDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,c,'main'),{turn:'e2'}))))",tid); A.wait_for_timeout(1500); A.screenshot(path='/tmp/barra_master.png')
    print('errori',errs); assert not errs
    b.close()
