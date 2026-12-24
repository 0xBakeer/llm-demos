// EVENT HORIZON // RELATIVISTIC SANDBOX
// Boot, camera, UI orchestration and HDR bloom pipeline.

import { createProgram, createRenderTarget, destroyRenderTarget, createEmptyVAO } from './gl.js';
import {
  FULLSCREEN_VS, RAYMARCH_FS, BRIGHT_FS, BLUR_FS, COMPOSITE_FS,
} from './shaders.js';
import { Sandbox } from './sandbox.js';
import {
  mat4Identity, mat4Perspective, mat4LookAt, mat4Mul, screenToPlane,
} from './math.js';

const canvas = document.getElementById('glcanvas');
const gl = canvas.getContext('webgl2', {
  antialias: false, alpha: false, depth: true, stencil: false,
  powerPreference: 'high-performance', preserveDrawingBuffer: false,
});
if (!gl) {
  document.body.innerHTML = '<div style="position:fixed;inset:0;display:grid;place-items:center;color:#dce8ff;font:14px sans-serif;background:#02030a">WebGL2 is required to view this simulation.</div>';
  throw new Error('WebGL2 unavailable');
}
const floatHDR = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

// ------------------------------------------------------------------ programs
const rayProg = createProgram(gl, FULLSCREEN_VS, RAYMARCH_FS, 'raymarch');
const brightProg = createProgram(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright');
const blurProg = createProgram(gl, FULLSCREEN_VS, BLUR_FS, 'blur');
const compProg = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS, 'composite');
const emptyVAO = createEmptyVAO(gl);
const sandbox = new Sandbox(gl);

// ------------------------------------------------------------------ state
const state = {
  mode: 'orbit',
  starType: 'blue',
  preset: 'intro',
  grid: false,
  jets: 1.0,
  doppler: 1.0,
  dilation: false,
  spin: 0.90,
  temp: 1.00,
  speed: 1.00,
  palette: 0,
  uiHidden: false,
};

const FOV = 48 * Math.PI / 180;
const TAN_HALF_FOV = Math.tan(FOV * 0.5);
const NEAR = 0.1;
const FAR = 220.0;

const cam = {
  yaw: 0.40, pitch: 0.185, dist: 25.0,
  tYaw: 0.40, tPitch: 0.185, tDist: 25.0,
  eye: new Float32Array(3),
  fwd: new Float32Array(3),
  right: new Float32Array(3),
  up: new Float32Array(3),
  view: mat4Identity(new Float32Array(16)),
  proj: mat4Identity(new Float32Array(16)),
  viewProj: mat4Identity(new Float32Array(16)),
  tanHalfFov: TAN_HALF_FOV,
  width: 1, height: 1,
};

function updateCamera(dtReal, totalTime) {
  if (!dragging) cam.tYaw += dtReal * 0.0085;
  const k = 1 - Math.exp(-dtReal * 7.5);
  cam.yaw += (cam.tYaw - cam.yaw) * k;
  cam.pitch += (cam.tPitch - cam.pitch) * k;
  cam.dist += (cam.tDist - cam.dist) * k;

  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  cam.eye[0] = cam.dist * cp * sy;
  cam.eye[1] = cam.dist * sp + 0.012 * Math.sin(totalTime * 0.17) * (dragging ? 0 : 1);
  cam.eye[2] = cam.dist * cp * cy;

  const fl = Math.hypot(cam.eye[0], cam.eye[1], cam.eye[2]) || 1;
  cam.fwd[0] = -cam.eye[0] / fl;
  cam.fwd[1] = -cam.eye[1] / fl;
  cam.fwd[2] = -cam.eye[2] / fl;

  // right = normalize(cross(fwd, worldUp))
  let rx = -cam.fwd[2], ry = 0, rz = cam.fwd[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  cam.right[0] = rx; cam.right[1] = ry; cam.right[2] = rz;

  // up = cross(right, fwd)
  cam.up[0] = ry * cam.fwd[2] - rz * cam.fwd[1];
  cam.up[1] = rz * cam.fwd[0] - rx * cam.fwd[2];
  cam.up[2] = rx * cam.fwd[1] - ry * cam.fwd[0];

  mat4LookAt(cam.view, cam.eye, [0, 0, 0], [0, 1, 0]);
  mat4Perspective(cam.proj, FOV, cam.width / cam.height, NEAR, FAR);
  mat4Mul(cam.viewProj, cam.proj, cam.view);
}

// ------------------------------------------------------------------ targets
let targets = null;
let W = 1, H = 1;

function makeTargets() {
  if (targets) {
    destroyRenderTarget(gl, targets.scene);
    destroyRenderTarget(gl, targets.b1);
    destroyRenderTarget(gl, targets.b2);
    destroyRenderTarget(gl, targets.b3);
    destroyRenderTarget(gl, targets.b4);
  }
  const qw = Math.max(1, Math.floor(W / 4));
  const qh = Math.max(1, Math.floor(H / 4));
  const ew = Math.max(1, Math.floor(W / 8));
  const eh = Math.max(1, Math.floor(H / 8));
  targets = {
    scene: createRenderTarget(gl, W, H, true, floatHDR),
    b1: createRenderTarget(gl, qw, qh, false, floatHDR),
    b2: createRenderTarget(gl, qw, qh, false, floatHDR),
    b3: createRenderTarget(gl, ew, eh, false, floatHDR),
    b4: createRenderTarget(gl, ew, eh, false, floatHDR),
  };
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.max(2, Math.floor(window.innerWidth * dpr));
  const h = Math.max(2, Math.floor(window.innerHeight * dpr));
  if (w === W && h === H && targets) return;
  W = w; H = h;
  canvas.width = W; canvas.height = H;
  cam.width = W; cam.height = H;
  makeTargets();
}

window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ interaction
let dragging = false;
let dragStart = null;
let launchStart = null;
let lastX = 0, lastY = 0;

function pointerNDC(e) {
  const rect = canvas.getBoundingClientRect();
  return [
    (e.clientX - rect.left) / rect.width * 2 - 1,
    1 - (e.clientY - rect.top) / rect.height * 2,
  ];
}

function planePoint(e) {
  const [nx, ny] = pointerNDC(e);
  return screenToPlane(nx, ny, cam.eye, cam.fwd, cam.right, cam.up, TAN_HALF_FOV, W / H, 0);
}

function launchVelocity(start, aim) {
  let vx = (aim[0] - start[0]) * 0.042;
  let vz = (aim[2] - start[2]) * 0.042;
  const mag = Math.hypot(vx, vz);
  const maxV = 0.68;
  if (mag > maxV) { vx *= maxV / mag; vz *= maxV / mag; }
  if (mag < 0.055) {
    // gentle tangential nudge so a short drag still yields a graceful orbit
    const { tan } = sandbox.orbitalBasis(start);
    const vc = sandbox.circularSpeed(Math.hypot(start[0], start[2])) * 0.85;
    vx = tan[0] * vc; vz = tan[2] * vc;
  }
  return [vx, 0.0, vz];
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  canvas.setPointerCapture(e.pointerId);
  dragging = true;
  lastX = e.clientX; lastY = e.clientY;
  canvas.classList.add('dragging');
  if (state.mode === 'slingshot') {
    canvas.classList.add('aiming');
    const p = planePoint(e);
    if (p) {
      const r = Math.hypot(p[0], p[2]);
      const clamped = r > 26 || r < 4.5
        ? [p[0] / r * Math.min(26, Math.max(4.5, r)), 0, p[2] / r * Math.min(26, Math.max(4.5, r))]
        : p;
      launchStart = clamped;
      dragStart = clamped;
      sandbox.updatePreview(launchStart, launchVelocity(launchStart, launchStart));
    } else {
      launchStart = null;
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  if (state.mode === 'orbit') {
    cam.tYaw -= dx * 0.0052;
    cam.tPitch = Math.max(-1.25, Math.min(1.25, cam.tPitch + dy * 0.0044));
  } else if (launchStart) {
    const p = planePoint(e);
    if (p) {
      dragStart = p;
      sandbox.updatePreview(launchStart, launchVelocity(launchStart, p));
    }
  }
});

function endDrag() {
  if (!dragging) return;
  if (state.mode === 'slingshot' && launchStart && dragStart) {
    const vel = launchVelocity(launchStart, dragStart);
    const s = sandbox.launchStar(state.starType, launchStart, vel);
    const d = Math.hypot(launchStart[0], launchStart[2]);
    if (d < s.roche * 1.4) sandbox.emitWave(0.55);
  }
  dragging = false;
  launchStart = null;
  dragStart = null;
  sandbox.clearPreview();
  canvas.classList.remove('dragging', 'aiming');
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.tDist = Math.max(7.0, Math.min(52.0, cam.tDist * Math.exp(e.deltaY * 0.0011)));
}, { passive: false });

// ------------------------------------------------------------------ UI wiring
const ui = document.getElementById('ui');
const hint = document.getElementById('hint');
const modeNote = document.getElementById('mode-note');
const dock = document.getElementById('dock');
const collapseBtn = document.getElementById('collapse-btn');

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-group button').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === mode));
  hint.textContent = mode === 'orbit'
    ? 'DRAG TO ORBIT  ·  SCROLL TO ZOOM'
    : 'DRAG TO AIM TRAJECTORY  ·  RELEASE TO LAUNCH';
  modeNote.textContent = mode === 'orbit'
    ? 'Drag anywhere to orbit the singularity'
    : 'Pull a glowing arc, release to slingshot a star';
}
document.getElementById('mode-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (b) setMode(b.dataset.mode);
});

document.getElementById('star-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-star]');
  if (!b) return;
  state.starType = b.dataset.star;
  document.querySelectorAll('#star-group button').forEach(x => x.classList.toggle('active', x === b));
});

document.getElementById('palette-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-palette]');
  if (!b) return;
  state.palette = parseInt(b.dataset.palette, 10);
  document.querySelectorAll('#palette-group button').forEach(x => x.classList.toggle('active', x === b));
});

document.querySelectorAll('[data-toggle]').forEach(btn => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.toggle;
    const on = !btn.classList.contains('on');
    btn.classList.toggle('on', on);
    if (key === 'grid') { state.grid = on; sandbox.gridEnabled = on; }
    else if (key === 'jets') state.jets = on ? 1 : 0;
    else if (key === 'doppler') state.doppler = on ? 1 : 0;
    else if (key === 'dilation') state.dilation = on;
  });
});

function bindSlider(id, outId, key) {
  const el = document.getElementById(id);
  const out = document.getElementById(outId);
  const apply = () => {
    state[key] = parseFloat(el.value);
    out.textContent = state[key].toFixed(2);
  };
  el.addEventListener('input', apply);
  apply();
}
bindSlider('sl-spin', 'out-spin', 'spin');
bindSlider('sl-temp', 'out-temp', 'temp');
bindSlider('sl-speed', 'out-speed', 'speed');

document.getElementById('preset-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-preset]');
  if (!b) return;
  state.preset = b.dataset.preset;
  sandbox.preset(state.preset);
});

document.getElementById('hide-ui').addEventListener('click', () => {
  state.uiHidden = true;
  ui.classList.add('hidden');
});
document.getElementById('restore-ui').addEventListener('click', () => {
  state.uiHidden = false;
  ui.classList.remove('hidden');
});
document.getElementById('dock-head').addEventListener('click', () => {
  dock.classList.toggle('collapsed');
  collapseBtn.textContent = dock.classList.contains('collapsed') ? '+' : '−';
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    state.uiHidden = !state.uiHidden;
    ui.classList.toggle('hidden', state.uiHidden);
  }
});

// ------------------------------------------------------------------ render helpers
function drawFullscreen(prog) {
  gl.bindVertexArray(emptyVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function bindTex(unit, tex, loc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(loc, unit);
}

let simTime = 0;
let lastNow = performance.now();

function frame(now) {
  const dtReal = Math.min((now - lastNow) / 1000, 0.05);
  lastNow = now;
  const timeScale = state.speed * (state.dilation ? 0.2 : 1.0);
  simTime += dtReal * timeScale;

  updateCamera(dtReal, now / 1000);
  sandbox.update(dtReal, state.speed, state.dilation, state.preset);

  // ---- pass 1: relativistic raymarch into HDR scene target
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
  gl.viewport(0, 0, W, H);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.depthMask(true);
  gl.clearColor(0, 0, 0, 1);
  gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.useProgram(rayProg);
  const u = rayProg.uniforms;
  gl.uniform2f(u('uResolution'), W, H);
  gl.uniform3fv(u('uCamPos'), cam.eye);
  gl.uniform3fv(u('uCamFwd'), cam.fwd);
  gl.uniform3fv(u('uCamRight'), cam.right);
  gl.uniform3fv(u('uCamUp'), cam.up);
  gl.uniform1f(u('uTanHalfFov'), TAN_HALF_FOV);
  gl.uniform1f(u('uAspect'), W / H);
  gl.uniform1f(u('uTime'), simTime);
  gl.uniform1f(u('uSpin'), state.spin);
  gl.uniform1f(u('uTemp'), state.temp);
  gl.uniform1f(u('uDoppler'), state.doppler);
  gl.uniform1i(u('uPalette'), state.palette);
  gl.uniform1f(u('uJets'), state.jets);
  gl.uniform1f(u('uJetSurge'), sandbox.jetSurge);
  gl.uniform1f(u('uFlare'), sandbox.flare);
  gl.uniform1f(u('uNear'), NEAR);
  gl.uniform1f(u('uFar'), FAR);
  drawFullscreen(rayProg);

  // ---- pass 2: perspective-matched 3D N-body overlay
  sandbox.render(cam);

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.depthMask(false);

  // ---- pass 3: bright extraction (quarter res)
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b1.fbo);
  gl.viewport(0, 0, targets.b1.width, targets.b1.height);
  gl.useProgram(brightProg);
  bindTex(0, targets.scene.tex, brightProg.uniforms('uTex'));
  gl.uniform2f(brightProg.uniforms('uTexel'), 1 / W, 1 / H);
  gl.uniform1f(brightProg.uniforms('uThreshold'), 1.05);
  drawFullscreen(brightProg);

  // ---- pass 4: quarter-res separable blur
  gl.useProgram(blurProg);
  const bl = blurProg.uniforms;
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b2.fbo);
  bindTex(0, targets.b1.tex, bl('uTex'));
  gl.uniform2f(bl('uDir'), 1.35 / targets.b1.width, 0);
  drawFullscreen(blurProg);

  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b1.fbo);
  bindTex(0, targets.b2.tex, bl('uTex'));
  gl.uniform2f(bl('uDir'), 0, 1.35 / targets.b1.height);
  drawFullscreen(blurProg);

  // ---- pass 5: eighth-res wide halo
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b3.fbo);
  gl.viewport(0, 0, targets.b3.width, targets.b3.height);
  bindTex(0, targets.b1.tex, bl('uTex'));
  gl.uniform2f(bl('uDir'), 0, 0);
  drawFullscreen(blurProg);

  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b4.fbo);
  bindTex(0, targets.b3.tex, bl('uTex'));
  gl.uniform2f(bl('uDir'), 1.8 / targets.b3.width, 0);
  drawFullscreen(blurProg);

  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b3.fbo);
  bindTex(0, targets.b4.tex, bl('uTex'));
  gl.uniform2f(bl('uDir'), 0, 1.8 / targets.b3.height);
  drawFullscreen(blurProg);

  // ---- pass 6: ACES filmic composite to screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.useProgram(compProg);
  const cu = compProg.uniforms;
  bindTex(0, targets.scene.tex, cu('uScene'));
  bindTex(1, targets.b1.tex, cu('uBloom1'));
  bindTex(2, targets.b3.tex, cu('uBloom2'));
  gl.uniform1f(cu('uExposure'), 0.92);
  drawFullscreen(compProg);
  gl.bindVertexArray(null);

  requestAnimationFrame(frame);
}

sandbox.intro();
requestAnimationFrame(frame);
