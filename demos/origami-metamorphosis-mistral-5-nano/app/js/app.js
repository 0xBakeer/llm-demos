// app.js — ORIGAMI METAMORPHOSIS
// State, themes, camera, input, UI dock wiring and the real-time frame loop.

import { V3, clamp } from './math.js';
import {
  buildMiura, buildWaterbomb, buildSaddle, buildCranes, Flock, MeshBuilder,
} from './origami.js';
import { createRenderer } from './renderer.js';

// ------------------------------------------------------------- themes
const THEMES = {
  kintsugi: {
    label: 'Kintsugi Ivory & Gold',
    accent: '#b8860b',
    clearColor: [0.86, 0.81, 0.72],
    sunDir: V3.norm([-0.55, 1.0, 0.38]),
    sunColor: [1.05, 0.98, 0.85],
    skyColor: [0.78, 0.82, 0.90],
    groundColor: [0.42, 0.36, 0.29],
    floorColor: [0.72, 0.66, 0.56],
    wallColor: [0.78, 0.72, 0.63],
    woodColor: [0.42, 0.30, 0.20],
    frontColor: [0.97, 0.94, 0.87],
    backColor: [0.86, 0.69, 0.32],
    foilColor: [1.0, 0.83, 0.38],
    foilAmount: 0.85,
    subtleLine: [0.52, 0.42, 0.28],
    dustColor: [1.0, 0.90, 0.70],
    beamColor: [1.0, 0.86, 0.58],
  },
  washi: {
    label: 'Vermilion & Indigo Washi',
    accent: '#2b3a67',
    clearColor: [0.82, 0.84, 0.87],
    sunDir: V3.norm([-0.45, 1.0, 0.30]),
    sunColor: [1.02, 0.99, 0.94],
    skyColor: [0.74, 0.81, 0.92],
    groundColor: [0.38, 0.40, 0.44],
    floorColor: [0.70, 0.70, 0.68],
    wallColor: [0.80, 0.81, 0.82],
    woodColor: [0.28, 0.30, 0.36],
    frontColor: [0.97, 0.96, 0.93],
    backColor: [0.15, 0.19, 0.44],
    foilColor: [0.78, 0.18, 0.12],
    foilAmount: 0.55,
    subtleLine: [0.34, 0.34, 0.40],
    dustColor: [0.95, 0.96, 1.0],
    beamColor: [0.90, 0.95, 1.0],
  },
  obsidian: {
    label: 'Obsidian & Silver Foil',
    accent: '#7fb6d9',
    clearColor: [0.05, 0.06, 0.09],
    sunDir: V3.norm([-0.40, 1.0, 0.50]),
    sunColor: [1.30, 1.40, 1.55],
    skyColor: [0.15, 0.19, 0.29],
    groundColor: [0.05, 0.06, 0.09],
    floorColor: [0.14, 0.15, 0.18],
    wallColor: [0.11, 0.12, 0.15],
    woodColor: [0.05, 0.05, 0.06],
    frontColor: [0.27, 0.29, 0.33],
    backColor: [0.62, 0.67, 0.74],
    foilColor: [0.55, 0.85, 1.0],
    foilAmount: 0.70,
    subtleLine: [0.24, 0.29, 0.37],
    dustColor: [0.70, 0.85, 1.0],
    beamColor: [0.50, 0.70, 1.0],
  },
};

// ------------------------------------------------------------- state
const state = {
  mode: 'miura',
  theme: 'kintsugi',
  fold: 0.62,
  wind: 0.4,
  tempo: 0.5,
  breathe: true,
  blueprint: false,
  uiHidden: false,
  time: 0,
  pointer: { active: false, x: 0, y: 0, pos: [0, 3, 0], sigma: 2.2 },
  wave: { active: false, pos: [0, 3, 0], t0: -100, amp: 0 },
  burst: { amp: 0, pos: [0, 3, 0], t0: -100 },
  craneMode: 'grid', // grid | flying | regrouping
};

const cam = {
  yaw: 0.55, pitch: 0.42, dist: 14,
  yawT: 0.55, pitchT: 0.42, distT: 14,
  target: [0, 4.0, 0],
  lastInput: -10,
};

// ------------------------------------------------------------- boot
const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = createRenderer(canvas);
} catch (err) {
  document.getElementById('fatal').style.display = 'flex';
  document.getElementById('fatal').textContent = String(err.message || err);
  throw err;
}

// ------------------------------------------------------------- flock
const flock = new Flock(120);
const LATTICE_COLS = 12, LATTICE_ROWS = 10;
flock.items.forEach((c, i) => {
  const col = i % LATTICE_COLS, row = Math.floor(i / LATTICE_COLS);
  const x = (col - (LATTICE_COLS - 1) / 2) * 1.6;
  const z = (row - (LATTICE_ROWS - 1) / 2) * 1.6;
  c.home = [x, 3.8 + 0.25 * Math.sin(col * 0.9 + row * 0.7), z];
  c.pos = [...c.home];
  c.vel = [0, 0, 0];
  c.fold = 0;
  c.yaw = Math.random() * Math.PI * 2;
});

// ------------------------------------------------------------- input
const drag = { active: false, moved: 0, x: 0, y: 0, t0: 0 };

canvas.addEventListener('pointerdown', (e) => {
  drag.active = true; drag.moved = 0; drag.x = e.clientX; drag.y = e.clientY; drag.t0 = performance.now();
  canvas.setPointerCapture(e.pointerId);
  state.pointer.active = true;
  state.pointer.x = e.clientX; state.pointer.y = e.clientY;
  cam.lastInput = state.time;
});
canvas.addEventListener('pointermove', (e) => {
  state.pointer.active = true;
  state.pointer.x = e.clientX; state.pointer.y = e.clientY;
  if (drag.active) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    cam.yawT -= dx * 0.005;
    cam.pitchT = clamp(cam.pitchT + dy * 0.005, -0.15, 1.35);
    cam.lastInput = state.time;
  }
});
canvas.addEventListener('pointerup', (e) => {
  const dt = performance.now() - drag.t0;
  if (drag.active && drag.moved < 6 && dt < 450) triggerPulse();
  drag.active = false;
});
canvas.addEventListener('pointerleave', () => { state.pointer.active = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.distT = clamp(cam.distT * (1 + e.deltaY * 0.0012), 6.5, 32);
  cam.lastInput = state.time;
}, { passive: false });

function triggerPulse() {
  const p = state.pointer.pos;
  state.wave.active = true;
  state.wave.pos = [...p];
  state.wave.t0 = state.time;
  state.wave.amp = 0.30 + state.wind * 0.45;
  state.burst.amp = 1;
  state.burst.pos = [...p];
  state.burst.t0 = state.time;
  if (state.mode === 'crane' && state.craneMode === 'grid') releaseFlock(true);
}

// ------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
const modeButtons = [...document.querySelectorAll('#modes button')];
const themeButtons = [...document.querySelectorAll('#themes button')];

function setMode(mode) {
  state.mode = mode;
  modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  const dists = { miura: 14, crane: 16, waterbomb: 12.5, saddle: 12 };
  const pitches = { miura: 0.42, crane: 0.22, waterbomb: 0.35, saddle: 0.58 };
  cam.distT = dists[mode] || 14;
  cam.pitchT = pitches[mode] || 0.42;
  if (mode !== 'crane') {
    state.craneMode = 'grid';
    $('release').textContent = 'Release Flock';
    $('release').classList.remove('active');
  }
  if (mode === 'crane') {
    state.craneMode = 'grid';
    flock.items.forEach((c) => { c.fold = 0; c.pos = [...c.home]; c.vel = [0, 0, 0]; });
    $('release').textContent = 'Release Flock';
    $('release').classList.remove('active');
  }
}
function setTheme(name) {
  state.theme = name;
  themeButtons.forEach((b) => b.classList.toggle('active', b.dataset.theme === name));
  document.documentElement.style.setProperty('--accent', THEMES[name].accent);
  document.body.dataset.theme = name;
}
modeButtons.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
themeButtons.forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.theme)));

$('fold').addEventListener('input', (e) => {
  state.fold = e.target.value / 100;
  $('foldOut').textContent = e.target.value + '%';
});
$('wind').addEventListener('input', (e) => {
  state.wind = e.target.value / 100;
  $('windOut').textContent = e.target.value + '%';
});
$('tempo').addEventListener('input', (e) => {
  state.tempo = e.target.value / 100;
  $('tempoOut').textContent = e.target.value + '%';
});
$('breathe').addEventListener('click', (e) => {
  state.breathe = !state.breathe;
  e.currentTarget.classList.toggle('active', state.breathe);
});
$('blueprint').addEventListener('click', (e) => {
  state.blueprint = !state.blueprint;
  e.currentTarget.classList.toggle('active', state.blueprint);
});
$('pulse').addEventListener('click', triggerPulse);

function releaseFlock(force) {
  if (state.mode !== 'crane') setMode('crane');
  const wantFly = force ? true : state.craneMode !== 'flying';
  if (wantFly) {
    state.craneMode = 'flying';
    flock.items.forEach((c) => {
      c.vel = [(Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2];
    });
    $('release').textContent = 'Regroup Flock';
    $('release').classList.add('active');
  } else {
    state.craneMode = 'regrouping';
    $('release').textContent = 'Release Flock';
    $('release').classList.remove('active');
  }
}
$('release').addEventListener('click', () => releaseFlock(false));

function setUIHidden(hidden) {
  state.uiHidden = hidden;
  document.body.classList.toggle('ui-hidden', hidden);
  $('showUI').hidden = !hidden;
}
$('hideUI').addEventListener('click', () => setUIHidden(true));
$('showUI').addEventListener('click', () => setUIHidden(false));
$('dockToggle').addEventListener('click', () => {
  document.getElementById('dock').classList.toggle('collapsed');
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === '1') setMode('miura');
  else if (k === '2') setMode('crane');
  else if (k === '3') setMode('waterbomb');
  else if (k === '4') setMode('saddle');
  else if (k === 'b') $('blueprint').click();
  else if (k === 'h') setUIHidden(!state.uiHidden);
  else if (k === ' ') { e.preventDefault(); triggerPulse(); }
  else if (k === 'f') releaseFlock(false);
});

// ------------------------------------------------------------- camera
function updateCamera(dt) {
  const k = Math.min(1, dt * 7);
  cam.yaw += (cam.yawT - cam.yaw) * k;
  cam.pitch += (cam.pitchT - cam.pitch) * k;
  cam.dist += (cam.distT - cam.dist) * k;
  const idle = state.time - cam.lastInput > 3.5;
  const swayYaw = idle ? Math.sin(state.time * 0.13) * 0.06 : 0;
  const swayPitch = idle ? Math.sin(state.time * 0.17 + 1.3) * 0.025 : 0;
  const yaw = cam.yaw + swayYaw, pitch = cam.pitch + swayPitch;
  const cp = Math.cos(pitch);
  const eye = [
    cam.target[0] + cam.dist * cp * Math.sin(yaw),
    cam.target[1] + cam.dist * Math.sin(pitch),
    cam.target[2] + cam.dist * cp * Math.cos(yaw),
  ];
  return { eye, target: cam.target, fov: 52 * Math.PI / 180 };
}

// pointer ray -> world point near the sculpture centre
function updatePointerWorld(camera) {
  if (!state.pointer.active) return;
  const rect = canvas.getBoundingClientRect();
  const ndcX = (state.pointer.x / rect.width) * 2 - 1;
  const ndcY = 1 - (state.pointer.y / rect.height) * 2;
  const fwd = V3.norm(V3.sub(camera.target, camera.eye));
  const right = V3.norm(V3.cross(fwd, [0, 1, 0]));
  const up = V3.cross(right, fwd);
  const tanF = Math.tan(camera.fov / 2);
  const aspect = rect.width / rect.height;
  const dir = V3.norm(V3.add(fwd, V3.add(
    V3.scale(right, ndcX * tanF * aspect),
    V3.scale(up, ndcY * tanF),
  )));
  const t = V3.dot(V3.sub(camera.target, camera.eye), dir);
  state.pointer.pos = V3.add(camera.eye, V3.scale(dir, Math.max(t, 1)));
  state.pointer.sigma = 1.6 + cam.dist * 0.06;
}

// ------------------------------------------------------------- scene
const MIURA_XFORM = (() => {
  // tilt the canopy slightly for a sweeping pavilion look
  const cy = Math.cos(0.18), sy = Math.sin(0.18);
  const cx = Math.cos(-0.10), sx = Math.sin(-0.10);
  const m = new Float32Array(16);
  // R = Rx * Ry (column-major)
  m[0] = cy; m[1] = sx * sy; m[2] = -cx * sy; m[3] = 0;
  m[4] = 0; m[5] = cx; m[6] = sx; m[7] = 0;
  m[8] = sy; m[9] = -sx * cy; m[10] = cx * cy; m[11] = 0;
  m[12] = 0; m[13] = 4.6; m[14] = 0; m[15] = 1;
  return m;
})();
const DOME_XFORM = (() => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[13] = 0.0;
  return m;
})();
const SADDLE_XFORM = (() => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[13] = 3.4;
  return m;
})();

function effectivePhase() {
  const breathe = state.breathe ? 0.08 * Math.sin(state.time * 0.5 * (0.4 + state.tempo)) : 0;
  return clamp(state.fold + breathe, 0, 1);
}

function buildScene(dt, camEye) {
  const phase = effectivePhase();
  const common = {
    phase, time: state.time, tempo: state.tempo, wind: state.wind * 0.9,
    pointer: state.pointer.active ? state.pointer : null,
    wave: state.wave.active ? state.wave : null,
  };
  let mesh = null;
  if (state.mode === 'miura') {
    mesh = buildMiura({
      ...common, beta: 60 * Math.PI / 180, cols: 22, rows: 14,
      W: 2, S: 2, xform: MIURA_XFORM,
    });
  } else if (state.mode === 'waterbomb') {
    mesh = buildWaterbomb({ ...common, xform: DOME_XFORM });
  } else if (state.mode === 'saddle') {
    mesh = buildSaddle({ ...common, xform: SADDLE_XFORM });
  } else if (state.mode === 'crane') {
    // crane state machine
    if (state.craneMode === 'flying') {
      flock.update(dt, state.time, state.pointer.active ? state.pointer : null,
        state.burst, true, camEye);
      flock.items.forEach((c) => { c.fold = 1; });
    } else if (state.craneMode === 'regrouping') {
      flock.update(dt, state.time, state.pointer.active ? state.pointer : null,
        state.burst, false, camEye);
      let settled = true;
      for (const c of flock.items) {
        if (V3.len(V3.sub(c.pos, c.home)) > 0.45) { settled = false; break; }
      }
      if (settled) {
        state.craneMode = 'grid';
        flock.items.forEach((c) => { c.pos = [...c.home]; c.vel = [0, 0, 0]; });
      }
      for (const c of flock.items) {
        const d = V3.len(V3.sub(c.pos, c.home));
        c.fold = clamp(1 - d * 1.6, 0, 1);
      }
    } else {
      // grid: cranes hover as folding squares in choreographed waves
      const center = [0, 3.8, 0];
      const sway = 0.35 + 0.25 * Math.sin(state.time * 0.25);
      for (const c of flock.items) {
        const bob = 0.12 * Math.sin(state.time * 1.1 + c.home[0] * 0.8 + c.home[2] * 0.6);
        c.pos = [c.home[0], c.home[1] + bob, c.home[2]];
        c.vel = [0, 0, 0];
        const yawQ = [0, Math.sin(sway / 2), 0, Math.cos(sway / 2)];
        c.quat = yawQ;
        const d = V3.len(V3.sub(c.pos, center));
        const wave = 0.35 * Math.sin(state.time * 0.7 - d * 0.5);
        c.fold = clamp(0.92 + wave + (state.fold - 0.5) * 0.8, 0, 1);
        c.flap = 0;
      }
    }
    const mb = new MeshBuilder();
    buildCranes(flock.items, mb, state.time);
    mesh = mb.build();
    mesh.lines = { positions: new Float32Array(0), colors: new Float32Array(0), count: 0 };
  }
  return mesh;
}

// ------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt * (0.35 + state.tempo * 1.3);

  const camera = updateCamera(dt);
  updatePointerWorld(camera);

  // decay wave / burst envelopes
  if (state.wave.active && state.time - state.wave.t0 > 6) state.wave.active = false;
  state.burst.amp = Math.max(0, state.burst.amp - dt * 0.8);

  const mesh = buildScene(dt, camera.eye);
  renderer.render({
    camera,
    theme: THEMES[state.theme],
    paper: mesh,
    lines: mesh ? mesh.lines : null,
    blueprint: state.blueprint,
    time: state.time,
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// initial UI sync
setTheme('kintsugi');
setMode('miura');
$('foldOut').textContent = Math.round(state.fold * 100) + '%';
$('windOut').textContent = Math.round(state.wind * 100) + '%';
$('tempoOut').textContent = Math.round(state.tempo * 100) + '%';
