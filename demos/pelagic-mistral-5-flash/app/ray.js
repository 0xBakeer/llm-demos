import * as THREE from './three.js';

/* ============================================================================
   Glasswing — a fictional celestial giant manta ray.
   Three.js r180 · Y up · swims toward +Z · viewed from +Z looking slightly down.
   Wingspan 7.8 (x = ±3.9) · nose z = 1.35 · tail curling to z ≈ -5.
   The group carries no transform; every motion happens inside the shaders.
   makeRay() returns { group, update(t) } with t in absolute seconds.
   ========================================================================== */

const smoothstepJS = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------ GLSL chunks ------------------------------ */

const GLSL_NOISE = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 srgb2lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 lin2srgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
`;

// Explicit sRGB palette (authored in sRGB, converted to linear only for
// lighting math, converted back before output).
const GLSL_PALETTE = `
const vec3 C_DEEP   = vec3(0.039, 0.071, 0.188); // midnight lapis
const vec3 C_LAPIS  = vec3(0.106, 0.227, 0.561); // lapis
const vec3 C_SAPPH  = vec3(0.086, 0.388, 0.722); // sapphire
const vec3 C_LAGOON = vec3(0.055, 0.561, 0.690); // lagoon blue
const vec3 C_TURQ   = vec3(0.122, 0.788, 0.769); // celestial turquoise
const vec3 C_MINT   = vec3(0.722, 1.000, 0.910); // luminous ice mint
const vec3 C_GOLD   = vec3(1.000, 0.788, 0.302); // golden accent
const vec3 C_PEARL  = vec3(0.933, 0.957, 0.949); // pearly white
const vec3 C_PEARL2 = vec3(0.624, 0.706, 0.800); // pearl shadow
`;

/* ------------------------------- body shaders ---------------------------- */

const BODY_VERT = `
uniform float uTime;
attribute float aSpan;
attribute float aSide;
attribute vec3 aTanU;
attribute vec3 aTanV;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;
varying float vSide;

void main() {
  vec3 p = position;
  float t = uTime;
  float s = abs(aSpan);
  float sgn = sign(aSpan);
  float v = uv.y;

  // gentle whole-body bob
  p.y += 0.030 * sin(t * 0.85);

  // wingbeat — undulation travelling root -> tip
  float ph = t * 1.7 - s * 2.35;
  float amp = 0.62 * pow(s, 1.7) + 0.10 * pow(s, 3.0) * sin(t * 0.63 - s * 1.1 + 1.7);
  float flap = amp * sin(ph);
  float damp = 0.62 * 1.7 * pow(s, 0.7)
             + 0.10 * (3.0 * pow(s, 2.0) * sin(t * 0.63 - s * 1.1 + 1.7)
             - 1.1 * pow(s, 3.0) * cos(t * 0.63 - s * 1.1 + 1.7));
  float dflap = damp * sin(ph) - 2.35 * amp * cos(ph);

  // chordwise feathering (twist), scaled by the local chord
  float chord = max(-aTanV.z, 0.001);
  float dchord = -2.4426 * pow(s, 0.18) - 0.76 * s;
  float tw = 0.20 * pow(s, 1.25) * cos(ph);
  float dtw = 0.20 * (1.25 * pow(s, 0.25) * cos(ph) + 2.35 * pow(s, 1.25) * sin(ph));
  float twistDisp = tw * (v - 0.40) * chord;
  float dtwistDs = dtw * (v - 0.40) * chord + tw * (v - 0.40) * dchord;
  float dtwistDv = tw * chord;

  // slow body pitch wave
  float bw = 0.030 * sin(t * 1.35 - v * 2.2) * exp(-4.0 * s * s);
  float dbwDs = bw * (-8.0 * s);
  float dbwDv = 0.030 * cos(t * 1.35 - v * 2.2) * (-2.2) * exp(-4.0 * s * s);

  float dy = flap + twistDisp + bw;
  float dyds = dflap + dtwistDs + dbwDs;
  float dydv = dtwistDv + dbwDv;
  p.y += dy;

  // exact animated normal: rest tangents + displacement gradient
  vec3 Tu = aTanU + vec3(0.0, dyds * sgn, 0.0);
  vec3 Tv = aTanV + vec3(0.0, dydv, 0.0);
  vec3 n = normalize(cross(Tu, Tv)) * aSide;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * n);
  vObjNormal = n;
  vObjPos = position;
  vUv = uv;
  vSide = aSide;
  gl_Position = projectionMatrix * mv;
}
`;

const BODY_FRAG = `
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;
varying float vSide;
` +
GLSL_NOISE +
GLSL_PALETTE +
`
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(-vViewPos);
  vec3 No = normalize(vObjNormal);
  vec3 p = vObjPos;
  float t = uTime;
  float v = vUv.y;
  float ax = abs(p.x);

  // pattern space with a slow domain warp
  vec2 q = vec2(p.x * 0.50, p.z * 0.85);
  float w1 = fbm(q * 0.9 + vec2(t * 0.030, -t * 0.022));
  float w2 = fbm(q * 0.9 + vec2(4.7, 2.3) - vec2(t * 0.024, t * 0.031));
  vec2 qw = q + 0.55 * vec2(w1 - 0.5, w2 - 0.5);
  float n1 = fbm(qw * 1.15);
  float n2 = fbm(qw * 2.60 + 11.0);
  float n3 = fbm(qw * 5.20 + 23.0);

  // ---- dorsal: marbled lapis / sapphire / lagoon / turquoise
  vec3 dorsal = mix(C_DEEP, C_LAPIS, smoothstep(0.20, 0.65, n1));
  dorsal = mix(dorsal, C_SAPPH, smoothstep(0.30, 0.72, n2) * 0.85);
  dorsal = mix(dorsal, C_LAGOON, smoothstep(0.48, 0.85, n1 * 0.55 + n2 * 0.45) * 0.75);
  float tipward = smoothstep(0.7, 3.5, ax);
  dorsal = mix(dorsal, C_TURQ, tipward * (0.25 + 0.35 * n3));
  dorsal *= 0.82 + 0.35 * smoothstep(0.0, 0.55, v);

  // flowing bioluminescent lines, drifting tailward
  float flow = p.z * 1.30 + 0.85 * sin(p.x * 0.75 + t * 0.45) + 1.7 * n1 + t * 0.30;
  float lines = pow(0.5 + 0.5 * sin(flow * 6.28318), 16.0);
  lines *= smoothstep(0.30, 1.20, ax) * (0.30 + 0.70 * n2);
  float goldMask = smoothstep(0.52, 0.85, fbm(qw * 1.6 + 21.0));
  dorsal += mix(C_MINT, C_GOLD, goldMask * 0.85) * lines * 1.15;

  // fine chordwise ribs near the trailing edge
  float ribs = pow(0.5 + 0.5 * sin(v * 42.0 + n2 * 5.0), 22.0);
  dorsal += C_MINT * ribs * smoothstep(0.45, 0.95, v) * 0.20;

  // ice-mint constellation points, two layers, gently twinkling
  vec2 gp = vec2(p.x * 1.9, p.z * 1.9) + 0.4 * vec2(w1, w2);
  vec2 id = floor(gp);
  vec2 f = fract(gp) - 0.5;
  float h = hash21(id);
  float d = length(f - (vec2(hash21(id + 1.7), hash21(id + 9.2)) - 0.5) * 0.66);
  float star = (1.0 - smoothstep(0.0, 0.075, d)) * step(0.40, h);
  float twk = 0.55 + 0.45 * sin(t * (1.1 + 2.2 * h) + h * 43.0);
  vec3 starCol = mix(C_MINT, C_GOLD, step(0.87, hash21(id + 3.3)));
  dorsal += starCol * star * twk * 1.6;
  dorsal += starCol * (1.0 - smoothstep(0.0, 0.20, d)) * step(0.40, h) * 0.10;

  vec2 gp2 = vec2(p.x * 4.1, p.z * 4.1) + 7.3;
  vec2 id2 = floor(gp2);
  vec2 f2 = fract(gp2) - 0.5;
  float h2 = hash21(id2 + 5.0);
  float dd2 = length(f2 - (vec2(hash21(id2 + 2.2), hash21(id2 + 8.8)) - 0.5) * 0.66);
  float star2 = (1.0 - smoothstep(0.0, 0.055, dd2)) * step(0.70, h2);
  dorsal += C_MINT * star2 * (0.5 + 0.5 * sin(t * 1.9 + h2 * 31.0)) * 0.9;

  // tiny speckle markings
  dorsal *= 0.94 + 0.12 * vnoise(p.xz * 22.0);

  // golden leading-edge accent
  float le = 1.0 - smoothstep(0.0, 0.06, v);
  dorsal = mix(dorsal, C_GOLD, le * smoothstep(0.10, 0.45, ax) * 0.50);
  dorsal += C_GOLD * le * le * 0.20;

  // ---- ventral: pearly white with gill slits and mouth
  vec3 vent = mix(C_PEARL2, C_PEARL, 0.45 + 0.55 * n1);
  float isVent = step(vSide, -0.5);
  float gx = ax;
  float gz = p.z + 0.030 * sin(p.x * 7.0);
  float gk = (gz - 0.18) / 0.105;
  float gf = abs(fract(gk) - 0.5);
  float gillBand = step(0.0, gk) * step(gk, 5.0)
                 * smoothstep(0.07, 0.13, gx) * (1.0 - smoothstep(0.36, 0.46, gx)) * isVent;
  float gill = (1.0 - smoothstep(0.04, 0.16, gf)) * gillBand;
  vent = mix(vent, C_DEEP * 0.55, gill * 0.85);
  vent += C_MINT * (1.0 - smoothstep(0.16, 0.24, gf)) * gillBand * 0.22;

  float mouth = smoothstep(0.60, 0.92, p.z) * (1.0 - smoothstep(0.24, 0.36, gx)) * isVent;
  vent = mix(vent, C_DEEP * 0.30, mouth * 0.92);
  vent += C_MINT * (1.0 - smoothstep(0.34, 0.44, gx)) * smoothstep(0.58, 0.78, p.z) * isVent * 0.12;

  // ---- blend dorsal / ventral by object-space normal
  float ventMix = 1.0 - smoothstep(-0.30, 0.20, No.y);
  vec3 base = mix(dorsal, vent, ventMix);

  // ---- lighting, computed in linear space, view-space lights
  vec3 col = srgb2lin(base);
  vec3 L1 = normalize(vec3(-0.35, 0.75, 0.55));  // key, upper front left
  vec3 L2 = normalize(vec3(0.55, -0.25, 0.45));  // cool fill, lower front right
  vec3 L3 = normalize(vec3(0.15, 0.35, -0.92));  // back rim
  float ld1 = max(dot(N, L1), 0.0);
  float ld2 = max(dot(N, L2), 0.0);
  float ld3 = max(dot(N, L3), 0.0);
  col *= 0.28 + 0.90 * ld1;
  col += srgb2lin(C_LAGOON) * ld2 * 0.16 * (0.35 + 0.65 * ventMix);
  vec3 H1 = normalize(L1 + V);
  float nh = max(dot(N, H1), 0.0);
  float spec = pow(nh, 140.0) * 0.85 + pow(nh, 16.0) * 0.10;
  col += vec3(1.0, 0.97, 0.90) * spec * (0.30 + 0.70 * (1.0 - ventMix));
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 rimCol = mix(srgb2lin(C_MINT), srgb2lin(C_GOLD), ventMix * 0.65);
  col += rimCol * fres * (0.30 + 0.70 * ld3) * 1.15;
  col += rimCol * ld3 * ld3 * fres * 0.90;

  // slow bioluminescent pulse travelling tailward
  float pulse = pow(0.5 + 0.5 * sin(p.z * 1.1 - t * 1.05 + n1 * 3.0), 8.0);
  col += srgb2lin(C_MINT) * pulse * 0.045 * (1.0 - ventMix);

  gl_FragColor = vec4(lin2srgb(col), 1.0);
}
`;

/* ---------------------------- appendage shaders -------------------------- */
/* Tail + cephalic fins, merged into one geometry, waved in the vertex shader. */

const APP_VERT = `
uniform float uTime;
attribute float aAmp;
attribute float aPhase;
attribute float aLen;
attribute float aSwish;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObjNormal;
varying vec2 vUv;
varying float vT;

void main() {
  vec3 p = position;
  float t = uTime;
  float aT = uv.x;
  float env = aT * aT;

  p.y += 0.030 * sin(t * 0.85);

  float w1 = sin(t * 1.7 - aT * 3.4 + aPhase);
  float w2 = sin(t * 1.1 - aT * 2.2 + aPhase * 1.7 + 1.3);
  p.y += aAmp * env * w1;
  p.x += aSwish * env * w2;

  // approximate normal tilt from the local bending slope
  float invLen = 1.0 / max(aLen, 0.001);
  float dyds = aAmp * (2.0 * aT * w1 - 3.4 * env * cos(t * 1.7 - aT * 3.4 + aPhase)) * invLen;
  float dxds = aSwish * (2.0 * aT * w2 - 2.2 * env * cos(t * 1.1 - aT * 2.2 + aPhase * 1.7 + 1.3)) * invLen;

  vec3 n = normal;
  float ax = -atan(dyds);
  float cx = cos(ax);
  float sx = sin(ax);
  n = vec3(n.x, n.y * cx - n.z * sx, n.y * sx + n.z * cx);
  float az = atan(dxds);
  float cz = cos(az);
  float sz = sin(az);
  n = vec3(n.x * cz - n.y * sz, n.x * sz + n.y * cz, n.z);
  n = normalize(n);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * n);
  vObjNormal = n;
  vUv = uv;
  vT = aT;
  gl_Position = projectionMatrix * mv;
}
`;

const APP_FRAG = `
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObjNormal;
varying vec2 vUv;
varying float vT;
` +
GLSL_NOISE +
GLSL_PALETTE +
`
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(-vViewPos);
  vec3 No = normalize(vObjNormal);
  float t = uTime;
  float a = vT;

  vec3 dorsal = mix(C_DEEP, C_LAPIS, smoothstep(0.0, 0.45, a));
  dorsal = mix(dorsal, C_SAPPH, smoothstep(0.25, 0.75, a) * 0.80);
  dorsal = mix(dorsal, C_LAGOON, smoothstep(0.60, 1.0, a) * 0.65);

  // energy dashes spiralling toward the tip
  float dash = pow(0.5 + 0.5 * sin(a * 46.0 - t * 2.4 + vUv.y * 12.566), 14.0);
  dorsal += C_MINT * dash * smoothstep(0.05, 0.35, a) * 0.55;

  // luminous spots
  vec2 gp = vec2(a * 24.0, vUv.y * 6.0);
  vec2 id = floor(gp);
  vec2 f = fract(gp) - 0.5;
  float h = hash21(id);
  float d = length(f - (vec2(hash21(id + 1.1), hash21(id + 4.4)) - 0.5) * 0.6);
  float spot = (1.0 - smoothstep(0.0, 0.10, d)) * step(0.45, h);
  dorsal += mix(C_MINT, C_GOLD, step(0.82, h)) * spot * (0.55 + 0.45 * sin(t * 2.1 + h * 25.0)) * 1.3;

  // golden tip
  dorsal = mix(dorsal, C_GOLD, smoothstep(0.90, 1.0, a) * 0.45);

  vec3 vent = mix(C_PEARL2, C_PEARL, 0.60);
  float ventMix = 1.0 - smoothstep(-0.25, 0.25, No.y);
  vec3 base = mix(dorsal, vent, ventMix);

  vec3 col = srgb2lin(base);
  vec3 L1 = normalize(vec3(-0.35, 0.75, 0.55));
  vec3 L3 = normalize(vec3(0.15, 0.35, -0.92));
  float ld1 = max(dot(N, L1), 0.0);
  float ld3 = max(dot(N, L3), 0.0);
  col *= 0.30 + 0.85 * ld1;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  vec3 rimCol = mix(srgb2lin(C_MINT), srgb2lin(C_GOLD), ventMix * 0.60);
  col += rimCol * fres * (0.35 + 0.65 * ld3) * 1.20;
  vec3 H1 = normalize(L1 + V);
  col += vec3(1.0, 0.97, 0.90) * pow(max(dot(N, H1), 0.0), 90.0) * 0.50;

  gl_FragColor = vec4(lin2srgb(col), 1.0);
}
`;

/* -------------------------------- eye shaders ---------------------------- */

const EYE_VERT = `
uniform float uTime;
attribute vec3 aCenter;
varying vec3 vN;
varying vec3 vV;
varying vec3 vOut;
varying vec3 vCenter;

void main() {
  vec3 p = position;
  float t = uTime;

  // match the head's subtle motion so the eyes stay seated in the skin
  float s = 0.115;
  float v = 0.075;
  float ph = t * 1.7 - s * 2.35;
  float dy = 0.62 * pow(s, 1.7) * sin(ph)
           + 0.20 * pow(s, 1.25) * cos(ph) * (v - 0.40) * 2.30
           + 0.030 * sin(t * 1.35 - v * 2.2) * exp(-4.0 * s * s)
           + 0.030 * sin(t * 0.85);
  p.y += dy;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  vN = normalize(normalMatrix * normal);
  vOut = normalize(position - aCenter);
  vCenter = aCenter;
  gl_Position = projectionMatrix * mv;
}
`;

const EYE_FRAG = `
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying vec3 vOut;
varying vec3 vCenter;
` +
GLSL_NOISE +
GLSL_PALETTE +
`
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(-vV);
  vec3 O = normalize(vOut);
  float side = sign(vCenter.x);
  vec3 gaze = normalize(vec3(side * 0.78, 0.26, 0.57));
  float d = dot(O, gaze);

  vec3 col = srgb2lin(mix(vec3(0.010, 0.020, 0.050), vec3(0.020, 0.060, 0.140), smoothstep(-0.3, 0.7, d)));
  float iris = smoothstep(0.40, 0.60, d) * (1.0 - smoothstep(0.78, 0.95, d));
  col += srgb2lin(C_MINT) * iris * (0.50 + 0.20 * sin(uTime * 1.6));
  col = mix(col, srgb2lin(vec3(0.004, 0.008, 0.020)), smoothstep(0.80, 0.97, d));

  vec3 L = normalize(vec3(-0.30, 0.80, 0.55));
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  col += vec3(1.0) * pow(nh, 300.0) * 2.2;
  col += vec3(0.65, 0.85, 1.0) * pow(nh, 36.0) * 0.12;

  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col += srgb2lin(C_MINT) * fres * 0.30;

  gl_FragColor = vec4(lin2srgb(col), 1.0);
}
`;

/* ----------------------------- background shaders ------------------------ */
/* View-space direction keeps the dome camera-centric under any group rotation. */

const BG_VERT = `
varying vec3 vDirV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDirV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const BG_FRAG = `
uniform float uTime;
varying vec3 vDirV;
` +
GLSL_NOISE +
`
void main() {
  vec3 d = normalize(vDirV);
  float up = d.y * 0.5 + 0.5;
  vec3 col = mix(vec3(0.006, 0.012, 0.035), vec3(0.016, 0.045, 0.105), smoothstep(0.0, 1.0, up));
  float fwd = smoothstep(0.10, 0.95, -d.z);
  col += vec3(0.010, 0.030, 0.055) * fwd * (0.60 + 0.40 * fbm(d.xy * 2.5 + vec2(uTime * 0.015, -uTime * 0.011)));
  float ca = fbm(d.xz * 3.5 + vec2(uTime * 0.020, uTime * 0.013));
  col += vec3(0.008, 0.022, 0.030) * smoothstep(0.55, 1.0, up) * ca;
  float vig = 1.0 - smoothstep(0.35, 1.25, length(d.xy));
  col *= 0.72 + 0.28 * vig;
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ---------------------------- geometry builders -------------------------- */

// Body + wings: one continuous parametric surface (top and bottom skins
// sharing the same planform), with rest tangents stored for exact animated
// normals in the vertex shader.
function buildBodyGeometry() {
  const NS = 144; // span stations
  const NC = 44;  // chord stations
  const HALF = 3.9;

  const zLE = (u) => 1.35 - 2.07 * Math.pow(Math.abs(u), 1.18); // leading edge
  const zTE = (u) => -1.15 + 0.38 * Math.pow(Math.abs(u), 2.0); // trailing edge
  const midY = (u) => -0.20 * Math.pow(Math.abs(u), 2.2) + 0.05 * Math.exp(-Math.pow(u / 0.35, 2));
  const thickH = (u) => {
    const a = Math.abs(u);
    return 0.42 * Math.exp(-Math.pow(a / 0.20, 2)) + 0.07 * Math.exp(-Math.pow(a / 0.70, 2)) + 0.008;
  };
  const thickS = (u, v) => {
    const a = Math.abs(u);
    const p = 0.38 + 0.42 * smoothstepJS(0.12, 0.55, a); // blunt head, thin wing edges
    const sv = Math.sin(Math.PI * Math.min(Math.max(v, 0), 1));
    return Math.pow(Math.max(sv, 0), p) * (1.0 - 0.30 * v);
  };

  const positions = [], uvs = [], spans = [], sides = [], tanUs = [], tanVs = [], indices = [];
  const grids = [];

  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const sideSign = sIdx === 0 ? 1 : -1;
    const g = [];
    for (let i = 0; i <= NS; i++) {
      const u = -1 + (2 * i) / NS;
      const x = HALF * u;
      const zl = zLE(u);
      const zt = zTE(u);
      const my = midY(u);
      const H = thickH(u);
      const row = [];
      for (let j = 0; j <= NC; j++) {
        const v = j / NC;
        const z = zl + (zt - zl) * v;
        const h = H * thickS(u, v);
        const y = my + sideSign * h;
        row.push([x, y, z]);
        positions.push(x, y, z);
        uvs.push((u + 1) * 0.5, v);
        spans.push(u);
        sides.push(sideSign);
      }
      g.push(row);
    }
    grids.push(g);
  }

  // rest tangents dP/du and dP/dv per vertex
  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const g = grids[sIdx];
    for (let i = 0; i <= NS; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(NS, i + 1);
      const du = (2 * (i1 - i0)) / NS;
      for (let j = 0; j <= NC; j++) {
        const j0 = Math.max(0, j - 1);
        const j1 = Math.min(NC, j + 1);
        const dv = (j1 - j0) / NC;
        const a = g[i1][j], b = g[i0][j], c = g[i][j1], d = g[i][j0];
        tanUs.push((a[0] - b[0]) / du, (a[1] - b[1]) / du, (a[2] - b[2]) / du);
        tanVs.push((c[0] - d[0]) / dv, (c[1] - d[1]) / dv, (c[2] - d[2]) / dv);
      }
    }
  }

  const stride = (NS + 1) * (NC + 1);
  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const base = sIdx * stride;
    const top = sIdx === 0;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NC; j++) {
        const a = base + i * (NC + 1) + j;
        const b = a + (NC + 1);
        if (top) indices.push(a, b, a + 1, b, b + 1, a + 1);
        else indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSpan', new THREE.Float32BufferAttribute(spans, 1));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  geo.setAttribute('aTanU', new THREE.Float32BufferAttribute(tanUs, 3));
  geo.setAttribute('aTanV', new THREE.Float32BufferAttribute(tanVs, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// Tail + cephalic fins, batched into a single geometry.
function buildAppendageGeometry() {
  const positions = [], normals = [], uvs = [], amps = [], phases = [], lens = [], swishes = [], indices = [];
  let vOffset = 0;

  function commit(local, mirror) {
    const base = vOffset;
    const sx = mirror ? -1 : 1;
    for (let i = 0; i < local.pos.length; i += 3) {
      positions.push(local.pos[i] * sx, local.pos[i + 1], local.pos[i + 2]);
      normals.push(local.nor[i] * sx, local.nor[i + 1], local.nor[i + 2]);
    }
    for (let i = 0; i < local.uv.length; i += 2) {
      uvs.push(local.uv[i], local.uv[i + 1]);
    }
    const count = local.pos.length / 3;
    for (let i = 0; i < count; i++) {
      amps.push(local.amp);
      phases.push(local.phase);
      lens.push(local.len);
      swishes.push(local.swish);
    }
    for (let i = 0; i < local.idx.length; i += 3) {
      if (mirror) indices.push(base + local.idx[i], base + local.idx[i + 2], base + local.idx[i + 1]);
      else indices.push(base + local.idx[i], base + local.idx[i + 1], base + local.idx[i + 2]);
    }
    vOffset += count;
  }

  function addTube(pointArr, opts) {
    const segs = opts.segs || 96;
    const radial = opts.radial || 8;
    const flattenY = opts.flattenY === undefined ? 1.0 : opts.flattenY;
    const curve = new THREE.CatmullRomCurve3(pointArr.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    curve.arcLengthDivisions = 600;
    const frames = curve.computeFrenetFrames(segs, false);
    const len = curve.getLength();
    const local = {
      pos: [], nor: [], uv: [], idx: [],
      amp: opts.amp || 0, phase: opts.phase || 0, len, swish: opts.swish || 0,
    };
    for (let i = 0; i <= segs; i++) {
      const tt = i / segs;
      const P = curve.getPointAt(tt);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = opts.radius(tt);
      for (let j = 0; j <= radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const dx = N.x * cs + B.x * sn;
        const dy = N.y * cs + B.y * sn;
        const dz = N.z * cs + B.z * sn;
        local.pos.push(P.x + dx * r, P.y + dy * r * flattenY, P.z + dz * r);
        const nx = dx, ny = dy / Math.max(flattenY, 0.001), nz = dz;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        local.nor.push(nx / nl, ny / nl, nz / nl);
        local.uv.push(tt, j / radial);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        local.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    commit(local, false);
    if (opts.mirror) commit(local, true);
  }

  // long curling tapered tail, base buried in the body, tip curling to z ≈ -5
  addTube([
    [0.00, 0.02, -0.85],
    [0.00, 0.05, -1.60],
    [0.04, 0.03, -2.40],
    [0.10, -0.06, -3.20],
    [0.10, -0.22, -3.90],
    [0.02, -0.42, -4.50],
    [-0.10, -0.58, -4.85],
    [-0.22, -0.62, -4.95],
    [-0.30, -0.55, -4.85],
  ], {
    segs: 110, radial: 8, flattenY: 0.85,
    radius: (t) => 0.105 * Math.pow(1 - t, 0.75) + 0.004,
    amp: 0.10, swish: 0.17, phase: 0.0,
  });

  // curved cephalic fins (right side built, left side mirrored)
  addTube([
    [0.42, -0.05, 0.92],
    [0.58, -0.02, 1.04],
    [0.68, 0.00, 1.16],
    [0.66, 0.02, 1.27],
    [0.55, 0.03, 1.34],
  ], {
    segs: 36, radial: 7, flattenY: 0.70, mirror: true,
    radius: (t) => 0.085 * Math.pow(1 - t, 0.6) + 0.012,
    amp: 0.030, swish: 0.0, phase: 0.0,
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aAmp', new THREE.Float32BufferAttribute(amps, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setAttribute('aLen', new THREE.Float32BufferAttribute(lens, 1));
  geo.setAttribute('aSwish', new THREE.Float32BufferAttribute(swishes, 1));
  geo.setIndex(indices);
  return geo;
}

// Two eyes merged into one geometry; aCenter drives the gaze direction.
function buildEyesGeometry() {
  const positions = [], normals = [], centers = [], indices = [];
  let vOff = 0;
  const R = 0.075;
  for (const side of [1, -1]) {
    const cx = 0.42 * side, cy = 0.07, cz = 1.20;
    const g = new THREE.SphereGeometry(R, 20, 14);
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const idx = g.index;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i) + cx, pos.getY(i) + cy, pos.getZ(i) + cz);
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      centers.push(cx, cy, cz);
    }
    for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + vOff);
    vOff += pos.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aCenter', new THREE.Float32BufferAttribute(centers, 3));
  geo.setIndex(indices);
  return geo;
}

/* --------------------------------- factory ------------------------------- */

export function makeRay() {
  const group = new THREE.Group();
  group.name = 'GlasswingManta';

  // one shared clock uniform for every material
  const uTime = { value: 0 };

  const body = new THREE.Mesh(
    buildBodyGeometry(),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
      side: THREE.DoubleSide,
    })
  );
  body.name = 'body';
  body.frustumCulled = false; // vertices move in the shader
  group.add(body);

  const appendages = new THREE.Mesh(
    buildAppendageGeometry(),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: APP_VERT,
      fragmentShader: APP_FRAG,
      side: THREE.DoubleSide,
    })
  );
  appendages.name = 'appendages';
  appendages.frustumCulled = false;
  group.add(appendages);

  const eyes = new THREE.Mesh(
    buildEyesGeometry(),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: EYE_VERT,
      fragmentShader: EYE_FRAG,
    })
  );
  eyes.name = 'eyes';
  eyes.frustumCulled = false;
  group.add(eyes);

  // dark blue background dome (remove via group.getObjectByName('bg') if unwanted)
  const bg = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    })
  );
  bg.name = 'bg';
  bg.renderOrder = -1000;
  bg.frustumCulled = false;
  group.add(bg);

  function update(t) {
    uTime.value = t;
  }

  return { group, update };
}
