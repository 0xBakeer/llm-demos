// Real-time 3D XPBD structural physics, progressive fracture, vehicles, waterfalls, disasters & particles

import { clamp, createRng, lerp, smoothstep } from './math.js';
import { MAT, SHAPE } from './structures.js';
import { RIVER_Y, sampleBaseHeight, sampleHeightWithPlates } from './terrain.js';

const GRAVITY = -16.0;
const SUBSTEPS = 10;
const MAX_SPLASHES = 24;
const MAX_DEBRIS = 420;
const MAX_PARTICLES = 1800;

export class PhysicsWorld {
  constructor() {
    this.rng = createRng(2026);
    this.structure = null;
    this.time = 0;
    this.materialStrength = 1.0;
    this.quakeIntensity = 1.15;

    // Tectonic plates
    this.plateL = [0, 0, 0];
    this.plateR = [0, 0, 0];
    this.plateBaseGap = 0; // permanent fault crack offset after rupture
    this.quakeActive = false;
    this.quakeTimer = 0;
    this.quakeDuration = 6.2;
    this.cameraShake = 0;

    // Wind gale (gentle micro-sway at rest, fierce torsional vortices when active)
    this.windActive = false;
    this.windStrength = 0.0; // smoothly ramps 0 -> 1

    // Rebuild assembly animation (0 -> 1)
    this.buildProgress = 1.0;
    this.building = false;
    this.settleGrace = 0.9; // prevents startup transient snaps while gravity equilibrates

    // Laser active flash beam (for visual plasma line & scorch flare)
    this.laserBeam = {
      active: false,
      x0: 0, y0: 0, z0: 0,
      x1: 0, y1: 0, z1: 0,
      hitX: 0, hitY: 0, hitZ: 0,
      hasHit: false,
      timer: 0,
    };

    // Wrecking Pendulum
    this.pendulum = {
      visible: false,
      active: false,
      pivot: [0, 48, 18],
      length: 27,
      pos: [0, 26, 28],
      vel: [0, 0, 0],
      radius: 2.35,
      mass: 240,
      swingTimer: 0,
    };

    // Active blazing meteoroids
    this.meteors = [];
    this.shockwaves = []; // expanding glowing rings

    // Tumbling 3D severed fragments (beams, masonry blocks, glass shards)
    this.debris = [];

    // Billowing dust plumes, frothy splashes, fiery sparks, waterfall mist
    this.particles = [];

    // Expanding concentric river splash rings (sent directly to water shader)
    this.splashes = []; // { x, z, age, strength }

    // Live aqueduct waterfall streams (computed each step from breached trough segments)
    this.waterfalls = [];

    // Pre-seed soft splash tracking
    this.vehicleSplashCooldown = new Map();
  }

  loadStructure(structure, animateBuild = false) {
    this.structure = structure;
    for (const n of structure.nodes) {
      n.startsEmbedded = n.ry < sampleBaseHeight(n.rx, n.rz) + n.radius + 0.25;
    }
    this.time = 0;
    this.quakeActive = false;
    this.quakeTimer = 0;
    this.plateL[0] = 0; this.plateL[1] = 0; this.plateL[2] = 0;
    this.plateR[0] = 0; this.plateR[1] = 0; this.plateR[2] = 0;
    this.plateBaseGap = 0;
    this.cameraShake = 0;

    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.debris.length = 0;
    this.particles.length = 0;
    this.splashes.length = 0;
    this.waterfalls.length = 0;

    this.pendulum.visible = false;
    this.pendulum.active = false;
    this.pendulum.pivot = [...structure.pendulumPivot];
    this.pendulum.length = structure.pendulumLength;
    this.pendulum.pos = [
      structure.pendulumPivot[0],
      structure.pendulumPivot[1] - structure.pendulumLength * 0.72,
      structure.pendulumPivot[2] + structure.pendulumLength * 0.65,
    ];
    this.pendulum.vel = [0, 0, 0];

    this.buildProgress = animateBuild ? 0.0 : 1.0;
    this.building = animateBuild;
    this.settleGrace = 0.9;
  }

  triggerQuake() {
    this.settleGrace = 0;
    this.quakeActive = true;
    this.quakeTimer = 0;
  }

  setWind(on) {
    if (on) this.settleGrace = 0;
    this.windActive = on;
  }

  launchPendulum(targetPos) {
    this.settleGrace = 0;
    const p = this.pendulum;
    p.visible = true;
    p.active = true;
    p.swingTimer = 0;

    // Position pivot well above the targeted zone on the camera-facing side
    const tx = clamp(targetPos[0], -26, 26);
    const ty = clamp(targetPos[1], 10, 38);
    const tz = clamp(targetPos[2], -8, 8);
    p.pivot = [tx, Math.max(ty + 24, 48), 2.0];
    p.length = Math.max(18, p.pivot[1] - ty);

    // Pull the heavy bronze ball high back along +Z / slight X so it sweeps violently right into target!
    const pullAngle = 1.08;
    const pullSide = tx > 12 ? -1 : 1;
    p.pos = [
      p.pivot[0] + Math.sin(pullAngle) * p.length * 0.34 * pullSide,
      p.pivot[1] - Math.cos(pullAngle) * p.length,
      p.pivot[2] + Math.sin(pullAngle) * p.length * 0.94,
    ];
    p.vel = [-pullSide * 2.5, 0, -8.5];
  }

  spawnMeteor(targetPos) {
    this.settleGrace = 0;
    const tx = clamp(targetPos[0], -42, 42);
    const ty = clamp(targetPos[1], -6, 46);
    const tz = clamp(targetPos[2], -24, 24);
    const startOffset = [
      -34 + this.rng() * 14,
      58 + this.rng() * 14,
      -18 + this.rng() * 18,
    ];
    const sx = tx + startOffset[0];
    const sy = ty + startOffset[1];
    const sz = tz + startOffset[2];
    const dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const speed = 64.0;
    this.meteors.push({
      x: sx, y: sy, z: sz,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      tx, ty, tz,
      radius: 1.95,
      alive: true,
    });
  }

  addSplash(x, z, strength = 1.0) {
    if (this.splashes.length >= MAX_SPLASHES) {
      // Reuse oldest slot
      let oldest = 0;
      for (let i = 1; i < this.splashes.length; i++) {
        if (this.splashes[i].age > this.splashes[oldest].age) oldest = i;
      }
      this.splashes[oldest] = { x, z, age: 0, strength: clamp(strength, 0.25, 2.2) };
    } else {
      this.splashes.push({ x, z, age: 0, strength: clamp(strength, 0.25, 2.2) });
    }
  }

  spawnParticle(x, y, z, vx, vy, vz, size, life, kind) {
    // kind: 0=dust, 1=splash/foam, 2=spark/ember, 3=smoke/pyro, 4=water_mist, 5=glass_glint
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push({
      x, y, z,
      vx, vy, vz,
      size,
      age: 0,
      life,
      kind,
      rot: this.rng() * Math.PI * 2,
      vrot: (this.rng() - 0.5) * 4.5,
    });
  }

  spawnDustBurst(x, y, z, count, scale = 1.0) {
    for (let i = 0; i < count; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spd = (1.5 + this.rng() * 6.5) * scale;
      this.spawnParticle(
        x + (this.rng() - 0.5) * 1.4 * scale,
        y + (this.rng() - 0.5) * 0.8 * scale,
        z + (this.rng() - 0.5) * 1.4 * scale,
        Math.cos(ang) * spd,
        (1.2 + this.rng() * 4.6) * scale,
        Math.sin(ang) * spd,
        (1.1 + this.rng() * 2.2) * scale,
        1.4 + this.rng() * 1.8,
        this.rng() < 0.25 ? 3 : 0
      );
    }
  }

  spawnSplashPlume(x, z, strength = 1.0) {
    this.addSplash(x, z, strength);
    const count = Math.min(28, Math.round(10 + strength * 10));
    for (let i = 0; i < count; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spread = (0.8 + this.rng() * 4.2) * Math.sqrt(strength);
      this.spawnParticle(
        x + Math.cos(ang) * 0.5,
        RIVER_Y + 0.15,
        z + Math.sin(ang) * 0.5,
        Math.cos(ang) * spread,
        (4.5 + this.rng() * 9.5) * clamp(strength, 0.5, 1.5),
        Math.sin(ang) * spread,
        (0.55 + this.rng() * 1.15) * clamp(strength, 0.6, 1.5),
        0.75 + this.rng() * 0.85,
        1
      );
    }
  }

  spawnSparks(x, y, z, count, speedScale = 1.0) {
    for (let i = 0; i < count; i++) {
      const ang = this.rng() * Math.PI * 2;
      const elev = (this.rng() - 0.15) * Math.PI * 0.8;
      const spd = (5.0 + this.rng() * 15.0) * speedScale;
      this.spawnParticle(
        x, y, z,
        Math.cos(ang) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 2.5,
        Math.sin(ang) * Math.cos(elev) * spd,
        0.22 + this.rng() * 0.34,
        0.35 + this.rng() * 0.65,
        2
      );
    }
  }

  spawnDebrisFromMember(m, na, nb, cutImpulse = 0) {
    if (m.invisible) return;
    if (this.debris.length >= MAX_DEBRIS) {
      this.debris.splice(0, 2);
    }
    const mx = (na.x + nb.x) * 0.5;
    const my = (na.y + nb.y) * 0.5;
    const mz = (na.z + nb.z) * 0.5;
    const dx = nb.x - na.x;
    const dy = nb.y - na.y;
    const dz = nb.z - na.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const halfLen = Math.max(0.35, len * 0.46);

    const isGlass = m.mat === MAT.GLASS || m.mat === MAT.INTERIOR;
    const pieceCount = isGlass ? 4 : 2;
    for (let k = 0; k < pieceCount; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const px = mx + (dx / len) * (side * len * 0.24) + (this.rng() - 0.5) * 0.4;
      const py = my + (dy / len) * (side * len * 0.24) + (this.rng() - 0.5) * 0.4;
      const pz = mz + (dz / len) * (side * len * 0.24) + (this.rng() - 0.5) * 0.4;
      const baseVx = (na.vx + nb.vx) * 0.5;
      const baseVy = (na.vy + nb.vy) * 0.5;
      const baseVz = (na.vz + nb.vz) * 0.5;
      const burst = (1.8 + cutImpulse * 5.0 + this.rng() * 2.5);
      this.debris.push({
        x: px, y: py, z: pz,
        vx: baseVx + (this.rng() - 0.5) * burst,
        vy: baseVy + 1.2 + this.rng() * burst * 0.7,
        vz: baseVz + (this.rng() - 0.5) * burst,
        // Current orientation unit direction vector + spin axis
        dx: dx / len, dy: dy / len, dz: dz / len,
        sx: isGlass ? (0.4 + this.rng() * 0.9) : halfLen,
        sy: isGlass ? (0.4 + this.rng() * 0.9) : m.width,
        sz: isGlass ? 0.14 : m.depth,
        avx: (this.rng() - 0.5) * 5.5,
        avy: (this.rng() - 0.5) * 5.5,
        avz: (this.rng() - 0.5) * 5.5,
        color: m.color,
        mat: m.mat,
        shape: isGlass ? SHAPE.BOX : m.shape,
        age: 0,
        maxAge: isGlass ? 7.0 : 18.0,
        splashed: false,
        grounded: false,
        heat: isGlass ? 0.0 : clamp(m.absStress, 0, 1.4),
      });
    }

    if (isGlass) {
      for (let i = 0; i < 8; i++) {
        this.spawnParticle(
          mx + (this.rng() - 0.5) * 2.2,
          my + (this.rng() - 0.5) * 2.2,
          mz + (this.rng() - 0.5) * 0.8,
          (this.rng() - 0.5) * 6.5,
          1.5 + this.rng() * 4.5,
          (this.rng() - 0.5) * 6.5,
          0.25 + this.rng() * 0.35,
          1.1 + this.rng() * 0.9,
          5
        );
      }
    }
  }

  breakMember(idx, opts = {}) {
    if (opts.laserCut) this.settleGrace = 0;
    const s = this.structure;
    if (!s) return false;
    const m = s.members[idx];
    if (!m || m.broken || !m.breakable) return false;
    m.broken = true;
    m.breakAge = 0;
    const na = s.nodes[m.a];
    const nb = s.nodes[m.b];
    const mx = (na.x + nb.x) * 0.5;
    const my = (na.y + nb.y) * 0.5;
    const mz = (na.z + nb.z) * 0.5;

    const cut = Boolean(opts.laserCut);
    const isCable = m.kind === 'cable' || m.kind === 'suspender' || m.kind === 'tieback';
    const isStone = m.mat === MAT.STONE || m.mat === MAT.CONCRETE;

    // Slight whip recoil when a tension cable snaps!
    if (isCable) {
      const dx = nb.x - na.x, dy = nb.y - na.y, dz = nb.z - na.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const recoil = cut ? 10.5 : 8.5;
      if (na.invMass > 0) {
        na.vx -= (dx / len) * recoil;
        na.vy -= (dy / len) * recoil * 0.8;
        na.vz -= (dz / len) * recoil;
      }
      if (nb.invMass > 0) {
        nb.vx += (dx / len) * recoil;
        nb.vy += (dy / len) * recoil * 0.8;
        nb.vz += (dz / len) * recoil;
      }
      this.spawnSparks(mx, my, mz, cut ? 24 : 12, cut ? 1.2 : 0.9);
    } else if (isStone) {
      this.spawnDustBurst(mx, my, mz, cut ? 14 : 9, 0.95);
      if (cut) this.spawnSparks(mx, my, mz, 14, 1.0);
      this.spawnDebrisFromMember(m, na, nb, cut ? 1.0 : 0.35);
    } else {
      this.spawnSparks(mx, my, mz, cut ? 28 : 16, cut ? 1.25 : 0.9);
      this.spawnDustBurst(mx, my, mz, 4, 0.65);
      this.spawnDebrisFromMember(m, na, nb, cut ? 0.9 : 0.3);
    }

    // Small local camera punch for visceral feedback
    this.cameraShake = Math.min(1.8, this.cameraShake + (isCable ? 0.25 : 0.14));
    return true;
  }

  applyRadialExplosion(cx, cy, cz, radius, forceMag) {
    const s = this.structure;
    if (!s) return;

    this.shockwaves.push({ x: cx, y: cy, z: cz, age: 0, maxAge: 0.95, radius: radius * 1.45 });
    this.cameraShake = Math.min(2.4, this.cameraShake + clamp(forceMag / 160, 0.4, 1.8));
    this.spawnDustBurst(cx, cy, cz, 42, 1.75);
    this.spawnSparks(cx, cy, cz, 65, 1.65);

    for (const n of s.nodes) {
      if (n.invMass === 0) continue;
      const dx = n.x - cx, dy = n.y - cy, dz = n.z - cz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < radius) {
        const falloff = Math.pow(1 - dist / radius, 1.3);
        const inv = 1 / Math.max(0.4, dist);
        const imp = forceMag * falloff * n.invMass * 0.16;
        n.vx += dx * inv * imp;
        n.vy += (dy * inv + 0.35) * imp;
        n.vz += dz * inv * imp;
        n.hitFlash = 1.0;
      }
    }

    for (let i = 0; i < s.members.length; i++) {
      const m = s.members[i];
      if (m.broken) continue;
      const na = s.nodes[m.a];
      const nb = s.nodes[m.b];
      const mx = (na.x + nb.x) * 0.5;
      const my = (na.y + nb.y) * 0.5;
      const mz = (na.z + nb.z) * 0.5;
      const dist = Math.hypot(mx - cx, my - cy, mz - cz);
      if (dist < radius * 0.62) {
        m.absStress = Math.max(m.absStress, 1.45);
        this.breakMember(i, { laserCut: false });
      } else if (dist < radius * 1.15) {
        m.absStress = Math.max(m.absStress, 0.85 * (1 - dist / (radius * 1.35)));
      }
    }

    // River splash if meteor lands near canyon floor
    if (cy < RIVER_Y + 11.0 && Math.abs(cx) < 22) {
      this.spawnSplashPlume(cx, cz, 2.0);
    }
  }

  step(rawDt, bulletTime = false) {
    const s = this.structure;
    if (!s) return;

    const realDt = Math.min(rawDt, 0.04);
    const simScale = bulletTime ? 0.18 : 1.0;
    const dt = realDt * simScale;
    this.time += dt;
    this.cameraShake = Math.max(0, this.cameraShake - realDt * 2.8);

    // Update laser beam fade
    if (this.laserBeam.timer > 0) {
      this.laserBeam.timer -= realDt;
      if (this.laserBeam.timer <= 0) this.laserBeam.active = false;
    }

    // Smooth wind ramp
    const targetWind = this.windActive ? 1.0 : 0.0;
    this.windStrength = lerp(this.windStrength, targetWind, 1 - Math.exp(-3.0 * realDt));

    // Handle smooth Rebuild assembly sweep (no collapse while snapping up from bedrock)
    if (this.building) {
      this.buildProgress += realDt * 0.88;
      if (this.buildProgress >= 1.0) {
        this.buildProgress = 1.0;
        this.building = false;
      }
      // Keep vehicles moving nicely & river sparkling
      this.updateVehicles(dt);
      this.updateParticles(dt);
      this.updateSplashes(realDt);
      return;
    }

    if (this.settleGrace > 0) {
      this.settleGrace = Math.max(0, this.settleGrace - realDt);
    }

    // ---- 1. Update Tectonic Plates (Seismic Rupture!) ----
    this.updateTectonicPlates(dt);

    // ---- 2. Update Meteors & Shockwaves ----
    this.updateMeteors(dt);
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) this.shockwaves.splice(i, 1);
    }

    // ---- 3. Sub-stepped XPBD Structural Physics ----
    const h = dt / SUBSTEPS;
    const nodes = s.nodes;
    const members = s.members;
    const strengthMult = this.materialStrength;

    // Reset per-frame Lagrange multipliers for clean stress measurement
    for (let i = 0; i < members.length; i++) {
      members[i].lambda = 0;
    }

    for (let step = 0; step < SUBSTEPS; step++) {
      // Pin anchors tightly to live displaced tectonic plates!
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.pin === 1) {
          n.x = n.rx + this.plateL[0];
          n.y = n.ry + this.plateL[1];
          n.z = n.rz + this.plateL[2];
          n.px = n.x; n.py = n.y; n.pz = n.z;
          n.vx = 0; n.vy = 0; n.vz = 0;
        } else if (n.pin === 2) {
          n.x = n.rx + this.plateR[0];
          n.y = n.ry + this.plateR[1];
          n.z = n.rz + this.plateR[2];
          n.px = n.x; n.py = n.y; n.pz = n.z;
          n.vx = 0; n.vy = 0; n.vz = 0;
        } else {
          n.px = n.x; n.py = n.y; n.pz = n.z;

          // External forces: Gravity + subtle ambient canyon breeze OR fierce Tacoma-Narrows vortices!
          let fx = 0;
          let fy = GRAVITY * n.mass;
          let fz = 0;

          // Subtle ambient canyon breeze micro-sway so monument feels alive on frame 1
          const breeze = Math.sin(this.time * 0.9 + n.rx * 0.09) * Math.sin(this.time * 0.37 + n.rz * 0.14);
          fz += breeze * 0.28 * n.mass * smoothstep(16, 40, n.ry);

          if (this.windStrength > 0.01) {
            const ws = this.windStrength;
            // Lateral buffeting push along Z
            fz += (9.5 + 8.5 * Math.sin(this.time * 2.8 + n.rx * 0.16)) * ws * n.mass * smoothstep(6, 26, n.ry);
            // Torsional Kármán vortex lift (phase-opposite on front vs back edges!)
            const zSign = n.rz >= 0 ? 1 : -1;
            const deckMask = smoothstep(15, 21, n.ry) * (1 - smoothstep(26, 35, n.ry));
            fy += Math.sin(this.time * 3.45 + n.rx * 0.15) * zSign * 26.0 * ws * n.mass * deckMask;
            // Upper cable/pylon flutter
            fx += Math.sin(this.time * 2.1 + n.ry * 0.12) * 3.2 * ws * n.mass * smoothstep(18, 42, n.ry);
          }

          // Seismic lateral inertial whipping
          if (this.quakeActive) {
            const env = Math.sin(Math.min(1, this.quakeTimer / this.quakeDuration) * Math.PI);
            const qx = Math.sin(this.time * 13.5 + n.ry * 0.18) * this.quakeIntensity * env;
            const qz = Math.cos(this.time * 11.2 + n.rx * 0.12) * this.quakeIntensity * env;
            fx += qx * 16.5 * n.mass;
            fz += qz * 11.5 * n.mass;
          }

          n.vx += (fx * n.invMass) * h;
          n.vy += (fy * n.invMass) * h;
          n.vz += (fz * n.invMass) * h;

          // Realistic structural air + joint damping (stops trampoline bounce while keeping whip snappy!)
          const dampRate = this.settleGrace > 0 ? 4.2 : 0.42;
          const dampFactor = Math.exp(-dampRate * h);
          n.vx *= dampFactor;
          n.vy *= dampFactor;
          n.vz *= dampFactor;

          // Velocity safety clamp
          const maxSpd = 65.0;
          const spdSq = n.vx * n.vx + n.vy * n.vy + n.vz * n.vz;
          if (spdSq > maxSpd * maxSpd) {
            const sInv = maxSpd / Math.sqrt(spdSq);
            n.vx *= sInv; n.vy *= sInv; n.vz *= sInv;
          }

          n.x += n.vx * h;
          n.y += n.vy * h;
          n.z += n.vz * h;
        }
      }

      // Solve active structural distance constraints (XPBD)
      // Reset lambda slightly before each substep only? No, keep per-frame accumulation and damp slightly for numerical stability
      const invH2 = 1 / Math.max(1e-7, h * h);
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.broken) continue;

        const na = nodes[m.a];
        const nb = nodes[m.b];
        const w = na.invMass + nb.invMass;
        if (w <= 0) continue;

        const dx = nb.x - na.x;
        const dy = nb.y - na.y;
        const dz = nb.z - na.z;
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-5) continue;

        const C = len - m.restLen;
        // Tension-only cables/suspenders/tiebacks slacken naturally under compression!
        if (m.tensionOnly && C <= 0) continue;

        const alpha = (m.compliance * 0.045) * invH2;
        const dLambda = (-C - alpha * m.lambda) / (w + alpha);
        m.lambda += dLambda;

        const invLen = 1 / len;
        const corrX = dx * invLen * dLambda;
        const corrY = dy * invLen * dLambda;
        const corrZ = dz * invLen * dLambda;

        if (na.invMass > 0) {
          na.x -= corrX * na.invMass;
          na.y -= corrY * na.invMass;
          na.z -= corrZ * na.invMass;
        }
        if (nb.invMass > 0) {
          nb.x += corrX * nb.invMass;
          nb.y += corrY * nb.invMass;
          nb.z += corrZ * nb.invMass;
        }
      }

      // Update Wrecking Pendulum & collide against structure
      if (this.pendulum.active) {
        this.stepPendulum(h);
      }

      // Terrain & River collisions for all free nodes (skip bedrock-embedded anchor roots!)
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.invMass === 0 || n.startsEmbedded) continue;
        const ground = sampleHeightWithPlates(n.x, n.z, this.plateL, this.plateR) + n.radius;
        if (n.y < ground) {
          const pen = ground - n.y;
          n.y = ground;
          // Velocity along Y estimated from step move
          const vyEst = (n.y - n.py) / h;
          if (vyEst < -5.5 && step === 0 && this.rng() < 0.35) {
            this.spawnDustBurst(n.x, ground, n.z, 3, 0.7);
          }
          // Friction slide against limestone cliff terraces
          n.px = lerp(n.px, n.x, 0.35);
          n.pz = lerp(n.pz, n.z, 0.35);
          if (pen > 0.05) {
            // Cap bounce restitution displacement cleanly so collisions never cannon-launch nodes!
            n.py = Math.min(n.y + 0.04, n.y + (n.y - n.py) * 0.12);
          }
        }
      }

      // Recover post-constraint velocities + member structural damping
      const invH = 1 / h;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.invMass === 0) continue;
        n.vx = (n.x - n.px) * invH;
        n.vy = (n.y - n.py) * invH;
        n.vz = (n.z - n.pz) * invH;
      }
      // Subtle relative velocity damping along members to keep monumental arches & decks rock steady
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.broken) continue;
        const na = nodes[m.a];
        const nb = nodes[m.b];
        const w = na.invMass + nb.invMass;
        if (w <= 0) continue;
        const dx = nb.x - na.x, dy = nb.y - na.y, dz = nb.z - na.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const ux = dx / len, uy = dy / len, uz = dz / len;
        const relV = (nb.vx - na.vx) * ux + (nb.vy - na.vy) * uy + (nb.vz - na.vz) * uz;
        if (m.tensionOnly && len <= m.restLen) continue;
        const dampImp = relV * m.damping * 0.55;
        if (na.invMass > 0) {
          na.vx += ux * dampImp * na.invMass / w;
          na.vy += uy * dampImp * na.invMass / w;
          na.vz += uz * dampImp * na.invMass / w;
        }
        if (nb.invMass > 0) {
          nb.vx -= ux * dampImp * nb.invMass / w;
          nb.vy -= uy * dampImp * nb.invMass / w;
          nb.vz -= uz * dampImp * nb.invMass / w;
        }
      }
    }

    // ---- 4. Evaluate Stress, Visual Glow & Progressive Yield Fracture ----
    const invFrameH2 = 1 / Math.max(1e-7, h * h);
    const toBreak = [];
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.broken) {
        m.breakAge += dt;
        continue;
      }
      const na = nodes[m.a];
      const nb = nodes[m.b];
      const dx = nb.x - na.x, dy = nb.y - na.y, dz = nb.z - na.z;
      const len = Math.hypot(dx, dy, dz) || m.restLen;

      // Tension force (+ = tension, - = compression) calibrated cleanly across all 3 monuments
      const forceRaw = (-m.lambda * invFrameH2) * 0.042;
      // Only compute buckling angle stress on real structural spans (avoid false triggers on tiny <1.5m stub ties!)
      const dot = (dx * m.restDir[0] + dy * m.restDir[1] + dz * m.restDir[2]) / len;
      const angBend = Math.acos(clamp(dot, -1, 1));
      const spanMask = smoothstep(1.8, 4.2, m.restLen);
      const bendRatio = m.tensionOnly ? 0 : Math.max(0, (angBend - 0.44) * 1.45) * spanMask;

      const yT = Math.max(240, m.yieldT * strengthMult * 1.0);
      const yC = Math.max(240, m.yieldC * strengthMult * 1.0);
      const signedRatio = forceRaw >= 0 ? forceRaw / yT : forceRaw / yC;
      const totalRatio = Math.max(Math.abs(signedRatio), bendRatio);

      // Smooth EMA so stress heatmaps glow fluidly without frame flicker
      m.stress = lerp(m.stress, clamp(signedRatio, -1.8, 1.8), 1 - Math.exp(-9 * dt));
      m.absStress = lerp(m.absStress, clamp(totalRatio, 0, 1.8), 1 - Math.exp(-11 * dt));
      m.bendStress = bendRatio;
      m.flash = Math.max(0, m.flash - dt * 3.0);

      // Progressive yield overload check (brief incandescent warning before snapping!)
      const strain = Math.abs(len - m.restLen) / m.restLen;
      if (this.settleGrace <= 0 && m.breakable && (totalRatio > 1.05 || strain > 0.34)) {
        m.overloadTimer += dt * (totalRatio > 1.45 || strain > 0.45 ? 4.0 : 1.75);
        if (m.overloadTimer > 0.18 || strain > 0.48) {
          toBreak.push(i);
        }
      } else {
        m.overloadTimer = Math.max(0, m.overloadTimer - dt * 2.5);
      }
    }

    // Trigger snapped members (limit cascade snaps per frame so wave propagates organically!)
    let snapBudget = 16;
    for (let i = 0; i < toBreak.length && snapBudget > 0; i++) {
      this.breakMember(toBreak[i], { laserCut: false });
      snapBudget--;
    }

    // Detect node river entries for frothy splash plumes!
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.invMass === 0) continue;
      if (n.hitFlash > 0) n.hitFlash = Math.max(0, n.hitFlash - dt * 3.5);
      if (n.y < RIVER_Y + 0.15 && n.py >= RIVER_Y + 0.15 && n.vy < -2.2 && Math.abs(n.x) < 18) {
        if (this.rng() < 0.65) {
          this.spawnSplashPlume(n.x, n.z, clamp(-n.vy * 0.08, 0.4, 1.5));
        }
      }
    }

    // ---- 5. Update Autonomous Vehicles, Glass Shatter, Waterfalls, Debris, Particles, Splashes ----
    this.updateVehicles(dt);
    this.updateGlassBays();
    this.updateWaterfalls(dt);
    this.updateDebris(dt);
    this.updateParticles(dt);
    this.updateSplashes(dt);
  }

  updateGlassBays() {
    const s = this.structure;
    if (!s || !s.glassBays || s.glassBays.length === 0) return;
    for (const gb of s.glassBays) {
      if (gb.broken) continue;
      const bl = s.nodes[gb.bL], br = s.nodes[gb.bR];
      const tl = s.nodes[gb.tL], tr = s.nodes[gb.tR];
      const wBot = Math.hypot(br.x - bl.x, br.y - bl.y, br.z - bl.z);
      const wTop = Math.hypot(tr.x - tl.x, tr.y - tl.y, tr.z - tl.z);
      const hL = Math.hypot(tl.x - bl.x, tl.y - bl.y, tl.z - bl.z);
      const d1 = Math.hypot(tr.x - bl.x, tr.y - bl.y, tr.z - bl.z);
      const d2 = Math.hypot(tl.x - br.x, tl.y - br.y, tl.z - br.z);
      const origDiag = Math.hypot(gb.origW, gb.origH);
      const shear = Math.abs(d1 - d2) / Math.max(1, origDiag);
      if (shear > 0.14 || wBot > gb.origW * 1.25 || wTop > gb.origW * 1.25 || hL > gb.origH * 1.25) {
        gb.broken = true;
        const cx = (bl.x + br.x + tl.x + tr.x) * 0.25;
        const cy = (bl.y + br.y + tl.y + tr.y) * 0.25;
        const cz = (bl.z + br.z + tl.z + tr.z) * 0.25;
        for (let i = 0; i < 12; i++) {
          this.spawnParticle(
            cx + (this.rng() - 0.5) * gb.origW * 0.7,
            cy + (this.rng() - 0.5) * gb.origH * 0.7,
            cz + (this.rng() - 0.5) * 0.6,
            (this.rng() - 0.5) * 7.5,
            1.0 + this.rng() * 4.5,
            gb.depthSign * (1.8 + this.rng() * 5.0),
            0.35 + this.rng() * 0.45,
            1.3 + this.rng() * 0.9,
            5
          );
        }
      }
    }
  }

  updateTectonicPlates(dt) {
    if (!this.quakeActive) {
      // Gently decay transient tremor back to residual permanent fault crack
      this.plateL[0] = lerp(this.plateL[0], -this.plateBaseGap, 1 - Math.exp(-4.0 * dt));
      this.plateL[1] = lerp(this.plateL[1], 0, 1 - Math.exp(-4.0 * dt));
      this.plateL[2] = lerp(this.plateL[2], 0, 1 - Math.exp(-4.0 * dt));
      this.plateR[0] = lerp(this.plateR[0], this.plateBaseGap, 1 - Math.exp(-4.0 * dt));
      this.plateR[1] = lerp(this.plateR[1], 0, 1 - Math.exp(-4.0 * dt));
      this.plateR[2] = lerp(this.plateR[2], 0, 1 - Math.exp(-4.0 * dt));
      return;
    }

    this.quakeTimer += dt;
    const t = this.quakeTimer;
    const progress = clamp(t / this.quakeDuration, 0, 1);
    // Sharp P-wave onset, sustained brutal S-wave shear, rolling decay
    const env = smoothstep(0.0, 0.14, progress) * (1 - smoothstep(0.68, 1.0, progress));
    const amp = this.quakeIntensity * env;

    // Permanent widening tectonic fault rupture opens across the canyon!
    this.plateBaseGap = Math.min(3.2, this.plateBaseGap + dt * 0.65 * this.quakeIntensity * env);

    const sxL = -this.plateBaseGap + Math.sin(t * 14.2) * 1.45 * amp + Math.sin(t * 6.8) * 0.9 * amp;
    const syL = Math.cos(t * 17.5) * 0.55 * amp;
    const szL = Math.sin(t * 11.4) * 1.35 * amp;

    const sxR = this.plateBaseGap - Math.sin(t * 14.2 + 0.6) * 1.45 * amp - Math.sin(t * 6.8 + 0.4) * 0.9 * amp;
    const syR = Math.cos(t * 17.5 + 1.8) * 0.55 * amp;
    const szR = -Math.sin(t * 11.4 + 0.5) * 1.35 * amp;

    this.plateL[0] = sxL; this.plateL[1] = syL; this.plateL[2] = szL;
    this.plateR[0] = sxR; this.plateR[1] = syR; this.plateR[2] = szR;
    this.cameraShake = Math.max(this.cameraShake, amp * 0.85);

    // Emit dramatic cliff-rim dust cascades & river ripples during peak seismic shaking
    if (env > 0.25 && this.rng() < 0.55) {
      const side = this.rng() < 0.5 ? -1 : 1;
      const cliffX = side * (22 + this.rng() * 8);
      const cliffZ = (this.rng() - 0.5) * 44;
      this.spawnDustBurst(cliffX, 12 + this.rng() * 10, cliffZ, 2, 1.35);
    }
    if (env > 0.35 && this.rng() < 0.25) {
      this.addSplash((this.rng() - 0.5) * 10, (this.rng() - 0.5) * 38, 0.7 * amp);
    }

    if (progress >= 1.0) {
      this.quakeActive = false;
    }
  }

  stepPendulum(h) {
    const p = this.pendulum;
    const s = this.structure;
    p.swingTimer += h;

    // Gravity + gentle damping
    p.vel[1] += GRAVITY * 1.15 * h;
    const damp = Math.exp(-0.08 * h);
    p.vel[0] *= damp; p.vel[1] *= damp; p.vel[2] *= damp;
    p.pos[0] += p.vel[0] * h;
    p.pos[1] += p.vel[1] * h;
    p.pos[2] += p.vel[2] * h;

    // Enforce inextensible crane cable constraint
    const dx = p.pos[0] - p.pivot[0];
    const dy = p.pos[1] - p.pivot[1];
    const dz = p.pos[2] - p.pivot[2];
    const dist = Math.hypot(dx, dy, dz) || 1;
    if (dist > p.length) {
      const nx = dx / dist, ny = dy / dist, nz = dz / dist;
      p.pos[0] = p.pivot[0] + nx * p.length;
      p.pos[1] = p.pivot[1] + ny * p.length;
      p.pos[2] = p.pivot[2] + nz * p.length;
      const vn = p.vel[0] * nx + p.vel[1] * ny + p.vel[2] * nz;
      if (vn > 0) {
        p.vel[0] -= vn * nx;
        p.vel[1] -= vn * ny;
        p.vel[2] -= vn * nz;
      }
    }

    // Collide giant bronze demolition ball against structural nodes & members!
    const rSum = p.radius + 0.65;
    const rSq = rSum * rSum;
    for (const n of s.nodes) {
      const ox = n.x - p.pos[0];
      const oy = n.y - p.pos[1];
      const oz = n.z - p.pos[2];
      const dSq = ox * ox + oy * oy + oz * oz;
      if (dSq < rSq) {
        const d = Math.sqrt(dSq) || 0.01;
        const nx = ox / d, ny = oy / d, nz = oz / d;
        const overlap = rSum - d;
        if (n.invMass > 0) {
          n.x += nx * overlap * 0.92;
          n.y += ny * overlap * 0.92;
          n.z += nz * overlap * 0.92;
          const relVx = n.vx - p.vel[0];
          const relVy = n.vy - p.vel[1];
          const relVz = n.vz - p.vel[2];
          const vn = relVx * nx + relVy * ny + relVz * nz;
          if (vn < 0) {
            const imp = -vn * 1.45;
            n.vx += nx * imp;
            n.vy += ny * imp;
            n.vz += nz * imp;
            p.vel[0] -= nx * imp * 0.04;
            p.vel[1] -= ny * imp * 0.04;
            p.vel[2] -= nz * imp * 0.04;
            this.spawnSparks(n.x, n.y, n.z, 3, 1.0);
            this.cameraShake = Math.min(1.8, this.cameraShake + 0.09);
          }
        }
      }
    }

    // Snap any member whose midpoint intersects the wrecking ball at speed
    const bSpd = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
    if (bSpd > 6.0) {
      for (let i = 0; i < s.members.length; i++) {
        const m = s.members[i];
        if (m.broken) continue;
        const na = s.nodes[m.a], nb = s.nodes[m.b];
        const mx = (na.x + nb.x) * 0.5, my = (na.y + nb.y) * 0.5, mz = (na.z + nb.z) * 0.5;
        const dSq = (mx - p.pos[0]) ** 2 + (my - p.pos[1]) ** 2 + (mz - p.pos[2]) ** 2;
        if (dSq < (p.radius + m.width * 0.7) ** 2) {
          this.breakMember(i, { laserCut: false });
        }
      }
    }
  }

  updateMeteors(dt) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;

      // Fiery plasma trail
      for (let k = 0; k < 3; k++) {
        this.spawnParticle(
          m.x + (this.rng() - 0.5) * 1.4,
          m.y + (this.rng() - 0.5) * 1.4,
          m.z + (this.rng() - 0.5) * 1.4,
          -m.vx * 0.06 + (this.rng() - 0.5) * 3.0,
          -m.vy * 0.06 + (this.rng() - 0.5) * 3.0,
          -m.vz * 0.06 + (this.rng() - 0.5) * 3.0,
          1.4 + this.rng() * 1.8,
          0.35 + this.rng() * 0.4,
          this.rng() < 0.55 ? 2 : 3
        );
      }

      const groundY = sampleHeightWithPlates(m.x, m.z, this.plateL, this.plateR);
      const dTarget = Math.hypot(m.x - m.tx, m.y - m.ty, m.z - m.tz);
      if (dTarget < 3.6 || m.y <= Math.max(groundY, RIVER_Y) + 0.5) {
        this.applyRadialExplosion(m.x, m.y, m.z, 13.5, 225.0);
        this.meteors.splice(i, 1);
      }
    }
  }

  updateVehicles(dt) {
    const s = this.structure;
    if (!s || s.vehicles.length === 0) return;

    const pairs = s.deckLanePairs;
    for (let vi = 0; vi < s.vehicles.length; vi++) {
      const v = s.vehicles[vi];
      if (!v.detached) {
        v.x += v.speed * dt;
        // Loop gracefully across bridge plateau approach corridor
        if (v.x > 46) v.x = -46;
        if (v.x < -46) v.x = 46;

        // Check if on bridge deck (-33..+33) or solid cliff approach road
        if (Math.abs(v.x) > 33.0) {
          const off = v.x < 0 ? this.plateL : this.plateR;
          v.px = v.x + off[0];
          v.py = 22.68 + v.height * 0.5 + off[1];
          v.pz = v.laneZ + off[2];
          v.rx = 0; v.ry = v.dir > 0 ? 0 : Math.PI; v.rz = 0;
          continue;
        }

        // Find live deck bay segment containing v.x
        let found = null;
        let t = 0;
        for (let i = 0; i < pairs.length; i++) {
          const p = pairs[i];
          if (v.x >= p.x0 && v.x <= p.x1) {
            found = p;
            t = (v.x - p.x0) / Math.max(0.01, p.x1 - p.x0);
            break;
          }
        }
        if (found) {
          const nAL = s.nodes[found.aL], nAR = s.nodes[found.aR];
          const nBL = s.nodes[found.bL], nBR = s.nodes[found.bR];
          const spanLen = Math.hypot(nBL.x - nAL.x, nBL.y - nAL.y, nBL.z - nAL.z);
          const spanLenR = Math.hypot(nBR.x - nAR.x, nBR.y - nAR.y, nBR.z - nAR.z);
          const origLen = found.x1 - found.x0;

          // Interpolate deck surface position & tilt
          const lx = lerp(nAL.x, nBL.x, t);
          const ly = lerp(nAL.y, nBL.y, t);
          const lz = lerp(nAL.z, nBL.z, t);
          const rxp = lerp(nAR.x, nBR.x, t);
          const ryp = lerp(nAR.y, nBR.y, t);
          const rzp = lerp(nAR.z, nBR.z, t);

          const zFrac = clamp((v.laneZ + found.halfW) / (found.halfW * 2), 0.1, 0.9);
          const cx = lerp(lx, rxp, zFrac);
          const cy = lerp(ly, ryp, zFrac);
          const cz = lerp(lz, rzp, zFrac);

          const pitch = Math.atan2(((nBL.y + nBR.y) - (nAL.y + nAR.y)) * 0.5, Math.max(0.2, ((nBL.x + nBR.x) - (nAL.x + nAR.x)) * 0.5));
          const roll = Math.atan2(ryp - ly, Math.max(0.2, rzp - lz));

          const deckLost = found.broken || spanLen > origLen * 1.48 || spanLenR > origLen * 1.48 || Math.abs(pitch) > 0.52 || Math.abs(roll) > 0.58 || cy < 16.5;
          if (deckLost) {
            v.detached = true;
            v.vx = v.speed * 0.9;
            v.vy = 1.5;
            v.vz = (this.rng() - 0.5) * 3.0;
            v.avx = (this.rng() - 0.5) * 3.5;
            v.avy = (this.rng() - 0.5) * 2.5;
            v.avz = -v.dir * 2.2;
          } else {
            v.px = cx;
            v.py = cy + 0.42 + v.height * 0.5;
            v.pz = cz;
            v.rx = roll;
            v.ry = v.dir > 0 ? 0 : Math.PI;
            v.rz = pitch;
          }
        }
      } else {
        // Freefalling tumbling vehicle physics!
        v.vy += GRAVITY * dt;
        v.px += v.vx * dt;
        v.py += v.vy * dt;
        v.pz += v.vz * dt;
        v.rx += v.avx * dt;
        v.ry += v.avy * dt;
        v.rz += v.avz * dt;

        if (!v.splashed && v.py <= RIVER_Y + 0.3 && Math.abs(v.px) < 18) {
          v.splashed = true;
          this.spawnSplashPlume(v.px, v.pz, 1.35);
        }
        const ground = sampleHeightWithPlates(v.px, v.pz, this.plateL, this.plateR) + v.height * 0.5;
        if (v.py < ground) {
          v.py = ground;
          if (Math.abs(v.vy) > 4.0) {
            this.spawnDustBurst(v.px, ground, v.pz, 6, 0.9);
            this.spawnSparks(v.px, ground, v.pz, 6, 0.8);
          }
          v.vy = -v.vy * 0.25;
          v.vx *= 0.65;
          v.vz *= 0.65;
          v.avx *= 0.55; v.avy *= 0.55; v.avz *= 0.55;
        }
      }
    }
  }

  updateWaterfalls(dt) {
    const s = this.structure;
    this.waterfalls.length = 0;
    if (!s || !s.waterChannel) return;

    const segs = s.waterChannel.segments;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const mf = s.members[seg.mF];
      const mb = s.members[seg.mB];
      const nFL = s.nodes[seg.left];
      const nFR = s.nodes[seg.right];
      const nBL = s.nodes[seg.backL];
      const nBR = s.nodes[seg.backR];

      const breached = mf.broken || mb.broken || Math.min(nFL.y, nFR.y) < 28.0;
      if (breached) {
        // Pour waterfall from the highest intact edge flanking the breach!
        const cx = (nFL.x + nFR.x + nBL.x + nBR.x) * 0.25;
        const cy = Math.max(RIVER_Y + 2, Math.min(31.2, (nFL.y + nFR.y) * 0.5));
        const cz = (nFL.z + nBL.z) * 0.5;
        const groundY = Math.max(RIVER_Y, sampleHeightWithPlates(cx, cz, this.plateL, this.plateR));
        if (cy > groundY + 2.0) {
          this.waterfalls.push({
            x: cx,
            topY: cy + 0.35,
            botY: groundY,
            z: cz,
            width: 2.35,
            dir: cx < 0 ? 1 : -1,
          });
          // Continuous falling spray droplets & foaming bottom mist!
          if (this.rng() < 0.78) {
            this.spawnParticle(
              cx + (this.rng() - 0.5) * 1.8,
              cy,
              cz + (this.rng() - 0.5) * 1.1,
              (cx < 0 ? 1 : -1) * (1.5 + this.rng() * 1.8),
              -3.0 - this.rng() * 3.0,
              (this.rng() - 0.5) * 1.2,
              0.7 + this.rng() * 0.65,
              1.6 + this.rng() * 0.7,
              4
            );
          }
          if (this.rng() < 0.55) {
            this.spawnParticle(
              cx + (cx < 0 ? 2.2 : -2.2) + (this.rng() - 0.5) * 2.2,
              groundY + 0.4,
              cz + (this.rng() - 0.5) * 2.2,
              (this.rng() - 0.5) * 4.5,
              2.5 + this.rng() * 5.0,
              (this.rng() - 0.5) * 4.5,
              1.25 + this.rng() * 1.6,
              1.1 + this.rng() * 0.8,
              1
            );
          }
          if (groundY <= RIVER_Y + 0.3 && this.rng() < 0.25) {
            this.addSplash(cx + (cx < 0 ? 2.0 : -2.0), cz, 0.95);
          }
        }
      }
    }
  }

  updateDebris(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.age > d.maxAge) {
        this.debris.splice(i, 1);
        continue;
      }
      d.heat = Math.max(0, d.heat - dt * 0.65);

      if (!d.grounded) {
        d.vy += GRAVITY * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;

        // Rotate unit axis vector by angular velocity (lightweight Rodrigues step)
        const wx = d.avx * dt, wy = d.avy * dt, wz = d.avz * dt;
        const cx = wy * d.dz - wz * d.dy;
        const cy = wz * d.dx - wx * d.dz;
        const cz = wx * d.dy - wy * d.dx;
        d.dx += cx; d.dy += cy; d.dz += cz;
        const dl = Math.hypot(d.dx, d.dy, d.dz) || 1;
        d.dx /= dl; d.dy /= dl; d.dz /= dl;

        // River surface impact!
        if (!d.splashed && d.y <= RIVER_Y + 0.2 && Math.abs(d.x) < 19) {
          d.splashed = true;
          const str = clamp(Math.abs(d.vy) * 0.06 + d.sy * 0.45, 0.45, 1.85);
          this.spawnSplashPlume(d.x, d.z, str);
        }

        // Canyon terrain collision!
        const ground = sampleHeightWithPlates(d.x, d.z, this.plateL, this.plateR) + Math.min(d.sy, d.sz) * 0.45;
        if (d.y < ground) {
          d.y = ground;
          if (d.vy < -5.2) {
            this.spawnDustBurst(d.x, ground, d.z, 3, 0.72);
          }
          d.vy = -d.vy * 0.28;
          d.vx *= 0.62;
          d.vz *= 0.62;
          d.avx *= 0.55; d.avy *= 0.55; d.avz *= 0.55;
          if (Math.hypot(d.vx, d.vy, d.vz) < 0.45 && d.age > 0.8) {
            d.grounded = true;
          }
        }
      }
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 0 || p.kind === 3) {
        // Billowing dust/pyro rises slightly then drifts & expands
        p.vy += 1.4 * dt;
        p.vx *= Math.exp(-1.5 * dt);
        p.vz *= Math.exp(-1.5 * dt);
        p.size += dt * 1.9;
      } else if (p.kind === 1 || p.kind === 4) {
        // Water droplets & waterfall mist obey gravity
        p.vy += GRAVITY * 0.88 * dt;
        if (p.kind === 1) p.size += dt * 0.5;
      } else if (p.kind === 2) {
        // Glowing sparks
        p.vy += GRAVITY * 0.65 * dt;
      } else if (p.kind === 5) {
        // Glittering glass shards
        p.vy += GRAVITY * 0.9 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.vrot * dt;
    }
  }

  updateSplashes(dt) {
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i];
      sp.age += dt;
      if (sp.age > 4.2) this.splashes.splice(i, 1);
    }
  }
}
