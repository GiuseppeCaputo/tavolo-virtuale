# L'elenco dei moduli da scaricare subito (modulepreload) in gioco.html, index.html e personaggio.html è aggiornato?
# Se fallisce: python3 strumenti/precarica.py (aggiunge i moduli nuovi e toglie quelli spariti), poi ricarica su GitHub.
import os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
r = subprocess.run([sys.executable, os.path.join(ROOT, 'strumenti', 'precarica.py'), '--controlla'], capture_output=True, text=True)
print(r.stdout.strip()); errs = [] if r.returncode == 0 else ['elenco dei moduli da aggiornare: python3 strumenti/precarica.py']
print('errori', errs); assert not errs
