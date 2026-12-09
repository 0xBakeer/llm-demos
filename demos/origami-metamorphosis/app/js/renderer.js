// renderer.js — WebGL2 gallery renderer: backdrop, travertine floor with PCF
// shadow mapping, two-sided paper material, crease blueprint lines and tiny
// drifting dust motes, plus a damped orbit camera with living sway.
// Light shafts are deliberately NOT drawn as additive quads: warm directional
// sun + soft floor shadows + sunlit dust carry the atmosphere instead.

import { createProgram, uniformer, Mesh } from './glutils.js';
import * as SH from './shaders.js';
import {
  m4Perspective, m4Ortho, m4LookAt, m4Mul, m4Invert, m4MulClip,
  norm3, clamp, smoothstep,
} from './mathlib.js';

const SHADOW_SIZE = 2048;

class OrbitCamera {
  constructor() {
    this.yaw = 0.65; this.pitch = 0.42; this.dist = 14.5;
    this.tYaw = this.yaw; this.tPitch = this.pitch; this.tDist = this.dist;
    this.target = [0, 3.4, 0];
    this.tTarget = [0, 3.4, 0];
    this.idle = 10;
    this.eye = [0, 6, 18];
    this.view = null;
    this.proj = null;
  }
  orbit(dx, dy) {
    this.tYaw -= dx * 0.0052;
    this.tPitch = clamp(this.tPitch + dy * 0.0042, 0.05, 1.38);
    this.idle = 0;
  }
  zoom(dy) {
    this.tDist = clamp(this.tDist * Math.exp(dy * 0.0011), 7.5, 44);
    this.idle = 0;
  }
  setTarget(t) { this.tTarget = t; }
  update(dt, time, fov) {
    this.idle += dt;
    const k = 1 - Math.exp(-dt * 5.5);
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.dist += (this.tDist - this.dist) * k;
    for (let i = 0; i < 3; i++) this.target[i] += (this.tTarget[i] - this.target[i]) * k;

    let sY = 0, sP = 0, sD = 0;
    if (this.idle > 2.5) {
      const s = smoothstep(2.5, 6, this.idle);
      sY = Math.sin(time * 0.10) * 0.035 * s;
      sP = Math.sin(time * 0.073 + 1.7) * 0.018 * s;
      sD = Math.sin(time * 0.051 + 0.6) * 0.55 * s;
    }
    const yaw = this.yaw + sY;
    const pitch = clamp(this.pitch + sP, 0.04, 1.42);
    const dist = this.dist + sD;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    this.eye = [
      this.target[0] + Math.sin(yaw) * cp * dist,
      this.target[1] + sp * dist,
      this.target[2] + Math.cos(yaw) * cp * dist,
    ];
    this.proj = m4Perspective(fov, this.aspect || 1, 0.1, 220);
    this.view = m4LookAt(this.eye, this.target, [0, 1, 0]);
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true, alpha: false, depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;

    // ——— programs ———
    this.progBG = createProgram(gl, SH.VS_BG, SH.FS_BG);
    this.progFloor = createProgram(gl, SH.VS_FLOOR, SH.FS_FLOOR);
    this.progPaper = createProgram(gl, SH.VS_PAPER, SH.FS_PAPER);
    this.progLines = createProgram(gl, SH.VS_LINES, SH.FS_LINES);
    this.progMotes = createProgram(gl, SH.VS_MOTES, SH.FS_MOTES);
    this.progDepth = createProgram(gl, SH.VS_DEPTH, SH.FS_DEPTH);

    this.uBG = uniformer(gl, this.progBG);
    this.uFloor = uniformer(gl, this.progFloor);
    this.uPaper = uniformer(gl, this.progPaper);
    this.uLines = uniformer(gl, this.progLines);
    this.uMotes = uniformer(gl, this.progMotes);
    this.uDepth = uniformer(gl, this.progDepth);

    // ——— meshes ———
    this.floorMesh = this._makeFloor();
    this.paperMesh = new Mesh(gl, 10, {
      0: { off: 0, size: 3 }, 1: { off: 3, size: 3 }, 2: { off: 6, size: 4 },
    }, { dynamic: true });
    this.lineMesh = new Mesh(gl, 7, {
      0: { off: 0, size: 3 }, 1: { off: 3, size: 4 },
    }, { dynamic: true });
    this.moteMesh = this._makeMotes(460);

    // ——— shadow map ———
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const fbStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (fbStatus !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Shadow framebuffer incomplete: 0x' + fbStatus.toString(16));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowTexel = 1 / SHADOW_SIZE;

    // ——— camera & state ———
    this.cam = new OrbitCamera();
    this.cam.aspect = 1;
    this.time = 0;
    this.emptyVAO = gl.createVertexArray(); // for gl_VertexID-driven draws
    this._paperData = new Float32Array(0);
    this._lineData = new Float32Array(0);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.09, 0.075, 0.06, 1);
  }

  _makeFloor() {
    const gl = this.gl;
    const S = 130;
    const data = new Float32Array([
      -S, 0, -S,  S, 0, -S,  S, 0, S,
      -S, 0, -S,  S, 0, S,  -S, 0, S,
    ]);
    const m = new Mesh(gl, 3, { 0: { off: 0, size: 3 } });
    m.init(data, 6);
    return m;
  }

  _makeMotes(n) {
    const gl = this.gl;
    const data = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      const o = i * 7;
      // biased toward the sunbeam side of the gallery
      const beamBias = Math.random() < 0.55;
      data[o] = beamBias ? -9 + Math.random() * 12 : -16 + Math.random() * 32;
      data[o + 1] = 0.3 + Math.random() * 11.5;
      data[o + 2] = beamBias ? -2 + Math.random() * 12 : -16 + Math.random() * 32;
      data[o + 3] = Math.random();
      data[o + 4] = Math.random();
      data[o + 5] = Math.random();
      data[o + 6] = 0.35 + Math.random() * 0.85;
    }
    const m = new Mesh(gl, 7, { 0: { off: 0, size: 3 }, 1: { off: 3, size: 4 } });
    m.init(data, n);
    return m;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.cam.aspect = w / Math.max(1, h);
  }

  // Screen → world ray.
  ray(ndcX, ndcY) {
    const vp = m4Mul(this.cam.proj, this.cam.view);
    const inv = m4Invert(vp);
    const c0 = m4MulClip(inv, [ndcX, ndcY, -1, 1]);
    const c1 = m4MulClip(inv, [ndcX, ndcY, 1, 1]);
    const a = [c0[0] / c0[3], c0[1] / c0[3], c0[2] / c0[3]];
    const b = [c1[0] / c1[3], c1[1] / c1[3], c1[2] / c1[3]];
    return { origin: a, dir: norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
  }

  render(state) {
    const gl = this.gl;
    const theme = state.theme;
    this.resize();
    const w = this.canvas.width, h = this.canvas.height;
    this.time = state.time;

    this.cam.update(state.dt, state.time, 50 * Math.PI / 180);
    const proj = this.cam.proj, view = this.cam.view;
    const eye = this.cam.eye;

    // sun direction: theme.sunDir points from sun toward the scene
    const sunToScene = norm3(theme.sunDir);
    const sunToSurf = [-sunToScene[0], -sunToScene[1], -sunToScene[2]]; // toward sun
    const si = theme.sunIntensity || 1;
    const sunLit = [theme.sun[0] * si, theme.sun[1] * si, theme.sun[2] * si];

    // ——— light (shadow) matrix ———
    const center = [0, 3.2, 0];
    const lEye = [
      center[0] - sunToScene[0] * 36,
      center[1] - sunToScene[1] * 36,
      center[2] - sunToScene[2] * 36,
    ];
    const lightView = m4LookAt(lEye, center, [0, 1, 0]);
    const lightProj = m4Ortho(-16, 16, -16, 16, 4, 74);
    const lightVP = m4Mul(lightProj, lightView);

    // ——— shadow pass ———
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progDepth);
    gl.uniformMatrix4fv(this.uDepth('uLightVP'), false, lightVP);
    if (state.paperCount > 0) {
      this.paperMesh.stream(state.paperData, state.paperCount);
      this.paperMesh.draw();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ——— main pass ———
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progBG);
    // sun screen position for the warm glow
    const sunPos = [center[0] - sunToScene[0] * 70, center[1] - sunToScene[1] * 70, center[2] - sunToScene[2] * 70];
    const vp = m4Mul(proj, view);
    const clip = m4MulClip(vp, [sunPos[0], sunPos[1], sunPos[2], 1]);
    const cw = clip[3] || 1;
    const su = [clip[0] / cw * 0.5 + 0.5, clip[1] / cw * 0.5 + 0.5];
    gl.uniform3fv(this.uBG('uTop'), theme.bgTop);
    gl.uniform3fv(this.uBG('uBottom'), theme.bgBottom);
    gl.uniform3fv(this.uBG('uGlowCol'), theme.sun);
    gl.uniform3f(this.uBG('uSunDirScreen'), su[0], su[1], 1.0);
    gl.uniform2f(this.uBG('uRes'), w, h);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);

    // floor
    gl.useProgram(this.progFloor);
    gl.uniformMatrix4fv(this.uFloor('uProj'), false, proj);
    gl.uniformMatrix4fv(this.uFloor('uView'), false, view);
    gl.uniform3fv(this.uFloor('uCamPos'), eye);
    gl.uniform3fv(this.uFloor('uFloorCol'), theme.floor);
    gl.uniform3fv(this.uFloor('uSunDir'), sunToSurf);
    gl.uniform3fv(this.uFloor('uSunCol'), sunLit);
    gl.uniform3fv(this.uFloor('uAmbient'), theme.ambient);
    gl.uniform3fv(this.uFloor('uFogCol'), theme.fog);
    gl.uniform1f(this.uFloor('uFogDensity'), theme.fogDensity);
    gl.uniform1f(this.uFloor('uExposure'), theme.exposure);
    gl.uniformMatrix4fv(this.uFloor('uLightVP'), false, lightVP);
    gl.uniform1f(this.uFloor('uTime'), state.time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(this.uFloor('uShadow'), 0);
    gl.uniform2f(this.uFloor('uShadowTexel'), this.shadowTexel, this.shadowTexel);
    this.floorMesh.draw();

    // paper
    if (state.paperCount > 0) {
      gl.useProgram(this.progPaper);
      gl.uniformMatrix4fv(this.uPaper('uProj'), false, proj);
      gl.uniformMatrix4fv(this.uPaper('uView'), false, view);
      gl.uniformMatrix4fv(this.uPaper('uLightVP'), false, lightVP);
      gl.uniform3fv(this.uPaper('uCamPos'), eye);
      gl.uniform3fv(this.uPaper('uFrontCol'), theme.front);
      gl.uniform3fv(this.uPaper('uBackCol'), theme.back);
      gl.uniform3fv(this.uPaper('uBackAltCol'), theme.backAlt || theme.back);
      gl.uniform1f(this.uPaper('uBackSheen'), theme.backSheen || 0.6);
      gl.uniform3fv(this.uPaper('uCreaseCol'), theme.crease);
      gl.uniform3fv(this.uPaper('uSunDir'), sunToSurf);
      gl.uniform3fv(this.uPaper('uSunCol'), sunLit);
      gl.uniform3fv(this.uPaper('uAmbient'), theme.ambient);
      gl.uniform3fv(this.uPaper('uSkyCol'), theme.sky);
      gl.uniform3fv(this.uPaper('uGroundCol'), theme.ground);
      gl.uniform3fv(this.uPaper('uFogCol'), theme.fog);
      gl.uniform1f(this.uPaper('uFogDensity'), theme.fogDensity);
      gl.uniform1f(this.uPaper('uExposure'), theme.exposure);
      gl.uniform1f(this.uPaper('uTime'), state.time);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(this.uPaper('uShadow'), 0);
      gl.uniform2f(this.uPaper('uShadowTexel'), this.shadowTexel, this.shadowTexel);
      this.paperMesh.draw();
    }

    // crease blueprint overlay
    if (state.blueprint && state.lineCount > 0) {
      gl.useProgram(this.progLines);
      gl.uniformMatrix4fv(this.uLines('uProj'), false, proj);
      gl.uniformMatrix4fv(this.uLines('uView'), false, view);
      gl.uniform1f(this.uLines('uAlpha'), 0.85);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this.lineMesh.stream(state.lineData, state.lineCount);
      this.lineMesh.drawLines();
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // dust motes (additive, tiny & delicate)
    gl.useProgram(this.progMotes);
    gl.uniformMatrix4fv(this.uMotes('uProj'), false, proj);
    gl.uniformMatrix4fv(this.uMotes('uView'), false, view);
    gl.uniform1f(this.uMotes('uTime'), state.time);
    gl.uniform3fv(this.uMotes('uMoteCol'), theme.mote);
    gl.uniform1f(this.uMotes('uMoteAlpha'), theme.moteAlpha);
    gl.uniform3fv(this.uMotes('uBeamAxis'), [-sunToScene[0], -sunToScene[1], -sunToScene[2]]);
    gl.uniform3fv(this.uMotes('uBeamOrigin'), [-8, 0.5, 5]);
    // additive glow, no depth writes: motes must never occlude the sculptures
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    this.moteMesh.drawPoints();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}