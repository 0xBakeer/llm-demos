// main.js — DOMINO CATHEDRAL bootstrap: wires physics, renderer, camera,
// input, UI, audio and particles into a fixed-timestep real-time loop.

import { PhysicsWorld } from './physics.js';
import { buildScene } from './scenes.js';
import { Renderer } from './renderer.js';
import { OrbitCamera } from './camera.js';
import { Particles } from './particles.js';
import { AudioFX } from './audio.js';
import { InputController } from './input.js';
import { UI } from './ui.js';
import { qRotate, clamp } from './math.js';

const canvas = document.getElementById('gl');
const errorEl = document.getElementById('error');

function showError(msg) {
  errorEl.hidden = false;
  errorEl.textContent = String(msg);
}
window.addEventListener('error', (e) => showError(e.message || e.error));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));

const state = {
  preset: 0,
  theme: 0,
  spacing: 1,
  gravity: 26,
  bullet: false,
  mode: 'orbit',
  sound: true,
};

let renderer = null;
let world = null;
let camera = null;
let particles = null;
let audio = null;
let ui = null;
let input = null;

let rippleQueue = [];
let pendingNudge = null;
let spacingTimer = null;
let lastDrawYaw = 0;
let drawRoleIdx = 0;
const DRAW_ROLES = ['IVORY', 'IVORY', 'GOLD', 'IVORY', 'COBALT', 'IVORY', 'EMERALD'];

const FIXED_DT = 1 / 90;
const tmpVec = [0, 0, 0];

// ---------------------------------------------------------------------------
// app actions (shared by UI and input)
// ---------------------------------------------------------------------------

const app = {
  ensureAudio() { if (audio) audio.ensure(); },
  getMode() { return state.mode; },

  setMode(m) {
    state.mode = m;
    if (ui) ui.setMode(m);
  },

  setPreset(i) {
    state.preset = i;
    loadPreset(i);
    if (ui) ui.setPreset(i);
  },

  setTheme(i) {
    state.theme = i;
    if (renderer) renderer.setTheme(i);
    if (ui) ui.setTheme(i);
  },

  setGravity(v) {
    state.gravity = v;
    if (world) world.gravity = v;
  },

  setSpacing(v) {
    state.spacing = v;
    if (spacingTimer) clearTimeout(spacingTimer);
    spacingTimer = setTimeout(() => {
      loadPreset(state.preset);
    }, 280);
  },

  trigger() {
    if (!world || world.rebuild) return;
    audio.ensure();
    const L = world.launcher;
    if (L) {
      world.launchSphere(L.origin, L.target, L.speed);
      particles.burst(L.origin[0], L.origin[1], L.origin[2], 14, 3, 0.5, 0.05, 1, 0.8, 0.4, 0.8, 2);
    }
    pendingNudge = { time: world.time + 1.6, body: world.initiator };
  },

  toggleBullet() {
    state.bullet = !state.bullet;
    if (ui) ui.setBullet(state.bullet);
  },

  rebuild() {
    if (!world || world.rebuild) return;
    world.startRebuild();
  },

  shockwave() {
    if (!world) return;
    audio.ensure();
    world.triggerShockwave(world.center);
  },

  toggleCine() {
    if (!camera) return;
    camera.cinematic = !camera.cinematic;
    if (ui) ui.setCine(camera.cinematic);
  },

  toggleSound() {
    state.sound = !state.sound;
    if (audio) { audio.ensure(); audio.setEnabled(state.sound); }
    if (ui) ui.setSound(state.sound);
  },

  nudgeBody(body, point, dir) {
    let dx = dir[0], dz = dir[2];
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) {
      const lz = qRotate([0, 0, 0], body.quat, [0, 0, 1]);
      dx = lz[0]; dz = lz[2];
    } else {
      dx /= len; dz /= len;
    }
    world.nudgeBody(body, [dx, 0, dz], 2.2);
    audio.ensure();
    audio.clack(0.8);
    particles.burst(point[0], point[1], point[2], 8, 2.2, 0.4, 0.04, 1, 0.75, 0.35, 0.8, 6);
  },

  drawPoint(point, lastPoint) {
    if (lastPoint) {
      const dx = point[0] - lastPoint[0];
      const dz = point[2] - lastPoint[2];
      if (dx * dx + dz * dz > 1e-4) lastDrawYaw = Math.atan2(dx, dz);
    }
    const role = DRAW_ROLES[drawRoleIdx++ % DRAW_ROLES.length];
    world.addDrawnDomino([point[0], point[1] + 0.34, point[2]], lastDrawYaw, role);
    audio.ensure();
    audio.clack(0.22);
  },

  tapGround(point) {
    let best = null;
    let bd = 1.6;
    for (const b of world.bodies) {
      if (b.kind !== 'domino' || b.fallen || b.removing) continue;
      const dx = b.pos[0] - point[0];
      const dz = b.pos[2] - point[2];
      const d = Math.hypot(dx, dz);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      const dir = qRotate([0, 0, 0], best.quat, [0, 0, 1]);
      world.nudgeBody(best, dir, 2.0);
      audio.ensure();
      audio.clack(0.7);
    }
  },

  launchAt(origin, target) {
    audio.ensure();
    world.launchSphere(origin.slice(), target.slice(), 26);
    particles.burst(origin[0], origin[1], origin[2], 10, 2.5, 0.4, 0.05, 1, 0.85, 0.5, 0.8, 2);
  },
};

// ---------------------------------------------------------------------------
// scene loading / resize / loop
// ---------------------------------------------------------------------------

function loadPreset(i) {
  const scene = buildScene(i, state.spacing);
  world.loadScene(scene);
  world.gravity = state.gravity;
  renderer.setScene(scene, state.theme);
  camera.setScene(scene.camera);
  particles.clear();
  rippleQueue = [];
  pendingNudge = null;
  lastDrawYaw = 0;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  canvas.width = w;
  canvas.height = h;
  renderer.resize(w, h);
}

function handleEvents() {
  for (const ev of world.drainEvents()) {
    switch (ev.type) {
      case 'fall': {
        const s = clamp(ev.speed * 0.25 + 0.5, 0.5, 1.3);
        rippleQueue.push({ pos: ev.pos, strength: s });
        audio.clack(clamp(ev.speed / 5, 0.15, 1));
        if (Math.random() < 0.3) {
          particles.spawn(
            ev.pos[0], ev.pos[1] + 0.2, ev.pos[2],
            (Math.random() - 0.5) * 0.6, 0.8 + Math.random(), (Math.random() - 0.5) * 0.6,
            0.5, 0.03, 1, 0.75, 0.35, 0.8, 4,
          );
        }
        break;
      }
      case 'impact': {
        audio.clack(clamp(ev.strength / 6, 0.2, 1));
        particles.burst(ev.pos[0], ev.pos[1], ev.pos[2], 6, 2.5, 0.35, 0.04, 1, 0.8, 0.5, 0.9, 6);
        break;
      }
      case 'shatter': {
        audio.crack();
        particles.burst(ev.pos[0], ev.pos[1], ev.pos[2], 50, 5, 1.2, 0.06, 0.7, 0.9, 1, 0.9, 7);
        rippleQueue.push({ pos: ev.pos, strength: 1.6 });
        break;
      }
      case 'launch': {
        audio.whoosh();
        break;
      }
      case 'shock': {
        audio.thud();
        rippleQueue.push({ pos: [ev.pos[0], 0.05, ev.pos[2]], strength: 2.2 });
        break;
      }
      case 'rebuildStart': {
        audio.shimmer();
        break;
      }
      default:
        break;
    }
  }
}

function spawnShockParticles() {
  for (const w of world.shockwaves) {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + world.time * 2;
      particles.spawn(
        w.center[0] + Math.cos(a) * w.r, 0.15, w.center[2] + Math.sin(a) * w.r,
        Math.cos(a) * 2, 1.5 + Math.random() * 2, Math.sin(a) * 2,
        0.5, 0.05, 1, 0.7, 0.3, 0.9, 3,
      );
    }
  }
}

let last = 0;
let acc = 0;

function loop(now) {
  requestAnimationFrame(loop);
  if (!last) last = now;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  const timeScale = state.bullet ? 0.18 : 1;
  acc += dt * timeScale;
  let steps = 0;
  while (acc >= FIXED_DT && steps < 6) {
    world.step(FIXED_DT);
    acc -= FIXED_DT;
    steps++;
  }
  if (steps >= 6) acc = 0;

  handleEvents();

  if (pendingNudge && world.time >= pendingNudge.time) {
    const b = pendingNudge.body;
    if (b && !b.removing && !b.fallen) {
      const dir = qRotate([0, 0, 0], b.quat, [0, 0, 1]);
      world.nudgeBody(b, dir, 2.0);
    }
    pendingNudge = null;
  }

  const wf = world.getWaveFront(tmpVec);
  if (wf) {
    camera.waveFront[0] = wf[0];
    camera.waveFront[1] = wf[1];
    camera.waveFront[2] = wf[2];
    camera.hasWaveFront = true;
  }
  camera.update(dt, canvas.width / canvas.height);
  particles.update(dt);
  spawnShockParticles();

  renderer.render({
    camera: { viewProj: camera.viewProj, pos: camera.pos, fov: camera.fov },
    world,
    time: now / 1000,
    dt,
    rippleEvents: rippleQueue,
    particles,
  });
  rippleQueue = [];
}

function onKey(e) {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  switch (e.key.toLowerCase()) {
    case 'h': if (ui) ui.toggleUI(); break;
    case ' ': e.preventDefault(); app.trigger(); break;
    case 'b': app.toggleBullet(); break;
    case 'r': app.rebuild(); break;
    case 'x': app.shockwave(); break;
    case 'c': app.toggleCine(); break;
    case '1': app.setMode('orbit'); break;
    case '2': app.setMode('draw'); break;
    case '3': app.setMode('launch'); break;
    default: break;
  }
}

function init() {
  renderer = new Renderer(canvas);
  world = new PhysicsWorld();
  camera = new OrbitCamera({});
  particles = new Particles();
  audio = new AudioFX();

  loadPreset(0);
  ui = new UI(app);
  ui.setSound(state.sound);
  ui.setPreset(0);
  ui.setTheme(0);
  ui.setMode(state.mode);
  input = new InputController(canvas, camera, world, app);

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', () => audio.ensure(), { once: true });

  requestAnimationFrame(loop);
}

try {
  init();
} catch (err) {
  showError((err && err.message) || err);
  if (window.console) console.error(err);
}
