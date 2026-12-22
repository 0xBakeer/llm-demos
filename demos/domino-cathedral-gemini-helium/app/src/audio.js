// Procedural Web Audio soundscape: porcelain domino clacks, steel spheres, crystal shatters, shockwave bloom.

export class CathedralAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.lastClackTime = 0;
    this.clackCountWindow = 0;
    this.windowStart = 0;
    this.lastSphereTime = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.34 : 0.0;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      // Short crisp white-noise burst buffer for transient porcelain tap
      const len = Math.floor(this.ctx.sampleRate * 0.08);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.14));
      }
    } catch {
      this.ctx = null;
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(on ? 0.34 : 0.0, now, 0.04);
    }
  }

  playDominoClack(intensity = 0.7, pitchJitter = 1.0, timeScale = 1.0) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Rate-limit dense cascades so they shimmer like rushing porcelain rain
    if (now - this.windowStart > 0.12) {
      this.windowStart = now;
      this.clackCountWindow = 0;
    }
    if (this.clackCountWindow > 6 || now - this.lastClackTime < 0.014) return;
    this.lastClackTime = now;
    this.clackCountWindow++;

    const vol = Math.min(1, Math.max(0.08, intensity)) * 0.32;
    const pitchScale = (0.72 + 0.28 * timeScale) * pitchJitter;

    // Resonant ceramic body mode (crisp warm ivory knock)
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    const f1 = (980 + Math.random() * 340) * pitchScale;
    osc1.frequency.setValueAtTime(f1, now);
    osc1.frequency.exponentialRampToValueAtTime(f1 * 0.62, now + 0.042);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(vol * 0.55, now);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    osc1.connect(g1);
    g1.connect(this.master);
    osc1.start(now);
    osc1.stop(now + 0.06);

    // High porcelain ping overtone
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    const f2 = (2650 + Math.random() * 750) * pitchScale;
    osc2.frequency.setValueAtTime(f2, now);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(vol * 0.22, now);
    g2.gain.exponentialRampToValueAtTime(0.0006, now + 0.036);
    osc2.connect(g2);
    g2.connect(this.master);
    osc2.start(now);
    osc2.stop(now + 0.04);

    // Transient tap noise filtered through bandpass
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1950 * pitchScale;
      bp.Q.value = 2.6;
      const gn = this.ctx.createGain();
      gn.gain.setValueAtTime(vol * 0.85, now);
      gn.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      src.connect(bp);
      bp.connect(gn);
      gn.connect(this.master);
      src.start(now);
      src.stop(now + 0.04);
    }
  }

  playSphereHit(intensity = 0.8) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastSphereTime < 0.045) return;
    this.lastSphereTime = now;

    const vol = Math.min(1, Math.max(0.15, intensity)) * 0.42;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220 + Math.random() * 55, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.17);

    // Metallic ring
    const ring = this.ctx.createOscillator();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1420 + Math.random() * 180, now);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(vol * 0.25, now);
    rg.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
    ring.connect(rg);
    rg.connect(this.master);
    ring.start(now);
    ring.stop(now + 0.12);
  }

  playCrystalShatter() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [1975, 2489, 2960, 3520, 4186, 4978];
    for (let i = 0; i < 6; i++) {
      const delay = i * 0.018 + Math.random() * 0.025;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i] * (0.94 + Math.random() * 0.14), now + delay);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(0.11, now + delay + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0006, now + delay + 0.36 + Math.random() * 0.24);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.65);
    }
  }

  playLeverTip() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playShockwave() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.85);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.9);

    // Golden harmonic bloom
    [293.66, 440, 587.33].forEach((freq, idx) => {
      const h = this.ctx.createOscillator();
      h.type = 'sine';
      h.frequency.setValueAtTime(freq, now + idx * 0.03);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.0001, now + idx * 0.03);
      hg.gain.linearRampToValueAtTime(0.06, now + 0.12);
      hg.gain.exponentialRampToValueAtTime(0.0006, now + 1.15);
      h.connect(hg);
      hg.connect(this.master);
      h.start(now + idx * 0.03);
      h.stop(now + 1.2);
    });
  }

  playRebuild() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [261.63, 329.63, 392.0, 523.25].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.88, now + idx * 0.05);
      osc.frequency.exponentialRampToValueAtTime(freq, now + idx * 0.05 + 0.75);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + idx * 0.05);
      g.gain.linearRampToValueAtTime(0.055, now + idx * 0.05 + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.05 + 1.25);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 1.3);
    });
  }

  playPlaceDomino() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480 + Math.random() * 160, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.035);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.05);
  }
}
