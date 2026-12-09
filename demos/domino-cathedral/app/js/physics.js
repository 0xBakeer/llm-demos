// physics.js — continuous 3D rigid-body engine written from scratch for
// DOMINO CATHEDRAL. Point-sampled rigid bodies (boxes/spheres/hinges) with a
// sequential-impulse solver, spatial hashing, sleeping, restitution, friction,
// torque transfer and 1-DOF hinge dynamics (seesaws, pendulums).
//
// Pure JS — no DOM/WebGL — so it can be headless-tested in Node.

import { V3, Q4, clamp } from './math.js';

let BODY_ID = 1;

const MARGIN = 0.02;
const SLOP = 0.004;
const BETA = 0.22;
const REST_THRESHOLD = 0.9;
// Cap on the Baumgarte penetration-correction velocity (m/s). Without this
// cap, deep overlaps (tunnelling, shockwaves, stacked contacts) produce
// enormous separation impulses that pop dominoes off their slabs and break
// the toppling wave; capping keeps recovery smooth and the cascade flowing.
const MAX_POS_CORR = 1.5;

function defaultSamples(hx, hy, hz, mode) {
  const s = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    s.push(new V3(sx * hx, sy * hy, sz * hz));
  }
  if (mode === 'full') {
    s.push(new V3(0, -hy, hz), new V3(0, -hy, -hz), new V3(hx, -hy, 0), new V3(-hx, -hy, 0));
    s.push(new V3(0, hy, 0), new V3(0, -hy, 0));
  }
  return s;
}

export class Body {
  constructor(kind, opts) {
    this.id = BODY_ID++;
    this.kind = kind; // 'box' | 'sphere' | 'hinge'
    this.pos = opts.pos.clone();
    this.baseQuat = opts.quat ? opts.quat.clone() : new Q4();
    this.quat = this.baseQuat.clone();
    this.vel = new V3();
    this.angVel = new V3();
    this.mass = opts.mass !== undefined ? opts.mass : 1;
    this.invMass = 1 / this.mass;
    this.hx = opts.hx !== undefined ? opts.hx : 0.25;
    this.hy = opts.hy !== undefined ? opts.hy : 0.5;
    this.hz = opts.hz !== undefined ? opts.hz : 0.1;
    this.r = opts.r !== undefined ? opts.r : 0.3;
    this.boundRadius = opts.boundRadius !== undefined ? opts.boundRadius
      : (kind === 'sphere' ? this.r : Math.sqrt(this.hx * this.hx + this.hy * this.hy + this.hz * this.hz));

    if (kind === 'sphere') {
      const I = 0.4 * this.mass * this.r * this.r;
      this.invI = new V3(1 / I, 1 / I, 1 / I);
    } else {
      const m = this.mass;
      const W = 2 * this.hx, H = 2 * this.hy, D = 2 * this.hz;
      this.invI = new V3(
        12 / (m * (H * H + D * D)),
        12 / (m * (W * W + D * D)),
        12 / (m * (W * W + H * H))
      );
    }

    this.material = opts.material !== undefined ? opts.material : 0;
    this.tag = opts.tag || '';
    this.scale = opts.scale ? opts.scale.clone() : new V3(1, 1, 1);
    this.sleeping = !!opts.sleeping;
    this.stillTime = 0;
    this.dead = false;
    this.samples = opts.samples || defaultSamples(this.hx, this.hy, this.hz, opts.sampleMode || 'full');
    this.home = null;      // {pos, quat} — set by scenes for Reverse Rebuild
    this.fallen = false;
    this.wasFallen = false;
    this.isDomino = !!opts.isDomino;
    this.pathTan = opts.pathTan ? opts.pathTan.clone() : null;
    this._qstamp = 0;

    if (kind === 'hinge') {
      this.pivot = opts.pivot.clone();
      this.axis = opts.axis.clone().normalize();
      this.angle = opts.angle || 0;
      this.hingeOmega = opts.hingeOmega || 0;
      this.inertia = opts.inertia !== undefined ? opts.inertia : 1;
      this.comLocal = opts.comLocal ? opts.comLocal.clone() : new V3();
      this.angleMin = opts.angleMin !== undefined ? opts.angleMin : -Infinity;
      this.angleMax = opts.angleMax !== undefined ? opts.angleMax : Infinity;
      this.hingeDamping = opts.hingeDamping !== undefined ? opts.hingeDamping : 0.12;
      this.spring = opts.spring || null;   // {trigger, torque, release}
      this.idleSway = opts.idleSway || null; // {amp, freq}
      this.restitution = opts.restitution !== undefined ? opts.restitution : 0.25;
    }
  }

  wake() { this.sleeping = false; this.stillTime = 0; }

  velocityAt(px, py, pz, out) {
    if (this.kind === 'hinge') {
      const rx = px - this.pivot.x, ry = py - this.pivot.y, rz = pz - this.pivot.z;
      const ax = this.axis.x, ay = this.axis.y, az = this.axis.z;
      out.set(
        this.hingeOmega * (ay * rz - az * ry),
        this.hingeOmega * (az * rx - ax * rz),
        this.hingeOmega * (ax * ry - ay * rx)
      );
      return out;
    }
    const rx = px - this.pos.x, ry = py - this.pos.y, rz = pz - this.pos.z;
    const wx = this.angVel.x, wy = this.angVel.y, wz = this.angVel.z;
    out.set(
      this.vel.x + (wy * rz - wz * ry),
      this.vel.y + (wz * rx - wx * rz),
      this.vel.z + (wx * ry - wy * rx)
    );
    return out;
  }

  // inverse effective mass along direction d at world point p
  invMassAt(dx, dy, dz, px, py, pz) {
    if (this.kind === 'hinge') {
      const rx = px - this.pivot.x, ry = py - this.pivot.y, rz = pz - this.pivot.z;
      const cx = ry * dz - rz * dy;
      const cy = rz * dx - rx * dz;
      const cz = rx * dy - ry * dx;
      const t = (cx * this.axis.x + cy * this.axis.y + cz * this.axis.z) / this.inertia;
      return t * t * this.inertia; // ((r×d)·axis)² / I
    }
    const rx = px - this.pos.x, ry = py - this.pos.y, rz = pz - this.pos.z;
    const tx = ry * dz - rz * dy;
    const ty = rz * dx - rx * dz;
    const tz = rx * dy - ry * dx;
    if (this.kind === 'sphere') {
      const r2 = rx * rx + ry * ry + rz * rz;
      const dn = rx * dx + ry * dy + rz * dz;
      return this.invMass + this.invI.x * (r2 - dn * dn);
    }
    // box: t2 = R · (invI · (R⁻¹ · (r×d)));  K = invMass + (t2 × r) · d
    const q = this.quat;
    const qx = -q.x, qy = -q.y, qz = -q.z, qw = q.w;
    let t1x = 2 * (qy * tz - qz * ty);
    let t1y = 2 * (qz * tx - qx * tz);
    let t1z = 2 * (qx * ty - qy * tx);
    let lx = tx + qw * t1x + (qy * t1z - qz * t1y);
    let ly = ty + qw * t1y + (qz * t1x - qx * t1z);
    let lz = tz + qw * t1z + (qx * t1y - qy * t1x);
    lx *= this.invI.x; ly *= this.invI.y; lz *= this.invI.z;
    const ax = q.x, ay = q.y, az = q.z, aw = q.w;
    t1x = 2 * (ay * lz - az * ly);
    t1y = 2 * (az * lx - ax * lz);
    t1z = 2 * (ax * ly - ay * lx);
    const wx = aw * t1x + (ay * t1z - az * t1y);
    const wy = aw * t1y + (az * t1x - ax * t1z);
    const wz = aw * t1z + (ax * t1y - ay * t1x);
    const cx = wy * rz - wz * ry;
    const cy = wz * rx - wx * rz;
    const cz = wx * ry - wy * rx;
    return this.invMass + (dx * cx + dy * cy + dz * cz);
  }

  applyImpulse(jx, jy, jz, px, py, pz) {
    if (this.kind === 'hinge') {
      const rx = px - this.pivot.x, ry = py - this.pivot.y, rz = pz - this.pivot.z;
      const cx = ry * jz - rz * jy;
      const cy = rz * jx - rx * jz;
      const cz = rx * jy - ry * jx;
      this.hingeOmega += (cx * this.axis.x + cy * this.axis.y + cz * this.axis.z) / this.inertia;
      return;
    }
    this.vel.x += jx * this.invMass;
    this.vel.y += jy * this.invMass;
    this.vel.z += jz * this.invMass;
    const rx = px - this.pos.x, ry = py - this.pos.y, rz = pz - this.pos.z;
    const tx = ry * jz - rz * jy;
    const ty = rz * jx - rx * jz;
    const tz = rx * jy - ry * jx;
    if (this.kind === 'sphere') {
      this.angVel.x += tx * this.invI.x;
      this.angVel.y += ty * this.invI.x;
      this.angVel.z += tz * this.invI.x;
      return;
    }
    const q = this.quat;
    const qx = -q.x, qy = -q.y, qz = -q.z, qw = q.w;
    let t1x = 2 * (qy * tz - qz * ty);
    let t1y = 2 * (qz * tx - qx * tz);
    let t1z = 2 * (qx * ty - qy * tx);
    let lx = tx + qw * t1x + (qy * t1z - qz * t1y);
    let ly = ty + qw * t1y + (qz * t1x - qx * t1z);
    let lz = tz + qw * t1z + (qx * t1y - qy * t1x);
    lx *= this.invI.x; ly *= this.invI.y; lz *= this.invI.z;
    const ax = q.x, ay = q.y, az = q.z, aw = q.w;
    t1x = 2 * (ay * lz - az * ly);
    t1y = 2 * (az * lx - ax * lz);
    t1z = 2 * (ax * ly - ay * lx);
    this.angVel.x += aw * t1x + (ay * t1z - az * t1y);
    this.angVel.y += aw * t1y + (az * t1x - ax * t1z);
    this.angVel.z += aw * t1z + (ax * t1y - ay * t1x);
  }
}

export class StaticBody {
  constructor(minX, minY, minZ, maxX, maxY, maxZ, opts = {}) {
    this.min = new V3(minX, minY, minZ);
    this.max = new V3(maxX, maxY, maxZ);
    this.e = opts.e !== undefined ? opts.e : 0.08;
    this.mu = opts.mu !== undefined ? opts.mu : 0.62;
    this.tag = opts.tag || '';
    this.dead = false;
    this.hp = opts.hp !== undefined ? opts.hp : Infinity;
    this.ref = opts.ref || null;
    this.isOBB = false;
    this.sleeping = false;
  }
  invMassAt() { return 0; }
  applyImpulse() {}
  velocityAt(px, py, pz, out) { return out.set(0, 0, 0); }
}

// Oriented-box static (exact slabs for curved viaducts / tower spirals).
export class StaticOBB {
  constructor(pos, quat, hx, hy, hz, opts = {}) {
    this.pos = pos.clone();
    this.quat = quat.clone();
    this.hx = hx; this.hy = hy; this.hz = hz;
    this.e = opts.e !== undefined ? opts.e : 0.06;
    this.mu = opts.mu !== undefined ? opts.mu : 0.62;
    this.tag = opts.tag || '';
    this.dead = false;
    this.hp = Infinity;
    this.isOBB = true;
    this.sleeping = false;
    this.ref = opts.ref || null;
  }
  invMassAt() { return 0; }
  applyImpulse() {}
  velocityAt(px, py, pz, out) { return out.set(0, 0, 0); }
}

export class PhysicsWorld {
  constructor() {
    this.gravity = -9.81;
    this.bodies = [];
    this.statics = [];
    this.events = [];
    this.substeps = 4;
    this.iterations = 7;
    this.time = 0;
    this._staticGrid = new Map();
    this._staticCell = 4;
    this._hash = new Map();
    this._hashCell = 3.0;
    this._qgen = 1;
    this._tmpP = new V3();
    this._tmpP2 = new V3();
    this._tmpD = new V3();
    this._tmpC = new V3();
    this._tmpN = new V3();
    this._tmpV1 = new V3();
    this._tmpV2 = new V3();
    this._staticAccum = new Map();
    this.onStaticHit = null; // (staticBody, impulse, x, y, z) => void
  }

  // ---------- statics ----------
  addStatic(minX, minY, minZ, maxX, maxY, maxZ, opts) {
    const st = new StaticBody(minX, minY, minZ, maxX, maxY, maxZ, opts);
    this.statics.push(st);
    this._indexStatic(st);
    return st;
  }

  addStaticOBB(pos, quat, hx, hy, hz, opts) {
    const st = new StaticOBB(pos, quat, hx, hy, hz, opts);
    this.statics.push(st);
    // index by world AABB
    const r = Math.sqrt(hx * hx + hy * hy + hz * hz);
    this._indexAABB(st, pos.x - r, pos.y - r, pos.z - r, pos.x + r, pos.y + r, pos.z + r);
    return st;
  }

  _indexStatic(st) {
    this._indexAABB(st, st.min.x, st.min.y, st.min.z, st.max.x, st.max.y, st.max.z);
  }

  _indexAABB(st, x0, y0, z0, x1, y1, z1) {
    const c = this._staticCell;
    const xa = Math.floor(x0 / c), xb = Math.floor(x1 / c);
    const ya = Math.floor(y0 / c), yb = Math.floor(y1 / c);
    const za = Math.floor(z0 / c), zb = Math.floor(z1 / c);
    for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) {
      const k = `${x},${y},${z}`;
      let arr = this._staticGrid.get(k);
      if (!arr) { arr = []; this._staticGrid.set(k, arr); }
      arr.push(st);
    }
  }

  _queryStatics(x, y, z, out, spread) {
    out.length = 0;
    const c = this._staticCell;
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    for (let dx = -spread; dx <= spread; dx++)
      for (let dy = -spread; dy <= spread; dy++)
        for (let dz = -spread; dz <= spread; dz++) {
          const arr = this._staticGrid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!arr) continue;
          for (const st of arr) if (!st.dead) out.push(st);
        }
    return out;
  }

  // ---------- dynamic bodies ----------
  addBox(opts) { const b = new Body('box', opts); this.bodies.push(b); return b; }
  addSphere(opts) { const b = new Body('sphere', opts); this.bodies.push(b); return b; }
  addHinge(opts) { const b = new Body('hinge', opts); this.bodies.push(b); return b; }

  removeBody(b) { b.dead = true; }

  wakeAll() { for (const b of this.bodies) b.wake(); }

  // ---------- main step ----------
  step(dt) {
    if (dt <= 0) return;
    this.events.length = 0;
    const h = dt / this.substeps;
    for (let s = 0; s < this.substeps; s++) {
      this._substep(h);
    }
    this.time += dt;
  }

  _substep(h) {
    const g = this.gravity;
    for (const b of this.bodies) {
      if (b.dead) continue;
      if (b.kind === 'hinge') { this._integrateHinge(b, h); continue; }
      if (b.sleeping) continue;
      b.vel.y += g * h;
      b.vel.x *= 0.9992; b.vel.z *= 0.9992;
      b.angVel.x *= 0.996; b.angVel.y *= 0.996; b.angVel.z *= 0.996;
    }

    this._buildHash();
    const contacts = this._generateContacts();
    this._solve(contacts, h);

    for (const b of this.bodies) {
      if (b.dead || b.sleeping || b.kind === 'hinge') continue;
      b.pos.x += b.vel.x * h;
      b.pos.y += b.vel.y * h;
      b.pos.z += b.vel.z * h;
      if (b.kind === 'box') b.quat.integrate(b.angVel, h);
    }

    this._updateSleep(h);

    if ((this._cullTick = (this._cullTick || 0) + 1) >= 30) {
      this._cullTick = 0;
      if (this.bodies.some(b => b.dead)) this.bodies = this.bodies.filter(b => !b.dead);
    }
  }

  _integrateHinge(b, h) {
    const q = b.quat;
    const lx = b.comLocal.x, ly = b.comLocal.y, lz = b.comLocal.z;
    let t1x = 2 * (q.y * lz - q.z * ly);
    let t1y = 2 * (q.z * lx - q.x * lz);
    let t1z = 2 * (q.x * ly - q.y * lx);
    const ox = lx + q.w * t1x + (q.y * t1z - q.z * t1y);
    const oy = ly + q.w * t1y + (q.z * t1x - q.x * t1z);
    const oz = lz + q.w * t1z + (q.x * t1y - q.y * t1x);
    const fy = b.mass * this.gravity;
    const tx = -oz * fy;
    const tz = ox * fy;
    let torque = tx * b.axis.x + tz * b.axis.z;

    if (b.spring) {
      const sp = b.spring;
      if (b.angle < sp.trigger && b.angle < sp.release) torque += sp.torque;
    }
    if (b.idleSway) {
      torque += b.idleSway.amp * Math.sin(this.time * b.idleSway.freq * Math.PI * 2 + b.id * 1.7);
    }

    b.hingeOmega += (torque / b.inertia) * h;
    b.hingeOmega *= (1 - b.hingeDamping * h);
    b.angle += b.hingeOmega * h;

    if (b.angle < b.angleMin) {
      b.angle = b.angleMin;
      if (b.hingeOmega < 0) b.hingeOmega = -b.hingeOmega * b.restitution;
    } else if (b.angle > b.angleMax) {
      b.angle = b.angleMax;
      if (b.hingeOmega > 0) b.hingeOmega = -b.hingeOmega * b.restitution;
    }

    const ha = b.angle * 0.5, sa = Math.sin(ha), ca = Math.cos(ha);
    const ax = b.axis.x * sa, ay = b.axis.y * sa, az = b.axis.z * sa, aw = ca;
    const bq = b.baseQuat;
    b.quat.set(
      aw * bq.x + ax * bq.w + ay * bq.z - az * bq.y,
      aw * bq.y - ax * bq.z + ay * bq.w + az * bq.x,
      aw * bq.z + ax * bq.y - ay * bq.x + az * bq.w,
      aw * bq.w - ax * bq.x - ay * bq.y - az * bq.z
    );
  }

  _buildHash() {
    this._hash.clear();
    const c = this._hashCell;
    for (const b of this.bodies) {
      if (b.dead) continue;
      const r = b.boundRadius;
      const x0 = Math.floor((b.pos.x - r) / c), x1 = Math.floor((b.pos.x + r) / c);
      const y0 = Math.floor((b.pos.y - r) / c), y1 = Math.floor((b.pos.y + r) / c);
      const z0 = Math.floor((b.pos.z - r) / c), z1 = Math.floor((b.pos.z + r) / c);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
        const k = `${x},${y},${z}`;
        let arr = this._hash.get(k);
        if (!arr) { arr = []; this._hash.set(k, arr); }
        arr.push(b);
      }
    }
  }

  _queryBodies(x, y, z, out) {
    out.length = 0;
    const c = this._hashCell;
    const gen = ++this._qgen;
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const arr = this._hash.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (!arr) continue;
      for (const b of arr) {
        if (b._qstamp === gen) continue;
        b._qstamp = gen;
        if (!b.dead) out.push(b);
      }
    }
    return out;
  }

  _generateContacts() {
    const contacts = [];
    const stOut = [];
    const bodyOut = [];
    const p = this._tmpP;

    for (const b of this.bodies) {
      if (b.dead) continue;
      if (b.kind === 'hinge') { this._hingeContacts(b, contacts, stOut, bodyOut); continue; }
      if (b.sleeping) continue;

      if (b.kind === 'box') {
        for (const s of b.samples) {
          b.quat.rotate(s, p);
          p.add(b.pos);
          const sts = this._queryStatics(p.x, p.y, p.z, stOut, 0);
          for (const st of sts) {
            if (st.isOBB) this._pointVsOBB(p, b, st, contacts);
            else this._pointVsAABB(p, b, st, contacts);
          }
          const bs = this._queryBodies(p.x, p.y, p.z, bodyOut);
          for (const o of bs) {
            if (o === b) continue;
            if (o.kind === 'sphere') this._pointVsSphere(p, b, o, contacts);
            else this._pointVsOBB(p, b, o, contacts);
          }
        }
      } else if (b.kind === 'sphere') {
        const sts = this._queryStatics(b.pos.x, b.pos.y, b.pos.z, stOut, 1);
        for (const st of sts) {
          if (st.isOBB) this._sphereVsOBB(b, st, contacts);
          else this._sphereVsAABB(b, st, contacts);
        }
        const bs = this._queryBodies(b.pos.x, b.pos.y, b.pos.z, bodyOut);
        for (const o of bs) {
          if (o === b) continue;
          if (o.kind === 'sphere') this._sphereVsSphere(b, o, contacts);
          else this._sphereVsOBB(b, o, contacts);
        }
      }
    }
    return contacts;
  }

  _hingeContacts(b, contacts, stOut, bodyOut) {
    const p = this._tmpP2;
    for (const s of b.samples) {
      b.quat.rotate(s, p);
      p.add(b.pivot);
      const sts = this._queryStatics(p.x, p.y, p.z, stOut, 0);
      for (const st of sts) {
        if (st.isOBB) this._pointVsOBB(p, b, st, contacts);
        else this._pointVsAABB(p, b, st, contacts);
      }
      const bs = this._queryBodies(p.x, p.y, p.z, bodyOut);
      for (const o of bs) {
        if (o === b) continue;
        if (o.kind === 'sphere') this._pointVsSphere(p, b, o, contacts);
        else this._pointVsOBB(p, b, o, contacts);
      }
    }
  }

  _pushContact(contacts, a, b, st, nx, ny, nz, px, py, pz, pen, e, mu) {
    if (b && b.sleeping) {
      b.velocityAt(px, py, pz, this._tmpV2);
      if (a) a.velocityAt(px, py, pz, this._tmpV1);
      const vn = (this._tmpV1.x - this._tmpV2.x) * nx
               + (this._tmpV1.y - this._tmpV2.y) * ny
               + (this._tmpV1.z - this._tmpV2.z) * nz;
      if (vn < -0.45) b.wake();
    }
    contacts.push({ a, b, st, nx, ny, nz, px, py, pz, pen, e, mu, jn: 0, jt: 0, sounded: false });
  }

  _pointVsAABB(p, bodyA, st, contacts) {
    const { min, max } = st;
    if (p.x < min.x || p.y < min.y || p.z < min.z) return;
    if (p.x > max.x || p.y > max.y || p.z > max.z) return;
    const dxp = max.x - p.x, dxn = p.x - min.x;
    const dyp = max.y - p.y, dyn = p.y - min.y;
    const dzp = max.z - p.z, dzn = p.z - min.z;
    let nx = 0, ny = 0, nz = 0, pen = 0;
    const m = Math.min(dxp, dxn, dyp, dyn, dzp, dzn);
    if (m === dxp) { nx = 1; pen = dxp; }
    else if (m === dxn) { nx = -1; pen = dxn; }
    else if (m === dyp) { ny = 1; pen = dyp; }
    else if (m === dyn) { ny = -1; pen = dyn; }
    else if (m === dzp) { nz = 1; pen = dzp; }
    else { nz = -1; pen = dzn; }
    this._pushContact(contacts, bodyA, null, st, nx, ny, nz, p.x, p.y, p.z, pen, st.e, st.mu);
  }

  _pointVsOBB(p, bodyA, bodyB, contacts) {
    const d = this._tmpD.set(p.x - bodyB.pos.x, p.y - bodyB.pos.y, p.z - bodyB.pos.z);
    const local = bodyB.quat.invRotate(d, this._tmpC);
    const hx = bodyB.hx, hy = bodyB.hy, hz = bodyB.hz;
    const ax = Math.abs(local.x), ay = Math.abs(local.y), az = Math.abs(local.z);
    let nx, ny, nz, pen;
    if (ax <= hx && ay <= hy && az <= hz) {
      const px = hx - ax, py = hy - ay, pz = hz - az;
      let lx = 0, ly = 0, lz = 0;
      if (px <= py && px <= pz) { lx = local.x >= 0 ? 1 : -1; pen = px; }
      else if (py <= pz) { ly = local.y >= 0 ? 1 : -1; pen = py; }
      else { lz = local.z >= 0 ? 1 : -1; pen = pz; }
      const n = bodyB.quat.rotate(this._tmpN.set(lx, ly, lz), this._tmpN);
      nx = n.x; ny = n.y; nz = n.z;
    } else {
      const cx = clamp(local.x, -hx, hx);
      const cy = clamp(local.y, -hy, hy);
      const cz = clamp(local.z, -hz, hz);
      let dx = local.x - cx, dy = local.y - cy, dz = local.z - cz;
      const dist2 = dx * dx + dy * dy + dz * dz;
      if (dist2 > MARGIN * MARGIN) return;
      const dist = Math.sqrt(dist2);
      if (dist < 1e-6) return;
      dx /= dist; dy /= dist; dz /= dist;
      const n = bodyB.quat.rotate(this._tmpN.set(dx, dy, dz), this._tmpN);
      nx = n.x; ny = n.y; nz = n.z;
      pen = 0;
    }
    this._pushContact(contacts, bodyA, bodyB, null, nx, ny, nz, p.x, p.y, p.z, pen, 0.06, 0.55);
  }

  _pointVsSphere(p, bodyA, bodyB, contacts) {
    let dx = p.x - bodyB.pos.x, dy = p.y - bodyB.pos.y, dz = p.z - bodyB.pos.z;
    const dist2 = dx * dx + dy * dy + dz * dz;
    const rr = bodyB.r + MARGIN;
    if (dist2 > rr * rr) return;
    const dist = Math.sqrt(dist2);
    if (dist < 1e-6) { dx = 0; dy = 1; dz = 0; }
    else { dx /= dist; dy /= dist; dz /= dist; }
    const pen = Math.max(0, bodyB.r - dist);
    this._pushContact(contacts, bodyA, bodyB, null, dx, dy, dz, p.x, p.y, p.z, pen, 0.12, 0.4);
  }

  _sphereVsAABB(sp, st, contacts) {
    const cx = clamp(sp.pos.x, st.min.x, st.max.x);
    const cy = clamp(sp.pos.y, st.min.y, st.max.y);
    const cz = clamp(sp.pos.z, st.min.z, st.max.z);
    const dx = sp.pos.x - cx, dy = sp.pos.y - cy, dz = sp.pos.z - cz;
    const dist2 = dx * dx + dy * dy + dz * dz;
    let nx, ny, nz, pen, px, py, pz;
    if (dist2 > 1e-12) {
      if (dist2 > sp.r * sp.r) return;
      const dist = Math.sqrt(dist2);
      nx = dx / dist; ny = dy / dist; nz = dz / dist;
      pen = sp.r - dist;
      px = cx; py = cy; pz = cz;
    } else {
      const dxp = st.max.x - sp.pos.x, dxn = sp.pos.x - st.min.x;
      const dyp = st.max.y - sp.pos.y, dyn = sp.pos.y - st.min.y;
      const dzp = st.max.z - sp.pos.z, dzn = sp.pos.z - st.min.z;
      const m = Math.min(dxp, dxn, dyp, dyn, dzp, dzn);
      if (m === dxp) { nx = 1; ny = 0; nz = 0; } else if (m === dxn) { nx = -1; ny = 0; nz = 0; }
      else if (m === dyp) { nx = 0; ny = 1; nz = 0; } else if (m === dyn) { nx = 0; ny = -1; nz = 0; }
      else if (m === dzp) { nx = 0; ny = 0; nz = 1; } else { nx = 0; ny = 0; nz = -1; }
      pen = sp.r + m;
      px = sp.pos.x; py = sp.pos.y; pz = sp.pos.z;
    }
    this._pushContact(contacts, sp, null, st, nx, ny, nz, px, py, pz, pen, st.e, st.mu);
  }

  _sphereVsOBB(sp, box, contacts) {
    const d = this._tmpD.set(sp.pos.x - box.pos.x, sp.pos.y - box.pos.y, sp.pos.z - box.pos.z);
    const local = box.quat.invRotate(d, this._tmpC);
    const hx = box.hx, hy = box.hy, hz = box.hz;
    const cx = clamp(local.x, -hx, hx);
    const cy = clamp(local.y, -hy, hy);
    const cz = clamp(local.z, -hz, hz);
    const inside = Math.abs(local.x) <= hx && Math.abs(local.y) <= hy && Math.abs(local.z) <= hz;
    let nx, ny, nz, pen;
    let wcx, wcy, wcz;
    if (inside) {
      const px = hx - Math.abs(local.x), py = hy - Math.abs(local.y), pz = hz - Math.abs(local.z);
      let lx = 0, ly = 0, lz = 0;
      if (px <= py && px <= pz) { lx = local.x >= 0 ? 1 : -1; pen = px + sp.r; }
      else if (py <= pz) { ly = local.y >= 0 ? 1 : -1; pen = py + sp.r; }
      else { lz = local.z >= 0 ? 1 : -1; pen = pz + sp.r; }
      const n = box.quat.rotate(this._tmpN.set(lx, ly, lz), this._tmpN);
      nx = n.x; ny = n.y; nz = n.z;
      const cl = box.quat.rotate(this._tmpC.set(cx, cy, cz), this._tmpC);
      wcx = box.pos.x + cl.x; wcy = box.pos.y + cl.y; wcz = box.pos.z + cl.z;
    } else {
      let dx = local.x - cx, dy = local.y - cy, dz = local.z - cz;
      const dist2 = dx * dx + dy * dy + dz * dz;
      const rr = sp.r + MARGIN;
      if (dist2 > rr * rr) return;
      const dist = Math.sqrt(dist2);
      if (dist < 1e-6) return;
      dx /= dist; dy /= dist; dz /= dist;
      const n = box.quat.rotate(this._tmpN.set(dx, dy, dz), this._tmpN);
      nx = n.x; ny = n.y; nz = n.z;
      pen = Math.max(0, sp.r - dist);
      const cl = box.quat.rotate(this._tmpC.set(cx, cy, cz), this._tmpC);
      wcx = box.pos.x + cl.x; wcy = box.pos.y + cl.y; wcz = box.pos.z + cl.z;
    }
    this._pushContact(contacts, sp, box, null, nx, ny, nz, wcx, wcy, wcz, pen, 0.1, 0.45);
  }

  _sphereVsSphere(a, b, contacts) {
    let dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y, dz = a.pos.z - b.pos.z;
    const rr = a.r + b.r;
    const dist2 = dx * dx + dy * dy + dz * dz;
    if (dist2 > rr * rr) return;
    const dist = Math.sqrt(dist2);
    if (dist < 1e-6) { dx = 0; dy = 1; dz = 0; }
    else { dx /= dist; dy /= dist; dz /= dist; }
    const pen = rr - dist;
    const px = b.pos.x + dx * b.r, py = b.pos.y + dy * b.r, pz = b.pos.z + dz * b.r;
    this._pushContact(contacts, a, b, null, dx, dy, dz, px, py, pz, pen, 0.3, 0.3);
  }

  _solve(contacts, h) {
    const va = this._tmpV1, vb = this._tmpV2;
    const biasBase = BETA / h;
    for (let it = 0; it < this.iterations; it++) {
      for (const c of contacts) {
        const a = c.a, b = c.b;
        if (a) a.velocityAt(c.px, c.py, c.pz, va); else va.set(0, 0, 0);
        if (b) b.velocityAt(c.px, c.py, c.pz, vb); else vb.set(0, 0, 0);
        const rvx = va.x - vb.x, rvy = va.y - vb.y, rvz = va.z - vb.z;
        const vn = rvx * c.nx + rvy * c.ny + rvz * c.nz;

        // Baumgarte position correction, capped so deep overlaps recover at a
        // bounded speed instead of launching the body.
        let bias = 0;
        if (c.pen > SLOP) bias = Math.min(biasBase * (c.pen - SLOP), MAX_POS_CORR);
        let eTerm = 0;
        if (vn < -REST_THRESHOLD) eTerm = c.e * -vn;

        const target = bias + eTerm;
        const ka = a ? a.invMassAt(c.nx, c.ny, c.nz, c.px, c.py, c.pz) : 0;
        const kb = b ? b.invMassAt(c.nx, c.ny, c.nz, c.px, c.py, c.pz) : 0;
        const k = ka + kb;
        if (k > 1e-9) {
          const jnDelta = (target - vn) / k;
          const oldJn = c.jn;
          const newJn = Math.max(0, oldJn + jnDelta);
          const applied = newJn - oldJn;
          if (applied !== 0) {
            c.jn = newJn;
            const jx = c.nx * applied, jy = c.ny * applied, jz = c.nz * applied;
            if (a) {
              if (a.sleeping && newJn > 0.3) a.wake();
              a.applyImpulse(jx, jy, jz, c.px, c.py, c.pz);
            }
            if (b) {
              if (b.sleeping && newJn > 0.3) b.wake();
              b.applyImpulse(-jx, -jy, -jz, c.px, c.py, c.pz);
            }
          }
        }

        const tvx = rvx - c.nx * vn, tvy = rvy - c.ny * vn, tvz = rvz - c.nz * vn;
        const tspeed = Math.sqrt(tvx * tvx + tvy * tvy + tvz * tvz);
        if (tspeed > 1e-4 && c.jn > 0) {
          const inv = 1 / tspeed;
          const tx = tvx * inv, ty = tvy * inv, tz = tvz * inv;
          const kt = (a ? a.invMassAt(tx, ty, tz, c.px, c.py, c.pz) : 0)
                   + (b ? b.invMassAt(tx, ty, tz, c.px, c.py, c.pz) : 0);
          if (kt > 1e-9) {
            const jtDelta = -tspeed / kt;
            const maxJt = c.mu * c.jn;
            const oldJt = c.jt;
            const newJt = clamp(oldJt + jtDelta, -maxJt, maxJt);
            const applied = newJt - oldJt;
            if (applied !== 0) {
              c.jt = newJt;
              const jx = tx * applied, jy = ty * applied, jz = tz * applied;
              if (a) a.applyImpulse(jx, jy, jz, c.px, c.py, c.pz);
              if (b) b.applyImpulse(-jx, -jy, -jz, c.px, c.py, c.pz);
            }
          }
        }

        if (!c.sounded && c.jn > 0.32) {
          c.sounded = true;
          if (this.events.length < 28) {
            this.events.push({
              type: 'impact',
              x: c.px, y: c.py, z: c.pz,
              imp: c.jn,
              ka: a ? a.kind : 'static',
              kb: b ? b.kind : 'static',
              tag: (b && b.tag) || (a && a.tag) || '',
            });
          }
        }
      }
    }

    // pillar / breakable static accumulation
    if (this.onStaticHit) {
      const acc = this._staticAccum;
      acc.clear();
      for (const c of contacts) {
        if (c.b === null && c.st && !c.st.dead && c.st.hp !== Infinity) {
          const cur = acc.get(c.st);
          if (cur) { cur.imp += c.jn; }
          else acc.set(c.st, { imp: c.jn, x: c.px, y: c.py, z: c.pz });
        }
      }
      for (const [st, hit] of acc) {
        if (hit.imp > st.hp) this.onStaticHit(st, hit.imp, hit.x, hit.y, hit.z);
      }
    }
  }

  _updateSleep(h) {
    for (const b of this.bodies) {
      if (b.dead || b.kind === 'hinge') continue;
      if (b.sleeping) { b.vel.zero(); b.angVel.zero(); continue; }
      const sp = b.vel.len2();
      const spin = b.angVel.len2();
      if (sp < 0.006 && spin < 0.02) {
        b.stillTime += h;
        if (b.stillTime > 0.7) {
          b.sleeping = true;
          b.vel.zero(); b.angVel.zero();
        }
      } else {
        b.stillTime = 0;
      }
    }
  }
}

// ---------- raycasting ----------

export function rayAABB(ox, oy, oz, dx, dy, dz, min, max, maxT = 1e9) {
  let tmin = 0, tmax = maxT;
  const invx = dx !== 0 ? 1 / dx : Infinity;
  const invy = dy !== 0 ? 1 / dy : Infinity;
  const invz = dz !== 0 ? 1 / dz : Infinity;
  let t1 = (min.x - ox) * invx, t2 = (max.x - ox) * invx;
  if (invx < 0) { const t = t1; t1 = t2; t2 = t; }
  if (t1 > tmin) tmin = t1;
  if (t2 < tmax) tmax = t2;
  if (tmin > tmax) return -1;
  t1 = (min.y - oy) * invy; t2 = (max.y - oy) * invy;
  if (invy < 0) { const t = t1; t1 = t2; t2 = t; }
  if (t1 > tmin) tmin = t1;
  if (t2 < tmax) tmax = t2;
  if (tmin > tmax) return -1;
  t1 = (min.z - oz) * invz; t2 = (max.z - oz) * invz;
  if (invz < 0) { const t = t1; t1 = t2; t2 = t; }
  if (t1 > tmin) tmin = t1;
  if (t2 < tmax) tmax = t2;
  if (tmin > tmax) return -1;
  return tmin;
}

export function rayOBB(ox, oy, oz, dx, dy, dz, body, maxT = 1e9) {
  const q = body.quat;
  const d = { x: ox - body.pos.x, y: oy - body.pos.y, z: oz - body.pos.z };
  const lo = q.invRotate(d, new V3());
  const ld = q.invRotate({ x: dx, y: dy, z: dz }, new V3());
  const min = { x: -body.hx, y: -body.hy, z: -body.hz };
  const max = { x: body.hx, y: body.hy, z: body.hz };
  return rayAABB(lo.x, lo.y, lo.z, ld.x, ld.y, ld.z, min, max, maxT);
}

export function rayPlaneY(ox, oy, oz, dx, dy, dz, planeY) {
  if (Math.abs(dy) < 1e-6) return -1;
  const t = (planeY - oy) / dy;
  return t > 0 ? t : -1;
}