// 3D XPBD spring-damper truss / masonry / cable solver with live axial stress,
// progressive damage, buckling, fracture, whipping cables, debris, and vehicles.
import { clamp, lerp, terrainHeight, riverCenter, riverHalfWidth, quakeDisplacement, quakeSideWeight, WATER_Y, mulberry32 } from './math.js';

export const KIND = {
  STEEL: 0, CABLE: 1, STONE: 2, CONCRETE: 3, DECK: 4, GLASS: 5, TIEBACK: 6, BRONZE: 7
};

export class Physics {
  constructor(seed = 1337) {
    this.rand = mulberry32(seed);
    this.calibration = 1.9;
    this.nodes = [];
    this.beams = [];
    this.bends = [];
    this.fragments = [];
    this.whips = [];
    this.vehicles = [];
    this.splashes = [];
    this.dustEvents = [];
    this.sparkEvents = [];
    this.breakCount = 0;
    this.collider = null; // optional sphere collider (pendulum / meteor)
    this.lastSplashTime = -10;
  }

  addNode(x, y, z, mass = 1.2, opts = {}) {
    const i = this.nodes.length;
    this.nodes.push({
      x, y, z, px: x, py: y, pz: z,
      vx: 0, vy: 0, vz: 0,
      m: mass, invM: opts.pinned ? 0 : 1 / mass,
      pinned: !!opts.pinned,
      homeX: x, homeY: y, homeZ: z,
      plate: opts.plate !== undefined ? opts.plate : quakeSideWeight(x, z),
      radius: opts.radius || 0.35,
      drag: opts.drag || 0.998,
      noWater: !!opts.noWater,
      tag: opts.tag || ''
    });
    return i;
  }

  addBeam(a, b, opts = {}) {
    const na = this.nodes[a], nb = this.nodes[b];
    const rest = opts.rest !== undefined ? opts.rest : Math.hypot(nb.x - na.x, nb.y - na.y, nb.z - na.z);
    if (rest < 1e-4) return -1;
    const kind = opts.kind !== undefined ? opts.kind : KIND.STEEL;
    const strength = opts.strength || 1000;
    const i = this.beams.length;
    this.beams.push({
      a, b, rest, kind,
      comp: opts.comp !== undefined ? opts.comp : (kind === KIND.CABLE || kind === KIND.TIEBACK ? 8e-6 : 6e-6),
      damp: opts.damp !== undefined ? opts.damp : 2.2,
      strength,
      compressStrength: opts.compressStrength || strength * (kind === KIND.STONE ? 1.6 : (kind === KIND.CABLE ? 0 : 0.85)),
      broken: false,
      damage: 0,
      stress: 0,
      force: 0,
      lambda: 0,
      radius: opts.radius || 0.17,
      rx: opts.rx || opts.radius || 0.17,
      rz: opts.rz || opts.radius || 0.17,
      color: opts.color || [0.72, 0.74, 0.77],
      emissive: opts.emissive || 0,
      render: opts.render !== false,
      shape: opts.shape || 'cyl',
      stressScale: opts.stressScale !== undefined ? opts.stressScale : 1.0,
      tag: opts.tag || ''
    });
    return i;
  }

  addBend(a, b, c, comp = 8e-5) {
    this.bends.push({ a, b, c, comp, lambda: [0, 0, 0] });
  }

  addFragment(x, y, z, vx, vy, vz, size, color, kind = KIND.STEEL, shape = 'box') {
    if (this.fragments.length > 420) this.fragments.shift();
    this.fragments.push({
      x, y, z, vx, vy, vz,
      rx: this.rand() * 6.28, ry: this.rand() * 6.28, rz: this.rand() * 6.28,
      wx: (this.rand() - 0.5) * 9, wy: (this.rand() - 0.5) * 9, wz: (this.rand() - 0.5) * 9,
      size, color, kind, shape, life: 0, settled: false
    });
  }

  addWhip(nodeIdx, dirx, diry, dirz, length, radius, color) {
    if (this.whips.length > 48) this.whips.shift();
    const n = this.nodes[nodeIdx];
    const segs = 4;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      pts.push({
        x: n.x + dirx * length * t, y: n.y + diry * length * t, z: n.z + dirz * length * t,
        px: n.x + dirx * length * t, py: n.y + diry * length * t, pz: n.z + dirz * length * t,
        vx: n.vx * 0.4, vy: n.vy * 0.4 - t * 1.5, vz: n.vz * 0.4
      });
    }
    this.whips.push({ nodeIdx, pts, segLen: length / segs, radius, color, life: 0 });
  }

  emitDust(x, y, z, count, power = 1, color = [0.82, 0.72, 0.58]) {
    if (this.dustEvents.length > 240) return;
    for (let i = 0; i < count; i++) this.dustEvents.push({ x, y, z, power, color });
  }

  emitSpark(x, y, z, count, color = [1.0, 0.6, 0.2]) {
    if (this.sparkEvents.length > 240) return;
    for (let i = 0; i < count; i++) this.sparkEvents.push({ x, y, z, color });
  }

  breakBeam(i, env, impulseScale = 1) {
    const b = this.beams[i];
    if (b.broken) return;
    b.broken = true;
    b.stress = 1.35;
    this.breakCount++;
    const a = this.nodes[b.a], c = this.nodes[b.b];
    const mx = (a.x + c.x) * 0.5, my = (a.y + c.y) * 0.5, mz = (a.z + c.z) * 0.5;
    const kick = (b.kind === KIND.CABLE || b.kind === KIND.TIEBACK) ? 1.2 : 3.2;
    a.vx -= (c.x - a.x) / b.rest * kick * impulseScale * Math.min(a.invM, 1.4);
    a.vy -= (c.y - a.y) / b.rest * kick * impulseScale * Math.min(a.invM, 1.4);
    a.vz -= (c.z - a.z) / b.rest * kick * impulseScale * Math.min(a.invM, 1.4);
    c.vx += (c.x - a.x) / b.rest * kick * impulseScale * Math.min(c.invM, 1.4);
    c.vy += (c.y - a.y) / b.rest * kick * impulseScale * Math.min(c.invM, 1.4);
    c.vz += (c.z - a.z) / b.rest * kick * impulseScale * Math.min(c.invM, 1.4);
    for (let j = 0; j < this.beams.length; j++) {
      const nb = this.beams[j];
      if (nb.broken || nb === b) continue;
      if (nb.a === b.a || nb.b === b.a || nb.a === b.b || nb.b === b.b) {
        nb.damage = Math.min(0.55, nb.damage + 0.045);
      }
    }
    this.emitSpark(mx, my, mz, b.kind === KIND.STONE ? 4 : 7, [1.0, 0.62, 0.24]);
    this.emitDust(mx, my, mz, b.kind === KIND.STONE ? 6 : 2, 0.55,
      b.kind === KIND.STONE ? [0.88, 0.80, 0.66] : [0.65, 0.62, 0.58]);
    if (this.fragments.length < 420) {
      const size = Math.min(3.0, Math.max(0.45, b.rest * 0.42));
      this.addFragment(mx, my, mz,
        (a.vx + c.vx) * 0.35 + (this.rand() - 0.5) * 3,
        (a.vy + c.vy) * 0.35 + 1.5 + this.rand() * 2.5,
        (a.vz + c.vz) * 0.35 + (this.rand() - 0.5) * 3,
        size, b.color, b.kind, b.shape);
      if (b.kind === KIND.CABLE || b.kind === KIND.TIEBACK) {
        const dx = (c.x - a.x) / b.rest, dy = (c.y - a.y) / b.rest, dz = (c.z - a.z) / b.rest;
        this.addWhip(b.a, dx, dy, dz, b.rest * 0.65, b.radius, b.color);
        this.addWhip(b.b, -dx, -dy, -dz, b.rest * 0.65, b.radius, b.color);
      }
    }
  }

  // Radial blast / impact impulse applied to nodes and nearby beams
  applyImpact(x, y, z, radius, power, breakMult = 1, env = {}) {
    const r2 = radius * radius;
    for (const n of this.nodes) {
      if (n.invM === 0) continue;
      let dx = n.x - x, dy = n.y - y, dz = n.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) + 0.001;
      const fall = Math.pow(1 - d / radius, 1.35);
      const imp = power * fall * n.invM;
      n.vx += (dx / d) * imp + (this.rand() - 0.5) * imp * 0.18;
      n.vy += (dy / d) * imp + imp * 0.28;
      n.vz += (dz / d) * imp + (this.rand() - 0.5) * imp * 0.18;
    }
    const strengthScale = env.strengthScale || 1;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (b.broken) continue;
      const a = this.nodes[b.a], c = this.nodes[b.b];
      const mx = (a.x + c.x) * 0.5, my = (a.y + c.y) * 0.5, mz = (a.z + c.z) * 0.5;
      const d = Math.hypot(mx - x, my - y, mz - z);
      if (d > radius) continue;
      const fall = 1 - d / radius;
      if (fall * power > b.strength * strengthScale * this.calibration * 0.04 * breakMult) {
        this.breakBeam(i, env, 1.4);
      }
    }
  }

  step(dt, env) {
    if (dt <= 0) return;
    const nodes = this.nodes, beams = this.beams, bends = this.bends;
    const sub = clamp(Math.ceil(dt * 240), 2, 14);
    const sdt = dt / sub;
    const quake = env.quake;
    const time = env.time;
    const strengthScale = env.strengthScale || 1;
    const wind = env.wind || 0;
    const iterations = 6;

    for (let s = 0; s < sub; s++) {
      // External forces & prediction
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.px = n.x; n.py = n.y; n.pz = n.z;
        if (n.invM === 0) {
          const q = quakeDisplacement(n.homeX, n.homeZ, n.plate, quake, time);
          const whip = quake.amp * Math.max(0, n.homeY - 18) * 0.05;
          n.x = n.homeX + q[0] + whip * Math.sin(time * 10.5 + n.homeY * 0.06);
          n.y = n.homeY + q[1];
          n.z = n.homeZ + q[2] + whip * 0.6 * Math.cos(time * 8.7 + n.homeY * 0.05);
          n.vx = n.vy = n.vz = 0;
          continue;
        }
        n.vy -= 12.0 * sdt;
        if (wind > 0) {
          // Oscillating cross-canyon vortices + torsional coupling
          const phase = time * 3.4 - n.x * 0.085;
          const vortex = Math.sin(phase) * 0.7 + Math.sin(time * 5.7 + n.x * 0.19) * 0.3;
          const tors = Math.sin(time * 2.6 + n.x * 0.13) * (n.z > 0 ? 1 : -1) * 0.45;
          const gust = wind * (1.0 + 0.25 * Math.sin(time * 0.9));
          n.vz += (vortex + tors) * gust * 8.5 * sdt;
          n.vx += Math.sin(time * 4.1 + n.z) * gust * 1.3 * sdt;
          n.vy += Math.cos(phase * 1.3) * gust * 1.8 * sdt;
        }
        const drag = Math.exp(-(1 - n.drag) * 60 * sdt);
        n.vx *= drag; n.vy *= drag; n.vz *= drag;
        n.x += n.vx * sdt;
        n.y += n.vy * sdt;
        n.z += n.vz * sdt;
      }

      // Explicit axial spring-damper velocity coupling
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        if (b.broken) continue;
        const a = nodes[b.a], c = nodes[b.b];
        let dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z;
        const L = Math.hypot(dx, dy, dz) || 1e-5;
        dx /= L; dy /= L; dz /= L;
        const vr = (c.vx - a.vx) * dx + (c.vy - a.vy) * dy + (c.vz - a.vz) * dz;
        if ((b.kind === KIND.CABLE || b.kind === KIND.TIEBACK) && L < b.rest) continue;
        const j = -b.damp * vr * sdt;
        a.vx -= dx * j * a.invM; a.vy -= dy * j * a.invM; a.vz -= dz * j * a.invM;
        c.vx += dx * j * c.invM; c.vy += dy * j * c.invM; c.vz += dz * j * c.invM;
      }

      // XPBD constraint solve
      for (const b of beams) b.lambda = 0;
      for (const bd of bends) { bd.lambda[0] = bd.lambda[1] = bd.lambda[2] = 0; }
      for (let it = 0; it < iterations; it++) {
        for (let i = 0; i < beams.length; i++) {
          const b = beams[i];
          if (b.broken) continue;
          const a = nodes[b.a], c = nodes[b.b];
          const w = a.invM + c.invM;
          if (w === 0) continue;
          let dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z;
          const L = Math.hypot(dx, dy, dz) || 1e-5;
          const C = L - b.rest;
          if ((b.kind === KIND.CABLE || b.kind === KIND.TIEBACK) && C < 0) continue;
          const at = b.comp / (sdt * sdt) * (1 + b.damage * 3.0);
          const dl = (-C - at * b.lambda) / (w + at);
          b.lambda += dl;
          const invL = 1 / L;
          const sx = dx * invL * dl, sy = dy * invL * dl, sz = dz * invL * dl;
          a.x -= sx * a.invM; a.y -= sy * a.invM; a.z -= sz * a.invM;
          c.x += sx * c.invM; c.y += sy * c.invM; c.z += sz * c.invM;
        }
        // Flexural / bending resistance between consecutive segments
        for (let i = 0; i < bends.length; i++) {
          const bd = bends[i];
          const a = nodes[bd.a], b = nodes[bd.b], c = nodes[bd.c];
          const w = b.invM + 0.25 * (a.invM + c.invM);
          if (w === 0) continue;
          const at = bd.comp / (sdt * sdt);
          for (let k = 0; k < 3; k++) {
            const pa = k === 0 ? a.x : (k === 1 ? a.y : a.z);
            const pb = k === 0 ? b.x : (k === 1 ? b.y : b.z);
            const pc = k === 0 ? c.x : (k === 1 ? c.y : c.z);
            const C = (pa + pc) * 0.5 - pb;
            const dl = (-C - at * bd.lambda[k]) / (w + at);
            bd.lambda[k] += dl;
            if (k === 0) { a.x += 0.5 * dl * a.invM; b.x -= dl * b.invM; c.x += 0.5 * dl * c.invM; }
            else if (k === 1) { a.y += 0.5 * dl * a.invM; b.y -= dl * b.invM; c.y += 0.5 * dl * c.invM; }
            else { a.z += 0.5 * dl * a.invM; b.z -= dl * b.invM; c.z += 0.5 * dl * c.invM; }
          }
        }
      }

      // Derive velocities & evaluate axial forces / fracture
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.invM === 0) continue;
        n.vx = (n.x - n.px) / sdt * n.drag;
        n.vy = (n.y - n.py) / sdt * n.drag;
        n.vz = (n.z - n.pz) / sdt * n.drag;
      }

      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        if (b.broken) {
          b.stress = lerp(b.stress, 0.9, 0.04);
          continue;
        }
        const a = nodes[b.a], c = nodes[b.b];
        let dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z;
        const L = Math.hypot(dx, dy, dz) || 1e-5;
        const C = L - b.rest;
        const vr = ((c.vx - a.vx) * dx + (c.vy - a.vy) * dy + (c.vz - a.vz) * dz) / L;
        // Hookean axial force from elastic strain plus dashpot damping (tension positive)
        const isTensionOnly = b.kind === KIND.CABLE || b.kind === KIND.TIEBACK;
        let tension = C / (b.comp * 44.0 * (1 + b.damage * 2.5)) + b.damp * vr;
        if (isTensionOnly) tension = Math.max(0, tension);
        const force = b.force = lerp(b.force, tension, 0.24);
        const cap = b.strength * strengthScale * this.calibration;
        const compCap = b.compressStrength * strengthScale * this.calibration;
        const util = force >= 0 ? force / cap : force / Math.max(1, compCap);
        b.stress = lerp(b.stress, clamp(util * b.stressScale, -1.6, 1.6), 0.3);
        if (Math.abs(util) > 0.72) {
          b.damage = Math.min(0.85, b.damage + (Math.abs(util) - 0.72) * dt * 3.2);
        } else {
          b.damage = Math.max(0, b.damage - dt * 0.05);
        }
        if (force > cap * (1 - b.damage * 0.45) ||
            (!isTensionOnly && (force < -compCap * (1 - b.damage * 0.45) || tension < -cap * 2.8)) ||
            tension > cap * 2.8) {
          this.breakBeam(i, env, 1);
        } else if (!isTensionOnly && C < -b.rest * 0.16) {
          // Buckling collapse of heavily compressed struts
          this.breakBeam(i, env, 0.8);
        }
      }

      // Terrain, river, and collider contacts
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.invM === 0) continue;
        const q = quakeDisplacement(n.homeX, n.homeZ, n.plate, quake, time);
        const ground = terrainHeight(n.x - q[0], n.z - q[2]) + q[1] + n.radius;
        const speed = Math.hypot(n.vx, n.vy, n.vz);
        if (n.y < ground) {
          n.y = ground;
          if (n.vy < 0) {
            if (speed > 9 && Math.random() < 0.06) this.emitDust(n.x, n.y, n.z, 2, 0.5);
            n.vy = -n.vy * 0.16;
          }
          n.vx *= 0.84; n.vz *= 0.84;
        }
        // River surface splash & drag
        const mc = riverCenter(n.z), rw = riverHalfWidth(n.z);
        if (!n.noWater && Math.abs(n.x - mc) < rw && n.y < WATER_Y + 0.4 && n.y > -19) {
          if (n.vy < -3.5 && time - this.lastSplashTime > 0.045 && speed > 6) {
            this.lastSplashTime = time;
            this.splashes.push({ x: n.x, z: n.z, age: 0, strength: clamp(speed / 16, 0.35, 1.4) });
            this.emitDust(n.x, WATER_Y, n.z, 4, 0.4, [0.92, 0.97, 0.98]);
          }
          n.vx *= 0.94; n.vy = Math.max(n.vy, -2.0) * 0.25; n.vz *= 0.94;
          if (n.y < WATER_Y) n.y = lerp(n.y, WATER_Y, 0.16);
        }
        // Dynamic sphere collider (demolition ball / meteor)
        const col = this.collider;
        if (col && col.active) {
          let dx = n.x - col.x, dy = n.y - col.y, dz = n.z - col.z;
          const d = Math.hypot(dx, dy, dz);
          const rr = col.r + n.radius;
          if (d < rr && d > 1e-4) {
            const push = (rr - d) / d;
            n.x += dx * push; n.y += dy * push; n.z += dz * push;
            const rvx = col.vx - n.vx, rvy = col.vy - n.vy, rvz = col.vz - n.vz;
            const vn = rvx * dx / d + rvy * dy / d + rvz * dz / d;
            if (vn > 0) {
              const imp = vn * 1.7;
              n.vx += (dx / d) * imp; n.vy += (dy / d) * imp; n.vz += (dz / d) * imp;
            }
          }
        }
      }
    }

    this.stepFragments(dt, env);
    this.stepWhips(dt, env);
    this.stepVehicles(dt, env);
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].age += dt;
      if (this.splashes[i].age > 2.4) this.splashes.splice(i, 1);
    }
  }

  stepFragments(dt, env) {
    const quake = env.quake, time = env.time;
    for (let i = 0; i < this.fragments.length; i++) {
      const f = this.fragments[i];
      if (f.settled) continue;
      f.vy -= 12.0 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      f.rx += f.wx * dt; f.ry += f.wy * dt; f.rz += f.wz * dt;
      const q = quakeDisplacement(f.x, f.z, quakeSideWeight(f.x, f.z), quake, time);
      const g = terrainHeight(f.x - q[0], f.z - q[2]) + q[1] + f.size * 0.4;
      const mc = riverCenter(f.z), rw = riverHalfWidth(f.z);
      const inRiver = Math.abs(f.x - mc) < rw && f.y < WATER_Y;
      if (inRiver) {
        if (f.vy < -4 && Math.random() < 0.14) {
          this.splashes.push({ x: f.x, z: f.z, age: 0, strength: clamp(Math.abs(f.vy) / 14, 0.4, 1.2) });
        }
        f.vx *= 0.92; f.vz *= 0.92; f.vy = lerp(f.vy, 0.2, 0.12);
        f.wx *= 0.9; f.wy *= 0.9; f.wz *= 0.9;
      } else if (f.y < g) {
        f.y = g;
        if (Math.abs(f.vy) > 6 && Math.random() < 0.08) this.emitDust(f.x, f.y, f.z, 2, 0.45);
        f.vy = -f.vy * 0.26;
        f.vx *= 0.68; f.vz *= 0.68;
        f.wx *= 0.65; f.wy *= 0.65; f.wz *= 0.65;
        if (Math.hypot(f.vx, f.vy, f.vz) < 0.35) { f.settled = true; f.vx = f.vy = f.vz = 0; }
      }
      f.life += dt;
    }
  }

  stepWhips(dt) {
    const seg = 6;
    for (let i = 0; i < this.whips.length; i++) {
      const w = this.whips[i];
      const root = this.nodes[w.nodeIdx];
      w.life += dt;
      const pts = w.pts;
      pts[0].x = root.x; pts[0].y = root.y; pts[0].z = root.z;
      pts[0].vx = root.vx; pts[0].vy = root.vy; pts[0].vz = root.vz;
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k];
        p.vy -= 12.0 * dt;
        p.vx *= 0.97; p.vy *= 0.97; p.vz *= 0.97;
        p.px = p.x; p.py = p.y; p.pz = p.z;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      }
      for (let it = 0; it < 4; it++) {
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const corr = (d - w.segLen) / d;
          if (k === 1) {
            b.x -= dx * corr; b.y -= dy * corr; b.z -= dz * corr;
          } else {
            a.x += dx * corr * 0.5; a.y += dy * corr * 0.5; a.z += dz * corr * 0.5;
            b.x -= dx * corr * 0.5; b.y -= dy * corr * 0.5; b.z -= dz * corr * 0.5;
          }
        }
      }
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k];
        p.vx = (p.x - p.px) / dt * 0.98;
        p.vy = (p.y - p.py) / dt * 0.98;
        p.vz = (p.z - p.pz) / dt * 0.98;
      }
    }
  }

  stepVehicles(dt, env) {
    const quake = env.quake, time = env.time;
    for (const v of this.vehicles) {
      if (!v.active) continue;
      if (v.state === 'drive') {
        // Follow deck centerline defined by left/right top node arrays
        const line = this.deckLine;
        if (!line || line.length < 2) continue;
        const f = clamp(v.s, 0, line.length - 1.0001);
        const i = Math.floor(f), t = f - i;
        const A = this.nodes[line[i]], B = this.nodes[line[i + 1]];
        const x = lerp(A.x, B.x, t), y = lerp(A.y, B.y, t), z = lerp(A.z, B.z, t) + v.lane;
        const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const slope = Math.abs(dy / len);
        const support = this.deckSupport && this.deckSupport[i] !== undefined ? this.deckSupport[i] : true;
        if (!support || slope > 0.42 || Math.abs(v.s - (line.length - 1)) < 0.001 && v.dir > 0) {
          v.state = 'fall';
          v.px = x; v.py = y + 0.55; v.pz = z;
          v.vx = (dx / len) * v.speed * v.dir + A.vx;
          v.vy = (dy / len) * v.speed * v.dir + A.vy + 1.2;
          v.vz = (dz / len) * v.speed * v.dir + A.vz;
          continue;
        }
        v.x = x; v.y = y + 0.55; v.z = z;
        v.yaw = Math.atan2(-dz, dx);
        v.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        v.s += v.dir * v.speed * dt / Math.max(0.5, len);
        if (v.s > line.length - 1.02 || v.s < 0.02) v.dir *= -1;
      } else if (v.state === 'fall') {
        v.vy -= 12.0 * dt;
        v.px += v.vx * dt; v.py += v.vy * dt; v.pz += v.vz * dt;
        v.rx += v.wx * dt; v.ry += v.wy * dt; v.rz += v.wz * dt;
        const q = quakeDisplacement(v.px, v.pz, quakeSideWeight(v.px, v.pz), quake, time);
        const g = terrainHeight(v.px - q[0], v.pz - q[2]) + q[1] + 0.5;
        const mc = riverCenter(v.pz), rw = riverHalfWidth(v.pz);
        if (Math.abs(v.px - mc) < rw && v.py < WATER_Y) {
          if (v.vy < -4) this.splashes.push({ x: v.px, z: v.pz, age: 0, strength: 1.1 });
          v.vx *= 0.9; v.vy = lerp(v.vy, 0.3, 0.1); v.vz *= 0.9;
          v.x = v.px; v.y = WATER_Y - 0.35; v.z = v.pz;
          v.state = 'sunken';
        } else if (v.py < g) {
          v.py = g;
          v.vy = -v.vy * 0.25; v.vx *= 0.7; v.vz *= 0.7;
          v.wx *= 0.7; v.wz *= 0.7;
          v.x = v.px; v.y = v.py; v.z = v.pz;
        } else {
          v.x = v.px; v.y = v.py; v.z = v.pz;
        }
      }
    }
  }
}
