// mathlib.js — minimal linear algebra (column-major, WebGL friendly)

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function m4Ident() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function m4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

export function m4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function m4Ortho(l, r, b, t, n, f) {
  const m = new Float32Array(16);
  m[0] = 2 / (r - l);
  m[5] = 2 / (t - b);
  m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l);
  m[13] = -(t + b) / (t - b);
  m[14] = -(f + n) / (f - n);
  m[15] = 1;
  return m;
}

export function m4LookAt(eye, target, up) {
  const z = norm3([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  const m = new Float32Array(16);
  m[0] = x[0]; m[1] = y[0]; m[2] = z[0]; m[3] = 0;
  m[4] = x[1]; m[5] = y[1]; m[6] = z[1]; m[7] = 0;
  m[8] = x[2]; m[9] = y[2]; m[10] = z[2]; m[11] = 0;
  m[12] = -dot3(x, eye);
  m[13] = -dot3(y, eye);
  m[14] = -dot3(z, eye);
  m[15] = 1;
  return m;
}

// Rigid transform from an orthonormal basis (columns x,y,z) + translation.
export function m4FromBasis(x, y, z, t) {
  const m = new Float32Array(16);
  m[0] = x[0]; m[1] = x[1]; m[2] = x[2]; m[3] = 0;
  m[4] = y[0]; m[5] = y[1]; m[6] = y[2]; m[7] = 0;
  m[8] = z[0]; m[9] = z[1]; m[10] = z[2]; m[11] = 0;
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
}

export function m4MulPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

// Full clip-space transform (returns x,y,z,w).
export function m4MulClip(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * p[3],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * p[3],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * p[3],
    m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] * p[3],
  ];
}

// 4×4 matrix inverse (column-major), Gauss–Jordan with partial pivoting.
export function m4Invert(m) {
  // augmented [m | I], stored row-major: aug[r*8 + j]
  const aug = new Float64Array(32);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) aug[r * 8 + c] = m[c * 4 + r];
    aug[r * 8 + 4 + r] = 1;
  }
  for (let c = 0; c < 4; c++) {
    let piv = c;
    for (let r = c + 1; r < 4; r++) {
      if (Math.abs(aug[r * 8 + c]) > Math.abs(aug[piv * 8 + c])) piv = r;
    }
    if (Math.abs(aug[piv * 8 + c]) < 1e-12) return new Float64Array(16);
    if (piv !== c) {
      for (let j = 0; j < 8; j++) {
        const tmp = aug[c * 8 + j];
        aug[c * 8 + j] = aug[piv * 8 + j];
        aug[piv * 8 + j] = tmp;
      }
    }
    const pv = aug[c * 8 + c];
    for (let j = 0; j < 8; j++) aug[c * 8 + j] /= pv;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = aug[r * 8 + c];
      if (f === 0) continue;
      for (let j = 0; j < 8; j++) aug[r * 8 + j] -= f * aug[c * 8 + j];
    }
  }
  const out = new Float64Array(16);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      out[c * 4 + r] = aug[r * 8 + 4 + c];
  return out;
}

// Rodrigues rotation of vector v about unit axis k by angle a.
export function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const d = dot3(k, v);
  const cx = cross3(k, v);
  return [
    v[0] * c + cx[0] * s + k[0] * d * (1 - c),
    v[1] * c + cx[1] * s + k[1] * d * (1 - c),
    v[2] * c + cx[2] * s + k[2] * d * (1 - c),
  ];
}