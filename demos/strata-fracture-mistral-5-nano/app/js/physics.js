// physics.js — World: position-based dynamics truss solver with live axial
// stress, progressive yield/fracture, debris, particles, splash rings,
// vehicles, wrecking pendulum, meteor, quake and wind environments.

import * as M from './math.js';
import { buildBridge, buildAqueduct, buildTower } from './structures.js';

const SUB = 3;        // physics substeps per frame
const ITER = 12;      // constraint iterations per substep
const GRAV = -6;      // scaled gravity keeps the truss solver stable
const DAMP = 0.998;   // per-substep velocity damping

function raySegment(o, d, a, b) {
  // closest approach between ray (o + t*d, d normalized) and segment a..b
  const v = M.vsub(b, a), w = M.vsub(o, a);
  const B = M.vdot(d, v), C = Math.max(1e-8, M.vdot(v, v)), D = M.vdot(d, w), E = M.vdot(v, w);
  const den = C - B * B;
  let s = den > 1e-8 ? (E - B * D) / den : 0;
  s = M.clamp(s, 0, 1);
  let t = s * B - D;
  if (t < 0) { t = 0; s = M.clamp(E / C, 0, 1); }
  const pr = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  const ps = [a[0] + v[0] * s, a[1] + v[1] * s, a[2] + v[2] * s];
  return { t, s, dist: M.vlen(M.vsub(pr, ps)), point: ps };
}

export class World {
  constructor() {
    this.nodes = [];
    this.members = [];
    this.visuals = [];
    this.vehicles = [];
    this.debris = [];
    this.particles = [];
    this.rings = [];
    this.waterfalls = [];
    this.pendulum = null;
    this.meteor = null;
    this.meta = null;
    this.time = 0;
    this.strength = 1;
    this.quakeIntensity = 0.5;
    this.quake = { active: false, t: 0, dur: 0 };
    this.wind = { active: false, t: 0, dur: 0 };
    this.shakeAmp = 0;
    this.buildT = 1;
    this.building = false;
    this.grace = 0;
    this.gravRamp = 1;
    this._dt = 1 / 60;
    this.current = 'bridge';
    this.load('bridge');
  }

  load(name) {
    this.current = name;
    this.nodes.length = 0;
    this.members.length = 0;
    this.visuals.length = 0;
    this.vehicles.length = 0;
    this.debris.length = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.waterfalls.length = 0;
    this.pendulum = null;
    this.meteor = null;
    this.meta = null;
    this.time = 0;
    this.shakeAmp = 0;
    this.quake.active = false;
    this.wind.active = false;
    if (name === 'bridge') buildBridge(this);
    else if (name === 'aqueduct') buildAqueduct(this);
    else buildTower(this);
    this.building = true;
    this.buildT = 0;
    this.grace = 0;
    this.gravRamp = 0;
  }

  rebuild() { this.load(this.current); }

  addNode(x, y, z, fixed = false) {
    this.nodes.push({ p: [x, y, z], q: [x, y, z], p0: [x, y, z], inv: fixed ? 0 : 1, fixed: !!fixed, alive: true });
    return this.nodes.length - 1;
  }

  addMember(a, b, o = {}) {
    const A = this.nodes[a].p, B = this.nodes[b].p;
    const rest = M.vlen(M.vsub(B, A));
    if (rest < 1e-6) return -1; // degenerate member: skip
    this.members.push({
      a, b, rest,
      stiff: o.stiff ?? 0.92,
      type: o.type || 'box',
      sx: o.sx ?? 0.4, sz: o.sz ?? 0.4,
      off: o.off || [0, 0, 0],
      color: o.color || [0.6, 0.6, 0.6],
      emissive: o.emissive ? 1 : 0,
      matType: o.matType || 0,
      mat: o.mat || 'steel',
      gap: o.gap || 0,
      render: o.render !== false,
      yieldT: o.yieldT ?? 0.045,
      yieldC: o.yieldC ?? 0.07,
      snapped: false, alive: true,
      strain: 0, stress: 0,
      delay: 0, grow: 1,
      pendulum: !!o.pendulum,
      grp: o.grp || '',
    });
    return this.members.length - 1;
  }

  addVisual(o) { this.visuals.push({ alive: true, grow: 1, delay: 0, ...o }); }
  addVehicle(o) { this.vehicles.push(o); }

  finalizeBuild() {
    // nodes that start embedded in the cliff are anchored there
    for (const n of this.nodes) {
      if (!n.fixed && n.p[1] < M.terrainHeight(n.p[0], n.p[2]) + 0.5) {
        n.fixed = true;
        n.inv = 0;
      }
    }
    for (const m of this.members) {
      const A = this.nodes[m.a], B = this.nodes[m.b];
      if (A.p[1] > B.p[1]) { const t = m.a; m.a = m.b; m.b = t; }
      const midY = (A.p[1] + B.p[1]) * 0.5;
      m.delay = 0.55 * (1 - M.clamp(midY / 70, 0, 1)) + Math.random() * 0.12;
      m.grow = 0;
    }
    for (const v of this.visuals) {
      if (v.fixedModel) { v.delay = 0.3; v.grow = 0; continue; }
      const A = this.nodes[v.a], B = this.nodes[v.b];
      const midY = (A.p[1] + B.p[1]) * 0.5;
      v.delay = 0.55 * (1 - M.clamp(midY / 70, 0, 1)) + Math.random() * 0.12;
      v.grow = 0;
    }
  }

  // ---- main step ----
  step(simDt, realDt, strength) {
    this.strength = strength;
    this._dt = Math.max(simDt, 1e-5);
    this.time += simDt;

    if (this.building) {
      this.buildT += realDt / 1.8;
      for (const m of this.members) m.grow = M.clamp((this.buildT - m.delay) / 0.22, 0, 1);
      for (const v of this.visuals) v.grow = M.clamp((this.buildT - v.delay) / 0.22, 0, 1);
      if (this.buildT >= 1) {
        this.building = false;
        this.grace = 2.0;
        for (const m of this.members) m.grow = 1;
        for (const v of this.visuals) v.grow = 1;
      }
      return;
    }
    if (simDt <= 0) return;
    if (this.grace > 0) this.grace -= simDt;
    this.gravRamp = Math.min(1, this.gravRamp + realDt / 1.5);

    const dt = simDt;
    // environment timers
    if (this.quake.active) {
      this.quake.t += dt;
      if (this.quake.t >= this.quake.dur) this.quake.active = false;
      if (Math.random() < 0.6) {
        const z = (Math.random() * 2 - 1) * 160;
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = M.meanderX(z) + side * (12 + Math.random() * 18);
        this.emitDust([x, M.terrainHeight(x, z) + 1, z], 2, 1.5);
      }
      if (Math.random() < 0.3) {
        const z = (Math.random() * 2 - 1) * 120;
        this.addRing(M.meanderX(z) + (Math.random() * 2 - 1) * 6, z, 0.8);
      }
      const env = Math.sin(Math.PI * Math.min(1, this.quake.t / this.quake.dur));
      this.shakeAmp = Math.max(this.shakeAmp, 0.35 * this.quakeIntensity * env);
    }
    if (this.wind.active) {
      this.wind.t += dt;
      if (this.wind.t >= this.wind.dur) this.wind.active = false;
    }

    const h = dt / SUB;
    const iters = this.members.length > 1000 ? 8 : ITER;
    for (let s = 0; s < SUB; s++) {
      this._integrate(h);
      for (let it = 0; it < iters; it++) this._solve();
      this._collideTerrain();
    }
    this._postSolve();
    this._updateDebris(dt);
    this._updateParticles(dt);
    this._updateVehicles(dt);
    this._updatePendulum(dt);
    this._updateMeteor(dt);
    this._updateWaterfalls();
    this._updateRings();
    this.shakeAmp *= Math.exp(-realDt * 2.5);
  }

  _integrate(h) {
    const t = this.time;
    const hh = h * h;
    for (const n of this.nodes) {
      if (!n.alive) continue;
      if (n.fixed) {
        // anchored nodes ride the ground during a quake (cliff plates shear apart)
        if (this.quake.active) {
          const env = Math.sin(Math.PI * Math.min(1, this.quake.t / this.quake.dur));
          const amp = this.quakeIntensity * env;
          const side = Math.sign(n.p0[0]) || 1;
          n.p[0] = n.p0[0] + side * Math.sin(this.quake.t * 22 + n.p0[2] * 0.08) * 1.9 * amp;
          n.p[1] = n.p0[1] + Math.sin(this.quake.t * 30 + n.p0[0] * 0.15) * 0.45 * amp;
          n.p[2] = n.p0[2] + side * Math.cos(this.quake.t * 18 + n.p0[0] * 0.1) * 0.8 * amp;
        } else {
          const k = Math.min(1, h * 6);
          n.p[0] += (n.p0[0] - n.p[0]) * k;
          n.p[1] += (n.p0[1] - n.p[1]) * k;
          n.p[2] += (n.p0[2] - n.p[2]) * k;
        }
        n.q[0] = n.p[0]; n.q[1] = n.p[1]; n.q[2] = n.p[2];
        continue;
      }
      const p = n.p, q = n.q;
      const vx = (p[0] - q[0]) * DAMP, vy = (p[1] - q[1]) * DAMP, vz = (p[2] - q[2]) * DAMP;
      q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
      let ax = 0, ay = GRAV * this.gravRamp, az = 0;
      // gentle micro wind sway
      az += Math.sin(t * 0.9 + p[0] * 0.05) * 0.8;
      ay += Math.sin(t * 1.3 + p[0] * 0.1) * 0.25;
      if (this.wind.active) {
        const env = Math.sin(Math.PI * Math.min(1, this.wind.t / this.wind.dur));
        const phase = Math.sin(this.wind.t * 4.0 + p[0] * 0.12);
        const side = Math.abs(p[2]) > 1.5 ? Math.sign(p[2]) : 0.25;
        az += phase * side * 26 * env; // cross-canyon vortex shedding / torsion
        ax += Math.cos(this.wind.t * 3.1 + p[2] * 0.2) * 4 * env;
      }
      if (this.quake.active) {
        const env = Math.sin(Math.PI * Math.min(1, this.quake.t / this.quake.dur));
        const amp = 14 * this.quakeIntensity * env;
        ax += (Math.random() * 2 - 1) * amp;
        ay += (Math.random() * 2 - 1) * amp * 0.35;
        az += (Math.random() * 2 - 1) * amp * 0.6;
      }
      p[0] += vx + ax * hh;
      p[1] += vy + ay * hh;
      p[2] += vz + az * hh;
      // numerical safety: cap per-substep displacement (prevents teleport blowups)
      const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
      const dv = Math.hypot(dx, dy, dz);
      if (dv > 0.6) {
        const s = 0.6 / dv;
        q[0] = p[0] - dx * s; q[1] = p[1] - dy * s; q[2] = p[2] - dz * s;
      }
    }
  }

  _solve() {
    for (const m of this.members) {
      if (!m.alive || m.snapped || m.rest < 1e-6) continue;
      const A = this.nodes[m.a], B = this.nodes[m.b];
      if (!A.alive || !B.alive) continue;
      const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], dz = B.p[2] - A.p[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-9) continue;
      const wa = A.inv, wb = B.inv, ws = wa + wb;
      if (ws <= 0) continue;
      let diff = (len - m.rest) / len;
      diff = M.clamp(diff, -0.5, 0.5);
      const k = m.stiff;
      let cx = dx * diff * k, cy = dy * diff * k, cz = dz * diff * k;
      const cl = Math.hypot(cx, cy, cz);
      if (cl > 1) { const s = 1 / cl; cx *= s; cy *= s; cz *= s; }
      const fa = wa / ws, fb = wb / ws;
      A.p[0] += cx * fa; A.p[1] += cy * fa; A.p[2] += cz * fa;
      B.p[0] -= cx * fb; B.p[1] -= cy * fb; B.p[2] -= cz * fb;
    }
  }

  _collideTerrain() {
    for (const n of this.nodes) {
      if (!n.alive || n.fixed) continue;
      const p = n.p;
      const th = M.terrainHeight(p[0], p[2]);
      if (p[1] < th + 0.25) {
        const dy = th + 0.25 - p[1];
        p[1] += dy;
        n.q[1] += dy; // push without injecting velocity
        n.q[0] = p[0] - (p[0] - n.q[0]) * 0.6;
        n.q[2] = p[2] - (p[2] - n.q[2]) * 0.6;
        if (n.q[1] > p[1]) n.q[1] = p[1];
      }
      if (p[1] < 0 && Math.abs(p[0] - M.meanderX(p[2])) < 12) {
        n.q[1] = p[1] - (p[1] - n.q[1]) * 0.85; // water drag
        p[1] += 0.02;                            // slight buoyancy
      }
    }
  }

  _postSolve() {
    for (const m of this.members) {
      if (!m.alive || m.snapped || m.rest < 1e-6) continue;
      const A = this.nodes[m.a], B = this.nodes[m.b];
      if (!A.alive || !B.alive) continue;
      const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], dz = B.p[2] - A.p[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-9) continue;
      const strain = (len - m.rest) / m.rest;
      m.strain = strain;
      const yT = m.yieldT * this.strength, yC = m.yieldC * this.strength;
      m.stress = strain >= 0 ? strain / yT : strain / yC;
      if (this.grace <= 0 && !this.building) {
        const ratio = len / m.rest;
        if (Math.abs(m.stress) >= 1 || ratio > 1.6 || ratio < 0.55) this._snap(m);
      }
    }
  }

  _nodeVel(n) {
    const dt = this._dt;
    return [(n.p[0] - n.q[0]) / dt, (n.p[1] - n.q[1]) / dt, (n.p[2] - n.q[2]) / dt];
  }

  _snap(m) {
    if (m.snapped) return;
    m.snapped = true;
    const A = this.nodes[m.a], B = this.nodes[m.b];
    if (!A.alive || !B.alive) return;
    const va = this._nodeVel(A), vb = this._nodeVel(B);
    if (this.debris.length < 150) {
      this.debris.push({
        a: [...A.p], b: [...B.p], va, vb,
        life: 9, maxLife: 9,
        type: m.type, sx: Math.max(m.sx, 0.25), sz: Math.max(m.sz, 0.25),
        color: m.color.slice(), matType: m.matType,
        splashed: false, dusted: false,
      });
    }
    const mid = M.vlerp(A.p, B.p, 0.5);
    if (m.mat === 'stone' || m.mat === 'concrete') this.emitDust(mid, 8, 1.2);
    else this.emitSparks(mid, 6);
    if (m.matType === 1) {
      this.waterfalls.push({ x: mid[0], y: mid[1], z: mid[2], until: this.time + 10 });
    }
  }

  // ---- debris ----
  _updateDebris(dt) {
    for (const d of this.debris) {
      d.life -= dt;
      for (const key of ['a', 'b']) {
        const p = d[key], v = key === 'a' ? d.va : d.vb;
        v[1] += GRAV * dt;
        p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
        const th = M.terrainHeight(p[0], p[2]);
        if (p[1] < th + 0.2) {
          if (!d.dusted) { d.dusted = true; this.emitDust(p, 5, 0.8); }
          p[1] = th + 0.2;
          v[1] *= -0.25; v[0] *= 0.6; v[2] *= 0.6;
        }
        if (p[1] < 0 && Math.abs(p[0] - M.meanderX(p[2])) < 12 && !d.splashed) {
          d.splashed = true;
          this.emitSplash([p[0], 0, p[2]], 14, 1.4);
          this.addRing(p[0], p[2], 1.2);
        }
        if (p[1] < 0) { v[1] += 18 * dt; v[0] *= 0.96; v[2] *= 0.96; v[1] *= 0.96; }
      }
    }
    this.debris = this.debris.filter((d) => d.life > 0);
  }

  // ---- particles ----
  emitDust(pos, count, spread = 1) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 3500) return;
      const life = 1.5 + Math.random() * 1.5;
      this.particles.push({
        p: [pos[0] + (Math.random() - 0.5) * spread, pos[1] + (Math.random() - 0.5) * spread, pos[2] + (Math.random() - 0.5) * spread],
        v: [(Math.random() - 0.5) * spread, 0.5 + Math.random(), (Math.random() - 0.5) * spread],
        life, maxLife: life, size: 1.5 + Math.random() * 2,
        color: [0.72, 0.65, 0.55], type: 0,
      });
    }
  }
  emitSparks(pos, count) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 3500) return;
      const life = 0.4 + Math.random() * 0.6;
      this.particles.push({
        p: [...pos],
        v: [(Math.random() - 0.5) * 12, Math.random() * 8, (Math.random() - 0.5) * 12],
        life, maxLife: life, size: 0.25 + Math.random() * 0.3,
        color: [1.0, 0.6, 0.2], type: 1,
      });
    }
  }
  emitSplash(pos, count, strength = 1) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 3500) return;
      const life = 0.8 + Math.random() * 0.8;
      this.particles.push({
        p: [pos[0] + (Math.random() - 0.5) * 2, 0.2, pos[2] + (Math.random() - 0.5) * 2],
        v: [(Math.random() - 0.5) * 4 * strength, (4 + Math.random() * 5) * strength, (Math.random() - 0.5) * 4 * strength],
        life, maxLife: life, size: 0.3 + Math.random() * 0.4,
        color: [0.85, 0.92, 1.0], type: 2,
      });
    }
  }
  _updateParticles(dt) {
    for (const pt of this.particles) {
      pt.life -= dt;
      if (pt.type === 0) {
        pt.v[1] += 0.6 * dt;
        pt.v[0] *= 0.98; pt.v[2] *= 0.98;
        pt.size += dt * 1.5;
      } else {
        pt.v[1] += GRAV * dt;
      }
      pt.p[0] += pt.v[0] * dt;
      pt.p[1] += pt.v[1] * dt;
      pt.p[2] += pt.v[2] * dt;
      if (pt.type === 2 && pt.p[1] < 0) pt.life = 0;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
  }

  // ---- splash rings ----
  addRing(x, z, strength) {
    this.rings.push({ x, z, t0: this.time, strength });
    if (this.rings.length > 8) this.rings.shift();
  }
  _updateRings() { this.rings = this.rings.filter((r) => this.time - r.t0 < 4); }

  _updateWaterfalls() {
    for (const wf of this.waterfalls) {
      if (this.time > wf.until) continue;
      if (Math.random() < 0.7 && this.particles.length < 3400) {
        const life = 1.2 + Math.random();
        this.particles.push({
          p: [wf.x + (Math.random() - 0.5) * 1.5, wf.y, wf.z + (Math.random() - 0.5) * 1.5],
          v: [(Math.random() - 0.5) * 0.5, -3 - Math.random() * 2, (Math.random() - 0.5) * 0.5],
          life, maxLife: life, size: 0.35 + Math.random() * 0.3,
          color: [0.8, 0.9, 1.0], type: 2,
        });
      }
    }
    this.waterfalls = this.waterfalls.filter((w) => this.time <= w.until);
  }

  // ---- vehicles (bridge deck) ----
  _deckSample(x) {
    const meta = this.meta;
    if (!meta || meta.type !== 'bridge') return null;
    const st = meta.stations, N = st.length;
    let i = Math.floor((x + 34) / 4);
    i = M.clamp(i, 0, N - 2);
    const f = M.clamp((x - st[i].x) / 4, 0, 1);
    const A = st[i], B = st[i + 1];
    const lt = M.vlerp(this.nodes[A.lt].p, this.nodes[B.lt].p, f);
    const rt = M.vlerp(this.nodes[A.rt].p, this.nodes[B.rt].p, f);
    const center = M.vscale(M.vadd(lt, rt), 0.5);
    const across = M.vnorm(M.vsub(rt, lt));
    const along = M.vnorm(M.vsub(this.nodes[B.lt].p, this.nodes[A.lt].p));
    const normal = M.vnorm(M.vcross(across, along));
    let danger = false;
    for (const si of [i, i + 1]) {
      for (const mi of meta.stationMembers[si]) {
        if (this.members[mi].snapped) { danger = true; break; }
      }
      if (danger) break;
    }
    return { center, across, along, normal, danger };
  }

  _bridgeHealthy() {
    let snapped = 0, total = 0;
    for (const m of this.members) { if (!m.pendulum) { total++; if (m.snapped) snapped++; } }
    return total > 0 && snapped < total * 0.25;
  }

  _updateVehicles(dt) {
    if (this.building) return;
    for (const v of this.vehicles) {
      if (v.state === 'drive') {
        v.x += v.speed * v.dir * dt;
        if (v.x > 28) { v.x = 28; v.dir = -1; }
        if (v.x < -28) { v.x = -28; v.dir = 1; }
        const s = this._deckSample(v.x);
        if (!s) { v.state = 'gone'; v.respawn = 4; continue; }
        v.basis = s;
        if (s.danger || s.center[1] < 26) {
          v.state = 'fall';
          v.pos = [...s.center];
          v.vel = [v.dir * v.speed * 0.5, 0, (Math.random() - 0.5) * 3];
          v.rot = 0;
        }
      } else if (v.state === 'fall') {
        v.vel[1] += GRAV * dt;
        v.pos[0] += v.vel[0] * dt;
        v.pos[1] += v.vel[1] * dt;
        v.pos[2] += v.vel[2] * dt;
        v.rot += dt * 5;
        if (v.pos[1] < 0 && Math.abs(v.pos[0] - M.meanderX(v.pos[2])) < 12) {
          this.emitSplash([v.pos[0], 0, v.pos[2]], 16, 1.5);
          this.addRing(v.pos[0], v.pos[2], 1.4);
          v.state = 'gone'; v.respawn = 4;
        } else if (v.pos[1] < M.terrainHeight(v.pos[0], v.pos[2]) + 0.5) {
          this.emitDust(v.pos, 8, 1);
          v.state = 'gone'; v.respawn = 6;
        }
      } else if (v.state === 'gone') {
        v.respawn -= dt;
        if (v.respawn <= 0 && this._bridgeHealthy()) {
          v.state = 'drive';
          v.x = -28; v.dir = 1;
          v.lane = (Math.random() < 0.5 ? 1 : -1) * 1.2;
          v.basis = null;
        }
      }
    }
  }

  // ---- wrecking pendulum ----
  armPendulum() {
    if (this.pendulum) this._removePendulum();
    const Aidx = this.addNode(-2, 66, 0, true);
    const A = this.nodes[Aidx];
    // crane boom + pillar (static visuals)
    const bm = [], bn = [];
    M.beamMatrices([38, 66, 0], [-2, 66, 0], 0.8, 0.8, [0, 0, 0], bm, bn);
    this.addVisual({ fixedModel: bm, fixedNormal: bn, color: [0.3, 0.32, 0.35] });
    const pm = [], pn = [];
    M.beamMatrices([38, 34, 0], [38, 66, 0], 1.2, 1.2, [0, 0, 0], pm, pn);
    this.addVisual({ fixedModel: pm, fixedNormal: pn, color: [0.3, 0.32, 0.35] });

    const N = 10, L = 36, ang = (50 * Math.PI) / 180;
    const dir = [Math.sin(ang), -Math.cos(ang), 0];
    let prev = Aidx;
    const chain = [];
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const idx = this.addNode(A.p[0] + dir[0] * L * t, A.p[1] + dir[1] * L * t, 0, true);
      this.addMember(prev, idx, {
        type: 'cyl', sx: 0.12, sz: 0.12, color: [0.25, 0.26, 0.3],
        stiff: 0.95, mat: 'steel', yieldT: 0.2, yieldC: 0.2, pendulum: true,
      });
      prev = idx;
      chain.push(idx);
    }
    this.pendulum = { anchor: Aidx, chain, sphere: prev, R: 2.4, released: false, t: 0, splashed: false };
  }

  releasePendulum() {
    if (!this.pendulum || this.pendulum.released) return;
    this.pendulum.released = true;
    this.pendulum.t = 0;
    for (const idx of this.pendulum.chain) {
      this.nodes[idx].fixed = false;
      this.nodes[idx].inv = 1;
    }
    this.nodes[this.pendulum.sphere].inv = 0.08; // heavy bronze bob
  }

  _removePendulum() {
    if (!this.pendulum) return;
    for (const idx of this.pendulum.chain) this.nodes[idx].alive = false;
    this.nodes[this.pendulum.anchor].alive = false;
    for (const m of this.members) if (m.pendulum) m.alive = false;
    this.pendulum = null;
  }

  _updatePendulum(dt) {
    const P = this.pendulum;
    if (!P || !P.released) return;
    P.t += dt;
    const sp = this.nodes[P.sphere].p;
    const sv = this._nodeVel(this.nodes[P.sphere]);
    const speed = M.vlen(sv);
    for (const m of this.members) {
      if (!m.alive || m.snapped || m.pendulum) continue;
      const A = this.nodes[m.a].p, B = this.nodes[m.b].p;
      const cp = M.closestPointOnSegment(sp, A, B);
      const d = M.vlen(M.vsub(sp, cp));
      if (d < P.R + 0.4) {
        const nrm = M.vnorm(M.vsub(sp, cp));
        const pen = P.R + 0.4 - d;
        for (const ni of [m.a, m.b]) {
          const n = this.nodes[ni];
          if (n.fixed) continue;
          n.p[0] -= nrm[0] * pen * 0.5;
          n.p[1] -= nrm[1] * pen * 0.5;
          n.p[2] -= nrm[2] * pen * 0.5;
          n.q[0] -= sv[0] * 0.35;
          n.q[1] -= sv[1] * 0.35;
          n.q[2] -= sv[2] * 0.35;
        }
        if ((speed > 5 && Math.random() < 0.6) || pen > 1.2) this._snap(m);
        this.emitSparks(cp, 4);
        this.emitDust(cp, 3, 0.6);
      }
    }
    const th = M.terrainHeight(sp[0], sp[2]);
    if (sp[1] < th + P.R) {
      sp[1] = th + P.R;
      const n = this.nodes[P.sphere];
      n.q[1] = sp[1] + (n.q[1] - sp[1]) * -0.3;
      this.emitDust(sp, 6, 1);
    }
    if (sp[1] < 0 && Math.abs(sp[0] - M.meanderX(sp[2])) < 12 && !P.splashed) {
      P.splashed = true;
      this.emitSplash([sp[0], 0, sp[2]], 40, 2.2);
      this.addRing(sp[0], sp[2], 2.5);
      this.shakeAmp = Math.max(this.shakeAmp, 0.8);
    }
    if (P.t > 16) this._removePendulum();
  }

  // ---- meteor ----
  launchMeteor(target) {
    const start = [target[0] + (Math.random() - 0.5) * 30, 95, target[2] + (Math.random() - 0.5) * 30];
    const T = 0.9;
    const vel = [
      (target[0] - start[0]) / T,
      (target[1] - start[1]) / T - 0.5 * GRAV * T,
      (target[2] - start[2]) / T,
    ];
    this.meteor = { pos: start, vel, target: [...target], t: 0, dur: T };
  }

  _updateMeteor(dt) {
    const m = this.meteor;
    if (!m) return;
    m.t += dt;
    m.vel[1] += GRAV * dt;
    m.pos[0] += m.vel[0] * dt;
    m.pos[1] += m.vel[1] * dt;
    m.pos[2] += m.vel[2] * dt;
    this.emitSparks(m.pos, 2);
    if (m.pos[1] <= m.target[1] + 0.6 || m.t > m.dur + 0.5) {
      this._meteorImpact(m.target);
      this.meteor = null;
    }
  }

  _meteorImpact(t) {
    const R = 7;
    for (const mem of this.members) {
      if (!mem.alive || mem.snapped) continue;
      const A = this.nodes[mem.a].p, B = this.nodes[mem.b].p;
      const cp = M.closestPointOnSegment(t, A, B);
      if (M.vlen(M.vsub(t, cp)) < R) this._snap(mem);
    }
    this.emitDust(t, 50, 3.5);
    this.emitSparks(t, 90);
    if (t[1] < 4 && Math.abs(t[0] - M.meanderX(t[2])) < 14) {
      this.emitSplash([t[0], 0, t[2]], 60, 2.5);
      this.addRing(t[0], t[2], 3);
    }
    this.shakeAmp = 1.4;
  }

  // ---- laser cutter ----
  cutRay(o, d) {
    let best = null, bestT = Infinity;
    for (const m of this.members) {
      if (!m.alive || m.snapped || !m.render) continue;
      const A = this.nodes[m.a].p, B = this.nodes[m.b].p;
      const r = raySegment(o, d, A, B);
      if (r.t > 0 && r.t < bestT && r.dist < 0.45 + r.t * 0.004) {
        bestT = r.t;
        best = { m, point: r.point };
      }
    }
    if (best) {
      this._snap(best.m);
      this.emitSparks(best.point, 10);
      this.emitDust(best.point, 3, 0.5);
      return best.point;
    }
    return null;
  }

  // ---- disaster triggers ----
  triggerQuake() {
    this.quake = { active: true, t: 0, dur: 6 };
  }
  triggerWind() {
    this.wind = { active: true, t: 0, dur: 8 };
  }
}
