# Percorsi comuni alle prove nel browser: tutto relativo alla cartella del progetto, così le prove
# funzionano uguali sul PC, su GitHub e nella sessione di Claude.
import os
QUI = os.path.dirname(os.path.abspath(__file__))                 # tests/e2e
ROOT = os.path.dirname(os.path.dirname(QUI))                     # cartella del progetto
FAKE = os.path.join(ROOT, 'tests', 'fake') + os.sep              # finti moduli di Firebase
FUNC = os.path.join(ROOT, 'functions') + os.sep                  # codice del server, eseguito nel browser
THREE = os.path.join(ROOT, 'tests', 'node_modules', 'three', 'build', 'three.module.min.js')
OUT = os.path.join(QUI, 'screenshots') + os.sep                  # schermate delle prove (non vanno su GitHub)
PUB = os.path.join(ROOT, 'public') + os.sep
os.makedirs(OUT, exist_ok=True)
# Chrome di sistema se c'è (sessione di Claude), altrimenti il Chromium di Playwright (PC e GitHub)
CHROME = {'executable_path': '/usr/bin/google-chrome'} if os.path.exists('/usr/bin/google-chrome') and not os.environ.get('CI') else {}
# Le prove girano con le animazioni spente (le pedine sarebbero ancora in cammino quando la prova ne misura la posizione);
# animazioni.py e reattivita.py le lasciano accese. Si usa con ctx.add_init_script(NOANIM).
# Anche: tutte le sezioni della scheda Mappa aperte (tv_mapsec = '*'), così le prove trovano subito i campi.
# E un controllo: se un'icona finisce scritta come testo (HTML «escapato»), errore nella pagina.
NOANIM = ("if (localStorage.getItem('tv_anim') === null) localStorage.setItem('tv_anim', '0'); if (localStorage.getItem('tv_mapsec') === null) localStorage.setItem('tv_mapsec', '*');"
  "setInterval(() => { const t = document.body && document.body.innerText; if (t && t.includes('<i class=\"ic')) { const i = t.indexOf('<i class=\"ic'); throw new Error('icona scritta come testo: ' + t.slice(Math.max(0, i - 40), i + 30)); } }, 700);")
