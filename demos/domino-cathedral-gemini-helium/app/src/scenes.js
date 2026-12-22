// Parametric architectural builders for the 3 monuments:
// 1. Grand Spiral Cathedral (default)
// 2. Twin Helical Bridges
// 3. Kinetic Cascade Tower

import { v3Norm } from './math.js';

// Helper to compute yaw so domino +Z forward faces direction (dx, dz)
function yawFromDir(dx, dz) {
  return Math.atan2(dx, dz);
}

// Sample points at uniform arc-length spacing along a 3D polyline
function resamplePath(pts, spacing) {
  const out = [];
  if (pts.length < 2) return out;
  let accum = 0;
  let last = pts[0];
  out.push({ pos: [...last], dir: v3Norm([pts[1][0] - last[0], 0, pts[1][2] - last[2]]) });
  for (let i = 1; i < pts.length; i++) {
    const cur = pts[i];
    const segLen = Math.hypot(cur[0] - last[0], cur[2] - last[2]);
    if (segLen < 1e-4) continue;
    let remaining = segLen;
    let from = last;
    while (accum + remaining >= spacing) {
      const need = spacing - accum;
      const t = need / remaining;
      const nx = from[0] + (cur[0] - from[0]) * t;
      const ny = from[1] + (cur[1] - from[1]) * t;
      const nz = from[2] + (cur[2] - from[2]) * t;
      const dir = v3Norm([cur[0] - from[0], 0, cur[2] - from[2]]);
      out.push({ pos: [nx, ny, nz], dir });
      from = [nx, ny, nz];
      remaining -= need;
      accum = 0;
    }
    accum += remaining;
    last = cur;
  }
  return out;
}

function addBoxMesh(meshes, cx, cy, cz, sx, sy, sz, mat, yaw = 0) {
  meshes.push({
    kind: 'box',
    pos: [cx, cy, cz],
    scale: [sx, sy, sz],
    yaw,
    mat, // 'stoneLight' | 'stoneDark' | 'stoneMid' | 'metalPrimary' | 'metalSecondary' | 'glass'
  });
}

function addArchColonnade(meshes, xPos, zStart, zEnd, bays, colHeight = 6.8) {
  const bayLen = (zEnd - zStart) / bays;
  // Continuous marble stylobate plinth base
  const midZ = (zStart + zEnd) * 0.5;
  addBoxMesh(meshes, xPos, 0.25, midZ, 2.0, 0.5, Math.abs(zEnd - zStart) + 1.8, 'stoneDark');
  addBoxMesh(meshes, xPos, 0.55, midZ, 1.65, 0.14, Math.abs(zEnd - zStart) + 1.5, 'metalPrimary');

  for (let i = 0; i <= bays; i++) {
    const z = zStart + i * bayLen;
    // Column pedestal
    addBoxMesh(meshes, xPos, 0.85, z, 1.28, 0.52, 1.28, 'stoneLight');
    // Fluted column shaft
    meshes.push({
      kind: 'column',
      pos: [xPos, 1.1 + colHeight * 0.5, z],
      scale: [0.46, colHeight, 0.46],
      yaw: 0,
      mat: 'stoneLight',
    });
    // Capital abacus + gold collar ring
    addBoxMesh(meshes, xPos, 1.1 + colHeight + 0.12, z, 1.18, 0.26, 1.18, 'stoneLight');
    addBoxMesh(meshes, xPos, 1.1 + colHeight + 0.30, z, 1.38, 0.14, 1.38, 'metalPrimary');

    // Arched rib spanning to next column
    if (i < bays) {
      const zMid = z + bayLen * 0.5;
      meshes.push({
        kind: 'arch',
        pos: [xPos, 1.1 + colHeight + 0.32, zMid],
        scale: [bayLen / 4.2, bayLen / 4.2, 0.88],
        yaw: Math.PI * 0.5,
        mat: 'stoneLight',
      });
      // Outer keystone accent
      addBoxMesh(meshes, xPos, 1.1 + colHeight + 0.32 + bayLen * 0.5, zMid, 0.96, 0.48, 0.46, 'metalPrimary');
    }
  }

  // Crown entablature beam above arches
  const topY = 1.1 + colHeight + bayLen * 0.5 + 0.55;
  addBoxMesh(meshes, xPos, topY, midZ, 1.55, 0.45, Math.abs(zEnd - zStart) + 2.2, 'stoneDark');
  addBoxMesh(meshes, xPos, topY + 0.28, midZ, 1.72, 0.14, Math.abs(zEnd - zStart) + 2.4, 'metalPrimary');
}

function addDecorativeViaduct(meshes, samples, width, thickness, curbH, mat, trimMat) {
  meshes.push({
    kind: 'sweptDeck',
    samples,
    width,
    thickness,
    curbH,
    curbW: 0.18,
    mat,
  });
  // Thin gold rail trim along underside centerline
  if (trimMat) {
    meshes.push({
      kind: 'sweptDeck',
      samples: samples.map((s) => ({
        pos: [s.pos[0], s.pos[1] - thickness - 0.02, s.pos[2]],
        dir: s.dir,
      })),
      width: width * 0.34,
      thickness: 0.08,
      curbH: 0,
      curbW: 0,
      mat: trimMat,
    });
  }
}

// Color pattern generator giving dignified museum-grade ivory/gold/cobalt/ruby/emerald rhythms
function cathedralColorAt(i, mode = 'spiral') {
  if (mode === 'stairs') {
    const m = i % 6;
    if (m === 0) return 'gold';
    if (m === 3) return 'ruby';
    return 'ivory';
  }
  if (mode === 'petal') {
    const m = i % 4;
    if (m === 0) return 'gold';
    if (m === 1) return 'ivory';
    if (m === 2) return 'cobalt';
    return 'emerald';
  }
  const m = i % 10;
  if (m === 0 || m === 5) return 'gold';
  if (m === 2) return 'cobalt';
  if (m === 7) return 'ruby';
  if (m === 4) return 'emerald';
  return 'ivory';
}

// =============================================================================
// PRESET 1: GRAND SPIRAL CATHEDRAL (Default Hero Monument)
// =============================================================================
function buildGrandSpiralCathedral() {
  const surfaces = [];
  const guides = [];
  const staticMeshes = [];
  const dominoes = [];
  const spheres = [];
  const levers = [];
  const pendulums = [];
  const pillars = [];
  const beams = [];
  const triggerActions = [];

  // Monumental apse backdrop terrace & grand obsidian staircase descending -Z -> +Z
  const topY = 3.5;
  const stepCount = 7;
  const stepDrop = 0.5;
  const stepDepth = 1.24;
  const startZ = -13.2; // front edge of upper sanctuary platform

  // Upper Sanctuary Platform (topY = 3.5, z from -16.8 to -13.2)
  surfaces.push({ type: 'box', cx: 0, cz: -15.0, hx: 5.0, hz: 1.85, topY, id: 'upper_terrace' });
  addBoxMesh(staticMeshes, 0, topY * 0.5 - 0.05, -15.0, 10.0, topY + 0.1, 3.7, 'stoneDark');
  addBoxMesh(staticMeshes, 0, topY + 0.03, -15.0, 10.22, 0.08, 3.85, 'stoneLight');
  addBoxMesh(staticMeshes, 0, topY - 0.12, -13.14, 10.3, 0.14, 0.18, 'metalPrimary');

  // Grand rear sanctuary arch framing the high terrace
  for (const sx of [-4.2, -2.0, 2.0, 4.2]) {
    addBoxMesh(staticMeshes, sx, topY + 0.35, -16.1, 1.0, 0.7, 1.0, 'stoneDark');
    staticMeshes.push({ kind: 'column', pos: [sx, topY + 3.6, -16.1], scale: [0.42, 5.8, 0.42], yaw: 0, mat: 'stoneLight' });
    addBoxMesh(staticMeshes, sx, topY + 6.65, -16.1, 1.15, 0.25, 1.15, 'metalPrimary');
  }
  staticMeshes.push({ kind: 'arch', pos: [0, topY + 6.75, -16.1], scale: [4.2 / 4.2 * 1.02, 1.18, 0.92], yaw: 0, mat: 'stoneLight' });
  staticMeshes.push({ kind: 'arch', pos: [-3.1, topY + 6.75, -16.1], scale: [2.2 / 4.2, 0.78, 0.76], yaw: 0, mat: 'stoneLight' });
  staticMeshes.push({ kind: 'arch', pos: [3.1, topY + 6.75, -16.1], scale: [2.2 / 4.2, 0.78, 0.76], yaw: 0, mat: 'stoneLight' });
  // Crown rose halo floating behind arch
  staticMeshes.push({ kind: 'torus', pos: [0, topY + 6.8, -16.15], scale: [1.55, 1.55, 1.55], rotX: Math.PI * 0.5, mat: 'metalPrimary' });
  staticMeshes.push({ kind: 'torus', pos: [0, topY + 6.8, -16.15], scale: [1.05, 1.05, 1.05], rotX: Math.PI * 0.5, mat: 'glass' });

  // Build 7 wide obsidian marble staircase tiers descending toward +Z
  for (let i = 0; i < stepCount; i++) {
    const y = topY - (i + 1) * stepDrop;
    const z0 = startZ + i * stepDepth;
    const zMid = z0 + stepDepth * 0.5;
    const width = 6.2 + i * 0.52;
    if (y > 0.05) {
      surfaces.push({ type: 'box', cx: 0, cz: zMid, hx: width * 0.5, hz: stepDepth * 0.52, topY: y, id: `step_${i}` });
      addBoxMesh(staticMeshes, 0, y * 0.5, zMid, width, y, stepDepth, 'stoneDark');
      // Brass riser edge lip catching crisp warm sunlight!
      addBoxMesh(staticMeshes, 0, y - 0.06, z0 + stepDepth - 0.04, width + 0.14, 0.09, 0.12, 'metalPrimary');
    }
    // Ornamental stepped gold side cheek walls
    const cheekX = width * 0.5 + 0.42;
    for (const side of [-1, 1]) {
      addBoxMesh(staticMeshes, side * cheekX, (y + 0.55) * 0.5, zMid, 0.52, y + 0.55, stepDepth + 0.04, 'stoneLight');
      addBoxMesh(staticMeshes, side * cheekX, y + 0.58, zMid, 0.60, 0.09, stepDepth + 0.08, 'metalPrimary');
    }
  }

  // Twin side colonnades flanking the grand cathedral nave (wide monumental hall framing)
  addArchColonnade(staticMeshes, -14.8, -14.5, 14.5, 7, 7.4);
  addArchColonnade(staticMeshes, 14.8, -14.5, 14.5, 7, 7.4);

  // Subtle floor dais plinth ring beneath the Grand Spiral Mandala
  const spiralCx = 0;
  const spiralCz = 6.2;
  staticMeshes.push({ kind: 'torus', pos: [spiralCx, 0.03, spiralCz], scale: [8.8, 0.24, 8.8], mat: 'metalPrimary' });
  staticMeshes.push({ kind: 'torus', pos: [spiralCx, 0.025, spiralCz], scale: [2.75, 0.18, 2.75], mat: 'metalPrimary' });

  // Diagonal volumetric golden sunlight shafts cutting from left high nave windows across the monument
  beams.push({ pos: [-4.6, 7.2, -5.5], rot: [0.18, 0.0, -0.46], scale: [1.0, 1.0, 1.0] });
  beams.push({ pos: [-3.2, 7.6, 1.8], rot: [0.14, 0.0, -0.48], scale: [1.22, 1.05, 1.22] });
  beams.push({ pos: [-4.0, 7.0, 7.6], rot: [0.22, 0.0, -0.45], scale: [0.95, 0.96, 0.95] });

  // High nave ceremonial gilded pendulum casting dramatic sweeping shadow over the grand stairs
  pendulums.push({
    id: 'nave_pendulum',
    pivot: [0, 12.6, -9.8],
    length: 5.8,
    yaw: 0,
    initialAngle: 0.28,
    bobRadius: 0.56,
    ambientAmp: 0.30,
    phase: 0.2,
    interactive: false,
  });
  // Support arch beam spanning cleanly across the grand colonnade
  addBoxMesh(staticMeshes, 0, 12.75, -9.8, 29.8, 0.34, 0.46, 'metalPrimary');

  // Two ornate side swinging pendulum gates framing the foot of the stairs
  for (const side of [-1, 1]) {
    const px = side * 6.8;
    const pz = -3.8;
    addBoxMesh(staticMeshes, px - side * 0.9, 2.4, pz, 0.42, 4.8, 0.42, 'stoneLight');
    addBoxMesh(staticMeshes, px + side * 0.9, 2.4, pz, 0.42, 4.8, 0.42, 'stoneLight');
    addBoxMesh(staticMeshes, px, 4.9, pz, 2.45, 0.36, 0.52, 'metalPrimary');
    pendulums.push({
      id: `gate_pendulum_${side}`,
      pivot: [px, 4.72, pz],
      length: 3.1,
      yaw: Math.PI * 0.5,
      initialAngle: side * 0.22,
      bobRadius: 0.34,
      ambientAmp: 0.24,
      phase: side > 0 ? 1.5 : 0.0,
      interactive: false,
    });
  }

  // ---- Initiator Steel Sphere & Brass Rail at top of Grand Terrace ----
  addBoxMesh(staticMeshes, 0, topY + 0.09, -15.8, 1.35, 0.16, 1.8, 'metalPrimary');
  spheres.push({
    id: 'cathedral_initiator',
    pos: [0, topY + 0.52, -16.1],
    radius: 0.44,
    active: true,
    sleep: true,
  });
  guides.push({ id: null, type: 'channel', cx: 0, cz: -14.8, yaw: 0, halfWidth: 0.72, hz: 2.0, yMin: topY - 0.1, yMax: topY + 1.5 });

  // ---- Triple-ribbon Cascade from Upper Terrace down all 7 Obsidian Stairs ----
  let ord = 0;
  const lanes = [
    { x: 0, colors: 'stairs', group: 'center' },
    { x: -1.9, colors: 'stairs', group: 'left' },
    { x: 1.9, colors: 'stairs', group: 'right' },
  ];

  // Cross-feeder row at top terrace so the single steel marble launches ALL 3 lanes symmetrically!
  const feederPts = [
    { x: -1.9, z: -14.5 }, { x: -1.3, z: -14.5 }, { x: -0.65, z: -14.5 },
    { x: 0.65, z: -14.5 }, { x: 1.3, z: -14.5 }, { x: 1.9, z: -14.5 },
  ];
  for (let i = 0; i < feederPts.length; i++) {
    const fp = feederPts[i];
    const dirSign = fp.x < 0 ? -1 : 1;
    dominoes.push({
      pos: [fp.x, topY, fp.z],
      yaw: yawFromDir(dirSign, 0.18),
      colorKey: i % 2 === 0 ? 'gold' : 'ruby',
      order: ord++,
      group: 'feeder',
    });
  }
  // Upper center trigger starter directly in front of steel sphere
  dominoes.push({ pos: [0, topY, -14.8], yaw: 0, colorKey: 'gold', order: 0, group: 'main' });
  dominoes.push({ pos: [0, topY, -14.15], yaw: 0, colorKey: 'ruby', order: 1, group: 'main' });
  dominoes.push({ pos: [-0.95, topY, -14.65], yaw: yawFromDir(-0.85, 0.55), colorKey: 'gold', order: 2, group: 'feeder_l' });
  dominoes.push({ pos: [0.95, topY, -14.65], yaw: yawFromDir(0.85, 0.55), colorKey: 'gold', order: 2, group: 'feeder_r' });

  for (const lane of lanes) {
    // Upper terrace runway to first lip
    for (const z of [-13.65, -13.36]) {
      dominoes.push({
        pos: [lane.x, topY, z],
        yaw: 0,
        colorKey: lane.x === 0 ? 'gold' : 'ivory',
        order: ord++,
        isEdgeDrop: z > -13.45,
        group: lane.group,
      });
    }
    // Each stair step (2 dominoes per step: landing + lip drop!)
    for (let s = 0; s < stepCount; s++) {
      const y = topY - (s + 1) * stepDrop;
      const z0 = startZ + s * stepDepth;
      // Landing receiver domino positioned so previous falling domino lands right on its back!
      dominoes.push({
        pos: [lane.x, y, z0 + 0.34],
        yaw: 0,
        colorKey: cathedralColorAt(s * 2, 'stairs'),
        order: ord++,
        group: lane.group,
      });
      // Lip edge domino tipping cleanly off onto next tier
      dominoes.push({
        pos: [lane.x, y, z0 + 0.92],
        yaw: 0,
        colorKey: cathedralColorAt(s * 2 + 1, 'stairs'),
        order: ord++,
        isEdgeDrop: true,
        group: lane.group,
      });
    }
  }

  // ---- Seesaw Lever Bridge at foot of Center Staircase (launches gleaming Chrome Sphere across gap!) ----
  const stairEndZ = startZ + stepCount * stepDepth; // -4.52
  const seesawZ = stairEndZ + 1.45; // -3.07
  // Fulcrum pedestal cradle
  addBoxMesh(staticMeshes, 0, 0.28, seesawZ, 1.85, 0.56, 0.44, 'stoneDark');
  addBoxMesh(staticMeshes, 0, 0.62, seesawZ, 0.34, 0.32, 0.34, 'metalPrimary');
  levers.push({
    id: 'nave_seesaw',
    pivot: [0, 0.72, seesawZ],
    yaw: 0,
    length: 3.1,
    width: 1.15,
    thickness: 0.16,
    restAngle: -0.18, // tilted back waiting for stair dominoes!
    minAngle: -0.34,
    maxAngle: 0.36,
    spring: 0.0,
    releaseSphereId: 'seesaw_sphere',
    releaseImpulse: [0.0, 2.2, 8.2],
  });
  // Seated gleaming chrome steel sphere at front end of seesaw ramp
  spheres.push({
    id: 'seesaw_sphere',
    pos: [0, 1.05, seesawZ + 1.1],
    radius: 0.42,
    active: true,
    sleep: true,
  });

  // Low landing marble receiving chute leading into the Grand Spiral Labyrinth!
  surfaces.push({ type: 'box', cx: 0, cz: -0.95, hx: 1.35, hz: 0.95, topY: 0.04, id: 'chute_pad' });
  addBoxMesh(staticMeshes, 0, 0.02, -0.95, 2.7, 0.04, 1.9, 'stoneDark');
  addBoxMesh(staticMeshes, -1.2, 0.16, -0.95, 0.18, 0.28, 1.9, 'metalPrimary');
  addBoxMesh(staticMeshes, 1.2, 0.16, -0.95, 0.18, 0.28, 1.9, 'metalPrimary');

  // Crystal Glass Pillars framing the nave entrance (shattered by the flanking stair streams!)
  pillars.push({ basePos: [-1.9, 0.0, stairEndZ + 1.3], radius: 0.40, height: 2.55, colorKey: 'glass' });
  pillars.push({ basePos: [1.9, 0.0, stairEndZ + 1.3], radius: 0.40, height: 2.55, colorKey: 'glass' });
  // Extra flanking decorative crystal beacons near outer colonnade bays
  pillars.push({ basePos: [-8.9, 0.0, spiralCz], radius: 0.44, height: 2.9, colorKey: 'glass' });
  pillars.push({ basePos: [8.9, 0.0, spiralCz], radius: 0.44, height: 2.9, colorKey: 'glass' });

  // Side connector domino arcs curving from foot of stairs toward outer spiral halo
  for (const side of [-1, 1]) {
    const sidePts = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      sidePts.push([side * (1.9 + t * 4.4), 0.0, stairEndZ + 0.35 + t * 5.2]);
    }
    const res = resamplePath(sidePts, 0.56);
    res.forEach((p, idx) => {
      if (idx === 0) return;
      dominoes.push({
        pos: p.pos,
        yaw: yawFromDir(p.dir[0], p.dir[2]),
        colorKey: side < 0 ? 'cobalt' : 'emerald',
        order: ord++,
        group: side < 0 ? 'left_arc' : 'right_arc',
      });
    });
  }

  // ---- GRAND SPIRAL LABYRINTH (centered at (0, 0, 6.2)) ----
  const spiralPts = [];
  const turns = 2.65;
  const totalSamples = 360;
  const rStart = 7.25;
  const rEnd = 2.45;
  const aStart = -Math.PI * 0.5;
  for (let i = 0; i <= totalSamples; i++) {
    const t = i / totalSamples;
    const a = aStart + t * turns * Math.PI * 2;
    const r = rStart + (rEnd - rStart) * t;
    spiralPts.push([spiralCx + Math.cos(a) * r, 0, spiralCz + Math.sin(a) * r]);
  }
  const endA = aStart + turns * Math.PI * 2;
  for (let k = 1; k <= 7; k++) {
    const rr = rEnd - k * 0.25;
    spiralPts.push([spiralCx + Math.cos(endA + k * 0.14) * rr, 0, spiralCz + Math.sin(endA + k * 0.14) * rr]);
  }

  const spiralSamples = resamplePath(spiralPts, 0.55);
  // Lead-in runway catching the launched chrome seesaw sphere straight into the spiral entrance
  for (let z = -1.75; z <= -0.95; z += 0.42) {
    dominoes.push({
      pos: [0, 0, z],
      yaw: yawFromDir(0.55, 0.85),
      colorKey: 'gold',
      order: ord++,
      group: 'spiral_entry',
    });
  }
  spiralSamples.forEach((p, idx) => {
    dominoes.push({
      pos: p.pos,
      yaw: yawFromDir(p.dir[0], p.dir[2]),
      colorKey: cathedralColorAt(idx, 'spiral'),
      order: ord++,
      group: 'spiral',
    });
  });

  // ---- CENTRAL MANDALA BLOOM (12 radiant geometric petals + sweeping inner trigger ring!) ----
  const petals = 12;
  pillars.push({ basePos: [spiralCx, 0.0, spiralCz], radius: 0.40, height: 2.35, colorKey: 'glass' });
  for (let p = 0; p < petals; p++) {
    const baseAngle = (p / petals) * Math.PI * 2;
    // Inner circular trigger domino angled tangentially to carry wave cleanly around the mandala heart
    const ringR = 0.88;
    const ra = baseAngle - 0.14;
    dominoes.push({
      pos: [spiralCx + Math.cos(ra) * ringR, 0, spiralCz + Math.sin(ra) * ringR],
      yaw: yawFromDir(-Math.sin(ra), Math.cos(ra)),
      colorKey: 'gold',
      order: ord,
      group: 'mandala_ring',
    });
    for (let k = 0; k < 4; k++) {
      const r = 1.08 + k * 0.48;
      const a = baseAngle + k * 0.085;
      const dx = Math.cos(a + 0.085);
      const dz = Math.sin(a + 0.085);
      dominoes.push({
        pos: [spiralCx + Math.cos(a) * r, 0, spiralCz + Math.sin(a) * r],
        yaw: yawFromDir(dx, dz),
        colorKey: cathedralColorAt(p + k, 'petal'),
        order: ord + 1 + k,
        group: `petal_${p}`,
      });
    }
  }

  // Trigger launches upper initiator chrome sphere AND gracefully staggers the flanking stair lanes!
  triggerActions.push({ type: 'sphere', id: 'cathedral_initiator', vel: [0, 0, 9.8] });
  triggerActions.push({ type: 'dominoGroup', group: 'left', omega: 3.1 });
  triggerActions.push({ type: 'dominoGroup', group: 'right', omega: 3.1 });

  return {
    id: 'cathedral',
    name: 'Grand Spiral Cathedral',
    bounds: 22,
    initialFocus: [0, 1.8, -0.5],
    defaultCamera: { yaw: 0.30, pitch: 0.48, distance: 26.8, target: [1.5, 1.3, 0.2] },
    surfaces,
    guides,
    staticMeshes,
    dominoes,
    spheres,
    levers,
    pendulums,
    pillars,
    beams,
    triggerActions,
  };
}

// =============================================================================
// PRESET 2: TWIN HELICAL BRIDGES
// =============================================================================
function buildTwinHelicalBridges() {
  const surfaces = [];
  const guides = [];
  const staticMeshes = [];
  const dominoes = [];
  const spheres = [];
  const levers = [];
  const pendulums = [];
  const pillars = [];
  const beams = [];
  const triggerActions = [];

  const R = 9.2;
  const deckW = 1.95;
  const yTop = 4.6;
  const yBot = 1.05;

  // Monumental courtyard centerpiece plinth ring
  staticMeshes.push({ kind: 'torus', pos: [0, 0.04, 0], scale: [4.6, 0.24, 4.6], mat: 'metalPrimary' });
  staticMeshes.push({ kind: 'torus', pos: [0, 0.035, 0], scale: [10.6, 0.22, 10.6], mat: 'metalPrimary' });

  // Central suspended cathedral chandelier pendulum framed on twin tall side pylons with gilded caps
  addBoxMesh(staticMeshes, -10.8, 5.2, 0, 0.65, 10.4, 0.65, 'stoneLight');
  addBoxMesh(staticMeshes, 10.8, 5.2, 0, 0.65, 10.4, 0.65, 'stoneLight');
  addBoxMesh(staticMeshes, -10.8, 10.48, 0, 0.96, 0.24, 0.96, 'metalPrimary');
  addBoxMesh(staticMeshes, 10.8, 10.48, 0, 0.96, 0.24, 0.96, 'metalPrimary');
  addBoxMesh(staticMeshes, 0, 10.55, 0, 22.4, 0.34, 0.44, 'metalPrimary');
  pendulums.push({
    id: 'bridge_pendulum',
    pivot: [0, 10.4, 0],
    length: 4.8,
    yaw: Math.PI * 0.25,
    initialAngle: 0.24,
    bobRadius: 0.50,
    ambientAmp: 0.26,
    phase: 0.0,
    interactive: false,
  });

  // Volumetric sunbeams illuminating central starburst collision zone
  beams.push({ pos: [-3.5, 7.6, -2.5], rot: [0.16, 0.1, -0.42], scale: [1.3, 1.08, 1.3] });
  beams.push({ pos: [3.2, 7.6, 2.0], rot: [-0.14, 0.0, 0.44], scale: [1.1, 1.04, 1.1] });

  // Build Twin Sweeping Elevated Helical Curved Viaducts (Left = -1, Right = +1)
  let ord = 0;
  for (const side of [-1, 1]) {
    // High launch tower platform at rear (z ~ -R, sweeping left via -PI and right via 0!)
    const aStart = side < 0 ? -Math.PI * 0.5 - 0.14 : -Math.PI * 0.5 + 0.14;
    const aEnd = side < 0 ? -Math.PI * 1.5 + 0.22 : Math.PI * 0.5 - 0.22;
    const arcSamples = [];
    const segs = 44;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = aStart + (aEnd - aStart) * t;
      const rr = R - Math.sin(t * Math.PI) * 0.9;
      const y = yTop + (yBot - yTop) * (t * 0.92 + 0.08 * t * t);
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      arcSamples.push({ pos: [x, y, z] });
    }
    for (let i = 0; i < arcSamples.length; i++) {
      const prev = arcSamples[Math.max(0, i - 1)].pos;
      const next = arcSamples[Math.min(arcSamples.length - 1, i + 1)].pos;
      arcSamples[i].dir = v3Norm([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]);
    }

    // Swept marble viaduct geometry with raised side parapets
    addDecorativeViaduct(staticMeshes, arcSamples, deckW, 0.48, 0.28, side < 0 ? 'stoneLight' : 'stoneDark', 'metalPrimary');

    // Analytic curved deck support collider + parapet guide rail for chrome spheres
    surfaces.push({
      type: 'arc',
      cx: 0, cz: 0,
      rInner: R - 2.35,
      rOuter: R + 1.4,
      aStart, aEnd,
      yStart: yTop,
      yEnd: yBot,
      id: `viaduct_${side}`,
    });
    guides.push({
      id: `viaduct_rail_${side}`,
      type: 'arcRail',
      cx: 0, cz: 0,
      rInner: R - 1.55,
      rOuter: R + 0.95,
      aStart, aEnd,
      yMin: yBot - 0.2,
      yMax: yTop + 1.6,
    });

    // Fluted arched support piers under each viaduct
    for (const frac of [0.06, 0.28, 0.52, 0.76, 0.95]) {
      const idx = Math.floor(frac * segs);
      const pt = arcSamples[idx].pos;
      const h = Math.max(0.5, pt[1] - 0.35);
      addBoxMesh(staticMeshes, pt[0], 0.22, pt[2], 1.5, 0.44, 1.5, 'stoneDark');
      staticMeshes.push({ kind: 'column', pos: [pt[0], h * 0.5 + 0.1, pt[2]], scale: [0.42, h, 0.42], yaw: 0, mat: 'stoneLight' });
      addBoxMesh(staticMeshes, pt[0], pt[1] - 0.48, pt[2], 1.65, 0.2, 1.65, 'metalPrimary');
    }

    // Cascade Chute connecting lower viaduct terminal directly onto courtyard floor!
    const endPt = arcSamples[segs].pos;
    const endDir = arcSamples[segs].dir;
    const chuteDir = v3Norm([-endPt[0], 0, -endPt[2]]); // pointing inward toward central courtyard starburst!
    const chuteYaw = yawFromDir(chuteDir[0], chuteDir[2]);
    const chuteLen = 3.2;
    const cMidX = endPt[0] + chuteDir[0] * (chuteLen * 0.5);
    const cMidZ = endPt[2] + chuteDir[2] * (chuteLen * 0.5);

    // Translucent glass cascade chute ramp!
    surfaces.push({
      type: 'ramp',
      cx: cMidX, cz: cMidZ,
      hx: 0.95, hz: chuteLen * 0.5,
      yaw: chuteYaw,
      yStart: yBot,
      yEnd: 0.0,
      id: `chute_${side}`,
    });
    addDecorativeViaduct(
      staticMeshes,
      [
        { pos: [endPt[0], yBot, endPt[2]], dir: v3Norm([chuteDir[0], -yBot / chuteLen, chuteDir[2]]) },
        { pos: [endPt[0] + chuteDir[0] * chuteLen, 0.04, endPt[2] + chuteDir[2] * chuteLen], dir: v3Norm([chuteDir[0], -yBot / chuteLen, chuteDir[2]]) },
      ],
      1.65, 0.16, 0.34, 'glass', 'metalPrimary'
    );

    // Dominoes racing symmetrically across the curved elevated viaducts!
    const rawBridgePts = arcSamples.map((s) => s.pos);
    const domPts = resamplePath(rawBridgePts, 0.58);
    domPts.forEach((p, idx) => {
      const col = side < 0
        ? (idx % 5 === 0 ? 'gold' : idx % 2 === 0 ? 'ivory' : 'cobalt')
        : (idx % 5 === 0 ? 'gold' : idx % 2 === 0 ? 'obsidian' : 'ruby');
      dominoes.push({
        pos: p.pos,
        yaw: yawFromDir(p.dir[0], p.dir[2]),
        colorKey: col,
        order: ord + idx,
        isEdgeDrop: idx >= domPts.length - 2,
        group: side < 0 ? 'bridge_left' : 'bridge_right',
      });
    });

    // Twin elevated initiator steel spheres riding inside curved parapet rails!
    const sStart = arcSamples[0].pos;
    spheres.push({
      id: `bridge_sphere_${side}`,
      pos: [sStart[0], sStart[1] + 0.45, sStart[2]],
      radius: 0.42,
      active: true,
      sleep: true,
      guideId: `viaduct_rail_${side}`,
    });
    // Cascade marble perched right at the glass chute lip; launched straight down the chute toward (0,0,0)!
    spheres.push({
      id: `chute_sphere_${side}`,
      pos: [endPt[0] + chuteDir[0] * 0.22, yBot + 0.42, endPt[2] + chuteDir[2] * 0.22],
      radius: 0.40,
      active: true,
      sleep: true,
      guideId: `chute_rail_${side}`,
      wakeImpulse: [chuteDir[0] * 8.2, -0.4, chuteDir[2] * 8.2],
    });
    guides.push({
      id: `chute_rail_${side}`,
      type: 'channel',
      cx: cMidX, cz: cMidZ,
      yaw: chuteYaw,
      halfWidth: 0.85,
      hz: chuteLen * 0.72,
      yMin: -0.2,
      yMax: yBot + 1.4,
    });

    // Courtyard domino streams converging inward from chute base into the Central Starburst!
    const landX = endPt[0] + chuteDir[0] * (chuteLen - 0.15);
    const landZ = endPt[2] + chuteDir[2] * (chuteLen - 0.15);
    const floorPts = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const fx = landX * (1 - t);
      const fz = landZ * (1 - t) + Math.sin(t * Math.PI) * 0.55;
      floorPts.push([fx, 0, fz]);
    }
    const fRes = resamplePath(floorPts, 0.54);
    fRes.forEach((p, idx) => {
      dominoes.push({
        pos: p.pos,
        yaw: yawFromDir(p.dir[0], p.dir[2]),
        colorKey: idx % 3 === 0 ? 'gold' : side < 0 ? 'cobalt' : 'ruby',
        order: ord + domPts.length + idx,
        group: side < 0 ? 'court_left' : 'court_right',
      });
    });

    // Glass pillar flanking each viaduct chute landing!
    pillars.push({ basePos: [endPt[0] * 0.58, 0, endPt[2] * 0.58], radius: 0.42, height: 2.6, colorKey: 'glass' });

    const dir0 = arcSamples[0].dir;
    triggerActions.push({ type: 'dominoGroup', group: side < 0 ? 'bridge_left' : 'bridge_right', omega: 4.1 });
    triggerActions.push({
      type: 'sphere',
      id: `bridge_sphere_${side}`,
      vel: [dir0[0] * 7.5, 0.5, dir0[2] * 7.5],
    });
  }

  // Twin rear entrance arch gateway crowning start of both bridges
  addBoxMesh(staticMeshes, -1.8, yTop * 0.5, -R, 1.3, yTop, 1.3, 'stoneDark');
  addBoxMesh(staticMeshes, 1.8, yTop * 0.5, -R, 1.3, yTop, 1.3, 'stoneDark');
  staticMeshes.push({ kind: 'arch', pos: [0, yTop + 1.0, -R], scale: [1.05, 1.15, 0.95], yaw: 0, mat: 'stoneLight' });
  staticMeshes.push({ kind: 'torus', pos: [0, yTop + 3.0, -R], scale: [1.2, 1.2, 1.2], rotX: Math.PI * 0.5, mat: 'metalPrimary' });

  // Central Starburst Mandala (16 dramatic radial arms + inner tangential trigger ring + 4 crystalline obelisks!)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    pillars.push({ basePos: [Math.cos(a) * 2.15, 0, Math.sin(a) * 2.15], radius: 0.42, height: 2.75, colorKey: 'glass' });
  }
  const arms = 16;
  for (let p = 0; p < arms; p++) {
    const a = (p / arms) * Math.PI * 2;
    // Inner circular trigger domino links all 16 radial starburst arms instantaneously!
    const ringR = 0.85;
    dominoes.push({
      pos: [Math.cos(a) * ringR, 0, Math.sin(a) * ringR],
      yaw: yawFromDir(-Math.sin(a), Math.cos(a)),
      colorKey: 'gold',
      order: dominoes.length,
      group: 'star_ring',
    });
    for (let k = 0; k < 5; k++) {
      const r = 1.05 + k * 0.54;
      dominoes.push({
        pos: [Math.cos(a) * r, 0, Math.sin(a) * r],
        yaw: yawFromDir(Math.cos(a), Math.sin(a)),
        colorKey: k === 0 ? 'gold' : p % 2 === 0 ? 'cobalt' : 'ruby',
        order: dominoes.length,
        group: `star_${p}`,
      });
    }
  }

  return {
    id: 'bridges',
    name: 'Twin Helical Bridges',
    bounds: 22,
    initialFocus: [0, 2.2, 0],
    defaultCamera: { yaw: 0.40, pitch: 0.50, distance: 29.0, target: [1.3, 1.7, 0.5] },
    surfaces,
    guides,
    staticMeshes,
    dominoes,
    spheres,
    levers,
    pendulums,
    pillars,
    beams,
    triggerActions,
  };
}

// =============================================================================
// PRESET 3: KINETIC CASCADE TOWER (Multi-level Ziggurat + Shattering Glass Pillars)
// =============================================================================
function buildKineticCascadeTower() {
  const surfaces = [];
  const guides = [];
  const staticMeshes = [];
  const dominoes = [];
  const spheres = [];
  const levers = [];
  const pendulums = [];
  const pillars = [];
  const beams = [];
  const triggerActions = [];

  const tiers = [
    { half: 8.4, y: 0.85, mat: 'stoneDark' },
    { half: 6.4, y: 1.75, mat: 'stoneLight' },
    { half: 4.5, y: 2.65, mat: 'stoneDark' },
    { half: 2.75, y: 3.55, mat: 'stoneLight' },
    { half: 1.4, y: 4.45, mat: 'stoneDark' },
  ];

  // Build stepped monumental ziggurat platforms
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const prevY = i === 0 ? 0 : tiers[i - 1].y;
    const h = t.y - prevY;
    surfaces.push({ type: 'box', cx: 0, cz: 0, hx: t.half, hz: t.half, topY: t.y, id: `tier_${i}` });
    addBoxMesh(staticMeshes, 0, prevY + h * 0.5, 0, t.half * 2, h, t.half * 2, t.mat);
    // Gold architectural trim rim outlining every ziggurat tier edge
    addBoxMesh(staticMeshes, 0, t.y - 0.05, t.half + 0.03, t.half * 2 + 0.12, 0.09, 0.08, 'metalPrimary');
    addBoxMesh(staticMeshes, 0, t.y - 0.05, -t.half - 0.03, t.half * 2 + 0.12, 0.09, 0.08, 'metalPrimary');
    addBoxMesh(staticMeshes, t.half + 0.03, t.y - 0.05, 0, 0.08, 0.09, t.half * 2 + 0.12, 'metalPrimary');
    addBoxMesh(staticMeshes, -t.half - 0.03, t.y - 0.05, 0, 0.08, 0.09, t.half * 2 + 0.12, 'metalPrimary');
  }

  // Crown halo spire ring floating delicately over top ziggurat tier
  staticMeshes.push({ kind: 'torus', pos: [0, 6.2, 0], scale: [1.35, 1.35, 1.35], mat: 'metalPrimary' });
  staticMeshes.push({ kind: 'torus', pos: [0, 6.2, 0], scale: [0.95, 0.95, 0.95], rotX: Math.PI * 0.5, mat: 'glass' });

  // Outer perimeter colonnade corners (wide unobstructed gallery frame around ziggurat)
  for (const sx of [-13.8, 13.8]) {
    for (const sz of [-13.8, 13.8]) {
      addBoxMesh(staticMeshes, sx, 0.4, sz, 1.9, 0.8, 1.9, 'stoneDark');
      staticMeshes.push({ kind: 'column', pos: [sx, 4.2, sz], scale: [0.55, 6.8, 0.55], yaw: 0, mat: 'stoneLight' });
      addBoxMesh(staticMeshes, sx, 7.8, sz, 1.6, 0.35, 1.6, 'metalPrimary');
    }
  }

  // Volumetric sunbeams raking across the stepped pyramid edges
  beams.push({ pos: [-3.8, 7.2, -2.5], rot: [0.16, 0, -0.50], scale: [1.2, 1.05, 1.2] });
  beams.push({ pos: [2.8, 7.8, 3.2], rot: [-0.14, 0, -0.44], scale: [1.0, 1.0, 1.0] });

  // Crown glass beacon pillar + steel marble initiator on top tier!
  pillars.push({ basePos: [0, 4.45, 0], radius: 0.42, height: 2.35, colorKey: 'glass' });
  spheres.push({
    id: 'tower_crown_sphere',
    pos: [0, 4.9, -1.05],
    radius: 0.40,
    active: true,
    sleep: true,
  });

  // Build descending square-spiral domino ribbons wrapping EVERY tier ledge + glass pillar corners!
  let ord = 0;
  const colorCycle = ['ivory', 'gold', 'cobalt', 'ruby', 'emerald'];
  for (let ti = tiers.length - 1; ti >= 0; ti--) {
    const t = tiers[ti];
    const inset = t.half - 0.85;
    if (inset < 0.7) continue;
    const pts = [];
    // Smooth rounded-square loop (filleted corners keep 100% continuous torque transfer around all 4 sides!)
    const fillet = Math.min(1.35, inset * 0.52);
    const straight = inset - fillet;
    const cornerDefs = [
      { cx: straight, cz: -straight, a0: -Math.PI * 0.5, a1: 0 },
      { cx: straight, cz: straight, a0: 0, a1: Math.PI * 0.5 },
      { cx: -straight, cz: straight, a0: Math.PI * 0.5, a1: Math.PI },
      { cx: -straight, cz: -straight, a0: Math.PI, a1: Math.PI * 1.5 },
    ];
    for (let c = 0; c < 4; c++) {
      const cur = cornerDefs[c];
      const next = cornerDefs[(c + 1) % 4];
      for (let k = 0; k <= 8; k++) {
        const a = cur.a0 + ((cur.a1 - cur.a0) * k) / 8;
        pts.push([cur.cx + Math.cos(a) * fillet, t.y, cur.cz + Math.sin(a) * fillet]);
      }
      // Dramatic corner Crystal Pillars on alternating tiers (shatter spectacularly when struck!)
      if (ti >= 1 && (c + ti) % 2 === 0) {
        const midA = (cur.a0 + cur.a1) * 0.5;
        pillars.push({ basePos: [cur.cx + Math.cos(midA) * (fillet + 0.12), t.y, cur.cz + Math.sin(midA) * (fillet + 0.12)], radius: 0.36, height: 2.15, colorKey: 'glass' });
      }
      // Straight segment to next corner
      const ex0 = cur.cx + Math.cos(cur.a1) * fillet;
      const ez0 = cur.cz + Math.sin(cur.a1) * fillet;
      const ex1 = next.cx + Math.cos(next.a0) * fillet;
      const ez1 = next.cz + Math.sin(next.a0) * fillet;
      const steps = Math.max(3, Math.round(Math.hypot(ex1 - ex0, ez1 - ez0) * 1.6));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        pts.push([ex0 + (ex1 - ex0) * f, t.y, ez0 + (ez1 - ez0) * f]);
      }
    }
    const res = resamplePath(pts, 0.55);
    res.forEach((p, idx) => {
      dominoes.push({
        pos: p.pos,
        yaw: yawFromDir(p.dir[0], p.dir[2]),
        colorKey: colorCycle[(idx + ti) % colorCycle.length],
        order: ord++,
        isEdgeDrop: idx === res.length - 1 && ti > 0,
        group: `tier_${ti}`,
      });
    });

    // Drop chute connecting end of this tier cleanly onto next lower tier!
    if (ti > 0) {
      const nextT = tiers[ti - 1];
      const dropX = -inset;
      const dropZ0 = -inset;
      const dropZ1 = -nextT.half + 0.85;
      // Add an angled catapult ramp/chute on opposite side corners for thrilling steel sphere drops!
      const sideSign = ti % 2 === 0 ? 1 : -1;
      const lX = sideSign * (t.half - 0.15);
      const lZ = 0;
      const lYaw = sideSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      addBoxMesh(staticMeshes, lX, t.y + 0.18, lZ, 0.42, 0.36, 0.85, 'metalPrimary', lYaw);
      levers.push({
        id: `tower_lever_${ti}`,
        pivot: [lX, t.y + 0.42, lZ],
        yaw: lYaw,
        length: 2.8,
        width: 0.95,
        thickness: 0.15,
        restAngle: -0.15,
        minAngle: -0.35,
        maxAngle: 0.35,
        spring: 0.0,
        releaseSphereId: `tower_ball_${ti}`,
        releaseImpulse: [sideSign * 5.2, 2.8, sideSign * 1.4],
      });
      spheres.push({
        id: `tower_ball_${ti}`,
        pos: [lX + sideSign * 0.85, t.y + 0.72, lZ],
        radius: 0.38,
        active: true,
        sleep: true,
      });
      // Domino spur leading straight off the drop point toward next tier start
      const spurOriginX = 0;
      const spurOriginZ = -(nextT.half - 0.85);
      for (let m = 0; m < 4; m++) {
        const f = (m + 1) / 4;
        dominoes.push({
          pos: [spurOriginX + f * 1.4, nextT.y, spurOriginZ],
          yaw: yawFromDir(1, 0),
          colorKey: 'gold',
          order: ord++,
          group: `drop_${ti}`,
        });
      }
      // Subtle gold drop lip mark
      addBoxMesh(staticMeshes, dropX, t.y + 0.04, dropZ0 - 0.5, 0.9, 0.08, 0.45, 'metalPrimary');
    }
  }

  // Ground-level radiant octagonal domino ring encircling the entire ziggurat + 4 ground crystal obelisks!
  const groundPts = [];
  const gR = 10.2;
  for (let i = 0; i <= 140; i++) {
    const a = (i / 140) * Math.PI * 2;
    groundPts.push([Math.cos(a) * gR, 0, Math.sin(a) * gR]);
  }
  const gRes = resamplePath(groundPts, 0.58);
  gRes.forEach((p, idx) => {
    dominoes.push({
      pos: p.pos,
      yaw: yawFromDir(p.dir[0], p.dir[2]),
      colorKey: idx % 4 === 0 ? 'gold' : idx % 2 === 0 ? 'ivory' : 'cobalt',
      order: ord++,
      group: 'ground_ring',
    });
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    pillars.push({ basePos: [Math.cos(a) * 10.2, 0, Math.sin(a) * 10.2], radius: 0.45, height: 2.9, colorKey: 'glass' });
  }

  // Trigger crown steel marble AND kick off descending tiers simultaneously for layered kinetic symphony!
  triggerActions.push({ type: 'sphere', id: 'tower_crown_sphere', vel: [0, 1.2, 6.2] });
  triggerActions.push({ type: 'dominoGroup', group: 'tier_3', omega: 3.6 });
  triggerActions.push({ type: 'dominoGroup', group: 'tier_2', omega: 3.6 });
  triggerActions.push({ type: 'dominoGroup', group: 'tier_1', omega: 3.6 });
  triggerActions.push({ type: 'dominoGroup', group: 'tier_0', omega: 3.6 });
  triggerActions.push({ type: 'dominoGroup', group: 'ground_ring', omega: 3.8 });

  return {
    id: 'tower',
    name: 'Kinetic Cascade Tower',
    bounds: 22,
    initialFocus: [0, 2.4, 0],
    defaultCamera: { yaw: 0.62, pitch: 0.44, distance: 29.5, target: [1.1, 2.0, 0.2] },
    surfaces,
    guides,
    staticMeshes,
    dominoes,
    spheres,
    levers,
    pendulums,
    pillars,
    beams,
    triggerActions,
  };
}

export const PRESET_BUILDERS = {
  cathedral: buildGrandSpiralCathedral,
  bridges: buildTwinHelicalBridges,
  tower: buildKineticCascadeTower,
};

export const PRESET_ORDER = ['cathedral', 'bridges', 'tower'];
