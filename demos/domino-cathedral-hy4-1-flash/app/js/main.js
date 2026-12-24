// DOMINO CATHEDRAL — application entry, interaction tools, animation loop.
import { Renderer } from './render.js';
import { World } from './physics.js';
import { Camera } from './camera.js';
import { SoundEngine } from './audio.js';
import { MeshBuilder } from './geometry.js';
import { PRESETS } from './scenes.js';
import { THEMES } from './themes.js';
import { clamp, damp, norm, sub, add, scale } from './math.js';

const canvas = document.getElementById('glcanvas');
const renderer = new Renderer(canvas);
const world = new World();
const camera = new Camera();
const sound = new SoundEngine();

let presetKey = 'cathedral';
let themeKey = 'sunlit';
let theme = THEMES[themeKey];
let tool = 'orbit';
let bullet = false;
let timeScale = 1;
let waveEnergy = 0;
let lastFallen = 0;
let wasRebuilding = false;
let customCounter = 0;

// ---- UI wiring ----
const dock = document.getElementById('dock');
const hint = document.getElementById('hint');
const btnTrigger = document.getElementById('btnTrigger');
const btnBullet = document.getElementById('btnBullet');
const btnReverse = document.getElementById('btnReverse');
const btnShock = document.getElementById('btnShock');
const btnCinematic = document.getElementById('btnCinematic');
const btnAudio = document.getElementById('btnAudio');
const btnHide = document.getElementById('btnHide');
const restoreUI = document.getElementById('restoreUI');
const gravitySlider = document.getElementById('gravitySlider');
const spacingSlider = document.getElementById('spacingSlider');

function setSliderFill(el) {
  const pct = (el.value - el.min) / (el.max - el.min) * 100;
  el.style.background = `linear-gradient(90deg, var(--gold) 0%, var(--gold) ${pct}%, rgba(255,255,255,0.13) ${pct}%)`;
}
setSliderFill(gravitySlider);
setSliderFill(spacingSlider);

function applyGravity() {
  world.gravity = 16.5 * parseFloat(gravitySlider.value);
}
function applySpacing() {
  const v = parseFloat(spacingSlider.value);
  world.spacing = v;
  world.chainSpeed = clamp(0.60 / v, 0.72, 1.38);
}
applyGravity();
applySpacing();

gravitySlider.addEventListener('input', () => { applyGravity(); setSliderFill(gravitySlider); });
spacingSlider.addEventListener('input', () => { applySpacing(); setSliderFill(spacingSlider); });

function setActive(container, selector, value) {
  for (const b of container.querySelectorAll(selector)) b.classList.toggle('active', b.dataset[container.dataset.key] === value);
}

function loadPreset(key) {
  presetKey = key;
  world.clear();
  world.gravity = 16.5 * parseFloat(gravitySlider.value);
  world.spacing = parseFloat(spacingSlider.value);
  world.chainSpeed = clamp(0.60 / world.spacing, 0.72, 1.38);
  const builder = new MeshBuilder();
  PRESETS[key].build(world, builder);
  renderer.loadScene(builder, world);
  camera.target = [0, 2.8, 0];
  camera.targetGoal = [0, 2.8, 0];
  camera.distTarget = key === 'tower' ? 44 : 41;
  camera.yaw = key === 'bridges' ? 0.95 : 0.62;
  camera.pitch = key === 'tower' ? 0.52 : 0.56;
  camera.cinematic = false;
  btnCinematic.classList.remove('active');
  waveEnergy = 0;
  lastFallen = 0;
  wasRebuilding = false;
  document.getElementById('presetSelect').value = key;
}

document.getElementById('presetSelect').addEventListener('change', (e) => {
  sound.unlock();
  loadPreset(e.target.value);
});

document.getElementById('themeSelect').addEventListener('change', (e) => {
  themeKey = e.target.value;
  theme = THEMES[themeKey];
});

const toolPills = document.getElementById('toolPills');
toolPills.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tool]');
  if (!b) return;
  tool = b.dataset.tool;
  for (const c of toolPills.children) c.classList.toggle('active', c === b);
  canvas.classList.toggle('tool-draw', tool === 'draw');
  canvas.classList.toggle('tool-sphere', tool === 'sphere');
});

btnTrigger.addEventListener('click', () => { sound.unlock(); world.triggerCascade(); });
btnBullet.addEventListener('click', () => {
  sound.unlock();
  bullet = !bullet;
  btnBullet.classList.toggle('active', bullet);
});
btnReverse.addEventListener('click', () => {
  sound.unlock();
  if (bullet) { bullet = false; btnBullet.classList.remove('active'); }
  world.startRebuild();
});
btnShock.addEventListener('click', () => { sound.unlock(); world.shockwave([0, 1.3, 0]); });
btnCinematic.addEventListener('click', () => {
  sound.unlock();
  camera.toggleCinematic();
  btnCinematic.classList.toggle('active', camera.cinematic);
});
btnAudio.addEventListener('click', () => {
  const on = sound.toggle();
  btnAudio.textContent = on ? 'Sound On' : 'Sound Off';
  btnAudio.classList.toggle('active', on);
});
btnHide.addEventListener('click', () => document.body.classList.add('ui-hidden'));
restoreUI.addEventListener('click', () => document.body.classList.remove('ui-hidden'));
document.getElementById('collapseBtn').addEventListener('click', () => dock.classList.toggle('collapsed'));

// ---- Pointer interaction ----
let pointerDown = false;
let pointerButton = 0;
let lastX = 0, lastY = 0;
let startX = 0, startY = 0;
let moved = 0;
let drawLast = null;
let drawChainId = -1;
let drawCount = 0;

function ndc(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1];
}

function rayFor(e) {
  const [nx, ny] = ndc(e);
  return camera.screenRay(nx, ny);
}

function layRibbonPoint(point) {
  if (!drawLast) { drawLast = point; return; }
  const d = Math.hypot(point[0] - drawLast[0], point[2] - drawLast[2]);
  if (d < world.spacing || d > 4.0) return;
  const dir = norm([point[0] - drawLast[0], 0, point[2] - drawLast[2]]);
  const yaw = Math.atan2(dir[0], dir[2]);
  const steps = Math.floor(d / world.spacing);
  const dx = (point[0] - drawLast[0]) / steps;
  const dz = (point[2] - drawLast[2]) / steps;
  const dy = (point[1] - drawLast[1]) / steps;
  for (let k = 1; k <= steps; k++) {
    const x = drawLast[0] + dx * k;
    const y = drawLast[1] + dy * k;
    const z = drawLast[2] + dz * k;
    const role = drawCount % 7 === 0 ? 1 : drawCount % 11 === 0 ? 2 : drawCount % 13 === 0 ? 3 : 0;
    world.addDomino(x, y, z, yaw, role, { role, platform: point[3], chain: drawChainId });
    drawCount++;
  }
  drawLast = point;
}

function nudgeAt(e) {
  const ray = rayFor(e);
  const hit = world.raycastDominoes(ray.origin, ray.dir);
  if (hit) {
    const push = norm([ray.dir[0], 0, ray.dir[2]]);
    world.tipDomino(hit.domino, push, 4.8);
    world.sparkBurst(hit.domino.pos, 5, theme.accent, 1.6, 0.06);
    sound.play('porcelain', hit.domino.pos, 0.6, camera.eye);
    return;
  }
  if (tool === 'draw') {
    // Clicking near a custom ribbon topples its first standing domino
    const surf = world.raycastSurfaces(ray.origin, ray.dir);
    if (!surf) return;
    let best = null, bestD = 1.5;
    for (const d of world.dominoes) {
      if (d.chain !== drawChainId || d.fell) continue;
      const dd = Math.hypot(d.home[0] - surf[0], d.home[2] - surf[2]);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    if (best) {
      world.tipDomino(best, [best.pushLocal[0], 0, best.pushLocal[2]], 4.8);
      sound.play('porcelain', best.pos, 0.6, camera.eye);
    }
  }
}

function launchAt(e) {
  const ray = rayFor(e);
  const hit = world.raycastDominoes(ray.origin, ray.dir);
  let target = hit ? hit.domino.pos : world.raycastSurfaces(ray.origin, ray.dir);
  if (!target) return;
  if (Array.isArray(target) && target.length === 4) target = [target[0], target[1] + 0.5, target[2]];
  const dir = norm(sub(target, camera.eye));
  const origin = add(camera.eye, scale(dir, 1.4));
  world.addSphere(origin, scale(dir, 27), [0.88, 0.92, 0.98], { r: 0.28, kind: 'chrome' });
  world.sparkBurst(origin, 8, theme.accent, 2.4, 0.07);
  sound.play('launch', origin, 0.9, camera.eye);
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  hint.classList.add('faded');
  pointerDown = true;
  pointerButton = e.button;
  lastX = startX = e.clientX;
  lastY = startY = e.clientY;
  moved = 0;
  drawLast = null;
  canvas.setPointerCapture(e.pointerId);
  if (pointerButton === 0 || pointerButton === 2) canvas.classList.add('dragging');
  if (tool === 'draw' && pointerButton === 0) {
    drawChainId = 100 + customCounter++;
    drawCount = 0;
    const ray = rayFor(e);
    const surf = world.raycastSurfaces(ray.origin, ray.dir);
    if (surf) { drawLast = surf; world.addDomino(surf[0], surf[1], surf[2], 0, 0,
      { role: 0, platform: surf[3], chain: drawChainId }); }
  }
});

canvas.addEventListener('pointermove', (e) => {
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  moved += Math.hypot(dx, dy);
  if (!pointerDown) return;
  if (tool === 'orbit' || pointerButton === 2) {
    camera.drag(dx, dy);
  } else if (tool === 'draw' && pointerButton === 0 && moved > 5) {
    const ray = rayFor(e);
    const surf = world.raycastSurfaces(ray.origin, ray.dir);
    if (surf) layRibbonPoint(surf);
  }
});

function endPointer(e) {
  if (!pointerDown) return;
  pointerDown = false;
  canvas.classList.remove('dragging');
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  if (moved < 7) {
    if (tool === 'orbit' && pointerButton === 0) nudgeAt(e);
    else if (tool === 'draw' && pointerButton === 0) nudgeAt(e);
    else if (tool === 'sphere' && pointerButton === 0) launchAt(e);
  }
  drawLast = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camera.zoom(e.deltaY);
  hint.classList.add('faded');
}, { passive: false });

// ---- Resize & main loop ----
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(window.innerWidth * dpr));
  const h = Math.max(1, Math.round(window.innerHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
    camera.resize(w, h);
    renderer.resize(w, h);
  }
}
window.addEventListener('resize', resize);

loadPreset('cathedral');
resize();

let lastTime = performance.now();
function frame(now) {
  const realDt = clamp((now - lastTime) / 1000, 0.001, 0.05);
  lastTime = now;

  timeScale = damp(timeScale, bullet ? 0.18 : 1.0, 6.5, realDt);
  let remaining = realDt * timeScale;
  let steps = 0;
  while (remaining > 0.00001 && steps < 8) {
    const s = Math.min(remaining, 1 / 120);
    world.step(s);
    remaining -= s;
    steps++;
  }
  world.audioCooldown = Math.max(0, world.audioCooldown - realDt);

  // Consume audio events
  for (const ev of world.events) sound.play(ev.type, ev.pos, ev.strength, camera.eye);
  world.events.length = 0;

  if (wasRebuilding && !world.rebuilding) renderer.clearTrail();
  wasRebuilding = world.rebuilding;

  const fallen = world.dominoes.reduce((n, d) => n + (d.fell ? 1 : 0), 0);
  const delta = Math.max(0, fallen - lastFallen);
  lastFallen = fallen;
  waveEnergy = damp(waveEnergy, clamp(delta * 0.22, 0, 1), 2.2, realDt);

  camera.update(realDt, world.waveCenter, waveEnergy);
  resize();
  renderer.render(world, camera, theme, world.trailFade);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
