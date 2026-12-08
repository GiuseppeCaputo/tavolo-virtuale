#!/usr/bin/env python3
# Catalogo degli incantesimi dall'SRD 5.2.1 ufficiale in italiano (Wizards of the Coast, licenza CC BY 4.0).
# Uso: python3 strumenti/incantesimi/estrai.py <IT_SRD_CC_v5.2.1.pdf>  →  public/data/incantesimi_it.json
# Il PDF si scarica da https://media.dndbeyond.com/compendium-images/srd/5.2/IT_SRD_CC_v5.2.1.pdf
# Gli incantesimi sono alle pagine 121-201, su due colonne: si legge una colonna alla volta con pdftotext.
# Dal testo si ricavano anche i dati per i tiri della scheda (attacco o tiro salvezza, dadi, dadi per livello,
# cura, trucchetti che crescono): sono ricavati in automatico, quindi vanno controllati (prova «catalogo»).
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'data', 'incantesimi_it.json')
SCUOLE = 'Abiurazione|Ammaliamento|Divinazione|Evocazione|Illusione|Invocazione|Necromanzia|Trasmutazione'
HEAD = re.compile(r'^(?:(?P<sc1>' + SCUOLE + r') di (?P<lv>\d)º livello|Trucchetto di (?P<sc2>' + SCUOLE + r'))\s*\((?P<cl>.*)$')
CAR = {'Forza': 'for', 'Destrezza': 'des', 'Costituzione': 'cos', 'Intelligenza': 'int', 'Saggezza': 'sag', 'Carisma': 'car'}
TEMPI = {'azione': '1 azione', 'azione bonus': '1 azione bonus', 'reazione': '1 reazione'}


def testo(pdf):
    out = []
    for p in range(121, 202):
        for x in (0, 297):
            t = subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), '-x', str(x), '-y', '30', '-W', '297', '-H', '720', pdf, '-'],
                               capture_output=True, text=True).stdout
            out.append(t)
    return '\n'.join(out).replace('­', '').replace('\f', '\n')


def unisci(righe):
    # righe di un paragrafo → testo continuo (le parole spezzate a fine riga sono già intere nel PDF)
    s = ''
    for r in righe:
        r = r.strip()
        if not r: continue
        s = (s + ' ' + r) if s else r
    return re.sub(r'\s+', ' ', s).strip()


def paragrafi(righe):
    # i paragrafi sono separati da righe vuote o iniziano con una parola in grassetto seguita dal punto (es. «Trucchetto potenziato.»)
    ps, cur = [], []
    for r in righe:
        if not r.strip():
            if cur: ps.append(cur); cur = []
            continue
        cur.append(r)
    if cur: ps.append(cur)
    out = []
    for p in ps:
        t = unisci(p)
        if not t: continue
        t = re.sub(r' (?=(?:Utilizzo di uno slot incantesimo di livello superiore|Trucchetto potenziato)\.)', '\n', t)
        out.append(t)
    return out


def meccanica(sp, desc):
    d = desc
    m = re.search(r"attacc\w* (?:con incantesimo )?(?:a distanza|in mischia)(?! con (?:un'|un |l')arma)(?! con un colpo)", d)
    ts = re.search(r'tiro salvezza su (Forza|Destrezza|Costituzione|Intelligenza|Saggezza|Carisma)', d)
    if m and (not ts or m.start() < ts.start()): sp['kind'] = 'atk'
    elif ts: sp['kind'] = 'save'; sp['sab'] = CAR[ts.group(1)]
    # cura: «recupera … punti ferita pari a 2d8 più il modificatore…» oppure «recuperano 2d8 punti ferita»
    h = re.search(r'recupera\w* (?:(?:un (?:numero|ammontare) di )?punti ferita pari a (\d+d\d+)|(\d+d\d+) punti ferita)( (?:più|\+) il modificatore di caratteristica da incantatore)?', d)
    dm = re.search(r'(\d+d\d+(?: \+ \d+)?) danni', d)
    if h and (not dm or h.start() < dm.start()):
        sp['f'] = h.group(1) or h.group(2); sp['heal'] = True
        if h.group(3): sp['addMod'] = True
    elif dm:
        sp['f'] = dm.group(1).replace(' ', '')
        if re.search(re.escape(dm.group(0)) + r'[^.]{0,40}\+ il modificatore di caratteristica da incantatore', d): sp['addMod'] = True
    # danni o cure in più con gli slot superiori
    up = re.search(r'Utilizzo di uno slot incantesimo di livello superiore\.[^.]*?(?:aumenta(?:no)? di|ulteriori|in più di) (\d+d\d+)', d)
    if up and sp.get('f'): sp['up'] = up.group(1)
    if sp['lv'] == 0 and 'Trucchetto potenziato' in d and sp.get('f'): sp['scale'] = True


def estrai(t):
    righe = t.split('\n')
    heads = [i for i, r in enumerate(righe) if HEAD.match(r.strip())]
    out = []
    for k, h in enumerate(heads):
        j = h - 1
        while j >= 0 and not righe[j].strip(): j -= 1
        nome = righe[j].strip()
        fine = heads[k + 1] if k + 1 < len(heads) else len(righe)
        # la fine del blocco è il nome dell'incantesimo successivo (la riga piena prima della sua intestazione)
        if k + 1 < len(heads):
            e = fine - 1
            while e > h and not righe[e].strip(): e -= 1
            fine = e
        m = HEAD.match(righe[h].strip())
        cl, i = m.group('cl'), h + 1
        while ')' not in cl and i < fine: cl += ' ' + righe[i].strip(); i += 1
        cl = cl.split(')')[0]
        campi, corpo, chiave = {}, [], None
        for r in righe[i:fine]:
            s = r.strip()
            mm = re.match(r'^(Tempo di lancio|Gittata|Componenti|Durata):\s*(.*)$', s)
            if mm and 'Durata' not in campi:
                chiave = mm.group(1); campi[chiave] = mm.group(2); continue
            if chiave in ('Componenti', 'Tempo di lancio') and s and 'Durata' not in campi and not mm:
                campi[chiave] += ' ' + s; continue   # componenti lunghe su più righe
            if 'Durata' in campi: corpo.append(r)
        tempo = campi.get('Tempo di lancio', '').strip()
        rit = 'rituale' in tempo
        tempo = re.sub(r'\s*o rituale', '', tempo).strip()
        quando = ''
        mt = re.match(r'^(reazione|azione bonus)[,]? (?:che )?(.*)$', tempo)
        if mt: tempo, quando = mt.group(1), mt.group(2)   # «reazione, che l'incantatore effettua quando…»: il quando va nel testo
        if tempo not in TEMPI and not re.match(r'^\d', tempo):   # «azione (Groviglio) o 8 ore (Fertilità)»: il tempo più breve, il resto nel testo
            quando_t, tempo = tempo, re.match(r'^(azione bonus|azione|reazione)', tempo).group(1)
        else: quando_t = ''
        dur = campi.get('Durata', '').strip()
        g = campi.get('Gittata', '').strip()
        g = re.sub(r'(\d+(?:,\d+)?) metri', r'\1 m', g)
        lv = int(m.group('lv')) if m.group('lv') else 0
        ps = paragrafi(corpo)
        sp = {'n': nome, 'lv': lv, 'sc': (m.group('sc1') or m.group('sc2')), 'cl': [c.strip() for c in cl.split(',') if c.strip()],
              't': TEMPI.get(tempo, tempo), 'r': g[:30], 'comp': re.sub(r'\(\(+', '(', re.sub(r'\s+', ' ', campi.get('Componenti', ''))).strip(), 'dur': dur,
              'd': ('Tempo di lancio: ' + quando_t + '.\n' if quando_t else '') + ('Si lancia ' + re.sub(r"^l'incantatore (?:può )?effettua(?:re)? ", '', quando) + '.\n' if quando else '') + '\n'.join(ps)}
        if dur.lower().startswith('concentrazione'): sp['conc'] = True
        if rit: sp['rit'] = True
        meccanica(sp, ' '.join(ps))
        out.append(sp)
    return out


# correzioni dopo il controllo a campione: dove il testo trae in inganno la lettura automatica
CORREGGI = {
    # dadi che sono un effetto collaterale (incidente, sforzo, evocazioni), non il tiro dell'incantesimo
    **{n: {'f': None} for n in ('Desiderio', 'Porta dimensionale', 'Teletrasporto', 'Fondersi nella pietra', 'Richiama drago',
                                'Evoca elementali minori', 'Insetto gigante', 'Alterare se stesso')},
}


def main():
    pdf = sys.argv[1]
    sp = estrai(testo(pdf))
    for x in sp:
        for k, v in CORREGGI.get(x['n'], {}).items():
            if v is None: x.pop(k, None)
            else: x[k] = v
        if 'f' not in x: x.pop('up', None); x.pop('scale', None); x.pop('addMod', None)
    sp.sort(key=lambda s: (s['n'].lower()))
    nomi = [s['n'] for s in sp]
    doppi = sorted({n for n in nomi if nomi.count(n) > 1})
    vuoti = [s['n'] for s in sp if not s['t'] or not s['dur'] or not s['d']]
    print(len(sp), 'incantesimi · doppi:', doppi, '· senza tempo/durata/testo:', vuoti)
    data = {'fonte': 'Questo lavoro include materiale tratto dal System Reference Document 5.2.1 ("SRD 5.2.1") di Wizards of the Coast LLC, disponibile su https://www.dndbeyond.com/srd. L\'SRD 5.2.1 è concesso in licenza secondo la Creative Commons Attribuzione 4.0 Internazionale (https://creativecommons.org/licenses/by/4.0/legalcode.it).',
            'incantesimi': sp}
    json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('→', OUT, os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__': main()
