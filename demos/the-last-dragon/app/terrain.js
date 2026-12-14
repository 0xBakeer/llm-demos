import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng, fbm2, ridged2, vnoise2, hash2, srgb } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* sRGB palette → linear triples */
const C = {
  grassDark: srgb('#293b22'), grassMid: srgb('#485b33'), grassLight: srgb('#6c794f'), grassGold: srgb('#857a52'),
  rockDark: srgb('#413e3a'), rockMid: srgb('#655e56'), rockLight: srgb('#8a8277'), rockWarm: srgb('#745f4c'),
  snow: srgb('#e0e4e8'), dirt: srgb('#665645'), mud: srgb('#3a342d'), moss: srgb('#2e4126'),
  peakRock: srgb('#3d4958'), peakMid: srgb('#5f6b7a'), peakMoss: srgb('#3a4f3b'), peakSnow: srgb('#e4eaf0'),
  basalt: srgb('#2d2c31'), ash: srgb('#4c4846'),
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/* ================================================================== */
/*  Terrain material                                                   */
/* ================================================================== */
const TERRAIN_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aMode;
attribute float aAO;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying vec2 vUv;
varying float vMode;
varying float vAO;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vColor = aColor; vMode = aMode; vAO = aAO; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const TERRAIN_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying vec2 vUv;
varying float vMode;
varying float vAO;
${COMMON_GLSL}
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  float n1 = dq_fbm2(vWorldPos.xz * 0.021 + vWorldPos.y * 0.012 + 3.0);
  float n2 = dq_fbm2(vWorldPos.xz * 0.16 + vWorldPos.y * 0.07 + 11.0);
  float n3 = dq_noise3(vWorldPos * 1.15);
  float n4 = dq_noise3(vWorldPos * 3.7 + 4.0);
  // micro normal from 3D noise gradient
  float e = 0.45;
  float h0 = dq_noise3(vWorldPos * 0.42);
  vec3 gr = vec3(dq_noise3((vWorldPos + vec3(e, 0.0, 0.0)) * 0.42) - h0, dq_noise3((vWorldPos + vec3(0.0, e, 0.0)) * 0.42) - h0, dq_noise3((vWorldPos + vec3(0.0, 0.0, e)) * 0.42) - h0);
  float bumpAmt = (vMode < 0.5) ? 2.2 : ((vMode < 1.5) ? 4.5 : 3.0);
  vec3 Np = normalize(N - gr * bumpAmt);
  vec3 albedo = vColor;
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  vec3 lavaEmit = vec3(0.0);
  if (vMode < 0.5) {
    // living island top: moss/grass/stone/soil painted by vertex colour, enriched with procedural breakup
    albedo *= 0.78 + 0.3 * n2 + 0.16 * n3 + 0.08 * n4;
    float steep = smoothstep(0.3, 0.66, slope);
    float mossWear = 1.0 - smoothstep(0.2, 0.65, steep);
    albedo = mix(albedo, albedo * (0.74 + 0.52 * n1) + vec3(0.02, 0.04, 0.012) * (0.4 + n2) * mossWear, 0.1 + 0.24 * mossWear);
    // grass blades / tiny flowers
    float blades = dq_noise2(vWorldPos.xz * 3.1 + vWorldPos.y * 1.4);
    albedo *= 0.9 + 0.2 * blades;
    float strata = 0.5 + 0.5 * sin(vWorldPos.y * 0.2 + n1 * 7.0 + n2 * 3.0);
    float strata2 = 0.5 + 0.5 * sin(vWorldPos.y * 0.63 + n2 * 5.0 + vWorldPos.x * 0.03);
    float rockGrain = dq_noise3(vWorldPos * 0.85 + 2.0);
    float vCrack = dq_noise3(vec3(vWorldPos.x * 0.16, vWorldPos.y * 0.055, vWorldPos.z * 0.16) + 7.0);
    float crack = smoothstep(0.6, 0.82, vCrack);
    float rockTex = (0.82 + 0.14 * strata + 0.08 * strata2) * (0.8 + 0.42 * rockGrain) * (1.0 - 0.24 * crack);
    albedo = mix(albedo, albedo * rockTex, steep * 0.72);
    // mossy ledges & hanging lichen on steep faces
    float ledge = smoothstep(0.46, 0.78, n2 * 0.7 + n1 * 0.5) * steep;
    albedo = mix(albedo, vec3(0.024, 0.038, 0.016) * (0.8 + 0.5 * n3), ledge * 0.22);
    float speck = step(0.9, dq_hash12(floor(vWorldPos.xz * 0.8 + vWorldPos.y * 0.35)));
    albedo += vec3(0.075, 0.065, 0.028) * speck * 0.4 * (1.0 - steep) * smoothstep(0.45, 0.7, n2);
    // fresh snow caps keep their cool bright albedo even on crags
    float snowCov = smoothstep(0.2, 0.42, dot(vColor, vec3(0.3333)));
    vec3 snowAlb = vec3(0.78, 0.83, 0.9) * (0.84 + 0.22 * n2 + 0.08 * n3);
    albedo = mix(albedo, snowAlb, snowCov * 0.86);
    // dew / wet rock sheen
    albedo *= 1.0 - 0.14 * uWetness;
  } else if (vMode < 1.5) {
    // floating island underside: layered strata + embedded boulders
    float band1 = 0.5 + 0.5 * sin(vWorldPos.y * 0.11 + n1 * 8.0 + vWorldPos.x * 0.009 + vWorldPos.z * 0.012);
    float band2 = 0.5 + 0.5 * sin(vWorldPos.y * 0.45 + n2 * 6.0 + vWorldPos.x * 0.03);
    float boulder = smoothstep(0.56, 0.8, dq_noise3(vWorldPos * 0.16 + 5.0));
    float crack = smoothstep(0.62, 0.86, dq_noise3(vec3(vWorldPos.x * 0.09, vWorldPos.y * 0.028, vWorldPos.z * 0.09) + 2.0));
    albedo *= 0.72 + 0.2 * band1 + 0.12 * band2 + 0.26 * n3;
    albedo = mix(albedo, albedo * 1.18 + vec3(0.022, 0.02, 0.016), boulder * 0.5);
    albedo *= 1.0 - 0.34 * crack;
    albedo *= mix(0.3, 1.0, vAO);
    albedo *= 1.0 - 0.1 * uWetness;
  } else {
    // distant peaks and volcanoes
    float band = sin(vWorldPos.y * 0.017 + n1 * 8.0 + vWorldPos.x * 0.003 + n2 * 2.0);
    albedo *= 0.78 + 0.22 * band + 0.24 * n2 + 0.12 * n3;
    if (vMode > 2.5) {
      // volcano: glowing lava rivers radiating from the crater
      float ang = vUv.y, rad = vUv.x;
      float riv1 = abs(fract(ang * 7.0 + sin(rad * 12.0 + n2 * 3.5) * 0.2 + sin(ang * 4.0 + 1.3) * 0.22 + rad * 1.6) - 0.5);
      float riv2 = abs(fract(ang * 13.0 + sin(rad * 17.0 + 2.0) * 0.25 + rad * 3.5) - 0.5);
      float crust = smoothstep(0.28, 0.62, n3 + 0.3 * sin(rad * 36.0 + ang * 9.0));
      float flow1 = smoothstep(0.052, 0.0, riv1) * smoothstep(1.02, 0.8, rad + (n2 - 0.5) * 0.25) * smoothstep(0.03, 0.16, rad) * (0.55 + 0.45 * crust);
      float flow2 = smoothstep(0.038, 0.0, riv2) * smoothstep(0.85, 0.55, rad + (n1 - 0.5) * 0.2) * smoothstep(0.12, 0.3, rad) * 0.55;
      float crater = smoothstep(0.15, 0.02, rad + (n2 - 0.5) * 0.08);
      float pulse = 0.66 + 0.34 * sin(uTime * (1.3 + n1 * 1.8) + rad * 24.0 + ang * 6.0);
      float glow = clamp(flow1 + flow2 + crater * (0.45 + 0.35 * n3), 0.0, 1.25);
      lavaEmit = mix(vec3(0.55, 0.055, 0.006), vec3(4.6, 1.5, 0.2), clamp(glow * 0.85 + flow1 * 0.2, 0.0, 1.0)) * glow * pulse * 1.45;
      albedo = mix(albedo, vec3(0.018, 0.015, 0.016), smoothstep(0.2, 0.8, flow1 + crater));
    }
  }
  // lighting
  float sh = dq_getShadow(vWorldPos, Np);
  vec3 L = uSunDir;
  float ndl = max(dot(Np, L), 0.0);
  vec3 col = albedo * (uSunColor * ndl * sh * 1.02 + dq_ambient(Np) * 1.02);
  // wet specular sheen
  vec3 Hh = normalize(L + V);
  float spec = pow(max(dot(Np, Hh), 0.0), mix(26.0, 70.0, uWetness)) * (0.3 + 0.7 * uWetness);
  col += uSunColor * spec * sh * (0.14 + 0.34 * uWetness) * (0.5 + 0.5 * n2);
  // local fire + lightning
  col += albedo * dq_fireLight(vWorldPos, Np) * 2.4;
  col += albedo * dq_flashLight(Np) * 2.3;
  col += lavaEmit * (1.0 + 0.5 * uWetness);
  col += albedo * uFlashColor * uFlash * 0.25;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createTerrainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: attachU({}),
    vertexShader: TERRAIN_VERT, fragmentShader: TERRAIN_FRAG,
    side: THREE.FrontSide,
  });
}
export function attachTerrainMaterial(mat) { mat.uniforms = attachU({}); return mat; }

/* ================================================================== */
/*  Helpers                                                            */
/* ================================================================== */
function boundaryFn(R, seed, amp = 1) {
  const r = rng(seed * 131 + 7);
  const p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU, p4 = r() * TAU;
  const a1 = 0.13 * amp, a2 = 0.085 * amp, a3 = 0.055 * amp, a4 = 0.035 * amp;
  return (th) => R * (1 + a1 * Math.sin(2 * th + p1) + a2 * Math.sin(3 * th + p2) + a3 * Math.sin(5 * th + p3) + a4 * Math.sin(8 * th + p4));
}

function distPolyline(x, z, pts) {
  let best = 1e9, bt = 0, acc = 0, total = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = clamp(t, 0, 1);
    const px = ax + dx * t, pz = az + dz * t; const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bt = (acc + lens[i] * t) / (total || 1); }
    acc += lens[i];
  }
  return { d: best, t: bt };
}

function bezier2(p0, p1, p2, t) {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}

/* ================================================================== */
/*  Island generation                                                  */
/* ================================================================== */
export function createIsland(params) {
  const p = Object.assign({
    name: 'island', cx: 0, cy: 200, cz: 0, R: 160, depth: 170, seed: 1, baseH: 34, baseAmp: 16,
    peaks: [], ridgedAmp: 16, detailAmp: 5, topRings: 56, topSegs: 112, underRings: 28, underSegs: 72,
    rockSlope: [0.34, 0.66], snowAmt: 0, snowLine: 0.76, flats: [], lake: null, river: null, edgeStart: 0.93,
    spires: 4, material: null, bAmp: 1,
  }, params);
  const Rb = boundaryFn(p.R, p.seed, p.bAmp);
  const ph1 = (p.seed * 1.37) % TAU, ph2 = (p.seed * 2.11) % TAU, ph3 = (p.seed * 3.71) % TAU;
  const rnd = rng(p.seed * 7919 + 101);

  // ---- hills / peaks / flats / lake / river ----
  const maxPeakH = p.peaks.reduce((m, q) => Math.max(m, q.h), 0) + p.baseH;
  const Rl = p.lake ? p.lake : null;
  if (Rl) {
    Rl.rx = Rl.rx ?? Rl.r * 1.25; Rl.rz = Rl.rz ?? Rl.r;
    if (!Rl.riverPts && p.river) {
      // river from lake edge toward the cliff lip
      const a0 = Math.atan2(Rl.z - 0 + (Rl.outDir ? Math.sin(Rl.outDir) : 0.6) * Rl.rz, Rl.x + (Rl.outDir ? Math.cos(Rl.outDir) : 0.9) * Rl.rx);
      const d0 = [Math.cos(Rl.outDir ?? 0.65), Math.sin(Rl.outDir ?? 0.65)];
      const s0 = [Rl.x + d0[0] * Rl.rx * 0.78, Rl.z + d0[1] * Rl.rz * 0.78];
      const edgeTh = Math.atan2(d0[1], d0[0]);
      const eR = Rb(edgeTh) * 0.99;
      const s2 = [Math.cos(edgeTh) * eR, Math.sin(edgeTh) * eR];
      const ctrl = [s0[0] + d0[0] * p.R * 0.08 - d0[1] * p.R * 0.13, s0[1] + d0[1] * p.R * 0.08 + d0[0] * p.R * 0.13];
      const pts = [];
      for (let i = 0; i <= 16; i++) pts.push(bezier2(s0, ctrl, s2, i / 16));
      Rl.riverPts = pts;
      Rl.lip = { x: s2[0], z: s2[1], dir: d0 };
      Rl.ctrl = ctrl; Rl.start = s0;
    }
  }
  let flatMasks = p.flats || [];

  function sampleTop(x, z) {
    const dist = Math.hypot(x, z), th = Math.atan2(z, x), rb = Rb(th), u = dist / rb;
    let h = p.baseH + (fbm2(x * 0.012 + p.seed * 3.1, z * 0.012 - p.seed * 1.7, 4, p.seed + 3) - 0.5) * p.baseAmp;
    let mount = 0, envRaw = 0;
    for (const pk of p.peaks) {
      const dx = x - pk.x, dz = z - pk.z; const d = Math.hypot(dx, dz) / pk.r;
      if (d < 1.12) {
        const dd = clamp(d, 0, 1);
        let c = pk.h * Math.pow(1 - dd, pk.pw ?? 1.65);
        c *= 0.86 + 0.26 * ridged2(dx * 0.022 + pk.x * 0.013 + p.seed, dz * 0.022 + pk.z * 0.013, 3, p.seed + 9);
        if (d > 1) c *= 1 - smoothstep(1.0, 1.12, d);
        mount += c; envRaw += pk.h * Math.pow(1 - dd, (pk.pw ?? 1.65) * 0.7);
      }
    }
    const env = clamp(mount / (maxPeakH * 0.55 + 0.001), 0, 1.4);
    h += mount;
    h += (ridged2(x * 0.018 + p.seed * 5.3, z * 0.018 - p.seed * 2.7, 4, p.seed + 11) - 0.42) * p.ridgedAmp * (0.22 + env * 1.18);
    h += (ridged2(x * 0.052 - p.seed * 1.3, z * 0.052 + p.seed * 2.1, 3, p.seed + 37) - 0.45) * p.ridgedAmp * 0.42 * clamp(env, 0, 1.2);
    h += (fbm2(x * 0.046 - p.seed, z * 0.046 + p.seed, 3, p.seed + 17) - 0.5) * p.detailAmp * (0.3 + env);
    // terraces / flats (ruin plazas)
    let flatW = 0, flatCol = null;
    for (const f of flatMasks) {
      const d = Math.hypot(x - f.x, z - f.z);
      const w = 1 - smoothstep(f.r * 0.74, f.r * 1.16, d);
      if (w > 0) {
        const target = f.h + (f.rough ?? 0.8) * (fbm2(x * 0.07, z * 0.07, 2, p.seed + 31) - 0.5);
        h = lerp(h, target, w * (f.strength ?? 1));
        if (w > flatW) { flatW = w; flatCol = f; }
      }
    }
    // lake basin + banks
    let lakeW = 0, dl = 99;
    if (Rl) {
      let lx = x - Rl.x, lz = z - Rl.z;
      if (Rl.rot) { const c = Math.cos(Rl.rot), s = Math.sin(Rl.rot); const tx = lx * c + lz * s, tz = -lx * s + lz * c; lx = tx; lz = tz; }
      dl = Math.hypot(lx / Rl.rx, lz / Rl.rz);
      if (dl < 1.55) {
        const basin = 1 - smoothstep(0.84, 1.2, dl);
        const floor = Rl.level - 3.4 - 2.0 * (1 - clamp(dl, 0, 1));
        h = Math.min(h, lerp(h, floor, basin));
        // low bank ridge
        h += 1.9 * Math.exp(-Math.pow((dl - 1.24) / 0.11, 2)) * (0.5 + 0.5 * fbm2(x * 0.08, z * 0.08, 2, p.seed + 41));
        lakeW = Math.max(lakeW, 1 - smoothstep(1.03, 1.3, dl));
      }
    }
    // river channel
    let riverW = 0;
    if (Rl && Rl.riverPts && p.river) {
      const q = distPolyline(x, z, Rl.riverPts);
      if (q.d < p.river.wHalf * 2.2) {
        const yW = lerp(Rl.level, p.river.lipY, smoothstep(0, 1, q.t));
        const ch = 1 - smoothstep(p.river.wHalf * 0.72, p.river.wHalf * 1.95, q.d);
        // widen a little toward the lip
        const widen = 1 + 0.55 * smoothstep(0.72, 1.0, q.t);
        const w2 = 1 - smoothstep(p.river.wHalf * 0.72 * widen, p.river.wHalf * 2.0 * widen, q.d);
        h = Math.min(h, lerp(h, yW - 2.1, w2));
        h += 1.3 * Math.exp(-Math.pow((q.d - p.river.wHalf * 1.65 * widen) / (p.river.wHalf * 0.35), 2)) * 0.6;
        riverW = Math.max(w2, 1 - smoothstep(p.river.wHalf * 1.2, p.river.wHalf * 1.8 * widen, q.d));
      }
    }
    // cliff edge falloff
    const fade = 1 - smoothstep(p.edgeStart, 1.0, u);
    h *= fade;
    return { h, u, env, mount, fade, flatW, flatCol, lakeW, dl, riverW };
  }

  function normalAt(x, z) {
    const e = 1.1;
    const hx = sampleTop(x + e, z).h - sampleTop(x - e, z).h;
    const hz = sampleTop(x, z + e).h - sampleTop(x, z - e).h;
    return V(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  }

  function colorAt(x, z, info, N) {
    const slope = 1 - clamp(N.y, 0, 1);
    const hN = clamp(info.h / Math.max(maxPeakH, 1), 0, 1.2);
    const nA = fbm2(x * 0.025 + 4.2, z * 0.025 - 1.7, 3, p.seed + 51);
    const nB = fbm2(x * 0.07 - 2.2, z * 0.07 + 5.1, 3, p.seed + 61);
    const nC = vnoise2(x * 0.19, z * 0.19, p.seed + 71);
    let c = mix3(C.grassDark, C.grassMid, clamp(nA * 1.25 + (nB - 0.5) * 0.45, 0, 1));
    c = mix3(c, C.grassLight, smoothstep(0.54, 0.86, nB) * 0.34);
    c = mix3(c, C.grassGold, smoothstep(0.64, 0.9, nA) * 0.18);
    c = mul3(c, 0.86 + 0.24 * smoothstep(0.32, 0.68, fbm2(x * 0.015 + 8.0, z * 0.015 - 4.0, 3, p.seed + 83)));
    c = mul3(c, 0.8 + 0.35 * nC);
    // rock on slopes / high ground
    let rockW = smoothstep(p.rockSlope[0], p.rockSlope[1], slope + (nB - 0.5) * 0.18);
    rockW = Math.max(rockW, smoothstep(0.6, 0.84, hN) * (0.55 + 0.35 * nA));
    if (info.env > 0.2) rockW = Math.max(rockW, smoothstep(0.32, 0.72, info.env * 1.0 + hN * 0.38 + (nB - 0.5) * 0.28) * 0.9);
    rockW = Math.max(rockW, smoothstep(0.1, 0.42, slope) * 0.55);
    let rock = mix3(C.rockDark, C.rockMid, clamp(nB * 1.2 + (nC - 0.5) * 0.3, 0, 1));
    rock = mix3(rock, C.rockWarm, smoothstep(0.48, 0.85, nA) * 0.34);
    rock = mix3(rock, C.rockLight, smoothstep(0.55, 0.9, hN) * 0.35);
    c = mix3(c, mul3(rock, 0.8 + 0.25 * nC), clamp(rockW, 0, 1));
    // snow-dusted summits
    if (p.snowAmt > 0) {
      const sw = smoothstep(p.snowLine, p.snowLine + 0.14, hN + (nB - 0.5) * 0.12) * (1 - 0.25 * smoothstep(0.65, 0.95, slope)) * p.snowAmt;
      c = mix3(c, C.snow, sw);
    }
    // ruin plaza / farmland soil
    if (info.flatW > 0.02 && info.flatCol && info.flatCol.dirt !== false) {
      const dc = mix3(C.dirt, C.rockLight, nC * 0.45);
      c = mix3(c, dc, clamp(info.flatW * 0.85, 0, 1));
    }
    // lake & river banks
    if (info.lakeW > 0) c = mix3(c, mul3(C.mud, 0.9 + 0.25 * nC), smoothstep(0.04, 0.75, info.lakeW) * 0.82);
    if (info.riverW > 0) c = mix3(c, mul3(C.mud, 0.95 + 0.2 * nC), clamp(info.riverW * 0.88, 0, 1));
    // rim soil band
    const rimW = smoothstep(0.9, 0.985, info.u);
    c = mix3(c, mul3(C.mud, 0.9 + 0.3 * nC), rimW * 0.6);
    return c;
  }

  // ---- top mesh ----
  const NR = p.topRings, NS = p.topSegs;
  const vertCount = (NR + 1) * NS;
  const pos = new Float32Array(vertCount * 3), nrm = new Float32Array(vertCount * 3), col = new Float32Array(vertCount * 3), uv = new Float32Array(vertCount * 2);
  const mode = new Float32Array(vertCount), ao = new Float32Array(vertCount);
  for (let ir = 0; ir <= NR; ir++) {
    const fr = ir / NR;
    const rr = Math.pow(fr, 0.94);
    for (let is = 0; is < NS; is++) {
      const th = (is / NS) * TAU, rb = Rb(th);
      const x = Math.cos(th) * rb * rr, z = Math.sin(th) * rb * rr;
      const info = sampleTop(x, z), N = normalAt(x, z);
      const c = colorAt(x, z, info, N);
      const vi = ir * NS + is;
      pos[vi * 3] = p.cx + x; pos[vi * 3 + 1] = p.cy + info.h; pos[vi * 3 + 2] = p.cz + z;
      nrm[vi * 3] = N.x; nrm[vi * 3 + 1] = N.y; nrm[vi * 3 + 2] = N.z;
      col[vi * 3] = c[0]; col[vi * 3 + 1] = c[1]; col[vi * 3 + 2] = c[2];
      uv[vi * 2] = is / NS; uv[vi * 2 + 1] = rr;
      mode[vi] = 0; ao[vi] = 1;
    }
  }
  const idx = [];
  for (let ir = 0; ir < NR; ir++) for (let is = 0; is < NS; is++) {
    const is1 = (is + 1) % NS;
    const a = ir * NS + is, b = ir * NS + is1, c = (ir + 1) * NS + is, d = (ir + 1) * NS + is1;
    if (ir > 0) idx.push(a, b, c);
    idx.push(b, d, c);
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  topGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  topGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  topGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  topGeo.setAttribute('aMode', new THREE.BufferAttribute(mode, 1));
  topGeo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  topGeo.setIndex(idx);

  const group = new THREE.Group(); group.name = p.name;
  const mat = p.material || createTerrainMaterial();
  const topMesh = new THREE.Mesh(topGeo, mat);
  topMesh.layers.enable(1);
  group.add(topMesh);

  // ---- underside mesh ----
  const UR = p.underRings, US = p.underSegs;
  const uPos = new Float32Array((UR + 1) * US * 3), uNrm = new Float32Array((UR + 1) * US * 3), uCol = new Float32Array((UR + 1) * US * 3), uUv = new Float32Array((UR + 1) * US * 2);
  const uMode = new Float32Array((UR + 1) * US), uAO = new Float32Array((UR + 1) * US);
  for (let ir = 0; ir <= UR; ir++) {
    const s = ir / UR;
    for (let is = 0; is < US; is++) {
      const th = (is / US) * TAU, rb = Rb(th);
      const sins = Math.sin(Math.PI * Math.min(1, s));
      const lobe = 0.12 * Math.sin(3 * th + ph1 + s * 2.2) + 0.09 * Math.sin(5 * th + ph2 - s * 3.0) + 0.055 * Math.sin(9 * th + ph3 + s * 5.0);
      const nz = fbm2(Math.cos(th) * 2.3 + s * 5.0 + p.seed, Math.sin(th) * 2.3 - s * 3.1, 3, p.seed + 91) - 0.5;
      const rad = rb * Math.pow(1 - s, 0.6) * (1 + lobe * sins * 1.5 + nz * 0.42 * sins);
      // jagged hanging lobes
      const dTheta = 1 + 0.13 * Math.sin(4 * th + ph2 + 0.8) + 0.09 * Math.sin(7 * th + ph3 + 1.9) + 0.06 * Math.sin(11 * th + ph1);
      const y = -p.depth * Math.pow(s, 0.92) * (0.82 + 0.18 * s) - (dTheta - 1) * p.depth * 1.25 * Math.sin(Math.PI * Math.min(1, s * 0.96)) - nz * p.depth * 0.18 * Math.sin(Math.PI * s);
      const x = Math.cos(th) * rad + Math.cos(th + 1.2) * nz * rb * 0.12 * sins;
      const z = Math.sin(th) * rad + Math.sin(th + 1.2) * nz * rb * 0.12 * sins;
      const vi = ir * US + is;
      uPos[vi * 3] = p.cx + x; uPos[vi * 3 + 1] = p.cy + y - 0.02; uPos[vi * 3 + 2] = p.cz + z;
      uUv[vi * 2] = is / US; uUv[vi * 2 + 1] = s;
      // strata colour
      const band = 0.5 + 0.5 * Math.sin(y * 0.14 + Math.sin(th * 3 + s * 4) * 2.0 + p.seed);
      const band2 = 0.5 + 0.5 * Math.sin(y * 0.43 + th * 2.0 + p.seed * 2.3);
      let c = mix3(C.rockDark, C.rockMid, clamp(band * 0.6 + nz * 0.34 + 0.12, 0, 1));
      c = mix3(c, C.rockWarm, smoothstep(0.58, 0.92, band2) * 0.26);
      c = mul3(c, 0.8 + 0.22 * band2 + nz * 0.28);
      // moss / soil near the rim
      const mossW = (1 - smoothstep(0.0, 0.2, s + nz * 0.12));
      c = mix3(c, mul3(C.moss, 0.75 + 0.3 * band2), clamp(mossW * 0.9, 0, 1));
      const aoV = clamp(1.0 - Math.pow(s, 1.3) * 0.62 + nz * 0.12, 0.2, 1.0);
      uCol[vi * 3] = c[0]; uCol[vi * 3 + 1] = c[1]; uCol[vi * 3 + 2] = c[2];
      uMode[vi] = 1; uAO[vi] = aoV;
    }
  }
  const uIdx = [];
  for (let ir = 0; ir < UR; ir++) for (let is = 0; is < US; is++) {
    const is1 = (is + 1) % US;
    const a = ir * US + is, b = ir * US + is1, c = (ir + 1) * US + is, d = (ir + 1) * US + is1;
    uIdx.push(a, b, c, b, d, c);
  }
  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.BufferAttribute(uPos, 3));
  underGeo.setAttribute('aColor', new THREE.BufferAttribute(uCol, 3));
  underGeo.setAttribute('uv', new THREE.BufferAttribute(uUv, 2));
  underGeo.setAttribute('aMode', new THREE.BufferAttribute(uMode, 1));
  underGeo.setAttribute('aAO', new THREE.BufferAttribute(uAO, 1));
  underGeo.setIndex(uIdx);
  underGeo.computeVertexNormals();
  const underMesh = new THREE.Mesh(underGeo, mat);
  underMesh.layers.enable(1);
  group.add(underMesh);

  // ---- hanging rock spires under the island ----
  const spireMeshes = [];
  for (let k = 0; k < p.spires; k++) {
    const th = rnd() * TAU, s0 = 0.12 + rnd() * 0.34;
    const rb = Rb(th);
    const rad = rb * Math.pow(1 - s0, 0.6) * 0.82;
    const bx = p.cx + Math.cos(th) * rad, bz = p.cz + Math.sin(th) * rad;
    const by = p.cy - p.depth * Math.pow(s0, 0.92) * (0.82 + 0.18 * s0) + 8;
    const len = p.depth * (0.34 + rnd() * 0.42) * p.R / 170, baseR = p.R * (0.055 + rnd() * 0.055);
    const sg = makeSpireGeometry(bx, by, bz, baseR, len, rnd() * 100, p.seed + k * 7, mat);
    group.add(sg); spireMeshes.push(sg);
  }

  const info = {
    name: p.name, params: p, group, topMesh, underMesh, spires: spireMeshes, material: mat,
    Rb, sampleTop, normalAt, colorAt, rnd: rng(p.seed * 31337 + 5),
    toWorld(x, z, yLocal) { return V(p.cx + x, p.cy + yLocal, p.cz + z); },
    water: Rl ? { lake: Rl, river: p.river } : null,
  };
  // world sampler for tree placement
  info.worldHeightAt = (wx, wz) => {
    const lx = wx - p.cx, lz = wz - p.cz;
    if (Math.hypot(lx, lz) > Rb(Math.atan2(lz, lx))) return null;
    return p.cy + sampleTop(lx, lz).h;
  };
  return info;
}

function makeSpireGeometry(bx, by, bz, baseR, len, seed, seed2, mat) {
  const rings = 15, segs = 20, pos = [], col = [], uv = [], idx = [];
  const rr = rng(seed * 100 + 3);
  const leanX = (rr() - 0.5) * len * 0.28, leanZ = (rr() - 0.5) * len * 0.28;
  const ph = rr() * TAU;
  for (let ir = 0; ir <= rings; ir++) {
    const t = ir / rings, y = -len * Math.pow(t, 0.95);
    const rBase = baseR * Math.pow(1 - t, 0.78) * (1 + 0.18 * Math.sin(t * 9 + ph) * Math.sin(Math.PI * t));
    for (let is = 0; is < segs; is++) {
      const th = (is / segs) * TAU;
      const r = rBase * (1 + 0.16 * Math.sin(3 * th + t * 7 + ph) + 0.1 * Math.sin(5 * th - t * 5));
      const x = bx + Math.cos(th) * r + leanX * t * t, z = bz + Math.sin(th) * r + leanZ * t * t;
      pos.push(x, by + y + 6, z); uv.push(is / segs, t);
      const band = 0.5 + 0.5 * Math.sin(y * 0.2 + th * 2.0 + seed);
      let c = mix3(C.rockDark, C.rockMid, clamp(band * 0.8 + 0.15, 0, 1));
      c = mix3(c, C.moss, (1 - smoothstep(0.0, 0.16, t)) * 0.85);
      c = mul3(c, 0.55 + 0.45 * (1 - t * 0.5));
      col.push(c[0], c[1], c[2]);
    }
  }
  for (let ir = 0; ir < rings; ir++) for (let is = 0; is < segs; is++) {
    const is1 = (is + 1) % segs;
    const a = ir * segs + is, b = ir * segs + is1, c = (ir + 1) * segs + is, d = (ir + 1) * segs + is1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMode', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(0.85), 1));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.layers.enable(1);
  return m;
}

/* ================================================================== */
/*  Distant background peaks                                           */
/* ================================================================== */
export function createPeakCluster({ cx, cy = 0, cz, R, height, seed, material, volcano = false, rings = 34, segs = 62, peaks = 5, snow = 0.8, baseY = -95 }) {
  const rnd = rng(seed * 7917 + 3);
  const Rb = boundaryFn(R, seed, 0.85);
  const pkList = [];
  if (volcano) {
    pkList.push({ x: (rnd() - 0.5) * R * 0.06, z: (rnd() - 0.5) * R * 0.06, r: R * 0.64, h: height, main: true });
    for (let i = 0; i < Math.max(2, peaks - 2); i++) {
      const a = rnd() * TAU, d = R * (0.36 + rnd() * 0.28);
      pkList.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: R * (0.26 + rnd() * 0.16), h: height * (0.22 + rnd() * 0.2), main: false });
    }
  } else {
    pkList.push({ x: (rnd() - 0.5) * R * 0.08, z: (rnd() - 0.5) * R * 0.08, r: R * (0.44 + rnd() * 0.08), h: height, main: true });
    for (let i = 0; i < peaks; i++) {
      const a = (i / peaks) * TAU + (rnd() - 0.5) * 0.8 + seed * 0.37, d = R * (0.26 + rnd() * 0.34);
      pkList.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: R * (0.26 + rnd() * 0.2), h: height * (0.36 + rnd() * 0.34), main: false });
    }
    // extra minor needles
    for (let i = 0; i < 3; i++) {
      const a = rnd() * TAU, d = R * (0.1 + rnd() * 0.5);
      pkList.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: R * (0.14 + rnd() * 0.12), h: height * (0.22 + rnd() * 0.2), main: false });
    }
  }
  function heightAt(x, z) {
    let m = 0, env = 0;
    for (let i = 0; i < pkList.length; i++) {
      const pk = pkList[i]; const dx = x - pk.x, dz = z - pk.z; const d = Math.hypot(dx, dz) / pk.r;
      if (d < 1) {
        const base = Math.pow(1 - d, pk.main ? (volcano ? 1.5 : 1.28) : 1.34);
        const ridge = ridged2(dx * 0.0105 + seed * 3.1 + i * 5.7, dz * 0.0105 - seed * 1.7 + i * 2.3, 4, seed + 9 + i * 3);
        let c;
        if (volcano && pk.main) {
          const cr = Math.exp(-Math.pow(d / 0.115, 2)) * pk.h * 0.105;
          c = pk.h * base * (0.88 + 0.2 * ridge) - cr;
        } else {
          c = pk.h * base * (0.60 + 0.58 * ridge);
        }
        m += c; env += pk.h * Math.pow(1 - d, 1.05);
      }
    }
    const envK = clamp(env / (height * 0.62), 0, 1.15);
    m += (ridged2(x * 0.0072 + seed * 1.7, z * 0.0072 - seed * 1.1, 4, seed + 31) - 0.42) * height * 0.17 * envK;
    m += (fbm2(x * 0.02 + 4.0, z * 0.02 - 2.0, 3, seed + 47) - 0.5) * height * 0.08 * envK;
    return Math.max(0, m);
  }
  const pos = [], col = [], uv = [], mode = [], ao = [], idx = [];
  for (let ir = 0; ir <= rings; ir++) {
    const fr = Math.pow(ir / rings, 0.9);
    for (let is = 0; is < segs; is++) {
      const th = (is / segs) * TAU, rb = Rb(th);
      const x = Math.cos(th) * rb * fr, z = Math.sin(th) * rb * fr;
      let h = heightAt(x, z);
      h *= 1 - smoothstep(0.84, 1.0, fr) * 0.94;
      const yy = baseY + h;
      pos.push(cx + x, yy, cz + z);
      const elev = clamp(h / Math.max(height, 1), 0, 1.2);
      uv.push(volcano ? clamp(fr / 0.95, 0.0, 1.0) : elev, th / TAU + 0.5);
      mode.push(volcano ? 3.0 : 2.0);
      ao.push(1);
      const nb = fbm2(x * 0.011 + 3.1, z * 0.011 - 1.7, 3, seed + 41);
      const nr = ridged2(x * 0.014 + 1.1, z * 0.014 + 2.3, 3, seed + 57);
      let c;
      if (volcano) {
        c = mix3(C.basalt, C.ash, clamp(nb * 0.55 + (elev > 0.68 ? 0.2 : 0.0), 0, 1));
        c = mul3(c, 0.72 + 0.4 * nr);
      } else {
        c = mix3(C.peakRock, C.peakMid, clamp(nb * 0.9 + nr * 0.45 - 0.12, 0, 1));
        c = mul3(c, 0.74 + 0.42 * nr);
        const mossW = smoothstep(0.3, 0.62, nb) * (1 - smoothstep(0.25, 0.72, elev));
        c = mix3(c, C.peakMoss, mossW * 0.65);
        const snowNoise = 0.62 * nb + 0.38 * (1 - Math.abs(nr - 0.55) * 2.2);
        const sw = smoothstep(0.44, 0.68, elev + (snowNoise - 0.5) * 0.24) * snow;
        c = mix3(c, C.peakSnow, clamp(sw, 0, 1) * (0.72 + 0.26 * smoothstep(0.35, 0.8, elev)));
      }
      col.push(c[0], c[1], c[2]);
    }
  }
  for (let ir = 0; ir < rings; ir++) for (let is = 0; is < segs; is++) {
    const is1 = (is + 1) % segs;
    const a = ir * segs + is, b = ir * segs + is1, c = (ir + 1) * segs + is, d = (ir + 1) * segs + is1;
    if (ir > 0) idx.push(a, b, c);
    idx.push(b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMode', new THREE.Float32BufferAttribute(mode, 1));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(ao, 1));
  g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.position.set(0, 0, 0);
  const mainPk = pkList[0];
  mesh.userData = { volcano, cx, cz, topY: baseY + height * 0.9, R, baseY, height, craterX: cx + mainPk.x, craterZ: cz + mainPk.z };
  return mesh;
}
