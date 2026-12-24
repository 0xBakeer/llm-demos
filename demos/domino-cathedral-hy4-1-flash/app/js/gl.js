// WebGL2 low-level helpers: programs, meshes, instancing, framebuffers.
import { VERTEX_STRIDE } from './geometry.js';
import * as S from './shaders.js';

export function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error (${label}):\n${log}`);
  }
  return sh;
}

export function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, label + ' VS');
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, label + ' FS');
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`Program link error (${label}):\n${log}`);
  }
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    uniforms[name] = gl.getUniformLocation(p, info.name);
  }
  return { program: p, u: uniforms };
}

export function createPrograms(gl) {
  return {
    mainStatic: createProgram(gl, S.MAIN_VS(false), S.MAIN_FS(false), 'main static'),
    mainInst: createProgram(gl, S.MAIN_VS(true), S.MAIN_FS(true), 'main instanced'),
    shadowStatic: createProgram(gl, S.SHADOW_VS(false), S.SHADOW_FS, 'shadow static'),
    shadowInst: createProgram(gl, S.SHADOW_VS(true), S.SHADOW_FS, 'shadow instanced'),
    stamp: createProgram(gl, S.STAMP_VS, S.STAMP_FS, 'trail stamp'),
    particle: createProgram(gl, S.PARTICLE_VS, S.PARTICLE_FS, 'particle'),
    bright: createProgram(gl, S.FS_QUAD_VS, S.BRIGHT_FS, 'bright'),
    blur: createProgram(gl, S.FS_QUAD_VS, S.BLUR_FS, 'blur'),
    godray: createProgram(gl, S.FS_QUAD_VS, S.GODRAY_FS, 'godray'),
    composite: createProgram(gl, S.FS_QUAD_VS, S.COMPOSITE_FS, 'composite'),
  };
}

const VERT_ATTRS = [
  [0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 3, 32], [4, 3, 44],
];

export function createStaticMesh(gl, data) {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (const [loc, size, off] of VERT_ATTRS) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VERTEX_STRIDE, off);
  }
  gl.bindVertexArray(null);
  const count = data.length / (VERTEX_STRIDE / 4);
  return { vao, vbo, count };
}

export const INST_STRIDE = 24 * 4; // mat4 + vec4 + vec4

export function createInstancedMesh(gl, data, capacity) {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (const [loc, size, off] of VERT_ATTRS) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VERTEX_STRIDE, off);
  }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ARRAY_BUFFER, capacity * INST_STRIDE, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(5 + i);
    gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, INST_STRIDE, i * 16);
    gl.vertexAttribDivisor(5 + i, 1);
  }
  gl.enableVertexAttribArray(9);
  gl.vertexAttribPointer(9, 4, gl.FLOAT, false, INST_STRIDE, 64);
  gl.vertexAttribDivisor(9, 1);
  gl.enableVertexAttribArray(10);
  gl.vertexAttribPointer(10, 4, gl.FLOAT, false, INST_STRIDE, 80);
  gl.vertexAttribDivisor(10, 1);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, capacity, vertCount: data.length / (VERTEX_STRIDE / 4), count: 0,
    buf: new Float32Array(capacity * 24) };
}

export function uploadInstances(gl, mesh, count) {
  mesh.count = count;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.ibo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.buf.subarray(0, count * 24));
}

export function createQuadVAO(gl) {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);
  return vao;
}

export function createParticleVAO(gl, capacity) {
  const vao = gl.createVertexArray();
  const quad = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ARRAY_BUFFER, capacity * 7 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
  return { vao, ibo, buf: new Float32Array(capacity * 7), capacity };
}

export function createTexture(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return tex;
}

export function createFBO(gl, w, h, opts = {}) {
  const internal = opts.hdr ? gl.RGBA16F : gl.RGBA8;
  const type = opts.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const color = createTexture(gl, w, h, internal, gl.RGBA, type);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
  if (opts.depth) {
    const depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    if (opts.depthTexture) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, color, depth, w, h };
    }
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: 0x' + status.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, color, w, h };
}

export function createShadowFBO(gl, size) {
  const depth = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Shadow FBO incomplete: 0x' + status.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, depth, size };
}

export function setCommonUniforms(gl, prog, state) {
  const u = prog.u;
  if (u.uViewProj) gl.uniformMatrix4fv(u.uViewProj, false, state.viewProj);
  if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, state.lightVP);
  if (u.uCamPos) gl.uniform3fv(u.uCamPos, state.camPos);
  if (u.uSunDir) gl.uniform3fv(u.uSunDir, state.sunDir);
  if (u.uSunColor) gl.uniform3fv(u.uSunColor, state.sunColor);
  if (u.uAmbientTop) gl.uniform3fv(u.uAmbientTop, state.ambientTop);
  if (u.uAmbientBot) gl.uniform3fv(u.uAmbientBot, state.ambientBot);
  if (u.uFillColor) gl.uniform3fv(u.uFillColor, state.fillColor);
  if (u.uAccent) gl.uniform3fv(u.uAccent, state.accent);
  if (u.uMarble) gl.uniform3fv(u.uMarble, state.marble);
  if (u.uObsidian) gl.uniform3fv(u.uObsidian, state.obsidian);
  if (u.uGoldCol) gl.uniform3fv(u.uGoldCol, state.gold);
  if (u.uPorcelain) gl.uniform3fv(u.uPorcelain, state.porcelain);
  if (u.uCobalt) gl.uniform3fv(u.uCobalt, state.cobalt);
  if (u.uFloorCol) gl.uniform3fv(u.uFloorCol, state.floor);
  if (u.uArenaSize) gl.uniform1f(u.uArenaSize, state.arenaSize);
  if (u.uTime) gl.uniform1f(u.uTime, state.time);
  if (u.uExposure) gl.uniform1f(u.uExposure, state.exposure);
  if (u.uMandalaBloom) gl.uniform1f(u.uMandalaBloom, state.mandalaBloom);
  if (u.uTrailFade) gl.uniform1f(u.uTrailFade, state.trailFade);
  if (u.uMandalaCenter) gl.uniform3fv(u.uMandalaCenter, state.mandalaCenter);
  if (u.uRipples) gl.uniform4fv(u.uRipples, state.ripples);
}
