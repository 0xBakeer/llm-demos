import { THREE, U, Mood, WEATHER_ORDER, WEATHER_LABEL, clamp, lerp, smoothstep, damp, TAU, rad, attachU } from './core.js';
import { Sky } from './sky.js';
import { PostFX } from './post.js';
import { Dragon } from './dragon.js';
import { World, WATER_Y, HERO, createFlightCurve } from './world.js';
import { Companions, BirdFlocks, JellySwarm } from './creatures.js';
import { AtmosphereParticles, RainSystem, LightningSystem, FireSystem } from './fx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = (id) => document.getElementById(id);

/* ================================================================== */
/*  Shadows (3 cascades, custom depth maps sampled by every shader)    */
/* ================================================================== */
class ShadowSystem {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = 2048;
    const mkRT = (size) => {
      const rt = new THREE.WebGLRenderTarget(size, size, {
        type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        depthBuffer: true, stencilBuffer: false,
      });
      const dt = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      dt.format = THREE.DepthFormat; dt.minFilter = THREE.NearestFilter; dt.magFilter = THREE.NearestFilter;
      rt.depthTexture = dt;
      return rt;
    };
    this.rts = [mkRT(this.size), mkRT(this.size), mkRT(this.size)];
    this.cams = [0, 1, 2].map(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000));
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.defs = [
      { R: 96, dist: 270, far: 1150, layers: [1, 2], bias: 0.00014, nBias: 0.045 },
      { R: 470, dist: 880, far: 3400, layers: [1], bias: 0.00024, nBias: 0.17 },
      { R: 1600, dist: 2400, far: 7600, layers: [1], bias: 0.00040, nBias: 0.7 },
    ];
    U.uShadowBias.value.set(0.00014, 0.00024, 0.0004);
    U.uShadowSplits.value.set(92, 400, 1500);
    U.uShadow0.value = this.rts[0].depthTexture; U.uShadow1.value = this.rts[1].depthTexture; U.uShadow2.value = this.rts[2].depthTexture;
    this._lastSun = V(9, 9, 9); this._lastFocus = V(999, 999, 999); this._lastFarFocus = V(999, 999, 999);
    this.cacheMid = false; this.cacheFar = false; this.tick = 0;
  }
  _aim(i, center, sunDir, snap) {
    const cam = this.cams[i], d = this.defs[i];
    const f = _sv1.copy(sunDir).negate().normalize();
    const right = _sv2.crossVectors(f, _UP).normalize();
    const up = _sv3.crossVectors(right, f).normalize();
    const c = center.clone();
    const texel = (2 * d.R) / this.size;
    const cx = c.dot(right), cy = c.dot(up);
    c.addScaledVector(right, Math.round(cx / texel) * texel - cx).addScaledVector(up, Math.round(cy / texel) * texel - cy);
    cam.left = -d.R; cam.right = d.R; cam.top = d.R; cam.bottom = -d.R; cam.near = 1; cam.far = d.far;
    cam.updateProjectionMatrix();
    cam.position.copy(c).addScaledVector(sunDir, d.dist);
    cam.up.set(0, 1, 0); cam.lookAt(c);
    cam.updateMatrixWorld(true);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    U['uShadowMat' + i].value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
  update(focus, forward, sunDir, force = false) {
    this.tick++;
    const sunChanged = this._lastSun.distanceToSquared(sunDir) > 1e-7;
    const focusMoved = this._lastFocus.distanceTo(focus) > 18;
    const farMoved = this._lastFarFocus.distanceTo(focus) > 90;
    const nearCenter = focus.clone().add(V(0, 0.6, 0));
    this._aim(0, nearCenter, sunDir, true);
    // mid & far are static (no dragon) and cached
    const updateMid = sunChanged || !this.cacheMid || focusMoved;
    const updateFar = sunChanged || !this.cacheFar || farMoved || this.tick % 90 === 0;
    const midCenter = focus.clone().addScaledVector(forward, 95);
    if (updateMid) this._aim(1, midCenter, sunDir, true);
    if (updateFar) this._aim(2, focus.clone().addScaledVector(forward, 140), sunDir, true);
    this._lastSun.copy(sunDir); this._lastFocus.copy(focus); this._lastFarFocus.copy(focus);
    const r = this.renderer;
    const prevAuto = r.autoClear;
    const scene = this._scene;
    scene.overrideMaterial = this.depthMat;
    r.autoClear = false;
    const renderOne = (i) => {
      const cam = this.cams[i], rt = this.rts[i];
      cam.layers.set(this.defs[i].layers[0]);
      for (let k = 1; k < this.defs[i].layers.length; k++) cam.layers.enable(this.defs[i].layers[k]);
      r.setRenderTarget(rt);
      r.clear(true, true, false);
      r.render(scene, cam);
    };
    renderOne(0);
    if (updateMid) renderOne(1);
    if (updateFar) renderOne(2);
    scene.overrideMaterial = null;
    r.autoClear = prevAuto;
    r.setRenderTarget(null);
    this.cacheMid = true; this.cacheFar = true;
    U.uShadowReady.value = 1;
  }
}
const _sv1 = V(), _sv2 = V(), _sv3 = V(), _UP = V(0, 1, 0);

/* ================================================================== */
/*  Flight model (autopilot curve + arcade manual flight)              */
/* ================================================================== */
class Flight {
  constructor(curve) {
    this.curve = curve; this.len = curve.getLength();
    this.u = 0; this.pos = curve.getPointAt(0); this.quat = new THREE.Quaternion();
    this.prevPos = this.pos.clone(); this.vel = V(); this.speed = 41;
    this.auto = true; this.autoBlend = 1;
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0; this.pitchRate = 0; this.rollSmooth = 0;
    this.turnRate = 0; this.pitchRateS = 0; this.bankS = 0; this.diveS = 0; this.gaitT = 0; this.gliding = true;
    this.boost = 0; this.shift = 0;
    this._t0 = curve.getTangentAt(0);
    this._initOrientation();
  }
  _initOrientation() {
    const T = this.curve.getTangentAt(0);
    this.quat = this._quatFromTangent(T, 0);
    this.yaw = Math.atan2(T.x, T.z) + Math.PI; // heading convention below
    const e = new THREE.Euler().setFromQuaternion(this.quat, 'YXZ');
    this.yaw = e.y; this.pitch = e.x; this.roll = 0;
  }
  _quatFromTangent(T, bank) {
    _z.copy(T).negate().normalize();
    _x.crossVectors(_UP, _z).normalize();
    _y.crossVectors(_z, _x).normalize();
    _m.makeBasis(_x, _y, _z);
    const q = new THREE.Quaternion().setFromRotationMatrix(_m);
    if (bank) q.multiply(_qb.setFromAxisAngle(LOCAL_Z, bank));
    return q;
  }
  setManual() {
    if (!this.auto) return;
    this.auto = false;
    const e = new THREE.Euler().setFromQuaternion(this.quat, 'YXZ');
    this.yaw = e.y; this.pitch = e.x; this.roll = e.z;
    this.yawRate = 0; this.pitchRate = 0;
  }
  setAuto() {
    if (this.auto) return;
    this.auto = true; this.u = this._nearestU(this.pos);
    this.autoBlend = 0;
  }
  resetToStart() {
    this.auto = true; this.u = 0; this.autoBlend = 0;
    this.pos.copy(this.curve.getPointAt(0)); this.quat.copy(this._quatFromTangent(this.curve.getTangentAt(0), 0));
  }
  _nearestU(pos) {
    let bu = 0, bd = 1e18;
    for (let i = 0; i < 260; i++) { const u = i / 260; const p = this.curve.getPointAt(u); const d = p.distanceToSquared(pos); if (d < bd) { bd = d; bu = u; } }
    return bu;
  }
  update(dt, t, input) {
    const keyPitch = (input.keys.KeyS || input.keys.ArrowDown ? 1 : 0) - (input.keys.KeyW || input.keys.ArrowUp ? 1 : 0);
    const keyYaw = (input.keys.KeyA || input.keys.ArrowLeft ? 1 : 0) - (input.keys.KeyD || input.keys.ArrowRight ? 1 : 0);
    const shift = !!(input.keys.ShiftLeft || input.keys.ShiftRight);
    this.shift = damp(this.shift, shift ? 1 : 0, 4.0, dt);
    this.prevPos.copy(this.pos);
    if (this.auto) {
      // ---- autopilot: majestic loop along the sky-current ----
      const T0 = this.curve.getTangentAt(this.u);
      const slope = T0.y;
      const alt = this.pos.y;
      const surge = shift ? 0.55 : 0;
      const targetSpeed = 40.5 + clamp(-slope * 22, -8, 12) + this.shift * 26 + (Math.sin(t * 0.11) * 2.2);
      this.speed = damp(this.speed, targetSpeed, 1.3, dt);
      this.u = (this.u + (this.speed * dt) / this.len) % 1;
      const P = this.curve.getPointAt(this.u), T = this.curve.getTangentAt(this.u);
      // upcoming curvature for banking
      const Th = this.curve.getTangentAt((this.u + 0.018) % 1), Tp = this.curve.getTangentAt((this.u - 0.018 + 1) % 1);
      const crossY = Tp.z * Th.x - Tp.x * Th.z; // >0: turning right
      const turnRight = clamp(crossY * 9.5, -1, 1);
      const vertCurve = (Th.y - Tp.y) * 3.0;
      const wob = Math.sin(t * 0.33) * 0.035;
      const bank = clamp(turnRight * 0.72 + Math.sin(t * 0.21) * 0.07, -0.72, 0.72);
      const targetQ = this._quatFromTangent(T, -bank);
      if (this.autoBlend < 1) {
        this.autoBlend = Math.min(1, this.autoBlend + dt / 1.6);
        const k = 1 - Math.exp(-(2.2 + this.autoBlend * 5.0) * dt);
        this.pos.lerp(P, this.autoBlend >= 1 ? 1 : k);
        this.quat.slerp(targetQ, k);
      } else { this.pos.lerp(P, 1 - Math.exp(-8 * dt)); this.quat.slerp(targetQ, 1 - Math.exp(-4.6 * dt)); }
      // gait: alternating wing beats and gliding
      const wantFlap = Math.abs(bank) > 0.32 || slope > 0.02 || (this.gliding === false);
      this.gaitT += dt;
      const dur = this.gliding ? 2.35 : 3.1;
      if (this.gaitT > dur) { this.gaitT = 0; this.gliding = !this.gliding; }
      let flapping = this.gliding ? 0.05 : 1.0;
      let dive = clamp(-slope * 2.2, 0, 0.55) + this.shift * 0.45;
      if (this.shift > 0.25) flapping = Math.min(flapping, 0.2);
      if (this.gliding && slope > 0.04) flapping = 1.0;
      this.ctrlFlap = damp(this.ctrlFlap ?? 1, flapping, 2.4, dt);
      this.diveS = damp(this.diveS, dive, 2.0, dt);
      this.bankS = damp(this.bankS, bank, 3.0, dt);
      this.turnRate = damp(this.turnRate, clamp(-turnRight * 0.75 + Math.sin(t * 0.21) * 0.1, -0.85, 0.85), 2.0, dt);
      this.pitchRateS = damp(this.pitchRateS, clamp(-slope * 1.6 + vertCurve * 0.6, -0.6, 0.6), 2.0, dt);
      this.boost = this.shift;
      this._yawRateForCtrl = clamp(turnRight * 0.7, -0.8, 0.8);
    } else {
      // ---- manual arcade flight ----
      const wantPitch = clamp(keyPitch - (shift && keyPitch >= 0 ? 0.62 : 0), -1.1, 1.1);
      const wantYaw = clamp(keyYaw, -1, 1);
      this.yawRate = damp(this.yawRate, wantYaw * 0.95, 4.4, dt);
      this.pitchRate = damp(this.pitchRate, wantPitch * 0.78, 4.4, dt);
      this.rollSmooth = damp(this.rollSmooth, clamp(this.yawRate * 1.05, -0.9, 0.9), 3.2, dt);
      this.yaw += this.yawRate * dt;
      this.pitch = clamp(this.pitch + this.pitchRate * dt, -1.05, 0.95);
      // soft altitude bounds & world boundary steering
      const rC = Math.hypot(this.pos.x + 250, this.pos.z - 220);
      let pitchAssist = 0;
      if (this.pos.y < 125) pitchAssist += (125 - this.pos.y) * 0.006;
      if (this.pos.y > 720) pitchAssist -= (this.pos.y - 720) * 0.005;
      if (rC > 1450) pitchAssist += 0.12;
      this.pitch = clamp(this.pitch + pitchAssist * dt, -1.05, 0.95);
      // heading back toward the loop center when far out
      let yawAssist = 0;
      if (rC > 1500) {
        const toC = Math.atan2(-(this.pos.x + 250), -(this.pos.z - 220));
        let dy = ((toC - (this.yaw + Math.PI)) % TAU + TAU) % TAU; if (dy > Math.PI) dy -= TAU;
        yawAssist = clamp(dy, -1, 1) * 0.22;
        this.yaw += yawAssist * dt;
      }
      this.roll = this.rollSmooth;
      _e.set(this.pitch, this.yaw, this.roll, 'YXZ');
      this.quat.setFromEuler(_e);
      // speed & forward motion
      const targetSpeed = 37 + (shift ? 34 : 0) + (this.pitch < -0.15 ? new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat).y * 12 : 0);
      this.speed = damp(this.speed, targetSpeed, 1.8, dt);
      _f.set(0, 0, -1).applyQuaternion(this.quat);
      this.pos.addScaledVector(_f, this.speed * dt);
      // keep within a generous sky volume
      const rr = Math.hypot(this.pos.x + 250, this.pos.z - 220);
      if (rr > 1750) { const k = 1750 / rr; this.pos.x = -250 + (this.pos.x + 250) * k; this.pos.z = 220 + (this.pos.z - 220) * k; }
      this.pos.y = clamp(this.pos.y, 75, 820);
      this.turnRate = damp(this.turnRate, this.yawRate, 3.0, dt);
      this.pitchRateS = damp(this.pitchRateS, this.pitchRate, 3.0, dt);
      this.bankS = damp(this.bankS, clamp(this.yawRate * 1.05, -0.8, 0.8), 3.0, dt);
      this.diveS = damp(this.diveS, clamp((shift ? 0.72 : 0) + Math.max(0, -keyPitch) * 0.45 + Math.max(0, -this.pitchRate) * 0.35, 0, 0.9), 2.4, dt);
      this.ctrlFlap = damp(this.ctrlFlap ?? 0.8, (keyPitch > 0 || shift) ? 1.0 : 0.72, 2.5, dt);
      this.boost = this.shift;
      this.autoBlend = 1;
    }
    this.vel.copy(this.pos).sub(this.prevPos).divideScalar(Math.max(dt, 1e-4));
  }
  get forward() { return _f2.set(0, 0, -1).applyQuaternion(this.quat); }
}
const _z = V(), _x = V(), _y = V(), _m = new THREE.Matrix4(), _qb = new THREE.Quaternion(), _e = new THREE.Euler(), _f = V(), _f2 = V(), LOCAL_Z = V(0, 0, 1);

/* ================================================================== */
/*  Camera rig                                                         */
/* ================================================================== */
const CINE_SHOTS = [
  { name: 'Aerie', pos: [43, 12.5, -60], target: [-1, 2.4, -7.5], fov: 41, dur: 10.0, drift: [0.8, 0.45, 0.9], driftT: 0.22, roll: 0.34 },
  { name: 'Vista', pos: [-30, 20, 94], target: [8, 3.8, -24], fov: 40, dur: 9.0, drift: [1.0, 0.6, 1.2], driftT: 0.19, roll: 0.26 },
  { name: 'Wing', pos: [-58, 13, 30], target: [0, 2.6, -8], fov: 39, dur: 8.5, drift: [1.3, 0.45, 1.2], driftT: 0.2, roll: 0.36 },
  { name: 'Skyward', pos: [27, 39, -47], target: [-1, 1.2, -4], fov: 42, dur: 9.0, drift: [1.0, 0.6, 1.2], driftT: 0.16, roll: 0.2 },
  { name: 'Portrait', pos: [27, 8.5, -47], target: [-1, 2.6, -9], fov: 36, dur: 8.5, drift: [0.9, 0.5, 0.8], driftT: 0.24, roll: 0.16 },
];
class CameraRig {
  constructor(camera) {
    this.camera = camera; this.mode = 'cinematic';
    this.orbit = { yaw: 0.95, pitch: 0.13, radius: 74, yawVel: 0, pitchVel: 0, idle: 0 };
    this.chase = { yaw: 0.0, pitch: 0.16, dist: 48, yawVel: 0, pitchVel: 0 };
    this.rider = { yaw: 0, pitch: 0.02, yawVel: 0, pitchVel: 0 };
    this.free = { pos: V(), yaw: 0, pitch: 0, yawVel: 0, pitchVel: 0, init: false };
    this.cine = { shot: 0, t: 0, pos: V(), target: V(), fov: 42, up: V(0, 1, 0), init: false };
    this.curPos = V(); this.curTarget = V(); this.curFov = 42; this.curUp = V(0, 1, 0); this.init = false;
    this.freeze = null; this.dragging = false; this.snapNext = false;
    this._lastDragTime = 0; this.dofMul = 1.0;
    this._pos = V(); this._tgt = V(); this._up = V(); this._tmp = V(); this._tmp2 = V();
    this.setMode('cinematic', null, true);
  }
  setMode(mode, flight, snap = false) {
    this.mode = mode;
    if (!this.init) return;
    if (mode === 'free') {
      const cam = this.camera;
      this.free.pos.copy(cam.position);
      const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
      this.free.yaw = e.y; this.free.pitch = e.x; this.free.yawVel = 0; this.free.pitchVel = 0; this.free.init = true;
    }
    if (mode === 'cinematic') {
      this.cine.init = false; this.cine.t = 0; // restart director with the hero shot
    }
    if (snap || mode === 'orbit' || mode === 'chase') { /* smooth blend from current camera */ }
  }
  drag(dx, dy) {
    if (this.freeze) return;
    const now = performance.now() / 1000; const dt = Math.max(0.012, Math.min(0.08, now - this._lastDragTime)); this._lastDragTime = now;
    const s = this._state();
    if (!s) return;
    const ky = 0.0040, kp = 0.0032;
    s.yaw -= dx * ky; s.pitch += dy * kp;
    s.yawVel = -dx * ky / dt; s.pitchVel = dy * kp / dt;
    this._clampState(s);
    if (this.mode === 'orbit') s.idle = 0;
  }
  wheel(delta) {
    if (this.freeze) return;
    if (this.mode === 'orbit') { this.orbit.radius = clamp(this.orbit.radius * Math.exp(delta * 0.00075), 28, 150); }
    else if (this.mode === 'chase') { this.chase.dist = clamp(this.chase.dist * Math.exp(delta * 0.00075), 20, 90); }
  }
  _state() { return { orbit: this.orbit, chase: this.chase, rider: this.rider, free: this.free, cinematic: null }[this.mode]; }
  _clampState(s) {
    if (s === this.orbit) { s.pitch = clamp(s.pitch, -0.32, 1.25); }
    else if (s === this.chase) { s.pitch = clamp(s.pitch, -0.35, 0.9); s.yaw = clamp(s.yaw, -2.6, 2.6); }
    else if (s === this.rider) { s.pitch = clamp(s.pitch, -0.6, 0.55); s.yaw = clamp(s.yaw, -1.5, 1.5); }
    else if (s === this.free) { s.pitch = clamp(s.pitch, -1.35, 1.35); }
  }
  update(dt, t, flight, input, dragon, fireAmt, worldClear) {
    const cam = this.camera;
    const pos = flight.pos, q = flight.quat, fwd = flight.forward;
    if (this.freeze) {
      cam.position.copy(this.freeze.pos); cam.up.set(0, 1, 0); cam.lookAt(this.freeze.target);
      cam.fov = this.freeze.fov || 42; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      U.uFocusDist.value = cam.position.distanceTo(pos);
      return;
    }
    // inertia decay for all camera states
    for (const s of [this.orbit, this.chase, this.rider, this.free]) {
      if (!this.dragging && (Math.abs(s.yawVel) > 1e-4 || Math.abs(s.pitchVel) > 1e-4)) {
        s.yaw += s.yawVel * dt; s.pitch += s.pitchVel * dt;
        const decay = Math.exp(-3.2 * dt); s.yawVel *= decay; s.pitchVel *= decay;
        this._clampState(s);
      }
    }
    let dp = this._pos, dtg = this._tgt, dup = this._up, dfov = 48, lamPos = 7, lamTgt = 7, lamFov = 3, direct = false;
    const speedK = clamp((flight.speed - 38) / 36, 0, 1);
    if (this.mode === 'cinematic') {
      const c = this.cine;
      if (!c.init) {
        c.init = true; c.shot = 0; c.t = 0;
        c.pos.copy(cam.position); c.target.copy(this._tgt.copy(pos).addScaledVector(fwd, 10)); c.fov = 42; c.up.set(0, 1, 0);
      }
      c.t += dt;
      const sh = CINE_SHOTS[c.shot];
      if (c.t > sh.dur) { c.t = 0; c.shot = (c.shot + 1) % CINE_SHOTS.length; }
      const sh2 = CINE_SHOTS[c.shot];
      const st = c.t;
      const driftX = Math.sin(st * sh2.driftT + c.shot * 1.7) * sh2.drift[0];
      const driftY = Math.sin(st * sh2.driftT * 0.73 + 1.2 + c.shot) * sh2.drift[1];
      const driftZ = Math.cos(st * sh2.driftT * 0.81 + c.shot * 2.1) * sh2.drift[2];
      const localPos = _c1.set(sh2.pos[0] + driftX, sh2.pos[1] + driftY, sh2.pos[2] + driftZ);
      const localTgt = _c2.set(sh2.target[0] + driftX * 0.25, sh2.target[1], sh2.target[2]);
      dp = _c3.copy(localPos).applyQuaternion(q).add(pos);
      if (worldClear) worldClear(dp);
      dtg = _c4.copy(localTgt).applyQuaternion(q).add(pos);
      if (worldClear) worldClear(dtg);
      dup = _c5.set(0, 1, 0).lerp(_c6.set(0, 1, 0).applyQuaternion(q), sh2.roll).normalize();
      dfov = sh2.fov + speedK * 4;
      // smooth spring with slight pre-lead
      lamPos = 1.35; lamTgt = 1.8; lamFov = 1.4;
    } else if (this.mode === 'chase') {
      const s = this.chase;
      const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
      const lx = Math.sin(s.yaw) * cp * s.dist, ly = 4.6 + sp * s.dist + 3.0, lz = Math.cos(s.yaw) * cp * s.dist;
      dp = _c1.set(lx, ly, lz).applyQuaternion(q).add(pos);
      dtg = _c2.set(0, 2.2, -9).applyQuaternion(q).add(pos);
      dup = _c5.set(0, 1, 0).lerp(_c6.set(0, 1, 0).applyQuaternion(q), 0.3).normalize();
      dfov = 55 + speedK * 8 + fireAmt * 2;
      lamPos = 6.0; lamTgt = 8.0; lamFov = 3;
    } else if (this.mode === 'rider') {
      const s = this.rider;
      const bob = Math.sin(t * 6.7) * 0.045 + Math.sin(t * 3.1) * 0.07;
      dp = _c1.set(0.0, 5.55 + bob, -3.1).applyQuaternion(q).add(pos);
      // look direction in dragon local space (forward = -Z) with mouse yaw/pitch
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), cp2 = Math.cos(s.pitch - 0.17), sp2 = Math.sin(s.pitch - 0.17);
      const dirL = _c2.set(-sy * cp2, sp2, -cy * cp2).normalize();
      dtg = _c3.copy(dirL).multiplyScalar(60).applyQuaternion(q).add(dp);
      dup = _c5.set(0, 1, 0).applyQuaternion(q);
      dfov = 72 + speedK * 8 + fireAmt * 1.5;
      direct = true;
    } else if (this.mode === 'orbit') {
      const s = this.orbit;
      s.idle += dt;
      if (!this.dragging && s.idle > 2.8) s.yaw += 0.07 * dt;
      const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
      const focus = _c2.copy(pos).add(_c6.set(0, 1.8, 0).applyQuaternion(q));
      dp = _c1.copy(focus).add(_c3.set(Math.sin(s.yaw) * cp * s.radius, sp * s.radius + 1.5, Math.cos(s.yaw) * cp * s.radius));
      dtg = focus;
      dup = _c5.set(0, 1, 0);
      dfov = 38 + (s.radius - 28) * 0.12;
      lamPos = 8.5; lamTgt = 9; lamFov = 3;
    } else {
      // free camera
      const s = this.free;
      if (!s.init) { s.pos.copy(cam.position); s.init = true; }
      const e = _e.set(s.pitch, s.yaw, 0, 'YXZ');
      const f = _f.set(0, 0, -1).applyEuler(e), r = _f2.set(1, 0, 0).applyEuler(e);
      let mv = 0;
      const upMove = (input.keys.KeyE ? 1 : 0) - (input.keys.KeyQ ? 1 : 0);
      const spd = (input.keys.ShiftLeft || input.keys.ShiftRight) ? 150 : 55;
      if (input.keys.KeyW || input.keys.ArrowUp) { s.pos.addScaledVector(f, spd * dt); mv = 1; }
      if (input.keys.KeyS || input.keys.ArrowDown) { s.pos.addScaledVector(f, -spd * dt); mv = 1; }
      if (input.keys.KeyA || input.keys.ArrowLeft) { s.pos.addScaledVector(r, -spd * dt); mv = 1; }
      if (input.keys.KeyD || input.keys.ArrowRight) { s.pos.addScaledVector(r, spd * dt); mv = 1; }
      s.pos.y += upMove * spd * 0.8 * dt;
      s.pos.y = clamp(s.pos.y, 60, 1000);
      dp = s.pos; dtg = _c3.copy(s.pos).addScaledVector(f, 50); dup = _c5.set(0, 1, 0); dfov = 58 + speedK * 4;
      direct = true;
    }
    if (direct) {
      this.curPos.copy(dp); this.curTarget.copy(dtg); this.curUp.copy(dup); this.curFov = dfov;
    } else {
      if (!this.init || this.snapNext) { this.curPos.copy(dp); this.curTarget.copy(dtg); this.curUp.copy(dup); this.curFov = dfov; this.snapNext = false; }
      this.curPos.lerp(dp, 1 - Math.exp(-lamPos * dt));
      this.curTarget.lerp(dtg, 1 - Math.exp(-lamTgt * dt));
      this.curUp.lerp(dup, 1 - Math.exp(-4 * dt)).normalize();
      this.curFov = damp(this.curFov, dfov, lamFov, dt);
    }
    this.init = true;
    // gentle camera shake from wind / fire / wing buffeting
    const shakeAmt = (this.mode === 'rider' ? 0.045 : 0.022) * (0.4 + speedK * 1.2) + fireAmt * 0.028;
    const sx = Math.sin(t * 31.0) * 0.6 + Math.sin(t * 17.3 + 1.0) * 0.4, sy = Math.sin(t * 27.7 + 0.7) * 0.6 + Math.cos(t * 13.1) * 0.4;
    cam.position.copy(this.curPos);
    if (shakeAmt > 0.0001) cam.position.add(_c1.set(sx * shakeAmt, sy * shakeAmt, 0));
    cam.up.copy(this.curUp);
    cam.lookAt(this.curTarget);
    if (shakeAmt > 0.0001) cam.rotateZ((Math.sin(t * 23.0) * 0.6 + Math.sin(t * 41.0) * 0.25) * shakeAmt * 0.035);
    cam.fov = this.curFov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    // focus & depth of field
    const focusPoint = _c2.copy(pos).add(_c3.set(0, 2.0, -4).applyQuaternion(q));
    const fd = cam.position.distanceTo(focusPoint);
    U.uFocusDist.value = damp(U.uFocusDist.value, clamp(fd, 14, 260), 4, dt);
    const dofMul = this.mode === 'cinematic' ? 1.0 : this.mode === 'orbit' ? 1.05 : this.mode === 'chase' ? 0.42 : this.mode === 'rider' ? 0.3 : 0.7;
    this.dofMul = dofMul;
    // current fov for sky aspect etc
    U.uAspect.value = cam.aspect;
  }
}
const _c1 = V(), _c2 = V(), _c3 = V(), _c4 = V(), _c5 = V(), _c6 = V(), _c7 = V(), _b1 = V();
let cam_offset = null;

/* ================================================================== */
/*  Boot                                                               */
/* ================================================================== */
async function boot() {
  const canvas = $('gl');
  const loader = $('loader'), loadBar = $('loadBar'), loadStatus = $('loadStatus');
  const setLoad = (txt, frac) => { if (loadStatus) loadStatus.textContent = txt; if (loadBar) loadBar.style.transform = `scaleX(${frac})`; };
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true });
  } catch (e) {
    $('fatal').classList.add('show'); $('fatalMsg').textContent = 'WebGL2 is required to open this world. ' + e.message; loader.classList.add('done'); return;
  }
  if (!renderer.capabilities.isWebGL2) { $('fatal').classList.add('show'); $('fatalMsg').textContent = 'This browser does not provide WebGL2.'; loader.classList.add('done'); return; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false; renderer.setPixelRatio(1);
  renderer.info.autoReset = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.45, 17000);
  camera.layers.set(0); camera.layers.enable(4);
  const mood = new Mood(); mood.setMode('golden', true);

  setLoad('Charting the heavens', 0.08);
  const sky = new Sky(renderer); sky.bgMesh.layers.set(0); scene.add(sky.bgMesh);
  const post = new PostFX(renderer);
  setLoad('Raising the floating mountains', 0.22);
  const world = new World(scene);
  setLoad('Waking the last dragon', 0.58);
  const dragon = new Dragon({ lod: 0, palette: 'ember', scale: 1.0, seed: 1, name: 'hero' });
  scene.add(dragon.root);
  const companions = new Companions(scene);
  const flocks = new BirdFlocks(scene);
  const jellies = new JellySwarm(scene);
  setLoad('Kindling fire and storm', 0.8);
  const atmosphere = new AtmosphereParticles(scene, { motes: 2200, leaves: 80 });
  const rain = new RainSystem(scene, { count: 2600 });
  const lightning = new LightningSystem(scene);
  const fire = new FireSystem(scene);
  const shadows = new ShadowSystem(renderer); shadows._scene = scene;
  const curve = createFlightCurve();
  const flight = new Flight(curve);
  const rig = new CameraRig(camera);
  setLoad('Unfurling the sky', 0.94);

  /* ---------- resolution / adaptive quality ---------- */
  let renderScale = 1.0, maxPixels = 2.45e6, sceneW = 1280, sceneH = 720, outW = 1280, outH = 720;
  let dprCap = 1.5;
  function applySize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    outW = Math.max(320, Math.round(w * dpr)); outH = Math.max(180, Math.round(h * dpr));
    const effective = Math.min(renderScale, Math.sqrt(maxPixels / (outW * outH)));
    sceneW = Math.max(320, Math.round(outW * effective)); sceneH = Math.max(180, Math.round(outH * effective));
    renderer.setSize(outW, outH, false);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    U.uAspect.value = w / h;
    U.uSceneRes.value.set(sceneW, sceneH);
    sky.setSize(sceneW, sceneH);
    post.setSizes(sceneW, sceneH, outW, outH);
    world.lakeRefl.setSize(sceneW * 0.52, sceneH * 0.52);
    sky.rtRefl.setSize(Math.max(64, Math.round(sceneW * 0.36)), Math.max(36, Math.round(sceneH * 0.36)));
    shadows.size = 2048;
  }
  window.addEventListener('resize', applySize);
  applySize();

  /* ---------- helpers & state ---------- */
  const input = { keys: {}, dragging: false, pointerId: null, lastX: 0, lastY: 0, fireKey: false, fireBtn: false, autoFireT: 0, autoFireLeft: 0, manualToastShown: false };
  let cameraMode = 'cinematic';
  let uiHidden = false;
  let helpOpen = false;
  const state = { time: 0, frames: 0, fps: 60, dtAvg: 1 / 60, lastShot: 'Aerie' };

  function toast(text, sub = '', dur = 2600) {
    const el = $('toast'); if (!el) return;
    el.innerHTML = `${text}${sub ? `<span class="fine">${sub}</span>` : ''}`;
    el.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), dur);
  }
  function uiSync() {
    document.querySelectorAll('.sky-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.weather === mood.mode ? 'true' : 'false'));
    document.querySelectorAll('.cam-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.cam === cameraMode ? 'true' : 'false'));
    const ab = $('autoBtn'), al = $('autoLabel');
    if (ab) { ab.classList.toggle('on', flight.auto); ab.classList.toggle('manual', !flight.auto); }
    if (al) al.textContent = flight.auto ? 'Autopilot' : 'Manual flight';
    document.body.dataset.cursor = (cameraMode === 'free' || cameraMode === 'orbit' || cameraMode === 'chase' || cameraMode === 'rider') ? (input.dragging ? 'grabbing' : 'grab') : 'default';
  }
  function setWeather(name, instant = false) {
    if (!WEATHER_LABEL[name]) return;
    mood.setMode(name, instant);
    uiSync();
    const lines = { golden: ['Golden hour', 'The sky remembers warmth'], storm: ['Thunderstorm', 'The heavens fracture'], moonlit: ['Moonlit vigil', 'The world dreams in silver'] };
    if (!instant) toast(lines[name][0], lines[name][1]);
    if (name === 'storm' && !instant) lightning.timer = 1.6;
  }
  function setCamera(mode, quiet = false) {
    if (!['cinematic', 'chase', 'rider', 'orbit', 'free'].includes(mode)) return;
    cameraMode = mode;
    if (mode === 'cinematic' || mode === 'free') { if (!flight.auto) flight.setAuto(); }
    rig.setMode(mode, flight);
    uiSync();
    if (mode === 'orbit' && flight) {
      // choose a nice initial orbit yaw if the user hasn't adjusted one yet
      if (!rig.orbit.touched) { const f = flight.forward; rig.orbit.yaw = Math.atan2(f.x, f.z) + 0.85; rig.orbit.pitch = 0.16; rig.orbit.radius = 72; rig.orbit.touched = true; }
    }
    if (!quiet) {
      const sub = { cinematic: 'Autonomous cinematic flight', chase: 'Chase camera · drag to look', rider: "Rider's view · drag to look around", orbit: 'Orbit · drag to rotate, scroll to zoom', free: 'Free camera · WASD move, Q/E up/down' }[mode];
      toast({ cinematic: 'Cinematic flight', chase: 'Chase camera', rider: "Rider's view", orbit: 'Orbit', free: 'Free camera' }[mode], sub, 2100);
    }
  }
  function setAuto(on, quiet = false) {
    if (on) { flight.setAuto(); if (!quiet) toast('Autopilot', 'Returning to the sky-current'); }
    else { flight.setManual(); if (cameraMode === 'cinematic' || cameraMode === 'free') { cameraMode = 'chase'; rig.setMode('chase', flight); } if (!quiet) toast('Manual flight', 'W / S pitch · A / D bank · Shift surge'); }
    uiSync();
  }
  function toggleUI(force) {
    uiHidden = force !== undefined ? force : !uiHidden;
    document.body.classList.toggle('ui-hidden', uiHidden);
    const hint = $('hintRestore');
    if (hint) {
      clearTimeout(toggleUI._t);
      if (uiHidden) { hint.classList.add('show'); toggleUI._t = setTimeout(() => hint.classList.remove('show'), 3200); }
      else hint.classList.remove('show');
    }
  }
  function toggleHelp(force) {
    helpOpen = force !== undefined ? force : !helpOpen;
    $('help').classList.toggle('open', helpOpen);
  }
  function cycleWeather(dir = 1) { const i = WEATHER_ORDER.indexOf(mood.mode); setWeather(WEATHER_ORDER[(i + dir + 3) % 3]); }
  function cycleCamera() { const order = ['cinematic', 'chase', 'rider', 'orbit', 'free']; setCamera(order[(order.indexOf(cameraMode) + 1) % 5]); }

  /* ---------- UI events ---------- */
  document.querySelectorAll('.sky-switch button').forEach(b => b.addEventListener('click', () => setWeather(b.dataset.weather)));
  document.querySelectorAll('.cam-btn').forEach(b => b.addEventListener('click', () => setCamera(b.dataset.cam)));
  $('autoBtn')?.addEventListener('click', () => setAuto(!flight.auto));
  $('hideBtn')?.addEventListener('click', () => toggleUI(true));
  $('helpBtn')?.addEventListener('click', () => toggleHelp(true));
  $('helpClose')?.addEventListener('click', () => toggleHelp(false));
  $('help')?.addEventListener('click', (e) => { if (e.target === $('help')) toggleHelp(false); });
  const fireBtn = $('fireBtn');
  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.fireBtn = true; fireBtn.classList.add('active'); });
    const rel = () => { input.fireBtn = false; fireBtn.classList.remove('active'); };
    fireBtn.addEventListener('pointerup', rel); fireBtn.addEventListener('pointerleave', rel); fireBtn.addEventListener('pointercancel', rel);
  }
  // pointer drag camera
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    input.dragging = true; input.pointerId = e.pointerId; input.lastX = e.clientX; input.lastY = e.clientY; rig.dragging = true; rig._lastDragTime = performance.now() / 1000;
    uiSync();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!input.dragging || e.pointerId !== input.pointerId) return;
    const dx = e.clientX - input.lastX, dy = e.clientY - input.lastY; input.lastX = e.clientX; input.lastY = e.clientY;
    if (cameraMode === 'cinematic') return;
    rig.drag(dx, dy);
  });
  const endDrag = (e) => { if (!input.dragging) return; input.dragging = false; rig.dragging = false; uiSync(); };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag); canvas.addEventListener('pointerleave', endDrag);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); rig.wheel(e.deltaY); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // keyboard
  const manualKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    input.keys[e.code] = true;
    if (manualKeys.includes(e.code)) {
      if (cameraMode === 'free') return;
      if (flight.auto) { flight.setManual(); if (cameraMode === 'cinematic') { cameraMode = 'chase'; rig.setMode('chase', flight); } if (!input.manualToastShown) { toast('Manual flight', 'W / S pitch · A / D bank · Shift surge & dive'); input.manualToastShown = true; } uiSync(); }
    }
    if (e.code === 'Space') input.fireKey = true;
    if (e.code === 'KeyC') cycleCamera();
    else if (e.code === 'KeyT') cycleWeather();
    else if (e.code === 'Digit1') setWeather('golden');
    else if (e.code === 'Digit2') setWeather('storm');
    else if (e.code === 'Digit3') setWeather('moonlit');
    else if (e.code === 'KeyP') setAuto(!flight.auto);
    else if (e.code === 'KeyH') { if (helpOpen) toggleHelp(false); else toggleUI(); }
    else if (e.code === 'KeyR') { flight.setAuto(); cameraMode = cameraMode === 'free' ? cameraMode : 'cinematic'; if (cameraMode !== 'free') rig.setMode(cameraMode, flight); toast('Returning to the sky-current', 'Autopilot restored'); uiSync(); }
    else if (e.code === 'Escape') { toggleHelp(false); }
    else if (e.key === '?' || e.code === 'Slash') { if (e.key === '?') toggleHelp(); }
  });
  window.addEventListener('keyup', (e) => {
    input.keys[e.code] = false;
    if (e.code === 'Space') input.fireKey = false;
  });
  window.addEventListener('blur', () => { input.keys = {}; input.fireKey = false; input.fireBtn = false; input.dragging = false; rig.dragging = false; uiSync(); });

  /* ---------- frame loop ---------- */
  const clock = new THREE.Clock();
  const mouthPos = V(), mouthDir = V(), camFwd = V();
  const _focus = V(), _fc = V(), prevCamFwd = V(-0.63, -0.14, 0.76);
  let prevFire = 0, gustSmooth = 0, fireVis = 0, readyFrames = 0, timeTotal = 0, lastHud = 0, adaptT = 0, adaptFrames = 0, compileWarm = 0;
  let debugAutoFire = 0;
  const stats = { frames: 0, ms: 16, fps: 60 };

  function handleAutoFire(dt) {
    input.autoFireLeft = Math.max(0, input.autoFireLeft - dt);
    // schedule showcase breaths while on autopilot
    if (flight.auto && input.autoFireLeft <= 0 && timeTotal > 9.0) {
      input.autoFireT -= dt;
      if (input.autoFireT <= 0) { input.autoFireLeft = 2.7; input.autoFireT = 13.5 + Math.random() * 6.5; }
    } else if (!flight.auto) { input.autoFireT = 5.5; input.autoFireLeft = Math.min(input.autoFireLeft, 0.25); }
  }

  function update(dt) {
    timeTotal += dt; U.uTime.value = timeTotal; state.time = timeTotal;
    compileWarm += dt;
    mood.update(dt);
    flight.update(dt, timeTotal, input);
    handleAutoFire(dt);
    const firing = !!(input.fireKey || input.fireBtn || input.autoFireLeft > 0 || debugAutoFire > 0);
    if (debugAutoFire > 0) debugAutoFire = Math.max(0, debugAutoFire - dt);
    // fire breath charge & dragon control
    const chargeTarget = firing ? 1 : 0;
    dragon.resetFireLook = 0;
    const ctrl = {
      flapping: flight.ctrlFlap ?? 1, dive: flight.diveS, bank: flight.bankS, speedNorm: clamp(flight.speed / 40, 0.5, 1.7),
      turnRate: flight.turnRate, pitchRate: flight.pitchRateS, fire: firing, flapBoost: flight.boost || 0,
      lookYaw: clamp(Math.sin(timeTotal * 0.23) * 0.10 + (flight.auto ? flight.turnRate * 0.16 : flight.yawRate * 0.2), -0.35, 0.35) + (firing ? Math.sin(timeTotal * 1.4) * 0.04 : 0),
      lookPitch: Math.sin(timeTotal * 0.31 + 1.2) * 0.045 - flight.diveS * 0.06 + (firing ? 0.05 : 0),
    };
    dragon.root.position.copy(flight.pos); dragon.root.quaternion.copy(flight.quat); dragon.root.updateMatrix();
    dragon.update(dt, ctrl);
    dragon.root.updateMatrixWorld(true);
    dragon.getMouthWorld(mouthPos, mouthDir);
    // wing gust for vegetation
    const ws = dragon.wingStats || { downstroke: 0.3, flap: 0.2 };
    const gTarget = clamp(ws.downstroke * (0.8 + Math.abs(ws.flap) * 1.4) + (flight.boost || 0) * 0.3 + 0.15, 0, 1.8);
    gustSmooth = damp(gustSmooth, gTarget, 4.0, dt);
    U.uWingGust.value = gustSmooth; U.uDragonPos.value.copy(flight.pos);
    U.uWindStrength.value = mood.cur.wind + gustSmooth * 0.12;

    // fire system update
    fire.update(dt, { firing, mouthPos, mouthDir, dragonVel: flight.vel, charge: dragon.fireCharge });
    fireVis = damp(fireVis, firing ? 1 : 0, 5, dt);
    if (!firing && U.uFireIntensity.value < 0.25) U.uFireIntensity.value = Math.max(0, 0.25 * dragon.fireCharge);
    // creatures & world
    const heroShotNow = cameraMode === 'cinematic' && rig.cine.shot === 0;
    companions.update(dt, timeTotal, flight.pos, flight.quat, flight.vel, camera.position, heroShotNow ? null : prevCamFwd);
    flocks.update(dt, timeTotal, flight.pos);
    jellies.update(dt, timeTotal);
    world.update(dt);
    // camera
    rig.update(dt, timeTotal, flight, input, dragon, fireVis, (p) => world.adjustCamera(p));
    camera.getWorldDirection(camFwd);
    prevCamFwd.copy(camFwd);
    U.uCamPos.value.copy(camera.position);
    // DOF adjustment per mode
    U.uDOFStrength.value = mood.cur.dof * (rig.dofMul ?? 1.0);
    // lightning
    const stormActive = mood.mode === 'storm' && mood.cur.storm > 0.45;
    lightning.update(dt, { stormActive, camera, forward: camFwd, allowAuto: true, forceTrigger: false });
    // particles projection/uniforms
    atmosphere.setProjection(sceneH, camera);
    rain.update(mood.rain, sceneH, camera);
    world.setProjection(sceneH, camera);
    // shadow focus ahead of camera slightly toward dragon
    _focus.copy(flight.pos);
    shadows.update(_focus, flight.forward, U.uSunDir.value);
    // lake reflection: only render when lake potentially visible
    const lx = HERO.cx + HERO.lakeLocal.x, lz = HERO.cz + HERO.lakeLocal.z;
    _fc.set(lx, WATER_Y, lz); const distLake = _fc.distanceTo(camera.position);
    _fc.project(camera);
    const lakeVisible = camera.position.y > WATER_Y + 1.5 && _fc.z < 1.0 && Math.abs(_fc.x) < 1.35 && Math.abs(_fc.y) < 1.35 && distLake < 1500;
    let reflCam = null;
    if (lakeVisible) { reflCam = world.lakeRefl.update(camera); world.waterMat.uniforms.uReflOn.value = 1.0; }
    else world.waterMat.uniforms.uReflOn.value = 0.0;

    // ---------- render ----------
    // reflection pass
    if (reflCam) {
      for (const o of world.reflectionHidden) o.visible = false;
      sky.render(renderer, reflCam, true, 0.76);
      renderer.setRenderTarget(world.lakeRefl.rt);
      renderer.autoClear = false; renderer.clear(true, true, false);
      renderer.render(scene, reflCam);
      for (const o of world.reflectionHidden) o.visible = true;
    }
    // main sky
    sky.render(renderer, camera, false, 1.0);
    // main scene into HDR target
    post.beginScene();
    renderer.setRenderTarget(post.sceneRT);
    renderer.autoClear = false; renderer.clear(true, true, false);
    renderer.render(scene, camera);
    // post pipeline
    post.render({ camera, bloomThreshold: 0.94 });
    // HUD occasionally
    if (timeTotal - lastHud > 0.11) {
      lastHud = timeTotal;
      const alt = Math.round(flight.pos.y), spd = Math.round(flight.speed);
      const ra = $('rAlt'), rs = $('rSpd'), rsub = $('rSub');
      if (ra) ra.innerHTML = `${String(alt).padStart(4, '0')}<small>m</small>`;
      if (rs) rs.innerHTML = `${spd}<small>u/s</small>`;
      if (rsub) rsub.innerHTML = `${WEATHER_LABEL[mood.mode]} &nbsp;·&nbsp; ${{ cinematic: 'Cinematic', chase: 'Chase', rider: 'Rider', orbit: 'Orbit', free: 'Free' }[cameraMode]}`;
    }
  }

  let lastT = performance.now();
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    let dt = Math.min((now - lastT) / 1000, 0.05); lastT = now;
    if (dt <= 0) dt = 1 / 60;
    // pause simulation when the tab is hidden (rAF normally stops anyway)
    update(dt);
    state.frames++; stats.frames++;
    stats.ms = lerp(stats.ms, dt * 1000, 0.08); stats.fps = 1000 / stats.ms;
    // ready / loader hide
    if (state.frames > 2) {
      if (loader && !loader.classList.contains('done')) loader.classList.add('done');
      readyFrames++;
    }
    // adaptive resolution (skip early warm-up)
    adaptT += dt; adaptFrames++;
    if (compileWarm > 2.5 && adaptT > 1.4) {
      const avg = adaptT / adaptFrames;
      adaptT = 0; adaptFrames = 0;
      if (avg > 0.0245 && renderScale > 0.58) { renderScale = Math.max(0.58, renderScale - 0.08); applySize(); }
      else if (avg < 0.0172 && renderScale < 1.0) { renderScale = Math.min(1.0, renderScale + 0.04); applySize(); }
    }
    if (readyFrames === 3) exposeAPI();
  }

  setLoad('The Sundered Sky awaits', 1.0);
  applySize();
  uiSync();
  // Render the first complete frame synchronously before yielding to the event loop, so the very
  // first paint of the page is the finished world. Boot never yields early (e.g. waiting on rAF
  // timers), which also lets frozen-rAF smoke harnesses read a real frame instead of a blank canvas.
  lastT = performance.now();
  update(1 / 60);
  state.frames++; stats.frames++;
  requestAnimationFrame(frame);

  /* ---------- debug / test API ---------- */
  function exposeAPI() {
    window.__dragon = {
      ready: true,
      getState() {
        return {
          weather: mood.mode, camera: cameraMode, auto: flight.auto, pos: flight.pos.toArray(), quat: flight.quat.toArray(),
          speed: flight.speed, yaw: flight.yaw, pitch: flight.pitch, yawRate: flight.yawRate, fireCharge: dragon.fireCharge,
          firing: dragon.fireCharge > 0.1, uiHidden, cameraPos: camera.position.toArray(), camFov: camera.fov,
          orbit: { ...rig.orbit }, chase: { ...rig.chase }, renderScale, sceneW, sceneH, outW, outH, fps: stats.fps, ms: stats.ms,
          counts: { bodyScales: dragon.scaleCount, headScales: dragon.headScaleCount, jawScales: dragon.jawScaleCount, belly: dragon.bellyCount, spines: dragon.spineCount, trees: world.stats.trees, islands: world.islands.length, waterfalls: world.waterfalls.length },
          shot: rig.mode === 'cinematic' ? CINE_SHOTS[rig.cine.shot].name : null,
          lightningFlash: lightning.flash, exposure: mood.cur.exposure,
        };
      },
      setWeather: (m, instant = false) => setWeather(m, instant),
      setCamera: (m) => setCamera(m, true),
      setAuto: (b) => setAuto(b, true),
      fire: (seconds = 2.0) => { debugAutoFire = seconds; },
      triggerLightning: () => { const f = new THREE.Vector3(); camera.getWorldDirection(f); lightning.trigger(camera, f, 1.0); },
      setCameraOverride: (pos, target, fov = 45) => { rig.freeze = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), fov }; },
      clearCameraOverride: () => { rig.freeze = null; },
      setRenderScale: (s) => { renderScale = clamp(s, 0.4, 1.3); maxPixels = 1e9; applySize(); },
      jumpTo: (u) => { flight.u = ((u % 1) + 1) % 1; flight.pos.copy(curve.getPointAt(flight.u)); flight.quat.copy(flight._quatFromTangent(curve.getTangentAt(flight.u), 0)); flight.autoBlend = 1; },
      hideLoader: () => { if (loader) loader.style.display = 'none'; },
      screenPosition(local) { // project a point relative to dragon local to screen (for tests)
        const p = new THREE.Vector3(...local).applyQuaternion(flight.quat).add(flight.pos); p.project(camera);
        return [(p.x * 0.5 + 0.5) * window.innerWidth, (-p.y * 0.5 + 0.5) * window.innerHeight];
      },
      _internal: { scene, camera, renderer, post, sky, mood, world, dragon, flight, rig, fire, lightning, shadows, companions, flocks, jellies, atmosphere, rain, input, CINE_SHOTS, U, THREE, cameraModeGet: () => cameraMode },
    };
  }
}

boot().catch((err) => {
  console.error(err);
  const f = $('fatal'); if (f) { f.classList.add('show'); $('fatalMsg').textContent = String(err && err.stack || err); }
  const l = $('loader'); if (l) l.classList.add('done');
});
