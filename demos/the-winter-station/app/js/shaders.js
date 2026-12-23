/** WebGL2 shaders for lit diorama geometry, sky, snow, and aurora. */

export const LIT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec3 aEmi;
layout(location=4) in vec2 aUv;
uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat3 uNrmMat;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vCol;
out vec3 vEmi;
out vec2 vUv;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNrm = normalize(uNrmMat * aNrm);
  vCol = aCol;
  vEmi = aEmi;
  vUv = aUv;
  gl_Position = uMVP * vec4(aPos, 1.0);
}
`;

export const LIT_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNrm;
in vec3 vCol;
in vec3 vEmi;
in vec2 vUv;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform vec3 uFogCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform float uFogNear;
uniform float uFogFar;
uniform float uSpec;
uniform float uUseTex;
uniform float uEmiBoost;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  vec3 albedo = vCol;
  if (uUseTex > 0.5) {
    vec4 tex = texture(uTex, vUv);
    albedo *= tex.rgb;
  }
  float ndl = max(dot(N, L), 0.0);
  float wrap = max(dot(N, L) * 0.5 + 0.5, 0.0);
  float fill = max(dot(N, normalize(uFillDir)), 0.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 42.0) * uSpec;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4) * 0.18;
  vec3 lit = albedo * (uAmbCol + uSunCol * (ndl * 0.78 + wrap * 0.22) + uFillCol * fill);
  lit += vec3(spec) * uSunCol;
  lit += albedo * rim * uFogCol;
  lit += vEmi * uEmiBoost;
  float dist = length(uCamPos - vWorld);
  float fog = clamp((dist - uFogNear) / max(uFogFar - uFogNear, 0.001), 0.0, 1.0);
  fog = fog * fog;
  vec3 color = mix(lit, uFogCol, fog * 0.72);
  fragColor = vec4(color, 1.0);
}
`;

export const SKY_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
out vec3 vDir;
void main() {
  vDir = aPos;
  gl_Position = uMVP * vec4(aPos, 1.0);
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uNight;
uniform float uTime;
uniform float uAurora;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.85));
  float sun = pow(max(dot(d, normalize(uSunDir)), 0.0), 180.0);
  float glow = pow(max(dot(d, normalize(uSunDir)), 0.0), 8.0);
  col += uSunCol * (sun * 1.6 + glow * 0.28);

  if (uNight > 0.02) {
    vec2 sp = d.xz / max(0.18 + d.y, 0.18);
    vec2 cell = floor(sp * 90.0);
    float star = hash(cell);
    float spark = step(0.992, star) * uNight;
    float tw = 0.65 + 0.35 * sin(uTime * 2.4 + star * 40.0);
    col += vec3(0.85, 0.9, 1.0) * spark * tw;
  }

  if (uAurora > 0.01 && d.y > -0.05) {
    float band = sin(d.x * 3.4 + uTime * 0.22) * 0.5 + 0.5;
    float curtain = sin(d.x * 8.0 - uTime * 0.35 + d.z * 1.6) * 0.5 + 0.5;
    float y = smoothstep(-0.02, 0.16, d.y) * (1.0 - smoothstep(0.38, 0.82, d.y));
    float a = y * (0.45 + 0.55 * band) * (0.45 + 0.55 * curtain) * uAurora;
    vec3 aur = mix(vec3(0.10, 1.0, 0.46), vec3(0.25, 0.70, 1.0), curtain);
    col += aur * a * 2.8;
  }

  fragColor = vec4(col, 1.0);
}
`;

export const PARTICLE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec3 aEmi;
layout(location=4) in vec2 aUv;
uniform mat4 uViewProj;
uniform float uPointScale;
out vec3 vCol;
out vec2 vUv;
void main() {
  vCol = aCol;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
  gl_PointSize = uPointScale * (0.55 + aEmi.x);
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec3 vCol;
in vec2 vUv;
uniform float uSoft;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float a = smoothstep(1.0, uSoft, r);
  fragColor = vec4(vCol, a);
}
`;

export const SNOW_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
uniform mat4 uViewProj;
uniform float uScale;
out float vAlpha;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  gl_PointSize = aSize * uScale;
  vAlpha = 0.55 + 0.45 * fract(aPos.x * 13.1 + aPos.z * 7.7);
}
`;

export const SNOW_FS = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float a = smoothstep(1.0, 0.15, r) * vAlpha;
  fragColor = vec4(0.93, 0.96, 1.0, a);
}
`;
