// kinematics.js — the four origami architectures.
//
// Every architecture is a rigid-fold kinematic system: facets are rigid panels
// hinged along creases, driven by a single fold phase (0 = flat sheet,
// 1 = fully folded) plus localized ripple fields. Geometry is emitted as a
// dynamic triangle soup — stride 10 floats:
//   pos(3) normal(3) seed tint creaseGlow spare
// Blueprint crease lines use stride 7: pos(3) rgb(3) foldType(1),
// foldType > 0.5 = mountain, else valley.

import { clamp, lerp, smoothstep, norm3, cross3, dot3 } from './mathlib.js';

const TAU = Math.PI * 2;
export const STRIDE = 10;

const MOUNTAIN = [0.80, 0.16, 0.10]; // vermilion red
const VALLEY = [0.13, 0.30, 0.78];   // cobalt blue

class WaveSet {
  constructor() { this.waves = []; }
  add(p, strength = 1, t0 = 0) {
    this.waves.push({ p: [p[0], p[1], p[2]], t0, s: strength });
    if (this.waves.length > 6) this.waves.shift();
  }
  // Radial harmonic displacement field at world point p, time t (seconds).
  eval(p, t, speed = 6.5, width = 1.7) {
    let amp = 0;
    for (const w of this.waves) {
      const age = t - w.t0;
      if (age < 0 || age > 3.2) continue;
      const d = Math.hypot(p[0] - w.p[0], p[1] - w.p[1], p[2] - w.p[2]);
      const x = (d - age * speed) / width;
      amp += Math.exp(-x * x) * Math.sin(x * 2.4 - age * 3.0)
           * w.s * Math.exp(-age * 1.1) * Math.exp(-d * 0.05);
    }
    return amp;
  }
  prune(t) { this.waves = this.waves.filter((w) => t - w.t0 < 3.4); }
}

function pushLine(out, p, q, mountain) {
  const c = mountain ? MOUNTAIN : VALLEY;
  out.push(p[0], p[1], p[2], c[0], c[1], c[2], mountain ? 1 : 0);
  out.push(q[0], q[1], q[2], c[0], c[1], c[2], mountain ? 1 : 0);
}

// ————————————————————————————————————————————————————————————————————————
// 1. MIURA-ORI KINETIC CANOPY — exact rigid-fold kinematics.
//
// Flat crease pattern:  V(i,j) = i·a·x̂ + j·b·(cosα·x̂ + sinα·ŷ)
// (a sheared parallelogram grid; every panel is a congruent a×b parallelogram
// with interior angle α).
//
// The one-parameter rigid fold (Schenk & Guest): every vertical edge keeps
// length b and its x-projection b·cosα (panels stay congruent), while its
// in-plane component compresses by cosφ and its out-of-plane component grows
// by sinφ, alternating sign with row parity:
//
//   d_j = b·(cosα, sinα·cosφ, sinα·sinφ·(−1)^j)
//   V(i,j) = ( i·a + j·b·cosα ,
//              j·b·sinα·cosφ ,
//              b·sinα·sinφ·((1−(−1)^j)/2) )
//
// φ = 0 → flat sheet;  φ → π/2 → the classic collapsed flat-pack stack.
// The canopy is presented rotated 90° about X so the tessellation hangs
// horizontally like a suspended pavilion roof, with φ driving the vertical
// relief and the auxetic compression.
// ————————————————————————————————————————————————————————————————————————
export class MiuraCanopy {
  constructor() {
    this.nx = 26; this.ny = 14;
    this.a = 0.60; this.b = 0.56;
    this.alpha = (104 * Math.PI) / 180;
    this.height = 5.2;
    this.maxPhi = (78 * Math.PI) / 180;
    this.waves = new WaveSet();
    this.ripple = { p: [0, this.height, 0], s: 0 };
    this.t = 0;
  }

  addWave(p, s) { this.waves.add(p, s, this.t); }
  update(dt) { this.t += dt; this.waves.prune(this.t); }

  // Exact folded lattice vertex (i,j) at fold phase f ∈ [0,1], with ripple.
  vertex(i, j, f, rippleStrength, out) {
    const { a, b, alpha, nx, ny, height, maxPhi } = this;
    const phi = f * maxPhi;
    const ca = Math.cos(alpha), sa = Math.sin(alpha);
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const u = i - nx / 2, v = j - ny / 2;
    const zig = ((1 - (j & 1 ? -1 : 1)) / 2); // 1 for odd rows, 0 for even
    // exact Miura coordinates (canopy frame: x span, y vertical relief, z depth)
    let x = u * a + v * b * ca;
    let y = height + (zig - 0.5) * b * sa * sp;
    let z = v * b * sa * cp;
    // localized fold ripple: pointer tightens the fold near itself
    const rp = this.ripple.p;
    const dr2 = (x - rp[0]) * (x - rp[0]) + (y - rp[1]) * (y - rp[1]) + (z - rp[2]) * (z - rp[2]);
    const infl = Math.exp(-dr2 * 0.055) * rippleStrength;
    const w = this.waves.eval([x, y, z], this.t) * 0.55;
    y += -infl * 0.42 * (0.4 + 0.6 * sp) + w * 0.5;
    x += (x - rp[0]) * 0.05 * infl + w * 0.18;
    z += (z - rp[2]) * 0.05 * infl + w * 0.14;
    out[0] = x; out[1] = y; out[2] = z;
  }

  build(f, rippleStrength, out) {
    const { nx, ny } = this;
    let o = 0;
    const V = [];
    const tmp = [0, 0, 0];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        this.vertex(i, j, f, rippleStrength, tmp);
        V.push([tmp[0], tmp[1], tmp[2]]);
      }
    const idx = (i, j) => j * (nx + 1) + i;
    const t = this.t;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p00 = V[idx(i, j)], p10 = V[idx(i + 1, j)];
        const p01 = V[idx(i, j + 1)], p11 = V[idx(i + 1, j + 1)];
        // normal must face UP (canopy reads as front face from above)
        const n = norm3(cross3(
          [p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2]],
          [p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2]]));
        const seed = ((i * 31 + j * 17) % 97) / 97;
        const tint = ((i + j) & 1) ? 0.85 : 0.12;
        const glow = 0.30 + 0.35 * Math.abs(Math.sin(i * 0.55 + j * 0.9 + t * 0.35));
        const vert = (p) => {
          out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2];
          out[o++] = n[0]; out[o++] = n[1]; out[o++] = n[2];
          out[o++] = seed; out[o++] = tint; out[o++] = glow; out[o++] = 0;
        };
        vert(p00); vert(p11); vert(p10);
        vert(p00); vert(p01); vert(p11);
      }
    }
    return o / STRIDE;
  }

  buildLines(f, rippleStrength, out) {
    const { nx, ny } = this;
    const V = [];
    const tmp = [0, 0, 0];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        this.vertex(i, j, f, rippleStrength, tmp);
        V.push([tmp[0], tmp[1], tmp[2]]);
      }
    const idx = (i, j) => j * (nx + 1) + i;
    // horizontal creases fold (alternating mountain/valley by row);
    // vertical creases are the straight parallel family (valley hinges)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i < nx; i++)
        pushLine(out, V[idx(i, j)], V[idx(i + 1, j)], j % 2 === 0);
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j < ny; j++)
        pushLine(out, V[idx(i, j)], V[idx(i, j + 1)], (i & 1) === 1);
  }
}

// ————————————————————————————————————————————————————————————————————————
// 2. WATERBOMB GEODESIC BLOOM — cylindrical waterbomb tessellation.
//
// Each band of the dome is a ring of rigid kite facets hinged on radial
// spokes; apex rings (mountain) lift while valley rings sink, following the
// waterbomb relation: with hinge half-angle ψ the apex rises h = L·sin ψ and
// the radial reach contracts by L·cos ψ. The fold phase drives ψ from a flat
// annulus (ψ≈0) to a deep blooming lotus (ψ→π/2), with a slow torsional
// twist so the bloom spirals.
// ————————————————————————————————————————————————————————————————————————
export class WaterbombBloom {
  constructor() {
    this.segs = 40;
    this.rows = 8;
    this.L = 1.05;            // facet edge length (hinge length)
    this.baseY = 1.1;
    this.waves = new WaveSet();
    this.ripple = { p: [0, 3, 0], s: 0 };
    this.t = 0;
  }

  addWave(p, s) { this.waves.add(p, s, this.t); }
  update(dt) { this.t += dt; this.waves.prune(this.t); }

  // Ring r (0..rows), spoke s (0..segs). Exact waterbomb hinge kinematics:
  // radius = R0·cos-ish contraction, height = hinge·sin rise, alternating
  // apex lift per row parity.
  ringPoint(r, s, f, out) {
    const { segs, rows, L, baseY } = this;
    const psi = 0.10 + f * 1.28;                 // hinge half-angle
    const v = r / rows;
    const twist = f * 0.85 + Math.sin(this.t * 0.25) * 0.05;
    const theta = (s / segs) * TAU + twist * v;
    // radial contraction: cos(psi) profile modulated by a barrel envelope
    const barrel = Math.sin(clamp(v, 0, 1) * Math.PI) * 0.5 + 0.5;
    const rad = L * rows * 0.42 * (0.30 + 0.70 * barrel) * Math.cos(psi * (0.35 + 0.65 * barrel));
    // vertical rise: sin(psi), with apex rings lifted (mountain) / sunk (valley)
    const rise = L * Math.sin(psi) * (0.55 + 0.45 * barrel);
    const apex = (r % 2 === 0 ? 1 : -1) * L * 0.30 * Math.sin(psi) * barrel;
    out[0] = Math.cos(theta) * rad;
    out[1] = baseY + v * rows * rise * 0.62 + apex;
    out[2] = Math.sin(theta) * rad;
  }

  build(f, rippleStrength, out) {
    const { segs, rows } = this;
    const t = this.t;
    let o = 0;
    const rp = this.ripple.p;
    const rS = rippleStrength;
    const tmp = [0, 0, 0];
    const P = [];
    for (let r = 0; r <= rows; r++)
      for (let s = 0; s <= segs; s++) {
        this.ringPoint(r, s % segs, f, tmp);
        let p = [tmp[0], tmp[1], tmp[2]];
        const dx = p[0] - rp[0], dy = p[1] - rp[1], dz = p[2] - rp[2];
        const infl = Math.exp(-(dx * dx + dy * dy + dz * dz) * 0.075) * rS;
        const w = this.waves.eval(p, t) * 0.5;
        const inv = 1 / (Math.hypot(p[0], p[2]) || 1);
        p = [p[0] + p[0] * inv * infl * 0.55 + w * 0.3,
             p[1] - infl * 0.30 + w * 0.42,
             p[2] + p[2] * inv * infl * 0.55 + w * 0.2];
        P.push(p);
      }
    const idx = (r, s) => r * (segs + 1) + (s % segs);
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < segs; s++) {
        const A = P[idx(r, s)], B = P[idx(r, s + 1)];
        const C = P[idx(r + 1, s + 1)], D = P[idx(r + 1, s)];
        // waterbomb diamond: hinge along the A–C diagonal (the radial spoke)
        const seed = ((r * 13 + s * 7) % 89) / 89;
        const tint = ((r + s) & 1) ? 0.9 : 0.08;
        const glow = 0.35 + 0.4 * Math.sin(s * 0.8 + r * 1.2 + t * 0.5);
        const tri = (p, q, w) => {
          const n = norm3(cross3(
            [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
            [w[0] - p[0], w[1] - p[1], w[2] - p[2]]));
          const vert = (pt) => {
            out[o++] = pt[0]; out[o++] = pt[1]; out[o++] = pt[2];
            out[o++] = n[0]; out[o++] = n[1]; out[o++] = n[2];
            out[o++] = seed; out[o++] = tint; out[o++] = glow; out[o++] = 0;
          };
          vert(p); vert(q); vert(w);
        };
        tri(A, B, C); tri(A, C, D);
      }
    }
    return o / STRIDE;
  }

  buildLines(f, rippleStrength, out) {
    const { segs, rows } = this;
    const tmp = [0, 0, 0];
    const P = [];
    for (let r = 0; r <= rows; r++)
      for (let s = 0; s <= segs; s++) {
        this.ringPoint(r, s % segs, f, tmp);
        P.push([tmp[0], tmp[1], tmp[2]]);
      }
    const idx = (r, s) => r * (segs + 1) + (s % segs);
    for (let r = 0; r <= rows; r++)
      for (let s = 0; s < segs; s++)
        pushLine(out, P[idx(r, s)], P[idx(r, s + 1)], r % 2 === 0);
    for (let s = 0; s < segs; s++)
      for (let r = 0; r < rows; r++)
        pushLine(out, P[idx(r, s)], P[idx(r + 1, s)], (r + s) % 2 === 1);
  }
}

// ————————————————————————————————————————————————————————————————————————
// 3. HYPERBOLIC PLEATED SADDLE — concentric-square accordion on a hyperbolic
// paraboloid z = k(u² − v²). Pleat amplitude follows the fold phase; the
// sculpture slowly counter-twists as pleats deepen.
// ————————————————————————————————————————————————————————————————————————
export class HyperbolicSaddle {
  constructor() {
    this.rings = 15;
    this.perSide = 9;
    this.size = 6.8;
    this.k = 0.155;
    this.waves = new WaveSet();
    this.ripple = { p: [0, 3.2, 0], s: 0 };
    this.t = 0;
  }

  addWave(p, s) { this.waves.add(p, s, this.t); }
  update(dt) { this.t += dt; this.waves.prune(this.t); }

  ringPoint(r, tParam, f, out) {
    const { rings, size, k } = this;
    const rr = r / rings;
    const side = Math.floor(tParam) % 4;
    const ft = tParam - Math.floor(tParam);
    const h = size * (0.22 + 0.78 * rr);
    let u, v;
    if (side === 0) { u = -h + 2 * h * ft; v = -h; }
    else if (side === 1) { u = h; v = -h + 2 * h * ft; }
    else if (side === 2) { u = h - 2 * h * ft; v = h; }
    else { u = -h; v = h - 2 * h * ft; }
    const saddle = k * (u * u - v * v) * (0.35 + 0.65 * f);
    // accordion pleat: concentric rings ripple with depth driven by fold phase
    const pleat = Math.sin(rr * Math.PI * this.rings * 0.92)
                * (0.08 + 0.5 * f) * (1 - rr * 0.3);
    const twist = f * 0.85 * rr + Math.sin(this.t * 0.2) * 0.04;
    const cu = Math.cos(twist), su = Math.sin(twist);
    out[0] = u * cu - v * su;
    out[1] = 3.1 + saddle + pleat;
    out[2] = u * su + v * cu;
  }

  build(f, rippleStrength, out) {
    const { rings, perSide } = this;
    const t = this.t;
    let o = 0;
    const rp = this.ripple.p;
    const rS = rippleStrength;
    const tmp = [0, 0, 0];
    const N = perSide * 4;
    const P = [];
    for (let r = 0; r <= rings; r++)
      for (let s = 0; s <= N; s++) {
        this.ringPoint(r, (s / N) * 4, f, tmp);
        const p = [tmp[0], tmp[1], tmp[2]];
        const dx = p[0] - rp[0], dy = p[1] - rp[1], dz = p[2] - rp[2];
        const infl = Math.exp(-(dx * dx + dy * dy + dz * dz) * 0.06) * rS;
        const w = this.waves.eval(p, t) * 0.5;
        P.push([p[0] + dx * 0.04 * infl, p[1] - infl * 0.32 + w * 0.45, p[2] + dz * 0.04 * infl]);
      }
    const idx = (r, s) => r * (N + 1) + s;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < N; s++) {
        const a = P[idx(r, s)], b = P[idx(r, s + 1)];
        const c = P[idx(r + 1, s + 1)], d = P[idx(r + 1, s)];
        const seed = ((r * 11 + s * 5) % 71) / 71;
        const tint = ((r + s) & 1) ? 0.8 : 0.18;
        const glow = 0.3 + 0.4 * Math.sin(s * 0.45 + r * 0.75 + t * 0.55);
        const tri = (p, q, w) => {
          const n = norm3(cross3(
            [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
            [w[0] - p[0], w[1] - p[1], w[2] - p[2]]));
          const vert = (pt) => {
            out[o++] = pt[0]; out[o++] = pt[1]; out[o++] = pt[2];
            out[o++] = n[0]; out[o++] = n[1]; out[o++] = n[2];
            out[o++] = seed; out[o++] = tint; out[o++] = glow; out[o++] = 0;
          };
          vert(p); vert(q); vert(w);
        };
        tri(a, b, c); tri(a, c, d);
      }
    }
    return o / STRIDE;
  }

  buildLines(f, rippleStrength, out) {
    const { rings, perSide } = this;
    const tmp = [0, 0, 0];
    const N = perSide * 4;
    const P = [];
    for (let r = 0; r <= rings; r++)
      for (let s = 0; s <= N; s++) {
        this.ringPoint(r, (s / N) * 4, f, tmp);
        P.push([tmp[0], tmp[1], tmp[2]]);
      }
    const idx = (r, s) => r * (N + 1) + s;
    for (let r = 0; r <= rings; r++)
      for (let s = 0; s < N; s++)
        pushLine(out, P[idx(r, s)], P[idx(r, s + 1)], r % 2 === 0);
    for (let s = 0; s <= N; s++)
      for (let r = 0; r < rings; r++)
        pushLine(out, P[idx(r, s)], P[idx(r + 1, s)], s % 2 === 0);
  }
}

// ————————————————————————————————————————————————————————————————————————
// 4. CRANE — the waterbomb-base → bird-base transformation of a square washi
// sheet, expressed as a small set of rigidly-hinged parts.
//
// Local frame: +X = beak, +Y = up, +Z = right wing. `fold` ∈ [0,1] drives the
// diagonal mountain collapse (the square's corners pull up into the keel)
// while `flap` drives the wing beat. At fold = 0 the parts lie flat as the
// original square sheet; at fold = 1 the articulated crane is complete.
// ————————————————————————————————————————————————————————————————————————
export const CRANE_COUNT = 128;

function rotXYZ(p, ax, ay, az, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const d = ax * p[0] + ay * p[1] + az * p[2];
  const cx = ay * p[2] - az * p[1];
  const cy = az * p[0] - ax * p[2];
  const cz = ax * p[1] - ay * p[0];
  return [
    p[0] * c + cx * s + ax * d * (1 - c),
    p[1] * c + cy * s + ay * d * (1 - c),
    p[2] * c + cz * s + az * d * (1 - c),
  ];
}

// Returns array of parts: {v: Float32Array-ish flat xyz triplets, tint, glow}
export function craneParts(fold, flap, seed) {
  const parts = [];
  const w = 0.5;                    // half-diagonal of the square sheet
  const phi = fold * 1.30;          // main diagonal collapse angle
  const keel = 0.10 + fold * 0.34;  // spine height
  const bodyL = 0.60;

  // ——— body keel: the square's diagonal fold lifts a central spine ———
  const bl = rotXYZ([-bodyL * 0.5, 0, -w * 0.40], 1, 0, 0, -phi * 0.40);
  const br = rotXYZ([-bodyL * 0.5, 0, w * 0.40], 1, 0, 0, phi * 0.40);
  const bl2 = rotXYZ([bodyL * 0.5, 0, -w * 0.40], 1, 0, 0, -phi * 0.40);
  const br2 = rotXYZ([bodyL * 0.5, 0, w * 0.40], 1, 0, 0, phi * 0.40);
  const spineF = [bodyL * 0.52, keel, 0];
  const spineB = [-bodyL * 0.52, keel * 0.72, 0];
  parts.push({ tint: 0.06, glow: 0.45, v: [
    ...spineB, ...bl, ...bl2,
    ...spineB, ...bl2, ...br2,
    ...spineB, ...br2, ...br,
    ...spineB, ...br, ...spineF,
    ...spineF, ...br, ...br2,
    ...spineF, ...br2, ...bl2,
  ] });

  // ——— wings: side triangles hinged on the spine, folded up + flapping ———
  const wingSpan = w * (0.55 + 1.05 * fold);
  const chord = 0.52;
  const flapA = flap * (0.62 + 0.18 * Math.sin(seed * 9.7));
  for (const side of [-1, 1]) {
    const hinge = [0.02, keel * 0.8, side * w * 0.26];
    const ang = side * (phi * 0.66 + flapA);
    const wp = (du, dv) => {
      const p = rotXYZ([du, 0, side * dv], 0, 0, 1, ang);
      return [p[0] + hinge[0], p[1] + hinge[1], p[2] + hinge[2]];
    };
    const w0 = wp(-chord * 0.5, 0);
    const w1 = wp(chord * 0.55, 0);
    const w2 = wp(chord * 0.30, wingSpan);
    const w3 = wp(-chord * 0.66, wingSpan * 0.8);
    parts.push({ tint: side > 0 ? 0.92 : 0.1, glow: 0.6, v: [
      ...w0, ...w1, ...w2,
      ...w0, ...w2, ...w3,
    ] });
  }

  // ——— neck & beak ———
  const neckLen = 0.10 + fold * 0.92;
  const neckAng = phi * 0.94;
  const nb = [bodyL * 0.52, keel * 0.85, 0];
  const np = rotXYZ([neckLen, 0, 0], 0, 0, 1, neckAng);
  const neckTip = [nb[0] + np[0], nb[1] + np[1], nb[2]];
  const hp = rotXYZ([neckLen + 0.17, -0.03, 0], 0, 0, 1, neckAng + 0.55);
  const head = [nb[0] + hp[0], nb[1] + hp[1], nb[2]];
  const nw = 0.09 * (1 - fold * 0.45);
  const nbW = [nb[0], nb[1], nw];
  const nbE = [nb[0], nb[1], -nw];
  parts.push({ tint: 0.55, glow: 0.85, v: [
    ...nb, ...neckTip, ...nbW,
    ...neckTip, ...head, ...nbW,
    ...nb, ...nbE, ...neckTip,
    ...neckTip, ...nbE, ...head,
  ] });

  // ——— tail ———
  const tailLen = 0.10 + fold * 0.74;
  const tb = [-bodyL * 0.52, keel * 0.72, 0];
  const tp = rotXYZ([-tailLen, 0, 0], 0, 0, 1, -phi * 0.82);
  const tailTip = [tb[0] + tp[0], tb[1] + tp[1], tb[2]];
  const tw = 0.11 * (1 - fold * 0.5);
  const tbW = [tb[0], tb[1], tw];
  const tbE = [tb[0], tb[1], -tw];
  parts.push({ tint: 0.32, glow: 0.7, v: [
    ...tb, ...tbW, ...tailTip,
    ...tb, ...tailTip, ...tbE,
  ] });

  return parts;
}