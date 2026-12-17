// The whale: procedural lantern distribution + CPU mirror of the shader
// kinematics (used for raycasting, particle homing and the blowhole).
// Local space: spine along X, head at x=-8, tail at x=+8, up is +Y,
// near side (towards camera) is +Z. All shader math is mirrored here.

import { rng, v3, transformPoint } from './glutil.js';

export const BODY_LEN = 16;
export const FIN_LEN = 5.0;
export const FLUKE_SPAN = 3.8;

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- CPU kinematics

export function spinePosJS(u, P) {
  const x = -8 + 16 * u;
  const tailW = Math.pow(smoothstep(0.12, 1.0, u), 1.5);
  const amp = P.beatAmp * tailW;
  const ph = 2 * Math.PI * (u * 1.25 - P.swimT * P.beatFreq) + P.beatPhase;
  const y = amp * Math.sin(ph);
  const z = 0.30 * amp * Math.sin(ph * 0.5 + 1.3) * smoothstep(0.35, 1.0, u);
  return [x, y, z];
}

export function spineTangentJS(u, P) {
  const e = 0.012;
  const a = spinePosJS(Math.min(u + e, 1), P);
  const b = spinePosJS(Math.max(u - e, 0), P);
  return v3.norm(v3.sub(a, b));
}

export function spineFrameJS(u, P) {
  const T = spineTangentJS(u, P);
  const B = v3.norm(v3.cross(T, [0, 1, 0]));
  const N = v3.norm(v3.cross(B, T));
  return { T, B, N };
}

export function bodyRadiusJS(u) {
  const snout = smoothstep(0.0, 0.15, u);
  const g = Math.sin(Math.PI * Math.min(Math.max(Math.pow(u, 0.62), 0), 1));
  let r = 1.55 * Math.pow(Math.max(g, 0), 0.85);
  r *= 1 + (0.15 - 1) * smoothstep(0.55, 0.97, u);
  const f = (1 - snout) * (1 - snout);
  r = r * (1 - f) + 0.85 * f;
  return Math.max(r, 0.06);
}

export function bodyPointJS(u, theta, rad, P) {
  const S = spinePosJS(u, P);
  const { T, B, N } = spineFrameJS(u, P);
  const roll = P.rollAmp * Math.sin(2 * Math.PI * (u * 0.7 - P.swimT * P.beatFreq * 0.6) + 0.9)
    * smoothstep(0.05, 0.5, u);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const N2 = v3.add(v3.scale(N, cr), v3.scale(B, sr));
  const B2 = v3.sub(v3.scale(B, cr), v3.scale(N, sr));

  let r = bodyRadiusJS(u);
  const belly = smoothstep(0.25, 0.75, -Math.cos(theta));
  const pleatMask = belly * (1 - smoothstep(0.30, 0.42, u)) * smoothstep(0.02, 0.09, u);
  r *= 1 + 0.055 * Math.cos(theta * 18) * pleatMask;
  r *= rad;

  let off = v3.add(
    v3.scale(N2, Math.cos(theta) * r),
    v3.scale(B2, Math.sin(theta) * r * 0.92),
  );
  const dorsal = smoothstep(0.50, 0.57, u) * (1 - smoothstep(0.65, 0.72, u))
    * (1 - smoothstep(0.12, 0.55, Math.abs(theta)));
  off = v3.add(off, v3.scale(N2, 0.42 * dorsal * rad));
  return v3.add(S, off);
}

export function localToWorld(local, P) {
  return transformPoint(P.model, v3.scale(local, P.scale));
}

export function bodyPointWorld(u, theta, rad, P) {
  return localToWorld(bodyPointJS(u, theta, rad, P), P);
}

// Simplified fin centerline for hit-testing (matches shader direction math).
export function finSampleJS(finId, fu, fv, P) {
  if (finId === 1 || finId === 2) {
    const side = finId === 1 ? 1 : -1;
    const uA = 0.27;
    const root = bodyPointJS(uA, side * 1.35, 1.0, P);
    const { T, B, N } = spineFrameJS(uA, P);
    const sweep = finId === 1 ? P.finSweep : P.finSweepFar;
    let d = v3.norm(v3.add(v3.add(v3.scale(B, side * 0.30), v3.scale(T, 0.82)), v3.scale(N, -0.50)));
    // fore-aft sweep around N
    const cs = Math.cos(sweep), ss = Math.sin(sweep);
    d = v3.add(v3.add(v3.scale(d, cs), v3.scale(v3.cross(N, d), ss)),
      v3.scale(N, v3.dot(N, d) * (1 - cs)));
    // roll around T
    const cf = Math.cos(P.finFwd), sf = Math.sin(P.finFwd);
    d = v3.add(v3.add(v3.scale(d, cf), v3.scale(v3.cross(T, d), sf)),
      v3.scale(T, v3.dot(T, d) * (1 - cf)));
    d = v3.norm(d);
    const C = v3.sub(v3.sub(v3.add(root, v3.scale(d, FIN_LEN * fu)),
      v3.scale(N, 0.10 * fu * fu)), v3.scale(T, 0.10 * fu * fu));
    return C;
  }
  // flukes
  const uF = 0.86;
  const S = spinePosJS(uF, P);
  const { T, B, N } = spineFrameJS(uF, P);
  const sw = P.flukeSweep !== undefined ? P.flukeSweep : 0.30;
  const spanAxis = v3.norm(v3.add(v3.scale(B, Math.cos(sw)), v3.scale(T, Math.sin(sw))));
  const p = v3.add(S, v3.scale(spanAxis, fv * FLUKE_SPAN));
  return v3.add(p, v3.scale(N, 0.25 * fv * fv));
}

// ---------------------------------------------------------------- generation

function wrapPi(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Build a sampler for u with the given weight function.
function makeUSampler(rand, weight) {
  const BINS = 256;
  const cdf = new Float32Array(BINS + 1);
  let acc = 0;
  for (let i = 0; i < BINS; i++) {
    acc += weight((i + 0.5) / BINS);
    cdf[i + 1] = acc;
  }
  return function () {
    const x = rand() * acc;
    let lo = 0, hi = BINS;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid + 1] < x) lo = mid + 1; else hi = mid;
    }
    return (lo + rand()) / BINS;
  };
}

// Returns { data: Float32Array (12 floats per lantern), count }.
// Layout: [u, theta, rad, kind, finId, fu, fv, aux, size, phase, hue, bright]
export function generateLanterns(seed) {
  const rand = rng(seed);
  const out = [];
  const push = (u, theta, rad, kind, finId, fu, fv, aux, size, hue, bright) => {
    out.push(u, theta, rad, kind, finId, fu, fv, aux, size, rand(), hue, bright);
  };

  const bodyWeight = (u) =>
    0.30 + 0.70 * Math.exp(-Math.pow((u - 0.32) / 0.24, 2))
    + 0.80 * Math.exp(-Math.pow((u - 0.07) / 0.08, 2));
  const sampleBodyU = makeUSampler(rand, bodyWeight);

  // ---- body surface ----
  let placed = 0;
  let guard = 0;
  while (placed < 3400 && guard < 80000) {
    guard++;
    const u = sampleBodyU();
    const theta = rand() * Math.PI * 2;
    const w = wrapPi(theta);
    let mult = 1.10;
    if (Math.abs(w) < 0.22) mult = 2.4;                       // back ridge
    else if (w > 0.22 && w < 1.25) mult = 1.15;               // upper flank
    if (u < 0.42 && Math.abs(Math.abs(w) - Math.PI) < 0.5) mult = Math.max(mult, 1.5); // throat pleats
    if (rand() > mult / 2.4) continue;
    const girth = bodyRadiusJS(u) / 1.55;
    const ridge = Math.abs(w) < 0.22;
    let size = 0.105 * (0.75 + 0.5 * rand()) * (0.75 + 0.45 * girth);
    let hue = 0.35 + 0.35 * rand();
    let bright = 0.55 + 0.45 * rand();
    if (ridge) { size *= 0.85; hue = 0.15 + 0.30 * rand(); bright *= 1.3; }
    if (Math.abs(w) > 2.2) { hue = 0.60 + 0.35 * rand(); bright *= 0.85; } // belly deep amber
    const rad = 1.0 + (rand() - 0.5) * 0.10;
    push(u, theta, rad, 0, 0, 0, 0, 0, size, hue, bright);
    placed++;
  }

  // ---- hot core (inside the body, glows through gaps) ----
  const sampleCoreU = makeUSampler(rand, (u) =>
    Math.exp(-Math.pow((u - 0.38) / 0.22, 2)) + 0.15);
  for (let i = 0; i < 900; i++) {
    const u = 0.10 + 0.72 * sampleCoreU();
    const theta = rand() * Math.PI * 2;
    const rad = 0.45 + 0.35 * rand();
    const size = 0.15 + 0.08 * rand();
    push(u, theta, rad, 1, 0, 0, 0, 0, size, 0.05 + 0.25 * rand(), 0.35 + 0.25 * rand());
  }

  // ---- inner lining (dim shell just inside the surface) ----
  for (let i = 0; i < 800; i++) {
    const u = sampleBodyU();
    const theta = rand() * Math.PI * 2;
    const rad = 0.78 + 0.10 * rand();
    push(u, theta, rad, 1, 0, 0, 0, 0,
      0.10 + 0.04 * rand(), 0.30 + 0.30 * rand(), 0.25 + 0.15 * rand());
  }

  // ---- eyes ----
  for (const side of [1, -1]) {
    for (let i = 0; i < 16; i++) {
      const ox = (rand() - 0.5) * 0.22;
      const oy = (rand() - 0.5) * 0.22;
      const oz = (rand() - 0.5) * 0.10;
      push(0.075, side * 1.25, 1.02, 2, 0, ox, oy, oz,
        0.07 + 0.03 * rand(), 0.05 + 0.10 * rand(), 1.2 + 0.4 * rand());
    }
  }

  // ---- mouth line ----
  for (let i = 0; i < 90; i++) {
    const u = 0.03 + 0.14 * Math.pow(rand(), 1.4);
    const side = rand() < 0.5 ? 1 : -1;
    const theta = side * (Math.PI * 0.80 + (rand() - 0.5) * 0.12);
    push(u, theta, 1.01, 0, 0, 0, 0, 0,
      0.10 + 0.04 * rand(), 0.70 + 0.25 * rand(), 0.45 + 0.30 * rand());
  }

  // ---- pectoral fins ----
  for (const finId of [1, 2]) {
    const n = finId === 1 ? 430 : 300;
    for (let i = 0; i < n; i++) {
      const fu = Math.pow(rand(), 0.85);
      const r = rand();
      let fv;
      if (r < 0.35) fv = 0.75 + 0.25 * rand();        // leading edge
      else if (r < 0.55) fv = -1.0 + 0.30 * rand();   // trailing edge
      else fv = rand() * 2 - 1;                        // interior
      let size = 0.085 + 0.04 * rand();
      let hue = 0.40 + 0.30 * rand();
      let bright = 0.50 + 0.30 * rand();
      if (fv > 0.7) { hue = 0.10 + 0.25 * rand(); bright = 0.90 + 0.40 * rand(); size *= 1.05; }
      push(0, 0, 0, 0, finId, fu, fv, 0, size, hue, bright);
    }
  }

  // ---- flukes ----
  for (let i = 0; i < 520; i++) {
    const fv = rand() * 2 - 1;
    const fu = rand() < 0.55 ? 0.65 + 0.35 * rand() : rand();
    const tip = Math.abs(fv) > 0.8;
    const size = 0.085 + 0.035 * rand();
    const hue = tip ? 0.20 + 0.25 * rand() : 0.35 + 0.30 * rand();
    const bright = tip ? 0.90 + 0.40 * rand() : 0.55 + 0.35 * rand();
    push(0, 0, 0, 0, 3, fu, fv, 0, size, hue, bright);
  }

  // ---- tail stock density ----
  for (let i = 0; i < 120; i++) {
    const u = 0.80 + 0.15 * rand();
    const theta = rand() * Math.PI * 2;
    push(u, theta, 1.0, 0, 0, 0, 0, 0,
      0.09 + 0.035 * rand(), 0.30 + 0.30 * rand(), 0.6 + 0.4 * rand());
  }

  // ---- dorsal ridge extra density ----
  for (let i = 0; i < 70; i++) {
    const u = 0.53 + 0.16 * rand();
    const theta = (rand() - 0.5) * 0.8;
    push(u, theta, 1.0, 0, 0, 0, 0, 0,
      0.09 + 0.035 * rand(), 0.20 + 0.30 * rand(), 1.0 + 0.4 * rand());
  }

  return { data: new Float32Array(out), count: out.length / 12 };
}

// Quad corners for instanced billboards (two triangles).
export const CORNERS = new Float32Array([
  -1, -1, 1, -1, 1, 1,
  -1, -1, 1, 1, -1, 1,
]);
