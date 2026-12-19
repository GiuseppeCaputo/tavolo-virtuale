// «Verifica scheda»: controlla una scheda già fatta con le regole 2024 (SRD 5.2.1) ed elenca errori, avvisi e
// mancanze, ognuno con «Vai a sistemarlo» (porta al campo della scheda in Modifica). Non cambia niente da solo:
// l'unica eccezione è «Aggiungi i privilegi mancanti», che il giocatore preme di persona.
import { toast, esc } from './stato.js';
import * as R from './regole.js';
import { W, touch, render, win } from './scheda.js';
import { catalogoIncantesimi } from './incantesimi.js';
import { strengthShort } from './equipaggiamento.js';

const D = { liv: null, inc: [], eq: null };
let box = null;
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const AB = R.ABIL.map(a => a[0]);
const nomeClasse = n => Object.keys(R.CLASSES).find(k => R.CLASSES[k] === R.classInfo(n)) || '';
const maxLvInc = (n, l) => (['Paladino', 'Ranger'].includes(n) ? (l < 1 ? 0 : l <= 4 ? 1 : l <= 8 ? 2 : l <= 12 ? 3 : l <= 16 ? 4 : 5) : n === 'Warlock' ? Math.min(5, Math.ceil(l / 2)) : Math.min(9, Math.ceil(l / 2)));
const norm = t => String(t || '').toLowerCase().replace(/[^a-zàèéìòù0-9]+/g, ' ').trim();

// [{ g: 'err'|'avv'|'info', t: testo, vai: { tab, k } , fix? }]
export function controlli(s) {
  const out = [], add = (g, t, vai, fix) => out.push({ g, t, vai, fix });
  const cls = (s.classes || []).filter(c => String(c.n || '').trim());
  if (!String(s.nome || '').trim()) add('info', 'Il personaggio non ha un nome', { k: 'nome' });
  if (!cls.length) { add('err', 'Manca la classe', { k: 'classes.0.n' }); return out; }
  cls.forEach((c, i) => { if (!nomeClasse(c.n)) add('avv', '«' + c.n + '» non è una classe dell\'SRD: i controlli automatici di questa classe non si possono fare', { k: 'classes.' + i + '.n' }); });
  if (!String(s.specie || '').trim()) add('info', 'Manca la specie', { k: 'specie' });
  if (!String(s.bg || '').trim()) add('info', 'Manca il background', { k: 'bg' });
  // caratteristiche
  const ab = AB.map(a => num(s.ab[a]));
  if (ab.every(v => v === 10)) add('err', 'Le caratteristiche sono tutte 10: sembrano non compilate', { k: 'ab.for' });
  AB.forEach(a => { const v = num(s.ab[a]); if (v < 1 || v > 30) add('err', R.ABIL_NAME[a] + ' ' + v + ': deve stare tra 1 e 30', { k: 'ab.' + a }); else if (v > 20 && !(v <= 25 && ((['for', 'cos'].includes(a) && R.ha(s, 'Campione primordiale')) || (['des', 'sag'].includes(a) && R.ha(s, 'Corpo e mente'))))) add('avv', R.ABIL_NAME[a] + ' ' + v + ': oltre 20 solo con un Dono epico o un oggetto magico', { k: 'ab.' + a }); });
  const tot = ab.reduce((t, v) => t + v, 0);
  if (R.level(s) <= 3 && tot > 84) add('avv', 'Totale delle caratteristiche ' + tot + ': alto per un personaggio di livello ' + R.level(s) + ' (la serie standard col background fa 75)', { k: 'ab.for' });
  // tiri salvezza della prima classe
  const ci = R.classInfo(cls[0].n);
  if (ci && Object.values(s.sv || {}).some(Boolean)) {
    const segnati = AB.filter(a => s.sv[a]).sort().join(), giusti = ci.sv.slice().sort().join();
    if (segnati !== giusti) add('avv', 'Tiri salvezza segnati: ' + (AB.filter(a => s.sv[a]).map(a => R.ABIL_NAME[a]).join(', ') || 'nessuno') + '. Il ' + nomeClasse(cls[0].n) + ' ha competenza in ' + ci.sv.map(a => R.ABIL_NAME[a]).join(' e '), { k: 'sv' });
  }
  // multiclasse: requisiti
  if (cls.length > 1 && D.liv) cls.forEach(c => { const d = D.liv.classi[nomeClasse(c.n)]; if (d && !d.req.every(g => g.some(a => num(s.ab[a]) >= 13))) add('avv', 'Multiclasse: per ' + nomeClasse(c.n) + ' servono ' + d.req.map(g => g.map(a => R.ABIL_NAME[a]).join(' o ')).join(' e ') + ' 13', { k: 'ab.' + d.req[0][0] }); });
  // abilità
  const nsk = R.SKILLS.filter(x => num(s.sk[x[0]]) >= 1).length;
  if (nsk < 4) add('avv', 'Solo ' + nsk + ' abilità con competenza: di solito sono almeno 4 (2 dal background e 2 o più dalla classe)', { k: 'sk' });
  // CA
  const a = s.ac || {};
  if ((a.mode || 'manual') === 'manual' && (num(a.manual) || 10) === 10 && !a.shield) add('avv', 'La CA è 10 scritta a mano: scegli l\'armatura (o il calcolo senza armatura) e si calcola da sola', { k: 'ac.mode' });
  if (a.mode === 'heavy' && !/pesant/i.test((s.prof || {}).arm || '')) add('avv', 'Indossa un\'armatura pesante senza averne la competenza', { k: 'ac.mode' });
  if (a.mode === 'medium' && !/medi/i.test((s.prof || {}).arm || '')) add('avv', 'Indossa un\'armatura media senza averne la competenza', { k: 'ac.mode' });
  if (a.shield && !/scud/i.test((s.prof || {}).arm || '')) add('avv', 'Usa uno scudo senza averne la competenza', { k: 'ac.shield' });
  if (a.mode === 'barb' && !cls.some(c => nomeClasse(c.n) === 'Barbaro')) add('avv', 'Difesa senza armatura da barbaro, ma non è un barbaro', { k: 'ac.mode' });
  if (a.mode === 'monk' && !cls.some(c => nomeClasse(c.n) === 'Monaco')) add('avv', 'Difesa senza armatura da monaco, ma non è un monaco', { k: 'ac.mode' });
  if (s.hp && s.hp.auto === false) add('info', 'I punti ferita massimi sono scritti a mano (' + num(s.hp.manual) + '); calcolati sarebbero ' + R.hpMax(Object.assign({}, s, { hp: Object.assign({}, s.hp, { auto: true }) })), { k: 'hp.auto' });
  // sottoclasse e privilegi
  cls.forEach((c, i) => {
    const n = nomeClasse(c.n), d = D.liv && D.liv.classi[n]; if (!d) return;
    const lv = num(c.lv);
    if (lv >= 3 && !String(c.sub || '').trim()) add('avv', n + ' di livello ' + lv + ' senza sottoclasse (si sceglie al 3°)', { k: 'classes.' + i + '.sub' });
    const nomi = new Set((s.featList || []).map(f => norm(f.n)));
    const ha = p => nomi.has(norm(p.n)) || [...nomi].some(x => x.startsWith(norm(p.n)) || norm(p.n).startsWith(x) && x.length > 6);
    const sub = d.sub && norm(c.sub) === norm(d.sub.n) ? d.sub.priv : [];
    const mancano = d.priv.concat(sub).filter(p => p.lv <= lv && !/^Sottoclasse|^Aumento dei punteggi|^Dono epico/.test(p.n) && !ha(p));
    if (mancano.length) add('info', n + ': nella scheda mancano ' + mancano.length + ' privilegi (' + mancano.slice(0, 5).map(p => p.n).join(', ') + (mancano.length > 5 ? '…' : '') + ')', { tab: 'main', k: 'featList' },
      { testo: 'Aggiungi i privilegi mancanti', fa: sc => mancano.forEach(p => sc.featList.push({ n: p.n, src: n + ' ' + p.lv, d: p.d })) });
    const asi = d.asi.filter(l => l <= lv).length + (lv >= 19 ? 1 : 0);
    const presi = (s.featList || []).filter(f => /Aumento dei punteggi|talento (Generale|Dono epico|Stile)/i.test(f.n + ' ' + (f.src || '')) && new RegExp(n, 'i').test(f.src || '')).length;
    if (asi && presi < asi) add('info', n + ' ' + lv + ': ha diritto a ' + asi + ' aumenti di caratteristica o talenti; nella scheda ne risultano ' + presi + ' (se li hai già sommati alle caratteristiche, ignora)', { tab: 'main', k: 'featList' });
  });
  // incantesimi
  const lista = (s.spell || {}).list || [];
  if (lista.some(x => x.kind === 'atk' || x.kind === 'save') && !R.spellAb(s)) add('err', 'Ci sono incantesimi con tiro per colpire o tiro salvezza ma manca la caratteristica da incantatore', { tab: 'spells', k: 'spell.ab' });
  const caster = cls.map(c => [nomeClasse(c.n), num(c.lv)]).filter(([n]) => D.liv && D.liv.classi[n] && D.liv.classi[n].lista);
  if (caster.length === 1 && cls.length === 1) {
    const [n, lv] = caster[0], d = D.liv.classi[n];
    // quelli che l'app aggiunge da specie, talenti, sottoclasse o Arcanum hanno la nota tra parentesi in testa e non contano
    const extra = (s.featList || []).some(f => /^Ordine (divino: Taumaturgo|primordiale: Mago)/.test(f.n)) ? 1 : 0;
    const tr = lista.filter(x => !num(x.lv) && !/^\(/.test(x.d || '')).length, maxTr = num((d.trucchetti || [])[lv - 1]) + extra;
    const prep = lista.filter(x => num(x.lv) && x.prep && !/^\(/.test(x.d || '')).length, maxPrep = num((d.prep || [])[lv - 1]);
    if (maxTr && tr > maxTr) add('avv', 'Trucchetti: ' + tr + ', un ' + n + ' di livello ' + lv + ' ne conosce ' + maxTr, { tab: 'spells', k: 'spell' });
    if (maxPrep && prep > maxPrep) add('avv', 'Incantesimi preparati: ' + prep + ', un ' + n + ' di livello ' + lv + ' ne prepara ' + maxPrep, { tab: 'spells', k: 'spell' });
    const alti = lista.filter(x => num(x.lv) > maxLvInc(n, lv) && !/Arcanum/.test(x.d || ''));
    if (alti.length) add('avv', 'Incantesimi di livello troppo alto per un ' + n + ' ' + lv + ': ' + alti.map(x => x.n + ' (' + x.lv + '°)').join(', '), { tab: 'spells', k: 'spell' });
  }
  // carico e Forza per l'armatura
  if (strengthShort(s)) add('info', 'L\'armatura richiede più Forza: la velocità scende di 3 m', { k: 'ac.mode' });
  return out;
}

export async function apriVerifica() {
  if (!W.s) return;
  try {
    if (!D.liv) D.liv = await fetch('data/livelli_it.json').then(r => r.json());
    D.inc = await catalogoIncantesimi();
  } catch (e) { D.liv = null; }
  box = document.getElementById('vfWin');                 // finestra sua: non quella di «Sali di livello»
  if (!box) { box = document.createElement('div'); box.id = 'vfWin'; box.setAttribute('role', 'dialog'); document.body.appendChild(box); }
  box.hidden = false; disegna();
}
function disegna() {
  const l = controlli(W.s), n = g => l.filter(x => x.g === g).length;
  const ico = { err: '⛔', avv: '⚠', info: 'ℹ' };
  box.innerHTML = '<div class="crIn vfIn"><div class="crHead"><b>Verifica scheda · ' + esc(W.s.nome || '') + '</b><span class="muted small">' + n('err') + ' errori · ' + n('avv') + ' avvisi · ' + n('info') + ' note</span><button class="cbIcon" data-vx title="Chiudi">✕</button></div>' +
    '<div class="crMain vfMain">' + (l.length ? '<ul class="vfL">' + l.map((x, i) => '<li class="vf' + x.g + '"><span class="vfI">' + ico[x.g] + '</span><span class="vfT">' + esc(x.t) + '</span>' +
      (x.fix ? '<button class="btn small pri" data-vfix="' + i + '">' + esc(x.fix.testo) + '</button>' : '') + (x.vai ? '<button class="btn small" data-vvai="' + i + '">Vai a sistemarlo</button>' : '') + '</li>').join('') + '</ul>'
      : '<p class="crOkT">✓ Nessun problema trovato: la scheda rispetta le regole.</p>') +
    '<p class="small muted">La verifica non cambia niente da sola. Controlla le regole 2024 dell\'SRD: con contenuti del Manuale scritti a mano alcune note possono non valere.</p></div></div>';
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.vx !== undefined) { box.hidden = true; box.onclick = null; return; }
    const x = l[Number(b.dataset.vfix ?? b.dataset.vvai)]; if (!x) return;
    if (b.dataset.vfix !== undefined) { x.fix.fa(W.s); touch(); render(); toast('Fatto'); return disegna(); }
    box.hidden = true; box.onclick = null; vai(x.vai);
  };
}
// porta al campo: Modifica, la pagina giusta, il campo che lampeggia
function vai(v) {
  W.mode = 'edit'; W.tab = v.tab || (String(v.k).startsWith('spell') ? 'spells' : 'main'); render();
  setTimeout(() => {
    const el = win.querySelector('[data-k="' + v.k + '"]') || win.querySelector('[data-k^="' + v.k + '"]') || win.querySelector('[data-sec="' + v.k + '"]');
    if (!el) return;
    const blocco = el.closest('.shPanel, .shRowF, label') || el;
    blocco.scrollIntoView({ block: 'center', behavior: 'smooth' }); blocco.classList.add('crFlash'); setTimeout(() => blocco.classList.remove('crFlash'), 1800);
    if (el.focus) el.focus();
  }, 80);
}
