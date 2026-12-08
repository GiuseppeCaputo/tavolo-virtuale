#!/usr/bin/env python3
# Catalogo degli oggetti magici dall'SRD 5.2.1 ufficiale in italiano (Wizards of the Coast, licenza CC BY 4.0).
# Uso: python3 strumenti/oggetti_magici/estrai.py <IT_SRD_CC_v5.2.1.pdf>  →  public/data/oggetti_magici_it.json
# Gli oggetti sono alle pagine 237-288, su due colonne: si legge una colonna alla volta con pdftotext.
# Ogni oggetto: nome (paragrafo prima della riga del tipo), tipo e rarità («Anello, raro (richiede sintonia)»),
# descrizione. Le tabelle dentro le descrizioni restano come testo.
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'data', 'oggetti_magici_it.json')
TIPI = r'Armatura|Arma|Oggetto meraviglioso|Pozione|Anello|Verga|Bastone|Bacchetta|Pergamena'
TIPO = re.compile(r'^(' + TIPI + r')\b(?:\s*\(([^)]*)\))?,\s*(.*)$')
RAR = [('rarità variabile', 'variabile'), ('molto rar', 'molto raro'), ('leggendari', 'leggendario'), ('artefatto', 'artefatto'), ('manufatto', 'artefatto'),
       ('non comune', 'non comune'), ('comune', 'comune'), ('rar', 'raro')]


def testo(pdf):
    out = []
    for p in range(237, 289):
        for x in (0, 297):
            out.append(subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), '-x', str(x), '-y', '30', '-W', '297', '-H', '720', pdf, '-'],
                                      capture_output=True, text=True).stdout)
    t = '\n'.join(out).replace('\xad', '').replace('\f', '\n')
    return t[t.index('Oggetti magici A–Z'):]


def paragrafi(righe):
    ps, cur = [], []
    for r in righe:
        r = r.strip()
        if not r:
            if cur: ps.append(cur); cur = []
            continue
        cur.append(r)
    if cur: ps.append(cur)
    return ps


def unisci(p):
    s = ''
    for r in p:
        if s.endswith('-') and not s.endswith(' -'): s = s[:-1] + r
        else: s = (s + ' ' + r) if s else r
    return re.sub(r'\s+', ' ', s).strip()


def rarita(s):
    low = s.lower()
    for k, v in RAR:
        if k in low: return v
    return ''


def estrai(t):
    L = [r.strip() for r in t.split('\n')]
    heads = []          # (inizio del nome, riga del tipo)
    for i, r in enumerate(L):
        if not TIPO.match(r): continue
        j = i - 1
        while j >= 0 and not L[j]: j -= 1            # righe vuote tra nome e tipo
        k = j
        while k - 1 >= 0 and L[k - 1]: k -= 1         # il nome può andare a capo: blocco senza righe vuote
        nome = unisci(L[k:j + 1])
        if not nome or len(nome) > 70 or nome.endswith('.') or not nome[0].isupper() or TIPO.match(L[k]): continue
        heads.append((k, i, nome))
    items = []
    for h, (k, i, nome) in enumerate(heads):
        tipo, j = L[i], i + 1
        # il tipo continua sulla riga dopo (parentesi aperta o rarità spezzata: «molto», «non», «rara (+1), molto»)
        while j < len(L) and L[j] and (tipo.count('(') > tipo.count(')') or re.search(r'(?:\bnon|\bmolto|,|\bo)$', tipo) or not rarita(TIPO.match(tipo).group(3))):
            tipo += ' ' + L[j]; j += 1
        fine = heads[h + 1][0] if h + 1 < len(heads) else len(L)
        dps = [unisci(p) for p in paragrafi(L[j:fine]) if unisci(p)]
        if dps and len(dps[0]) < 80 and re.match(r'^\(\+\d\)|^(?:rar|molto|o molto)', dps[0]): tipo += ' ' + dps.pop(0)   # rarità andata a capo
        desc = '\n'.join(dps)
        m2 = re.match(r'^(o (?:molto )?rar[ao] \(\+\d\))\s*', desc)
        if m2: tipo += ' ' + m2.group(1); desc = desc[m2.end():]
        m = TIPO.match(tipo)
        cat, sub, resto = m.group(1), (m.group(2) or ''), m.group(3)
        sint = re.search(r'richiede sintonia([^)]*)\)', tipo)
        items.append({
            'n': nome, 'tipo': cat, 'sub': sub, 'rar': rarita(resto), 'rarTxt': re.sub(r'\s*\(richiede sintonia[^)]*\)', '', resto).strip(),
            'sint': bool(sint), 'sintCon': (sint.group(1).strip() if sint else ''), 'd': desc,
        })
    return items


def main():
    if len(sys.argv) < 2: sys.exit('uso: estrai.py IT_SRD_CC_v5.2.1.pdf')
    items = estrai(testo(sys.argv[1]))
    items.sort(key=lambda x: x['n'].lower())
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'fonte': 'System Reference Document 5.2.1 (Wizards of the Coast), licenza CC BY 4.0', 'oggetti': items}, f, ensure_ascii=False, indent=0)
    print(len(items), 'oggetti magici →', OUT)


if __name__ == '__main__':
    main()
