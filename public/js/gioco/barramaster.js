// Barra del Master nel turno di una creatura (stile Baldur's Gate 3, come quella dei giocatori in plancia.js):
// ritratto con PF e CA, Azione / Bonus / Reazione e metri di movimento del turno (a mano, come per i giocatori),
// le azioni della creatura dal bestiario (gli attacchi partono come «⚔ Attacca» della scheda: si sceglie il bersaglio
// sulla mappa e il Master vede la carta del tiro), Vantaggio / Svantaggio, Muovi, scheda completa e Fine turno.
// Compare solo al Master, solo in combattimento (il suo, combatGm) e solo quando il turno è di una creatura (pedina con «mon»). Con un
// gruppo (più goblin nello stesso turno) vale la pedina selezionata del gruppo, altrimenti la prima ancora in piedi.
// La finestra dei turni del Master resta com'è.
import { S, isGm, hooks, on, toast, esc, phone } from './stato.js';
import { ICONE } from '../icone.js';
import { turnoKey, turnoToks } from './combattimento.js';
import { loadBest, findMon, attDi } from './bestiario.js';
import { avviaMuovi, fineMuovi, MV } from './movimento.js';
import { isDown } from './pedine.js';
import { itemPic } from './oggettiimg.js';

const svg = (n, sz = 18, col) => '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 512 512" aria-hidden="true"' + (col ? ' style="color:' + col + '"' : '') + '>' + (ICONE[n] || ICONE.oggetti) + '</svg>';
const G = { eco: { key: '', az: false, bo: false, re: false, mv: 0 }, adv: 0, list: [], tok: '' };
let bar = null, tip = null;
const SEZ = [['az', 'Azione', 'az'], ['bo', 'Azione bonus', 'bo'], ['re', 'Reazione', 're'], ['le', 'Azione leggendaria', '']];

// di chi è la barra adesso (o null): una creatura del Master con il turno
function chi() {
  if (!isGm() || phone()) return null;
  const ids = turnoToks(); if (!ids.length) return null;
  const toks = ids.map(id => S.tokens.find(t => t.id === id)).filter(t => t && t.mon);
  if (!toks.length) return null;
  return toks.find(t => t.id === S.selected) || toks.find(t => !isDown(t)) || toks[0];
}
function eco() {
  const k = turnoKey() + '|' + G.tok;
  if (G.eco.key !== k) G.eco = { key: k, az: false, bo: false, re: false, mv: 0 };
  return G.eco;
}
const metriDi = m => { const v = String((m && m.v) || '9').match(/(\d+(?:[.,]\d+)?)\s*m/); return v ? parseFloat(v[1].replace(',', '.')) : 9; };

// le icone: un attacco per ogni azione con «Tiro per Colpire», le altre azioni da leggere (clic = segna l'azione)
function icone(m, t) {
  const out = [];
  SEZ.forEach(([k, lab, ec]) => (m[k] || []).forEach(e => {
    const a = attDi(e), n = String(e.n || '').replace(/\s*\(.*\)$/, '');
    if (a) {
      const dist = /a distanza/i.test(e.d) && !/in mischia/i.test(e.d);
      out.push({ ic: dist ? 'distanza' : 'mischia', pic: /arco|balestr|pugnal|spada|scimitarr|ascia|lancia|mazza|martell|giavellott/i.test(n) ? itemPic({ n }, 30) : '',
        n, act: 'att', a, eco: ec, tip: [['Colpire', (a.bon >= 0 ? '+' : '') + a.bon], ['Danni', (a.dmg || '—') + (a.tipo ? ' ' + a.tipo : '')]], g: lab + ' · clic: scegli il bersaglio sulla mappa' });
    } else if (k !== 'tr') {
      out.push({ ic: /multiattacc/i.test(n) ? 'combattimento' : k === 'bo' ? 'fuoco' : k === 're' ? 'scudo' : 'libri', col: '#c9bca6', n, act: 'usa', eco: ec, d: e.d, g: lab + ' · clic: la usa (segna l\'azione)' });
    }
  }));
  out.push({ ic: 'dadi', col: '#f0c060', n: 'Scheda: prove e tiri salvezza', act: 'scheda', g: 'Apre la scheda della creatura (tiri cliccabili)' });
  return out;
}
function draw() {
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'hudBarGm'; document.body.appendChild(bar);
    bar.addEventListener('click', onAct); bar.addEventListener('mouseover', tipOn); bar.addEventListener('mouseout', tipOff);
  }
  const t = chi(), m = t && findMon(t.mon);
  if (!t || !m) {
    if (!bar.hidden) { bar.hidden = true; bar.innerHTML = ''; document.body.classList.remove('hudGmOn'); if (MV.on && MV.t && MV.t.mon) fineMuovi(); }
    if (t && !m) loadBest().then(() => { if (findMon(t.mon)) draw(); }).catch(() => {});
    return;
  }
  if (G.tok !== t.id) { G.tok = t.id; G.adv = 0; }
  bar.hidden = false; document.body.classList.add('hudGmOn');
  const e = eco(), vel = metriDi(m), resta = Math.max(0, vel - e.mv);
  const cur = Number(t.hp) || 0, mx = Number(t.maxHp) || Number(m.pf) || 1, img = t.img || '';
  const ritratto = '<button class="hbPort" data-act="scheda" title="Scheda della creatura">' + (img ? '<img alt="" src="' + esc(img) + '">' : '<span>' + esc(((t.name || '?').match(/\b\w/g) || ['?']).slice(0, 2).join('').toUpperCase()) + '</span>') + '</button>' +
    '<span class="hbCa" title="Classe armatura">' + esc(String(t.ca || m.ca || '?').replace(/\s.*$/, '')) + '</span>' +
    '<div class="hbHp" title="Punti ferita"><b style="width:' + Math.max(0, Math.min(100, cur / mx * 100)) + '%"></b><span>' + cur + ' / ' + mx + '</span></div>';
  const pip = (k, lab) => '<button class="hbE' + (e[k] ? ' used' : '') + '" data-act="eco:' + k + '" title="' + lab + (e[k] ? ' (usata: clic per ridarla)' : '') + '"><i class="' + k + '"></i>' + lab + '</button>';
  const risorse = '<div class="hbRes"><b class="hbNome">' + esc(t.name || m.n) + '</b>' + pip('az', 'Azione') + pip('bo', 'Bonus') + pip('re', 'Reazione') +
    '<span class="hbMv" title="Movimento rimasto in questo turno">' + svg('passi', 15) + '<u><b style="width:' + (vel ? resta / vel * 100 : 0) + '%"></b></u>' + resta.toLocaleString('it-IT') + ' m</span></div>';
  G.list = icone(m, t);
  const n = Math.max(12, Math.ceil(G.list.length / 12) * 12);
  const cella = (o, i) => o ? '<button class="hbS' + (o.eco && e[o.eco] ? ' spent' : '') + '" data-act="' + o.act + ':' + i + '" data-i="' + i + '" aria-label="' + esc(o.n) + '">' +
    (o.eco ? '<i class="ec ' + o.eco + '"></i>' : '') + (o.pic || svg(o.ic, 28, o.col)) + '</button>' : '<span class="hbS vuota"></span>';
  const griglia = '<div class="hbGrid">' + Array.from({ length: n }, (_, i) => cella(G.list[i], i)).join('') + '</div>';
  const adv = '<div class="hbAdv">' + [[1, 'V', 'Vantaggio'], [0, 'N', 'Normale'], [-1, 'S', 'Svantaggio']].map(([v, l, tt]) => '<button class="' + (G.adv === v ? 'on' : '') + '" data-act="adv:' + v + '" title="' + tt + ' (prossimo attacco)">' + l + '</button>').join('') + '</div>';
  const lato = '<div class="hbSide">' + adv + '<div class="hbRow"><button class="hbR' + (MV.on && MV.t && MV.t.id === t.id ? ' on' : '') + '" data-act="muovi" title="Muovi: le caselle che raggiunge e il percorso (puoi anche trascinarla come sempre)">' + svg('passi', 24) + '</button></div></div>' +
    '<button class="hbEnd" data-act="fine" title="Passa al prossimo nel giro dei turni">' + svg('clessidra', 26) + '<span>Fine turno</span></button>';
  bar.innerHTML = '<div class="hbPortW">' + ritratto + '</div><div class="hbCore">' + risorse + '<div class="hbBar">' + griglia + '</div></div>' + lato;
}
function onAct(ev) {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const [k, a] = b.dataset.act.split(':'), t = chi(); if (!t) return;
  if (tip) tip.hidden = true;
  if (MV.on && k !== 'muovi' && k !== 'eco') fineMuovi();
  if (k === 'eco') { const e = eco(); e[a] = !e[a]; return draw(); }
  if (k === 'adv') { G.adv = Number(b.dataset.act.slice(4)) || 0; return draw(); }
  if (k === 'scheda') return hooks.openSheet && hooks.openSheet(t);
  if (k === 'fine') { if (hooks.passaTurno) hooks.passaTurno(); return; }
  if (k === 'muovi') {
    if (MV.on) { fineMuovi(); return draw(); }
    const m = findMon(t.mon);
    avviaMuovi(t, metriDi(m) - eco().mv, mt => { eco().mv += mt; draw(); });
    return draw();
  }
  const o = G.list[Number(a)]; if (!o) return;
  if (k === 'att') {
    const adv = G.adv; G.adv = 0;
    // l'azione si consuma quando l'attacco parte davvero (bersaglio scelto), non al clic
    if (hooks.attacca) hooks.attacca(t.id, Object.assign({}, o.a, { adv }), true, () => { if (o.eco) { eco()[o.eco] = true; draw(); } });
    return draw();
  }
  if (k === 'usa') { if (o.eco) eco()[o.eco] = true; toast(o.n + (o.d ? ': ' + String(o.d).slice(0, 160) + (String(o.d).length > 160 ? '…' : '') : '')); return draw(); }
}
// dettaglio passandoci sopra (lo stesso riquadro della barra dei giocatori)
function tipOn(ev) {
  const b = ev.target.closest && ev.target.closest('.hbS[data-i]'); if (!b) return;
  const o = G.list[Number(b.dataset.i)]; if (!o) return;
  tip = document.getElementById('hbTip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'hbTip'; document.body.appendChild(tip); }
  const ec = { az: '<i class="ec az"></i> Azione', bo: '<i class="ec bo"></i> Azione bonus', re: '<i class="ec re"></i> Reazione' }[o.eco] || '';
  tip.innerHTML = '<h5>' + esc(o.n) + '</h5>' + (ec ? '<div class="g">' + ec + '</div>' : '') +
    ((o.tip || []).length ? '<hr>' + o.tip.map(([x, v]) => '<div class="l"><span>' + esc(x) + '</span><b>' + esc(v) + '</b></div>').join('') : '') +
    (o.d ? '<hr><div class="g" style="display:block">' + esc(String(o.d).slice(0, 300)) + '</div>' : '') + (o.g ? '<hr><div class="g">' + esc(o.g) + '</div>' : '');
  const r = b.getBoundingClientRect(); tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(innerWidth - 270, r.left + r.width / 2 - 130)) + 'px'; tip.style.bottom = (innerHeight - r.top + 10) + 'px';
}
function tipOff(ev) { if (tip && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest('.hbS[data-i]'))) tip.hidden = true; }

['turno', 'turnoBarra', 'pedine', 'selezione', 'membri'].forEach(e => on(e, draw));
window.addEventListener('resize', draw);
