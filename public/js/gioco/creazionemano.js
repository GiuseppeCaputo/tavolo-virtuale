// Moduli della creazione guidata per scrivere a mano specie, background e talenti che non sono nell'SRD
// (creazione.js). Le voci seguono l'ordine del riquadro del Manuale, ognuna con dove trovarla, un esempio e la spunta
// verde quando è a posto; gli errori si vedono subito e in fondo c'è l'anteprima. Lo stato del modulo è in F, così
// un ridisegno della finestra non perde quello che si è scritto.
import { esc } from './stato.js';
import * as R from './regole.js';

export const F = { tipo: '', d: null };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const AB = R.ABIL.map(a => a[0]);
const SKN = Object.fromEntries(R.SKILLS.map(([k, n]) => [k, n]));
const talNuovo = () => ({ n: '', d: '', pfOn: false, pf: 2, skOn: false, nsk: 1, alert: false });

export function apriForm(tipo) {
  F.tipo = tipo;
  F.d = tipo === 'bg' ? { n: '', car: [], tal: '', t: talNuovo(), sk1: '', sk2: '', str: '', eq: [], eqN: '', eqQ: 1, mo: '' }
    : tipo === 'specie' ? { n: '', taglia: 'Media', vel: '9', scuro: '0', tratti: [{ n: '', d: '' }], d: '' }
      : talNuovo();
}
export const chiudiForm = () => { F.tipo = ''; F.d = null; };

/* ---------- controlli ---------- */
// sezioni a posto e problemi, per il tipo di modulo aperto. ctx: { esiste(n), talenti, catalogo:Set }
export function stato(ctx) {
  const d = F.d, ok = {}, pb = [];
  const nome = (k, x, cosa) => { const n = String(x || '').trim(); if (!n) pb.push('Scrivi il nome ' + cosa); else if (ctx.esiste(n)) pb.push('«' + n + '» c\'è già: scegli un altro nome'); else ok[k] = true; };
  const tal = (k, t) => {
    nome(k, t.n, 'del talento');
    if (t.skOn && !(num(t.nsk) > 0)) { pb.push('Talento: quante abilità dà?'); ok[k] = false; }
    if (!t.pfOn && !t.skOn && !t.alert && !String(t.d).trim()) { pb.push('Talento: spunta un effetto o scrivi cosa fa'); ok[k] = false; }
  };
  if (F.tipo === 'bg') {
    nome(1, d.n, 'del background');
    if (d.car.length === 3) ok[2] = true; else pb.push('Scegli 3 caratteristiche (' + d.car.length + ' su 3)');
    if (d.tal === '__nuovo') tal(3, d.t); else if (d.tal) ok[3] = true; else pb.push('Scegli il talento');
    if (d.sk1 && d.sk2 && d.sk1 !== d.sk2) ok[4] = true; else pb.push(d.sk1 && d.sk1 === d.sk2 ? 'Le due abilità devono essere diverse' : 'Scegli le due abilità');
    ok[5] = !!String(d.str).trim(); if (!ok[5]) pb.push('Scrivi lo strumento (o «nessuno»)');
    const ign = d.eq.filter(([n]) => !ctx.catalogo.has(n)).map(x => x[0]);
    ok[6] = d.eq.length > 0; if (!ok[6]) pb.push('Aggiungi l\'equipaggiamento dell\'opzione A');
    if (ign.length) pb.push('Non nel catalogo (peso 0, non diventano attacchi): ' + ign.join(', '));
  } else if (F.tipo === 'specie') {
    nome(1, d.n, 'della specie');
    ok[2] = true;
    const v = num(String(d.vel).replace(',', '.')); if (v > 0 && v <= 30) ok[3] = true; else pb.push('Velocità tra 1,5 e 30 metri');
    const tr = d.tratti.filter(t => String(t.n).trim());
    if (tr.length) ok[4] = true; else pb.push('Aggiungi almeno un tratto');
    if (d.tratti.some(t => !String(t.n).trim() && String(t.d).trim())) pb.push('Un tratto ha la descrizione ma non il nome');
  } else if (F.tipo === 'talento') tal(1, d);
  return { ok, pb: pb.filter(x => !/^Non nel catalogo/.test(x)), avvisi: pb.filter(x => /^Non nel catalogo/.test(x)) };
}

/* ---------- disegno ---------- */
const sez = (k, ok, titolo, dove, es, corpo) => '<div class="crSez' + (ok ? ' ok' : '') + '" data-sez="' + k + '"><div class="crSezT"><span class="crSezI">' + (ok ? '✓' : k) + '</span>' + titolo + '</div>' +
  (dove ? '<p class="crDove">' + dove + (es ? ' <span class="crEs">Esempio: ' + es + '</span>' : '') + '</p>' : '') + corpo + '</div>';
const inp = (f, v, ph, extra) => '<input data-f="' + f + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '>';
const sel = (f, v, opz, redraw) => '<select data-f="' + f + '"' + (redraw ? ' data-ridisegna' : '') + '>' + opz.map(([k, l]) => '<option value="' + esc(k) + '"' + (String(k) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
const spunta = (f, on, testo) => '<label class="crChk"><input type="checkbox" data-f="' + f + '" data-ridisegna' + (on ? ' checked' : '') + '> ' + testo + '</label>';
function effettiTalento(pre, t) {
  return '<div class="crEff"><p class="small">Cosa fa nel gioco? Spunta quello che dice il Manuale; il resto scrivilo sotto e lo applichi tu al tavolo.</p>' +
    '<p>' + spunta(pre + 'pfOn', t.pfOn, 'Aumenta i punti ferita massimi') + (t.pfOn ? ' di ' + sel(pre + 'pf', t.pf, [['1', '+1'], ['2', '+2']]) + ' per livello' : '') + '</p>' +
    '<p>' + spunta(pre + 'skOn', t.skOn, 'Dà competenza in abilità a scelta') + (t.skOn ? ': ' + sel(pre + 'nsk', t.nsk, [['1', '1'], ['2', '2'], ['3', '3']]) : '') + '</p>' +
    '<p>' + spunta(pre + 'alert', t.alert, 'Aggiunge il bonus di competenza all\'iniziativa') + '</p>' +
    '<p><label>Descrizione<textarea data-f="' + pre + 'd" rows="2" maxlength="1800" placeholder="Copia qui con parole tue cosa fa il talento">' + esc(t.d) + '</textarea></label></p></div>';
}
// ctx: { talenti:[{n}], nomiCatalogo:[...], esiste, catalogo }
export function formHtml(ctx) {
  if (!F.tipo) return '';
  const d = F.d, st = stato(ctx), o = st.ok;
  let corpo = '';
  if (F.tipo === 'bg') {
    corpo = sez(1, o[1], 'Nome', 'Il titolo del riquadro del background nel Manuale.', 'Soldato', inp('n', d.n, 'Contadino', ' maxlength="60"')) +
      sez(2, o[2], 'Punteggi di caratteristica <span class="muted small" data-conta>(' + d.car.length + ' su 3)</span>', 'Nel Manuale: «Punteggi di caratteristica: …». Sono le tre a cui potrai dare +2/+1 o +1/+1/+1.', 'Forza, Destrezza, Costituzione',
        '<p>' + AB.map(a => '<button class="crChip' + (d.car.includes(a) ? ' on' : '') + '" data-fa="car:' + a + '">' + R.ABIL_NAME[a] + '</button>').join('') + '</p>') +
      sez(3, o[3], 'Talento', 'Nel Manuale: «Talento: …». Se il nome è nell\'elenco sceglilo; se no scegli «Non c\'è: lo scrivo».', 'Aggressore selvaggio',
        sel('tal', d.tal, [['', '— scegli —']].concat(ctx.talenti.map(t => [t.n, t.n])).concat([['__nuovo', 'Non c\'è: lo scrivo']]), true) +
        (d.tal === '__nuovo' ? '<p><label>Nome del talento ' + inp('t.n', d.t.n, 'Robusto', ' maxlength="60"') + '</label></p>' + effettiTalento('t.', d.t) : '')) +
      sez(4, o[4], 'Competenze nelle abilità', 'Nel Manuale: «Competenze nelle abilità: …» (sono due).', 'Atletica e Intimidire',
        '<p>' + sel('sk1', d.sk1, [['', '— prima abilità —']].concat(R.SKILLS.map(x => [x[0], x[1]]))) + ' ' + sel('sk2', d.sk2, [['', '— seconda abilità —']].concat(R.SKILLS.map(x => [x[0], x[1]]))) + '</p>') +
      sez(5, o[5], 'Competenza negli strumenti', 'Nel Manuale: «Competenza negli strumenti: …».', 'Scorte da calligrafo', inp('str', d.str, 'Strumenti da falegname', ' maxlength="60"')) +
      sez(6, o[6], 'Equipaggiamento', 'Nel Manuale: «Equipaggiamento: scegli A o B». Qui scrivi l\'opzione A, un oggetto alla volta; l\'opzione B (50 mo) c\'è già.', 'Lancia, Arco corto, 20 Frecce… e 14 mo',
        '<datalist id="crCatList">' + ctx.nomiCatalogo.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
        '<p>' + inp('eqN', d.eqN, 'Scrivi: «Fal…» → Falcetto', ' list="crCatList" maxlength="60"') + ' × <input data-f="eqQ" type="number" min="1" max="99" value="' + esc(d.eqQ) + '" style="width:60px"> <button class="btn small" data-fa="eqAdd">Aggiungi</button></p>' +
        (d.eq.length ? '<ul class="crEqL">' + d.eq.map(([n, q], i) => '<li>' + (q > 1 ? q + ' × ' : '') + esc(n) + (ctx.catalogo.has(n) ? '' : ' <span class="crWarn" title="Non nel catalogo: peso 0, non diventa un attacco">⚠ non nel catalogo</span>') + ' <button class="cbIcon" data-fa="eqDel:' + i + '" title="Togli">✕</button></li>').join('') + '</ul>' : '') +
        '<p><label>Monete d\'oro dell\'opzione A ' + '<input data-f="mo" type="number" min="0" max="999" value="' + esc(d.mo) + '" placeholder="0" style="width:70px"></label></p>');
  } else if (F.tipo === 'specie') {
    corpo = sez(1, o[1], 'Nome', 'Il titolo della specie nel Manuale.', 'Nano', inp('n', d.n, 'Aasimar', ' maxlength="60"')) +
      sez(2, o[2], 'Taglia', 'Nel Manuale: «Taglia: …». Alcune specie fanno scegliere tra Media e Piccola.', 'Media',
        sel('taglia', d.taglia, [['Media', 'Media'], ['Piccola', 'Piccola'], ['Media,Piccola', 'Media o Piccola (si sceglie)']])) +
      sez(3, o[3], 'Velocità e sensi', 'Nel Manuale: «Velocità: … m». Se tra i tratti c\'è Scurovisione, segna la distanza.', 'Velocità 9 m, Scurovisione 18 m',
        '<p>Velocità ' + sel('vel', d.vel, [['7.5', '7,5 m'], ['9', '9 m'], ['10.5', '10,5 m'], ['12', '12 m']]) + ' · Scurovisione ' + sel('scuro', d.scuro, [['0', 'no'], ['18', '18 m'], ['36', '36 m']]) + '</p>') +
      sez(4, o[4], 'Tratti', 'Nel Manuale: ogni tratto ha un nome in grassetto e una descrizione. Aggiungili uno alla volta, con parole tue.', 'Resilienza nanica: resistenza ai danni da veleno',
        d.tratti.map((t, i) => '<div class="crTr">' + inp('tratti.' + i + '.n', t.n, 'Nome del tratto', ' maxlength="60"') + '<textarea data-f="tratti.' + i + '.d" rows="2" maxlength="300" placeholder="Cosa fa">' + esc(t.d) + '</textarea>' +
          (d.tratti.length > 1 ? '<button class="cbIcon" data-fa="trDel:' + i + '" title="Togli">✕</button>' : '') + '</div>').join('') +
        (d.tratti.length < 12 ? '<p><button class="btn small" data-fa="trAdd">+ aggiungi tratto</button></p>' : ''));
  } else {
    corpo = sez(1, o[1], 'Nome e cosa fa', 'Nel Manuale: il nome del talento e la sua descrizione.', 'Robusto: +2 punti ferita massimi per livello',
      inp('n', d.n, 'Robusto', ' maxlength="60"') + effettiTalento('', d));
  }
  const titolo = F.tipo === 'bg' ? 'Nuovo background' : F.tipo === 'specie' ? 'Nuova specie' : 'Nuovo talento';
  const tot = F.tipo === 'bg' ? 6 : F.tipo === 'specie' ? 4 : 1;
  return '<div class="crBox crForm" data-anc="form"><div class="crFormH"><b>' + titolo + ' scritto a mano</b><span class="muted small" data-fatti>' + Object.values(o).filter(Boolean).length + ' di ' + tot + ' a posto</span></div>' +
    '<p class="small muted">' + (F.tipo === 'talento' ? 'Apri il Manuale alla pagina del talento.' : 'Apri il Manuale alla pagina ' + (F.tipo === 'bg' ? 'del background' : 'della specie') + ': trovi le stesse voci, nello stesso ordine. Copiale una alla volta.') + ' Quello che salvi resta nel tuo account.</p>' +
    corpo + '<div class="crSez crAnt"><div class="crSezT"><span class="crSezI">👁</span>Anteprima</div><div data-anteprima>' + anteprima() + '</div></div>' +
    '<p class="crFMsg" data-fmsg>' + messaggio(st) + '</p>' +
    '<p><button class="btn pri" data-salvamio="' + F.tipo + '">Salva</button> <button class="btn" data-annullaform>Annulla</button></p></div>';
}
const messaggio = st => st.pb.length ? '⚠ ' + esc(st.pb[0]) + (st.pb.length > 1 ? ' <span class="muted">(e altre ' + (st.pb.length - 1) + ')</span>' : '') : st.avvisi.length ? '<span class="crWarn">⚠ ' + esc(st.avvisi[0]) + '</span>' : '<span class="crOkT">✓ Tutto a posto: puoi salvare</span>';
function anteprima() {
  const d = F.d;
  if (F.tipo === 'bg') {
    const t = d.tal === '__nuovo' ? d.t.n : d.tal;
    return '<b>' + esc(d.n || 'Nome') + '</b><small>' + esc([d.car.map(a => R.ABIL_NAME[a]).join(', ') || '— caratteristiche', t || '— talento', [d.sk1, d.sk2].filter(Boolean).map(k => SKN[k]).join(', ') || '— abilità'].join(' · ')) +
      '<br>Strumento: ' + esc(d.str || '—') + ' · A: ' + esc(d.eq.map(([n, q]) => (q > 1 ? q + ' ' : '') + n).concat(num(d.mo) ? [num(d.mo) + ' mo'] : []).join(', ') || '—') + ' · B: 50 mo</small>';
  }
  if (F.tipo === 'specie') return '<b>' + esc(d.n || 'Nome') + '</b><small>' + esc(d.taglia.replace(',', '/') + ' · ' + String(d.vel).replace('.', ',') + ' m' + (num(d.scuro) ? ' · scurovisione ' + d.scuro + ' m' : '')) + '<br>' + d.tratti.filter(t => t.n).map(t => '<b>' + esc(t.n) + '</b>' + (t.d ? ': ' + esc(t.d) : '')).join('<br>') + '</small>';
  const ef = [d.pfOn && '+' + d.pf + ' PF per livello', d.skOn && d.nsk + ' abilità a scelta', d.alert && 'competenza all\'iniziativa'].filter(Boolean);
  return '<b>' + esc(d.n || 'Nome') + '</b><small>' + esc(ef.join(' · ') || 'nessun effetto automatico') + (d.d ? '<br>' + esc(d.d) : '') + '</small>';
}
// dopo una digitazione: spunte, conteggio, messaggio e anteprima senza ridisegnare i campi (il cursore resta)
export function aggiorna(root, ctx) {
  const f = root.querySelector('.crForm'); if (!f || !F.tipo) return;
  const st = stato(ctx);
  f.querySelectorAll('[data-sez]').forEach(s => { const ok = !!st.ok[s.dataset.sez]; s.classList.toggle('ok', ok); const i = s.querySelector('.crSezI'); if (i) i.textContent = ok ? '✓' : s.dataset.sez; });
  const tot = f.querySelectorAll('[data-sez]').length, n = f.querySelector('[data-fatti]'); if (n) n.textContent = Object.values(st.ok).filter(Boolean).length + ' di ' + tot + ' a posto';
  const m = f.querySelector('[data-fmsg]'); if (m) m.innerHTML = messaggio(st);
  const a = f.querySelector('[data-anteprima]'); if (a) a.innerHTML = anteprima();
}

/* ---------- eventi ---------- */
// un campo data-f="a.b.c" → F.d.a.b.c
export function input(el) {
  const path = el.dataset.f.split('.'); let o = F.d;
  for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  o[path[path.length - 1]] = el.type === 'checkbox' ? el.checked : el.value;
}
// un pulsante data-fa: true se la finestra va ridisegnata
export function azione(a) {
  const d = F.d, [k, v] = a.split(':');
  if (k === 'car') { const i = d.car.indexOf(v); if (i >= 0) d.car.splice(i, 1); else if (d.car.length < 3) d.car.push(v); else { d.car.shift(); d.car.push(v); } }
  else if (k === 'eqAdd') {
    const n = String(d.eqN).trim(); if (!n) return false;
    const q = Math.max(1, Math.min(99, Math.round(num(d.eqQ)) || 1)), x = d.eq.find(e => e[0].toLowerCase() === n.toLowerCase());
    if (x) x[1] += q; else if (d.eq.length < 20) d.eq.push([n.slice(0, 60), q]);
    d.eqN = ''; d.eqQ = 1;
  } else if (k === 'eqDel') d.eq.splice(Number(v), 1);
  else if (k === 'trAdd') d.tratti.push({ n: '', d: '' });
  else if (k === 'trDel') d.tratti.splice(Number(v), 1);
  return true;
}
// documenti da salvare (users/{uid}/origini): [talento nuovo?, voce] oppure { errore }
export function documenti(ctx) {
  const st = stato(ctx); if (st.pb.length) return { errore: st.pb[0] };
  const d = F.d, ts = Date.now();
  const talento = t => ({ tipo: 'talento', n: String(t.n).trim(), d: String(t.d || '').trim(), pf: t.pfOn ? num(t.pf) : 0, sk: t.skOn ? num(t.nsk) : 0, alert: !!t.alert, rip: false, ts });
  if (F.tipo === 'talento') return { docs: [talento(d)] };
  if (F.tipo === 'specie') {
    return { docs: [{ tipo: 'specie', n: d.n.trim(), taglia: d.taglia.split(','), vel: num(String(d.vel).replace(',', '.')), scuro: num(d.scuro),
      tratti: d.tratti.filter(t => String(t.n).trim()).map(t => ({ n: String(t.n).trim().slice(0, 60), d: String(t.d || '').trim().slice(0, 300) })), ts }] };
  }
  const nuovo = d.tal === '__nuovo' ? talento(d.t) : null;
  return { docs: [nuovo, { tipo: 'background', n: d.n.trim(), car: d.car.slice(), talento: nuovo ? nuovo.n : d.tal, sk: [d.sk1, d.sk2], str: String(d.str).trim(), eq: d.eq.map(x => x.slice()), mo: Math.max(0, num(d.mo)), oro: 50, ts }].filter(Boolean) };
}
