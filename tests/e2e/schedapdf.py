import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
# Attacchi di opportunità: il goblin si allontana da Brakkar nel suo turno → icona per Brakkar (Reazione, attacco
# fuori turno accettato dal server); Brakkar si allontana dal goblin → riquadro del Master; Disimpegno li evita.
def routes(pg):
    def mk(f): return lambda route: route.fulfill(path=FAKE+f, headers={'Content-Type':'application/javascript'})
    for name,f in [('firebase-app.js','fake-app.js'),('firebase-auth.js','fake-auth.js'),('firebase-firestore.js','fake-firestore.js'),('firebase-storage.js','fake-storage.js'),('firebase-functions.js','fake-functions.js')]: pg.route('**/firebasejs/*/'+name, mk(f))
    pg.route('**/functions/*.js', lambda route: route.fulfill(path=FUNC+route.request.url.split('/')[-1], headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/three@0.160.0/build/three.module.min.js', lambda route: route.fulfill(path=THREE, headers={'Content-Type':'application/javascript','Access-Control-Allow-Origin':'*'}))
    pg.route('**/fonts.googleapis.com/**', lambda route: route.fulfill(body='', headers={'Content-Type':'text/css'}))
def reg(pg,name,email):
    pg.click('[data-auth=register]');pg.fill('#aName',name);pg.fill('#aEmail',email);pg.fill('#aPass','segreta1');pg.fill('#aPass2','segreta1');pg.click('#authSubmit');pg.wait_for_timeout(900)
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); ctx=b.new_context(viewport={'width':1920,'height':1000}); ctx.add_init_script(NOANIM); errs=[]
    A=ctx.new_page(); A.on('pageerror',lambda e:errs.append('A '+str(e))); routes(A); A.goto('http://localhost:8123/'); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
    reg(A,'Giuseppe','g@t.it'); A.fill('#newTableName','La Cripta');A.click('#newTableForm button');A.wait_for_timeout(700);A.click('#mkInv');A.wait_for_timeout(400)
    url=A.inner_text('#invUrl')
    A.click('#playLink'); A.wait_for_timeout(1500)
    # un chierico di 7° livello come quello della scheda di prova: incantesimi, armi, privilegi, equipaggiamento
    b64=A.evaluate("""()=>Promise.all([import('/js/gioco/regole.js'),import('/js/gioco/schedapdf.js')]).then(async ([R,P])=>{
      const s=R.blankSheet('KumBa Turdumeo','');
      Object.assign(s,{specie:'Goliath',bg:'Sapiente',all:'Neutrale buono',size:'Media',speed:'10,5 m',insp:true,thp:5,
        classes:[{n:'Chierico',sub:'Dominio della Luce',lv:7,hd:8,used:2}],ab:{for:8,des:14,cos:16,int:8,sag:18,car:8},
        sk:{intuizione:1,religione:1,arcano:1,storia:1},prof:{armi:'Armi semplici',arm:'Leggere, medie, scudi',str:'Strumenti da falegname',lin:'Comune, Gigante'},
        ac:{mode:'medium',base:14,maxDex:2,shield:true,x:0},
        atk:[{n:'Mazza',ab:'for',prof:true,mag:0,dmg:'1d6',type:'contundenti',note:'Indebolire'},{n:'Balestra leggera',ab:'des',prof:true,mag:0,dmg:'1d8',type:'perforanti',note:'Munizioni, gittata 24/96 m'}],
        featList:[{n:'Incanalare divinità',src:'Chierico 2',d:'Puoi incanalare energia divina 3 volte. Recuperi un uso al riposo breve.'},{n:'Bagliore di interdizione',src:'Dominio della Luce 3',d:'Come reazione imponi svantaggio a un attacco contro una creatura entro 9 m.'},
          {n:'Discendenza gigantesca',src:'Goliath',d:'Gigante delle nuvole: come azione bonus ti teletrasporti fino a 9 m.'},{n:'Forma grande',src:'Goliath',d:'Diventi di taglia Grande per 10 minuti.'},
          {n:'Incantatore da guerra',src:'talento · Chierico 4',d:'Vantaggio ai TS di Costituzione per mantenere la concentrazione.'},{n:'Iniziato alla magia',src:'talento origine · Sapiente',d:'Due trucchetti e un incantesimo da mago.'}],
        inv:{items:[{n:'Corazza di scaglie',q:1},{n:'Scudo',q:1},{n:'Simbolo sacro',q:1,att:false},{n:'Razioni',q:5},{n:'Anello di protezione',q:1,att:true}],coins:{mr:0,ma:12,me:0,mo:100,mp:1}}});
      s.spell.ab='sag';
      s.spell.list=[{n:'Fiamma sacra',lv:0,kind:'save',sab:'des',f:'2d8',t:'1 azione',r:'18 m'},{n:'Taumaturgia',lv:0,t:'1 azione',r:'9 m'},{n:'Guida',lv:0,conc:true,t:'1 azione',r:'contatto'},
        {n:'Cura ferite',lv:1,prep:true,heal:true,f:'2d8',t:'1 azione',r:'contatto'},{n:'Mani brucianti',lv:1,prep:true,kind:'save',sab:'des',f:'3d6',t:'1 azione',r:'incantatore'},
        {n:'Raggio rovente',lv:2,prep:true,kind:'atk',f:'2d6',t:'1 azione',r:'36 m'},{n:'Palla di fuoco',lv:3,prep:true,kind:'save',sab:'des',f:'8d6',t:'1 azione',r:'45 m'},
        {n:'Guardiani spirituali',lv:3,prep:true,conc:true,kind:'save',sab:'sag',f:'3d8',t:'1 azione',r:'incantatore'},{n:'Esilio',lv:4,prep:true,conc:true,t:'1 azione',r:'18 m'},{n:'Non preparato',lv:2,prep:false}];
      s.spell.slots[0].u=2;
      const t={hp:44,ds:{s:1,f:0}};
      const by=await P.esportaPdf(s,t); let x=''; for(let i=0;i<by.length;i++) x+=String.fromCharCode(by[i]); return btoa(x);
    })""")
    import base64; open(OUT+'scheda.pdf','wb').write(base64.b64decode(b64)); print('PDF:',len(b64)*3//4,'byte')
    # il pulsante nella scheda: c'è
    print('errori',errs); assert not errs
    b.close()
