// renderer.js — WebGL2 setup, shader programs, GPU buffers, draw passes.
// Zero external dependencies; tiny column-major mat4 helpers included.

import {
  BH_VERT, BH_FRAG,
  PARTICLE_VERT, PARTICLE_FRAG,
  GRID_VERT, GRID_FRAG,
  ARC_VERT, ARC_FRAG,
} from './shaders.js';

// ----------------------------- mat4 helpers --------------------------------
export function mat4Perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function mat4LookAt(out, eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function mat4Multiply(out, a, b) {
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

// ----------------------------- GL helpers ----------------------------------
function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed (${label}):\n${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, label + '.vert');
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, label + '.frag');
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link failed (${label}):\n${log}`);
  }
  return prog;
}

function uniformMap(gl, prog, names) {
  const map = {};
  for (const n of names) map[n] = gl.getUniformLocation(prog, n);
  return map;
}

// ----------------------------- grid geometry -------------------------------
function buildGridGeometry() {
  const verts = [];
  const R0 = 1.6, R1 = 30.0, RINGS = 36, SEG = 96, SPOKES = 32, SSEG = 56;
  const radius = (i, n) => R0 * Math.pow(R1 / R0, i / n);
  // concentric rings (logarithmic spacing)
  for (let i = 0; i < RINGS; i++) {
    const r = radius(i, RINGS);
    for (let j = 0; j < SEG; j++) {
      const a0 = (j / SEG) * Math.PI * 2;
      const a1 = ((j + 1) / SEG) * Math.PI * 2;
      verts.push(Math.cos(a0) * r, 0, Math.sin(a0) * r);
      verts.push(Math.cos(a1) * r, 0, Math.sin(a1) * r);
    }
  }
  // radial spokes
  for (let k = 0; k < SPOKES; k++) {
    const a = (k / SPOKES) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < SSEG; j++) {
      const r0 = radius(j, SSEG);
      const r1 = radius(j + 1, SSEG);
      verts.push(ca * r0, 0, sa * r0);
      verts.push(ca * r1, 0, sa * r1);
    }
  }
  return new Float32Array(verts);
}

// ----------------------------- renderer ------------------------------------
export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');

  const progBH = createProgram(gl, BH_VERT, BH_FRAG, 'blackhole');
  const progParticle = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG, 'particle');
  const progGrid = createProgram(gl, GRID_VERT, GRID_FRAG, 'grid');
  const progArc = createProgram(gl, ARC_VERT, ARC_FRAG, 'arc');

  const bhU = uniformMap(gl, progBH, [
    'uResolution', 'uTime', 'uDiskTime', 'uCamPos', 'uCamForward', 'uCamRight',
    'uCamUp', 'uTanFov', 'uAspect', 'uLensing', 'uSpin', 'uDiskInner',
    'uDiskOuter', 'uDiskTemp', 'uPalette', 'uDoppler', 'uDiskBoost',
    'uJetsOn', 'uJetStrength',
  ]);
  const pU = uniformMap(gl, progParticle, ['uView', 'uProj', 'uCamPos', 'uShadowR', 'uTime']);
  const gU = uniformMap(gl, progGrid, [
    'uViewProj', 'uCamPos', 'uTime', 'uWellDepth', 'uRippleT[0]', 'uRippleA[0]', 'uShadowR',
  ]);
  const aU = uniformMap(gl, progArc, ['uViewProj', 'uTime', 'uColor']);

  // fullscreen triangle: empty VAO, positions from gl_VertexID
  const vaoEmpty = gl.createVertexArray();

  // ---- instanced billboard particles ----
  const MAX_INSTANCES = 18000 + 128;
  const INSTANCE_FLOATS = 8; // pos3 + color3 + size1 + seed1
  const quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const instVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_INSTANCES * INSTANCE_FLOATS * 4, gl.DYNAMIC_DRAW);

  const vaoParticle = gl.createVertexArray();
  gl.bindVertexArray(vaoParticle);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
  const STRIDE = INSTANCE_FLOATS * 4;
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, STRIDE, 24);
  gl.vertexAttribDivisor(3, 1);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, STRIDE, 28);
  gl.vertexAttribDivisor(4, 1);
  gl.bindVertexArray(null);

  // ---- spacetime grid ----
  const gridData = buildGridGeometry();
  const gridCount = gridData.length / 3;
  const gridVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, gridVBO);
  gl.bufferData(gl.ARRAY_BUFFER, gridData, gl.STATIC_DRAW);
  const vaoGrid = gl.createVertexArray();
  gl.bindVertexArray(vaoGrid);
  gl.bindBuffer(gl.ARRAY_BUFFER, gridVBO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- trajectory preview arc ----
  const MAX_ARC = 1024;
  const arcVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, arcVBO);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_ARC * 4 * 4, gl.DYNAMIC_DRAW);
  const vaoArc = gl.createVertexArray();
  gl.bindVertexArray(vaoArc);
  gl.bindBuffer(gl.ARRAY_BUFFER, arcVBO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
  gl.bindVertexArray(null);

  // ----------------------------- resize ------------------------------------
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // ----------------------------- render ------------------------------------
  // state: { cam, sim, params, arc:{active,data,count} }
  function render(state) {
    const { cam, sim, params } = state;
    const lensing = 0.55 + params.spin * 0.9;
    const shadowR = 2.6 * lensing;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // --- pass 1: raymarched black hole (covers every pixel) ---
    gl.useProgram(progBH);
    gl.bindVertexArray(vaoEmpty);
    gl.uniform2f(bhU.uResolution, canvas.width, canvas.height);
    gl.uniform1f(bhU.uTime, sim.time);
    gl.uniform1f(bhU.uDiskTime, sim.time);
    gl.uniform3fv(bhU.uCamPos, cam.pos);
    gl.uniform3fv(bhU.uCamForward, cam.forward);
    gl.uniform3fv(bhU.uCamRight, cam.right);
    gl.uniform3fv(bhU.uCamUp, cam.up);
    gl.uniform1f(bhU.uTanFov, cam.tanFov);
    gl.uniform1f(bhU.uAspect, cam.aspect);
    gl.uniform1f(bhU.uLensing, lensing);
    gl.uniform1f(bhU.uSpin, params.spin);
    gl.uniform1f(bhU.uDiskInner, 3.0 - 1.5 * params.spin);
    gl.uniform1f(bhU.uDiskOuter, 9.5);
    gl.uniform1f(bhU.uDiskTemp, params.diskTemp);
    gl.uniform1i(bhU.uPalette, params.palette);
    gl.uniform1f(bhU.uDoppler, params.doppler ? 1 : 0);
    gl.uniform1f(bhU.uDiskBoost, 1.0 + sim.diskBoost);
    gl.uniform1f(bhU.uJetsOn, params.jets ? 1 : 0);
    gl.uniform1f(bhU.uJetStrength, 0.22 + sim.jetSurge * 1.6);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- additive passes ---
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    // spacetime fabric grid
    if (params.grid) {
      gl.useProgram(progGrid);
      gl.bindVertexArray(vaoGrid);
      gl.uniformMatrix4fv(gU.uViewProj, false, cam.viewProj);
      gl.uniform3fv(gU.uCamPos, cam.pos);
      gl.uniform1f(gU.uTime, sim.time);
      gl.uniform1f(gU.uWellDepth, 2.8);
      gl.uniform1fv(gU['uRippleT[0]'], sim.rippleT);
      gl.uniform1fv(gU['uRippleA[0]'], sim.rippleA);
      gl.uniform1f(gU.uShadowR, shadowR);
      gl.drawArrays(gl.LINES, 0, gridCount);
    }

    // stars + tidal-disruption plasma particles
    const count = sim.buildRenderData();
    if (count > 0) {
      gl.useProgram(progParticle);
      gl.bindVertexArray(vaoParticle);
      gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.renderData.subarray(0, count * INSTANCE_FLOATS));
      gl.uniformMatrix4fv(pU.uView, false, cam.view);
      gl.uniformMatrix4fv(pU.uProj, false, cam.proj);
      gl.uniform3fv(pU.uCamPos, cam.pos);
      gl.uniform1f(pU.uShadowR, shadowR);
      gl.uniform1f(pU.uTime, sim.time);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    // slingshot trajectory preview
    if (state.arc && state.arc.active && state.arc.count > 1) {
      gl.useProgram(progArc);
      gl.bindVertexArray(vaoArc);
      gl.bindBuffer(gl.ARRAY_BUFFER, arcVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, state.arc.data.subarray(0, state.arc.count * 4));
      gl.uniformMatrix4fv(aU.uViewProj, false, cam.viewProj);
      gl.uniform1f(aU.uTime, sim.time);
      gl.uniform3f(aU.uColor, 1.0, 0.85, 0.50);
      gl.drawArrays(gl.LINE_STRIP, 0, state.arc.count);
    }

    gl.bindVertexArray(null);
  }

  return { render, resize, gl };
}
