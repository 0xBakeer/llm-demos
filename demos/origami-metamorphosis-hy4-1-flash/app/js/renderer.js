import { mulberry32, mat4LookAt, mat4Perspective, mat4Mul } from './math.js';

// Orthographic matrix helper (column-major)
function ortho(left, right, bottom, top, near, far, out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 2 / (right - left);
  out[5] = 2 / (top - bottom);
  out[10] = -2 / (far - near);
  out[12] = -(right + left) / (right - left);
  out[13] = -(top + bottom) / (top - bottom);
  out[14] = -(far + near) / (far - near);
  out[15] = 1;
  return out;
}

export const THEMES = [
  {
    name: 'Kintsugi Ivory & Gold',
    front: [0.98, 0.96, 0.91], back: [0.96, 0.68, 0.24], back2: [0.84, 0.55, 0.18],
    sun: [1.0, 0.94, 0.82], sky: [0.78, 0.73, 0.65], ground: [0.46, 0.39, 0.31],
    floor: [0.90, 0.86, 0.78], wall: [0.93, 0.90, 0.84],
    foil: 1.0, shadow: 0.44, clear: [0.90, 0.87, 0.81],
    beam: [1.0, 0.88, 0.62], beamAlpha: 0.052,
  },
  {
    name: 'Vermilion & Indigo Washi',
    front: [0.97, 0.96, 0.92], back: [0.78, 0.19, 0.14], back2: [0.14, 0.24, 0.45],
    sun: [1.0, 0.96, 0.88], sky: [0.78, 0.80, 0.82], ground: [0.46, 0.45, 0.43],
    floor: [0.91, 0.90, 0.87], wall: [0.95, 0.95, 0.93],
    foil: 0.30, shadow: 0.52, clear: [0.92, 0.92, 0.90],
    beam: [1.0, 0.95, 0.80], beamAlpha: 0.040,
  },
  {
    name: 'Obsidian & Silver Foil',
    front: [0.16, 0.18, 0.22], back: [0.84, 0.90, 0.96], back2: [0.52, 0.84, 0.96],
    sun: [0.84, 0.91, 1.0], sky: [0.24, 0.31, 0.42], ground: [0.07, 0.09, 0.13],
    floor: [0.14, 0.16, 0.20], wall: [0.11, 0.14, 0.19],
    foil: 1.0, shadow: 0.68, clear: [0.07, 0.09, 0.13],
    beam: [0.62, 0.80, 1.0], beamAlpha: 0.048,
  },
];

const PAPER_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aBary;
layout(location = 3) in float aTone;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vBary;
out float vTone;
out vec4 vLightPos;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vBary = aBary;
  vTone = aTone;
  vLightPos = uLightVP * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const PAPER_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vBary;
in float vTone;
in vec4 vLightPos;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uFront;
uniform vec3 uBack;
uniform vec3 uBack2;
uniform float uFoil;
uniform float uShadowStrength;
uniform float uTime;
uniform sampler2DShadow uShadow;
out vec4 frag;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fiber(vec2 p) {
  float aa = 1.0 / (1.0 + (abs(dFdx(p.x)) + abs(dFdy(p.y))) * 55.0);
  float f = 0.0;
  f += 0.56 * vnoise(p * vec2(26.0, 6.0));
  f += 0.30 * vnoise(p * vec2(62.0, 15.0) + 7.3) * aa;
  f += 0.14 * vnoise(p * vec2(130.0, 31.0) + 19.1) * aa;
  return f;
}
float shadowPCF(vec4 lp, float ndl) {
  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float bias = mix(0.0026, 0.0009, clamp(ndl, 0.0, 1.0));
  float s = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * texel * 1.35, p.z - bias));
    }
  }
  return s / 9.0;
}

void main() {
  vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0);
  float wrap = max(dot(N, L) * 0.5 + 0.5, 0.0);
  float ndv = max(dot(N, V), 0.001);

  float edge = min(min(vBary.x, vBary.y), vBary.z);
  float bevel = 1.0 - smoothstep(0.0, 0.028, edge);
  float seam = 1.0 - smoothstep(0.0, 0.008, edge);

  vec2 uv = vWorld.xz * 0.7 + vWorld.y * 0.17;
  float fib = fiber(uv);
  float grain = vnoise(uv * 14.0 + vec2(3.1, 8.7));

  // Front: matte fibrous Washi / ivory with a soft translucent paper glow
  float hemi = dot(N, vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5;
  vec3 ambient = mix(uGround, uSky, hemi);
  float s = shadowPCF(vLightPos, ndl);
  float lit = mix(1.0 - uShadowStrength, 1.0, s);
  float diffuse = 0.12 * wrap + 0.88 * ndl;
  vec3 frontCol = uFront * (0.84 + 0.18 * fib) * (ambient * 0.62 + uSunColor * diffuse * lit * 0.94);
  frontCol += uSunColor * pow(max(dot(N, H), 0.0), 26.0) * 0.045 * lit;
  // Subtle paper translucency when backlit
  frontCol += uSunColor * max(-dot(N, L), 0.0) * 0.09 * uFront;

  // Reverse: rich foil / lacquer with anisotropic brushed sheen
  vec3 backBase = mix(uBack, uBack2, smoothstep(0.35, 0.65, vTone));
  float brush = fiber(uv * vec2(0.45, 2.4) + vec2(0.0, vWorld.y * 0.4));
  vec3 anisoN = normalize(N + vec3((brush - 0.5) * 0.24, (grain - 0.5) * 0.12, (brush - 0.5) * 0.18));
  float ndh = max(dot(anisoN, H), 0.0);
  float foilSpec = pow(ndh, mix(22.0, 68.0, uFoil)) * (0.45 + 0.55 * uFoil);
  float sheen = pow(1.0 - ndv, 3.0) * (0.12 + 0.28 * uFoil);
  vec3 backCol = backBase * (0.78 + 0.26 * brush) * (ambient * 0.40 + uSunColor * diffuse * lit * 1.10);
  backCol += uSunColor * mix(backBase, vec3(1.0), 0.62) * (foilSpec * 1.15 + sheen * 0.40) * (0.30 + 0.70 * lit);
  backCol += uSunColor * pow(max(dot(reflect(-L, anisoN), V), 0.0), 14.0) * 0.10 * uFoil * lit;

  vec3 col = gl_FrontFacing ? frontCol : backCol;

  // Crisp beveled crease highlight along every folded edge
  vec3 bevelTint = gl_FrontFacing
    ? mix(uFront, vec3(1.0), 0.45)
    : mix(backBase, uSunColor, 0.75);
  col += bevelTint * bevel * (0.045 + 0.20 * uFoil * (gl_FrontFacing ? 0.35 : 1.0)) * (0.4 + 0.6 * lit);
  col *= 1.0 - seam * 0.10;

  // Film-like tone curve keeps sunlit paper luminous without blowing out facets
  col = col / (col + vec3(0.66)) * 1.46;
  frag = vec4(col, 1.0);
}`;

const GALLERY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUV;
out vec4 vLightPos;
void main() {
  vWorld = aPos; vNormal = aNormal; vUV = aUV;
  vLightPos = uLightVP * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const GALLERY_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUV;
in vec4 vLightPos;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uFloorColor;
uniform vec3 uWallColor;
uniform float uShadowStrength;
uniform float uIsFloor;
uniform float uNight;
uniform sampler2DShadow uShadow;
out vec4 frag;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.04; a *= 0.5; }
  return s;
}
float shadowPCF(vec4 lp, float ndl) {
  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float bias = mix(0.0022, 0.0008, clamp(ndl, 0.0, 1.0));
  float s = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * texel * 1.6, p.z - bias));
    }
  }
  return s / 9.0;
}
void main() {
  if (!gl_FrontFacing) discard;
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float s = shadowPCF(vLightPos, ndl);
  float lit = mix(1.0 - uShadowStrength, 1.0, s);
  vec3 col;
  if (uIsFloor > 0.5) {
    vec2 p = vWorld.xz;
    float vein = fbm(p * 0.36 + fbm(p * 0.14) * 1.4);
    float fine = fbm(p * 2.3);
    vec2 tile = fract(p * 0.32);
    float grout = (1.0 - smoothstep(0.0, 0.006, min(tile.x, min(tile.y, 1.0 - max(tile.x, tile.y))))) * 0.045;
    col = uFloorColor * (0.88 + 0.16 * vein + 0.045 * fine - grout);
    // Warm sunlight pool across the travertine
    float pool = smoothstep(-12.0, 6.0, -p.x * 0.7 + p.y * 0.2);
    col *= 0.90 + 0.14 * pool;
    float dist = length(p);
    col *= 1.0 - smoothstep(12.0, 28.0, dist) * 0.18;
  } else {
    vec2 p = vUV;
    float plaster = fbm(p * 4.0);
    col = uWallColor * (0.92 + 0.10 * plaster);
    // Shoji-like luminous window bays on the left wall
    float shoji = smoothstep(0.06, 0.0, abs(fract(p.x * 3.0) - 0.5) - 0.42)
                + smoothstep(0.05, 0.0, abs(fract(p.y * 4.0) - 0.5) - 0.42);
    float bay = smoothstep(0.15, 0.55, p.x) * (1.0 - smoothstep(0.78, 0.95, p.x));
    col += uSunColor * (0.05 + 0.10 * shoji) * bay * (1.0 - uNight * 0.55);
    // Architectural vertical rib shadow
    col *= 1.0 - 0.045 * sin(p.x * 46.0);
    col *= 0.94 + 0.06 * smoothstep(0.0, 1.0, p.y);
  }
  float hemi = dot(N, vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5;
  vec3 ambient = mix(uGround, uSky, hemi);
  col *= ambient * 0.66 + uSunColor * ndl * lit * (uIsFloor > 0.5 ? 0.92 : 0.78);
  col *= 1.0 / (col + vec3(0.62)) * 1.44;
  frag = vec4(col, 1.0);
}`;

const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
void main() { gl_Position = uLightVP * vec4(aPos, 1.0); }`;
const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}`;

const CREASE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aSide;
layout(location = 3) in float aType;
layout(location = 4) in float aSign;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
out float vType;
out float vSign;
void main() {
  vec3 n = normalize(aNormal);
  vec3 toCam = normalize(uCamPos - aPos);
  vec3 lifted = aPos + n * 0.018 + toCam * 0.014;
  gl_Position = uViewProj * vec4(lifted + aSide * aSign, 1.0);
  vType = aType;
  vSign = aSign;
}`;
const CREASE_FS = `#version 300 es
precision highp float;
in float vType;
in float vSign;
out vec4 frag;
void main() {
  vec3 mountain = vec3(0.86, 0.24, 0.17);
  vec3 valley = vec3(0.14, 0.38, 0.82);
  vec3 col = mix(mountain, valley, vType);
  float center = 1.0 - smoothstep(0.45, 1.0, abs(vSign));
  frag = vec4(col * (0.92 + 0.28 * center), 0.94 * center + 0.14);
}`;

const BEAM_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
uniform mat4 uViewProj;
out vec2 vUV;
void main() { vUV = aUV; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
const BEAM_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uBeamColor;
uniform float uAlpha;
uniform float uTime;
out vec4 frag;
void main() {
  float across = sin(vUV.x * 3.14159265);
  across = pow(max(across, 0.0), 1.7);
  float along = smoothstep(0.0, 0.18, vUV.y) * (1.0 - smoothstep(0.58, 1.0, vUV.y));
  float shimmer = 0.88 + 0.12 * sin(uTime * 0.45 + vUV.x * 8.0 + vUV.y * 3.0);
  frag = vec4(uBeamColor, across * along * uAlpha * shimmer);
}`;

const DUST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aSeed;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uDpr;
out float vGlow;
void main() {
  float t = uTime * (0.10 + aSeed.z * 0.12);
  vec3 p = vec3(
    aSeed.x + sin(t * 1.7 + aSeed.y * 12.0) * 0.55,
    mod(aSeed.y * 8.0 + t * 0.35, 8.5) + 0.25,
    aSeed.z * 16.0 - 8.0 + cos(t * 1.3 + aSeed.x * 5.0) * 0.45
  );
  vec4 clip = uViewProj * vec4(p, 1.0);
  gl_Position = clip;
  float sz = (1.6 + aSeed.z * 2.8) * uDpr / max(clip.w * 0.16, 1.0);
  gl_PointSize = clamp(sz, 1.0, 7.0 * uDpr);
  vGlow = 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 2.5 + aSeed.x * 20.0));
}`;
const DUST_FS = `#version 300 es
precision highp float;
in float vGlow;
uniform vec3 uBeamColor;
out vec4 frag;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  float a = exp(-r * 4.2) * 0.42 * vGlow;
  frag = vec4(uBeamColor * 1.15, a);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    console.error('Shader compile error:', log);
    throw new Error(log);
  }
  return sh;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    console.error('Program link error:', log);
    throw new Error(log);
  }
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u: uniforms };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;
    gl.getExtension('EXT_color_buffer_float');

    this.paperProg = program(gl, PAPER_VS, PAPER_FS);
    this.galleryProg = program(gl, GALLERY_VS, GALLERY_FS);
    this.shadowProg = program(gl, SHADOW_VS, SHADOW_FS);
    this.creaseProg = program(gl, CREASE_VS, CREASE_FS);
    this.beamProg = program(gl, BEAM_VS, BEAM_FS);
    this.dustProg = program(gl, DUST_VS, DUST_FS);

    this.paperVAO = gl.createVertexArray();
    this.paperVBO = gl.createBuffer();
    gl.bindVertexArray(this.paperVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperVBO);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
    gl.bindVertexArray(null);

    this.creaseVAO = gl.createVertexArray();
    this.creaseVBO = gl.createBuffer();
    this.creaseIBO = gl.createBuffer();
    gl.bindVertexArray(this.creaseVAO);
    // Layout: pos3, normal3, side3, type1, sign1 = 11 floats = 44 bytes
    gl.bindBuffer(gl.ARRAY_BUFFER, this.creaseVBO);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 44, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 44, 36);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 44, 40);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.creaseIBO);
    gl.bindVertexArray(null);
    this.creaseStride = 11;

    this._initShadow();
    this._initGallery();
    this._initBeams();
    this._initDust();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  _initShadow() {
    const gl = this.gl, S = 2048;
    this.shadowSize = S;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _initGallery() {
    const gl = this.gl;
    // Interleaved pos3, normal3, uv2, flag1 (floor=1, wall=0) -> 9 floats
    const v = [];
    const push = (p, n, uv, flag) => v.push(...p, ...n, ...uv, flag);
    const quad = (a, b, c, d, n, flag) => {
      push(a, n, [0, 0], flag); push(b, n, [1, 0], flag); push(c, n, [1, 1], flag);
      push(a, n, [0, 0], flag); push(c, n, [1, 1], flag); push(d, n, [0, 1], flag);
    };
    // Floor
    quad([-20, 0, -20], [20, 0, -20], [20, 0, 20], [-20, 0, 20], [0, 1, 0], 1);
    // Back wall (z = -12.5)
    quad([-20, 0, -12.5], [20, 0, -12.5], [20, 13, -12.5], [-20, 13, -12.5], [0, 0, 1], 0);
    // Left wall with shoji bays (x = -14)
    quad([-14, 0, -12.5], [-14, 0, 20], [-14, 13, 20], [-14, 13, -12.5], [1, 0, 0], 0);
    // Right wall (x = 16) subtle enclosure
    quad([16, 0, 20], [16, 0, -12.5], [16, 13, -12.5], [16, 13, 20], [-1, 0, 0], 0);

    this.galleryVAO = gl.createVertexArray();
    this.galleryVBO = gl.createBuffer();
    gl.bindVertexArray(this.galleryVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.galleryVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const st = 36;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, st, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, st, 32);
    gl.bindVertexArray(null);
    this.galleryCount = v.length / 9;
  }

  _initBeams() {
    const gl = this.gl;
    const v = [];
    for (let b = 0; b < 5; b++) {
      const z0 = -8.5 + b * 3.7;
      const xTop = -13.8, yTop = 10.5;
      const xBot = -1.5 + b * 2.2, yBot = 0.05;
      const w = 1.9;
      const p0 = [xTop, yTop, z0 - w], p1 = [xTop, yTop, z0 + w];
      const p2 = [xBot, yBot, z0 + w * 1.8], p3 = [xBot, yBot, z0 - w * 1.8];
      v.push(...p0, 0, 1, ...p1, 1, 1, ...p2, 1, 0);
      v.push(...p0, 0, 1, ...p2, 1, 0, ...p3, 0, 0);
    }
    this.beamVAO = gl.createVertexArray();
    this.beamVBO = gl.createBuffer();
    gl.bindVertexArray(this.beamVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.beamVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    this.beamCount = v.length / 5;
  }

  _initDust() {
    const gl = this.gl;
    const rnd = mulberry32(9031);
    const seeds = [];
    for (let i = 0; i < 480; i++) seeds.push(rnd(), rnd(), rnd());
    this.dustVAO = gl.createVertexArray();
    this.dustVBO = gl.createBuffer();
    gl.bindVertexArray(this.dustVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dustVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(seeds), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    this.dustCount = 480;
  }

  resize(dpr) {
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  render(state, geom, cam) {
    const gl = this.gl;
    const th = THEMES[state.theme];
    const [eye, target] = cam;
    const aspect = this.canvas.width / this.canvas.height;
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const proj = mat4Perspective(0.66, aspect, 0.15, 90);
    const vp = mat4Mul(proj, view);

    // Warm morning sunlight raking across the gallery
    const sunDir = [0.55, 0.70, 0.45];
    const sunEye = [sunDir[0] * 18, sunDir[1] * 18 + 2, sunDir[2] * 18];
    const lightView = mat4LookAt(sunEye, [0, 2, 0], [0, 1, 0]);
    const lightProj = ortho(-13, 13, -13, 13, 1, 44);
    const lightVP = mat4Mul(lightProj, lightView);

    // ---- Shadow pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3.2);
    gl.useProgram(this.shadowProg.p);
    gl.uniformMatrix4fv(this.shadowProg.u.uLightVP, false, lightVP);
    if (geom.paperVertices > 0) {
      gl.bindVertexArray(this.paperVAO);
      gl.drawArrays(gl.TRIANGLES, 0, geom.paperVertices);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // ---- Main pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(th.clear[0], th.clear[1], th.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    // Gallery architecture
    const gp = this.galleryProg;
    gl.useProgram(gp.p);
    gl.uniformMatrix4fv(gp.u.uViewProj, false, vp);
    gl.uniformMatrix4fv(gp.u.uLightVP, false, lightVP);
    gl.uniform3fv(gp.u.uCamPos, eye);
    gl.uniform3fv(gp.u.uSunDir, sunDir);
    gl.uniform3fv(gp.u.uSunColor, th.sun);
    gl.uniform3fv(gp.u.uSky, th.sky);
    gl.uniform3fv(gp.u.uGround, th.ground);
    gl.uniform3fv(gp.u.uFloorColor, th.floor);
    gl.uniform3fv(gp.u.uWallColor, th.wall);
    gl.uniform1f(gp.u.uShadowStrength, th.shadow);
    gl.uniform1f(gp.u.uNight, state.theme === 2 ? 1 : 0);
    gl.uniform1i(gp.u.uShadow, 0);
    gl.bindVertexArray(this.galleryVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.galleryCount);

    // Origami paper
    const pp = this.paperProg;
    gl.useProgram(pp.p);
    gl.uniformMatrix4fv(pp.u.uViewProj, false, vp);
    gl.uniformMatrix4fv(pp.u.uLightVP, false, lightVP);
    gl.uniform3fv(pp.u.uCamPos, eye);
    gl.uniform3fv(pp.u.uSunDir, sunDir);
    gl.uniform3fv(pp.u.uSunColor, th.sun);
    gl.uniform3fv(pp.u.uSky, th.sky);
    gl.uniform3fv(pp.u.uGround, th.ground);
    gl.uniform3fv(pp.u.uFront, th.front);
    gl.uniform3fv(pp.u.uBack, th.back);
    gl.uniform3fv(pp.u.uBack2, th.back2);
    gl.uniform1f(pp.u.uFoil, th.foil);
    gl.uniform1f(pp.u.uShadowStrength, th.shadow);
    gl.uniform1f(pp.u.uTime, state.time);
    gl.uniform1i(pp.u.uShadow, 0);
    gl.bindVertexArray(this.paperVAO);
    gl.drawArrays(gl.TRIANGLES, 0, geom.paperVertices);

    // Crease blueprint
    if (geom.creaseCount > 0 && state.blueprint) {
      const cp = this.creaseProg;
      gl.useProgram(cp.p);
      gl.uniformMatrix4fv(cp.u.uViewProj, false, vp);
      gl.uniform3fv(cp.u.uCamPos, eye);
      gl.bindVertexArray(this.creaseVAO);
      gl.drawElements(gl.TRIANGLES, geom.creaseCount * 6, gl.UNSIGNED_INT, 0);
    }

    // Atmospheric sunbeams & dust motes
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    const bp = this.beamProg;
    gl.useProgram(bp.p);
    gl.uniformMatrix4fv(bp.u.uViewProj, false, vp);
    gl.uniform3fv(bp.u.uBeamColor, th.beam);
    gl.uniform1f(bp.u.uAlpha, th.beamAlpha);
    gl.uniform1f(bp.u.uTime, state.time);
    gl.bindVertexArray(this.beamVAO);
    gl.drawArrays(gl.TRIANGLES, 0, this.beamCount);

    const dp = this.dustProg;
    gl.useProgram(dp.p);
    gl.uniformMatrix4fv(dp.u.uViewProj, false, vp);
    gl.uniform3fv(dp.u.uBeamColor, th.beam);
    gl.uniform1f(dp.u.uTime, state.time);
    gl.uniform1f(dp.u.uDpr, state.dpr);
    gl.bindVertexArray(this.dustVAO);
    gl.drawArrays(gl.POINTS, 0, this.dustCount);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(null);
  }
}
