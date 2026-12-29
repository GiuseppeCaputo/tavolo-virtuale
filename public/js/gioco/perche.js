// Il perché di un tiro: una riga corta che dice cosa il gioco ha applicato da solo (vantaggio, svantaggio e i loro
// motivi, Indebolimento, copertura…). Va nel tiro (campo nota, lo scrive il server) e si vede nel riquadro del tiro,
// nello storico e sulla carta d'attacco del Master. Nessuna dipendenza: si prova anche fuori dal browser.
//   pro / contro = motivi del vantaggio e dello svantaggio; scelto = vantaggio (+1) o svantaggio (−1) scelto a mano;
//   x = livello di Indebolimento (−2 per livello al d20); altro = righe in più (copertura…)
export function notaTiro({ pro = [], contro = [], scelto = 0, x = 0, altro = [] } = {}) {
  const p = pro.filter(Boolean), c = contro.filter(Boolean);
  if (scelto > 0) p.unshift('scelto');
  if (scelto < 0) c.unshift('scelto');
  const uniq = l => [...new Set(l)].join(', ');
  const righe = [];
  if (p.length && c.length) righe.push('Vantaggio (' + uniq(p) + ') e svantaggio (' + uniq(c) + ') si annullano');
  else if (p.length) righe.push('Vantaggio: ' + uniq(p));
  else if (c.length) righe.push('Svantaggio: ' + uniq(c));
  if (x > 0) righe.push('Indebolimento ' + x + ': −' + (2 * x));
  altro.filter(Boolean).forEach(a => righe.push(a));
  return righe.join(' · ').slice(0, 140);
}
