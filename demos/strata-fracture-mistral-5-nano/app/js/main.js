// main.js — app orchestration: damped orbit camera, mouse tools (orbit / laser
// cutter / wrecking pendulum / meteor), disaster triggers, UI dock wiring,
// instance assembly, and the real-time render loop.

import * as M from './math.js';
import { Renderer } from './renderer.js';
import { World } from './physics.js';

const canvas = document.getElementById('gl');
const renderer = new Renderer(canvas);
const world = new World();

const STRUCT_NAMES = {
  bridge: 'Canyon Suspension Bridge',
  aqueduct: 'Roman Stone Aqueduct',
  tower: 'Cantilever Cliff Tower',
};

// ---- camera ----
const cam = {
  target: [0, 30, 0], dist: 115, yaw: 0.4, pitch: 0.3,
  tYaw: 0.4, tPitch: 0.3, tDist: 115, tTarget: [0, 30, 0],
};
const SUN = M.vnorm([0.62, 0.45, 0.42]);
const SUN_COLOR = [1.0, 0.82, 0.58];
const FOG = [0.83, 0.76, 0.62];
const FOG_DENSITY = 0.0032;
const FOV = (50 * Math.PI) / 180;
const TAN_HALF = Math.tan(FOV / 2);

let curViewProj = null;
let timeScale = 1;
let bullet = false;
let mode = 'orbit';
let xray = false;

// ---- UI elements ----
const dock = document.getElementById('dock');
const showUiBtn = document.getElementById('showUiBtn');
const structLabel = document.getElementById('structLabel');
const quakeSlider = document.getElementById('quakeSlider');
const strengthSlider = document.getElementById('strengthSlider');
const btnBullet = document.getElementById('btnBullet');
const btnXray = document.getElementById('btnXray');

function setMode(m) {
  mode = m;
  document.querySelectorAll('#toolPills .pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === m);
  });
  if (m === 'pendulum') world.armPendulum();
}

const CAM_PRESETS = {
  bridge: { target: [0, 30, 0], dist: 115, yaw: 0.4 },
  aqueduct: { target: [0, 36, 0], dist: 125, yaw: 0.4 },
  tower: { target: [20, 48, 0], dist: 130, yaw: -0.45 },
};

function setStructure(name) {
  world.load(name);
  structLabel.textContent = STRUCT_NAMES[name];
  document.querySelectorAll('#structurePills .pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.struct === name);
  });
  const cp = CAM_PRESETS[name];
  cam.tTarget = cp.target;
  cam.tDist = cp.dist;
  cam.tYaw = cp.yaw;
}

function setXray(v) {
  xray = v;
  btnXray.classList.toggle('active', v);
}

function setBullet(v) {
  bullet = v;
  btnBullet.classList.toggle('active', v);
}

document.querySelectorAll('#structurePills .pill').forEach((b) => {
  b.addEventListener('click', () => setStructure(b.dataset.struct));
});
document.querySelectorAll('#toolPills .pill').forEach((b) => {
  b.addEventListener('click', () => setMode(b.dataset.tool));
});
document.getElementById('btnQuake').addEventListener('click', () => {
  world.quakeIntensity = parseFloat(quakeSlider.value);
  world.triggerQuake();
});
document.getElementById('btnWind').addEventListener('click', () => world.triggerWind());
btnBullet.addEventListener('click', () => setBullet(!bullet));
document.getElementById('btnRebuild').addEventListener('click', () => world.rebuild());
btnXray.addEventListener('click', () => setXray(!xray));
document.getElementById('btnHide').addEventListener('click', () => {
  dock.classList.add('hidden');
  showUiBtn.classList.add('visible');
  document.getElementById('brand').style.display = 'none';
  structLabel.style.display = 'none';
});
showUiBtn.addEventListener('click', () => {
  dock.classList.remove('hidden');
  showUiBtn.classList.remove('visible');
  document.getElementById('brand').style.display = '';
  structLabel.style.display = '';
});
document.getElementById('collapseBtn').addEventListener('click', () => dock.classList.toggle('collapsed'));

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') document.getElementById('btnHide').click();
  else if (e.key === 'b' || e.key === 'B') setBullet(!bullet);
  else if (e.key === 'r' || e.key === 'R') world.rebuild();
  else if (e.key === 'x' || e.key === 'X') setXray(!xray);
  else if (e.key === '1') setStructure('bridge');
  else if (e.key === '2') setStructure('aqueduct');
  else if (e.key === '3') setStructure('tower');
});

// ---- picking ----
function screenRay(cx, cy) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const nx = (cx / w) * 2 - 1, ny = 1 - (cy / h) * 2;
  const inv = M.m4invert(curViewProj);
  const pn = M.m4transformPoint(inv, [nx, ny, -1]);
  const pf = M.m4transformPoint(inv, [nx, ny, 1]);
  return { o: pn, d: M.vnorm(M.vsub(pf, pn)) };
}

function pickTarget(cx, cy) {
  const { o, d } = screenRay(cx, cy);
  for (let t = 2; t < 320; t += 1.5) {
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    if (p[1] < M.terrainHeight(p[0], p[2])) return p;
    for (const m of world.members) {
      if (!m.alive || m.snapped || !m.render) continue;
      const A = world.nodes[m.a].p, B = world.nodes[m.b].p;
      const cp = M.closestPointOnSegment(p, A, B);
      if (M.vlen(M.vsub(p, cp)) < 1.5) return p;
    }
  }
  return [o[0] + d[0] * 150, o[1] + d[1] * 150, o[2] + d[2] * 150];
}

// ---- input ----
let dragging = null;
const cutTrail = [];

function addCutPoint(cx, cy) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  cutTrail.push({ x: (cx / w) * 2 - 1, y: 1 - (cy / h) * 2, t: performance.now() });
  if (cutTrail.length > 128) cutTrail.shift();
}

function cutSegment(x0, y0, x1, y1) {
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const r = screenRay(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    world.cutRay(r.o, r.d);
  }
  addCutPoint(x1, y1);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (e.button === 2 || (e.button === 0 && mode === 'orbit')) {
    dragging = { type: 'orbit', x: e.clientX, y: e.clientY };
  } else if (e.button === 0) {
    if (mode === 'laser') {
      dragging = { type: 'cut', x: e.clientX, y: e.clientY };
      addCutPoint(e.clientX, e.clientY);
    } else if (mode === 'pendulum') {
      world.releasePendulum();
    } else if (mode === 'meteor') {
      world.launchMeteor(pickTarget(e.clientX, e.clientY));
    }
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (dragging.type === 'orbit') {
    cam.tYaw -= (e.clientX - dragging.x) * 0.005;
    cam.tPitch = M.clamp(cam.tPitch + (e.clientY - dragging.y) * 0.005, 0.06, 1.35);
    dragging.x = e.clientX; dragging.y = e.clientY;
  } else if (dragging.type === 'cut') {
    cutSegment(dragging.x, dragging.y, e.clientX, e.clientY);
    dragging.x = e.clientX; dragging.y = e.clientY;
  }
});
window.addEventListener('pointerup', () => { dragging = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.tDist = M.clamp(cam.tDist * Math.exp(e.deltaY * 0.001), 25, 300);
}, { passive: false });

// ---- instance assembly ----
const MAX_INST = 4096;
const boxData = new Float32Array(MAX_INST * 36);
const cylData = new Float32Array(MAX_INST * 36);
const model = new Array(16), norm = new Array(16);
const IDENT_NORM = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function writeInst(arr, idx, mdl, nrm, color, stress, emissive, matType) {
  const o = idx * 36;
  for (let i = 0; i < 16; i++) arr[o + i] = mdl[i];
  arr[o + 16] = nrm[0]; arr[o + 17] = nrm[1]; arr[o + 18] = nrm[2]; arr[o + 19] = 0;
  arr[o + 20] = nrm[4]; arr[o + 21] = nrm[5]; arr[o + 22] = nrm[6]; arr[o + 23] = 0;
  arr[o + 24] = nrm[8]; arr[o + 25] = nrm[9]; arr[o + 26] = nrm[10]; arr[o + 27] = 0;
  arr[o + 28] = color[0]; arr[o + 29] = color[1]; arr[o + 30] = color[2]; arr[o + 31] = stress;
  arr[o + 32] = emissive; arr[o + 33] = matType; arr[o + 34] = 0; arr[o + 35] = 0;
}

function pushBeam(arr, count, a, b, sx, sz, off, color, stress, emissive, matType) {
  if (count >= MAX_INST) return count;
  if (M.vlen(M.vsub(b, a)) < 0.02) return count;
  M.beamMatrices(a, b, sx, sz, off, model, norm);
  writeInst(arr, count, model, norm, color, stress, emissive, matType);
  return count + 1;
}

function buildInstances() {
  let bc = 0, cc = 0;
  for (const m of world.members) {
    if (!m.alive || m.snapped || !m.render) continue;
    const A = world.nodes[m.a], B = world.nodes[m.b];
    if (!A.alive || !B.alive) continue;
    let a = A.p, b = B.p;
    if (m.grow < 1) b = M.vlerp(a, b, m.grow);
    if (m.gap > 0) {
      const g = m.gap * 0.5, a0 = a, b0 = b;
      a = M.vlerp(a0, b0, g);
      b = M.vlerp(a0, b0, 1 - g);
    }
    if (m.type === 'box') bc = pushBeam(boxData, bc, a, b, m.sx, m.sz, m.off, m.color, m.stress, m.emissive, m.matType);
    else cc = pushBeam(cylData, cc, a, b, m.sx, m.sz, m.off, m.color, m.stress, m.emissive, m.matType);
  }
  for (const v of world.visuals) {
    if (!v.alive) continue;
    if (v.fixedModel) {
      if (v.grow < 0.5 || bc >= MAX_INST) continue;
      writeInst(boxData, bc, v.fixedModel, v.fixedNormal, v.color, 0, v.emissive || 0, v.matType || 0);
      bc++;
      continue;
    }
    const A = world.nodes[v.a], B = world.nodes[v.b];
    if (!A || !B || !A.alive || !B.alive) continue;
    let a = A.p, b = B.p;
    if (v.grow < 1) b = M.vlerp(a, b, v.grow);
    if (bc < MAX_INST) {
      M.beamMatrices(a, b, v.sx, v.sz, v.off || [0, 0, 0], model, norm);
      writeInst(boxData, bc, model, norm, v.color, 0, v.emissive || 0, v.matType || 0);
      bc++;
    }
  }
  for (const d of world.debris) {
    const fade = Math.min(1, d.life / 2);
    const sx = d.sx * fade, sz = d.sz * fade;
    if (d.type === 'box') bc = pushBeam(boxData, bc, d.a, d.b, sx, sz, [0, 0, 0], d.color, 0, 0, d.matType || 0);
    else cc = pushBeam(cylData, cc, d.a, d.b, sx, sz, [0, 0, 0], d.color, 0, 0, d.matType || 0);
  }
  if (!world.building) {
    for (const v of world.vehicles) {
      if (v.state === 'gone') continue;
      let pos, right, up, fwd;
      if (v.state === 'drive' && v.basis) {
        const b = v.basis;
        fwd = M.vnorm(M.vscale(b.along, v.dir));
        right = M.vnorm(b.across);
        up = M.vnorm(b.normal);
        pos = M.vadd(M.vadd(b.center, M.vscale(up, 0.55)), M.vscale(right, v.lane));
      } else {
        pos = v.pos;
        const c = Math.cos(v.rot), s = Math.sin(v.rot);
        fwd = [c, 0, s]; right = [-s, 0, c]; up = [0, 1, 0];
      }
      const m4 = new Array(16);
      M.m4fromBasis(pos, right, up, fwd, 1.0, 0.55, 1.8, m4);
      if (bc < MAX_INST) { writeInst(boxData, bc, m4, IDENT_NORM, [0.25, 0.35, 0.45], 0, 1, 0); bc++; }
      const hp = M.vadd(pos, M.vscale(fwd, 0.95));
      const m4b = new Array(16);
      M.m4fromBasis(hp, right, up, fwd, 0.3, 0.2, 0.2, m4b);
      if (bc < MAX_INST) { writeInst(boxData, bc, m4b, IDENT_NORM, [1.0, 0.95, 0.8], 0, 1, 0); bc++; }
    }
  }
  const spheres = [];
  if (world.pendulum) {
    const n = world.nodes[world.pendulum.sphere];
    if (n.alive) {
      const R = world.pendulum.R;
      const m4 = M.m4identity();
      m4[0] = R; m4[5] = R; m4[10] = R;
      m4[12] = n.p[0]; m4[13] = n.p[1]; m4[14] = n.p[2];
      spheres.push({ model: m4, color: [0.55, 0.38, 0.18], emissive: false });
    }
  }
  if (world.meteor) {
    const p = world.meteor.pos;
    const m4 = M.m4identity();
    m4[0] = 1.4; m4[5] = 1.4; m4[10] = 1.4;
    m4[12] = p[0]; m4[13] = p[1]; m4[14] = p[2];
    spheres.push({ model: m4, color: [1.0, 0.55, 0.15], emissive: true });
  }
  return { boxData, boxCount: bc, cylData, cylCount: cc, spheres };
}

// ---- camera update ----
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 6);
  cam.yaw += (cam.tYaw - cam.yaw) * k;
  cam.pitch += (cam.tPitch - cam.pitch) * k;
  cam.dist += (cam.tDist - cam.dist) * k;
  for (let i = 0; i < 3; i++) cam.target[i] += (cam.tTarget[i] - cam.target[i]) * k;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const eye = [
    cam.target[0] + cam.dist * cp * Math.sin(cam.yaw),
    cam.target[1] + cam.dist * sp,
    cam.target[2] + cam.dist * cp * Math.cos(cam.yaw),
  ];
  const sh = world.shakeAmp;
  if (sh > 0.001) {
    const s = sh * 1.5;
    eye[0] += (Math.random() - 0.5) * s;
    eye[1] += (Math.random() - 0.5) * s;
    eye[2] += (Math.random() - 0.5) * s;
  }
  const view = M.m4lookAt(eye, cam.target, [0, 1, 0]);
  const proj = M.m4perspective(FOV, canvas.width / canvas.height, 0.5, 700);
  const viewProj = M.m4mul(proj, view);
  return { eye, view, viewProj };
}

// ---- particle / ring / overlay buffers ----
const MAX_PART = 4000;
const alphaData = new Float32Array(MAX_PART * 10);
const addData = new Float32Array(MAX_PART * 10);
const rings = new Float32Array(32);
const overlayData = new Float32Array(128 * 2);

function buildFx() {
  let alphaCount = 0, addCount = 0;
  for (const pt of world.particles) {
    const alpha = M.clamp(pt.life / pt.maxLife, 0, 1) * (pt.type === 0 ? 0.45 : 0.9);
    if (pt.type === 1) {
      if (addCount >= MAX_PART) continue;
      const o = addCount * 10; addCount++;
      addData[o] = pt.p[0]; addData[o + 1] = pt.p[1]; addData[o + 2] = pt.p[2];
      addData[o + 3] = pt.size; addData[o + 4] = alpha; addData[o + 5] = pt.type; addData[o + 6] = 0;
      addData[o + 7] = pt.color[0]; addData[o + 8] = pt.color[1]; addData[o + 9] = pt.color[2];
    } else {
      if (alphaCount >= MAX_PART) continue;
      const o = alphaCount * 10; alphaCount++;
      alphaData[o] = pt.p[0]; alphaData[o + 1] = pt.p[1]; alphaData[o + 2] = pt.p[2];
      alphaData[o + 3] = pt.size; alphaData[o + 4] = alpha; alphaData[o + 5] = pt.type; alphaData[o + 6] = 0;
      alphaData[o + 7] = pt.color[0]; alphaData[o + 8] = pt.color[1]; alphaData[o + 9] = pt.color[2];
    }
  }
  let ringCount = 0;
  for (const r of world.rings) {
    if (ringCount >= 8) break;
    rings[ringCount * 4] = r.x;
    rings[ringCount * 4 + 1] = r.z;
    rings[ringCount * 4 + 2] = r.t0;
    rings[ringCount * 4 + 3] = r.strength;
    ringCount++;
  }
  const now = performance.now();
  let overlayCount = 0;
  for (const p of cutTrail) {
    if (now - p.t > 600) continue;
    if (overlayCount >= 128) break;
    overlayData[overlayCount * 2] = p.x;
    overlayData[overlayCount * 2 + 1] = p.y;
    overlayCount++;
  }
  return { alphaData, alphaCount, addData, addCount, rings, ringCount, overlayData, overlayCount };
}

// ---- main loop ----
let last = performance.now();
function frame(now) {
  const realDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  timeScale += ((bullet ? 0.18 : 1) - timeScale) * Math.min(1, realDt * 4);
  const simDt = realDt * timeScale;
  world.quakeIntensity = parseFloat(quakeSlider.value);
  world.step(simDt, realDt, parseFloat(strengthSlider.value));

  const c = updateCamera(realDt);
  curViewProj = c.viewProj;

  const lightEye = M.vadd([0, 18, 0], M.vscale(SUN, -160));
  const lightView = M.m4lookAt(lightEye, [0, 18, 0], [0, 1, 0]);
  const lightProj = M.m4ortho(-130, 130, -130, 130, 1, 400);
  const lightVP = M.m4mul(lightProj, lightView);

  const fwd = M.vnorm(M.vsub(cam.target, c.eye));
  const right = M.vnorm(M.vcross(fwd, [0, 1, 0]));
  const up = M.vcross(right, fwd);

  let quakeShear = 0, quakeShake = 0, quakeAmp = 0;
  if (world.quake.active) {
    const env = Math.sin(Math.PI * Math.min(1, world.quake.t / world.quake.dur));
    quakeShear = Math.sin(world.quake.t * 22) * 1.1 * world.quakeIntensity * env;
    quakeShake = Math.sin(world.quake.t * 30) * 0.3 * world.quakeIntensity * env;
    quakeAmp = world.quakeIntensity * env;
  }

  const inst = buildInstances();
  const fx = buildFx();
  renderer.render({
    viewProj: c.viewProj, view: c.view, camPos: c.eye,
    camRight: right, camUp: up, camFwd: fwd, tanHalfFov: TAN_HALF,
    sunDir: SUN, sunColor: SUN_COLOR, fogColor: FOG, fogDensity: FOG_DENSITY,
    time: world.time, xray, lightVP,
    quakeShear, quakeShake, quakeAmp,
    boxData: inst.boxData, boxCount: inst.boxCount,
    cylData: inst.cylData, cylCount: inst.cylCount,
    spheres: inst.spheres,
    alphaData: fx.alphaData, alphaCount: fx.alphaCount,
    addData: fx.addData, addCount: fx.addCount,
    rings: fx.rings, ringCount: fx.ringCount,
    overlayData: fx.overlayData, overlayCount: fx.overlayCount,
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- headless-test / automation API (not displayed anywhere) ----
window.STRATA = {
  _world: world,
  setStructure(i) { setStructure(['bridge', 'aqueduct', 'tower'][i]); },
  quake() { world.quakeIntensity = parseFloat(quakeSlider.value); world.triggerQuake(); },
  wind() { world.triggerWind(); },
  xray(b) { setXray(!!b); },
  bullet(b) { setBullet(!!b); },
  meteor() { world.launchMeteor(pickTarget(window.innerWidth / 2, window.innerHeight / 2)); },
  laser(x, y) { const r = screenRay(x, y); return world.cutRay(r.o, r.d); },
  pendulum() { setMode('pendulum'); world.armPendulum(); world.releasePendulum(); },
  rebuild() { world.rebuild(); },
  state() {
    let snapped = 0;
    for (const m of world.members) if (m.snapped) snapped++;
    return {
      structure: world.current, nodes: world.nodes.length, members: world.members.length,
      snapped, particles: world.particles.length, debris: world.debris.length,
      building: world.building,
    };
  },
};
