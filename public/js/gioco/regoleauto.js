// Regole automatiche facoltative del tavolo (Impostazioni → Regole, le sceglie il Master, valgono per tutti):
// concentrazione, tiri contro la morte, durate, azioni di tutti nella barra, padronanze delle armi, lotta, attacchi
// di opportunità. Spente finché il Master non le accende. Documento tables/{tid}/regole/auto: { chiave: true }.
// Le automazioni dei privilegi (mattoncini: proposte, reazioni, incantesimi su un bersaglio, passivi) sono invece accese
// finché il Master non le spegne (false nel documento).
import { db, doc, onSnapshot, setDoc } from '../firebase.js';
import { $, tid, isGm, emit, toast, errMsg } from './stato.js';
import { ic } from '../icone.js';
import { OPZ } from './regole.js';

export const AUTO = [
  ['economia', 'clessidra', 'Conteggio delle azioni', 'con la plancia in basso blocca una seconda Azione, Azione bonus o Reazione nello stesso turno; spenta, le spie restano come promemoria'],
  ['conc', 'concentrazione', 'Concentrazione', 'TS quando subisci danni; finisce a 0 PF o da incapacitato'],
  ['morte', 'morto', 'Tiri contro la morte', 'danni a 0 PF, morte istantanea, cure che li azzerano'],
  ['durate', 'clessidra', 'Durate', 'Ira e Attacco irruento finiscono da soli'],
  ['azioni', 'passi', 'Azioni di tutti', 'Scatto, Disimpegno, Aiuto nella barra; Difendi con i suoi effetti'],
  ['padronanze', 'armi', 'Padronanze delle armi', 'effetti applicati quando il Master decide l\'attacco'],
  ['lotta', 'afferrato', 'Lotta', 'Afferrare, Spingere e Liberati nella barra'],
  ['opportunita', 'mischia', 'Attacchi di opportunità', 'proposti quando un nemico esce dalla portata'],
  ['proposte', 'armi', 'Proposte dei privilegi', 'dopo un colpo (punizioni, Colpo stordente…), a 0 PF, col d20 a 1, a inizio turno e all\'iniziativa; Aggressore selvaggio'],
  ['reazioni', 'scudo', 'Reazioni', 'quando ti attaccano (Scudo, Schivata prodigiosa…) e quando ti colpiscono'],
  ['bersagli', 'magia', 'Incantesimi su un bersaglio', 'si sceglie il bersaglio e TS, CD e condizione vanno al Master'],
  ['passivi', 'ok', 'Privilegi passivi', 'Combattere con armi possenti e con due armi, Dote affidabile, vantaggi e immunità contro le condizioni']
];
// accese se il Master non le ha spente
const ACCESE = new Set(['economia', 'proposte', 'reazioni', 'bersagli', 'passivi']);
let R = {};
export const auto = k => ACCESE.has(k) ? R[k] !== false : !!R[k];
const ref = () => doc(db, 'tables', tid, 'regole', 'auto');
// plancia in basso: ognuno decide per sé (Impostazioni → Aspetto, in questo browser). Per il giocatore la sua plancia,
// per il Master la barra delle creature nel loro turno
export const planciaMia = () => { try { return localStorage.getItem('tv_barra') !== '0'; } catch (e) { return true; } };
export function setPlanciaMia(v) { try { if (v) localStorage.removeItem('tv_barra'); else localStorage.setItem('tv_barra', '0'); } catch (e) { /* niente */ } emit('regole'); }
function ui() {
  const box = $('regoleBox'); if (!box) return;
  box.innerHTML = AUTO.map(([k, icn, n, d]) => '<div class="mi tog regR' + (auto(k) ? ' on' : '') + '" data-auto="' + k + '"><span class="chk"></span>' + ic(icn) + '<span><b>' + n + '</b><small>' + d + '</small></span></div>').join('');
  // tutto manuale: il Master spegne ogni automazione in un colpo (e le riaccende con l'altro pulsante)
  box.insertAdjacentHTML('beforeend', '<div class="regTutte"><button class="btn small" data-tutte="0">Tutto manuale</button><button class="btn small" data-tutte="1">Accendi tutto</button></div>');
  box.querySelectorAll('[data-tutte]').forEach(b => {
    b.onclick = () => {
      if (!isGm()) return toast('Le regole del tavolo le sceglie il Master', true);
      const v = b.dataset.tutte === '1';
      setDoc(ref(), Object.fromEntries(AUTO.map(([k]) => [k, v])), { merge: true }).then(() => toast(v ? 'Tutte le automazioni accese' : 'Tutto manuale: automazioni spente')).catch(er => toast(errMsg(er), true));
    };
  });
  box.querySelectorAll('[data-auto]').forEach(b => {
    b.onclick = () => {
      if (!isGm()) return toast('Le regole del tavolo le sceglie il Master', true);
      const k = b.dataset.auto, v = !auto(k);
      setDoc(ref(), { [k]: v }, { merge: true }).catch(er => toast(errMsg(er), true));
    };
  });
}
// Aspetto: l'interruttore personale
function uiMia() {
  const b = $('barraBtn'); if (!b) return;
  b.classList.toggle('on', planciaMia());
  const n = $('barraNota'); if (n) n.textContent = isGm() ? 'Per te: la barra delle creature nel loro turno.' : 'Senza, giochi dal pannello di destra.';
}
export function startRegole() {
  const bb = $('barraBtn');
  if (bb) bb.onclick = () => { setPlanciaMia(!planciaMia()); uiMia(); };
  uiMia();
  onSnapshot(ref(), s => { R = s.exists() ? s.data() : {}; OPZ.passivi = auto('passivi'); ui(); uiMia(); emit('regole'); }, () => {});
  ui();
}
