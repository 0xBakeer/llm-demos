// ═══════════════════════════════════════════════════════════════════════════
//  sim.js — relativistic N-body sandbox
//
//  • Stars integrate the Schwarzschild effective-potential force
//      a = -M·r̂/r² · (1 + 3h²/r²)      (M = rs/2, rs = 1)
//    which yields genuine perihelion precession and strong-field plunge.
//  • Roche-limit tidal disruption sheds incandescent plasma debris that
//    feels the same geodesic gravity + disk drag, spiralling into the disk.
//  • Binary dances radiate gravitational-wave ripples; horizon plunges and
//    mergers ignite polar jets and boost the disk.
//  • Pure math module — no DOM / WebGL dependencies.
// ═══════════════════════════════════════════════════════════════════════════

import { MAX_PARTICLES, PARTICLE_STRIDE } from './renderer.js';

const M_BH = 0.5;            // black-hole mass in rs = 1 units
const HORIZON = 1.02;
const G_MUTUAL = 0.45;       // binary mutual gravity
const GW_K = 3.2;            // gravitational-wave damping strength
const DISK_OUT = 11.0;

export const STAR_TYPES = {
  giant:      { radius: 0.85, mass: 1.4, temp: 3400,  color: [1.00, 0.52, 0.26], size: 1.15, shed: 1.00 },
  supergiant: { radius: 1.05, mass: 2.2, temp: 11500, color: [0.70, 0.84, 1.00], size: 1.35, shed: 1.15 },
  neutron:    { radius: 0.16, mass: 0.9, temp: 26000, color: [0.82, 0.90, 1.00], size: 0.50, shed: 0.22 },
  micro:      { radius: 0.34, mass: 0.5, temp: 7500,  color: [1.00, 0.88, 0.66], size: 0.62, shed: 0.80 },
};

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createSim(pData) {
  // ── particle pool (pData is the interleaved render buffer) ──
  const pVel = new Float32Array(MAX_PARTICLES * 3);
  const pCol = new Float32Array(MAX_PARTICLES * 3);   // base colour
  const pLife = new Float32Array(MAX_PARTICLES);
  const pLife0 = new Float32Array(MAX_PARTICLES);
  const pSize0 = new Float32Array(MAX_PARTICLES);
  let pCount = 0;
  let spawnCursor = 0;

  // ── entities & event state ──
  const stars = [];
  const ripples = [];
  const rips = { a: new Float32Array(32), b: new Float32Array(32) };
  let ripCount = 0;
  let simTime = 0;
  let jetSurge = 0;
  let surgePhase = 0;
  let spikeBoost = 0;
  let stormLevel = 0;
  let storm = null;
  let binary = null;
  let extraCount = 0;   // transient sprites appended by the UI (launch preview)

  // ── particle helpers ─────────────────────────────────────────────────────
  function writeParticle(i, x, y, z, r, g, b, size, life, kind) {
    const o = i * PARTICLE_STRIDE;
    pData[o] = x; pData[o + 1] = y; pData[o + 2] = z;
    pData[o + 3] = r; pData[o + 4] = g; pData[o + 5] = b;
    pData[o + 6] = size; pData[o + 7] = 1; pData[o + 8] = kind;
    pVel[i * 3] = 0; pVel[i * 3 + 1] = 0; pVel[i * 3 + 2] = 0;
    pCol[i * 3] = r; pCol[i * 3 + 1] = g; pCol[i * 3 + 2] = b;
    pLife[i] = life; pLife0[i] = life; pSize0[i] = size;
  }

  function spawnParticle(x, y, z, vx, vy, vz, r, g, b, size, life, kind) {
    let i;
    if (pCount < MAX_PARTICLES) {
      i = pCount++;
    } else {
      i = spawnCursor;
      spawnCursor = (spawnCursor + 1) % MAX_PARTICLES;
    }
    writeParticle(i, x, y, z, r, g, b, size, life, kind);
    pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
    return i;
  }

  function killParticle(i) {
    pCount--;
    if (i !== pCount) {
      const src = pCount * PARTICLE_STRIDE, dst = i * PARTICLE_STRIDE;
      for (let k = 0; k < PARTICLE_STRIDE; k++) pData[dst + k] = pData[src + k];
      pVel[i * 3] = pVel[pCount * 3];
      pVel[i * 3 + 1] = pVel[pCount * 3 + 1];
      pVel[i * 3 + 2] = pVel[pCount * 3 + 2];
      pCol[i * 3] = pCol[pCount * 3];
      pCol[i * 3 + 1] = pCol[pCount * 3 + 1];
      pCol[i * 3 + 2] = pCol[pCount * 3 + 2];
      pLife[i] = pLife[pCount];
      pLife0[i] = pLife0[pCount];
      pSize0[i] = pSize0[pCount];
    }
  }

  // ── event helpers ────────────────────────────────────────────────────────
  function addRipple(x, y, z, amp, speed = 3.5, lambda = 2.6, decay = 0.35) {
    ripples.push({ x, y, z, t0: simTime, amp, speed, lambda, decay });
    if (ripples.length > 8) ripples.shift();
  }

  function triggerJetSurge(amp) {
    jetSurge = Math.min(1.5, jetSurge + amp);
    surgePhase = 0;
  }

  function spawnFlash(x, y, z, size, life) {
    spawnParticle(x, y, z, 0, 0, 0, 0.85, 0.92, 1.0, size, life, 2);
  }

  // ── stars ───────────────────────────────────────────────────────────────
  function spawnStar(typeName, x, y, z, vx, vy, vz) {
    const t = STAR_TYPES[typeName] || STAR_TYPES.giant;
    const rTide = t.radius * 4.5 * Math.cbrt(M_BH / t.mass);
    stars.push({
      type: typeName, t,
      x, y, z, vx, vy, vz,
      rTide,
      stretch: 0,
      shedAcc: 0,
      phase: rand(0, Math.PI * 2),
      alive: true,
    });
    return stars[stars.length - 1];
  }

  function disruptStar(s) {
    const n = Math.floor(450 + 650 * s.stretch) * s.t.shed;
    const sp = Math.hypot(s.vx, s.vy, s.vz) || 0.2;
    const r = Math.hypot(s.x, s.y, s.z) || 1;
    const rx = s.x / r, ry = s.y / r, rz = s.z / r;
    const [cr, cg, cb] = s.t.color;
    for (let k = 0; k < n; k++) {
      let ox = rand(-1, 1), oy = rand(-1, 1), oz = rand(-1, 1);
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox /= ol; oy /= ol; oz /= ol;
      const rad = s.t.radius * (0.6 + 1.8 * s.stretch) * Math.cbrt(Math.random());
      const rel = (ox * rx + oy * ry + oz * rz);
      const kick = rel * s.stretch * 0.34 * sp;
      const heat = 0.12 + 0.28 * Math.random();
      spawnParticle(
        s.x + ox * rad, s.y + oy * rad, s.z + oz * rad,
        s.vx + ox * rand(-0.08, 0.08) + rx * kick + rand(-0.05, 0.05),
        s.vy + oy * rand(-0.08, 0.08) + ry * kick + rand(-0.05, 0.05),
        s.vz + oz * rand(-0.08, 0.08) + rz * kick + rand(-0.05, 0.05),
        cr + (1 - cr) * heat, cg + (1 - cg) * heat, cb + (1 - cb) * heat,
        rand(0.12, 0.30), rand(9, 18), 0
      );
    }
    spawnFlash(s.x, s.y, s.z, 2.3, 0.5);
    spikeBoost = Math.min(3.4, spikeBoost + 1.5);
    triggerJetSurge(0.95);
    s.alive = false;
  }

  function plungeStar(s) {
    const r = Math.hypot(s.x, s.y, s.z) || 1;
    const fx = (s.x / r) * 1.06, fy = (s.y / r) * 1.06, fz = (s.z / r) * 1.06;
    const isNS = s.type === 'neutron';
    spawnFlash(fx, fy, fz, isNS ? 3.0 : 2.5, isNS ? 0.65 : 0.55);
    addRipple(0, 0, 0, isNS ? 2.0 : 1.35, 4.0, 2.4, 0.35);
    spikeBoost = Math.min(3.4, spikeBoost + (isNS ? 1.3 : 1.0));
    triggerJetSurge(isNS ? 1.25 : 1.05);
    s.alive = false;
  }

  // ── orbital integration helpers ─────────────────────────────────────────
  function bhAccel(x, y, z, vx, vy, vz, out) {
    const r2 = x * x + y * y + z * z;
    const r = Math.sqrt(r2);
    const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx;
    const h2 = hx * hx + hy * hy + hz * hz;
    const k = -M_BH * (1 + 3 * h2 / r2) / (r2 * r);
    out[0] = k * x; out[1] = k * y; out[2] = k * z;
  }

  const _a1 = new Float32Array(3), _a2 = new Float32Array(3);

  function integrateStar(s, dt) {
    const nSub = Math.min(30, Math.max(4, Math.ceil(dt / 0.004)));
    const sdt = dt / nSub;
    for (let n = 0; n < nSub; n++) {
      bhAccel(s.x, s.y, s.z, s.vx, s.vy, s.vz, _a1);
      let ax = _a1[0], ay = _a1[1], az = _a1[2];
      if (binary) {
        const o = binary.a === s ? binary.b : (binary.b === s ? binary.a : null);
        if (o && o.alive) {
          const dx = o.x - s.x, dy = o.y - s.y, dz = o.z - s.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(d2) + 1e-4;
          const gk = G_MUTUAL * o.t.mass / (d2 * d);
          ax += gk * dx; ay += gk * dy; az += gk * dz;
        }
      }
      s.vx += ax * sdt; s.vy += ay * sdt; s.vz += az * sdt;
      s.x += s.vx * sdt; s.y += s.vy * sdt; s.z += s.vz * sdt;
    }
  }

  // ── main step ────────────────────────────────────────────────────────────
  function step(dtSim, dtEvent, params) {
    const diskIn = params.diskIn;
    extraCount = 0;
    simTime += dtSim;

    // event decays
    jetSurge *= Math.exp(-dtEvent / 1.5);
    if (jetSurge < 0.004) jetSurge = 0;
    if (jetSurge > 0.03) surgePhase = Math.min(1, surgePhase + dtEvent / 1.3);
    spikeBoost *= Math.exp(-dtEvent / 2.4);
    const stormTarget = storm ? 2.2 : 0;
    stormLevel += (stormTarget - stormLevel) * (1 - Math.exp(-dtEvent / (storm ? 1.6 : 2.6)));

    // ── storm cascade ──
    if (storm) {
      storm.t += dtSim;
      storm.jetTimer -= dtSim;
      if (storm.jetTimer <= 0) { triggerJetSurge(0.4); storm.jetTimer = 1.15; }
      if (storm.t < storm.dur && storm.t >= storm.next) {
        storm.next += rand(0.09, 0.19);
        const th = rand(0, Math.PI * 2);
        const ph = rand(0.35, 2.75);
        const r0 = rand(10, 14);
        const sx = r0 * Math.sin(ph) * Math.cos(th);
        const sy = r0 * Math.cos(ph);
        const sz = r0 * Math.sin(ph) * Math.sin(th);
        const rr = Math.hypot(sx, sy, sz);
        const tx = sz / rr, tz = -sx / rr;             // tangential (disc sense)
        const vt = rand(0.16, 0.25), vr = rand(0.02, 0.09);
        if (Math.random() < 0.55) {
          spawnStar('micro', sx, sy, sz,
            tx * vt - (sx / rr) * vr, -(sy / rr) * vr, tz * vt - (sz / rr) * vr);
        } else {
          for (let k = 0; k < 34; k++) {
            spawnParticle(
              sx + rand(-0.5, 0.5), sy + rand(-0.5, 0.5), sz + rand(-0.5, 0.5),
              tx * vt + rand(-0.1, 0.1), rand(-0.1, 0.1), tz * vt + rand(-0.1, 0.1),
              rand(0.6, 1.0), rand(0.5, 0.8), rand(0.55, 0.9),
              rand(0.08, 0.2), rand(4, 8), 0);
          }
        }
      }
      if (storm.t > storm.dur + 2.5) storm = null;
    }

    // ── stars ──
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      if (!s.alive) { stars.splice(i, 1); continue; }
      integrateStar(s, dtSim);

      const r = Math.hypot(s.x, s.y, s.z);
      s.stretch = smooth(s.rTide * 1.9, s.rTide * 0.85, r);

      // gentle gas drag while skimming the disc → slow secular decay.
      // Acts on the velocity DIFFERENCE vs the local circular flow, so a
      // co-rotating star feels nothing and only genuinely disturbing orbits
      // circularise — an ambient star on a precessing orbit survives.
      // Target speed is this force law's own circular speed v² = M/(r − 3M)
      // (the Newtonian √(M/r) would bleed angular momentum forever).
      const rr = Math.hypot(s.x, s.z);
      const h = 0.045 + 0.10 * smooth(diskIn, DISK_OUT, rr);
      if (Math.abs(s.y) < h * 1.7 && rr > diskIn * 0.9 && rr < DISK_OUT) {
        const vC = Math.sqrt(M_BH / Math.max(rr - 3 * M_BH, 0.12));
        const k = Math.min(0.4, 0.03 * dtSim);
        s.vx -= (s.vx - (s.z / rr) * vC) * k;
        s.vy -= s.vy * k;
        s.vz -= (s.vz + (s.x / rr) * vC) * k;
      }

      // tidal shedding
      if (s.stretch > 0.03) {
        s.shedAcc += (25 + 165 * s.stretch) * s.t.shed * dtSim;
        const sp = Math.hypot(s.vx, s.vy, s.vz) || 0.2;
        const rx = s.x / r, ry = s.y / r, rz = s.z / r;
        const [cr, cg, cb] = s.t.color;
        while (s.shedAcc >= 1) {
          s.shedAcc -= 1;
          let ox = rand(-1, 1), oy = rand(-1, 1), oz = rand(-1, 1);
          const ol = Math.hypot(ox, oy, oz) || 1;
          ox /= ol; oy /= ol; oz /= ol;
          const rad = s.t.radius * (1 + 1.6 * s.stretch) * Math.cbrt(Math.random());
          const rel = ox * rx + oy * ry + oz * rz;
          const kick = rel * s.stretch * 0.30 * sp;
          const heat = 0.25 + 0.4 * Math.random();
          spawnParticle(
            s.x + ox * rad, s.y + oy * rad, s.z + oz * rad,
            s.vx + ox * rand(-0.07, 0.07) + rx * kick,
            s.vy + oy * rand(-0.07, 0.07) + ry * kick,
            s.vz + oz * rand(-0.07, 0.07) + rz * kick,
            cr + (1 - cr) * heat, cg + (1 - cg) * heat, cb + (1 - cb) * heat,
            rand(0.09, 0.24), rand(9, 18), 0);
        }
      }

      if (s.stretch > 0.9 || r < s.rTide * 0.5) { disruptStar(s); continue; }
      if (r < HORIZON) { plungeStar(s); continue; }
    }

    // ── binary dance bookkeeping ──
    if (binary) {
      const { a, b } = binary;
      if (!a.alive || !b.alive) {
        binary = null;
      } else {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < 4.5) {
          const damp = 1 - Math.min(0.4, GW_K * dtSim / (d * d * d));
          a.vx *= damp; a.vy *= damp; a.vz *= damp;
          b.vx *= damp; b.vy *= damp; b.vz *= damp;
        }
        if (d < 6.5) {
          binary.ripTimer -= dtSim;
          if (binary.ripTimer <= 0) {
            binary.ripTimer = 1.6;
            addRipple((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2,
              Math.min(1.2, 0.45 * (6.5 / Math.max(d, 1)) ** 2), 3.5, 2.4, 0.35);
          }
        }
        if (d < (a.t.radius + b.t.radius) * 1.05) {
          // ── merger ──
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
          spawnFlash(mx, my, mz, 3.4, 0.7);
          addRipple(mx, my, mz, 2.4, 4.5, 2.8, 0.35);
          spikeBoost = Math.min(3.4, spikeBoost + 1.8);
          triggerJetSurge(1.4);
          for (let k = 0; k < 420; k++) {
            const th = rand(0, Math.PI * 2), ph2 = Math.acos(rand(-1, 1));
            const sp2 = rand(0.15, 0.6);
            spawnParticle(mx, my, mz,
              Math.sin(ph2) * Math.cos(th) * sp2, Math.cos(ph2) * sp2, Math.sin(ph2) * Math.sin(th) * sp2,
              1.0, rand(0.8, 0.95), rand(0.7, 1.0), rand(0.09, 0.24), rand(4, 9), 0);
          }
          // remnant: a bright compact object that plunges for the finale
          const rem = spawnStar('micro', mx, my, mz,
            (a.vx + b.vx) / 2 * 0.9, (a.vy + b.vy) / 2 * 0.9, (a.vz + b.vz) / 2 * 0.9);
          rem.rTide = 0.4;
          binary = null;
        }
      }
    }

    // ── debris particles ──
    for (let i = pCount - 1; i >= 0; i--) {
      pLife[i] -= dtSim;
      if (pLife[i] <= 0) { killParticle(i); continue; }
      let x = pData[i * PARTICLE_STRIDE];
      let y = pData[i * PARTICLE_STRIDE + 1];
      let z = pData[i * PARTICLE_STRIDE + 2];
      let vx = pVel[i * 3], vy = pVel[i * 3 + 1], vz = pVel[i * 3 + 2];

      const r2 = x * x + y * y + z * z;
      const r = Math.sqrt(r2);
      if (r < HORIZON || r > 55) { killParticle(i); continue; }

      const nSub = r < 2.5 ? 4 : (r < 5 ? 2 : 1);
      const sdt = dtSim / nSub;
      for (let n = 0; n < nSub; n++) {
        bhAccel(x, y, z, vx, vy, vz, _a1);
        vx += _a1[0] * sdt; vy += _a1[1] * sdt; vz += _a1[2] * sdt;
        x += vx * sdt; y += vy * sdt; z += vz * sdt;
      }

      // disc interaction → settle into the plane and circularise into the
      // accretion flow (relative to the local flow, not a vacuum — a vacuum
      // drag would free-fall the tail straight through the horizon)
      const rr = Math.hypot(x, z);
      const h = 0.045 + 0.10 * smooth(diskIn, DISK_OUT, rr);
      if (Math.abs(y) < h * 1.5 && rr > diskIn * 0.9 && rr < DISK_OUT) {
        vy -= y * 3.0 * dtSim;
        const vC = Math.sqrt(M_BH / Math.max(rr - 3 * M_BH, 0.12));
        const k = Math.min(0.5, 0.35 * dtSim);
        vx -= (vx - (z / rr) * vC) * k;
        vz -= (vz + (x / rr) * vC) * k;
      }

      pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
      const o = i * PARTICLE_STRIDE;
      pData[o] = x; pData[o + 1] = y; pData[o + 2] = z;

      // incandescence: debris stays warm amber in the tail and only runs
      // white-hot in the last stretch before the horizon
      const heat = smooth(3.5, 1.4, r) * 0.55;
      pData[o + 3] = pCol[i * 3] + (0.90 - pCol[i * 3]) * heat;
      pData[o + 4] = pCol[i * 3 + 1] + (0.92 - pCol[i * 3 + 1]) * heat;
      pData[o + 5] = pCol[i * 3 + 2] + (1.00 - pCol[i * 3 + 2]) * heat;

      const age = pLife0[i] - pLife[i];
      const alpha = Math.min(1, age * 6) * Math.min(1, pLife[i] * 1.4) * 0.9;
      pData[o + 7] = pData[o + 8] > 1.5 ? alpha * 1.6 : alpha;
      pData[o + 6] = pSize0[i] * (1 + 0.5 * (age / pLife0[i]));
    }

    // ── star sprites (appended after the debris pool) ──
    let w = pCount;
    for (const s of stars) {
      if (w >= MAX_PARTICLES) break;
      const pulse = 1 + 0.06 * Math.sin(simTime * 2.5 + s.phase);
      const shrink = 1 - 0.62 * s.stretch;
      const heat = 0.35 * s.stretch;
      const [cr, cg, cb] = s.t.color;
      const o = w * PARTICLE_STRIDE;
      pData[o] = s.x; pData[o + 1] = s.y; pData[o + 2] = s.z;
      pData[o + 3] = cr + (1 - cr) * heat;
      pData[o + 4] = cg + (1 - cg) * heat;
      pData[o + 5] = cb + (1 - cb) * heat;
      pData[o + 6] = s.t.size * shrink * pulse;
      pData[o + 7] = 1;
      pData[o + 8] = 1;
      w++;
    }

    // ── ripple uniform packing ──
    ripCount = Math.min(8, ripples.length);
    for (let i = 0; i < ripCount; i++) {
      const rp = ripples[i];
      rips.a[i * 4] = rp.x; rips.a[i * 4 + 1] = rp.y; rips.a[i * 4 + 2] = rp.z;
      rips.a[i * 4 + 3] = rp.t0;
      rips.b[i * 4] = rp.amp; rips.b[i * 4 + 1] = rp.speed;
      rips.b[i * 4 + 2] = rp.lambda; rips.b[i * 4 + 3] = rp.decay;
    }
    // retire old ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      if (simTime - ripples[i].t0 > 14) ripples.splice(i, 1);
    }
  }

  // ── presets ───────────────────────────────────────────────────────────────
  function presetTDE() {
    // blue supergiant on a plunging Roche-limit encounter: h² < 3 leaves no
    // centrifugal barrier under the GR force law, so it spirals through the
    // Roche zone and shreds at r ≈ 3 → plasma tail + jet surge (~9 s real)
    spawnStar('supergiant', 5.8, 0.35, 0, -0.012, -0.0007, -0.2275);
    triggerJetSurge(0.35);
  }

  function presetBinary() {
    // fast-infall COM + decaying mutual orbit → relativistic dance → merger
    const a = spawnStar('giant', 10.22, 1.62, 0, -0.607, 0.327, -0.0999);
    const b = spawnStar('supergiant', 8.22, -0.38, 0, -0.072, -0.208, -0.0999);
    binary = { a, b, ripTimer: 0 };
  }

  function presetStorm() {
    storm = { t: 0, next: 0, dur: 6.5, jetTimer: 0.4 };
  }

  function presetQuiescent() {
    stars.length = 0;
    pCount = 0;
    ripples.length = 0;
    ripCount = 0;
    storm = null;
    binary = null;
    spikeBoost = 0;
    stormLevel = 0;
    jetSurge = 0;
    surgePhase = 0;
  }

  // ── orbit integrator for the slingshot preview (shared force law) ───────
  function integrateOrbit(x, y, z, vx, vy, vz, out, maxPts, dt) {
    let n = 0;
    const dt2 = dt / 2;
    while (n < maxPts) {
      const r2 = x * x + y * y + z * z;
      const r = Math.sqrt(r2);
      out[n * 3] = x; out[n * 3 + 1] = y; out[n * 3 + 2] = z;
      n++;
      if (r < 1.05 || r > 46) break;
      bhAccel(x, y, z, vx, vy, vz, _a1);
      const mx = x + vx * dt2, my = y + vy * dt2, mz = z + vz * dt2;
      bhAccel(mx, my, mz, vx + _a1[0] * dt2, vy + _a1[1] * dt2, vz + _a1[2] * dt2, _a2);
      x += (vx + _a1[0] * dt2) * dt;
      y += (vy + _a1[1] * dt2) * dt;
      z += (vz + _a1[2] * dt2) * dt;
      vx += _a2[0] * dt; vy += _a2[1] * dt; vz += _a2[2] * dt;
    }
    return n;
  }

  // ── transient sprite (launch-point marker), appended after star sprites ──
  function appendSprite(x, y, z, r, g, b, size, kind) {
    const idx = pCount + stars.length + extraCount;
    if (idx >= MAX_PARTICLES) return;
    const o = idx * PARTICLE_STRIDE;
    pData[o] = x; pData[o + 1] = y; pData[o + 2] = z;
    pData[o + 3] = r; pData[o + 4] = g; pData[o + 5] = b;
    pData[o + 6] = size; pData[o + 7] = 0.95; pData[o + 8] = kind;
    extraCount++;
  }

  // ── public API ───────────────────────────────────────────────────────────
  return {
    step,
    spawnStar,
    appendSprite,
    presetTDE,
    presetBinary,
    presetStorm,
    presetQuiescent,
    integrateOrbit,
    get renderCount() { return Math.min(MAX_PARTICLES, pCount + stars.length + extraCount); },
    get simTime() { return simTime; },
    get jetSurge() { return jetSurge; },
    get surgePhase() { return surgePhase; },
    get diskBoost() { return Math.min(4.5, 1 + stormLevel + spikeBoost); },
    get ripCount() { return ripCount; },
    rips,
    get starCount() { return stars.length; },
  };
}