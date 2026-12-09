/* ============================================================
   main.js — STRATA FRACTURE: boot, camera, tools, UI, loop
   ============================================================ */
import { createRenderer } from './renderer.js';
import { buildTerrainMesh, buildWaterMesh, heightAt } from './world.js';
import { buildStructure } from './structures.js';
import {
  createSim, stepSim, triggerQuake, triggerWind,
  spawnPendulum, callMeteor, laserCut,
} from './physics.js';
import {
  clamp, m4persp, m4lookAt, m4mul, m4invert, m4xformPoint,
  vsub, vadd, vmul, vnorm, vdot, vdist, raySegDist,
} from './core.js';

const canvas = document.getElementById('gl');
const fatalEl = document.getElementById('fatal');

function fatal(msg) {
  fatalEl.hidden = false;
  fatalEl.textContent = msg;
}

let gl;
try {
  gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (e) { gl = null; }
if (!gl) {
  fatal('STRATA FRACTURE requires WebGL2. Please use a modern browser with hardware acceleration enabled.');
  throw new Error('no webgl2');
}

/* ---------------- world + renderer ---------------- */
let renderer;
try {
  renderer = createRenderer(gl);
  renderer.setTerrain(buildTerrainMesh());
  renderer.setWater(buildWaterMesh());
} catch (e) {
  fatal('Renderer failed to initialize: ' + e.message);
  throw e;
}

/* ---------------- app state ---------------- */
let preset = 'bridge';
let structure = buildStructure(preset);
let sim = createSim(structure);

const params = { strength: 1.0, quakeScale: 1.4 };
let mode = 'orbit';
let bullet = false;
let timeScale = 1;
let xrayTarget = 0, xrayCur = 0;
let laserState = null;      // {p0, p1}
let laserStart = null;

/* ---------------- camera ---------------- */
const FOV = 50 * Math.PI / 180;
const cam = {
  yaw: 0.55, pitch: 0.30, dist: 172, target: [0, 26, 0],
  cyaw: 0.55, cpitch: 0.30, cdist: 172, ctarget: [0, 26, 0],
  eye: [0, 0, 0], vp: null, invVP: null,
  right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1],
  tanFov: Math.tan(FOV / 2), aspect: 1,
};

function updateCamera(dt) {
  const k = Math.min(1, dt * 7.5);
  cam.cyaw += (cam.yaw - cam.cyaw) * k;
  cam.cpitch += (cam.pitch - cam.cpitch) * k;
  cam.cdist += (cam.dist - cam.cdist) * k;
  for (let i = 0; i < 3; i++) cam.ctarget[i] += (cam.target[i] - cam.ctarget[i]) * k;

  const cp = Math.cos(cam.cpitch), sp = Math.sin(cam.cpitch);
  let eye = [
    cam.ctarget[0] + cam.cdist * cp * Math.sin(cam.cyaw),
    cam.ctarget[1] + cam.cdist * sp,
    cam.ctarget[2] + cam.cdist * cp * Math.cos(cam.cyaw),
  ];
  /* seismic / impact shake */
  if (sim.shake > 0.01) {
    const s = sim.shake * 1.15;
    eye = [
      eye[0] + (Math.random() - 0.5) * s,
      eye[1] + (Math.random() - 0.5) * s,
      eye[2] + (Math.random() - 0.5) * s,
    ];
  }
  cam.eye = eye;
  const view = m4lookAt(eye, cam.ctarget, [0, 1, 0]);
  const proj = m4persp(FOV, cam.aspect, 0.5, 950);
  cam.vp = m4mul(proj, view);
  cam.invVP = m4invert(cam.vp);
  /* camera basis for sky + laser */
  const fwd = vnorm(vsub(cam.ctarget, eye));
  const right = vnorm([-fwd[2], 0, fwd[0]]);
  cam.fwd = fwd; cam.right = right;
  cam.up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
}

/* ---------------- picking ---------------- */
function screenRay(mx, my) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((mx - rect.left) / rect.width) * 2 - 1;
  const ny = -(((my - rect.top) / rect.height) * 2 - 1);
  const p0 = m4xformPoint(cam.invVP, [nx, ny, -1]);
  const p1 = m4xformPoint(cam.invVP, [nx, ny, 1]);
  return { ro: cam.eye, rd: vnorm(vsub(p1, p0)) };
}

function pickStructure(ray) {
  let best = null;
  for (const m of sim.members) {
    if (m.broken) continue;
    const a = sim.nodes[m.a].p, b = sim.nodes[m.b].p;
    const r = raySegDist(ray.ro, ray.rd, a, b);
    const thr = Math.max(1.0, m.r * 2.6);
    if (r.d < thr && (!best || r.t < best.t)) best = { t: r.t, point: r.point };
  }
  return best;
}

function pickTerrain(ray) {
  let t = 1.5;
  let prevY = ray.ro[1] - heightAt(ray.ro[0], ray.ro[2]);
  for (let i = 0; i < 420; i++) {
    const p = vadd(ray.ro, vmul(ray.rd, t));
    const y = p[1] - heightAt(p[0], p[2]);
    if (y < 0) {
      let lo = t - Math.max(1.5, t * 0.012), hi = t;
      for (let j = 0; j < 9; j++) {
        const mid = (lo + hi) / 2;
        const pm = vadd(ray.ro, vmul(ray.rd, mid));
        if (pm[1] - heightAt(pm[0], pm[2]) < 0) hi = mid; else lo = mid;
      }
      const pf = vadd(ray.ro, vmul(ray.rd, hi));
      return [pf[0], heightAt(pf[0], pf[2]), pf[2]];
    }
    prevY = y;
    t += Math.max(1.4, t * 0.013);
    if (t > 640) break;
  }
  return null;
}

function pickAny(ray) {
  const s = pickStructure(ray);
  if (s) return s.point;
  const t = pickTerrain(ray);
  if (t) return t;
  /* water plane fallback */
  if (ray.rd[1] < -0.01) {
    const t2 = (0.2 - ray.ro[1]) / ray.rd[1];
    if (t2 > 0) return vadd(ray.ro, vmul(ray.rd, t2));
  }
  return vadd(ray.ro, vmul(ray.rd, 130));
}

/* ---------------- pointer input ---------------- */
let dragging = false, dragButton = 0, lastX = 0, lastY = 0;

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  lastX = e.clientX; lastY = e.clientY;
  dragButton = e.button;
  const orbitDrag = mode === 'orbit' ? e.button === 0 : e.button === 2 || e.button === 1;
  if (orbitDrag) {
    dragging = true;
    canvas.classList.add('dragging');
    return;
  }
  if (e.button !== 0) return;
  const ray = screenRay(e.clientX, e.clientY);
  if (mode === 'laser') {
    laserStart = pickAny(ray);
    laserState = { p0: laserStart, p1: laserStart };
  } else if (mode === 'pendulum') {
    spawnPendulum(sim);
  } else if (mode === 'meteor') {
    callMeteor(sim, pickAny(ray));
  }
});

canvas.addEventListener('pointermove', e => {
  if (dragging) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    cam.yaw -= dx * 0.0052;
    cam.pitch = clamp(cam.pitch + dy * 0.0042, 0.04, 1.38);
    return;
  }
  if (mode === 'laser' && laserStart) {
    const ray = screenRay(e.clientX, e.clientY);
    const n = cam.fwd;
    const denom = vdot(ray.rd, n);
    if (Math.abs(denom) > 0.02) {
      const t = vdot(vsub(laserStart, ray.ro), n) / denom;
      if (t > 0) laserState = { p0: laserStart, p1: vadd(ray.ro, vmul(ray.rd, t)) };
    }
  }
});

canvas.addEventListener('pointerup', e => {
  if (dragging && (dragButton === 0 || dragButton === 2 || dragButton === 1)) {
    dragging = false;
    canvas.classList.remove('dragging');
  }
  if (mode === 'laser' && laserStart && laserState) {
    laserCut(sim, laserState.p0, laserState.p1);
    laserState = null;
    laserStart = null;
  }
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0011), 42, 430);
}, { passive: false });

/* ---------------- UI wiring ---------------- */
const $ = id => document.getElementById(id);
const dock = $('dock'), dockHead = $('dockHead'), dockToggle = $('dockToggle');
const uiChip = $('uiChip');

dockHead.addEventListener('click', () => dock.classList.toggle('collapsed'));
dockToggle.addEventListener('click', e => { e.stopPropagation(); dock.classList.toggle('collapsed'); });

function setMode(m) {
  mode = m;
  document.querySelectorAll('#modePills button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  canvas.classList.toggle('tool', m !== 'orbit');
  laserState = null; laserStart = null;
}
document.querySelectorAll('#modePills button').forEach(b =>
  b.addEventListener('click', () => setMode(b.dataset.mode)));

function flash(btn) {
  btn.classList.remove('fired');
  void btn.offsetWidth;
  btn.classList.add('fired');
}
$('btnQuake').addEventListener('click', e => { triggerQuake(sim, params.quakeScale); flash(e.currentTarget); });
$('btnWind').addEventListener('click', e => { triggerWind(sim); flash(e.currentTarget); });
$('btnRebuild').addEventListener('click', e => { rebuild(); flash(e.currentTarget); });
$('tglBullet').addEventListener('change', e => { bullet = e.target.checked; });
$('tglXray').addEventListener('change', e => { xrayTarget = e.target.checked ? 1 : 0; });
$('tglHide').addEventListener('change', e => {
  dock.classList.toggle('hidden', e.target.checked);
  uiChip.classList.toggle('show', e.target.checked);
});
uiChip.addEventListener('click', () => {
  $('tglHide').checked = false;
  dock.classList.remove('hidden');
  uiChip.classList.remove('show');
});

$('sldQuake').addEventListener('input', e => {
  params.quakeScale = parseFloat(e.target.value);
  $('valQuake').textContent = params.quakeScale.toFixed(1);
});
$('sldStr').addEventListener('input', e => {
  params.strength = parseFloat(e.target.value);
  $('valStr').textContent = params.strength.toFixed(2);
});

function setPreset(kind) {
  preset = kind;
  document.querySelectorAll('#presetPills button').forEach(b =>
    b.classList.toggle('on', b.dataset.preset === kind));
  rebuild();
}
document.querySelectorAll('#presetPills button').forEach(b =>
  b.addEventListener('click', () => setPreset(b.dataset.preset)));

function rebuild() {
  structure = buildStructure(preset);
  sim = createSim(structure);
  sim.assembly = 0;
  laserState = null; laserStart = null;
}

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === '1') setPreset('bridge');
  else if (k === '2') setPreset('aqueduct');
  else if (k === '3') setPreset('tower');
  else if (k === 'o') setMode('orbit');
  else if (k === 'l') setMode('laser');
  else if (k === 'p') setMode('pendulum');
  else if (k === 'm') setMode('meteor');
  else if (k === 'q') { triggerQuake(sim, params.quakeScale); flash($('btnQuake')); }
  else if (k === 'w') { triggerWind(sim); flash($('btnWind')); }
  else if (k === 'b') { bullet = !bullet; $('tglBullet').checked = bullet; }
  else if (k === 'r') { rebuild(); flash($('btnRebuild')); }
  else if (k === 'x') { xrayTarget = xrayTarget ? 0 : 1; $('tglXray').checked = !!xrayTarget; }
  else if (k === 'h') {
    const t = $('tglHide');
    t.checked = !t.checked;
    t.dispatchEvent(new Event('change'));
  }
});

/* ---------------- resize ---------------- */
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(canvas.clientWidth * dpr), h = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
  }
  cam.aspect = canvas.width / Math.max(1, canvas.height);
}
window.addEventListener('resize', resize);

/* ---------------- main loop ---------------- */
let last = performance.now();
let booted = false;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;
  if (dt <= 0) dt = 0.001;

  resize();

  /* bullet-time smoothing (camera stays silky) */
  const tsTarget = bullet ? 0.18 : 1;
  timeScale += (tsTarget - timeScale) * Math.min(1, dt * 5);

  updateCamera(dt);
  stepSim(sim, dt * timeScale, params);
  xrayCur += (xrayTarget - xrayCur) * Math.min(1, dt * 6);

  renderer.render({
    sim,
    cam,
    time: sim.time,
    xray: xrayCur,
    laser: laserState,
    w: canvas.width, h: canvas.height,
    pointScale: canvas.height / (2 * cam.tanFov),
    quakeScale: params.quakeScale,
  });

  if (!booted) { booted = true; }
}
requestAnimationFrame(frame);

/* ---------------- automation / test hooks ---------------- */
window.__strata = {
  ok: true,
  version: 1,
  setPreset,
  rebuild,
  quake: () => triggerQuake(sim, params.quakeScale),
  wind: () => triggerWind(sim),
  bullet: on => { bullet = !!on; },
  xray: on => { xrayTarget = on ? 1 : 0; },
  laser: (p0, p1) => laserCut(sim, p0, p1),
  pendulum: () => spawnPendulum(sim),
  meteor: p => callMeteor(sim, p),
  state: () => ({
    preset,
    nodes: sim.nodes.length,
    members: sim.members.length,
    broken: sim.members.reduce((n, m) => n + (m.broken ? 1 : 0), 0),
    debris: sim.debris.length,
    assembly: sim.assembly,
  }),
};