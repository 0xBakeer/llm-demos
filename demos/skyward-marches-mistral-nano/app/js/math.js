// Small, dependency-free vector and matrix helpers for The Skyward Marches.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  length: (a) => Math.hypot(a[0], a[1], a[2]),
  normalize: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
};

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

export function lookAt(out, eye, target, up = [0, 1, 0]) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function invert(out, m) {
  // Pivoted Gauss-Jordan elimination on a row-major copy of the matrix.
  const a = Array.from({ length: 4 }, (_, row) =>
    Array.from({ length: 4 }, (_, col) => m[col * 4 + row]));
  const inv = Array.from({ length: 4 }, (_, row) =>
    Array.from({ length: 4 }, (_, col) => row === col ? 1 : 0));
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let row = col + 1; row < 4; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      [a[col], a[pivot]] = [a[pivot], a[col]];
      [inv[col], inv[pivot]] = [inv[pivot], inv[col]];
    }
    const divisor = a[col][col];
    for (let j = 0; j < 4; j++) {
      a[col][j] /= divisor;
      inv[col][j] /= divisor;
    }
    for (let row = 0; row < 4; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = 0; j < 4; j++) {
        a[row][j] -= factor * a[col][j];
        inv[row][j] -= factor * inv[col][j];
      }
    }
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) out[col * 4 + row] = inv[row][col];
  }
  return out;
}

// Compose a transform from three basis vectors and a translation.
export function compose(out, xAxis, yAxis, zAxis, translation, scale = 1) {
  out[0] = xAxis[0] * scale; out[1] = xAxis[1] * scale; out[2] = xAxis[2] * scale; out[3] = 0;
  out[4] = yAxis[0] * scale; out[5] = yAxis[1] * scale; out[6] = yAxis[2] * scale; out[7] = 0;
  out[8] = zAxis[0] * scale; out[9] = zAxis[1] * scale; out[10] = zAxis[2] * scale; out[11] = 0;
  out[12] = translation[0]; out[13] = translation[1]; out[14] = translation[2]; out[15] = 1;
  return out;
}

export function boxMatrix(out, x, y, z, sx, sy, sz, yaw = 0, pitch = 0, roll = 0) {
  const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Ry(yaw) * Rz(pitch) * Rx(roll), applied to each local basis vector.
  const rotate = (v) => {
    const x1 = v[0];
    const y1 = v[1] * cr - v[2] * sr;
    const z1 = v[1] * sr + v[2] * cr;
    const x2 = x1 * cp - y1 * sp;
    const y2 = x1 * sp + y1 * cp;
    return [x2 * cosYaw + z1 * sinYaw, y2, -x2 * sinYaw + z1 * cosYaw];
  };
  const xAxis = rotate([1, 0, 0]);
  const yAxis = rotate([0, 1, 0]);
  const zAxis = rotate([0, 0, 1]);
  out[0] = xAxis[0] * sx; out[1] = xAxis[1] * sx; out[2] = xAxis[2] * sx; out[3] = 0;
  out[4] = yAxis[0] * sy; out[5] = yAxis[1] * sy; out[6] = yAxis[2] * sy; out[7] = 0;
  out[8] = zAxis[0] * sz; out[9] = zAxis[1] * sz; out[10] = zAxis[2] * sz; out[11] = 0;
  out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
  return out;
}

export function frustumPlanes(m) {
  const planes = [];
  const rows = [
    [m[3], m[7], m[11], m[15]],
    [m[2], m[6], m[10], m[14]],
    [m[1], m[5], m[9], m[13]],
  ];
  // Extract the six planes directly from the column-major view-projection.
  planes.push([
    m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12],
  ]);
  planes.push([
    m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12],
  ]);
  planes.push([
    m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13],
  ]);
  planes.push([
    m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13],
  ]);
  planes.push([
    m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14],
  ]);
  planes.push([
    m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14],
  ]);
  return planes.map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  });
}

export function sphereVisible(planes, center, radius) {
  for (const p of planes) {
    if (p[0] * center[0] + p[1] * center[1] + p[2] * center[2] + p[3] < -radius) return false;
  }
  return true;
}

export function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function catmullVec(a, b, c, d, t) {
  return [catmull(a[0], b[0], c[0], d[0], t), catmull(a[1], b[1], c[1], d[1], t), catmull(a[2], b[2], c[2], d[2], t)];
}
