// Mattoncini: privilegi, talenti e incantesimi che l'app PROPONE nel momento giusto, senza applicarli da sola.
// Ogni proposta dice cosa costa (una carica, uno slot, l'azione bonus) e cosa fa (danni extra, un tiro salvezza con la
// CD, la condizione per chi lo fallisce). Se il giocatore conferma, al Master arriva la stessa carta degli incantesimi
// ad area (raccolta «aree», barramaster.js): lui tira, decide e applica.
// Le proposte vengono da tre fonti:
//  - privilegi dell'SRD che l'app conosce (SRD qui sotto);
//  - incantesimi preparati che «si lanciano subito dopo aver colpito» (le punizioni);
//  - privilegi e talenti scritti a mano, con i mattoncini scelti nella scheda (campo mt del privilegio).
// Momenti: «colpo» = un tuo attacco è andato a segno; «zero» = scendi a 0 PF; «uno» = fai 1 naturale con un d20;
// «turno» = inizia il tuo turno; «attaccato» = un attacco contro di te aspetta il Master (Scudo, Schivata prodigiosa,
// Devia attacchi: la reazione arriva sulla carta del Master); «ferito» = un attacco ti ha colpito (Intimorire infernale,
// Ritorsione: verso chi ti ha colpito). Le proposte non bloccano il gioco.
// Al Master va solo ciò che tocca un'altra creatura (colpo); gli altri momenti agiscono sul tuo personaggio.
import * as R from './regole.js';
import { CONDS, fineDaTesto } from './condregole.js';

export const MOMENTI = [['', 'No: solo nella barra (o passivo)'], ['colpo', 'Dopo un tuo colpo a segno'], ['zero', 'Quando scendi a 0 PF'],
  ['uno', 'Quando fai 1 naturale col d20'], ['turno', 'All\'inizio del tuo turno'], ['attaccato', 'Quando ti attaccano (prima dell\'esito)'],
  ['ferito', 'Quando un attacco ti ha colpito'], ['iniziativa', 'Quando tiri l\'iniziativa'], ['prova', 'Dopo una tua prova (se è fallita)']];
export const TITOLO = { colpo: 'Hai colpito <b></b>{c}: puoi usare', zero: 'Sei sceso a 0 PF: puoi usare', uno: 'Hai fatto 1 col d20 ({l}): puoi usare', turno: 'Inizia il tuo turno: ricorda',
  attaccato: '<b></b> ti attacca{c}: puoi reagire', iniziativa: 'Inizia il combattimento: puoi recuperare', ferito: '<b></b> ti ha colpito: puoi reagire', prova: 'Tiro di {l}: se è fallito puoi usare', lancio: 'Hai lanciato {l}: puoi aggiungere' };
// momenti in cui la proposta va al Master su un'altra creatura (carta delle aree): il bersaglio colpito o chi ti ha colpito
export const VERSO_ALTRI = { colpo: 1, ferito: 1 };
export const TIPI = ['acido', 'contundenti', 'freddo', 'forza', 'fulmine', 'fuoco', 'necrotici', 'perforanti', 'psichici', 'radiosi', 'taglienti', 'tuono', 'veleno'];
export const CONDIZIONI = CONDS.filter(c => c[0] !== 'indebolimento').map(c => [c[0], c[1]]);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const cdDi = (s, ab) => 8 + R.prof(s) + R.mod(s, ab);

// privilegi dell'SRD 5.2.1 che si propongono dopo un colpo (s = scheda). Le scelte della sottoclasse o del livello
// (Colpo divino o Incantesimi potenti…) l'app non le conosce: la proposta lo dice nel nome
const SRD = {
  'Colpo stordente': s => ({ q: 'colpo', turno: true, mischia: true, costo: 'Punti focus', ts: 'cos', cd: cdDi(s, 'sag'), cond: 'stordito', fine: 'is',
    ok: 'Se supera: velocità dimezzata e il prossimo attacco contro di lui ha vantaggio, fino all\'inizio del tuo prossimo turno.',
    sotto: 'TS Costituzione CD ' + cdDi(s, 'sag') + ' o Stordito fino al tuo prossimo turno' }),
  'Colpi benedetti': s => ({ q: 'colpo', turno: true, dadi: (R.ha(s, 'Colpi benedetti migliorati') ? '2d8' : '1d8'), tipo: 'radiosi', nome: 'Colpo divino', sotto: 'se hai scelto Colpo divino · radiosi o necrotici' }),
  'Furia elementale': s => ({ q: 'colpo', turno: true, dadi: (R.ha(s, 'Furia elementale migliorata') ? '2d8' : '1d8'), tipo: 'fuoco', nome: 'Colpo primordiale', sotto: 'se hai scelto Colpo primordiale · freddo, fuoco, fulmine o tuono' }),
  'Preda del cacciatore': () => ({ q: 'colpo', turno: true, dadi: '1d8', tipo: '', nome: 'Colosso', sotto: 'se hai scelto Colosso · il bersaglio non ha tutti i PF' }),
  // a 0 PF: orco (una volta per riposo lungo, carica automatica) e barbaro in Ira (TS Costituzione, la CD sale di 5 a ogni uso)
  'Resistenza implacabile': () => ({ q: 'zero', pf: '1', costo: 'Resistenza implacabile', sotto: 'resti a 1 PF invece di 0' }),
  'Ira implacabile': s => ({ q: 'zero', ira: true, tsMio: 'cos', cdMio: 10, pf: String(2 * R.classLevel(s, 'Barbaro')), sotto: 'TS Costituzione: se lo superi resti a ' + 2 * R.classLevel(s, 'Barbaro') + ' PF' }),
  // halfling: ritira l'1 di un tiro col d20 (prova, attacco o TS)
  'Fortuna': () => ({ q: 'uno', sotto: 'ritira il d20 e tieni il nuovo risultato' }),
  // reazioni quando ti attaccano: la nota arriva sulla carta del Master, che decide
  'Schivata prodigiosa': () => ({ q: 'attaccato', uso: 're', meta: true, sotto: 'se ti colpisce, dimezzi i danni · reazione' }),
  'Devia attacchi': s => { const f = '1d10+' + (R.mod(s, 'des') + R.classLevel(s, 'Monaco')), tutti = R.OPZ.monaco === false || R.ha(s, 'Deviare energia'); return { q: 'attaccato', uso: 're', rid: f, tipi: tutti ? '' : 'contundenti,perforanti,taglienti', sotto: 'se ti colpisce, riduci i danni di ' + f + ' · reazione' + (tutti && R.ha(s, 'Deviare energia') ? ' (Deviare energia: ogni tipo di danno)' : '') }; },
  // quando tiri l'iniziativa: recuperi (ricN = la carica, ricFino = fino a quanti usi; 0 = tutti)
  'Metabolismo straordinario': s => ({ q: 'iniziativa', costo: 'Metabolismo straordinario', ricN: 'Punti focus', dadi: '1d' + (R.artiMarziali(s) || 6) + '+' + R.classLevel(s, 'Monaco'), sotto: 'recuperi tutti i punti focus e 1d' + (R.artiMarziali(s) || 6) + '+' + R.classLevel(s, 'Monaco') + ' PF · una volta per riposo lungo' }),
  'Ira persistente': () => ({ q: 'iniziativa', costo: 'Ira persistente', ricN: 'Ira', sotto: 'recuperi tutti gli usi dell\'Ira · una volta per riposo lungo' }),
  'Ispirazione superiore': () => ({ q: 'iniziativa', ricN: 'Ispirazione bardica', ricFino: 2, sotto: 'risali a 2 usi di Ispirazione bardica' }),
  'Concentrazione perfetta': () => ({ q: 'iniziativa', ricN: 'Punti focus', ricFino: 4, sotto: 'se ne hai 3 o meno, risali a 4 punti focus' }),
  // guerriero 2: dopo una prova fallita, +1d10 spendendo un uso di Recuperare energie (se fallisce ancora, l'uso torna)
  // ladro 20: un tiro con d20 fallito diventa 20 (una volta per riposo); dopo una prova o un attacco mancato
  'Colpo di fortuna': () => ({ q: 'prova', costo: 'Colpo di fortuna', venti: true, sotto: 'il d20 diventa 20' }),
  'Mente tattica': () => ({ q: 'prova', costo: 'Recuperare energie', dadi: '1d10', agg: true, sotto: '+1d10 alla prova; se fallisce ancora l\'uso torna' }),
  'Ritorsione': () => ({ q: 'ferito', uso: 're', sotto: 'attacco in mischia contro chi ti ha colpito · reazione (tiralo dalla barra)' }),
};
// il preset dell'SRD di un privilegio (null se non ce n'è uno)
export const presetSrd = (s, f) => { const p = SRD[String((f && f.n) || '').trim()]; return p ? p(s) : null; };
// i mattoncini di un privilegio: quelli scritti nella scheda vincono sul preset dell'SRD
export function mattDi(s, f) {
  const pre = presetSrd(s, f);
  if (!(f && f.mt && f.mt.q !== undefined)) return pre;
  if (!f.mt.q) return null;
  // privilegio dell'SRD già impostato: il preset resta la base (TS dell'Ira implacabile, PF dal livello…), i campi
  // scritti nella scheda la cambiano (quelli vuoti no)
  const base = f.mt.srd && pre ? Object.assign({}, pre) : {}; delete base.sotto;
  Object.keys(f.mt).forEach(k => { const v = f.mt[k]; if (v !== '' && v !== undefined && v !== null) base[k] = v; });
  return Object.assign(base, { costo: f.costo || base.costo || '', uso: f.uso || base.uso || '' });
}
// riga di riassunto (scheda e proposta)
export function riassunto(s, m) {
  if (!m) return '';
  const p = [];
  if (m.q === 'uno') p.push('ritira il d20');
  if (m.dadi && !VERSO_ALTRI[m.q] && m.q) p.push('recuperi ' + m.dadi + ' PF');
  else if (m.dadi) p.push('+' + m.dadi + (m.tipo ? ' ' + m.tipo : ''));
  if (m.pf) p.push('resti a ' + m.pf + ' PF');
  if (m.ricN) p.push('recuperi ' + (m.ricFino ? 'fino a ' + m.ricFino + ' ' : 'tutti gli usi di ') + m.ricN);
  if (m.meta && m.q === 'attaccato') p.push('danni a metà');
  if (m.rid) p.push('danni −' + m.rid);
  if (m.caB) p.push('+' + m.caB + ' CA');
  if (m.ts && VERSO_ALTRI[m.q]) p.push('TS ' + (R.ABIL_NAME[m.ts] || m.ts) + ' CD ' + cdFissa(s, m));
  if (m.ok && m.q === 'turno') p.push(m.ok);
  if (m.cond) p.push('se fallisce: ' + ((CONDS.find(c => c[0] === m.cond) || [])[1] || m.cond));
  if (m.turno) p.push('una volta per turno');
  if (m.mischia) p.push('solo in mischia');
  if (m.ira) p.push('solo in Ira');
  return p.join(' · ');
}
// CD: un numero scritto, oppure 8 + competenza + la caratteristica scelta
export const cdFissa = (s, m) => (m.cd !== undefined && m.cd !== '' && !isNaN(Number(m.cd)) ? num(m.cd) : cdDi(s, m.cdAb || 'sag'));

// carica con quel nome (Punti focus…)
const carica = (s, n) => n ? (s.res || []).find(r => String(r.n || '').trim().toLowerCase() === String(n).trim().toLowerCase()) || null : null;
// le punizioni: incantesimi preparati che si lanciano subito dopo aver colpito
const PUNIZ = /^Si lancia subito dopo aver colpito/i;
// incantesimi di reazione per momento: Scudo quando ti colpiscono, Intimorire infernale quando subisci danni
const REAZ = { attaccato: /^Si lancia quando è colpito da un tiro per colpire/i, ferito: /^Si lancia quando subisce danni/i };
export const tipoTesto = d => { const m = String(d || '').toLowerCase().match(/danni (acido|contundenti|freddo|da forza|da fulmine|da fuoco|necrotici|perforanti|psichici|radiosi|taglienti|da tuono|da veleno)/); return m ? m[1].replace(/^da /, '') : ''; };

/* ---------- le proposte di un momento ----------
   ctx: { kind (tipo di colpo: arco, magia, fendente…), cri (critico), turno (chiave del turno), usati (Set di chiavi
   già usate in questo turno), opzSlot(sp) → [{ k, lv, label, left }], ecoLibera(k) → bool }
   → [{ key, n, sotto, opz: [{ k, label }] }] */
export function proposte(s, momento, ctx) {
  const out = [];
  if (!s) return out;
  const mischia = momento !== 'colpo' || !['arco', 'magia'].includes(ctx.kind);
  (s.featList || []).forEach((f, i) => {
    const m = mattDi(s, f); if (!m || m.q !== momento) return;
    const key = 'f' + i + ':' + f.n;
    if (m.turno && ctx.usati.has(key)) return;
    if (m.mischia && !mischia) return;
    if (m.ira && !R.attivo(s, 'ira')) return;
    if (m.tipi && ctx.tipo && !m.tipi.split(',').includes(String(ctx.tipo).toLowerCase())) return;   // Devia attacchi: non questo tipo di danno
    const r = carica(s, m.costo); if (m.costo && (!r || R.resLeft(s, r) <= 0)) return;
    // ricarica: solo se c'è qualcosa da recuperare
    if (m.ricN) { const rc = carica(s, m.ricN); if (!rc || R.resLeft(s, rc) >= (m.ricFino ? Math.min(num(m.ricFino), R.resMax(s, rc)) : R.resMax(s, rc))) return; }
    if (m.uso && m.uso !== 'gr' && !ctx.ecoLibera(m.uso)) return;
    const cdMio = m.tsMio ? m.cdMio + 5 * ((ctx.usiSess || {})[key] || 0) : 0;
    if (m.agg && (!R.OPZ.guerriero || ctx.attacco || ctx.ts)) return;      // Mente tattica: solo per le prove
    if (m.venti && !R.OPZ.ladro) return;
    const opz = m.venti ? [{ k: 'usa', label: 'Diventa 20' }] : m.agg ? [{ k: 'usa', label: '+' + m.dadi }] : momento === 'uno' ? [{ k: 'ritira', label: 'Ritira' }] : m.tsMio ? [{ k: 'ts', label: 'Tira il TS' }] : momento === 'turno' && !m.dadi && !r ? [{ k: 'ok', label: 'Ok' }] : [{ k: 'usa', label: 'Usa' }];
    out.push({ key, i, n: m.nome || f.n, cdMio, sotto: (m.tsMio ? 'CD ' + cdMio + ' · ' : '') + (m.sotto || riassunto(s, m)) + (r ? ' · costa 1 di ' + r.n + ' (ne restano ' + R.resLeft(s, r) + ')' : ''), opz });
  });
  if (REAZ[momento] && ctx.ecoLibera('re')) {
    (s.spell && s.spell.list || []).forEach((sp, i) => {
      if (!num(sp.lv) || !REAZ[momento].test(String(sp.d || '')) || !(sp.prep || R.ha(s, sp.n))) return;
      const opz = ctx.opzSlot(sp).filter(o => o.left > 0).slice(0, 4).map(o => ({ k: o.k, label: o.label.replace('Slot ', '') }));
      const ca = String(sp.d || '').match(/\+(\d+) alla CA/i);
      if (opz.length) out.push({ key: 's' + i + ':' + sp.n, sp: i, reaz: true, n: sp.n, caB: ca ? Number(ca[1]) : 0, sotto: (ca ? '+' + ca[1] + ' alla CA fino al tuo prossimo turno' : sp.f ? sp.f + ' ' + tipoTesto(sp.d) + (sp.kind === 'save' ? ', TS ' + (R.ABIL_NAME[sp.sab] || '') : '') : '') + ' · reazione', opz });
    });
  }
  if (momento === 'colpo' && mischia && ctx.ecoLibera('bo')) {
    (s.spell && s.spell.list || []).forEach((sp, i) => {
      if (!num(sp.lv) || !PUNIZ.test(String(sp.d || '')) || !sp.prep) return;
      const opz = ctx.opzSlot(sp).filter(o => o.left > 0).slice(0, 4).map(o => ({ k: o.k, label: o.label.replace('Slot ', '') }));
      if (opz.length) out.push({ key: 's' + i + ':' + sp.n, sp: i, n: sp.n, sotto: '+' + sp.f + ' ' + tipoTesto(sp.d) + (sp.up ? ', +' + sp.up + ' per livello in più' : '') + ' · azione bonus', opz });
    });
  }
  return out;
}

// cosa mandare al Master per una proposta scelta (documento della raccolta «aree», senza by/da/ts/stato).
// formula(sp, lv) = danni dell'incantesimo allo slot scelto (incantesimi.js)
export function effetto(s, p, k, ctx, formula) {
  const raddoppia = f => String(f || '').replace(/(\d*)d(\d+)/g, (x, n, d) => (2 * (Number(n) || 1)) + 'd' + d);
  if (p.sp !== undefined) {
    const sp = s.spell.list[p.sp], o = ctx.opzSlot(sp).find(x => x.k === k), lv = o ? o.lv : num(sp.lv);
    let f = formula(sp, lv); if (ctx.cri) f = raddoppia(f);
    const tipo = tipoTesto(sp.d), resto = String(sp.d || '').split('\n').slice(1).join(' ');
    return { nome: sp.n, ab: sp.kind === 'save' ? sp.sab : '', abN: sp.kind === 'save' ? R.ABIL_NAME[sp.sab] || '' : '', cd: sp.kind === 'save' ? R.spellDC(s) : 0,
      dmg: f, tipo, meta: false, effetto: resto.slice(0, 240) };
  }
  const f = s.featList[p.i], m = mattDi(s, f);
  let dmg = VERSO_ALTRI[m.q] ? m.dadi || '' : ''; if (dmg && ctx.cri) dmg = raddoppia(dmg);
  return { nome: (m.nome || f.n).slice(0, 60), ab: m.ts || '', abN: m.ts ? R.ABIL_NAME[m.ts] || '' : '', cd: m.ts ? cdFissa(s, m) : 0,
    dmg: dmg.slice(0, 40), tipo: m.tipo || '', meta: false, effetto: String(m.ok || '').slice(0, 240), cond: m.cond || '',
    // come finisce la condizione (effettiatempo.js): scritto nel privilegio o letto dal suo testo
    ...(m.cond && (m.fine || fineDaTesto(m.ok)) ? { fine: m.fine || fineDaTesto(m.ok) } : {}) };
}
// costo da spendere per la proposta: { carica, slot (k di opzSlot), eco }
export function costo(s, p, k) {
  if (p.sp !== undefined) return { slot: k, eco: p.reaz ? 're' : 'bo' };
  const m = mattDi(s, s.featList[p.i]);
  return { carica: carica(s, m.costo), eco: m.uso && m.uso !== 'gr' ? m.uso : '' };
}

// i mattoncini di una proposta che agisce sul tuo personaggio (zero, uno, turno)
export const mattProposta = (s, p) => p.i !== undefined ? mattDi(s, s.featList[p.i]) : null;
// la carica da ricaricare di un privilegio (iniziativa)
export const caricaDi = carica;
