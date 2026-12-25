import {
  mat4Perspective,
  mat4Ortho,
  mat4LookAt,
  mat4Multiply,
  normalize3,
  add3,
  scale3,
  cross3,
  dot3,
  mulberry32,
} from './math.js';

/* --------------------------------------------------------------------------
   GLSL ES 3.00 shaders
   -------------------------------------------------------------------------- */

const PAPER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aPaper;
layout(location = 3) in float aTint;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorldPos;
out vec3 vNormal;
out vec4 vPaper;
out float vTint;
out vec4 vShadowCoord;
void main() {
  vWorldPos = aPosition;
  vNormal = aNormal;
  vPaper = aPaper;
  vTint = aTint;
  vShadowCoord = uLightVP * vec4(aPosition + aNormal * 0.015, 1.0);
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}`;

const PAPER_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorldPos;
in vec3 vNormal;
in vec4 vPaper;
in float vTint;
in vec4 vShadowCoord;
uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform sampler2DShadow uShadowMap;
uniform vec2 uShadowMapSize;
uniform float uShadowBias;
uniform vec3 uFrontColor;
uniform vec3 uBackColor;
uniform vec3 uFoilColor;
uniform vec3 uCreaseColor;
uniform float uFoilStrength;
uniform float uFiberStrength;
uniform float uEdgeGlow;
uniform float uRimStrength;
uniform float uTime;
uniform float uExposure;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 srgbToLinear(vec3 c) {
  return pow(max(c, 0.0), vec3(2.2));
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float shadowPCF(vec4 sc) {
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
    return 1.0;
  }
  float sum = 0.0;
  vec2 texel = 1.0 / uShadowMapSize;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * texel, proj.z - uShadowBias));
    }
  }
  return sum / 9.0;
}
void main() {
  vec3 N = normalize(vNormal);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uLightDir);
  float wrap = max((dot(N, L) + 0.35) / 1.35, 0.0);
  float shadow = shadowPCF(vShadowCoord);
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = mix(srgbToLinear(uAmbientGround), srgbToLinear(uAmbientSky), hemi);
  vec3 frontCol = srgbToLinear(uFrontColor);
  vec3 backCol = srgbToLinear(uBackColor);
  vec3 foilCol = srgbToLinear(uFoilColor);
  vec3 creaseCol = srgbToLinear(uCreaseColor);
  vec3 lightCol = srgbToLinear(uLightColor);
  vec3 base = front ? frontCol : backCol;
  float foil = front ? 0.0 : uFoilStrength;
  vec2 fp = vWorldPos.xz * 18.0 + vec2(vWorldPos.y * 7.0, vWorldPos.y * 3.0);
  float fiber = fbm(fp * vec2(1.0, 8.0));
  float fine = noise(vWorldPos.xz * 160.0 + vec2(vWorldPos.y * 40.0));
  base *= 1.0 + (fiber - 0.5) * 0.10 * uFiberStrength + (fine - 0.5) * 0.08 * uFiberStrength;
  base *= vTint;
  float brush = noise(vec2(vWorldPos.x * 3.0 + vWorldPos.z * 0.7, vWorldPos.y * 90.0));
  vec3 paperCol = mix(base, foilCol, foil);
  paperCol *= 1.0 + (brush - 0.5) * 0.14 * foil;
  vec3 diffuse = paperCol * (ambient * 0.42 + lightCol * wrap * shadow * 1.0);
  diffuse *= mix(0.85, 1.0, shadow);
  float bounce = max(-N.y, 0.0);
  diffuse += paperCol * srgbToLinear(uAmbientSky) * bounce * 0.22;
  float viewFill = max(dot(N, V), 0.0);
  diffuse += paperCol * srgbToLinear(uAmbientSky) * viewFill * 0.1;
  vec3 H = normalize(L + V);
  float specPower = mix(24.0, 120.0, foil);
  float spec = pow(max(dot(N, H), 0.0), specPower) * mix(0.06, 0.9, foil);
  float aniso = pow(max(dot(N, H), 0.0), 8.0) * (0.5 + 0.5 * brush) * foil;
  vec3 specCol = mix(vec3(1.0), foilCol * 1.4 + 0.2, foil);
  diffuse += specCol * (spec + aniso * 0.35) * shadow;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  diffuse += mix(creaseCol, foilCol, foil * 0.7) * fres * (0.12 + 0.24 * foil) * uRimStrength;
  float edgeDist;
  if (vPaper.w < 0.5) {
    edgeDist = min(min(vPaper.x, 1.0 - vPaper.x), min(vPaper.y, 1.0 - vPaper.y));
  } else {
    edgeDist = min(min(vPaper.x, vPaper.y), vPaper.z);
  }
  float edge = 1.0 - smoothstep(0.0, 0.035, edgeDist);
  float bevel = smoothstep(0.0, 0.012, edgeDist) * (1.0 - smoothstep(0.012, 0.05, edgeDist));
  vec3 edgeCol = mix(creaseCol, foilCol, foil * 0.7);
  diffuse += edgeCol * edge * uEdgeGlow * 0.5 * (0.35 + 0.65 * shadow);
  diffuse *= 1.0 - edge * 0.08;
  diffuse += edgeCol * bevel * 0.15 * uEdgeGlow;
  float dist = length(uCameraPos - vWorldPos);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  vec3 col = mix(diffuse, srgbToLinear(uFogColor), clamp(fog, 0.0, 1.0));
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`;

const ROOM_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aMaterial;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vMaterial;
out vec4 vShadowCoord;
void main() {
  vWorldPos = aPosition;
  vNormal = aNormal;
  vUv = aUv;
  vMaterial = aMaterial;
  vShadowCoord = uLightVP * vec4(aPosition + aNormal * 0.02, 1.0);
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}`;

const ROOM_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vMaterial;
in vec4 vShadowCoord;
uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform sampler2DShadow uShadowMap;
uniform vec2 uShadowMapSize;
uniform float uShadowBias;
uniform vec3 uFloorColor;
uniform vec3 uWallColor;
uniform vec3 uCeilingColor;
uniform vec3 uStoneColor;
uniform vec3 uWindowColor;
uniform float uExposure;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 srgbToLinear(vec3 c) {
  return pow(max(c, 0.0), vec3(2.2));
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float shadowPCF(vec4 sc) {
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
    return 1.0;
  }
  float sum = 0.0;
  vec2 texel = 1.0 / uShadowMapSize;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * texel, proj.z - uShadowBias));
    }
  }
  return sum / 9.0;
}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uLightDir);
  float shadow = shadowPCF(vShadowCoord);
  vec3 base;
  float emissive = 0.0;
  if (vMaterial < 0.5) {
    float n = fbm(vWorldPos.xz * 0.35);
    float veins = fbm(vWorldPos.xz * vec2(0.8, 2.5) + n * 2.0);
    base = mix(srgbToLinear(uFloorColor) * 0.82, srgbToLinear(uFloorColor) * 1.08, veins);
    base *= 0.96 + 0.04 * noise(vWorldPos.xz * 40.0);
    float r = length(vWorldPos.xz);
    float ring = smoothstep(3.35, 3.45, r) * (1.0 - smoothstep(3.55, 3.65, r));
    ring += smoothstep(7.8, 7.9, r) * (1.0 - smoothstep(8.0, 8.1, r));
    base = mix(base, srgbToLinear(uStoneColor) * 0.75, clamp(ring, 0.0, 1.0) * 0.35);
    float glow = exp(-length(vWorldPos.xz - vec2(-8.0, 0.0)) * 0.16);
    base += srgbToLinear(uWindowColor) * glow * 0.04;
  } else if (vMaterial < 1.5) {
    float n = fbm(vWorldPos.xy * 0.5 + vWorldPos.z * 0.2);
    base = srgbToLinear(uWallColor) * (0.92 + 0.08 * n);
    base *= mix(0.72, 1.0, clamp(vWorldPos.y / 22.0, 0.0, 1.0));
  } else if (vMaterial < 2.5) {
    base = srgbToLinear(uCeilingColor) * (0.9 + 0.1 * noise(vWorldPos.xz * 0.5));
  } else if (vMaterial < 3.5) {
    float n = fbm(vWorldPos.xz * 1.5 + vWorldPos.y * 0.7);
    base = mix(srgbToLinear(uStoneColor) * 0.78, srgbToLinear(uStoneColor) * 1.1, n);
  } else if (vMaterial < 4.5) {
    vec2 g = abs(fract(vUv * vec2(3.0, 4.0)) - 0.5);
    float frame = smoothstep(0.46, 0.5, max(g.x, g.y));
    base = mix(srgbToLinear(uWindowColor) * 1.1, srgbToLinear(uStoneColor) * 0.45, frame);
    base *= 0.8 + 0.4 * vUv.y;
    emissive = 1.0;
  } else if (vMaterial < 5.5) {
    vec2 g = abs(fract(vUv * vec2(4.0, 6.0)) - 0.5);
    float frame = smoothstep(0.46, 0.5, max(g.x, g.y));
    base = mix(srgbToLinear(uWindowColor) * 0.8, srgbToLinear(uStoneColor) * 0.35, frame);
    base *= 0.7 + 0.3 * vUv.y;
    emissive = 0.62;
  } else {
    base = srgbToLinear(uStoneColor);
  }
  vec3 col;
  if (emissive > 0.01) {
    col = base * emissive;
  } else {
    float ndl = max(dot(N, L), 0.0);
    float hemi = 0.5 + 0.5 * N.y;
    vec3 ambient = mix(srgbToLinear(uAmbientGround), srgbToLinear(uAmbientSky), hemi);
    vec3 lightCol = srgbToLinear(uLightColor);
    col = base * (ambient * 0.5 + lightCol * ndl * shadow * 0.95);
    col *= mix(0.86, 1.0, shadow);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.08;
    col += lightCol * spec * shadow;
  }
  float dist = length(uCameraPos - vWorldPos);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, srgbToLinear(uFogColor), clamp(fog, 0.0, 1.0));
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`;

const LINE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aOther;
layout(location = 2) in float aSide;
layout(location = 3) in float aSign;
layout(location = 4) in float aType;
layout(location = 5) in float aAlpha;
uniform mat4 uViewProj;
uniform vec2 uResolution;
uniform float uLineWidth;
uniform float uDepthBias;
out float vSide;
out float vType;
out float vAlpha;
void main() {
  vec4 posClip = uViewProj * vec4(aPos, 1.0);
  vec4 otherClip = uViewProj * vec4(aOther, 1.0);
  if (posClip.w <= 0.0 || otherClip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vSide = 0.0;
    vType = aType;
    vAlpha = 0.0;
    return;
  }
  vec2 posNdc = posClip.xy / posClip.w;
  vec2 otherNdc = otherClip.xy / otherClip.w;
  vec2 dirPx = (otherNdc - posNdc) * uResolution * aSign;
  float len = length(dirPx);
  if (len < 1e-5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vSide = 0.0;
    vType = aType;
    vAlpha = 0.0;
    return;
  }
  vec2 dir = dirPx / len;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 offsetPx = perp * aSide * uLineWidth;
  vec2 offsetNdc = offsetPx / uResolution * 2.0;
  gl_Position = posClip;
  gl_Position.xy += offsetNdc * gl_Position.w;
  gl_Position.z -= uDepthBias * gl_Position.w;
  vSide = aSide;
  vType = aType;
  vAlpha = aAlpha;
}`;

const LINE_FS = `#version 300 es
precision highp float;
in float vSide;
in float vType;
in float vAlpha;
uniform vec3 uMountainColor;
uniform vec3 uValleyColor;
uniform vec3 uEdgeColor;
uniform float uBlueprint;
uniform float uLineAlpha;
out vec4 outColor;
void main() {
  float edge = 1.0 - smoothstep(0.55, 1.0, abs(vSide));
  vec3 col = uEdgeColor;
  float alpha = uLineAlpha * vAlpha * edge;
  if (vType < 0.5) {
    col = mix(uEdgeColor, uMountainColor, uBlueprint);
    alpha *= mix(0.45, 1.0, uBlueprint);
  } else if (vType < 1.5) {
    col = mix(uEdgeColor, uValleyColor, uBlueprint);
    alpha *= mix(0.45, 1.0, uBlueprint);
  } else if (vType < 2.5) {
    col = uEdgeColor;
    alpha *= 1.0;
  } else {
    col = uEdgeColor;
    alpha *= 0.8;
  }
  if (alpha < 0.003) discard;
  outColor = vec4(col, alpha);
}`;

const DUST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aSeed;
layout(location = 1) in float aPhase;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uPixelRatio;
out float vAlpha;
void main() {
  vec3 p = aSeed;
  p.x += sin(uTime * 0.11 + aPhase * 6.283) * 0.7;
  p.y += sin(uTime * 0.07 + aPhase * 12.0) * 0.5;
  p.z += cos(uTime * 0.09 + aPhase * 9.0) * 0.6;
  vec4 clip = uViewProj * vec4(p, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(uPixelRatio * (2.0 + 3.0 * aPhase) * (8.0 / max(1.0, clip.w)), 1.0, 8.0);
  vAlpha = 0.25 + 0.5 * aPhase;
}`;

const DUST_FS = `#version 300 es
precision highp float;
in float vAlpha;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.0, d) * vAlpha;
  if (a < 0.003) discard;
  outColor = vec4(uColor, a);
}`;

const BEAM_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUv;
layout(location = 2) in float aSeed;
uniform mat4 uViewProj;
out vec2 vUv;
out float vSeed;
void main() {
  vUv = aUv;
  vSeed = aSeed;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}`;

const BEAM_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vSeed;
uniform float uTime;
uniform vec3 uColor;
uniform float uIntensity;
out vec4 outColor;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
  float fade = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  float n = noise(vec2(vUv.x * 4.0 + uTime * 0.05, vUv.y * 3.0 - uTime * 0.03) + vSeed);
  float a = edge * fade * (0.35 + 0.65 * n) * uIntensity;
  if (a < 0.002) discard;
  outColor = vec4(uColor * a, a);
}`;

const POST_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uResolution;
uniform float uTime;
out vec4 outColor;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = uv * 2.0 - 1.0;
  float vig = smoothstep(0.35, 1.35, length(p));
  float grain = hash21(uv * uResolution + fract(uTime) * 100.0) - 0.5;
  float a = vig * 0.38 + grain * 0.02;
  outColor = vec4(vec3(0.015, 0.012, 0.008), clamp(a, 0.0, 1.0));
}`;

const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * vec4(aPosition, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}`;

/* --------------------------------------------------------------------------
   Small GL helpers
   -------------------------------------------------------------------------- */

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`${label} shader compilation failed:\n${log}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource, `${label} vertex`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label} fragment`);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`${label} program link failed:\n${log}`);
  }
  return program;
}

function uniformMap(gl, program, names) {
  const map = {};
  for (const name of names) map[name] = gl.getUniformLocation(program, name);
  return map;
}

const set1f = (gl, loc, v) => { if (loc !== null) gl.uniform1f(loc, v); };
const set2f = (gl, loc, a, b) => { if (loc !== null) gl.uniform2f(loc, a, b); };
const set3fv = (gl, loc, v) => { if (loc !== null) gl.uniform3fv(loc, v); };
const set1i = (gl, loc, v) => { if (loc !== null) gl.uniform1i(loc, v); };
const setMat4 = (gl, loc, m) => { if (loc !== null) gl.uniformMatrix4fv(loc, false, m); };

/* --------------------------------------------------------------------------
   Static room and beam geometry
   -------------------------------------------------------------------------- */

function buildRoomGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const materials = [];
  const shadowPositions = [];

  function pushVertex(p, n, uv, m) {
    positions.push(p[0], p[1], p[2]);
    normals.push(n[0], n[1], n[2]);
    uvs.push(uv[0], uv[1]);
    materials.push(m);
  }

  function addQuad(p0, p1, p2, p3, n, uvScale, m, castShadow = false) {
    const pts = [p0, p1, p2, p3];
    const uvs4 = [
      [0, 0],
      [uvScale[0], 0],
      [uvScale[0], uvScale[1]],
      [0, uvScale[1]],
    ];
    const tris = [[0, 1, 2], [0, 2, 3]];
    for (const tri of tris) {
      for (const k of tri) pushVertex(pts[k], n, uvs4[k], m);
    }
    if (castShadow) {
      for (const tri of tris) {
        for (const k of tri) shadowPositions.push(pts[k][0], pts[k][1], pts[k][2]);
      }
    }
  }

  function addBox(cx, cy, cz, sx, sy, sz, m, castShadow = true) {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [1, 1], m, castShadow);
    addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [1, 1], m, castShadow);
    addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [1, 1], m, castShadow);
    addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [1, 1], m, castShadow);
    addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [1, 1], m, castShadow);
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [1, 1], m, castShadow);
  }

  // Floor and enclosing gallery shell.
  addQuad([-25, 0, -25], [25, 0, -25], [25, 0, 25], [-25, 0, 25], [0, 1, 0], [12, 12], 0, false);
  addQuad([-22, 0, -22], [22, 0, -22], [22, 22, -22], [-22, 22, -22], [0, 0, 1], [8, 6], 1, false);
  addQuad([22, 0, 22], [-22, 0, 22], [-22, 22, 22], [22, 22, 22], [0, 0, -1], [8, 6], 1, false);
  addQuad([-22, 0, 22], [-22, 0, -22], [-22, 22, -22], [-22, 22, 22], [1, 0, 0], [8, 6], 1, false);
  addQuad([22, 0, -22], [22, 0, 22], [22, 22, 22], [22, 22, -22], [-1, 0, 0], [8, 6], 1, false);
  addQuad([-22, 22, -22], [22, 22, -22], [22, 22, 22], [-22, 22, 22], [0, -1, 0], [8, 8], 2, false);

  // Tall window on the left wall, with stone mullions.
  addQuad([-21.9, 2, 4], [-21.9, 2, -8], [-21.9, 14, -8], [-21.9, 14, 4], [1, 0, 0], [1, 2], 4, false);
  addBox(-21.8, 8, -8, 0.12, 12, 0.12, 3, true);
  addBox(-21.8, 8, 4, 0.12, 12, 0.12, 3, true);
  addBox(-21.8, 8, -2, 0.12, 12, 0.12, 3, true);
  addBox(-21.8, 2, -2, 0.12, 0.12, 12, 3, true);
  addBox(-21.8, 6, -2, 0.12, 0.12, 12, 3, true);
  addBox(-21.8, 10, -2, 0.12, 0.12, 12, 3, true);
  addBox(-21.8, 14, -2, 0.12, 0.12, 12, 3, true);

  // A warm shoji screen gives the back wall depth and a Japanese focal plane.
  addQuad([-5, 1, -21.8], [5, 1, -21.8], [5, 10, -21.8], [-5, 10, -21.8], [0, 0, 1], [1.5, 2.5], 5, false);
  addBox(-5, 5.5, -21.7, 0.14, 9, 0.14, 3, true);
  addBox(5, 5.5, -21.7, 0.14, 9, 0.14, 3, true);
  addBox(-2.5, 5.5, -21.7, 0.1, 9, 0.1, 3, true);
  addBox(0, 5.5, -21.7, 0.1, 9, 0.1, 3, true);
  addBox(2.5, 5.5, -21.7, 0.1, 9, 0.1, 3, true);
  addBox(0, 1, -21.7, 10, 0.14, 0.14, 3, true);
  addBox(0, 3.25, -21.7, 10, 0.1, 0.1, 3, true);
  addBox(0, 5.5, -21.7, 10, 0.1, 0.1, 3, true);
  addBox(0, 7.75, -21.7, 10, 0.1, 0.1, 3, true);
  addBox(0, 10, -21.7, 10, 0.14, 0.14, 3, true);

  // Columns, ceiling beams and a low travertine bench.
  addBox(-10, 10, -8, 0.6, 20, 0.6, 3, true);
  addBox(10, 10, -8, 0.6, 20, 0.6, 3, true);
  addBox(-10, 10, 6, 0.6, 20, 0.6, 3, true);
  addBox(10, 10, 6, 0.6, 20, 0.6, 3, true);
  addBox(0, 21.5, -8, 30, 0.35, 0.5, 3, true);
  addBox(0, 21.5, 0, 30, 0.35, 0.5, 3, true);
  addBox(0, 21.5, 8, 30, 0.35, 0.5, 3, true);
  addBox(0, 0.35, -14, 8, 0.7, 1.5, 3, true);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    materials: new Float32Array(materials),
    count: positions.length / 3,
    shadowPositions: new Float32Array(shadowPositions),
    shadowCount: shadowPositions.length / 3,
  };
}

function buildBeamGeometry(lightDir) {
  const rayDir = scale3(normalize3(lightDir), -1);
  let side1 = normalize3(cross3(rayDir, [0, 1, 0]));
  if (Math.hypot(side1[0], side1[1], side1[2]) < 0.1) side1 = [1, 0, 0];
  const side2 = normalize3(cross3(rayDir, side1));
  const positions = [];
  const uvs = [];
  const seeds = [];

  function addBeamQuad(start, end, side, width, seed) {
    const s = scale3(side, width * 0.5);
    const p0 = add3(start, scale3(s, -1));
    const p1 = add3(start, s);
    const p2 = add3(end, s);
    const p3 = add3(end, scale3(s, -1));
    const pts = [p0, p1, p2, p3];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const tri of [[0, 1, 2], [0, 2, 3]]) {
      for (const k of tri) {
        positions.push(pts[k][0], pts[k][1], pts[k][2]);
        uvs.push(uv[k][0], uv[k][1]);
        seeds.push(seed);
      }
    }
  }

  for (let i = 0; i < 4; i++) {
    const start = [-21.7, 2.6 + i * 2.0, -7 + i * 2.8];
    const end = add3(start, scale3(rayDir, 30));
    const width = 1.0 + i * 0.35;
    addBeamQuad(start, end, side1, width, i * 1.7);
    addBeamQuad(start, end, side2, width * 0.8, i * 1.7 + 0.9);
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    seeds: new Float32Array(seeds),
    count: positions.length / 3,
  };
}

/* --------------------------------------------------------------------------
   Renderer
   -------------------------------------------------------------------------- */

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const attrs = {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    };
    let gl = canvas.getContext('webgl2', attrs);
    if (!gl) gl = canvas.getContext('webgl2', { ...attrs, antialias: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 1;
    this.height = 1;
    this.shadowSize = 2048;
    this.lightDir = normalize3([-0.55, 0.8, 0.25]);
    this.beamLightDir = [0, 0, 0];
    this.lightVP = null;

    this.initPrograms();
    this.initPaperMesh();
    this.initLineMesh();
    this.initRoom();
    this.initDust();
    this.initBeams(this.lightDir);
    this.initPost();
    this.initShadow();
    this.resize();
  }

  initPrograms() {
    const gl = this.gl;
    this.paperProgram = createProgram(gl, PAPER_VS, PAPER_FS, 'paper');
    this.roomProgram = createProgram(gl, ROOM_VS, ROOM_FS, 'room');
    this.lineProgram = createProgram(gl, LINE_VS, LINE_FS, 'line');
    this.dustProgram = createProgram(gl, DUST_VS, DUST_FS, 'dust');
    this.beamProgram = createProgram(gl, BEAM_VS, BEAM_FS, 'beam');
    this.postProgram = createProgram(gl, POST_VS, POST_FS, 'post');
    this.shadowProgram = createProgram(gl, SHADOW_VS, SHADOW_FS, 'shadow');

    this.paperU = uniformMap(gl, this.paperProgram, [
      'uViewProj', 'uLightVP', 'uCameraPos', 'uLightDir', 'uLightColor',
      'uAmbientSky', 'uAmbientGround', 'uFogColor', 'uFogDensity',
      'uShadowMap', 'uShadowMapSize', 'uShadowBias', 'uFrontColor',
      'uBackColor', 'uFoilColor', 'uCreaseColor', 'uFoilStrength',
      'uFiberStrength', 'uEdgeGlow', 'uRimStrength', 'uTime', 'uExposure',
    ]);
    this.roomU = uniformMap(gl, this.roomProgram, [
      'uViewProj', 'uLightVP', 'uCameraPos', 'uLightDir', 'uLightColor',
      'uAmbientSky', 'uAmbientGround', 'uFogColor', 'uFogDensity',
      'uShadowMap', 'uShadowMapSize', 'uShadowBias', 'uFloorColor',
      'uWallColor', 'uCeilingColor', 'uStoneColor', 'uWindowColor', 'uExposure',
    ]);
    this.lineU = uniformMap(gl, this.lineProgram, [
      'uViewProj', 'uResolution', 'uLineWidth', 'uDepthBias',
      'uMountainColor', 'uValleyColor', 'uEdgeColor', 'uBlueprint', 'uLineAlpha',
    ]);
    this.dustU = uniformMap(gl, this.dustProgram, [
      'uViewProj', 'uTime', 'uPixelRatio', 'uColor',
    ]);
    this.beamU = uniformMap(gl, this.beamProgram, [
      'uViewProj', 'uTime', 'uColor', 'uIntensity',
    ]);
    this.postU = uniformMap(gl, this.postProgram, ['uResolution', 'uTime']);
    this.shadowU = uniformMap(gl, this.shadowProgram, ['uLightVP']);
  }

  initPaperMesh() {
    const gl = this.gl;
    this.paperVAO = gl.createVertexArray();
    gl.bindVertexArray(this.paperVAO);
    this.paperCapacity = 0;
    this.paperBuffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      paper: gl.createBuffer(),
      tint: gl.createBuffer(),
    };
    this.paperCount = 0;
    gl.bindVertexArray(null);
  }

  setupPaperAttribs() {
    const gl = this.gl;
    gl.bindVertexArray(this.paperVAO);
    const defs = [
      ['position', 0, 3],
      ['normal', 1, 3],
      ['paper', 2, 4],
      ['tint', 3, 1],
    ];
    for (const [name, loc, size] of defs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers[name]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
  }

  ensurePaperCapacity(count) {
    if (count <= this.paperCapacity) return;
    const gl = this.gl;
    let next = Math.max(60000, this.paperCapacity * 2);
    while (next < count) next *= 2;
    const sizes = { position: 3, normal: 3, paper: 4, tint: 1 };
    for (const [name, size] of Object.entries(sizes)) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, next * size * 4, gl.DYNAMIC_DRAW);
    }
    this.paperCapacity = next;
    this.setupPaperAttribs();
  }

  uploadPaper(mesh) {
    const gl = this.gl;
    const count = mesh.count;
    this.paperCount = count;
    if (count === 0) return;
    this.ensurePaperCapacity(count);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers.position);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.positions.subarray(0, count * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers.normal);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.normals.subarray(0, count * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers.paper);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.papers.subarray(0, count * 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperBuffers.tint);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.tints.subarray(0, count));
  }

  initLineMesh() {
    const gl = this.gl;
    this.lineVAO = gl.createVertexArray();
    gl.bindVertexArray(this.lineVAO);
    this.lineCapacity = 0;
    this.lineBuffer = gl.createBuffer();
    this.lineCount = 0;
    gl.bindVertexArray(null);
  }

  setupLineAttribs() {
    const gl = this.gl;
    gl.bindVertexArray(this.lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    const stride = 10 * 4;
    const defs = [
      [0, 3, 0],
      [1, 3, 3 * 4],
      [2, 1, 6 * 4],
      [3, 1, 7 * 4],
      [4, 1, 8 * 4],
      [5, 1, 9 * 4],
    ];
    for (const [loc, size, offset] of defs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    }
    gl.bindVertexArray(null);
  }

  ensureLineCapacity(count) {
    if (count <= this.lineCapacity) return;
    const gl = this.gl;
    let next = Math.max(60000, this.lineCapacity * 2);
    while (next < count) next *= 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, next * 10 * 4, gl.DYNAMIC_DRAW);
    this.lineCapacity = next;
    this.setupLineAttribs();
  }

  uploadLines(lines) {
    const gl = this.gl;
    const count = lines.count;
    this.lineCount = count;
    if (count === 0) return;
    this.ensureLineCapacity(count);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lines.data.subarray(0, count * 10));
  }

  initRoom() {
    const gl = this.gl;
    const room = buildRoomGeometry();
    this.roomCount = room.count;
    this.roomVAO = gl.createVertexArray();
    gl.bindVertexArray(this.roomVAO);
    const defs = [
      ['position', room.positions, 0, 3],
      ['normal', room.normals, 1, 3],
      ['uv', room.uvs, 2, 2],
      ['material', room.materials, 3, 1],
    ];
    for (const [, data, loc, size] of defs) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);

    this.shadowVAO = gl.createVertexArray();
    gl.bindVertexArray(this.shadowVAO);
    const shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, room.shadowPositions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.shadowCount = room.shadowCount;
  }

  initDust() {
    const gl = this.gl;
    const rng = mulberry32(0x51f0a3);
    const count = 650;
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      data[i * 4] = -20 + rng() * 28;
      data[i * 4 + 1] = 0.4 + rng() * 11.5;
      data[i * 4 + 2] = -11 + rng() * 22;
      data[i * 4 + 3] = rng();
    }
    this.dustCount = count;
    this.dustVAO = gl.createVertexArray();
    gl.bindVertexArray(this.dustVAO);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
  }

  initBeams(lightDir) {
    const gl = this.gl;
    const beams = buildBeamGeometry(lightDir);
    this.beamCount = beams.count;
    this.beamVAO = gl.createVertexArray();
    gl.bindVertexArray(this.beamVAO);
    this.beamBuffers = {
      position: gl.createBuffer(),
      uv: gl.createBuffer(),
      seed: gl.createBuffer(),
    };
    const defs = [
      ['position', beams.positions, 0, 3],
      ['uv', beams.uvs, 1, 2],
      ['seed', beams.seeds, 2, 1],
    ];
    for (const [name, data, loc, size] of defs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.beamBuffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    this.beamLightDir = normalize3(lightDir);
  }

  updateBeams(lightDir) {
    const gl = this.gl;
    const beams = buildBeamGeometry(lightDir);
    this.beamCount = beams.count;
    gl.bindVertexArray(this.beamVAO);
    const defs = [
      ['position', beams.positions, 0, 3],
      ['uv', beams.uvs, 1, 2],
      ['seed', beams.seeds, 2, 1],
    ];
    for (const [name, data, loc, size] of defs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.beamBuffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    this.beamLightDir = normalize3(lightDir);
  }

  initPost() {
    const gl = this.gl;
    this.postVAO = gl.createVertexArray();
    gl.bindVertexArray(this.postVAO);
    gl.bindVertexArray(null);
  }

  initShadow() {
    const gl = this.gl;
    const size = this.shadowSize;
    this.shadowTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      size,
      size,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    this.shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Shadow framebuffer incomplete: 0x${status.toString(16)}`);
    }
  }

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    const w = Math.max(1, Math.floor((this.canvas.clientWidth || window.innerWidth) * dpr));
    const h = Math.max(1, Math.floor((this.canvas.clientHeight || window.innerHeight) * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
    gl.viewport(0, 0, w, h);
  }

  updateLight(lightDir) {
    const dir = normalize3(lightDir);
    const center = [0, 2.5, 0];
    const eye = add3(center, scale3(dir, 30));
    const view = mat4LookAt(eye, center, [0, 1, 0]);
    const proj = mat4Ortho(-13, 13, -13, 13, 0.1, 70);
    this.lightVP = mat4Multiply(proj, view);
    this.lightDir = dir;
    if (dot3(dir, this.beamLightDir) < 0.9995) this.updateBeams(dir);
  }

  render(scene) {
    const gl = this.gl;
    const palette = scene.palette;
    this.updateLight(palette.lightDir);
    this.uploadPaper(scene.mesh);
    this.uploadLines(scene.lines);

    // Shadow pass.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.shadowProgram);
    setMat4(gl, this.shadowU.uLightVP, this.lightVP);
    if (this.paperCount > 0) {
      gl.bindVertexArray(this.paperVAO);
      gl.drawArrays(gl.TRIANGLES, 0, this.paperCount);
    }
    if (this.shadowCount > 0) {
      gl.bindVertexArray(this.shadowVAO);
      gl.drawArrays(gl.TRIANGLES, 0, this.shadowCount);
    }

    // Main pass.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    const fog = palette.gallery.fog;
    gl.clearColor(fog[0] * 0.92, fog[1] * 0.92, fog[2] * 0.92, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);

    this.drawRoom(scene);
    this.drawPaper(scene);
    this.drawLines(scene);
    this.drawDust(scene);
    this.drawBeams(scene);
    this.drawPost(scene);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  drawRoom(scene) {
    const gl = this.gl;
    const p = scene.palette;
    gl.useProgram(this.roomProgram);
    setMat4(gl, this.roomU.uViewProj, scene.viewProj);
    setMat4(gl, this.roomU.uLightVP, this.lightVP);
    set3fv(gl, this.roomU.uCameraPos, scene.cameraPos);
    set3fv(gl, this.roomU.uLightDir, this.lightDir);
    set3fv(gl, this.roomU.uLightColor, scale3(p.gallery.sun, p.lightIntensity));
    set3fv(gl, this.roomU.uAmbientSky, p.gallery.ambientSky);
    set3fv(gl, this.roomU.uAmbientGround, p.gallery.ambientGround);
    set3fv(gl, this.roomU.uFogColor, p.gallery.fog);
    set1f(gl, this.roomU.uFogDensity, 0.022);
    set1i(gl, this.roomU.uShadowMap, 0);
    set2f(gl, this.roomU.uShadowMapSize, this.shadowSize, this.shadowSize);
    set1f(gl, this.roomU.uShadowBias, 0.0018);
    set3fv(gl, this.roomU.uFloorColor, p.gallery.floor);
    set3fv(gl, this.roomU.uWallColor, p.gallery.wall);
    set3fv(gl, this.roomU.uCeilingColor, p.gallery.ceiling);
    set3fv(gl, this.roomU.uStoneColor, p.gallery.stone);
    set3fv(gl, this.roomU.uWindowColor, p.gallery.window);
    set1f(gl, this.roomU.uExposure, p.exposure);
    gl.bindVertexArray(this.roomVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.roomCount);
  }

  drawPaper(scene) {
    const gl = this.gl;
    const p = scene.palette;
    if (this.paperCount === 0) return;
    gl.useProgram(this.paperProgram);
    setMat4(gl, this.paperU.uViewProj, scene.viewProj);
    setMat4(gl, this.paperU.uLightVP, this.lightVP);
    set3fv(gl, this.paperU.uCameraPos, scene.cameraPos);
    set3fv(gl, this.paperU.uLightDir, this.lightDir);
    set3fv(gl, this.paperU.uLightColor, scale3(p.gallery.sun, p.lightIntensity));
    set3fv(gl, this.paperU.uAmbientSky, p.gallery.ambientSky);
    set3fv(gl, this.paperU.uAmbientGround, p.gallery.ambientGround);
    set3fv(gl, this.paperU.uFogColor, p.gallery.fog);
    set1f(gl, this.paperU.uFogDensity, 0.022);
    set1i(gl, this.paperU.uShadowMap, 0);
    set2f(gl, this.paperU.uShadowMapSize, this.shadowSize, this.shadowSize);
    set1f(gl, this.paperU.uShadowBias, 0.0018);
    set3fv(gl, this.paperU.uFrontColor, p.paper.front);
    set3fv(gl, this.paperU.uBackColor, p.paper.back);
    set3fv(gl, this.paperU.uFoilColor, p.paper.foil);
    set3fv(gl, this.paperU.uCreaseColor, p.paper.crease);
    set1f(gl, this.paperU.uFoilStrength, p.paper.foilStrength);
    set1f(gl, this.paperU.uFiberStrength, p.paper.fiberStrength);
    set1f(gl, this.paperU.uEdgeGlow, p.paper.edgeGlow);
    set1f(gl, this.paperU.uRimStrength, p.paper.rimStrength ?? 1.0);
    set1f(gl, this.paperU.uTime, scene.time);
    set1f(gl, this.paperU.uExposure, p.exposure);
    gl.bindVertexArray(this.paperVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.paperCount);
  }

  drawLines(scene) {
    const gl = this.gl;
    const p = scene.palette;
    if (this.lineCount === 0) return;
    gl.useProgram(this.lineProgram);
    setMat4(gl, this.lineU.uViewProj, scene.viewProj);
    set2f(gl, this.lineU.uResolution, this.width, this.height);
    set1f(gl, this.lineU.uLineWidth, (scene.blueprint ? 2.0 : 1.15) * this.dpr);
    set1f(gl, this.lineU.uDepthBias, 0.0006);
    set3fv(gl, this.lineU.uMountainColor, p.lines.mountain);
    set3fv(gl, this.lineU.uValleyColor, p.lines.valley);
    set3fv(gl, this.lineU.uEdgeColor, p.lines.edge);
    set1f(gl, this.lineU.uBlueprint, scene.blueprint ? 1 : 0);
    set1f(gl, this.lineU.uLineAlpha, scene.blueprint ? 1.0 : scene.lineAlpha ?? 0.35);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(this.lineVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.lineCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawDust(scene) {
    const gl = this.gl;
    const p = scene.palette;
    gl.useProgram(this.dustProgram);
    setMat4(gl, this.dustU.uViewProj, scene.viewProj);
    set1f(gl, this.dustU.uTime, scene.time);
    set1f(gl, this.dustU.uPixelRatio, this.dpr);
    set3fv(gl, this.dustU.uColor, p.gallery.sun);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(this.dustVAO);
    gl.drawArrays(gl.POINTS, 0, this.dustCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawBeams(scene) {
    const gl = this.gl;
    const p = scene.palette;
    gl.useProgram(this.beamProgram);
    setMat4(gl, this.beamU.uViewProj, scene.viewProj);
    set1f(gl, this.beamU.uTime, scene.time);
    set3fv(gl, this.beamU.uColor, p.gallery.sun);
    set1f(gl, this.beamU.uIntensity, 0.16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(this.beamVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.beamCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawPost(scene) {
    const gl = this.gl;
    gl.useProgram(this.postProgram);
    set2f(gl, this.postU.uResolution, this.width, this.height);
    set1f(gl, this.postU.uTime, scene.time);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.postVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }
}
