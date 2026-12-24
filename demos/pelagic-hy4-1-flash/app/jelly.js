import * as THREE from './three.js';

// Ember Veil — a luminous glass scyphozoan for an underwater installation.
// All motion lives in vertex shaders driven by one shared absolute-time uniform.

const TAU = Math.PI * 2;

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Rest-state bell point, used only for the `position` attribute (bounding volumes).
function restBell(u, phi, inset) {
  const th = u * Math.PI / 2;
  let r = 1.52 * Math.pow(Math.max(Math.sin(th), 0), 0.86);
  let y = 0.79 + 1.49 * Math.pow(Math.max(Math.cos(th), 0), 1.30);
  const lip = smoothstep(0.78, 1.0, u);
  r += 0.042 * lip * Math.sin(lip * Math.PI);
  y -= 0.030 * lip;
  const rw = u * u * u;
  r += rw * (0.030 * Math.sin(16 * phi) + 0.009 * Math.sin(32 * phi));
  y += rw * (0.048 * Math.cos(16 * phi) + 0.012 * Math.sin(3 * phi));
  r += inset;
  y -= inset * 0.35;
  return [r * Math.cos(phi), y, r * Math.sin(phi)];
}

function Builder(names) {
  this.pos = [];
  this.idx = [];
  this.attr = {};
  for (let i = 0; i < names.length; i++) this.attr[names[i]] = [];
}
Builder.prototype.v = function (p, a) {
  this.pos.push(p[0], p[1], p[2]);
  for (const k in this.attr) this.attr[k].push(a[k] !== undefined ? a[k] : 0);
  return this.pos.length / 3 - 1;
};
Builder.prototype.tri = function (a, b, c) { this.idx.push(a, b, c); };
Builder.prototype.grid = function (base, nu, nv) {
  const stride = nv + 1;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = base + i * stride + j;
      const c = a + stride;
      this.tri(a, c, a + 1);
      this.tri(a + 1, c, c + 1);
    }
  }
};
Builder.prototype.build = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
  for (const k in this.attr) g.setAttribute(k, new THREE.Float32BufferAttribute(this.attr[k], 1));
  g.setIndex(this.idx);
  return g;
};

const COMMON = `
#ifndef PI
#define PI 3.14159265359
#endif
#ifndef TAU
#define TAU 6.28318530718
#endif
uniform float uTime;

float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 3; i++){
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}
// Asymmetric jellyfish contraction: brisk systole, long languid relaxation.
float pulseWave(float t){
  float ph = fract(t / 3.6);
  float d1 = (ph - 0.20) / 0.105;
  float d2 = (ph - 0.46) / 0.175;
  float d3 = (ph - 0.72) / 0.130;
  return clamp(exp(-d1 * d1) + 0.30 * exp(-d2 * d2) + 0.09 * exp(-d3 * d3), 0.0, 1.0);
}
// Bell surface with travelling peristaltic pulse, 16 organic scallops and a curled lip.
vec3 bellSurface(float u, float phi, float t, float inset){
  u = clamp(u, 0.0, 1.0);
  float th = u * 1.5707963;
  float r = 1.52 * pow(max(sin(th), 0.0), 0.86);
  float y = 0.79 + 1.49 * pow(max(cos(th), 0.0), 1.30);
  float lip = smoothstep(0.78, 1.0, u);
  r += 0.042 * lip * sin(lip * PI);
  y -= 0.030 * lip;

  float sp = 0.55 * sin(t * 0.85);
  float a16 = 16.0 * phi + sp;
  float rw = u * u * u;
  r += rw * (0.030 * sin(a16) + 0.009 * sin(32.0 * phi - t * 1.25));
  y += rw * (0.048 * cos(a16) + 0.012 * sin(3.0 * phi + t * 0.55));

  float p = pulseWave(t - 0.40 * u);
  float breathe = 0.014 * sin(t * 0.62 + 2.0 * phi) * u;
  r *= 1.0 - 0.115 * p * (0.25 + 0.75 * u) + breathe;
  y += 0.080 * p * (1.0 - u) - 0.045 * p * u;
  y += 0.014 * sin(2.0 * phi - t * 0.5) * u * u;

  r += inset;
  y -= inset * 0.35;
  return vec3(r * cos(phi), y, r * sin(phi));
}
vec3 bellNormal(float u, float phi, float t, float inset, float signOut){
  if(u < 0.015) return vec3(0.0, signOut, 0.0);
  float du = 0.004, dp = 0.006;
  vec3 pu = bellSurface(min(u + du, 1.0), phi, t, inset) - bellSurface(max(u - du, 0.0), phi, t, inset);
  vec3 pp = bellSurface(u, phi + dp, t, inset) - bellSurface(u, phi - dp, t, inset);
  return normalize(cross(pp, pu) * signOut + vec3(0.0, 0.00001, 0.0));
}
`;

function bellVS(inset, sign) {
  return `
attribute float aU;
attribute float aPhi;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vPhi;
varying float vPulse;
void main(){
  float u = aU, phi = aPhi;
  vec3 p = bellSurface(u, phi, uTime, ${inset.toFixed(3)});
  vec3 n = bellNormal(u, phi, uTime, ${inset.toFixed(3)}, ${sign.toFixed(1)});
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vU = u;
  vPhi = phi;
  vPulse = pulseWave(uTime - 0.40 * u);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
}

const BELL_OUTER_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vPhi;
varying float vPulse;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.3);
  float u = vU, phi = vPhi;

  float tissue = fbm(vec2(phi * 3.2 + uTime * 0.08, u * 7.0 - uTime * 0.06));
  float fine = noise2(vec2(phi * 14.0, u * 22.0 - uTime * 0.12));

  vec3 cCrown = vec3(0.76, 0.10, 0.14);
  vec3 cMid   = vec3(0.99, 0.35, 0.15);
  vec3 cRose  = vec3(0.98, 0.27, 0.42);
  vec3 cGold  = vec3(1.00, 0.86, 0.58);
  vec3 col = mix(cCrown, cMid, smoothstep(0.02, 0.55, u));
  col = mix(col, cRose, smoothstep(0.42, 0.88, u) * 0.50);
  col = mix(col, cGold, smoothstep(0.84, 1.0, u) * 0.68);
  col *= 0.80 + 0.34 * tissue + 0.08 * fine;

  // Fine luminous meridians and capillary vein tracery.
  float rc = phi * 44.0 / TAU;
  float rd = abs(fract(rc + 0.5) - 0.5);
  float rib = exp(-rd * rd / 0.0020) * smoothstep(0.03, 0.16, u);
  float ribHalo = exp(-rd * rd / 0.028) * 0.22;
  float vw = fbm(vec2(phi * 6.0, u * 10.0 - uTime * 0.10));
  float vein = smoothstep(0.80, 0.99, abs(sin(phi * 88.0 + vw * 4.0 + u * 9.0))) * 0.16;
  float travel = 0.55 + 0.45 * sin(u * 13.0 - uTime * 2.3 + phi * 2.0);
  vec3 ribCol = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.95, 0.78), smoothstep(0.55, 1.0, u));
  col += ribCol * (rib * 0.50 + ribHalo + vein) * travel * (0.35 + 0.65 * u);

  // Pearlescent micromotes embedded in the dome glass.
  vec2 g = vec2(phi * 24.0, u * 30.0);
  vec2 cell = floor(g), f = fract(g);
  float h = hash21(cell);
  if(h > 0.905){
    vec2 ctr = vec2(hash21(cell + 11.3), hash21(cell + 27.9));
    float d = length(f - ctr);
    float dotv = (1.0 - smoothstep(0.02, 0.17, d)) * (0.55 + 0.45 * sin(uTime * 2.1 + h * 40.0));
    float domeMask = 1.0 - smoothstep(0.18, 0.76, u);
    vec3 pearl = mix(vec3(1.0, 0.94, 0.84), vec3(0.94, 0.86, 1.0), hash21(cell + 5.0));
    col += pearl * dotv * domeMask * 0.72;
  }

  vec3 L = normalize(vec3(-0.35, 0.85, 0.65));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 46.0);
  float sheen = pow(max(dot(N, H), 0.0), 9.0);
  float back = max(dot(-N, L), 0.0);
  col += vec3(1.0, 0.92, 0.74) * (spec * 0.95 + sheen * 0.16);
  col += vec3(1.0, 0.40, 0.20) * back * back * 0.24;
  col += vec3(1.0, 0.87, 0.62) * fres * 0.52;
  col += vec3(1.0, 0.78, 0.52) * vPulse * 0.08 * (1.0 - u);

  float alpha = 0.14 + 0.42 * fres + 0.13 * smoothstep(0.70, 1.0, u) + rib * 0.26 + spec * 0.28;
  alpha *= 0.86 + 0.24 * tissue;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
}`;

const BELL_INNER_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vPhi;
varying float vPulse;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  float u = vU, phi = vPhi;

  float tissue = fbm(vec2(phi * 4.0 - uTime * 0.06, u * 9.0 + uTime * 0.05));
  vec3 col = mix(vec3(0.52, 0.05, 0.14), vec3(0.96, 0.26, 0.24), smoothstep(0.08, 0.65, u));
  col = mix(col, vec3(1.0, 0.62, 0.38), smoothstep(0.60, 0.95, u) * 0.60);
  col = mix(col, vec3(1.0, 0.88, 0.62), smoothstep(0.88, 1.0, u) * 0.80);
  col *= 0.78 + 0.36 * tissue;

  float c1 = phi * 32.0 / TAU;
  float d1 = abs(fract(c1 + 0.5) - 0.5);
  float canal = exp(-d1 * d1 / 0.0018) * smoothstep(0.06, 0.25, u);
  float c2 = phi * 64.0 / TAU;
  float d2 = abs(fract(c2 + 0.5) - 0.5);
  float fineCanal = exp(-d2 * d2 / 0.004) * 0.35 * smoothstep(0.25, 0.55, u);
  float canalGlow = exp(-d1 * d1 / 0.030) * 0.18;
  float r1 = (u - 0.52) / 0.045;
  float r2 = (u - 0.78) / 0.032;
  float rings = exp(-r1 * r1) * 0.45 + exp(-r2 * r2) * 0.35;
  float muscle = 0.5 + 0.5 * sin(u * 95.0 + tissue * 3.0);
  float pulselight = 0.65 + 0.35 * sin(u * 16.0 - uTime * 2.4);

  vec3 gold = vec3(1.0, 0.84, 0.54);
  col += gold * (canal * 0.75 + fineCanal + canalGlow + rings) * pulselight;
  col += vec3(1.0, 0.45, 0.35) * muscle * 0.08;
  vec3 L = normalize(vec3(-0.35, 0.85, 0.65));
  vec3 H = normalize(L + V);
  col += vec3(1.0, 0.92, 0.76) * pow(max(dot(N, H), 0.0), 36.0) * 0.55;
  col += gold * fres * 0.48;
  col += vec3(1.0, 0.72, 0.40) * vPulse * 0.06;

  float alpha = 0.13 + 0.36 * fres + canal * 0.42 + fineCanal * 0.20 + rings * 0.22 + 0.12 * smoothstep(0.85, 1.0, u);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.86));
}`;

function rimVS(rad, offset) {
  return `
attribute float aPhi;
attribute float aCross;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vPhi;
varying float vCross;
void main(){
  float phi = aPhi, cr = aCross;
  vec3 c = bellSurface(1.0, phi, uTime, 0.0);
  vec3 n = bellNormal(1.0, phi, uTime, 0.0, 1.0);
  vec3 dphi = normalize(vec3(-sin(phi), 0.0, cos(phi)));
  vec3 bin = normalize(cross(dphi, n));
  float rad = ${rad.toFixed(4)};
  vec3 p = c + n * (${offset.toFixed(4)} + cos(cr) * rad * 0.95) + bin * (sin(cr) * rad * 0.72);
  vec3 nn = normalize(n * cos(cr) + bin * sin(cr));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * nn);
  vPhi = phi;
  vCross = cr;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
}

const RIM_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vPhi;
varying float vCross;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.8);
  float shim = 0.75 + 0.25 * sin(vPhi * 16.0 - uTime * 2.4 + sin(vCross) * 1.5);
  vec3 gold = vec3(1.0, 0.87, 0.60);
  vec3 hot = vec3(1.0, 0.97, 0.84);
  vec3 col = mix(gold, hot, 0.45 + 0.45 * fres) * shim;
  col += vec3(1.0, 0.70, 0.42) * 0.20 * sin(vPhi * 8.0 + uTime);
  gl_FragColor = vec4(col, 0.86 + 0.12 * fres);
}`;

const RIM_THREAD_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vPhi;
varying float vCross;
void main(){
  float shim = 0.50 + 0.30 * sin(vPhi * 16.0 - uTime * 2.4);
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.78), shim);
}`;

const RIB_VS = `
attribute float aU;
attribute float aPhi;
attribute float aSide;
attribute float aKind;
attribute float aSeed;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vSide;
varying float vKind;
varying float vSeed;
void main(){
  float u = aU;
  float phi = aPhi + 0.010 * sin(u * 9.0 + aSeed * 20.0);
  float w = mix(0.011, 0.0045, aKind) * (0.55 + 0.45 * u);
  float rEst = max(1.52 * pow(max(sin(u * 1.5707963), 0.0), 0.86), 0.16);
  phi += aSide * w / rEst;
  vec3 p = bellSurface(u, phi, uTime, 0.010);
  vec3 n = bellNormal(u, phi, uTime, 0.010, 1.0);
  p += n * mix(0.006, 0.002, aKind);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vU = u;
  vSide = aSide;
  vKind = aKind;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const RIB_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vSide;
varying float vKind;
varying float vSeed;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  float across = exp(-vSide * vSide * 2.2);
  float travel = 0.55 + 0.45 * sin(vU * 15.0 - uTime * 2.5 + vSeed * 14.0);
  vec3 col = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.95, 0.76), smoothstep(0.45, 1.0, vU));
  col *= 0.75 + 0.45 * travel;
  col += vec3(1.0, 0.94, 0.80) * fres * 0.35;
  float alpha = across * (0.58 - 0.20 * vKind) * (0.6 + 0.4 * travel) + fres * 0.08;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
}`;

const ORGAN_VS = `
attribute float aU;
attribute float aPhi;
attribute float aV;
attribute float aKind;
attribute float aSeed;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vV;
varying float vKind;
varying float vSeed;
vec3 organPoint(float u, float v, float phi, float kind, float seed, float t){
  if(kind > 0.5){
    float p = pulseWave(t - 0.30 - 0.30 * u);
    float rad = (0.16 + 0.13 * sin(PI * clamp(u, 0.0, 1.0))) * (1.0 + 0.07 * p);
    rad += 0.018 * sin(v * 8.0 + u * 12.0 - t * 1.6 + seed * 10.0);
    float y = 1.34 - 0.52 * u + 0.04 * p;
    float a = phi + v * 0.42;
    return vec3(rad * cos(a), y, rad * sin(a));
  }
  float w = 0.21 * sin(PI * clamp((u - 0.22) / 0.42, 0.0, 1.0));
  float a = phi + v * w;
  vec3 c = bellSurface(u, a, t, -0.085);
  vec3 n = bellNormal(u, a, t, -0.085, -1.0);
  float ruf = 0.022 * sin(v * 9.0 + u * 18.0 - t * 1.9 + seed * 12.0) + 0.016 * (1.0 - v * v);
  return c + n * ruf;
}
void main(){
  vec3 p = organPoint(aU, aV, aPhi, aKind, aSeed, uTime);
  vec3 pu = organPoint(min(aU + 0.006, 1.0), aV, aPhi, aKind, aSeed, uTime) - organPoint(max(aU - 0.006, 0.0), aV, aPhi, aKind, aSeed, uTime);
  vec3 pv = organPoint(aU, aV + 0.02, aPhi, aKind, aSeed, uTime) - organPoint(aU, aV - 0.02, aPhi, aKind, aSeed, uTime);
  vec3 n = normalize(cross(pu, pv) + vec3(0.0, 0.0001, 0.0));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vU = aU;
  vV = aV;
  vKind = aKind;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ORGAN_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vU;
varying float vV;
varying float vKind;
varying float vSeed;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  float veins = smoothstep(0.60, 0.98, abs(sin(vV * 14.0 + vU * 22.0 - uTime * 2.0 + vSeed * 10.0)));
  vec3 col = mix(vec3(0.86, 0.13, 0.28), vec3(1.0, 0.58, 0.36), smoothstep(0.25, 0.95, vU));
  col += vec3(1.0, 0.88, 0.58) * veins * 0.45;
  if(vKind > 0.5) col = mix(col, vec3(1.0, 0.78, 0.46), 0.35);
  col += vec3(1.0, 0.90, 0.70) * fres * 0.35;
  float alpha = 0.62 + 0.18 * fres + 0.12 * veins;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
}`;

const ARM_VS = `
attribute float aS;
attribute float aV;
attribute float aPhase;
attribute float aAng0;
attribute float aSeed;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vS;
varying float vV;
varying float vSeed;
vec3 armPoint(float s, float v, float phase, float ang0, float seed, float t){
  float p = pulseWave(t - 0.35 - 0.55 * s);
  float rad = 0.22 + 0.30 * pow(clamp(s, 0.0, 1.0), 1.25) + 0.075 * sin(s * 6.5 - t * 1.15 + phase);
  rad *= 1.0 + 0.06 * p;
  float ang = ang0 + 1.45 * s + 0.28 * sin(s * 3.8 - t * 0.85 + phase);
  float y = 1.18 - 3.48 * s + 0.065 * sin(s * 5.0 - t * 1.4 + phase) * s + 0.055 * p * (1.0 - s);
  vec3 center = vec3(rad * cos(ang), y, rad * sin(ang));

  float twist = ang0 + 2.8 * s + 0.45 * sin(s * 4.5 - t * 0.95 + phase);
  vec3 W = normalize(vec3(cos(twist), 0.16 * sin(s * 4.0 + phase), sin(twist)));
  vec3 T = normalize(vec3(-0.18 * sin(ang), -1.0, 0.18 * cos(ang)));
  vec3 Nf = normalize(cross(W, T));

  float halfW = (0.055 + 0.21 * sin(PI * pow(clamp(s, 0.0, 1.0), 0.72))) * (1.0 - 0.30 * s);
  halfW *= 1.0 + 0.16 * sin(s * 26.0 - t * 2.3 + phase + v * 2.5);
  float edge = abs(v);
  float ruf = (0.026 + 0.060 * s) * (0.22 + 0.78 * edge) * sin(v * 6.5 + s * 20.0 - t * 2.1 + phase);
  ruf += 0.014 * sin(v * 17.0 - s * 34.0 + t * 2.9 + phase);
  ruf += 0.008 * sin(v * 29.0 + s * 52.0 - t * 3.6 + phase);
  return center + W * (v * halfW) + Nf * ruf;
}
void main(){
  vec3 p = armPoint(aS, aV, aPhase, aAng0, aSeed, uTime);
  vec3 ps = armPoint(min(aS + 0.004, 1.0), aV, aPhase, aAng0, aSeed, uTime) - armPoint(max(aS - 0.004, 0.0), aV, aPhase, aAng0, aSeed, uTime);
  vec3 pv = armPoint(aS, aV + 0.02, aPhase, aAng0, aSeed, uTime) - armPoint(aS, aV - 0.02, aPhase, aAng0, aSeed, uTime);
  vec3 n = normalize(cross(ps, pv) + vec3(0.0, 0.0001, 0.0));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vS = aS;
  vV = aV;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ARM_FS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vS;
varying float vV;
varying float vSeed;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if(dot(N, V) < 0.0) N = -N;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  vec3 L = normalize(vec3(-0.30, 0.90, 0.70));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0);
  float silk = sin(vV * 36.0 + vS * 10.0 - uTime * 0.6 + 2.0 * fbm(vec2(vS * 8.0 + vSeed * 7.0, vV * 4.0)));

  vec3 cDeep = vec3(0.78, 0.10, 0.30);
  vec3 cCoral = vec3(1.00, 0.34, 0.42);
  vec3 cGold = vec3(1.00, 0.82, 0.56);
  vec3 col = mix(cDeep, cCoral, smoothstep(0.0, 0.45, vS));
  col = mix(col, vec3(0.98, 0.46, 0.52), 0.30 * smoothstep(0.50, 1.0, vS));
  col *= 0.85 + 0.18 * silk;

  float edge = smoothstep(0.72, 1.0, abs(vV));
  col += cGold * edge * (0.55 + 0.45 * fres);
  col += cGold * spec * 0.70;
  col += vec3(1.0, 0.62, 0.55) * fres * 0.35;

  float alpha = 0.58 + 0.22 * abs(vV) + 0.18 * fres + 0.12 * edge;
  alpha *= 1.0 - 0.25 * smoothstep(0.80, 1.0, vS);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
}`;

const FILAMENT_VS = `
attribute float aPhi;
attribute float aS;
attribute float aSide;
attribute float aLen;
attribute float aPhase;
attribute float aSeed;
attribute float aWidth;
varying float vS;
varying float vAcross;
varying float vSeed;
vec3 filamentPath(float phi, float s, float len, float phase, float seed, float t){
  vec3 root = bellSurface(1.0, phi, t - 0.55 * s, 0.0);
  vec2 dir = vec2(cos(phi), sin(phi));
  vec2 tangDir = vec2(-sin(phi), cos(phi));
  float amp = (0.050 + 0.055 * seed) * pow(clamp(s, 0.0, 1.0), 1.35);
  float w1 = sin(s * (7.0 + 4.0 * seed) - t * (1.5 + 0.5 * seed) + phase);
  float w2 = sin(s * (13.0 + 5.0 * seed) - t * (2.2 + 0.6 * seed) + phase * 1.7);
  float w3 = cos(s * (4.5 + 2.0 * seed) - t * 0.9 + phase * 0.7);
  vec2 rad = dir * (0.040 * pow(clamp(s, 0.0, 1.0), 1.2) + amp * w3 * 0.65 + amp * w2 * 0.35);
  vec2 tang = tangDir * (amp * w1 + amp * w2 * 0.45);
  vec2 xz = root.xz + rad + tang;
  float rr = length(xz);
  if(rr > 1.72) xz *= 1.72 / rr;
  float y = root.y - len * s + 0.032 * pow(clamp(s, 0.0, 1.0), 1.5) * sin(s * 9.0 - t * 2.0 + phase);
  return vec3(xz.x, y, xz.y);
}
void main(){
  vec3 c = filamentPath(aPhi, aS, aLen, aPhase, aSeed, uTime);
  vec3 cn = filamentPath(aPhi, min(aS + 0.012, 1.0), aLen, aPhase, aSeed, uTime);
  vec4 mv0 = modelViewMatrix * vec4(c, 1.0);
  vec4 mv1 = modelViewMatrix * vec4(cn, 1.0);
  vec3 T = normalize(mv1.xyz - mv0.xyz + vec3(0.0, -0.0001, 0.0));
  vec3 S = cross(T, vec3(0.0, 0.0, 1.0));
  float sl = length(S);
  S = sl > 0.0001 ? S / sl : vec3(1.0, 0.0, 0.0);
  float w = aWidth * (1.0 - 0.76 * aS) * (0.85 + 0.15 * sin(aS * 18.0 - uTime * 3.0 + aPhase));
  mv0.xyz += S * (aSide * w);
  gl_Position = projectionMatrix * mv0;
  vS = aS;
  vAcross = aSide;
  vSeed = aSeed;
}`;

const FILAMENT_FS = `
varying float vS;
varying float vAcross;
varying float vSeed;
void main(){
  float cx = exp(-vAcross * vAcross * 2.2);
  float shimmer = 0.74 + 0.26 * sin(vS * 28.0 - uTime * 3.4 + vSeed * 18.0);
  vec3 cRoot = vec3(1.0, 0.88, 0.62);
  vec3 cMid  = vec3(1.0, 0.62, 0.45);
  vec3 cTip  = vec3(1.0, 0.44, 0.56);
  vec3 col = mix(cRoot, cMid, smoothstep(0.0, 0.55, vS));
  col = mix(col, cTip, smoothstep(0.45, 1.0, vS));
  col *= shimmer;
  col += vec3(1.0, 0.96, 0.84) * pow(cx, 3.0) * 0.30;
  float alpha = cx * (0.80 - 0.36 * vS);
  #ifdef ADDITIVE
    alpha *= 0.55;
    col = mix(col, vec3(1.0, 0.85, 0.60), 0.25);
  #endif
  gl_FragColor = vec4(col, alpha);
}`;

const PEARL_VS = `
attribute float aU;
attribute float aPhi;
attribute float aSide;
attribute float aV;
attribute float aSize;
attribute float aSeed;
attribute float aKind;
varying float vSide;
varying float vV;
varying float vSeed;
varying float vKind;
void main(){
  float inset = aKind > 0.5 ? 0.022 : 0.012;
  vec3 c = bellSurface(aU, aPhi, uTime, inset);
  vec3 n = bellNormal(aU, aPhi, uTime, inset, 1.0);
  vec3 tp = normalize(vec3(-sin(aPhi), 0.0, cos(aPhi)) + vec3(0.0001, 0.0, 0.0));
  vec3 tu = normalize(cross(n, tp) + vec3(0.0, 0.0001, 0.0));
  float sh = 0.70 + 0.30 * sin(uTime * 2.3 + aSeed * 38.0);
  float sz = aSize * (0.85 + 0.30 * sh);
  vec3 p = c + tp * (aSide * sz) + tu * (aV * sz) + n * 0.007;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  vSide = aSide;
  vV = aV;
  vSeed = aSeed;
  vKind = aKind;
}`;

const PEARL_FS = `
varying float vSide;
varying float vV;
varying float vSeed;
varying float vKind;
void main(){
  float d = length(vec2(vSide, vV));
  float g = exp(-d * d * 3.6) * (1.0 - smoothstep(0.68, 1.0, d));
  vec3 pearl = mix(vec3(1.0, 0.94, 0.82), vec3(0.95, 0.88, 1.0), fract(vSeed * 7.3));
  pearl = mix(pearl, vec3(1.0, 0.90, 0.62), vKind * 0.5);
  float tw = 0.55 + 0.45 * sin(uTime * 2.0 + vSeed * 30.0);
  gl_FragColor = vec4(pearl, g * tw * (vKind > 0.5 ? 0.75 : 0.60));
}`;

const CORE_VS = `
attribute float aKind;
attribute float aSeed;
attribute float aSide;
attribute float aV;
attribute float aU;
varying float vSide;
varying float vV;
varying float vKind;
varying float vSeed;
void main(){
  float p = pulseWave(uTime - 0.25);
  vec3 c;
  float sz;
  if(aKind < 0.5){
    c = vec3(0.0, 1.28 + 0.055 * p, 0.0);
    sz = 0.62;
  } else {
    c = bellSurface(0.42, aU, uTime, -0.10);
    sz = 0.26 * (0.90 + 0.20 * p);
  }
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += vec2(aSide, aV) * sz;
  gl_Position = projectionMatrix * mv;
  vSide = aSide;
  vV = aV;
  vKind = aKind;
  vSeed = aSeed;
}`;

const CORE_FS = `
varying float vSide;
varying float vV;
varying float vKind;
varying float vSeed;
void main(){
  float d = length(vec2(vSide, vV));
  float g = exp(-d * d * 3.4) * (1.0 - smoothstep(0.72, 1.0, d));
  vec3 col = vKind < 0.5 ? vec3(1.0, 0.58, 0.26) : vec3(1.0, 0.82, 0.48);
  float inten = vKind < 0.5 ? 0.42 : 0.60;
  gl_FragColor = vec4(col, g * inten * (0.85 + 0.15 * sin(uTime * 1.8 + vSeed * 20.0)));
}`;

function bellGeo(uSegs, phiSegs, inset) {
  const b = new Builder(['aU', 'aPhi']);
  const base = 0;
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    for (let j = 0; j <= phiSegs; j++) {
      const phi = j / phiSegs * TAU;
      b.v(restBell(u, phi, inset), { aU: u, aPhi: phi });
    }
  }
  b.grid(base, uSegs, phiSegs);
  return b.build();
}

function rimGeo(steps, crossSteps) {
  const b = new Builder(['aPhi', 'aCross']);
  const base = 0;
  for (let i = 0; i <= steps; i++) {
    const phi = i / steps * TAU;
    const rp = restBell(1, phi, 0);
    for (let j = 0; j <= crossSteps; j++) {
      const cr = j / crossSteps * TAU;
      b.v([rp[0] + 0.026 * Math.cos(cr), rp[1] + 0.020 * Math.sin(cr), rp[2]], { aPhi: phi, aCross: cr });
    }
  }
  b.grid(base, steps, crossSteps);
  return b.build();
}

function ribGeo() {
  const b = new Builder(['aU', 'aPhi', 'aSide', 'aKind', 'aSeed']);
  const NR = 44, SEG = 44;
  for (let k = 0; k < NR; k++) {
    const phi0 = k * TAU / NR + (hash(k + 7) - 0.5) * 0.018;
    const seed = hash(k + 101);
    let base = b.pos.length / 3;
    for (let s = 0; s <= SEG; s++) {
      const u = 0.04 + 0.955 * s / SEG;
      for (let side = 0; side < 2; side++) {
        b.v(restBell(u, phi0, 0.010), { aU: u, aPhi: phi0, aSide: side ? 1 : -1, aKind: 0, aSeed: seed });
      }
    }
    for (let s = 0; s < SEG; s++) {
      const a = base + s * 2;
      b.tri(a, a + 1, a + 2);
      b.tri(a + 1, a + 3, a + 2);
    }
    for (let br = 0; br < 4; br++) {
      const u0 = 0.28 + br * 0.16 + hash(k * 7 + br) * 0.03;
      const dphi = (br % 2 === 0 ? 1 : -1) * 0.055;
      base = b.pos.length / 3;
      const BSEG = 6;
      for (let s = 0; s <= BSEG; s++) {
        const f = s / BSEG;
        const u = u0 + 0.085 * f;
        const phi = phi0 + dphi * f * f;
        for (let side = 0; side < 2; side++) {
          b.v(restBell(u, phi, 0.010), { aU: u, aPhi: phi, aSide: side ? 1 : -1, aKind: 1, aSeed: seed });
        }
      }
      for (let s = 0; s < BSEG; s++) {
        const a = base + s * 2;
        b.tri(a, a + 1, a + 2);
        b.tri(a + 1, a + 3, a + 2);
      }
    }
  }
  return b.build();
}

function organGeo() {
  const b = new Builder(['aU', 'aPhi', 'aV', 'aKind', 'aSeed']);
  for (let k = 0; k < 8; k++) {
    const phi0 = (k + 0.5) * TAU / 8;
    const seed = hash(k + 211);
    const NU = 22, NV = 10, base = b.pos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = 0.24 + 0.38 * i / NU;
      for (let j = 0; j <= NV; j++) {
        const v = -1 + 2 * j / NV;
        const w = 0.21 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 0.22) / 0.42)));
        const phi = phi0 + v * w;
        b.v(restBell(u, phi, -0.085), { aU: u, aPhi: phi0, aV: v, aKind: 0, aSeed: seed });
      }
    }
    b.grid(base, NU, NV);
  }
  for (let k = 0; k < 7; k++) {
    const phi0 = k * TAU / 7 + 0.2;
    const seed = hash(k + 307);
    const NU = 14, NV = 6, base = b.pos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      for (let j = 0; j <= NV; j++) {
        const v = -1 + 2 * j / NV;
        const a = phi0 + v * 0.42;
        const rad = 0.16 + 0.13 * Math.sin(Math.PI * u);
        b.v([rad * Math.cos(a), 1.34 - 0.52 * u, rad * Math.sin(a)], { aU: u, aPhi: phi0, aV: v, aKind: 1, aSeed: seed });
      }
    }
    b.grid(base, NU, NV);
  }
  return b.build();
}

function armGeo() {
  const b = new Builder(['aS', 'aV', 'aPhase', 'aAng0', 'aSeed']);
  const NA = 7, NS = 96, NV = 12;
  for (let k = 0; k < NA; k++) {
    const ang0 = k * TAU / NA + 0.28;
    const phase = k * 1.37 + 0.4;
    const seed = hash(k + 401);
    const base = b.pos.length / 3;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      for (let j = 0; j <= NV; j++) {
        const v = -1 + 2 * j / NV;
        const rad = 0.22 + 0.30 * Math.pow(s, 1.25) + 0.075 * Math.sin(s * 6.5 + phase);
        const ang = ang0 + 1.45 * s;
        b.v([rad * Math.cos(ang), 1.18 - 3.48 * s, rad * Math.sin(ang)],
          { aS: s, aV: v, aPhase: phase, aAng0: ang0, aSeed: seed });
      }
    }
    b.grid(base, NS, NV);
  }
  return b.build();
}

function filamentGeo(indices, glow) {
  const b = new Builder(['aPhi', 'aS', 'aSide', 'aLen', 'aPhase', 'aSeed', 'aWidth']);
  const NS = 56, N = 112;
  for (let n = 0; n < indices.length; n++) {
    const i = indices[n];
    const phi = i / N * TAU + (hash(i + 501) - 0.5) * 0.045;
    const seed = hash(i + 601);
    const phase = hash(i + 701) * TAU;
    const len = (i % 7 === 0 || (glow && i % 8 === 0))
      ? 3.50 + 0.03 * hash(i + 801)
      : 1.55 + 1.85 * Math.pow(hash(i + 901), 0.72);
    const width = glow ? 0.008 + 0.006 * seed : 0.010 + 0.010 * seed;
    const rp = restBell(1, phi, 0);
    const base = b.pos.length / 3;
    for (let s = 0; s <= NS; s++) {
      const f = s / NS;
      for (let side = 0; side < 2; side++) {
        b.v([rp[0], rp[1] - len * f, rp[2]],
          { aPhi: phi, aS: f, aSide: side ? 1 : -1, aLen: len, aPhase: phase, aSeed: seed, aWidth: width });
      }
    }
    for (let s = 0; s < NS; s++) {
      const a = base + s * 2;
      b.tri(a, a + 1, a + 2);
      b.tri(a + 1, a + 3, a + 2);
    }
  }
  return b.build();
}

function pearlGeo() {
  const b = new Builder(['aU', 'aPhi', 'aSide', 'aV', 'aSize', 'aSeed', 'aKind']);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  function quad(u, phi, size, seed, kind) {
    const p = restBell(u, phi, 0.012);
    const base = b.pos.length / 3;
    for (let c = 0; c < 4; c++) {
      b.v(p, { aU: u, aPhi: phi, aSide: corners[c][0], aV: corners[c][1], aSize: size, aSeed: seed, aKind: kind });
    }
    b.tri(base, base + 1, base + 2);
    b.tri(base + 1, base + 3, base + 2);
  }
  for (let i = 0; i < 340; i++) {
    const u = 0.06 + 0.68 * Math.pow(hash(i * 3 + 1), 0.78);
    const phi = i * 2.399963229728653 + hash(i * 3 + 2) * 0.25;
    quad(u, phi, 0.011 + 0.019 * hash(i * 3 + 3), hash(i * 5 + 7), 0);
  }
  for (let i = 0; i < 40; i++) {
    const phi = (i + 0.5) * TAU / 40 + (hash(i + 999) - 0.5) * 0.03;
    quad(1.0, phi, 0.020 + 0.014 * hash(i + 1111), hash(i + 1201), 1);
  }
  return b.build();
}

function coreGeo() {
  const b = new Builder(['aKind', 'aSeed', 'aSide', 'aV', 'aU']);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  function quad(kind, seed, u) {
    const p = kind < 0.5 ? [0, 1.28, 0] : restBell(0.42, u, -0.10);
    const base = b.pos.length / 3;
    for (let c = 0; c < 4; c++) {
      b.v(p, { aKind: kind, aSeed: seed, aSide: corners[c][0], aV: corners[c][1], aU: u });
    }
    b.tri(base, base + 1, base + 2);
    b.tri(base + 1, base + 3, base + 2);
  }
  quad(0, 0, 0);
  for (let k = 0; k < 8; k++) quad(1, hash(k + 1301), (k + 0.5) * TAU / 8);
  return b.build();
}

export function makeJelly() {
  const uTime = { value: 0 };
  const group = new THREE.Group();
  group.name = 'EmberVeilJelly';

  function add(geo, vs, fs, order, additive) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: COMMON + '\n' + vs,
      fragmentShader: COMMON + '\n' + (additive ? '#define ADDITIVE\n' : '') + fs,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  add(bellGeo(56, 144, 0.000), bellVS(0.000, 1.0), BELL_OUTER_FS, 0, false);
  add(ribGeo(), RIB_VS, RIB_FS, 1, false);
  add(pearlGeo(), PEARL_VS, PEARL_FS, 2, true);
  add(coreGeo(), CORE_VS, CORE_FS, 3, true);
  add(organGeo(), ORGAN_VS, ORGAN_FS, 4, false);
  add(bellGeo(44, 120, -0.045), bellVS(-0.045, -1.0), BELL_INNER_FS, 5, false);
  add(rimGeo(256, 10), rimVS(0.026, 0.000), RIM_FS, 6, false);
  add(rimGeo(256, 4), rimVS(0.008, 0.022), RIM_THREAD_FS, 7, true);
  add(armGeo(), ARM_VS, ARM_FS, 8, false);

  const mainIdx = [], glowIdx = [];
  for (let i = 0; i < 112; i++) (i % 4 === 0 ? glowIdx : mainIdx).push(i);
  add(filamentGeo(mainIdx, false), FILAMENT_VS, FILAMENT_FS, 9, false);
  add(filamentGeo(glowIdx, true), FILAMENT_VS, FILAMENT_FS, 10, true);

  return {
    group,
    update(t) { uTime.value = t; },
  };
}
