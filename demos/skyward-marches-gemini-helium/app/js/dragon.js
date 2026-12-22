// Articulated voxel Sky Dragon ("Jadewind") for The Skyward Marches.
// Pass 5 upgrade: broad scalloped bat/wyvern wing silhouette with continuous tapered
// membranes, contrasting radiating finger bones, cambered volume, and a bold sculpted tail fin.

import { VoxelGrid, meshVoxelGrid } from './voxel.js';
import { MAT } from './palette.js';
import { clamp, lerp, wrapAngle } from './math.js';

export const DRAGON_SCALE = 0.28;

function buildTorsoMesh() {
  const g = new VoxelGrid(14, 14, 24, -7, -6, -12, DRAGON_SCALE);
  const cx = 7, cy = 6;
  for (let z = 2; z <= 21; z++) {
    const t = (z - 11.5) / 10.5;
    const r = Math.max(1.2, 3.8 * Math.pow(1 - t * t * 0.72, 0.7));
    const ri = Math.ceil(r);
    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const q = (dx * dx) / (r * r * 0.9) + (dy * dy) / (r * r * 1.05);
        if (q <= 1.0) {
          let mat = dy > 1 ? MAT.DRAGON_EMERALD_DARK : MAT.DRAGON_EMERALD;
          if (dy <= -r * 0.52) mat = MAT.DRAGON_BELLY;
          g.set(cx + dx, cy + dy, z, mat);
        }
      }
    }
    if (z % 2 === 0 && z >= 3 && z <= 20) {
      const spY = cy + Math.round(r);
      g.set(cx, spY, z, MAT.GOLD);
      g.set(cx, spY + 1, z, z % 4 === 0 ? MAT.GOLD : MAT.BRASS);
    }
  }
  // Swept-back limbs & golden talons
  for (const s of [-1, 1]) {
    g.fillBox(cx + s * 3, cy - 2, 6, cx + s * 4, cy, 9, MAT.DRAGON_EMERALD_DARK);
    g.fillBox(cx + s * 3, cy - 3, 9, cx + s * 3, cy - 2, 13, MAT.DRAGON_EMERALD);
    g.set(cx + s * 3, cy - 3, 14, MAT.GOLD);
    g.fillBox(cx + s * 3, cy - 2, 16, cx + s * 4, cy, 19, MAT.DRAGON_EMERALD_DARK);
    g.fillBox(cx + s * 3, cy - 3, 20, cx + s * 3, cy - 2, 22, MAT.DRAGON_EMERALD);
    g.set(cx + s * 3, cy - 3, 23, MAT.GOLD);
  }
  // Rider saddle & brass pommel
  g.fillBox(cx - 2, cy + 3, 8, cx + 2, cy + 3, 11, MAT.WOOD_DARK);
  g.set(cx, cy + 4, 8, MAT.GOLD);
  return { mesh: meshVoxelGrid(g, true).opaque, origin: [-7 * DRAGON_SCALE, -6 * DRAGON_SCALE, -12 * DRAGON_SCALE] };
}

function buildHeadNeckMesh() {
  const g = new VoxelGrid(12, 14, 22, -6, -4, -18, DRAGON_SCALE);
  const cx = 6;
  for (let i = 0; i <= 10; i++) {
    const z = 18 - i;
    const y = Math.round(4 + Math.sin(i * 0.25) * 3.0);
    const r = 2.0 - i * 0.05;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= r * r + 0.25) {
          g.set(cx + dx, y + dy, z, dy < -1 ? MAT.DRAGON_BELLY : MAT.DRAGON_EMERALD);
        }
      }
    }
    if (i % 2 === 0) g.set(cx, y + 2, z, MAT.GOLD);
  }
  g.fillBox(cx - 2, 6, 5, cx + 2, 9, 9, MAT.DRAGON_EMERALD);
  g.fillBox(cx - 1, 6, 1, cx + 1, 8, 5, MAT.DRAGON_EMERALD);
  g.set(cx, 6, 0, MAT.DRAGON_EMERALD_DARK);
  g.fillBox(cx - 1, 5, 2, cx + 1, 5, 8, MAT.DRAGON_BELLY);
  g.set(cx - 2, 8, 6, MAT.WIN_GOLD);
  g.set(cx + 2, 8, 6, MAT.WIN_GOLD);
  for (const s of [-1, 1]) {
    g.set(cx + s * 2, 9, 9, MAT.GOLD);
    g.set(cx + s * 2, 10, 11, MAT.GOLD);
    g.set(cx + s * 3, 11, 13, MAT.GOLD);
    g.set(cx + s * 3, 11, 14, MAT.BRASS);
    g.set(cx + s * 3, 7, 9, MAT.DRAGON_MEMBRANE);
    g.set(cx + s * 3, 8, 10, MAT.GOLD);
  }
  g.set(cx, 9, 3, MAT.GOLD);
  return { mesh: meshVoxelGrid(g, true).opaque, origin: [-6 * DRAGON_SCALE, -4 * DRAGON_SCALE, -18 * DRAGON_SCALE] };
}

// Broad, cambered, deeply scalloped inner wing joining smoothly from torso shoulder to wrist!
function buildInnerWingMesh(side) {
  const span = 15;
  const g = new VoxelGrid(span + 4, 6, 26, side > 0 ? -2 : -span - 2, -2, -5, DRAGON_SCALE);
  const ox = side > 0 ? 2 : span + 2;

  for (let i = -1; i <= span; i++) {
    const t = clamp(i / span, 0, 1);
    const x = ox + side * i;
    // Leading bone sweeps gracefully forward near wrist, arched upward camber!
    const leadZ = Math.round(5 - Math.sin(t * 1.15) * 3.0);
    // Deep organic trailing edge anchored wide down flank (z=22) flaring into crescent scallops
    const scallop = Math.sin(t * Math.PI * 2.0) * 2.6;
    const trailZ = Math.round(22 - t * 2.5 - Math.abs(scallop) * 1.2);
    const camber = Math.round(Math.sin(t * Math.PI) * 1.1);

    // Thick contrasting dark-jade leading wing-arm bone + gold ridge accent
    g.fillBox(x, 2 + camber, leadZ, x, 3 + camber, leadZ + 1, MAT.DRAGON_EMERALD_DARK);
    if (i % 3 === 0 || i === span) g.set(x, 3 + camber, leadZ, MAT.GOLD);

    // Continuous tapered scalloped membrane
    for (let z = leadZ + 2; z <= trailZ; z++) {
      const f = (z - leadZ) / Math.max(1, trailZ - leadZ);
      const y = 2 + camber - (f > 0.7 ? 1 : 0);
      // Contrasting radiating rib bone near middle of inner wing
      const onBone = (i === Math.round(span * 0.55) && f < 0.94) || (i === span && f < 0.98);
      let mat;
      if (onBone) mat = MAT.DRAGON_EMERALD_DARK;
      else if (f > 0.88) mat = MAT.ROOF_CRIMSON;
      else if (f < 0.36) mat = MAT.DRAGON_MEMBRANE_LIGHT;
      else mat = MAT.DRAGON_MEMBRANE;
      g.set(x, y, z, mat);
    }
  }
  // Sculpted wrist joint knuckle cap so outer wing attaches with zero seam
  const wx = ox + side * span;
  g.fillBox(wx - 1, 2, 1, wx + 1, 4, 4, MAT.DRAGON_EMERALD_DARK);
  g.set(wx, 4, 1, MAT.GOLD);

  return {
    mesh: meshVoxelGrid(g, true).opaque,
    origin: [(side > 0 ? -2 : -span - 2) * DRAGON_SCALE, -2 * DRAGON_SCALE, -5 * DRAGON_SCALE],
    elbowOffset: [side * (span - 0.5) * DRAGON_SCALE, 0.2 * DRAGON_SCALE, -2.5 * DRAGON_SCALE],
  };
}

// Sweeping tapered outer wing with 4 radiating contrasting dark-jade finger bones & crescent bays!
function buildOuterWingMesh(side) {
  const span = 22;
  const g = new VoxelGrid(span + 4, 6, 26, side > 0 ? -2 : -span - 2, -2, -5, DRAGON_SCALE);
  const ox = side > 0 ? 2 : span + 2;

  // Define 4 radiating finger bone rays from wrist (0, 3) out across the tapered membrane!
  const fingers = [
    { endX: span, endZ: 7 },    // leading primary wingtip spar
    { endX: 18, endZ: 15 },     // upper outer finger
    { endX: 11, endZ: 19 },     // mid finger
    { endX: 3, endZ: 22 },      // inner wrist finger
  ];

  // Continuous tapered crescent-scalloped membrane spanning root -> tip
  for (let i = -1; i <= span; i++) {
    const t = clamp(i / span, 0, 1);
    const x = ox + side * i;
    const leadZ = Math.round(4 + t * 3.8);
    // Broad at wrist (23), sweeping dramatically narrower toward curved wingtip (8)
    const baseTrail = lerp(22.5, 8.2, Math.pow(t, 0.82));
    // Elegant scalloped crescent notches between finger tips!
    const bay = Math.sin(t * Math.PI * 3.0);
    const trailZ = Math.round(baseTrail - Math.max(0, bay) * 3.6);
    const camber = Math.round((1 - t) * 1.1);

    // Contrasting dark leading spar with gold tip claw
    g.fillBox(x, 2 + camber, leadZ, x, 3 + camber, leadZ + (t < 0.6 ? 1 : 0), MAT.DRAGON_EMERALD_DARK);
    if (i >= span - 1) g.set(x, 3 + camber, leadZ, MAT.GOLD);

    for (let z = leadZ + 1; z <= Math.max(leadZ + 1, trailZ); z++) {
      const f = (z - leadZ) / Math.max(1, trailZ - leadZ);
      const y = 2 + camber - (f > 0.72 ? 1 : 0);
      let mat = f > 0.86 ? MAT.ROOF_CRIMSON : (f < 0.34 ? MAT.DRAGON_MEMBRANE_LIGHT : MAT.DRAGON_MEMBRANE);
      g.set(x, y, z, mat);
    }
  }

  // Stamp bold contrasting radiating finger bones right across the membrane!
  for (const fn of fingers) {
    const steps = 26;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const fx = Math.round(ox + side * (u * fn.endX));
      const fz = Math.round(lerp(4, fn.endZ, u));
      const camber = Math.round((1 - u * fn.endX / span) * 1.1);
      g.set(fx, 3 + camber, fz, MAT.DRAGON_EMERALD_DARK);
      g.set(fx, 2 + camber, fz, MAT.DRAGON_EMERALD_DARK);
      if (s === steps) g.set(fx, 3 + camber, fz, MAT.GOLD);
    }
  }
  // Wrist joint gold knuckle cap
  g.fillBox(ox - 1, 2, 3, ox + 1, 4, 5, MAT.DRAGON_EMERALD_DARK);
  g.set(ox, 4, 3, MAT.GOLD);

  return {
    mesh: meshVoxelGrid(g, true).opaque,
    origin: [(side > 0 ? -2 : -span - 2) * DRAGON_SCALE, -2 * DRAGON_SCALE, -5 * DRAGON_SCALE],
  };
}

function buildTailSegMesh(isTip = false) {
  const len = isTip ? 15 : 7;
  const g = new VoxelGrid(16, 10, len + 3, -8, -5, -1, DRAGON_SCALE);
  const cx = 8, cy = 5;
  for (let z = 1; z <= len; z++) {
    const r = isTip ? Math.max(0.7, 1.5 - (z / len) * 0.9) : 1.8 - (z / len) * 0.35;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= r * r + 0.2) {
          g.set(cx + dx, cy + dy, z, dy < 0 ? MAT.DRAGON_BELLY : MAT.DRAGON_EMERALD);
        }
      }
    }
    if (z % 2 === 0 && !isTip) g.set(cx, cy + 2, z, MAT.GOLD);
  }
  // Bold ornate sculpted emerald, crimson & gold dragon tail fin!
  if (isTip) {
    for (let z = 2; z <= len; z++) {
      const f = (z - 2) / Math.max(1, len - 2);
      const hw = Math.round(Math.sin(Math.pow(f, 0.72) * Math.PI) * 5.8);
      for (let dx = -hw; dx <= hw; dx++) {
        const edge = Math.abs(dx) === hw;
        const inner = Math.abs(dx) <= 1;
        let mat = MAT.DRAGON_MEMBRANE;
        if (edge) mat = MAT.GOLD;
        else if (inner) mat = MAT.DRAGON_EMERALD_DARK;
        else if (Math.abs(dx) >= hw - 1) mat = MAT.ROOF_CRIMSON_LIGHT;
        else if (f < 0.5) mat = MAT.DRAGON_MEMBRANE_LIGHT;
        g.set(cx + dx, cy, z, mat);
        if (Math.abs(dx) <= 2) g.set(cx + dx, cy + (dx === 0 ? 1 : 0), z, edge ? MAT.GOLD : MAT.DRAGON_EMERALD_DARK);
      }
      if (z >= 4 && z <= 10 && z % 2 === 0) g.set(cx, cy + 2, z, MAT.GOLD);
    }
    g.fillBox(cx, cy, len + 1, cx, cy, len + 2, MAT.GOLD);
  }
  return {
    mesh: meshVoxelGrid(g, true).opaque,
    origin: [-8 * DRAGON_SCALE, -5 * DRAGON_SCALE, -1 * DRAGON_SCALE],
    endOffset: [0, 0, (len - 0.5) * DRAGON_SCALE],
  };
}

export function buildDragonAssets() {
  return {
    torso: buildTorsoMesh(),
    headNeck: buildHeadNeckMesh(),
    wingInnerL: buildInnerWingMesh(-1),
    wingInnerR: buildInnerWingMesh(1),
    wingOuterL: buildOuterWingMesh(-1),
    wingOuterR: buildOuterWingMesh(1),
    tailSeg: buildTailSegMesh(false),
    tailTip: buildTailSegMesh(true),
  };
}

export class DragonRider {
  constructor(colliders) {
    this.colliders = colliders;
    this.active = false;
    this.pos = [-54, 40, 128];
    this.yaw = Math.atan2(54, -132);
    this.pitch = -0.05;
    this.bank = 0;
    this.speed = 46;
    this.boostAmt = 0;
    this.wingPhase = 0;
    this.wingFold = 0;
    this.wingBeatAmp = 1.0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.vel = [0, 0, 0];
    this.turnRate = 0;
    this.wake = [];
    this.wakeTimer = 0;
  }

  mountAtCapital() {
    this.active = true;
    // Aligned in clear sky directly toward Gate 1 of the Courier Run & Highspire Citadel!
    this.pos = [-48, 39, 134];
    const tx = -26, ty = 37, tz = 74;
    const dx = tx - this.pos[0], dy = ty - this.pos[1], dz = tz - this.pos[2];
    this.yaw = Math.atan2(dx, -dz);
    this.pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
    this.bank = 0;
    this.speed = 46;
    this.boostAmt = 0;
    this.wingFold = 0.06;
    this.wake = [];
    this.wakeTimer = 0;
  }

  dismount() {
    this.active = false;
    this.wake = [];
  }

  steer(dyaw, dpitch) {
    this.yaw = wrapAngle(this.yaw + dyaw);
    this.pitch = clamp(this.pitch + dpitch, -1.05, 0.95);
    this.turnRate = clamp(this.turnRate + dyaw * 9.0, -2.5, 2.5);
    this.headYaw = clamp(this.headYaw + dyaw * 2.2, -0.45, 0.45);
    this.headPitch = clamp(this.headPitch + dpitch * 1.8, -0.35, 0.35);
  }

  update(dt, keys, touchMove) {
    dt = Math.min(dt, 0.05);
    let throttle = 0, turnInput = 0, liftInput = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) turnInput += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) turnInput -= 1;
    if (keys.has('Space') || keys.has('KeyE')) liftInput += 1;
    if (keys.has('KeyC') || keys.has('KeyQ')) liftInput -= 1;

    throttle += touchMove.y;
    turnInput += touchMove.x;
    liftInput += touchMove.climb;

    const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchMove.boost;
    this.boostAmt = lerp(this.boostAmt, boosting ? 1 : 0, dt * 6);

    const yawRate = turnInput * 1.38;
    this.yaw = wrapAngle(this.yaw + yawRate * dt);
    this.turnRate = lerp(this.turnRate, turnInput * 1.4, dt * 6);

    const targetPitch = clamp(this.pitch + liftInput * 0.95 * dt, -1.02, 0.88);
    this.pitch = Math.abs(liftInput) > 0.05 ? targetPitch : lerp(this.pitch, clamp(this.pitch, -0.4, 0.4) * 0.96, dt * 0.45);

    const targetBank = clamp(-this.turnRate * 0.44, -0.68, 0.68);
    this.bank = lerp(this.bank, targetBank, dt * 5.2);

    this.headYaw = lerp(this.headYaw, -turnInput * 0.34, dt * 6);
    this.headPitch = lerp(this.headPitch, liftInput * 0.24, dt * 5);

    const baseCruise = 44 + throttle * 26;
    const diveBonus = Math.max(0, -this.pitch) * 44;
    const climbDrag = Math.max(0, this.pitch) * 14;
    const targetSpeed = clamp(baseCruise + diveBonus - climbDrag + this.boostAmt * 56, 20, 128);
    this.speed = lerp(this.speed, targetSpeed, dt * 3.0);

    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = [sy * cp, sp, -cy * cp];

    this.vel[0] = fwd[0] * this.speed;
    this.vel[1] = fwd[1] * this.speed + liftInput * 16;
    this.vel[2] = fwd[2] * this.speed;

    this.pos[0] = clamp(this.pos[0] + this.vel[0] * dt, -1200, 1200);
    this.pos[1] = clamp(this.pos[1] + this.vel[1] * dt, -148, 325);
    this.pos[2] = clamp(this.pos[2] + this.vel[2] * dt, -1200, 1200);

    for (const c of this.colliders) {
      const dx = (this.pos[0] - c.cx) / (c.rx + 4);
      const dy = (this.pos[1] - c.cy) / (c.ry + 4);
      const dz = (this.pos[2] - c.cz) / (c.rz + 4);
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1.0 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (1.0 - d) / d;
        this.pos[0] += dx * (c.rx + 4) * push * 0.45;
        this.pos[1] += dy * (c.ry + 4) * push * 0.45;
        this.pos[2] += dz * (c.rz + 4) * push * 0.45;
      }
    }

    const diving = clamp(-this.pitch * 1.4, 0, 1);
    const wantFold = clamp(this.boostAmt * 0.72 + diving * 0.65, 0, 0.92);
    this.wingFold = lerp(this.wingFold, wantFold, dt * 4.5);

    const climbBoost = Math.max(0, this.pitch) * 1.5 + Math.max(0, liftInput) * 1.2;
    const beatFreq = lerp(3.2 + climbBoost * 1.7, 1.8, this.wingFold * 0.7) + this.boostAmt * 2.2;
    this.wingPhase += beatFreq * dt;
    this.wingBeatAmp = lerp(0.9 + climbBoost * 0.35, 0.28, this.wingFold * 0.75);

    this.wakeTimer += dt;
    const wakeInterval = this.boostAmt > 0.2 ? 0.032 : 0.075;
    if (this.wakeTimer >= wakeInterval) {
      this.wakeTimer = 0;
      const right = [cy, 0, sy];
      const wingSpan = lerp(9.6, 4.6, this.wingFold);
      const flapY = Math.sin(this.wingPhase) * 2.3 * this.wingBeatAmp;
      const backX = -fwd[0] * 1.8, backZ = -fwd[2] * 1.8;
      const alpha0 = 0.28 + this.boostAmt * 0.56;
      const sz0 = 0.85 + this.boostAmt * 1.15;
      for (const s of [-1, 1]) {
        this.wake.push({
          x: this.pos[0] + right[0] * wingSpan * s + backX,
          y: this.pos[1] + 0.8 + flapY,
          z: this.pos[2] + right[2] * wingSpan * s + backZ,
          age: 0, life: 0.75 + this.boostAmt * 0.55,
          size: sz0, alpha: alpha0,
          col: this.boostAmt > 0.2 ? [1.0, 0.85, 0.42] : [0.76, 0.98, 0.88],
        });
      }
      if (this.boostAmt > 0.15) {
        this.wake.push({
          x: this.pos[0] - fwd[0] * 6.5,
          y: this.pos[1] - fwd[1] * 2.0,
          z: this.pos[2] - fwd[2] * 6.5,
          age: 0, life: 0.65,
          size: sz0 * 1.15, alpha: alpha0 * 0.85,
          col: [0.46, 0.95, 0.78],
        });
      }
    }
    for (let i = this.wake.length - 1; i >= 0; i--) {
      this.wake[i].age += dt;
      if (this.wake[i].age >= this.wake[i].life) this.wake.splice(i, 1);
    }

    // Slightly wider chase distance on steep banks so broad wingtips remain cleanly framed!
    const dist = lerp(21.5, 25.0, this.boostAmt) + Math.abs(this.bank) * 4.5;
    const camEye = [
      this.pos[0] - fwd[0] * dist,
      this.pos[1] - fwd[1] * (dist * 0.42) + 6.4,
      this.pos[2] - fwd[2] * dist,
    ];
    for (const c of this.colliders) {
      const dx = (camEye[0] - c.cx) / (c.rx + 3);
      const dy = (camEye[1] - c.cy) / (c.ry + 3);
      const dz = (camEye[2] - c.cz) / (c.rz + 3);
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1.0 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (1.0 - d) / d;
        camEye[0] += dx * (c.rx + 3) * push;
        camEye[1] += dy * (c.ry + 3) * push;
        camEye[2] += dz * (c.rz + 3) * push;
      }
    }
    const lookTarget = [
      this.pos[0] + fwd[0] * 40,
      this.pos[1] + fwd[1] * 40 + 3.2,
      this.pos[2] + fwd[2] * 40,
    ];
    return {
      eye: camEye,
      target: lookTarget,
      fov: lerp(52, 62, this.boostAmt),
    };
  }
}
