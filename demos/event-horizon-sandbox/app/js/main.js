// ═══════════════════════════════════════════════════════════════════════════
//  main.js — bootstrap, cinematic camera, slingshot interaction, render loop
// ═══════════════════════════════════════════════════════════════════════════

import { createRenderer, MAX_PREVIEW } from './renderer.js';
import { createSim, STAR_TYPES } from './sim.js';
import { initUI } from './ui.js';

const FOCAL = 1.35;
const DISK_OUT = 11.0;
const LAUNCH_R = 13.0;
const M_BH = 0.5;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const isco = (spin) => 3.0 - 2.0 * Math.pow(clamp(spin, 0, 0.999), 1.35);

// ── boot ────────────────────────────────────────────────────────────────────
const canvas = document.getElementById('scene');
const renderer = createRenderer(canvas);
const sim = createSim(renderer.pData);

const state = {
  mode: 'orbit',
  starType: 'giant',
  palette: 0,
  grid: true,
  jets: true,
  doppler: true,
  slowmo: false,
  hideui: false,
  spin: 0.72,
  lens: 1.0,
  diskTemp: 0.55,
  orbSpeed: 2.6,
};

const camera = {
  theta: 0.62, phi: 1.31, radius: 21.0,
  thetaT: 0.62, phiT: 1.31, radiusT: 21.0,
  lastInteract: -10,
  pos: [0, 0, 21.0],
  right: [1, 0, 0],
  up: [0, 1, 0],
  fwd: [0, 0, -1],
};

// ambient star: a red giant already beginning its slow approach
// (angular momentum tuned so the GR-corrected perihelion ≈ 4.5 stays clear
//  of its Roche limit — it precesses and glows at perihelion for a long while)
sim.spawnStar('giant', 12.5, 0.3, 0, -0.004, 0, -0.167);

// ── preview buffers ─────────────────────────────────────────────────────────
const previewPts = new Float32Array(MAX_PREVIEW * 3);
const prevData = new Float32Array(MAX_PREVIEW * 7);
let previewCount = 0;

// ── UI ──────────────────────────────────────────────────────────────────────
const ui = initUI({
  state,
  actions: {
    onPreset(name) {
      if (name === 'tde') sim.presetTDE();
      else if (name === 'binary') sim.presetBinary();
      else if (name === 'storm') sim.presetStorm();
      else if (name === 'quiescent') sim.presetQuiescent();
    },
    onMode() { drag = null; canvas.classList.remove('dragging'); },
  },
});

// ── camera ──────────────────────────────────────────────────────────────────
function updateCamera(dt, now) {
  if (now - camera.lastInteract > 2.5) {
    camera.thetaT += 0.042 * dt;                 // gentle cinematic drift
  }
  const k = 1 - Math.exp(-dt * 7.5);
  camera.theta += (camera.thetaT - camera.theta) * k;
  camera.phi += (camera.phiT - camera.phi) * k;
  camera.radius += (camera.radiusT - camera.radius) * k;

  const breath = 1 + 0.011 * Math.sin(now * 0.12);
  const sp = Math.sin(camera.phi), cp = Math.cos(camera.phi);
  const R = camera.radius * breath;
  const px = R * sp * Math.cos(camera.theta);
  const py = R * cp;
  const pz = R * sp * Math.sin(camera.theta);
  camera.pos[0] = px; camera.pos[1] = py; camera.pos[2] = pz;

  // basis: fwd → origin, right/up orthonormal
  let fx = -px, fy = -py, fz = -pz;
  let fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  // right = normalize(cross(fwd, worldUp)) = (-fz, 0, fx)
  let rx = -fz, ry = 0, rz = fx;
  let rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  // up = cross(right, fwd)
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  camera.fwd[0] = fx; camera.fwd[1] = fy; camera.fwd[2] = fz;
  camera.right[0] = rx; camera.right[1] = ry; camera.right[2] = rz;
  camera.up[0] = ux; camera.up[1] = uy; camera.up[2] = uz;
}

// ── screen → world rays (must match the raymarch shader exactly) ───────────
function screenRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const h = rect.height || 1;
  const uvx = (px - rect.width / 2) / h;
  const uvy = (h / 2 - py) / h;
  let dx = uvx * camera.right[0] + uvy * camera.up[0] + FOCAL * camera.fwd[0];
  let dy = uvx * camera.right[1] + uvy * camera.up[1] + FOCAL * camera.fwd[1];
  let dz = uvx * camera.right[2] + uvy * camera.up[2] + FOCAL * camera.fwd[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  return [dx / l, dy / l, dz / l];
}

function computeLaunchPoint(clientX, clientY) {
  const d = screenRay(clientX, clientY);
  const C = camera.pos;
  const cd = C[0] * d[0] + C[1] * d[1] + C[2] * d[2];
  const cc = C[0] * C[0] + C[1] * C[1] + C[2] * C[2] - LAUNCH_R * LAUNCH_R;
  const disc = cd * cd - cc;
  if (disc > 0) {
    const t = -cd - Math.sqrt(disc);
    if (t > 0.5) return [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t];
  }
  let t = -cd;
  if (t < 1) t = 1;
  const qx = C[0] + d[0] * t, qy = C[1] + d[1] * t, qz = C[2] + d[2] * t;
  const ql = Math.hypot(qx, qy, qz);
  if (ql < 0.5) {
    const cl = Math.hypot(C[0], C[1], C[2]) || 1;
    return [(C[0] / cl) * LAUNCH_R, (C[1] / cl) * LAUNCH_R, (C[2] / cl) * LAUNCH_R];
  }
  return [(qx / ql) * LAUNCH_R, (qy / ql) * LAUNCH_R, (qz / ql) * LAUNCH_R];
}

function computeLaunchVelocity() {
  const P = drag.launchP;
  const r = Math.hypot(P[0], P[1], P[2]) || 1;
  const vCirc = Math.sqrt(M_BH / r);
  // tangential direction in the disc's rotation sense: (Pz, 0, -Px)
  let tx = P[2], tz = -P[0];
  let tl = Math.hypot(tx, tz);
  if (tl < 1e-4) { tx = 1; tz = 0; tl = 1; }
  tx /= tl; tz /= tl;
  const dx = drag.x - drag.x0;
  const dy = drag.y - drag.y0;
  // drag maps to ≈0.85 velocity units per viewport height — a medium pull
  // yields a bound eccentric orbit (preview arcs toward the hole), a hard
  // pull exceeds escape speed (0.277 at r = 13) and slingshots out
  const scale = 0.85 / (canvas.clientHeight || 1);
  const bx = (dx * camera.right[0] - dy * camera.up[0]) * scale;
  const by = (dx * camera.right[1] - dy * camera.up[1]) * scale;
  const bz = (dx * camera.right[2] - dy * camera.up[2]) * scale;
  return [
    tx * vCirc * 0.85 + bx,
    by,
    tz * vCirc * 0.85 + bz,
  ];
}

function updatePreview() {
  const P = drag.launchP;
  const v = computeLaunchVelocity();
  previewCount = sim.integrateOrbit(P[0], P[1], P[2], v[0], v[1], v[2],
    previewPts, MAX_PREVIEW, 0.012);
  const t = STAR_TYPES[state.starType] || STAR_TYPES.giant;
  const sr = 0.5 + 0.5 * t.color[0];
  const sg = 0.5 + 0.5 * t.color[1];
  const sb = 0.5 + 0.5 * t.color[2];
  const n = Math.max(1, previewCount);
  for (let i = 0; i < previewCount; i++) {
    const o = i * 7;
    prevData[o] = previewPts[i * 3];
    prevData[o + 1] = previewPts[i * 3 + 1];
    prevData[o + 2] = previewPts[i * 3 + 2];
    const fade = Math.pow(1 - i / n, 1.0);
    const head = i < 3 ? 0.6 : 0;
    prevData[o + 3] = sr;
    prevData[o + 4] = sg;
    prevData[o + 5] = sb;
    prevData[o + 6] = clamp(1.6 * fade + 0.12 + head, 0, 2.2);
  }
}

// ── pointer interaction ─────────────────────────────────────────────────────
let drag = null;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  canvas.setPointerCapture(e.pointerId);
  drag = {
    x0: e.clientX, y0: e.clientY,
    x: e.clientX, y: e.clientY,
    launchP: state.mode === 'launch' ? computeLaunchPoint(e.clientX, e.clientY) : null,
  };
  camera.lastInteract = performance.now() / 1000;
  canvas.classList.add('dragging');
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (state.mode === 'orbit') {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    camera.thetaT -= dx * 0.0052;
    camera.phiT = clamp(camera.phiT - dy * 0.0052, 0.24, 2.90);
  }
  drag.x = e.clientX;
  drag.y = e.clientY;
  camera.lastInteract = performance.now() / 1000;
});

function endDrag(e) {
  if (!drag) return;
  if (state.mode === 'launch' && drag.launchP) {
    const v = computeLaunchVelocity();
    sim.spawnStar(state.starType, drag.launchP[0], drag.launchP[1], drag.launchP[2], v[0], v[1], v[2]);
  }
  drag = null;
  previewCount = 0;
  canvas.classList.remove('dragging');
  if (e && e.pointerId !== undefined) {
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camera.radiusT = clamp(camera.radiusT * Math.exp(e.deltaY * 0.0011), 7.0, 45);
  camera.lastInteract = performance.now() / 1000;
}, { passive: false });

// ── resize & adaptive internal resolution (no on-screen telemetry) ─────────
let renderScale = 1.0;
let emaFrame = 16;
let frameCounter = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(
    canvas.clientWidth * dpr * renderScale,
    canvas.clientHeight * dpr * renderScale
  );
}
window.addEventListener('resize', resize);
resize();

function adaptResolution(frameMs) {
  emaFrame = emaFrame * 0.94 + frameMs * 0.06;
  if (++frameCounter % 45 !== 0) return;
  if (emaFrame > 30 && renderScale > 0.55) {
    renderScale = Math.max(0.55, renderScale * 0.82);
    resize();
  } else if (emaFrame < 15 && renderScale < 1.0) {
    renderScale = Math.min(1.0, renderScale * 1.12);
    resize();
  }
}

// ── render loop ─────────────────────────────────────────────────────────────
let lastT = performance.now();

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  const realDt = clamp((nowMs - lastT) / 1000, 0.0005, 0.05);
  lastT = nowMs;

  const timeScale = state.slowmo ? 0.2 : 1.0;
  const dtSim = realDt * timeScale * state.orbSpeed;
  const dtEvent = realDt * timeScale;

  updateCamera(realDt, now);
  sim.step(dtSim, dtEvent, { diskIn: isco(state.spin) });

  // slingshot preview + launch marker
  const aiming = drag && state.mode === 'launch' && drag.launchP;
  if (aiming) {
    updatePreview();
    const t = STAR_TYPES[state.starType] || STAR_TYPES.giant;
    sim.appendSprite(drag.launchP[0], drag.launchP[1], drag.launchP[2],
      0.55 + 0.45 * t.color[0], 0.55 + 0.45 * t.color[1], 0.55 + 0.45 * t.color[2],
      t.size * 0.9, 1);
  }

  const w = canvas.width, h = canvas.height;
  const aspect = w / h;
  renderer.beginFrame();
  const viewProj = renderer.setViewProj(
    camera.pos, camera.right, camera.up, camera.fwd, FOCAL, aspect);

  renderer.drawRaymarch({
    camPos: camera.pos,
    camRight: camera.right,
    camUp: camera.up,
    camFwd: camera.fwd,
    focal: FOCAL,
    time: sim.simTime,
    spin: state.spin,
    lens: state.lens,
    diskTemp: state.diskTemp,
    doppler: state.doppler ? 1 : 0,
    jets: state.jets ? 1 : 0,
    jetSurge: sim.jetSurge,
    surgePhase: sim.surgePhase,
    diskBoost: sim.diskBoost,
    palette: state.palette,
    diskIn: isco(state.spin),
    diskOut: DISK_OUT,
    exposure: 1.15,
  });

  if (state.grid) {
    renderer.drawGrid(camera.pos, viewProj, state.lens, sim.simTime,
      4.0, 1.0, sim.rips, sim.ripCount);
  }

  renderer.drawParticles(sim.renderCount, camera.pos, viewProj, state.lens,
    FOCAL * h / 2);

  if (aiming && previewCount >= 2) {
    renderer.drawPreview(camera.pos, viewProj, state.lens, prevData, previewCount);
  }

  adaptResolution(realDt * 1000);
}

requestAnimationFrame(frame);