#!/usr/bin/env python3
# Misure di velocità del tavolo da gioco, da rifare prima e dopo ogni ottimizzazione.
# Uso:  python3 strumenti/misure/misura.py [nome]     (serve l'ambiente delle prove: cd tests && npm i)
# Usa il Firebase finto delle prove e un server locale che rispetta le intestazioni di cache di firebase.json
# (come Firebase Hosting), con una rete simulata da telefono 4G (80 ms di latenza, 10 Mbit/s).
# Scena di prova: 40 pedine, 70 muri e porte, 120 oggetti, 6 luci, mappa caricata.
# Misura: apertura del tavolo la prima volta e le volte dopo (richieste, dati scaricati, tempo), apertura del 3D,
# fluidità di 2D e 3D (fotogrammi con il processore 4 volte più lento), documenti letti da Firestore all'apertura.
# Scrive i risultati in strumenti/misure/<nome>.json (per confrontarli) e li stampa.
import os, sys, json, fnmatch, functools, http.server, socketserver, threading, time
QUI_M = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(QUI_M))
sys.path.insert(0, os.path.join(ROOT, 'tests', 'e2e'))
from percorsi import *
from playwright.sync_api import sync_playwright

PORTA = 8124
CONF = json.load(open(os.path.join(ROOT, 'firebase.json')))['hosting'].get('headers', [])

def glob_ok(pat, path):   # glob di Firebase Hosting: ** = qualsiasi cartella, * = dentro una cartella, @(a|b) = alternative
    import re as _re
    if pat == '/': return path in ('/', '')
    rx, i = '', 0
    while i < len(pat):
        ch = pat[i]
        if pat.startswith('**/', i): rx += '(?:.*/)?'; i += 3; continue
        if pat.startswith('**', i): rx += '.*'; i += 2; continue
        if ch == '*': rx += '[^/]*'
        elif pat.startswith('@(', i): j = pat.index(')', i); rx += '(?:' + '|'.join(map(_re.escape, pat[i + 2:j].split('|'))) + ')'; i = j
        else: rx += _re.escape(ch)
        i += 1
    return bool(_re.fullmatch(rx, path) or _re.fullmatch(rx, path.lstrip('/')))

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        path = self.path.split('?')[0]
        hs = {}
        for rule in CONF:   # come Firebase: vale l'ultima regola che corrisponde, per ogni intestazione
            if glob_ok(rule['source'], path):
                for h in rule['headers']: hs[h['key']] = h['value']
        for k, v in hs.items(): self.send_header(k, v)
        super().end_headers()

def server():
    # HTTP/2 con certificato fatto qui (come Firebase Hosting); Chrome lo accetta con l'impronta della chiave
    import subprocess, atexit
    d = '/tmp/misure_cert'; os.makedirs(d, exist_ok=True); crt, key = d + '/c.pem', d + '/k.pem'
    if not os.path.exists(crt):
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '30', '-subj', '/CN=localhost',
                        '-addext', 'subjectAltName=DNS:localhost'], check=True, capture_output=True)
    spki = subprocess.run('openssl x509 -in %s -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64' % crt, shell=True, capture_output=True, text=True).stdout.strip()
    pr = subprocess.Popen(['node', os.path.join(QUI_M, 'server_h2.mjs'), str(PORTA), os.path.join(ROOT, 'public'), os.path.join(ROOT, 'firebase.json'), crt, key], stdout=subprocess.PIPE, text=True)
    atexit.register(pr.terminate); pr.stdout.readline()
    return spki

# Firebase finto, three.js e font: intercettati con il protocollo di Chrome (Fetch) e non con page.route,
# che spegnerebbe la cache del browser e renderebbe inutile la misura delle aperture successive
import base64
def routes(pg, ctx):
    m = [('/firebasejs/', lambda u: FAKE + {'firebase-app.js': 'fake-app.js', 'firebase-auth.js': 'fake-auth.js', 'firebase-firestore.js': 'fake-firestore.js', 'firebase-storage.js': 'fake-storage.js', 'firebase-functions.js': 'fake-functions.js'}[u.split('/')[-1]]),
         ('gstatic.com/functions/', lambda u: FUNC + u.split('/')[-1]),
         ('three@0.160.0/build/three.module.min.js', lambda u: THREE)]
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Fetch.enable', {'patterns': [{'urlPattern': '*gstatic.com*'}, {'urlPattern': '*jsdelivr.net*'}, {'urlPattern': '*fonts.googleapis.com*'}]})
    def paused(ev):
        u = ev['request']['url']; body = b''; ct = 'application/javascript'
        for k, f in m:
            if k in u: body = open(f(u), 'rb').read(); break
        else: ct = 'text/css'
        cdp.send('Fetch.fulfillRequest', {'requestId': ev['requestId'], 'responseCode': 200, 'body': base64.b64encode(body).decode(),
            'responseHeaders': [{'name': 'Content-Type', 'value': ct}, {'name': 'Access-Control-Allow-Origin', 'value': '*'}, {'name': 'Cache-Control', 'value': 'max-age=31536000'}]})
    cdp.on('Fetch.requestPaused', paused)
    return cdp

def reg(pg, name, email):
    pg.click('[data-auth=register]'); pg.fill('#aName', name); pg.fill('#aEmail', email); pg.fill('#aPass', 'segreta1'); pg.fill('#aPass2', 'segreta1'); pg.click('#authSubmit'); pg.wait_for_timeout(900)

SEED = """Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js'),import('/js/gioco/oggetti.js')]).then(async([f,s,o])=>{
  const l=[];for(let i=0;i<40;i++) l.push({name:'Goblin '+i,color:'',x:3+(i%10)*2,y:3+Math.floor(i/10)*3,size:1,owner:'',hp:7,maxHp:7,ca:13,bars:[],hidden:false,scene:s.S.scene});
  await s.hooks.createTokens(l);
  const ks=o.PROP_CATS.flatMap(c=>c[3]);
  let b=f.writeBatch(f.db);
  for(let i=0;i<120;i++) b.set(f.doc(f.db,...s.sp('props','p'+i)),{k:ks[(i*7)%ks.length],x:80+(i%15)*95,y:60+Math.floor(i/15)*110,rot:(i*37)%360,s:1,v:2});
  for(let i=0;i<70;i++){const x=50+(i%10)*140,y=40+Math.floor(i/10)*130;b.set(f.doc(f.db,...s.sp('walls','w'+i)),{x1:x,y1:y,x2:x+(i%3?140:0),y2:y+(i%3?0:130),t:i%9===4?'door':'wall',open:false,locked:false,st:i%2?'pietra':'mattoni'});}
  for(let i=0;i<6;i++) b.set(f.doc(f.db,...s.sp('lights','L'+i)),{x:150+i*230,y:420,b:6,d:6});
  await b.commit();
  await f.setDoc(f.doc(f.db,...s.sp('board','main')),{luce:'fioca',dinamica:false},{merge:true});
})"""

READY = "!!document.querySelector('#tokens .token') && document.querySelectorAll('#tokens .token').length>=40"

def main():
    nome = sys.argv[1] if len(sys.argv) > 1 else 'misura'
    spki = server(); R = {}
    with sync_playwright() as p:
        b = p.chromium.launch(**CHROME, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-certificate-errors-spki-list=' + spki])
        ctx = b.new_context(viewport={'width': 1300, 'height': 800}); ctx.add_init_script(NOANIM)
        A = ctx.new_page(); errs = []; A.on('pageerror', lambda e: errs.append(str(e))); cdp = routes(A, ctx)
        base = 'https://localhost:%d/' % PORTA
        A.goto(base); A.evaluate("localStorage.clear()"); A.reload(); A.wait_for_timeout(500)
        reg(A, 'Giuseppe', 'g@t.it'); A.fill('#newTableName', 'Misure'); A.click('#newTableForm button'); A.wait_for_timeout(700)
        A.click('#playLink'); A.wait_for_timeout(1500)
        A.evaluate(SEED); A.wait_for_timeout(1500)
        A.click('[data-pane=pMap]'); A.set_input_files('#mapFile', os.path.join(ROOT, 'tests', 'e2e', 'prova.png')); A.wait_for_timeout(2000)
        url = A.url
        cdp.send('Network.enable')
        net = {'n': 0, 'bytes': 0, 'rev': 0}
        net['list'] = []
        def on_resp(ev):
            net['n'] += 1; net['list'].append((ev['response'].get('status'), ev['response']['url'][-60:], ev['response'].get('fromDiskCache') or ev['response'].get('fromMemoryCache')))
            if ev['response'].get('status') == 304: net['rev'] += 1
        net['req'] = {}; net['sz'] = {}
        def on_req(ev): net['req'][ev['requestId']] = ev['request']['url']
        def on_fin(ev):
            net['bytes'] += ev.get('encodedDataLength', 0); u = net['req'].get(ev['requestId'], '?'); net['sz'][u] = ev.get('encodedDataLength', 0)
        cdp.on('Network.requestWillBeSent', on_req)
        cdp.on('Network.responseReceived', on_resp); cdp.on('Network.loadingFinished', on_fin)
        cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 80, 'downloadThroughput': 10e6 / 8, 'uploadThroughput': 3e6 / 8})

        def load(cold):
            cdp.send('Network.setCacheDisabled', {'cacheDisabled': cold})
            net.update(n=0, bytes=0, rev=0, list=[]); t0 = time.time()
            A.goto(url, wait_until='commit'); A.wait_for_function(READY, timeout=60000)
            t = round((time.time() - t0) * 1000); A.wait_for_timeout(1500)
            if os.environ.get('TEMPI'): print(A.evaluate("""(()=>{const n=performance.getEntriesByType('navigation')[0];const r=performance.getEntriesByType('resource');
              const js=r.filter(e=>/\\.js/.test(e.name));const last=js.reduce((a,e)=>e.responseEnd>a.responseEnd?e:a,js[0]);
              return {html:Math.round(n.responseEnd),dcl:Math.round(n.domContentLoadedEventEnd),ultimoJS:Math.round(last.responseEnd),ultimoNome:last.name.slice(-40),
                img:Math.round(Math.max(...r.filter(e=>/webp|png/.test(e.name)).map(e=>e.responseEnd))),primoImg:Math.round(Math.min(...r.filter(e=>/webp|png/.test(e.name)).map(e=>e.startTime)))}})()"""))
            return {'ms': t, 'richieste': net['n'], 'KB': round(net['bytes'] / 1024), 'rivalidate_304': net['rev']}
        def med(cold, n=5):    # mediana di più aperture (i tempi variano da una volta all'altra)
            rs = [load(cold) for _ in range(n)]; rs.sort(key=lambda r: r['ms']); r = rs[n // 2]; r['ms_tutte'] = sorted(x['ms'] for x in rs); return r
        R['apertura_prima_volta'] = med(True)
        if os.environ.get('PESI'):
            for u, z in sorted(net['sz'].items(), key=lambda x: -x[1])[:25]: print('%7.1f KB %s' % (z / 1024, u[-70:]))
            gr = {}
            for u, z in net['sz'].items():
                k = '/'.join(u.split('localhost:%d/' % PORTA)[-1].split('/')[:2]) if 'localhost' in u else u.split('/')[2]; gr[k] = gr.get(k, 0) + z
            for k, z in sorted(gr.items(), key=lambda x: -x[1])[:12]: print('  gruppo %7.1f KB %s' % (z / 1024, k))
        R['apertura_dopo'] = med(False)
        # telefono: processore 4 volte più lento (tempo dell'apertura e di JavaScript)
        cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        m0 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
        if os.environ.get('PROFILO'):
            cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 200}); cdp.send('Profiler.start')
        R['apertura_telefono'] = med(False, 3)
        if os.environ.get('PROFILO'):
            prof = cdp.send('Profiler.stop')['profile']; tot = {}
            dt = prof['timeDeltas']; ids = prof['samples']; nodes = {n['id']: n for n in prof['nodes']}
            for i, sid in enumerate(ids):
                n = nodes[sid]['callFrame']; k = '%s %s:%d' % (n['functionName'] or '(anon)', n['url'].split('/')[-1], n['lineNumber'] + 1); tot[k] = tot.get(k, 0) + (dt[i] if i < len(dt) else 0)
            for k, v in sorted(tot.items(), key=lambda x: -x[1])[:25]: print('%7.1f ms  %s' % (v / 1000, k))
            par = {}
            for n in prof['nodes']:
                for c in n.get('children', []): par[c] = n['id']
            nm = lambda i: (lambda f: '%s %s:%d' % (f['functionName'] or '(anon)', f['url'].split('/')[-1], f['lineNumber'] + 1))(nodes[i]['callFrame'])
            byc = {}
            for i, sid in enumerate(ids):
                if nodes[sid]['callFrame']['functionName'] in ('setAttribute', 'render') or 'chat.js' in nodes[sid]['callFrame']['url']:
                    chain = []; x = sid
                    for _ in range(4):
                        x = par.get(x)
                        if x is None: break
                        chain.append(nm(x))
                    k = nm(sid) + ' <- ' + ' <- '.join(chain); byc[k] = byc.get(k, 0) + (dt[i] if i < len(dt) else 0)
            for k, v in sorted(byc.items(), key=lambda x: -x[1])[:8]: print('  chiamante %6.1f ms  %s' % (v / 1000, k))
        m1 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
        R['apertura_telefono']['JS_ms'] = round((m1['ScriptDuration'] - m0['ScriptDuration']) * 1000)
        R['apertura_telefono']['lavoro_totale_ms'] = round((m1['TaskDuration'] - m0['TaskDuration']) * 1000)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
        if os.environ.get('ELENCO'): [print(x) for x in net['list']]
        R['firestore_apertura'] = A.evaluate("({ascolti:__fs.ascolti, letture:__fs.letture, perRaccolta:__fs.perRaccolta})")

        # aggiornamenti con il processore 4 volte più lento: lavoro del browser per spostare un oggetto (5 volte)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4}); A.wait_for_timeout(1000)
        m0 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
        for i in range(5):
            A.evaluate("Promise.all([import('/js/firebase.js'),import('/js/gioco/stato.js')]).then(([f,s])=>f.updateDoc(f.doc(f.db,...s.sp('props','p3')),{x:%d}))" % (200 + i * 20)); A.wait_for_timeout(400)
        m1 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
        R['sposta_un_oggetto_lavoro_ms'] = round((m1['TaskDuration'] - m0['TaskDuration']) * 1000 / 5)
        FR = """async ms => { const t=[]; let last=performance.now(); const end=last+ms;
          await new Promise(res => { const f = now => { t.push(now-last); last=now; if (now<end) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
          t.shift(); t.sort((a,b)=>a-b); const q = x => Math.round(t[Math.min(t.length-1, Math.floor(t.length*x))]*10)/10;
          return { fotogrammi: t.length, fps: Math.round(t.length/(ms/1000)), mediana_ms: q(.5), p95_ms: q(.95), peggiore_ms: Math.round(t[t.length-1]) }; }"""
        # 2D: la mappa si sposta e zooma (come trascinando e con la rotella)
        A.evaluate("""(async()=>{const s=await import('/js/gioco/stato.js');window.__pan=setInterval(()=>{s.S.cam.x+=6;s.S.cam.z*=1.003;s.emit&&0;const w=document.getElementById('viewport');w.dispatchEvent(new WheelEvent('wheel',{deltaY:-4,clientX:500,clientY:400,bubbles:true}));},16)})()""")
        R['2D_zoom_spostamento'] = A.evaluate(FR, 4000)
        A.evaluate("clearInterval(window.__pan)")
        R['2D_fermo'] = A.evaluate(FR, 3000)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
        # 3D
        t0 = time.time(); A.click('#view3dBtn')
        A.wait_for_function("window.__m3 ? (window.__m3.v3.on && window.__m3.v3.renderer && window.__m3.v3.renderer.domElement.style.visibility==='' && window.__m3.v3.lastT>0) : (import('/js/gioco/modelli3d.js').then(m=>{window.__m3=m}), false)", timeout=60000, polling=50)
        R['apertura_3D_primo_fotogramma_ms'] = round((time.time() - t0) * 1000)
        # modelli scaricati: nessuna nuova richiesta per 1,5 s
        last, same = -1, 0
        while same < 6:
            n = A.evaluate("performance.getEntriesByType('resource').length")
            same = same + 1 if n == last else 0; last = n; A.wait_for_timeout(250)
        R['apertura_3D_modelli_pronti_ms'] = round((time.time() - t0) * 1000) - 1500
        A.wait_for_timeout(2000)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        R['3D_fermo'] = A.evaluate(FR, 4000)
        R['3D_disegno'] = A.evaluate("(()=>{const i=window.__m3.v3.renderer.info;let meshes=0,lights=0;window.__m3.v3.scene.traverse(o=>{if(o.isMesh&&o.visible)meshes++;if(o.isLight)lights++});return {chiamate:i.render.calls,triangoli:i.render.triangles,geometrie:i.memory.geometries,texture:i.memory.textures,programmi:(i.programs||[]).length,mesh_visibili:meshes,luci:lights}})()")
        A.evaluate("(async()=>{const m=await import('/js/gioco/modelli3d.js');window.__rot=setInterval(()=>{m.v3.yaw+=.02},16)})()")
        R['3D_telecamera_che_gira'] = A.evaluate(FR, 4000)
        A.evaluate("clearInterval(window.__rot)")
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
        R['memoria_JS_MB'] = A.evaluate("performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : null")
        R['errori'] = errs[:5]
        b.close()
    out = os.path.join(QUI_M, nome + '.json'); json.dump(R, open(out, 'w'), indent=1, ensure_ascii=False)
    for k, v in R.items(): print('%-26s %s' % (k, v))
    print('→', out)

if __name__ == '__main__': main()
