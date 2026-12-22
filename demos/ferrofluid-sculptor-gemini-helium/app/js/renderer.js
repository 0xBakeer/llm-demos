import {
  FULLSCREEN_VERT,
  RAYMARCH_FRAG,
  FLUX_VERT,
  FLUX_FRAG,
  BRIGHT_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG
} from './shaders.js';
import { MAX_ORBS, MAX_BRIDGES, MAX_DROPS, MAX_RIPPLES } from './physics.js';

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`[${label}] ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}:VS`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}:FS`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown program link error';
    gl.deleteProgram(prog);
    throw new Error(`[${label}] Link failed: ${info}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const map = {};
  for (const name of names) {
    map[name] = gl.getUniformLocation(prog, name);
  }
  return map;
}

export class FerrofluidRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;

    // Detect HDR Half-Float render target support (core linear filtering in WebGL2)
    const hasCBFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
    const hasCBHalf = Boolean(gl.getExtension('EXT_color_buffer_half_float'));
    this.useHDR = hasCBFloat || hasCBHalf;
    this.internalFormat = this.useHDR ? gl.RGBA16F : gl.RGBA8;
    this.texType = this.useHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    // Compile shader programs
    this.progRay = createProgram(gl, FULLSCREEN_VERT, RAYMARCH_FRAG, 'Raymarch');
    this.progFlux = createProgram(gl, FLUX_VERT, FLUX_FRAG, 'FluxRibbons');
    this.progBright = createProgram(gl, FULLSCREEN_VERT, BRIGHT_FRAG, 'BrightPass');
    this.progBlur = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, 'BlurPass');
    this.progComp = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, 'Composite');

    this.uRay = getUniforms(gl, this.progRay, [
      'uResolution', 'uTime', 'uPhase', 'uCamPos', 'uCamBasis', 'uTanHalfFov', 'uViewProj',
      'uModeWeights', 'uZeroG', 'uMaterial', 'uStrength', 'uSharpness', 'uPulseSpeed',
      'uSurge', 'uBoundTop', 'uProbe', 'uProbePress',
      'uOrbCount', 'uOrbPos[0]', 'uOrbPol[0]',
      'uBridgeCount', 'uBridges[0]',
      'uDropCount', 'uDrops[0]',
      'uRipples[0]'
    ]);

    this.uFlux = getUniforms(gl, this.progFlux, [
      'uViewProj', 'uCamPos', 'uLineWidth', 'uTime', 'uSurge', 'uFluxAlpha'
    ]);

    this.uBright = getUniforms(gl, this.progBright, ['uTex', 'uThreshold']);
    this.uBlur = getUniforms(gl, this.progBlur, ['uTex', 'uDir']);
    this.uComp = getUniforms(gl, this.progComp, ['uScene', 'uBloom', 'uBloomStrength', 'uTime']);

    // Empty VAO for fullscreen triangle passes
    this.emptyVao = gl.createVertexArray();

    // Dynamic VAO/VBO/EBO for 3D volumetric magnetic flux ribbons
    this.fluxVao = gl.createVertexArray();
    this.fluxVbo = gl.createBuffer();
    this.fluxEbo = gl.createBuffer();
    gl.bindVertexArray(this.fluxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fluxVbo);
    const strideBytes = 10 * 4;
    // location 0: pos (vec3)
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, strideBytes, 0);
    // location 1: tangent (vec3)
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, strideBytes, 12);
    // location 2: side (float)
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, strideBytes, 24);
    // location 3: progress (float)
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, strideBytes, 28);
    // location 4: kind (float)
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, strideBytes, 32);
    // location 5: seed (float)
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, strideBytes, 36);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.fluxEbo);
    gl.bindVertexArray(null);

    // Framebuffers
    this.width = 0;
    this.height = 0;
    this.bloomW = 0;
    this.bloomH = 0;
    this.sceneFbo = null;
    this.sceneTex = null;
    this.sceneDepth = null;
    this.brightFbo = null;
    this.brightTex = null;
    this.blurFboA = null;
    this.blurTexA = null;
    this.blurFboB = null;
    this.blurTexB = null;

    // Gentle adaptive scale (no visible telemetry; keeps raymarch smooth at 60 FPS across displays)
    this.renderScale = 1.0;
    this.resize(window.innerWidth, window.innerHeight);
  }

  _makeColorTex(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.internalFormat, w, h, 0, gl.RGBA, this.texType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  _disposeTargets() {
    const gl = this.gl;
    for (const tex of [this.sceneTex, this.brightTex, this.blurTexA, this.blurTexB]) {
      if (tex) gl.deleteTexture(tex);
    }
    if (this.sceneDepth) gl.deleteRenderbuffer(this.sceneDepth);
    for (const fbo of [this.sceneFbo, this.brightFbo, this.blurFboA, this.blurFboB]) {
      if (fbo) gl.deleteFramebuffer(fbo);
    }
    this.sceneTex = this.brightTex = this.blurTexA = this.blurTexB = null;
    this.sceneDepth = null;
    this.sceneFbo = this.brightFbo = this.blurFboA = this.blurFboB = null;
  }

  _createColorFbo(w, h, withDepth) {
    const gl = this.gl;
    const fbo = gl.createFramebuffer();
    const tex = this._makeColorTex(w, h);
    let depth = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (withDepth) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
    }
    return { fbo, tex, depth };
  }

  resize(cssWidth, cssHeight) {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * this.renderScale;
    const w = Math.max(2, Math.floor(cssWidth * dpr));
    const h = Math.max(2, Math.floor(cssHeight * dpr));
    if (w === this.width && h === this.height && this.sceneFbo) return;

    this.width = w;
    this.height = h;
    this.bloomW = Math.max(2, w >> 1);
    this.bloomH = Math.max(2, h >> 1);
    this.canvas.width = w;
    this.canvas.height = h;

    this._disposeTargets();

    // If HDR half-float unexpectedly fails completeness on an unusual driver, fall back to RGBA8
    try {
      const s = this._createColorFbo(w, h, true);
      this.sceneFbo = s.fbo; this.sceneTex = s.tex; this.sceneDepth = s.depth;
    } catch (err) {
      if (this.useHDR) {
        this.useHDR = false;
        this.internalFormat = gl.RGBA8;
        this.texType = gl.UNSIGNED_BYTE;
        const s = this._createColorFbo(w, h, true);
        this.sceneFbo = s.fbo; this.sceneTex = s.tex; this.sceneDepth = s.depth;
      } else {
        throw err;
      }
    }

    const br = this._createColorFbo(this.bloomW, this.bloomH, false);
    this.brightFbo = br.fbo; this.brightTex = br.tex;
    const bA = this._createColorFbo(this.bloomW, this.bloomH, false);
    this.blurFboA = bA.fbo; this.blurTexA = bA.tex;
    const bB = this._createColorFbo(this.bloomW, this.bloomH, false);
    this.blurFboB = bB.fbo; this.blurTexB = bB.tex;
  }

  render(sim) {
    const gl = this.gl;
    const w = this.width;
    const h = this.height;
    sim.aspect = w / Math.max(h, 1);

    // ---- Pass 1: Unified Ferrofluid Studio Raymarch (writes color + hardware gl_FragDepth) ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);

    gl.useProgram(this.progRay);
    const u = this.uRay;
    gl.uniform2f(u.uResolution, w, h);
    gl.uniform1f(u.uTime, sim.time);
    gl.uniform1f(u.uPhase, sim.phase);
    gl.uniform3fv(u.uCamPos, sim.camPos);
    gl.uniformMatrix3fv(u.uCamBasis, false, sim.camBasis);
    gl.uniform1f(u.uTanHalfFov, sim.tanHalfFov);
    gl.uniformMatrix4fv(u.uViewProj, false, sim.viewProj);

    gl.uniform3fv(u.uModeWeights, sim.modeWeights);
    gl.uniform1f(u.uZeroG, sim.zeroG);
    gl.uniform1i(u.uMaterial, sim.material);
    const effStrength = sim.strength * (1.0 + sim.surgeEnergy * 0.62);
    gl.uniform1f(u.uStrength, effStrength);
    gl.uniform1f(u.uSharpness, sim.sharpness);
    gl.uniform1f(u.uPulseSpeed, sim.pulseSpeed);
    gl.uniform1f(u.uSurge, sim.surgeEnergy);
    gl.uniform1f(u.uBoundTop, sim.boundTop);

    gl.uniform4f(u.uProbe, sim.probePos[0], sim.probePos[1], sim.probePos[2], sim.probeActive);
    gl.uniform1f(u.uProbePress, sim.probePress);

    gl.uniform1i(u.uOrbCount, Math.min(sim.orbs.length, MAX_ORBS));
    gl.uniform4fv(u['uOrbPos[0]'], sim.orbPosUniform);
    gl.uniform4fv(u['uOrbPol[0]'], sim.orbPolUniform);

    gl.uniform1i(u.uBridgeCount, Math.min(sim.bridgeCount, MAX_BRIDGES));
    gl.uniform4fv(u['uBridges[0]'], sim.bridgeUniform);

    gl.uniform1i(u.uDropCount, Math.min(sim.drops.length, MAX_DROPS));
    gl.uniform4fv(u['uDrops[0]'], sim.dropUniform);

    gl.uniform4fv(u['uRipples[0]'], sim.ripples);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- Pass 2: 3D Volumetric Dipole Flux Lines & Probe Rings (depth-tested against Pass 1!) ----
    if (sim.fluxIndexCount > 0) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      gl.useProgram(this.progFlux);
      gl.uniformMatrix4fv(this.uFlux.uViewProj, false, sim.viewProj);
      gl.uniform3fv(this.uFlux.uCamPos, sim.camPos);
      gl.uniform1f(this.uFlux.uLineWidth, 0.0072);
      gl.uniform1f(this.uFlux.uTime, sim.time);
      gl.uniform1f(this.uFlux.uSurge, sim.surgeEnergy);
      gl.uniform1f(this.uFlux.uFluxAlpha, sim.fluxAlpha);

      gl.bindVertexArray(this.fluxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fluxVbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        sim.fluxVerts.subarray(0, sim.fluxVertexCount * sim.fluxStride),
        gl.DYNAMIC_DRAW
      );
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.fluxEbo);
      gl.bufferData(
        gl.ELEMENT_ARRAY_BUFFER,
        sim.fluxIndices.subarray(0, sim.fluxIndexCount),
        gl.DYNAMIC_DRAW
      );
      gl.drawElements(gl.TRIANGLES, sim.fluxIndexCount, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);
    }

    // ---- Pass 3: Half-Res HDR Bright-Pass ----
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.brightFbo);
    gl.viewport(0, 0, this.bloomW, this.bloomH);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(this.uBright.uTex, 0);
    gl.uniform1f(this.uBright.uThreshold, this.useHDR ? 0.92 : 0.72);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- Pass 4: Dual-Iteration Separable Gaussian Blur ----
    gl.useProgram(this.progBlur);
    gl.uniform1i(this.uBlur.uTex, 0);
    const tx = 1.0 / this.bloomW;
    const ty = 1.0 / this.bloomH;

    // Iteration 1 (tight glow)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboA);
    gl.bindTexture(gl.TEXTURE_2D, this.brightTex);
    gl.uniform2f(this.uBlur.uDir, tx, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboB);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTexA);
    gl.uniform2f(this.uBlur.uDir, 0, ty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Iteration 2 (wide cinematic optical bloom)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboA);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTexB);
    gl.uniform2f(this.uBlur.uDir, tx * 2.15, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboB);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTexA);
    gl.uniform2f(this.uBlur.uDir, 0, ty * 2.15);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- Pass 5: ACES Filmic Composite to Screen ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.progComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(this.uComp.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTexB);
    gl.uniform1i(this.uComp.uBloom, 1);
    gl.uniform1f(this.uComp.uBloomStrength, this.useHDR ? 0.24 + sim.surgeEnergy * 0.18 : 0.22);
    gl.uniform1f(this.uComp.uTime, sim.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this._disposeTargets();
    const gl = this.gl;
    for (const p of [this.progRay, this.progFlux, this.progBright, this.progBlur, this.progComp]) {
      if (p) gl.deleteProgram(p);
    }
    if (this.fluxVbo) gl.deleteBuffer(this.fluxVbo);
    if (this.fluxEbo) gl.deleteBuffer(this.fluxEbo);
    if (this.fluxVao) gl.deleteVertexArray(this.fluxVao);
    if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
  }
}
