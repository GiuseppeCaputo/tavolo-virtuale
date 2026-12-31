// Regole D&D 2024 (SRD 5.2) per la scheda del personaggio: solo calcoli, niente interfaccia.
// Tutte le funzioni ricevono la scheda (oggetto salvato in tables/{tid}/sheets/{pedina}).

// scheda vuota (al tavolo per una pedina, o nell'account per un personaggio nuovo)
export function blankSheet(name, owner) {
  return {
    v: 1, owner: owner || '', nome: name || '', specie: '', bg: '', all: '', size: 'Media', speed: '9 m',
    classes: [{ n: '', sub: '', lv: 1, hd: 8, used: 0 }],
    ab: { for: 10, des: 10, cos: 10, int: 10, sag: 10, car: 10 }, sv: {}, svx: {}, sk: {}, skx: {}, jack: false,
    ini: { alert: false, adv: false, x: 0 }, ac: { mode: 'manual', manual: 10, base: 11, maxDex: 2, shield: false, x: 0 },
    hp: { auto: true, extra: 0, manual: 10 }, insp: false, passX: 0, prof: { armi: '', arm: '', str: '', lin: '' },
    atk: [], spell: { ab: '', x: 0, slotAuto: true, slots: Array.from({ length: 9 }, () => ({ m: 0, u: 0 })), pact: { m: 0, lv: 0, u: 0 }, list: [] },
    res: [], resOff: [], inv: { items: [], coins: { mr: 0, ma: 0, me: 0, mo: 0, mp: 0 } }, featList: [], notes: '',
  };
}

export const ABIL = [['for', 'Forza', 'For'], ['des', 'Destrezza', 'Des'], ['cos', 'Costituzione', 'Cos'],
  ['int', 'Intelligenza', 'Int'], ['sag', 'Saggezza', 'Sag'], ['car', 'Carisma', 'Car']];
export const ABIL_NAME = Object.fromEntries(ABIL.map(a => [a[0], a[1]]));
// le 18 abilità e la caratteristica di ognuna
export const SKILLS = [['acrobazia', 'Acrobazia', 'des'], ['addestrare', 'Addestrare Animali', 'sag'], ['arcano', 'Arcano', 'int'],
  ['atletica', 'Atletica', 'for'], ['furtivita', 'Furtività', 'des'], ['indagare', 'Indagare', 'int'], ['inganno', 'Inganno', 'car'],
  ['intimidire', 'Intimidire', 'car'], ['intrattenere', 'Intrattenere', 'car'], ['intuizione', 'Intuizione', 'sag'],
  ['medicina', 'Medicina', 'sag'], ['natura', 'Natura', 'int'], ['percezione', 'Percezione', 'sag'], ['persuasione', 'Persuasione', 'car'],
  ['rapidita', 'Rapidità di Mano', 'des'], ['religione', 'Religione', 'int'], ['sopravvivenza', 'Sopravvivenza', 'sag'], ['storia', 'Storia', 'int']];
// le classi dell'SRD 5.2: dado vita, tiri salvezza del 1° livello, incantatore (full / half / pact) e caratteristica
export const CLASSES = {
  Barbaro: { hd: 12, sv: ['for', 'cos'] },
  Bardo: { hd: 8, sv: ['des', 'car'], cast: 'full', ab: 'car' },
  Chierico: { hd: 8, sv: ['sag', 'car'], cast: 'full', ab: 'sag' },
  Druido: { hd: 8, sv: ['int', 'sag'], cast: 'full', ab: 'sag' },
  Guerriero: { hd: 10, sv: ['for', 'cos'] },
  Ladro: { hd: 8, sv: ['des', 'int'] },
  Mago: { hd: 6, sv: ['int', 'sag'], cast: 'full', ab: 'int' },
  Monaco: { hd: 8, sv: ['for', 'des'] },
  Paladino: { hd: 10, sv: ['sag', 'car'], cast: 'half', ab: 'car' },
  Ranger: { hd: 10, sv: ['for', 'des'], cast: 'half', ab: 'sag' },
  Stregone: { hd: 6, sv: ['cos', 'car'], cast: 'full', ab: 'car' },
  Warlock: { hd: 8, sv: ['sag', 'car'], cast: 'pact', ab: 'car' },
};
// sottoclassi che lanciano incantesimi «a un terzo»
const THIRD = /cavaliere mistico|mistificatore arcano|eldritch knight|arcane trickster/i;
// la classe scritta a mano nella scheda: anche al femminile o in inglese («Maga», «Wizard», «chierica»)
const ALIAS = { barbara: 'Barbaro', barbarian: 'Barbaro', barda: 'Bardo', bard: 'Bardo', chierica: 'Chierico', cleric: 'Chierico', druida: 'Druido', druid: 'Druido',
  guerriera: 'Guerriero', fighter: 'Guerriero', ladra: 'Ladro', rogue: 'Ladro', maga: 'Mago', wizard: 'Mago', monaca: 'Monaco', monk: 'Monaco',
  paladina: 'Paladino', paladin: 'Paladino', stregona: 'Stregone', strega: 'Stregone', sorcerer: 'Stregone', warlock: 'Warlock', ranger: 'Ranger' };
export const classInfo = n => {
  const k = String(n || '').trim().toLowerCase();
  return CLASSES[Object.keys(CLASSES).find(c => c.toLowerCase() === k) || ALIAS[k]] || null;
};

const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
export const fmt = n => (n >= 0 ? '+' : '−') + Math.abs(n);           // +3 / −1
export const score = (s, a) => Math.max(1, Math.min(30, num((s.ab || {})[a] ?? 10) || 10));
export const mod = (s, a) => a ? Math.floor((score(s, a) - 10) / 2) : 0;

// livello totale (somma delle classi, 1–20) e bonus di competenza
export const classes = s => (Array.isArray(s.classes) ? s.classes : []).filter(c => c && num(c.lv) > 0);
export const level = s => Math.max(1, Math.min(20, classes(s).reduce((t, c) => t + num(c.lv), 0) || 1));
export const prof = s => 2 + Math.floor((level(s) - 1) / 4);

// tiri salvezza: modificatore + competenza + altri bonus
// competenza nei tiri salvezza: quella segnata nella scheda; se non ne è segnata nessuna, quella della prima classe
const svProfScheda = (s, a) => Object.values(s.sv || {}).some(Boolean) ? !!(s.sv || {})[a] : !!((classInfo((classes(s)[0] || {}).n) || {}).sv || []).includes(a);
// più privilegi che danno competenza: Mente sfuggente (ladro 15: Sag e Car), Esperto di sopravvivenza disciplinato (monaco 14: tutti)
export const svProf = (s, a) => svProfScheda(s, a) || (ha(s, 'Mente sfuggente') && (a === 'sag' || a === 'car')) || ha(s, 'Esperto di sopravvivenza disciplinato');
export const saveBonus = (s, a) => mod(s, a) + (svProf(s, a) ? prof(s) : 0) + num((s.svx || {})[a]) + auraProt(s);   // + Aura di protezione del paladino
// abilità: 1 = competenza, 2 = maestria (doppia); Factotum (bardo) = metà competenza per difetto
// alle prove di abilità senza competenza
export function skillBonus(s, k) {
  const sk = SKILLS.find(x => x[0] === k); if (!sk) return 0;
  const p = num((s.sk || {})[k]), pb = prof(s);
  return mod(s, sk[2]) + (p === 2 ? 2 * pb : p === 1 ? pb : s.jack || ha(s, 'Factotum') ? Math.floor(pb / 2) : 0) + num((s.skx || {})[k]);
}
// iniziativa (prova di Destrezza): Destrezza + competenza con il talento Allerta + altri bonus
export const initBonus = s => mod(s, 'des') + ((s.ini || {}).alert ? prof(s) : 0) + num((s.ini || {}).x);
// vantaggi che danno i privilegi (si riconoscono dal nome tra i privilegi della scheda): non vanno spuntati a mano
const haPriv = (s, re) => (s.featList || []).some(f => re.test(String(f.n || '')));
export const ha = (s, nome) => haPriv(s, new RegExp('^' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(:|$)', 'i'));
/* ---------- automazioni dei privilegi dell'SRD ----------
   Gli effetti si riconoscono dal nome dei privilegi nella scheda (featList) e dagli stati attivi (s.attivi):
   ira, irruento (Attacco irruento, fino al tuo prossimo turno), stregInn (Stregoneria innata), furtivo (Attacco
   furtivo sul prossimo colpo). Valgono ovunque si tira: scheda, plancia, attacchi col Master. */
export const attivo = (s, k) => !!((s.attivi || {})[k]);
export const rageDmg = s => { const l = classLevel(s, 'Barbaro'); return l >= 16 ? 4 : l >= 9 ? 3 : 2; };
const munizioni = w => /munizioni/i.test(w.note || '');
// attacco basato sulla Forza: caratteristica Forza, o Accurata quando la Forza è la migliore (non le armi con munizioni)
export const diForza = (s, w) => { if (munizioni(w)) return false; const a = atkAb(w); return a === 'for' || (a === 'acc' && mod(s, 'for') >= mod(s, 'des')); };
const senzArmi = w => /senz'?\s?armi|pugno|calcio/i.test(w.n || '');
const daMonaco = w => senzArmi(w) || (!munizioni(w) && /(^|,\s*)(semplice|leggera)/i.test(w.note || '') && !/pesante|due mani/i.test(w.note || ''));
// Arti marziali (monaco senza armatura né scudo): dado dei colpi senz'armi e delle armi da monaco, Destrezza al posto della Forza
export const artiMarziali = s => { const l = classLevel(s, 'Monaco'); if (!l || !ha(s, 'Arti marziali') || ['light', 'medium', 'heavy'].includes((s.ac || {}).mode) || (s.ac || {}).shield) return 0; return l >= 17 ? 12 : l >= 11 ? 10 : l >= 5 ? 8 : 6; };
export const furtivoDadi = s => Math.ceil(classLevel(s, 'Ladro') / 2);
export const furtivoOk = w => munizioni(w) || /accurata/i.test(w.note || '') || /gittata/i.test(w.note || '') && !/lancio/i.test(w.note || '');
export const numAttacchi = s => ha(s, 'Tre attacchi extra') ? 4 : ha(s, 'Due attacchi extra') ? 3 : ha(s, 'Attacco extra') ? 2 : 1;
export const critMin = s => ha(s, 'Critico superiore') ? 18 : ha(s, 'Critico migliorato') ? 19 : 20;
export const auraProt = s => (ha(s, 'Aura di protezione') ? Math.max(1, mod(s, 'car')) : 0);
// metri in più: Movimento veloce (barbaro 5), Girovago (ranger 6), Movimento senza armatura (monaco 2+)
export function velExtra(s) {
  const a = (s.ac || {}).mode, pes = a === 'heavy', arm = ['light', 'medium', 'heavy'].includes(a);
  let m = 0;
  if (ha(s, 'Movimento veloce') && !pes) m += 3;
  if (ha(s, 'Girovago') && !pes) m += 3;
  const l = classLevel(s, 'Monaco');
  if (ha(s, 'Movimento senza armatura') && !arm && !(s.ac || {}).shield) m += l >= 18 ? 9 : l >= 14 ? 7.5 : l >= 10 ? 6 : l >= 6 ? 4.5 : 3;
  return m;
}
// resistenze ai danni: Ira; specie (Nano, Tiefling, Dragonide) e Resilienza immonda/draconica dai privilegi della scheda
export function resistenze(s) {
  const r = [];
  if (attivo(s, 'ira')) r.push('contundenti', 'perforanti', 'taglienti');
  if (ha(s, 'Resilienza nanica')) r.push('veleno');
  (s.featList || []).forEach(f => {
    const m = String(f.n || '').match(/^(Antenato draconico|Retaggio immondo): (.+)$/); if (!m) return;
    const t = String(f.d || '').match(/Tipo di danno: (\w+)/) || String(f.d || '').match(/Resistenza (?:ai danni )?(?:da |al |ai )?(\w+)/i);
    if (t) r.push(t[1].toLowerCase());
  });
  return [...new Set(r)];
}
// vantaggio alle prove: Ira (Forza), Atleta straordinario (Atletica)
export const checkAdv = (s, a, sk) => (attivo(s, 'ira') && a === 'for') || (sk === 'atletica' && (attivo(s, 'ira') || ha(s, 'Atleta straordinario')));
// vantaggio ai tiri per colpire: Attacco irruento (con la Forza)
export const atkAdvAuto = (s, w) => ((attivo(s, 'irruento') && diForza(s, w) && !brutaleSu(s, w)) || (OPZ.ladro && attivo(s, 'miraFerma')) ? 1 : 0);   // Colpo brutale: si rinuncia al vantaggio; Mira ferma (ladro 3)
// gli stati che la scheda può attivare (pulsanti nella plancia e nella scheda): res = nome della carica che si spende,
// eco = azione che costa nel proprio turno
export function statiDisponibili(s) {
  const o = [];
  if (classLevel(s, 'Barbaro') && ha(s, 'Ira')) o.push({ k: 'ira', n: 'Ira', res: /^Ira$/i, eco: 'bo', g: 'Azione bonus: +' + rageDmg(s) + ' ai danni con la Forza, vantaggio a prove e TS di Forza, resistenza a contundenti, perforanti e taglienti. Dura fino alla fine del tuo prossimo turno, prolungabile (fino a 10 minuti)' });
  if (OPZ.barbaro && classLevel(s, 'Barbaro') >= 9 && ha(s, 'Colpo brutale')) o.push({ k: 'brutale', n: 'Colpo brutale', g: 'Con l\'Attacco irruento attivo: il prossimo attacco con la Forza rinuncia al vantaggio; se colpisce +' + brutaleDadi(s) + ' danni e ' + (classLevel(s, 'Barbaro') >= 17 ? 'due effetti' : 'un effetto') + ' a scelta. Si spegne dopo l\'attacco' });
  if (ha(s, 'Attacco irruento')) o.push({ k: 'irruento', n: 'Attacco irruento', g: 'Al primo attacco del turno: vantaggio agli attacchi con la Forza fino al tuo prossimo turno, ma chi ti attacca ha vantaggio' });
  if (classLevel(s, 'Ladro') && ha(s, 'Attacco furtivo')) o.push({ k: 'furtivo', n: 'Attacco furtivo', g: '+' + furtivoDadi(s) + 'd6 al prossimo colpo con arma accurata o a distanza (con vantaggio, o con un alleato accanto al bersaglio). Una volta per turno: si spegne da solo dopo l\'attacco' });
  if (classLevel(s, 'Stregone') && ha(s, 'Stregoneria innata')) o.push({ k: 'stregInn', n: 'Stregoneria innata', res: /^Stregoneria innata$/i, eco: 'bo', g: 'Azione bonus, 1 minuto: CD degli incantesimi +1 e vantaggio ai loro tiri per colpire' });
  return o;
}
// ciò che il Master deve sapere della pedina: resistenze (Ira, specie, campo della scheda) e stati attivi
// luci da tenere in mano: dal nome dell'oggetto (plancia «2ª mano») al tipo di luce (luci.js, 3D)
export const LUCE_OGG = [[/lanterna a lente|lanterna cieca/i, 'lente'], [/lantern/i, 'lanterna'], [/torc/i, 'torcia'], [/candel/i, 'candela'], [/lampad/i, 'lampada']];
export const luceDaNome = n => { const hit = LUCE_OGG.find(([rx]) => rx.test(String(n || ''))); return hit ? hit[1] : ''; };
export function datiPedina(s) {
  const rx = resistenze(s).concat(String(s.dres || '').toLowerCase().split(/[,;]\s*|\s+e\s+/).map(x => x.trim()).filter(Boolean));
  const st = {}; statiDisponibili(s).forEach(x => { if (attivo(s, x.k)) st[x.k] = true; });
  ['difendi', 'disimpegno'].forEach(k => { if (attivo(s, k)) st[k] = true; });   // azioni di tutti con effetto fino al turno dopo
  if (ha(s, 'Aggressore selvaggio')) st.ag = true;
  // blocco 9: nascosto (totale di Furtività = CD per trovarlo), azione preparata (cosa), Ispirazione eroica (per il Master)
  if (attivo(s, 'nascosto')) st.nas = String(num(s.attivi.nascosto) || 15);
  if (attivo(s, 'preparato')) st.prep = String(s.attivi.preparato.k || 'altro').replace(/[^\w]/g, '').slice(0, 12) || 'altro';
  if (s.insp) st.ie = true;
  // blocco 8: Elusione (TS di Destrezza a metà danni: 0 o metà), Autorigenerazione (a fine turno via una condizione),
  // Attacchi studiati (vantaggio contro chi hai mancato: id del bersaglio)
  if ((OPZ.monaco || OPZ.ladro) && ha(s, 'Elusione')) st.el = true;
  if (OPZ.ladro && classLevel(s, 'Ladro') >= 18 && ha(s, 'Inafferrabile')) st.inaf = true;
  // Marchio del cacciatore (ranger): «bersaglio|dado|vantaggio», finché dura la concentrazione (attacchi.js, condizioni.js)
  const mc = OPZ.ranger && marchioCacciatore(s);
  if (mc && s.marchio) st.mk = String(s.marchio).slice(0, 30) + '|' + mc.d + '|' + (mc.adv ? 1 : 0);
  if (OPZ.monaco && classLevel(s, 'Monaco') >= 10 && ha(s, 'Autorigenerazione')) st.ar = true;
  if (OPZ.guerriero && attivo(s, 'studiati') && typeof s.attivi.studiati === 'object') st.stud = String(s.attivi.studiati.id || '');     // il Master può ritirare i danni una volta per turno (attacchi.js)
  const vc = vantCond(s), ic = immCond(s);              // vantaggio e immunità contro le condizioni (carta del Master)
  if (vc.length) st.vc = vc.join(','); if (ic.length) st.ic = ic.join(',');
  // luce in mano (anche spenta): in 3D il personaggio la impugna; accesa o no lo dice la luce della pedina
  const lm = luceDaNome(((s.hud || {}).eq || {}).mano2); if (lm) st.lm = lm;
  return { rx: [...new Set(rx)].slice(0, 14), st };
}
export const unisci = (...v) => { const p = v.some(x => x > 0), m = v.some(x => x < 0); return p && m ? 0 : p ? 1 : m ? -1 : 0; };
// i privilegi che l'app applica da sola, sempre (per la riga «Automatici» della scheda)
export function autoPassivi(s) {
  const o = [];
  if (numAttacchi(s) > 1) o.push(numAttacchi(s) + ' attacchi con l\'azione Attacco');
  if (critMin(s) < 20) o.push('critico con ' + critMin(s) + '–20');
  if (velExtra(s)) o.push('velocità +' + velExtra(s).toLocaleString('it-IT') + ' m');
  if (artiMarziali(s)) o.push('Arti marziali d' + artiMarziali(s) + ' (Destrezza)');
  if (auraProt(s)) o.push('Aura di protezione +' + auraProt(s) + ' ai TS');
  if (haPriv(s, /^(Stile di combattimento: )?Tiro$/i)) o.push('Tiro: +2 a distanza');
  if (ha(s, 'Colpi radiosi')) o.push('Colpi radiosi +1d8');
  if (ha(s, 'Resilienza draconica')) o.push('Resilienza draconica (PF e CA)');
  if (initAdv(s) && !(s.ini || {}).adv) o.push('vantaggio all\'iniziativa');
  if (ha(s, 'Atleta straordinario')) o.push('vantaggio ad Atletica');
  return o;
}
// riassunto degli effetti attivi, per le etichette
export function effettiAttivi(s) {
  const o = [];
  if (attivo(s, 'ira')) o.push('Ira: +' + rageDmg(s) + ' ai danni con la Forza, vantaggio a prove e TS di Forza, resistenza a contundenti, perforanti e taglienti');
  if (attivo(s, 'irruento')) o.push('Attacco irruento: vantaggio agli attacchi con la Forza; chi ti attacca ha vantaggio');
  if (attivo(s, 'stregInn')) o.push('Stregoneria innata: CD +1 e vantaggio agli attacchi con incantesimi');
  if (attivo(s, 'furtivo')) o.push('Attacco furtivo: +' + furtivoDadi(s) + 'd6 sul prossimo colpo con arma accurata o a distanza');
  return o;
}
export const initAdv = s => !!(s.ini || {}).adv || haPriv(s, /^(Istinto ferino|Atleta straordinario)$/i);
export const VANT_TS = [[/^Percezione del pericolo$/i, ['des'], 'Percezione del pericolo (non se incapacitato)'], [/^Astuzia gnomesca$/i, ['int', 'sag', 'car'], 'Astuzia gnomesca']];
// interruttori del tavolo che toccano i calcoli (regoleauto.js li aggiorna): passivi = armi possenti, due armi,
// Dote affidabile, vantaggi e immunità contro le condizioni
export const OPZ = { passivi: true, addestramento: true, pesante: true, ricarica: true, carico: true, barbaro: true, guerriero: true, monaco: true, paladino: true, ladro: true, halfling: true, ranger: true };
// Dote affidabile (ladro 7): nelle prove con competenza il d20 vale almeno 10
export const minProva = (s, k) => OPZ.passivi && ha(s, 'Dote affidabile') && num((s.sk || {})[k]) >= 1 ? 10 : 0;
// contro le condizioni: vantaggio ai TS (tratti di specie) e immunità (privilegi), sulla pedina per il Master (st.vc, st.ic)
const VANT_COND = [['Retaggio fatato', 'affascinato'], ['Coraggioso', 'spaventato'], ['Resilienza nanica', 'avvelenato']];
export const vantCond = s => !OPZ.passivi ? [] : VANT_COND.filter(([n]) => ha(s, n)).map(([, c]) => c);
export function immCond(s) {
  const o = []; if (!OPZ.passivi) return o;
  if (ha(s, 'Ira incontenibile') && attivo(s, 'ira')) o.push('affascinato', 'spaventato');
  if (ha(s, 'Aura di coraggio')) o.push('spaventato');
  if (ha(s, 'Aura di devozione')) o.push('affascinato');
  if (ha(s, 'Interdizione della Natura')) o.push('avvelenato');
  return [...new Set(o)];
}
export const saveAdv = (s, a) => { if (a === 'for' && attivo(s, 'ira')) return 'Ira'; if (a === 'des' && attivo(s, 'difendi')) return 'Difendi'; const v = VANT_TS.find(([re, ab]) => ab.includes(a) && haPriv(s, re)); return v ? v[2] : ''; };
// percezione passiva: 10 + Percezione (+5 con vantaggio, −5 con svantaggio: nel campo «altri bonus»)
export const passive = s => 10 + skillBonus(s, 'percezione') + num(s.passX);

// Classe Armatura
export const AC_MODES = [['manual', 'Valore a mano'], ['none', 'Senza armatura (10 + Des)'], ['light', 'Armatura leggera (base + Des)'],
  ['medium', 'Armatura media (base + Des, max +2)'], ['heavy', 'Armatura pesante (solo base)'],
  ['barb', 'Difesa senza armatura, barbaro (10 + Des + Cos)'], ['monk', 'Difesa senza armatura, monaco (10 + Des + Sag)']];
export function acValue(s) {
  const a = s.ac || {}, m = a.mode || 'manual', d = mod(s, 'des');
  if (m === 'manual') return num(a.manual) || 10;
  let v = m === 'none' ? 10 + d + (ha(s, 'Resilienza draconica') ? mod(s, 'car') : 0) : m === 'light' ? num(a.base) + d : m === 'medium' ? num(a.base) + Math.min(d, a.maxDex === undefined || a.maxDex === '' ? 2 : num(a.maxDex))
    : m === 'heavy' ? num(a.base) : m === 'barb' ? 10 + d + mod(s, 'cos')
      : a.shield ? 10 + d : 10 + d + mod(s, 'sag');   // il monaco con lo scudo perde la Difesa senza armatura
  if (a.shield && !senzaAddestramento(s).scudo) v += 2;   // scudo senza addestramento: niente +2 (regole 2024)
  return v + num(a.x);
}

// Punti ferita massimi (media fissa): 1° livello della prima classe = massimo del dado; poi metà + 1;
// a ogni livello si aggiunge il modificatore di Costituzione (almeno 1 PF per livello) e i PF extra
// per livello (Robustezza nanica +1, talento Robusto +2…)
export function hpMax(s) {
  const h = s.hp || {};
  if (h.auto === false) return Math.max(1, num(h.manual) || 1);
  const c = mod(s, 'cos'), ex = num(h.extra);
  let tot = 0, first = true, n = 0;
  for (const cl of classes(s)) {
    const hd = (classInfo(cl.n) || {}).hd || num(cl.hd) || 8;        // il dado vita lo fissa la classe
    const pf = Array.isArray(cl.pf) ? cl.pf : [];      // dadi vita tirati salendo di livello (Sali di livello); se no la media
    for (let i = 0; i < num(cl.lv) && n < 20; i++, n++) {
      const t = num(pf[i]) > 0 && num(pf[i]) <= hd ? num(pf[i]) : hd / 2 + 1;
      tot += Math.max(1, (first ? hd : t) + c) + ex;
      first = false;
    }
  }
  if (ha(s, 'Resilienza draconica')) tot += classLevel(s, 'Stregone');   // +3 al 3° livello, poi +1 per livello da stregone
  return Math.max(1, tot || 1);
}

// attacchi: «acc» = Accurata (la migliore fra Forza e Destrezza)
// caratteristica non indicata (attacco scritto a mano): Accurata → la migliore, a distanza (munizioni) → Des, altrimenti For
export const atkAb = w => w.ab !== undefined && w.ab !== null ? w.ab : /accurata/i.test(w.note || '') ? 'acc' : /munizioni/i.test(w.note || '') ? 'des' : 'for';
// Arti marziali: con un'arma da monaco o senz'armi il monaco può usare la Destrezza
const atkAbDi = (s, w) => (artiMarziali(s) && daMonaco(w) && atkAb(w) === 'for' ? 'acc' : atkAb(w));
export const atkMod = (s, w) => { const a = atkAbDi(s, w); return a === 'acc' ? Math.max(mod(s, 'for'), mod(s, 'des')) : (a ? mod(s, a) : 0); };
export const atkBonus = (s, w) => atkMod(s, w) + (w.prof !== false && competenzaArma(s, w) !== false ? prof(s) : 0) + num(w.mag) + (munizioni(w) && haPriv(s, /^(Stile di combattimento: )?Tiro$/i) ? 2 : 0);   // stile Tiro: +2 a distanza
// Seconda mano (regole 2024): quello che c'è nella casella «2ª mano» della plancia ('' = libera); lo scudo della scheda
// conta anche se la casella è vuota. Un'arma «Due mani» si usa per attaccare solo con la seconda mano libera; una
// «Versatile» con la seconda mano libera fa i danni a due mani. La stessa arma nelle due caselle conta come libera
const lc = x => String(x || '').toLowerCase().trim();
export function secondaMano(s) {
  const eq = (s.hud && s.hud.eq) || {}, m = String(eq.mano2 || '');
  return m || ((s.ac || {}).shield ? 'Scudo' : '');
}
export const dueMani = w => /due mani/i.test(String((w && w.note) || ''));
const occupata = (s, w) => { const m = secondaMano(s); return m && lc(m) !== lc(w.n) ? m : ''; };
// cosa impedisce di attaccare con l'arma (seconda mano occupata), '' se niente
export const manoOccupata = (s, w) => (dueMani(w) && occupata(s, w)) || '';
export const twoHanded = (s, w) => !!(w.dmg2 && !occupata(s, w));
export function dmgFormula(s, w, crit) {
  let d = String((twoHanded(s, w) ? w.dmg2 : w.dmg) || '').replace(/\s+/g, '').toLowerCase();
  // Combattere con armi possenti: arma da mischia a due mani o versatile usata a due mani, i dadi dell'arma valgono almeno 3
  if (OPZ.passivi && ha(s, 'Combattere con armi possenti') && !munizioni(w) && (dueMani(w) || twoHanded(s, w))) d = d.replace(/^(\d*d\d+)(?!m)/, '$1m3');
  // Arti marziali: il dado del monaco se è più grande di quello dell'arma (colpo senz'armi: 1 → dado del monaco)
  const am = artiMarziali(s);
  if (am && daMonaco(w)) { const m = d.match(/^(\d*)d(\d+)/); if (!m || Number(m[2]) < am) d = m ? d.replace(/^(\d*)d(\d+)/, '1d' + am) : '1d' + am; }
  // Ira: danni in più con gli attacchi di Forza; Attacco furtivo (stato attivo) con le armi accurate o a distanza;
  // Colpi radiosi del paladino (11°) con le armi da mischia
  if (attivo(s, 'ira') && classLevel(s, 'Barbaro') && diForza(s, w)) d = joinFormula(d, rageDmg(s));
  if (attivo(s, 'furtivo') && classLevel(s, 'Ladro') && furtivoOk(w)) { const n = furtivoDadi(s) - costoAstuto(s); if (n > 0) d += '+' + n + 'd6'; }   // Colpo astuto: meno dadi
  if (brutaleSu(s, w)) d += '+' + brutaleDadi(s);                        // Colpo brutale (barbaro 9, 2d10 al 17)
  if (ha(s, 'Colpi radiosi') && !munizioni(w)) d += '+1d8';
  if (crit) d = d.replace(/(\d*)d(\d+)/g, (m, n, f) => (2 * (Number(n) || 1)) + 'd' + f);   // critico: dadi raddoppiati
  let extra = (w.addMod !== false ? atkMod(s, w) : 0) + num(w.mag);
  return joinFormula(d, extra);
}
export const joinFormula = (f, n) => { f = String(f || ''); if (!n) return f || '0'; if (!f) return String(n); return f + (n > 0 ? '+' + n : '-' + Math.abs(n)); };

// incantesimi
// caratteristica da incantatore: quella della scheda; se manca, quella della classe (prima classe da incantatore;
// Cavaliere mistico e Mistificatore arcano: Intelligenza). '' se non si può sapere
export function spellAb(s) {
  const a = (s.spell || {}).ab; if (a) return a;
  for (const c of classes(s)) { const ci = classInfo(c.n); if (ci && ci.ab) return ci.ab; if (THIRD.test(c.sub || '')) return 'int'; }
  return '';
}
export const spellAbAuto = s => !(s.spell || {}).ab && !!spellAb(s);   // presa dalla classe, non scritta
export const spellDC = s => 8 + mod(s, spellAb(s)) + prof(s) + num((s.spell || {}).x) + (attivo(s, 'stregInn') ? 1 : 0);
export const spellAtk = s => mod(s, spellAb(s)) + prof(s) + num((s.spell || {}).x);
// slot (tabella dell'incantatore multiclasse; mezzi incantatori arrotondati per eccesso)
const SLOTS = [[], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
export function casterLevel(s) {
  const cs = classes(s).map(c => ({ lv: num(c.lv), cast: THIRD.test(c.sub || '') ? 'third' : (classInfo(c.n) || {}).cast })).filter(c => c.cast && c.cast !== 'pact');
  const multi = cs.length > 1;
  return cs.reduce((t, c) => t + (c.cast === 'full' ? c.lv : c.cast === 'half' ? Math.ceil(c.lv / 2)
    : multi ? Math.floor(c.lv / 3) : (c.lv >= 3 ? Math.ceil(c.lv / 3) : 0)), 0);
}
export function autoSlots(s) { const l = Math.min(20, casterLevel(s)); const r = SLOTS[l] || []; return Array.from({ length: 9 }, (_, i) => r[i] || 0); }
// Magia del patto (warlock): numero di slot e loro livello
export function pactSlots(s) {
  const w = classes(s).filter(c => (classInfo(c.n) || {}).cast === 'pact').reduce((t, c) => t + num(c.lv), 0);
  if (!w) return { n: 0, lv: 0 };
  return { n: w === 1 ? 1 : w <= 10 ? 2 : w <= 16 ? 3 : 4, lv: w <= 2 ? 1 : w <= 4 ? 2 : w <= 6 ? 3 : w <= 8 ? 4 : 5 };
}
export const slotMax = (s, i) => (s.spell || {}).slotAuto === false ? num(((s.spell || {}).slots || [])[i] && s.spell.slots[i].m) : autoSlots(s)[i];
export const pactMax = s => (s.spell || {}).slotAuto === false ? { n: num(((s.spell || {}).pact || {}).m), lv: num(((s.spell || {}).pact || {}).lv) } : pactSlots(s);

// tiro di d20 con vantaggio/svantaggio e Indebolimento (−2 per livello ai tiri di d20)
// min: il d20 vale almeno quel numero (Dote affidabile: 10 nelle prove con competenza)
export function d20(bonus, adv, exh, min) {
  const die = (adv > 0 ? '2d20kh1' : adv < 0 ? '2d20kl1' : '1d20') + (min > 1 ? 'm' + Math.min(20, min) : '');
  return joinFormula(die, bonus - 2 * (exh || 0));
}
export const EXH_SPEED = 1.5;   // −1,5 m di velocità per livello di Indebolimento

// Risorse con le cariche (Ira, Incanalare Divinità…): per le classi dell'SRD il massimo e il recupero si
// calcolano dal livello della classe. rest: 'short' = tutte con il riposo breve (e lungo);
// 'short1' = una con il riposo breve, tutte con il lungo; 'long' = tutte con il riposo lungo.
export const classLevel = (s, n) => classes(s).filter(c => String(c.n || '').trim().toLowerCase() === n.toLowerCase()).reduce((t, c) => t + num(c.lv), 0);
export const RES_PRESETS = [
  { k: 'ira', cls: 'Barbaro', n: 'Ira', from: 1, rest: 'short1', max: l => l >= 17 ? 6 : l >= 12 ? 5 : l >= 6 ? 4 : l >= 3 ? 3 : 2 },
  { k: 'ispbard', cls: 'Bardo', n: 'Ispirazione bardica', from: 1, rest: l => l >= 5 ? 'short' : 'long', max: (l, s) => Math.max(1, mod(s, 'car')) },
  { k: 'incdivc', cls: 'Chierico', n: 'Incanalare Divinità', from: 2, rest: 'short1', max: l => l >= 18 ? 4 : l >= 6 ? 3 : 2 },
  { k: 'formasel', cls: 'Druido', n: 'Forma selvatica', from: 2, rest: 'short1', max: l => l >= 17 ? 4 : l >= 6 ? 3 : 2 },
  { k: 'recen', cls: 'Guerriero', n: 'Recuperare energie', from: 1, rest: 'short1', max: l => l >= 10 ? 4 : l >= 4 ? 3 : 2 },
  { k: 'azimp', cls: 'Guerriero', n: 'Azione impetuosa', from: 2, rest: 'short', max: l => l >= 17 ? 2 : 1 },
  { k: 'indom', cls: 'Guerriero', n: 'Indomito', from: 9, rest: 'long', max: l => l >= 17 ? 3 : l >= 13 ? 2 : 1 },
  { k: 'focus', cls: 'Monaco', n: 'Punti focus', from: 2, rest: 'short', max: l => l },
  { k: 'imposiz', cls: 'Paladino', n: 'Imposizione delle mani (PF)', from: 1, rest: 'long', max: l => 5 * l },
  { k: 'incdivp', cls: 'Paladino', n: 'Incanalare Divinità', from: 3, rest: 'short1', max: l => l >= 11 ? 3 : 2 },
  { k: 'nemico', cls: 'Ranger', n: 'Nemico prescelto', from: 1, rest: 'long', max: l => l >= 17 ? 6 : l >= 13 ? 5 : l >= 9 ? 4 : l >= 5 ? 3 : 2 },
  { k: 'stregInn', cls: 'Stregone', n: 'Stregoneria innata', from: 1, rest: 'long', max: () => 2 },
  { k: 'puntistr', cls: 'Stregone', n: 'Punti stregoneria', from: 2, rest: 'long', max: l => l },
  { k: 'cfort', cls: 'Ladro', n: 'Colpo di fortuna', from: 20, rest: 'short', max: () => 1 },
  { k: 'recarc', cls: 'Mago', n: 'Recupero arcano', from: 1, rest: 'long', max: () => 1 },
  { k: 'astmag', cls: 'Warlock', n: 'Astuzia magica', from: 2, rest: 'long', max: () => 1 },
  { k: 'pietra', sp: 'Nano', n: 'Conoscenza della pietra', rest: 'long', max: (l, s) => prof(s) },
  { k: 'implac', sp: 'Orco', n: 'Resistenza implacabile', rest: 'long', max: () => 1 },
  { k: 'metab', cls: 'Monaco', n: 'Metabolismo straordinario', from: 2, rest: 'long', max: () => 1 },
  { k: 'irapers', cls: 'Barbaro', n: 'Ira persistente', from: 15, rest: 'long', max: () => 1 },
];
const preset = r => r && r.auto ? RES_PRESETS.find(p => p.k === r.auto) : null;
const presetLevel = (s, p) => p.cls ? classLevel(s, p.cls) : level(s);
export function resMax(s, r) { const p = preset(r); return p ? p.max(presetLevel(s, p), s) : r.mx ? resFormula(s, r.mx) : Math.max(0, num(r.m)); }
// massimo di una carica scritta a mano che segue un valore: competenza, modificatore (minimo 1) o livello
export function resFormula(s, mx) {
  if (mx === 'prof') return prof(s);
  if (mx === 'lv') return level(s);
  const m = /^mod:(\w+)$/.exec(mx || ''); return m ? Math.max(1, mod(s, m[1])) : 0;
}
export const RES_MX = [['', 'Numero fisso'], ['prof', 'Bonus di competenza'], ['mod:for', 'Mod. di Forza (min. 1)'], ['mod:des', 'Mod. di Destrezza (min. 1)'], ['mod:cos', 'Mod. di Costituzione (min. 1)'],
  ['mod:int', 'Mod. di Intelligenza (min. 1)'], ['mod:sag', 'Mod. di Saggezza (min. 1)'], ['mod:car', 'Mod. di Carisma (min. 1)'], ['lv', 'Livello del personaggio']];
export function resRest(s, r) { const p = preset(r); return p ? (typeof p.rest === 'function' ? p.rest(presetLevel(s, p)) : p.rest) : (r.rest || ''); }
export const resLeft = (s, r) => Math.max(0, resMax(s, r) - num(r.u));
// uso in combattimento dei privilegi dell'SRD che l'app conosce: già pronti nella barra (si possono cambiare dalla scheda)
export const USO_SRD = {
  'Ispirazione bardica': { uso: 'bo', costo: 'Ispirazione bardica' }, 'Controfascino': { uso: 're' },
  'Incanalare divinità': { uso: 'az', costo: 'Incanalare Divinità' }, 'Abiurare nemici': { uso: 'az', costo: 'Incanalare Divinità' }, 'Intervento divino': { uso: 'az' },
  'Forma selvatica': { uso: 'bo', costo: 'Forma selvatica' },
  'Recuperare energie': { uso: 'bo', costo: 'Recuperare energie' }, 'Azione impetuosa': { uso: 'gr', costo: 'Azione impetuosa' }, 'Indomabile': { uso: 'gr', costo: 'Indomito' },
  'Azione scaltra': { uso: 'bo' }, 'Schivata prodigiosa': { uso: 're' },
  'Devia attacchi': { uso: 're' }, 'Imposizione delle mani': { uso: 'bo' }, 'Scaltrezza magica': { uso: 'gr' }
};
// uso effettivo di un privilegio: quello scelto nella scheda, altrimenti quello dell'SRD (nella barra)
export function usoDi(f) {
  if (!f) return {};
  if (f.uso !== undefined) return { uso: f.uso || '', costo: f.costo || '', bar: !!f.bar };
  const d = USO_SRD[String(f.n || '').trim()];
  return d ? { uso: d.uso, costo: d.costo || '', bar: true } : {};
}
// privilegio con un costo (campo costo = nome di una carica: «Ira», «Incanalare divinità»…): la carica che spende
export const costoPriv = (s, f) => { const c = usoDi(f).costo; return c ? (s.res || []).find(r => String(r.n || '').trim().toLowerCase() === String(c).trim().toLowerCase()) || null : null; };
// risorse della classe (e della specie) che il personaggio ha a questo livello
export function presetsFor(s) {
  const sp = String(s.specie || '').trim().toLowerCase();
  return RES_PRESETS.filter(p => p.cls ? classLevel(s, p.cls) >= p.from : sp === p.sp.toLowerCase());
}
export const REST_LABEL = { short: 'tutte al riposo breve', short1: '1 al riposo breve, tutte al lungo', long: 'al riposo lungo', '': 'a mano' };

// maestrie delle armi (regole 2024)
// proprietà di padronanza delle armi (regole 2024), con i nomi ufficiali dell'SRD 5.2.1 in italiano
export const MASTERIES = {
  Rovesciamento: 'il bersaglio colpito fa un TS su Costituzione (CD {CD}) o cade prono.',
  Fiaccare: 'il bersaglio colpito ha svantaggio al suo prossimo tiro per colpire prima dell\'inizio del tuo prossimo turno.',
  Spinta: 'spingi il bersaglio colpito (Grande o più piccolo) fino a 3 m lontano da te.',
  Lentezza: 'se colpisci e infliggi danni, la velocità del bersaglio cala di 3 m fino all\'inizio del tuo prossimo turno (non si somma).',
  Vessazione: 'se colpisci e infliggi danni, hai vantaggio al prossimo tiro per colpire contro quel bersaglio prima della fine del tuo prossimo turno.',
  'Colpo di striscio': 'se manchi, il bersaglio subisce comunque danni pari al modificatore usato per colpire, dello stesso tipo dell\'arma.',
  'Doppio fendente': 'se colpisci in mischia, fai un secondo attacco contro un\'altra creatura entro 1,5 m dal primo bersaglio, senza modificatore ai danni. Una volta per turno.',
  Graffio: 'l\'attacco extra della proprietà Leggera rientra nell\'azione Attacco invece che nell\'azione bonus. Una volta per turno.',
};
// nomi usati dalle prime versioni della scheda → nomi ufficiali
const MAST_OLD = { ribaltare: 'Rovesciamento', spingere: 'Spinta', rallentare: 'Lentezza', irritare: 'Vessazione', sfiorare: 'Colpo di striscio', fendente: 'Doppio fendente', 'doppio colpo': 'Graffio' };
export function masteryName(n) {
  const k = String(n || '').trim(), l = k.toLowerCase();
  return MAST_OLD[l] || Object.keys(MASTERIES).find(x => x.toLowerCase() === l) || k;
}
export const masteryText = (s, w) => { const m = MASTERIES[masteryName(w.mast)]; return m ? m.replace('{CD}', 8 + atkMod(s, w) + prof(s)) : ''; };

// peso trasportato (SRD 5.2.1, «Capacità di trasporto»): Forza × 7,5 kg per taglia Piccola o Media, doppio per ogni
// taglia in più (metà per Minuscola); «conta come una taglia più grande» (Goliath) raddoppia. 50 monete = 0,5 kg.
const SIZE_MULT = { Minuscola: 0.5, Piccola: 1, Media: 1, Grande: 2, Enorme: 4, Mastodontica: 8 };
export const carryMax = s => score(s, 'for') * 7.5 * (SIZE_MULT[s.size] || 1) * ((s.inv || {}).big ? 2 : 1);
export const coinCount = s => Object.values(((s.inv || {}).coins) || {}).reduce((t, v) => t + Math.max(0, num(v)), 0);
export function invWeight(s) {
  const inv = s.inv || {};
  const items = (inv.items || []).reduce((t, it) => t + Math.max(0, Number(it.w) || 0) * Math.max(0, num(it.q)), 0);
  return items + (inv.noCoins ? 0 : coinCount(s) / 100);
}
export const fmtKg = n => String(Math.round(n * 100) / 100).replace('.', ',');

/* ---------- equipaggiamento (blocco 5): addestramento, competenza nelle armi, Pesante, Ricarica, carico ---------- */
// le armi del manuale (SRD 5.2.1) per categoria: il nome dell'attacco può avere altro dopo («Arco lungo +1»)
const ARMI_CAT = [
  ['semplice', ['Ascia', 'Bastone ferrato', 'Falcetto', 'Giavellotto', 'Lancia', 'Martello leggero', 'Mazza', 'Pugnale', 'Randello pesante', 'Randello', 'Arco corto', 'Balestra leggera', 'Dardo', 'Fionda']],
  ['guerra', ['Alabarda', 'Ascia bipenne', 'Ascia da battaglia', 'Falcione', 'Frusta', 'Lancia da cavaliere', 'Maglio', 'Martello da guerra', 'Mazza chiodata', 'Mazzafrusto', 'Picca', 'Piccone da guerra', 'Scimitarra', 'Spada corta', 'Spada lunga', 'Spadone', 'Stocco', 'Tridente', 'Arco lungo', 'Balestra a mano', 'Balestra pesante', 'Cerbottana', 'Moschetto', 'Pistola']],
];
const ARMI_NOMI = ARMI_CAT.flatMap(([c, l]) => l.map(n => [n.toLowerCase(), c])).sort((a, b) => b[0].length - a[0].length);
// [nome del manuale, categoria] dell'arma dell'attacco, o null (attacco scritto a mano, colpo senz'armi, morso…)
export function armaDelManuale(w) {
  const n = String((w && w.n) || '').toLowerCase().trim();
  return ARMI_NOMI.find(([k]) => n === k || n.startsWith(k + ' +') || n.startsWith(k + ' (') || n.startsWith(k + ',')) || null;
}
const testoProf = (s, k) => String(((s.prof || {})[k]) || '').toLowerCase();
const schedaConProf = s => !!(testoProf(s, 'armi') || testoProf(s, 'arm'));   // scheda senza competenze scritte: non si sa
// l'arma è scritta per nome nelle competenze, anche al plurale («spade lunghe», «balestre a mano»)
function nominata(t, nome) {
  const rad = nome.split(' ').filter(x => x.length > 2).map(x => x.slice(0, Math.max(3, x.length - 2)));
  return t.split(/[;,]|\se\s/).some(seg => { let i = 0; return rad.every(r => { const j = seg.indexOf(r, i); if (j < 0) return false; i = j + r.length; return true; }); });
}
// competenza nell'arma (dalle competenze della scheda: «Armi semplici e da guerra», «… armi da guerra con la proprietà
// accurata o leggera», nomi di armi): true, false, o null se non si può dire (allora vale la spunta dell'attacco)
export function competenzaArma(s, w) {
  if (!OPZ.addestramento || !schedaConProf(s)) return null;
  const m = armaDelManuale(w); if (!m) return null;
  const t = testoProf(s, 'armi'), [nome, cat] = m;
  if (nominata(t, nome)) return true;
  if (cat === 'semplice') return /semplic/.test(t);
  if (!/da guerra/.test(t)) return false;
  const cond = t.match(/da guerra con la propriet[àa] ([^;.]+)/); if (!cond) return true;
  const props = String(w.note || '').toLowerCase();
  return cond[1].split(/\s+o\s+|,\s*/).some(p => p.trim() && props.includes(p.trim()));
}
// addestramento nelle armature: { arm, scudo } = indossa un'armatura / imbraccia uno scudo senza esserlo
export function senzaAddestramento(s) {
  const o = { arm: false, scudo: false }; if (!OPZ.addestramento || !schedaConProf(s)) return o;
  const t = testoProf(s, 'arm'), a = s.ac || {};
  const rx = { light: /legger/, medium: /medi/, heavy: /pesant/ }[a.mode];
  if (rx && !rx.test(t) && !(a.arm && t.includes(String(a.arm).toLowerCase()))) o.arm = true;
  if (a.shield && !/scud/.test(t)) o.scudo = true;
  return o;
}
// il perché dello svantaggio sui tiri di Forza e Destrezza (prove, TS, attacchi) e del divieto di lanciare incantesimi;
// lo scudo senza addestramento invece non dà il suo +2 alla CA (acValue)
export const motivoAddestramento = s => senzaAddestramento(s).arm ? 'armatura senza addestramento' : '';
export const disForDes = (s, ab) => (ab === 'for' || ab === 'des' || ab === 'acc') ? motivoAddestramento(s) : '';
// Pesante: svantaggio in mischia con Forza sotto 13, a distanza con Destrezza sotto 13
export const pesante = w => /\bpesante\b/i.test(String(w.note || ''));
export function motivoPesante(s, w, distanza) {
  if (!OPZ.pesante || !pesante(w)) return '';
  const d = distanza !== undefined ? distanza : munizioni(w), ab = d ? 'des' : 'for';
  return score(s, ab) < 13 ? 'Pesante (' + (ab === 'for' ? 'For' : 'Des') + ' sotto 13)' : '';
}
// gli svantaggi automatici di un attacco con l'arma (Pesante, armatura senza addestramento): lista di perché
export function atkDisAuto(s, w, distanza) {
  const ab = atkAbDi(s, w) === 'acc' ? (mod(s, 'des') > mod(s, 'for') ? 'des' : 'for') : atkAbDi(s, w);
  return [motivoPesante(s, w, distanza), disForDes(s, ab)].filter(Boolean);
}
// Ricarica: un solo colpo per azione, azione bonus o reazione, per quanti attacchi si abbiano (Esperto di balestre no)
export const ricarica = (s, w) => OPZ.ricarica && /\bricarica\b/i.test(String(w.note || '')) && !ha(s, 'Esperto di balestre');
// carico (SRD 5.2.1): oltre la capacità di trasporto la velocità è al massimo 1,5 m; oltre il doppio non ci si muove
export function velocitaCarico(s) {
  if (!OPZ.carico || (s.inv || {}).noPeso) return null;
  const p = invWeight(s), c = carryMax(s);
  if (!c || p <= c) return null;
  return p > 2 * c ? { max: 0, perche: 'carico oltre il doppio della capacità (' + fmtKg(p) + ' / ' + fmtKg(c) + ' kg)' } : { max: 1.5, perche: 'carico oltre la capacità (' + fmtKg(p) + ' / ' + fmtKg(c) + ' kg)' };
}

/* ---------- classi (blocco 8a): Barbaro, Guerriero, Monaco ---------- */
// Colpo brutale (barbaro 9): stato «brutale» = l'effetto scelto (o due, separati da «+», dal 17)
export const brutaleDadi = s => (classLevel(s, 'Barbaro') >= 17 ? '2d10' : '1d10');
export const brutaleSu = (s, w) => !!(OPZ.barbaro && attivo(s, 'brutale') && attivo(s, 'irruento') && diForza(s, w));
export const EFFETTI_BRUTALI = [
  ['spinta', 'Colpo poderoso', 'il bersaglio è spinto via di 4,5 m', 9],
  ['tendini', 'Colpo ai tendini', 'velocità del bersaglio −4,5 m fino all\'inizio del tuo prossimo turno', 9],
  ['barcolla', 'Colpo sbilanciante', 'svantaggio al suo prossimo TS e niente attacchi di opportunità fino all\'inizio del tuo prossimo turno', 13],
  ['frantuma', 'Colpo frantumante', '+5 al prossimo tiro per colpire di un altro contro di lui, fino all\'inizio del tuo prossimo turno', 13],
];
export const effettiBrutali = s => EFFETTI_BRUTALI.filter(e => classLevel(s, 'Barbaro') >= e[3]);
// Potenza indomabile (barbaro 18): una prova o un TS di Forza vale almeno il punteggio di Forza → minimo del d20
export const minForza = (s, ab, bonus) => (OPZ.barbaro && ab === 'for' && classLevel(s, 'Barbaro') >= 18 && ha(s, 'Potenza indomabile') ? Math.max(1, score(s, 'for') - bonus) : 0);
// Raffica di colpi: 2 colpi senz'armi, 3 con Concentrazione superiore (monaco 10)
export const colpiRaffica = s => (classLevel(s, 'Monaco') >= 10 && ha(s, 'Concentrazione superiore') ? 3 : 2);
// il colpo senz'armi della scheda (o uno fatto qui: 1 + Forza, il dado del monaco lo mette dmgFormula)
export const colpoSenzArmi = s => (s.atk || []).find(w => senzArmi(w)) || { n: 'Colpo senz\'armi', ab: 'acc', prof: true, dmg: '1', addMod: true, type: 'contundenti', note: '' };

/* ---------- classi (blocco 8b): Ladro ---------- */
// Colpo astuto (ladro 5; due effetti all'11; Colpi infidi al 14): si rinuncia a dadi dell'Attacco furtivo per un effetto.
// [chiave, nome, dadi d6 che costa, livello, TS, spiegazione]
export const EFFETTI_ASTUTI = [
  ['veleno', 'Veleno', 1, 5, 'cos', 'TS di Costituzione o avvelenato per 1 minuto (ripete il TS a fine turno)'],
  ['inciampo', 'Inciampo', 1, 5, 'des', 'TS di Destrezza o cade prono (taglia Grande o più piccola)'],
  ['ritirata', 'Ritirata', 1, 5, '', 'dopo l\'attacco ti muovi fino a metà della velocità senza attacchi di opportunità'],
  ['stordimento', 'Stordimento', 2, 14, 'cos', 'TS di Costituzione o nel suo prossimo turno fa solo una cosa tra muoversi, azione e azione bonus'],
  ['svenimento', 'Svenimento', 6, 14, 'cos', 'TS di Costituzione o privo di sensi per 1 minuto (ripete il TS a fine turno; finisce se subisce danni)'],
  ['offuscamento', 'Offuscamento', 3, 14, 'des', 'TS di Destrezza o accecato fino alla fine del suo prossimo turno'],
];
export const effettiAstuti = s => (OPZ.ladro && ha(s, 'Colpo astuto') ? EFFETTI_ASTUTI.filter(e => classLevel(s, 'Ladro') >= e[3] && (e[3] < 14 || ha(s, 'Colpi infidi'))) : []);
export const quantiAstuti = s => (classLevel(s, 'Ladro') >= 11 && ha(s, 'Colpo astuto migliorato') ? 2 : 1);
export const astutiScelti = s => (OPZ.ladro && attivo(s, 'furtivo') && typeof s.attivi.astuto === 'string' ? s.attivi.astuto.split('+').filter(k => EFFETTI_ASTUTI.some(e => e[0] === k)) : []);
export const costoAstuto = s => astutiScelti(s).reduce((t, k) => t + EFFETTI_ASTUTI.find(e => e[0] === k)[2], 0);
export const cdAstuto = s => 8 + mod(s, 'des') + prof(s);

/* ---------- classi (blocco 8c, promemoria): Bardo, Chierico, Ranger, Stregone, Warlock ---------- */
// dado d'Ispirazione bardica: d6, d8 dal 5°, d10 dal 10°, d12 dal 15°
export const dadoIspirazione = s => { const l = classLevel(s, 'Bardo'); return l >= 15 ? 'd12' : l >= 10 ? 'd10' : l >= 5 ? 'd8' : 'd6'; };
// Bruciare i non morti (chierico 5): tanti d8 quanto il modificatore di Saggezza (almeno 1)
export const dadiBruciare = s => (classLevel(s, 'Chierico') >= 5 && ha(s, 'Bruciare i non morti') ? Math.max(1, mod(s, 'sag')) + 'd8' : '');
// Marchio del cacciatore: d6 (d10 con Sterminatore di nemici, 20°); dal 17° (Precisione del cacciatore) vantaggio
export const marchioCacciatore = s => (/marchio del cacciatore/i.test(String(s.conc || '')) ? { d: classLevel(s, 'Ranger') >= 20 && ha(s, 'Sterminatore di nemici') ? '1d10' : '1d6', adv: classLevel(s, 'Ranger') >= 17 && ha(s, 'Precisione del cacciatore') } : null);
// Metamagia (stregone 2): [chiave, nome, costo in punti, quando si può usare (sp → bool), cosa fa]
const DUR_MIN = sp => /minut|or[ae]|giorn/i.test(String(sp.dur || ''));
export const METAMAGIA = [
  ['accurato', 'Incantesimo accurato', 1, sp => sp.kind === 'save', 'alcune creature (fino al mod. di Carisma) superano il TS e non subiscono danni a metà'],
  ['distante', 'Incantesimo distante', 1, sp => !/incantatore/i.test(String(sp.r || '')), 'gittata raddoppiata (contatto: 9 m)'],
  ['esteso', 'Incantesimo esteso', 1, DUR_MIN, 'durata raddoppiata (max 24 ore); con la concentrazione, vantaggio ai TS per mantenerla'],
  ['gemello', 'Incantesimo gemello', 1, sp => /bersaglio aggiuntivo|una creatura aggiuntiva|creatura in più/i.test(String(sp.up || '') + ' ' + String(sp.d || '')), 'livello effettivo +1 per colpire un bersaglio in più'],
  ['intensificato', 'Incantesimo intensificato', 2, sp => sp.kind === 'save', 'un bersaglio ha svantaggio ai TS contro l\'incantesimo'],
  ['mirato', 'Incantesimo mirato', 1, sp => sp.kind === 'atk', 'se manchi, ritira il d20 (anche con un\'altra opzione)'],
  ['potenziato', 'Incantesimo potenziato', 1, sp => !!sp.f && !sp.heal, 'ritira fino a tanti dadi di danno quanto il mod. di Carisma (anche con un\'altra opzione)'],
  ['rapido', 'Incantesimo rapido', 2, sp => /^1 azione$/i.test(String(sp.t || '').trim()), 'lanciato come azione bonus (niente altri incantesimi di 1° o più nel turno)'],
  ['sottile', 'Incantesimo sottile', 1, () => true, 'senza componenti verbali, somatiche e materiali (non quelle consumate o con un costo)'],
  ['trasmutato', 'Incantesimo trasmutato', 1, sp => /acido|freddo|fulmine|fuoco|tuono|veleno/i.test(String(sp.d || '')) && !!sp.f, 'cambia il tipo di danno tra acido, freddo, fulmine, fuoco, tuono e veleno'],
];
// le opzioni che lo stregone conosce (scritte tra i privilegi; se nessuna, tutte) che vanno bene per l'incantesimo
export function metamagiaPer(s, sp) {
  if (!(classLevel(s, 'Stregone') >= 2 && ha(s, 'Metamagia'))) return [];
  const note = METAMAGIA.filter(m => ha(s, m[1]));
  return (note.length ? note : METAMAGIA).filter(m => { try { return m[3](sp); } catch (e) { return false; } });
}
// Suppliche del warlock che riguardano l'incantesimo: quelle scritte tra i privilegi che lo nominano, e le Deflagrazioni
// sui trucchetti da warlock che fanno danni
export function supplichePer(s, sp) {
  if (!classLevel(s, 'Warlock')) return [];
  const n = String(sp.n || '').toLowerCase(), out = [];
  (s.featList || []).forEach(f => {
    const fn = String(f.n || '');
    if (/^deflagrazione agonizzante/i.test(fn) && !num(sp.lv) && sp.f && !sp.heal) out.push([fn, '+' + Math.max(0, mod(s, 'car')) + ' (Carisma) ai danni, se è il trucchetto scelto']);
    else if (/^deflagrazione respingente/i.test(fn) && !num(sp.lv) && sp.kind === 'atk') out.push([fn, 'se colpisce, puoi spingere il bersaglio (Grande o più piccolo) di 3 m']);
    else if (n.length > 3 && String(f.d || '').toLowerCase().includes(n)) out.push([fn, String(f.d || '').replace(/\s+/g, ' ').slice(0, 140)]);
  });
  return out.slice(0, 4);
}
