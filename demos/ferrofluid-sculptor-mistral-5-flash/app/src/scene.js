export const MAX_SPIKES = 37;
export const MAX_ORBS = 6;
export const MAX_DROPLETS = 10;

const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const MODES = [
  { id: "crown", name: "Rosensweig Crown", short: "CROWN" },
  { id: "spiral", name: "Spiral Vortex", short: "VORTEX" },
  { id: "lattice", name: "Crystalline Lattice", short: "LATTICE" },
  { id: "levitation", name: "Zero-G Levitation", short: "ZERO-G" }
];

export const MATERIALS = [
  {
    id: "obsidian",
    name: "Obsidian Mercury",
    short: "OBSIDIAN",
    swatch: "linear-gradient(135deg,#030507 0%,#111b24 38%,#e8f6ff 50%,#0a1118 62%,#030507 100%)"
  },
  {
    id: "bismuth",
    name: "Iridescent Bismuth",
    short: "BISMUTH",
    swatch: "linear-gradient(135deg,#07181c 0%,#2dd4bf 24%,#8b5cf6 48%,#f472b6 70%,#fbbf24 100%)"
  },
  {
    id: "gold",
    name: "Molten Gold",
    short: "GOLD",
    swatch: "linear-gradient(135deg,#1c0d02 0%,#7c3a06 34%,#fde68a 52%,#b45309 72%,#1a0d02 100%)"
  },
  {
    id: "cobalt",
    name: "Plasma Cobalt",
    short: "COBALT",
    swatch: "linear-gradient(135deg,#020617 0%,#1d4ed8 42%,#22d3ee 56%,#0b1e3a 76%,#020617 100%)"
  }
];

export class FerrofluidScene {
  constructor() {
    this.time = 0;
    this.fieldTime = 1.4;
    this.mode = 0;
    this.material = 0;
    this.fieldStrength = 0.85;
    this.sharpness = 0.72;
    this.pulseSpeed = 1.0;
    this.surge = 0;
    this.levitation = 0;
    this.targetLevitation = 0;
    this.flux = false;
    this.initialized = false;
    this.orbSerial = 0;

    this.pointer = {
      x: 0,
      y: 0.95,
      z: 0,
      active: 0,
      targetActive: 0,
      overDish: false
    };
    this.pointerNdc = { x: 0, y: 0, valid: false };

    this.camera = {
      yaw: 0.38,
      pitch: 0.46,
      distance: 7.2,
      targetDistance: 7.2,
      yawVel: 0,
      pitchVel: 0,
      target: [0, 0.55, 0],
      position: [0, 3.75, 6.45],
      forward: [0, 0, -1],
      right: [1, 0, 0],
      up: [0, 1, 0],
      fov: (40 * Math.PI) / 180,
      near: 0.1,
      far: 60,
      aspect: 16 / 9,
      tanHalfFov: Math.tan((40 * Math.PI) / 360)
    };

    this.orbs = [];
    this.droplets = this.createDroplets();

    this.spikes = Array.from({ length: MAX_SPIKES }, (_, i) => ({
      x: 0,
      z: 0,
      height: 0,
      radius: 0,
      leanX: 0,
      leanZ: 0,
      phase: i * 1.7
    }));

    this.spikeTargets = Array.from({ length: MAX_SPIKES }, (_, i) => ({
      x: 0,
      z: 0,
      height: 0,
      radius: 0,
      leanX: 0,
      leanZ: 0,
      phase: i * 1.7
    }));

    this.crownPositions = this.buildCrownPositions();
    this.latticePositions = this.buildLatticePositions();

    this.updateCamera(0);
    this.updateDroplets(0);
    this.updateSpikes(0, true);
    this.initialized = true;
  }

  buildCrownPositions() {
    const positions = [{ x: 0, z: 0, ring: 0, angle: 0 }];

    for (let ring = 1; ring <= 3; ring++) {
      const count = 6 * ring;
      const radius = 0.62 * ring;
      const offset = (ring % 2) * (Math.PI / 6);
      for (let j = 0; j < count; j++) {
        const angle = (j / count) * TAU + offset;
        positions.push({
          x: Math.cos(angle) * radius,
          z: Math.sin(angle) * radius,
          ring,
          angle
        });
      }
    }

    return positions;
  }

  buildLatticePositions() {
    const positions = [];
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        positions.push({
          x: -1.35 + col * 0.54,
          z: -1.5 + row * 0.6,
          row,
          col
        });
      }
    }
    return positions;
  }

  createDroplets() {
    return Array.from({ length: MAX_DROPLETS }, (_, i) => ({
      angle: (i / MAX_DROPLETS) * TAU + Math.random() * 0.45,
      radius: 0.72 + Math.random() * 1.35,
      height: 0.42 + Math.random() * 0.95,
      speed: (0.16 + Math.random() * 0.34) * (Math.random() < 0.5 ? -1 : 1),
      phase: Math.random() * TAU,
      size: 0.022 + Math.random() * 0.032,
      x: 0,
      y: 0,
      z: 0,
      radiusNow: 0
    }));
  }

  setMode(index) {
    this.mode = clamp(index | 0, 0, MODES.length - 1);
    this.targetLevitation = this.mode === 3 ? 1 : 0;
  }

  setMaterial(index) {
    this.material = clamp(index | 0, 0, MATERIALS.length - 1);
  }

  setFieldStrength(value) {
    this.fieldStrength = clamp(Number(value) || 0, 0, 1.5);
  }

  setSharpness(value) {
    this.sharpness = clamp(Number(value) || 0, 0, 1);
  }

  setPulseSpeed(value) {
    this.pulseSpeed = clamp(Number(value) || 0.2, 0.2, 2.5);
  }

  triggerSurge() {
    this.surge = 1;
    this.camera.yawVel += (Math.random() - 0.5) * 0.014;
    this.camera.pitchVel += (Math.random() - 0.5) * 0.009;
  }

  toggleFlux() {
    this.flux = !this.flux;
    return this.flux;
  }

  spawnOrbAtPointer() {
    let x = this.pointer.x;
    let z = this.pointer.z;
    if (this.pointer.active < 0.1) {
      const angle = Math.random() * TAU;
      const radius = 1.1 + Math.random() * 0.8;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
    }
    this.spawnOrb(x, z);
  }

  spawnOrbRandom() {
    const angle = Math.random() * TAU;
    const radius = 1.1 + Math.random() * 0.8;
    this.spawnOrb(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }

  spawnOrb(x, z) {
    if (this.orbs.length >= MAX_ORBS) {
      this.orbs.shift();
    }

    const radius = Math.hypot(x, z);
    this.orbs.push({
      x,
      y: 1.05,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      orbitAngle: Math.atan2(z, x),
      orbitRadius: clamp(radius, 0.75, 2.0),
      orbitSpeed: (0.16 + Math.random() * 0.22) * (Math.random() < 0.5 ? -1 : 1),
      hoverHeight: 0.92 + Math.random() * 0.42,
      phase: Math.random() * TAU,
      radius: 0.105 + Math.random() * 0.045,
      polarity: this.orbSerial++ % 2 === 0 ? 1 : -1,
      fade: 0,
      dying: false,
      bridge: 0
    });
  }

  clearOrbs() {
    for (const orb of this.orbs) {
      orb.dying = true;
    }
  }

  setPointerFromNdc(x, y) {
    this.pointerNdc.x = x;
    this.pointerNdc.y = y;
    this.pointerNdc.valid = true;
  }

  clearPointer() {
    this.pointerNdc.valid = false;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.tanHalfFov = Math.tan(this.camera.fov * 0.5);
  }

  orbit(dx, dy) {
    this.camera.yawVel -= dx * 0.005;
    this.camera.pitchVel -= dy * 0.005;
  }

  zoom(deltaY) {
    this.camera.targetDistance = clamp(
      this.camera.targetDistance * Math.exp(deltaY * 0.0009),
      4.2,
      11.5
    );
  }

  screenRay(ndcX, ndcY) {
    const c = this.camera;
    const sx = ndcX * c.tanHalfFov * c.aspect;
    const sy = ndcY * c.tanHalfFov;
    let dx = c.forward[0] + c.right[0] * sx + c.up[0] * sy;
    let dy = c.forward[1] + c.right[1] * sx + c.up[1] * sy;
    let dz = c.forward[2] + c.right[2] * sx + c.up[2] * sy;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;
    return { origin: c.position, dir: [dx, dy, dz] };
  }

  pointerHit(ndcX, ndcY) {
    const ray = this.screenRay(ndcX, ndcY);
    if (ray.dir[1] >= -0.0001) return null;
    const t = (0.12 - ray.origin[1]) / ray.dir[1];
    if (t <= 0 || t > 60) return null;
    const x = ray.origin[0] + ray.dir[0] * t;
    const z = ray.origin[2] + ray.dir[2] * t;
    return { x, z, r: Math.hypot(x, z), t };
  }

  isOverDish(ndcX, ndcY) {
    const hit = this.pointerHit(ndcX, ndcY);
    return Boolean(hit && hit.r < 2.55);
  }

  updateCamera(dt) {
    const c = this.camera;

    c.yaw += c.yawVel * dt;
    c.pitch += c.pitchVel * dt;

    const damp = Math.exp(-dt * 4);
    c.yawVel *= damp;
    c.pitchVel *= damp;
    c.pitch = clamp(c.pitch, 0.08, 1.15);
    c.distance += (c.targetDistance - c.distance) * (1 - Math.exp(-dt * 8));

    const cp = Math.cos(c.pitch);
    const sp = Math.sin(c.pitch);
    const tx = c.target[0];
    const ty = c.target[1];
    const tz = c.target[2];

    c.position[0] = tx + c.distance * Math.sin(c.yaw) * cp;
    c.position[1] = ty + c.distance * sp;
    c.position[2] = tz + c.distance * Math.cos(c.yaw) * cp;

    let fx = tx - c.position[0];
    let fy = ty - c.position[1];
    let fz = tz - c.position[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    c.forward[0] = fx;
    c.forward[1] = fy;
    c.forward[2] = fz;

    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl;
    ry /= rl;
    rz /= rl;
    c.right[0] = rx;
    c.right[1] = ry;
    c.right[2] = rz;

    c.up[0] = ry * fz - rz * fy;
    c.up[1] = rz * fx - rx * fz;
    c.up[2] = rx * fy - ry * fx;

    c.tanHalfFov = Math.tan(c.fov * 0.5);
  }

  updatePointer(dt) {
    let targetActive = 0;
    let tx = this.pointer.x;
    let ty = this.pointer.y;
    let tz = this.pointer.z;

    if (this.pointerNdc.valid) {
      const hit = this.pointerHit(this.pointerNdc.x, this.pointerNdc.y);
      if (hit && hit.r < 2.55) {
        targetActive = 1;
        let x = hit.x;
        let z = hit.z;
        const r = Math.hypot(x, z);
        if (r > 2.15) {
          x *= 2.15 / r;
          z *= 2.15 / r;
        }
        tx = x;
        tz = z;
        ty = 0.95 + 0.06 * Math.sin(this.time * 2.2);
      }
    }

    this.pointer.targetActive = targetActive;
    this.pointer.overDish = targetActive > 0.5;

    const ka = 1 - Math.exp(-dt * 10);
    this.pointer.active += (targetActive - this.pointer.active) * ka;

    const kp = 1 - Math.exp(-dt * 14);
    this.pointer.x += (tx - this.pointer.x) * kp;
    this.pointer.y += (ty - this.pointer.y) * kp;
    this.pointer.z += (tz - this.pointer.z) * kp;
  }

  updateOrbs(dt) {
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];

      if (orb.dying) {
        orb.fade -= dt * 3;
        if (orb.fade <= 0) {
          this.orbs.splice(i, 1);
        }
        continue;
      }

      orb.fade = Math.min(1, orb.fade + dt * 4);
      orb.orbitAngle += orb.orbitSpeed * dt * (this.mode === 1 ? 1.8 : 1.0);

      const tx = Math.cos(orb.orbitAngle) * orb.orbitRadius;
      const tz = Math.sin(orb.orbitAngle) * orb.orbitRadius;
      const ty = orb.hoverHeight + Math.sin(this.time * 1.3 + orb.phase) * 0.12;

      const k = 7;
      orb.vx += (tx - orb.x) * k * dt;
      orb.vy += (ty - orb.y) * k * dt;
      orb.vz += (tz - orb.z) * k * dt;

      const damp = Math.exp(-4 * dt);
      orb.vx *= damp;
      orb.vy *= damp;
      orb.vz *= damp;

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      orb.z += orb.vz * dt;
      orb.y = Math.max(orb.y, 0.45);

      const r = Math.hypot(orb.x, orb.z);
      const low = clamp((1.45 - orb.y) / 0.65, 0, 1);
      const inside = clamp((2.45 - r) / 0.5, 0, 1);
      orb.bridge = low * inside * orb.fade;
    }
  }

  updateDroplets(dt) {
    const lev = smoothstep(0.15, 0.85, this.levitation);
    const blob = this.getBlobState();

    const modeBoost = this.mode === 1 ? 1.7 : 1.0;

    for (const d of this.droplets) {
      const speed = d.speed * modeBoost;
      const cycle = ((this.time * 0.11 + d.phase / TAU) % 1 + 1) % 1;
      let x;
      let y;
      let z;
      let scale;

      if (cycle < 0.78) {
        const a = d.angle + this.time * speed;
        const rr = d.radius + 0.08 * Math.sin(this.time * 1.3 + d.phase);
        x = Math.cos(a) * rr;
        z = Math.sin(a) * rr;
        y = d.height + 0.12 * Math.sin(this.time * 2 + d.phase);
        scale = smoothstep(0, 0.06, cycle);
      } else {
        const t = (cycle - 0.78) / 0.22;
        const a = d.angle + this.time * speed;
        const rr = d.radius * (1 - 0.35 * t);
        x = Math.cos(a) * rr;
        z = Math.sin(a) * rr;
        y = lerp(d.height, 0.12, smoothstep(0, 1, t));
        scale = 1 - smoothstep(0.65, 1, t);
      }

      if (lev > 0.001) {
        const a = d.angle + this.time * speed * 1.6;
        const rr = 1.05 + 0.35 * Math.sin(this.time * 0.9 + d.phase);
        const zx = Math.cos(a) * rr;
        const zz = Math.sin(a) * rr;
        const zy = blob.center[1] + 0.42 * Math.sin(this.time * 1.4 + d.phase);
        x = lerp(x, zx, lev);
        y = lerp(y, zy, lev);
        z = lerp(z, zz, lev);
        scale = lerp(scale, 1, lev);
      }

      if (this.surge > 0.001) {
        const rr = Math.hypot(x, z) || 1;
        x += (x / rr) * this.surge * 0.18 * Math.sin(this.time * 6 + d.phase);
        z += (z / rr) * this.surge * 0.18 * Math.cos(this.time * 5 + d.phase);
        y += this.surge * 0.25 * Math.sin(this.time * 4 + d.phase);
        scale *= 1 + this.surge * 0.35;
      }

      d.x = x;
      d.y = y;
      d.z = z;
      d.radiusNow = d.size * scale;
    }
  }

  setTarget(index, x, z, height, radius, leanX, leanZ, phase) {
    const t = this.spikeTargets[index];
    t.x = x;
    t.z = z;
    t.height = height;
    t.radius = radius;
    t.leanX = leanX;
    t.leanZ = leanZ;
    t.phase = phase;
  }

  updateSpikes(dt, snap = false) {
    for (let i = 0; i < MAX_SPIKES; i++) {
      const t = this.spikeTargets[i];
      t.x = 0;
      t.z = 0;
      t.height = 0;
      t.radius = 0;
      t.leanX = 0;
      t.leanZ = 0;
      t.phase = i * 1.7;
    }

    if (this.mode === 0) {
      for (let i = 0; i < this.crownPositions.length; i++) {
        const p = this.crownPositions[i];
        const pulse = 0.68 + 0.32 * Math.sin(this.fieldTime * 2.1 + p.ring * 1.6 + p.angle * 2);
        let h = (0.55 + 0.65 * Math.exp(-p.ring * 0.45)) * pulse;
        h *= 0.35 + this.fieldStrength * 0.9;
        h += this.surge * 0.55 * Math.exp(-p.ring * 0.3);
        let r = (0.19 - p.ring * 0.022) * (1 - this.sharpness * 0.5);
        r *= 0.9 + 0.1 * Math.sin(this.fieldTime * 1.7 + i);
        this.setTarget(i, p.x, p.z, h, r, 0, 0, i * 1.7);
      }
    } else if (this.mode === 1) {
      for (let i = 0; i < MAX_SPIKES; i++) {
        const arm = i % 3;
        const t = Math.floor(i / 3) / 12;
        const radius = 0.35 + t * 1.65;
        const angle = (arm * TAU) / 3 + radius * 2.3 + this.fieldTime * 0.55;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const wave = 0.5 + 0.5 * Math.sin(radius * 5.0 - this.fieldTime * 3.0 + arm * 2.1);
        let h = (0.15 + 1.05 * wave) * (0.35 + this.fieldStrength * 0.9);
        h += this.surge * 0.5;
        const r = (0.13 - t * 0.035) * (1 - this.sharpness * 0.45);
        const leanX = -Math.sin(angle) * 0.16 + Math.cos(angle) * 0.05;
        const leanZ = Math.cos(angle) * 0.16 + Math.sin(angle) * 0.05;
        this.setTarget(i, x, z, h, r, leanX, leanZ, i * 1.7);
      }
    } else if (this.mode === 2) {
      for (let i = 0; i < this.latticePositions.length; i++) {
        const p = this.latticePositions[i];
        const wave = Math.abs(
          Math.sin(p.x * 2.1 + this.fieldTime * 1.6) *
          Math.sin(p.z * 2.1 - this.fieldTime * 1.6)
        );
        let h = (0.15 + 0.55 * Math.pow(wave, 1.4)) * (0.35 + this.fieldStrength * 0.9);
        h += this.surge * 0.35;
        const r = 0.18 * (1 - this.sharpness * 0.35);
        this.setTarget(i, p.x, p.z, h, r, 0, 0, i * 1.7);
      }
    }

    for (let i = 0; i < MAX_SPIKES; i++) {
      const t = this.spikeTargets[i];
      if (t.height <= 0.01) continue;

      let h = t.height;
      let lx = t.leanX;
      let lz = t.leanZ;

      if (this.pointer.active > 0.001) {
        const dx = this.pointer.x - t.x;
        const dz = this.pointer.z - t.z;
        const d2 = dx * dx + dz * dz;
        const infl = this.pointer.active * Math.exp(-d2 / 0.85) * (0.35 + this.fieldStrength * 0.45);
        h += infl * 0.55;
        lx += dx * 0.24 * infl;
        lz += dz * 0.24 * infl;
      }

      for (const orb of this.orbs) {
        if (orb.fade <= 0.01) continue;
        const dx = orb.x - t.x;
        const dz = orb.z - t.z;
        const d2 = dx * dx + dz * dz;
        const infl = Math.exp(-d2 / 0.7) * (0.25 + orb.bridge * 0.6) * orb.fade;
        h += infl * 0.35;
        lx += dx * 0.2 * infl;
        lz += dz * 0.2 * infl;
      }

      h += this.surge * 0.4 * (0.5 + 0.5 * Math.exp(-Math.hypot(t.x, t.z) * 0.5));

      const rr = Math.hypot(t.x, t.z);
      const edge = 1 - smoothstep(1.75, 2.25, rr);
      lx *= edge;
      lz *= edge;

      const leanLen = Math.hypot(lx, lz);
      const maxLean = Math.min(0.22, t.radius * 2.2);
      if (leanLen > maxLean && leanLen > 0.0001) {
        lx *= maxLean / leanLen;
        lz *= maxLean / leanLen;
      }

      const tipR = Math.hypot(t.x + lx, t.z + lz);
      if (tipR > 2.18 && tipR > 0.0001) {
        const s = 2.18 / tipR;
        lx *= s;
        lz *= s;
      }

      t.height = clamp(h, 0.02, 2.2);
      t.radius = clamp(t.radius, 0.02, 0.2);
      t.leanX = lx;
      t.leanZ = lz;
    }

    const k = snap ? 1 : 1 - Math.exp(-dt * 7.5);
    const kh = snap ? 1 : 1 - Math.exp(-dt * 9);

    for (let i = 0; i < MAX_SPIKES; i++) {
      const c = this.spikes[i];
      const t = this.spikeTargets[i];
      c.x += (t.x - c.x) * k;
      c.z += (t.z - c.z) * k;
      c.height += (t.height - c.height) * kh;
      c.radius += (t.radius - c.radius) * k;
      c.leanX += (t.leanX - c.leanX) * k;
      c.leanZ += (t.leanZ - c.leanZ) * k;
      c.phase = t.phase;
    }
  }

  getPoolTransform() {
    const lift = smoothstep(0, 0.92, this.levitation);
    const scale = Math.max(0, 1 - lift);
    const yOffset = -0.3 * smoothstep(0, 1, this.levitation);
    return { scale, yOffset, visible: scale > 0.02 };
  }

  getBlobState() {
    const grow = smoothstep(0, 1, this.levitation);
    const centerY = lerp(0.42, 1.62, smoothstep(0, 1, this.levitation))
      + 0.1 * Math.sin(this.time * 0.9) * grow;
    return {
      visible: grow > 0.01,
      center: [
        this.pointer.x * 0.12 * grow,
        centerY,
        this.pointer.z * 0.12 * grow
      ],
      radius: 0.80,
      spikeAmp: 0.45 * (0.6 + this.fieldStrength * 0.6),
      time: this.fieldTime,
      levitation: this.levitation
    };
  }

  getCameraState() {
    return this.camera;
  }

  update(dt) {
    dt = clamp(dt, 0, 0.05);
    this.time += dt;
    this.fieldTime += dt * this.pulseSpeed;
    this.surge *= Math.exp(-dt * 1.45);
    if (this.surge < 0.001) this.surge = 0;

    this.levitation += (this.targetLevitation - this.levitation) * (1 - Math.exp(-dt * 2.6));

    this.updateCamera(dt);
    this.updatePointer(dt);
    this.updateOrbs(dt);
    this.updateDroplets(dt);
    this.updateSpikes(dt, !this.initialized);
    this.initialized = true;
  }
}
