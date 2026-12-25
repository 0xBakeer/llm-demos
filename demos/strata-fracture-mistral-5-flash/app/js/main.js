/* STRATA FRACTURE — application orchestration, interaction and UI. */

import {
  Renderer,
  OrbitCamera,
  V3,
  quatFromEuler,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
} from './renderer.js';
import {
  buildTerrainMesh,
  buildWaterMesh,
  buildScenery,
  canyonHeight,
  canyonCenter,
  isInRiver,
  terrainNormal,
  WATER_Y,
} from './world.js';
import { buildStructure as createStructure, STRUCTURE_NAMES } from './structures.js';
import { StructuralSystem } from './physics.js';
import { Effects } from './effects.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const SUN_DIR = V3.normalize([-0.72, 0.14, -0.38]);
const SUN_COLOR = [1.0, 0.68, 0.40];
const SKY_COLOR = [0.38, 0.50, 0.68];
const FOG_COLOR = [0.78, 0.62, 0.48];

const debug = {
  ready: false,
  errors: [],
  structures: ['bridge', 'aqueduct', 'tower'],
};
window.__STRATA__ = debug;
window.addEventListener('error', (event) => {
  debug.errors.push(event.message || String(event.error || 'unknown error'));
});
window.addEventListener('unhandledrejection', (event) => {
  debug.errors.push(String(event.reason || 'unhandled rejection'));
});

const canvas = document.getElementById('gl');
const boot = document.getElementById('boot');
const bootCopy = boot ? boot.querySelector('.boot-copy') : null;
const flashEl = document.getElementById('flash');
const toastEl = document.getElementById('toast');
const reticleEl = document.getElementById('reticle');
const fxOverlay = document.getElementById('fx-overlay');
const laserGlow = document.getElementById('laser-glow');
const laserLine = document.getElementById('laser-line');
const laserDot = document.getElementById('laser-dot');
const brandSubtitle = document.getElementById('brand-subtitle');
const dock = document.getElementById('dock');
const collapseButton = document.getElementById('collapse-dock');
const restoreButton = document.getElementById('restore-ui');
const structureSelect = document.getElementById('structure-select');
const quakeSlider = document.getElementById('quake-slider');
const strengthSlider = document.getElementById('strength-slider');
const quakeValue = document.getElementById('quake-value');
const strengthValue = document.getElementById('strength-value');
const modeHelp = document.getElementById('mode-help');
const xrayButton = document.getElementById('toggle-xray');
const hideUiButton = document.getElementById('toggle-ui');
const bulletButton = document.getElementById('trigger-bullet');
const quakeButton = document.getElementById('trigger-quake');
const windButton = document.getElementById('trigger-wind');
const rebuildButton = document.getElementById('trigger-rebuild');
const modeButtons = Array.from(document.querySelectorAll('.mode-pill'));

const state = {
  renderer: null,
  camera: new OrbitCamera(),
  effects: new Effects(),
  structure: null,
  physics: null,
  structureName: 'bridge',
  vehicles: [],
  scenery: null,
  mode: 'orbit',
  xray: false,
  bullet: false,
  uiHidden: false,
  quakeIntensity: 0.78,
  materialStrength: 1.0,
  stressGain: 7.0,
  stressGainOverride: null,
  solverOverride: false,
  paused: false,
  iterations: 12,
  substeps: 4,
  stiffnessScale: 1.0,
  gravity: 9.81,
  build: 1,
  building: false,
  simTime: 0,
  realTime: 0,
  lastTime: 0,
  booted: false,
  pointer: {
    down: false,
    button: 0,
    orbiting: false,
    laser: false,
    lastX: 0,
    lastY: 0,
    startX: 0,
    startY: 0,
    pointerId: null,
  },
  laserPath: [],
  toastTimer: 0,
  frameCount: 0,
};

const query = new URLSearchParams(window.location.search);
const stressGainParam = query.get('stressGain');
state.stressGainOverride = stressGainParam !== null ? clamp(Number(stressGainParam), 0.01, 30) : null;
state.stressGain = state.stressGainOverride ?? 7.0;
state.solverOverride = query.has('iterations') || query.has('substeps') || query.has('stiffness') || query.has('gravity');
state.paused = query.get('paused') === '1';
state.iterations = clamp(Number(query.get('iterations') || 12), 1, 30);
state.substeps = clamp(Number(query.get('substeps') || 4), 1, 8);
state.stiffnessScale = clamp(Number(query.get('stiffness') || 1), 0.1, 1);
state.gravity = clamp(Number(query.get('gravity') || 9.81), 1, 20);
const initialStructure = query.get('structure') || 'bridge';

const MODE_HELP = {
  orbit: 'Drag to orbit the diorama. Scroll to move closer.',
  laser: 'Drag a plasma line across cables, trusses or piers to sever them.',
  pendulum: 'Click a member to release a bronze wrecking sphere.',
  meteor: 'Click the structure or canyon to call down a meteoroid.',
};

function showToast(message, duration = 2300) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toastEl.classList.remove('visible'), duration);
}

function setMode(mode) {
  if (!MODE_HELP[mode]) return;
  state.mode = mode;
  document.body.dataset.mode = mode;
  for (const button of modeButtons) {
    button.classList.toggle('active', button.dataset.mode === mode);
  }
  if (modeHelp) modeHelp.textContent = MODE_HELP[mode];
  if (mode !== 'laser') hideLaserOverlay();
}

function hideLaserOverlay() {
  if (!fxOverlay) return;
  fxOverlay.classList.remove('active');
  state.laserPath = [];
  state.pointer.laser = false;
  if (laserGlow) laserGlow.setAttribute('points', '');
  if (laserLine) laserLine.setAttribute('points', '');
  if (laserDot) {
    laserDot.setAttribute('cx', '-100');
    laserDot.setAttribute('cy', '-100');
  }
}

function updateLaserOverlay() {
  if (!fxOverlay || !state.laserPath.length) return;
  const points = state.laserPath.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  if (laserGlow) laserGlow.setAttribute('points', points);
  if (laserLine) laserLine.setAttribute('points', points);
  const last = state.laserPath[state.laserPath.length - 1];
  if (laserDot) {
    laserDot.setAttribute('cx', last.x.toFixed(1));
    laserDot.setAttribute('cy', last.y.toFixed(1));
  }
  fxOverlay.classList.add('active');
}

function rebuildStructure(name, animate = true) {
  if (!STRUCTURE_NAMES[name]) name = 'bridge';
  const def = createStructure(name);
  const solver = def.meta.solver || {};
  const iterations = state.solverOverride ? state.iterations : (solver.iterations ?? state.iterations);
  const substeps = state.solverOverride ? state.substeps : (solver.substeps ?? state.substeps);
  const stiffnessScale = state.solverOverride ? state.stiffnessScale : (solver.stiffnessScale ?? state.stiffnessScale);
  const gravity = state.solverOverride ? state.gravity : (solver.gravity ?? state.gravity);
  const stressGain = state.stressGainOverride ?? def.meta.stressGain ?? 7.0;
  state.stressGain = stressGain;
  state.structureName = name;
  state.structure = def;
  state.physics = new StructuralSystem(def, {
    materialStrength: state.materialStrength,
    stressGain,
    iterations,
    substeps,
    stiffnessScale,
    gravity,
  });
  state.physics.setMaterialStrength(state.materialStrength);

  /* Decorative visual-only beams (glass panels, light strips, channel water)
     are pinned in place. Tie each one to its nearest live structural node so
     it can be hidden once that part of the structure tears away, instead of
     floating in mid-air during a collapse. */
  for (const beam of def.beams) {
    if (!beam.visualOnly) continue;
    const A = def.nodes[beam.a];
    const B = def.nodes[beam.b];
    const mx = (A.baseX + B.baseX) * 0.5;
    const my = (A.baseY + B.baseY) * 0.5;
    const mz = (A.baseZ + B.baseZ) * 0.5;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < def.nodes.length; i++) {
      const n = def.nodes[i];
      if (n.pinned) continue;
      const dx = n.baseX - mx;
      const dy = n.baseY - my;
      const dz = n.baseZ - mz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    beam.followNode = best;
  }
  state.vehicles = def.vehicles.map((v) => ({
    ...v,
    quat: [0, 0, 0, 1],
    angVel: [0, 0, 0],
    state: 'driving',
    life: 0,
    respawn: 0,
    inWater: false,
  }));
  state.effects.clearStructureEffects();
  state.build = animate ? 0 : 1;
  state.building = animate;
  state.physics.enabled = !animate;

  const cam = def.meta.camera;
  state.camera.setView(cam.target, cam.distance, cam.yaw, cam.pitch, !animate);
  if (brandSubtitle) brandSubtitle.textContent = def.meta.subtitle;
  if (structureSelect) structureSelect.value = name;

  if (animate) {
    showToast(`${def.meta.title} · reconstructing`);
  } else {
    showToast(`${def.meta.title} · online`, 1800);
  }
}

function doQuake() {
  if (!state.physics) return;
  const intensity = Math.max(0.18, state.quakeIntensity);
  state.physics.triggerQuake(intensity, 7.8);
  state.effects.quakeBurst();
  state.camera.addShake(0.7);
  showToast('Seismic rupture · fault plates shearing');
  pulseButton(quakeButton, 1100);
}

function doWind() {
  if (!state.physics) return;
  state.physics.triggerWind(9.8);
  state.effects.windBurst();
  showToast('Cross-canyon gale · torsional resonance');
  pulseButton(windButton, 1100);
}

function pulseButton(button, duration = 800) {
  if (!button) return;
  button.classList.add('active');
  setTimeout(() => button.classList.remove('active'), duration);
}

function toggleBullet() {
  state.bullet = !state.bullet;
  if (bulletButton) {
    bulletButton.classList.toggle('active', state.bullet);
    const stateEl = bulletButton.querySelector('.toggle-state');
    if (stateEl) stateEl.textContent = state.bullet ? 'ON' : '';
  }
  showToast(state.bullet ? 'Bullet-time engaged' : 'Real time restored', 1700);
}

function toggleXray() {
  state.xray = !state.xray;
  document.body.classList.toggle('xray', state.xray);
  if (xrayButton) {
    xrayButton.classList.toggle('active', state.xray);
    const stateEl = xrayButton.querySelector('.toggle-state');
    if (stateEl) stateEl.textContent = state.xray ? 'ON' : 'OFF';
  }
  showToast(state.xray ? 'Stress field visualization' : 'Architectural materials restored', 1800);
}

function toggleUi(force) {
  state.uiHidden = typeof force === 'boolean' ? force : !state.uiHidden;
  document.body.classList.toggle('ui-hidden', state.uiHidden);
  if (hideUiButton) {
    const stateEl = hideUiButton.querySelector('.toggle-state');
    if (stateEl) stateEl.textContent = state.uiHidden ? 'H' : 'H';
  }
}

function handlePhysicsEvents(events) {
  if (!events || !events.length || !state.physics) return;
  for (const event of events) {
    if (event.type === 'break') {
      state.effects.handleBreak(event, state.physics);
      if (state.structureName === 'aqueduct' && event.tag && event.tag.includes('channel')) {
        hideAqueductWaterNear(event.point[0]);
      }
    } else if (event.type === 'splash') {
      state.effects.spawnSplash(event.point, event.strength);
    } else if (event.type === 'impact') {
      state.effects.spawnDust(event.point, 12, {
        spread: 1.4,
        up: 2.0,
        color: event.material === 'rock' ? [0.62, 0.52, 0.4] : [0.55, 0.52, 0.48],
        size: 1.1,
        life: 2.4,
        alpha: 0.4,
      });
      if (event.strength > 0.8 && Math.random() < 0.4) {
        state.effects.spawnSparks(event.point, 4, { speed: 4, color: [1.0, 0.62, 0.25], size: 0.6 });
      }
    }
  }
}

function hideAqueductWaterNear(x) {
  if (!state.structure) return;
  for (const beam of state.structure.beams) {
    if (beam.tag !== 'channelWater' || beam.hidden) continue;
    const A = state.physics.nodes[beam.a];
    const B = state.physics.nodes[beam.b];
    const midX = (A.x + B.x) * 0.5;
    if (Math.abs(midX - x) < 7.5) beam.hidden = true;
  }
}

/* ------------------------------------------------------------------ */
/* Picking                                                            */
/* ------------------------------------------------------------------ */

function canvasRect() {
  return canvas.getBoundingClientRect();
}

function projectPoint(point) {
  const m = state.camera.viewProj;
  const x = point[0], y = point[1], z = point[2];
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (cw <= 0.001) return null;
  const rect = canvasRect();
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * rect.width,
    y: (1 - (ndcY * 0.5 + 0.5)) * rect.height,
    z: cz / cw,
    w: cw,
  };
}

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const denom = abx * abx + aby * aby;
  const t = denom > 1e-6 ? clamp((apx * abx + apy * aby) / denom, 0, 1) : 0;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return { distance: Math.hypot(dx, dy), t };
}

function pickBeam(clientX, clientY, threshold = 18) {
  if (!state.structure || !state.physics) return null;
  const rect = canvasRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  let best = null;
  let bestDistance = threshold;

  for (let bi = 0; bi < state.structure.beams.length; bi++) {
    const beam = state.structure.beams[bi];
    if (beam.broken || beam.hidden || beam.visualOnly || beam.noRender) continue;
    const A = state.physics.nodes[beam.a];
    const B = state.physics.nodes[beam.b];
    const pa = projectPoint([A.x, A.y, A.z]);
    const pb = projectPoint([B.x, B.y, B.z]);
    if (!pa || !pb) continue;
    const hit = pointSegmentDistance(px, py, pa.x, pa.y, pb.x, pb.y);
    if (hit.distance < bestDistance) {
      bestDistance = hit.distance;
      best = {
        beamIndex: bi,
        beam,
        distance: hit.distance,
        t: hit.t,
        point: [
          lerp(A.x, B.x, hit.t),
          lerp(A.y, B.y, hit.t),
          lerp(A.z, B.z, hit.t),
        ],
        start: [A.x, A.y, A.z],
        end: [B.x, B.y, B.z],
      };
    }
  }
  return best;
}

function pickBeamsAlongPath(path, threshold = 16) {
  if (!state.structure || !state.physics || path.length < 2) return [];
  const rect = canvasRect();
  const points = path.map((p) => ({ x: p.x - rect.left, y: p.y - rect.top }));
  const hits = [];

  for (let bi = 0; bi < state.structure.beams.length; bi++) {
    const beam = state.structure.beams[bi];
    if (beam.broken || beam.hidden || beam.visualOnly || beam.noRender) continue;
    const A = state.physics.nodes[beam.a];
    const B = state.physics.nodes[beam.b];
    const pa = projectPoint([A.x, A.y, A.z]);
    const pb = projectPoint([B.x, B.y, B.z]);
    if (!pa || !pb) continue;

    let bestDistance = Infinity;
    let bestT = 0;
    for (const p of points) {
      const hit = pointSegmentDistance(p.x, p.y, pa.x, pa.y, pb.x, pb.y);
      if (hit.distance < bestDistance) {
        bestDistance = hit.distance;
        bestT = hit.t;
      }
    }
    if (bestDistance < threshold) {
      hits.push({
        beamIndex: bi,
        beam,
        distance: bestDistance,
        t: bestT,
        point: [
          lerp(A.x, B.x, bestT),
          lerp(A.y, B.y, bestT),
          lerp(A.z, B.z, bestT),
        ],
        start: [A.x, A.y, A.z],
        end: [B.x, B.y, B.z],
      });
    }
  }

  hits.sort((a, b) => a.distance - b.distance);
  return hits.slice(0, 14);
}

function unproject(ndcX, ndcY, ndcZ) {
  const m = state.camera.invViewProj;
  const x = ndcX, y = ndcY, z = ndcZ;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

function pickTerrain(clientX, clientY) {
  const rect = canvasRect();
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
  const near = unproject(ndcX, ndcY, -1);
  const far = unproject(ndcX, ndcY, 1);
  let dx = far[0] - near[0];
  let dy = far[1] - near[1];
  let dz = far[2] - near[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  const origin = state.camera.position;

  let prevT = 0;
  for (let t = 0.8; t < 340; t += 0.7) {
    const x = origin[0] + dx * t;
    const y = origin[1] + dy * t;
    const z = origin[2] + dz * t;
    if (y <= WATER_Y && isInRiver(x, z)) {
      return [x, WATER_Y, z];
    }
    const h = canyonHeight(x, z);
    if (y <= h) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) * 0.5;
        const mx = origin[0] + dx * mid;
        const my = origin[1] + dy * mid;
        const mz = origin[2] + dz * mid;
        if (my <= canyonHeight(mx, mz)) hi = mid;
        else lo = mid;
      }
      const ft = (lo + hi) * 0.5;
      return [origin[0] + dx * ft, origin[1] + dy * ft, origin[2] + dz * ft];
    }
    prevT = t;
  }
  return null;
}

function pickTarget(clientX, clientY) {
  const beam = pickBeam(clientX, clientY, 22);
  if (beam) return { type: 'structure', point: beam.point, beamIndex: beam.beamIndex, beam };
  const terrain = pickTerrain(clientX, clientY);
  if (terrain) return { type: 'terrain', point: terrain };
  return null;
}

/* ------------------------------------------------------------------ */
/* Pointer interaction                                                */
/* ------------------------------------------------------------------ */

function localPointer(event) {
  const rect = canvasRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onPointerDown(event) {
  if (event.button === 2 || event.button === 1 || state.mode === 'orbit') {
    state.pointer.down = true;
    state.pointer.orbiting = true;
    state.pointer.button = event.button;
    state.pointer.lastX = event.clientX;
    state.pointer.lastY = event.clientY;
    state.pointer.pointerId = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }

  if (event.button !== 0) return;
  const p = localPointer(event);

  if (state.mode === 'laser') {
    state.pointer.down = true;
    state.pointer.laser = true;
    state.pointer.pointerId = event.pointerId;
    state.laserPath = [p];
    updateLaserOverlay();
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }

  if (state.mode === 'pendulum') {
    const hit = pickBeam(event.clientX, event.clientY, 24);
    if (hit) {
      state.effects.spawnPendulum(hit.point);
      showToast('Wrecking pendulum released', 1600);
    } else {
      showToast('Aim at a structural member', 1400);
    }
    event.preventDefault();
    return;
  }

  if (state.mode === 'meteor') {
    const target = pickTarget(event.clientX, event.clientY);
    if (target) {
      state.effects.spawnMeteor(target.point);
      showToast(target.type === 'structure' ? 'Meteoroid locked on structure' : 'Meteoroid locked on canyon', 1600);
    }
    event.preventDefault();
  }
}

function onPointerMove(event) {
  const p = localPointer(event);
  if (reticleEl && (state.mode === 'meteor' || state.mode === 'pendulum')) {
    reticleEl.style.left = `${event.clientX}px`;
    reticleEl.style.top = `${event.clientY}px`;
  }

  if (state.pointer.orbiting && state.pointer.down) {
    const dx = event.clientX - state.pointer.lastX;
    const dy = event.clientY - state.pointer.lastY;
    state.pointer.lastX = event.clientX;
    state.pointer.lastY = event.clientY;
    state.camera.orbit(dx, dy);
    return;
  }

  if (state.pointer.laser && state.pointer.down) {
    const last = state.laserPath[state.laserPath.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 3.2) {
      state.laserPath.push(p);
      updateLaserOverlay();
    }
  }
}

function onPointerUp(event) {
  if (state.pointer.orbiting) {
    state.pointer.orbiting = false;
    state.pointer.down = false;
    if (state.pointer.pointerId !== null && canvas.hasPointerCapture(state.pointer.pointerId)) {
      canvas.releasePointerCapture(state.pointer.pointerId);
    }
    state.pointer.pointerId = null;
    return;
  }

  if (state.pointer.laser) {
    state.pointer.laser = false;
    state.pointer.down = false;
    if (state.pointer.pointerId !== null && canvas.hasPointerCapture(state.pointer.pointerId)) {
      canvas.releasePointerCapture(state.pointer.pointerId);
    }
    state.pointer.pointerId = null;

    const hits = pickBeamsAlongPath(state.laserPath, 17);
    if (hits.length && state.physics) {
      let cut = 0;
      for (const hit of hits) {
        if (state.physics.cutBeam(hit.beamIndex, hit.point)) {
          cut++;
          state.effects.addCutFlash(hit.start, hit.end);
          state.effects.spawnSparks(hit.point, 8, { speed: 9, color: [1.0, 0.28, 0.12], size: 1.0 });
          state.effects.spawnDust(hit.point, 3, {
            spread: 0.8, up: 1.2, color: [0.55, 0.5, 0.45], size: 0.7, life: 1.4, alpha: 0.35,
          });
          /* The plasma arc vaporizes a small halo around each cut so
             severed sections, including concealed mortar joints, fail. */
          state.physics.damageArea(hit.point, 1.0, 0.55);
        }
      }
      if (cut) {
        state.effects.shake = Math.min(1.2, state.effects.shake + 0.12 * cut);
        showToast(`Plasma cut · ${cut} member${cut === 1 ? '' : 's'} severed`, 1800);
      }
    }
    setTimeout(hideLaserOverlay, 140);
  }
}

function onWheel(event) {
  event.preventDefault();
  state.camera.zoom(event.deltaY);
}

/* ------------------------------------------------------------------ */
/* Vehicles                                                           */
/* ------------------------------------------------------------------ */

function rotateVec(q, v) {
  const x = v[0], y = v[1], z = v[2];
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function integrateVehicleQuat(q, wx, wy, wz, dt) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const hx = wx * 0.5 * dt;
  const hy = wy * 0.5 * dt;
  const hz = wz * 0.5 * dt;
  return quatNormalize([
    qx + (qw * hx + qy * hz - qz * hy),
    qy + (qw * hy + qz * hx - qx * hz),
    qz + (qw * hz + qx * hy - qy * hx),
    qw + (-qx * hx - qy * hy - qz * hz),
  ]);
}

function sampleDeck(x) {
  const meta = state.structure.meta;
  const path = meta.vehiclePath;
  if (!path || !path.length) return null;
  const nodes = state.physics.nodes;
  const t = clamp((x - meta.deckMinX) / (meta.deckMaxX - meta.deckMinX), 0, 1) * (path.length - 1);
  const i = Math.floor(t);
  const f = t - i;
  const a = nodes[path[i]];
  const b = nodes[path[Math.min(i + 1, path.length - 1)]];
  return {
    x: lerp(a.x, b.x, f),
    y: lerp(a.y, b.y, f),
    z: lerp(a.z, b.z, f),
    dx: b.x - a.x,
    dy: b.y - a.y,
    dz: b.z - a.z,
    index: i,
  };
}

function deckBrokenNear(x) {
  if (!state.structure) return false;
  for (const beam of state.structure.beams) {
    if (!beam.broken) continue;
    if (!beam.tag || !(beam.tag.includes('deck') || beam.tag.includes('truss') || beam.tag.includes('ramp'))) continue;
    const A = state.physics.nodes[beam.a];
    const B = state.physics.nodes[beam.b];
    const midX = (A.x + B.x) * 0.5;
    if (Math.abs(midX - x) < 2.2) return true;
  }
  return false;
}

function startVehicleFall(v, sample) {
  const len = Math.hypot(sample.dx, sample.dy, sample.dz) || 1;
  v.state = 'falling';
  v.vx = (sample.dx / len) * v.speed * v.dir + (Math.random() * 2 - 1) * 1.5;
  v.vy = 1.8 + Math.random() * 1.5;
  v.vz = (Math.random() * 2 - 1) * 2.0;
  v.angVel = [(Math.random() * 2 - 1) * 4, (Math.random() * 2 - 1) * 4, (Math.random() * 2 - 1) * 5];
  v.life = 7.5;
  v.inWater = false;
}

function updateVehicles(dt) {
  if (!state.structure || state.structureName !== 'bridge' || !state.physics) return;
  const meta = state.structure.meta;
  if (!meta.vehiclePath) return;
  if (state.building || state.build < 0.92) return;

  for (const v of state.vehicles) {
    if (v.state === 'driving') {
      v.s += v.speed * v.dir * dt;
      if (v.s > meta.deckMaxX) v.s = meta.deckMinX + 0.5;
      if (v.s < meta.deckMinX) v.s = meta.deckMaxX - 0.5;

      const sample = sampleDeck(v.s);
      if (!sample) continue;
      const slope = Math.abs(sample.dy) / Math.max(0.2, Math.abs(sample.dx));
      if (deckBrokenNear(v.s) || slope > 0.62) {
        startVehicleFall(v, sample);
        continue;
      }

      const stationIndex = clamp(Math.round((v.s - meta.deckMinX) / (meta.deckMaxX - meta.deckMinX) * (meta.deckEdges.center.length - 1)), 0, meta.deckEdges.center.length - 1);
      const left = state.physics.nodes[meta.deckEdges.left[stationIndex]];
      const right = state.physics.nodes[meta.deckEdges.right[stationIndex]];
      const rollSlope = (right.y - left.y) / Math.max(0.1, meta.deckHalfWidth * 2);

      v.x = sample.x;
      v.y = sample.y + 0.42 + v.lane * rollSlope;
      v.z = v.lane;
      const fwdX = sample.dx * v.dir;
      const fwdY = sample.dy * v.dir;
      const fwdZ = sample.dz * v.dir;
      const flen = Math.hypot(fwdX, fwdY, fwdZ) || 1;
      const fx = fwdX / flen;
      const fy = fwdY / flen;
      const fz = fwdZ / flen;
      const pitch = Math.asin(clamp(fy, -1, 1));
      const yaw = Math.atan2(-fz, fx);
      const roll = Math.atan(rollSlope) + Math.sin(state.simTime * 2.1 + v.phase) * 0.018;
      v.quat = quatFromEuler(pitch, yaw, roll);
      v.forward = [fx, fy, fz];
    } else if (v.state === 'falling') {
      v.life -= dt;
      v.vy -= 9.81 * dt;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      v.z += v.vz * dt;
      v.quat = integrateVehicleQuat(v.quat, v.angVel[0], v.angVel[1], v.angVel[2], dt);
      const ground = canyonHeight(v.x, v.z);
      if (v.y < ground + 0.35) {
        v.y = ground + 0.35;
        v.vy *= -0.18;
        v.vx *= 0.7;
        v.vz *= 0.7;
        v.angVel[0] *= 0.7;
        v.angVel[1] *= 0.7;
        v.angVel[2] *= 0.7;
        if (Math.abs(v.vy) > 2.5) {
          state.effects.spawnDust([v.x, ground + 0.2, v.z], 10, {
            spread: 1.2, up: 1.6, color: [0.6, 0.52, 0.42], size: 0.9, life: 2.0, alpha: 0.4,
          });
        }
      }
      if (v.y < WATER_Y && isInRiver(v.x, v.z)) {
        if (!v.inWater) {
          v.inWater = true;
          state.effects.spawnSplash([v.x, WATER_Y, v.z], 1.1);
        }
        v.vx *= 0.94;
        v.vy *= 0.94;
        v.vz *= 0.94;
      }
      if (v.life <= 0 || v.y < -24) {
        v.state = 'gone';
        v.respawn = 7.5;
      }
    } else if (v.state === 'gone') {
      v.respawn -= dt;
      if (v.respawn <= 0) {
        const startX = v.dir > 0 ? meta.deckMinX + 2 : meta.deckMaxX - 2;
        if (!deckBrokenNear(startX)) {
          v.state = 'driving';
          v.s = startX;
          v.life = 0;
          v.inWater = false;
          v.quat = [0, 0, 0, 1];
        } else {
          v.respawn = 3.0;
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Batch assembly and render                                          */
/* ------------------------------------------------------------------ */

function pushBeamInstances() {
  const r = state.renderer;
  const physics = state.physics;
  if (!state.structure || !physics) return;

  r.beamCube.begin();
  r.beamCylinder.begin();
  r.beamGlass.begin();

  for (const beam of state.structure.beams) {
    if (beam.broken || beam.hidden || beam.noRender) continue;
    if (beam.visualOnly && beam.followNode >= 0) {
      const fn = physics.nodes[beam.followNode];
      const dx = fn.x - fn.baseX;
      const dy = fn.y - fn.baseY;
      const dz = fn.z - fn.baseZ;
      let gone = dx * dx + dy * dy + dz * dz > 2.25;
      if (!gone) {
        for (const bi of fn.beams) {
          if (state.structure.beams[bi].broken) { gone = true; break; }
        }
      }
      if (gone) continue;
    }
    const A = physics.nodes[beam.a];
    const B = physics.nodes[beam.b];
    let dx = B.x - A.x;
    let dy = B.y - A.y;
    let dz = B.z - A.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) continue;
    dx /= len; dy /= len; dz /= len;
    const gap = Math.min(beam.gap || 0, len * 0.2);
    const start = [A.x + dx * gap * 0.5, A.y + dy * gap * 0.5, A.z + dz * gap * 0.5];
    const end = [B.x - dx * gap * 0.5, B.y - dy * gap * 0.5, B.z - dz * gap * 0.5];
    const signedStress = (beam.signedLoad >= 0 ? 1 : -1) * beam.stress;
    const batch = beam.render === 'glass'
      ? r.beamGlass
      : beam.render === 'cylinder'
        ? r.beamCylinder
        : r.beamCube;
    batch.push(
      start, end,
      beam.width, beam.depth,
      beam.color,
      signedStress,
      beam.materialId,
      beam.emissive || 0,
      beam.order,
    );
  }

  r.beamCube.end();
  r.beamCylinder.end();
  r.beamGlass.end();
}

function pushJointInstances() {
  const r = state.renderer;
  const physics = state.physics;
  if (!state.structure || !physics) return;
  const jointTags = new Set(['archLower', 'archUpper', 'pier', 'channel', 'floor', 'core', 'tower', 'deck']);
  for (const node of physics.nodes) {
    if (node.beams.length < 3) continue;
    if (!jointTags.has(node.tag)) continue;
    const isStone = node.tag === 'archLower' || node.tag === 'archUpper' || node.tag === 'pier' || node.tag === 'channel';
    r.spheres.push(
      [node.x, node.y, node.z],
      isStone ? 0.15 : 0.13,
      isStone ? [0.46, 0.40, 0.32] : [0.2, 0.22, 0.24],
      0,
      isStone ? 1 : 0,
    );
  }
}

function pushSceneryInstances() {
  const r = state.renderer;
  if (!state.scenery) return;
  for (const bush of state.scenery.bushes) {
    r.boxes.push(
      [bush.x, bush.y, bush.z],
      [bush.sx, bush.sy, bush.sz],
      quatFromAxisAngle([0, 1, 0], bush.rot),
      bush.color,
      0,
      1,
    );
  }
  for (const rock of state.scenery.rocks) {
    r.boxes.push(
      [rock.x, rock.y, rock.z],
      [rock.sx, rock.sy, rock.sz],
      quatFromAxisAngle([0, 1, 0], rock.rot),
      rock.color,
      0,
      1,
    );
  }
}

function pushVehicleInstances() {
  const r = state.renderer;
  if (state.structureName !== 'bridge' || state.building || state.build < 0.92) return;
  for (const v of state.vehicles) {
    if (v.state === 'gone') continue;
    const q = v.quat || [0, 0, 0, 1];
    const forward = rotateVec(q, [1, 0, 0]);
    const up = rotateVec(q, [0, 1, 0]);
    const base = [v.x, v.y, v.z];
    const cab = [
      base[0] + forward[0] * 0.55 + up[0] * 0.1,
      base[1] + forward[1] * 0.55 + up[1] * 0.1,
      base[2] + forward[2] * 0.55 + up[2] * 0.1,
    ];
    const rear = [
      base[0] - forward[0] * 0.72,
      base[1] - forward[1] * 0.72,
      base[2] - forward[2] * 0.72,
    ];
    r.boxes.push(cab, [1.55, 0.55, 0.92], q, v.color, 1.5, 7);
    r.boxes.push(rear, [1.15, 0.44, 0.84], q, [v.color[0] * 0.55, v.color[1] * 0.55, v.color[2] * 0.55], 0.7, 7);
    r.spheres.push(
      [cab[0] + forward[0] * 0.9, cab[1] + forward[1] * 0.9, cab[2] + forward[2] * 0.9],
      0.13,
      [1.0, 0.96, 0.82],
      3.2,
      7,
    );
    r.spheres.push(
      [base[0] - up[0] * 0.28, base[1] - up[1] * 0.28, base[2] - up[2] * 0.28],
      0.24,
      v.color,
      1.8,
      7,
    );
  }
}

function pushTowerElevator() {
  const r = state.renderer;
  const meta = state.structure && state.structure.meta;
  if (!meta || !meta.elevator || state.building) return;
  const e = meta.elevator;
  const t = 0.5 + 0.5 * Math.sin(state.simTime * e.speed * 0.45 + e.phase);
  const y = lerp(e.minY, e.maxY, t);
  r.boxes.push([e.x, y, e.z], [2.1, 2.7, 2.1], [0, 0, 0, 1], [0.55, 0.9, 1.0], 2.0, 7);
  r.spheres.push([e.x, y, e.z], 0.5, [0.55, 0.9, 1.0], 2.4, 7);
}

function renderScene() {
  const r = state.renderer;
  if (!r || !state.structure || !state.physics) return;

  r.boxes.begin();
  r.spheres.begin();
  r.rings.begin();
  r.fxBeams.begin();
  r.dust.begin();
  r.glow.begin();

  pushBeamInstances();
  pushJointInstances();
  pushSceneryInstances();
  pushVehicleInstances();
  pushTowerElevator();
  state.effects.appendBoxes(r.boxes);
  state.effects.appendSpheres(r.spheres);
  state.effects.appendFxBeams(r.fxBeams);
  state.effects.appendRings(r.rings);
  state.effects.appendParticles(r.dust, r.glow);

  r.boxes.end();
  r.spheres.end();
  r.rings.end();
  r.fxBeams.end();
  r.dust.end();
  r.glow.end();

  const splashes = state.effects.getSplashUniforms();
  const scene = {
    camera: state.camera,
    time: state.simTime,
    realTime: state.realTime,
    sunDir: SUN_DIR,
    sunColor: SUN_COLOR,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    xray: state.xray,
    stressMix: state.xray ? 0.0 : 0.92,
    build: state.build,
    faultShift: state.physics.faultShift,
    quakeAmp: state.physics.quakeAmp,
    quakePhase: state.physics.quakePhase,
    splashes,
    splashCount: state.effects.splashCount,
  };
  r.render(scene);
}

/* ------------------------------------------------------------------ */
/* Main loop                                                          */
/* ------------------------------------------------------------------ */

function frame(now) {
  const realDt = state.lastTime ? Math.min(0.05, (now - state.lastTime) / 1000) : 0.016;
  state.lastTime = now;
  state.realTime += realDt;
  state.frameCount++;

  const timeScale = state.bullet ? 0.18 : 1.0;
  const dt = realDt * timeScale;
  state.simTime += dt;

  if (state.building) {
    state.build = Math.min(1, state.build + realDt / 1.35);
    if (state.build >= 1) {
      state.building = false;
      if (state.physics) state.physics.enabled = true;
    }
  }

  if (state.renderer) {
    state.renderer.resize();
    state.camera.update(realDt, state.realTime, state.renderer.width / state.renderer.height);
  }

  if (state.physics && state.physics.enabled && !state.paused) {
    state.physics.step(dt, state.simTime);
    handlePhysicsEvents(state.physics.drainEvents());
  }

  updateVehicles(dt);

  if (state.physics) {
    const env = {
      quake: state.physics.quakeEnvelope * state.physics.quakeIntensity,
      wind: state.physics.windEnvelope,
    };
    state.effects.update(dt, realDt, env, state.physics, state.camera);
    handlePhysicsEvents(state.physics.drainEvents());
  } else {
    state.effects.update(dt, realDt, { quake: 0, wind: 0 }, null, state.camera);
  }

  if (flashEl) flashEl.style.opacity = String(clamp(state.effects.flash, 0, 1));

  renderScene();

  if (!state.booted) {
    state.booted = true;
    debug.ready = true;
    setTimeout(() => {
      if (boot) boot.classList.add('done');
    }, 480);
  }

  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* UI wiring                                                          */
/* ------------------------------------------------------------------ */

function wireUi() {
  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }

  if (structureSelect) {
    structureSelect.addEventListener('change', () => {
      rebuildStructure(structureSelect.value, true);
    });
  }

  if (quakeButton) quakeButton.addEventListener('click', doQuake);
  if (windButton) windButton.addEventListener('click', doWind);
  if (bulletButton) bulletButton.addEventListener('click', toggleBullet);
  if (rebuildButton) {
    rebuildButton.addEventListener('click', () => {
      rebuildStructure(state.structureName, true);
      pulseButton(rebuildButton, 700);
    });
  }
  if (xrayButton) xrayButton.addEventListener('click', toggleXray);
  if (hideUiButton) hideUiButton.addEventListener('click', () => toggleUi(true));
  if (restoreButton) restoreButton.addEventListener('click', () => toggleUi(false));

  if (collapseButton) {
    collapseButton.addEventListener('click', () => {
      const collapsed = dock.classList.toggle('collapsed');
      collapseButton.textContent = collapsed ? '+' : '−';
      collapseButton.setAttribute('aria-label', collapsed ? 'Expand controls' : 'Collapse controls');
    });
  }

  if (quakeSlider) {
    const update = () => {
      const value = Number(quakeSlider.value);
      state.quakeIntensity = (value / 100) * 1.2;
      if (quakeValue) quakeValue.textContent = `${value}%`;
    };
    quakeSlider.addEventListener('input', update);
    update();
  }

  if (strengthSlider) {
    const update = () => {
      const value = Number(strengthSlider.value);
      state.materialStrength = value / 100;
      if (strengthValue) strengthValue.textContent = `${value}%`;
      if (state.physics) state.physics.setMaterialStrength(state.materialStrength);
    };
    strengthSlider.addEventListener('input', update);
    update();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const key = event.key.toLowerCase();
    if (key === 'h') {
      toggleUi();
    } else if (key === '1') {
      setMode('orbit');
    } else if (key === '2') {
      setMode('laser');
    } else if (key === '3') {
      setMode('pendulum');
    } else if (key === '4') {
      setMode('meteor');
    } else if (key === 'r') {
      rebuildStructure(state.structureName, true);
    } else if (key === 'x') {
      toggleXray();
    } else if (key === 'b') {
      toggleBullet();
    } else if (key === 'escape') {
      setMode('orbit');
    }
  });

  window.addEventListener('resize', () => {
    if (state.renderer) state.renderer.resize();
    if (fxOverlay) {
      const rect = canvas.getBoundingClientRect();
      fxOverlay.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */

function init() {
  state.renderer = new Renderer(canvas);
  state.renderer.createTerrainMesh(buildTerrainMesh());
  state.renderer.createWaterMesh(buildWaterMesh());
  state.scenery = buildScenery();

  wireUi();
  setMode('orbit');
  rebuildStructure(initialStructure, false);

  const rect = canvas.getBoundingClientRect();
  if (fxOverlay) fxOverlay.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);

  Object.assign(debug, {
    get state() { return state; },
    get renderer() { return state.renderer; },
    get physics() { return state.physics; },
    get effects() { return state.effects; },
    get camera() { return state.camera; },
    setStructure(name) { rebuildStructure(name, false); },
    getStressStats() { return state.physics ? state.physics.getStressStats() : null; },
    triggerQuake: doQuake,
    triggerWind: doWind,
    setMode,
    cutBeam(index) { return state.physics ? state.physics.cutBeam(index) : false; },
    damageArea(center, radius, power) { return state.physics ? state.physics.damageArea(center, radius, power) : 0; },
    rebuild() { rebuildStructure(state.structureName, true); },
    setStressGain(value) {
      state.stressGainOverride = value;
      state.stressGain = value;
      if (state.physics) state.physics.setStressGain(value);
    },
    setPaused(value) { state.paused = !!value; },
  });

  state.lastTime = performance.now();
  requestAnimationFrame(frame);
}

try {
  init();
} catch (error) {
  console.error(error);
  debug.errors.push(String(error && error.stack ? error.stack : error));
  if (bootCopy) bootCopy.textContent = 'WEBGL2 INITIALIZATION FAILED';
  if (boot) boot.classList.add('done');
}
