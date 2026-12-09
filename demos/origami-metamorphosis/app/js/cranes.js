// cranes.js — Crane Flock Awakening.
//
// 128 square washi sheets rest on a pristine floating lattice. A choreographed
// fold wave (crease by crease) transforms them into articulated cranes. On
// release they lift off into a sunlit 3D murmuration tornado: boid flocking
// (separation / alignment / cohesion) wrapped around a rising toroidal orbit
// that banks around the pointer.

import { clamp, lerp, smoothstep, norm3, cross3, dot3 } from './mathlib.js';
import { CRANE_COUNT, craneParts, STRIDE } from './kinematics.js';

const NCOLS = 16, NROWS = 8;
const SPACING = 1.18;
const LATTICE_Y = 3.4;

function makeCrane(i) {
  const col = i % NCOLS, row = (i / NCOLS) | 0;
  const x = (col - (NCOLS - 1) / 2) * SPACING;
  const z = (row - (NROWS - 1) / 2) * SPACING;
  return {
    i, col, row,
    home: [x, LATTICE_Y + Math.sin(col * 0.7 + row * 1.3) * 0.12, z],
    pos: [x, LATTICE_Y, z],
    vel: [0, 0, 0],
    prevVel: [0, 0, 0],
    yaw: (col * 0.35 + row * 0.21) % (Math.PI * 2),
    roll: 0,
    fold: 0,
    flapPhase: Math.random() * Math.PI * 2,
    seed: ((i * 37) % 101) / 101,
    orbitPhase: (i / CRANE_COUNT) * Math.PI * 2 + (i % 7) * 0.31,
    orbitH: 1.6 + ((i * 53) % 97) / 97 * 6.4,     // tornado height band
    orbitR: 0,                                     // computed from height
    scale: 0.72,
  };
}

export class Flock {
  constructor() {
    this.cranes = [];
    for (let i = 0; i < CRANE_COUNT; i++) this.cranes.push(makeCrane(i));
    this.released = false;
    this.t = 0;
    this.pointer = [0, LATTICE_Y, 0];
    this.pointerActive = 0;
    this.flapBoost = 0;
    this.swirlBoost = 0;
    this.launchT = 0;
    this._verts = new Float32Array(CRANE_COUNT * 48 * STRIDE);
    this._lines = [];
  }

  release() {
    if (this.released) return;
    this.released = true;
    this.launchT = this.t;
    for (const c of this.cranes) {
      const a = c.orbitPhase;
      c.vel[0] = Math.cos(a) * 1.6;
      c.vel[1] = 1.4 + Math.random() * 0.8;
      c.vel[2] = Math.sin(a) * 1.6;
    }
  }

  regroup() {
    this.released = false;
  }

  burst() {
    this.flapBoost = 1.6;
    this.swirlBoost = 1.3;
  }

  setPointer(p, active) {
    this.pointer = p;
    this.pointerActive = active ? 1 : 0;
  }

  update(dt, foldPhase, windStrength) {
    this.t += dt;
    const t = this.t;
    this.flapBoost *= Math.exp(-dt * 1.5);
    this.swirlBoost *= Math.exp(-dt * 0.9);

    const swirl = 0.85 + this.swirlBoost * 1.4;
    const px = this.pointer[0], py = this.pointer[1], pz = this.pointer[2];
    const pAct = this.pointerActive * (0.4 + windStrength);

    for (const c of this.cranes) {
      // ——— fold choreography ———
      if (!this.released) {
        const delay = (c.col / (NCOLS - 1)) * 0.5 + (c.row / (NROWS - 1)) * 0.5;
        const target = smoothstep(delay * 0.42, delay * 0.42 + 0.55, foldPhase * 1.42);
        c.fold += (target - c.fold) * Math.min(1, dt * 6);
        // rest on the lattice with a slow breath
        const bob = Math.sin(t * 0.8 + c.i * 0.37) * 0.06;
        c.pos[0] += (c.home[0] - c.pos[0]) * Math.min(1, dt * 3);
        c.pos[1] += (c.home[1] + bob - c.pos[1]) * Math.min(1, dt * 3);
        c.pos[2] += (c.home[2] - c.pos[2]) * Math.min(1, dt * 3);
        c.vel[0] = c.vel[1] = c.vel[2] = 0;
        c.flapPhase += dt * (1.2 + c.fold * 2.2);
      } else {
        c.fold += (1 - c.fold) * Math.min(1, dt * 3.2);

        // ——— boids: separation / alignment / cohesion ———
        let sx = 0, sy = 0, sz = 0;
        let ax = 0, ay = 0, az = 0;
        let cx = 0, cy = 0, cz = 0;
        let nA = 0, nC = 0;
        for (const o of this.cranes) {
          if (o === c) continue;
          const dx = o.pos[0] - c.pos[0];
          const dy = o.pos[1] - c.pos[1];
          const dz = o.pos[2] - c.pos[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 6.76) continue;               // 2.6 radius
          if (d2 < 0.81) {                        // separation < 0.9
            const d = Math.sqrt(d2) || 0.001;
            const f = (0.9 - d) * 3.2 / d;
            sx -= dx * f; sy -= dy * f; sz -= dz * f;
          }
          if (d2 < 4.84) {                       // alignment < 2.2
            ax += o.vel[0]; ay += o.vel[1]; az += o.vel[2]; nA++;
          }
          if (d2 < 9.0) {                        // cohesion < 3.0
            cx += o.pos[0]; cy += o.pos[1]; cz += o.pos[2]; nC++;
          }
        }
        if (nA) { ax = ax / nA - c.vel[0]; ay = ay / nA - c.vel[1]; az = az / nA - c.vel[2]; }
        if (nC) { cx = cx / nC - c.pos[0]; cy = cy / nC - c.pos[1]; cz = cz / nC - c.pos[2]; }

        // ——— tornado orbit target ———
        const h = c.orbitH + Math.sin(t * 0.55 + c.i * 0.8) * 0.5;
        const rad = 2.6 + h * 0.62;
        const th = c.orbitPhase + t * swirl * (1.15 - h * 0.045);
        const tx = Math.cos(th) * rad;
        const tz = Math.sin(th) * rad;
        const ty = h;
        let ox = (tx - c.pos[0]) * 1.35;
        let oy = (ty - c.pos[1]) * 1.1;
        let oz = (tz - c.pos[2]) * 1.35;

        // ——— pointer: parting core, gentle attracting shell ———
        let pfx = 0, pfy = 0, pfz = 0;
        if (pAct > 0.01) {
          const dx = c.pos[0] - px, dy = c.pos[1] - py, dz = c.pos[2] - pz;
          const d = Math.hypot(dx, dy, dz) || 0.001;
          if (d < 2.6) {
            const f = (2.6 - d) * 7.5 * pAct / d;
            pfx = dx * f; pfy = dy * f; pfz = dz * f;
          } else if (d < 5.5) {
            const f = 0.55 * pAct * (d - 2.6) / 2.9;
            pfx = -dx * f; pfy = -dy * f; pfz = -dz * f;
          }
        }

        const launch = smoothstep(0, 1.6, t - this.launchT);
        c.vel[0] += (sx * 1.0 + ax * 0.55 + cx * 0.28 + ox * launch + pfx) * dt;
        c.vel[1] += (sy * 1.0 + ay * 0.55 + cy * 0.28 + oy * launch + pfy) * dt;
        c.vel[2] += (sz * 1.0 + az * 0.55 + cz * 0.28 + oz * launch + pfz) * dt;

        // speed limit + minimum glide speed
        const sp = Math.hypot(c.vel[0], c.vel[1], c.vel[2]);
        const maxSp = 4.6 + this.swirlBoost * 2.2;
        if (sp > maxSp) { const k = maxSp / sp; c.vel[0] *= k; c.vel[1] *= k; c.vel[2] *= k; }
        if (sp < 1.2 && sp > 0.001) { const k = 1.2 / sp; c.vel[0] *= k; c.vel[1] *= k; c.vel[2] *= k; }

        c.pos[0] += c.vel[0] * dt;
        c.pos[1] += c.vel[1] * dt;
        c.pos[2] += c.vel[2] * dt;
        if (c.pos[1] < 0.55) { c.pos[1] = 0.55; c.vel[1] = Math.abs(c.vel[1]) * 0.5 + 0.4; }

        // wingbeat: faster when banking hard / boosted
        const turn = Math.hypot(
          c.vel[0] - c.prevVel[0], c.vel[1] - c.prevVel[1], c.vel[2] - c.prevVel[2]);
        c.flapPhase += dt * (5.5 + sp * 1.4 + turn * 2.0 + this.flapBoost * 9.0);

        // banking roll from lateral acceleration
        const fx = c.vel[0] / (sp || 1), fy = c.vel[1] / (sp || 1), fz = c.vel[2] / (sp || 1);
        const lat = (c.vel[0] - c.prevVel[0]) * -fz + (c.vel[2] - c.prevVel[2]) * fx;
        const targetRoll = clamp(lat * 0.55, -0.95, 0.95);
        c.roll += (targetRoll - c.roll) * Math.min(1, dt * 4);
      }
      c.prevVel[0] = c.vel[0]; c.prevVel[1] = c.vel[1]; c.prevVel[2] = c.vel[2];
    }
  }

  // World-space crane geometry. Returns vertex count.
  build(out) {
    let o = 0;
    const V = this._verts;
    for (const c of this.cranes) {
      // orientation basis
      let fx, fy, fz;
      const sp = Math.hypot(c.vel[0], c.vel[1], c.vel[2]);
      if (sp > 0.05) { fx = c.vel[0] / sp; fy = c.vel[1] / sp; fz = c.vel[2] / sp; }
      else { fx = Math.cos(c.yaw); fy = 0; fz = Math.sin(c.yaw); }
      // up: world Y orthogonalized against forward
      let ux = -fx * fy, uy = 1 - fy * fy, uz = -fz * fy;
      const ul = Math.hypot(ux, uy, uz);
      if (ul < 0.001) { ux = 0; uy = 0; uz = 1; }
      else { ux /= ul; uy /= ul; uz /= ul; }
      // right = forward × up
      let rx = fy * uz - fz * uy;
      let ry = fz * ux - fx * uz;
      let rz = fx * uy - fy * ux;
      // apply banking roll about forward
      if (Math.abs(c.roll) > 0.001) {
        const cr = Math.cos(c.roll), sr = Math.sin(c.roll);
        const d = ux * fx + uy * fy + uz * fz;
        const nx2 = uy * fz - uz * fy, ny2 = uz * fx - ux * fz, nz2 = ux * fy - uy * fx;
        const u2x = ux * cr + nx2 * sr + fx * d * (1 - cr);
        const u2y = uy * cr + ny2 * sr + fy * d * (1 - cr);
        const u2z = uz * cr + nz2 * sr + fz * d * (1 - cr);
        ux = u2x; uy = u2y; uz = u2z;
        const d2 = rx * fx + ry * fy + rz * fz;
        const n2x = uy * fz - uz * fy, n2y = uz * fx - ux * fz, n2z = ux * fy - uy * fx;
        rx = rx * cr + n2x * sr + fx * d2 * (1 - cr);
        ry = ry * cr + n2y * sr + fy * d2 * (1 - cr);
        rz = rz * cr + n2z * sr + fz * d2 * (1 - cr);
      }

      const flap = this.released
        ? Math.sin(c.flapPhase) * (0.75 + this.flapBoost * 0.5)
        : Math.sin(c.flapPhase) * 0.18 * c.fold;
      const parts = craneParts(c.fold, flap, c.seed);
      const s = c.scale;

      for (const part of parts) {
        const v = part.v;
        for (let k = 0; k < v.length; k += 9) {
          // triangle vertices (local)
          const x0 = v[k], y0 = v[k + 1], z0 = v[k + 2];
          const x1 = v[k + 3], y1 = v[k + 4], z1 = v[k + 5];
          const x2 = v[k + 6], y2 = v[k + 7], z2 = v[k + 8];
          // local normal
          const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
          const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
          let nx = e1y * e2z - e1z * e2y;
          let ny = e1z * e2x - e1x * e2z;
          let nz = e1x * e2y - e1y * e2x;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          // world normal via basis
          const wnx = nx * fx + ny * ux + nz * rx;
          const wny = nx * fy + ny * uy + nz * ry;
          const wnz = nx * fz + ny * uz + nz * rz;
          // three vertices
          const put = (lx, ly, lz) => {
            V[o++] = c.pos[0] + s * (lx * fx + ly * ux + lz * rx);
            V[o++] = c.pos[1] + s * (lx * fy + ly * uy + lz * ry);
            V[o++] = c.pos[2] + s * (lx * fz + ly * uz + lz * rz);
            V[o++] = wnx; V[o++] = wny; V[o++] = wnz;
            V[o++] = c.seed; V[o++] = part.tint; V[o++] = part.glow; V[o++] = 0;
          };
          put(x0, y0, z0); put(x1, y1, z1); put(x2, y2, z2);
        }
      }
    }
    out.set(V.subarray(0, o));
    return o / STRIDE;
  }

  // Blueprint: each lattice sheet's crease pattern — diagonals (mountain)
  // and mid-lines (valley) of the original square.
  buildLines(out) {
    out.length = 0;
    const M = [0.80, 0.16, 0.10], Vc = [0.13, 0.30, 0.78];
    const w = 0.5 * 1.0; // sheet half-diagonal in local units
    for (const c of this.cranes) {
      const vis = 1 - c.fold; // crease pattern fades as the crane completes
      if (vis < 0.03) continue;
      // sheet lies in local X-Z plane; corners at (±w,0,0),(0,0,±w) rotated by yaw
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      const pt = (lx, lz) => [
        c.pos[0] + lx * cy + lz * sy,
        c.pos[1] + 0.012,
        c.pos[2] - lx * sy + lz * cy,
      ];
      const A = pt(w, 0), B = pt(0, w), C = pt(-w, 0), D = pt(0, -w);
      const line = (p, q, mountain) => {
        const col = mountain ? M : Vc;
        out.push(p[0], p[1], p[2], col[0], col[1], col[2], mountain ? 1 : 0);
        out.push(q[0], q[1], q[2], col[0], col[1], col[2], mountain ? 1 : 0);
      };
      line(A, C, true);   // diagonal 1 — mountain
      line(B, D, true);   // diagonal 2 — mountain
      line(pt(w * 0.5, 0), pt(-w * 0.5, 0), false); // mid-line — valley
      line(pt(0, w * 0.5), pt(0, -w * 0.5), false); // mid-line — valley
    }
  }
}