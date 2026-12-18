#!/usr/bin/env python3
# Privilegi di classe (livelli 1-20), sottoclassi e talenti dall'SRD 5.2.1 ufficiale in italiano (CC BY 4.0).
# Legge il PDF con PyMuPDF: il testo dei privilegi è in Cambria, i titoli in GillSans-SemiBold, le tabelle in GillSans
# (che si scartano). Uso:
#   pip install pymupdf
#   python3 strumenti/origini/privilegi.py IT_SRD_CC_v5.2.1.pdf  →  strumenti/origini/privilegi.json
import re, sys, json, os
import pymupdf

QUI = os.path.dirname(os.path.abspath(__file__))
CLASSI = ['barbaro', 'bardo', 'chierico', 'druido', 'guerriero', 'ladro', 'mago', 'monaco', 'paladino', 'ranger', 'stregone', 'warlock']
H_CL = re.compile(r"^Privilegi di classe (?:del|dello|della|dell') ?(\w+)$")
H_SUB = re.compile(r"^Sottoclasse (?:del|dello|della|dell') ?(\w+):\s*(.*)$")
H_LV = re.compile(r'^Livello (\d+): (.+)$')

def righe(pdf, da, a):
    """(tipo, testo, blocco) in ordine di lettura: 'h' titolo, 'p' prosa; le tabelle (GillSans normale) si saltano"""
    doc = pymupdf.open(pdf)
    for pg in range(da, a):
        page = doc[pg]
        bl = [b for b in page.get_text('dict')['blocks'] if b.get('lines')]
        bl.sort(key=lambda b: (0 if b['bbox'][0] < page.rect.width / 2 - 10 else 1, b['bbox'][1]))
        for bi, b in enumerate(bl):
            for l in b['lines']:
                sp = [s for s in l['spans'] if s['text'].strip()]
                if not sp: continue
                t = ''.join(s['text'] for s in l['spans']).replace('\t', ' ').replace('\xa0', ' ').strip()
                if t.endswith('\u00ad'): t = t[:-1] + '-'       # parola spezzata a fine riga: si ricuce
                t = t.replace('\u00ad', '')
                f, sz = sp[0]['font'], sp[0]['size']
                if f.startswith('GillSans-SemiBold') and sz >= 11.5: yield 'h', t, (pg, bi)
                elif f.startswith('Cambria'): yield 'p', t, (pg, bi)

def unisci(lst):
    """righe di prosa → paragrafi (un paragrafo per blocco del PDF; i trattini di a capo si ricuciono)"""
    out, cur, ultimo = [], '', None
    for t, b in lst:
        if b != ultimo and cur and (re.search(r'[.:!?»"]$', cur) or not t or t[:1] in '•'): out.append(cur); cur = ''
        ultimo = b
        if not t: continue
        cur = (cur[:-1] + t) if cur.endswith('-') and cur[-2:-1].isalpha() and t[:1].islower() else (cur + ' ' + t if cur else t)
    if cur: out.append(cur)
    return '\n'.join(p.strip() for p in out)

def privilegi(pdf):
    res, cl, sub, feat, buf, titolo = {}, None, False, None, [], None
    def chiudi():
        nonlocal feat, buf
        if feat is not None:
            feat['d'] = unisci(buf); (res[cl]['sub']['priv'] if sub else res[cl]['priv']).append(feat)
        feat, buf = None, []
    for k, t, b in righe(pdf, 26, 95):
        if k == 'h':
            # i titoli lunghi vanno a capo: «Livello 4: Aumento dei punteggi di» + «caratteristica»
            if titolo and (t[:1].islower() or titolo.endswith(' di') or titolo.endswith(' della') or titolo.endswith(' del')):
                t = titolo + ' ' + t
                if feat is not None and feat.get('_t') == titolo: feat['n'] = H_LV.match(t).group(2) if H_LV.match(t) else feat['n']; titolo = t; continue
                if sub and res[cl]['sub'].get('_t') == titolo: res[cl]['sub']['n'] = H_SUB.match(t).group(2) if H_SUB.match(t) else t; titolo = t; continue
            if sub and res[cl]['sub'] and not res[cl]['sub']['n'] and not H_LV.match(t):
                res[cl]['sub']['n'] = t; res[cl]['sub']['_t'] = t; titolo = t; continue
            titolo = t
            m = H_CL.match(t)
            if m and m.group(1).lower() in CLASSI:
                chiudi(); cl = m.group(1).lower(); sub = False; res.setdefault(cl, {'priv': [], 'sub': None}); continue
            m = H_SUB.match(t)
            if m and cl and m.group(1).lower() == cl:
                chiudi(); sub = True; res[cl]['sub'] = {'n': m.group(2).strip(), 'priv': [], '_t': t}; continue
            m = H_LV.match(t)
            if m and cl:
                chiudi(); feat = {'lv': int(m.group(1)), 'n': m.group(2).strip(), '_t': t}; continue
            if feat is not None: buf.append(('', b))     # un titolo interno (tabella, riquadro): chiude il paragrafo
            continue
        titolo = None
        if feat is not None: buf.append((t, b))
    chiudi()
    for c in res.values():
        for p in c['priv'] + (c['sub']['priv'] if c['sub'] else []): p.pop('_t', None)
        if c['sub']: c['sub'].pop('_t', None)
    return res

def talenti(pdf):
    """talenti dell'SRD (pagine 98-100): nome, categoria, prerequisito, testo"""
    out, cur, buf = [], None, []
    def chiudi():
        nonlocal cur, buf
        if cur:
            testo = unisci(buf).split('\n'); intest = testo[0]
            m = re.match(r'^Talento (Origini|Generale|Stile di combattimento|Dono epico)(?: \((?:prerequisito: )?(.*?)\))?\s*(.*)$', intest)
            if m: cur['cat'], cur['pre'], resto = m.group(1), m.group(2) or '', m.group(3)
            else: cur['cat'], cur['pre'], resto = '', '', intest
            cur['d'] = '\n'.join(x for x in [resto] + testo[1:] if x).strip(); out.append(cur)
        cur, buf = None, []
    for k, t, b in righe(pdf, 97, 100):
        if k == 'h':
            if re.match(r'^(Talenti|Descrizioni|Elementi)', t): chiudi(); continue
            chiudi(); cur = {'n': t}; continue
        if cur is not None: buf.append((t, b))
    chiudi()
    return out

if __name__ == '__main__':
    r = privilegi(sys.argv[1])
    r['_talenti'] = talenti(sys.argv[1])
    print('talenti', [(t['n'], t['cat'], t['pre']) for t in r['_talenti']])
    json.dump(r, open(os.path.join(QUI, 'privilegi.json'), 'w'), ensure_ascii=False, indent=1)
    for c, v in r.items():
        if c != '_talenti': print(c, len(v['priv']), (v['sub'] or {}).get('n'), len((v['sub'] or {}).get('priv', [])))
