// particles.js — CPU particle system rendered as additive points.
// Sparkles for domino falls, shard bursts, shockwave rings and launch puffs.

export class Particles {
  constructor(max = 8192) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.grav = new Float32Array(max);
  }

  clear() { this.count = 0; }

  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a, gravity = 9) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    this.grav[i] = gravity;
  }

  burst(x, y, z, n, speed, life, size, r, g, b, a, gravity = 9) {
    for (let i = 0; i < n; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.spawn(
        x, y, z,
        Math.sin(phi) * Math.cos(theta) * sp,
        Math.abs(Math.cos(phi)) * sp * 0.8 + speed * 0.25,
        Math.sin(phi) * Math.sin(theta) * sp,
        life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8),
        r, g, b, a, gravity,
      );
    }
  }

  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap with last
        const last = --this.count;
        if (i !== last) {
          this.pos[i * 3] = this.pos[last * 3]; this.pos[i * 3 + 1] = this.pos[last * 3 + 1]; this.pos[i * 3 + 2] = this.pos[last * 3 + 2];
          this.vel[i * 3] = this.vel[last * 3]; this.vel[i * 3 + 1] = this.vel[last * 3 + 1]; this.vel[i * 3 + 2] = this.vel[last * 3 + 2];
          this.life[i] = this.life[last]; this.maxLife[i] = this.maxLife[last];
          this.size[i] = this.size[last];
          this.col[i * 4] = this.col[last * 4]; this.col[i * 4 + 1] = this.col[last * 4 + 1];
          this.col[i * 4 + 2] = this.col[last * 4 + 2]; this.col[i * 4 + 3] = this.col[last * 4 + 3];
          this.grav[i] = this.grav[last];
        }
        continue;
      }
      const drag = Math.exp(-1.2 * dt);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.3;
      }
      i++;
    }
  }

  // interleaved pos(3), color(4), size(1) into renderer array
  writeInto(arr, n) {
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      arr[o] = this.pos[i * 3];
      arr[o + 1] = this.pos[i * 3 + 1];
      arr[o + 2] = this.pos[i * 3 + 2];
      const fade = Math.max(0, this.life[i] / this.maxLife[i]);
      arr[o + 3] = this.col[i * 4];
      arr[o + 4] = this.col[i * 4 + 1];
      arr[o + 5] = this.col[i * 4 + 2];
      arr[o + 6] = this.col[i * 4 + 3] * fade * fade;
      arr[o + 7] = this.size[i] * (0.5 + fade * 0.5);
    }
  }
}
