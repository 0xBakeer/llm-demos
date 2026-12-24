import * as THREE from './three.js';

/* Glasswing manta ray — procedural geometry, shader-driven wingbeat, celestial skin.
   Local frame: Y up, swims toward +Z. Wingspan 7.8, nose z ~ 1.35, tail to z = -5.
   The returned group carries no transform; all motion happens in vertex shaders. */

// ---------------------------------------------------------------------------
// Small vector helpers
// ---------------------------------------------------------------------------
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function norm3(a) {
  const l = len3(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
function basis(n) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm3(cross3(up, n));
  return [u, cross3(n, u)];
}

// ---------------------------------------------------------------------------
// Rest-pose parametric surface (kept in sync with WING_GLSL)
// ---------------------------------------------------------------------------
function leadZ(s) {
  return 1.08 - 1.02 * s - 0.82 * Math.pow(s, 2.15)
    + 0.06 * Math.sin(Math.PI * s)
    + 0.05 * Math.exp(-Math.pow((s - 0.18) / 0.10, 2));
}
function trailZ(s) {
  return -1.28 + 0.52 * Math.pow(s, 1.55) + 0.04 * Math.sin(2 * Math.PI * s) * s;
}
function profile(v) {
  return Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, v)))), 0.68);
}
function halfThick(s, v, side) {
  const core = 0.245 * Math.exp(-Math.pow(s / 0.235, 2));
  const disc = 0.052 * Math.pow(Math.max(0, 1 - s * s), 0.8);
  return (core + disc) * profile(v) * (side > 0 ? 1.12 : 0.88);
}
function waveY(s, v, t) {
  const ph = t * 1.28 - s * 2.55 - v * 0.75;
  const env = Math.pow(s, 1.55);
  return 0.80 * env * Math.sin(ph)
    + 0.13 * env * Math.sin(2 * ph + 0.7)
    + 0.085 * Math.pow(s, 1.8) * Math.sin(t * 2.05 - s * 3.3 - v * 4.5) * Math.sin(Math.PI * v)
    + 0.34 * Math.pow(s, 1.9) * (v - 0.35) * Math.cos(ph);
}
function surfacePos(u, v, side, t) {
  const s = Math.min(Math.abs(u), 0.9995);
  const sgn = u < 0 ? -1 : 1;
  const ph = t * 1.28 - s * 2.55 - v * 0.75;
  const z = leadZ(s) + (trailZ(s) - leadZ(s)) * v;
  const x = sgn * 3.9 * s * (1 - 0.015 * s * s * (1 - Math.cos(ph)));
  const yc = 0.03 * Math.sin(Math.PI * v) * (1 - s)
    + 0.20 * Math.pow(s, 3.4) * (0.4 + 0.6 * v);
  const y = yc + side * halfThick(s, v, side) + waveY(s, v, t) + 0.055 * Math.sin(t * 0.82);
  return [x, y, z];
}
function surfaceNormal(u, v, side, t) {
  const e = 0.003;
  const ua = Math.max(-0.998, Math.min(0.998, u - e));
  const ub = Math.max(-0.998, Math.min(0.998, u + e));
  const va = Math.max(0, Math.min(1, v - e));
  const vb = Math.max(0, Math.min(1, v + e));
  const pu = sub3(surfacePos(ub, v, side, t), surfacePos(ua, v, side, t));
  const pv = sub3(surfacePos(u, vb, side, t), surfacePos(u, va, side, t));
  return scale3(norm3(cross3(pu, pv)), side);
}

// ---------------------------------------------------------------------------
// Geometry builders (one batched skin mesh + batched overlay meshes)
// ---------------------------------------------------------------------------
function skinBuilder() {
  return { p: [], n: [], uv: [], par: [], part: [], aux: [], idx: [] };
}
function skinVert(b, d) {
  const i = b.p.length / 3;
  b.p.push(d.p[0], d.p[1], d.p[2]);
  b.n.push(d.n[0], d.n[1], d.n[2]);
  b.uv.push(d.uv[0], d.uv[1]);
  b.par.push(d.par[0], d.par[1]);
  b.part.push(d.part);
  b.aux.push(d.aux[0], d.aux[1]);
  return i;
}
function skinGrid(b, nu, nv, fn) {
  const base = b.p.length / 3;
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) skinVert(b, fn(i / nu, j / nv));
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j;
      const c = a + (nv + 1);
      b.idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
}
function skinGeometry(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('aParam', new THREE.Float32BufferAttribute(b.par, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(b.part, 1));
  g.setAttribute('aAux', new THREE.Float32BufferAttribute(b.aux, 2));
  g.setIndex(b.idx);
  return g;
}

function overlayBuilder() {
  return { p: [], par: [], rel: [], uv: [], aux: [], idx: [] };
}
function ovPush(b, p, par, rel, uv, aux) {
  const i = b.p.length / 3;
  b.p.push(p[0], p[1], p[2]);
  b.par.push(par[0], par[1]);
  b.rel.push(rel[0], rel[1], rel[2]);
  b.uv.push(uv[0], uv[1]);
  b.aux.push(aux[0], aux[1]);
  return i;
}
function overlayGeometry(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('aParam', new THREE.Float32BufferAttribute(b.par, 2));
  g.setAttribute('aRel', new THREE.Float32BufferAttribute(b.rel, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('aAux', new THREE.Float32BufferAttribute(b.aux, 2));
  if (b.idx.length) g.setIndex(b.idx);
  return g;
}
function overlayPointGeometry(pts) {
  const g = new THREE.BufferGeometry();
  const p = [], par = [], rel = [], uv = [], aux = [];
  for (const s of pts) {
    const P = surfacePos(s.u, s.v, s.side, 0);
    const N = surfaceNormal(s.u, s.v, s.side, 0);
    const pos = add3(P, scale3(N, 0.015));
    p.push(pos[0], pos[1], pos[2]);
    par.push(s.u, s.v);
    rel.push(N[0] * 0.003, N[1] * 0.003, N[2] * 0.003);
    uv.push(s.phase, s.tint);
    aux.push(s.side, s.size);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aParam', new THREE.Float32BufferAttribute(par, 2));
  g.setAttribute('aRel', new THREE.Float32BufferAttribute(rel, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aAux', new THREE.Float32BufferAttribute(aux, 2));
  return g;
}

// ---------------------------------------------------------------------------
// Shared GLSL for the animated wing surface and tail
// ---------------------------------------------------------------------------
const WING_GLSL = /* glsl */`
const float PI = 3.141592653589793;
float wLeadZ(float s){
  return 1.08 - 1.02*s - 0.82*pow(s,2.15) + 0.06*sin(PI*s)
       + 0.05*exp(-pow((s-0.18)/0.10,2.0));
}
float wTrailZ(float s){
  return -1.28 + 0.52*pow(s,1.55) + 0.04*sin(2.0*PI*s)*s;
}
float wProfile(float v){
  return pow(max(0.0, sin(PI*clamp(v,0.0,1.0))), 0.68);
}
float wHalfThick(float s, float v, float side){
  float core = 0.245*exp(-pow(s/0.235,2.0));
  float disc = 0.052*pow(max(0.0,1.0-s*s),0.8);
  return (core+disc)*wProfile(v)*(side>0.0?1.12:0.88);
}
float wWave(float s, float v, float t){
  float ph = t*1.28 - s*2.55 - v*0.75;
  float env = pow(s,1.55);
  return 0.80*env*sin(ph)
       + 0.13*env*sin(2.0*ph+0.7)
       + 0.085*pow(s,1.8)*sin(t*2.05 - s*3.3 - v*4.5)*sin(PI*v)
       + 0.34*pow(s,1.9)*(v-0.35)*cos(ph);
}
vec3 surfacePoint(float u, float v, float side, float t){
  float s = min(abs(u), 0.9995);
  float sgn = u < 0.0 ? -1.0 : 1.0;
  float ph = t*1.28 - s*2.55 - v*0.75;
  float z = mix(wLeadZ(s), wTrailZ(s), v);
  float x = sgn*3.9*s*(1.0 - 0.015*s*s*(1.0-cos(ph)));
  float yc = 0.03*sin(PI*v)*(1.0-s) + 0.20*pow(s,3.4)*(0.4+0.6*v);
  float y = yc + side*wHalfThick(s,v,side) + wWave(s,v,t) + 0.055*sin(t*0.82);
  return vec3(x,y,z);
}
vec3 surfaceNormal(float u, float v, float side, float t){
  float e = 0.003;
  float ua = clamp(u-e,-0.998,0.998);
  float ub = clamp(u+e,-0.998,0.998);
  float va = clamp(v-e,0.0,1.0);
  float vb = clamp(v+e,0.0,1.0);
  vec3 pu = surfacePoint(ub,v,side,t) - surfacePoint(ua,v,side,t);
  vec3 pv = surfacePoint(u,vb,side,t) - surfacePoint(u,va,side,t);
  return normalize(cross(pu,pv))*side;
}
vec3 tailOffset(float tl, float t){
  float x = sin(t*1.25 - tl*4.2)*0.34*pow(tl,1.6)
          + 0.16*sin(t*0.68 - tl*2.0 + 0.8)*tl*tl;
  float y = 0.22*sin(t*1.05 - tl*3.1 + 1.0)*pow(tl,1.5) + 0.10*tl*tl;
  return vec3(x,y,0.0);
}
void applyTailWave(inout vec3 p, inout vec3 n, float t){
  float tl = clamp((-p.z - 1.20)/3.80, 0.0, 1.0);
  vec3 o = tailOffset(tl,t);
  p += o + vec3(0.0, 0.055*sin(t*0.82), 0.0);
  float e = 0.01;
  vec3 o1 = tailOffset(clamp(tl+e,0.0,1.0),t);
  vec3 o0 = tailOffset(clamp(tl-e,0.0,1.0),t);
  float dxdz = ((o1.x-o0.x)/(2.0*e))/(-3.80);
  float dydz = ((o1.y-o0.y)/(2.0*e))/(-3.80);
  n = normalize(vec3(n.x - dxdz*n.z, n.y - dydz*n.z, n.z));
}
`;

const SKIN_VERT = /* glsl */`
uniform float uTime;
attribute vec2 aUV;
attribute vec2 aParam;
attribute float aPart;
attribute vec2 aAux;
varying vec2 vUv;
varying vec2 vParam;
varying float vPart;
varying vec2 vAux;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vThick;
${WING_GLSL}
void main(){
  float part = aPart;
  vec3 p = position;
  vec3 n = normal;
  vThick = 1.0;
  if (part < 1.5) {
    float side = part < 0.5 ? 1.0 : -1.0;
    p = surfacePoint(aParam.x, aParam.y, side, uTime);
    n = surfaceNormal(aParam.x, aParam.y, side, uTime);
    vThick = wHalfThick(abs(aParam.x), aParam.y, side);
  } else if (part > 4.5 && part < 5.5) {
    applyTailWave(p, n, uTime);
    vThick = 0.06;
  } else {
    vec3 d = surfacePoint(aParam.x, aParam.y, 1.0, uTime)
           - surfacePoint(aParam.x, aParam.y, 1.0, 0.0);
    p += d;
    vThick = 0.14;
  }
  vec4 wp = modelMatrix * vec4(p,1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vUv = aUV; vParam = aParam; vPart = part; vAux = aAux;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKIN_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying vec2 vParam;
varying float vPart;
varying vec2 vAux;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vThick;

// Explicit sRGB palette
const vec3 C_ABYSS = vec3(0.016,0.043,0.125);
const vec3 C_NAVY  = vec3(0.031,0.098,0.267);
const vec3 C_LAPIS = vec3(0.055,0.180,0.455);
const vec3 C_COBALT= vec3(0.086,0.310,0.665);
const vec3 C_LAGOON= vec3(0.055,0.520,0.690);
const vec3 C_TURQ  = vec3(0.160,0.800,0.800);
const vec3 C_MINT  = vec3(0.720,1.000,0.940);
const vec3 C_GOLD  = vec3(0.960,0.770,0.410);
const vec3 C_AMBER = vec3(0.850,0.560,0.200);
const vec3 C_PEARL = vec3(0.955,0.975,0.975);
const vec3 C_PSHAD = vec3(0.760,0.850,0.900);
const vec3 C_INK   = vec3(0.018,0.040,0.090);

vec3 s2l(vec3 c){
  return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 l2s(vec3 c){
  c = max(c,0.0);
  return mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(vec3(0.0031308), c));
}
float h21(vec2 p){
  p = fract(p*vec2(123.34,456.21));
  p += dot(p,p+45.32);
  return fract(p.x*p.y);
}
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),
             mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y);
}
float fbm(vec2 p){
  float v=0.0, a=0.5;
  for(int i=0;i<4;i++){ v += a*n2(p); p = p*2.03 + vec2(17.1,9.2); a *= 0.5; }
  return v;
}

void dorsalPattern(float u, float v, out vec3 alb, out vec3 emis){
  float s = abs(u);
  float n1 = fbm(vec2(s*5.2, v*4.1) + vec2(0.0, uTime*0.025));
  float n2v = fbm(vec2(s*13.0, v*9.5) - vec2(uTime*0.02, 0.0));

  alb = mix(C_LAPIS, C_COBALT, smoothstep(0.0,0.42,s));
  alb = mix(alb, C_LAGOON, smoothstep(0.20,0.72,s)*0.80);
  alb = mix(alb, C_TURQ, smoothstep(0.50,0.88,s)*0.42 + n1*0.18);
  alb = mix(alb, C_NAVY, smoothstep(0.56,0.94,n1)*0.42);
  alb = mix(alb, C_ABYSS, smoothstep(0.82,1.0,s)*0.72);

  float mask = smoothstep(0.16,0.25,s)*(1.0-smoothstep(0.66,0.78,s))
             * smoothstep(0.36,0.46,v)*(1.0-smoothstep(0.78,0.88,v));
  alb = mix(alb, C_NAVY*0.72, mask*0.55);

  float ang = atan(v-0.38, s+0.055);
  float rays = pow(0.5+0.5*sin(ang*24.0 + n1*1.8), 12.0);
  alb = mix(alb, C_TURQ, rays*0.22*smoothstep(0.14,0.55,s));

  float arc = s*4.8 + 0.50*sin(v*3.2) + 0.30*v + n1*0.25;
  float g = 1.0 - smoothstep(0.0,0.030,abs(fract(arc*0.62)-0.5));
  g *= smoothstep(0.14,0.32,s)*(1.0-smoothstep(0.88,0.99,s));
  g *= 0.45 + 0.55*smoothstep(0.2,0.8,n2v);
  alb = mix(alb, C_GOLD, g*0.62);
  emis = C_GOLD*g*0.16;

  float f1 = v - (0.52 + 0.14*sin(s*6.4 + uTime*0.20) + 0.05*cos(s*12.0 - uTime*0.32));
  float l1 = 1.0 - smoothstep(0.0,0.011,abs(f1));
  float f2 = v - (0.20 + 0.09*sin(s*9.0 - uTime*0.25));
  float l2 = 1.0 - smoothstep(0.0,0.008,abs(f2));
  float flowMask = smoothstep(0.16,0.32,s)*(1.0-smoothstep(0.94,1.0,s));
  float pulse = 0.50 + 0.50*sin(s*16.0 - uTime*2.4);
  emis += C_MINT*l1*(0.35+0.55*pulse)*flowMask*0.85;
  emis += C_TURQ*l2*(0.35+0.45*(1.0-pulse))*flowMask*0.65;

  vec2 mc = vec2(s-0.255,(v-0.31)*1.35);
  float r = length(mc);
  float ring = exp(-pow((r-0.088)/0.014,2.0)) + 0.55*exp(-pow((r-0.135)/0.007,2.0));
  float core = 1.0 - smoothstep(0.020,0.052,r);
  alb = mix(alb, C_GOLD, ring*0.80);
  alb = mix(alb, C_MINT, core*0.75);
  emis += C_GOLD*ring*0.30 + C_MINT*core*0.55;

  vec2 cell = vec2(u*44.0, v*26.0);
  vec2 id = floor(cell), cf = fract(cell);
  float rr = h21(id);
  vec2 sc = vec2(h21(id+13.7), h21(id+29.3));
  float sd = length(cf-sc);
  float st = (1.0-smoothstep(0.02,0.13,sd))*step(0.74,rr);
  float tw = 0.55 + 0.45*sin(uTime*(1.6+2.4*rr) + rr*31.0);
  emis += mix(C_MINT,C_GOLD,step(0.92,rr))*st*tw*1.05;

  alb = mix(alb, C_MINT, smoothstep(0.78,0.98,n2v)*0.06);

  float lead = 1.0 - smoothstep(0.0,0.055,v);
  alb = mix(alb, C_TURQ, lead*0.70);
  float goldEdge = 1.0 - smoothstep(0.0,0.010,abs(v-0.030));
  alb = mix(alb, C_GOLD, goldEdge*0.85);
  emis += C_MINT*goldEdge*0.20;
  float dots = (1.0-smoothstep(0.0,0.014,abs(v-0.955)))*smoothstep(0.55,0.95,fract(s*44.0));
  alb = mix(alb, C_GOLD, dots*0.80);
  emis += C_GOLD*dots*0.28;
}

void ventralPattern(float u, float v, out vec3 alb, out vec3 emis){
  float s = abs(u);
  float n1 = fbm(vec2(s*4.5,v*3.8) + vec2(0.0,uTime*0.02));
  alb = mix(C_PSHAD, C_PEARL, 0.55+0.35*n1);
  alb = mix(alb, mix(C_LAGOON,C_PEARL,0.72), smoothstep(0.62,0.98,s)*0.45);
  float edge = 1.0 - smoothstep(0.0,0.075,min(v,1.0-v));
  alb = mix(alb, C_GOLD, edge*0.28);
  float arc = s*4.8 + 0.50*sin(v*3.2);
  float g = 1.0 - smoothstep(0.0,0.025,abs(fract(arc*0.62)-0.5));
  alb = mix(alb, C_GOLD, g*0.18);
  vec2 cell = vec2(u*40.0,v*22.0);
  vec2 id = floor(cell), cf = fract(cell);
  float rr = h21(id+7.1);
  float sd = length(cf-vec2(h21(id+3.2),h21(id+19.8)));
  float st = (1.0-smoothstep(0.02,0.11,sd))*step(0.84,rr);
  emis = C_MINT*st*0.30*(0.6+0.4*sin(uTime*2.0+rr*20.0));
}

void main(){
  float part = vPart;
  vec3 alb = C_LAPIS, emis = vec3(0.0);

  if (part < 0.5) {
    dorsalPattern(vParam.x, vParam.y, alb, emis);
  } else if (part < 1.5) {
    ventralPattern(vParam.x, vParam.y, alb, emis);
  } else if (part < 2.5) {
    float a = vUv.x, th = vUv.y;
    alb = mix(C_LAPIS, C_TURQ, smoothstep(0.10,0.95,a)*0.72);
    alb = mix(alb, C_NAVY, 0.22*sin(th*6.2831853));
    float edge = pow(abs(sin(th*3.14159265)), 6.0);
    alb = mix(alb, C_GOLD, edge*0.55);
    emis = C_MINT*edge*smoothstep(0.45,1.0,a)*0.55;
    emis += C_GOLD*(1.0-smoothstep(0.0,0.07,abs(fract(a*5.0)-0.5)))*0.22;
  } else if (part < 3.5) {
    alb = C_INK;
    vec3 ed = normalize(vNormal);
    float gl = pow(max(dot(ed, normalize(vec3(-0.30,0.40,0.86))),0.0), 26.0);
    float band = smoothstep(0.72,0.90,abs(ed.z))*0.4;
    alb = mix(alb, C_GOLD, band);
    emis = C_MINT*gl*0.85 + C_GOLD*0.03;
  } else if (part < 4.5) {
    float dark = 1.0 - smoothstep(0.06,0.34,abs(vUv.y-0.5));
    dark *= smoothstep(0.0,0.18,vUv.x)*(1.0-smoothstep(0.82,1.0,vUv.x));
    alb = mix(C_PSHAD, C_INK, dark*0.96);
    emis = C_MINT*(1.0-dark)*0.05;
  } else if (part < 5.5) {
    float tl = vParam.x;
    alb = mix(C_LAPIS, C_NAVY, tl*0.60);
    float stripe = 1.0 - smoothstep(0.0,0.22,abs(vUv.y-0.25));
    alb = mix(alb, C_TURQ, stripe*0.80);
    float bands = smoothstep(0.92,0.99,abs(sin(tl*22.0)));
    alb = mix(alb, C_GOLD, bands*(1.0-tl)*0.80);
    emis = C_MINT*stripe*0.35 + C_MINT*smoothstep(0.74,1.0,tl)*0.80
         + C_GOLD*bands*(1.0-tl)*0.35;
  } else if (part < 6.5) {
    alb = C_GOLD;
    emis = C_AMBER*0.18;
  } else if (part < 7.5) {
    float r = vUv.x;
    alb = mix(C_INK*0.55, C_PEARL, smoothstep(0.78,0.92,r));
    alb = mix(alb, C_GOLD, smoothstep(0.92,0.99,r)*0.70);
  } else {
    alb = C_MINT;
    emis = C_MINT*1.20;
  }

  vec3 A = s2l(alb);
  vec3 E = s2l(min(emis, vec3(1.6)));

  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N,V),0.0,1.0);
  float fres = pow(1.0-ndv, 3.0);
  vec3 L1 = normalize(vec3(-0.42, 0.80, 0.58));
  vec3 L2 = normalize(vec3( 0.65,-0.30, 0.48));
  vec3 L3 = normalize(vec3( 0.10, 0.25,-0.95));
  float d1 = max(dot(N,L1),0.0);
  float d2 = max(dot(N,L2),0.0);
  float d3 = max(dot(N,L3),0.0);
  vec3 H = normalize(L1+V);
  float nh = max(dot(N,H),0.0);
  float spec = pow(nh,64.0)*0.75 + pow(nh,12.0)*0.12;
  float thin = 1.0 - smoothstep(0.0,0.16,vThick);
  float sss = max(dot(-N,L1),0.0)*thin;

  vec3 lin = A*(0.16 + 0.82*d1)*s2l(vec3(0.92,0.98,1.0))
           + A*d2*s2l(vec3(0.25,0.62,0.85))*0.42
           + A*d3*s2l(vec3(0.18,0.55,0.75))*0.25;
  lin += s2l(C_TURQ)*sss*0.55;
  lin += mix(s2l(C_MINT),s2l(C_GOLD),0.18)*spec*(0.5+0.5*fres);
  lin += mix(s2l(C_TURQ),s2l(C_MINT),0.55)*fres*(0.45+0.55*d1)*0.75;

  float caust = pow(0.5+0.5*sin((abs(vParam.x)*9.0 + vParam.y*5.0
                + fbm(vec2(vParam.x*6.0,vParam.y*5.0))*3.0) - uTime*0.8), 6.0);
  if (part < 1.5) lin += s2l(C_MINT)*caust*0.055*(0.4+0.6*d1)*thin;

  lin += E;
  lin = vec3(1.0) - exp(-lin*1.08);
  gl_FragColor = vec4(l2s(lin), 1.0);
}
`;

const OVERLAY_VERT = /* glsl */`
uniform float uTime;
attribute vec2 aParam;
attribute vec3 aRel;
attribute vec2 aUV;
attribute vec2 aAux;
varying vec2 vUV;
varying vec2 vAux;
varying float vPulse;
${WING_GLSL}
void main(){
  float side = aAux.x;
  vec3 restP = surfacePoint(aParam.x, aParam.y, side, 0.0);
  vec3 restN = surfaceNormal(aParam.x, aParam.y, side, 0.0);
  vec3 animP = surfacePoint(aParam.x, aParam.y, side, uTime);
  vec3 animN = surfaceNormal(aParam.x, aParam.y, side, uTime);
  vec3 p = animP + animN*0.012 + aRel;
  vUV = aUV;
  vAux = aAux;
  vPulse = 0.5 + 0.5*sin(aUV.x*11.0 - uTime*2.3 + aAux.y*1.9);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
}
`;

const RIBBON_FRAG = /* glsl */`
varying vec2 vUV;
varying vec2 vAux;
varying float vPulse;
void main(){
  float edge = max(0.0, sin(3.14159265*vUV.y));
  float k = mod(vAux.y, 3.0);
  vec3 col = k < 0.5 ? vec3(0.74,1.00,0.95)
           : (k < 1.5 ? vec3(0.22,0.92,0.96) : vec3(0.98,0.79,0.42));
  float a = pow(edge,1.3)*(0.20 + 0.72*pow(vPulse,3.0));
  gl_FragColor = vec4(col, a);
}
`;

const CONST_LINE_FRAG = /* glsl */`
varying vec2 vUV;
varying vec2 vAux;
varying float vPulse;
void main(){
  vec3 col = mod(vAux.y,3.0) < 0.5 ? vec3(0.70,1.00,0.94) : vec3(0.98,0.80,0.44);
  float a = 0.10 + 0.22*pow(vPulse,2.0);
  gl_FragColor = vec4(col, a);
}
`;

const STAR_VERT = 'uniform float uPixelRatio;\n' + OVERLAY_VERT.replace(
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);\n}',
  `  vec4 mv = modelViewMatrix * vec4(p,1.0);
  float tw = 0.55 + 0.45*sin(uTime*(1.3+2.0*fract(aUV.x)) + aUV.x*6.2831853);
  gl_PointSize = aAux.y * uPixelRatio * (9.5/max(2.0,-mv.z)) * (0.75+0.35*tw);
  gl_Position = projectionMatrix * mv;
}`
);

const STAR_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUV;
varying vec2 vAux;
void main(){
  vec2 c = gl_PointCoord*2.0 - 1.0;
  float r2 = dot(c,c);
  if (r2 > 1.0) discard;
  float core = exp(-r2*10.0);
  float halo = exp(-r2*2.4)*0.32;
  float spike = (exp(-abs(c.x)*20.0)+exp(-abs(c.y)*20.0))*exp(-r2*1.8)*0.30;
  float tw = 0.55 + 0.45*sin(uTime*(1.3+2.0*fract(vUV.x)) + vUV.x*6.2831853);
  vec3 col = vUV.y < 0.5 ? vec3(0.74,1.00,0.95)
           : (vUV.y < 1.5 ? vec3(0.98,0.80,0.44) : vec3(0.28,0.92,0.98));
  float a = (core + halo + spike*tw)*(0.45+0.55*tw);
  gl_FragColor = vec4(col, a);
}
`;

const MOTE_VERT = /* glsl */`
uniform float uTime;
uniform float uPixelRatio;
attribute vec2 aMeta;
varying float vAlpha;
varying float vTint;
void main(){
  vec3 p = position;
  p.x += sin(uTime*0.35 + aMeta.x)*0.32;
  p.y += cos(uTime*0.27 + aMeta.x*1.7)*0.26;
  p.z += sin(uTime*0.22 + aMeta.x*0.9)*0.28;
  vec4 mv = modelViewMatrix * vec4(p,1.0);
  gl_PointSize = (2.0 + 3.5*aMeta.y)*uPixelRatio*(8.0/max(2.0,-mv.z));
  vAlpha = 0.18 + 0.28*aMeta.y;
  vTint = aMeta.y;
  gl_Position = projectionMatrix * mv;
}
`;
const MOTE_FRAG = /* glsl */`
varying float vAlpha;
varying float vTint;
void main(){
  vec2 c = gl_PointCoord*2.0 - 1.0;
  float r2 = dot(c,c);
  if (r2 > 1.0) discard;
  float a = exp(-r2*3.2)*vAlpha*(0.7+0.3*sin(vTint*13.0));
  vec3 col = mix(vec3(0.48,0.92,0.98), vec3(0.80,1.00,0.96), vTint);
  gl_FragColor = vec4(col, a);
}
`;

// ---------------------------------------------------------------------------
// Anatomical parts
// ---------------------------------------------------------------------------
function finCenter(a, sgn) {
  return [
    sgn * (0.36 + 0.20 * Math.sin(Math.PI * a * 0.85) - 0.14 * a * a),
    -0.07 - 0.06 * Math.sin(Math.PI * a) + 0.22 * a * a,
    0.85 + 0.495 * a,
  ];
}
function finPoint(a, th, sgn) {
  const c = finCenter(a, sgn);
  const twist = a * 1.15;
  const ct = Math.cos(twist), st = Math.sin(twist);
  const ra = 0.115 * Math.pow(1 - a, 0.9) + 0.008;
  const rb = 0.050 * Math.pow(1 - a, 0.8) + 0.006;
  const lx = Math.cos(th) * rb, ly = Math.sin(th) * ra;
  const ox = lx * ct - ly * st;
  const oy = lx * st + ly * ct + 0.022 * (1 - Math.cos(th)) * a;
  return [c[0] + sgn * ox, c[1] + oy, c[2]];
}
function finSurface(a, th, sgn) {
  const e = 0.003;
  const p = finPoint(a, th, sgn);
  const dt = sub3(finPoint(a, th + e, sgn), finPoint(a, th - e, sgn));
  const da = sub3(finPoint(Math.min(1, a + e), th, sgn), finPoint(Math.max(0, a - e), th, sgn));
  return { p, n: scale3(norm3(cross3(dt, da)), sgn) };
}
function addSphere(b, center, r, nu, nv, part, par, aux) {
  skinGrid(b, nu, nv, (fu, fv) => {
    const phi = fu * Math.PI * 2, theta = fv * Math.PI;
    const d = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
    return { p: add3(center, scale3(d, r)), n: d, uv: [fu, fv], par, part, aux };
  });
}
function addTorus(b, center, axis, R, r, nu, nv, part, par, aux) {
  const nAxis = norm3(axis);
  const [U, V] = basis(nAxis);
  skinGrid(b, nu, nv, (fu, fv) => {
    const phi = fu * Math.PI * 2, psi = fv * Math.PI * 2;
    const rad = add3(scale3(U, Math.cos(phi)), scale3(V, Math.sin(phi)));
    const n = add3(scale3(rad, Math.cos(psi)), scale3(nAxis, Math.sin(psi)));
    const p = add3(add3(center, scale3(rad, R)), scale3(n, r));
    return { p, n, uv: [fu, fv], par, part, aux };
  });
}
function tailCenter(tl) {
  return [
    0.14 * Math.sin(tl * 3.4) * tl + 0.06 * tl * tl,
    0.02 + 0.42 * Math.pow(tl, 2.6) - 0.06 * Math.sin(tl * 4.0) * tl,
    -1.20 - 3.80 * tl,
  ];
}
function tailPoint(tl, th) {
  const c = tailCenter(tl);
  const r = 0.082 * Math.pow(Math.max(0, 1 - tl), 1.35) + 0.0025;
  return [c[0] + r * 0.82 * Math.cos(th), c[1] + r * 1.15 * Math.sin(th), c[2]];
}
function tailNormal(tl, th) {
  const e = 0.002;
  const dt = sub3(tailPoint(tl, th + e), tailPoint(tl, th - e));
  const dl = sub3(tailPoint(Math.min(1, tl + e), th), tailPoint(Math.max(0, tl - e), th));
  return norm3(cross3(dl, dt));
}

function buildSkin() {
  const b = skinBuilder();

  // Continuous dorsal + ventral disc: thick body blending seamlessly into pointed wings
  for (const side of [1, -1]) {
    const part = side > 0 ? 0 : 1;
    skinGrid(b, 120, 48, (fu, fv) => {
      const u = -1 + 2 * fu, v = fv;
      return {
        p: surfacePos(u, v, side, 0),
        n: surfaceNormal(u, v, side, 0),
        uv: [fu, v], par: [u, v], part, aux: [Math.abs(u), side],
      };
    });
  }

  // Curled cephalic fins, reaching nose z ~ 1.35
  for (const sgn of [-1, 1]) {
    skinGrid(b, 30, 14, (fa, fth) => {
      const a = fa, th = fth * Math.PI * 2;
      const d = finSurface(a, th, sgn);
      return { p: d.p, n: d.n, uv: [a, fth], par: [sgn * 0.11, 0.06], part: 2, aux: [a, fth] };
    });
  }

  // Eyes, golden orbital rings, catchlights
  for (const sgn of [-1, 1]) {
    const c = [sgn * 0.50, 0.105, 0.72];
    const par = [sgn * 0.128, 0.126];
    const axis = norm3([sgn * 0.62, 0.48, 0.62]);
    addSphere(b, c, 0.056, 16, 12, 3, par, [sgn, 0]);
    addTorus(b, add3(c, scale3(axis, 0.026)), axis, 0.058, 0.009, 24, 8, 6, par, [sgn, 0]);
    addSphere(b, add3(add3(c, scale3(axis, 0.052)), [-0.016, 0.014, 0.012]),
      0.012, 8, 6, 8, par, [sgn, 0]);
  }

  // Five paired ventral gill slits
  for (const sgn of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const xc = sgn * (0.19 + 0.062 * k);
      const zc = 0.20 - 0.145 * k;
      const base = b.p.length / 3;
      for (let j = 0; j <= 10; j++) {
        const t = j / 10;
        const z = zc + 0.085 - 0.17 * t;
        const xc2 = xc + sgn * 0.012 * Math.sin(t * Math.PI);
        const hw = 0.013 * Math.sin(t * Math.PI) + 0.002;
        for (const across of [-1, 1]) {
          const x = xc2 + sgn * across * hw;
          const u = x / 3.9;
          const s = Math.abs(u);
          const v = (leadZ(s) - z) / (leadZ(s) - trailZ(s));
          const P = surfacePos(u, v, -1, 0);
          const N = surfaceNormal(u, v, -1, 0);
          skinVert(b, {
            p: add3(P, scale3(N, 0.006)), n: N,
            uv: [t, across < 0 ? 0 : 1], par: [u, v], part: 4, aux: [t, k],
          });
        }
      }
      for (let j = 0; j < 10; j++) {
        const a = base + j * 2;
        b.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }

  // Terminal ventral mouth with pearly-gold lip
  skinGrid(b, 24, 6, (fu, fv) => {
    const th = fu * Math.PI * 2, r = fv;
    const x = 0.285 * r * Math.cos(th);
    const z = 0.80 - 0.13 * r * Math.sin(th);
    const u = x / 3.9, s = Math.abs(u);
    const v = (leadZ(s) - z) / (leadZ(s) - trailZ(s));
    const P = surfacePos(u, v, -1, 0);
    const N = surfaceNormal(u, v, -1, 0);
    return {
      p: add3(P, scale3(N, 0.007)), n: N,
      uv: [r, fu], par: [u, v], part: 7, aux: [r, fu],
    };
  });

  // Small dorsal fin at rear of disc
  skinGrid(b, 16, 8, (fa, fb) => {
    const z = -0.90 - 0.36 * fa - 0.04 * fb;
    const v = Math.min(0.99, Math.max(0.01, (leadZ(0) - z) / (leadZ(0) - trailZ(0))));
    const base = surfacePos(0, v, 1, 0);
    const h = 0.175 * Math.sin(Math.PI * Math.pow(fa, 0.75)) * fb;
    return {
      p: [0.004 * (1 - fb) * Math.sin(fa * 3.0), base[1] - 0.01 + h, z],
      n: [1, 0, 0], uv: [fa, fb], par: [0, v], part: 2, aux: [fa, fb],
    };
  });

  // Long curling tapered tail to z = -5
  skinGrid(b, 90, 12, (fa, fb) => {
    const tl = fa, th = fb * Math.PI * 2;
    return {
      p: tailPoint(tl, th), n: tailNormal(tl, th),
      uv: [tl, fb], par: [tl, fb], part: 5, aux: [tl, fb],
    };
  });
  // Tail base dorsal blade
  skinGrid(b, 12, 4, (fa, fb) => {
    const tl = 0.035 + 0.13 * fa;
    const c = tailCenter(tl);
    const h = 0.13 * Math.sin(Math.PI * fa) * fb;
    return {
      p: [c[0], c[1] + 0.06 + h, c[2] - 0.02 * fb],
      n: [1, 0, 0], uv: [tl, fb], par: [tl, fb], part: 5, aux: [tl, 1],
    };
  });

  return skinGeometry(b);
}

// ---------------------------------------------------------------------------
// Luminous filigree ribbons hugging the dorsal surface
// ---------------------------------------------------------------------------
function addRibbon(b, samples, w0, taper, id, side) {
  const N = samples.length - 1;
  const base = b.p.length / 3;
  let acc = 0, prev = null;
  for (let i = 0; i <= N; i++) {
    const [u, v] = samples[i];
    const P = surfacePos(u, v, side, 0);
    const Nrm = surfaceNormal(u, v, side, 0);
    if (prev) acc += len3(sub3(P, prev));
    prev = P;
    const [u0, v0] = samples[Math.max(0, i - 1)];
    const [u1, v1] = samples[Math.min(N, i + 1)];
    const T = norm3(sub3(surfacePos(u1, v1, side, 0), surfacePos(u0, v0, side, 0)));
    const B = norm3(cross3(Nrm, T));
    const w = w0 * (1 - taper * (i / N));
    const basePos = add3(P, scale3(Nrm, 0.012));
    for (const c of [-1, 1]) {
      const pos = add3(basePos, scale3(B, c * w * 0.5));
      ovPush(b, pos, [u, v], sub3(pos, basePos), [acc, c < 0 ? 0 : 1], [side, id]);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = base + i * 2;
    b.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}
function buildRibbons() {
  const b = overlayBuilder();
  for (const sgn of [-1, 1]) {
    // leading edge luminous trim
    let s = [];
    for (let i = 0; i <= 38; i++) {
      const ss = 0.04 + 0.94 * (i / 38);
      s.push([sgn * ss, 0.035 + 0.012 * Math.sin(ss * 8.0)]);
    }
    addRibbon(b, s, 0.024, 0.65, 2, 1);

    // sweeping flow lines across wings
    for (let k = 0; k < 3; k++) {
      s = [];
      for (let i = 0; i <= 38; i++) {
        const ss = 0.18 + 0.76 * (i / 38);
        const v = 0.24 + 0.19 * k + 0.11 * Math.sin(ss * (5.0 + k * 1.6) - 0.5);
        s.push([sgn * ss, Math.min(0.94, Math.max(0.06, v))]);
      }
      addRibbon(b, s, 0.017, 0.45, k % 3, 1);
    }

    // concentric crescent arcs
    for (let k = 0; k < 2; k++) {
      s = [];
      for (let i = 0; i <= 30; i++) {
        const v = 0.12 + 0.76 * (i / 30);
        const ss = 0.30 + 0.18 * k + 0.04 * Math.sin(v * Math.PI);
        s.push([sgn * ss, v]);
      }
      addRibbon(b, s, 0.014, 0.25, 1, 1);
    }

    // trailing edge filigree line
    s = [];
    for (let i = 0; i <= 34; i++) {
      const ss = 0.10 + 0.88 * (i / 34);
      s.push([sgn * ss, 0.955 - 0.018 * Math.sin(ss * 12.0)]);
    }
    addRibbon(b, s, 0.011, 0.40, 2, 1);

    // shoulder halo rings
    for (const rad of [0.058, 0.090]) {
      s = [];
      for (let i = 0; i <= 40; i++) {
        const th = (i / 40) * Math.PI * 2;
        const ss = 0.255 + rad * Math.cos(th);
        const v = 0.31 + (rad / 1.35) * Math.sin(th);
        s.push([sgn * ss, v]);
      }
      addRibbon(b, s, 0.010, 0.0, 2, 1);
    }
  }
  return overlayGeometry(b);
}

// ---------------------------------------------------------------------------
// Celestial constellations (stars + connecting filaments + dust)
// ---------------------------------------------------------------------------
const CONSTELLATIONS = [
  { stars: [[0.20,0.18],[0.26,0.13],[0.32,0.20],[0.28,0.28],[0.21,0.27]],
    edges: [[0,1],[1,2],[2,3],[3,4],[4,0]] },
  { stars: [[0.42,0.24],[0.49,0.19],[0.56,0.27],[0.53,0.37],[0.45,0.40],[0.40,0.32]],
    edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[1,4]] },
  { stars: [[0.68,0.22],[0.75,0.28],[0.81,0.37],[0.85,0.48],[0.82,0.60],[0.76,0.68]],
    edges: [[0,1],[1,2],[2,3],[3,4],[4,5]] },
  { stars: [[0.58,0.55],[0.65,0.62],[0.72,0.58],[0.76,0.72],[0.67,0.78],[0.60,0.72]],
    edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[1,4]] },
  { stars: [[0.34,0.52],[0.40,0.58],[0.47,0.62],[0.55,0.66]],
    edges: [[0,1],[1,2],[2,3]] },
  { stars: [[0.87,0.34],[0.91,0.44],[0.93,0.55]],
    edges: [[0,1],[1,2]] },
];

function buildConstellations() {
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stars = [], lineVerts = [];

  const pushLine = (a, b) => {
    for (const st of [a, b]) {
      const P = surfacePos(st.u, st.v, st.side, 0);
      const N = surfaceNormal(st.u, st.v, st.side, 0);
      const pos = add3(P, scale3(N, 0.014));
      lineVerts.push({ p: pos, u: st.u, v: st.v, side: st.side, phase: st.phase, rel: scale3(N, 0.002) });
    }
  };

  for (const sgn of [-1, 1]) {
    for (const c of CONSTELLATIONS) {
      const idx = stars.length;
      for (let i = 0; i < c.stars.length; i++) {
        const [s, v] = c.stars[i];
        const st = {
          u: sgn * s, v, side: 1,
          size: 6.0 + 3.6 * rnd(),
          phase: rnd(),
          tint: i === 0 || rnd() < 0.16 ? 1 : 0,
        };
        stars.push(st);
      }
      for (const [a, b] of c.edges) pushLine(stars[idx + a], stars[idx + b]);
    }
  }

  // Fine celestial dust across dorsal wings
  for (let i = 0; i < 380; i++) {
    const sgn = rnd() < 0.5 ? -1 : 1;
    stars.push({
      u: sgn * (0.06 + 0.92 * rnd()),
      v: 0.05 + 0.90 * rnd(),
      side: 1,
      size: 1.7 + 2.7 * rnd(),
      phase: rnd(),
      tint: rnd() < 0.13 ? 1 : (rnd() < 0.18 ? 2 : 0),
    });
  }
  // Subtle dust on the pearly underside
  for (let i = 0; i < 80; i++) {
    const sgn = rnd() < 0.5 ? -1 : 1;
    stars.push({
      u: sgn * (0.10 + 0.85 * rnd()),
      v: 0.08 + 0.84 * rnd(),
      side: -1,
      size: 1.2 + 1.8 * rnd(),
      phase: rnd(),
      tint: 0,
    });
  }

  const starGeom = overlayPointGeometry(stars);
  const lb = overlayBuilder();
  for (const l of lineVerts) {
    ovPush(lb, l.p, [l.u, l.v], l.rel, [l.phase, 0], [l.side, 0]);
  }
  return { starGeom, lineGeom: overlayGeometry(lb) };
}

function buildMotes() {
  const g = new THREE.BufferGeometry();
  const p = [], meta = [];
  let seed = 90210;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 220; i++) {
    p.push((rnd() - 0.5) * 10.5, (rnd() - 0.5) * 5.0, -5.5 + rnd() * 8.5);
    meta.push(rnd() * 6.283, rnd());
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 2));
  return g;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------
export function makeRay() {
  const group = new THREE.Group();
  const uTime = { value: 0 };
  const uPixelRatio = { value: Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2) };

  // Main creature — one draw call for disc, cephalic fins, eyes, gills, mouth and tail
  const skin = new THREE.Mesh(
    buildSkin(),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: SKIN_VERT,
      fragmentShader: SKIN_FRAG,
      side: THREE.DoubleSide,
    })
  );
  skin.frustumCulled = false;
  group.add(skin);

  // Glowing filigree ribbons
  const ribbons = new THREE.Mesh(
    buildRibbons(),
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: OVERLAY_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  ribbons.renderOrder = 2;
  ribbons.frustumCulled = false;
  group.add(ribbons);

  // Constellation filaments
  const { starGeom, lineGeom } = buildConstellations();
  const lines = new THREE.LineSegments(
    lineGeom,
    new THREE.ShaderMaterial({
      uniforms: { uTime },
      vertexShader: OVERLAY_VERT,
      fragmentShader: CONST_LINE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  lines.renderOrder = 3;
  lines.frustumCulled = false;
  group.add(lines);

  // Ice-mint & golden star points
  const stars = new THREE.Points(
    starGeom,
    new THREE.ShaderMaterial({
      uniforms: { uTime, uPixelRatio },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  stars.renderOrder = 4;
  stars.frustumCulled = false;
  group.add(stars);

  // Drifting plankton motes
  const motes = new THREE.Points(
    buildMotes(),
    new THREE.ShaderMaterial({
      uniforms: { uTime, uPixelRatio },
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  motes.renderOrder = 5;
  motes.frustumCulled = false;
  group.add(motes);

  return {
    group,
    update(t) {
      uTime.value = t;
    },
  };
}
