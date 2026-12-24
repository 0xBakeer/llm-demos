// Real-time magnetic field state, camera inertia, probe & orb dynamics.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const FIELDS = [
  'Rosensweig Crown',
  'Spiral Vortex',
  'Crystalline Lattice',
  'Zero-G Levitation',
];

export const MATERIAL_NAMES = [
  'Obsidian Mercury',
  'Iridescent Bismuth',
  'Molten Gold',
  'Plasma Cobalt',
];

export class Simulation {
  constructor() {
    this.time = 0;

    this.mode = 0;
    this.prevMode = 0;
    this.modeMix = 1;

    this.material = 0;
    this.prevMaterial = 0;
    this.matMix = 1;

    this.field = 1.0;
    this.sharp = 0.72;
    this.speed = 0.95;

    this.fluxEnabled = false;
    this.flux = 0;

    this.polarity = 1;
    this.orbs = [];

    this.probe = {
      x: 0, y: 0.95, z: 0,
      tx: 0, ty: 0.95, tz: 0,
      active: 0, tActive: 0,
    };

    this.surgeElapsed = 99;
    this.surgeAmp = 0;
    this.surgeRadius = 0;

    this.camera = {
      yaw: 0.34, pitch: 0.36, dist: 7.55,
      tYaw: 0.34, tPitch: 0.36, tDist: 7.55,
      vYaw: 0, vPitch: 0,
      target: [0, 0.62, 0],
      dragging: false,
      pos: [0, 2.5, 7],
      right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1],
    };
    this.updateCameraBasis();
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.prevMode = this.mode;
    this.mode = mode;
    this.modeMix = 0;
  }

  setMaterial(material) {
    if (material === this.material) return;
    this.prevMaterial = this.material;
    this.material = material;
    this.matMix = 0;
  }

  setProbeTarget(x, y, z, active) {
    const p = this.probe;
    p.tx = clamp(x, -3.4, 3.4);
    p.ty = clamp(y, 0.55, 2.6);
    p.tz = clamp(z, -3.4, 3.4);
    p.tActive = active ? 1 : 0;
  }

  triggerSurge() {
    this.surgeElapsed = 0;
    this.surgeAmp = 1;
    this.surgeRadius = 0;
  }

  spawnOrb(x, z, y, polarity = this.polarity) {
    if (this.orbs.length >= 6) this.orbs.shift();
    const r = clamp(Math.hypot(x, z), 0.35, 2.55);
    const angle = Math.atan2(z, x);
    const height = clamp(y ?? 1.55, 0.70, 2.15);
    this.orbs.push({
      x: Math.cos(angle) * r,
      y: height,
      z: Math.sin(angle) * r,
      anchorR: r,
      anchorA: angle,
      anchorY: height,
      polarity,
      orbitSpeed: (polarity > 0 ? 0.09 : -0.075) * (0.7 + Math.random() * 0.6),
      bobSpeed: 0.75 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
    });
    return this.orbs[this.orbs.length - 1];
  }

  clearOrbs() {
    this.orbs.length = 0;
  }

  addOrbit(dx, dy, dt) {
    const c = this.camera;
    const dYaw = -dx * 0.0058;
    const dPitch = dy * 0.0048;
    c.tYaw += dYaw;
    c.tPitch = clamp(c.tPitch + dPitch, 0.08, 1.32);
    const inv = 1 / Math.max(dt, 0.008);
    c.vYaw = clamp(c.vYaw * 0.45 + dYaw * inv * 0.55, -3.5, 3.5);
    c.vPitch = clamp(c.vPitch * 0.45 + dPitch * inv * 0.55, -2.5, 2.5);
  }

  addZoom(delta) {
    const c = this.camera;
    c.tDist = clamp(c.tDist * Math.exp(delta * 0.00105), 4.4, 12.2);
  }

  updateCameraBasis() {
    const c = this.camera;
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    c.pos[0] = c.target[0] + c.dist * cp * sy;
    c.pos[1] = c.target[1] + c.dist * sp;
    c.pos[2] = c.target[2] + c.dist * cp * cy;
    // forward from camera to target
    let fx = c.target[0] - c.pos[0];
    let fy = c.target[1] - c.pos[1];
    let fz = c.target[2] - c.pos[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    // right = normalize(cross(forward, worldUp))
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    // up = cross(right, forward)
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;
    c.right = [rx, ry, rz];
    c.up = [ux, uy, uz];
    c.forward = [fx, fy, fz];
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;

    if (this.modeMix < 1) this.modeMix = Math.min(1, this.modeMix + dt / 0.72);
    if (this.matMix < 1) this.matMix = Math.min(1, this.matMix + dt / 0.55);

    const fluxTarget = this.fluxEnabled ? 1 : 0;
    this.flux += (fluxTarget - this.flux) * (1 - Math.exp(-6 * dt));

    // Probe spring
    const p = this.probe;
    const pk = 1 - Math.exp(-12 * dt);
    p.x += (p.tx - p.x) * pk;
    p.y += (p.ty - p.y) * pk;
    p.z += (p.tz - p.z) * pk;
    p.active += (p.tActive - p.active) * (1 - Math.exp(-9 * dt));

    // Camera inertia
    const c = this.camera;
    if (!c.dragging) {
      c.tYaw += c.vYaw * dt;
      c.tPitch = clamp(c.tPitch + c.vPitch * dt, 0.08, 1.32);
      const damp = Math.exp(-5.2 * dt);
      c.vYaw *= damp;
      c.vPitch *= damp;
    } else {
      c.vYaw *= Math.exp(-8 * dt);
      c.vPitch *= Math.exp(-8 * dt);
    }
    const ck = 1 - Math.exp(-10 * dt);
    c.yaw += (c.tYaw - c.yaw) * ck;
    c.pitch += (c.tPitch - c.pitch) * ck;
    c.dist += (c.tDist - c.dist) * (1 - Math.exp(-8 * dt));
    this.updateCameraBasis();

    // Orb orbital hover & soft mutual repulsion
    const orbs = this.orbs;
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      o.anchorA += o.orbitSpeed * dt * (0.35 + 0.65 * this.speed);
      const tx = Math.cos(o.anchorA) * o.anchorR;
      const tz = Math.sin(o.anchorA) * o.anchorR;
      const ty = o.anchorY + 0.085 * Math.sin(this.time * o.bobSpeed + o.phase);
      const k = 1 - Math.exp(-5.5 * dt);
      o.x += (tx - o.x) * k;
      o.y += (ty - o.y) * k;
      o.z += (tz - o.z) * k;
      for (let j = i + 1; j < orbs.length; j++) {
        const q = orbs[j];
        let dx = q.x - o.x, dz = q.z - o.z;
        const d = Math.hypot(dx, dz) || 0.001;
        if (d < 0.72) {
          const push = (0.72 - d) * 0.5;
          dx /= d; dz /= d;
          o.x -= dx * push; o.z -= dz * push;
          q.x += dx * push; q.z += dz * push;
        }
      }
    }

    // Electromagnetic surge shockwave
    if (this.surgeElapsed < 5.2) {
      this.surgeElapsed += dt;
      this.surgeAmp = Math.exp(-this.surgeElapsed * 0.92);
      this.surgeRadius = this.surgeElapsed * 2.45;
    } else {
      this.surgeAmp = 0;
      this.surgeRadius = 0;
    }
  }
}
