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

const F = (...n) => n.map(x => ({ n: x }));
test('Ira: danni in più con la Forza, vantaggio a prove e TS di Forza, resistenze; non con le armi a distanza', () => {
  const s = pg({ classes: [{ n: 'Barbaro', lv: 7 }], ab: { for: 17, des: 13 }, featList: F('Ira', 'Attacco irruento', 'Attacco extra', 'Movimento veloce', 'Istinto ferino'), ac: { mode: 'barb' } });
  const ascia = { n: 'Ascia bipenne', dmg: '1d12', note: 'Pesante, due mani', type: 'Taglienti' }, arco = { n: 'Arco lungo', dmg: '1d8', note: 'Munizioni (gittata 45/180; freccia), pesante, due mani' };
  assert.equal(R.dmgFormula(s, ascia), '1d12+3');
  assert.equal(R.saveAdv(s, 'for'), '');
  s.attivi = { ira: true };
  assert.equal(R.dmgFormula(s, ascia), '1d12+2+3', 'Ira +2 dal 1° all\'8°');
  assert.equal(R.dmgFormula(s, arco), '1d8+1', 'a distanza niente Ira');
  assert.equal(R.saveAdv(s, 'for'), 'Ira'); assert.ok(R.checkAdv(s, 'for')); assert.ok(R.checkAdv(s, 'for', 'atletica')); assert.ok(!R.checkAdv(s, 'des'));
  assert.deepEqual(R.resistenze(s), ['contundenti', 'perforanti', 'taglienti']);
  assert.deepEqual(R.datiPedina(s), { rx: ['contundenti', 'perforanti', 'taglienti'], st: { ira: true } });
  s.classes[0].lv = 9; assert.equal(R.rageDmg(s), 3); s.classes[0].lv = 16; assert.equal(R.rageDmg(s), 4);
  // Attacco irruento: vantaggio solo con la Forza
  s.attivi = { irruento: true }; assert.equal(R.atkAdvAuto(s, ascia), 1); assert.equal(R.atkAdvAuto(s, arco), 0);
  assert.equal(R.numAttacchi(s), 2); assert.equal(R.velExtra(s), 3); assert.ok(R.initAdv(s));
  s.ac.mode = 'heavy'; assert.equal(R.velExtra(s), 0, 'Movimento veloce: non con l\'armatura pesante');
});

test('guerriero Campione, ladro, monaco, paladino, stregone: automazioni dei privilegi', () => {
  const g = pg({ classes: [{ n: 'Guerriero', sub: 'Campione', lv: 11 }], featList: F('Attacco extra', 'Due attacchi extra', 'Critico migliorato', 'Atleta straordinario', 'Stile di combattimento: Tiro') , ab: { des: 16 } });
  assert.equal(R.numAttacchi(g), 3); assert.equal(R.critMin(g), 19); assert.ok(R.initAdv(g)); assert.ok(R.checkAdv(g, 'for', 'atletica'));
  const arco = { n: 'Arco lungo', dmg: '1d8', note: 'Munizioni (gittata 45/180; freccia)' };
  assert.equal(R.atkBonus(g, arco), 3 + 4 + 2, 'stile Tiro +2');
  g.featList.push({ n: 'Critico superiore' }, { n: 'Tre attacchi extra' }); assert.equal(R.critMin(g), 18); assert.equal(R.numAttacchi(g), 4);
  // ladro 5: Attacco furtivo 3d6 col pugnale (accurata), non con l'ascia
  const l = pg({ classes: [{ n: 'Ladro', lv: 5 }], featList: F('Attacco furtivo'), ab: { des: 16 }, attivi: { furtivo: true } });
  assert.equal(R.dmgFormula(l, { n: 'Pugnale', dmg: '1d4', note: 'Accurata, leggera, lancio' }), '1d4+3d6+3');
  assert.equal(R.dmgFormula(l, { n: 'Ascia', dmg: '1d6', note: 'Leggera' }), '1d6', 'For 10: +0');
  // monaco 5 senza armatura: d8 col colpo senz'armi e la lancia (semplice), con la Destrezza; velocità +3 m
  const m = pg({ classes: [{ n: 'Monaco', lv: 5 }], featList: F('Arti marziali', 'Movimento senza armatura'), ab: { for: 10, des: 16 }, ac: { mode: 'monk' } });
  assert.equal(R.dmgFormula(m, { n: 'Colpo senz\'armi', dmg: '1', note: '' }), '1d8+3');
  assert.equal(R.dmgFormula(m, { n: 'Lancia', dmg: '1d6', note: 'Semplice, versatile', ab: 'for' }), '1d8+3');
  assert.equal(R.atkBonus(m, { n: 'Lancia', dmg: '1d6', note: 'Semplice' }), 3 + 3);
  assert.equal(R.velExtra(m), 3); m.classes[0].lv = 10; assert.equal(R.velExtra(m), 6);
  // paladino 11: Aura di protezione (+Car ai TS, minimo 1) e Colpi radiosi
  const p = pg({ classes: [{ n: 'Paladino', lv: 11 }], featList: F('Aura di protezione', 'Colpi radiosi'), ab: { car: 16, for: 16 }, sv: { sag: true, car: true } });
  assert.equal(R.saveBonus(p, 'des'), 0 + 3); assert.equal(R.saveBonus(p, 'car'), 3 + 4 + 3);
  assert.equal(R.dmgFormula(p, { n: 'Spada lunga', dmg: '1d8', note: 'Versatile' }), '1d8+1d8+3');
  // stregone draconico 3: PF +3, CA 10 + Des + Car; Stregoneria innata: CD +1
  const st = pg({ classes: [{ n: 'Stregone', lv: 3 }], featList: F('Resilienza draconica', 'Stregoneria innata'), ab: { des: 14, car: 16, cos: 14 }, ac: { mode: 'none' } });
  assert.equal(R.hpMax(st), 6 + 2 + 2 * (4 + 2) + 3); assert.equal(R.acValue(st), 10 + 2 + 3);
  const cd = R.spellDC(st); st.attivi = { stregInn: true }; assert.equal(R.spellDC(st), cd + 1);
  assert.deepEqual(R.statiDisponibili(st).map(x => x.k), ['stregInn']);
});

test('privilegi nella barra: uso scelto nella scheda, altrimenti quello dell\'SRD; costo = una carica', () => {
  const s = pg({ classes: [{ n: 'Guerriero', lv: 2 }], res: [{ n: 'Ira', auto: 'ira' }, { n: 'Azione impetuosa', mx: '', m: 1 }] });
  assert.deepEqual(R.usoDi({ n: 'Azione impetuosa' }), { uso: 'gr', costo: 'Azione impetuosa', bar: true });
  assert.deepEqual(R.usoDi({ n: 'Rami dell\'albero' }), {});
  assert.deepEqual(R.usoDi({ n: 'Rami dell\'albero', uso: 're', costo: 'Ira', bar: true }), { uso: 're', costo: 'Ira', bar: true });
  assert.deepEqual(R.usoDi({ n: 'Azione scaltra', uso: '' }), { uso: '', costo: '', bar: false }, 'tolto dalla scheda: resta tolto');
  assert.equal(R.costoPriv(s, { n: 'x', uso: 're', costo: 'ira' }).n, 'Ira');
  assert.equal(R.costoPriv(s, { n: 'Azione impetuosa' }).n, 'Azione impetuosa');
});

test('Due mani e Versatile: la seconda mano decide (regole 2024)', () => {
  const spada = { n: 'Spada lunga', dmg: '1d8', dmg2: '1d10', addMod: true, ab: 'for', note: 'Versatile (1d10)' };
  const spadone = { n: 'Spadone', dmg: '2d6', addMod: true, ab: 'for', note: 'Due mani, pesante' };
  const s = pg({ ab: { for: 16 } });
  assert.equal(R.dmgFormula(s, spada), '1d10+3', 'seconda mano libera: a due mani');
  assert.equal(R.manoOccupata(s, spadone), '');
  s.ac.shield = true;
  assert.equal(R.dmgFormula(s, spada), '1d8+3', 'con lo scudo: a una mano');
  assert.equal(R.manoOccupata(s, spadone), 'Scudo', 'spadone con lo scudo: non si attacca');
  s.ac.shield = false; s.hud = { eq: { mano2: 'Torcia' } };
  assert.equal(R.dmgFormula(s, spada), '1d8+3', 'una torcia nella seconda mano: a una mano');
  assert.equal(R.manoOccupata(s, spadone), 'Torcia');
  s.hud = { eq: { mano2: 'Spada lunga' } };
  assert.equal(R.dmgFormula(s, spada), '1d10+3', 'la stessa arma nelle due caselle: impugnata a due mani');
  s.hud = { eq: { mano2: '' } };
  assert.equal(R.dmgFormula(s, spada), '1d10+3');
  assert.equal(R.dueMani(spadone), true); assert.equal(R.dueMani(spada), false);
});

test('passivi automatici: competenze nei TS, Dote affidabile, armi possenti, due armi, Factotum, condizioni', () => {
  const f = (...n) => n.map(x => ({ n: x, src: 'prova', d: '' }));
  // Mente sfuggente (ladro 15): competenza in Sag e Car; Esperto di sopravvivenza disciplinato (monaco 14): in tutti
  const l = pg({ classes: [{ n: 'Ladro', lv: 15 }], ab: { sag: 12, car: 10 }, featList: f('Mente sfuggente', 'Dote affidabile'), sk: { furtivita: 1 } });
  assert.equal(R.saveBonus(l, 'sag'), 1 + 5); assert.equal(R.saveBonus(l, 'car'), 0 + 5); assert.equal(R.saveBonus(l, 'for'), 0);
  const m = pg({ classes: [{ n: 'Monaco', lv: 14 }], ab: { int: 10 }, featList: f('Esperto di sopravvivenza disciplinato') });
  assert.equal(R.saveBonus(m, 'int'), 5);
  // Dote affidabile: il d20 vale almeno 10 solo nelle prove con competenza
  assert.equal(R.minProva(l, 'furtivita'), 10); assert.equal(R.minProva(l, 'atletica'), 0);
  assert.equal(R.d20(7, 0, 0, 10), '1d20m10+7'); assert.equal(R.d20(7, 1, 0, 10), '2d20kh1m10+7'); assert.equal(R.d20(3, 0, 0), '1d20+3');
  // Combattere con armi possenti: i dadi dell'arma a due mani (o versatile a due mani) valgono almeno 3, non quelli in più
  const g = pg({ classes: [{ n: 'Guerriero', lv: 3 }], ab: { for: 16 }, featList: f('Combattere con armi possenti'), hud: { eq: {} } });
  assert.equal(R.dmgFormula(g, { n: 'Spadone', dmg: '2d6', note: 'Pesante, Due mani', ab: 'for' }), '2d6m3+3');
  assert.equal(R.dmgFormula(g, { n: 'Spada lunga', dmg: '1d8', dmg2: '1d10', note: 'Versatile', ab: 'for' }), '1d10m3+3');
  assert.equal(R.dmgFormula(g, { n: 'Spadone', dmg: '2d6', note: 'Pesante, Due mani', ab: 'for' }, true), '4d6m3+3', 'critico: dadi raddoppiati');
  assert.equal(R.dmgFormula(pg({ classes: [{ n: 'Guerriero', lv: 3 }], ab: { for: 16 }, featList: f('Combattere con armi possenti'), ac: { shield: true } }), { n: 'Spada lunga', dmg: '1d8', dmg2: '1d10', note: 'Versatile', ab: 'for' }), '1d8+3', 'con lo scudo la versatile è a una mano');
  // Factotum: metà competenza anche senza la casella della scheda
  const b = pg({ classes: [{ n: 'Bardo', lv: 5 }], ab: { car: 16 }, featList: f('Factotum') });
  assert.equal(R.skillBonus(b, 'storia'), 0 + 1);
  // vantaggio e immunità contro le condizioni (per il Master, sulla pedina)
  const e = pg({ classes: [{ n: 'Paladino', lv: 10 }], featList: f('Retaggio fatato', 'Aura di coraggio') });
  assert.deepEqual(R.vantCond(e), ['affascinato']); assert.deepEqual(R.immCond(e), ['spaventato']);
  const st = R.datiPedina(e).st; assert.equal(st.vc, 'affascinato'); assert.equal(st.ic, 'spaventato');
});
