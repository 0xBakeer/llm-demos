// audio.js — subtle procedural Web Audio porcelain clacks, shatters and whooshes.
// No audio files: everything is synthesized from noise buffers and oscillators.

import { clamp } from './math.js';
import { MAT } from './physics.js';

export class AudioFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.recent = [];
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.3);
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  throttle() {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    this.recent = this.recent.filter((t) => now - t < 0.09);
    if (this.recent.length > 13) return false;
    this.recent.push(now);
    return true;
  }

  baseFreq(mat) {
    switch (mat) {
      case MAT.GOLD: return 1900;
      case MAT.STEEL: return 2600;
      case MAT.OBSIDIAN: return 1150;
      case MAT.COBALT: return 2300;
      case MAT.RUBY: return 3200;
      case MAT.EMERALD: return 2900;
      default: return 3000;
    }
  }

  clack(strength, pan, mat) {
    if (!this.ctx || this.muted || !this.throttle()) return;
    const t = this.ctx.currentTime;
    const s = clamp(strength, 0.05, 1);
    const base = this.baseFreq(mat) * (0.8 + Math.random() * 0.5);
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(this.master);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = base;
    bp.Q.value = 5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2 * s + 0.015, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08 + Math.random() * 0.05);
    src.connect(bp);
    bp.connect(g);
    g.connect(p);
    src.start(t, Math.random() * 0.2, 0.16);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = base * 1.5 * (0.9 + Math.random() * 0.3);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(0.045 * s + 0.004, t + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(g2);
    g2.connect(p);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  shatter(pan) {
    if (!this.ctx || this.muted || !this.throttle()) return;
    const t = this.ctx.currentTime;
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(this.master);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    src.connect(hp);
    hp.connect(g);
    g.connect(p);
    src.start(t, 0, 0.3);
    for (let i = 0; i < 4; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 2500 + Math.random() * 3500;
      const g2 = this.ctx.createGain();
      const tt = t + Math.random() * 0.12;
      g2.gain.setValueAtTime(0.0001, tt);
      g2.gain.exponentialRampToValueAtTime(0.03, tt + 0.004);
      g2.gain.exponentialRampToValueAtTime(0.0001, tt + 0.09);
      osc.connect(g2);
      g2.connect(p);
      osc.start(tt);
      osc.stop(tt + 0.1);
    }
  }

  whoosh() {
    if (!this.ctx || this.muted || !this.throttle()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(250, t);
    lp.frequency.exponentialRampToValueAtTime(2200, t + 0.18);
    lp.frequency.exponentialRampToValueAtTime(300, t + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.6);
  }

  rebuild() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 1.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 1.25);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(3000, t + 1.1);
    bp.Q.value = 2;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(0.035, t + 0.4);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    src.connect(bp);
    bp.connect(g2);
    g2.connect(this.master);
    src.start(t);
    src.stop(t + 1.25);
  }
}
