/* STRATA FRACTURE — particles, debris, impacts, pendulums, meteors and water. */

import {
  canyonHeight,
  canyonCenter,
  isInRiver,
  terrainNormal,
  WATER_Y,
} from './world.js';
import { quatFromAxisAngle, quatMultiply, quatNormalize } from './renderer.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

let seed = 77123;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function randRange(a, b) { return a + (b - a) * rand(); }

function quatFromUnitVectors(a, b) {
  const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  if (dot < -0.9999) return quatFromAxisAngle([1, 0, 0], Math.PI);
  const axis = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  return quatNormalize([axis[0], axis[1], axis[2], 1 + dot]);
}

function integrateQuat(q, wx, wy, wz, dt) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const hx = wx * 0.5 * dt;
  const hy = wy * 0.5 * dt;
  const hz = wz * 0.5 * dt;
  return quatNormalize([
    qx + (qw * hx + qy * hz - qz * hy),
    qy + (qw * hy + qz * hx - qx * hz),
    qz + (qw * hz + qx * hy - qy * hx),
    qw + (-qx * hx - qy * hy - qz * hz),
  ]);
}

export class Effects {
  constructor() {
    this.time = 0;
    this.dust = [];
    this.glow = [];
    this.debris = [];
    this.pendulums = [];
    this.meteors = [];
    this.shockwaves = [];
    this.waterfalls = [];
    this.splashes = [];
    this.cutFlashes = [];
    this.splashUniforms = new Float32Array(48);
    this.splashCount = 0;
    this.flash = 0;
    this.shake = 0;
    this.windAccum = 0;
    this.quakeAccum = 0;
    this.waterfallSplashTimer = 0;
    this.seedAmbient();
  }

  seedAmbient() {
    this.dust.length = 0;
    this.glow.length = 0;
    for (let i = 0; i < 130; i++) {
      this.dust.push(this.makeAmbientParticle(true));
    }
  }

  makeAmbientParticle(initial = false) {
    const x = randRange(-34, 34);
    const z = randRange(-70, 70);
    const y = randRange(1, 34);
    return {
      x, y, z,
      vx: randRange(-0.25, 0.25),
      vy: randRange(-0.08, 0.16),
      vz: randRange(-0.2, 0.2),
      life: initial ? randRange(4, 26) : randRange(14, 30),
      maxLife: 30,
      size: randRange(0.12, 0.46),
      color: [0.95, 0.76, 0.52],
      alpha: randRange(0.08, 0.22),
      drag: 0.05,
      gravity: 0.01,
      turbulence: 0.08,
      ambient: true,
      phase: rand() * Math.PI * 2,
    };
  }

  clearStructureEffects() {
    this.debris.length = 0;
    this.pendulums.length = 0;
    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.waterfalls.length = 0;
    this.splashes.length = 0;
    this.cutFlashes.length = 0;
    this.flash = 0;
    this.shake = 0;
    this.seedAmbient();
  }

  addDust(x, y, z, vx, vy, vz, life, size, color, alpha = 0.5, gravity = -0.4, drag = 0.7, turbulence = 0.5) {
    if (this.dust.length > 3200) this.dust.shift();
    this.dust.push({
      x, y, z, vx, vy, vz,
      life, maxLife: life, size, color, alpha,
      gravity, drag, turbulence,
      ambient: false,
      phase: rand() * Math.PI * 2,
    });
  }

  addGlow(x, y, z, vx, vy, vz, life, size, color, alpha = 0.9, gravity = -4, drag = 0.5, turbulence = 0.2) {
    if (this.glow.length > 2600) this.glow.shift();
    this.glow.push({
      x, y, z, vx, vy, vz,
      life, maxLife: life, size, color, alpha,
      gravity, drag, turbulence,
      ambient: false,
      phase: rand() * Math.PI * 2,
    });
  }

  spawnDust(point, count = 18, opts = {}) {
    const spread = opts.spread ?? 1.4;
    const up = opts.up ?? 2.2;
    const color = opts.color || [0.72, 0.58, 0.42];
    const size = opts.size ?? 1.1;
    const life = opts.life ?? 2.8;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * spread;
      this.addDust(
        point[0] + Math.cos(a) * r * 0.4,
        point[1] + randRange(-0.2, 0.5),
        point[2] + Math.sin(a) * r * 0.4,
        Math.cos(a) * r * randRange(0.5, 1.8) + (opts.vx || 0),
        randRange(0.3, up) + (opts.vy || 0),
        Math.sin(a) * r * randRange(0.5, 1.8) + (opts.vz || 0),
        life * randRange(0.6, 1.35),
        size * randRange(0.55, 1.8),
        color,
        (opts.alpha ?? 0.48) * randRange(0.5, 1.1),
        opts.gravity ?? -0.35,
        opts.drag ?? 0.8,
        opts.turbulence ?? 0.6,
      );
    }
  }

  spawnSparks(point, count = 24, opts = {}) {
    const speed = opts.speed ?? 8;
    const color = opts.color || [1.0, 0.55, 0.18];
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const b = randRange(-0.4, 1.0);
      const s = speed * randRange(0.35, 1.25);
      this.addGlow(
        point[0], point[1], point[2],
        Math.cos(a) * s * Math.sqrt(1 - b * b),
        b * s + randRange(0.5, 3.0),
        Math.sin(a) * s * Math.sqrt(1 - b * b),
        randRange(0.35, 1.25),
        randRange(0.5, 1.7) * (opts.size ?? 1),
        color,
        randRange(0.55, 1.0),
        opts.gravity ?? -9.5,
        opts.drag ?? 0.35,
        0.3,
      );
    }
  }

  spawnSplash(point, strength = 1) {
    const s = clamp(strength, 0.2, 2.2);
    this.splashes.push({ x: point[0], z: point[2], start: this.time, strength: s });
    if (this.splashes.length > 12) this.splashes.shift();

    const count = Math.floor(18 + 26 * s);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = randRange(0.2, 2.8) * s;
      this.addGlow(
        point[0] + Math.cos(a) * r * 0.35,
        WATER_Y + 0.15,
        point[2] + Math.sin(a) * r * 0.35,
        Math.cos(a) * r * randRange(0.6, 1.8),
        randRange(2.0, 7.5) * s,
        Math.sin(a) * r * randRange(0.6, 1.8),
        randRange(0.55, 1.45),
        randRange(0.5, 1.5) * s,
        [0.62, 0.92, 1.0],
        randRange(0.5, 0.95),
        -11.5,
        0.25,
        0.15,
      );
    }
    this.spawnDust([point[0], WATER_Y + 0.3, point[2]], Math.floor(8 + 12 * s), {
      spread: 2.2 * s,
      up: 1.6 * s,
      color: [0.72, 0.88, 0.9],
      size: 0.9,
      life: 1.8,
      alpha: 0.28,
      gravity: -0.15,
      drag: 1.2,
    });
    this.spawnShockwave([point[0], WATER_Y + 0.08, point[2]], [0, 1, 0], 4.2 * s, 1.35, [0.68, 0.94, 1.0], 0.55);
  }

  spawnShockwave(point, normal, maxRadius, life, color, alpha) {
    this.shockwaves.push({
      x: point[0], y: point[1], z: point[2],
      nx: normal[0], ny: normal[1], nz: normal[2],
      radius: 0.35,
      maxRadius,
      life,
      maxLife: life,
      color,
      alpha,
    });
  }

  spawnDebrisFromBeam(beam, point, physics) {
    const A = physics.nodes[beam.a];
    const B = physics.nodes[beam.b];
    if (!A || !B) return;
    let dx = B.x - A.x;
    let dy = B.y - A.y;
    let dz = B.z - A.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    const dir = [dx, dy, dz];
    const baseQuat = quatFromUnitVectors([0, 0, 1], dir);
    const avgVx = (A.vx + B.vx) * 0.5;
    const avgVy = (A.vy + B.vy) * 0.5;
    const avgVz = (A.vz + B.vz) * 0.5;

    let count = 2;
    if (beam.material === 'stone' || beam.material === 'concrete' || beam.material === 'terracotta') count = 3;
    if (beam.material === 'cable') count = 2;

    for (let i = 0; i < count; i++) {
      if (this.debris.length > 340) this.debris.shift();
      const t = clamp((i + 0.5) / count + randRange(-0.12, 0.12), 0.08, 0.92);
      const px = lerp(A.x, B.x, t);
      const py = lerp(A.y, B.y, t);
      const pz = lerp(A.z, B.z, t);
      const fraction = randRange(0.22, 0.46);
      const segLen = Math.max(0.18, len * fraction);
      const w = Math.max(0.08, beam.width * randRange(0.55, 1.0));
      const d = Math.max(0.08, beam.depth * randRange(0.55, 1.0));
      const spin = quatFromAxisAngle(
        [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)],
        randRange(-0.8, 0.8),
      );
      const quat = quatNormalize(quatMultiply(spin, baseQuat));
      this.debris.push({
        x: px, y: py, z: pz,
        vx: avgVx + dir[0] * randRange(-1.5, 1.5) + randRange(-2.2, 2.2),
        vy: avgVy + randRange(0.5, 4.2),
        vz: avgVz + dir[2] * randRange(-1.5, 1.5) + randRange(-2.2, 2.2),
        quat,
        wx: randRange(-7, 7),
        wy: randRange(-7, 7),
        wz: randRange(-7, 7),
        sx: w,
        sy: d,
        sz: segLen,
        color: beam.color,
        materialId: beam.materialId,
        emissive: beam.emissive || 0,
        life: randRange(7, 13),
        maxLife: 13,
        inWater: false,
        impactCooldown: 0,
        resting: false,
      });
    }
  }

  handleBreak(event, physics) {
    const point = event.point;
    this.spawnDebrisFromBeam(event.beam, point, physics);
    const material = event.material;
    /* Sparkle is gated so mass collapses billow dust instead of glitter. */
    const sparkle = rand() < 0.3;
    if (material === 'cable') {
      if (sparkle) this.spawnSparks(point, 5, { speed: 5.5, color: [1.0, 0.72, 0.32], size: 0.7 });
      this.spawnDust(point, 5, { spread: 0.7, up: 1.2, color: [0.45, 0.42, 0.38], size: 0.7, life: 1.4 });
    } else if (material === 'glass') {
      if (sparkle) this.spawnSparks(point, 8, { speed: 7, color: [0.55, 0.9, 1.0], size: 0.7 });
      this.spawnDust(point, 8, { spread: 1.0, up: 1.4, color: [0.55, 0.75, 0.8], size: 0.7, life: 1.8 });
    } else if (material === 'stone' || material === 'concrete' || material === 'terracotta') {
      this.spawnDust(point, 16, { spread: 1.8, up: 3.0, color: [0.76, 0.64, 0.48], size: 1.6, life: 3.4, alpha: 0.55 });
      if (sparkle) this.spawnSparks(point, 3, { speed: 4, color: [1.0, 0.6, 0.25], size: 0.6 });
    } else {
      if (sparkle) this.spawnSparks(point, 6, { speed: 8, color: [1.0, 0.62, 0.22], size: 0.9 });
      this.spawnDust(point, 7, { spread: 1.1, up: 1.8, color: [0.5, 0.48, 0.45], size: 1.1, life: 2.2 });
    }

    if (point[1] < WATER_Y + 1.2 && isInRiver(point[0], point[2])) {
      this.spawnSplash([point[0], WATER_Y, point[2]], 0.9);
    }

    if (event.tag && (event.tag.includes('channel') || event.tag.includes('trough'))) {
      this.spawnWaterfall([point[0], point[1] + 0.4, point[2]], 7.5);
    }
    if (event.tag && (event.tag.includes('tieback') || event.tag.includes('mainCable') || event.tag.includes('suspender'))) {
      this.shake = Math.min(1.4, this.shake + 0.22);
    } else {
      this.shake = Math.min(1.4, this.shake + 0.08);
    }
  }

  spawnPendulum(target) {
    const anchor = [target[0] + 8.5, target[1] + 20.0, target[2]];
    const dx = target[0] - anchor[0];
    const dy = anchor[1] - target[1];
    const length = Math.hypot(dx, dy);
    const targetAngle = Math.atan2(dx, dy);
    this.pendulums.push({
      anchor,
      length,
      angle: targetAngle - 1.08,
      angularVel: 0,
      radius: 1.35,
      mass: 14,
      life: 16,
      maxLife: 16,
      hitCooldown: 0,
      target,
      chainSegments: 12,
    });
    this.spawnDust(anchor, 14, { spread: 1.2, up: 1.0, color: [0.55, 0.5, 0.44], size: 0.9, life: 2.0 });
    this.shake = Math.min(1.2, this.shake + 0.18);
  }

  spawnMeteor(target) {
    const start = [
      target[0] + randRange(14, 26),
      target[1] + randRange(80, 105),
      target[2] + randRange(10, 22),
    ];
    let dx = target[0] - start[0];
    let dy = target[1] - start[1];
    let dz = target[2] - start[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const speed = 92;
    this.meteors.push({
      x: start[0], y: start[1], z: start[2],
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      vz: (dz / len) * speed,
      target,
      radius: 1.15,
      life: 6,
      trailTimer: 0,
    });
    this.shake = Math.min(1.0, this.shake + 0.1);
  }

  explodeMeteor(meteor, physics) {
    const p = meteor.target;
    const normal = terrainNormal(p[0], p[2], 0.8);
    this.spawnSparks(p, 90, { speed: 18, color: [1.0, 0.55, 0.16], size: 1.5 });
    this.spawnSparks(p, 35, { speed: 11, color: [1.0, 0.9, 0.62], size: 1.0 });
    this.spawnDust(p, 55, { spread: 4.2, up: 7.0, color: [0.55, 0.46, 0.38], size: 2.1, life: 4.8, alpha: 0.6 });
    this.spawnDust(p, 24, { spread: 2.4, up: 4.0, color: [0.22, 0.2, 0.19], size: 2.8, life: 5.5, alpha: 0.42, gravity: 0.15 });
    this.spawnShockwave([p[0], p[1] + 0.15, p[2]], normal, 12, 1.5, [1.0, 0.62, 0.26], 0.85);
    this.spawnShockwave([p[0], p[1] + 0.1, p[2]], normal, 7, 1.0, [1.0, 0.9, 0.7], 0.7);
    if (p[1] < WATER_Y + 2.0 && isInRiver(p[0], p[2])) {
      this.spawnSplash([p[0], WATER_Y, p[2]], 2.0);
    }
    const dir = [meteor.vx, meteor.vy, meteor.vz];
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    physics.damageArea(p, 8.5, 1.9, [dir[0] / dl, dir[1] / dl, dir[2] / dl]);
    this.flash = 1.0;
    this.shake = Math.min(1.8, this.shake + 1.25);
  }

  spawnWaterfall(point, duration = 7) {
    this.waterfalls.push({
      x: point[0], y: point[1], z: point[2],
      life: duration,
      maxLife: duration,
      accum: 0,
      splashTimer: 0,
    });
  }

  addCutFlash(start, end) {
    this.cutFlashes.push({
      start: [...start],
      end: [...end],
      life: 0.28,
      maxLife: 0.28,
    });
  }

  quakeBurst() {
    for (let i = 0; i < 80; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const x = side * randRange(13, 30);
      const z = randRange(-55, 55);
      const y = canyonHeight(x, z);
      this.spawnDust([x, y + 0.4, z], 1, {
        spread: 2.0, up: 5.0, color: [0.68, 0.55, 0.4], size: 1.8, life: 4.2, alpha: 0.5,
      });
    }
    for (let i = 0; i < 18; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const x = side * randRange(14, 28);
      const z = randRange(-45, 45);
      const y = canyonHeight(x, z) + 1;
      this.debris.push({
        x, y, z,
        vx: randRange(-3, 3), vy: randRange(1, 6), vz: randRange(-3, 3),
        quat: quatFromAxisAngle([rand(), rand(), rand()], rand() * 6.28),
        wx: randRange(-5, 5), wy: randRange(-5, 5), wz: randRange(-5, 5),
        sx: randRange(0.3, 1.1), sy: randRange(0.25, 0.8), sz: randRange(0.3, 1.2),
        color: [0.45, 0.36, 0.27],
        materialId: 1,
        emissive: 0,
        life: randRange(5, 9),
        maxLife: 9,
        inWater: false,
        impactCooldown: 0,
        resting: false,
      });
    }
    this.shake = Math.min(1.8, this.shake + 0.9);
    this.flash = Math.max(this.flash, 0.18);
  }

  windBurst() {
    for (let i = 0; i < 90; i++) {
      const x = randRange(-32, 32);
      const y = randRange(2, 32);
      const z = randRange(-60, 60);
      this.addDust(x, y, z, randRange(-2, 2), randRange(-0.5, 0.5), randRange(8, 18), randRange(1.0, 2.4), randRange(0.4, 1.1), [0.78, 0.84, 0.86], 0.22, 0, 0.1, 0.1);
    }
  }

  update(dt, realDt, env, physics, camera) {
    this.time += dt;
    const quake = env.quake || 0;
    const wind = env.wind || 0;

    this.updateParticles(this.dust, dt, true);
    this.updateParticles(this.glow, dt, false);
    this.updateDebris(dt, physics);
    this.updatePendulums(dt, physics);
    this.updateMeteors(dt, physics);
    this.updateShockwaves(dt);
    this.updateWaterfalls(dt);
    this.updateCutFlashes(dt);

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      if (this.time - this.splashes[i].start > 4.2) this.splashes.splice(i, 1);
    }

    if (wind > 0.02) {
      this.windAccum += dt * 70 * wind;
      while (this.windAccum > 1) {
        this.windAccum -= 1;
        const x = randRange(-36, 36);
        const y = randRange(1, 34);
        const z = randRange(-70, 70);
        this.addDust(
          x, y, z,
          randRange(-2.5, 2.5), randRange(-0.6, 0.6), randRange(10, 22) * (0.6 + wind),
          randRange(0.8, 2.0), randRange(0.35, 1.0),
          [0.78, 0.86, 0.9], randRange(0.08, 0.22),
          0, 0.08, 0.12,
        );
      }
    }

    if (quake > 0.02) {
      this.quakeAccum += dt * 38 * quake;
      while (this.quakeAccum > 1) {
        this.quakeAccum -= 1;
        const side = rand() < 0.5 ? -1 : 1;
        const x = side * randRange(12, 32);
        const z = randRange(-65, 65);
        const y = canyonHeight(x, z);
        this.spawnDust([x, y + 0.3, z], 1, {
          spread: 2.4, up: 4.5, color: [0.66, 0.53, 0.39], size: 1.7, life: 3.8, alpha: 0.42,
        });
      }
    }

    this.flash = Math.max(0, this.flash - realDt * 2.8);
    if (camera) camera.addShake(this.shake * realDt * 5.5);
    this.shake *= Math.exp(-realDt * 3.2);
  }

  updateParticles(arr, dt, isDust) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.ambient) {
          arr[i] = this.makeAmbientParticle(false);
        } else {
          arr[i] = arr[arr.length - 1];
          arr.pop();
        }
        continue;
      }
      p.vy += p.gravity * dt;
      const turb = p.turbulence;
      p.vx += Math.sin(this.time * 1.7 + p.phase + p.y * 0.3) * turb * dt;
      p.vz += Math.cos(this.time * 1.3 + p.phase * 1.7 + p.x * 0.2) * turb * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.ambient) {
        if (p.y < 0.5) p.vy += 0.2 * dt;
        if (p.y > 36) p.vy -= 0.2 * dt;
      }
    }
  }

  updateDebris(dt, physics) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.impactCooldown = Math.max(0, d.impactCooldown - dt);
      if (d.life <= 0 || d.y < -32) {
        this.debris[i] = this.debris[this.debris.length - 1];
        this.debris.pop();
        continue;
      }

      d.vy -= 9.81 * dt;
      d.vx *= Math.exp(-0.08 * dt);
      d.vz *= Math.exp(-0.08 * dt);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.quat = integrateQuat(d.quat, d.wx, d.wy, d.wz, dt);

      const ground = canyonHeight(d.x, d.z);
      const halfY = d.sy * 0.5;
      if (d.y - halfY < ground) {
        const impact = Math.abs(d.vy);
        d.y = ground + halfY;
        if (d.vy < 0) d.vy *= -0.22;
        d.vx *= 0.72;
        d.vz *= 0.72;
        d.wx *= 0.72;
        d.wy *= 0.72;
        d.wz *= 0.72;
        if (impact > 4.5 && d.impactCooldown <= 0) {
          d.impactCooldown = 0.35;
          this.spawnDust([d.x, ground + 0.15, d.z], 8, {
            spread: 1.1, up: 1.4, color: [0.62, 0.52, 0.4], size: 0.9, life: 2.0, alpha: 0.38,
          });
        }
        if (Math.abs(d.vy) < 0.35 && Math.hypot(d.vx, d.vz) < 0.4) {
          d.resting = true;
          d.vx *= 0.9;
          d.vz *= 0.9;
        }
      }

      if (d.y < WATER_Y && isInRiver(d.x, d.z)) {
        if (!d.inWater) {
          d.inWater = true;
          this.spawnSplash([d.x, WATER_Y, d.z], clamp(Math.abs(d.vy) / 8 + 0.35, 0.35, 1.8));
        }
        d.vx *= 0.94;
        d.vy *= 0.94;
        d.vz *= 0.94;
        d.wx *= 0.94;
        d.wy *= 0.94;
        d.wz *= 0.94;
      }
    }
  }

  updatePendulums(dt, physics) {
    for (let i = this.pendulums.length - 1; i >= 0; i--) {
      const p = this.pendulums[i];
      p.life -= dt;
      p.hitCooldown = Math.max(0, p.hitCooldown - dt);
      if (p.life <= 0) {
        this.pendulums.splice(i, 1);
        continue;
      }
      const acc = -(9.81 / p.length) * Math.sin(p.angle) - 0.11 * p.angularVel;
      p.angularVel += acc * dt;
      p.angle += p.angularVel * dt;

      const x = p.anchor[0] + Math.sin(p.angle) * p.length;
      const y = p.anchor[1] - Math.cos(p.angle) * p.length;
      const z = p.anchor[2];
      const vx = Math.cos(p.angle) * p.length * p.angularVel;
      const vy = Math.sin(p.angle) * p.length * p.angularVel;

      const ground = canyonHeight(x, z);
      if (y - p.radius < ground) {
        p.angularVel *= -0.28;
        this.spawnDust([x, ground + 0.2, z], 18, {
          spread: 2.0, up: 2.4, color: [0.62, 0.52, 0.4], size: 1.4, life: 2.6, alpha: 0.5,
        });
        this.shake = Math.min(1.5, this.shake + 0.2);
      }

      if (p.hitCooldown <= 0) {
        const hits = physics.sphereImpact([x, y, z], p.radius, [vx, vy, 0], 1.25);
        if (hits.length) {
          p.hitCooldown = 0.16;
          const hit = hits[0];
          this.spawnSparks(hit.point, 26, { speed: 11, color: [1.0, 0.66, 0.24], size: 1.1 });
          this.spawnDust(hit.point, 14, {
            spread: 1.5, up: 2.2, color: [0.6, 0.52, 0.42], size: 1.1, life: 2.4, alpha: 0.45,
          });
          this.spawnShockwave(hit.point, [0, 1, 0], 3.2, 0.55, [1.0, 0.72, 0.35], 0.55);
          this.shake = Math.min(1.6, this.shake + 0.35);
        }
      }
    }
  }

  updateMeteors(dt, physics) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.life -= dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      m.trailTimer -= dt;

      if (m.trailTimer <= 0) {
        m.trailTimer = 0.018;
        for (let k = 0; k < 3; k++) {
          this.addGlow(
            m.x + randRange(-0.4, 0.4),
            m.y + randRange(-0.4, 0.4),
            m.z + randRange(-0.4, 0.4),
            randRange(-2, 2) - m.vx * 0.08,
            randRange(-2, 2) - m.vy * 0.08,
            randRange(-2, 2) - m.vz * 0.08,
            randRange(0.3, 0.9),
            randRange(1.2, 3.2),
            k === 0 ? [1.0, 0.92, 0.7] : [1.0, 0.42, 0.12],
            randRange(0.6, 1.0),
            0.5,
            0.8,
            0.4,
          );
        }
        this.addDust(m.x, m.y, m.z, randRange(-1, 1), randRange(-1, 1), randRange(-1, 1), randRange(0.8, 1.8), randRange(1.5, 3.0), [0.35, 0.3, 0.27], 0.25, 0.2, 0.8, 0.5);
      }

      const dx = m.x - m.target[0];
      const dy = m.y - m.target[1];
      const dz = m.z - m.target[2];
      if (Math.hypot(dx, dy, dz) < 2.6 || m.y < m.target[1] || m.life <= 0) {
        this.explodeMeteor(m, physics);
        this.meteors.splice(i, 1);
      }
    }
  }

  updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      s.radius = lerp(0.35, s.maxRadius, 1 - Math.pow(1 - t, 2.2));
    }
  }

  updateWaterfalls(dt) {
    for (let i = this.waterfalls.length - 1; i >= 0; i--) {
      const w = this.waterfalls[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.waterfalls.splice(i, 1);
        continue;
      }
      w.accum += dt * 90;
      while (w.accum > 1) {
        w.accum -= 1;
        this.addGlow(
          w.x + randRange(-1.4, 1.4),
          w.y + randRange(-0.2, 0.4),
          w.z + randRange(-0.5, 0.5),
          randRange(-0.8, 0.8),
          randRange(-7, -2),
          randRange(-0.8, 0.8),
          randRange(0.8, 1.8),
          randRange(0.5, 1.4),
          [0.55, 0.86, 1.0],
          randRange(0.45, 0.9),
          -9.5,
          0.15,
          0.2,
        );
      }
      if (rand() < dt * 18) {
        this.addDust(w.x + randRange(-1.5, 1.5), w.y - randRange(0, 3), w.z + randRange(-0.6, 0.6), randRange(-0.5, 0.5), randRange(-1, 0.5), randRange(-0.5, 0.5), randRange(1.0, 2.2), randRange(0.8, 1.8), [0.72, 0.88, 0.92], 0.22, 0.1, 0.8, 0.4);
      }
      w.splashTimer -= dt;
      if (w.splashTimer <= 0) {
        w.splashTimer = 0.45;
        const rx = w.x;
        const rz = w.z;
        if (isInRiver(rx, rz)) {
          this.spawnSplash([rx, WATER_Y, rz], 0.55);
        }
      }
    }
  }

  updateCutFlashes(dt) {
    for (let i = this.cutFlashes.length - 1; i >= 0; i--) {
      this.cutFlashes[i].life -= dt;
      if (this.cutFlashes[i].life <= 0) this.cutFlashes.splice(i, 1);
    }
  }

  getSplashUniforms() {
    const arr = this.splashUniforms;
    arr.fill(0);
    const count = Math.min(12, this.splashes.length);
    for (let i = 0; i < count; i++) {
      const s = this.splashes[i];
      arr[i * 4] = s.x;
      arr[i * 4 + 1] = s.z;
      arr[i * 4 + 2] = s.start;
      arr[i * 4 + 3] = s.strength;
    }
    this.splashCount = count;
    return arr;
  }

  appendBoxes(batch) {
    for (const d of this.debris) {
      batch.push(
        [d.x, d.y, d.z],
        [d.sx, d.sy, d.sz],
        d.quat,
        d.color,
        d.emissive,
        d.materialId,
      );
    }
  }

  appendSpheres(batch) {
    for (const p of this.pendulums) {
      const x = p.anchor[0] + Math.sin(p.angle) * p.length;
      const y = p.anchor[1] - Math.cos(p.angle) * p.length;
      const z = p.anchor[2];
      const fade = clamp(p.life / 2.0, 0, 1);
      batch.push([x, y, z], p.radius * (0.7 + 0.3 * fade), [0.58, 0.36, 0.15], 0.18, 6);
    }
    for (const m of this.meteors) {
      batch.push([m.x, m.y, m.z], m.radius, [1.0, 0.46, 0.12], 3.4, 7);
      batch.push([m.x, m.y, m.z], m.radius * 1.8, [1.0, 0.28, 0.05], 1.4, 7);
    }
  }

  appendFxBeams(batch) {
    for (const p of this.pendulums) {
      const sx = p.anchor[0] + Math.sin(p.angle) * p.length;
      const sy = p.anchor[1] - Math.cos(p.angle) * p.length;
      const sz = p.anchor[2];
      const fade = clamp(p.life / 2.0, 0, 1);
      for (let i = 0; i < p.chainSegments; i++) {
        const t0 = i / p.chainSegments;
        const t1 = (i + 1) / p.chainSegments;
        batch.push(
          [lerp(p.anchor[0], sx, t0), lerp(p.anchor[1], sy, t0), lerp(p.anchor[2], sz, t0)],
          [lerp(p.anchor[0], sx, t1), lerp(p.anchor[1], sy, t1), lerp(p.anchor[2], sz, t1)],
          0.075, 0.075,
          [0.52, 0.33, 0.14],
          0, 6, 0.08 * fade, 0,
        );
      }
      batch.push(
        [p.anchor[0], p.anchor[1], p.anchor[2]],
        [p.anchor[0], p.anchor[1] + 42, p.anchor[2]],
        0.035, 0.035,
        [0.16, 0.17, 0.19],
        0, 4, 0, 0,
      );
    }

    for (const c of this.cutFlashes) {
      const a = clamp(c.life / c.maxLife, 0, 1);
      batch.push(c.start, c.end, 0.1, 0.1, [1.0, 0.18, 0.08], 0, 7, 2.6 * a, 0);
    }
  }

  appendRings(batch) {
    for (const s of this.shockwaves) {
      const a = clamp(s.life / s.maxLife, 0, 1);
      batch.push(
        [s.x, s.y, s.z],
        [s.nx, s.ny, s.nz],
        s.radius,
        s.color,
        s.alpha * a,
      );
    }
  }

  appendParticles(dustBatch, glowBatch) {
    for (const p of this.dust) {
      const lifeT = clamp(p.life / p.maxLife, 0, 1);
      const fade = p.ambient ? Math.min(1, lifeT * 2.5) : Math.pow(lifeT, 0.65);
      dustBatch.push(p.x, p.y, p.z, p.color, p.size, p.alpha * fade);
    }
    for (const p of this.glow) {
      const lifeT = clamp(p.life / p.maxLife, 0, 1);
      glowBatch.push(p.x, p.y, p.z, p.color, p.size, p.alpha * Math.pow(lifeT, 0.8));
    }
  }
}
