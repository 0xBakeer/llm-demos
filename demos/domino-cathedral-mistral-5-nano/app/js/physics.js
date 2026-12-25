// physics.js — compact 3D rigid-body engine tuned for domino cascades.
//
// Bodies: boxes (dominoes, pillars, levers) with full quaternion orientation,
// spheres (marbles, pendulum bobs, crystal shards). Contacts are generated as
// point-vs-OBB (box corners + face centers), sphere-vs-OBB, sphere-vs-sphere
// and point/sphere-vs-static-collider tests, then solved with sequential
// impulses (normal + friction + penetration bias). Torque transfer between
// neighbours emerges naturally from off-center impulses.

import {
  v3len, v3dist, v3lerp, qCopy, qFromAxisAngle, qFromYaw, qMul, qNormalize,
  qRotate, qIntegrate, qSlerp, clamp, smoothstep, lerp,
} from './math.js';

const MARGIN = 0.01;        // contact skin
const SLOP = 0.004;         // allowed penetration
const BIAS = 0.22;          // positional bias factor
const SOLVER_ITERATIONS = 4;
const DYN_CELL = 1.5;
const STATIC_CELL = 2.0;
const GRID_OFFSET = 512;
const GRID_STRIDE = 1024;

const MAX_DRAWN_DOMINOES = 450;

let nextBodyId = 1;

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function quatToMat3(q, out) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  out[0] = 1 - 2 * (yy + zz); out[1] = 2 * (xy - wz); out[2] = 2 * (xz + wy);
  out[3] = 2 * (xy + wz); out[4] = 1 - 2 * (xx + zz); out[5] = 2 * (yz - wx);
  out[6] = 2 * (xz - wy); out[7] = 2 * (yz + wx); out[8] = 1 - 2 * (xx + yy);
  return out;
}

// out = M * v, M row-major 3x3 (9 floats)
function mat3MulVec(M, v, out) {
  out[0] = M[0] * v[0] + M[1] * v[1] + M[2] * v[2];
  out[1] = M[3] * v[0] + M[4] * v[1] + M[5] * v[2];
  out[2] = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
  return out;
}

function gridKey(ix, iz) {
  return (ix + GRID_OFFSET) * GRID_STRIDE + (iz + GRID_OFFSET);
}

// Ballistic launch velocity from origin to target with given speed & gravity.
export function ballisticVelocity(origin, target, speed, gravity, out) {
  const dx = target[0] - origin[0];
  const dy = target[1] - origin[1];
  const dz = target[2] - origin[2];
  const d = Math.sqrt(dx * dx + dz * dz);
  const s2 = speed * speed;
  const disc = s2 * s2 - gravity * (gravity * d * d + 2 * dy * s2);
  let vx, vy, vz;
  if (d < 1e-4 || disc < 0) {
    // direct aim fallback
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    vx = dx / len * speed; vy = dy / len * speed; vz = dz / len * speed;
  } else {
    const tanTheta = (s2 - Math.sqrt(disc)) / (gravity * d); // low arc
    const cosTheta = 1 / Math.sqrt(1 + tanTheta * tanTheta);
    const sinTheta = tanTheta * cosTheta;
    vx = dx / d * speed * cosTheta;
    vz = dz / d * speed * cosTheta;
    vy = speed * sinTheta;
  }
  out[0] = vx; out[1] = vy; out[2] = vz;
  return out;
}

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------

export class Body {
  constructor(kind, opts) {
    this.id = nextBodyId++;
    this.tag = opts.tag || null;
    this.kind = kind;
    this.mesh = opts.mesh || null;
    this.role = opts.role || 'IVORY';
    this.scale = opts.scale ? opts.scale.slice() : [1, 1, 1];
    this.pos = opts.pos.slice();
    this.quat = opts.quat ? opts.quat.slice() : [0, 0, 0, 1];
    this.vel = [0, 0, 0];
    this.angVel = [0, 0, 0];
    this.mass = opts.mass !== undefined ? opts.mass : 1;
    this.isSphere = kind === 'sphere' || kind === 'shard' || kind === 'pendulum';
    this.kinematic = kind === 'lever';
    this.restitution = opts.restitution !== undefined ? opts.restitution : 0.06;
    this.friction = opts.friction !== undefined ? opts.friction : 0.55;
    this.sleeping = false;
    this.sleepTimer = 0;
    this.fallen = false;
    this.fallIndex = -1;
    this.fallTime = -1;
    this.removing = false;
    this.noCollide = false;
    this.impactAccum = 0;
    this.breakThreshold = opts.breakThreshold || Infinity;
    this.home = opts.home === false ? null : { pos: this.pos.slice(), quat: this.quat.slice() };
    this.constraint = opts.constraint || null; // pendulum {anchor, length}
    this.drawn = !!opts.drawn;

    if (this.isSphere) {
      this.radius = this.scale[0] * 0.5;
      this.half = null;
      const I = 0.4 * this.mass * this.radius * this.radius;
      const invI = I > 1e-9 ? 1 / I : 0;
      this.invILocal = [invI, invI, invI];
      this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    } else {
      this.half = [this.scale[0] * 0.5, this.scale[1] * 0.5, this.scale[2] * 0.5];
      this.radius = 0;
      const sx = this.scale[0], sy = this.scale[1], sz = this.scale[2];
      const Ix = this.mass / 12 * (sy * sy + sz * sz);
      const Iy = this.mass / 12 * (sx * sx + sz * sz);
      const Iz = this.mass / 12 * (sx * sx + sy * sy);
      this.invILocal = [
        Ix > 1e-9 ? 1 / Ix : 0,
        Iy > 1e-9 ? 1 / Iy : 0,
        Iz > 1e-9 ? 1 / Iz : 0,
      ];
      this.invMass = this.kinematic || this.mass <= 0 ? 0 : 1 / this.mass;
    }
    if (this.kinematic) { this.invMass = 0; this.invILocal = [0, 0, 0]; }

    this.rotMat = new Float64Array(9);
    this.invIWorld = new Float64Array(9);
    this.aabbMin = [0, 0, 0];
    this.aabbMax = [0, 0, 0];
    quatToMat3(this.quat, this.rotMat);
    this.updateInertia();
    this.updateAABB();

    // lever state
    if (kind === 'lever') {
      this.baseQuat = this.quat.slice();
      this.angle = 0;
      this.omega = 0;
      this.target = 0;
      this.maxAngle = opts.maxAngle !== undefined ? opts.maxAngle : 0.55;
      this.axisWorld = qRotate([0, 0, 0], this.baseQuat, [0, 0, 1]);
      this.strikeThreshold = opts.strikeThreshold || 1.0;
      this.onStrike = opts.onStrike || null;
      this.struck = false;
    }
  }

  updateInertia() {
    if (this.kinematic || this.isSphere) {
      // spheres: isotropic, world == local
      const d = this.invILocal[0];
      this.invIWorld[0] = d; this.invIWorld[1] = 0; this.invIWorld[2] = 0;
      this.invIWorld[3] = 0; this.invIWorld[4] = d; this.invIWorld[5] = 0;
      this.invIWorld[6] = 0; this.invIWorld[7] = 0; this.invIWorld[8] = d;
      return;
    }
    const R = this.rotMat;
    const d0 = this.invILocal[0], d1 = this.invILocal[1], d2 = this.invILocal[2];
    const M = this.invIWorld;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        M[r * 3 + c] =
          R[r * 3 + 0] * d0 * R[c * 3 + 0] +
          R[r * 3 + 1] * d1 * R[c * 3 + 1] +
          R[r * 3 + 2] * d2 * R[c * 3 + 2];
      }
    }
  }

  updateAABB() {
    if (this.isSphere) {
      const r = this.radius;
      this.aabbMin[0] = this.pos[0] - r; this.aabbMin[1] = this.pos[1] - r; this.aabbMin[2] = this.pos[2] - r;
      this.aabbMax[0] = this.pos[0] + r; this.aabbMax[1] = this.pos[1] + r; this.aabbMax[2] = this.pos[2] + r;
      return;
    }
    const R = this.rotMat;
    const hx = this.half[0], hy = this.half[1], hz = this.half[2];
    const ex = Math.abs(R[0]) * hx + Math.abs(R[1]) * hy + Math.abs(R[2]) * hz;
    const ey = Math.abs(R[3]) * hx + Math.abs(R[4]) * hy + Math.abs(R[5]) * hz;
    const ez = Math.abs(R[6]) * hx + Math.abs(R[7]) * hy + Math.abs(R[8]) * hz;
    this.aabbMin[0] = this.pos[0] - ex; this.aabbMin[1] = this.pos[1] - ey; this.aabbMin[2] = this.pos[2] - ez;
    this.aabbMax[0] = this.pos[0] + ex; this.aabbMax[1] = this.pos[1] + ey; this.aabbMax[2] = this.pos[2] + ez;
  }

  wake() {
    if (this.kinematic) return;
    this.sleeping = false;
    this.sleepTimer = 0;
  }

  // world-space point on the body (local offset)
  pointWorld(local, out) {
    const R = this.rotMat;
    out[0] = this.pos[0] + R[0] * local[0] + R[1] * local[1] + R[2] * local[2];
    out[1] = this.pos[1] + R[3] * local[0] + R[4] * local[1] + R[5] * local[2];
    out[2] = this.pos[2] + R[6] * local[0] + R[7] * local[1] + R[8] * local[2];
    return out;
  }

  topPoint(out) {
    return this.pointWorld([0, this.half ? this.half[1] : this.radius, 0], out);
  }
}

// ---------------------------------------------------------------------------
// PhysicsWorld
// ---------------------------------------------------------------------------

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.byId = new Map();
    this.statics = [];
    this.staticWrappers = [];
    this.staticGrid = new Map();
    this.dynGrid = new Map();
    this.gravity = 20;
    this.time = 0;
    this.events = [];
    this.contacts = [];
    this.contactCount = 0;
    this.shockwaves = [];
    this.scheduled = [];
    this.links = [];
    this.rebuild = null;
    this.center = [0, 0, 0];
    this.fallCounter = 0;
    this.recentFalls = [];
    this.visited = new Int32Array(8192);
    this.visitStamp = 0;
    this.tagMap = new Map();
    this.drawnCount = 0;
    this.onEvent = null;
  }

  emit(ev) {
    this.events.push(ev);
    if (this.onEvent) this.onEvent(ev);
  }

  // ---------------- scene loading ----------------

  clear() {
    this.bodies.length = 0;
    this.byId.clear();
    this.statics.length = 0;
    this.staticWrappers.length = 0;
    this.staticGrid.clear();
    this.dynGrid.clear();
    this.events.length = 0;
    this.shockwaves.length = 0;
    this.scheduled.length = 0;
    this.links.length = 0;
    this.rebuild = null;
    this.recentFalls.length = 0;
    this.tagMap.clear();
    this.drawnCount = 0;
    this.fallCounter = 0;
  }

  loadScene(scene) {
    this.clear();
    this.center = scene.center ? scene.center.slice() : [0, 0, 0];
    for (const s of scene.statics || []) this.addStatic(s);
    this.finalizeStatics();
    for (const d of scene.dominoes || []) {
      const b = this.makeDomino({
        pos: d.pos, yaw: d.yaw || 0, role: d.role || 'IVORY',
        tag: d.tag || null, scale: d.scale,
      });
      if (d.tag) this.tagMap.set(d.tag, b);
    }
    for (const p of scene.pillars || []) {
      const b = this.makePillar({ pos: p.pos, scale: p.scale, role: p.role || 'GLASS', tag: p.tag });
      if (p.tag) this.tagMap.set(p.tag, b);
    }
    for (const s of scene.spheres || []) {
      const b = this.makeSphere({
        pos: s.pos, radius: s.radius, mass: s.mass, role: s.role || 'STEEL',
        vel: s.vel, home: s.home, tag: s.tag,
      });
      if (s.tag) this.tagMap.set(s.tag, b);
    }
    for (const p of scene.pendulums || []) {
      const b = this.makePendulum({
        pos: p.pos, anchor: p.anchor, length: p.length,
        radius: p.radius, mass: p.mass, role: p.role || 'GOLD', tag: p.tag,
      });
      if (p.tag) this.tagMap.set(p.tag, b);
    }
    for (const l of scene.levers || []) {
      const b = this.makeLever({
        pos: l.pos, scale: l.scale, yaw: l.yaw || 0, maxAngle: l.maxAngle,
        onStrike: l.onStrike, tag: l.tag,
      });
      if (l.tag) this.tagMap.set(l.tag, b);
    }
    this.links = (scene.links || []).map((l) => ({
      from: this.tagMap.get(l.from),
      to: this.tagMap.get(l.to),
      delay: l.delay || 0.2,
      impulse: l.impulse || [0, 0, 1.4],
    })).filter((l) => l.from && l.to);
    this.launcher = scene.launcher || null;
    this.initiator = scene.initiatorTag ? this.tagMap.get(scene.initiatorTag) : null;
    this.ripple = scene.ripple || { minX: -16, minZ: -16, size: 32 };

    // Safety: raise any box body that spawns penetrating a static surface.
    if (scene.snapDominoes) {
      for (const b of this.bodies) {
        if (b.removing || b.isSphere || b.kinematic) continue;
        const g = this.sampleGround(b.pos[0], b.pos[2]);
        const target = g + (b.half ? b.half[1] : b.radius);
        if (b.pos[1] < target - 0.01) {
          b.pos[1] = target;
          b.updateAABB();
        }
      }
    }
  }

  // ---------------- statics ----------------

  addStatic(spec) {
    const s = {
      type: spec.type || 'box',
      pos: spec.pos.slice(),
      quat: spec.quat ? spec.quat.slice() : (spec.yaw !== undefined ? qFromYaw([0, 0, 0, 1], spec.yaw) : [0, 0, 0, 1]),
      half: spec.half ? spec.half.slice() : [0.5, 0.5, 0.5],
      radius: spec.radius || 0.5,
      halfHeight: spec.halfHeight !== undefined ? spec.halfHeight : 0.5,
    };
    this.statics.push(s);
    return s;
  }

  finalizeStatics() {
    this.staticWrappers.length = 0;
    this.staticGrid.clear();
    for (const s of this.statics) {
      const w = {
        isStatic: true,
        kind: 'static',
        pos: s.pos,
        quat: s.quat,
        half: s.half,
        radius: s.radius,
        halfHeight: s.halfHeight,
        type: s.type,
        vel: [0, 0, 0],
        angVel: [0, 0, 0],
        invMass: 0,
        invIWorld: new Float64Array(9),
        rotMat: new Float64Array(9),
        restitution: 0.1,
        friction: 0.6,
        sleeping: false,
        wake() {},
      };
      quatToMat3(s.quat, w.rotMat);
      this.staticWrappers.push(w);
      // register in grid cells overlapped by AABB
      let minX, maxX, minZ, maxZ;
      if (s.type === 'cyl') {
        minX = s.pos[0] - s.radius; maxX = s.pos[0] + s.radius;
        minZ = s.pos[2] - s.radius; maxZ = s.pos[2] + s.radius;
      } else {
        const R = w.rotMat;
        const hx = s.half[0], hy = s.half[1], hz = s.half[2];
        const ex = Math.abs(R[0]) * hx + Math.abs(R[1]) * hy + Math.abs(R[2]) * hz;
        const ez = Math.abs(R[6]) * hx + Math.abs(R[7]) * hy + Math.abs(R[8]) * hz;
        minX = s.pos[0] - ex; maxX = s.pos[0] + ex;
        minZ = s.pos[2] - ez; maxZ = s.pos[2] + ez;
      }
      const ix0 = Math.floor(minX / STATIC_CELL), ix1 = Math.floor(maxX / STATIC_CELL);
      const iz0 = Math.floor(minZ / STATIC_CELL), iz1 = Math.floor(maxZ / STATIC_CELL);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const key = gridKey(ix, iz);
          let arr = this.staticGrid.get(key);
          if (!arr) { arr = []; this.staticGrid.set(key, arr); }
          arr.push(w);
        }
      }
    }
  }

  queryStaticsPoint(x, z, out) {
    out.length = 0;
    const ix = Math.floor(x / STATIC_CELL), iz = Math.floor(z / STATIC_CELL);
    const arr = this.staticGrid.get(gridKey(ix, iz));
    if (arr) for (const w of arr) out.push(w);
    return out;
  }

  queryStaticsAABB(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const ix0 = Math.floor(minX / STATIC_CELL), ix1 = Math.floor(maxX / STATIC_CELL);
    const iz0 = Math.floor(minZ / STATIC_CELL), iz1 = Math.floor(maxZ / STATIC_CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const arr = this.staticGrid.get(gridKey(ix, iz));
        if (arr) for (const w of arr) if (!out.includes(w)) out.push(w);
      }
    }
    return out;
  }

  // ---------------- body factories ----------------

  addBody(b) {
    this.bodies.push(b);
    this.byId.set(b.id, b);
    return b;
  }

  removeBody(b) {
    b.removing = true;
    this.byId.delete(b.id);
  }

  makeDomino(opts) {
    const scale = opts.scale || [0.34, 0.68, 0.09];
    const quat = qFromYaw([0, 0, 0, 1], opts.yaw || 0);
    const b = new Body('domino', {
      pos: opts.pos, quat, scale, role: opts.role, mesh: 'box',
      mass: 1, tag: opts.tag, drawn: opts.drawn, home: opts.home,
      restitution: 0.05, friction: 0.6,
    });
    return this.addBody(b);
  }

  makeSphere(opts) {
    const radius = opts.radius || 0.22;
    const b = new Body(opts.kind || 'sphere', {
      pos: opts.pos, scale: [radius * 2, radius * 2, radius * 2],
      role: opts.role || 'STEEL', mesh: opts.mesh || 'sphere',
      mass: opts.mass !== undefined ? opts.mass : 4,
      tag: opts.tag, home: opts.home, restitution: 0.32, friction: 0.35,
    });
    if (opts.vel) { b.vel[0] = opts.vel[0]; b.vel[1] = opts.vel[1]; b.vel[2] = opts.vel[2]; }
    if (opts.angVel) { b.angVel[0] = opts.angVel[0]; b.angVel[1] = opts.angVel[1]; b.angVel[2] = opts.angVel[2]; }
    return this.addBody(b);
  }

  makeShard(pos, vel, scale, role = 'GLASS') {
    const b = new Body('shard', {
      pos, scale: [scale, scale, scale], role, mesh: 'shard',
      mass: 0.12, home: false, restitution: 0.25, friction: 0.4,
    });
    b.radius = scale * 0.32;
    const I = 0.4 * b.mass * b.radius * b.radius;
    const invI = I > 1e-9 ? 1 / I : 0;
    b.invILocal = [invI, invI, invI];
    b.invMass = 1 / b.mass;
    b.vel[0] = vel[0]; b.vel[1] = vel[1]; b.vel[2] = vel[2];
    b.angVel[0] = (Math.random() - 0.5) * 14;
    b.angVel[1] = (Math.random() - 0.5) * 14;
    b.angVel[2] = (Math.random() - 0.5) * 14;
    b.updateInertia();
    b.updateAABB();
    return this.addBody(b);
  }

  makePendulum(opts) {
    const b = this.makeSphere({
      pos: opts.pos, radius: opts.radius || 0.34, mass: opts.mass || 3,
      role: opts.role || 'GOLD', kind: 'pendulum', tag: opts.tag,
    });
    b.mesh = 'sphere';
    b.constraint = { anchor: opts.anchor.slice(), length: opts.length };
    b.restitution = 0.2;
    b.friction = 0.4;
    return b;
  }

  makeLever(opts) {
    const quat = qFromYaw([0, 0, 0, 1], opts.yaw || 0);
    const b = new Body('lever', {
      pos: opts.pos, quat, scale: opts.scale, role: opts.role || 'OBSIDIAN',
      mesh: 'box', mass: 0, tag: opts.tag, home: true,
      maxAngle: opts.maxAngle, onStrike: opts.onStrike,
      strikeThreshold: opts.strikeThreshold,
    });
    return this.addBody(b);
  }

  makePillar(opts) {
    const b = new Body('pillar', {
      pos: opts.pos, scale: opts.scale, role: opts.role || 'GLASS', mesh: 'box',
      mass: 25, tag: opts.tag, home: true, restitution: 0.1, friction: 0.5,
      breakThreshold: opts.breakThreshold || 5,
    });
    return this.addBody(b);
  }

  addDrawnDomino(pos, yaw, role = 'IVORY') {
    if (this.drawnCount >= MAX_DRAWN_DOMINOES) return null;
    this.drawnCount++;
    return this.makeDomino({ pos, yaw, role, drawn: true });
  }

  // ---------------- main step ----------------

  step(dt) {
    if (dt <= 0) return;
    this.time += dt;

    // remove dead bodies
    if (this.bodies.some((b) => b.removing)) {
      this.bodies = this.bodies.filter((b) => !b.removing);
    }

    this.updateLevers(dt);
    this.updateRebuild(dt);
    this.updateShockwaves(dt);
    this.updateScheduled();

    // integrate
    const g = this.gravity;
    for (const b of this.bodies) {
      if (b.removing || b.kinematic || b.noCollide || b.sleeping) continue;
      b.vel[1] -= g * dt;
      const ld = Math.exp(-0.12 * dt);
      const ad = Math.exp(-0.3 * dt);
      b.vel[0] *= ld; b.vel[1] *= ld; b.vel[2] *= ld;
      b.angVel[0] *= ad; b.angVel[1] *= ad; b.angVel[2] *= ad;
      b.pos[0] += b.vel[0] * dt;
      b.pos[1] += b.vel[1] * dt;
      b.pos[2] += b.vel[2] * dt;
      qIntegrate(b.quat, b.angVel, dt);
      if (b.constraint) this.pendulumConstraint(b);
      quatToMat3(b.quat, b.rotMat);
      b.updateInertia();
      b.updateAABB();
    }
    // levers & rebuild-animated bodies keep matrices fresh
    for (const b of this.bodies) {
      if (b.kinematic || b.noCollide) {
        quatToMat3(b.quat, b.rotMat);
        b.updateAABB();
      }
    }

    // collisions
    this.contactCount = 0;
    this.buildDynamicGrid();
    this.detectContacts();

    const invDt = 1 / dt;
    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      for (let ci = 0; ci < this.contactCount; ci++) {
        this.resolveContact(this.contacts[ci], dt, invDt);
      }
    }

    this.postStep(dt);
  }

  pendulumConstraint(b) {
    const c = b.constraint;
    const dx = b.pos[0] - c.anchor[0];
    const dy = b.pos[1] - c.anchor[1];
    const dz = b.pos[2] - c.anchor[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    if (len > c.length) {
      const s = c.length / len;
      b.pos[0] = c.anchor[0] + dx * s;
      b.pos[1] = c.anchor[1] + dy * s;
      b.pos[2] = c.anchor[2] + dz * s;
      const nx = dx / len, ny = dy / len, nz = dz / len;
      const radial = b.vel[0] * nx + b.vel[1] * ny + b.vel[2] * nz;
      if (radial > 0) {
        b.vel[0] -= nx * radial;
        b.vel[1] -= ny * radial;
        b.vel[2] -= nz * radial;
      }
    }
  }

  updateLevers(dt) {
    for (const b of this.bodies) {
      if (b.kind !== 'lever') continue;
      const k = 18, c = 7;
      const acc = k * (b.target - b.angle) - c * b.omega;
      b.omega += acc * dt;
      b.angle += b.omega * dt;
      const lim = b.maxAngle * 1.25;
      if (b.angle > lim) { b.angle = lim; b.omega = Math.min(b.omega, 0); }
      if (b.angle < -lim) { b.angle = -lim; b.omega = Math.max(b.omega, 0); }
      const q = qFromAxisAngle([0, 0, 0, 1], [0, 0, 1], b.angle);
      qMul(b.quat, b.baseQuat, q);
      qNormalize(b.quat, b.quat);
      qRotate(b.axisWorld, b.baseQuat, [0, 0, 1]);
      b.angVel[0] = b.axisWorld[0] * b.omega;
      b.angVel[1] = b.axisWorld[1] * b.omega;
      b.angVel[2] = b.axisWorld[2] * b.omega;
      quatToMat3(b.quat, b.rotMat);
      b.updateAABB();
    }
  }

  leverStrike(lever, j, px, py, pz) {
    if (lever.struck && Math.abs(lever.target) > 0.01) return;
    lever.struck = true;
    const sign = lever.strikeSign || 1;
    lever.target = sign * lever.maxAngle;
    if (lever.onStrike) lever.onStrike(this, lever, sign);
  }

  // ---------------- broadphase ----------------

  buildDynamicGrid() {
    this.dynGrid.clear();
    const bodies = this.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.removing || b.noCollide) continue;
      const ix0 = Math.floor(b.aabbMin[0] / DYN_CELL), ix1 = Math.floor(b.aabbMax[0] / DYN_CELL);
      const iz0 = Math.floor(b.aabbMin[2] / DYN_CELL), iz1 = Math.floor(b.aabbMax[2] / DYN_CELL);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const key = gridKey(ix, iz);
          let arr = this.dynGrid.get(key);
          if (!arr) { arr = []; this.dynGrid.set(key, arr); }
          arr.push(i);
        }
      }
    }
  }

  queryDynAABB(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    this.visitStamp++;
    const stamp = this.visitStamp;
    const ix0 = Math.floor(minX / DYN_CELL), ix1 = Math.floor(maxX / DYN_CELL);
    const iz0 = Math.floor(minZ / DYN_CELL), iz1 = Math.floor(maxZ / DYN_CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const arr = this.dynGrid.get(gridKey(ix, iz));
        if (!arr) continue;
        for (const idx of arr) {
          if (this.visited[idx] === stamp) continue;
          this.visited[idx] = stamp;
          out.push(idx);
        }
      }
    }
    return out;
  }

  // ---------------- contact generation ----------------

  getContact() {
    let c = this.contacts[this.contactCount];
    if (!c) {
      c = { a: null, b: null, px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, pen: 0, e: 0, mu: 0 };
      this.contacts[this.contactCount] = c;
    }
    this.contactCount++;
    return c;
  }

  addContact(a, b, px, py, pz, nx, ny, nz, pen) {
    if (pen < -MARGIN) return;
    // skip contacts between two infinite-mass bodies (static vs static,
    // static vs kinematic lever): zero effective mass would produce huge
    // impulses that could falsely trigger lever strikes or pillar breaks.
    if (a.invMass === 0 && b.invMass === 0) return;
    const c = this.getContact();
    c.a = a; c.b = b;
    c.px = px; c.py = py; c.pz = pz;
    c.nx = nx; c.ny = ny; c.nz = nz;
    c.pen = Math.max(pen, 0);
    c.e = (a.restitution + b.restitution) * 0.5;
    c.mu = (a.friction + b.friction) * 0.5;
  }

  // signed distance from point p to OBB; writes world normal & closest point
  signedDistOBB(px, py, pz, obb, outN, outC) {
    const R = obb.rotMat;
    const dx = px - obb.pos[0], dy = py - obb.pos[1], dz = pz - obb.pos[2];
    // local = R^T * d
    const lx = R[0] * dx + R[3] * dy + R[6] * dz;
    const ly = R[1] * dx + R[4] * dy + R[7] * dz;
    const lz = R[2] * dx + R[5] * dy + R[8] * dz;
    const hx = obb.half[0], hy = obb.half[1], hz = obb.half[2];
    const qx = clamp(lx, -hx, hx), qy = clamp(ly, -hy, hy), qz = clamp(lz, -hz, hz);
    const inside = (lx === qx && ly === qy && lz === qz);
    let nlx, nly, nlz, sd;
    if (inside) {
      const px_ = hx - Math.abs(lx), py_ = hy - Math.abs(ly), pz_ = hz - Math.abs(lz);
      let minPen = px_, axis = 0, sign = lx >= 0 ? 1 : -1;
      if (py_ < minPen) { minPen = py_; axis = 1; sign = ly >= 0 ? 1 : -1; }
      if (pz_ < minPen) { minPen = pz_; axis = 2; sign = lz >= 0 ? 1 : -1; }
      nlx = axis === 0 ? sign : 0; nly = axis === 1 ? sign : 0; nlz = axis === 2 ? sign : 0;
      sd = -minPen;
      // closest point on surface along normal
      outC[0] = obb.pos[0] + R[0] * (lx + nlx * minPen) + R[1] * (ly + nly * minPen) + R[2] * (lz + nlz * minPen);
      outC[1] = obb.pos[1] + R[3] * (lx + nlx * minPen) + R[4] * (ly + nly * minPen) + R[5] * (lz + nlz * minPen);
      outC[2] = obb.pos[2] + R[6] * (lx + nlx * minPen) + R[7] * (ly + nly * minPen) + R[8] * (lz + nlz * minPen);
    } else {
      const ddx = lx - qx, ddy = ly - qy, ddz = lz - qz;
      const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      if (dist < 1e-9) {
        nlx = 0; nly = 1; nlz = 0; sd = 0;
      } else {
        nlx = ddx / dist; nly = ddy / dist; nlz = ddz / dist;
        sd = dist;
      }
      outC[0] = obb.pos[0] + R[0] * qx + R[1] * qy + R[2] * qz;
      outC[1] = obb.pos[1] + R[3] * qx + R[4] * qy + R[5] * qz;
      outC[2] = obb.pos[2] + R[6] * qx + R[7] * qy + R[8] * qz;
    }
    // normal to world: R * n_local
    outN[0] = R[0] * nlx + R[1] * nly + R[2] * nlz;
    outN[1] = R[3] * nlx + R[4] * nly + R[5] * nlz;
    outN[2] = R[6] * nlx + R[7] * nly + R[8] * nlz;
    return sd;
  }

  signedDistCyl(px, py, pz, cyl, outN, outC) {
    const cx = cyl.pos[0], cy = cyl.pos[1], cz = cyl.pos[2];
    const R = cyl.radius, HH = cyl.halfHeight;
    const dx = px - cx, dz = pz - cz;
    const r = Math.sqrt(dx * dx + dz * dz);
    const dy = py - cy;
    const inside = r <= R && Math.abs(dy) <= HH;
    if (inside) {
      const penTop = HH - dy, penBottom = HH + dy, penRad = R - r;
      let minPen = penTop, nx = 0, ny = 1, nz = 0;
      if (penBottom < minPen) { minPen = penBottom; nx = 0; ny = -1; nz = 0; }
      if (penRad < minPen) {
        minPen = penRad;
        if (r > 1e-9) { nx = dx / r; ny = 0; nz = dz / r; } else { nx = 1; ny = 0; nz = 0; }
      }
      outN[0] = nx; outN[1] = ny; outN[2] = nz;
      outC[0] = px + nx * minPen; outC[1] = py + ny * minPen; outC[2] = pz + nz * minPen;
      return -minPen;
    }
    const qy = clamp(py, cy - HH, cy + HH);
    const rr = Math.min(r, R);
    let qx, qz;
    if (r > 1e-9) { qx = cx + dx / r * rr; qz = cz + dz / r * rr; } else { qx = cx; qz = cz; }
    const ddx = px - qx, ddy = py - qy, ddz = pz - qz;
    const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
    if (dist < 1e-9) { outN[0] = 0; outN[1] = 1; outN[2] = 0; return 0; }
    outN[0] = ddx / dist; outN[1] = ddy / dist; outN[2] = ddz / dist;
    outC[0] = qx; outC[1] = qy; outC[2] = qz;
    return dist;
  }

  detectContacts() {
    const bodies = this.bodies;
    const nrm = [0, 0, 0], cls = [0, 0, 0];
    const staticBuf = [];
    const dynBuf = [];
    const cornerLocal = [
      [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1],
    ];
    const faceLocal = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ];
    const wp = [0, 0, 0];

    for (let i = 0; i < bodies.length; i++) {
      const A = bodies[i];
      if (A.removing || A.noCollide || A.kinematic || A.sleeping) continue;

      // vs statics
      if (A.isSphere) {
        this.queryStaticsAABB(A.aabbMin[0], A.aabbMin[2], A.aabbMax[0], A.aabbMax[2], staticBuf);
        for (const w of staticBuf) {
          let sd;
          if (w.type === 'cyl') sd = this.signedDistCyl(A.pos[0], A.pos[1], A.pos[2], w, nrm, cls);
          else sd = this.signedDistOBB(A.pos[0], A.pos[1], A.pos[2], w, nrm, cls);
          if (sd < A.radius + MARGIN) {
            const pen = A.radius + MARGIN - sd;
            this.addContact(w, A, cls[0], cls[1], cls[2], nrm[0], nrm[1], nrm[2], pen);
          }
        }
      } else {
        const hx = A.half[0], hy = A.half[1], hz = A.half[2];
        for (let ci = 0; ci < 8; ci++) {
          const lc = cornerLocal[ci];
          A.pointWorld([lc[0] * hx, lc[1] * hy, lc[2] * hz], wp);
          this.queryStaticsPoint(wp[0], wp[2], staticBuf);
          for (const w of staticBuf) {
            let sd;
            if (w.type === 'cyl') sd = this.signedDistCyl(wp[0], wp[1], wp[2], w, nrm, cls);
            else sd = this.signedDistOBB(wp[0], wp[1], wp[2], w, nrm, cls);
            if (sd < MARGIN) {
              this.addContact(w, A, cls[0], cls[1], cls[2], nrm[0], nrm[1], nrm[2], MARGIN - sd);
            }
          }
        }
      }

      // vs dynamic neighbours
      this.queryDynAABB(A.aabbMin[0] - 0.2, A.aabbMin[2] - 0.2, A.aabbMax[0] + 0.2, A.aabbMax[2] + 0.2, dynBuf);
      for (const j of dynBuf) {
        if (j === i) continue;
        const B = bodies[j];
        if (B.removing || B.noCollide) continue;
        // each pair once: kinematic/sleeping bodies never initiate pairs themselves
        if (!(j > i || B.sleeping || B.kinematic)) continue;
        this.pairContacts(A, B, cornerLocal, faceLocal, nrm, cls, wp);
      }
    }
  }

  pairContacts(A, B, cornerLocal, faceLocal, nrm, cls, wp) {
    const aSphere = A.isSphere, bSphere = B.isSphere;
    const aBox = !aSphere, bBox = !bSphere;

    if (aSphere && bBox) this.sphereVsBox(A, B, nrm, cls);
    else if (aSphere && bSphere) this.sphereVsSphere(A, B, nrm);
    else if (aBox && bSphere) this.sphereVsBox(B, A, nrm, cls);
    else if (aBox && bBox) {
      this.pointsVsBox(A, B, cornerLocal, faceLocal, nrm, cls, wp);
      if (!B.sleeping) this.pointsVsBox(B, A, cornerLocal, faceLocal, nrm, cls, wp);
    }
  }

  pointsVsBox(A, B, cornerLocal, faceLocal, nrm, cls, wp) {
    const hx = A.half[0], hy = A.half[1], hz = A.half[2];
    for (let ci = 0; ci < 8; ci++) {
      const lc = cornerLocal[ci];
      A.pointWorld([lc[0] * hx, lc[1] * hy, lc[2] * hz], wp);
      const sd = this.signedDistOBB(wp[0], wp[1], wp[2], B, nrm, cls);
      if (sd < MARGIN) {
        this.addContact(B, A, cls[0], cls[1], cls[2], nrm[0], nrm[1], nrm[2], MARGIN - sd);
      }
    }
    for (let fi = 0; fi < 6; fi++) {
      const lf = faceLocal[fi];
      A.pointWorld([lf[0] * hx, lf[1] * hy, lf[2] * hz], wp);
      const sd = this.signedDistOBB(wp[0], wp[1], wp[2], B, nrm, cls);
      if (sd < MARGIN) {
        this.addContact(B, A, cls[0], cls[1], cls[2], nrm[0], nrm[1], nrm[2], MARGIN - sd);
      }
    }
  }

  sphereVsBox(S, B, nrm, cls) {
    const sd = this.signedDistOBB(S.pos[0], S.pos[1], S.pos[2], B, nrm, cls);
    if (sd < S.radius + MARGIN) {
      const pen = S.radius + MARGIN - sd;
      this.addContact(B, S, cls[0], cls[1], cls[2], nrm[0], nrm[1], nrm[2], pen);
    }
  }

  sphereVsSphere(A, B, nrm) {
    const dx = B.pos[0] - A.pos[0], dy = B.pos[1] - A.pos[1], dz = B.pos[2] - A.pos[2];
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const pen = A.radius + B.radius + MARGIN - dist;
    if (pen > 0) {
      nrm[0] = dx / dist; nrm[1] = dy / dist; nrm[2] = dz / dist;
      const px = A.pos[0] + nrm[0] * A.radius;
      const py = A.pos[1] + nrm[1] * A.radius;
      const pz = A.pos[2] + nrm[2] * A.radius;
      this.addContact(A, B, px, py, pz, nrm[0], nrm[1], nrm[2], pen);
    }
  }

  // ---------------- solver ----------------

  resolveContact(c, dt, invDt) {
    const a = c.a, b = c.b;
    const nx = c.nx, ny = c.ny, nz = c.nz;
    const rAx = c.px - a.pos[0], rAy = c.py - a.pos[1], rAz = c.pz - a.pos[2];
    const rBx = c.px - b.pos[0], rBy = c.py - b.pos[1], rBz = c.pz - b.pos[2];

    // relative velocity at contact: vB + wB x rB - vA - wA x rA
    const vAx = a.vel[0] + a.angVel[1] * rAz - a.angVel[2] * rAy;
    const vAy = a.vel[1] + a.angVel[2] * rAx - a.angVel[0] * rAz;
    const vAz = a.vel[2] + a.angVel[0] * rAy - a.angVel[1] * rAx;
    const vBx = b.vel[0] + b.angVel[1] * rBz - b.angVel[2] * rBy;
    const vBy = b.vel[1] + b.angVel[2] * rBx - b.angVel[0] * rBz;
    const vBz = b.vel[2] + b.angVel[0] * rBy - b.angVel[1] * rBx;
    let rvx = vBx - vAx, rvy = vBy - vAy, rvz = vBz - vAz;
    const vn = rvx * nx + rvy * ny + rvz * nz;

    // effective mass along normal
    let k = a.invMass + b.invMass;
    // A: t = (rA x n); t = invIA * t; t = t x rA; k += t . n
    let tx = rAy * nz - rAz * ny, ty = rAz * nx - rAx * nz, tz = rAx * ny - rAy * nx;
    let ux = a.invIWorld[0] * tx + a.invIWorld[1] * ty + a.invIWorld[2] * tz;
    let uy = a.invIWorld[3] * tx + a.invIWorld[4] * ty + a.invIWorld[5] * tz;
    let uz = a.invIWorld[6] * tx + a.invIWorld[7] * ty + a.invIWorld[8] * tz;
    k += (uy * rAz - uz * rAy) * nx + (uz * rAx - ux * rAz) * ny + (ux * rAy - uy * rAx) * nz;
    tx = rBy * nz - rBz * ny; ty = rBz * nx - rBx * nz; tz = rBx * ny - rBy * nx;
    ux = b.invIWorld[0] * tx + b.invIWorld[1] * ty + b.invIWorld[2] * tz;
    uy = b.invIWorld[3] * tx + b.invIWorld[4] * ty + b.invIWorld[5] * tz;
    uz = b.invIWorld[6] * tx + b.invIWorld[7] * ty + b.invIWorld[8] * tz;
    k += (uy * rBz - uz * rBy) * nx + (uz * rBx - ux * rBz) * ny + (ux * rBy - uy * rBx) * nz;
    if (k < 1e-9) k = 1e-9;

    const bias = BIAS * invDt * Math.max(c.pen - SLOP, 0);
    let j = (-(1 + c.e) * vn + bias) / k;
    if (j < 0) j = 0;

    // apply normal impulse
    const jx = nx * j, jy = ny * j, jz = nz * j;
    b.vel[0] += jx * b.invMass; b.vel[1] += jy * b.invMass; b.vel[2] += jz * b.invMass;
    a.vel[0] -= jx * a.invMass; a.vel[1] -= jy * a.invMass; a.vel[2] -= jz * a.invMass;
    // angular: w += invI * (r x J)
    let cx = rBy * jz - rBz * jy, cy = rBz * jx - rBx * jz, cz = rBx * jy - rBy * jx;
    b.angVel[0] += b.invIWorld[0] * cx + b.invIWorld[1] * cy + b.invIWorld[2] * cz;
    b.angVel[1] += b.invIWorld[3] * cx + b.invIWorld[4] * cy + b.invIWorld[5] * cz;
    b.angVel[2] += b.invIWorld[6] * cx + b.invIWorld[7] * cy + b.invIWorld[8] * cz;
    cx = rAy * jz - rAz * jy; cy = rAz * jx - rAx * jz; cz = rAx * jy - rAy * jx;
    a.angVel[0] -= a.invIWorld[0] * cx + a.invIWorld[1] * cy + a.invIWorld[2] * cz;
    a.angVel[1] -= a.invIWorld[3] * cx + a.invIWorld[4] * cy + a.invIWorld[5] * cz;
    a.angVel[2] -= a.invIWorld[6] * cx + a.invIWorld[7] * cy + a.invIWorld[8] * cz;

    // friction
    const vAx2 = a.vel[0] + a.angVel[1] * rAz - a.angVel[2] * rAy;
    const vAy2 = a.vel[1] + a.angVel[2] * rAx - a.angVel[0] * rAz;
    const vAz2 = a.vel[2] + a.angVel[0] * rAy - a.angVel[1] * rAx;
    const vBx2 = b.vel[0] + b.angVel[1] * rBz - b.angVel[2] * rBy;
    const vBy2 = b.vel[1] + b.angVel[2] * rBx - b.angVel[0] * rBz;
    const vBz2 = b.vel[2] + b.angVel[0] * rBy - b.angVel[1] * rBx;
    rvx = vBx2 - vAx2; rvy = vBy2 - vAy2; rvz = vBz2 - vAz2;
    const vn2 = rvx * nx + rvy * ny + rvz * nz;
    let tvx = rvx - vn2 * nx, tvy = rvy - vn2 * ny, tvz = rvz - vn2 * nz;
    const tl = Math.sqrt(tvx * tvx + tvy * tvy + tvz * tvz);
    if (tl > 1e-5 && j > 0) {
      const tx2 = tvx / tl, ty2 = tvy / tl, tz2 = tvz / tl;
      let kt = a.invMass + b.invMass;
      let tx = rAy * tz2 - rAz * ty2, ty = rAz * tx2 - rAx * tz2, tz = rAx * ty2 - rAy * tx2;
      let ux = a.invIWorld[0] * tx + a.invIWorld[1] * ty + a.invIWorld[2] * tz;
      let uy = a.invIWorld[3] * tx + a.invIWorld[4] * ty + a.invIWorld[5] * tz;
      let uz = a.invIWorld[6] * tx + a.invIWorld[7] * ty + a.invIWorld[8] * tz;
      kt += (uy * rAz - uz * rAy) * tx2 + (uz * rAx - ux * rAz) * ty2 + (ux * rAy - uy * rAx) * tz2;
      tx = rBy * tz2 - rBz * ty2; ty = rBz * tx2 - rBx * tz2; tz = rBx * ty2 - rBy * tx2;
      ux = b.invIWorld[0] * tx + b.invIWorld[1] * ty + b.invIWorld[2] * tz;
      uy = b.invIWorld[3] * tx + b.invIWorld[4] * ty + b.invIWorld[5] * tz;
      uz = b.invIWorld[6] * tx + b.invIWorld[7] * ty + b.invIWorld[8] * tz;
      kt += (uy * rBz - uz * rBy) * tx2 + (uz * rBx - ux * rBz) * ty2 + (ux * rBy - uy * rBx) * tz2;
      if (kt < 1e-9) kt = 1e-9;
      let jt = -(rvx * tx2 + rvy * ty2 + rvz * tz2) / kt;
      const maxFr = c.mu * j;
      jt = clamp(jt, -maxFr, maxFr);
      const jtx = tx2 * jt, jty = ty2 * jt, jtz = tz2 * jt;
      b.vel[0] += jtx * b.invMass; b.vel[1] += jty * b.invMass; b.vel[2] += jtz * b.invMass;
      a.vel[0] -= jtx * a.invMass; a.vel[1] -= jty * a.invMass; a.vel[2] -= jtz * a.invMass;
      cx = rBy * jtz - rBz * jty; cy = rBz * jtx - rBx * jtz; cz = rBx * jty - rBy * jtx;
      b.angVel[0] += b.invIWorld[0] * cx + b.invIWorld[1] * cy + b.invIWorld[2] * cz;
      b.angVel[1] += b.invIWorld[3] * cx + b.invIWorld[4] * cy + b.invIWorld[5] * cz;
      b.angVel[2] += b.invIWorld[6] * cx + b.invIWorld[7] * cy + b.invIWorld[8] * cz;
      cx = rAy * jtz - rAz * jty; cy = rAz * jtx - rAx * jtz; cz = rAx * jty - rAy * jtx;
      a.angVel[0] -= a.invIWorld[0] * cx + a.invIWorld[1] * cy + a.invIWorld[2] * cz;
      a.angVel[1] -= a.invIWorld[3] * cx + a.invIWorld[4] * cy + a.invIWorld[5] * cz;
      a.angVel[2] -= a.invIWorld[6] * cx + a.invIWorld[7] * cy + a.invIWorld[8] * cz;
    }

    // wake & events
    const impact = j;
    if (impact > 0.35 && vn < -0.3) { a.wake(); b.wake(); }
    else if (impact > 1.2) { a.wake(); b.wake(); }

    // Only genuine impacts (approaching fast) count toward breakage/strikes;
    // resting contacts have vn ~ 0 and must not accumulate.
    const genuine = vn < -0.4;
    if (b.kind === 'pillar' && genuine) {
      b.impactAccum += impact;
      if (b.impactAccum > b.breakThreshold) this.breakPillar(b);
    }
    if (a.kind === 'pillar' && genuine) {
      a.impactAccum += impact;
      if (a.impactAccum > a.breakThreshold) this.breakPillar(a);
    }
    if (a.kind === 'lever' && genuine && impact > a.strikeThreshold) {
      // impulse on a is -J, so torque on a is -(rA x J)
      const rx = c.px - a.pos[0], ry = c.py - a.pos[1], rz = c.pz - a.pos[2];
      const txx = ry * jz - rz * jy, tyy = rz * jx - rx * jz, tzz = rx * jy - ry * jx;
      const dot = -(txx * a.axisWorld[0] + tyy * a.axisWorld[1] + tzz * a.axisWorld[2]);
      a.strikeSign = dot >= 0 ? 1 : -1;
      this.leverStrike(a, impact, c.px, c.py, c.pz);
    }
    if (b.kind === 'lever' && genuine && impact > b.strikeThreshold) {
      // impulse on b is +J, so torque on b is rB x J
      const rx = c.px - b.pos[0], ry = c.py - b.pos[1], rz = c.pz - b.pos[2];
      const txx = ry * jz - rz * jy, tyy = rz * jx - rx * jz, tzz = rx * jy - ry * jx;
      const dot = txx * b.axisWorld[0] + tyy * b.axisWorld[1] + tzz * b.axisWorld[2];
      b.strikeSign = dot >= 0 ? 1 : -1;
      this.leverStrike(b, impact, c.px, c.py, c.pz);
    }
    if ((a.isSphere || b.isSphere) && impact > 1.5 && vn < -0.5) {
      const s = a.isSphere ? a : b;
      this.emit({ type: 'impact', pos: [c.px, c.py, c.pz], strength: Math.min(impact, 12), bodyId: s.id });
    }
  }

  breakPillar(p) {
    if (p.removing) return;
    this.emit({ type: 'shatter', pos: p.pos.slice(), bodyId: p.id });
    const n = 16;
    for (let i = 0; i < n; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const dx = Math.sin(phi) * Math.cos(theta);
      const dy = Math.abs(Math.cos(phi)) * 0.8 + 0.2;
      const dz = Math.sin(phi) * Math.sin(theta);
      const sp = 2 + Math.random() * 3.5;
      const pos = [
        p.pos[0] + dx * 0.25, p.pos[1] + (Math.random() - 0.3) * p.scale[1] * 0.5, p.pos[2] + dz * 0.25,
      ];
      this.makeShard(pos, [dx * sp, dy * sp, dz * sp], 0.1 + Math.random() * 0.14, 'GLASS');
    }
    this.removeBody(p);
  }

  // ---------------- post step ----------------

  postStep(dt) {
    const up = [0, 0, 0];
    for (const b of this.bodies) {
      if (b.removing || b.noCollide) continue;
      // sleep
      if (!b.kinematic && !b.sleeping) {
        const sp = Math.abs(b.vel[0]) + Math.abs(b.vel[1]) + Math.abs(b.vel[2]);
        const asp = Math.abs(b.angVel[0]) + Math.abs(b.angVel[1]) + Math.abs(b.angVel[2]);
        if (sp < 0.07 && asp < 0.07) b.sleepTimer += dt; else b.sleepTimer = 0;
        if (b.sleepTimer > 0.6) {
          b.sleeping = true;
          b.vel[0] = b.vel[1] = b.vel[2] = 0;
          b.angVel[0] = b.angVel[1] = b.angVel[2] = 0;
        }
      }
      // pillar impulse decay
      if (b.kind === 'pillar') b.impactAccum *= Math.exp(-2.5 * dt);
      // fall detection
      if ((b.kind === 'domino' || b.kind === 'pillar') && !b.fallen) {
        qRotate(up, b.quat, [0, 1, 0]);
        const tilt = Math.acos(clamp(up[1], -1, 1));
        if (tilt > 0.75) {
          b.fallen = true;
          b.fallIndex = this.fallCounter++;
          b.fallTime = this.time;
          const sp = v3len(b.vel);
          this.emit({ type: 'fall', pos: [b.pos[0], b.pos[1], b.pos[2]], bodyId: b.id, speed: sp });
          this.recentFalls.push({ pos: [b.pos[0], b.pos[1], b.pos[2]], time: this.time });
          // trigger links
          for (const l of this.links) {
            if (l.from === b) {
              this.scheduled.push({ time: this.time + l.delay, body: l.to, impulse: l.impulse.slice() });
            }
          }
        }
      }
    }
    // prune recent falls
    if (this.recentFalls.length > 400) this.recentFalls.splice(0, this.recentFalls.length - 400);
    while (this.recentFalls.length && this.time - this.recentFalls[0].time > 2.5) this.recentFalls.shift();
  }

  // ---------------- actions ----------------

  applyImpulse(body, J, point) {
    if (!body || body.removing || body.kinematic) return;
    body.wake();
    const p = point || body.pos;
    const rx = p[0] - body.pos[0], ry = p[1] - body.pos[1], rz = p[2] - body.pos[2];
    body.vel[0] += J[0] * body.invMass;
    body.vel[1] += J[1] * body.invMass;
    body.vel[2] += J[2] * body.invMass;
    const cx = ry * J[2] - rz * J[1];
    const cy = rz * J[0] - rx * J[2];
    const cz = rx * J[1] - ry * J[0];
    body.angVel[0] += body.invIWorld[0] * cx + body.invIWorld[1] * cy + body.invIWorld[2] * cz;
    body.angVel[1] += body.invIWorld[3] * cx + body.invIWorld[4] * cy + body.invIWorld[5] * cz;
    body.angVel[2] += body.invIWorld[6] * cx + body.invIWorld[7] * cy + body.invIWorld[8] * cz;
  }

  nudgeBody(body, dir, strength) {
    if (!body) return;
    const top = body.topPoint([0, 0, 0]);
    const J = [dir[0] * strength, strength * 0.25, dir[2] * strength];
    this.applyImpulse(body, J, top);
  }

  launchSphere(origin, target, speed = 24, role = 'STEEL') {
    const vel = ballisticVelocity(origin, target, speed, this.gravity, [0, 0, 0]);
    const b = this.makeSphere({ pos: origin.slice(), radius: 0.22, mass: 4, role, vel, home: false });
    this.emit({ type: 'launch', pos: origin.slice(), bodyId: b.id });
    return b;
  }

  triggerShockwave(center) {
    this.shockwaves.push({ center: center.slice(), r: 0, maxR: 26, speed: 22, hit: new Set() });
    this.emit({ type: 'shock', pos: center.slice() });
  }

  updateShockwaves(dt) {
    for (let wi = this.shockwaves.length - 1; wi >= 0; wi--) {
      const w = this.shockwaves[wi];
      w.r += w.speed * dt;
      for (const b of this.bodies) {
        if (b.removing || b.noCollide || b.kinematic || w.hit.has(b.id)) continue;
        const dx = b.pos[0] - w.center[0], dy = b.pos[1] - w.center[1], dz = b.pos[2] - w.center[2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (Math.abs(d - w.r) < 1.5) {
          w.hit.add(b.id);
          const falloff = Math.max(0, 1 - w.r / w.maxR);
          const strength = (2.5 + 9 * falloff) * b.mass;
          const J = [
            dx / d * strength, (dy / d * 0.4 + 0.55) * strength, dz / d * strength,
          ];
          const p = [b.pos[0] + (Math.random() - 0.5) * 0.2, b.pos[1] + 0.1, b.pos[2] + (Math.random() - 0.5) * 0.2];
          this.applyImpulse(b, J, p);
        }
      }
      if (w.r > w.maxR) this.shockwaves.splice(wi, 1);
    }
  }

  updateScheduled() {
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      const s = this.scheduled[i];
      if (this.time >= s.time) {
        const b = s.body;
        if (b && !b.removing) {
          // spheres get center impulses (a top impulse would induce backspin
          // and roll them opposite to the intended direction)
          const point = b.isSphere ? b.pos : b.topPoint([0, 0, 0]);
          this.applyImpulse(b, s.impulse, point);
        }
        this.scheduled.splice(i, 1);
      }
    }
  }

  startRebuild() {
    if (this.rebuild) return;
    const items = [];
    for (const b of this.bodies) {
      if (b.removing) continue;
      if (b.kind === 'lever') {
        items.push({ body: b, type: 'lever', fromAngle: b.angle, delay: 0, dur: 0.9 });
      } else if (b.home) {
        const d = v3dist(b.home.pos, this.center);
        const rev = b.fallen ? (this.fallCounter - b.fallIndex) * 0.012 : 0;
        items.push({
          body: b, type: 'body',
          fromPos: b.pos.slice(), fromQuat: b.quat.slice(),
          delay: d * 0.045 + rev, dur: 1.1,
        });
      } else {
        items.push({ body: b, type: 'vanish', delay: 0, dur: 0.55 });
      }
      b.noCollide = true;
      b.sleeping = false;
      b.vel[0] = b.vel[1] = b.vel[2] = 0;
      b.angVel[0] = b.angVel[1] = b.angVel[2] = 0;
    }
    this.rebuild = { t: 0, items };
    this.emit({ type: 'rebuildStart' });
  }

  updateRebuild(dt) {
    if (!this.rebuild) return;
    const R = this.rebuild;
    R.t += dt;
    let allDone = true;
    const pos = [0, 0, 0], quat = [0, 0, 0, 1];
    for (const it of R.items) {
      const b = it.body;
      if (b.removing) continue;
      const local = clamp((R.t - it.delay) / it.dur, 0, 1);
      if (local < 1) allDone = false;
      const e = smoothstep(0, 1, local);
      if (it.type === 'body') {
        v3lerp(pos, it.fromPos, b.home.pos, e);
        pos[1] += Math.sin(Math.PI * e) * 1.4;
        b.pos[0] = pos[0]; b.pos[1] = pos[1]; b.pos[2] = pos[2];
        qSlerp(quat, it.fromQuat, b.home.quat, e);
        b.quat[0] = quat[0]; b.quat[1] = quat[1]; b.quat[2] = quat[2]; b.quat[3] = quat[3];
        if (local >= 1) {
          b.pos[0] = b.home.pos[0]; b.pos[1] = b.home.pos[1]; b.pos[2] = b.home.pos[2];
          qCopy(b.quat, b.home.quat);
          b.fallen = false;
          b.sleeping = true;
          b.sleepTimer = 1;
        }
      } else if (it.type === 'vanish') {
        const s = Math.max(0.0001, 1 - e);
        b.scale[0] = b.scale[0] * (1 - dt * 3);
        b.scale[1] = b.scale[0]; b.scale[2] = b.scale[0];
        if (local >= 1 || s <= 0.001) this.removeBody(b);
      } else if (it.type === 'lever') {
        b.angle = lerp(it.fromAngle, 0, e);
        b.omega = 0;
        b.target = 0;
        b.struck = false;
        const q = qFromAxisAngle([0, 0, 0, 1], [0, 0, 1], b.angle);
        qMul(b.quat, b.baseQuat, q);
      }
      quatToMat3(b.quat, b.rotMat);
      b.updateAABB();
    }
    if (allDone) {
      this.rebuild = null;
      this.bodies = this.bodies.filter((b) => !b.removing);
      for (const b of this.bodies) b.noCollide = false;
      this.emit({ type: 'rebuildDone' });
    }
  }

  getWaveFront(out) {
    if (!this.recentFalls.length) return null;
    out[0] = 0; out[1] = 0; out[2] = 0;
    for (const f of this.recentFalls) {
      out[0] += f.pos[0]; out[1] += f.pos[1]; out[2] += f.pos[2];
    }
    const n = this.recentFalls.length;
    out[0] /= n; out[1] /= n; out[2] /= n;
    return out;
  }

  // ---------------- queries ----------------

  sampleGround(x, z) {
    let best = 0;
    const buf = [];
    this.queryStaticsPoint(x, z, buf);
    for (const w of buf) {
      if (w.type === 'cyl') {
        const dx = x - w.pos[0], dz = z - w.pos[2];
        if (dx * dx + dz * dz <= w.radius * w.radius) {
          const top = w.pos[1] + w.halfHeight;
          if (top > best) best = top;
        }
      } else {
        // check XZ footprint in collider-local space (approximate top, ignores tilt)
        const R = w.rotMat;
        const dx = x - w.pos[0], dz = z - w.pos[2];
        const lx = R[0] * dx + R[6] * dz;
        const lz = R[2] * dx + R[8] * dz;
        if (Math.abs(lx) <= w.half[0] && Math.abs(lz) <= w.half[2]) {
          const top = w.pos[1] + w.half[1];
          if (top > best && top < 40) best = top;
        }
      }
    }
    return best;
  }

  raycastGround(origin, dir, maxDist = 120) {
    let t = 0.3;
    let prevT = t, prevAbove = true;
    const p = [0, 0, 0];
    while (t < maxDist) {
      p[0] = origin[0] + dir[0] * t;
      p[1] = origin[1] + dir[1] * t;
      p[2] = origin[2] + dir[2] * t;
      const g = this.sampleGround(p[0], p[2]);
      const above = p[1] > g + 0.02;
      if (!above && prevAbove) {
        // bisect between prevT and t
        let lo = prevT, hi = t;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) * 0.5;
          p[0] = origin[0] + dir[0] * mid;
          p[1] = origin[1] + dir[1] * mid;
          p[2] = origin[2] + dir[2] * mid;
          const gm = this.sampleGround(p[0], p[2]);
          if (p[1] > gm + 0.02) lo = mid; else hi = mid;
        }
        p[0] = origin[0] + dir[0] * hi;
        p[1] = origin[1] + dir[1] * hi;
        p[2] = origin[2] + dir[2] * hi;
        return { point: p.slice(), dist: hi };
      }
      prevAbove = above;
      prevT = t;
      t += 0.18;
    }
    return null;
  }

  raycastBodies(origin, dir, maxDist = 200) {
    let best = null;
    const o = [0, 0, 0], d = [0, 0, 0];
    for (const b of this.bodies) {
      if (b.removing || b.noCollide) continue;
      if (b.isSphere) {
        // ray-sphere
        const ox = origin[0] - b.pos[0], oy = origin[1] - b.pos[1], oz = origin[2] - b.pos[2];
        const bq = ox * dir[0] + oy * dir[1] + oz * dir[2];
        const cq = ox * ox + oy * oy + oz * oz - b.radius * b.radius;
        const disc = bq * bq - cq;
        if (disc < 0) continue;
        const t = -bq - Math.sqrt(disc);
        if (t > 0 && t < maxDist && (!best || t < best.dist)) {
          best = { body: b, dist: t, point: [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t] };
        }
      } else {
        // ray vs OBB (slab test in local space)
        const R = b.rotMat;
        const dx = origin[0] - b.pos[0], dy = origin[1] - b.pos[1], dz = origin[2] - b.pos[2];
        o[0] = R[0] * dx + R[3] * dy + R[6] * dz;
        o[1] = R[1] * dx + R[4] * dy + R[7] * dz;
        o[2] = R[2] * dx + R[5] * dy + R[8] * dz;
        d[0] = R[0] * dir[0] + R[3] * dir[1] + R[6] * dir[2];
        d[1] = R[1] * dir[0] + R[4] * dir[1] + R[7] * dir[2];
        d[2] = R[2] * dir[0] + R[5] * dir[1] + R[8] * dir[2];
        let tmin = 0, tmax = maxDist;
        let hit = true;
        for (let axis = 0; axis < 3; axis++) {
          const h = b.half[axis];
          if (Math.abs(d[axis]) < 1e-9) {
            if (o[axis] < -h || o[axis] > h) { hit = false; break; }
          } else {
            let t1 = (-h - o[axis]) / d[axis];
            let t2 = (h - o[axis]) / d[axis];
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) { hit = false; break; }
          }
        }
        if (hit && tmin > 0 && (!best || tmin < best.dist)) {
          best = { body: b, dist: tmin, point: [origin[0] + dir[0] * tmin, origin[1] + dir[1] * tmin, origin[2] + dir[2] * tmin] };
        }
      }
    }
    return best;
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }
}
