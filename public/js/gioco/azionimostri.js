// Lettura delle azioni del bestiario (schede SRD 5.2 in italiano) per la barra del Master (barramaster.js):
// da ogni voce («az», «bo», «re», «le») ricava che cosa è e come si usa, senza toccare i dati.
//   att   «Tiro per Colpire in Mischia: +7, portata 3 m. Colpito: 11 (2d6 + 4) danni taglienti.»
//         → bonus, danni, tipo, mischia / distanza, portata (m), gittata [normale, lunga] (m)
//   ts    «Tiro Salvezza su Destrezza: CD 21, ogni creatura in un Cono di 18 m. Fallimento: 66 (12d10) danni da
//          fuoco. Successo: Metà dei danni.» → caratteristica, CD, danni e tipo, metà se riesce, una o più creature
//   multi «Il troll effettua tre attacchi con Squarciare.» / «… un attacco con Morso e due attacchi con Artiglio.» /
//         «… effettua due attacchi, usando Graffio o Arco Lungo in qualsiasi combinazione.» → i passi, ognuno con
//         le azioni tra cui scegliere
//   salto «Il mezzo-drago salta fino a 9 m spendendo 3 m di movimento.» → distanza del salto e metri che costa
//   inc   «Incantesimi»: CD, bonus per colpire e gli incantesimi con gli usi al giorno (blocco 11)
//   altro tutto il resto (si legge e si segna l'azione)
// Più, dal nome: «(Ricarica 5–6)» → si ricarica col d6 da 5 in su; «(3/Giorno)» → usi al giorno;
// «(Si ricarica dopo un Riposo Breve o Lungo)» → una volta, poi al riposo.
// Nessuna dipendenza: si prova anche fuori dal browser (tests/unita).

const NUM = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8 };
const numero = s => NUM[String(s).toLowerCase()] || Number(s) || 0;
const metri = s => parseFloat(String(s).replace(',', '.')) || 0;
const dadi = s => String(s || '').replace(/\s+/g, '').replace(/−/g, '-');
export const ABIL = { forza: 'for', destrezza: 'des', costituzione: 'cos', intelligenza: 'int', saggezza: 'sag', carisma: 'car' };
export const pulito = n => String(n || '').replace(/\s*\(.*\)\s*$/, '').trim();

// le condizioni nel testo di un'azione (chiave di condregole.js dalle prime 7 lettere del nome)
const COND_RE = /\b(Accecat[oa]|Affascinat[oa]|Afferrat[oa]|Assordat[oa]|Avvelenat[oa]|Incapacitat[oa]|Paralizzat[oa]|Pietrificat[oa]|Privo di sensi|Prono|Prona|Spaventat[oa]|Stordit[oa]|Trattenut[oa])\b/i;
const COND_DI = { accecat: 'accecato', affasci: 'affascinato', afferra: 'afferrato', assorda: 'assordato', avvelen: 'avvelenato', incapac: 'incapacitato', paraliz: 'paralizzato',
  pietrif: 'pietrificato', 'privo d': 'privo', prono: 'prono', prona: 'prono', spavent: 'spaventato', stordit: 'stordito', trattenut: 'trattenuto', tratten: 'trattenuto' };
// come finisce la condizione di un'azione di una creatura (voci di effettiatempo.js): TS ripetuto, fine del turno
// successivo del bersaglio, 1 minuto; '' se il testo non lo dice (resta finché qualcuno non la toglie)
export function fineMostro(d) {
  const t = String(d || '').toLowerCase().replace(/\s+/g, ' ');
  if (/ripete il tiro salvezza alla fine di (ogni|ciascuno dei) suo?i? turn|alla fine di ogni suo turno,? (?:il bersaglio )?ripete il tiro salvezza/.test(t)) return 'ts';
  // «fino all'inizio / alla fine del turno successivo del fantasma»: il turno di chi l'ha dato
  if (/fino all'inizio del turno successivo d(?:el|ella|ello|ell'|ei|egli)/.test(t)) return 'is';
  if (/fino alla fine del turno successivo d(?:el|ella|ello|ell'|ei|egli)/.test(t)) return 'fs';
  if (/fino alla fine del suo (?:prossimo turno|turno successivo|turno)/.test(t)) return 'ft';
  if (/per 1 minuto|dopo 1 minuto/.test(t)) return 'm1';
  return '';
}
export function analizza(e, sez) {
  const n = String(e.n || ''), d = String(e.d || '');
  const o = { n: pulito(n), nome: n, d, sez, eco: { az: 'az', bo: 'bo', re: 're' }[sez] || '' };
  const ric = n.match(/Ricarica (\d)(?:\s*[–-]\s*6)?/i); if (ric) o.ric = Number(ric[1]);
  if (/si ricarica dopo un riposo/i.test(n)) o.riposo = true;
  const g = n.match(/(\d+)\/Giorno/i); if (g) o.giorno = Number(g[1]);
  // attacco
  const b = d.match(/Tiro per Colpire( in Mischia)?( o a Distanza| a Distanza)?[^:]*:\s*([+−-]\s*\d+)/i);
  if (b) {
    const mischia = !!b[1] || !/a Distanza/i.test(b[0]), distanza = /a Distanza/i.test(b[0]);
    const por = d.match(/portata ([\d,]+) m/i), git = d.match(/gittata ([\d,]+)\/([\d,]+) m/i);
    const dm = d.match(/\d+ \((\d+d\d+(?:\s*[+−-]\s*\d+)?)\)\s*danni (?:da )?(\w+)/i) || d.match(/Colpito:\s*(\d+)\s*danni (?:da )?(\w+)/i);
    o.tipo = 'att';
    o.att = { arma: o.n.slice(0, 40), bon: Number(dadi(b[3])), dmg: dm ? dadi(dm[1]) : '', tipo: dm ? dm[2].toLowerCase() : '',
      mischia, distanza, portata: por ? metri(por[1]) : (mischia ? 1.5 : 0), gitt: git ? [metri(git[1]), metri(git[2])] : null };
    return o;
  }
  // «Incantesimi»: «… (CD del tiro salvezza degli incantesimi 17, +9 per colpire con gli attacchi con incantesimo):
  //  A volontà: Freccia Acida, Paura / 1/Giorno ciascuno: Parlare con i Morti» → CD, bonus per colpire (senza: CD − 8)
  //  e gli incantesimi, ognuno con gli usi al giorno (0 = a volontà)
  const ci = /^Incantesimi/i.test(n) && d.match(/CD del tiro salvezza degli incantesimi (\d+)/i);
  if (ci) {
    const bi = d.match(/([+−-]\s*\d+) per colpire con gli attacchi con incantesimo/i), spells = [];
    d.split(/\n/).forEach(r => {
      const m = r.match(/^\s*(?:A volontà|(\d+)\/Giorno(?: ciascuno)?)\s*:\s*(.+)$/i); if (!m) return;
      m[2].split(/\s*,\s*(?![^()]*\))/).forEach(x => { const nome = x.trim().replace(/\.$/, ''); if (nome) spells.push({ n: nome, base: pulito(nome), giorno: m[1] ? Number(m[1]) : 0 }); });
    });
    o.tipo = 'inc'; o.inc = { cd: Number(ci[1]), bon: bi ? Number(dadi(bi[1])) : Number(ci[1]) - 8, spells };
    return o;
  }
  // tiro salvezza
  const t = d.match(/Tiro Salvezza su (Forza|Destrezza|Costituzione|Intelligenza|Saggezza|Carisma)(?: o (Forza|Destrezza|Costituzione|Intelligenza|Saggezza|Carisma))?:\s*CD (\d+)/i);
  if (t) {
    const fall = (d.match(/Fallimento:\s*([^]*?)(?:Successo:|Fallimento o Successo:|$)/i) || [])[1] || '';
    const dm = fall.match(/\d+ \((\d+d\d+(?:\s*[+−-]\s*\d+)?)\)\s*danni (?:da )?(\w+)/i);
    const chi = (d.slice(t.index + t[0].length).match(/^,?\s*([^.]*?)\.\s*(?:Fallimento|$)/i) || [])[1] || '';
    o.tipo = 'ts';
    // la condizione a chi fallisce («subisce la condizione Spaventato», «ha la condizione Prono»…) e come finisce
    const cm = fall.match(COND_RE), cond = cm ? COND_DI[cm[1].toLowerCase().slice(0, 7)] || '' : '';
    o.ts = { ab: ABIL[t[1].toLowerCase()], abN: t[1], ab2: t[2] ? ABIL[t[2].toLowerCase()] : '', cd: Number(t[3]), dmg: dm ? dadi(dm[1]) : '', tipo: dm ? dm[2].toLowerCase() : '',
      meta: /Successo:\s*Met[àa] dei danni/i.test(d), una: /^\s*una creatura/i.test(chi), area: chi.trim(), forma: forma(chi),
      cond, fine: cond ? fineMostro(d) : '', r10: !!cond && fineMostro(d) === 'ts' && /dopo 1 minuto|per 1 minuto/i.test(d),
      effetto: fall.replace(/\d+ \(\d+d\d+(?:\s*[+−-]\s*\d+)?\)\s*danni (?:da )?\w+,?\s*(e\s*)?/i, '').trim().slice(0, 220) };
    return o;
  }
  if (/^Multiattacco/i.test(n)) { o.tipo = 'multi'; o.testo = d; return o; }
  // «Balzo»: «salta fino a 9 m spendendo 3 m di movimento» → si sceglie dove atterra (salta sopra oggetti e creature)
  const sa = d.match(/salta fino a ([\d,]+) m spendendo ([\d,]+) m di movimento/i);
  if (sa) { o.tipo = 'salto'; o.salto = { m: metri(sa[1]), costo: metri(sa[2]) }; return o; }
  o.tipo = 'altro';
  return o;
}

// la figura di un'azione ad area, per mirarla sulla mappa (disegni.js: cono, linea, sfera, cilindro, cubo, emanazione)
//   «in un Cono di 18 m» · «in una Linea lunga 27 m e larga 1,5 m» · «in una Sfera con raggio di 6 m centrata su un punto
//   entro 36 m» · «in un Cilindro con raggio di 3 m … entro 150 m» · «in un Cubo di 3 m» · «in un'Emanazione di 3 m»
// → { shape, size (m), w (linea), gitt (m: fin dove si può mettere il centro) } o null (una creatura: si sceglie e basta)
export function forma(chi) {
  const c = String(chi || ''), n = re => { const m = c.match(re); return m ? metri(m[1]) : 0; };
  const entro = n(/(?:centrat\w+ su|parte da) un punto entro ([\d,]+) m/i);
  if (/\bCono\b/i.test(c)) return { shape: 'cono', size: n(/Cono di ([\d,]+) m/i) || 4.5 };
  if (/\bLinea\b/i.test(c)) return { shape: 'linea', size: n(/lunga ([\d,]+) m/i) || 9, w: n(/larga ([\d,]+) m/i) || 1.5 };
  if (/\bSfera\b/i.test(c)) return { shape: 'sfera', size: n(/raggio di ([\d,]+) m/i) || 3, gitt: entro };
  if (/\bCilindro\b/i.test(c)) return { shape: 'cilindro', size: n(/raggio di ([\d,]+) m/i) || 3, gitt: entro };
  if (/\bCubo\b/i.test(c)) return { shape: 'cubo', size: n(/Cubo di ([\d,]+) m/i) || 3 };
  if (/Emanazione/i.test(c)) return { shape: 'emanazione', size: n(/Emanazione di ([\d,]+) m/i) || 3 };
  return null;
}
// I passi di un multiattacco, con i nomi delle azioni della creatura: [{ scelte: [indice, …] }, …] (indici in «azioni»,
// la lista analizzata della creatura); null se il testo non si capisce. Le sostituzioni («Può sostituire un attacco
// con …») diventano una scelta in più in ogni passo.
export function passiMulti(testo, azioni) {
  const d = String(testo || '');
  const trova = nome => {
    const k = pulito(nome).toLowerCase().replace(/^(?:(?:un|uno|una|il|la|lo)\s+|l')/, '');   // l'articolo davanti, non «la» di «Lancia»
    let i = azioni.findIndex(a => a.n.toLowerCase() === k);
    if (i < 0) i = azioni.findIndex(a => a.n.toLowerCase().startsWith(k) || k.startsWith(a.n.toLowerCase()));
    return i;
  };
  // la prima frase, senza le alternative («…, oppure tre attacchi con …»: si propone la prima) e le condizioni finali
  const prima = d.split(/\.(?:\s|$)/)[0].split(/,?\s+oppure\s+/i)[0].replace(/,\s*se disponibil[ei]\s*$/i, '').trim();
  let passi = [];
  // «effettua due attacchi, usando A o B in qualsiasi combinazione»
  let m = prima.match(/effettua (?:un attacco con ([^,]+?) e altri )?(\w+) attacchi,? usando (.+?) in qualsiasi combinazione/i);
  if (m) {
    const sc = m[3].split(/\s*(?:,|\bo\b|\be\b)\s*/i).map(trova).filter(i => i >= 0);
    if (!sc.length) return null;
    if (m[1]) { const i = trova(m[1]); if (i < 0) return null; passi.push({ scelte: [i] }); }
    passi = passi.concat(Array.from({ length: numero(m[2]) }, () => ({ scelte: sc.slice() })));
  } else {
    // «effettua tre attacchi con Squarciare» / «un attacco con A, un attacco con B e due attacchi con C» / «… e usa Stritolare»
    const corpo = (prima.match(/effettua (.+)$/i) || [])[1]; if (!corpo) return null;
    const pezzi = corpo.split(/\s*,\s*|\s+e\s+(?=(?:un|uno|una|due|tre|quattro|cinque|sei|\d+)\s+attacc|usa\s)/i);
    for (const p of pezzi) {
      const a = p.match(/^(\w+) attacch?[io]? con (.+)$/i), u = p.match(/^usa (?:(\w+) volte )?(.+)$/i);
      if (a) { const i = trova(a[2]); if (i < 0) return null; for (let k = 0; k < numero(a[1]); k++) passi.push({ scelte: [i] }); }
      else if (u) {                                    // «usa Stritolare» / «usa due volte Antenne» / «usa A o B»
        const sc = u[2].split(/\s*(?:,|\bo\b)\s*/i).map(trova).filter(i => i >= 0); if (!sc.length) return null;
        for (let k = 0; k < (u[1] ? numero(u[1]) || 1 : 1); k++) passi.push({ scelte: sc.slice() });
      } else return null;
    }
  }
  if (!passi.length || passi.length > 8) return null;
  // sostituzioni: «Può sostituire un attacco con un attacco con Morso» / «… con un uso di Stritolare»
  const s = d.match(/[Pp]uò sostituire (?:un|uno|una|\w+) attacc\w* con (?:un attacco con |un uso di |l'uso di )?([^.,]+?)(?:\s*\(|\.|,|$)/);
  if (s) { const i = trova(s[1]); if (i >= 0) passi.forEach(p => { if (!p.scelte.includes(i)) p.scelte.push(i); }); }
  return passi;
}

// la creatura: tutte le sue azioni analizzate (i tratti no), più i bonus ai tiri salvezza e la velocità
export function azioniDi(m) {
  const out = [];
  [['az'], ['bo'], ['re'], ['le']].forEach(([k]) => (m[k] || []).forEach(e => out.push(analizza(e, k))));
  out.forEach(a => { if (a.tipo === 'multi') a.passi = passiMulti(a.testo, out); });
  return out;
}
// bonus al tiro salvezza di una creatura del bestiario: quello scritto («Tiri salvezza Des +5»), altrimenti il modificatore
export function tsMostro(m, ab) {
  const nomi = { for: 'For', des: 'Des', cos: 'Cos', int: 'Int', sag: 'Sag', car: 'Car' };
  const r = String(m.ts || '').match(new RegExp(nomi[ab] + '\\w*\\s*([+−-]\\s*\\d+)', 'i'));
  if (r) return Number(dadi(r[1]));
  const v = (m.ab || [])[['for', 'des', 'cos', 'int', 'sag', 'car'].indexOf(ab)] || 10;
  return Math.floor((v - 10) / 2);
}

// le velocità di una creatura: «1,5 m, volare 18 m (fluttuare)» → [{ k: 'camminare', m: 1.5 }, { k: 'volare', m: 18, fl: true }]
// (la prima senza nome è a piedi; poi volare, nuotare, scalare, scavare). Senza niente: 9 m a piedi.
export const MODI = { camminare: 'A piedi', volare: 'Volando', nuotare: 'Nuotando', scalare: 'Scalando', scavare: 'Scavando' };
export function velocita(m) {
  const out = [], v = String((m && m.v) || '');
  const re = /(?:(volare|nuotare|scalare|scavare)\s+)?(\d+(?:,\d+)?)\s*m(\s*\(fluttuare\))?/gi;
  let r;
  while ((r = re.exec(v))) {
    const k = (r[1] || 'camminare').toLowerCase(), n = parseFloat(r[2].replace(',', '.'));
    if (!out.some(o => o.k === k)) out.push(Object.assign({ k, m: n }, r[3] ? { fl: true } : {}));
  }
  return out.length ? out : [{ k: 'camminare', m: 9 }];
}

// la figura di un incantesimo del catalogo (data/incantesimi_it.json), dalla descrizione: «sfera del raggio di 6 metri
// centrata su un punto», «cono di 4,5 metri», «linea larga 1,5 metri e lunga 18 metri», «cubo di 6 metri», «cilindro del
// raggio di 1,5 metri», «emanazione di 9 metri» → come forma() (gitt: la gittata dell'incantesimo per sfera e cilindro)
export function formaIncantesimo(sp) {
  const d = String((sp && sp.d) || '').toLowerCase(), n = re => { const m = d.match(re); return m ? metri(m[1]) : 0; };
  const g = String((sp && sp.r) || '').match(/([\d,]+)\s*m(?:etri)?\b/), gitt = g ? metri(g[1]) : 0;
  const M = '([\\d,]+) metri';
  let r;
  if ((r = n(new RegExp('cono (?:di |lungo )?' + M)))) return { shape: 'cono', size: r };
  if (/\blinea\b/.test(d) && (r = n(new RegExp('lunga ' + M)))) return { shape: 'linea', size: r, w: n(new RegExp('larga ' + M)) || 1.5 };
  if ((r = n(new RegExp('sfera\\b[^.]{0,45}?raggio (?:di )?' + M)) || n(new RegExp('sfera di ' + M + ' di raggio')) || n(new RegExp('in un raggio di ' + M + ' centrat')))) return { shape: 'sfera', size: r, gitt };
  if ((r = n(new RegExp('cilindro\\b[^.]{0,45}?raggio (?:di )?' + M)))) return { shape: 'cilindro', size: r, gitt };
  // il cubo «originato dall'incantatore» parte da lui (come il cono); gli altri si mettono su un punto entro gittata
  if ((r = n(new RegExp('cub[oi] (?:con (?:spigolo|lato) |di lato |dal lato |del lato )?(?:di )?' + M)))) return { shape: 'cubo', size: r, gitt: /originato dall'incantatore|dall'incantatore/.test(d) ? 0 : gitt };
  if ((r = n(new RegExp('emanazione (?:di |del raggio di )?' + M)))) return { shape: 'emanazione', size: r };
  return null;
}

// Resistenza leggendaria (tratto): quante volte al giorno, «(3/Giorno, o 4/Giorno nella Tana)»; 0 se non ce l'ha
export function resLeggendaria(m, tana) {
  const tr = ((m && m.tr) || []).find(x => /^Resistenza Leggendaria/i.test(x.n || '')); if (!tr) return 0;
  const g = String(tr.n).match(/(\d+)\/Giorno(?:,\s*o\s*(\d+)\/Giorno nella Tana)?/i); if (!g) return 0;
  return tana && g[2] ? Number(g[2]) : Number(g[1]);
}
// la creatura ha una tana (usi in più nella tana)
export const haTana = m => !!m && /nella Tana/i.test(((m.tr || []).map(x => x.n + ' ' + x.d).join(' ')));
// reazioni che alzano la CA contro un attacco che la colpisce: Parata («aggiunge 2 alla sua CA contro quell'attacco»),
// Turbine di sabbia, Risposta; Magia protettiva = Scudo (+5). solo: 'mischia' se l'innesco è un attacco in mischia
export function reazioniCa(m) {
  return ((m && m.re) || []).map(e => {
    const d = String(e.d || ''), n = pulito(e.n), a = d.match(/aggiunge (\d+) alla sua CA contro (?:quell'|l')attacco/i);
    if (a) return { n, caB: Number(a[1]), solo: /tiro per colpire in mischia/i.test(d) ? 'mischia' : '' };
    if (/lancia Controincantesimo o Scudo/i.test(d)) return { n: n + ' (Scudo)', caB: 5, solo: '' };
    return null;
  }).filter(Boolean);
}
