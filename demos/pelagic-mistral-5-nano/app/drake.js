import * as THREE from './three.js';

// drake.js — procedural mythical sea dragon (Eastern dragon x betta fish).
// All motion is GPU-side (traveling waves in the vertex shader, silk flutter
// for fins/whiskers). makeDrake() -> { group, update(t) }, t = absolute seconds.
// Y up, hero view from +Z. Rest pose stays inside x [-3.2, 3.2], y [-2.35, 2.35],
// z [-1.2, 1.2]; wave displacement adds at most ~0.35 in y/z and 0.03 in x.

const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Cosine-interpolated keyframe profile. keys: [[u, v], ...] sorted by u.
function profile(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const u0 = keys[i][0], v0 = keys[i][1];
    const u1 = keys[i + 1][0], v1 = keys[i + 1][1];
    if (u <= u1) {
      const f = (u - u0) / (u1 - u0);
      const s = 0.5 - 0.5 * Math.cos(Math.PI * f);
      return v0 + (v1 - v0) * s;
    }
  }
  return keys[keys.length - 1][1];
}

// Stable frame along a curve: tangent, binormal (~world Z), normal (~world up).
function frameAt(curve, u) {
  const p = curve.getPoint(u);
  const tan = curve.getTangent(u).normalize();
  const bin = new THREE.Vector3().crossVectors(tan, UP);
  if (bin.lengthSq() < 1e-8) bin.set(0, 0, 1);
  bin.normalize();
  const nor = new THREE.Vector3().crossVectors(bin, tan).normalize();
  return { p, tan, bin, nor };
}

// Generic nu x nv grid with custom attributes (aU, aCol, aPhase, aAmp, aEdge).
function gridGeometry(nu, nv, fn, opts = {}) {
  const pos = [], aU = [], aCol = [], aPhase = [], aAmp = [], aEdge = [];
  const idx = [];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const d = fn(i / (nu - 1), j / (nv - 1));
      pos.push(d.p.x, d.p.y, d.p.z);
      aU.push(d.u || 0);
      aCol.push(d.col || 0);
      aPhase.push(d.phase || 0);
      aAmp.push(d.amp || 0);
      aEdge.push(d.edge || 0);
    }
  }
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j, b = a + 1, c = a + nv, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(aCol, 1));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  g.setAttribute('aAmp', new THREE.Float32BufferAttribute(aAmp, 1));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(aEdge, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (opts.wrapV) {
    // weld seam normals (first/last column coincide)
    const n = g.getAttribute('normal');
    for (let i = 0; i < nu; i++) {
      const i0 = i * nv, i1 = i * nv + nv - 1;
      const nx = n.getX(i0) + n.getX(i1);
      const ny = n.getY(i0) + n.getY(i1);
      const nz = n.getZ(i0) + n.getZ(i1);
      const l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(i0, nx / l, ny / l, nz / l);
      n.setXYZ(i1, nx / l, ny / l, nz / l);
    }
  }
  return g;
}

// Tube along a curve with elliptical cross-section.
function tubeGeo(curve, opts) {
  const nSeg = opts.nSeg || 48;
  const radial = opts.radial || 12;
  const radiusFn = opts.radiusFn;
  const uFn = opts.uFn || (() => 0);
  const ampFn = opts.ampFn || (() => 0);
  const phaseFn = opts.phaseFn || (() => 0);
  return gridGeometry(nSeg + 1, radial + 1, (su, sv) => {
    const fr = frameAt(curve, su);
    const a = sv * Math.PI * 2;
    const r = radiusFn(su);
    const pos = fr.p.clone()
      .addScaledVector(fr.nor, Math.cos(a) * r.ry)
      .addScaledVector(fr.bin, Math.sin(a) * r.rz);
    return { p: pos, u: uFn(su), col: sv, phase: phaseFn(su), amp: ampFn(su), edge: 0 };
  }, { wrapV: true });
}

// Merge geometries into one non-indexed BufferGeometry (batched draw).
function mergeGeos(geos) {
  const names = ['position', 'normal', 'aU', 'aCol', 'aPhase', 'aAmp', 'aEdge'];
  const sizes = { position: 3, normal: 3, aU: 1, aCol: 1, aPhase: 1, aAmp: 1, aEdge: 1 };
  const list = geos.map(g => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = sizes[name];
    let total = 0;
    const arrays = [];
    for (const g of list) {
      const a = g.getAttribute(name);
      arrays.push(a.array);
      total += a.array.length;
    }
    const merged = new Float32Array(total);
    let off = 0;
    for (const arr of arrays) {
      merged.set(arr, off);
      off += arr.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(merged, size));
  }
  return out;
}

// Add constant custom attributes to a primitive geometry.
function decorate(geo, vals) {
  const count = geo.getAttribute('position').count;
  const add = (name, v) => {
    if (!geo.getAttribute(name)) {
      geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count).fill(v), 1));
    }
  };
  add('aU', vals.u || 0);
  add('aCol', vals.col === undefined ? 0.5 : vals.col);
  add('aPhase', vals.phase || 0);
  add('aAmp', vals.amp || 0);
  add('aEdge', vals.edge || 0);
  return geo;
}

// Leaf-shaped fin membrane with gold-rim edge attribute.
function leafGeo(origin, dir, len, wid, uAttach, phase) {
  const d = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(d, Z_AXIS);
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(side, d).normalize();
  return gridGeometry(16, 5, (s, w01) => {
    const w = w01 * 2 - 1;
    const halfW = wid * Math.pow(Math.sin(Math.PI * Math.min(s * 1.02, 1)), 0.75) * (1 - 0.25 * s);
    const pos = origin.clone()
      .addScaledVector(d, s * len)
      .addScaledVector(side, w * halfW)
      .addScaledVector(up, 0.05 * (1 - w * w) * Math.sin(Math.PI * s) + 0.03 * len * s * s);
    const edge = Math.max(smoothstep(0.55, 1.0, Math.abs(w)), smoothstep(0.80, 1.0, s));
    return { p: pos, u: uAttach, col: w01, phase, amp: 0.05 * Math.pow(s, 1.5), edge };
  });
}

const DRAKE_VERT = `
attribute float aU;
attribute float aCol;
attribute float aPhase;
attribute float aAmp;
attribute float aEdge;

uniform float uTime;
uniform float uWave;
uniform float uBob;

varying vec3 vN;
varying vec3 vW;
varying float vU;
varying float vCol;
varying float vEdge;

// Linked traveling waves along the spine (u = 0 neck, 1 tail tip).
vec3 drakeWave(float u, float t) {
  float env = smoothstep(0.16, 0.34, u) * (1.0 - 0.55 * smoothstep(0.82, 1.0, u));
  float y = 0.15 * env * sin(u * 9.0 - t * 2.3);
  float z = 0.09 * env * sin(u * 7.0 - t * 1.8 + 1.6);
  float tail = smoothstep(0.72, 1.0, u);
  y += 0.20 * tail * sin(u * 13.0 - t * 3.0 + 0.5);
  z += 0.10 * tail * sin(u * 10.0 - t * 2.5 + 2.2);
  float x = 0.03 * env * sin(u * 9.0 - t * 2.3 + 1.2);
  return vec3(x, y, z);
}

// Silk-like ripple for fins, leaves and whiskers.
vec3 drakeFlutter(float u, float col, float phase, float amp, float t) {
  float w = sin(u * 16.0 - t * 3.6 + phase + col * 3.0);
  float w2 = sin(u * 9.0 - t * 2.1 + phase * 1.7);
  return vec3(0.25 * w2, 0.55 * w, w) * amp;
}

void main() {
  vec3 p = position;
  p += drakeWave(aU, uTime) * uWave;
  p += drakeFlutter(aU, aCol, aPhase, aAmp, uTime);
  p += uBob * vec3(0.012 * sin(uTime * 1.2), 0.018 * sin(uTime * 1.5 + 0.7), 0.010 * sin(uTime * 1.1 + 2.0));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vU = aU;
  vCol = aCol;
  vEdge = aEdge;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const DRAKE_FRAG = `
uniform vec3 uBase;
uniform vec3 uBelly;
uniform vec3 uAccent;
uniform vec3 uGlow;
uniform vec3 uRim;
uniform float uScale;
uniform float uScales;
uniform float uGold;
uniform float uEmissive;
uniform float uGlowBase;
uniform float uBellyOn;
uniform float uEdgeMix;
uniform float uNeckBlend;
uniform float uTime;

varying vec3 vN;
varying vec3 vW;
varying float vU;
varying float vCol;
varying float vEdge;

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 L1 = normalize(vec3(-0.45, 0.75, 0.65));
  vec3 L2 = normalize(vec3(0.55, -0.25, 0.45));
  float diff = max(dot(N, L1), 0.0);
  float fill = max(dot(N, L2), 0.0);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);

  // belly / back coloring
  float belly = 1.0 - smoothstep(0.05, 0.20, abs(vCol - 0.5));
  vec3 base = mix(uBase, uBelly, belly * uBellyOn * 0.85);
  base = mix(base, uBelly, smoothstep(0.15, 0.95, vEdge) * uEdgeMix);
  base = mix(uBelly, base, smoothstep(0.0, 0.14, vU) * uNeckBlend);

  // luminous procedural scales with gold rims
  vec2 sg = vec2(vU * uScale, vCol * 26.0);
  sg.x += 0.5 * mod(floor(sg.y), 2.0);
  vec2 sf = fract(sg) - 0.5;
  float sd = length(sf * vec2(1.0, 1.35));
  float scaleFill = (1.0 - smoothstep(0.40, 0.50, sd)) * uScales;
  float scaleRim = smoothstep(0.34, 0.42, sd) * (1.0 - smoothstep(0.44, 0.50, sd)) * uScales;
  base = mix(base, base * 1.35 + uGlow * 0.10, scaleFill * 0.55);
  base = mix(base, uAccent, scaleRim * uGold * 0.55);

  // gold dorsal dots
  float dTop = min(vCol, 1.0 - vCol);
  float dots = (1.0 - smoothstep(0.035, 0.10, dTop))
             * (1.0 - smoothstep(0.10, 0.32, abs(fract(vU * 30.0) - 0.5))) * uScales;
  base = mix(base, uAccent, dots * uGold);

  // gold fin / leaf edges
  base = mix(base, uAccent, smoothstep(0.80, 0.96, vEdge) * uGold);

  float pulse = 0.7 + 0.3 * sin(uTime * 2.2 + vU * 18.0);
  vec3 emis = uGlow * (scaleFill * 0.30 + dots * 1.4 * pulse) * uEmissive;
  emis += uGlow * uGlowBase * (0.85 + 0.15 * sin(uTime * 3.0));
  emis += uRim * fres * uEmissive * 0.9;

  vec3 col = base * (0.22 + 0.80 * diff);
  col += base * fill * 0.30 * vec3(0.55, 0.45, 1.0);
  col += uRim * fres * 0.55;
  col += emis;

  // drifting underwater caustics
  float ca = 0.5 + 0.5 * sin(vW.x * 2.6 + uTime * 1.4 + sin(vW.y * 2.2 + uTime * 0.9) * 1.5);
  ca = pow(ca, 5.0);
  col += vec3(0.25, 0.45, 0.75) * ca * 0.18;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function makeMat(sharedTime, o) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTime,
      uWave: { value: o.wave === undefined ? 1 : o.wave },
      uBob: { value: o.bob || 0 },
      uBase: { value: new THREE.Color(o.base) },
      uBelly: { value: new THREE.Color(o.belly) },
      uAccent: { value: new THREE.Color(o.accent || '#EFC25C') },
      uGlow: { value: new THREE.Color(o.glow || '#FF8FE0') },
      uRim: { value: new THREE.Color(o.rim || '#C44FD8') },
      uScale: { value: o.scale === undefined ? 90 : o.scale },
      uScales: { value: o.scales === undefined ? 1 : o.scales },
      uGold: { value: o.gold === undefined ? 0.5 : o.gold },
      uEmissive: { value: o.emissive === undefined ? 1 : o.emissive },
      uGlowBase: { value: o.glowBase || 0 },
      uBellyOn: { value: o.bellyOn === undefined ? 1 : o.bellyOn },
      uEdgeMix: { value: o.edgeMix || 0 },
      uNeckBlend: { value: o.neckBlend || 0 },
    },
    vertexShader: DRAKE_VERT,
    fragmentShader: DRAKE_FRAG,
    side: THREE.DoubleSide,
  });
}

export function makeDrake() {
  const sharedTime = { value: 0 };

  // ---- spine: sinuous S with a curled tail tip ----
  const spine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.42, 0.28, 0.00),
    new THREE.Vector3(-1.05, 0.16, 0.03),
    new THREE.Vector3(-0.55, -0.02, 0.06),
    new THREE.Vector3(0.05, 0.02, 0.04),
    new THREE.Vector3(0.60, 0.30, -0.02),
    new THREE.Vector3(1.15, 0.38, -0.06),
    new THREE.Vector3(1.65, 0.18, -0.02),
    new THREE.Vector3(2.05, -0.12, 0.04),
    new THREE.Vector3(2.45, -0.32, 0.10),
    new THREE.Vector3(2.78, -0.18, 0.14),
    new THREE.Vector3(2.94, 0.16, 0.12),
    new THREE.Vector3(2.74, 0.48, 0.06),
  ]);

  const RY_KEYS = [
    [0, 0.20], [0.10, 0.30], [0.22, 0.34], [0.40, 0.29],
    [0.60, 0.22], [0.78, 0.13], [0.90, 0.06], [1.0, 0.012],
  ];
  const bodyRadius = u => {
    const ry = profile(RY_KEYS, u);
    return { ry, rz: ry * 0.66 };
  };

  // ---- body: laterally compressed (betta-like) tube along the spine ----
  const bodyGeo = tubeGeo(spine, {
    nSeg: 220, radial: 28,
    radiusFn: bodyRadius,
    uFn: u => u,
  });

  // ---- head: sculpted, facing left (-X) and slightly towards camera (+Z) ----
  const headCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.30, 0.25, 0.00),
    new THREE.Vector3(-1.62, 0.33, 0.06),
    new THREE.Vector3(-2.05, 0.41, 0.15),
    new THREE.Vector3(-2.40, 0.43, 0.23),
    new THREE.Vector3(-2.66, 0.38, 0.29),
    new THREE.Vector3(-2.85, 0.30, 0.33),
  ]);
  const HEAD_R_KEYS = [
    [0, 0.19], [0.15, 0.27], [0.35, 0.27], [0.55, 0.22],
    [0.75, 0.14], [0.90, 0.08], [1.0, 0.045],
  ];
  const headRadius = t => {
    const ry = profile(HEAD_R_KEYS, t);
    return { ry, rz: ry * 0.68 };
  };

  const headParts = [];
  headParts.push(tubeGeo(headCurve, {
    nSeg: 56, radial: 22, radiusFn: headRadius, uFn: t => t,
  }));

  // rounded snout cap
  const snoutTip = headCurve.getPoint(1);
  const snoutCap = new THREE.SphereGeometry(0.05, 12, 10);
  snoutCap.translate(snoutTip.x, snoutTip.y, snoutTip.z);
  decorate(snoutCap, { u: 0.5 });
  headParts.push(snoutCap);

  // lower jaw, slightly open
  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.45, 0.14, 0.04),
    new THREE.Vector3(-1.90, 0.13, 0.14),
    new THREE.Vector3(-2.30, 0.15, 0.24),
    new THREE.Vector3(-2.62, 0.20, 0.30),
  ]);
  const JAW_R_KEYS = [[0, 0.09], [0.5, 0.06], [1.0, 0.012]];
  headParts.push(tubeGeo(jawCurve, {
    nSeg: 32, radial: 14,
    radiusFn: t => { const ry = profile(JAW_R_KEYS, t); return { ry, rz: ry * 0.8 }; },
    uFn: t => t,
  }));

  // eyes (luminous) + brow ridges
  const eyeGeos = [];
  {
    const fr = frameAt(headCurve, 0.42);
    const r = headRadius(0.42);
    for (const side of [1, -1]) {
      const eyePos = fr.p.clone()
        .addScaledVector(fr.nor, r.ry * 0.30)
        .addScaledVector(fr.bin, side * r.rz * 0.88);
      const sphere = new THREE.SphereGeometry(0.062, 20, 14);
      sphere.translate(eyePos.x, eyePos.y, eyePos.z);
      decorate(sphere, { u: 0.5, col: 0.5 });
      eyeGeos.push(sphere);

      const b0 = eyePos.clone().addScaledVector(fr.nor, 0.10).addScaledVector(fr.tan, -0.08);
      const b1 = eyePos.clone().addScaledVector(fr.nor, 0.14).addScaledVector(fr.tan, 0.08).addScaledVector(fr.bin, side * 0.02);
      const b2 = eyePos.clone().addScaledVector(fr.nor, 0.10).addScaledVector(fr.tan, 0.24).addScaledVector(fr.bin, side * 0.04);
      headParts.push(tubeGeo(new THREE.CatmullRomCurve3([b0, b1, b2]), {
        nSeg: 16, radial: 8,
        radiusFn: t => { const rr = 0.028 * (1 - t) + 0.010 * t; return { ry: rr, rz: rr }; },
        uFn: t => t,
      }));
    }
  }
  const eyesGeo = mergeGeos(eyeGeos);

  // crown of antlers, mirrored in z
  const ANTLER_BRANCHES = [
    { pts: [[-1.90, 0.58, 0.14], [-1.82, 0.86, 0.18], [-1.70, 1.12, 0.22], [-1.52, 1.34, 0.24], [-1.30, 1.50, 0.24]], r0: 0.05, r1: 0.012 },
    { pts: [[-1.80, 0.90, 0.19], [-1.98, 1.08, 0.20], [-2.10, 1.22, 0.20]], r0: 0.030, r1: 0.008 },
    { pts: [[-1.64, 1.16, 0.23], [-1.48, 1.36, 0.28], [-1.40, 1.50, 0.30]], r0: 0.028, r1: 0.008 },
    { pts: [[-1.86, 0.70, 0.16], [-2.02, 0.78, 0.18], [-2.12, 0.90, 0.18]], r0: 0.025, r1: 0.007 },
  ];
  for (const side of [1, -1]) {
    for (const br of ANTLER_BRANCHES) {
      const pts = br.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z * side));
      headParts.push(tubeGeo(new THREE.CatmullRomCurve3(pts), {
        nSeg: 24, radial: 8,
        radiusFn: t => { const rr = br.r0 * (1 - t) + br.r1 * t; return { ry: rr, rz: rr }; },
        uFn: t => t,
      }));
    }
  }

  const headGeo = mergeGeos(headParts);

  // ---- fins: silk sails, pectoral fans, cheek frills, tail leaves ----
  const finParts = [];

  // dorsal sail along the spine
  finParts.push(gridGeometry(140, 6, (su, sv) => {
    const u = 0.10 + su * 0.72;
    const fr = frameAt(spine, u);
    const ry = profile(RY_KEYS, u);
    const base = fr.p.clone().addScaledVector(fr.nor, ry * 0.90);
    const env = Math.pow(Math.sin(Math.PI * su), 0.85);
    const h = 0.36 * env * (0.65 + 0.35 * su);
    const lean = 0.18 * Math.pow(sv, 1.6) * env;
    const cup = 0.05 * Math.sin(Math.PI * sv) * env;
    const pos = base.clone()
      .addScaledVector(fr.nor, h * sv)
      .addScaledVector(fr.tan, lean)
      .addScaledVector(fr.bin, cup);
    return { p: pos, u, col: sv, phase: u * 6.0, amp: 0.075 * Math.pow(sv, 1.5) * env, edge: sv };
  }));

  // anal (ventral) sail
  finParts.push(gridGeometry(100, 5, (su, sv) => {
    const u = 0.34 + su * 0.44;
    const fr = frameAt(spine, u);
    const ry = profile(RY_KEYS, u);
    const base = fr.p.clone().addScaledVector(fr.nor, -ry * 0.90);
    const env = Math.pow(Math.sin(Math.PI * su), 0.85);
    const h = 0.22 * env * (0.6 + 0.4 * su);
    const lean = 0.12 * Math.pow(sv, 1.6) * env;
    const pos = base.clone()
      .addScaledVector(fr.nor, -h * sv)
      .addScaledVector(fr.tan, lean)
      .addScaledVector(fr.bin, 0.04 * Math.sin(Math.PI * sv) * env);
    return { p: pos, u, col: sv, phase: u * 6.0 + 1.0, amp: 0.05 * Math.pow(sv, 1.5) * env, edge: sv };
  }));

  // pectoral fans
  for (const side of [1, -1]) {
    finParts.push(gridGeometry(36, 8, (su, sv) => {
      const u = 0.10 + su * 0.13;
      const fr = frameAt(spine, u);
      const r = bodyRadius(u);
      const a = side * Math.PI / 2;
      const base = fr.p.clone()
        .addScaledVector(fr.nor, Math.cos(a) * r.ry)
        .addScaledVector(fr.bin, Math.sin(a) * r.rz);
      const env = Math.pow(Math.sin(Math.PI * Math.min(su * 1.1, 1)), 0.7);
      const len = 0.52 * env;
      const sweep = 0.42 * env;
      const pos = base.clone()
        .addScaledVector(fr.bin, side * len * sv)
        .addScaledVector(fr.tan, sweep * Math.pow(sv, 1.5))
        .addScaledVector(fr.nor, -0.12 * sv * env);
      return { p: pos, u, col: sv, phase: u * 8 + (side > 0 ? 0 : 1.7), amp: 0.08 * Math.pow(sv, 1.5) * env, edge: sv };
    }));
  }

  // cheek frills (frame-relative to the head)
  {
    const fr = frameAt(headCurve, 0.30);
    const r = headRadius(0.30);
    const back = fr.tan.clone().negate();
    for (const side of [1, -1]) {
      const out = fr.bin.clone().multiplyScalar(side);
      const origin = fr.p.clone().addScaledVector(out, r.rz * 0.85).addScaledVector(fr.nor, -r.ry * 0.55);
      const dir = back.clone().multiplyScalar(0.75).addScaledVector(out, 0.65).addScaledVector(fr.nor, -0.10).normalize();
      finParts.push(leafGeo(origin, dir, 0.40, 0.085, 0.08, side > 0 ? 0.0 : 1.3));
      const origin2 = origin.clone().addScaledVector(fr.nor, -r.ry * 0.35);
      const dir2 = back.clone().multiplyScalar(0.80).addScaledVector(out, 0.55).addScaledVector(fr.nor, -0.25).normalize();
      finParts.push(leafGeo(origin2, dir2, 0.30, 0.07, 0.07, side > 0 ? 2.1 : 3.4));
    }
  }

  // tail leaf fan around the curl
  const TAIL_LEAVES = [
    { u: 0.88, dir: [-0.30, 0.92, 0.25], len: 0.34, wid: 0.085, ph: 0.0 },
    { u: 0.93, dir: [-0.60, 0.75, 0.30], len: 0.32, wid: 0.080, ph: 1.1 },
    { u: 0.97, dir: [0.05, 0.98, -0.15], len: 0.30, wid: 0.075, ph: 2.2 },
    { u: 1.00, dir: [-0.55, 0.80, 0.20], len: 0.36, wid: 0.090, ph: 3.1 },
    { u: 0.90, dir: [0.45, -0.55, 0.30], len: 0.24, wid: 0.060, ph: 4.0 },
    { u: 0.96, dir: [-0.20, -0.90, 0.25], len: 0.22, wid: 0.055, ph: 5.2 },
  ];
  for (const spec of TAIL_LEAVES) {
    const fr = frameAt(spine, spec.u);
    finParts.push(leafGeo(fr.p, new THREE.Vector3(spec.dir[0], spec.dir[1], spec.dir[2]), spec.len, spec.wid, spec.u, spec.ph));
  }

  // trailing whiskers (barbels) and upper feelers, anchored at the snout
  {
    const fr = frameAt(headCurve, 0.88);
    const r = headRadius(0.88);
    const S = fr.p;
    const barbel = (start, dy, dz, ph) => {
      const pts = [
        start.clone(),
        start.clone().add(new THREE.Vector3(0.30, dy * 0.45, dz * 0.5)),
        start.clone().add(new THREE.Vector3(0.70, dy * 0.75, dz * 0.8)),
        start.clone().add(new THREE.Vector3(1.15, dy, dz)),
        start.clone().add(new THREE.Vector3(1.60, dy * 1.05, dz * 0.8)),
        start.clone().add(new THREE.Vector3(2.00, dy * 0.95, dz * 0.5)),
      ];
      finParts.push(tubeGeo(new THREE.CatmullRomCurve3(pts), {
        nSeg: 40, radial: 6,
        radiusFn: t => { const rr = 0.016 * (1 - t) + 0.004 * t; return { ry: rr, rz: rr }; },
        uFn: t => 0.04 + 0.42 * t,
        ampFn: t => 0.012 + 0.030 * t,
        phaseFn: t => ph + t * 5,
      }));
    };
    const feeler = (start, lift, dz, ph) => {
      const pts = [
        start.clone(),
        start.clone().add(new THREE.Vector3(0.30, lift * 0.5, dz * 0.4)),
        start.clone().add(new THREE.Vector3(0.70, lift * 0.85, dz * 0.7)),
        start.clone().add(new THREE.Vector3(1.10, lift, dz)),
        start.clone().add(new THREE.Vector3(1.45, lift * 0.9, dz * 0.8)),
      ];
      finParts.push(tubeGeo(new THREE.CatmullRomCurve3(pts), {
        nSeg: 32, radial: 6,
        radiusFn: t => { const rr = 0.012 * (1 - t) + 0.003 * t; return { ry: rr, rz: rr }; },
        uFn: t => 0.02 + 0.18 * t,
        ampFn: t => 0.008 + 0.015 * t,
        phaseFn: t => ph + t * 4,
      }));
    };
    const A0 = S.clone().add(new THREE.Vector3(0.02, 0.02, r.rz * 0.9));
    const B0 = S.clone().add(new THREE.Vector3(0.02, -r.ry * 0.7, r.rz * 0.3));
    barbel(A0, -0.44, 0.16, 0.0);
    barbel(B0, -0.52, 0.10, 2.5);
    const F1 = S.clone().add(new THREE.Vector3(0.0, r.ry * 0.8, r.rz * 0.6));
    const F2 = S.clone().add(new THREE.Vector3(0.0, r.ry * 0.8, -r.rz * 0.4));
    feeler(F1, 0.30, -0.02, 1.2);
    feeler(F2, 0.38, -0.10, 3.7);
  }

  const finsGeo = mergeGeos(finParts);

  // ---- materials (sRGB hex colors, converted to linear by three) ----
  const bodyMat = makeMat(sharedTime, {
    base: '#5E2B97', belly: '#F3C6D3', accent: '#EFC25C', glow: '#FF7AD9', rim: '#C44FD8',
    scale: 95, scales: 1, gold: 0.55, emissive: 0.9, glowBase: 0.0,
    bellyOn: 1, edgeMix: 0, neckBlend: 1, wave: 1, bob: 0,
  });
  const headMat = makeMat(sharedTime, {
    base: '#F2C4D4', belly: '#FBE3EC', accent: '#EFC25C', glow: '#FFB3D9', rim: '#D96FD0',
    scale: 55, scales: 1, gold: 0.8, emissive: 0.5, glowBase: 0.05,
    bellyOn: 1, edgeMix: 0, neckBlend: 0, wave: 0, bob: 1,
  });
  const finMat = makeMat(sharedTime, {
    base: '#E85BC8', belly: '#7A2BB8', accent: '#F2C766', glow: '#FF8FE0', rim: '#FF6AD5',
    scale: 30, scales: 0, gold: 1.0, emissive: 0.8, glowBase: 0.12,
    bellyOn: 0, edgeMix: 0.85, neckBlend: 0, wave: 1, bob: 0,
  });
  const eyeMat = makeMat(sharedTime, {
    base: '#4A1038', belly: '#4A1038', accent: '#EFC25C', glow: '#FFD98A', rim: '#FF6AD5',
    scale: 10, scales: 0, gold: 0.0, emissive: 2.0, glowBase: 1.4,
    bellyOn: 0, edgeMix: 0, neckBlend: 0, wave: 0, bob: 1,
  });

  // ---- assemble: 4 batched draw calls, no group transforms ----
  const group = new THREE.Group();
  const mk = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; // vertex shader displaces beyond rest bounds
    return m;
  };
  group.add(mk(bodyGeo, bodyMat));
  group.add(mk(headGeo, headMat));
  group.add(mk(finsGeo, finMat));
  group.add(mk(eyesGeo, eyeMat));

  return {
    group,
    update(t) { sharedTime.value = t; },
  };
}
