// shaders.js — all GLSL ES 3.00 sources, hand-written, zero external deps.

const COMMON = `
const float PI = 3.14159265359;
float hash21(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0;
  float a = 0.5;
  for(int i = 0; i < 4; i++){
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 finish(vec3 c){
  return pow(aces(c), vec3(1.0 / 2.2));
}
vec3 qrot(vec4 q, vec3 v){
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
`;

const SHADOW_FN = `
float shadowCalc(vec4 sh, float bias){
  vec3 proj = sh.xyz / sh.w * 0.5 + 0.5;
  if(proj.x < 0.001 || proj.x > 0.999 || proj.y < 0.001 || proj.y > 0.999 || proj.z > 1.0) return 1.0;
  float s = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for(int x = -1; x <= 1; x++){
    for(int y = -1; y <= 1; y++){
      s += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * texel, proj.z - bias));
    }
  }
  return s / 9.0;
}
`;

// ---------------- sky ----------------
export const skyVS = `#version 300 es
out vec2 vNdc;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.99999, 1.0);
}`;

export const skyFS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanFov;
uniform float uAspect;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uTime;
out vec4 fragColor;
${COMMON}
void main(){
  vec3 dir = normalize(uCamFwd + uCamRight * (vNdc.x * uTanFov * uAspect) + uCamUp * (vNdc.y * uTanFov));
  float y = dir.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55));
  col = mix(col, uHorizon * 0.82, 1.0 - smoothstep(-0.35, 0.0, y));
  float sd = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sd, 850.0) * 6.0 + pow(sd, 22.0) * 0.25 + pow(sd, 5.0) * 0.05);
  float haze = fbm(dir.xz / (abs(y) + 0.35) * 1.6 + vec2(uTime * 0.004, 0.0));
  col += uSunColor * 0.035 * haze * smoothstep(-0.1, 0.4, y);
  col = finish(col);
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}`;

// ---------------- instanced mesh ----------------
export const meshVS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec4 iQuat;
layout(location = 4) in vec3 iScale;
layout(location = 5) in vec3 iColor;
layout(location = 6) in vec4 iParams;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec4 vParams;
out vec4 vShadow;
${COMMON}
void main(){
  vec3 ln = aNormal / iScale;
  vec3 wn = normalize(qrot(iQuat, ln));
  vec3 wp = iPos + qrot(iQuat, aPos * iScale);
  vWorld = wp;
  vNormal = wn;
  vColor = iColor;
  vParams = iParams;
  vShadow = uLightVP * vec4(wp + wn * 0.04, 1.0);
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

export const meshFS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec4 vParams;
in vec4 vShadow;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunI;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform float uAmbI;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform highp sampler2DShadow uShadowMap;
uniform float uTime;
out vec4 fragColor;
${COMMON}
${SHADOW_FN}
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCamPos - vWorld);
  vec3 col = vColor;
  float flag = vParams.w;
  if(flag > 0.5 && flag < 1.5){
    float f = fbm(vWorld.xz * 1.5 + vWorld.y * 0.6);
    float vein = smoothstep(0.40, 0.62, f);
    col = mix(col, col * 0.55 + vec3(0.04), vein * 0.6);
  }
  float sh = shadowCalc(vShadow, 0.0018);
  vec3 l = normalize(uSunDir);
  float ndl = max(dot(n, l), 0.0);
  vec3 amb = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) * uAmbI;
  vec3 h = normalize(l + v);
  float spec = pow(max(dot(n, h), 0.0), max(vParams.y, 4.0)) * vParams.x;
  vec3 r = reflect(-v, n);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 env = mix(uSkyHorizon, uSkyZenith, clamp(r.y * 0.5 + 0.5, 0.0, 1.0));
  float metal = (flag > 1.5 && flag < 2.5) ? 1.0 : 0.0;
  float glass = flag > 2.5 ? 1.0 : 0.0;
  vec3 color = col * (amb + uSunColor * uSunI * ndl * sh);
  color += uSunColor * uSunI * spec * sh * mix(0.3, 1.2, metal);
  color += env * (fres * 0.30 + metal * 0.45 + glass * (0.22 + fres * 0.85)) * mix(0.5, 1.0, max(metal, glass));
  color += col * vParams.z;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  float alpha = glass > 0.5 ? 0.38 + fres * 0.3 : 1.0;
  fragColor = vec4(finish(color), alpha);
}`;

// ---------------- floor + decals ----------------
export const floorVS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
uniform float uFloorSize;
uniform float uMode;
uniform float uDecalY;
uniform vec2 uDecalCenter;
uniform float uDecalRadius;
uniform vec2 uDecalHalf;
uniform float uDecalRot;
out vec3 vWorld;
out vec4 vShadow;
void main(){
  vec3 wp;
  if(uMode < 0.5){
    wp = vec3(aPos.x * uFloorSize, 0.0, aPos.y * uFloorSize);
  } else {
    vec2 p = (uDecalHalf.x > 0.0) ? aPos * uDecalHalf : aPos * uDecalRadius;
    float c = cos(uDecalRot);
    float s = sin(uDecalRot);
    vec2 rp = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    wp = vec3(uDecalCenter.x + rp.x, uDecalY, uDecalCenter.y + rp.y);
  }
  vWorld = wp;
  vShadow = uLightVP * vec4(wp + vec3(0.0, 0.03, 0.0), 1.0);
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

export const floorFS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec4 vShadow;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunI;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform float uAmbI;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uFloorBase;
uniform vec3 uFloorVein;
uniform vec3 uGold;
uniform vec3 uRippleColor;
uniform float uTime;
uniform float uMode;
uniform vec4 uRipples[32];
uniform int uRippleCount;
uniform vec4 uLights[96];
uniform int uLightCount;
uniform vec2 uMandalaCenter;
uniform float uMandalaRadius;
uniform float uMandalaProgress;
uniform highp sampler2DShadow uShadowMap;
out vec4 fragColor;
${COMMON}
${SHADOW_FN}
vec3 glowAt(vec2 p, float y){
  vec3 glow = vec3(0.0);
  for(int i = 0; i < 32; i++){
    if(i >= uRippleCount) break;
    vec4 r = uRipples[i];
    float age = uTime - r.w;
    if(age < 0.0 || age > 2.8) continue;
    float dy = y - r.y;
    float d = length(p - vec2(r.x, r.z));
    float rad = age * 3.4;
    float q = (d - rad) * 2.6;
    float ring = exp(-q * q);
    glow += uRippleColor * ring * exp(-age * 1.5) * exp(-dy * dy * 2.0);
  }
  for(int i = 0; i < 96; i++){
    if(i >= uLightCount) break;
    vec4 l = uLights[i];
    float dy = y - l.z;
    float d = length(p - l.xy);
    glow += uRippleColor * l.w * exp(-d * d / 1.7) * exp(-dy * dy * 2.5);
  }
  vec2 mp = p - uMandalaCenter;
  float mr = length(mp);
  if(mr < uMandalaRadius && uMandalaProgress > 0.001){
    float ma = atan(mp.y, mp.x);
    float ang01 = fract(ma / (2.0 * PI) + 1.0);
    float sweep = 1.0 - smoothstep(uMandalaProgress - 0.05, uMandalaProgress + 0.02, ang01);
    float spokes = pow(abs(sin(ma * 6.0 + mr * 1.2)), 18.0);
    float rings = pow(abs(sin(mr * 3.5)), 18.0);
    float fall = 1.0 - smoothstep(uMandalaRadius * 0.15, uMandalaRadius, mr);
    float m = (spokes * 0.55 + rings * 0.45 + 0.10) * sweep * fall;
    glow += uGold * m * (0.25 + 0.75 * uMandalaProgress);
  }
  return glow;
}
void main(){
  vec2 p = vWorld.xz;
  float y = vWorld.y;
  vec3 glow = glowAt(p, y);
  if(uMode > 0.5){
    fragColor = vec4(glow, 1.0);
    return;
  }
  float f = fbm(p * 0.32);
  float f2 = fbm(p * 1.6 + 11.0);
  vec3 col = mix(uFloorBase, uFloorVein, smoothstep(0.35, 0.75, f) * 0.55 + smoothstep(0.55, 0.85, f2) * 0.22);
  vec2 gp = p / 4.0;
  vec2 g = abs(fract(gp - 0.5) - 0.5) / fwidth(gp);
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  col = mix(col, uGold, line * 0.30);
  float r = length(p - uMandalaCenter);
  float rings = (1.0 - smoothstep(0.0, 0.05, abs(r - 6.0))) + (1.0 - smoothstep(0.0, 0.05, abs(r - 12.0))) + (1.0 - smoothstep(0.0, 0.05, abs(r - 18.0)));
  col = mix(col, uGold, clamp(rings, 0.0, 1.0) * 0.25);
  float sh = shadowCalc(vShadow, 0.0022);
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 v = normalize(uCamPos - vWorld);
  vec3 l = normalize(uSunDir);
  float ndl = max(dot(n, l), 0.0);
  vec3 amb = mix(uAmbGround, uAmbSky, 0.5) * uAmbI;
  vec3 h = normalize(l + v);
  float spec = pow(max(dot(n, h), 0.0), 60.0) * 0.22;
  vec3 color = col * (amb + uSunColor * uSunI * ndl * sh);
  color += uSunColor * uSunI * spec * sh;
  color += glow;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  color = finish(color);
  color += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  fragColor = vec4(color, 1.0);
}`;

// ---------------- shadow depth (instanced) ----------------
export const depthVS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec4 iQuat;
layout(location = 4) in vec3 iScale;
uniform mat4 uLightVP;
${COMMON}
void main(){
  vec3 wp = iPos + qrot(iQuat, aPos * iScale);
  gl_Position = uLightVP * vec4(wp, 1.0);
}`;

export const depthFS = `#version 300 es
precision highp float;
out vec4 fragColor;
void main(){
  fragColor = vec4(1.0);
}`;

// ---------------- particles (billboards, additive) ----------------
export const partVS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iPos;
layout(location = 2) in float iSize;
layout(location = 3) in vec4 iColor;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec4 vColor;
out vec2 vUV;
void main(){
  vec3 wp = iPos + (uCamRight * aCorner.x + uCamUp * aCorner.y) * iSize;
  vColor = iColor;
  vUV = aCorner;
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

export const partFS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vUV;
out vec4 fragColor;
void main(){
  float d = length(vUV);
  float a = 1.0 - smoothstep(0.1, 1.0, d);
  a *= a;
  fragColor = vec4(vColor.rgb * a * vColor.a, 1.0);
}`;

export const SHADERS = {
  skyVS, skyFS, meshVS, meshFS, floorVS, floorFS, depthVS, depthFS, partVS, partFS,
};
