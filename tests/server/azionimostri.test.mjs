// Lettura delle azioni del bestiario (public/js/gioco/azionimostri.js) su tutte le creature SRD
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { azioniDi, tsMostro } from '../../public/js/gioco/azionimostri.js';

const B = JSON.parse(fs.readFileSync(new URL('../../public/data/bestiario_it.json', import.meta.url)));
const mon = id => B.find(m => m.id === id);

test('quasi tutto si capisce', () => {
  let att = 0, dmg = 0, multi = 0, multiOk = 0, ts = 0;
  for (const m of B) for (const a of azioniDi(m)) {
    if (a.tipo === 'att') { att++; if (a.att.dmg) dmg++; }
    if (a.tipo === 'multi') { multi++; if (a.passi) multiOk++; }
    if (a.tipo === 'ts') ts++;
  }
  assert.ok(att >= 430 && dmg / att > 0.98, 'attacchi ' + att + ', con danni ' + dmg);
  assert.ok(multiOk / multi > 0.97, 'multiattacchi ' + multiOk + '/' + multi);
  assert.ok(ts >= 170, 'tiri salvezza ' + ts);
});
test('troll: multiattacco di tre Squarciare, portata 3 m', () => {
  const az = azioniDi(mon('troll')), sq = az.find(a => a.n === 'Squarciare'), mu = az.find(a => a.tipo === 'multi');
  assert.deepEqual([sq.att.bon, sq.att.dmg, sq.att.tipo, sq.att.portata, sq.att.mischia], [7, '2d6+4', 'taglienti', 3, true]);
  assert.equal(mu.passi.length, 3);
  assert.ok(mu.passi.every(p => p.scelte.length === 1 && az[p.scelte[0]].n === 'Squarciare'));
  assert.equal(tsMostro(mon('troll'), 'for'), 4);
});
test('goblin: pugnale in mischia o lanciato', () => {
  const p = azioniDi(mon('goblin-minion')).find(a => a.n === 'Pugnale').att;
  assert.deepEqual([p.mischia, p.distanza, p.portata, p.gitt], [true, true, 1.5, [6, 18]]);
});
test('mephit del magma: soffio con TS, metà ai successi, ricarica 6', () => {
  const s = azioniDi(mon('magma-mephit')).find(a => a.tipo === 'ts');
  assert.equal(s.ric, 6);
  assert.deepEqual([s.ts.ab, s.ts.cd, s.ts.dmg, s.ts.tipo, s.ts.meta, s.ts.una], ['des', 11, '2d6', 'fuoco', true, false]);
});
test('lupo mannaro: due attacchi a scelta, più il morso come sostituzione', () => {
  const m = B.find(x => /^Lupo Mannaro/.test(x.n)), az = azioniDi(m), mu = az.find(a => a.tipo === 'multi');
  assert.equal(mu.passi.length, 2);
  assert.ok(mu.passi[0].scelte.length >= 2);
});
