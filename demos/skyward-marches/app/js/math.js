export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
export const smoother = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function hash3(x, y, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function noise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function fbm2(x, y, seed = 0, octaves = 4) {
  let value = 0, amp = 0.5, freq = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2(x * freq, y * freq, seed + i * 19) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / total;
}

export function mat4() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function identity(out) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

export function multiply(out, a, b) {
  const r = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      r[c * 4 + row] =
        a[row] * b[c * 4] +
        a[4 + row] * b[c * 4 + 1] +
        a[8 + row] * b[c * 4 + 2] +
        a[12 + row] * b[c * 4 + 3];
    }
  }
  out.set(r);
  return out;
}

export function perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function lookAt(out, eye, target, roll = 0) {
  const f = V.norm(V.sub(target, eye));
  let r = V.norm(V.cross(f, [0, 1, 0]));
  if (V.len(V.cross(f, [0, 1, 0])) < 0.0001) r = [1, 0, 0];
  let u = V.norm(V.cross(r, f));
  const c = Math.cos(roll), s = Math.sin(roll);
  const r2 = V.add(V.scale(r, c), V.scale(u, s));
  const u2 = V.sub(V.scale(u, c), V.scale(r, s));
  r = r2; u = u2;
  out[0] = r[0]; out[1] = u[0]; out[2] = -f[0]; out[3] = 0;
  out[4] = r[1]; out[5] = u[1]; out[6] = -f[1]; out[7] = 0;
  out[8] = r[2]; out[9] = u[2]; out[10] = -f[2]; out[11] = 0;
  out[12] = -V.dot(r, eye); out[13] = -V.dot(u, eye); out[14] = V.dot(f, eye); out[15] = 1;
  return out;
}

export function composeBasis(out, forward, position, scale = 1, roll = 0) {
  const x = V.norm(forward);
  let y = V.sub([0, 1, 0], V.scale(x, x[1]));
  if (V.len(y) < 0.001) y = [0, 0, 1];
  y = V.norm(y);
  let z = V.norm(V.cross(x, y));
  const c = Math.cos(roll), s = Math.sin(roll);
  const y2 = V.add(V.scale(y, c), V.scale(z, s));
  const z2 = V.sub(V.scale(z, c), V.scale(y, s));
  out[0] = x[0] * scale; out[1] = x[1] * scale; out[2] = x[2] * scale; out[3] = 0;
  out[4] = y2[0] * scale; out[5] = y2[1] * scale; out[6] = y2[2] * scale; out[7] = 0;
  out[8] = z2[0] * scale; out[9] = z2[1] * scale; out[10] = z2[2] * scale; out[11] = 0;
  out[12] = position[0]; out[13] = position[1]; out[14] = position[2]; out[15] = 1;
  return out;
}

export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function transformDir(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ];
}

export function cameraAngles(position, target) {
  const f = V.norm(V.sub(target, position));
  return { yaw: Math.atan2(f[0], -f[2]), pitch: Math.asin(clamp(f[1], -1, 1)) };
}

export function forwardFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export function basisFromAngles(yaw, pitch) {
  const f = forwardFromAngles(yaw, pitch);
  const r = V.norm([Math.cos(yaw), 0, Math.sin(yaw)]);
  const u = V.norm(V.cross(r, f));
  return { forward: f, right: r, up: u };
}

export function frustumPlanes(m) {
  const rows = [
    [m[0], m[4], m[8], m[12]],
    [m[1], m[5], m[9], m[13]],
    [m[2], m[6], m[10], m[14]],
    [m[3], m[7], m[11], m[15]],
  ];
  const raw = [
    rows[3].map((v, i) => v + rows[0][i]),
    rows[3].map((v, i) => v - rows[0][i]),
    rows[3].map((v, i) => v + rows[1][i]),
    rows[3].map((v, i) => v - rows[1][i]),
    rows[3].map((v, i) => v + rows[2][i]),
    rows[3].map((v, i) => v - rows[2][i]),
  ];
  return raw.map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  });
}

export function outsideFrustum(planes, center, radius) {
  for (const p of planes) {
    if (p[0] * center[0] + p[1] * center[1] + p[2] * center[2] + p[3] < -radius) return true;
  }
  return false;
}

export function catmull(points, t) {
  const n = points.length;
  const u = ((t % 1) + 1) % 1 * n;
  const i = Math.floor(u);
  const f = u - i;
  const p0 = points[(i - 1 + n) % n], p1 = points[i % n];
  const p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * f +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * f * f * f);
  }
  return out;
}
