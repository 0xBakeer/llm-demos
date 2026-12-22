// Silky damped 3D orbital camera + Cinematic wave-front tracking camera director.

import { clamp, lerp } from './math.js';

export class OrbitalCamera {
  constructor() {
    this.yaw = 0.56;
    this.pitch = 0.45;
    this.distance = 28.0;
    this.target = [0, 1.5, -0.5];

    this.goalYaw = 0.56;
    this.goalPitch = 0.45;
    this.goalDistance = 28.0;
    this.goalTarget = [0, 1.5, -0.5];

    this.velYaw = 0;
    this.velPitch = 0;

    this.eye = [0, 12, 24];
    this.cinematic = false;
    this.cineTime = 0;
    this.userOverrideCooldown = 0;
    this._syncEye();
  }

  snapToPreset(preset) {
    this.goalYaw = preset.yaw;
    this.goalPitch = preset.pitch;
    this.goalDistance = preset.distance;
    this.goalTarget = [...preset.target];
    this.yaw = preset.yaw;
    this.pitch = preset.pitch;
    this.distance = preset.distance;
    this.target = [...preset.target];
    this.velYaw = 0;
    this.velPitch = 0;
    this._syncEye();
  }

  transitionToPreset(preset) {
    this.goalYaw = preset.yaw;
    this.goalPitch = preset.pitch;
    this.goalDistance = preset.distance;
    this.goalTarget = [...preset.target];
    this.velYaw = 0;
    this.velPitch = 0;
  }

  orbit(dx, dy) {
    const sens = 0.0052;
    this.goalYaw -= dx * sens;
    this.goalPitch = clamp(this.goalPitch + dy * sens, 0.12, 1.38);
    this.velYaw = -dx * sens * 0.45;
    this.velPitch = dy * sens * 0.35;
    this.userOverrideCooldown = 2.6;
  }

  zoom(deltaY) {
    const factor = Math.exp(deltaY * 0.00095);
    this.goalDistance = clamp(this.goalDistance * factor, 8.5, 48.0);
    this.userOverrideCooldown = 1.8;
  }

  setCinematic(on) {
    this.cinematic = on;
    this.userOverrideCooldown = 0;
  }

  update(dt, world) {
    // Smooth inertial drift after releasing drag
    if (!this.cinematic || this.userOverrideCooldown > 0) {
      this.goalYaw += this.velYaw * Math.min(1, dt * 8);
      this.goalPitch = clamp(this.goalPitch + this.velPitch * Math.min(1, dt * 8), 0.12, 1.38);
      const decay = Math.pow(0.06, dt);
      this.velYaw *= decay;
      this.velPitch *= decay;
    }

    if (this.userOverrideCooldown > 0) {
      this.userOverrideCooldown = Math.max(0, this.userOverrideCooldown - dt);
    }

    if (this.cinematic && this.userOverrideCooldown <= 0) {
      this.cineTime += dt;
      // Gracefully glide & track active falling wave front!
      const focus = world.lastWaveCenter;
      const active = world.waveActivity;
      const orbitSpeed = 0.16 + 0.12 * active;
      this.goalYaw += orbitSpeed * dt;
      const breath = Math.sin(this.cineTime * 0.36) * 0.08;
      this.goalPitch = lerp(this.goalPitch, 0.42 + breath + (active > 0.15 ? -0.05 : 0.04), clamp(dt * 1.4, 0, 1));
      const targetDist = active > 0.18 ? 16.5 + Math.sin(this.cineTime * 0.25) * 2.2 : 25.5 + Math.sin(this.cineTime * 0.22) * 2.6;
      this.goalDistance = lerp(this.goalDistance, targetDist, clamp(dt * 1.1, 0, 1));
      const followRate = clamp(dt * (active > 0.1 ? 2.4 : 0.8), 0, 1);
      this.goalTarget[0] = lerp(this.goalTarget[0], focus[0], followRate);
      this.goalTarget[1] = lerp(this.goalTarget[1], focus[1], followRate);
      this.goalTarget[2] = lerp(this.goalTarget[2], focus[2], followRate);
    }

    // Exponential damping (fluid 60fps even when physics runs at 0.18x Bullet-Time!)
    const k = 1 - Math.exp(-7.5 * dt);
    this.yaw = lerp(this.yaw, this.goalYaw, k);
    this.pitch = lerp(this.pitch, this.goalPitch, k);
    this.distance = lerp(this.distance, this.goalDistance, k);
    this.target[0] = lerp(this.target[0], this.goalTarget[0], k);
    this.target[1] = lerp(this.target[1], this.goalTarget[1], k);
    this.target[2] = lerp(this.target[2], this.goalTarget[2], k);

    this._syncEye();
  }

  _syncEye() {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    this.eye[0] = this.target[0] + Math.sin(this.yaw) * cp * this.distance;
    this.eye[1] = Math.max(0.85, this.target[1] + sp * this.distance);
    this.eye[2] = this.target[2] + Math.cos(this.yaw) * cp * this.distance;
  }
}
