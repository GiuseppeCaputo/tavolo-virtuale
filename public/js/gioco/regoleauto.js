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
  ['ripetuti', 'clessidra', 'Condizioni a tempo e TS ripetuti', 'le condizioni con una durata finiscono da sole, quelle con un TS ripetuto si tirano a ogni turno (i giocatori dalla plancia); lo Scudo (+5 CA) dura fino al tuo prossimo turno'],
  ['promemoria', 'clessidra', 'Promemoria a inizio turno', 'al giocatore, a inizio turno: Indebolimento alto, effetti che finiscono in questo turno'],
  ['svenire', 'svenuto', 'A 0 PF: privo di sensi', 'un personaggio a 0 PF cade Privo di sensi e Prono; curato, non è più privo di sensi (resta prono)'],
  ['durate', 'clessidra', 'Durate', 'Ira e Attacco irruento finiscono da soli'],
  ['prono', 'prono', 'Prono: rialzarsi e strisciare', 'con «Muovi» ti rialzi spendendo metà del movimento; se non basta strisci (ogni metro costa il doppio)'],
  ['azioni', 'passi', 'Azioni di tutti', 'Scatto, Disimpegno, Aiuto, Nascondersi, Preparare, Afferrare, Spingere e Liberati nella barra; Difendi con i suoi effetti; Stabilizzare un compagno a 0 PF; Atterrare senza uccidere sulla carta dei danni'],
  ['padronanze', 'armi', 'Padronanze delle armi', 'effetti applicati quando il Master decide l\'attacco'],
  ['copertura', 'scudo', 'Copertura automatica', 'nei tiri per colpire: mezza copertura +2 alla CA, tre quarti +5, totale non si bersaglia (il Master può ignorarla)'],
  ['opportunita', 'mischia', 'Attacchi di opportunità', 'proposti quando un nemico esce dalla portata'],
  ['proposte', 'armi', 'Proposte dei privilegi', 'dopo un colpo (punizioni, Colpo stordente…), a 0 PF, col d20 a 1, a inizio turno e all\'iniziativa; Aggressore selvaggio'],
  ['reazioni', 'scudo', 'Reazioni', 'quando ti attaccano (Scudo, Schivata prodigiosa…) e quando ti colpiscono'],
  ['unoslot', 'magia', 'Un solo slot per turno', 'in combattimento si spende un solo slot incantesimo per turno (i trucchetti e i lanci gratuiti non contano)'],
  ['durataInc', 'clessidra', 'Durata degli incantesimi', 'promemoria all\'ultimo round e alla fine; finito l\'incantesimo (o la concentrazione) finiscono anche le condizioni che ha dato'],
  ['gittataInc', 'magia', 'Gittata degli incantesimi', 'avviso se l\'area è oltre la gittata dell\'incantesimo'],
  ['addestramento', 'armatura', 'Addestramento e competenze', 'armatura senza addestramento: svantaggio a Forza e Destrezza e niente incantesimi; scudo senza addestramento: niente +2 alla CA; arma senza competenza: niente bonus di competenza'],
  ['pesante', 'mischia', 'Armi pesanti', 'svantaggio con un\'arma Pesante senza Forza 13 (mischia) o Destrezza 13 (distanza)'],
  ['ricarica', 'distanza', 'Ricarica', 'un\'arma con Ricarica spara un colpo solo per azione, anche con Attacco extra'],
  ['carico', 'oggetti', 'Carico', 'oltre la capacità di trasporto la velocità scende a 1,5 m; oltre il doppio non ci si muove'],
  ['terreno', 'terreno', 'Terreno difficile', 'entrare in una casella di terreno difficile (lo segna il Master) costa il doppio del movimento'],
  ['spazioAltrui', 'passi', 'Spazio delle altre creature', 'si passa tra gli alleati, gli incapacitati e chi è di due taglie diverse, ma costa il doppio; non ci si ferma nello spazio di un altro'],
  ['nonVisto', 'invisibile', 'Attaccare chi non vedi', 'svantaggio se non vedi il bersaglio, vantaggio se lui non vede te (buio, Nebbia, Oscurità)'],
  ['oscurita', 'nebbia', 'Aree oscurate', 'Oscurità come la Nebbia è pesantemente oscurata (la scurovisione non ci vede); in luce fioca promemoria sulla Percezione'],
  ['leggendarie', 'combattimento', 'Azioni leggendarie', 'dopo il turno di un\'altra creatura si apre la carta delle azioni leggendarie (3 usi per round, tornano all\'inizio del suo turno)'],
  ['resleg', 'scudo', 'Resistenza leggendaria', 'se la creatura fallisce un tiro salvezza, usa da sola la Resistenza leggendaria e lo supera (clic sulla riga per toglierla); nella barra «Nella tana» per gli usi in più'],
  ['reazmostri', 'scudo', 'Reazioni dei mostri', 'Parata e reazioni simili sulla carta dell\'attacco: +CA contro quel colpo, una reazione per round'],
  ['incmostri', 'magia', 'Incantesimi dei mostri', 'gli incantesimi della creatura nella barra, uno per icona: tiro per colpire, tiro salvezza, aree e usi al giorno'],
  ['barbaro', 'fuoco', 'Barbaro', 'Colpo brutale, Balzo istintivo (muoversi entrando in ira), Potenza indomabile'],
  ['guerriero', 'mischia', 'Guerriero', 'Mente tattica (+1d10 alla prova fallita), Spostamento tattico, Attacchi studiati'],
  ['monaco', 'passi', 'Monaco', 'Raffica di colpi, Difesa paziente, Passo del vento, Elusione, Autorigenerazione, Deviare energia'],
  ['paladino', 'cura', 'Paladino', 'Imposizione delle mani cura la pedina scelta (o toglie Avvelenato) e scala la riserva'],
  ['ladro', 'mischia', 'Ladro', 'Mira ferma, Colpo astuto e Colpi infidi, Elusione, Inafferrabile, Colpo di fortuna'],
  ['halfling', 'dadi', 'Fortuna dell\'halfling', 'con un 1 naturale anche sui tiri per colpire: si ritira il d20'],
  ['bardo', 'magia', 'Bardo (promemoria)', 'Ispirazione bardica: chi riceve il dado lo vede segnato e, dopo un tiro, ha il pulsante per tirarlo'],
  ['chierico', 'cura', 'Chierico (promemoria)', 'Scacciare non morti: chi è entro 9 m, il TS di Saggezza e la CD, alla carta del Master (Bruciare i non morti)'],
  ['ranger', 'distanza', 'Ranger (promemoria)', 'Marchio del cacciatore: nel tiro il promemoria dei danni in più (e del vantaggio dal 17°)'],
  ['stregone', 'magia', 'Stregone (promemoria)', 'Metamagia: dopo il lancio le opzioni col costo; il pulsante scala i punti stregoneria'],
  ['warlock', 'magia', 'Warlock (promemoria)', 'Suppliche che riguardano l\'incantesimo lanciato; Scaltrezza magica ridà gli slot del patto'],
  ['bersagli', 'magia', 'Incantesimi su un bersaglio', 'si sceglie il bersaglio e TS, CD e condizione vanno al Master'],
  ['passivi', 'ok', 'Privilegi passivi', 'Combattere con armi possenti e con due armi, Dote affidabile, vantaggi e immunità contro le condizioni']
];
// accese se il Master non le ha spente
const ACCESE = new Set(['resleg', 'reazmostri', 'incmostri', 'azioni', 'economia', 'prono', 'copertura', 'svenire', 'ripetuti', 'promemoria', 'proposte', 'reazioni', 'bersagli', 'passivi', 'unoslot', 'durataInc', 'gittataInc', 'addestramento', 'pesante', 'ricarica', 'carico', 'terreno', 'spazioAltrui', 'nonVisto', 'oscurita', 'leggendarie', 'barbaro', 'guerriero', 'monaco', 'paladino', 'ladro', 'halfling', 'bardo', 'chierico', 'ranger', 'stregone', 'warlock']);
let R = {};
// la Lotta ora fa parte di «Azioni di tutti» (Afferrare e Spingere sono azioni come Scatto e Disimpegno)
export const auto = k => { if (k === 'lotta') k = 'azioni'; return ACCESE.has(k) ? R[k] !== false : !!R[k]; };
// le regole in gruppi: un interruttore per gruppo e le righe sotto, da aprire (resta aperto in questo browser)
const GRUPPI = [
  ['turno', 'Turno e movimento', ['economia', 'azioni', 'prono', 'promemoria', 'opportunita']],
  ['attacchi', 'Attacchi e incantesimi', ['copertura', 'padronanze', 'bersagli', 'reazioni', 'unoslot', 'durataInc', 'gittataInc']],
  ['salute', 'Salute', ['conc', 'morte', 'svenire', 'ripetuti', 'durate']],
  ['equip', 'Equipaggiamento', ['addestramento', 'pesante', 'ricarica', 'carico']],
  ['visione', 'Visione e movimento', ['terreno', 'spazioAltrui', 'nonVisto', 'oscurita']],
  ['mostri', 'Mostri', ['leggendarie', 'resleg', 'reazmostri', 'incmostri']],
  ['classi', 'Classi e specie', ['barbaro', 'guerriero', 'monaco', 'paladino', 'ladro', 'halfling', 'bardo', 'chierico', 'ranger', 'stregone', 'warlock']],
  ['privilegi', 'Privilegi', ['proposte', 'passivi']],
];
let aperti = new Set(); try { aperti = new Set(JSON.parse(localStorage.getItem('tv_regGr') || '[]')); } catch (e) { /* niente */ }
const ref = () => doc(db, 'tables', tid, 'regole', 'auto');
// plancia in basso: ognuno decide per sé (Impostazioni → Aspetto, in questo browser). Per il giocatore la sua plancia,
// per il Master la barra delle creature nel loro turno
export const planciaMia = () => { try { return localStorage.getItem('tv_barra') !== '0'; } catch (e) { return true; } };
export function setPlanciaMia(v) { try { if (v) localStorage.removeItem('tv_barra'); else localStorage.setItem('tv_barra', '0'); } catch (e) { /* niente */ } emit('regole'); }
function ui() {
  const box = $('regoleBox'); if (!box) return;
  const riga = k => { const a = AUTO.find(x => x[0] === k); if (!a) return ''; const [, icn, n, d] = a; return '<div class="mi tog regR' + (auto(k) ? ' on' : '') + '" data-auto="' + k + '"><span class="chk"></span>' + ic(icn) + '<span><b>' + n + '</b><small>' + d + '</small></span></div>'; };
  box.innerHTML = GRUPPI.map(([g, n, ks]) => {
    const on = ks.filter(auto).length, tutte = on === ks.length, ap = aperti.has(g);
    return '<div class="regG' + (ap ? ' ap' : '') + '"><div class="regGH"><span class="mi tog regGT' + (tutte ? ' on' : on ? ' mezzo' : '') + '" data-gr="' + g + '" title="' + (tutte ? 'Spegni tutto il gruppo' : 'Accendi tutto il gruppo') + '"><span class="chk"></span></span>' +
      '<button class="regGA" data-apri="' + g + '"><b>' + n + '</b><small>' + (tutte ? 'tutte accese' : on ? on + ' di ' + ks.length + ' accese' : 'tutte spente') + '</small><span class="fr">' + (ap ? '▾' : '▸') + '</span></button></div>' +
      (ap ? '<div class="regGR">' + ks.map(riga).join('') + '</div>' : '') + '</div>';
  }).join('');
  box.querySelectorAll('[data-apri]').forEach(b => {
    b.onclick = () => { const g = b.dataset.apri; if (aperti.has(g)) aperti.delete(g); else aperti.add(g); try { localStorage.setItem('tv_regGr', JSON.stringify([...aperti])); } catch (e) { /* niente */ } ui(); };
  });
  box.querySelectorAll('[data-gr]').forEach(b => {
    b.onclick = () => {
      if (!isGm()) return toast('Le regole del tavolo le sceglie il Master', true);
      const ks = GRUPPI.find(x => x[0] === b.dataset.gr)[2], v = !ks.every(auto);
      setDoc(ref(), Object.fromEntries(ks.map(k => [k, v])), { merge: true }).catch(er => toast(errMsg(er), true));
    };
  });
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
  onSnapshot(ref(), s => { R = s.exists() ? s.data() : {}; OPZ.passivi = auto('passivi'); ['addestramento', 'pesante', 'ricarica', 'carico', 'barbaro', 'guerriero', 'monaco', 'paladino', 'ladro', 'halfling', 'ranger'].forEach(k => { OPZ[k] = auto(k); }); ui(); uiMia(); emit('regole'); }, () => {});
  ui();
}
