// Attacchi di opportunità (regole 2024, SRD 5.2.1): quando una creatura ostile esce dalla tua portata muovendosi da
// sola (nel suo turno, non spinta né teletrasportata) puoi usare la Reazione per un attacco in mischia contro di lei.
// Disimpegno la protegge. Chi può reagire lo vede subito:
//  - il giocatore: un'icona lampeggiante nella barra (plancia.js, hooks.opportunita) con l'arma in Mischia;
//  - il Master: un riquadro con le creature che possono attaccare (il primo attacco in mischia del bestiario).
// Il percorso si legge dal campo pp della pedina (tappe) o in linea retta da dove era a dove è.
import { $, S, tid, isGm, esc, hooks, on, toast } from './stato.js';
import { db, doc, setDoc, collection, onSnapshot, query, orderBy, limit } from '../firebase.js';
import { combatOn, turnoDi } from './combattimento.js';
import { findMon } from './bestiario.js';
import { azioniDi } from './azionimostri.js';
import { isDown } from './pedine.js';
import { incapacitato } from './condregole.js';
import { auto } from './regoleauto.js';

const prima = {};                       // id → [x, y] visti l'ultima volta
const giocatore = t => !!t.owner && (S.members || []).some(m => m.id === t.owner && m.role !== 'gm');
const dist = (ax, ay, sa, b) => {
  const sb = b.size || 1;
  const gx = Math.max(0, ax - (b.x + sb), b.x - (ax + sa)), gy = Math.max(0, ay - (b.y + sb), b.y - (ay + sa));
  return (Math.max(gx, gy) + 1) * 1.5;
};
// caselle attraversate: dalle tappe del percorso, una casella alla volta
function caselle(t, da) {
  const p = Array.isArray(t.pp) && t.pp.length >= 4 && t.pp[0] === da[0] && t.pp[1] === da[1] ? t.pp : [da[0], da[1], t.x, t.y];
  const out = [[p[0], p[1]]];
  for (let i = 2; i < p.length; i += 2) {
    let [x, y] = out[out.length - 1];
    while (x !== p[i] || y !== p[i + 1]) { x += Math.sign(p[i] - x); y += Math.sign(p[i + 1] - y); out.push([x, y]); }
  }
  return out;
}
// portata in mischia: personaggio → l'arma in Mischia (3 m con Portata); mostro → il suo attacco in mischia più lungo
function portataDi(r) {
  if (r.mon) {
    const m = findMon(r.mon); if (!m) return 1.5;
    const a = azioniDi(m).filter(x => x.att && x.att.mischia);
    return a.length ? Math.max(...a.map(x => x.att.portata || 1.5)) : 0;
  }
  return hooks.portataMischia ? hooks.portataMischia(r.id) : 1.5;
}
// chi può fare un attacco di opportunità contro t, che passa per le caselle «cel» (da dove era a dove arriva)
function reagisconoCaselle(t, cel) {
  if (!combatOn() || !turnoDi(t.id) || (t.st && t.st.disimpegno) || t.hidden) return [];
  const sz = t.size || 1;
  return S.tokens.filter(r => {
    if (r.id === t.id || r.hidden || isDown(r) || incapacitato(r) || giocatore(r) === giocatore(t)) return false;
    if (r.ef && r.ef.barcolla) return false;                 // Colpo sbilanciante: niente attacchi di opportunità
    const por = portataDi(r); if (!por) return false;
    // dentro la portata a un certo punto e poi fuori: esce dalla portata
    let dentro = false;
    for (const [x, y] of cel) { const d = dist(x, y, sz, r); if (d <= por) dentro = true; else if (dentro) return true; }
    return false;
  });
}
const reagiscono = (t, da) => reagisconoCaselle(t, caselle(t, da));
// prima di muoversi (pedine.js e movimento.js, solo i giocatori): chi lo attaccherebbe facendo quel percorso.
// via = tappe intermedie [[x, y], …]
export function provocherebbe(t, a, via) {
  if (!auto('opportunita') || !t) return [];
  const pp = [t.x, t.y].concat(...(via || []).map(([x, y]) => [x, y]), [a[0], a[1]]);
  return reagisconoCaselle(t, caselle(Object.assign({}, t, { pp }), [t.x, t.y]));
}

function controlla() {
  const nuovi = [];
  S.tokens.forEach(t => {
    const p = prima[t.id]; prima[t.id] = [t.x, t.y];
    if (p && (p[0] !== t.x || p[1] !== t.y)) nuovi.push([t, p]);
  });
  if (!auto('opportunita')) return;
  nuovi.forEach(([t, p]) => reagiscono(t, p).forEach(r => {
    if (!isGm() && r.owner === S.user.uid && hooks.opportunita) hooks.opportunita(r.id, t.id);
    else if (isGm() && !giocatore(r)) proponi(r, t);
    else if (isGm()) avvisa(r, t);
  }));
}
on('pedine', controlla);
// Il Master vede tutte le pedine: quando un mostro esce dalla portata di un personaggio lo dice anche lui al giocatore
// (raccolta «opp»), così l'avviso arriva anche se dalla parte del giocatore il mostro è sparito nella nebbia o al buio
function avvisa(r, t) {
  setDoc(doc(collection(db, 'tables', tid, 'opp')), { r: r.id, t: t.id, ts: Date.now() }).catch(() => {});
}
const giaVisti = new Set();
let ascolto = false;
on('pedine', () => {
  if (ascolto || isGm() || !tid || !S.user) return;
  ascolto = true;
  let primo = true;     // quelli che c'erano già entrando non contano
  onSnapshot(query(collection(db, 'tables', tid, 'opp'), orderBy('ts', 'desc'), limit(10)), s => {
    s.docs.forEach(d => {
      if (giaVisti.has(d.id)) return; giaVisti.add(d.id);
      const o = d.data(), r = S.tokens.find(x => x.id === o.r);
      if (primo || !r || r.owner !== S.user.uid || !auto('opportunita')) return;
      if (hooks.opportunita) hooks.opportunita(o.r, o.t);
    });
    primo = false;
  }, () => {});
});

/* ---------- il Master: riquadro con le creature che possono attaccare ---------- */
const coda = [];
function proponi(r, t) {
  if (coda.some(o => o.r === r.id && o.t === t.id)) return;
  coda.push({ r: r.id, t: t.id, ts: Date.now() });
  mostra();
  toast((r.name || 'Una creatura') + ' può fare un attacco di opportunità contro ' + (t.name || 'chi si allontana'));
}
function mostra() {
  const ora = Date.now(); for (let i = coda.length - 1; i >= 0; i--) if (ora - coda[i].ts > 60000) coda.splice(i, 1);
  let b = $('oppBox');
  if (!coda.length) { if (b) b.hidden = true; return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'oppBox'; document.body.appendChild(b);
    b.addEventListener('click', e => {
      const k = e.target.closest('[data-o]'); if (!k) return;
      const [cosa, i] = k.dataset.o.split(':'), o = coda[Number(i)]; if (!o) return;
      coda.splice(Number(i), 1); mostra();
      if (cosa === 'si' && hooks.attaccoOpportunita) hooks.attaccoOpportunita(o.r, o.t);
    });
  }
  const n = id => esc((S.tokens.find(x => x.id === id) || {}).name || '?');
  b.innerHTML = '<b>Attacchi di opportunità</b>' + coda.map((o, i) => '<div class="oppR"><span>' + n(o.r) + ' → ' + n(o.t) + '</span>' +
    '<button class="btn small pri" data-o="si:' + i + '">Attacca</button><button class="btn small" data-o="no:' + i + '">No</button></div>').join('');
  b.hidden = false;
}
on('turno', () => { coda.length = 0; mostra(); });   // al cambio di turno l'occasione è passata
