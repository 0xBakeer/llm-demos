// Camera orbit inertia, magnetic orb & droplet physics, ripples, and 3D RK4 flux-line ribbon builder.

export const MAX_ORBS = 8;
export const MAX_BRIDGES = 6;
export const MAX_DROPS = 10;
export const MAX_RIPPLES = 10;
const R_POOL = 2.12;
const R_DISH_PICK = 2.48;

// Minimal Float32 column-major 4x4 matrix helpers
function createMat4() {
  return new Float32Array(16);
}

function perspective(out, fovY, aspect, near, far) {
  const f = 1.0 / Math.tan(fovY * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / Math.max(aspect, 0.001);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1.0;
  out[14] = 2.0 * far * near * nf;
  return out;
}

function lookAt(out, eye, target, upHint) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = upHint[1] * zz - upHint[2] * zy;
  let xy = upHint[2] * zx - upHint[0] * zz;
  let xz = upHint[0] * zy - upHint[1] * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-5) {
    xx = 1; xy = 0; xz = 0;
  } else {
    xx /= len; xy /= len; xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[4] = xy; out[8] = xz;  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[1] = yx; out[5] = yy; out[9] = yz;  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[2] = zx; out[6] = zy; out[10] = zz; out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[3] = 0;  out[7] = 0;  out[11] = 0;  out[15] = 1;
  return out;
}

function mulMat4(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4 + 0];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export class FerrofluidSimulation {
  constructor() {
    this.time = 0;
    this.phase = 0;

    // Mode & material controls
    this.mode = 0; // 0 Rosensweig, 1 Spiral, 2 Crystal, 3 Zero-G
    this.modeWeights = new Float32Array([1, 0, 0]);
    this.zeroG = 0;
    this.material = 0; // 0 Mercury, 1 Bismuth, 2 Gold, 3 Cobalt
    this.strength = 1.05;
    this.sharpness = 0.68;
    this.pulseSpeed = 0.95;
    this.showFlux = false;
    this.fluxAlpha = 0;
    this.nextPolarity = 1; // +1 North, -1 South

    // EM Surge envelope
    this.surgeEnergy = 0;
    this.surgeVel = 0;

    // Camera spherical orbit with damped inertia
    this.fov = (38 * Math.PI) / 180;
    this.tanHalfFov = Math.tan(this.fov * 0.5);
    this.camYaw = 0.58;
    this.camPitch = 0.46;
    this.camDist = 7.15;
    this.camTargetY = 0.22;
    this.velYaw = 0;
    this.velPitch = 0;
    this.targetDist = 7.15;
    this.camPos = new Float32Array(3);
    this.camTarget = new Float32Array([0, 0.22, 0]);
    this.camBasis = new Float32Array(9); // columns: right, up, forward
    this.proj = createMat4();
    this.view = createMat4();
    this.viewProj = createMat4();
    this.aspect = 16 / 9;

    // Cursor attractor probe
    this.probeTarget = [0, 0.95, 0];
    this.probePos = [0, 0.95, 0];
    this.probeActive = 0;
    this.probeGoal = 0;
    this.probePress = 0;
    this.probePressGoal = 0;
    this.lastRipplePos = [99, 99];

    // Persistent floating neodymium magnetic orbs
    this.orbs = [];
    this.orbPosUniform = new Float32Array(MAX_ORBS * 4);
    this.orbPolUniform = new Float32Array(MAX_ORBS * 4);

    // Opposite-polarity catenary bridges
    this.bridgeUniform = new Float32Array(MAX_BRIDGES * 4);
    this.bridgeCount = 0;

    // Capillary ripple ring buffer
    this.ripples = new Float32Array(MAX_RIPPLES * 4);
    this.rippleCursor = 0;

    // Orbiting / pinching-off levitating chrome droplets
    this.drops = [];
    this.dropUniform = new Float32Array(MAX_DROPS * 4);
    this._initDroplets();

    // Dynamic upper bound for raymarch cylinder optimization
    this.boundTop = 1.95;

    // Flux line ribbon vertex buffer (dynamic float array: 8 floats/vert: pos3, tan3, side1, prog1, kind1, seed1 -> 10 floats)
    this.fluxStride = 10;
    this.fluxVerts = new Float32Array(24000 * this.fluxStride);
    this.fluxVertexCount = 0;
    this.fluxIndices = new Uint32Array(36000);
    this.fluxIndexCount = 0;
    this.fluxDirty = true;

    this._updateCamera(0.016);
  }

  _initDroplets() {
    this.drops = [];
    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops.push({
        angle: (i / MAX_DROPS) * Math.PI * 2 + Math.random() * 0.4,
        baseR: 0.42 + (i % 5) * 0.30,
        speed: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 4) * 0.11),
        cycle: (i / MAX_DROPS) * 1.0,
        period: 5.5 + (i % 4) * 1.35,
        radiusBase: 0.048 + (i % 3) * 0.018,
        x: 0,
        y: -0.2,
        z: 0,
        r: 0.05,
        wasAirborne: false
      });
    }
  }

  addRipple(x, z, strength = 1.0) {
    const idx = this.rippleCursor * 4;
    this.ripples[idx + 0] = x;
    this.ripples[idx + 1] = z;
    this.ripples[idx + 2] = this.time;
    this.ripples[idx + 3] = strength;
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
  }

  triggerSurge() {
    this.surgeEnergy = Math.min(1.4, this.surgeEnergy + 1.05);
    this.addRipple(0, 0, 1.55);
    // Also spawn subtle satellite ripples from dish perimeter
    const ang = this.time * 1.3;
    this.addRipple(Math.cos(ang) * 0.65, Math.sin(ang) * 0.65, 0.72);
    this.addRipple(-Math.cos(ang) * 0.65, -Math.sin(ang) * 0.65, 0.72);
    // Kick orbiting droplets slightly higher
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (d.cycle > 0.15 && d.cycle < 0.75) {
        d.cycle = Math.min(0.6, d.cycle + 0.06);
      }
    }
  }

  spawnOrb(x, y, z, polarity = null) {
    const pol = polarity !== null ? polarity : this.nextPolarity;
    this.nextPolarity = -pol;

    // Limit max orbs gracefully
    if (this.orbs.length >= MAX_ORBS) {
      this.orbs.shift();
    }

    // Clamp inside sculptural working volume above the dish
    const r = Math.hypot(x, z);
    let px = x;
    let pz = z;
    if (r > 1.78) {
      px *= 1.78 / r;
      pz *= 1.78 / r;
    }

    const orb = {
      x: px,
      y: Math.max(0.76, Math.min(1.75, y)),
      z: pz,
      baseY: Math.max(0.78, Math.min(1.62, y)),
      vx: 0,
      vz: 0,
      radius: 0.15 + Math.random() * 0.025,
      polarity: pol,
      weight: 0.01,
      phaseOffset: Math.random() * Math.PI * 2,
      orbitSpeed: (0.14 + Math.random() * 0.10) * (pol > 0 ? 1 : -1)
    };
    this.orbs.push(orb);
    this.addRipple(px, pz, 0.95);
    this.fluxDirty = true;
    return orb;
  }

  spawnSmartOrb() {
    // Place orbs artfully so opposite polarities pair into arched liquid-metal bridges!
    const count = this.orbs.length;
    const baseAngle = count * 1.95 + 0.4;
    const radius = count === 0 ? 0.82 : 0.72 + (count % 3) * 0.28;
    const y = this.mode === 3 ? 1.15 + (count % 2) * 0.34 : 0.94 + (count % 3) * 0.16;
    return this.spawnOrb(Math.cos(baseAngle) * radius, y, Math.sin(baseAngle) * radius);
  }

  clearOrbs() {
    for (const o of this.orbs) {
      this.addRipple(o.x, o.z, 0.65);
    }
    this.orbs.length = 0;
    this.bridgeCount = 0;
    this.fluxDirty = true;
  }

  orbit(dYaw, dPitch) {
    this.velYaw += dYaw * 0.52;
    this.velPitch += dPitch * 0.52;
    this.camYaw += dYaw * 0.48;
    this.camPitch = Math.max(0.11, Math.min(1.36, this.camPitch + dPitch * 0.48));
  }

  zoom(delta) {
    this.targetDist = Math.max(3.6, Math.min(11.2, this.targetDist * Math.exp(delta * 0.0011)));
  }

  // Screen NDC [-1..1] -> world ray { origin, dir }
  screenToRay(ndcX, ndcY) {
    const sx = ndcX * this.aspect * this.tanHalfFov;
    const sy = ndcY * this.tanHalfFov;
    const b = this.camBasis;
    let dx = b[0] * sx + b[3] * sy + b[6];
    let dy = b[1] * sx + b[4] * sy + b[7];
    let dz = b[2] * sx + b[5] * sy + b[8];
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    return {
      origin: [this.camPos[0], this.camPos[1], this.camPos[2]],
      dir: [dx, dy, dz]
    };
  }

  // Intersect cursor ray with either hover plane above dish (y=0.72) or Zero-G sphere halo
  pickDish(ndcX, ndcY) {
    const { origin, dir } = this.screenToRay(ndcX, ndcY);

    if (this.zeroG > 0.55) {
      // Intersect hovering sphere of radius ~1.22 around Zero-G core (0, 1.04, 0)
      const cx = 0, cy = 1.04, cz = 0, R = 1.24;
      const ox = origin[0] - cx, oy = origin[1] - cy, oz = origin[2] - cz;
      const b = ox * dir[0] + oy * dir[1] + oz * dir[2];
      const c = ox * ox + oy * oy + oz * oz - R * R;
      const disc = b * b - c;
      if (disc >= 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0) {
          return {
            hit: true,
            x: origin[0] + dir[0] * t,
            y: origin[1] + dir[1] * t,
            z: origin[2] + dir[2] * t
          };
        }
      }
      return { hit: false, x: 0, y: 1.04, z: 0 };
    }

    // Check hover plane y = 0.72 and dish fluid plane y = 0.10
    if (Math.abs(dir[1]) < 1e-4) return { hit: false, x: 0, y: 0.9, z: 0 };
    const tPlane = (0.14 - origin[1]) / dir[1];
    if (tPlane <= 0) return { hit: false, x: 0, y: 0.9, z: 0 };
    const hx = origin[0] + dir[0] * tPlane;
    const hz = origin[2] + dir[2] * tPlane;
    const r = Math.hypot(hx, hz);
    if (r <= R_DISH_PICK) {
      const clampedR = Math.min(r, R_POOL - 0.16);
      const scale = r > 1e-4 ? clampedR / r : 1;
      return {
        hit: true,
        x: hx * scale,
        y: 0.84 + 0.10 * Math.exp(-r * r * 0.4),
        z: hz * scale
      };
    }
    return { hit: false, x: hx, y: 0.92, z: hz };
  }

  updateProbe(ndcX, ndcY, isDown) {
    const pick = this.pickDish(ndcX, ndcY);
    if (pick.hit) {
      this.probeTarget[0] = pick.x;
      this.probeTarget[1] = pick.y;
      this.probeTarget[2] = pick.z;
      this.probeGoal = 1.0;
      this.probePressGoal = isDown ? 1.0 : 0.0;
      // Trail subtle capillary waves behind fast cursor glides
      const dx = pick.x - this.lastRipplePos[0];
      const dz = pick.z - this.lastRipplePos[1];
      if (Math.hypot(dx, dz) > 0.36 && this.zeroG < 0.7) {
        this.addRipple(pick.x, pick.z, isDown ? 0.58 : 0.30);
        this.lastRipplePos[0] = pick.x;
        this.lastRipplePos[1] = pick.z;
      }
    } else {
      this.probeGoal = 0.0;
      this.probePressGoal = 0.0;
    }
    return pick;
  }

  clearProbe() {
    this.probeGoal = 0.0;
    this.probePressGoal = 0.0;
  }

  step(dt) {
    const cdt = Math.min(Math.max(dt, 0.001), 0.05);
    this.time += cdt;
    this.phase += cdt * this.pulseSpeed * (1.0 + this.surgeEnergy * 0.65);

    // Smooth mode blending (instant dramatic morphs with zero harsh pops)
    const targetMode = [
      this.mode === 0 ? 1 : 0,
      this.mode === 1 ? 1 : 0,
      this.mode === 2 ? 1 : 0
    ];
    const modeRate = 1.0 - Math.exp(-cdt * 4.8);
    if (this.mode !== 3) {
      this.modeWeights[0] += (targetMode[0] - this.modeWeights[0]) * modeRate;
      this.modeWeights[1] += (targetMode[1] - this.modeWeights[1]) * modeRate;
      this.modeWeights[2] += (targetMode[2] - this.modeWeights[2]) * modeRate;
    }
    const zeroTarget = this.mode === 3 ? 1.0 : 0.0;
    this.zeroG += (zeroTarget - this.zeroG) * (1.0 - Math.exp(-cdt * 3.1));

    // Smooth flux visibility crossfade
    const fluxGoal = this.showFlux ? 1.0 : 0.0;
    this.fluxAlpha += (fluxGoal - this.fluxAlpha) * (1.0 - Math.exp(-cdt * 5.2));

    // EM Surge exponential damped ringdown
    this.surgeEnergy *= Math.exp(-cdt * 2.25);
    if (this.surgeEnergy < 0.001) this.surgeEnergy = 0;

    // Smooth cursor attractor probe
    const pRate = 1.0 - Math.exp(-cdt * 12.5);
    this.probePos[0] += (this.probeTarget[0] - this.probePos[0]) * pRate;
    this.probePos[1] += (this.probeTarget[1] - this.probePos[1]) * pRate;
    this.probePos[2] += (this.probeTarget[2] - this.probePos[2]) * pRate;
    this.probeActive += (this.probeGoal - this.probeActive) * (1.0 - Math.exp(-cdt * 7.5));
    this.probePress += (this.probePressGoal - this.probePress) * (1.0 - Math.exp(-cdt * 9.5));

    // Update orbiting & hovering neodymium magnetic orbs
    let maxY = 1.65;
    if (this.zeroG > 0.05) {
      maxY = Math.max(maxY, 1.04 + 0.68 + 0.85 * this.strength);
    }

    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      o.weight = Math.min(1.0, o.weight + cdt * 3.6);
      // Gentle magnetic suspension bobbing + slow orbital glide
      const rad = Math.hypot(o.x, o.z);
      if (rad > 0.25) {
        const dAng = o.orbitSpeed * cdt * (0.65 + 0.35 * this.pulseSpeed);
        const c = Math.cos(dAng);
        const s = Math.sin(dAng);
        const nx = o.x * c - o.z * s;
        const nz = o.x * s + o.z * c;
        o.x = nx;
        o.z = nz;
      }
      // Subtle mutual push so orbs don't collide inside one another
      for (let j = i + 1; j < this.orbs.length; j++) {
        const b = this.orbs[j];
        const dx = b.x - o.x;
        const dz = b.z - o.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const minSep = 0.68;
        if (dist < minSep) {
          const push = (minSep - dist) * cdt * 1.4;
          const px = (dx / dist) * push;
          const pz = (dz / dist) * push;
          o.x -= px; o.z -= pz;
          b.x += px; b.z += pz;
        }
      }
      // Clamp cleanly inside containment basin radius
      const nr = Math.hypot(o.x, o.z);
      if (nr > 1.72) {
        o.x *= 1.72 / nr;
        o.z *= 1.72 / nr;
      }
      const zeroBoost = this.zeroG * 0.38;
      o.y = o.baseY + zeroBoost + Math.sin(this.phase * 1.35 + o.phaseOffset) * 0.065;
      maxY = Math.max(maxY, o.y + o.radius + 0.35);

      const uIdx = i * 4;
      this.orbPosUniform[uIdx + 0] = o.x;
      this.orbPosUniform[uIdx + 1] = o.y;
      this.orbPosUniform[uIdx + 2] = o.z;
      this.orbPosUniform[uIdx + 3] = o.radius;
      this.orbPolUniform[uIdx + 0] = o.polarity;
      this.orbPolUniform[uIdx + 1] = o.weight;
      this.orbPolUniform[uIdx + 2] = 0;
      this.orbPolUniform[uIdx + 3] = 0;
    }

    // Pair nearby opposite-polarity orbs for arched liquid-metal catenary bridges!
    let bc = 0;
    for (let i = 0; i < this.orbs.length && bc < MAX_BRIDGES; i++) {
      for (let j = i + 1; j < this.orbs.length && bc < MAX_BRIDGES; j++) {
        const a = this.orbs[i];
        const b = this.orbs[j];
        if (a.polarity === b.polarity) continue;
        const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        if (dist < 2.25) {
          const w = Math.min(1.0, (2.25 - dist) / 0.75) * Math.min(a.weight, b.weight);
          const idx = bc * 4;
          this.bridgeUniform[idx + 0] = i;
          this.bridgeUniform[idx + 1] = j;
          this.bridgeUniform[idx + 2] = w;
          this.bridgeUniform[idx + 3] = 0.08 + dist * 0.11; // natural catenary sag
          bc++;
        }
      }
    }
    this.bridgeCount = bc;

    // Update levitating chrome droplets (pinch off -> orbit above spikes -> splash back into pool!)
    const zeroCoreY = 1.04 + 0.055 * Math.sin(this.phase * 1.05);
    const spiralBias = this.modeWeights[1];
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.cycle = (d.cycle + cdt * (0.65 + 0.35 * this.pulseSpeed) / d.period) % 1.0;
      d.angle += d.speed * cdt * (1.0 + spiralBias * 1.65 + this.surgeEnergy * 0.5);

      const uIdx = i * 4;
      if (this.zeroG > 0.35) {
        // In Zero-G mode, chrome droplets orbit gracefully around the hovering spiked sphere!
        const orbR = 1.06 + 0.24 * Math.sin(this.phase * 0.8 + i * 1.7) + this.surgeEnergy * 0.22;
        const elev = 0.65 * Math.sin(d.angle * 0.7 + i * 1.3);
        const rr = orbR * Math.cos(elev);
        d.x = Math.cos(d.angle) * rr;
        d.y = zeroCoreY + orbR * Math.sin(elev);
        d.z = Math.sin(d.angle) * rr;
        d.r = d.radiusBase * (0.82 + 0.24 * Math.sin(this.phase * 2.0 + i));
        d.wasAirborne = true;
      } else {
        // Pool lifecycle: 0..0.12 rises from spike tip, 0.12..0.82 levitates & orbits, 0.82..1.0 plunges back
        const lift = Math.sin(Math.min(Math.max((d.cycle - 0.04) / 0.84, 0), 1) * Math.PI);
        const arcH = Math.pow(lift, 0.72);
        const r = d.baseR + 0.16 * Math.sin(d.angle * 1.5 + i);
        d.x = Math.cos(d.angle) * r;
        d.z = Math.sin(d.angle) * r;
        d.y = -0.05 + arcH * (0.72 + 0.42 * this.strength + (i % 3) * 0.14 + this.surgeEnergy * 0.35);
        d.r = d.radiusBase * (0.35 + 0.72 * Math.sin(d.cycle * Math.PI));

        if (d.wasAirborne && d.cycle < 0.08 && d.y < 0.08) {
          this.addRipple(d.x, d.z, 0.26);
          d.wasAirborne = false;
        } else if (d.y > 0.32) {
          d.wasAirborne = true;
        }
      }

      this.dropUniform[uIdx + 0] = d.x;
      this.dropUniform[uIdx + 1] = d.y;
      this.dropUniform[uIdx + 2] = d.z;
      this.dropUniform[uIdx + 3] = d.r;
      maxY = Math.max(maxY, d.y + d.r + 0.15);
    }

    if (this.probeActive > 0.01) {
      maxY = Math.max(maxY, this.probePos[1] + 0.3);
    }
    this.boundTop = Math.min(3.3, Math.max(1.75, maxY));

    this._updateCamera(cdt);
    this._rebuildFluxGeometry();
  }

  _updateCamera(dt) {
    // Damped inertia
    const damp = Math.exp(-dt * 6.8);
    this.camYaw += this.velYaw * dt;
    this.camPitch = Math.max(0.11, Math.min(1.36, this.camPitch + this.velPitch * dt));
    this.velYaw *= damp;
    this.velPitch *= damp;
    this.camDist += (this.targetDist - this.camDist) * (1.0 - Math.exp(-dt * 8.5));

    // Gently elevate look target during Zero-G Levitation to frame hovering sphere heroically
    const goalY = 0.24 + this.zeroG * 0.62;
    this.camTargetY += (goalY - this.camTargetY) * (1.0 - Math.exp(-dt * 3.8));
    this.camTarget[0] = 0;
    this.camTarget[1] = this.camTargetY;
    this.camTarget[2] = 0;

    const cp = Math.cos(this.camPitch);
    const sp = Math.sin(this.camPitch);
    const sy = Math.sin(this.camYaw);
    const cy = Math.cos(this.camYaw);

    this.camPos[0] = this.camTarget[0] + this.camDist * cp * sy;
    this.camPos[1] = this.camTarget[1] + this.camDist * sp;
    this.camPos[2] = this.camTarget[2] + this.camDist * cp * cy;

    // Build orthonormal camera basis columns: right, up, forward
    let fx = this.camTarget[0] - this.camPos[0];
    let fy = this.camTarget[1] - this.camPos[1];
    let fz = this.camTarget[2] - this.camPos[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    // right = normalize(cross(forward, worldUp))
    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; rz /= rl;

    // up = cross(right, forward)
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    this.camBasis[0] = rx; this.camBasis[1] = ry; this.camBasis[2] = rz;
    this.camBasis[3] = ux; this.camBasis[4] = uy; this.camBasis[5] = uz;
    this.camBasis[6] = fx; this.camBasis[7] = fy; this.camBasis[8] = fz;

    perspective(this.proj, this.fov, this.aspect, 0.1, 45.0);
    lookAt(this.view, this.camPos, this.camTarget, [0, 1, 0]);
    mulMat4(this.viewProj, this.proj, this.view);
  }

  // Evaluate 3D magnetic field B(p) from central dipole + spawned orbs + cursor probe
  _evalB(x, y, z, out) {
    let bx = 0, by = 0, bz = 0;
    // Central vertical stator dipole aligned along +Y
    const cy = this.zeroG > 0.5 ? 1.04 : -0.15;
    {
      const dx = x, dy = y - cy, dz = z;
      const r2 = dx * dx + dy * dy + dz * dz + 0.18;
      const invR = 1.0 / Math.sqrt(r2);
      const invR5 = invR * invR * invR * invR * invR;
      const m = 1.35 * (0.7 + 0.3 * this.strength);
      const dot = dy * m;
      bx += 3 * dot * dx * invR5;
      by += (3 * dot * dy - m * r2) * invR5;
      bz += 3 * dot * dz * invR5;
    }

    // Spawned North/South floating orbs as magnetic monopoles/dipoles
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const dx = x - o.x, dy = y - o.y, dz = z - o.z;
      const r2 = dx * dx + dy * dy + dz * dz + 0.05;
      const invR3 = Math.pow(r2, -1.5);
      const q = o.polarity * 1.15 * o.weight;
      bx += q * dx * invR3;
      by += q * dy * invR3;
      bz += q * dz * invR3;
    }

    const len = Math.hypot(bx, by, bz) || 1e-6;
    out[0] = bx / len;
    out[1] = by / len;
    out[2] = bz / len;
  }

  _appendRibbon(points, kind, seed) {
    const n = points.length;
    if (n < 2) return;
    const baseV = this.fluxVertexCount;
    if (baseV + n * 2 >= this.fluxVerts.length / this.fluxStride) return;
    if (this.fluxIndexCount + (n - 1) * 6 >= this.fluxIndices.length) return;

    const verts = this.fluxVerts;
    const stride = this.fluxStride;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const pPrev = points[Math.max(0, i - 1)];
      const pNext = points[Math.min(n - 1, i + 1)];
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const prog = i / (n - 1);

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const side = sideIdx === 0 ? -1 : 1;
        const off = (baseV + i * 2 + sideIdx) * stride;
        verts[off + 0] = p[0];
        verts[off + 1] = p[1];
        verts[off + 2] = p[2];
        verts[off + 3] = tx;
        verts[off + 4] = ty;
        verts[off + 5] = tz;
        verts[off + 6] = side;
        verts[off + 7] = prog;
        verts[off + 8] = kind;
        verts[off + 9] = seed;
      }

      if (i < n - 1) {
        const v0 = baseV + i * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        const id = this.fluxIndexCount;
        this.fluxIndices[id + 0] = v0;
        this.fluxIndices[id + 1] = v1;
        this.fluxIndices[id + 2] = v2;
        this.fluxIndices[id + 3] = v1;
        this.fluxIndices[id + 4] = v3;
        this.fluxIndices[id + 5] = v2;
        this.fluxIndexCount += 6;
      }
    }
    this.fluxVertexCount += n * 2;
  }

  _rebuildFluxGeometry() {
    this.fluxVertexCount = 0;
    this.fluxIndexCount = 0;

    // 1. Always render delicate concentric cursor probe flux rings whenever pointer hovers over dish
    if (this.probeActive > 0.02) {
      const px = this.probePos[0];
      const py = this.probePos[1];
      const pz = this.probePos[2];
      const radii = [0.14, 0.25 + 0.03 * Math.sin(this.phase * 2.4)];
      for (let ri = 0; ri < radii.length; ri++) {
        const R = radii[ri] * (0.78 + 0.28 * this.probePress);
        const yOff = py + (ri === 0 ? 0.0 : -0.08);
        const pts = [];
        const segs = 40;
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          pts.push([px + Math.cos(a) * R, yOff, pz + Math.sin(a) * R]);
        }
        this._appendRibbon(pts, 1.0, ri);
      }
    }

    if (this.fluxAlpha < 0.01) return;

    // 2. Real RK4-integrated 3D magnetic dipole flux lines around the central stator
    const k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0];
    const stepSize = 0.095;
    const rings = [
      { count: 12, r: 0.42, y: this.zeroG > 0.5 ? 1.52 : 0.18 },
      { count: 8,  r: 0.88, y: this.zeroG > 0.5 ? 1.25 : 0.12 }
    ];

    for (let ringIdx = 0; ringIdx < rings.length; ringIdx++) {
      const rg = rings[ringIdx];
      for (let s = 0; s < rg.count; s++) {
        const ang = (s / rg.count) * Math.PI * 2 + this.phase * 0.05 * (ringIdx === 0 ? 1 : -1);
        const sx = Math.cos(ang) * rg.r;
        const sz = Math.sin(ang) * rg.r;
        const sy = rg.y;

        // Trace backward along -B and forward along +B into ONE continuous smooth dipole loop
        const backPts = [];
        let bx = sx, by = sy, bz = sz;
        for (let step = 0; step < 34; step++) {
          this._evalB(bx, by, bz, k1);
          this._evalB(bx - 0.5 * stepSize * k1[0], by - 0.5 * stepSize * k1[1], bz - 0.5 * stepSize * k1[2], k2);
          this._evalB(bx - 0.5 * stepSize * k2[0], by - 0.5 * stepSize * k2[1], bz - 0.5 * stepSize * k2[2], k3);
          this._evalB(bx - stepSize * k3[0], by - stepSize * k3[1], bz - stepSize * k3[2], k4);
          bx -= (stepSize / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
          by -= (stepSize / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
          bz -= (stepSize / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
          backPts.push([bx, by, bz]);
          if (by < -0.25 || by > 3.1 || Math.hypot(bx, bz) > 3.25) break;
        }
        backPts.reverse();
        backPts.push([sx, sy, sz]);

        let fx = sx, fy = sy, fz = sz;
        for (let step = 0; step < 34; step++) {
          this._evalB(fx, fy, fz, k1);
          this._evalB(fx + 0.5 * stepSize * k1[0], fy + 0.5 * stepSize * k1[1], fz + 0.5 * stepSize * k1[2], k2);
          this._evalB(fx + 0.5 * stepSize * k2[0], fy + 0.5 * stepSize * k2[1], fz + 0.5 * stepSize * k2[2], k3);
          this._evalB(fx + stepSize * k3[0], fy + stepSize * k3[1], fz + stepSize * k3[2], k4);
          fx += (stepSize / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
          fy += (stepSize / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
          fz += (stepSize / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
          backPts.push([fx, fy, fz]);
          if (fy < -0.25 || fy > 3.1 || Math.hypot(fx, fz) > 3.25) break;
        }
        if (backPts.length > 5) {
          this._appendRibbon(backPts, 0.0, (s / rg.count) + ringIdx * 0.37);
        }
      }
    }

    // 3. Flux arcs streaming directly out of spawned North/South floating orbs!
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (o.weight < 0.05) continue;
      // Subtle polar ring halo orbiting each floating magnet orb
      const pts = [];
      const segs = 32;
      const hr = o.radius * 1.48;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        pts.push([o.x + Math.cos(a) * hr, o.y, o.z + Math.sin(a) * hr]);
      }
      this._appendRibbon(pts, 2.0, o.polarity);

      // 4 dipole streamers from each orb pole
      const dirSign = o.polarity > 0 ? 1 : -1;
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2 + this.time * 0.25 * dirSign;
        let x = o.x + Math.cos(a) * (o.radius + 0.06);
        let y = o.y + 0.04;
        let z = o.z + Math.sin(a) * (o.radius + 0.06);
        const arc = [[x, y, z]];
        for (let step = 0; step < 26; step++) {
          this._evalB(x, y, z, k1);
          x += stepSize * dirSign * k1[0] * 0.85;
          y += stepSize * dirSign * k1[1] * 0.85;
          z += stepSize * dirSign * k1[2] * 0.85;
          arc.push([x, y, z]);
          if (y < -0.2 || y > 3.0 || Math.hypot(x, z) > 3.2) break;
        }
        if (arc.length > 3) {
          this._appendRibbon(arc, 0.0, i * 0.19 + s * 0.25);
        }
      }
    }
  }
}
