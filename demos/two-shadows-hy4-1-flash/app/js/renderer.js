// WebGL2 renderer: warm plaster corner, dark metal sculpture, and two fixed
// directional shadow maps that project the real rotating mesh onto the walls.

import { ROWS } from './alphabet.js';
import {
  CELL, CENTER, Y_CENTER, WALL_W, WALL_H, LIGHT_NEAR, LIGHT_FAR,
} from './geometry.js';

export function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function project(m, p) {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [x / w, y / w, z / w];
}

const EYE_DIR = (() => {
  const v = [0.55, 1.25, 0.6];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();
const TARGET = [1.65, 1.3, 1.65];

export function computeCamera(aspect, scene) {
  const { y0, z0, x0, colsLeft, colsRight } = scene;
  const h = ROWS * CELL;
  const wL = colsLeft * CELL;
  const wR = colsRight * CELL;
  const pts = [
    [0, y0 - 0.02, z0 - 0.02],
    [0, y0 + h + 0.02, z0 + wL + 0.02],
    [0, y0 - 0.02, z0 + wL + 0.02],
    [0, y0 + h + 0.02, z0 - 0.02],
    [x0 - 0.02, y0 - 0.02, 0],
    [x0 + wR + 0.02, y0 + h + 0.02, 0],
    [x0 - 0.02, y0 + h + 0.02, 0],
    [x0 + wR + 0.02, y0 - 0.02, 0],
  ];
  const r = 0.5 * Math.hypot(wL, wR);
  const hy = h / 2 + 0.02;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const px = CENTER + r * Math.cos(a);
    const pz = CENTER + r * Math.sin(a);
    pts.push([px, Y_CENTER - hy, pz], [px, Y_CENTER + hy, pz]);
  }

  const fov = (39 * Math.PI) / 180;
  function fits(dist) {
    const eye = TARGET.map((t, i) => t + dist * EYE_DIR[i]);
    const vp = mat4Mul(mat4Perspective(fov, aspect, 0.1, 60), mat4LookAt(eye, TARGET, [0, 1, 0]));
    for (const p of pts) {
      const q = project(vp, p);
      if (q[2] < 0 || q[2] > 1) return false;
      if (q[0] < -0.94 || q[0] > 0.94) return false;
      if (q[1] < -0.88 || q[1] > 0.86) return false;
    }
    return { eye, vp };
  }

  let lo = 2.5, hi = 40;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return fits(hi) || fits(40);
}

const CONSTANTS = `
const float WALL_W = ${WALL_W.toFixed(4)};
const float WALL_H = ${WALL_H.toFixed(4)};
const float LIGHT_NEAR = ${LIGHT_NEAR.toFixed(4)};
const float LIGHT_FAR = ${LIGHT_FAR.toFixed(4)};
const float SHADOW_TEXEL = 1.0 / 2048.0;
`;

const VS = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
in float aSurface;
uniform mat4 uVP;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNormal;
flat out int vSurface;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(uModel) * aNormal;
  vSurface = int(aSurface + 0.5);
  gl_Position = uVP * w;
}`;

const FS = `#version 300 es
precision highp float;
${CONSTANTS}
in vec3 vWorld;
in vec3 vNormal;
flat in int vSurface;
uniform sampler2D uShadowL;
uniform sampler2D uShadowR;
uniform float uLeftOn;
uniform float uRightOn;
uniform vec3 uEye;
out vec4 frag;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float pcf(sampler2D map, vec2 uv, float d, float bias) {
  float lit = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      vec2 t = uv + vec2(float(i), float(j)) * SHADOW_TEXEL * 1.15;
      if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) {
        lit += 1.0;
      } else {
        lit += step(d - bias, texture(map, t).r);
      }
    }
  }
  return lit / 9.0;
}

float shadowLeft(vec3 p, float bias) {
  vec2 uv = vec2(p.z / WALL_W, p.y / WALL_H);
  float d = (LIGHT_FAR - p.x) / (LIGHT_FAR - LIGHT_NEAR);
  return pcf(uShadowL, uv, d, bias);
}
float shadowRight(vec3 p, float bias) {
  vec2 uv = vec2(p.x / WALL_W, p.y / WALL_H);
  float d = (LIGHT_FAR - p.z) / (LIGHT_FAR - LIGHT_NEAR);
  return pcf(uShadowR, uv, d, bias);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  vec3 warmLight = vec3(1.0, 0.955, 0.89);
  vec3 col;

  if (vSurface == 3) {
    // Dark patinated metal construction.
    float tone = 0.085 + 0.028 * (n.x * 0.5 + n.y * 1.0 + n.z * 0.7);
    vec3 metal = vec3(tone * 1.06, tone * 1.0, tone * 0.94);
    vec3 sp = vWorld + n * 0.014;
    float visL = shadowLeft(sp, 0.0022);
    float visR = shadowRight(sp, 0.0022);
    float diffL = max(dot(n, vec3(1.0, 0.0, 0.0)), 0.0) * uLeftOn * visL;
    float diffR = max(dot(n, vec3(0.0, 0.0, 1.0)), 0.0) * uRightOn * visR;
    float diffU = max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0);
    vec3 hL = normalize(vec3(1.0, 0.0, 0.0) + V);
    vec3 hR = normalize(vec3(0.0, 0.0, 1.0) + V);
    float specL = pow(max(dot(n, hL), 0.0), 46.0) * uLeftOn * visL;
    float specR = pow(max(dot(n, hR), 0.0), 46.0) * uRightOn * visR;
    float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);
    col = metal * (0.72 + 1.05 * diffL + 0.98 * diffR + 0.42 * diffU);
    col += warmLight * (0.32 * specL + 0.28 * specR + 0.085 * rim);
  } else {
    // Warm plaster walls and floor with subtle fine and broad mottling.
    vec2 tcoord = vSurface == 0 ? vec2(vWorld.z, vWorld.y)
                : vSurface == 1 ? vec2(vWorld.x, vWorld.y)
                : vec2(vWorld.x, vWorld.z);
    float mottle = (noise2(tcoord * 1.7) - 0.5) * 0.036
                 + (noise2(tcoord * 15.0) - 0.5) * 0.017;
    vec3 plaster = vec3(0.885, 0.835, 0.765) + mottle;
    float corner = smoothstep(0.0, 0.6, vWorld.x + vWorld.z);
    float skirting = smoothstep(0.0, 0.18, vWorld.y);
    if (vSurface != 2) plaster *= 0.945 + 0.055 * corner;
    else plaster *= vec3(0.90, 0.87, 0.83);
    plaster *= 0.96 + 0.04 * skirting;

    float visL = 1.0, visR = 1.0;
    if (vSurface == 0) visL = shadowLeft(vWorld, 0.0012);
    if (vSurface == 1) visR = shadowRight(vWorld, 0.0012);
    float diffL = max(dot(n, vec3(1.0, 0.0, 0.0)), 0.0) * uLeftOn * visL;
    float diffR = max(dot(n, vec3(0.0, 0.0, 1.0)), 0.0) * uRightOn * visR;
    float diffU = max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0);
    float baseAmbient = 0.34 + (vSurface != 2 ? 0.12 * (1.0 - (vSurface == 0 ? uLeftOn : uRightOn)) : 0.0);
    float light = baseAmbient + (vSurface == 2 ? 0.38 : 0.16) * diffU + 0.70 * diffL + 0.68 * diffR;
    col = plaster * light;
    // Warm indirect bounce inside the corner.
    if (vSurface != 2) col += vec3(0.018, 0.013, 0.009) * (1.0 - skirting);
  }
  frag = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const SHADOW_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uModel;
uniform int uLightAxis;
${CONSTANTS}
void main() {
  vec3 p = (uModel * vec4(aPos, 1.0)).xyz;
  float u, v, d;
  if (uLightAxis == 0) {
    u = p.z / WALL_W;
    v = p.y / WALL_H;
    d = (LIGHT_FAR - p.x) / (LIGHT_FAR - LIGHT_NEAR);
  } else {
    u = p.x / WALL_W;
    v = p.y / WALL_H;
    d = (LIGHT_FAR - p.z) / (LIGHT_FAR - LIGHT_NEAR);
  }
  gl_Position = vec4(u * 2.0 - 1.0, v * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision mediump float;
void main() {}`;

function compile(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
  }
  return sh;
}

function program(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function quadVertices(corners, normal, surface) {
  // Two triangles from four corners.
  const [a, b, c, d] = corners;
  const out = [];
  for (const p of [a, b, c, a, c, d]) {
    out.push(p[0], p[1], p[2], normal[0], normal[1], normal[2], surface);
  }
  return out;
}

export class GalleryRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;
    this.mainProg = program(gl, VS, FS);
    this.shadowProg = program(gl, SHADOW_VS, SHADOW_FS);

    this.mainLoc = {
      aPos: gl.getAttribLocation(this.mainProg, 'aPos'),
      aNormal: gl.getAttribLocation(this.mainProg, 'aNormal'),
      aSurface: gl.getAttribLocation(this.mainProg, 'aSurface'),
      uVP: gl.getUniformLocation(this.mainProg, 'uVP'),
      uModel: gl.getUniformLocation(this.mainProg, 'uModel'),
      uShadowL: gl.getUniformLocation(this.mainProg, 'uShadowL'),
      uShadowR: gl.getUniformLocation(this.mainProg, 'uShadowR'),
      uLeftOn: gl.getUniformLocation(this.mainProg, 'uLeftOn'),
      uRightOn: gl.getUniformLocation(this.mainProg, 'uRightOn'),
      uEye: gl.getUniformLocation(this.mainProg, 'uEye'),
    };
    this.shadowLoc = {
      aPos: gl.getAttribLocation(this.shadowProg, 'aPos'),
      uModel: gl.getUniformLocation(this.shadowProg, 'uModel'),
      uLightAxis: gl.getUniformLocation(this.shadowProg, 'uLightAxis'),
    };

    const room = [
      ...quadVertices([[0, 0, 0], [0, 0, WALL_W], [0, WALL_H, WALL_W], [0, WALL_H, 0]], [1, 0, 0], 0),
      ...quadVertices([[0, 0, 0], [WALL_W, 0, 0], [WALL_W, WALL_H, 0], [0, WALL_H, 0]], [0, 0, 1], 1),
      ...quadVertices([[0, 0, 0], [WALL_W, 0, 0], [WALL_W, 0, WALL_W], [0, 0, WALL_W]], [0, 1, 0], 2),
    ];
    this.roomVAO = this.makeVAO(new Float32Array(room), null, this.mainLoc, 7);
    this.roomCount = room.length / 7;

    this.sculptureVAO = null;
    this.shadowVAO = null;
    this.sculpturePosVBO = null;
    this.sculptureCount = 0;

    this.shadowMaps = [
      this.makeShadowMap(),
      this.makeShadowMap(),
    ];
    gl.clearColor(0.79, 0.745, 0.68, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  makeVAO(data, indices, loc, stride) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const bytes = stride * 4;
    if (loc.aPos >= 0) {
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, bytes, 0);
    }
    if (loc.aNormal >= 0) {
      gl.enableVertexAttribArray(loc.aNormal);
      gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, bytes, 12);
    }
    if (loc.aSurface >= 0) {
      gl.enableVertexAttribArray(loc.aSurface);
      gl.vertexAttribPointer(loc.aSurface, 1, gl.FLOAT, false, bytes, 24);
    }
    let ibo = null;
    if (indices) {
      ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, ibo };
  }

  makeShadowMap() {
    const gl = this.gl;
    const size = 2048;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Shadow framebuffer incomplete');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, size };
  }

  setMesh(mesh) {
    const gl = this.gl;
    const count = mesh.positions.length / 3;
    const data = new Float32Array(count * 7);
    for (let i = 0; i < count; i++) {
      const b = i * 7;
      data[b] = mesh.positions[i * 3];
      data[b + 1] = mesh.positions[i * 3 + 1];
      data[b + 2] = mesh.positions[i * 3 + 2];
      data[b + 3] = mesh.normals[i * 3];
      data[b + 4] = mesh.normals[i * 3 + 1];
      data[b + 5] = mesh.normals[i * 3 + 2];
      data[b + 6] = 3; // metal surface id
    }
    if (this.sculptureVAO) {
      gl.deleteVertexArray(this.sculptureVAO.vao);
      gl.deleteBuffer(this.sculptureVAO.vbo);
      if (this.sculptureVAO.ibo) gl.deleteBuffer(this.sculptureVAO.ibo);
    }
    if (this.shadowVAO) {
      gl.deleteVertexArray(this.shadowVAO);
      gl.deleteBuffer(this.sculpturePosVBO);
    }
    this.sculptureVAO = this.makeVAO(data, mesh.triangles, this.mainLoc, 7);
    this.sculptureCount = mesh.triangles.length;
    // Lightweight VAO for the depth-only shadow pass (position only).
    this.shadowVAO = gl.createVertexArray();
    gl.bindVertexArray(this.shadowVAO);
    this.sculpturePosVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sculpturePosVBO);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.shadowLoc.aPos);
    gl.vertexAttribPointer(this.shadowLoc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sculptureVAO.ibo);
    gl.bindVertexArray(null);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render({ model, vp, eye, leftOn, rightOn }) {
    const gl = this.gl;
    this.resize();

    // Pass 1 & 2: depth of the sculpture from each fixed directional light.
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowLoc.uModel, false, model);
    gl.bindVertexArray(this.shadowVAO);
    gl.viewport(0, 0, 2048, 2048);
    for (let k = 0; k < 2; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMaps[k].fbo);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(this.shadowLoc.uLightAxis, k);
      gl.drawElements(gl.TRIANGLES, this.sculptureCount, gl.UNSIGNED_INT, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Pass 3: shaded gallery and sculpture with both projected shadows.
    gl.useProgram(this.mainProg);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.mainLoc.uVP, false, vp);
    gl.uniformMatrix4fv(this.mainLoc.uModel, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
    gl.uniform1f(this.mainLoc.uLeftOn, leftOn ? 1 : 0);
    gl.uniform1f(this.mainLoc.uRightOn, rightOn ? 1 : 0);
    gl.uniform3fv(this.mainLoc.uEye, eye);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[0].tex);
    gl.uniform1i(this.mainLoc.uShadowL, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[1].tex);
    gl.uniform1i(this.mainLoc.uShadowR, 1);

    gl.bindVertexArray(this.roomVAO.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.roomCount);

    gl.uniformMatrix4fv(this.mainLoc.uModel, false, model);
    gl.bindVertexArray(this.sculptureVAO.vao);
    gl.drawElements(gl.TRIANGLES, this.sculptureCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}
