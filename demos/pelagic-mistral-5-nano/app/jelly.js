import * as THREE from './three.js';

// Ember Veil jellyfish — self-contained, fully GPU-animated WebGL creature.
// makeJelly() -> { group, update(t) }, t = absolute seconds.
// Custom GLSL only, explicit sRGB colors, no external assets.
// Bell: spheroid centered (0,1.05,0), crown y=2.28, scalloped rim y=0.76, r=1.52.
// Tentacles trail to y ~ -2.75. Everything stays within max width 3.5.

/* ============================ shared GLSL ============================ */

const GLSL_COMMON = `
const float JPI = 3.14159265359;
const float JTAU = 6.28318530718;

float hash21(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash21p(vec2 p, float px){
  p.x = mod(p.x, px);
  return hash21(p);
}

float vnoiseP(vec2 p, float px){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21p(i, px);
  float b = hash21p(i + vec2(1.0, 0.0), px);
  float c = hash21p(i + vec2(0.0, 1.0), px);
  float d = hash21p(i + vec2(1.0, 1.0), px);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmP(vec2 p, float px){
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++){
    v += a * vnoiseP(p, px);
    p *= 2.0;
    px *= 2.0;
    a *= 0.5;
  }
  return v;
}
`;

const GLSL_BELL = `
const float PHIMAX = 1.80849;
const float BELL_A = 1.23;
const float BELL_B = 1.56415;
const float BELL_CY = 1.05;
const float NSCAL = 18.0;

float bellContract(float t){
  float c = 0.5 + 0.5 * sin(t * 1.45);
  return c * c * c;
}

vec3 bellPoint(vec2 uv, float t){
  float u = uv.x * JTAU;
  float v = clamp(uv.y, 0.0, 1.0);
  float phi = v * PHIMAX;
  float r = BELL_B * sin(phi);
  float y = BELL_CY + BELL_A * cos(phi);
  float contract = bellContract(t);
  r *= 1.0 - 0.13 * contract * smoothstep(0.35, 1.0, v);
  y += 0.06 * contract * v;
  float wave = t * 1.8;
  float scal = sin(NSCAL * u + wave) * 0.6 + sin(NSCAL * 2.0 * u - wave * 1.3) * 0.25;
  r *= 1.0 + 0.06 * smoothstep(0.45, 1.0, v) * scal;
  y += 0.05 * smoothstep(0.60, 1.0, v) * scal;
  r *= 1.0 + 0.015 * sin(3.0 * u + t * 0.9) * v;
  y += 0.02 * sin(2.0 * u - t * 0.7) * v * v;
  return vec3(r * cos(u), y, r * sin(u));
}

vec3 bellNormal(vec2 uv, float t){
  float e = 0.0015;
  vec3 p0 = bellPoint(uv, t);
  vec3 pu = bellPoint(uv + vec2(e, 0.0), t);
  bool vUp = uv.y + e <= 1.0;
  vec3 pv = bellPoint(uv + vec2(0.0, vUp ? e : -e), t);
  vec3 dv = vUp ? (pv - p0) : (p0 - pv);
  vec3 n = cross(pu - p0, dv);
  float l = length(n);
  return l > 1e-8 ? n / l : vec3(0.0, 1.0, 0.0);
}
`;

/* ============================ shaders ============================ */

const BELL_VERT = `
uniform float uTime;
attribute vec2 aUv;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying float vPulse;
${GLSL_COMMON}
${GLSL_BELL}
void main(){
  vec3 p = bellPoint(aUv, uTime);
  vec3 n = bellNormal(aUv, uTime);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * n);
  vUv = aUv;
  vPulse = bellContract(uTime);
  gl_Position = projectionMatrix * mv;
}
`;

const BELL_FRAG = `
uniform float uTime;
uniform float uInner;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying float vPulse;
${GLSL_COMMON}
void main(){
  vec3 N = normalize(vNormalV);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.0);
  float v = vUv.y;
  float ang = vUv.x * JTAU;
  float fu = fract(vUv.x);

  vec3 cDeep = vec3(0.80, 0.13, 0.08);   // vermilion
  vec3 cMid  = vec3(1.00, 0.42, 0.14);   // tangerine
  vec3 cRose = vec3(1.00, 0.33, 0.52);   // rose
  vec3 cGold = vec3(1.00, 0.90, 0.66);   // champagne gold

  vec3 base = mix(cDeep, cMid, smoothstep(0.0, 0.55, v));
  base = mix(base, cRose, smoothstep(0.50, 0.95, v));

  float tissue = fbmP(vec2(fu * 60.0, v * 30.0), 60.0);
  base *= 0.90 + 0.20 * tissue;

  float vn = fbmP(vec2(fu * 36.0, v * 10.0) + vec2(0.0, uTime * 0.03), 36.0);
  float vein = pow(1.0 - abs(vn * 2.0 - 1.0), 8.0);
  base += cRose * vein * 0.18;

  float band = 0.5 + 0.5 * cos(ang * 36.0);
  base *= 0.94 + 0.06 * band;

  float sec = pow(max(0.0, cos(ang * 4.0)), 8.0);
  float orgBand = smoothstep(0.30, 0.45, v) * (1.0 - smoothstep(0.70, 0.85, v));
  base += vec3(1.0, 0.50, 0.32) * sec * orgBand * (0.22 + 0.12 * sin(uTime * 2.0 + ang * 4.0));

  vec2 sp = vec2(fu * 120.0, v * 60.0);
  vec2 id = floor(sp);
  vec2 f = fract(sp) - 0.5;
  float h = hash21p(id, 120.0);
  float dot0 = 1.0 - smoothstep(0.0, 0.30, length(f));
  float sparkle = step(0.90, h) * dot0;
  float tw = 0.5 + 0.5 * sin(uTime * 2.5 + h * 60.0);
  float domeMask = smoothstep(0.03, 0.20, v) * (1.0 - smoothstep(0.75, 0.95, v));
  vec3 pearl = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.75, 0.85), h);
  base += pearl * sparkle * (0.4 + 0.6 * tw) * 0.9 * domeMask;

  vec3 L = normalize(vec3(0.4, 0.7, 0.6));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 40.0);
  base += vec3(1.0, 0.95, 0.85) * spec * 0.5;

  base += cGold * fres * 0.85;
  float rimBand = smoothstep(0.955, 0.99, v);
  base = mix(base, cGold, rimBand * 0.85);
  base += cRose * vPulse * 0.12;

  float alpha = 0.26 + 0.30 * fres + 0.15 * vein + 0.5 * rimBand
              + 0.20 * sec * orgBand + sparkle * 0.35 * domeMask + spec * 0.3;
  alpha *= 0.85 + 0.30 * tissue;
  alpha = clamp(alpha, 0.04, 0.94);

  if (uInner > 0.5) {
    base *= 0.55;
    alpha *= 0.55;
  }

  base += (hash21(gl_FragCoord.xy) - 0.5) * 0.004;
  gl_FragColor = vec4(base, alpha);
}
`;

const ORGANS_VERT = `
uniform float uTime;
attribute float aGlow;
varying float vGlow;
varying vec3 vNormalV;
varying vec3 vViewPos;
${GLSL_COMMON}
${GLSL_BELL}
void main(){
  float contract = bellContract(uTime);
  vec3 p = position;
  p.xz *= 1.0 - 0.09 * contract;
  p.y = BELL_CY + (p.y - BELL_CY) * (1.0 + 0.05 * contract);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  vGlow = aGlow;
  gl_Position = projectionMatrix * mv;
}
`;

const ORGANS_FRAG = `
uniform float uTime;
varying float vGlow;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main(){
  vec3 N = normalize(vNormalV);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.0);
  float flow = 0.5 + 0.5 * sin(vGlow * 9.0 - uTime * 2.2);
  vec3 cA = vec3(1.0, 0.82, 0.55);
  vec3 cB = vec3(1.0, 0.45, 0.42);
  vec3 col = mix(cA, cB, vGlow);
  col *= 0.5 + 0.8 * flow;
  col += vec3(1.0, 0.9, 0.7) * fres * 0.6;
  float alpha = 0.30 + 0.35 * flow + 0.25 * fres;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const RIBS_VERT = `
uniform float uTime;
attribute vec2 aUv;
attribute float aPhase;
varying vec2 vUv;
varying float vPhase;
${GLSL_COMMON}
${GLSL_BELL}
void main(){
  vec3 p = bellPoint(aUv, uTime) + bellNormal(aUv, uTime) * 0.012;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vUv = aUv;
  vPhase = aPhase;
  gl_Position = projectionMatrix * mv;
}
`;

const RIBS_FRAG = `
uniform float uTime;
varying vec2 vUv;
varying float vPhase;
void main(){
  float v = vUv.y;
  vec3 cGold = vec3(1.0, 0.88, 0.62);
  vec3 cRose = vec3(1.0, 0.55, 0.62);
  vec3 col = mix(cGold, cRose, smoothstep(0.2, 0.9, v));
  float flow = 0.5 + 0.5 * sin(v * 20.0 - uTime * 2.4 + vPhase * 0.7);
  float ends = smoothstep(0.0, 0.12, v) * (1.0 - smoothstep(0.90, 1.0, v));
  col *= 0.45 + 0.75 * flow;
  float alpha = (0.25 + 0.45 * flow) * ends;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const RIM_VERT = `
uniform float uTime;
attribute vec2 aUv;
attribute vec2 aOff;
varying float vU;
varying float vWave;
${GLSL_COMMON}
${GLSL_BELL}
void main(){
  float u = aUv.x * JTAU;
  vec3 p = bellPoint(aUv, uTime);
  vec3 radial = vec3(cos(u), 0.0, sin(u));
  p += radial * aOff.x + vec3(0.0, aOff.y, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vU = aUv.x;
  vWave = sin(18.0 * u + uTime * 1.8);
  gl_Position = projectionMatrix * mv;
}
`;

const RIM_FRAG = `
uniform float uTime;
varying float vU;
varying float vWave;
${GLSL_COMMON}
void main(){
  vec3 cGold = vec3(1.0, 0.91, 0.68);
  vec3 cWarm = vec3(1.0, 0.62, 0.45);
  float pulse = 0.5 + 0.5 * sin(vU * JTAU * 6.0 - uTime * 2.0);
  vec3 col = mix(cWarm, cGold, 0.5 + 0.5 * vWave);
  col *= 0.7 + 0.6 * pulse;
  float alpha = 0.55 + 0.35 * pulse;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const ARMS_VERT = `
uniform float uTime;
attribute vec3 aParams;
varying float vS;
varying float vW;
varying float vSeed;
varying vec3 vViewPos;
${GLSL_COMMON}

vec3 armCenter(float s, float seed, float t){
  float ang = seed * JTAU;
  float rho = 0.22 + 0.99 * pow(s, 1.25);
  float len = 2.55 + 0.45 * fract(seed * 7.31);
  float y = 1.05 - len * s;
  float sway = 0.30 * sin(s * 3.2 - t * 0.9 + seed * JTAU) * s;
  float sway2 = 0.10 * sin(s * 7.0 + t * 1.3 + seed * 12.566) * s;
  float cz = sway + sway2;
  float ca = cos(ang);
  float sa = sin(ang);
  return vec3(rho * ca - cz * sa, y, rho * sa + cz * ca);
}

vec3 armSurf(float s, float w, float seed, float t){
  vec3 C = armCenter(s, seed, t);
  float e = 0.003;
  vec3 dS = armCenter(min(s + e, 1.0), seed, t) - armCenter(max(s - e, 0.0), seed, t);
  float tl = length(dS);
  vec3 T = tl > 1e-6 ? dS / tl : vec3(0.0, -1.0, 0.0);
  float ang = seed * JTAU;
  vec3 ref = vec3(cos(ang), 0.0, sin(ang));
  vec3 B = cross(T, ref);
  float bl = length(B);
  B = bl > 1e-6 ? B / bl : vec3(1.0, 0.0, 0.0);
  vec3 N = cross(B, T);
  float twist = s * 3.0 + t * 0.6 + seed * JTAU;
  vec3 sideDir = B * cos(twist) + N * sin(twist);
  float sn = max(sin(JPI * clamp(s * 1.12, 0.0, 1.0)), 0.0);
  float halfW = 0.045 + 0.20 * pow(sn, 0.7);
  halfW *= 1.0 - 0.85 * smoothstep(0.82, 1.0, s);
  halfW *= 1.0 + 0.12 * sin(s * 24.0 - t * 2.0 + seed * 10.0);
  float frill = 0.05 * sin(w * 9.0 + s * 18.0 - t * 3.0 + seed * 20.0) * (0.25 + 0.75 * s);
  frill += 0.03 * sin(w * 4.0 - s * 10.0 + t * 2.0 + seed * 7.0);
  return C + sideDir * (w * halfW) + N * frill;
}

void main(){
  float seed = aParams.x;
  float s = aParams.y;
  float w = aParams.z;
  vec3 p = armSurf(s, w, seed, uTime);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = mv.xyz;
  vS = s;
  vW = w;
  vSeed = seed;
  gl_Position = projectionMatrix * mv;
}
`;

const ARMS_FRAG = `
uniform float uTime;
varying float vS;
varying float vW;
varying float vSeed;
varying vec3 vViewPos;
${GLSL_COMMON}
void main(){
  vec3 V = normalize(-vViewPos);
  vec3 N = cross(dFdx(vViewPos), dFdy(vViewPos));
  float nl = length(N);
  N = nl > 1e-8 ? N / nl : V;
  if (dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  vec3 L = normalize(vec3(0.35, 0.55, 0.75));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0);
  float ridge = pow(0.5 + 0.5 * sin(vW * 9.0 + vS * 18.0 - uTime * 3.0 + vSeed * 20.0), 6.0);
  vec3 cDeep = vec3(0.85, 0.16, 0.28);
  vec3 cLite = vec3(1.0, 0.42, 0.55);
  vec3 col = mix(cDeep, cLite, 0.30 + 0.70 * vS);
  col = mix(col, vec3(1.0, 0.72, 0.78), ridge * 0.35);
  col += vec3(1.0, 0.85, 0.72) * spec * 0.55;
  col += vec3(1.0, 0.55, 0.55) * fres * 0.35;
  float pulse = 0.5 + 0.5 * sin(vS * 12.0 - uTime * 2.5 + vSeed * JTAU);
  col += vec3(1.0, 0.35, 0.45) * pulse * 0.15;
  float alpha = 0.40 + 0.25 * ridge + 0.25 * fres + 0.10 * pulse;
  alpha *= 1.0 - 0.30 * smoothstep(0.88, 1.0, vS);
  alpha *= 0.85 + 0.15 * sin(vW * JPI);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

const TENT_VERT = `
uniform float uTime;
attribute vec4 aParams;
attribute float aLen;
varying float vS;
varying float vPhase;
${GLSL_COMMON}
${GLSL_BELL}
void main(){
  float theta01 = aParams.x;
  float s = aParams.y;
  float side = aParams.z;
  float phase = aParams.w;
  float theta = theta01 * JTAU;
  float t = uTime;
  vec3 root = bellPoint(vec2(theta01, 1.0), t);
  float L = 3.46 * aLen;
  vec3 radial = vec3(cos(theta), 0.0, sin(theta));
  vec3 tang = vec3(-sin(theta), 0.0, cos(theta));
  float sway = sin(s * 4.0 - t * 1.6 + phase * JTAU) * (0.20 * pow(s, 1.4));
  float sway2 = sin(s * 9.0 + t * 2.1 + phase * 12.566) * (0.05 * s);
  float rsway = sin(s * 6.0 + t * 1.2 + phase * JTAU) * (0.06 * pow(s, 1.2));
  vec3 P = root;
  P += vec3(0.0, -L * s, 0.0);
  P += tang * (sway + sway2);
  P += radial * (-0.08 * s * s + rsway + 0.05 * sin(t * 0.6 + phase * JTAU) * s * s);
  float width = mix(0.016, 0.0035, s);
  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  mv.x += side * width;
  gl_Position = projectionMatrix * mv;
  vS = s;
  vPhase = phase;
}
`;

const TENT_FRAG = `
uniform float uTime;
varying float vS;
varying float vPhase;
${GLSL_COMMON}
void main(){
  vec3 cRoot = vec3(1.0, 0.89, 0.66);
  vec3 cMid  = vec3(1.0, 0.70, 0.52);
  vec3 cTip  = vec3(1.0, 0.55, 0.66);
  vec3 col = mix(cRoot, cMid, smoothstep(0.0, 0.45, vS));
  col = mix(col, cTip, smoothstep(0.45, 1.0, vS));
  float flow = 0.5 + 0.5 * sin(vS * 26.0 - uTime * 3.0 + vPhase * JTAU);
  col *= 0.55 + 0.65 * flow;
  float rootGlow = 1.0 - smoothstep(0.0, 0.06, vS);
  col += vec3(1.0, 0.85, 0.60) * rootGlow * 0.8;
  float alpha = smoothstep(0.0, 0.04, vS) * (1.0 - 0.75 * smoothstep(0.80, 1.0, vS)) * (0.35 + 0.45 * flow);
  alpha += rootGlow * 0.5;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const BACKDROP_VERT = `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BACKDROP_FRAG = `
varying vec3 vDir;
${GLSL_COMMON}
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 top = vec3(0.004, 0.010, 0.035);
  vec3 mid = vec3(0.012, 0.043, 0.110);
  vec3 bot = vec3(0.008, 0.024, 0.070);
  vec3 col = mix(bot, mid, smoothstep(0.0, 0.55, h));
  col = mix(col, top, smoothstep(0.55, 1.0, h));
  float glow = pow(max(0.0, dot(d, normalize(vec3(0.0, -0.15, 1.0)))), 6.0);
  col += vec3(0.02, 0.06, 0.14) * glow;
  col += (hash21(floor(d.xz * 400.0)) - 0.5) * 0.006;
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ============================ JS bell mirror (t = 0 base) ============================ */

const PHIMAX = Math.acos((0.76 - 1.05) / 1.23);
const BELL_A = 1.23;
const BELL_B = 1.52 / Math.sin(PHIMAX);
const BELL_CY = 1.05;

function bellBasePoint(u01, v) {
  const phi = v * PHIMAX;
  const r = BELL_B * Math.sin(phi);
  const y = BELL_CY + BELL_A * Math.cos(phi);
  const a = u01 * Math.PI * 2;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/* ============================ geometry builders ============================ */

function buildBellGeometry(U, V) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= V; j++) {
    const v = j / V;
    for (let i = 0; i <= U; i++) {
      const u = i / U;
      const p = bellBasePoint(u, v);
      pos.push(p[0], p[1], p[2]);
      uv.push(u, v);
    }
  }
  const row = U + 1;
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < U; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function buildRimGeometry(U) {
  const pos = [];
  const uv = [];
  const off = [];
  const idx = [];
  const cross = [[0.020, 0.0], [0.0, 0.020], [-0.020, 0.0], [0.0, -0.020]];
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const p = bellBasePoint(u, 1.0);
    for (let k = 0; k < 4; k++) {
      pos.push(p[0], p[1], p[2]);
      uv.push(u, 1.0);
      off.push(cross[k][0], cross[k][1]);
    }
  }
  for (let i = 0; i < U; i++) {
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const a = i * 4 + k;
      const b = i * 4 + k2;
      const c = (i + 1) * 4 + k;
      const d = (i + 1) * 4 + k2;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 2));
  g.setIndex(idx);
  return g;
}

function buildRibsGeometry(R, VSEG) {
  const pos = [];
  const uv = [];
  const phase = [];
  const idx = [];
  const du = 0.0016;
  let base = 0;
  for (let k = 0; k < R; k++) {
    const u0 = k / R;
    for (let j = 0; j <= VSEG; j++) {
      const v = 0.012 + (j / VSEG) * 0.976;
      for (let s = 0; s < 2; s++) {
        const sgn = s === 0 ? -1 : 1;
        const u = u0 + sgn * du;
        const p = bellBasePoint(((u % 1) + 1) % 1, v);
        pos.push(p[0], p[1], p[2]);
        uv.push(u, v);
        phase.push(k / R);
      }
    }
    for (let j = 0; j < VSEG; j++) {
      const a = base + j * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    base += (VSEG + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  g.setIndex(idx);
  return g;
}

function tubeInto(out, points, radius, radialSegs, glow0, glow1) {
  const n = points.length;
  const base = out.pos.length / 3;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const tans = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    tans.push(norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
  }
  let nrm = norm(cross(tans[0], Math.abs(tans[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  for (let i = 0; i < n; i++) {
    const d = dot(nrm, tans[i]);
    nrm = norm([nrm[0] - tans[i][0] * d, nrm[1] - tans[i][1] * d, nrm[2] - tans[i][2] * d]);
    const bin = cross(tans[i], nrm);
    const g = glow0 + (glow1 - glow0) * (i / (n - 1));
    for (let k = 0; k < radialSegs; k++) {
      const a = (k / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = nrm[0] * ca + bin[0] * sa;
      const ny = nrm[1] * ca + bin[1] * sa;
      const nz = nrm[2] * ca + bin[2] * sa;
      out.pos.push(points[i][0] + nx * radius, points[i][1] + ny * radius, points[i][2] + nz * radius);
      out.norm.push(nx, ny, nz);
      out.glow.push(g);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < radialSegs; k++) {
      const k2 = (k + 1) % radialSegs;
      const a = base + i * radialSegs + k;
      const b = base + i * radialSegs + k2;
      const c = base + (i + 1) * radialSegs + k;
      const d = base + (i + 1) * radialSegs + k2;
      out.idx.push(a, c, b, b, c, d);
    }
  }
}

function buildOrgansGeometry() {
  const out = { pos: [], norm: [], glow: [], idx: [] };
  // 4 horseshoe gonads
  for (let k = 0; k < 4; k++) {
    const ang = Math.PI / 4 + (k * Math.PI) / 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pts = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const beta = ((-130 + (260 * i) / N) * Math.PI) / 180;
      const r = 0.62 + 0.22 * Math.cos(beta);
      const y = 1.28 + 0.22 * Math.sin(beta);
      pts.push([r * ca, y, r * sa]);
    }
    tubeInto(out, pts, 0.042, 8, 0.15, 0.85);
  }
  // 8 radial canals from stomach toward the rim
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 + 0.19;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pts = [];
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const f = i / N;
      const r = 0.18 + 1.15 * f;
      const y = 1.48 - 0.62 * f * f - 0.05 * f;
      pts.push([r * ca, y, r * sa]);
    }
    tubeInto(out, pts, 0.020, 6, 0.0, 1.0);
  }
  // central stomach
  const sphere = new THREE.SphereGeometry(0.15, 20, 14);
  sphere.translate(0, 1.52, 0);
  const sp = sphere.attributes.position.array;
  const sn = sphere.attributes.normal.array;
  const si = sphere.index.array;
  const base = out.pos.length / 3;
  for (let i = 0; i < sp.length; i++) out.pos.push(sp[i]);
  for (let i = 0; i < sn.length; i++) out.norm.push(sn[i]);
  for (let i = 0; i < sp.length / 3; i++) out.glow.push(0.5);
  for (let i = 0; i < si.length; i++) out.idx.push(si[i] + base);
  sphere.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.norm, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(out.glow, 1));
  g.setIndex(out.idx);
  return g;
}

function armCenterJS(s, seed) {
  const ang = seed * Math.PI * 2;
  const rho = 0.22 + 0.99 * Math.pow(s, 1.25);
  const len = 2.55 + 0.45 * ((seed * 7.31) % 1);
  const y = 1.05 - len * s;
  const sway = 0.30 * Math.sin(s * 3.2 + seed * Math.PI * 2) * s;
  const sway2 = 0.10 * Math.sin(s * 7.0 + seed * 12.566) * s;
  const cz = sway + sway2;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  return [rho * ca - cz * sa, y, rho * sa + cz * ca];
}

function buildArmsGeometry(ARMS, SSEG, WSEG) {
  const pos = [];
  const params = [];
  const idx = [];
  let base = 0;
  const row = WSEG + 1;
  for (let a = 0; a < ARMS; a++) {
    const seed = (a + 0.5) / ARMS;
    for (let j = 0; j <= SSEG; j++) {
      const s = j / SSEG;
      const c = armCenterJS(s, seed);
      for (let i = 0; i <= WSEG; i++) {
        const w = -1 + (2 * i) / WSEG;
        pos.push(c[0], c[1], c[2]);
        params.push(seed, s, w);
      }
    }
    for (let j = 0; j < SSEG; j++) {
      for (let i = 0; i < WSEG; i++) {
        const p0 = base + j * row + i;
        const p1 = p0 + 1;
        const p2 = p0 + row;
        const p3 = p2 + 1;
        idx.push(p0, p2, p1, p1, p2, p3);
      }
    }
    base += (SSEG + 1) * row;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aParams', new THREE.Float32BufferAttribute(params, 3));
  g.setIndex(idx);
  return g;
}

function buildTentaclesGeometry(N, SEG) {
  const pos = [];
  const params = [];
  const lens = [];
  const idx = [];
  let base = 0;
  for (let i = 0; i < N; i++) {
    const theta01 = (i + 0.4 * hash1(i + 1)) / N;
    const phase = hash1(i + 101);
    const short = i % 4 === 0;
    const lenVar = short ? 0.55 + 0.15 * hash1(i + 7) : 0.90 + 0.10 * hash1(i + 3);
    const root = bellBasePoint(theta01, 1.0);
    for (let j = 0; j <= SEG; j++) {
      const s = j / SEG;
      for (let k = 0; k < 2; k++) {
        const sgn = k === 0 ? -1 : 1;
        pos.push(root[0], root[1], root[2]);
        params.push(theta01, s, sgn, phase);
        lens.push(lenVar);
      }
    }
    for (let j = 0; j < SEG; j++) {
      const a = base + j * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    base += (SEG + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aParams', new THREE.Float32BufferAttribute(params, 4));
  g.setAttribute('aLen', new THREE.Float32BufferAttribute(lens, 1));
  g.setIndex(idx);
  return g;
}

/* ============================ assembly ============================ */

export function makeJelly() {
  const group = new THREE.Group();
  group.name = 'EmberVeilJelly';

  const uTime = { value: 0 };

  const bellGeo = buildBellGeometry(192, 60);
  const rimGeo = buildRimGeometry(192);
  const ribsGeo = buildRibsGeometry(36, 56);
  const organsGeo = buildOrgansGeometry();
  const armsGeo = buildArmsGeometry(6, 88, 12);
  const tentGeo = buildTentaclesGeometry(96, 80);
  const backdropGeo = new THREE.SphereGeometry(60, 32, 16);

  const bellMatFront = new THREE.ShaderMaterial({
    uniforms: { uTime, uInner: { value: 0 } },
    vertexShader: BELL_VERT,
    fragmentShader: BELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
  const bellMatBack = new THREE.ShaderMaterial({
    uniforms: { uTime, uInner: { value: 1 } },
    vertexShader: BELL_VERT,
    fragmentShader: BELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.NormalBlending,
  });
  const organsMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: ORGANS_VERT,
    fragmentShader: ORGANS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
  });
  const ribsMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: RIBS_VERT,
    fragmentShader: RIBS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
  });
  const rimMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: RIM_VERT,
    fragmentShader: RIM_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
  });
  const armsMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: ARMS_VERT,
    fragmentShader: ARMS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
  });
  const tentMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: TENT_VERT,
    fragmentShader: TENT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
  });
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });

  const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
  backdrop.name = 'backdrop';
  backdrop.renderOrder = -1000;
  backdrop.frustumCulled = false;

  const bellBack = new THREE.Mesh(bellGeo, bellMatBack);
  bellBack.name = 'bellInner';
  bellBack.renderOrder = 1;

  const organs = new THREE.Mesh(organsGeo, organsMat);
  organs.name = 'organs';
  organs.renderOrder = 2;

  const bellFront = new THREE.Mesh(bellGeo, bellMatFront);
  bellFront.name = 'bellOuter';
  bellFront.renderOrder = 3;

  const ribs = new THREE.Mesh(ribsGeo, ribsMat);
  ribs.name = 'meridianRibs';
  ribs.renderOrder = 4;

  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.name = 'rim';
  rim.renderOrder = 5;

  const arms = new THREE.Mesh(armsGeo, armsMat);
  arms.name = 'oralArms';
  arms.renderOrder = 6;

  const tentacles = new THREE.Mesh(tentGeo, tentMat);
  tentacles.name = 'tentacles';
  tentacles.renderOrder = 7;

  for (const m of [bellBack, organs, bellFront, ribs, rim, arms, tentacles]) {
    m.frustumCulled = false;
  }

  group.add(backdrop, bellBack, organs, bellFront, ribs, rim, arms, tentacles);

  function update(t) {
    uTime.value = t;
  }

  return { group, update };
}
