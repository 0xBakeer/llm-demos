import * as THREE from "./three.js";

const TAU = Math.PI * 2.0;

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.52;
  mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = r * p * 2.03 + vec2(8.1, 3.7);
    a *= 0.48;
  }
  return s;
}

vec3 safeNorm(vec3 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec3(0.0, 1.0, 0.0);
}
`;

// Shared continuous spine traveling-wave function (head proud at u=0, lush wave along body & tail)
const GLSL_DRAKE_WAVE = /* glsl */ `
uniform float uTime;

vec3 drakeWave(float u) {
  float ph = uTime * 1.85;
  float uCl = clamp(u, 0.0, 1.0);
  float envZ = 0.045 + 0.30 * pow(max(uCl, 0.0), 1.15);
  float dz = sin(ph - uCl * 5.8) * envZ;
  float dy = cos(ph * 0.92 - uCl * 5.2) * (0.045 + 0.135 * uCl);
  float dx = sin(ph * 0.68 - uCl * 3.1) * 0.035 * uCl;
  return vec3(dx, dy, dz);
}
`;

// Rest spine curve: elongated horizontal sinuous S-curve facing LEFT (-X), curled tail on RIGHT (+X)
// Everything kept well inside x in [-3.2, 3.2], y in [-2.35, 2.35], z in [-1.2, 1.2]
function buildSpineData(samples = 180) {
  const pts = [
    new THREE.Vector3(-1.82,  0.42,  0.22), // u=0.00 neck-head joint
    new THREE.Vector3(-1.26,  0.76,  0.04), // proud arched neck crest
    new THREE.Vector3(-0.34, -0.34, -0.20), // lush central belly dip
    new THREE.Vector3( 0.72,  0.44,  0.14), // soaring posterior arch
    new THREE.Vector3( 1.72, -0.14, -0.12), // descending flank
    new THREE.Vector3( 2.46, -0.66,  0.06), // curled tail outer bend
    new THREE.Vector3( 2.22, -1.24,  0.18), // graceful inward scroll tip
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);

  const positions = [];
  const tangents = [];
  const ups = [];
  const rights = [];

  const worldZ = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    // Smooth twist-free frame anchored to camera-side +Z (t.z stays small throughout the XY S-curl)
    const r = worldZ.clone().addScaledVector(t, -t.dot(worldZ)).normalize();
    const up = new THREE.Vector3().crossVectors(r, t).normalize();
    positions.push(p);
    tangents.push(t);
    ups.push(up);
    rights.push(r);
  }

  function sample(u) {
    const f = Math.max(0, Math.min(1, u)) * samples;
    const i0 = Math.floor(f);
    const i1 = Math.min(samples, i0 + 1);
    const k = f - i0;
    const p = new THREE.Vector3().lerpVectors(positions[i0], positions[i1], k);
    const t = new THREE.Vector3().lerpVectors(tangents[i0], tangents[i1], k).normalize();
    const up = new THREE.Vector3().lerpVectors(ups[i0], ups[i1], k).normalize();
    const right = new THREE.Vector3().lerpVectors(rights[i0], rights[i1], k).normalize();
    return { p, t, up, right };
  }

  function radiusAt(u) {
    // Sleek serpentine dragon proportions: zero inner-bend crease on tight S-curves!
    const torso = 0.205 * Math.sin(Math.pow(u, 0.58) * Math.PI * 0.92 + 0.22);
    const taper = Math.pow(1.0 - u, 0.78);
    return Math.max(0.022, torso * (0.45 + 0.55 * taper) + 0.014 * (1.0 - u));
  }

  return { curve, sample, radiusAt };
}

// Compute rigid head basis: facing LEFT (-X) and angled slightly (~26°) toward camera (+Z)
function getHeadBasis(spine) {
  const anchor = spine.sample(0).p.clone();
  const forward = new THREE.Vector3(-0.90, -0.04, 0.43).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(forward, worldUp).normalize(); // right of dragon (+Z-ish)
  // Actually let's check: (-1,0,0) x (0,1,0) = (0,0,-1); we want `side` pointing camera-side (+Z)
  side.negate();
  const up = new THREE.Vector3().crossVectors(forward, side).normalize();
  if (up.y < 0) up.negate();

  const toWorld = (lx, ly, lz) =>
    anchor
      .clone()
      .addScaledVector(forward, lx)
      .addScaledVector(up, ly)
      .addScaledVector(side, lz);
  const dirToWorld = (lx, ly, lz) =>
    new THREE.Vector3()
      .addScaledVector(forward, lx)
      .addScaledVector(up, ly)
      .addScaledVector(side, lz)
      .normalize();

  return { anchor, forward, up, side, toWorld, dirToWorld };
}

// Helper to append a lofted parametric ring mesh into arrays
function appendTube(verts, norms, meta, idx, rings, segR, closedCap = true, metaVal = 0.0) {
  const start = verts.length / 3;
  for (let j = 0; j < rings.length; j++) {
    const ring = rings[j];
    const v = j / Math.max(1, rings.length - 1);
    for (let i = 0; i <= segR; i++) {
      const u = i / segR;
      const p = ring.pts[i];
      const n = ring.norms[i];
      verts.push(p.x, p.y, p.z);
      norms.push(n.x, n.y, n.z);
      meta.push(metaVal, u, v);
    }
  }
  const stride = segR + 1;
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < segR; i++) {
      const a = start + j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (closedCap && rings.length > 1) {
    // Simple tip cap on last ring
    const last = rings[rings.length - 1];
    const center = new THREE.Vector3();
    for (let i = 0; i < segR; i++) center.add(last.pts[i]);
    center.divideScalar(segR);
    const cIdx = verts.length / 3;
    verts.push(center.x, center.y, center.z);
    norms.push(last.capNorm.x, last.capNorm.y, last.capNorm.z);
    meta.push(metaVal, 0.5, 1.0);
    const base = start + (rings.length - 1) * stride;
    for (let i = 0; i < segR; i++) {
      idx.push(base + i, cIdx, base + i + 1);
    }
  }
}

// 1) Armored luminous scaled serpentine body lofted seamlessly along S-spine
function makeBodyGeometry(spine) {
  const segL = 128;
  const segR = 26;
  const verts = [];
  const norms = [];
  const meta = []; // (u along spine 0..1, thetaNorm 0..1, rad)
  const idx = [];

  for (let j = 0; j <= segL; j++) {
    const u = j / segL;
    const { p, up, right } = spine.sample(u);
    const rad = spine.radiusAt(u);

    for (let i = 0; i <= segR; i++) {
      const v = i / segR;
      const a = v * TAU; // 0 = dorsal top (+up), PI = ventral belly (-up)
      const sa = Math.sin(a);
      const ca = Math.cos(a);

      // Slightly laterally compressed oval with sculpted dorsal keel & flattened ventral belly scutes
      const keel = Math.pow(Math.max(0.0, ca), 8.0) * 0.20 * rad;
      const bellyFlat = ca < 0.0 ? 0.82 : 1.0;
      const ry = (rad * 1.18 * ca * bellyFlat) + keel;
      const rx = rad * 0.90 * sa;

      const offset = new THREE.Vector3()
        .addScaledVector(up, ry)
        .addScaledVector(right, rx);
      const wp = p.clone().add(offset);
      const wn = offset.clone().normalize();
      verts.push(wp.x, wp.y, wp.z);
      norms.push(wn.x, wn.y, wn.z);
      meta.push(u, v, rad);
    }
  }

  const stride = segR + 1;
  for (let j = 0; j < segL; j++) {
    for (let i = 0; i < segR; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 2) Batched row of 38 sculpted overlapping dorsal armor crest plates along the spine ridge
function makeDorsalCrestGeometry(spine) {
  const verts = [];
  const uAttr = []; // spine u for traveling wave sync
  const info = [];  // (heightFrac 0..1, side -1..1, spineIndexNorm)
  const idx = [];
  const count = 38;

  for (let k = 0; k < count; k++) {
    const f = k / (count - 1);
    const u = 0.02 + f * 0.90;
    const { p, t, up, right } = spine.sample(u);
    const rad = spine.radiusAt(u);
    const root = p.clone().addScaledVector(up, rad * 1.15);

    const h = (0.14 + 0.14 * Math.sin(f * Math.PI * 0.92)) * (1.0 - 0.58 * Math.pow(f, 1.3));
    const chord = (0.10 + 0.05 * (1.0 - f)) * (1.0 - 0.35 * f);
    const halfThick = 0.022 * (1.0 - 0.55 * f);

    // Swept sculpted dragon blade (sweeps gracefully backward along +t)
    const tip = root.clone().addScaledVector(up, h).addScaledVector(t, chord * 1.35);
    const frontBase = root.clone().addScaledVector(t, -chord * 0.65);
    const backBase = root.clone().addScaledVector(t, chord * 0.55);
    const midL = root.clone().addScaledVector(up, h * 0.42).addScaledVector(t, chord * 0.25).addScaledVector(right, halfThick);
    const midR = root.clone().addScaledVector(up, h * 0.42).addScaledVector(t, chord * 0.25).addScaledVector(right, -halfThick);

    const base = verts.length / 3;
    const pts = [frontBase, backBase, tip, midL, midR];
    const hfs = [0.0, 0.0, 1.0, 0.45, 0.45];
    const sds = [0.0, 0.0, 0.0, 1.0, -1.0];
    for (let i = 0; i < pts.length; i++) {
      verts.push(pts[i].x, pts[i].y, pts[i].z);
      uAttr.push(u);
      info.push(hfs[i], sds[i], f);
    }
    // 6 clean faces enclosing the sculpted crest spike
    idx.push(
      base + 0, base + 3, base + 2,
      base + 3, base + 1, base + 2,
      base + 0, base + 1, base + 3,
      base + 0, base + 2, base + 4,
      base + 4, base + 2, base + 1,
      base + 0, base + 4, base + 1,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aSpineU", new THREE.Float32BufferAttribute(uAttr, 1));
  geo.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 3) Sculpted regal Eastern dragon head: elongated snout, flared nostrils, brow crests, lower jaw, cheek frills & fangs!
function makeHeadGeometry(head) {
  const verts = [];
  const norms = [];
  const meta = []; // (partId: 0=upperHead, 1=lowerJaw, 2=cheekFrill, 3=fang, u, v)
  const idx = [];

  // A) Upper sculpted cranium -> noble arched brow ridges -> graceful shorter snout -> curled flared nostrils
  const uSeg = 30;
  const rSeg = 24;
  const upperRings = [];
  for (let j = 0; j <= uSeg; j++) {
    const v = j / uSeg; // 0 = back of skull at neck join, 1 = snout tip
    const lx = -0.14 + v * 0.86;
    // Noble equine-dragon forehead crest dipping softly to curved nose bridge & proud upturned tip
    const lyCenter = 0.05 + 0.055 * Math.exp(-Math.pow((v - 0.24) / 0.17, 2.0)) - 0.045 * v + 0.055 * Math.pow(Math.max(0, v - 0.70) / 0.30, 2.0);
    // Rich sculpted cheeks tapering gracefully toward snout with pronounced brow & nostril flares
    const wJaw = 0.235 * (1.0 - 0.48 * Math.pow(v, 0.82)) + 0.065 * Math.exp(-Math.pow((v - 0.26) / 0.14, 2.0)) + 0.038 * Math.exp(-Math.pow((v - 0.88) / 0.09, 2.0));
    const hTop = 0.225 * (1.0 - 0.46 * Math.pow(v, 0.80)) + 0.082 * Math.exp(-Math.pow((v - 0.26) / 0.12, 2.0)) + 0.042 * Math.exp(-Math.pow((v - 0.88) / 0.09, 2.0));
    const hBot = 0.095 * (1.0 - 0.40 * v);

    const pts = [];
    const nms = [];
    for (let i = 0; i <= rSeg; i++) {
      const a = (i / rSeg) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const brow = Math.exp(-Math.pow((v - 0.29) / 0.10, 2.0)) * Math.pow(Math.max(0, ca), 1.8) * Math.pow(Math.abs(sa), 1.3) * 0.095;
      const nostril = Math.exp(-Math.pow((v - 0.86) / 0.08, 2.0)) * Math.pow(Math.max(0, ca), 1.4) * Math.pow(Math.abs(sa), 1.6) * 0.065;
      const ly = lyCenter + (ca >= 0 ? hTop * ca : hBot * ca) + brow + nostril * 0.72;
      const lz = wJaw * sa + Math.sign(sa) * (brow * 0.48 + nostril * 0.85);
      pts.push(head.toWorld(lx, ly, lz));
      nms.push(head.dirToWorld(0.18 * v, ca * 0.95, sa * 0.95));
    }
    upperRings.push({ pts, norms: nms, capNorm: head.forward.clone() });
  }
  appendTube(verts, norms, meta, idx, upperRings, rSeg, true, 0.0);

  // B) Seamless hinged sculpted lower jaw (gentle regal parting, curved throat & chin)
  const jSeg = 20;
  const jRSeg = 16;
  const jawRings = [];
  for (let j = 0; j <= jSeg; j++) {
    const v = j / jSeg;
    const lx = -0.10 + v * 0.72;
    const lyCenter = -0.055 - v * 0.095 + 0.035 * Math.pow(v, 2.2);
    const w = 0.20 * (1.0 - 0.56 * Math.pow(v, 0.82));
    const h = 0.095 * (1.0 - 0.44 * v);
    const pts = [];
    const nms = [];
    for (let i = 0; i <= jRSeg; i++) {
      const a = (i / jRSeg) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ly = lyCenter + h * ca * (ca > 0 ? 0.55 : 1.15);
      const lz = w * sa;
      pts.push(head.toWorld(lx, ly, lz));
      nms.push(head.dirToWorld(0.1, ca, sa));
    }
    jawRings.push({ pts, norms: nms, capNorm: head.forward.clone() });
  }
  appendTube(verts, norms, meta, idx, jawRings, jRSeg, true, 1.0);

  // B2) Inner dark velvety throat/mouth cavity bridging upper & lower jaw cleanly
  const mSeg = 10;
  const mRSeg = 10;
  const mouthRings = [];
  for (let j = 0; j <= mSeg; j++) {
    const v = j / mSeg;
    const lx = -0.06 + v * 0.56;
    const lyCenter = -0.035 - v * 0.045;
    const w = 0.145 * (1.0 - 0.55 * v);
    const h = 0.085 * (1.0 - 0.35 * v);
    const pts = [];
    const nms = [];
    for (let i = 0; i <= mRSeg; i++) {
      const a = (i / mRSeg) * TAU;
      pts.push(head.toWorld(lx, lyCenter + h * Math.cos(a), w * Math.sin(a)));
      nms.push(head.dirToWorld(0.1, Math.cos(a), Math.sin(a)));
    }
    mouthRings.push({ pts, norms: nms, capNorm: head.forward.clone() });
  }
  appendTube(verts, norms, meta, idx, mouthRings, mRSeg, true, 4.0);

  // C) 5 layered tapering curved organic cheek mane blades (NO rigid flat rectangles!)
  for (const sgn of [-1.0, 1.0]) {
    for (let layer = 0; layer < 5; layer++) {
      const start = verts.length / 3;
      const segU = 10;
      const segV = 12;
      const fanFrac = (layer - 2) / 2; // -1 .. +1
      const baseLx = 0.06 - Math.abs(fanFrac) * 0.05;
      const baseLy = 0.08 - layer * 0.055;
      const baseLz = sgn * (0.20 + 0.015 * Math.cos(fanFrac * 1.4));
      const bladeLen = 0.44 + 0.12 * (1.0 - Math.abs(fanFrac));
      const bladeW = 0.068 - 0.012 * Math.abs(fanFrac);
      const liftAngle = (0.32 - layer * 0.24);
      for (let j = 0; j <= segV; j++) {
        const v = j / segV; // 0 = rooted cheek, 1 = delicate curled tip
        const taper = Math.sin(Math.pow(v, 0.55) * Math.PI) * (1.0 - 0.15 * v);
        const curlY = Math.sin(v * 3.8 + layer * 0.6) * 0.045 * v * v;
        const flareZ = sgn * (0.11 * Math.pow(v, 0.9) + 0.04 * Math.sin(v * Math.PI));
        for (let i = 0; i <= segU; i++) {
          const u = i / segU;
          const across = (u - 0.5) * 2.0 * bladeW * taper;
          const lx = baseLx - v * bladeLen;
          const ly = baseLy + Math.sin(liftAngle) * v * bladeLen + across + curlY;
          const lz = baseLz + flareZ + sgn * Math.cos(across * 8.0) * 0.008;
          const p = head.toWorld(lx, ly, lz);
          const n = head.dirToWorld(-0.18, across * 2.5, sgn);
          verts.push(p.x, p.y, p.z);
          norms.push(n.x, n.y, n.z);
          meta.push(2.0, u, v);
        }
      }
      const stride = segU + 1;
      for (let j = 0; j < segV; j++) {
        for (let i = 0; i < segU; i++) {
          const a = start + j * stride + i;
          idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
        }
      }
    }

    // D) Delicate tiny pearlescent fangs on upper snout
    for (let f = 0; f < 2; f++) {
      const fx = 0.56 - f * 0.14;
      const fz = sgn * (0.072 + f * 0.028);
      const fy = -0.022;
      const fLen = f === 0 ? 0.062 : 0.042;
      const b = verts.length / 3;
      const pTip = head.toWorld(fx - 0.01, fy - fLen, fz);
      const p0 = head.toWorld(fx + 0.015, fy, fz);
      const p1 = head.toWorld(fx - 0.015, fy, fz + sgn * 0.012);
      const p2 = head.toWorld(fx - 0.015, fy, fz - sgn * 0.012);
      const pts = [p0, p1, p2, pTip];
      for (let k = 0; k < 4; k++) {
        verts.push(pts[k].x, pts[k].y, pts[k].z);
        norms.push(head.side.x * sgn, head.side.y * sgn, head.side.z * sgn);
        meta.push(3.0, 0.5, k === 3 ? 1.0 : 0.0);
      }
      idx.push(b, b + 1, b + 3, b + 1, b + 2, b + 3, b + 2, b, b + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 4) Pair of regal branching swept-back stag-dragon antlers (main beam + 2 elegant curved tines per side)
function makeAntlersGeometry(head) {
  const verts = [];
  const norms = [];
  const meta = []; // (branchId, u, v)
  const idx = [];

  function addBranch(localPts, rStart, rEnd, segL, segR, idVal) {
    const curve = new THREE.CatmullRomCurve3(localPts);
    const rings = [];
    for (let j = 0; j <= segL; j++) {
      const v = j / segL;
      const lp = curve.getPointAt(v);
      const lt = curve.getTangentAt(v).normalize();
      let ref = new THREE.Vector3(0, 0, 1);
      if (Math.abs(lt.dot(ref)) > 0.9) ref.set(1, 0, 0);
      const b1 = new THREE.Vector3().crossVectors(lt, ref).normalize();
      const b2 = new THREE.Vector3().crossVectors(lt, b1).normalize();
      const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(v, 0.78));
      const pts = [];
      const nms = [];
      for (let i = 0; i <= segR; i++) {
        const a = (i / segR) * TAU;
        const off = new THREE.Vector3()
          .addScaledVector(b1, Math.cos(a) * r)
          .addScaledVector(b2, Math.sin(a) * r);
        const pLocal = lp.clone().add(off);
        pts.push(head.toWorld(pLocal.x, pLocal.y, pLocal.z));
        nms.push(head.dirToWorld(off.x, off.y, off.z));
      }
      rings.push({ pts, norms: nms, capNorm: head.dirToWorld(lt.x, lt.y, lt.z) });
    }
    appendTube(verts, norms, meta, idx, rings, segR, true, idVal);
  }

  for (const sgn of [-1.0, 1.0]) {
    // Main sweeping regal antler arch (fuller organic S-curve tapering cleanly to champagne gold tips)
    addBranch(
      [
        new THREE.Vector3(0.08, 0.18, sgn * 0.14),
        new THREE.Vector3(-0.14, 0.42, sgn * 0.25),
        new THREE.Vector3(-0.46, 0.64, sgn * 0.30),
        new THREE.Vector3(-0.74, 0.90, sgn * 0.24),
        new THREE.Vector3(-0.88, 1.12, sgn * 0.16),
      ],
      0.056,
      0.008,
      26,
      12,
      0.0,
    );
    // Forward royal tine curving upward
    addBranch(
      [
        new THREE.Vector3(-0.20, 0.45, sgn * 0.27),
        new THREE.Vector3(-0.08, 0.68, sgn * 0.34),
        new THREE.Vector3(0.05, 0.85, sgn * 0.28),
      ],
      0.032,
      0.006,
      14,
      8,
      1.0,
    );
    // Upper crown back tine
    addBranch(
      [
        new THREE.Vector3(-0.52, 0.70, sgn * 0.29),
        new THREE.Vector3(-0.50, 0.96, sgn * 0.38),
        new THREE.Vector3(-0.62, 1.18, sgn * 0.32),
      ],
      0.028,
      0.005,
      14,
      8,
      2.0,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 5) Luminous gemstone eyes beneath overhanging brow ridges (both sides)
function makeEyesGeometry(head) {
  const verts = [];
  const norms = [];
  const meta = []; // (sideSign, u, v)
  const idx = [];
  const sGeo = new THREE.SphereGeometry(0.072, 22, 18);
  const sp = sGeo.attributes.position;
  const su = sGeo.attributes.uv;
  const si = sGeo.index;

  for (const sgn of [-1.0, 1.0]) {
    const start = verts.length / 3;
    // Nestled organically right beneath the overhanging sculpted brow ridge
    const center = head.toWorld(0.24, 0.125, sgn * 0.245);
    for (let i = 0; i < sp.count; i++) {
      const p = head.dirToWorld(sp.getX(i), sp.getY(i), sp.getZ(i));
      const len = 0.072;
      const wp = center.clone().addScaledVector(p, len);
      verts.push(wp.x, wp.y, wp.z);
      norms.push(p.x, p.y, p.z);
      meta.push(sgn, su.getX(i), su.getY(i));
    }
    // (forward, up, side) is left-handed -> reverse triangle winding so front faces point outward!
    for (let i = 0; i < si.count; i += 3) {
      idx.push(start + si.getX(i), start + si.getX(i + 2), start + si.getX(i + 1));
    }
  }
  sGeo.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 6) Pair of long graceful trailing snout whiskers (ribbon barbs sweeping down & back under neck)
function makeWhiskersGeometry(head) {
  const verts = [];
  const meta = []; // (v along 0..1, across -1..1, sideSign)
  const idx = [];
  const segL = 44;

  for (const sgn of [-1.0, 1.0]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.64, -0.01, sgn * 0.095),
      new THREE.Vector3(0.86, -0.14, sgn * 0.25),
      new THREE.Vector3(0.50, -0.44, sgn * 0.34),
      new THREE.Vector3(0.02, -0.66, sgn * 0.26),
      new THREE.Vector3(-0.44, -0.62, sgn * 0.16),
    ]);
    const start = verts.length / 3;
    for (let j = 0; j <= segL; j++) {
      const v = j / segL;
      const lp = curve.getPointAt(v);
      const wp = head.toWorld(lp.x, lp.y, lp.z);
      for (let i = 0; i < 2; i++) {
        const w = i === 0 ? -1.0 : 1.0;
        verts.push(wp.x, wp.y, wp.z);
        meta.push(v, w, sgn);
      }
    }
    for (let j = 0; j < segL; j++) {
      const a = start + j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 7) ALL ORNATE BETTA SILK SAILS batched into ONE lush GPU-animated geometry!
//    Includes: Grand Dorsal Sail, Sweeping Ventral Skirt, Twin Wing Pectoral Sails,
//    Twin Pelvic Ribbon Fins, and 5 Leaf-Like Betta/Sea-Dragon Tail Fan Blades!
function makeSilkSailsGeometry(spine, head) {
  const verts = [];
  const params = []; // (spineU, rayV 0=root..1=edge, sailU 0..1, finId)
  const idx = [];

  function addSail(segU, segV, finId, evalFn) {
    const start = verts.length / 3;
    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      for (let i = 0; i <= segU; i++) {
        const u = i / segU;
        const { pos, spineU } = evalFn(u, v);
        verts.push(pos.x, pos.y, pos.z);
        params.push(spineU, v, u, finId);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = start + j * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  }

  // A) Grand Flowing Dorsal Betta Silk Sail (project smoothly UP & swept aft -> ZERO ray crossing or fold cusps!)
  addSail(96, 22, 0.0, (u, v) => {
    const su = 0.05 + u * 0.74;
    const { p } = spine.sample(su);
    const rad = spine.radiusAt(su);
    const root = new THREE.Vector3(p.x, p.y + rad * 0.92, p.z);

    // Tall proud sweeping silk profile with delicate scalloped ornamental peaks
    const archEnv = Math.sin(Math.pow(u, 0.72) * Math.PI);
    const scallop = 0.90 + 0.12 * Math.sin(u * Math.PI * 10.0);
    const sailLen = (0.28 + 0.92 * archEnv) * scallop * (1.0 - 0.15 * u);
    const sweepBack = 0.34 * Math.pow(v, 1.15);
    const rippleZ = Math.sin(u * Math.PI * 5.0) * 0.14 * Math.pow(v, 1.3);

    const pos = new THREE.Vector3(
      root.x + sweepBack,
      Math.min(2.12, root.y + sailLen * v),
      root.z + rippleZ,
    );
    return { pos, spineU: su };
  });

  // B) Vast Low-Sweeping Ventral / Anal Betta Skirt (project smoothly DOWN & swept aft -> ZERO ray crossing!)
  addSail(84, 24, 1.0, (u, v) => {
    const su = 0.18 + u * 0.64;
    const { p } = spine.sample(su);
    const rad = spine.radiusAt(su);
    const root = new THREE.Vector3(p.x, p.y - rad * 0.85, p.z);

    const archEnv = Math.sin(Math.pow(u, 0.65) * Math.PI);
    const scallop = 0.91 + 0.11 * Math.cos(u * Math.PI * 9.0);
    const sailLen = (0.36 + 0.98 * archEnv) * scallop;
    const sweepBack = 0.38 * Math.pow(v, 1.2);
    const rippleZ = Math.cos(u * Math.PI * 5.0) * 0.15 * Math.pow(v, 1.3);

    const pos = new THREE.Vector3(
      root.x + sweepBack,
      Math.max(-2.12, root.y - sailLen * v),
      root.z + rippleZ,
    );
    return { pos, spineU: su };
  });

  // C) Twin Enormous Wing-Like Pectoral Silk Sails flaring gracefully behind the head!
  for (const sgn of [-1.0, 1.0]) {
    const baseSample = spine.sample(0.11);
    const root = baseSample.p
      .clone()
      .addScaledVector(baseSample.up, -0.06)
      .addScaledVector(baseSample.right, sgn * 0.18);
    addSail(36, 22, sgn > 0 ? 2.0 : 2.5, (u, v) => {
      // Fan radiates downward & swept gracefully backward like a royal half-moon betta pectoral wing
      const fanA = -0.35 + u * 1.48; // 0 = upper sweep back, 1 = low plunging silk wing
      const scallop = 0.90 + 0.13 * Math.sin(u * Math.PI * 7.0);
      const len = (0.55 + 0.85 * Math.sin(u * Math.PI * 0.92 + 0.15)) * scallop;
      const spreadX = Math.cos(fanA) * len * 0.95;
      const dropY = -Math.sin(fanA) * len * 1.15 - 0.12 * v;
      const flareZ = sgn * (0.28 * v + 0.26 * Math.sin(u * Math.PI) * Math.pow(v, 0.85));

      const pos = new THREE.Vector3(
        Math.max(-3.05, Math.min(3.05, root.x + spreadX * v)),
        Math.max(-2.05, Math.min(2.05, root.y + dropY * v)),
        Math.max(-0.98, Math.min(0.98, root.z + flareZ)),
      );
      return { pos, spineU: 0.11 };
    });
  }

  // D) Twin Graceful Pelvic Ribbon Fins beneath front belly curve
  for (const sgn of [-1.0, 1.0]) {
    const baseS = spine.sample(0.28);
    const root = baseS.p
      .clone()
      .addScaledVector(baseS.up, -0.18)
      .addScaledVector(baseS.right, sgn * 0.10);
    addSail(18, 16, 3.0, (u, v) => {
      const fanA = 0.35 + u * 0.95;
      const len = (0.45 + 0.42 * Math.sin(u * Math.PI)) * (1.0 - 0.1 * Math.sin(u * 14.0));
      const pos = new THREE.Vector3(
        root.x + Math.cos(fanA) * len * 0.88 * v,
        Math.max(-2.08, root.y - Math.sin(fanA) * len * 1.08 * v),
        Math.max(-0.95, Math.min(0.95, root.z + sgn * 0.18 * v + 0.09 * Math.sin(u * 9.0) * v)),
      );
      return { pos, spineU: 0.28 };
    });
  }

  // E) Lush Ornate Leaf-Like Tail Fan (5 layered scalloped sea-dragon/betta leaf blades at curled tip!)
  const tailBase = spine.sample(0.98);
  for (let b = 0; b < 5; b++) {
    const f = (b - 2) / 2; // -1..1
    const baseU = 0.88 + Math.abs(f) * 0.02 + (b % 2 === 0 ? 0.06 : 0.02);
    const bs = spine.sample(Math.min(1.0, baseU));
    const spreadAng = f * 0.95 - 0.35; // curling organically around the tail tip
    const bladeLen = (b === 2 ? 0.98 : b % 2 === 1 ? 0.82 : 0.68);
    const bladeW = (b === 2 ? 0.34 : 0.24);
    const dir = new THREE.Vector3(
      Math.cos(spreadAng) * bs.t.x - Math.sin(spreadAng) * bs.up.x,
      Math.cos(spreadAng) * bs.t.y - Math.sin(spreadAng) * bs.up.y,
      f * 0.28,
    ).normalize();
    const perp = new THREE.Vector3(-dir.y, dir.x, 0.25 * f).normalize();

    addSail(16, 18, 4.0 + b * 0.1, (u, v) => {
      // Botanical leaf width taper (narrow petiole -> broad scalloped center -> pointed fluttering tip)
      const leafW = Math.sin(Math.pow(v, 0.65) * Math.PI) * bladeW * (0.9 + 0.14 * Math.sin(v * 18.0));
      const wOff = (u - 0.5) * 2.0 * leafW;
      const curl = 0.14 * Math.pow(v, 1.8) * Math.sin(u * Math.PI + b);
      const pos = bs.p
        .clone()
        .addScaledVector(dir, bladeLen * v)
        .addScaledVector(perp, wOff)
        .addScaledVector(bs.right, curl + f * 0.12 * v);
      pos.x = Math.max(-3.05, Math.min(3.05, pos.x));
      pos.y = Math.max(-2.12, Math.min(2.12, pos.y));
      pos.z = Math.max(-0.98, Math.min(0.98, pos.z));
      return { pos, spineU: Math.min(1.0, baseU) };
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aParam", new THREE.Float32BufferAttribute(params, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 8) Flank bioluminescent stardust & lateral line pearls floating cleanly with spine wave
function makeSparklesGeometry(spine) {
  const verts = [];
  const uAttr = [];
  const meta = []; // (size, seed, hueMix, extra)
  let rng = 7777;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // Rhythmic glowing lateral line pearl beads along BOTH flanks
  for (let i = 0; i < 42; i++) {
    const u = 0.04 + (i / 41) * 0.88;
    const { p, right } = spine.sample(u);
    const rad = spine.radiusAt(u);
    for (const sgn of [-1.0, 1.0]) {
      const wp = p.clone().addScaledVector(right, sgn * (rad * 0.96 + 0.015));
      verts.push(wp.x, wp.y, wp.z);
      uAttr.push(u);
      meta.push(3.8 + (1.0 - u) * 2.2, i * 0.6 + sgn, 0.9, 1.0);
    }
  }

  // Soft orchid-gold-magenta stardust shimmering around dorsal/ventral sails & tail
  for (let i = 0; i < 680; i++) {
    const u = 0.04 + Math.pow(rand(), 0.82) * 0.92;
    const { p, up, right } = spine.sample(u);
    const spanY = (rand() - 0.5) * 1.9 * Math.sin(Math.pow(u, 0.6) * Math.PI + 0.15);
    const spanZ = (rand() - 0.5) * 0.55;
    const wp = p
      .clone()
      .addScaledVector(up, spanY)
      .addScaledVector(right, spanZ);
    wp.x = Math.max(-3.0, Math.min(3.0, wp.x));
    wp.y = Math.max(-2.1, Math.min(2.1, wp.y));
    wp.z = Math.max(-0.98, Math.min(0.98, wp.z));
    verts.push(wp.x, wp.y, wp.z);
    uAttr.push(u);
    meta.push(1.8 + Math.pow(rand(), 2.2) * 5.0, rand() * TAU, rand(), rand() * 0.8);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aSpineU", new THREE.Float32BufferAttribute(uAttr, 1));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 4));
  return geo;
}

export function makeDrake() {
  const group = new THREE.Group();
  const timeUniform = { value: 0.0 };
  const spine = buildSpineData(180);
  const head = getHeadBasis(spine);

  // 1) Armored scaled serpentine body (pale pink pearlescent scales, royal violet folds, gold edging, ribbed belly scutes)
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta; // (u along spine, thetaNorm 0..1, rad)
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        float u = aMeta.x;
        vec3 p = position + drakeWave(u);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(max(1.0 - ndv, 0.0), 2.15);

        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
        vec3 Hkey = safeNorm(Lkey + V);
        float diff = max(dot(N, Lkey), 0.0);
        float diffRim = max(dot(N, Lrim), 0.0);
        float spec = pow(max(dot(N, Hkey), 0.0), 42.0);

        float u = vMeta.x;
        float thetaN = vMeta.y;
        float ang = thetaN * 6.2831853;
        float dorsalAmt = cos(ang); // +1 top crest, -1 ventral belly

        // True imbricated hexagonal overlapping dragon scales!
        vec2 scUV = vec2(u * 62.0, thetaN * 18.0);
        float row = floor(scUV.x);
        scUV.y += mod(row, 2.0) * 0.5;
        vec2 cell = fract(scUV) - vec2(0.5, 0.5);
        float scDist = length(cell * vec2(1.05, 0.92) + vec2(0.18, 0.0));
        float scaleRim = smoothstep(0.46, 0.54, scDist) * smoothstep(0.68, 0.55, scDist);
        float scaleCenter = 1.0 - smoothstep(0.0, 0.52, scDist);
        // Subtle iridescence tint varying slightly per scale cell
        float scRand = hash21(vec2(row, floor(scUV.y)));

        // Palette (explicit sRGB)
        vec3 cRoyalViolet = vec3(0.32, 0.11, 0.56);
        vec3 cOrchid = vec3(0.84, 0.24, 0.64);
        vec3 cPearlPink = vec3(0.98, 0.84, 0.92);
        vec3 cGold = vec3(1.00, 0.84, 0.44);
        vec3 cAquaRim = vec3(0.38, 0.94, 1.00);

        // Pearlescent pink dorsal armor -> royal violet flanks -> orchid shimmer
        vec3 skinCol = mix(cRoyalViolet, cOrchid, smoothstep(-0.35, 0.65, dorsalAmt) * 0.72 + 0.22 * scRand);
        skinCol = mix(skinCol, cPearlPink, scaleCenter * (0.58 + 0.28 * smoothstep(-0.2, 0.8, dorsalAmt)));

        // Luminous gold rim edging around every scale plate!
        skinCol = mix(skinCol, cGold, scaleRim * (0.62 + 0.35 * smoothstep(-0.1, 0.8, dorsalAmt)));

        // Distinct pale pearlescent ribbed belly scute plates on ventral surface
        float bellyMask = smoothstep(-0.48, -0.78, dorsalAmt);
        float bellyRib = pow(max(0.5 + 0.5 * cos(u * 185.0), 0.0), 6.0);
        vec3 bellyCol = mix(vec3(0.88, 0.74, 0.84), vec3(1.00, 0.92, 0.80), bellyRib * 0.65);
        skinCol = mix(skinCol, bellyCol, bellyMask);
        skinCol = mix(skinCol, cGold, smoothstep(-0.42, -0.50, dorsalAmt) * smoothstep(-0.62, -0.50, dorsalAmt) * 0.85);

        // Living shimmer traveling along the spine
        float pulse = 0.72 + 0.28 * sin(uTime * 1.85 - u * 8.0);
        skinCol *= (0.48 + 0.58 * diff) * (0.90 + 0.16 * pulse);
        skinCol += mix(cOrchid, cGold, 0.5) * fres * 0.62;
        skinCol += cAquaRim * fres * diffRim * 0.36;
        skinCol += vec3(1.00, 0.94, 0.86) * spec * (0.55 + 0.35 * scaleCenter);

        gl_FragColor = vec4(clamp(skinCol, 0.0, 1.45), 1.0);
      }
    `,
  });
  const body = new THREE.Mesh(makeBodyGeometry(spine), bodyMat);
  body.renderOrder = 1;
  group.add(body);

  // 2) Overlapping sculpted dorsal crest armor plates with gold bevels
  const crestMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSpineU;
      attribute vec3 aInfo; // (heightFrac, side, idxNorm)
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vInfo;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        vec3 p = position + drakeWave(aSpineU);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vInfo;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;
        float h = vInfo.x;
        float fres = pow(max(1.0 - dot(N, V), 0.0), 2.0);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float diff = 0.55 + 0.45 * max(dot(N, Lkey), 0.0);
        vec3 base = mix(vec3(0.95, 0.72, 0.86), vec3(0.84, 0.24, 0.66), 0.35);
        vec3 gold = vec3(1.00, 0.86, 0.46);
        vec3 col = mix(base, gold, smoothstep(0.32, 0.96, h)) * diff;
        col += gold * fres * 0.62;
        gl_FragColor = vec4(clamp(col, 0.0, 1.4), 1.0);
      }
    `,
  });
  const crests = new THREE.Mesh(makeDorsalCrestGeometry(spine), crestMat);
  crests.renderOrder = 2;
  group.add(crests);

  // 3) Sculpted regal Eastern dragon head armor + lower jaw + cheek frills + tiny fangs (moves rigidly with head anchor u=0!)
  const headMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta; // (partId, u, v)
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        vec3 p = position + drakeWave(0.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;
        float part = vMeta.x;
        float u = vMeta.y;
        float v = vMeta.z;
        float fres = pow(max(1.0 - dot(N, V), 0.0), 2.1);

        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
        float diff = 0.50 + 0.50 * max(dot(N, Lkey), 0.0);
        float diffRim = max(dot(N, Lrim), 0.0);
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 46.0);

        vec3 cPearlPink = vec3(0.98, 0.86, 0.92);
        vec3 cOrchid = vec3(0.84, 0.24, 0.64);
        vec3 cViolet = vec3(0.32, 0.11, 0.56);
        vec3 cGold = vec3(1.00, 0.85, 0.45);
        vec3 col;

        if (part > 3.5) {
          // Recessed dark velvety throat/mouth interior
          col = vec3(0.18, 0.03, 0.16) * (0.6 + 0.4 * diff);
        } else if (part > 2.5) {
          // Tiny pearlescent ivory fangs
          col = mix(vec3(1.0, 0.97, 0.92), cGold, 0.15) * (0.8 + 0.3 * diff);
        } else if (part > 1.5) {
          // Graceful curved mane blades: deep violet root -> orchid -> rose -> champagne-gold glowing tip
          col = mix(cViolet, cOrchid, smoothstep(0.0, 0.65, v));
          col = mix(col, cPearlPink, smoothstep(0.32, 0.80, v) * 0.45);
          col = mix(col, cGold, smoothstep(0.68, 0.99, v) * 0.82 + smoothstep(0.82, 0.99, abs(u - 0.5) * 2.0) * 0.48);
          col *= diff;
          col += cOrchid * fres * 0.48;
        } else {
          // Upper sculpted skull & lower jaw: pale pink pearlescent armor plates with delicate scale etching + dark nostril hollows + gold trim
          float armorFbm = fbm(vec2(u * 14.0, v * 12.0));
          float plateLine = pow(max(0.5 + 0.5 * cos(v * 22.0 + armorFbm * 1.5), 0.0), 16.0);
          col = mix(cPearlPink, cOrchid, 0.26 + 0.36 * smoothstep(0.45, 0.95, abs(u - 0.5) * 2.0) + 0.16 * armorFbm);
          col = mix(col, cViolet, part > 0.5 ? 0.22 : (0.16 * (1.0 - smoothstep(0.15, 0.65, u))));
          // Subtle dark recessed nostrils near front snout flare
          float nostDist = min(length(vec2(v - 0.87, u - 0.18)), length(vec2(v - 0.87, u - 0.82)));
          float nostHole = smoothstep(0.075, 0.025, nostDist) * (part < 0.5 ? 1.0 : 0.0);
          col = mix(col, vec3(0.24, 0.04, 0.18), nostHole * 0.85);
          // Champagne-gold brow crests & nose-bridge filament
          float bridgeGold = smoothstep(0.10, 0.01, abs(u - 0.0)) * step(0.15, v);
          col = mix(col, cGold, clamp(plateLine * 0.45 + bridgeGold * 0.55 + smoothstep(0.88, 1.0, v) * 0.36, 0.0, 0.88));
          col *= diff;
          col += vec3(1.0, 0.94, 0.88) * spec * 0.58;
        }

        col += mix(cGold, vec3(0.40, 0.94, 1.0), diffRim * 0.5) * fres * 0.55;
        gl_FragColor = vec4(clamp(col, 0.0, 1.45), 1.0);
      }
    `,
  });
  const headMesh = new THREE.Mesh(makeHeadGeometry(head), headMat);
  headMesh.renderOrder = 2;
  group.add(headMesh);

  // 4) Regal branching stag-dragon antlers (pearlescent ivory fading to glowing champagne gold tips)
  const antlerMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vAlong;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        vec3 p = position + drakeWave(0.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vAlong = aMeta.z;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vAlong;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.1);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float diff = 0.55 + 0.45 * max(dot(N, Lkey), 0.0);
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 38.0);
        vec3 ivory = vec3(0.96, 0.86, 0.90);
        vec3 gold = vec3(1.00, 0.87, 0.46);
        vec3 col = mix(ivory, gold, smoothstep(0.18, 0.92, vAlong)) * diff;
        col += gold * fres * 0.72 + vec3(1.0, 0.95, 0.85) * spec * 0.48;
        gl_FragColor = vec4(clamp(col, 0.0, 1.5), 1.0);
      }
    `,
  });
  const antlers = new THREE.Mesh(makeAntlersGeometry(head), antlerMat);
  antlers.renderOrder = 2;
  group.add(antlers);

  // 5) Luminous gemstone dragon eyes (glowing amber-gold iris + crisp slit pupil)
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vSide;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        vec3 p = position + drakeWave(0.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vSide = aMeta.x;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vSide;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        vec3 gazeDir = safeNorm(vec3(-0.32, 0.06, vSide * 0.94));
        float g = dot(N, gazeDir);
        // Glowing golden-amethyst gemstone iris + crisp vertical dragon slit pupil
        float outerLimb = smoothstep(0.26, 0.42, g);
        float iris = smoothstep(0.36, 0.62, g);
        float irisInner = smoothstep(0.70, 0.88, g);
        float slit = smoothstep(0.095, 0.025, abs(dot(N, safeNorm(vec3(0.92, 0.0, vSide * 0.32))))) * smoothstep(0.62, 0.76, g);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 64.0);
        float specDot = pow(max(dot(N, safeNorm(vec3(0.25, 0.55, 0.80))), 0.0), 42.0);
        vec3 col = mix(vec3(0.24, 0.04, 0.32), vec3(0.72, 0.14, 0.58), outerLimb);
        col = mix(col, vec3(1.00, 0.72, 0.22), iris);
        col = mix(col, vec3(1.00, 0.95, 0.58), irisInner * 0.75);
        col = mix(col, vec3(0.02, 0.01, 0.05), slit);
        col += vec3(1.00, 0.98, 0.92) * (spec * 1.15 + specDot * 0.85);
        gl_FragColor = vec4(clamp(col, 0.0, 1.55), 1.0);
      }
    `,
  });
  const eyes = new THREE.Mesh(makeEyesGeometry(head), eyeMat);
  eyes.renderOrder = 3;
  group.add(eyes);

  // 6) Flowing silk snout whiskers (delayed gentle ripple behind head)
  const whiskerMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta; // (v along 0..1, w -1..1, sideSign)
      varying vec2 vUv;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        float v = aMeta.x;
        float w = aMeta.y;
        float sgn = aMeta.z;
        vec3 p = position + drakeWave(0.0);
        // Trailing sinusoidal whip growing from snout root -> silk tip
        float delay = uTime * 2.15 - v * 4.8 + sgn * 0.5;
        float amp = pow(v, 1.35);
        p.x += sin(delay * 0.8) * 0.14 * amp;
        p.y += cos(delay) * 0.16 * amp;
        p.z += sin(delay * 1.1) * 0.12 * amp;

        float halfW = mix(0.020, 0.004, pow(v, 0.8));
        p.y += w * halfW;
        vUv = vec2(v, w);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float v = vUv.x;
        float edge = exp(-vUv.y * vUv.y * 2.4);
        vec3 col = mix(vec3(1.00, 0.88, 0.52), vec3(1.00, 0.64, 0.84), smoothstep(0.15, 0.85, v));
        float alpha = edge * (1.0 - smoothstep(0.75, 1.0, v)) * 0.92;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const whiskers = new THREE.Mesh(makeWhiskersGeometry(head), whiskerMat);
  whiskers.renderOrder = 3;
  group.add(whiskers);

  // 7) Hero Ornate Betta Silk Sails (dorsal sail, ventral skirt, pectoral wings, pelvic ribbons, leafy tail fan!)
  const sailMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aParam; // (spineU, rayV 0..1, sailU 0..1, finId)
      varying vec4 vParam;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}

      vec3 sailPos(vec3 baseP, float su, float v, float u, float finId) {
        vec3 p = baseP + drakeWave(su);
        // Smooth flowing silk-flutter delay growing gracefully outward along fin rays (v^1.35)
        float lag = uTime * 2.1 - su * 5.8 - v * 2.6 - u * 4.5;
        float amp = pow(max(v, 0.0), 1.35);
        float flutter = sin(lag) * (finId > 3.5 ? 0.14 : 0.20) * amp;
        float softWave = sin(u * 18.8495 - uTime * 1.9 + finId * 1.7) * 0.045 * pow(max(v, 0.0), 1.45);
        p.z += flutter + softWave;
        p.y += cos(lag * 0.85 + u * 5.0) * 0.045 * amp;
        // Clamp strictly inside bounds
        p.x = clamp(p.x, -3.15, 3.15);
        p.y = clamp(p.y, -2.30, 2.30);
        p.z = clamp(p.z, -1.16, 1.16);
        return p;
      }

      void main() {
        vec3 p = sailPos(position, aParam.x, aParam.y, aParam.z, aParam.w);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vParam = aParam;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec4 vParam; // (spineU, rayV, sailU, finId)
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;

        float su = vParam.x;
        float v = vParam.y;
        float u = vParam.z;
        float finId = vParam.w;

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(max(1.0 - ndv, 0.0), 2.1);

        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
        float diff = 0.56 + 0.44 * max(dot(N, Lkey), 0.0);
        float backLit = pow(max(dot(N, Lrim), 0.0), 1.5);

        // Luminous jewel-toned royal violet -> radiant orchid magenta -> rose-pink silk + gold fin rays!
        vec3 cRoyalViolet = vec3(0.32, 0.10, 0.72);
        vec3 cOrchid = vec3(0.92, 0.22, 0.74);
        vec3 cMagentaGlow = vec3(1.00, 0.42, 0.84);
        vec3 cPearlPink = vec3(1.00, 0.82, 0.94);
        vec3 cGold = vec3(1.00, 0.86, 0.46);
        vec3 cCyanRim = vec3(0.36, 0.92, 1.00);

        float silkNoise = fbm(vec2(u * 10.0 + finId * 2.1, v * 7.0));

        // Clean anti-aliased tapered radiating betta fin rays (ZERO moire or zigzag artifacts!)
        float rayCount = finId < 1.5 ? 24.0 : (finId < 3.5 ? 14.0 : 9.0);
        float rayPos = u * rayCount + 0.12 * sin(v * 6.283 + silkNoise * 1.4);
        float rayDist = abs(fract(rayPos) - 0.5);
        float rayWidth = mix(0.085, 0.045, v);
        float rays = 1.0 - smoothstep(rayWidth * 0.35, rayWidth, rayDist);
        // Subtle second fine mid-rib strictly near outer fan margin
        float subDist = abs(fract(rayPos + 0.5) - 0.5);
        float subRays = (1.0 - smoothstep(0.02, 0.055, subDist)) * smoothstep(0.42, 0.85, v) * 0.48;
        float allRays = clamp(rays + subRays, 0.0, 1.0);

        // Vivid backlit orchid silk gradient
        vec3 col = mix(cRoyalViolet, cOrchid, smoothstep(0.04, 0.58, v) * 0.86 + 0.18 * silkNoise);
        col = mix(col, cPearlPink, (1.0 - smoothstep(0.0, 0.24, v)) * 0.65);
        col = mix(col, cMagentaGlow, smoothstep(0.38, 0.92, v) * 0.52 + backLit * 0.30);

        // Translucent silk gold/rose ray filaments + delicate glowing undulating hem
        float hem = smoothstep(0.90, 0.996, v);
        float sideEdge = finId >= 3.8 ? smoothstep(0.42, 0.50, abs(u - 0.5)) : 0.0;
        vec3 rayCol = mix(cPearlPink, cGold, smoothstep(0.22, 0.96, v));
        col = mix(col, rayCol, allRays * (0.48 + 0.34 * v));
        col = mix(col, cGold, max(hem, sideEdge) * 0.90);

        // Luminous traveling shimmer pulsing outward along silk waves
        float wave = pow(max(0.5 + 0.5 * sin(uTime * 2.1 - su * 6.0 - v * 4.2), 0.0), 3.0);
        col *= diff * (0.88 + 0.26 * wave);
        col += cMagentaGlow * backLit * 0.26;
        col += cCyanRim * fres * 0.22;
        col += cGold * fres * 0.28;

        // Luscious silk translucency: velvety near body, radiant sheer mid-web, crisp gold rim
        float alpha = mix(0.84, 0.44, smoothstep(0.06, 0.86, v));
        alpha = max(alpha, allRays * 0.62);
        alpha = max(alpha, max(hem, sideEdge) * 0.92);
        alpha *= (0.76 + 0.24 * fres);
        gl_FragColor = vec4(clamp(col, 0.0, 1.42), clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  const sails = new THREE.Mesh(makeSilkSailsGeometry(spine, head), sailMat);
  sails.renderOrder = 3;
  group.add(sails);

  // 8) Flank lateral pearls & orchid-gold bioluminescent stardust shimmer
  const sparkleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSpineU;
      attribute vec4 aMeta; // (size, seed, hueMix, isPearl)
      varying vec3 vColor;
      varying float vAlpha;
      ${GLSL_NOISE}
      ${GLSL_DRAKE_WAVE}
      void main() {
        vec3 p = position + drakeWave(aSpineU);
        if (aMeta.w < 0.9) {
          float drift = uTime * 1.4 + aMeta.y;
          p.y += sin(drift) * 0.05;
          p.z += cos(drift * 0.9) * 0.05;
        }
        float tw = 0.45 + 0.55 * sin(uTime * 2.5 - aSpineU * 8.0 + aMeta.y);
        vec3 cGold = vec3(1.00, 0.86, 0.46);
        vec3 cOrchid = vec3(1.00, 0.50, 0.86);
        vec3 cPearl = vec3(1.00, 0.86, 0.94);
        vColor = aMeta.w > 0.9 ? mix(cGold, cPearl, 0.45) : mix(cOrchid, cGold, smoothstep(0.4, 0.9, aMeta.z));
        vAlpha = aMeta.w > 0.9 ? (0.58 + 0.42 * tw) : (tw * 0.65);

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.5, -mv.z);
        gl_PointSize = clamp(aMeta.x * (8.0 / dist), 1.4, 10.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        float glow = exp(-r2 * 18.0) * 0.45 + exp(-r2 * 70.0) * 0.92;
        gl_FragColor = vec4(vColor, glow * vAlpha);
      }
    `,
  });
  const sparkles = new THREE.Points(makeSparklesGeometry(spine), sparkleMat);
  sparkles.renderOrder = 4;
  group.add(sparkles);

  return {
    group,
    update(t) {
      timeUniform.value = t;
    },
  };
}
