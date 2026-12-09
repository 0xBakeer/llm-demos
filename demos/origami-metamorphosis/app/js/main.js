// main.js — ORIGAMI METAMORPHOSIS entry point.
//
// Wires the gallery renderer, the four kinematic architectures, the crane
// murmuration, pointer harmonics and the corner dock into one living loop.

import { Renderer } from './renderer.js';
import { THEMES } from './themes.js';
import { MiuraCanopy, WaterbombBloom, HyperbolicSaddle } from './kinematics.js';
import { Flock } from './cranes.js';
import { initUI } from './ui.js';
import { clamp, norm3, dot3 } from './mathlib.js';

const canvas = document.getElementById('gl');
const renderer = new Renderer(canvas);

const state = {
  mode: 0,          // 0 Miura · 1 Cranes · 2 Waterbomb · 3 Saddle
  theme: 0,
  foldBase: 0.52,
  breathe: true,
  wind: 1.0,
  tempo: 1.0,
  blueprint: false,
};

const miura = new MiuraCanopy();
const waterbomb = new WaterbombBloom();
const saddle = new HyperbolicSaddle();
const flock = new Flock();
const archs = [miura, null, waterbomb, saddle];

// buffers (sized for the largest architecture: 128 cranes × 48 verts)
const paperBuf = new Float32Array(62000);
const lineBuf = new Float32Array(20000);
const lineArr = [];

const CAM_TARGETS = [
  [0, 4.9, 0],   // canopy
  [0, 3.6, 0],   // crane lattice
  [0, 2.6, 0],   // waterbomb
  [0, 3.1, 0],   // saddle
];

// Per-mode camera distance: the hyperbolic saddle is the widest sculpture
// (twisted square skirt ~±9.6 units), so it gets a slightly pulled-back
// framing to keep the whole form comfortably inside the frame.
const CAM_DISTS = [14.5, 14.5, 14.5, 17.2];

let time = 0;
let breatheT = 0;
let foldPhase = state.foldBase;
let rippleS = 0;
let pointerActive = false;
let pointerWorld = [0, 4, 0];
let lastReleased = false;

const ui = initUI(state, {
  setMode(m) {
    const veil = document.getElementById('veil');
    veil.classList.add('on');
    setTimeout(() => {
      state.mode = m;
      renderer.cam.setTarget(CAM_TARGETS[m]);
      renderer.cam.tDist = CAM_DISTS[m];
      if (m === 1 && foldPhase < 0.6) flock.regroup();
      veil.classList.remove('on');
    }, 380);
  },
  setTheme(t) { state.theme = t; },
  pulse() {
    if (state.mode === 1) {
      flock.burst();
    } else {
      const t = CAM_TARGETS[state.mode];
      archs[state.mode].addWave([t[0], t[1], t[2]], 1.7);
    }
  },
  flockToggle() {
    if (flock.released) flock.regroup();
    else flock.release();
    ui.setFlockLabel(flock.released);
  },
});

// ——— pointer → world (sphere pick around the sculpture) ———
function pointerToWorld(ndcX, ndcY) {
  const { origin, dir } = renderer.ray(ndcX, ndcY);
  const c = [0, state.mode === 1 ? 4.2 : 3.8, 0];
  const R = state.mode === 1 ? 13.5 : 10.5;
  const oc = [origin[0] - c[0], origin[1] - c[1], origin[2] - c[2]];
  const b = dot3(oc, dir);
  const cc = dot3(oc, oc) - R * R;
  const disc = b * b - cc;
  if (disc > 0) {
    let t = -b - Math.sqrt(disc);
    if (t < 0) t = -b + Math.sqrt(disc);
    if (t > 0) return [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
  }
  const t = Math.max(0, -b);
  return [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
}

// ——— canvas input ———
let dragging = false;
let lastX = 0, lastY = 0, downT = 0, moved = 0;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  moved = 0;
  downT = performance.now();
  lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
  if (dragging) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    moved += Math.abs(dx) + Math.abs(dy);
    renderer.cam.orbit(dx, dy);
    lastX = e.clientX; lastY = e.clientY;
  }
  pointerWorld = pointerToWorld(ndcX, ndcY);
  pointerActive = true;
});

canvas.addEventListener('pointerup', (e) => {
  dragging = false;
  if (moved < 6 && performance.now() - downT < 420) {
    // harmonic fold wave / wingbeat burst
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const p = pointerToWorld(ndcX, ndcY);
    if (state.mode === 1) flock.burst();
    else archs[state.mode].addWave(p, 1.35);
  }
});

canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('pointerleave', () => { pointerActive = false; dragging = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  renderer.cam.zoom(e.deltaY);
}, { passive: false });

// ——— the loop ———
let prevNow = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - prevNow) / 1000);
  prevNow = now;
  time += dt;

  const adt = dt * state.tempo;

  // fold phase: slider base + auto-breathe cycle
  if (state.breathe) breatheT += adt * 0.55;
  const breatheAmp = state.breathe ? 0.24 : 0;
  foldPhase = clamp(state.foldBase + Math.sin(breatheT) * breatheAmp, 0, 1);

  // ripple strength eases toward the wind setting while the pointer is over
  // the sculpture, and relaxes when it leaves
  const targetRipple = pointerActive ? state.wind : 0;
  rippleS += (targetRipple - rippleS) * Math.min(1, dt * 5);

  // crane auto-release once the lattice has fully awakened
  if (state.mode === 1 && !flock.released && foldPhase > 0.965) {
    flock.release();
  }
  if (flock.released !== lastReleased) {
    lastReleased = flock.released;
    ui.setFlockLabel(flock.released);
    if (state.mode === 1) {
      renderer.cam.setTarget(flock.released ? [0, 4.6, 0] : CAM_TARGETS[1]);
    }
  }

  // update the active architecture
  if (state.mode === 1) {
    flock.setPointer(pointerWorld, pointerActive);
    flock.update(adt, foldPhase, state.wind);
  } else {
    archs[state.mode].ripple.p = pointerWorld;
    archs[state.mode].ripple.s = rippleS;
    archs[state.mode].update(adt);
  }

  // build geometry
  let paperCount = 0;
  if (state.mode === 1) {
    paperCount = flock.build(paperBuf);
  } else {
    paperCount = archs[state.mode].build(foldPhase, rippleS, paperBuf);
  }

  // blueprint crease lines
  let lineCount = 0;
  if (state.blueprint) {
    lineArr.length = 0;
    if (state.mode === 1) flock.buildLines(lineArr);
    else archs[state.mode].buildLines(foldPhase, rippleS, lineArr);
    const n = Math.min(lineArr.length, lineBuf.length);
    for (let i = 0; i < n; i++) lineBuf[i] = lineArr[i];
    lineCount = Math.floor(n / 7);
  }

  renderer.render({
    theme: THEMES[state.theme],
    time,
    dt,
    paperData: paperBuf,
    paperCount,
    lineData: lineBuf,
    lineCount,
    blueprint: state.blueprint,
  });

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);