// camera.js — damped orbital camera with inertia + cinematic wave-tracking mode.

import { V, M4, clamp } from './math.js';

export class OrbitCamera {
  constructor() {
    this.target = [0, 1.5, 0];
    this.tTarget = [0, 1.5, 0];
    this.dist = 24;
    this.tDist = 24;
    this.yaw = 0.7;
    this.tYaw = 0.7;
    this.pitch = 0.42;
    this.tPitch = 0.42;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.cineMix = 0;
    this.pos = [0, 5, 24];
    this.fwd = [0, 0, -1];
    this.right = [1, 0, 0];
    this.up = [0, 1, 0];
    this.fov = (50 * Math.PI) / 180;
  }

  setFromScene(c) {
    this.target = [...c.target];
    this.tTarget = [...c.target];
    this.dist = this.tDist = c.dist;
    this.yaw = this.tYaw = c.yaw;
    this.pitch = this.tPitch = c.pitch;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.cineMix = 0;
    this.update(0, null, false);
  }

  orbit(dx, dy) {
    this.tYaw -= dx * 0.005;
    this.tPitch = clamp(this.tPitch + dy * 0.004, 0.06, 1.45);
    this.yawVel = -dx * 0.12;
    this.pitchVel = dy * 0.08;
  }

  zoom(delta) {
    this.tDist = clamp(this.tDist * Math.exp(delta * 0.0012), 4, 80);
  }

  update(dt, wave, cinematic) {
    this.cineMix += ((cinematic ? 1 : 0) - this.cineMix) * Math.min(1, dt * 2);
    this.tYaw += this.yawVel * dt;
    this.tPitch = clamp(this.tPitch + this.pitchVel * dt, 0.06, 1.45);
    this.yawVel *= Math.exp(-2.5 * dt);
    this.pitchVel *= Math.exp(-2.5 * dt);
    if (this.cineMix > 0.001 && wave) {
      const k = Math.min(1, dt * 1.5) * this.cineMix;
      this.tTarget[0] += (wave.x - this.tTarget[0]) * k;
      this.tTarget[2] += (wave.z - this.tTarget[2]) * k;
      this.tTarget[1] += (1.4 - this.tTarget[1]) * k;
      this.tYaw += dt * 0.06 * this.cineMix;
      this.tDist += (17 - this.tDist) * Math.min(1, dt * 0.8) * this.cineMix;
    }
    const k = 1 - Math.exp(-dt * 7);
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.dist += (this.tDist - this.dist) * k;
    for (let i = 0; i < 3; i++) this.target[i] += (this.tTarget[i] - this.target[i]) * k;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    this.pos = [
      this.target[0] + this.dist * cp * Math.sin(this.yaw),
      this.target[1] + this.dist * sp,
      this.target[2] + this.dist * cp * Math.cos(this.yaw),
    ];
    if (this.pos[1] < 0.35) this.pos[1] = 0.35;
    this.fwd = V.norm(V.sub(this.target, this.pos));
    this.right = V.norm(V.cross(this.fwd, [0, 1, 0]));
    this.up = V.cross(this.right, this.fwd);
  }

  viewProj(aspect) {
    const proj = M4.perspective(this.fov, aspect, 0.1, 400);
    const view = M4.lookAt(this.pos, this.target, [0, 1, 0]);
    return M4.mul(proj, view);
  }

  ray(ndcX, ndcY, aspect) {
    const vp = this.viewProj(aspect);
    const inv = M4.invert(vp);
    const near = M4.transformPoint(inv, [ndcX, ndcY, -1]);
    const far = M4.transformPoint(inv, [ndcX, ndcY, 1]);
    const dir = V.norm(V.sub(far, near));
    return { origin: [...this.pos], dir };
  }

  panFor(x, z) {
    const dx = x - this.pos[0];
    const dz = z - this.pos[2];
    const d = dx * this.right[0] + dz * this.right[2];
    return clamp(d / 14, -1, 1);
  }
}
