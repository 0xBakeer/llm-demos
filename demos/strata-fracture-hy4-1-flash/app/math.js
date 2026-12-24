// Shared math, procedural noise, matrix utilities, and canyon field definition.
export const TAU = Math.PI * 2;
export const WATER_Y = -7.5;

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const fract = x => x - Math.floor(x);

export function hash2(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function fbm2(x, y, oct = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, y * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return s;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Column-major mat4 ---
export function m4identity(out) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

export function m4perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy * 0.5);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function m4ortho(out, l, r, b, t, n, f) {
  out.fill(0);
  out[0] = 2 / (r - l);
  out[5] = 2 / (t - b);
  out[10] = -2 / (f - n);
  out[12] = -(r + l) / (r - l);
  out[13] = -(t + b) / (t - b);
  out[14] = -(f + n) / (f - n);
  out[15] = 1;
  return out;
}

export function m4lookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
  let zx = ex - cx, zy = ey - cy, zz = ez - cz;
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
  return out;
}

export function m4mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function m4transform(m, x, y, z) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  return [
    (m[0] * x + m[4] * y + m[8]  * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9]  * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
    w
  ];
}

// Build a model matrix for a unit cylinder (along Y, height 1, diameter 1)
// or unit box centered at origin, mapped between endpoints a and b with cross radii rx, rz.
export function m4segment(out, ax, ay, az, bx, by, bz, rx, rz) {
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  let len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) { dx = 0; dy = 1; dz = 0; len = 1e-5; }
  dx /= len; dy /= len; dz /= len;
  // Choose a reference up not parallel to dir
  let ux = 0, uy = 1, uz = 0;
  if (Math.abs(dy) > 0.94) { ux = 1; uy = 0; uz = 0; }
  // right = normalize(cross(up, dir))
  let px = uy * dz - uz * dy, py = uz * dx - ux * dz, pz = ux * dy - uy * dx;
  let pl = Math.hypot(px, py, pz) || 1;
  px /= pl; py /= pl; pz /= pl;
  // fwd = cross(right, dir) keeps a right-handed basis (positive determinant)
  const qx = py * dz - pz * dy, qy = pz * dx - px * dz, qz = px * dy - py * dx;
  out[0] = px * rx;      out[1] = py * rx;      out[2] = pz * rx;      out[3] = 0;
  out[4] = dx * len;     out[5] = dy * len;     out[6] = dz * len;     out[7] = 0;
  out[8] = qx * rz;      out[9] = qy * rz;      out[10] = qz * rz;     out[11] = 0;
  out[12] = (ax + bx) * 0.5; out[13] = (ay + by) * 0.5; out[14] = (az + bz) * 0.5; out[15] = 1;
  return out;
}

// Axis-aligned oriented box with Y up, width sx, height sy, depth sz.
export function m4box(out, cx, cy, cz, sx, sy, sz, yaw = 0, pitch = 0, roll = 0) {
  const cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry * Rx * Rz
  const r00 = cy_ * cr + sy_ * sp * sr, r01 = -cy_ * sr + sy_ * sp * cr, r02 = sy_ * cp;
  const r10 = cp * sr,                  r11 = cp * cr,                   r12 = -sp;
  const r20 = -sy_ * cr + cy_ * sp * sr, r21 = sy_ * sr + cy_ * sp * cr, r22 = cy_ * cp;
  out[0] = r00 * sx; out[1] = r10 * sx; out[2] = r20 * sx; out[3] = 0;
  out[4] = r01 * sy; out[5] = r11 * sy; out[6] = r21 * sy; out[7] = 0;
  out[8] = r02 * sz; out[9] = r12 * sz; out[10] = r22 * sz; out[11] = 0;
  out[12] = cx; out[13] = cy; out[14] = cz; out[15] = 1;
  return out;
}

// Oriented thin panel spanning corner A->B (width) and A->C (height), facing cross(B-A, C-A).
export function m4panel(out, ax, ay, az, bx, by, bz, cx, cy, cz, thickness = 0.14) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const ul = Math.hypot(ux, uy, uz) || 1;
  const vl = Math.hypot(vx, vy, vz) || 1;
  const X = [ux / ul, uy / ul, uz / ul];
  const V = [vx / vl, vy / vl, vz / vl];
  let Zx = X[1] * V[2] - X[2] * V[1];
  let Zy = X[2] * V[0] - X[0] * V[2];
  let Zz = X[0] * V[1] - X[1] * V[0];
  const zl = Math.hypot(Zx, Zy, Zz) || 1;
  Zx /= zl; Zy /= zl; Zz /= zl;
  // Re-orthogonalize Y
  const Yx = Zy * X[2] - Zz * X[1];
  const Yy = Zz * X[0] - Zx * X[2];
  const Yz = Zx * X[1] - Zy * X[0];
  out[0] = X[0] * ul; out[1] = X[1] * ul; out[2] = X[2] * ul; out[3] = 0;
  out[4] = Yx * vl;   out[5] = Yy * vl;   out[6] = Yz * vl;   out[7] = 0;
  out[8] = Zx * thickness; out[9] = Zy * thickness; out[10] = Zz * thickness; out[11] = 0;
  out[12] = (ax + bx + cx + (bx + cx - ax)) * 0.25;
  out[13] = (ay + by + cy + (by + cy - ay)) * 0.25;
  out[14] = (az + bz + cz + (bz + cz - az)) * 0.25;
  out[15] = 1;
  return out;
}

// --- Canyon analytic field (mirrored verbatim in terrain GLSL) ---
export function riverCenter(z) {
  return 4.2 * Math.sin(z * 0.022) + 2.1 * Math.sin(z * 0.051 + 1.3);
}

export function riverHalfWidth(z) {
  return 16.5 + 2.2 * Math.sin(z * 0.037 + 0.4);
}

export function terrainHeight(x, z) {
  const mc = riverCenter(z);
  const d = Math.abs(x - mc);
  const rw = riverHalfWidth(z);
  const t = clamp((d - rw) / 10.5, 0, 1.25);
  let wall = Math.pow(Math.min(t, 1), 0.58);
  const n = fbm2(x * 0.032 + 11.7, z * 0.032 - 4.3, 4) - 0.5;
  const ridge = fbm2(x * 0.011 - 3.1, z * 0.009 + 7.4, 3);
  const zVar = 2.2 * Math.sin(z * 0.043) + 1.4 * Math.cos(z * 0.087 + x * 0.02);
  let h;
  if (t <= 0) {
    // River bed
    h = -17.6 + n * 1.4;
  } else {
    const plateau = 17.8 + zVar + (ridge - 0.45) * (d > 55 ? 22 : 7.5);
    const bed = -17.6 + n * 1.4;
    h = lerp(bed, plateau, smoothstep(0, 1, wall));
    // Stratified limestone ledges on cliff faces
    const ledge = Math.sin(h * 1.85 + n * 1.2) * 1.35 + Math.sin(h * 4.9) * 0.42;
    h += ledge * smoothstep(0.03, 0.35, t) * (1 - smoothstep(0.85, 1.2, t));
    h += n * 3.4 * smoothstep(0.05, 0.6, t);
    // Distant alpine shoulders
    if (d > 58) h += Math.min(48, Math.pow((d - 58) * 0.045, 1.30) * (4 + ridge * 6));
  }
  // Softly close canyon at far Z ends
  const end = smoothstep(115, 190, Math.abs(z));
  h += end * (24 + ridge * 16);
  return h;
}

// Seismic plate displacement (mirrored in GLSL). sideWeight is smooth across the fault.
export function quakeDisplacement(x, z, sideWeight, quakeState, time) {
  const amp = quakeState.amp;
  if (amp <= 0.0001) return [0, 0, 0];
  const wave = Math.sin(z * 0.17 - time * 6.5) * 0.75 + Math.sin(x * 0.11 + z * 0.08 - time * 9.1) * 0.45;
  return [
    sideWeight * (quakeState.sep + amp * 1.25 * Math.sin(time * 19.0)),
    amp * wave * Math.exp(-Math.abs(x - riverCenter(z)) * 0.012),
    sideWeight * amp * 0.9 * Math.cos(time * 15.0 + z * 0.05)
  ];
}

export function quakeSideWeight(x, z) {
  return Math.tanh((x - riverCenter(z)) * 0.28);
}
