#!/usr/bin/env python3
# Elenco dei moduli JavaScript da scaricare subito (<link rel="modulepreload">) in gioco.html, index.html e personaggio.html.
# Senza elenco il browser scopre i moduli a catena (main.js → pedine.js → stato.js …): ogni livello aspetta il
# precedente, e con la rete del telefono ogni attesa costa. Con l'elenco li chiede tutti insieme all'inizio.
# Entrano solo i moduli importati in modo fisso (import … from '…'); quelli caricati quando servono
# (import('…'): 3D, editor del diario…) restano fuori, così non rallentano l'apertura.
# Uso:  python3 strumenti/precarica.py             aggiorna le pagine
#       python3 strumenti/precarica.py --controlla  dice soltanto se l'elenco è da aggiornare (prova «precarica»)
import os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PUB = os.path.join(ROOT, 'public')
PAGINE = {'gioco.html': ['js/gioco/main.js', 'js/versione.js'], 'index.html': ['js/app.js', 'js/versione.js'], 'personaggio.html': ['js/personaggio.js', 'js/versione.js'], 'admin.html': ['js/admin.js', 'js/versione.js']}
INIZIO, FINE = '<!-- precarica: moduli (strumenti/precarica.py) -->', '<!-- /precarica -->'
RX = re.compile(r'''(?:^|[;\n])\s*(?:import|export)\s+(?:[\w*{}\s,$]+\s+from\s+)?['"]([^'"]+)['"]''')

def chiusura(entrate):
    visti, coda = [], list(entrate)
    while coda:
        f = coda.pop(0)
        if f in visti: continue
        visti.append(f)
        src = open(os.path.join(PUB, f), encoding='utf-8').read()
        src = re.sub(r'/\*[\s\S]*?\*/', '', src); src = re.sub(r'(^|\s)//[^\n]*', r'\1', src)
        for m in RX.finditer(src):
            dep = m.group(1)
            if dep.startswith('https://'):                 # Firebase dal suo sito: anche lui subito (si scarica da lì)
                if dep not in visti and dep not in coda: visti.append(dep)
                continue
            if not dep.startswith('.'): continue          # three.js (mappa degli import): solo quando si apre il 3D
            coda.append(os.path.normpath(os.path.join(os.path.dirname(f), dep)).replace(os.sep, '/'))
    return visti

def blocco(entrate):
    mods = [m for m in chiusura(entrate) if m not in entrate]
    mods = [m for m in mods if not m.startswith('https://')] + [m for m in mods if m.startswith('https://')]
    return INIZIO + '\n' + ''.join('<link rel="modulepreload" href="%s">\n' % m for m in mods) + FINE

def main():
    controlla = '--controlla' in sys.argv; vecchie = []
    for pagina, entrate in PAGINE.items():
        p = os.path.join(PUB, pagina); html = open(p, encoding='utf-8').read(); nuovo = blocco(entrate)
        if INIZIO in html: out = re.sub(re.escape(INIZIO) + r'[\s\S]*?' + re.escape(FINE), lambda m: nuovo, html)
        else: out = html.replace('</head>', nuovo + '\n</head>', 1)
        if out != html:
            vecchie.append(pagina)
            if not controlla: open(p, 'w', encoding='utf-8').write(out)
    if controlla:
        print('da aggiornare:', vecchie or 'niente'); sys.exit(1 if vecchie else 0)
    print('aggiornate:', vecchie or 'niente')

if __name__ == '__main__': main()
