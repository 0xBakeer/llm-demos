// Smooth damped 3D orbital camera with inertia and cinematic wave tracking.
import {
  clamp, damp, norm, sub, lerp,
  m4LookAt, m4Perspective, m4Mul, m4Invert, m4TransformPoint,
} from './math.js';

export class Camera {
  constructor() {
    this.yaw = 0.62;
    this.pitch = 0.47;
    this.dist = 33;
    this.distTarget = 33;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.target = [0, 2.8, 0];
    this.targetGoal = [0, 2.8, 0];
    this.cinematic = false;
    this.time = 0;
    this.fov = 0.78;
    this.aspect = 1;
    this.eye = [0, 0, 0];
    this.view = null;
    this.proj = null;
    this.viewProj = null;
    this.invViewProj = null;
    this.right = [1, 0, 0];
    this.up = [0, 1, 0];
  }

  drag(dx, dy) {
    const dyaw = -dx * 0.0058;
    const dpitch = dy * 0.0044;
    this.yaw += dyaw;
    this.pitch = clamp(this.pitch + dpitch, 0.09, 1.36);
    this.yawVel = clamp(dyaw * 14, -2.4, 2.4);
    this.pitchVel = clamp(dpitch * 14, -1.8, 1.8);
    if (this.cinematic) this.cinematic = false;
  }

  zoom(delta) {
    this.distTarget = clamp(this.distTarget * Math.exp(delta * 0.00115), 6.5, 54);
    if (this.cinematic) this.cinematic = false;
  }

  resize(w, h) {
    this.aspect = w / Math.max(h, 1);
  }

  toggleCinematic() {
    this.cinematic = !this.cinematic;
    if (this.cinematic) {
      this.distTarget = 25;
      this.targetGoal = [0, 2.8, 0];
    }
  }

  update(dt, waveCenter, waveStrength) {
    this.time += dt;
    this.yaw += this.yawVel * dt;
    this.pitch = clamp(this.pitch + this.pitchVel * dt, 0.09, 1.36);
    const decay = Math.exp(-4.2 * dt);
    this.yawVel *= decay;
    this.pitchVel *= decay;

    if (this.cinematic) {
      this.yaw += dt * 0.14;
      const scenic = [
        Math.cos(this.time * 0.11) * 2.2,
        2.8 + Math.sin(this.time * 0.17) * 0.8,
        Math.sin(this.time * 0.11) * 2.2,
      ];
      const follow = clamp(waveStrength * 0.8, 0, 0.85);
      const goal = [
        lerp(scenic[0], waveCenter[0], follow),
        lerp(scenic[1], clamp(waveCenter[1] + 0.4, 0.8, 7.5), follow),
        lerp(scenic[2], waveCenter[2], follow),
      ];
      this.targetGoal = goal;
      this.distTarget = lerp(25, 15.5, follow);
      const desiredPitch = 0.42 + Math.sin(this.time * 0.13) * 0.08;
      this.pitch = damp(this.pitch, desiredPitch, 1.2, dt);
    }

    this.dist = damp(this.dist, this.distTarget, 6.5, dt);
    const k = this.cinematic ? 1.9 : 5.5;
    this.target = [
      damp(this.target[0], this.targetGoal[0], k, dt),
      damp(this.target[1], this.targetGoal[1], k, dt),
      damp(this.target[2], this.targetGoal[2], k, dt),
    ];

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.eye = [
      this.target[0] + Math.sin(this.yaw) * cp * this.dist,
      this.target[1] + sp * this.dist,
      this.target[2] + Math.cos(this.yaw) * cp * this.dist,
    ];
    this.view = m4LookAt(this.eye, this.target);
    this.proj = m4Perspective(this.fov, this.aspect, 0.15, 180);
    this.viewProj = m4Mul(this.proj, this.view);
    this.invViewProj = m4Invert(this.viewProj);
    this.right = [this.view[0], this.view[4], this.view[8]];
    this.up = [this.view[1], this.view[5], this.view[9]];
  }

  screenRay(nx, ny) {
    const nearP = m4TransformPoint(this.invViewProj, [nx, ny, -1]);
    const farP = m4TransformPoint(this.invViewProj, [nx, ny, 1]);
    return { origin: nearP, dir: norm(sub(farP, nearP)) };
  }
}
