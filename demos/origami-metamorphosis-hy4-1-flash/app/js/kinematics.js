import {
  TAU, clamp, lerp, smoothstep, mulberry32,
  v3, add3, sub3, scale3, dot3, cross3, norm3, rotAxis,
} from './math.js';

// ---------------------------------------------------------------------------
// Geometry sink: triangles (pos, normal, barycentric, tone) + blueprint creases
// ---------------------------------------------------------------------------
export class Builder {
  constructor() {
    this.paper = new Float32Array(10 * 3 * 4096);
    this.paperCount = 0;
    this.creaseData = new Float32Array(11 * 4 * 2048);
    this.creaseIdx = new Uint32Array(6 * 2048);
    this.creaseCount = 0;
    this.nAcc = new Map();
  }
  clear() {
    this.paperCount = 0;
    this.creaseCount = 0;
    this.nAcc.clear();
  }
  _growPaper() {
    const next = new Float32Array(this.paper.length * 2);
    next.set(this.paper);
    this.paper = next;
  }
  _growCrease() {
    const c = new Float32Array(this.creaseData.length * 2);
    c.set(this.creaseData);
    this.creaseData = c;
    const idx = new Uint32Array(this.creaseIdx.length * 2);
    idx.set(this.creaseIdx);
    this.creaseIdx = idx;
  }
  _key(p) {
    return `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)},${Math.round(p[2] * 100)}`;
  }
  _accumNormal(p, n) {
    const k = this._key(p);
    let a = this.nAcc.get(k);
    if (!a) { a = [0, 0, 0]; this.nAcc.set(k, a); }
    a[0] += n[0]; a[1] += n[1]; a[2] += n[2];
  }
  tri(a, b, c, tone = 0) {
    if (this.paperCount + 3 > this.paper.length / 10) this._growPaper();
    const ab = sub3(b, a), ac = sub3(c, a);
    const n = norm3(cross3(ab, ac));
    this._accumNormal(a, n); this._accumNormal(b, n); this._accumNormal(c, n);
    let o = this.paperCount * 10;
    const p = this.paper;
    const put = (v, bx, by, bz) => {
      p[o] = v[0]; p[o + 1] = v[1]; p[o + 2] = v[2];
      p[o + 3] = n[0]; p[o + 4] = n[1]; p[o + 5] = n[2];
      p[o + 6] = bx; p[o + 7] = by; p[o + 8] = bz;
      p[o + 9] = tone;
      o += 10;
    };
    put(a, 1, 0, 0); put(b, 0, 1, 0); put(c, 0, 0, 1);
    this.paperCount += 3;
    return n;
  }
  quad(a, b, c, d, tone = 0) {
    this.tri(a, b, c, tone);
    this.tri(a, c, d, tone);
  }
  crease(a, b, type = 0, width = 0.012) {
    if (this.creaseCount + 1 > this.creaseData.length / 44) this._growCrease();
    const na = this.nAcc.get(this._key(a)) || [0, 1, 0];
    const nb = this.nAcc.get(this._key(b)) || [0, 1, 0];
    const n = norm3([na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]]);
    const d = sub3(b, a);
    let side = cross3(d, n);
    if (dot3(side, side) < 1e-9) side = cross3(d, [0, 1, 0]);
    side = scale3(norm3(side), width * 1.5);
    let o = this.creaseCount * 44;
    const c = this.creaseData;
    const put = (p, sd) => {
      c[o] = p[0]; c[o + 1] = p[1]; c[o + 2] = p[2];
      c[o + 3] = n[0]; c[o + 4] = n[1]; c[o + 5] = n[2];
      c[o + 6] = side[0]; c[o + 7] = side[1]; c[o + 8] = side[2];
      c[o + 9] = type; c[o + 10] = sd;
      o += 11;
    };
    put(a, -1); put(a, 1);
    put(b, -1); put(b, 1);
    const io = this.creaseCount * 6;
    const base = this.creaseCount * 4;
    this.creaseIdx.set([base, base + 1, base + 2, base + 1, base + 3, base + 2], io);
    this.creaseCount++;
  }
  result() {
    return {
      paper: this.paper.subarray(0, this.paperCount * 10),
      paperVertices: this.paperCount,
      crease: this.creaseData.subarray(0, this.creaseCount * 44),
      creaseIndices: this.creaseIdx.subarray(0, this.creaseCount * 6),
      creaseCount: this.creaseCount,
    };
  }
}

// ---------------------------------------------------------------------------
// Localized fold ripple / harmonic click waves
// ---------------------------------------------------------------------------
export function foldInfluence(p, ctx) {
  let delta = 0;
  const wind = ctx.wind;
  if (ctx.pointer.active && wind > 0.001) {
    const pp = ctx.pointer.world;
    const dx = p[0] - pp[0], dy = p[1] - pp[1], dz = p[2] - pp[2];
    const d2 = dx * dx + (dy * dy * 0.55) + dz * dz;
    if (d2 < 16) {
      const g = Math.exp(-d2 / 3.2);
      delta += wind * g * (0.26 + 0.12 * Math.sin(ctx.time * 3.1 - Math.sqrt(d2) * 2.2));
    }
  }
  for (let i = 0; i < ctx.ripples.length; i++) {
    const r = ctx.ripples[i];
    const age = ctx.time - r.t0;
    if (age < 0 || age > 5.5) continue;
    const dx = p[0] - r.pos[0], dy = p[1] - r.pos[1], dz = p[2] - r.pos[2];
    const d = Math.hypot(dx, dy * 0.7, dz);
    const front = age * 5.2;
    const env = Math.exp(-((d - front) * (d - front)) / 2.4) * Math.exp(-age * 0.62);
    delta += r.strength * wind * env * Math.cos((d - front) * 2.6) * 0.42;
  }
  return delta;
}

// ---------------------------------------------------------------------------
// 1. Miura-Ori — exact rigid-fold kinematics
// tan(rhoB/2) = cos(alpha) * tan(rhoA/2)
// ---------------------------------------------------------------------------
const MIURA_COLS = 11;   // periods along chevron axis -> 22 chevron steps
const MIURA_ROWS = 14;   // straight-crease steps
const MIURA_A = 0.56;    // chevron segment length
const MIURA_S = 0.78;    // straight-crease segment length
const MIURA_ALPHA = 0.78; // sector angle ~44.7 deg
const MSA = Math.sin(MIURA_ALPHA), MCA = Math.cos(MIURA_ALPHA);

// 3x3 matrix helpers (column vectors) for exact rigid panel frames
function matMul(Q, R) {
  return [0, 1, 2].map((j) => [0, 1, 2].map((i) =>
    Q[0][i] * R[j][0] + Q[1][i] * R[j][1] + Q[2][i] * R[j][2]));
}
function matVec(Q, v) {
  return [0, 1, 2].map((i) => Q[0][i] * v[0] + Q[1][i] * v[1] + Q[2][i] * v[2]);
}
function matRot(Q, k, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  const R = [
    [0, 1, 2].map((i) => k[0] * k[i] * t + (i === 0 ? c : 0)),
    [0, 1, 2].map((i) => k[1] * k[i] * t + (i === 1 ? c : 0)),
    [0, 1, 2].map((i) => k[2] * k[i] * t + (i === 2 ? c : 0)),
  ];
  const K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) R[j][i] += s * K[j][i];
  return matMul(Q, R);
}
const MIURA_ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const miuraFlat = (i, j) => [i * MIURA_A * MSA, j * MIURA_S + (i & 1 ? MIURA_A * MCA : 0), 0];
const miuraChev = (i) => norm3([MSA, i & 1 ? -MCA : MCA, 0]);

// Exact rigid-fold unit cell via panel-frame propagation on a small patch.
// Fold relation: tan(rhoB/2) = cos(alpha) * tan(rhoA/2).
const miuraCellCache = new Map();
function miuraCell(rhoA) {
  const ck = Math.round(rhoA * 60);
  const cached = miuraCellCache.get(ck);
  if (cached) return cached;
  rhoA = ck / 60;
  const rhoB = 2 * Math.atan(MCA * Math.tan(rhoA * 0.5));
  const rhoC = -rhoA;
  const rhoV = (i) => (i & 1 ? rhoB : -rhoB);
  const panels = new Map();
  panels.set('0,-1', { Q: MIURA_ID, o: [0, 0, 0] });
  const queue = [[0, -1]];
  let head = 0;
  while (head < queue.length && head < 22) {
    const [i, j] = queue[head++];
    const P = panels.get(i + ',' + j), Q = P.Q, o = P.o;
    const fp = (ci, cj) => {
      const fl = miuraFlat(ci, cj);
      const w = matVec(Q, [fl[0] - miuraFlat(i, j)[0], fl[1] - miuraFlat(i, j)[1], 0]);
      return [o[0] + w[0], o[1] + w[1], o[2] + w[2]];
    };
    for (const [ni, nj] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (ni < -1 || ni > 3 || nj < -2 || nj > 2 || panels.has(ni + ',' + nj)) continue;
      let axis, rho, side;
      if (ni === i + 1) { axis = [0, 1, 0]; rho = rhoV(i + 1); side = -1; }
      else if (ni === i - 1) { axis = [0, 1, 0]; rho = rhoV(i); side = 1; }
      else if (nj === j + 1) { axis = miuraChev(i); rho = rhoC; side = 1; }
      else { axis = miuraChev(i); rho = rhoC; side = -1; }
      const u = matVec(Q, axis);
      const NQ = side > 0 ? matRot(Q, u, -rho) : matRot(Q, u, rho);
      let shared = null;
      for (const [ci, cj] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) {
        if ((ci === ni || ci === ni + 1) && (cj === nj || cj === nj + 1)) { shared = [ci, cj]; break; }
      }
      const sPos = fp(shared[0], shared[1]);
      const oF = miuraFlat(ni, nj), sF = miuraFlat(shared[0], shared[1]);
      const dW = matVec(NQ, [oF[0] - sF[0], oF[1] - sF[1], 0]);
      panels.set(ni + ',' + nj, { Q: NQ, o: [sPos[0] + dW[0], sPos[1] + dW[1], sPos[2] + dW[2]] });
      queue.push([ni, nj]);
    }
  }
  const foldPos = (i, j) => {
    const fl = miuraFlat(i, j);
    for (const [key, P] of panels) {
      const [pi, pj] = key.split(',').map(Number);
      if (i >= pi && i <= pi + 1 && j >= pj && j <= pj + 1) {
        const w = matVec(P.Q, [fl[0] - miuraFlat(pi, pj)[0], fl[1] - miuraFlat(pi, pj)[1], 0]);
        return [P.o[0] + w[0], P.o[1] + w[1], P.o[2] + w[2]];
      }
    }
    return [0, 0, 0];
  };
  const E00 = foldPos(0, 0), O00 = foldPos(1, 0), E20 = foldPos(2, 0), E01 = foldPos(0, 1);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const Tx = sub(E20, E00), Ty = sub(E01, E00);
  const eU = norm3(Tx);
  const eN = norm3(cross3(Tx, Ty));
  const eV = norm3(cross3(eN, eU));
  const center = add3(add3(add3(E00, scale3(Tx, MIURA_COLS * 0.5)), scale3(Ty, MIURA_ROWS * 0.5)),
                      scale3(sub3(O00, E00), 0.5));
  const cell = { E00, O00, Tx, Ty, eU, eV, eN, center };
  if (miuraCellCache.size < 220) miuraCellCache.set(ck, cell);
  return cell;
}

export function miuraVertex(i, j, cell, out = [0, 0, 0]) {
  const m = Math.floor(i * 0.5);
  const odd = i & 1;
  let x = cell.E00[0] + m * cell.Tx[0] + j * cell.Ty[0] + (odd ? cell.O00[0] - cell.E00[0] : 0);
  let y = cell.E00[1] + m * cell.Tx[1] + j * cell.Ty[1] + (odd ? cell.O00[1] - cell.E00[1] : 0);
  let z = cell.E00[2] + m * cell.Tx[2] + j * cell.Ty[2] + (odd ? cell.O00[2] - cell.E00[2] : 0);
  x -= cell.center[0]; y -= cell.center[1]; z -= cell.center[2];
  const u = dot3([x, y, z], cell.eU);
  const v = dot3([x, y, z], cell.eV);
  const h = dot3([x, y, z], cell.eN);
  // Suspended pavilion: exact corrugation h lifts/dips in world elevation.
  out[0] = u * 1.06;
  out[1] = 3.45 + h * 1.55 + 0.26 * Math.cos(u * 0.17) * Math.cos(v * 0.15);
  out[2] = v * 1.06;
  return out;
}

export function buildMiura(builder, ctx) {
  const I = MIURA_COLS * 2, J = MIURA_ROWS;
  const base = 0.10 + ctx.foldPhase * 2.40;
  const breathe = ctx.autoBreathe ? Math.sin(ctx.time * (0.55 + ctx.tempo * 0.75)) * 0.50 : 0;
  const grid = new Array((I + 1) * (J + 1));
  const meanRho = clamp(base + breathe, 0.08, 2.72);
  const meanCell = miuraCell(meanRho);
  const probe = [0, 0, 0];
  const cellCache = new Map();
  for (let j = 0; j <= J; j++) {
    for (let i = 0; i <= I; i++) {
      const idx = i + j * (I + 1);
      miuraVertex(i, j, meanCell, probe);
      const local = clamp(base + breathe + foldInfluence(probe, ctx) * 0.85, 0.06, 2.76);
      let cell = meanCell;
      if (Math.abs(local - meanRho) > 0.006) {
        const key = Math.round(local * 45);
        cell = cellCache.get(key);
        if (!cell) { cell = miuraCell(key / 45); cellCache.set(key, cell); }
      }
      grid[idx] = miuraVertex(i, j, cell, [0, 0, 0]);
    }
  }
  for (let j = 0; j < J; j++) {
    for (let i = 0; i < I; i++) {
      const a = grid[i + j * (I + 1)];
      const b = grid[i + 1 + j * (I + 1)];
      const c = grid[i + 1 + (j + 1) * (I + 1)];
      const d = grid[i + (j + 1) * (I + 1)];
      const tone = ((i >> 1) + j) & 1 ? 0.15 : 0.85;
      builder.quad(a, b, c, d, tone);
      if (ctx.blueprint) {
        // Chevron crease (alternating mountain / valley)
        builder.crease(a, b, (i + j) & 1 ? 0 : 1, 0.011);
        // Straight-crease hinge (alternating by column)
        builder.crease(a, d, i & 1 ? 1 : 0, 0.011);
        if (i === I - 1) builder.crease(b, c, (i + j) & 1 ? 0 : 1, 0.011);
        if (j === J - 1) builder.crease(d, c, i & 1 ? 1 : 0, 0.011);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Waterbomb Geodesic Bloom — degree-6 symmetric waterbomb vertex kinematics
// Exact unit vectors: qT=(0,cosφ,sinφ), qA=(√2/2)(1,cosφ,sinφ), ...
// ---------------------------------------------------------------------------
const WB_RINGS = 7;
const WB_SEGS = 24;

export function buildWaterbomb(builder, ctx) {
  const R = WB_RINGS, N = WB_SEGS;
  const base = 0.10 + ctx.foldPhase * 1.34;
  const breathe = ctx.autoBreathe ? Math.sin(ctx.time * (0.48 + ctx.tempo * 0.7)) * 0.32 : 0;
  const twist = 0.18 * Math.sin(ctx.time * (0.24 + ctx.tempo * 0.32)) + ctx.foldPhase * 0.42;
  const phiGrid = new Float32Array((R + 1) * N);
  const seam = new Array((R + 1) * (N + 1));
  const p = [0, 0, 0];

  for (let r = 0; r <= R; r++) {
    const v = r / R;
    for (let k = 0; k <= N; k++) {
      const kk = k % N;
      const theta = (kk / N) * TAU + twist * (v - 0.5) + (r & 1 ? Math.PI / N : 0);
      p[0] = 3.25 * Math.cos(theta);
      p[1] = 1.45 + (v - 0.5) * 3.0;
      p[2] = 3.25 * Math.sin(theta);
      const phi = clamp(base + breathe + foldInfluence(p, ctx) * 0.72, 0.03, 1.5);
      phiGrid[kk + r * N] = phi;
      const bloom = Math.sin(v * Math.PI);
      const sphere = Math.sin(v * Math.PI * 0.82 + 0.22);
      const rad = 1.95 + 1.45 * sphere + 0.85 * Math.sin(phi) * bloom + 0.20 * Math.cos(r * Math.PI) * Math.cos(phi);
      const h = 1.95 + (v - 0.5) * (3.1 * Math.cos(phi) + 1.6) + 0.42 * Math.sin(r * Math.PI * 0.55) * Math.sin(phi);
      seam[k + r * (N + 1)] = [rad * Math.cos(theta), h, rad * Math.sin(theta)];
    }
  }

  const mid = (a, b) => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
  for (let r = 0; r < R; r++) {
    for (let k = 0; k < N; k++) {
      const BL = seam[k + r * (N + 1)];
      const BR = seam[k + 1 + r * (N + 1)];
      const TL = seam[k + (r + 1) * (N + 1)];
      const TR = seam[k + 1 + (r + 1) * (N + 1)];
      const topMid = mid(TL, TR), botMid = mid(BL, BR);
      const O = mid(mid(BL, BR), mid(TL, TR));
      const phi = phiGrid[k + r * N];
      // Exact waterbomb unit centre lift: sin(phi) radial-pleat amplitude.
      const radial = norm3([O[0], 0, O[2]]);
      const pleat = Math.sin(phi) * 0.34 * ((r + k) & 1 ? 1 : -1);
      const center = [O[0] + radial[0] * pleat, O[1] + Math.cos(phi) * 0.14 * ((k & 1) ? 1 : -1), O[2] + radial[2] * pleat];
      const tone = ((r + k) & 1) ? 0.92 : 0.18;
      // Six waterbomb triangles around the degree-6 central vertex
      builder.tri(center, BR, TR, tone);
      builder.tri(center, TR, topMid, 1 - tone);
      builder.tri(center, topMid, TL, tone);
      builder.tri(center, TL, BL, 1 - tone);
      builder.tri(center, BL, botMid, tone);
      builder.tri(center, botMid, BR, 1 - tone);
      if (ctx.blueprint) {
        const ty = k & 1 ? 0 : 1;
        builder.crease(center, BR, ty, 0.009);
        builder.crease(center, TR, 1 - ty, 0.009);
        builder.crease(center, topMid, ty, 0.009);
        builder.crease(center, TL, 1 - ty, 0.009);
        builder.crease(center, BL, ty, 0.009);
        builder.crease(center, botMid, 1 - ty, 0.009);
        builder.crease(TL, TR, r & 1 ? 0 : 1, 0.009);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Hyperbolic Pleated Saddle — concentric-square accordion hypar
// ---------------------------------------------------------------------------
const SADDLE_RINGS = 11;
const SADDLE_PER_SIDE = 12;

function squarePerimeter(t, out) {
  const s = Math.floor(t * 4) & 3;
  const u = (t * 4) - Math.floor(t * 4);
  if (s === 0) { out[0] = u * 2 - 1; out[1] = -1; }
  else if (s === 1) { out[0] = 1; out[1] = u * 2 - 1; }
  else if (s === 2) { out[0] = 1 - u * 2; out[1] = 1; }
  else { out[0] = -1; out[1] = 1 - u * 2; }
  return out;
}

export function buildSaddle(builder, ctx) {
  const K = SADDLE_RINGS, M = SADDLE_PER_SIDE * 4;
  const base = 0.08 + ctx.foldPhase * 0.92;
  const breathe = ctx.autoBreathe ? Math.sin(ctx.time * (0.44 + ctx.tempo * 0.65)) * 0.28 : 0;
  const twist = 0.34 * Math.sin(ctx.time * (0.28 + ctx.tempo * 0.35)) + ctx.foldPhase * 0.65;
  const grid = new Array((K + 1) * M);
  const q2 = [0, 0];
  const probe = [0, 0, 0];

  for (let k = 0; k <= K; k++) {
    const v = (k + 0.35) / (K + 0.35);
    const ang = twist * (v - 0.35) + k * 0.028;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    for (let m = 0; m < M; m++) {
      squarePerimeter(m / M, q2);
      const pleat = clamp(base + breathe + 0.16 * Math.sin(v * Math.PI * 3 - ctx.time * 0.9), 0, 1.2);
      const contract = 1 - 0.22 * pleat * Math.sin(v * Math.PI);
      const r = 5.2 * v * contract;
      const lx = q2[0] * r, lz = q2[1] * r;
      probe[0] = lx * cs - lz * sn;
      probe[1] = 2.4 + 0.72 * (lx * lx - lz * lz) / 20;
      probe[2] = lx * sn + lz * cs;
      const infl = foldInfluence(probe, ctx);
      const localPleat = clamp(pleat + infl * 0.65, 0, 1.25);
      const hypar = 0.62 * (lx * lx - lz * lz) / 18;
      const accordion = (k & 1 ? 1 : -1) * localPleat * (0.28 + 0.62 * Math.sin(v * Math.PI));
      const y = 2.45 + hypar + accordion + 0.24 * Math.sin(ctx.time * 0.4 + v * 4) * (ctx.autoBreathe ? 1 : 0.3);
      grid[k * M + m] = [probe[0], y, probe[2]];
    }
  }
  for (let k = 0; k < K; k++) {
    for (let m = 0; m < M; m++) {
      const m2 = (m + 1) % M;
      const a = grid[k * M + m], b = grid[k * M + m2];
      const c = grid[(k + 1) * M + m2], d = grid[(k + 1) * M + m];
      const tone = ((k + (m >> 2)) & 1) ? 0.88 : 0.16;
      builder.quad(a, b, c, d, tone);
      if (ctx.blueprint) {
        builder.crease(a, d, k & 1 ? 0 : 1, 0.011);
        builder.crease(a, b, (k + (m >> 2)) & 1 ? 1 : 0, 0.011);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Crane Flock — articulated folding cranes + 3D boid murmuration
// ---------------------------------------------------------------------------
const FLOCK_N = 12;
const FLOCK_SPACING = 1.28;
const CRANE_COUNT = FLOCK_N * FLOCK_N;

// 4x4 flat square grid -> crane geometry (local +y forward, +z up)
const CRANE_FLAT = [];
const CRANE_FOLDED = [];
for (let v = 0; v < 4; v++) {
  for (let u = 0; u < 4; u++) {
    CRANE_FLAT.push([(u - 1.5) * 0.4, (v - 1.5) * 0.4, 0]);
  }
}
// Rows v=3 (head/beak), v=2 (neck), v=1 (body + wing roots), v=0 (tail + wingtips)
const FOLDED_ROWS = [
  [[-1.18, 0.02, 0.48], [-0.022, -1.02, 0.72], [0.022, -1.02, 0.72], [1.18, 0.02, 0.48]],
  [[-0.52, 0.14, 0.26], [-0.075, 0.00, 0.02], [0.075, 0.00, 0.02], [0.52, 0.14, 0.26]],
  [[-0.028, 0.52, 0.58], [-0.012, 0.56, 0.60], [0.012, 0.56, 0.60], [0.028, 0.52, 0.58]],
  [[-0.022, 0.90, 0.86], [-0.008, 1.18, 0.82], [0.008, 1.18, 0.82], [0.022, 0.90, 0.86]],
];
for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) CRANE_FOLDED.push(FOLDED_ROWS[v][u]);

const CRANE_TRIS = [];
const CRANE_EDGES = [];
for (let v = 0; v < 3; v++) {
  for (let u = 0; u < 3; u++) {
    const a = u + v * 4, b = a + 1, c = a + 5, d = a + 4;
    if (((u + v) & 1) === 0) {
      CRANE_TRIS.push([a, b, c], [a, c, d]);
      CRANE_EDGES.push([a, c, 0], [a, b, 1], [b, c, 0], [a, d, 1], [d, c, 0]);
    } else {
      CRANE_TRIS.push([a, b, d], [b, c, d]);
      CRANE_EDGES.push([b, d, 0], [a, b, 1], [a, d, 0], [b, c, 1], [c, d, 0]);
    }
  }
}

// Fold stage per grid vertex (crease-by-crease choreography)
function vertexStage(u, v) {
  if (v === 3) return 0.50;            // head / beak closes last
  if (v === 2) return 0.36;            // neck rises
  if (u === 0 || u === 3) return 0.24; // wings unfold
  if (v === 0) return 0.30;            // tail lifts
  return 0.10;                         // preliminary base
}

export class CraneFlock {
  constructor() {
    const rnd = mulberry32(20261224);
    this.cranes = [];
    for (let gy = 0; gy < FLOCK_N; gy++) {
      for (let gx = 0; gx < FLOCK_N; gx++) {
        const lx = (gx - (FLOCK_N - 1) * 0.5) * FLOCK_SPACING;
        const lz = (gy - (FLOCK_N - 1) * 0.5) * FLOCK_SPACING;
        const ca = Math.cos(-0.85), sa = Math.sin(-0.85);
        const x = lx * ca + lz * sa;
        const z = -lx * sa + lz * ca;
        const y = 2.75 + 0.20 * Math.sin(gx * 0.55 + gy * 0.4);
        this.cranes.push({
          home: [x, y, z],
          pos: [x, y, z],
          vel: [-0.75 * 0.3, 0, 0.66 * 0.3],
          phase: rnd() * TAU,
          seed: rnd(),
          release: 0,
          bank: 0,
        });
      }
    }
    this.lastRelease = false;
  }

  step(ctx, dt) {
    const cranes = this.cranes;
    const targetRelease = ctx.flockReleased ? 1 : 0;
    const pointer = ctx.pointer;
    const burst = ctx.flockBurst;
    const tempo = 0.6 + ctx.tempo * 1.1;

    for (let i = 0; i < cranes.length; i++) {
      const c = cranes[i];
      const d = c.release + (targetRelease - c.release) * clamp(dt * 1.15, 0, 1);
      c.release = d;
      const home = c.home;
      // Floating lattice position with a gentle choreographed sway
      const lx = home[0] + Math.sin(ctx.time * 0.55 + c.phase) * 0.06;
      const ly = home[1] + Math.sin(ctx.time * 0.8 + home[0] * 0.4 + home[2] * 0.35) * 0.10;
      const lz = home[2] + Math.cos(ctx.time * 0.5 + c.phase) * 0.06;

      // Separation, alignment, cohesion from nearby cranes (sampled neighbours)
      let sepX = 0, sepY = 0, sepZ = 0, aliX = 0, aliY = 0, aliZ = 0, cohX = 0, cohY = 0, cohZ = 0, cnt = 0;
      const stride = 7;
      for (let j = ((i * stride) % cranes.length); j < cranes.length; j += stride) {
        if (j === i) continue;
        const o = cranes[j];
        const dx = c.pos[0] - o.pos[0], dy = c.pos[1] - o.pos[1], dz = c.pos[2] - o.pos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 0.001 && d2 < 2.4) {
          const inv = 1 / (d2 + 0.12);
          sepX += dx * inv; sepY += dy * inv; sepZ += dz * inv;
          aliX += o.vel[0]; aliY += o.vel[1]; aliZ += o.vel[2];
          cohX += o.pos[0]; cohY += o.pos[1]; cohZ += o.pos[2];
          cnt++;
        }
      }
      if (cnt) {
        aliX /= cnt; aliY /= cnt; aliZ /= cnt;
        cohX = cohX / cnt - c.pos[0]; cohY = cohY / cnt - c.pos[1]; cohZ = cohZ / cnt - c.pos[2];
      }
      let ax = sepX * 2.4 + (aliX - c.vel[0]) * 1.1 + cohX * 0.35;
      let ay = sepY * 2.2 + (aliY - c.vel[1]) * 1.1 + cohY * 0.35;
      let az = sepZ * 2.4 + (aliZ - c.vel[2]) * 1.1 + cohZ * 0.35;

      // Murmuration tornado: tangential orbit around the gallery axis + vertical uplift
      const rad = Math.hypot(c.pos[0], c.pos[2]) + 0.001;
      const tangX = -c.pos[2] / rad, tangZ = c.pos[0] / rad;
      const orbitSpeed = (1.5 + ctx.wind * 1.2 + burst * 2.2) * tempo;
      ax += tangX * orbitSpeed * 2.4 + (3.4 - rad) * (-c.pos[0] / rad) * 3.0;
      az += tangZ * orbitSpeed * 2.4 + (3.4 - rad) * (-c.pos[2] / rad) * 3.0;
      ay += Math.sin(ctx.time * 0.65 + c.phase) * 0.95 + (4.8 - c.pos[1]) * 1.75;

      // Pointer banking / parting
      if (pointer.active) {
        const pp = pointer.world;
        const dx = c.pos[0] - pp[0], dy = c.pos[1] - pp[1], dz = c.pos[2] - pp[2];
        const dd = Math.hypot(dx, dy, dz) + 0.001;
        if (dd < 5.5) {
          const f = (1 - dd / 5.5) * (1.2 + ctx.wind * 3.2);
          ax += (dx / dd) * f; ay += (dy / dd) * f * 0.6; az += (dz / dd) * f;
        }
      }
      // Click burst: swirl acceleration
      if (burst > 0.01) {
        ax += tangX * burst * 5.0; az += tangZ * burst * 5.0;
        ay += burst * 1.6 * Math.sin(c.phase);
      }

      const speed = Math.hypot(c.vel[0], c.vel[1], c.vel[2]);
      const maxSpeed = (2.1 + ctx.wind * 1.4 + burst * 1.8) * tempo;
      const damp = 1.35;
      c.vel[0] += (ax - c.vel[0] * damp) * dt;
      c.vel[1] += (ay - c.vel[1] * damp) * dt;
      c.vel[2] += (az - c.vel[2] * damp) * dt;
      const ns = Math.hypot(c.vel[0], c.vel[1], c.vel[2]) || 1;
      if (ns > maxSpeed) {
        const s = maxSpeed / ns;
        c.vel[0] *= s; c.vel[1] *= s; c.vel[2] *= s;
      }
      c.pos[0] += c.vel[0] * dt;
      c.pos[1] += c.vel[1] * dt;
      c.pos[2] += c.vel[2] * dt;
      if (c.pos[1] < 0.55) { c.pos[1] = 0.55; c.vel[1] = Math.abs(c.vel[1]) * 0.5; }
      if (c.pos[1] > 7.5) { c.pos[1] = 7.5; c.vel[1] = -Math.abs(c.vel[1]) * 0.5; }
      const turn = (tangX * c.vel[2] - tangZ * c.vel[0]) / (speed + 0.5);
      c.bank += (clamp(turn * 0.35, -0.6, 0.6) - c.bank) * clamp(dt * 3, 0, 1);
      // Keep flight position anchored softly to home while regrouping
      const anchor = (1 - d) * 4.5;
      c.pos[0] += (lx - c.pos[0]) * clamp(anchor * dt, 0, 1);
      c.pos[1] += (ly - c.pos[1]) * clamp(anchor * dt, 0, 1);
      c.pos[2] += (lz - c.pos[2]) * clamp(anchor * dt, 0, 1);
    }
  }

  build(builder, ctx) {
    const cranes = this.cranes;
    const flutter = ctx.autoBreathe ? 0 : 0;
    for (let ci = 0; ci < cranes.length; ci++) {
      const c = cranes[ci];
      const rel = c.release;
      // Choreographed crease-by-crease wave across the lattice
      const wave = Math.sin(ctx.time * (0.7 + ctx.tempo * 0.6) - (c.home[0] + c.home[2]) * 0.42) * 0.12;
      const baseFold = clamp(ctx.foldPhase + wave + flutter + foldInfluence(c.pos, ctx) * 0.28, 0, 1.18);
      const F = norm3(c.vel);
      const dirX = -0.75, dirZ = 0.66;
      const fwd = norm3([lerp(dirX, F[0], rel), lerp(0, F[1], rel), lerp(dirZ, F[2], rel)]);
      const right = norm3(cross3(fwd, [0, 1, 0]));
      if (dot3(right, right) < 0.1) right[0] = 1;
      const up0 = cross3(right, fwd);
      const up = norm3(rotAxis(up0, fwd, c.bank * rel));
      const scale = lerp(0.86, 0.66, rel);
      const flap = Math.sin(ctx.time * (4.2 + ctx.tempo * 4 + ctx.flockBurst * 9) + c.phase) * (0.16 + 0.44 * rel + ctx.flockBurst * 0.35);
      const verts = new Array(16);
      for (let vi = 0; vi < 16; vi++) {
        const u = vi & 3, v = vi >> 2;
        const s = smoothstep(vertexStage(u, v) - 0.14, vertexStage(u, v) + 0.12, baseFold);
        let lx = lerp(CRANE_FLAT[vi][0], CRANE_FOLDED[vi][0], s);
        let ly = lerp(CRANE_FLAT[vi][1], CRANE_FOLDED[vi][1], s);
        let lz = lerp(CRANE_FLAT[vi][2], CRANE_FOLDED[vi][2], s);
        // Wing flap rotation about body-longitudinal hinge
        if (u === 0 || u === 3) {
          const hingeX = u === 0 ? -0.12 : 0.12;
          const side = u === 0 ? -1 : 1;
          const a = flap * side * s;
          const rx = lx - hingeX, rz = lz - 0.10;
          const ca = Math.cos(a), sa = Math.sin(a);
          lx = hingeX + rx * ca + rz * sa;
          lz = 0.10 - rx * sa + rz * ca;
        }
        verts[vi] = [
          c.pos[0] + (right[0] * lx + fwd[0] * ly + up[0] * lz) * scale,
          c.pos[1] + (right[1] * lx + fwd[1] * ly + up[1] * lz) * scale,
          c.pos[2] + (right[2] * lx + fwd[2] * ly + up[2] * lz) * scale,
        ];
      }
      const tone = 0.2 + c.seed * 0.7;
      for (let t = 0; t < CRANE_TRIS.length; t++) {
        const [a, b, d] = CRANE_TRIS[t];
        builder.tri(verts[a], verts[b], verts[d], tone);
      }
      if (ctx.blueprint) {
        for (let e = 0; e < CRANE_EDGES.length; e++) {
          const [a, b, ty] = CRANE_EDGES[e];
          builder.crease(verts[a], verts[b], ty, 0.005);
        }
      }
    }
  }
}

export const flock = new CraneFlock();
