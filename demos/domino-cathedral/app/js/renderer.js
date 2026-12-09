// renderer.js — WebGL2 renderer for DOMINO CATHEDRAL.
// Crisp sunlit lighting with real-time PCF shadow mapping, glossy beveled
// porcelain/gold/cobalt domino shading, marble-and-obsidian architecture, a
// procedural golden mosaic floor that ripples as the cascade passes, steel
// marbles, pendulums, catapults, blended crystal shards, additive glow
// sprites, and three atmosphere themes.

import { V3, Q4, M4, UP, clamp } from './math.js';
import {
  chamferedBox, uvSphere, cylinder, sweepRect, arch, mergeMeshes, finalize,
} from './geometry.js';

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

export const THEMES = {
  marble: {
    label: 'Sunlit Marble & Gold',
    skyTop: [0.44, 0.58, 0.74],
    skyHor: [0.94, 0.88, 0.75],
    sunDir: [0.52, 0.74, 0.42],
    sunCol: [1.22, 1.10, 0.92],
    ambSky: [0.60, 0.66, 0.74],
    ambGnd: [0.44, 0.38, 0.28],
    ambInt: 0.55,
    fog: [0.88, 0.84, 0.74],
    fogNear: 46, fogFar: 130,
    floorBase: [0.80, 0.77, 0.70],
    floorGrout: [0.85, 0.67, 0.37],
    groutGlow: 0.30,
    accent: [1.00, 0.82, 0.45],
    exposure: 1.02,
  },
  obsidian: {
    label: 'Obsidian & Neon Amber',
    skyTop: [0.012, 0.014, 0.030],
    skyHor: [0.10, 0.062, 0.020],
    sunDir: [-0.44, 0.62, -0.55],
    sunCol: [1.05, 0.62, 0.22],
    ambSky: [0.10, 0.09, 0.16],
    ambGnd: [0.05, 0.04, 0.03],
    ambInt: 0.42,
    fog: [0.045, 0.038, 0.05],
    fogNear: 34, fogFar: 110,
    floorBase: [0.075, 0.07, 0.09],
    floorGrout: [1.0, 0.62, 0.16],
    groutGlow: 1.15,
    accent: [1.0, 0.66, 0.22],
    exposure: 1.12,
  },
  cobalt: {
    label: 'Porcelain & Cobalt',
    skyTop: [0.72, 0.78, 0.86],
    skyHor: [0.86, 0.89, 0.93],
    sunDir: [0.30, 0.80, -0.52],
    sunCol: [1.02, 1.04, 1.10],
    ambSky: [0.66, 0.72, 0.82],
    ambGnd: [0.40, 0.44, 0.52],
    ambInt: 0.60,
    fog: [0.82, 0.86, 0.91],
    fogNear: 46, fogFar: 130,
    floorBase: [0.87, 0.88, 0.90],
    floorGrout: [0.16, 0.30, 0.78],
    groutGlow: 0.55,
    accent: [0.42, 0.56, 0.95],
    exposure: 1.0,
  },
};

function cloneTheme(t) {
  const o = {};
  for (const k of Object.keys(t)) o[k] = Array.isArray(t[k]) ? t[k].slice() : t[k];
  return o;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

const MATS = {
  marble:    { col: [0.87, 0.84, 0.77], metal: 0.0, gloss: 0.55, emit: [0.004, 0.004, 0.003] },
  obsidian:  { col: [0.085, 0.08, 0.105], metal: 0.2, gloss: 0.95, emit: [0, 0, 0] },
  gold:      { col: [0.83, 0.63, 0.30], metal: 1.0, gloss: 0.90, emit: [0.030, 0.020, 0.004] },
  goldtrim:  { col: [0.76, 0.58, 0.28], metal: 1.0, gloss: 0.75, emit: [0.022, 0.015, 0.003] },
  plaza:     { col: [0.83, 0.79, 0.71], metal: 0.0, gloss: 0.40, emit: [0, 0, 0] },
  starburst: { col: [0.85, 0.81, 0.73], metal: 0.0, gloss: 0.45, emit: [0, 0, 0] },
  glass:     { col: [0.72, 0.85, 0.90], metal: 0.0, gloss: 1.00, emit: [0.012, 0.022, 0.028], alpha: 0.42 },
  crystal:   { col: [0.80, 0.92, 0.96], metal: 0.0, gloss: 1.00, emit: [0.020, 0.035, 0.045], alpha: 0.55 },
  bloomgold: { col: [0.90, 0.70, 0.34], metal: 1.0, gloss: 0.85, emit: [0.16, 0.10, 0.02] },
};

// domino / dynamic body material slots (scenes.js material indices)
const DOMINO_MATS = [
  { col: [0.92, 0.88, 0.80], metal: 0.0, gloss: 0.72, emit: [0.006, 0.006, 0.005] }, // 0 ivory porcelain
  { col: [0.83, 0.63, 0.30], metal: 1.0, gloss: 0.90, emit: [0.020, 0.014, 0.003] },  // 1 gold
  { col: [0.15, 0.27, 0.70], metal: 0.1, gloss: 0.85, emit: [0.004, 0.008, 0.030] },  // 2 cobalt
  { col: [0.68, 0.12, 0.27], metal: 0.1, gloss: 0.85, emit: [0.030, 0.004, 0.010] },  // 3 ruby
  { col: [0.10, 0.52, 0.34], metal: 0.1, gloss: 0.85, emit: [0.004, 0.020, 0.010] },  // 4 emerald
  { col: [0.76, 0.78, 0.82], metal: 1.0, gloss: 1.00, emit: [0, 0, 0] },               // 5 steel
  { col: [0.42, 0.40, 0.38], metal: 1.0, gloss: 0.90, emit: [0, 0, 0] },               // 6 dark steel
  { col: [0.80, 0.92, 0.96], metal: 0.0, gloss: 1.00, emit: [0.020, 0.035, 0.045], alpha: 0.55 }, // 7 crystal
];

// ---------------------------------------------------------------------------
// GLSL
// ---------------------------------------------------------------------------

// GLSL ES 3.00: sampler types have no default precision in fragment shaders,
// so an explicit precision qualifier is required before the declaration.
const SHADOW_GLSL = `
precision highp sampler2DShadow;
uniform sampler2DShadow uShadowTex;
uniform mat4 uLightVP;
float shadowAt(vec3 wp) {
  vec4 lp = uLightVP * vec4(wp, 1.0);
  vec3 pc = lp.xyz / lp.w * 0.5 + 0.5;
  if (pc.z >= 1.0 || pc.x < 0.002 || pc.x > 0.998 || pc.y < 0.002 || pc.y > 0.998) return 1.0;
  vec2 texel = vec2(1.0 / 2048.0);
  float bias = 0.0016;
  float s = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      s += texture(uShadowTex, vec3(pc.xy + vec2(float(x), float(y)) * texel, pc.z - bias));
    }
  }
  return s * (1.0 / 9.0);
}
`;

const ACES_GLSL = `
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
`;

const MAIN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNor;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNor = mat3(uModel) * aNor;
  gl_Position = uProj * uView * wp;
}`;

const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNor;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGnd;
uniform float uAmbInt;
uniform vec3 uFogCol;
uniform float uFogNear;
uniform float uFogFar;
uniform float uExposure;
uniform vec3 uBase;
uniform float uMetal;
uniform float uGloss;
uniform vec3 uEmit;
uniform float uAlpha;
${SHADOW_GLSL}
${ACES_GLSL}
out vec4 frag;
void main() {
  vec3 N = normalize(vNor);
  vec3 V = normalize(uCam - vWorld);
  vec3 L = uSunDir;
  float sh = shadowAt(vWorld);
  float ndl = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float specPow = exp2(uGloss * 8.0 + 4.0);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (0.30 + 0.70 * sh);
  vec3 specCol = mix(vec3(0.045), uBase, uMetal);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 hemi = mix(uAmbGnd, uAmbSky, N.y * 0.5 + 0.5) * uAmbInt;
  vec3 col = uBase * (uSunCol * ndl * sh + hemi);
  col += specCol * spec * uSunCol * (0.55 + uGloss * 0.8);
  col += uBase * fres * (0.08 + 0.26 * uGloss);
  col += uEmit;
  float dist = length(uCam - vWorld);
  col = mix(col, uFogCol, smoothstep(uFogNear, uFogFar, dist));
  frag = vec4(aces(col * uExposure), uAlpha);
}`;

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() { gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }`;

const SHADOW_FS = `#version 300 es
precision lowp float;
void main() {}`;

const FLOOR_VS = `#version 300 es
layout(location=0) in vec3 aPos;
out vec3 vWorld;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  vWorld = aPos;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const FLOOR_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGnd;
uniform float uAmbInt;
uniform vec3 uFogCol;
uniform float uFogNear;
uniform float uFogFar;
uniform float uExposure;
uniform vec3 uBase;
uniform vec3 uGrout;
uniform vec3 uAccent;
uniform float uGroutGlow;
uniform float uTime;
uniform vec4 uRip[16];
uniform int uRipN;
${SHADOW_GLSL}
${ACES_GLSL}
out vec4 frag;

float gridLine(float x, float w) {
  float f = abs(fract(x) - 0.5);
  return smoothstep(0.5 - w, 0.5, f);
}
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 p = vWorld.xz;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float tile = hash21(floor(p * 0.6667));
  vec3 base = uBase * (0.90 + 0.20 * tile);

  float rings = gridLine(r / 1.7, 0.020);
  float spokes = gridLine(ang * 3.8197, 0.055);
  float tiles = max(gridLine(p.x * 0.6667, 0.013), gridLine(p.y * 0.6667, 0.013));
  float line = clamp(rings + spokes * 0.85 + tiles * 0.35, 0.0, 1.0);

  vec3 col = mix(base, uGrout, line * 0.9);
  float pulse = 0.85 + 0.15 * sin(uTime * 0.7);
  col += uGrout * uGroutGlow * (rings + spokes * 0.7) * 0.55 * pulse;

  // cascade ripples — golden rings racing out from fallen dominoes
  for (int i = 0; i < 16; i++) {
    if (i >= uRipN) break;
    vec4 rp = uRip[i];
    float age = uTime - rp.z;
    if (age < 0.0 || age > 2.8) continue;
    float d = distance(p, rp.xy);
    float rad = age * 5.0;
    float band = exp(-pow((d - rad) * 2.0, 2.0));
    float fade = exp(-age * 1.5) * rp.w;
    col += uAccent * (band * 1.5 + exp(-d * d * 0.30) * 0.6) * fade;
  }

  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCam - vWorld);
  vec3 L = uSunDir;
  float sh = shadowAt(vWorld);
  float ndl = max(dot(N, L), 0.0);
  vec3 hemi = uAmbSky * uAmbInt;
  vec3 lit = col * (uSunCol * ndl * sh + hemi);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 64.0) * 0.22 * (0.3 + 0.7 * sh);
  lit += uSunCol * spec;
  float dist = length(uCam - vWorld);
  lit = mix(lit, uFogCol, smoothstep(uFogNear, uFogFar, dist));
  frag = vec4(aces(lit * uExposure), 1.0);
}`;

const SKY_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
  vUv = p * 0.5 + 0.5;
}`;

const SKY_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform vec3 uTop;
uniform vec3 uHor;
out vec4 frag;
void main() {
  float t = pow(clamp(vUv.y, 0.0, 1.0), 0.72);
  vec3 col = mix(uHor, uTop, t);
  float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (d - 0.5) * 0.012;
  frag = vec4(col, 1.0);
}`;

const GLOW_VS = `#version 300 es
layout(location=0) in vec3 aCenter;
layout(location=1) in vec2 aCorner;
layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aMisc; // size, alpha, shape, _
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uRight;
uniform vec3 uUp;
out vec3 vColor;
out vec2 vCorner;
out vec4 vMisc;
void main() {
  vec3 wp = aCenter + (uRight * aCorner.x + uUp * aCorner.y) * aMisc.x;
  gl_Position = uProj * uView * vec4(wp, 1.0);
  vColor = aColor;
  vCorner = aCorner;
  vMisc = aMisc;
}`;

const GLOW_FS = `#version 300 es
precision mediump float;
in vec3 vColor;
in vec2 vCorner;
in vec4 vMisc;
out vec4 frag;
void main() {
  float d = length(vCorner);
  float a;
  if (vMisc.z < 0.5) {
    a = exp(-d * d * 4.0) * (1.0 - smoothstep(0.7, 1.0, d));
  } else {
    a = exp(-pow((d - 0.72) * 6.0, 2.0));
  }
  a *= vMisc.y;
  frag = vec4(vColor * a, a);
}`;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error('shader compile: ' + gl.getShaderInfoLog(s));
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('program link: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function uniformMap(gl, prog, names) {
  const m = {};
  for (const n of names) m[n] = gl.getUniformLocation(prog, n);
  return m;
}

class GMesh {
  constructor(gl, geo) {
    this.gl = gl;
    this.count = geo.idx.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.nbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.nor, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  dispose() {
    const gl = this.gl;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
    gl.deleteBuffer(this.nbo);
    gl.deleteBuffer(this.ibo);
  }
}

function floorQuad() {
  const s = 300;
  return {
    pos: new Float32Array([-s, 0, -s, s, 0, -s, s, 0, s, -s, 0, s]),
    nor: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    idx: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

function annulus(rIn, rOut, segs = 64) {
  const mesh = { pos: [], nor: [], idx: [] };
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    mesh.pos.push(c * rIn, 0, s * rIn, c * rOut, 0, s * rOut);
    mesh.nor.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    mesh.idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 2);
  }
  return finalize(mesh);
}

function bloomGeometry() {
  const parts = [];
  parts.push({ mesh: uvSphere(0.5, 16, 12), mat: M4.compose(new V3(0, 0, 0), new Q4(), 0.62) });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const petal = chamferedBox(0.62, 0.05, 0.2, 0.02);
    const q = new Q4().fromYawPitch(a, -0.55);
    parts.push({
      mesh: petal,
      mat: M4.compose(new V3(Math.cos(a) * 0.36, 0.03, Math.sin(a) * 0.36), q, 1),
    });
  }
  return mergeMeshes(parts);
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

const SHADOW_RES = 2048;
const GLOW_MAX = 320;
const GLOW_STRIDE = 12; // center3 + corner2 + color3 + misc4

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true, alpha: false, depth: true, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('DOMINO CATHEDRAL requires WebGL2');
    this.gl = gl;

    this.time = 0;
    this.themeName = 'marble';
    this.theme = cloneTheme(THEMES.marble);

    this._initPrograms();
    this._initMeshes();
    this._initShadow();
    this._initGlow();

    // camera state (damped orbit)
    this.cam = {
      theta: 0.85, phi: 1.06, dist: 30,
      target: new V3(0, 2.2, 0),
      tTheta: 0.85, tPhi: 1.06, tDist: 30,
      tTarget: new V3(0, 2.2, 0),
    };
    this.cinematic = false;
    this.shake = 0;
    this.eye = new V3(0, 12, 30);
    this.lightTarget = new V3(0, 1, 0);

    this.proj = new M4();
    this.view = new M4();
    this.lightVP = new M4();

    this.staticDraws = [];   // {mesh, mat} — merged per material, identity model
    this.extraDraws = [];    // {mesh, model: M4, mat, visible?: () => bool}
    this.ripples = [];
    this._ripArr = new Float32Array(64);
    this.ripCount = 0;

    // scratch
    this._m4a = new M4();
    this._m4b = new M4();
    this._m4c = new M4();
    this._idQ = new Q4(0, 0, 0, 1);
    this._zero = new V3(0, 0, 0);
    this._lvEye = new V3();
    this._lvMat = new M4();
    this._lvOrtho = new M4();
  }

  // ---------- setup ----------

  _initPrograms() {
    const gl = this.gl;
    this.progMain = linkProgram(gl, MAIN_VS, MAIN_FS);
    this.progShadow = linkProgram(gl, SHADOW_VS, SHADOW_FS);
    this.progFloor = linkProgram(gl, FLOOR_VS, FLOOR_FS);
    this.progSky = linkProgram(gl, SKY_VS, SKY_FS);
    this.progGlow = linkProgram(gl, GLOW_VS, GLOW_FS);

    this.uMain = uniformMap(gl, this.progMain, [
      'uProj', 'uView', 'uModel', 'uCam', 'uSunDir', 'uSunCol', 'uAmbSky', 'uAmbGnd',
      'uAmbInt', 'uFogCol', 'uFogNear', 'uFogFar', 'uExposure',
      'uBase', 'uMetal', 'uGloss', 'uEmit', 'uAlpha', 'uShadowTex', 'uLightVP',
    ]);
    this.uShadow = uniformMap(gl, this.progShadow, ['uLightVP', 'uModel']);
    this.uFloor = uniformMap(gl, this.progFloor, [
      'uProj', 'uView', 'uCam', 'uSunDir', 'uSunCol', 'uAmbSky', 'uAmbGnd', 'uAmbInt',
      'uFogCol', 'uFogNear', 'uFogFar', 'uExposure', 'uBase', 'uGrout', 'uAccent',
      'uGroutGlow', 'uTime', 'uRip', 'uRipN', 'uShadowTex', 'uLightVP',
    ]);
    this.uSky = uniformMap(gl, this.progSky, ['uTop', 'uHor']);
    this.uGlow = uniformMap(gl, this.progGlow, ['uProj', 'uView', 'uRight', 'uUp']);
  }

  _initMeshes() {
    const gl = this.gl;
    this.meshUnitBox = new GMesh(gl, chamferedBox(1, 1, 1, 0.045));
    this.meshSphere = new GMesh(gl, uvSphere(0.5, 22, 16));
    this.meshCyl = new GMesh(gl, cylinder(0.5, 0.5, 1, 16));
    this.meshFloor = new GMesh(gl, floorQuad());
    this.meshBloom = new GMesh(gl, bloomGeometry());
  }

  _initShadow() {
    const gl = this.gl;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_RES, SHADOW_RES, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _initGlow() {
    const gl = this.gl;
    this.glowList = [];
    this.glowData = new Float32Array(GLOW_MAX * 6 * GLOW_STRIDE);
    this.glowVao = gl.createVertexArray();
    this.glowVbo = gl.createBuffer();
    gl.bindVertexArray(this.glowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.glowData.byteLength, gl.DYNAMIC_DRAW);
    const stride = GLOW_STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.bindVertexArray(null);
  }

  // ---------- public API ----------

  setTheme(name) {
    if (THEMES[name]) this.themeName = name;
  }

  focusOn(scene) {
    const c = this.cam;
    c.tTarget.copy(scene.focus);
    c.tDist = scene.camDist;
    this.lightTarget.copy(scene.center);
  }

  resetRipples() {
    this.ripples.length = 0;
  }

  addRipple(x, z, strength = 1) {
    this.ripples.push({ x, z, t0: this.time, s: strength });
    if (this.ripples.length > 16) this.ripples.shift();
  }

  addGlow(x, y, z, color, size, life, shape = 0, grow = 0) {
    if (this.glowList.length >= GLOW_MAX) this.glowList.shift();
    this.glowList.push({
      x, y, z, r: color[0], g: color[1], b: color[2],
      size, life, age: 0, shape, grow, vx: 0, vy: 0, vz: 0,
    });
  }

  addRingGlow(x, y, z, size, life) {
    this.addGlow(x, y, z, this.theme.accent, size, life, 1, size * 1.6);
  }

  addSparks(x, y, z, s) {
    const accent = this.theme.accent;
    const n = 2 + Math.floor(s * 3);
    for (let i = 0; i < n; i++) {
      if (this.glowList.length >= GLOW_MAX) this.glowList.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 0.5 + Math.random() * 1.5 * s;
      this.glowList.push({
        x, y, z, r: accent[0], g: accent[1], b: accent[2],
        size: 0.09 + Math.random() * 0.12, life: 0.3 + Math.random() * 0.3, age: 0,
        shape: 0, grow: 0,
        vx: Math.cos(a) * sp, vy: 1.1 + Math.random() * 1.5, vz: Math.sin(a) * sp,
      });
    }
  }

  addBloomBurst(x, y, z) {
    const accent = this.theme.accent;
    this.addGlow(x, y, z, accent, 1.4, 1.1, 0, 3.2);
    this.addRingGlow(x, 0.45, z, 5.5, 0.9);
    for (let i = 0; i < 14; i++) {
      if (this.glowList.length >= GLOW_MAX) this.glowList.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.4;
      this.glowList.push({
        x, y, z, r: accent[0], g: accent[1], b: accent[2],
        size: 0.10 + Math.random() * 0.14, life: 0.6 + Math.random() * 0.5, age: 0,
        shape: 0, grow: 0,
        vx: Math.cos(a) * sp, vy: 2.2 + Math.random() * 2.2, vz: Math.sin(a) * sp,
      });
    }
  }

  orbit(dx, dy) {
    const c = this.cam;
    c.tTheta -= dx * 0.0052;
    c.tPhi = clamp(c.tPhi - dy * 0.0052, 0.14, 1.50);
  }

  zoomBy(delta) {
    const c = this.cam;
    c.tDist = clamp(c.tDist * Math.exp(delta * 0.0011), 5, 80);
  }

  // ---------- scene statics ----------

  setStaticVisuals(scene) {
    const gl = this.gl;
    for (const d of this.staticDraws) d.mesh.dispose();
    for (const d of this.extraDraws) if (!d.shared) d.mesh.dispose();
    this.staticDraws = [];
    this.extraDraws = [];

    const byMat = new Map();
    for (const v of scene.visuals) {
      if (v.kind === 'pillar') {
        const geo = chamferedBox(v.size[0], v.size[1], v.size[2], 0.03);
        const model = M4.compose(new V3(v.pos[0], v.pos[1], v.pos[2]), new Q4(), 1);
        const rec = v.rec;
        this.extraDraws.push({
          mesh: new GMesh(gl, geo), model, mat: MATS.glass,
          visible: () => !rec.dead, blend: true,
        });
        continue;
      }
      if (v.kind === 'bloom') {
        const model = M4.compose(new V3(v.pos[0], v.pos[1], v.pos[2]), new Q4(), v.r * 2);
        this.extraDraws.push({ mesh: this.meshBloom, model, mat: MATS.bloomgold, shared: true });
        continue;
      }
      const built = this._buildVisual(v);
      if (!built) continue;
      const matName = v.mat || 'marble';
      let entry = byMat.get(matName);
      if (!entry) { entry = []; byMat.set(matName, entry); }
      entry.push(built);
    }
    for (const [matName, parts] of byMat) {
      const merged = mergeMeshes(parts);
      this.staticDraws.push({ mesh: new GMesh(gl, merged), mat: MATS[matName] || MATS.marble });
    }
  }

  _buildVisual(v) {
    let geo = null;
    let model = null;
    if (v.kind === 'box') {
      geo = chamferedBox(v.size[0], v.size[1], v.size[2], 0.035);
      const q = new Q4().fromYawPitch(v.yaw || 0, v.pitch || 0);
      model = M4.compose(new V3(v.pos[0], v.pos[1], v.pos[2]), q, 1);
    } else if (v.kind === 'cyl') {
      geo = cylinder(v.rTop, v.rBot, v.h, v.segs || 18);
      model = M4.compose(new V3(v.pos[0], v.pos[1], v.pos[2]), new Q4(), 1);
    } else if (v.kind === 'ring') {
      geo = annulus(Math.max(0.05, v.r - 0.07), v.r + 0.07, 72);
      model = M4.compose(new V3(v.pos[0], v.y, v.pos[2]), new Q4(), 1);
    } else if (v.kind === 'sweep') {
      geo = sweepRect(v.path, v.width, v.height);
      model = new M4(); // identity — path already in world space
    } else if (v.kind === 'arch') {
      geo = arch(v.R, v.bandW, v.bandH, 22, v.plane || 'x');
      const q = new Q4().fromYawPitch(v.yaw || 0, 0);
      model = M4.compose(new V3(v.pos[0], v.pos[1], v.pos[2]), q, 1);
    }
    if (!geo) return null;
    return { mesh: geo, mat: model };
  }

  // ---------- per-frame ----------

  render(world, handle, dt) {
    this.time += dt;
    this._resize();
    this._lerpTheme(dt);
    this._updateCamera(dt);
    this._updateGlow(dt);
    this._updateRipples();
    this._shadowPass(world);
    this._mainPass(world);
  }

  cinematicUpdate(dt, handle, scene) {
    if (!this.cinematic || !scene) return;
    const c = this.cam;
    c.tTheta += dt * 0.10;
    const active = handle && handle.waveAge < 2.5;
    const fx = active ? handle.wavefront.x : scene.focus.x;
    const fy = active ? handle.wavefront.y : scene.focus.y;
    const fz = active ? handle.wavefront.z : scene.focus.z;
    const k = 1 - Math.exp(-dt * 1.6);
    c.tTarget.x += (fx - c.tTarget.x) * k;
    c.tTarget.y += (fy - c.tTarget.y) * k;
    c.tTarget.z += (fz - c.tTarget.z) * k;
    const wantDist = active ? 15 : scene.camDist;
    c.tDist += (wantDist - c.tDist) * (1 - Math.exp(-dt * 1.1));
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _lerpTheme(dt) {
    const k = 1 - Math.exp(-dt * 3.5);
    const cur = this.theme, tgt = THEMES[this.themeName];
    for (const key of Object.keys(tgt)) {
      const a = cur[key], b = tgt[key];
      if (Array.isArray(b)) {
        for (let i = 0; i < b.length; i++) a[i] += (b[i] - a[i]) * k;
      } else if (typeof b === 'number') {
        cur[key] += (b - cur[key]) * k;
      }
    }
    const s = cur.sunDir;
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    s[0] /= l; s[1] /= l; s[2] /= l;
  }

  _updateCamera(dt) {
    const c = this.cam;
    const k = 1 - Math.exp(-dt * 7);
    c.theta += (c.tTheta - c.theta) * k;
    c.phi += (c.tPhi - c.phi) * k;
    c.dist += (c.tDist - c.dist) * k;
    c.target.lerp(c.tTarget, k);

    const sp = Math.sin(c.phi), cp = Math.cos(c.phi);
    let ex = c.target.x + c.dist * sp * Math.cos(c.theta);
    let ey = c.target.y + c.dist * cp;
    let ez = c.target.z + c.dist * sp * Math.sin(c.theta);
    if (ey < 0.6) ey = 0.6;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.3);
      const s = this.shake * this.shake * 0.3;
      ex += (Math.random() - 0.5) * s;
      ey += (Math.random() - 0.5) * s;
      ez += (Math.random() - 0.5) * s;
    }
    this.eye.set(ex, ey, ez);
    M4.lookAt(this.eye, c.target, UP, this.view);
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    M4.perspective(0.9, aspect, 0.3, 260, this.proj);

    // light view-projection
    const sd = this.theme.sunDir;
    this._lvEye.set(
      this.lightTarget.x + sd[0] * 55,
      this.lightTarget.y + 34 + sd[1] * 22,
      this.lightTarget.z + sd[2] * 55
    );
    M4.lookAt(this._lvEye, this.lightTarget, UP, this._lvMat);
    M4.ortho(-30, 30, -30, 30, 8, 105, this._lvOrtho);
    M4.mul(this._lvOrtho, this._lvMat, this.lightVP);
  }

  _updateGlow(dt) {
    const list = this.glowList;
    for (let i = list.length - 1; i >= 0; i--) {
      const g = list[i];
      g.age += dt;
      if (g.age >= g.life) { list.splice(i, 1); continue; }
      if (g.vx || g.vy || g.vz) {
        g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
        g.vy -= 4.5 * dt;
      }
      g.size += g.grow * dt;
    }
  }

  _updateRipples() {
    // prune stale ripples, then pack into the uniform array
    const now = this.time;
    while (this.ripples.length && now - this.ripples[0].t0 > 3.0) this.ripples.shift();
    const arr = this._ripArr;
    arr.fill(0);
    const n = Math.min(16, this.ripples.length);
    for (let i = 0; i < n; i++) {
      const rp = this.ripples[i];
      arr[i * 4] = rp.x;
      arr[i * 4 + 1] = rp.z;
      arr[i * 4 + 2] = rp.t0;
      arr[i * 4 + 3] = rp.s;
    }
    this.ripCount = n;
  }

  // ---------- passes ----------

  _shadowPass(world) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_RES, SHADOW_RES);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progShadow);
    gl.uniformMatrix4fv(this.uShadow.uLightVP, false, this.lightVP.m);
    gl.disable(gl.BLEND);

    const idM = this._m4c; idM.identity();
    for (const d of this.staticDraws) {
      gl.uniformMatrix4fv(this.uShadow.uModel, false, idM.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_INT, 0);
    }
    for (const d of this.extraDraws) {
      if (d.visible && !d.visible()) continue;
      gl.uniformMatrix4fv(this.uShadow.uModel, false, d.model.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_INT, 0);
    }
    this._drawBodies(world, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _mainPass(world) {
    const gl = this.gl;
    const t = this.theme;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(t.skyHor[0], t.skyHor[1], t.skyHor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // sky gradient
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.progSky);
    gl.uniform3fv(this.uSky.uTop, t.skyTop);
    gl.uniform3fv(this.uSky.uHor, t.skyHor);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // mosaic floor
    gl.useProgram(this.progFloor);
    const uf = this.uFloor;
    gl.uniformMatrix4fv(uf.uProj, false, this.proj.m);
    gl.uniformMatrix4fv(uf.uView, false, this.view.m);
    gl.uniform3f(uf.uCam, this.eye.x, this.eye.y, this.eye.z);
    gl.uniform3fv(uf.uSunDir, t.sunDir);
    gl.uniform3fv(uf.uSunCol, t.sunCol);
    gl.uniform3fv(uf.uAmbSky, t.ambSky);
    gl.uniform3fv(uf.uAmbGnd, t.ambGnd);
    gl.uniform1f(uf.uAmbInt, t.ambInt);
    gl.uniform3fv(uf.uFogCol, t.fog);
    gl.uniform1f(uf.uFogNear, t.fogNear);
    gl.uniform1f(uf.uFogFar, t.fogFar);
    gl.uniform1f(uf.uExposure, t.exposure);
    gl.uniform3fv(uf.uBase, t.floorBase);
    gl.uniform3fv(uf.uGrout, t.floorGrout);
    gl.uniform3fv(uf.uAccent, t.accent);
    gl.uniform1f(uf.uGroutGlow, t.groutGlow);
    gl.uniform1f(uf.uTime, this.time);
    gl.uniform4fv(uf.uRip, this._ripArr);
    gl.uniform1i(uf.uRipN, this.ripCount);
    gl.uniformMatrix4fv(uf.uLightVP, false, this.lightVP.m);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(uf.uShadowTex, 0);
    gl.bindVertexArray(this.meshFloor.vao);
    gl.drawElements(gl.TRIANGLES, this.meshFloor.count, gl.UNSIGNED_INT, 0);

    // opaque scene
    gl.useProgram(this.progMain);
    const u = this.uMain;
    gl.uniformMatrix4fv(u.uProj, false, this.proj.m);
    gl.uniformMatrix4fv(u.uView, false, this.view.m);
    gl.uniformMatrix4fv(u.uLightVP, false, this.lightVP.m);
    gl.uniform3f(u.uCam, this.eye.x, this.eye.y, this.eye.z);
    gl.uniform3fv(u.uSunDir, t.sunDir);
    gl.uniform3fv(u.uSunCol, t.sunCol);
    gl.uniform3fv(u.uAmbSky, t.ambSky);
    gl.uniform3fv(u.uAmbGnd, t.ambGnd);
    gl.uniform1f(u.uAmbInt, t.ambInt);
    gl.uniform3fv(u.uFogCol, t.fog);
    gl.uniform1f(u.uFogNear, t.fogNear);
    gl.uniform1f(u.uFogFar, t.fogFar);
    gl.uniform1f(u.uExposure, t.exposure);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadowTex, 0);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    const idM = this._m4c; idM.identity();
    for (const d of this.staticDraws) {
      this._setMat(u, d.mat);
      gl.uniformMatrix4fv(u.uModel, false, idM.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_INT, 0);
    }
    for (const d of this.extraDraws) {
      if (d.visible && !d.visible()) continue;
      if (d.blend) continue; // drawn in the blended pass
      this._setMat(u, d.mat);
      gl.uniformMatrix4fv(u.uModel, false, d.model.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_INT, 0);
    }
    this._drawBodies(world, false);

    // blended pass — glass pillars + crystal shards
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const d of this.extraDraws) {
      if (!d.blend) continue;
      if (d.visible && !d.visible()) continue;
      this._setMat(u, d.mat);
      gl.uniformMatrix4fv(u.uModel, false, d.model.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_INT, 0);
    }
    this._drawShards(world);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // additive glow sprites
    this._drawGlow();
  }

  _setMat(u, mat) {
    const gl = this.gl;
    gl.uniform3fv(u.uBase, mat.col);
    gl.uniform1f(u.uMetal, mat.metal);
    gl.uniform1f(u.uGloss, mat.gloss);
    gl.uniform3fv(u.uEmit, mat.emit || [0, 0, 0]);
    gl.uniform1f(u.uAlpha, mat.alpha !== undefined ? mat.alpha : 1);
  }

  _drawBodies(world, shadowPass) {
    const gl = this.gl;
    const u = this.uMain;
    const prog = shadowPass ? this.progShadow : this.progMain;
    gl.useProgram(prog);
    if (shadowPass) {
      gl.uniformMatrix4fv(this.uShadow.uLightVP, false, this.lightVP.m);
    }
    for (const b of world.bodies) {
      if (b.dead) continue;
      if (b.kind === 'hinge') { this._drawHinge(b, shadowPass); continue; }
      if (b.kind === 'sphere') {
        const mat = DOMINO_MATS[b.material] || DOMINO_MATS[5];
        const model = M4.compose(b.pos, b.quat, b.r * 2, this._m4a);
        this._emitDraw(this.meshSphere, model, mat, shadowPass);
        continue;
      }
      // box
      if (b.tag === 'shard') continue; // blended pass
      const mat = DOMINO_MATS[b.material] || DOMINO_MATS[0];
      const model = M4.compose(b.pos, b.quat, { x: b.hx * 2, y: b.hy * 2, z: b.hz * 2 }, this._m4a);
      this._emitDraw(this.meshUnitBox, model, mat, shadowPass);
    }
  }

  _drawHinge(b, shadowPass) {
    const r = b.render;
    if (!r) return;
    const pivotM = M4.compose(b.pivot, b.quat, 1, this._m4a);
    if (r.type === 'plank') {
      M4.compose(this._zero, this._idQ, { x: b.hx * 2, y: b.hy * 2, z: b.hz * 2 }, this._m4b);
      M4.mul(pivotM, this._m4b, this._m4c);
      const mat = DOMINO_MATS[b.material] || DOMINO_MATS[1];
      this._emitDraw(this.meshUnitBox, this._m4c, mat, shadowPass);
    } else if (r.type === 'pendulum') {
      M4.compose(r.rodOffset, this._idQ, r.rodScale, this._m4b);
      M4.mul(pivotM, this._m4b, this._m4c);
      const rodMat = DOMINO_MATS[6];
      this._emitDraw(this.meshCyl, this._m4c, rodMat, shadowPass);
      M4.compose(r.bobOffset, this._idQ, r.bobR * 2, this._m4b);
      M4.mul(pivotM, this._m4b, this._m4c);
      const bobMat = DOMINO_MATS[r.bobMaterial] || DOMINO_MATS[6];
      this._emitDraw(this.meshSphere, this._m4c, bobMat, shadowPass);
    }
  }

  _drawShards(world) {
    const gl = this.gl;
    const u = this.uMain;
    const mat = DOMINO_MATS[7];
    this._setMat(u, mat);
    for (const b of world.bodies) {
      if (b.dead || b.tag !== 'shard') continue;
      const model = M4.compose(b.pos, b.quat, { x: b.hx * 2, y: b.hy * 2, z: b.hz * 2 }, this._m4a);
      gl.uniformMatrix4fv(u.uModel, false, model.m);
      gl.bindVertexArray(this.meshUnitBox.vao);
      gl.drawElements(gl.TRIANGLES, this.meshUnitBox.count, gl.UNSIGNED_INT, 0);
    }
  }

  _emitDraw(mesh, model, mat, shadowPass) {
    const gl = this.gl;
    if (shadowPass) {
      gl.uniformMatrix4fv(this.uShadow.uModel, false, model.m);
    } else {
      this._setMat(this.uMain, mat);
      gl.uniformMatrix4fv(this.uMain.uModel, false, model.m);
    }
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  }

  _drawGlow() {
    const gl = this.gl;
    const list = this.glowList;
    if (!list.length) return;
    const data = this.glowData;
    let o = 0;
    const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    for (const g of list) {
      const lifeK = g.age / g.life;
      let alpha = 1 - lifeK;
      alpha = alpha * alpha * (3 - 2 * alpha); // smooth fade
      if (g.shape === 1) alpha *= 0.85;
      for (let v = 0; v < 6; v++) {
        data[o++] = g.x; data[o++] = g.y; data[o++] = g.z;
        data[o++] = corners[v * 2]; data[o++] = corners[v * 2 + 1];
        data[o++] = g.r; data[o++] = g.g; data[o++] = g.b;
        data[o++] = g.size; data[o++] = alpha; data[o++] = g.shape; data[o++] = 0;
      }
      if (o >= data.length) break;
    }
    const vm = this.view.m;
    const right = [vm[0], vm[4], vm[8]];
    const up = [vm[1], vm[5], vm[9]];
    gl.useProgram(this.progGlow);
    gl.uniformMatrix4fv(this.uGlow.uProj, false, this.proj.m);
    gl.uniformMatrix4fv(this.uGlow.uView, false, this.view.m);
    gl.uniform3fv(this.uGlow.uRight, right);
    gl.uniform3fv(this.uGlow.uUp, up);
    gl.bindVertexArray(this.glowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowVbo);
    const used = Math.min(o, data.length);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, used);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, used / GLOW_STRIDE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}