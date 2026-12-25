// shaders.js — GLSL ES 3.00 sources. Every shader declares explicit
// precision qualifiers; shadow samplers use `precision highp sampler2DShadow;`.

export const PAPER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aTint;
uniform mat4 uVP;
out vec3 vPos;
out vec3 vNrm;
out vec2 vUV;
out float vTint;
void main() {
  vPos = aPos;
  vNrm = aNormal;
  vUV = aUV;
  vTint = aTint;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const PAPER_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos;
in vec3 vNrm;
in vec2 vUV;
in float vTint;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFrontColor;
uniform vec3 uBackColor;
uniform vec3 uFoilColor;
uniform float uFoilAmount;
uniform sampler2DShadow uShadowMap;
uniform mat4 uLightVP;
uniform float uTime;
out vec4 outColor;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

float shadowFactor(vec3 worldPos, vec3 n) {
  vec4 lp = uLightVP * vec4(worldPos + n * 0.03, 1.0);
  vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = 0.0018;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * texel, proj.z - bias));
    }
  }
  return sum / 9.0;
}

void main() {
  vec3 N = normalize(vNrm);
  bool front = gl_FrontFacing;
  vec3 base = front ? uFrontColor : uBackColor;

  // matte fibrous paper texture (procedural, no textures needed)
  float f1 = vnoise(vUV * 34.0);
  float f2 = vnoise(vUV * 96.0 + 7.3);
  float fiber = 0.90 + 0.10 * f1 + 0.05 * f2;
  base *= fiber * (0.93 + 0.14 * vTint);

  // reverse face: foil leaf with brushed streaks
  if (!front) {
    float streak = vnoise(vec2(vUV.x * 120.0, vUV.y * 5.0));
    float streak2 = vnoise(vec2(vUV.x * 40.0, vUV.y * 2.0) + 3.1);
    base = mix(base, uFoilColor, uFoilAmount * (0.30 + 0.55 * streak + 0.15 * streak2));
  }

  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float sh = shadowFactor(vPos, N);
  vec3 sun = uSunColor * ndl * sh;

  float hemi = 0.5 + 0.5 * N.y;
  vec3 amb = mix(uGroundColor, uSkyColor, hemi) * 0.72;

  vec3 V = normalize(uCamPos - vPos);
  vec3 H = normalize(L + V);
  float specPow = front ? 26.0 : 70.0;
  float specAmt = front ? 0.22 : 1.05;
  float spec = pow(max(dot(N, H), 0.0), specPow) * specAmt;

  vec3 col = base * (amb + sun) + uSunColor * spec * sh;

  // grazing-angle darkening gives crisp facet definition
  float facing = abs(dot(N, V));
  col *= 0.82 + 0.18 * smoothstep(0.0, 0.4, facing);

  // soft rim light for a papery edge glow
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += uSkyColor * rim * 0.22;

  // gallery haze
  float dist = length(uCamPos - vPos);
  col = mix(col, uSkyColor * 0.85, smoothstep(20.0, 52.0, dist) * 0.38);

  outColor = vec4(col, 1.0);
}`;

export const GALLERY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aPattern;
uniform mat4 uVP;
out vec3 vPos;
out float vPattern;
void main() {
  vPos = aPos;
  vPattern = aPattern;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const GALLERY_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos;
in float vPattern;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFloorColor;
uniform vec3 uWallColor;
uniform vec3 uWoodColor;
uniform sampler2DShadow uShadowMap;
uniform mat4 uLightVP;
out vec4 outColor;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

float shadowFactor(vec3 worldPos, vec3 n) {
  vec4 lp = uLightVP * vec4(worldPos + n * 0.03, 1.0);
  vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = 0.0018;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * texel, proj.z - bias));
    }
  }
  return sum / 9.0;
}

void main() {
  float pattern = floor(vPattern / 10.0 + 0.5);
  float tint = vPattern - pattern * 10.0;
  vec3 N = pattern < 0.5 ? vec3(0.0, 1.0, 0.0)
         : pattern < 1.5 ? vec3(0.0, 0.0, 1.0)
         : pattern < 2.5 ? vec3(1.0, 0.0, 0.0)
         : pattern < 3.5 ? vec3(-1.0, 0.0, 0.0)
         : vec3(0.0, 0.0, 1.0);

  vec3 base = uWallColor;
  if (pattern < 0.5) {
    // travertine floor: large tiles with fine grain
    vec2 g = vPos.xz * 0.5;
    vec2 cell = abs(fract(g) - 0.5);
    float grout = smoothstep(0.48, 0.5, max(cell.x, cell.y));
    float grain = vnoise(vPos.xz * 3.0) * 0.5 + vnoise(vPos.xz * 11.0) * 0.5;
    base = uFloorColor * (0.92 + 0.16 * grain);
    base = mix(base, base * 0.72, grout * 0.55);
  } else if (pattern < 1.5) {
    float grain = vnoise(vPos.xy * 2.0 + vPos.z) * 0.5 + vnoise(vPos.xy * 9.0) * 0.5;
    base = uWallColor * (0.94 + 0.10 * grain) * (0.96 + 0.08 * tint);
  } else if (pattern < 2.5) {
    // shoji screen: wooden lattice over washi paper
    vec2 gp = vec2(vPos.z, vPos.y) * 1.6;
    vec2 cell = abs(fract(gp) - 0.5);
    float lattice = smoothstep(0.44, 0.5, max(cell.x, cell.y));
    float paper = vnoise(vPos.zy * 6.0) * 0.5 + 0.5;
    base = mix(uWallColor * (0.95 + 0.08 * paper), uWoodColor, lattice);
  } else if (pattern < 3.5) {
    float flute = 0.5 + 0.5 * sin(atan(vPos.z + 8.0, vPos.x) * 14.0);
    base = uWallColor * (0.88 + 0.14 * flute);
  }

  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float sh = shadowFactor(vPos, N);
  vec3 sun = uSunColor * ndl * sh;
  float hemi = 0.5 + 0.5 * N.y;
  vec3 amb = mix(uGroundColor, uSkyColor, hemi);
  vec3 col = base * (amb * 1.05 + sun + 0.05);

  // warm sunbeam glow on the floor near the light shafts
  float beam = smoothstep(0.0, 1.0, 1.0 - abs(vPos.x + vPos.z * 0.4 + 3.0) / 7.0);
  col += uSunColor * beam * 0.06 * (pattern < 0.5 ? 1.0 : 0.3);

  float dist = length(uCamPos - vPos);
  col = mix(col, uSkyColor * 0.8, smoothstep(24.0, 60.0, dist) * 0.45);
  outColor = vec4(col, 1.0);
}`;

export const LINE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
uniform mat4 uVP;
uniform vec3 uCamPos;
out vec3 vColor;
void main() {
  vec3 dir = normalize(uCamPos - aPos);
  vec3 p = aPos + dir * 0.025;
  vColor = aColor;
  gl_Position = uVP * vec4(p, 1.0);
}`;

export const LINE_FS = `#version 300 es
precision highp float;
in vec3 vColor;
uniform float uBlueprint;
uniform vec3 uSubtle;
out vec4 outColor;
void main() {
  vec3 c = mix(uSubtle, vColor, uBlueprint);
  float a = mix(0.30, 0.95, uBlueprint);
  outColor = vec4(c, a);
}`;

export const DUST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aSeed;
uniform mat4 uVP;
uniform vec3 uCamPos;
uniform float uTime;
out float vAlpha;
void main() {
  vec3 p = aSeed;
  p.x += sin(uTime * 0.13 + aSeed.y * 3.1) * 0.9;
  p.y += sin(uTime * 0.09 + aSeed.x * 2.3) * 0.6;
  p.z += cos(uTime * 0.11 + aSeed.x * 1.7) * 0.9;
  vec4 clip = uVP * vec4(p, 1.0);
  gl_Position = clip;
  float d = length(uCamPos - p);
  gl_PointSize = clamp(110.0 / max(d, 0.6), 1.0, 7.0);
  vAlpha = smoothstep(34.0, 5.0, d) * 0.55;
}`;

export const DUST_FS = `#version 300 es
precision highp float;
in float vAlpha;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  outColor = vec4(uColor, a);
}`;

export const BEAM_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aAlpha;
uniform mat4 uVP;
out float vAlpha;
out vec3 vPos;
void main() {
  vAlpha = aAlpha;
  vPos = aPos;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const BEAM_FS = `#version 300 es
precision highp float;
in float vAlpha;
in vec3 vPos;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  float edge = smoothstep(0.0, 1.0, vAlpha);
  outColor = vec4(uColor, vAlpha * edge);
}`;

export const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * vec4(aPos, 1.0);
}`;

export const SHADOW_FS = `#version 300 es
precision highp float;
out vec4 outColor;
void main() {
  outColor = vec4(1.0);
}`;
