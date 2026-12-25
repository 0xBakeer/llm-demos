// shaders.js — GLSL ES 3.00 shader sources. Every shader declares explicit
// precision qualifiers; shadow-sampling fragment shaders declare
// `precision highp sampler2DShadow;`.

export const SKY_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main(){
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUV = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uXray;
out vec4 fragColor;
void main(){
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 dir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalfFov * uAspect) + uCamUp * (ndc.y * uTanHalfFov));
  float h = dir.y;
  vec3 zenith = vec3(0.16, 0.34, 0.62);
  vec3 horizon = vec3(0.96, 0.80, 0.58);
  vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, vec3(0.72, 0.60, 0.48), clamp(-h * 3.0, 0.0, 1.0));
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * pow(sd, 8.0) * 0.30;
  col += uSunColor * pow(sd, 350.0) * 1.1;
  col += uSunColor * smoothstep(0.9993, 0.9997, sd) * 5.0;
  if (uXray > 0.5) col = mix(col, vec3(0.05, 0.06, 0.09), 0.55);
  fragColor = vec4(col, 1.0);
}`;

export const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
uniform float uTime;
uniform float uShear;
uniform float uShake;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vLightPos;
void main(){
  vec3 p = aPos;
  float side = sign(p.x);
  float w = smoothstep(0.0, 8.0, abs(p.x));
  p.x += side * uShear * w;
  p.z += side * uShear * 0.35 * w;
  p.y += sin(uTime * 18.0 + p.x * 0.15) * uShake * w;
  vWorld = p;
  vNormal = aNormal;
  vLightPos = uLightVP * vec4(p, 1.0);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const TERRAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vLightPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uXray;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
out vec4 fragColor;
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float shadowFactor(vec4 lp){
  vec3 p = lp.xyz / lp.w;
  p = p * 0.5 + 0.5;
  float inb = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0) * step(0.0, p.z) * step(p.z, 1.0);
  float s = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      s += texture(uShadow, vec3(p.xy + vec2(float(i), float(j)) * uShadowTexel, p.z - 0.0018));
    }
  }
  s /= 9.0;
  return mix(1.0, s, inb);
}
void main(){
  vec3 n = normalize(vNormal);
  float warp = vnoise(vWorld.xz * 0.05) * 3.0 + vnoise(vWorld.xz * 0.13) * 1.2;
  float band = fract((vWorld.y + warp) / 3.2);
  vec3 c1 = vec3(0.80, 0.72, 0.60);
  vec3 c2 = vec3(0.60, 0.50, 0.40);
  vec3 col = mix(c1, c2, smoothstep(0.30, 0.70, band));
  col *= 0.93 + 0.07 * sin((vWorld.y + warp) * 16.0);
  float detail = vnoise(vWorld.xz * 0.6 + vWorld.y * 0.3);
  col *= 0.85 + 0.3 * detail;
  float slope = 1.0 - clamp(n.y, 0.0, 1.0);
  col = mix(col, vec3(0.42, 0.37, 0.31), slope * 0.55);
  float ndl = max(dot(n, uSunDir), 0.0);
  float sh = shadowFactor(vLightPos);
  vec3 lit = col * (uSunColor * ndl * sh * 1.35 + vec3(0.38, 0.37, 0.43));
  float d = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-d * uFogDensity);
  lit = mix(lit, uFogColor, clamp(fog, 0.0, 1.0));
  if (uXray > 0.5) lit = mix(lit, vec3(0.07, 0.08, 0.11), 0.72);
  fragColor = vec4(lit, 1.0);
}`;

export const WATER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec4 vLightPos;
void main(){
  vWorld = aPos;
  vLightPos = uLightVP * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

export const WATER_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec4 vLightPos;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uQuake;
uniform float uXray;
uniform vec4 uRings[8];
uniform int uRingCount;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
out vec4 fragColor;
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
void main(){
  vec2 p = vWorld.xz;
  float t = uTime;
  vec2 g = vec2(0.0);
  vec2 d0 = normalize(vec2(1.0, 0.35));
  g += d0 * 0.9 * 0.055 * cos(dot(d0, p) * 0.9 + t * 1.6);
  vec2 d1 = normalize(vec2(-0.4, 1.0));
  g += d1 * 1.7 * 0.032 * cos(dot(d1, p) * 1.7 + t * 2.3);
  vec2 d2 = normalize(vec2(0.8, -0.6));
  g += d2 * 3.1 * 0.016 * cos(dot(d2, p) * 3.1 + t * 3.4);
  float flow = vnoise(vec2(p.x * 0.4, p.y * 0.12 - t * 1.2));
  g += vec2(vnoise(p * 0.5 + t * 0.3) - 0.5, vnoise(p * 0.5 - t * 0.2) - 0.5) * 0.25;
  float foam = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRingCount) break;
    vec4 r = uRings[i];
    float age = t - r.z;
    if (age < 0.0 || age > 4.0) continue;
    float dist = distance(p, r.xy);
    float radius = age * 5.5;
    float q = (dist - radius) * 1.4;
    float ring = exp(-q * q) * exp(-age * 1.1) * r.w;
    foam += ring;
    vec2 dir = normalize(p - r.xy + vec2(0.0001));
    g += dir * ring * 0.5;
  }
  g *= 1.0 + uQuake * 2.0;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  vec3 deep = vec3(0.04, 0.20, 0.24);
  vec3 shallow = vec3(0.10, 0.52, 0.52);
  vec3 water = mix(deep, shallow, 0.35 + 0.4 * flow);
  vec3 skyRef = mix(vec3(0.70, 0.82, 0.95), vec3(0.98, 0.85, 0.62), 0.45);
  water = mix(water, skyRef, fres * 0.55);
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(n, H), 0.0), 240.0);
  water += uSunColor * spec * 1.6;
  water += vec3(0.9, 0.95, 1.0) * foam * 0.9;
  water = mix(water, vec3(0.88, 0.94, 0.97), clamp(foam, 0.0, 1.0) * 0.55);
  vec3 lp = vLightPos.xyz / vLightPos.w;
  lp = lp * 0.5 + 0.5;
  float inb = step(0.0, lp.x) * step(lp.x, 1.0) * step(0.0, lp.y) * step(lp.y, 1.0) * step(0.0, lp.z) * step(lp.z, 1.0);
  float sh = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      sh += texture(uShadow, vec3(lp.xy + vec2(float(i), float(j)) * uShadowTexel, lp.z - 0.0018));
    }
  }
  sh /= 9.0;
  sh = mix(1.0, sh, inb);
  water *= 0.55 + 0.45 * sh;
  float d = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-d * uFogDensity);
  water = mix(water, uFogColor, clamp(fog, 0.0, 1.0));
  if (uXray > 0.5) water = mix(water, vec3(0.06, 0.08, 0.11), 0.7);
  fragColor = vec4(water, 1.0);
}`;

export const MEMBER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 iM0;
layout(location = 3) in vec4 iM1;
layout(location = 4) in vec4 iM2;
layout(location = 5) in vec4 iM3;
layout(location = 6) in vec4 iN0;
layout(location = 7) in vec4 iN1;
layout(location = 8) in vec4 iN2;
layout(location = 9) in vec4 iColorStress;
layout(location = 10) in vec4 iParams;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vLightPos;
out vec3 vColor;
out float vStress;
out float vEmissive;
out float vMatType;
void main(){
  mat4 m = mat4(iM0, iM1, iM2, iM3);
  mat3 nm = mat3(iN0.xyz, iN1.xyz, iN2.xyz);
  vec4 wp = m * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = nm * aNormal;
  vLightPos = uLightVP * wp;
  vColor = iColorStress.rgb;
  vStress = iColorStress.a;
  vEmissive = iParams.x;
  vMatType = iParams.y;
  gl_Position = uViewProj * wp;
}`;

export const MEMBER_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vLightPos;
in vec3 vColor;
in float vStress;
in float vEmissive;
in float vMatType;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform float uXray;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
out vec4 fragColor;
vec3 stressColor(float a){
  vec3 amber = vec3(1.0, 0.55, 0.08);
  vec3 crimson = vec3(1.0, 0.12, 0.05);
  vec3 white = vec3(1.0, 0.92, 0.78);
  vec3 c = mix(amber, crimson, smoothstep(0.35, 0.8, a));
  c = mix(c, white, smoothstep(0.8, 1.0, a));
  return c;
}
vec3 xrayColor(float s){
  if (s >= 0.0) {
    float a = clamp(s, 0.0, 1.0);
    return mix(vec3(0.10, 0.85, 1.0), vec3(0.10, 0.20, 0.95), a);
  }
  float a = clamp(-s, 0.0, 1.0);
  vec3 gold = vec3(1.0, 0.75, 0.10);
  vec3 mag = vec3(1.0, 0.10, 0.60);
  vec3 red = vec3(1.0, 0.05, 0.02);
  vec3 c = mix(gold, mag, smoothstep(0.0, 0.6, a));
  c = mix(c, red, smoothstep(0.6, 1.0, a));
  return c;
}
void main(){
  if (vMatType > 1.5) {
    float flow = sin(vWorld.x * 2.0 + vWorld.z * 3.0 - uTime * 6.0);
    vec3 wc = mix(vec3(0.10, 0.45, 0.60), vec3(0.35, 0.80, 0.90), 0.5 + 0.5 * flow);
    float dw = length(vWorld - uCamPos);
    wc = mix(wc, uFogColor, clamp(1.0 - exp(-dw * uFogDensity), 0.0, 1.0));
    fragColor = vec4(wc, 1.0);
    return;
  }
  float s = vStress;
  vec3 base = vColor;
  vec3 col;
  if (uXray > 0.5) {
    col = xrayColor(s);
  } else {
    float a = clamp(abs(s), 0.0, 1.0);
    col = mix(base, stressColor(a), smoothstep(0.12, 1.0, a) * 0.92);
  }
  if (vEmissive > 0.5) {
    vec3 ec = col * 1.5 + vec3(0.15);
    float de = length(vWorld - uCamPos);
    ec = mix(ec, uFogColor, clamp(1.0 - exp(-de * uFogDensity), 0.0, 1.0));
    fragColor = vec4(ec, 1.0);
    return;
  }
  vec3 n = normalize(vNormal);
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 lp = vLightPos.xyz / vLightPos.w;
  lp = lp * 0.5 + 0.5;
  float inb = step(0.0, lp.x) * step(lp.x, 1.0) * step(0.0, lp.y) * step(lp.y, 1.0) * step(0.0, lp.z) * step(lp.z, 1.0);
  float sh = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      sh += texture(uShadow, vec3(lp.xy + vec2(float(i), float(j)) * uShadowTexel, lp.z - 0.002));
    }
  }
  sh /= 9.0;
  sh = mix(1.0, sh, inb);
  vec3 lit = col * (uSunColor * ndl * sh * 1.4 + vec3(0.36, 0.35, 0.42));
  lit += stressColor(clamp(abs(s), 0.0, 1.0)) * smoothstep(0.55, 1.0, abs(s)) * 0.7;
  float d = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-d * uFogDensity);
  lit = mix(lit, uFogColor, clamp(fog, 0.0, 1.0));
  if (uXray > 0.5) lit = mix(lit, col * 1.4, 0.5);
  fragColor = vec4(lit, 1.0);
}`;

export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aData;
layout(location = 2) in vec3 aColor;
uniform mat4 uViewProj;
uniform mat4 uView;
uniform float uPointScale;
out vec4 vData;
out vec3 vColor;
void main(){
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  vec4 vp = uView * vec4(aPos, 1.0);
  float vz = max(0.5, -vp.z);
  gl_PointSize = clamp(aData.x * uPointScale / vz, 1.0, 256.0);
  vData = aData;
  vColor = aColor;
}`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vData;
in vec3 vColor;
out vec4 fragColor;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float fall = 1.0 - r2;
  float a = vData.y * fall;
  if (vData.z > 0.5 && vData.z < 1.5) {
    fragColor = vec4(vColor * a * 2.0, a);
  } else {
    fragColor = vec4(vColor, a);
  }
}`;

export const OVERLAY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform float uPointSize;
void main(){
  gl_Position = vec4(aPos, 0.0, 1.0);
  gl_PointSize = uPointSize;
}`;

export const OVERLAY_FS = `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform float uAlpha;
out vec4 fragColor;
void main(){
  fragColor = vec4(uColor * uAlpha, uAlpha);
}`;

export const SPHERE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNormal;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  gl_Position = uViewProj * wp;
}`;

export const SPHERE_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uColor;
uniform float uEmissive;
out vec4 fragColor;
void main(){
  vec3 col = uColor;
  if (uEmissive > 0.5) {
    col = col * 1.8 + vec3(0.2);
  } else {
    vec3 n = normalize(vNormal);
    float ndl = max(dot(n, uSunDir), 0.0);
    col = col * (uSunColor * ndl * 1.2 + vec3(0.36, 0.35, 0.42));
  }
  float d = length(vWorld - uCamPos);
  col = mix(col, uFogColor, clamp(1.0 - exp(-d * uFogDensity), 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}`;

export const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec4 iM0;
layout(location = 3) in vec4 iM1;
layout(location = 4) in vec4 iM2;
layout(location = 5) in vec4 iM3;
uniform mat4 uLightVP;
void main(){
  mat4 m = mat4(iM0, iM1, iM2, iM3);
  gl_Position = uLightVP * m * vec4(aPos, 1.0);
}`;

export const SHADOW_TERRAIN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
uniform float uTime;
uniform float uShear;
uniform float uShake;
void main(){
  vec3 p = aPos;
  float side = sign(p.x);
  float w = smoothstep(0.0, 8.0, abs(p.x));
  p.x += side * uShear * w;
  p.z += side * uShear * 0.35 * w;
  p.y += sin(uTime * 18.0 + p.x * 0.15) * uShake * w;
  gl_Position = uLightVP * vec4(p, 1.0);
}`;

export const SHADOW_SPHERE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main(){
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

export const SHADOW_FS = `#version 300 es
precision highp float;
void main(){ }`;
