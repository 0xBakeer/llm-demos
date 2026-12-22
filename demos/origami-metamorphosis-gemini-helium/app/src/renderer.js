// Dedicated WebGL2 renderer with 2048x2048 PCF shadows, two-sided paper shader, and atmospheric gallery passes
import {
  THEMES,
  SHADOW_VERT, SHADOW_FRAG,
  GALLERY_VERT, GALLERY_FRAG,
  PAPER_VERT, PAPER_FRAG,
  CREASE_VERT, CREASE_FRAG,
  BEAM_VERT, BEAM_FRAG,
  MOTE_VERT, MOTE_FRAG,
} from './shaders.js';
import {
  mat4LookAt, mat4Ortho, mat4Multiply, mat4Perspective, mat4Invert, normalize3, lerp,
} from './math.js';
import {
  PAPER_STRIDE, CREASE_STRIDE,
  buildGalleryGeometry, buildSunbeams, DustMotes,
} from './origami-geometry.js';

function compileShader(gl, type, source, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed [${label}]: ${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link failed [${label}]: ${log}`);
  }
  return prog;
}

function collectUniforms(gl, prog, names) {
  const u = {};
  for (const n of names) {
    u[n] = gl.getUniformLocation(prog, n);
  }
  return u;
}

function cloneTheme(t) {
  const out = {};
  for (const k of Object.keys(t)) {
    out[k] = Array.isArray(t[k]) ? t[k].slice() : t[k];
  }
  return out;
}

function lerpTheme(cur, target, alpha) {
  for (const k of Object.keys(target)) {
    if (k === 'id') continue;
    const tv = target[k];
    if (Array.isArray(tv)) {
      const cv = cur[k];
      for (let i = 0; i < tv.length; i++) cv[i] = lerp(cv[i], tv[i], alpha);
    } else {
      cur[k] = lerp(cur[k], tv, alpha);
    }
  }
}

export class OrigamiRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;
    this.shadowSize = 2048;

    this.curTheme = cloneTheme(THEMES.kintsugi);
    this.targetTheme = THEMES.kintsugi;
    this.blueprintAlpha = 0.0;

    // Matrices
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);
    this.lightView = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightViewProj = new Float32Array(16);

    this.initPrograms();
    this.initShadowMap();
    this.initBuffers();
    this.resize();
  }

  initPrograms() {
    const gl = this.gl;
    this.shadowProg = createProgram(gl, SHADOW_VERT, SHADOW_FRAG, 'shadow');
    this.shadowU = collectUniforms(gl, this.shadowProg, ['uLightViewProj']);

    this.galleryProg = createProgram(gl, GALLERY_VERT, GALLERY_FRAG, 'gallery');
    this.galleryU = collectUniforms(gl, this.galleryProg, [
      'uViewProj', 'uLightViewProj', 'uShadowMap', 'uShadowTexel',
      'uCamPos', 'uSunDir', 'uSunColor', 'uSunIntensity',
      'uBgTop', 'uBgBottom', 'uFloorColor', 'uFloorVein',
      'uFogColor', 'uFogDensity', 'uShadowTint', 'uShadowStrength',
      'uBounceGlow', 'uIsDark', 'uExposure', 'uSculptureCenter', 'uBounceRadius', 'uTime',
    ]);

    this.paperProg = createProgram(gl, PAPER_VERT, PAPER_FRAG, 'paper');
    this.paperU = collectUniforms(gl, this.paperProg, [
      'uViewProj', 'uLightViewProj', 'uShadowMap', 'uShadowTexel',
      'uCamPos', 'uSunDir', 'uSunColor', 'uSunIntensity',
      'uSkyColor', 'uGroundBounce', 'uAmbientStrength',
      'uFogColor', 'uFogDensity', 'uPaperFront', 'uPaperFrontRough',
      'uPaperBackA', 'uPaperBackB', 'uBackMetal', 'uBackRough',
      'uCreaseGold', 'uCreaseGoldMix', 'uPulseColor', 'uTranslucency',
      'uEdgeTint', 'uIsDark', 'uExposure',
      'uPulseOrigin', 'uPulseRadius', 'uPulseStrength',
      'uPointerPos', 'uPointerStrength',
    ]);

    this.creaseProg = createProgram(gl, CREASE_VERT, CREASE_FRAG, 'crease');
    this.creaseU = collectUniforms(gl, this.creaseProg, [
      'uViewProj', 'uMountainColor', 'uValleyColor', 'uBorderColor', 'uAlpha',
    ]);

    this.beamProg = createProgram(gl, BEAM_VERT, BEAM_FRAG, 'beam');
    this.beamU = collectUniforms(gl, this.beamProg, ['uViewProj', 'uColor', 'uOpacity', 'uTime']);

    this.moteProg = createProgram(gl, MOTE_VERT, MOTE_FRAG, 'mote');
    this.moteU = collectUniforms(gl, this.moteProg, ['uViewProj', 'uPixelRatio', 'uTime', 'uColor', 'uOpacity']);
  }

  initShadowMap() {
    const gl = this.gl;
    const sz = this.shadowSize;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sz, sz, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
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

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Shadow framebuffer incomplete: 0x${status.toString(16)}`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  initBuffers() {
    const gl = this.gl;

    // 1. Static Gallery VAO
    const galleryData = buildGalleryGeometry();
    this.galleryVertCount = galleryData.length / 9;
    this.galleryVao = gl.createVertexArray();
    gl.bindVertexArray(this.galleryVao);
    this.galleryVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.galleryVbo);
    gl.bufferData(gl.ARRAY_BUFFER, galleryData, gl.STATIC_DRAW);
    const gStride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, gStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, gStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, gStride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, gStride, 32);

    // 2. Dynamic Origami Paper VAO (shared for both shadow pass loc=0 and lit pass)
    this.paperMaxBytes = 10000 * PAPER_STRIDE * 4;
    this.paperVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.paperMaxBytes, gl.DYNAMIC_DRAW);

    this.paperVao = gl.createVertexArray();
    gl.bindVertexArray(this.paperVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.paperVbo);
    const pStride = PAPER_STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, pStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, pStride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, pStride, 32);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 3, gl.FLOAT, false, pStride, 44);

    // 3. Dynamic Crease Blueprint VAO
    this.creaseMaxBytes = 12000 * CREASE_STRIDE * 4;
    this.creaseVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.creaseVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.creaseMaxBytes, gl.DYNAMIC_DRAW);

    this.creaseVao = gl.createVertexArray();
    gl.bindVertexArray(this.creaseVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.creaseVbo);
    const cStride = CREASE_STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, cStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, cStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, cStride, 16);

    // 4. Sunbeams VAO
    const beamData = buildSunbeams();
    this.beamVertCount = beamData.length / 5;
    this.beamVao = gl.createVertexArray();
    gl.bindVertexArray(this.beamVao);
    this.beamVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.beamVbo);
    gl.bufferData(gl.ARRAY_BUFFER, beamData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

    // 5. Drifting Dust Motes VAO
    this.motes = new DustMotes(240);
    this.moteVao = gl.createVertexArray();
    gl.bindVertexArray(this.moteVao);
    this.moteVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.moteVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.motes.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);

    gl.bindVertexArray(null);
  }

  setTheme(themeId) {
    if (THEMES[themeId]) {
      this.targetTheme = THEMES[themeId];
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dpr = dpr;
    this.width = w;
    this.height = h;
  }

  updateCamera(eye, target) {
    const aspect = Math.max(0.1, this.width / Math.max(1, this.height));
    mat4Perspective(this.proj, (42 * Math.PI) / 180, aspect, 0.25, 95.0);
    mat4LookAt(this.view, eye, target, [0, 1, 0]);
    mat4Multiply(this.viewProj, this.proj, this.view);
    mat4Invert(this.invViewProj, this.viewProj);
    return this.invViewProj;
  }

  render(mesh, state, dt) {
    const gl = this.gl;

    // Smooth crossfade for themes and crease blueprint overlay
    lerpTheme(this.curTheme, this.targetTheme, 1.0 - Math.exp(-5.0 * dt));
    const targetBp = state.showBlueprint ? 0.90 : 0.0;
    this.blueprintAlpha = lerp(this.blueprintAlpha, targetBp, 1.0 - Math.exp(-7.0 * dt));
    const T = this.curTheme;

    // Upload dynamic paper & crease buffers
    const paperView = mesh.paperBuf.subarray(0, mesh.paperVertCount * PAPER_STRIDE);
    if (paperView.byteLength > this.paperMaxBytes) {
      this.paperMaxBytes = Math.ceil(paperView.byteLength * 1.25);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paperVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.paperMaxBytes, gl.DYNAMIC_DRAW);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.paperVbo);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, paperView);

    const creaseView = mesh.creaseBuf.subarray(0, mesh.creaseVertCount * CREASE_STRIDE);
    if (this.blueprintAlpha > 0.005) {
      if (creaseView.byteLength > this.creaseMaxBytes) {
        this.creaseMaxBytes = Math.ceil(creaseView.byteLength * 1.25);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.creaseVbo);
        gl.bufferData(gl.ARRAY_BUFFER, this.creaseMaxBytes, gl.DYNAMIC_DRAW);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.creaseVbo);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, creaseView);
    }

    // Light view-projection matrix aligned tightly around sculpture & floor shadow pool
    const sunDir = normalize3(T.sunDir.slice());
    const lightEye = [sunDir[0] * 22, sunDir[1] * 22 + 2.0, sunDir[2] * 22];
    const lightTarget = [0, 1.8, 0];
    mat4LookAt(this.lightView, lightEye, lightTarget, [0, 1, 0]);
    const ext = mesh.shadowExtent || 9.0;
    mat4Ortho(this.lightProj, -ext, ext, -ext * 0.9, ext * 0.9, 4.0, 46.0);
    mat4Multiply(this.lightViewProj, this.lightProj, this.lightView);

    // -------------------- PASS 1: Shadow Depth Map --------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE); // Two-sided origami casts crisp shadows regardless of winding
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.8, 2.5);

    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowU.uLightViewProj, false, this.lightViewProj);
    gl.bindVertexArray(this.paperVao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.paperVertCount);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // -------------------- PASS 2: Main Gallery & Floor --------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(
      Math.pow(T.bgTop[0], 1 / 2.2),
      Math.pow(T.bgTop[1], 1 / 2.2),
      Math.pow(T.bgTop[2], 1 / 2.2),
      1.0
    );
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    const texel = 1.0 / this.shadowSize;

    gl.useProgram(this.galleryProg);
    const gu = this.galleryU;
    gl.uniformMatrix4fv(gu.uViewProj, false, this.viewProj);
    gl.uniformMatrix4fv(gu.uLightViewProj, false, this.lightViewProj);
    gl.uniform1i(gu.uShadowMap, 0);
    gl.uniform1f(gu.uShadowTexel, texel);
    gl.uniform3fv(gu.uCamPos, state.camEye);
    gl.uniform3fv(gu.uSunDir, sunDir);
    gl.uniform3fv(gu.uSunColor, T.sunColor);
    gl.uniform1f(gu.uSunIntensity, T.sunIntensity);
    gl.uniform3fv(gu.uBgTop, T.bgTop);
    gl.uniform3fv(gu.uBgBottom, T.bgBottom);
    gl.uniform3fv(gu.uFloorColor, T.floorColor);
    gl.uniform3fv(gu.uFloorVein, T.floorVein);
    gl.uniform3fv(gu.uFogColor, T.fogColor);
    gl.uniform1f(gu.uFogDensity, T.fogDensity);
    gl.uniform3fv(gu.uShadowTint, T.shadowTint);
    gl.uniform1f(gu.uShadowStrength, T.shadowStrength);
    gl.uniform3fv(gu.uBounceGlow, T.bounceGlow);
    gl.uniform1f(gu.uIsDark, T.isDark);
    gl.uniform1f(gu.uExposure, T.exposure);
    gl.uniform3fv(gu.uSculptureCenter, mesh.center);
    gl.uniform1f(gu.uBounceRadius, mesh.bounceRadius || 5.5);
    gl.uniform1f(gu.uTime, state.time);

    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.bindVertexArray(this.galleryVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.galleryVertCount);

    // -------------------- PASS 3: Two-Sided Origami Paper --------------------
    gl.disable(gl.CULL_FACE); // Render both matte Washi front & metallic foil reverse via gl_FrontFacing!
    gl.useProgram(this.paperProg);
    const pu = this.paperU;
    gl.uniformMatrix4fv(pu.uViewProj, false, this.viewProj);
    gl.uniformMatrix4fv(pu.uLightViewProj, false, this.lightViewProj);
    gl.uniform1i(pu.uShadowMap, 0);
    gl.uniform1f(pu.uShadowTexel, texel);
    gl.uniform3fv(pu.uCamPos, state.camEye);
    gl.uniform3fv(pu.uSunDir, sunDir);
    gl.uniform3fv(pu.uSunColor, T.sunColor);
    gl.uniform1f(pu.uSunIntensity, T.sunIntensity);
    gl.uniform3fv(pu.uSkyColor, T.skyColor);
    gl.uniform3fv(pu.uGroundBounce, T.groundBounce);
    gl.uniform1f(pu.uAmbientStrength, T.ambientStrength);
    gl.uniform3fv(pu.uFogColor, T.fogColor);
    gl.uniform1f(pu.uFogDensity, T.fogDensity);
    gl.uniform3fv(pu.uPaperFront, T.paperFront);
    gl.uniform1f(pu.uPaperFrontRough, T.paperFrontRough);
    gl.uniform3fv(pu.uPaperBackA, T.paperBackA);
    gl.uniform3fv(pu.uPaperBackB, T.paperBackB);
    gl.uniform1f(pu.uBackMetal, T.backMetal);
    gl.uniform1f(pu.uBackRough, T.backRough);
    gl.uniform3fv(pu.uCreaseGold, T.creaseGold);
    gl.uniform1f(pu.uCreaseGoldMix, T.creaseGoldMix);
    gl.uniform3fv(pu.uPulseColor, T.pulseColor);
    gl.uniform3fv(pu.uTranslucency, T.translucency);
    gl.uniform3fv(pu.uEdgeTint, T.edgeTint);
    gl.uniform1f(pu.uIsDark, T.isDark);
    gl.uniform1f(pu.uExposure, T.exposure);
    gl.uniform3fv(pu.uPulseOrigin, state.pulseOrigin);
    gl.uniform1f(pu.uPulseRadius, state.pulseRadius);
    gl.uniform1f(pu.uPulseStrength, state.pulseStrength);
    gl.uniform3fv(pu.uPointerPos, state.pointerWorld);
    gl.uniform1f(pu.uPointerStrength, state.pointerStrength);

    gl.bindVertexArray(this.paperVao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.paperVertCount);

    // -------------------- PASS 4: Crease Blueprint Overlay --------------------
    if (this.blueprintAlpha > 0.005) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(this.creaseProg);
      gl.uniformMatrix4fv(this.creaseU.uViewProj, false, this.viewProj);
      gl.uniform3fv(this.creaseU.uMountainColor, T.blueprintMountain);
      gl.uniform3fv(this.creaseU.uValleyColor, T.blueprintValley);
      gl.uniform3fv(this.creaseU.uBorderColor, T.blueprintBorder);
      gl.uniform1f(this.creaseU.uAlpha, this.blueprintAlpha);
      gl.bindVertexArray(this.creaseVao);
      gl.drawArrays(gl.LINES, 0, mesh.creaseVertCount);
      gl.depthMask(true);
    }

    // -------------------- PASS 5: Soft Translucent Morning Sunbeams --------------------
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.beamProg);
    gl.uniformMatrix4fv(this.beamU.uViewProj, false, this.viewProj);
    gl.uniform3fv(this.beamU.uColor, T.beamColor);
    gl.uniform1f(this.beamU.uOpacity, T.beamOpacity);
    gl.uniform1f(this.beamU.uTime, state.time);
    gl.bindVertexArray(this.beamVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.beamVertCount);

    // -------------------- PASS 6: Drifting Dust Motes --------------------
    const moteData = this.motes.update(state.time);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.moteVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, moteData);
    gl.useProgram(this.moteProg);
    gl.uniformMatrix4fv(this.moteU.uViewProj, false, this.viewProj);
    gl.uniform1f(this.moteU.uPixelRatio, this.dpr);
    gl.uniform1f(this.moteU.uTime, state.time);
    gl.uniform3fv(this.moteU.uColor, T.moteColor);
    gl.uniform1f(this.moteU.uOpacity, lerp(0.55, 0.85, T.isDark));
    gl.bindVertexArray(this.moteVao);
    gl.drawArrays(gl.POINTS, 0, this.motes.count);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
