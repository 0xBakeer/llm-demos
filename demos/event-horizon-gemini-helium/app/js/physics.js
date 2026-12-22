// Relativistic Paczynski-Wiita N-body star & tidal disruption event (TDE) physics sandbox.
// Pre-allocated typed-array particle pool for zero GC stutter at high particle counts.

import { clamp, lerp, mulberry32 } from './math.js';

export const GM = 7.2;
export const R_PW = 0.72; // Paczynski-Wiita pseudo-Schwarzschild radius (ISCO ~ 2.16)
export const R_HORIZON = 1.05;
export const MAX_PARTICLES = 16000;
export const MAX_WAVES = 8;
export const MAX_TRAJ_POINTS = 110;

export const STAR_SPECS = {
  blue_supergiant: {
    label: 'Blue Supergiant',
    color: [0.58, 0.84, 1.0],
    hotColor: [0.90, 0.97, 1.0],
    tailColor: [0.32, 0.68, 1.0],
    radius: 0.25,
    roche: 5.0,
    mass: 1.35,
    stripScale: 1.25,
    intensity: 2.35,
  },
  red_giant: {
    label: 'Red Giant',
    color: [1.0, 0.44, 0.20],
    hotColor: [1.0, 0.84, 0.56],
    tailColor: [0.98, 0.28, 0.12],
    radius: 0.31,
    roche: 5.45,
    mass: 1.15,
    stripScale: 1.4,
    intensity: 2.0,
  },
  gold_star: {
    label: 'Solar Star',
    color: [1.0, 0.82, 0.46],
    hotColor: [1.0, 0.96, 0.84],
    tailColor: [1.0, 0.58, 0.20],
    radius: 0.22,
    roche: 4.55,
    mass: 1.05,
    stripScale: 1.1,
    intensity: 2.15,
  },
  neutron_star: {
    label: 'Neutron Star',
    color: [0.78, 0.96, 1.0],
    hotColor: [1.0, 1.0, 1.0],
    tailColor: [0.36, 0.92, 1.0],
    radius: 0.135,
    roche: 2.55,
    mass: 1.85,
    stripScale: 0.95,
    intensity: 3.15,
  },
};

export class RelativisticSandbox {
  constructor() {
    this.rng = mulberry32(42197);
    this.stars = [];
    this.pendingSpawns = [];
    this.nextStarId = 1;

    // Pre-allocated particle SOA + interleaved GPU upload buffer
    this.px = new Float32Array(MAX_PARTICLES);
    this.py = new Float32Array(MAX_PARTICLES);
    this.pz = new Float32Array(MAX_PARTICLES);
    this.vx = new Float32Array(MAX_PARTICLES);
    this.vy = new Float32Array(MAX_PARTICLES);
    this.vz = new Float32Array(MAX_PARTICLES);
    this.cr = new Float32Array(MAX_PARTICLES);
    this.cg = new Float32Array(MAX_PARTICLES);
    this.cb = new Float32Array(MAX_PARTICLES);
    this.psize = new Float32Array(MAX_PARTICLES);
    this.page = new Float32Array(MAX_PARTICLES);
    this.plife = new Float32Array(MAX_PARTICLES);
    this.pkind = new Uint8Array(MAX_PARTICLES); // 0=plasma, 1=spark, 2=jet, 3=debris
    this.particleData = new Float32Array(MAX_PARTICLES * 8);
    this.writeCursor = 0;

    // Gravitational wave ripple ring buffer (packed vec4 array for shader)
    this.waves = Array.from({ length: MAX_WAVES }, () => ({
      x: 0, z: 0, age: 100, amp: 0,
    }));
    this.waveUniformData = new Float32Array(MAX_WAVES * 4);
    this.waveCursor = 0;

    // Trajectory preview buffer
    this.trajData = new Float32Array(MAX_TRAJ_POINTS * 7);
    this.trajCount = 0;

    // Disk outburst / hot-spot feedback uniforms driven by TDE feeding
    this.burst = 0.0;
    this.burstTarget = 0.0;
    this.hotSpotAngle = 0.0;
    this.hotSpotRadius = 3.2;
    this.hotSpotIntensity = 0.0;

    this.simTime = 0.0;
    this.spin = 0.78;
    this.binaryRippleTimer = 0.0;
    this.activePreset = 'quiescent';
    this.jetSpawnAccum = 0.0;
    this.ambientSpawnAccum = 0.0;

    this.seedAmbientDebris(320);
    this.setupStartupScene();
  }

  rand() {
    return this.rng();
  }

  randRange(lo, hi) {
    return lo + (hi - lo) * this.rng();
  }

  // Computes gravitational acceleration in Paczynski-Wiita + Kerr Lense-Thirring frame drag
  computeBHAccel(x, y, z, vx, vy, vz, out) {
    const r2 = x * x + y * y + z * z;
    const r = Math.sqrt(r2);
    const denom = Math.max(r - R_PW, 0.14);
    const mag = -GM / (r * denom * denom);

    let ax = x * mag;
    let ay = y * mag;
    let az = z * mag;

    // Subtle gravitomagnetic frame-dragging twist around +Y spin axis
    if (this.spin > 0.01 && r > 0.85) {
      const fd = (this.spin * 1.15) / (r2 * r + 1.2);
      // Tangential swirl aligned with clockwise disk rotation so prograde orbits hug tighter
      ax += z * fd * 1.1;
      az -= x * fd * 1.1;
    }

    // Prevent runaway far-away slingshots from lingering offscreen
    out[0] = ax;
    out[1] = ay;
    out[2] = az;
  }

  spawnParticle(x, y, z, vx, vy, vz, r, g, b, size, life, kind = 0) {
    const idx = this.writeCursor;
    this.writeCursor = (this.writeCursor + 1) % MAX_PARTICLES;
    this.px[idx] = x;
    this.py[idx] = y;
    this.pz[idx] = z;
    this.vx[idx] = vx;
    this.vy[idx] = vy;
    this.vz[idx] = vz;
    this.cr[idx] = r;
    this.cg[idx] = g;
    this.cb[idx] = b;
    this.psize[idx] = size;
    this.page[idx] = 0.0;
    this.plife[idx] = life;
    this.pkind[idx] = kind;
  }

  emitWave(x, z, amp = 1.0) {
    const w = this.waves[this.waveCursor];
    this.waveCursor = (this.waveCursor + 1) % MAX_WAVES;
    w.x = x;
    w.z = z;
    w.age = 0.0;
    w.amp = amp;
  }

  spawnStar(typeKey, pos, vel, opts = {}) {
    const spec = STAR_SPECS[typeKey] || STAR_SPECS.blue_supergiant;
    const star = {
      id: this.nextStarId++,
      type: typeKey,
      x: pos[0], y: pos[1], z: pos[2],
      vx: vel[0], vy: vel[1], vz: vel[2],
      color: spec.color.slice(),
      hotColor: spec.hotColor.slice(),
      tailColor: spec.tailColor.slice(),
      radius: spec.radius * (opts.radiusScale ?? 1.0),
      roche: spec.roche * (0.94 + this.spin * 0.14) * (opts.rocheScale ?? 1.0),
      mass: spec.mass * (opts.massScale ?? 1.0),
      stripScale: spec.stripScale * (opts.stripScale ?? 1.0),
      intensity: spec.intensity * (opts.intensityScale ?? 1.0),
      health: 1.0,
      stretch: 1.0,
      stretchDir: [1, 0, 0],
      age: 0.0,
      maxAge: opts.maxAge ?? 52.0,
      binaryGroup: opts.binaryGroup ?? 0,
      stripAccum: 0.0,
      lastPeriWave: -10.0,
      disrupted: false,
      dead: false,
    };
    if (this.stars.length >= 26) {
      // Drop oldest non-binary star to stay sleek
      const dropIdx = this.stars.findIndex((s) => s.binaryGroup === 0);
      this.stars.splice(dropIdx >= 0 ? dropIdx : 0, 1);
    }
    this.stars.push(star);
    return star;
  }

  clearTransient() {
    this.stars.length = 0;
    this.pendingSpawns.length = 0;
    this.plife.fill(0);
    this.page.fill(1);
    for (const w of this.waves) {
      w.age = 100;
      w.amp = 0;
    }
    this.hotSpotIntensity = 0;
    this.burstTarget = 0;
  }

  seedAmbientDebris(count) {
    for (let i = 0; i < count; i++) {
      const r = this.randRange(4.8, 12.2);
      const phi = this.randRange(0, Math.PI * 2);
      const x = Math.cos(phi) * r;
      const z = Math.sin(phi) * r;
      const y = this.randRange(-0.28, 0.28) * (r / 9.0);
      const denom = Math.max(r - R_PW, 0.4);
      const vCirc = Math.sqrt((GM * r) / (denom * denom));
      // Clockwise orbit from +Y matches accretion disk direction
      const vx = (z / r) * vCirc;
      const vz = (-x / r) * vCirc;
      const warm = this.rand();
      const cr = lerp(0.98, 0.65, warm * 0.4);
      const cg = lerp(0.76, 0.85, warm * 0.35);
      const cb = lerp(0.45, 1.0, warm * 0.55);
      this.spawnParticle(x, y, z, vx, this.randRange(-0.02, 0.02), vz, cr, cg, cb, this.randRange(0.055, 0.14), this.randRange(18, 42), 3);
    }
  }

  // Startup: iconic blazing black hole + one graceful distant blue-white star starting its slow approach
  setupStartupScene() {
    this.activePreset = 'quiescent';
    // Gentle distant elliptical approach crossing the left-upper sky into grazing view
    this.spawnStar('blue_supergiant', [-7.8, 1.95, -4.4], [-0.22, -0.10, 0.86], {
      radiusScale: 0.94,
      intensityScale: 0.96,
      maxAge: 95,
    });
    // Subtle crystalline outer debris cluster orbiting cleanly outside disk
    this.spawnDebrisCluster([7.6, -0.9, 5.8], [0.56, 0.06, -0.78], 85, [0.76, 0.90, 1.0]);
    this.burst = 0.08;
  }

  spawnDebrisCluster(center, vel, count, tint) {
    for (let i = 0; i < count; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const b = this.randRange(-1, 1);
      const rad = Math.cbrt(this.rand()) * 0.55;
      const sx = Math.sqrt(1 - b * b) * Math.cos(a) * rad;
      const sy = b * rad * 0.6;
      const sz = Math.sqrt(1 - b * b) * Math.sin(a) * rad;
      this.spawnParticle(
        center[0] + sx, center[1] + sy, center[2] + sz,
        vel[0] + this.randRange(-0.08, 0.08),
        vel[1] + this.randRange(-0.05, 0.05),
        vel[2] + this.randRange(-0.08, 0.08),
        tint[0] * this.randRange(0.8, 1.1),
        tint[1] * this.randRange(0.8, 1.05),
        tint[2] * this.randRange(0.85, 1.1),
        this.randRange(0.05, 0.13),
        this.randRange(18, 36),
        3
      );
    }
  }

  applyPreset(name) {
    this.activePreset = name;
    if (name === 'quiescent') {
      this.clearTransient();
      this.seedAmbientDebris(340);
      this.burst = Math.min(this.burst, 0.15);
      this.burstTarget = 0.0;
      this.spawnStar('blue_supergiant', [-8.4, 2.1, -4.8], [-0.20, -0.09, 0.84], {
        radiusScale: 0.88,
        intensityScale: 0.90,
        maxAge: 95,
      });
      return;
    }

    if (name === 'tde') {
      this.clearTransient();
      this.seedAmbientDebris(280);
      this.burst = 0.22;
      // Carefully calibrated grazing Roche trajectory: sweeps in front-left across the BH,
      // rips into a giant blazing blue-white spiral plasma stream around r_peri ~ 2.25!
      this.spawnStar('blue_supergiant', [-7.2, 1.35, 3.6], [0.76, -0.18, 0.53], {
        radiusScale: 1.18,
        stripScale: 1.65,
        intensityScale: 1.28,
        maxAge: 58,
      });
      // Faint trailing companion debris ribbon
      this.spawnDebrisCluster([-7.9, 1.6, 3.2], [0.73, -0.16, 0.56], 150, [0.58, 0.86, 1.0]);
      this.emitWave(-4.5, 2.2, 0.55);
      return;
    }

    if (name === 'binary') {
      this.clearTransient();
      this.seedAmbientDebris(260);
      this.burst = 0.28;
      // Binary pair orbiting barycenter while barycenter orbits clockwise around BH at r ~ 6.4
      const bx = -5.6, by = 0.75, bz = 2.8;
      const rB = Math.hypot(bx, bz);
      const denom = Math.max(rB - R_PW, 0.5);
      const vB = Math.sqrt((GM * rB) / (denom * denom)) * 0.94;
      const bvx = (bz / rB) * vB;
      const bvy = -0.10;
      const bvz = (-bx / rB) * vB;

      const sep = 1.02;
      const vRel = 0.62;
      this.spawnStar('gold_star', [bx + sep, by + 0.14, bz], [bvx, bvy + 0.14, bvz - vRel], {
        binaryGroup: 1,
        massScale: 1.35,
        radiusScale: 1.1,
        stripScale: 0.95,
        maxAge: 80,
      });
      this.spawnStar('blue_supergiant', [bx - sep, by - 0.14, bz], [bvx, bvy - 0.14, bvz + vRel], {
        binaryGroup: 1,
        massScale: 1.35,
        radiusScale: 1.04,
        stripScale: 0.95,
        maxAge: 80,
      });
      this.emitWave(bx, bz, 0.95);
      return;
    }

    if (name === 'storm') {
      this.clearTransient();
      this.seedAmbientDebris(520);
      this.burst = 0.72;
      this.burstTarget = 0.65;
      const types = ['blue_supergiant', 'red_giant', 'gold_star', 'neutron_star'];
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + this.randRange(-0.22, 0.22);
        const rad = this.randRange(6.2, 10.6);
        const elev = this.randRange(-2.6, 2.8);
        const px = Math.cos(ang) * rad;
        const pz = Math.sin(ang) * rad;
        const denom = Math.max(rad - R_PW, 0.5);
        const vCirc = Math.sqrt((GM * rad) / (denom * denom));
        const tangential = vCirc * this.randRange(0.42, 0.66);
        const inward = this.randRange(0.18, 0.52);
        const vx = (pz / rad) * tangential - (px / rad) * inward;
        const vz = (-px / rad) * tangential - (pz / rad) * inward;
        const vy = -elev * 0.08 + this.randRange(-0.18, 0.18);
        const type = types[i % types.length];

        if (i < 4) {
          this.spawnStar(type, [px, elev, pz], [vx, vy, vz], {
            stripScale: 1.45,
            radiusScale: 0.92,
            maxAge: 42,
          });
        } else {
          this.pendingSpawns.push({
            delay: (i - 3) * 0.85,
            type,
            pos: [px, elev, pz],
            vel: [vx, vy, vz],
            opts: { stripScale: 1.45, radiusScale: 0.88, maxAge: 42 },
          });
        }
      }
      this.emitWave(0.0, 0.0, 1.25);
    }
  }

  // Computes curved trajectory preview for Drag-to-Slingshot aiming
  updateTrajectoryPreview(startPos, launchVel) {
    let x = startPos[0], y = startPos[1], z = startPos[2];
    let vx = launchVel[0], vy = launchVel[1], vz = launchVel[2];
    const acc = [0, 0, 0];
    const dt = 0.085;
    let count = 0;

    for (let i = 0; i < MAX_TRAJ_POINTS; i++) {
      const r = Math.hypot(x, y, z);
      const t = i / (MAX_TRAJ_POINTS - 1);
      const base = i * 7;

      // Color shifts cyan-gold -> fiery coral inside Roche limit / plunge zone
      const danger = clamp((5.1 - r) / 3.0, 0.0, 1.0);
      this.trajData[base] = x;
      this.trajData[base + 1] = y;
      this.trajData[base + 2] = z;
      this.trajData[base + 3] = lerp(0.56, 1.0, danger);
      this.trajData[base + 4] = lerp(0.88, 0.42, danger);
      this.trajData[base + 5] = lerp(1.0, 0.24, danger);
      this.trajData[base + 6] = (1.0 - t * 0.82) * (0.68 + 0.32 * danger);
      count++;

      if (r <= R_HORIZON || r > 28.0) break;

      // RK2 midpoint step
      this.computeBHAccel(x, y, z, vx, vy, vz, acc);
      const mx = x + vx * (0.5 * dt);
      const my = y + vy * (0.5 * dt);
      const mz = z + vz * (0.5 * dt);
      const mvx = vx + acc[0] * (0.5 * dt);
      const mvy = vy + acc[1] * (0.5 * dt);
      const mvz = vz + acc[2] * (0.5 * dt);
      this.computeBHAccel(mx, my, mz, mvx, mvy, mvz, acc);
      vx += acc[0] * dt;
      vy += acc[1] * dt;
      vz += acc[2] * dt;
      x += mvx * dt;
      y += mvy * dt;
      z += mvz * dt;
    }
    this.trajCount = count;
  }

  clearTrajectoryPreview() {
    this.trajCount = 0;
  }

  // Emits tidal disruption stream particles from L1 (inward accretion) and L2 (outward ejecta)
  emitTidalStream(star, r, tidalIntensity, dt) {
    const rate = 240.0 * star.stripScale * (0.45 + tidalIntensity * 2.2);
    star.stripAccum += rate * dt;
    const n = Math.min(48, Math.floor(star.stripAccum));
    star.stripAccum -= n;
    if (n <= 0) return;

    const rx = star.x / Math.max(r, 0.001);
    const ry = star.y / Math.max(r, 0.001);
    const rz = star.z / Math.max(r, 0.001);

    // Build orthonormal transverse basis for natural ribbon thickness
    let tx = -rz, ty = 0, tz = rx;
    const tLen = Math.hypot(tx, tz);
    if (tLen < 0.01) { tx = 1; tz = 0; } else { tx /= tLen; tz /= tLen; }

    for (let i = 0; i < n; i++) {
      // 65% inner L1 accretion tail spiraling into BH, 35% outer L2 unbound fan
      const isInner = this.rand() < 0.65;
      const sign = isInner ? -1.0 : 1.0;
      const offsetDist = star.radius * star.stretch * this.randRange(0.32, 1.15);
      const spread = star.radius * this.randRange(-0.55, 0.55);

      const px = star.x + rx * sign * offsetDist + tx * spread;
      const py = star.y + ry * sign * offsetDist + this.randRange(-0.14, 0.14) * star.radius;
      const pz = star.z + rz * sign * offsetDist + tz * spread;

      // Differential shear: inner L1 falls inward & spins faster; outer L2 swings slightly outward
      const shearPull = sign * (0.38 + tidalIntensity * 0.72) * this.randRange(0.65, 1.28);
      const velJitter = 0.24 + tidalIntensity * 0.18;
      const vx = star.vx + rx * shearPull + this.randRange(-velJitter, velJitter);
      const vy = star.vy + ry * shearPull * 0.5 + this.randRange(-velJitter * 0.5, velJitter * 0.5);
      const vz = star.vz + rz * shearPull + this.randRange(-velJitter, velJitter);

      const mixT = this.rand();
      const cr = lerp(star.hotColor[0], star.tailColor[0], mixT * 0.82);
      const cg = lerp(star.hotColor[1], star.tailColor[1], mixT * 0.82);
      const cb = lerp(star.hotColor[2], star.tailColor[2], mixT * 0.82);
      const size = this.randRange(0.11, 0.28) * (isInner ? 1.12 : 0.96);
      const life = this.randRange(9.0, 22.0);
      this.spawnParticle(px, py, pz, vx, vy, vz, cr, cg, cb, size, life, 0);
    }
  }

  emitDisruptionBurst(star) {
    const count = star.type === 'neutron_star' ? 460 : 380;
    const r = Math.max(Math.hypot(star.x, star.y, star.z), 0.1);
    for (let i = 0; i < count; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const u = this.randRange(-1, 1);
      const s = Math.sqrt(1 - u * u);
      const dirX = s * Math.cos(a), dirY = u, dirZ = s * Math.sin(a);
      const speed = this.randRange(0.4, 2.2);
      const isHot = this.rand() < 0.45;
      const col = isHot ? star.hotColor : star.tailColor;
      this.spawnParticle(
        star.x + dirX * this.randRange(0, star.radius * 2.2),
        star.y + dirY * this.randRange(0, star.radius * 1.4),
        star.z + dirZ * this.randRange(0, star.radius * 2.2),
        star.vx * 0.75 + dirX * speed,
        star.vy * 0.65 + dirY * speed * 0.48,
        star.vz * 0.75 + dirZ * speed,
        col[0], col[1], col[2],
        this.randRange(0.10, 0.30),
        this.randRange(4.0, 12.0),
        1
      );
    }

    const boost = star.type === 'neutron_star' ? 1.35 : 0.95;
    this.burst = Math.min(2.1, this.burst + boost);
    this.hotSpotAngle = Math.atan2(star.z, star.x);
    this.hotSpotRadius = clamp(r, 2.1, 4.8);
    this.hotSpotIntensity = Math.min(1.8, this.hotSpotIntensity + 1.15);
    this.emitWave(star.x, star.z, star.type === 'neutron_star' ? 1.65 : 1.15);
  }

  step(rawDt, jetEnabled) {
    const dtTotal = clamp(rawDt, 0.001, 0.05);
    this.simTime += dtTotal;

    // Advance staggered preset spawns (Accretion Storm)
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const p = this.pendingSpawns[i];
      p.delay -= dtTotal;
      if (p.delay <= 0) {
        this.spawnStar(p.type, p.pos, p.vel, p.opts);
        this.pendingSpawns.splice(i, 1);
      }
    }

    // Smooth decay of disk outburst & hot spot flare
    const decay = Math.exp(-dtTotal * 0.28);
    this.burst = lerp(this.burstTarget, this.burst, decay);
    this.burstTarget = Math.max(0.0, this.burstTarget - dtTotal * 0.045);
    this.hotSpotIntensity *= Math.exp(-dtTotal * 0.22);
    this.hotSpotAngle -= dtTotal * 0.48; // sweeps clockwise with inner disk!

    // Advance gravitational wave ripple ages
    for (let i = 0; i < MAX_WAVES; i++) {
      const w = this.waves[i];
      if (w.amp > 0.001) {
        w.age += dtTotal;
        if (w.age > 9.5) w.amp = 0;
      }
      const o = i * 4;
      this.waveUniformData[o] = w.x;
      this.waveUniformData[o + 1] = w.z;
      this.waveUniformData[o + 2] = w.age;
      this.waveUniformData[o + 3] = w.amp;
    }

    // Sub-step star physics for rock-solid perihelion accuracy
    const subSteps = 3;
    const h = dtTotal / subSteps;
    const acc = [0, 0, 0];

    for (let s = 0; s < subSteps; s++) {
      // Mutual attraction between active stars (especially Binary Star Dance)
      for (let i = 0; i < this.stars.length; i++) {
        const a = this.stars[i];
        if (a.dead) continue;
        let ax = 0, ay = 0, az = 0;

        this.computeBHAccel(a.x, a.y, a.z, a.vx, a.vy, a.vz, acc);
        ax += acc[0]; ay += acc[1]; az += acc[2];

        for (let j = 0; j < this.stars.length; j++) {
          if (i === j) continue;
          const b = this.stars[j];
          if (b.dead) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const d2 = dx * dx + dy * dy + dz * dz + 0.36;
          const invD3 = 1.0 / (d2 * Math.sqrt(d2));
          const k = (a.binaryGroup && a.binaryGroup === b.binaryGroup) ? 2.15 : 0.72;
          const f = k * b.mass * invD3;
          ax += dx * f;
          ay += dy * f;
          az += dz * f;

          // Subtle gravitational radiation inspiral drag for bound binary pair
          if (a.binaryGroup && a.binaryGroup === b.binaryGroup && d2 < 20.0) {
            const drag = 0.022 * h;
            a.vx -= a.vx * drag;
            a.vy -= a.vy * drag;
            a.vz -= a.vz * drag;
          }
        }

        a.vx += ax * h;
        a.vy += ay * h;
        a.vz += az * h;
        a.x += a.vx * h;
        a.y += a.vy * h;
        a.z += a.vz * h;
      }
    }

    // Check binary close-pair emission of gravitational waves & merger
    const binaryStars = this.stars.filter((s) => !s.dead && s.binaryGroup === 1);
    if (binaryStars.length >= 2) {
      const s0 = binaryStars[0];
      const s1 = binaryStars[1];
      const mx = (s0.x + s1.x) * 0.5;
      const mz = (s0.z + s1.z) * 0.5;
      const sep = Math.hypot(s0.x - s1.x, s0.y - s1.y, s0.z - s1.z);
      this.binaryRippleTimer += dtTotal;
      if (this.binaryRippleTimer > 1.35) {
        this.binaryRippleTimer = 0.0;
        this.emitWave(mx, mz, clamp(0.85 - sep * 0.12, 0.38, 0.92));
      }
      // Subtle glowing plasma bridge exchanged between binary stars
      if (this.rand() < 0.85 && sep < 4.5) {
        for (let k = 0; k < 4; k++) {
          const u = this.rand();
          this.spawnParticle(
            lerp(s0.x, s1.x, u) + this.randRange(-0.1, 0.1),
            lerp(s0.y, s1.y, u) + this.randRange(-0.08, 0.08),
            lerp(s0.z, s1.z, u) + this.randRange(-0.1, 0.1),
            lerp(s0.vx, s1.vx, u) + this.randRange(-0.14, 0.14),
            lerp(s0.vy, s1.vy, u) + this.randRange(-0.08, 0.08),
            lerp(s0.vz, s1.vz, u) + this.randRange(-0.14, 0.14),
            lerp(s0.color[0], s1.color[0], u),
            lerp(s0.color[1], s1.color[1], u),
            lerp(s0.color[2], s1.color[2], u),
            this.randRange(0.06, 0.13),
            this.randRange(3.5, 8.0),
            0
          );
        }
      }
      // Merger detonation if binary pair collides closely
      if (sep < 0.62) {
        this.emitDisruptionBurst(s0);
        this.emitDisruptionBurst(s1);
        this.emitWave(mx, mz, 1.85);
        s1.dead = true;
        s0.binaryGroup = 0;
        s0.color = [0.85, 0.94, 1.0];
        s0.radius *= 1.25;
      }
    }

    // Star tidal spaghettification, shedding, and horizon absorption
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const star = this.stars[i];
      if (star.dead) {
        this.stars.splice(i, 1);
        continue;
      }
      star.age += dtTotal;
      const r = Math.hypot(star.x, star.y, star.z);

      // Update radial tidal stretch direction
      if (r > 0.05) {
        const invR = 1.0 / r;
        star.stretchDir[0] = star.x * invR;
        star.stretchDir[1] = star.y * invR;
        star.stretchDir[2] = star.z * invR;
      }

      if (r < star.roche) {
        const ratio = clamp(star.roche / Math.max(r, 1.05), 1.0, 4.2);
        const tidalIntensity = clamp((ratio - 1.0) / 1.85, 0.0, 2.2);
        const targetStretch = 1.0 + Math.pow(ratio - 1.0, 1.25) * 3.1;
        star.stretch = lerp(star.stretch, clamp(targetStretch, 1.0, 7.2), clamp(dtTotal * 4.5, 0, 1));

        this.emitTidalStream(star, r, tidalIntensity, dtTotal);

        // Drain core health progressively as it shreds inside Roche limit
        const drain = (0.14 + tidalIntensity * 0.42) * dtTotal * (star.type === 'neutron_star' ? 0.42 : 1.0);
        star.health -= drain;
        star.disrupted = true;

        // Subtle continuous disk heating while feeding
        this.burst = Math.min(1.9, this.burst + tidalIntensity * dtTotal * 0.32);
        this.hotSpotAngle = Math.atan2(star.z, star.x) - 0.35;
        this.hotSpotRadius = clamp(r, 2.1, 5.2);
        this.hotSpotIntensity = Math.min(1.6, this.hotSpotIntensity + tidalIntensity * dtTotal * 0.52);

        if (r < 3.0 && this.simTime - star.lastPeriWave > 2.6) {
          star.lastPeriWave = this.simTime;
          this.emitWave(star.x, star.z, star.type === 'neutron_star' ? 1.15 : 0.65);
        }
      } else {
        star.stretch = lerp(star.stretch, 1.0, clamp(dtTotal * 2.4, 0, 1));
        // Gentle comet-like stellar wind spark trail outside Roche limit
        if (this.rand() < 0.72) {
          this.spawnParticle(
            star.x + this.randRange(-0.08, 0.08),
            star.y + this.randRange(-0.08, 0.08),
            star.z + this.randRange(-0.08, 0.08),
            star.vx * 0.86 + this.randRange(-0.08, 0.08),
            star.vy * 0.86 + this.randRange(-0.06, 0.06),
            star.vz * 0.86 + this.randRange(-0.08, 0.08),
            star.color[0], star.color[1], star.color[2],
            this.randRange(0.05, 0.11),
            this.randRange(2.2, 4.8),
            0
          );
        }
      }

      if (r <= R_HORIZON || star.health <= 0.04) {
        this.emitDisruptionBurst(star);
        this.stars.splice(i, 1);
      } else if (r > 32.0 || star.age > star.maxAge) {
        this.stars.splice(i, 1);
      }
    }

    // Spawn luminous relativistic polar jet plasma particles when jets are active / surging
    if (jetEnabled) {
      const jetRate = (18.0 + this.burst * 145.0) * dtTotal;
      this.jetSpawnAccum += jetRate;
      const count = Math.min(28, Math.floor(this.jetSpawnAccum));
      this.jetSpawnAccum -= count;
      for (let i = 0; i < count; i++) {
        const sgn = this.rand() < 0.5 ? 1 : -1;
        const ang = this.randRange(0, Math.PI * 2);
        const rad = this.randRange(0.16, 0.55);
        const spd = this.randRange(6.2, 11.5) * (0.85 + 0.35 * this.burst);
        const spread = this.randRange(0.32, 0.92);
        this.spawnParticle(
          Math.cos(ang) * rad,
          sgn * this.randRange(2.35, 3.35),
          Math.sin(ang) * rad,
          Math.cos(ang) * spread,
          sgn * spd,
          Math.sin(ang) * spread,
          this.randRange(0.55, 0.88),
          this.randRange(0.84, 0.98),
          1.0,
          this.randRange(0.09, 0.24) * (1.0 + 0.3 * this.burst),
          this.randRange(1.2, 2.5),
          2
        );
      }
    }

    // Replenish subtle outer crystalline debris wisps so the world always feels alive
    this.ambientSpawnAccum += dtTotal * 8.0;
    while (this.ambientSpawnAccum >= 1.0) {
      this.ambientSpawnAccum -= 1.0;
      const r = this.randRange(6.2, 12.0);
      const phi = this.randRange(0, Math.PI * 2);
      const x = Math.cos(phi) * r;
      const z = Math.sin(phi) * r;
      const y = this.randRange(-0.22, 0.22);
      const denom = Math.max(r - R_PW, 0.5);
      const vCirc = Math.sqrt((GM * r) / (denom * denom));
      this.spawnParticle(x, y, z, (z / r) * vCirc, this.randRange(-0.02, 0.02), (-x / r) * vCirc, 0.96, 0.82, 0.62, this.randRange(0.05, 0.11), this.randRange(16, 28), 3);
    }

    // Update all particles and pack interleaved GPU array
    const out = this.particleData;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = this.plife[i];
      const age = this.page[i];
      const o = i * 8;
      if (life <= 0 || age >= life) {
        out[o + 7] = 0.0;
        continue;
      }

      const newAge = age + dtTotal;
      this.page[i] = newAge;

      let x = this.px[i];
      let y = this.py[i];
      let z = this.pz[i];
      let vx = this.vx[i];
      let vy = this.vy[i];
      let vz = this.vz[i];
      const kind = this.pkind[i];

      if (kind === 2) {
        // Relativistic jet particles stream magnetically outward along helical poles
        const swirl = 1.9 * dtTotal;
        const c = Math.cos(swirl), s = Math.sin(swirl);
        const nx = x * c - z * s;
        const nz = x * s + z * c;
        x = nx + vx * dtTotal;
        y += vy * dtTotal;
        z = nz + vz * dtTotal;
      } else {
        const r2 = x * x + y * y + z * z;
        const r = Math.sqrt(r2);
        if (r <= R_HORIZON * 0.98) {
          // Swallowed cleanly by event horizon: gently feed disk glow!
          this.plife[i] = 0;
          out[o + 7] = 0.0;
          if (kind === 0) this.burst = Math.min(2.0, this.burst + 0.00055);
          continue;
        }
        const denom = Math.max(r - R_PW, 0.16);
        const mag = -GM / (r * denom * denom);
        let ax = x * mag;
        let ay = y * mag;
        let az = z * mag;

        // Gentle frame-dragging + circularizing accretion drag inside inner disk for plasma streams
        if (r < 6.0 && kind !== 3) {
          const fd = (this.spin * 1.15) / (r2 * r + 1.2);
          ax += z * fd;
          az -= x * fd;
          // Mild viscosity settles torn star plasma smoothly onto the accretion plane
          if (Math.abs(y) < 1.8) {
            vy *= Math.exp(-dtTotal * 0.45);
          }
          const drag = dtTotal * (kind === 0 ? 0.08 : 0.03);
          vx *= (1.0 - drag);
          vz *= (1.0 - drag);
        }

        vx += ax * dtTotal;
        vy += ay * dtTotal;
        vz += az * dtTotal;
        x += vx * dtTotal;
        y += vy * dtTotal;
        z += vz * dtTotal;
      }

      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;

      const u = newAge / life;
      const fadeIn = Math.min(1.0, u * 8.0);
      const fadeOut = (1.0 - u) * (1.0 - u);
      const kindGain = kind === 1 ? 1.38 : kind === 2 ? 0.58 : kind === 3 ? 0.38 : 1.08;

      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      out[o + 3] = this.cr[i];
      out[o + 4] = this.cg[i];
      out[o + 5] = this.cb[i];
      out[o + 6] = this.psize[i] * (kind === 2 ? 1.0 + u * 1.8 : 1.0 - u * 0.35);
      out[o + 7] = fadeIn * fadeOut * kindGain;
    }
  }
}
