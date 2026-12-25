import * as THREE from './three.js';

// ============================================================================
// DRAKE — a luminous Eastern sea-dragon / betta hybrid (Three.js r180)
//
//   import { makeDrake } from './drake.js';
//   const drake = makeDrake();
//   scene.add(drake.group);
//   // each frame: drake.update(clock.getElapsedTime());
//
// Returns { group, update(t) } with t in absolute seconds.
// The returned group has an identity transform — position/scale it yourself.
// All geometry stays inside x [-3.2, 3.2], y [-2.35, 2.35], z [-1.2, 1.2].
//
// Animation is fully GPU-side: the spine curve (Catmull-Rom + traveling
// waves) is evaluated identically in JS and GLSL, so the body, every fin and
// the head stay perfectly linked with zero per-frame geometry rebuilds.
// update(t) only uploads time uniforms and poses the head group.
// Colors are authored in sRGB (THREE.Color) and output through the standard
// tonemapping/colorspace chunks, so the drake matches the rest of the scene.
// ============================================================================

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- spine ----
// Hand-placed control polygon: head joint at left, sinuous S through the
// middle, tail curling up and back at the right. CTRL adds reflected end
// points so both evaluators see the same 12 vectors (9 segments).
const P = [
  new THREE.Vector3(-2.20, 0.58, 0.16), // P0  head joint
  new THREE.Vector3(-1.70, 0.54, 0.06), // P1
  new THREE.Vector3(-1.05, 0.56, 0.02), // P2
  new THREE.Vector3(-0.38, 0.30, 0.10), // P3
  new THREE.Vector3(0.30, -0.30, -0.06), // P4
  new THREE.Vector3(0.98, -0.52, -0.20), // P5  bottom of the S
  new THREE.Vector3(1.62, -0.30, -0.22), // P6
  new THREE.Vector3(2.08, 0.22, -0.08), // P7
  new THREE.Vector3(2.24, 0.78, 0.10), // P8  curl begins
  new THREE.Vector3(2.00, 1.20, 0.26), // P9  tail tip, curled up/back
];
const CTRL = [
  new THREE.Vector3().copy(P[0]).multiplyScalar(2).sub(P[1]),
  ...P.map((p) => p.clone()),
  new THREE.Vector3().copy(P[9]).multiplyScalar(2).sub(P[8]),
];

function crPoint(p0, p1, p2, p3, t, out) {
  const t2 = t * t;
  const t3 = t2 * t;
  out.set(
    0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
  );
  return out;
}

function spineBase(u, out) {
  const f = clamp(u, 0, 1) * 9;
  let i = Math.floor(f);
  let t = f - i;
  if (i > 8) { i = 8; t = 1; }
  return crPoint(CTRL[i], CTRL[i + 1], CTRL[i + 2], CTRL[i + 3], t, out);
}

// Traveling waves: phase moves head -> tail, envelope grows toward the tail
// so the head stays poised while the body and tail ripple.
function spinePos(u, t, out) {
  spineBase(u, out);
  const env = 0.18 + 0.82 * smoothstep(0, 0.5, u);
  out.y += env * (0.24 * Math.sin(u * 9.0 - t * 1.7) + 0.09 * Math.sin(u * 15.0 - t * 2.6 + 1.3));
  out.z += env * 0.16 * Math.sin(u * 7.0 - t * 1.2 + 2.0);
  return out;
}

const _sa = new THREE.Vector3();
const _sb = new THREE.Vector3();
function spineTan(u, t, out) {
  const e = 0.0035;
  spinePos(Math.max(u - e, 0), t, _sa);
  spinePos(Math.min(u + e, 1), t, _sb);
  out.copy(_sb).sub(_sa);
  const l = out.length();
  if (l < 1e-6) out.set(1, 0, 0); else out.multiplyScalar(1 / l);
  return out;
}

// Build-time frame (allocates). N = Z x T lies in the XY plane, B = T x N.
function frameAt(u, t) {
  const C = spinePos(u, t, new THREE.Vector3());
  const T = spineTan(u, t, new THREE.Vector3());
  const N = new THREE.Vector3(0, 0, 1).cross(T);
  if (N.lengthSq() < 1e-8) N.set(0, 1, 0); else N.normalize();
  const B = new THREE.Vector3().crossVectors(T, N).normalize();
  return { C, T, N, B };
}

// ---------------------------------------------------------- body profile ----
function bodyRadius(u) {
  const g1 = Math.exp(-Math.pow((u - 0.20) / 0.13, 2));
  const g2 = Math.exp(-Math.pow((u - 0.45) / 0.25, 2));
  const taper = 1 - 0.92 * smoothstep(0.5, 1.0, u);
  return (0.09 + 0.19 * g1 + 0.075 * g2) * taper + 0.006;
}
function keelAt(a) {
  const c = Math.cos(a);
  return 1 + 0.35 * Math.pow(Math.max(c, 0), 10) + 0.15 * Math.pow(Math.max(-c, 0), 10);
}
function bodyPoint(u, a, out) {
  const fr = frameAt(u, 0);
  const r = bodyRadius(u) * keelAt(a);
  out.copy(fr.C)
    .addScaledVector(fr.N, Math.cos(a) * r)
    .addScaledVector(fr.B, Math.sin(a) * r * 0.62);
  return out;
}

// ------------------------------------------------------------- utilities ----
// Flip any triangle whose geometric normal opposes its vertex normals.
function fixWinding(pos, nrm, idx) {
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
    const e1x = pos[ib] - pos[ia], e1y = pos[ib + 1] - pos[ia + 1], e1z = pos[ib + 2] - pos[ia + 2];
    const e2x = pos[ic] - pos[ia], e2y = pos[ic + 1] - pos[ia + 1], e2z = pos[ic + 2] - pos[ia + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const vx = nrm[ia] + nrm[ib] + nrm[ic];
    const vy = nrm[ia + 1] + nrm[ib + 1] + nrm[ic + 1];
    const vz = nrm[ia + 2] + nrm[ib + 2] + nrm[ic + 2];
    if (nx * vx + ny * vy + nz * vz < 0) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
  }
}

// Merge indexed geometries that share the same attribute set.
function mergeGeos(list) {
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const itemSize = list[0].attributes[name].itemSize;
    let total = 0;
    for (const g of list) total += g.attributes[name].count * itemSize;
    const arr = new Float32Array(total);
    let off = 0;
    for (const g of list) {
      const a = g.attributes[name].array;
      arr.set(a, off);
      off += a.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  }
  let vOff = 0;
  let iTotal = 0;
  for (const g of list) iTotal += g.index.count;
  const idx = new Uint32Array(iTotal);
  let io = 0;
  for (const g of list) {
    const gi = g.index.array;
    for (let k = 0; k < gi.length; k++) idx[io + k] = gi[k] + vOff;
    io += gi.length;
    vOff += g.attributes.position.count;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ------------------------------------------------------------ body mesh ----
function buildBodyGeometry() {
  const NU = 220;
  const NV = 26;
  const pos = [], aU = [], aA = [], aOff = [], aNrm = [], nrmWorld = [], idx = [];
  const pA = new THREE.Vector3(), pB = new THREE.Vector3();
  const pC = new THREE.Vector3(), pD = new THREE.Vector3();
  const dU = new THREE.Vector3(), dA = new THREE.Vector3();
  const nW = new THREE.Vector3(), radial = new THREE.Vector3();

  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const fr = frameAt(u, 0);
    const r0 = bodyRadius(u);
    for (let j = 0; j <= NV; j++) {
      const a = (TAU * j) / NV;
      const r = r0 * keelAt(a);
      const ox = Math.cos(a) * r;
      const oy = Math.sin(a) * r * 0.62;
      pos.push(
        fr.C.x + fr.N.x * ox + fr.B.x * oy,
        fr.C.y + fr.N.y * ox + fr.B.y * oy,
        fr.C.z + fr.N.z * ox + fr.B.z * oy
      );
      aU.push(u);
      aA.push(a);
      aOff.push(ox, oy, 0);

      const eu = 0.004, ea = 0.02;
      bodyPoint(Math.min(u + eu, 1), a, pA);
      bodyPoint(Math.max(u - eu, 0), a, pB);
      dU.copy(pA).sub(pB);
      bodyPoint(u, a + ea, pC);
      bodyPoint(u, a - ea, pD);
      dA.copy(pC).sub(pD);
      nW.crossVectors(dA, dU);
      if (nW.lengthSq() < 1e-12) nW.copy(fr.N); else nW.normalize();
      radial.set(
        fr.N.x * Math.cos(a) + fr.B.x * Math.sin(a),
        fr.N.y * Math.cos(a) + fr.B.y * Math.sin(a),
        fr.N.z * Math.cos(a) + fr.B.z * Math.sin(a)
      );
      if (nW.dot(radial) < 0) nW.negate();
      nrmWorld.push(nW.x, nW.y, nW.z);
      aNrm.push(nW.dot(fr.N), nW.dot(fr.B), nW.dot(fr.T));
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, c, b, c, d, b);
    }
  }
  // Start cap — hidden inside the head volume.
  {
    const fr0 = frameAt(0, 0);
    const apex = fr0.C.clone().addScaledVector(fr0.T, -0.10);
    const ai = pos.length / 3;
    pos.push(apex.x, apex.y, apex.z);
    aU.push(0); aA.push(0); aOff.push(0, 0, 0);
    nrmWorld.push(-fr0.T.x, -fr0.T.y, -fr0.T.z);
    aNrm.push(0, 0, -1);
    for (let j = 0; j < NV; j++) idx.push(ai, j + 1, j);
  }
  // Tail cap.
  {
    const fr1 = frameAt(1, 0);
    const apex = fr1.C.clone().addScaledVector(fr1.T, 0.04);
    const ai = pos.length / 3;
    const ring = NU * (NV + 1);
    pos.push(apex.x, apex.y, apex.z);
    aU.push(1); aA.push(0); aOff.push(0, 0, 0);
    nrmWorld.push(fr1.T.x, fr1.T.y, fr1.T.z);
    aNrm.push(0, 0, 1);
    for (let j = 0; j < NV; j++) idx.push(ai, ring + j, ring + j + 1);
  }
  fixWinding(pos, nrmWorld, idx);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  g.setAttribute('aAngle', new THREE.Float32BufferAttribute(aA, 1));
  g.setAttribute('aOffset', new THREE.Float32BufferAttribute(aOff, 3));
  g.setAttribute('aNormal', new THREE.Float32BufferAttribute(aNrm, 3));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------ fin mesh -----
// Every fin (dorsal sail, ventral sail, pectoral/pelvic fans, tail leaves) is
// baked into ONE geometry in spine-frame coordinates: position = local offset
// (x along N, y along B, z along T), aU0 = attachment parameter, aFlutter =
// local sheet normal (also the flutter direction), uv = (s, ray coordinate).
function buildFinGeometry() {
  const pos = [], aU0 = [], uv = [], aFl = [], idx = [];
  let vc = 0;

  function addGrid(rows, cols, fn) {
    const base = vc;
    const grid = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const r = fn(i / rows, j / cols);
        grid.push(r.p);
        pos.push(r.p.x, r.p.y, r.p.z);
        aU0.push(r.u0);
        uv.push(r.uv[0], r.uv[1]);
        vc++;
      }
    }
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, rows);
        const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, cols);
        const di = grid[i1 * (cols + 1) + j].clone().sub(grid[i0 * (cols + 1) + j]);
        const dj = grid[i * (cols + 1) + j1].clone().sub(grid[i * (cols + 1) + j0]);
        const n = new THREE.Vector3().crossVectors(di, dj);
        if (n.lengthSq() < 1e-12) n.set(0, 1, 0); else n.normalize();
        aFl.push(n.x, n.y, n.z);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = base + i * (cols + 1) + j;
        const b = a + cols + 1;
        const c = a + 1;
        const d = b + 1;
        idx.push(a, b, c, c, b, d);
      }
    }
  }

  // Long silk sail running along the spine (upDown = +1 dorsal, -1 ventral).
  function addSail(u0, u1, hMax, upDown, sweep) {
    const rows = 90, cols = 4;
    addGrid(rows, cols, (s, w) => {
      const u = u0 + (u1 - u0) * s;
      const r = bodyRadius(u) * keelAt(upDown > 0 ? 0 : Math.PI) * 0.92;
      const h = hMax *
        Math.pow(Math.sin(Math.PI * clamp((u - u0) / (u1 - u0), 0, 1)), 0.75) *
        (1 + 0.10 * Math.sin(u * 70.0));
      const v = w;
      const lx = upDown * (r + h * v + 0.05 * h * Math.sin(v * Math.PI));
      const lz = sweep * h * v * v;
      return { p: new THREE.Vector3(lx, 0, lz), u0: u, uv: [v, u * 30.0] };
    });
  }

  // Fan of rays from a point on the body (betta pectoral / pelvic fins).
  function addFan(u0, a0, sideSign, scale, droop, outBias, backBias) {
    const rows = 10, cols = 8;
    const rr = bodyRadius(u0) * keelAt(a0);
    const base = new THREE.Vector3(Math.cos(a0) * rr, Math.sin(a0) * rr * 0.62, 0);
    addGrid(rows, cols, (s, w) => {
      const th = 0.10 + 1.20 * w;
      const L = scale * (0.45 + 0.55 * Math.sin(Math.PI * Math.pow(w, 0.85)));
      const dir = new THREE.Vector3(-droop, sideSign * Math.sin(th) * outBias, Math.cos(th) * backBias).normalize();
      const p = base.clone().addScaledVector(dir, L * s);
      p.x += 0.05 * Math.sin(Math.PI * s) * Math.sin(Math.PI * w);
      return { p, u0, uv: [s, w * 9.0] };
    });
  }

  // Leaf-shaped fin (tail cluster).
  function addLeaf(u0, a0, dir, sideDir, len, wid, curl) {
    const rr = bodyRadius(u0) * keelAt(a0);
    const base = new THREE.Vector3(Math.cos(a0) * rr, Math.sin(a0) * rr * 0.62, 0);
    const d = dir.clone().normalize();
    const sd = sideDir.clone().addScaledVector(d, -sideDir.dot(d)).normalize();
    const nrm = new THREE.Vector3().crossVectors(d, sd).normalize();
    const rows = 10, cols = 4;
    addGrid(rows, cols, (s, w) => {
      const ww = w * 2 - 1;
      const hw = wid * Math.sin(Math.PI * Math.pow(s, 0.7)) * (1 - 0.25 * s);
      const c = base.clone()
        .addScaledVector(d, len * s)
        .addScaledVector(nrm, curl * Math.sin(Math.PI * s) * len * 0.3);
      const p = c.clone()
        .addScaledVector(sd, ww * hw)
        .addScaledVector(nrm, 0.3 * hw * (1 - ww * ww));
      return { p, u0, uv: [s, w * 6.0] };
    });
  }

  // --- placement -----------------------------------------------------------
  addSail(0.08, 0.90, 0.50, 1, 0.30);   // dorsal silk sail
  addSail(0.40, 0.72, 0.20, -1, 0.25);  // ventral sail
  addFan(0.17, Math.PI / 2, 1, 0.55, 0.35, 1.0, 1.0);   // pectoral, camera side
  addFan(0.17, -Math.PI / 2, -1, 0.55, 0.35, 1.0, 1.0); // pectoral, far side
  addFan(0.42, Math.PI - 0.6, 1, 0.30, 0.90, 0.7, 0.7); // pelvic
  addFan(0.42, Math.PI + 0.6, -1, 0.30, 0.90, 0.7, 0.7);
  // tail leaf cluster (frame coords: x = N, y = B, z = T)
  addLeaf(0.97, 0.0, new THREE.Vector3(0.15, 0, 1), new THREE.Vector3(1, 0, -0.15), 0.40, 0.11, 0.5);
  addLeaf(0.95, 0.0, new THREE.Vector3(0.75, 0, 0.66), new THREE.Vector3(-0.66, 0, 0.75), 0.38, 0.10, 0.4);
  addLeaf(0.95, 0.0, new THREE.Vector3(-0.55, 0, 0.84), new THREE.Vector3(0.84, 0, 0.55), 0.34, 0.09, -0.4);
  addLeaf(0.93, 0.6, new THREE.Vector3(0.25, 0.55, 0.8), new THREE.Vector3(-0.8, 0.3, 0.25), 0.30, 0.08, 0.3);
  addLeaf(0.93, -0.6, new THREE.Vector3(0.25, -0.55, 0.8), new THREE.Vector3(-0.8, -0.3, 0.25), 0.30, 0.08, 0.3);
  addLeaf(0.86, 0.3, new THREE.Vector3(0.5, 0.2, 0.84), new THREE.Vector3(-0.84, 0, 0.5), 0.26, 0.07, 0.3);
  addLeaf(0.86, -0.3, new THREE.Vector3(0.5, -0.2, 0.84), new THREE.Vector3(-0.84, 0, 0.5), 0.26, 0.07, 0.3);
  addLeaf(0.78, 0.0, new THREE.Vector3(0.6, 0, 0.8), new THREE.Vector3(-0.8, 0, 0.6), 0.22, 0.06, 0.2);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aU0', new THREE.Float32BufferAttribute(aU0, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFlutter', new THREE.Float32BufferAttribute(aFl, 3));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------ head shape ----
// Head-local space: snout toward -X, up +Y, +Z toward camera. The skull loft
// runs from x = +0.13 (rounded back, hidden in the neck) to x = -0.82 (snout).
function headProfile(s) {
  const x = 0.13 - 0.95 * s;
  const capBack = x > 0 ? Math.sqrt(Math.max(1 - Math.pow(x / 0.13, 2), 0)) : 1;
  const sc = clamp(s, 0, 1);
  let w = 0.19 * (0.62 + 0.38 * Math.sin(Math.PI * Math.pow(sc, 0.75))) *
    (1 - 0.80 * smoothstep(0.5, 1.0, sc)) + 0.010;
  let h = 0.17 * (0.60 + 0.40 * Math.sin(Math.PI * Math.pow(sc, 0.8))) *
    (1 - 0.78 * smoothstep(0.5, 1.0, sc)) + 0.012 +
    0.05 * Math.exp(-Math.pow((sc - 0.30) / 0.14, 2));
  const capFront = sc > 0.90 ? Math.sqrt(Math.max(1 - Math.pow((sc - 0.90) / 0.10, 2), 0)) : 1;
  const cap = capBack * capFront;
  w *= cap;
  h *= cap;
  const ay = 0.02 + 0.10 * Math.sin(sc * Math.PI * 0.85) - 0.10 * sc * sc;
  const az = 0.10 * Math.pow(sc, 1.7); // snout curves toward the camera
  return { x, y: ay, z: az, w, h, cap };
}

function skullPoint(s, a, out) {
  const pr = headProfile(s);
  const ca = Math.cos(a), sa = Math.sin(a);
  let y = ca * pr.h;
  if (ca < 0) y *= 0.82; // flatter jaw line
  let z = sa * pr.w;
  z *= 1 + 0.18 * Math.exp(-Math.pow((s - 0.34) / 0.18, 2)) * Math.pow(Math.abs(sa), 2);
  const aw0 = Math.min(a, TAU - a);
  const awB = Math.min(Math.abs(a - 1.15), Math.abs(a - (TAU - 1.15)));
  const ridge = 0.028 * Math.exp(-Math.pow(aw0 / 0.35, 2)) * (0.35 + 0.65 * s);
  const brow = 0.035 * Math.exp(-Math.pow((s - 0.30) / 0.12, 2)) * Math.exp(-Math.pow(awB / 0.35, 2));
  y += (ca > 0 ? ridge : 0) * pr.cap + brow * Math.max(ca, 0) * pr.cap;
  z += Math.sign(sa) * brow * 0.6 * pr.cap;
  out.set(pr.x, pr.y + y, pr.z + z);
  return out;
}

function skullMasks(s, a) {
  const awB = Math.min(Math.abs(a - 1.15), Math.abs(a - (TAU - 1.15)));
  const aw0 = Math.min(a, TAU - a);
  const awM = Math.min(Math.abs(a - 2.35), Math.abs(a - (TAU - 2.35)));
  let gold = 0;
  gold += 1.2 * Math.exp(-Math.pow(awB / 0.16, 2)) * Math.exp(-Math.pow((s - 0.30) / 0.15, 2));
  gold += 0.9 * Math.exp(-Math.pow(aw0 / 0.20, 2)) * smoothstep(0.45, 0.65, s) * (1 - smoothstep(0.9, 1.0, s));
  gold += 0.8 * Math.exp(-Math.pow(awM / 0.20, 2)) * smoothstep(0.35, 0.5, s);
  gold += 0.7 * smoothstep(0.88, 0.97, s);
  gold = clamp(gold, 0, 1);
  const mouth = clamp(
    Math.exp(-Math.pow(awM / 0.13, 2)) * smoothstep(0.32, 0.45, s) * (1 - smoothstep(0.92, 1.0, s)),
    0, 1
  );
  let glow = 0;
  glow += 0.8 * Math.exp(-Math.pow((s - 0.44) / 0.09, 2)) *
    Math.exp(-Math.pow((Math.abs(Math.sin(a)) - 0.95) / 0.25, 2));
  const spot = Math.pow(Math.max(Math.sin(s * 55.0) * Math.sin(a * 9.0 + 1.3), 0), 6);
  glow += spot * 0.5 * smoothstep(0.15, 0.3, s) * (1 - smoothstep(0.7, 0.9, s));
  glow = clamp(glow, 0, 1);
  return { gold, mouth, glow };
}

function jawProfile(s) {
  const pr = headProfile(s);
  const taper = smoothstep(0.22, 0.42, s);
  const drop = (0.72 * pr.h + 0.05 * s) * smoothstep(0.22, 0.50, s);
  return { x: pr.x, y: pr.y - drop, z: pr.z, w: pr.w * 0.80 * taper, h: pr.h * 0.32 * taper };
}
function jawPoint(s, a, out) {
  const pr = jawProfile(s);
  const ca = Math.cos(a), sa = Math.sin(a);
  let y = ca * pr.h;
  if (ca > 0) y *= 0.6;
  out.set(pr.x, pr.y + y, pr.z + sa * pr.w);
  return out;
}
function jawMasks(s, a) {
  const awLow = Math.abs(a - Math.PI);
  const awUp = Math.min(Math.abs(a - 1.2), Math.abs(a - (TAU - 1.2)));
  const gold = clamp(0.9 * Math.exp(-Math.pow(awLow / 0.30, 2)) * smoothstep(0.3, 0.5, s), 0, 1);
  const mouth = clamp(
    Math.exp(-Math.pow(awUp / 0.22, 2)) * smoothstep(0.30, 0.45, s) * (1 - smoothstep(0.9, 1.0, s)),
    0, 1
  );
  return { gold, mouth, glow: 0 };
}

function buildSkullGeometry() {
  const NS = 30, NA = 28;
  const pos = [], nrm = [], aGold = [], aMouth = [], aGlow = [], idx = [];
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
  const dS = new THREE.Vector3(), dA = new THREE.Vector3();
  const n = new THREE.Vector3(), radial = new THREE.Vector3(), axis = new THREE.Vector3();
  for (let i = 0; i <= NS; i++) {
    const s = i / NS;
    const pr = headProfile(s);
    for (let j = 0; j <= NA; j++) {
      const a = (TAU * j) / NA;
      skullPoint(s, a, pA);
      pos.push(pA.x, pA.y, pA.z);
      const es = 0.004, ea = 0.02;
      skullPoint(Math.min(s + es, 1), a, pB);
      skullPoint(Math.max(s - es, 0), a, pC);
      dS.copy(pB).sub(pC);
      skullPoint(s, a + ea, pB);
      skullPoint(s, a - ea, pC);
      dA.copy(pB).sub(pC);
      n.crossVectors(dS, dA);
      if (n.lengthSq() < 1e-12) n.set(0, 1, 0); else n.normalize();
      axis.set(pr.x, pr.y, pr.z);
      radial.copy(pA).sub(axis);
      if (n.dot(radial) < 0) n.negate();
      nrm.push(n.x, n.y, n.z);
      const m = skullMasks(s, a);
      aGold.push(m.gold);
      aMouth.push(m.mouth);
      aGlow.push(m.glow);
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j;
      const b = a + NA + 1;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
  }
  fixWinding(pos, nrm, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aGold', new THREE.Float32BufferAttribute(aGold, 1));
  g.setAttribute('aMouth', new THREE.Float32BufferAttribute(aMouth, 1));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(aGlow, 1));
  g.setIndex(idx);
  return g;
}

function buildJawGeometry() {
  const NS = 20, NA = 20;
  const S0 = 0.22, S1 = 1.0;
  const pos = [], nrm = [], aGold = [], aMouth = [], aGlow = [], idx = [];
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
  const dS = new THREE.Vector3(), dA = new THREE.Vector3();
  const n = new THREE.Vector3(), radial = new THREE.Vector3(), axis = new THREE.Vector3();
  for (let i = 0; i <= NS; i++) {
    const s = S0 + (S1 - S0) * (i / NS);
    const pr = jawProfile(s);
    for (let j = 0; j <= NA; j++) {
      const a = (TAU * j) / NA;
      jawPoint(s, a, pA);
      pos.push(pA.x, pA.y, pA.z);
      const es = 0.004, ea = 0.02;
      jawPoint(Math.min(s + es, S1), a, pB);
      jawPoint(Math.max(s - es, S0), a, pC);
      dS.copy(pB).sub(pC);
      jawPoint(s, a + ea, pB);
      jawPoint(s, a - ea, pC);
      dA.copy(pB).sub(pC);
      n.crossVectors(dS, dA);
      if (n.lengthSq() < 1e-12) n.set(0, -1, 0); else n.normalize();
      axis.set(pr.x, pr.y, pr.z);
      radial.copy(pA).sub(axis);
      if (n.dot(radial) < 0) n.negate();
      nrm.push(n.x, n.y, n.z);
      const m = jawMasks(s, a);
      aGold.push(m.gold);
      aMouth.push(m.mouth);
      aGlow.push(m.glow);
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j;
      const b = a + NA + 1;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
  }
  fixWinding(pos, nrm, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aGold', new THREE.Float32BufferAttribute(aGold, 1));
  g.setAttribute('aMouth', new THREE.Float32BufferAttribute(aMouth, 1));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(aGlow, 1));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------- tubes -------
// Generic parallel-transport tube; aTip = normalized distance along the tube.
function tubeGeometry(points, radii, radialSegs) {
  const n = points.length;
  const pos = [], nrm = [], aTip = [], idx = [];
  const tangents = [];
  for (let i = 0; i < n; i++) {
    const t = new THREE.Vector3();
    if (i === 0) t.copy(points[1]).sub(points[0]);
    else if (i === n - 1) t.copy(points[n - 1]).sub(points[n - 2]);
    else t.copy(points[i + 1]).sub(points[i - 1]);
    if (t.lengthSq() < 1e-12) t.set(1, 0, 0); else t.normalize();
    tangents.push(t);
  }
  const normals = [];
  const n0 = new THREE.Vector3(0, 1, 0);
  if (Math.abs(tangents[0].dot(n0)) > 0.9) n0.set(1, 0, 0);
  n0.crossVectors(tangents[0], n0).normalize();
  normals.push(n0);
  for (let i = 1; i < n; i++) {
    const prev = normals[i - 1];
    const t = tangents[i];
    const nn = prev.clone().addScaledVector(t, -prev.dot(t));
    if (nn.lengthSq() < 1e-12) nn.set(1, 0, 0); else nn.normalize();
    normals.push(nn);
  }
  const binormals = [];
  for (let i = 0; i < n; i++) {
    binormals.push(new THREE.Vector3().crossVectors(tangents[i], normals[i]).normalize());
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= radialSegs; j++) {
      const a = (TAU * j) / radialSegs;
      const dir = normals[i].clone().multiplyScalar(Math.cos(a))
        .addScaledVector(binormals[i], Math.sin(a));
      pos.push(
        points[i].x + dir.x * radii[i],
        points[i].y + dir.y * radii[i],
        points[i].z + dir.z * radii[i]
      );
      nrm.push(dir.x, dir.y, dir.z);
      aTip.push(i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = a + radialSegs + 1;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
  }
  function cap(ringStart, center, tipv, dirSign) {
    const ai = pos.length / 3;
    pos.push(center.x, center.y, center.z);
    const t = tangents[ringStart === 0 ? 0 : n - 1];
    nrm.push(t.x * dirSign, t.y * dirSign, t.z * dirSign);
    aTip.push(tipv);
    for (let j = 0; j < radialSegs; j++) {
      idx.push(ai, ringStart + j, ringStart + j + 1);
    }
  }
  cap(0, points[0], 0, -1);
  cap((n - 1) * (radialSegs + 1), points[n - 1], 1, 1);
  fixWinding(pos, nrm, idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(aTip, 1));
  g.setIndex(idx);
  return g;
}

// Antlers, brow horns, cheek spikes, nose horn — all anchored inside the
// skull so they appear to grow out of it.
function buildGoldGeometry() {
  const tubes = [];
  for (const side of [1, -1]) {
    const main = [
      new THREE.Vector3(-0.06, 0.20, side * 0.07),
      new THREE.Vector3(0.04, 0.40, side * 0.15),
      new THREE.Vector3(0.18, 0.52, side * 0.19),
      new THREE.Vector3(0.36, 0.58, side * 0.17),
    ];
    tubes.push(tubeGeometry(main, [0.024, 0.018, 0.012, 0.005], 8));
    tubes.push(tubeGeometry(
      [main[1].clone(), new THREE.Vector3(-0.02, 0.56, side * 0.20), new THREE.Vector3(-0.06, 0.66, side * 0.22)],
      [0.012, 0.008, 0.003], 6
    ));
    tubes.push(tubeGeometry(
      [main[2].clone(), new THREE.Vector3(0.14, 0.70, side * 0.24), new THREE.Vector3(0.10, 0.80, side * 0.26)],
      [0.010, 0.006, 0.003], 6
    ));
    tubes.push(tubeGeometry(
      [main[2].clone(), new THREE.Vector3(0.30, 0.72, side * 0.12), new THREE.Vector3(0.40, 0.80, side * 0.08)],
      [0.009, 0.006, 0.003], 6
    ));
    // brow horn sweeping back over the eye
    tubes.push(tubeGeometry(
      [
        new THREE.Vector3(-0.14, 0.18, side * 0.08),
        new THREE.Vector3(-0.04, 0.28, side * 0.15),
        new THREE.Vector3(0.10, 0.34, side * 0.19),
        new THREE.Vector3(0.24, 0.36, side * 0.18),
      ],
      [0.018, 0.013, 0.008, 0.003], 6
    ));
    // cheek spike
    tubes.push(tubeGeometry(
      [
        new THREE.Vector3(-0.30, -0.06, side * 0.10),
        new THREE.Vector3(-0.16, -0.12, side * 0.18),
        new THREE.Vector3(-0.04, -0.15, side * 0.22),
      ],
      [0.010, 0.006, 0.002], 6
    ));
  }
  // nose horn
  tubes.push(tubeGeometry(
    [
      new THREE.Vector3(-0.58, 0.12, 0.06),
      new THREE.Vector3(-0.66, 0.20, 0.08),
      new THREE.Vector3(-0.72, 0.30, 0.09),
    ],
    [0.016, 0.009, 0.003], 6
  ));
  return mergeGeos(tubes);
}

function buildWhiskerGeometry() {
  const geos = [];
  for (const side of [1, -1]) {
    const pts = [
      new THREE.Vector3(-0.60, -0.01, side * 0.06),
      new THREE.Vector3(-0.40, -0.10, side * 0.17),
      new THREE.Vector3(-0.10, -0.17, side * 0.27),
      new THREE.Vector3(0.24, -0.22, side * 0.33),
      new THREE.Vector3(0.60, -0.28, side * 0.37),
    ];
    const g = tubeGeometry(pts, [0.012, 0.009, 0.007, 0.005, 0.002], 6);
    const count = g.attributes.position.count;
    const tip = g.attributes.aTip.array;
    const aT = new Float32Array(count);
    const aPh = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      aT[k] = tip[k];
      aPh[k] = side > 0 ? 0 : Math.PI;
    }
    g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(aPh, 1));
    geos.push(g);
  }
  return mergeGeos(geos);
}

function buildEyeGeometry() {
  const g = new THREE.SphereGeometry(0.05, 20, 14);
  g.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.6));
  return g;
}

function buildGlowGeometry(centers) {
  const pos = [], uv = [], aCenter = [], idx = [];
  centers.forEach((c, ci) => {
    const base = ci * 4;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      pos.push(corners[k][0], corners[k][1], 0);
      uv.push(corners[k][0] * 0.5 + 0.5, corners[k][1] * 0.5 + 0.5);
      aCenter.push(c.x, c.y, c.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCenter', new THREE.Float32BufferAttribute(aCenter, 3));
  g.setIndex(idx);
  return g;
}

// Small betta-like frills framing the cheeks (head-local space).
function buildCheekFinGeometry() {
  const pos = [], nrm = [], uv = [], idx = [];
  let vc = 0;
  function addSheet(rows, cols, fn) {
    const base = vc;
    const grid = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const r = fn(i / rows, j / cols);
        grid.push(r.p);
        pos.push(r.p.x, r.p.y, r.p.z);
        uv.push(r.uv[0], r.uv[1]);
        vc++;
      }
    }
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, rows);
        const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, cols);
        const di = grid[i1 * (cols + 1) + j].clone().sub(grid[i0 * (cols + 1) + j]);
        const dj = grid[i * (cols + 1) + j1].clone().sub(grid[i * (cols + 1) + j0]);
        const n = new THREE.Vector3().crossVectors(di, dj);
        if (n.lengthSq() < 1e-12) n.set(0, 0, 1); else n.normalize();
        nrm.push(n.x, n.y, n.z);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = base + i * (cols + 1) + j;
        const b = a + cols + 1;
        const c = a + 1;
        const d = b + 1;
        idx.push(a, b, c, c, b, d);
      }
    }
  }
  for (const side of [1, -1]) {
    addSheet(8, 4, (s, w) => {
      const ww = w * 2 - 1;
      const base = new THREE.Vector3(-0.28, -0.04, side * 0.15);
      const d = new THREE.Vector3(0.70, -0.25, side * 0.66).normalize();
      const sd = new THREE.Vector3(-0.25, 0.95, side * 0.1);
      sd.addScaledVector(d, -sd.dot(d)).normalize();
      const hw = 0.10 * Math.sin(Math.PI * Math.pow(s, 0.7)) * (1 - 0.2 * s);
      const c = base.clone().addScaledVector(d, 0.30 * s);
      const p = c.clone().addScaledVector(sd, ww * hw);
      return { p, uv: [s, w * 5.0] };
    });
    addSheet(6, 3, (s, w) => {
      const ww = w * 2 - 1;
      const base = new THREE.Vector3(-0.36, -0.12, side * 0.12);
      const d = new THREE.Vector3(0.55, -0.55, side * 0.63).normalize();
      const sd = new THREE.Vector3(-0.4, 0.8, side * 0.2);
      sd.addScaledVector(d, -sd.dot(d)).normalize();
      const hw = 0.07 * Math.sin(Math.PI * Math.pow(s, 0.7));
      const c = base.clone().addScaledVector(d, 0.20 * s);
      const p = c.clone().addScaledVector(sd, ww * hw);
      return { p, uv: [s, w * 4.0] };
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ============================================================== shaders ====
// Shared spine evaluation — identical math to the JS above. Each vertex
// shader that includes this must first declare:
//   uniform float uTime;
//   uniform vec3 uSpine[12];
const SPINE_GLSL = `
vec3 crPoint(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t +
    (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
    (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3);
}
vec3 spineBase(float u) {
  float f = clamp(u, 0.0, 1.0) * 9.0;
  int i = int(floor(f));
  float t = f - float(i);
  if (i > 8) { i = 8; t = 1.0; }
  vec3 p0 = vec3(0.0);
  vec3 p1 = vec3(0.0);
  vec3 p2 = vec3(0.0);
  vec3 p3 = vec3(0.0);
  for (int k = 0; k < 12; k++) {
    if (k == i) p0 = uSpine[k];
    if (k == i + 1) p1 = uSpine[k];
    if (k == i + 2) p2 = uSpine[k];
    if (k == i + 3) p3 = uSpine[k];
  }
  return crPoint(p0, p1, p2, p3, t);
}
vec3 spinePos(float u, float t) {
  vec3 p = spineBase(u);
  float env = 0.18 + 0.82 * smoothstep(0.0, 0.5, u);
  p.y += env * (0.24 * sin(u * 9.0 - t * 1.7) + 0.09 * sin(u * 15.0 - t * 2.6 + 1.3));
  p.z += env * 0.16 * sin(u * 7.0 - t * 1.2 + 2.0);
  return p;
}
vec3 spineTan(float u, float t) {
  float e = 0.0035;
  vec3 a = spinePos(max(u - e, 0.0), t);
  vec3 b = spinePos(min(u + e, 0.0) + min(u + e, 1.0) - min(u + e, 0.0), t);
  vec3 d = b - a;
  float l = length(d);
  return l > 1e-5 ? d / l : vec3(1.0, 0.0, 0.0);
}
`;

const BODY_VERT = `
attribute float aU;
attribute float aAngle;
attribute vec3 aOffset;
attribute vec3 aNormal;
uniform float uTime;
uniform vec3 uSpine[12];
varying vec3 vN;
varying vec3 vW;
varying float vU;
varying float vA;
${SPINE_GLSL}
void main() {
  vec3 C = spinePos(aU, uTime);
  vec3 T = spineTan(aU, uTime);
  vec3 N = normalize(cross(vec3(0.0, 0.0, 1.0), T));
  vec3 B = cross(T, N);
  vec3 pos = C + N * aOffset.x + B * aOffset.y + T * aOffset.z;
  vec3 nrm = normalize(N * aNormal.x + B * aNormal.y + T * aNormal.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * nrm);
  vU = aU;
  vA = aAngle;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BODY_FRAG = `
uniform vec3 uPink;
uniform vec3 uViolet;
uniform vec3 uDeep;
uniform vec3 uOrchid;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform vec3 uRim;
varying vec3 vN;
varying vec3 vW;
varying float vU;
varying float vA;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);

  vec3 base = mix(uPink, uViolet, smoothstep(0.02, 0.42, vU));
  base = mix(base, uDeep, smoothstep(0.55, 0.95, vU));

  // luminous overlapping scales
  vec2 sp = vec2(vU * 64.0, vA * 3.6);
  sp.x += 0.5 * mod(floor(sp.y), 2.0);
  vec2 f = fract(sp) - 0.5;
  float d = length(f * vec2(1.0, 1.25));
  float sc = 1.0 - smoothstep(0.16, 0.52, d);
  base *= 0.82 + 0.30 * sc;
  base += uGlow * pow(sc, 5.0) * 0.35;

  // row of glowing spots along each flank
  float flank = exp(-pow((min(abs(vA - 1.5708), abs(vA - 4.7124))) / 0.22, 2.0));
  float spots = pow(max(sin(vU * 45.0), 0.0), 10.0);
  base += uGlow * flank * spots * 0.9;

  // gold edging on the dorsal / ventral keels
  float dTop = min(vA, 6.28318 - vA);
  float dBot = abs(vA - 3.14159);
  float keel = (1.0 - smoothstep(0.03, 0.30, dTop)) + 0.7 * (1.0 - smoothstep(0.03, 0.30, dBot));
  base = mix(base, uGold, clamp(keel, 0.0, 1.0) * 0.8);

  // armor bands
  float band = 0.0;
  band += smoothstep(0.018, 0.026, vU) * (1.0 - smoothstep(0.040, 0.048, vU));
  band += smoothstep(0.285, 0.293, vU) * (1.0 - smoothstep(0.307, 0.315, vU));
  band += smoothstep(0.535, 0.543, vU) * (1.0 - smoothstep(0.557, 0.565, vU));
  band += smoothstep(0.760, 0.768, vU) * (1.0 - smoothstep(0.782, 0.790, vU));
  base = mix(base, uGold * 1.1, clamp(band, 0.0, 1.0) * 0.9);

  // ornate filigree lines
  float fil = sin(vU * 36.0 + 2.2 * sin(vA * 2.0 + vU * 7.0) + 1.4 * sin(vU * 13.0));
  float line = smoothstep(0.90, 0.99, fil) * smoothstep(0.05, 0.15, vU) * (1.0 - smoothstep(0.80, 0.95, vU));
  base = mix(base, uGold, line * 0.35);

  // art-directed lighting (world space)
  vec3 L1 = normalize(vec3(-0.45, 0.75, 0.55));
  vec3 L2 = normalize(vec3(0.65, 0.25, -0.55));
  vec3 L3 = normalize(vec3(0.10, -0.60, 0.45));
  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float d3 = max(dot(N, L3), 0.0);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), 56.0);
  vec3 col = base * (0.28 + 0.78 * d1 + 0.22 * d3) + base * d2 * 0.28;
  col += vec3(1.0, 0.93, 0.86) * spec * (0.25 + 0.50 * sc);
  col += uRim * fres * 1.15;
  col += uOrchid * pow(fres, 1.5) * 0.35;
  vec3 pearl = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + fres * 1.6 + vU * 0.9));
  col += pearl * fres * 0.18;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FIN_VERT = `
attribute float aU0;
attribute vec3 aFlutter;
uniform float uTime;
uniform vec3 uSpine[12];
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
varying float vU0;
${SPINE_GLSL}
void main() {
  vec3 C = spinePos(aU0, uTime);
  vec3 T = spineTan(aU0, uTime);
  vec3 N = normalize(cross(vec3(0.0, 0.0, 1.0), T));
  vec3 B = cross(T, N);
  float s = uv.x;
  float ph = aU0 * 14.0 - uTime * 2.0 + s * 3.0;
  float amp = 0.09 * s * s + 0.02 * s;
  vec3 local = position + aFlutter * (sin(ph) * amp + sin(ph * 1.7 + 1.3) * amp * 0.4);
  vec3 pos = C + N * local.x + B * local.y + T * local.z;
  vec3 nrm = normalize(N * aFlutter.x + B * aFlutter.y + T * aFlutter.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * nrm);
  vUv = uv;
  vU0 = aU0;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FIN_FRAG = `
uniform vec3 uFinDeep;
uniform vec3 uFinBright;
uniform vec3 uFinEdge;
uniform vec3 uGold;
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
varying float vU0;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float edge = smoothstep(0.40, 1.0, vUv.x);
  float ray = 1.0 - smoothstep(0.0, 0.35, abs(fract(vUv.y + 0.5) - 0.5) * 2.0);
  float edgeOn = 1.0 - abs(dot(N, V));
  vec3 col = mix(uFinDeep, uFinBright, edge);
  col = mix(col, uFinEdge, smoothstep(0.82, 1.0, vUv.x));
  col += uGold * ray * 0.22 * (0.3 + 0.7 * edge);
  col *= 0.55 + 0.75 * edgeOn;
  col += uFinBright * pow(edgeOn, 3.0) * 0.30;
  float shim = 0.5 + 0.5 * sin(vU0 * 30.0 - uTime * 2.5 + vUv.x * 6.0);
  col *= 0.85 + 0.30 * shim;
  float alpha = (0.14 + 0.46 * edge) * (0.55 + 0.45 * ray) * (0.75 + 0.25 * shim);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const HEAD_VERT = `
attribute float aGold;
attribute float aMouth;
attribute float aGlow;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
varying float vGold;
varying float vMouth;
varying float vGlow;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vL = position;
  vGold = aGold;
  vMouth = aMouth;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HEAD_FRAG = `
uniform vec3 uPink;
uniform vec3 uViolet;
uniform vec3 uOrchid;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
varying float vGold;
varying float vMouth;
varying float vGlow;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
  vec3 base = mix(uViolet, uPink, smoothstep(-0.35, 0.55, N.y * 0.5 + 0.5));
  base += vec3(0.10, 0.05, 0.16) * fres;
  base = mix(base, uGold, clamp(vGold, 0.0, 1.0) * 0.85);
  base = mix(base, vec3(0.04, 0.01, 0.07), clamp(vMouth, 0.0, 1.0) * 0.85);
  float pulse = 0.6 + 0.4 * sin(uTime * 2.0 + vL.x * 30.0 + vL.z * 20.0);
  base += uGlow * clamp(vGlow, 0.0, 1.0) * pulse * 0.8;
  vec3 L1 = normalize(vec3(-0.45, 0.75, 0.55));
  vec3 L2 = normalize(vec3(0.65, 0.25, -0.55));
  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), 48.0);
  vec3 col = base * (0.30 + 0.80 * d1) + base * d2 * 0.25;
  col += vec3(1.0, 0.93, 0.86) * spec * 0.45;
  col += uOrchid * fres * 0.9;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const GOLD_VERT = `
attribute float aTip;
varying vec3 vN;
varying vec3 vW;
varying float vTip;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vTip = aTip;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GOLD_FRAG = `
uniform vec3 uGold;
uniform vec3 uGoldDeep;
varying vec3 vN;
varying vec3 vW;
varying float vTip;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  vec3 base = mix(uGoldDeep, uGold, 0.25 + 0.75 * vTip);
  vec3 L1 = normalize(vec3(-0.45, 0.75, 0.55));
  float d1 = max(dot(N, L1), 0.0);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), 64.0);
  vec3 col = base * (0.35 + 0.75 * d1) + vec3(1.0, 0.95, 0.85) * spec * 0.8;
  col += uGold * fres * 0.9;
  col += uGold * pow(vTip, 4.0) * 0.7;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const EYE_VERT = `
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vL = position;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EYE_FRAG = `
uniform vec3 uGaze;
uniform vec3 uGold;
uniform vec3 uAmber;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 d = normalize(vL);
  vec3 g = normalize(uGaze);
  float gd = clamp(dot(d, g), -1.0, 1.0);
  float ang = acos(gd);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(up, g));
  vec3 up2 = cross(g, right);
  float uu = dot(d, right);
  float vv = dot(d, up2);
  float iris = 1.0 - smoothstep(0.48, 0.62, ang);
  float pupil = (1.0 - smoothstep(0.05, 0.10, abs(uu))) *
    (1.0 - smoothstep(0.16, 0.24, abs(vv))) * smoothstep(0.70, 0.88, gd);
  float streak = 0.5 + 0.5 * sin(atan(vv, uu) * 14.0 + uTime * 0.6);
  vec3 col = mix(vec3(0.015, 0.0, 0.03), mix(uAmber, uGold, streak), iris);
  col = mix(col, vec3(0.01, 0.0, 0.02), pupil);
  col += uGold * iris * (0.35 + 0.45 * streak);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, V), 0.0), 24.0) * 0.6;
  col += uGold * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.7;
  col *= 1.25;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const GLOW_VERT = `
attribute vec3 aCenter;
uniform float uSize;
varying vec2 vUv;
void main() {
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  mv.xy += position.xy * uSize;
  gl_Position = projectionMatrix * mv;
  vUv = uv;
}
`;

const GLOW_FRAG = `
uniform vec3 uColor;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = pow(max(1.0 - r, 0.0), 2.5);
  gl_FragColor = vec4(uColor * a * uIntensity, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const WHISKER_VERT = `
attribute float aT;
attribute float aPhase;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying float vT;
void main() {
  vec3 p = position;
  float w = aT * aT;
  p.y += sin(aT * 7.0 - uTime * 3.0 + aPhase) * 0.05 * w;
  p.z += cos(aT * 5.5 - uTime * 2.2 + aPhase * 1.3) * 0.07 * w;
  p.x += sin(aT * 4.0 - uTime * 1.7 + aPhase) * 0.02 * w;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vT = aT;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WHISKER_FRAG = `
uniform vec3 uGold;
uniform vec3 uGlow;
varying vec3 vN;
varying vec3 vW;
varying float vT;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - abs(dot(N, V)), 2.0);
  vec3 col = mix(uGold * 0.6, uGlow, fres);
  col *= 1.2 + 0.8 * vT;
  col += uGlow * pow(vT, 3.0) * 0.6;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const HEADFIN_VERT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
varying float vU0;
void main() {
  vec3 p = position + normal * sin(uv.x * 5.0 - uTime * 3.0 + position.z * 8.0) * 0.03 * uv.x;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vU0 = 0.5;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// ============================================================== factory ====
export function makeDrake() {
  const group = new THREE.Group();
  const uTime = { value: 0 };
  const uSpine = { value: CTRL };
  const col = (hex) => new THREE.Color(hex);

  // ---- body ---------------------------------------------------------------
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uSpine,
      uPink: { value: col(0xf6d7e8) },
      uViolet: { value: col(0x5b2a8c) },
      uDeep: { value: col(0x2a1048) },
      uOrchid: { value: col(0xe055c8) },
      uGold: { value: col(0xffcf7a) },
      uGlow: { value: col(0xff8ae6) },
      uRim: { value: col(0xb57bff) },
    },
    vertexShader: BODY_VERT,
    fragmentShader: BODY_FRAG,
    side: THREE.DoubleSide,
  });
  const body = new THREE.Mesh(buildBodyGeometry(), bodyMat);
  body.frustumCulled = false;
  group.add(body);

  // ---- all spine-attached fins in one batched, additive draw call ---------
  const finMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uSpine,
      uFinDeep: { value: col(0x6a1a5e) },
      uFinBright: { value: col(0xff5fd0) },
      uFinEdge: { value: col(0xffc2f0) },
      uGold: { value: col(0xffcf7a) },
    },
    vertexShader: FIN_VERT,
    fragmentShader: FIN_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const fins = new THREE.Mesh(buildFinGeometry(), finMat);
  fins.frustumCulled = false;
  fins.renderOrder = 2;
  group.add(fins);

  // ---- head ----------------------------------------------------------------
  const headGroup = new THREE.Group();

  const headMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uPink: { value: col(0xf6d7e8) },
      uViolet: { value: col(0x5b2a8c) },
      uOrchid: { value: col(0xe055c8) },
      uGold: { value: col(0xffcf7a) },
      uGlow: { value: col(0xff8ae6) },
    },
    vertexShader: HEAD_VERT,
    fragmentShader: HEAD_FRAG,
    side: THREE.DoubleSide,
  });
  const skull = new THREE.Mesh(mergeGeos([buildSkullGeometry(), buildJawGeometry()]), headMat);
  skull.frustumCulled = false;
  headGroup.add(skull);

  const goldMat = new THREE.ShaderMaterial({
    uniforms: {
      uGold: { value: col(0xffcf7a) },
      uGoldDeep: { value: col(0x8a5a2a) },
    },
    vertexShader: GOLD_VERT,
    fragmentShader: GOLD_FRAG,
    side: THREE.DoubleSide,
  });
  const goldParts = new THREE.Mesh(buildGoldGeometry(), goldMat);
  goldParts.frustumCulled = false;
  headGroup.add(goldParts);

  const eyeGeo = buildEyeGeometry();
  const eyeMatR = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uGaze: { value: new THREE.Vector3(-0.45, 0.05, 1.0).normalize() },
      uGold: { value: col(0xffe6a8) },
      uAmber: { value: col(0xffb84d) },
    },
    vertexShader: EYE_VERT,
    fragmentShader: EYE_FRAG,
    side: THREE.DoubleSide,
  });
  const eyeMatL = eyeMatR.clone();
  eyeMatL.uniforms.uTime = uTime;
  eyeMatL.uniforms.uGaze.value = new THREE.Vector3(-0.45, 0.05, -1.0).normalize();
  const eyeR = new THREE.Mesh(eyeGeo, eyeMatR);
  eyeR.position.set(-0.19, 0.20, 0.232);
  eyeR.frustumCulled = false;
  const eyeL = new THREE.Mesh(eyeGeo, eyeMatL);
  eyeL.position.set(-0.19, 0.20, -0.232);
  eyeL.frustumCulled = false;
  headGroup.add(eyeR, eyeL);

  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col(0xffd9a0) },
      uIntensity: { value: 1.0 },
      uSize: { value: 0.16 },
    },
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const eyeGlow = new THREE.Mesh(
    buildGlowGeometry([
      new THREE.Vector3(-0.19, 0.20, 0.26),
      new THREE.Vector3(-0.19, 0.20, -0.26),
    ]),
    glowMat
  );
  eyeGlow.frustumCulled = false;
  eyeGlow.renderOrder = 3;
  headGroup.add(eyeGlow);

  const whiskerMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uGold: { value: col(0xffcf7a) },
      uGlow: { value: col(0xff9ae8) },
    },
    vertexShader: WHISKER_VERT,
    fragmentShader: WHISKER_FRAG,
    side: THREE.DoubleSide,
  });
  const whiskers = new THREE.Mesh(buildWhiskerGeometry(), whiskerMat);
  whiskers.frustumCulled = false;
  headGroup.add(whiskers);

  const headFinMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uFinDeep: { value: col(0x8a1f6e) },
      uFinBright: { value: col(0xff7ae0) },
      uFinEdge: { value: col(0xffd0f4) },
      uGold: { value: col(0xffcf7a) },
    },
    vertexShader: HEADFIN_VERT,
    fragmentShader: FIN_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const cheekFins = new THREE.Mesh(buildCheekFinGeometry(), headFinMat);
  cheekFins.frustumCulled = false;
  cheekFins.renderOrder = 2;
  headGroup.add(cheekFins);

  group.add(headGroup);

  // ---- per-frame pose (cheap: a few vector ops + uniform uploads) ----------
  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _x = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const _e = new THREE.Euler();

  function update(t) {
    uTime.value = t;

    spinePos(0, t, _p0);
    spinePos(0.03, t, _p1);
    _t.copy(_p1).sub(_p0);
    if (_t.lengthSq() < 1e-10) _t.set(1, 0, 0); else _t.normalize();

    // Head basis: local +X -> spine tangent (snout at local -X faces forward),
    // local +Y -> world up, local +Z -> toward camera.
    _x.copy(_t);
    _y.set(0, 1, 0).addScaledVector(_x, -_x.y);
    if (_y.lengthSq() < 1e-8) _y.set(0, 0, 1); else _y.normalize();
    _z.crossVectors(_x, _y).normalize();
    _m.makeBasis(_x, _y, _z);
    _q.setFromRotationMatrix(_m);
    // fixed yaw so the snout angles toward the camera, plus a gentle idle bob
    _q2.setFromEuler(_e.set(0, 0.20, 0, 'XYZ'));
    _q.multiply(_q2);
    _q2.setFromEuler(_e.set(
      Math.sin(t * 0.9) * 0.05,
      Math.sin(t * 0.63 + 1.0) * 0.06,
      Math.sin(t * 0.8 + 2.0) * 0.04,
      'XYZ'
    ));
    _q.multiply(_q2);

    headGroup.position.copy(_p0);
    headGroup.quaternion.copy(_q);

    glowMat.uniforms.uIntensity.value = 0.85 + 0.25 * Math.sin(t * 2.1);
  }

  update(0);
  return { group, update };
}
