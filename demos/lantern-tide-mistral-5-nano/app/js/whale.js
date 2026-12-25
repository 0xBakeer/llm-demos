// whale.js — procedural lantern whale: body sampling, swim motion, interaction
// dynamics (parting / healing), exhale and tap particles, and lantern shaders.
import {
  mulberry32, clamp, lerp, smoothstep, TAU,
  vadd, vsub, vscale, vdot, vcross, vlen, vnorm, vlerp,
  mat4FromBasis, transformPoint, rotAround, hslToRgb,
} from './util.js';

export const WHALE = {
  len: 16,
  halfL: 8,
  maxRadius: 1.9,
  // swim path (ellipse above the water)
  pathA: 22,
  pathB: 13,
  pathCZ: -11,
  pathH: 6.8,
  lapPeriod: 160, // seconds per lap
  theta0: Math.PI / 2 - 0.25,
  beatPeriod: 6.0,
  tailAmp: 1.6,
  waveK: TAU * 1.15,
  shoulderU: 0.22,
  finLen: 5.6,
};

// vertical semi-axis profile along the body, u = 0 (head) .. 1 (tail)
const PROFILE = [
  [0.00, 0.30], [0.05, 1.05], [0.12, 1.55], [0.22, 1.85], [0.35, 1.90],
  [0.50, 1.70], [0.65, 1.30], [0.78, 0.85], [0.88, 0.50], [0.95, 0.28], [1.00, 0.16],
];

export function profileR(u) {
  u = clamp(u, 0, 1);
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const u0 = PROFILE[i][0], r0 = PROFILE[i][1];
    const u1 = PROFILE[i + 1][0], r1 = PROFILE[i + 1][1];
    if (u >= u0 && u <= u1) {
      const t = (u - u0) / (u1 - u0);
      return lerp(r0, r1, t * t * (3 - 2 * t));
    }
  }
  return PROFILE[PROFILE.length - 1][1];
}

export function spineY(u) {
  return -0.5 * u * u; // slight tail droop
}

export function bodyX(u) {
  return WHALE.halfL - u * WHALE.len; // head at +halfL
}

function angDiff(a, b) {
  let d = Math.abs(a - b) % TAU;
  if (d > Math.PI) d = TAU - d;
  return d;
}

function finWidth(s) {
  return 0.62 * Math.pow(Math.sin(Math.PI * (0.10 + 0.90 * s)), 0.6) * (1 - 0.22 * s);
}

export class WhaleField {
  constructor(maxCount, seed = 20261225) {
    this.max = maxCount;
    this.rand = mulberry32(seed);
    this.rest = new Float32Array(maxCount * 3);
    this.color = new Float32Array(maxCount * 3);
    this.params = new Float32Array(maxCount * 4); // phase, size, bright, part
    this.flags = new Float32Array(maxCount * 2); // eye mask, spark
    this.pend = new Float32Array(maxCount * 3);
    this.u = new Float32Array(maxCount); // body coordinate for heal wave
    this.count = 0;
    // dynamic state
    this.offset = new Float32Array(maxCount * 3);
    this.vel = new Float32Array(maxCount * 3);
    this.disturbed = new Float32Array(maxCount);
    this.anyOffset = false;
    this._generate();
    this._shuffle();
    // particles (exhale fountain + tap streams)
    this.pMax = 420;
    this.pActive = 0;
    this.pPos = new Float32Array(this.pMax * 3);
    this.pVel = new Float32Array(this.pMax * 3);
    this.pState = new Uint8Array(this.pMax); // 0 free, 1 rising, 2 homing
    this.pTimer = new Float32Array(this.pMax);
    this.pTU = new Float32Array(this.pMax);
    this.pTPhi = new Float32Array(this.pMax);
    this.pColor = new Float32Array(this.pMax * 3);
    this.pParams = new Float32Array(this.pMax * 4);
    // motion state
    this.whaleMatrix = mat4FromBasis([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]);
    this.whalePos = [0, 6, 0];
    this.whaleFwd = [1, 0, 0];
    this.gazeYaw = 0;
    this.gazeState = 'none';
    this.gazeTimer = 0;
    this.eyeGlow = 0;
    this.idleTime = 0;
    this.healActive = false;
    this.healU = 0;
    this.hand = { active: false, pos: [0, 0, 0], camFwd: [0, 0, -1] };
    this.nextExhale = 2.5;
    this.finFlap = 0.3;
    this.finSweep = 0;
    this.glowPos = new Float32Array(12 * 3);
    this.glowCol = new Float32Array(12 * 3);
  }

  _add(x, y, z, r, g, b, phase, size, bright, part, eye, spark, u) {
    if (this.count >= this.max) return;
    const i = this.count++;
    const i3 = i * 3, i4 = i * 4, i2 = i * 2;
    this.rest[i3] = x; this.rest[i3 + 1] = y; this.rest[i3 + 2] = z;
    this.color[i3] = r; this.color[i3 + 1] = g; this.color[i3 + 2] = b;
    this.params[i4] = phase; this.params[i4 + 1] = size;
    this.params[i4 + 2] = bright; this.params[i4 + 3] = part;
    this.flags[i2] = eye; this.flags[i2 + 1] = spark;
    // random unit pendulum direction
    const pa = this.rand() * TAU, pb = this.rand() * 2 - 1;
    const ps = Math.sqrt(1 - pb * pb);
    this.pend[i3] = Math.cos(pa) * ps; this.pend[i3 + 1] = pb; this.pend[i3 + 2] = Math.sin(pa) * ps;
    this.u[i] = u;
  }

  _generate() {
    const R = this.rand;
    const N = this.max;
    const nBody = Math.floor(N * 0.70);
    const nFin = Math.floor(N * 0.07);
    const nFluke = Math.floor(N * 0.10);
    const nDorsal = Math.floor(N * 0.01);
    const nRidge = Math.floor(N * 0.05);
    const rMax = WHALE.maxRadius;

    // ---- body shell ----
    let placed = 0, guard = 0;
    while (placed < nBody && guard < nBody * 60) {
      guard++;
      const u = R();
      if (R() > profileR(u) / rMax) continue; // density follows girth
      const phi = R() * TAU;
      const rr = profileR(u);
      // blowhole: leave a dark hole on top of the head
      const duB = (u - 0.05) * WHALE.len;
      const dphiB = angDiff(phi, Math.PI / 2) * rr;
      if (Math.hypot(duB, dphiB) < 0.24) continue;
      const radial = 0.95 + 0.10 * R();
      const x = bodyX(u) + (R() - 0.5) * 0.12;
      const y = spineY(u) + Math.sin(phi) * rr * radial + (R() - 0.5) * 0.08;
      const z = Math.cos(phi) * rr * radial * 0.82 + (R() - 0.5) * 0.08;
      let hue = 0.06 + R() * 0.04;
      let sat = 0.85 + R() * 0.15;
      let lig = 0.50 + R() * 0.16;
      let bright = 0.4 + R() * 0.3;
      let eye = 0, spark = 0;
      const sinPhi = Math.sin(phi);
      if (sinPhi > 0.4) { // dorsal: deeper, dimmer amber
        hue -= 0.025; lig -= 0.05; bright *= 0.55;
      }
      if (sinPhi < -0.5 && u < 0.6) { // pale gold belly
        bright *= 1.15; lig += 0.08;
      }
      if (u > 0.03 && u < 0.5 && sinPhi < -0.35) { // ventral pleats
        const g = Math.sin(u * 60 + phi * 3.0);
        bright *= g > 0 ? 1.35 : 0.5;
        lig += 0.05;
      }
      for (const phiE of [0, Math.PI]) { // eyes
        const du = (u - 0.13) * WHALE.len;
        const d = Math.hypot(du, angDiff(phi, phiE) * profileR(0.13) * 0.9);
        if (d < 0.36) {
          eye = 1; bright = 0.05 + R() * 0.04;
          hue = 0.03; sat = 0.6; lig = 0.22;
        } else if (d < 0.56) { // bright ring around the eye
          bright *= 1.4; lig = Math.min(0.85, lig + 0.2); hue = 0.10;
        }
      }
      if (R() < 0.045) { // hot sparks
        spark = 1; bright *= 2.0; lig = Math.min(0.9, lig + 0.15);
      }
      const rgb = hslToRgb((hue + 1) % 1, sat, lig);
      this._add(x, y, z, rgb[0], rgb[1], rgb[2], R() * TAU, 0.7 + R() * 0.7,
        bright, 0, eye, spark, u);
      placed++;
    }

    // ---- dorsal ridge line (draws the back) ----
    for (let i = 0; i < nRidge; i++) {
      const u = 0.08 + R() * 0.8;
      const rr = profileR(u);
      const phi = Math.PI / 2 + (R() - 0.5) * 0.22;
      const x = bodyX(u);
      const y = spineY(u) + Math.sin(phi) * rr * 1.02;
      const z = Math.cos(phi) * rr * 0.82 * 1.02;
      const rgb = hslToRgb(0.09 + R() * 0.02, 0.85, 0.62 + R() * 0.12);
      this._add(x, y, z, rgb[0], rgb[1], rgb[2], R() * TAU, 0.9 + R() * 0.3,
        1.2 + R() * 0.5, 0, 0, 0, u);
    }

    // ---- pectoral fins ----
    for (const side of [1, -1]) {
      const part = side === 1 ? 1 : 2;
      const uS = WHALE.shoulderU;
      const S = [bodyX(uS), spineY(uS), side * profileR(uS) * 0.75];
      const dir = vnorm([-0.75, -0.45, side * 0.4]); // hangs down-back, slightly toward the viewer
      const up = [0, 1, 0];
      const nF = vnorm(vcross(dir, up));
      const bDir = vnorm(vcross(nF, dir));
      for (let i = 0; i < nFin; i++) {
        const s = R();
        const w = finWidth(s);
        const t = R() * 2 - 1;
        const c = vadd(S, vscale(dir, WHALE.finLen * s));
        c[1] -= 0.3 * s * s; // slight droop
        const p = vadd(c, vadd(vscale(bDir, t * w), vscale(nF, (R() - 0.5) * 0.14)));
        p[0] += (R() - 0.5) * 0.08; p[1] += (R() - 0.5) * 0.08; p[2] += (R() - 0.5) * 0.08;
        const rgb = hslToRgb(0.07 + R() * 0.02, 0.88, 0.52 + 0.22 * s);
        this._add(p[0], p[1], p[2], rgb[0], rgb[1], rgb[2], R() * TAU, 0.85 + R() * 0.35,
          0.6 + 0.5 * s, part, 0, 0, 0.22 + 0.15 * s);
      }
    }

    // ---- flukes ----
    const xT = -WHALE.halfL;
    for (const side of [1, -1]) {
      const root = [xT + 0.4, spineY(1.0), 0];
      const tip = [xT - 1.7, spineY(1.0) + 0.5, side * 3.2]; // slight dihedral so the fan reads
      for (let i = 0; i < Math.floor(nFluke / 2); i++) {
        const s = R();
        const w = 0.95 * Math.pow(Math.sin(Math.PI * (0.08 + 0.92 * s)), 0.5) * (1 - 0.25 * s);
        const t = R() * 2 - 1;
        const c = vlerp(root, tip, s);
        const x = c[0] + t * w * 0.9 + (R() - 0.5) * 0.1;
        const y = c[1] + (R() - 0.5) * 0.12;
        const z = c[2] + (R() - 0.5) * 0.1;
        const bright = 0.6 + 0.5 * smoothstep(0.55, 1.0, s) + 0.25 * Math.abs(t);
        const rgb = hslToRgb(0.08 + R() * 0.02, 0.88, 0.56 + 0.18 * s);
        this._add(x, y, z, rgb[0], rgb[1], rgb[2], R() * TAU, 0.85 + R() * 0.35,
          bright, 3, 0, 0, 0.92 + 0.08 * s);
      }
    }

    // ---- small dorsal fin ----
    const uD = 0.62;
    const baseX = bodyX(uD), baseY = spineY(uD) + profileR(uD) * 0.95;
    for (let i = 0; i < nDorsal; i++) {
      const s = R();
      const t = R() * 2 - 1;
      const x = baseX - 0.35 * s + t * 0.45 * (1 - s * 0.7);
      const y = baseY + 0.55 * s;
      const z = (R() - 0.5) * 0.12;
      const rgb = hslToRgb(0.07 + R() * 0.02, 0.85, 0.56);
      this._add(x, y, z, rgb[0], rgb[1], rgb[2], R() * TAU, 0.85 + R() * 0.3,
        0.7 + 0.35 * s, 4, 0, 0, uD);
    }
  }

  _shuffle() {
    const R = this.rand;
    for (let i = this.count - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      if (i === j) continue;
      const swap3 = (arr) => {
        for (let k = 0; k < 3; k++) {
          const t = arr[i * 3 + k]; arr[i * 3 + k] = arr[j * 3 + k]; arr[j * 3 + k] = t;
        }
      };
      swap3(this.rest); swap3(this.color); swap3(this.pend);
      for (let k = 0; k < 4; k++) {
        const t = this.params[i * 4 + k]; this.params[i * 4 + k] = this.params[j * 4 + k]; this.params[j * 4 + k] = t;
      }
      for (let k = 0; k < 2; k++) {
        const t = this.flags[i * 2 + k]; this.flags[i * 2 + k] = this.flags[j * 2 + k]; this.flags[j * 2 + k] = t;
      }
      const tu = this.u[i]; this.u[i] = this.u[j]; this.u[j] = tu;
    }
  }

  bodyPointWorld(u, phi, M) {
    const rr = profileR(u);
    const p = [bodyX(u), spineY(u) + Math.sin(phi) * rr, Math.cos(phi) * rr * 0.82];
    return transformPoint(M, p);
  }

  // ---- swim motion ----
  updateMotion(t, dt, camPos) {
    const W = WHALE;
    const omega = TAU / W.lapPeriod;
    const th = W.theta0 + omega * t;
    const P = [
      W.pathA * Math.cos(th),
      W.pathH + 0.8 * Math.sin(2 * omega * t + 0.7),
      W.pathCZ + W.pathB * Math.sin(th),
    ];
    const f = vnorm([-W.pathA * Math.sin(th), 0, W.pathB * Math.cos(th)]);
    const up0 = [0, 1, 0];
    const r0 = vnorm(vcross(f, up0));
    const u0 = vcross(r0, f);
    const pitch = 0.10 + 0.08 * Math.sin(2 * omega * t + 0.9);
    const roll = 0.10 * Math.sin(omega * t + 2.0);
    // pitch around r0 (nose up for positive pitch)
    const f1 = vadd(vscale(f, Math.cos(pitch)), vscale(u0, Math.sin(pitch)));
    const u1 = vsub(vscale(u0, Math.cos(pitch)), vscale(f, Math.sin(pitch)));
    // roll around f1
    const r1 = vsub(vscale(r0, Math.cos(roll)), vscale(u1, Math.sin(roll)));
    const u2 = vadd(vscale(u1, Math.cos(roll)), vscale(r0, Math.sin(roll)));
    // gaze: signed yaw from heading toward the camera, around the whale's up axis
    const toCam = vnorm(vsub(camPos, P));
    const crossY = f1[2] * toCam[0] - f1[0] * toCam[2];
    const dotY = f1[0] * toCam[0] + f1[2] * toCam[2];
    const ang = Math.atan2(crossY, dotY);
    const gazeTarget = clamp(ang, -0.55, 0.55);
    const gTarget = this.gazeState !== 'none' ? gazeTarget : 0;
    this.gazeYaw += (gTarget - this.gazeYaw) * Math.min(1, dt * 1.1);
    const f2 = rotAround(f1, u2, this.gazeYaw);
    const r2 = rotAround(r1, u2, this.gazeYaw);
    this.whaleMatrix = mat4FromBasis(f2, u2, r2, P);
    if (this.prevPos) {
      this.whaleVel = vscale(vsub(P, this.prevPos), 1 / Math.max(dt, 1e-3));
    } else {
      this.whaleVel = [0, 0, 0];
    }
    this.prevPos = P.slice();
    this.whalePos = P;
    this.whaleFwd = f2;
    // fin animation
    this.finFlap = 0.30 + 0.22 * Math.sin(t * 0.9);
    this.finSweep = 0.12 * Math.sin(t * 0.7 + 1.0);
    // gaze state machine (the small surprise: after a quiet minute the whale looks at you)
    this.idleTime += dt;
    if (this.gazeState === 'none' && this.idleTime > 45) {
      this.gazeState = 'turn'; this.gazeTimer = 0; this.spawnExhale();
    } else if (this.gazeState === 'turn') {
      this.gazeTimer += dt;
      if (this.gazeTimer > 3) { this.gazeState = 'hold'; this.gazeTimer = 0; }
    } else if (this.gazeState === 'hold') {
      this.gazeTimer += dt;
      if (this.gazeTimer > 5) { this.gazeState = 'return'; this.gazeTimer = 0; }
    } else if (this.gazeState === 'return') {
      this.gazeTimer += dt;
      if (this.gazeTimer > 3) { this.gazeState = 'none'; this.idleTime = 0; }
    }
    const glowTarget = this.gazeState === 'hold' ? 1 : 0;
    this.eyeGlow += (glowTarget - this.eyeGlow) * Math.min(1, dt * 1.4);
    // periodic exhale, once per two-beat cycle
    if (t >= this.nextExhale) {
      this.spawnExhale();
      this.nextExhale = t + 12;
    }
  }

  noteInteraction() {
    this.idleTime = 0;
    if (this.gazeState !== 'none') { this.gazeState = 'return'; this.gazeTimer = 0; }
  }

  startHeal() {
    this.healActive = true;
    this.healU = 0;
  }

  // ---- interaction dynamics ----
  updateDynamics(dt) {
    const hand = this.hand;
    const heal = this.healActive;
    if (!hand.active && !heal && !this.anyOffset) return;
    const M = this.whaleMatrix;
    const R = 3.2;
    const camF = hand.camFwd;
    const hp = hand.pos;
    let anyOff = false;
    for (let i = 0; i < this.count; i++) {
      const o3 = i * 3;
      let ox = this.offset[o3], oy = this.offset[o3 + 1], oz = this.offset[o3 + 2];
      const rx = this.rest[o3] + ox, ry = this.rest[o3 + 1] + oy, rz = this.rest[o3 + 2] + oz;
      const wx = M[0] * rx + M[4] * ry + M[8] * rz + M[12];
      const wy = M[1] * rx + M[5] * ry + M[9] * rz + M[13];
      const wz = M[2] * rx + M[6] * ry + M[10] * rz + M[14];
      let vx = this.vel[o3], vy = this.vel[o3 + 1], vz = this.vel[o3 + 2];
      if (hand.active) {
        const dx = wx - hp[0], dy = wy - hp[1], dz = wz - hp[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) + 1e-4;
          const fall = 1 - d / R;
          const f2 = fall * fall;
          const nx = dx / d, ny = dy / d, nz = dz / d;
          vx += nx * 46 * f2 * dt; vy += ny * 46 * f2 * dt; vz += nz * 46 * f2 * dt;
          // swirl around the hand, around the view axis
          const tx = camF[1] * nz - camF[2] * ny;
          const ty = camF[2] * nx - camF[0] * nz;
          const tz = camF[0] * ny - camF[1] * nx;
          vx += tx * 34 * f2 * dt; vy += ty * 34 * f2 * dt; vz += tz * 34 * f2 * dt;
          this.disturbed[i] = 0.9;
        }
      }
      let k = 7.0, damp = 2.2;
      if (this.disturbed[i] > 0 && hand.active) { k = 1.2; damp = 1.2; }
      if (heal && this.u[i] < this.healU) { k = 30.0; damp = 7.0; }
      vx += -k * ox * dt; vy += -k * oy * dt; vz += -k * oz * dt;
      const dd = Math.exp(-damp * dt);
      vx *= dd; vy *= dd; vz *= dd;
      ox += vx * dt; oy += vy * dt; oz += vz * dt;
      const om = ox * ox + oy * oy + oz * oz;
      if (om > 9) {
        const s = 3 / Math.sqrt(om);
        ox *= s; oy *= s; oz *= s; vx *= 0.5; vy *= 0.5; vz *= 0.5;
      }
      this.offset[o3] = ox; this.offset[o3 + 1] = oy; this.offset[o3 + 2] = oz;
      this.vel[o3] = vx; this.vel[o3 + 1] = vy; this.vel[o3 + 2] = vz;
      if (this.disturbed[i] > 0) this.disturbed[i] -= dt;
      if (om > 1e-6) anyOff = true;
    }
    this.anyOffset = anyOff;
    if (heal) {
      this.healU += dt / 2.4;
      if (this.healU > 1.05) this.healActive = false;
    }
  }

  // immediate part pulse for a tap on the whale
  partPulse(pos, radius) {
    const M = this.whaleMatrix;
    for (let i = 0; i < this.count; i++) {
      const o3 = i * 3;
      const rx = this.rest[o3] + this.offset[o3];
      const ry = this.rest[o3 + 1] + this.offset[o3 + 1];
      const rz = this.rest[o3 + 2] + this.offset[o3 + 2];
      const wx = M[0] * rx + M[4] * ry + M[8] * rz + M[12];
      const wy = M[1] * rx + M[5] * ry + M[9] * rz + M[13];
      const wz = M[2] * rx + M[6] * ry + M[10] * rz + M[14];
      const dx = wx - pos[0], dy = wy - pos[1], dz = wz - pos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2) + 1e-4;
        const f2 = (1 - d / radius) * (1 - d / radius);
        this.vel[o3] += (dx / d) * 26 * f2;
        this.vel[o3 + 1] += (dy / d) * 26 * f2;
        this.vel[o3 + 2] += (dz / d) * 26 * f2;
        this.disturbed[i] = 0.9;
        this.anyOffset = true;
      }
    }
  }

  // ---- particles ----
  _spawnOne(x, y, z, vx, vy, vz, riseTime) {
    if (this.pActive >= this.pMax) return;
    const i = this.pActive++;
    const i3 = i * 3, i4 = i * 4;
    this.pPos[i3] = x; this.pPos[i3 + 1] = y; this.pPos[i3 + 2] = z;
    this.pVel[i3] = vx; this.pVel[i3 + 1] = vy; this.pVel[i3 + 2] = vz;
    this.pState[i] = 1;
    this.pTimer[i] = riseTime;
    this.pTU[i] = this.rand();
    this.pTPhi[i] = this.rand() * TAU;
    const warm = this.rand();
    this.pColor[i3] = 1.0;
    this.pColor[i3 + 1] = 0.68 + warm * 0.18;
    this.pColor[i3 + 2] = 0.32 + warm * 0.22;
    this.pParams[i4] = this.rand() * TAU;
    this.pParams[i4 + 1] = 1.0 + this.rand() * 0.5;
    this.pParams[i4 + 2] = 1.6 + this.rand() * 0.6;
    this.pParams[i4 + 3] = 0;
  }

  spawnExhale() {
    const M = this.whaleMatrix;
    const bp = this.bodyPointWorld(0.05, Math.PI / 2, M);
    const fwd = this.whaleFwd;
    const wv = this.whaleVel || [0, 0, 0];
    const R = this.rand;
    for (let i = 0; i < 70; i++) {
      const spread = 0.9;
      this._spawnOne(
        bp[0] + (R() - 0.5) * 0.8, bp[1] + (R() - 0.5) * 0.4, bp[2] + (R() - 0.5) * 0.8,
        fwd[0] * (0.15 + R() * 0.3) + (R() - 0.5) * spread + wv[0],
        0.8 + R() * 1.8,
        fwd[2] * (0.15 + R() * 0.3) + (R() - 0.5) * spread + wv[2],
        1.0 + R() * 0.6,
      );
    }
  }

  spawnStream(point) {
    const R = this.rand;
    for (let i = 0; i < 70; i++) {
      this._spawnOne(
        point[0] + (R() - 0.5) * 0.6, 0.15 + R() * 0.2, point[2] + (R() - 0.5) * 0.6,
        (R() - 0.5) * 0.7,
        3.0 + R() * 3.0,
        (R() - 0.5) * 0.7,
        1.4 + R() * 1.0,
      );
    }
  }

  updateParticles(dt) {
    const M = this.whaleMatrix;
    for (let i = 0; i < this.pActive; i++) {
      const i3 = i * 3;
      let x = this.pPos[i3], y = this.pPos[i3 + 1], z = this.pPos[i3 + 2];
      let vx = this.pVel[i3], vy = this.pVel[i3 + 1], vz = this.pVel[i3 + 2];
      if (this.pState[i] === 1) {
        vy += 0.55 * dt;
        const damp = Math.exp(-0.6 * dt);
        vx *= damp; vy *= damp; vz *= damp;
        x += vx * dt; y += vy * dt; z += vz * dt;
        if (y < 0.25) { y = 0.25; vy = Math.abs(vy) * 0.3; }
        this.pTimer[i] -= dt;
        if (this.pTimer[i] <= 0) this.pState[i] = 2;
      } else {
        const target = this.bodyPointWorld(this.pTU[i], this.pTPhi[i], M);
        const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
        const dist = Math.hypot(dx, dy, dz);
        vx += dx * 7.0 * dt; vy += dy * 7.0 * dt; vz += dz * 7.0 * dt;
        const damp = Math.exp(-1.8 * dt);
        vx *= damp; vy *= damp; vz *= damp;
        x += vx * dt; y += vy * dt; z += vz * dt;
        if (dist < 2.0) this.pParams[i * 4 + 2] *= Math.exp(-dt * 2.5); // fade as it merges
        if (dist < 0.55) { // joined the whale
          const last = --this.pActive;
          if (i !== last) {
            for (let k = 0; k < 3; k++) {
              this.pPos[i * 3 + k] = this.pPos[last * 3 + k];
              this.pVel[i * 3 + k] = this.pVel[last * 3 + k];
              this.pColor[i * 3 + k] = this.pColor[last * 3 + k];
            }
            for (let k = 0; k < 4; k++) this.pParams[i * 4 + k] = this.pParams[last * 4 + k];
            this.pState[i] = this.pState[last];
            this.pTimer[i] = this.pTimer[last];
            this.pTU[i] = this.pTU[last];
            this.pTPhi[i] = this.pTPhi[last];
          }
          i--; // reprocess swapped slot
          continue;
        }
      }
      this.pPos[i3] = x; this.pPos[i3 + 1] = y; this.pPos[i3 + 2] = z;
      this.pVel[i3] = vx; this.pVel[i3 + 1] = vy; this.pVel[i3 + 2] = vz;
    }
  }

  // 12 amber glow samples along the body for the water reflections
  computeGlowSamples() {
    const M = this.whaleMatrix;
    for (let i = 0; i < 12; i++) {
      const u = 0.06 + (0.9 * i) / 11;
      const p = this.bodyPointWorld(u, Math.PI * 0.35, M);
      this.glowPos[i * 3] = p[0];
      this.glowPos[i * 3 + 1] = p[1];
      this.glowPos[i * 3 + 2] = p[2];
      const inten = 1.0 + 0.6 * Math.sin(Math.PI * u);
      this.glowCol[i * 3] = 1.0 * inten;
      this.glowCol[i * 3 + 1] = 0.55 * inten;
      this.glowCol[i * 3 + 2] = 0.22 * inten;
    }
  }
}

// ---- lantern shaders ----
export const LANTERN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aRest;
layout(location=1) in vec3 aColor;
layout(location=2) in vec4 aParams;
layout(location=3) in vec2 aFlags;
layout(location=4) in vec3 aPend;
layout(location=5) in vec3 aOffset;
uniform mat4 uView;
uniform mat4 uProj;
uniform mat4 uWhale;
uniform float uTime;
uniform float uEyeGlow;
uniform float uHalfL;
uniform float uLen;
uniform float uTailAmp;
uniform float uWaveK;
uniform float uWaveW;
uniform float uFinFlap;
uniform float uFinSweep;
uniform float uShoulderX;
uniform float uShoulderZ;
uniform float uViewportH;
uniform float uIntro;
uniform float uWorldSpace;
out vec2 vUv;
out vec3 vColor;
out float vSizePx;
out float vBright;
vec2 quadCorner(int id) {
  if (id == 0) return vec2(-1.0, -1.0);
  if (id == 1) return vec2(1.0, -1.0);
  if (id == 2) return vec2(-1.0, 1.0);
  if (id == 3) return vec2(1.0, -1.0);
  if (id == 4) return vec2(1.0, 1.0);
  return vec2(-1.0, 1.0);
}
void main() {
  vec3 p = aRest + aOffset;
  vec4 world;
  if (uWorldSpace > 0.5) {
    // particles live in world space already
    world = vec4(p, 1.0);
  } else {
    p += aPend * (0.07 * sin(uTime * 1.25 + aParams.x) + 0.035 * sin(uTime * 2.05 + aParams.x * 1.7));
    int part = int(aParams.w + 0.5);
    if (part == 1 || part == 2) {
      float side = (part == 1) ? 1.0 : -1.0;
      vec3 S = vec3(uShoulderX, 0.0, side * uShoulderZ);
      vec3 d = p - S;
      float flap = uFinFlap * side;
      float cf = cos(flap), sf = sin(flap);
      d.yz = mat2(cf, sf, -sf, cf) * d.yz;
      float sw = uFinSweep * side;
      float cs = cos(sw), ss = sin(sw);
      d.xz = mat2(cs, -ss, ss, cs) * d.xz;
      p = S + d;
    }
    float u = clamp((uHalfL - p.x) / uLen, 0.0, 1.0);
    float amp = uTailAmp * u * u;
    float ph = u * uWaveK - uTime * uWaveW;
    p.y += amp * sin(ph);
    p.z += amp * 0.22 * sin(ph + 1.7);
    world = uWhale * vec4(p, 1.0);
  }
  vec4 viewPos = uView * world;
  vec2 corner = quadCorner(gl_VertexID);
  float worldSize = 0.26 * aParams.y;
  viewPos.xy += corner * worldSize * 0.5;
  gl_Position = uProj * viewPos;
  float dist = max(-viewPos.z, 0.1);
  vSizePx = worldSize * uViewportH * 0.5 * uProj[1][1] / dist;
  vUv = corner;
  float bright = aParams.z * (1.0 + 0.12 * sin(uTime * 0.9 + aParams.x * 3.1));
  // gaze: the whole body pulses gently, the eye lanterns flare open
  bright *= 1.0 + uEyeGlow * 0.35 * (0.5 + 0.5 * sin(uTime * 1.6 + aParams.x * 2.0));
  bright = mix(bright, 2.2 + 0.8 * sin(uTime * 2.0 + aParams.x), uEyeGlow * aFlags.x);
  // volume: the far side of the body sits dimmer than the near side
  vec4 wc = uView * uWhale * vec4(0.0, 0.0, 0.0, 1.0);
  float dd = viewPos.z - wc.z;
  bright *= clamp(1.0 + dd * 0.22, 0.45, 1.0);
  bright *= uIntro;
  vBright = bright;
  vec3 col = aColor * (1.0 + aFlags.y * 0.9);
  col = mix(col, vec3(1.0, 0.85, 0.6), uEyeGlow * aFlags.x);
  vColor = col;
}
`;

export const LANTERN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vColor;
in float vSizePx;
in float vBright;
out vec4 outColor;
void main() {
  vec2 uv = vUv;
  float r = length(uv);
  if (r > 1.0) discard;
  float detail = smoothstep(2.0, 7.0, vSizePx);
  float rib = 0.5 + 0.5 * cos(uv.x * 18.85);
  float shade = smoothstep(1.0, 0.72, length(vec2(uv.x, uv.y * 0.8)));
  vec3 col = vColor * vBright * (0.55 + 0.45 * rib) * shade * detail;
  float core = exp(-r * r * 20.0);
  col += vec3(1.0, 0.78, 0.45) * core * vBright * 0.9;
  float glow = exp(-r * r * 3.2);
  col += vColor * glow * vBright * 0.5;
  vec3 small = (vColor * 0.8 + vec3(1.0, 0.78, 0.45) * 0.6) * vBright * exp(-r * r * 4.0);
  col = mix(small, col, detail);
  outColor = vec4(col, 1.0);
}
`;
