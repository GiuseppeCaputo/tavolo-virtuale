#!/usr/bin/env python3
# Armi e armature dell'SRD 5.2.1 in italiano (tabelle «Armi» e «Armature», pagine 100–106 del PDF) per la scheda.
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


def main():
    righe = testo(sys.argv[1]).splitlines()
    a, b = armi(righe), armature(righe)
    print(len(a), 'armi ·', len(b), 'armature')
    json.dump({'fonte': FONTE, 'armi': a, 'armature': b}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('→', os.path.abspath(OUT))


if __name__ == '__main__':
    main()
