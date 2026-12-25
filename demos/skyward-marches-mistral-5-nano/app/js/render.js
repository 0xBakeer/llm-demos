'use strict';
// WebGL2 renderer: shaders, procedural textures, mesh upload, frustum culling, frame drawing.

const R = {
  gl: null,
  canvas: null,
  progs: {},
  tex: {},
  islands: [],
  quad: null,        // billboard quad VAO
  cloudBuf: null,    // cloud puff instances
  mistBuf: null,
  shaftBuf: null,
  waterfallMesh: null,
  flagMesh: null,
  birdMesh: null,
  birdBuf: null,
  airshipMeshes: [],
  propMesh: null,
  sailsMesh: null,
  stats: { triangles: 0, drawCalls: 0 },
};

// ---------------- shaders ----------------

const VOX_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
uniform mat4 uVP;
uniform mat4 uModel;
out vec3 vNormal;
out vec3 vColor;
out float vEmissive;
out vec3 vWorld;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor.rgb;
  vEmissive = aColor.a;
  gl_Position = uVP * wp;
}`;

const VOX_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
in vec3 vWorld;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogNear;
uniform float uFogFar;
uniform float uEmissive;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float ndl = max(dot(n, uSunDir), 0.0);
  float hemi = n.y * 0.5 + 0.5;
  vec3 amb = mix(uAmbGround, uAmbSky, hemi);
  vec3 lit = vColor * (amb + uSunColor * ndl);
  lit += vColor * vEmissive * uEmissive;
  float d = distance(vWorld, uCamPos);
  float fog = smoothstep(uFogNear, uFogFar, d);
  vec3 col = mix(lit, uFogColor, fog);
  outColor = vec4(col, 1.0);
}`;

const SKY_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uCamFwd;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalf;
uniform float uAspect;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uNight;
uniform float uTime;
uniform float uCamY;
uniform float uCloudY;
out vec4 outColor;
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  vec3 dir = normalize(uCamFwd + uCamRight * (vUv.x * 2.0 - 1.0) * uTanHalf * uAspect + uCamUp * (vUv.y * 2.0 - 1.0) * uTanHalf);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.5);
  vec3 col = mix(uHorizon, uZenith, t);
  col = mix(uFogColor, col, smoothstep(-0.2, 0.06, h));
  float under = smoothstep(uCloudY + 40.0, uCloudY - 40.0, uCamY);
  col = mix(col, vec3(0.04, 0.06, 0.11), under * 0.9);
  float sd = max(dot(dir, uSunDir), 0.0);
  float sunVis = 1.0 - under;
  col += uSunColor * pow(sd, 400.0) * 3.0 * sunVis;
  col += uSunColor * pow(sd, 14.0) * 0.4 * sunVis;
  col += uSunColor * pow(sd, 3.0) * 0.1 * sunVis;
  if (uNight > 0.3 && h > -0.05) {
    vec3 q = floor(dir * 220.0);
    float rnd = hash13(q);
    if (rnd > 0.9965) {
      float tw = 0.6 + 0.4 * sin(uTime * 2.0 + rnd * 120.0);
      col += vec3(0.9, 0.95, 1.0) * tw * smoothstep(0.3, 0.8, uNight) * smoothstep(-0.05, 0.15, h) * 1.2;
    }
  }
  outColor = vec4(col, 1.0);
}`;

const CLOUD_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
uniform mat4 uVP;
uniform vec3 uCamPos;
uniform float uY;
uniform float uSize;
out vec3 vWorld;
void main() {
  vec3 wp = vec3(uCamPos.x + aCorner.x * uSize, uY, uCamPos.z + aCorner.y * uSize);
  vWorld = wp;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const CLOUD_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uNight;
uniform float uNoiseScale;
uniform vec2 uScroll;
uniform float uOpacity;
uniform vec3 uLitColor;
uniform vec3 uShadowColor;
out vec4 outColor;
void main() {
  vec2 uv = vWorld.xz * uNoiseScale + uScroll * uTime;
  float n1 = texture(uNoise, uv).r;
  float n2 = texture(uNoise, uv * 3.1 - uScroll * uTime * 1.7).g;
  float n = n1 * 0.8 + n2 * 0.2;
  vec2 sunOff = normalize(uSunDir.xz + vec2(0.0001)) * 0.025;
  float nSun = texture(uNoise, uv + sunOff).r;
  float lit = clamp(0.5 + (n - nSun) * 3.0, 0.0, 1.0);
  vec3 col = mix(uShadowColor, uLitColor, lit);
  col *= 0.8 + 0.2 * max(uSunDir.y, 0.0);
  float d = distance(vWorld.xz, uCamPos.xz);
  float a = smoothstep(0.38, 0.72, n) * uOpacity;
  a *= 1.0 - smoothstep(1600.0, 4600.0, d);
  col = mix(col, uFogColor, smoothstep(1000.0, 4200.0, d) * 0.8);
  float fromBelow = step(uCamPos.y, vWorld.y);
  col = mix(col, col * vec3(0.6, 0.65, 0.8), fromBelow);
  col *= mix(1.0, 0.5, uNight);
  outColor = vec4(col, a);
}`;

const BILL_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 iCenter;
layout(location=2) in vec2 iSizeAlpha;
layout(location=3) in vec3 iTint;
uniform mat4 uVP;
uniform mat4 uView;
out vec2 vUv;
out float vAlpha;
out vec3 vTint;
out vec3 vWorld;
void main() {
  vec3 right = vec3(uView[0][0], uView[1][0], uView[2][0]);
  vec3 up = vec3(uView[0][1], uView[1][1], uView[2][1]);
  vec3 wp = iCenter + (right * aCorner.x + up * aCorner.y) * iSizeAlpha.x;
  vWorld = wp;
  vUv = aCorner * 0.5 + 0.5;
  vAlpha = iSizeAlpha.y;
  vTint = iTint;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const BILL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAlpha;
in vec3 vTint;
in vec3 vWorld;
uniform sampler2D uTex;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogNear;
uniform float uFogFar;
out vec4 outColor;
void main() {
  vec4 t = texture(uTex, vUv);
  float a = t.a * vAlpha;
  if (a < 0.004) discard;
  vec3 col = t.rgb * vTint;
  // sun-edged tops: subtle vertical warm gradient on every billboard
  col *= mix(0.88, 1.12, vUv.y);
  col = mix(col, col * vec3(1.08, 1.02, 0.88), vUv.y * 0.6);
  float d = distance(vWorld, uCamPos);
  float fog = smoothstep(uFogNear, uFogFar, d);
  col = mix(col, uFogColor, fog);
  outColor = vec4(col, a);
}`;

const AURORA_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
uniform mat4 uVP;
uniform mat4 uView;
uniform vec3 uCenter;
uniform vec2 uSize;
out vec2 vUv;
void main() {
  vec3 right = normalize(vec3(uView[0][0], 0.0, uView[2][0]));
  vec3 wp = uCenter + right * aCorner.x * uSize.x + vec3(0.0, 1.0, 0.0) * aCorner.y * uSize.y;
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const AURORA_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uNight;
out vec4 outColor;
void main() {
  vec2 uv = vec2(vUv.x * 4.0 + uTime * 0.03, vUv.y * 0.6 - uTime * 0.05);
  float n1 = texture(uNoise, uv).r;
  float n2 = texture(uNoise, uv * 2.3 + vec2(uTime * 0.02, 0.0)).g;
  float curtain = smoothstep(0.3, 0.7, n1 * 0.7 + n2 * 0.5);
  float edge = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x))
             * smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
  float a = curtain * edge * smoothstep(0.45, 0.8, uNight) * 0.7;
  vec3 col = mix(vec3(0.1, 0.9, 0.8), vec3(0.35, 1.0, 0.5), n2);
  outColor = vec4(col, a);
}`;

const FALL_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
uniform mat4 uVP;
out vec2 vUv;
out vec3 vWorld;
void main() {
  vUv = aUv;
  vWorld = aPos;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const FALL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vWorld;
uniform sampler2D uTex;
uniform float uTime;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogNear;
uniform float uFogFar;
out vec4 outColor;
void main() {
  vec2 uv = vec2(vUv.x, vUv.y * 4.0 - uTime * 0.9);
  vec4 t = texture(uTex, uv);
  float fade = smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.06, vUv.y);
  float a = t.a * fade * 0.95;
  vec3 col = t.rgb;
  float foam = smoothstep(0.10, 0.0, vUv.y) * (0.5 + 0.5 * sin(vUv.x * 26.0 - uTime * 7.0 + vUv.y * 12.0));
  col = mix(col, vec3(1.0), foam * 0.85);
  a = max(a, foam * 0.85);
  float bot = smoothstep(0.72, 1.0, vUv.y);
  col = mix(col, vec3(1.0, 0.99, 0.97), bot * 0.8);
  a = max(a, bot * 0.6);
  if (a < 0.004) discard;
  float d = distance(vWorld, uCamPos);
  float fog = smoothstep(uFogNear, uFogFar, d);
  col = mix(col, uFogColor, fog);
  outColor = vec4(col, a);
}`;

const FLAG_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aFlag;
uniform mat4 uVP;
uniform mat4 uModel;
uniform float uTime;
uniform float uPhase;
out float vShade;
void main() {
  vec3 p = aPos;
  float w = aFlag;
  p.z += sin(w * 5.0 - uTime * 4.0 + uPhase) * 0.5 * w;
  p.y += sin(w * 3.0 - uTime * 3.0 + uPhase) * 0.12 * w;
  vec4 wp = uModel * vec4(p, 1.0);
  vShade = 0.75 + 0.25 * sin(w * 5.0 - uTime * 4.0 + uPhase);
  gl_Position = uVP * wp;
}`;

const FLAG_FS = `#version 300 es
precision highp float;
in float vShade;
uniform vec3 uColor;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
out vec4 outColor;
void main() {
  vec3 col = uColor * (uAmbSky + uSunColor * 0.6) * vShade;
  outColor = vec4(col, 1.0);
}`;

const BIRD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aWing;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iHeadingPhaseScale;
uniform mat4 uVP;
uniform float uTime;
out float vShade;
void main() {
  vec3 p = aPos;
  float ang = sin(uTime * 9.0 + iHeadingPhaseScale.y) * 0.9 * aWing;
  float ca = cos(ang), sa = sin(ang);
  p = vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.z);
  float ch = cos(iHeadingPhaseScale.x), sh = sin(iHeadingPhaseScale.x);
  p = vec3(p.x * ch + p.z * sh, p.y, -p.x * sh + p.z * ch);
  p = p * iHeadingPhaseScale.z + iPos;
  vShade = 0.8 + 0.2 * aWing;
  gl_Position = uVP * vec4(p, 1.0);
}`;

const BIRD_FS = `#version 300 es
precision highp float;
in float vShade;
uniform vec3 uColor;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
out vec4 outColor;
void main() {
  outColor = vec4(uColor * (uAmbSky + uSunColor * 0.5) * vShade, 1.0);
}`;

// ---------------- GL helpers ----------------

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('Shader compile error: ' + gl.getShaderInfoLog(sh));
  }
  return sh;
}

function makeProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function makeTexture(gl, t, wrap) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.size, t.sizeY || t.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
  const w = wrap || gl.REPEAT;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

// ---------------- procedural textures ----------------

function makeNoiseTexture(size) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const r = fbm2p(u * 8, v * 8, 8, 4, 11);
      const g = fbm2p(u * 8, v * 8, 8, 4, 37);
      const b = fbm2p(u * 16, v * 16, 16, 3, 73);
      const i = (y * size + x) * 4;
      data[i] = Math.round(r * 255);
      data[i + 1] = Math.round(g * 255);
      data[i + 2] = Math.round(b * 255);
      data[i + 3] = 255;
    }
  }
  return { data, size };
}

function makeSolidTexture() {
  const size = 8;
  const data = new Uint8Array(size * size * 4).fill(255);
  return { size, data };
}

function makeBankTexture(size) {
  // sculpted cloud bank: harder edge, internal pockets, warm top shading
  const data = new Uint8Array(size * size * 4);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x - half) / half, v = (y - half) / half;
      const r = Math.sqrt(u * u + v * v);
      const n = fbm2(x * 0.05, y * 0.05, 4, 313);
      const n2 = fbm2(x * 0.13 + 40, y * 0.13, 3, 917);
      let a = smoothstep(1.0, 0.62, r + (n - 0.5) * 0.35);
      a *= 0.55 + 0.45 * smoothstep(0.3, 0.7, n2);
      a = clamp(a, 0, 1);
      const shade = 0.78 + 0.32 * n2;
      const i = (y * size + x) * 4;
      data[i] = Math.round(255 * shade);
      data[i + 1] = Math.round(255 * shade * 0.98);
      data[i + 2] = Math.round(255 * shade * 0.92);
      data[i + 3] = Math.round(255 * a);
    }
  }
  return { size, data };
}

function makePuffTexture(size) {
  const data = new Uint8Array(size * size * 4);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x - half) / half, v = (y - half) / half;
      const r = Math.sqrt(u * u + v * v);
      const n = fbm2(x * 0.06, y * 0.06, 4, 99);
      let a = smoothstep(1.0, 0.25, r) * (0.5 + 0.5 * n);
      a = clamp(a, 0, 1);
      const shade = 0.82 + 0.18 * n;
      const i = (y * size + x) * 4;
      data[i] = Math.round(255 * shade);
      data[i + 1] = Math.round(255 * shade);
      data[i + 2] = Math.round(255 * Math.min(1, shade + 0.05));
      data[i + 3] = Math.round(a * 255);
    }
  }
  return { data, size };
}

function makeWaterTexture(w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const streak = noise2(x * 0.35, y * 0.02, 5);
      const fine = noise2(x * 0.9, y * 0.08, 17);
      let a = smoothstep(0.2, 0.5, streak * 0.7 + fine * 0.3);
      a = 0.35 + 0.65 * a;
      a *= 0.75 + 0.25 * noise2(x * 0.2, y * 0.05, 29);
      const shade = 0.8 + 0.2 * fine;
      const i = (y * w + x) * 4;
      data[i] = Math.round(235 * shade);
      data[i + 1] = Math.round(248 * shade);
      data[i + 2] = Math.round(255 * shade);
      data[i + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
  }
  return { data, size: w, sizeY: h };
}

// ---------------- mesh upload ----------------

function uploadMesh(gl, mesh) {
  const vcount = mesh.vertexCount;
  const stride = 20;
  const buf = new ArrayBuffer(vcount * stride);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < vcount; i++) {
    const o = i * stride;
    dv.setFloat32(o, mesh.positions[i * 3], true);
    dv.setFloat32(o + 4, mesh.positions[i * 3 + 1], true);
    dv.setFloat32(o + 8, mesh.positions[i * 3 + 2], true);
    u8[o + 12] = mesh.normals[i * 3];
    u8[o + 13] = mesh.normals[i * 3 + 1];
    u8[o + 14] = mesh.normals[i * 3 + 2];
    u8[o + 15] = mesh.colors[i * 4];
    u8[o + 16] = mesh.colors[i * 4 + 1];
    u8[o + 17] = mesh.colors[i * 4 + 2];
    u8[o + 18] = mesh.colors[i * 4 + 3];
  }
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.BYTE, true, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 15);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: mesh.indices.length };
}

function uploadRawMesh(gl, positions, indices, extraAttrs) {
  // extraAttrs: [{name, data, size}] uploaded to locations 1..n
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  let loc = 1;
  const bufs = [];
  if (extraAttrs) {
    for (const a of extraAttrs) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a.data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, 0, 0);
      bufs.push(b);
      loc++;
    }
  }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, bufs, count: indices.length };
}

// instanced billboard buffer: per-instance center(3), sizeAlpha(2), tint(3) = 8 floats
function makeBillboardBuffer(gl, maxInstances) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  // quad
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // instances
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ARRAY_BUFFER, maxInstances * 8 * 4, gl.DYNAMIC_DRAW);
  const stride = 32;
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 20);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);
  return { vao, ibo, quad, max: maxInstances, data: new Float32Array(maxInstances * 8) };
}

function uploadInstanceData(gl, buf, count, floatsPerInstance) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.ibo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.data.subarray(0, count * floatsPerInstance));
}

// bird instanced buffer: per-instance pos(3), heading/phase/scale(3) = 6 floats
function makeBirdBuffer(gl, maxInstances) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const mesh = makeBirdMesh();
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const wbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, wbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.wings, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ARRAY_BUFFER, maxInstances * 6 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 24, 12);
  gl.vertexAttribDivisor(3, 1);
  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, ibo, count: mesh.indices.length, max: maxInstances, data: new Float32Array(maxInstances * 6) };
}

// ---------------- init ----------------

function initGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  R.gl = gl;
  R.canvas = canvas;
  R.progs.vox = makeProgram(gl, VOX_VS, VOX_FS);
  R.progs.sky = makeProgram(gl, SKY_VS, SKY_FS);
  R.progs.cloud = makeProgram(gl, CLOUD_VS, CLOUD_FS);
  R.progs.bill = makeProgram(gl, BILL_VS, BILL_FS);
  R.progs.fall = makeProgram(gl, FALL_VS, FALL_FS);
  R.progs.flag = makeProgram(gl, FLAG_VS, FLAG_FS);
  R.progs.bird = makeProgram(gl, BIRD_VS, BIRD_FS);
  R.tex.noise = makeTexture(gl, makeNoiseTexture(256));
  R.tex.puff = makeTexture(gl, makePuffTexture(128), gl.CLAMP_TO_EDGE);
  R.tex.water = makeTexture(gl, makeWaterTexture(64, 256));
  R.cloudBuf = makeBillboardBuffer(gl, 220);
  R.mistBuf = makeBillboardBuffer(gl, 96);
  R.shaftBuf = makeBillboardBuffer(gl, 16);
  R.fireflyBuf = makeBillboardBuffer(gl, 80);
  R.birdBuf = makeBirdBuffer(gl, 64);
  // cloud sea quad
  R.cloudSeaVAO = gl.createVertexArray();
  gl.bindVertexArray(R.cloudSeaVAO);
  const qbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qbuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  // dynamic voxel meshes
  const air0 = makeAirshipGrid(0);
  const air1 = makeAirshipGrid(1);
  R.airshipMeshes = [uploadMesh(gl, meshGrid(air0.grid, [0, 0, 0])), uploadMesh(gl, meshGrid(air1.grid, [0, 0, 0]))];
  R.propMesh = uploadMesh(gl, meshGrid(makePropellerGrid(), [0, 0, 0]));
  R.sailsMesh = uploadMesh(gl, meshGrid(makeWindmillSailsGrid(), [0, 0, 0]));
  R.dragonMeshes = {
    body: uploadMesh(gl, meshGrid(makeDragonBodyGrid(), [0, 0, 0])),
    tail: uploadMesh(gl, meshGrid(makeDragonTailGrid(), [0, 0, 0])),
    wingIn: uploadMesh(gl, meshGrid(makeDragonWingGrid(true), [0, 0, 0])),
    wingOut: uploadMesh(gl, meshGrid(makeDragonWingGrid(false), [0, 0, 0])),
    tailFin: uploadMesh(gl, meshGrid(makeDragonTailFinGrid(), [0, 0, 0])),
  };
  R.hoopMesh = uploadMesh(gl, meshGrid(makeHoopGrid(), [-29, -29, -3]));
  R.wakeBuf = makeBillboardBuffer(gl, 48);
  R.cueBuf = makeBillboardBuffer(gl, 24);
  R.streamerBuf = makeBillboardBuffer(gl, 64);
  R.tex.solid = makeTexture(gl, makeSolidTexture());
  R.tex.bank = makeTexture(gl, makeBankTexture(128), gl.CLAMP_TO_EDGE);
  R.bankBuf = makeBillboardBuffer(gl, 40);
  R.starBuf = makeBillboardBuffer(gl, 24);
  R.distantIsletMesh = uploadMesh(gl, meshGrid(makeDistantIsletGrid(), [-11, -8, -11]));
  R.progs.aurora = makeProgram(gl, AURORA_VS, AURORA_FS);
  R.auroraVAO = gl.createVertexArray();
  gl.bindVertexArray(R.auroraVAO);
  const aq = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, aq);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return gl;
}

function uploadWorldMeshes(gl, world) {
  R.islands = [];
  for (const isl of world.islands) {
    const mesh = meshGrid(isl.grid, isl.offset);
    const uploaded = uploadMesh(gl, mesh);
    const g = isl.grid;
    const center = [isl.offset[0] + g.w / 2, isl.offset[1] + g.h / 2, isl.offset[2] + g.d / 2];
    const radius = 0.5 * Math.sqrt(g.w * g.w + g.h * g.h + g.d * g.d);
    R.islands.push({ ...uploaded, center, radius, name: isl.name, grid: g, offset: isl.offset });
  }
  // solid voxel lookup for collision-aware cameras (world point -> bool)
  R.solidAt = (p) => {
    for (const isl of R.islands) {
      const dx = p[0] - isl.center[0], dy = p[1] - isl.center[1], dz = p[2] - isl.center[2];
      if (dx * dx + dy * dy + dz * dz > isl.radius * isl.radius) continue;
      const g = isl.grid;
      const lx = Math.floor(p[0] - isl.offset[0]);
      const ly = Math.floor(p[1] - isl.offset[1]);
      const lz = Math.floor(p[2] - isl.offset[2]);
      if (lx >= 0 && ly >= 0 && lz >= 0 && lx < g.w && ly < g.h && lz < g.d && g.get(lx, ly, lz)) return true;
    }
    return false;
  };
  // waterfall geometry: each waterfall splits into 3 streams with gaps
  const pos = [], uv = [], idx = [];
  let base = 0;
  for (const wf of world.waterfalls) {
    const streams = 3;
    const sw = wf.width * 0.26;
    const gap = wf.width * 0.11;
    for (let s = 0; s < streams; s++) {
      const cx = wf.x + (s - 1) * (sw + gap);
      const x0 = cx - sw / 2;
      const x1 = cx + sw / 2;
      const yTop = wf.y, yBot = wf.y - wf.height;
      const z = wf.z;
      pos.push(x0, yTop, z, x1, yTop, z, x1, yBot, z, x0, yBot, z);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  R.waterfallMesh = uploadRawMesh(gl, pos, idx, [{ data: uv, size: 2 }]);
  R.waterfallCount = idx.length;
}

// ---------------- frustum ----------------

function extractPlanes(m) {
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  return [
    [r3[0] + r0[0], r3[1] + r0[1], r3[2] + r0[2], r3[3] + r0[3]],
    [r3[0] - r0[0], r3[1] - r0[1], r3[2] - r0[2], r3[3] - r0[3]],
    [r3[0] + r1[0], r3[1] + r1[1], r3[2] + r1[2], r3[3] + r1[3]],
    [r3[0] - r1[0], r3[1] - r1[1], r3[2] - r1[2], r3[3] - r1[3]],
    [r3[0] + r2[0], r3[1] + r2[1], r3[2] + r2[2], r3[3] + r2[3]],
    [r3[0] - r2[0], r3[1] - r2[1], r3[2] - r2[2], r3[3] - r2[3]],
  ];
}

function sphereVisible(planes, c, r) {
  for (let i = 0; i < 6; i++) {
    const p = planes[i];
    if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
  }
  return true;
}

// ---------------- frame drawing ----------------

function setVoxUniforms(gl, prog, S) {
  gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uVP'), false, S.vp);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uSunDir'), S.day.sunDir);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uSunColor'), S.day.sunColor);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uAmbSky'), S.day.ambSky);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uAmbGround'), S.day.ambGround);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uFogColor'), S.day.fogColor);
  gl.uniform3fv(gl.getUniformLocation(prog, 'uCamPos'), S.camPos);
  gl.uniform1f(gl.getUniformLocation(prog, 'uFogNear'), S.fogNear);
  gl.uniform1f(gl.getUniformLocation(prog, 'uFogFar'), S.fogFar);
  gl.uniform1f(gl.getUniformLocation(prog, 'uEmissive'), S.day.emissive);
}

function renderFrame(S) {
  const gl = R.gl;
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  gl.viewport(0, 0, W, H);
  gl.clearColor(S.day.fogColor[0], S.day.fogColor[1], S.day.fogColor[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  R.stats.triangles = 0;
  R.stats.drawCalls = 0;

  // ---- sky ----
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  const sky = R.progs.sky;
  gl.useProgram(sky);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uCamFwd'), S.camFwd);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uCamRight'), S.camRight);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uCamUp'), S.camUp);
  gl.uniform1f(gl.getUniformLocation(sky, 'uTanHalf'), S.tanHalf);
  gl.uniform1f(gl.getUniformLocation(sky, 'uAspect'), S.aspect);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uSunDir'), S.day.sunDir);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uZenith'), S.day.zenith);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uHorizon'), S.day.horizon);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uSunColor'), S.day.sunColor);
  gl.uniform3fv(gl.getUniformLocation(sky, 'uFogColor'), S.day.fogColor);
  gl.uniform1f(gl.getUniformLocation(sky, 'uNight'), S.day.night);
  gl.uniform1f(gl.getUniformLocation(sky, 'uTime'), S.time);
  gl.uniform1f(gl.getUniformLocation(sky, 'uCamY'), S.camPos[1]);
  gl.uniform1f(gl.getUniformLocation(sky, 'uCloudY'), S.cloudSeaY);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  R.stats.drawCalls++;

  // ---- opaque voxel world ----
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  const vox = R.progs.vox;
  gl.useProgram(vox);
  setVoxUniforms(gl, vox, S);
  const ident = m4identity();
  gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, ident);
  const planes = extractPlanes(S.vp);
  for (const isl of R.islands) {
    if (!sphereVisible(planes, isl.center, isl.radius)) continue;
    gl.bindVertexArray(isl.vao);
    gl.drawElements(gl.TRIANGLES, isl.count, gl.UNSIGNED_INT, 0);
    R.stats.triangles += isl.count / 3;
    R.stats.drawCalls++;
  }

  // ---- distant craggy islets for vast skyline scale ----
  if (S.distantIslets) {
    for (const d of S.distantIslets) {
      gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, d.model);
      gl.bindVertexArray(R.distantIsletMesh.vao);
      gl.drawElements(gl.TRIANGLES, R.distantIsletMesh.count, gl.UNSIGNED_INT, 0);
      R.stats.triangles += R.distantIsletMesh.count / 3;
      R.stats.drawCalls++;
    }
  }

  // ---- dynamic voxel objects (airships, propellers, sails) ----
  for (const a of S.airships) {
    gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, a.model);
    gl.bindVertexArray(R.airshipMeshes[a.variant].vao);
    gl.drawElements(gl.TRIANGLES, R.airshipMeshes[a.variant].count, gl.UNSIGNED_INT, 0);
    R.stats.triangles += R.airshipMeshes[a.variant].count / 3;
    R.stats.drawCalls++;
    // propeller
    gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, a.propModel);
    gl.bindVertexArray(R.propMesh.vao);
    gl.drawElements(gl.TRIANGLES, R.propMesh.count, gl.UNSIGNED_INT, 0);
    R.stats.drawCalls++;
  }
  for (const m of S.mills) {
    gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, m.model);
    gl.bindVertexArray(R.sailsMesh.vao);
    gl.drawElements(gl.TRIANGLES, R.sailsMesh.count, gl.UNSIGNED_INT, 0);
    R.stats.drawCalls++;
  }

  // ---- sky dragon (ride mode) ----
  if (S.dragon && S.dragon.parts) {
    gl.disable(gl.CULL_FACE);
    for (const part of S.dragon.parts) {
      const mesh = R.dragonMeshes[part.mesh];
      gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, part.model);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      R.stats.drawCalls++;
      R.stats.triangles += mesh.count / 3;
    }
    gl.enable(gl.CULL_FACE);
  }

  // ---- courier hoops ----
  if (S.courier && S.courier.hoops) {
    for (const h of S.courier.hoops) {
      gl.uniformMatrix4fv(gl.getUniformLocation(vox, 'uModel'), false, h.model);
      gl.bindVertexArray(R.hoopMesh.vao);
      gl.drawElements(gl.TRIANGLES, R.hoopMesh.count, gl.UNSIGNED_INT, 0);
      R.stats.drawCalls++;
      R.stats.triangles += R.hoopMesh.count / 3;
    }
  }

  // ---- birds ----
  if (S.birdCount > 0) {
    gl.disable(gl.CULL_FACE);
    const bird = R.progs.bird;
    gl.useProgram(bird);
    gl.uniformMatrix4fv(gl.getUniformLocation(bird, 'uVP'), false, S.vp);
    gl.uniform1f(gl.getUniformLocation(bird, 'uTime'), S.time);
    gl.uniform3fv(gl.getUniformLocation(bird, 'uColor'), [0.16, 0.15, 0.18]);
    gl.uniform3fv(gl.getUniformLocation(bird, 'uSunColor'), S.day.sunColor);
    gl.uniform3fv(gl.getUniformLocation(bird, 'uAmbSky'), S.day.ambSky);
    uploadInstanceData(gl, R.birdBuf, S.birdCount, 6);
    gl.bindVertexArray(R.birdBuf.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, R.birdBuf.count, gl.UNSIGNED_SHORT, 0, S.birdCount);
    R.stats.drawCalls++;
    gl.enable(gl.CULL_FACE);
  }

  // ---- flags ----
  gl.disable(gl.CULL_FACE);
  const flag = R.progs.flag;
  gl.useProgram(flag);
  gl.uniformMatrix4fv(gl.getUniformLocation(flag, 'uVP'), false, S.vp);
  gl.uniform1f(gl.getUniformLocation(flag, 'uTime'), S.time);
  gl.uniform3fv(gl.getUniformLocation(flag, 'uSunColor'), S.day.sunColor);
  gl.uniform3fv(gl.getUniformLocation(flag, 'uAmbSky'), S.day.ambSky);
  for (const f of S.flags) {
    gl.uniformMatrix4fv(gl.getUniformLocation(flag, 'uModel'), false, f.model);
    gl.uniform1f(gl.getUniformLocation(flag, 'uPhase'), f.phase);
    gl.uniform3fv(gl.getUniformLocation(flag, 'uColor'), f.color);
    gl.bindVertexArray(f.mesh.vao);
    gl.drawElements(gl.TRIANGLES, f.mesh.count, gl.UNSIGNED_SHORT, 0);
    R.stats.drawCalls++;
  }
  gl.enable(gl.CULL_FACE);

  // ---- transparent: layered cloud sea (farthest layer first) ----
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const cloud = R.progs.cloud;
  gl.useProgram(cloud);
  gl.uniformMatrix4fv(gl.getUniformLocation(cloud, 'uVP'), false, S.vp);
  gl.uniform3fv(gl.getUniformLocation(cloud, 'uCamPos'), S.camPos);
  gl.uniform1f(gl.getUniformLocation(cloud, 'uSize'), 7000);
  gl.uniform1i(gl.getUniformLocation(cloud, 'uNoise'), 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, R.tex.noise);
  gl.uniform3fv(gl.getUniformLocation(cloud, 'uSunDir'), S.day.sunDir);
  gl.uniform3fv(gl.getUniformLocation(cloud, 'uFogColor'), S.day.fogColor);
  gl.uniform1f(gl.getUniformLocation(cloud, 'uTime'), S.time);
  gl.uniform1f(gl.getUniformLocation(cloud, 'uNight'), S.day.night);
  const layers = S.cloudLayers.slice().sort((a, b) => Math.abs(S.camPos[1] - b.y) - Math.abs(S.camPos[1] - a.y));
  for (const L of layers) {
    gl.uniform1f(gl.getUniformLocation(cloud, 'uY'), L.y);
    gl.uniform1f(gl.getUniformLocation(cloud, 'uNoiseScale'), L.scale);
    gl.uniform2fv(gl.getUniformLocation(cloud, 'uScroll'), L.scroll);
    gl.uniform1f(gl.getUniformLocation(cloud, 'uOpacity'), L.opacity);
    gl.uniform3fv(gl.getUniformLocation(cloud, 'uLitColor'), L.lit);
    gl.uniform3fv(gl.getUniformLocation(cloud, 'uShadowColor'), L.shadow);
    gl.bindVertexArray(R.cloudSeaVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    R.stats.drawCalls++;
  }

  // ---- aurora curtains (blue hour surprise) ----
  if (S.aurora && S.aurora.length > 0 && S.day.night > 0.45) {
    const aur = R.progs.aurora;
    gl.useProgram(aur);
    gl.uniformMatrix4fv(gl.getUniformLocation(aur, 'uVP'), false, S.vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(aur, 'uView'), false, S.view);
    gl.uniform1i(gl.getUniformLocation(aur, 'uNoise'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, R.tex.noise);
    gl.uniform1f(gl.getUniformLocation(aur, 'uTime'), S.time);
    gl.uniform1f(gl.getUniformLocation(aur, 'uNight'), S.day.night);
    gl.bindVertexArray(R.auroraVAO);
    for (const c of S.aurora) {
      gl.uniform3fv(gl.getUniformLocation(aur, 'uCenter'), c.center);
      gl.uniform2fv(gl.getUniformLocation(aur, 'uSize'), c.size);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      R.stats.drawCalls++;
    }
  }

  // ---- transparent: waterfalls ----
  const fall = R.progs.fall;
  gl.useProgram(fall);
  gl.uniformMatrix4fv(gl.getUniformLocation(fall, 'uVP'), false, S.vp);
  gl.uniform1i(gl.getUniformLocation(fall, 'uTex'), 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, R.tex.water);
  gl.uniform1f(gl.getUniformLocation(fall, 'uTime'), S.time);
  gl.uniform3fv(gl.getUniformLocation(fall, 'uFogColor'), S.day.fogColor);
  gl.uniform3fv(gl.getUniformLocation(fall, 'uCamPos'), S.camPos);
  gl.uniform1f(gl.getUniformLocation(fall, 'uFogNear'), S.fogNear);
  gl.uniform1f(gl.getUniformLocation(fall, 'uFogFar'), S.fogFar);
  gl.bindVertexArray(R.waterfallMesh.vao);
  gl.drawElements(gl.TRIANGLES, R.waterfallCount, gl.UNSIGNED_SHORT, 0);
  R.stats.drawCalls++;

  // ---- transparent: billboards (clouds, mist, shafts) ----
  const bill = R.progs.bill;
  gl.useProgram(bill);
  gl.uniformMatrix4fv(gl.getUniformLocation(bill, 'uVP'), false, S.vp);
  gl.uniformMatrix4fv(gl.getUniformLocation(bill, 'uView'), false, S.view);
  gl.uniform1i(gl.getUniformLocation(bill, 'uTex'), 0);
  gl.uniform3fv(gl.getUniformLocation(bill, 'uFogColor'), S.day.fogColor);
  gl.uniform3fv(gl.getUniformLocation(bill, 'uCamPos'), S.camPos);
  gl.uniform1f(gl.getUniformLocation(bill, 'uFogNear'), S.fogNear);
  gl.uniform1f(gl.getUniformLocation(bill, 'uFogFar'), S.fogFar);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, R.tex.puff);

  function drawBill(buf, count, additive, tex) {
    if (count <= 0) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex || R.tex.puff);
    uploadInstanceData(gl, buf, count, 8);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(buf.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    R.stats.drawCalls++;
  }
  drawBill(R.bankBuf, S.bankCount, false, R.tex.bank);
  drawBill(R.cloudBuf, S.cloudCount, false);
  drawBill(R.mistBuf, S.mistCount, false);
  drawBill(R.fireflyBuf, S.fireflyCount, true);
  if (S.wakeCount > 0) drawBill(R.wakeBuf, S.wakeCount, true);
  drawBill(R.shaftBuf, S.shaftCount, true);
  if (S.starCount > 0) drawBill(R.starBuf, S.starCount, true);
  if (S.courier) {
    if (S.courier.cueCount > 0) drawBill(R.cueBuf, S.courier.cueCount, true);
    if (S.courier.streamerCount > 0) drawBill(R.streamerBuf, S.courier.streamerCount, false, R.tex.solid);
  }

  gl.disable(gl.BLEND);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.bindVertexArray(null);
}
