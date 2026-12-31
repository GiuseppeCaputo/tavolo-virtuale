import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Blocco 8b, classi: Paladino (Imposizione delle mani su di sé e su un altro), Ladro (Colpo astuto, Mira ferma, Inafferrabile,
# Colpo di fortuna), Fortuna dell'halfling sui tiri per colpire.
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
# scritte dei colpi (numeri, Mancato…) comparse nella pagina
with sync_playwright() as p:
    # (blocco A in mattoncini.py) Mattoncini, blocco D: passivi (vantaggio e immunità contro le condizioni sulla carta del Master) e recuperi quando si tira l'iniziativa.
    # Mattoncini: dopo un colpo a segno il giocatore vede le proposte (Punizione divina con lo slot, Colpo stordente,
    # un privilegio scritto a mano); confermando, al Master arriva la carta: danni extra senza TS, oppure TS + condizione.
    # Aggressore selvaggio: sulla carta dei danni del Master «ritira», una volta per turno.
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    B=ctx.new_page(); B.on('pageerror',lambda e:errs.append('B '+str(e))); routes(B); B.goto(url); B.wait_for_timeout(500); reg(B,'Marco','m@t.it'); B.click('#joinBtn'); B.wait_for_timeout(700)
    A.click('#playLink'); A.wait_for_timeout(1200); B.click('#playLink'); B.wait_for_timeout(1200)
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    tid=A.evaluate("new URLSearchParams(location.search).get('t')")
    uidB=B.evaluate("import('/js/gioco/stato.js').then(s=>s.S.user.uid)")
    A.evaluate("""([t,u])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{
      const K=(id,o,hp,ca,mon)=>Promise.all([f.setDoc(f.doc(f.db,'tables',t,'tokens',id),Object.assign({x:0,y:0,size:1,owner:'',color:'',scene:s.S.scene},o)),
        f.setDoc(f.doc(f.db,'tables',t,'tokenPriv',id),Object.assign({owner:o.owner||'',hp,maxHp:hp,ca,hpHide:false,bars:[]},mon?{mon}:{}))]);
      return Promise.all([K('pg',{name:'Brakkar',x:5,y:5,owner:u},120,15),K('gob',{name:'Goblin',x:6,y:5},60,15,'goblin-warrior'),K('al',{name:'Aldo',x:5,y:6},40,12)]);
    })""", [tid,uidB])
    A.wait_for_timeout(1500)
    def turno(e,r):
        E=[{'id':'e1','toks':['pg'],'name':'Brakkar','pc':True,'ini':20,'set':True},{'id':'e2','toks':['gob'],'name':'Goblin','pc':False,'ini':15,'set':True}]
        A.evaluate("""([e,r,ents])=>Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>{const c={on:true,round:r,started:true,turn:e,next:'',entries:ents};
          return f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combatGm','main'),c).then(()=>f.setDoc(f.doc(f.db,'tables',s.tid,'scenes',s.S.scene,'combat','main'),c))})""",[e,r,E])
        A.wait_for_timeout(2200)
    def scheda(d):
        base={'v':1,'nome':'Brakkar','ab':{'for':20,'des':16,'cos':16,'int':8,'sag':14,'car':10},'prof':{'armi':'Armi semplici e da guerra','arm':'Armature leggere e medie; scudi'},'attivi':{},'hud':{'mel':0}}
        base.update(d); A.evaluate("([t,s])=>import('/js/firebase.js').then(f=>f.setDoc(f.doc(f.db,'tables',t,'sheets','pg'),s))",[tid,base]); A.wait_for_timeout(1500)
    SH=lambda: A.evaluate("t=>JSON.parse(localStorage.fakeDb)['tables/'+t+'/sheets/pg']",tid)
    TK=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>{const t=s.S.tokens.find(o=>o.id===id);return {x:t.x,y:t.y,ef:t.ef||{},st:t.st||{},conds:t.conds||{}}})",id)
    att=lambda: A.evaluate("Object.entries(JSON.parse(localStorage.fakeDb)).filter(([k])=>k.includes('/attacchi/')).map(([k,v])=>v).sort((a,b)=>a.ts-b.ts)")
    MVon=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.MV.on)")
    fineMV=lambda: B.evaluate("import('/js/gioco/movimento.js').then(m=>m.fineMuovi())")
    ico=lambda n: B.click('#hudBar .hbS[aria-label="%s"]'%n)
    tab=lambda k: B.click('#hudBar .hbTabs [data-act="tab:%s"]'%k)
    mira=lambda pg,da,info,forza='false': pg.evaluate("([d,i])=>import('/js/gioco/stato.js').then(s=>s.hooks.attacca(d,i,%s))"%forza,[da,info])
    HP=lambda id: A.evaluate("id=>import('/js/gioco/stato.js').then(s=>(s.S.tokens.find(t=>t.id===id)||{}).hp)",id)
    B.evaluate("import('/js/gioco/stato.js').then(s=>s.select('pg'))")
    # ---------- Paladino 5: Imposizione delle mani ----------
    A.evaluate("import('/js/gioco/stato.js').then(s=>{s.hooks.changeTok('al',{hp:20})})"); A.wait_for_timeout(500)
    scheda({'classes':[{'n':'Paladino','lv':5}],'featList':[{'n':'Imposizione delle mani'}],'res':[{'n':'Imposizione delle mani (PF)','auto':'imposiz','u':0}],'atk':[]})
    turno('e1',1); tab('tutto'); B.wait_for_timeout(300)
    ico('Imposizione delle mani'); B.wait_for_timeout(600)
    B.screenshot(path=OUT+'classi_imposizione.png')
    B.select_option('#impChi','al'); B.fill('#impPf','7'); B.click('#modalBody [data-k=cura]'); B.wait_for_timeout(3000)
    print('Aldo curato:',HP('al'),'riserva usata',SH()['res'][0]['u']); assert HP('al')==27 and SH()['res'][0]['u']==7
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('pg',{hp:100,conds:{avvelenato:1}}))"); A.wait_for_timeout(800)
    turno('e2',1); turno('e1',2); tab('tutto'); B.wait_for_timeout(300)
    ico('Imposizione delle mani'); B.wait_for_timeout(600); B.select_option('#impChi','pg'); B.click('#modalBody [data-k=veleno]'); B.wait_for_timeout(1500)
    print('veleno tolto:',TK('pg')['conds'],SH()['res'][0]['u']); assert not TK('pg')['conds'].get('avvelenato') and SH()['res'][0]['u']==12
    # ---------- Ladro 14: Colpo astuto (Veleno) ----------
    scheda({'classes':[{'n':'Ladro','lv':14}],'featList':[{'n':'Attacco furtivo'},{'n':'Colpo astuto'},{'n':'Colpo astuto migliorato'},{'n':'Colpi infidi'},{'n':'Mira ferma'}],
      'atk':[{'n':'Stocco','ab':'acc','prof':True,'dmg':'1d8','addMod':True,'type':'perforanti','note':'Accurata'}],'res':[]})
    turno('e2',2); turno('e1',3); tab('tutto'); B.wait_for_timeout(300)
    ico('Attacco furtivo'); B.wait_for_timeout(800)
    B.screenshot(path=OUT+'classi_astuto.png')
    B.click('#modalBody [data-k=veleno]'); B.wait_for_timeout(400); B.click('#modalBody [data-k=""]'); B.wait_for_timeout(800)
    print('Colpo astuto:',SH()['attivi']); assert SH()['attivi'].get('astuto')=='veleno'
    B.evaluate("window.__dado=15"); ico('Stocco'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('attacco:',{k:a.get(k) for k in ['ca','cacd','dmg']}); assert a['ca']=='veleno' and a['cacd']==16 and '6d6' in a['dmg']
    A.evaluate("window.__dado=1"); A.click('#attCarte [data-k=si]'); A.wait_for_timeout(1200); A.click('#attCarte [data-k=dan][data-v=uno]'); A.wait_for_timeout(4000); A.evaluate("window.__dado=0")
    g=TK('gob'); print('goblin:',g['conds'],g['ef'].get('d',{}).get('avvelenato')); assert g['conds'].get('avvelenato') and g['ef']['d']['avvelenato']['ts']=='cos'
    # Mira ferma: vantaggio e velocità 0 (nuovo turno, senza essersi mossi)
    turno('e2',3); turno('e1',4); tab('tutto'); B.wait_for_timeout(300)
    ico('Mira ferma'); B.wait_for_timeout(800); print('Mira ferma:',SH()['attivi'],B.inner_text('#hudBar .hbMv')); assert SH()['attivi'].get('miraFerma') and '0 m' in B.inner_text('#hudBar .hbMv')
    B.evaluate("window.__dado=12"); ico('Stocco'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    a=att()[-1]; print('con Mira ferma:',a.get('adv'),a.get('nota')); assert a['adv']==1 and 'Mira ferma' in a.get('nota','') and not SH()['attivi'].get('miraFerma')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500)
    # ---------- Ladro 20: Inafferrabile e Colpo di fortuna ----------
    scheda({'classes':[{'n':'Ladro','lv':20}],'featList':[{'n':'Inafferrabile'},{'n':'Colpo di fortuna'}],'res':[{'n':'Colpo di fortuna','auto':'cfort','u':0}],
      'atk':[{'n':'Stocco','ab':'acc','prof':True,'dmg':'1d8','addMod':True,'type':'perforanti','note':'Accurata'}]})
    print('Inafferrabile sulla pedina:',TK('pg')['st'].get('inaf')); assert TK('pg')['st'].get('inaf')
    A.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.changeTok('gob',{conds:{},ef:{}}))"); A.wait_for_timeout(800)
    turno('e2',4); A.evaluate("window.__dado=10")
    mira(A,'gob',{'arma':'Scimitarra','bon':4,'dmg':'1d6+2','tipo':'taglienti','adv':1},'true'); A.wait_for_timeout(300); A.click('#tokens .token[data-id="pg"]'); A.wait_for_timeout(2500)
    a=att()[-1]; print('attacco al ladro:',a.get('adv'),a.get('nota')); assert a['adv']==0 and 'inafferrabile' in a.get('nota','')
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(1500); A.evaluate("window.__dado=0")
    turno('e1',5); tab('tutto'); B.wait_for_timeout(300)
    B.evaluate("window.__dado=3"); ico('Stocco'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(2500)
    A.click('#attCarte [data-k=no]'); A.wait_for_timeout(3000)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('dopo il mancato:',pt.replace('\n',' | ')[:150]); assert 'Colpo di fortuna' in pt
    B.click('#propCarta [data-pk=usa]'); B.wait_for_timeout(1000); print('uso:',SH()['res'][0]['u']); assert SH()['res'][0]['u']==1
    # ---------- Halfling: Fortuna sul tiro per colpire ----------
    scheda({'classes':[{'n':'Guerriero','lv':1}],'featList':[{'n':'Fortuna'}],'res':[],'atk':[{'n':'Spada corta','ab':'acc','prof':True,'dmg':'1d6','addMod':True,'type':'perforanti','note':'Accurata, leggera'}]})
    turno('e2',5); turno('e1',6); tab('tutto'); B.wait_for_timeout(300)
    B.evaluate("window.__dado=1"); ico('Spada corta'); B.wait_for_timeout(500); B.evaluate("import('/js/gioco/stato.js').then(s=>s.hooks.mira('gob'))"); B.wait_for_timeout(3000)
    pt=B.inner_text('#propCarta') if B.is_visible('#propCarta') else ''; print('1 naturale:',pt.replace('\n',' | ')[:150]); assert 'Fortuna' in pt
    B.evaluate("window.__dado=14"); B.click('#propCarta [data-pk=ritira]'); B.wait_for_timeout(3000)
    l=att(); print('ritirato:',l[-2].get('stato'),l[-1].get('d20'),l[-1].get('nota')); assert l[-2]['stato']=='annullato' and l[-1]['d20']==14 and 'Fortuna' in l[-1].get('nota','')
    print('errori',errs); assert not errs
    b.close()
