// renderer.js — WebGL2 renderer: paper shading with shadow mapping,
// gallery set, crease blueprint lines, dust motes, sunbeams.

import { mat4Perspective, mat4LookAt, mat4Ortho, mat4Mul, V3 } from './math.js';
import * as S from './shaders.js';
import { buildGallery } from './origami.js';

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error('Shader compile error: ' + log);
  }
  return sh;
}

function makeProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
  }
  const cache = new Map();
  return {
    prog: p,
    u(name) {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
      return cache.get(name);
    },
  };
}

function makeBuffer(gl, data, target = gl.ARRAY_BUFFER) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, gl.DYNAMIC_DRAW);
  return b;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true, alpha: false, depth: true, powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');

  const paperProg = makeProgram(gl, S.PAPER_VS, S.PAPER_FS);
  const galleryProg = makeProgram(gl, S.GALLERY_VS, S.GALLERY_FS);
  const lineProg = makeProgram(gl, S.LINE_VS, S.LINE_FS);
  const dustProg = makeProgram(gl, S.DUST_VS, S.DUST_FS);
  const beamProg = makeProgram(gl, S.BEAM_VS, S.BEAM_FS);
  const shadowProg = makeProgram(gl, S.SHADOW_VS, S.SHADOW_FS);

  // ---- shadow map ----
  const SHADOW_SIZE = 2048;
  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0,
    gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const shadowFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Shadow framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ---- dynamic paper mesh ----
  const paperVAO = gl.createVertexArray();
  gl.bindVertexArray(paperVAO);
  const paperBufs = [0, 1, 2, 3].map((loc) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, loc === 2 ? 2 : loc === 3 ? 1 : 3, gl.FLOAT, false, 0, 0);
    return b;
  });
  gl.bindVertexArray(null);

  const lineVAO = gl.createVertexArray();
  gl.bindVertexArray(lineVAO);
  const lineBufs = [0, 1].map((loc) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    return b;
  });
  gl.bindVertexArray(null);

  // ---- static gallery ----
  const gallery = buildGallery();
  const galleryVAO = gl.createVertexArray();
  gl.bindVertexArray(galleryVAO);
  const gPos = makeBuffer(gl, gallery.positions);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const gPat = makeBuffer(gl, gallery.tints);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- dust motes ----
  const DUST_N = 520;
  const dustSeeds = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    dustSeeds[i * 3] = (Math.random() - 0.5) * 22;
    dustSeeds[i * 3 + 1] = 0.3 + Math.random() * 9.5;
    dustSeeds[i * 3 + 2] = (Math.random() - 0.5) * 22;
  }
  const dustVAO = gl.createVertexArray();
  gl.bindVertexArray(dustVAO);
  const dSeed = makeBuffer(gl, dustSeeds);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- sunbeams (additive quads along the light direction) ----
  const beamData = [];
  const sunDir = V3.norm([-0.55, 1.0, 0.38]);
  const beamSpecs = [
    { x: -6.5, z: -4.0, w: 1.6, a: 0.15 },
    { x: -2.0, z: -7.5, w: 2.2, a: 0.12 },
    { x: 3.5, z: -2.0, w: 1.3, a: 0.10 },
    { x: 7.0, z: -9.0, w: 1.8, a: 0.09 },
  ];
  for (const bs of beamSpecs) {
    const top = [bs.x, 12.5, bs.z];
    const dir = V3.scale(sunDir, -14);
    const bottom = V3.add(top, dir);
    const side = V3.norm(V3.cross(dir, [0, 1, 0]));
    const w = V3.scale(side, bs.w);
    const p0 = V3.sub(top, w), p1 = V3.add(top, w);
    const p2 = V3.add(bottom, w), p3 = V3.sub(bottom, w);
    const aTop = bs.a, aBot = bs.a * 0.25;
    // two triangles, alpha per vertex
    beamData.push(...p0, aTop, ...p1, aTop, ...p2, aBot);
    beamData.push(...p0, aTop, ...p2, aBot, ...p3, aBot);
  }
  const beamVAO = gl.createVertexArray();
  gl.bindVertexArray(beamVAO);
  // interleaved pos(3) + alpha(1)
  const interleaved = new Float32Array(beamData);
  const beamPos = makeBuffer(gl, interleaved, gl.ARRAY_BUFFER);
  gl.bindBuffer(gl.ARRAY_BUFFER, beamPos);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
  gl.bindVertexArray(null);

  gl.enable(gl.DEPTH_TEST);
  // two-sided paper: never cull back faces (gl_FrontFacing shades both sides)
  gl.disable(gl.CULL_FACE);

  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function uploadPaper(mesh) {
    gl.bindVertexArray(paperVAO);
    const attrs = [mesh.positions, mesh.normals, mesh.uvs, mesh.tints];
    for (let i = 0; i < 4; i++) {
      gl.bindBuffer(gl.ARRAY_BUFFER, paperBufs[i]);
      gl.bufferData(gl.ARRAY_BUFFER, attrs[i], gl.DYNAMIC_DRAW);
    }
    gl.bindVertexArray(null);
  }
  function uploadLines(mesh) {
    gl.bindVertexArray(lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBufs[0]);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBufs[1]);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
  }

  function render(frame) {
    resize();
    if (frame.paper && frame.paper.count > 0) uploadPaper(frame.paper);
    if (frame.lines && frame.lines.count > 0) uploadLines(frame.lines);
    const W = canvas.width, H = canvas.height;
    const aspect = W / H;
    const proj = mat4Perspective(frame.camera.fov, aspect, 0.1, 120);
    const view = mat4LookAt(frame.camera.eye, frame.camera.target, [0, 1, 0]);
    const VP = mat4Mul(proj, view);
    const th = frame.theme;

    // light view-projection for the shadow map
    const lightEye = V3.add(frame.camera.target, V3.scale(th.sunDir, 24));
    const lightView = mat4LookAt(lightEye, frame.camera.target, [0, 1, 0]);
    const lightProj = mat4Ortho(-14, 14, -14, 14, 1, 55);
    const lightVP = mat4Mul(lightProj, lightView);

    // ---------- shadow pass ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.useProgram(shadowProg.prog);
    gl.uniformMatrix4fv(shadowProg.u('uLightVP'), false, lightVP);
    if (frame.paper && frame.paper.count > 0) {
      gl.bindVertexArray(paperVAO);
      gl.drawArrays(gl.TRIANGLES, 0, frame.paper.count);
    }
    gl.colorMask(true, true, true, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---------- main pass ----------
    gl.viewport(0, 0, W, H);
    gl.clearColor(th.clearColor[0], th.clearColor[1], th.clearColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);

    // gallery
    gl.useProgram(galleryProg.prog);
    gl.uniformMatrix4fv(galleryProg.u('uVP'), false, VP);
    gl.uniform3fv(galleryProg.u('uCamPos'), frame.camera.eye);
    gl.uniform3fv(galleryProg.u('uSunDir'), th.sunDir);
    gl.uniform3fv(galleryProg.u('uSunColor'), th.sunColor);
    gl.uniform3fv(galleryProg.u('uSkyColor'), th.skyColor);
    gl.uniform3fv(galleryProg.u('uGroundColor'), th.groundColor);
    gl.uniform3fv(galleryProg.u('uFloorColor'), th.floorColor);
    gl.uniform3fv(galleryProg.u('uWallColor'), th.wallColor);
    gl.uniform3fv(galleryProg.u('uWoodColor'), th.woodColor);
    gl.uniformMatrix4fv(galleryProg.u('uLightVP'), false, lightVP);
    gl.uniform1i(galleryProg.u('uShadowMap'), 0);
    gl.bindVertexArray(galleryVAO);
    gl.drawArrays(gl.TRIANGLES, 0, gallery.count);

    // paper (origami + cranes)
    if (frame.paper && frame.paper.count > 0) {
      gl.useProgram(paperProg.prog);
      gl.uniformMatrix4fv(paperProg.u('uVP'), false, VP);
      gl.uniform3fv(paperProg.u('uCamPos'), frame.camera.eye);
      gl.uniform3fv(paperProg.u('uSunDir'), th.sunDir);
      gl.uniform3fv(paperProg.u('uSunColor'), th.sunColor);
      gl.uniform3fv(paperProg.u('uSkyColor'), th.skyColor);
      gl.uniform3fv(paperProg.u('uGroundColor'), th.groundColor);
      gl.uniform3fv(paperProg.u('uFrontColor'), th.frontColor);
      gl.uniform3fv(paperProg.u('uBackColor'), th.backColor);
      gl.uniform3fv(paperProg.u('uFoilColor'), th.foilColor);
      gl.uniform1f(paperProg.u('uFoilAmount'), th.foilAmount);
      gl.uniformMatrix4fv(paperProg.u('uLightVP'), false, lightVP);
      gl.uniform1i(paperProg.u('uShadowMap'), 0);
      gl.uniform1f(paperProg.u('uTime'), frame.time);
      gl.bindVertexArray(paperVAO);
      gl.drawArrays(gl.TRIANGLES, 0, frame.paper.count);
    }

    // crease blueprint lines
    if (frame.lines && frame.lines.count > 0) {
      gl.useProgram(lineProg.prog);
      gl.uniformMatrix4fv(lineProg.u('uVP'), false, VP);
      gl.uniform3fv(lineProg.u('uCamPos'), frame.camera.eye);
      gl.uniform1f(lineProg.u('uBlueprint'), frame.blueprint ? 1 : 0);
      gl.uniform3fv(lineProg.u('uSubtle'), th.subtleLine);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(lineVAO);
      gl.drawArrays(gl.LINES, 0, frame.lines.count);
      gl.disable(gl.BLEND);
    }

    // dust motes (additive)
    gl.useProgram(dustProg.prog);
    gl.uniformMatrix4fv(dustProg.u('uVP'), false, VP);
    gl.uniform3fv(dustProg.u('uCamPos'), frame.camera.eye);
    gl.uniform1f(dustProg.u('uTime'), frame.time);
    gl.uniform3fv(dustProg.u('uColor'), th.dustColor);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(dustVAO);
    gl.drawArrays(gl.POINTS, 0, DUST_N);

    // sunbeams (additive)
    gl.useProgram(beamProg.prog);
    gl.uniformMatrix4fv(beamProg.u('uVP'), false, VP);
    gl.uniform3fv(beamProg.u('uColor'), th.beamColor);
    gl.bindVertexArray(beamVAO);
    gl.drawArrays(gl.TRIANGLES, 0, beamData.length / 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  return { render, gl };
}
