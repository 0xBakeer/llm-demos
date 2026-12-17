// main.js — application entry: camera, input, slingshot launcher, main loop.

import { createRenderer, mat4Perspective, mat4LookAt, mat4Multiply } from './renderer.js';
import { Simulation } from './simulation.js';
import { initUI } from './ui.js';

const canvas = document.getElementById('scene');

const params = {
  mode: 'orbit',          // 'orbit' | 'slingshot'
  starType: 'blueGiant',  // launch payload
  spin: 0.55,             // spin / lensing slider
  diskTemp: 0.55,
  palette: 0,
  orbitalSpeed: 1.0,
  doppler: true,
  jets: true,
  grid: false,
  timeDilation: false,
};

const sim = new Simulation();

let renderer = null;
try {
  renderer = createRenderer(canvas);
} catch (err) {
  console.error(err);
  const div = document.createElement('div');
  div.className = 'fatal';
  div.textContent = 'EVENT HORIZON failed to initialize:\n\n' + err.message;
  document.body.appendChild(div);
  throw err;
}

// ------------------------------ camera -------------------------------------
const cam = {
  yaw: 0.85, pitch: 0.30, dist: 15.5,
  tYaw: 0.85, tPitch: 0.30, tDist: 15.5,
  fov: 50 * Math.PI / 180,
  pos: [0, 4.1, 13.3],
  forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0],
  view: new Float32Array(16),
  proj: new Float32Array(16),
  viewProj: new Float32Array(16),
  tanFov: Math.tan(25 * Math.PI / 180),
  aspect: 1,
};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 6.5); // damped orbit
  cam.yaw += (cam.tYaw - cam.yaw) * k;
  cam.pitch += (cam.tPitch - cam.pitch) * k;
  cam.dist += (cam.tDist - cam.dist) * k;

  const cp = Math.cos(cam.pitch);
  cam.pos[0] = cam.dist * cp * Math.sin(cam.yaw);
  cam.pos[1] = cam.dist * Math.sin(cam.pitch);
  cam.pos[2] = cam.dist * cp * Math.cos(cam.yaw);

  const l = Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]) || 1;
  cam.forward[0] = -cam.pos[0] / l;
  cam.forward[1] = -cam.pos[1] / l;
  cam.forward[2] = -cam.pos[2] / l;

  // right = normalize(cross(forward, worldUp))
  let rx = -cam.forward[2], ry = 0, rz = cam.forward[0];
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 1e-4) { rx = 1; ry = 0; rz = 0; rl = 1; }
  cam.right[0] = rx / rl; cam.right[1] = ry / rl; cam.right[2] = rz / rl;

  // up = cross(right, forward)
  cam.up[0] = cam.right[1] * cam.forward[2] - cam.right[2] * cam.forward[1];
  cam.up[1] = cam.right[2] * cam.forward[0] - cam.right[0] * cam.forward[2];
  cam.up[2] = cam.right[0] * cam.forward[1] - cam.right[1] * cam.forward[0];

  cam.aspect = canvas.width / Math.max(canvas.height, 1);
  mat4LookAt(cam.view, cam.pos, [0, 0, 0], cam.up);
  mat4Perspective(cam.proj, cam.fov, cam.aspect, 0.1, 400);
  mat4Multiply(cam.viewProj, cam.proj, cam.view);
}

// ------------------------------ UI wiring ----------------------------------
const ui = initUI(params, {
  onModeChange(mode) {
    document.body.classList.toggle('mode-slingshot', mode === 'slingshot');
    ui.setHint(mode === 'slingshot'
      ? 'Drag to aim & fling a star · Right-drag to orbit · H hides UI'
      : 'Drag to orbit · Scroll to zoom · H hides UI');
  },
  onPreset(name) {
    sim.preset(name);
    if (name === 'quiescent') {
      cam.tYaw = 0.85; cam.tPitch = 0.30; cam.tDist = 14.0;
      ui.setOrbitalSpeed(0.6);
    } else if (name === 'storm') {
      ui.setOrbitalSpeed(1.4);
    }
  },
  onHideUI(hidden) { ui.setHidden(hidden); },
});
ui.setHint('Drag to orbit · Scroll to zoom · H hides UI');

// ------------------------------ input --------------------------------------
const pointer = { down: false, button: -1, x: 0, y: 0 };
let aim = null; // { start:[x,y,z], current:[x,y,z] }
let lastInteraction = performance.now();
const LAUNCH = 0.05; // drag world-distance -> initial velocity

function userActive() { lastInteraction = performance.now(); }

// Unproject a screen point onto the plane through the black hole that faces
// the camera; clamp the result to a sane launch radius.
function screenToPlane(cx, cy) {
  const rect = canvas.getBoundingClientRect();
  const ndcX = ((cx - rect.left) / rect.width) * 2 - 1;
  const ndcY = 1 - ((cy - rect.top) / rect.height) * 2;
  const aspect = rect.width / Math.max(rect.height, 1);
  const tx = ndcX * cam.tanFov * aspect;
  const ty = ndcY * cam.tanFov;
  let dx = cam.forward[0] + cam.right[0] * tx + cam.up[0] * ty;
  let dy = cam.forward[1] + cam.right[1] * tx + cam.up[1] * ty;
  let dz = cam.forward[2] + cam.right[2] * tx + cam.up[2] * ty;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;

  const denom = dx * cam.forward[0] + dy * cam.forward[1] + dz * cam.forward[2];
  if (Math.abs(denom) < 1e-4) return null;
  const t = -(cam.pos[0] * cam.forward[0] + cam.pos[1] * cam.forward[1] + cam.pos[2] * cam.forward[2]) / denom;
  if (t < 0) return null;

  const p = [cam.pos[0] + dx * t, cam.pos[1] + dy * t, cam.pos[2] + dz * t];
  const r = Math.hypot(p[0], p[1], p[2]);
  if (r < 2.2) {
    const s = 2.2 / (r || 1e-3);
    p[0] *= s; p[1] *= s; p[2] *= s;
  } else if (r > 38) {
    const s = 38 / r;
    p[0] *= s; p[1] *= s; p[2] *= s;
  }
  return p;
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointer.down = true;
  pointer.button = e.button;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  canvas.classList.add('dragging');
  userActive();
  if (e.button === 0 && params.mode === 'slingshot') {
    const p = screenToPlane(e.clientX, e.clientY);
    if (p) aim = { start: p, current: p.slice() };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointer.down) return;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  userActive();
  const orbiting = pointer.button === 2 || (pointer.button === 0 && params.mode === 'orbit');
  if (orbiting) {
    cam.tYaw -= dx * 0.005;
    cam.tPitch = clamp(cam.tPitch + dy * 0.004, -1.45, 1.45);
  } else if (aim && pointer.button === 0) {
    const p = screenToPlane(e.clientX, e.clientY);
    if (p) aim.current = p;
  }
});

function endPointer() {
  if (pointer.down && aim && pointer.button === 0) {
    const vel = [
      (aim.current[0] - aim.start[0]) * LAUNCH,
      (aim.current[1] - aim.start[1]) * LAUNCH,
      (aim.current[2] - aim.start[2]) * LAUNCH,
    ];
    const speed = Math.hypot(vel[0], vel[1], vel[2]);
    if (speed > 0.02) {
      const s = Math.min(speed, 0.85) / speed;
      sim.launchStar(params.starType, aim.start, [vel[0] * s, vel[1] * s, vel[2] * s]);
    }
  }
  aim = null;
  pointer.down = false;
  canvas.classList.remove('dragging');
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.tDist = clamp(cam.tDist * Math.exp(e.deltaY * 0.0012), 5.5, 42);
  userActive();
}, { passive: false });

// ------------------------------ main loop ----------------------------------
const arcState = { active: false, data: sim._arcBuf, count: 0 };
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  renderer.resize();

  // simulation clock: orbital-speed slider x base rate, optional 0.2x slow-mo
  const simDt = Math.min(dt * (params.timeDilation ? 0.2 : 1.0) * params.orbitalSpeed * 10.0, 0.5);
  sim.update(simDt, params);

  // gentle cinematic drift when the user has been idle
  if (!pointer.down && now - lastInteraction > 6000 && params.mode === 'orbit') {
    cam.tYaw += dt * 0.02;
  }
  updateCamera(dt);

  // slingshot trajectory preview
  if (aim) {
    const vel = [
      (aim.current[0] - aim.start[0]) * LAUNCH,
      (aim.current[1] - aim.start[1]) * LAUNCH,
      (aim.current[2] - aim.start[2]) * LAUNCH,
    ];
    arcState.count = sim.predictTrajectory(aim.start, vel, params.spin);
    arcState.active = arcState.count > 1;
  } else {
    arcState.active = false;
  }

  renderer.render({ cam, sim, params, arc: arcState });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
