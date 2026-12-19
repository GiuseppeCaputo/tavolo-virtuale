// Condizioni del manuale 2024 (SRD 5.2.1): elenco e effetti sui tiri. Nessuna dipendenza.
export const CONDS = [
  ['accecato', 'Accecato', 'accecato'], ['affascinato', 'Affascinato', 'affascinato'], ['afferrato', 'Afferrato', 'afferrato'],
  ['assordato', 'Assordato', 'assordato'], ['avvelenato', 'Avvelenato', 'avvelenato'], ['incapacitato', 'Incapacitato', 'incapacitato'],
  ['indebolimento', 'Indebolimento', 'esausto'], ['invisibile', 'Invisibile', 'invisibile'], ['paralizzato', 'Paralizzato', 'paralizzato'],
  ['pietrificato', 'Pietrificato', 'pietrificato'], ['privo', 'Privo di sensi', 'svenuto'], ['prono', 'Prono', 'prono'],
  ['spaventato', 'Spaventato', 'spaventato'], ['stordito', 'Stordito', 'stordito'], ['trattenuto', 'Trattenuto', 'trattenuto'],   // icona (icone.js)
];
const INFO = Object.fromEntries(CONDS.map(([c, n, i]) => [c, { n, i }]));

/* ---------- effetti delle condizioni sui tiri (regole 2024, SRD 5.2.1) ----------
   Valgono per personaggi e creature, ovunque si tira. Funzioni pure sui dati della pedina (conds + scond). */
export const haCond = (t, c) => !!(t && ((t.conds || {})[c] > 0 || (t.scond || {})[c] > 0));
const nomeC = c => (INFO[c] || {}).n || c;
const prima = (t, lista) => { const c = lista.find(x => haCond(t, x)); return c ? nomeC(c) : ''; };
// incapacitato (anche paralizzato, pietrificato, stordito, privo di sensi): niente azioni, azioni bonus né reazioni
export const incapacitato = t => prima(t, ['incapacitato', 'paralizzato', 'pietrificato', 'stordito', 'privo']);
// velocità 0
export const fermo = t => prima(t, ['afferrato', 'trattenuto', 'paralizzato', 'pietrificato', 'privo']);
// tiro per colpire: vantaggi e svantaggi da chi attacca (att) e dal bersaglio (ber); dist = distanza in metri.
// → { adv: [motivi], dis: [motivi], crit: motivo del critico automatico se colpisce }
export function condAttacco(att, ber, dist) {
  const adv = [], dis = [], d = (t, c, l) => { if (haCond(t, c)) l.push(nomeC(c) + (t === att ? '' : ' (bersaglio)')); };
  ['accecato', 'avvelenato', 'prono', 'spaventato', 'trattenuto'].forEach(c => d(att, c, dis));
  d(att, 'invisibile', adv);
  ['accecato', 'paralizzato', 'pietrificato', 'stordito', 'privo', 'trattenuto'].forEach(c => d(ber, c, adv));
  d(ber, 'invisibile', dis);
  // afferrato: svantaggio agli attacchi contro chi non lo tiene (af = chi lo tiene)
  if (haCond(att, 'afferrato') && att.af && ber && att.af !== ber.id) dis.push('Afferrato (non attacchi chi ti tiene)');
  // padronanze delle armi: Fiaccare (il prossimo attacco ha svantaggio), Vessazione (chi l'ha colpito ha vantaggio)
  if (att && att.ef && att.ef.fiacca) dis.push('Fiaccato');
  if (ber && ber.ef && ber.ef.vessa && att && ber.ef.vessa.src === att.id) adv.push('Vessazione');
  // Difendi del bersaglio: svantaggio a chi lo attacca (non se è incapacitato o ha velocità 0)
  if (ber && ber.st && ber.st.difendi && !incapacitato(ber) && !fermo(ber)) dis.push('Difendi (bersaglio)');
  if (haCond(ber, 'prono')) (dist <= 1.5 ? adv : dis).push('Prono (bersaglio' + (dist <= 1.5 ? ', vicino)' : ', lontano)'));
  const crit = dist <= 1.5 ? prima(ber, ['paralizzato', 'privo']) : '';
  return { adv, dis, crit };
}
// tiro salvezza su ab ('for', 'des'…): { fail: motivo } se fallisce da solo, { dis: motivo } se ha svantaggio
export function condTs(t, ab) {
  if (ab === 'for' || ab === 'des') { const f = prima(t, ['paralizzato', 'pietrificato', 'stordito', 'privo']); if (f) return { fail: f }; }
  if (ab === 'des' && haCond(t, 'trattenuto')) return { dis: nomeC('trattenuto') };
  return {};
}
// prove di caratteristica e abilità (anche l'iniziativa, che è una prova di Destrezza): svantaggio
export const condProva = t => prima(t, ['avvelenato', 'spaventato']);
// iniziativa: vantaggio se invisibile, svantaggio se incapacitato (o avvelenato, spaventato)
export const condIni = t => ({ adv: haCond(t, 'invisibile') ? nomeC('invisibile') : '', dis: incapacitato(t) || condProva(t) });
// pietrificato: resistenza a tutti i danni
export const resisteTutto = t => haCond(t, 'pietrificato');
// vantaggio (+1), svantaggio (−1) o niente da più fonti: uno qualsiasi di ciascuno si annullano
export const somma = (...v) => { const p = v.some(x => x > 0), m = v.some(x => x < 0); return p && m ? 0 : p ? 1 : m ? -1 : 0; };

const pulisciDs = d => { if (!d || typeof d !== 'object') return null; const c = v => Math.max(0, Math.min(3, Math.round(Number(v) || 0))); return { s: c(d.s), f: c(d.f) }; };
/* ---------- danni e cure ai personaggi (regole 2024) ----------
   a = PF dopo il colpo, anche sotto lo 0 (non ancora arrotondati a 0); crit = colpo critico. Personaggio (non mostro):
   a 0 PF un danno è un fallimento (due se critico); se il danno che avanza arrivando a 0 è almeno pari ai PF massimi
   muore subito; una cura da 0 azzera i tiri. → [campi in più da scrivere sulla pedina, frase per l'avviso o null] */
export function esitoPf(t, a, crit) {
  if (!t || t.mon || !(Number(t.maxHp) > 0)) return [{}, null];
  const da = Math.max(0, Number(t.hp) || 0), mx = Number(t.maxHp), d = pulisciDs(t.ds) || { s: 0, f: 0 }, chi = t.name || 'Il personaggio';
  if (a < da || (da <= 0 && a < 0)) {
    if (da <= 0) { const f = Math.min(3, d.f + (crit ? 2 : 1)); return [{ ds: { s: d.s, f } }, chi + ' a 0 PF subisce danni: ' + (crit ? 'due fallimenti (critico)' : 'un fallimento') + ' ai tiri contro la morte' + (f >= 3 ? ' — morto' : '')]; }
    if (a <= 0 && -a >= mx) return [{ ds: { s: 0, f: 3 } }, chi + ': danni enormi (' + (-a) + ' oltre lo 0, PF massimi ' + mx + ') — morte istantanea'];
    return [{}, null];
  }
  if (a > da && da <= 0 && (d.s || d.f)) return [{ ds: { s: 0, f: 0 } }, chi + ' si riprende: tiri contro la morte azzerati'];
  return [{}, null];
}
