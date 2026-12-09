// main.js — DOMINO CATHEDRAL runtime: scene loading, input tools, UI wiring
// and the frame loop. No telemetry, no overlays — just the monument.

import { Renderer, THEMES } from './renderer.js';
import { AudioEngine } from './audio.js';
import { PhysicsWorld, rayOBB, rayPlaneY } from './physics.js';
import { createScene, addSceneStatics, DOMINO, matFor } from './scenes.js';
import { V3, Q4, M4, clamp, lerp, easeInOutCubic, easeOutBack } from './math.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const dock = $('dock');
const unhideBtn = $('unhideBtn');
const toastEl = $('toast');

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  document.body.innerHTML =
    '<div style="position:fixed;inset:0;display:grid;place-items:center;color:#d8ab5e;' +
    'font-family:system-ui;font-size:14px;letter-spacing:0.05em;text-align:center;padding:24px">' +
    'DOMINO CATHEDRAL needs WebGL2.<br><span style="opacity:0.6">' + String(err.message || err) + '</span></div>';
  throw err;
}
const audio = new AudioEngine();

// ---------------------------------------------------------------------------
// state
// ---------------------------------------------------------------------------

let world = null;
let scene = null;
let handle = null;
let presetId = 'cathedral';
let spacing = 0.62;
let bullet = false;
let timeScale = 1;
let tool = 'orbit';
let soundOn = true;
let rebuilding = null;
let drawStroke = null;

// ---------------------------------------------------------------------------
// toast
// ---------------------------------------------------------------------------

let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// ---------------------------------------------------------------------------
// scene loading
// ---------------------------------------------------------------------------

function loadPreset(id, sp, announce = true) {
  presetId = id;
  spacing = sp;
  scene = createScene(id, sp);
  world = new PhysicsWorld();
  world.gravity = -9.81 * parseFloat(sliderGravity.value);
  addSceneStatics(world, scene);
  handle = scene.spawn(world);
  renderer.setStaticVisuals(scene);
  renderer.resetRipples();
  renderer.focusOn(scene);
  rebuilding = null;
  drawStroke = null;
  if (announce) toast(scene.title);
}

// ---------------------------------------------------------------------------
// actions
// ---------------------------------------------------------------------------

function triggerCascade() {
  audio.ensure();
  if (!handle) return;
  rebuilding = null;
  const ok = handle.trigger();
  toast(ok ? 'Cascade initiated' : 'The monument stands — Reverse Rebuild (R)');
}

function toggleBullet() {
  bullet = !bullet;
  timeScale = bullet ? 0.18 : 1;
  btnBullet.classList.toggle('active', bullet);
  toast(bullet ? 'Bullet-time · 0.18×' : 'Time restored');
}

function setHingeQuat(h) {
  const ha = h.angle * 0.5, sa = Math.sin(ha), ca = Math.cos(ha);
  const ax = h.axis.x * sa, ay = h.axis.y * sa, az = h.axis.z * sa, aw = ca;
  const bq = h.baseQuat;
  h.quat.set(
    aw * bq.x + ax * bq.w + ay * bq.z - az * bq.y,
    aw * bq.y - ax * bq.z + ay * bq.w + az * bq.x,
    aw * bq.z + ax * bq.y - ay * bq.x + az * bq.w,
    aw * bq.w - ax * bq.x - ay * bq.y - az * bq.z
  );
}

function startRebuild() {
  if (!handle || rebuilding) return;
  audio.ensure();
  const items = [];
  for (const b of world.bodies) {
    if (b.dead) continue;
    if (b.kind === 'hinge') {
      if (b.home) items.push({ hinge: b, a0: b.angle });
      continue;
    }
    if (!b.home) continue;
    items.push({ body: b, p0: b.pos.clone(), q0: b.quat.clone() });
  }
  for (const s of handle.shards) s.dead = true;
  rebuilding = { t: 0, dur: 1.4, items };
  audio.whoosh(0.7);
  toast('Reverse rebuild');
}

function updateRebuild(dt) {
  const rb = rebuilding;
  rb.t += dt / rb.dur;
  const t = Math.min(1, rb.t);
  const pe = easeOutBack(t);      // magnetic overshoot snap
  const qe = easeInOutCubic(t);
  for (const it of rb.items) {
    if (it.hinge) {
      const h = it.hinge;
      h.angle = lerp(it.a0, h.home.angle || 0, qe);
      h.hingeOmega = 0;
      setHingeQuat(h);
    } else {
      const home = it.body.home;
      it.body.pos.set(
        it.p0.x + (home.pos.x - it.p0.x) * pe,
        it.p0.y + (home.pos.y - it.p0.y) * pe,
        it.p0.z + (home.pos.z - it.p0.z) * pe
      );
      it.body.quat.copy(it.q0).slerp(home.quat, qe);
      it.body.vel.zero();
      it.body.angVel.zero();
    }
  }
  if (t >= 1) finishRebuild();
}

function finishRebuild() {
  const rb = rebuilding;
  for (const it of rb.items) {
    if (it.hinge) {
      const h = it.hinge;
      h.angle = h.home.angle || 0;
      h.hingeOmega = 0;
      setHingeQuat(h);
    } else {
      it.body.pos.copy(it.body.home.pos);
      it.body.quat.copy(it.body.home.quat);
      it.body.vel.zero();
      it.body.angVel.zero();
      it.body.sleeping = true;
      it.body.stillTime = 0;
      it.body.wasFallen = false;
      it.body.fallen = false;
    }
  }
  handle.resetState();
  rebuilding = null;
  audio.chime();
  toast('Monument restored');
}

function shockwave() {
  if (!world || !handle || rebuilding) return;
  audio.ensure();
  const c = scene.center;
  const R = 15;
  world.wakeAll();
  for (const b of world.bodies) {
    if (b.dead || b.kind === 'hinge') continue;
    const dx = b.pos.x - c.x;
    const dy = b.pos.y - c.y + 0.4;
    const dz = b.pos.z - c.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > R) continue;
    const f = 1 - d / R;
    const inv = 1 / Math.max(0.3, d);
    const s = 8.5 * f;
    b.vel.x += dx * inv * s;
    b.vel.y += (dy * inv * 0.5 + 3.8) * f;
    b.vel.z += dz * inv * s;
    b.angVel.x += (Math.random() - 0.5) * 7 * f;
    b.angVel.y += (Math.random() - 0.5) * 7 * f;
    b.angVel.z += (Math.random() - 0.5) * 7 * f;
  }
  renderer.shake = 0.6;
  renderer.addRingGlow(c.x, 0.5, c.z, 16, 0.8);
  audio.boom();
  toast('Shockwave');
}

function toggleCinematic() {
  renderer.cinematic = !renderer.cinematic;
  btnCinematic.classList.toggle('active', renderer.cinematic);
  toast(renderer.cinematic ? 'Cinematic camera' : 'Free orbit');
}

function toggleSound() {
  soundOn = !soundOn;
  audio.setEnabled(soundOn);
  btnSound.classList.toggle('active', soundOn);
  toast(soundOn ? 'Sound on' : 'Sound muted');
}

function toggleHide() {
  const hidden = dock.classList.toggle('hidden');
  unhideBtn.classList.toggle('show', hidden);
}

function setTool(t) {
  tool = t;
  canvas.classList.toggle('tool-draw', t === 'draw');
  canvas.classList.toggle('tool-sphere', t === 'sphere');
}

// ---------------------------------------------------------------------------
// picking & tools
// ---------------------------------------------------------------------------

const _ro = new V3();
const _rd = new V3();
const _pv = new M4();
const _inv = new M4();

function screenRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
  M4.mul(renderer.proj, renderer.view, _pv);
  if (!M4.invert(_pv, _inv)) return false;
  const p0 = _inv.transformPoint({ x: nx, y: ny, z: -1 });
  const p1 = _inv.transformPoint({ x: nx, y: ny, z: 1 });
  _ro.copy(p0);
  _rd.copy(p1).sub(p0).normalize();
  return true;
}

function clickTip(cx, cy) {
  if (!screenRay(cx, cy)) return;
  let best = null, bestT = Infinity;
  for (const b of world.bodies) {
    if (b.dead || !b.isDomino) continue;
    const t = rayOBB(_ro.x, _ro.y, _ro.z, _rd.x, _rd.y, _rd.z, b);
    if (t >= 0 && t < bestT) { bestT = t; best = b; }
  }
  if (!best) return;
  best.wake();
  let tx, tz;
  if (best.pathTan) {
    tx = best.pathTan.x; tz = best.pathTan.z;
  } else {
    tx = best.pos.x - scene.center.x;
    tz = best.pos.z - scene.center.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
  }
  best.applyImpulse(tx * 0.34, 0.02, tz * 0.34, best.pos.x, best.pos.y + 0.45, best.pos.z);
  audio.clack(0.4);
}

function addDrawPoint(cx, cy) {
  if (handle.dominoes.length > 700) return;
  if (!screenRay(cx, cy)) return;
  if (Math.abs(_rd.y) < 1e-4) return;
  const t = rayPlaneY(_ro.x, _ro.y, _ro.z, _rd.x, _rd.y, _rd.z, 0.02);
  if (t < 0) return;
  const px = _ro.x + _rd.x * t;
  const pz = _ro.z + _rd.z * t;
  let tx = 1, tz = 0;
  if (drawStroke.last) {
    const dx = px - drawStroke.last.x;
    const dz = pz - drawStroke.last.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < spacing * spacing * 0.85) return;
    const l = Math.sqrt(d2);
    tx = dx / l; tz = dz / l;
  }
  const yaw = Math.atan2(tx, tz);
  const idx = handle.dominoes.length;
  const b = world.addBox({
    pos: new V3(px, 0.02 + DOMINO.hy, pz),
    quat: new Q4().fromYawPitch(yaw, 0),
    hx: DOMINO.hx, hy: DOMINO.hy, hz: DOMINO.hz,
    mass: DOMINO.mass,
    material: matFor(idx),
    isDomino: true,
    tag: 'domino',
    pathTan: new V3(tx, 0, tz),
    sleeping: true,
  });
  b.home = { pos: b.pos.clone(), quat: b.quat.clone() };
  handle.dominoes.push(b);
  drawStroke.last = { x: px, z: pz };
  audio.tick();
  renderer.addGlow(px, 0.12, pz, renderer.theme.accent, 0.3, 0.35);
}

function fireSphere(cx, cy) {
  if (!screenRay(cx, cy)) return;
  const sx = _ro.x + _rd.x * 1.5;
  const sy = Math.max(0.4, _ro.y + _rd.y * 1.5);
  const sz = _ro.z + _rd.z * 1.5;
  const b = world.addSphere({
    pos: new V3(sx, sy, sz),
    r: 0.3, mass: 0.7, material: 5, tag: 'steel',
  });
  b.vel.copy(_rd).scale(17);
  b.angVel.set(_rd.z * 4, 0, -_rd.x * 4);
  b.wake();
  handle.spheres.push(b);
  if (handle.spheres.length > 14) {
    const old = handle.spheres.shift();
    old.dead = true;
  }
  audio.whoosh(0.5);
}

// ---------------------------------------------------------------------------
// pointer input
// ---------------------------------------------------------------------------

let pDown = false, pX = 0, pY = 0, pMoved = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pDown = true; pX = e.clientX; pY = e.clientY; pMoved = 0;
  audio.ensure();
  if (tool === 'sphere') fireSphere(e.clientX, e.clientY);
  else if (tool === 'draw') { drawStroke = { last: null }; addDrawPoint(e.clientX, e.clientY); }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pDown) return;
  const dx = e.clientX - pX;
  const dy = e.clientY - pY;
  pX = e.clientX; pY = e.clientY;
  pMoved += Math.abs(dx) + Math.abs(dy);
  if (tool === 'orbit') {
    renderer.orbit(dx, dy);
    canvas.classList.add('dragging');
  } else if (tool === 'draw' && drawStroke) {
    addDrawPoint(e.clientX, e.clientY);
  }
});

function endPointer(e) {
  if (!pDown) return;
  pDown = false;
  canvas.classList.remove('dragging');
  if (tool === 'orbit' && pMoved < 6) clickTip(e.clientX, e.clientY);
  drawStroke = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  renderer.zoomBy(e.deltaY);
}, { passive: false });

// ---------------------------------------------------------------------------
// keyboard
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  switch (e.code) {
    case 'Space': e.preventDefault(); triggerCascade(); break;
    case 'KeyB': toggleBullet(); break;
    case 'KeyR': startRebuild(); break;
    case 'KeyX': shockwave(); break;
    case 'KeyC': toggleCinematic(); break;
    case 'KeyM': toggleSound(); break;
    case 'KeyH': toggleHide(); break;
    case 'Digit1': setTool('orbit'); break;
    case 'Digit2': setTool('draw'); break;
    case 'Digit3': setTool('sphere'); break;
    default: break;
  }
});

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

const btnTrigger = $('btnTrigger');
const btnBullet = $('btnBullet');
const btnRebuild = $('btnRebuild');
const btnShock = $('btnShock');
const btnCinematic = $('btnCinematic');
const btnSound = $('btnSound');
const btnHide = $('btnHide');
const sliderGravity = $('sliderGravity');
const sliderSpacing = $('sliderSpacing');
const gravityVal = $('gravityVal');
const spacingVal = $('spacingVal');

function bindSeg(el, attr, cb) {
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const val = btn.getAttribute(attr);
    if (val == null) return;
    for (const b of el.querySelectorAll('button')) b.classList.toggle('active', b === btn);
    cb(val);
  });
}

bindSeg($('presetSeg'), 'data-preset', (v) => loadPreset(v, spacing));
bindSeg($('themeSeg'), 'data-theme', (v) => {
  renderer.setTheme(v);
  toast(THEMES[v].label);
});
bindSeg($('toolSeg'), 'data-tool', (v) => setTool(v));

btnTrigger.addEventListener('click', triggerCascade);
btnBullet.addEventListener('click', toggleBullet);
btnRebuild.addEventListener('click', startRebuild);
btnShock.addEventListener('click', shockwave);
btnCinematic.addEventListener('click', toggleCinematic);
btnSound.addEventListener('click', toggleSound);
btnHide.addEventListener('click', toggleHide);
unhideBtn.addEventListener('click', toggleHide);
$('dockCollapse').addEventListener('click', () => dock.classList.toggle('collapsed'));

sliderGravity.addEventListener('input', () => {
  const v = parseFloat(sliderGravity.value);
  gravityVal.textContent = v.toFixed(2) + ' g';
  if (world) world.gravity = -9.81 * v;
});

sliderSpacing.addEventListener('input', () => {
  spacingVal.textContent = parseFloat(sliderSpacing.value).toFixed(2);
});
sliderSpacing.addEventListener('change', () => {
  loadPreset(presetId, parseFloat(sliderSpacing.value), false);
  toast('Spacing ' + parseFloat(sliderSpacing.value).toFixed(2));
});

// ---------------------------------------------------------------------------
// events → sound & light
// ---------------------------------------------------------------------------

function processEvents() {
  for (const ev of world.events) {
    if (ev.type === 'impact') {
      const s = clamp(ev.imp / 0.45, 0.15, 1);
      audio.impact(s, ev.tag, ev.ka, ev.kb);
      if (s > 0.4 && (ev.tag === 'domino' || ev.ka === 'sphere' || ev.kb === 'sphere')) {
        renderer.addSparks(ev.x, ev.y, ev.z, s);
      }
    }
  }
  world.events.length = 0;

  const evs = handle.events;
  for (const ev of evs) {
    if (ev.type === 'ripple') {
      renderer.addRipple(ev.x, ev.z, 1);
    } else if (ev.type === 'trigger') {
      audio.tick();
    } else if (ev.type === 'launch') {
      audio.whoosh(0.7);
      renderer.addGlow(ev.x, ev.y, ev.z, renderer.theme.accent, 0.8, 0.5);
    } else if (ev.type === 'shatter') {
      audio.shatter();
      renderer.addGlow(ev.x, ev.y, ev.z, renderer.theme.accent, 1.2, 0.6);
    } else if (ev.type === 'burst') {
      audio.chime();
      renderer.addBloomBurst(ev.x, ev.y, ev.z);
    }
  }
  evs.length = 0;
}

// ---------------------------------------------------------------------------
// frame loop
// ---------------------------------------------------------------------------

let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;
  if (dt <= 0) return;

  audio.update(dt);

  if (rebuilding) {
    updateRebuild(dt);
  } else {
    const sdt = dt * timeScale;
    world.step(sdt);
    handle.frame(sdt);
  }

  processEvents();
  renderer.cinematicUpdate(dt, handle, scene);
  renderer.render(world, handle, dt);
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

loadPreset('cathedral', 0.62, false);
requestAnimationFrame(frame);
setTimeout(() => toast('Press Space to tip the first domino'), 900);