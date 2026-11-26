// Tiri salvezza contro la morte: contatore manuale (3 successi, 3 fallimenti) per pedina.
// Si segna dal menu del tasto destro sulla pedina (il Master su tutte, il giocatore sulla sua).
// Dato pubblico della pedina: ds = { s: 0-3, f: 0-3 }; se è tutto a zero il campo non c'è.
// Niente di automatico: si azzera a mano.
import { esc } from './stato.js';

export function cleanDs(d) {
  if (!d || typeof d !== 'object') return null;
  const c = v => Math.max(0, Math.min(3, Math.round(Number(v) || 0)));
  const o = { s: c(d.s), f: c(d.f) };
  return o.s || o.f ? o : null;
}
export const dsCount = t => { const d = cleanDs(t.ds); return d ? d.s + '✓ ' + d.f + '✗' : ''; };
export function dsState(t) {
  const d = cleanDs(t.ds);
  if (!d) return '';
  if (d.f >= 3) return 'dead';
  if (d.s >= 3) return 'stable';
  return 'saving';
}
// pallini piccoli per la pedina e per la finestra del combattimento
export function dsHTML(t) {
  const d = cleanDs(t.ds);
  if (!d) return '';
  const st = dsState(t);
  const tip = st === 'dead' ? 'Morto' : st === 'stable' ? 'Stabile' : 'Tiri contro la morte: ' + d.s + ' successi, ' + d.f + ' fallimenti';
  let h = '';
  for (let i = 0; i < 3; i++) h += '<i class="s' + (i < d.s ? ' on' : '') + '"></i>';
  h += '<b></b>';
  for (let i = 0; i < 3; i++) h += '<i class="f' + (i < d.f ? ' on' : '') + '"></i>';
  return '<span class="dsPips ' + st + '" title="' + esc(tip) + '">' + h + '</span>';
}
// sottomenu: 3 pallini verdi (successi), 3 rossi (fallimenti), Azzera
export function renderDsEd(box, t, change) {
  const d = cleanDs(t.ds) || { s: 0, f: 0 }, st = dsState(t);
  const row = (k, label) => {
    let h = '<div class="dsRow"><span class="dsLbl">' + label + '</span>';
    for (let i = 1; i <= 3; i++) h += '<button class="dsDot ' + k + (i <= d[k] ? ' on' : '') + '" data-k="' + k + '" data-n="' + i + '" title="' + i + '"></button>';
    return h + '</div>';
  };
  box.innerHTML = row('s', 'Successi') + row('f', 'Fallimenti') +
    '<div class="dsState">' + (st === 'dead' ? '💀 Morto' : st === 'stable' ? '💚 Stabile' : '&nbsp;') + '</div>' +
    '<button class="btn dsReset"' + (d.s || d.f ? '' : ' disabled') + '>Azzera</button>' +
    '<div class="dsHint">Clicca un pallino per segnarlo; cliccando l\'ultimo segnato lo togli.</div>';
  box.querySelectorAll('.dsDot').forEach(b => b.onclick = () => {
    const k = b.dataset.k, n = Number(b.dataset.n), nd = Object.assign({}, d);
    nd[k] = d[k] === n ? n - 1 : n;
    change({ ds: nd });
  });
  box.querySelector('.dsReset').onclick = () => change({ ds: { s: 0, f: 0 } });
}
