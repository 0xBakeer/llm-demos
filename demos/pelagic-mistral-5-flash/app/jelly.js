import * as THREE from './three.js';

// ---------------------------------------------------------------------------
// Ember Veil — a luminous vermilion / tangerine / rose glass jellyfish.
//
// makeJelly() returns { group, update(t) } where t is absolute seconds.
// The caller owns the group transform, lighting, and the navy background.
// All shading is unlit custom GLSL with explicit sRGB colors, no assets.
// 7 draw calls, ~44k triangles. Hero view: slightly below the bell at +Z.
//
// Bell: crown y=2.28, scalloped rim y=0.76 at r=1.52, max width 3.5 near
// y=1.25, tentacles trail to y=-2.75.
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;

function smoothstep01(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rest-pose bell surface (t=0, pulse=0). Mirrors the base profile in GLSL.
// u: 0..1 around, v: 0 crown (y=2.28) .. 1 rim (y=0.76, r=1.52).
function bellRest(u, v) {
  const r =
    1.90 *
    Math.pow(Math.sin(v * Math.PI * 0.5), 0.85) *
    (1 - 0.20 * smoothstep01(0.7, 1.0, v));
  const y = 2.28 - 1.52 * Math.pow(v, 1.35);
  const a = u * TAU;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

// ---------------------------------------------------------------------------
// Shared GLSL: uniforms + the animated bell surface. Every component that
// touches the bell (dome, rim tube, ribs, speckles, tentacle roots) evaluates
// these same functions, so the whole animal pulses as one organism.
// ---------------------------------------------------------------------------

const GLSL_COMMON = /* glsl */ `
uniform float uTime;
uniform float uPulse;

#define JPI 3.141592653589793
#define JTAU 6.283185307179586

// Ember Veil bell surface. u: 0..1 around, v: 0 crown .. 1 scalloped rim.
vec3 bellPoint(float u, float v) {
  float t = uTime;
  float vc = clamp(v, 0.0, 1.0);
  float ang = u * JTAU;

  // base profile: crown 2.28, rim 0.76 @ r=1.52, max width 3.5 near y=1.25
  float r = 1.90 * pow(sin(vc * JPI * 0.5), 0.85) * (1.0 - 0.20 * smoothstep(0.7, 1.0, vc));
  float y = 2.28 - 1.52 * pow(vc, 1.35);

  // organic undulating scallops, fading in toward the rim
  float sc = smoothstep(0.55, 1.0, vc);
  float w1 = sin(ang * 16.0 + t * 1.15 + vc * 2.5);
  float w2 = sin(ang * 16.0 - t * 0.73 + 1.7 + vc * 4.0);
  r += sc * (0.050 * w1 + 0.022 * w2) * (0.55 + 0.45 * uPulse);
  y += sc * 0.040 * sin(ang * 16.0 + t * 1.15 + 1.2);

  // swimming pulse: rim contracts inward and lifts
  float pc = smoothstep(0.12, 1.0, vc);
  r *= 1.0 - 0.06 * uPulse * pc;
  y += 0.10 * uPulse * pc * pc;

  // contraction wave traveling crown -> rim
  r += 0.014 * sin(vc * 7.0 - t * 3.4) * smoothstep(0.05, 0.4, vc) * (0.35 + 0.65 * uPulse);

  // idle breathing
  r += 0.012 * sin(t * 0.9 + vc * 5.0 + ang * 3.0) * smoothstep(0.08, 0.9, vc);
  y += 0.008 * sin(t * 0.7 + ang * 2.0 + vc * 3.0) * smoothstep(0.2, 1.0, vc);

  return vec3(r * cos(ang), y, r * sin(ang));
}

vec3 bellNormal(float u, float v) {
  float e = 0.008;
  float vc = clamp(v, 0.02, 0.995);
  vec3 p = bellPoint(u, vc);
  vec3 pu = bellPoint(u + e, vc);
  vec3 pv = bellPoint(u, vc + e);
  vec3 n = cross(pu - p, pv - p);
  float nl = length(n);
  n = nl > 1e-6 ? n / nl : vec3(0.0, 1.0, 0.0);
  vec3 outward = normalize(vec3(p.x, p.y - 1.05, p.z) + vec3(1e-5));
  return dot(n, outward) < 0.0 ? -n : n;
}
`;

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
`;

// ---------------------------------------------------------------------------
// Bell dome — translucent glass, normal blending, double sided.
// ---------------------------------------------------------------------------

const BELL_VS = /* glsl */ `
attribute vec2 aUv;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;

void main() {
  vec3 p = bellPoint(aUv.x, aUv.y);
  vec3 n = bellNormal(aUv.x, aUv.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * n);
  vUv = aUv;
  gl_Position = projectionMatrix * mv;
}
`;

const BELL_FS = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;

void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(-vViewPos);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.4);

  float v = vUv.y;
  float ang = vUv.x * JTAU;

  // explicit sRGB palette
  vec3 cVermilion = vec3(1.00, 0.23, 0.11);
  vec3 cTangerine = vec3(1.00, 0.55, 0.13);
  vec3 cRose      = vec3(1.00, 0.37, 0.48);
  vec3 cGold      = vec3(1.00, 0.90, 0.68);
  vec3 cChampagne = vec3(1.00, 0.96, 0.84);

  // crown -> rim gradient
  vec3 base = mix(cVermilion, cTangerine, smoothstep(0.0, 0.55, v));
  base = mix(base, cRose, smoothstep(0.5, 1.0, v));

  // organic tissue mottling
  float tis = fbm2(vec2(vUv.x * 36.0, v * 10.0) + vec2(uTime * 0.04, -uTime * 0.03));
  base *= 0.82 + 0.36 * tis;

  // fine veins running along the meridians
  float veinWarp = fbm2(vec2(vUv.x * 60.0, v * 5.0 - uTime * 0.06));
  float veins = pow(abs(sin(ang * 40.0 + veinWarp * 7.0)), 20.0);
  float veinMask = smoothstep(0.12, 0.35, v) * (1.0 - smoothstep(0.8, 0.98, v));
  base += vec3(1.0, 0.72, 0.50) * veins * veinMask * 0.30;

  // faint concentric growth rings
  float rings = pow(abs(sin(v * 42.0 + tis * 3.0)), 30.0);
  base += cRose * rings * 0.10 * smoothstep(0.2, 0.6, v);

  // champagne-gold rim band
  float rim = smoothstep(0.90, 0.995, v);
  float rimWave = 0.75 + 0.25 * sin(ang * 16.0 + uTime * 1.15);

  vec3 col = base * (0.50 + 0.50 * fres);
  col += cGold * fres * 0.55;
  col += cChampagne * rim * rimWave * (0.90 + 0.70 * fres);

  if (!front) {
    // subumbrella: denser rose-vermilion with radial muscle hints
    float muscle = pow(abs(sin(ang * 24.0)), 30.0) * smoothstep(0.45, 0.95, v);
    vec3 inner = base * vec3(1.0, 0.80, 0.85) + cRose * 0.22;
    inner += vec3(1.0, 0.65, 0.55) * muscle * 0.18;
    col = mix(col, inner + cGold * fres * 0.35, 0.55);
  }

  col *= 0.92 + 0.16 * uPulse;

  float alpha = 0.14 + 0.42 * fres + 0.40 * rim;
  alpha *= 0.90 + 0.10 * sin(uTime * 0.8 + v * 6.0);
  if (!front) alpha *= 1.15;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
}
`;

// ---------------------------------------------------------------------------
// Champagne-gold rim — thin glowing tube following the scalloped rim.
// ---------------------------------------------------------------------------

const RIM_VS = /* glsl */ `
attribute float aU;
attribute float aCross;
varying float vU;
varying float vCross;

void main() {
  float e = 0.004;
  vec3 c = bellPoint(aU, 1.0);
  vec3 t = normalize(bellPoint(aU + e, 1.0) - bellPoint(aU - e, 1.0) + vec3(1e-6));
  vec3 rad = normalize(vec3(c.x, 0.0, c.z) + vec3(1e-5));
  vec3 b = normalize(cross(t, rad) + vec3(1e-6));
  vec3 n2 = normalize(cross(b, t) + vec3(1e-6));
  float tubeR = 0.016 * (1.0 + 0.25 * uPulse);
  vec3 p = c + (cos(aCross) * n2 + sin(aCross) * b) * tubeR;
  vU = aU;
  vCross = aCross;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIM_FS = /* glsl */ `
varying float vU;
varying float vCross;

void main() {
  vec3 gold = vec3(1.00, 0.93, 0.74);
  vec3 champagne = vec3(1.00, 0.98, 0.88);
  float around = 0.5 + 0.5 * sin(vU * JTAU * 8.0 - uTime * 2.2);
  float top = 0.5 + 0.5 * cos(vCross);
  vec3 col = mix(gold, champagne, top) * (0.80 + 0.50 * around) * (0.85 + 0.35 * uPulse);
  float alpha = (0.30 + 0.45 * top) * (0.70 + 0.30 * around);
  gl_FragColor = vec4(col, alpha);
}
`;

// ---------------------------------------------------------------------------
// Meridian ribs — 48 luminous radial canals with fine vein branches.
// ---------------------------------------------------------------------------

const RIB_VS = /* glsl */ `
attribute vec2 aUv;
attribute float aPhase;
attribute float aKind;
varying float vV;
varying float vPhase;
varying float vKind;

void main() {
  // inset slightly: subumbrellar radial canals
  vec3 p = bellPoint(aUv.x, aUv.y) - bellNormal(aUv.x, aUv.y) * 0.010;
  vV = aUv.y;
  vPhase = aPhase;
  vKind = aKind;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIB_FS = /* glsl */ `
varying float vV;
varying float vPhase;
varying float vKind;

void main() {
  vec3 gold = vec3(1.00, 0.87, 0.62);
  vec3 rose = vec3(1.00, 0.45, 0.55);
  vec3 col = mix(gold, rose, smoothstep(0.1, 0.9, vV));
  float travel = 0.5 + 0.5 * sin(vV * 9.0 - uTime * 3.0 + vPhase * JTAU);
  float ends = smoothstep(0.03, 0.12, vV) * (1.0 - smoothstep(0.93, 1.0, vV));
  float alpha = (0.20 + 0.50 * travel) * ends;
  if (vKind > 0.5) alpha *= 0.30;
  alpha *= 0.80 + 0.40 * uPulse;
  gl_FragColor = vec4(col * (0.70 + 0.60 * travel), alpha);
}
`;

// ---------------------------------------------------------------------------
// Pearlescent speckles on the dome.
// ---------------------------------------------------------------------------

const SPK_VS = /* glsl */ `
attribute vec2 aUv;
attribute float aPhase;
attribute float aSize;
attribute float aHue;
varying float vTwinkle;
varying float vHue;
varying float vFres;

void main() {
  vec3 n = bellNormal(aUv.x, aUv.y);
  vec3 p = bellPoint(aUv.x, aUv.y) + n * 0.012;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 nv = normalize(normalMatrix * n);
  vec3 vv = normalize(-mv.xyz);
  vFres = pow(clamp(1.0 - abs(dot(nv, vv)), 0.0, 1.0), 2.0);
  vTwinkle = 0.5 + 0.5 * sin(uTime * (1.5 + aPhase * 2.5) + aPhase * JTAU * 3.0);
  vHue = aHue;
  gl_PointSize = aSize * (60.0 / max(0.1, -mv.z)) * (0.7 + 0.6 * vTwinkle);
  gl_Position = projectionMatrix * mv;
}
`;

const SPK_FS = /* glsl */ `
varying float vTwinkle;
varying float vHue;
varying float vFres;

void main() {
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(pc);
  float soft = smoothstep(0.5, 0.05, d);
  vec3 cA = vec3(1.00, 0.95, 0.85); // champagne pearl
  vec3 cB = vec3(1.00, 0.62, 0.72); // rose pearl
  vec3 cC = vec3(0.75, 0.90, 1.00); // cool pearl
  vec3 col = mix(cA, cB, vHue);
  col = mix(col, cC, vFres * 0.60);
  float alpha = soft * (0.25 + 0.75 * vTwinkle) * (0.40 + 0.60 * vFres);
  gl_FragColor = vec4(col, alpha);
}
`;

// ---------------------------------------------------------------------------
// Internal glowing radial organs + central stomach.
// ---------------------------------------------------------------------------

const ORG_VS = /* glsl */ `
attribute float aPhase;
attribute float aS;
attribute float aW;
attribute float aKind;
varying float vS;
varying float vW;
varying float vKind;
varying float vPhase;

void main() {
  vec3 p = position;
  float t = uTime;
  float ph = aPhase * JTAU;
  if (aKind < 0.5) {
    // frilly radial organ ribbon: swirl, breathe, flutter
    float ang = atan(p.z, p.x);
    float rad = length(p.xz);
    ang += 0.06 * sin(t * 0.6 + ph) + 0.10 * uPulse * sin(aS * 3.0 - t * 3.0);
    rad *= 1.0 + 0.05 * sin(t * 1.1 + ph + aS * 4.0) + 0.06 * uPulse;
    p.x = rad * cos(ang);
    p.z = rad * sin(ang);
    p.y += 0.03 * sin(t * 0.9 + ph + aS * 5.0);
    p.y += aW * 0.02 * sin(aS * 24.0 + t * 3.0 + ph);
  } else {
    // stomach: heartbeat pulse around its own center
    vec3 ctr = vec3(0.0, 1.62, 0.0);
    float s = 1.0 + 0.10 * uPulse + 0.03 * sin(t * 2.0);
    p = ctr + (p - ctr) * s;
    p.y += 0.02 * sin(t * 1.3);
  }
  vS = aS;
  vW = aW;
  vKind = aKind;
  vPhase = aPhase;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const ORG_FS = /* glsl */ `
varying float vS;
varying float vW;
varying float vKind;
varying float vPhase;

void main() {
  vec3 gold = vec3(1.00, 0.85, 0.55);
  vec3 rose = vec3(1.00, 0.42, 0.50);
  vec3 col;
  float alpha;
  if (vKind < 0.5) {
    float edge = pow(abs(vW), 2.0);
    col = mix(gold, rose, clamp(edge * 0.8 + 0.2 * sin(vPhase * JTAU), 0.0, 1.0));
    float bands = 0.6 + 0.4 * sin(vS * 18.0 - uTime * 2.5 + vPhase * JTAU);
    col *= bands;
    alpha = (0.30 + 0.35 * edge) * (0.55 + 0.45 * bands);
    alpha *= 0.70 + 0.60 * uPulse;
    alpha *= smoothstep(0.0, 0.15, vS) * (1.0 - smoothstep(0.85, 1.0, vS));
  } else {
    col = mix(vec3(1.00, 0.90, 0.70), rose, 0.35);
    alpha = 0.50 + 0.40 * uPulse;
  }
  gl_FragColor = vec4(col * (0.90 + 0.50 * uPulse), clamp(alpha, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------
// Oral arms — 6 twisting, frilled coral-pink silk ribbons.
// ---------------------------------------------------------------------------

const ARM_VS = /* glsl */ `
attribute float aS;
attribute float aW;
attribute float aPhase;
attribute float aAng;
varying float vS;
varying float vW;
varying float vPhase;
varying vec3 vNormalV;
varying vec3 vViewPos;

// twisting centerline of one oral arm
vec3 armCenter(float s, float ang, float ph) {
  float t = uTime;
  float sway = 0.55 + 0.45 * uPulse;
  float rad = 0.10 + 0.60 * pow(s, 1.4) + 0.05 * sin(t * 0.5 + ph) * s;
  float a = ang + 0.55 * s + 0.20 * sin(t * 0.55 + s * 3.5 + ph) * s * sway;
  float y = 0.96 - s * 2.45;
  y += 0.10 * sin(s * 5.0 - t * 1.7 + ph) * s * sway;
  y += 0.07 * uPulse * sin(s * 3.0 - t * 4.2 + ph * 0.7) * s;
  y += 0.05 * uPulse * (1.0 - s);
  return vec3(rad * cos(a), y, rad * sin(a));
}

void main() {
  float s = aS;
  float ph = aPhase * JTAU;
  float e = 0.01;
  vec3 c = armCenter(s, aAng, ph);
  vec3 c1 = armCenter(min(s + e, 1.0), aAng, ph);
  vec3 c0 = armCenter(max(s - e, 0.0), aAng, ph);
  vec3 T = normalize(c1 - c0 + vec3(1e-6));
  vec3 ref = normalize(vec3(c.x, 0.0, c.z) + vec3(1e-5));
  vec3 side0 = normalize(cross(T, ref) + vec3(1e-6));
  vec3 up0 = normalize(cross(side0, T) + vec3(1e-6));

  // silk-ribbon twist along the arm
  float twist = s * 5.0 + uTime * 0.9 + ph;
  float ct = cos(twist);
  float st = sin(twist);
  vec3 side = side0 * ct + up0 * st;
  vec3 nrm = up0 * ct - side0 * st;

  // width profile with frilled, crinkled edges
  float halfW = 0.030 + 0.21 * pow(sin(s * JPI), 0.75);
  halfW *= 1.0 - 0.85 * smoothstep(0.8, 1.0, s);
  halfW *= 1.0 + 0.16 * sin(s * 38.0 - uTime * 2.6 + ph * 3.0) * smoothstep(0.12, 0.45, s);
  float crinkle = 0.035 * sin(s * 30.0 + uTime * 2.2 + ph * 2.0) * pow(abs(aW), 3.0) * smoothstep(0.08, 0.35, s);

  vec3 p = c + side * (aW * halfW) + nrm * crinkle;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * nrm);
  vS = s;
  vW = aW;
  vPhase = aPhase;
  gl_Position = projectionMatrix * mv;
}
`;

const ARM_FS = /* glsl */ `
varying float vS;
varying float vW;
varying float vPhase;
varying vec3 vNormalV;
varying vec3 vViewPos;

void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(-vViewPos);
  if (!gl_FrontFacing) N = -N;
  float fres = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 2.0);

  // explicit sRGB palette: saturated coral pink silk
  vec3 deepCoral = vec3(0.83, 0.13, 0.28);
  vec3 coral     = vec3(1.00, 0.31, 0.43);
  vec3 edgePink  = vec3(1.00, 0.64, 0.72);

  float edge = pow(abs(vW), 3.0);
  vec3 col = mix(deepCoral, coral, smoothstep(0.0, 0.35, vS));
  col = mix(col, edgePink, edge * 0.75);

  // traveling sheen bands down the ribbon
  float band = 0.5 + 0.5 * sin(vS * 14.0 - uTime * 2.2 + vPhase * JTAU);
  col += edgePink * band * 0.16;

  // crinkled silk veins
  float warp = fbm2(vec2(vS * 8.0 + vPhase * 13.0, vW * 2.0 + uTime * 0.05));
  float vein = pow(abs(sin(vS * 55.0 + warp * 9.0)), 14.0);
  col += edgePink * vein * (0.15 + 0.35 * edge);

  col *= 0.85 + 0.35 * fres;
  col *= 0.92 + 0.14 * uPulse;

  float alpha = 0.34 + 0.30 * fres + 0.28 * edge;
  alpha *= smoothstep(0.0, 0.07, vS) * (1.0 - smoothstep(0.88, 1.0, vS));
  alpha *= 0.90 + 0.10 * sin(uTime * 0.9 + vPhase * JTAU);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

// ---------------------------------------------------------------------------
// Filament tentacles — 80 fine sinuous gold/peach/pink filaments, rooted
// exactly on the animated rim, drawn as camera-facing billboard ribbons.
// ---------------------------------------------------------------------------

const TENT_VS = /* glsl */ `
attribute float aRootU;
attribute float aS;
attribute float aSide;
attribute float aPhase;
attribute float aLen;
attribute float aWidth;
varying float vS;
varying float vPhase;
varying float vSide;

// one sinuous filament, rooted exactly on the animated rim
vec3 tentPoint(float rootU, float s, float ph, float len) {
  float t = uTime;
  vec3 root = bellPoint(rootU, 1.0);
  vec3 p = root;
  p.y -= s * len;

  float amp = 0.13 * pow(s, 1.3);
  p.x += amp * sin(s * 5.5 - t * 1.6 + ph);
  p.z += amp * cos(s * 4.7 - t * 1.35 + ph * 1.3);

  // slow global sway
  p.x += 0.05 * sin(t * 0.4 + ph) * s;
  p.z += 0.05 * cos(t * 0.33 + ph * 1.7) * s;

  // pulse-synced compression wave trailing down
  p.y += 0.12 * uPulse * sin(s * 3.5 - t * 4.5 + ph * 0.5) * s;

  // gentle outward drift following the bell flare
  vec2 rad = normalize(root.xz + vec2(1e-5));
  p.xz += rad * 0.06 * s * (0.5 + 0.5 * sin(t * 0.5 + ph));

  // tip curl
  p.x += 0.08 * pow(s, 6.0) * sin(ph * 3.0 + t * 0.8);
  return p;
}

void main() {
  float s = aS;
  float ph = aPhase * JTAU;
  vec3 p = tentPoint(aRootU, s, ph, aLen);
  float e = 0.008;
  vec3 p1 = tentPoint(aRootU, min(s + e, 1.0), ph, aLen);
  vec3 p0 = tentPoint(aRootU, max(s - e, 0.0), ph, aLen);
  vec3 T = normalize(p1 - p0 + vec3(1e-6));

  // camera-facing billboard ribbon in view space
  vec4 mvC = modelViewMatrix * vec4(p, 1.0);
  vec4 mvT = modelViewMatrix * vec4(p + T * 0.02, 1.0);
  vec3 tView = normalize(mvT.xyz - mvC.xyz + vec3(1e-6));
  vec3 viewDir = normalize(-mvC.xyz + vec3(1e-6));
  vec3 side = cross(tView, viewDir);
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);

  float w = aWidth * (1.0 - 0.65 * s);
  vec3 mvPos = mvC.xyz + side * (aSide * w);

  vS = s;
  vPhase = aPhase;
  vSide = aSide;
  gl_Position = projectionMatrix * vec4(mvPos, 1.0);
}
`;

const TENT_FS = /* glsl */ `
varying float vS;
varying float vPhase;
varying float vSide;

void main() {
  // explicit sRGB palette: gold -> peach -> pink along the filament
  vec3 gold  = vec3(1.00, 0.82, 0.58);
  vec3 peach = vec3(1.00, 0.62, 0.45);
  vec3 pink  = vec3(1.00, 0.48, 0.62);
  vec3 col = mix(gold, peach, smoothstep(0.0, 0.5, vS));
  col = mix(col, pink, smoothstep(0.5, 1.0, vS));

  float shimmer = 0.55 + 0.45 * sin(vS * 12.0 - uTime * 2.6 + vPhase * JTAU);
  float core = 1.0 - vSide * vSide; // soft across the ribbon width
  float tipFade = 1.0 - smoothstep(0.75, 1.0, vS);
  float rootFade = smoothstep(0.0, 0.04, vS);
  float alpha = core * tipFade * rootFade * (0.35 + 0.45 * shimmer);
  alpha *= 0.85 + 0.30 * uPulse;
  gl_FragColor = vec4(col * (0.80 + 0.50 * shimmer), alpha);
}
`;

// ---------------------------------------------------------------------------
// Geometry builders — everything batched into one buffer per component.
// ---------------------------------------------------------------------------

function buildBellGeometry(radialSegs = 192, heightSegs = 64) {
  const geo = new THREE.BufferGeometry();
  const vertCount = (radialSegs + 1) * (heightSegs + 1);
  const pos = new Float32Array(vertCount * 3);
  const aUv = new Float32Array(vertCount * 2);
  const index = [];
  let p = 0;
  let q = 0;
  for (let j = 0; j <= heightSegs; j++) {
    const v = j / heightSegs;
    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const rest = bellRest(u, v);
      pos[p++] = rest[0];
      pos[p++] = rest[1];
      pos[p++] = rest[2];
      aUv[q++] = u;
      aUv[q++] = v;
    }
  }
  for (let j = 0; j < heightSegs; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * (radialSegs + 1) + i;
      const b = a + radialSegs + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aUv', new THREE.BufferAttribute(aUv, 2));
  geo.setIndex(index);
  return geo;
}

function buildRimGeometry(uSegs = 192, crossSegs = 8) {
  const geo = new THREE.BufferGeometry();
  const vertCount = (uSegs + 1) * (crossSegs + 1);
  const pos = new Float32Array(vertCount * 3);
  const aU = new Float32Array(vertCount);
  const aCross = new Float32Array(vertCount);
  const index = [];
  let p = 0;
  let k = 0;
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const rest = bellRest(u, 1.0);
    for (let j = 0; j <= crossSegs; j++) {
      pos[p++] = rest[0];
      pos[p++] = rest[1];
      pos[p++] = rest[2];
      aU[k] = u;
      aCross[k] = (j / crossSegs) * TAU;
      k++;
    }
  }
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const a = i * (crossSegs + 1) + j;
      const b = a + crossSegs + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  geo.setAttribute('aCross', new THREE.BufferAttribute(aCross, 1));
  geo.setIndex(index);
  return geo;
}

function buildRibsGeometry(ribCount = 48) {
  const rnd = mulberry32(7);
  const pos = [];
  const aUv = [];
  const aPhase = [];
  const aKind = [];

  function pushVert(u, v, phase, kind) {
    const rest = bellRest(u, v);
    pos.push(rest[0], rest[1], rest[2]);
    aUv.push(u, v);
    aPhase.push(phase);
    aKind.push(kind);
  }
  function pushSeg(u0, v0, u1, v1, phase, kind) {
    pushVert(u0, v0, phase, kind);
    pushVert(u1, v1, phase, kind);
  }

  const SEG = 40;
  for (let k = 0; k < ribCount; k++) {
    const u0 = k / ribCount + (rnd() - 0.5) * 0.004;
    const phase = rnd();
    const vStart = 0.04 + rnd() * 0.03;
    let pv = vStart;
    for (let s = 1; s <= SEG; s++) {
      const v = vStart + (0.995 - vStart) * (s / SEG);
      pushSeg(u0, pv, u0, v, phase, 0);
      pv = v;
    }
    // fine vein branches off the main canal
    const branchVs = [0.28, 0.46, 0.64, 0.8];
    for (let bi = 0; bi < branchVs.length; bi++) {
      const vb = branchVs[bi] + (rnd() - 0.5) * 0.04;
      const dir = bi % 2 === 0 ? 1 : -1;
      const len = 0.05 + rnd() * 0.03;
      let bu = u0;
      let bv = vb;
      const BSEG = 4;
      for (let s = 1; s <= BSEG; s++) {
        const f = s / BSEG;
        const nu = u0 + dir * 0.01 * f * f;
        const nv = vb + len * f;
        pushSeg(bu, bv, nu, nv, phase, 1);
        bu = nu;
        bv = nv;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(aUv, 2));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(aKind, 1));
  return geo;
}

function buildSpeckleGeometry(count = 700) {
  const rnd = mulberry32(19);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const aUv = new Float32Array(count * 2);
  const aPhase = new Float32Array(count);
  const aSize = new Float32Array(count);
  const aHue = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const u = rnd();
    const v = 0.05 + 0.9 * rnd();
    const rest = bellRest(u, v);
    pos[i * 3] = rest[0];
    pos[i * 3 + 1] = rest[1];
    pos[i * 3 + 2] = rest[2];
    aUv[i * 2] = u;
    aUv[i * 2 + 1] = v;
    aPhase[i] = rnd();
    aSize[i] = 0.15 + rnd() * 0.35;
    aHue[i] = rnd();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aUv', new THREE.BufferAttribute(aUv, 2));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aHue', new THREE.BufferAttribute(aHue, 1));
  return geo;
}

function buildOrganGeometry() {
  const pos = [];
  const aPhase = [];
  const aS = [];
  const aW = [];
  const aKind = [];
  const index = [];
  let base = 0;

  const ORGANS = 6;
  const SSEG = 24;
  for (let k = 0; k < ORGANS; k++) {
    const phi = (k / ORGANS) * TAU + 0.15 * Math.sin(k * 7.3);
    const phase = (k * 0.37) % 1;
    const rowStart = base;
    for (let i = 0; i <= SSEG; i++) {
      const s = i / SSEG;
      const ang = phi + (s - 0.5) * 1.05;
      const rad = 0.5 + 0.07 * Math.sin(s * Math.PI);
      const yc = 1.4 + 0.09 * Math.sin(s * Math.PI);
      const halfW =
        0.13 *
        (0.55 + 0.45 * Math.sin(s * Math.PI)) *
        (1 + 0.22 * Math.sin(s * 19.0 + k * 2.1));
      for (let j = 0; j < 3; j++) {
        const w = j - 1;
        pos.push(rad * Math.cos(ang), yc + w * halfW, rad * Math.sin(ang));
        aPhase.push(phase);
        aS.push(s);
        aW.push(w);
        aKind.push(0);
        base++;
      }
    }
    for (let i = 0; i < SSEG; i++) {
      for (let j = 0; j < 2; j++) {
        const a = rowStart + i * 3 + j;
        const b = a + 3;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  // central stomach
  const SPH = 12;
  const SPV = 8;
  const sphStart = base;
  for (let i = 0; i <= SPH; i++) {
    const th = (i / SPH) * TAU;
    for (let j = 0; j <= SPV; j++) {
      const ph2 = (j / SPV) * Math.PI;
      const r = 0.15;
      pos.push(
        r * Math.sin(ph2) * Math.cos(th),
        1.62 + r * Math.cos(ph2),
        r * Math.sin(ph2) * Math.sin(th)
      );
      aPhase.push(0.5);
      aS.push(j / SPV);
      aW.push(0);
      aKind.push(1);
      base++;
    }
  }
  for (let i = 0; i < SPH; i++) {
    for (let j = 0; j < SPV; j++) {
      const a = sphStart + i * (SPV + 1) + j;
      const b = a + SPV + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  geo.setAttribute('aW', new THREE.Float32BufferAttribute(aW, 1));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(aKind, 1));
  geo.setIndex(index);
  return geo;
}

function buildArmGeometry() {
  const ARMS = 6;
  const LSEG = 56;
  const WSEG = 8;
  const rnd = mulberry32(23);
  const pos = [];
  const aS = [];
  const aW = [];
  const aPhase = [];
  const aAng = [];
  const index = [];
  let base = 0;
  for (let k = 0; k < ARMS; k++) {
    const ang = (k / ARMS) * TAU + 0.2 * Math.sin(k * 5.1);
    const phase = (k * 0.618 + rnd() * 0.1) % 1;
    const rowStart = base;
    for (let i = 0; i <= LSEG; i++) {
      const s = i / LSEG;
      const rad = 0.1 + 0.6 * Math.pow(s, 1.4);
      const a = ang + 0.55 * s;
      const cx = rad * Math.cos(a);
      const cz = rad * Math.sin(a);
      const cy = 0.96 - 2.45 * s;
      for (let j = 0; j <= WSEG; j++) {
        const w = (j / WSEG) * 2 - 1;
        pos.push(cx, cy, cz);
        aS.push(s);
        aW.push(w);
        aPhase.push(phase);
        aAng.push(ang);
        base++;
      }
    }
    for (let i = 0; i < LSEG; i++) {
      for (let j = 0; j < WSEG; j++) {
        const a = rowStart + i * (WSEG + 1) + j;
        const b = a + WSEG + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  geo.setAttribute('aW', new THREE.Float32BufferAttribute(aW, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  geo.setAttribute('aAng', new THREE.Float32BufferAttribute(aAng, 1));
  geo.setIndex(index);
  return geo;
}

function buildTentacleGeometry() {
  const NT = 80;
  const TSEG = 64;
  const rnd = mulberry32(31);
  const pos = [];
  const aRootU = [];
  const aS = [];
  const aSide = [];
  const aPhase = [];
  const aLen = [];
  const aWidth = [];
  const index = [];
  let base = 0;
  for (let k = 0; k < NT; k++) {
    const isLong = k % 3 !== 0;
    const rootU = (k + 0.5) / NT + (rnd() - 0.5) * (0.6 / NT);
    const phase = rnd();
    const len = isLong ? 3.4 + rnd() * 0.18 : 1.45 + rnd() * 0.55;
    const width = isLong ? 0.011 + rnd() * 0.006 : 0.008 + rnd() * 0.004;
    const rest = bellRest(rootU, 1.0);
    const rowStart = base;
    for (let i = 0; i <= TSEG; i++) {
      const s = i / TSEG;
      for (let j = 0; j < 2; j++) {
        const side = j === 0 ? -1 : 1;
        pos.push(rest[0], rest[1] - s * len, rest[2]);
        aRootU.push(rootU);
        aS.push(s);
        aSide.push(side);
        aPhase.push(phase);
        aLen.push(len);
        aWidth.push(width);
        base++;
      }
    }
    for (let i = 0; i < TSEG; i++) {
      const a = rowStart + i * 2;
      index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRootU', new THREE.Float32BufferAttribute(aRootU, 1));
  geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(aSide, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  geo.setAttribute('aLen', new THREE.Float32BufferAttribute(aLen, 1));
  geo.setAttribute('aWidth', new THREE.Float32BufferAttribute(aWidth, 1));
  geo.setIndex(index);
  return geo;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

export function makeJelly() {
  const group = new THREE.Group();
  group.name = 'EmberVeil';

  // Shared uniform objects: one write in update() drives every material.
  const uTime = { value: 0 };
  const uPulse = { value: 0 };

  const makeMaterial = (vertexShader, fragmentShader, options = {}) =>
    new THREE.ShaderMaterial({
      uniforms: { uTime, uPulse },
      vertexShader: GLSL_COMMON + '\n' + vertexShader,
      fragmentShader: GLSL_COMMON + '\n' + GLSL_NOISE + '\n' + fragmentShader,
      transparent: true,
      depthWrite: false,
      ...options,
    });

  const add = (object, renderOrder) => {
    object.frustumCulled = false; // positions are computed in the shaders
    object.renderOrder = renderOrder;
    group.add(object);
    return object;
  };

  // Internal glowing radial organs + stomach (additive, seen through the bell)
  add(
    new THREE.Mesh(
      buildOrganGeometry(),
      makeMaterial(ORG_VS, ORG_FS, {
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    ),
    1
  );

  // Filament tentacles (additive billboard ribbons)
  add(
    new THREE.Mesh(
      buildTentacleGeometry(),
      makeMaterial(TENT_VS, TENT_FS, {
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    ),
    2
  );

  // Frilled oral arms (translucent coral silk, normal blending)
  add(
    new THREE.Mesh(
      buildArmGeometry(),
      makeMaterial(ARM_VS, ARM_FS, {
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      })
    ),
    3
  );

  // Bell dome (translucent glass, normal blending)
  add(
    new THREE.Mesh(
      buildBellGeometry(),
      makeMaterial(BELL_VS, BELL_FS, {
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      })
    ),
    4
  );

  // Luminous meridian ribs + vein branches (additive lines)
  add(
    new THREE.LineSegments(
      buildRibsGeometry(),
      makeMaterial(RIB_VS, RIB_FS, { blending: THREE.AdditiveBlending })
    ),
    5
  );

  // Champagne-gold rim tube (additive)
  add(
    new THREE.Mesh(
      buildRimGeometry(),
      makeMaterial(RIM_VS, RIM_FS, {
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    ),
    6
  );

  // Pearlescent dome speckles (additive points)
  add(
    new THREE.Points(
      buildSpeckleGeometry(),
      makeMaterial(SPK_VS, SPK_FS, { blending: THREE.AdditiveBlending })
    ),
    7
  );

  // Absolute-time update: all motion derives from uTime / uPulse only,
  // so any t gives a deterministic pose and every component stays in sync.
  function update(t) {
    uTime.value = t;
    // Swimming pulse: fast contraction, slow relaxation (~1.8 s period).
    const ph = (((t * 0.55) % 1) + 1) % 1;
    const c =
      ph < 0.16
        ? Math.sin((ph / 0.16) * Math.PI * 0.5)
        : Math.cos(((ph - 0.16) / 0.84) * Math.PI * 0.5);
    uPulse.value = c * (0.9 + 0.1 * Math.sin(t * 0.37));
  }

  return { group, update };
}
