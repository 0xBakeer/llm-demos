// CPU particle lights: the once-per-cycle exhale fountain that drifts back
// into the whale, and the streams raised by tapping the canal. Particles are
// rendered with the same paper-lantern sprite as the whale.

import { rng, v3 } from './glutil.js';
import { bodyPointWorld } from './whale.js';

const MAX_PARTICLES = 900;
const FLOATS_PER = 8; // pos(3), size, seed, hue, alpha, spare

export class Particles {
  constructor(seed) {
    this.rand = rng(seed);
    this.pool = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool.push({
        active: false,
        pos: [0, 0, 0],
        vel: [0, 0, 0],
        age: 0,
        freeTime: 0,
        life: 0,
        state: 0, // 0 free, 1 homing
        targetU: 0,
        targetTheta: 0,
        targetRad: 1,
        size: 0.15,
        seed: 0,
        hue: 0.5,
        spin: 0,
        spinPhase: 0,
        flash: 0,
      });
    }
    this.cursor = 0;
    this.buffer = new Float32Array(MAX_PARTICLES * FLOATS_PER);
    this.activeCount = 0;
  }

  spawn(opts) {
    // recycle oldest slot
    let p = null;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.cursor + i) % MAX_PARTICLES;
      if (!this.pool[idx].active) { p = this.pool[idx]; this.cursor = (idx + 1) % MAX_PARTICLES; break; }
    }
    if (!p) {
      p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    }
    p.active = true;
    p.pos = opts.pos.slice();
    p.vel = opts.vel.slice();
    p.age = 0;
    p.freeTime = opts.freeTime;
    p.life = opts.life;
    p.state = 0;
    p.targetU = opts.targetU;
    p.targetTheta = opts.targetTheta;
    p.targetRad = opts.targetRad !== undefined ? opts.targetRad : 1.0;
    p.size = opts.size;
    p.seed = this.rand();
    p.hue = opts.hue;
    p.spin = opts.spin || 0;
    p.spinPhase = this.rand() * Math.PI * 2;
    p.flash = 0;
  }

  // Exhale: a loose fountain of lights from the blowhole.
  spawnExhale(originWorld, forwardWorld, count) {
    const r = this.rand;
    for (let i = 0; i < count; i++) {
      const up = 1.3 + r() * 1.5;
      const fwd = 0.5 + r() * 1.2;
      const side = (r() - 0.5) * 1.6;
      const vel = [
        forwardWorld[0] * fwd + (r() - 0.5) * 0.9,
        up,
        forwardWorld[2] * fwd + side,
      ];
      this.spawn({
        pos: [originWorld[0] + (r() - 0.5) * 0.9, originWorld[1] + (r() - 0.5) * 0.3, originWorld[2] + (r() - 0.5) * 0.9],
        vel,
        freeTime: 1.8 + r() * 1.4,
        life: 6.0 + r() * 2.5,
        targetU: 0.08 + r() * 0.8,
        targetTheta: r() * Math.PI * 2,
        size: 0.07 + r() * 0.05,
        hue: 0.15 + r() * 0.45,
      });
    }
  }

  // Tap stream: lights spiral up from the water, then join the whale.
  spawnTap(pointWorld, whaleCenter, count) {
    const r = this.rand;
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const rad = r() * 0.5;
      const pos = [pointWorld[0] + Math.cos(a) * rad, 0.05, pointWorld[2] + Math.sin(a) * rad];
      const up = 2.0 + r() * 1.6;
      const tang = 1.2 + r() * 1.4;
      const vel = [Math.cos(a + Math.PI / 2) * tang, up, Math.sin(a + Math.PI / 2) * tang];
      this.spawn({
        pos,
        vel,
        freeTime: 1.0 + r() * 0.7,
        life: 5.5 + r() * 2.0,
        targetU: 0.05 + r() * 0.9,
        targetTheta: r() * Math.PI * 2,
        size: 0.07 + r() * 0.05,
        hue: 0.2 + r() * 0.5,
        spin: 1.5 + r() * 2.0,
      });
    }
  }

  update(dt, time, whaleParams) {
    let n = 0;
    const buf = this.buffer;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age > p.life) {
        p.active = false;
        continue;
      }
      if (p.state === 0) {
        // ballistic with drag and slight buoyancy
        p.vel[1] += 0.12 * dt;
        const drag = Math.pow(0.985, dt * 60);
        p.vel[0] *= drag; p.vel[1] *= drag; p.vel[2] *= drag;
        if (p.spin) {
          // spiral around the spawn column
          const a = p.spinPhase + p.age * p.spin;
          p.vel[0] += Math.cos(a) * p.spin * dt * 2.0;
          p.vel[2] += Math.sin(a) * p.spin * dt * 2.0;
        }
        p.pos[0] += p.vel[0] * dt;
        p.pos[1] += p.vel[1] * dt;
        p.pos[2] += p.vel[2] * dt;
        if (p.pos[1] < 0.03) { p.pos[1] = 0.03; p.vel[1] = Math.abs(p.vel[1]) * 0.3; }
        if (p.age > p.freeTime) p.state = 1;
      } else {
        // homing towards a moving anchor on the whale body
        const target = bodyPointWorld(p.targetU, p.targetTheta, p.targetRad, whaleParams);
        const to = v3.sub(target, p.pos);
        const dist = v3.len(to);
        const k = Math.min(1, dt * (1.6 + p.age * 0.5));
        p.pos = v3.add(p.pos, v3.scale(to, k));
        // gentle swirl while homing
        p.pos[0] += Math.sin(p.age * 3.0 + p.seed * 20.0) * dt * 0.35;
        p.pos[1] += Math.cos(p.age * 2.6 + p.seed * 13.0) * dt * 0.35;
        if (dist < 0.30) {
          p.flash = 1.0;
          p.active = false;
          // write one last bright frame
          const o = n * FLOATS_PER;
          buf[o] = p.pos[0]; buf[o + 1] = p.pos[1]; buf[o + 2] = p.pos[2];
          buf[o + 3] = p.size * 1.6; buf[o + 4] = p.seed; buf[o + 5] = 0.1;
          buf[o + 6] = 1.6; buf[o + 7] = 0;
          n++;
          continue;
        }
      }
      // alpha envelope
      let alpha = 1.0;
      const fadeIn = Math.min(1, p.age / 0.35);
      const fadeOut = Math.min(1, (p.life - p.age) / 0.5);
      alpha = fadeIn * fadeOut;
      if (p.state === 1) alpha *= 0.85 + 0.15 * Math.sin(p.age * 6.0 + p.seed * 30.0);
      const o = n * FLOATS_PER;
      buf[o] = p.pos[0]; buf[o + 1] = p.pos[1]; buf[o + 2] = p.pos[2];
      buf[o + 3] = p.size; buf[o + 4] = p.seed; buf[o + 5] = p.hue;
      buf[o + 6] = alpha * 1.15; buf[o + 7] = 0;
      n++;
    }
    this.activeCount = n;
    return n;
  }
}
