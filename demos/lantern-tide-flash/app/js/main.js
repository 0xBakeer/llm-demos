// The Lantern Tide — main renderer and simulation.
// Blue hour on a flooded canal; a humpback whale made of paper lanterns
// breaches above the water. Zero dependencies, fully procedural.

import {
  createProgram, uniforms, createFBO, deleteFBO,
  mat4, identity, multiply, perspective, lookAt, invert,
  transformPoint, compose, v3, rng,
} from './glutil.js';
import * as SH from './shaders.js';
import {
  generateLanterns, CORNERS, spinePosJS, bodyRadiusJS, bodyPointWorld,
  localToWorld, finSampleJS, smoothstep,
} from './whale.js';
import { buildScenery } from './scenery.js';
import { Particles } from './particles.js';

// ---------------------------------------------------------------- boot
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
  document.getElementById('fallback').style.display = 'flex';
  throw new Error('WebGL2 unavailable');
}

const params = new URLSearchParams(location.search);
let simT = params.has('t') ? (parseFloat(params.get('t')) || 0) : 0;
let paused = params.get('pause') === '1';
const noAdapt = params.get('noadapt') === '1';

// ---------------------------------------------------------------- programs
const progSky = createProgram(gl, SH.FULLSCREEN_VS, SH.SKY_FS);
const progScenery = createProgram(gl, SH.SCENERY_VS, SH.SCENERY_FS);
const progWindow = createProgram(gl, SH.WINDOW_VS, SH.WINDOW_FS);
const progLantern = createProgram(gl, SH.LANTERN_VS, SH.LANTERN_FS);
const progParticle = createProgram(gl, SH.PARTICLE_VS, SH.LANTERN_FS);
const progComposite = createProgram(gl, SH.FULLSCREEN_VS, SH.COMPOSITE_FS);
const progBright = createProgram(gl, SH.FULLSCREEN_VS, SH.BRIGHT_FS);
const progBlur = createProgram(gl, SH.FULLSCREEN_VS, SH.BLUR_FS);
const progFinal = createProgram(gl, SH.FULLSCREEN_VS, SH.FINAL_FS);

const uSky = uniforms(gl, progSky);
const uScenery = uniforms(gl, progScenery);
const uWindow = uniforms(gl, progWindow);
const uLantern = uniforms(gl, progLantern);
const uParticle = uniforms(gl, progParticle);
const uComposite = uniforms(gl, progComposite);
const uBright = uniforms(gl, progBright);
const uBlur = uniforms(gl, progBlur);
const uFinal = uniforms(gl, progFinal);

// ---------------------------------------------------------------- geometry
const FOG_COLOR = [0.085, 0.120, 0.190];
const GLOW_DIR = v3.norm([-0.25, 0.0, -1.0]);

// whale lanterns (shuffled so any draw-count prefix stays representative)
const lanterns = generateLanterns(20261217);
shuffleInstances(lanterns.data, lanterns.count, 777);
const lanternCount = lanterns.count;

function shuffleInstances(data, count, seed) {
  const rand = rng(seed);
  const block = new Float32Array(12);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    if (i === j) continue;
    block.set(data.subarray(i * 12, i * 12 + 12));
    data.copyWithin(i * 12, j * 12, j * 12 + 12);
    data.set(block, j * 12);
  }
}

const scenery = buildScenery(424242);
const particles = new Particles(99);

function makeBuffer(data, usage) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
  return b;
}
function attr(loc, size, stride, offset, divisor) {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
  if (divisor) gl.vertexAttribDivisor(loc, divisor);
}

// lantern VAO: per-instance 12 floats + per-vertex corner
const lanternVAO = gl.createVertexArray();
gl.bindVertexArray(lanternVAO);
makeBuffer(lanterns.data);
attr(0, 4, 48, 0, 1);
attr(1, 4, 48, 16, 1);
attr(2, 4, 48, 32, 1);
makeBuffer(CORNERS);
attr(3, 2, 8, 0, 0);

// particle VAO: dynamic per-instance 8 floats + corner
const particleVAO = gl.createVertexArray();
gl.bindVertexArray(particleVAO);
const particleVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, particleVBO);
gl.bufferData(gl.ARRAY_BUFFER, particles.buffer.byteLength, gl.DYNAMIC_DRAW);
attr(0, 3, 32, 0, 1);
attr(1, 4, 32, 12, 1);
makeBuffer(CORNERS);
attr(2, 2, 8, 0, 0);

// window VAO: per-instance 9 floats + corner
const windowVAO = gl.createVertexArray();
gl.bindVertexArray(windowVAO);
makeBuffer(scenery.windows);
attr(0, 3, 36, 0, 1);
attr(1, 2, 36, 12, 1);
attr(2, 3, 36, 20, 1);
attr(3, 1, 36, 32, 1);
makeBuffer(CORNERS);
attr(4, 2, 8, 0, 0);

// scenery VAOs: interleaved pos(3) color(3) flag(1)
function makeMeshVAO(data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  makeBuffer(data);
  attr(0, 3, 28, 0, 0);
  attr(1, 3, 28, 12, 0);
  attr(2, 1, 28, 24, 0);
  return vao;
}
const banksVAO = makeMeshVAO(scenery.banks);
const nearVAO = makeMeshVAO(scenery.nearBanks);
const skiffVAO = makeMeshVAO(scenery.skiff);

// fullscreen triangle (gl_VertexID based)
const fsVAO = gl.createVertexArray();

gl.bindVertexArray(null);
gl.disable(gl.DEPTH_TEST);
gl.disable(gl.CULL_FACE);

// ---------------------------------------------------------------- render targets
let refl = null, main = null, bloomA = null, bloomB = null;

function ensureTargets(w, h) {
  const rw = Math.max(2, Math.floor(w * 0.5));
  const rh = Math.max(2, Math.floor(h * 0.5));
  const bw = Math.max(2, Math.floor(w * 0.25));
  const bh = Math.max(2, Math.floor(h * 0.25));
  if (refl && refl.w === rw && refl.h === rh && main.w === w && main.h === h) return;
  deleteFBO(gl, refl); deleteFBO(gl, main);
  deleteFBO(gl, bloomA); deleteFBO(gl, bloomB);
  refl = createFBO(gl, rw, rh, true);
  main = createFBO(gl, w, h, true);
  bloomA = createFBO(gl, bw, bh, true);
  bloomB = createFBO(gl, bw, bh, true);
}

// ---------------------------------------------------------------- quality
const quality = {
  scale: params.has('q') ? Math.min(1, Math.max(0.4, parseFloat(params.get('q')) || 1)) : 1.0,
  fixed: params.has('q'),
  bloom: true,
  lanternFrac: 1.0,
};

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  const cw = Math.max(2, canvas.clientWidth);
  const ch = Math.max(2, canvas.clientHeight);
  let w = Math.floor(cw * dpr * quality.scale);
  let h = Math.floor(ch * dpr * quality.scale);
  const maxPix = 3.4e6;
  if (w * h > maxPix) {
    const k = Math.sqrt(maxPix / (w * h));
    w = Math.floor(w * k);
    h = Math.floor(h * k);
  }
  w = Math.max(2, w); h = Math.max(2, h);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ensureTargets(canvas.width, canvas.height);
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- camera
const camBase = { pos: [0, 2.1, 21.5], target: [0, 4.0, -2] };
let view = mat4(), proj = mat4(), viewProj = mat4();
let viewR = mat4(), viewProjR = mat4(), invViewProj = mat4(), invViewProjR = mat4();
let cameraPos = [0, 3.6, 26];
let fovY = 37 * Math.PI / 180;
const MIRROR = mat4();
MIRROR[5] = -1;

function updateCamera(t) {
  const aspect = canvas.width / Math.max(1, canvas.height);
  fovY = 2 * Math.atan(Math.tan(31 * Math.PI / 180) / Math.max(aspect, 0.45));
  fovY = Math.min(Math.max(fovY, 33 * Math.PI / 180), 52 * Math.PI / 180);
  const dolly = aspect < 1.5 ? Math.min(1.45, Math.pow(1.5 / aspect, 0.4)) : 1.0;
  const push = 1.0 + 0.10 * Math.exp(-t / 6.0);
  const drift = [Math.sin(t * 0.07) * 0.7, Math.sin(t * 0.05 + 1.0) * 0.22, Math.sin(t * 0.043) * 0.5];
  cameraPos = [
    (camBase.pos[0] + drift[0]) * dolly * push,
    camBase.pos[1] + drift[1] + (dolly - 1) * 2.2,
    camBase.pos[2] * dolly * push + drift[2],
  ];
  const target = [camBase.target[0], camBase.target[1] + whaleCenter[1] * 0.16, camBase.target[2]];
  lookAt(view, cameraPos, target, [0, 1, 0]);
  perspective(proj, fovY, aspect, 0.1, 500);
  multiply(viewProj, proj, view);
  invert(invViewProj, viewProj);
  // mirrored camera for the planar reflection pass
  multiply(viewR, view, MIRROR);
  multiply(viewProjR, proj, viewR);
  invert(invViewProjR, viewProjR);
}

// ---------------------------------------------------------------- whale state
const CYCLE = 26.0;
const whaleP = {
  swimT: 0, beatAmp: 0.5, beatFreq: 0.52, beatPhase: 0, rollAmp: 0.1,
  finSweep: 0, finSweepFar: 0, finFwd: 0, flukePitch: 0, flukeSweep: 0.35,
  model: mat4(), scale: 1,
};
const calfP = {
  swimT: 0, beatAmp: 0.5, beatFreq: 0.66, beatPhase: 1, rollAmp: 0.08,
  finSweep: 0, finSweepFar: 0, finFwd: 0, flukePitch: 0, flukeSweep: 0.35,
  model: mat4(), scale: 0.34,
};
let whaleCenter = [0, 5, 0];
let whalePhase = 0;
let eyeBlink = 1;

function breachY(p) {
  return 2.5
    + 3.6 * Math.exp(-Math.pow((p - 0.25) / 0.15, 2))
    + 0.7 * Math.exp(-Math.pow((p - 0.82) / 0.10, 2));
}
const roamX = (t) => 5.5 * Math.sin(t * 0.045);
const roamZ = (t) => 2.5 * Math.sin(t * 0.045 + 1.2) - 1.0;

function updateWhale(t) {
  const cyc = t / CYCLE + 0.24;
  const p = cyc - Math.floor(cyc);
  whalePhase = p;
  const center = [roamX(t), breachY(p), roamZ(t)];
  const t2 = t + 0.08;
  const cyc2 = t2 / CYCLE + 0.24;
  const p2 = cyc2 - Math.floor(cyc2);
  const c2 = [roamX(t2), breachY(p2), roamZ(t2)];
  const vel = [(c2[0] - center[0]) / 0.08, (c2[1] - center[1]) / 0.08, (c2[2] - center[2]) / 0.08];
  whaleCenter = center;

  const P = whaleP;
  P.swimT = t;
  P.beatAmp = 0.45 + 0.95 * Math.exp(-Math.pow((p - 0.45) / 0.18, 2));
  P.beatFreq = 0.52;
  P.beatPhase = 0.0;
  P.rollAmp = 0.10 + 0.06 * Math.sin(t * 0.17);
  P.finSweep = 0.45 * Math.sin(t * 0.62 + 0.8);
  P.finSweepFar = 0.45 * Math.sin(t * 0.62 + 3.2);
  P.finFwd = 0.22 * Math.sin(t * 0.62 + 1.9);
  P.flukeSweep = 0.30 + 0.10 * Math.sin(t * 0.35);
  const s1 = spinePosJS(0.83, P), s2 = spinePosJS(0.92, P);
  P.flukePitch = 0.25 + Math.atan2(s2[1] - s1[1], s2[0] - s1[0]) * 0.9
    + 0.12 * Math.sin(t * 2 * Math.PI * 0.52 + 1.0);
  P.scale = 1;

  const pitchY = Math.max(-0.22, Math.min(0.22, vel[1] * 0.18));
  const yaw = 0.52 + 0.10 * Math.sin(t * 0.031);
  let fwd = v3.norm([-1, pitchY, 0.16]);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  fwd = [fwd[0] * cy + fwd[2] * sy, fwd[1], -fwd[0] * sy + fwd[2] * cy];
  const X = v3.scale(fwd, -1);
  const Y = v3.norm(v3.sub([0, 1, 0], v3.scale(X, v3.dot([0, 1, 0], X))));
  const Z = v3.cross(X, Y);
  const roll = 0.08 * Math.sin(t * 0.23) + 0.05 * Math.sin(t * 0.11 + 2.0);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const Y2 = v3.add(v3.scale(Y, cr), v3.scale(Z, sr));
  const Z2 = v3.sub(v3.scale(Z, cr), v3.scale(Y, sr));
  compose(P.model, X, Y2, Z2, center, 1);

  eyeBlink = 1 - 0.8 * Math.exp(-Math.pow((p - 0.55) / 0.018, 2));
}

// ---------------------------------------------------------------- exhale
let lastExhaleK = Math.floor((simT / CYCLE + 0.24) - 0.30);
let exhaleGlowT = -100;
let exhaleGlow = 0;

function updateExhale(t) {
  const cyc = t / CYCLE + 0.24;
  const k = Math.floor(cyc - 0.30);
  if (k > lastExhaleK) {
    lastExhaleK = k;
    exhaleGlowT = (k + 0.30 - 0.24) * CYCLE;
    const blow = bodyPointWorld(0.055, 0, 1.0, whaleP);
    const fwdW = v3.norm([-whaleP.model[0], -whaleP.model[1], -whaleP.model[2]]);
    particles.spawnExhale(blow, fwdW, 120);
  }
  exhaleGlow = Math.exp(-Math.pow((t - exhaleGlowT) / 0.7, 2));
}

// ---------------------------------------------------------------- calf surprise
const calf = { active: false, t0: 0, nextAllowed: 55, brightness: 0, center: [0, 0, 0] };
let lastInteraction = -100;

function updateCalf(t) {
  if (!calf.active && t > calf.nextAllowed && (t - lastInteraction) > 50) {
    const cyc = t / CYCLE + 0.24;
    const p = cyc - Math.floor(cyc);
    if (p > 0.02 && p < 0.12) {
      calf.active = true;
      calf.t0 = t;
    }
  }
  if (!calf.active) { calf.brightness = 0; return; }
  const lt = t - calf.t0;
  if (lt > 24) {
    calf.active = false;
    calf.nextAllowed = t + 120;
    calf.brightness = 0;
    return;
  }
  const lp = lt / 24;
  let x = 26 - lt * 2.0;
  let z = -6.5 + lt * 0.10;
  if (lt > 15) z -= (lt - 15) * 1.4;
  const y = 1.4 + 1.7 * Math.exp(-Math.pow((lp - 0.30) / 0.18, 2));
  const center = [x, y, z];
  calf.center = center;
  const P = calfP;
  P.swimT = t + 9.0;
  P.beatAmp = 0.5;
  P.beatFreq = 0.66;
  P.beatPhase = 1.0;
  P.rollAmp = 0.08;
  P.finSweep = 0.5 * Math.sin(t * 0.7 + 2.0);
  P.flukeSweep = 0.35;
  P.finSweepFar = 0.5 * Math.sin(t * 0.7 + 4.0);
  P.finFwd = 0.2 * Math.sin(t * 0.7);
  const s1 = spinePosJS(0.83, P), s2 = spinePosJS(0.92, P);
  P.flukePitch = Math.atan2(s2[1] - s1[1], s2[0] - s1[0]) * 0.9;
  P.scale = 0.34;
  const fwd = v3.norm([-1, 0.04, 0.08]);
  const X = v3.scale(fwd, -1);
  const Y = v3.norm(v3.sub([0, 1, 0], v3.scale(X, v3.dot([0, 1, 0], X))));
  const Z = v3.cross(X, Y);
  compose(P.model, X, Y, Z, center, 1);
  const fadeIn = Math.min(1, lt / 3);
  const fadeOut = lt > 17 ? Math.max(0, 1 - (lt - 17) / 4) : 1;
  calf.brightness = 0.85 * fadeIn * fadeOut;
}

// ---------------------------------------------------------------- interaction
const input = { mode: 'none', downX: 0, downY: 0, downT: 0, waterHit: null };
let wake = [];
let wakeCount = 0;
const wakeData = new Float32Array(SH.WAKE_MAX * 4);
let healStart = -1;
let healT = -1;
const ripples = [];
const rippleData = new Float32Array(8 * 4);
let rippleCount = 0;

function pointerRay(ev) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((ev.clientY - rect.top) / rect.height) * 2;
  const pn = transformPoint(invViewProj, [nx, ny, -1]);
  const pf = transformPoint(invViewProj, [nx, ny, 1]);
  return { ro: cameraPos.slice(), dir: v3.norm(v3.sub(pf, pn)) };
}

function pointRayDist(p, ro, dir) {
  const t = Math.max(0, v3.dot(v3.sub(p, ro), dir));
  const c = v3.add(ro, v3.scale(dir, t));
  return v3.len(v3.sub(p, c));
}

function hitTestWhale(ray) {
  const P = whaleP;
  for (let i = 0; i <= 28; i++) {
    const u = i / 28;
    const wp = bodyPointWorld(u, 0, 0, P);
    const r = bodyRadiusJS(u) * P.scale * 2.0 + 0.7;
    if (pointRayDist(wp, ray.ro, ray.dir) < r) return true;
  }
  for (const finId of [1, 2]) {
    for (let i = 0; i <= 4; i++) {
      const wp = localToWorld(finSampleJS(finId, i / 4, 0, P), P);
      if (pointRayDist(wp, ray.ro, ray.dir) < 1.0) return true;
    }
  }
  for (let i = 0; i <= 4; i++) {
    const wp = localToWorld(finSampleJS(3, 0.5, -1 + i * 0.5, P), P);
    if (pointRayDist(wp, ray.ro, ray.dir) < 0.9) return true;
  }
  return false;
}

function wakePointFromRay(ray) {
  const c = whaleCenter, r = 6.5;
  const oc = v3.sub(ray.ro, c);
  const b = v3.dot(oc, ray.dir);
  const cc = v3.dot(oc, oc) - r * r;
  const disc = b * b - cc;
  if (disc >= 0) {
    const t = -b - Math.sqrt(disc);
    if (t > 0) return v3.add(ray.ro, v3.scale(ray.dir, t));
  }
  const t = Math.max(0, -b);
  let p = v3.add(ray.ro, v3.scale(ray.dir, t));
  const d = v3.sub(p, c);
  const l = v3.len(d) || 1;
  if (l > r) p = v3.add(c, v3.scale(d, r / l));
  return p;
}

canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  lastInteraction = simT;
  const ray = pointerRay(ev);
  if (hitTestWhale(ray)) {
    input.mode = 'part';
    wake = [{ p: wakePointFromRay(ray), t: simT }];
    healStart = -1;
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    canvas.style.cursor = 'grabbing';
    return;
  }
  if (ray.dir[1] < -0.0001) {
    const t = -ray.ro[1] / ray.dir[1];
    if (t > 0) {
      const hit = v3.add(ray.ro, v3.scale(ray.dir, t));
      if (Math.abs(hit[0]) < 60 && hit[2] > -90 && hit[2] < 40) {
        input.mode = 'water';
        input.downX = ev.clientX;
        input.downY = ev.clientY;
        input.downT = performance.now();
        input.waterHit = hit;
        return;
      }
    }
  }
  input.mode = 'none';
});

let lastHoverTest = 0;
canvas.addEventListener('pointermove', (ev) => {
  if (input.mode === 'part') {
    lastInteraction = simT;
    const ray = pointerRay(ev);
    const wp = wakePointFromRay(ray);
    const last = wake[wake.length - 1];
    if (!last || v3.len(v3.sub(wp, last.p)) > 0.12) {
      wake.push({ p: wp, t: simT });
      if (wake.length > SH.WAKE_MAX) wake.shift();
    }
    return;
  }
  if (input.mode === 'none' && ev.pointerType === 'mouse') {
    const now = performance.now();
    if (now - lastHoverTest > 120) {
      lastHoverTest = now;
      canvas.style.cursor = hitTestWhale(pointerRay(ev)) ? 'grab' : 'default';
    }
  }
});

function endPointer(ev) {
  if (input.mode === 'part') {
    healStart = simT;
    input.mode = 'none';
    canvas.style.cursor = 'default';
  } else if (input.mode === 'water') {
    const dt = performance.now() - input.downT;
    const moved = Math.hypot(ev.clientX - input.downX, ev.clientY - input.downY);
    if (dt < 450 && moved < 16 && input.waterHit) {
      particles.spawnTap(input.waterHit, whaleCenter, 90);
      ripples.push({ x: input.waterHit[0], z: input.waterHit[2], t0: simT, strength: 1.0 });
      if (ripples.length > 8) ripples.shift();
      lastInteraction = simT;
    }
    input.mode = 'none';
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function buildWake() {
  const now = simT;
  while (wake.length && now - wake[0].t > 6.0) wake.shift();
  const healing = healStart >= 0;
  const healAge = healing ? now - healStart : 0;
  let n = 0;
  for (let i = 0; i < wake.length && n < SH.WAKE_MAX; i++) {
    const age = now - wake[i].t;
    let s = Math.exp(-age / 2.8);
    if (healing) s *= Math.exp(-healAge * 1.1);
    if (s < 0.02) continue;
    wakeData[n * 4] = wake[i].p[0];
    wakeData[n * 4 + 1] = wake[i].p[1];
    wakeData[n * 4 + 2] = wake[i].p[2];
    wakeData[n * 4 + 3] = s;
    n++;
  }
  wakeCount = n >= 2 ? n : 0;
  healT = healStart >= 0 ? now - healStart : -1;
  if (healT > 3.2) {
    healStart = -1;
    healT = -1;
    wake = [];
    wakeCount = 0;
  }
  // ripples
  while (ripples.length && now - ripples[0].t0 > 7.0) ripples.shift();
  rippleCount = Math.min(8, ripples.length);
  for (let i = 0; i < rippleCount; i++) {
    rippleData[i * 4] = ripples[i].x;
    rippleData[i * 4 + 1] = ripples[i].z;
    rippleData[i * 4 + 2] = ripples[i].t0;
    rippleData[i * 4 + 3] = ripples[i].strength;
  }
}

// ---------------------------------------------------------------- UI
const btnToggle = document.getElementById('ui-toggle');
const btnRestore = document.getElementById('ui-restore');
function setUIHidden(h) {
  document.body.classList.toggle('ui-hidden', h);
}
btnToggle.addEventListener('click', () => setUIHidden(true));
btnRestore.addEventListener('click', () => setUIHidden(false));
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    setUIHidden(!document.body.classList.contains('ui-hidden'));
    lastInteraction = simT;
  }
});
if (params.get('ui') === '0') setUIHidden(true);

// ---------------------------------------------------------------- draw calls
function setAdditive(on) {
  if (on) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
  } else {
    gl.disable(gl.BLEND);
  }
}

function drawFullscreen() {
  gl.bindVertexArray(fsVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function drawSky(prog, u, invVP, camPos, time) {
  gl.useProgram(prog);
  gl.uniformMatrix4fv(u.u_invViewProj, false, invVP);
  gl.uniform3fv(u.u_camPos, camPos);
  gl.uniform1f(u.u_time, time);
  gl.uniform3fv(u.u_glowDir, GLOW_DIR);
  setAdditive(false);
  drawFullscreen();
}

function drawMesh(vao, count, vp, camPos) {
  if (count <= 0) return;
  gl.useProgram(progScenery);
  gl.uniformMatrix4fv(uScenery.u_viewProj, false, vp);
  gl.uniform3fv(uScenery.u_camPos, camPos);
  gl.uniform3fv(uScenery.u_fogColor, FOG_COLOR);
  setAdditive(false);
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, count);
}

function drawWindows(vw, pj, time) {
  gl.useProgram(progWindow);
  gl.uniformMatrix4fv(uWindow.u_view, false, vw);
  gl.uniformMatrix4fv(uWindow.u_proj, false, pj);
  gl.uniform1f(uWindow.u_time, time);
  setAdditive(true);
  gl.bindVertexArray(windowVAO);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, scenery.windowCount);
}

function drawWhale(P, vw, pj, camPos, targetH, isCalf) {
  const pxScale = targetH / (2 * Math.tan(fovY / 2));
  gl.useProgram(progLantern);
  gl.uniformMatrix4fv(uLantern.u_view, false, vw);
  gl.uniformMatrix4fv(uLantern.u_proj, false, pj);
  gl.uniformMatrix4fv(uLantern.u_model, false, P.model);
  gl.uniform3fv(uLantern.u_camPos, camPos);
  gl.uniform1f(uLantern.u_time, simT);
  gl.uniform1f(uLantern.u_swimT, P.swimT);
  gl.uniform1f(uLantern.u_beatAmp, P.beatAmp);
  gl.uniform1f(uLantern.u_beatFreq, P.beatFreq);
  gl.uniform1f(uLantern.u_beatPhase, P.beatPhase);
  gl.uniform1f(uLantern.u_rollAmp, P.rollAmp);
  gl.uniform1f(uLantern.u_finSweep, P.finSweep);
  gl.uniform1f(uLantern.u_finSweepFar, P.finSweepFar);
  gl.uniform1f(uLantern.u_finFwd, P.finFwd);
  gl.uniform1f(uLantern.u_flukePitch, P.flukePitch);
  gl.uniform1f(uLantern.u_flukeSweep, P.flukeSweep);
  gl.uniform1f(uLantern.u_scale, P.scale);
  gl.uniform1f(uLantern.u_brightness, isCalf ? calf.brightness * 0.22 : 0.22);
  gl.uniform4fv(uLantern.u_wake, wakeData);
  gl.uniform1i(uLantern.u_wakeCount, isCalf ? 0 : wakeCount);
  gl.uniform1f(uLantern.u_healT, isCalf ? -1 : healT);
  gl.uniform1f(uLantern.u_exhaleGlow, isCalf ? 0 : exhaleGlow);
  gl.uniform1f(uLantern.u_eyeBlink, isCalf ? 1 : eyeBlink);
  gl.uniform1f(uLantern.u_pxScale, pxScale);
  setAdditive(true);
  gl.bindVertexArray(lanternVAO);
  const count = Math.max(1, Math.floor(lanternCount * quality.lanternFrac));
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
}

function drawParticles(vw, pj, camPos, targetH) {
  const n = particles.activeCount;
  if (n <= 0) return;
  const pxScale = targetH / (2 * Math.tan(fovY / 2));
  gl.useProgram(progParticle);
  gl.uniformMatrix4fv(uParticle.u_view, false, vw);
  gl.uniformMatrix4fv(uParticle.u_proj, false, pj);
  gl.uniform3fv(uParticle.u_camPos, camPos);
  gl.uniform1f(uParticle.u_pxScale, pxScale);
  gl.uniform1f(uParticle.u_time, simT);
  gl.bindVertexArray(particleVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, particleVBO);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, particles.buffer.subarray(0, n * 8));
  setAdditive(true);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
}

function drawComposite() {
  gl.useProgram(progComposite);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, refl.tex);
  gl.uniform1i(uComposite.u_reflTex, 0);
  gl.uniformMatrix4fv(uComposite.u_invViewProj, false, invViewProj);
  gl.uniformMatrix4fv(uComposite.u_viewProjR, false, viewProjR);
  gl.uniform3fv(uComposite.u_camPos, cameraPos);
  gl.uniform1f(uComposite.u_time, simT);
  gl.uniform3fv(uComposite.u_whalePos, whaleCenter);
  gl.uniform3fv(uComposite.u_fogColor, FOG_COLOR);
  gl.uniform3fv(uComposite.u_glowDir, GLOW_DIR);
  gl.uniform4fv(uComposite.u_ripples, rippleData);
  gl.uniform1i(uComposite.u_rippleCount, rippleCount);
  setAdditive(false);
  drawFullscreen();
}

function drawBright(srcTex) {
  gl.useProgram(progBright);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.uniform1i(uBright.u_tex, 0);
  setAdditive(false);
  drawFullscreen();
}

function drawBlur(srcTex, dx, dy) {
  gl.useProgram(progBlur);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.uniform1i(uBlur.u_tex, 0);
  gl.uniform2f(uBlur.u_dir, dx, dy);
  setAdditive(false);
  drawFullscreen();
}

function drawFinal() {
  gl.useProgram(progFinal);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, main.tex);
  gl.uniform1i(uFinal.u_mainTex, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
  gl.uniform1i(uFinal.u_bloomTex, 1);
  gl.uniform1f(uFinal.u_time, simT);
  gl.uniform2f(uFinal.u_res, canvas.width, canvas.height);
  gl.uniform1f(uFinal.u_bloom, quality.bloom ? 0.40 : 0.0);
  setAdditive(false);
  drawFullscreen();
  gl.activeTexture(gl.TEXTURE0);
}

// ---------------------------------------------------------------- frame
function render() {
  const W = canvas.width, H = canvas.height;
  const camR = [cameraPos[0], -cameraPos[1], cameraPos[2]];

  // 1. planar reflection pass (half res, mirrored camera)
  gl.bindFramebuffer(gl.FRAMEBUFFER, refl.fbo);
  gl.viewport(0, 0, refl.w, refl.h);
  drawSky(progSky, uSky, invViewProjR, camR, simT);
  drawMesh(banksVAO, scenery.banksVerts, viewProjR, camR);
  drawMesh(nearVAO, scenery.nearVerts, viewProjR, camR);
  drawMesh(skiffVAO, scenery.skiffVerts, viewProjR, camR);
  drawWhale(whaleP, viewR, proj, camR, refl.h, false);
  if (calf.brightness > 0.01) drawWhale(calfP, viewR, proj, camR, refl.h, true);
  drawParticles(viewR, proj, camR, refl.h);
  drawWindows(viewR, proj, simT);

  // 2. main pass: sky/water composite, then scene elements
  gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
  gl.viewport(0, 0, W, H);
  drawComposite();
  drawMesh(banksVAO, scenery.banksVerts, viewProj, cameraPos);
  drawWhale(whaleP, view, proj, cameraPos, H, false);
  if (calf.brightness > 0.01) drawWhale(calfP, view, proj, cameraPos, H, true);
  drawParticles(view, proj, cameraPos, H);
  drawMesh(skiffVAO, scenery.skiffVerts, viewProj, cameraPos);
  drawMesh(nearVAO, scenery.nearVerts, viewProj, cameraPos);
  drawWindows(view, proj, simT);

  // 3. bloom chain (quarter res)
  if (quality.bloom) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
    gl.viewport(0, 0, bloomA.w, bloomA.h);
    drawBright(main.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
    gl.viewport(0, 0, bloomB.w, bloomB.h);
    drawBlur(bloomA.tex, 1.4 / bloomA.w, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
    gl.viewport(0, 0, bloomA.w, bloomA.h);
    drawBlur(bloomB.tex, 0, 1.4 / bloomA.h);
  }

  // 4. final to screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  drawFinal();
  gl.bindVertexArray(null);
}

function update(dt) {
  updateWhale(simT);
  updateCalf(simT);
  updateExhale(simT);
  buildWake();
  particles.update(dt, simT, whaleP);
  updateCamera(simT);
}

// ---------------------------------------------------------------- adaptive quality
let frameTimes = [];
let lastAdapt = 0;
function adapt(dtRaw, now) {
  if (noAdapt || quality.fixed) return;
  frameTimes.push(dtRaw);
  if (frameTimes.length > 50) frameTimes.shift();
  if (frameTimes.length === 50 && now - lastAdapt > 2500) {
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    if (avg > 0.024) {
      if (quality.lanternFrac > 0.55) {
        quality.lanternFrac = Math.max(0.55, quality.lanternFrac - 0.15);
      } else if (quality.bloom) {
        quality.bloom = false;
      } else if (quality.scale > 0.5) {
        quality.scale = Math.max(0.5, quality.scale * 0.85);
        resize();
      }
      lastAdapt = now;
      frameTimes = [];
    } else if (avg < 0.0135 && quality.scale < 1.0) {
      quality.scale = Math.min(1.0, quality.scale * 1.07);
      resize();
      lastAdapt = now;
      frameTimes = [];
    }
  }
}

// ---------------------------------------------------------------- loop
let frames = 0;
let last = performance.now();

function frame(now) {
  const dtRaw = Math.max(0.0001, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, dtRaw);
  if (!paused) simT += dt;
  update(dt);
  render();
  frames++;
  adapt(dtRaw, now);
  if (!paused) requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- hooks
window.__lt = {
  ready: false,
  get frames() { return frames; },
  get simT() { return simT; },
  setTime(t) {
    simT = t;
    update(0);
    render();
    frames++;
  },
  // advance the simulation without rendering every step (testing/preview)
  simulate(toT, step) {
    const dt = step || 0.05;
    let guard = 0;
    while (simT < toT && guard < 200000) {
      simT += dt;
      update(dt);
      guard++;
    }
    render();
    frames++;
    return simT;
  },
  pause() { paused = true; },
  resume() { paused = false; last = performance.now(); requestAnimationFrame(frame); },
  info() {
    return {
      frames, simT, lanterns: lanternCount,
      drawCount: Math.floor(lanternCount * quality.lanternFrac),
      particles: particles.activeCount,
      scale: quality.scale, bloom: quality.bloom,
      calf: calf.active, whalePhase, eyeBlink,
      canvas: [canvas.width, canvas.height],
      wakeCount, healT, ripples: rippleCount,
    };
  },
};

// ---------------------------------------------------------------- go
resize();
update(0);
render();
frames++;
window.__lt.ready = true;
if (!paused) {
  last = performance.now();
  requestAnimationFrame(frame);
}
