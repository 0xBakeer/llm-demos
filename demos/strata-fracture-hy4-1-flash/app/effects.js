// Volumetric dust, sparks, frothy splash plumes, aqueduct waterfalls,
// wrecking pendulum, and hypersonic meteoroid effects.
import { clamp, lerp, terrainHeight, riverCenter, riverHalfWidth, WATER_Y, m4segment, m4box, m4identity } from './math.js';
import { PALETTE } from './structures.js';

export class Effects {
  constructor() {
    this.parts = [];
    this.splashes = [];
    this.randState = 9871;
  }
  rand() {
    this.randState = (Math.imul(this.randState, 1664525) + 1013904223) >>> 0;
    return this.randState / 4294967296;
  }
  add(x, y, z, vx, vy, vz, size, grow, life, color, alpha, type, grav = 0, drag = 0.98, param = 0) {
    if (this.parts.length > 3600) return;
    this.parts.push({ x, y, z, vx, vy, vz, size, grow, life, maxLife: life, color, alpha, type, grav, drag, param });
  }
  dust(x, y, z, power = 1, color = [0.82, 0.72, 0.58], count = 1) {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * 6.283, r = this.rand() * 1.6 * power;
      this.add(x + Math.cos(a) * r, y + this.rand() * 1.2, z + Math.sin(a) * r,
        Math.cos(a) * (1.5 + this.rand() * 3.5) * power,
        (1.4 + this.rand() * 3.2) * power,
        Math.sin(a) * (1.5 + this.rand() * 3.5) * power,
        (1.2 + this.rand() * 2.0) * power, 2.4 * power,
        1.8 + this.rand() * 2.2, color, 0.34 * clamp(power, 0.4, 1.6), 0, -0.7, 0.955);
    }
  }
  spark(x, y, z, count = 6, color = [1.0, 0.62, 0.22], speed = 9) {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * 6.283, p = (this.rand() - 0.5) * 2.4;
      const s = speed * (0.4 + this.rand());
      this.add(x, y, z,
        Math.cos(a) * Math.cos(p) * s, Math.sin(p) * s + 2.0, Math.sin(a) * Math.cos(p) * s,
        0.14 + this.rand() * 0.24, -0.06, 0.35 + this.rand() * 0.55,
        color, 0.95, 1, -14, 0.985);
    }
  }
  splash(x, z, strength = 1, count = 8) {
    this.splashes.push({ x, z, age: 0, strength: clamp(strength, 0.3, 1.6) });
    if (this.splashes.length > 20) this.splashes.shift();
    for (let i = 0; i < count; i++) {
      const a = this.rand() * 6.283, s = (2.5 + this.rand() * 5.5) * strength;
      this.add(x + Math.cos(a) * 0.5, WATER_Y + 0.2, z + Math.sin(a) * 0.5,
        Math.cos(a) * s, (4.5 + this.rand() * 6.5) * strength, Math.sin(a) * s,
        0.22 + this.rand() * 0.35, 0.25, 0.6 + this.rand() * 0.6,
        [0.90, 0.97, 0.98], 0.85, 0, -17, 0.99);
    }
    // expanding frothy ring quad on river
    this.add(x, WATER_Y + 0.18, z, 1.0, 0, 0, 0, 10.0 * clamp(strength, 0.4, 1.4), 1.9,
      [0.93, 0.98, 0.99], 0.72, 3, 0, 1.0, this.rand() * 6.28);
  }
  shockwave(x, y, z, radius = 24, color = [1.0, 0.72, 0.38]) {
    this.add(x, y, z, 0, 0, 0, 1.2, radius, 1.25, color, 0.85, 3, 0, 1.0, this.rand() * 6.28);
  }
  waterfall(x, y, z, count = 3) {
    for (let i = 0; i < count; i++) {
      this.add(x + (this.rand() - 0.5) * 2.4, y, z + (this.rand() - 0.5) * 4.6,
        (this.rand() - 0.5) * 1.4, -1.5 - this.rand() * 2, (this.rand() - 0.5) * 1.2,
        0.8 + this.rand() * 0.7, 0.55, 1.9 + this.rand() * 0.6,
        [0.46, 0.84, 0.92], 0.58, 4, -16, 0.998);
    }
  }

  update(dt, phys) {
    // Drain physics-generated events
    for (const e of phys.dustEvents) this.dust(e.x, e.y, e.z, e.power, e.color, Math.max(1, Math.round(e.power * 2)));
    for (const e of phys.sparkEvents) this.spark(e.x, e.y, e.z, 3, e.color, 8);
    for (const s of phys.splashes) this.splash(s.x, s.z, s.strength, 5);
    phys.dustEvents.length = 0;
    phys.sparkEvents.length = 0;
    phys.splashes.length = 0;

    // Aqueduct trough breaches spawn cascading waterfalls
    if (phys.meta && phys.meta.type === 'aqueduct') {
      const tn = phys.meta.troughNodes;
      for (let p = 0; p < tn.length - 1; p++) {
        const A = tn[p], B = tn[p + 1];
        const ci = phys.beams.findIndex(b => b.tag === 'trough' &&
          ((b.a === A.c && b.b === B.c) || (b.a === B.c && b.b === A.c)));
        if (ci >= 0 && phys.beams[ci].broken) {
          const mx = (A.x + B.x) * 0.5;
          const my = (phys.nodes[A.c].y + phys.nodes[B.c].y) * 0.5;
          this.waterfall(mx, my, 0, 2);
          if (this.rand() < 0.06) {
            const mc = riverCenter(mx);
            this.splash(mc + (this.rand() - 0.5) * 8, mx * 0.15, 0.95, 3);
          }
        }
      }
    }

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].age += dt;
      if (this.splashes[i].age > 2.4) this.splashes.splice(i, 1);
    }

    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      if (p.type === 4 && p.y < WATER_Y + 0.3 && p.vy < 0 && this.rand() < 0.04) {
        const mc = riverCenter(p.z);
        this.splash(mc + (this.rand() - 0.5) * 4, p.z, 0.55, 2);
        p.life = 0;
      }
    }
  }

  emitTo(batch) {
    for (const p of this.parts) {
      const t = clamp(p.life / p.maxLife, 0, 1);
      const a = p.alpha * Math.min(1, t * 2.2) * (p.type === 3 ? Math.pow(t, 0.65) : 1);
      batch.add(p.x, p.y, p.z, Math.max(0.05, p.size),
        p.color[0], p.color[1], p.color[2], a, p.type, p.param);
    }
  }
}

export class Pendulum {
  constructor(target) {
    this.active = true;
    this.t = 0;
    this.L = 43;
    this.theta = -1.18;
    this.omega = 0;
    this.pivot = [target[0] - 24, target[1] + 40, target[2]];
    this.r = 4.0;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.hitCooldown = 0;
    this.hits = 0;
  }
  update(dt, phys, fx) {
    if (!this.active) return;
    this.t += dt;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    // Pendulum equation with slight drive to preserve cinematic swing
    const alpha = -(19.6 / this.L) * Math.sin(this.theta) - 0.035 * this.omega;
    this.omega += alpha * dt;
    this.theta += this.omega * dt;
    const px = this.pivot[0] + Math.sin(this.theta) * this.L;
    const py = this.pivot[1] - Math.cos(this.theta) * this.L;
    const pz = this.pivot[2];
    this.vx = Math.cos(this.theta) * this.L * this.omega;
    this.vy = Math.sin(this.theta) * this.L * this.omega;
    this.vz = 0;
    this.x = px; this.y = py; this.z = pz;
    phys.collider = { active: true, x: px, y: py, z: pz, vx: this.vx, vy: this.vy, vz: this.vz, r: this.r };
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 11 && this.hitCooldown <= 0) {
      for (const n of phys.nodes) {
        if (n.invM === 0) continue;
        const d = Math.hypot(n.x - px, n.y - py, n.z - pz);
        if (d < this.r + 3.0) {
          this.hitCooldown = 0.22;
          this.hits++;
          const power = clamp(speed * 18.0, 220, 900);
          phys.applyImpact(px, py, pz, 17, power, 1.35, { strengthScale: 1 });
          fx.dust(px, py, pz, 1.4, [0.80, 0.70, 0.56], 10);
          fx.spark(px, py, pz, 14, [1.0, 0.68, 0.32], 13);
          fx.shockwave(px, py, pz, 13, [1.0, 0.70, 0.40]);
          this.omega *= -0.42;
          break;
        }
      }
    }
    if (this.t > 11.5) {
      this.active = false;
      phys.collider = null;
    }
  }
  render(box, cyl) {
    const m = m4segment(new Float32Array(16), this.pivot[0], this.pivot[1], this.pivot[2], this.x, this.y, this.z, 0.22, 0.22);
    cyl.add(m, 0.30, 0.30, 0.32, 1, 0, 1, 0, 0);
    // Chain rings / links
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const lx = lerp(this.pivot[0], this.x, t), ly = lerp(this.pivot[1], this.y, t), lz = this.pivot[2];
      const lm = m4box(new Float32Array(16), lx, ly, lz, 0.62, 1.1, 0.62, 0, 0, i * 0.4);
      box.add(lm, 0.52, 0.50, 0.46, 1, 0, 4, 0, 0);
    }
    // Bronze demolition sphere
    const sm = m4box(new Float32Array(16), this.x, this.y, this.z, this.r * 2, this.r * 2, this.r * 2);
    // use sphere batch externally via renderSphere
    return { sphere: [this.x, this.y, this.z, this.r * 2] };
  }
}

export class Meteor {
  constructor(target) {
    this.active = true;
    this.target = [...target];
    this.dirx = -0.62; this.diry = 0.72; this.dirz = 0.31;
    const l = Math.hypot(this.dirx, this.diry, this.dirz);
    this.dirx /= l; this.diry /= l; this.dirz /= l;
    const D = 115;
    this.x = target[0] - this.dirx * D;
    this.y = target[1] - this.diry * D;
    this.z = target[2] - this.dirz * D;
    this.speed = 125;
    this.r = 2.5;
  }
  update(dt, phys, fx, env) {
    if (!this.active) return;
    const ndt = dt;
    this.x += this.dirx * this.speed * ndt;
    this.y += this.diry * this.speed * ndt;
    this.z += this.dirz * this.speed * ndt;
    fx.add(this.x, this.y, this.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2,
      1.8, 3.5, 0.45, [1.0, 0.62, 0.24], 0.92, 2, 1.0, 0.97);
    fx.spark(this.x, this.y, this.z, 2, [1.0, 0.78, 0.36], 6);
    // Arrival when passing target plane or hitting terrain
    const toT = (this.target[0] - this.x) * this.dirx + (this.target[1] - this.y) * this.diry + (this.target[2] - this.z) * this.dirz;
    const ground = terrainHeight(this.x, this.z);
    if (toT <= 0 || this.y < ground + 1.0) {
      this.active = false;
      const ix = this.x, iy = Math.max(this.y, ground), iz = this.z;
      phys.applyImpact(ix, iy, iz, 28, 620, 1.65, env);
      fx.dust(ix, iy, iz, 2.1, [0.76, 0.62, 0.48], 26);
      fx.spark(ix, iy, iz, 32, [1.0, 0.58, 0.20], 22);
      fx.shockwave(ix, iy + 1, iz, 30, [1.0, 0.66, 0.30]);
      const mc = riverCenter(iz), rw = riverHalfWidth(iz);
      if (Math.abs(ix - mc) < rw + 8 || iy < WATER_Y + 3) {
        fx.splash(mc + clamp(ix - mc, -rw * 0.8, rw * 0.8), iz, 1.6, 20);
      }
      return { impact: true, x: ix, y: iy, z: iz };
    }
    return null;
  }
}
