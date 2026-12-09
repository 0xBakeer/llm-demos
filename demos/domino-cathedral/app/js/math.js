// math.js — minimal 3D math for DOMINO CATHEDRAL.
// V3 = plain {x,y,z}; Q4 = quaternion [x,y,z,w]; M4 = column-major Float32Array(16).

export class V3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new V3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  scale(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  addScaled(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  len2() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  len() { return Math.sqrt(this.len2()); }
  distanceTo(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  normalize() { const l = this.len(); if (l > 1e-12) { this.x /= l; this.y /= l; this.z /= l; } return this; }
  neg() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  cross(a, b) {
    const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by; this.y = az * bx - ax * bz; this.z = ax * by - ay * bx;
    return this;
  }
  crossInto(a, b) { return this.cross(a, b); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  zero() { this.x = this.y = this.z = 0; return this; }
  isNaN() { return !Number.isFinite(this.x) || !Number.isFinite(this.y) || !Number.isFinite(this.z); }
  toArray() { return [this.x, this.y, this.z]; }
  static from(a) { return new V3(a[0], a[1], a[2]); }
  static add(a, b) { return new V3(a.x + b.x, a.y + b.y, a.z + b.z); }
  static sub(a, b) { return new V3(a.x - b.x, a.y - b.y, a.z - b.z); }
}

export const UP = new V3(0, 1, 0);
export const _tv = new V3();
export const _tv2 = new V3();
export const _tv3 = new V3();

// Quaternion: [x, y, z, w]
export class Q4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Q4(this.x, this.y, this.z, this.w); }
  identity() { return this.set(0, 0, 0, 1); }

  fromAxisAngle(ax, ay, az, angle) {
    const h = angle * 0.5, s = Math.sin(h);
    this.x = ax * s; this.y = ay * s; this.z = az * s; this.w = Math.cos(h);
    return this;
  }
  // yaw around Y composed with pitch around X (q = qYaw * qPitch)
  fromYawPitch(yaw, pitch = 0) {
    const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
    const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
    // qYaw = (0, sy, 0, cy), qPitch = (0, sp, 0, cp)
    this.x = cy * sp;
    this.y = sy * cp;
    this.z = -sy * sp;
    this.w = cy * cp;
    return this;
  }
  multiply(q, out) {
    const ax = this.x, ay = this.y, az = this.z, aw = this.w;
    const bx = q.x, by = q.y, bz = q.z, bw = q.w;
    const ox = out || new Q4();
    ox.x = aw * bx + ax * bw + ay * bz - az * by;
    ox.y = aw * by - ax * bz + ay * bw + az * bx;
    ox.z = aw * bz + ax * by - ay * bx + az * bw;
    ox.w = aw * bw - ax * bx - ay * by - az * bz;
    return ox;
  }
  conjugate(out) {
    const o = out || new Q4();
    o.x = -this.x; o.y = -this.y; o.z = -this.z; o.w = this.w;
    return o;
  }
  normalize() {
    let l = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
    if (l < 1e-12) { this.x = this.y = this.z = 0; this.w = 1; }
    else { l = 1 / l; this.x *= l; this.y *= l; this.z *= l; this.w *= l; }
    return this;
  }
  // rotate vector v by this quaternion, write into out
  rotate(v, out) {
    const o = out || new V3();
    const qx = this.x, qy = this.y, qz = this.z, qw = this.w;
    const vx = v.x, vy = v.y, vz = v.z;
    // t = 2 * cross(q.xyz, v)
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    // v + qw * t + cross(q.xyz, t)
    o.x = vx + qw * tx + (qy * tz - qz * ty);
    o.y = vy + qw * ty + (qz * tx - qx * tz);
    o.z = vz + qw * tz + (qx * ty - qy * tx);
    return o;
  }
  // inverse-rotate vector
  invRotate(v, out) {
    const o = out || new V3();
    const qx = -this.x, qy = -this.y, qz = -this.z, qw = this.w;
    const vx = v.x, vy = v.y, vz = v.z;
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    o.x = vx + qw * tx + (qy * tz - qz * ty);
    o.y = vy + qw * ty + (qz * tx - qx * tz);
    o.z = vz + qw * tz + (qx * ty - qy * tx);
    return o;
  }
  slerp(q, t) {
    let cos = this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w;
    let qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    if (cos < 0) { cos = -cos; qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
    if (cos > 0.9995) {
      this.x += (qx - this.x) * t; this.y += (qy - this.y) * t;
      this.z += (qz - this.z) * t; this.w += (qw - this.w) * t;
      return this.normalize();
    }
    const theta = Math.acos(Math.min(1, Math.max(-1, cos)));
    const si = Math.sin(theta);
    const a = Math.sin((1 - t) * theta) / si;
    const b = Math.sin(t * theta) / si;
    this.x = this.x * a + qx * b; this.y = this.y * a + qy * b;
    this.z = this.z * a + qz * b; this.w = this.w * a + qw * b;
    return this.normalize();
  }
  // angular velocity (rad/s vector) integration: q += 0.5 * w * q * dt
  integrate(angVel, dt) {
    const wx = angVel.x * dt * 0.5, wy = angVel.y * dt * 0.5, wz = angVel.z * dt * 0.5;
    const qx = this.x, qy = this.y, qz = this.z, qw = this.w;
    this.x += wx * qw + wy * qz - wz * qy;
    this.y += wy * qw + wz * qx - wx * qz;
    this.z += wz * qw + wx * qy - wy * qx;
    this.w += -wx * qx - wy * qy - wz * qz;
    return this.normalize();
  }
  isNaN() { return !Number.isFinite(this.x) || !Number.isFinite(this.y) || !Number.isFinite(this.z) || !Number.isFinite(this.w); }
}

// Column-major 4x4 (WebGL layout)
export class M4 {
  constructor(src) {
    this.m = src ? Float32Array.from(src) : new Float32Array(16);
    if (!src) this.m[0] = this.m[5] = this.m[10] = this.m[15] = 1;
  }
  identity() {
    const m = this.m; m.fill(0);
    m[0] = m[5] = m[10] = m[15] = 1;
    return this;
  }
  copy(o) { this.m.set(o.m); return this; }
  clone() { return new M4(this.m); }

  static mul(a, b, out) {
    const A = a.m || a, B = b.m || b;
    const o = (out || new M4()).m;
    for (let c = 0; c < 4; c++) {
      const b0 = B[c * 4], b1 = B[c * 4 + 1], b2 = B[c * 4 + 2], b3 = B[c * 4 + 3];
      o[c * 4] = A[0] * b0 + A[4] * b1 + A[8] * b2 + A[12] * b3;
      o[c * 4 + 1] = A[1] * b0 + A[5] * b1 + A[9] * b2 + A[13] * b3;
      o[c * 4 + 2] = A[2] * b0 + A[6] * b1 + A[10] * b2 + A[14] * b3;
      o[c * 4 + 3] = A[3] * b0 + A[7] * b1 + A[11] * b2 + A[15] * b3;
    }
    return out || new M4(o);
  }
  static perspective(fovy, aspect, near, far, out) {
    const f = 1 / Math.tan(fovy * 0.5);
    const m = (out || new M4()).m;
    m.fill(0);
    m[0] = f / aspect; m[5] = f;
    m[10] = (far + near) / (near - far);
    m[11] = -1;
    m[14] = (2 * far * near) / (near - far);
    return out || new M4(m);
  }
  static ortho(l, r, b, t, n, f, out) {
    const m = (out || new M4()).m;
    m.fill(0);
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
    m[15] = 1;
    return out || new M4(m);
  }
  static lookAt(eye, target, up, out) {
    const z = _tv.set(eye.x - target.x, eye.y - target.y, eye.z - target.z).normalize();
    // cross(a, b) = a × b written into this: x = up × z, y = z × x.
    const x = _tv2.cross(up, z).normalize();
    if (x.len2() < 1e-9) { x.set(1, 0, 0); }
    const y = _tv3.cross(z, x);
    const m = (out || new M4()).m;
    // Column-major view-from-world: basis vectors go in the ROWS, so
    // column 0 is (x.x, y.x, z.x, 0), etc. (glow pass reads right/up as
    // vm[0,4,8] / vm[1,5,9], which only works with this layout.)
    m[0] = x.x; m[1] = y.x; m[2] = z.x; m[3] = 0;
    m[4] = x.y; m[5] = y.y; m[6] = z.y; m[7] = 0;
    m[8] = x.z; m[9] = y.z; m[10] = z.z; m[11] = 0;
    m[12] = -x.dot(eye); m[13] = -y.dot(eye); m[14] = -z.dot(eye); m[15] = 1;
    return out || new M4(m);
  }
  static compose(pos, quat, scale, out) {
    // TRS with optional per-axis scale V3-like {x,y,z} or scalar
    const sx = scale && scale.x !== undefined ? scale.x : (scale || 1);
    const sy = scale && scale.y !== undefined ? scale.y : sx;
    const sz = scale && scale.z !== undefined ? scale.z : sx;
    const x = quat.x, y = quat.y, z = quat.z, w = quat.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const m = (out || new M4()).m;
    m[0] = (1 - (yy + zz)) * sx; m[1] = (xy + wz) * sx; m[2] = (xz - wy) * sx; m[3] = 0;
    m[4] = (xy - wz) * sy; m[5] = (1 - (xx + zz)) * sy; m[6] = (yz + wx) * sy; m[7] = 0;
    m[8] = (xz + wy) * sz; m[9] = (yz - wx) * sz; m[10] = (1 - (xx + yy)) * sz; m[11] = 0;
    m[12] = pos.x; m[13] = pos.y; m[14] = pos.z; m[15] = 1;
    return out || new M4(m);
  }
  static invert(a, out) {
    const m = a.m || a;
    const o = (out || new M4()).m;
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1.0 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out || new M4(o);
  }
  transformPoint(v, out) {
    const m = this.m;
    const x = v.x, y = v.y, z = v.z;
    let w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (Math.abs(w) < 1e-12) w = 1e-12;
    const o = out || new V3();
    o.set(
      (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
      (m[2] * x + m[6] * y + m[10] * z + m[14]) / w
    );
    return o;
  }
  transformDir(v, out) {
    const m = this.m;
    const x = v.x, y = v.y, z = v.z;
    const o = out || new V3();
    o.set(
      m[0] * x + m[4] * y + m[8] * z,
      m[1] * x + m[5] * y + m[9] * z,
      m[2] * x + m[6] * y + m[10] * z
    );
    return o;
  }
}

export function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5; }
export function easeOutBack(t) { const c1 = 1.20158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

// deterministic hash noise (for procedural placement jitter)
export function hash1(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }