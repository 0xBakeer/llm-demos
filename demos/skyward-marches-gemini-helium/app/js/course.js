// Playable optional Dragon Courier Run through 8 luminous gold sky hoops
// sweeping past the Cloudspan Viaduct, around Highspire Citadel & back to open sky.
// Emits colored voxel streamer bursts on every gate passage and a celebratory finale.

import { VoxelGrid, meshVoxelGrid } from './voxel.js';
import { MAT } from './palette.js';
import { mulberry32, v3Dist, wrapAngle } from './math.js';

// Generous sky-ring course aligned straight ahead of dragon launch [-48, 39, 134]!
export const COURIER_GATES = [
  { pos: [-34, 38, 86], yaw: 0.25, radius: 13.0 },   // 1: straight ahead from launch!
  { pos: [-72, 34, 48], yaw: -0.65, radius: 13.0 },  // 2: sweep past Cloudspan east arches
  { pos: [-102, 36, -16], yaw: 0.15, radius: 13.0 }, // 3: rise north of the viaduct watchtowers
  { pos: [-122, 54, -68], yaw: 0.92, radius: 13.5 }, // 4: arc over Westmarch ridge
  { pos: [-44, 68, -94], yaw: 1.55, radius: 13.5 },  // 5: soar behind Highspire's Crown Spire
  { pos: [48, 56, -54], yaw: 2.38, radius: 13.5 },   // 6: sweep down the eastern castle flank
  { pos: [66, 36, 18], yaw: -2.92, radius: 13.5 },   // 7: bank past Bellgate & Cloudfall
  { pos: [18, 40, 82], yaw: -2.18, radius: 14.0 },   // 8: grand finish arch in open sky!
];

export function buildCourierAssets() {
  // Luminous gold octagonal voxel sky-hoop (oriented in XY plane facing +Z/-Z)
  const r = 13.0;
  const size = 34;
  const c = 17;
  const g = new VoxelGrid(size, size, 6, -c, -c, -3, 1.0);
  for (let dy = -15; dy <= 15; dy++) {
    for (let dx = -15; dx <= 15; dx++) {
      const d = Math.hypot(dx, dy);
      if (d >= r - 1.2 && d <= r + 1.0) {
        const isGem = (Math.abs(dx) <= 1 || Math.abs(dy) <= 1);
        g.set(c + dx, c + dy, 2, isGem ? MAT.BEACON_GOLD : MAT.GOLD);
        g.set(c + dx, c + dy, 3, isGem ? MAT.CRYSTAL_CYAN : MAT.BRASS);
      }
    }
  }
  const hoop = meshVoxelGrid(g, true).opaque;

  // 5 bright colored voxel streamer cubes (gold, crimson, emerald, cyan, saffron)
  const mats = [MAT.GOLD, MAT.BANNER_RED, MAT.DRAGON_EMERALD, MAT.CRYSTAL_CYAN, MAT.BANNER_SAFFRON];
  const cubes = mats.map((m) => {
    const sg = new VoxelGrid(3, 3, 3, -1, -1, -1, 0.72);
    sg.set(1, 1, 1, m);
    return meshVoxelGrid(sg, true).opaque;
  });

  return { hoop, hoopOrigin: [-c, -c, -3], cubes, cubeOrigin: [-0.72, -0.72, -0.72] };
}

export class CourierRun {
  constructor() {
    this.active = false;
    this.finished = false;
    this.index = 0;
    this.elapsed = 0;
    this.bestTime = null;
    this.gateFlash = new Array(COURIER_GATES.length).fill(0); // >0 = expanding fade anim
    this.streamers = []; // { x,y,z, vx,vy,vz, col, age, life, spin, scale }
    this.rng = mulberry32(314159);
    this.onChange = null;
    this.onComplete = null;
  }

  start() {
    this.active = true;
    this.finished = false;
    this.index = 0;
    this.elapsed = 0;
    this.gateFlash.fill(0);
    this.streamers = [];
    if (this.onChange) this.onChange();
  }

  stop() {
    this.active = false;
    this.finished = false;
    this.index = 0;
    this.elapsed = 0;
    this.gateFlash.fill(0);
    this.streamers = [];
    if (this.onChange) this.onChange();
  }

  spawnStreamers(origin, count, speedScale = 1.0) {
    const palette = [
      [0.98, 0.80, 0.25], // gold
      [0.88, 0.26, 0.24], // crimson
      [0.24, 0.88, 0.58], // emerald
      [0.32, 0.90, 0.98], // cyan
      [0.98, 0.56, 0.22], // saffron
    ];
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const elev = (this.rng() - 0.15) * 1.4;
      const sp = (18 + this.rng() * 34) * speedScale;
      const c = palette[i % palette.length];
      this.streamers.push({
        x: origin[0] + (this.rng() - 0.5) * 10,
        y: origin[1] + (this.rng() - 0.5) * 10,
        z: origin[2] + (this.rng() - 0.5) * 10,
        vx: Math.cos(a) * Math.cos(elev) * sp,
        vy: Math.sin(elev) * sp + 12,
        vz: Math.sin(a) * Math.cos(elev) * sp,
        col: c,
        colIdx: i % palette.length,
        age: 0,
        life: 1.6 + this.rng() * 1.4,
        spin: (this.rng() - 0.5) * 8,
        scale: 0.9 + this.rng() * 1.1,
      });
    }
  }

  // Returns subtle screen-space bearing angle (rad) to next hoop relative to dragon heading
  getCueAngle(dragon) {
    if (!this.active || this.finished || this.index >= COURIER_GATES.length) return null;
    const g = COURIER_GATES[this.index].pos;
    const dx = g[0] - dragon.pos[0];
    const dy = g[1] - dragon.pos[1];
    const dz = g[2] - dragon.pos[2];
    const dist = Math.hypot(dx, dy, dz);
    const targetYaw = Math.atan2(dx, -dz);
    const relYaw = wrapAngle(targetYaw - dragon.yaw);
    const pitchDiff = Math.atan2(dy, Math.hypot(dx, dz) || 1) - dragon.pitch;
    return { relYaw, pitchDiff, dist };
  }

  update(dt, dragonPos) {
    if (!this.active) return;

    for (let i = 0; i < this.gateFlash.length; i++) {
      if (this.gateFlash[i] > 0) this.gateFlash[i] = Math.max(0, this.gateFlash[i] - dt * 1.4);
    }

    // Streamer physics (fluttering colored voxel burst!)
    for (let i = this.streamers.length - 1; i >= 0; i--) {
      const s = this.streamers[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.streamers.splice(i, 1);
        continue;
      }
      s.vy -= 14 * dt; // light confetti gravity
      s.vx *= 0.985;
      s.vz *= 0.985;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
    }

    if (this.finished) return;
    this.elapsed += dt;

    // Check generous gate passage radius (17m around hoop center)
    const cur = COURIER_GATES[this.index];
    if (cur && v3Dist(dragonPos, cur.pos) <= cur.radius + 4.5) {
      this.gateFlash[this.index] = 1.0;
      this.spawnStreamers(cur.pos, 32, 1.0);
      this.index++;
      if (this.index >= COURIER_GATES.length) {
        this.finished = true;
        if (this.bestTime === null || this.elapsed < this.bestTime) {
          this.bestTime = this.elapsed;
        }
        // Grand celebration streamer burst around dragon!
        this.spawnStreamers(dragonPos, 92, 1.35);
        if (this.onComplete) this.onComplete(this.elapsed);
      }
      if (this.onChange) this.onChange();
    }
  }
}
