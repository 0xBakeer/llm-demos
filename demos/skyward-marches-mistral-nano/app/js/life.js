// Animated block life: airships, sails, pennants, birds and garden motes.
import { boxMatrix, v3 } from './math.js';
import { PALETTE } from './world.js';

const matrix = new Float32Array(16);
const localMatrix = new Float32Array(16);
const frameMatrix = new Float32Array(16);
const segmentMatrix = new Float32Array(16);
const dragonFrame = new Float32Array(16);
const identityFrame = new Float32Array(16);
boxMatrix(identityFrame, 0, 0, 0, 1, 1, 1);

function box(batch, x, y, z, sx, sy, sz, color, yaw = 0, pitch = 0, roll = 0, emissive = 0, material = 0) {
  boxMatrix(matrix, x, y, z, sx, sy, sz, yaw, pitch, roll);
  batch.add(matrix, color, emissive, material);
}

function framePoint(frame, x, y, z) {
  return [
    frame[0] * x + frame[4] * y + frame[8] * z,
    frame[1] * x + frame[5] * y + frame[9] * z,
    frame[2] * x + frame[6] * y + frame[10] * z,
  ];
}

function localBox(batch, frame, center, local, size, color, emissive = 0, material = 0, roll = 0) {
  const p = framePoint(frame, local[0], local[1], local[2]);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Use the vessel's full basis, rather than axis-aligning its moving parts.
  for (let i = 0; i < 3; i++) {
    localMatrix[i] = frame[i] * size[0];
    localMatrix[4 + i] = (frame[4 + i] * cr + frame[8 + i] * sr) * size[1];
    localMatrix[8 + i] = (frame[8 + i] * cr - frame[4 + i] * sr) * size[2];
  }
  localMatrix[3] = localMatrix[7] = localMatrix[11] = 0;
  localMatrix[12] = center[0] + p[0];
  localMatrix[13] = center[1] + p[1];
  localMatrix[14] = center[2] + p[2];
  localMatrix[15] = 1;
  batch.add(localMatrix, color, emissive, material);
}

function basis(frame, v) {
  return [
    frame[0] * v[0] + frame[4] * v[1] + frame[8] * v[2],
    frame[1] * v[0] + frame[5] * v[1] + frame[9] * v[2],
    frame[2] * v[0] + frame[6] * v[1] + frame[10] * v[2],
  ];
}

function localSegment(batch, frame, center, a, b, width, thickness, color, emissive = 0, material = 0) {
  const delta = v3.sub(b, a);
  const length = v3.length(delta);
  if (length < 0.001) return;
  const xAxis = v3.scale(delta, 1 / length);
  let zAxis = v3.cross(xAxis, [0, 1, 0]);
  if (v3.length(zAxis) < 0.01) zAxis = [0, 0, 1];
  zAxis = v3.normalize(zAxis);
  const yAxis = v3.normalize(v3.cross(zAxis, xAxis));
  const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
  const p = framePoint(frame, mid[0], mid[1], mid[2]);
  const axes = [basis(frame, xAxis), basis(frame, yAxis), basis(frame, zAxis)];
  const scales = [length, thickness, width];
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) segmentMatrix[col * 4 + row] = axes[col][row] * scales[col];
  }
  segmentMatrix[3] = segmentMatrix[7] = segmentMatrix[11] = 0;
  segmentMatrix[12] = center[0] + p[0];
  segmentMatrix[13] = center[1] + p[1];
  segmentMatrix[14] = center[2] + p[2];
  segmentMatrix[15] = 1;
  batch.add(segmentMatrix, color, emissive, material);
}

function airshipPose(route, time) {
  const a = time * route.speed + route.phase;
  const x = route.cx + Math.cos(a) * route.rx;
  const z = route.cz + Math.sin(a) * route.rz;
  const y = route.cy + Math.sin(a * 2 + route.phase) * 4;
  const dx = -Math.sin(a) * route.rx * route.speed;
  const dz = Math.cos(a) * route.rz * route.speed;
  const dy = Math.cos(a * 2 + route.phase) * 8 * route.speed;
  const yaw = Math.atan2(-dz, dx);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  const roll = Math.sin(a * 1.3) * 0.055;
  boxMatrix(frameMatrix, 0, 0, 0, 1, 1, 1, yaw, pitch, roll);
  return { center: [x, y, z], yaw, pitch, roll, frame: frameMatrix };
}

function addAirship(batch, route, time) {
  const pose = airshipPose(route, time);
  const c = pose.center;
  const f = pose.frame;
  const s = route.scale;
  const hull = route.hue === 1 ? [0.42, 0.20, 0.12] : PALETTE.wood;
  const envelope = route.hue === 2 ? [0.72, 0.48, 0.30] : PALETTE.cream;
  const trim = route.hue === 1 ? PALETTE.gold : PALETTE.blueLight;
  // A segmented envelope, hull, deck, cabin and rigging make a readable vessel.
  for (let i = 0; i < 9; i++) {
    const lx = (-8 + i * 2) * s;
    const f0 = Math.sin((i + 1) / 10 * Math.PI);
    localBox(batch, f, c, [lx, 4.2 * s, 0], [2.25 * s, 3.8 * s * f0, 5.2 * s * f0], i % 3 === 0 ? trim : envelope, 0, 7);
  }
  localBox(batch, f, c, [0, -1.2 * s, 0], [16 * s, 2.6 * s, 4.2 * s], hull, 0, 4);
  localBox(batch, f, c, [8.2 * s, -1.0 * s, 0], [3 * s, 1.8 * s, 2.8 * s], hull, 0, 4);
  localBox(batch, f, c, [-8.2 * s, -1.0 * s, 0], [3 * s, 1.8 * s, 2.8 * s], hull, 0, 4);
  localBox(batch, f, c, [0, 0.2 * s, 0], [14 * s, 0.55 * s, 4.8 * s], PALETTE.woodLight, 0, 4);
  localBox(batch, f, c, [0, 1.5 * s, 0], [5 * s, 2.2 * s, 3.2 * s], PALETTE.ivory, 0, 2);
  localBox(batch, f, c, [0, 2.8 * s, 0], [5.8 * s, 0.5 * s, 3.8 * s], trim, 0, 1);
  for (const side of [-1, 1]) {
    localBox(batch, f, c, [0, 1.6 * s, side * 1.7 * s], [2.8 * s, 0.8 * s, 0.18 * s], PALETTE.window, 1, 4);
    localBox(batch, f, c, [-2 * s, -0.2 * s, side * 2.5 * s], [5 * s, 0.45 * s, 2.2 * s], trim, 0, 7);
  }
  localBox(batch, f, c, [0, 8.5 * s, 0], [0.45 * s, 10 * s, 0.45 * s], PALETTE.wood, 0, 4);
  localBox(batch, f, c, [0, 9.2 * s, 0], [0.35 * s, 6.5 * s, 6.2 * s], PALETTE.cream, 0, 7);
  localBox(batch, f, c, [0, 5.8 * s, 0], [0.35 * s, 3.2 * s, 8 * s], envelope, 0, 7);
  for (const side of [-1, 1]) {
    localBox(batch, f, c, [0, 5.5 * s, side * 3.2 * s], [0.18 * s, 7 * s, 0.18 * s], PALETTE.stoneDark, 0, 4);
  }
  // A small stern propeller and a bright pennant.
  const prop = time * 8 + route.phase;
  localBox(batch, f, c, [-9.5 * s, -1 * s, 0], [0.35 * s, 4.5 * s, 0.35 * s], PALETTE.gold, 0, 2, prop);
  localBox(batch, f, c, [0, 14.2 * s, 0], [2.8 * s, 0.8 * s, 0.18 * s], route.hue === 1 ? PALETTE.red : PALETTE.gold, 0, 7, Math.sin(time * 3 + route.phase) * 0.15);
}

function addWindmill(batch, mill, time) {
  const s = mill.scale;
  const hub = [mill.x, mill.y + 12 * s, mill.z + 3.2 * s];
  const angle = time * 0.65 + mill.phase;
  for (let i = 0; i < 4; i++) {
    const a = angle + i * Math.PI / 2;
    const len = 12 * s;
    const cx = hub[0] + Math.cos(a) * len * 0.5;
    const cy = hub[1] + Math.sin(a) * len * 0.5;
    box(batch, cx, cy, hub[2], len, 1.15 * s, 0.45 * s, i % 2 ? PALETTE.cream : PALETTE.woodLight, 0, a, 0, 0, 7);
    box(batch, cx, cy, hub[2] + 0.3 * s, len * 0.82, 0.25 * s, 0.18 * s, PALETTE.ivoryLight, 0, a, 0, 0, 7);
  }
  box(batch, hub[0], hub[1], hub[2] + 0.4 * s, 2.2 * s, 2.2 * s, 1.2 * s, PALETTE.gold, 0, 0, 0, 0, 2);
}

function addFlag(batch, flag, time) {
  const s = flag.scale;
  for (let i = 0; i < 5; i++) {
    const wave = Math.sin(time * 3.2 + flag.phase + i * 0.72) * 0.28 * s;
    box(batch, flag.x + i * 1.05 * s, flag.y - i * 0.12 * s + wave, flag.z + wave * 0.4, 1.15 * s, 0.72 * s, 0.16 * s, flag.color, 0, 0, wave, 0, 7);
  }
  box(batch, flag.x - 0.2 * s, flag.y - 1.5 * s, flag.z, 0.18 * s, 3.2 * s, 0.18 * s, PALETTE.wood, 0, 0, 0, 0, 4);
}

function addBird(batch, bird, time) {
  const a = time * bird.speed + bird.phase;
  const x = bird.cx + Math.cos(a) * bird.rx;
  const z = bird.cz + Math.sin(a) * bird.rz;
  const y = bird.cy + Math.sin(a * 2) * 8;
  const dx = -Math.sin(a) * bird.rx * bird.speed;
  const dz = Math.cos(a) * bird.rz * bird.speed;
  const yaw = Math.atan2(-dz, dx);
  const s = bird.scale;
  const flap = Math.sin(time * 7 + bird.phase) * 0.65;
  box(batch, x, y, z, 1.5 * s, 0.45 * s, 0.5 * s, PALETTE.dark, yaw, 0, 0, 0, 4);
  box(batch, x, y, z + 1.1 * s, 0.8 * s, 0.16 * s, 2.2 * s, PALETTE.ivory, yaw, 0, flap, 0, 7);
  box(batch, x, y, z - 1.1 * s, 0.8 * s, 0.16 * s, 2.2 * s, PALETTE.ivory, yaw, 0, -flap, 0, 7);
}

function addGardenLife(batch, world, time) {
  const p = world.discovery.position;
  const count = world.discovery.found ? 128 : 64;
  for (let i = 0; i < count; i++) {
    const a = time * (0.18 + (i % 5) * 0.025) + i * 2.39;
    const rr = 5 + (i % 7) * 2.2;
    const x = p[0] + Math.cos(a) * rr;
    const z = p[2] + Math.sin(a) * rr;
    const y = p[1] + Math.sin(a * 1.7 + i) * 8 + (i % 4) * 2;
    const color = world.discovery.found && i % 3 === 0 ? PALETTE.gold : (i % 3 === 1 ? PALETTE.crystal : PALETTE.violet);
    const size = world.discovery.found ? 1.1 : 0.8;
    box(batch, x, y, z, size, size, size, color, a, 0, 0, 1, 6);
  }
}

function membranePoint(dragon, point) {
  const p = framePoint(dragonFrame, point[0], point[1], point[2]);
  return [dragon.position[0] + p[0], dragon.position[1] + p[1], dragon.position[2] + p[2]];
}

function addMembraneQuad(dragon, a, b, c, d) {
  const points = [a, b, c, d].map((point) => membranePoint(dragon, point));
  const rawNormal = v3.cross(v3.sub(points[1], points[0]), v3.sub(points[2], points[0]));
  let normal = v3.length(rawNormal) > 0.001 ? v3.normalize(rawNormal) : [0, 1, 0];
  if (normal[1] < 0) normal = v3.scale(normal, -1);
  const color = PALETTE.membrane;
  const out = dragon.membraneVertices;
  for (const index of [0, 1, 2, 0, 2, 3]) {
    const p = points[index];
    out.push(p[0], p[1], p[2], normal[0], normal[1], normal[2], color[0], color[1], color[2], 0.92, 7);
  }
}

function mixPoint(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function addWingMembrane(dragon, side, root, elbow, wrist, tip, rootTrail, elbowTrail, wristTrail, tipTrail) {
  const sections = [
    [root, elbow, rootTrail, elbowTrail],
    [elbow, wrist, elbowTrail, wristTrail],
    [wrist, tip, wristTrail, tipTrail],
  ];
  sections.forEach((section, index) => {
    const [leadA, leadB, trailA, trailB] = section;
    const leadMid = mixPoint(leadA, leadB, 0.5);
    const trailMid = mixPoint(trailA, trailB, 0.5);
    trailMid[1] -= 1.1 + index * 0.35;
    trailMid[2] += side * 0.35;
    addMembraneQuad(dragon, leadA, leadMid, trailMid, trailA);
    addMembraneQuad(dragon, leadMid, leadB, trailB, trailMid);
  });
}

function addDragon(batch, d, time) {
  d.membraneVertices.length = 0;
  boxMatrix(dragonFrame, 0, 0, 0, 1, 1, 1, d.yaw, d.pitch, d.roll);
  const c = d.position;
  const fold = Math.max(0, Math.min(1, (d.speed - 32) / 55 + (d.vertical < -0.2 ? 0.15 : 0)));
  const flap = Math.sin(d.phase) * (0.32 + (d.boost ? 0.18 : 0)) * (1 - fold * 0.45);
  const tailPoint = (t) => [
    -5 - t * 20,
    -0.5 - Math.sin(t * Math.PI) * 1.2 + Math.sin(time * 2.2 - t * 5) * 0.45 * t,
    Math.sin(t * Math.PI * 1.3 + time * 1.4) * (0.5 + t * 3.5),
  ];
  // A long, curved, articulated tail with a gold spine.
  for (let i = 0; i < 14; i++) {
    const t = i / 14;
    const a = tailPoint(t);
    const b = tailPoint((i + 1) / 14);
    localSegment(batch, dragonFrame, c, a, b, 1.9 * (1 - t * 0.65), 1.6 * (1 - t * 0.65), i % 3 ? PALETTE.emerald : PALETTE.emeraldLight, 0, 2);
    const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 + 1.1, (a[2] + b[2]) * 0.5];
    localBox(batch, dragonFrame, c, mid, [0.55, 1.6, 0.55], PALETTE.gold, 0, 2);
  }
  const tailTip = tailPoint(1);
  const finRoot = tailPoint(0.78);
  const finA = [finRoot[0], finRoot[1] + 1, finRoot[2]];
  const finB = [tailTip[0] - 2, tailTip[1] + 5, tailTip[2]];
  const finC = [tailTip[0] - 4, tailTip[1] + 1, tailTip[2] + 3];
  const finD = [finRoot[0] - 1, finRoot[1] - 1, finRoot[2]];
  const finE = [tailTip[0] - 4, tailTip[1] - 2, tailTip[2] - 3];
  addMembraneQuad(d, finA, finB, finC, finD);
  addMembraneQuad(d, finA, finD, finE, finB);
  localSegment(batch, dragonFrame, c, finA, finB, 0.35, 0.45, PALETTE.gold, 0, 2);
  localSegment(batch, dragonFrame, c, finB, finC, 0.35, 0.45, PALETTE.gold, 0, 2);
  localSegment(batch, dragonFrame, c, finC, finD, 0.35, 0.45, PALETTE.gold, 0, 2);
  localSegment(batch, dragonFrame, c, finD, finA, 0.35, 0.45, PALETTE.gold, 0, 2);
  localSegment(batch, dragonFrame, c, finB, finE, 0.35, 0.45, PALETTE.gold, 0, 2);
  localBox(batch, dragonFrame, c, tailTip, [3.5, 2, 4], PALETTE.emeraldLight, 0, 2);
  localBox(batch, dragonFrame, c, [tailTip[0] - 1, tailTip[1] + 1, tailTip[2]], [0.8, 4, 0.8], PALETTE.gold, 0, 2);
  // Emerald torso, neck, head and warm belly plates.
  localBox(batch, dragonFrame, c, [0, 0, 0], [10, 3.2, 4], PALETTE.emerald, 0, 2);
  localBox(batch, dragonFrame, c, [3, 0.4, 0], [5, 3.8, 4.5], PALETTE.emeraldLight, 0, 2);
  localBox(batch, dragonFrame, c, [-4, -0.2, 0], [5, 3, 3.5], PALETTE.emeraldDark, 0, 2);
  localBox(batch, dragonFrame, c, [6, 1.2, 0], [4, 2.5, 3], PALETTE.emerald, 0, 2);
  localBox(batch, dragonFrame, c, [9, 2.2, 0], [4, 2.8, 3.2], PALETTE.emeraldLight, 0, 2);
  localBox(batch, dragonFrame, c, [11, 1.8, 0], [3, 1.5, 2.2], PALETTE.emerald, 0, 2);
  for (let i = 0; i < 5; i++) localBox(batch, dragonFrame, c, [-3 + i * 2, -1.8, 0], [1.4, 0.5, 2.8], PALETTE.brass, 0, 2);
  for (let i = 0; i < 8; i++) localBox(batch, dragonFrame, c, [-5 + i * 1.8, 2.4, 0], [0.65, 2.2, 0.65], PALETTE.gold, 0, 2);
  // Tucked jointed legs and gold claws.
  for (const side of [-1, 1]) {
    for (const x of [-3, 3]) {
      localBox(batch, dragonFrame, c, [x, -2, side * 2], [1.2, 3, 1.2], PALETTE.emeraldDark, 0, 2);
      localBox(batch, dragonFrame, c, [x + 1, -3.5, side * 2.5], [2.5, 1, 1], PALETTE.emerald, 0, 2);
      localBox(batch, dragonFrame, c, [x + 2, -3.8, side * 2.5], [0.8, 0.5, 1.4], PALETTE.gold, 0, 2);
    }
  }
  // Continuous scalloped membranes with contrasting finger bones.
  for (const side of [-1, 1]) {
    const root = [1, 1, side * 2];
    const elbow = [-1, 2 + flap * 3, side * (7 - fold * 2)];
    const wrist = [-4, 1 + flap * 5, side * (13 - fold * 5)];
    const tip = [-8, -1 + flap * 6, side * (18 - fold * 8)];
    const rootTrail = [-3, 0, side * 2.5];
    const elbowTrail = [-5, 1 + flap * 2, side * (7 - fold * 2)];
    const wristTrail = [-8, flap * 4, side * (12 - fold * 5)];
    const tipTrail = [-11, -1 + flap * 5, side * (16 - fold * 8)];
    addWingMembrane(d, side, root, elbow, wrist, tip, rootTrail, elbowTrail, wristTrail, tipTrail);
    localSegment(batch, dragonFrame, c, root, elbow, 0.5, 0.65, PALETTE.emeraldLight, 0, 2);
    localSegment(batch, dragonFrame, c, elbow, wrist, 0.5, 0.65, PALETTE.emeraldLight, 0, 2);
    localSegment(batch, dragonFrame, c, wrist, tip, 0.45, 0.55, PALETTE.gold, 0, 2);
    localSegment(batch, dragonFrame, c, root, rootTrail, 0.35, 0.4, PALETTE.gold, 0, 2);
    localSegment(batch, dragonFrame, c, elbow, elbowTrail, 0.35, 0.4, PALETTE.gold, 0, 2);
    localSegment(batch, dragonFrame, c, wrist, wristTrail, 0.35, 0.4, PALETTE.gold, 0, 2);
    localSegment(batch, dragonFrame, c, tip, tipTrail, 0.35, 0.4, PALETTE.gold, 0, 2);
    localBox(batch, dragonFrame, c, elbow, [1.1, 1.1, 1.1], PALETTE.gold, 0, 2);
    localBox(batch, dragonFrame, c, wrist, [1.0, 1.0, 1.0], PALETTE.gold, 0, 2);
    localSegment(batch, dragonFrame, c, tip, [tip[0] - 2, tip[1] + 0.5, tip[2] + side], 0.4, 0.4, PALETTE.gold, 0, 2);
  }
  // Horned head, bright eyes, and a small rider with reins.
  for (const side of [-1, 1]) {
    localSegment(batch, dragonFrame, c, [9, 3.4, side * 1.1], [12, 5.4, side * 1.8], 0.55, 0.55, PALETTE.gold, 0, 2);
    localBox(batch, dragonFrame, c, [10, 3, side * 1.7], [0.65, 0.65, 0.65], PALETTE.window, 1, 4);
    localSegment(batch, dragonFrame, c, [1, 4, side * 0.5], [9, 3, side], 0.12, 0.12, PALETTE.gold, 0, 2);
  }
  localBox(batch, dragonFrame, c, [0, 3.2, 0], [2.2, 2.2, 1.6], PALETTE.cream, 0, 7);
  localBox(batch, dragonFrame, c, [0, 4.8, 0], [1.2, 1.2, 1.2], PALETTE.ivory, 0, 2);
  localBox(batch, dragonFrame, c, [0, 5.5, 0], [1.4, 0.5, 1.4], PALETTE.gold, 0, 2);
  // Boost, climb and dive wakes are luminous trailing blocks.
  const wakeCount = d.boost ? 14 : (Math.abs(d.vertical || 0) > 0.15 ? 6 : 0);
  for (let i = 0; i < wakeCount; i++) {
    const t = i / Math.max(1, wakeCount - 1);
    const local = [-10 - t * 22, -1 + Math.sin(time * 5 + i) * 0.6, Math.sin(time * 3 + i * 1.7) * (1 + t * 2)];
    const color = d.boost ? PALETTE.gold : (d.vertical > 0 ? PALETTE.crystal : PALETTE.membrane);
    const size = 0.45 + t * 0.5;
    localBox(batch, dragonFrame, c, local, [size, size, size], color, 1, 6);
  }
}

function addSculptedClouds(batch, world, time) {
  for (const bank of world.cloudBanks) {
    const x = bank.x + Math.sin(time * 0.025 + bank.seed) * 10;
    const y = bank.y - 8 + Math.sin(time * 0.03 + bank.seed) * 2;
    const z = bank.z + Math.cos(time * 0.018 + bank.seed) * 5;
    const puffs = [
      [-0.35, 0.00, 0.05, 0.32, 0.45, 0.45, [0.42, 0.52, 0.62]],
      [-0.12, 0.05, 0.00, 0.42, 0.65, 0.55, [0.78, 0.80, 0.76]],
      [0.15, 0.02, -0.05, 0.38, 0.55, 0.50, [0.48, 0.58, 0.66]],
      [0.35, 0.08, 0.04, 0.28, 0.40, 0.38, [0.58, 0.66, 0.70]],
      [-0.20, 0.35, 0.02, 0.32, 0.35, 0.40, [1.0, 0.86, 0.62]],
      [0.05, 0.45, 0.00, 0.28, 0.30, 0.35, [0.95, 0.90, 0.76]],
      [0.25, 0.32, -0.04, 0.22, 0.25, 0.30, [1.0, 0.90, 0.70]],
      [-0.05, 0.62, 0.00, 0.18, 0.20, 0.22, [0.98, 0.94, 0.82]],
    ];
    for (const puff of puffs) {
      const turn = Math.sin(bank.seed + puff[0] * 4) * 0.12;
      box(batch, x + bank.w * puff[0], y + bank.h * puff[1], z + bank.d * puff[2], bank.w * puff[3], bank.h * puff[4], bank.d * puff[5], puff[6], turn);
    }
  }
}

function addCourse(batch, world, time) {
  const course = world.course;
  if (!course.active) return;
  for (const gate of course.gates) {
    const forward = v3.normalize(gate.direction);
    let u = v3.cross(forward, [0, 1, 0]);
    if (v3.length(u) < 0.01) u = [1, 0, 0];
    u = v3.normalize(u);
    const v = v3.normalize(v3.cross(u, forward));
    const radius = gate.radius * (1 + gate.pulse * 0.12);
    const color = gate.passed ? PALETTE.crystal : PALETTE.gold;
    const segments = 18;
    for (let j = 0; j < segments; j++) {
      const a = j / segments * Math.PI * 2;
      const b = (j + 1) / segments * Math.PI * 2;
      const p1 = v3.add(gate.position, v3.add(v3.scale(u, Math.cos(a) * radius), v3.scale(v, Math.sin(a) * radius)));
      const p2 = v3.add(gate.position, v3.add(v3.scale(u, Math.cos(b) * radius), v3.scale(v, Math.sin(b) * radius)));
      localSegment(batch, identityFrame, [0, 0, 0], p1, p2, 0.75 + gate.pulse * 0.5, 0.75 + gate.pulse * 0.5, color, 1, 6);
    }
  }
  if (course.completed) {
    const age = time - course.celebrationTime;
    if (age >= 0 && age < 6) {
      for (const streamer of course.streamers) {
        const p = v3.add(streamer.origin, v3.scale(streamer.velocity, age));
        p[1] -= 3 * age * age;
        box(batch, p[0], p[1], p[2], streamer.size, streamer.size, streamer.size, streamer.color, time * 2 + streamer.phase, 0, time, 1, 6);
      }
    }
  }
}

export function buildLife(batch, world, time) {
  batch.begin();
  for (const route of world.airships) addAirship(batch, route, time);
  for (const mill of world.windmills) addWindmill(batch, mill, time);
  for (const flag of world.flags) addFlag(batch, flag, time);
  for (const bird of world.birds) addBird(batch, bird, time);
  addSculptedClouds(batch, world, time);
  addGardenLife(batch, world, time);
  if (world.dragon.active) addDragon(batch, world.dragon, time);
  addCourse(batch, world, time);
  batch.end();
  return batch.count;
}
