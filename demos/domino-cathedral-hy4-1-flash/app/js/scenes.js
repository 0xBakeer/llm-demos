// Three monumental presets. All geometry is procedural; all dominoes are physical bodies.
import { MeshBuilder, PATTERN, matPar } from './geometry.js';
import { add, scale, norm, sub, dist } from './math.js';

const TAU = Math.PI * 2;
const WHITE = [1, 1, 1];
const GOLD = matPar(0.19, 0.94, PATTERN.GOLD);
const OBS = matPar(0.13, 0.14, PATTERN.OBSIDIAN);
const MARBLE = matPar(0.27, 0.02, PATTERN.MARBLE);
const PORC = matPar(0.15, 0.04, PATTERN.PORCELAIN);
const GEM = matPar(0.05, 0.12, PATTERN.GEM);
const CRYSTAL = matPar(0.04, 0.15, PATTERN.CRYSTAL);
const FLOOR_M = matPar(0.38, 0.04, PATTERN.FLOOR);
const FLOOR_Y = 0.42;

function roleAt(i, bias = 0) {
  const k = i + bias;
  if (k % 17 === 0) return 3;       // ruby
  if (k % 23 === 0) return 4;       // emerald
  if (k % 9 === 0) return 2;        // cobalt
  if (k % 6 === 0) return 1;        // gold
  return 0;                          // ivory
}

function snapDomino(d, world, maxY = Infinity) {
  const y = world.supportHeight(d.home[0], d.home[2], maxY);
  d.home[1] = y;
  d.pos = [d.home[0], y + d.h * 0.5, d.home[2]];
}

function buildHall(b, world) {
  // Serene museum hall floor
  b.disc(0, 0, 0, 0, 62, 72, WHITE, FLOOR_M);

  // Stepped central obsidian plinth
  for (let k = 0; k < 3; k++) {
    const r = 14.6 - k * 0.55;
    const y0 = k * 0.14, y1 = y0 + 0.14;
    b.cylinder(0, y0, 0, r, r, 0.14, 8, WHITE, OBS, true, false);
    b.disc(0, y1 + 0.004, 0, r - 0.18, r, 8, WHITE, GOLD);
  }
  // Inlaid concentric gold rings on the plinth floor
  for (const r of [4.2, 7.6, 10.8, 13.2]) b.disc(0, FLOOR_Y + 0.008, 0, r, r + 0.055, 64, WHITE, GOLD);

  // Grand surrounding colonnade
  const cols = 20, R = 34;
  for (let i = 0; i < cols; i++) {
    const a0 = (i / cols) * TAU, a1 = ((i + 1) / cols) * TAU;
    const x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R;
    b.column(x0, 0, z0, 0.82, 15.2, WHITE, MARBLE, WHITE);
    // Arcade arch between adjacent columns
    const am = (a0 + a1) * 0.5;
    const mx = Math.cos(am) * R, mz = Math.sin(am) * R;
    const chord = 2 * R * Math.sin(Math.PI / cols);
    b.arch(mx, 10.4, mz, chord * 0.5, 0.34, 0, Math.PI, 9, 6, -am - Math.PI * 0.5, WHITE, MARBLE);
    // Warm clerestory window slit on the outer drum
    const wx = Math.cos(a0) * 38.5, wz = Math.sin(a0) * 38.5;
    b.box(wx, 10.2, wz, 2.2, 6.2, 0.12, [3.4, 2.7, 1.75], GOLD, -a0 + Math.PI * 0.5);
    b.box(wx, 6.9, wz, 2.8, 0.26, 0.32, WHITE, GOLD, -a0 + Math.PI * 0.5);
    b.box(wx, 13.5, wz, 2.8, 0.26, 0.32, WHITE, GOLD, -a0 + Math.PI * 0.5);
  }
  // Entablature & upper cornice rings
  b.disc(0, 15.4, 0, R - 1.1, R + 1.1, 64, WHITE, MARBLE);
  b.disc(0, 15.54, 0, R - 0.85, R - 0.62, 64, WHITE, GOLD);
  b.disc(0, 15.54, 0, R + 0.7, R + 0.92, 64, WHITE, GOLD);
  // Outer hall wall
  b.cylinder(0, 0, 0, 40.5, 40.5, 17.5, 48, [0.5, 0.48, 0.46], MARBLE, false, false);
}

function buildStaircase(b, world, start, end, steps, width, lanes, firstChain) {
  const d = norm([end[0] - start[0], 0, end[2] - start[2]]);
  const yaw = Math.atan2(d[0], d[2]);
  const right = [-d[2], 0, d[0]];
  const horiz = Math.hypot(end[0] - start[0], end[2] - start[2]);
  const depth = horiz / steps;
  const drop = (start[1] - end[1]) / steps;
  for (let s = 0; s < steps; s++) {
    const y = start[1] - s * drop;
    const distAlong = (s + 0.5) * depth;
    const cx = start[0] + d[0] * distAlong;
    const cz = start[2] + d[2] * distAlong;
    b.box(cx, y - 0.3, cz, width, 0.6, depth + 0.05, WHITE, OBS, yaw);
    b.box(cx + right[0] * width * 0.49, y + 0.03, cz + right[2] * width * 0.49,
      0.09, 0.07, depth + 0.05, WHITE, GOLD, yaw);
    b.box(cx - right[0] * width * 0.49, y + 0.03, cz - right[2] * width * 0.49,
      0.09, 0.07, depth + 0.05, WHITE, GOLD, yaw);
    world.addPlatform(cx, y, cz, width, depth + 0.12, yaw, 0.6);
  }
  // Massive supporting spine & flanking balustrades
  const mid = scale(add(start, end), 0.5);
  const midY = (start[1] + end[1]) * 0.5;
  b.box(mid[0], midY * 0.5, mid[2], width * 0.72, midY, horiz * 0.9, WHITE, OBS, yaw);
  for (const side of [-1, 1]) {
    const p0 = add(start, scale(right, side * width * 0.56));
    const p1 = add(end, scale(right, side * width * 0.56));
    b.slab([p0[0], p0[1] + 0.22, p0[2]], [p1[0], p1[1] + 0.22, p1[2]], 0.16, 0.35, WHITE, GOLD);
  }
  // Domino lanes down the staircase
  for (let lane = 0; lane < lanes; lane++) {
    const off = lanes === 1 ? 0 : (lane / (lanes - 1) - 0.5) * (width - 0.85);
    const pts = [];
    for (let s = 0; s <= steps; s++) {
      const y = start[1] - Math.min(s, steps - 0.01) * drop;
      const t = (s / steps) * horiz;
      pts.push([start[0] + d[0] * t + right[0] * off, y, start[2] + d[2] * t + right[2] * off]);
    }
    const chain = world.addChain(pts, (i) => roleAt(i, lane * 3), { chain: firstChain + lane, spacing: world.spacing });
    for (const domino of chain) snapDomino(domino, world, domino.home[1] + 0.35);
  }
  return { end, dir: d, yaw };
}

export function buildCathedral(world, b) {
  buildHall(b, world);
  const PY = FLOOR_Y;

  // Central mandala bloom inlay
  b.disc(0, PY + 0.025, 0, 0, 2.75, 48, WHITE, OBS);
  for (let k = 0; k < 3; k++) b.disc(0, PY + 0.04, 0, 0.9 + k * 0.78, 0.98 + k * 0.78, 48, WHITE, GOLD);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    b.box(Math.cos(a) * 1.75, PY + 0.05, Math.sin(a) * 1.75, 0.12, 0.035, 1.25, WHITE, GOLD, -a + Math.PI * 0.5);
    b.box(Math.cos(a + Math.PI / 12) * 2.35, PY + 0.055, Math.sin(a + Math.PI / 12) * 2.35,
      0.18, 0.05, 0.18, [1.0, 0.25, 0.28], GEM);
  }
  world.mandalaCenter = [0, PY, 0];

  // Twin arched colonnades flanking the arena
  for (const side of [-1, 1]) {
    const aStart = side > 0 ? -0.85 : Math.PI - 0.85;
    const span = 1.7;
    const count = 7;
    const R = 12.6;
    for (let i = 0; i < count; i++) {
      const a = aStart + (i / (count - 1)) * span;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      b.column(x, PY, z, 0.42, 6.4, WHITE, MARBLE, WHITE);
      if (i < count - 1) {
        const a2 = aStart + ((i + 1) / (count - 1)) * span;
        const am = (a + a2) * 0.5;
        const chord = 2 * R * Math.sin((span / (count - 1)) * 0.5);
        b.arch(Math.cos(am) * R, PY + 5.0, Math.sin(am) * R, chord * 0.5, 0.2,
          0, Math.PI, 8, 6, -am - Math.PI * 0.5, WHITE, MARBLE);
      }
    }
    // Gold architrave crown
    const arcPts = [];
    for (let i = 0; i <= 18; i++) {
      const a = aStart + (i / 18) * span;
      arcPts.push([Math.cos(a) * R, PY + 6.65, Math.sin(a) * R]);
    }
    b.sweep(arcPts, 0.4, 0.22, WHITE, GOLD);
    // Decorative standing crown dominoes along the colonnade pedestals
    const crownPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = aStart + (i / 24) * span;
      crownPts.push([Math.cos(a) * (R - 1.1), PY + 0.02, Math.sin(a) * (R - 1.1)]);
    }
    world.addChain(crownPts, (i) => i % 5 === 0 ? 1 : 0, { chain: 20 + side, spacing: world.spacing });
  }

  // Grand obsidian staircase descending into the spiral
  const a0 = 2.62;
  const stairStart = [Math.cos(a0) * 19.2, 8.6, Math.sin(a0) * 19.2];
  const stairEnd = [Math.cos(a0) * 11.35, 1.42, Math.sin(a0) * 11.35];
  const st = buildStaircase(b, world, stairStart, stairEnd, 13, 3.3, 3, 0);

  // Fan of golden initiator dominoes at the stair crown
  const fanPts = [];
  for (let i = 0; i <= 8; i++) {
    const a = a0 - 0.55 + (i / 8) * 1.1;
    fanPts.push([Math.cos(a) * 19.8 + st.dir[0] * 0.2, 8.6, Math.sin(a) * 19.8 + st.dir[2] * 0.2]);
  }
  world.addChain(fanPts, () => 1, { chain: 0, spacing: world.spacing });

  // Grand spiral labyrinth: two interleaved descending arms
  const spiral = (u, off = 0) => {
    const theta = a0 + u * TAU * 2.35;
    const r = 11.2 - 8.55 * u + off;
    const y = 1.42 - 0.92 * u;
    return [Math.cos(theta) * r, y, Math.sin(theta) * r];
  };
  const spiralTangent = (u, off = 0) => {
    const p = spiral(u, off), q = spiral(u + 0.001, off);
    return norm(sub(q, p));
  };

  // Swept obsidian ramp + supporting platforms, with a gap for the seesaw bridge
  const gapA = 0.275, gapB = 0.325;
  for (let k = 0; k < 72; k++) {
    const u0 = k / 72, u1 = (k + 1) / 72;
    const um = (u0 + u1) * 0.5;
    if (um > gapA && um < gapB) continue;
    const p0 = spiral(u0, -0.55), p1 = spiral(u1, -0.55);
    const t = spiralTangent(um, -0.55);
    const yaw = Math.atan2(t[0], t[2]);
    b.slab(p0, p1, 2.65, 0.42, WHITE, OBS);
    // Golden outer & inner edge trims
    const right = [-t[2], 0, t[0]];
    for (const s of [-1, 1]) {
      const q0 = add(p0, scale(right, s * 1.28));
      const q1 = add(p1, scale(right, s * 1.28));
      b.slab([q0[0], q0[1] + 0.045, q0[2]], [q1[0], q1[1] + 0.045, q1[2]], 0.09, 0.09, WHITE, GOLD);
    }
    const c = scale(add(p0, p1), 0.5);
    world.addPlatform(c[0], c[1], c[2], 2.6, dist(p0, p1) + 0.16, yaw, 0.42);
  }
  // Central pedestal under the spiral
  b.cylinder(0, PY, 0, 2.9, 2.15, 1.05, 24, WHITE, OBS, true, false);
  b.disc(0, PY + 1.06, 0, 1.9, 2.2, 32, WHITE, GOLD);

  // Domino streams on both spiral arms
  for (const arm of [0, 1]) {
    const off = arm === 0 ? 0.18 : -1.28;
    const pts = [];
    const uStart = arm === 0 ? 0.0 : 0.012;
    for (let i = 0; i <= 180; i++) {
      const u = uStart + (1 - uStart) * (i / 180);
      if (arm === 0 && u > gapA + 0.01 && u < gapB - 0.005) continue;
      pts.push(spiral(u, off));
    }
    world.addChain(pts, (i) => roleAt(i, arm * 5), { chain: 4 + arm, spacing: world.spacing });
  }
  // Radial spoke connectors between the spiral arms
  for (const u of [0.11, 0.44, 0.62, 0.81]) {
    const p = [spiral(u, 0.18), spiral(u + 0.016, -0.55), spiral(u + 0.032, -1.28)];
    world.addChain(p, () => 1, { chain: 10, spacing: world.spacing * 0.96 });
  }
  // Branch feeders from the outer spiral into the twin colonnade crown ribbons
  for (const side of [-1, 1]) {
    const aStart = side > 0 ? -0.85 : Math.PI - 0.85;
    const u = side > 0 ? 0.19 : 0.403;
    const from = spiral(u, 0.18);
    const to = [Math.cos(aStart) * 11.5, PY + 0.02, Math.sin(aStart) * 11.5];
    const mid = scale(add(from, to), 0.5);
    world.addChain([from, [mid[0], (from[1] + to[1]) * 0.5, mid[2]], to],
      () => 1, { chain: 18 + side, spacing: world.spacing });
  }

  // Spring-loaded seesaw lever bridge across the spiral gap
  const lvU = (gapA + gapB) * 0.5;
  const lvP = spiral(lvU, 0.18);
  const lvDir = spiralTangent(lvU, 0.18);
  const lev = world.addLever([lvP[0], lvP[1] + 0.16, lvP[2]], lvDir, 3.0,
    { k: 20, damp: 2.6, threshold: 0.16, launchSpeed: 10.5, launchUp: 5.2 });
  const far = add(lvP, scale(lvDir, 1.0));
  const ball = world.addSphere([far[0], far[1] + 0.55, far[2]], [0, 0, 0], [0.86, 0.90, 0.96],
    { lever: world.levers.length - 1 });
  lev.sphereIdx = world.spheres.length - 1;
  // Golden fulcrum & landing terrace
  b.box(lvP[0], lvP[1] - 0.16, lvP[2], 0.55, 0.55, 0.55, WHITE, GOLD);
  const land = add(lvP, scale(lvDir, 3.15));
  b.box(land[0], land[1] - 0.22, land[2], 1.8, 0.44, 1.8, WHITE, OBS, Math.atan2(lvDir[0], lvDir[2]));
  world.addPlatform(land[0], land[1], land[2], 1.8, 1.8, Math.atan2(lvDir[0], lvDir[2]), 0.44);
  const landPts = [spiral(gapB + 0.015, 0.18), spiral(gapB + 0.045, 0.18), spiral(gapB + 0.08, 0.18)];
  world.addChain(landPts, (i) => i % 3 === 0 ? 1 : 0, { chain: 14, spacing: world.spacing });

  // Swinging pendulum gates suspended above the spiral
  for (const u of [0.17, 0.53, 0.78]) {
    const p = spiral(u, -0.55);
    const pivot = [p[0], p[1] + 2.7, p[2]];
    const t = spiralTangent(u, -0.55);
    world.addPendulum(pivot, t, 1.75, { idle: 0.13, damp: 0.42, phase: u * 10 });
    // Suspension gantry arch
    b.box(pivot[0], pivot[1] + 0.12, pivot[2], 0.22, 0.22, 0.22, WHITE, GOLD);
    const side = [-t[2], 0, t[0]];
    for (const s of [-1, 1]) {
      const q = add(pivot, scale(side, s * 1.25));
      b.box(q[0], p[1] + 1.35, q[2], 0.12, 2.8, 0.12, WHITE, GOLD);
    }
  }
}

export function buildBridges(world, b) {
  buildHall(b, world);
  const PY = FLOOR_Y;

  // Central sunken reflective obsidian courtyard
  b.disc(0, PY + 0.02, 0, 0, 8.4, 64, WHITE, OBS);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    b.box(Math.cos(a) * 5.2, PY + 0.045, Math.sin(a) * 5.2, 0.08, 0.03, 4.6, WHITE, GOLD, -a + Math.PI * 0.5);
  }
  b.disc(0, PY + 0.05, 0, 1.35, 1.48, 48, WHITE, GOLD);
  world.mandalaCenter = [0, PY, 0];

  // Two mirrored helical viaducts sweeping over the courtyard
  for (const side of [-1, 1]) {
    const viaduct = (u, off = 0) => {
      const a = (side > 0 ? 0.3 : Math.PI + 0.3) + side * u * Math.PI * 1.45;
      const r = 12.8 - 5.6 * u + off;
      const y = 8.2 - 5.6 * u + Math.sin(u * Math.PI) * 1.15;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    const deckPts = [];
    for (let i = 0; i <= 70; i++) deckPts.push(viaduct(i / 70, 0));
    b.sweep(deckPts, 2.35, 0.45, WHITE, OBS, WHITE);
    for (let i = 0; i < 70; i++) {
      const u0 = i / 70, u1 = (i + 1) / 70;
      const p0 = viaduct(u0), p1 = viaduct(u1);
      const c = scale(add(p0, p1), 0.5);
      const t = norm(sub(p1, p0));
      world.addPlatform(c[0], c[1], c[2], 2.3, dist(p0, p1) + 0.18, Math.atan2(t[0], t[2]), 0.45);
      // Supporting piers & arch ribs every 9 segments
      if (i % 9 === 0) {
        b.column(c[0], PY, c[2], 0.30, Math.max(0.4, c[1] - PY - 0.4), WHITE, MARBLE, WHITE);
        b.arch(c[0], c[1] - 1.55, c[2], 1.55, 0.16, 0, Math.PI, 8, 5,
          -Math.atan2(t[2], t[0]), WHITE, GOLD);
      }
    }
    // Two parallel streams racing across each viaduct
    for (let lane = 0; lane < 2; lane++) {
      const off = lane === 0 ? 0.48 : -0.48;
      const pts = [];
      for (let i = 0; i <= 90; i++) pts.push(viaduct(i / 90, off));
      world.addChain(pts, (i) => roleAt(i, lane * 4 + (side > 0 ? 0 : 7)),
        { chain: (side > 0 ? 0 : 2) + lane, spacing: world.spacing });
    }

    // Vertical cascade chute from viaduct end down to the courtyard starburst
    const end = viaduct(1, 0);
    const endDir = norm(sub(viaduct(1, 0), viaduct(0.985, 0)));
    const chuteSteps = 7;
    const chuteDir = norm([Math.cos(side > 0 ? -1.3 : Math.PI - 1.3), 0, Math.sin(side > 0 ? -1.3 : Math.PI - 1.3)]);
    const chutePts = [];
    for (let s = 0; s < chuteSteps; s++) {
      const y = end[1] - (s + 1) * (end[1] - PY - 0.15) / chuteSteps;
      const cx = end[0] + chuteDir[0] * (s + 1) * 0.62;
      const cz = end[2] + chuteDir[2] * (s + 1) * 0.62;
      const yaw = Math.atan2(chuteDir[0], chuteDir[2]);
      b.box(cx, y - 0.22, cz, 1.7, 0.44, 0.76, WHITE, OBS, yaw);
      b.box(cx, y + 0.02, cz, 1.7, 0.05, 0.07, WHITE, GOLD, yaw);
      world.addPlatform(cx, y, cz, 1.7, 0.9, yaw, 0.44);
      chutePts.push([cx, y, cz]);
    }
    world.addChain(chutePts, (i) => i % 3 === 0 ? 1 : 0,
      { chain: 8 + side, spacing: world.spacing * 0.82 });
    for (const d of world.dominoes.slice(-10)) snapDomino(d, world, d.home[1] + 0.35);

    // Mid-span seesaw launcher & steel sphere aimed across the courtyard
    const lv = viaduct(0.46, 0);
    const lDir = norm(sub(viaduct(0.47, 0), viaduct(0.45, 0)));
    const lever = world.addLever([lv[0], lv[1] + 0.16, lv[2]], lDir, 2.4,
      { k: 24, threshold: 0.18, launchSpeed: 11.5, launchUp: 5.5 });
    const ballPos = add(lv, scale(lDir, 0.8));
    world.addSphere([ballPos[0], ballPos[1] + 0.5, ballPos[2]], [0, 0, 0], [0.86, 0.9, 0.96],
      { lever: world.levers.length - 1 });
    lever.sphereIdx = world.spheres.length - 1;
    b.box(lv[0], lv[1] - 0.16, lv[2], 0.42, 0.42, 0.42, WHITE, GOLD);

    // Hanging pendulum gate beneath the arch
    const pv = viaduct(0.72, 0);
    world.addPendulum([pv[0], pv[1] + 2.4, pv[2]], endDir, 1.55,
      { idle: 0.15, damp: 0.38, phase: side * 1.8 });
  }

  // Synchronized central 16-spoke starburst on the lower courtyard tier
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const r = 1.55 + i * 0.62;
      pts.push([Math.cos(a) * r, PY + 0.05, Math.sin(a) * r]);
    }
    world.addChain(pts, (i) => k % 4 === 0 ? (i > 4 ? 3 : 1) : roleAt(i + k * 2),
      { chain: 16, spacing: world.spacing });
  }
}

export function buildTower(world, b) {
  buildHall(b, world);
  const PY = FLOOR_Y;
  const levels = 6;
  const levelY = [], levelR = [];
  for (let l = 0; l < levels; l++) {
    const y = PY + 0.55 + l * 1.72;
    const r = 9.6 - l * 1.28;
    levelY.push(y); levelR.push(r);
    const rot = l * (Math.PI / 8);
    b.cylinder(0, y - 0.5, 0, r, r, 0.5, 8, WHITE, l % 2 ? OBS : MARBLE, true, false);
    b.disc(0, y + 0.008, 0, r - 0.22, r, 8, WHITE, GOLD);
    world.addPlatform(0, y, 0, r * 2.0, r * 2.0, 0, 0.5);
    // Zigzag radial domino ribbon on each octagonal terrace
    if (l > 0) {
      const pts = [];
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const a = rot + (i / n) * TAU;
        const rr = r - 0.72 - (i % 2) * 0.55;
        pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
      }
      world.addChain(pts, (i) => roleAt(i, l * 3), { chain: 20 + l, spacing: world.spacing });
    }
  }
  world.mandalaCenter = [0, levelY[0], 0];

  // Central golden spire crown
  b.cylinder(0, levelY[levels - 1], 0, 1.05, 0.12, 3.6, 8, WHITE, GOLD);
  b.disc(0, levelY[levels - 1] + 3.62, 0, 0, 0.35, 12, [3.0, 2.2, 1.2], GEM);

  // Spiraling ziggurat ramp: from crown down to courtyard
  const ramp = (u, off = 0) => {
    const a = 0.4 + u * TAU * 2.6;
    const r = 3.45 + 6.35 * u + off;
    const y = levelY[levels - 1] - (levelY[levels - 1] - PY - 0.1) * u;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const rampPts = [];
  for (let i = 0; i <= 96; i++) rampPts.push(ramp(i / 96, 0));
  b.sweep(rampPts, 1.85, 0.38, WHITE, OBS, WHITE);
  for (let i = 0; i < 96; i++) {
    const p0 = ramp(i / 96), p1 = ramp((i + 1) / 96);
    const c = scale(add(p0, p1), 0.5);
    const t = norm(sub(p1, p0));
    world.addPlatform(c[0], c[1], c[2], 1.8, dist(p0, p1) + 0.16, Math.atan2(t[0], t[2]), 0.38);
  }
  const mainPts = [];
  for (let i = 0; i <= 180; i++) mainPts.push(ramp(i / 180, 0.2));
  world.addChain(mainPts, (i) => roleAt(i), { chain: 0, spacing: world.spacing });
  const innerPts = [];
  for (let i = 0; i <= 180; i++) innerPts.push(ramp(i / 180, -0.45));
  world.addChain(innerPts, (i) => roleAt(i, 4), { chain: 1, spacing: world.spacing });

  // Glass crystal pillars around the ziggurat & on terrace edges
  const pillars = [
    [10.6, PY, 3.2], [-10.6, PY, 3.2], [10.6, PY, -3.2], [-10.6, PY, -3.2],
    [0, PY, 11.4], [0, PY, -11.4],
    [6.9, levelY[2], 0], [-6.9, levelY[2], 0],
  ];
  for (let i = 0; i < pillars.length; i++) {
    const [x, y, z] = pillars[i];
    const h = i < 6 ? 3.4 : 2.5;
    const tint = i % 3 === 0 ? [0.72, 0.95, 1.0] : i % 3 === 1 ? [1.0, 0.78, 0.72] : [0.85, 0.9, 1.0];
    world.addPillar(x, y, z, h, 0.42, tint);
    b.disc(x, y + 0.02, z, 0, 0.75, 8, WHITE, GOLD);
  }

  // Catapult ramps that launch chrome spheres into the glass pillars
  for (let i = 0; i < 3; i++) {
    const a = i * (TAU / 3) + 0.6;
    const lvl = i === 0 ? 1 : i === 1 ? 3 : 4;
    const r = levelR[lvl] - 1.1;
    const p = [Math.cos(a) * r, levelY[lvl], Math.sin(a) * r];
    const dir = norm([Math.cos(a), 0, Math.sin(a)]);
    const lever = world.addLever([p[0], p[1] + 0.2, p[2]], dir, 2.3,
      { k: 28, threshold: 0.17, launchSpeed: 9.8, launchUp: 4.6 });
    const sp = add(p, scale(dir, 0.72));
    world.addSphere([sp[0], sp[1] + 0.55, sp[2]], [0, 0, 0], [0.86, 0.9, 0.96],
      { lever: world.levers.length - 1 });
    lever.sphereIdx = world.spheres.length - 1;
    b.box(p[0], p[1] - 0.1, p[2], 0.4, 0.4, 0.4, WHITE, GOLD);
    // Pendulum gate above the catapult
    world.addPendulum([p[0], p[1] + 2.8, p[2]], dir, 1.65,
      { idle: 0.12, damp: 0.4, phase: i * 2.1 });
  }
}

export const PRESETS = {
  cathedral: { name: 'Grand Spiral Cathedral', build: buildCathedral, arenaSize: 34 },
  bridges: { name: 'Twin Helical Bridges', build: buildBridges, arenaSize: 34 },
  tower: { name: 'Kinetic Cascade Tower', build: buildTower, arenaSize: 34 },
};
