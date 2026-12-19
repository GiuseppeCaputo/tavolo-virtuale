// Prova delle regole della scheda (public/js/gioco/regole.js) su personaggi di riferimento, con i valori calcolati
// a mano dalle regole 2024 (SRD 5.2.1). Se uno di questi cambia, la scheda calcola qualcosa di diverso dal manuale.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../public/js/gioco/regole.js';

const pg = o => { const s = R.blankSheet('Prova'); return Object.assign(s, o, { ab: Object.assign({}, s.ab, o.ab || {}), hp: Object.assign({}, s.hp, o.hp || {}), ac: Object.assign({}, s.ac, o.ac || {}) }); };

test('Ndrugno: nano barbaro 7, Contadino con Robusto (PF extra 3 per livello)', () => {
  const base = { classes: [{ n: 'Barbaro', sub: 'Cammino dell\'Albero del Mondo', lv: 7, hd: 12 }], specie: 'Nano', hp: { auto: true, extra: 3 }, ac: { mode: 'barb', shield: true }, sv: { for: true, cos: true }, sk: { percezione: 1, atletica: 1 } };
  // «Assegna per me» con il Contadino: For 15+2 = 17, Cos 14+1 = 15, Des 13
  const a = pg(Object.assign({}, base, { ab: { for: 17, des: 13, cos: 15, int: 8, sag: 10, car: 12 } }));
  assert.equal(R.hpMax(a), 12 + 6 * 7 + 7 * 2 + 7 * 3);          // 89
  assert.equal(R.hpMax(a), 89);
  const b = pg(Object.assign({}, base, { ab: { for: 16, des: 13, cos: 16, int: 8, sag: 10, car: 12 } }));
  assert.equal(R.hpMax(b), 96, 'con Costituzione 16 (+3): 96, come l\'altra scheda');
  assert.equal(R.prof(a), 3);
  assert.equal(R.acValue(a), 10 + 1 + 2 + 2, 'difesa senza armatura del barbaro + scudo');
  assert.equal(R.saveBonus(a, 'for'), 3 + 3); assert.equal(R.saveBonus(a, 'cos'), 2 + 3); assert.equal(R.saveBonus(a, 'des'), 1);
  assert.equal(R.skillBonus(a, 'atletica'), 6); assert.equal(R.passive(a), 13); assert.equal(R.initBonus(a), 1);
  assert.equal(R.resMax(a, { auto: 'ira' }), 4, 'Ire al 7°: 4');
});

test('punti ferita: primo livello al massimo, tiri salvati, multiclasse, minimo 1 per livello', () => {
  assert.equal(R.hpMax(pg({ classes: [{ n: 'Mago', lv: 1 }], ab: { cos: 14 } })), 8);
  assert.equal(R.hpMax(pg({ classes: [{ n: 'Guerriero', lv: 3, pf: [0, 8, 3] }], ab: { cos: 12 } })), 11 + 9 + 4);
  assert.equal(R.hpMax(pg({ classes: [{ n: 'Barbaro', lv: 1 }, { n: 'Guerriero', lv: 1 }], ab: { cos: 14 } })), 14 + 8);
  assert.equal(R.hpMax(pg({ classes: [{ n: 'Mago', lv: 3 }], ab: { cos: 3 } })), 2 + 1 + 1, 'Cos −4: almeno 1 PF per livello dopo il primo');
});

test('classe armatura: leggera, media (Des max 2), pesante, monaco, scudo, stile Difesa', () => {
  const s = ab => ({ for: 15, des: 18, cos: 12, int: 10, sag: 14, car: 10, ...ab });
  assert.equal(R.acValue(pg({ ab: s(), ac: { mode: 'light', base: 12 } })), 16);
  assert.equal(R.acValue(pg({ ab: s(), ac: { mode: 'medium', base: 14, maxDex: 2 } })), 16);
  assert.equal(R.acValue(pg({ ab: s(), ac: { mode: 'heavy', base: 16, shield: true, x: 1 } })), 19);
  assert.equal(R.acValue(pg({ ab: s(), ac: { mode: 'monk' } })), 10 + 4 + 2);
  assert.equal(R.acValue(pg({ ab: s({ sag: 16 }), ac: { mode: 'monk', shield: true } })), 10 + 4 + 2, 'monaco con scudo: niente Difesa senza armatura (10 + Des + scudo)');
  assert.equal(R.acValue(pg({ ab: s(), ac: { mode: 'none' } })), 14);
});

test('incantatori: CD, attacco, slot (anche multiclasse e patto)', () => {
  const m = pg({ classes: [{ n: 'Mago', lv: 5 }], ab: { int: 17 } });
  assert.equal(R.spellDC(m), 14); assert.equal(R.spellAtk(m), 6);
  assert.deepEqual(R.autoSlots(m).slice(0, 4), [4, 3, 2, 0]);
  const pal = pg({ classes: [{ n: 'Paladino', lv: 1 }] });
  assert.deepEqual(R.autoSlots(pal).slice(0, 2), [2, 0], 'paladino 1: 2 slot (regole 2024)');
  const mc = pg({ classes: [{ n: 'Paladino', lv: 3 }, { n: 'Stregone', lv: 3 }] });
  assert.equal(R.casterLevel(mc), 2 + 3, 'metà dei livelli da paladino arrotondata per eccesso + stregone');
  assert.deepEqual(R.autoSlots(mc).slice(0, 3), [4, 3, 2]);
  const ek = pg({ classes: [{ n: 'Guerriero', sub: 'Cavaliere mistico', lv: 7 }] });
  assert.deepEqual(R.autoSlots(ek).slice(0, 2), [4, 2]);
  assert.deepEqual(R.pactSlots(pg({ classes: [{ n: 'Warlock', lv: 5 }] })), { n: 2, lv: 3 });
  assert.deepEqual(R.pactSlots(pg({ classes: [{ n: 'Warlock', lv: 11 }] })), { n: 3, lv: 5 });
});

test('abilità, maestria, factotum, iniziativa con Allerta', () => {
  const s = pg({ classes: [{ n: 'Ladro', lv: 5 }], ab: { des: 16, sag: 12 }, sk: { furtivita: 2, percezione: 1 }, ini: { alert: true } });
  assert.equal(R.skillBonus(s, 'furtivita'), 3 + 6); assert.equal(R.skillBonus(s, 'percezione'), 1 + 3);
  assert.equal(R.initBonus(s), 3 + 3);
  const b = pg({ classes: [{ n: 'Bardo', lv: 2 }], ab: { car: 16 }, jack: true });
  assert.equal(R.skillBonus(b, 'persuasione'), 3 + 1, 'Factotum: metà competenza per difetto');
});

test('vantaggi dai privilegi: Percezione del pericolo (TS Des), Istinto ferino (iniziativa), Astuzia gnomesca', () => {
  const s = pg({ classes: [{ n: 'Barbaro', lv: 7 }], featList: [{ n: 'Percezione del pericolo' }, { n: 'Istinto ferino' }] });
  assert.ok(R.saveAdv(s, 'des') && !R.saveAdv(s, 'for') && R.initAdv(s));
  const g = pg({ featList: [{ n: 'Astuzia gnomesca' }] });
  assert.ok(R.saveAdv(g, 'int') && R.saveAdv(g, 'car') && !R.saveAdv(g, 'des') && !R.initAdv(g));
});
