/* ============================================================
   physics.js — XPBD position-based truss/cable solver,
   fracture dynamics, debris, vehicles, wrecking pendulum,
   meteor, particles
   ============================================================ */
import {
  clamp, lerp, smoothstep, easeOutCubic, vdot, vdist,
  closestPointOnSegment, segSegDist,
} from './core.js';
import { GRAVITY, heightAt, normalAt, groundOffset, WATER_Y } from './world.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export function createSim(structure) {
  return {
    st: structure,
    nodes: structure.nodes.map(n => ({
      p: [n.p[0], n.p[1], n.p[2]], base: [n.p[0], n.p[1], n.p[2]],
      pp: [n.p[0], n.p[1], n.p[2]],
      v: [0, 0, 0],
      invM: n.invM, fixed: n.fixed, ground: n.ground, exposed: n.exposed,
      brace: n.brace || 0, asm: n.asm,
    })),
    members: structure.members.map(m => ({ ...m, _F: 0, _pd: null, lam: 0 })),
    debris: [], soft: [], add: [], rings: [], decals: [],
    vehicles: structure.vehicles.map(v => ({ ...v, rp: null, rdir: null })),
    pendulum: null, meteor: null,
    quake: { t: -1, amp: 0 },
    wind: { t: -1, amp: 0 },
    chanFlow: structure.channel ? structure.channel.segs.map(s => ({ ...s, timer: 0 })) : null,
    time: 0, assembly: 1, settle: 1.6, shake: 0, fallClock: 0,
  };
}

export function triggerQuake(sim, scale) { sim.quake.t = 0; sim.quake.amp = 1.15 * scale; }
export function triggerWind(sim) { sim.wind.t = 0; sim.wind.amp = 1; }
export function spawnPendulum(sim) {
  sim.pendulum = { theta: 1.28, omega: 0, pivot: [0, 74, 0], L: 40, R: 4.2, pump: 1 };
}
export function callMeteor(sim, target) {
  const spawn = [target[0] + 34, 250, target[2] - 46];
  const d = [target[0] - spawn[0], target[1] - spawn[1], target[2] - spawn[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  sim.meteor = { p: spawn, v: [d[0] / l * 165, d[1] / l * 165, d[2] / l * 165], r: 2.4 };
}

/* laser cut: sever every member crossing the cut segment */
export function laserCut(sim, p0, p1) {
  let n = 0;
  for (const m of sim.members) {
    if (m.broken) continue;
    const na = sim.nodes[m.a], nb = sim.nodes[m.b];
    if (segSegDist(p0, p1, na.p, nb.p) < 1.15) {
      breakMember(sim, m, true);
      n++;
    }
  }
  return n;
}

/* ---------------- main step ---------------- */
export function stepSim(sim, dt, params) {
  sim.time += dt;
  if (sim.assembly < 1) {
    sim.assembly = Math.min(1, sim.assembly + dt / 1.7);
    updateAssembly(sim);
    stepParticles(sim, dt);
    stepRings(sim);
    return;
  }
  /* timers first */
  if (sim.settle > 0) sim.settle = Math.max(0, sim.settle - dt);
  if (sim.quake.t >= 0) { sim.quake.t += dt; if (sim.quake.t > 7.2) sim.quake.t = -1; }
  if (sim.wind.t >= 0) { sim.wind.t += dt; if (sim.wind.t > 9.5) sim.wind.t = -1; }

  const h = dt / SUBSTEPS;
  for (let s = 0; s < SUBSTEPS; s++) substep(sim, h, params);
  fracturePass(sim, dt, params);
  stepDebris(sim, dt);
  stepVehicles(sim, dt);
  stepPendulum(sim, dt);
  stepMeteor(sim, dt);
  stepChannel(sim, dt);
  stepParticles(sim, dt);
  stepRings(sim);
  sim.shake *= Math.exp(-2.6 * dt);
}

/* ============================================================
   XPBD / Position-Based Dynamics solver
   ------------------------------------------------------------
   Unconditionally stable: each frame runs SUBSTEPS substeps of
   (1) force predict  v += h·w·f,  p* = p + h·v
   (2) Gauss-Seidel distance-constraint projection with XPBD
       compliance  α̃ = α/h²  (α = 1/k → real spring stiffness)
       and per-substep Lagrange multiplier λ (tension-only for
       cables: projected only while stretched, C > 0)
   (3) velocity update v = (p − p*)/h + damping
   Because constraints are projected on positions, slack cables
   can never pump energy (the old explicit damper did exactly
   that: F = k·Δlen − c·relV stayed positive for slack cables
   with approaching nodes → kinetic explosion).
   ============================================================ */
const SUBSTEPS = 16;   // position substeps per frame
const SWEEPS = 6;       // Gauss-Seidel sweeps per substep (96 total — better convergence for lattices)
/* stiffness multiplier over the material k: XPBD compliance α = 1/(k·STIFF·strength)
   maps 1:1 to real spring stiffness (static sag = load/(k·STIFF)), while static
   stress readings F = k·STIFF·C stay equal to the true carried load.
   STIFF=300 with 96 sweeps/frame balances rigidity and convergence. */
const STIFF = 300;

function substep(sim, h, params) {
  const nodes = sim.nodes, members = sim.members;
  /* startup settling: ramp gravity in, heavy damping — kills the initial transient */
  const gRamp = sim.settle > 0 ? smoothstep(0, 0.8, 1.6 - sim.settle) : 1;
  const dampK = 0.55 + (sim.settle > 0 ? 3.0 * (sim.settle / 1.6) : 0);
  const qAmp = sim.quake.t >= 0 ? sim.quake.amp * params.quakeScale : 0;
  const wv = sim.wind;
  const wEnv = wv.t >= 0 ? smoothstep(0, 1.4, wv.t) * (1 - smoothstep(7.5, 9.5, wv.t)) * wv.amp : 0;
  const wFreq = wv.t >= 0 ? 0.28 + 0.55 * Math.min(1, wv.t / 7.5) : 0;

  /* --- (1) external forces → predicted positions --- */
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.fixed) {
      n.v[0] = n.v[1] = n.v[2] = 0;
      if (n.ground && qAmp > 0) {
        const off = groundOffset(n.base[0], n.base[2], sim.quake.t, qAmp);
        n.p[0] = n.base[0] + off[0]; n.p[1] = n.base[1] + off[1]; n.p[2] = n.base[2] + off[2];
      }
      continue;
    }
    let fx = 0, fy = 0, fz = 0;
    /* foundation bracing — resists horizontal drift AND vertical sag.
       The old brace was x/z only, letting gravity pull unbraced columns down
       until the lattice folded. Vertical coefficient 3× horizontal keeps the
       monument rigid at rest while still allowing dynamic deformation.
       Nodes without explicit brace get a lighter vertical-only hold (deck,
       cables, channel) so they settle to their base height but can still
       swing under quake/wind/impact loads. */
    if (n.brace) {
      fz += -n.brace * (n.p[2] - n.base[2]) - 14 * n.v[2];
      fx += -n.brace * (n.p[0] - n.base[0]) - 10 * n.v[0];
      fy += -n.brace * 12.0 * (n.p[1] - n.base[1]) - 12 * n.v[1];
    } else {
      fy += -20000 * (n.p[1] - n.base[1]) - 30 * n.v[1];
    }
    /* ambient micro-sway + gale on exposed members */
    if (n.exposed) {
      const sway = Math.sin(sim.time * 0.55 + n.base[0] * 0.05 + n.p[2] * 0.11);
      fz += 5.0 * sway;
      if (wEnv > 0) {
        const ph = 2 * Math.PI * wFreq * wv.t + n.base[0] * 0.055;
        const tors = Math.sign(n.p[2] || 1) * 0.55 * Math.sin(2 * Math.PI * wFreq * 0.5 * wv.t + n.base[0] * 0.03);
        fz += wEnv * (170 * Math.sin(ph) + 110 * tors);
        fx += wEnv * 40 * Math.sin(ph * 0.5 + 1.2);
      }
    }
    const im = n.invM;
    n.v[0] += (fx * im) * h;
    n.v[1] += (fy * im + GRAVITY * gRamp) * h;
    n.v[2] += (fz * im) * h;
    n.pp[0] = n.p[0]; n.pp[1] = n.p[1]; n.pp[2] = n.p[2];
    n.p[0] += n.v[0] * h;
    n.p[1] += n.v[1] * h;
    n.p[2] += n.v[2] * h;
  }

  /* --- (2) distance-constraint projection (XPBD) --- */
  const hh = h * h;
  const invH2 = 1 / hh;
  const dampV = 1 / (1 + dampK * h);
  for (let i = 0; i < members.length; i++) members[i].lam = 0;
  for (let s = 0; s < SWEEPS; s++) {
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.broken) continue;
      const na = nodes[m.a], nb = nodes[m.b];
      const wa = na.fixed ? 0 : na.invM, wb = nb.fixed ? 0 : nb.invM;
      if (wa + wb === 0) continue;
      const dx = nb.p[0] - na.p[0], dy = nb.p[1] - na.p[1], dz = nb.p[2] - na.p[2];
      let len = Math.hypot(dx, dy, dz);
      if (len < 1e-6) continue;
      const C = len - m.rest;
      /* tension-only members (cables/suspenders) resist stretch only —
         slack cables are skipped entirely, never pushing nodes apart */
      if (m.tension && C <= 0) continue;
      const nx = dx / len, ny = dy / len, nz = dz / len;
      /* XPBD compliance: α = 1/(k·STIFF·strength) → α̃ = α/h² */
      const alphaT = invH2 / (m.k * STIFF * params.strength);
      const dL = (-C - alphaT * m.lam) / (wa + wb + alphaT);
      m.lam += dL;
      const ia = wa * dL, ib = wb * dL;
      na.p[0] -= nx * ia; na.p[1] -= ny * ia; na.p[2] -= nz * ia;
      nb.p[0] += nx * ib; nb.p[1] += ny * ib; nb.p[2] += nz * ib;
    }
  }

  /* --- (3) velocity update from positions + damping + safety clamps --- */
  const invH = 1 / h;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.fixed) continue;
    let vx = (n.p[0] - n.pp[0]) * invH;
    let vy = (n.p[1] - n.pp[1]) * invH;
    let vz = (n.p[2] - n.pp[2]) * invH;
    /* NaN / explosion guard: any non-finite state snaps the node home */
    if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz) ||
        !Number.isFinite(n.p[0]) || !Number.isFinite(n.p[1]) || !Number.isFinite(n.p[2])) {
      n.p[0] = n.base[0]; n.p[1] = n.base[1]; n.p[2] = n.base[2];
      n.pp[0] = n.p[0]; n.pp[1] = n.p[1]; n.pp[2] = n.p[2];
      n.v[0] = n.v[1] = n.v[2] = 0;
      continue;
    }
    vx *= dampV; vy *= dampV; vz *= dampV;
    const sp = Math.hypot(vx, vy, vz);
    if (sp > 95) { const sc = 95 / sp; vx *= sc; vy *= sc; vz *= sc; }
    n.v[0] = vx; n.v[1] = vy; n.v[2] = vz;
  }
}

/* ---------------- stress + fracture ---------------- */
function fracturePass(sim, dt, params) {
  const nodes = sim.nodes;
  for (const m of sim.members) {
    if (m.broken) continue;
    const na = nodes[m.a], nb = nodes[m.b];
    /* bending proxy: angular change of the member direction */
    const dx = nb.p[0] - na.p[0], dy = nb.p[1] - na.p[1], dz = nb.p[2] - na.p[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const dirx = dx / len, diry = dy / len, dirz = dz / len;
    if (m._pd) {
      const dot = clamp(dirx * m._pd[0] + diry * m._pd[1] + dirz * m._pd[2], -1, 1);
      const ang = Math.acos(dot);
      m.bend = lerp(m.bend, ang * m.rest * 26, Math.min(1, dt * 5));
    }
    m._pd = [dirx, diry, dirz];

    /* XPBD equivalent axial force: F = k·STIFF·(len − rest) from the projected
       positions (equals the constraint force λ/h² at convergence);
       tension-only members carry no compression. */
    const C = len - m.rest;
    let F = m.k * STIFF * params.strength * C;
    if (m.tension && F < 0) F = 0;
    m._F = F;
    const capT = m.tCap * params.strength, capC = m.cap * params.strength;
    const axial = F > 0 ? F / capT : -F / capC;
    const bendR = m.bend / capC;
    const ratio = Math.hypot(axial, bendR);
    m.stress += (ratio - m.stress) * Math.min(1, dt * 9);
    if (ratio > 1) {
      m.dmg += (ratio - 1) * dt * 1.15;
      if (m.dmg > 1 || ratio > 3.0) breakMember(sim, m, false);
    } else {
      m.dmg = Math.max(0, m.dmg - dt * 0.35);
    }
  }
}

export function breakMember(sim, m, clean) {
  if (m.broken) return;
  m.broken = true;
  const na = sim.nodes[m.a], nb = sim.nodes[m.b];
  const mid = [(na.p[0] + nb.p[0]) / 2, (na.p[1] + nb.p[1]) / 2, (na.p[2] + nb.p[2]) / 2];
  const vx = (na.v[0] + nb.v[0]) / 2, vy = (na.v[1] + nb.v[1]) / 2, vz = (na.v[2] + nb.v[2]) / 2;
  const isStone = m.type === 'masonry';
  const isCable = m.type === 'cable' || m.type === 'susp';

  /* two tumbling halves */
  for (const t of [0.28, 0.72]) {
    sim.debris.push({
      p: [lerp(na.p[0], nb.p[0], t), lerp(na.p[1], nb.p[1], t), lerp(na.p[2], nb.p[2], t)],
      v: [vx + rnd(-3, 3), vy + rnd(0, 4), vz + rnd(-3, 3)],
      rot: [rnd(0, 3), rnd(0, 3), rnd(0, 3)],
      av: [rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)],
      size: [m.sx * 0.92, m.rest * (isCable ? 0.46 : 0.44), m.sz * 0.92],
      col: m.col, flags: 0, r: Math.max(m.r, 0.22),
      life: rnd(7, 11), inWater: false,
    });
  }
  /* dust / sparks at the break */
  const dustCol = isStone ? [0.72, 0.66, 0.55] : [0.62, 0.60, 0.58];
  spawnDust(sim, mid, isStone ? 9 : 6, dustCol, 5, 3.5);
  if (isCable || clean) {
    spawnAdd(sim, mid, 10, [1, 0.62, 0.25], 14, 0.5);
    spawnAdd(sim, mid, 6, [1, 0.9, 0.6], 20, 0.35);
  }
  if (sim.debris.length > 340) sim.debris.splice(0, sim.debris.length - 340);
}

/* ---------------- debris rigid chunks ---------------- */
function stepDebris(sim, dt) {
  for (let i = sim.debris.length - 1; i >= 0; i--) {
    const d = sim.debris[i];
    d.v[1] += GRAVITY * 0.92 * dt;
    d.p[0] += d.v[0] * dt; d.p[1] += d.v[1] * dt; d.p[2] += d.v[2] * dt;
    d.rot[0] += d.av[0] * dt; d.rot[1] += d.av[1] * dt; d.rot[2] += d.av[2] * dt;

    const h = heightAt(d.p[0], d.p[2]);
    const rr = d.r * 0.5;
    if (d.p[1] - rr < h && !d.inWater) {
      const n = normalAt(d.p[0], d.p[2]);
      d.p[1] = h + rr;
      const vn = vdot(d.v, n);
      if (vn < 0) {
        const impact = -vn;
        d.v[0] -= 1.32 * vn * n[0]; d.v[1] -= 1.32 * vn * n[1]; d.v[2] -= 1.32 * vn * n[2];
        d.v[0] *= 0.68; d.v[1] *= 0.68; d.v[2] *= 0.68;
        d.av[0] += rnd(-1, 1) * impact * 0.3;
        d.av[1] += rnd(-1, 1) * impact * 0.3;
        d.av[2] += rnd(-1, 1) * impact * 0.3;
        if (impact > 7) spawnDust(sim, d.p, Math.min(7, (impact * 0.4) | 0), [0.66, 0.60, 0.52], impact * 0.3, impact * 0.22);
        if (impact > 20) spawnAdd(sim, d.p, 5, [1, 0.7, 0.3], 10, 0.3);
      }
    }
    if (!d.inWater && d.p[1] < WATER_Y + 0.4 && Math.abs(d.p[0]) < 20) {
      d.inWater = true;
      addRing(sim, d.p[0], d.p[2], clamp(vdist(d.v, [0, 0, 0]) * 0.06, 0.5, 2));
      spawnSplash(sim, d.p);
    }
    if (d.inWater) {
      d.v[1] += 46 * dt;
      d.v[0] *= 1 - 2.2 * dt; d.v[1] *= 1 - 2.2 * dt; d.v[2] *= 1 - 2.2 * dt;
      d.life -= dt * 1.6;
    }
    d.life -= dt;
    if (d.life <= 0 || d.p[1] < -34) sim.debris.splice(i, 1);
  }
}

/* ---------------- vehicles ---------------- */
function stepVehicles(sim, dt) {
  const st = sim.st;
  if (!st.spine || !st.spineMembers) return;
  const spine = st.spine;
  for (const v of sim.vehicles) {
    if (!v.alive) continue;
    v.s += v.speed * v.dir * dt;
    if (v.s > st.deckLen) v.s -= st.deckLen;
    if (v.s < 0) v.s += st.deckLen;
    const fi = clamp(Math.floor(v.s / 5), 0, spine.length - 2);
    const t = (v.s - fi * 5) / 5;
    const a = sim.nodes[spine[fi]], b = sim.nodes[spine[fi + 1]];
    const mi = st.spineMembers[fi];
    const mBroken = sim.members[mi] && sim.members[mi].broken;
    const slope = Math.abs(b.p[1] - a.p[1]) / Math.max(0.5, Math.abs(b.p[0] - a.p[0]));
    if (mBroken || slope > 0.55 || a.p[1] < 5) {
      v.alive = false;
      const p = [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t) + 0.9, lerp(a.p[2], b.p[2], t) + v.lane];
      sim.debris.push({
        p, v: [(a.v[0] + b.v[0]) / 2, (a.v[1] + b.v[1]) / 2 + 2, (a.v[2] + b.v[2]) / 2],
        rot: [0, 0, 0], av: [rnd(-5, 5), rnd(-3, 3), rnd(-6, 6)],
        size: [1.15, 2.5, 0.7], col: v.col, flags: 0, r: 0.7,
        life: 9, inWater: false,
      });
      spawnAdd(sim, p, 8, [1, 0.75, 0.35], 9, 0.4);
      spawnDust(sim, p, 4, [0.6, 0.6, 0.6], 4, 3);
      continue;
    }
    v.rp = [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t) + 0.92, lerp(a.p[2], b.p[2], t) + v.lane];
    const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1];
    v.rdir = [dx, dy, 0];
  }
}

/* ---------------- wrecking pendulum ---------------- */
function stepPendulum(sim, dt) {
  const P = sim.pendulum;
  if (!P) return;
  const g = -GRAVITY;
  let acc = -(g / P.L) * Math.sin(P.theta) - 0.05 * P.omega;
  if (P.pump > 0 && Math.abs(P.theta) < 1.34) acc += 1.15 * Math.sign(P.omega || 1) * P.pump;
  P.omega += acc * dt;
  P.theta += P.omega * dt;

  const bp = [
    P.pivot[0] + P.L * Math.sin(P.theta),
    P.pivot[1] - P.L * Math.cos(P.theta),
    P.pivot[2],
  ];
  const bv = [P.L * P.omega * Math.cos(P.theta), P.L * P.omega * Math.sin(P.theta), 0];
  const speed = Math.hypot(bv[0], bv[1]);

  /* smash into structure members */
  for (const m of sim.members) {
    if (m.broken) continue;
    const na = sim.nodes[m.a], nb = sim.nodes[m.b];
    const cp = closestPointOnSegment(bp, na.p, nb.p);
    const d = vdist(bp, cp);
    const rad = P.R + m.r;
    if (d < rad) {
      let nx = bp[0] - cp[0], ny = bp[1] - cp[1], nz = bp[2] - cp[2];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const vRel = (bv[0] - (na.v[0] + nb.v[0]) / 2) * nx + (bv[1] - (na.v[1] + nb.v[1]) / 2) * ny + (bv[2] - (na.v[2] + nb.v[2]) / 2) * nz;
      if (vRel < 0) {
        const j = -vRel * 0.5;
        if (!na.fixed) { na.v[0] -= nx * j * 0.6; na.v[1] -= ny * j * 0.6; na.v[2] -= nz * j * 0.6; }
        if (!nb.fixed) { nb.v[0] -= nx * j * 0.6; nb.v[1] -= ny * j * 0.6; nb.v[2] -= nz * j * 0.6; }
        P.omega *= 0.8;
        if (speed > 13) {
          m.dmg += (speed - 13) * 0.1;
          spawnDust(sim, cp, 5, [0.65, 0.6, 0.55], 6, 4);
          spawnAdd(sim, cp, 7, [1, 0.65, 0.3], 12, 0.4);
          if (m.dmg > 1) breakMember(sim, m, false);
        }
      }
    }
  }
  /* terrain + water */
  const th = heightAt(bp[0], bp[2]);
  if (bp[1] - P.R < th) {
    P.omega *= -0.5;
    spawnDust(sim, [bp[0], th + 1, bp[2]], 10, [0.66, 0.6, 0.52], 8, 5);
    sim.shake = Math.max(sim.shake, 0.5);
  }
  if (bp[1] < WATER_Y + 1 && Math.abs(bp[0]) < 20) {
    addRing(sim, bp[0], bp[2], 2.2);
    spawnSplash(sim, bp);
    P.omega *= 0.72;
  }
  P.bp = bp; P.bv = bv;
}

/* ---------------- meteor ---------------- */
function stepMeteor(sim, dt) {
  const M = sim.meteor;
  if (!M) return;
  M.p[0] += M.v[0] * dt; M.p[1] += M.v[1] * dt; M.p[2] += M.v[2] * dt;
  /* fiery trail */
  for (let i = 0; i < 3; i++) {
    sim.add.push({
      p: [M.p[0] + rnd(-1, 1), M.p[1] + rnd(-1, 1), M.p[2] + rnd(-1, 1)],
      v: [rnd(-4, 4) - M.v[0] * 0.06, rnd(-2, 6) - M.v[1] * 0.06, rnd(-4, 4) - M.v[2] * 0.06],
      size: rnd(2.5, 5.5), life: 0, max: rnd(0.3, 0.7),
      col: [1, rnd(0.45, 0.75), 0.15],
    });
  }
  /* impact checks */
  let hit = null;
  const th = heightAt(M.p[0], M.p[2]);
  if (M.p[1] - M.r <= th) hit = [M.p[0], th + 0.5, M.p[2]];
  else if (M.p[1] < WATER_Y + M.r && Math.abs(M.p[0]) < 20) hit = [M.p[0], WATER_Y + 0.4, M.p[2]];
  else {
    for (const m of sim.members) {
      if (m.broken) continue;
      const na = sim.nodes[m.a], nb = sim.nodes[m.b];
      const cp = closestPointOnSegment(M.p, na.p, nb.p);
      if (vdist(M.p, cp) < M.r + m.r + 0.4) { hit = cp; break; }
    }
  }
  if (hit) { explode(sim, hit, hit[1] <= WATER_Y + 1.2 && Math.abs(hit[0]) < 20); sim.meteor = null; }
}

export function explode(sim, p, onWater) {
  sim.shake = 1.25;
  /* flash */
  sim.add.push({ p: [p[0], p[1] + 1, p[2]], v: [0, 2, 0], size: 30, life: 0, max: 0.28, col: [1, 0.85, 0.5] });
  /* sparks */
  for (let i = 0; i < 80; i++) {
    const a = rnd(0, Math.PI * 2), e = rnd(0.1, 1.2);
    const s = rnd(18, 72);
    sim.add.push({
      p: [p[0], p[1] + 0.5, p[2]],
      v: [Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s],
      size: rnd(1.4, 3.4), life: 0, max: rnd(0.5, 1.3),
      col: [1, rnd(0.5, 0.8), rnd(0.1, 0.3)],
    });
  }
  /* dust plume */
  for (let i = 0; i < 46; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(6, 26);
    sim.soft.push({
      p: [p[0] + rnd(-2, 2), p[1] + rnd(0, 2), p[2] + rnd(-2, 2)],
      v: [Math.cos(a) * s, rnd(4, 16), Math.sin(a) * s],
      size: rnd(4, 9), life: 0, max: rnd(2.2, 4.5),
      col: onWater ? [0.75, 0.78, 0.8] : [0.6, 0.53, 0.44], grow: rnd(5, 11),
    });
  }
  /* radial impulse + damage */
  for (const n of sim.nodes) {
    if (n.fixed) continue;
    const dx = n.p[0] - p[0], dy = n.p[1] - p[1], dz = n.p[2] - p[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < 700) {
      const d = Math.sqrt(d2) + 0.001;
      const imp = Math.min(55, 1500 / (d2 + 9));
      n.v[0] += dx / d * imp; n.v[1] += dy / d * imp + imp * 0.3; n.v[2] += dz / d * imp;
    }
  }
  for (const m of sim.members) {
    if (m.broken) continue;
    const na = sim.nodes[m.a], nb = sim.nodes[m.b];
    const mx = (na.p[0] + nb.p[0]) / 2 - p[0], my = (na.p[1] + nb.p[1]) / 2 - p[1], mz = (na.p[2] + nb.p[2]) / 2 - p[2];
    const d2 = mx * mx + my * my + mz * mz;
    if (d2 < 260) m.dmg += 2.6;
    else if (d2 < 760) m.dmg += 0.9;
  }
  if (onWater) {
    addRing(sim, p[0], p[2], 2.6);
    spawnSplash(sim, p);
  } else {
    sim.decals.push({ x: p[0], z: p[2], r: rnd(8, 11), t0: sim.time });
    if (sim.decals.length > 14) sim.decals.shift();
  }
}

/* ---------------- aqueduct channel breaches ---------------- */
function stepChannel(sim, dt) {
  if (!sim.chanFlow) return;
  sim.fallClock += dt;
  const emit = sim.fallClock > 0.033;
  if (emit) sim.fallClock = 0;
  for (const seg of sim.chanFlow) {
    const m = sim.members[seg.m];
    if (!m.broken) continue;
    const a = sim.nodes[seg.a], b = sim.nodes[seg.b];
    const bp = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2];
    if (bp[1] < 30) {
      /* cascading waterfall */
      if (emit) {
        for (let i = 0; i < 3; i++) {
          sim.add.push({
            p: [bp[0] + rnd(-1.4, 1.4), bp[1], bp[2] + rnd(-1.2, 1.2)],
            v: [rnd(-2, 2), rnd(-6, -1), rnd(-2.5, 2.5)],
            size: rnd(1.2, 2.6), life: 0, max: rnd(0.8, 1.5),
            col: [0.55, 0.82, 0.92],
          });
        }
      }
      seg.timer -= dt;
      if (seg.timer <= 0 && bp[1] > 2) {
        seg.timer = 0.45;
        addRing(sim, bp[0], bp[2], 1.4);
        spawnSplash(sim, [bp[0], WATER_Y + 0.3, bp[2]]);
      }
    }
  }
}

/* ---------------- particles / rings / decals ---------------- */
function spawnDust(sim, p, n, col, spread = 5, up = 3.5) {
  for (let i = 0; i < n; i++) {
    sim.soft.push({
      p: [p[0] + rnd(-0.6, 0.6), p[1] + rnd(-0.4, 0.6), p[2] + rnd(-0.6, 0.6)],
      v: [rnd(-spread, spread), rnd(1, up + 2), rnd(-spread, spread)],
      size: rnd(2.5, 6), life: 0, max: rnd(1.8, 3.6), col, grow: rnd(3.5, 8),
    });
  }
  if (sim.soft.length > 2600) sim.soft.splice(0, sim.soft.length - 2600);
}
function spawnAdd(sim, p, n, col, speed = 12, life = 0.5) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), e = rnd(-0.4, 1.2);
    const s = rnd(speed * 0.4, speed);
    sim.add.push({
      p: [p[0], p[1], p[2]],
      v: [Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 2, Math.sin(a) * Math.cos(e) * s],
      size: rnd(1, 2.6), life: 0, max: rnd(life * 0.6, life * 1.4), col,
    });
  }
  if (sim.add.length > 2200) sim.add.splice(0, sim.add.length - 2200);
}
function spawnSplash(sim, p) {
  for (let i = 0; i < 14; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(3, 13);
    sim.add.push({
      p: [p[0], Math.max(p[1], WATER_Y + 0.2), p[2]],
      v: [Math.cos(a) * s * 0.5, rnd(6, 17), Math.sin(a) * s * 0.5],
      size: rnd(1, 2.4), life: 0, max: rnd(0.5, 1.1), col: [0.72, 0.9, 0.98],
    });
  }
}
function addRing(sim, x, z, s) {
  sim.rings.push({ x, z, t0: sim.time, s: clamp(s, 0.3, 3) });
  if (sim.rings.length > 24) sim.rings.shift();
}
function stepParticles(sim, dt) {
  for (let i = sim.soft.length - 1; i >= 0; i--) {
    const p = sim.soft[i];
    p.life += dt;
    if (p.life >= p.max) { sim.soft.splice(i, 1); continue; }
    p.v[1] += 1.6 * dt;
    p.v[0] *= 1 - 1.5 * dt; p.v[1] *= 1 - 0.8 * dt; p.v[2] *= 1 - 1.5 * dt;
    p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
    p.size += (p.grow || 4) * dt;
  }
  for (let i = sim.add.length - 1; i >= 0; i--) {
    const p = sim.add[i];
    p.life += dt;
    if (p.life >= p.max) { sim.add.splice(i, 1); continue; }
    p.v[1] += GRAVITY * 0.5 * dt;
    p.v[0] *= 1 - 0.5 * dt; p.v[2] *= 1 - 0.5 * dt;
    p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
  }
}
function stepRings(sim) {
  for (let i = sim.rings.length - 1; i >= 0; i--) {
    if (sim.time - sim.rings[i].t0 > 5) sim.rings.splice(i, 1);
  }
  for (let i = sim.decals.length - 1; i >= 0; i--) {
    if (sim.time - sim.decals[i].t0 > 30) sim.decals.splice(i, 1);
  }
}

/* ---------------- assembly rise ---------------- */
function updateAssembly(sim) {
  const t = sim.assembly;
  for (const n of sim.nodes) {
    const d = n.asm * 0.45;
    const e = easeOutCubic(clamp((t - d) / 0.55, 0, 1));
    const jx = ((n.asm * 13.7) % 1 - 0.5) * 9;
    const jz = ((n.asm * 7.31) % 1 - 0.5) * 9;
    n.p[0] = n.base[0] + jx * (1 - e);
    n.p[1] = n.base[1] - 36 * (1 - e);
    n.p[2] = n.base[2] + jz * (1 - e);
    n.v[0] = n.v[1] = n.v[2] = 0;
  }
}