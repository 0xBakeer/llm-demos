// shaders/common.js — shared GLSL ES 3.00 chunks (no #version here; each
// shader prepends its own header). Provides procedural noise, tonemapping,
// PCF shadow sampling and a compact GGX lighting model.

export const COMMON = `
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

vec3 acesTonemap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float sampleShadowPCF(sampler2D shadowMap, vec4 sc, float bias) {
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(shadowMap, 0));
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(shadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      sum += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return sum / 9.0;
}

float distributionGGX(float NdotH, float a) {
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-7);
}

float geometrySchlick(float NdotX, float rough) {
  float r = rough + 1.0;
  float k = r * r / 8.0;
  return NdotX / (NdotX * (1.0 - k) + k + 1e-7);
}

// Full lighting evaluation shared by instanced meshes and the floor.
// sunDir points TOWARD the sun. Returns linear HDR color.
vec3 shadeSurface(
  vec3 N, vec3 V, vec3 albedo, float rough, float metal, float shadow,
  vec3 sunDir, vec3 sunColor, vec3 skyColor, vec3 groundColor, vec3 worldPos
) {
  vec3 L = normalize(sunDir);
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 1e-3);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);
  rough = clamp(rough, 0.045, 1.0);
  float a = rough * rough;
  float D = distributionGGX(NdotH, a);
  float G = geometrySchlick(NdotV, rough) * geometrySchlick(NdotL, rough);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  vec3 spec = D * G * F / (4.0 * NdotV * NdotL + 0.001);
  float wrap = 0.18;
  float diff = max((dot(N, L) + wrap) / (1.0 + wrap), 0.0);
  vec3 col = (albedo * (1.0 - metal) * diff + spec * NdotL) * sunColor * shadow;
  vec3 irradi = mix(groundColor, skyColor, N.y * 0.5 + 0.5);
  col += albedo * (1.0 - metal) * irradi;
  vec3 Famb = F0 + (1.0 - F0) * pow(1.0 - NdotV, 5.0);
  col += Famb * irradi * (1.0 - rough * 0.55);
  return col;
}

vec3 applyFog(vec3 col, vec3 worldPos, vec3 camPos, vec3 sunDir, vec3 sunColor,
              vec3 fogColor, float fogDensity) {
  float dist = length(worldPos - camPos);
  float fogF = 1.0 - exp(-dist * fogDensity);
  vec3 viewDir = normalize(worldPos - camPos);
  float sunAmt = pow(max(dot(viewDir, normalize(sunDir)), 0.0), 6.0);
  vec3 fc = fogColor + sunColor * sunAmt * 0.22;
  return mix(col, fc, clamp(fogF, 0.0, 0.92));
}
`;

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
