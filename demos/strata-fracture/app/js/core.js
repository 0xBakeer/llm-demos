/* ============================================================
   core.js — vector/matrix math, noise, WebGL2 helpers
   ============================================================ */

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInOut = t => { t = clamp(t, 0, 1); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

/* ---------- vec3 (plain arrays) ---------- */
export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const vlen = a => Math.hypot(a[0], a[1], a[2]);
export const vdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const vnorm = a => {
  const l = vlen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const vlerp = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const vcopy = a => [a[0], a[1], a[2]];

/* ---------- mat4 (Float32Array, column-major) ---------- */
export function m4ident() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
export function m4persp(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) * nf; m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}
export function m4ortho(l, r, b, t, n, f) {
  const m = new Float32Array(16);
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b);
  m[14] = -(f + n) / (f - n); m[15] = 1;
  return m;
}
export function m4lookAt(eye, target, up) {
  const z = vnorm(vsub(eye, target));
  const x = vnorm(vcross(up, z));
  const y = vcross(z, x);
  const m = new Float32Array(16);
  m[0] = x[0]; m[1] = y[0]; m[2] = z[0];
  m[4] = x[1]; m[5] = y[1]; m[6] = z[1];
  m[8] = x[2]; m[9] = y[2]; m[10] = z[2];
  m[12] = -vdot(x, eye); m[13] = -vdot(y, eye); m[14] = -vdot(z, eye);
  m[15] = 1;
  return m;
}
export function m4mul(a, b) { // a * b
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] =
      a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
      a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function m4invert(m) {
  const o = new Float32Array(16);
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
  if (!det) return o;
  det = 1 / det;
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
export function m4xformPoint(m, p) {
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  const iw = w ? 1 / w : 1;
  return [
    (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) * iw,
    (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) * iw,
    (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) * iw,
  ];
}
export function m4xformDir(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ];
}
export function m4model(pos, scale = [1, 1, 1], rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const m = new Float32Array(16);
  m[0] = c * scale[0]; m[2] = -s * scale[0];
  m[5] = scale[1];
  m[8] = s * scale[2]; m[10] = c * scale[2];
  m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2]; m[15] = 1;
  return m;
}

/* ---------- deterministic noise ---------- */
export function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm2(x, y, oct = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, y * f);
    f *= 2.03; amp *= 0.5;
  }
  return s;
}

/* ---------- WebGL2 helpers ---------- */
export function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`[shader:${label}] ${log}\n${src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n')}`);
  }
  return sh;
}
export function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, label + '.vert');
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, label + '.frag');
  const p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`[link:${label}] ${log}`);
  }
  const cache = new Map();
  return {
    prog: p,
    label,
    u(name) {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
      return cache.get(name);
    },
    use() { gl.useProgram(p); return this; },
  };
}
export function createBuffer(gl, target, data, usage = gl.STATIC_DRAW) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage);
  return b;
}
export function createVAO(setup) {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  setup();
  gl.bindVertexArray(null);
  return v;
}

/* ---------- geometry generators ---------- */
export function boxGeometry() {
  // unit box: x,z in [-0.5,0.5], y in [0,1]; 24 verts, 36 indices
  const pos = [], nrm = [], idx = [];
  const faces = [
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]],   // +y top
    [[0, -1, 0], [1, 0, 0], [0, 0, -1]], // -y bottom
    [[1, 0, 0], [0, 0, 1], [0, 1, 0]],   // +x
    [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], // -x
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],   // +z
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], // -z
  ];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of corners) {
      const p = [
        n[0] * 0.5 + u[0] * a * 0.5 + v[0] * b * 0.5,
        n[1] * 0.5 + u[1] * a * 0.5 + v[1] * b * 0.5 + 0.5,
        n[2] * 0.5 + u[2] * a * 0.5 + v[2] * b * 0.5,
      ];
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0], n[1], n[2]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
}

export function cylinderGeometry(segs = 14) {
  // unit cylinder radius 0.5, y in [0,1], capped
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5;
    pos.push(cx, 0, cz); nrm.push(cx * 2, 0, cz * 2);
    pos.push(cx, 1, cz); nrm.push(cx * 2, 0, cz * 2);
  }
  for (let i = 0; i < segs; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
  // caps
  const capBase = pos.length / 3;
  pos.push(0, 1, 0); nrm.push(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5); nrm.push(0, 1, 0);
  }
  for (let i = 0; i < segs; i++) idx.push(capBase, capBase + 1 + i, capBase + 2 + i);
  const capBase2 = pos.length / 3;
  pos.push(0, 0, 0); nrm.push(0, -1, 0);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5); nrm.push(0, -1, 0);
  }
  for (let i = 0; i < segs; i++) idx.push(capBase2, capBase2 + 2 + i, capBase2 + 1 + i);
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
}

export function sphereGeometry(segs = 22, rings = 15) {
  const pos = [], nrm = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s <= segs; s++) {
      const th = (s / segs) * Math.PI * 2;
      const x = Math.sin(phi) * Math.cos(th);
      const y = Math.cos(phi);
      const z = Math.sin(phi) * Math.sin(th);
      pos.push(x * 0.5, y * 0.5, z * 0.5);
      nrm.push(x, y, z);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < segs; s++) {
    const a = r * (segs + 1) + s, b = a + segs + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
}

/* ---------- misc geometry tests ---------- */
export function closestPointOnSegment(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = ab2 > 1e-9 ? (apx * abx + apy * aby + apz * abz) / ab2 : 0;
  t = clamp(t, 0, 1);
  return [a[0] + abx * t, a[1] + aby * t, a[2] + abz * t];
}
export function segSegDist(p1, p2, q1, q2) {
  // approximate: sample-based min distance (good enough for cut tests)
  let best = Infinity;
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = vlerp(p1, p2, t);
    const cp = closestPointOnSegment(p, q1, q2);
    const d = vdist(p, cp);
    if (d < best) best = d;
  }
  return best;
}
export function raySegDist(ro, rd, a, b) {
  // min distance between ray (ro,rd) and segment a-b, returns {d, t}
  const u = vsub(b, a);
  const w0 = vsub(ro, a);
  const A = vdot(rd, rd), B = vdot(rd, u), C = vdot(u, u);
  const D = vdot(rd, w0), E = vdot(u, w0);
  const denom = A * C - B * B;
  let t = Math.abs(denom) > 1e-8 ? (B * E - C * D) / denom : 0;
  let s = A > 1e-8 ? (B * t + D) / A : 0;
  s = clamp(s, 0, 1); t = Math.max(t, 0);
  const pc = [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t];
  const ps = [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s];
  return { d: vdist(pc, ps), t, point: pc };
}