// math.js — vector / matrix math, noise, and the procedural canyon height field.
// Column-major 4x4 matrices (gl-matrix convention).

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
export const vnorm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function closestPointOnSegment(p, a, b) {
  const v = vsub(b, a);
  const c = Math.max(1e-9, vdot(v, v));
  const t = clamp(vdot(vsub(p, a), v) / c, 0, 1);
  return [a[0] + v[0] * t, a[1] + v[1] * t, a[2] + v[2] * t];
}

// ---- mat4 (column-major) ----
export function m4identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
export function m4mul(a, b) { // out = a * b
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
export function m4perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ];
}
export function m4ortho(l, r, b, t, n, f) {
  return [
    2 / (r - l), 0, 0, 0,
    0, 2 / (t - b), 0, 0,
    0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1,
  ];
}
export function m4lookAt(eye, center, up) {
  const z = vnorm(vsub(eye, center));
  const x = vnorm(vcross(up, z));
  const y = vcross(z, x);
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vdot(x, eye), -vdot(y, eye), -vdot(z, eye), 1,
  ];
}
export function m4invert(m) {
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
  if (!det) return m4identity();
  det = 1 / det;
  const o = new Array(16);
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
  return o;
}
export function m4transformPoint(m, p) {
  const x = p[0], y = p[1], z = p[2];
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

// Build model + normal matrices for a unit box / unit cylinder (along local Y)
// stretched between points a and b. sx = size along "right", sz = size along "up".
// off = world-space translation offset added to the midpoint.
export function beamMatrices(a, b, sx, sz, off, model, norm) {
  const d = vsub(b, a);
  const len = vlen(d) || 1e-6;
  const dir = vscale(d, 1 / len);
  const ref = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const right = vnorm(vcross(dir, ref));
  const up = vcross(right, dir);
  const mid = vadd(vscale(vadd(a, b), 0.5), off || [0, 0, 0]);
  model[0] = right[0] * sx; model[1] = right[1] * sx; model[2] = right[2] * sx; model[3] = 0;
  model[4] = dir[0] * len; model[5] = dir[1] * len; model[6] = dir[2] * len; model[7] = 0;
  model[8] = up[0] * sz; model[9] = up[1] * sz; model[10] = up[2] * sz; model[11] = 0;
  model[12] = mid[0]; model[13] = mid[1]; model[14] = mid[2]; model[15] = 1;
  // inverse-transpose of R * diag(sx, len, sz) is R * diag(1/sx, 1/len, 1/sz)
  norm[0] = right[0] / sx; norm[1] = right[1] / sx; norm[2] = right[2] / sx; norm[3] = 0;
  norm[4] = dir[0] / len; norm[5] = dir[1] / len; norm[6] = dir[2] / len; norm[7] = 0;
  norm[8] = up[0] / sz; norm[9] = up[1] / sz; norm[10] = up[2] / sz; norm[11] = 0;
  norm[12] = 0; norm[13] = 0; norm[14] = 0; norm[15] = 1;
}

export function m4fromBasis(pos, right, up, fwd, sx, sy, sz, out) {
  out[0] = right[0] * sx; out[1] = right[1] * sx; out[2] = right[2] * sx; out[3] = 0;
  out[4] = up[0] * sy; out[5] = up[1] * sy; out[6] = up[2] * sy; out[7] = 0;
  out[8] = fwd[0] * sz; out[9] = fwd[1] * sz; out[10] = fwd[2] * sz; out[11] = 0;
  out[12] = pos[0]; out[13] = pos[1]; out[14] = pos[2]; out[15] = 1;
  return out;
}

// ---- value noise / fbm ----
function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += amp * noise2(x * f, y * f); f *= 2.03; amp *= 0.5; }
  return s;
}

// ---- canyon terrain ----
export function meanderX(z) {
  return 8 * Math.sin(z * 0.021) + 4 * Math.sin(z * 0.047);
}

export function terrainHeight(x, z) {
  const cx = meanderX(z);
  const d = Math.abs(x - cx);
  const channelHalf = 9, wallEnd = 36;
  let h;
  if (d < channelHalf) {
    h = -3 + 1.6 * (d / channelHalf); // river bed
  } else {
    const t = clamp((d - channelHalf) / (wallEnd - channelHalf), 0, 1);
    let hw = -1.4 + 37.4 * smoothstep(t);
    // stratified terracing
    const step = 2.6, q = hw / step, fl = Math.floor(q), f = q - fl;
    hw = (fl + smoothstep(clamp((f - 0.55) / 0.45, 0, 1))) * step;
    // plateau blend beyond the canyon rim
    const hp = 36 + (fbm(x * 0.03 + 10, z * 0.03) - 0.5) * 6 + Math.max(0, d - wallEnd) * 0.03;
    const blend = smoothstep(clamp((d - wallEnd) / 14, 0, 1));
    h = lerp(hw, hp, blend);
    // rock detail
    h += (fbm(x * 0.06, z * 0.06) - 0.5) * 2.4 + (fbm(x * 0.18 + 5, z * 0.18) - 0.5) * 0.9;
  }
  return h;
}
