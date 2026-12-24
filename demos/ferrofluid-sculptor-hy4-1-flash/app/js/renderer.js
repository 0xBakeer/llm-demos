// WebGL2 renderer: HDR SDF raymarch -> dipole flux ribbons -> bloom -> FXAA/ACES composite.

import {
  FULLSCREEN_VERT, RAYMARCH_FRAG, FLUX_VERT, FLUX_FRAG,
  TEMPORAL_FRAG, BRIGHT_FRAG, BLUR_FRAG, COMPOSITE_FRAG,
} from './shaders.js';

function compile(gl, type, source, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed (${label}):\n${log}`);
  }
  return sh;
}

function link(gl, vertSrc, fragSrc, label) {
  const vs = compile(gl, gl.VERTEX_SHADER, vertSrc, label + '.vert');
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragSrc, label + '.frag');
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`Program link failed (${label}):\n${log}`);
  }
  return p;
}

function uniforms(gl, prog, names) {
  const u = {};
  for (const n of names) u[n] = gl.getUniformLocation(prog, n);
  return u;
}

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mul4(a, b) {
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

function viewMatrix(cam) {
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const [fx, fy, fz] = cam.forward;
  const [px, py, pz] = cam.pos;
  return new Float32Array([
    rx, ux, -fx, 0,
    ry, uy, -fy, 0,
    rz, uz, -fz, 0,
    -(rx * px + ry * py + rz * pz),
    -(ux * px + uy * py + uz * pz),
     (fx * px + fy * py + fz * pz),
    1,
  ]);
}

function buildFluxGeometry() {
  const lines = [];
  const shells = [1.25, 1.85, 2.55, 3.30];
  for (let s = 0; s < shells.length; s++) {
    for (let p = 0; p < 10; p++) {
      lines.push({
        cx: 0, cy: 0.16, cz: 0, L: shells[s],
        phi: p * Math.PI / 10 + (s % 2) * 0.157,
        inten: 0.52 + 0.08 * s,
      });
    }
  }
  // Probe-centred dipole micro-lines (negative L encodes probe target)
  for (let s = 0; s < 2; s++) {
    for (let p = 0; p < 8; p++) {
      lines.push({
        cx: 0, cy: 0, cz: 0, L: -(1.55 + s * 1.25),
        phi: p * Math.PI / 8 + s * 0.196,
        inten: 0.78,
      });
    }
  }

  const segments = 46;
  const floatsPerVert = 8; // aLine(4), aInfo(4)
  const vertsPerLine = (segments + 1) * 2;
  const data = new Float32Array(lines.length * vertsPerLine * floatsPerVert);
  const indices = new Uint16Array(lines.length * segments * 6);
  let vo = 0, io = 0;

  for (const ln of lines) {
    const baseVertex = vo / floatsPerVert;
    for (let j = 0; j <= segments; j++) {
      const s = j / segments;
      for (let side = -1; side <= 1; side += 2) {
        data[vo++] = ln.cx; data[vo++] = ln.cy; data[vo++] = ln.cz; data[vo++] = ln.L;
        data[vo++] = ln.phi; data[vo++] = s; data[vo++] = side; data[vo++] = ln.inten;
      }
    }
    for (let j = 0; j < segments; j++) {
      const v = baseVertex + j * 2;
      indices[io++] = v; indices[io++] = v + 1; indices[io++] = v + 2;
      indices[io++] = v + 1; indices[io++] = v + 3; indices[io++] = v + 2;
    }
  }
  return { data, indices };
}

export class Renderer {
  constructor(canvas, sim) {
    this.canvas = canvas;
    this.sim = sim;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;

    this.floatHDR = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');

    this.progRay = link(gl, FULLSCREEN_VERT, RAYMARCH_FRAG, 'raymarch');
    this.progFlux = link(gl, FLUX_VERT, FLUX_FRAG, 'flux');
    this.progTemporal = link(gl, FULLSCREEN_VERT, TEMPORAL_FRAG, 'temporal');
    this.progBright = link(gl, FULLSCREEN_VERT, BRIGHT_FRAG, 'bright');
    this.progBlur = link(gl, FULLSCREEN_VERT, BLUR_FRAG, 'blur');
    this.progComposite = link(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, 'composite');

    this.uRay = uniforms(gl, this.progRay, [
      'uResolution', 'uJitter', 'uTime', 'uCamPos', 'uCamBasis', 'uTanHalfFov', 'uViewProj',
      'uMode', 'uPrevMode', 'uModeMix', 'uMaterial', 'uPrevMaterial', 'uMatMix',
      'uField', 'uSharp', 'uSpeed', 'uSurgeAmp', 'uSurgeRadius',
      'uOrbs[0]', 'uOrbCount', 'uProbe', 'uFlux',
    ]);
    this.uFlux = uniforms(gl, this.progFlux, [
      'uViewProj', 'uTime', 'uSpeed', 'uField', 'uResolution', 'uProbe', 'uFlux', 'uMode',
    ]);
    this.uTemporal = uniforms(gl, this.progTemporal, ['uCur', 'uHist', 'uTexel', 'uWeight']);
    this.uBright = uniforms(gl, this.progBright, ['uTex']);
    this.uBlur = uniforms(gl, this.progBlur, ['uTex', 'uDir']);
    this.uComposite = uniforms(gl, this.progComposite, ['uScene', 'uBloom', 'uTexel']);

    this.emptyVAO = gl.createVertexArray();

    const flux = buildFluxGeometry();
    this.fluxCount = flux.indices.length;
    this.fluxVAO = gl.createVertexArray();
    gl.bindVertexArray(this.fluxVAO);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, flux.data, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, flux.indices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);

    this.orbData = new Float32Array(32);
    this.probeData = new Float32Array(4);
    this.basisData = new Float32Array(9);
    this.jitterCycle = 0;
    this.jitter = [
      [ 0.25,  0.25], [-0.25, -0.25], [ 0.38, -0.14], [-0.38,  0.14],
      [-0.14,  0.38], [ 0.14, -0.38], [ 0.32,  0.32], [-0.32, -0.32],
    ];
    this.histValid = false;

    this.scale = 1.0;
    this.frameEMA = 16.7;
    this.slowFrames = 0;
    this.fastFrames = 0;
    this.lastAdjust = performance.now();
    this.width = 0;
    this.height = 0;
    this.resize();
  }

  makeTarget(w, h, depth) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const internal = this.floatHDR ? gl.RGBA16F : gl.RGBA8;
    const type = this.floatHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let dtex = null;
    if (depth) {
      dtex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, dtex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0,
                    gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dtex, 0);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) throw new Error('Incomplete framebuffer');
    return { fbo, tex, dtex, w, h };
  }

  destroyTarget(t) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
    if (t.dtex) this.gl.deleteTexture(t.dtex);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let cssW = Math.max(1, window.innerWidth);
    let cssH = Math.max(1, window.innerHeight);
    // Cap the overall device-pixel budget while preserving widescreen detail
    const budget = 2.35e6;
    const pixelScale = Math.min(1, Math.sqrt(budget / (cssW * cssH * dpr * dpr)));
    const w = Math.max(2, Math.round(cssW * dpr * pixelScale * this.scale));
    const h = Math.max(2, Math.round(cssH * dpr * pixelScale * this.scale));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.destroyTarget(this.scene);
    this.destroyTarget(this.histA);
    this.destroyTarget(this.histB);
    this.destroyTarget(this.bloomA);
    this.destroyTarget(this.bloomB);
    this.scene = this.makeTarget(w, h, true);
    this.histA = this.makeTarget(w, h, false);
    this.histB = this.makeTarget(w, h, false);
    this.histValid = false;
    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));
    this.bloomA = this.makeTarget(bw, bh, false);
    this.bloomB = this.makeTarget(bw, bh, false);
  }

  adaptQuality(dt) {
    if (dt > 120) return; // tab-switch hitch
    this.frameEMA += (dt - this.frameEMA) * 0.06;
    const now = performance.now();
    if (now - this.lastAdjust < 2200) return;
    if (this.frameEMA > 27) {
      this.slowFrames++;
      this.fastFrames = 0;
    } else if (this.frameEMA < 15.5) {
      this.fastFrames++;
      this.slowFrames = 0;
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
      this.fastFrames = Math.max(0, this.fastFrames - 1);
    }
    if (this.slowFrames >= 3 && this.scale > 0.64) {
      this.scale = Math.max(0.64, this.scale - 0.08);
      this.slowFrames = 0;
      this.lastAdjust = now;
      this.resize();
    } else if (this.fastFrames >= 5 && this.scale < 1.0) {
      this.scale = Math.min(1.0, this.scale + 0.05);
      this.fastFrames = 0;
      this.lastAdjust = now;
      this.resize();
    }
  }

  render(dt) {
    const gl = this.gl;
    const sim = this.sim;
    this.adaptQuality(dt);

    const w = this.width, h = this.height;
    const cam = sim.camera;
    const aspect = w / h;
    const fovy = 46 * Math.PI / 180;
    const tanHalf = Math.tan(fovy * 0.5);
    const proj = perspective(fovy, aspect, 0.1, 60);
    const view = viewMatrix(cam);
    const viewProj = mul4(proj, view);
    const b = cam.right.concat(cam.up, cam.forward);
    this.basisData.set(b);

    for (let i = 0; i < sim.orbs.length; i++) {
      const o = sim.orbs[i];
      this.orbData[i * 4] = o.x;
      this.orbData[i * 4 + 1] = o.y;
      this.orbData[i * 4 + 2] = o.z;
      this.orbData[i * 4 + 3] = o.polarity;
    }
    const p = sim.probe;
    this.probeData[0] = p.x;
    this.probeData[1] = p.y;
    this.probeData[2] = p.z;
    this.probeData[3] = p.active;

    // --- Pass 1: HDR raymarched sculpture ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0.004, 0.006, 0.010, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.progRay);
    const u = this.uRay;
    const jit = this.jitter[this.jitterCycle++ % this.jitter.length];
    gl.uniform2f(u.uResolution, w, h);
    gl.uniform2f(u.uJitter, jit[0], jit[1]);
    gl.uniform1f(u.uTime, sim.time);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniformMatrix3fv(u.uCamBasis, false, this.basisData);
    gl.uniform1f(u.uTanHalfFov, tanHalf);
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform1i(u.uMode, sim.mode);
    gl.uniform1i(u.uPrevMode, sim.prevMode);
    gl.uniform1f(u.uModeMix, sim.modeMix);
    gl.uniform1i(u.uMaterial, sim.material);
    gl.uniform1i(u.uPrevMaterial, sim.prevMaterial);
    gl.uniform1f(u.uMatMix, sim.matMix);
    gl.uniform1f(u.uField, sim.field);
    gl.uniform1f(u.uSharp, sim.sharp);
    gl.uniform1f(u.uSpeed, sim.speed);
    gl.uniform1f(u.uSurgeAmp, sim.surgeAmp);
    gl.uniform1f(u.uSurgeRadius, sim.surgeRadius);
    gl.uniform4fv(u['uOrbs[0]'], this.orbData);
    gl.uniform1i(u.uOrbCount, sim.orbs.length);
    gl.uniform4fv(u.uProbe, this.probeData);
    gl.uniform1f(u.uFlux, sim.flux);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- Pass 2: additive 3D magnetic dipole flux ribbons ---
    if (sim.flux > 0.002) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.useProgram(this.progFlux);
      const uf = this.uFlux;
      gl.uniformMatrix4fv(uf.uViewProj, false, viewProj);
      gl.uniform1f(uf.uTime, sim.time);
      gl.uniform1f(uf.uSpeed, sim.speed);
      gl.uniform1f(uf.uField, sim.field);
      gl.uniform2f(uf.uResolution, w, h);
      gl.uniform4fv(uf.uProbe, this.probeData);
      gl.uniform1f(uf.uFlux, sim.flux);
      gl.uniform1i(uf.uMode, sim.mode);
      gl.bindVertexArray(this.fluxVAO);
      gl.drawElements(gl.TRIANGLES, this.fluxCount, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // --- Pass 3: temporally resolved AA (jitter + neighbourhood-clamped history) ---
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVAO);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histB.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.progTemporal);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.tex);
    gl.uniform1i(this.uTemporal.uCur, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.histA.tex);
    gl.uniform1i(this.uTemporal.uHist, 1);
    gl.uniform2f(this.uTemporal.uTexel, 1 / w, 1 / h);
    gl.uniform1f(this.uTemporal.uWeight, this.histValid ? 0.78 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const resolved = this.histB;
    this.histB = this.histA;
    this.histA = resolved;
    this.histValid = true;

    // --- Pass 4-6: bloom bright + separable blur ---
    const bw = this.bloomA.w, bh = this.bloomA.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.histA.tex);
    gl.uniform1i(this.uBright.uTex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.progBlur);
    gl.uniform1i(this.uBlur.uTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform2f(this.uBlur.uDir, 1.15 / bw, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
    gl.uniform2f(this.uBlur.uDir, 0, 1.15 / bh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- Pass 7: final composite (ACES, FXAA-lite, vignette, dither) ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.progComposite);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.histA.tex);
    gl.uniform1i(this.uComposite.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(this.uComposite.uBloom, 1);
    gl.uniform2f(this.uComposite.uTexel, 1 / w, 1 / h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
