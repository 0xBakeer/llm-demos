// FERROFLUID SCULPTOR — application entry.
// WebGL2 renderer, orbit camera, pointer/magnetic interaction, render loop.

import {
  createProgram,
  uniformProxy,
  createFullscreenTriangle,
  createColorFBO,
  resizeColorFBO,
} from './gl.js';
import { SCENE_VS, SCENE_FS, POST_VS, POST_FS } from './shaders.js';
import {
  state,
  updateState,
  spawnOrb,
} from './state.js';
import { initUI } from './ui.js';

const TAN_FOV = Math.tan((42 * Math.PI) / 180 / 2);
const POOL_TOP = 0.80;
const DISH_HIT_R = 2.05;

const canvas = document.getElementById('stage');
const gl = canvas.getContext('webgl2', {
  antialias: false,
  alpha: false,
  depth: false,
  stencil: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});

if (!gl) {
  document.body.innerHTML =
    '<p style="color:#dfe9f2;font-family:sans-serif;padding:2rem">WebGL2 is required for FERROFLUID SCULPTOR.</p>';
  throw new Error('WebGL2 unavailable');
}

// ---------------------------------------------------------------- programs

const sceneProg = createProgram(gl, SCENE_VS, SCENE_FS);
const postProg = createProgram(gl, POST_VS, POST_FS);
const sceneU = uniformProxy(gl, sceneProg);
const postU = uniformProxy(gl, postProg);
const fs = createFullscreenTriangle(gl);

let fbo = null;

// ---------------------------------------------------------------- camera

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cameraFrame() {
  const c = state.cam;
  const cp = Math.cos(c.pitch);
  const sp = Math.sin(c.pitch);
  const pos = [
    c.target[0] + Math.sin(c.yaw) * cp * c.dist,
    c.target[1] + sp * c.dist,
    c.target[2] + Math.cos(c.yaw) * cp * c.dist,
  ];
  const fwd = normalize3(sub3(c.target, pos));
  const right = normalize3(cross3(fwd, [0, 1, 0]));
  const up = cross3(right, fwd);
  return { pos, right, up, fwd };
}

// Ray from a client-space pixel through the pool plane; returns hit point or null.
function pointerDishHit(clientX, clientY) {
  const w = canvas.width;
  const h = canvas.height;
  const dpr = w / Math.max(1, canvas.clientWidth);
  const px = clientX * dpr;
  const py = (canvas.clientHeight - clientY) * dpr; // GL y-up

  const ux = (px - w / 2) / h;
  const uy = (py - h / 2) / h;

  const cam = cameraFrame();
  const rd = normalize3([
    cam.right[0] * ux * 2 * TAN_FOV + cam.up[0] * uy * 2 * TAN_FOV + cam.fwd[0],
    cam.right[1] * ux * 2 * TAN_FOV + cam.up[1] * uy * 2 * TAN_FOV + cam.fwd[1],
    cam.right[2] * ux * 2 * TAN_FOV + cam.up[2] * uy * 2 * TAN_FOV + cam.fwd[2],
  ]);

  if (rd[1] > -0.02) return null;
  const t = (POOL_TOP - cam.pos[1]) / rd[1];
  if (t <= 0) return null;
  const x = cam.pos[0] + rd[0] * t;
  const z = cam.pos[2] + rd[2] * t;
  if (Math.hypot(x, z) > DISH_HIT_R) return null;
  return { x, z };
}

function updateProbeTarget(clientX, clientY) {
  const hit = pointerDishHit(clientX, clientY);
  if (hit) {
    state.probeTarget = { x: hit.x, y: 1.06, z: hit.z, on: 1 };
  } else {
    state.probeTarget = { x: state.probe.x, y: state.probe.y, z: state.probe.z, on: 0 };
  }
}

// ---------------------------------------------------------------- interaction

let dragMode = null; // 'probe' | 'orbit'
let downX = 0;
let downY = 0;
let downTime = 0;
let lastX = 0;
let lastY = 0;
let polarityNext = 1;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  downX = e.clientX;
  downY = e.clientY;
  downTime = performance.now();
  lastX = e.clientX;
  lastY = e.clientY;
  const hit = pointerDishHit(e.clientX, e.clientY);
  dragMode = hit ? 'probe' : 'orbit';
  state.dragging = true;
  if (dragMode === 'probe') updateProbeTarget(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', (e) => {
  state.pointer.x = e.clientX;
  state.pointer.y = e.clientY;

  if (dragMode === 'probe') {
    updateProbeTarget(e.clientX, e.clientY);
  } else if (dragMode === 'orbit') {
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    state.cam.yaw -= dx * 0.005;
    state.cam.pitch += dy * 0.004;
    state.cam.yawV = -dx * 0.22;
    state.cam.pitchV = dy * 0.18;
  } else {
    updateProbeTarget(e.clientX, e.clientY);
  }

  lastX = e.clientX;
  lastY = e.clientY;
});

canvas.addEventListener('pointerup', (e) => {
  const dt = performance.now() - downTime;
  const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (dragMode === 'probe' && dt < 350 && moved < 7) {
    const hit = pointerDishHit(e.clientX, e.clientY);
    if (hit) {
      spawnOrb(hit.x, hit.z, polarityNext);
      polarityNext *= -1;
    }
  }
  dragMode = null;
  state.dragging = false;
});

canvas.addEventListener('pointercancel', () => {
  dragMode = null;
  state.dragging = false;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const c = state.cam;
  c.distTarget = Math.min(9.5, Math.max(3.4, c.distTarget * Math.exp(e.deltaY * 0.0012)));
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- resize

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  let h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  // keep the raymarch buffer bounded on very high-DPI panels
  const MAX_PIXELS = 3.4e6;
  const pixels = w * h;
  if (pixels > MAX_PIXELS) {
    const s = Math.sqrt(MAX_PIXELS / pixels);
    w = Math.max(1, Math.floor(w * s));
    h = Math.max(1, Math.floor(h * s));
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  if (!fbo) {
    fbo = createColorFBO(gl, w, h);
  } else {
    resizeColorFBO(gl, fbo, w, h);
  }
}

window.addEventListener('resize', resize);

// ---------------------------------------------------------------- render

const camBasisArr = new Float32Array(9);

function render() {
  resize();
  const cam = cameraFrame();

  camBasisArr[0] = cam.right[0];
  camBasisArr[1] = cam.right[1];
  camBasisArr[2] = cam.right[2];
  camBasisArr[3] = cam.up[0];
  camBasisArr[4] = cam.up[1];
  camBasisArr[5] = cam.up[2];
  camBasisArr[6] = cam.fwd[0];
  camBasisArr[7] = cam.fwd[1];
  camBasisArr[8] = cam.fwd[2];

  // scene pass -> FBO
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fbo);
  gl.viewport(0, 0, fbo.width, fbo.height);
  gl.useProgram(sceneProg);

  gl.uniform2f(sceneU.uRes, fbo.width, fbo.height);
  gl.uniform1f(sceneU.uTime, state.time);
  gl.uniform3f(sceneU.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
  gl.uniformMatrix3fv(sceneU.uCamBasis, false, camBasisArr);
  gl.uniform1f(sceneU.uTanFov, TAN_FOV);

  gl.uniform1f(sceneU.uMode, state.mode);
  gl.uniform1f(sceneU.uPrevMode, state.prevMode);
  gl.uniform1f(sceneU.uTrans, state.modeTrans);
  gl.uniform1f(sceneU.uMat, state.mat);
  gl.uniform1f(sceneU.uPrevMat, state.prevMat);
  gl.uniform1f(sceneU.uMatTrans, state.matTrans);

  gl.uniform1f(sceneU.uField, state.fieldE);
  gl.uniform1f(sceneU.uSharp, state.sharpE);
  gl.uniform1f(sceneU.uPulse, state.pulseE);
  gl.uniform1f(sceneU.uSurge, state.surge);
  gl.uniform1f(sceneU.uSurgeT, state.surgeT);
  gl.uniform1f(sceneU.uFlux, state.fluxE);

  gl.uniform1i(sceneU.uOrbCount, state.orbs.length);
  gl.uniform4fv(sceneU.uOrbs, state.orbUniform);
  gl.uniform4f(sceneU.uProbe, state.probe.x, state.probe.y, state.probe.z, state.probe.on);
  gl.uniform3f(sceneU.uDipole, state.dipole.x, state.dipole.y, state.dipole.z);

  gl.bindVertexArray(fs.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // post pass -> screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(postProg);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fbo.tex);
  gl.uniform1i(postU.uTex, 0);
  gl.uniform2f(postU.uRes, canvas.width, canvas.height);
  gl.uniform1f(postU.uTime, state.time);
  gl.bindVertexArray(fs.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---------------------------------------------------------------- boot

// Start alive: probe hovering over the dish centre, one north orb in orbit.
state.probe = { x: 0, y: 1.06, z: 0, on: 1 };
state.probeTarget = { x: 0, y: 1.06, z: 0, on: 1 };
state.dipole = { x: 0, y: 0.9, z: 0 };
spawnOrb(0.78, -0.55, 1);

initUI();
resize();

let frames = 0;
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  updateState(dt);
  render();
  frames++;
  if (frames === 2) window.__fsReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Verification hook used by the headless smoke test (samples the scene FBO).
window.__fsState = state;
window.__fsProbe = () => {
  render();
  const err = gl.getError();
  const px = new Uint8Array(4);
  const out = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fbo);
  for (const [fx, fy] of [[0.5, 0.5], [0.35, 0.45], [0.65, 0.55], [0.5, 0.3], [0.5, 0.72]]) {
    gl.readPixels(
      Math.floor(fbo.width * fx), Math.floor(fbo.height * fy),
      1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px
    );
    out.push([px[0], px[1], px[2]]);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { glError: err, samples: out };
};