// main.js — composition, camera, gestures and the endless loop.

import { makeGL, M4, transform4 } from './gl.js';
import { createWhale, sampleWhaleBody, whaleToWorld } from './whale.js';
import { createEnvironment } from './environment.js';
import { createEffects } from './effects.js';

const canvas = document.getElementById('scene');
const gl = makeGL(canvas);

const FOV = 42*Math.PI/180;
const YAW = -0.35;
const LANTERNS = 9200;
const HIGH_QUALITY = new URLSearchParams(window.location.search).get('quality') === 'high';

const whale = createWhale(gl, LANTERNS);
const env = createEnvironment(gl);
const effects = createEffects(gl);

const state = {
  time: 0,
  view: M4.identity(),
  proj: M4.identity(),
  invVP: M4.identity(),
  cam: [0, 3.4, 18.2],
  projScale: 900,
  yaw: YAW,
  roll: 0.18,
  screenRoll: 0,
  fraction: 1,
  dists: [],
  partPos: new Float32Array(4),
  partInfo: new Float32Array([1.35, 0, 1.25, 0]),
  partGL: new Float32Array(2),
  partRadius: 0,
  renderScale: 1,
  healFront: -1,
  distant: null,
  width: 1,
  height: 1
};

let zoom = 1;
let renderScale = 1;
let qualityFraction = 1;
let healStart = -1;
let nextExhale = 5.5;
let lastTime = 0;
let frameSamples = [];
let adaptiveCooldown = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth*dpr*renderScale));
  const h = Math.max(1, Math.round(canvas.clientHeight*dpr*renderScale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  state.width = w;
  state.height = h;
  state.renderScale = renderScale;
  const aspect = w/h;
  state.proj = M4.perspective(FOV, aspect, 0.1, 140);
  // Keep lantern size stable when the adaptive renderer lowers resolution.
  state.projScale = (canvas.clientHeight*dpr)/(2*Math.tan(FOV/2));
}

function updateCamera() {
  const aspect = state.width/state.height;
  const portrait = Math.max(0, Math.min(1, (1.15-aspect)/0.65));
  const baseDist = (18.2 + 12.5*portrait)*Math.max(1, 0.42/aspect);
  const intro = Math.min(1, state.time/3.0);
  const dist = (baseDist/zoom)*(1 + 0.05*(1 - intro));
  const drift = Math.sin(state.time*0.11)*0.24;
  const eye = [drift, 3.4 + Math.sin(state.time*0.17)*0.08, dist];
  const target = [0.1 - portrait*0.85, 3.45 - portrait*0.20, 0];
  state.cam = eye;
  state.yaw = YAW + 0.07*Math.sin(state.time*0.19);
  state.roll = 0.18 + 0.09*Math.sin(state.time*0.31);
  state.screenRoll = portrait*0.88;
  state.view = M4.lookAt(eye, target, [0, 1, 0]);
  state.invVP = M4.invert(M4.mul(state.proj, state.view));
}

function screenToWorld(clientX, clientY, axis, value) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left)/rect.width)*2 - 1;
  const ny = 1 - ((clientY - rect.top)/rect.height)*2;
  const inv = state.invVP;
  const p0 = transform4(inv, [nx, ny, -1, 1]);
  const p1 = transform4(inv, [nx, ny, 1, 1]);
  const d = [p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2]];
  const dl = Math.hypot(d[0], d[1], d[2]) || 1;
  d[0] /= dl; d[1] /= dl; d[2] /= dl;
  const denom = axis === 'z' ? d[2] : d[1];
  if (Math.abs(denom) < 1e-5) return [p0[0], p0[1], p0[2]];
  const t = (value - (axis === 'z' ? p0[2] : p0[1]))/denom;
  return [p0[0] + d[0]*t, p0[1] + d[1]*t, p0[2] + d[2]*t];
}

function screenToWhale(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX-rect.left)/rect.width)*2 - 1;
  const ny = 1 - ((clientY-rect.top)/rect.height)*2;
  const p0 = transform4(state.invVP, [nx, ny, -1, 1]);
  const p1 = transform4(state.invVP, [nx, ny, 1, 1]);
  const d = [p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2]];
  const dl = Math.hypot(d[0], d[1], d[2]) || 1;
  d[0] /= dl; d[1] /= dl; d[2] /= dl;
  const center = [0.1, 3.45, 0];
  const t = (center[0]-p0[0])*d[0] + (center[1]-p0[1])*d[1] + (center[2]-p0[2])*d[2];
  return [p0[0]+d[0]*t, p0[1]+d[1]*t, p0[2]+d[2]*t];
}

// The shader deforms in whale-local space; pointer rays are in world space.
function worldToWhaleLocal(p) {
  const cs = Math.cos(state.screenRoll), ss = Math.sin(state.screenRoll);
  const liftedY = p[1] - Math.abs(state.screenRoll)*2.5;
  const q = [cs*p[0] + ss*(liftedY-3.6), 3.6 - ss*p[0] + cs*(liftedY-3.6), p[2]];
  const ca = Math.cos(state.yaw), sa = Math.sin(state.yaw);
  const x = ca*q[0] - sa*q[2];
  const z = sa*q[0] + ca*q[2];
  const cr = Math.cos(state.roll), sr = Math.sin(state.roll);
  return [x, cr*q[1] + sr*z, -sr*q[1] + cr*z];
}

function isWhalePress(e) {
  const rect = canvas.getBoundingClientRect();
  const vp = M4.mul(state.proj, state.view);
  let best = Infinity;
  for (let i = 0; i <= 20; i++) {
    const local = sampleWhaleBody(i/20, Math.PI, state.time).position;
    const world = whaleToWorld(local, state.yaw, state.roll, 1, [0, Math.abs(state.screenRoll)*2.5, 0], state.screenRoll);
    const ndc = transform4(vp, [world[0], world[1], world[2], 1]);
    const x = rect.left + (ndc[0]+1)*rect.width*0.5;
    const y = rect.top + (1-ndc[1])*rect.height*0.5;
    best = Math.min(best, Math.hypot(e.clientX-x, e.clientY-y));
  }
  const threshold = Math.max(38, Math.min(82, rect.width*0.055));
  return best < threshold;
}

function addDisturbance(pos, strength, radius) {
  const local = worldToWhaleLocal(pos);
  state.dists.push({ pos: local, time: state.time, strength, radius });
  if (state.dists.length > 8) state.dists.shift();
}

function beginPart(e) {
  const world = screenToWhale(e.clientX, e.clientY);
  const local = worldToWhaleLocal(world);
  state.partPos[0] = local[0];
  state.partPos[1] = local[1];
  state.partPos[2] = local[2];
  state.partInfo[0] = 1.35;
  state.partInfo[1] = 1;
  state.partInfo[2] = 1.25;
  healStart = -1;
  state.healFront = -1;
}

function movePart(e) {
  const world = screenToWhale(e.clientX, e.clientY);
  const local = worldToWhaleLocal(world);
  state.partPos[0] = local[0];
  state.partPos[1] = local[1];
  state.partPos[2] = local[2];
}

const pointers = new Map();
let dragStart = null;
let lastSweep = null;
let pinchDist = 0;
let cleanTap = null;
let clean = false;

function onDown(e) {
  dismissHint();
  if (clean) {
    cleanTap = { x: e.clientX, y: e.clientY };
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size >= 2) {
    if (state.partInfo[1] > 0) healStart = state.time;
    const p = [...pointers.values()];
    pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    dragStart = null;
    lastSweep = null;
    return;
  }
  const onWhale = isWhalePress(e);
  dragStart = { x: e.clientX, y: e.clientY, t: state.time, moved: 0, onWhale };
  if (onWhale) beginPart(e);
  lastSweep = { x: e.clientX, y: e.clientY };
}

function onMove(e) {
  if (clean || !pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size >= 2) {
    const p = [...pointers.values()];
    const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    if (pinchDist > 0) zoom = Math.max(0.75, Math.min(3.0, zoom*(d/pinchDist)));
    pinchDist = d;
    return;
  }
  if (!dragStart || !lastSweep) return;
  const dx = e.clientX - lastSweep.x;
  const dy = e.clientY - lastSweep.y;
  const step = Math.hypot(dx, dy);
  dragStart.moved += step;
  if (!dragStart.onWhale) {
    lastSweep = { x: e.clientX, y: e.clientY };
    return;
  }
  movePart(e);
  if (step > 18) {
    const world = screenToWhale(e.clientX, e.clientY);
    addDisturbance(world, 0.42, 0.80);
    lastSweep = { x: e.clientX, y: e.clientY };
  }
}

function onUp(e, cancelled = false) {
  if (clean) {
    if (!cancelled && cleanTap && Math.hypot(e.clientX-cleanTap.x, e.clientY-cleanTap.y) < 18) toggleUI();
    cleanTap = null;
    return;
  }
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size > 0) return;
  const rect = canvas.getBoundingClientRect();
  const isTap = dragStart && !cancelled && dragStart.moved < 14 && (state.time - dragStart.t) < 0.45;
  const lower = (e.clientY - rect.top)/rect.height > 0.56;
  if (isTap && lower) {
    const pos = screenToWorld(e.clientX, e.clientY, 'y', 0.0);
    effects.spawnStream(pos[0], pos[2], state.yaw, state.roll, state.time, state.screenRoll);
  }
  if (dragStart && dragStart.onWhale && state.partInfo[1] > 0) healStart = state.time;
  dragStart = null;
  lastSweep = null;
  cleanTap = null;
}

canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', (e) => onUp(e));
canvas.addEventListener('pointercancel', (e) => onUp(e, true));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = Math.max(0.75, Math.min(3.0, zoom*Math.exp(-e.deltaY*0.0012)));
  dismissHint();
}, { passive: false });

const hint = document.getElementById('hint');
let hintTimer = 0;

function dismissHint() {
  hint.classList.add('gone');
}
function toggleUI() {
  clean = !clean;
  document.body.classList.toggle('clean', clean);
  if (clean) {
    hint.classList.add('gone');
    clearTimeout(hintTimer);
  }
}
document.getElementById('hide').addEventListener('click', toggleUI);
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') toggleUI();
  if (e.key === 'Escape' && clean) toggleUI();
});
window.addEventListener('resize', resize);

function adapt(dt) {
  if (HIGH_QUALITY) return;
  frameSamples.push(dt);
  if (frameSamples.length > 90) frameSamples.shift();
  adaptiveCooldown -= dt;
  if (frameSamples.length < 60 || adaptiveCooldown > 0) return;
  const avg = frameSamples.reduce((a, b) => a + b, 0)/frameSamples.length;
  if (avg > 0.027 && renderScale > 0.62) {
    renderScale = Math.max(0.62, renderScale - 0.10);
    qualityFraction = Math.max(0.55, qualityFraction - 0.06);
    resize();
    adaptiveCooldown = 1.8;
  } else if (avg < 0.017 && renderScale < 1) {
    renderScale = Math.min(1, renderScale + 0.06);
    qualityFraction = Math.min(1, qualityFraction + 0.04);
    resize();
    adaptiveCooldown = 3.0;
  }
}

function frame(ts) {
  const now = ts*0.001;
  const rawDt = lastTime ? now - lastTime : 0.016;
  let dt = rawDt;
  lastTime = now;
  if (dt > 0.1) dt = 0.1;
  state.time += dt;
  const t = state.time;

  resize();
  updateCamera();

  if (healStart >= 0) {
    const f = (t - healStart)/2.4;
    state.healFront = f >= 1 ? -1 : f;
    if (f >= 1) {
      healStart = -1;
      state.partInfo[1] = 0;
    }
  }
  state.dists = state.dists.filter((d) => t - d.time < 3.3);
  state.fraction = qualityFraction;

  if (t >= nextExhale) {
    effects.spawnExhale(state.yaw, state.roll, t, state.screenRoll);
    nextExhale += 12;
  }

  // A patient viewer sees a second, distant lantern whale after a quiet passage.
  const st = t - 28;
  state.distant = null;
  if (st > 0 && st < 26) {
    const a = Math.min(1, st/3)*Math.min(1, (26 - st)/3);
    state.distant = { x: 14 - st*1.1, alpha: a*0.38 };
  }

  const nParticles = effects.update(dt, t);

  gl.viewport(0, 0, state.width, state.height);
  gl.clearColor(0.02, 0.04, 0.09, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  env.drawSky(state);
  env.drawWater(state);
  env.drawSkiff(state);
  whale.drawBody(state);
  whale.drawLights(state);
  effects.draw(state, nParticles);
  gl.disable(gl.BLEND);
  gl.depthMask(true);

  adapt(rawDt);
  requestAnimationFrame(frame);
}

// Read-only diagnostics make local browser checks possible without adding UI.
window.__lanternTide = {
  get time() { return state.time; },
  get particleCount() { return effects.count(); },
  get partStrength() { return state.partInfo[1]; },
  get partPosition() { return Array.from(state.partPos.slice(0, 3)); },
  get partScreen() {
    const local = Array.from(state.partPos.slice(0, 3));
    const world = whaleToWorld(local, state.yaw, state.roll, 1, [0, Math.abs(state.screenRoll)*2.5, 0], state.screenRoll);
    const ndc = transform4(M4.mul(state.proj, state.view), [world[0], world[1], world[2], 1]);
    const rect = canvas.getBoundingClientRect();
    return [rect.left+(ndc[0]+1)*rect.width*0.5, rect.top+(1-ndc[1])*rect.height*0.5];
  },
  get healFront() { return state.healFront; },
  get renderScale() { return renderScale; },
  get zoom() { return zoom; },
  get screenRoll() { return state.screenRoll; },
  get lanternCount() { return LANTERNS; }
};

resize();
updateCamera();
setTimeout(dismissHint, 9000);
requestAnimationFrame(frame);
