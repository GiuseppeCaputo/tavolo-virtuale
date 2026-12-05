// Suoni d'ambiente generati nel browser (Web Audio), senza file e quindi senza diritti d'autore:
// pioggia, vento, fuoco che scoppietta, gocce in una grotta, folla in sottofondo.
// makeAmb(ctx, chiave, uscita) → { stop(secondi di sfumatura) }; il volume lo regola chi chiama (nodo d'uscita).
export const GEN = {
  pioggia: '🌧 Pioggia', vento: '🌬 Vento', fuoco: '🔥 Fuoco che scoppietta', grotta: '💧 Gocce in una grotta', folla: '🍺 Folla in una locanda',
};

const bufs = {};
function noiseBuf(ctx, kind) {                   // 4 s di rumore bianco / rosa / marrone, ripetuto in ciclo
  const k = kind + ctx.sampleRate; if (bufs[k]) return bufs[k];
  const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
    else if (kind === 'pink') { b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * .1848) * .2; }
    else d[i] = w;
  }
  return (bufs[k] = b);
}
function loopNoise(ctx, kind) { const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, kind); s.loop = true; s.loopStart = 0; s.start(0, Math.random() * 3); return s; }
const filt = (ctx, type, f, q) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q) x.Q.value = q; return x; };
const gain = (ctx, v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
// riverbero semplice (risposta all'impulso fatta di rumore che si spegne)
function reverb(ctx, sec) {
  const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  const cv = ctx.createConvolver(); cv.buffer = b; return cv;
}

export function makeAmb(ctx, kind, out) {
  const master = gain(ctx, 0); master.connect(out);
  master.gain.linearRampToValueAtTime(1, ctx.currentTime + 2);
  const srcs = [], timers = [];
  let alive = true;
  // eventi a caso (gocce, scoppiettii…): fn(t) li programma all'istante t; ogni tra min e max secondi
  const every = (min, max, fn) => {
    const tick = () => { if (!alive) return; fn(ctx.currentTime + .05); timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 1000)); };
    tick();
  };
  const burst = (t, dur, f, type, g, q) => {      // breve schiocco di rumore filtrato
    const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, 'white');
    const e = gain(ctx, 0); chain(s, filt(ctx, type, f, q || 1), e, master);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + .002); e.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.start(t, Math.random() * 3); s.stop(t + dur + .05);
  };
  if (kind === 'pioggia') {
    const a = loopNoise(ctx, 'white'); chain(a, filt(ctx, 'highpass', 500), filt(ctx, 'lowpass', 7000), gain(ctx, .22), master); srcs.push(a);
    const b = loopNoise(ctx, 'brown'); chain(b, filt(ctx, 'lowpass', 400), gain(ctx, .35), master); srcs.push(b);
    every(.02, .09, t => burst(t, .03 + Math.random() * .04, 2500 + Math.random() * 3000, 'bandpass', .05 + Math.random() * .08, 3));
  } else if (kind === 'vento') {
    const a = loopNoise(ctx, 'pink'), bp = filt(ctx, 'bandpass', 500, 1.2), g = gain(ctx, .5);
    chain(a, bp, g, master); srcs.push(a);
    const lfo = ctx.createOscillator(), lg = gain(ctx, 300); lfo.frequency.value = .07; chain(lfo, lg, bp.frequency); lfo.start(); srcs.push(lfo);
    const lfo2 = ctx.createOscillator(), lg2 = gain(ctx, .3); lfo2.frequency.value = .11; chain(lfo2, lg2, g.gain); lfo2.start(); srcs.push(lfo2);
    const c = loopNoise(ctx, 'brown'); chain(c, filt(ctx, 'lowpass', 250), gain(ctx, .3), master); srcs.push(c);
  } else if (kind === 'fuoco') {
    const a = loopNoise(ctx, 'brown'); chain(a, filt(ctx, 'lowpass', 600), gain(ctx, .45), master); srcs.push(a);
    const b = loopNoise(ctx, 'pink'); chain(b, filt(ctx, 'bandpass', 900, .7), gain(ctx, .06), master); srcs.push(b);
    every(.04, .25, t => burst(t, .01 + Math.random() * .03, 1800 + Math.random() * 4000, 'highpass', .15 + Math.random() * .35));
    every(.8, 3, t => burst(t, .06, 300 + Math.random() * 300, 'bandpass', .5, 2));              // schiocco di un ciocco
  } else if (kind === 'grotta') {
    const rv = reverb(ctx, 3); chain(rv, gain(ctx, .9), master);
    const a = loopNoise(ctx, 'brown'); chain(a, filt(ctx, 'lowpass', 180), gain(ctx, .25), master); srcs.push(a);
    every(.4, 2.6, t => {                         // goccia: tono che scende in fretta e si spegne, con eco
      const o = ctx.createOscillator(), e = gain(ctx, 0), f = 900 + Math.random() * 900;
      o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .45, t + .06);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.25, t + .004); e.gain.exponentialRampToValueAtTime(.0001, t + .12);
      chain(o, e, rv); e.connect(master); o.start(t); o.stop(t + .2);
    });
  } else if (kind === 'folla') {
    const a = loopNoise(ctx, 'brown'); chain(a, filt(ctx, 'lowpass', 500), gain(ctx, .3), master); srcs.push(a);
    // brusio di voci: rumore rosa su tre «vocali» che si alternano lentamente
    [[450, 6], [1200, 7], [2400, 8]].forEach(([f, q], i) => {
      const s = loopNoise(ctx, 'pink'), bp = filt(ctx, 'bandpass', f, q), g = gain(ctx, 0);
      chain(s, bp, g, master); srcs.push(s);
      every(.15, .5, t => { g.gain.setTargetAtTime(.25 + Math.random() * .6 / (i + 1), t, .08); bp.frequency.setTargetAtTime(f * (.8 + Math.random() * .4), t, .1); });
    });
    every(1.5, 5, t => burst(t, .05, 3000 + Math.random() * 2000, 'bandpass', .08, 8));            // boccali che tintinnano
  }
  return {
    stop(fade = 1.5) {
      alive = false; timers.forEach(clearTimeout);
      const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + fade);
      setTimeout(() => { srcs.forEach(s => { try { s.stop(); } catch (e) { /* già ferma */ } }); master.disconnect(); }, fade * 1000 + 100);
    },
  };
}
