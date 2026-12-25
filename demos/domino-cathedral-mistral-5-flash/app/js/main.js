// main.js — entry point: owns state, input, the frame loop, and glues
// renderer + physics + scenes + camera + audio + UI together.

import { V, Q, clamp } from './math.js';
import { Renderer } from './renderer.js';
import { World, MAT } from './physics.js';
import { buildScene } from './scenes.js';
import { THEMES } from './themes.js';
import { OrbitCamera } from './camera.js';
import { AudioFX } from './audio.js';
import { initUI } from './ui.js';

const canvas = document.getElementById('scene');

const state = {
  preset: 'spiral',
  theme: 'marble',
  mode: 'orbit',
  bullet: false,
  cinematic: false,
  muted: false,
  gravity: 1,
  spacing: 1,
  uiHidden: false,
};

let renderer = null;
let world = null;
let camera = null;
let audio = null;
let ui = null;
let scene = null;
let decals = [];
let timeScale = 1;
let mandalaProgress = 0;
let shockCooldown = 0;
let lastTime = performance.now();
let elapsed = 0;
let pointer = null;

const theme = () => THEMES[state.theme];
const palette = (mat) => theme().palette[mat] || theme().palette[0];

function showFatal(msg) {
  const div = document.createElement('div');
  div.id = 'fatal';
  div.textContent = 'DOMINO CATHEDRAL could not start: ' + msg;
  document.body.appendChild(div);
}

function rebuildWorld() {
  scene = buildScene(state.preset, { spacing: state.spacing });
  world.load(scene);
  renderer.clearLights();
  renderer.ripples.length = 0;
  camera.setFromScene(scene.camera);
  mandalaProgress = 0;
  decals = buildDecals();
}

function buildDecals() {
  const out = [];
  for (const p of scene.platforms) {
    if (p.top <= 0.05) continue;
    if (p.shape === 'cyl') {
      out.push({ y: p.top + 0.015, center: [p.x, p.z], radius: p.r });
    } else if (p.shape === 'box') {
      out.push({ y: p.top + 0.015, center: [p.x, p.z], half: [p.hx, p.hz], rot: p.rotY || 0 });
    }
  }
  return out;
}

// ---------- actions ----------
function doTrigger() {
  audio.ensure();
  world.trigger();
}
function toggleBullet() {
  state.bullet = !state.bullet;
  ui.setBullet(state.bullet);
}
function doRebuild() {
  world.rebuild();
}
function doShock() {
  if (shockCooldown > 0) return;
  shockCooldown = 0.9;
  audio.ensure();
  world.shockwave();
}
function toggleCinematic() {
  state.cinematic = !state.cinematic;
  ui.setCinematic(state.cinematic);
}
function toggleSound() {
  state.muted = !state.muted;
  audio.setMuted(state.muted);
  ui.setSound(state.muted);
}
function toggleUI() {
  state.uiHidden = !state.uiHidden;
  ui.setHidden(state.uiHidden);
}
function setPreset(id) {
  if (state.preset === id) return;
  state.preset = id;
  ui.setPreset(id);
  rebuildWorld();
}
function setTheme(id) {
  state.theme = id;
  ui.setTheme(id);
}
function setMode(m) {
  state.mode = m;
  ui.setMode(m);
  canvas.style.cursor = m === 'orbit' ? 'grab' : 'crosshair';
}

// ---------- events from physics ----------
function handleEvents() {
  const events = world.events;
  for (const ev of events) {
    switch (ev.t) {
      case 'clack':
        audio.clack(ev.s, camera.panFor(ev.x, ev.z), ev.m);
        break;
      case 'fall':
        renderer.addLight(ev.x, ev.y, ev.z, 0.5);
        renderer.addRipple(ev.x, ev.y, ev.z);
        if (Math.random() < 0.25) {
          world.spawnSparkle(ev.x, ev.y + 0.9, ev.z, 1.1, [1.0, 0.8, 0.4]);
        }
        break;
      case 'shatter':
        audio.shatter(camera.panFor(ev.x, ev.z));
        renderer.addRipple(ev.x, ev.y, ev.z);
        renderer.addRipple(ev.x, ev.y, ev.z);
        break;
      case 'shock':
        renderer.addRipple(ev.x, 0.2, ev.z);
        renderer.addRipple(ev.x, 0.2, ev.z);
        renderer.addRipple(ev.x, 0.2, ev.z);
        break;
      case 'whoosh':
        audio.whoosh();
        break;
      case 'burst':
        audio.whoosh();
        audio.shatter(camera.panFor(ev.x, ev.z));
        renderer.addRipple(ev.x, 0.3, ev.z);
        renderer.addRipple(ev.x, 0.3, ev.z);
        break;
      case 'rebuilt':
        renderer.clearLights();
        audio.rebuild();
        break;
      default:
        break;
    }
  }
  events.length = 0;
}

// ---------- instance building ----------
function pushMat(geo, pos, quat, scale, mat, extraGlow, glassOverride) {
  const p = palette(mat);
  const glass = glassOverride !== undefined ? glassOverride : p.flag === 3;
  renderer.push(geo, pos, quat, scale, p.c, [p.spec, p.shin, p.glow + (extraGlow || 0), p.flag], glass);
}

function buildInstances() {
  renderer.beginFrame();
  for (const s of scene.statics) {
    pushMat(s.geo, s.pos, s.quat, s.scale, s.mat, 0, s.glass);
  }
  for (const d of world.dominoes) {
    const tr = world.dominoRenderTransform(d);
    if (!tr) continue;
    const glow = d.state === 'fallen' || d.state === 'fallenFree' ? 0.16 : 0;
    pushMat('domino', tr.pos, tr.quat, [d.w, d.h, d.d], d.mat, glow);
  }
  for (const s of world.spheres) {
    const sc = s.radius * (s.scale === undefined ? 1 : s.scale);
    if (sc <= 0.001) continue;
    pushMat('sphere', s.pos, s.quat, [sc, sc, sc], s.mat, 0);
  }
  for (const p of world.pendulums) {
    const bob = world.pendulumBob(p);
    const mid = [(p.anchor[0] + bob[0]) / 2, (p.anchor[1] + bob[1]) / 2, (p.anchor[2] + bob[2]) / 2];
    const armVec = V.sub(bob, p.anchor);
    const len = V.len(armVec);
    const q = Q.fromTo([0, 1, 0], V.norm(armVec));
    pushMat('cyl', mid, q, [0.05, len, 0.05], MAT.GOLD, 0);
    pushMat('sphere', bob, Q.ident(), [p.bobR, p.bobR, p.bobR], p.mat, 0);
    pushMat('sphere', p.anchor, Q.ident(), [0.09, 0.09, 0.09], MAT.GOLD, 0);
  }
  for (const L of world.levers) {
    const axis = V.norm(V.cross([0, 1, 0], L.dir));
    const qA = Q.fromAxisAngle(axis, L.angle);
    const qYaw = Q.fromYaw(Math.atan2(-L.dir[2], L.dir[0]));
    const q = Q.mul(qA, qYaw);
    const center = V.add(L.pos, Q.rotate(q, [0, L.thick / 2, 0]));
    pushMat('box', center, q, [L.length, L.thick, L.width], MAT.GOLD, 0);
    if (L.counterWeight) {
      const cw = V.add(L.pos, Q.rotate(q, [L.counterWeight.t, L.thick / 2 + 0.14, 0]));
      pushMat('sphere', cw, Q.ident(), [0.17, 0.17, 0.17], MAT.GOLD, 0);
    }
  }
  for (const p of world.pillars) {
    if (p.state === 'gone') continue;
    const s = p.scale || 1;
    if (s <= 0.01) continue;
    pushMat('cyl', [p.pos[0], p.pos[1] + (p.height * s) / 2, p.pos[2]], Q.ident(),
      [p.radius * 2 * s, p.height * s, p.radius * 2 * s], p.mat, 0.1, true);
  }
  for (const sh of world.shards) {
    const s = sh.size * Math.max(0, sh.scale);
    if (s <= 0.005) continue;
    pushMat('tetra', sh.pos, sh.quat, [s, s, s], sh.mat, 0.15, true);
  }
  for (const pt of world.particles) {
    const life = 1 - pt.life / pt.maxLife;
    renderer.pushParticle(pt.pos, pt.size * (0.4 + 0.6 * life), pt.color, life * pt.alpha);
  }
}

// ---------- frame loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dtRaw = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  elapsed += dtRaw;
  const target = state.bullet ? 0.18 : 1;
  timeScale += (target - timeScale) * Math.min(1, dtRaw * 4);
  world.gravity = 9.81 * state.gravity;
  world.chainSpeed = clamp(1.35 - 0.3 * state.spacing, 0.7, 1.25);
  world.step(dtRaw * timeScale);
  if (shockCooldown > 0) shockCooldown -= dtRaw;
  const wave = world.waveFront();
  camera.update(dtRaw, wave, state.cinematic);
  handleEvents();
  const st = world.stats();
  mandalaProgress += (st.fallenFraction - mandalaProgress) * Math.min(1, dtRaw * 2.5);
  buildInstances();
  const th = theme();
  const env = {
    time: elapsed,
    sunDir: th.sunDir,
    sunColor: th.sunColor,
    sunI: th.sunI * (1 + 0.03 * Math.sin(elapsed * 0.7)),
    skyZenith: th.skyZenith,
    skyHorizon: th.skyHorizon,
    ambSky: th.ambSky,
    ambGround: th.ambGround,
    ambI: th.ambI,
    fogColor: th.fogColor,
    fogDensity: th.fogDensity,
    floorBase: th.floorBase,
    floorVein: th.floorVein,
    gold: th.gold,
    rippleColor: th.rippleColor,
    mandalaCenter: scene.mandala.center,
    mandalaRadius: scene.mandala.radius,
    mandalaProgress,
    decals,
    shadowCenter: [scene.arenaCenter[0], 0, scene.arenaCenter[1]],
    shadowRadius: 32,
  };
  renderer.render(camera, env);
}

// ---------- input ----------
function ndcFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  return [
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -(((e.clientY - rect.top) / rect.height) * 2 - 1),
  ];
}

function fireSphere(ndc) {
  const aspect = canvas.width / canvas.height;
  const ray = camera.ray(ndc[0], ndc[1], aspect);
  const hit = world.pick(ray);
  const target = hit ? hit.point : V.add(ray.origin, V.scale(ray.dir, 40));
  const dir = V.norm(V.sub(target, ray.origin));
  const spawn = V.add(ray.origin, V.scale(dir, 0.9));
  world.spawnSphere(spawn, V.scale(dir, 26), { radius: 0.2, player: true });
  audio.whoosh();
}

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  if (pointer) return;
  const ndc = ndcFromEvent(e);
  pointer = {
    id: e.pointerId, x: e.clientX, y: e.clientY,
    button: e.button, moved: 0, drawing: false, lastDraw: null,
  };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  if (e.button === 0 && state.mode === 'launch') {
    fireSphere(ndc);
  } else if (e.button === 0 && state.mode === 'draw') {
    pointer.drawing = true;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointer || e.pointerId !== pointer.id) return;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.moved += Math.abs(dx) + Math.abs(dy);
  const orbiting = pointer.button === 2 || pointer.button === 1 || (pointer.button === 0 && state.mode === 'orbit');
  if (orbiting) {
    camera.orbit(dx, dy);
  } else if (pointer.drawing && pointer.moved > 6) {
    const ndc = ndcFromEvent(e);
    const aspect = canvas.width / canvas.height;
    const ray = camera.ray(ndc[0], ndc[1], aspect);
    const hit = world.pick(ray);
    if (hit && hit.type === 'floor') {
      const pt = hit.point;
      if (!pointer.lastDraw) {
        pointer.lastDraw = pt;
      } else {
        const ddx = pt[0] - pointer.lastDraw[0];
        const ddz = pt[2] - pointer.lastDraw[2];
        if (Math.hypot(ddx, ddz) > 0.42) {
          world.addDrawnDomino(pt[0], pt[2], ddx, ddz);
          pointer.lastDraw = pt;
        }
      }
    }
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointer || e.pointerId !== pointer.id) return;
  const p = pointer;
  pointer = null;
  if (p.button === 0 && p.moved < 6) {
    const ndc = ndcFromEvent(e);
    const aspect = canvas.width / canvas.height;
    const ray = camera.ray(ndc[0], ndc[1], aspect);
    const hit = world.pick(ray);
    if (state.mode === 'orbit') {
      if (hit && hit.type === 'domino') {
        world.nudgeDomino(hit.index, 5.5);
      } else if (hit && hit.type === 'sphere') {
        const s = world.spheres[hit.index];
        if (s && s.state === 'active') s.vel = V.add(s.vel, V.scale(ray.dir, 9));
      }
    } else if (state.mode === 'draw') {
      if (hit) world.nudgeNearest(hit.point, 5.5);
    }
  }
});

canvas.addEventListener('pointercancel', () => { pointer = null; });
window.addEventListener('blur', () => { pointer = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camera.zoom(e.deltaY);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  switch (e.code) {
    case 'Space': e.preventDefault(); doTrigger(); break;
    case 'KeyT': toggleBullet(); break;
    case 'KeyR': doRebuild(); break;
    case 'KeyX': doShock(); break;
    case 'KeyC': toggleCinematic(); break;
    case 'KeyH': toggleUI(); break;
    case 'KeyM': toggleSound(); break;
    case 'Digit1': setPreset('spiral'); break;
    case 'Digit2': setPreset('helix'); break;
    case 'Digit3': setPreset('tower'); break;
    default: break;
  }
});

// ---------- init ----------
function init() {
  try {
    renderer = new Renderer(canvas);
  } catch (err) {
    showFatal(err.message);
    return;
  }
  world = new World();
  camera = new OrbitCamera();
  audio = new AudioFX();
  ui = initUI({
    onTrigger: doTrigger,
    onBullet: toggleBullet,
    onRebuild: doRebuild,
    onShock: doShock,
    onMode: setMode,
    onPreset: setPreset,
    onTheme: setTheme,
    onGravity: (v) => { state.gravity = v; },
    onSpacing: (v) => { state.spacing = v; rebuildWorld(); },
    onCinematic: toggleCinematic,
    onSound: toggleSound,
    onHideUI: toggleUI,
    onShowUI: toggleUI,
  });
  ui.setPreset(state.preset);
  ui.setTheme(state.theme);
  ui.setSound(false);
  rebuildWorld();
  setMode('orbit');
  lastTime = performance.now();
  requestAnimationFrame(frame);
}

init();
