/**
 * Living lantern physics:
 *   - Whale lantern pendulum swing driven by bone motion & blue-hour breeze
 *   - Pointer sweep vortex parting with persistent opening & head-to-tail healing wave
 *   - Once-per-cycle twin blowhole exhale fountain drifting back into the body
 *   - Tap-on-canal rising lantern streams that spiral up & merge into the whale
 *   - Water ripples (taps, fluke dip, calf emergence, skiff sway)
 *   - Patient-viewer lantern calf surprise & glowing window pulse
 */

import { clamp, lerp, smoothstep, sampleWaterHeight, mulberry32 } from './math.js';
import {
  WHALE_CYCLE_S,
  generateWhaleLanternSpecs,
  buildSpineFrameCache,
  updateSpineFrameCache,
  evaluateSpecWorldPos,
  getBlowholePositions,
  getWhaleLightClusters,
  createWhaleCoreMesh,
  updateWhaleCoreMesh,
  generateCalfLanternSpecs,
  getCalfProgress,
  evaluateCalfLanternWorldPos,
} from './whale.js';

export const MAX_RIPPLES = 12;
export const MAX_CARVE_SPHERES = 12;
export const INSTANCE_FLOATS = 16; // 4 x vec4 per lantern

export class LanternSimulation {
  constructor(tierConfig, sceneData) {
    this.sceneData = sceneData;
    this.rand = mulberry32(133709);
    this.maxWhaleCount = tierConfig.whaleCount;
    this.whaleSpecs = generateWhaleLanternSpecs(this.maxWhaleCount);
    this.activeWhaleCount = this.whaleSpecs.length;

    this.frames = buildSpineFrameCache(96);
    this.coreMesh = createWhaleCoreMesh();
    this.calfSpecs = generateCalfLanternSpecs(tierConfig.calfCount);

    // Per-whale-lantern simulation arrays (zero GC inside animation loop)
    const n = this.activeWhaleCount;
    this.anchorX = new Float32Array(n);
    this.anchorY = new Float32Array(n);
    this.anchorZ = new Float32Array(n);
    this.prevAnchorX = new Float32Array(n);
    this.prevAnchorY = new Float32Array(n);
    this.prevAnchorZ = new Float32Array(n);

    // Displacement (pointer parting) + velocity
    this.offX = new Float32Array(n);
    this.offY = new Float32Array(n);
    this.offZ = new Float32Array(n);
    this.velX = new Float32Array(n);
    this.velY = new Float32Array(n);
    this.velZ = new Float32Array(n);

    // Pendulum swing tilt & angular velocity
    this.pendX = new Float32Array(n);
    this.pendZ = new Float32Array(n);
    this.pendVX = new Float32Array(n);
    this.pendVZ = new Float32Array(n);

    // Persistent opening + head-to-tail healing wave state
    this.partAmount = new Float32Array(n);
    this.partAge = new Float32Array(n);
    this.healState = new Float32Array(n); // 0=normal, 1=parted/holding, 2=healing wave active
    this.healFlash = new Float32Array(n);
    this.mergeBoost = new Float32Array(n); // subtle bright warmth when rising canal lanterns join!

    // Active global head-to-tail healing wave sweeping s: 0 -> 1
    this.healWaves = [];
    this.lastPartInteractTime = -999;
    this.isSweeping = false;

    // Carve spheres passed to inner ghost veil shader so blue sky shows cleanly through openings!
    this.carveSpheres = new Float32Array(MAX_CARVE_SPHERES * 4);
    this.sweepTrail = []; // {x, y, z, vx, vy, vz, birth, radius}

    // Dynamic exhale fountain lanterns
    this.exhalePool = [];
    this.maxExhale = tierConfig.exhaleCount;
    this.lastExhaleCycle = -1;
    this.exhaleActiveBoost = 0;

    // Tap-on-canal rising lantern stream pool
    this.streamPool = [];
    this.maxStream = tierConfig.streamCount;

    // Floating river lanterns (toro)
    this.riverLanterns = sceneData.riverLanterns.map((r) => ({ ...r }));
    this.eavesLanterns = sceneData.eavesLanterns.map((e) => ({ ...e }));
    this.skyMotes = sceneData.skyMotes.map((m) => ({ ...m }));

    // Water ripples ring buffer: (x, z, startTime, strength)
    this.ripples = new Float32Array(MAX_RIPPLES * 4);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples[i * 4 + 2] = -999.0;
    }
    this.rippleCursor = 0;
    this.lastFlukeRippleCycle = -1;
    this.lastCalfRippleTime = -999;

    // Dynamic light clusters for water amber ribbons & stone bounce light (8 lights x 8 floats)
    this.lightClusters = new Float32Array(8 * 8);

    // Total capacity for packed GPU instance buffer
    this.totalInstanceCap =
      this.activeWhaleCount +
      this.calfSpecs.length +
      this.maxExhale +
      this.maxStream +
      this.riverLanterns.length +
      this.eavesLanterns.length +
      this.skyMotes.length +
      1; // skiff bow lantern

    this.instanceData = new Float32Array(this.totalInstanceCap * INSTANCE_FLOATS);
    this.glowData = new Float32Array(this.totalInstanceCap * 8); // pos(3), size(1), color(3), alpha(1)
    this.instanceCount = 0;
    this.glowCount = 0;

    // Skiff dynamic state
    this.skiffPos = [5.15, 0.0, 7.65];
    this.skiffYaw = -2.28; // Facing up-canal toward the colossal whale!
    this.skiffPitch = 0;
    this.skiffRoll = 0;
    this.bowLanternWorld = [5.15, 0.72, 7.65];

    // Time tracking
    this.simTime = 0;
    this.patientWarmth = 0; // glows subtly in canal windows during calf visit
    this.lastTapCount = 0;
    this.lastSweepParts = 0;
    this.exhaleEruptions = 0;
    this.calfSeen = false;
    this.calfCenter = [0, -10, -20];

    // Pre-initialize anchors at t=0 so frame 0 has exact mid-breach pose & zero pop
    updateSpineFrameCache(this.frames, 0);
    const tmp = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      evaluateSpecWorldPos(this.whaleSpecs[i], this.frames, 0, tmp);
      this.anchorX[i] = this.prevAnchorX[i] = tmp[0];
      this.anchorY[i] = this.prevAnchorY[i] = tmp[1];
      this.anchorZ[i] = this.prevAnchorZ[i] = tmp[2];
    }
    updateWhaleCoreMesh(this.coreMesh, this.frames, 0);
    // Emit a delicate initial ripple near the tail and one near the skiff so water feels alive immediately
    this.emitRipple(-5.8, 0.5, 0.55);
    this.emitRipple(5.15, 7.65, 0.30);

    // Seed a gentle handful of exhale spark drift wisps at t=0 so first frame feels already breathing
    this.seedAmbientTailSparks();
  }

  seedAmbientTailSparks() {
    for (let i = 0; i < 20; i++) {
      const f = this.frames[Math.floor(lerp(66, 95, this.rand()))];
      this.exhalePool.push({
        x: f.pos[0] + (this.rand() - 0.5) * 2.8,
        y: f.pos[1] - 0.4 + this.rand() * 1.4,
        z: f.pos[2] + (this.rand() - 0.5) * 2.2,
        vx: -0.35 - this.rand() * 0.45,
        vy: 0.15 + (this.rand() - 0.5) * 0.35,
        vz: (this.rand() - 0.5) * 0.35,
        age: this.rand() * 3.2,
        life: 5.5 + this.rand() * 3.5,
        targetIdx: Math.floor(this.rand() * this.activeWhaleCount),
        radius: 0.055 + this.rand() * 0.045,
        seed: this.rand(),
        phase: this.rand() * Math.PI * 2,
        kind: 'drift',
      });
    }
  }

  emitRipple(x, z, strength = 1.0) {
    const base = this.rippleCursor * 4;
    this.ripples[base + 0] = x;
    this.ripples[base + 1] = z;
    this.ripples[base + 2] = this.simTime;
    this.ripples[base + 3] = strength;
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
  }

  /**
   * Tests whether a ray passes near the whale's dynamic spine bounding volume.
   * Returns closest hit point {x, y, z, s, dist} or null.
   */
  intersectWhaleRay(origin, dir, extraRadius = 1.35) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.frames.length; i += 2) {
      const fr = this.frames[i];
      const vx = fr.pos[0] - origin[0];
      const vy = fr.pos[1] - origin[1];
      const vz = fr.pos[2] - origin[2];
      const tProj = vx * dir[0] + vy * dir[1] + vz * dir[2];
      if (tProj <= 0) continue;
      const cx = origin[0] + dir[0] * tProj;
      const cy = origin[1] + dir[1] * tProj;
      const cz = origin[2] + dir[2] * tProj;
      const d = Math.hypot(cx - fr.pos[0], cy - fr.pos[1], cz - fr.pos[2]);
      const bodyR = (i < 46 ? 2.45 : i < 72 ? 1.85 : 1.55) + extraRadius;
      if (d < bodyR && d < bestScore) {
        bestScore = d;
        best = { x: cx, y: cy, z: cz, s: i / (this.frames.length - 1), dist: d };
      }
    }
    return best;
  }

  /**
   * Parts whale lanterns like a current through a school of fish around a 3D sweep ray.
   */
  applyWhaleSweep(origin, dir, moveWorldX, moveWorldY, moveWorldZ, isTouch = false) {
    const moveMag = Math.hypot(moveWorldX, moveWorldY, moveWorldZ);
    const hit = this.intersectWhaleRay(origin, dir, isTouch ? 1.9 : 1.45);
    const focusX = hit ? hit.x : origin[0] + dir[0] * 18.0;
    const focusY = hit ? hit.y : origin[1] + dir[1] * 18.0;
    const focusZ = hit ? hit.z : origin[2] + dir[2] * 18.0;
    const swayRadius = isTouch ? 2.65 : 2.25;
    const swayR2 = swayRadius * swayRadius;

    let touched = 0;
    const mx = moveMag > 1e-4 ? moveWorldX / moveMag : 0;
    const my = moveMag > 1e-4 ? moveWorldY / moveMag : 1;
    const mz = moveMag > 1e-4 ? moveWorldZ / moveMag : 0;

    for (let i = 0; i < this.activeWhaleCount; i++) {
      // Distance from lantern's current world position to camera ray
      const px = this.anchorX[i] + this.offX[i];
      const py = this.anchorY[i] + this.offY[i];
      const pz = this.anchorZ[i] + this.offZ[i];
      const vx = px - origin[0];
      const vy = py - origin[1];
      const vz = pz - origin[2];
      const proj = vx * dir[0] + vy * dir[1] + vz * dir[2];
      if (proj < 1.0 || proj > 60.0) continue;

      const rx = px - (origin[0] + dir[0] * proj);
      const ry = py - (origin[1] + dir[1] * proj);
      const rz = pz - (origin[2] + dir[2] * proj);
      const d2 = rx * rx + ry * ry + rz * rz;
      if (d2 >= swayR2) continue;

      const d = Math.sqrt(d2) + 1e-4;
      const falloff = Math.pow(1.0 - d / swayRadius, 1.35);

      // Radial parting away from the hand + tangential swirling eddy around the motion vector!
      const nrX = rx / d;
      const nrY = ry / d;
      const nrZ = rz / d;

      // Cross product swirl = dir x radial
      const swX = dir[1] * nrZ - dir[2] * nrY;
      const swY = dir[2] * nrX - dir[0] * nrZ;
      const swZ = dir[0] * nrY - dir[1] * nrX;

      const push = (5.8 + Math.min(moveMag * 1.4, 9.0)) * falloff;
      const swirl = (3.4 + Math.min(moveMag * 0.9, 6.5)) * falloff;

      this.velX[i] += nrX * push + swX * swirl + mx * 1.35 * falloff;
      this.velY[i] += nrY * push + swY * swirl + my * 1.35 * falloff;
      this.velZ[i] += nrZ * push + swZ * swirl + mz * 1.35 * falloff;

      // Excite delicate pendulum swing
      this.pendVX[i] += (nrX * 2.5 + swX * 1.8) * falloff;
      this.pendVZ[i] += (nrZ * 2.5 + swZ * 1.8) * falloff;

      this.partAmount[i] = Math.min(1.0, this.partAmount[i] + falloff * 0.85);
      this.partAge[i] = 0;
      this.healState[i] = 1;
      touched++;
    }

    if (touched > 0) {
      this.lastSweepParts += touched;
      this.lastPartInteractTime = this.simTime;
      this.isSweeping = true;
      this.sweepTrail.push({
        x: focusX,
        y: focusY,
        z: focusZ,
        radius: swayRadius * 1.48,
        birth: this.simTime,
      });
      if (this.sweepTrail.length > MAX_CARVE_SPHERES * 2) {
        this.sweepTrail.shift();
      }
    }
    return touched > 0;
  }

  endWhaleSweep() {
    if (this.isSweeping) {
      this.isSweeping = false;
      this.lastPartInteractTime = this.simTime;
    }
  }

  /**
   * Spawns a fresh rising stream of glowing lanterns from a tapped canal water coordinate.
   */
  spawnCanalTapStream(wx, wz) {
    // Clamp gently inside canal navigable width so lanterns lift beautifully from water
    const x = clamp(wx, -9.2, 9.6);
    const z = clamp(wz, -22.5, 13.5);
    this.emitRipple(x, z, 1.0);
    this.lastTapCount++;

    const count = 20;
    for (let i = 0; i < count; i++) {
      if (this.streamPool.length >= this.maxStream) {
        this.streamPool.shift();
      }
      const targetIdx = Math.floor(this.rand() * this.activeWhaleCount);
      const ang = this.rand() * Math.PI * 2;
      const spread = this.rand() * 0.72;
      const sx = x + Math.cos(ang) * spread;
      const sz = z + Math.sin(ang) * spread;
      const wh = sampleWaterHeight(sx, sz, this.simTime).h;
      this.streamPool.push({
        x: sx,
        y: wh + 0.08 + this.rand() * 0.14,
        z: sz,
        vx: Math.cos(ang) * (0.25 + this.rand() * 0.45),
        vy: 1.45 + this.rand() * 1.45 + (i / count) * 0.45,
        vz: Math.sin(ang) * (0.25 + this.rand() * 0.45),
        delay: i * 0.055,
        age: -i * 0.055,
        swirlAngle: ang,
        swirlFreq: 2.2 + this.rand() * 1.4,
        targetIdx,
        radius: 0.095 + this.rand() * 0.06,
        seed: this.rand(),
        phase: this.rand() * Math.PI * 2,
        shape: i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 0,
      });
    }
  }

  /**
   * Triggers the once-per-cycle blowhole fountain of loose lights drifting back into the whale.
   */
  triggerExhaleFountain() {
    const left = [0, 0, 0];
    const right = [0, 0, 0];
    const up = [0, 0, 0];
    getBlowholePositions(this.frames, left, right, up);
    this.exhaleEruptions++;
    this.exhaleActiveBoost = 1.0;

    const count = Math.min(82, this.maxExhale);
    for (let i = 0; i < count; i++) {
      if (this.exhalePool.length >= this.maxExhale) {
        this.exhalePool.shift();
      }
      const isLeft = i % 2 === 0;
      const origin = isLeft ? left : right;
      const sideSign = isLeft ? -1 : 1;
      const spread = 0.25 + this.rand() * 1.15;
      const ang = this.rand() * Math.PI * 2;
      const jetSpeed = 2.6 + this.rand() * 3.1;
      this.exhalePool.push({
        x: origin[0] + (this.rand() - 0.5) * 0.22,
        y: origin[1] + this.rand() * 0.14,
        z: origin[2] + (this.rand() - 0.5) * 0.22,
        vx: up[0] * jetSpeed + Math.cos(ang) * spread - 0.45 + sideSign * 0.35,
        vy: up[1] * jetSpeed + this.rand() * 0.9,
        vz: up[2] * jetSpeed + Math.sin(ang) * spread + sideSign * 0.28,
        age: -this.rand() * 0.55,
        life: 5.2 + this.rand() * 2.8,
        targetIdx: Math.floor(lerp(0.08, 0.72, this.rand()) * this.activeWhaleCount),
        radius: 0.068 + this.rand() * 0.056,
        seed: this.rand(),
        phase: this.rand() * Math.PI * 2,
        kind: 'exhale',
      });
    }
  }

  /**
   * Advances simulation by dt seconds (clamped for tab-switch safety).
   */
  step(dt, reducedMotion = false) {
    const safeDt = clamp(dt, 0.001, 0.05);
    const motionRate = reducedMotion ? 0.45 : 1.0;
    this.simTime += safeDt * motionRate;
    const t = this.simTime;

    // 1. Update animated humpback spine cache & translucent inner ghost core
    updateSpineFrameCache(this.frames, t);
    updateWhaleCoreMesh(this.coreMesh, this.frames, t);
    getWhaleLightClusters(this.frames, t, this.lightClusters);

    // 2. Trigger blowhole exhale fountain cleanly once per cycle (first at ~3.8s inside opening 10s!)
    const exhaleCycleIdx = Math.floor((t - 3.8) / WHALE_CYCLE_S);
    if (t >= 3.8 && exhaleCycleIdx > this.lastExhaleCycle) {
      this.lastExhaleCycle = exhaleCycleIdx;
      this.triggerExhaleFountain();
    }
    this.exhaleActiveBoost = Math.max(0, this.exhaleActiveBoost - safeDt * 0.35);

    // 3. Emit subtle ripple when whale flukes dip closest to the water surface
    const flukeY = this.frames[95].pos[1];
    const flukeCycleIdx = Math.floor(t / WHALE_CYCLE_S);
    if (flukeY < 2.25 && flukeCycleIdx > this.lastFlukeRippleCycle && t > 2.0) {
      this.lastFlukeRippleCycle = flukeCycleIdx;
      this.emitRipple(this.frames[95].pos[0], this.frames[95].pos[2], 0.72);
    }

    // 4. Launch head-to-tail healing ripple ~0.88s after last parting stroke
    let anyParted = false;
    for (let i = 0; i < this.activeWhaleCount; i++) {
      if (this.healState[i] === 1) {
        anyParted = true;
        break;
      }
    }
    if (anyParted && !this.isSweeping && (t - this.lastPartInteractTime) > 0.88) {
      this.healWaves.push({ s: -0.06, speed: 0.72 });
      // Transition waiting lanterns to state 2 (watching for wave pass)
      for (let i = 0; i < this.activeWhaleCount; i++) {
        if (this.healState[i] === 1) this.healState[i] = 2;
      }
    }

    // Advance active healing waves head -> tail (s: 0 -> 1.15)
    for (let w = this.healWaves.length - 1; w >= 0; w--) {
      this.healWaves[w].s += safeDt * this.healWaves[w].speed;
      if (this.healWaves[w].s > 1.25) {
        this.healWaves.splice(w, 1);
      }
    }

    // 5. Update whale lanterns: anchor motion, pendulum physics, swirl opening & head-to-tail heal
    const breezeX = Math.sin(t * 0.72) * 0.22 + Math.sin(t * 1.65) * 0.08;
    const breezeZ = Math.cos(t * 0.58) * 0.16;
    const invDt = 1.0 / safeDt;
    const tmp = [0, 0, 0];

    for (let i = 0; i < this.activeWhaleCount; i++) {
      const sp = this.whaleSpecs[i];
      this.prevAnchorX[i] = this.anchorX[i];
      this.prevAnchorY[i] = this.anchorY[i];
      this.prevAnchorZ[i] = this.anchorZ[i];

      evaluateSpecWorldPos(sp, this.frames, t, tmp);
      this.anchorX[i] = tmp[0];
      this.anchorY[i] = tmp[1];
      this.anchorZ[i] = tmp[2];

      // Body inertial velocity drives real pendulum swing lag!
      const ax = (this.anchorX[i] - this.prevAnchorX[i]) * invDt;
      const az = (this.anchorZ[i] - this.prevAnchorZ[i]) * invDt;
      const targetPX = clamp(-ax * 0.12 + breezeX * sp.pendLen * 2.4 + Math.sin(t * 1.45 + sp.phase) * 0.12, -0.55, 0.55);
      const targetPZ = clamp(-az * 0.12 + breezeZ * sp.pendLen * 2.4 + Math.cos(t * 1.18 + sp.phase) * 0.10, -0.55, 0.55);

      this.pendVX[i] += (targetPX - this.pendX[i]) * 20.0 * safeDt;
      this.pendVZ[i] += (targetPZ - this.pendZ[i]) * 20.0 * safeDt;
      this.pendVX[i] *= Math.exp(-4.6 * safeDt);
      this.pendVZ[i] *= Math.exp(-4.6 * safeDt);
      this.pendX[i] = clamp(this.pendX[i] + this.pendVX[i] * safeDt, -0.78, 0.78);
      this.pendZ[i] = clamp(this.pendZ[i] + this.pendVZ[i] * safeDt, -0.78, 0.78);

      // Parting & healing ripple physics
      const hs = this.healState[i];
      if (hs === 1 || hs === 2) {
        this.partAge[i] += safeDt;
        const laneS = sp.kind === 'body' ? sp.s : sp.kind === 'pec' ? 0.28 + sp.u * 0.14 : 0.96;

        // Check if any healing wave crosses this lantern from head (0) -> tail (1)
        let triggeredHeal = false;
        if (hs === 2) {
          for (let w = 0; w < this.healWaves.length; w++) {
            if (this.healWaves[w].s >= laneS) {
              triggeredHeal = true;
              break;
            }
          }
        }
        if (triggeredHeal) {
          this.healState[i] = 3; // spring-healing home with luminous ripple!
          this.healFlash[i] = 1.0;
        } else {
          // Hold open persistently with gentle swirling eddy drift around the hand
          const swirlX = -this.offZ[i] * 0.35;
          const swirlZ = this.offX[i] * 0.35;
          this.velX[i] = (this.velX[i] + swirlX * safeDt) * Math.exp(-2.8 * safeDt);
          this.velY[i] = (this.velY[i] + Math.sin(t * 2.2 + sp.phase) * 0.25 * safeDt) * Math.exp(-2.8 * safeDt);
          this.velZ[i] = (this.velZ[i] + swirlZ * safeDt) * Math.exp(-2.8 * safeDt);
          // Clamp maximum opening radius so fish-school edge stays coherent
          const mag = Math.hypot(this.offX[i], this.offY[i], this.offZ[i]);
          if (mag > 3.1) {
            const pull = (mag - 3.1) * 4.0 * safeDt;
            this.velX[i] -= (this.offX[i] / mag) * pull;
            this.velY[i] -= (this.offY[i] / mag) * pull;
            this.velZ[i] -= (this.offZ[i] / mag) * pull;
          }
        }
      } else if (hs === 3) {
        // Damped harmonic spring snapping gracefully back along the head-to-tail wave
        const k = 15.5;
        this.velX[i] -= this.offX[i] * k * safeDt;
        this.velY[i] -= this.offY[i] * k * safeDt;
        this.velZ[i] -= this.offZ[i] * k * safeDt;
        const damp = Math.exp(-4.8 * safeDt);
        this.velX[i] *= damp;
        this.velY[i] *= damp;
        this.velZ[i] *= damp;
        this.partAmount[i] = Math.max(0, this.partAmount[i] - safeDt * 1.45);
        if (Math.hypot(this.offX[i], this.offY[i], this.offZ[i]) < 0.025 && Math.hypot(this.velX[i], this.velY[i], this.velZ[i]) < 0.06) {
          this.offX[i] = this.offY[i] = this.offZ[i] = 0;
          this.velX[i] = this.velY[i] = this.velZ[i] = 0;
          this.healState[i] = 0;
          this.partAmount[i] = 0;
        }
      }

      this.offX[i] += this.velX[i] * safeDt;
      this.offY[i] += this.velY[i] * safeDt;
      this.offZ[i] += this.velZ[i] * safeDt;

      this.healFlash[i] = Math.max(0, this.healFlash[i] - safeDt * 1.65);
      this.mergeBoost[i] = Math.max(0, this.mergeBoost[i] - safeDt * 0.9);
    }

    // 6. Update carve spheres for inner translucent veil openings
    for (let i = 0; i < MAX_CARVE_SPHERES; i++) {
      this.carveSpheres[i * 4 + 3] = 0;
    }
    const now = this.simTime;
    for (let i = this.sweepTrail.length - 1; i >= 0; i--) {
      const s = this.sweepTrail[i];
      if (now - s.birth > 2.6) {
        this.sweepTrail.splice(i, 1);
      }
    }
    const activeTrail = this.sweepTrail.slice(-MAX_CARVE_SPHERES);
    for (let i = 0; i < activeTrail.length; i++) {
      const s = activeTrail[i];
      const fade = 1.0 - smoothstep(1.2, 2.6, now - s.birth);
      this.carveSpheres[i * 4 + 0] = s.x;
      this.carveSpheres[i * 4 + 1] = s.y;
      this.carveSpheres[i * 4 + 2] = s.z;
      this.carveSpheres[i * 4 + 3] = s.radius * fade;
    }

    // 7. Update exhale fountain particles (arc up, blossom, drift back into the whale!)
    for (let i = this.exhalePool.length - 1; i >= 0; i--) {
      const p = this.exhalePool[i];
      p.age += safeDt;
      if (p.age < 0) continue;
      const frac = p.age / p.life;
      if (frac >= 1.0) {
        if (p.kind === 'exhale') {
          this.mergeBoost[p.targetIdx] = Math.min(1.0, this.mergeBoost[p.targetIdx] + 0.55);
        }
        this.exhalePool.splice(i, 1);
        continue;
      }

      const tx = this.anchorX[p.targetIdx];
      const ty = this.anchorY[p.targetIdx];
      const tz = this.anchorZ[p.targetIdx];
      if (frac < 0.36) {
        // Buoyant fountain eruption & gentle wind curl
        p.vx += (breezeX * 0.65 + Math.sin(t * 1.9 + p.phase) * 0.4) * safeDt;
        p.vy -= 1.35 * safeDt;
        p.vz += (breezeZ * 0.55 + Math.cos(t * 1.5 + p.phase) * 0.35) * safeDt;
        const drag = Math.exp(-0.95 * safeDt);
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
      } else {
        // Drift magically back home into the whale's luminous body!
        const pull = smoothstep(0.34, 0.92, frac) * 9.5;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const dz = tz - p.z;
        const dist = Math.hypot(dx, dy, dz) + 1e-4;
        p.vx += ((dx / dist) * pull + Math.sin(t * 2.2 + p.phase) * 0.55) * safeDt;
        p.vy += ((dy / dist) * pull + Math.cos(t * 1.8 + p.phase) * 0.45) * safeDt;
        p.vz += ((dz / dist) * pull) * safeDt;
        const drag = Math.exp(-2.6 * safeDt);
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
        if (dist < 0.45) {
          this.mergeBoost[p.targetIdx] = Math.min(1.0, this.mergeBoost[p.targetIdx] + 0.6);
          this.exhalePool.splice(i, 1);
          continue;
        }
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;
    }

    // 8. Update tap-on-canal rising lantern streams spiraling gracefully up into the whale
    for (let i = this.streamPool.length - 1; i >= 0; i--) {
      const p = this.streamPool[i];
      p.age += safeDt;
      if (p.age < 0) continue;

      const tx = this.anchorX[p.targetIdx];
      const ty = this.anchorY[p.targetIdx];
      const tz = this.anchorZ[p.targetIdx];
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dz = tz - p.z;
      const dist = Math.hypot(dx, dy, dz) + 1e-4;

      const steer = smoothstep(0.18, 1.35, p.age);
      p.swirlAngle += p.swirlFreq * safeDt;
      const swirlR = (1.0 - smoothstep(0.6, 2.2, p.age)) * 1.25;
      p.vx += ((dx / dist) * (2.6 + steer * 8.5) + Math.cos(p.swirlAngle) * swirlR) * safeDt;
      p.vy += ((dy / dist) * (2.2 + steer * 7.8) + (1 - steer) * 1.8) * safeDt;
      p.vz += ((dz / dist) * (2.6 + steer * 8.5) + Math.sin(p.swirlAngle) * swirlR) * safeDt;
      const drag = Math.exp(-2.15 * safeDt);
      p.vx *= drag; p.vy *= drag; p.vz *= drag;

      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      if (dist < 0.52 || p.age > 5.8) {
        this.mergeBoost[p.targetIdx] = Math.min(1.0, this.mergeBoost[p.targetIdx] + 0.85);
        this.streamPool.splice(i, 1);
      }
    }

    // 9. Update floating river lanterns drifting along the old canal
    for (let i = 0; i < this.riverLanterns.length; i++) {
      const rl = this.riverLanterns[i];
      rl.z += rl.speed * safeDt;
      if (rl.z > 11.4) rl.z = -20.5;
    }

    // 10. Update rocking wooden skiff matching exact canal wave height & slope
    const skiffX = 5.15 + Math.sin(t * 0.28) * 0.14;
    const skiffZ = 7.65 + Math.cos(t * 0.22) * 0.12;
    const sw = sampleWaterHeight(skiffX, skiffZ, t);
    this.skiffPos[0] = skiffX;
    this.skiffPos[1] = sw.h - 0.03;
    this.skiffPos[2] = skiffZ;
    this.skiffPitch = clamp(sw.dhz * 0.82 + Math.sin(t * 1.15) * 0.025, -0.14, 0.14);
    this.skiffRoll = clamp(-sw.dhx * 0.85 + Math.cos(t * 0.92) * 0.03, -0.15, 0.15);

    // Bow lantern hangs delicately from curved bamboo hook at front (+Z local)
    const cy = Math.cos(this.skiffYaw), sy = Math.sin(this.skiffYaw);
    const lx = 0.0, ly = 0.72, lz = 1.62;
    this.bowLanternWorld[0] = skiffX + (lx * cy + lz * sy);
    this.bowLanternWorld[1] = sw.h + ly - this.skiffPitch * lz * 0.8;
    this.bowLanternWorld[2] = skiffZ + (-lx * sy + lz * cy);

    // 11. Patient-viewer surprise: Newborn Lantern Calf glides beneath mother & glows windows!
    const calfProg = getCalfProgress(t);
    if (calfProg >= 0) {
      this.calfSeen = true;
      this.patientWarmth = smoothstep(0.0, 0.25, calfProg) * (1.0 - smoothstep(0.75, 1.0, calfProg));
      if (t - this.lastCalfRippleTime > 3.2 && calfProg < 0.25) {
        this.lastCalfRippleTime = t;
        this.emitRipple(-3.2, -16.5, 0.85);
      }
    } else {
      this.patientWarmth = Math.max(0, this.patientWarmth - safeDt * 0.4);
    }

    // 12. Pack every visible lantern & atmospheric glow sprite into contiguous GPU buffers
    this.packInstances(t, calfProg);
  }

  packInstances(t, calfProg) {
    const inst = this.instanceData;
    const glow = this.glowData;
    let ii = 0;
    let gi = 0;

    const pushLantern = (x, y, z, radius, r, g, b, intensity, shape, ribs, px, pz, seed, phase, healFlash, alpha) => {
      if (ii >= this.totalInstanceCap) return;
      const o = ii * INSTANCE_FLOATS;
      inst[o + 0] = x;
      inst[o + 1] = y;
      inst[o + 2] = z;
      inst[o + 3] = radius;
      inst[o + 4] = r;
      inst[o + 5] = g;
      inst[o + 6] = b;
      inst[o + 7] = intensity;
      inst[o + 8] = shape;
      inst[o + 9] = ribs;
      inst[o + 10] = px;
      inst[o + 11] = pz;
      inst[o + 12] = seed;
      inst[o + 13] = phase;
      inst[o + 14] = healFlash;
      inst[o + 15] = alpha;
      ii++;
    };

    const pushGlow = (x, y, z, size, r, g, b, alpha) => {
      if (gi >= this.totalInstanceCap) return;
      const o = gi * 8;
      glow[o + 0] = x;
      glow[o + 1] = y;
      glow[o + 2] = z;
      glow[o + 3] = size;
      glow[o + 4] = r;
      glow[o + 5] = g;
      glow[o + 6] = b;
      glow[o + 7] = alpha;
      gi++;
    };

    // Subtle traveling bioluminescent wave down the whale during the patient-viewer surprise
    const songGlow = this.patientWarmth * 0.35;

    // A) Hero Whale Lanterns
    for (let i = 0; i < this.activeWhaleCount; i++) {
      const sp = this.whaleSpecs[i];
      const wx = this.anchorX[i] + this.offX[i];
      const wy = this.anchorY[i] + this.offY[i];
      const wz = this.anchorZ[i] + this.offZ[i];

      const flicker = 0.90 + 0.12 * Math.sin(t * (2.6 + sp.seed * 2.1) + sp.phase);
      const songWave = songGlow * (0.5 + 0.5 * Math.sin(t * 1.4 - (sp.s || 0.3) * 8.0));
      const flash = this.healFlash[i] * 0.85 + this.mergeBoost[i] * 0.72;
      // Parted edge lanterns cool subtly while displaced so the sky gap feels poetic
      const partDim = lerp(1.0, 0.78, this.partAmount[i]);
      const intensity = sp.intensity * flicker * partDim + flash * 0.95 + songWave;

      pushLantern(
        wx, wy, wz,
        sp.radius * (1.0 + flash * 0.20),
        sp.color[0] + flash * 0.32,
        sp.color[1] + flash * 0.28,
        sp.color[2] + flash * 0.22,
        intensity,
        sp.shape,
        sp.ribs,
        this.pendX[i],
        this.pendZ[i],
        sp.seed,
        sp.phase,
        this.healFlash[i],
        1.0
      );

      // Very delicate misty glow only on hero jewel/key lanterns so individual ribs & colors stay crisp!
      if (sp.role === 'eye_iris') {
        pushGlow(wx, wy, wz, 0.58, 1.0, 0.78, 0.36, 0.28);
      } else if (i % 14 === 0 || flash > 0.28) {
        pushGlow(
          wx, wy, wz,
          sp.radius * 4.2,
          sp.color[0] * 0.78,
          sp.color[1] * 0.42,
          sp.color[2] * 0.16,
          0.032 + flash * 0.055
        );
      }
    }

    // Whisper-soft warm volumetric haze along the whale's glowing belly & throat
    for (let k = 0; k < 6; k++) {
      const o = k * 8;
      pushGlow(
        this.lightClusters[o + 0],
        this.lightClusters[o + 1],
        this.lightClusters[o + 2],
        k === 1 || k === 2 ? 3.8 : 2.8,
        1.0, 0.42, 0.12,
        k === 1 ? 0.038 : 0.024
      );
    }

    // B) Exhale Blowhole Fountain Lanterns
    for (let i = 0; i < this.exhalePool.length; i++) {
      const p = this.exhalePool[i];
      if (p.age < 0) continue;
      const frac = p.age / p.life;
      const alpha = smoothstep(0.0, 0.08, frac) * (1.0 - smoothstep(0.84, 1.0, frac));
      const hot = 1.0 + (1.0 - smoothstep(0.0, 0.38, frac)) * 0.7;
      pushLantern(
        p.x, p.y, p.z,
        p.radius * (0.85 + Math.sin(frac * Math.PI) * 0.4),
        1.32, 0.96, 0.52,
        hot * alpha,
        1, 4,
        p.vx * 0.09, p.vz * 0.09,
        p.seed, p.phase, 0.25 * (1 - frac), alpha
      );
      pushGlow(p.x, p.y, p.z, p.radius * 4.5, 1.0, 0.56, 0.22, 0.065 * alpha);
    }

    // C) Tap-on-Canal Rising Stream Lanterns
    for (let i = 0; i < this.streamPool.length; i++) {
      const p = this.streamPool[i];
      if (p.age < 0) continue;
      const alpha = smoothstep(0.0, 0.18, p.age);
      pushLantern(
        p.x, p.y, p.z,
        p.radius,
        1.34, 0.90, 0.44,
        1.42 * alpha,
        p.shape, 5,
        clamp(-p.vx * 0.08, -0.5, 0.5),
        clamp(-p.vz * 0.08, -0.5, 0.5),
        p.seed, p.phase, 0.35, alpha
      );
      pushGlow(p.x, p.y, p.z, p.radius * 4.5, 1.0, 0.54, 0.18, 0.075 * alpha);
    }

    // D) Newborn Lantern Calf (patient-viewer surprise!)
    if (calfProg >= 0) {
      const tmp = [0, 0, 0];
      let sumX = 0, sumY = 0, sumZ = 0;
      for (let i = 0; i < this.calfSpecs.length; i++) {
        const sp = this.calfSpecs[i];
        const info = evaluateCalfLanternWorldPos(sp, t, calfProg, this.frames, tmp);
        sumX = info.cx; sumY = info.cy; sumZ = info.cz;
        const fade = info.fade;
        if (fade <= 0.02) continue;
        pushLantern(
          tmp[0], tmp[1], tmp[2],
          sp.radius,
          sp.color[0], sp.color[1], sp.color[2],
          (i === 42 || i === 43 ? 1.85 : 1.18) * fade,
          sp.shape, sp.ribs,
          Math.sin(t * 1.8 + sp.phase) * 0.14,
          Math.cos(t * 1.5 + sp.phase) * 0.10,
          sp.seed, sp.phase, 0.22 * fade, fade
        );
        if (i % 10 === 0) {
          pushGlow(tmp[0], tmp[1], tmp[2], sp.radius * 6.0, 1.0, 0.72, 0.52, 0.095 * fade);
        }
      }
      this.calfCenter[0] = sumX;
      this.calfCenter[1] = sumY;
      this.calfCenter[2] = sumZ;
    }

    // E) Floating canal river lanterns (toro)
    for (let i = 0; i < this.riverLanterns.length; i++) {
      const rl = this.riverLanterns[i];
      const rx = rl.x + Math.sin(t * 0.55 + rl.swayPhase) * rl.swayAmp;
      const wh = sampleWaterHeight(rx, rl.z, t);
      const ry = wh.h + 0.105;
      const flick = 0.88 + 0.14 * Math.sin(t * 3.1 + rl.swayPhase);
      pushLantern(
        rx, ry, rl.z,
        rl.radius,
        1.15, lerp(0.62, 0.80, rl.warmth), 0.30,
        1.25 * flick,
        0, 5,
        clamp(-wh.dhx * 1.2, -0.3, 0.3),
        clamp(-wh.dhz * 1.2, -0.3, 0.3),
        rl.warmth, rl.swayPhase, 0, 1.0
      );
      pushGlow(rx, ry + 0.04, rl.z, rl.radius * 4.8, 1.0, 0.48, 0.15, 0.10 * flick);
    }

    // F) Eaves & stone bridge lanterns
    for (let i = 0; i < this.eavesLanterns.length; i++) {
      const el = this.eavesLanterns[i];
      const flick = 0.90 + 0.12 * Math.sin(t * 2.5 + el.phase);
      pushLantern(
        el.x, el.y, el.z,
        el.radius,
        1.18, 0.68, 0.28,
        1.22 * flick + this.patientWarmth * 0.35,
        0, 6,
        Math.sin(t * 1.1 + el.phase) * 0.12,
        Math.cos(t * 0.9 + el.phase) * 0.08,
        (i * 0.37) % 1, el.phase, 0, 1.0
      );
      pushGlow(el.x, el.y, el.z, el.radius * 6.5, 1.0, 0.62, 0.24, 0.18 * flick);
    }

    // G) Hero Skiff Bow Lantern (unmistakable intimate scale accent!)
    pushLantern(
      this.bowLanternWorld[0],
      this.bowLanternWorld[1],
      this.bowLanternWorld[2],
      0.135,
      1.32, 0.88, 0.44,
      1.55 * (0.94 + 0.08 * Math.sin(t * 3.8)),
      2, 6,
      Math.sin(t * 1.8) * 0.16,
      Math.cos(t * 1.4) * 0.10,
      0.42, 1.1, 0, 1.0
    );
    pushGlow(this.bowLanternWorld[0], this.bowLanternWorld[1], this.bowLanternWorld[2], 0.92, 1.0, 0.52, 0.18, 0.16);

    // H) Delicate drifting twilight embers/sky dust motes (fine star-like sparks)
    for (let i = 0; i < this.skyMotes.length; i++) {
      const m = this.skyMotes[i];
      const mx = m.x + Math.sin(t * 0.35 + m.phase) * 1.1;
      const my = ((m.y + t * m.speedY) % 11.5) + 0.7;
      const tw = 0.50 + 0.50 * Math.sin(t * 2.1 + m.phase * 2.0);
      pushGlow(mx, my, m.z, m.radius * 2.35, 1.0, 0.72, 0.36, 0.24 * tw * m.brightness);
    }

    this.instanceCount = ii;
    this.glowCount = gi;
  }
}
