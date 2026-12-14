import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, damp, TAU, rng, sat } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v1 = V(), _v2 = V(), _v3 = V(), _v4 = V(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m1 = new THREE.Matrix4();
const X_AXIS = V(1, 0, 0), Y_AXIS = V(0, 1, 0), Z_AXIS = V(0, 0, 1);

/* ================================================================== */
/*  Palettes                                                           */
/* ================================================================== */
export const PALETTES = {
  ember: {
    scaleDark: [0.010, 0.021, 0.025], scaleMid: [0.03, 0.086, 0.088], scaleAccent: [0.46, 0.3, 0.105],
    irid: 0.86, scaleRough: 0.36, bio: [0.3, 0.72, 1.0], iridA: [0.04, 0.27, 0.25], iridB: [0.84, 0.56, 0.23],
    skinBase: [0.016, 0.032, 0.038], skinMid: [0.036, 0.072, 0.078],
    bellyDark: [0.075, 0.045, 0.02], bellyMid: [0.33, 0.19, 0.06], bellyAccent: [0.78, 0.52, 0.22],
    hornBase: [0.021, 0.019, 0.019], hornTip: [0.33, 0.255, 0.16],
    tooth: [0.5, 0.43, 0.3],
    eye: [1.75, 0.84, 0.17],
    memThin: [0.195, 0.044, 0.035], memThick: [0.036, 0.011, 0.014], memVein: [0.009, 0.004, 0.005], memTrans: [1.58, 0.39, 0.105], memTrans2: [0.46, 0.135, 0.045],
    memIrid: 0.7,
  },
  jade: {
    scaleDark: [0.008, 0.026, 0.024], scaleMid: [0.03, 0.14, 0.11], scaleAccent: [0.48, 0.44, 0.13],
    irid: 0.95, scaleRough: 0.34, bio: [0.35, 1.0, 0.7], iridA: [0.05, 0.42, 0.22], iridB: [0.82, 0.76, 0.26],
    skinBase: [0.014, 0.036, 0.03], skinMid: [0.03, 0.085, 0.07],
    bellyDark: [0.06, 0.07, 0.03], bellyMid: [0.28, 0.28, 0.1], bellyAccent: [0.68, 0.62, 0.24],
    hornBase: [0.03, 0.028, 0.022], hornTip: [0.48, 0.42, 0.24],
    tooth: [0.54, 0.48, 0.34],
    eye: [1.2, 2.2, 0.55],
    memThin: [0.07, 0.19, 0.1], memThick: [0.014, 0.034, 0.026], memVein: [0.006, 0.013, 0.01], memTrans: [0.42, 1.95, 0.72], memTrans2: [0.16, 0.66, 0.28],
    memIrid: 0.8,
  },
  copper: {
    scaleDark: [0.022, 0.014, 0.014], scaleMid: [0.13, 0.052, 0.028], scaleAccent: [0.62, 0.34, 0.12],
    irid: 0.85, scaleRough: 0.32, bio: [1.0, 0.55, 0.25], iridA: [0.48, 0.14, 0.07], iridB: [0.95, 0.54, 0.18],
    skinBase: [0.036, 0.02, 0.016], skinMid: [0.08, 0.038, 0.024],
    bellyDark: [0.09, 0.055, 0.025], bellyMid: [0.38, 0.24, 0.09], bellyAccent: [0.88, 0.62, 0.3],
    hornBase: [0.035, 0.025, 0.02], hornTip: [0.55, 0.38, 0.2],
    tooth: [0.58, 0.5, 0.34],
    eye: [2.8, 1.5, 0.3],
    memThin: [0.29, 0.09, 0.032], memThick: [0.065, 0.022, 0.014], memVein: [0.018, 0.008, 0.006], memTrans: [2.3, 0.92, 0.24], memTrans2: [0.84, 0.32, 0.095],
    memIrid: 0.65,
  },
  silver: {
    scaleDark: [0.02, 0.028, 0.04], scaleMid: [0.115, 0.15, 0.19], scaleAccent: [0.55, 0.56, 0.5],
    irid: 1.0, scaleRough: 0.3, bio: [0.65, 0.85, 1.0], iridA: [0.24, 0.44, 0.7], iridB: [0.84, 0.82, 0.68],
    skinBase: [0.026, 0.036, 0.05], skinMid: [0.06, 0.085, 0.11],
    bellyDark: [0.09, 0.085, 0.07], bellyMid: [0.36, 0.35, 0.3], bellyAccent: [0.82, 0.78, 0.64],
    hornBase: [0.03, 0.032, 0.036], hornTip: [0.52, 0.52, 0.46],
    tooth: [0.6, 0.56, 0.45],
    eye: [1.35, 2.15, 3.0],
    memThin: [0.11, 0.19, 0.27], memThick: [0.022, 0.034, 0.055], memVein: [0.009, 0.014, 0.022], memTrans: [0.55, 1.2, 2.3], memTrans2: [0.24, 0.45, 0.9],
    memIrid: 0.9,
  },
  obsidian: {
    scaleDark: [0.012, 0.012, 0.018], scaleMid: [0.06, 0.045, 0.09], scaleAccent: [0.36, 0.22, 0.55],
    irid: 1.0, scaleRough: 0.3, bio: [0.7, 0.45, 1.0], iridA: [0.3, 0.15, 0.62], iridB: [0.68, 0.46, 0.93],
    skinBase: [0.022, 0.02, 0.03], skinMid: [0.045, 0.04, 0.065],
    bellyDark: [0.06, 0.05, 0.07], bellyMid: [0.24, 0.2, 0.28], bellyAccent: [0.6, 0.5, 0.68],
    hornBase: [0.024, 0.022, 0.03], hornTip: [0.4, 0.36, 0.5],
    tooth: [0.56, 0.52, 0.48],
    eye: [2.1, 1.05, 2.9],
    memThin: [0.16, 0.07, 0.22], memThick: [0.03, 0.014, 0.042], memVein: [0.009, 0.006, 0.014], memTrans: [1.2, 0.5, 2.3], memTrans2: [0.45, 0.2, 0.88],
    memIrid: 0.85,
  },
};

/* ================================================================== */
/*  Geometry helpers                                                   */
/* ================================================================== */
function bez(p0, p1, p2, p3, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return V(p0.x * a + p1.x * b + p2.x * c + p3.x * d, p0.y * a + p1.y * b + p2.y * c + p3.y * d, p0.z * a + p1.z * b + p2.z * c + p3.z * d);
}

/* Swept tube along a polyline or bezier. Returns indexed BufferGeometry with position, normal, uv. */
function sweepTube(points, radii, sides = 8) {
  const n = points.length;
  const pos = [], uv = [], idx = [];
  let prevN = null;
  const tan = V();
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (i === 0) tan.copy(points[1]).sub(points[0]);
    else if (i === n - 1) tan.copy(points[n - 1]).sub(points[n - 2]);
    else tan.copy(points[i + 1]).sub(points[i - 1]);
    tan.normalize();
    let nrm;
    if (!prevN) {
      nrm = Math.abs(tan.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    } else nrm = prevN.clone();
    nrm.addScaledVector(tan, -nrm.dot(tan));
    if (nrm.lengthSq() < 1e-6) nrm = Math.abs(tan.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    nrm.normalize();
    const bin = V().crossVectors(tan, nrm).normalize();
    prevN = nrm;
    const r = Math.max(radii[i], 0.0015);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const cx = Math.cos(a), cy = Math.sin(a);
      pos.push(p.x + (nrm.x * cx + bin.x * cy) * r, p.y + (nrm.y * cx + bin.y * cy) * r, p.z + (nrm.z * cx + bin.z * cy) * r);
      uv.push(k / sides, i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides, c = (i + 1) * sides + k, d = (i + 1) * sides + (k + 1) % sides;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function hornGeo(ctrl, r0, r1, segs = 18, sides = 9, power = 1.25, twist = 0.0) {
  const pts = [], radii = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(bez(ctrl[0], ctrl[1], ctrl[2], ctrl[3], t));
    const taper = Math.pow(1 - t, power);
    const ring = 1 + 0.045 * Math.sin(t * 52 + twist * 6) * (1 - t * 0.5);
    radii.push(Math.max(0.006, r1 + (r0 - r1) * taper * ring));
  }
  // slight twist around tangent via off-center? skip geometry twist, rings suffice
  return sweepTube(pts, radii, sides);
}

/* Convert a geometry for merging: non-indexed, with vertex color. */
function prepGeo(geo, color, matrix = null) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = color[0]; c[i * 3 + 1] = color[1]; c[i * 3 + 2] = color[2]; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  // strip extras
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}

function mergeParts(parts) {
  // parts: [{geo, color, matrix}] — simple manual merge of position/normal/uv/color
  let total = 0;
  const prepared = [];
  for (const p of parts) {
    const g = prepGeo(p.geo, p.color || [1, 1, 1], p.matrix || null);
    prepared.push(g); total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of prepared) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3);
    uv.set(g.attributes.uv.array, o * 2); col.set(g.attributes.color.array, o * 3);
    o += n; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

/* ================================================================== */
/*  Shaders                                                            */
/* ================================================================== */
const WORLD_VERT = /* glsl */`
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vViewW;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/* ---------- body skin (under the scales) ---------- */
const SKIN_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vViewW;
varying vec2 vUv;
${COMMON_GLSL}
uniform vec3 uSkinBase;
uniform vec3 uSkinMid;
uniform vec3 uColAccent;
uniform vec3 uBioColor;
uniform float uNightLocal;
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  // overlapping micro-scales in uv space
  vec2 uv = vUv * vec2(16.0, 26.0);
  float row = floor(uv.y);
  uv.x += mod(row, 2.0) * 0.5;
  vec2 cell = floor(uv), f = fract(uv) - 0.5;
  vec2 cid = cell + mod(row,2.0)*0.5;
  float dh = dq_noise2(cid * 1.73 + 3.1) * 0.5 + 0.25;
  // rounded diamond/hex cell pattern
  vec2 q = vec2(f.x, f.y * 1.15 + abs(f.x) * 0.35);
  float cd = length(q);
  float plate = smoothstep(0.54, 0.30, cd);
  float edge = smoothstep(0.56, 0.42, cd) - smoothstep(0.42, 0.28, cd);
  // fake micro normal
  vec3 T = normalize(cross(N, vec3(0.0, 0.0, 1.0) + vec3(0.001)));
  vec3 B = normalize(cross(N, T));
  vec3 Np = normalize(N + (q.x * T + q.y * B) * 0.55 * (1.0 - plate));
  float ndl = max(dot(Np, uSunDir), 0.0);
  float sh = dq_getShadow(vWorldPos, N);
  vec3 albedo = mix(uSkinBase, uSkinMid, clamp(dh + 0.4 * plate, 0.0, 1.0));
  albedo = mix(albedo, uColAccent, edge * 0.22 + smoothstep(0.55, 0.5, cd) * dh * 0.1);
  float spec = pow(max(dot(Np, normalize(uSunDir + V)), 0.0), 46.0 + uWetness * 60.0) * (0.35 + 0.5 * plate);
  vec3 col = albedo * (uSunColor * ndl * sh + dq_ambient(Np)) * (0.62 + 0.38 * plate);
  col += uSunColor * spec * (0.5 + 0.5 * sh) * (0.55 + 0.7 * edge);
  col += albedo * dq_fireLight(vWorldPos, Np) * 2.3;
  col += albedo * dq_flashLight(Np) * 2.0;
  float bio = smoothstep(0.93, 1.0, dh) * smoothstep(0.68, 0.3, cd) * uNightLocal;
  col += uBioColor * bio * (0.6 + 0.4 * sin(uTime * 2.2 + dh * 40.0)) * 0.7;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

/* ---------- horn, claw, tooth material ---------- */
const HORN_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
${COMMON_GLSL}
uniform vec3 uHornBase;
uniform vec3 uHornTip;
uniform vec3 uToothColor;
uniform float uHornKind; // 0 horn, 1 tooth/claw
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  float t = vUv.y;
  float ridge = dq_noise2(vec2(vUv.x * 22.0, t * 42.0)) * 0.6 + dq_noise2(vec2(vUv.x * 9.0 + 4.0, t * 95.0)) * 0.4;
  float rings = 0.5 + 0.5 * sin(t * 130.0 + ridge * 5.0);
  // perturb normal slightly with rings
  vec3 T = normalize(cross(N, vec3(0.0, 0.0, 1.0) + 0.001));
  vec3 B = normalize(cross(N, T));
  N = normalize(N + B * (rings - 0.5) * 0.28 + T * (ridge - 0.5) * 0.25);
  vec3 albedo;
  if (uHornKind < 0.5) {
    albedo = mix(uHornBase, uHornTip, smoothstep(0.22, 1.0, t) * (0.34 + 0.52 * ridge));
    albedo *= 0.74 + 0.32 * rings;
  } else {
    albedo = uToothColor * (0.66 + 0.34 * smoothstep(0.0, 0.6, t)) * (0.86 + 0.22 * ridge);
  }
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = dq_getShadow(vWorldPos, N);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float shin = mix(90.0, 22.0, smoothstep(0.2, 1.0, t));
  float spec = pow(max(dot(N, normalize(uSunDir + V)), 0.0), shin + uWetness * 70.0);
  vec3 col = albedo * (uSunColor * ndl * sh + dq_ambient(N)) * 0.95;
  col += uSunColor * spec * (0.45 + 0.55 * sh) * 0.7;
  col += dq_fresnel(ndv, 3.0) * dq_ambient(N) * 0.55;
  col += albedo * dq_fireLight(vWorldPos, N) * 2.2;
  col += albedo * dq_flashLight(N) * 2.2;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

/* ---------- iridescent scale instances ---------- */
const SCALE_VERT = /* glsl */`
attribute float aTint;
attribute float aSeed;
uniform vec3 uColDark;
uniform vec3 uColMid;
uniform vec3 uColAccent;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
varying float vTint;
varying float vSeed;
varying float vUp;
void main(){
  vec4 lp = instanceMatrix * vec4(position, 1.0);
  vec4 wp = modelMatrix * lp;
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vUv = uv;
  vTint = aTint;
  vSeed = aSeed;
  vec3 objN = normalize(mat3(instanceMatrix) * normal);
  vUp = clamp(objN.y, -1.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SCALE_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
varying float vTint;
varying float vSeed;
varying float vUp;
${COMMON_GLSL}
uniform vec3 uColDark;
uniform vec3 uColMid;
uniform vec3 uColAccent;
uniform vec3 uBioColor;
uniform vec3 uIridA;
uniform vec3 uIridB;
uniform float uIrid;
uniform float uScaleRough;
uniform float uNightLocal;
uniform float uBelly;
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  // scale micro geometry from uv: u across (0..1), v along base(0) -> tip(1)
  float fx = (vUv.x - 0.5) * 2.0;
  float tip = vUv.y;
  float keel = exp(-fx * fx * 7.5) * (0.5 + 0.5 * smoothstep(0.05, 0.8, tip));
  float growth = 0.5 + 0.5 * sin(tip * 34.0 + vSeed * 11.0 + sin(fx * 3.2 + vSeed * 23.0) * 1.4);
  float rim = smoothstep(0.62, 0.98, abs(fx)) + smoothstep(0.86, 1.0, tip) * 0.6 + smoothstep(0.1, 0.0, tip) * 0.5;
  float dfx = dq_noise2(vec2(vUv.x * 13.0 + vSeed * 17.0, vUv.y * 9.0 + vSeed * 5.0));
  // fake normal variation for ridge/edge shading
  vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.001)));
  vec3 B = normalize(cross(N, T));
  N = normalize(N + T * (fx * 0.38 * (0.5 + 0.5 * keel)) + B * ((growth - 0.5) * 0.18 + (dfx - 0.5) * 0.22));
  vec3 L = uSunDir;
  float ndl = max(dot(N, L), 0.0);
  float sh = dq_getShadow(vWorldPos, N);
  // colour: dark base -> mid body -> accent tips/ridges
  float tt = clamp(vTint + (tip - 0.5) * 0.38 + keel * 0.2 + (dfx - 0.5) * 0.1, 0.0, 1.0);
  vec3 albedo = mix(uColDark, uColMid, smoothstep(0.06, 0.6, tt));
  albedo = mix(albedo, uColAccent, smoothstep(0.58, 0.98, tt) * (0.45 + 0.55 * keel));
  albedo *= 0.5 + 0.42 * smoothstep(0.12, 0.8, tip) + 0.32 * keel * growth + 0.12 * dfx;
  if (uBelly > 0.5) {
    albedo = mix(uColDark, uColMid, smoothstep(0.08, 0.58, tt));
    albedo = mix(albedo, uColAccent, smoothstep(0.48, 0.92, tt) * (0.55 + 0.45 * keel));
    albedo *= 0.72 + 0.26 * growth + 0.3 * keel;
  }
  // controlled thin-film iridescence (two-tone, no rainbow patchwork)
  float fres = pow(1.0 - ndv, 2.3);
  float filmT = 0.5 + 0.5 * sin(6.2831 * (ndv * 0.8 + tt * 0.62 + vSeed * 0.5 + vUv.y * 0.22));
  vec3 irid = mix(uIridA, uIridB, filmT);
  float film = clamp((0.2 + 0.62 * fres) * uIrid * (0.62 + 0.5 * dfx), 0.0, 1.1);
  albedo = mix(albedo, irid, film * 0.25);
  // lighting
  vec3 diff = albedo * uSunColor * ndl * sh * 1.1;
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float rough = clamp(uScaleRough - 0.08 * keel - uWetness * 0.12, 0.08, 0.8);
  float shin = mix(250.0, 26.0, rough * rough * 2.2);
  float spec = pow(ndh, shin) * (0.22 + 0.78 * keel + 0.2 * growth);
  vec3 F = mix(vec3(0.055 + 0.14 * (uBelly > 0.5 ? 1.0 : 0.0)), vec3(1.0), pow(1.0 - ndv, 5.0));
  vec3 specCol = mix(vec3(1.0), irid, 0.55) * F;
  vec3 col = diff + specCol * spec * uSunColor * (1.05 + 0.7 * sh) * (0.58 + 0.58 * (uBelly > 0.5 ? 1.3 : 1.0));
  // ambient + iridescent rim, plus a soft sky fill so the body reads in backlight
  float ao = 0.56 + 0.44 * smoothstep(0.05, 0.68, tip);
  vec3 amb = dq_ambient(N) * albedo * ao * (0.78 + 0.35 * max(N.y, 0.0));
  col += amb;
  col += albedo * (uAmbientSky * 0.55 + uFogSunColor * 0.06) * ao;
  col += irid * fres * ao * (uAmbientSky * 0.42 + uSunColor * 0.07 * sh) * (0.4 + 0.6 * uIrid);
  // wet gloss
  col += specCol * (pow(max(dot(N, normalize(uAmbientSky * 0.4 + V)), 0.0), 14.0)) * uWetness * 0.18 * uAmbientSky;
  // rim occlusion
  col *= 1.0 - 0.28 * clamp(rim, 0.0, 1.0) * (1.0 - keel * 0.5);
  // fire / flash
  col += albedo * dq_fireLight(vWorldPos, N) * 2.6;
  col += specCol * spec * uFireColor * uFireIntensity * 0.012;
  col += albedo * dq_flashLight(N) * 2.1 + specCol * spec * uFlashColor * uFlash * 0.9;
  // bioluminescent flecks at night / storm
  float fleck = smoothstep(0.955, 1.0, dq_hash12(floor(vec2(vUv.x * 8.0 + vSeed, vUv.y * 13.0)) + vSeed * 31.0));
  float bio = fleck * (0.35 + 0.65 * keel) * uNightLocal;
  col += uBioColor * bio * (0.75 + 0.45 * sin(uTime * 2.3 + vSeed * 70.0));
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

/* ---------- wing membrane ---------- */
const MEMBRANE_VERT = /* glsl */`
attribute float aPanel;
attribute float aSeed;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
varying float vPanel;
varying float vSeed;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vPanel = aPanel;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const MEMBRANE_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
varying float vPanel;
varying float vSeed;
${COMMON_GLSL}
uniform vec3 uMemThin;
uniform vec3 uMemThick;
uniform vec3 uMemVein;
uniform vec3 uMemTrans;
uniform vec3 uMemTrans2;
uniform float uMemIrid;
uniform float uNightLocal;
uniform vec3 uIridA;
uniform vec3 uIridB;
uniform float uStorm;
uniform float uDayAmount;
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float u = vUv.x, v = vUv.y;
  float panel = vPanel;
  // vein network (procedural, continuous in panel coordinates)
  float warp1 = dq_noise2(vec2(u * 4.2 + panel * 3.7 + vSeed, v * 5.3 + panel * 1.9));
  float warp2 = dq_noise2(vec2(u * 9.0 + panel * 5.1, v * 7.0 - panel * 2.3 + 7.0));
  // primary veins fanning out from the wrist
  float lv1 = abs(fract(v * 3.6 + 0.2 * sin(u * 4.6 + panel * 2.1) + 0.16 * u * u + (warp1 - 0.5) * 0.32) - 0.5);
  float veinLong = smoothstep(0.058, 0.006, lv1) * smoothstep(0.012, 0.1, u) * (0.58 + 0.42 * warp2);
  float lv2 = abs(fract(v * 8.0 + 0.25 * sin(u * 3.2 + 1.2 + panel) + (warp2 - 0.5) * 0.42) - 0.5);
  float veinFine = smoothstep(0.034, 0.003, lv2) * smoothstep(0.05, 0.26, u) * smoothstep(0.03, 0.14, v) * smoothstep(0.97, 0.84, v) * 0.82;
  // thin branching cross veins (only in noisy patches so the lattice stays organic)
  float cv = abs(fract(u * 5.6 + 0.2 * sin(v * 5.5 + panel * 1.3) + (warp1 - 0.5) * 0.45 + panel * 0.29) - 0.5);
  float veinCross = smoothstep(0.028, 0.003, cv) * smoothstep(0.05, 0.22, v) * smoothstep(0.95, 0.7, v) * smoothstep(0.3, 0.58, warp2) * 0.85;
  float cap = dq_noise2(vec2(u * 21.0 + v * 5.0 + panel * 11.0, v * 19.0 - panel * 3.0));
  float capillary = smoothstep(0.055, 0.0, abs(cap - 0.5)) * 0.42 * (0.35 + 0.65 * warp1);
  float veins = clamp(veinLong * 0.9 + veinFine * 0.62 + veinCross * 0.62 + capillary, 0.0, 1.0);
  // thickness field: thicker near spars and root/leading edge
  float spar = min(v, 1.0 - v);
  float thick = clamp(0.24 + 0.72 * smoothstep(0.36, 0.0, spar) + 0.34 * smoothstep(0.5, 0.0, u) + veins * 0.42, 0.0, 1.35);
  vec3 base = mix(uMemThin, uMemThick, smoothstep(0.16, 0.95, thick));
  base = mix(base, uMemVein, veins * 0.88);
  // thick cartilaginous finger spars framing each membrane panel
  float sparEdge = 1.0 - smoothstep(0.0, 0.05, min(v, 1.0 - v));
  base = mix(base, uMemVein * 1.1, sparEdge * 0.62);
  float mott = dq_fbm2(vec2(u * 15.0 + panel * 9.0 + vSeed * 10.0, v * 12.0 + vSeed * 17.0));
  float blotch = dq_fbm2(vec2(u * 4.4 + vSeed * 3.0 + panel, v * 5.2 - vSeed * 5.0));
  base *= 0.74 + 0.38 * mott;
  base = mix(base, base * vec3(0.72, 0.8, 0.9), smoothstep(0.52, 0.8, blotch) * 0.45);
  base = mix(base, base * vec3(1.16, 0.94, 0.82), smoothstep(0.55, 0.22, blotch) * 0.3);
  // subtle wrinkling
  vec3 T = normalize(cross(N, vec3(0.0, 0.0, 1.0) + 0.001));
  vec3 B = normalize(cross(N, T));
  vec3 Np = normalize(N + T * (warp1 - 0.5) * 0.3 + B * (warp2 - 0.5) * 0.3);
  float sh = dq_getShadow(vWorldPos, N);
  float ndl = max(dot(Np, uSunDir), 0.0);
  vec3 col = base * (uSunColor * ndl * sh * 0.78 + dq_ambient(Np) * 0.9);
  // backlight transmission — the signature glow of dragon wings
  float back = clamp(dot(-N, uSunDir), 0.0, 1.0);
  float fwd = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 2.2);
  float transMask = smoothstep(0.0, 0.72, back);
  vec3 absorb = exp(-vec3(0.9, 2.8, 4.8) * thick * 0.86);
  vec3 transTint = uMemTrans * absorb + uMemTrans2 * (1.0 - absorb) * 0.26;
  vec3 transmitted = transTint * uSunColor * (0.13 + 0.58 * fwd) * transMask * sh * (1.0 - veins * 0.72) * (1.0 - 0.25 * uStorm);
  // add sky forward scatter through membrane (cool/warm tint)
  transmitted += transTint * (uFogSunColor * 0.2 + uAmbientSky * 0.14) * transMask * (1.0 - veins * 0.6);
  col += transmitted * (0.86 + 0.15 * uDayAmount);
  // fire glow behind membrane
  vec3 fd = uFirePos - vWorldPos; float fdist = length(fd);
  float ftrans = max(dot(-N, fd / max(fdist, 0.001)), 0.0) * uFireIntensity * exp(-fdist * 0.028) * 0.018;
  col += uFireColor * transTint * ftrans * 2.2;
  // wet sheen / specular
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(Np, H), 0.0), 70.0);
  float fres = pow(1.0 - ndv, 3.2);
  float filmM = smoothstep(0.25, 0.8, 0.5 + 0.5 * sin(6.2831 * (ndv * 0.7 + mott * 0.6 + panel * 0.21)));
  vec3 irid = mix(uIridA, uIridB, filmM);
  col += uSunColor * spec * (0.55 + uWetness * 0.35) * (1.0 - veins * 0.5) * (0.45 + 0.55 * sh);
  col += irid * fres * (uAmbientSky * 0.4 + uSunColor * (0.055 + 0.09 * transMask)) * uMemIrid * (1.0 - veins * 0.55);
  col += (uMemThin * 1.5 + uFogSunColor * 0.12) * pow(fres, 1.3) * 0.3 * (0.4 + 0.6 * sh);
  col += base * dq_fireLight(vWorldPos, Np) * 1.6;
  col += base * dq_flashLight(Np) * 2.4 + transTint * uFlashColor * uFlash * 0.8 * transMask;
  // shimmering motes at night
  float bioN = dq_noise2(vec2(u * 37.0 + panel * 7.0 + vSeed * 4.0, v * 31.0 + vSeed * 9.0));
  float bio = smoothstep(0.83, 0.96, bioN) * smoothstep(0.15, 0.75, veins + veinFine * 0.6) * uNightLocal;
  col += (uIridA * 1.6 + vec3(0.04, 0.2, 0.24)) * bio * (0.65 + 0.35 * sin(uTime * 2.3 + vSeed * 30.0 + panel * 4.0)) * 1.25;
  // alpha: thicker/veined areas more opaque, trailing membrane translucent
  float alpha = clamp(0.88 + 0.11 * thick - 0.10 * smoothstep(0.25, 0.0, u) + veins * 0.06, 0.7, 0.985);
  float fray = smoothstep(0.93, 1.0, u + (mott - 0.5) * 0.16) * (0.55 + 0.45 * blotch);
  alpha *= 1.0 - fray * 0.32;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, alpha);
}`;

/* ---------- eye ---------- */
const EYE_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const EYE_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uIris;
uniform vec3 uPupil;
uniform float uGlow;
uniform float uTime;
uniform float uFire;
uniform float uSlit;
float ehash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 d = normalize(vDir);
  float z = max(d.z, 0.02);
  vec2 p = vec2(d.x, d.y) / z * 0.46; // tangent-plane style iris coordinates
  // the gaze pole is +Z; points behind hemisphere stay dark sclera
  float r = length(p);
  float ang = atan(p.y, p.x);
  float irisR = 0.62;
  float irisMask = 1.0 - smoothstep(irisR - 0.04, irisR + 0.02, r);
  // radial fibres
  float fib = 0.55 + 0.45 * sin(ang * 36.0 + sin(ang * 7.0 + 1.0) * 2.5 + r * 9.0);
  fib = mix(fib, ehash(vec2(floor(ang * 28.0), floor(r * 22.0))), 0.35);
  float inner = smoothstep(irisR, 0.15, r);
  vec3 irisCol = uIris * (0.42 + 0.75 * fib) * (0.55 + 0.65 * inner);
  irisCol *= mix(vec3(1.0), vec3(1.12, 0.72, 0.4), smoothstep(0.15, 0.55, r)); // warmer outer ring
  // dark limbal ring
  float limb = smoothstep(irisR - 0.16, irisR - 0.02, r) * irisMask;
  irisCol *= 1.0 - 0.62 * limb;
  // slit pupil (vertical)
  float slitW = 0.075 + 0.03 * (1.0 - uSlit);
  float slit = smoothstep(slitW, slitW * 0.35, abs(p.x) * (1.0 + 0.22 * abs(p.y))) * smoothstep(0.5, 0.25, abs(p.y));
  // dark sclera with faint wet warmth
  vec3 sclera = vec3(0.012, 0.006, 0.004) + vec3(0.05, 0.018, 0.008) * smoothstep(1.05, 0.55, r);
  vec3 col = mix(sclera, irisCol, irisMask);
  col = mix(col, uPupil, slit * irisMask);
  // glowing pupil edge / inner ring
  float ring = exp(-pow((r - 0.16) * 14.0, 2.0)) * irisMask;
  col += uIris * ring * 0.22 * uGlow;
  // catchlights (fixed studio highlight)
  vec2 hl = vec2(-0.21, 0.24);
  float spec = smoothstep(0.065, 0.0, length(p - hl));
  float spec2 = smoothstep(0.03, 0.0, length(p - vec2(0.16, -0.17))) * 0.35;
  col += vec3(1.0, 0.95, 0.85) * (spec + spec2) * (0.55 + 0.25 * uGlow);
  // emissive; brighter in dark weather
  col *= uGlow * (1.0 + 0.9 * uFire);
  // glow pulsation
  col *= 0.92 + 0.08 * sin(uTime * 1.7);
  gl_FragColor = vec4(col, 1.0);
}`;

/* ---------- emissive mouth glow ---------- */
const MOUTH_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
uniform float uCharge;
uniform float uTime;
void main(){
  float p = 0.65 + 0.35 * sin(uTime * 17.0 + vUv.x * 22.0 + vUv.y * 15.0);
  vec3 dark = vec3(0.06, 0.008, 0.004);
  vec3 hot = vec3(3.6, 1.35, 0.32);
  vec3 cold = vec3(0.22, 0.035, 0.015);
  vec3 c = mix(cold, hot, clamp(uCharge * (0.7 + 0.3 * p), 0.0, 1.0));
  c *= 0.55 + 0.45 * uCharge + 0.35 * p * uCharge;
  gl_FragColor = vec4(c, 1.0);
}`;

/* ================================================================== */
/*  Body profile & rest spine                                          */
/* ================================================================== */
const J = 41;
const REST_Z = new Float32Array(J);
{
  for (let j = 0; j <= 5; j++) REST_Z[j] = -11.0 + (j * 5.6) / 5;           // neck (front → base)
  for (let j = 5; j <= 14; j++) REST_Z[j] = -5.4 + ((j - 5) * 13.2) / 9;     // torso
  for (let j = 14; j < J; j++) REST_Z[j] = 7.8 + ((j - 14) * 56.2) / 26;     // tail
}
const BODY_KEYS = [
  { z: -11.0, rx: 1.04, ry: 1.24, cy: 0.12 },
  { z: -8.5, rx: 1.38, ry: 1.54, cy: 0.16 },
  { z: -6.2, rx: 2.12, ry: 2.05, cy: 0.04 },
  { z: -4.2, rx: 2.72, ry: 2.42, cy: -0.03 },
  { z: -1.8, rx: 2.55, ry: 2.48, cy: -0.04 },
  { z: 1.0, rx: 1.96, ry: 2.02, cy: 0.0 },
  { z: 4.0, rx: 1.66, ry: 1.7, cy: 0.04 },
  { z: 7.8, rx: 1.62, ry: 1.55, cy: 0.07 },
];
function bodyProfile(z) {
  if (z <= 7.8) {
    if (z <= BODY_KEYS[0].z) return { ...BODY_KEYS[0] };
    for (let i = 0; i < BODY_KEYS.length - 1; i++) {
      const a = BODY_KEYS[i], b = BODY_KEYS[i + 1];
      if (z <= b.z) {
        const t = smoothstep(a.z, b.z, z);
        return { z, rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), cy: lerp(a.cy, b.cy, t), t: 0 };
      }
    }
  }
  const t = clamp((z - 7.8) / 56.2, 0, 1);
  const f = Math.pow(1 - t, 1.08);
  return { z, rx: 1.62 * f + 0.08, ry: 1.55 * f + 0.07, cy: 0.07, t };
}
function bodySurface(z, phi) {
  const p = bodyProfile(z);
  const ex = 0.93;
  const sx = Math.sin(phi), cz = Math.cos(phi);
  const ss = Math.sign(sx) * Math.pow(Math.abs(sx), ex), cc = Math.sign(cz) * Math.pow(Math.abs(cz), ex);
  const pos = V(p.rx * ss, p.cy + p.ry * cc, z);
  // numeric normal
  const e = 0.01;
  const s2 = Math.sin(phi + e), c2 = Math.cos(phi + e);
  const p2 = V(p.rx * Math.sign(s2) * Math.pow(Math.abs(s2), ex), p.cy + p.ry * Math.sign(c2) * Math.pow(Math.abs(c2), ex), z);
  const dphi = p2.sub(pos);
  const pp = bodyProfile(z + 0.05), pm = bodyProfile(z - 0.05);
  const dz = V((pp.rx - pm.rx) * ss, (pp.cy - pm.cy) + (pp.ry - pm.ry) * cc, 0.1);
  const n = V().crossVectors(dz, dphi).normalize();
  return { p: pos, n };
}
function boneAtZ(z) {
  let j = 0;
  while (j < J - 2 && REST_Z[j + 1] < z) j++;
  const w = clamp((z - REST_Z[j]) / (REST_Z[j + 1] - REST_Z[j]), 0, 1);
  return { j, w };
}

/* ================================================================== */
/*  Skinned instanced helper (scales, spines, belly plates)            */
/* ================================================================== */
class SkinnedInstances {
  constructor(geom, material, items, dynamic = true) {
    this.n = items.length;
    const tint = new Float32Array(this.n), seed = new Float32Array(this.n);
    const restO = new Float32Array(this.n * 3), restAx = new Float32Array(this.n * 9), size = new Float32Array(this.n * 3);
    const js = new Int16Array(this.n), ws = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const s = items[i];
      tint[i] = s.tint; seed[i] = s.seed;
      restO[i * 3] = s.o[0]; restO[i * 3 + 1] = s.o[1]; restO[i * 3 + 2] = s.o[2];
      restAx.set(s.ax, i * 9);
      size[i * 3] = s.size[0]; size[i * 3 + 1] = s.size[1]; size[i * 3 + 2] = s.size[2];
      js[i] = s.j; ws[i] = s.w;
    }
    const g = geom.clone();
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    this.mesh = new THREE.InstancedMesh(g, material, this.n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.restO = restO; this.restAx = restAx; this.size = size; this.js = js; this.ws = ws;
    this._updateMats(new Float32Array(J * 3), new Float32Array(J * 9), true);
  }
  update(pArr, rArr) { this._updateMats(pArr, rArr, false); this.mesh.instanceMatrix.needsUpdate = true; }
  _updateMats(pArr, rArr, rest) {
    const M = this.mesh.instanceMatrix.array;
    const n = this.n, ro = this.restO, ra = this.restAx, sz = this.size, js = this.js, ws = this.ws;
    for (let i = 0; i < n; i++) {
      const j = js[i], w = ws[i], j1 = Math.min(J - 1, j + 1);
      const o3 = i * 3, a9 = i * 9, s3 = i * 3, m16 = i * 16;
      let ox, oy, oz, ax0, ax1, ax2, ay0, ay1, ay2, az0, az1, az2;
      if (rest) {
        ox = ro[o3]; oy = ro[o3 + 1]; oz = ro[o3 + 2];
        ax0 = ra[a9]; ax1 = ra[a9 + 1]; ax2 = ra[a9 + 2];
        ay0 = ra[a9 + 3]; ay1 = ra[a9 + 4]; ay2 = ra[a9 + 5];
        az0 = ra[a9 + 6]; az1 = ra[a9 + 7]; az2 = ra[a9 + 8];
      } else {
        const pj = j * 3, pj1 = j1 * 3;
        const qx = ro[o3] - 0, qy = ro[o3 + 1] - 0, qz = ro[o3 + 2] - REST_Z[j];
        const qBz = ro[o3 + 2] - REST_Z[j1];
        const rj = j * 9, rk = j1 * 9;
        // positions
        const oAx = pArr[pj] + rArr[rj] * qx + rArr[rj + 3] * qy + rArr[rj + 6] * qz;
        const oAy = pArr[pj + 1] + rArr[rj + 1] * qx + rArr[rj + 4] * qy + rArr[rj + 7] * qz;
        const oAz = pArr[pj + 2] + rArr[rj + 2] * qx + rArr[rj + 5] * qy + rArr[rj + 8] * qz;
        const oBx = pArr[pj1] + rArr[rk] * qx + rArr[rk + 3] * qy + rArr[rk + 6] * qBz;
        const oBy = pArr[pj1 + 1] + rArr[rk + 1] * qx + rArr[rk + 4] * qy + rArr[rk + 7] * qBz;
        const oBz = pArr[pj1 + 2] + rArr[rk + 2] * qx + rArr[rk + 5] * qy + rArr[rk + 8] * qBz;
        ox = oAx + (oBx - oAx) * w; oy = oAy + (oBy - oAy) * w; oz = oAz + (oBz - oAz) * w;
        // rotate each rest axis by the two joint rotations and blend
        let bx0, bx1, bx2;
        ax0 = mx3(rArr, rj, ra[a9], ra[a9 + 1], ra[a9 + 2]); ax1 = my3(rArr, rj, ra[a9], ra[a9 + 1], ra[a9 + 2]); ax2 = mz3(rArr, rj, ra[a9], ra[a9 + 1], ra[a9 + 2]);
        bx0 = mx3(rArr, rk, ra[a9], ra[a9 + 1], ra[a9 + 2]); bx1 = my3(rArr, rk, ra[a9], ra[a9 + 1], ra[a9 + 2]); bx2 = mz3(rArr, rk, ra[a9], ra[a9 + 1], ra[a9 + 2]);
        ax0 += (bx0 - ax0) * w; ax1 += (bx1 - ax1) * w; ax2 += (bx2 - ax2) * w;
        ay0 = mx3(rArr, rj, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]); ay1 = my3(rArr, rj, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]); ay2 = mz3(rArr, rj, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]);
        bx0 = mx3(rArr, rk, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]); bx1 = my3(rArr, rk, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]); bx2 = mz3(rArr, rk, ra[a9 + 3], ra[a9 + 4], ra[a9 + 5]);
        ay0 += (bx0 - ay0) * w; ay1 += (bx1 - ay1) * w; ay2 += (bx2 - ay2) * w;
        az0 = mx3(rArr, rj, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]); az1 = my3(rArr, rj, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]); az2 = mz3(rArr, rj, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]);
        bx0 = mx3(rArr, rk, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]); bx1 = my3(rArr, rk, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]); bx2 = mz3(rArr, rk, ra[a9 + 6], ra[a9 + 7], ra[a9 + 8]);
        az0 += (bx0 - az0) * w; az1 += (bx1 - az1) * w; az2 += (bx2 - az2) * w;
        const l1 = 1 / (Math.hypot(ax0, ax1, ax2) || 1), l2 = 1 / (Math.hypot(ay0, ay1, ay2) || 1), l3 = 1 / (Math.hypot(az0, az1, az2) || 1);
        ax0 *= l1; ax1 *= l1; ax2 *= l1; ay0 *= l2; ay1 *= l2; ay2 *= l2; az0 *= l3; az1 *= l3; az2 *= l3;
      }
      // columns: X axis * sx, Y axis * sy, Z axis * sz, origin
      M[m16] = ax0 * sz[s3]; M[m16 + 1] = ax1 * sz[s3]; M[m16 + 2] = ax2 * sz[s3]; M[m16 + 3] = 0;
      M[m16 + 4] = ay0 * sz[s3 + 1]; M[m16 + 5] = ay1 * sz[s3 + 1]; M[m16 + 6] = ay2 * sz[s3 + 1]; M[m16 + 7] = 0;
      M[m16 + 8] = az0 * sz[s3 + 2]; M[m16 + 9] = az1 * sz[s3 + 2]; M[m16 + 10] = az2 * sz[s3 + 2]; M[m16 + 11] = 0;
      M[m16 + 12] = ox; M[m16 + 13] = oy; M[m16 + 14] = oz; M[m16 + 15] = 1;
    }
  }
}
// R is column-major 9 floats per joint: [Xx,Xy,Xz, Yx,Yy,Yz, Zx,Zy,Zz]
function mx3(R, o, vx, vy, vz) { return R[o] * vx + R[o + 3] * vy + R[o + 6] * vz; }
function my3(R, o, vx, vy, vz) { return R[o + 1] * vx + R[o + 4] * vy + R[o + 7] * vz; }
function mz3(R, o, vx, vy, vz) { return R[o + 2] * vx + R[o + 5] * vy + R[o + 8] * vz; }

/* ================================================================== */
/*  Procedural geometries for scales, belly, spines                    */
/* ================================================================== */
function makeScaleGeom() {
  const nx = 5, nz = 6;
  const pos = [], uv = [], idx = [];
  for (let iz = 0; iz < nz; iz++) {
    const t = iz / (nz - 1);
    const w = 0.5 * Math.pow(Math.sin(Math.PI * clamp(0.14 + 0.86 * t, 0.01, 0.99)), 0.62) * (1.0 - 0.15 * smoothstep(0.55, 1.0, t));
    // ensure pointed tip
    const z = -0.5 + t * 1.06;
    for (let ix = 0; ix < nx; ix++) {
      const fx = (ix / (nx - 1) - 0.5) * 2.0;
      const x = fx * w;
      const arch = 0.035 + 0.095 * (1.0 - fx * fx) * (0.55 + 0.45 * Math.sin(Math.PI * clamp(0.12 + 0.8 * t, 0, 1)));
      const keel = 0.065 * Math.exp(-fx * fx * 5.0) * (0.4 + 0.6 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)));
      const edgeDroop = 0.04 * Math.pow(Math.abs(fx), 3.0);
      pos.push(x, arch + keel - edgeDroop, z);
      uv.push(ix / (nx - 1), t);
    }
  }
  for (let iz = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) {
    const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeBellyGeom() {
  const nx = 8, nz = 4;
  const pos = [], uv = [], idx = [];
  for (let iz = 0; iz < nz; iz++) {
    const t = iz / (nz - 1), z = -0.5 + t;
    for (let ix = 0; ix < nx; ix++) {
      const fx = (ix / (nx - 1) - 0.5) * 2.0;
      const x = fx * 0.5 * (1.0 - 0.04 * Math.sin(t * Math.PI));
      const y = 0.03 + 0.075 * Math.cos(fx * Math.PI * 0.5) * (0.75 + 0.25 * Math.sin(t * Math.PI));
      pos.push(x, y, z);
      uv.push(ix / (nx - 1), t);
    }
  }
  for (let iz = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) {
    const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeSpineGeom() {
  const ctrl = [V(0, 0, 0), V(0, 0.42, -0.02), V(0, 0.82, 0.16), V(0, 1.02, 0.52)];
  const pts = [], radii = [];
  for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push(bez(ctrl[0], ctrl[1], ctrl[2], ctrl[3], t)); radii.push(lerp(0.14, 0.006, Math.pow(t, 1.15))); }
  return sweepTube(pts, radii, 7);
}

/* ================================================================== */
/*  Skull / jaw lofting                                                */
/* ================================================================== */
const SKULL_KEYS = [
  { t: 0.00, z: 1.02, cy: 0.20, rx: 1.56, ryT: 1.32, ryB: 1.04 },
  { t: 0.14, z: 0.38, cy: 0.25, rx: 1.98, ryT: 1.62, ryB: 1.12 },
  { t: 0.28, z: -0.38, cy: 0.21, rx: 1.95, ryT: 1.48, ryB: 1.06 },
  { t: 0.42, z: -1.20, cy: 0.05, rx: 1.46, ryT: 1.14, ryB: 0.82 },
  { t: 0.58, z: -2.08, cy: -0.04, rx: 1.08, ryT: 0.88, ryB: 0.60 },
  { t: 0.78, z: -3.02, cy: -0.15, rx: 0.9, ryT: 0.74, ryB: 0.5 },
  { t: 0.93, z: -3.78, cy: -0.24, rx: 0.72, ryT: 0.58, ryB: 0.38 },
  { t: 1.00, z: -4.18, cy: -0.28, rx: 0.17, ryT: 0.17, ryB: 0.1 },
];
function gauss(x) { return Math.exp(-x * x); }
function wrapPi(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function interpKeys(keys, t) {
  if (t <= keys[0].t) return { ...keys[0] };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) { const w = smoothstep(a.t, b.t, t); const o = { t }; for (const k in a) if (typeof a[k] === 'number' && k !== 't') o[k] = lerp(a[k], b[k], w); return o; }
  }
  return { ...keys[keys.length - 1] };
}
function skullSurface(t, phi, sculpt = true) {
  const k = interpKeys(SKULL_KEYS, t);
  const pc = wrapPi(phi), apc = Math.abs(pc);
  const sx = Math.sin(phi), cz = Math.cos(phi);
  const ex = 0.82;
  let x = Math.sign(sx) * Math.pow(Math.abs(sx), ex) * k.rx;
  let y = (cz >= 0 ? k.ryT : k.ryB) * Math.sign(cz) * Math.pow(Math.abs(cz), 0.88);
  let bump = 0;
  if (sculpt) {
    bump += 0.24 * gauss((t - 0.25) / 0.065) * gauss((apc - 1.0) / 0.26);        // brow ridge
    bump -= 0.15 * gauss((t - 0.345) / 0.058) * gauss((apc - 1.24) / 0.17);      // eye socket
    bump += 0.14 * gauss((t - 0.38) / 0.10) * gauss((apc - 1.58) / 0.25);        // cheekbone
    bump += 0.10 * smoothstep(0.33, 0.72, t) * gauss(pc / 0.28);                  // nasal ridge
    bump -= 0.045 * gauss((t - 0.44) / 0.06) * gauss(pc / 0.22);                  // nasal dip
    bump += 0.14 * gauss((t - 0.875) / 0.045) * gauss((apc - 0.62) / 0.16);      // nostril ridge
    bump += 0.06 * smoothstep(0.4, 0.75, t) * gauss((apc - 2.05) / 0.24);         // upper lip
    bump += 0.06 * gauss((t - 0.16) / 0.12) * gauss(pc / 0.35);                   // crown crest base
  }
  x *= 1 + bump; y *= 1 + bump;
  return { pos: V(x, k.cy + y, k.z), phi, t, k };
}
function buildSkullGeom(rings = 34, radial = 26) {
  const pos = [], uv = [], idx = [];
  for (let it = 0; it <= rings; it++) {
    const t = it / rings;
    for (let k = 0; k < radial; k++) {
      const phi = (k / radial) * TAU;
      const s = skullSurface(t, phi, true).pos;
      pos.push(s.x, s.y, s.z); uv.push(k / radial, t);
    }
  }
  for (let it = 0; it < rings; it++) for (let k = 0; k < radial; k++) {
    const a = it * radial + k, b = it * radial + (k + 1) % radial, c = (it + 1) * radial + k, d = (it + 1) * radial + (k + 1) % radial;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const JAW_KEYS = [
  { t: 0.00, z: 0.12, cy: -0.20, rx: 1.32, ryT: 0.30, ryB: 0.40 },
  { t: 0.20, z: -0.72, cy: -0.22, rx: 1.43, ryT: 0.27, ryB: 0.39 },
  { t: 0.45, z: -1.78, cy: -0.25, rx: 1.06, ryT: 0.22, ryB: 0.33 },
  { t: 0.70, z: -2.86, cy: -0.25, rx: 0.78, ryT: 0.19, ryB: 0.28 },
  { t: 0.90, z: -3.78, cy: -0.23, rx: 0.52, ryT: 0.15, ryB: 0.22 },
  { t: 1.00, z: -4.22, cy: -0.20, rx: 0.13, ryT: 0.07, ryB: 0.10 },
];
function jawSurface(t, phi) {
  const k = interpKeys(JAW_KEYS, t);
  const sx = Math.sin(phi), cz = Math.cos(phi);
  const ex = 0.86;
  let x = Math.sign(sx) * Math.pow(Math.abs(sx), ex) * k.rx;
  let y = (cz >= 0 ? k.ryT : k.ryB) * Math.sign(cz) * Math.pow(Math.abs(cz), 0.9);
  const apc = Math.abs(wrapPi(phi));
  // chin & jawline ridge
  const bump = 0.06 * gauss((t - 0.55) / 0.25) * gauss((apc - 0.1) / 0.4) + 0.05 * gauss((t - 0.3) / 0.18) * gauss((apc - 1.5) / 0.25);
  x *= 1 + bump; y *= 1 + bump;
  return { pos: V(x, k.cy + y, k.z), k };
}
function buildJawGeom(rings = 26, radial = 22) {
  const pos = [], uv = [], idx = [];
  for (let it = 0; it <= rings; it++) {
    const t = it / rings;
    for (let k = 0; k < radial; k++) {
      const phi = (k / radial) * TAU;
      const s = jawSurface(t, phi).pos;
      pos.push(s.x, s.y, s.z); uv.push(k / radial, t);
    }
  }
  for (let it = 0; it < rings; it++) for (let k = 0; k < radial; k++) {
    const a = it * radial + k, b = it * radial + (k + 1) % radial, c = (it + 1) * radial + k, d = (it + 1) * radial + (k + 1) % radial;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ================================================================== */
/*  Dragon                                                             */
/* ================================================================== */
let SHARED_GEOS = null;
function sharedGeos() {
  if (SHARED_GEOS) return SHARED_GEOS;
  SHARED_GEOS = {
    scale: makeScaleGeom(),
    belly: makeBellyGeom(),
    spine: makeSpineGeom(),
    skull: buildSkullGeom(44, 32),
    jaw: buildJawGeom(28, 24),
  };
  return SHARED_GEOS;
}

export class Dragon {
  constructor({ lod = 0, palette = 'ember', scale = 1, seed = 1, name = 'dragon' } = {}) {
    this.lod = lod; this.name = name; this.rng = rng(seed * 7919 + 13);
    this.pal = PALETTES[palette] || PALETTES.ember;
    this.root = new THREE.Group(); this.root.name = name;
    this.root.scale.setScalar(scale);
    this.G = sharedGeos();
    this.uni = this._makeUniforms();

    // animation state
    this.phase = 0.08; this.wingBlend = 1; this.phaseSpeed = 0.9;
    this.jawOpen = 0; this.jawTarget = 0; this.fireCharge = 0; this.fireChargeTarget = 0;
    this.lookYaw = 0; this.lookPitch = 0; this.blinkT = 2 + this.rng() * 4; this.blink = 0;
    this.wingParams = null; this.time = 0;
    this.eyeGlowBoost = 0;

    // spine arrays
    this.p = new Float32Array(J * 3); this.R = new Float32Array(J * 9);
    this.restP = new Float32Array(J * 3); this.restR = new Float32Array(J * 9);
    for (let j = 0; j < J; j++) {
      this.restP[j * 3] = 0; this.restP[j * 3 + 1] = 0; this.restP[j * 3 + 2] = REST_Z[j];
      this.restR.set([1, 0, 0, 0, 1, 0, 0, 0, 1], j * 9);
    }

    this._buildBody();
    this._buildScales();
    this._buildSpinesAndBelly();
    this._buildHead();
    this._buildLegs();
    this._buildWings();

    // initial rest pose + wing update so geometry is valid before first frame
    this._animateSpine(0, {});
    this._applySkin();
    this._updateHead(0.016, {});
    this._updateWings(0.016, { flapping: 1, bank: 0, dive: 0, speedNorm: 1 }, true);
    this.root.updateMatrixWorld(true);
    this.mouthPos = V(); this.mouthDir = V(0, 0, -1);
  }

  _makeUniforms() {
    const p = this.pal;
    return attachU({
      uColDark: { value: new THREE.Color(...p.scaleDark) },
      uColMid: { value: new THREE.Color(...p.scaleMid) },
      uColAccent: { value: new THREE.Color(...p.scaleAccent) },
      uIridA: { value: new THREE.Color(...p.iridA) }, uIridB: { value: new THREE.Color(...p.iridB) },
      uIrid: { value: p.irid }, uScaleRough: { value: p.scaleRough },
      uBioColor: { value: new THREE.Color(...p.bio) },
      uNightLocal: { value: 0 },
      uSkinBase: { value: new THREE.Color(...p.skinBase) },
      uSkinMid: { value: new THREE.Color(...p.skinMid) },
      uHornBase: { value: new THREE.Color(...p.hornBase) },
      uHornTip: { value: new THREE.Color(...p.hornTip) },
      uToothColor: { value: new THREE.Color(...p.tooth) },
      uHornKind: { value: 0 },
      uBelly: { value: 0 },
      uBellyDark: { value: new THREE.Color(...p.bellyDark) },
      uBellyMid: { value: new THREE.Color(...p.bellyMid) },
      uBellyAccent: { value: new THREE.Color(...p.bellyAccent) },
      uMemThin: { value: new THREE.Color(...p.memThin) },
      uMemThick: { value: new THREE.Color(...p.memThick) },
      uMemVein: { value: new THREE.Color(...p.memVein) },
      uMemTrans: { value: new THREE.Color(...p.memTrans) },
      uMemTrans2: { value: new THREE.Color(...p.memTrans2) },
      uMemIrid: { value: p.memIrid },
      uEyeIris: { value: new THREE.Color(...p.eye) },
      uEyePupil: { value: new THREE.Color(0.002, 0.001, 0.0) },
      uEyeGlow: { value: 1.0 },
      uEyeFire: { value: 0 },
      uMouthCharge: { value: 0 },
      uWingSeed: { value: 0.37 + this.rng() * 0.5 },
    });
  }

  /* ------------------------- body ---------------------------------- */
  _buildBody() {
    const rings = 2 * (J - 1) + 1, segs = 22;
    this.bodyRings = rings; this.bodySegs = segs;
    const restPos = new Float32Array(rings * segs * 3), restNrm = new Float32Array(rings * segs * 3);
    const bindJ = new Int16Array(rings), bindW = new Float32Array(rings);
    const uv = new Float32Array(rings * segs * 2), idx = [];
    for (let r = 0; r < rings; r++) {
      // r maps to fractional joint idx = r/2
      const jf = r / 2, j = Math.min(J - 2, Math.floor(jf)), w = jf - j;
      const z = lerp(REST_Z[j], REST_Z[j + 1], w);
      bindJ[r] = j; bindW[r] = w;
      for (let k = 0; k < segs; k++) {
        const phi = (k / segs) * TAU;
        const s = bodySurface(z, phi);
        const o = (r * segs + k) * 3;
        restPos[o] = s.p.x; restPos[o + 1] = s.p.y; restPos[o + 2] = s.p.z;
        restNrm[o] = s.n.x; restNrm[o + 1] = s.n.y; restNrm[o + 2] = s.n.z;
        uv[(r * segs + k) * 2] = k / segs; uv[(r * segs + k) * 2 + 1] = z * 0.36;
      }
    }
    for (let r = 0; r < rings - 1; r++) for (let k = 0; k < segs; k++) {
      const a = r * segs + k, b = r * segs + (k + 1) % segs, c = (r + 1) * segs + k, d = (r + 1) * segs + (k + 1) % segs;
      idx.push(a, c, b, b, c, d);
    }
    this.bodyRest = { restPos, restNrm, bindJ, bindW };
    const g = new THREE.BufferGeometry();
    this.bodyPosAttr = new THREE.BufferAttribute(new Float32Array(rings * segs * 3), 3); this.bodyPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyNrmAttr = new THREE.BufferAttribute(new Float32Array(rings * segs * 3), 3); this.bodyNrmAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.bodyPosAttr); g.setAttribute('normal', this.bodyNrmAttr);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uni, uSkinBase: this.uni.uSkinBase, uSkinMid: this.uni.uSkinMid },
      vertexShader: WORLD_VERT, fragmentShader: SKIN_FRAG,
    });
    this.bodyMat = mat;
    this.bodyMesh = new THREE.Mesh(g, mat);
    this.bodyMesh.frustumCulled = false; this.bodyMesh.layers.enable(2);
    this.root.add(this.bodyMesh);
  }
  _applySkin() {
    const { restPos, restNrm, bindJ, bindW } = this.bodyRest || {};
    if (!restPos) return;
    const rings = this.bodyRings, segs = this.bodySegs;
    const pa = this.bodyPosAttr.array, na = this.bodyNrmAttr.array;
    const p = this.p, R = this.R;
    for (let r = 0; r < rings; r++) {
      const j = bindJ[r], w = bindW[r], j1 = Math.min(J - 1, j + 1);
      const z0 = REST_Z[j], z1 = REST_Z[j1];
      const pj = j * 3, pk = j1 * 3, rj = j * 9, rk = j1 * 9;
      for (let k = 0; k < segs; k++) {
        const o = (r * segs + k) * 3;
        const qx = restPos[o], qy = restPos[o + 1];
        const qz0 = restPos[o + 2] - z0, qz1 = restPos[o + 2] - z1;
        for (let c = 0; c < 3; c++) {
          const a = p[pj + c] + R[rj + c] * qx + R[rj + 3 + c] * qy + R[rj + 6 + c] * qz0;
          const b = p[pk + c] + R[rk + c] * qx + R[rk + 3 + c] * qy + R[rk + 6 + c] * qz1;
          pa[o + c] = a + (b - a) * w;
        }
        // normal
        const nx = restNrm[o], ny = restNrm[o + 1], nz = restNrm[o + 2];
        for (let c = 0; c < 3; c++) {
          const a = R[rj + c] * nx + R[rj + 3 + c] * ny + R[rj + 6 + c] * nz;
          const b = R[rk + c] * nx + R[rk + 3 + c] * ny + R[rk + 6 + c] * nz;
          na[o + c] = a + (b - a) * w;
        }
        const l = 1 / (Math.hypot(na[o], na[o + 1], na[o + 2]) || 1);
        na[o] *= l; na[o + 1] *= l; na[o + 2] *= l;
      }
    }
    this.bodyPosAttr.needsUpdate = true; this.bodyNrmAttr.needsUpdate = true;
  }

  /* ------------------------- scales -------------------------------- */
  _buildScales() {
    const lod = this.lod;
    const items = [];
    const phiMax = 2.36, rnd = this.rng;
    let row = 0, z = -10.55;
    const zStepMul = lod === 0 ? 1.0 : 1.72;
    while (z < 63.6) {
      const prof = bodyProfile(z);
      const avgR = (prof.rx + prof.ry) * 0.5;
      const step = (z < 8.0 ? 0.27 : clamp(0.31 * Math.pow(avgR / 1.62, 0.42), 0.185, 0.31)) * zStepMul;
      const arc = 2 * phiMax * avgR;
      const targetW = 0.36 + 0.105 * Math.min(avgR, 2.35);
      let cols = Math.max(4, Math.round(arc / targetW));
      if (lod > 0) cols = Math.max(3, Math.round(cols * 0.62));
      for (let c = 0; c < cols; c++) {
        const off = (c + 0.5 + (row % 2 ? 0.5 : 0) + (rnd() - 0.5) * 0.22) / cols * (2 * phiMax);
        const phi = -phiMax + off;
        if (phi > phiMax + 0.06) continue;
        const zz = z + (rnd() - 0.5) * step * 0.35;
        const s = bodySurface(zz, phi);
        const N = s.n;
        const xA = V().crossVectors(N, Z_AXIS).normalize();
        const zA = V().crossVectors(xA, N).normalize();
        // scale sizing
        const colSpacing = (2 * phiMax * avgR) / cols;
        const sx = colSpacing * (1.34 + 0.12 * rnd());
        const sz = Math.max(step, 0.13) * (2.25 + 0.25 * rnd());
        const sy = clamp(0.6 + 0.26 * avgR, 0.66, 1.26) * (0.9 + 0.16 * rnd());
        const lift = 0.024 + 0.015 * avgR;
        const o = [s.p.x + N.x * lift, s.p.y + N.y * lift, s.p.z + N.z * lift];
        const band = Math.abs(phi) / phiMax;
        let tint = clamp(0.22 + 0.16 * rnd() + 0.24 * Math.pow(band, 1.25) + 0.11 * Math.cos(zz * 0.31 + phi * 1.6) + 0.08 * (1 - Math.cos(phi)), 0.0, 0.92);
        // dorsal midline slightly darker/more saturated
        if (Math.abs(phi) < 0.35) tint *= 0.86;
        const { j, w } = boneAtZ(zz);
        items.push({ o, ax: [xA.x, xA.y, xA.z, N.x, N.y, N.z, zA.x, zA.y, zA.z], size: [sx, sy, sz], j, w, tint, seed: rnd() });
      }
      z += step; row++;
    }
    this.scaleCount = items.length;
    this.scales = new SkinnedInstances(this.G.scale, this._scaleMat(false), items);
    this.scales.mesh.layers.set(0);
    this.root.add(this.scales.mesh);
  }
  _scaleMat(belly) {
    const u = { ...this.uni };
    if (belly) {
      u.uColDark = { value: new THREE.Color(...this.pal.bellyDark) };
      u.uColMid = { value: new THREE.Color(...this.pal.bellyMid) };
      u.uColAccent = { value: new THREE.Color(...this.pal.bellyAccent) };
      u.uIrid = { value: 0.5 }; u.uScaleRough = { value: 0.26 }; u.uBelly = { value: 1 };
    } else u.uBelly = { value: 0 };
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: SCALE_VERT, fragmentShader: SCALE_FRAG });
  }

  _buildSpinesAndBelly() {
    const rnd = this.rng, lod = this.lod;
    // ---- dorsal spines ----
    const spines = [];
    const addSpine = (z, phi, length, width, tint = 0.5) => {
      const s = bodySurface(z, phi);
      const N = s.n;
      const yA = N.clone();
      const zA = V().crossVectors(X_AXIS, yA).normalize();
      if (zA.z < 0) zA.negate();
      const xA = V().crossVectors(yA, zA).normalize();
      const o = [s.p.x + N.x * 0.05, s.p.y + N.y * 0.05, s.p.z + N.z * 0.05];
      const { j, w } = boneAtZ(z);
      spines.push({ o, ax: [xA.x, xA.y, xA.z, yA.x, yA.y, yA.z, zA.x, zA.y, zA.z], size: [width, length, length], j, w, tint, seed: rnd() });
    };
    let sz = -9.6, k = 0;
    const stepS = lod === 0 ? 2.15 : 3.2;
    while (sz < 58.5) {
      const p = bodyProfile(sz);
      const avgR = (p.rx + p.ry) * 0.5;
      let len = 0.75 + 0.35 * smoothstep(-11, -4, sz) + 0.55 * smoothstep(-6, -3.5, sz);
      len *= lerp(1.0, 0.38, smoothstep(6, 55, sz));
      if (sz > 6) len *= 0.72 + 0.55 * (avgR / 1.74);
      len *= 0.9 + 0.2 * rnd();
      const width = clamp(0.42 + 0.18 * avgR, 0.34, 0.86) * (0.9 + 0.2 * rnd());
      addSpine(sz, 0, len, width, 0.35 + 0.3 * rnd());
      sz += stepS; k++;
    }
    // tail blade fan
    const tailFan = [
      { z: 60.1, phi: 0.0, len: 2.2, w: 0.8, rot: 0.0 },
      { z: 61.6, phi: 0.0, len: 2.7, w: 0.9, rot: 0.0 },
      { z: 62.7, phi: 0.0, len: 3.0, w: 0.8, rot: 0.0 },
      { z: 61.8, phi: 0.55, len: 1.8, w: 0.6, rot: 0.5 },
      { z: 61.8, phi: -0.55, len: 1.8, w: 0.6, rot: -0.5 },
    ];
    for (const f of tailFan) {
      const s = bodySurface(f.z, f.phi); const N = s.n, yA = N.clone();
      const zA = V().crossVectors(X_AXIS, yA).normalize(); if (zA.z < 0) zA.negate();
      const xA = V().crossVectors(yA, zA).normalize();
      // splay outward around local Z
      const c = Math.cos(f.rot * 1.1), sn = Math.sin(f.rot * 1.1);
      const x2 = V().addScaledVector(xA, c).addScaledVector(yA, -sn).normalize();
      const y2 = V().addScaledVector(yA, c).addScaledVector(xA, sn).normalize();
      const { j, w } = boneAtZ(f.z);
      spines.push({ o: [s.p.x, s.p.y, s.p.z], ax: [x2.x, x2.y, x2.z, y2.x, y2.y, y2.z, zA.x, zA.y, zA.z], size: [f.w, f.len, f.len], j, w, tint: 0.55, seed: rnd() });
    }
    this.spineCount = spines.length;
    const spineU = this._scaleMat(false);
    spineU.uniforms.uIrid = { value: 0.22 };
    spineU.uniforms.uScaleRough = { value: 0.3 };
    spineU.uniforms.uColDark = { value: new THREE.Color(...this.pal.hornBase) };
    spineU.uniforms.uColMid = { value: new THREE.Color(this.pal.hornBase[0] + this.pal.hornTip[0] * 0.22, this.pal.hornBase[1] + this.pal.hornTip[1] * 0.22, this.pal.hornBase[2] + this.pal.hornTip[2] * 0.22) };
    spineU.uniforms.uColAccent = { value: new THREE.Color(this.pal.hornTip[0] * 0.55, this.pal.hornTip[1] * 0.55, this.pal.hornTip[2] * 0.55) };
    this.spines = new SkinnedInstances(this.G.spine, spineU, spines);
    this.spines.mesh.layers.set(0);
    this.root.add(this.spines.mesh);

    // ---- belly scutes ----
    const belly = [];
    let bz = -10.2, bi = 0;
    const stepB = lod === 0 ? 0.86 : 1.4;
    while (bz < 58.5) {
      const p = bodyProfile(bz);
      const avgR = (p.rx + p.ry) * 0.5;
      const s = bodySurface(bz, Math.PI);
      const N = s.n;
      const yA = N.clone(); // points downward
      const zA = Z_AXIS.clone();
      const xA = V().crossVectors(yA, zA).normalize(); // (-Y)xZ = -X
      const width = p.rx * (1.28 + 0.12 * Math.sin(bz * 0.7));
      const o = [s.p.x + N.x * 0.055, s.p.y + N.y * 0.055, s.p.z + N.z * 0.055];
      const { j, w } = boneAtZ(bz);
      const sy = clamp(0.95 + 0.3 * avgR, 0.9, 1.7);
      belly.push({ o, ax: [xA.x, xA.y, xA.z, yA.x, yA.y, yA.z, zA.x, zA.y, zA.z], size: [width, sy, Math.max(stepB * 1.48, 0.4)], j, w, tint: clamp(0.46 + 0.28 * rnd() + 0.15 * Math.cos(bz * 0.5), 0, 1), seed: rnd() });
      bz += stepB * (bz < 8 ? 1.0 : clamp(0.8 + avgR * 0.22, 0.8, 1.25));
      bi++;
    }
    this.bellyCount = belly.length;
    this.belly = new SkinnedInstances(this.G.belly, this._scaleMat(true), belly);
    this.belly.mesh.layers.set(0);
    this.root.add(this.belly.mesh);
  }

  /* ------------------------- head ---------------------------------- */
  _buildHead() {
    const p = this.pal;
    const hg = new THREE.Group(); this.head = hg; this.root.add(hg);
    this.headRest = { pos: V(0, 0.22, -10.95) };
    // skull
    const skullMat = this._skinLikeMat();
    const skull = new THREE.Mesh(this.G.skull, skullMat);
    skull.frustumCulled = false; skull.layers.enable(2);
    hg.add(skull); this.skull = skull;
    // jaw group
    const jaw = new THREE.Group(); this.jawPivot = V(0, -0.42, 0.26); jaw.position.copy(this.jawPivot); this.jaw = jaw; hg.add(jaw);
    const jawMesh = new THREE.Mesh(this.G.jaw, skullMat);
    jawMesh.frustumCulled = false; jawMesh.layers.enable(2); jaw.add(jawMesh);

    // ---- horns ----
    const hornParts = [], toothPartsUpper = [], toothPartsLower = [], jawHornParts = [];
    const hornColor = [1, 1, 1];
    const addHorn = (s, ctrl, r0, r1, segs = 18, sides = 9, power = 1.25) => {
      const pts = s > 0 ? ctrl : ctrl.map(v => V(-v.x, v.y, v.z));
      const geo = hornGeo(pts, r0, r1, segs, sides, power, s * 0.5 + 0.3);
      hornParts.push({ geo, color: hornColor });
    };
    for (const s of [1, -1]) {
      // main swept-back crown horns
      addHorn(s, [V(0.98, 1.06, 0.12), V(1.82, 2.25, 0.8), V(2.22, 3.35, 2.9), V(1.62, 3.92, 6.1)], 0.52, 0.02, 28, 12, 1.1);
      // secondary horns
      addHorn(s, [V(1.62, 0.42, 0.55), V(2.3, 0.92, 1.62), V(2.74, 1.08, 3.0), V(2.46, 0.96, 4.45)], 0.31, 0.014, 18, 9, 1.2);
      // brow horns (crown spikes over eye)
      addHorn(s, [V(1.26, 0.98, -0.92), V(1.55, 1.56, -1.18), V(1.72, 2.04, -0.9), V(1.6, 2.28, -0.42)], 0.17, 0.012, 12, 8, 1.15);
      // small mid-crown spike
      addHorn(s, [V(0.42, 1.42, 0.35), V(0.62, 2.12, 0.95), V(0.7, 2.7, 1.9), V(0.55, 2.95, 3.0)], 0.16, 0.01, 12, 8, 1.2);
      // cheek spikes
      addHorn(s, [V(1.62, -0.04, 0.18), V(2.0, 0.06, 0.82), V(2.28, 0.02, 1.38), V(2.42, -0.08, 1.9)], 0.18, 0.01, 11, 8, 1.2);
      addHorn(s, [V(1.66, -0.36, 0.60), V(2.0, -0.35, 1.15), V(2.22, -0.46, 1.65), V(2.3, -0.62, 2.1)], 0.15, 0.01, 10, 8, 1.2);
      addHorn(s, [V(1.46, -0.7, 0.95), V(1.73, -0.8, 1.4), V(1.88, -0.96, 1.82), V(1.88, -1.14, 2.16)], 0.12, 0.009, 9, 7, 1.2);
      // jaw corner spikes / barbels (jaw-local)
      const jc = [V(1.12, -0.32, -0.75), V(1.35, -0.55, -1.25), V(1.5, -0.86, -1.85), V(1.45, -1.24, -2.3)];
      jawHornParts.push({ geo: hornGeo(s > 0 ? jc : jc.map(v => V(-v.x, v.y, v.z)), 0.16, 0.01, 12, 8, 1.2), color: [1, 1, 1] });
      // long whisker barbels from upper lip
      const wc = [V(0.85, -0.32, -2.55), V(1.35, -0.5, -2.9), V(1.95, -0.85, -2.1), V(2.05, -1.42, -0.65)];
      hornParts.push({ geo: hornGeo(s > 0 ? wc : wc.map(v => V(-v.x, v.y, v.z)), 0.075, 0.006, 16, 7, 1.05), color: [0.7, 0.7, 0.7] });
    }
    // central crest spike
    addHorn(1, [V(0, 1.22, -0.55), V(0, 1.85, -0.35), V(0, 2.35, 0.2), V(0, 2.55, 1.05)], 0.22, 0.012, 14, 9, 1.15);
    // chin spikes (jaw local)
    for (const [x, len, off] of [[-0.55, 1.25, 0], [0.55, 1.25, 0], [0, 1.55, 0.15], [-0.25, 0.95, 0.28], [0.25, 0.95, 0.28]]) {
      const c = [V(x, -0.52, -2.55 + off), V(x * 1.15, -0.82, -2.45 + off), V(x * 1.25, -1.05, -2.05 + off), V(x * 1.15, -0.94 - len * 0.32, -1.35 + off)];
      jawHornParts.push({ geo: hornGeo(c, 0.13, 0.008, 10, 7, 1.25), color: [1, 1, 1] });
    }
    const browParts = [];
    for (const s of [1, -1]) {
      const c = [V(1.1, 0.82, -1.42), V(1.5, 1.1, -0.78), V(1.78, 1.12, -0.12), V(1.62, 1.26, 0.42)];
      const pts = s > 0 ? c : c.map(v => V(-v.x, v.y, v.z));
      browParts.push({ geo: sweepTube(pts, [0.13, 0.22, 0.2, 0.08], 8), color: [1, 1, 1] });
    }
    const hornMat = new THREE.ShaderMaterial({ uniforms: { ...this.uni, uHornKind: { value: 0 } }, vertexShader: WORLD_VERT, fragmentShader: HORN_FRAG });
    const hornGeoM = mergeParts(hornParts);
    const horns = new THREE.Mesh(hornGeoM, hornMat); horns.frustumCulled = false; horns.layers.enable(2); hg.add(horns); this.horns = horns;
    const browM = mergeParts(browParts);
    const brows = new THREE.Mesh(browM, hornMat); brows.frustumCulled = false; brows.layers.enable(2); hg.add(brows);
    const jawHornM = mergeParts(jawHornParts);
    const jawHorns = new THREE.Mesh(jawHornM, hornMat); jawHorns.frustumCulled = false; jawHorns.layers.enable(2); jaw.add(jawHorns);

    // ---- teeth ----
    const addTooth = (parts, base, len, rad, dir) => {
      const tip = base.clone().addScaledVector(dir, len);
      const mid = base.clone().lerp(tip, 0.55).add(V(0, 0, 0.05 * len));
      const pts = [];
      for (let i = 0; i <= 7; i++) { const t = i / 7; const u = 1 - t; pts.push(V(u * u * base.x + 2 * u * t * mid.x + t * t * tip.x, u * u * base.y + 2 * u * t * mid.y + t * t * tip.y, u * u * base.z + 2 * u * t * mid.z + t * t * tip.z)); }
      const radii = pts.map((_, i) => lerp(rad, 0.008, Math.pow(i / 7, 0.85)));
      parts.push({ geo: sweepTube(pts, radii, 7), color: [1, 1, 1] });
    };
    const toothColor = [1, 1, 1];
    for (const s of [1, -1]) {
      // upper teeth
      const upperTs = [0.43, 0.5, 0.57, 0.64, 0.71, 0.775, 0.84, 0.9, 0.95];
      upperTs.forEach((t, i) => {
        const phi = s * (2.08 - 0.12 * smoothstep(0.4, 0.95, t));
        const sp = skullSurface(t, phi, false).pos;
        let len = [0.3, 0.56, 0.27, 0.23, 0.29, 0.44, 0.22, 0.2, 0.17][i] || 0.24;
        if (this.lod > 0) len *= 0.85;
        const base = V(sp.x * 0.93, sp.y - 0.04, sp.z - 0.03);
        const dir = V(s * 0.10, -1.0, 0.18).normalize();
        const g = [];
        addTooth(toothPartsUpper, base, len, 0.075 + len * 0.065, dir);
      });
      // lower teeth
      const lowerTs = [0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.91];
      lowerTs.forEach((t, i) => {
        const k = interpKeys(JAW_KEYS, t);
        const phi = s * 1.92;
        const sp = jawSurface(t, phi).pos;
        let len = [0.22, 0.36, 0.21, 0.18, 0.2, 0.26, 0.17, 0.15][i] || 0.2;
        const base = V(sp.x * 0.9, sp.y + 0.03, sp.z + 0.02);
        const dir = V(s * 0.12, 1.0, 0.14).normalize();
        addTooth(toothPartsLower, base, len, 0.068 + len * 0.065, dir);
      });
    }
    const toothMat = new THREE.ShaderMaterial({ uniforms: { ...this.uni, uHornKind: { value: 1 } }, vertexShader: WORLD_VERT, fragmentShader: HORN_FRAG });
    const upperTeeth = new THREE.Mesh(mergeParts(toothPartsUpper), toothMat); upperTeeth.frustumCulled = false; upperTeeth.layers.enable(2); hg.add(upperTeeth);
    const lowerTeeth = new THREE.Mesh(mergeParts(toothPartsLower), toothMat); lowerTeeth.frustumCulled = false; lowerTeeth.layers.enable(2); jaw.add(lowerTeeth);

    // ---- nostrils (dark recesses) ----
    const nostrilMat = new THREE.MeshBasicMaterial({ color: 0x030202 });
    for (const s of [1, -1]) {
      const sp = skullSurface(0.875, s * 0.62, true).pos;
      const n = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), nostrilMat);
      n.position.copy(sp); n.position.x *= 1.02; n.scale.set(0.6, 1.25, 0.75); n.rotation.z = s * 0.4; hg.add(n);
    }

    // ---- eyes ----
    this.eyes = [];
    const eyeGeo = new THREE.SphereGeometry(0.34, 36, 24); eyeGeo.rotateX(Math.PI / 2);
    for (const s of [1, -1]) {
      const em = new THREE.ShaderMaterial({
        uniforms: { uIris: this.uni.uEyeIris, uPupil: this.uni.uEyePupil, uGlow: this.uni.uEyeGlow, uTime: U.uTime, uFire: this.uni.uEyeFire, uSlit: { value: 1 } },
        vertexShader: EYE_VERT, fragmentShader: EYE_FRAG,
      });
      const eye = new THREE.Mesh(eyeGeo, em);
      eye.position.set(s * 1.5, 0.42, -0.78);
      const gaze = V(s * 0.72, 0.06, -0.69).normalize();
      eye.quaternion.setFromUnitVectors(Z_AXIS, gaze);
      eye.scale.set(1, 0.94, 1);
      eye.frustumCulled = false;
      hg.add(eye); this.eyes.push(eye);
    }

    // ---- mouth glow ----
    const mouthMat = new THREE.ShaderMaterial({
      uniforms: { uCharge: this.uni.uMouthCharge, uTime: U.uTime },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uCharge; uniform float uTime; void main(){ float p=0.6+0.4*sin(uTime*19.0+vUv.x*22.0+vUv.y*15.0); vec3 c=mix(vec3(0.03,0.004,0.002), vec3(3.8,1.4,0.3), clamp(uCharge*(0.7+0.3*p),0.0,1.0)); c*=0.45+0.55*uCharge+0.4*p*uCharge; gl_FragColor=vec4(c,1.0); }`,
    });
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mouthMat);
    mouth.position.set(0, -0.72, -1.85); mouth.scale.set(0.78, 0.26, 1.55); hg.add(mouth); this.mouthGlow = mouth;

    // ---- head & jaw scale plates (static instancing under the head) ----
    this.headScaleMat = this._scaleMat(false);
    const hItems = [];
    const rnd = this.rng;
    const rowsH = this.lod === 0 ? 23 : 12;
    for (let ir = 0; ir < rowsH; ir++) {
      const t = lerp(0.035, 0.965, (ir + 0.5) / rowsH);
      const k = interpKeys(SKULL_KEYS, t);
      const avgR = (k.rx + k.ryT) * 0.5;
      const arc = 4.8 * avgR;
      let cols = Math.max(7, Math.round(arc / (0.40 + 0.04 * avgR)));
      if (this.lod > 0) cols = Math.max(5, Math.round(cols * 0.6));
      const phiSpan = 2.32;
      for (let c = 0; c < cols; c++) {
        const phi = -phiSpan + ((c + 0.5 + (ir % 2 ? 0.5 : 0) + (rnd() - 0.5) * 0.2) / cols) * 2 * phiSpan;
        if (phi > phiSpan + 0.05) continue;
        const aphi = Math.abs(phi), at = t;
        if (at > 0.285 && at < 0.405 && aphi > 1.0 && aphi < 1.46) continue; // eye socket
        if (at > 0.82 && at < 0.925 && aphi > 0.4 && aphi < 0.82) continue; // nostril
        if (at > 0.5 && aphi > 1.92) continue; // lip / gum line
        if (at < 0.08 && aphi < 0.5) continue; // between horns
        const s0 = skullSurface(at, phi, true).pos;
        const st = skullSurface(Math.min(1, at + 0.015), phi, true).pos;
        const sp = skullSurface(at, phi + 0.02, true).pos;
        const dphi = _v1.copy(sp).sub(s0), dt = _v2.copy(st).sub(s0);
        const N = _v3.crossVectors(dphi, dt).normalize().clone();
        const outw = V(s0.x, s0.y - k.cy, 0);
        if (N.dot(outw) < 0) N.negate();
        // tip points rearward (+Z)
        let zA = _v1.set(0, 0.15, 1.0); zA.addScaledVector(N, -zA.dot(N));
        if (zA.lengthSq() < 0.01) continue;
        zA.normalize();
        const xA = _v2.crossVectors(N, zA).normalize();
        const xAc = xA.clone(), zAc = zA.clone();
        const colSpacing = (2 * phiSpan * avgR) / cols;
        const rowStep = 5.5 / rowsH;
        const sx = colSpacing * (1.34 + 0.12 * rnd());
        const sz = rowStep * (2.05 + 0.25 * rnd());
        const sy = clamp(0.65 + 0.27 * avgR, 0.66, 1.25) * (0.9 + 0.18 * rnd());
        const lift = 0.024 + 0.015 * avgR;
        const o = [s0.x + N.x * lift, s0.y + N.y * lift, s0.z + N.z * lift];
        let tint = clamp(0.22 + 0.16 * rnd() + 0.22 * Math.abs(Math.sin(phi)) + 0.14 * smoothstep(0.2, 0.85, at) + 0.08 * Math.abs(Math.cos(phi)), 0, 0.9);
        hItems.push({ o, ax: [xAc.x, xAc.y, xAc.z, N.x, N.y, N.z, zAc.x, zAc.y, zAc.z], size: [sx, sy, sz], tint, seed: rnd() });
      }
    }
    this.headScaleCount = hItems.length;
    this._makeStaticScales(hItems, this.headScaleMat, hg);

    // jaw plates
    const jItems = [];
    const rowsJ = this.lod === 0 ? 9 : 5;
    for (let ir = 0; ir < rowsJ; ir++) {
      const t = lerp(0.12, 0.9, (ir + 0.5) / rowsJ);
      const k = interpKeys(JAW_KEYS, t);
      const avgR = (k.rx + k.ryB) * 0.5;
      const cols = this.lod === 0 ? 5 : 3;
      for (const sgn of [1, -1]) for (let c = 0; c < cols; c++) {
        const phi = sgn * lerp(0.85, 2.55, (c + 0.5 + (ir % 2 ? 0.4 : 0)) / cols);
        const p0 = jawSurface(t, phi).pos, pt = jawSurface(Math.min(1, t + 0.02), phi).pos, pp = jawSurface(t, phi + 0.03).pos;
        const dphi = _v1.copy(pp).sub(p0), dt = _v2.copy(pt).sub(p0);
        const N = _v3.crossVectors(dphi, dt).normalize().clone();
        if (N.dot(V(p0.x, p0.y - k.cy, 0)) < 0) N.negate();
        let zA = _v1.set(0, 0, 1.0); zA.addScaledVector(N, -zA.dot(N)); if (zA.lengthSq() < 0.01) continue; zA.normalize();
        const xA = _v2.crossVectors(N, zA).normalize();
        const xAc = xA.clone(), zAc = zA.clone();
        const sx = (2.3 * avgR / cols) * 1.35, sz = (3.9 / rowsJ) * 2.0, sy = clamp(0.58 + 0.24 * avgR, 0.6, 1.05);
        const o = [p0.x + N.x * 0.03, p0.y + N.y * 0.03, p0.z + N.z * 0.03];
        jItems.push({ o, ax: [xAc.x, xAc.y, xAc.z, N.x, N.y, N.z, zAc.x, zAc.y, zAc.z], size: [sx, sy, sz], tint: clamp(0.3 + 0.3 * rnd() + 0.2 * Math.abs(Math.sin(phi)), 0, 1), seed: rnd() });
      }
    }
    this.jawScaleCount = jItems.length;
    this._makeStaticScales(jItems, this.headScaleMat, jaw);
  }

  _makeStaticScales(items, material, parent) {
    const n = items.length;
    const tint = new Float32Array(n), seed = new Float32Array(n);
    const g = this.G.scale.clone();
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    const mesh = new THREE.InstancedMesh(g, material, n);
    const M = mesh.instanceMatrix.array;
    for (let i = 0; i < n; i++) {
      const it = items[i]; tint[i] = it.tint; seed[i] = it.seed;
      const [ax, ay, az] = it.ax, [sx, sy, sz] = it.size, o = it.o, m = i * 16;
      M[m] = ax[0] * sx; M[m + 1] = ax[1] * sx; M[m + 2] = ax[2] * sx; M[m + 3] = 0;
      M[m + 4] = ay[0] * sy; M[m + 5] = ay[1] * sy; M[m + 6] = ay[2] * sy; M[m + 7] = 0;
      M[m + 8] = az[0] * sz; M[m + 9] = az[1] * sz; M[m + 10] = az[2] * sz; M[m + 11] = 0;
      M[m + 12] = o[0]; M[m + 13] = o[1]; M[m + 14] = o[2]; M[m + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false; mesh.layers.set(0);
    parent.add(mesh);
    return mesh;
  }

  _skinLikeMat() {
    return new THREE.ShaderMaterial({
      uniforms: { ...this.uni },
      vertexShader: WORLD_VERT,
      fragmentShader: SKIN_FRAG.replace('vUv * vec2(16.0, 26.0)', 'vUv * vec2(26.0, 52.0)'),
    });
  }

  /* ------------------------- legs ---------------------------------- */
  _buildLegs() {
    const skinParts = [], clawParts = [];
    const addLimb = (s, kind) => {
      const defs = kind === 'fore' ? {
        A: [1.86, -1.12, -3.25], B: [2.72, -2.32, -1.72], C: [2.16, -2.94, -2.95], D: [2.0, -3.34, -4.02],
        r: [0.84, 0.7, 0.55, 0.42, 0.45, 0.37], claw: 0.74, bulge: 0.22,
      } : {
        A: [1.66, -0.94, 5.42], B: [2.62, -2.12, 4.02], C: [2.08, -2.84, 5.5], D: [1.94, -3.24, 4.5],
        r: [0.92, 0.77, 0.6, 0.46, 0.48, 0.4], claw: 0.84, bulge: 0.24,
      };
      const A = V(defs.A[0] * s, defs.A[1], defs.A[2]), B = V(defs.B[0] * s, defs.B[1], defs.B[2]);
      const C = V(defs.C[0] * s, defs.C[1], defs.C[2]), D = V(defs.D[0] * s, defs.D[1], defs.D[2]);
      const pts = [
        A.clone(),
        A.clone().lerp(B, 0.5).add(V(s * defs.bulge, 0.08, 0)),
        B.clone(),
        B.clone().lerp(C, 0.5).add(V(s * 0.18, -0.05, 0.12)),
        C.clone(),
        D.clone(),
      ];
      skinParts.push({ geo: sweepTube(pts, defs.r, 11), color: [1, 1, 1] });
      // joint bulges
      const jb = new THREE.SphereGeometry(1, 12, 9); jb.scale(defs.r[2] * 1.02, defs.r[2] * 1.02, defs.r[2] * 1.02); jb.translate(B.x, B.y, B.z);
      skinParts.push({ geo: jb, color: [1, 1, 1] });
      const jc = new THREE.SphereGeometry(1, 12, 9); jc.scale(defs.r[4] * 1.02, defs.r[4] * 1.02, defs.r[4] * 1.02); jc.translate(C.x, C.y, C.z);
      skinParts.push({ geo: jc, color: [1, 1, 1] });
      // talons
      const offs = [-0.3, -0.1, 0.1, 0.3];
      for (let i = 0; i < 4; i++) {
        const dx = offs[i] * defs.claw, len = defs.claw * (0.9 + 0.16 * Math.cos(i * 1.3));
        const base = V(D.x + dx * 0.9, D.y - 0.02, D.z - 0.12);
        const c = [base, V(D.x + dx * 1.25, D.y + 0.08, D.z - 0.5 * len), V(D.x + dx * 1.45, D.y - 0.28 * len, D.z - 0.95 * len), V(D.x + dx * 1.35, D.y - 0.82 * len, D.z - 1.22 * len)];
        clawParts.push({ geo: hornGeo(c, 0.17 * defs.claw, 0.008, 9, 7, 1.15, i), color: [1, 1, 1] });
      }
    };
    for (const s of [1, -1]) { addLimb(s, 'fore'); addLimb(s, 'hind'); }
    const skinGeo = mergeParts(skinParts);
    const legMat = new THREE.ShaderMaterial({
      uniforms: { ...this.uni },
      vertexShader: WORLD_VERT,
      fragmentShader: SKIN_FRAG.replace('vUv * vec2(16.0, 26.0)', 'vUv * vec2(22.0, 30.0)'),
    });
    const legMesh = new THREE.Mesh(skinGeo, legMat); legMesh.frustumCulled = false; legMesh.layers.enable(2); this.root.add(legMesh);
    const clawMat = new THREE.ShaderMaterial({ uniforms: { ...this.uni, uHornKind: { value: 1 }, uToothColor: { value: new THREE.Color(0.34, 0.28, 0.2) } }, vertexShader: WORLD_VERT, fragmentShader: HORN_FRAG });
    const clawMesh = new THREE.Mesh(mergeParts(clawParts), clawMat); clawMesh.frustumCulled = false; clawMesh.layers.enable(2); this.root.add(clawMesh);
    this.legs = legMesh; this.claws = clawMesh;
  }

  /* ------------------------- wings --------------------------------- */
  _buildWings() {
    const lod = this.lod;
    const nfU = lod === 0 ? 14 : 8, nfV = lod === 0 ? 8 : 5;
    const nbU = lod === 0 ? 14 : 8, nbV = lod === 0 ? 9 : 6;
    const npU = lod === 0 ? 10 : 6, npV = lod === 0 ? 5 : 3;
    const specs = [
      { type: 'finger', a: 0, b: 1, nu: nfU, nv: nfV, panel: 0, seed: 0.2 },
      { type: 'finger', a: 1, b: 2, nu: nfU, nv: nfV, panel: 1, seed: 0.58 },
      { type: 'finger', a: 2, b: 3, nu: nfU, nv: nfV, panel: 2, seed: 0.94 },
      { type: 'body', finger: 3, nu: nbU, nv: nbV, panel: 3, seed: 1.31 },
      { type: 'propa', nu: npU, nv: npV, panel: 4, seed: 1.73 },
    ];
    this.wingSpecs = specs;
    this.membraneMat = new THREE.ShaderMaterial({
      uniforms: { ...this.uni },
      vertexShader: MEMBRANE_VERT, fragmentShader: MEMBRANE_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.wingBoneMat = new THREE.ShaderMaterial({
      uniforms: { ...this.uni },
      vertexShader: WORLD_VERT,
      fragmentShader: SKIN_FRAG.replace('vUv * vec2(16.0, 26.0)', 'vUv * vec2(10.0, 64.0)'),
    });
    this.wings = [];
    for (const side of [1, -1]) {
      // ---- membrane geometry ----
      let V = 0; const idx = [];
      for (const sp of specs) {
        const base = V, cols = sp.nv + 1;
        for (let iu = 0; iu < sp.nu; iu++) for (let iv = 0; iv < sp.nv; iv++) {
          const a = base + iu * cols + iv, b = base + (iu + 1) * cols + iv, c = base + iu * cols + iv + 1, d = base + (iu + 1) * cols + iv + 1;
          idx.push(a, b, c, b, d, c);
        }
        V += (sp.nu + 1) * cols;
      }
      const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), uv = new Float32Array(V * 2);
      const aPanel = new Float32Array(V), aSeed = new Float32Array(V);
      let o = 0;
      for (const sp of specs) {
        sp.offset = o;
        for (let iu = 0; iu <= sp.nu; iu++) for (let iv = 0; iv <= sp.nv; iv++) {
          const vi = o + iu * (sp.nv + 1) + iv;
          uv[vi * 2] = iu / sp.nu; uv[vi * 2 + 1] = iv / sp.nv;
          aPanel[vi] = sp.panel; aSeed[vi] = sp.seed + this.uni.uWingSeed.value;
        }
        o += (sp.nu + 1) * (sp.nv + 1);
      }
      const g = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
      const nrmAttr = new THREE.BufferAttribute(nrm, 3); nrmAttr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', posAttr); g.setAttribute('normal', nrmAttr);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('aPanel', new THREE.BufferAttribute(aPanel, 1));
      g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, this.membraneMat);
      mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.layers.enable(2);
      this.root.add(mesh);

      // ---- bone tube geometry ----
      const sides = 7;
      const polyLens = [11, 9, 9, 9, 9, 6]; // arm, finger0..3, thumb
      const tubePts = polyLens.reduce((a, b) => a + b, 0); // 53
      const tubeV = tubePts * sides;
      const tIdx = [], tUv = new Float32Array(tubeV * 2);
      let off = 0, cumLen = 0;
      for (let pi = 0; pi < polyLens.length; pi++) {
        const n = polyLens[pi];
        for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
          const a = off + i * sides + k, b = off + i * sides + (k + 1) % sides, c = off + (i + 1) * sides + k, d = off + (i + 1) * sides + (k + 1) % sides;
          tIdx.push(a, c, b, b, c, d);
        }
        for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
          const vi = off + i * sides + k;
          tUv[vi * 2] = k / sides; tUv[vi * 2 + 1] = (i / (n - 1)) * (polyLens[pi] === 1 ? 1 : 1.4) + pi * 0.0;
        }
        off += n * sides;
      }
      const tg = new THREE.BufferGeometry();
      const tPos = new Float32Array(tubeV * 3), tNrm = new Float32Array(tubeV * 3);
      const tPosAttr = new THREE.BufferAttribute(tPos, 3); tPosAttr.setUsage(THREE.DynamicDrawUsage);
      const tNrmAttr = new THREE.BufferAttribute(tNrm, 3); tNrmAttr.setUsage(THREE.DynamicDrawUsage);
      tg.setAttribute('position', tPosAttr); tg.setAttribute('normal', tNrmAttr); tg.setAttribute('uv', new THREE.BufferAttribute(tUv, 2)); tg.setIndex(tIdx);
      const tubeMesh = new THREE.Mesh(tg, this.wingBoneMat);
      tubeMesh.frustumCulled = false; tubeMesh.layers.enable(2); this.root.add(tubeMesh);
      this.wings.push({ side, mesh, posAttr, nrmAttr, idx, tubeMesh, tPosAttr, tNrmAttr, tIdx, polyLens, sides });
    }
    this._wingScratch = {};
  }

  _wingPose(side, params, time) {
    const seed = this.uni.uWingSeed.value;
    const qFlap = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, params.flap + (side > 0 ? -params.sideBias * 0.26 : params.sideBias * 0.26));
    const qSweep = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -(params.sweep + params.fold * 0.5));
    const qTwist = new THREE.Quaternion().setFromAxisAngle(X_AXIS, params.twist);
    const qRoot = qFlap.clone().multiply(qSweep).multiply(qTwist);
    const S = V(2.5, 1.22, -4.65);
    const E = V(7.4, 1.0, -2.0).applyQuaternion(qRoot).add(S);
    const qFore = qRoot.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, params.elbow))
      .multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -(params.foreSweep + params.fold * 0.4)))
      .multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, -params.twist * 0.2));
    const W = V(10.6, 0.85, 1.35).applyQuaternion(qFore).add(E);
    const qWrist = qFore.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, params.wrist))
      .multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -(params.wristSweep + params.fold * 0.25)))
      .multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, params.twist * 0.55 + params.fingerTwist));
    const Nw = Y_AXIS.clone().applyQuaternion(qWrist).normalize();
    // arm polyline (11 points: 4 segments S→E, 6 segments E→W)
    const arm = [];
    for (let i = 0; i <= 4; i++) arm.push(S.clone().lerp(E, i / 4));
    for (let i = 1; i <= 6; i++) arm.push(E.clone().lerp(W, i / 6));
    // fingers
    const baseDefs = [
      { d: V(9.6, 1.9, -11.2).normalize(), len: 16.8 },
      { d: V(14.8, 1.25, -2.2).normalize(), len: 17.4 },
      { d: V(13.2, 0.75, 5.4).normalize(), len: 15.4 },
      { d: V(8.8, 0.05, 10.9).normalize(), len: 13.2 },
    ];
    const droopMul = [0.22, 0.95, 1.0, 0.85], curlMul = [0.0, 0.2, 0.48, 0.78];
    const fingers = [];
    for (let fi = 0; fi < 4; fi++) {
      const b = baseDefs[fi];
      const d0 = b.d.clone(); if (fi > 0) d0.z *= lerp(0.64, 1.06, params.spread); else d0.z *= lerp(0.9, 1.04, params.spread);
      d0.normalize();
      let p = W.clone();
      const joints = [p.clone()];
      const segF = [0.34, 0.34, 0.32];
      for (let s = 0; s < 3; s++) {
        const d = d0.clone();
        const dr = params.droop * droopMul[fi] * (0.4 + s * 0.42);
        const cu = params.curl * curlMul[fi] * (0.35 + s * 0.5);
        d.add(V(0, -dr, cu)).normalize();
        d.applyQuaternion(qWrist);
        p = p.clone().addScaledVector(d, b.len * segF[s]);
        joints.push(p.clone());
      }
      // Catmull-Rom sample 13 points along joints
      const tab = [];
      for (let k = 0; k <= 12; k++) {
        const f = k / 12 * 3, i0 = Math.min(2, Math.floor(f)), t = f - i0;
        const p0 = joints[Math.max(0, i0 - 1)], p1 = joints[i0], p2 = joints[i0 + 1], p3 = joints[Math.min(3, i0 + 2)];
        const t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
        const z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
        tab.push(V(x, y, z));
      }
      fingers.push(tab);
    }
    // thumb spur polyline
    const thumbDir = V(1.8, 2.1, -3.2).normalize();
    const tpts = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5; const tp = V(t * 2.1, t * 1.5 - t * t * 0.45, -t * 3.0 + t * t * 0.7).multiplyScalar(1.0);
      tpts.push(W.clone().add(tp.applyQuaternion(qWrist)));
    }
    return { S, E, W, arm, fingers, thumb: tpts, qRoot, qFore, qWrist, Nw };
  }

  _fillWing(wing, params, time) {
    const side = wing.side, seed = this.uni.uWingSeed.value;
    const pose = this._wingPose(side, params, time);
    const { S, E, W, arm, fingers, thumb, qWrist, Nw } = pose;
    const pos = wing.posAttr.array, nrm = wing.nrmAttr.array;
    const specs = this.wingSpecs;
    // helper sample finger at u
    const fingerAt = (fi, u, out) => {
      const f = clamp(u, 0, 1) * 12, i0 = Math.min(11, Math.floor(f)), t = f - i0;
      const a = fingers[fi][i0], b = fingers[fi][i0 + 1];
      return out.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
    };
    const armAt = (u, out) => {
      const f = clamp(u, 0, 1) * 10, i0 = Math.min(9, Math.floor(f)), t = f - i0;
      const a = arm[i0], b = arm[i0 + 1];
      return out.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
    };
    const tmpA = V(), tmpB = V(), tmpC = V(), tmpD = V();
    const nk0 = V(1.12, 1.5, -9.4);
    for (const sp of specs) {
      const cols = sp.nv + 1, base = sp.offset;
      for (let iu = 0; iu <= sp.nu; iu++) {
        const u = iu / sp.nu;
        for (let iv = 0; iv <= sp.nv; iv++) {
          const v = iv / sp.nv;
          let rx, ry, rz;
          const shape = Math.sin(Math.PI * v) * (0.22 + 0.78 * Math.pow(Math.sin(Math.PI * clamp(u * 1.06, 0, 1)), 0.85));
          const ripple = params.ripple * Math.sin(u * 8.0 + v * 2.6 + time * 6.4 + seed * 9.0 + sp.panel) * Math.sin(Math.PI * v) * (0.15 + 0.85 * u);
          if (sp.type === 'finger') {
            fingerAt(sp.a, u, tmpA); fingerAt(sp.b, u, tmpB);
            const radial = 1.0 - params.scallop * Math.pow(Math.sin(Math.PI * v), 1.1) * smoothstep(0.12, 1.0, u);
            rx = W.x + ((tmpA.x - W.x) * (1 - v) + (tmpB.x - W.x) * v) * radial;
            ry = W.y + ((tmpA.y - W.y) * (1 - v) + (tmpB.y - W.y) * v) * radial;
            rz = W.z + ((tmpA.z - W.z) * (1 - v) + (tmpB.z - W.z) * v) * radial;
          } else if (sp.type === 'body') {
            fingerAt(sp.finger, u, tmpA);
            const zf = lerp(-1.2, 8.3, u); const pr = bodyProfile(zf);
            tmpB.set(pr.rx * 0.86, pr.cy - lerp(0.12, 1.28, Math.pow(u, 1.12)), zf);
            const radial = 1.0 - 0.15 * Math.pow(Math.sin(Math.PI * v), 1.1) * smoothstep(0.45, 1.0, u);
            rx = W.x + ((tmpA.x - W.x) * (1 - v) + (tmpB.x - W.x) * v) * radial;
            ry = W.y + ((tmpA.y - W.y) * (1 - v) + (tmpB.y - W.y) * v) * radial;
            rz = W.z + ((tmpA.z - W.z) * (1 - v) + (tmpB.z - W.z) * v) * radial;
          } else {
            armAt(u, tmpA);
            tmpB.set(lerp(nk0.x, S.x, u), lerp(nk0.y, S.y, u) + 0.16 * Math.sin(Math.PI * u), lerp(nk0.z, S.z, u));
            rx = lerp(tmpA.x, tmpB.x, v); ry = lerp(tmpA.y, tmpB.y, v); rz = lerp(tmpA.z, tmpB.z, v);
          }
          const ampMul = sp.type === 'propa' ? 0.3 : (sp.type === 'body' ? 0.85 : 1.0);
          const off = (params.billow * shape + ripple) * ampMul;
          rx += Nw.x * off; ry += Nw.y * off - 0.06 * shape * ampMul; rz += Nw.z * off;
          const vi = base + iu * cols + iv;
          pos[vi * 3] = rx * side; pos[vi * 3 + 1] = ry; pos[vi * 3 + 2] = rz;
        }
      }
    }
    // normals per panel
    for (const sp of specs) {
      const cols = sp.nv + 1, base = sp.offset;
      for (let iu = 0; iu <= sp.nu; iu++) for (let iv = 0; iv <= sp.nv; iv++) {
        const i0 = Math.max(0, iu - 1), i1 = Math.min(sp.nu, iu + 1), j0 = Math.max(0, iv - 1), j1 = Math.min(sp.nv, iv + 1);
        const va = base + i0 * cols + iv, vb = base + i1 * cols + iv, vc = base + iu * cols + j0, vd = base + iu * cols + j1;
        const ux = pos[vb * 3] - pos[va * 3], uy = pos[vb * 3 + 1] - pos[va * 3 + 1], uz = pos[vb * 3 + 2] - pos[va * 3 + 2];
        const vx = pos[vd * 3] - pos[vc * 3], vy = pos[vd * 3 + 1] - pos[vc * 3 + 1], vz = pos[vd * 3 + 2] - pos[vc * 3 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        let l = Math.hypot(nx, ny, nz);
        if (l < 1e-5) { nx = Nw.x * side; ny = Nw.y; nz = Nw.z; l = 1; }
        const vi = base + iu * cols + iv;
        nrm[vi * 3] = nx / l; nrm[vi * 3 + 1] = ny / l; nrm[vi * 3 + 2] = nz / l;
      }
    }
    wing.posAttr.needsUpdate = true; wing.nrmAttr.needsUpdate = true;

    // ---------- bone tubes ----------
    const sides = wing.sides;
    const tPos = wing.tPosAttr.array, tNrm = wing.tNrmAttr.array;
    const tubePolys = [
      { pts: arm, radii: [0.46, 0.45, 0.42, 0.385, 0.35, 0.33, 0.315, 0.3, 0.3, 0.31, 0.32] },
      ...fingers.map((f, fi) => {
        const pts = []; for (let k = 0; k < 9; k++) pts.push(f[Math.round(k / 8 * 12)]);
        const r0 = 0.255, r1 = 0.035; const radii = pts.map((_, i) => lerp(r0, r1, Math.pow(i / 8, 0.85)) * (fi === 2 ? 1.04 : 1.0));
        return { pts, radii };
      }),
      { pts: thumb, radii: [0.24, 0.21, 0.17, 0.125, 0.075, 0.02] },
    ];
    let vo = 0;
    const tan = V(), up = V(), nrmV = V(), bin = V();
    for (const poly of tubePolys) {
      const n = poly.pts.length;
      let prevN = null;
      for (let i = 0; i < n; i++) {
        const p = poly.pts[i];
        if (i === 0) tan.copy(poly.pts[1]).sub(poly.pts[0]);
        else if (i === n - 1) tan.copy(poly.pts[n - 1]).sub(poly.pts[n - 2]);
        else tan.copy(poly.pts[i + 1]).sub(poly.pts[i - 1]);
        tan.normalize();
        if (!prevN) { nrmV.set(0, 1, 0).addScaledVector(tan, -tan.y); if (nrmV.lengthSq() < 1e-4) nrmV.set(1, 0, 0); nrmV.normalize(); prevN = nrmV.clone(); }
        else { nrmV.copy(prevN).addScaledVector(tan, -prevN.dot(tan)).normalize(); prevN.copy(nrmV); }
        bin.crossVectors(tan, nrmV).normalize();
        const r = poly.radii[i];
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const nx = nrmV.x * ca + bin.x * sa, ny = nrmV.y * ca + bin.y * sa, nz = nrmV.z * ca + bin.z * sa;
          const vi = vo + k;
          tPos[vi * 3] = (p.x + nx * r) * side; tPos[vi * 3 + 1] = p.y + ny * r; tPos[vi * 3 + 2] = p.z + nz * r;
          tNrm[vi * 3] = nx * side; tNrm[vi * 3 + 1] = ny; tNrm[vi * 3 + 2] = nz;
        }
        vo += sides;
      }
    }
    wing.tPosAttr.needsUpdate = true; wing.tNrmAttr.needsUpdate = true;
    return pose;
  }

  _updateWings(dt, ctrl, instant = false) {
    const flapping = ctrl.flapping ?? 1;
    const dive = clamp(ctrl.dive ?? 0, 0, 1);
    const bank = ctrl.bank ?? 0;
    const speedNorm = ctrl.speedNorm ?? 1;
    this.wingBlend = instant ? flapping : damp(this.wingBlend, flapping, 2.2, dt);
    const wb = this.wingBlend;
    const freq = 0.86 * (0.82 + 0.28 * Math.max(speedNorm, 0.4)) * lerp(0.3, 1.0, wb) + dive * 0.38 + (ctrl.flapBoost || 0) * 0.25;
    if (!instant) this.phase += dt * TAU * freq;
    const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    const upstroke = Math.max(0, c) * wb, downstroke = Math.max(0, -c) * wb;
    const glideFlap = 0.34 + 0.05 * Math.sin(ph * 0.67 + 0.4) + (ctrl.climb || 0) * 0.08;
    const activeFlap = 0.03 + 0.64 * s;
    const flap = lerp(glideFlap, activeFlap, wb) - dive * 0.26 + (ctrl.climb || 0) * 0.06;
    const sweep = lerp(0.10, 0.18 + 0.17 * upstroke, wb) + dive * (0.7 + 0.16 * s) + (ctrl.fold || 0) * 0.35;
    const elbow = 0.14 + 0.26 * upstroke + 0.08 * downstroke + dive * 0.3;
    const wrist = 0.13 - 0.34 * upstroke + 0.16 * downstroke + dive * 0.1;
    const twist = 0.2 * c * wb + 0.04 * s - dive * 0.13;
    const billow = -c * 0.92 * wb - 0.12 - dive * 0.35 + upstroke * 0.12;
    const ripple = 0.13 + 0.16 * wb + dive * 0.07;
    const spread = 1.0 - dive * 0.38 - upstroke * 0.12 + 0.03 * Math.sin(ph * 0.5);
    const droop = 0.04 + 0.05 * upstroke + dive * 0.08;
    const base = {
      flap, sweep, fold: dive * 0.5, elbow, wrist, twist, billow, ripple, spread, droop,
      curl: 0.15 + 0.12 * upstroke + dive * 0.1, scallop: 0.25 + 0.04 * upstroke, foreSweep: 0.08 + 0.12 * dive, wristSweep: 0.03 + 0.06 * dive,
      fingerTwist: -0.08 * upstroke + 0.05 * downstroke,
    };
    this._fillWing(this.wings[0], { ...base, sideBias: bank }, this.time);
    this._fillWing(this.wings[1], { ...base, sideBias: -bank }, this.time);
    this.wingStats = { phase: ph, upstroke, downstroke, flap, billow, wb };
  }

  /* ------------------------- animation ----------------------------- */
  _animateSpine(dt, ctrl) {
    const t = this.time, p = this.p, R = this.R;
    const turn = ctrl.turnRate || 0, pitchRate = ctrl.pitchRate || 0;
    const thrust = this.fireCharge;
    for (let j = 0; j < J; j++) {
      const z = REST_Z[j];
      const tail = smoothstep(8.0, 64.0, z);
      const neckT = 1.0 - smoothstep(-11.0, -5.4, z);
      let lat = Math.sin(z * 0.27 - t * 3.05 + 0.4) * (0.10 + 1.85 * Math.pow(tail, 1.34));
      lat += Math.sin(z * 0.155 - t * 1.85 + 1.7) * (0.05 + 0.85 * Math.pow(tail, 1.62));
      lat += Math.sin(z * 0.46 - t * 4.1 + 0.2) * 0.075 * neckT;
      lat += turn * (0.55 + 5.4 * Math.pow(tail, 1.5)) - turn * 0.9 * neckT;
      lat += -this.lookYaw * neckT * 1.18;
      let up = Math.sin(z * 0.215 - t * 2.55 + 2.1) * (0.04 + 0.52 * Math.pow(tail, 1.45));
      up += Math.sin(z * 0.39 - t * 3.65 + 0.5) * 0.05 * neckT;
      up += Math.sin(z * 0.14 - t * 1.9) * 0.07 * (1 - tail);
      up += pitchRate * (0.25 + 3.0 * Math.pow(tail, 1.5)) - pitchRate * 0.55 * neckT;
      up += this.lookPitch * neckT * 1.0;
      up += -Math.cos(this.phase) * 0.14 * this.wingBlend * (1.0 - tail * 0.5);
      const fwd = -thrust * neckT * (0.55 + 0.9 * neckT);
      p[j * 3] = lat; p[j * 3 + 1] = up; p[j * 3 + 2] = z + fwd;
    }
    // parallel transport frames
    const prevU = V(0, 1, 0);
    for (let j = 0; j < J; j++) {
      const jm = Math.max(0, j - 1), jp = Math.min(J - 1, j + 1);
      let tx = p[jp * 3] - p[jm * 3], ty = p[jp * 3 + 1] - p[jm * 3 + 1], tz = p[jp * 3 + 2] - p[jm * 3 + 2];
      const tl = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= tl; ty *= tl; tz *= tl;
      // U = prevU - T*(prevU·T)
      const d = prevU.x * tx + prevU.y * ty + prevU.z * tz;
      let ux = prevU.x - tx * d, uy = prevU.y - ty * d, uz = prevU.z - tz * d;
      const ul = 1 / (Math.hypot(ux, uy, uz) || 1); ux *= ul; uy *= ul; uz *= ul;
      prevU.set(ux, uy, uz);
      // X = U × T
      const xx = uy * tz - uz * ty, xy = uz * tx - ux * tz, xz = ux * ty - uy * tx;
      const o = j * 9;
      R[o] = xx; R[o + 1] = xy; R[o + 2] = xz;
      R[o + 3] = ux; R[o + 4] = uy; R[o + 5] = uz;
      R[o + 6] = tx; R[o + 7] = ty; R[o + 8] = tz;
    }
  }

  _updateHead(dt, ctrl) {
    const hg = this.head;
    // base frame of joint 0
    const j = 0, p = this.p, R = this.R, o = j * 9, pj = j * 3;
    _m1.makeBasis(_v1.set(R[o], R[o + 1], R[o + 2]), _v2.set(R[o + 3], R[o + 4], R[o + 5]), _v3.set(R[o + 6], R[o + 7], R[o + 8]));
    _q1.setFromRotationMatrix(_m1);
    const offX = 0, offY = 0.22, offZ = 0.05; // rest offset from joint 0
    hg.position.set(
      p[pj] + R[o] * offX + R[o + 3] * offY + R[o + 6] * offZ,
      p[pj + 1] + R[o + 1] * offX + R[o + 4] * offY + R[o + 7] * offZ,
      p[pj + 2] + R[o + 2] * offX + R[o + 5] * offY + R[o + 8] * offZ
    );
    const bank = ctrl.bank || 0;
    const e = new THREE.Euler(this.lookPitch * 0.62, this.lookYaw * 0.72, -bank * 0.18, 'YXZ');
    _q2.setFromEuler(e);
    hg.quaternion.copy(_q1).multiply(_q2);
    hg.updateMatrix();
    // jaw
    this.jaw.rotation.x = -this.jawOpen;
    // blink & eye shine
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = 3.5 + this.rng() * 5.0; }
    this.blink = Math.max(0, this.blink - dt / 0.15);
    const blinkEnv = Math.sin(Math.PI * clamp(this.blink, 0, 1));
    const eyeY = 0.94 * (1 - 0.92 * blinkEnv) * (1 - 0.14 * this.fireCharge);
    for (const eye of this.eyes) eye.scale.y = eyeY;
    const baseGlow = 0.95 + 0.12 * Math.sin(this.time * 1.6) + U.uNight.value * 0.85 + this.fireCharge * 0.55;
    this.uni.uEyeGlow.value = baseGlow;
    this.uni.uEyeFire.value = this.fireCharge;
    this.uni.uMouthCharge.value = this.fireCharge;
    this.uni.uNightLocal.value = U.uNight.value;
  }

  update(dt, ctrl = {}) {
    this.time += dt;
    if (ctrl.lookYaw !== undefined) this.lookYaw = damp(this.lookYaw, ctrl.lookYaw, 2.4, dt);
    if (ctrl.lookPitch !== undefined) this.lookPitch = damp(this.lookPitch, ctrl.lookPitch, 2.4, dt);
    const fire = ctrl.fire ? 1 : 0;
    this.fireCharge = instantApproach(this.fireCharge, fire, dt, fire ? 10.0 : 4.5);
    this.jawOpen = damp(this.jawOpen, this.fireCharge * 0.64 + (ctrl.roar || 0) * 0.5, 12.0, dt);
    this._animateSpine(dt, ctrl);
    this._applySkin();
    this.scales.update(this.p, this.R);
    this.spines.update(this.p, this.R);
    this.belly.update(this.p, this.R);
    this._updateHead(dt, ctrl);
    this._updateWings(dt, ctrl);
  }

  resetFire() { this.fireCharge = 0; this.jawOpen = 0; }

  getMouthWorld(outPos, outDir) {
    this.head.updateWorldMatrix(true, false);
    outPos.set(0, -0.22, -4.25).applyMatrix4(this.head.matrixWorld);
    outDir.set(0, -0.08, -1).transformDirection(this.head.matrixWorld).normalize();
    return outDir;
  }
  getHeadWorld(outPos) {
    this.head.updateWorldMatrix(true, false);
    return outPos.set(0, 0, -1.5).applyMatrix4(this.head.matrixWorld);
  }
  getCenterLocal(out) { return out.set(0, 0, 2.0); }
}

function instantApproach(cur, target, dt, rate) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}
