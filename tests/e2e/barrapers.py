import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Barra in basso: linguetta Azioni (le azioni di tutti fuori da «Tutto») e barra personalizzabile (✎: riordina,
# nascondi, fissa da un'altra linguetta, ripristina), salvata nella scheda.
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
    for pg in (A,B): pg.evaluate(SPIA)
    def att(): return A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>Object.assign({_id:k.split('/').pop()},v)).sort((a,b)=>a.ts-b.ts)")
    def hp(id): return A.evaluate("import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id==='%s')||{}).hp)"%id)
    def mira(pg,da,info,forza='false'): return pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    def clicca(pg,id): pg.click('#tokens .token[data-id="%s"]'%id); pg.wait_for_timeout(1200)
    SPADA={'arma':'Scimitarra','bon':5,'dmg':'1d6+3','tipo':'Taglienti'}

    # scheda del personaggio (pedina senza personaggio dell'account: la scheda sta nel tavolo)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),{v:1,nome:'Brakkar',speed:'9 m',classes:[{n:'Barbaro',lv:7}],ab:{for:18,des:14,cos:16,int:8,sag:12,car:10},atk:[{n:'Tridente',ab:'for',prof:true,dmg:'1d8',addMod:true,type:'Perforanti'},{n:'Arco corto',ab:'des',prof:true,dmg:'1d6',addMod:true,type:'Perforanti'},{n:'Spadone',ab:'for',prof:true,dmg:'2d6',addMod:true,type:'Taglienti'},{n:'Morso',ab:'for',prof:true,dmg:'1d4',addMod:true,type:'Perforanti'}],inv:{items:[{n:'Pozione di guarigione',q:2},{n:'Corda di canapa',q:1},{n:'Pugnale',q:1}]},hud:{eq:{mano2:'Pugnale'}},res:[{n:'Ira',auto:'ira',u:1}],featList:[{n:'Ira'},{n:'Attacco irruento'},{n:'Attacco extra'},{n:'Rami dell\\'albero',src:'Albero del Mondo 6',d:'Reazione: una creatura entro 9 m fa un TS di Forza o viene teletrasportata accanto a te.'}],ac:{mode:'barb'}}))",tid)
    B.wait_for_timeout(1500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))"); B.wait_for_timeout(1200)
    A.evaluate("t=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'regole','auto'),{azioni:true,lotta:true}))",tid)
    A.evaluate("t=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.setDoc(f.doc(f.db,'tables',t,'scenes',s.S.scene,'combat','main'),{on:true,round:1,started:true,turn:'e1',next:'',entries:[{id:'e1',toks:['pg'],name:'Brakkar',pc:true,ini:15,set:true}]}))",tid); B.wait_for_timeout(2500)
    sh=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    nomi=lambda: B.evaluate("[...document.querySelectorAll('#hudBar .hbGrid .hbS[data-act]')].map(b=>b.getAttribute('aria-label'))")
    tabs=B.evaluate("[...document.querySelectorAll('#hudBar .hbTabs [data-act^=tab]')].map(b=>b.textContent)"); print('linguette:',tabs); assert 'Azioni' in tabs
    tutto=nomi(); print('Tutto:',tutto); assert 'Scatto' not in tutto and 'Afferrare' not in tutto
    B.click('#hudBar [data-act="tab:azioni"]'); B.wait_for_timeout(300); az=nomi(); print('Azioni:',az); assert az[:2]==['Scatto','Disimpegno'] and 'Afferrare' in az
    B.click('#hudBar [data-act="tab:tutto"]'); B.wait_for_timeout(300)
    # ✎: nascondi Riposo breve, fissa Atletica (Prove), sposta l'Iniziativa al primo posto
    B.click('#hudBar [data-ed=on]'); B.wait_for_timeout(300)
    B.click('#hudBar .hbS[aria-label="Riposo breve"] [data-ed]'); B.wait_for_timeout(600)
    B.click('#hudBar [data-ed=add]'); B.wait_for_timeout(300); B.click('#hudBar .hbAgg [data-k="roll|Atletica"]'); B.wait_for_timeout(600)
    sorg=B.locator('#hudBar .hbS[aria-label="Iniziativa"]').bounding_box(); dest=B.locator('#hudBar .hbGrid .hbS[data-i="0"]').bounding_box()
    B.mouse.move(sorg['x']+20,sorg['y']+20); B.mouse.down(); B.mouse.move(dest['x']+20,dest['y']+20,steps=5); B.mouse.up(); B.wait_for_timeout(800)
    B.locator('#hudBar').screenshot(path='/tmp/barra_modifica.png')
    B.click('#hudBar [data-ed=fatto]'); B.wait_for_timeout(800)
    dopo=nomi(); print('dopo Fatto:',dopo); b_=sh().get('barra'); print('salvata:',b_)
    assert dopo[0]=='Iniziativa' and 'Riposo breve' not in dopo and 'Atletica' in dopo
    B.locator('#hudBar').screenshot(path='/tmp/barra_dopo.png')
    # le icone funzionano ancora: Atletica tira
    B.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.roll=(f,l)=>{window.__r=l;return null}})"); B.click('#hudBar .hbS[aria-label="Atletica"]'); B.wait_for_timeout(300); assert 'Atletica' in (B.evaluate("window.__r") or '')
    # ↺ Ripristina
    B.click('#hudBar [data-ed=on]'); B.click('#hudBar [data-ed=reset]'); B.click('#hudBar [data-ed=fatto]'); B.wait_for_timeout(800)
    r=nomi(); print('ripristinata:',r); assert 'Riposo breve' in r and 'Atletica' not in r and r[0]!='Iniziativa'
    print('errori', errs)
    b.close()
