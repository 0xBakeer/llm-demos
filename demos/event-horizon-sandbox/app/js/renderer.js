// ═══════════════════════════════════════════════════════════════════════════
//  renderer.js — WebGL2 context, program compilation, buffers & draw passes
// ═══════════════════════════════════════════════════════════════════════════

import {
  RAYMARCH_VS, RAYMARCH_FS,
  POINT_VS, POINT_FS,
  LINE_VS, LINE_FS,
} from './shaders.js';

export const MAX_PARTICLES = 9000;
export const PARTICLE_STRIDE = 9;          // pos3 color3 size alpha kind
export const MAX_PREVIEW = 720;

// ── tiny mat4 helpers (column-major, WebGL order) ──────────────────────────
export function mat4Perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function mat4View(out, pos, right, up, fwd) {
  out[0] = right[0]; out[1] = up[0];    out[2] = -fwd[0]; out[3] = 0;
  out[4] = right[1]; out[5] = up[1];    out[6] = -fwd[1]; out[7] = 0;
  out[8] = right[2]; out[9] = up[2];    out[10] = -fwd[2]; out[11] = 0;
  out[12] = -(right[0] * pos[0] + right[1] * pos[1] + right[2] * pos[2]);
  out[13] = -(up[0] * pos[0] + up[1] * pos[1] + up[2] * pos[2]);
  out[14] = (fwd[0] * pos[0] + fwd[1] * pos[1] + fwd[2] * pos[2]);
  out[15] = 1;
  return out;
}

export function mat4Mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

// ── shader / program helpers ───────────────────────────────────────────────
function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || '(no info log)';
    gl.deleteShader(sh);
    throw new Error(`${label} compile failed:\n${log}`);
  }
  return sh;
}

function buildProgram(gl, vsSrc, fsSrc, label, attribBindings) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  for (const [name, loc] of Object.entries(attribBindings || {})) {
    gl.bindAttribLocation(prog, loc, name);
  }
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || '(no info log)';
    gl.deleteProgram(prog);
    throw new Error(`${label} link failed:\n${log}`);
  }
  const uniforms = {};
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(prog, i);
    const base = info.name.replace(/\[0\]$/, '');
    uniforms[base] = gl.getUniformLocation(prog, info.name);
  }
  return { prog, uniforms };
}

// ── spacetime fabric grid geometry (static) ────────────────────────────────
function buildGridGeometry(gl) {
  const LINES_PER_AXIS = 24;
  const EXT = 18;
  const SEG = 64;
  const vPerLine = SEG + 1;
  const totalVerts = 2 * LINES_PER_AXIS * vPerLine;

  const pos = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 4);
  const idx = new Uint16Array(2 * LINES_PER_AXIS * SEG * 2);

  const cyan = [0.30, 0.85, 1.00];
  const violet = [0.62, 0.42, 1.00];
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  let v = 0;
  let ii = 0;
  const emitLine = (axis) => {
    for (let li = 0; li < LINES_PER_AXIS; li++) {
      const fixed = -EXT + (2 * EXT * li) / (LINES_PER_AXIS - 1);
      const base = v;
      for (let s = 0; s <= SEG; s++) {
        const t = -EXT + (2 * EXT * s) / SEG;
        const x = axis === 0 ? t : fixed;
        const z = axis === 0 ? fixed : t;
        const r = Math.hypot(x, z);
        pos[v * 3 + 0] = x;
        pos[v * 3 + 1] = 0;
        pos[v * 3 + 2] = z;
        const m = smooth(2.0, 16.0, r);
        col[v * 4 + 0] = cyan[0] + (violet[0] - cyan[0]) * m;
        col[v * 4 + 1] = cyan[1] + (violet[1] - cyan[1]) * m;
        col[v * 4 + 2] = cyan[2] + (violet[2] - cyan[2]) * m;
        col[v * 4 + 3] = 0.26 + (0.035 - 0.26) * smooth(3.0, 17.0, r);
        v++;
      }
      for (let s = 0; s < SEG; s++) {
        idx[ii++] = base + s;
        idx[ii++] = base + s + 1;
      }
    }
  };
  emitLine(0);
  emitLine(1);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const cbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cbo);
  gl.bufferData(gl.ARRAY_BUFFER, col, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}

// ── renderer factory ───────────────────────────────────────────────────────
export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');

  const raymarch = buildProgram(gl, RAYMARCH_VS, RAYMARCH_FS, 'raymarch', { aPos: 0 });
  const points = buildProgram(gl, POINT_VS, POINT_FS, 'points', {
    aPos: 0, aColor: 1, aSize: 2, aAlpha: 3, aKind: 4,
  });
  const lines = buildProgram(gl, LINE_VS, LINE_FS, 'lines', { aPos: 0, aColor: 1 });

  // fullscreen triangle
  const triVao = gl.createVertexArray();
  gl.bindVertexArray(triVao);
  const triVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // particle stream (dynamic, interleaved)
  const pData = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE);
  const partVao = gl.createVertexArray();
  gl.bindVertexArray(partVao);
  const partVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
  gl.bufferData(gl.ARRAY_BUFFER, pData.byteLength, gl.DYNAMIC_DRAW);
  const S = PARTICLE_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, S, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, S, 28);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, S, 32);
  gl.bindVertexArray(null);

  // preview arc stream (dynamic: pos3 + color4)
  const prevData = new Float32Array(MAX_PREVIEW * 7);
  const prevVao = gl.createVertexArray();
  gl.bindVertexArray(prevVao);
  const prevVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, prevVbo);
  gl.bufferData(gl.ARRAY_BUFFER, prevData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.bindVertexArray(null);

  const grid = buildGridGeometry(gl);

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 1);

  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const viewProj = new Float32Array(16);

  const api = {
    gl,
    pData,
    canvas,

    resize(w, h) {
      canvas.width = Math.max(2, Math.floor(w));
      canvas.height = Math.max(2, Math.floor(h));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },

    // ── pass 1: raymarched black hole ──
    drawRaymarch(u) {
      gl.useProgram(raymarch.prog);
      const U = raymarch.uniforms;
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform3f(U.uCamPos, u.camPos[0], u.camPos[1], u.camPos[2]);
      gl.uniform3f(U.uCamRight, u.camRight[0], u.camRight[1], u.camRight[2]);
      gl.uniform3f(U.uCamUp, u.camUp[0], u.camUp[1], u.camUp[2]);
      gl.uniform3f(U.uCamFwd, u.camFwd[0], u.camFwd[1], u.camFwd[2]);
      gl.uniform1f(U.uFocal, u.focal);
      gl.uniform1f(U.uTime, u.time);
      gl.uniform1f(U.uSpin, u.spin);
      gl.uniform1f(U.uLens, u.lens);
      gl.uniform1f(U.uDiskTemp, u.diskTemp);
      gl.uniform1f(U.uDoppler, u.doppler);
      gl.uniform1f(U.uJets, u.jets);
      gl.uniform1f(U.uJetSurge, u.jetSurge);
      gl.uniform1f(U.uSurgePhase, u.surgePhase);
      gl.uniform1f(U.uDiskBoost, u.diskBoost);
      gl.uniform1i(U.uPalette, u.palette);
      gl.uniform1f(U.uDiskIn, u.diskIn);
      gl.uniform1f(U.uDiskOut, u.diskOut);
      gl.uniform1f(U.uExposure, u.exposure);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(triVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },

    // ── pass 2: particles ──
    drawParticles(count, camPos, viewProjMat, lens, pointScale) {
      if (count <= 0) return;
      gl.useProgram(points.prog);
      const U = points.uniforms;
      gl.uniformMatrix4fv(U.uViewProj, false, viewProjMat);
      gl.uniform3f(U.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(U.uLens, lens);
      gl.uniform1f(U.uPointScale, pointScale);
      gl.bindVertexArray(partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pData, 0, count * PARTICLE_STRIDE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, count);
    },

    // ── pass 3a: spacetime fabric grid ──
    drawGrid(camPos, viewProjMat, lens, time, wellAmp, alpha, rips, ripCount) {
      gl.useProgram(lines.prog);
      const U = lines.uniforms;
      gl.uniformMatrix4fv(U.uViewProj, false, viewProjMat);
      gl.uniform3f(U.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(U.uLens, lens);
      gl.uniform1f(U.uTime, time);
      gl.uniform1f(U.uWellAmp, wellAmp);
      gl.uniform1f(U.uGridAlpha, alpha);
      gl.uniform1f(U.uGridMode, 1);
      gl.uniform1i(U.uRipCount, ripCount);
      if (ripCount > 0) {
        gl.uniform4fv(U.uRipA, rips.a);
        gl.uniform4fv(U.uRipB, rips.b);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(grid.vao);
      gl.drawElements(gl.LINES, grid.count, gl.UNSIGNED_SHORT, 0);
    },

    // ── pass 3b: slingshot preview arc ──
    drawPreview(camPos, viewProjMat, lens, data, count) {
      if (count < 2) return;
      gl.useProgram(lines.prog);
      const U = lines.uniforms;
      gl.uniformMatrix4fv(U.uViewProj, false, viewProjMat);
      gl.uniform3f(U.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(U.uLens, lens);
      gl.uniform1f(U.uTime, 0);
      gl.uniform1f(U.uWellAmp, 0);
      gl.uniform1f(U.uGridAlpha, 1);
      gl.uniform1f(U.uGridMode, 0);
      gl.uniform1i(U.uRipCount, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(prevVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, prevVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 7);
      gl.drawArrays(gl.LINE_STRIP, 0, count);
    },

    beginFrame() {
      gl.bindVertexArray(null);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },

    setViewProj(cameraPos, camRight, camUp, camFwd, focal, aspect) {
      const fovY = 2 * Math.atan(0.5 / focal);
      mat4Perspective(proj, fovY, aspect, 0.1, 240);
      mat4View(view, cameraPos, camRight, camUp, camFwd);
      mat4Mul(viewProj, proj, view);
      return viewProj;
    },
  };

  return api;
}