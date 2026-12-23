/** Optional procedural Web Audio: wind, sleigh bells, steam chuff, and whistle. */

export class WinterAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
    this.wind = null;
    this.nextBell = 0;
    this.nextChuff = 0;
    this.nextWhistle = 0;
  }

  ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    this.startWind();
  }

  startWind() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.wind = { src, filter, gain };
  }

  setEnabled(on) {
    this.ensure();
    if (!this.ctx) return;
    this.enabled = on;
    if (this.ctx.state === "suspended") this.ctx.resume();
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.linearRampToValueAtTime(on ? 0.9 : 0, now + 0.18);
  }

  ping(freq, dur, gainValue, type = "sine") {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = 0;
    osc.connect(g);
    g.connect(this.master);
    const t = ctx.currentTime;
    g.gain.linearRampToValueAtTime(gainValue, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, gainValue, freq) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
  }

  update(time, train) {
    if (!this.enabled || !this.ctx) return;
    if (time > this.nextBell) {
      this.ping(1480 + Math.random() * 220, 0.18, 0.035);
      this.ping(1860 + Math.random() * 180, 0.14, 0.02);
      this.nextBell = time + 1.6 + Math.random() * 2.4;
    }
    const moving = Math.abs(train.speed) > 0.04;
    if (moving && time > this.nextChuff) {
      this.noiseBurst(0.12, 0.07, 380);
      this.nextChuff = time + 0.28;
    }
    if (train.whistle && time > this.nextWhistle) {
      this.ping(620, 0.55, 0.05, "triangle");
      this.ping(930, 0.42, 0.03, "sine");
      this.nextWhistle = time + 6.5;
    }
  }
}
