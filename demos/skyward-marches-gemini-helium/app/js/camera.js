// Art-directed looping aerial tour + effortless free-flight pilot camera
// + smooth landmark glide & hidden Skyheart Sanctum discovery detection.

import { clamp, lerp, lerpAngle, v3Dist, v3Lerp, catmullRom3, wrapAngle } from './math.js';
import { DragonRider } from './dragon.js';
import { CourierRun } from './course.js';

// 8 varied cinematic shots looping seamlessly every 84 seconds.
// Shot 0 starts immediately at t = 0 on the Atlas Cover framing!
export const TOUR_SHOTS = [
  {
    name: 'Highspire Citadel',
    subtitle: 'Atlas Cover',
    duration: 11,
    eyes: [[-104, 48, 174], [-86, 46, 158], [-64, 44, 140], [-36, 46, 122]],
    targets: [[-6, 26, -4], [-8, 28, -4], [-10, 29, -6], [-12, 28, -8]],
    fov: 48,
  },
  {
    name: 'The Cloudspan',
    subtitle: 'Under the Arches',
    duration: 11,
    eyes: [[-82, -2, 74], [-82, -5, 42], [-82, -3, -24], [-128, 24, -56]],
    targets: [[-82, 9, 14], [-82, 7, 12], [-146, 16, 10], [-156, 20, 12]],
    fov: 54,
  },
  {
    name: 'Bellgate & Keep',
    subtitle: 'Terraced Town',
    duration: 11,
    eyes: [[38, 18, 66], [12, 16, 48], [-8, 34, 28], [-28, 62, 12]],
    targets: [[2, 12, 18], [-4, 22, -4], [-8, 36, -12], [-11, 56, -24]],
    fov: 50,
  },
  {
    name: 'Port Gale',
    subtitle: 'Skyship Harbor',
    duration: 10,
    eyes: [[-116, 14, 118], [-136, 12, 212], [-172, 20, 246], [-238, 22, 210]],
    targets: [[-188, -6, 158], [-198, -6, 162], [-200, -4, 160], [-198, 2, 156]],
    fov: 50,
  },
  {
    name: 'Petalfall & Aetherwatch',
    subtitle: 'High Orchards',
    duration: 10,
    eyes: [[96, 56, -98], [138, 62, -198], [218, 112, -236], [326, 146, -222]],
    targets: [[142, 30, -155], [164, 52, -182], [272, 128, -295], [275, 130, -295]],
    fov: 50,
  },
  {
    name: 'The Outer Marches',
    subtitle: 'Alpine & Green Port',
    duration: 11,
    eyes: [[-162, 164, -412], [-255, 138, -320], [-428, 66, -24], [-340, 74, 128]],
    targets: [[-256, 108, -562], [-398, 72, -365], [-546, 26, -152], [-18, 32, -8]],
    fov: 52,
  },
  {
    name: 'The Plunge Beneath',
    subtitle: 'Waterfall & Abyss',
    duration: 10,
    eyes: [[64, 12, 74], [46, -18, 66], [36, -68, 56], [48, -96, 56]],
    targets: [[26, -8, 42], [22, -38, 36], [12, -74, 18], [0, -102, 4]],
    fov: 54,
  },
  {
    name: 'Return to Highspire',
    subtitle: 'Grand Reveal',
    duration: 10,
    eyes: [[84, -36, 108], [62, 18, 152], [-28, 44, 184], [-104, 48, 174]],
    targets: [[0, -16, 4], [4, 24, 0], [-4, 28, -4], [-6, 26, -4]],
    fov: 48,
  },
];

export const TOUR_TOTAL = TOUR_SHOTS.reduce((s, sh) => s + sh.duration, 0);

function evalShot(shot, u) {
  // Smooth ease-in-out slightly inside shot, keeping immediate motion at u=0
  const pts = shot.eyes;
  const tgts = shot.targets;
  const n = pts.length;
  const f = clamp(u, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(f));
  const t = f - i;
  const e0 = pts[Math.max(0, i - 1)];
  const e1 = pts[i];
  const e2 = pts[i + 1];
  const e3 = pts[Math.min(n - 1, i + 2)];
  const t0 = tgts[Math.max(0, i - 1)];
  const t1 = tgts[i];
  const t2 = tgts[i + 1];
  const t3 = tgts[Math.min(n - 1, i + 2)];
  return {
    eye: catmullRom3(e0, e1, e2, e3, t),
    target: catmullRom3(t0, t1, t2, t3, t),
    fov: shot.fov,
  };
}

function yawPitchFromDir(dx, dy, dz) {
  const horiz = Math.hypot(dx, dz) || 0.0001;
  return {
    yaw: Math.atan2(dx, -dz), // yaw=0 faces -Z
    pitch: clamp(Math.atan2(dy, horiz), -1.42, 1.42),
  };
}

export class CameraController {
  constructor(colliders, secretPos) {
    this.colliders = colliders;
    this.secretPos = secretPos;

    this.mode = 'tour'; // 'tour' | 'free' | 'glide' | 'ride'
    this.dragon = new DragonRider(colliders);
    this.course = new CourierRun();
    this.tourTime = 0;
    this.currentShotName = TOUR_SHOTS[0].name;
    this.currentShotSub = TOUR_SHOTS[0].subtitle;

    // Live camera state
    const start = evalShot(TOUR_SHOTS[0], 0);
    this.pos = start.eye.slice();
    this.target = start.target.slice();
    const ang = yawPitchFromDir(
      start.target[0] - start.eye[0],
      start.target[1] - start.eye[1],
      start.target[2] - start.eye[2]
    );
    this.yaw = ang.yaw;
    this.pitch = ang.pitch;
    this.fov = start.fov;
    this.vel = [0, 0, 0];
    this.boostAmt = 0;

    // Glide state for smooth landmark jumps
    this.glideFrom = null;
    this.glideTo = null;
    this.glideT = 0;
    this.glideDur = 2.4;

    // Blend state when resuming tour
    this.tourBlend = 1;
    this.blendFromPos = null;
    this.blendFromTarget = null;

    // Input state
    this.keys = new Set();
    this.touchMove = { x: 0, y: 0, climb: 0, boost: false };
    this.wheelImpulse = 0;

    // Secret discovery
    this.secretFound = false;
    this.onDiscover = null;
    this.onModeChange = null;
    this.onRegionChange = null;
  }

  enterFreeFlight() {
    if (this.mode === 'free') return;
    if (this.mode === 'ride') {
      this.dragon.dismount();
      this.course.stop();
    }
    // Sync yaw & pitch cleanly from current exact look direction => ZERO jump!
    const dx = this.target[0] - this.pos[0];
    const dy = this.target[1] - this.pos[1];
    const dz = this.target[2] - this.pos[2];
    const ang = yawPitchFromDir(dx, dy, dz);
    this.yaw = ang.yaw;
    this.pitch = ang.pitch;
    this.vel = [0, 0, 0];
    this.mode = 'free';
    if (this.onModeChange) this.onModeChange('free');
  }

  startTour(fromBeginning = false) {
    if (this.mode === 'ride') {
      this.dragon.dismount();
      this.course.stop();
    }
    if (fromBeginning) {
      this.tourTime = 0;
      const start = evalShot(TOUR_SHOTS[0], 0);
      this.pos = start.eye.slice();
      this.target = start.target.slice();
      this.fov = start.fov;
      this.tourBlend = 1;
    } else {
      this.blendFromPos = this.pos.slice();
      this.blendFromTarget = this.target.slice();
      this.tourBlend = 0;
    }
    this.mode = 'tour';
    this.vel = [0, 0, 0];
    if (this.onModeChange) this.onModeChange('tour');
  }

  toggleTour() {
    if (this.mode === 'tour') this.enterFreeFlight();
    else this.startTour(false);
  }

  enterRide() {
    this.dragon.mountAtCapital();
    this.mode = 'ride';
    this.vel = [0, 0, 0];
    if (this.onModeChange) this.onModeChange('ride');
    if (this.onRegionChange) this.onRegionChange('Jadewind', 'Sky Dragon Ride');
  }

  toggleRide() {
    if (this.mode === 'ride') {
      // Smooth dismount straight into free flight at exact current camera view!
      this.enterFreeFlight();
    } else {
      this.enterRide();
    }
  }

  startCourierRun() {
    this.dragon.mountAtCapital();
    this.mode = 'ride';
    this.vel = [0, 0, 0];
    this.course.start();
    if (this.onModeChange) this.onModeChange('ride');
    if (this.onRegionChange) this.onRegionChange('Courier Run', 'Gold Hoops');
  }

  exitCourierRun() {
    this.course.stop();
    if (this.mode === 'ride' && this.onRegionChange) {
      this.onRegionChange('Jadewind', 'Sky Dragon Ride');
    }
  }

  // Check whether straight/arched route between two points intersects any collider core
  pathHitsTerrain(a, b) {
    const steps = 18;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const arc = Math.sin(t * Math.PI) * Math.min(48, v3Dist(a, b) * 0.14);
      const px = lerp(a[0], b[0], t);
      const py = lerp(a[1], b[1], t) + arc;
      const pz = lerp(a[2], b[2], t);
      for (const c of this.colliders) {
        const dx = (px - c.cx) / (c.rx + 4);
        const dy = (py - c.cy) / (c.ry + 4);
        const dz = (pz - c.cz) / (c.rz + 4);
        if (dx * dx + dy * dy + dz * dz < 1.0) return true;
      }
    }
    return false;
  }

  goToLandmark(lm, onCloudTransition = null) {
    // Protect an active Courier Run from accidental warping!
    if (this.course.active && !this.course.finished) {
      return { blocked: true, reason: 'course' };
    }
    if (this.mode === 'ride') {
      this.dragon.dismount();
      this.course.stop();
    }
    const needsCloudHop = lm.secret || this.pathHitsTerrain(this.pos, lm.pos);
    this.currentShotName = lm.name;
    this.currentShotSub = lm.subtitle;
    if (this.onRegionChange) this.onRegionChange(lm.name, lm.subtitle);

    if (needsCloudHop && onCloudTransition) {
      // Brief graceful cloud veil teleport -> zero clipping through solid islands!
      onCloudTransition(() => {
        this.pos = lm.pos.slice();
        this.target = lm.target.slice();
        const ang = yawPitchFromDir(
          lm.target[0] - lm.pos[0],
          lm.target[1] - lm.pos[1],
          lm.target[2] - lm.pos[2]
        );
        this.yaw = ang.yaw;
        this.pitch = ang.pitch;
        this.fov = 50;
        this.vel = [0, 0, 0];
        this.mode = 'free';
        if (this.onModeChange) this.onModeChange('free');
      });
      return { blocked: false, cloudHop: true };
    }

    this.glideFrom = {
      pos: this.pos.slice(),
      target: this.target.slice(),
      fov: this.fov,
    };
    this.glideTo = {
      pos: lm.pos.slice(),
      target: lm.target.slice(),
      fov: 50,
    };
    const d = v3Dist(this.pos, lm.pos);
    this.glideDur = clamp(1.2 + d / 320, 1.3, 3.0);
    this.glideT = 0;
    this.mode = 'glide';
    this.vel = [0, 0, 0];
    if (this.onModeChange) this.onModeChange('free');
    return { blocked: false, cloudHop: false };
  }

  rotate(dyaw, dpitch) {
    if (this.mode === 'ride') {
      this.dragon.steer(dyaw, dpitch);
      return;
    }
    this.enterFreeFlight();
    this.yaw = wrapAngle(this.yaw + dyaw);
    this.pitch = clamp(this.pitch + dpitch, -1.42, 1.42);
  }

  zoom(delta) {
    if (this.mode === 'ride') {
      this.dragon.speed = clamp(this.dragon.speed + delta * 0.25, 22, 124);
      return;
    }
    this.enterFreeFlight();
    this.wheelImpulse += clamp(delta, -120, 120) * 0.45;
  }

  update(dt, landmarks) {
    dt = Math.min(dt, 0.05);

    // Check if any flight key is pressed while in tour/glide => seamless handoff
    const hasFlightKey =
      this.keys.has('KeyW') || this.keys.has('KeyS') ||
      this.keys.has('KeyA') || this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') || this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') || this.keys.has('ArrowRight') ||
      this.keys.has('KeyQ') || this.keys.has('KeyE') ||
      this.keys.has('Space') || this.keys.has('KeyC') ||
      Math.abs(this.touchMove.x) > 0.08 || Math.abs(this.touchMove.y) > 0.08 ||
      Math.abs(this.touchMove.climb) > 0.08;

    if (hasFlightKey && this.mode !== 'free' && this.mode !== 'ride') {
      this.enterFreeFlight();
    }

    if (this.mode === 'ride') {
      const chase = this.dragon.update(dt, this.keys, this.touchMove);
      this.course.update(dt, this.dragon.pos);
      this.pos = chase.eye;
      this.target = chase.target;
      this.fov = lerp(this.fov, chase.fov, Math.min(1, dt * 4.5));
      this.boostAmt = this.dragon.boostAmt;
      if (landmarks) {
        let best = null, bestD = 99999;
        for (const lm of landmarks) {
          if (lm.secret && !this.secretFound) continue;
          const d = v3Dist(this.dragon.pos, lm.target);
          if (d < bestD) { bestD = d; best = lm; }
        }
        if (best && best.name !== this.currentShotName) {
          this.currentShotName = best.name;
          this.currentShotSub = 'Riding Jadewind';
          if (this.onRegionChange) this.onRegionChange(best.name, 'Riding Jadewind');
        }
      }
      if (!this.secretFound && v3Dist(this.dragon.pos, this.secretPos) < 88) {
        this.secretFound = true;
        if (this.onDiscover) this.onDiscover();
      }
      return;
    }

    if (this.mode === 'tour') {
      this.tourTime = (this.tourTime + dt) % TOUR_TOTAL;
      let acc = 0;
      let shot = TOUR_SHOTS[0];
      let localT = 0;
      for (const s of TOUR_SHOTS) {
        if (this.tourTime < acc + s.duration) {
          shot = s;
          localT = (this.tourTime - acc) / s.duration;
          break;
        }
        acc += s.duration;
      }
      if (shot.name !== this.currentShotName) {
        this.currentShotName = shot.name;
        this.currentShotSub = shot.subtitle;
        if (this.onRegionChange) this.onRegionChange(shot.name, shot.subtitle);
      }
      const res = evalShot(shot, localT);
      if (this.tourBlend < 1 && this.blendFromPos) {
        this.tourBlend = Math.min(1, this.tourBlend + dt * 0.75);
        const s = this.tourBlend * this.tourBlend * (3 - 2 * this.tourBlend);
        this.pos = v3Lerp(this.blendFromPos, res.eye, s);
        this.target = v3Lerp(this.blendFromTarget, res.target, s);
      } else {
        this.pos = res.eye;
        this.target = res.target;
      }
      this.fov = lerp(this.fov, res.fov, Math.min(1, dt * 2.5));
      this.boostAmt = lerp(this.boostAmt, 0, dt * 4);
    } else if (this.mode === 'glide') {
      this.glideT += dt / this.glideDur;
      const t = clamp(this.glideT, 0, 1);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      // Gentle upward arc when flying long distances across islands
      const arc = Math.sin(t * Math.PI) * Math.min(48, v3Dist(this.glideFrom.pos, this.glideTo.pos) * 0.14);
      const p = v3Lerp(this.glideFrom.pos, this.glideTo.pos, ease);
      p[1] += arc;
      this.pos = p;
      this.target = v3Lerp(this.glideFrom.target, this.glideTo.target, ease);
      this.fov = lerp(this.fov, this.glideTo.fov, Math.min(1, dt * 3));
      if (t >= 1) {
        this.enterFreeFlight();
      }
    } else {
      // Effortless Free Flight
      let fwdInput = 0, strafeInput = 0, upInput = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwdInput += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwdInput -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafeInput += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafeInput -= 1;
      if (this.keys.has('Space') || this.keys.has('KeyE')) upInput += 1;
      if (this.keys.has('KeyC') || this.keys.has('KeyQ')) upInput -= 1;

      fwdInput += this.touchMove.y;
      strafeInput += this.touchMove.x;
      upInput += this.touchMove.climb;

      const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchMove.boost;
      const maxSpeed = boost ? 168 : 68;
      this.boostAmt = lerp(this.boostAmt, boost && (fwdInput || strafeInput || upInput) ? 1 : 0, dt * 6);

      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const fwd = [sy * cp, sp, -cy * cp];
      const right = [cy, 0, sy];

      let wishX = fwd[0] * fwdInput + right[0] * strafeInput;
      let wishY = fwd[1] * fwdInput + upInput;
      let wishZ = fwd[2] * fwdInput + right[2] * strafeInput;
      const wLen = Math.hypot(wishX, wishY, wishZ);
      if (wLen > 1) { wishX /= wLen; wishY /= wLen; wishZ /= wLen; }

      const damp = Math.exp(-5.4 * dt);
      const accel = 1 - Math.exp(-6.2 * dt);
      this.vel[0] = lerp(this.vel[0], wishX * maxSpeed, accel);
      this.vel[1] = lerp(this.vel[1], wishY * maxSpeed, accel);
      this.vel[2] = lerp(this.vel[2], wishZ * maxSpeed, accel);
      if (wLen < 0.01) {
        this.vel[0] *= damp;
        this.vel[1] *= damp;
        this.vel[2] *= damp;
      }

      // Smooth wheel glide impulse
      if (Math.abs(this.wheelImpulse) > 0.05) {
        this.pos[0] += fwd[0] * this.wheelImpulse * dt * 6;
        this.pos[1] += fwd[1] * this.wheelImpulse * dt * 6;
        this.pos[2] += fwd[2] * this.wheelImpulse * dt * 6;
        this.wheelImpulse *= Math.exp(-6.5 * dt);
      }

      this.pos[0] += this.vel[0] * dt;
      this.pos[1] += this.vel[1] * dt;
      this.pos[2] += this.vel[2] * dt;

      // World boundaries & abyssal cloud floor cushion
      this.pos[0] = clamp(this.pos[0], -1250, 1250);
      this.pos[2] = clamp(this.pos[2], -1250, 1250);
      this.pos[1] = clamp(this.pos[1], -155, 340);

      // Gentle soft ellipsoidal collision avoidance (keeps cliffs impenetrable without snagging)
      for (const c of this.colliders) {
        const dx = (this.pos[0] - c.cx) / c.rx;
        const dy = (this.pos[1] - c.cy) / c.ry;
        const dz = (this.pos[2] - c.cz) / c.rz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1.0 && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = (1.0 - d) / d;
          this.pos[0] += dx * c.rx * push * 0.4;
          this.pos[1] += dy * c.ry * push * 0.4;
          this.pos[2] += dz * c.rz * push * 0.4;
        }
      }

      this.target = [
        this.pos[0] + fwd[0] * 40,
        this.pos[1] + fwd[1] * 40,
        this.pos[2] + fwd[2] * 40,
      ];
      this.fov = lerp(this.fov, boost ? 58 : 50, Math.min(1, dt * 5));

      // Nearest landmark readout when roaming freely
      if (landmarks) {
        let best = null, bestD = 99999;
        for (const lm of landmarks) {
          if (lm.secret && !this.secretFound) continue;
          const d = v3Dist(this.pos, lm.target);
          if (d < bestD) { bestD = d; best = lm; }
        }
        if (best && best.name !== this.currentShotName) {
          this.currentShotName = best.name;
          this.currentShotSub = best.subtitle;
          if (this.onRegionChange) this.onRegionChange(best.name, best.subtitle);
        }
      }
    }

    // Secret Discovery check! (Reward exploration under the floating world!)
    if (!this.secretFound && v3Dist(this.pos, this.secretPos) < 88) {
      this.secretFound = true;
      if (this.onDiscover) this.onDiscover();
    }
  }
}
