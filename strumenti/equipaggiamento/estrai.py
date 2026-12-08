#!/usr/bin/env python3
# Armi, armature ed equipaggiamento dell'SRD 5.2.1 in italiano (tabelle «Armi», «Armature», «Equipaggiamento
# d'avventura», strumenti, focus, munizioni e dotazioni, pagine 100–112 del PDF) per la scheda.
# Uso: python3 strumenti/equipaggiamento/estrai.py <IT_SRD_CC_v5.2.1.pdf>  →  public/data/equipaggiamento_it.json
# Le tabelle sono lette con pdftotext -layout: le colonne sono separate da almeno due spazi, le celle lunghe
# continuano nella riga sotto (proprietà o padronanza), e si attribuiscono alla colonna dalla loro posizione.
import json, os, re, subprocess, sys

QUI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(QUI, '..', '..', 'public', 'data', 'equipaggiamento_it.json')
FONTE = ('Questo lavoro include materiale tratto dal System Reference Document 5.2.1 ("SRD 5.2.1") di Wizards of the Coast LLC, '
         'disponibile su https://www.dndbeyond.com/srd. L\'SRD 5.2.1 è concesso in licenza secondo la Creative Commons '
         'Attribuzione 4.0 Internazionale (https://creativecommons.org/licenses/by/4.0/legalcode.it).')
CATEG = {'Armi da mischia semplici': ('semplice', 'mischia'), 'Armi a distanza semplici': ('semplice', 'distanza'),
         'Armi da mischia da guerra': ('guerra', 'mischia'), 'Armi a distanza da guerra': ('guerra', 'distanza')}
ARM_CAT = {'Armatura leggera': 'leggera', 'Armatura media': 'media', 'Armatura pesante': 'pesante', 'Scudo (': 'scudo'}
CODA = re.compile(r'\s+((?:[\d,]+ kg)|—)\s+([\d.]+ m[oaer])\s*$')     # peso e costo in fondo alla riga


def testo(pdf):
    return subprocess.run(['pdftotext', '-layout', '-f', '100', '-l', '106', pdf, '-'], capture_output=True, text=True, check=True).stdout


def armi(righe):
    out, cat, col_pad, ultima = [], None, 0, None
    for r in righe:
        if 'Padronanza' in r and 'Nome' in r: col_pad = r.index('Padronanza'); continue
        k = r.strip()
        if 'System Reference Document' in k: ultima = None; continue          # piè di pagina
        if k in CATEG: cat = CATEG[k]; continue
        if k.startswith('Armature') or k.startswith('Armatura'): break
        if not cat or not k: continue
        m = re.match(r'^\s+(.+?)\s+(\d+d\d+|\d+) (taglient\w+|perforant\w+|contundent\w+)\s+(.*)$', r)
        if m:
            nome, dmg, tipo, resto = m.group(1).strip(), m.group(2), m.group(3), m.group(4)
            c = CODA.search(' ' + resto)
            if not c: continue
            peso, costo = c.group(1), c.group(2)
            resto = (' ' + resto)[:c.start()].strip()
            parti = re.split(r'\s{2,}', resto)
            prop, pad = (parti[0], parti[-1]) if len(parti) > 1 else ('—', parti[0])
            if any(a['n'] == nome for a in out): ultima = None; continue          # il PDF ripete Stocco e Tridente
            ultima = {'n': nome, 'cat': cat[0], 'tipo': cat[1], 'dmg': dmg, 'dt': tipo, 'prop': '' if prop == '—' else prop,
                      'mast': pad, 'peso': '' if peso == '—' else peso, 'costo': costo}
            out.append(ultima); continue
        if ultima:                                                            # cella che continua nella riga sotto
            for g in re.finditer(r'\S+(?: \S+)*', r):
                if g.start() >= col_pad - 2: ultima['mast'] += ' ' + g.group(0)
                else: ultima['prop'] += ' ' + g.group(0)
    for a in out:
        a['mast'] = a['mast'][0] + a['mast'][1:].lower()                      # «Colpo di Striscio» → «Colpo di striscio»
        a['prop'] = re.sub(r'\s+', ' ', a['prop']).strip()
        a['prop'] = a['prop'][:1].upper() + a['prop'][1:]
    return out


def armature(righe):
    out, cat, ultima = [], None, None
    dentro = False
    for r in righe:
        k = r.strip()
        if k.startswith('Armature') and 'Classe Armatura (CA)' in k: dentro = True; continue
        if not dentro or not k: continue
        h = next((v for p, v in ARM_CAT.items() if k.startswith(p)), None)
        if h: cat = h; continue
        c = CODA.search(r)
        if c and cat:
            parti = re.split(r'\s{2,}', r[:c.start()].strip())
            if len(parti) < 4: continue
            nome, ca, forza, furt = parti[0], parti[1], parti[2], parti[3]
            m = re.match(r'^\+?(\d+)', ca)
            ultima = {'n': nome, 'cat': cat, 'ca': int(m.group(1)), 'dex': 'Des' in ca,
                      'max': int(re.search(r'max (\d+)', ca).group(1)) if 'max' in ca else None,
                      'for': int(forza.split()[-1]) if forza != '—' else None, 'furt': furt.startswith('Svantaggio'),
                      'peso': c.group(1), 'costo': c.group(2)}
            out.append(ultima)
            if cat == 'scudo': break
        elif ultima and re.match(r'^\s+\S', r) and len(k.split()) <= 2:
            ultima['n'] += ' ' + k                                            # «Armatura di cuoio» + «borchiato»
    return out


def kg(t):
    m = re.match(r'^([\d,]+) kg$', t.strip())
    return float(m.group(1).replace(',', '.')) if m else 0


RIGA = re.compile(r'^\s*(.+?)\s+((?:[\d,]+ kg)|—|Variabile)\s+([\d.]+ m[oare]|Variabile)\s*$')


def avventura(pdf):
    # tabella «Equipaggiamento d'avventura»: due colonne affiancate; i nomi lunghi continuano nella riga sotto
    t = subprocess.run(['pdftotext', '-layout', '-f', '106', '-l', '109', pdf, '-'], capture_output=True, text=True, check=True).stdout.splitlines()
    i = next(k for k, r in enumerate(t) if "Equipaggiamento d'avventura" in r and 'Oggetto' in r)
    col = t[i].index('Oggetto')
    out, ultimo = [], [None, None]
    for r in t[i + 2:]:
        if 'System Reference Document' in r: break
        for c, parte in enumerate((r[:col], r[col:])):
            if not parte.strip(): continue
            m = RIGA.match(parte)
            if m:
                ultimo[c] = {'n': m.group(1).strip(), 'peso': kg(m.group(2)), 'costo': m.group(3), 'cat': 'avventura', 'var': m.group(2) == 'Variabile'}
                out.append(ultimo[c])
            elif ultimo[c] and not parte.strip().startswith('('):
                ultimo[c]['n'] += ' ' + parte.strip()
    out = [o for o in out if not o.pop('var') and not o['n'].startswith('Dotazione')]
    return out


# tabelle piccole dell'SRD (focus, simboli sacri, munizioni: pagine 109–111), trascritte così come sono
FOCUS = [('Bacchetta (focus arcano)', .5, '10 mo'), ('Bastone (focus arcano)', 2, '5 mo'), ('Cristallo (focus arcano)', .5, '10 mo'),
         ('Globo (focus arcano)', 1.5, '20 mo'), ('Verga (focus arcano)', 1, '10 mo'),
         ('Bacchetta in legno di tasso (focus druidico)', .5, '10 mo'), ('Bastone di legno (focus druidico)', 2, '5 mo'), ('Rametto di vischio (focus druidico)', 0, '1 mo'),
         ('Amuleto (simbolo sacro)', .5, '5 mo'), ('Emblema (simbolo sacro)', 0, '5 mo'), ('Reliquiario (simbolo sacro)', 1, '5 mo')]
MUNIZIONI = [('Aghi', 50, .5, '1 mo'), ('Frecce', 20, .5, '1 mo'), ('Proiettili per armi da fuoco', 10, 1, '3 mo'),
             ('Proiettili da fionda', 20, .75, '4 mr'), ('Quadrelli', 20, .75, '1 mo')]
# contenuto delle dotazioni (testo delle voci «Dotazione da…» a pagina 109), con i nomi della tabella
# strumenti con varianti (giochi e strumenti musicali) e trucchi per il camuffamento: nel PDF sono testo, non tabella
VARIANTI = [('Dadi', 0, '1 ma'), ('Scacchi dei draghi', 0, '1 mo'), ('Carte da gioco', 0, '5 ma'), ('Tre draghi al buio', 0, '1 mo'),
            ('Cornamusa', 3, '30 mo'), ('Tamburo', 1.5, '6 mo'), ('Dulcimer', 5, '25 mo'), ('Flauto', .5, '2 mo'), ('Corno', 1, '3 mo'),
            ('Liuto', 1, '35 mo'), ('Lira', 1, '30 mo'), ('Flauto di pan', 1, '12 mo'), ('Ciaramella', .5, '2 mo'), ('Viola', .5, '30 mo'),
            ('Trucchi per il camuffamento', 1.5, '25 mo')]
DOTAZIONI = {
    'Dotazione da avventuriero': [('Zaino', 1), ('Triboli', 1), ('Piede di porco', 1), ('Olio', 2), ('Razioni', 10), ('Corda', 1), ('Acciarino e pietra focaia', 1), ('Torcia', 10), ('Otre', 1)],
    'Dotazione da diplomatico': [('Forziere', 1), ('Abiti eleganti', 1), ('Inchiostro', 1), ('Pennino', 5), ('Lampada', 1), ('Custodia per mappe o pergamene', 2), ('Olio', 4), ('Carta', 5), ('Pergamena', 5), ('Profumo', 1), ('Acciarino e pietra focaia', 1)],
    'Dotazione da esploratore': [('Zaino', 1), ('Giaciglio', 1), ('Olio', 2), ('Razioni', 10), ('Corda', 1), ('Acciarino e pietra focaia', 1), ('Torcia', 10), ('Otre', 1)],
    'Dotazione da intrattenitore': [('Zaino', 1), ('Giaciglio', 1), ('Campanella', 1), ('Lanterna a lente sporgente', 1), ('Costume', 3), ('Specchio', 1), ('Olio', 8), ('Razioni', 9), ('Otre', 1)],
    'Dotazione da sacerdote': [('Zaino', 1), ('Coperta', 1), ('Acqua santa', 1), ('Lampada', 1), ('Razioni', 7), ('Tunica', 1), ('Acciarino e pietra focaia', 1)],
    'Dotazione da scassinatore': [('Zaino', 1), ('Sfere metalliche', 1), ('Campanella', 1), ('Candela', 10), ('Piede di porco', 1), ('Lanterna schermabile', 1), ('Olio', 7), ('Razioni', 5), ('Corda', 1), ('Acciarino e pietra focaia', 1), ('Otre', 1)],
    'Dotazione da studioso': [('Zaino', 1), ('Libro', 1), ('Inchiostro', 1), ('Pennino', 1), ('Lampada', 1), ('Olio', 10), ('Pergamena', 10), ('Acciarino e pietra focaia', 1)],
}
COSTO_DOT = {'Dotazione da avventuriero': '12 mo', 'Dotazione da diplomatico': '39 mo', 'Dotazione da esploratore': '10 mo', 'Dotazione da intrattenitore': '40 mo',
             'Dotazione da sacerdote': '33 mo', 'Dotazione da scassinatore': '16 mo', 'Dotazione da studioso': '40 mo'}


def strumenti(pdf):
    # «Nome (costo)» e due righe sotto «Peso: x kg» (testo a colonne, pagine 103–106)
    out = []
    for p in range(103, 107):
        for x in (0, 297):
            t = subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), '-x', str(x), '-y', '30', '-W', '297', '-H', '720', pdf, '-'], capture_output=True, text=True, check=True).stdout.splitlines()
            for k, r in enumerate(t):
                m = re.match(r'^Peso: ([\d,]+ kg)', r.strip())
                if not m: continue
                n = next((t[j] for j in range(k - 1, max(0, k - 4), -1) if re.match(r'^.+ \((\d+ m[oare])\)$', t[j].strip())), None)
                if n:
                    mm = re.match(r'^(.+) \((\d+ m[oare])\)$', n.strip())
                    out.append({'n': mm.group(1), 'peso': kg(m.group(1)), 'costo': mm.group(2), 'cat': 'strumenti'})
    return out


def main():
    pdf = sys.argv[1]
    righe = testo(pdf).splitlines()
    a, b = armi(righe), armature(righe)
    ogg = avventura(pdf) + [{'n': n, 'peso': w, 'costo': c, 'cat': 'focus'} for n, w, c in FOCUS] + \
        [{'n': '%s (%d)' % (n, q), 'peso': w, 'costo': c, 'cat': 'munizioni'} for n, q, w, c in MUNIZIONI] + strumenti(pdf) + \
        [{'n': n, 'peso': w, 'costo': c, 'cat': 'strumenti'} for n, w, c in VARIANTI]
    ogg.sort(key=lambda o: o['n'].lower())
    nomi = {o['n'] for o in ogg}
    for d, items in DOTAZIONI.items():
        manca = [n for n, q in items if n not in nomi]
        assert not manca, (d, manca)
    dot = [{'n': d, 'costo': COSTO_DOT[d], 'items': [[n, q] for n, q in items]} for d, items in DOTAZIONI.items()]
    print(len(a), 'armi ·', len(b), 'armature ·', len(ogg), 'oggetti ·', len(dot), 'dotazioni')
    json.dump({'fonte': FONTE, 'armi': a, 'armature': b, 'oggetti': ogg, 'dotazioni': dot}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('→', os.path.abspath(OUT))


if __name__ == '__main__':
    main()
