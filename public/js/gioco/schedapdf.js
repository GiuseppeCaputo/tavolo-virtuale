// Scheda del personaggio in PDF compilabile (A4, due pagine), con lo schema della scheda 2024: in alto identità,
// livello, CA, PF, dadi vita e tiri contro la morte; a sinistra caratteristiche, tiri salvezza e abilità; a destra
// iniziativa, velocità, armi, privilegi, tratti e talenti; nella seconda pagina incantesimi, slot ed equipaggiamento.
// Grafica nostra (niente logo né illustrazioni). Ogni casella è un campo del PDF: si può riscrivere a mano.
// pdf-lib (MIT) sta in js/vendor e si carica solo quando si esporta.
import * as R from './regole.js';

const num = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const fmt = n => (n >= 0 ? '+' : '-') + Math.abs(n);
// i caratteri fuori dalla codifica dei font standard del PDF (WinAnsi) li sostituisco o li tolgo
const WIN = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const pulisci = t => String(t ?? '').replace(/[−‐‑]/g, '-').replace(/[★✦◆◇]/g, '*').replace(/→/g, '->').replace(/[\u00a0\u202f]/g, ' ')
  .replace(/[^\n\x20-\xff]/g, c => (WIN.includes(c) ? c : ''));
const breve = (d, n) => { const t = String(d || '').replace(/\s+/g, ' ').trim(), p = t.split(/(?<=\.)\s/)[0]; return (p.length > n ? p.slice(0, n - 1).trim() + '…' : p); };

export async function esportaPdf(s, t) {
  const L = await import('../vendor/pdf-lib.esm.min.js');
  const { PDFDocument, StandardFonts, rgb, TextAlignment } = L;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();
  const W = 595.28, H = 841.89, INK = rgb(0.18, 0.16, 0.14), LINE = rgb(0.55, 0.5, 0.44), FILL = rgb(0.93, 0.91, 0.87);
  let page, n = 0;
  const Y = (y, h) => H - y - h;
  const box = (x, y, w, h, titolo) => {
    page.drawRectangle({ x, y: Y(y, h), width: w, height: h, borderColor: LINE, borderWidth: 0.8 });
    if (titolo) {
      page.drawRectangle({ x, y: Y(y, 11), width: w, height: 11, color: FILL, borderColor: LINE, borderWidth: 0.8 });
      const tt = pulisci(titolo.toUpperCase()), sz = Math.min(6.5, (w - 4) / bold.widthOfTextAtSize(tt, 1)), tw = bold.widthOfTextAtSize(tt, sz);
      page.drawText(tt, { x: x + (w - tw) / 2, y: Y(y, 11) + 3, size: sz, font: bold, color: INK });
    }
  };
  const lab = (x, y, t, sz = 5.5, f = font, centro) => {
    const tt = pulisci(t), w = f.widthOfTextAtSize(tt, sz);
    page.drawText(tt, { x: centro ? x - w / 2 : x, y: H - y - sz, size: sz, font: f, color: INK });
  };
  const riga = (x, y, w) => page.drawLine({ start: { x, y: H - y - 0.8 }, end: { x: x + w, y: H - y - 0.8 }, thickness: 0.4, color: LINE });
  // campo di testo (i riquadri lunghi su più righe con il testo piccolo, che si possa aggiungere a mano)
  const tf = (x, y, w, h, v, o = {}) => {
    const f = form.createTextField('c' + (++n));
    f.setText(pulisci(v));
    if (o.multi) f.enableMultiline();
    f.addToPage(page, { x, y: Y(y, h), width: w, height: h, font, borderWidth: 0, textColor: INK });
    f.setFontSize(o.size ?? 9);
    if (o.centro) f.setAlignment(TextAlignment.Center);
    return f;
  };
  const cb = (x, y, sz, on) => {
    const c = form.createCheckBox('k' + (++n));
    c.addToPage(page, { x, y: Y(y, sz), width: sz, height: sz, borderWidth: 0.7, borderColor: LINE, textColor: INK });
    if (on) c.check();
  };

  /* ---------- dati ---------- */
  const cls = R.classes(s), lv = R.level(s), pb = R.prof(s);
  const hpMax = R.hpMax(s), hp = t && typeof t.hp === 'number' ? t.hp : hpMax, ds = (t && t.ds) || {};
  const dadi = {}; cls.forEach(c => { const d = num(c.hd) || 8; dadi[d] = (dadi[d] || 0) + num(c.lv); });
  const dvMax = Object.keys(dadi).sort((a, b) => b - a).map(d => dadi[d] + 'd' + d).join(' + '), dvUsati = cls.reduce((a, c) => a + num(c.used), 0);
  const feats = s.featList || [], spec = String(s.specie || '').trim().toLowerCase();
  const tipo = f => { const src = String(f.src || '').toLowerCase(); return /^talento/.test(src) ? 'tal' : (src === 'specie' || (spec && src === spec)) ? 'spe' : 'cla'; };
  const voci = k => feats.filter(f => String(f.n || '').trim() && tipo(f) === k).map(f => '- ' + f.n + (f.d ? ': ' + breve(f.d, 110) : ''));
  const prof = s.prof || {}, arm = String(prof.arm || '').toLowerCase();

  /* ---------- pagina 1 ---------- */
  page = pdf.addPage([W, H]);
  // identità
  box(18, 18, 272, 80);
  tf(22, 21, 264, 20, s.nome || '', { size: 14 }); riga(22, 42, 264); lab(22, 44, 'NOME DEL PERSONAGGIO');
  tf(22, 52, 130, 14, s.bg || ''); riga(22, 66, 130); lab(22, 68, 'BACKGROUND');
  tf(156, 52, 130, 14, cls.map(c => c.n + ' ' + c.lv).join(' / ')); riga(156, 66, 130); lab(156, 68, 'CLASSE');
  tf(22, 76, 130, 14, s.specie || ''); riga(22, 90, 130); lab(22, 92, 'SPECIE');
  tf(156, 76, 130, 14, cls.map(c => c.sub).filter(Boolean).join(' / ')); riga(156, 90, 130); lab(156, 92, 'SOTTOCLASSE');
  box(294, 18, 46, 80, 'Livello');
  tf(296, 32, 42, 26, lv, { size: 18, centro: true });
  lab(317, 64, 'PUNTI ESPERIENZA', 4.5, font, true); tf(296, 72, 42, 16, s.pe || '', { size: 8, centro: true });
  box(344, 18, 50, 80, 'Classe armatura');
  tf(346, 32, 46, 34, R.acValue(s), { size: 22, centro: true });
  cb(352, 78, 8, !!(s.ac || {}).shield); lab(363, 80, 'SCUDO', 5.5);
  box(398, 18, 110, 80, 'Punti ferita');
  tf(402, 32, 52, 40, hp, { size: 24, centro: true }); lab(428, 76, 'ATTUALI', 5.5, font, true);
  tf(458, 32, 46, 16, s.thp ? num(s.thp) : '', { size: 10, centro: true }); riga(458, 48, 46); lab(481, 50, 'TEMPORANEI', 5, font, true);
  tf(458, 62, 46, 16, hpMax, { size: 10, centro: true }); riga(458, 78, 46); lab(481, 80, 'MASSIMI', 5, font, true);
  box(512, 18, 65, 80, 'Dadi vita');
  tf(514, 31, 28, 14, dvUsati || '', { size: 9, centro: true }); lab(528, 46, 'SPESI', 4.5, font, true);
  tf(545, 31, 30, 14, dvMax, { size: 7, centro: true }); lab(560, 46, 'MASSIMI', 4.5, font, true);
  lab(544.5, 56, 'TIRI CONTRO LA MORTE', 4.5, bold, true);
  lab(516, 66, 'Successi', 5); [0, 1, 2].forEach(i => cb(544 + i * 10, 65, 7, i < num(ds.s)));
  lab(516, 80, 'Fallimenti', 5); [0, 1, 2].forEach(i => cb(544 + i * 10, 79, 7, i < num(ds.f)));

  // caratteristiche, tiri salvezza e abilità
  box(18, 104, 90, 44, 'Bonus di competenza');
  tf(20, 117, 86, 28, fmt(pb), { size: 18, centro: true });
  const caratt = (x, y, a, nome) => {
    const sk = R.SKILLS.filter(k => k[2] === a), h = 50 + (sk.length + 1) * 13 + 6;
    box(x, y, 90, h, nome);
    tf(x + 4, y + 14, 38, 24, R.score(s, a), { size: 16, centro: true }); lab(x + 23, y + 40, 'PUNTEGGIO', 4.5, font, true);
    tf(x + 48, y + 14, 38, 24, fmt(R.mod(s, a)), { size: 14, centro: true }); lab(x + 67, y + 40, 'MODIFICATORE', 4.5, font, true);
    riga(x + 4, y + 48, 82);
    const r = (i, on, v, t) => { const yy = y + 52 + i * 13; cb(x + 4, yy + 1, 8, on); tf(x + 14, yy, 18, 11, v, { size: 7, centro: true }); riga(x + 14, yy + 11, 18); lab(x + 34, yy + 3, t, 6, i ? font : bold); };
    r(0, !!R.svProf(s, a), fmt(R.saveBonus(s, a)), 'Tiro salvezza');
    sk.forEach((k, i) => r(i + 1, num((s.sk || {})[k[0]]) >= 1, fmt(R.skillBonus(s, k[0])), k[1] + (num((s.sk || {})[k[0]]) >= 2 ? ' (maestria)' : '')));
    return y + h + 4;
  };
  let ya = caratt(18, 152, 'for', 'Forza');
  ya = caratt(18, ya, 'des', 'Destrezza');
  ya = caratt(18, ya, 'cos', 'Costituzione');
  let yb = caratt(112, 104, 'int', 'Intelligenza');
  yb = caratt(112, yb, 'sag', 'Saggezza');
  yb = caratt(112, yb, 'car', 'Carisma');
  box(18, ya, 90, yb - 4 - ya, 'Ispirazione eroica');
  cb(56, ya + (yb - 4 - ya) / 2, 14, !!s.insp);
  // addestramento e competenze
  const yt = Math.max(ya, yb);
  box(18, yt, 184, 824 - yt, 'Addestramento e competenze');
  lab(22, yt + 16, 'ADDESTRAMENTO NELLE ARMATURE', 5, bold);
  [['Leggere', /legger|tutte/], ['Medie', /medi|tutte/], ['Pesanti', /pesant|tutte/], ['Scudi', /scud/]].forEach(([t, rx], i) => { cb(22 + i * 45, yt + 25, 7, rx.test(arm)); lab(31 + i * 45, yt + 26, t, 6); });
  lab(22, yt + 40, 'ARMI', 5, bold); tf(22, yt + 47, 176, 70, prof.armi || '', { size: 8, multi: true });
  lab(22, yt + 122, 'STRUMENTI', 5, bold); tf(22, yt + 129, 176, 824 - yt - 133, prof.str || '', { size: 8, multi: true });

  // riquadri in alto a destra
  [['Iniziativa', fmt(R.initBonus(s))], ['Velocità', s.speed || ''], ['Taglia', s.size || ''], ['Percezione passiva', R.passive(s)]].forEach(([t, v], i) => {
    const x = 208 + i * 93; box(x, 104, 89, 44, t); tf(x + 2, 117, 85, 28, v, { size: 15, centro: true });
  });
  // armi e trucchetti di danno
  box(208, 152, 369, 150, 'Armi e trucchetti di danno');
  const col = [[212, 128, 'NOME'], [342, 46, 'BONUS / CD'], [390, 96, 'DANNI E TIPO'], [488, 85, 'NOTE']];
  col.forEach(([x, , t]) => lab(x, 166, t, 5, bold));
  const armi = (s.atk || []).filter(w => String(w.n || '').trim()).map(w => [w.n, fmt(R.atkBonus(s, w)), (R.dmgFormula(s, w) || '').replace(/m\d+/g, '') + (w.type ? ' ' + w.type : ''), w.note || '']);
  const dc = R.spellDC(s), sa = R.spellAtk(s);
  ((s.spell || {}).list || []).filter(sp => num(sp.lv) === 0 && sp.f && !sp.heal).forEach(sp => armi.push([sp.n, sp.kind === 'save' ? 'CD ' + dc : fmt(sa), sp.f, 'trucchetto']));
  for (let i = 0; i < 8; i++) {
    const yy = 174 + i * 15.5, a = armi[i] || ['', '', '', ''];
    col.forEach(([x, w], j) => { tf(x, yy, w - 2, 13, a[j], { size: 7.5 }); riga(x, yy + 13, w - 2); });
  }
  // privilegi di classe (su due colonne), tratti di specie, talenti
  box(208, 306, 369, 300, 'Privilegi di classe');
  const pc = voci('cla'), meta = Math.ceil(pc.length / 2);
  tf(212, 320, 180, 282, pc.slice(0, meta).join('\n'), { size: 7, multi: true });
  tf(394, 320, 180, 282, pc.slice(meta).join('\n'), { size: 7, multi: true });
  box(208, 610, 182, 214, 'Tratti di specie');
  tf(212, 624, 174, 196, voci('spe').join('\n'), { size: 7.5, multi: true });
  box(394, 610, 183, 214, 'Talenti');
  tf(398, 624, 175, 196, voci('tal').join('\n'), { size: 7.5, multi: true });
  lab(297.6, 830, 'Tavolo virtuale - scheda del personaggio (D&D 2024)', 5, font, true);

  /* ---------- pagina 2 ---------- */
  page = pdf.addPage([W, H]);
  const ab = R.spellAb(s);
  box(18, 18, 180, 108, 'Incantesimi');
  lab(22, 32, 'CARATTERISTICA DA INCANTATORE', 5, bold); tf(22, 39, 172, 13, ab ? R.ABIL_NAME[ab] : '', { size: 9 }); riga(22, 52, 172);
  [['MODIFICATORE', ab ? fmt(R.mod(s, ab)) : ''], ['CD DEI TIRI SALVEZZA', ab ? dc : ''], ['BONUS DI ATTACCO', ab ? fmt(sa) : '']].forEach(([t, v], i) => {
    const yy = 58 + i * 22; tf(22, yy, 40, 20, v, { size: 13, centro: true }); page.drawRectangle({ x: 22, y: Y(yy, 20), width: 40, height: 20, borderColor: LINE, borderWidth: 0.5 }); lab(68, yy + 7, t, 6, bold);
  });
  box(202, 18, 200, 108, 'Slot incantesimo');
  for (let i = 0; i < 9; i++) {
    const x = 206 + (i % 3) * 65, y = 34 + Math.floor(i / 3) * 30, m = R.slotMax(s, i), u = num((((s.spell || {}).slots || [])[i] || {}).u);
    lab(x, y, 'Liv. ' + (i + 1), 6, bold);
    tf(x + 26, y - 2, 14, 11, m || '', { size: 7, centro: true }); riga(x + 26, y + 9, 14);
    lab(x, y + 13, 'spesi', 5);
    [0, 1, 2, 3].forEach(k => cb(x + 18 + k * 10, y + 12, 7, k < u && k < m));
  }
  const pm = R.pactMax(s);
  if (pm && pm.n) lab(206, 120, 'Patto: ' + pm.n + ' slot di ' + pm.lv + '° livello', 5.5);
  // trucchetti e incantesimi preparati
  let cat = [];
  try { const r = await fetch('data/incantesimi_it.json'); if (r.ok) cat = (await r.json()).incantesimi || []; } catch { cat = []; }
  const dalCat = nome => cat.find(c => String(c.n).toLowerCase() === String(nome || '').toLowerCase()) || {};
  const inc = ((s.spell || {}).list || []).filter(sp => String(sp.n || '').trim() && (num(sp.lv) === 0 || sp.prep !== false))
    .sort((a, b) => num(a.lv) - num(b.lv) || String(a.n).localeCompare(String(b.n)));
  box(18, 130, 384, 694, 'Trucchetti e incantesimi preparati');
  const ci = [[22, 16, 'LIV.'], [40, 140, 'NOME'], [182, 56, 'TEMPO DI LANCIO'], [240, 52, 'GITTATA'], [294, 40, 'C   R   M'], [336, 62, 'NOTE']];
  ci.forEach(([x, , t]) => lab(x, 145, t, 5, bold));
  const SAB = { for: 'For', des: 'Des', cos: 'Cos', int: 'Int', sag: 'Sag', car: 'Car' };
  for (let i = 0; i < 40; i++) {
    const yy = 154 + i * 16.4, sp = inc[i], c = sp ? dalCat(sp.n) : {};
    const nota = sp ? (sp.kind === 'save' ? 'TS ' + (SAB[sp.sab] || '') : sp.kind === 'atk' ? 'Attacco' : sp.heal ? 'Cura' : '') + (sp.f ? ' ' + sp.f : '') : '';
    const v = sp ? [num(sp.lv) || 'T', sp.n, sp.t || c.t || '', sp.r || c.r || ''] : ['', '', '', ''];
    [0, 1, 2, 3].forEach(j => { const [x, w] = ci[j]; tf(x, yy, w - 2, 13, v[j], { size: j === 1 ? 8 : 7, centro: j === 0 }); riga(x, yy + 13, w - 2); });
    cb(296, yy + 3, 7, !!(sp && (sp.conc || c.conc === 'True' || c.conc === true)));
    cb(309, yy + 3, 7, !!(sp && (sp.rit || c.rit === 'True' || c.rit === true)));
    cb(322, yy + 3, 7, !!(sp && /\bM\b/.test(String(c.comp || ''))));
    tf(336, yy, 62, 13, nota, { size: 6.5 }); riga(336, yy + 13, 62);
  }
  // colonna di destra
  box(406, 18, 171, 110, 'Aspetto'); tf(410, 32, 163, 92, s.aspetto || '', { size: 8, multi: true });
  box(406, 132, 171, 170, 'Storia e personalità'); tf(410, 146, 163, 132, s.storia || '', { size: 8, multi: true });
  lab(410, 284, 'ALLINEAMENTO', 5, bold); tf(410, 290, 163, 10, s.all || '', { size: 7.5 }); riga(410, 300, 163);
  box(406, 306, 171, 60, 'Lingue'); tf(410, 320, 163, 42, prof.lin || '', { size: 8, multi: true });
  const items = ((s.inv || {}).items || []).filter(o => String(o.n || '').trim());
  box(406, 370, 171, 330, 'Equipaggiamento');
  tf(410, 384, 163, 312, items.map(o => (num(o.q) > 1 ? num(o.q) + '× ' : '') + o.n + (o.att ? ' (sintonia)' : '')).join('\n'), { size: 8, multi: true });
  box(406, 704, 171, 54, 'Oggetti in sintonia');
  const att = items.filter(o => o.att);
  [0, 1, 2].forEach(i => { tf(410, 717 + i * 13, 163, 11, att[i] ? att[i].n : '', { size: 7.5 }); riga(410, 728 + i * 13, 163); });
  box(406, 762, 171, 62, 'Monete');
  const mon = (s.inv || {}).coins || {};
  [['MR', 'mr'], ['MA', 'ma'], ['ME', 'me'], ['MO', 'mo'], ['MP', 'mp']].forEach(([t, k], i) => {
    const x = 410 + i * 33; lab(x + 14, 778, t, 6, bold, true);
    page.drawRectangle({ x, y: Y(788, 26), width: 29, height: 26, borderColor: LINE, borderWidth: 0.5 });
    tf(x + 1, 789, 27, 24, num(mon[k]) || '', { size: 10, centro: true });
  });
  lab(297.6, 830, 'Tavolo virtuale - scheda del personaggio (D&D 2024)', 5, font, true);

  form.updateFieldAppearances(font);
  pdf.setTitle(pulisci(s.nome || 'Personaggio')); pdf.setCreator('Tavolo virtuale'); pdf.setProducer('Tavolo virtuale');
  const bytes = await pdf.save();
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a');
  a.href = url; a.download = (String(s.nome || 'personaggio').replace(/[^\w\- àèéìòù]+/gi, '').trim() || 'personaggio') + '.pdf';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return bytes;
}
