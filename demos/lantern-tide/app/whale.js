// whale.js — a humpback built from thousands of paper lanterns.
// A dark blue paper body gives the silhouette; the lights give it life.
// All deformation happens in the vertex shader so the CPU stays free.

import { makeProgram, makeBuffer, mulberry32, M4, transform4 } from './gl.js';

// Shared skeleton, used by both the body mesh and the lantern points.
const DEFORM = `
vec3 spine(float t){
  float x = mix(5.4, -5.4, t);
  float y = 2.05 + 2.55*pow(1.0-t, 1.15) + 0.42*sin(3.14159265*t);
  float z = 0.42*sin(2.0*t) - 0.20*t;
  float amp = smoothstep(0.05, 0.95, t);
  float w1 = sin(t*7.0 - uTime*1.45);
  float w2 = sin(t*4.0 - uTime*0.95 + 1.0);
  y += 0.22*w1*amp + 0.08*w2;
  z += 0.42*w1*amp + 0.14*w2;
  float beat = sin(uTime*1.45 - 1.1);
  float tail = smoothstep(0.66, 1.0, t);
  y += 1.30*beat*tail;
  z += 0.28*cos(uTime*1.45)*tail;
  return vec3(x, y, z);
}

float prof(float t){
  float head = smoothstep(0.0, 0.16, t);
  float tail = 1.0 - smoothstep(0.52, 0.99, t);
  float middle = pow(head, 0.72)*tail;
  float nose = 0.20*(1.0 - smoothstep(0.0, 0.10, t));
  float tailTip = 0.035*smoothstep(0.75, 1.0, t);
  return nose + tailTip + 1.05*middle*(0.88 + 0.12*(1.0-t));
}

void frameAt(float t, out vec3 P, out vec3 T, out vec3 B, out vec3 N){
  P = spine(t);
  T = normalize(spine(min(1.0, t+0.008)) - spine(max(0.0, t-0.008)));
  B = normalize(cross(T, vec3(0.0, 1.0, 0.0)));
  N = normalize(cross(B, T));
}

vec3 rotAxis(vec3 v, vec3 axis, float ang){
  float c = cos(ang), s = sin(ang);
  return v*c + cross(axis, v)*s + axis*dot(axis, v)*(1.0-c);
}

float healMask(float bt){
  if (uHealFront < 0.0) return 1.0;
  return smoothstep(uHealFront - 0.055, uHealFront + 0.055, bt);
}

vec3 partOffset(vec3 P, float bt){
  float strength = uPartInfo.y;
  if (strength < 0.001) return vec3(0.0);
  float mask = healMask(bt);
  vec3 delta = P - uPart.xyz;
  float d = length(delta);
  float radius = max(0.15, uPartInfo.x);
  float f = exp(-(d*d)/(radius*radius))*strength*mask;
  vec3 dir = d > 0.001 ? delta/d : vec3(0.0, 0.0, 1.0);
  vec3 axis = cross(vec3(0.0, 1.0, 0.0), dir);
  float al = length(axis);
  axis = al > 0.001 ? axis/al : vec3(1.0, 0.0, 0.0);
  float swirl = 0.75 + 0.25*sin(uTime*3.2 + d*5.0);
  vec3 offset = dir*f*2.15 + axis*f*uPartInfo.z*swirl;
  if (uHealFront >= 0.0) {
    float df = bt - uHealFront;
    float ripple = exp(-df*df*150.0)*0.22*sin(df*42.0 - uTime*8.0)*strength;
    offset += vec3(0.0, 1.0, 0.0)*ripple;
  }
  return offset;
}

vec3 whalePos(float part, float a, float b, float c, out float bodyT){
  vec3 P, T, B, N;
  bodyT = 0.5;
  if (part < 0.5) {
    float t = a, theta = b, rad = c;
    frameAt(t, P, T, B, N);
    float rw = 1.15*prof(t), rv = 1.35*prof(t);
    vec3 outward = cos(theta)*B*rw + sin(theta)*N*rv;
    P += outward*(1.0 + rad);
    P += -T*(0.22*(1.0 - smoothstep(0.0, 0.20, t)));
    P += B*(0.05*sin(uTime*1.3 + rad*13.0)*sin(theta*2.0 + t*7.0));
    bodyT = t;
  } else if (part < 1.5) {
    float side = a, u = b, v = c;
    frameAt(0.22, P, T, B, N);
    vec3 base = P + side*1.15*prof(0.22)*B*0.92 + 0.12*N;
    vec3 toward = normalize(vec3(0.34, 0.12, 0.90));
    vec3 dir = normalize(side*B*0.38 + T*0.78 + toward*(side < 0.0 ? 0.55 : -0.12) + vec3(0.0, -0.32, 0.0));
    float sweep = sin(uTime*0.85 + (side < 0.0 ? 0.0 : 0.7))*0.22;
    dir = rotAxis(dir, N, sweep*side);
    vec3 across = normalize(cross(dir, N));
    float len = 4.10;
    float width = 0.70*pow(max(0.0, 1.0-u), 0.65);
    float curve = 0.30*sin(u*3.14159) + 0.14*sin(uTime*0.85 + u*2.0)*u;
    P = base + dir*(u*len) + across*(v*width + curve) + N*(0.16*sin(u*3.14159) + 0.20*u*u);
    bodyT = 0.22;
  } else if (part < 2.5) {
    float u = a, v = b;
    frameAt(0.66, P, T, B, N);
    vec3 base = P + 1.05*prof(0.66)*N*0.92;
    P = base + N*(u*0.90) + T*(u*0.52) + B*(v*0.34*(1.0 - 0.80*u));
    bodyT = 0.66;
  } else if (part < 3.5) {
    float side = a, u = b, v = c;
    frameAt(1.0, P, T, B, N);
    vec3 base = P + T*0.18;
    vec3 dir = side > 0.0 ? normalize(N + B*0.35 + T*0.10) : normalize(T - B*0.35 + N*0.10);
    vec3 chordDir = side > 0.0 ? T : N;
    float beat = sin(uTime*1.45 - 1.1);
    float span = u*3.35;
    float chord = pow(max(0.0, 1.0-u), 0.70)*(0.82 + 0.05*sin(u*3.14159));
    float notch = 0.20*exp(-pow((u-0.12)/0.13, 2.0))*(1.0 - abs(v));
    P = base + dir*span + chordDir*(v*chord - notch) + N*(0.12*sin(u*3.14159) + 0.65*beat*u + 0.25*u);
    bodyT = 1.0;
  } else if (part < 4.5) {
    float t = a, theta = b, rad = c;
    frameAt(t, P, T, B, N);
    float rw = 1.15*prof(t), rv = 1.35*prof(t);
    vec3 outward = cos(theta)*B*rw + sin(theta)*N*rv;
    P += outward*(1.0 + rad);
    P += -T*(0.22*(1.0 - smoothstep(0.0, 0.20, t)));
    bodyT = t;
  } else {
    float theta = a, r = b;
    frameAt(0.0, P, T, B, N);
    float rw = 1.15*prof(0.0), rv = 1.35*prof(0.0);
    P += (cos(theta)*B*rw + sin(theta)*N*rv)*r;
    P += -T*(0.22 + 0.28*sqrt(max(0.0, 1.0-r*r)));
    bodyT = 0.0;
  }
  return P;
}
`;

const PART_FS = `
uniform vec4 uPart;
uniform vec4 uPartInfo;
uniform float uHealFront;
uniform vec2 uPartScreen;
uniform float uPartRadius;
float fragmentHealMask(float bt){
  if (uHealFront < 0.0) return 1.0;
  return smoothstep(uHealFront - 0.055, uHealFront + 0.055, bt);
}
`;

const POINT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aParam;
layout(location=1) in vec4 aStyle;
layout(location=2) in vec4 aMeta;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCam;
uniform float uTime;
uniform float uProjScale;
uniform float uYaw;
uniform float uRoll;
uniform float uScreenRoll;
uniform float uScale;
uniform float uAlphaMul;
uniform float uFraction;
uniform float uEyePass;
uniform float uGlowPass;
uniform vec3 uOffset;
uniform vec4 uDist[8];
uniform vec4 uDistInfo[8];
uniform int uDistCount;
uniform vec4 uPart;
uniform vec4 uPartInfo;
uniform float uHealFront;
out vec3 vColor;
out float vAlpha;
out float vSeed;
out float vRegion;
${DEFORM}
void main(){
  if (aStyle.w > uFraction) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  if (uEyePass > 0.5 && (aParam.x < 3.5 || aParam.x > 4.5 || aMeta.z > 0.0)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  if (uGlowPass > 0.5 && aStyle.w < 0.35) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float bodyT;
  vec3 P = whalePos(aParam.x, aParam.y, aParam.z, aParam.w, bodyT);
  float pendulum = sin(uTime*1.8 + aStyle.w*6.283 + bodyT*3.0);
  P += vec3(0.022*pendulum, 0.014*cos(uTime*1.4 + aStyle.w*6.283), 0.022*sin(uTime*1.6 + aStyle.w*6.283));
  P += partOffset(P, bodyT);

  vec3 disp = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uDistCount) break;
    vec3 d = P - uDist[i].xyz;
    float dist = length(d);
    float age = uTime - uDist[i].w;
    if (age < 0.0 || age > 3.2) continue;
    float env = exp(-age*0.85)*uDistInfo[i].x;
    float rad = uDistInfo[i].y + age*1.3;
    float f = exp(-(dist*dist)/(rad*rad));
    vec3 dir = d/max(dist, 0.001);
    disp += dir*f*env*1.7;
    disp += cross(vec3(0.0, 0.0, 1.0), dir)*f*env*0.85;
  }
  P += disp;

  float eyeFade = 1.0;
  if (aParam.x < 0.5 && aParam.y < 0.28) {
    vec3 eP, eT, eB, eN;
    frameAt(0.12, eP, eT, eB, eN);
    eP += (-eB*(1.15*prof(0.12)))*1.18;
    eP += -eT*(0.22*(1.0-smoothstep(0.0, 0.20, 0.12)));
    eyeFade = smoothstep(0.12, 0.36, length(P-eP));
  }

  float ca = cos(uYaw), sa = sin(uYaw);
  P = vec3(ca*P.x + sa*P.z, P.y, -sa*P.x + ca*P.z);
  float cr = cos(uRoll), sr = sin(uRoll);
  P = vec3(P.x, cr*P.y - sr*P.z, sr*P.y + cr*P.z)*uScale;
  float screenC = cos(uScreenRoll), screenS = sin(uScreenRoll);
  vec3 screenPivot = vec3(0.0, 3.6, 0.0);
  P = screenPivot + vec3(screenC*(P.x-screenPivot.x) - screenS*(P.y-screenPivot.y), screenS*(P.x-screenPivot.x) + screenC*(P.y-screenPivot.y), P.z-screenPivot.z);
  P += uOffset;
  P += normalize(uCam - P)*0.025;
  if (aParam.x > 3.5 && aParam.x < 4.5 && aMeta.z < 0.0) {
    P += normalize(uCam - P)*0.24;
  }

  vec4 mv = uView*vec4(P, 1.0);
  gl_Position = uProj*mv;
  float dist = max(0.5, -mv.z);
  float pointSize = clamp(aStyle.x*uProjScale/dist, 1.1, 58.0);
  float glowBoost = uGlowPass > 0.5 ? clamp(7.0/pointSize, 0.35, 1.5) : 1.0;
  gl_PointSize = uGlowPass > 0.5 ? clamp(pointSize*2.3, 2.0, 90.0) : pointSize;

  float cm = aStyle.y;
  vec3 amber = vec3(1.00, 0.52, 0.16);
  vec3 gold  = vec3(1.00, 0.78, 0.36);
  vec3 ember = vec3(1.00, 0.30, 0.09);
  vec3 pearl = vec3(1.00, 0.93, 0.74);
  vec3 cool  = vec3(0.62, 0.78, 1.00);
  vec3 col = mix(amber, gold, clamp(cm, 0.0, 1.0));
  col = mix(col, ember, clamp(0.22 - cm, 0.0, 1.0)*1.4);
  col = mix(col, pearl, clamp(cm - 0.70, 0.0, 1.0)*2.2);
  col = mix(col, cool, clamp(cm - 1.00, 0.0, 1.0)*2.0);
  col *= 0.90 + 0.20*aStyle.w;
  vColor = col;

  vec3 center = vec3(0.0, 3.6, 0.0);
  center = vec3(ca*center.x + sa*center.z, center.y, -sa*center.x + ca*center.z);
  center = vec3(center.x, cr*center.y - sr*center.z, sr*center.y + cr*center.z)*uScale;
  center = screenPivot + vec3(screenC*(center.x-screenPivot.x) - screenS*(center.y-screenPivot.y), screenS*(center.x-screenPivot.x) + screenC*(center.y-screenPivot.y), center.z-screenPivot.z);
  center += uOffset;
  vec3 outward = normalize(P - center + vec3(0.0001));
  vec3 toCam = normalize(uCam - P);
  float facing = dot(outward, toCam);
  float fa = 0.30 + 0.70*smoothstep(-0.45, 0.75, facing);
  vAlpha = aMeta.x*fa*uAlphaMul*glowBoost;
  vAlpha *= eyeFade;
  vSeed = aStyle.w;
  vRegion = aMeta.y;
}
`;

const POINT_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vSeed;
in float vRegion;
uniform float uGlowPass;
out vec4 outColor;
void main(){
  vec2 uv = gl_PointCoord*2.0 - 1.0;
  float r = length(uv);
  if (uGlowPass > 0.5) {
    float glowAlpha = exp(-r*r*3.0)*vAlpha*0.12;
    if (glowAlpha < 0.002) discard;
    outColor = vec4(vColor*glowAlpha, glowAlpha);
    return;
  }
  float shape = pow(pow(abs(uv.x), 2.8) + pow(abs(uv.y), 2.4), 1.0/2.6);
  float body = 1.0 - smoothstep(0.70, 0.98, shape);
  float ribWave = 0.5 + 0.5*cos(uv.x*18.0 + vSeed*6.28);
  float ribs = 1.0 - 0.38*pow(ribWave, 6.0);
  float pleatWave = 0.5 + 0.5*cos(uv.x*24.0 + vSeed*3.0);
  float pleat = mix(1.0, 1.0 - 0.26*pow(pleatWave, 6.0), step(1.5, vRegion)*step(vRegion, 2.5));
  float rim = smoothstep(0.58, 0.78, shape)*(1.0-smoothstep(0.88, 1.0, shape));
  float core = exp(-r*r*18.0);
  float glow = exp(-r*r*2.0)*0.16;
  float a = (body*ribs*pleat*(0.42 + 0.48*core) + rim*0.18 + glow)*vAlpha;
  if (a < 0.008) discard;
  outColor = vec4(vColor*a + vec3(1.0, 0.92, 0.68)*core*0.55*vAlpha, a);
}
`;

const MESH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aParam;
uniform mat4 uView;
uniform mat4 uProj;
uniform float uTime;
uniform float uYaw;
uniform float uRoll;
uniform float uScreenRoll;
uniform float uScale;
uniform vec3 uOffset;
uniform vec4 uPart;
uniform vec4 uPartInfo;
uniform float uHealFront;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vLocal;
out float vT;
${DEFORM}
void main(){
  float bt, bta, btb;
  vec3 localP = whalePos(aParam.x, aParam.y, aParam.z, aParam.w, bt);
  vec3 Pa = whalePos(aParam.x, aParam.y + 0.012, aParam.z, aParam.w, bta);
  vec3 Pb = whalePos(aParam.x, aParam.y, aParam.z + 0.012, aParam.w, btb);
  Pa += partOffset(Pa, bta);
  Pb += partOffset(Pb, btb);
  vec3 P = localP + partOffset(localP, bt);
  vec3 nrm = normalize(cross(Pa - P, Pb - P) + vec3(0.00001));
  float ca = cos(uYaw), sa = sin(uYaw);
  P = vec3(ca*P.x + sa*P.z, P.y, -sa*P.x + ca*P.z);
  nrm = vec3(ca*nrm.x + sa*nrm.z, nrm.y, -sa*nrm.x + ca*nrm.z);
  float cr = cos(uRoll), sr = sin(uRoll);
  P = vec3(P.x, cr*P.y - sr*P.z, sr*P.y + cr*P.z)*uScale;
  float screenC = cos(uScreenRoll), screenS = sin(uScreenRoll);
  vec3 screenPivot = vec3(0.0, 3.6, 0.0);
  P = screenPivot + vec3(screenC*(P.x-screenPivot.x) - screenS*(P.y-screenPivot.y), screenS*(P.x-screenPivot.x) + screenC*(P.y-screenPivot.y), P.z-screenPivot.z);
  P += uOffset;
  nrm = vec3(nrm.x, cr*nrm.y - sr*nrm.z, sr*nrm.y + cr*nrm.z);
  nrm = vec3(screenC*nrm.x - screenS*nrm.y, screenS*nrm.x + screenC*nrm.y, nrm.z);
  vNormal = nrm;
  vWorld = P;
  vLocal = localP;
  vT = bt;
  gl_Position = uProj*uView*vec4(P, 1.0);
}
`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vLocal;
in float vT;
uniform vec3 uCam;
uniform float uTime;
${PART_FS}
out vec4 outColor;
void main(){
  float partMask = fragmentHealMask(vT);
  vec2 partDelta = gl_FragCoord.xy - uPartScreen;
  float screenDistance = length(partDelta);
  float partAngle = atan(partDelta.y, partDelta.x);
  float raggedEdge = 1.0 + 0.10*sin(partAngle*5.0 + uTime*2.2) + 0.05*sin(partAngle*9.0 - uTime*3.1);
  if (uPartInfo.y > 0.001 && partMask > 0.28 && screenDistance < uPartRadius*raggedEdge) discard;
  vec3 V = normalize(uCam - vWorld);
  float fres = pow(1.0 - abs(dot(normalize(vNormal), V)), 2.6);
  vec3 base = vec3(0.012, 0.022, 0.045);
  base += vec3(0.08, 0.040, 0.015)*fres*0.18;
  float g = 0.5 + 0.5*sin(vT*26.0 + uTime*0.6);
  base += vec3(0.025, 0.018, 0.012)*g;
  float grain = fract(sin(dot(floor(vLocal*24.0), vec3(12.9898, 78.233, 37.719)))*43758.5453);
  base += vec3(0.006, 0.005, 0.004)*grain;
  float fiber = 0.5 + 0.5*sin(vT*180.0 + vLocal.y*5.0);
  base += vec3(0.008, 0.004, 0.002)*fiber;
  outColor = vec4(base, 1.0);
}
`;

// JavaScript counterpart used only when summoning particles to the animal.
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale3(a, s) { return [a[0]*s, a[1]*s, a[2]*s]; }
function cross3(a, b) {
  return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
}
function norm3(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0]/l, a[1]/l, a[2]/l];
}
function spineJS(t, time) {
  const x = 5.4 + (-5.4 - 5.4)*t;
  let y = 2.05 + 2.55*Math.pow(1 - t, 1.15) + 0.42*Math.sin(Math.PI*t);
  let z = 0.42*Math.sin(2*t) - 0.20*t;
  const amp = smoothJS(0.05, 0.95, t);
  const w1 = Math.sin(t*7 - time*1.45);
  const w2 = Math.sin(t*4 - time*0.95 + 1);
  y += 0.22*w1*amp + 0.08*w2;
  z += 0.42*w1*amp + 0.14*w2;
  const beat = Math.sin(time*1.45 - 1.1);
  const tail = smoothJS(0.66, 1, t);
  y += 1.30*beat*tail;
  z += 0.28*Math.cos(time*1.45)*tail;
  return [x, y, z];
}
function smoothJS(a, b, x) {
  const t = Math.max(0, Math.min(1, (x-a)/(b-a)));
  return t*t*(3 - 2*t);
}
function profileJS(t) {
  const head = smoothJS(0, 0.16, t);
  const tail = 1 - smoothJS(0.52, 0.99, t);
  const middle = Math.pow(head, 0.72)*tail;
  const nose = 0.20*(1 - smoothJS(0, 0.10, t));
  const tailTip = 0.035*smoothJS(0.75, 1, t);
  return nose + tailTip + 1.05*middle*(0.88 + 0.12*(1-t));
}
export function sampleWhaleBody(t, theta, time) {
  const P = spineJS(t, time);
  const T = norm3(sub3(spineJS(Math.min(1, t+0.008), time), spineJS(Math.max(0, t-0.008), time)));
  const B = norm3(cross3(T, [0, 1, 0]));
  const N = norm3(cross3(B, T));
  const rw = 1.15*profileJS(t), rv = 1.35*profileJS(t);
  const outward = add3(scale3(B, Math.cos(theta)*rw), scale3(N, Math.sin(theta)*rv));
  const rad = 0.04;
  const position = add3(add3(P, scale3(outward, 1 + rad)), scale3(T, -0.22*(1-smoothJS(0, 0.20, t))));
  position[0] += B[0]*(0.05*Math.sin(time*1.3 + rad*13)*Math.sin(theta*2 + t*7));
  position[1] += B[1]*(0.05*Math.sin(time*1.3 + rad*13)*Math.sin(theta*2 + t*7));
  position[2] += B[2]*(0.05*Math.sin(time*1.3 + rad*13)*Math.sin(theta*2 + t*7));
  return { position, normal: N, tangent: T, binormal: B };
}
export function whaleToWorld(p, yaw, roll, scale = 1, offset = [0, 0, 0], screenRoll = 0) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const x1 = ca*p[0] + sa*p[2];
  const z1 = -sa*p[0] + ca*p[2];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const x = x1*scale;
  const y = (cr*p[1] - sr*z1)*scale;
  const z = (sr*p[1] + cr*z1)*scale;
  const cs = Math.cos(screenRoll), ss = Math.sin(screenRoll);
  const dy = y - 3.6;
  return [cs*x - ss*dy + offset[0], 3.6 + ss*x + cs*dy + offset[1], z + offset[2]];
}

function generateLanterns(count) {
  const rand = mulberry32(0x4C414E54);
  const data = [];
  const push = (part, a, b, c, size, cm, alpha, region, side) => {
    data.push(
      part, a, b, c,
      size, cm, rand()*6.283, rand(),
      alpha, region, side, 0
    );
  };

  const nBody = Math.floor(count*0.31);
  for (let i = 0; i < nBody; i++) {
    const t = Math.pow(rand(), 0.92);
    const theta = rand()*6.283;
    const rad = rand()*0.10;
    push(0, t, theta, rad, 0.080 + rand()*0.055, 0.20 + rand()*0.42, 0.24 + rand()*0.18, 0, 0);
  }

  const nRibs = Math.floor(count*0.16);
  for (let i = 0; i < nRibs; i++) {
    const rib = i % 20;
    const row = Math.floor(i/20);
    const t = Math.min(0.98, (row + rand()*0.70)/(Math.ceil(nRibs/20)+1));
    const theta = rib/20*6.2831853 + (rand()-0.5)*0.035;
    push(0, t, theta, rand()*0.065, 0.090 + rand()*0.055, 0.55 + rand()*0.25, 0.52 + rand()*0.24, 1, 0);
  }

  const nBack = Math.floor(count*0.05);
  for (let i = 0; i < nBack; i++) {
    const t = 0.08 + rand()*0.78;
    const theta = Math.PI*0.5 + (rand()-0.5)*0.60;
    push(0, t, theta, rand()*0.08, 0.075 + rand()*0.045, 0.55 + rand()*0.25, 0.28 + rand()*0.16, 1, 0);
  }

  const nBelly = Math.floor(count*0.05);
  for (let i = 0; i < nBelly; i++) {
    const t = 0.06 + rand()*0.70;
    const theta = -Math.PI*0.5 + (rand()-0.5)*0.55;
    push(0, t, theta, rand()*0.08, 0.070 + rand()*0.045, 0.30 + rand()*0.30, 0.26 + rand()*0.15, 1, 0);
  }

  const nThroat = Math.floor(count*0.09);
  for (let i = 0; i < nThroat; i++) {
    const pleat = i % 7 - 3;
    const row = Math.floor(i/7);
    const t = 0.03 + Math.min(0.98, (row + rand()*0.70)/120)*0.42;
    const theta = -Math.PI*0.72 + pleat*0.11 + (rand()-0.5)*0.025;
    const pleatLight = (pleat+3) % 2;
    push(0, t, theta, rand()*0.07, 0.070 + rand()*0.045, 0.12 + rand()*0.20 + pleatLight*0.16, 0.32 + rand()*0.16 + pleatLight*0.12, 2, 0);
  }

  const nJaw = Math.floor(count*0.03);
  for (let i = 0; i < nJaw; i++) {
    const t = rand()*0.20;
    const theta = -0.55 + (rand()-0.5)*0.22;
    push(0, t, theta, rand()*0.07, 0.065 + rand()*0.040, 0.48 + rand()*0.28, 0.32 + rand()*0.18, 1, 0);
  }

  const nCap = Math.floor(count*0.02);
  for (let i = 0; i < nCap; i++) {
    const theta = rand()*6.2831853;
    const r = Math.sqrt(rand())*0.95;
    push(5, theta, r, 0, 0.065 + rand()*0.045, 0.30 + rand()*0.35, 0.26 + rand()*0.16, 8, 0);
  }

  const nEye = Math.floor(count*0.015);
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < nEye/2; i++) {
      const ring = i % 6 === 0 ? 0 : 1;
      const ang = (i/(nEye/2))*6.2831853 + (rand()-0.5)*0.10;
      const rr = ring > 0.5 ? 0.075 + rand()*0.020 : 0.012 + rand()*0.02;
      const t = 0.12 + Math.cos(ang)*rr*0.45;
      const theta = (s < 0 ? Math.PI : 0) + Math.sin(ang)*rr*1.25;
      const cm = ring > 0.5 ? 0.90 + rand()*0.18 : 0.65 + rand()*0.20;
      const alpha = ring > 0.5 ? 0.72 + rand()*0.20 : 0.02 + rand()*0.03;
      const size = ring > 0.5 ? 0.055 + rand()*0.030 : 0.025 + rand()*0.015;
      push(4, t, theta, 0.18, size, cm, alpha, 3, s);
    }
  }

  const nFinNear = Math.floor(count*0.09);
  const nFinFar = Math.floor(count*0.04);
  for (const [side, n] of [[-1, nFinNear], [1, nFinFar]]) {
    for (let i = 0; i < n; i++) {
      const u = Math.pow(rand(), 0.85);
      const v = (rand()-0.5)*2*Math.pow(1-u, 0.65);
      push(1, side, u, v, 0.050 + rand()*0.040, 0.30 + rand()*0.42, (side < 0 ? 0.30 : 0.22) + rand()*0.14, 4, side);
    }
  }

  const nDorsal = Math.floor(count*0.025);
  for (let i = 0; i < nDorsal; i++) {
    const u = Math.pow(rand(), 0.8);
    const v = (rand()-0.5)*2*(1-u*0.7);
    push(2, u, v, 0, 0.060 + rand()*0.040, 0.45 + rand()*0.35, 0.36 + rand()*0.18, 5, 0);
  }

  const nFluke = Math.floor(count*0.10);
  for (let i = 0; i < nFluke; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const u = Math.pow(rand(), 0.8);
    const v = (rand()-0.5)*2*(1-u*0.6);
    push(3, side, u, v, 0.070 + rand()*0.050, 0.40 + rand()*0.40, 0.38 + rand()*0.20, 6, side);
  }

  const nHalo = Math.floor(count*0.02);
  for (let i = 0; i < nHalo; i++) {
    const t = rand();
    const theta = rand()*6.283;
    push(0, t, theta, 0.35 + rand()*0.55, 0.050 + rand()*0.040, 0.10 + rand()*0.30, 0.16 + rand()*0.14, 7, 0);
  }

  return new Float32Array(data);
}

function generateMesh() {
  const verts = [];
  const idx = [];
  const grid = (part, nu, nv, mapA, mapB, mapC) => {
    const start = verts.length/4;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const u = i/nu, v = j/nv;
        verts.push(part, mapA(u, v), mapB(u, v), mapC(u, v));
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = start + i*(nv+1) + j;
        const b = a + 1;
        const c = a + (nv+1);
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  };

  grid(0, 56, 18, (u) => u, (u, v) => v*6.2831853, () => 0);
  grid(5, 8, 18, (u, v) => v*6.2831853, (u, v) => u, () => 0);
  grid(1, 14, 8, () => -1, (u) => u, (u, v) => v*2 - 1);
  grid(1, 14, 8, () => 1, (u) => u, (u, v) => v*2 - 1);
  grid(2, 10, 6, (u) => u, (u, v) => v*2 - 1, () => 0);
  grid(3, 12, 6, () => -1, (u) => u, (u, v) => v*2 - 1);
  grid(3, 12, 6, () => 1, (u) => u, (u, v) => v*2 - 1);

  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

export function createWhale(gl, count) {
  const pointProg = makeProgram(gl, POINT_VS, POINT_FS);
  const meshProg = makeProgram(gl, MESH_VS, MESH_FS);

  const lanterns = generateLanterns(count);
  const pointVAO = gl.createVertexArray();
  gl.bindVertexArray(pointVAO);
  makeBuffer(gl, lanterns);
  const stride = 12*4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 4*4);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 8*4);
  gl.bindVertexArray(null);

  const mesh = generateMesh();
  const meshVAO = gl.createVertexArray();
  gl.bindVertexArray(meshVAO);
  makeBuffer(gl, mesh.verts);
  makeBuffer(gl, mesh.idx, gl.ELEMENT_ARRAY_BUFFER);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const distBuf = new Float32Array(8*4);
  const distInfoBuf = new Float32Array(8*4);
  const noPart = new Float32Array([1, 0, 0, 0]);

  function setCommon(p, state) {
    gl.uniformMatrix4fv(p.u.uView, false, state.view);
    gl.uniformMatrix4fv(p.u.uProj, false, state.proj);
    gl.uniform3fv(p.u.uCam, state.cam);
    gl.uniform1f(p.u.uTime, state.time);
    gl.uniform1f(p.u.uYaw, state.yaw);
    gl.uniform1f(p.u.uRoll, state.roll);
    gl.uniform1f(p.u.uScreenRoll, state.screenRoll);
    gl.uniform1f(p.u.uScale, 1.0);
    gl.uniform3f(p.u.uOffset, 0, Math.abs(state.screenRoll)*2.5, 0);
    gl.uniform4fv(p.u.uPart, state.partPos);
    gl.uniform4fv(p.u.uPartInfo, state.partInfo);
    gl.uniform1f(p.u.uHealFront, state.healFront);
  }

  function updatePartScreen(state) {
    const local = [state.partPos[0], state.partPos[1], state.partPos[2]];
    const world = whaleToWorld(local, state.yaw, state.roll, 1, [0, Math.abs(state.screenRoll)*2.5, 0], state.screenRoll);
    const ndc = transform4(M4.mul(state.proj, state.view), [world[0], world[1], world[2], 1]);
    state.partGL[0] = (ndc[0]+1)*state.width*0.5;
    state.partGL[1] = (ndc[1]+1)*state.height*0.5;
    const distance = Math.hypot(state.cam[0]-world[0], state.cam[1]-world[1], state.cam[2]-world[2]);
    state.partRadius = state.partInfo[0]*state.projScale/Math.max(1, distance)*state.renderScale;
  }

  function drawMesh(state) {
    updatePartScreen(state);
    gl.useProgram(meshProg.program);
    setCommon(meshProg, state);
    gl.uniform2f(meshProg.u.uPartScreen, state.partGL[0], state.partGL[1]);
    gl.uniform1f(meshProg.u.uPartRadius, state.partRadius);
    gl.bindVertexArray(meshVAO);
    gl.drawElements(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }

  function drawPoints(state, glow = 0) {
    for (let i = 0; i < state.dists.length && i < 8; i++) {
      const d = state.dists[i];
      distBuf[i*4] = d.pos[0];
      distBuf[i*4+1] = d.pos[1];
      distBuf[i*4+2] = d.pos[2];
      distBuf[i*4+3] = d.time;
      distInfoBuf[i*4] = d.strength;
      distInfoBuf[i*4+1] = d.radius;
      distInfoBuf[i*4+2] = 0;
      distInfoBuf[i*4+3] = 0;
    }
    gl.useProgram(pointProg.program);
    setCommon(pointProg, state);
    gl.uniform1f(pointProg.u.uProjScale, state.projScale);
    gl.uniform1f(pointProg.u.uFraction, state.fraction);
    gl.uniform1f(pointProg.u.uEyePass, 0);
    gl.uniform1f(pointProg.u.uGlowPass, glow);
    gl.uniform4fv(pointProg.u.uDist, distBuf);
    gl.uniform4fv(pointProg.u.uDistInfo, distInfoBuf);
    gl.uniform1i(pointProg.u.uDistCount, Math.min(8, state.dists.length));
    gl.uniform1f(pointProg.u.uAlphaMul, 1.0);
    gl.bindVertexArray(pointVAO);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  function drawBody(state) {
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    drawMesh(state);
    if (state.distant) {
      gl.useProgram(meshProg.program);
      setCommon(meshProg, state);
      gl.uniform1f(meshProg.u.uScreenRoll, 0);
      gl.uniform4fv(meshProg.u.uPartInfo, noPart);
      gl.uniform1f(meshProg.u.uHealFront, -1);
      gl.uniform1f(meshProg.u.uScale, 0.26);
      gl.uniform3f(meshProg.u.uOffset, state.distant.x, 7.0, -13.0);
      gl.bindVertexArray(meshVAO);
      gl.drawElements(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    }
  }

  function drawLights(state) {
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    drawPoints(state);
    drawPoints(state, 1);

    // The near eye is a small overlay so the dark head cannot occlude its ring.
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(pointProg.program);
    setCommon(pointProg, state);
    gl.uniform1f(pointProg.u.uProjScale, state.projScale);
    gl.uniform1f(pointProg.u.uFraction, 1);
    gl.uniform1f(pointProg.u.uEyePass, 1);
    gl.uniform1f(pointProg.u.uGlowPass, 0);
    gl.uniform4fv(pointProg.u.uDist, distBuf);
    gl.uniform4fv(pointProg.u.uDistInfo, distInfoBuf);
    gl.uniform1i(pointProg.u.uDistCount, 0);
    gl.uniform1f(pointProg.u.uAlphaMul, 1.0);
    gl.bindVertexArray(pointVAO);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);

    if (state.distant) {
      gl.useProgram(pointProg.program);
      setCommon(pointProg, state);
      gl.uniform1f(pointProg.u.uProjScale, state.projScale);
      gl.uniform1f(pointProg.u.uFraction, 0.35);
      gl.uniform1f(pointProg.u.uEyePass, 0);
      gl.uniform1f(pointProg.u.uGlowPass, 0);
      gl.uniform1f(pointProg.u.uScreenRoll, 0);
      gl.uniform4fv(pointProg.u.uDist, distBuf);
      gl.uniform4fv(pointProg.u.uDistInfo, distInfoBuf);
      gl.uniform1i(pointProg.u.uDistCount, 0);
      gl.uniform4fv(pointProg.u.uPartInfo, noPart);
      gl.uniform1f(pointProg.u.uHealFront, -1);
      gl.uniform1f(pointProg.u.uScale, 0.26);
      gl.uniform3f(pointProg.u.uOffset, state.distant.x, 7.0, -13.0);
      gl.uniform1f(pointProg.u.uAlphaMul, state.distant.alpha);
      gl.bindVertexArray(pointVAO);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.bindVertexArray(null);
    }
  }

  return { drawBody, drawLights, count };
}
