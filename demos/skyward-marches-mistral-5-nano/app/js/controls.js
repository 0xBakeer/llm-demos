'use strict';
// Input handling, free-flight camera model, cinematic tour and landmark navigation.

const Input = {
  keys: Object.create(null),
  dragging: false,
  lastX: 0, lastY: 0,
  dragDX: 0, dragDY: 0,
  wheelDelta: 0,
  pinchDelta: 0,
  lastPinch: 0,
  touchMode: false,
  moved: false, // any steering input this frame
};

const Actions = {
  tour: null, day: null, hide: null, landmark: null, ride: null, courier: null,
  atlas: null, atlasClose: null,
};

function initInput(canvas) {
  window.addEventListener('keydown', (e) => {
    Input.keys[e.code] = true;
    Input.moved = true;
    if (e.code === 'KeyT' && Actions.tour) Actions.tour();
    if (e.code === 'KeyG' && Actions.ride) Actions.ride();
    if (e.code === 'KeyR' && Actions.courier) Actions.courier();
    if (e.code === 'KeyM' && Actions.atlas) Actions.atlas();
    if (e.code === 'Escape' && Actions.atlasClose) Actions.atlasClose();
    if (e.code === 'KeyL' && Actions.day) Actions.day();
    if (e.code === 'KeyH' && Actions.hide) Actions.hide();
    if (/^Digit[1-7]$/.test(e.code) && Actions.landmark) Actions.landmark(e.code.slice(5));
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { Input.keys[e.code] = false; });
  window.addEventListener('blur', () => { Input.keys = Object.create(null); Input.dragging = false; });

  canvas.addEventListener('mousedown', (e) => {
    Input.dragging = true; Input.lastX = e.clientX; Input.lastY = e.clientY;
  });
  window.addEventListener('mouseup', () => { Input.dragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (!Input.dragging) return;
    Input.dragDX += e.clientX - Input.lastX;
    Input.dragDY += e.clientY - Input.lastY;
    Input.lastX = e.clientX; Input.lastY = e.clientY;
    Input.moved = true;
  });
  canvas.addEventListener('wheel', (e) => {
    Input.wheelDelta += e.deltaY;
    Input.moved = true;
    e.preventDefault();
  }, { passive: false });

  const touches = new Map();
  canvas.addEventListener('touchstart', (e) => {
    Input.touchMode = true;
    for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
    Input.moved = true;
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      const prev = touches.get(t.identifier);
      if (prev && touches.size === 1) {
        Input.dragDX += t.clientX - prev.x;
        Input.dragDY += t.clientY - prev.y;
      }
      touches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    if (e.touches.length === 2) {
      const a = e.touches[0], b = e.touches[1];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (Input.lastPinch > 0) Input.pinchDelta += d - Input.lastPinch;
      Input.lastPinch = d;
      Input.moved = true;
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) touches.delete(t.identifier);
    if (e.touches.length < 2) Input.lastPinch = 0;
    e.preventDefault();
  }, { passive: false });
}

// ---------------- camera ----------------

const Cam = {
  pos: [230, 150, 330],
  yaw: 0, pitch: 0, roll: 0,
  fov: 48 * Math.PI / 180,
  speed: 90,
  vel: [0, 0, 0],
  mode: 'tour', // 'tour' | 'free' | 'glide' | 'blend'
  glideFrom: null, glideTo: null, glideLookFrom: null, glideLookTo: null, glideT: 0, glideDur: 2.6,
  glideCloud: false, glideTeleported: false,
  blendFromPos: null, blendFromLook: null, blendT: 0, blendDur: 1.6,
};

function camForward() {
  const cp = Math.cos(Cam.pitch);
  return [-Math.sin(Cam.yaw) * cp, Math.sin(Cam.pitch), -Math.cos(Cam.yaw) * cp];
}
function camRight() {
  return [Math.cos(Cam.yaw), 0, -Math.sin(Cam.yaw)];
}
function lookToYawPitch(pos, look) {
  const d = vnorm(vsub(look, pos));
  const pitch = Math.asin(clamp(d[1], -1, 1));
  const yaw = Math.atan2(-d[0], -d[2]);
  return { yaw, pitch };
}
function setCameraLook(pos, look) {
  Cam.pos = pos.slice();
  const yp = lookToYawPitch(pos, look);
  Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
  Cam.vel = [0, 0, 0];
}
function currentLook() {
  const f = camForward();
  return vadd(Cam.pos, f);
}

// ---------------- tour ----------------

const Tour = {
  shots: [
    { pos: [195, 132, 285], look: [48, 88, 28], fov: 50, dur: 16 },
    { pos: [130, 108, 200], look: [54, 92, 40], fov: 50, dur: 12 },
    { pos: [150, 80, 70], look: [240, 62, 47], fov: 55, dur: 10 },
    { pos: [250, 60, 600], look: [182, 14, 452], fov: 55, dur: 8 },
    { pos: [64, 72, 168], look: [36, 30, 106], fov: 58, dur: 8 },
    { pos: [82, -48, 202], look: [45, 28, 78], fov: 55, dur: 12 },
    { pos: [-320, 230, -420], look: [54, 80, 54], fov: 45, dur: 14 },
    { pos: [180, 165, 290], look: [40, 85, 20], fov: 48, dur: 12 },
  ],
  time: 0,
  total: 0,
  starts: [],
};

function initTour() {
  Tour.total = 0;
  Tour.starts = [];
  for (const s of Tour.shots) { Tour.starts.push(Tour.total); Tour.total += s.dur; }
}

function catmullRomVec(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    out[i] = 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
  }
  return out;
}

function evalTour(t) {
  const shots = Tour.shots;
  const n = shots.length;
  t = ((t % Tour.total) + Tour.total) % Tour.total;
  let i = 0;
  while (i < n - 1 && t >= Tour.starts[i + 1]) i++;
  const u = (t - Tour.starts[i]) / shots[i].dur;
  const p0 = shots[(i - 1 + n) % n].pos, p1 = shots[i].pos;
  const p2 = shots[(i + 1) % n].pos, p3 = shots[(i + 2) % n].pos;
  const pos = catmullRomVec(p0, p1, p2, p3, u);
  const lu = smoothstep(0, 1, u);
  const look = vlerp(shots[i].look, shots[(i + 1) % n].look, lu);
  const fov = lerp(shots[i].fov, shots[(i + 1) % n].fov, lu) * Math.PI / 180;
  return { pos, look, fov };
}

function applyTourCamera() {
  const c = evalTour(Tour.time);
  Cam.pos = c.pos;
  const yp = lookToYawPitch(c.pos, c.look);
  Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
  Cam.fov = c.fov;
}

// ---------------- per-frame camera update ----------------

function startGlide(landmark) {
  Ride.active = false;
  Courier.active = false;
  Cam.mode = 'glide';
  Cam.glideFrom = Cam.pos.slice();
  Cam.glideLookFrom = currentLook();
  Cam.glideTo = landmark.pos.slice();
  Cam.glideLookTo = landmark.look.slice();
  Cam.glideT = 0;
  Cam.glideTeleported = false;
  // safe route: if the straight path clips solid terrain, use a brief cloud transition
  Cam.glideCloud = false;
  if (R.solidAt) {
    for (let s = 1; s < 24; s++) {
      if (R.solidAt(vlerp(Cam.pos, landmark.pos, s / 24))) { Cam.glideCloud = true; break; }
    }
  }
}

function resumeTour() {
  Ride.active = false;
  Courier.active = false;
  Cam.mode = 'blend';
  Cam.blendFromPos = Cam.pos.slice();
  Cam.blendFromLook = currentLook();
  Cam.blendT = 0;
}

// ---------------- dragon ride ----------------

const Ride = {
  active: false,
  pos: [320, 100, 260],
  yaw: 0, pitch: 0, roll: 0,
  speed: 55,
  flapPhase: 0,
  fold: 0,
  boosting: false,
  camPos: [350, 112, 280],
};

function rideForward() {
  const cp = Math.cos(Ride.pitch);
  return [-Math.sin(Ride.yaw) * cp, Math.sin(Ride.pitch), -Math.cos(Ride.yaw) * cp];
}

function toggleRide() {
  if (Ride.active) {
    // dismount: hand the chase camera to free flight
    Ride.active = false;
    Courier.active = false;
    Cam.mode = 'free';
    Cam.pos = Ride.camPos.slice();
    const f = rideForward();
    const yp = lookToYawPitch(Cam.pos, vadd(Cam.pos, f));
    Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
    Cam.vel = vscale(f, Ride.speed);
    Cam.fov = 55 * Math.PI / 180;
  } else {
    // mount: launch in clear air facing the capital
    Ride.active = true;
    Cam.mode = 'ride';
    Ride.pos = [320, 100, 260];
    let guard = 0;
    while (R.solidAt && R.solidAt(Ride.pos) && guard++ < 40) Ride.pos[1] += 10;
    const d = vnorm(vsub([54, 90, 30], Ride.pos));
    Ride.yaw = Math.atan2(-d[0], -d[2]);
    Ride.pitch = 0.04;
    Ride.roll = 0;
    Ride.speed = 55;
    Ride.fold = 0;
    const f = rideForward();
    Ride.camPos = [Ride.pos[0] - f[0] * 44, Ride.pos[1] - f[1] * 44 + 20, Ride.pos[2] - f[2] * 44];
  }
}

function updateRide(dt) {
  const k = Input.keys;
  const fwdInput = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0);
  const yawInput = ((k.KeyA || k.ArrowLeft) ? 1 : 0) - ((k.KeyD || k.ArrowRight) ? 1 : 0);
  const climbInput = (k.Space ? 1 : 0) - ((k.KeyC || k.ControlLeft || k.ControlRight) ? 1 : 0);
  const boost = !!(k.ShiftLeft || k.ShiftRight);
  Ride.boosting = boost;

  const sens = 0.0032;
  const dragDX = Input.dragDX, dragDY = Input.dragDY;
  Ride.yaw -= dragDX * sens;
  Ride.pitch = clamp(Ride.pitch - dragDY * sens, -1.2, 1.2);
  Ride.yaw += yawInput * 1.3 * dt;
  Input.dragDX = 0; Input.dragDY = 0;
  Input.wheelDelta = 0; Input.pinchDelta = 0;

  const fwd = rideForward();
  const targetSpeed = 55 * (boost ? 3 : 1) * (fwdInput > 0 ? 1.35 : (fwdInput < 0 ? 0.35 : 1));
  Ride.speed = damp(Ride.speed, targetSpeed, 1.8, dt);
  const climbVel = climbInput * 26 - (climbInput === 0 ? 3 : 0); // gentle glide sink
  const nx = Ride.pos[0] + fwd[0] * Ride.speed * dt;
  const ny = Ride.pos[1] + (fwd[1] * Ride.speed + climbVel) * dt;
  const nz = Ride.pos[2] + fwd[2] * Ride.speed * dt;
  const head = [nx + fwd[0] * 12, ny + fwd[1] * 12, nz + fwd[2] * 12];
  const clear = (p) => !R.solidAt || !R.solidAt(p);
  if (clear([nx, ny, nz]) && clear(head)) {
    Ride.pos[0] = nx; Ride.pos[1] = ny; Ride.pos[2] = nz;
  } else {
    Ride.speed = damp(Ride.speed, 20, 4, dt); // scrape against terrain
  }
  if (Ride.pos[1] < -170) Ride.pos[1] = -170;

  // banking into turns; the chase camera banks with the dragon
  const targetRoll = -yawInput * 0.5 - dragDX * 0.002;
  Ride.roll = damp(Ride.roll, targetRoll, 3, dt);
  Cam.roll = damp(Cam.roll, Ride.roll * 0.55, 3, dt);

  // wing beat: fast when lifting, slow glide, folded when diving or boosting
  const flapFreq = boost ? 5 : (climbInput > 0 ? 8 : 3.5);
  Ride.flapPhase += dt * flapFreq;
  const foldTarget = (climbInput < 0 || boost) ? 1 : 0;
  Ride.fold = damp(Ride.fold, foldTarget, 3, dt);

  // chase camera: behind and slightly above, collision-aware boom
  const dist = 44, height = 20;
  const desired = [
    Ride.pos[0] - fwd[0] * dist,
    Ride.pos[1] - fwd[1] * dist + height,
    Ride.pos[2] - fwd[2] * dist,
  ];
  const anchor = [Ride.pos[0], Ride.pos[1] + 2, Ride.pos[2]];
  let t = 1;
  if (R.solidAt) {
    for (let s = 1; s <= 12; s++) {
      const p = vlerp(anchor, desired, s / 12);
      if (R.solidAt(p)) { t = Math.max(0.2, (s - 1) / 12); break; }
    }
  }
  const camTarget = vlerp(anchor, desired, t);
  for (let i = 0; i < 3; i++) Ride.camPos[i] = damp(Ride.camPos[i], camTarget[i], 6, dt);
  Cam.pos = Ride.camPos.slice();
  const look = [
    Ride.pos[0] + fwd[0] * 30,
    Ride.pos[1] + fwd[1] * 30 + 2,
    Ride.pos[2] + fwd[2] * 30,
  ];
  const yp = lookToYawPitch(Cam.pos, look);
  Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
  Cam.fov = damp(Cam.fov, (boost ? 68 : 60) * Math.PI / 180, 2, dt);
}

// ---------------- courier run ----------------

const COURIER_HOOPS = [
  { pos: [300, 112, 220] },
  { pos: [215, 110, 35] },
  { pos: [136, 126, -24] },
  { pos: [16, 128, -34] },
  { pos: [-64, 112, 58] },
  { pos: [-140, 100, 170] },
];

const Atlas = { open: false };

const Courier = {
  active: false,
  done: false,
  hoops: [],
  next: 0,
  startTime: 0,
  elapsed: 0,
  prevSide: null,
  prevPos: null,
  streamers: [],
};

function initCourier() {
  Courier.hoops = COURIER_HOOPS.map((h, i, arr) => {
    const dir = i < arr.length - 1
      ? vnorm(vsub(arr[i + 1].pos, h.pos))
      : vnorm(vsub(h.pos, arr[i - 1].pos));
    return { pos: h.pos, dir, flash: 0, passed: false };
  });
}

function startCourierRun() {
  if (!Ride.active) toggleRide();
  Courier.active = true;
  Courier.done = false;
  Courier.next = 0;
  Courier.startTime = time;
  Courier.prevSide = null;
  Courier.prevPos = null;
  Courier.streamers = [];
  for (const h of Courier.hoops) { h.flash = 0; h.passed = false; }
  // align to the first gate
  const h = Courier.hoops[0];
  Ride.pos = [h.pos[0] - h.dir[0] * 45, h.pos[1] - h.dir[1] * 45, h.pos[2] - h.dir[2] * 45];
  Ride.yaw = Math.atan2(-h.dir[0], -h.dir[2]);
  Ride.pitch = Math.asin(clamp(h.dir[1], -1, 1));
  Ride.roll = 0;
  Ride.speed = 55;
  Ride.fold = 0;
  const f = rideForward();
  Ride.camPos = [Ride.pos[0] - f[0] * 44, Ride.pos[1] - f[1] * 44 + 20, Ride.pos[2] - f[2] * 44];
  showToast('Courier run \u2014 fly through the gold hoops');
}

function toggleCourier() { // button: start or leave
  if (Courier.active) {
    Courier.active = false;
    showToast('Courier run ended');
  } else {
    startCourierRun();
  }
}

function courierKey() { // R: start, leave, or replay when the run is complete
  if (Courier.active && Courier.done) startCourierRun();
  else toggleCourier();
}

function updateCamera(dt) {
  const k = Input.keys;

  // atlas open: freeze the camera; M / Escape / CLOSE dismisses
  if (Atlas.open) {
    Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
    return;
  }

  if (Cam.mode === 'ride') {
    updateRide(dt);
    return;
  }

  if (Cam.mode === 'tour') {
    Tour.time += dt;
    // any steering input takes over
    const steering = Input.dragDX !== 0 || Input.dragDY !== 0 || Input.wheelDelta !== 0 || Input.pinchDelta !== 0 ||
      k.KeyW || k.KeyS || k.KeyA || k.KeyD || k.KeyQ || k.KeyE || k.Space || k.KeyC ||
      k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight || k.ShiftLeft || k.ShiftRight;
    if (steering) {
      applyTourCamera();
      Cam.mode = 'free';
      const f = camForward();
      Cam.vel = vscale(f, Cam.speed);
    } else {
      applyTourCamera();
      Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
      return;
    }
  }

  if (Cam.mode === 'blend') {
    Tour.time += dt;
    Cam.blendT += dt;
    const u = easeInOut(clamp(Cam.blendT / Cam.blendDur, 0, 1));
    const c = evalTour(Tour.time);
    Cam.pos = vlerp(Cam.blendFromPos, c.pos, u);
    const look = vlerp(Cam.blendFromLook, c.look, u);
    const yp = lookToYawPitch(Cam.pos, look);
    Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
    Cam.fov = lerp(Cam.fov, c.fov, u);
    if (Cam.blendT >= Cam.blendDur) Cam.mode = 'tour';
    Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
    return;
  }

  if (Cam.mode === 'glide') {
    Cam.glideT += dt;
    // steering cancels the journey and hands control back
    const steering = Input.dragDX !== 0 || Input.dragDY !== 0 || Input.wheelDelta !== 0 || Input.pinchDelta !== 0 ||
      k.KeyW || k.KeyS || k.KeyA || k.KeyD || k.KeyQ || k.KeyE || k.Space || k.KeyC ||
      k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight || k.ShiftLeft || k.ShiftRight;
    if (steering) {
      Cam.mode = 'free';
      Cam.vel = vscale(camForward(), Cam.speed);
      const cf = document.getElementById('cloud-fade');
      if (cf) cf.style.opacity = '0';
      Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
      return;
    }
    if (Cam.glideCloud) {
      // brief cloud transition: fade out, reposition at the midpoint, fade back in
      const T = 1.1;
      const t = Cam.glideT;
      const cf = document.getElementById('cloud-fade');
      if (t < T / 2) {
        if (cf) cf.style.opacity = String(Math.min(1, t / (T / 2)));
      } else {
        if (!Cam.glideTeleported) {
          Cam.glideTeleported = true;
          Cam.pos = Cam.glideTo.slice();
          const yp = lookToYawPitch(Cam.pos, Cam.glideLookTo);
          Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
        }
        if (cf) cf.style.opacity = String(Math.max(0, 1 - (t - T / 2) / (T / 2)));
      }
      if (t >= T) {
        Cam.mode = 'free';
        Cam.vel = [0, 0, 0];
        Cam.glideTeleported = false;
        if (cf) cf.style.opacity = '0';
      }
      Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
      return;
    }
    const u = easeInOut(clamp(Cam.glideT / Cam.glideDur, 0, 1));
    Cam.pos = vlerp(Cam.glideFrom, Cam.glideTo, u);
    const look = vlerp(Cam.glideLookFrom, Cam.glideLookTo, u);
    const yp = lookToYawPitch(Cam.pos, look);
    Cam.yaw = yp.yaw; Cam.pitch = yp.pitch;
    if (Cam.glideT >= Cam.glideDur) {
      Cam.mode = 'free';
      Cam.vel = [0, 0, 0];
    }
    Input.dragDX = 0; Input.dragDY = 0; Input.wheelDelta = 0; Input.pinchDelta = 0;
    return;
  }

  // ---- free flight ----
  const fwdInput = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0);
  const yawInput = ((k.KeyA || k.ArrowLeft) ? 1 : 0) - ((k.KeyD || k.ArrowRight) ? 1 : 0);
  const climbInput = (k.Space ? 1 : 0) - ((k.KeyC || k.ControlLeft || k.ControlRight) ? 1 : 0);
  const strafeInput = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0);
  const boost = k.ShiftLeft || k.ShiftRight;

  const sens = 0.0032;
  const dragDX = Input.dragDX, dragDY = Input.dragDY;
  Cam.yaw -= dragDX * sens;
  Cam.pitch -= dragDY * sens;
  Cam.yaw += yawInput * 1.5 * dt;
  Cam.pitch = clamp(Cam.pitch, -1.45, 1.45);
  Input.dragDX = 0; Input.dragDY = 0;

  Cam.speed = clamp(Cam.speed + Input.wheelDelta * 0.05 + Input.pinchDelta * 0.6, 15, 500);
  Input.wheelDelta = 0; Input.pinchDelta = 0;

  const fwd = camForward(), right = camRight();
  const spd = Cam.speed * (boost ? 3.4 : 1);
  const desired = [
    fwd[0] * fwdInput * spd + right[0] * strafeInput * spd * 0.7,
    fwd[1] * fwdInput * spd + climbInput * spd * 0.7,
    fwd[2] * fwdInput * spd + right[2] * strafeInput * spd * 0.7,
  ];
  for (let i = 0; i < 3; i++) Cam.vel[i] = damp(Cam.vel[i], desired[i], 2.2, dt);
  Cam.pos[0] += Cam.vel[0] * dt;
  Cam.pos[1] += Cam.vel[1] * dt;
  Cam.pos[2] += Cam.vel[2] * dt;

  const targetRoll = -yawInput * 0.35 - dragDX * 0.0015;
  Cam.roll = damp(Cam.roll, targetRoll, 3, dt);
  Cam.fov = damp(Cam.fov, (boost ? 62 : 55) * Math.PI / 180, 2, dt);
}
