// camera.js — damped orbital camera with inertia and a cinematic mode that
// glides toward the active cascade wave front.

import {
  m4perspective, m4lookAt, m4mul, m4invert, m4transformPoint, clamp, lerp, v3norm,
} from './math.js';

export class OrbitCamera {
  constructor(opts = {}) {
    this.theta = opts.theta !== undefined ? opts.theta : 0.6;
    this.phi = opts.phi !== undefined ? opts.phi : 0.95;
    this.radius = opts.radius !== undefined ? opts.radius : 24;
    this.target = (opts.target || [0, 1.6, 0]).slice();
    this.velTheta = 0;
    this.velPhi = 0;
    this.cinematic = false;
    this.fov = (50 * Math.PI) / 180;
    this.minPhi = 0.12;
    this.maxPhi = 1.45;
    this.minRadius = 5;
    this.maxRadius = 70;
    this.waveFront = [0, 0, 0];
    this.hasWaveFront = false;
    this.pos = [0, 0, 0];
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);
    this._cinemaTime = 0;
  }

  setScene(cam) {
    this.theta = cam.theta;
    this.phi = cam.phi;
    this.radius = cam.radius;
    this.target = cam.target.slice();
    this.velTheta = 0;
    this.velPhi = 0;
    this.cinematic = false;
  }

  orbit(dx, dy) {
    const k = 0.005;
    this.theta -= dx * k;
    this.phi = clamp(this.phi - dy * k, this.minPhi, this.maxPhi);
    this.velTheta = -dx * k * 30;
    this.velPhi = -dy * k * 30;
    this.cinematic = false;
  }

  zoom(deltaY) {
    this.radius = clamp(this.radius * Math.exp(deltaY * 0.0012), this.minRadius, this.maxRadius);
  }

  update(dt, aspect) {
    if (this.cinematic) {
      this._cinemaTime += dt;
      this.theta += dt * 0.07;
      if (this.hasWaveFront) {
        const k = 1 - Math.exp(-dt * 1.2);
        this.target[0] = lerp(this.target[0], this.waveFront[0], k);
        this.target[1] = lerp(this.target[1], this.waveFront[1] + 0.6, k);
        this.target[2] = lerp(this.target[2], this.waveFront[2], k);
      }
      const desired = 21 + Math.sin(this._cinemaTime * 0.13) * 5;
      this.radius = lerp(this.radius, desired, 1 - Math.exp(-dt * 0.5));
    } else {
      this.theta += this.velTheta * dt;
      this.phi = clamp(this.phi + this.velPhi * dt, this.minPhi, this.maxPhi);
      const damp = Math.exp(-4 * dt);
      this.velTheta *= damp;
      this.velPhi *= damp;
    }

    const sp = Math.sin(this.phi), cp = Math.cos(this.phi);
    const eye = [
      this.target[0] + this.radius * sp * Math.sin(this.theta),
      this.target[1] + this.radius * cp,
      this.target[2] + this.radius * sp * Math.cos(this.theta),
    ];
    this.pos[0] = eye[0]; this.pos[1] = eye[1]; this.pos[2] = eye[2];
    m4lookAt(this.view, eye, this.target, [0, 1, 0]);
    m4perspective(this.proj, this.fov, aspect, 0.1, 300);
    m4mul(this.viewProj, this.proj, this.view);
    m4invert(this.invViewProj, this.viewProj);
  }

  // normalized device coords nx, ny in [-1, 1] -> world ray
  screenRay(nx, ny) {
    const near = m4transformPoint([0, 0, 0], this.invViewProj, [nx, ny, -1]);
    const far = m4transformPoint([0, 0, 0], this.invViewProj, [nx, ny, 1]);
    const dir = v3norm([0, 0, 0], [far[0] - near[0], far[1] - near[1], far[2] - near[2]]);
    return { origin: near, dir };
  }
}
