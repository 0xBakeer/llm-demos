// Continuous 3D rigid-body domino toppling, free-fall tumbling, spheres, levers, pendulums, crystal shards & shockwaves.

import {
  clamp,
  easeInOutCubic,
  m4FromTRS,
  mulberry32,
  qFromAxisAngle,
  qFromYaw,
  qIntegrate,
  qMul,
  qNorm,
  qRotateVec3,
  qSlerp,
  v3AddScaled,
  v3Cross,
  v3Dot,
  v3Len,
  v3Lerp,
  v3Norm,
  v3Sub,
} from './math.js';

export const DOMINO_W = 0.48;
export const DOMINO_H = 1.24;
export const DOMINO_D = 0.18;

const COM_TIP_ANGLE = Math.atan2(DOMINO_D, DOMINO_H); // ~0.144 rad (~8.3 deg)

export class PhysicsWorld {
  constructor(audio) {
    this.audio = audio;
    this.gravityScale = 1.0;
    this.spacingScale = 1.0; // modulates cascade speed/energy feel & newly drawn spacing
    this.baseGravity = 13.8;

    this.dominoes = [];
    this.spheres = [];
    this.levers = [];
    this.pendulums = [];
    this.pillars = [];
    this.shards = [];
    this.surfaces = []; // analytic support colliders (boxes, curved decks, ramps)
    this.guides = [];   // lateral guide rails for steel spheres
    this.particles = [];
    this.ripples = [];
    this.shockwave = null; // { active, radius, maxRadius, center, age, duration }
    this.sceneBounds = 22;

    this.rebuildActive = false;
    this.rebuildTime = 0;
    this.rebuildDuration = 1.95;

    this.activePreset = 'cathedral';
    this.simTime = 0;
    this.stepAccum = 0;
    this.lastWaveCenter = [0, 1.5, 0];
    this.waveActivity = 0;
    this.cascadeActive = false;
    this.fallenCount = 0;
    this.dirtyGlow = true;
    this.glowFadeAcc = 0;

    // Spatial hash scratch
    this.spatialGrid = new Map();
    this.dominoMatrices = new Float32Array(0);
    this.dominoColors = new Float32Array(0);
    this.dominoMeta = new Float32Array(0); // [glow, sheen, roughness, kind]

    this.rng = mulberry32(1337);
    this.ambientDust = [];
    this._initAmbientDust();
  }

  _initAmbientDust() {
    this.ambientDust = [];
    for (let i = 0; i < 140; i++) {
      this.ambientDust.push({
        x: (this.rng() - 0.5) * 34,
        y: 0.8 + this.rng() * 14,
        z: (this.rng() - 0.5) * 34,
        vx: (this.rng() - 0.5) * 0.25,
        vy: 0.08 + this.rng() * 0.16,
        vz: (this.rng() - 0.5) * 0.25,
        size: 0.035 + this.rng() * 0.045,
        phase: this.rng() * Math.PI * 2,
      });
    }
  }

  loadSceneData(sceneData) {
    this.activePreset = sceneData.id;
    this.surfaces = sceneData.surfaces || [];
    this.guides = sceneData.guides || [];
    this.dominoes = [];
    this.spheres = [];
    this.levers = [];
    this.pendulums = [];
    this.pillars = [];
    this.shards = [];
    this.particles = [];
    this.ripples = [];
    this.shockwave = null;
    this.rebuildActive = false;
    this.cascadeActive = false;
    this.waveActivity = 0;
    this.simTime = 0;
    this.fallenCount = 0;
    this.dirtyGlow = true;
    this.sceneBounds = sceneData.bounds || 22;
    this.lastWaveCenter = [...(sceneData.initialFocus || [0, 1.8, 0])];
    this.triggerActions = sceneData.triggerActions || [];
    this.clearGlowRequested = true;

    for (const d of sceneData.dominoes) {
      this.addDomino(d, false);
    }

    for (const s of sceneData.spheres || []) {
      this.spheres.push({
        id: s.id || '',
        pos: [...s.pos],
        homePos: [...s.pos],
        vel: [0, 0, 0],
        angVel: [0, 0, 0],
        quat: [0, 0, 0, 1],
        radius: s.radius || 0.44,
        active: s.active !== undefined ? s.active : true,
        sleep: s.sleep !== undefined ? s.sleep : false,
        userSpawned: false,
        guideId: s.guideId || null,
        wakeImpulse: s.wakeImpulse ? [...s.wakeImpulse] : null,
        glow: 0,
        lastRipplePos: [...s.pos],
      });
    }

    for (const lv of sceneData.levers || []) {
      this.levers.push({
        id: lv.id || '',
        pivot: [...lv.pivot],
        yaw: lv.yaw || 0,
        length: lv.length || 4.0,
        width: lv.width || 1.25,
        thickness: lv.thickness || 0.2,
        angle: lv.restAngle || 0,
        restAngle: lv.restAngle || 0,
        angVel: 0,
        minAngle: lv.minAngle !== undefined ? lv.minAngle : -0.42,
        maxAngle: lv.maxAngle !== undefined ? lv.maxAngle : 0.42,
        spring: lv.spring !== undefined ? lv.spring : 0.0,
        releaseSphereId: lv.releaseSphereId || null,
        releaseImpulse: lv.releaseImpulse || null,
        released: false,
        triggered: false,
        glow: 0,
        rebuildStartAngle: 0,
      });
    }

    for (const p of sceneData.pendulums || []) {
      this.pendulums.push({
        id: p.id || '',
        pivot: [...p.pivot],
        length: p.length || 6.0,
        yaw: p.yaw || 0, // swing plane normal rotation around Y
        angle: p.initialAngle || 0.22,
        homeAngle: p.initialAngle || 0.22,
        angVel: 0,
        bobRadius: p.bobRadius || 0.46,
        ambientAmp: p.ambientAmp || 0.22,
        ambientPhase: p.phase || 0,
        interactive: Boolean(p.interactive),
        triggered: false,
        bobPos: [0, 0, 0],
        bobVel: [0, 0, 0],
        prevBobPos: [0, 0, 0],
      });
    }

    for (const pl of sceneData.pillars || []) {
      const shardsHome = this._generatePillarShards(pl);
      this.pillars.push({
        id: pl.id || '',
        basePos: [...pl.basePos],
        radius: pl.radius || 0.42,
        height: pl.height || 2.6,
        yaw: pl.yaw || 0,
        intact: true,
        glow: 0,
        colorKey: pl.colorKey || 'glass',
        shards: shardsHome,
        shatterOrder: 0,
      });
    }

    this._ensureBuffers();
    this._syncPendulums(0.016);
    this._updateDominoRenderBuffers();
  }

  _generatePillarShards(pl) {
    const count = 15;
    const rng = mulberry32(Math.round((pl.basePos[0] * 73 + pl.basePos[2] * 139 + 17) * 100));
    const list = [];
    for (let i = 0; i < count; i++) {
      const frac = (i + 0.5) / count;
      const a = frac * Math.PI * 2 * 2.6 + rng() * 0.5;
      const r = pl.radius * (0.28 + rng() * 0.45);
      const y = pl.basePos[1] + pl.height * (0.12 + frac * 0.78);
      const hx = pl.basePos[0] + Math.cos(a) * r;
      const hz = pl.basePos[2] + Math.sin(a) * r;
      const q = qFromAxisAngle([rng() - 0.5, rng(), rng() - 0.5], rng() * Math.PI);
      list.push({
        homePos: [hx, y, hz],
        homeQuat: q,
        scale: 0.72 + rng() * 0.72,
        variant: i % 3,
      });
    }
    return list;
  }

  addDomino(d, updateBuf = true) {
    const w = d.w || DOMINO_W;
    const h = d.h || DOMINO_H;
    const th = d.d || DOMINO_D;
    const yaw = d.yaw || 0;
    const homeBase = [d.pos[0], d.pos[1], d.pos[2]];
    const qYaw = qFromYaw(yaw);
    const homePos = [d.pos[0], d.pos[1] + h * 0.5, d.pos[2]];
    const fwd = [Math.sin(yaw), 0, Math.cos(yaw)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];

    const dom = {
      index: this.dominoes.length,
      w, h, d: th,
      yaw,
      qYaw: [...qYaw],
      fwd,
      right,
      homeBase,
      homePos,
      homeQuat: [...qYaw],
      pos: [...homePos],
      quat: [...qYaw],
      vel: [0, 0, 0],
      angVel: [0, 0, 0],
      mode: 'standing', // 'standing' | 'tipping' | 'free'
      angle: 0,         // hinge tilt around local +X (rad)
      omega: 0,         // angular speed around local +X
      sleepTime: 0,
      hasGlowed: false,
      glow: 0,
      waveOrder: d.order !== undefined ? d.order : this.dominoes.length,
      colorKey: d.colorKey || 'ivory',
      customScale: d.scale || 1.0,
      isEdgeDrop: Boolean(d.isEdgeDrop),
      userDrawn: Boolean(d.userDrawn),
      rebuildStartPos: null,
      rebuildStartQuat: null,
      rebuildDelay: 0,
      group: d.group || 'main',
    };
    this.dominoes.push(dom);
    if (updateBuf) {
      this._ensureBuffers();
      this._updateSingleDominoBuffer(dom);
    }
    return dom;
  }

  _ensureBuffers() {
    const n = this.dominoes.length;
    if (this.dominoMatrices.length < n * 16) {
      const cap = Math.max(n + 128, Math.floor(n * 1.35));
      this.dominoMatrices = new Float32Array(cap * 16);
      this.dominoColors = new Float32Array(cap * 4);
      this.dominoMeta = new Float32Array(cap * 4);
    }
  }

  // Exact analytic support sampling across architectural surfaces
  sampleSupport(x, z, yRef, margin = 0.04) {
    let bestY = 0.0;
    let bestNormal = [0, 1, 0];
    let bestId = 'floor';
    let found = true;

    for (const s of this.surfaces) {
      if (s.type === 'box') {
        const dx = x - s.cx;
        const dz = z - s.cz;
        const c = Math.cos(-(s.yaw || 0));
        const sn = Math.sin(-(s.yaw || 0));
        const lx = dx * c - dz * sn;
        const lz = dx * sn + dz * c;
        if (Math.abs(lx) <= s.hx + margin && Math.abs(lz) <= s.hz + margin) {
          const topY = s.topY;
          if (topY <= yRef + 0.55 && topY > bestY) {
            bestY = topY;
            bestNormal = [0, 1, 0];
            bestId = s.id || 'box';
          }
        }
      } else if (s.type === 'cylinder') {
        const dist = Math.hypot(x - s.cx, z - s.cz);
        if (dist <= s.radius + margin) {
          if (s.topY <= yRef + 0.55 && s.topY > bestY) {
            bestY = s.topY;
            bestNormal = [0, 1, 0];
            bestId = s.id || 'cyl';
          }
        }
      } else if (s.type === 'ramp') {
        const dx = x - s.cx;
        const dz = z - s.cz;
        const c = Math.cos(-(s.yaw || 0));
        const sn = Math.sin(-(s.yaw || 0));
        const lx = dx * c - dz * sn;
        const lz = dx * sn + dz * c;
        if (Math.abs(lx) <= s.hx + margin && Math.abs(lz) <= s.hz + margin) {
          const t = clamp((lz + s.hz) / (s.hz * 2), 0, 1);
          const topY = s.yStart + (s.yEnd - s.yStart) * t;
          if (topY <= yRef + 0.72 && topY > bestY) {
            const slope = (s.yEnd - s.yStart) / (s.hz * 2);
            const ny = 1 / Math.hypot(1, slope);
            const nz = -slope * ny;
            const cr = Math.cos(s.yaw || 0);
            const sr = Math.sin(s.yaw || 0);
            bestY = topY;
            bestNormal = [nz * sr, ny, nz * cr];
            bestId = s.id || 'ramp';
          }
        }
      } else if (s.type === 'arc') {
        // Curved sweeping viaduct deck centered at (cx, cz)
        const dx = x - s.cx;
        const dz = z - s.cz;
        const r = Math.hypot(dx, dz);
        if (r >= s.rInner - margin && r <= s.rOuter + margin) {
          let ang = Math.atan2(dz, dx);
          // Unwrap angle into [aStart, aEnd] interval
          const aMin = Math.min(s.aStart, s.aEnd);
          const aMax = Math.max(s.aStart, s.aEnd);
          while (ang < aMin - Math.PI) ang += Math.PI * 2;
          while (ang > aMax + Math.PI) ang -= Math.PI * 2;
          if (ang >= aMin - 0.04 && ang <= aMax + 0.04) {
            const t = clamp((ang - s.aStart) / (s.aEnd - s.aStart || 1e-4), 0, 1);
            const topY = s.yStart + (s.yEnd - s.yStart) * t;
            if (topY <= yRef + 0.85 && topY > bestY) {
              const arcLen = Math.max(0.1, r * Math.abs(s.aEnd - s.aStart));
              const slope = (s.yEnd - s.yStart) / arcLen;
              const signDir = s.aEnd >= s.aStart ? 1 : -1;
              const tx = -Math.sin(ang) * signDir;
              const tz = Math.cos(ang) * signDir;
              const ny = 1 / Math.hypot(1, slope);
              bestY = topY;
              bestNormal = [-tx * slope * ny, ny, -tz * slope * ny];
              bestId = s.id || 'arc';
            }
          }
        }
      }
    }
    return { y: bestY, normal: bestNormal, id: bestId, found };
  }

  sampleTopSurface(x, z, fallbackY = 0) {
    return this.sampleSupport(x, z, 20.0, 0.0).y ?? fallbackY;
  }

  triggerCascade() {
    if (this.rebuildActive) {
      this.rebuildActive = false;
    }
    this.cascadeActive = true;

    if (this.triggerActions.length > 0) {
      for (const act of this.triggerActions) {
        if (act.type === 'sphere' && act.id) {
          const sp = this.spheres.find((s) => s.id === act.id);
          if (sp) {
            sp.sleep = false;
            sp.active = true;
            sp.vel = [...act.vel];
            this.audio.playSphereHit(0.7);
            this._spawnSparks(sp.pos, 10, 2.2);
          }
        } else if (act.type === 'domino' && act.index !== undefined) {
          const d = this.dominoes[act.index];
          if (d && d.mode === 'standing') {
            this.nudgeDomino(d, act.omega || 3.4);
          }
        } else if (act.type === 'dominoGroup' && act.group) {
          const d = this.dominoes.find((x) => x.group === act.group && x.mode === 'standing');
          if (d) this.nudgeDomino(d, act.omega || 3.5);
        }
      }
    } else if (this.dominoes.length > 0) {
      const first = this.dominoes[0];
      if (first.mode === 'standing') this.nudgeDomino(first, 3.6);
    }
  }

  nudgeDomino(dom, omega = 3.2) {
    if (!dom) return;
    if (dom.mode === 'standing') {
      dom.mode = 'tipping';
      dom.omega = omega;
      dom.angle = Math.max(dom.angle, Math.sign(omega) * 0.02);
      dom.glow = 1.0;
      this.cascadeActive = true;
      this.audio.playDominoClack(0.65, 1.05, 1.0);
      this._spawnSparks([dom.pos[0], dom.pos[1] + dom.h * 0.35, dom.pos[2]], 5, 1.6);
    } else if (dom.mode === 'tipping') {
      dom.omega += omega * 0.4;
      dom.glow = 1.0;
    }
  }

  launchSphere(origin, dir, speed = 21.0) {
    const sp = {
      id: `user_${Date.now()}_${Math.random()}`,
      pos: [...origin],
      homePos: [...origin],
      vel: [dir[0] * speed, dir[1] * speed + 1.6, dir[2] * speed],
      angVel: [0, 0, 0],
      quat: [0, 0, 0, 1],
      radius: 0.46,
      active: true,
      sleep: false,
      userSpawned: true,
      guideId: null,
      glow: 1.0,
      lastRipplePos: [...origin],
    };
    this.spheres.push(sp);
    // Keep max user spheres tidy
    const userCount = this.spheres.filter((s) => s.userSpawned).length;
    if (userCount > 10) {
      const idx = this.spheres.findIndex((s) => s.userSpawned);
      if (idx >= 0) this.spheres.splice(idx, 1);
    }
    this.audio.playSphereHit(0.95);
    this._spawnSparks(origin, 8, 2.0);
  }

  triggerShockwave(center = [0, 0.2, 0]) {
    if (this.rebuildActive) this.rebuildActive = false;
    this.shockwave = {
      active: true,
      center: [...center],
      radius: 0.35,
      maxRadius: 21.5,
      age: 0,
      duration: 1.45,
      hitSet: new Set(),
      hitPillars: new Set(),
      hitSpheres: new Set(),
    };
    this.cascadeActive = true;
    this.waveActivity = 1.0;
    this.audio.playShockwave();
    this._addRipple(center[0], center[2], 3.8, 1.0);
    this._spawnSparks([center[0], 0.6, center[2]], 38, 6.5);
  }

  startReverseRebuild() {
    this.rebuildActive = true;
    this.rebuildTime = 0;
    this.shockwave = null;
    this.cascadeActive = false;

    const maxOrder = Math.max(1, this.dominoes.length - 1);
    for (let i = 0; i < this.dominoes.length; i++) {
      const d = this.dominoes[i];
      d.rebuildStartPos = [...d.pos];
      d.rebuildStartQuat = [...d.quat];
      // Reverse wave order: last domino snaps back first, cascading backwards to start!
      d.rebuildDelay = (1.0 - clamp(i / maxOrder, 0, 1)) * 0.72;
      d.vel = [0, 0, 0];
      d.angVel = [0, 0, 0];
      d.omega = 0;
    }
    for (const lv of this.levers) {
      lv.rebuildStartAngle = lv.angle;
      lv.released = false;
      lv.triggered = false;
      lv.angVel = 0;
    }
    for (const sp of this.spheres) {
      sp.rebuildStartPos = [...sp.pos];
      sp.vel = [0, 0, 0];
      sp.angVel = [0, 0, 0];
      sp.sleep = true;
    }
    for (const sh of this.shards) {
      sh.rebuildStartPos = [...sh.pos];
      sh.rebuildStartQuat = [...sh.quat];
      sh.vel = [0, 0, 0];
      sh.angVel = [0, 0, 0];
    }
    this.audio.playRebuild();
  }

  shatterPillar(pl, impactDir = [0, 0.4, 0], impactSpeed = 5.0) {
    if (!pl.intact) return;
    pl.intact = false;
    pl.glow = 1.0;
    this.audio.playCrystalShatter();
    this._addRipple(pl.basePos[0], pl.basePos[2], 2.2, 0.95);
    this._spawnSparks([pl.basePos[0], pl.basePos[1] + pl.height * 0.55, pl.basePos[2]], 28, 5.2);

    const rng = mulberry32(Math.floor(this.simTime * 1000) + pl.basePos[0] * 31);
    for (const shDef of pl.shards) {
      const dx = shDef.homePos[0] - pl.basePos[0];
      const dz = shDef.homePos[2] - pl.basePos[2];
      const radial = v3Norm([dx + (rng() - 0.5) * 0.4, 0.35 + rng() * 0.65, dz + (rng() - 0.5) * 0.4]);
      const spd = 2.6 + rng() * 4.2 + impactSpeed * 0.25;
      this.shards.push({
        pillarRef: pl,
        homePos: [...shDef.homePos],
        homeQuat: [...shDef.homeQuat],
        pos: [...shDef.homePos],
        quat: [...shDef.homeQuat],
        scale: shDef.scale,
        variant: shDef.variant,
        vel: [
          radial[0] * spd + impactDir[0] * 0.42,
          radial[1] * spd + 1.6 + rng() * 2.2,
          radial[2] * spd + impactDir[2] * 0.42,
        ],
        angVel: [
          (rng() - 0.5) * 14,
          (rng() - 0.5) * 14,
          (rng() - 0.5) * 14,
        ],
        sleep: false,
        rebuildStartPos: null,
        rebuildStartQuat: null,
      });
    }
  }

  _addRipple(x, z, radius = 1.6, intensity = 0.85) {
    this.ripples.push({
      x, z,
      radius: 0.15,
      maxRadius: radius,
      age: 0,
      duration: 0.95,
      intensity,
    });
    this.dirtyGlow = true;
  }

  _spawnSparks(pos, count = 8, speed = 3.0) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 340) this.particles.shift();
      const th = this.rng() * Math.PI * 2;
      const ph = this.rng() * Math.PI * 0.72;
      const sp = (0.35 + this.rng() * 0.85) * speed;
      this.particles.push({
        pos: [pos[0], pos[1], pos[2]],
        vel: [
          Math.sin(ph) * Math.cos(th) * sp,
          Math.cos(ph) * sp + 0.8,
          Math.sin(ph) * Math.sin(th) * sp,
        ],
        life: 0,
        maxLife: 0.45 + this.rng() * 0.55,
        size: 0.045 + this.rng() * 0.065,
      });
    }
  }

  step(realDt, timeScale = 1.0) {
    // Ambient dust always glides smoothly regardless of slow-mo factor
    this._updateAmbientDust(realDt);
    this._updateParticles(realDt * (0.4 + 0.6 * timeScale));
    this._updateRipples(realDt * (0.5 + 0.5 * timeScale));

    if (this.rebuildActive) {
      this._stepRebuild(realDt);
      this._updateDominoRenderBuffers();
      return;
    }

    const scaledDt = Math.min(realDt, 0.05) * timeScale;
    this.stepAccum += scaledDt;
    const fixedDt = 1 / 120;
    let subSteps = 0;
    while (this.stepAccum >= fixedDt && subSteps < 10) {
      this._fixedStep(fixedDt, timeScale);
      this.stepAccum -= fixedDt;
      subSteps++;
    }

    this._updateDominoRenderBuffers();
  }

  _stepRebuild(dt) {
    this.rebuildTime += dt;
    const dur = this.rebuildDuration;
    let allDone = true;

    for (let i = 0; i < this.dominoes.length; i++) {
      const d = this.dominoes[i];
      const localT = clamp((this.rebuildTime - d.rebuildDelay) / (dur * 0.62), 0, 1);
      if (localT < 1) allDone = false;
      const e = easeInOutCubic(localT);
      if (d.rebuildStartPos) {
        // Graceful upward magnetic lift arc
        const arc = Math.sin(e * Math.PI) * (d.mode === 'standing' ? 0 : 1.05);
        v3Lerp(d.rebuildStartPos, d.homePos, e, d.pos);
        d.pos[1] += arc;
        qSlerp(d.rebuildStartQuat, d.homeQuat, e, d.quat);
        d.glow = d.mode === 'standing' ? 0 : Math.sin(localT * Math.PI) * 0.9;
      }
      if (localT >= 1) {
        d.mode = 'standing';
        d.angle = 0;
        d.omega = 0;
        d.sleepTime = 0;
        d.hasGlowed = false;
        d.pos = [...d.homePos];
        d.quat = [...d.homeQuat];
        d.glow = 0;
      }
    }

    for (const lv of this.levers) {
      const t = easeInOutCubic(clamp(this.rebuildTime / (dur * 0.8), 0, 1));
      lv.angle = lv.rebuildStartAngle + (lv.restAngle - lv.rebuildStartAngle) * t;
      if (t < 1) allDone = false;
    }

    for (const sp of this.spheres) {
      if (sp.userSpawned) continue;
      const t = easeInOutCubic(clamp(this.rebuildTime / (dur * 0.85), 0, 1));
      if (sp.rebuildStartPos) {
        v3Lerp(sp.rebuildStartPos, sp.homePos, t, sp.pos);
        sp.pos[1] += Math.sin(t * Math.PI) * 0.85;
      }
      if (t < 1) allDone = false;
    }

    for (const sh of this.shards) {
      const t = easeInOutCubic(clamp(this.rebuildTime / (dur * 0.82), 0, 1));
      if (sh.rebuildStartPos) {
        v3Lerp(sh.rebuildStartPos, sh.homePos, t, sh.pos);
        sh.pos[1] += Math.sin(t * Math.PI) * 0.65;
        qSlerp(sh.rebuildStartQuat, sh.homeQuat, t, sh.quat);
      }
      if (t < 1) allDone = false;
    }

    // Fade floor glow smoothly during rebuild
    this.glowFadeAcc += dt * 3.0;

    if (allDone) {
      this.rebuildActive = false;
      this.shards = [];
      for (const pl of this.pillars) {
        pl.intact = true;
        pl.glow = 0.6;
      }
      this.spheres = this.spheres.filter((s) => !s.userSpawned);
      for (const sp of this.spheres) {
        sp.pos = [...sp.homePos];
        sp.vel = [0, 0, 0];
        sp.sleep = true;
        sp.lastRipplePos = [...sp.homePos];
      }
      this.fallenCount = 0;
      this.clearGlowRequested = true;
    }
  }

  _fixedStep(dt, timeScale) {
    this.simTime += dt;
    const g = this.baseGravity * this.gravityScale;
    const speedBoost = 0.56 + 0.30 * this.spacingScale;

    this._syncPendulums(dt);
    this._updateShockwave(dt, g);
    this._updateLevers(dt, g);
    this._updateSpheres(dt, g);
    this._updateDominoPhysics(dt, g, speedBoost, timeScale);
    this._updateShards(dt, g);
    this._updateCameraFocusTracker(dt);
  }

  _syncPendulums(dt) {
    const g = this.baseGravity * this.gravityScale;
    for (const p of this.pendulums) {
      p.prevBobPos[0] = p.bobPos[0];
      p.prevBobPos[1] = p.bobPos[1];
      p.prevBobPos[2] = p.bobPos[2];

      if (!p.interactive || !p.triggered) {
        // Gentle majestic ambient cathedral pendulum sway
        const freq = Math.sqrt(g / Math.max(2.0, p.length)) * 0.65;
        p.angle = Math.sin(this.simTime * freq + p.ambientPhase) * p.ambientAmp;
        p.angVel = Math.cos(this.simTime * freq + p.ambientPhase) * p.ambientAmp * freq;
      } else {
        const angAcc = -(g / Math.max(1.5, p.length)) * Math.sin(p.angle) - 0.14 * p.angVel;
        p.angVel += angAcc * dt;
        p.angle += p.angVel * dt;
      }

      const sinA = Math.sin(p.angle);
      const cosA = Math.cos(p.angle);
      const sx = Math.cos(p.yaw);
      const sz = -Math.sin(p.yaw);
      p.bobPos[0] = p.pivot[0] + sx * (sinA * p.length);
      p.bobPos[1] = p.pivot[1] - cosA * p.length;
      p.bobPos[2] = p.pivot[2] + sz * (sinA * p.length);
      p.bobVel[0] = (p.bobPos[0] - p.prevBobPos[0]) / Math.max(1e-4, dt);
      p.bobVel[1] = (p.bobPos[1] - p.prevBobPos[1]) / Math.max(1e-4, dt);
      p.bobVel[2] = (p.bobPos[2] - p.prevBobPos[2]) / Math.max(1e-4, dt);

      // Interactive pendulum bob collisions with dominoes
      if (p.interactive && p.triggered) {
        for (const d of this.dominoes) {
          if (d.mode === 'standing') {
            const dist = Math.hypot(d.pos[0] - p.bobPos[0], d.pos[1] - p.bobPos[1], d.pos[2] - p.bobPos[2]);
            if (dist < p.bobRadius + 0.52) {
              const dot = p.bobVel[0] * d.fwd[0] + p.bobVel[2] * d.fwd[2];
              this.nudgeDomino(d, (dot >= 0 ? 1 : -1) * 4.5);
            }
          }
        }
      }
    }
  }

  _updateShockwave(dt, g) {
    const sw = this.shockwave;
    if (!sw || !sw.active) return;
    sw.age += dt;
    const t = clamp(sw.age / sw.duration, 0, 1);
    sw.radius = 0.4 + Math.pow(t, 0.72) * sw.maxRadius;
    const prevR = sw.radius - 1.35;
    const cx = sw.center[0];
    const cz = sw.center[2];

    for (let i = 0; i < this.dominoes.length; i++) {
      if (sw.hitSet.has(i)) continue;
      const d = this.dominoes[i];
      const dx = d.pos[0] - cx;
      const dz = d.pos[2] - cz;
      const r = Math.hypot(dx, dz);
      if (r <= sw.radius && r >= prevR - 1.0) {
        sw.hitSet.add(i);
        const nr = Math.max(0.2, r);
        const dirX = dx / nr;
        const dirZ = dz / nr;
        const falloff = 1.0 - t * 0.58;
        const impulse = (7.2 + this.rng() * 4.5) * falloff;

        d.mode = 'free';
        d.vel[0] = dirX * impulse;
        d.vel[1] = (4.8 + this.rng() * 3.8) * falloff;
        d.vel[2] = dirZ * impulse;
        d.angVel[0] = (dirZ * 9.5 + (this.rng() - 0.5) * 7.0) * falloff;
        d.angVel[1] = (this.rng() - 0.5) * 8.0 * falloff;
        d.angVel[2] = (-dirX * 9.5 + (this.rng() - 0.5) * 7.0) * falloff;
        d.sleepTime = 0;
        d.glow = 1.0;
        if (!d.hasGlowed) {
          d.hasGlowed = true;
          this.fallenCount++;
          this._addRipple(d.pos[0], d.pos[2], 1.5, 0.78);
        }
        if (i % 7 === 0) this.audio.playDominoClack(0.55 * falloff, 0.9 + this.rng() * 0.25, 1.0);
      }
    }

    for (const pl of this.pillars) {
      if (!pl.intact || sw.hitPillars.has(pl)) continue;
      const dx = pl.basePos[0] - cx;
      const dz = pl.basePos[2] - cz;
      const r = Math.hypot(dx, dz);
      if (r <= sw.radius) {
        sw.hitPillars.add(pl);
        const nr = Math.max(0.2, r);
        this.shatterPillar(pl, [dx / nr * 7, 3.0, dz / nr * 7], 9.0);
      }
    }

    for (const sp of this.spheres) {
      if (sw.hitSpheres.has(sp)) continue;
      const dx = sp.pos[0] - cx;
      const dz = sp.pos[2] - cz;
      const r = Math.hypot(dx, dz);
      if (r <= sw.radius) {
        sw.hitSpheres.add(sp);
        sp.sleep = false;
        const nr = Math.max(0.2, r);
        const f = (1.0 - t * 0.5) * 10.5;
        sp.vel[0] += (dx / nr) * f;
        sp.vel[1] += 3.5 * (1 - t * 0.5);
        sp.vel[2] += (dz / nr) * f;
        sp.glow = 1.0;
      }
    }

    if (sw.age >= sw.duration) sw.active = false;
  }

  _updateLevers(dt, g) {
    for (const lv of this.levers) {
      const springT = -lv.spring * (lv.angle - lv.restAngle);
      lv.angVel += springT * dt;
      lv.angVel *= Math.pow(0.18, dt);
      lv.angle += lv.angVel * dt;

      if (lv.angle > lv.maxAngle) {
        lv.angle = lv.maxAngle;
        lv.angVel = Math.min(0, lv.angVel * -0.2);
      } else if (lv.angle < lv.minAngle) {
        lv.angle = lv.minAngle;
        lv.angVel = Math.max(0, lv.angVel * -0.2);
      }

      if (lv.glow > 0) lv.glow = Math.max(0, lv.glow - dt * 1.4);

      // Check when seesaw tips far enough to release/launch its steel sphere
      if (!lv.released && lv.releaseSphereId && Math.abs(lv.angle - lv.restAngle) > 0.14) {
        lv.released = true;
        lv.glow = 1.0;
        const sp = this.spheres.find((s) => s.id === lv.releaseSphereId);
        if (sp) {
          sp.sleep = false;
          sp.active = true;
          if (lv.releaseImpulse) {
            sp.vel = [...lv.releaseImpulse];
          }
          sp.glow = 1.0;
          this.audio.playLeverTip();
          this.audio.playSphereHit(0.85);
          this._spawnSparks(sp.pos, 14, 3.6);
        }
      }
    }
  }

  _updateSpheres(dt, g) {
    for (const sp of this.spheres) {
      if (sp.glow > 0) sp.glow = Math.max(0, sp.glow - dt * 1.6);
      if (!sp.active || sp.sleep) continue;

      sp.vel[1] -= g * dt;
      sp.pos[0] += sp.vel[0] * dt;
      sp.pos[1] += sp.vel[1] * dt;
      sp.pos[2] += sp.vel[2] * dt;

      // Support surface collision
      const sup = this.sampleSupport(sp.pos[0], sp.pos[2], sp.pos[1] - sp.radius * 0.25, sp.radius * 0.35);
      const minY = sup.y + sp.radius;
      if (sp.pos[1] <= minY) {
        sp.pos[1] = minY;
        const vn = v3Dot(sp.vel, sup.normal);
        if (vn < -1.1) {
          sp.vel[0] -= (1 + 0.42) * vn * sup.normal[0];
          sp.vel[1] -= (1 + 0.42) * vn * sup.normal[1];
          sp.vel[2] -= (1 + 0.42) * vn * sup.normal[2];
          this.audio.playSphereHit(clamp(-vn / 12, 0.2, 0.9));
          if (-vn > 3.0) this._spawnSparks([sp.pos[0], sup.y + 0.08, sp.pos[2]], 5, 2.0);
        } else if (vn < 0) {
          sp.vel[0] -= vn * sup.normal[0];
          sp.vel[1] -= vn * sup.normal[1];
          sp.vel[2] -= vn * sup.normal[2];
        }
        // Subtle rolling damping
        const drag = Math.pow(0.84, dt);
        sp.vel[0] *= drag;
        sp.vel[2] *= drag;

        // Rolling glow trail
        if (Math.hypot(sp.pos[0] - sp.lastRipplePos[0], sp.pos[2] - sp.lastRipplePos[2]) > 0.95) {
          this._addRipple(sp.pos[0], sp.pos[2], 1.0, 0.55);
          sp.lastRipplePos = [...sp.pos];
        }
      }

      // Guide rails gently keep marbles in architectural troughs / curved viaduct channels
      for (const gRail of this.guides) {
        if (sp.guideId && gRail.id !== sp.guideId) continue;
        if (gRail.type === 'channel') {
          const dx = sp.pos[0] - gRail.cx;
          const dz = sp.pos[2] - gRail.cz;
          const c = Math.cos(-(gRail.yaw || 0));
          const sn = Math.sin(-(gRail.yaw || 0));
          const lx = dx * c - dz * sn;
          const lz = dx * sn + dz * c;
          if (Math.abs(lz) <= gRail.hz && sp.pos[1] >= gRail.yMin && sp.pos[1] <= gRail.yMax) {
            const limit = gRail.halfWidth - sp.radius;
            if (Math.abs(lx) > limit) {
              const clampedLx = Math.sign(lx) * limit;
              const cr = Math.cos(gRail.yaw || 0);
              const sr = Math.sin(gRail.yaw || 0);
              sp.pos[0] = gRail.cx + clampedLx * cr - lz * sr;
              sp.pos[2] = gRail.cz + clampedLx * sr + lz * cr;
              // Reflect local X velocity softly
              const vLx = sp.vel[0] * c - sp.vel[2] * sn;
              const vLz = sp.vel[0] * sn + sp.vel[2] * c;
              const nvLx = -vLx * 0.35;
              sp.vel[0] = nvLx * cr - vLz * sr;
              sp.vel[2] = nvLx * sr + vLz * cr;
            }
          }
        } else if (gRail.type === 'arcRail') {
          const dx = sp.pos[0] - gRail.cx;
          const dz = sp.pos[2] - gRail.cz;
          const r = Math.hypot(dx, dz);
          if (r > gRail.rInner - 1.2 && r < gRail.rOuter + 1.2 && sp.pos[1] > gRail.yMin && sp.pos[1] < gRail.yMax) {
            let ang = Math.atan2(dz, dx);
            const aMin = Math.min(gRail.aStart, gRail.aEnd);
            const aMax = Math.max(gRail.aStart, gRail.aEnd);
            while (ang < aMin - Math.PI) ang += Math.PI * 2;
            while (ang > aMax + Math.PI) ang -= Math.PI * 2;
            if (ang >= aMin - 0.05 && ang <= aMax + 0.05) {
              const rMin = gRail.rInner + sp.radius;
              const rMax = gRail.rOuter - sp.radius;
              if (r < rMin || r > rMax) {
                const nr = clamp(r, rMin, rMax);
                const nx = dx / Math.max(0.01, r);
                const nz = dz / Math.max(0.01, r);
                sp.pos[0] = gRail.cx + nx * nr;
                sp.pos[2] = gRail.cz + nz * nr;
                const vr = sp.vel[0] * nx + sp.vel[2] * nz;
                sp.vel[0] -= 1.25 * vr * nx;
                sp.vel[2] -= 1.25 * vr * nz;
              }
            }
          }
        }
      }

      // Keep rolling visually synced to linear velocity
      const omegaRoll = [sp.vel[2] / sp.radius, 0, -sp.vel[0] / sp.radius];
      qIntegrate(sp.quat, omegaRoll, dt, sp.quat);

      // Arena perimeter bounce
      const bound = this.sceneBounds + 3.5;
      if (Math.abs(sp.pos[0]) > bound) { sp.pos[0] = Math.sign(sp.pos[0]) * bound; sp.vel[0] *= -0.5; }
      if (Math.abs(sp.pos[2]) > bound) { sp.pos[2] = Math.sign(sp.pos[2]) * bound; sp.vel[2] *= -0.5; }

      const speed = v3Len(sp.vel);
      if (speed > 0.35) {
        this.lastWaveCenter[0] += (sp.pos[0] - this.lastWaveCenter[0]) * 0.04;
        this.lastWaveCenter[1] += (sp.pos[1] + 0.8 - this.lastWaveCenter[1]) * 0.04;
        this.lastWaveCenter[2] += (sp.pos[2] - this.lastWaveCenter[2]) * 0.04;
      }

      // Sphere vs Levers
      for (const lv of this.levers) {
        const dx = sp.pos[0] - lv.pivot[0];
        const dz = sp.pos[2] - lv.pivot[2];
        const c = Math.cos(-lv.yaw);
        const sn = Math.sin(-lv.yaw);
        const lx = dx * c - dz * sn;
        const lz = dx * sn + dz * c;
        if (Math.abs(lx) < lv.width * 0.65 && Math.abs(lz) < lv.length * 0.55) {
          if (Math.abs(sp.pos[1] - lv.pivot[1]) < 1.0 && !lv.triggered) {
            lv.angVel += Math.sign(lz || 1) * clamp(speed * 0.35, 1.4, 3.8);
            lv.triggered = true;
            lv.glow = 1.0;
            this.audio.playLeverTip();
          }
        }
      }

      // Sphere vs Crystal Pillars
      for (const pl of this.pillars) {
        if (!pl.intact) continue;
        const dx = sp.pos[0] - pl.basePos[0];
        const dz = sp.pos[2] - pl.basePos[2];
        const hDist = Math.hypot(dx, dz);
        if (hDist < sp.radius + pl.radius && sp.pos[1] >= pl.basePos[1] - 0.3 && sp.pos[1] <= pl.basePos[1] + pl.height + sp.radius) {
          if (speed > 2.2) {
            this.shatterPillar(pl, sp.vel, speed);
            sp.vel[0] *= 0.82;
            sp.vel[2] *= 0.82;
          }
        }
      }

      // Sphere vs Dominoes
      for (const d of this.dominoes) {
        const dx = d.pos[0] - sp.pos[0];
        const dy = d.pos[1] - sp.pos[1];
        const dz = d.pos[2] - sp.pos[2];
        if (dx * dx + dy * dy + dz * dz > (sp.radius + 0.92) * (sp.radius + 0.92)) continue;
        const hDist = Math.hypot(dx, dz);
        if (hDist < sp.radius + 0.36 && Math.abs(dy) < d.h * 0.55 + sp.radius) {
          if (d.mode === 'standing') {
            if (speed > 6.5 || sp.userSpawned) {
              // Dramatic scatter launch when struck by fast marble!
              const nr = Math.max(0.1, hDist);
              d.mode = 'free';
              d.vel[0] = (dx / nr) * (speed * 0.52) + sp.vel[0] * 0.25;
              d.vel[1] = 2.6 + this.rng() * 2.2;
              d.vel[2] = (dz / nr) * (speed * 0.52) + sp.vel[2] * 0.25;
              d.angVel = [(this.rng() - 0.5) * 10, (this.rng() - 0.5) * 8, (this.rng() - 0.5) * 10];
              d.glow = 1.0;
              if (!d.hasGlowed) {
                d.hasGlowed = true;
                this.fallenCount++;
                this._addRipple(d.pos[0], d.pos[2], 1.4, 0.85);
              }
              sp.vel[0] *= 0.96;
              sp.vel[2] *= 0.96;
            } else {
              // Clean cascade initiation nudge aligned with domino's tipping axis
              const proj = sp.vel[0] * d.fwd[0] + sp.vel[2] * d.fwd[2];
              const sgn = proj >= 0 ? 1 : -1;
              this.nudgeDomino(d, sgn * clamp(speed * 0.85, 3.2, 5.8));
            }
            this.audio.playDominoClack(0.8, 0.96, 1.0);
            this._spawnSparks([d.pos[0], sp.pos[1], d.pos[2]], 5, 2.2);
          } else if (d.mode === 'tipping' && speed > 4.0) {
            const proj = sp.vel[0] * d.fwd[0] + sp.vel[2] * d.fwd[2];
            d.omega += Math.sign(proj || 1) * 1.6;
          }
        }
      }
    }
  }

  _updateDominoPhysics(dt, g, speedBoost, timeScale) {
    const n = this.dominoes.length;
    const I_pivot = 1 / 3; // normalized moment of inertia about base edge for uniform rod (m*h^2/3)
    const tipActive = [];

    // 1. Integrate tipping angular velocity & detect ledge free-fall transitions
    for (let i = 0; i < n; i++) {
      const d = this.dominoes[i];
      if (d.glow > 0) d.glow = Math.max(0, d.glow - dt * 1.35);

      if (d.mode === 'tipping') {
        const sign = d.angle >= 0 ? 1 : -1;
        const absA = Math.abs(d.angle);
        const hh = d.h * 0.5;
        const hd = d.d * 0.5;
        // Exact gravity torque about base edge: positive accelerates tipping past COM angle
        const leverArm = hh * Math.sin(absA) - hd * Math.cos(absA);
        const angAcc = (sign * g * leverArm) / (I_pivot * d.h * d.h) * (1.0 + 0.16 * this.spacingScale);
        d.omega += angAcc * dt;
        d.omega *= Math.pow(0.88, dt);
        d.angle += d.omega * dt;

        // If gently nudged backwards below COM, restore upright cleanly
        if (Math.abs(d.angle) < 0.008 && Math.abs(d.omega) < 0.18) {
          d.angle = 0;
          d.omega = 0;
          d.mode = 'standing';
          d.pos[0] = d.homePos[0];
          d.pos[1] = d.homePos[1];
          d.pos[2] = d.homePos[2];
          d.quat[0] = d.homeQuat[0];
          d.quat[1] = d.homeQuat[1];
          d.quat[2] = d.homeQuat[2];
          d.quat[3] = d.homeQuat[3];
          continue;
        }

        // Max floor resting angle
        const maxAngle = Math.PI * 0.5 - Math.atan2(d.d, d.h) * 0.15;
        if (Math.abs(d.angle) > maxAngle) {
          d.angle = sign * maxAngle;
          if (Math.abs(d.omega) > 1.8) {
            this.audio.playDominoClack(0.32, 0.88, timeScale);
            d.omega *= -0.10;
          } else {
            d.omega = 0;
          }
        }

        // Compute exact hinge-pivoted world COM position & quaternion
        this._applyTippingPose(d);

        // Emit golden floor ripple when domino crosses dramatic fall arc
        if (!d.hasGlowed && Math.abs(d.angle) > 0.62) {
          d.hasGlowed = true;
          d.glow = 1.0;
          this.fallenCount++;
          this._addRipple(d.pos[0], d.pos[2], 1.55, 0.88);
          this._spawnSparks([d.pos[0], d.homeBase[1] + 0.18, d.pos[2]], 2, 1.4);
          this._checkInteractionsOnFall(d);
        }

        // Check if this domino tips past an elevated step/viaduct edge -> true 3D tumbling free fall!
        if ((d.isEdgeDrop || d.homeBase[1] > 0.25) && Math.abs(d.angle) > 0.26) {
          const checkDist = d.h * 0.65;
          const probeX = d.homeBase[0] + d.fwd[0] * Math.sign(d.angle) * checkDist;
          const probeZ = d.homeBase[2] + d.fwd[2] * Math.sign(d.angle) * checkDist;
          const aheadSup = this.sampleSupport(probeX, probeZ, d.homeBase[1] - 0.05, 0.0);
          if (d.homeBase[1] - aheadSup.y > 0.26) {
            d.mode = 'free';
            const pivotLocal = [0, 0, Math.sign(d.angle) * hd];
            const pivotW = [
              d.homeBase[0] + d.fwd[0] * pivotLocal[2],
              d.homeBase[1],
              d.homeBase[2] + d.fwd[2] * pivotLocal[2],
            ];
            const omegaW = [d.right[0] * d.omega, 0, d.right[2] * d.omega];
            const rVec = [d.pos[0] - pivotW[0], d.pos[1] - pivotW[1], d.pos[2] - pivotW[2]];
            const vLin = v3Cross(omegaW, rVec);
            // Extra graceful forward carry off architectural stair lips
            d.vel = [
              vLin[0] + d.fwd[0] * Math.sign(d.angle) * 0.95,
              vLin[1] + 0.25,
              vLin[2] + d.fwd[2] * Math.sign(d.angle) * 0.95,
            ];
            d.angVel = omegaW;
            d.sleepTime = 0;
          }
        }

        if (d.mode === 'tipping') tipActive.push(d);
      }
    }

    // 2. Build fast spatial hash for neighbor domino collisions
    const cellSize = 1.45;
    const grid = this.spatialGrid;
    grid.clear();
    const keyOf = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

    for (let i = 0; i < n; i++) {
      const d = this.dominoes[i];
      const k = keyOf(d.pos[0], d.pos[2]);
      let bucket = grid.get(k);
      if (!bucket) { bucket = []; grid.set(k, bucket); }
      bucket.push(d);
    }

    // 3. Multi-pass Gauss-Seidel oriented slab collision & shingled stacking!
    const passes = 3;
    for (let pass = 0; pass < passes; pass++) {
      for (const a of tipActive) {
        if (Math.abs(a.angle) < 0.08) continue;
        const signA = a.angle >= 0 ? 1 : -1;
        const absA = Math.abs(a.angle);
        const cx = Math.floor(a.pos[0] / cellSize);
        const cz = Math.floor(a.pos[2] / cellSize);

        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const bucket = grid.get(`${cx + ox},${cz + oz}`);
            if (!bucket) continue;
            for (const b of bucket) {
              if (b === a || b.mode === 'free') continue;
              const rx = b.homeBase[0] - a.homeBase[0];
              const ry = b.homeBase[1] - a.homeBase[1];
              const rz = b.homeBase[2] - a.homeBase[2];
              if (Math.abs(ry) > 0.42) continue;

              const distFwd = signA * (rx * a.fwd[0] + rz * a.fwd[2]);
              if (distFwd < 0.14 || distFwd > a.h * 1.08) continue;
              const lat = Math.abs(rx * a.right[0] + rz * a.right[2]);
              if (lat > (a.w + b.w) * 0.56) continue;

              // Alignment check (allow generous curvature for spirals!)
              const dotAlign = a.fwd[0] * b.fwd[0] + a.fwd[2] * b.fwd[2];
              if (Math.abs(dotAlign) < 0.42) continue;
              const bRelSign = dotAlign >= 0 ? signA : -signA;
              const absB = b.mode === 'standing' ? 0 : Math.max(0, b.angle * bRelSign);

              // Exact 2D thin-slab plane penetration test (A's leading top corner vs B's back face)
              const hd = a.d * 0.5;
              const h = a.h;
              const pAy = h * Math.cos(absA);
              const pAz = hd + h * Math.sin(absA);
              // B's back face bottom corner in A's tipping frame
              const pBy = 2 * hd * Math.sin(absB);
              const pBz = distFwd + hd - 2 * hd * Math.cos(absB);
              // Outward normal from B's back face pointing back toward A
              const ny = Math.sin(absB);
              const nz = -Math.cos(absB);
              const pen = -((pAy - pBy) * ny + (pAz - pBz) * nz);

              if (pen > -0.004) {
                if (b.mode === 'standing' && pass === 0) {
                  const impSpeed = clamp(Math.abs(a.omega) * speedBoost * 0.88, 2.35, 5.2);
                  b.mode = 'tipping';
                  b.omega = bRelSign * impSpeed;
                  b.angle = bRelSign * 0.015;
                  b.glow = 0.85;
                  a.omega *= 0.62;
                  this.audio.playDominoClack(clamp(impSpeed / 5.5, 0.25, 0.82), 0.92 + (b.index % 9) * 0.02, timeScale);
                } else if (pen > 0) {
                  // Physically transfer velocity & separate overlap -> crisp shingled overlapping domino arc!
                  const push = Math.min(pen, 0.28);
                  const dThetaA = push / Math.max(0.35, h * Math.cos(Math.max(0, absA - absB)));
                  if (b.mode === 'tipping') {
                    const relW = (a.omega * signA - b.omega * bRelSign);
                    if (relW > 0) {
                      const transfer = relW * 0.36;
                      b.omega += bRelSign * transfer;
                      a.omega -= signA * transfer * 0.88;
                    }
                    a.angle = signA * Math.max(0, absA - dThetaA * 0.62);
                    if (absB < Math.PI * 0.46) {
                      b.angle = bRelSign * (absB + dThetaA * 0.40);
                      this._applyTippingPose(b);
                    }
                  } else {
                    a.angle = signA * Math.max(0, absA - dThetaA * 0.8);
                  }
                  this._applyTippingPose(a);
                }
              }
            }
          }
        }
      }
    }

    // 4. Integrate full 3D free-falling & tumbling dominoes (staircase drops, shockwave, marble hits)
    for (let i = 0; i < n; i++) {
      const d = this.dominoes[i];
      if (d.mode !== 'free') continue;
      if (d.sleepTime > 0.65) continue;

      d.vel[1] -= g * dt;
      d.pos[0] += d.vel[0] * dt;
      d.pos[1] += d.vel[1] * dt;
      d.pos[2] += d.vel[2] * dt;
      qIntegrate(d.quat, d.angVel, dt, d.quat);

      // Floor / stair support contact across 8 corners
      const sup = this.sampleSupport(d.pos[0], d.pos[2], d.pos[1], 0.08);
      const hw = d.w * 0.5;
      const hh = d.h * 0.5;
      const hd = d.d * 0.5;
      let deepest = 0;
      let hitX = 0, hitZ = 0, hitCount = 0;

      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
          for (let sz = -1; sz <= 1; sz += 2) {
            const cOff = qRotateVec3(d.quat, [sx * hw, sy * hh, sz * hd]);
            const wy = d.pos[1] + cOff[1];
            const pen = sup.y - wy;
            if (pen > 0) {
              if (pen > deepest) deepest = pen;
              hitX += cOff[0];
              hitZ += cOff[2];
              hitCount++;
            }
          }
        }
      }

      if (hitCount > 0) {
        d.pos[1] += deepest;
        const avgRx = hitX / hitCount;
        const avgRz = hitZ / hitCount;
        if (d.vel[1] < -0.5) {
          d.vel[1] = -d.vel[1] * 0.24;
          this.audio.playDominoClack(clamp(Math.abs(d.vel[1]) * 0.35, 0.16, 0.6), 0.9, timeScale);
          if (!d.hasGlowed) {
            d.hasGlowed = true;
            this.fallenCount++;
            this._addRipple(d.pos[0], d.pos[2], 1.5, 0.85);
          }
        } else {
          d.vel[1] = Math.max(0, d.vel[1]);
        }
        // Ground friction & stabilizing torque toward flat rest
        d.vel[0] *= Math.pow(0.08, dt);
        d.vel[2] *= Math.pow(0.08, dt);
        d.angVel[0] += avgRz * 14.0 * dt;
        d.angVel[2] -= avgRx * 14.0 * dt;
        d.angVel[0] *= Math.pow(0.07, dt);
        d.angVel[1] *= Math.pow(0.07, dt);
        d.angVel[2] *= Math.pow(0.07, dt);
      }

      // Free-tumbling domino triggers standing dominoes below (crucial for stair drops & chutes!)
      const cx = Math.floor(d.pos[0] / cellSize);
      const cz = Math.floor(d.pos[2] / cellSize);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(`${cx + ox},${cz + oz}`);
          if (!bucket) continue;
          for (const b of bucket) {
            if (b === d || b.mode !== 'standing') continue;
            const dx = b.pos[0] - d.pos[0];
            const dy = b.pos[1] - d.pos[1];
            const dz = b.pos[2] - d.pos[2];
            if (Math.abs(dy) < 1.18 && dx * dx + dz * dz < 0.96 * 0.96) {
              const spd = v3Len(d.vel);
              if (spd > 0.55 || v3Len(d.angVel) > 1.0) {
                const dirDot = d.vel[0] * b.fwd[0] + d.vel[2] * b.fwd[2];
                const sgn = Math.abs(dirDot) > 0.12 ? Math.sign(dirDot) : 1;
                this.nudgeDomino(b, sgn * clamp(3.0 + spd * 0.35, 3.0, 5.2));
                d.vel[0] *= 0.65;
                d.vel[2] *= 0.65;
              }
            }
          }
        }
      }

      // Free-tumbling domino can also wake waiting steel spheres!
      for (const sp of this.spheres) {
        if (!sp.active || !sp.sleep) continue;
        const dx = sp.pos[0] - d.pos[0];
        const dy = sp.pos[1] - d.pos[1];
        const dz = sp.pos[2] - d.pos[2];
        if (Math.abs(dy) < 1.2 && dx * dx + dz * dz < (sp.radius + 0.95) * (sp.radius + 0.95)) {
          sp.sleep = false;
          const spd = Math.max(2.5, v3Len(d.vel));
          const nr = Math.max(0.15, Math.hypot(dx, dz));
          sp.vel[0] += (dx / nr) * spd * 1.15;
          sp.vel[2] += (dz / nr) * spd * 1.15;
          sp.glow = 1.0;
          this.audio.playSphereHit(0.65);
        }
      }

      // Free-tumbling domino can also trigger seesaw levers & shatter crystal pillars!
      for (const lv of this.levers) {
        if (lv.triggered) continue;
        const dx = d.pos[0] - lv.pivot[0];
        const dz = d.pos[2] - lv.pivot[2];
        const dy = Math.abs(d.pos[1] - lv.pivot[1]);
        if (dy < 1.3 && Math.hypot(dx, dz) < lv.length * 0.55) {
          lv.angVel += 3.2;
          lv.triggered = true;
          lv.glow = 1.0;
          this.audio.playLeverTip();
        }
      }

      for (const pl of this.pillars) {
        if (!pl.intact) continue;
        const dx = d.pos[0] - pl.basePos[0];
        const dz = d.pos[2] - pl.basePos[2];
        if (Math.hypot(dx, dz) < pl.radius + 0.58 && d.pos[1] >= pl.basePos[1] && d.pos[1] <= pl.basePos[1] + pl.height) {
          if (v3Len(d.vel) > 1.8) this.shatterPillar(pl, d.vel, v3Len(d.vel));
        }
      }

      if (v3Len(d.vel) < 0.14 && v3Len(d.angVel) < 0.25 && hitCount > 0) {
        d.sleepTime += dt;
      } else {
        d.sleepTime = 0;
      }
    }
  }

  _checkInteractionsOnFall(dom) {
    // Check tipping domino against levers, pillars, interactive pendulums, and waiting steel spheres!
    const tipPos = [
      dom.homeBase[0] + dom.fwd[0] * Math.sign(dom.angle) * dom.h * 0.82,
      dom.homeBase[1] + dom.h * 0.35,
      dom.homeBase[2] + dom.fwd[2] * Math.sign(dom.angle) * dom.h * 0.82,
    ];
    for (const sp of this.spheres) {
      if (!sp.active || !sp.sleep) continue;
      const dist = Math.hypot(tipPos[0] - sp.pos[0], tipPos[2] - sp.pos[2]);
      if (dist < sp.radius + 0.92 && Math.abs(tipPos[1] - sp.pos[1]) < 1.15) {
        sp.sleep = false;
        if (sp.wakeImpulse) {
          sp.vel[0] += sp.wakeImpulse[0];
          sp.vel[1] += sp.wakeImpulse[1];
          sp.vel[2] += sp.wakeImpulse[2];
        } else {
          const dirX = dom.fwd[0] * Math.sign(dom.angle || 1);
          const dirZ = dom.fwd[2] * Math.sign(dom.angle || 1);
          sp.vel[0] += dirX * 5.2;
          sp.vel[1] += 0.4;
          sp.vel[2] += dirZ * 5.2;
        }
        sp.glow = 1.0;
        this.audio.playSphereHit(0.7);
      }
    }
    for (const lv of this.levers) {
      if (lv.triggered) continue;
      const dist = Math.hypot(tipPos[0] - lv.pivot[0], tipPos[2] - lv.pivot[2]);
      if (dist < lv.length * 0.56 && Math.abs(tipPos[1] - lv.pivot[1]) < 1.35) {
        lv.angVel += 3.4;
        lv.triggered = true;
        lv.glow = 1.0;
        this.audio.playLeverTip();
      }
    }
    for (const pl of this.pillars) {
      if (!pl.intact) continue;
      const dist = Math.hypot(tipPos[0] - pl.basePos[0], tipPos[2] - pl.basePos[2]);
      if (dist < pl.radius + 0.85 && Math.abs(tipPos[1] - (pl.basePos[1] + pl.height * 0.35)) < pl.height * 0.72) {
        this.shatterPillar(pl, [dom.fwd[0] * 4.5, 1.4, dom.fwd[2] * 4.5], 5.5);
      }
    }
    for (const p of this.pendulums) {
      if (!p.interactive || p.triggered) continue;
      const dist = Math.hypot(tipPos[0] - p.bobPos[0], tipPos[2] - p.bobPos[2]);
      if (dist < p.bobRadius + 0.85 && Math.abs(tipPos[1] - p.bobPos[1]) < 1.5) {
        p.triggered = true;
        p.angVel = 2.4;
      }
    }
  }

  _applyTippingPose(d) {
    const absA = Math.abs(d.angle);
    const sign = d.angle >= 0 ? 1 : -1;
    const hh = d.h * 0.5;
    const hd = d.d * 0.5;
    const localY = hh * Math.cos(absA) + hd * Math.sin(absA);
    const localZ = sign * (hd + hh * Math.sin(absA) - hd * Math.cos(absA));
    d.pos[0] = d.homeBase[0] + d.fwd[0] * localZ;
    d.pos[1] = d.homeBase[1] + localY;
    d.pos[2] = d.homeBase[2] + d.fwd[2] * localZ;
    const qTilt = qFromAxisAngle([1, 0, 0], d.angle);
    qMul(d.qYaw, qTilt, d.quat);
    qNorm(d.quat, d.quat);
  }

  _updateShards(dt, g) {
    for (const sh of this.shards) {
      if (sh.sleep) continue;
      sh.vel[1] -= g * dt;
      sh.pos[0] += sh.vel[0] * dt;
      sh.pos[1] += sh.vel[1] * dt;
      sh.pos[2] += sh.vel[2] * dt;
      qIntegrate(sh.quat, sh.angVel, dt, sh.quat);

      const sup = this.sampleSupport(sh.pos[0], sh.pos[2], sh.pos[1], 0.02);
      const minY = sup.y + 0.14 * sh.scale;
      if (sh.pos[1] < minY) {
        sh.pos[1] = minY;
        if (sh.vel[1] < -0.6) {
          sh.vel[1] = -sh.vel[1] * 0.38;
          sh.vel[0] *= 0.72;
          sh.vel[2] *= 0.72;
          sh.angVel[0] *= 0.68;
          sh.angVel[1] *= 0.68;
          sh.angVel[2] *= 0.68;
        } else {
          sh.vel[1] = 0;
          sh.vel[0] *= Math.pow(0.08, dt);
          sh.vel[2] *= Math.pow(0.08, dt);
          sh.angVel[0] *= Math.pow(0.08, dt);
          sh.angVel[1] *= Math.pow(0.08, dt);
          sh.angVel[2] *= Math.pow(0.08, dt);
          if (v3Len(sh.vel) < 0.08 && v3Len(sh.angVel) < 0.15) sh.sleep = true;
        }
      }
    }
  }

  _updateRipples(dt) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const t = clamp(r.age / r.duration, 0, 1);
      r.radius = 0.15 + (1 - Math.pow(1 - t, 3)) * r.maxRadius;
      this.dirtyGlow = true;
      if (r.age >= r.duration) this.ripples.splice(i, 1);
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vel[1] -= 4.2 * dt;
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;
    }
  }

  _updateAmbientDust(dt) {
    for (const m of this.ambientDust) {
      m.phase += dt * 0.7;
      m.x += (m.vx + Math.sin(m.phase) * 0.12) * dt;
      m.y += m.vy * dt;
      m.z += (m.vz + Math.cos(m.phase * 0.85) * 0.12) * dt;
      if (m.y > 15.5) m.y = 0.9;
      if (m.x > 17) m.x = -17;
      if (m.x < -17) m.x = 17;
      if (m.z > 17) m.z = -17;
      if (m.z < -17) m.z = 17;
    }
  }

  _updateCameraFocusTracker(dt) {
    let sx = 0, sy = 0, sz = 0, wSum = 0;
    for (const d of this.dominoes) {
      if (d.glow > 0.25) {
        const w = d.glow;
        sx += d.pos[0] * w;
        sy += d.pos[1] * w;
        sz += d.pos[2] * w;
        wSum += w;
      }
    }
    if (wSum > 0.5) {
      const tx = sx / wSum;
      const ty = clamp(sy / wSum + 0.6, 0.8, 6.5);
      const tz = sz / wSum;
      const alpha = clamp(dt * 2.2, 0, 1);
      this.lastWaveCenter[0] += (tx - this.lastWaveCenter[0]) * alpha;
      this.lastWaveCenter[1] += (ty - this.lastWaveCenter[1]) * alpha;
      this.lastWaveCenter[2] += (tz - this.lastWaveCenter[2]) * alpha;
      this.waveActivity = Math.min(1, wSum / 6);
    } else {
      this.waveActivity *= Math.pow(0.25, dt);
    }
  }

  _updateDominoRenderBuffers() {
    for (let i = 0; i < this.dominoes.length; i++) {
      this._updateSingleDominoBuffer(this.dominoes[i]);
    }
  }

  _updateSingleDominoBuffer(d) {
    const i = d.index;
    const s = d.customScale;
    m4FromTRS(d.pos, d.quat, [s, s, s], this.dominoMatrices, i * 16);
    // Color resolved by renderer theme palette using stored key
    this.dominoMeta[i * 4 + 0] = d.glow;
    this.dominoMeta[i * 4 + 1] = d.colorKey === 'gold' ? 0.92 : d.colorKey === 'obsidian' ? 0.08 : 0.04; // metallic
    this.dominoMeta[i * 4 + 2] = d.colorKey === 'gold' ? 0.22 : d.colorKey === 'ivory' ? 0.14 : 0.11; // roughness
    this.dominoMeta[i * 4 + 3] = d.colorKey === 'ruby' || d.colorKey === 'emerald' ? 0.5 : 0.0; // gem sheen
  }
}
