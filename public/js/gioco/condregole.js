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
// la fonte di Spaventato e Affascinato (ef.d[c].fo, effettiatempo.js) e se la si vede: VEDE(t, id) lo imposta
// copertura.js (muri, Invisibile, Accecato); senza fonte segnata Spaventato vale sempre, come prima
let VEDE = null;
export const setVede = f => { VEDE = f; };
// chi non vede chi (luci.js: area pesantemente oscurata, buio): NONVEDE(a, b) = '' se a vede b, sennò il perché
let NONVEDE = null;
export const setNonVede = f => { NONVEDE = f; };
export const fonteDi = (t, c) => ((((t || {}).ef || {}).d || {})[c] || {}).fo || '';
export const spaventatoAttivo = t => haCond(t, 'spaventato') && (!fonteDi(t, 'spaventato') || !VEDE || VEDE(t, fonteDi(t, 'spaventato')));
// Affascinato: non può attaccare chi l'ha affascinato
export const nonAttacca = (att, ber) => !!(att && ber && haCond(att, 'affascinato') && fonteDi(att, 'affascinato') === ber.id);
// Accecato e Assordato: le prove che richiedono la vista o l'udito falliscono (il gioco non sa quali: lo ricorda nel tiro)
export const notaSensi = t => [haCond(t, 'accecato') ? 'Accecato: se la prova richiede la vista fallisce' : '', haCond(t, 'assordato') ? "Assordato: se la prova richiede l'udito fallisce" : ''].filter(Boolean).join(' · ');
// tiro per colpire: vantaggi e svantaggi da chi attacca (att) e dal bersaglio (ber); dist = distanza in metri.
// → { adv: [motivi], dis: [motivi], crit: motivo del critico automatico se colpisce }
export function condAttacco(att, ber, dist) {
  const adv = [], dis = [], d = (t, c, l) => { if (haCond(t, c)) l.push(nomeC(c) + (t === att ? '' : ' (bersaglio)')); };
  ['accecato', 'avvelenato', 'prono', 'trattenuto'].forEach(c => d(att, c, dis));
  if (spaventatoAttivo(att)) dis.push(nomeC('spaventato') + (fonteDi(att, 'spaventato') ? ' (vede la fonte)' : ''));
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
  // attaccare chi non vedi (svantaggio) e chi non ti vede (vantaggio): oltre a Invisibile e Accecato, il buio e le aree oscurate
  if (NONVEDE && att && ber) {
    const a = !haCond(ber, 'invisibile') && !haCond(att, 'accecato') && NONVEDE(att, ber);
    if (a) dis.push('non vedi il bersaglio (' + a + ')');
    const b = !haCond(att, 'invisibile') && !haCond(ber, 'accecato') && NONVEDE(ber, att);
    if (b) adv.push('il bersaglio non ti vede (' + b + ')');
  }
  if (haCond(ber, 'prono')) (dist <= 1.5 ? adv : dis).push('Prono (bersaglio' + (dist <= 1.5 ? ', vicino)' : ', lontano)'));
  const crit = dist <= 1.5 ? prima(ber, ['paralizzato', 'privo']) : '';
  return { adv, dis, crit };
}
// tiro salvezza su ab ('for', 'des'…): { fail: motivo } se fallisce da solo, { dis: motivo } se ha svantaggio
export function condTs(t, ab) {
  if (ab === 'for' || ab === 'des') { const f = prima(t, ['paralizzato', 'pietrificato', 'stordito', 'privo']); if (f) return { fail: f }; }
  if (ab === 'des' && haCond(t, 'trattenuto')) return { dis: nomeC('trattenuto') };
  if (t && t.ef && t.ef.barcolla) return { dis: 'Colpo sbilanciante' };     // Colpo brutale del barbaro (lotta.js)
  return {};
}
// prove di caratteristica e abilità (anche l'iniziativa, che è una prova di Destrezza): svantaggio
export const condProva = t => prima(t, ['avvelenato']) || (spaventatoAttivo(t) ? nomeC('spaventato') : '');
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

/* ---------- PF temporanei e 0 PF (regole 2024) ----------
   regolePf(t, a, opz): t = pedina com'è ora, a = PF che risulterebbero (anche sotto lo 0); opz.svenire = regola
   «A 0 PF: privo di sensi», opz.pg = è la pedina di un giocatore. Restituisce { a: PF dopo i PF temporanei, extra: campi da scrivere, frasi: il perché }.
   - i PF temporanei (t.thp) si perdono per primi: assorbono il danno, il resto va ai PF;
   - il personaggio di un giocatore (non mostri e PNG del Master, che a 0 PF muoiono) cade Privo di sensi e Prono;
   - quando torna sopra lo 0 non è più Privo di sensi (resta Prono: si rialza col movimento). */
export function regolePf(t, a, opz = {}) {
  const out = { a, extra: {}, frasi: [] };
  if (!t) return out;
  const cur = Math.max(0, Number(t.hp) || 0), th = Math.max(0, Math.floor(Number(t.thp) || 0)), chi = t.name || 'La creatura';
  if (th > 0 && a < cur) {
    const usa = Math.min(th, cur - a);
    out.a = a + usa; out.extra.thp = th - usa;
    out.frasi.push(chi + ': ' + usa + ' danni assorbiti dai PF temporanei' + (th - usa ? ' (ne restano ' + (th - usa) + ')' : ''));
  }
  if (opz.svenire && opz.pg && Number(t.maxHp) > 0) {
    if (cur > 0 && out.a <= 0) {
      out.extra.conds = Object.assign({}, t.conds, { privo: 1, prono: 1 });
      out.frasi.push(chi + ' a 0 PF: Privo di sensi e Prono');
    } else if (cur <= 0 && out.a > 0 && haCond(t, 'privo')) {
      const c = Object.assign({}, t.conds); delete c.privo; out.extra.conds = c;
      out.frasi.push(chi + ' si riprende: non è più Privo di sensi (resta Prono)');
    }
  }
  return out;
}
// immunità alle condizioni: personaggio dalla sua scheda (st.ic sulla pedina), creatura dal bestiario (m.ic: «Avvelenato, Prono»)
export function immuneCond(t, c, m) {
  if (!t || !c) return false;
  if (!t.mon) return !!(t.st && String(t.st.ic || '').split(',').includes(c));
  const n = (INFO[c] || {}).n; if (!n || !m) return false;
  return String(m.ic || '').toLowerCase().split(/,\s*/).includes(n.toLowerCase());
}

/* ---------- effetti a tempo (motore: effetti.js) ----------
   Sulla pedina, in ef.d: { chiave: voce }. La chiave è il codice della condizione (avvelenato…) o un nome
   (scudo). Una voce: c = condizione da togliere alla fine; ca = bonus alla CA finché dura; da = da dove viene;
   k = turno in cui è stata messa (turnoKey); e come finisce:
     ts, cd, q   → TS ripetuto (caratteristica, CD) alla fine (q 'f') o all'inizio (q 'i') di ogni turno della pedina;
     fino, di    → all'inizio ('i') o alla fine ('f') del prossimo turno della pedina di (non quello in corso);
     r           → round che restano: scende all'inizio di ogni turno della pedina, a 0 finisce;
     att         → (personaggi) il TS ripetuto è da tirare: lo tira il giocatore dalla plancia. */
export const ABN = { for: 'Forza', des: 'Destrezza', cos: 'Costituzione', int: 'Intelligenza', sag: 'Saggezza', car: 'Carisma' };
export const ABC = { for: 'For', des: 'Des', cos: 'Cos', int: 'Int', sag: 'Sag', car: 'Car' };
// voce nuova per la condizione c. fine: 'ft' fine del suo prossimo turno, 'it' inizio del suo prossimo turno,
// 'fs' / 'is' fine / inizio del prossimo turno di chi l'ha data (opz.di), 'm1' 1 minuto, 'ts' TS ripetuto (opz.ab, opz.cd, opz.q)
export function voceFine(id, c, fine, opz = {}) {
  const v = { k: opz.k || '' };
  if (c) v.c = c;
  if (opz.da) v.da = String(opz.da).slice(0, 40);
  if (fine === 'ft' || fine === 'it') Object.assign(v, { fino: fine[0], di: id });
  else if ((fine === 'fs' || fine === 'is') && opz.di) Object.assign(v, { fino: fine[0], di: opz.di });
  else if (fine === 'm1') v.r = 10;
  else if (fine === 'ts' && ABN[opz.ab] && opz.cd > 0) Object.assign(v, { ts: opz.ab, cd: Math.min(40, Math.round(opz.cd)), q: opz.q === 'i' ? 'i' : 'f' }, opz.r > 0 ? { r: Math.min(600, Math.round(opz.r)) } : {});   // r: «dopo 1 minuto lo supera»
  else if (!opz.fo && !opz.lg) return null;
  if (opz.fo) v.fo = opz.fo;
  if (opz.lg && opz.lg.t && opz.lg.k) v.lg = { t: opz.lg.t, k: opz.lg.k };   // legata a un incantesimo di chi l'ha lanciato: finisce con lui
  return v;
}
// come finisce, in parole (icona della condizione, menu del Master); nomeDi(id) → nome della pedina
export function testoFine(v, nomeDi = () => '') {
  if (!v) return '';
  if (v.ts) return 'TS ' + ABC[v.ts] + ' CD ' + v.cd + ' ' + (v.q === 'i' ? "a inizio turno" : 'a fine turno') + (v.r ? ', al massimo ' + v.r + ' round' : '') + (v.att ? ' (da tirare)' : '');
  if (v.fino) return 'finisce ' + (v.fino === 'i' ? "all'inizio" : 'alla fine') + ' del prossimo turno' + (nomeDi(v.di) ? ' di ' + nomeDi(v.di) : '');
  if (v.r) return 'ancora ' + v.r + (v.r === 1 ? ' round' : ' round');
  return '';
}
// un passo del motore per una pedina al cambio di turno. prima / ora = pedine del turno finito e di quello nuovo,
// kPrima / kOra = le loro chiavi. Restituisce { d: ef.d nuovo, tolte: [condizioni da togliere], fatti: [testi],
// tsMostro: [chiavi da far tirare al gioco], tsPg: [chiavi da far tirare al giocatore] }
export function passoEffetti(t, prima, ora, kPrima, kOra, pg) {
  const d = Object.assign({}, (t.ef || {}).d), out = { d, tolte: [], fatti: [], tsMostro: [], tsPg: [] };
  const nome = t.name || 'La creatura';
  Object.keys(d).forEach(key => {
    const v = Object.assign({}, d[key]), lab = v.c ? (INFO[v.c] || {}).n || v.c : v.da || key;
    let fine = false;
    if (v.fino) fine = (v.fino === 'f' && prima.includes(v.di) && v.k !== kPrima) || (v.fino === 'i' && ora.includes(v.di) && v.k !== kOra);
    else if (v.r && !v.ts) { if (ora.includes(t.id) && v.k !== kOra) { v.r -= 1; if (v.r <= 0) fine = true; else d[key] = v; } }
    else if (v.ts) {
      // TS ripetuto con un limite («dopo 1 minuto lo supera automaticamente»): i round contano a ogni suo turno
      if (v.r && ora.includes(t.id) && v.k !== kOra) { v.r -= 1; d[key] = v; if (v.r <= 0) fine = true; }
    }
    if (!fine && v.ts && !v.fino) {
      const tocca = (v.q === 'f' && prima.includes(t.id)) || (v.q === 'i' && ora.includes(t.id));
      if (tocca) { if (pg) { v.att = kOra || 1; d[key] = v; out.tsPg.push(key); } else out.tsMostro.push(key); }
    }
    if (fine) {
      delete d[key];
      if (v.c) out.tolte.push(v.c);
      out.fatti.push(nome + ': ' + (v.c ? 'non è più ' + lab : lab + ' finito') + (v.ca ? ' (CA −' + v.ca + ')' : ''));
    }
  });
  return out;
}
// bonus alla CA dagli effetti in corso (Scudo…)
export const caEffetti = t => Object.values(((t || {}).ef || {}).d || {}).reduce((s, v) => s + (Number(v && v.ca) || 0), 0);
// da un testo (incantesimo, privilegio, azione di un mostro) a come finisce la condizione
export function fineDaTesto(tx) {
  const s = String(tx || '').toLowerCase();
  const t = s.replace(/\s+/g, ' ');
  if (/ripete(re)? il tiro salvezza alla fine di (ciascuno dei|ogni) suoi? turn|alla fine di (ognuno dei suoi turni|ogni suo turno)[^.]*ripete(re)? il tiro salvezza|tiro salvezza [^.]{0,30}alla fine di ogni suo turno/.test(t)) return 'ts';
  if (/fino all'inizio del tuo prossimo turno/.test(t)) return 'is';
  if (/fino alla fine del tuo prossimo turno/.test(t)) return 'fs';
  if (/fino alla fine del suo prossimo turno/.test(t)) return 'ft';
  if (/per 1 minuto|durata: 1 minuto/.test(t)) return 'm1';
  return '';
}

// durata di un incantesimo in round («1 round», «Concentrazione, fino a 1 minuto», «10 minuti», «1 ora»); 0 = istantaneo,
// più di un'ora o fino a che non viene dissolto (non si conta)
export function roundDurata(dur) {
  const d = String(dur || '').toLowerCase().replace(',', '.'), n = parseFloat((d.match(/(\d+(?:\.\d+)?)/) || [])[1]) || 1;
  if (/round/.test(d)) return Math.round(n);
  if (/minut/.test(d)) return Math.round(n * 10);
  if (/\bor[ae]\b/.test(d) && n <= 1) return 600;
  return 0;
}
// la chiave dell'incantesimo in corso sulla pedina di chi l'ha lanciato (ef.d): «inc» + nome ripulito
export const chiaveInc = n => ('inc' + String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '')).slice(0, 30);
