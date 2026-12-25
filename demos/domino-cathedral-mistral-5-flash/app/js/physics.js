// physics.js — custom real-time rigid-body-ish simulation:
// constrained domino toppling (pivot-edge dynamics + impulse transfer), free 6DOF
// tumbling bodies, steel spheres, swinging pendulums, spring levers, crystal pillars,
// shards and sparkle particles. No external libraries.

import { V, Q, clamp, lerp } from './math.js';

export const MAT = {
  IVORY: 0, GOLD: 1, COBALT: 2, RUBY: 3, EMERALD: 4, OBSIDIAN: 5, STEEL: 6,
};

const FIXED_DT = 1 / 120;
const LEVER_TQ = 0.35;
let nextId = 1;

// World transform of a domino in pivot mode (theta = tilt about its front base edge).
export function dominoTransform(d, theta) {
  const th = theta === undefined ? d.theta : theta;
  const q0 = Q.fromYaw(d.yaw);
  const q = Q.mul(q0, Q.fromAxisAngle([1, 0, 0], th));
  const pivot = V.add(d.anchor, Q.rotate(q0, [0, 0, d.d / 2]));
  const center = V.add(pivot, Q.rotate(q, [0, d.h / 2, -d.d / 2]));
  return { pos: center, quat: q, pivot, q0 };
}

function rayOBB(origin, dir, center, quat, half) {
  const cq = Q.conj(quat);
  const o = Q.rotate(cq, V.sub(origin, center));
  const d = Q.rotate(cq, dir);
  let tmin = -1e9;
  let tmax = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (Math.abs(o[i]) > half[i]) return null;
    } else {
      let t1 = (-half[i] - o[i]) / d[i];
      let t2 = (half[i] - o[i]) / d[i];
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  const t = tmin > 0 ? tmin : tmax;
  return t > 0 ? t : null;
}

export class World {
  constructor() {
    this.dominoes = [];
    this.spheres = [];
    this.pendulums = [];
    this.levers = [];
    this.pillars = [];
    this.shards = [];
    this.particles = [];
    this.events = [];
    this.scene = null;
    this.time = 0;
    this.gravity = 9.81;
    this.chainSpeed = 1;
    this.accumulator = 0;
    this.recentFalls = [];
    this.lastDrawnIndex = -1;
    this.drawnCount = 0;
    this.burstZones = [];
  }

  load(scene) {
    this.scene = scene;
    this.dominoes = [];
    this.spheres = [];
    this.pendulums = [];
    this.levers = [];
    this.pillars = [];
    this.shards = [];
    this.particles = [];
    this.events = [];
    this.recentFalls = [];
    this.time = 0;
    this.accumulator = 0;
    this.lastDrawnIndex = -1;
    this.drawnCount = 0;
    nextId = 1;
    for (const spec of scene.dominoSpecs) {
      this.addDomino(spec.x, spec.z, spec.yaw, spec);
    }
    this.buildNeighbors();
    for (const s of scene.spheres || []) {
      const sp = this.makeSphere(s.pos, s.vel || [0, 0, 0], s.radius || 0.22, {
        home: s.pos, respawn: !!s.respawn, mat: s.mat === undefined ? MAT.STEEL : s.mat,
      });
      this.spheres.push(sp);
    }
    for (const p of scene.pendulums || []) {
      this.pendulums.push({
        anchor: [...p.anchor], length: p.length, dir: V.norm([p.dir[0], 0, p.dir[2]]),
        angle: p.angle0 || 0.12, angle0: p.angle0 || 0.12, omega: 0, bobR: p.bobR || 0.26,
        mat: p.mat === undefined ? MAT.STEEL : p.mat,
      });
    }
    for (const l of scene.levers || []) {
      this.levers.push({
        pos: [...l.pos], dir: V.norm([l.dir[0], 0, l.dir[1]]), angle: l.angle0 || 0, omega: 0,
        length: l.length, width: l.width || 1.2, thick: l.thick || 0.12, mass: l.mass || 3,
        maxAngle: l.maxAngle || 0.35, springK: l.springK || 0, springRest: l.springRest || 0,
        counterWeight: l.counterWeight || null, triggerR: l.triggerR || 0, triggered: false,
        triggerImpulse: l.triggerImpulse || 5.5,
        launchVY: l.launchVY || 0, launchVF: l.launchVF || 0, launched: false,
        rebuilding: false, rebuildT: 0, rebuildFrom: 0,
      });
    }
    for (const p of scene.pillars || []) {
      this.pillars.push({
        pos: [...p.pos], radius: p.radius || 0.32, height: p.height || 2.2,
        mat: p.mat === undefined ? MAT.RUBY : p.mat, state: 'standing', scale: 1, rebuildT: 0,
      });
    }
    this.burstZones = (scene.burstZones || []).map((z) => ({ ...z, fired: false }));
  }

  heightAt(x, z) {
    return this.scene ? this.scene.heightAt(x, z) : 0;
  }

  // ---------- construction ----------
  addDomino(x, z, yaw, opts = {}) {
    const w = opts.w || 0.44;
    const h = opts.h || 1.1;
    const d = opts.d || 0.17;
    const y = opts.y !== undefined ? opts.y : this.heightAt(x, z);
    const dom = {
      id: nextId++,
      anchor: [x, y, z],
      yaw,
      fallDir: [Math.sin(yaw), 0, Math.cos(yaw)],
      w, h, d,
      mat: opts.mat || 0,
      theta: 0,
      omega: 0,
      state: 'standing',
      contacts: new Set(),
      neighbors: [],
      mass: w * h * d * 2.2,
      fallTime: -1,
      glow: 0,
      free: null,
      rebuild: null,
      renderOverride: null,
      drawn: false,
    };
    this.dominoes.push(dom);
    return dom;
  }

  buildNeighbors() {
    const ds = this.dominoes;
    for (let i = 0; i < ds.length; i++) {
      for (let j = i + 1; j < ds.length; j++) {
        const a = ds[i];
        const b = ds[j];
        const dx = a.anchor[0] - b.anchor[0];
        const dz = a.anchor[2] - b.anchor[2];
        const dy = Math.abs(a.anchor[1] - b.anchor[1]);
        const reach = Math.max(a.h, b.h) * 1.45;
        if (dx * dx + dz * dz < reach * reach && dy < 1.2) {
          if (a.neighbors.length < 16) a.neighbors.push(j);
          if (b.neighbors.length < 16) b.neighbors.push(i);
        }
      }
    }
  }

  linkNearby(index) {
    const d = this.dominoes[index];
    for (let j = 0; j < this.dominoes.length; j++) {
      if (j === index) continue;
      const o = this.dominoes[j];
      if (o.state !== 'standing') continue;
      const dx = o.anchor[0] - d.anchor[0];
      const dz = o.anchor[2] - d.anchor[2];
      const dist = Math.hypot(dx, dz);
      if (dist > d.h * 1.4 || dist < 1e-4) continue;
      const fwd = (dx * d.fallDir[0] + dz * d.fallDir[2]) / dist;
      if (fwd > 0.2 && d.neighbors.length < 16) d.neighbors.push(j);
      const bwd = (-dx * o.fallDir[0] - dz * o.fallDir[2]) / dist;
      if (bwd > 0.2 && o.neighbors.length < 16) o.neighbors.push(index);
    }
  }

  addDrawnDomino(x, z, dx, dz) {
    if (this.drawnCount >= 260) return null;
    const len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx / len, dz / len);
    const mats = [MAT.GOLD, MAT.IVORY, MAT.COBALT, MAT.RUBY, MAT.EMERALD];
    const mat = mats[this.drawnCount % mats.length];
    const d = this.addDomino(x, z, yaw, { mat });
    d.drawn = true;
    const index = this.dominoes.length - 1;
    this.drawnCount++;
    if (this.lastDrawnIndex >= 0) {
      const p = this.dominoes[this.lastDrawnIndex];
      const dist = Math.hypot(d.anchor[0] - p.anchor[0], d.anchor[2] - p.anchor[2]);
      if (dist < d.h * 1.6 && p.neighbors.length < 16 && d.neighbors.length < 16) {
        p.neighbors.push(index);
        d.neighbors.push(this.lastDrawnIndex);
      }
    }
    this.linkNearby(index);
    this.lastDrawnIndex = index;
    return d;
  }

  makeSphere(pos, vel, radius, opts = {}) {
    return {
      pos: [...pos], vel: [...vel], radius,
      quat: Q.ident(), angVel: [0, 0, 0],
      mat: opts.mat === undefined ? MAT.STEEL : opts.mat,
      mass: opts.mass || 2.5,
      home: opts.home ? [...opts.home] : null,
      respawn: !!opts.respawn,
      player: !!opts.player,
      state: 'active', life: 0, scale: 1,
    };
  }

  spawnSphere(pos, vel, opts = {}) {
    const players = this.spheres.filter((s) => s.player && s.state === 'active');
    if (players.length >= 8) {
      const oldest = players[0];
      oldest.state = 'fade';
      oldest.life = 0;
      oldest.respawn = false;
    }
    const s = this.makeSphere(pos, vel, opts.radius || 0.2, opts);
    s.player = true;
    this.spheres.push(s);
    return s;
  }

  // ---------- simulation ----------
  step(dt) {
    this.time += dt;
    this.accumulator += dt;
    let n = 0;
    while (this.accumulator >= FIXED_DT && n < 6) {
      this.substep(FIXED_DT);
      this.accumulator -= FIXED_DT;
      n++;
    }
    if (n >= 6) this.accumulator = 0;
  }

  substep(h) {
    this.updateDominoes(h);
    this.updateSpheres(h);
    this.updatePendulums(h);
    this.updateLevers(h);
    this.updatePillars(h);
    this.updateShards(h);
    this.updateParticles(h);
    this.updateRebuilds(h);
  }

  updateDominoes(h) {
    const g = this.gravity;
    for (const d of this.dominoes) {
      if (d.state === 'rebuilding' || d.state === 'gone' || d.state === 'fallenFree') continue;
      if (d.state === 'fallen') {
        d.glow = Math.min(1, d.glow + h * 2.5);
        continue;
      }
      if (d.state === 'free') {
        this.stepFreeDomino(d, h);
        continue;
      }
      // pivot-mode dynamics (standing / falling / fallen)
      const I = (d.mass * (d.h * d.h + d.d * d.d)) / 3;
      const torque = d.mass * g * ((d.h / 2) * Math.sin(d.theta) - (d.d / 2) * Math.cos(d.theta));
      d.omega += (torque / I) * h;
      d.omega *= Math.exp(-0.55 * h);
      d.theta += d.omega * h;
      if (d.theta <= 0) {
        d.theta = 0;
        if (d.omega < -0.4) d.omega = -d.omega * 0.22;
        else d.omega = 0;
        if (d.state === 'falling') d.state = 'standing';
      }
      if (d.theta > 0.02 && d.state === 'standing') d.state = 'falling';
      const maxTheta = Math.PI / 2;
      if (d.theta >= maxTheta) {
        const tr = dominoTransform(d);
        const gh = this.heightAt(tr.pos[0], tr.pos[2]);
        if (gh > d.anchor[1] - 0.3) {
          d.theta = maxTheta;
          if (Math.abs(d.omega) > 1.1) {
            d.omega = -d.omega * 0.2;
            this.events.push({ t: 'clack', x: tr.pos[0], y: d.anchor[1] + 0.1, z: tr.pos[2], s: Math.min(1, Math.abs(d.omega) * 0.3 + 0.2), m: d.mat });
          } else {
            d.omega = 0;
            if (d.state !== 'fallen') {
              d.state = 'fallen';
              this.onDominoFallen(d);
            }
          }
        } else {
          this.dominoToFree(d, tr);
          continue;
        }
      }
      if (d.state === 'falling' && d.theta > 0.12) {
        const tr = dominoTransform(d);
        const gh = this.heightAt(tr.pos[0], tr.pos[2]);
        if (gh < d.anchor[1] - 0.28) {
          this.dominoToFree(d, tr);
          continue;
        }
      }
      if (d.omega > 0.15 && d.theta > 0.04) this.dominoContacts(d);
      if (d.state === 'falling' && d.theta > 0.25) this.dominoHitsPillars(d);
    }
  }

  dominoContacts(d) {
    for (const j of d.neighbors) {
      const o = this.dominoes[j];
      if (!o || (o.state !== 'standing' && o.state !== 'falling')) continue;
      const dx = o.anchor[0] - d.anchor[0];
      const dz = o.anchor[2] - d.anchor[2];
      const dist = Math.hypot(dx, dz);
      if (dist > d.h * 1.35 || dist < 1e-5) continue;
      const dirDot = (dx * d.fallDir[0] + dz * d.fallDir[2]) / dist;
      if (dirDot < 0.35) continue;
      if (Math.abs(o.anchor[1] - d.anchor[1]) > d.h * 0.55) continue;
      const gap = dist - d.d / 2 - o.d / 2;
      const touch = Math.asin(clamp(gap / d.h, 0, 0.96));
      if (d.theta >= touch) {
        if (!d.contacts.has(o.id)) {
          d.contacts.add(o.id);
          const transfer = 0.92 * this.chainSpeed * Math.pow(d.mass / o.mass, 0.25);
          o.omega += d.omega * transfer;
          if (o.state === 'standing') {
            o.state = 'falling';
            o.theta = Math.max(o.theta, 0.012);
          }
          d.omega *= 0.52;
          this.events.push({
            t: 'clack',
            x: (d.anchor[0] + o.anchor[0]) / 2,
            y: Math.max(d.anchor[1], o.anchor[1]) + d.h * 0.55,
            z: (d.anchor[2] + o.anchor[2]) / 2,
            s: Math.min(1, Math.abs(d.omega) * 0.22 + 0.22),
            m: o.mat,
          });
        }
      } else if (d.theta < touch - 0.08) {
        d.contacts.delete(o.id);
      }
    }
  }

  dominoHitsPillars(d) {
    for (const p of this.pillars) {
      if (p.state !== 'standing') continue;
      const dx = p.pos[0] - d.anchor[0];
      const dz = p.pos[2] - d.anchor[2];
      const dist = Math.hypot(dx, dz);
      if (dist > d.h * 0.95 + p.radius || dist < 1e-5) continue;
      const pTop = p.pos[1] + p.height * (p.scale || 1);
      if (pTop < d.anchor[1] + 0.1 || p.pos[1] > d.anchor[1] + d.h) continue;
      const dirDot = (dx * d.fallDir[0] + dz * d.fallDir[2]) / dist;
      if (dirDot < 0.2) continue;
      const touch = Math.asin(clamp((dist - p.radius - d.d / 2) / d.h, 0, 0.95));
      if (d.theta > touch) {
        this.shatterPillar(p);
        d.omega *= 0.7;
      }
    }
  }

  dominoToFree(d, tr) {
    const axis = Q.rotate(tr.q0, [1, 0, 0]);
    const r = V.sub(tr.pos, tr.pivot);
    const vel = V.cross(V.scale(axis, d.omega), r);
    d.state = 'free';
    d.free = {
      pos: [...tr.pos],
      vel: [vel[0], vel[1], vel[2]],
      quat: [...tr.quat],
      angVel: V.scale(axis, d.omega),
      rest: 0,
    };
    this.events.push({ t: 'clack', x: tr.pos[0], y: tr.pos[1], z: tr.pos[2], s: 0.45, m: d.mat });
  }

  boxExtentY(quat, hx, hy, hz) {
    const m = Q.toMat3(quat);
    return Math.abs(m[3]) * hx + Math.abs(m[4]) * hy + Math.abs(m[5]) * hz;
  }

  stepFreeDomino(d, h) {
    const f = d.free;
    const g = this.gravity;
    f.vel[1] -= g * h;
    f.pos = V.add(f.pos, V.scale(f.vel, h));
    f.quat = Q.integrate(f.quat, f.angVel, h);
    const gh = this.heightAt(f.pos[0], f.pos[2]);
    const e = this.boxExtentY(f.quat, d.w / 2, d.h / 2, d.d / 2);
    const lowest = f.pos[1] - e;
    if (lowest < gh) {
      f.pos[1] += gh - lowest;
      if (f.vel[1] < 0) {
        const impact = -f.vel[1];
        f.vel[1] = impact * 0.28;
        if (impact > 1.4) {
          this.events.push({ t: 'clack', x: f.pos[0], y: gh + 0.1, z: f.pos[2], s: Math.min(1, impact * 0.18), m: d.mat });
        }
        const vh = Math.hypot(f.vel[0], f.vel[2]);
        if (vh > 0.02) {
          const axis = V.norm(V.cross([0, 1, 0], [f.vel[0], 0, f.vel[2]]));
          f.angVel = V.add(f.angVel, V.scale(axis, vh * 1.5));
          f.vel[0] *= 0.72;
          f.vel[2] *= 0.72;
        }
        f.angVel = V.scale(f.angVel, 0.82);
      }
      const speed = V.len(f.vel) + V.len(f.angVel) * 0.25;
      if (speed < 0.4) {
        f.rest += h;
        if (f.rest > 0.35) {
          f.vel = [0, 0, 0];
          f.angVel = [0, 0, 0];
          d.state = 'fallenFree';
          this.onDominoFallen(d);
        }
      } else {
        f.rest = 0;
      }
    }
    if (f.pos[1] < -25) {
      d.state = 'gone';
      return;
    }
    this.freeHitsDominoes(d);
    this.freeHitsPillars(d);
  }

  freeHitsDominoes(d) {
    const f = d.free;
    const speed = V.len(f.vel);
    if (speed < 0.7) return;
    for (const o of this.dominoes) {
      if (o === d || (o.state !== 'standing' && o.state !== 'falling')) continue;
      const dx = o.anchor[0] - f.pos[0];
      const dz = o.anchor[2] - f.pos[2];
      const distH = Math.hypot(dx, dz);
      if (distH > 1.1 || distH < 1e-5) continue;
      const oTop = o.anchor[1] + o.h;
      if (f.pos[1] - 0.35 > oTop || f.pos[1] + 0.35 < o.anchor[1]) continue;
      if (distH < 0.34 + o.d / 2 + 0.12) {
        const dirDot = (dx * o.fallDir[0] + dz * o.fallDir[2]) / distH;
        if (speed > 4.5 && o.state === 'standing') {
          o.theta = Math.max(o.theta, 0.08);
          o.omega = speed * 0.4;
          this.dominoToFree(o, dominoTransform(o));
        } else {
          o.omega += speed * 0.85 * (dirDot >= 0 ? 1 : -0.3);
          if (o.state === 'standing') {
            o.state = 'falling';
            o.theta = Math.max(o.theta, 0.02);
          }
        }
        f.vel = V.scale(f.vel, 0.55);
        this.events.push({ t: 'clack', x: f.pos[0], y: f.pos[1], z: f.pos[2], s: Math.min(1, speed * 0.15), m: o.mat });
        return;
      }
    }
  }

  freeHitsPillars(d) {
    const f = d.free;
    const speed = V.len(f.vel);
    if (speed < 1.6) return;
    for (const p of this.pillars) {
      if (p.state !== 'standing') continue;
      const dx = f.pos[0] - p.pos[0];
      const dz = f.pos[2] - p.pos[2];
      if (Math.hypot(dx, dz) < p.radius + 0.3 &&
          f.pos[1] > p.pos[1] - 0.2 && f.pos[1] < p.pos[1] + p.height + 0.2) {
        this.shatterPillar(p);
        f.vel = V.scale(f.vel, 0.5);
        return;
      }
    }
  }

  // ---------- spheres ----------
  updateSpheres(h) {
    const g = this.gravity;
    for (let i = this.spheres.length - 1; i >= 0; i--) {
      const s = this.spheres[i];
      if (s.state === 'fade') {
        s.life += h;
        s.scale = Math.max(0, 1 - s.life / 0.5);
        if (s.life >= 0.5) {
          if (s.respawn && s.home) {
            const leverBusy = this.levers.some((L) => L.rebuilding);
            if (leverBusy) {
              s.life = 0.5;
              s.scale = 0;
              continue;
            }
            s.pos = [...s.home];
            s.vel = [0, 0, 0];
            s.quat = Q.ident();
            s.angVel = [0, 0, 0];
            s.state = 'active';
            s.scale = 1;
            s.life = 0;
          } else {
            this.spheres.splice(i, 1);
          }
        }
        continue;
      }
      s.vel[1] -= g * h;
      s.pos = V.add(s.pos, V.scale(s.vel, h));
      const gh = this.heightAt(s.pos[0], s.pos[2]);
      if (s.pos[1] - s.radius < gh) {
        s.pos[1] = gh + s.radius;
        if (s.vel[1] < 0) {
          const impact = -s.vel[1];
          if (impact > 0.8) {
            s.vel[1] = impact * 0.42;
            if (impact > 1.6) {
              this.events.push({ t: 'clack', x: s.pos[0], y: gh, z: s.pos[2], s: Math.min(1, impact * 0.14), m: MAT.STEEL });
            }
            const damp = Math.exp(-0.5 * h);
            s.vel[0] *= damp;
            s.vel[2] *= damp;
          } else {
            s.vel[1] = 0;
            const damp = Math.exp(-0.2 * h);
            s.vel[0] *= damp;
            s.vel[2] *= damp;
          }
        }
        const vh = [s.vel[0], 0, s.vel[2]];
        const speed = V.len(vh);
        if (speed > 0.02) {
          const axis = V.norm(V.cross([0, 1, 0], vh));
          s.angVel = V.scale(axis, speed / s.radius);
        }
      }
      s.quat = Q.integrate(s.quat, s.angVel, h);
      this.checkBurstZones(s);
      this.sphereLevers(s, h);
      this.sphereHitsDominoes(s);
      this.sphereHitsPillars(s);
      this.sphereHitsPendulums(s);
      for (let j = i - 1; j >= 0; j--) {
        const o = this.spheres[j];
        if (o.state !== 'active') continue;
        const dx = o.pos[0] - s.pos[0];
        const dy = o.pos[1] - s.pos[1];
        const dz = o.pos[2] - s.pos[2];
        const dist = Math.hypot(dx, dy, dz);
        const minD = s.radius + o.radius;
        if (dist < minD && dist > 1e-6) {
          const n = [dx / dist, dy / dist, dz / dist];
          const pen = minD - dist;
          s.pos = V.sub(s.pos, V.scale(n, pen / 2));
          o.pos = V.add(o.pos, V.scale(n, pen / 2));
          const rv = V.sub(s.vel, o.vel);
          const vn = V.dot(rv, n);
          if (vn > 0) {
            const imp = V.scale(n, vn * 0.95);
            s.vel = V.sub(s.vel, imp);
            o.vel = V.add(o.vel, imp);
          }
        }
      }
      if (s.pos[1] < -25) this.spheres.splice(i, 1);
    }
  }

  checkBurstZones(s) {
    if (!this.burstZones || this.burstZones.length === 0) return;
    const speed = V.len(s.vel);
    if (speed < 0.3) return;
    for (const z of this.burstZones) {
      if (z.fired) continue;
      const dx = s.pos[0] - z.x;
      const dz = s.pos[2] - z.z;
      if (dx * dx + dz * dz > z.r * z.r) continue;
      z.fired = true;
      const R = z.r * 1.9;
      for (const d of this.dominoes) {
        if (d.state !== 'standing' && d.state !== 'falling') continue;
        const ddx = d.anchor[0] - z.x;
        const ddz = d.anchor[2] - z.z;
        if (ddx * ddx + ddz * ddz > R * R) continue;
        d.omega += z.impulse;
        if (d.state === 'standing') {
          d.state = 'falling';
          d.theta = Math.max(d.theta, 0.02);
        }
      }
      for (let i = 0; i < 40; i++) {
        this.spawnSparkle(z.x, 0.6, z.z, 5 + Math.random() * 4, [1.0, 0.78, 0.35]);
      }
      this.events.push({ t: 'burst', x: z.x, z: z.z });
    }
  }

  sphereHitsDominoes(s) {
    const speed0 = V.len(s.vel);
    for (const d of this.dominoes) {
      if (d.state !== 'standing' && d.state !== 'falling') continue;
      const ddx = d.anchor[0] - s.pos[0];
      const ddz = d.anchor[2] - s.pos[2];
      if (ddx * ddx + ddz * ddz > 2.25) continue;
      const tr = dominoTransform(d);
      const rel = V.sub(s.pos, tr.pos);
      const local = Q.rotate(Q.conj(tr.quat), rel);
      const hx = d.w / 2, hy = d.h / 2, hz = d.d / 2;
      const cx = clamp(local[0], -hx, hx);
      const cy = clamp(local[1], -hy, hy);
      const cz = clamp(local[2], -hz, hz);
      const dx = local[0] - cx;
      const dy = local[1] - cy;
      const dz = local[2] - cz;
      const dist2 = dx * dx + dy * dy + dz * dz;
      if (dist2 < s.radius * s.radius) {
        let n = [dx, dy, dz];
        let dl = Math.hypot(n[0], n[1], n[2]);
        if (dl < 1e-6) { n = [0, 1, 0]; dl = 1; }
        n = V.scale(n, 1 / dl);
        const nw = Q.rotate(tr.quat, n);
        const pen = s.radius - Math.sqrt(dist2);
        s.pos = V.add(s.pos, V.scale(nw, pen));
        const vn = V.dot(s.vel, nw);
        if (vn < 0) {
          // heavy steel vs light porcelain: the sphere plows through, barely slowed
          s.vel = V.sub(s.vel, V.scale(nw, vn * 0.25));
          const speed = Math.abs(vn);
          if (speed > 1.1) {
            const hitHeight = clamp((s.pos[1] - d.anchor[1]) / d.h, 0.3, 1.0);
            const dirDot = nw[0] * d.fallDir[0] + nw[2] * d.fallDir[2];
            const imp = speed * 3.0 * hitHeight;
            if (speed > 5.5 && d.state === 'standing') {
              d.theta = Math.max(d.theta, 0.1);
              d.omega = imp * 0.5;
              this.dominoToFree(d, dominoTransform(d));
            } else {
              d.omega += imp * (dirDot >= 0 ? 1 : -0.3);
              if (d.state === 'standing') {
                d.state = 'falling';
                d.theta = Math.max(d.theta, 0.015);
              }
            }
            this.events.push({ t: 'clack', x: s.pos[0], y: s.pos[1], z: s.pos[2], s: Math.min(1, speed * 0.12 + 0.15), m: d.mat });
          }
        }
      }
    }
    if (speed0 > 6 && Math.random() < 0.3) {
      this.spawnSparkle(s.pos[0], s.pos[1], s.pos[2], 1.5, [1.0, 0.9, 0.7]);
    }
  }

  sphereHitsPillars(s) {
    const speed = V.len(s.vel);
    if (speed < 1.4) return;
    for (const p of this.pillars) {
      if (p.state !== 'standing') continue;
      const dx = s.pos[0] - p.pos[0];
      const dz = s.pos[2] - p.pos[2];
      if (Math.hypot(dx, dz) < p.radius + s.radius &&
          s.pos[1] - s.radius < p.pos[1] + p.height && s.pos[1] > p.pos[1] - 0.1) {
        this.shatterPillar(p);
        s.vel = V.scale(s.vel, 0.45);
        return;
      }
    }
  }

  sphereHitsPendulums(s) {
    for (const p of this.pendulums) {
      const bob = this.pendulumBob(p);
      const dx = s.pos[0] - bob[0];
      const dy = s.pos[1] - bob[1];
      const dz = s.pos[2] - bob[2];
      const dist = Math.hypot(dx, dy, dz);
      const minD = p.bobR + s.radius;
      if (dist < minD && dist > 1e-6) {
        const n = [dx / dist, dy / dist, dz / dist];
        s.pos = V.add(bob, V.scale(n, minD));
        const bobVel = V.scale(
          V.add(V.scale(p.dir, Math.cos(p.angle)), [0, Math.sin(p.angle), 0]),
          p.omega * p.length
        );
        const rv = V.sub(s.vel, bobVel);
        const vn = V.dot(rv, n);
        if (vn < 0) {
          s.vel = V.sub(s.vel, V.scale(n, vn * 1.6));
          p.omega *= 0.9;
          if (Math.abs(vn) > 1.5) {
            this.events.push({ t: 'clack', x: bob[0], y: bob[1], z: bob[2], s: Math.min(1, Math.abs(vn) * 0.15), m: MAT.STEEL });
          }
        }
      }
    }
  }

  sphereLevers(s, h) {
    const g = this.gravity;
    for (const L of this.levers) {
      if (L.rebuilding) continue;
      const rel = V.sub(s.pos, L.pos);
      const t = V.dot(rel, L.dir);
      const side = Math.abs(rel[0] * L.dir[2] - rel[2] * L.dir[0]);
      if (Math.abs(t) < L.length / 2 + 0.1 && side < L.width / 2 + s.radius * 0.5) {
        const surfY = L.pos[1] - t * Math.sin(L.angle) + L.thick / 2;
        if (s.pos[1] - s.radius < surfY && s.pos[1] > L.pos[1] - 0.45) {
          s.pos[1] = surfY + s.radius;
          // plank end stops keep payloads aboard during windup (disabled after launch)
          const halfL = L.length / 2 - 0.12;
          if (!L.launched && t > halfL) {
            const over = t - halfL;
            s.pos[0] -= L.dir[0] * over;
            s.pos[2] -= L.dir[2] * over;
            const vAlong = s.vel[0] * L.dir[0] + s.vel[2] * L.dir[2];
            if (vAlong > 0) {
              s.vel[0] -= L.dir[0] * vAlong;
              s.vel[2] -= L.dir[2] * vAlong;
            }
          } else if (!L.launched && t < -halfL) {
            const over = -halfL - t;
            s.pos[0] += L.dir[0] * over;
            s.pos[2] += L.dir[2] * over;
            const vAlong = s.vel[0] * L.dir[0] + s.vel[2] * L.dir[2];
            if (vAlong < 0) {
              s.vel[0] -= L.dir[0] * vAlong;
              s.vel[2] -= L.dir[2] * vAlong;
            }
          }
          const pvY = -t * Math.cos(L.angle) * L.omega;
          if (pvY > s.vel[1] && pvY > 0.02) s.vel[1] = pvY;
          if (s.vel[1] < 0) s.vel[1] *= -0.25;
          const aAlong = g * Math.sin(L.angle);
          s.vel[0] += L.dir[0] * aAlong * h;
          s.vel[2] += L.dir[2] * aAlong * h;
          // plank friction on the along-plank velocity component
          const vAlong = s.vel[0] * L.dir[0] + s.vel[2] * L.dir[2];
          const damped = vAlong * Math.exp(-1.2 * h);
          s.vel[0] += L.dir[0] * (damped - vAlong);
          s.vel[2] += L.dir[2] * (damped - vAlong);
          // detent cup: hold a homed payload in place while the lever is near level
          if (s.home && Math.abs(L.angle) < 0.06) {
            const tHome = (s.home[0] - L.pos[0]) * L.dir[0] + (s.home[2] - L.pos[2]) * L.dir[2];
            if (Math.abs(t - tHome) < 0.35) {
              const pull = (tHome - t) * 40;
              s.vel[0] += L.dir[0] * pull * h;
              s.vel[2] += L.dir[2] * pull * h;
              const vA = s.vel[0] * L.dir[0] + s.vel[2] * L.dir[2];
              const d2 = vA * Math.exp(-10 * h);
              s.vel[0] += L.dir[0] * (d2 - vA);
              s.vel[2] += L.dir[2] * (d2 - vA);
            }
          }
        }
      }
    }
  }

  // Deterministic spring-launcher: fires a fixed impulse at spheres riding the
  // far half of the plank when the lever whips past 80% of its travel.
  fireLauncher(L) {
    for (const s of this.spheres) {
      if (s.state !== 'active') continue;
      const rel = V.sub(s.pos, L.pos);
      const t = V.dot(rel, L.dir);
      if (t < 0.3 || t > L.length / 2 + 0.15) continue;
      const side = Math.abs(rel[0] * L.dir[2] - rel[2] * L.dir[0]);
      if (side > L.width / 2 + s.radius) continue;
      const surfY = L.pos[1] - t * Math.sin(L.angle) + L.thick / 2;
      if (Math.abs(s.pos[1] - s.radius - surfY) > 0.4) continue;
      s.vel[1] = Math.max(s.vel[1], L.launchVY);
      s.vel[0] += L.dir[0] * L.launchVF;
      s.vel[2] += L.dir[2] * L.launchVF;
      this.events.push({ t: 'clack', x: s.pos[0], y: s.pos[1], z: s.pos[2], s: 0.8, m: MAT.STEEL });
    }
  }

  // ---------- pendulums ----------
  pendulumBob(p) {
    const s = Math.sin(p.angle);
    const c = Math.cos(p.angle);
    return [
      p.anchor[0] + p.dir[0] * s * p.length,
      p.anchor[1] - c * p.length,
      p.anchor[2] + p.dir[2] * s * p.length,
    ];
  }

  updatePendulums(h) {
    const g = this.gravity;
    for (const p of this.pendulums) {
      const alpha = -(g / p.length) * Math.sin(p.angle) - 0.35 * p.omega;
      p.omega += alpha * h;
      p.angle += p.omega * h;
      const bob = this.pendulumBob(p);
      const speed = Math.abs(p.omega) * p.length;
      for (const d of this.dominoes) {
        if (d.state !== 'standing' && d.state !== 'falling') continue;
        const ddx = d.anchor[0] - bob[0];
        const ddz = d.anchor[2] - bob[2];
        if (ddx * ddx + ddz * ddz > 1.7) continue;
        const tr = dominoTransform(d);
        const dx = tr.pos[0] - bob[0];
        const dy = tr.pos[1] - bob[1];
        const dz = tr.pos[2] - bob[2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < p.bobR + 0.42) {
          if (speed > 0.5 && d.state === 'standing') {
            const dh = Math.hypot(dx, dz) || 1;
            const dirDot = (dx * d.fallDir[0] + dz * d.fallDir[2]) / dh;
            d.omega += speed * 0.75 * (dirDot >= 0 ? 1 : -0.4);
            d.state = 'falling';
            d.theta = Math.max(d.theta, 0.02);
            p.omega *= 0.85;
            this.events.push({ t: 'clack', x: bob[0], y: bob[1], z: bob[2], s: Math.min(1, speed * 0.18), m: d.mat });
          } else if (d.state === 'falling' && d.omega > 0.4) {
            const push = Math.sign(p.dir[0] * d.fallDir[0] + p.dir[2] * d.fallDir[2]) || 1;
            p.omega += d.omega * 0.22 * push;
            d.omega *= 0.72;
          }
        }
      }
    }
  }

  // ---------- levers ----------
  updateLevers(h) {
    const g = this.gravity;
    for (const L of this.levers) {
      if (L.rebuilding) {
        L.rebuildT += h;
        const u = clamp(L.rebuildT / 0.8, 0, 1);
        const e = u * u * (3 - 2 * u);
        L.angle = lerp(L.rebuildFrom, 0, e);
        L.omega = 0;
        if (u >= 1) {
          L.rebuilding = false;
          L.triggered = false;
        }
        continue;
      }
      const I = (L.mass * L.length * L.length) / 12;
      let torque = -L.angle * 4;
      if (L.springK && L.angle < L.springRest && L.omega < -0.2) {
        torque -= L.springK * (L.springRest - L.angle);
      }
      if (L.counterWeight) torque += L.counterWeight.t * L.counterWeight.mass * g * LEVER_TQ;
      for (const s of this.spheres) {
        if (s.state !== 'active') continue;
        const rel = V.sub(s.pos, L.pos);
        const t = V.dot(rel, L.dir);
        const side = Math.abs(rel[0] * L.dir[2] - rel[2] * L.dir[0]);
        if (Math.abs(t) < L.length / 2 + 0.1 && side < L.width / 2 + s.radius * 0.5) {
          const surfY = L.pos[1] - t * Math.sin(L.angle) + L.thick / 2;
          if (s.pos[1] - s.radius < surfY + 0.05 && s.pos[1] > L.pos[1] - 0.45) {
            torque += t * s.mass * g * LEVER_TQ;
          }
        }
      }
      L.omega += (torque / I) * h;
      L.omega *= Math.exp(-1.1 * h);
      L.angle += L.omega * h;
      if (!L.launched && L.launchVY > 0 && L.angle < -L.maxAngle * 0.8 && L.omega < -0.4) {
        L.launched = true;
        this.fireLauncher(L);
      }
      if (L.angle > -0.05) L.launched = false;
      if (L.angle > L.maxAngle) { L.angle = L.maxAngle; L.omega = -L.omega * 0.25; }
      if (L.angle < -L.maxAngle) { L.angle = -L.maxAngle; L.omega = -L.omega * 0.25; }
    }
  }

  // ---------- pillars / shards / particles ----------
  updatePillars(h) {
    for (const p of this.pillars) {
      if (p.state === 'rebuilding') {
        p.rebuildT += h;
        p.scale = clamp(p.rebuildT / 0.7, 0, 1);
        if (p.rebuildT >= 0.7) {
          p.state = 'standing';
          p.scale = 1;
        }
      }
    }
  }

  shatterPillar(p) {
    if (p.state !== 'standing') return;
    p.state = 'gone';
    const n = 14 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 3.5;
      this.shards.push({
        pos: [
          p.pos[0] + Math.cos(a) * p.radius * 0.6,
          p.pos[1] + Math.random() * p.height,
          p.pos[2] + Math.sin(a) * p.radius * 0.6,
        ],
        vel: [Math.cos(a) * sp, 1.5 + Math.random() * 3.5, Math.sin(a) * sp],
        quat: Q.fromAxisAngle(V.norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]), Math.random() * 6.28),
        angVel: [(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10],
        size: 0.07 + Math.random() * 0.13,
        life: 0,
        maxLife: 4 + Math.random() * 3,
        scale: 1,
        fading: false,
        mat: p.mat,
      });
    }
    for (let i = 0; i < 26; i++) {
      this.spawnSparkle(p.pos[0], p.pos[1] + p.height * 0.6, p.pos[2], 3.5, [1.0, 0.85, 0.55]);
    }
    this.events.push({ t: 'shatter', x: p.pos[0], y: p.pos[1] + p.height * 0.5, z: p.pos[2] });
  }

  updateShards(h) {
    const g = this.gravity;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += h;
      if (s.fading) {
        s.scale -= h * 1.8;
        if (s.scale <= 0) {
          this.shards.splice(i, 1);
          continue;
        }
      }
      s.vel[1] -= g * h;
      s.pos = V.add(s.pos, V.scale(s.vel, h));
      s.quat = Q.integrate(s.quat, s.angVel, h);
      const gh = this.heightAt(s.pos[0], s.pos[2]);
      if (s.pos[1] - s.size * 0.5 < gh) {
        s.pos[1] = gh + s.size * 0.5;
        if (s.vel[1] < 0) s.vel[1] = -s.vel[1] * 0.35;
        s.vel[0] *= 0.7;
        s.vel[2] *= 0.7;
        s.angVel = V.scale(s.angVel, 0.7);
      }
      if (s.life > s.maxLife) {
        if (!s.fading) s.fading = true;
        else if (s.scale <= 0) this.shards.splice(i, 1);
      }
      if (s.life > s.maxLife + 1.2) this.shards.splice(i, 1);
    }
  }

  spawnSparkle(x, y, z, speed, color) {
    if (this.particles.length > 700) return;
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 0.9 + 0.2;
    const r = Math.random();
    this.particles.push({
      pos: [x, y, z],
      vel: [Math.cos(a) * speed * r, up * speed, Math.sin(a) * speed * r],
      life: 0,
      maxLife: 0.5 + Math.random() * 0.9,
      size: 0.05 + Math.random() * 0.09,
      color,
      alpha: 1,
      grav: 5.5,
      drag: 1.4,
    });
  }

  updateParticles(h) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += h;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vel[1] -= p.grav * h;
      p.vel = V.scale(p.vel, Math.exp(-p.drag * h));
      p.pos = V.add(p.pos, V.scale(p.vel, h));
      const gh = this.heightAt(p.pos[0], p.pos[2]);
      if (p.pos[1] < gh + 0.02) {
        p.pos[1] = gh + 0.02;
        p.vel[1] = Math.abs(p.vel[1]) * 0.3;
        p.vel[0] *= 0.6;
        p.vel[2] *= 0.6;
      }
    }
  }

  // ---------- events / flow ----------
  onDominoFallen(d) {
    d.fallTime = this.time;
    this.recentFalls.push({ x: d.anchor[0], z: d.anchor[2], t: this.time });
    if (this.recentFalls.length > 500) this.recentFalls.splice(0, 120);
    this.events.push({ t: 'fall', x: d.anchor[0], y: d.anchor[1], z: d.anchor[2], m: d.mat });
    for (const L of this.levers) {
      if (L.triggerR > 0 && !L.triggered && !L.rebuilding) {
        const dist = Math.hypot(d.anchor[0] - L.pos[0], d.anchor[2] - L.pos[2]);
        if (dist < L.triggerR) {
          L.triggered = true;
          L.omega -= L.triggerImpulse;
        }
      }
    }
  }

  trigger() {
    if (!this.scene) return;
    for (const pt of this.scene.initiators || []) {
      let best = null;
      let bd = 1e9;
      for (const d of this.dominoes) {
        if (d.state !== 'standing') continue;
        const dd = Math.hypot(d.anchor[0] - pt[0], d.anchor[2] - pt[1]);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (best && bd < 3.5) {
        best.omega += 7.5;
        best.state = 'falling';
        best.theta = Math.max(best.theta, 0.02);
      }
    }
    if (this.scene.marble) {
      const exists = this.spheres.some((s) => s.sceneMarble && s.state === 'active');
      if (!exists) {
        const m = this.scene.marble;
        const s = this.makeSphere(m.pos, m.vel, m.radius || 0.22, {
          home: m.pos, respawn: false, mass: m.mass || 2.5,
        });
        s.sceneMarble = true;
        this.spheres.push(s);
      }
    }
    for (const p of this.pendulums) p.omega += 0.9;
    this.events.push({ t: 'whoosh' });
  }

  shockwave() {
    if (!this.scene) return;
    const c = this.scene.arenaCenter;
    const R = 17;
    for (const d of this.dominoes) {
      if (d.state === 'rebuilding' || d.state === 'gone') continue;
      const dx = d.anchor[0] - c[0];
      const dz = d.anchor[2] - c[1];
      const dist = Math.hypot(dx, dz);
      if (dist > R) continue;
      const f = 1 - dist / R;
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      if (d.state === 'free' || d.state === 'fallenFree') {
        if (d.state === 'fallenFree') { d.state = 'free'; d.free.vel = [0, 0, 0]; }
        d.free.vel[0] += nx * 6 * f;
        d.free.vel[2] += nz * 6 * f;
        d.free.vel[1] += 2.5 * f;
        d.free.angVel[0] += (Math.random() - 0.5) * 8 * f;
        d.free.angVel[2] += (Math.random() - 0.5) * 8 * f;
        continue;
      }
      const align = nx * d.fallDir[0] + nz * d.fallDir[2];
      if (f > 0.7) {
        d.omega += 4 * f;
        if (d.state === 'standing') { d.state = 'falling'; d.theta = Math.max(d.theta, 0.03); }
        this.dominoToFree(d, dominoTransform(d));
        d.free.vel[0] += nx * 7 * f;
        d.free.vel[2] += nz * 7 * f;
        d.free.vel[1] += 3.5 * f;
      } else if (f > 0.3 || align > 0.3) {
        d.omega += (2.5 + 6 * f) * (align >= 0 ? 1 : 0.5);
        if (d.state === 'standing') { d.state = 'falling'; d.theta = Math.max(d.theta, 0.03); }
      }
    }
    for (const s of this.spheres) {
      if (s.state !== 'active') continue;
      const dx = s.pos[0] - c[0];
      const dz = s.pos[2] - c[1];
      const dist = Math.hypot(dx, dz);
      if (dist > R) continue;
      const f = 1 - dist / R;
      s.vel[0] += (dx / (dist || 1)) * 9 * f;
      s.vel[2] += (dz / (dist || 1)) * 9 * f;
      s.vel[1] += 4 * f;
    }
    for (const p of this.pillars) {
      if (p.state !== 'standing') continue;
      const dist = Math.hypot(p.pos[0] - c[0], p.pos[2] - c[1]);
      if (dist < R * 0.75) this.shatterPillar(p);
    }
    for (let i = 0; i < 90; i++) {
      this.spawnSparkle(c[0], 0.4, c[1], 9 + Math.random() * 6, [1.0, 0.75, 0.35]);
    }
    this.events.push({ t: 'shock', x: c[0], z: c[1] });
    this.events.push({ t: 'whoosh' });
  }

  rebuild() {
    if (!this.scene) return;
    const c = this.scene.arenaCenter;
    for (const d of this.dominoes) {
      if (d.state === 'standing' || d.state === 'gone') continue;
      const tr = this.dominoRenderTransform(d);
      if (!tr) continue;
      const dist = Math.hypot(d.anchor[0] - c[0], d.anchor[2] - c[1]);
      d.rebuild = {
        t: 0,
        delay: dist * 0.045,
        dur: 0.85,
        fromPos: [...tr.pos],
        fromQuat: [...tr.quat],
      };
      d.state = 'rebuilding';
      d.renderOverride = { pos: [...tr.pos], quat: [...tr.quat] };
    }
    for (const s of this.spheres) {
      if (s.state === 'active') {
        s.state = 'fade';
        s.life = 0;
      }
    }
    for (const p of this.pillars) {
      if (p.state === 'gone') {
        p.state = 'rebuilding';
        p.rebuildT = 0;
        p.scale = 0;
      }
    }
    for (const s of this.shards) s.fading = true;
    for (const L of this.levers) {
      L.rebuilding = true;
      L.rebuildT = 0;
      L.rebuildFrom = L.angle;
      L.launched = false;
    }
    for (const p of this.pendulums) {
      p.angle = p.angle0 * 0.4;
      p.omega = 0;
    }
    this.recentFalls.length = 0;
    if (this.burstZones) for (const z of this.burstZones) z.fired = false;
    this.events.push({ t: 'rebuilt' });
  }

  updateRebuilds(h) {
    for (const d of this.dominoes) {
      if (d.state !== 'rebuilding') continue;
      const r = d.rebuild;
      r.t += h;
      const lt = r.t - r.delay;
      if (lt < 0) continue;
      const u = clamp(lt / r.dur, 0, 1);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const home = dominoTransform(d, 0);
      const pos = V.lerp(r.fromPos, home.pos, e);
      pos[1] += Math.sin(Math.PI * e) * 1.15;
      d.renderOverride = { pos, quat: Q.nlerp(r.fromQuat, home.quat, e) };
      if (u >= 1) {
        d.state = 'standing';
        d.theta = 0;
        d.omega = 0;
        d.contacts.clear();
        d.renderOverride = null;
        d.rebuild = null;
        d.glow = 0;
        d.free = null;
      }
    }
  }

  // ---------- queries ----------
  dominoRenderTransform(d) {
    if (d.state === 'gone') return null;
    if (d.state === 'rebuilding') return d.renderOverride || null;
    if (d.state === 'free' || d.state === 'fallenFree') {
      return d.free ? { pos: d.free.pos, quat: d.free.quat } : null;
    }
    return dominoTransform(d);
  }

  waveFront() {
    const now = this.time;
    let sx = 0, sz = 0, n = 0;
    for (let i = this.recentFalls.length - 1; i >= 0; i--) {
      const f = this.recentFalls[i];
      if (now - f.t > 2.5) {
        this.recentFalls.splice(i, 1);
        continue;
      }
      sx += f.x;
      sz += f.z;
      n++;
    }
    if (n === 0) return null;
    return { x: sx / n, z: sz / n };
  }

  stats() {
    let standing = 0;
    let total = 0;
    for (const d of this.dominoes) {
      if (d.state === 'gone') continue;
      total++;
      if (d.state === 'standing') standing++;
    }
    return { standing, total, fallenFraction: total > 0 ? 1 - standing / total : 0 };
  }

  nudgeDomino(index, imp) {
    const d = this.dominoes[index];
    if (!d || (d.state !== 'standing' && d.state !== 'falling')) return;
    d.omega += imp;
    d.state = 'falling';
    d.theta = Math.max(d.theta, 0.02);
  }

  nudgeNearest(point, imp) {
    let best = -1;
    let bd = 2.4;
    for (let i = 0; i < this.dominoes.length; i++) {
      const d = this.dominoes[i];
      if (d.state !== 'standing') continue;
      const dd = Math.hypot(d.anchor[0] - point[0], d.anchor[2] - point[2]);
      if (dd < bd) { bd = dd; best = i; }
    }
    if (best >= 0) this.nudgeDomino(best, imp);
    return best;
  }

  insidePlatform(p, x, z) {
    if (p.shape === 'cyl') {
      const dx = x - p.x;
      const dz = z - p.z;
      return dx * dx + dz * dz < p.r * p.r;
    }
    if (p.shape === 'box') {
      const c = Math.cos(p.rotY || 0);
      const s = Math.sin(p.rotY || 0);
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = c * dx - s * dz;
      const lz = s * dx + c * dz;
      return Math.abs(lx) < p.hx && Math.abs(lz) < p.hz;
    }
    if (p.shape === 'ramp') {
      const rx = x - p.x;
      const rz = z - p.z;
      const t = (rx * p.dir[0] + rz * p.dir[1]) / p.length + 0.5;
      const lat = Math.abs(rx * -p.dir[1] + rz * p.dir[0]);
      return t > 0 && t < 1 && lat < p.width / 2;
    }
    return false;
  }

  rayFloor(o, d) {
    let best = null;
    const consider = (y, test) => {
      if (Math.abs(d[1]) < 1e-6) return;
      const t = (y - o[1]) / d[1];
      if (t <= 0.05) return;
      const x = o[0] + d[0] * t;
      const z = o[2] + d[2] * t;
      if (!test(x, z)) return;
      if (!best || t < best.dist) best = { type: 'floor', dist: t, point: [x, y, z] };
    };
    consider(0, () => true);
    if (this.scene) {
      for (const p of this.scene.platforms) {
        if (p.shape === 'ramp') continue;
        consider(p.top, (x, z) => this.insidePlatform(p, x, z));
      }
    }
    return best;
  }

  pick(ray) {
    const o = ray.origin;
    const d = ray.dir;
    let best = null;
    for (let i = 0; i < this.dominoes.length; i++) {
      const dm = this.dominoes[i];
      if (dm.state === 'gone' || dm.state === 'rebuilding') continue;
      const tr = this.dominoRenderTransform(dm);
      if (!tr) continue;
      const t = rayOBB(o, d, tr.pos, tr.quat, [dm.w / 2, dm.h / 2, dm.d / 2]);
      if (t !== null && t > 0.05 && (!best || t < best.dist)) {
        best = { type: 'domino', index: i, dist: t, point: V.add(o, V.scale(d, t)) };
      }
    }
    for (let i = 0; i < this.spheres.length; i++) {
      const s = this.spheres[i];
      if (s.state !== 'active') continue;
      const oc = V.sub(o, s.pos);
      const b = V.dot(oc, d);
      const c = V.dot(oc, oc) - s.radius * s.radius;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.05 && (!best || t < best.dist)) {
        best = { type: 'sphere', index: i, dist: t, point: V.add(o, V.scale(d, t)) };
      }
    }
    const fh = this.rayFloor(o, d);
    if (fh && (!best || fh.dist < best.dist)) best = fh;
    return best;
  }
}
