#!/usr/bin/env python3
# Esegue le prove nel browser (tests/e2e/*.py) con i finti moduli di Firebase e dice quali passano.
# Uso:  python tests/esegui.py            → tutte
#       python tests/esegui.py sch spl    → solo alcune
# Una prova passa se finisce senza errori di Python e senza errori JavaScript nella pagina («errori []»).
import os, sys, subprocess, threading, http.server, socketserver, functools, time

QUI = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(QUI)
E2E = os.path.join(QUI, 'e2e')
PORTA = 8123

def server():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'public'))
    h.log_message = lambda *a: None
    socketserver.TCPServer.allow_reuse_address = True
    try:
        srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORTA), h)
    except OSError:
        print('(la porta %d è già occupata: uso il server che c\'è)' % PORTA); return
    threading.Thread(target=srv.serve_forever, daemon=True).start()

def main():
    nomi = sys.argv[1:] or sorted(f[:-3] for f in os.listdir(E2E) if f.endswith('.py') and f != 'percorsi.py')
    server(); time.sleep(.5)
    falliti = []
    for n in nomi:
        t = time.time()
        try:
            p = subprocess.run([sys.executable, os.path.join(E2E, n + '.py')], cwd=E2E, capture_output=True, text=True, timeout=400)
            out = p.stdout + p.stderr
            ok = p.returncode == 0 and 'errori []' in out and 'Traceback' not in out
        except subprocess.TimeoutExpired as e:
            out, ok = (e.stdout or '') if isinstance(e.stdout, str) else '', False
            out += '\n(tempo scaduto)'
        print(('✓ ' if ok else '✗ ') + n + '  (%ds)' % (time.time() - t), flush=True)
        if ok and 'REATTIVITÀ' in out:          # i tempi della prova di reattività si vedono sempre (anche su GitHub)
            print('\n'.join('    ' + l for l in out[out.index('REATTIVITÀ'):].splitlines() if not l.startswith('127.0.0.1') and 'errori' not in l), flush=True)
        if not ok:
            falliti.append(n)
            print('\n'.join('    ' + l for l in out.strip().splitlines()[-60:]), flush=True)
    print('\n%d prove, %d passate, %d fallite%s' % (len(nomi), len(nomi) - len(falliti), len(falliti), (': ' + ', '.join(falliti)) if falliti else ''))
    sys.exit(1 if falliti else 0)

if __name__ == '__main__':
    main()
