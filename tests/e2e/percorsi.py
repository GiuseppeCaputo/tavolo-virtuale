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
