// audio.js — synthesized sound design for DOMINO CATHEDRAL.
// Everything is generated with WebAudio oscillators + noise buffers:
// porcelain clacks, stone thuds, glass shatters, whooshes, booms and a
// soft bloom chime. No samples, no external files.

import { clamp } from './math.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this._noise = null;
    this._recent = 0; // voice budget, decays in update()
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      this._noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setEnabled(v) {
    this.enabled = v;
    if (v) this.ensure();
  }

  update(dt) {
    this._recent = Math.max(0, this._recent - dt * 13);
  }

  _canPlay(cost) {
    if (!this.enabled || !this.ensure()) return false;
    if (this._recent > 9) return false;
    this._recent += cost;
    return true;
  }

  _noiseSrc(t, dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.start(t, Math.random() * 0.6, dur);
    return src;
  }

  _env(t, peak, attack, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  // porcelain domino clack — bright filtered tick + short resonant ring
  clack(intensity = 0.6) {
    if (!this._canPlay(1)) return;
    const t = this.ctx.currentTime;
    const amp = clamp(intensity, 0.12, 1);

    const src = this._noiseSrc(t, 0.09);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2300 + Math.random() * 1500;
    bp.Q.value = 9;
    const g = this._env(t, 0.42 * amp, 0.004, 0.06);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.stop(t + 0.1);

    const o = this.ctx.createOscillator();
    o.type = 'sine';
    const f0 = 1500 + Math.random() * 950;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 0.09);
    const og = this._env(t, 0.14 * amp, 0.005, 0.11);
    o.connect(og); og.connect(this.master);
    o.start(t); o.stop(t + 0.14);
  }

  // heavy body hitting stone — low thud
  thud(intensity = 0.6) {
    if (!this._canPlay(1.2)) return;
    const t = this.ctx.currentTime;
    const amp = clamp(intensity, 0.15, 1);

    const src = this._noiseSrc(t, 0.16);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = this._env(t, 0.4 * amp, 0.006, 0.14);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.stop(t + 0.18);

    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(58, t + 0.16);
    const og = this._env(t, 0.3 * amp, 0.006, 0.16);
    o.connect(og); og.connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  // glass pillar shattering — clustered bright partials + sparkling noise
  shatter() {
    if (!this._canPlay(2)) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const dt = i * 0.012 + Math.random() * 0.01;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 2100 + Math.random() * 4200;
      const g = this._env(t + dt, 0.09, 0.003, 0.22 + Math.random() * 0.2);
      o.connect(g); g.connect(this.master);
      o.start(t + dt); o.stop(t + dt + 0.5);
    }
    const src = this._noiseSrc(t, 0.3);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g = this._env(t, 0.22, 0.004, 0.26);
    src.connect(hp); hp.connect(g); g.connect(this.master);
    src.stop(t + 0.32);
  }

  // launch / rebuild sweep
  whoosh(intensity = 0.6) {
    if (!this._canPlay(1.4)) return;
    const t = this.ctx.currentTime;
    const amp = clamp(intensity, 0.2, 1);
    const src = this._noiseSrc(t, 0.34);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1500, t + 0.3);
    const g = this._env(t, 0.2 * amp, 0.05, 0.26);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.stop(t + 0.36);
  }

  // shockwave / bloom impact
  boom() {
    if (!this._canPlay(2)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(84, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.5);
    const g = this._env(t, 0.5, 0.01, 0.55);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.62);

    const src = this._noiseSrc(t, 0.4);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.4);
    const ng = this._env(t, 0.3, 0.008, 0.38);
    src.connect(lp); lp.connect(ng); ng.connect(this.master);
    src.stop(t + 0.42);
  }

  // soft golden chime for the bloom finale
  chime() {
    if (!this._canPlay(1.6)) return;
    const t = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < freqs.length; i++) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freqs[i];
      const g = this._env(t + i * 0.07, 0.07, 0.02, 1.1);
      o.connect(g); g.connect(this.master);
      o.start(t + i * 0.07); o.stop(t + i * 0.07 + 1.3);
    }
  }

  // tiny UI / placement tick
  tick() {
    if (!this._canPlay(0.5)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 1900 + Math.random() * 500;
    const g = this._env(t, 0.06, 0.002, 0.04);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.06);
  }

  // map a physics impact event to the right voice
  impact(intensity, tag, ka, kb) {
    if (tag === 'shard') { this.clack(intensity * 0.5); return; }
    if (ka === 'sphere' || kb === 'sphere') {
      if (intensity > 0.55) this.thud(intensity);
      else this.clack(intensity);
      return;
    }
    if (tag === 'pendulum' || tag === 'deco-pendulum' || tag === 'seesaw' || tag === 'catapult') {
      this.thud(intensity * 0.8);
      return;
    }
    this.clack(intensity);
  }
}