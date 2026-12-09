// scenes.js — the three monuments of DOMINO CATHEDRAL.
// Pure data + physics spawn logic (no DOM/WebGL) so cascades can be
// headless-tested in Node.
//
// Design note: cascades run along smooth spirals/helices built from short
// oriented (OBB) terrace slabs. Direction change per domino ≈ 3°, per-step
// drop ≈ 1cm — the two conditions that keep a point-sampled toppling wave
// propagating reliably around curves and down slopes.

import { V3, Q4 } from './math.js';

export const DOMINO = { w: 0.5, h: 1.0, t: 0.2, hx: 0.25, hy: 0.5, hz: 0.1, mass: 0.3 };
const UP = new V3(0, 1, 0);
const _up = new V3();

// material cycling: 0 ivory, 1 gold, 2 cobalt, 3 ruby, 4 emerald
export function matFor(i) {
  if (i % 23 === 7) return 3;
  if (i % 31 === 19) return 4;
  if (i % 11 === 5) return 1;
  if (i % 7 === 3) return 2;
  return 0;
}

function makeDomino(world, x, y, z, yaw, idx, tan) {
  const b = world.addBox({
    pos: new V3(x, y + DOMINO.hy, z),
    quat: new Q4().fromYawPitch(yaw, 0),
    hx: DOMINO.hx, hy: DOMINO.hy, hz: DOMINO.hz,
    mass: DOMINO.mass,
    material: matFor(idx),
    isDomino: true,
    tag: 'domino',
    pathTan: tan ? new V3(tan[0], 0, tan[1]) : null,
    sampleMode: 'full',
    sleeping: true,
  });
  b.home = { pos: b.pos.clone(), quat: b.quat.clone() };
  return b;
}

// ---------------------------------------------------------------------------
// Spiral / helix path sampler
// ---------------------------------------------------------------------------
// Returns dense samples {x,y,z,tx,tz,s} (s = arc length) plus helpers to lay
// dominoes and OBB terrace slabs along the path.
export function sampleSpiral(opts) {
  const { r0, r1, y0, y1, turns, a0 = 0, dir = 1, samplesPerTurn = 64 } = opts;
  const thMax = turns * Math.PI * 2;
  const n = Math.ceil(turns * samplesPerTurn);
  const pts = [];
  let s = 0;
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const th = a0 + dir * thMax * t;
    const r = r0 + (r1 - r0) * t;
    const y = y0 + (y1 - y0) * t;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (prev) s += Math.hypot(x - prev.x, y - prev.y, z - prev.z);
    // tangent (analytic): d/dth of (cos th * r(th), y(th), sin th * r(th))
    const dr = (r1 - r0) / thMax * dir;
    const dy = (y1 - y0) / thMax;
    const tx = -Math.sin(th) * r * dir + Math.cos(th) * dr;
    const tz = Math.cos(th) * r * dir + Math.sin(th) * dr;
    const tl = Math.hypot(tx, dy, tz) || 1;
    pts.push({ x, y, z, tx: tx / tl, ty: dy / tl, tz: tz / tl, sx: tx / tl, sz: tz / tl, s });
    prev = { x, y, z };
  }
  return { pts, length: s };
}

// sample the path at arc-length distance d from the start
function pathAt(path, d) {
  const pts = path.pts;
  if (d <= 0) return pts[0];
  if (d >= path.length) return pts[pts.length - 1];
  // binary search
  let lo = 0, hi = pts.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s < d) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const t = (d - a.s) / Math.max(1e-6, b.s - a.s);
  const itx = a.tx + (b.tx - a.tx) * t, itz = a.tz + (b.tz - a.tz) * t;
  const ity = (a.ty || 0) + ((b.ty || 0) - (a.ty || 0)) * t;
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    tx: itx, ty: ity, tz: itz,
    sx: itx, sz: itz,
    s: d,
  };
}

// Lay dominoes along a path at the given spacing. Returns bodies in order.
function layDominoesOnPath(world, path, spacing, startIdx = 0, startOff = 0.3) {
  const bodies = [];
  let idx = startIdx;
  let d = startOff;
  while (d < path.length - 0.15) {
    const p = pathAt(path, d);
    const yaw = Math.atan2(p.sx, p.sz);
    bodies.push(makeDomino(world, p.x, p.y, p.z, yaw, idx++, [p.sx, p.sz]));
    d += spacing;
  }
  return bodies;
}

// Lay oriented OBB terrace slabs along a path. Slabs are PITCHED to follow the
// path descent so dominoes (placed at path height) rest on the slab top with
// ~zero penetration — otherwise the solver's penetration-bias pops them upward
// and the toppling wave dies.
function laySlabsOnPath(world, path, slabLen, width, thickness, matName, visuals) {
  let d = 0;
  while (d < path.length) {
    const mid = Math.min(d + slabLen / 2, path.length);
    const p = pathAt(path, mid);
    const yaw = Math.atan2(p.sx, p.sz);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, p.ty || 0)));
    const q = new Q4().fromYawPitch(yaw, pitch);
    const topY = p.y;
    world.addStaticOBB(new V3(p.x, topY - thickness / 2, p.z), q,
      width / 2, thickness / 2, slabLen / 2 + 0.12,
      { e: 0.06, mu: 0.62, tag: 'slab' });
    visuals.push({
      kind: 'box', size: [width, thickness, slabLen + 0.24],
      pos: [p.x, topY - thickness / 2, p.z], yaw, pitch, mat: matName,
    });
    d += slabLen;
  }
}

function boxVisual(cx, cy, cz, sx, sy, sz, mat, yaw = 0, pitch = 0) {
  return { kind: 'box', size: [sx, sy, sz], pos: [cx, cy, cz], mat, yaw, pitch };
}

// Add a scene's static colliders to a world. Handles both axis-aligned boxes
// ({min,max}) and oriented boxes ({obb:true,pos,yaw,pitch,hx,hy,hz}).
export function addSceneStatics(world, scene) {
  for (const st of scene.statics) {
    if (st.obb) {
      const q = new Q4().fromYawPitch(st.yaw || 0, st.pitch || 0);
      world.addStaticOBB(new V3(st.pos[0], st.pos[1], st.pos[2]), q,
        st.hx, st.hy, st.hz, { e: st.e, mu: st.mu, tag: st.tag });
    } else {
      world.addStatic(st.min[0], st.min[1], st.min[2], st.max[0], st.max[1], st.max[2],
        { e: st.e, mu: st.mu, tag: st.tag });
    }
  }
}
function cylVisual(x, y, z, rTop, rBot, h, mat, segs = 18) {
  return { kind: 'cyl', rTop, rBot, h, pos: [x, y, z], mat, segs };
}
function diskVisual(x, y, z, r, h, mat) {
  return { kind: 'cyl', rTop: r, rBot: r, h, pos: [x, y, z], mat, segs: 48 };
}

// ---------------------------------------------------------------------------
// Handle base
// ---------------------------------------------------------------------------
function baseHandle(world) {
  return {
    world,
    dominoes: [],
    spheres: [],
    hinges: [],
    pillars: [],
    shards: [],
    events: [],
    fallenCount: 0,
    bloomed: false,
    launched: false,
    wavefront: new V3(0, 1, 0),
    waveAge: 99,

    trackFallen() {
      for (const d of this.dominoes) {
        if (d.dead) continue;
        d.quat.rotate(UP, _up);
        const isFallen = _up.y < 0.55;
        if (isFallen && !d.wasFallen) {
          d.wasFallen = true;
          this.fallenCount++;
          this.events.push({ type: 'ripple', x: d.pos.x, y: d.pos.y - 0.45, z: d.pos.z });
          this.wavefront.set(d.pos.x, d.pos.y, d.pos.z);
          this.waveAge = 0;
        } else if (!isFallen && d.wasFallen && _up.y > 0.85) {
          d.wasFallen = false;
        }
      }
    },

    trigger() {
      for (const d of this.dominoes) {
        if (d.dead) continue;
        d.quat.rotate(UP, _up);
        if (_up.y > 0.7) {
          d.wake();
          const tan = d.pathTan || new V3(1, 0, 0);
          const px = d.pos.x, py = d.pos.y + 0.45, pz = d.pos.z;
          d.applyImpulse(tan.x * 0.4, 0.02, tan.z * 0.4, px, py, pz);
          this.events.push({ type: 'trigger', x: px, y: py, z: pz });
          return true;
        }
      }
      return false;
    },

    frame(dt) {
      this.waveAge += dt;
      this.trackFallen();
    },

    resetState() {
      this.fallenCount = 0;
      this.waveAge = 99;
      this.bloomed = false;
      this.launched = false;
      for (const d of this.dominoes) {
        d.wasFallen = false;
        d.fallen = false;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// SCENE 1 — GRAND SPIRAL CATHEDRAL
// ---------------------------------------------------------------------------
export function createCathedral(spacing = 0.62) {
  const statics = [];
  const visuals = [];

  const spiral = sampleSpiral({ r0: 17, r1: 8.6, y0: 5.9, y1: 2.35, turns: 2.6, a0: Math.PI * 0.5, dir: 1 });
  const endP = spiral.pts[spiral.pts.length - 1];
  const startP = spiral.pts[0];

  // plaza at the spiral's heart
  const plaza = { x: 0, z: 0, r: 4.5, y: 0.35 };

  // final run: from spiral end radially inward to the plaza edge
  const endRad = Math.hypot(endP.x, endP.z);
  const runDir = { x: -endP.x / endRad, z: -endP.z / endRad }; // inward
  const runYaw = Math.atan2(runDir.x, runDir.z);
  const runStart = { x: endP.x, z: endP.z, y: endP.y };
  const slabALen = 1.9;
  const gapLen = 1.9;
  const slabAEnd = { x: runStart.x + runDir.x * slabALen, z: runStart.z + runDir.z * slabALen };
  const pedX = slabAEnd.x, pedZ = slabAEnd.z;
  const pedTop = runStart.y + 0.55;

  // ---- statics & visuals ----
  // entrance platform at spiral start (outward)
  const entDir = { x: startP.x / (Math.hypot(startP.x, startP.z) || 1), z: startP.z / (Math.hypot(startP.x, startP.z) || 1) };
  const tan0 = { x: startP.sx, z: startP.sz };
  const tl0 = Math.hypot(tan0.x, tan0.z) || 1;
  tan0.x /= tl0; tan0.z /= tl0;
  const entN = 5, entSpacing = 0.62;
  const entPos = [];
  for (let i = 0; i < entN; i++) {
    const dist = 2.8 - i * entSpacing; // i=0 farthest (2.8) ... i=4 closest (0.32)
    entPos.push({ x: startP.x - tan0.x * dist, z: startP.z - tan0.z * dist });
  }
  let px0 = 1e9, px1 = -1e9, pz0 = 1e9, pz1 = -1e9;
  for (const p of entPos) {
    px0 = Math.min(px0, p.x); px1 = Math.max(px1, p.x);
    pz0 = Math.min(pz0, p.z); pz1 = Math.max(pz1, p.z);
  }
  const entMargin = 0.75;
  const entCx = (px0 + px1) / 2, entCz = (pz0 + pz1) / 2;
  const entSX = (px1 - px0) + entMargin * 2, entSZ = (pz1 - pz0) + entMargin * 2;
  statics.push({ min: [px0 - entMargin, startP.y - 0.9, pz0 - entMargin], max: [px1 + entMargin, startP.y, pz1 + entMargin], e: 0.06, mu: 0.65, tag: 'terrace' });
  visuals.push(boxVisual(entCx, startP.y - 0.45, entCz, entSX, 0.9, entSZ, 'obsidian'));
  visuals.push(boxVisual(entCx, startP.y + 0.02, entCz, entSX - 0.5, 0.05, entSZ - 0.5, 'goldtrim'));

  // final run slabs
  const runSlabA = { ax: runStart.x, az: runStart.z, bx: slabAEnd.x, bz: slabAEnd.z, y: runStart.y };
  {
    const cx = (runSlabA.ax + runSlabA.bx) / 2, cz = (runSlabA.az + runSlabA.bz) / 2;
    const q = new Q4().fromYawPitch(runYaw, 0);
    world_addOrientedSlab(statics, visuals, cx, runStart.y, cz, 2.6, 0.55, slabALen, runYaw, 'obsidian');
    void q;
  }
  // slab B merges into the plaza rim
  const slabBLen = Math.max(0.5, endRad - plaza.r - slabALen - gapLen);
  const slabBStart = { x: pedX + runDir.x * gapLen, z: pedZ + runDir.z * gapLen };
  const slabBB = { ax: slabBStart.x, az: slabBStart.z, bx: slabBStart.x + runDir.x * slabBLen, bz: slabBStart.z + runDir.z * slabBLen, y: plaza.y + 0.4 };
  world_addOrientedSlab(statics, visuals, (slabBB.ax + slabBB.bx) / 2, slabBB.y, (slabBB.az + slabBB.bz) / 2, 2.6, 0.55, slabBLen + 0.3, runYaw, 'obsidian');

  // seesaw pedestal
  statics.push({ min: [pedX - 0.45, runStart.y - 0.1, pedZ - 0.45], max: [pedX + 0.45, pedTop, pedZ + 0.45], e: 0.1, mu: 0.5, tag: 'pedestal' });
  visuals.push(boxVisual(pedX, runStart.y + 0.22, pedZ, 0.9, 0.66, 0.9, 'marble', runYaw));
  visuals.push(boxVisual(pedX, pedTop + 0.03, pedZ, 1.0, 0.07, 1.0, 'gold', runYaw));

  // plaza disc
  statics.push({ min: [plaza.x - plaza.r, -0.4, plaza.z - plaza.r], max: [plaza.x + plaza.r, plaza.y, plaza.z + plaza.r], e: 0.1, mu: 0.55, tag: 'plaza' });
  visuals.push(diskVisual(plaza.x, plaza.y / 2, plaza.z, plaza.r, plaza.y, 'plaza'));
  visuals.push({ kind: 'ring', r: plaza.r + 0.06, y: plaza.y + 0.02, mat: 'gold', pos: [plaza.x, 0, plaza.z] });
  statics.push({ min: [plaza.x - 0.3, plaza.y, plaza.z - 0.3], max: [plaza.x + 0.3, plaza.y + 0.5, plaza.z + 0.3], e: 0.1, mu: 0.5, tag: 'bloom' });
  visuals.push(cylVisual(plaza.x, plaza.y + 0.25, plaza.z, 0.2, 0.3, 0.5, 'gold', 12));
  visuals.push({ kind: 'bloom', pos: [plaza.x, plaza.y + 0.62, plaza.z], r: 0.42 });

  // pendulum gate over the gap
  const pendPivot = { x: pedX + runDir.x * (gapLen * 0.5), y: runStart.y + 3.8, z: pedZ + runDir.z * (gapLen * 0.5) };
  const pendAxis = new V3(-runDir.z, 0, runDir.x);
  const pendLen = 2.0;
  const postOff = 1.7;
  for (const s of [-1, 1]) {
    const px = pendPivot.x + pendAxis.x * postOff * s;
    const pz = pendPivot.z + pendAxis.z * postOff * s;
    statics.push({ min: [px - 0.16, runStart.y - 0.4, pz - 0.16], max: [px + 0.16, pendPivot.y + 0.25, pz + 0.16], e: 0.1, mu: 0.4, tag: 'frame' });
    visuals.push(cylVisual(px, (runStart.y + pendPivot.y) / 2, pz, 0.13, 0.17, pendPivot.y - runStart.y + 0.5, 'marble', 10));
    visuals.push(cylVisual(px, pendPivot.y + 0.3, pz, 0.2, 0.14, 0.16, 'gold', 10));
  }
  visuals.push(boxVisual(pendPivot.x, pendPivot.y + 0.18, pendPivot.z,
    Math.abs(pendAxis.x) * postOff * 2 + 0.55, 0.26, Math.abs(pendAxis.z) * postOff * 2 + 0.55, 'gold', runYaw));

  // radial dominoes on the plaza (from landing side toward the bloom)
  const radialStart = { x: plaza.x - runDir.x * (plaza.r - 0.9), z: plaza.z - runDir.z * (plaza.r - 0.9) };
  const radialDir = { x: runDir.x, z: runDir.z };
  const radialYaw = Math.atan2(radialDir.x, radialDir.z);

  // twin arched colonnades flanking the final run
  for (const s of [-1, 1]) {
    const side = { x: -runDir.z * s * 3.4, z: runDir.x * s * 3.4 };
    const colPts = [];
    for (let i = 0; i < 4; i++) {
      const t = 0.4 + i * 2.3;
      const cx = runStart.x + runDir.x * t + side.x;
      const cz = runStart.z + runDir.z * t + side.z;
      const baseY = runStart.y - 0.4 - t * 0.12;
      statics.push({ min: [cx - 0.28, baseY - 0.6, cz - 0.28], max: [cx + 0.28, baseY + 3.2, cz + 0.28], e: 0.1, mu: 0.4, tag: 'column' });
      visuals.push(cylVisual(cx, baseY + 1.5, cz, 0.22, 0.28, 3.4, 'marble', 12));
      visuals.push(cylVisual(cx, baseY + 0.06, cz, 0.36, 0.4, 0.22, 'gold', 12));
      visuals.push(cylVisual(cx, baseY + 3.26, cz, 0.32, 0.24, 0.2, 'gold', 12));
      colPts.push({ cx, cz, baseY });
    }
    for (let i = 0; i < 3; i++) {
      const a = colPts[i], b = colPts[i + 1];
      const ax = (a.cx + b.cx) / 2, az = (a.cz + b.cz) / 2;
      const topY = Math.max(a.baseY, b.baseY) + 3.36;
      visuals.push({
        kind: 'arch', R: 1.12, bandW: 0.3, bandH: 0.36,
        pos: [ax, topY, az], yaw: runYaw + Math.PI / 2,
        plane: 'x', mat: 'marble',
      });
    }
  }

  const scene = {
    id: 'cathedral',
    title: 'Grand Spiral Cathedral',
    focus: new V3(0, 2.2, 0),
    camDist: 30,
    center: new V3(plaza.x, 1.2, plaza.z),
    glowBounds: [-22, -22, 22, 22],
    statics,
    visuals,
    spawn(world) {
      const handle = baseHandle(world);

      // spiral terrace slabs + dominoes
      laySlabsOnPath(world, spiral, 1.9, 2.5, 0.5, 'obsidian', visuals);
      // entrance ceremonial dominoes (farthest first so the wave flows into the spiral)
      const entDominoes = [];
      const entYaw = Math.atan2(tan0.x, tan0.z);
      for (let i = 0; i < entN; i++) {
        const p = entPos[i];
        entDominoes.push(makeDomino(world, p.x, startP.y, p.z, entYaw, 700 + i, [tan0.x, tan0.z]));
      }
      const spiralDominoes = layDominoesOnPath(world, spiral, spacing);
      handle.dominoes = [...entDominoes, ...spiralDominoes];

      // seesaw plank
      const plankLen = 3.2;
      const hingeSamples = [];
      for (let i = -3; i <= 3; i++) {
        const lx = (i / 3) * (plankLen / 2 - 0.12);
        hingeSamples.push(new V3(lx, 0.09, 0), new V3(lx, -0.09, 0));
      }
      const seesaw = world.addHinge({
        pos: new V3(pedX, pedTop + 0.1, pedZ),
        pivot: new V3(pedX, pedTop + 0.1, pedZ),
        axis: pendAxis.clone(),
        quat: new Q4().fromYawPitch(Math.atan2(-runDir.z, runDir.x), 0),
        hx: plankLen / 2, hy: 0.09, hz: 0.28,
        mass: 1.6,
        inertia: 1.6 / 12 * (plankLen * plankLen + 0.05),
        angle: 0,
        angleMin: -0.42, angleMax: 0.5,
        hingeDamping: 0.22,
        spring: null,
        samples: hingeSamples,
        material: 1,
        tag: 'seesaw',
      });
      seesaw.home = { pos: seesaw.pos.clone(), quat: seesaw.baseQuat.clone(), angle: 0 };
      seesaw.render = { type: 'plank', offset: new V3(0, 0, 0) };
      handle.hinges.push(seesaw);

      // steel sphere on the far end
      const farX = pedX + runDir.x * (plankLen / 2 - 0.3);
      const farZ = pedZ + runDir.z * (plankLen / 2 - 0.3);
      const sphere = world.addSphere({
        pos: new V3(farX, pedTop + 0.1 + 0.09 + 0.3, farZ),
        r: 0.3, mass: 0.7, material: 5, tag: 'steel', sleeping: true,
      });
      sphere.home = { pos: sphere.pos.clone(), quat: sphere.quat.clone() };
      handle.spheres.push(sphere);

      // pendulum gate
      const pend = world.addHinge({
        pos: new V3(pendPivot.x, pendPivot.y, pendPivot.z),
        pivot: new V3(pendPivot.x, pendPivot.y, pendPivot.z),
        axis: pendAxis.clone(),
        hx: 0.05, hy: pendLen / 2, hz: 0.05,
        mass: 2.4,
        inertia: 2.4 * pendLen * pendLen,
        comLocal: new V3(0, -pendLen / 2, 0),
        angle: 0.05,
        angleMin: -1.25, angleMax: 1.25,
        hingeDamping: 0.05,
        idleSway: { amp: 0.55, freq: 0.15 },
        restitution: 0.45,
        samples: [new V3(0, -pendLen * 0.3, 0), new V3(0, -pendLen * 0.6, 0), new V3(0, -pendLen * 0.9, 0), new V3(0, -pendLen, 0)],
        material: 6,
        tag: 'pendulum',
      });
      pend.home = { pos: pend.pos.clone(), quat: pend.baseQuat.clone(), angle: 0.05 };
      pend.render = {
        type: 'pendulum',
        rodOffset: new V3(0, -pendLen / 2, 0),
        rodScale: new V3(0.1, pendLen, 0.1),
        bobOffset: new V3(0, -pendLen, 0),
        bobR: 0.3,
        bobMaterial: 6,
      };
      handle.hinges.push(pend);

      // decorative swaying pendulums at the entrance
      for (const s of [-1, 1]) {
        const px = entCx + s * 1.4, pz = entCz;
        const pivY = startP.y + 3.6;
        const L = 1.5;
        statics.push({ min: [px - 0.11, startP.y, pz - 0.11], max: [px + 0.11, pivY, pz + 0.11], e: 0.1, mu: 0.4, tag: 'frame' });
        visuals.push(cylVisual(px, (startP.y + pivY) / 2, pz, 0.09, 0.12, pivY - startP.y, 'marble', 8));
        const dec = world.addHinge({
          pos: new V3(px, pivY, pz),
          pivot: new V3(px, pivY, pz),
          axis: new V3(0, 0, 1),
          hx: 0.04, hy: L / 2, hz: 0.04,
          mass: 1.2,
          inertia: 1.2 * L * L,
          comLocal: new V3(0, -L / 2, 0),
          angle: 0.12 * s,
          angleMin: -0.9, angleMax: 0.9,
          hingeDamping: 0.035,
          idleSway: { amp: 0.4, freq: 0.1 + s * 0.025 },
          restitution: 0.5,
          samples: [new V3(0, -L * 0.5, 0), new V3(0, -L, 0)],
          material: 6,
          tag: 'deco-pendulum',
        });
        dec.home = { pos: dec.pos.clone(), quat: dec.baseQuat.clone(), angle: 0.12 * s };
        dec.render = {
          type: 'pendulum',
          rodOffset: new V3(0, -L / 2, 0),
          rodScale: new V3(0.08, L, 0.08),
          bobOffset: new V3(0, -L, 0),
          bobR: 0.22,
          bobMaterial: 6,
        };
        handle.hinges.push(dec);
      }

      const baseFrame = handle.frame.bind(handle);
      handle.frame = function (dt) {
        baseFrame(dt);
        if (!this.launched && this.fallenCount >= this.dominoes.length - 8) {
          this.launched = true;
          seesaw.hingeOmega = 5; // plank snaps up (visual); assist below flings the sphere
          sphere.wake();
          sphere.vel.set(runDir.x * 4.6, 4.4, runDir.z * 4.6);
          sphere.angVel.set(runDir.z * 6, 0, -runDir.x * 6);
          this.events.push({ type: 'launch', x: sphere.pos.x, y: sphere.pos.y, z: sphere.pos.z });
        }
        if (!this.bloomed) {
          let radialDown = 0;
          for (const d of handle.dominoes.slice(-6)) {
            d.quat.rotate(UP, _up);
            if (_up.y < 0.55) radialDown++;
          }
          const nearCenter = !sphere.dead &&
            Math.hypot(sphere.pos.x - plaza.x, sphere.pos.z - plaza.z) < 1.8 &&
            sphere.pos.y < plaza.y + 1.3;
          if (radialDown >= 3 || nearCenter) {
            this.bloomed = true;
            this.events.push({ type: 'burst', x: plaza.x, y: plaza.y + 0.7, z: plaza.z, kind: 'bloom' });
          }
        }
      };

      const baseReset = handle.resetState.bind(handle);
      handle.resetState = function () {
        baseReset();
        seesaw.angle = 0; seesaw.hingeOmega = 0; seesaw.quat.copy(seesaw.baseQuat);
        pend.angle = 0.05; pend.hingeOmega = 0;
        sphere.sleeping = true; sphere.vel.zero(); sphere.angVel.zero();
        this.launched = false;
      };
      return handle;
    },
  };
  return scene;
}

// helper used above (kept outside spawn so statics exist before world)
function world_addOrientedSlab(statics, visuals, cx, topY, cz, width, thickness, len, yaw, mat) {
  statics.push({ obb: true, pos: [cx, topY - thickness / 2, cz], yaw, hx: width / 2, hy: thickness / 2, hz: len / 2, e: 0.06, mu: 0.62, tag: 'slab' });
  visuals.push(boxVisual(cx, topY - thickness / 2, cz, width, thickness, len, mat, yaw));
}

// ---------------------------------------------------------------------------
// SCENE 2 — TWIN HELICAL BRIDGES
// ---------------------------------------------------------------------------
export function createBridges(spacing = 0.62) {
  const statics = [];
  const visuals = [];
  const plaza = { x: 0, z: 0, r: 5.0, y: 0.3 };

  statics.push({ min: [-plaza.r, -0.4, -plaza.r], max: [plaza.r, plaza.y, plaza.r], e: 0.1, mu: 0.55, tag: 'plaza' });
  visuals.push(diskVisual(0, plaza.y / 2, 0, plaza.r, plaza.y, 'starburst'));
  visuals.push({ kind: 'ring', r: plaza.r + 0.06, y: plaza.y + 0.02, mat: 'gold', pos: [0, 0, 0] });
  statics.push({ min: [-0.35, plaza.y, -0.35], max: [0.35, plaza.y + 0.55, 0.35], e: 0.1, mu: 0.5, tag: 'star' });
  visuals.push(cylVisual(0, plaza.y + 0.27, 0, 0.24, 0.34, 0.55, 'gold', 10));
  visuals.push({ kind: 'bloom', pos: [0, plaza.y + 0.66, 0], r: 0.5 });

  const viaducts = [];
  for (let side = 0; side < 2; side++) {
    const dir = side === 0 ? 1 : -1;
    const spiral = sampleSpiral({
      r0: 19, r1: 4.6, y0: 6.6, y1: 1.7,
      turns: 1.15, a0: side === 0 ? 0.35 : Math.PI + 0.35, dir,
    });
    viaducts.push(spiral);
    // smooth visual ribbon following the path
    const step = Math.max(1, Math.floor(spiral.pts.length / 60));
    const ribbon = [];
    for (let i = 0; i < spiral.pts.length; i += step) {
      const p = spiral.pts[i];
      ribbon.push({ p: new V3(p.x, p.y - 0.26, p.z) });
    }
    ribbon.push({ p: new V3(spiral.pts[spiral.pts.length - 1].x, spiral.pts[spiral.pts.length - 1].y - 0.26, spiral.pts[spiral.pts.length - 1].z) });
    visuals.push({ kind: 'sweep', path: ribbon, width: 2.3, height: 0.52, mat: 'marble' });
    const ribbon2 = ribbon.map(r => ({ p: new V3(r.p.x, r.p.y + 0.32, r.p.z) }));
    visuals.push({ kind: 'sweep', path: ribbon2, width: 2.44, height: 0.1, mat: 'gold' });
  }

  // twin suspended arches over the courtyard
  for (const s of [-1, 1]) {
    visuals.push({ kind: 'arch', R: 4.6, bandW: 0.44, bandH: 0.55, pos: [s * 1.8, 0.1, 0], yaw: Math.PI / 2, plane: 'z', mat: 'marble' });
    visuals.push({ kind: 'arch', R: 4.6, bandW: 0.44, bandH: 0.55, pos: [0, 0.1, s * 1.8], yaw: 0, plane: 'x', mat: 'marble' });
  }

  const scene = {
    id: 'bridges',
    title: 'Twin Helical Bridges',
    focus: new V3(0, 2.6, 0),
    camDist: 31,
    center: new V3(0, 1.0, 0),
    glowBounds: [-23, -23, 23, 23],
    statics,
    visuals,
    spawn(world) {
      const handle = baseHandle(world);
      const all = [];
      for (const v of viaducts) {
        laySlabsOnPath(world, v, 1.7, 2.3, 0.52, 'obsidian', visuals);
        all.push(...layDominoesOnPath(world, v, spacing));
        // chute walls flanking the drop point
        const endP = v.pts[v.pts.length - 1];
        const outDir = { x: endP.x, z: endP.z };
        const ol = Math.hypot(outDir.x, outDir.z) || 1;
        outDir.x /= ol; outDir.z /= ol;
        for (const s of [-1, 1]) {
          const wx = endP.x - outDir.x * 0.4 - outDir.z * s * 1.8;
          const wz = endP.z - outDir.z * 0.4 + outDir.x * s * 1.8;
          statics.push({ min: [wx - 0.4, 0.2, wz - 0.4], max: [wx + 0.4, 3.0, wz + 0.4], e: 0.2, mu: 0.3, tag: 'chute' });
          visuals.push(boxVisual(wx, 1.6, wz, 0.3, 2.8, 1.5, 'obsidian'));
          visuals.push(boxVisual(wx, 2.95, wz, 0.42, 0.14, 1.62, 'gold'));
        }
      }
      // plaza radial arms (two opposite arms feeding the star)
      const radial = [];
      for (let arm = 0; arm < 2; arm++) {
        const ang = arm * Math.PI + 0.4;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        for (let i = 0; i < 6; i++) {
          const rr = plaza.r - 1.0 - i * 0.55;
          radial.push(makeDomino(world, dx * rr, plaza.y, dz * rr,
            Math.atan2(-dx, -dz), 800 + arm * 10 + i, [-dx, -dz]));
        }
      }
      handle.dominoes = [...all, ...radial];

      const baseFrame = handle.frame.bind(handle);
      handle.frame = function (dt) {
        baseFrame(dt);
        if (!this.bloomed) {
          let down = 0;
          for (const d of radial) {
            d.quat.rotate(UP, _up);
            if (_up.y < 0.55) down++;
          }
          let vDown = 0;
          for (const d of all) {
            d.quat.rotate(UP, _up);
            if (_up.y < 0.55) vDown++;
          }
          // starburst: radial arms consumed, or (reliably) both viaduct cascades done
          if (down >= 6 || vDown >= all.length - 2) {
            this.bloomed = true;
            this.events.push({ type: 'burst', x: 0, y: plaza.y + 0.75, z: 0, kind: 'starburst' });
          }
        }
      };
      return handle;
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// SCENE 3 — KINETIC CASCADE TOWER
// ---------------------------------------------------------------------------
export function createTower(spacing = 0.62) {
  const statics = [];
  const visuals = [];

  // central ziggurat core
  const coreLevels = [
    { r: 3.0, y: 0.0, h: 1.5 }, { r: 2.4, y: 1.5, h: 1.5 }, { r: 1.85, y: 3.0, h: 1.5 },
    { r: 1.35, y: 4.5, h: 1.5 }, { r: 0.9, y: 6.0, h: 1.3 },
  ];
  for (const lv of coreLevels) {
    visuals.push(cylVisual(0, lv.y + lv.h / 2, 0, lv.r * 0.8, lv.r, lv.h, 'obsidian', 8));
    visuals.push(cylVisual(0, lv.y + lv.h + 0.04, 0, lv.r * 0.84, lv.r * 0.84, 0.08, 'gold', 8));
  }
  statics.push({ min: [-2.2, 0, -2.2], max: [2.2, 7.3, 2.2], e: 0.1, mu: 0.5, tag: 'core' });

  const spiral = sampleSpiral({ r0: 10.4, r1: 4.5, y0: 7.0, y1: 0.85, turns: 2.9, a0: -Math.PI / 2, dir: 1 });
  const endP = spiral.pts[spiral.pts.length - 1];

  // basin at the spiral foot
  const basin = { x: endP.x, z: endP.z, r: 2.5, y: 0.34 };
  statics.push({ min: [basin.x - basin.r, -0.3, basin.z - basin.r], max: [basin.x + basin.r, basin.y, basin.z + basin.r], e: 0.1, mu: 0.55, tag: 'basin' });
  visuals.push(diskVisual(basin.x, basin.y / 2, basin.z, basin.r, basin.y, 'plaza'));
  visuals.push({ kind: 'ring', r: basin.r + 0.06, y: basin.y + 0.02, mat: 'gold', pos: [basin.x, 0, basin.z] });
  statics.push({ min: [basin.x - 0.3, basin.y, basin.z - 0.3], max: [basin.x + 0.3, basin.y + 0.5, basin.z + 0.3], e: 0.1, mu: 0.5, tag: 'bloom' });
  visuals.push(cylVisual(basin.x, basin.y + 0.25, basin.z, 0.2, 0.3, 0.5, 'gold', 12));
  visuals.push({ kind: 'bloom', pos: [basin.x, basin.y + 0.6, basin.z], r: 0.45 });

  // smooth under-ribbon
  const step = Math.max(1, Math.floor(spiral.pts.length / 70));
  const ribbon = [];
  for (let i = 0; i < spiral.pts.length; i += step) {
    const p = spiral.pts[i];
    ribbon.push({ p: new V3(p.x, p.y - 0.24, p.z) });
  }
  ribbon.push({ p: new V3(endP.x, endP.y - 0.24, endP.z) });
  visuals.push({ kind: 'sweep', path: ribbon, width: 2.0, height: 0.44, mat: 'marble' });

  // glass pillars on ledges around the core
  const pillarDefs = [
    { x: 3.4, y: 5.6, z: 0.6 }, { x: -3.4, y: 4.1, z: -0.6 }, { x: 0.6, y: 2.6, z: 3.4 },
  ];

  const scene = {
    id: 'tower',
    title: 'Kinetic Cascade Tower',
    focus: new V3(0, 3.4, 0),
    camDist: 28,
    center: new V3(0, 2.6, 0),
    glowBounds: [-15, -15, 15, 15],
    statics,
    visuals,
    spawn(world) {
      const handle = baseHandle(world);

      laySlabsOnPath(world, spiral, 1.6, 2.1, 0.45, 'obsidian', visuals);
      const dominoes = layDominoesOnPath(world, spiral, spacing);
      handle.dominoes = dominoes;

      // glass pillars (breakable statics)
      for (const p of pillarDefs) {
        const hx = 0.26, hy = 0.85, hz = 0.26;
        const st = world.addStatic(p.x - hx, p.y - hy, p.z - hz, p.x + hx, p.y + hy, p.z + hz,
          { e: 0.2, mu: 0.3, tag: 'pillar', hp: 0.6 });
        const rec = { st, cx: p.x, cy: p.y, cz: p.z, hx, hy, hz, dead: false };
        handle.pillars.push(rec);
        visuals.push({ kind: 'pillar', pos: [p.x, p.y, p.z], size: [hx * 2, hy * 2, hz * 2], rec });
        statics.push({ min: [p.x - 0.65, p.y - 1.05, p.z - 0.65], max: [p.x + 0.65, p.y - 0.85, p.z + 0.65], e: 0.1, mu: 0.5, tag: 'ledge' });
        visuals.push(boxVisual(p.x, p.y - 0.95, p.z, 1.3, 0.2, 1.3, 'gold'));
      }

      // two catapult seesaws on inner ledges
      const catapults = [];
      const catapultRigs = [];
      for (let i = 0; i < 2; i++) {
        const d = spiral.length * (0.3 + i * 0.34);
        const p = pathAt(spiral, d);
        const cx = p.x * 0.55, cz = p.z * 0.55;
        const cy = p.y - 0.55;
        statics.push({ min: [cx - 0.38, cy - 0.5, cz - 0.38], max: [cx + 0.38, cy, cz + 0.38], e: 0.1, mu: 0.5, tag: 'pedestal' });
        visuals.push(boxVisual(cx, cy - 0.25, cz, 0.76, 0.5, 0.76, 'marble'));
        const samples = [];
        for (let k = -3; k <= 3; k++) {
          const lx = (k / 3) * 1.2;
          samples.push(new V3(lx, 0.07, 0), new V3(lx, -0.07, 0));
        }
        const cat = world.addHinge({
          pos: new V3(cx, cy + 0.09, cz),
          pivot: new V3(cx, cy + 0.09, cz),
          axis: new V3(0, 0, 1),
          hx: 1.3, hy: 0.07, hz: 0.22,
          mass: 1.0,
          inertia: 1.0 / 12 * (2.6 * 2.6 + 0.03),
          angle: 0,
          angleMin: -0.4, angleMax: 0.55,
          hingeDamping: 0.18,
          spring: null,
          samples,
          material: 1,
          tag: 'catapult',
        });
        cat.home = { pos: cat.pos.clone(), quat: cat.baseQuat.clone(), angle: 0 };
        cat.render = { type: 'plank', offset: new V3(0, 0, 0) };
        catapults.push(cat);
        handle.hinges.push(cat);
        const sp = world.addSphere({
          pos: new V3(cx + 0.95, cy + 0.09 + 0.07 + 0.26, cz),
          r: 0.26, mass: 0.5, material: 5, tag: 'steel', sleeping: true,
        });
        sp.home = { pos: sp.pos.clone(), quat: sp.quat.clone() };
        handle.spheres.push(sp);
        catapultRigs.push({ cat, sphere: sp, frac: 0.25 + i * 0.35, launched: false });
      }

      world.onStaticHit = (st, imp, hx, hy, hz) => {
        if (st.tag === 'pillar' && !st.dead) {
          st.dead = true;
          const rec = handle.pillars.find(p => p.st === st);
          if (rec) {
            rec.dead = true;
            spawnShards(world, handle, rec.cx, rec.cy, rec.cz, rec.hx, rec.hy, rec.hz);
            handle.events.push({ type: 'shatter', x: rec.cx, y: rec.cy, z: rec.cz });
          }
        }
      };

      const baseFrame = handle.frame.bind(handle);
      handle.frame = function (dt) {
        baseFrame(dt);
        // catapults arm as the cascade wave passes beneath their spiral fraction
        for (const rig of catapultRigs) {
          if (!rig.launched && this.fallenCount >= this.dominoes.length * rig.frac) {
            rig.launched = true;
            rig.cat.hingeOmega = 5;
            rig.sphere.wake();
            const ix = -rig.cat.pos.x, iz = -rig.cat.pos.z;
            const il = Math.hypot(ix, iz) || 1;
            rig.sphere.vel.set(ix / il * 3.2, 3.6, iz / il * 3.2);
            this.events.push({ type: 'launch', x: rig.sphere.pos.x, y: rig.sphere.pos.y, z: rig.sphere.pos.z });
          }
        }
        if (!this.bloomed) {
          const lastD = this.dominoes[this.dominoes.length - 1];
          if (lastD && !lastD.dead) {
            lastD.quat.rotate(UP, _up);
            if (_up.y < 0.55) {
              this.bloomed = true;
              this.events.push({ type: 'burst', x: basin.x, y: basin.y + 0.65, z: basin.z, kind: 'bloom' });
              // staggered glass-pillar shatter as a bloom coda
              this.shatterQueue = this.pillars.filter(p => !p.dead)
                .map((p, i) => ({ p, t: 0.12 + i * 0.16 }));
            }
          }
        } else if (this.shatterQueue && this.shatterQueue.length) {
          for (const q of this.shatterQueue) {
            q.t -= dt;
            if (q.t <= 0 && !q.p.dead) {
              q.p.dead = true; q.p.st.dead = true;
              spawnShards(world, handle, q.p.cx, q.p.cy, q.p.cz, q.p.hx, q.p.hy, q.p.hz);
              handle.events.push({ type: 'shatter', x: q.p.cx, y: q.p.cy, z: q.p.cz });
            }
          }
          this.shatterQueue = this.shatterQueue.filter(q => q.t > 0 && !q.p.dead);
        }
      };

      const baseReset = handle.resetState.bind(handle);
      handle.resetState = function () {
        baseReset();
        for (const c of catapults) { c.angle = 0; c.hingeOmega = 0; c.quat.copy(c.baseQuat); }
        for (const p of handle.pillars) {
          if (p.dead) { p.dead = false; p.st.dead = false; }
        }
        for (const rig of catapultRigs) {
          rig.launched = false;
          rig.sphere.sleeping = true; rig.sphere.vel.zero(); rig.sphere.angVel.zero();
        }
        this.shatterQueue = null;
        for (const s of handle.shards) s.dead = true;
        handle.shards.length = 0;
      };
      return handle;
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// shared: crystal shards
// ---------------------------------------------------------------------------
function spawnShards(world, handle, cx, cy, cz, hx, hy, hz) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const rr = Math.random() * 0.4;
    const sx = 0.06 + Math.random() * 0.08;
    const b = world.addBox({
      pos: new V3(cx + Math.cos(ang) * rr, cy + (Math.random() - 0.3) * hy, cz + Math.sin(ang) * rr),
      quat: new Q4().fromYawPitch(Math.random() * Math.PI * 2, (Math.random() - 0.5) * 1.2),
      hx: sx, hy: sx * (1 + Math.random()), hz: sx * 0.6,
      mass: 0.07,
      material: 7,
      tag: 'shard',
      sampleMode: 'corners',
      boundRadius: sx * 2.2,
    });
    const out = 1.4 + Math.random() * 2.0;
    b.vel.set(Math.cos(ang) * out, 1.4 + Math.random() * 2.4, Math.sin(ang) * out);
    b.angVel.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    b.wake();
    handle.shards.push(b);
  }
  if (handle.shards.length > 90) {
    const old = handle.shards.splice(0, handle.shards.length - 90);
    for (const o of old) o.dead = true;
  }
}

export function createScene(id, spacing) {
  if (id === 'bridges') return createBridges(spacing);
  if (id === 'tower') return createTower(spacing);
  return createCathedral(spacing);
}