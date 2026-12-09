/* ============================================================
   renderer.js — full WebGL2 pipeline: sky, terrain, river,
   instanced structures, shadow map, particles, laser, decals
   ============================================================ */
import {
  clamp, m4ident, m4persp, m4lookAt, m4ortho, m4mul, m4model,
  boxGeometry, cylinderGeometry, sphereGeometry,
  createBuffer, vsub, vadd, vmul, vnorm, vcross, vlerp,
} from './core.js';
import { SUN_DIR, LIGHT_COL, SKY_COL, GND_COL, FOG_COL, WATER_Y, heightAt } from './world.js';

const SHADOW_SIZE = 2048;
const MAX_BOX = 2000, MAX_CYL = 700, MAX_SOFT = 2600, MAX_ADD = 2200;
/* instance layout: 13 floats (52 bytes) per instance — start(3) end(3) size(2) color(3) stress(1) flags(1) */
const INST_F32 = 13;
const MAX_BOX_F = MAX_BOX * INST_F32, MAX_CYL_F = MAX_CYL * INST_F32;

/* ---------------- shader sources ---------------- */
const QUAKE_GLSL = `
vec3 quakeOffset(vec3 base, float t, float amp) {
  if (amp <= 0.0001) return vec3(0.0);
  float env = smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(4.6, 6.6, t));
  float w = 7.0;
  float s = base.x < 0.0 ? -1.0 : 1.0;
  return vec3(
    s * amp * 0.85 * env * sin(w * t + base.z * 0.05),
    amp * 0.38 * env * sin(w * 1.31 * t + base.x * 0.07 + 1.7),
    s * amp * 0.5 * env * sin(w * 0.71 * t + base.x * 0.035 + 0.6));
}`;

const SHADOW_GLSL = `
precision highp sampler2DShadow;
uniform mat4 uShadowMat;
uniform sampler2DShadow uShadow;
float shadowAt(vec3 w, vec3 n) {
  vec4 lp = uShadowMat * vec4(w + n * 0.42, 1.0);
  vec3 sp = lp.xyz / lp.w * 0.5 + 0.5;
  if (sp.z > 1.0 || sp.x < 0.0 || sp.x > 1.0 || sp.y < 0.0 || sp.y > 1.0) return 1.0;
  float t = 1.45 / ${SHADOW_SIZE}.0;
  float s = texture(uShadow, sp + vec3(-t, -t, 0.0))
          + texture(uShadow, sp + vec3(t, -t, 0.0))
          + texture(uShadow, sp + vec3(-t, t, 0.0))
          + texture(uShadow, sp + vec3(t, t, 0.0));
  return s * 0.25;
}`;

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uCamRight, uCamUp, uCamFwd, uSunDir;
uniform float uTanFov, uAspect;
out vec4 fragColor;
void main() {
  vec3 ray = normalize(uCamFwd + uCamRight * vNdc.x * uTanFov * uAspect + uCamUp * vNdc.y * uTanFov);
  float y = ray.y;
  vec3 zenith = vec3(0.09, 0.20, 0.40);
  vec3 mid = vec3(0.44, 0.56, 0.70);
  vec3 horizon = vec3(0.99, 0.77, 0.52);
  vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.16, y));
  col = mix(col, zenith, smoothstep(0.14, 0.62, y));
  col = mix(col, vec3(0.83, 0.74, 0.64), smoothstep(0.02, -0.12, y));
  float sd = max(dot(ray, uSunDir), 0.0);
  col += vec3(1.0, 0.86, 0.62) * (pow(sd, 900.0) * 14.0 + pow(sd, 90.0) * 0.55 + pow(sd, 7.0) * 0.16);
  fragColor = vec4(col, 1.0);
}`;

const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
uniform mat4 uVP;
uniform float uQuakeT, uQuakeAmp;
out vec3 vWorld; out vec3 vNrm; out vec3 vCol;
${QUAKE_GLSL}
void main() {
  vec3 w = aPos + quakeOffset(aPos, uQuakeT, uQuakeAmp);
  vWorld = w; vNrm = aNrm; vCol = aCol;
  gl_Position = uVP * vec4(w, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNrm; in vec3 vCol;
uniform vec3 uCam, uLightDir, uLightCol, uSkyCol, uGndCol, uFogCol;
uniform float uFogDen;
${SHADOW_GLSL}
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vNrm);
  float grain = hash(floor(vWorld.xz * 3.1)) * 0.09 + hash(floor(vWorld.xz * 0.63)) * 0.06;
  vec3 base = vCol * (0.93 + grain);
  float ndl = max(dot(n, uLightDir), 0.0);
  float sh = shadowAt(vWorld, n);
  vec3 hemi = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) * 0.62;
  vec3 col = base * (uLightCol * ndl * sh + hemi);
  float d = length(vWorld - uCam);
  float f = 1.0 - exp(-pow(d * uFogDen, 1.35));
  col = mix(col, uFogCol, clamp(f, 0.0, 0.88));
  float lowHaze = exp(-max(0.0, vWorld.y + 8.0) * 0.022) * 0.24 * smoothstep(26.0, 130.0, d);
  col = mix(col, vec3(0.82, 0.74, 0.66), lowHaze);
  fragColor = vec4(col, 1.0);
}`;

const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform mat4 uVP;
uniform float uTime;
out vec3 vWorld; out vec3 vNrm;
float waveH(vec2 xz, float t) {
  float h = 0.0;
  h += sin(xz.x * 0.55 + t * 1.9) * 0.16;
  h += sin(xz.x * 1.3 - xz.y * 0.4 + t * 2.6) * 0.09;
  h += sin(xz.y * 0.8 + t * 1.4 + xz.x * 0.2) * 0.11;
  h += sin(xz.y * 2.2 - t * 3.4) * 0.045;
  return h;
}
void main() {
  vec2 xz = aPos;
  float h = waveH(xz, uTime);
  vec3 w = vec3(xz.x, h, xz.y);
  float e = 0.45;
  float hx = waveH(xz + vec2(e, 0.0), uTime) - waveH(xz - vec2(e, 0.0), uTime);
  float hz = waveH(xz + vec2(0.0, e), uTime) - waveH(xz - vec2(0.0, e), uTime);
  vNrm = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));
  vWorld = w;
  gl_Position = uVP * vec4(w, 1.0);
}`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNrm;
uniform vec3 uCam, uLightDir, uLightCol, uSkyCol;
uniform float uTime;
uniform int uRingCount;
uniform vec4 uRings[24];
out vec4 fragColor;
void main() {
  vec3 n = normalize(vNrm);
  vec3 v = normalize(uCam - vWorld);
  vec3 l = uLightDir;
  /* turquoise-and-slate flow */
  float flow = sin(vWorld.x * 0.32 - uTime * 1.15) * sin(vWorld.z * 0.27 + uTime * 0.8)
             + 0.5 * sin(vWorld.z * 0.71 - uTime * 1.7 + vWorld.x * 0.2);
  vec3 deep = vec3(0.13, 0.26, 0.31);
  vec3 turq = vec3(0.16, 0.60, 0.57);
  vec3 base = mix(deep, turq, 0.5 + 0.5 * flow * 0.6);
  base = mix(base, vec3(0.24, 0.34, 0.38), smoothstep(6.0, 19.0, abs(vWorld.x)));
  /* specular sun glint */
  vec3 h = normalize(l + v);
  float spec = pow(max(dot(n, h), 0.0), 130.0) * 1.7;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.4);
  vec3 col = base * (uLightCol * 0.62 + vec3(0.30, 0.36, 0.44));
  col = mix(col, vec3(0.55, 0.66, 0.80), fres * 0.55);
  col += uLightCol * spec;
  /* shore foam */
  float shore = smoothstep(16.5, 20.5, abs(vWorld.x));
  float fn = sin(vWorld.z * 2.4 + uTime * 2.2) * sin(vWorld.x * 3.1 - uTime * 1.4);
  col = mix(col, vec3(0.88, 0.94, 0.95), shore * (0.30 + 0.22 * fn));
  /* impact splash rings */
  float foam = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= uRingCount) break;
    vec4 r = uRings[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 4.5) continue;
    float rad = age * 8.5;
    float d = abs(length(vWorld.xz - r.xy) - rad);
    foam += exp(-d * d * 0.85) * (1.0 - age / 4.5) * r.w;
  }
  foam = clamp(foam, 0.0, 1.3);
  col = mix(col, vec3(0.92, 0.97, 0.98), clamp(foam, 0.0, 0.9));
  float dcam = length(vWorld - uCam);
  float f = 1.0 - exp(-pow(dcam * 0.0042, 1.3));
  col = mix(col, vec3(0.80, 0.74, 0.68), clamp(f, 0.0, 0.7));
  fragColor = vec4(col, 1.0);
}`;

const INST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 iStart;
layout(location=3) in vec3 iEnd;
layout(location=4) in vec2 iSize;
layout(location=5) in vec3 iColor;
layout(location=6) in float iStress;
layout(location=7) in float iFlags;
uniform mat4 uVP;
out vec3 vWorld; out vec3 vNrm; out vec3 vColor; out float vStress; out float vFlags;
void main() {
  vec3 axis = iEnd - iStart;
  float len = max(length(axis), 0.0001);
  vec3 ay = axis / len;
  vec3 ref = abs(ay.y) > 0.94 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 ax = normalize(cross(ref, ay));
  vec3 az = cross(ay, ax);
  vec3 local = vec3(aPos.x * iSize.x, aPos.y * len, aPos.z * iSize.y);
  vec3 world = iStart + ax * local.x + ay * local.y + az * local.z;
  vNrm = normalize(ax * aNrm.x + ay * aNrm.y + az * aNrm.z);
  vWorld = world; vColor = iColor; vStress = iStress; vFlags = iFlags;
  gl_Position = uVP * vec4(world, 1.0);
}`;

const INST_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNrm; in vec3 vColor; in float vStress; in float vFlags;
uniform vec3 uCam, uLightDir, uLightCol, uSkyCol, uGndCol, uFogCol;
uniform float uFogDen, uXray, uTime;
${SHADOW_GLSL}
out vec4 fragColor;
void main() {
  vec3 n = normalize(vNrm);
  float s = clamp(abs(vStress), 0.0, 1.25);
  vec3 base = vColor;
  float glow = 0.0;
  if (uXray > 0.5) {
    vec3 tc = mix(vec3(0.04, 0.30, 0.95), vec3(0.25, 1.0, 1.0), s);
    vec3 cc = mix(vec3(1.0, 0.72, 0.08), vec3(1.0, 0.08, 0.38), s);
    base = (vStress >= 0.0) ? tc : cc;
    base = mix(base, vec3(1.0, 0.96, 0.88), smoothstep(0.82, 1.15, s));
    glow = s * s * 0.9;
  } else {
    vec3 amber = vec3(1.0, 0.60, 0.10);
    vec3 crimson = vec3(1.0, 0.15, 0.09);
    vec3 white = vec3(1.0, 0.93, 0.86);
    vec3 hot = mix(amber, crimson, smoothstep(0.32, 0.78, s));
    hot = mix(hot, white, smoothstep(0.78, 1.1, s));
    float heat = smoothstep(0.10, 0.92, s);
    base = mix(base, hot, heat);
    glow = s * s * 0.75 * heat;
  }
  float emis = mod(vFlags, 2.0) > 0.5 ? 1.0 : 0.0;
  float ndl = max(dot(n, uLightDir), 0.0);
  float sh = shadowAt(vWorld, n);
  vec3 hemi = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) * 0.62;
  float lightMix = uXray > 0.5 ? 0.55 : 1.0;
  vec3 col = base * (uLightCol * ndl * sh * lightMix + hemi * lightMix);
  col += base * emis * (1.15 + 0.25 * sin(uTime * 2.0 + vWorld.x));
  vec3 glowCol = mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.9, 0.8), smoothstep(0.6, 1.1, s));
  col += glowCol * glow;
  float d = length(vWorld - uCam);
  float f = 1.0 - exp(-pow(d * uFogDen, 1.35));
  col = mix(col, uFogCol, clamp(f, 0.0, 0.85) * (1.0 - uXray * 0.6));
  fragColor = vec4(col, 1.0);
}`;

const OBJ_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uVP, uModel;
out vec3 vWorld; out vec3 vNrm;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNrm = mat3(uModel) * aNrm;
  gl_Position = uVP * w;
}`;

const OBJ_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNrm;
uniform vec3 uCam, uLightDir, uLightCol, uSkyCol, uGndCol, uColor, uEmisCol;
uniform float uEmis, uFogDen;
${SHADOW_GLSL}
out vec4 fragColor;
void main() {
  vec3 n = normalize(vNrm);
  float ndl = max(dot(n, uLightDir), 0.0);
  float sh = shadowAt(vWorld, n);
  vec3 hemi = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) * 0.62;
  vec3 col = uColor * (uLightCol * ndl * sh + hemi) + uEmisCol * uEmis;
  float d = length(vWorld - uCam);
  float f = 1.0 - exp(-pow(d * uFogDen, 1.35));
  col = mix(col, vec3(0.80, 0.74, 0.68), clamp(f, 0.0, 0.8));
  fragColor = vec4(col, 1.0);
}`;

const POINTS_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
layout(location=2) in vec4 aCol;
uniform mat4 uVP;
uniform float uScale;
out vec4 vCol;
void main() {
  vCol = aCol;
  vec4 cp = uVP * vec4(aPos, 1.0);
  gl_Position = cp;
  gl_PointSize = clamp(aSize * uScale / max(cp.w, 0.1), 1.0, 220.0);
}`;

const POINTS_FS = `#version 300 es
precision highp float;
in vec4 vCol;
uniform float uAdd;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = smoothstep(1.0, 0.22, d) * vCol.a;
  if (a < 0.004) discard;
  fragColor = vec4(vCol.rgb * mix(1.0, a, uAdd), a);
}`;

const LASER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aSide;
uniform mat4 uVP;
out float vSide;
void main() {
  vSide = aSide;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const LASER_FS = `#version 300 es
precision highp float;
in float vSide;
uniform float uTime;
out vec4 fragColor;
void main() {
  float a = pow(1.0 - abs(vSide), 1.7);
  float flick = 0.82 + 0.18 * sin(uTime * 61.0);
  vec3 col = vec3(1.0, 0.14, 0.10) * a * 2.4 * flick
           + vec3(1.0, 0.82, 0.72) * pow(1.0 - abs(vSide), 7.0) * 2.0;
  fragColor = vec4(col * a, a);
}`;

const DECAL_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in float aAge;
uniform mat4 uVP;
out vec2 vUV; out float vAge;
void main() {
  vUV = aUV; vAge = aAge;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const DECAL_FS = `#version 300 es
precision highp float;
in vec2 vUV; in float vAge;
out vec4 fragColor;
void main() {
  float r = length(vUV);
  if (r > 1.0) discard;
  float fade = 1.0 - smoothstep(0.55, 1.0, vAge);
  float a = pow(1.0 - r, 1.6) * 0.82 * fade;
  vec3 col = mix(vec3(0.07, 0.055, 0.05), vec3(0.22, 0.13, 0.08), r);
  fragColor = vec4(col, a);
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

const DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform float uQuakeT, uQuakeAmp;
${QUAKE_GLSL}
void main() {
  gl_Position = uVP * vec4(aPos + quakeOffset(aPos, uQuakeT, uQuakeAmp), 1.0);
}`;

const INST_DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iStart;
layout(location=3) in vec3 iEnd;
layout(location=4) in vec2 iSize;
uniform mat4 uVP;
void main() {
  vec3 axis = iEnd - iStart;
  float len = max(length(axis), 0.0001);
  vec3 ay = axis / len;
  vec3 ref = abs(ay.y) > 0.94 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 ax = normalize(cross(ref, ay));
  vec3 az = cross(ay, ax);
  vec3 local = vec3(aPos.x * iSize.x, aPos.y * len, aPos.z * iSize.y);
  gl_Position = uVP * vec4(iStart + ax * local.x + ay * local.y + az * local.z, 1.0);
}`;

const OBJ_DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP, uModel;
void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;

/* ---------------- renderer ---------------- */
export function createRenderer(gl) {
  _gl = gl;
  const R = { gl };

  /* programs */
  const P = (vs, fs, label) => {
    const p = createProgramLocal(gl, vs, fs, label);
    return p;
  };
  function createProgramLocal(gl, vsSrc, fsSrc, label) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error(`[vert:${label}] ` + gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(`[frag:${label}] ` + gl.getShaderInfoLog(fs));
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[link:${label}] ` + gl.getProgramInfoLog(p));
    const cache = new Map();
    return {
      p,
      u(n) { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n)); return cache.get(n); },
      use() { gl.useProgram(p); return this; },
    };
  }

  R.sky = P(SKY_VS, SKY_FS, 'sky');
  R.terrain = P(TERRAIN_VS, TERRAIN_FS, 'terrain');
  R.water = P(WATER_VS, WATER_FS, 'water');
  R.inst = P(INST_VS, INST_FS, 'inst');
  R.obj = P(OBJ_VS, OBJ_FS, 'obj');
  R.points = P(POINTS_VS, POINTS_FS, 'points');
  R.laser = P(LASER_VS, LASER_FS, 'laser');
  R.decal = P(DECAL_VS, DECAL_FS, 'decal');
  R.depthTerrain = P(DEPTH_VS, DEPTH_FS, 'depthTerrain');
  R.depthInst = P(INST_DEPTH_VS, DEPTH_FS, 'depthInst');
  R.depthObj = P(OBJ_DEPTH_VS, DEPTH_FS, 'depthObj');

  /* geometry */
  const box = boxGeometry(), cyl = cylinderGeometry(), sph = sphereGeometry();

  /* terrain buffers (filled by world via setTerrain) */
  R.terrainBuf = { pos: null, nrm: null, col: null, idx: null, vao: null, count: 0 };
  R.waterBuf = { pos: null, idx: null, vao: null, count: 0 };

  R.setTerrain = (mesh) => {
    const g = R.gl;
    R.terrainBuf.pos = createBuffer(g, g.ARRAY_BUFFER, mesh.pos);
    R.terrainBuf.nrm = createBuffer(g, g.ARRAY_BUFFER, mesh.nrm);
    R.terrainBuf.col = createBuffer(g, g.ARRAY_BUFFER, mesh.col);
    R.terrainBuf.idx = createBuffer(g, g.ELEMENT_ARRAY_BUFFER, mesh.idx);
    R.terrainBuf.count = mesh.count;
    const vao = g.createVertexArray();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, R.terrainBuf.pos);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ARRAY_BUFFER, R.terrainBuf.nrm);
    g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 3, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ARRAY_BUFFER, R.terrainBuf.col);
    g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 3, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.terrainBuf.idx);
    g.bindVertexArray(null);
    R.terrainBuf.vao = vao;
  };

  R.setWater = (mesh) => {
    const g = R.gl;
    R.waterBuf.pos = createBuffer(g, g.ARRAY_BUFFER, mesh.pos);
    R.waterBuf.idx = createBuffer(g, g.ELEMENT_ARRAY_BUFFER, mesh.idx);
    R.waterBuf.count = mesh.count;
    const vao = g.createVertexArray();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, R.waterBuf.pos);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.waterBuf.idx);
    g.bindVertexArray(null);
    R.waterBuf.vao = vao;
  };

  /* instanced geometry VAOs (box + cylinder share instance layout) */
  const instLayout = (g, geoBufPos, geoBufNrm, instBuf) => {
    g.bindBuffer(g.ARRAY_BUFFER, geoBufPos);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ARRAY_BUFFER, geoBufNrm);
    g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 3, g.FLOAT, false, 0, 0);
    const S = 52;
    g.bindBuffer(g.ARRAY_BUFFER, instBuf);
    g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 3, g.FLOAT, false, S, 0); g.vertexAttribDivisor(2, 1);
    g.enableVertexAttribArray(3); g.vertexAttribPointer(3, 3, g.FLOAT, false, S, 12); g.vertexAttribDivisor(3, 1);
    g.enableVertexAttribArray(4); g.vertexAttribPointer(4, 2, g.FLOAT, false, S, 24); g.vertexAttribDivisor(4, 1);
    g.enableVertexAttribArray(5); g.vertexAttribPointer(5, 3, g.FLOAT, false, S, 32); g.vertexAttribDivisor(5, 1);
    g.enableVertexAttribArray(6); g.vertexAttribPointer(6, 1, g.FLOAT, false, S, 44); g.vertexAttribDivisor(6, 1);
    g.enableVertexAttribArray(7); g.vertexAttribPointer(7, 1, g.FLOAT, false, S, 48); g.vertexAttribDivisor(7, 1);
  };

  R.instBoxBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(MAX_BOX * 13), gl.DYNAMIC_DRAW);
  R.instCylBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(MAX_CYL * 13), gl.DYNAMIC_DRAW);
  R.instData = new Float32Array(MAX_BOX * 13);
  R.instCylData = new Float32Array(MAX_CYL * 13);
  R.instBoxCount = 0; R.instCylCount = 0;

  const boxPos = createBuffer(gl, gl.ARRAY_BUFFER, box.pos);
  const boxNrm = createBuffer(gl, gl.ARRAY_BUFFER, box.nrm);
  const boxIdx = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, box.idx);
  const cylPos = createBuffer(gl, gl.ARRAY_BUFFER, cyl.pos);
  const cylNrm = createBuffer(gl, gl.ARRAY_BUFFER, cyl.nrm);
  const cylIdx = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, cyl.idx);
  R.boxCount = box.idx.length; R.cylCount = cyl.idx.length;

  const vaoBox = gl.createVertexArray();
  gl.bindVertexArray(vaoBox);
  instLayout(gl, boxPos, boxNrm, R.instBoxBuf);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boxIdx);
  gl.bindVertexArray(null);
  R.vaoBox = vaoBox;

  const vaoCyl = gl.createVertexArray();
  gl.bindVertexArray(vaoCyl);
  instLayout(gl, cylPos, cylNrm, R.instCylBuf);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cylIdx);
  gl.bindVertexArray(null);
  R.vaoCyl = vaoCyl;

  /* depth-only instanced VAO (reuses instance buffers) */
  const vaoBoxD = gl.createVertexArray();
  gl.bindVertexArray(vaoBoxD);
  gl.bindBuffer(gl.ARRAY_BUFFER, boxPos);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  {
    const S = 52;
    gl.bindBuffer(gl.ARRAY_BUFFER, R.instBoxBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, S, 12); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, S, 24); gl.vertexAttribDivisor(4, 1);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boxIdx);
  gl.bindVertexArray(null);
  R.vaoBoxD = vaoBoxD;

  const vaoCylD = gl.createVertexArray();
  gl.bindVertexArray(vaoCylD);
  gl.bindBuffer(gl.ARRAY_BUFFER, cylPos);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  {
    const S = 52;
    gl.bindBuffer(gl.ARRAY_BUFFER, R.instCylBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, S, 12); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, S, 24); gl.vertexAttribDivisor(4, 1);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cylIdx);
  gl.bindVertexArray(null);
  R.vaoCylD = vaoCylD;

  /* sphere */
  R.sphPos = createBuffer(gl, gl.ARRAY_BUFFER, sph.pos);
  R.sphNrm = createBuffer(gl, gl.ARRAY_BUFFER, sph.nrm);
  R.sphIdx = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, sph.idx);
  R.sphCount = sph.idx.length;
  const vaoSph = gl.createVertexArray();
  gl.bindVertexArray(vaoSph);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.sphPos);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.sphNrm);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.sphIdx);
  gl.bindVertexArray(null);
  R.vaoSph = vaoSph;
  const vaoSphD = gl.createVertexArray();
  gl.bindVertexArray(vaoSphD);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.sphPos);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.sphIdx);
  gl.bindVertexArray(null);
  R.vaoSphD = vaoSphD;

  /* particles */
  R.softBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(MAX_SOFT * 8), gl.DYNAMIC_DRAW);
  R.addBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(MAX_ADD * 8), gl.DYNAMIC_DRAW);
  R.softData = new Float32Array(MAX_SOFT * 8);
  R.addData = new Float32Array(MAX_ADD * 8);
  const mkPointVAO = (buf) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
    return v;
  };
  R.vaoSoft = mkPointVAO(R.softBuf);
  R.vaoAdd = mkPointVAO(R.addBuf);

  /* laser strip */
  R.laserBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(64 * 4), gl.DYNAMIC_DRAW);
  const vaoLaser = gl.createVertexArray();
  gl.bindVertexArray(vaoLaser);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.laserBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
  gl.bindVertexArray(null);
  R.vaoLaser = vaoLaser;

  /* decals */
  R.decalBuf = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(16 * 4 * 6), gl.DYNAMIC_DRAW);
  const vaoDecal = gl.createVertexArray();
  gl.bindVertexArray(vaoDecal);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.decalBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
  gl.bindVertexArray(null);
  R.vaoDecal = vaoDecal;

  /* empty VAO for sky */
  R.vaoEmpty = gl.createVertexArray();

  /* shadow FBO */
  const g = gl;
  R.shadowTex = g.createTexture();
  g.bindTexture(g.TEXTURE_2D, R.shadowTex);
  g.texImage2D(g.TEXTURE_2D, 0, g.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, g.DEPTH_COMPONENT, g.UNSIGNED_INT, null);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_FUNC, g.LEQUAL);
  R.shadowFBO = g.createFramebuffer();
  g.bindFramebuffer(g.FRAMEBUFFER, R.shadowFBO);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, R.shadowTex, 0);
  g.drawBuffers([g.NONE]);
  g.readBuffer(g.NONE);
  if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) {
    throw new Error('shadow framebuffer incomplete');
  }
  g.bindFramebuffer(g.FRAMEBUFFER, null);

  /* light matrices */
  const lightCenter = [0, 24, 0];
  const lightEye = vadd(lightCenter, vmul(SUN_DIR, 260));
  const lightView = m4lookAt(lightEye, lightCenter, [0, 1, 0]);
  const lightOrtho = m4ortho(-138, 138, -138, 138, 20, 560);
  const bias = m4ident();
  bias[10] = 0.5; bias[11] = 0.5; bias[12] = 0.5; bias[13] = 0.5; bias[14] = 0.5;
  R.shadowMat = m4mul(bias, m4mul(lightOrtho, lightView));

  /* ring uniform storage */
  R.ringData = new Float32Array(24 * 4);

  R.render = (scene) => renderScene(R, scene);
  return R;
}

/* ---------------- instance filling ---------------- */
function putInst(d, o, ax, ay, az, bx, by, bz, sx, sz, r, gcol, b, stress, flags) {
  d[o] = ax; d[o + 1] = ay; d[o + 2] = az;
  d[o + 3] = bx; d[o + 4] = by; d[o + 5] = bz;
  d[o + 6] = sx; d[o + 7] = sz;
  d[o + 8] = r; d[o + 9] = gcol; d[o + 10] = b;
  d[o + 11] = stress; d[o + 12] = flags;
  return o + 13;
}

function blockBasis(ay) {
  const ref = Math.abs(ay[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0];
  const ax = vnorm(vcross(ref, ay));
  const az = vcross(ay, ax);
  return [ax, az];
}

function fillInstances(R, sim, time) {
  const nodes = sim.nodes, members = sim.members, blocks = sim.st.blocks;
  /* ob/oc are FLOAT OFFSETS into the instance arrays (INST_F32 floats per instance);
     caps are checked in floats, and the final draw counts are offset / INST_F32. */
  let ob = 0, oc = 0;
  const db = R.instData, dc = R.instCylData;

  for (const m of members) {
    if (m.broken || m.hide) continue;
    const a = nodes[m.a].p, b = nodes[m.b].p;
    if (m.cyl) {
      if (oc + INST_F32 <= MAX_CYL_F) oc = putInst(dc, oc, a[0], a[1], a[2], b[0], b[1], b[2], m.sx, m.sz, m.col[0], m.col[1], m.col[2], m.stress, 0);
    } else {
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, a[0], a[1], a[2], b[0], b[1], b[2], m.sx, m.sz, m.col[0], m.col[1], m.col[2], m.stress, 0);
    }
  }

  for (const bl of blocks) {
    let stress = 0;
    if (bl.m !== undefined && members[bl.m]) {
      stress = members[bl.m].broken ? 1.25 : members[bl.m].stress;
    }
    if (bl.t === 'span') {
      if (bl.mHide !== undefined && members[bl.mHide] && members[bl.mHide].broken) continue;
      const a = nodes[bl.a].p, b = nodes[bl.b].p;
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const ay = [dx / len, dy / len, dz / len];
      const [axv, azv] = blockBasis(ay);
      const ox = axv[0] * bl.off[0] + azv[0] * bl.off[1];
      const oy = axv[1] * bl.off[0] + azv[1] * bl.off[1];
      const oz = axv[2] * bl.off[0] + azv[2] * bl.off[1];
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, a[0] + ox, a[1] + oy, a[2] + oz, b[0] + ox, b[1] + oy, b[2] + oz, bl.w, bl.h, bl.col[0], bl.col[1], bl.col[2], stress, bl.flags);
    } else if (bl.t === 'box') {
      const p = bl.p;
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, p[0], p[1] - bl.wy / 2, p[2], p[0], p[1] + bl.wy / 2, p[2], bl.wz, bl.wx, bl.col[0], bl.col[1], bl.col[2], stress, bl.flags);
    } else if (bl.t === 'orient') {
      const p = nodes[bl.node].p;
      const d = bl.dir;
      const hx = d[0] * bl.sy / 2, hy = d[1] * bl.sy / 2, hz = d[2] * bl.sy / 2;
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, p[0] - hx, p[1] - hy, p[2] - hz, p[0] + hx, p[1] + hy, p[2] + hz, bl.sx, bl.sz, bl.col[0], bl.col[1], bl.col[2], stress, bl.flags);
    }
  }

  /* vehicles */
  if (sim.assembly > 0.85) {
    for (const v of sim.vehicles) {
      if (!v.alive || !v.rp) continue;
      const p = v.rp;
      let dx = v.rdir ? v.rdir[0] : 1, dy = v.rdir ? v.rdir[1] : 0;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const wob = Math.sin(time * 2.6 + v.phase) * 0.05;
      /* body sits on the slab (slab top ≈ p - 0.025) */
      const by = p[1] + 0.285;
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, p[0] - dx * 1.3, by - dy * 1.3, p[2] + wob, p[0] + dx * 1.3, by + dy * 1.3, p[2] + wob, 1.15, 0.62, v.col[0], v.col[1], v.col[2], 0, 0);
      /* glowing cabin */
      const cy = p[1] + 0.78;
      if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, p[0] - dx * 0.72, cy - dy * 0.72, p[2] + wob, p[0] + dx * 0.72, cy + dy * 0.72, p[2] + wob, 0.95, 0.46, 1.0, 0.88, 0.58, 0, 1);
    }
  }

  /* debris */
  for (const d of sim.debris) {
    if (ob + INST_F32 > MAX_BOX_F) break;
    const cx = Math.cos(d.rot[0]), sxr = Math.sin(d.rot[0]);
    const cy = Math.cos(d.rot[1]), sy = Math.sin(d.rot[1]);
    const cz = Math.cos(d.rot[2]), sz = Math.sin(d.rot[2]);
    const ayx = -cy * sz + sy * cz * sxr;
    const ayy = cz * cx;
    const ayz = sy * sz + cy * cz * sxr;
    const hx = ayx * d.size[1] / 2, hy = ayy * d.size[1] / 2, hz = ayz * d.size[1] / 2;
    ob = putInst(db, ob, d.p[0] - hx, d.p[1] - hy, d.p[2] - hz, d.p[0] + hx, d.p[1] + hy, d.p[2] + hz, d.size[0], d.size[2], d.col[0], d.col[1], d.col[2], 0, d.flags);
  }

  /* wrecking pendulum: crane + chain */
  const P = sim.pendulum;
  if (P) {
    if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, -52, 33, 0, -52, 75, 0, 4, 4, 0.78, 0.58, 0.18, 0, 0);
    if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, -52, 74.4, 0, 1, 74.4, 0, 2.4, 2.8, 0.78, 0.58, 0.18, 0, 0);
    if (ob + INST_F32 <= MAX_BOX_F) ob = putInst(db, ob, -57, 70.5, 0, -57, 75.5, 0, 4.5, 4.5, 0.35, 0.36, 0.4, 0, 0);
    const bp = P.bp || [P.pivot[0], P.pivot[1] - P.L, P.pivot[2]];
    const LINKS = 12;
    for (let j = 0; j < LINKS; j++) {
      if (oc + INST_F32 > MAX_CYL_F) break;
      const t0 = j / LINKS, t1 = (j + 1) / LINKS;
      const s0 = vlerp(P.pivot, bp, t0), s1 = vlerp(P.pivot, bp, t1);
      oc = putInst(dc, oc, s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], 0.42, 0.42, 0.24, 0.24, 0.27, 0, 0);
    }
  }

  /* convert float offsets → instance counts for the draw calls */
  R.instBoxCount = ob / INST_F32;
  R.instCylCount = oc / INST_F32;
  gl_bindInst(R);
}

let _gl = null;
function gl_bindInst(R) {
  const g = _gl;
  /* upload exactly the written floats — never more than the buffer holds */
  const nb = Math.min(R.instBoxCount * INST_F32, R.instData.length);
  const nc = Math.min(R.instCylCount * INST_F32, R.instCylData.length);
  g.bindBuffer(g.ARRAY_BUFFER, R.instBoxBuf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, R.instData.subarray(0, nb));
  g.bindBuffer(g.ARRAY_BUFFER, R.instCylBuf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, R.instCylData.subarray(0, nc));
}

function fillParticles(R, sim) {
  let o = 0;
  const d = R.softData;
  for (const p of sim.soft) {
    if (o >= d.length) break;
    const t = p.life / p.max;
    const a = Math.min(1, p.life * 5) * (1 - t) * 0.72;
    d[o] = p.p[0]; d[o + 1] = p.p[1]; d[o + 2] = p.p[2]; d[o + 3] = p.size;
    d[o + 4] = p.col[0]; d[o + 5] = p.col[1]; d[o + 6] = p.col[2]; d[o + 7] = a;
    o += 8;
  }
  R.softCount = o / 8;
  o = 0;
  const da = R.addData;
  for (const p of sim.add) {
    if (o >= da.length) break;
    const t = p.life / p.max;
    const a = (1 - t) * (1 - t * 0.4);
    da[o] = p.p[0]; da[o + 1] = p.p[1]; da[o + 2] = p.p[2]; da[o + 3] = p.size;
    da[o + 4] = p.col[0]; da[o + 5] = p.col[1]; da[o + 6] = p.col[2]; da[o + 7] = a;
    o += 8;
  }
  R.addCount = o / 8;
  const g = _gl;
  g.bindBuffer(g.ARRAY_BUFFER, R.softBuf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, d.subarray(0, R.softCount * 8));
  g.bindBuffer(g.ARRAY_BUFFER, R.addBuf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, da.subarray(0, R.addCount * 8));
}

/* ---------------- main render ---------------- */
function renderScene(R, scene) {
  const g = _gl;
  const { sim, cam } = scene;
  fillInstances(R, sim, scene.time);
  fillParticles(R, sim);

  const qT = sim.quake.t >= 0 ? sim.quake.t : 0;
  const qA = sim.quake.t >= 0 ? sim.quake.amp * scene.quakeScale : 0;

  /* ---- shadow pass ---- */
  g.bindFramebuffer(g.FRAMEBUFFER, R.shadowFBO);
  g.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  g.clear(g.DEPTH_BUFFER_BIT);
  g.enable(g.DEPTH_TEST);
  g.depthMask(true);
  g.disable(g.BLEND);
  g.polygonOffset(1.6, 4.0);

  R.depthTerrain.use();
  g.uniformMatrix4fv(R.depthTerrain.u('uVP'), false, R.shadowMat);
  g.uniform1f(R.depthTerrain.u('uQuakeT'), qT);
  g.uniform1f(R.depthTerrain.u('uQuakeAmp'), qA);
  g.bindVertexArray(R.terrainBuf.vao);
  g.drawElements(g.TRIANGLES, R.terrainBuf.count, g.UNSIGNED_INT, 0);

  R.depthInst.use();
  g.uniformMatrix4fv(R.depthInst.u('uVP'), false, R.shadowMat);
  g.bindVertexArray(R.vaoBoxD);
  if (R.instBoxCount) g.drawElementsInstanced(g.TRIANGLES, R.boxCount, g.UNSIGNED_SHORT, 0, R.instBoxCount);
  g.bindVertexArray(R.vaoCylD);
  if (R.instCylCount) g.drawElementsInstanced(g.TRIANGLES, R.cylCount, g.UNSIGNED_SHORT, 0, R.instCylCount);

  const objs = [];
  if (sim.pendulum && sim.pendulum.bp) objs.push({ p: sim.pendulum.bp, r: sim.pendulum.R });
  if (sim.meteor) objs.push({ p: sim.meteor.p, r: sim.meteor.r });
  if (objs.length) {
    R.depthObj.use();
    g.uniformMatrix4fv(R.depthObj.u('uVP'), false, R.shadowMat);
    g.bindVertexArray(R.vaoSphD);
    for (const o of objs) {
      g.uniformMatrix4fv(R.depthObj.u('uModel'), false, m4model(o.p, [o.r * 2, o.r * 2, o.r * 2]));
      g.drawElements(g.TRIANGLES, R.sphCount, g.UNSIGNED_SHORT, 0);
    }
  }
  g.polygonOffset(0, 0);

  /* ---- main pass ---- */
  g.bindFramebuffer(g.FRAMEBUFFER, null);
  g.viewport(0, 0, scene.w, scene.h);
  g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
  g.enable(g.DEPTH_TEST);
  g.depthMask(true);
  g.disable(g.CULL_FACE);
  g.disable(g.BLEND);

  /* sky */
  g.depthMask(false);
  g.disable(g.DEPTH_TEST);
  R.sky.use();
  g.bindVertexArray(R.vaoEmpty);
  g.uniform3fv(R.sky.u('uCamRight'), cam.right);
  g.uniform3fv(R.sky.u('uCamUp'), cam.up);
  g.uniform3fv(R.sky.u('uCamFwd'), cam.fwd);
  g.uniform3fv(R.sky.u('uSunDir'), SUN_DIR);
  g.uniform1f(R.sky.u('uTanFov'), cam.tanFov);
  g.uniform1f(R.sky.u('uAspect'), cam.aspect);
  g.drawArrays(g.TRIANGLES, 0, 3);
  g.enable(g.DEPTH_TEST);
  g.depthMask(true);

  /* shared lighting uniforms helper */
  const setLight = (prog) => {
    g.uniform3fv(prog.u('uCam'), cam.eye);
    g.uniform3fv(prog.u('uLightDir'), SUN_DIR);
    g.uniform3fv(prog.u('uLightCol'), LIGHT_COL);
    g.uniform3fv(prog.u('uSkyCol'), SKY_COL);
    g.uniform3fv(prog.u('uGndCol'), GND_COL);
    g.uniform3fv(prog.u('uFogCol'), FOG_COL);
    g.uniform1f(prog.u('uFogDen'), 0.0040);
    g.uniformMatrix4fv(prog.u('uShadowMat'), false, R.shadowMat);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, R.shadowTex);
    g.uniform1i(prog.u('uShadow'), 0);
  };

  /* terrain */
  R.terrain.use();
  setLight(R.terrain);
  g.uniformMatrix4fv(R.terrain.u('uVP'), false, cam.vp);
  g.uniform1f(R.terrain.u('uQuakeT'), qT);
  g.uniform1f(R.terrain.u('uQuakeAmp'), qA);
  g.bindVertexArray(R.terrainBuf.vao);
  g.drawElements(g.TRIANGLES, R.terrainBuf.count, g.UNSIGNED_INT, 0);

  /* scorch decals */
  if (sim.decals.length) {
    const dd = new Float32Array(Math.min(16, sim.decals.length) * 4 * 6);
    let o = 0;
    for (const dec of sim.decals.slice(0, 16)) {
      const age = clamp((scene.time - dec.t0) / 30, 0, 1);
      const r = dec.r * (0.65 + 0.35 * Math.min(1, age * 5));
      const y = heightAt(dec.x, dec.z) + 0.28;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const order = [0, 1, 2, 0, 2, 3];
      for (const ci of order) {
        const c = corners[ci];
        dd[o] = dec.x + c[0] * r; dd[o + 1] = y; dd[o + 2] = dec.z + c[1] * r;
        dd[o + 3] = c[0]; dd[o + 4] = c[1]; dd[o + 5] = age;
        o += 6;
      }
    }
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    g.depthMask(false);
    R.decal.use();
    g.uniformMatrix4fv(R.decal.u('uVP'), false, cam.vp);
    g.bindBuffer(g.ARRAY_BUFFER, R.decalBuf);
    g.bufferSubData(g.ARRAY_BUFFER, 0, dd);
    g.bindVertexArray(R.vaoDecal);
    g.drawArrays(g.TRIANGLES, 0, o / 6);
    g.depthMask(true);
    g.disable(g.BLEND);
  }

  /* river */
  R.water.use();
  g.uniformMatrix4fv(R.water.u('uVP'), false, cam.vp);
  g.uniform3fv(R.water.u('uCam'), cam.eye);
  g.uniform3fv(R.water.u('uLightDir'), SUN_DIR);
  g.uniform3fv(R.water.u('uLightCol'), LIGHT_COL);
  g.uniform3fv(R.water.u('uSkyCol'), SKY_COL);
  g.uniform1f(R.water.u('uTime'), scene.time);
  const rings = sim.rings.slice(-24);
  R.ringData.fill(0);
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    R.ringData[i * 4] = r.x; R.ringData[i * 4 + 1] = r.z;
    R.ringData[i * 4 + 2] = r.t0; R.ringData[i * 4 + 3] = r.s;
  }
  g.uniform4fv(R.water.u('uRings[0]'), R.ringData);
  g.uniform1i(R.water.u('uRingCount'), rings.length);
  g.bindVertexArray(R.waterBuf.vao);
  g.drawElements(g.TRIANGLES, R.waterBuf.count, g.UNSIGNED_INT, 0);

  /* structures (instanced) */
  R.inst.use();
  setLight(R.inst);
  g.uniformMatrix4fv(R.inst.u('uVP'), false, cam.vp);
  g.uniform1f(R.inst.u('uXray'), scene.xray);
  g.uniform1f(R.inst.u('uTime'), scene.time);
  g.bindVertexArray(R.vaoBox);
  if (R.instBoxCount) g.drawElementsInstanced(g.TRIANGLES, R.boxCount, g.UNSIGNED_SHORT, 0, R.instBoxCount);
  g.bindVertexArray(R.vaoCyl);
  if (R.instCylCount) g.drawElementsInstanced(g.TRIANGLES, R.cylCount, g.UNSIGNED_SHORT, 0, R.instCylCount);

  /* spheres: wrecking ball + meteor */
  const spheres = [];
  if (sim.pendulum && sim.pendulum.bp) spheres.push({ p: sim.pendulum.bp, r: sim.pendulum.R, col: [0.72, 0.49, 0.24], emis: 0, ec: [0, 0, 0] });
  if (sim.meteor) spheres.push({ p: sim.meteor.p, r: sim.meteor.r, col: [1, 0.5, 0.12], emis: 2.2, ec: [1, 0.55, 0.18] });
  if (spheres.length) {
    R.obj.use();
    setLight(R.obj);
    g.uniformMatrix4fv(R.obj.u('uVP'), false, cam.vp);
    g.bindVertexArray(R.vaoSph);
    for (const s of spheres) {
      g.uniformMatrix4fv(R.obj.u('uModel'), false, m4model(s.p, [s.r * 2, s.r * 2, s.r * 2]));
      g.uniform3fv(R.obj.u('uColor'), s.col);
      g.uniform3fv(R.obj.u('uEmisCol'), s.ec);
      g.uniform1f(R.obj.u('uEmis'), s.emis);
      g.drawElements(g.TRIANGLES, R.sphCount, g.UNSIGNED_SHORT, 0);
    }
  }

  /* particles: soft dust then additive sparks */
  R.points.use();
  g.uniformMatrix4fv(R.points.u('uVP'), false, cam.vp);
  g.uniform1f(R.points.u('uScale'), scene.pointScale);
  g.depthMask(false);
  g.enable(g.BLEND);
  g.bindVertexArray(R.vaoSoft);
  g.uniform1f(R.points.u('uAdd'), 0);
  g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
  if (R.softCount) g.drawArrays(g.POINTS, 0, R.softCount);
  g.bindVertexArray(R.vaoAdd);
  g.uniform1f(R.points.u('uAdd'), 1);
  g.blendFunc(g.ONE, g.ONE);
  if (R.addCount) g.drawArrays(g.POINTS, 0, R.addCount);
  g.disable(g.BLEND);
  g.depthMask(true);

  /* laser cut line */
  if (scene.laser) {
    const { p0, p1 } = scene.laser;
    const dir = vnorm(vsub(p1, p0));
    const side = vnorm(vcross(dir, cam.fwd));
    const W = 0.5;
    const N = 20;
    const ld = new Float32Array((N + 1) * 2 * 4);
    let o = 0;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = vlerp(p0, p1, t);
      const w = W * (0.7 + 0.3 * Math.sin(t * 9 + scene.time * 30));
      ld[o] = p[0] - side[0] * w; ld[o + 1] = p[1] - side[1] * w; ld[o + 2] = p[2] - side[2] * w; ld[o + 3] = -1; o += 4;
      ld[o] = p[0] + side[0] * w; ld[o + 1] = p[1] + side[1] * w; ld[o + 2] = p[2] + side[2] * w; ld[o + 3] = 1; o += 4;
    }
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE);
    g.depthMask(false);
    R.laser.use();
    g.uniformMatrix4fv(R.laser.u('uVP'), false, cam.vp);
    g.uniform1f(R.laser.u('uTime'), scene.time);
    g.bindBuffer(g.ARRAY_BUFFER, R.laserBuf);
    g.bufferSubData(g.ARRAY_BUFFER, 0, ld);
    g.bindVertexArray(R.vaoLaser);
    g.drawArrays(g.TRIANGLE_STRIP, 0, (N + 1) * 2);
    g.depthMask(true);
    g.disable(g.BLEND);
  }

  g.bindVertexArray(null);
}

export function bindRendererGL(R, gl) { _gl = gl; }