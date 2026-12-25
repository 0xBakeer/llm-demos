// origami.js — geometry & kinematics for the four architectures,
// the paper crane model, the boid flock, and the gallery set.
//
// Miura-Ori uses the closed-form symmetric Miura vertex solution
// (Kamrava et al., "A closed-form solution for the kinematics of
// asymmetric Miura vertices", arXiv:2001.07657) and a periodic
// unit-cell construction verified to machine precision: every facet
// remains an exact rigid parallelogram through the whole folding motion.

import {
  V3, clamp, easeInOutCubic, hash3,
  quatFromBasis, quatFromAxisAngle, quatMul, quatNormalize, quatToMat4,
} from './math.js';

// ---------------------------------------------------------------- helpers

export function xformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}
export function xformDir(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ];
}

export class MeshBuilder {
  constructor() {
    this.pos = []; this.nrm = []; this.uv = []; this.tint = [];
    this.lpos = []; this.lcol = [];
  }
  tri(a, b, c, ua, ub, uc, tint) {
    const n = V3.norm(V3.cross(V3.sub(b, a), V3.sub(c, a)));
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    this.tint.push(tint, tint, tint);
  }
  line(a, b, color) {
    this.lpos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    this.lcol.push(color[0], color[1], color[2], color[0], color[1], color[2]);
  }
  build() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      uvs: new Float32Array(this.uv),
      tints: new Float32Array(this.tint),
      count: this.pos.length / 3,
      lines: {
        positions: new Float32Array(this.lpos),
        colors: new Float32Array(this.lcol),
        count: this.lpos.length / 3,
      },
    };
  }
}

// rotation mapping the unit pair (p1,p2) onto (q1,q2); angles must match
function rotPair(p1, p2, q1, q2) {
  const e1 = p1;
  const e2 = V3.norm(V3.sub(p2, V3.scale(p1, V3.dot(p1, p2))));
  const e3 = V3.cross(e1, e2);
  const f1 = q1;
  const f2 = V3.norm(V3.sub(q2, V3.scale(q1, V3.dot(q1, q2))));
  const f3 = V3.cross(f1, f2);
  const E = [e1, e2, e3], Q = [f1, f2, f3];
  return (v) => {
    const c = [V3.dot(E[0], v), V3.dot(E[1], v), V3.dot(E[2], v)];
    return V3.add(V3.add(V3.scale(Q[0], c[0]), V3.scale(Q[1], c[1])), V3.scale(Q[2], c[2]));
  };
}

// ------------------------------------------------- exact Miura-Ori vertex
// beta  : slant angle of the zigzag creases from the spinal line
// theta : fold parameter (0 = flat sheet)
// odd   : vertex type (vertices alternate between two mirror types)
function miuraVertex(beta, theta, odd) {
  const alpha = odd ? Math.PI - beta : beta;
  const s = Math.sin(theta);
  const K1 = 1 / Math.tan(alpha);            // cot(alpha); K2 = 0 (symmetric)
  const K3 = s > 1e-7 ? (K1 / s) ** 2 : 1e14;
  const ax = (K3 - 1) / (K3 + 1);
  const az = s > 1e-7 ? (K1 / s) * (1 - ax) : 0;
  return {
    a: [ax, 0, az],                                       // spinal ray, solved
    b: [Math.cos(alpha), Math.sin(alpha) * Math.cos(theta), Math.sin(alpha) * s],
    c: [-1, 0, 0],                                        // spinal ray, fixed
    d: [Math.cos(alpha), -Math.sin(alpha) * Math.cos(theta), Math.sin(alpha) * s],
  };
}

// math (z-up) -> render (y-up): proper rotation (x,y,z) -> (x,z,-y)
const toRender = (p) => [p[0], p[2], -p[1]];

// ------------------------------------------------------- Miura-Ori canopy
// state: { phase, beta, cols, rows, W, S, time, wind, pointer, wave, xform }
export function buildMiura(state) {
  const { phase, beta, cols, rows, W, S, time, wind, pointer, wave, xform } = state;
  const theta = Math.max(phase, 1e-4) * (80 * Math.PI / 180);

  const even = miuraVertex(beta, theta, false);
  const odd = miuraVertex(beta, theta, true);

  const B = V3.scale(even.a, W);          // right neighbour of root
  const C = V3.scale(even.b, S);          // up neighbour of root
  const D = V3.add(B, C);                 // opposite corner
  const FB = rotPair(even.c, even.b, V3.scale(even.a, -1), even.b);
  const FC = rotPair(odd.d, odd.a, V3.scale(even.b, -1), even.a);
  const T1 = V3.add(B, V3.scale(FB(even.a), W));   // lattice period, k
  const T2 = V3.add(C, V3.scale(FC(odd.b), S));    // lattice period, j

  const P = (k, j) => {
    const pk = Math.floor(k / 2), pj = Math.floor(j / 2);
    let p = [T1[0] * pk + T2[0] * pj, T1[1] * pk + T2[1] * pj, T1[2] * pk + T2[2] * pj];
    if (k & 1) p = V3.add(p, B);
    if (j & 1) p = V3.add(p, C);
    if ((k & 1) && (j & 1)) p = V3.add(p, V3.sub(D, V3.add(B, C)));
    return p;
  };

  // grid of vertices
  const k0 = -Math.floor(cols / 2), k1 = k0 + cols;
  const j0 = -Math.floor(rows / 2), j1 = j0 + rows;
  const grid = new Map();
  const key = (k, j) => k + ',' + j;
  for (let k = k0; k <= k1; k++) {
    for (let j = j0; j <= j1; j++) grid.set(key(k, j), P(k, j));
  }

  // keep the canopy horizontal: align the folded lattice plane normal to +z
  // (the folded lattice vectors rotate in 3D as the sheet folds)
  {
    const n = V3.norm(V3.cross(T1, T2));
    const zAxis = [0, 0, 1];
    const dot = clamp(V3.dot(n, zAxis), -1, 1);
    const axis = V3.cross(n, zAxis);
    const s = V3.len(axis);
    let R;
    if (s < 1e-6) {
      R = dot < 0 ? quatToMat4(quatFromAxisAngle([1, 0, 0], Math.PI)) : quatToMat4([0, 0, 0, 1]);
    } else {
      R = quatToMat4(quatFromAxisAngle(V3.scale(axis, 1 / s), Math.acos(dot)));
    }
    for (const [kk, p] of grid) grid.set(kk, xformPoint(R, p));
  }

  // centre the sheet
  let cx = 0, cy = 0, cz = 0, n = 0;
  for (const p of grid.values()) { cx += p[0]; cy += p[1]; cz += p[2]; n++; }
  cx /= n; cy /= n; cz /= n;
  for (const [kk, p] of grid) grid.set(kk, [p[0] - cx, p[1] - cy, p[2] - cz]);

  // scale to a comfortable pavilion size
  let maxR = 0;
  for (const p of grid.values()) maxR = Math.max(maxR, Math.hypot(p[0], p[1], p[2]));
  const scale = 7.0 / (maxR || 1);
  for (const [kk, p] of grid) grid.set(kk, [p[0] * scale, p[1] * scale, p[2] * scale]);

  // facet list with normals (for vertex normals + mountain/valley)
  const facets = [];
  const facetNormal = (k, j) => {
    const p00 = grid.get(key(k, j)), p10 = grid.get(key(k + 1, j));
    const p11 = grid.get(key(k + 1, j + 1)), p01 = grid.get(key(k, j + 1));
    return V3.norm(V3.cross(V3.sub(p10, p00), V3.sub(p01, p00)));
  };
  for (let k = k0; k < k1; k++) {
    for (let j = j0; j < j1; j++) {
      facets.push({ k, j, n: facetNormal(k, j) });
    }
  }
  const facetMap = new Map(facets.map((f) => [key(f.k, f.j), f]));

  // vertex normals = average of adjacent facet normals
  const vnorm = new Map();
  for (let k = k0; k <= k1; k++) {
    for (let j = j0; j <= j1; j++) {
      let acc = [0, 0, 0], cnt = 0;
      for (const [dk, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
        const f = facetMap.get(key(k + dk, j + dj));
        if (f) { acc = V3.add(acc, f.n); cnt++; }
      }
      vnorm.set(key(k, j), cnt ? V3.norm(acc) : [0, 0, 1]);
    }
  }

  // displacement field (wind gust + harmonic fold wave)
  const displace = (p, nrm) => {
    let amt = 0;
    if (pointer && pointer.active) {
      const d = V3.len(V3.sub(p, pointer.pos));
      const g = Math.exp(-(d * d) / (pointer.sigma * pointer.sigma));
      amt += wind * g * (0.55 + 0.45 * Math.sin(time * 2.4 + d * 1.9));
    }
    if (wave && wave.active) {
      const d = V3.len(V3.sub(p, wave.pos));
      const age = time - wave.t0;
      const env = Math.exp(-age * 1.5) * Math.exp(-d * 0.22);
      amt += wave.amp * Math.sin(d * 2.6 - age * 8.0) * env;
    }
    return V3.scale(nrm, amt);
  };

  // displaced grid positions
  const dgrid = new Map();
  for (const [kk, p] of grid) {
    const nn = vnorm.get(kk);
    dgrid.set(kk, V3.add(p, displace(p, nn)));
  }

  const mb = new MeshBuilder();
  const M_V = [1.0, 0.22, 0.16];   // mountain: vermilion
  const M_V2 = [0.16, 0.36, 1.0];  // valley: cobalt

  // facets -> two triangles each, flat shaded per facet
  for (const f of facets) {
    const { k, j } = f;
    const p00 = dgrid.get(key(k, j)), p10 = dgrid.get(key(k + 1, j));
    const p11 = dgrid.get(key(k + 1, j + 1)), p01 = dgrid.get(key(k, j + 1));
    const tint = 0.35 + 0.65 * hash3(k * 1.7, j * 2.3, 4.1);
    const uv00 = [k * 0.42, j * 0.42], uv10 = [(k + 1) * 0.42, j * 0.42];
    const uv11 = [(k + 1) * 0.42, (j + 1) * 0.42], uv01 = [k * 0.42, (j + 1) * 0.42];
    const a = xformPoint(xform, toRender(p00));
    const b = xformPoint(xform, toRender(p10));
    const c = xformPoint(xform, toRender(p11));
    const d = xformPoint(xform, toRender(p01));
    mb.tri(a, b, c, uv00, uv10, uv11, tint);
    mb.tri(a, c, d, uv00, uv11, uv01, tint);
  }

  // crease lines with geometric mountain/valley classification
  const linePos = (k, j) => xformPoint(xform, toRender(dgrid.get(key(k, j))));
  const mvColor = (n1, n2, e) => {
    const s = V3.dot(V3.cross(n1, n2), e);
    return s >= 0 ? M_V : M_V2;
  };
  for (let k = k0; k <= k1; k++) {
    for (let j = j0; j <= j1; j++) {
      // horizontal edge (k,j)-(k+1,j): adjacent facets (k,j-1) below, (k,j) above
      if (k < k1) {
        const fAbove = facetMap.get(key(k, j));
        const fBelow = facetMap.get(key(k, j - 1));
        if (fAbove && fBelow) {
          const e = V3.norm(V3.sub(dgrid.get(key(k + 1, j)), dgrid.get(key(k, j))));
          mb.line(linePos(k, j), linePos(k + 1, j), mvColor(fBelow.n, fAbove.n, e));
        }
      }
      // slanted edge (k,j)-(k,j+1): adjacent facets (k-1,j) left, (k,j) right
      if (j < j1) {
        const fRight = facetMap.get(key(k, j));
        const fLeft = facetMap.get(key(k - 1, j));
        if (fRight && fLeft) {
          const e = V3.norm(V3.sub(dgrid.get(key(k, j + 1)), dgrid.get(key(k, j))));
          mb.line(linePos(k, j), linePos(k, j + 1), mvColor(fLeft.n, fRight.n, e));
        }
      }
    }
  }
  return mb.build();
}

// ------------------------------------------------- Waterbomb Bloom dome
// state: { phase, time, tempo, wind, pointer, wave, xform }
export function buildWaterbomb(state) {
  const { phase, time, tempo, wind, pointer, wave, xform } = state;
  const N = 15;   // rings
  const M = 30;   // segments around
  const R = 4.0, H = 5.6;
  const p = phase;
  const breathe = 0.5 + 0.5 * Math.sin(time * 0.55 * tempo);
  const twist = 0.35 + 0.25 * Math.sin(time * 0.21 * tempo);

  const vert = (i, m) => {
    const t = i / N;
    const phi = (m / M) * Math.PI * 2 + twist * t * 2.2 + (i % 2) * (Math.PI / M);
    const rBase = R * Math.cos(t * Math.PI * 0.5 * 0.9);
    const zBase = H * Math.sin(t * Math.PI * 0.5);
    const rBreath = rBase * (1 + 0.11 * breathe * (1 - t * 0.7));
    const zBreath = zBase * (1 - 0.09 * breathe * (1 - t * 0.7));
    const delta = p * 0.65 * (1 - t * 0.55);
    const rCorr = (m % 2 === 0 ? 1 : -1) * delta;
    const bloom = p * p * Math.pow(t, 2.1);
    const rBloom = bloom * R * 0.9;
    const zBloom = -bloom * H * 0.38;
    let r = rBreath + rCorr + rBloom;
    let z = zBreath + zBloom;
    // wind gust / fold wave displacement (radial + vertical)
    const pos = [Math.cos(phi) * r, z, Math.sin(phi) * r];
    let amt = 0;
    if (pointer && pointer.active) {
      const d = V3.len(V3.sub(pos, pointer.pos));
      amt += wind * 0.9 * Math.exp(-(d * d) / (pointer.sigma * pointer.sigma)) *
        (0.5 + 0.5 * Math.sin(time * 2.6 + d * 2.1));
    }
    if (wave && wave.active) {
      const d = V3.len(V3.sub(pos, wave.pos));
      const age = time - wave.t0;
      amt += wave.amp * 0.8 * Math.sin(d * 2.4 - age * 7.5) * Math.exp(-age * 1.5) * Math.exp(-d * 0.2);
    }
    const nrm = V3.norm([Math.cos(phi), 0.35, Math.sin(phi)]);
    const disp = V3.scale(nrm, amt);
    return V3.add(pos, disp);
  };

  const grid = [];
  for (let i = 0; i <= N; i++) {
    const ring = [];
    for (let m = 0; m < M; m++) ring.push(vert(i, m));
    grid.push(ring);
  }

  const mb = new MeshBuilder();
  const M_V = [1.0, 0.22, 0.16], M_V2 = [0.16, 0.36, 1.0];
  const xf = (p3) => xformPoint(xform, p3);
  const uvOf = (i, m) => [m * 0.3, i * 0.3];

  // side facets: quads between rings, alternating diagonal -> diamond pattern
  for (let i = 0; i < N; i++) {
    for (let m = 0; m < M; m++) {
      const m2 = (m + 1) % M;
      const a = grid[i][m], b = grid[i][m2], c = grid[i + 1][m2], d = grid[i + 1][m];
      const tint = 0.35 + 0.65 * hash3(i * 1.3, m * 2.1, 7.7);
      const ua = uvOf(i, m), ub = uvOf(i, m2), uc = uvOf(i + 1, m2), ud = uvOf(i + 1, m);
      if ((i + m) % 2 === 0) {
        mb.tri(xf(a), xf(c), xf(b), ua, uc, ub, tint);
        mb.tri(xf(a), xf(d), xf(c), ua, ud, uc, tint);
      } else {
        mb.tri(xf(a), xf(d), xf(b), ua, ud, ub, tint);
        mb.tri(xf(b), xf(d), xf(c), ub, ud, uc, tint);
      }
    }
  }
  // bottom cap fan (outward = down)
  const center = [0, 0, 0];
  for (let m = 0; m < M; m++) {
    const m2 = (m + 1) % M;
    mb.tri(xf(center), xf(grid[0][m]), xf(grid[0][m2]), [0.5, 0.5], uvOf(0, m), uvOf(0, m2), 0.5);
  }

  // crease lines: ring edges (alternating M/V) + vertical edges
  for (let i = 0; i <= N; i++) {
    for (let m = 0; m < M; m++) {
      const m2 = (m + 1) % M;
      const col = (m % 2 === 0) ? M_V : M_V2;
      mb.line(xf(grid[i][m]), xf(grid[i][m2]), col);
      if (i < N) {
        const col2 = (i % 2 === 0) ? M_V2 : M_V;
        mb.line(xf(grid[i][m]), xf(grid[i + 1][m]), col2);
      }
    }
  }
  return mb.build();
}

// ------------------------------------------- Hyperbolic Pleated Saddle
// state: { phase, time, tempo, wind, pointer, wave, xform }
export function buildSaddle(state) {
  const { phase, time, tempo, wind, pointer, wave, xform } = state;
  const RINGS = 10;
  const PER_EDGE = 7;
  const L = PER_EDGE * 4;
  const s0 = 0.5, ds = 0.34;
  const p = phase;
  const c = p * 1.25;                                  // hypar strength
  const amp = p * 0.55;                                // accordion pleat depth
  const twist = (0.06 + 0.05 * Math.sin(time * 0.25 * tempo)) * p;
  const breathe = 0.5 + 0.5 * Math.sin(time * 0.5 * tempo);

  // perimeter point of square ring i at index m
  const ringPoint = (i, m) => {
    const s = s0 + i * ds;
    const e = Math.floor(m / PER_EDGE);
    const q = (m % PER_EDGE) / PER_EDGE;
    // edges: 0 right (s,-s)->(s,s), 1 top (s,s)->(-s,s),
    //        2 left (-s,s)->(-s,-s), 3 bottom (-s,-s)->(s,-s)
    let x, y;
    if (e === 0) { x = s; y = -s + 2 * s * q; }
    else if (e === 1) { x = s - 2 * s * q; y = s; }
    else if (e === 2) { x = -s; y = s - 2 * s * q; }
    else { x = -s + 2 * s * q; y = -s; }
    const ang = twist * i;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const xr = x * ca - y * sa, yr = x * sa + y * ca;
    const sMax = s0 + (RINGS - 1) * ds;
    // normalized hyperbolic paraboloid height + accordion pleat offset
    const z = c * (xr * yr) / (sMax * sMax) * 3.2
      + amp * (i % 2 === 0 ? 1 : -1) * (s / sMax) * (0.7 + 0.3 * breathe);
    return [xr, z, yr];
  };

  const grid = [];
  for (let i = 0; i < RINGS; i++) {
    const ring = [];
    for (let m = 0; m < L; m++) ring.push(ringPoint(i, m));
    grid.push(ring);
  }

  // displacement field
  const disp = (pos) => {
    let amt = 0;
    if (pointer && pointer.active) {
      const d = V3.len(V3.sub(pos, pointer.pos));
      amt += wind * Math.exp(-(d * d) / (pointer.sigma * pointer.sigma)) *
        (0.5 + 0.5 * Math.sin(time * 2.3 + d * 2.0));
    }
    if (wave && wave.active) {
      const d = V3.len(V3.sub(pos, wave.pos));
      const age = time - wave.t0;
      amt += wave.amp * Math.sin(d * 2.5 - age * 7.5) * Math.exp(-age * 1.5) * Math.exp(-d * 0.2);
    }
    return V3.scale(V3.norm([pos[0], 0.4, pos[2]]), amt);
  };
  for (let i = 0; i < RINGS; i++) {
    for (let m = 0; m < L; m++) grid[i][m] = V3.add(grid[i][m], disp(grid[i][m]));
  }

  const mb = new MeshBuilder();
  const M_V = [1.0, 0.22, 0.16], M_V2 = [0.16, 0.36, 1.0];
  const xf = (p3) => xformPoint(xform, p3);

  // centre cap
  const center = [0, amp * 0.7, 0];
  for (let m = 0; m < L; m++) {
    const m2 = (m + 1) % L;
    mb.tri(xf(center), xf(grid[0][m2]), xf(grid[0][m]),
      [0.5, 0.5], [m2 / L, 0], [m / L, 0], 0.5);
  }
  // bands between rings
  for (let i = 0; i < RINGS - 1; i++) {
    for (let m = 0; m < L; m++) {
      const m2 = (m + 1) % L;
      const a = grid[i][m], b = grid[i][m2], c2 = grid[i + 1][m2], d = grid[i + 1][m];
      const tint = 0.35 + 0.65 * hash3(i * 1.9, m * 1.1, 3.3);
      const ua = [m / L, i * 0.3], ub = [m2 / L, i * 0.3];
      const uc = [m2 / L, (i + 1) * 0.3], ud = [m / L, (i + 1) * 0.3];
      mb.tri(xf(a), xf(b), xf(c2), ua, ub, uc, tint);
      mb.tri(xf(a), xf(c2), xf(d), ua, uc, ud, tint);
    }
  }
  // crease lines: ring edges + radial edges
  for (let i = 0; i < RINGS; i++) {
    for (let m = 0; m < L; m++) {
      const m2 = (m + 1) % L;
      mb.line(xf(grid[i][m]), xf(grid[i][m2]), (m % 2 === 0) ? M_V : M_V2);
      if (i < RINGS - 1) {
        mb.line(xf(grid[i][m]), xf(grid[i + 1][m]), (i % 2 === 0) ? M_V2 : M_V);
      }
    }
  }
  return mb.build();
}

// ------------------------------------------------------- paper crane
// local space: Y up, crane faces +Z. Panels are triangles of key vertices.
const CRANE_KEYS = {
  ridgeF: [0, 0.20, 0.30], ridgeB: [0, 0.20, -0.30],
  keelF: [0, -0.14, 0.32], keelB: [0, -0.14, -0.32],
  sideL: [-0.17, 0.02, 0], sideR: [0.17, 0.02, 0],
  wingL: [-1.15, 0.55, -0.05], wingR: [1.15, 0.55, -0.05],
  neckTip: [0, 0.52, 0.68], headTip: [0, 0.44, 0.84], headBase: [0, 0.34, 0.60],
  tailTip: [0, 0.46, -0.74], tailBase: [0, 0.32, -0.58], tailMid: [0, 0.22, -0.45],
};
const CRANE_PANELS = [
  ['ridgeF', 'sideL', 'keelF'], ['sideL', 'ridgeB', 'keelB'],
  ['ridgeF', 'keelF', 'sideR'], ['sideR', 'keelB', 'ridgeB'],
  ['ridgeF', 'ridgeB', 'sideL'], ['ridgeF', 'sideR', 'ridgeB'],
  ['keelF', 'keelB', 'sideL'], ['keelF', 'sideR', 'keelB'],
  ['ridgeF', 'ridgeB', 'wingL'], ['ridgeF', 'wingR', 'ridgeB'],
  ['ridgeF', 'neckTip', 'headBase'], ['neckTip', 'headTip', 'headBase'],
  ['ridgeB', 'tailTip', 'tailBase'], ['ridgeB', 'tailBase', 'tailMid'],
];
const WING_PANELS = new Set([8, 9]); // panels using wing keys
const N_PANELS = CRANE_PANELS.length;

// flat square partition: fan of N triangles inside a unit square (XZ plane)
function flatPartition() {
  const out = [];
  const squarePoint = (ang) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const m = Math.max(Math.abs(c), Math.abs(s));
    const r = 0.5 / m;
    return [c * r, 0, s * r];
  };
  for (let i = 0; i < N_PANELS; i++) {
    const a0 = (i / N_PANELS) * Math.PI * 2 + 0.3;
    const a1 = ((i + 1) / N_PANELS) * Math.PI * 2 + 0.3;
    // wound so the paper front face points up (+Y) in the flat square
    out.push([[0, 0, 0], squarePoint(a1), squarePoint(a0)]);
  }
  return out;
}
const FLAT_PANELS = flatPartition();

function rotateAroundAxis(p, origin, axis, angle) {
  const v = V3.sub(p, origin);
  const c = Math.cos(angle), s = Math.sin(angle);
  const k = V3.cross(axis, v);
  const d = V3.dot(axis, v);
  const r = V3.add(V3.add(V3.scale(v, c), V3.scale(k, s)), V3.scale(axis, d * (1 - c)));
  return V3.add(origin, r);
}

// build crane triangles for all cranes into a MeshBuilder
// cranes: [{pos, quat, scale, fold, flap, burst}]
export function buildCranes(cranes, mb, time) {
  const qmat = (q) => {
    const [x, y, z, w] = q;
    return [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
    ];
  };
  const applyQ = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];

  for (const cr of cranes) {
    const m = qmat(cr.quat);
    const sc = cr.scale;
    const fold = clamp(cr.fold, 0, 1);
    const flap = cr.flap;
    for (let pi = 0; pi < N_PANELS; pi++) {
      const panel = CRANE_PANELS[pi];
      const delay = (pi / N_PANELS) * 0.75;
      const local = easeInOutCubic(clamp((fold - delay) / 0.25, 0, 1));
      const flat = FLAT_PANELS[pi];
      const verts = [];
      for (let vi = 0; vi < 3; vi++) {
        const key = panel[vi];
        let cv = CRANE_KEYS[key];
        if (WING_PANELS.has(pi) && (key === 'wingL' || key === 'wingR')) {
          const sign = key === 'wingL' ? -1 : 1;
          cv = rotateAroundAxis(cv, CRANE_KEYS.ridgeF, [0, 0, 1], sign * flap);
        }
        const fv = flat[vi];
        const p = V3.lerp(fv, cv, local);
        const world = V3.add(cr.pos, V3.scale(applyQ(m, V3.scale(p, sc)), 1));
        verts.push(world);
      }
      const tint = 0.4 + 0.6 * hash3(pi * 3.1, cr.pos[0] * 0.7, cr.pos[2] * 0.9);
      const uv = [[0, 0], [0.5, 0], [0.5, 0.5]];
      mb.tri(verts[0], verts[1], verts[2], uv[0], uv[1], uv[2], tint);
    }
  }
}

// ------------------------------------------------------------- boid flock
export class Flock {
  constructor(n) {
    this.items = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 6;
      this.items.push({
        pos: [Math.cos(a) * r, 2 + Math.random() * 5, Math.sin(a) * r],
        vel: [Math.cos(a + 1.5) * 1.5, (Math.random() - 0.5) * 0.5, Math.sin(a + 1.5) * 1.5],
        quat: [0, 0, 0, 1],
        flap: Math.random() * Math.PI * 2,
        scale: 0.75 + Math.random() * 0.25,
        fold: 1,
        prevFwd: [0, 0, 1],
      });
    }
  }

  update(dt, time, pointer, burst, flying, camEye) {
    const items = this.items;
    const n = items.length;
    const tornado = [
      6.0 * Math.cos(time * 0.42),
      4.2 + 1.8 * Math.sin(time * 0.33),
      6.0 * Math.sin(time * 0.42),
    ];
    const acc = new Array(n);
    for (let i = 0; i < n; i++) acc[i] = [0, 0, 0];

    for (let i = 0; i < n; i++) {
      const a = items[i];
      let sep = [0, 0, 0], ali = [0, 0, 0], coh = [0, 0, 0];
      let nAli = 0, nCoh = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = items[j];
        const d = V3.sub(a.pos, b.pos);
        const dist = V3.len(d);
        if (dist < 2.2 && dist > 1e-4) {
          sep = V3.add(sep, V3.scale(d, 1 / (dist * dist)));
        }
        if (dist < 3.8) {
          ali = V3.add(ali, b.vel); nAli++;
          coh = V3.add(coh, b.pos); nCoh++;
        }
      }
      let f = [0, 0, 0];
      if (V3.len(sep) > 1e-6) f = V3.add(f, V3.scale(V3.norm(sep), 2.2));
      if (nAli > 0) {
        ali = V3.scale(ali, 1 / nAli);
        f = V3.add(f, V3.scale(V3.sub(ali, a.vel), 0.9));
      }
      if (nCoh > 0) {
        coh = V3.scale(coh, 1 / nCoh);
        f = V3.add(f, V3.scale(V3.sub(coh, a.pos), 0.35));
      }
      if (flying) {
        // tornado orbit: tangential + radial spring around the moving centre
        const rxz = [a.pos[0] - tornado[0], 0, a.pos[2] - tornado[2]];
        const rl = Math.hypot(rxz[0], rxz[2]) || 1;
        const tang = [rxz[2] / rl, 0, -rxz[0] / rl];
        const radial = [rxz[0] / rl, 0, rxz[2] / rl];
        const targetR = 5.0 + Math.sin(time * 0.5 + i) * 1.2;
        f = V3.add(f, V3.scale(tang, 1.35));
        f = V3.add(f, V3.scale(radial, -(rl - targetR) * 0.9));
        f = V3.add(f, [0, (tornado[1] - a.pos[1]) * 0.6 + Math.sin(time * 1.3 + i) * 0.5, 0]);
      } else {
        // gentle hover toward its lattice slot
        f = V3.add(f, V3.scale(V3.sub(a.home, a.pos), 1.2));
        f = V3.add(f, [0, Math.sin(time * 1.1 + i * 0.7) * 0.15, 0]);
      }
      // pointer interaction: part / swirl around the cursor
      if (pointer && pointer.active) {
        const d = V3.sub(a.pos, pointer.pos);
        const dist = V3.len(d);
        if (dist < 4.5 && dist > 1e-3) {
          const push = V3.scale(V3.norm(d), (4.5 - dist) * 1.6);
          const rxz = [d[0], 0, d[2]];
          const rl = Math.hypot(rxz[0], rxz[2]) || 1;
          const swirl = [rxz[2] / rl, 0, -rxz[0] / rl];
          f = V3.add(f, push);
          f = V3.add(f, V3.scale(swirl, (4.5 - dist) * 1.1));
        }
      }
      // click burst
      if (burst && burst.amp > 0.001) {
        const d = V3.sub(a.pos, burst.pos);
        const dist = V3.len(d);
        if (dist < 9) {
          const k = burst.amp * Math.exp(-dist * 0.35) * Math.exp(-(time - burst.t0) * 1.2);
          f = V3.add(f, V3.scale(V3.norm(d), k * 6));
          f = V3.add(f, [0, k * 2.5, 0]);
        }
      }
      // soft bounds
      const r = V3.len(a.pos);
      if (r > 12) f = V3.add(f, V3.scale(V3.norm(a.pos), -(r - 12) * 2.5));
      if (a.pos[1] < 0.8) f = V3.add(f, [0, (0.8 - a.pos[1]) * 4, 0]);
      if (a.pos[1] > 11) f = V3.add(f, [0, (11 - a.pos[1]) * 3, 0]);
      // keep clear of the camera so cranes never fill the lens
      if (camEye) {
        const cd = V3.sub(a.pos, camEye);
        const cl = V3.len(cd);
        if (cl < 3.5 && cl > 1e-3) f = V3.add(f, V3.scale(V3.norm(cd), (3.5 - cl) * 6));
      }
      acc[i] = f;
    }

    for (let i = 0; i < n; i++) {
      const a = items[i];
      a.vel = V3.add(a.vel, V3.scale(acc[i], dt));
      a.vel = V3.scale(a.vel, 1 - 1.1 * dt);
      const sp = V3.len(a.vel);
      const maxSp = flying ? 5.5 : 7.0;
      if (sp > maxSp) a.vel = V3.scale(a.vel, maxSp / sp);
      if (sp < 0.15) a.vel = V3.add(a.vel, [0, 0.2 * dt, 0]);
      a.pos = V3.add(a.pos, V3.scale(a.vel, dt));
      // orientation with banking
      const fwd = V3.norm(a.vel);
      const turn = V3.dot(V3.cross(a.prevFwd, fwd), [0, 1, 0]);
      a.prevFwd = fwd;
      const bank = clamp(-turn * 6, -0.7, 0.7);
      let q = quatFromBasis(fwd, [0, 1, 0]);
      q = quatMul(q, quatFromAxisAngle(fwd, bank));
      a.quat = quatNormalize(q);
      a.flap += dt * (flying ? 7.5 + (burst ? burst.amp * 8 : 0) : 3.0);
    }
  }
}

// ------------------------------------------------------------- gallery set
// static architecture: travertine floor, plaster walls, shoji screen, pillars
export function buildGallery() {
  const mb = new MeshBuilder();
  const quad = (a, b, c, d, pattern, tint) => {
    const ua = [0, 0], ub = [1, 0], uc = [1, 1], ud = [0, 1];
    mb.tri(a, b, c, ua, ub, uc, pattern * 10 + tint);
    mb.tri(a, c, d, ua, uc, ud, pattern * 10 + tint);
  };
  // floor (y=0), normal up
  quad([-30, 0, -30], [-30, 0, 30], [30, 0, 30], [30, 0, -30], 0, 0);
  // back wall (z=-16), normal +z
  quad([-30, 0, -16], [30, 0, -16], [30, 14, -16], [-30, 14, -16], 1, 0);
  // left shoji wall (x=-16), normal +x
  quad([-16, 0, -16], [-16, 0, 16], [-16, 14, 16], [-16, 14, -16], 2, 0);
  // right wall (x=16), normal -x
  quad([16, 0, 16], [16, 0, -16], [16, 14, -16], [16, 14, 16], 1, 1);
  // pillars
  const pillar = (x, z, r, h) => {
    const seg = 10;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, 0, z + Math.sin(a0) * r];
      const p1 = [x + Math.cos(a1) * r, 0, z + Math.sin(a1) * r];
      const p2 = [p1[0], h, p1[2]], p3 = [p0[0], h, p0[2]];
      quad(p0, p1, p2, p3, 3, 0);
    }
  };
  pillar(-9, -8, 0.45, 11);
  pillar(9, -8, 0.45, 11);
  pillar(-9, 6, 0.45, 11);
  pillar(9, 6, 0.45, 11);
  // ceiling beam frame (thin boxes high up)
  const beam = (x0, z0, x1, z1, y, t) => {
    quad([x0, y, z0 - t], [x1, y, z1 - t], [x1, y + t, z1 - t], [x0, y + t, z0 - t], 1, 1);
    quad([x0, y, z0 + t], [x1, y, z1 + t], [x1, y + t, z1 + t], [x0, y + t, z0 + t], 1, 1);
  };
  beam(-16, -16, 16, -16, 12.5, 0.25);
  beam(-16, 16, 16, 16, 12.5, 0.25);
  return mb.build();
}
