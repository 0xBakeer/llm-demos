// GLSL ES 300 es shader sources. No external dependencies.

export const MAIN_VS = (instanced) => `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 aColor;
layout(location=4) in vec3 aMat;
${instanced ? `layout(location=5) in mat4 iModel;
layout(location=9) in vec4 iColor;
layout(location=10) in vec4 iParams;` : ''}
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out vec3 vMat;
out vec4 vInstColor;
out vec4 vInstParams;
out vec4 vShadow;
void main() {
  ${instanced ? `mat4 model = iModel;
  vInstColor = iColor;
  vInstParams = iParams;` : `mat4 model = mat4(1.0);
  vInstColor = vec4(1.0, 1.0, 1.0, 0.0);
  vInstParams = vec4(-1.0, -1.0, -1.0, 0.0);`}
  vec4 wp = model * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(model) * aNormal);
  vUv = aUv;
  vColor = aColor * vInstColor.rgb;
  vMat = vec3(
    vInstParams.x >= 0.0 ? vInstParams.x : aMat.x,
    vInstParams.y >= 0.0 ? vInstParams.y : aMat.y,
    vInstParams.z >= 0.0 ? vInstParams.z : aMat.z
  );
  vShadow = uLightVP * vec4(wp.xyz + vNormal * 0.045, 1.0);
  gl_Position = uViewProj * wp;
}
`;

export const MAIN_FS = (instanced) => `#version 300 es
precision highp float;
#define INSTANCED ${instanced ? 1 : 0}
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec3 vMat;
in vec4 vInstColor;
in vec4 vInstParams;
in vec4 vShadow;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientTop;
uniform vec3 uAmbientBot;
uniform vec3 uFillColor;
uniform vec3 uAccent;
uniform vec3 uMarble;
uniform vec3 uObsidian;
uniform vec3 uGoldCol;
uniform vec3 uPorcelain;
uniform vec3 uCobalt;
uniform vec3 uFloorCol;
uniform sampler2D uShadowMap;
uniform sampler2D uTrailTex;
uniform float uArenaSize;
uniform float uTime;
uniform float uMandalaBloom;
uniform float uTrailFade;
uniform vec3 uMandalaCenter;
uniform vec4 uRipples[24];
uniform float uExposure;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
             mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise2(p); p *= 2.03; a *= 0.5; }
  return s;
}
float noise3(vec3 p) {
  vec2 q = vec2(p.x + p.z * 0.73, p.y + p.z * 0.41);
  return fbm(q * 1.6 + vec2(p.y * 0.7, -p.x * 0.4));
}
float shadowFactor(vec4 sc, vec3 n, vec3 l) {
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z > 1.0) return 1.0;
  float bias = max(0.0011 * (1.0 - dot(n, l)), 0.00028);
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel * 1.05).r;
    sum += (proj.z - bias <= d) ? 1.0 : 0.0;
  }
  return sum / 9.0;
}
vec3 envReflection(vec3 r, vec3 sunDir) {
  float up = clamp(r.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.16, 0.14, 0.13), vec3(0.92, 0.83, 0.68), smoothstep(0.18, 0.92, up));
  // Museum clerestory window highlights
  float w1 = pow(max(0.0, dot(r, normalize(vec3(-0.55, 0.72, -0.4)))), 22.0);
  float w2 = pow(max(0.0, dot(r, normalize(vec3(0.65, 0.62, 0.45)))), 16.0);
  float sun = pow(max(0.0, dot(r, sunDir)), 90.0);
  return sky + vec3(1.0, 0.9, 0.72) * (w1 * 0.85 + w2 * 0.45 + sun * 2.4);
}
float ggx(vec3 n, vec3 h, float rough) {
  float a = max(rough * rough, 0.004);
  float a2 = a * a;
  float nh = max(dot(n, h), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float rough = clamp(vMat.x, 0.05, 0.98);
  float metal = clamp(vMat.y, 0.0, 1.0);
  int pat = int(vMat.z + 0.5);

  vec3 themeBase = uMarble;
  if (pat == 1) themeBase = uObsidian;
  else if (pat == 2) themeBase = uGoldCol;
  else if (pat == 3) themeBase = uPorcelain;
  else if (pat == 4) themeBase = uCobalt;
  else if (pat == 6) themeBase = uFloorCol;
#if INSTANCED
  vec3 albedo = vColor;
#else
  vec3 albedo = vColor * themeBase;
#endif
  vec3 emissive = vec3(0.0);
  float roughMod = 0.0;

  // Local coordinates for procedural material detail
  vec3 lp = vInstParams.w > 0.5 ? vWorld : vWorld;
  float n3 = noise3(lp);

  if (pat == 0) { // Polished marble
    float vein = sin((lp.x * 0.32 + lp.z * 0.25 + fbm(lp.xz * 0.35) * 1.5 + lp.y * 0.12) * 2.6);
    float v = smoothstep(0.96, 0.998, abs(vein));
    albedo = mix(albedo, albedo * vec3(0.60, 0.58, 0.56), v * 0.18);
    albedo *= 0.95 + 0.09 * n3;
    roughMod = v * 0.04;
  } else if (pat == 1) { // Obsidian marble
    float vein = smoothstep(0.962, 0.998, abs(sin((lp.x * 0.58 + lp.z * 0.48 + fbm(lp.xz * 0.6) * 2.2) * 2.4)));
    albedo = mix(albedo, uAccent * 0.28, vein * 0.38);
    albedo *= 0.85 + 0.22 * n3;
    rough = min(rough, 0.14 + vein * 0.16);
  } else if (pat == 2) { // Brushed gold
    float brush = noise2(vec2(lp.x * 18.0 + lp.z * 18.0, lp.y * 3.0));
    albedo *= 0.9 + 0.18 * brush;
    rough += (brush - 0.5) * 0.08;
  } else if (pat == 3) { // Ivory porcelain with fine crackle
    float c = noise2(lp.xy * 9.0 + lp.z * 3.0);
    float crack = smoothstep(0.955, 0.995, c);
    albedo = mix(albedo, albedo * vec3(0.86, 0.84, 0.81), crack * 0.4);
  } else if (pat == 4) { // Cobalt ceramic
    float swirl = fbm(lp.xy * 1.4 + lp.z);
    albedo *= 0.88 + 0.25 * swirl;
    rough = min(rough, 0.12);
  } else if (pat == 5) { // Ruby / emerald translucent gem
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    albedo = mix(albedo * 0.55, albedo * 1.35, fres);
    emissive += albedo * (0.18 + 0.42 * fres);
    rough = 0.07;
    metal = 0.05;
  } else if (pat == 6) { // Hall floor: marble tiles, gold inlay, kinetic mosaic trail
    vec2 t = lp.xz * 0.42;
    vec2 tf = abs(fract(t) - 0.5);
    float grout = smoothstep(0.482, 0.498, max(tf.x, tf.y));
    float tileVar = hash21(floor(t));
    albedo *= 0.94 + 0.09 * tileVar;
    albedo = mix(albedo, albedo * vec3(0.55, 0.52, 0.48), grout * 0.7);
    float r = length(lp.xz);
    float ring = smoothstep(0.06, 0.015, abs(fract(r * 0.28) - 0.5)) * 0.35;
    albedo = mix(albedo, uAccent, ring * 0.5);
    // Persistent golden mosaic trail
    vec2 uvT = lp.xz / uArenaSize + 0.5;
    vec3 trail = texture(uTrailTex, uvT).rgb;
    emissive += trail * vec3(1.45, 1.05, 0.55) * 0.95 * uTrailFade;
    // Expanding kinetic ripples
    float rip = 0.0;
    for (int i = 0; i < 24; i++) {
      vec4 rp = uRipples[i];
      if (rp.w <= 0.001) continue;
      float d = length(lp.xz - rp.xy);
      float rad = rp.z * 2.75;
      float ringR = exp(-pow((d - rad) * 2.6, 2.0));
      float core = exp(-d * d * 1.4) * exp(-rp.z * 1.8);
      rip += (ringR * 0.85 + core * 0.55) * rp.w * exp(-rp.z * 1.35);
    }
    emissive += vec3(1.15, 0.78, 0.36) * min(rip, 2.2);
    // Central mandala bloom
    float md = length(lp.xz - uMandalaCenter.xz);
    float mand = exp(-md * md * 0.16) * uMandalaBloom;
    float spokes = 0.5 + 0.5 * cos(atan(lp.z - uMandalaCenter.z, lp.x - uMandalaCenter.x) * 12.0 + uTime * 0.12);
    emissive += vec3(1.2, 0.82, 0.35) * mand * (0.3 + 0.5 * spokes);
  } else if (pat == 7) { // Crystal glass
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);
    albedo = mix(albedo * 0.52, vec3(0.85, 0.96, 1.05), fres * 0.65);
    emissive += vec3(0.16, 0.28, 0.34) * fres + uAccent * 0.08;
    rough = 0.04;
  }

  rough = clamp(rough + roughMod, 0.04, 0.98);
  float shadow = shadowFactor(vShadow, N, L);
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  vec3 F0 = mix(vec3(0.045), albedo, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  float D = ggx(N, H, rough);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
  vec3 spec = D * G * F / (4.0 * NdotV * NdotL + 0.001);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 direct = (kd * albedo / 3.14159265 + spec) * uSunColor * NdotL * shadow;

  // Hemisphere ambient + opposite cool fill + studio reflection
  float hemi = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(uAmbientBot, uAmbientTop, hemi) * albedo * (1.0 - metal * 0.65);
  float fill = max(dot(N, normalize(vec3(-0.6, 0.35, 0.7))), 0.0);
  ambient += uFillColor * albedo * fill * 0.28;
  vec3 R = reflect(-V, N);
  float fresEnv = pow(1.0 - NdotV, 4.0);
  vec3 env = envReflection(R, L) * mix(F0, vec3(1.0), fresEnv) * (1.0 - rough * 0.72);
  ambient += env * (0.07 + 0.60 * metal) * (0.30 + 0.70 * shadow);

  // Golden rim & subtle volumetric warmth toward the sun
  float rim = pow(1.0 - NdotV, 3.0) * max(dot(N, L) * 0.5 + 0.5, 0.0);
  vec3 warmRim = uAccent * rim * (0.16 + 0.2 * metal);

  // Per-instance kinetic glow (fallen dominoes shimmer softly)
  vec3 instGlow = uAccent * vInstColor.a * (0.45 + 0.2 * sin(uTime * 2.2 + vWorld.x * 1.3));

  vec3 color = (direct + ambient + warmRim + emissive + instGlow) * uExposure;
  // Distance aerial perspective (subtle golden haze)
  float dist = length(uCamPos - vWorld);
  float haze = 1.0 - exp(-dist * 0.010);
  color = mix(color, vec3(0.24, 0.19, 0.14) * uExposure, haze * 0.12);
  fragColor = vec4(color, 1.0);
}
`;

export const SHADOW_VS = (instanced) => `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
${instanced ? `layout(location=5) in mat4 iModel;` : ''}
uniform mat4 uLightVP;
void main() {
  ${instanced ? 'mat4 model = iModel;' : 'mat4 model = mat4(1.0);'}
  gl_Position = uLightVP * model * vec4(aPos, 1.0);
}
`;

export const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}
`;

export const STAMP_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec2 uStampPos;
uniform float uStampSize;
uniform float uStampAngle;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  float c = cos(uStampAngle), s = sin(uStampAngle);
  vec2 r = vec2(aPos.x * c - aPos.y * s, aPos.x * s + aPos.y * c) * uStampSize;
  gl_Position = vec4(uStampPos + r, 0.0, 1.0);
}
`;

export const STAMP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uSeed;
uniform vec3 uColor;
out vec4 fragColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x) + uSeed * 6.2831;
  // Geometric mandala rosette: petals, star, and thin concentric ring
  float petals = pow(max(0.0, cos(a * 6.0)), 4.0) * smoothstep(0.92, 0.15, r);
  float star = pow(max(0.0, cos(a * 12.0)), 14.0) * smoothstep(0.65, 0.05, r);
  float ring = exp(-pow((r - 0.72) * 8.0, 2.0)) * 0.8;
  float core = exp(-r * r * 7.0) * 1.1;
  float pool = exp(-r * r * 2.2) * 0.30;
  float v = (petals * 0.6 + star * 0.7 + ring + core + pool) * 0.34;
  fragColor = vec4(uColor * v, v);
}
`;

export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
layout(location=1) in vec3 iPos;
layout(location=2) in vec4 iColorSize; // rgb + size
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec2 vUv;
out vec4 vColor;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vColor = iColorSize;
  vec3 wp = iPos + (uCamRight * aPos.x + uCamUp * aPos.y) * iColorSize.a;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
out vec4 fragColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float glow = exp(-r * r * 5.0);
  float crossGlint = exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 3.0)
                   + exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 3.0);
  float a = (glow + crossGlint * 0.6) * smoothstep(1.0, 0.6, r);
  fragColor = vec4(vColor.rgb * a * vColor.a, a * vColor.a);
}
`;

export const FS_QUAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform vec2 uSunScreen;
uniform float uSunPower;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(0.78, 1.35, l);
  vec2 d = (vUv - uSunScreen) * vec2(1.4, 1.0);
  float sun = exp(-dot(d, d) * 26.0) * uSunPower;
  fragColor = vec4(c * k + vec3(1.0, 0.84, 0.58) * sun, 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
  vec3 s = texture(uTex, vUv).rgb * 0.227027;
  s += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  s += (texture(uTex, vUv + uDir * 3.2307).rgb + texture(uTex, vUv - uDir * 3.2307).rgb) * 0.070270;
  fragColor = vec4(s, 1.0);
}
`;

export const GODRAY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBright;
uniform vec2 uSunScreen;
out vec4 fragColor;
void main() {
  vec2 delta = (vUv - uSunScreen) * 0.032;
  vec2 uv = vUv;
  float illum = 1.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    uv -= delta;
    acc += texture(uBright, clamp(uv, 0.0, 1.0)).rgb * illum;
    illum *= 0.945;
  }
  float nearSun = smoothstep(0.75, 0.08, length(vUv - uSunScreen));
  fragColor = vec4(acc * 0.032 * nearSun * vec3(1.0, 0.87, 0.66), 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uRays;
uniform float uBloomStrength;
out vec4 fragColor;
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main() {
  vec3 col = texture(uScene, vUv).rgb;
  col += texture(uBloom, vUv).rgb * uBloomStrength;
  col += texture(uRays, vUv).rgb * 0.34;
  // Warm museum white balance, filmic contrast
  col *= vec3(1.03, 0.995, 0.955);
  col = aces(col * 0.92);
  col = pow(col, vec3(1.0 / 2.2));
  float v = length((vUv - 0.5) * vec2(1.15, 1.0));
  col *= 1.0 - smoothstep(0.42, 0.92, v) * 0.34;
  // Subtle dither
  float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) / 255.0;
  fragColor = vec4(col + d, 1.0);
}
`;
