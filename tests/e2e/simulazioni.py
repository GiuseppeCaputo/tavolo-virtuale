import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from percorsi import *
from playwright.sync_api import sync_playwright
import json, re, sys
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

# Simulazioni: per ognuna delle 12 classi si crea il personaggio con la procedura guidata e lo si porta dal 1° al 20°
# livello con «Sali di livello» (scelte automatiche); a ogni livello la scheda si confronta con le tabelle dell'SRD
# (PF, competenza, privilegi, sottoclasse, aumenti, trucchetti e incantesimi preparati, slot) e con la Verifica scheda.
LIV=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','public','data','livelli_it.json')))
CLASSI=[c for c in os.environ.get('SIM','').split(',') if c] or list(LIV['classi'].keys())
PILOTA = """async (fino) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const R = await import('/js/gioco/regole.js'), m = await import('/js/gioco/scheda.js'), V = await import('/js/gioco/verifica.js');
  const box = () => document.getElementById('lvWin'), q = s => box().querySelector(s), qa = s => [...box().querySelectorAll(s)];
  const pb = () => qa('.crMain > .crPb li').map(l => l.textContent).join(' | ');
  const clic = el => { el.click(); };
  const scegliRadio = n => { const r = qa('input[name=' + n + ']').find(x => !x.disabled); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } };
  const chip = (g, filtro) => { const c = qa('[data-chip=' + g + ']:not(.on)').find(x => !filtro || filtro(x)); if (c) clic(c); return !!c; };
  const log = [];
  while (R.level(m.W.s) < fino) {
    const prima = R.level(m.W.s);
    document.querySelector('#shWin [data-livello]').click();
    for (let i = 0; i < 50 && !(box() && !box().hidden && q('.crHead')); i++) await sleep(100);
    for (let giro = 0; giro < 200; giro++) {
      const h = q('.crMain h3').textContent, p = pb();
      if (h === 'Riepilogo') { q('[data-sali]').click(); break; }
      if (!p) { q('[data-succ]').click(); continue; }
      if (/sottoclasse/i.test(p) && /Scegli la sottoclasse/.test(p)) scegliRadio('sub');
      else if (/terra/.test(p)) chip('terra');
      else if (/stile/.test(p)) scegliRadio('stile');
      else if (/Maestria/.test(p)) chip('maestria');
      else if (/Padronanza/.test(p)) chip('padr');
      else if (/Sapienza|abilità che dà/.test(p)) chip('mcSk');
      else if (/aumentare di 2/.test(p)) { if (!chip('asiA', x => !x.title)) scegliRadio('asiModo') || (() => { const r = qa('input[name=asiModo]')[2]; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); })(); }
      else if (/Scegli il talento/.test(p)) scegliRadio('asiTal');
      else if (/aumenta di 1/.test(p)) chip('talAb', x => !x.title);
      else if (/supererebbe/.test(p)) { const r = qa('input[name=asiModo]')[2]; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (/trucchetto/.test(p)) chip('tr');
      else if (/preparare/.test(p)) chip('prep');
      else if (/libro/.test(p)) chip('libro');
      else if (/Arcanum/.test(p)) chip('arc');
      else return { errore: 'bloccato al livello ' + (prima + 1) + ' su «' + h + '»: ' + p, log };
      await sleep(0);
    }
    await sleep(50);
    if (R.level(m.W.s) !== prima + 1) return { errore: 'non è salito dal ' + prima + ' · ' + document.getElementById('toast').textContent + ' · ' + (box() && !box().hidden ? q('.crMain h3').textContent + ': ' + pb() : 'finestra chiusa'), log };
    const s = m.W.s, cl = s.classes[0];
    log.push({ lv: R.level(s), pf: R.hpMax(s), prof: R.prof(s), sub: cl.sub || '', feat: s.featList.map(f => f.n), ab: Object.assign({}, s.ab),
      inc: s.spell.list.map(x => ({ n: x.n, lv: Number(x.lv) || 0, prep: !!x.prep, d: String(x.d || '').slice(0, 40) })), slot: R.autoSlots(s), patto: R.pactSlots(s),
      ver: V.controlli(s).filter(x => x.g !== 'info').map(x => x.t) });
  }
  return { log };
}"""
risultati={}
with sync_playwright() as p:
    b=p.chromium.launch(**CHROME); errs=[]
    for cl in CLASSI:
        ctx=b.new_context(viewport={'width':1300,'height':800}); ctx.add_init_script(NOANIM)
        B=ctx.new_page(); B.on('pageerror',lambda e,cl=cl:errs.append(cl+': '+str(e))); routes(B); B.goto('http://localhost:8123/'); B.evaluate("localStorage.clear()"); B.reload(); B.wait_for_timeout(400)
        reg(B,'Sim','s@t.it'); B.goto('http://localhost:8123/#/'); B.wait_for_timeout(700)
        B.fill('#newCharName','Sim '+cl); B.click('#newCharForm button'); B.wait_for_timeout(2200)
        w=lambda t=250: B.wait_for_timeout(t)
        av=lambda: (B.click('#crWin [data-succ]'), w(300))
        B.click('#crWin input[name=classe][value=%s]'%cl); w()
        for o in B.locator('#crWin .crBox input[type=radio]').all()[:0]: pass
        for nome in [n for n in B.evaluate("[...document.querySelectorAll('#crWin input[type=radio]')].map(r=>r.name)") if n.startswith('sc:')][:1]:
            pass
        for sc in set(B.evaluate("[...document.querySelectorAll('#crWin input[type=radio]')].map(r=>r.name).filter(n=>n.startsWith('sc:'))")):
            B.locator('#crWin input[name="%s"]'%sc).first.check(); w()
        av()
        B.click('#crWin input[name=bg][value=Soldato]'); w(); B.locator('#crWin [data-chip=piu2]').first.click(); w(); B.locator('#crWin [data-chip=piu1]:not(.off)').nth(1).click(); w()
        B.fill('#crWin [data-campo=gioco]','Dadi'); w(700); av()
        B.click('#crWin input[name=specie][value=Halfling]'); w(); av()
        B.click('#crWin [data-assegna]'); w(); av()
        if B.locator('#crWin [data-perme=sk]').count(): B.click('#crWin [data-perme=sk]'); w()
        for g in ['maestria','padr']:
            for i in range(6):
                if 'Scegli' in (B.inner_text('#crWin .crMain .crPb') if B.locator('#crWin .crMain .crPb').count() else '') and B.locator('#crWin [data-chip=%s]:not(.on)'%g).count() and (g=='padr' and 'Padronanza' in B.inner_text('#crWin .crMain .crPb') or g=='maestria' and 'Maestria' in B.inner_text('#crWin .crMain .crPb')):
                    B.locator('#crWin [data-chip=%s]:not(.on)'%g).first.click(); w(150)
        av(); av()
        for g in ['trucchetti','prep']:
            if B.locator('#crWin [data-perme=%s]'%g).count(): B.click('#crWin [data-perme=%s]'%g); w()
        for i in range(2):
            if B.locator('#crWin [data-chip=libro]:not(.on)').count() and 'libro' in (B.inner_text('#crWin .crMain .crPb') if B.locator('#crWin .crMain .crPb').count() else ''): B.locator('#crWin [data-chip=libro]:not(.on)').first.click(); w(150)
        av()
        B.click('#crWin [data-chip=lingue][data-v=Elfico]'); B.click('#crWin [data-chip=lingue][data-v=Nanico]'); w()
        B.click('#crWin [data-crea]'); w(1500)
        if B.is_visible('#crWin'): risultati[cl]={'errore':'creazione: '+B.inner_text('#toast')}; ctx.close(); continue
        B.evaluate("import('/js/gioco/verifica.js').then(v=>v.apriVerifica())"); w(800); B.click('#vfWin [data-vx]'); w()
        r=B.evaluate(PILOTA, 20); risultati[cl]=r; ctx.close()
        print(cl, 'errore: '+r['errore'] if r.get('errore') else 'ok fino al '+str(r['log'][-1]['lv']), flush=True)
    b.close()
json.dump(risultati, open('/tmp/simulazioni.json','w'), ensure_ascii=False)

# ---- controlli sulle tabelle dell'SRD ----
O=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','public','data','origini_it.json')))
HD={'Barbaro':12,'Guerriero':10,'Paladino':10,'Ranger':10,'Bardo':8,'Chierico':8,'Druido':8,'Ladro':8,'Monaco':8,'Warlock':8,'Mago':6,'Stregone':6}
SLOTS=[[],[2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]]
problemi=[]
for cl,r in risultati.items():
    if r.get('errore'): problemi.append(cl+': '+r['errore']); continue
    d=LIV['classi'][cl]; hd=HD[cl]
    for e in r['log']:
        lv=e['lv']; cos=(e['ab']['cos']-10)//2; pre=cl+' '+str(lv)+': '
        att=hd+cos+(lv-1)*(hd//2+1+cos)
        if cl=='Stregone' and lv>=3: att+=lv      # Resilienza draconica (Stregoneria draconica): +3 al 3°, poi +1 per livello
        if e['pf']!=att: problemi.append(pre+'PF %d invece di %d'%(e['pf'],att))
        if e['prof']!=2+(lv-1)//4: problemi.append(pre+'competenza')
        # privilegi della classe e della sottoclasse fino a questo livello
        nomi=set(e['feat'])
        for pv in d['priv']+(d['sub']['priv'] if e['sub']==d['sub']['n'] else []):
            if pv['lv']<=lv and not re.match(r'^(Sottoclasse|Aumento dei punteggi|Dono epico)',pv['n']) and pv['n'] not in nomi and not any(n.startswith(pv['n']+':') for n in nomi):
                problemi.append(pre+'manca il privilegio «%s» (%d°)'%(pv['n'],pv['lv']))
        if lv>=3 and e['sub']!=d['sub']['n']: problemi.append(pre+'sottoclasse «%s»'%e['sub'])
        piuVolte={pv['n'] for pv in d['priv']+d['sub']['priv'] if [x['n'] for x in d['priv']+d['sub']['priv']].count(pv['n'])>1}
        dup=[n for n in nomi if e['feat'].count(n)>1 and n not in ('Aumento dei punteggi di caratteristica','Armi padroneggiate') and n not in piuVolte]
        if dup: problemi.append(pre+'privilegi doppi: '+', '.join(sorted(set(dup))))
        nasi=len([a for a in d['asi'] if a<=lv])+(1 if lv>=19 else 0)
        presi=len([f for f in e['feat'] if f=='Aumento dei punteggi di caratteristica'])+len([f for f in e['feat'] if f!='Aumento dei punteggi di caratteristica' and any(t['n']==f and t['cat'] in ('Generale','Dono epico') for t in LIV['talenti'])])
        if presi!=nasi: problemi.append(pre+'aumenti/talenti %d invece di %d'%(presi,nasi))
        if any(v>30 or v<1 for v in e['ab'].values()) or any(v>20 for k,v in e['ab'].items() if lv<19): problemi.append(pre+'caratteristiche fuori limite '+str(e['ab']))
        if d.get('lista'):
            tr=[x for x in e['inc'] if x['lv']==0 and not x['d'].startswith('(')]
            prep=[x for x in e['inc'] if x['lv']>0 and x['prep'] and not x['d'].startswith('(')]
            extra=1 if any(re.match(r'^Ordine (divino: Taumaturgo|primordiale: Mago)',n) for n in nomi) else 0
            if len(tr)!=d['trucchetti'][lv-1]+extra: problemi.append(pre+'trucchetti %d invece di %d'%(len(tr),d['trucchetti'][lv-1]+extra))
            if len(prep)!=d['prep'][lv-1]: problemi.append(pre+'preparati %d invece di %d'%(len(prep),d['prep'][lv-1]))
            mx=max([x['lv'] for x in e['inc']] or [0])
            if cl=='Warlock':
                pk=e['patto']; exp=(1 if lv==1 else 2 if lv<=10 else 3 if lv<=16 else 4, 1 if lv<=2 else 2 if lv<=4 else 3 if lv<=6 else 4 if lv<=8 else 5)
                if (pk['n'],pk['lv'])!=exp: problemi.append(pre+'patto %s invece di %s'%(pk,exp))
            else:
                cast=lv if cl in ('Bardo','Chierico','Druido','Mago','Stregone') else -(-lv//2)
                exp=(SLOTS[cast]+[0]*9)[:9]
                if e['slot']!=exp: problemi.append(pre+'slot %s invece di %s'%(e['slot'],exp))
                if mx>len([x for x in exp if x]): problemi.append(pre+'incantesimo di livello %d senza slot'%mx)
        if e['ver']: problemi.append(pre+'la Verifica segnala: '+' / '.join(e['ver']))
print('\n'.join(problemi[:200]) or 'NESSUN PROBLEMA')
print('totale problemi:',len(problemi)); print('errori', errs)
assert not errs and not problemi
