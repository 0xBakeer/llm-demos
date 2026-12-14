// Inside the Loop — "Clockwork Skylark": a procedural, adaptive Web Audio soundtrack.
// No audio files, no network: pads, music-box bells, bass, clock ticks, air and a theme are synthesised live.

export const MUSIC_MOODS = {
  question: { pad: 0.82, bells: 0.52, bass: 0.55, ticks: 0.30, air: 0.66, melody: 0.00 },
  straight: { pad: 0.78, bells: 0.62, bass: 0.60, ticks: 0.62, air: 0.50, melody: 0.12 },
  reveal:   { pad: 0.86, bells: 0.60, bass: 0.62, ticks: 0.34, air: 0.78, melody: 0.24 },
  loops:    { pad: 0.86, bells: 0.80, bass: 0.72, ticks: 0.44, air: 0.60, melody: 0.38 },
  clues:    { pad: 0.80, bells: 0.78, bass: 0.64, ticks: 0.82, air: 0.50, melody: 0.28 },
  clever:   { pad: 0.84, bells: 0.72, bass: 0.70, ticks: 0.54, air: 0.58, melody: 0.42 },
  answer:   { pad: 0.94, bells: 0.88, bass: 0.82, ticks: 0.34, air: 0.82, melody: 0.86 },
  explore:  { pad: 0.84, bells: 0.86, bass: 0.70, ticks: 0.62, air: 0.62, melody: 0.40 },
};

// Base gain per layer (before the mood multiplier).
const LAYER_BASE = { pad: 0.19, bells: 0.27, bass: 0.22, ticks: 0.17, air: 0.11, melody: 0.25 };

// Eight-bar harmony in D major / B minor colours. One chord per bar.
const PROGRESSION = [
  { pad: [50, 57, 61, 64, 66], bass: [38, 45] }, // Dmaj9
  { pad: [47, 54, 57, 62, 64], bass: [35, 42] }, // Bm11
  { pad: [43, 50, 54, 59, 62], bass: [43, 50] }, // Gmaj7
  { pad: [45, 52, 57, 62, 64], bass: [45, 52] }, // Aadd9 / sus4 colour
  { pad: [42, 49, 52, 57, 61], bass: [42, 49] }, // F#m7
  { pad: [43, 50, 54, 59, 62], bass: [43, 50] }, // Gmaj7
  { pad: [40, 47, 50, 55, 59, 66], bass: [40, 47] }, // Em9
  { pad: [45, 52, 57, 61, 64], bass: [45, 52] }, // Aadd9 (with C# leading home)
];

// Main theme: [beat offset, duration in beats, MIDI, velocity] per bar.
const THEME = [
  [[0, 2, 78, 0.78], [2, 1, 76, 0.62], [3, 1, 74, 0.60]],
  [[0, 1.5, 71, 0.70], [1.5, 0.5, 74, 0.60], [2, 2, 78, 0.80]],
  [[0, 1.5, 79, 0.80], [1.5, 0.5, 78, 0.62], [2, 1, 74, 0.66], [3, 1, 71, 0.60]],
  [[0, 1, 69, 0.64], [1, 1, 73, 0.68], [2, 2, 76, 0.80]],
  [[0, 1.5, 78, 0.80], [1.5, 0.5, 76, 0.62], [2, 1, 73, 0.68], [3, 1, 69, 0.62]],
  [[0, 1, 71, 0.66], [1, 1, 74, 0.68], [2, 1, 78, 0.76], [3, 1, 79, 0.82]],
  [[0, 1.5, 76, 0.80], [1.5, 0.5, 74, 0.64], [2, 2, 71, 0.78]],
  [[0, 1.5, 76, 0.80], [1.5, 0.5, 74, 0.62], [2, 2, 73, 0.78]],
];

// Eighth-note music-box arpeggio contours (indexes into the bar's six-tone ladder; null = rest).
const ARP_PATTERNS = [
  [0, 2, 1, 3, 2, 4, 3, 2],
  [0, 1, 2, 4, 3, 2, 1, 2],
  [0, 3, 2, 4, 1, 3, 2, 4],
  [0, null, 2, 1, 3, null, 2, 4],
  [0, 2, 3, 1, 4, 2, 3, 5],
  [0, 2, 1, 4, 2, 3, 4, 1],
];

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Six bell tones for a chord: pitch classes spread across the octave above middle C.
function chordLadder(pad) {
  const pcs = new Set(pad.map((m) => ((m % 12) + 12) % 12));
  const out = [];
  for (let m = 72; out.length < 6 && m <= 105; m++) if (pcs.has(m % 12)) out.push(m);
  return out.slice(0, 6);
}

export class MusicEngine {
  constructor(ctx, { offline = false, mood = 'question' } = {}) {
    this.ctx = ctx;
    this.offline = offline;
    this.mood = mood;
    this.bpm = 72;
    this.beatDur = 60 / this.bpm;
    this.barDur = this.beatDur * 4;
    this._playing = false;
    this._muted = false;
    this._duck = 1;
    this._timer = null;
    this._barsScheduled = 0;
    this._nextBarTime = 0;
    this._nextBar = 0;
    this._buildGraph();
    this._applyMood(ctx.currentTime, true);
  }

  // -------------------------------------------------------------------------
  // Graph
  // -------------------------------------------------------------------------
  _buildGraph() {
    const ctx = this.ctx;
    this._outBase = 2.3; // leaves comfortable headroom while keeping the mix present on laptop speakers
    this.outGain = ctx.createGain(); this.outGain.gain.value = this._outBase;
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -17; this.compressor.knee.value = 14;
    this.compressor.ratio.value = 3.2; this.compressor.attack.value = 0.012; this.compressor.release.value = 0.28;
    this.mixBus = ctx.createGain(); this.mixBus.gain.value = 0.86;
    this.mixBus.connect(this.compressor); this.compressor.connect(this.outGain);

    if (!this.offline) {
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.6;
      this._levelBuf = new Float32Array(this.analyser.fftSize);
      this.outGain.connect(this.analyser);
    }
    this.outGain.connect(ctx.destination);

    // layer buses
    this.bus = {};
    for (const name of Object.keys(LAYER_BASE)) {
      const g = ctx.createGain(); g.gain.value = LAYER_BASE[name] * (MUSIC_MOODS[this.mood]?.[name] ?? 0.5);
      g.connect(this.mixBus); this.bus[name] = g;
    }

    // procedural convolution reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(2.9, 3.3);
    const revReturn = ctx.createGain(); revReturn.gain.value = 0.42;
    this.reverb.connect(revReturn); revReturn.connect(this.mixBus);
    const revPad = ctx.createGain(); revPad.gain.value = 0.62; this.bus.pad.connect(revPad); revPad.connect(this.reverb);
    const revBell = ctx.createGain(); revBell.gain.value = 0.6; this.bus.bells.connect(revBell); revBell.connect(this.reverb);
    const revMel = ctx.createGain(); revMel.gain.value = 0.5; this.bus.melody.connect(revMel); revMel.connect(this.reverb);
    const revTicks = ctx.createGain(); revTicks.gain.value = 0.25; this.bus.ticks.connect(revTicks); revTicks.connect(this.reverb);

    // soft echo for the music-box bells
    this.delay = ctx.createDelay(1.2); this.delay.delayTime.value = this.beatDur * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.25;
    const fbFilter = ctx.createBiquadFilter(); fbFilter.type = 'lowpass'; fbFilter.frequency.value = 2300;
    const delaySend = ctx.createGain(); delaySend.gain.value = 0.34;
    const delayReturn = ctx.createGain(); delayReturn.gain.value = 0.26;
    this.bus.bells.connect(delaySend); delaySend.connect(this.delay); this.delay.connect(fb); fb.connect(fbFilter); fbFilter.connect(this.delay);
    this.delay.connect(delayReturn); delayReturn.connect(this.mixBus);

    // shared noise buffer for air and tick clicks
    this._noise = this._makeNoise(3.2);
  }

  _makeNoise(seconds) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    const rng = makeRng(1337);
    for (let i = 0; i < n; i++) d[i] = rng() * 2 - 1;
    return buf;
  }

  _makeImpulse(seconds, decay) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch), rng = makeRng(9001 + ch * 77);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const x = rng() * 2 - 1;
        lp += (x - lp) * (0.16 + 0.4 * Math.exp(-t * 1.8));
        const fadeIn = Math.min(1, t / 0.012);
        d[i] = lp * Math.exp(-decay * t) * fadeIn * 0.75;
      }
    }
    return buf;
  }

  _startAir(t) {
    if (this._airStarted) return;
    this._airStarted = true;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this._noise; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 0.55;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
    const lvl = ctx.createGain(); lvl.gain.value = 0.5;
    src.connect(bp); bp.connect(hp); hp.connect(lvl); lvl.connect(this.bus.air);
    // slow, barely perceptible breathing of the air band
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 170;
    lfo.connect(lfoGain); lfoGain.connect(bp.frequency);
    src.start(t); lfo.start(t);
  }

  // -------------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------------
  setMood(name, immediate = false) {
    if (!MUSIC_MOODS[name]) return;
    this.mood = name;
    this._applyMood(this.ctx.currentTime, immediate);
  }
  _applyMood(t, immediate = false) {
    const m = MUSIC_MOODS[this.mood] || MUSIC_MOODS.question;
    for (const name of Object.keys(this.bus)) {
      const target = LAYER_BASE[name] * (m[name] ?? 0.5);
      const p = this.bus[name].gain;
      if (immediate) { p.cancelScheduledValues(0); p.setValueAtTime(target, t); }
      else { p.setTargetAtTime(target, t, 0.75); }
    }
  }
  setMuted(muted) {
    this._muted = !!muted; this._updateOutGain();
  }
  get muted() { return this._muted; }
  setDuck(amount = 1) {
    amount = Math.max(0.05, Math.min(1, amount));
    if (Math.abs(amount - this._duck) < 0.01) return;
    this._duck = amount; this._updateOutGain();
  }
  _updateOutGain() {
    const target = this._muted ? 0 : this._outBase * this._duck;
    const p = this.outGain.gain, t = this.ctx.currentTime;
    p.cancelScheduledValues(t); p.setTargetAtTime(target, t, 0.14);
  }
  async resume() {
    if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch (e) { /* ignore */ } }
    if (this._playing) this._tick();
  }
  async suspend() { if (this.ctx.state === 'running') { try { await this.ctx.suspend(); } catch (e) { /* ignore */ } } }
  start() {
    if (this._playing) return;
    this._playing = true;
    const t0 = this.ctx.currentTime + 0.14;
    this._nextBar = 0; this._nextBarTime = t0; this._barsScheduled = 0;
    this._startAir(this.ctx.currentTime + 0.02);
    this._tick();
    if (!this._timer && !this.offline) this._timer = setInterval(() => this._tick(), 85);
  }
  _tick() {
    if (!this._playing || this.offline) return;
    const now = this.ctx.currentTime, lookahead = 1.25;
    if (this._nextBarTime < now - 0.08) {
      const skip = Math.floor((now - this._nextBarTime) / this.barDur) + 1;
      this._nextBar += skip; this._nextBarTime += skip * this.barDur;
    }
    let guard = 0;
    while (this._nextBarTime < now + lookahead && guard++ < 4) {
      this._scheduleBar(this._nextBar, this._nextBarTime);
      this._nextBar++; this._nextBarTime += this.barDur;
    }
  }
  // Schedule everything and render through an OfflineAudioContext (used by tests/verification).
  async renderOffline(seconds = 12) {
    const t0 = 0.08;
    this._startAir(0.02);
    let t = t0, bar = 0;
    while (t < seconds) { this._scheduleBar(bar, t); bar++; t += this.barDur; }
    return this.ctx.startRendering();
  }
  getState() {
    let level = 0;
    if (this.analyser) {
      try { this.analyser.getFloatTimeDomainData(this._levelBuf); let s = 0; for (let i = 0; i < this._levelBuf.length; i++) s += this._levelBuf[i] * this._levelBuf[i]; level = Math.sqrt(s / this._levelBuf.length); } catch (e) { level = 0; }
    }
    return { playing: this._playing, muted: this._muted, duck: this._duck, mood: this.mood, ctxState: this.ctx.state, sampleRate: this.ctx.sampleRate, barsScheduled: this._nextBar, level: +level.toFixed(4) };
  }

  // -------------------------------------------------------------------------
  // Per-bar scheduling
  // -------------------------------------------------------------------------
  _scheduleBar(barIdx, t) {
    const chord = PROGRESSION[barIdx % PROGRESSION.length];
    const cycle = Math.floor(barIdx / PROGRESSION.length);
    const rng = makeRng(4241 + barIdx * 97 + cycle * 13);
    const beat = this.beatDur, barDur = this.barDur;
    this._schedulePad(chord.pad, t, barDur, barIdx);
    this._scheduleBass(chord.bass, t, beat);
    this._scheduleBells(chord.pad, t, beat, barIdx, cycle, rng);
    this._scheduleTicks(t, beat, barIdx);
    this._scheduleMelody(t, beat, barIdx, cycle);
    this._barsScheduled++;
  }

  _schedulePad(notes, t, dur, barIdx) {
    const ctx = this.ctx;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 0.35;
    const cutoff = 620 + 140 * Math.sin(barIdx * 0.7) + 60 * Math.sin(barIdx * 1.9);
    filt.frequency.setValueAtTime(cutoff, t);
    filt.frequency.linearRampToValueAtTime(cutoff + 340, t + dur * 0.55);
    filt.frequency.linearRampToValueAtTime(cutoff + 60, t + dur + 1.6);
    const g = ctx.createGain();
    const attack = 0.95, hold = Math.max(0.2, dur - 0.2), release = 2.1;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + attack);
    g.gain.setValueAtTime(1, t + hold);
    g.gain.linearRampToValueAtTime(0, t + hold + release);
    filt.connect(g); g.connect(this.bus.pad);
    const stopT = t + hold + release + 0.1;
    notes.forEach((m, idx) => {
      const f = midiToFreq(m);
      const noteGain = 0.038 * (idx === 0 ? 1.15 : 0.92);
      for (const [type, cents, lvl, off] of [['sawtooth', -7, 0.5, 0], ['sawtooth', 7, 0.5, 0.012], ['triangle', 0, 0.85, 0.02]]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents;
        const vg = ctx.createGain(); vg.gain.value = noteGain * lvl;
        o.connect(vg); vg.connect(filt);
        const st = t + off; o.start(st); o.stop(stopT + 0.05);
      }
    });
  }

  _scheduleBass(notes, t, beat) {
    const ctx = this.ctx;
    const [root, fifth] = notes;
    const mk = (midi, st, beats, level) => {
      const f = midiToFreq(midi);
      const dur = beat * beats, rel = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(level, st + 0.07);
      g.gain.setTargetAtTime(level * 0.72, st + 0.1, 0.5);
      g.gain.setValueAtTime(level * 0.7, st + dur);
      g.gain.linearRampToValueAtTime(0, st + dur + rel);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210; lp.Q.value = 0.4;
      lp.connect(g); g.connect(this.bus.bass);
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2; // octave harmonic, soft
      const v1 = ctx.createGain(); v1.gain.value = 0.155;
      const v2 = ctx.createGain(); v2.gain.value = 0.028;
      o1.connect(v1); v1.connect(lp); o2.connect(v2); v2.connect(lp);
      o1.start(st); o2.start(st); o1.stop(st + dur + rel + 0.1); o2.stop(st + dur + rel + 0.1);
    };
    mk(root, t, 1.72, 1);
    mk(fifth, t + beat * 2, 1.45, 0.64);
  }

  _bell(midi, st, vel, decaySec, pan = 0) {
    const ctx = this.ctx, f = midiToFreq(midi);
    const carrier = ctx.createOscillator(); carrier.type = 'sine'; carrier.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 3.01;
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(f * 0.62, st);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.02), st + decaySec * 0.55);
    mod.connect(modGain); modGain.connect(carrier.frequency);
    const g = ctx.createGain();
    const peak = 0.15 * vel;
    g.gain.setValueAtTime(0, st);
    g.gain.linearRampToValueAtTime(peak, st + 0.006);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0005, peak * 0.22), st + 0.32);
    g.gain.exponentialRampToValueAtTime(0.0004, st + decaySec);
    const out = ctx.createGain(); out.gain.value = 1;
    let tail = out;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.65, Math.min(0.65, pan));
      out.connect(p); tail = p;
    }
    carrier.connect(g); g.connect(out); tail.connect(this.bus.bells);
    carrier.start(st); mod.start(st); carrier.stop(st + decaySec + 0.08); mod.stop(st + decaySec + 0.08);
  }

  _scheduleBells(pad, t, beat, barIdx, cycle, rng) {
    const ladder = chordLadder(pad);
    const pi = (barIdx * 2 + cycle) % ARP_PATTERNS.length;
    const pat = ARP_PATTERNS[pi];
    const swing = 0.0;
    pat.forEach((idx, step) => {
      if (idx === null) return;
      const st = t + step * beat * 0.5 + (step % 2 ? swing : 0);
      const accent = step === 0 ? 1.0 : step === 4 ? 0.86 : (step % 2 === 0 ? 0.72 : 0.58);
      const midi = ladder[Math.min(ladder.length - 1, idx)];
      const decay = Math.max(1.15, 2.05 - (midi - 72) * 0.035) + (step === 0 ? 0.25 : 0);
      const vel = accent * (0.82 + rng() * 0.16);
      const pan = (rng() * 2 - 1) * 0.42 + (step % 2 ? 0.12 : -0.12);
      this._bell(midi, st, vel, decay, pan);
      if (step === 0 && cycle % 2 === 1) this._bell(midi + 12, st + 0.02, vel * 0.28, decay * 0.8, -pan * 0.6);
    });
    // gentle high sparkle at the end of some bars
    if (barIdx % 2 === 1 || cycle % 2 === 1) {
      const high = ladder[ladder.length - 1] + 12;
      const st = t + beat * (3.5 + (rng() > 0.5 ? 0.25 : 0));
      this._bell(Math.min(high, 96), st, 0.31 + rng() * 0.1, 1.6, (rng() * 2 - 1) * 0.5);
    }
  }

  _scheduleTicks(t, beat, barIdx) {
    const ctx = this.ctx;
    const mk = (st, high, level) => {
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = high ? 1720 : 1280;
      o.frequency.setValueAtTime(f0, st);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.62, st + 0.035);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(level, st + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0004, st + 0.065);
      o.connect(g); g.connect(this.bus.ticks);
      o.start(st); o.stop(st + 0.09);
    };
    for (let b = 0; b < 4; b++) {
      const high = (b + barIdx) % 2 === 0;
      mk(t + b * beat, high, b === 0 ? 0.062 : (b === 2 ? 0.05 : 0.042));
      mk(t + (b + 0.5) * beat, !high, 0.02); // very soft off-beat tock
    }
  }

  _melody(midi, st, durSec, vel) {
    const ctx = this.ctx, f = midiToFreq(midi);
    const rel = 0.7, attack = 0.065;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, st);
    g.gain.linearRampToValueAtTime(0.165 * vel, st + attack);
    g.gain.setTargetAtTime(0.118 * vel, st + attack, 0.35);
    g.gain.setValueAtTime(0.112 * vel, st + Math.max(attack + 0.05, durSec * 0.9));
    g.gain.linearRampToValueAtTime(0, st + Math.max(attack + 0.05, durSec * 0.9) + rel);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2100; lp.Q.value = 0.3;
    lp.connect(g); g.connect(this.bus.melody);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 3;
    const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = f * 2;
    const v1 = ctx.createGain(); v1.gain.value = 0.82;
    const v2 = ctx.createGain(); v2.gain.value = 0.16;
    const v3 = ctx.createGain(); v3.gain.value = 0.075;
    o1.connect(v1); v1.connect(lp); o2.connect(v2); v2.connect(lp); o3.connect(v3); v3.connect(lp);
    // gentle vibrato
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.1;
    const lfoG = ctx.createGain(); lfoG.gain.value = 4.2;
    lfo.connect(lfoG); lfoG.connect(o1.detune); lfoG.connect(o2.detune);
    const stopT = st + Math.max(attack + 0.05, durSec * 0.9) + rel + 0.1;
    for (const o of [o1, o2, o3, lfo]) { o.start(st); o.stop(stopT); }
  }

  _scheduleMelody(t, beat, barIdx, cycle) {
    const bar = barIdx % 8;
    const notes = THEME[bar];
    for (const [off, beats, midi, vel] of notes) {
      // every second cycle adds a soft lower harmony line a third/fourth below on longer notes
      const addHarmony = cycle % 2 === 1 && beats >= 1.5;
      this._melody(midi, t + off * beat, beats * beat * 0.94, vel);
      if (addHarmony) {
        const harmony = bar === 7 ? midi - 5 : midi - (bar % 2 ? 3 : 4);
        this._melody(harmony, t + off * beat + 0.025, beats * beat * 0.9, vel * 0.34);
      }
    }
  }
}
