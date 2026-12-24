// Continuous 3D rigid-body toppling, propagation, levers, pendulums, spheres & shards.
import {
  clamp, lerp, add, sub, scale, dot, cross, len, norm, dist,
  qIdentity, qAxisAngle, qMul, qNorm, qConj, qRotate, qSlerp,
} from './math.js';

const UP = [0, 1, 0];
const DOM_W = 0.40, DOM_H = 0.86, DOM_T = 0.13;
const INERTIA_PIVOT = (DOM_H * DOM_H + DOM_T * DOM_T) / 3; // unit mass about bottom edge

function quatFromOmega(w, dt) {
  const a = len(w) * dt * 0.5;
  if (a < 1e-7) return qIdentity();
  const n = scale(w, 1 / len(w));
  return [n[0] * Math.sin(a), n[1] * Math.sin(a), n[2] * Math.sin(a), Math.cos(a)];
}

export class World {
  constructor() {
    this.dominoes = [];
    this.platforms = [];
    this.spheres = [];
    this.levers = [];
    this.pendulums = [];
    this.pillars = [];
    this.shards = [];
    this.particles = [];
    this.ripples = [];
    this.stampQueue = [];
    this.events = [];
    this.gravity = 16.5;
    this.spacing = 0.60;
    this.chainSpeed = 1.0;
    this.time = 0;
    this.waveCenter = [0, 1, 0];
    this.waveWeight = 0;
    this.mandalaBloom = 0;
    this.trailFade = 1;
    this.rebuilding = false;
    this.rebuildT = 0;
    this.shockRing = 0;
    this.hash = new Map();
    this.ambientAccum = 0;
    this.audioCooldown = 0;
  }

  clear() {
    Object.assign(this, new World());
  }

  addPlatform(cx, topY, cz, sx, sz, yaw = 0, thickness = 0.5) {
    const id = this.platforms.length;
    this.platforms.push({ id, cx, cy: topY - thickness * 0.5, cz, hx: sx * 0.5, hz: sz * 0.5,
      top: topY, yaw, thickness, c: Math.cos(yaw), s: Math.sin(yaw) });
    return id;
  }

  platformContains(p, x, z, margin = 0) {
    const dx = x - p.cx, dz = z - p.cz;
    const lx = dx * p.c - dz * p.s;
    const lz = dx * p.s + dz * p.c;
    return Math.abs(lx) <= p.hx + margin && Math.abs(lz) <= p.hz + margin;
  }

  supportHeight(x, z, maxY = Infinity) {
    let best = 0; // hall floor
    for (const p of this.platforms) {
      if (p.top <= maxY + 0.08 && p.top > best && this.platformContains(p, x, z, 0.12)) best = p.top;
    }
    return best;
  }

  addDomino(x, y, z, yaw, color, opts = {}) {
    const qYaw = qAxisAngle(UP, yaw);
    const pushLocal = [0, 0, 1], tipAxisLocal = [1, 0, 0];
    const d = {
      id: this.dominoes.length,
      home: [x, y, z],
      pos: [x, y + DOM_H * 0.5, z],
      homeQ: qYaw,
      qYaw,
      q: qYaw,
      tipAxisLocal,
      pushLocal,
      phi: 0,
      omegaPhi: 0,
      omega: [0, 0, 0],
      vel: [0, 0, 0],
      free: false,
      fell: false,
      fallTime: 0,
      glow: 0,
      cooldown: 0,
      platform: opts.platform ?? -1,
      color,
      role: opts.role ?? 0,
      chain: opts.chain ?? 0,
      seed: Math.random(),
      rebuild: false,
      rebuildDelay: 0,
      revFromPos: null,
      revFromQ: null,
      w: opts.w || DOM_W,
      h: opts.h || DOM_H,
      t: opts.t || DOM_T,
    };
    this.dominoes.push(d);
    return d;
  }

  // Place a domino chain along a polyline, resampling to the configured spacing.
  addChain(points, colorFn, opts = {}) {
    const sp = opts.spacing ?? this.spacing;
    const chainId = opts.chain ?? this.dominoes.length;
    const placed = [];
    let carry = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const segLen = dist(a, b);
      if (segLen < 1e-4) continue;
      const dir = norm(sub(b, a));
      const yaw = Math.atan2(dir[0], dir[2]);
      let s = carry;
      while (s <= segLen) {
        const t = s / segLen;
        const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
        const color = typeof colorFn === 'function' ? colorFn(placed.length, p) : colorFn;
        const role = typeof color === 'number' ? color : (opts.role ?? 0);
        const d = this.addDomino(p[0], p[1], p[2], yaw, color, { ...opts, role, chain: chainId });
        if (opts.noFirst && placed.length === 0 && i === 0) this.dominoes.pop();
        else placed.push(d);
        s += sp;
      }
      carry = s - segLen;
    }
    return placed;
  }

  addSphere(pos, vel, color = [0.82, 0.86, 0.92], opts = {}) {
    const s = {
      pos: [...pos], home: [...pos], vel: [...vel], r: opts.r || 0.27,
      color, active: true, rebuild: false, revFromPos: null, cooldown: 0,
      lever: opts.lever ?? -1, kind: opts.kind || 'steel',
    };
    this.spheres.push(s);
    return s;
  }

  addLever(pivot, dir, length, opts = {}) {
    const axis = norm(cross(UP, dir));
    const l = {
      pivot: [...pivot], axis, dir: norm(dir), length,
      angle: opts.angle || 0, omega: 0, rest: opts.rest || 0,
      k: opts.k ?? 26, damp: opts.damp ?? 3.2,
      threshold: opts.threshold ?? 0.24,
      launchSpeed: opts.launchSpeed ?? 10.5,
      launchUp: opts.launchUp ?? 6.2,
      launched: false,
      sphereIdx: opts.sphereIdx ?? -1,
      color: opts.color || [0.85, 0.68, 0.34],
    };
    this.levers.push(l);
    return l;
  }

  addPendulum(pivot, dir, length, opts = {}) {
    const axis = norm(cross(UP, dir));
    const p = {
      pivot: [...pivot], axis, dir: norm(dir), length,
      angle: opts.angle || 0, omega: 0,
      damp: opts.damp ?? 0.35,
      phase: opts.phase || Math.random() * 6.28,
      idle: opts.idle ?? 0.14,
      bobR: opts.bobR ?? 0.34,
      color: opts.color || [0.9, 0.73, 0.4],
    };
    this.pendulums.push(p);
    return p;
  }

  addPillar(x, y, z, height, radius, color) {
    const p = { pos: [x, y, z], height, radius, color, intact: true, shake: 0 };
    this.pillars.push(p);
    return p;
  }

  // ---- Impulses & triggers ----

  tipDomino(d, pushDirWorld, strength) {
    const dir = norm([pushDirWorld[0], 0, pushDirWorld[2]]);
    if (len(dir) < 0.01) return;
    if (d.rebuild) return;
    if (d.free) {
      d.vel = add(d.vel, scale(dir, strength * 0.7));
      d.vel[1] += strength * 0.12;
      d.omega = add(d.omega, scale(cross(UP, dir), strength * 1.5));
      return;
    }
    if (Math.abs(d.phi) < 0.1) {
      const pl = qRotate(qConj(d.qYaw), dir);
      const flat = norm([pl[0], 0, pl[2]]);
      d.pushLocal = flat;
      d.tipAxisLocal = norm([flat[2], 0, -flat[0]]);
    }
    d.omegaPhi = clamp(d.omegaPhi + strength * 2.35, -12, 12);
    if (Math.abs(d.omegaPhi) < 0.35) d.omegaPhi = Math.sign(d.omegaPhi || 1) * 0.35;
  }

  emitRipple(x, z, strength = 1) {
    this.ripples.push({ x, z, age: 0, strength });
    if (this.ripples.length > 24) this.ripples.shift();
  }

  stamp(x, z, yaw, seed, color) {
    this.stampQueue.push({ x, z, yaw, seed, color });
    if (this.stampQueue.length > 80) this.stampQueue.shift();
  }

  sparkBurst(pos, count, color, speed = 3.5, size = 0.12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.25) * 1.4;
      const v = [Math.cos(a) * speed * (0.4 + Math.random()), el * speed * 0.6, Math.sin(a) * speed * (0.4 + Math.random())];
      this.particles.push({
        pos: [...pos], vel: v,
        life: 0, maxLife: 0.55 + Math.random() * 0.85,
        size: size * (0.6 + Math.random() * 0.9),
        color,
      });
    }
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  }

  audio(type, pos, strength = 1) {
    this.events.push({ type, pos: [...pos], strength });
    if (this.events.length > 64) this.events.shift();
  }

  dominoPivot(d) {
    return add(d.home, qRotate(d.qYaw, scale(d.pushLocal, d.t * 0.5)));
  }

  dominoCM(d) {
    if (d.free) return d.pos;
    return add(this.dominoPivot(d), qRotate(d.q, [0, d.h * 0.5, -d.t * 0.5]));
  }

  releaseDomino(d) {
    if (d.free) return;
    const aWorld = qRotate(d.qYaw, d.tipAxisLocal);
    const r = sub(this.dominoCM(d), this.dominoPivot(d));
    const w = scale(aWorld, d.omegaPhi);
    d.vel = cross(w, r);
    d.vel = add(d.vel, scale(qRotate(d.q, [0, 0, 1]), Math.max(0, d.omegaPhi) * 0.08));
    d.omega = add(scale(aWorld, d.omegaPhi), [
      (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6,
    ]);
    d.free = true;
  }

  triggerCascade() {
    // Tip the initiator chain heads and launch a steel sphere down the opening run
    const heads = new Set();
    for (const d of this.dominoes) {
      if (d.chain <= 2 && !d.fell && !heads.has(d.chain)) {
        heads.add(d.chain);
        this.tipDomino(d, qRotate(d.qYaw, [0, 0, 1]), 4.3);
      }
    }
    if (this.spheres.length > 0) {
      const s = this.spheres[0];
      if (!s.active) {
        s.active = true; s.pos = [...s.home]; s.vel = [0, 0, 0];
      }
      const first = this.dominoes.find(d => d.chain === 0);
      if (first) {
        const dir = qRotate(first.qYaw, [0, 0, 1]);
        s.vel = scale(dir, 8.5);
        s.vel[1] = 1.5;
      }
    }
    this.audio('launch', this.waveCenter, 1);
  }

  shockwave(center = [0, 1.2, 0]) {
    const c = center;
    for (const d of this.dominoes) {
      const p = this.dominoCM(d);
      const diff = sub(p, c);
      const r = len(diff);
      if (r > 11.5) continue;
      const falloff = Math.pow(1 - r / 11.5, 1.15);
      const dir = norm([diff[0], 0, diff[2]]);
      const push = len(dir) < 0.01 ? [1, 0, 0] : dir;
      if (d.free) {
        d.vel = add(d.vel, add(scale(push, 8 * falloff), [0, 3.5 * falloff, 0]));
        d.omega = add(d.omega, scale(cross(UP, push), 6 * falloff));
      } else {
        this.tipDomino(d, push, 2.5 + 7.5 * falloff);
      }
    }
    for (const s of this.spheres) {
      const diff = sub(s.pos, c);
      const r = len(diff) || 1;
      if (r < 12) s.vel = add(s.vel, add(scale(scale(diff, 1 / r), 13 * (1 - r / 12)), [0, 4.5, 0]));
    }
    for (const p of this.pillars) {
      if (p.intact && dist(p.pos, c) < 5.5) this.shatterPillar(p, scale(norm(sub(p.pos, c)), 2));
    }
    for (const l of this.levers) l.omega += 5.0;
    for (const pd of this.pendulums) pd.omega += 3.0;
    this.emitRipple(c[0], c[2], 2.4);
    this.sparkBurst(add(c, [0, 0.3, 0]), 70, [1.0, 0.78, 0.38], 7.5, 0.15);
    this.shockRing = 1;
    this.audio('shock', c, 1);
  }

  shatterPillar(p, impulse = [0, 0, 0]) {
    if (!p.intact) return;
    p.intact = false;
    const base = p.pos;
    for (let i = 0; i < 18; i++) {
      const h = (0.12 + 0.82 * Math.random()) * p.height;
      const a = Math.random() * Math.PI * 2;
      const rad = p.radius * (0.3 + Math.random() * 0.8);
      const pos = [base[0] + Math.cos(a) * rad, base[1] + h, base[2] + Math.sin(a) * rad];
      const vel = [
        Math.cos(a) * (1.4 + Math.random() * 3.2) + impulse[0] * 0.7,
        1.2 + Math.random() * 4.5,
        Math.sin(a) * (1.4 + Math.random() * 3.2) + impulse[2] * 0.7,
      ];
      this.shards.push({
        pos, home: pos, vel,
        q: qAxisAngle([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], Math.random() * 6.28),
        homeQ: qIdentity(),
        omega: [(Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11],
        size: 0.55 + Math.random() * 0.85,
        color: p.color,
        rebuild: false, revFromPos: null, revFromQ: null, rebuildDelay: 0,
      });
    }
    this.sparkBurst([base[0], base[1] + p.height * 0.55, base[2]], 36,
      [0.75, 0.94, 1.0], 5.5, 0.14);
    this.emitRipple(base[0], base[2], 1.4);
    this.audio('crystal', base, 1);
  }

  startRebuild() {
    if (this.rebuilding) return;
    this.rebuilding = true;
    this.rebuildT = 0;
    let maxFall = 0;
    for (const d of this.dominoes) maxFall = Math.max(maxFall, d.fallTime);
    for (const d of this.dominoes) {
      if (d.fell || d.free || Math.abs(d.phi) > 0.04) {
        d.rebuild = true;
        d.revFromPos = [...this.dominoCM(d)];
        d.revFromQ = [...d.q];
        // Reverse-time wave: most recently fallen lift first
        d.rebuildDelay = (1 - clamp(d.fallTime / Math.max(maxFall, 0.001), 0, 1)) * 0.85 + Math.random() * 0.08;
      }
    }
    for (const s of this.spheres) {
      if (s.active && dist(s.pos, s.home) > 0.05) {
        s.rebuild = true;
        s.revFromPos = [...s.pos];
      }
    }
    for (const sh of this.shards) {
      sh.rebuild = true;
      sh.revFromPos = [...sh.pos];
      sh.revFromQ = [...sh.q];
      sh.rebuildDelay = Math.random() * 0.35;
    }
    this.ripples.length = 0;
    this.audio('rebuild', this.waveCenter, 1);
  }

  // ---- Spatial hash ----
  rebuildHash() {
    this.hash.clear();
    for (const d of this.dominoes) {
      const p = this.dominoCM(d);
      const key = ((Math.floor(p[0]) + 512) << 11) | (Math.floor(p[2]) + 512);
      let arr = this.hash.get(key);
      if (!arr) { arr = []; this.hash.set(key, arr); }
      arr.push(d);
    }
  }

  nearDominoes(x, z, callback) {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const arr = this.hash.get(((cx + ox + 512) << 11) | (cz + oz + 512));
      if (arr) for (const d of arr) callback(d);
    }
  }

  // ---- Main simulation step ----
  step(dt) {
    if (dt <= 0) return;
    dt = Math.min(dt, 1 / 60);
    this.time += dt;
    const g = this.gravity * (this.chainSpeed || 1);

    if (this.rebuilding) this.stepRebuild(dt);

    // Ambient golden dust motes
    this.ambientAccum += dt;
    if (this.ambientAccum > 0.11 && this.particles.length < 420) {
      this.ambientAccum = 0;
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 14;
      this.particles.push({
        pos: [Math.cos(a) * r, 0.6 + Math.random() * 8, Math.sin(a) * r],
        vel: [(Math.random() - 0.5) * 0.12, 0.16 + Math.random() * 0.16, (Math.random() - 0.5) * 0.12],
        life: 0, maxLife: 4 + Math.random() * 4,
        size: 0.035 + Math.random() * 0.04,
        color: [1.0, 0.82, 0.48], ambient: true,
      });
    }

    this.rebuildHash();

    // 1. Dominoes
    const waveAccum = [0, 0, 0];
    let waveW = 0;
    for (const d of this.dominoes) {
      if (d.rebuild) continue;
      d.cooldown = Math.max(0, d.cooldown - dt);
      if (!d.free) {
        const aWorld = qRotate(d.qYaw, d.tipAxisLocal);
        const pivot = this.dominoPivot(d);
        const r = qRotate(d.q, [0, d.h * 0.5, -d.t * 0.5]);
        // Gravity torque about the contact edge: mg[(h/2)sin(phi) - (t/2)cos(phi)]
        const tq = cross(r, [0, -g, 0]);
        const alpha = dot(tq, aWorld) / INERTIA_PIVOT;
        d.omegaPhi += alpha * dt;
        d.omegaPhi *= Math.exp(-0.85 * dt);
        d.phi += d.omegaPhi * dt;
        if (d.phi < -0.04) { d.phi = -0.04; d.omegaPhi = Math.max(0, d.omegaPhi); }
        d.q = qNorm(qMul(d.qYaw, qAxisAngle(d.tipAxisLocal, d.phi)));
        d.pos = this.dominoCM(d);

        if (!d.fell && d.phi > 0.42) {
          d.fell = true;
          d.fallTime = this.time;
          this.onDominoFell(d);
        }
        if (d.fell) {
          d.glow = Math.min(1, d.glow + dt * 2.5);
          waveW += 1 + Math.abs(d.omegaPhi) * 0.3;
          waveAccum[0] += d.pos[0] * (1 + Math.abs(d.omegaPhi) * 0.3);
          waveAccum[1] += d.pos[1] * (1 + Math.abs(d.omegaPhi) * 0.3);
          waveAccum[2] += d.pos[2] * (1 + Math.abs(d.omegaPhi) * 0.3);
        }
        // Release to full 3D rigid tumble when past the tipping arc
        if (d.phi > 1.30 || d.phi < -0.6) this.releaseDomino(d);
      } else {
        d.vel[1] -= g * dt;
        d.pos = add(d.pos, scale(d.vel, dt));
        d.q = qNorm(qMul(d.q, quatFromOmega(d.omega, dt)));
        d.omega = scale(d.omega, Math.exp(-0.35 * dt));
        this.collideFreeDomino(d, dt);
        if (d.fell) {
          d.glow = Math.max(0, d.glow - dt * 0.32);
          waveW += 0.35;
          waveAccum[0] += d.pos[0] * 0.35;
          waveAccum[1] += d.pos[1] * 0.35;
          waveAccum[2] += d.pos[2] * 0.35;
        }
      }
    }
    if (waveW > 0.01) {
      const target = scale(waveAccum, 1 / waveW);
      this.waveCenter = [
        lerp(this.waveCenter[0], target[0], 1 - Math.exp(-3.5 * dt)),
        lerp(this.waveCenter[1], target[1], 1 - Math.exp(-3.5 * dt)),
        lerp(this.waveCenter[2], target[2], 1 - Math.exp(-3.5 * dt)),
      ];
    }

    // 2. Domino -> domino torque transfer
    for (const d of this.dominoes) {
      if (d.rebuild || d.cooldown > 0) continue;
      const moving = d.free ? len(d.vel) > 0.5 || len(d.omega) > 1.0 : Math.abs(d.omegaPhi) > 0.12;
      if (!moving) continue;
      const strike = this.strikePoint(d);
      const fwd = qRotate(d.q, [0, 0, 1]);
      const relSpeed = d.free
        ? Math.max(0.6, len(d.vel) * 0.8 + len(d.omega) * 0.12)
        : Math.abs(d.omegaPhi) * d.h * 0.85;
      this.nearDominoes(strike[0], strike[2], (j) => {
        if (j === d || j.rebuild || j.cooldown > 0 || j.free) return;
        const loc = qRotate(qConj(j.q), sub(strike, j.home));
        if (Math.abs(loc[0]) > j.w * 0.62 || loc[1] < 0.02 || loc[1] > j.h * 1.08) return;
        if (loc[2] < -j.t * 1.1 || loc[2] > j.t * 1.35) return;
        const jFwd = qRotate(j.q, [0, 0, 1]);
        const align = Math.max(0.2, dot(fwd, jFwd));
        const pushDir = norm([
          lerp(jFwd[0], fwd[0], 0.4), 0, lerp(jFwd[2], fwd[2], 0.4),
        ]);
        const strength = clamp((relSpeed * 0.55 + 1.35) * align, 0.8, 6.5) * (this.chainSpeed || 1);
        this.tipDomino(j, pushDir, strength);
        j.cooldown = 0.045;
        d.cooldown = Math.max(d.cooldown, 0.025);
        if (!d.free) d.omegaPhi *= 0.74;
        else d.vel = scale(d.vel, 0.86);
      });
    }

    // 3. Spheres
    for (let i = 0; i < this.spheres.length; i++) {
      const s = this.spheres[i];
      if (s.rebuild || !s.active) continue;
      s.cooldown = Math.max(0, s.cooldown - dt);
      s.vel[1] -= g * dt;
      s.pos = add(s.pos, scale(s.vel, dt));
      const speed = len(s.vel);
      // Platform / floor collision
      const sup = this.supportHeight(s.pos[0], s.pos[2], s.pos[1] - s.r + 0.25);
      if (s.pos[1] - s.r < sup) {
        s.pos[1] = sup + s.r;
        if (s.vel[1] < -0.4) {
          s.vel[1] = -s.vel[1] * 0.42;
          if (s.vel[1] < 0.45) s.vel[1] = 0;
          if (-s.vel[1] > 1.6) this.audio('clack', s.pos, clamp(-s.vel[1] * 0.12, 0.2, 1));
        } else s.vel[1] = 0;
        const fric = Math.exp(-1.35 * dt);
        s.vel[0] *= fric; s.vel[2] *= fric;
      }
      // Keep inside hall
      const rr = Math.hypot(s.pos[0], s.pos[2]);
      if (rr > 21) {
        const nx = s.pos[0] / rr, nz = s.pos[2] / rr;
        s.pos[0] = nx * 21; s.pos[2] = nz * 21;
        const vn = s.vel[0] * nx + s.vel[2] * nz;
        if (vn > 0) { s.vel[0] -= 1.6 * vn * nx; s.vel[2] -= 1.6 * vn * nz; }
      }
      // Sphere vs dominoes
      if (speed > 0.6) {
        this.nearDominoes(s.pos[0], s.pos[2], (d) => {
          const c = this.dominoCM(d);
          if (dist(c, s.pos) > s.r + 0.44) return;
          const dir = norm([c[0] - s.pos[0], 0, c[2] - s.pos[2]]);
          const push = len(dir) < 0.01 ? norm(s.vel) : dir;
          this.tipDomino(d, push, clamp(speed * 0.42, 1.6, 7.5));
          s.vel = scale(s.vel, 0.90);
          if (s.cooldown <= 0) {
            this.audio('steel', s.pos, clamp(speed * 0.1, 0.25, 1));
            this.sparkBurst(c, 4, [1, 0.82, 0.48], 2.0, 0.06);
            s.cooldown = 0.05;
          }
        });
      }
      // Sphere vs crystal pillars
      for (const p of this.pillars) {
        if (!p.intact) continue;
        const dx = s.pos[0] - p.pos[0], dz = s.pos[2] - p.pos[2];
        const rr2 = Math.hypot(dx, dz);
        if (rr2 < s.r + p.radius && s.pos[1] > p.pos[1] - 0.3 && s.pos[1] < p.pos[1] + p.height + 0.3) {
          this.shatterPillar(p, s.vel);
          s.vel = scale(s.vel, 0.55);
          s.vel[1] += 1.5;
        }
      }
      // Sphere resting on / launching from lever
      for (const l of this.levers) {
        const rel = sub(s.pos, l.pivot);
        const proj = dot(rel, l.dir);
        const orth = sub(rel, scale(l.dir, proj));
        if (Math.abs(proj) < l.length * 0.48 && len(orth) < s.r + 0.45 && len(orth) > 0) {
          const surf = add(l.pivot, add(scale(l.dir, proj), scale(norm(orth), 0.12)));
          if (s.pos[1] - s.r < surf[1] + 0.12 && s.vel[1] <= 0.6) {
            s.pos[1] = surf[1] + s.r + 0.08;
            s.vel[1] = Math.max(s.vel[1], 0);
          }
        }
      }
      // Falling dominoes can shatter pillars
    }

    // 4. Levers (spring-loaded seesaws & catapults)
    for (const l of this.levers) {
      const torque = -l.k * (l.angle - l.rest) - l.damp * l.omega;
      l.omega += torque * dt;
      l.angle += l.omega * dt;
      l.angle = clamp(l.angle, -0.62, 0.62);
      // Near end strike by dominoes / spheres
      const near = sub(l.pivot, scale(l.dir, l.length * 0.4));
      this.nearDominoes(near[0], near[2], (d) => {
        if (!d.fell || d.cooldown > 0.03) return;
        if (dist(this.dominoCM(d), near) < 0.85) {
          l.omega += 3.8 + Math.abs(d.omegaPhi) * 0.25;
          d.cooldown = 0.3;
        }
      });
      for (const s of this.spheres) {
        if (!s.active || s.rebuild) continue;
        const rel = sub(s.pos, near);
        if (len(rel) < s.r + 0.45) {
          l.omega += dot(s.vel, UP) * -0.5 + 2.8;
          if (s.cooldown <= 0) { this.audio('steel', near, 0.8); s.cooldown = 0.15; }
        }
      }
      // Launch a steel sphere across the gap when the seesaw kicks
      if (l.sphereIdx >= 0) {
        const s = this.spheres[l.sphereIdx];
        if (s && s.active && !s.rebuild && !l.launched && Math.abs(l.angle) > l.threshold) {
          l.launched = true;
          const far = add(l.pivot, scale(l.dir, l.length * 0.36));
          s.pos = [far[0], far[1] + s.r + 0.18, far[2]];
          s.vel = [l.dir[0] * l.launchSpeed, l.launchUp, l.dir[2] * l.launchSpeed];
          this.emitRipple(l.pivot[0], l.pivot[2], 0.8);
          this.sparkBurst(s.pos, 12, [1.0, 0.85, 0.5], 3.0, 0.09);
          this.audio('launch', l.pivot, 1);
        }
      }
    }

    // 5. Pendulum gates
    for (const p of this.pendulums) {
      const idle = p.idle * Math.sin(this.time * 0.85 + p.phase);
      const alpha = -(g / p.length) * Math.sin(p.angle) - p.damp * p.omega + idle;
      p.omega += alpha * dt;
      p.angle += p.omega * dt;
      const q = qAxisAngle(p.axis, p.angle);
      const bob = add(p.pivot, qRotate(q, [0, -p.length, 0]));
      const bobVel = cross(scale(p.axis, p.omega), sub(bob, p.pivot));
      const bobSpeed = len(bobVel);
      this.nearDominoes(bob[0], bob[2], (d) => {
        if (d.rebuild || d.cooldown > 0) return;
        if (d.fell && dist(this.dominoCM(d), bob) < 1.15 && Math.abs(p.omega) < 2.5) {
          p.omega += 2.2 * (Math.sin(this.time * 1.3 + p.phase) >= 0 ? 1 : -1);
          d.cooldown = 0.35;
        }
        const c = this.dominoCM(d);
        if (dist(c, bob) > p.bobR + 0.38) return;
        const dir = norm([bobVel[0], 0, bobVel[2]]);
        const push = len(dir) < 0.01 ? norm(sub(c, p.pivot)) : dir;
        this.tipDomino(d, push, clamp(1.2 + bobSpeed * 0.42, 1.2, 5.5));
        d.cooldown = 0.2;
        p.omega *= 0.85;
        if (bobSpeed > 1.0 && Math.random() < 0.3) this.audio('clack', c, 0.45);
      });
      for (const s of this.spheres) {
        if (!s.active || s.rebuild) continue;
        if (dist(s.pos, bob) < p.bobR + s.r) {
          s.vel = add(s.vel, scale(norm(bobVel), 3.0));
          p.omega *= -0.6;
        }
      }
    }

    // 6. Crystal shards
    for (const sh of this.shards) {
      if (sh.rebuild) continue;
      sh.vel[1] -= g * dt;
      sh.pos = add(sh.pos, scale(sh.vel, dt));
      sh.q = qNorm(qMul(sh.q, quatFromOmega(sh.omega, dt)));
      sh.omega = scale(sh.omega, Math.exp(-0.8 * dt));
      const sup = this.supportHeight(sh.pos[0], sh.pos[2], sh.pos[1] + 0.3);
      if (sh.pos[1] < sup + 0.05) {
        sh.pos[1] = sup + 0.05;
        if (sh.vel[1] < -0.3) sh.vel[1] = -sh.vel[1] * 0.35;
        else sh.vel[1] = 0;
        sh.vel[0] *= Math.exp(-3.5 * dt);
        sh.vel[2] *= Math.exp(-3.5 * dt);
        sh.omega = scale(sh.omega, Math.exp(-4.0 * dt));
      }
    }

    // 7. Falling dominoes striking pillars
    for (const p of this.pillars) {
      if (!p.intact) continue;
      this.nearDominoes(p.pos[0], p.pos[2], (d) => {
        if (!p.intact || !d.fell || d.cooldown > 0) return;
        const c = this.dominoCM(d);
        const dy = c[1] - p.pos[1];
        if (dy > -0.2 && dy < p.height + 0.4 && Math.hypot(c[0] - p.pos[0], c[2] - p.pos[2]) < p.radius + 0.36) {
          this.shatterPillar(p, this.dominoVelocity(d));
          d.cooldown = 0.5;
        }
      });
    }

    // 8. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) { this.particles.splice(i, 1); continue; }
      if (!pt.ambient) {
        pt.vel[1] -= g * 0.16 * dt;
        pt.vel = scale(pt.vel, Math.exp(-1.1 * dt));
      }
      pt.pos = add(pt.pos, scale(pt.vel, dt));
    }

    // 9. Ripples, trail fade, bloom decay
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age > 3.6) this.ripples.splice(i, 1);
    }
    this.shockRing = Math.max(0, this.shockRing - dt * 1.4);
    if (!this.rebuilding) {
      this.trailFade = lerp(this.trailFade, 1, 1 - Math.exp(-2 * dt));
    }
    const fellCount = this.dominoes.reduce((n, d) => n + (d.fell ? 1 : 0), 0);
    const targetBloom = clamp(fellCount / Math.max(this.dominoes.length * 0.42, 1), 0, 1);
    this.mandalaBloom = lerp(this.mandalaBloom, targetBloom, 1 - Math.exp(-1.4 * dt));
  }

  stepRebuild(dt) {
    this.rebuildT += dt;
    this.trailFade = Math.max(0, 1 - this.rebuildT / 1.3);
    let remaining = 0;
    const ease = (t) => t * t * (3 - 2 * t);
    for (const d of this.dominoes) {
      if (!d.rebuild) continue;
      const t = clamp((this.rebuildT - d.rebuildDelay) / 0.95, 0, 1);
      if (t < 1) remaining++;
      const e = ease(t);
      const p = [
        lerp(d.revFromPos[0], d.home[0] + 0, e),
        lerp(d.revFromPos[1], d.home[1] + DOM_H * 0.5, e) + Math.sin(Math.PI * t) * 0.85,
        lerp(d.revFromPos[2], d.home[2], e),
      ];
      d.pos = p;
      d.q = qSlerp(d.revFromQ, d.homeQ, e);
      if (t >= 1) {
        d.rebuild = false; d.free = false; d.fell = false;
        d.phi = 0; d.omegaPhi = 0; d.glow = 0; d.cooldown = 0;
        d.pushLocal = [0, 0, 1]; d.tipAxisLocal = [1, 0, 0];
        d.vel = [0, 0, 0]; d.omega = [0, 0, 0];
        d.q = d.homeQ; d.pos = this.dominoCM(d);
        d.fallTime = 0;
      }
    }
    for (const s of this.spheres) {
      if (!s.rebuild) continue;
      const t = clamp(this.rebuildT / 1.0, 0, 1);
      s.pos = [
        lerp(s.revFromPos[0], s.home[0], ease(t)),
        lerp(s.revFromPos[1], s.home[1], ease(t)) + Math.sin(Math.PI * t) * 1.5,
        lerp(s.revFromPos[2], s.home[2], ease(t)),
      ];
      s.vel = [0, 0, 0];
      if (t >= 1) { s.rebuild = false; s.active = true; s.pos = [...s.home]; }
    }
    for (const l of this.levers) { l.angle = lerp(l.angle, l.rest, dt * 3); l.omega *= Math.exp(-4 * dt); l.launched = false; }
    for (const p of this.pendulums) { p.omega *= Math.exp(-3 * dt); }
    let shardsLeft = 0;
    for (const sh of this.shards) {
      if (!sh.rebuild) continue;
      const t = clamp((this.rebuildT - sh.rebuildDelay) / 0.85, 0, 1);
      if (t < 1) shardsLeft++;
      sh.pos = [
        lerp(sh.revFromPos[0], sh.home[0], ease(t)),
        lerp(sh.revFromPos[1], sh.home[1], ease(t)) + Math.sin(Math.PI * t) * 0.6,
        lerp(sh.revFromPos[2], sh.home[2], ease(t)),
      ];
      sh.q = qSlerp(sh.revFromQ, sh.homeQ, ease(t));
    }
    if (shardsLeft === 0) {
      for (const p of this.pillars) p.intact = true;
      this.shards.length = 0;
    }
    if (remaining === 0 && shardsLeft === 0 && this.rebuildT > 1.6) {
      this.rebuilding = false;
      this.rebuildT = 0;
      this.trailFade = 1;
      this.mandalaBloom = 0;
      this.waveCenter = [0, 1.5, 0];
    }
  }

  dominoVelocity(d) {
    if (d.free) return d.vel;
    const w = scale(qRotate(d.qYaw, d.tipAxisLocal), d.omegaPhi);
    return cross(w, sub(this.dominoCM(d), this.dominoPivot(d)));
  }

  strikePoint(d) {
    if (d.free) return add(d.pos, scale(qRotate(d.q, [0, 0, 1]), d.h * 0.4));
    const pivot = this.dominoPivot(d);
    return add(pivot, qRotate(d.q, [0, d.h * 0.88, d.t * 0.5]));
  }

  collideFreeDomino(d, dt) {
    const sup = this.supportHeight(d.pos[0], d.pos[2], d.pos[1] + d.h * 0.7);
    const corners = [
      [-d.w * 0.5, 0, -d.t * 0.5], [d.w * 0.5, 0, -d.t * 0.5],
      [-d.w * 0.5, 0, d.t * 0.5], [d.w * 0.5, 0, d.t * 0.5],
      [-d.w * 0.5, d.h, -d.t * 0.5], [d.w * 0.5, d.h, -d.t * 0.5],
      [-d.w * 0.5, d.h, d.t * 0.5], [d.w * 0.5, d.h, d.t * 0.5],
    ];
    let hit = false;
    let minY = Infinity;
    for (const c of corners) {
      const r = qRotate(d.q, c);
      const wy = d.pos[1] + r[1];
      if (wy < minY) minY = wy;
      if (wy < sup) {
        const pen = sup - wy;
        d.pos[1] += pen * 0.55;
        hit = true;
        const rv = add(d.vel, cross(d.omega, r));
        if (rv[1] < 0) {
          const j = -rv[1] * 1.35;
          d.vel[1] += j * 0.7;
          d.vel[0] *= 0.84; d.vel[2] *= 0.84;
          const torque = cross(r, [0, j * 0.55, 0]);
          d.omega = add(d.omega, scale(torque, 2.8));
          d.omega[1] *= 0.88;
        }
      }
    }
    if (hit) {
      d.omega = scale(d.omega, Math.exp(-2.2 * dt));
      if (Math.abs(d.vel[1]) > 2.0 && d.cooldown <= 0) {
        this.audio('clack', d.pos, clamp(Math.abs(d.vel[1]) * 0.12, 0.15, 0.9));
        d.cooldown = 0.08;
      }
    }
    // Loose separation between free dominoes to avoid heavy overlap
    this.nearDominoes(d.pos[0], d.pos[2], (o) => {
      if (o === d || !o.free) return;
      const diff = sub(d.pos, o.pos);
      const dd = len(diff);
      if (dd > 0.01 && dd < 0.36) {
        const push = scale(diff, (0.36 - dd) * 0.5 / dd);
        d.pos = add(d.pos, push);
        d.vel = add(d.vel, scale(push, 1.5));
      }
    });
  }

  onDominoFell(d) {
    const p = d.pos;
    this.emitRipple(p[0], p[2], 0.65 + Math.random() * 0.35);
    this.stamp(p[0], p[2], d.qYaw ? Math.atan2(qRotate(d.qYaw, [0, 0, 1])[0], qRotate(d.qYaw, [0, 0, 1])[2]) : 0,
      d.seed, d.color);
    if (this.audioCooldown <= 0 || Math.random() < 0.35) {
      this.audio('porcelain', p, 0.35 + Math.random() * 0.5);
      this.audioCooldown = 0.018;
    }
  }

  // Ray vs oriented domino box for interactive nudging & sphere targeting
  raycastDominoes(origin, dir) {
    let best = null, bestT = Infinity;
    for (const d of this.dominoes) {
      if (d.fell || d.free || d.rebuild) continue;
      const c = this.dominoCM(d);
      const rel = sub(c, origin);
      const proj = dot(rel, dir);
      if (proj < 0 || proj > bestT + 1.0) continue;
      const closest = add(origin, scale(dir, proj));
      if (dist(closest, c) > 0.62) continue;
      // Transform ray into domino local frame
      const qInv = qConj(d.q);
      const lo = qRotate(qInv, sub(origin, d.home));
      const ld = qRotate(qInv, dir);
      let tMin = -Infinity, tMax = Infinity;
      const ext = [d.w * 0.5, d.h, d.t * 0.5];
      const off = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        if (Math.abs(ld[a]) < 1e-6) {
          if (lo[a] < off[a] || lo[a] > off[a] + ext[a]) { tMax = -1; break; }
        } else {
          let t1 = (off[a] - lo[a]) / ld[a];
          let t2 = (off[a] + ext[a] - lo[a]) / ld[a];
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
        }
      }
      if (tMax >= Math.max(tMin, 0) && tMin > 0 && tMin < bestT) {
        bestT = tMin; best = d;
      }
    }
    return best ? { domino: best, t: bestT } : null;
  }

  // Ray vs horizontal plane at y (for Draw Path and sphere target)
  raycastPlane(origin, dir, y = 0) {
    if (Math.abs(dir[1]) < 1e-5) return null;
    const t = (y - origin[1]) / dir[1];
    if (t < 0) return null;
    return add(origin, scale(dir, t));
  }

  // Find nearest platform top along a ray (for Draw Path on terraces)
  raycastSurfaces(origin, dir) {
    let best = null, bestT = Infinity;
    const planes = [{ top: 0, cx: 0, cz: 0, hx: 60, hz: 60, c: 1, s: 0, id: -1 }, ...this.platforms];
    for (const p of planes) {
      const t = (p.top - origin[1]) / dir[1];
      if (t < 0 || t > bestT) continue;
      const x = origin[0] + dir[0] * t, z = origin[2] + dir[2] * t;
      if (!this.platformContains(p, x, z, 0)) continue;
      bestT = t;
      best = [x, p.top, z, p.id];
    }
    return best;
  }
}
