// simulation.js — relativistic N-body sandbox.
// Stars orbit under a Schwarzschild-like effective potential (1PN correction
// gives perihelion precession and strong-field plunges). Stars crossing their
// Roche tidal limit spaghettify into plasma particle streams that spiral into
// the accretion disk, brightening it and surging the polar jets.
// Units: RS = 1, M_BH = 0.5, c = 1. Sim time runs ~10x real time.

export const STAR_TYPES = {
  redGiant:  { label: 'Red Giant',       mass: 1.4,  radius: 0.30, tidal: 2.30, size: 0.40, color: [1.00, 0.42, 0.16], pcolor: [1.00, 0.48, 0.18] },
  blueGiant: { label: 'Blue Supergiant', mass: 7.0,  radius: 0.20, tidal: 1.90, size: 0.34, color: [0.62, 0.78, 1.00], pcolor: [0.55, 0.72, 1.00] },
  neutron:   { label: 'Neutron Star',    mass: 2.2,  radius: 0.07, tidal: 1.15, size: 0.20, color: [0.85, 0.93, 1.00], pcolor: [0.75, 0.88, 1.00] },
  micro:     { label: 'Micro Star',      mass: 0.25, radius: 0.08, tidal: 1.35, size: 0.15, color: [1.00, 0.75, 0.45], pcolor: [1.00, 0.65, 0.35] },
};

const M_BH = 0.5;
const MAX_PARTICLES = 18000;
const MAX_STARS = 40;
const MAX_RIPPLES = 8;
const G_MUT = 0.012;      // softened mutual gravity for binary pairs
const DISK_OUTER = 9.5;

const _acc = [0, 0, 0];
const _rs = [0, 0, 0];

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function randSphere(out) {
  const u = Math.random() * 2 - 1;
  const th = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  const r = Math.cbrt(Math.random());
  out[0] = s * Math.cos(th) * r;
  out[1] = u * r;
  out[2] = s * Math.sin(th) * r;
}

// Gravitational acceleration with a 1PN-style correction (perihelion
// precession + plunge for low angular momentum) and a frame-dragging swirl
// about the spin (y) axis scaled by the spin parameter.
function gravity(px, py, pz, vx, vy, vz, spin, out) {
  const r2 = px * px + py * py + pz * pz;
  const r = Math.sqrt(r2);
  const invR3 = 1.0 / (r2 * r + 1e-6);
  const cx = py * vz - pz * vy;
  const cy = pz * vx - px * vz;
  const cz = px * vy - py * vx;
  const L2 = cx * cx + cy * cy + cz * cz;
  const pn = 1.0 + 1.5 * L2 / (r2 + 0.05);
  const f = -M_BH * pn * invR3;
  out[0] = f * px;
  out[1] = f * py;
  out[2] = f * pz;
  const sw = spin * 0.05 / (r2 * r + 0.4);
  out[0] += -pz * sw;
  out[2] += px * sw;
}

// Adaptive-substep semi-implicit Euler integration.
function integrate(pos, vel, dt, spin, maxSub) {
  const r = Math.hypot(pos[0], pos[1], pos[2]);
  const h = Math.min(0.04, Math.max(0.003, 0.06 * r));
  const n = Math.min(maxSub, Math.max(1, Math.ceil(dt / h)));
  const hh = dt / n;
  for (let i = 0; i < n; i++) {
    gravity(pos[0], pos[1], pos[2], vel[0], vel[1], vel[2], spin, _acc);
    vel[0] += _acc[0] * hh; vel[1] += _acc[1] * hh; vel[2] += _acc[2] * hh;
    pos[0] += vel[0] * hh; pos[1] += vel[1] * hh; pos[2] += vel[2] * hh;
  }
}

export class Simulation {
  constructor() {
    this.time = 0;
    this.spin = 0.55;
    this.diskInner = 3.0 - 1.5 * this.spin;
    this.stars = [];
    this.binaries = [];
    this.diskBoost = 0;   // accretion flare accumulator (decays)
    this.jetSurge = 0;    // jet surge accumulator (decays)
    this.storm = null;

    // particle pools (structure of arrays)
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pVel = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pActive = new Uint8Array(MAX_PARTICLES);
    this.pFree = [];
    for (let i = MAX_PARTICLES - 1; i >= 0; i--) this.pFree.push(i);
    this.pHigh = -1;

    this.renderData = new Float32Array((MAX_PARTICLES + MAX_STARS * 2 + 8) * 8);
    this.rippleT = new Float32Array(MAX_RIPPLES).fill(-10000);
    this.rippleA = new Float32Array(MAX_RIPPLES);
    this.rippleIdx = 0;
    this._arcBuf = new Float32Array(1024 * 4);

    // a subtle orbiter beginning its approach
    this.spawnOnOrbit('blueGiant', 12.0, 3.2, 0.18, 0.7);
  }

  // ------------------------------ events ----------------------------------
  addRipple(amp) {
    const i = this.rippleIdx % MAX_RIPPLES;
    this.rippleT[i] = this.time;
    this.rippleA[i] = amp;
    this.rippleIdx++;
  }

  // ------------------------------ stars -----------------------------------
  makeStar(typeName, pos, vel, massOverride) {
    const t = STAR_TYPES[typeName];
    const mass = massOverride || t.mass;
    return {
      type: typeName,
      pos: pos.slice(),
      vel: vel.slice(),
      mass,
      initialMass: mass,
      radius: t.radius,
      state: 'orbit',       // 'orbit' | 'shedding'
      emitAcc: 0,
      alive: true,
      particleMass: mass / 2200,
    };
  }

  launchStar(typeName, pos, vel) {
    if (this.stars.length >= MAX_STARS) {
      const old = this.stars.shift();
      if (old) old.alive = false;
    }
    const s = this.makeStar(typeName, pos, vel);
    this.stars.push(s);
    return s;
  }

  // Place a star at apoapsis of an ellipse with the given apsides, on an
  // orbit inclined by `incl` radians, at azimuth `phase`.
  spawnOnOrbit(typeName, rApo, rPeri, incl, phase) {
    const a = (rApo + rPeri) / 2;
    const vApo = Math.sqrt(M_BH * (2 / rApo - 1 / a)); // vis-viva at apoapsis
    const e1 = [Math.cos(phase), 0, Math.sin(phase)];
    let e2 = [-Math.sin(phase), Math.sin(incl), Math.cos(phase)];
    const l = Math.hypot(e2[0], e2[1], e2[2]) || 1;
    e2 = [e2[0] / l, e2[1] / l, e2[2] / l];
    const pos = [e1[0] * rApo, e1[1] * rApo, e1[2] * rApo];
    const vel = [e2[0] * vApo, e2[1] * vApo, e2[2] * vApo];
    return this.launchStar(typeName, pos, vel);
  }

  spawnBinary() {
    const phase = Math.random() * Math.PI * 2;
    const r = 7.5;
    const cx = Math.cos(phase) * r;
    const cz = Math.sin(phase) * r;
    const vCirc = Math.sqrt(M_BH / r);
    const cvx = -Math.sin(phase) * vCirc;
    const cvz = Math.cos(phase) * vCirc;

    const sep = 1.4;
    let ux = Math.cos(phase * 1.7), uy = 0.35, uz = Math.sin(phase * 1.3);
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;

    // mutual-orbit direction perpendicular to the separation axis
    let ex = -uz, ey = 0, ez = ux;
    let el = Math.hypot(ex, ey, ez);
    if (el < 1e-3) { ex = 1; ey = 0; ez = 0; el = 1; }
    ex /= el; ey /= el; ez /= el;

    const m1 = 1.4, m2 = 7.0, mT = m1 + m2;
    const vMut = Math.sqrt(G_MUT * mT / sep);

    const aPos = [cx - ux * sep * (m2 / mT), -uy * sep * (m2 / mT), cz - uz * sep * (m2 / mT)];
    const bPos = [cx + ux * sep * (m1 / mT),  uy * sep * (m1 / mT), cz + uz * sep * (m1 / mT)];
    const aVel = [cvx - ex * vMut * (m2 / mT), -ey * vMut * (m2 / mT), cvz - ez * vMut * (m2 / mT)];
    const bVel = [cvx + ex * vMut * (m1 / mT),  ey * vMut * (m1 / mT), cvz + ez * vMut * (m1 / mT)];

    const A = this.makeStar('redGiant', aPos, aVel, m1);
    const B = this.makeStar('blueGiant', bPos, bVel, m2);
    this.stars.push(A, B);
    this.binaries.push({ a: A, b: B, timer: 6 });
  }

  spawnStormStar() {
    const ang = Math.random() * Math.PI * 2;
    const r = 9 + Math.random() * 6;
    const y = (Math.random() - 0.5) * 1.2;
    const pos = [Math.cos(ang) * r, y, Math.sin(ang) * r];

    // aim near the hole with a random impact parameter
    const b = 0.6 + Math.random() * 4.2;
    let tx = -pos[0], ty = -pos[1] * 0.4, tz = -pos[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    let sx = -tz, sy = 0, sz = tx; // cross(t, Y)
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;

    const speed = Math.sqrt(M_BH / r) * (0.75 + Math.random() * 0.4);
    const vel = [
      (tx + sx * b / r) * speed,
      (ty + sy * b / r) * speed,
      (tz + sz * b / r) * speed,
    ];
    const type = Math.random() < 0.3 ? 'redGiant' : 'micro';
    this.launchStar(type, pos, vel);
  }

  // ------------------------------ presets ---------------------------------
  preset(name) {
    switch (name) {
      case 'tde': {
        // grazing Roche-limit trajectory -> visible spaghettification
        this.spawnOnOrbit('blueGiant', 10.5, 1.5, 0.12, Math.random() * Math.PI * 2);
        this.jetSurge = Math.min(4.0, this.jetSurge + 0.4);
        break;
      }
      case 'binary':
        this.spawnBinary();
        break;
      case 'storm':
        this.storm = { t: 0, dur: 40, total: 34, spawned: 0 };
        break;
      case 'quiescent': {
        for (const s of this.stars) s.alive = false;
        this.stars = [];
        this.binaries = [];
        this.storm = null;
        for (let i = 0; i <= this.pHigh; i++) {
          if (this.pActive[i]) this.killParticle(i);
        }
        this.pHigh = -1;
        this.diskBoost = 0;
        this.jetSurge = 0;
        this.rippleT.fill(-10000);
        this.rippleA.fill(0);
        // one distant, calm orbiter
        this.spawnOnOrbit('redGiant', 15.0, 15.0, 0.25, Math.random() * Math.PI * 2);
        break;
      }
    }
  }

  // ------------------------------ particles -------------------------------
  spawnParticle(x, y, z, vx, vy, vz, cr, cg, cb, size, life) {
    if (this.pFree.length === 0) return -1;
    const i = this.pFree.pop();
    const i3 = i * 3;
    this.pPos[i3] = x; this.pPos[i3 + 1] = y; this.pPos[i3 + 2] = z;
    this.pVel[i3] = vx; this.pVel[i3 + 1] = vy; this.pVel[i3 + 2] = vz;
    this.pCol[i3] = cr; this.pCol[i3 + 1] = cg; this.pCol[i3 + 2] = cb;
    this.pSize[i] = size;
    this.pLife[i] = life;
    this.pActive[i] = 1;
    if (i > this.pHigh) this.pHigh = i;
    return i;
  }

  killParticle(i) {
    this.pActive[i] = 0;
    this.pFree.push(i);
  }

  // Continuous mass shedding while a star is inside its tidal radius:
  // particles are stretched along the radial (tidal) direction.
  shedParticles(s, t, n, severity) {
    const rl = Math.hypot(s.pos[0], s.pos[1], s.pos[2]) || 1;
    const rx = s.pos[0] / rl, ry = s.pos[1] / rl, rz = s.pos[2] / rl;
    const stretch = 1.5 + 4.0 * severity;
    for (let k = 0; k < n; k++) {
      randSphere(_rs);
      let ox = _rs[0] * t.radius, oy = _rs[1] * t.radius, oz = _rs[2] * t.radius;
      const along = ox * rx + oy * ry + oz * rz;
      ox += rx * along * stretch; oy += ry * along * stretch; oz += rz * along * stretch;
      const kick = along * (0.5 + 1.1 * severity);
      const j = 0.85 + Math.random() * 0.3;
      this.spawnParticle(
        s.pos[0] + ox, s.pos[1] + oy, s.pos[2] + oz,
        s.vel[0] + rx * kick + (Math.random() - 0.5) * 0.02,
        s.vel[1] + ry * kick + (Math.random() - 0.5) * 0.02,
        s.vel[2] + rz * kick + (Math.random() - 0.5) * 0.02,
        t.pcolor[0] * j, t.pcolor[1] * j, t.pcolor[2] * j,
        0.028 + Math.random() * 0.022,
        120 + Math.random() * 120
      );
    }
  }

  // One-shot disruption burst: an ellipsoid strongly stretched along the
  // tidal axis, forming the classic incandescent tidal tail.
  burstParticles(pos, vel, t, count, stretch) {
    const rl = Math.hypot(pos[0], pos[1], pos[2]) || 1;
    const rx = pos[0] / rl, ry = pos[1] / rl, rz = pos[2] / rl;
    for (let k = 0; k < count; k++) {
      randSphere(_rs);
      let ox = _rs[0] * t.radius * 2.0, oy = _rs[1] * t.radius * 2.0, oz = _rs[2] * t.radius * 2.0;
      const along = ox * rx + oy * ry + oz * rz;
      ox += rx * along * stretch; oy += ry * along * stretch; oz += rz * along * stretch;
      const kick = along * 1.4;
      const j = 0.8 + Math.random() * 0.4;
      this.spawnParticle(
        pos[0] + ox, pos[1] + oy, pos[2] + oz,
        vel[0] + rx * kick + (Math.random() - 0.5) * 0.04,
        vel[1] + ry * kick + (Math.random() - 0.5) * 0.04,
        vel[2] + rz * kick + (Math.random() - 0.5) * 0.04,
        t.pcolor[0] * j, t.pcolor[1] * j, t.pcolor[2] * j,
        0.030 + Math.random() * 0.025,
        120 + Math.random() * 140
      );
    }
  }

  disruptStar(s, t) {
    const remaining = clamp(Math.round(s.mass / s.particleMass), 150, 2200);
    this.burstParticles(s.pos, s.vel, t, remaining, 5.0 + Math.random() * 3.0);
    this.diskBoost = Math.min(3.5, this.diskBoost + 0.85);
    this.jetSurge = Math.min(4.0, this.jetSurge + 1.3);
    this.addRipple(0.45);
    s.alive = false;
  }

  consumeStar(s, t) {
    // plunge past the horizon: flare, accretion stream, jet surge, ripple
    this.diskBoost = Math.min(3.5, this.diskBoost + 1.1);
    this.jetSurge = Math.min(4.0, this.jetSurge + 1.9);
    this.addRipple(0.9);
    for (let k = 0; k < 220; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 1.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = (Math.random() - 0.5) * 0.3;
      const tv = Math.sqrt(M_BH / r) * (0.35 + Math.random() * 0.25);
      const j = 0.8 + Math.random() * 0.4;
      this.spawnParticle(
        x, y, z,
        -Math.sin(a) * tv - x * 0.05,
        (Math.random() - 0.5) * 0.02,
        Math.cos(a) * tv - z * 0.05,
        t.pcolor[0] * j, t.pcolor[1] * j, t.pcolor[2] * j,
        0.030 + Math.random() * 0.02,
        100 + Math.random() * 100
      );
    }
    s.alive = false;
  }

  mergeBinary(bin) {
    const a = bin.a, b = bin.b;
    const mT = a.mass + b.mass;
    const px = (a.pos[0] * a.mass + b.pos[0] * b.mass) / mT;
    const py = (a.pos[1] * a.mass + b.pos[1] * b.mass) / mT;
    const pz = (a.pos[2] * a.mass + b.pos[2] * b.mass) / mT;
    const vx = (a.vel[0] * a.mass + b.vel[0] * b.mass) / mT;
    const vy = (a.vel[1] * a.mass + b.vel[1] * b.mass) / mT;
    const vz = (a.vel[2] * a.mass + b.vel[2] * b.mass) / mT;
    a.alive = false;
    b.alive = false;

    this.burstParticles([px, py, pz], [vx, vy, vz], STAR_TYPES[a.type], 260, 2.5);
    this.burstParticles([px, py, pz], [vx, vy, vz], STAR_TYPES[b.type], 260, 2.5);
    this.diskBoost = Math.min(3.5, this.diskBoost + 0.8);
    this.jetSurge = Math.min(4.0, this.jetSurge + 1.7);
    this.addRipple(1.1);

    // merged remnant continues on a decaying orbit
    const type = a.mass >= b.mass ? a.type : b.type;
    this.stars.push(this.makeStar(type, [px, py, pz], [vx * 0.82, vy * 0.82, vz * 0.82], Math.min(mT, 9.0)));
  }

  // ------------------------------ update ----------------------------------
  update(dt, params) {
    this.time += dt;
    this.spin = params.spin;
    this.diskInner = 3.0 - 1.5 * params.spin;
    this.updateStars(dt, params.spin);
    this.updateBinaries(dt);
    this.updateParticles(dt, params.spin);
    this.updateStorm(dt);
    this.diskBoost *= Math.exp(-dt * 0.06);
    this.jetSurge *= Math.exp(-dt * 0.05);
    if (this.diskBoost < 0.002) this.diskBoost = 0;
    if (this.jetSurge < 0.002) this.jetSurge = 0;
  }

  updateStars(dt, spin) {
    for (const s of this.stars) {
      if (!s.alive) continue;
      integrate(s.pos, s.vel, dt, spin, 28);
      const r = Math.hypot(s.pos[0], s.pos[1], s.pos[2]);
      const t = STAR_TYPES[s.type];
      if (r < 1.02) { this.consumeStar(s, t); continue; }
      if (r > 90) { s.alive = false; continue; }
      if (s.state === 'orbit' && r < t.tidal * 1.5) s.state = 'shedding';
      if (s.state === 'shedding') {
        const severity = clamp(1.25 - r / (t.tidal * 1.5), 0.04, 1.0);
        s.emitAcc += dt * (25 + 130 * severity);
        const n = Math.min(Math.floor(s.emitAcc), 40);
        if (n > 0) {
          s.emitAcc -= n;
          this.shedParticles(s, t, n, severity);
          s.mass -= n * s.particleMass;
        }
        if (r < t.tidal * 0.8 || s.mass < s.initialMass * 0.22) this.disruptStar(s, t);
      }
    }
    if (this.stars.some((s) => !s.alive)) {
      this.stars = this.stars.filter((s) => s.alive);
    }
  }

  updateBinaries(dt) {
    for (let i = this.binaries.length - 1; i >= 0; i--) {
      const bin = this.binaries[i];
      const a = bin.a, b = bin.b;
      if (!a.alive || !b.alive) { this.binaries.splice(i, 1); continue; }

      const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) + 1e-6;

      // mutual gravity (softened)
      const f = G_MUT / (d2 * d);
      a.vel[0] += dx * f * b.mass * dt; a.vel[1] += dy * f * b.mass * dt; a.vel[2] += dz * f * b.mass * dt;
      b.vel[0] -= dx * f * a.mass * dt; b.vel[1] -= dy * f * a.mass * dt; b.vel[2] -= dz * f * a.mass * dt;

      // relativistic inspiral: damp the relative velocity about the barycenter
      const mT = a.mass + b.mass;
      const cvx = (a.vel[0] * a.mass + b.vel[0] * b.mass) / mT;
      const cvy = (a.vel[1] * a.mass + b.vel[1] * b.mass) / mT;
      const cvz = (a.vel[2] * a.mass + b.vel[2] * b.mass) / mT;
      const damp = Math.max(0, 1 - 0.012 * dt);
      const rvx = (b.vel[0] - a.vel[0]) * damp;
      const rvy = (b.vel[1] - a.vel[1]) * damp;
      const rvz = (b.vel[2] - a.vel[2]) * damp;
      a.vel[0] = cvx - rvx * (b.mass / mT); a.vel[1] = cvy - rvy * (b.mass / mT); a.vel[2] = cvz - rvz * (b.mass / mT);
      b.vel[0] = cvx + rvx * (a.mass / mT); b.vel[1] = cvy + rvy * (a.mass / mT); b.vel[2] = cvz + rvz * (a.mass / mT);

      // gravitational-wave ripples as the pair inspirals
      bin.timer -= dt;
      if (bin.timer <= 0) {
        this.addRipple(0.07 + 0.2 / Math.max(d, 0.6));
        bin.timer = 12;
      }
      if (d < 0.22) {
        this.mergeBinary(bin);
        this.binaries.splice(i, 1);
      }
    }
  }

  updateParticles(dt, spin) {
    const inner = this.diskInner;
    for (let i = 0; i <= this.pHigh; i++) {
      if (!this.pActive[i]) continue;
      const i3 = i * 3;
      let x = this.pPos[i3], y = this.pPos[i3 + 1], z = this.pPos[i3 + 2];
      let vx = this.pVel[i3], vy = this.pVel[i3 + 1], vz = this.pVel[i3 + 2];
      const r = Math.hypot(x, y, z);

      if (r < 1.02) { // captured by the horizon
        this.killParticle(i);
        this.diskBoost = Math.min(3.5, this.diskBoost + 0.004);
        if (Math.random() < 0.05) this.addRipple(0.05);
        if (Math.random() < 0.04) this.jetSurge = Math.min(4.0, this.jetSurge + 0.03);
        continue;
      }
      if (r > 70) { this.killParticle(i); continue; }
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { this.killParticle(i); continue; }

      const h = Math.min(0.05, Math.max(0.004, 0.07 * r));
      const n = Math.min(10, Math.max(1, Math.ceil(dt / h)));
      const hh = dt / n;
      let absorbed = false;
      for (let k = 0; k < n; k++) {
        gravity(x, y, z, vx, vy, vz, spin, _acc);
        vx += _acc[0] * hh; vy += _acc[1] * hh; vz += _acc[2] * hh;
        const px = x, py = y, pz = z;
        x += vx * hh; y += vy * hh; z += vz * hh;
        // accretion-disk plane crossing -> absorbed into the disk
        if (py * y < 0) {
          const tt = py / (py - y);
          const cx = px + (x - px) * tt;
          const cz = pz + (z - pz) * tt;
          const rxz = Math.hypot(cx, cz);
          if (rxz > inner * 0.9 && rxz < DISK_OUTER * 1.05) { absorbed = true; break; }
        }
      }
      if (absorbed) {
        this.killParticle(i);
        this.diskBoost = Math.min(3.5, this.diskBoost + 0.0016);
        if (Math.random() < 0.02) this.jetSurge = Math.min(4.0, this.jetSurge + 0.02);
        continue;
      }
      this.pPos[i3] = x; this.pPos[i3 + 1] = y; this.pPos[i3 + 2] = z;
      this.pVel[i3] = vx; this.pVel[i3 + 1] = vy; this.pVel[i3 + 2] = vz;
    }
  }

  updateStorm(dt) {
    if (!this.storm) return;
    const st = this.storm;
    st.t += dt;
    const interval = st.dur / st.total;
    while (st.spawned < st.total && st.t >= st.spawned * interval) {
      this.spawnStormStar();
      st.spawned++;
    }
    // super-Eddington outburst envelope
    this.diskBoost = Math.min(3.5, this.diskBoost + dt * 0.05);
    if (st.t > st.dur + 30) this.storm = null;
  }

  // ------------------------------ render data ------------------------------
  // Packs stars (halo + spiked core) and plasma particles into the instance
  // buffer consumed by the renderer. Stride: pos3, color3, size1, seed1.
  buildRenderData() {
    const data = this.renderData;
    let n = 0;
    const put = (x, y, z, r, g, b, size, seed) => {
      const o = n * 8;
      data[o] = x; data[o + 1] = y; data[o + 2] = z;
      data[o + 3] = r; data[o + 4] = g; data[o + 5] = b;
      data[o + 6] = size; data[o + 7] = seed;
      n++;
    };

    for (const s of this.stars) {
      const t = STAR_TYPES[s.type];
      const fade = s.state === 'shedding' ? clamp(s.mass / s.initialMass, 0.12, 1) : 1;
      const size = t.size * (0.35 + 0.65 * fade);
      const cr = t.color[0], cg = t.color[1], cb = t.color[2];
      put(s.pos[0], s.pos[1], s.pos[2], cr * 0.28, cg * 0.28, cb * 0.28, size * 3.4, 0.0); // halo
      put(s.pos[0], s.pos[1], s.pos[2], cr * 1.5, cg * 1.5, cb * 1.5, size, 1.0);          // core
    }

    for (let i = 0; i <= this.pHigh; i++) {
      if (!this.pActive[i]) continue;
      const i3 = i * 3;
      const x = this.pPos[i3], y = this.pPos[i3 + 1], z = this.pPos[i3 + 2];
      const r = Math.hypot(x, y, z);
      const lifeFade = clamp(this.pLife[i] / 2.0, 0, 1);
      // relativistic blue-shift tint for plasma deep in the gravity well
      const heat = clamp(1.7 / r, 0, 0.55);
      let cr = this.pCol[i3], cg = this.pCol[i3 + 1], cb = this.pCol[i3 + 2];
      cr += (0.65 - cr) * heat;
      cg += (0.80 - cg) * heat;
      cb += (1.00 - cb) * heat;
      put(x, y, z, cr * lifeFade, cg * lifeFade, cb * lifeFade, this.pSize[i], 0.0);
    }
    return n;
  }

  // Forward-integrates a test trajectory for the slingshot preview arc.
  // Returns the number of points written into this._arcBuf (stride 4: xyz + t).
  predictTrajectory(pos, vel, spin) {
    const data = this._arcBuf;
    let x = pos[0], y = pos[1], z = pos[2];
    let vx = vel[0], vy = vel[1], vz = vel[2];
    let count = 0;
    const max = 1024;
    for (let i = 0; i < max; i++) {
      data[count * 4] = x; data[count * 4 + 1] = y; data[count * 4 + 2] = z; data[count * 4 + 3] = 0;
      count++;
      const r = Math.hypot(x, y, z);
      if (r < 1.05 || r > 60) break;
      const h = Math.min(0.08, Math.max(0.01, 0.10 * r));
      gravity(x, y, z, vx, vy, vz, spin, _acc);
      vx += _acc[0] * h; vy += _acc[1] * h; vz += _acc[2] * h;
      x += vx * h; y += vy * h; z += vz * h;
    }
    for (let i = 0; i < count; i++) data[i * 4 + 3] = i / Math.max(count - 1, 1);
    return count;
  }
}
