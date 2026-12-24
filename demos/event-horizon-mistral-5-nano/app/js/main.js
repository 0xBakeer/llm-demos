// main.js — EVENT HORIZON // RELATIVISTIC SANDBOX
// Bootstrap: camera, input, simulation clock, event routing, render loop.

import { Renderer } from './renderer.js';
import { TDEPhysics, STAR_TYPES, MU } from './physics.js';
import { createUI } from './ui.js';

const canvas = document.getElementById('gl');
const uiRoot = document.getElementById('ui-root');
const fatal = document.getElementById('fatal');

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  fatal.hidden = false;
  fatal.textContent = 'WebGL2 unavailable: ' + err.message;
  throw err;
}

// ------------------------------------------------------------------ state
const state = {
  mode: 'orbit',           // 'orbit' | 'launch'
  starType: 'blue',
  showGrid: true,
  showJets: true,
  doppler: true,
  timeDilation: false,
  spin: 0.35,
  lensing: 1.0,
  diskTemp: 1.0,
  orbitSpeed: 2.0,
  palette: 0,
  uiHidden: false,
};

const physics = new TDEPhysics();

// transient visual energy
let diskBoost = 0.0;
let jetSurge = 0.0;
let simTime = 0.0;
const ripples = [];        // {t0, s}

function addRipple(strength) {
  ripples.push({ t0: simTime, s: strength });
  if (ripples.length > 4) ripples.shift();
}

// ------------------------------------------------------------------ camera
const cam = {
  yaw: 0.55, pitch: 0.30, dist: 24,
  tYaw: 0.55, tPitch: 0.30, tDist: 24,
  fov: 50*Math.PI/180,
  pos: [0,0,24], right: [1,0,0], up: [0,1,0], forward: [0,0,-1],
};

const v3 = {
  sub: (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  cross: (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  norm: (a) => { const l = Math.hypot(a[0],a[1],a[2]) || 1; return [a[0]/l,a[1]/l,a[2]/l]; },
};

function updateCamera(dt, idleFor) {
  if (idleFor > 4.0) cam.tYaw += dt*0.035;              // gentle cinematic drift
  const k = 1-Math.exp(-dt*6);
  cam.yaw += (cam.tYaw-cam.yaw)*k;
  cam.pitch += (cam.tPitch-cam.pitch)*k;
  cam.dist += (cam.tDist-cam.dist)*k;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  cam.pos = [
    cam.dist*cp*Math.sin(cam.yaw),
    cam.dist*sp,
    cam.dist*cp*Math.cos(cam.yaw),
  ];
  cam.forward = v3.norm(v3.sub([0,0,0], cam.pos));
  cam.right = v3.norm(v3.cross(cam.forward, [0,1,0]));
  cam.up = v3.cross(cam.right, cam.forward);
}

// ------------------------------------------------------------------ actions
const actions = {
  setMode(m) { state.mode = m; ui.sync(); },
  setStarType(t) { state.starType = t; ui.sync(); },
  setToggle(key, value) { state[key] = value; },
  setSlider(key, value) { state[key] = value; },
  setPalette(i) { state.palette = i; ui.sync(); },
  hideUI(hidden) { state.uiHidden = hidden; ui.sync(); },
  preset(name) {
    if (name === 'tde'){
      physics.spawnGrazing('blue', 9.0, 3.4, 0.10);
    } else if (name === 'binary'){
      physics.spawnBinary();
    } else if (name === 'storm'){
      physics.startStorm();
    } else if (name === 'quiescent'){
      physics.clear();
      diskBoost = 0; jetSurge = 0; ripples.length = 0;
    }
  },
};

const ui = createUI(uiRoot, state, actions);

// initial ambient star: subtle approach already under way
physics.spawnGrazing('blue', 11.0, 3.8, 0.0, 2.2);

// ------------------------------------------------------------------ input
let lastInteraction = performance.now()/1000;
let dragging = false;
let lastX = 0, lastY = 0;
let launch = null;   // {a:[x,y,z], b:[x,y,z], startX, startY}
let preview = null;

function mouseRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const ndcX = (clientX-rect.left)/rect.width*2-1;
  const ndcY = 1-(clientY-rect.top)/rect.height*2;
  const tan = Math.tan(cam.fov/2);
  const aspect = rect.width/rect.height;
  const dir = v3.norm([
    cam.forward[0] + cam.right[0]*ndcX*tan*aspect + cam.up[0]*ndcY*tan,
    cam.forward[1] + cam.right[1]*ndcX*tan*aspect + cam.up[1]*ndcY*tan,
    cam.forward[2] + cam.right[2]*ndcX*tan*aspect + cam.up[2]*ndcY*tan,
  ]);
  return { origin: cam.pos.slice(), dir };
}

// intersect ray with the plane through the black hole perpendicular to view
function planePoint(clientX, clientY) {
  const { origin, dir } = mouseRay(clientX, clientY);
  const n = cam.forward;
  const denom = dir[0]*n[0]+dir[1]*n[1]+dir[2]*n[2];
  let t = Math.abs(denom) > 1e-4
    ? -(origin[0]*n[0]+origin[1]*n[1]+origin[2]*n[2])/denom
    : cam.dist;
  const p = [
    origin[0]+dir[0]*t,
    origin[1]+dir[1]*t,
    origin[2]+dir[2]*t,
  ];
  const r = Math.hypot(p[0],p[1],p[2]);
  const clamped = Math.min(40, Math.max(3.5, r));
  const s = r > 1e-4 ? clamped/r : 1;
  return [p[0]*s, p[1]*s, p[2]*s];
}

canvas.addEventListener('pointerdown', (e) => {
  lastInteraction = performance.now()/1000;
  dragging = true;
  lastX = e.clientX; lastY = e.clientY;
  canvas.classList.add('dragging');
  canvas.setPointerCapture(e.pointerId);
  if (state.mode === 'launch'){
    launch = { a: planePoint(e.clientX, e.clientY), b: null, startX: e.clientX, startY: e.clientY };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  lastInteraction = performance.now()/1000;
  const dx = e.clientX-lastX, dy = e.clientY-lastY;
  lastX = e.clientX; lastY = e.clientY;
  if (state.mode === 'orbit'){
    cam.tYaw -= dx*0.005;
    cam.tPitch = Math.max(-1.35, Math.min(1.35, cam.tPitch+dy*0.005));
  } else if (launch){
    launch.b = planePoint(e.clientX, e.clientY);
    updatePreview();
  }
});

function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  canvas.classList.remove('dragging');
  lastInteraction = performance.now()/1000;
  if (state.mode === 'launch' && launch){
    const dx = e.clientX-launch.startX, dy = e.clientY-launch.startY;
    if (Math.hypot(dx,dy) > 4 && launch.b){
      const a = launch.a, b = launch.b;
      const dir = v3.norm([b[0]-a[0], b[1]-a[1], b[2]-a[2]]);
      const dragLen = Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
      const speed = Math.min(0.85, Math.max(0.06, dragLen*0.15));
      physics.spawnStar(state.starType, a, [dir[0]*speed, dir[1]*speed, dir[2]*speed]);
    }
    launch = null;
    preview = null;
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  lastInteraction = performance.now()/1000;
  cam.tDist = Math.min(70, Math.max(6, cam.tDist*Math.exp(e.deltaY*0.001)));
}, { passive: false });

function updatePreview() {
  if (!launch || !launch.b) { preview = null; return; }
  const a = launch.a, b = launch.b;
  const dir = v3.norm([b[0]-a[0], b[1]-a[1], b[2]-a[2]]);
  const dragLen = Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
  const speed = Math.min(0.85, Math.max(0.06, dragLen*0.15));
  const vel = [dir[0]*speed, dir[1]*speed, dir[2]*speed];
  const result = physics.predict(a, vel);
  preview = { points: result.points, count: result.count, color: STAR_TYPES[state.starType].color };
}

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT')) return;
  const k = e.key.toLowerCase();
  if (k === 'h') actions.hideUI(!state.uiHidden);
  else if (k === 'g') actions.setToggle('showGrid', !state.showGrid);
  else if (k === 'j') actions.setToggle('showJets', !state.showJets);
  else if (k === 'd') actions.setToggle('doppler', !state.doppler);
  else if (k === 't') actions.setToggle('timeDilation', !state.timeDilation);
  else if (k >= '1' && k <= '4'){
    actions.preset(['tde','binary','storm','quiescent'][parseInt(k,10)-1]);
  }
  ui.sync();
});

// ------------------------------------------------------------------ resize
function resize() {
  const scale = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.resize(window.innerWidth, window.innerHeight, scale);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ loop
let lastT = performance.now()/1000;

function frame() {
  const now = performance.now()/1000;
  const realDt = Math.min(0.05, now-lastT);
  lastT = now;

  const timeScale = (state.timeDilation ? 0.2 : 1.0)*state.orbitSpeed;
  const simDt = realDt*timeScale;
  simTime += simDt;

  updateCamera(realDt, now-lastInteraction);
  physics.update(simDt);

  // route physics events to visual effects
  for (const ev of physics.events){
    if (ev.type === 'devour'){
      addRipple(0.9); jetSurge = 1.0; diskBoost = Math.min(2.0, diskBoost+0.35);
    } else if (ev.type === 'disrupt'){
      addRipple(0.55); jetSurge = Math.max(jetSurge, 0.7); diskBoost = Math.min(2.0, diskBoost+0.25);
    } else if (ev.type === 'merge'){
      addRipple(1.3); jetSurge = 1.0; diskBoost = Math.min(2.0, diskBoost+0.5);
    } else if (ev.type === 'rippleSmall'){
      addRipple(0.3);
    }
  }
  physics.events.length = 0;
  diskBoost *= Math.exp(-realDt*0.7);
  jetSurge *= Math.exp(-realDt*1.1);

  // pack active ripples for the grid shader
  const rippleTime = new Float32Array(4).fill(-1000);
  const rippleStrength = new Float32Array(4);
  let slot = 0;
  for (let i=ripples.length-1;i>=0 && slot<4;i--){
    if (simTime-ripples[i].t0 < 8.0){
      rippleTime[slot] = ripples[i].t0;
      rippleStrength[slot] = ripples[i].s;
      slot++;
    }
  }

  renderer.render({
    camera: cam,
    state,
    physics,
    time: simTime,
    diskBoost,
    jetSurge,
    rippleTime,
    rippleStrength,
    preview,
  });

  requestAnimationFrame(frame);
}

ui.sync();
requestAnimationFrame(frame);
