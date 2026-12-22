/**
 * WebGL2 renderer pipeline for The Lantern Tide:
 *   - Adaptive HDR offscreen FBO (RGBA16F with RGBA8 fallback)
 *   - Half-res planar reflection FBO for broken amber canal ribbons
 *   - 3-level separable Gaussian bloom pyramid
 *   - Instanced analytic 3D paper lanterns + additive mist halos
 *   - Dynamic inner translucent whale core veil with parting carve holes
 *   - Graceful resize & WebGL context loss guard
 */

import {
  mat4Create,
  mat4LookAt,
  mat4Multiply,
  mat4Invert,
  mat4FromPositionYawPitchRoll,
  vec3NormalizeOut,
} from './math.js';
import {
  SKY_VERT, SKY_FRAG,
  CANAL_VERT, CANAL_FRAG,
  CORE_VERT, CORE_FRAG,
  LANTERN_VERT, LANTERN_FRAG,
  GLOW_VERT, GLOW_FRAG,
  WATER_VERT, WATER_FRAG,
  POST_VERT, BRIGHT_FRAG, BLUR_FRAG, COMPOSITE_FRAG,
} from './shaders.js';
import { INSTANCE_FLOATS } from './simulation.js';

function compileShader(gl, type, source, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'unknown compile error';
    gl.deleteShader(sh);
    throw new Error(`${label} shader compile failed: ${info}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label} VS`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label} FS`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`${label} program link failed: ${info}`);
  }
  return prog;
}

function getUniformMap(gl, prog, names) {
  const map = {};
  for (const name of names) {
    map[name] = gl.getUniformLocation(prog, name);
  }
  return map;
}

function createRenderTarget(gl, w, h, hdr, withDepth) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internalFormat = hdr ? gl.RGBA16F : gl.RGBA8;
  const type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  let depthRb = null;
  if (withDepth) {
    depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
  }

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteTexture(tex);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    gl.deleteFramebuffer(fbo);
    return null;
  }
  return { fbo, tex, depthRb, width: w, height: h };
}

function deleteRenderTarget(gl, rt) {
  if (!rt) return;
  gl.deleteTexture(rt.tex);
  if (rt.depthRb) gl.deleteRenderbuffer(rt.depthRb);
  gl.deleteFramebuffer(rt.fbo);
}

export class LanternRenderer {
  constructor(canvas, sceneData, skiffData, waterData, sim) {
    this.canvas = canvas;
    this.sim = sim;
    this.gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!this.gl) {
      throw new Error('WebGL2 unavailable');
    }

    const gl = this.gl;
    // Detect float/half-float color target support for HDR bloom
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalf = gl.getExtension('EXT_color_buffer_half_float');
    this.useHDR = Boolean(extFloat || extHalf);
    if (this.useHDR) {
      gl.getExtension('OES_texture_half_float_linear');
    }

    // Compile programs
    this.pSky = createProgram(gl, SKY_VERT, SKY_FRAG, 'sky');
    this.uSky = getUniformMap(gl, this.pSky, ['uInvViewProj', 'uTime', 'uClipY']);

    this.pCanal = createProgram(gl, CANAL_VERT, CANAL_FRAG, 'canal');
    this.uCanal = getUniformMap(gl, this.pCanal, ['uViewProj', 'uModel', 'uCamPos', 'uTime', 'uClipY', 'uPatientWarmth', 'uWhaleLights']);

    this.pCore = createProgram(gl, CORE_VERT, CORE_FRAG, 'core');
    this.uCore = getUniformMap(gl, this.pCore, ['uViewProj', 'uCamPos', 'uClipY', 'uCarveSpheres', 'uPatientWarmth']);

    this.pLantern = createProgram(gl, LANTERN_VERT, LANTERN_FRAG, 'lantern');
    this.uLantern = getUniformMap(gl, this.pLantern, [
      'uViewProj', 'uView', 'uCamPos', 'uCamRight', 'uCamUp',
      'uViewportH', 'uProjScaleY', 'uTime', 'uReflectPass',
    ]);

    this.pGlow = createProgram(gl, GLOW_VERT, GLOW_FRAG, 'glow');
    this.uGlow = getUniformMap(gl, this.pGlow, ['uViewProj', 'uCamRight', 'uCamUp', 'uReflectPass']);

    this.pWater = createProgram(gl, WATER_VERT, WATER_FRAG, 'water');
    this.uWater = getUniformMap(gl, this.pWater, [
      'uViewProj', 'uReflectTex', 'uCamPos', 'uTime',
      'uRipples', 'uWhaleLights', 'uBowLantern', 'uPatientWarmth',
    ]);

    this.pBright = createProgram(gl, POST_VERT, BRIGHT_FRAG, 'bright');
    this.uBright = getUniformMap(gl, this.pBright, ['uTex']);

    this.pBlur = createProgram(gl, POST_VERT, BLUR_FRAG, 'blur');
    this.uBlur = getUniformMap(gl, this.pBlur, ['uTex', 'uDir']);

    this.pComp = createProgram(gl, POST_VERT, COMPOSITE_FRAG, 'composite');
    this.uComp = getUniformMap(gl, this.pComp, ['uSceneTex', 'uBloom1', 'uBloom2', 'uBloom3', 'uTime', 'uHasBloom']);

    // Build VAOs & static buffers
    this.fsQuadVao = this.buildFullscreenQuad();
    this.canalGeo = this.buildStaticMesh(sceneData.mesh);
    this.skiffGeo = this.buildStaticMesh(skiffData.mesh);
    this.waterGeo = this.buildWaterGeometry(waterData);
    this.coreGeo = this.buildCoreGeometry(sim.coreMesh);
    this.lanternGeo = this.buildLanternInstancedVao(sim.totalInstanceCap);
    this.glowGeo = this.buildGlowInstancedVao(sim.totalInstanceCap);

    // Reusable matrices / scratch vectors
    this.identity = mat4Create();
    this.skiffModel = mat4Create();
    this.reflView = mat4Create();
    this.reflViewProj = mat4Create();
    this.invViewProj = mat4Create();
    this.invReflViewProj = mat4Create();
    this.camRight = new Float32Array(3);
    this.camUp = new Float32Array(3);
    this.reflEye = new Float32Array(3);
    this.reflTarget = new Float32Array(3);

    // Render targets (sized in resize())
    this.sceneRT = null;
    this.reflRT = null;
    this.bloomRTs = []; // [{a, b}, {a, b}, {a, b}]
    this.width = 0;
    this.height = 0;
    this.reflScale = 0.62;
    this.bloomLevels = 3;
  }

  buildFullscreenQuad() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  buildStaticMesh(mesh) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const bindArr = (loc, data, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bindArr(0, mesh.positions, 3);
    bindArr(1, mesh.normals, 3);
    bindArr(2, mesh.uvs, 2);
    bindArr(3, mesh.colors, 3);
    bindArr(4, mesh.materials, 1);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: mesh.indices.length };
  }

  buildWaterGeometry(waterData) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, waterData.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const ub = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ub);
    gl.bufferData(gl.ARRAY_BUFFER, waterData.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, waterData.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: waterData.indices.length };
  }

  buildCoreGeometry(core) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, core.positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, core.normals, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const metaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, metaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, core.meta, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, core.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, posBuf, nrmBuf, metaBuf, count: core.indices.length };
  }

  buildLanternInstancedVao(cap) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, cap * INSTANCE_FLOATS * 4, gl.DYNAMIC_DRAW);

    const stride = INSTANCE_FLOATS * 4;
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, stride, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }

    gl.bindVertexArray(null);
    return { vao, instBuf };
  }

  buildGlowInstancedVao(cap) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, cap * 8 * 4, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
    return { vao, instBuf };
  }

  setQuality(tier) {
    this.reflScale = tier.reflScale;
    this.bloomLevels = tier.bloomLevels;
    if (this.width > 0 && this.height > 0) {
      this.allocateTargets(this.width, this.height);
    }
  }

  resize(pixelW, pixelH) {
    const w = Math.max(64, Math.floor(pixelW));
    const h = Math.max(64, Math.floor(pixelH));
    if (w === this.width && h === this.height && this.sceneRT) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.allocateTargets(w, h);
  }

  allocateTargets(w, h) {
    const gl = this.gl;
    deleteRenderTarget(gl, this.sceneRT);
    deleteRenderTarget(gl, this.reflRT);
    for (const pair of this.bloomRTs) {
      deleteRenderTarget(gl, pair.a);
      deleteRenderTarget(gl, pair.b);
    }
    this.bloomRTs = [];

    // Fallback gracefully to RGBA8 if half-float framebuffer isn't complete
    this.sceneRT = createRenderTarget(gl, w, h, this.useHDR, true);
    if (!this.sceneRT && this.useHDR) {
      this.useHDR = false;
      this.sceneRT = createRenderTarget(gl, w, h, false, true);
    }

    const rw = Math.max(64, Math.floor(w * this.reflScale));
    const rh = Math.max(64, Math.floor(h * this.reflScale));
    this.reflRT = createRenderTarget(gl, rw, rh, this.useHDR, true);

    let bw = Math.max(32, Math.floor(w * 0.5));
    let bh = Math.max(32, Math.floor(h * 0.5));
    for (let i = 0; i < 3; i++) {
      const a = createRenderTarget(gl, bw, bh, this.useHDR, false);
      const b = createRenderTarget(gl, bw, bh, this.useHDR, false);
      if (a && b) {
        this.bloomRTs.push({ a, b });
      }
      bw = Math.max(16, Math.floor(bw * 0.5));
      bh = Math.max(16, Math.floor(bh * 0.5));
    }
  }

  uploadDynamicBuffers() {
    const gl = this.gl;
    const sim = this.sim;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.coreGeo.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.coreMesh.positions);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.coreGeo.nrmBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.coreMesh.normals);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.coreGeo.metaBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.coreMesh.meta);

    if (sim.instanceCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lanternGeo.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.instanceData.subarray(0, sim.instanceCount * INSTANCE_FLOATS));
    }
    if (sim.glowCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.glowGeo.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.glowData.subarray(0, sim.glowCount * 8));
    }

    mat4FromPositionYawPitchRoll(
      this.skiffModel,
      sim.skiffPos[0],
      sim.skiffPos[1],
      sim.skiffPos[2],
      sim.skiffYaw,
      sim.skiffPitch,
      sim.skiffRoll
    );
  }

  extractCameraBasis(view) {
    // Rows of view matrix are camera basis in world space
    this.camRight[0] = view[0];
    this.camRight[1] = view[4];
    this.camRight[2] = view[8];
    this.camUp[0] = view[1];
    this.camUp[1] = view[5];
    this.camUp[2] = view[9];
    vec3NormalizeOut(this.camRight, this.camRight[0], this.camRight[1], this.camRight[2]);
    vec3NormalizeOut(this.camUp, this.camUp[0], this.camUp[1], this.camUp[2]);
  }

  drawPass(view, proj, viewProj, invVP, camPos, passH, reflectPass, projScaleY) {
    const gl = this.gl;
    const sim = this.sim;
    const t = sim.simTime;

    this.extractCameraBasis(view);

    gl.clearColor(0.012, 0.032, 0.082, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky Dome (background depth)
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pSky);
    gl.uniformMatrix4fv(this.uSky.uInvViewProj, false, invVP);
    gl.uniform1f(this.uSky.uTime, t);
    gl.uniform1f(this.uSky.uClipY, reflectPass ? 1.0 : 0.0);
    gl.bindVertexArray(this.fsQuadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Canal Architecture & Skiff
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.pCanal);
    gl.uniformMatrix4fv(this.uCanal.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(this.uCanal.uModel, false, this.identity);
    gl.uniform3fv(this.uCanal.uCamPos, camPos);
    gl.uniform1f(this.uCanal.uTime, t);
    gl.uniform1f(this.uCanal.uClipY, reflectPass ? 1.0 : 0.0);
    gl.uniform1f(this.uCanal.uPatientWarmth, sim.patientWarmth);
    gl.uniform4fv(this.uCanal.uWhaleLights, sim.lightClusters);

    gl.bindVertexArray(this.canalGeo.vao);
    gl.drawElements(gl.TRIANGLES, this.canalGeo.count, gl.UNSIGNED_INT, 0);

    // Skiff & ferryman
    gl.uniformMatrix4fv(this.uCanal.uModel, false, this.skiffModel);
    gl.bindVertexArray(this.skiffGeo.vao);
    gl.drawElements(gl.TRIANGLES, this.skiffGeo.count, gl.UNSIGNED_INT, 0);

    // 3. Water Surface (only in main pass!)
    if (!reflectPass && this.reflRT) {
      gl.useProgram(this.pWater);
      gl.uniformMatrix4fv(this.uWater.uViewProj, false, viewProj);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.reflRT.tex);
      gl.uniform1i(this.uWater.uReflectTex, 0);
      gl.uniform3fv(this.uWater.uCamPos, camPos);
      gl.uniform1f(this.uWater.uTime, t);
      gl.uniform4fv(this.uWater.uRipples, sim.ripples);
      gl.uniform4fv(this.uWater.uWhaleLights, sim.lightClusters);
      gl.uniform3fv(this.uWater.uBowLantern, sim.bowLanternWorld);
      gl.uniform1f(this.uWater.uPatientWarmth, sim.patientWarmth);
      gl.bindVertexArray(this.waterGeo.vao);
      gl.drawElements(gl.TRIANGLES, this.waterGeo.count, gl.UNSIGNED_INT, 0);
    }

    // 4. Subtle Translucent Whale Inner Ghost Veil (separates near eye/pleats from far flank,
    //    carved clean by pointer sweep cavities!)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.pCore);
    gl.uniformMatrix4fv(this.uCore.uViewProj, false, viewProj);
    gl.uniform3fv(this.uCore.uCamPos, camPos);
    gl.uniform1f(this.uCore.uClipY, reflectPass ? 1.0 : 0.0);
    gl.uniform4fv(this.uCore.uCarveSpheres, sim.carveSpheres);
    gl.uniform1f(this.uCore.uPatientWarmth, sim.patientWarmth);
    gl.bindVertexArray(this.coreGeo.vao);
    gl.drawElements(gl.TRIANGLES, this.coreGeo.count, gl.UNSIGNED_INT, 0);

    // 5. Analytic 3D Paper Lanterns (opaque depthWrite with exact gl_FragDepth!)
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(this.pLantern);
    gl.uniformMatrix4fv(this.uLantern.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(this.uLantern.uView, false, view);
    gl.uniform3fv(this.uLantern.uCamPos, camPos);
    gl.uniform3fv(this.uLantern.uCamRight, this.camRight);
    gl.uniform3fv(this.uLantern.uCamUp, this.camUp);
    gl.uniform1f(this.uLantern.uViewportH, passH);
    gl.uniform1f(this.uLantern.uProjScaleY, projScaleY);
    gl.uniform1f(this.uLantern.uTime, t);
    gl.uniform1f(this.uLantern.uReflectPass, reflectPass ? 1.0 : 0.0);

    gl.bindVertexArray(this.lanternGeo.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.instanceCount);

    // 6. Soft Additive Atmospheric Lantern Glow Halos
    if (sim.glowCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(this.pGlow);
      gl.uniformMatrix4fv(this.uGlow.uViewProj, false, viewProj);
      gl.uniform3fv(this.uGlow.uCamRight, this.camRight);
      gl.uniform3fv(this.uGlow.uCamUp, this.camUp);
      gl.uniform1f(this.uGlow.uReflectPass, reflectPass ? 1.0 : 0.0);

      gl.bindVertexArray(this.glowGeo.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.glowCount);
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  render(camera) {
    const gl = this.gl;
    if (!this.sceneRT || !this.reflRT) return;

    this.uploadDynamicBuffers();

    const { eye, target, view, proj, viewProj } = camera;
    const projScaleY = proj[5];
    mat4Invert(this.invViewProj, viewProj);

    // --- PASS 1: Planar Water Reflection ---
    this.reflEye[0] = eye[0];
    this.reflEye[1] = -eye[1];
    this.reflEye[2] = eye[2];
    this.reflTarget[0] = target[0];
    this.reflTarget[1] = -target[1];
    this.reflTarget[2] = target[2];
    mat4LookAt(this.reflView, this.reflEye, this.reflTarget, [0, 1, 0]);
    mat4Multiply(this.reflViewProj, proj, this.reflView);
    mat4Invert(this.invReflViewProj, this.reflViewProj);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflRT.fbo);
    gl.viewport(0, 0, this.reflRT.width, this.reflRT.height);
    this.drawPass(
      this.reflView,
      proj,
      this.reflViewProj,
      this.invReflViewProj,
      this.reflEye,
      this.reflRT.height,
      true,
      projScaleY
    );

    // --- PASS 2: Main Scene HDR Target ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneRT.fbo);
    gl.viewport(0, 0, this.sceneRT.width, this.sceneRT.height);
    this.drawPass(
      view,
      proj,
      viewProj,
      this.invViewProj,
      eye,
      this.sceneRT.height,
      false,
      projScaleY
    );

    // --- PASS 3: Multi-level Separable Bloom Pyramid ---
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.fsQuadVao);

    const activeLevels = Math.min(this.bloomLevels, this.bloomRTs.length);
    for (let i = 0; i < activeLevels; i++) {
      const pair = this.bloomRTs[i];
      const srcTex = i === 0 ? this.sceneRT.tex : this.bloomRTs[i - 1].a.tex;

      gl.bindFramebuffer(gl.FRAMEBUFFER, pair.a.fbo);
      gl.viewport(0, 0, pair.a.width, pair.a.height);
      if (i === 0) {
        gl.useProgram(this.pBright);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(this.uBright.uTex, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        gl.useProgram(this.pBlur);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(this.uBlur.uTex, 0);
        gl.uniform2f(this.uBlur.uDir, 1.0 / pair.a.width, 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // Horizontal + vertical Gaussian pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, pair.b.fbo);
      gl.viewport(0, 0, pair.b.width, pair.b.height);
      gl.useProgram(this.pBlur);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pair.a.tex);
      gl.uniform1i(this.uBlur.uTex, 0);
      gl.uniform2f(this.uBlur.uDir, 1.0 / pair.b.width, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, pair.a.fbo);
      gl.viewport(0, 0, pair.a.width, pair.a.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pair.b.tex);
      gl.uniform1i(this.uBlur.uTex, 0);
      gl.uniform2f(this.uBlur.uDir, 0.0, 1.0 / pair.a.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // --- PASS 4: Final ACES Filmic Composite to Screen ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.pComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
    gl.uniform1i(this.uComp.uSceneTex, 0);

    const hasBloom = activeLevels > 0 ? 1.0 : 0.0;
    const b1Tex = activeLevels > 0 ? this.bloomRTs[0].a.tex : this.sceneRT.tex;
    const b2Tex = activeLevels > 1 ? this.bloomRTs[1].a.tex : b1Tex;
    const b3Tex = activeLevels > 2 ? this.bloomRTs[2].a.tex : b2Tex;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, b1Tex);
    gl.uniform1i(this.uComp.uBloom1, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, b2Tex);
    gl.uniform1i(this.uComp.uBloom2, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, b3Tex);
    gl.uniform1i(this.uComp.uBloom3, 3);

    gl.uniform1f(this.uComp.uTime, this.sim.simTime);
    gl.uniform1f(this.uComp.uHasBloom, hasBloom);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
