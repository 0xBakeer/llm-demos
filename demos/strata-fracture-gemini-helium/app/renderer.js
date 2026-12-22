// Pure WebGL2 renderer for STRATA FRACTURE (zero external libraries, explicit GLSL ES 3.00 precision)

import { clamp, lerp, mat4Invert, mat4LookAt, mat4Multiply, mat4Ortho, mat4Perspective } from './math.js';
import { MAT, SHAPE } from './structures.js';
import { RIVER_Y, buildRiverMesh, buildTerrainMeshes, createBoulderGeometry, createConiferGeometry, generateProps } from './terrain.js';

const MAX_INSTANCES = 4096;
const MAX_PARTICLE_INST = 2048;
const SHADOW_SIZE = 2048;

function compileShader(gl, type, source, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error (${label}): ${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}:vs`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}:fs`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error (${label}): ${log}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const out = {};
  for (const n of names) out[n] = gl.getUniformLocation(prog, n);
  return out;
}

// Unit box centered at origin, extents [-1, +1]
function createBoxGeometry() {
  const p = [
    // +X
    1,-1,-1,  1, 1,-1,  1, 1, 1,   1,-1,-1,  1, 1, 1,  1,-1, 1,
    // -X
   -1,-1, 1, -1, 1, 1, -1, 1,-1,  -1,-1, 1, -1, 1,-1, -1,-1,-1,
    // +Y
   -1, 1, 1,  1, 1, 1,  1, 1,-1,  -1, 1, 1,  1, 1,-1, -1, 1,-1,
    // -Y
   -1,-1,-1,  1,-1,-1,  1,-1, 1,  -1,-1,-1,  1,-1, 1, -1,-1, 1,
    // +Z
   -1,-1, 1,  1,-1, 1,  1, 1, 1,  -1,-1, 1,  1, 1, 1, -1, 1, 1,
    // -Z
    1,-1,-1, -1,-1,-1, -1, 1,-1,   1,-1,-1, -1, 1,-1,  1, 1,-1,
  ];
  const n = [
    1,0,0, 1,0,0, 1,0,0, 1,0,0, 1,0,0, 1,0,0,
   -1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,
    0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0,
    0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,
    0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1,
    0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,
  ];
  return { positions: new Float32Array(p), normals: new Float32Array(n), count: 36 };
}

// Unit cylinder oriented along X axis, x in [-1, +1], radius 1 in YZ
function createCylinderGeometry(segs = 10) {
  const p = [], n = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0), z0 = Math.sin(a0);
    const y1 = Math.cos(a1), z1 = Math.sin(a1);
    // side
    p.push(-1, y0, z0, 1, y0, z0, 1, y1, z1,  -1, y0, z0, 1, y1, z1, -1, y1, z1);
    n.push(0, y0, z0, 0, y0, z0, 0, y1, z1,  0, y0, z0, 0, y1, z1, 0, y1, z1);
    // end caps
    p.push(1, 0, 0, 1, y0, z0, 1, y1, z1);
    n.push(1, 0, 0, 1, 0, 0, 1, 0, 0);
    p.push(-1, 0, 0, -1, y1, z1, -1, y0, z0);
    n.push(-1, 0, 0, -1, 0, 0, -1, 0, 0);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), count: p.length / 3 };
}

// Tapered Roman voussoir arch wedge block oriented along X axis
function createWedgeGeometry() {
  const t = 0.78; // inner soffit slightly narrower than outer extrados
  const v = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], // back
    [-t, -1,  1], [t, -1,  1], [t, 1,  1], [-t, 1,  1], // actually taper along Y (bottom narrower!)
  ];
  // Redefine cleanly: bottom (-Y) tapers slightly inward in X for unmistakable wedge stones!
  const pts = [
    [-t, -1, -1], [t, -1, -1], [1, 1, -1], [-1, 1, -1], // -Z face (0,1,2,3)
    [-t, -1,  1], [t, -1,  1], [1, 1,  1], [-1, 1,  1], // +Z face (4,5,6,7)
  ];
  const quads = [
    [1, 2, 6, 5], // +X
    [4, 7, 3, 0], // -X
    [3, 2, 6, 7], // +Y
    [0, 4, 5, 1], // -Y
    [4, 5, 6, 7], // +Z
    [1, 0, 3, 2], // -Z
  ];
  const p = [], n = [];
  for (const q of quads) {
    const a = pts[q[0]], b = pts[q[1]], c = pts[q[2]], d = pts[q[3]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
    n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), count: p.length / 3 };
}

// Smooth unit sphere for wrecking ball & meteor core
function createSphereGeometry(latSeg = 14, lonSeg = 20) {
  const p = [], n = [];
  for (let i = 0; i < latSeg; i++) {
    const t0 = (i / latSeg) * Math.PI;
    const t1 = ((i + 1) / latSeg) * Math.PI;
    for (let j = 0; j < lonSeg; j++) {
      const p0 = (j / lonSeg) * Math.PI * 2;
      const p1 = ((j + 1) / lonSeg) * Math.PI * 2;
      const v00 = [Math.sin(t0)*Math.cos(p0), Math.cos(t0), Math.sin(t0)*Math.sin(p0)];
      const v10 = [Math.sin(t1)*Math.cos(p0), Math.cos(t1), Math.sin(t1)*Math.sin(p0)];
      const v11 = [Math.sin(t1)*Math.cos(p1), Math.cos(t1), Math.sin(t1)*Math.sin(p1)];
      const v01 = [Math.sin(t0)*Math.cos(p1), Math.cos(t0), Math.sin(t0)*Math.sin(p1)];
      p.push(...v00, ...v10, ...v11, ...v00, ...v11, ...v01);
      n.push(...v00, ...v10, ...v11, ...v00, ...v11, ...v01);
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), count: p.length / 3 };
}

// Compute orthonormal basis (ax, ay, az) scaled to half-extents (len/2, w/2, d/2) along direction (dx, dy, dz)
function buildBasis(dx, dy, dz, len, w, d, upHint, out) {
  const il = 1 / (Math.hypot(dx, dy, dz) || 1);
  const xx = dx * il, xy = dy * il, xz = dz * il;

  let ux = upHint[0], uy = upHint[1], uz = upHint[2];
  if (Math.abs(xx * ux + xy * uy + xz * uz) > 0.92) {
    ux = 0; uy = 0; uz = 1;
  }
  // zAxis = normalize(xAxis × up)
  let zx = xy * uz - xz * uy;
  let zy = xz * ux - xx * uz;
  let zz = xx * uy - xy * ux;
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  // yAxis = zAxis × xAxis
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const hl = len * 0.5;
  const hw = w * 0.5;
  const hd = d * 0.5;
  out[0] = xx * hl; out[1] = xy * hl; out[2] = xz * hl;
  out[3] = yx * hw; out[4] = yy * hw; out[5] = yz * hw;
  out[6] = zx * hd; out[7] = zy * hd; out[8] = zz * hd;
}

// =========================================================================
// GLSL ES 3.00 SHADERS (explicit precision qualifiers everywhere!)
// =========================================================================

const SKY_VS = `#version 300 es
precision highp float;
precision highp int;

out vec2 vNdc;
void main() {
  vec2 pos = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = pos;
  gl_Position = vec4(pos, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vNdc;
uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uXray;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec4 farP = uInvVP * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(farP.xyz / farP.w - uCamPos);
  float h = clamp(dir.y, -0.25, 1.0);

  // Golden-hour alpine atmosphere
  vec3 zenith = vec3(0.11, 0.25, 0.48);
  vec3 midSky = vec3(0.38, 0.52, 0.68);
  vec3 horizon = vec3(0.95, 0.72, 0.49);
  vec3 skyCol = mix(horizon, midSky, smoothstep(0.0, 0.30, max(h, 0.0)));
  skyCol = mix(skyCol, zenith, smoothstep(0.24, 0.85, max(h, 0.0)));

  // Warm golden Mie glow & sun disc
  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  skyCol += vec3(1.0, 0.68, 0.34) * pow(sunCos, 6.0) * 0.42;
  skyCol += vec3(1.0, 0.84, 0.56) * pow(sunCos, 56.0) * 0.85;
  skyCol += vec3(1.8, 1.5, 1.1) * smoothstep(0.9986, 0.99945, sunCos);

  // Subtle sunlit cirrus clouds aloft
  if (dir.y > 0.03) {
    vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
    float c = fbm(cloudUv * vec2(0.85, 1.8));
    float mask = smoothstep(0.49, 0.82, c) * smoothstep(0.03, 0.24, dir.y) * (1.0 - smoothstep(0.68, 0.96, dir.y));
    vec3 cloudLit = mix(vec3(0.88, 0.78, 0.72), vec3(1.18, 0.92, 0.64), pow(sunCos, 2.0));
    skyCol = mix(skyCol, cloudLit, mask * 0.44);
  }

  // Deep below horizon matches misty canyon floor
  if (dir.y < 0.0) {
    skyCol = mix(horizon * 0.88, vec3(0.26, 0.24, 0.23), smoothstep(0.0, -0.25, dir.y));
  }

  // Stress X-Ray dark blueprint void
  vec3 xrayCol = mix(vec3(0.055, 0.095, 0.145), vec3(0.015, 0.030, 0.055), smoothstep(-0.1, 0.7, dir.y));
  vec3 col = mix(skyCol, xrayCol, uXray);
  col = pow(aces(col), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

const SHADOW_INST_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 2) in vec3 aCenter;
layout(location = 3) in vec3 aAxisX;
layout(location = 4) in vec3 aAxisY;
layout(location = 5) in vec3 aAxisZ;

uniform mat4 uLightVP;
void main() {
  vec3 wp = aCenter + aAxisX * aPos.x + aAxisY * aPos.y + aAxisZ * aPos.z;
  gl_Position = uLightVP * vec4(wp, 1.0);
}`;

const SHADOW_TERRAIN_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 2) in float aPlate;

uniform mat4 uLightVP;
uniform vec3 uPlateL;
uniform vec3 uPlateR;

void main() {
  vec3 offset = aPlate < 0.0 ? uPlateL : uPlateR;
  gl_Position = uLightVP * vec4(aPos + offset, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
precision highp int;
void main() {}`;

const TERRAIN_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aPlate;

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform vec3 uPlateL;
uniform vec3 uPlateR;

out vec3 vWorldPos;
out vec3 vRestPos;
out vec3 vNormal;
out vec4 vShadowCoord;
out float vPlate;

void main() {
  vec3 off = aPlate < 0.0 ? uPlateL : uPlateR;
  vec3 wp = aPos + off;
  vWorldPos = wp;
  vRestPos = aPos;
  vNormal = normalize(aNormal);
  vPlate = aPlate;
  vShadowCoord = uLightVP * vec4(wp, 1.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vRestPos;
in vec3 vNormal;
in vec4 vShadowCoord;
in float vPlate;

uniform sampler2DShadow uShadowMap;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uXray;

out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float sampleShadow(vec4 sc, float bias) {
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float sum = 0.0;
  float texel = 1.0 / 2048.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(p.xy + vec2(x, y) * texel * 1.4, p.z - bias));
    }
  }
  return sum / 9.0;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  // Geological sedimentary strata coordinate (uses restPos so layers move with tectonic plates!)
  float dip = vRestPos.y + vRestPos.x * 0.065 + sin(vRestPos.z * 0.04) * 1.6;
  float micro = vnoise(vRestPos.xz * 0.18 + vRestPos.y * 0.25);
  float fine = vnoise(vRestPos.xz * 0.72 + vRestPos.y * 0.9);
  float strata = sin(dip * 1.35 + micro * 1.4) * 0.5 + 0.5;
  float thinBand = sin(dip * 4.9 + fine * 0.9) * 0.5 + 0.5;
  float crevice = smoothstep(0.02, 0.25, abs(sin(dip * 1.35 + micro * 1.4)));

  // Alpine canyon palette: rich sunlit limestone, warm sandstone ochre, iron terracotta veins, charcoal slate
  vec3 limeLight = vec3(0.68, 0.59, 0.46);
  vec3 sandOchre = vec3(0.49, 0.34, 0.23);
  vec3 ironSeam  = vec3(0.40, 0.21, 0.14);
  vec3 slateRock = vec3(0.19, 0.21, 0.24);

  vec3 rockCol = mix(sandOchre, limeLight, strata);
  rockCol = mix(rockCol, ironSeam, smoothstep(0.72, 0.94, thinBand) * 0.58);
  rockCol = mix(rockCol, slateRock, smoothstep(0.68, 1.0, fine) * 0.22);
  rockCol *= (0.62 + 0.38 * crevice) * (0.84 + 0.24 * micro);

  // Mossy alpine grass & warm scree on gentle upper ledges
  float upness = clamp(N.y, 0.0, 1.0);
  float grassMask = smoothstep(0.74, 0.92, upness) * smoothstep(10.0, 20.5, vRestPos.y) * (1.0 - smoothstep(38.0, 56.0, vRestPos.y));
  vec3 mossCol = mix(vec3(0.14, 0.22, 0.10), vec3(0.24, 0.29, 0.13), micro);
  vec3 albedo = mix(rockCol, mossCol, grassMask * 0.78);

  // Subtle snowy dusting on highest distant mountain summits
  float snowMask = smoothstep(46.0, 62.0, vRestPos.y) * smoothstep(0.42, 0.78, upness);
  albedo = mix(albedo, vec3(0.84, 0.86, 0.90), snowMask * 0.82);

  // Dark damp shoreline rock right around river surface (-6.5)
  float wetMask = 1.0 - smoothstep(-6.6, -4.1, vRestPos.y);
  albedo = mix(albedo, albedo * vec3(0.36, 0.42, 0.44), wetMask * 0.82);

  // Dark sheared bedrock interior along vertical fault face
  float faultFace = smoothstep(0.88, 0.98, abs(N.x)) * (1.0 - smoothstep(0.15, 2.5, abs(vRestPos.x)));
  albedo = mix(albedo, vec3(0.10, 0.09, 0.09), faultFace * 0.90);

  // Direct golden-hour lighting + cool alpine sky hemisphere + subtle canyon bounce
  float bias = max(0.0007, 0.0022 * (1.0 - max(dot(N, L), 0.0)));
  float sh = sampleShadow(vShadowCoord, bias);
  float ndl = max(dot(N, L), 0.0);
  vec3 sunCol = vec3(1.62, 1.14, 0.70);
  vec3 skyAmb = mix(vec3(0.13, 0.14, 0.18), vec3(0.16, 0.26, 0.42), N.y * 0.5 + 0.5);
  vec3 bounce = vec3(0.10, 0.14, 0.16) * (1.0 - abs(N.y)) * smoothstep(-6.5, 22.0, vRestPos.y);

  vec3 col = albedo * (skyAmb + bounce + sunCol * ndl * (0.08 + 0.92 * sh));

  // Push aerial haze farther back so canyon foreground & monuments stay razor-sharp & dramatic!
  float fogAmt = 1.0 - exp(-pow(max(dist - 66.0, 0.0) * 0.0052, 1.42));
  float heightMist = exp(-max(vWorldPos.y + 8.0, 0.0) * 0.05) * smoothstep(42.0, 140.0, dist) * 0.24;
  vec3 fogCol = mix(vec3(0.82, 0.62, 0.44), vec3(0.42, 0.52, 0.66), clamp(V.y * 0.65, 0.0, 1.0));
  col = mix(col, fogCol, clamp(fogAmt + heightMist, 0.0, 0.84));

  // X-Ray engineering slate wireframe contour view
  float contour = smoothstep(0.92, 0.99, abs(sin(vRestPos.y * 1.1)));
  vec3 xrayCol = vec3(0.05, 0.085, 0.13) * (0.55 + 0.45 * ndl) + vec3(0.08, 0.22, 0.34) * contour * 0.55;
  xrayCol = mix(xrayCol, vec3(0.04, 0.075, 0.12), clamp(fogAmt * 0.85, 0.0, 0.9));

  col = mix(col, xrayCol, uXray);
  col = pow(aces(col), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

const WATER_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform float uTime;

out vec3 vWorldPos;
out vec2 vUv;
out vec4 vShadowCoord;

void main() {
  vec3 wp = aPos;
  wp.y += sin(wp.x * 0.32 + uTime * 1.8) * 0.08 + cos(wp.z * 0.24 - uTime * 2.1) * 0.09;
  vWorldPos = wp;
  vUv = aUv;
  vShadowCoord = uLightVP * vec4(wp, 1.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const WATER_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec2 vUv;
in vec4 vShadowCoord;

uniform sampler2DShadow uShadowMap;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uXray;
uniform vec4 uSplashes[24];
uniform int uSplashCount;

out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float sampleShadow(vec4 sc) {
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  return texture(uShadowMap, vec3(p.xy, p.z - 0.0014));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 flow = vWorldPos.xz;
  float n1 = noise(flow * 0.42 + vec2(0.0, -uTime * 1.45));
  float n2 = noise(flow * 0.96 + vec2(1.7 + uTime * 0.3, -uTime * 2.35));
  float n3 = noise(flow * 2.15 + vec2(-uTime * 0.5, -uTime * 3.1));
  float ripple = (n1 * 0.55 + n2 * 0.30 + n3 * 0.15) - 0.5;

  vec3 N = normalize(vec3((n2 - 0.5) * 0.24 + (n3 - 0.5) * 0.12, 1.0, (n1 - 0.5) * 0.26));
  float foam = 0.0;

  // Dynamic expanding concentric splash rings!
  for (int i = 0; i < 24; i++) {
    if (i >= uSplashCount) break;
    vec4 sp = uSplashes[i];
    vec2 diff = vWorldPos.xz - sp.xy;
    float d = length(diff);
    float age = sp.z;
    float strength = sp.w;
    float radius = age * (4.4 + strength * 1.4);
    float band = exp(-pow((d - radius) / (0.55 + age * 0.35), 2.0));
    float fade = exp(-age * 0.85) * smoothstep(0.0, 0.12, age) * strength;
    float wave = sin((d - radius) * 5.2) * band * fade;
    vec2 radDir = diff / max(d, 0.01);
    N.xz += radDir * wave * 0.65;
    foam += band * fade * 0.95;
  }
  N = normalize(N);

  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  float bank = abs(vUv.x * 2.0 - 1.0);
  vec3 deepCol = vec3(0.015, 0.15, 0.22);
  vec3 shallowCol = vec3(0.04, 0.36, 0.39);
  vec3 baseCol = mix(deepCol, shallowCol, smoothstep(0.15, 0.58, bank));

  // Sky reflection (rich alpine blue + warm golden horizon glint)
  vec3 skyRefl = mix(vec3(0.18, 0.36, 0.58), vec3(0.95, 0.66, 0.38), pow(max(dot(reflect(-V, N), L), 0.0), 2.8));
  float sh = sampleShadow(vShadowCoord);
  vec3 col = mix(baseCol * (0.42 + 0.58 * sh + ripple * 0.18), skyRefl, clamp(0.18 + fres * 0.68, 0.0, 0.88));

  // Shimmering sun sparkle ribbon
  float spec = pow(max(dot(N, H), 0.0), 240.0) * sh;
  col += vec3(2.4, 1.72, 0.92) * spec;

  // Flowing turquoise foam ribbons & crisp splash rings
  float streamFoam = smoothstep(0.80, 0.95, n2 * 0.7 + n3 * 0.45) * 0.18;
  float shoreFoam = smoothstep(0.38, 0.55, bank) * smoothstep(0.42, 0.82, n1 + n2 * 0.4) * 0.45;
  col = mix(col, vec3(0.90, 0.95, 0.97), clamp(streamFoam + shoreFoam + foam, 0.0, 0.92));

  // Canyon haze
  float dist = length(uCamPos - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(max(dist - 66.0, 0.0) * 0.0052, 1.42));
  col = mix(col, vec3(0.80, 0.61, 0.43), clamp(fogAmt, 0.0, 0.82));

  // X-Ray slate water
  vec3 xrayCol = mix(vec3(0.03, 0.10, 0.18), vec3(0.18, 0.55, 0.75), clamp(foam * 0.8 + fres * 0.25, 0.0, 1.0));
  col = mix(col, xrayCol, uXray);

  col = pow(aces(col), vec3(1.0 / 2.2));
  fragColor = vec4(col, 0.94);
}`;

const INST_STRUCT_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aCenter;
layout(location = 3) in vec3 aAxisX;
layout(location = 4) in vec3 aAxisY;
layout(location = 5) in vec3 aAxisZ;
layout(location = 6) in vec3 aColor;
layout(location = 7) in vec4 aMeta; // (matId, signedStress, absStress, flash)

uniform mat4 uVP;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vLocalPos;
out vec3 vColor;
out vec4 vMeta;
out vec4 vShadowCoord;

void main() {
  vec3 wp = aCenter + aAxisX * aPos.x + aAxisY * aPos.y + aAxisZ * aPos.z;
  // Cofactor normal transform for non-uniform oriented instance axes
  vec3 c0 = cross(aAxisY, aAxisZ);
  vec3 c1 = cross(aAxisZ, aAxisX);
  vec3 c2 = cross(aAxisX, aAxisY);
  vec3 wn = normalize(c0 * aNormal.x + c1 * aNormal.y + c2 * aNormal.z + vec3(0.0, 1e-6, 0.0));

  vWorldPos = wp;
  vNormal = wn;
  vLocalPos = aPos;
  vColor = aColor;
  vMeta = aMeta;
  vShadowCoord = uLightVP * vec4(wp, 1.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const INST_STRUCT_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vLocalPos;
in vec3 vColor;
in vec4 vMeta;
in vec4 vShadowCoord;

uniform sampler2DShadow uShadowMap;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uXray;

out vec4 fragColor;

float hash2(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float sampleShadow(vec4 sc, float bias) {
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float sum = 0.0;
  float texel = 1.0 / 2048.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(p.xy + vec2(x, y) * texel * 1.15, p.z - bias));
    }
  }
  return sum / 9.0;
}

  vec3 xrayHeatmap(float signedS, float absS) {
  float sAmp = signedS * 4.2;
  float aAmp = absS * 1.4;
  vec3 neutral = vec3(0.20, 0.27, 0.35);
  vec3 tension = mix(vec3(0.14, 0.50, 1.0), vec3(0.10, 0.96, 1.0), smoothstep(0.06, 0.55, max(sAmp, 0.0)));
  vec3 comp = mix(vec3(0.96, 0.72, 0.16), vec3(1.0, 0.18, 0.44), smoothstep(0.14, 0.75, max(-sAmp, 0.0)));
  vec3 c = sAmp >= 0.0 ? mix(neutral, tension, smoothstep(0.04, 0.42, sAmp))
                       : mix(neutral, comp, smoothstep(0.04, 0.50, -sAmp));
  // Critical yield flashes blazing white-crimson regardless of sign!
  c = mix(c, vec3(1.9, 0.32, 0.26), smoothstep(0.72, 1.05, absS));
  c = mix(c, vec3(2.2, 2.0, 1.8), smoothstep(1.06, 1.42, aAmp));
  return c;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  int matId = int(vMeta.x + 0.5);
  float signedS = vMeta.y;
  float absS = vMeta.z;
  float flash = vMeta.w;

  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 H = normalize(L + V);

  vec3 albedo = vColor;
  float specPow = 28.0;
  float specAmt = 0.22;
  vec3 emissive = vec3(0.0);

  // Subtle architectural edge crispness for masonry / concrete / steel plates
  vec3 aLoc = abs(vLocalPos);
  float edgeX = smoothstep(0.86, 0.99, aLoc.x);
  float edgeY = smoothstep(0.86, 0.99, aLoc.y);
  float edgeZ = smoothstep(0.86, 0.99, aLoc.z);
  float edgeLine = max(edgeX * edgeY, max(edgeY * edgeZ, edgeX * edgeZ));

  if (matId == 0) {
    // Travertine / Limestone masonry with mortar seams & subtle grain
    float grit = hash2(vWorldPos.xz * 4.2 + vWorldPos.y * 3.1);
    albedo *= 0.89 + 0.18 * grit;
    albedo *= mix(1.0, 0.72, edgeLine * 0.65);
    specPow = 12.0; specAmt = 0.08;
  } else if (matId == 1) {
    // Brushed structural steel
    specPow = 54.0; specAmt = 0.65;
    albedo *= mix(1.0, 1.15, edgeLine * 0.35);
  } else if (matId == 2) {
    // Terracotta painted bridge steel
    specPow = 36.0; specAmt = 0.42;
    albedo *= mix(1.0, 0.82, edgeLine * 0.3);
  } else if (matId == 3) {
    // Dark asphalt bridge deck with painted lane markings on top face!
    float grit = hash2(vWorldPos.xz * 7.5);
    albedo *= 0.88 + 0.22 * grit;
    specPow = 10.0; specAmt = 0.08;
    if (N.y > 0.75) {
      float zAbs = abs(vLocalPos.z);
      // Dashed yellow centerline
      float dash = step(0.35, fract(vWorldPos.x * 0.25));
      if (zAbs < 0.045 && dash > 0.5) albedo = vec3(0.95, 0.78, 0.28);
      // White shoulder edge lines
      if (zAbs > 0.82 && zAbs < 0.89) albedo = vec3(0.86, 0.84, 0.78);
    }
  } else if (matId == 4) {
    // Poured architectural concrete
    float grit = hash2(vWorldPos.xy * 3.8 + vWorldPos.z * 2.1);
    albedo *= 0.90 + 0.14 * grit;
    albedo *= mix(1.0, 0.78, edgeLine * 0.45);
    specPow = 14.0; specAmt = 0.10;
  } else if (matId == 5) {
    // Crisp dark architectural sky-reflective curtain glass
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 skyTint = mix(vec3(0.10, 0.24, 0.38), vec3(0.96, 0.72, 0.44), pow(max(dot(reflect(-V, N), L), 0.0), 3.5));
    albedo = mix(albedo * 0.65, skyTint, 0.38 + fres * 0.56);
    specPow = 128.0; specAmt = 1.45;
  } else if (matId == 6) {
    // Warm glowing illuminated interior atrium/office panes!
    float flicker = 0.94 + 0.06 * sin(uTime * 1.4 + vWorldPos.x * 0.8);
    emissive = albedo * 1.35 * flicker;
    specPow = 24.0; specAmt = 0.15;
  } else if (matId == 7) {
    // Galvanized steel cable / tieback
    specPow = 70.0; specAmt = 0.72;
  } else if (matId == 8) {
    // Gleaming antique bronze demolition sphere
    specPow = 68.0; specAmt = 1.1;
  } else if (matId == 9) {
    // Glowing vehicle headlight / taillight / pylon beacon
    emissive = albedo * 2.3;
    specPow = 20.0; specAmt = 0.2;
  }

  float bias = max(0.0005, 0.0018 * (1.0 - max(dot(N, L), 0.0)));
  float sh = sampleShadow(vShadowCoord, bias);
  float ndl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specAmt * (0.3 + 0.7 * sh);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.5) * 0.18;

  vec3 sunCol = vec3(1.62, 1.18, 0.76);
  vec3 ambCol = mix(vec3(0.14, 0.14, 0.17), vec3(0.19, 0.29, 0.44), N.y * 0.5 + 0.5);
  vec3 col = albedo * (ambCol + sunCol * ndl * (0.10 + 0.90 * sh)) + sunCol * spec + vec3(0.96, 0.72, 0.44) * rim + emissive;

  // LIVE STRESS VISUALIZATION (amber -> incandescent crimson-white before snapping!)
  float pulse = 0.88 + 0.12 * sin(uTime * 11.0 + vWorldPos.x * 0.6);
  float warnMask = smoothstep(0.50, 0.86, absS);
  float critMask = smoothstep(0.80, 1.20, absS);
  vec3 heatAmber = vec3(1.55, 0.66, 0.10);
  vec3 heatCrimson = vec3(2.25, 0.28, 0.14) * pulse;
  vec3 heatWhite = vec3(2.5, 2.0, 1.6);
  vec3 stressGlow = mix(heatAmber, heatCrimson, critMask);
  stressGlow = mix(stressGlow, heatWhite, smoothstep(1.10, 1.48, absS));
  col = mix(col, stressGlow, clamp(warnMask * 0.88, 0.0, 0.94));
  col += vec3(1.8, 0.65, 0.25) * flash;

  // Distance haze
  float dist = length(uCamPos - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(max(dist - 68.0, 0.0) * 0.0046, 1.42));
  col = mix(col, vec3(0.80, 0.62, 0.44), clamp(fogAmt * 0.72, 0.0, 0.72));

  // STRESS X-RAY MODE
  vec3 xCol = xrayHeatmap(signedS, absS);
  float rimX = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  xCol = xCol * (0.55 + 0.45 * ndl) + xCol * rimX * 0.75 + vec3(0.18, 0.42, 0.62) * edgeLine * 0.22;
  if (matId == 9) xCol = albedo * 1.8;
  col = mix(col, xCol, uXray);

  col = pow(aces(col), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

const PROP_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec4 aInstPosScale; // xyz pos, w scale
layout(location = 4) in vec3 aInstRotPlateTint; // x rotY, y plate, z tint

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform vec3 uPlateL;
uniform vec3 uPlateR;
uniform int uIsBoulder;

out vec3 vNormal;
out vec3 vColor;
out vec3 vWorldPos;
out vec4 vShadowCoord;

void main() {
  float ang = aInstRotPlateTint.x;
  float cs = cos(ang), sn = sin(ang);
  vec3 lp = aPos * aInstPosScale.w;
  if (uIsBoulder == 1) lp.y *= 0.68;
  vec3 rp = vec3(lp.x * cs - lp.z * sn, lp.y, lp.x * sn + lp.z * cs);
  vec3 off = aInstRotPlateTint.y < 0.0 ? uPlateL : uPlateR;
  vec3 wp = aInstPosScale.xyz + rp + off;
  vec3 rn = vec3(aNormal.x * cs - aNormal.z * sn, aNormal.y, aNormal.x * sn + aNormal.z * cs);

  vNormal = normalize(rn);
  vColor = (uIsBoulder == 1 ? vec3(0.46, 0.44, 0.41) : aColor) * aInstRotPlateTint.z;
  vWorldPos = wp;
  vShadowCoord = uLightVP * vec4(wp, 1.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const PROP_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vNormal;
in vec3 vColor;
in vec3 vWorldPos;
in vec4 vShadowCoord;

uniform sampler2DShadow uShadowMap;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uXray;

out vec4 fragColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 p = vShadowCoord.xyz / vShadowCoord.w * 0.5 + 0.5;
  float sh = 1.0;
  if (p.x >= 0.0 && p.x <= 1.0 && p.y >= 0.0 && p.y <= 1.0 && p.z <= 1.0) {
    sh = texture(uShadowMap, vec3(p.xy, p.z - 0.0014));
  }
  float ndl = max(dot(N, L), 0.0);
  vec3 col = vColor * (vec3(0.14, 0.19, 0.28) + vec3(1.55, 1.12, 0.70) * ndl * (0.12 + 0.88 * sh));
  float dist = length(uCamPos - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(max(dist - 66.0, 0.0) * 0.0052, 1.42));
  col = mix(col, vec3(0.80, 0.62, 0.44), clamp(fogAmt, 0.0, 0.84));
  col = mix(col, vec3(0.06, 0.10, 0.16), uXray * 0.9);
  col = pow(aces(col), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

const PARTICLE_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosSize; // xyz, size
layout(location = 2) in vec4 aColorAlpha; // rgb, alpha
layout(location = 3) in vec2 aRotKind; // rot, kind

uniform mat4 uVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

out vec2 vUv;
out vec4 vCol;
out float vKind;

void main() {
  float cs = cos(aRotKind.x), sn = sin(aRotKind.x);
  vec2 rc = vec2(aCorner.x * cs - aCorner.y * sn, aCorner.x * sn + aCorner.y * cs) * aPosSize.w;
  vec3 wp = aPosSize.xyz + uCamRight * rc.x + uCamUp * rc.y;
  vUv = aCorner;
  vCol = aColorAlpha;
  vKind = aRotKind.y;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
in vec4 vCol;
in float vKind;

out vec4 fragColor;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float alpha = 1.0;
  vec3 rgb = vCol.rgb;
  if (vKind < 1.5) {
    // Soft volumetric dust / splash puff
    alpha = pow(1.0 - r, 1.6) * vCol.a;
  } else if (vKind < 2.5) {
    // Bright incandescent spark core
    alpha = exp(-r * r * 5.2) * vCol.a;
    rgb *= 1.45;
  } else if (vKind < 3.5) {
    // Fiery smoke / plasma glow
    alpha = pow(1.0 - r, 1.9) * vCol.a;
  } else {
    // Crisp glittering glass shard diamond
    float diamond = 1.0 - (abs(vUv.x) + abs(vUv.y));
    if (diamond <= 0.0) discard;
    alpha = smoothstep(0.0, 0.35, diamond) * vCol.a;
  }
  fragColor = vec4(rgb, clamp(alpha, 0.0, 1.0));
}`;

const RIBBON_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in float aFoam;

uniform mat4 uVP;
out vec2 vUv;
out float vFoam;

void main() {
  vUv = aUv;
  vFoam = aFoam;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const RIBBON_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
in float vFoam;

uniform float uTime;
uniform float uXray;

out vec4 fragColor;

void main() {
  float stream = sin(vUv.y * 18.0 - uTime * 9.5 + sin(vUv.x * 12.0) * 1.4) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
  vec3 blue = vec3(0.14, 0.56, 0.72);
  vec3 foamCol = vec3(0.92, 0.96, 0.98);
  vec3 col = mix(blue, foamCol, clamp(vFoam * 0.65 + stream * 0.42, 0.0, 0.95));
  col = mix(col, vec3(0.25, 0.85, 1.0), uXray * 0.65);
  fragColor = vec4(col, clamp(0.68 * edge + vFoam * 0.25, 0.0, 0.92));
}`;

// =========================================================================
// RENDERER CLASS
// =========================================================================
export class StrataRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required to run STRATA FRACTURE.');
    }
    this.gl = gl;
    this.sunDir = [-0.68, 0.42, 0.58];
    this.xray = 0.0;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    // Matrices
    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.vpMat = new Float32Array(16);
    this.invVPMat = new Float32Array(16);
    this.lightViewMat = new Float32Array(16);
    this.lightProjMat = new Float32Array(16);
    this.lightVPMat = new Float32Array(16);
    this.camPos = new Float32Array(3);
    this.camRight = new Float32Array(3);
    this.camUp = new Float32Array(3);

    this.initPrograms();
    this.initShadowMap();
    this.initTerrainAndProps();
    this.initInstancedBatches();
    this.initParticleBatch();
    this.initRibbonBuffer();
    this.resize();
  }

  initPrograms() {
    const gl = this.gl;
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS, 'sky');
    this.skyU = getUniforms(gl, this.skyProg, ['uInvVP', 'uCamPos', 'uSunDir', 'uTime', 'uXray']);

    this.shadowInstProg = createProgram(gl, SHADOW_INST_VS, SHADOW_FS, 'shadowInst');
    this.shadowInstU = getUniforms(gl, this.shadowInstProg, ['uLightVP']);

    this.shadowTerrainProg = createProgram(gl, SHADOW_TERRAIN_VS, SHADOW_FS, 'shadowTerrain');
    this.shadowTerrainU = getUniforms(gl, this.shadowTerrainProg, ['uLightVP', 'uPlateL', 'uPlateR']);

    this.terrainProg = createProgram(gl, TERRAIN_VS, TERRAIN_FS, 'terrain');
    this.terrainU = getUniforms(gl, this.terrainProg, ['uVP', 'uLightVP', 'uPlateL', 'uPlateR', 'uShadowMap', 'uCamPos', 'uSunDir', 'uXray']);

    this.waterProg = createProgram(gl, WATER_VS, WATER_FS, 'water');
    this.waterU = getUniforms(gl, this.waterProg, ['uVP', 'uLightVP', 'uTime', 'uShadowMap', 'uCamPos', 'uSunDir', 'uXray', 'uSplashes', 'uSplashCount']);

    this.structProg = createProgram(gl, INST_STRUCT_VS, INST_STRUCT_FS, 'struct');
    this.structU = getUniforms(gl, this.structProg, ['uVP', 'uLightVP', 'uShadowMap', 'uCamPos', 'uSunDir', 'uTime', 'uXray']);

    this.propProg = createProgram(gl, PROP_VS, PROP_FS, 'prop');
    this.propU = getUniforms(gl, this.propProg, ['uVP', 'uLightVP', 'uPlateL', 'uPlateR', 'uIsBoulder', 'uShadowMap', 'uCamPos', 'uSunDir', 'uXray']);

    this.partProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS, 'particles');
    this.partU = getUniforms(gl, this.partProg, ['uVP', 'uCamRight', 'uCamUp']);

    this.ribbonProg = createProgram(gl, RIBBON_VS, RIBBON_FS, 'ribbon');
    this.ribbonU = getUniforms(gl, this.ribbonProg, ['uVP', 'uTime', 'uXray']);
  }

  initShadowMap() {
    const gl = this.gl;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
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
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Shadow framebuffer incomplete: 0x${status.toString(16)}`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  initTerrainAndProps() {
    const gl = this.gl;

    // Terrain VAO
    const tm = buildTerrainMeshes();
    this.terrainIndexCount = tm.indices.length;
    this.terrainVAO = gl.createVertexArray();
    gl.bindVertexArray(this.terrainVAO);
    this._bindAttrib(gl, 0, tm.positions, 3);
    this._bindAttrib(gl, 1, tm.normals, 3);
    this._bindAttrib(gl, 2, tm.plates, 1);
    const tIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tm.indices, gl.STATIC_DRAW);

    // River VAO
    const rm = buildRiverMesh();
    this.riverIndexCount = rm.indices.length;
    this.riverVAO = gl.createVertexArray();
    gl.bindVertexArray(this.riverVAO);
    this._bindAttrib(gl, 0, rm.positions, 3);
    this._bindAttrib(gl, 1, rm.uvs, 2);
    const rIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rm.indices, gl.STATIC_DRAW);

    // Empty sky VAO
    this.skyVAO = gl.createVertexArray();

    // Conifer trees & granite boulders
    const props = generateProps();
    const treeGeo = createConiferGeometry();
    this.treeVertCount = treeGeo.vertexCount;
    this.treeCount = props.trees.length;
    const tPosScale = new Float32Array(this.treeCount * 4);
    const tExtra = new Float32Array(this.treeCount * 3);
    props.trees.forEach((tr, i) => {
      tPosScale[i * 4] = tr.x;
      tPosScale[i * 4 + 1] = tr.y;
      tPosScale[i * 4 + 2] = tr.z;
      tPosScale[i * 4 + 3] = tr.scale;
      tExtra[i * 3] = tr.rot;
      tExtra[i * 3 + 1] = tr.plate;
      tExtra[i * 3 + 2] = tr.tint;
    });
    this.treeVAO = gl.createVertexArray();
    gl.bindVertexArray(this.treeVAO);
    this._bindAttrib(gl, 0, treeGeo.positions, 3);
    this._bindAttrib(gl, 1, treeGeo.normals, 3);
    this._bindAttrib(gl, 2, treeGeo.colors, 3);
    this._bindInstAttrib(gl, 3, tPosScale, 4, gl.STATIC_DRAW);
    this._bindInstAttrib(gl, 4, tExtra, 3, gl.STATIC_DRAW);

    const bGeo = createBoulderGeometry();
    this.boulderVertCount = bGeo.vertexCount;
    this.boulderCount = props.boulders.length;
    const bPosScale = new Float32Array(this.boulderCount * 4);
    const bExtra = new Float32Array(this.boulderCount * 3);
    const dummyCol = new Float32Array(bGeo.positions.length);
    props.boulders.forEach((bo, i) => {
      bPosScale[i * 4] = bo.x;
      bPosScale[i * 4 + 1] = bo.y;
      bPosScale[i * 4 + 2] = bo.z;
      bPosScale[i * 4 + 3] = bo.sx;
      bExtra[i * 3] = bo.rot;
      bExtra[i * 3 + 1] = bo.plate;
      bExtra[i * 3 + 2] = bo.shade;
    });
    this.boulderVAO = gl.createVertexArray();
    gl.bindVertexArray(this.boulderVAO);
    this._bindAttrib(gl, 0, bGeo.positions, 3);
    this._bindAttrib(gl, 1, bGeo.normals, 3);
    this._bindAttrib(gl, 2, dummyCol, 3);
    this._bindInstAttrib(gl, 3, bPosScale, 4, gl.STATIC_DRAW);
    this._bindInstAttrib(gl, 4, bExtra, 3, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
  }

  _createBatch(geo) {
    const gl = this.gl;
    // Stride = 19 floats per instance: center(3), axisX(3), axisY(3), axisZ(3), color(3), meta(4)
    const stride = 19;
    const data = new Float32Array(MAX_INSTANCES * stride);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    this._bindAttrib(gl, 0, geo.positions, 3);
    this._bindAttrib(gl, 1, geo.normals, 3);
    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);

    const bSize = stride * 4;
    const setup = (loc, size, off) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, bSize, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    };
    setup(2, 3, 0);  // aCenter
    setup(3, 3, 3);  // aAxisX
    setup(4, 3, 6);  // aAxisY
    setup(5, 3, 9);  // aAxisZ
    setup(6, 3, 12); // aColor
    setup(7, 4, 15); // aMeta

    gl.bindVertexArray(null);
    return { vao, instBuf, data, stride, count: 0, vertCount: geo.count };
  }

  initInstancedBatches() {
    this.batches = {
      [SHAPE.BOX]: this._createBatch(createBoxGeometry()),
      [SHAPE.CYLINDER]: this._createBatch(createCylinderGeometry(10)),
      [SHAPE.WEDGE]: this._createBatch(createWedgeGeometry()),
      sphere: this._createBatch(createSphereGeometry(14, 22)),
    };
    this._basisTmp = new Float32Array(9);
  }

  _pushInst(shapeKey, cx, cy, cz, ax0, ax1, ax2, ay0, ay1, ay2, az0, az1, az2, r, g, b, matId, signedS = 0, absS = 0, flash = 0) {
    const batch = this.batches[shapeKey];
    if (!batch || batch.count >= MAX_INSTANCES) return;
    const o = batch.count * batch.stride;
    const d = batch.data;
    d[o] = cx; d[o + 1] = cy; d[o + 2] = cz;
    d[o + 3] = ax0; d[o + 4] = ax1; d[o + 5] = ax2;
    d[o + 6] = ay0; d[o + 7] = ay1; d[o + 8] = ay2;
    d[o + 9] = az0; d[o + 10] = az1; d[o + 11] = az2;
    d[o + 12] = r; d[o + 13] = g; d[o + 14] = b;
    d[o + 15] = matId; d[o + 16] = signedS; d[o + 17] = absS; d[o + 18] = flash;
    batch.count++;
  }

  _pushBoxSimple(cx, cy, cz, sx, sy, sz, col, matId, signedS = 0, absS = 0, flash = 0) {
    this._pushInst(
      SHAPE.BOX, cx, cy, cz,
      sx * 0.5, 0, 0,
      0, sy * 0.5, 0,
      0, 0, sz * 0.5,
      col[0], col[1], col[2], matId, signedS, absS, flash
    );
  }

  initParticleBatch() {
    const gl = this.gl;
    const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    this.partStride = 10; // pos(3), size(1), rgba(4), rot(1), kind(1)
    this.partData = new Float32Array(MAX_PARTICLE_INST * this.partStride);
    this.partVAO = gl.createVertexArray();
    gl.bindVertexArray(this.partVAO);
    this._bindAttrib(gl, 0, corners, 2);

    this.partBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.partData.byteLength, gl.DYNAMIC_DRAW);
    const bSize = this.partStride * 4;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, bSize, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bSize, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, bSize, 32); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
  }

  initRibbonBuffer() {
    const gl = this.gl;
    this.maxRibbonVerts = 4096;
    this.ribbonData = new Float32Array(this.maxRibbonVerts * 6); // pos(3), uv(2), foam(1)
    this.ribbonVAO = gl.createVertexArray();
    gl.bindVertexArray(this.ribbonVAO);
    this.ribbonBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.ribbonData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
    gl.bindVertexArray(null);
  }

  _bindAttrib(gl, loc, data, size) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return buf;
  }

  _bindInstAttrib(gl, loc, data, size, usage) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, 1);
    return buf;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth));
    const h = Math.max(1, Math.floor(window.innerHeight));
    if (w !== this.width || h !== this.height || dpr !== this.dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
  }

  populateInstances(world) {
    const s = world.structure;
    for (const k of [SHAPE.BOX, SHAPE.CYLINDER, SHAPE.WEDGE, 'sphere']) {
      this.batches[k].count = 0;
    }
    if (!s) return;

    const buildT = world.buildProgress;
    const bt = this._basisTmp;

    // 1. Static rock-embedded foundations, abutments, approach roads, beacons
    for (const db of s.decorBoxes) {
      const off = db.plate < 0 ? world.plateL : db.plate > 0 ? world.plateR : [0, 0, 0];
      const lift = world.building ? Math.min(1, buildT * 1.4) : 1.0;
      const sy = db.sy * lift;
      const cy = db.cy - db.sy * 0.5 * (1 - lift) + off[1];
      this._pushBoxSimple(db.cx + off[0], cy, db.cz + off[2], db.sx, sy, db.sz, db.color, db.mat);
    }

    // 1b. Live node-attached hardware (pylon cable saddles, red aviation beacons, spire lanterns!)
    if (s.nodeAttachments && s.nodeAttachments.length > 0 && (!world.building || buildT > 0.72)) {
      const aEase = world.building ? clamp((buildT - 0.72) / 0.25, 0, 1) : 1.0;
      for (const att of s.nodeAttachments) {
        const nd = s.nodes[att.node];
        this._pushBoxSimple(
          nd.x, nd.y + att.offY, nd.z,
          att.sx * aEase, att.sy * aEase, att.sz * aEase,
          att.color, att.mat
        );
      }
    }

    // 1c. Crisp vertical architectural curtain glass & glowing interior atrium bays (Cantilever Cliff Tower!)
    if (s.glassBays && s.glassBays.length > 0 && (!world.building || buildT > 0.48)) {
      const gEase = world.building ? clamp((buildT - 0.48) / 0.45, 0, 1) : 1.0;
      for (const gb of s.glassBays) {
        if (gb.broken) continue;
        const bl = s.nodes[gb.bL], br = s.nodes[gb.bR];
        const tl = s.nodes[gb.tL], tr = s.nodes[gb.tR];
        const cx = (bl.x + br.x + tl.x + tr.x) * 0.25;
        const cy = (bl.y + br.y + tl.y + tr.y) * 0.25;
        const cz = (bl.z + br.z + tl.z + tr.z) * 0.25;
        const rx = ((br.x + tr.x) - (bl.x + tl.x)) * 0.235 * gEase;
        const ry = ((br.y + tr.y) - (bl.y + tl.y)) * 0.235 * gEase;
        const rz = ((br.z + tr.z) - (bl.z + tl.z)) * 0.235 * gEase;
        const ux = ((tl.x + tr.x) - (bl.x + br.x)) * 0.22 * gEase;
        const uy = ((tl.y + tr.y) - (bl.y + br.y)) * 0.22 * gEase;
        const uz = ((tl.z + tr.z) - (bl.z + br.z)) * 0.22 * gEase;
        let nx = uy * rz - uz * ry;
        let ny = uz * rx - ux * rz;
        let nz = ux * ry - uy * rx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        // Ensure outward facing normal matches bay side
        if (nz * gb.depthSign < 0) { nx = -nx; ny = -ny; nz = -nz; }

        // Outer crisp sky-reflective curtain glass pane
        this._pushInst(
          SHAPE.BOX,
          cx - nx * 0.08, cy - ny * 0.08, cz - nz * 0.08,
          rx, ry, rz,
          ux, uy, uz,
          nx * 0.09, ny * 0.09, nz * 0.09,
          gb.color[0], gb.color[1], gb.color[2],
          MAT.GLASS, 0, 0, 0
        );
        // Recessed glowing warm amber interior office band positioned just in front of inner face!
        if (gb.isLit) {
          this._pushInst(
            SHAPE.BOX,
            cx + nx * 0.03, cy + ny * 0.03 - 0.12, cz + nz * 0.03,
            rx * 0.76, ry * 0.76, rz * 0.76,
            ux * 0.42, uy * 0.42, uz * 0.42,
            nx * 0.05, ny * 0.05, nz * 0.05,
            gb.litColor[0], gb.litColor[1], gb.litColor[2],
            MAT.INTERIOR, 0, 0, 0
          );
        }
      }
    }

    // 2. Live structural members!
    const nodes = s.nodes;
    for (let i = 0; i < s.members.length; i++) {
      const m = s.members[i];
      if (m.broken || m.invisible) continue;

      let na = nodes[m.a];
      let nb = nodes[m.b];
      let ax = na.x, ay = na.y, az = na.z;
      let bx = nb.x, by = nb.y, bz = nb.z;

      // Crisp architectural rising/snap assembly animation on Rebuild!
      if (world.building) {
        const localT = clamp((buildT - m.buildDelay * 0.65) / 0.35, 0, 1);
        if (localT <= 0.01) continue;
        const ease = 1 - Math.pow(1 - localT, 3);
        const drop = (1 - ease) * 14.0;
        ay -= drop * 0.55;
        by -= drop * 0.55;
        bx = lerp(ax, bx, ease);
        by = lerp(ay, by, ease);
        bz = lerp(az, bz, ease);
      }

      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz) + m.lenPad;
      if (len < 0.05) continue;
      buildBasis(dx, dy, dz, len, m.width, m.depth, m.upHint, bt);
      this._pushInst(
        m.shape,
        (ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5,
        bt[0], bt[1], bt[2],
        bt[3], bt[4], bt[5],
        bt[6], bt[7], bt[8],
        m.color[0], m.color[1], m.color[2],
        m.mat, m.stress, m.absStress, m.flash
      );
    }

    // 3. Suspension Bridge live warping asphalt road deck slabs + guardrails!
    if (s.deckLanePairs.length > 0 && (!world.building || buildT > 0.32)) {
      const deckEase = world.building ? clamp((buildT - 0.32) / 0.45, 0, 1) : 1.0;
      for (const p of s.deckLanePairs) {
        const aL = nodes[p.aL], aR = nodes[p.aR];
        const bL = nodes[p.bL], bR = nodes[p.bR];
        const x0 = (aL.x + aR.x) * 0.5, y0 = (aL.y + aR.y) * 0.5, z0 = (aL.z + aR.z) * 0.5;
        const x1 = (bL.x + bR.x) * 0.5, y1 = (bL.y + bR.y) * 0.5, z1 = (bL.z + bR.z) * 0.5;
        const spanLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
        const origLen = p.x1 - p.x0;
        if (spanLen > origLen * 1.95) {
          p.broken = true;
          continue;
        }
        p.broken = false;
        const sideX = (aR.x + bR.x - aL.x - bL.x) * 0.25;
        const sideY = (aR.y + bR.y - aL.y - bL.y) * 0.25;
        const sideZ = (aR.z + bR.z - aL.z - bL.z) * 0.25;
        const ux = (x1 - x0) * 0.52 * deckEase;
        const uy = (y1 - y0) * 0.52 * deckEase;
        const uz = (z1 - z0) * 0.52 * deckEase;
        // Normal = cross(rightSide, forward) -> wait check handedness
        let nx = uy * sideZ - uz * sideY;
        let ny = uz * sideX - ux * sideZ;
        let nz = ux * sideY - uy * sideX;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx = (nx / nl) * 0.22; ny = (ny / nl) * 0.22; nz = (nz / nl) * 0.22;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const cx = (x0 + x1) * 0.5;
        const cy = (y0 + y1) * 0.5 + 0.14 - (1 - deckEase) * 5.0;
        const cz = (z0 + z1) * 0.5;
        this._pushInst(
          SHAPE.BOX, cx, cy, cz,
          ux, uy, uz,
          nx, ny, nz,
          sideX * 0.99, sideY * 0.99, sideZ * 0.99,
          p.color[0], p.color[1], p.color[2],
          MAT.ASPHALT, 0, Math.min(0.4, Math.abs(spanLen - origLen) * 0.8), 0
        );
        // Subtle light steel side guardrails
        for (const sgn of [-1, 1]) {
          this._pushInst(
            SHAPE.BOX,
            cx + sideX * sgn * 0.95 + nx * 2.1,
            cy + sideY * sgn * 0.95 + ny * 2.1,
            cz + sideZ * sgn * 0.95 + nz * 2.1,
            ux, uy, uz,
            nx * 0.65, ny * 0.65, nz * 0.65,
            sideX * 0.04, sideY * 0.04, sideZ * 0.04,
            p.railColor[0], p.railColor[1], p.railColor[2],
            MAT.STEEL, 0, 0, 0
          );
        }
      }
    }

    // 4. Autonomous tiny glowing articulated vehicles!
    for (const v of s.vehicles) {
      const cy = Math.cos(v.ry), sy = Math.sin(v.ry);
      const cp = Math.cos(v.rz), sp = Math.sin(v.rz);
      const cr = Math.cos(v.rx), sr = Math.sin(v.rx);
      // Forward vector from yaw + pitch
      const fx = cy * cp, fy = sp, fz = -sy * cp;
      // Right vector simplified with roll
      const rx = sy * cr, ry = sr, rz = cy * cr;
      // Up vector = right × forward
      let ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;

      // Body chassis
      this._pushInst(
        SHAPE.BOX, v.px, v.py, v.pz,
        fx * v.length * 0.5, fy * v.length * 0.5, fz * v.length * 0.5,
        ux * v.height * 0.5, uy * v.height * 0.5, uz * v.height * 0.5,
        rx * v.width * 0.5, ry * v.width * 0.5, rz * v.width * 0.5,
        v.color[0], v.color[1], v.color[2], MAT.TERRACOTTA
      );
      // Upper cabin
      this._pushInst(
        SHAPE.BOX,
        v.px - fx * 0.1 + ux * v.height * 0.52,
        v.py - fy * 0.1 + uy * v.height * 0.52,
        v.pz - fz * 0.1 + uz * v.height * 0.52,
        fx * v.length * 0.28, fy * v.length * 0.28, fz * v.length * 0.28,
        ux * v.height * 0.34, uy * v.height * 0.34, uz * v.height * 0.34,
        rx * v.width * 0.44, ry * v.width * 0.44, rz * v.width * 0.44,
        0.18, 0.26, 0.34, MAT.GLASS
      );
      // Warm glowing headlights
      for (const sgn of [-0.32, 0.32]) {
        this._pushInst(
          SHAPE.BOX,
          v.px + fx * v.length * 0.51 + rx * v.width * sgn - ux * v.height * 0.1,
          v.py + fy * v.length * 0.51 + ry * v.width * sgn - uy * v.height * 0.1,
          v.pz + fz * v.length * 0.51 + rz * v.width * sgn - uz * v.height * 0.1,
          fx * 0.08, fy * 0.08, fz * 0.08,
          ux * 0.10, uy * 0.10, uz * 0.10,
          rx * 0.14, ry * 0.14, rz * 0.14,
          1.0, 0.92, 0.68, MAT.BEACON
        );
        // Crimson glowing taillights
        this._pushInst(
          SHAPE.BOX,
          v.px - fx * v.length * 0.51 + rx * v.width * sgn - ux * v.height * 0.08,
          v.py - fy * v.length * 0.51 + ry * v.width * sgn - uy * v.height * 0.08,
          v.pz - fz * v.length * 0.51 + rz * v.width * sgn - uz * v.height * 0.08,
          fx * 0.08, fy * 0.08, fz * 0.08,
          ux * 0.10, uy * 0.10, uz * 0.10,
          rx * 0.14, ry * 0.14, rz * 0.14,
          1.0, 0.22, 0.14, MAT.BEACON
        );
      }
    }

    // 5. Tumbling 3D severed debris fragments!
    for (const d of world.debris) {
      buildBasis(d.dx, d.dy, d.dz, d.sx * 2, d.sy, d.sz, [0, 1, 0], bt);
      this._pushInst(
        d.shape, d.x, d.y, d.z,
        bt[0], bt[1], bt[2],
        bt[3], bt[4], bt[5],
        bt[6], bt[7], bt[8],
        d.color[0], d.color[1], d.color[2],
        d.mat, 0, d.heat, 0
      );
    }

    // 6. Wrecking Pendulum crane boom arm + iron chain cable + giant dark antique bronze sphere!
    if (world.pendulum.visible) {
      const p = world.pendulum;
      // Overhead pivot truss cap & angled steel jib boom extending off to left cliffside
      this._pushBoxSimple(p.pivot[0], p.pivot[1] + 0.65, p.pivot[2], 3.8, 1.3, 3.8, [0.18, 0.21, 0.25], MAT.STEEL);
      const boomX0 = p.pivot[0] - 42, boomY0 = p.pivot[1] + 2.2, boomZ0 = p.pivot[2];
      buildBasis(p.pivot[0] - boomX0, p.pivot[1] + 0.9 - boomY0, p.pivot[2] - boomZ0, Math.hypot(p.pivot[0] - boomX0, 1.3), 1.05, 1.15, [0, 1, 0], bt);
      this._pushInst(
        SHAPE.BOX,
        (boomX0 + p.pivot[0]) * 0.5, (boomY0 + p.pivot[1] + 0.9) * 0.5, (boomZ0 + p.pivot[2]) * 0.5,
        bt[0], bt[1], bt[2], bt[3], bt[4], bt[5], bt[6], bt[7], bt[8],
        0.22, 0.25, 0.29, MAT.STEEL
      );
      // Heavy iron cable
      const dx = p.pos[0] - p.pivot[0], dy = p.pos[1] - p.pivot[1], dz = p.pos[2] - p.pivot[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      buildBasis(dx, dy, dz, len, 0.34, 0.34, [0, 0, 1], bt);
      this._pushInst(
        SHAPE.CYLINDER,
        (p.pivot[0] + p.pos[0]) * 0.5,
        (p.pivot[1] + p.pos[1]) * 0.5,
        (p.pivot[2] + p.pos[2]) * 0.5,
        bt[0], bt[1], bt[2], bt[3], bt[4], bt[5], bt[6], bt[7], bt[8],
        0.14, 0.16, 0.18, MAT.CABLE
      );
      // Massive dark antique bronze demolition sphere
      this._pushInst(
        'sphere', p.pos[0], p.pos[1], p.pos[2],
        p.radius, 0, 0, 0, p.radius, 0, 0, 0, p.radius,
        0.46, 0.29, 0.14, MAT.BRONZE
      );
    }

    // 7. Blazing hypersonic meteoroids!
    for (const met of world.meteors) {
      this._pushInst(
        'sphere', met.x, met.y, met.z,
        met.radius, 0, 0, 0, met.radius, 0, 0, 0, met.radius,
        1.0, 0.55, 0.20, MAT.BEACON, 0, 1.3, 0.8
      );
    }

    // 8. Laser Cutter searing plasma line!
    if (world.laserBeam.active) {
      const lb = world.laserBeam;
      const dx = lb.x1 - lb.x0, dy = lb.y1 - lb.y0, dz = lb.z1 - lb.z0;
      const len = Math.hypot(dx, dy, dz) || 1;
      const thick = 0.22 * (lb.timer / 0.26);
      buildBasis(dx, dy, dz, len, thick, thick, [0, 1, 0], bt);
      this._pushInst(
        SHAPE.CYLINDER,
        (lb.x0 + lb.x1) * 0.5, (lb.y0 + lb.y1) * 0.5, (lb.z0 + lb.z1) * 0.5,
        bt[0], bt[1], bt[2], bt[3], bt[4], bt[5], bt[6], bt[7], bt[8],
        1.0, 0.24, 0.18, MAT.BEACON, 0, 0, 0.9
      );
    }

    // Upload dynamic instance buffers
    const gl = this.gl;
    for (const k of [SHAPE.BOX, SHAPE.CYLINDER, SHAPE.WEDGE, 'sphere']) {
      const b = this.batches[k];
      if (b.count > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b.instBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data.subarray(0, b.count * b.stride));
      }
    }
  }

  buildWaterRibbons(world) {
    const s = world.structure;
    let v = 0;
    const d = this.ribbonData;
    const pushV = (x, y, z, u, vv, foam) => {
      if (v >= this.maxRibbonVerts) return;
      const o = v * 6;
      d[o] = x; d[o + 1] = y; d[o + 2] = z;
      d[o + 3] = u; d[o + 4] = vv; d[o + 5] = foam;
      v++;
    };

    if (s && s.waterChannel) {
      for (const seg of s.waterChannel.segments) {
        const mf = s.members[seg.mF], mb = s.members[seg.mB];
        if (mf.broken && mb.broken) continue;
        const nFL = s.nodes[seg.left], nFR = s.nodes[seg.right];
        const nBL = s.nodes[seg.backL], nBR = s.nodes[seg.backR];
        const yOff = s.waterChannel.yOffset;
        pushV(nFL.x, nFL.y + yOff, nFL.z * 0.78, 0, seg.idx * 0.5, 0.15);
        pushV(nBL.x, nBL.y + yOff, nBL.z * 0.78, 1, seg.idx * 0.5, 0.15);
        pushV(nFR.x, nFR.y + yOff, nFR.z * 0.78, 0, (seg.idx + 1) * 0.5, 0.15);

        pushV(nFR.x, nFR.y + yOff, nFR.z * 0.78, 0, (seg.idx + 1) * 0.5, 0.15);
        pushV(nBL.x, nBL.y + yOff, nBL.z * 0.78, 1, seg.idx * 0.5, 0.15);
        pushV(nBR.x, nBR.y + yOff, nBR.z * 0.78, 1, (seg.idx + 1) * 0.5, 0.15);
      }

      // Cascading breached waterfall parabolic sheets!
      const steps = 10;
      for (const wf of world.waterfalls) {
        const hDrop = Math.max(1.0, wf.topY - wf.botY);
        const hw = wf.width * 0.5;
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps;
          const t1 = (k + 1) / steps;
          const x0 = wf.x + wf.dir * t0 * 3.8;
          const x1 = wf.x + wf.dir * t1 * 3.8;
          const y0 = wf.topY - t0 * t0 * hDrop;
          const y1 = wf.topY - t1 * t1 * hDrop;
          const f0 = 0.25 + t0 * 0.65;
          const f1 = 0.25 + t1 * 0.65;
          pushV(x0, y0, wf.z - hw, 0, t0 * 2.5, f0);
          pushV(x0, y0, wf.z + hw, 1, t0 * 2.5, f0);
          pushV(x1, y1, wf.z - hw, 0, t1 * 2.5, f1);

          pushV(x1, y1, wf.z - hw, 0, t1 * 2.5, f1);
          pushV(x0, y0, wf.z + hw, 1, t0 * 2.5, f0);
          pushV(x1, y1, wf.z + hw, 1, t1 * 2.5, f1);
        }
      }
    }

    this.ribbonVertCount = v;
    if (v > 0) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, v * 6));
    }
  }

  buildParticles(world) {
    let n = 0;
    const d = this.partData;
    const push = (x, y, z, sz, r, g, b, a, rot, kind) => {
      if (n >= MAX_PARTICLE_INST) return;
      const o = n * this.partStride;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = sz;
      d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
      d[o + 8] = rot; d[o + 9] = kind;
      n++;
    };

    for (const p of world.particles) {
      const t = clamp(p.age / p.life, 0, 1);
      const fade = (1 - t) * (1 - t * 0.45);
      if (p.kind === 0) {
        // Sunlit warm limestone dust plume
        push(p.x, p.y, p.z, p.size, 0.84, 0.75, 0.62, fade * 0.56, p.rot, 0);
      } else if (p.kind === 1) {
        // Frothy white river splash spray
        push(p.x, p.y, p.z, p.size, 0.90, 0.96, 0.98, fade * 0.78, p.rot, 1);
      } else if (p.kind === 2) {
        // Incandescent molten spark / meteor ember
        push(p.x, p.y, p.z, p.size, 1.0, lerp(0.85, 0.35, t), lerp(0.45, 0.08, t), fade, p.rot, 2);
      } else if (p.kind === 3) {
        // Darker warm pyroclastic smoke / shock cloud
        push(p.x, p.y, p.z, p.size, 0.42, 0.34, 0.28, fade * 0.62, p.rot, 3);
      } else if (p.kind === 4) {
        // Aqueduct cascading waterfall mist
        push(p.x, p.y, p.z, p.size, 0.72, 0.90, 0.98, fade * 0.55, p.rot, 1);
      } else {
        // Glittering shattered glass shard
        push(p.x, p.y, p.z, p.size, 0.72, 0.90, 1.0, fade * 0.95, p.rot, 4);
      }
    }

    // Expanding meteor shockwave rings (layered fiery halo billboard)
    for (const sw of world.shockwaves) {
      const t = clamp(sw.age / sw.maxAge, 0, 1);
      const sz = sw.radius * Math.pow(t, 0.55);
      push(sw.x, sw.y, sw.z, sz, 1.0, 0.65, 0.28, (1 - t) * 0.48, 0, 2);
    }

    // Laser cutter bright molten flare
    if (world.laserBeam.active && world.laserBeam.hasHit) {
      const lb = world.laserBeam;
      const pulse = clamp(lb.timer / 0.26, 0, 1);
      push(lb.hitX, lb.hitY, lb.hitZ, 2.2 * pulse, 1.0, 0.65, 0.38, pulse * 0.95, 0, 2);
    }

    this.particleCount = n;
    if (n > 0) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * this.partStride));
    }
  }

  render(world, camera, xrayTarget, realTime) {
    const gl = this.gl;
    this.xray = lerp(this.xray, xrayTarget ? 1.0 : 0.0, 0.14);

    // Build camera matrices
    const aspect = this.width / Math.max(1, this.height);
    mat4Perspective(this.projMat, (46 * Math.PI) / 180, aspect, 0.8, 420);

    // Subtle camera shake offset during seismic rupture or impacts
    const shake = world.cameraShake * 0.42;
    const sx = shake > 0.01 ? Math.sin(realTime * 47.0) * shake : 0;
    const sy = shake > 0.01 ? Math.cos(realTime * 53.0) * shake * 0.8 : 0;

    const eye = [
      camera.eye[0] + sx,
      camera.eye[1] + sy,
      camera.eye[2],
    ];
    this.camPos[0] = eye[0]; this.camPos[1] = eye[1]; this.camPos[2] = eye[2];
    mat4LookAt(this.viewMat, eye, camera.target, [0, 1, 0]);
    mat4Multiply(this.vpMat, this.projMat, this.viewMat);
    mat4Invert(this.invVPMat, this.vpMat);

    // Extract camera right/up vectors for crisp billboards
    this.camRight[0] = this.viewMat[0]; this.camRight[1] = this.viewMat[4]; this.camRight[2] = this.viewMat[8];
    this.camUp[0] = this.viewMat[1]; this.camUp[1] = this.viewMat[5]; this.camUp[2] = this.viewMat[9];

    // Directional light shadow frustum
    const ld = this.sunDir;
    const lLen = Math.hypot(ld[0], ld[1], ld[2]) || 1;
    const lx = ld[0] / lLen, ly = ld[1] / lLen, lz = ld[2] / lLen;
    mat4LookAt(this.lightViewMat, [lx * 95, 16 + ly * 95, lz * 95], [0, 16, 0], [0, 1, 0]);
    mat4Ortho(this.lightProjMat, -58, 58, -42, 62, 18, 220);
    mat4Multiply(this.lightVPMat, this.lightProjMat, this.lightViewMat);

    // Populate dynamic GPU instance buffers
    this.populateInstances(world);
    this.buildWaterRibbons(world);
    this.buildParticles(world);

    // ---- PASS 1: 2048x2048 Hardware PCF Shadow Map ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.shadowTerrainProg);
    gl.uniformMatrix4fv(this.shadowTerrainU.uLightVP, false, this.lightVPMat);
    gl.uniform3fv(this.shadowTerrainU.uPlateL, world.plateL);
    gl.uniform3fv(this.shadowTerrainU.uPlateR, world.plateR);
    gl.bindVertexArray(this.terrainVAO);
    gl.drawElements(gl.TRIANGLES, this.terrainIndexCount, gl.UNSIGNED_INT, 0);

    gl.useProgram(this.shadowInstProg);
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(this.shadowInstU.uLightVP, false, this.lightVPMat);
    for (const k of [SHAPE.BOX, SHAPE.CYLINDER, SHAPE.WEDGE, 'sphere']) {
      const b = this.batches[k];
      if (b.count > 0) {
        gl.bindVertexArray(b.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, b.vertCount, b.count);
      }
    }

    // ---- PASS 2: Main High-DPI Viewport Render ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.08, 0.12, 0.18, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky Dome (no depth write)
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(this.skyU.uInvVP, false, this.invVPMat);
    gl.uniform3fv(this.skyU.uCamPos, this.camPos);
    gl.uniform3f(this.skyU.uSunDir, lx, ly, lz);
    gl.uniform1f(this.skyU.uTime, realTime);
    gl.uniform1f(this.skyU.uXray, this.xray);
    gl.bindVertexArray(this.skyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    // Stratified Canyon Terrain
    gl.useProgram(this.terrainProg);
    gl.uniformMatrix4fv(this.terrainU.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(this.terrainU.uLightVP, false, this.lightVPMat);
    gl.uniform3fv(this.terrainU.uPlateL, world.plateL);
    gl.uniform3fv(this.terrainU.uPlateR, world.plateR);
    gl.uniform1i(this.terrainU.uShadowMap, 0);
    gl.uniform3fv(this.terrainU.uCamPos, this.camPos);
    gl.uniform3f(this.terrainU.uSunDir, lx, ly, lz);
    gl.uniform1f(this.terrainU.uXray, this.xray);
    gl.bindVertexArray(this.terrainVAO);
    gl.drawElements(gl.TRIANGLES, this.terrainIndexCount, gl.UNSIGNED_INT, 0);

    // Alpine Conifer Trees & Granite River Boulders
    gl.useProgram(this.propProg);
    gl.uniformMatrix4fv(this.propU.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(this.propU.uLightVP, false, this.lightVPMat);
    gl.uniform3fv(this.propU.uPlateL, world.plateL);
    gl.uniform3fv(this.propU.uPlateR, world.plateR);
    gl.uniform1i(this.propU.uShadowMap, 0);
    gl.uniform3fv(this.propU.uCamPos, this.camPos);
    gl.uniform3f(this.propU.uSunDir, lx, ly, lz);
    gl.uniform1f(this.propU.uXray, this.xray);

    gl.uniform1i(this.propU.uIsBoulder, 0);
    gl.bindVertexArray(this.treeVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.treeVertCount, this.treeCount);

    gl.uniform1i(this.propU.uIsBoulder, 1);
    gl.bindVertexArray(this.boulderVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.boulderVertCount, this.boulderCount);

    // Monumental Structures, Deck Slabs, Vehicles, Debris, Pendulum, Meteors, Laser!
    gl.useProgram(this.structProg);
    gl.uniformMatrix4fv(this.structU.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(this.structU.uLightVP, false, this.lightVPMat);
    gl.uniform1i(this.structU.uShadowMap, 0);
    gl.uniform3fv(this.structU.uCamPos, this.camPos);
    gl.uniform3f(this.structU.uSunDir, lx, ly, lz);
    gl.uniform1f(this.structU.uTime, realTime);
    gl.uniform1f(this.structU.uXray, this.xray);

    // Draw structural boxes/wedges double-sided safely for thin glass/deck panels
    gl.disable(gl.CULL_FACE);
    for (const k of [SHAPE.BOX, SHAPE.CYLINDER, SHAPE.WEDGE, 'sphere']) {
      const b = this.batches[k];
      if (b.count > 0) {
        gl.bindVertexArray(b.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, b.vertCount, b.count);
      }
    }

    // Flowing Turquoise Canyon River (alpha blend on)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.waterProg);
    gl.uniformMatrix4fv(this.waterU.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(this.waterU.uLightVP, false, this.lightVPMat);
    gl.uniform1f(this.waterU.uTime, realTime);
    gl.uniform1i(this.waterU.uShadowMap, 0);
    gl.uniform3fv(this.waterU.uCamPos, this.camPos);
    gl.uniform3f(this.waterU.uSunDir, lx, ly, lz);
    gl.uniform1f(this.waterU.uXray, this.xray);
    const spArr = new Float32Array(24 * 4);
    const spCount = Math.min(24, world.splashes.length);
    for (let i = 0; i < spCount; i++) {
      const sp = world.splashes[i];
      spArr[i * 4] = sp.x;
      spArr[i * 4 + 1] = sp.z;
      spArr[i * 4 + 2] = sp.age;
      spArr[i * 4 + 3] = sp.strength;
    }
    gl.uniform4fv(this.waterU.uSplashes, spArr);
    gl.uniform1i(this.waterU.uSplashCount, spCount);
    gl.bindVertexArray(this.riverVAO);
    gl.drawElements(gl.TRIANGLES, this.riverIndexCount, gl.UNSIGNED_INT, 0);

    // Aqueduct water channel & cascading waterfalls
    if (this.ribbonVertCount > 0) {
      gl.useProgram(this.ribbonProg);
      gl.uniformMatrix4fv(this.ribbonU.uVP, false, this.vpMat);
      gl.uniform1f(this.ribbonU.uTime, realTime);
      gl.uniform1f(this.ribbonU.uXray, this.xray);
      gl.bindVertexArray(this.ribbonVAO);
      gl.drawArrays(gl.TRIANGLES, 0, this.ribbonVertCount);
    }

    // Billowing volumetric dust plumes, river splash spray, sparks, glass glints, shockwaves
    if (this.particleCount > 0) {
      gl.depthMask(false);
      gl.useProgram(this.partProg);
      gl.uniformMatrix4fv(this.partU.uVP, false, this.vpMat);
      gl.uniform3fv(this.partU.uCamRight, this.camRight);
      gl.uniform3fv(this.partU.uCamUp, this.camUp);
      gl.bindVertexArray(this.partVAO);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particleCount);
      gl.depthMask(true);
    }

    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
