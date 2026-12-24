import * as THREE from './three.js';

// ---------------------------------------------------------------------------
// Pelagic Sea Drake — an Eastern dragon / betta fish hybrid sculpture.
// Vertices are authored in a rest spine frame and displaced entirely on the
// GPU by a shared spine texture + traveling waves. update(t) sets one uniform;
// no geometry is rebuilt per frame.
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const bez = (p0, p1, p2, p3, t) => {
  const s = 1 - t, a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]
  ];
};

// ---- Rest spine: elongated S rising into an open curled tail ---------------
const NS = 256;
const ARC = 5.95;
const baseP = new Float32Array(NS * 3);
const baseT = new Float32Array(NS * 3);
{
  let x = -2.30, y = 0.02;
  const ds = ARC / (NS - 1);
  for (let i = 0; i < NS; i++) {
    const u = i / (NS - 1);
    const q = clamp((u - 0.72) / 0.28, 0, 1);
    const phi = -0.78 * Math.cos(TAU * 1.05 * u - 0.10)
              + 0.10 * Math.sin(TAU * 2.10 * u + 0.40)
              + 4.10 * Math.pow(q, 1.50);
    const z = 0.30 * Math.cos(TAU * 0.60 * u + 0.30) - 0.06;
    baseP[i * 3] = x; baseP[i * 3 + 1] = y; baseP[i * 3 + 2] = z;
    if (i < NS - 1) { x += ds * Math.cos(phi); y += ds * Math.sin(phi); }
  }
  for (let i = 0; i < NS; i++) {
    const a = Math.max(0, i - 1), b = Math.min(NS - 1, i + 1);
    const t = norm([
      baseP[b * 3] - baseP[a * 3],
      baseP[b * 3 + 1] - baseP[a * 3 + 1],
      baseP[b * 3 + 2] - baseP[a * 3 + 2]
    ]);
    baseT[i * 3] = t[0]; baseT[i * 3 + 1] = t[1]; baseT[i * 3 + 2] = t[2];
  }
}

function frameAt(u) {
  const x = clamp(u, 0, 1) * (NS - 1);
  const i = Math.min(NS - 2, Math.floor(x)), f = x - i;
  const P = [
    mix(baseP[i * 3], baseP[(i + 1) * 3], f),
    mix(baseP[i * 3 + 1], baseP[(i + 1) * 3 + 1], f),
    mix(baseP[i * 3 + 2], baseP[(i + 1) * 3 + 2], f)
  ];
  const T = norm([
    mix(baseT[i * 3], baseT[(i + 1) * 3], f),
    mix(baseT[i * 3 + 1], baseT[(i + 1) * 3 + 1], f),
    mix(baseT[i * 3 + 2], baseT[(i + 1) * 3 + 2], f)
  ]);
  const D = norm(cross([0, 0, 1], T));
  const L = norm(cross(T, D));
  return { P, T, D, L };
}

const spineData = new Float32Array(NS * 4);
for (let i = 0; i < NS; i++) {
  spineData[i * 4] = baseP[i * 3];
  spineData[i * 4 + 1] = baseP[i * 3 + 1];
  spineData[i * 4 + 2] = baseP[i * 3 + 2];
  spineData[i * 4 + 3] = 0;
}
const spineTex = new THREE.DataTexture(spineData, NS, 1, THREE.RGBAFormat, THREE.FloatType);
spineTex.minFilter = THREE.NearestFilter;
spineTex.magFilter = THREE.NearestFilter;
spineTex.wrapS = THREE.ClampToEdgeWrapping;
spineTex.wrapT = THREE.ClampToEdgeWrapping;
spineTex.needsUpdate = true;

function bodyRadius(u) {
  const shoulder = 0.66 + 0.34 * smoothstep(0.0, 0.16, u);
  return 0.235 * Math.pow(Math.max(0, 1 - u), 0.70) * shoulder + 0.004;
}

// ---- Batched geometry builder (rest world -> spine-local attributes) -------
class Batch {
  constructor() {
    this.pos = []; this.u = []; this.data = [];
    this.mat = []; this.extra = []; this.idx = [];
  }
  v(p, u, data, mat, extra) {
    const id = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.u.push(u);
    this.data.push(data[0], data[1], data[2], data[3]);
    this.mat.push(mat);
    this.extra.push(extra ? extra[0] : 0, extra ? extra[1] : 0,
                    extra ? extra[2] : 0, extra ? extra[3] : 0);
    return id;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geometry() {
    const nv = this.u.length;
    const nrm = new Float32Array(nv * 3);
    for (let k = 0; k < this.idx.length; k += 3) {
      const a = this.idx[k], b = this.idx[k + 1], c = this.idx[k + 2];
      const e1 = [
        this.pos[b * 3] - this.pos[a * 3],
        this.pos[b * 3 + 1] - this.pos[a * 3 + 1],
        this.pos[b * 3 + 2] - this.pos[a * 3 + 2]
      ];
      const e2 = [
        this.pos[c * 3] - this.pos[a * 3],
        this.pos[c * 3 + 1] - this.pos[a * 3 + 1],
        this.pos[c * 3 + 2] - this.pos[a * 3 + 2]
      ];
      const n = cross(e1, e2);
      for (const id of [a, b, c]) {
        nrm[id * 3] += n[0]; nrm[id * 3 + 1] += n[1]; nrm[id * 3 + 2] += n[2];
      }
    }
    const local = new Float32Array(nv * 3);
    const nlocal = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const f = frameAt(this.u[i]);
      const d = [
        this.pos[i * 3] - f.P[0],
        this.pos[i * 3 + 1] - f.P[1],
        this.pos[i * 3 + 2] - f.P[2]
      ];
      local[i * 3] = dot(d, f.D);
      local[i * 3 + 1] = dot(d, f.L);
      local[i * 3 + 2] = dot(d, f.T);
      const nn = norm([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]);
      nlocal[i * 3] = dot(nn, f.D);
      nlocal[i * 3 + 1] = dot(nn, f.L);
      nlocal[i * 3 + 2] = dot(nn, f.T);
    }
    const g = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(local, 3);
    g.setAttribute('position', posAttr);
    g.setAttribute('aLocal', posAttr);
    g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(this.u), 1));
    g.setAttribute('aNLocal', new THREE.BufferAttribute(nlocal, 3));
    g.setAttribute('aData', new THREE.BufferAttribute(new Float32Array(this.data), 4));
    g.setAttribute('aExtra', new THREE.BufferAttribute(new Float32Array(this.extra), 4));
    g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(this.mat), 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function addTube(batch, pts, radii, uVals, mat, dataFn, extraFn, sides = 6) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const T = norm(sub(next, prev));
    const ref = Math.abs(T[2]) < 0.85 ? [0, 0, 1] : [0, 1, 0];
    const A = norm(cross(ref, T)), B = norm(cross(T, A));
    const u = Array.isArray(uVals) ? uVals[i] : uVals;
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const ang = TAU * j / sides;
      const p = add(pts[i], add(mul(A, Math.cos(ang) * radii[i]),
                                mul(B, Math.sin(ang) * radii[i])));
      ring.push(batch.v(p, u, dataFn ? dataFn(i, j, u) : [u, j / sides, 0, 0],
                        mat, extraFn ? extraFn(i, j, u) : null));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const j2 = (j + 1) % sides;
      batch.quad(rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]);
    }
  }
}

function addPlate(batch, corners, center, u, dataCorner, dataCenter, mat) {
  const ids = corners.map((p) => batch.v(p, u, dataCorner, mat, null));
  const cid = batch.v(center, u, dataCenter, mat, null);
  const radial = norm(sub(center, frameAt(u).P));
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    const n = cross(sub(corners[k2], corners[k]), sub(center, corners[k]));
    if (dot(n, radial) >= 0) batch.tri(ids[k], ids[k2], cid);
    else batch.tri(ids[k], cid, ids[k2]);
  }
}

function addGlow(batch, center, size, tint, intensity, u, phase, speed) {
  const f = frameAt(u);
  const A = mul(f.T, size), B = mul(f.D, size);
  const c = [
    add(center, add(mul(A, -1), mul(B, -1))),
    add(center, add(mul(A,  1), mul(B, -1))),
    add(center, add(mul(A,  1), mul(B,  1))),
    add(center, add(mul(A, -1), mul(B,  1)))
  ];
  const uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const base = batch.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    batch.v(c[i], u, [uv[i][0], uv[i][1], tint, intensity], 6, [phase, speed, 0, 0]);
  }
  batch.quad(base, base + 1, base + 2, base + 3);
}

// ---- Head local frame: faces LEFT and slightly toward the +Z camera --------
const hf = frameAt(0);
const F = norm(add(mul(hf.T, -1), [0, 0, 0.25]));
const U = norm(sub(hf.D, mul(F, dot(hf.D, F))));
const S = norm(cross(U, F));       // camera-facing lateral axis
const S2 = mul(S, -1);             // (F, U, S2) is right-handed
const H = (f, s, up) => add(hf.P, add(mul(F, f), add(mul(S, s), mul(U, up))));
const H2 = (f, s, up) => add(hf.P, add(mul(F, f), add(mul(S2, s), mul(U, up))));

function buildBody(opaque, glow) {
  const NU = 196, NV = 28, U0 = 0.028, U1 = 0.996;
  const grid = [];
  for (let i = 0; i <= NU; i++) {
    const u = mix(U0, U1, i / NU);
    const f = frameAt(u);
    const r = bodyRadius(u);
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const th = TAU * j / NV;
      const c = Math.cos(th), s = Math.sin(th);
      const dorsal = Math.max(0, c), ventral = Math.max(0, -c);
      let rd = r * (1.03 + 0.12 * Math.pow(dorsal, 3) - 0.06 * Math.pow(ventral, 2));
      let rl = r * (0.82 + 0.05 * s * s);
      rd += 0.014 * Math.pow(dorsal, 8) * (0.55 + 0.45 * Math.sin(u * 105));
      const relief = 0.003 * Math.sin(u * 168 + th * 9) * Math.sin(th * 13);
      rd += relief; rl += relief * 0.5;
      const p = add(f.P, add(mul(f.D, rd * c), mul(f.L, rl * s)));
      row.push(opaque.v(p, u, [u, j / NV, 0, 0], 0, null));
    }
    grid.push(row);
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      opaque.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
    }
  }

  // Overlapping pearlescent flank scales with subtle raised centers
  for (let row = 0; row < 46; row++) {
    const u = 0.075 + row * 0.0172;
    if (u > 0.87) break;
    for (const side of [-1, 1]) {
      for (let col = 0; col < 2; col++) {
        const th = side * (0.55 + col * 0.52);
        const du = 0.0062, dt = 0.135;
        const pt = (uu, tt, off) => {
          const ff = frameAt(uu), rr = bodyRadius(uu);
          return add(ff.P, add(mul(ff.D, (rr * 1.05 + off) * Math.cos(tt)),
                               mul(ff.L, (rr * 0.85 + off) * Math.sin(tt))));
        };
        const corners = [
          pt(u - du, th, 0.003), pt(u, th + dt, 0.003),
          pt(u + du, th, 0.003), pt(u, th - dt, 0.003)
        ];
        addPlate(opaque, corners, pt(u, th, 0.008), u,
                 [0, 0, 1, 1], [0.5, 0.5, 0, 1], 1);
      }
    }
  }

  // Segmented pale pearlescent belly scutes with gold seams
  const NB = 42;
  for (let k = 0; k < NB; k++) {
    const u = 0.055 + k * 0.0185;
    if (u > 0.83) break;
    const du = 0.0058, seg = 5;
    const stripA = [], stripB = [], stripC = [];
    for (let j = 0; j <= seg; j++) {
      const th = Math.PI - 0.58 + (1.16 * j) / seg;
      const pt = (uu, off) => {
        const f = frameAt(uu), r = bodyRadius(uu);
        return add(f.P, add(mul(f.D, (r * 1.05 + off) * Math.cos(th)),
                            mul(f.L, (r * 0.85 + off) * Math.sin(th))));
      };
      stripA.push(opaque.v(pt(u - du, 0.003), u, [0, 0, 0.75, 1], 1, null));
      stripB.push(opaque.v(pt(u, 0.008), u, [0.5, 0.5, 0.0, 1], 1, null));
      stripC.push(opaque.v(pt(u + du, 0.003), u, [0, 0, 0.75, 1], 1, null));
    }
    for (let j = 0; j < seg; j++) {
      opaque.quad(stripA[j], stripA[j + 1], stripB[j + 1], stripB[j]);
      opaque.quad(stripB[j], stripB[j + 1], stripC[j + 1], stripC[j]);
    }
  }

  // Twin gold lateral lines + luminous beads
  for (const side of [-1, 1]) {
    const pts = [], rad = [], us = [];
    for (let i = 0; i <= 60; i++) {
      const u = mix(0.045, 0.90, i / 60);
      us.push(u);
      const f = frameAt(u), r = bodyRadius(u);
      pts.push(add(f.P, add(mul(f.D, r * 0.05), mul(f.L, side * r * 0.86))));
      rad.push(0.0052 * (1 - 0.45 * u));
    }
    addTube(opaque, pts, rad, us, 2, null, null, 5);
    for (let i = 0; i < 22; i++) {
      const u = mix(0.08, 0.86, i / 21);
      const f = frameAt(u), r = bodyRadius(u);
      addGlow(glow, add(f.P, mul(f.L, side * r * 0.88)),
              0.022 + 0.008 * (1 - u), 0.35, 0.55, u, i * 1.7, 1.6);
    }
  }

  // Gold-tipped dorsal ridge finlets
  for (let k = 0; k < 34; k++) {
    const u = 0.06 + k * 0.0244;
    if (u > 0.88) break;
    const f = frameAt(u), r = bodyRadius(u);
    const base = add(f.P, mul(f.D, r * 1.0));
    const mid = add(base, add(mul(f.D, 0.036), mul(f.T, 0.022)));
    const tip = add(base, add(mul(f.D, 0.068 * (1 - u * 0.4)), mul(f.T, 0.052)));
    addTube(opaque, [base, mid, tip], [0.011, 0.007, 0.0015], u, 2, null, null, 4);
    if (k % 2 === 0) addGlow(glow, tip, 0.018, 0.15, 0.40, u, k, 2.1);
  }
}

function buildHead(opaque, silk, glow) {
  const prof = [
    [-0.13, 0.145, 0.155,  0.00],
    [ 0.00, 0.190, 0.195,  0.02],
    [ 0.12, 0.220, 0.215,  0.05],
    [ 0.25, 0.205, 0.200,  0.05],
    [ 0.38, 0.155, 0.150,  0.01],
    [ 0.54, 0.118, 0.115, -0.01],
    [ 0.68, 0.112, 0.098,  0.00],
    [ 0.78, 0.128, 0.082,  0.020],
    [ 0.86, 0.072, 0.055, -0.005]
  ];
  const skull = (f) => {
    for (let i = 0; i < prof.length - 1; i++) {
      if (f <= prof[i + 1][0] || i === prof.length - 2) {
        const t = smoothstep(prof[i][0], prof[i + 1][0], f);
        return [
          mix(prof[i][1], prof[i + 1][1], t),
          mix(prof[i][2], prof[i + 1][2], t),
          mix(prof[i][3], prof[i + 1][3], t)
        ];
      }
    }
    return prof[prof.length - 1].slice(1);
  };

  // Sculpted upper skull and muzzle (right-handed (F, U, S2) loft)
  const NF = 36, NV = 26;
  const grid = [];
  for (let i = 0; i <= NF; i++) {
    const f = mix(-0.13, 0.86, i / NF);
    const [w, h, up] = skull(f);
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const th = TAU * j / NV;
      const c = Math.cos(th), s = Math.sin(th);
      const su = Math.sign(c) * Math.pow(Math.abs(c), 0.82) * h;
      const ss = Math.sign(s) * Math.pow(Math.abs(s), 0.90) * w;
      let bump = 0;
      // pronounced brow ridge over the eye socket
      bump += 0.038 * Math.exp(-Math.pow((f - 0.27) / 0.11, 2))
            * Math.pow(Math.max(0, c), 3)
            * Math.exp(-Math.pow((Math.abs(s) - 0.72) / 0.34, 2));
      // cheek bone / gill plate flare
      bump += 0.028 * Math.exp(-Math.pow((f - 0.14) / 0.12, 2))
            * Math.exp(-Math.pow((Math.abs(s) - 0.95) / 0.28, 2));
      // nostril flare
      bump += 0.020 * Math.exp(-Math.pow((f - 0.74) / 0.05, 2))
            * Math.exp(-Math.pow((Math.abs(c) - 0.55) / 0.35, 2)) * Math.max(0, s);
      row.push(opaque.v(H2(f, ss + s * bump, su + up + c * bump), 0,
                        [f / 0.86, j / NV, 0, 0], 1, null));
    }
    grid.push(row);
  }
  for (let i = 0; i < NF; i++) {
    for (let j = 0; j < NV; j++) {
      opaque.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
    }
  }

  // Gold brow crests tracing each eye socket back toward the antlers
  for (const side of [-1, 1]) {
    const brow = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      brow.push(H(mix(0.36, -0.06, t), side * mix(0.16, 0.14, t),
                  mix(0.13, 0.22, t) + 0.03 * Math.sin(t * Math.PI)));
    }
    addTube(opaque, brow, brow.map((_, i) => mix(0.006, 0.012, i / 10)), 0, 2,
            () => [0.8, 0, 0, 0], null, 5);
  }

  // Lower jaw, slightly parted, with a subtle breathing motion
  const NJ = 20, NVJ = 18;
  const jaw = [];
  for (let i = 0; i <= NJ; i++) {
    const t = i / NJ;
    const f = mix(0.10, 0.82, t);
    const [w, h] = skull(f);
    const row = [];
    for (let j = 0; j <= NVJ; j++) {
      const th = TAU * j / NVJ;
      const c = Math.cos(th), s = Math.sin(th);
      const jw = w * (0.85 - 0.10 * t);
      const jh = h * (0.40 - 0.12 * t);
      const up = -0.068 - 0.036 * smoothstep(0.1, 0.82, f);
      const p = H2(f, s * jw, Math.sign(c) * Math.pow(Math.abs(c), 0.85) * jh + up);
      row.push(opaque.v(p, 0, [f / 0.86, j / NVJ, 0, 0], 1,
                        [0.006 * t, 0.0, -1.0, 0.0]));
    }
    jaw.push(row);
  }
  for (let i = 0; i < NJ; i++) {
    for (let j = 0; j < NVJ; j++) {
      opaque.quad(jaw[i][j], jaw[i][j + 1], jaw[i + 1][j + 1], jaw[i + 1][j]);
    }
  }

  // Dark maw interior
  const mawPts = [], mawR = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    mawPts.push(H(mix(0.18, 0.76, t), 0, -0.045 - 0.018 * t));
    mawR.push(0.052 * (1 - 0.65 * t));
  }
  addTube(opaque, mawPts, mawR, 0, 4, null, null, 8);

  // Pearlescent fangs, nostrils and gold rims
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const f = 0.58 + k * 0.062;
      const len = 0.040 - 0.005 * k;
      addTube(opaque,
              [H(f, side * (0.080 - 0.010 * k), -0.025),
               H(f + 0.008, side * (0.078 - 0.010 * k), -0.025 - len)],
              [0.010, 0.001], 0, 1, () => [0, 0, 0.2, 1], null, 5);
    }
    const np = H(0.735, side * 0.068, 0.056);
    const ring = [];
    for (let j = 0; j <= 10; j++) {
      const a = TAU * j / 10;
      ring.push(add(np, add(mul(F, Math.cos(a) * 0.017), mul(U, Math.sin(a) * 0.013))));
    }
    addTube(opaque, ring, ring.map(() => 0.0040), 0, 2, null, null, 4);
    addGlow(glow, np, 0.022, 0.3, 0.50, 0, side * 1.2, 1.5);
  }

  // Luminous almond eyes set proud of the skull + gold eyelid ridges
  for (const side of [-1, 1]) {
    const eyeC = H(0.260, side * 0.215, 0.082);
    const ER = 12, ES = 16;
    const eg = [];
    for (let i = 0; i <= ER; i++) {
      const lat = -1 + 2 * i / ER;
      const rr = Math.sqrt(Math.max(0, 1 - lat * lat));
      const row = [];
      for (let j = 0; j <= ES; j++) {
        const a = TAU * j / ES;
        const ex = Math.cos(a) * rr, ey = Math.sin(a) * rr;
        const p = add(eyeC, add(mul(F, ex * 0.086),
                        add(mul(U, ey * 0.056), mul(S, side * lat * 0.048))));
        row.push(opaque.v(p, 0, [ex, ey, 0, side], 3, null));
      }
      eg.push(row);
    }
    for (let i = 0; i < ER; i++) {
      for (let j = 0; j < ES; j++) {
        if (side > 0) opaque.quad(eg[i][j], eg[i + 1][j], eg[i + 1][j + 1], eg[i][j + 1]);
        else opaque.quad(eg[i][j], eg[i][j + 1], eg[i + 1][j + 1], eg[i + 1][j]);
      }
    }
    const lid = [];
    for (let j = 0; j <= 18; j++) {
      const a = TAU * j / 18;
      lid.push(add(eyeC, add(mul(F, Math.cos(a) * 0.092),
                     add(mul(U, Math.sin(a) * 0.062), mul(S, side * 0.026)))));
    }
    addTube(opaque, lid, lid.map(() => 0.0070), 0, 2, null, null, 5);
    addGlow(glow, add(eyeC, mul(S, side * 0.050)),
            side > 0 ? 0.135 : 0.105, 0.80, side > 0 ? 1.05 : 0.70,
            0, side > 0 ? 0.4 : 1.9, 1.3);
  }

  // Crown of branching antlers
  for (const side of [-1, 1]) {
    const r0 = H(0.00, side * 0.105, 0.175);
    const r1 = H(-0.12, side * 0.17, 0.46);
    const r2 = H(-0.34, side * 0.25, 0.78);
    const r3 = H(-0.54, side * 0.31, 1.02);
    const beam = [];
    for (let i = 0; i <= 16; i++) beam.push(bez(r0, r1, r2, r3, i / 16));
    addTube(opaque, beam, beam.map((_, i) => mix(0.034, 0.004, i / 16)), 0, 2,
            (i) => [i / 16, 0, 0, 0], null, 6);
    addGlow(glow, r3, 0.036, 0.18, 0.70, 0, side * 2, 1.8);
    const tines = [
      [0.28, H(-0.06, side * 0.25, 0.66), H(0.06, side * 0.36, 0.88)],
      [0.52, H(-0.28, side * 0.34, 0.90), H(-0.16, side * 0.48, 1.12)],
      [0.75, H(-0.50, side * 0.38, 1.06), H(-0.42, side * 0.46, 1.24)]
    ];
    for (let k = 0; k < tines.length; k++) {
      const [t, mid, tip] = tines[k];
      const base = bez(r0, r1, r2, r3, t);
      const pts = [];
      for (let i = 0; i <= 7; i++) pts.push(bez(base, base, mid, tip, i / 7));
      addTube(opaque, pts, pts.map((_, i) => mix(0.018, 0.002, i / 7)), 0, 2,
              () => [0.7, 0, 0, 0], null, 5);
      addGlow(glow, tip, 0.026, 0.25, 0.60, 0, k * 1.4 + side, 2.0);
    }
  }

  // Long trailing whiskers and shorter brow barbels
  for (const side of [-1, 1]) {
    const w0 = H(0.68, side * 0.095, -0.040);
    const w1 = H(0.84, side * 0.19, -0.13);
    const w2 = H(0.32, side * 0.38, -0.34);
    const w3 = H(-0.52, side * 0.30, -0.16);
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const p = bez(w0, w1, w2, w3, i / 26);
      pts.push(p);
      if (i > 3 && i % 5 === 0) addGlow(glow, p, 0.022, 0.15, 0.70, 0, i + side, 1.7);
    }
    addTube(opaque, pts, pts.map((_, i) => mix(0.020, 0.002, i / 26)), 0, 2,
            (i) => [i / 26, 0, 0, 0],
            (i) => [0.080 * Math.pow(i / 26, 1.6), side * 1.3, -0.55, side * 0.85], 6);
    addGlow(glow, w3, 0.034, 0.55, 0.78, 0, side, 1.9);

    const b0 = H(0.28, side * 0.18, 0.15);
    const b1 = H(0.18, side * 0.28, 0.32);
    const b2 = H(-0.16, side * 0.36, 0.42);
    const b3 = H(-0.46, side * 0.32, 0.28);
    const bpts = [];
    for (let i = 0; i <= 16; i++) bpts.push(bez(b0, b1, b2, b3, i / 16));
    addTube(opaque, bpts, bpts.map((_, i) => mix(0.013, 0.0018, i / 16)), 0, 2,
            () => [0.6, 0, 0, 0],
            (i) => [0.050 * Math.pow(i / 16, 1.5), side * 2.1, 0.45, side * 0.7], 5);
  }

  // Gold-edged cheek / gill flares and an Eastern dragon chin beard
  for (const side of [-1, 1]) {
    const cheek = (a, s) => H(0.04 - 0.24 * s * s + 0.04 * a,
                              side * (0.18 + 0.18 * s + 0.12 * a * s),
                              -0.03 - 0.14 * s - 0.05 * a * s);
    const chg = [];
    for (let i = 0; i <= 5; i++) {
      const a = i / 5, row = [];
      for (let j = 0; j <= 6; j++) {
        const s = j / 6;
        row.push(silk.v(cheek(a, s), 0, [a * 8, s, a * 8, 0.35], 5,
                        [0.045 * s * s, a * 3 + side, -0.25, side * 0.9]));
      }
      chg.push(row);
    }
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 6; j++) silk.quad(chg[i][j], chg[i][j + 1], chg[i + 1][j + 1], chg[i + 1][j]);
    }
    for (let i = 0; i <= 5; i++) {
      const pts = [];
      for (let j = 0; j <= 5; j++) pts.push(cheek(i / 5, j / 5));
      addTube(opaque, pts, pts.map((_, j) => mix(0.005, 0.0012, j / 5)), 0, 2,
              () => [0.4, 0, 0, 0],
              (j) => [0.040 * Math.pow(j / 5, 1.6), i + side, -0.25, side * 0.9], 4);
    }
  }
  for (let k = -1; k <= 1; k++) {
    const b0 = H(0.10, k * 0.035, -0.155);
    const b1 = H(0.02, k * 0.055, -0.24);
    const b2 = H(-0.12, k * 0.08, -0.30);
    const b3 = H(-0.26, k * 0.10, -0.27);
    const pts = [];
    for (let i = 0; i <= 10; i++) pts.push(bez(b0, b1, b2, b3, i / 10));
    addTube(opaque, pts, pts.map((_, i) => mix(0.012, 0.0015, i / 10)), 0, 2,
            () => [0.5, 0, 0, 0],
            (i) => [0.035 * Math.pow(i / 10, 1.5), k * 1.3, -0.5, 0.5], 5);
    addGlow(glow, b3, 0.024, 0.25, 0.55, 0, k * 2, 1.8);
  }

  // Regal betta crown fan behind the skull
  const crown = (a, s) => H(mix(-0.02, -0.14, s) - 0.26 * s * s,
                            (a - 0.5) * 0.48 * (0.25 + 0.75 * s),
                            0.13 + 0.46 * s);
  const cg = [];
  for (let i = 0; i <= 7; i++) {
    const a = i / 7, row = [];
    for (let j = 0; j <= 8; j++) {
      const s = j / 8;
      row.push(silk.v(crown(a, s), 0, [a * 14, s, a * 14, 0.25], 5,
                      [0.045 * s * s, a * 5, 0.2, 0.95]));
    }
    cg.push(row);
  }
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 8; j++) silk.quad(cg[i][j], cg[i + 1][j], cg[i + 1][j + 1], cg[i][j + 1]);
  }
  for (let i = 0; i <= 7; i++) {
    const pts = [];
    for (let j = 0; j <= 6; j++) pts.push(crown(i / 7, j / 6));
    addTube(opaque, pts, pts.map((_, j) => mix(0.006, 0.0015, j / 6)), 0, 2,
            () => [0.3, 0, 0, 0],
            (j) => [0.04 * Math.pow(j / 6, 1.5), i * 0.8, 0.2, 0.95], 4);
    addGlow(glow, crown(i / 7, 1), 0.024, 0.45, 0.48, 0, i * 0.9, 1.9);
  }
}

function dorsalHeight(u) {
  const t = smoothstep(0.05, 0.19, u) * (1 - smoothstep(0.70, 0.90, u));
  const scallop = 0.74 + 0.26 * Math.pow(Math.abs(Math.sin(u * 15.0 + 0.4)), 0.65);
  return (0.055 + 0.24 * t) * scallop * (0.86 + 0.14 * Math.sin(u * 11 + 1));
}
function dorsalPt(u, s) {
  const f = frameAt(u), r = bodyRadius(u), h = dorsalHeight(u);
  return add(f.P, add(mul(f.D, r * 0.92 + h * s),
                add(mul(f.T, 0.85 * h * s * s),
                    mul(f.L, 0.085 * Math.sin(u * 14 + s * 2.5) * s))));
}
function ventralHeight(u) {
  const t = smoothstep(0.13, 0.28, u) * (1 - smoothstep(0.58, 0.86, u));
  const scallop = 0.76 + 0.24 * Math.pow(Math.abs(Math.sin(u * 13.0 + 0.9)), 0.65);
  return (0.050 + 0.29 * t) * scallop * (0.86 + 0.14 * Math.sin(u * 9 + 0.7));
}
function ventralPt(u, s) {
  const f = frameAt(u), r = bodyRadius(u), h = ventralHeight(u);
  return add(f.P, add(mul(f.D, -(r * 0.85 + h * s)),
                add(mul(f.T, 0.90 * h * s * s),
                    mul(f.L, 0.085 * Math.sin(u * 12 - s * 2) * s))));
}

function buildSails(opaque, silk, glow) {
  // Long dorsal silk sail with fine gold ray spines and gilded edge
  const ND = 116, NSpan = 8;
  const dg = [];
  for (let i = 0; i <= ND; i++) {
    const u = mix(0.055, 0.87, i / ND), row = [];
    for (let j = 0; j <= NSpan; j++) {
      const s = j / NSpan;
      row.push(silk.v(dorsalPt(u, s), u, [u * 30, s, u * 30, 0], 5,
                      [0.048 * s * s, u * 9 + s, 0.25, 0.96]));
    }
    dg.push(row);
  }
  for (let i = 0; i < ND; i++) {
    for (let j = 0; j < NSpan; j++) silk.quad(dg[i][j], dg[i][j + 1], dg[i + 1][j + 1], dg[i + 1][j]);
  }
  for (let k = 0; k <= 22; k++) {
    const u = mix(0.065, 0.865, k / 22);
    const pts = [];
    for (let j = 0; j <= 5; j++) pts.push(dorsalPt(u, j / 5));
    addTube(opaque, pts, pts.map((_, j) => mix(0.0038, 0.0010, j / 5)), u, 2,
            () => [u * 12, 0, 0, 0],
            (j) => [0.042 * Math.pow(j / 5, 1.8), u * 9 + j / 5, 0.25, 0.96], 4);
    if (k % 2 === 0) addGlow(glow, dorsalPt(u, 1), 0.019, 0.35, 0.40, u, k, 1.7);
  }
  const dEdge = [], dEdgeU = [];
  for (let i = 0; i <= 70; i++) {
    const u = mix(0.055, 0.87, i / 70);
    dEdge.push(dorsalPt(u, 1)); dEdgeU.push(u);
  }
  addTube(opaque, dEdge, dEdge.map(() => 0.0042), dEdgeU, 2, null,
          (i) => [0.042, i * 0.13, 0.25, 0.96], 4);

  // Sweeping ventral silk sail
  const NVel = 96, NVspan = 8;
  const vg = [];
  for (let i = 0; i <= NVel; i++) {
    const u = mix(0.15, 0.85, i / NVel), row = [];
    for (let j = 0; j <= NVspan; j++) {
      const s = j / NVspan;
      row.push(silk.v(ventralPt(u, s), u, [u * 28 + 3, s, u * 28 + 3, 0.15], 5,
                      [0.058 * s * s, u * 8 + 1.1, -0.18, 0.96]));
    }
    vg.push(row);
  }
  for (let i = 0; i < NVel; i++) {
    for (let j = 0; j < NVspan; j++) silk.quad(vg[i][j], vg[i][j + 1], vg[i + 1][j + 1], vg[i + 1][j]);
  }
  for (let k = 0; k <= 18; k++) {
    const u = mix(0.16, 0.84, k / 18);
    const pts = [];
    for (let j = 0; j <= 5; j++) pts.push(ventralPt(u, j / 5));
    addTube(opaque, pts, pts.map((_, j) => mix(0.0036, 0.0010, j / 5)), u, 2,
            () => [u * 11, 0, 0, 0],
            (j) => [0.052 * Math.pow(j / 5, 1.8), u * 8 + 1.1, -0.18, 0.96], 4);
  }
  const vEdge = [], vEdgeU = [];
  for (let i = 0; i <= 60; i++) {
    const u = mix(0.15, 0.85, i / 60);
    vEdge.push(ventralPt(u, 1)); vEdgeU.push(u);
  }
  addTube(opaque, vEdge, vEdge.map(() => 0.0040), vEdgeU, 2, null,
          (i) => [0.052, i * 0.14, -0.18, 0.96], 4);

  // Paired broad betta pectoral wings
  for (const side of [-1, 1]) {
    const wing = (a, s) => {
      const u = mix(0.10, 0.30, a);
      const f = frameAt(u), r = bodyRadius(u);
      const root = add(f.P, add(mul(f.D, -0.02), mul(f.L, side * r * 0.72)));
      const ruffle = 0.034 * Math.sin(a * 21 + s * 3.5) * s;
      return add(root, add(mul(f.L, side * 0.46 * s),
                     add(mul(f.D, -0.30 * s - 0.12 * s * s + ruffle),
                         mul(f.T, 0.46 * s * s))));
    };
    const wg = [];
    for (let i = 0; i <= 20; i++) {
      const a = i / 20, row = [];
      for (let j = 0; j <= 8; j++) {
        const s = j / 8;
        row.push(silk.v(wing(a, s), mix(0.10, 0.30, a),
                        [a * 12, s, a * 12 + side * 0.3, side > 0 ? 0.4 : 0.05], 5,
                        [0.070 * s * s, a * 6 + side, -0.3, side * 0.9]));
      }
      wg.push(row);
    }
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 8; j++) silk.quad(wg[i][j], wg[i][j + 1], wg[i + 1][j + 1], wg[i + 1][j]);
    }
    for (let k = 0; k <= 7; k++) {
      const a = k / 7, pts = [];
      for (let j = 0; j <= 6; j++) pts.push(wing(a, j / 6));
      addTube(opaque, pts, pts.map((_, j) => mix(0.0042, 0.0010, j / 6)), mix(0.10, 0.30, a), 2,
              () => [a * 8, 0, 0, 0],
              (j) => [0.060 * Math.pow(j / 6, 1.7), a * 6 + side, -0.3, side * 0.9], 4);
    }
  }

  // Two long flowing ventral streamers with leaf tips
  for (const side of [-1, 1]) {
    const f = frameAt(0.15);
    const stream = (s, v) => {
      const w = (0.050 * Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.6)
                + 0.009 * (1 - s)) * v;
      return add(f.P, add(mul(f.L, side * 0.09 + w),
                    add(mul(f.D, -0.10 - 0.36 * s + 0.09 * s * s),
                        mul(f.T, 0.08 + 0.88 * s))));
    };
    const sg = [];
    for (let i = 0; i <= 26; i++) {
      const s = i / 26, row = [];
      for (let j = 0; j <= 4; j++) {
        row.push(silk.v(stream(s, -1 + 2 * j / 4), 0.15,
                        [s * 8, s, s * 8, side > 0 ? 0.6 : 0.2], 5,
                        [0.085 * s * s, side * 2.3, -0.4, side * 0.9]));
      }
      sg.push(row);
    }
    for (let i = 0; i < 26; i++) {
      for (let j = 0; j < 4; j++) silk.quad(sg[i][j], sg[i][j + 1], sg[i + 1][j + 1], sg[i + 1][j]);
    }
    const pts = [];
    for (let i = 0; i <= 12; i++) pts.push(stream(i / 12, 0));
    addTube(opaque, pts, pts.map((_, i) => mix(0.0048, 0.0012, i / 12)), 0.15, 2,
            () => [0.4, 0, 0, 0],
            (i) => [0.080 * Math.pow(i / 12, 1.6), side * 2.3, -0.4, side * 0.9], 4);
    addGlow(glow, stream(1, 0), 0.032, 0.55, 0.55, 0.15, side, 1.6);
  }

  // Grand rosette of leaf-shaped betta tail fins around the curled tail
  const LOBES = 9;
  for (let k = 0; k < LOBES; k++) {
    const a = ((k - (LOBES - 1) / 2) / ((LOBES - 1) / 2)) * 1.65;
    const uBase = 0.855 + (k % 3) * 0.032;
    const f = frameAt(uBase);
    const dirD = Math.cos(a), dirL = Math.sin(a) * 0.82;
    const perpD = -dirL, perpL = dirD;
    const len = 0.45 + 0.28 * (1 - Math.abs(k - 4) / 4);
    const tailPt = (s, v) => {
      const w = 0.082 * Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.65)
              * (1 + 0.18 * Math.sin(s * 18 + k)) * v;
      return add(f.P, add(mul(f.D, dirD * len * s + perpD * w),
                    add(mul(f.L, dirL * len * s + perpL * w),
                        mul(f.T, 0.28 * len * s * s + 0.10 * len * s))));
    };
    const lg = [];
    for (let i = 0; i <= 14; i++) {
      const s = i / 14, row = [];
      for (let j = 0; j <= 4; j++) {
        row.push(silk.v(tailPt(s, -1 + 2 * j / 4), uBase,
                        [k * 2 + s, s, k * 2 + s, 0.25 + 0.5 * (k / LOBES)], 5,
                        [0.072 * s * s, k * 0.9, dirD * 0.35, dirL * 0.35 + 0.65]));
      }
      lg.push(row);
    }
    for (let i = 0; i < 14; i++) {
      for (let j = 0; j < 4; j++) silk.quad(lg[i][j], lg[i][j + 1], lg[i + 1][j + 1], lg[i + 1][j]);
    }
    const vein = [];
    for (let i = 0; i <= 10; i++) vein.push(tailPt(i / 10, 0));
    addTube(opaque, vein, vein.map((_, i) => mix(0.0045, 0.0010, i / 10)), uBase, 2,
            () => [k * 0.5, 0, 0, 0],
            (i) => [0.065 * Math.pow(i / 10, 1.6), k * 0.9, dirD * 0.35, dirL * 0.35 + 0.65], 4);
    addGlow(glow, tailPt(1, 0), 0.034, 0.45 + 0.3 * (k / LOBES), 0.60,
            uBase, k * 1.1, 1.7);
  }
}

function buildMotes(glow) {
  let seed = 1731;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 34; i++) {
    const u = 0.04 + rnd() * 0.90;
    const f = frameAt(u), r = bodyRadius(u);
    const ang = rnd() * TAU;
    const dist = r + 0.14 + rnd() * 0.30;
    const p = add(f.P, add(mul(f.D, Math.cos(ang) * dist), mul(f.L, Math.sin(ang) * dist * 0.8)));
    addGlow(glow, p, 0.014 + rnd() * 0.018, rnd(), 0.30 + rnd() * 0.28,
            u, rnd() * TAU, 0.9 + rnd() * 1.4);
  }
}

// ---- GPU spine deformation + flutter (shared by all three materials) ------
const VERT = `
precision highp float;
uniform float uTime;
uniform sampler2D uSpine;
attribute float aU;
attribute vec3 aLocal;
attribute vec3 aNLocal;
attribute vec4 aData;
attribute vec4 aExtra;
attribute float aMat;

varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vD;
varying vec3 vL;
varying vec4 vData;
varying vec4 vExtra;
varying float vMat;
varying float vU;

vec4 sampleSpine(float u){
  float x = clamp(u, 0.0, 1.0) * 255.0;
  float i0 = floor(x);
  float i1 = min(i0 + 1.0, 255.0);
  float f = x - i0;
  vec4 a = texture2D(uSpine, vec2((i0 + 0.5) / 256.0, 0.5));
  vec4 b = texture2D(uSpine, vec2((i1 + 0.5) / 256.0, 0.5));
  return mix(a, b, f);
}
vec3 spineAt(float u){
  vec3 p = sampleSpine(u).xyz;
  float env = smoothstep(0.0, 0.20, u);
  float amp = env * (0.022 + 0.135 * u * u);
  float ph = u * 9.0 - uTime * 1.9;
  p.y += amp * sin(ph) + 0.014 * u * env * sin(u * 18.0 - uTime * 3.0);
  p.z += amp * 0.58 * cos(ph * 0.90 + 0.7) + 0.020 * (1.0 - u) * sin(u * 5.5 - uTime * 1.35);
  p.x += amp * 0.14 * cos(ph);
  return p;
}
void main(){
  float u = aU;
  vec3 T = normalize(spineAt(min(u + 0.0025, 1.0)) - spineAt(max(u - 0.0025, 0.0)));
  vec3 D = normalize(cross(vec3(0.0, 0.0, 1.0), T));
  vec3 L = normalize(cross(T, D));
  float roll = 0.16 * sin(u * 6.5 - uTime * 1.7) * smoothstep(0.04, 0.55, u);
  float cr = cos(roll), sr = sin(roll);
  vec3 Dr = D * cr + L * sr;
  vec3 Lr = -D * sr + L * cr;

  vec3 pos = spineAt(u) + Dr * aLocal.x + Lr * aLocal.y + T * aLocal.z;
  vec3 nrm = normalize(Dr * aNLocal.x + Lr * aNLocal.y + T * aNLocal.z);

  float fl = aExtra.x;
  if (fl > 0.0001) {
    float wv = sin(uTime * 3.0 - u * 8.0 + aExtra.y)
             + 0.28 * sin(uTime * 5.1 - u * 13.0 + aExtra.y * 1.7);
    pos += (Dr * aExtra.z + Lr * aExtra.w) * fl * wv;
  }

  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * nrm);
  vT = normalize(mat3(modelMatrix) * T);
  vD = normalize(mat3(modelMatrix) * Dr);
  vL = normalize(mat3(modelMatrix) * Lr);
  vData = aData;
  vExtra = aExtra;
  vMat = aMat;
  vU = u;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SRGB = '\nvec3 srgb(vec3 c){ return pow(max(c, vec3(0.0)), vec3(2.2)); }\n';

const FRAG_OPAQUE = `
precision highp float;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vD;
varying vec3 vL;
varying vec4 vData;
varying vec4 vExtra;
varying float vMat;
varying float vU;
${SRGB}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.80));
  vec3 L2 = normalize(vec3( 0.72, -0.28, 0.55));
  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float wrap = clamp((dot(N, L1) + 0.45) / 1.45, 0.0, 1.0);
  float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 46.0);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);

  vec3 cViolet  = srgb(vec3(0.34, 0.10, 0.64));
  vec3 cMagenta = srgb(vec3(0.84, 0.20, 0.64));
  vec3 cPearl   = srgb(vec3(0.99, 0.84, 0.90));
  vec3 cGold    = srgb(vec3(1.00, 0.78, 0.34));
  vec3 cGlow    = srgb(vec3(0.72, 0.44, 1.00));
  vec3 col = vec3(0.0);

  if (vMat < 0.5) {
    // Luminous diamond scales over violet-to-magenta flank, pearlescent belly
    float u = vData.x;
    float theta = vData.y * 6.2831853;
    float ct = cos(theta), st = sin(theta);
    vec2 g = vec2(u * 92.0, vData.y * 26.0);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = fract(g) - 0.5;
    float dd = abs(f.x) * 1.08 + abs(f.y) * 0.92;
    float scaleM = 1.0 - smoothstep(0.36, 0.46, dd);
    float edge = smoothstep(0.30, 0.38, dd) * (1.0 - smoothstep(0.46, 0.52, dd));
    float core = exp(-dd * dd * 11.0);
    float belly = 1.0 - smoothstep(-0.55, 0.18, ct);
    vec3 base = mix(cViolet, cMagenta, 0.42 + 0.30 * sin(u * 16.0 + ct * 2.2));
    base = mix(base, cPearl, belly * 0.68 + scaleM * 0.07);
    base = mix(base, cGold, edge * (0.22 + 0.25 * belly));
    float seam = smoothstep(0.40, 0.48, abs(fract(u * 68.0) - 0.5));
    base = mix(base, cGold, belly * seam * 0.42);
    vec3 circ = vL * ct - vD * st;
    N = normalize(N + (vT * sin(g.x * 6.2831853) * 0.09 + circ * sin(g.y * 6.2831853) * 0.09)
                 * (0.4 + 0.6 * scaleM));
    float d1b = max(dot(N, L1), 0.0);
    float sp = pow(max(dot(N, normalize(L1 + V)), 0.0), 54.0);
    col = base * (0.20 + 0.88 * d1b + 0.30 * d2);
    col += cPearl * sp * 0.55;
    col += srgb(vec3(0.62, 0.30, 1.0)) * fres * 1.05;
    col += cGlow * core * 0.46 * (0.62 + 0.38 * sin(u * 28.0 - uTime * 2.2 + theta * 3.0));
    col += cPearl * pow(fres, 3.0) * 0.35;
  } else if (vMat < 1.5) {
    // Pearlescent sculpted skull, armor plates and scutes
    vec2 uv = vData.xy;
    vec3 base = mix(cPearl, cViolet, 0.25 + 0.20 * sin(uv.x * 8.0 + uv.y * 6.0));
    if (vData.w > 0.5) {
      base = mix(cPearl * 1.04, cGold, smoothstep(0.35, 0.95, vData.z) * 0.55);
    } else {
      float filigree = abs(sin(uv.x * 40.0 + uv.y * 8.0)) * abs(sin(uv.y * 22.0));
      base = mix(base, cGold, smoothstep(0.86, 0.99, filigree) * 0.75);
      base = mix(base, cMagenta, 0.18 * smoothstep(0.2, 0.8, cos(uv.y * 18.0)));
    }
    col = base * (0.22 + 0.82 * d1 + 0.32 * d2)
        + cPearl * spec * 0.85
        + srgb(vec3(0.70, 0.42, 1.0)) * fres * 0.85
        + cGlow * 0.08 * wrap;
  } else if (vMat < 2.5) {
    // Engraved warm gold edging, antlers, spines and whiskers
    float engrave = 0.5 + 0.5 * sin(vData.x * 90.0 + vData.y * 12.0);
    vec3 base = mix(srgb(vec3(0.52, 0.28, 0.10)), cGold, 0.55 + 0.45 * engrave);
    float sp2 = pow(max(dot(N, normalize(L1 + V)), 0.0), 90.0);
    col = base * (0.32 + 0.90 * d1 + 0.35 * d2)
        + srgb(vec3(1.0, 0.92, 0.66)) * sp2 * 1.35
        + cGold * fres * 0.9;
  } else if (vMat < 3.5) {
    // Luminous slit-pupil dragon eyes
    vec2 e = vData.xy;
    float r = length(e);
    float ang = atan(e.y, e.x);
    float streaks = 0.5 + 0.5 * sin(ang * 26.0 + sin(r * 14.0) * 2.0);
    vec3 iris = mix(srgb(vec3(1.0, 0.72, 0.28)), srgb(vec3(0.98, 0.34, 0.80)),
                    streaks * 0.65 + r * 0.35);
    float pupil = (1.0 - smoothstep(0.07, 0.14, abs(e.x)))
                * (1.0 - smoothstep(0.42, 0.70, abs(e.y)));
    vec3 ec = mix(iris, srgb(vec3(0.04, 0.01, 0.08)), pupil);
    float rim = smoothstep(0.72, 0.88, r) * (1.0 - smoothstep(0.92, 1.0, r));
    ec = mix(ec, cGold, rim * 0.85);
    col = ec * (1.00 + 0.55 * d1)
        + srgb(vec3(1.0, 0.92, 0.78)) * pow(max(dot(N, normalize(L1 + V)), 0.0), 120.0) * 1.4
        + srgb(vec3(1.0, 0.48, 0.85)) * exp(-r * r * 3.0) * 0.32;
  } else {
    col = srgb(vec3(0.10, 0.03, 0.16)) * (0.4 + 0.6 * d1) + cMagenta * fres * 0.25;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FRAG_SILK = `
precision highp float;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vD;
varying vec3 vL;
varying vec4 vData;
varying vec4 vExtra;
varying float vMat;
varying float vU;
${SRGB}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.80));
  vec3 L2 = normalize(vec3( 0.72, -0.28, 0.55));
  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float wrap = clamp((dot(N, L1) + 0.55) / 1.55, 0.0, 1.0);
  float back = clamp((dot(-N, L1) + 0.40) / 1.40, 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);

  float span = vData.y, ray = vData.z;
  vec3 cRoot = srgb(vec3(0.26, 0.06, 0.50));
  vec3 cMid  = srgb(vec3(0.80, 0.16, 0.62));
  vec3 cTip  = srgb(vec3(1.00, 0.58, 0.88));
  vec3 base = mix(cRoot, cMid, smoothstep(0.0, 0.55, span));
  base = mix(base, cTip, smoothstep(0.42, 1.0, span) * 0.72);
  float rr = abs(fract(ray) - 0.5);
  float vein = (1.0 - smoothstep(0.008, 0.045, rr)) * 0.65;
  float fine = 0.5 + 0.5 * sin(ray * 18.849556 + span * 4.0);
  base = mix(base, srgb(vec3(1.0, 0.80, 0.40)), vein * 0.42);
  float sx = (fract(ray * 0.25) - 0.5) * 7.0;
  float sy = (span - 0.80) * 7.0;
  float spots = exp(-(sx * sx + sy * sy));
  vec3 col = base * (0.28 + 0.70 * wrap + 0.22 * d2);
  col += srgb(vec3(0.95, 0.35, 0.85)) * back * 0.38;
  col += srgb(vec3(0.78, 0.42, 1.0)) * fres * 0.95;
  col += srgb(vec3(1.0, 0.62, 0.95)) * spots * 0.50;
  col += srgb(vec3(1.0, 0.86, 0.55)) * vein * (0.18 + 0.16 * d1);
  col += srgb(vec3(1.0, 0.75, 0.98)) * 0.08 * fine * span;
  float alpha = clamp(0.16 + 0.40 * span + vein * 0.20 + fres * 0.26
                      - 0.06 * smoothstep(0.92, 1.0, span), 0.0, 0.82);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FRAG_GLOW = `
precision highp float;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vD;
varying vec3 vL;
varying vec4 vData;
varying vec4 vExtra;
varying float vMat;
varying float vU;
${SRGB}
void main(){
  float r = length(vData.xy);
  float a = exp(-r * r * 3.6) * (1.0 - smoothstep(0.85, 1.0, r));
  float pulse = 0.78 + 0.22 * sin(uTime * vExtra.y + vExtra.x);
  vec3 c = mix(srgb(vec3(1.0, 0.52, 0.90)), srgb(vec3(0.68, 0.78, 1.0)),
               clamp(vData.z, 0.0, 1.0));
  gl_FragColor = vec4(c * vData.w * pulse, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function makeDrake() {
  const opaque = new Batch();
  const silk = new Batch();
  const glow = new Batch();

  buildBody(opaque, glow);
  buildHead(opaque, silk, glow);
  buildSails(opaque, silk, glow);
  buildMotes(glow);

  const uniforms = { uTime: { value: 0 }, uSpine: { value: spineTex } };
  const makeMat = (frag, opts) => new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: frag,
    side: opts.side || THREE.FrontSide,
    transparent: !!opts.transparent,
    depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true,
    blending: opts.blending || THREE.NormalBlending,
    toneMapped: true
  });

  const bodyMesh = new THREE.Mesh(opaque.geometry(), makeMat(FRAG_OPAQUE, {}));
  const silkMesh = new THREE.Mesh(silk.geometry(), makeMat(FRAG_SILK, {
    side: THREE.DoubleSide, transparent: true, depthWrite: false
  }));
  const glowMesh = new THREE.Mesh(glow.geometry(), makeMat(FRAG_GLOW, {
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  silkMesh.renderOrder = 1;
  glowMesh.renderOrder = 2;
  bodyMesh.frustumCulled = false;
  silkMesh.frustumCulled = false;
  glowMesh.frustumCulled = false;

  const group = new THREE.Group();
  group.add(bodyMesh, silkMesh, glowMesh);

  return {
    group,
    update(t) { uniforms.uTime.value = t; }
  };
}
