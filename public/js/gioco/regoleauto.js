// Regole automatiche facoltative del tavolo (Impostazioni → Regole, le sceglie il Master, valgono per tutti):
// concentrazione, tiri contro la morte, durate, azioni di tutti nella barra, padronanze delle armi, lotta, attacchi
// di opportunità. Spente finché il Master non le accende. Documento tables/{tid}/regole/auto: { chiave: true }.
import { db, doc, onSnapshot, setDoc } from '../firebase.js';
import { $, tid, isGm, emit, toast, errMsg } from './stato.js';
import { ic } from '../icone.js';

export const AUTO = [
  ['conc', 'concentrazione', 'Concentrazione', 'TS quando subisci danni; finisce a 0 PF o da incapacitato'],
  ['morte', 'morto', 'Tiri contro la morte', 'danni a 0 PF, morte istantanea, cure che li azzerano'],
  ['durate', 'clessidra', 'Durate', 'Ira e Attacco irruento finiscono da soli'],
  ['azioni', 'passi', 'Azioni di tutti', 'Scatto, Disimpegno, Aiuto nella barra; Difendi con i suoi effetti'],
  ['padronanze', 'armi', 'Padronanze delle armi', 'effetti applicati quando il Master decide l\'attacco'],
  ['lotta', 'afferrato', 'Lotta', 'Afferrare, Spingere e Liberati nella barra'],
  ['opportunita', 'mischia', 'Attacchi di opportunità', 'proposti quando un nemico esce dalla portata']
];
let R = {};
export const auto = k => !!R[k];
const ref = () => doc(db, 'tables', tid, 'regole', 'auto');
function ui() {
  const box = $('regoleBox'); if (!box) return;
  box.innerHTML = AUTO.map(([k, icn, n, d]) => '<div class="mi tog regR' + (R[k] ? ' on' : '') + '" data-auto="' + k + '"><span class="chk"></span>' + ic(icn) + '<span><b>' + n + '</b><small>' + d + '</small></span></div>').join('');
  box.querySelectorAll('[data-auto]').forEach(b => {
    b.onclick = () => {
      if (!isGm()) return toast('Le regole del tavolo le sceglie il Master', true);
      const k = b.dataset.auto, v = !R[k];
      setDoc(ref(), { [k]: v }, { merge: true }).catch(er => toast(errMsg(er), true));
    };
  });
}
export function startRegole() {
  onSnapshot(ref(), s => { R = s.exists() ? s.data() : {}; ui(); emit('regole'); }, () => {});
  ui();
}
