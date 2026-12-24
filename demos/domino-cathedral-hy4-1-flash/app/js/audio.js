// Procedural Web Audio: porcelain clacks, chrome impacts, crystal chimes, shockwave.
import { clamp } from './math.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.noise = null;
    this.recent = 0;
    this.windowStart = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.24;
      this.master.connect(this.ctx.destination);
      // Short reusable white-noise buffer
      const n = Math.floor(this.ctx.sampleRate * 0.4);
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const ch = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master) this.master.gain.setTargetAtTime(this.enabled ? 0.24 : 0, this.ctx.currentTime, 0.02);
    if (this.enabled) this.unlock();
    return this.enabled;
  }

  bus(pan = 0, gain = 1) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -0.85, 0.85);
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  tone(dest, freq, dur, amp, type = 'sine', detune = 0, slideTo = 0) {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  burst(dest, freq, q, dur, amp) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(type, pos, strength = 1, camPos = [0, 0, 0]) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (now - this.windowStart > 120) { this.windowStart = now; this.recent = 0; }
    if (type === 'porcelain' && this.recent > 12) return;
    if (type === 'porcelain') this.recent++;

    const d = Math.hypot(pos[0] - camPos[0], pos[1] - camPos[1], pos[2] - camPos[2]);
    const atten = 1 / (1 + d * 0.055);
    const pan = clamp((pos[0] - camPos[0]) * 0.04, -0.8, 0.8);
    const s = clamp(strength, 0, 1) * atten;
    if (s < 0.02) return;

    if (type === 'porcelain' || type === 'clack') {
      const dest = this.bus(pan, s * (type === 'porcelain' ? 0.5 : 0.72));
      const base = 1350 + Math.random() * 620;
      this.burst(dest, base * 1.9, 3.5, 0.038, 0.55);
      this.tone(dest, base, 0.055, 0.42, 'sine');
      this.tone(dest, base * 1.87, 0.042, 0.24, 'triangle');
    } else if (type === 'steel') {
      const dest = this.bus(pan, s * 0.75);
      this.burst(dest, 4200, 5, 0.05, 0.35);
      this.tone(dest, 2180 + Math.random() * 260, 0.22, 0.3, 'sine');
      this.tone(dest, 3890, 0.16, 0.16, 'sine');
      this.tone(dest, 6120, 0.11, 0.09, 'sine');
    } else if (type === 'crystal') {
      const dest = this.bus(pan, s * 0.9);
      this.burst(dest, 6200, 2.5, 0.22, 0.32);
      for (let i = 0; i < 5; i++) {
        this.tone(dest, 2400 + Math.random() * 4600, 0.28 + Math.random() * 0.45,
          0.12 + Math.random() * 0.1, 'sine');
      }
    } else if (type === 'launch') {
      const dest = this.bus(pan, s * 0.7);
      this.burst(dest, 900, 1.2, 0.18, 0.28);
      this.tone(dest, 320, 0.16, 0.26, 'triangle', 0, 680);
    } else if (type === 'shock') {
      const dest = this.bus(0, s * 0.95);
      this.tone(dest, 120, 0.7, 0.55, 'sine', 0, 36);
      this.burst(dest, 420, 0.7, 0.45, 0.45);
    } else if (type === 'rebuild') {
      const dest = this.bus(0, 0.65);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => {
        setTimeout(() => {
          if (!this.ctx || !this.enabled) return;
          this.tone(dest, f, 0.45, 0.14, 'sine');
        }, i * 75);
      });
    }
  }
}
