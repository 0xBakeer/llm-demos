// renderer.js — from-scratch WebGL2 renderer: shadow-mapped directional sun,
// procedural canyon terrain, animated river, instanced structural members,
// GPU point particles, and clip-space overlay lines. No external libraries.

import * as M from './math.js';
import * as S from './shaders.js';

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('Shader compile error: ' + gl.getShaderInfoLog(sh));
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
  }
  const cache = {};
  return {
    p,
    u(name) {
      if (!(name in cache)) cache[name] = gl.getUniformLocation(p, name);
      return cache[name];
    },
  };
}

// ---- unit mesh generators ----
function makeBox() {
  const p = [], n = [], idx = [];
  const faces = [
    { n: [1, 0, 0], v: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]] },
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  ];
  for (const f of faces) {
    const base = p.length / 3;
    for (const v of f.v) { p.push(v[0], v[1], v[2]); n.push(f.n[0], f.n[1], f.n[2]); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { p: new Float32Array(p), n: new Float32Array(n), idx: new Uint16Array(idx) };
}

function makeCylinder(seg = 12) {
  const p = [], n = [], idx = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const base = p.length / 3;
    p.push(c0, -0.5, s0, c1, -0.5, s1, c0, 0.5, s0, c1, 0.5, s1);
    n.push(c0, 0, s0, c1, 0, s1, c0, 0, s0, c1, 0, s1);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const cb = p.length / 3; p.push(0, -0.5, 0); n.push(0, -1, 0);
  const ct = p.length / 3; p.push(0, 0.5, 0); n.push(0, 1, 0);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const b0 = p.length / 3; p.push(Math.cos(a0), -0.5, Math.sin(a0)); n.push(0, -1, 0);
    const b1 = p.length / 3; p.push(Math.cos(a1), -0.5, Math.sin(a1)); n.push(0, -1, 0);
    idx.push(cb, b1, b0);
    const t0 = p.length / 3; p.push(Math.cos(a0), 0.5, Math.sin(a0)); n.push(0, 1, 0);
    const t1 = p.length / 3; p.push(Math.cos(a1), 0.5, Math.sin(a1)); n.push(0, 1, 0);
    idx.push(ct, t0, t1);
  }
  return { p: new Float32Array(p), n: new Float32Array(n), idx: new Uint16Array(idx) };
}

function makeSphere(lat = 12, lon = 16) {
  const p = [], n = [], idx = [];
  for (let y = 0; y <= lat; y++) {
    const phi = (y / lat) * Math.PI;
    for (let x = 0; x <= lon; x++) {
      const th = (x / lon) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      p.push(nx, ny, nz); n.push(nx, ny, nz);
    }
  }
  for (let y = 0; y < lat; y++) {
    for (let x = 0; x < lon; x++) {
      const a = y * (lon + 1) + x, b = a + lon + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { p: new Float32Array(p), n: new Float32Array(n), idx: new Uint16Array(idx) };
}

function makeTerrain() {
  const NX = 150, NZ = 170;
  const X0 = -200, X1 = 200, Z0 = -260, Z1 = 260;
  const p = [], n = [], idx = [];
  for (let j = 0; j <= NZ; j++) {
    const z = Z0 + (Z1 - Z0) * j / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = X0 + (X1 - X0) * i / NX;
      const h = M.terrainHeight(x, z);
      p.push(x, h, z);
      const e = 0.6;
      const tx = [2 * e, M.terrainHeight(x + e, z) - M.terrainHeight(x - e, z), 0];
      const tz = [0, M.terrainHeight(x, z + e) - M.terrainHeight(x, z - e), 2 * e];
      const nn = M.vnorm(M.vcross(tz, tx));
      n.push(nn[0], nn[1], nn[2]);
    }
  }
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return { p: new Float32Array(p), n: new Float32Array(n), idx: new Uint32Array(idx) };
}

function makeWater() {
  const NX = 40, NZ = 80;
  const X0 = -80, X1 = 80, Z0 = -260, Z1 = 260;
  const p = [], idx = [];
  for (let j = 0; j <= NZ; j++) {
    const z = Z0 + (Z1 - Z0) * j / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = X0 + (X1 - X0) * i / NX;
      p.push(x, 0, z);
    }
  }
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return { p: new Float32Array(p), idx: new Uint32Array(idx) };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.05, 0.06, 0.08, 1);
    this._programs();
    this._meshes();
    this._instances();
    this._shadow();
    this._particles();
    this._overlay();
    this.resize();
  }

  _programs() {
    const gl = this.gl;
    this.sky = createProgram(gl, S.SKY_VS, S.SKY_FS);
    this.terrain = createProgram(gl, S.TERRAIN_VS, S.TERRAIN_FS);
    this.water = createProgram(gl, S.WATER_VS, S.WATER_FS);
    this.member = createProgram(gl, S.MEMBER_VS, S.MEMBER_FS);
    this.particle = createProgram(gl, S.PARTICLE_VS, S.PARTICLE_FS);
    this.overlay = createProgram(gl, S.OVERLAY_VS, S.OVERLAY_FS);
    this.sphere = createProgram(gl, S.SPHERE_VS, S.SPHERE_FS);
    this.shadowInst = createProgram(gl, S.SHADOW_VS, S.SHADOW_FS);
    this.shadowTerrain = createProgram(gl, S.SHADOW_TERRAIN_VS, S.SHADOW_FS);
    this.shadowSphere = createProgram(gl, S.SHADOW_SPHERE_VS, S.SHADOW_FS);
  }

  _makeMesh(data, withNormal) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, data.p, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (withNormal && data.n) {
      const nb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nb);
      gl.bufferData(gl.ARRAY_BUFFER, data.n, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    }
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return {
      vao,
      count: data.idx.length,
      type: data.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }

  _meshes() {
    this.boxMesh = this._makeMesh(makeBox(), true);
    this.cylMesh = this._makeMesh(makeCylinder(), true);
    this.sphereMesh = this._makeMesh(makeSphere(), true);
    this.terrainMesh = this._makeMesh(makeTerrain(), true);
    this.waterMesh = this._makeMesh(makeWater(), false);
    this.skyVAO = this.gl.createVertexArray();
  }

  _instances() {
    const gl = this.gl;
    this.maxInstances = 4096;
    this.instData = new Float32Array(this.maxInstances * 36);
    this.instVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 36 * 4;
    for (const mesh of [this.boxMesh, this.cylMesh]) {
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
      for (let i = 0; i < 9; i++) {
        const loc = 2 + i;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, i * 16);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.bindVertexArray(null);
    }
  }

  _shadow() {
    const gl = this.gl;
    this.shadowSize = 2048;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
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
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Shadow FBO incomplete');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _particles() {
    const gl = this.gl;
    this.maxParticles = 4000;
    this.pAlphaData = new Float32Array(this.maxParticles * 10);
    this.pAddData = new Float32Array(this.maxParticles * 10);
    this.pAlphaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlphaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pAlphaData.byteLength, gl.DYNAMIC_DRAW);
    this.pAddBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAddBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pAddData.byteLength, gl.DYNAMIC_DRAW);
    this.pAlphaVAO = this._particleVAO(this.pAlphaBuf);
    this.pAddVAO = this._particleVAO(this.pAddBuf);
  }

  _particleVAO(buf) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 28);
    gl.bindVertexArray(null);
    return vao;
  }

  _overlay() {
    const gl = this.gl;
    this.overlayData = new Float32Array(128 * 2);
    this.overlayBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.overlayBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.overlayData.byteLength, gl.DYNAMIC_DRAW);
    this.overlayVAO = gl.createVertexArray();
    gl.bindVertexArray(this.overlayVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.overlayBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _setCommon(pr, s) {
    const gl = this.gl;
    gl.uniformMatrix4fv(pr.u('uViewProj'), false, s.viewProj);
    gl.uniformMatrix4fv(pr.u('uLightVP'), false, s.lightVP);
    gl.uniform3fv(pr.u('uSunDir'), s.sunDir);
    gl.uniform3fv(pr.u('uSunColor'), s.sunColor);
    gl.uniform3fv(pr.u('uCamPos'), s.camPos);
    gl.uniform3fv(pr.u('uFogColor'), s.fogColor);
    gl.uniform1f(pr.u('uFogDensity'), s.fogDensity);
    gl.uniform1f(pr.u('uTime'), s.time);
    gl.uniform1f(pr.u('uXray'), s.xray ? 1 : 0);
  }

  render(s) {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    // ---- shadow pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    let pr = this.shadowTerrain;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uLightVP'), false, s.lightVP);
    gl.uniform1f(pr.u('uTime'), s.time);
    gl.uniform1f(pr.u('uShear'), s.quakeShear);
    gl.uniform1f(pr.u('uShake'), s.quakeShake);
    gl.bindVertexArray(this.terrainMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.terrainMesh.count, this.terrainMesh.type, 0);
    pr = this.shadowInst;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uLightVP'), false, s.lightVP);
    if (s.boxCount > 0) {
      gl.bindVertexArray(this.boxMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.boxMesh.count, this.boxMesh.type, 0, s.boxCount);
    }
    if (s.cylCount > 0) {
      gl.bindVertexArray(this.cylMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.cylMesh.count, this.cylMesh.type, 0, s.cylCount);
    }
    pr = this.shadowSphere;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uLightVP'), false, s.lightVP);
    gl.bindVertexArray(this.sphereMesh.vao);
    for (const sp of s.spheres) {
      gl.uniformMatrix4fv(pr.u('uModel'), false, sp.model);
      gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, this.sphereMesh.type, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ---- sky ----
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    pr = this.sky;
    gl.useProgram(pr.p);
    gl.uniform3fv(pr.u('uCamRight'), s.camRight);
    gl.uniform3fv(pr.u('uCamUp'), s.camUp);
    gl.uniform3fv(pr.u('uCamFwd'), s.camFwd);
    gl.uniform3fv(pr.u('uSunDir'), s.sunDir);
    gl.uniform3fv(pr.u('uSunColor'), s.sunColor);
    gl.uniform1f(pr.u('uTanHalfFov'), s.tanHalfFov);
    gl.uniform1f(pr.u('uAspect'), this.canvas.width / this.canvas.height);
    gl.uniform1f(pr.u('uXray'), s.xray ? 1 : 0);
    gl.bindVertexArray(this.skyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    // ---- terrain ----
    pr = this.terrain;
    gl.useProgram(pr.p);
    this._setCommon(pr, s);
    gl.uniform1f(pr.u('uShear'), s.quakeShear);
    gl.uniform1f(pr.u('uShake'), s.quakeShake);
    gl.uniform1i(pr.u('uShadow'), 0);
    gl.uniform2f(pr.u('uShadowTexel'), 1 / this.shadowSize, 1 / this.shadowSize);
    gl.bindVertexArray(this.terrainMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.terrainMesh.count, this.terrainMesh.type, 0);

    // ---- water ----
    pr = this.water;
    gl.useProgram(pr.p);
    this._setCommon(pr, s);
    gl.uniform1f(pr.u('uQuake'), s.quakeAmp || 0);
    gl.uniform1i(pr.u('uShadow'), 0);
    gl.uniform2f(pr.u('uShadowTexel'), 1 / this.shadowSize, 1 / this.shadowSize);
    gl.uniform4fv(pr.u('uRings[0]'), s.rings);
    gl.uniform1i(pr.u('uRingCount'), s.ringCount);
    gl.bindVertexArray(this.waterMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.waterMesh.count, this.waterMesh.type, 0);

    // ---- instanced members ----
    pr = this.member;
    gl.useProgram(pr.p);
    this._setCommon(pr, s);
    gl.uniform1i(pr.u('uShadow'), 0);
    gl.uniform2f(pr.u('uShadowTexel'), 1 / this.shadowSize, 1 / this.shadowSize);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVBO);
    if (s.boxCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.boxData.subarray(0, s.boxCount * 36));
      gl.bindVertexArray(this.boxMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.boxMesh.count, this.boxMesh.type, 0, s.boxCount);
    }
    if (s.cylCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.cylData.subarray(0, s.cylCount * 36));
      gl.bindVertexArray(this.cylMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.cylMesh.count, this.cylMesh.type, 0, s.cylCount);
    }

    // ---- spheres (pendulum bob, meteor) ----
    pr = this.sphere;
    gl.useProgram(pr.p);
    this._setCommon(pr, s);
    gl.bindVertexArray(this.sphereMesh.vao);
    for (const sp of s.spheres) {
      gl.uniformMatrix4fv(pr.u('uModel'), false, sp.model);
      gl.uniform3fv(pr.u('uColor'), sp.color);
      gl.uniform1f(pr.u('uEmissive'), sp.emissive ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, this.sphereMesh.type, 0);
    }

    // ---- particles ----
    gl.depthMask(false);
    pr = this.particle;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uViewProj'), false, s.viewProj);
    gl.uniformMatrix4fv(pr.u('uView'), false, s.view);
    gl.uniform1f(pr.u('uPointScale'), this.canvas.height / (2 * s.tanHalfFov));
    if (s.alphaCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlphaBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.alphaData.subarray(0, s.alphaCount * 10));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.pAlphaVAO);
      gl.drawArrays(gl.POINTS, 0, s.alphaCount);
    }
    if (s.addCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pAddBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.addData.subarray(0, s.addCount * 10));
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(this.pAddVAO);
      gl.drawArrays(gl.POINTS, 0, s.addCount);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // ---- overlay (laser cut trail, clip space) ----
    if (s.overlayCount > 1) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      pr = this.overlay;
      gl.useProgram(pr.p);
      gl.uniform3f(pr.u('uColor'), 1.0, 0.15, 0.1);
      gl.uniform1f(pr.u('uAlpha'), 0.85);
      gl.uniform1f(pr.u('uPointSize'), 10.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.overlayBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.overlayData.subarray(0, s.overlayCount * 2));
      gl.bindVertexArray(this.overlayVAO);
      gl.drawArrays(gl.LINE_STRIP, 0, s.overlayCount);
      gl.drawArrays(gl.POINTS, 0, s.overlayCount);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.bindVertexArray(null);
  }
}
