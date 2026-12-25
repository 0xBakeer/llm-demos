/* STRATA FRACTURE — real-time structural solver and progressive failure. */

import { canyonHeight, isInRiver, WATER_Y } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function closestPointOnSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const denom = abx * abx + aby * aby + abz * abz;
  const t = denom > 1e-9 ? clamp((apx * abx + apy * aby + apz * abz) / denom, 0, 1) : 0;
  return {
    x: ax + abx * t,
    y: ay + aby * t,
    z: az + abz * t,
    t,
  };
}

export class StructuralSystem {
  constructor(structure, options = {}) {
    this.structure = structure;
    this.nodes = structure.nodes;
    this.beams = structure.beams;
    this.time = 0;
    this.enabled = true;
    this.materialStrength = options.materialStrength ?? 1;
    this.stressGain = options.stressGain ?? 0.6;
    this.settleTime = options.settleTime ?? 1.15;
    this.gravity = options.gravity ?? 9.81;
    this.gravityRamp = 0;
    this.bendStiffness = options.bendStiffness ?? 0;
    this.bendMaxCorrection = options.bendMaxCorrection ?? 0.075;
    this.iterations = options.iterations ?? 12;
    this.substeps = options.substeps ?? 4;
    this.stiffnessScale = options.stiffnessScale ?? 1.0;
    this.events = [];
    this.brokenCount = 0;

    this.quakeTimer = 0;
    this.quakeDuration = 0;
    this.quakeIntensity = 0.65;
    this.quakeEnvelope = 0;
    this.quakePhase = 0;
    this.faultShift = 0;
    this.quakeAmp = 0;

    this.windTimer = 0;
    this.windDuration = 0;
    this.windEnvelope = 0;

    this.reset();
    this.setMaterialStrength(this.materialStrength);
  }

  reset() {
    for (const node of this.nodes) {
      node.x = node.baseX;
      node.y = node.baseY;
      node.z = node.baseZ;
      node.px = node.x;
      node.py = node.y;
      node.pz = node.z;
      node.vx = 0;
      node.vy = 0;
      node.vz = 0;
      node.inWater = node.baseY < WATER_Y && isInRiver(node.baseX, node.baseZ);
      node.groundCollision = node.baseY > canyonHeight(node.baseX, node.baseZ) + 3.5;
      node.splashCooldown = 0;
      node.impactCooldown = 0;
    }
    for (const beam of this.beams) {
      beam.broken = false;
      beam.hidden = false;
      beam.stress = 0;
      beam.stressSigned = 0;
      beam.load = 0;
      beam.signedLoad = 0;
      beam.bendLoad = 0;
      beam.overstress = 0;
      beam.lambdaSum = 0;
      beam.signedLambda = 0;
    }
    this.brokenCount = 0;
    this.events.length = 0;
  }

  setMaterialStrength(value) {
    this.materialStrength = clamp(value, 0.2, 3);
    for (const beam of this.beams) {
      beam.capacity = beam.baseCapacity * this.materialStrength;
    }
  }

  setStressGain(value) {
    this.stressGain = Math.max(0.1, value);
  }

  triggerQuake(intensity = 0.65, duration = 7.5) {
    this.quakeIntensity = clamp(intensity, 0, 1.6);
    this.quakeDuration = duration;
    this.quakeTimer = duration;
    this.events.push({ type: 'quakeStart', intensity: this.quakeIntensity, duration });
  }

  triggerWind(duration = 9.5) {
    this.windDuration = duration;
    this.windTimer = duration;
    this.events.push({ type: 'windStart', duration });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  updateEnvironment(dt, simTime) {
    this.time = simTime;
    this.quakePhase += dt * (7.5 + this.quakeIntensity * 9.0);

    if (this.quakeTimer > 0) {
      this.quakeTimer = Math.max(0, this.quakeTimer - dt);
      const elapsed = this.quakeDuration - this.quakeTimer;
      const fadeIn = clamp(elapsed / 0.8, 0, 1);
      const fadeOut = clamp(this.quakeTimer / 1.4, 0, 1);
      this.quakeEnvelope = fadeIn * fadeOut;
    } else {
      this.quakeEnvelope *= Math.exp(-dt * 4.0);
    }

    const targetFault = this.quakeTimer > 0
      ? this.quakeIntensity * 2.35 * this.quakeEnvelope * (0.72 + 0.28 * Math.sin(this.quakePhase * 0.63))
      : 0;
    this.faultShift += (targetFault - this.faultShift) * (1 - Math.exp(-dt * 5.0));
    this.quakeAmp = this.quakeTimer > 0
      ? this.quakeIntensity * 0.42 * this.quakeEnvelope
      : this.quakeAmp * Math.exp(-dt * 4.0);

    if (this.windTimer > 0) {
      this.windTimer = Math.max(0, this.windTimer - dt);
      const elapsed = this.windDuration - this.windTimer;
      this.windEnvelope = clamp(elapsed / 1.2, 0, 1) * clamp(this.windTimer / 1.8, 0, 1);
    } else {
      this.windEnvelope *= Math.exp(-dt * 2.5);
    }
  }

  step(dt, simTime) {
    if (!this.enabled || dt <= 0) return;
    dt = Math.min(dt, 0.034);
    this.settleTime = Math.max(0, this.settleTime - dt);
    this.gravityRamp = Math.min(1, this.gravityRamp + dt / 1.15);
    this.updateEnvironment(dt, simTime);

    const substeps = this.substeps;
    const h = dt / substeps;
    const q = this.quakeEnvelope * this.quakeIntensity;
    const wind = this.windEnvelope;

    for (let s = 0; s < substeps; s++) {
      for (const node of this.nodes) {
        node.px = node.x;
        node.py = node.y;
        node.pz = node.z;
        node.splashCooldown = Math.max(0, node.splashCooldown - h);
        node.impactCooldown = Math.max(0, node.impactCooldown - h);
      }

      for (const beam of this.beams) {
        beam.lambdaSum = 0;
        beam.signedLambda = 0;
      }

      /* External accelerations and pinned plate motion. */      for (const node of this.nodes) {
        if (node.pinned) {
          const side = node.side;
          const ox = side * this.faultShift;
          const oy = Math.sin(this.quakePhase * 13.0 + node.baseZ * 0.35 + side * 2.0) * this.quakeAmp * 0.7;
          const oz = Math.cos(this.quakePhase * 9.0 + node.baseX * 0.2) * this.quakeAmp * 0.35;
          node.x = node.baseX + ox;
          node.y = node.baseY + oy;
          node.z = node.baseZ + oz;
          node.vx = (node.x - node.px) / h;
          node.vy = (node.y - node.py) / h;
          node.vz = (node.z - node.pz) / h;
          continue;
        }

        let ax = 0;
        let ay = -this.gravity * this.gravityRamp;
        let az = 0;

        if (q > 0.0001) {
          ax += Math.sin(this.quakePhase * 1.7 + node.baseZ * 0.3) * q * 15.0
              + Math.sin(this.quakePhase * 0.71 + node.baseX * 0.11) * q * 6.0;
          ay += Math.sin(this.quakePhase * 2.3 + node.baseX * 0.2) * q * 9.0;
          az += Math.cos(this.quakePhase * 1.9 + node.baseX * 0.4) * q * 12.0;
        }

        if (wind > 0.0001) {
          const gust = 0.72 + 0.28 * Math.sin(simTime * 4.6 + node.baseX * 0.33);
          const torsion = 1.0 + 0.55 * Math.sin(simTime * 5.2 + node.baseX * 0.5 + node.baseY * 0.2);
          ax += Math.cos(simTime * 1.7 + node.baseZ * 0.5) * wind * 2.8 * node.windFactor;
          ay += Math.sin(simTime * 3.1 + node.baseX * 0.4) * wind * 1.1 * node.windFactor;
          az += Math.sin(simTime * 2.3 + node.baseX * 0.28 + node.baseY * 0.15)
              * wind * 10.5 * node.windFactor * gust * torsion;
        }

        /* Gentle ambient breeze: slow lateral micro-sway even when no gale is active. */
        const breeze = 0.055 * (0.55 + 0.45 * Math.sin(simTime * 0.47 + 1.3));
        az += Math.sin(simTime * 0.83 + node.baseX * 0.16 + node.baseZ * 0.3) * breeze * node.windFactor;
        ax += Math.cos(simTime * 0.61 + node.baseZ * 0.22) * breeze * 0.3 * node.windFactor;

        node.vx += ax * h;
        node.vy += ay * h;
        node.vz += az * h;
        const drag = Math.exp(-h * 0.35);
        node.vx *= drag;
        node.vy *= drag;
        node.vz *= drag;
        node.x += node.vx * h;
        node.y += node.vy * h;
        node.z += node.vz * h;
      }

      for (const node of this.nodes) {
        node.ix = node.x;
        node.iy = node.y;
        node.iz = node.z;
      }

      /* Distance constraints. */
      for (let iter = 0; iter < this.iterations; iter++) {
        for (let bi = 0; bi < this.beams.length; bi++) {
          const beam = this.beams[bi];
          if (beam.broken || beam.hidden || beam.visualOnly) continue;
          const A = this.nodes[beam.a];
          const B = this.nodes[beam.b];
          const wA = A.invMass;
          const wB = B.invMass;
          const wSum = wA + wB;
          if (wSum <= 0) continue;

          const dx = B.x - A.x;
          const dy = B.y - A.y;
          const dz = B.z - A.z;
          const len = Math.hypot(dx, dy, dz);
          if (len < 1e-7) continue;
          const diff = len - beam.rest;
          const stiffness = Math.min(1, beam.stiffness * this.stiffnessScale);
          const correction = (diff * stiffness) / wSum;
          const nx = dx / len;
          const ny = dy / len;
          const nz = dz / len;

          A.x += nx * correction * wA;
          A.y += ny * correction * wA;
          A.z += nz * correction * wA;
          B.x -= nx * correction * wB;
          B.y -= ny * correction * wB;
          B.z -= nz * correction * wB;
        }
      }

      if (this.bendStiffness > 0) this.solveBendingConstraints();

      /* PBD velocity update and collisions. */
      for (const node of this.nodes) {
        if (node.pinned) continue;
        node.vx = ((node.x - node.px) / h) * 0.992;
        node.vy = ((node.y - node.py) / h) * 0.992;
        node.vz = ((node.z - node.pz) / h) * 0.992;

        const speed = Math.hypot(node.vx, node.vy, node.vz);
        if (speed > 80) {
          const f = 80 / speed;
          node.vx *= f; node.vy *= f; node.vz *= f;
        }

        const ground = canyonHeight(node.x, node.z);
        if (node.groundCollision && node.y < ground + 0.16) {
          const impact = Math.abs(node.vy);
          node.y = ground + 0.16;
          if (node.vy < 0) node.vy *= -0.16;
          node.vx *= 0.82;
          node.vz *= 0.82;
          if (impact > 5.5 && node.impactCooldown <= 0) {
            node.impactCooldown = 0.45;
            this.events.push({
              type: 'impact',
              point: [node.x, ground + 0.1, node.z],
              strength: clamp(impact / 18, 0.25, 1.4),
              material: 'rock',
            });
          }
        }

        if (node.y < WATER_Y && isInRiver(node.x, node.z)) {
          if (!node.inWater) {
            node.inWater = true;
            if (node.splashCooldown <= 0) {
              node.splashCooldown = 0.55;
              this.events.push({
                type: 'splash',
                point: [node.x, WATER_Y, node.z],
                strength: clamp(Math.abs(node.vy) / 12 + 0.35, 0.35, 1.6),
              });
            }
          }
          node.vx *= 0.965;
          node.vy *= 0.965;
          node.vz *= 0.965;
        } else if (node.y > WATER_Y + 0.4) {
          node.inWater = false;
        }

        if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || !Number.isFinite(node.z)) {
          node.x = node.baseX;
          node.y = node.baseY;
          node.z = node.baseZ;
          node.vx = node.vy = node.vz = 0;
        }
      }

      /* Net constraint correction gives an iteration-independent load estimate. */
      for (const beam of this.beams) {
        if (beam.broken || beam.hidden || beam.visualOnly) continue;
        const A = this.nodes[beam.a];
        const B = this.nodes[beam.b];
        const wSum = A.invMass + B.invMass;
        if (wSum <= 0) continue;
        const len0 = Math.hypot(A.ix - B.ix, A.iy - B.iy, A.iz - B.iz);
        const len1 = Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z);
        const delta = len1 - len0;
        const force = Math.abs(delta) / (wSum * h * h);
        const signedForce = -delta / (wSum * h * h);
        beam.load += (force - beam.load) * 0.34;
        beam.signedLoad += (signedForce - beam.signedLoad) * 0.34;
      }
    }

    this.computeBending();
    this.computeStressAndFailure(dt);
  }

  solveBendingConstraints() {
    const stiffness = this.bendStiffness;
    const maxCorrection = this.bendMaxCorrection;

    for (let ni = 0; ni < this.nodes.length; ni++) {
      const node = this.nodes[ni];
      for (const pair of node.pairs) {
        const b1 = this.beams[pair.a];
        const b2 = this.beams[pair.b];
        if (!b1 || !b2) continue;
        if (b1.broken || b2.broken || b1.hidden || b2.hidden || b1.visualOnly || b2.visualOnly) continue;

        const kIdx = b1.a === ni ? b1.b : b1.a;
        const lIdx = b2.a === ni ? b2.b : b2.a;
        const K = this.nodes[kIdx];
        const L = this.nodes[lIdx];
        if (K.pinned && L.pinned) continue;

        let ux = K.x - node.x;
        let uy = K.y - node.y;
        let uz = K.z - node.z;
        let vx = L.x - node.x;
        let vy = L.y - node.y;
        let vz = L.z - node.z;
        const lu = Math.hypot(ux, uy, uz);
        const lv = Math.hypot(vx, vy, vz);
        if (lu < 1e-5 || lv < 1e-5) continue;
        ux /= lu; uy /= lu; uz /= lu;
        vx /= lv; vy /= lv; vz /= lv;

        const dot = clamp(ux * vx + uy * vy + uz * vz, -1, 1);
        const angle = Math.acos(dot);
        const deviation = angle - pair.restAngle;
        if (Math.abs(deviation) < 0.008) continue;

        let px = vx - ux * dot;
        let py = vy - uy * dot;
        let pz = vz - uz * dot;
        const pl = Math.hypot(px, py, pz);
        if (pl < 1e-5) continue;
        px /= pl; py /= pl; pz /= pl;

        let qx = ux - vx * dot;
        let qy = uy - vy * dot;
        let qz = uz - vz * dot;
        const ql = Math.hypot(qx, qy, qz);
        if (ql < 1e-5) continue;
        qx /= ql; qy /= ql; qz /= ql;

        const sign = deviation > 0 ? 1 : -1;
        const correction = Math.min(maxCorrection, Math.abs(deviation) * stiffness);
        const wK = K.invMass;
        const wL = L.invMass;
        const wSum = wK + wL;
        if (wSum <= 0) continue;

        const moveK = correction * sign * (wK / wSum);
        const moveL = correction * sign * (wL / wSum);
        K.x += px * moveK;
        K.y += py * moveK;
        K.z += pz * moveK;
        L.x += qx * moveL;
        L.y += qy * moveL;
        L.z += qz * moveL;
      }
    }
  }

  computeBending() {
    for (const beam of this.beams) {
      if (!beam.broken && !beam.hidden && !beam.visualOnly) beam.bendLoad = 0;
    }

    for (let ni = 0; ni < this.nodes.length; ni++) {
      const node = this.nodes[ni];
      for (const pair of node.pairs) {
        const b1 = this.beams[pair.a];
        const b2 = this.beams[pair.b];
        if (!b1 || !b2) continue;
        if (b1.broken || b2.broken || b1.hidden || b2.hidden || b1.visualOnly || b2.visualOnly) continue;

        const o1 = b1.a === ni ? b1.b : b1.a;
        const o2 = b2.a === ni ? b2.b : b2.a;
        const n1 = this.nodes[o1];
        const n2 = this.nodes[o2];
        let d1x = n1.x - node.x, d1y = n1.y - node.y, d1z = n1.z - node.z;
        let d2x = n2.x - node.x, d2y = n2.y - node.y, d2z = n2.z - node.z;
        const l1 = Math.hypot(d1x, d1y, d1z) || 1;
        const l2 = Math.hypot(d2x, d2y, d2z) || 1;
        d1x /= l1; d1y /= l1; d1z /= l1;
        d2x /= l2; d2y /= l2; d2z /= l2;
        const dot = clamp(d1x * d2x + d1y * d2y + d1z * d2z, -1, 1);
        const angle = Math.acos(dot);
        const deviation = Math.abs(angle - pair.restAngle);
        const bend = deviation * 0.16;
        b1.bendLoad += bend;
        b2.bendLoad += bend;
      }
    }
  }

  computeStressAndFailure(dt) {
    for (let bi = 0; bi < this.beams.length; bi++) {
      const beam = this.beams[bi];
      if (beam.broken || beam.hidden || beam.visualOnly) continue;

      const axial = (beam.load * this.stressGain) / Math.max(1, beam.capacity);
      const bend = beam.bendLoad * 0.35;
      const total = axial + bend;
      beam.stress = clamp(total, 0, 2.4);
      const sign = beam.signedLoad >= 0 ? 1 : -1;
      beam.stressSigned = clamp(sign * axial + beam.bendLoad * 0.12, -2.4, 2.4);

      if (!beam.breakable) continue;
      if (this.settleTime > 0) {
        beam.overstress = 0;
        continue;
      }
      const over = Math.abs(beam.stress) - 1.0;
      if (over > 0) {
        beam.overstress += over * dt * 1.8;
      } else {
        beam.overstress = Math.max(0, beam.overstress - dt * 0.7);
      }

      if (beam.overstress > 0.11 || Math.abs(beam.stress) > 1.72) {
        this.breakBeam(bi, 'stress');
      }
    }
  }

  breakBeam(index, cause = 'stress', point = null) {
    const beam = this.beams[index];
    if (!beam || beam.broken || beam.visualOnly) return false;
    beam.broken = true;
    beam.hidden = true;
    beam.stress = 0;
    beam.stressSigned = 0;
    this.brokenCount++;

    const A = this.nodes[beam.a];
    const B = this.nodes[beam.b];
    const mid = point || [(A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5];
    let dx = B.x - A.x;
    let dy = B.y - A.y;
    let dz = B.z - A.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;

    const recoil = cause === 'cut' ? 9.0 : cause === 'impact' ? 13.0 : 5.0;
    const loadFactor = clamp(1 + Math.abs(beam.load) * 0.012, 1, 2.6);
    if (!A.pinned) {
      A.vx -= dx * recoil * loadFactor * A.invMass;
      A.vy -= dy * recoil * loadFactor * A.invMass;
      A.vz -= dz * recoil * loadFactor * A.invMass;
    }
    if (!B.pinned) {
      B.vx += dx * recoil * loadFactor * B.invMass;
      B.vy += dy * recoil * loadFactor * B.invMass;
      B.vz += dz * recoil * loadFactor * B.invMass;
    }

    this.events.push({
      type: 'break',
      beamIndex: index,
      beam,
      point: mid,
      cause,
      material: beam.material,
      tag: beam.tag,
      color: beam.color,
      width: beam.width,
      depth: beam.depth,
      a: beam.a,
      b: beam.b,
    });
    return true;
  }

  cutBeam(index, point = null) {
    return this.breakBeam(index, 'cut', point);
  }

  applyImpulseAt(center, radius, impulse) {
    const r2 = radius * radius;
    for (const node of this.nodes) {
      if (node.pinned) continue;
      const dx = node.x - center[0];
      const dy = node.y - center[1];
      const dz = node.z - center[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 1;
      const falloff = 1 - d / radius;
      node.vx += (dx / d) * impulse * falloff * node.invMass;
      node.vy += (dy / d) * impulse * falloff * node.invMass + impulse * 0.18 * falloff;
      node.vz += (dz / d) * impulse * falloff * node.invMass;
    }
  }

  damageArea(center, radius, power = 1.0, direction = null) {
    let breaks = 0;
    const r2 = radius * radius;
    for (let bi = 0; bi < this.beams.length; bi++) {
      const beam = this.beams[bi];
      if (beam.broken || beam.hidden || beam.visualOnly || !beam.breakable) continue;
      const A = this.nodes[beam.a];
      const B = this.nodes[beam.b];
      const cp = closestPointOnSegment(center[0], center[1], center[2], A.x, A.y, A.z, B.x, B.y, B.z);
      const dx = cp.x - center[0];
      const dy = cp.y - center[1];
      const dz = cp.z - center[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const falloff = 1 - d / radius;
      const damage = power * falloff;

      let ix = direction ? direction[0] : dx / (d || 1);
      let iy = direction ? direction[1] : dy / (d || 1) + 0.25;
      let iz = direction ? direction[2] : dz / (d || 1);
      const il = Math.hypot(ix, iy, iz) || 1;
      ix /= il; iy /= il; iz /= il;
      const impulse = damage * 24;
      if (!A.pinned) {
        A.vx += ix * impulse * A.invMass;
        A.vy += iy * impulse * A.invMass;
        A.vz += iz * impulse * A.invMass;
      }
      if (!B.pinned) {
        B.vx += ix * impulse * B.invMass;
        B.vy += iy * impulse * B.invMass;
        B.vz += iz * impulse * B.invMass;
      }

      beam.overstress += damage * 1.7;
      if (damage > 0.62 || beam.overstress > 0.42) {
        if (this.breakBeam(bi, 'impact', [cp.x, cp.y, cp.z])) breaks++;
      }
    }
    this.applyImpulseAt(center, radius * 1.15, power * 18);
    return breaks;
  }

  sphereImpact(center, radius, velocity, power = 1.0) {
    const speed = Math.hypot(velocity[0], velocity[1], velocity[2]);
    if (speed < 0.5) return [];
    const dir = [velocity[0] / speed, velocity[1] / speed, velocity[2] / speed];
    const hits = [];
    const r2 = radius * radius;

    for (let bi = 0; bi < this.beams.length; bi++) {
      const beam = this.beams[bi];
      if (beam.broken || beam.hidden || beam.visualOnly || !beam.breakable) continue;
      const A = this.nodes[beam.a];
      const B = this.nodes[beam.b];
      const cp = closestPointOnSegment(center[0], center[1], center[2], A.x, A.y, A.z, B.x, B.y, B.z);
      const dx = cp.x - center[0];
      const dy = cp.y - center[1];
      const dz = cp.z - center[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const reach = radius + Math.max(beam.width, beam.depth) * 0.5;
      if (d2 > reach * reach) continue;

      const d = Math.sqrt(d2);
      const falloff = clamp(1 - d / reach, 0.15, 1);
      const impulse = power * (8 + speed * 1.7) * falloff;
      if (!A.pinned) {
        A.vx += dir[0] * impulse * A.invMass;
        A.vy += dir[1] * impulse * A.invMass;
        A.vz += dir[2] * impulse * A.invMass;
      }
      if (!B.pinned) {
        B.vx += dir[0] * impulse * B.invMass;
        B.vy += dir[1] * impulse * B.invMass;
        B.vz += dir[2] * impulse * B.invMass;
      }
      beam.overstress += power * falloff * (0.5 + speed * 0.035);
      hits.push({ beamIndex: bi, point: [cp.x, cp.y, cp.z], falloff });
      if (beam.overstress > 0.5 || (power > 1.2 && falloff > 0.45)) {
        this.breakBeam(bi, 'impact', [cp.x, cp.y, cp.z]);
      }
    }
    return hits;
  }

  getStressStats() {
    let sum = 0;
    let max = 0;
    let count = 0;
    for (const beam of this.beams) {
      if (beam.broken || beam.hidden || beam.visualOnly) continue;
      sum += Math.abs(beam.stress);
      max = Math.max(max, Math.abs(beam.stress));
      count++;
    }
    return {
      average: count ? sum / count : 0,
      max,
      active: count,
      broken: this.brokenCount,
      total: this.beams.length,
    };
  }
}
