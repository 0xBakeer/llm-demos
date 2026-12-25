// scenes.js — the three monument presets. Pure data builders (no DOM), so they
// can also run headless in Node for physics validation.
//
// Scene object:
//   statics     collider specs (box OBB / vertical cylinder)
//   instances   static visual instances { mesh, matrix, role }
//   dominoes    { pos, yaw, role, tag }
//   spheres     { pos, radius, mass, role, vel?, home?, tag }
//   pendulums   { pos, anchor, length, radius, mass, role, tag }
//   levers      { pos, scale, yaw, maxAngle, onStrike, tag }
//   pillars     { pos, scale, role, tag }
//   links       { from, to, delay, impulse }   (tag -> tag impulse handoffs)
//   launcher    { origin, target, speed }
//   initiatorTag, center, ripple, camera, snapDominoes
//
// Layout rule used throughout: dominoes stand on flat support tiles whose
// footprints never reach a neighboring domino (keeps spawn penetration at 0).

import {
  m4compose, qFromYaw, qFromAxisAngle, qMul, v3norm, clamp,
} from './math.js';

export const DOMINO_SCALE = [0.34, 0.68, 0.09];
export const DOMINO_HALF_H = 0.34;

function makeInstance(mesh, pos, quat, scale, role) {
  return { mesh, matrix: m4compose(new Float32Array(16), pos, quat, scale), role };
}

function addBox(scene, pos, scale, role, opts = {}) {
  const quat = opts.quat || qFromYaw([0, 0, 0, 1], opts.yaw || 0);
  scene.instances.push(makeInstance('box', pos, quat, scale, role));
  if (opts.collide !== false) {
    scene.statics.push({
      type: 'box', pos: pos.slice(), quat: quat.slice(),
      half: [scale[0] / 2, scale[1] / 2, scale[2] / 2],
    });
  }
}

function addCyl(scene, pos, radius, height, role, opts = {}) {
  const quat = qFromYaw([0, 0, 0, 1], opts.yaw || 0);
  scene.instances.push(makeInstance('cyl', pos, quat, [radius * 2, height, radius * 2], role));
  if (opts.collide) {
    scene.statics.push({ type: 'cyl', pos: pos.slice(), radius, halfHeight: height / 2 });
  }
}

function addDomino(scene, pos, dir, role, tag) {
  const yaw = Math.atan2(dir[0], dir[2]);
  scene.dominoes.push({ pos: pos.slice(), yaw, role, tag: tag || null });
}

function dominoLine(scene, start, dir, count, spacing, roleFn, tagPrefix) {
  const d = v3norm([0, 0, 0], dir);
  for (let i = 0; i < count; i++) {
    const p = [start[0] + d[0] * spacing * i, start[1], start[2] + d[2] * spacing * i];
    const role = typeof roleFn === 'function' ? roleFn(i) : roleFn;
    addDomino(scene, p, d, role, tagPrefix ? `${tagPrefix}-${i}` : null);
  }
}

function newScene(name) {
  return {
    name,
    center: [0, 0, 0],
    statics: [], instances: [], dominoes: [], spheres: [],
    pendulums: [], levers: [], pillars: [], links: [],
    launcher: null, initiatorTag: null, snapDominoes: false,
    ripple: { minX: -16, minZ: -16, size: 32 },
    camera: { theta: 0.6, phi: 0.95, radius: 24, target: [0, 1.6, 0] },
  };
}

// ---------------------------------------------------------------------------
// 1. Grand Spiral Cathedral
// ---------------------------------------------------------------------------

export function buildGrandSpiral(spacing = 1) {
  const scene = newScene('Grand Spiral Cathedral');
  const S = spacing;
  const base = 0.52 * S;

  scene.camera = { theta: 0.65, phi: 0.95, radius: 26, target: [0, 1.4, -2] };
  scene.ripple = { minX: -14, minZ: -14, size: 28 };
  scene.snapDominoes = true;

  // floor + central obsidian terrace
  scene.statics.push({ type: 'box', pos: [0, -0.5, 0], half: [70, 0.5, 70] });
  addCyl(scene, [0, 0.3, 0], 10, 0.6, 'OBSIDIAN', { collide: true });
  addCyl(scene, [0, 0.625, 0], 10.15, 0.05, 'GOLD');
  addCyl(scene, [0, 0.62, 0], 1.9, 0.04, 'GOLD');
  addCyl(scene, [0, 0.635, 0], 0.5, 0.05, 'AMBER');

  // ---- spiral staircase: constant-arc-length tiles, one domino per tile ----
  // The spiral descends from r=8.5 to r=6.0; the mandala inside r<5.1 stays
  // clear of every tile footprint (tiles reach inward only to r=5.25).
  const sweep = Math.PI * 2.25;
  const r0 = 8.5, r1 = 6.0;
  const top0 = 3.4, top1 = 0.6;
  const arc = 0.55 * S;
  let theta = 0;
  let k = 0;
  let lastTag = 'sp-0';
  while (true) {
    const t = theta / sweep;
    const radius = r0 + (r1 - r0) * t;
    const top = top0 + (top1 - top0) * t;
    const cx = Math.cos(theta) * radius, cz = Math.sin(theta) * radius;
    const yaw = -theta - Math.PI / 2; // local X along tangent
    addBox(scene, [cx, top - 0.06, cz], [0.58, 0.12, 1.5],
      k % 2 === 0 ? 'OBSIDIAN' : 'MARBLE_DARK', { yaw });
    if (k % 6 === 0) {
      const tangent = [-Math.sin(theta), 0, Math.cos(theta)];
      addBox(scene,
        [cx + tangent[0] * 0.24, top + 0.01, cz + tangent[2] * 0.24],
        [0.1, 0.03, 1.5], 'GOLD', { yaw, collide: false });
    }
    const tangent = [-Math.sin(theta), 0, Math.cos(theta)];
    const role = k % 11 === 0 ? 'COBALT' : k % 6 === 0 ? 'GOLD' : 'IVORY';
    lastTag = `sp-${k}`;
    addDomino(scene, [cx, top + DOMINO_HALF_H, cz], tangent, role, lastTag);
    k++;
    if (theta >= sweep - 1e-6) break;
    theta = Math.min(sweep, theta + arc / radius);
  }

  // ---- radial run from the spiral end inward to the mandala ----
  // Spiral ends at angle 0.25*PI (45 deg), r=6.0, flush with the terrace.
  const endAngle = Math.PI / 4;
  const inward = [-Math.cos(endAngle), 0, -Math.sin(endAngle)];
  for (let i = 0; i < 5; i++) {
    const r = 5.0 - i * 0.55 * S;
    addDomino(scene, [Math.cos(endAngle) * r, 0.6 + DOMINO_HALF_H, Math.sin(endAngle) * r],
      inward, i === 4 ? 'GOLD' : 'IVORY', `run-${i}`);
  }

  // ---- mandala: circulating ring + radial spokes on the terrace ----
  const ringR = 2.6, ringN = 30;
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2;
    addDomino(scene, [Math.cos(a) * ringR, 0.6 + DOMINO_HALF_H, Math.sin(a) * ringR],
      [-Math.sin(a), 0, Math.cos(a)], i % 5 === 0 ? 'GOLD' : 'IVORY', `ring0-${i}`);
  }
  const SPOKES = 12;
  for (let s = 0; s < SPOKES; s++) {
    const a = (s / SPOKES) * Math.PI * 2;
    const dir = [Math.cos(a), 0, Math.sin(a)];
    for (let i = 0; i < 4; i++) {
      const r = 3.2 + i * 0.58 * S;
      addDomino(scene, [Math.cos(a) * r, 0.6 + DOMINO_HALF_H, Math.sin(a) * r],
        dir, i === 3 ? 'RUBY' : 'IVORY', `spoke-${s}-${i}`);
    }
  }
  // spiral -> radial run -> ring handoffs
  scene.links.push({
    from: lastTag, to: 'run-0', delay: 0.25,
    impulse: [inward[0] * 1.3, 0, inward[2] * 1.3],
  });
  scene.links.push({
    from: 'run-4', to: 'ring0-4', delay: 0.2,
    impulse: [-Math.sin(Math.PI / 3) * 1.3, 0, Math.cos(Math.PI / 3) * 1.3],
  });
  // redundant early handoffs so the mandala starts even if the last run
  // domino comes to rest leaning on the ring
  scene.links.push({
    from: 'run-1', to: 'ring0-4', delay: 0.5,
    impulse: [-Math.sin(Math.PI / 3) * 1.3, 0, Math.cos(Math.PI / 3) * 1.3],
  });
  scene.links.push({
    from: 'run-3', to: 'ring0-4', delay: 0.35,
    impulse: [-Math.sin(Math.PI / 3) * 1.3, 0, Math.cos(Math.PI / 3) * 1.3],
  });
  // ring circulation -> spokes
  for (let s = 0; s < SPOKES; s++) {
    const kk = Math.round((s / SPOKES) * ringN) % ringN;
    const a = (s / SPOKES) * Math.PI * 2;
    scene.links.push({
      from: `ring0-${kk}`, to: `spoke-${s}-0`, delay: 0.12,
      impulse: [Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2],
    });
  }
  // mid-mandala -> bridge initiator (keeps the show pacing brisk)
  scene.links.push({ from: 'run-2', to: 'bridge-init', delay: 1.5, impulse: [1.5, 0, 0] });

  // ---- twin arched colonnades (outside the terrace, flanking it) ----
  for (const side of [-1, 1]) {
    const x = side * 11.5;
    const zs = [-6, -3, 0, 3, 6];
    for (const z of zs) {
      addBox(scene, [x, 2.1, z], [0.7, 4.2, 0.7], 'MARBLE_LIGHT');
      addBox(scene, [x, 0.15, z], [1.0, 0.3, 1.0], 'MARBLE_DARK');
      addBox(scene, [x, 4.25, z], [0.9, 0.2, 0.9], 'GOLD');
    }
    for (let g = 0; g < zs.length - 1; g++) {
      const midZ = (zs[g] + zs[g + 1]) / 2;
      for (let s = 0; s <= 6; s++) {
        const a = (s / 6) * Math.PI;
        const z = midZ - Math.cos(a) * 1.5;
        const y = 4.35 + Math.sin(a) * 1.5;
        const quat = qFromAxisAngle([0, 0, 0, 1], [1, 0, 0], a - Math.PI / 2);
        addBox(scene, [x, y, z], [0.7, 0.35, 0.55], s === 3 ? 'GOLD' : 'MARBLE_LIGHT',
          { quat, collide: false });
      }
    }
  }

  // ---- seesaw lever bridge over a gap (on the floor, clear of the spiral) ----
  // Deck A meets the lever's left end; the lever sits 0.15 lower so falling
  // dominoes land cleanly on its top. A visible gap opens before deck B.
  addBox(scene, [-7.9, 0.2, -12], [3.2, 0.4, 1.8], 'MARBLE_LIGHT');  // deck A
  addBox(scene, [-1.2, 0.2, -12], [3.0, 0.4, 1.8], 'MARBLE_LIGHT');  // deck B
  addBox(scene, [-7.9, 0.42, -12], [3.2, 0.04, 1.8], 'GOLD', { collide: false });
  addBox(scene, [-1.2, 0.42, -12], [3.0, 0.04, 1.8], 'GOLD', { collide: false });
  scene.levers.push({
    pos: [-4.7, 0.15, -12], scale: [3.2, 0.2, 1.6], yaw: 0, maxAngle: 0.5,
    tag: 'bridge-lever', strikeThreshold: 0.4,
    onStrike: (world, lever, sign) => {
      if (sign <= 0) return; // left end down -> right end snaps up
      const sphere = world.tagMap.get('bridge-sphere');
      if (sphere && !sphere.removing) {
        world.applyImpulse(sphere, [28, 12, 0], sphere.pos);
        world.emit({ type: 'launch', pos: sphere.pos.slice(), bodyId: sphere.id });
      }
    },
  });
  scene.spheres.push({ pos: [-3.5, 0.47, -12], radius: 0.22, mass: 4, role: 'STEEL', tag: 'bridge-sphere' });
  addDomino(scene, [-6.55, 0.4 + DOMINO_HALF_H, -12], [1, 0, 0], 'IVORY', 'bridge-init');
  dominoLine(scene, [-1.4, 0.4 + DOMINO_HALF_H, -12], [1, 0, 0], 3, base, 'IVORY', 'deckB');
  dominoLine(scene, [0.5, DOMINO_HALF_H, -12], [1, 0, 0], 10, base, (i) => (i % 4 === 0 ? 'GOLD' : 'IVORY'), 'terr');
  scene.links.push({ from: 'deckB-2', to: 'terr-0', delay: 0.2, impulse: [1.3, 0, 0] });

  // ---- ambient pendulums over the outer floor ----
  scene.pendulums.push({
    pos: [9.54, 2.27, 8], anchor: [8, 6.5, 8], length: 4.5, radius: 0.34, mass: 3, role: 'GOLD', tag: 'pend-0',
  });
  scene.pendulums.push({
    pos: [-9.54, 2.27, -8], anchor: [-8, 6.5, -8], length: 4.5, radius: 0.34, mass: 3, role: 'GOLD', tag: 'pend-1',
  });
  addCyl(scene, [8, 7.4, 8], 0.06, 1.8, 'GOLD');
  addCyl(scene, [-8, 7.4, -8], 0.06, 1.8, 'GOLD');

  scene.launcher = { origin: [10, 9, -15], target: [8.5, 3.9, 0], speed: 24 };
  scene.initiatorTag = 'sp-0';
  return scene;
}

// ---------------------------------------------------------------------------
// 2. Twin Helical Bridges
// ---------------------------------------------------------------------------

function bezier(P0, P1, P2, t) {
  const u = 1 - t;
  return [
    u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0],
    u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1],
    u * u * P0[2] + 2 * u * t * P1[2] + t * t * P2[2],
  ];
}
function bezierDeriv(P0, P1, P2, t) {
  return [
    2 * (1 - t) * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]),
    2 * (1 - t) * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]),
    2 * (1 - t) * (P1[2] - P0[2]) + 2 * t * (P2[2] - P1[2]),
  ];
}

function buildViaduct(scene, P0, P1, P2, tag, S, roleFn) {
  // pitched deck segments (structure)
  const N = 24;
  for (let k = 0; k < N; k++) {
    const t = (k + 0.5) / N;
    const p = bezier(P0, P1, P2, t);
    const d = bezierDeriv(P0, P1, P2, t);
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    const T = [d[0] / len, d[1] / len, d[2] / len];
    const yaw = Math.atan2(T[0], T[2]);
    const beta = Math.asin(clamp(T[1], -1, 1));
    const quat = qMul([0, 0, 0, 1], qFromYaw([0, 0, 0, 1], yaw), qFromAxisAngle([0, 0, 0, 1], [1, 0, 0], -beta));
    const segLen = (len / N) * 1.3;
    addBox(scene, p, [1.3, 0.22, segLen], k % 2 ? 'MARBLE_LIGHT' : 'MARBLE_DARK', { quat });
  }
  // flat plinth "ties" + one domino each: dominoes always stand on a flat,
  // non-overlapping support regardless of deck pitch.
  const M = 48;
  for (let k = 0; k < M; k++) {
    const t = (k + 0.5) / M;
    const p = bezier(P0, P1, P2, t);
    const d = bezierDeriv(P0, P1, P2, t);
    const hlen = Math.hypot(d[0], d[2]) || 1;
    const hdir = [d[0] / hlen, 0, d[2] / hlen];
    const yaw = Math.atan2(hdir[0], hdir[2]);
    // plinth spans [p.y+0.11, p.y+0.27]: bottom meets the deck, top stays above
    // any pitch-induced deck surface bump.
    addBox(scene, [p[0], p[1] + 0.19, p[2]], [0.55, 0.16, 0.55],
      k % 6 === 0 ? 'GOLD' : 'MARBLE_DARK', { yaw });
    addDomino(scene, [p[0], p[1] + 0.27 + DOMINO_HALF_H, p[2]], hdir,
      roleFn(k), `${tag}-${k}`);
  }
  // support columns (kept away from the central courtyard)
  for (const t of [0.02, 0.25, 0.75, 0.98]) {
    const p = bezier(P0, P1, P2, t);
    const h = Math.max(0.4, p[1] - 0.11);
    addCyl(scene, [p[0], h / 2, p[2]], 0.32, h, 'OBSIDIAN', { collide: true });
  }
}

function buildChute(scene, end, outDir, tag, S) {
  const d = v3norm([0, 0, 0], outDir);
  const stepSize = 1.2, stepGap = 1.3 * S;
  for (let s = 0; s < 6; s++) {
    const dist = 0.9 + s * stepGap;
    const top = 3.2 - (s + 1) * 0.5;
    const cx = end[0] + d[0] * dist, cz = end[2] + d[2] * dist;
    addBox(scene, [cx, top - 0.15, cz], [stepSize, 0.3, stepSize],
      s % 2 ? 'MARBLE_DARK' : 'OBSIDIAN', { yaw: Math.atan2(d[0], d[2]) });
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 0.4 * S;
      addDomino(scene,
        [cx + d[0] * off, top + DOMINO_HALF_H, cz + d[2] * off],
        d, i === 1 ? 'COBALT' : 'IVORY', `${tag}-${s}-${i}`);
    }
  }
  // sloped spine under the floating steps (visual)
  const runLen = 0.9 + 5 * stepGap + 0.6;
  const drop = 3.0;
  const mid = [end[0] + d[0] * (runLen / 2), 3.2 - drop / 2 - 0.35, end[2] + d[2] * (runLen / 2)];
  const yaw = Math.atan2(d[0], d[2]);
  const pitch = Math.atan2(drop, runLen);
  const quat = qMul([0, 0, 0, 1], qFromYaw([0, 0, 0, 1], yaw), qFromAxisAngle([0, 0, 0, 1], [1, 0, 0], pitch));
  addBox(scene, mid, [1.0, 0.18, Math.hypot(runLen, drop)], 'OBSIDIAN', { quat, collide: false });
}

export function buildTwinBridges(spacing = 1) {
  const scene = newScene('Twin Helical Bridges');
  const S = spacing;
  scene.camera = { theta: -0.55, phi: 0.9, radius: 27, target: [0, 2.2, 0] };
  scene.ripple = { minX: -19, minZ: -19, size: 38 };

  scene.statics.push({ type: 'box', pos: [0, -0.5, 0], half: [70, 0.5, 70] });
  // central courtyard inlay
  addCyl(scene, [0, 0.01, 0], 2.95, 0.02, 'GOLD');
  addCyl(scene, [0, 0.02, 0], 0.6, 0.03, 'AMBER');

  // ---- star ring (circulating) + radial spokes on the courtyard floor ----
  const starR = 2.6, starN = 28;
  for (let i = 0; i < starN; i++) {
    const a = (i / starN) * Math.PI * 2;
    addDomino(scene, [Math.cos(a) * starR, DOMINO_HALF_H, Math.sin(a) * starR],
      [-Math.sin(a), 0, Math.cos(a)], i % 7 === 0 ? 'EMERALD' : 'IVORY', `star-${i}`);
  }
  const SPOKES = 8;
  for (let s = 0; s < SPOKES; s++) {
    const a = (s / SPOKES) * Math.PI * 2 + Math.PI / 8;
    const dir = [Math.cos(a), 0, Math.sin(a)];
    for (let i = 0; i < 5; i++) {
      const r = 3.4 + i * 0.55 * S;
      addDomino(scene, [Math.cos(a) * r, DOMINO_HALF_H, Math.sin(a) * r],
        dir, i === 4 ? 'RUBY' : 'IVORY', `spoke-${s}-${i}`);
    }
  }
  for (let s = 0; s < SPOKES; s++) {
    const k = Math.round((s / SPOKES) * starN) % starN;
    const a = (s / SPOKES) * Math.PI * 2 + Math.PI / 8;
    scene.links.push({
      from: `star-${k}`, to: `spoke-${s}-0`, delay: 0.1,
      impulse: [Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2],
    });
  }

  // ---- twin viaducts crossing over the courtyard ----
  // Bezier midpoint = (P0 + 2*P1 + P2)/4, so control points are raised to
  // place the decks at 4.8 (A) and 3.4 (B) over the courtyard center.
  const A0 = [-11, 3.2, -6], A1 = [0, 6.4, 0], A2 = [11, 3.2, 6];
  const B0 = [-11, 3.2, 6], B1 = [0, 3.6, 0], B2 = [11, 3.2, -6];
  buildViaduct(scene, A0, A1, A2, 'A', S, (k) => (k % 9 === 0 ? 'GOLD' : 'IVORY'));
  buildViaduct(scene, B0, B1, B2, 'B', S, (k) => (k % 9 === 4 ? 'COBALT' : 'IVORY'));

  // center handoffs -> star ring from both streams, at several points around
  // the ring so circulation always covers every domino
  for (const k of [6, 12, 18, 24, 30, 36, 42]) {
    const starIdx = Math.round((k / 48) * starN) % starN;
    const a = (starIdx / starN) * Math.PI * 2;
    scene.links.push({
      from: `A-${k}`, to: `star-${starIdx}`, delay: 0.25,
      impulse: [-Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6],
    });
    const bStar = (starIdx + 14) % starN;
    const ba = (bStar / starN) * Math.PI * 2;
    scene.links.push({
      from: `B-${k}`, to: `star-${bStar}`, delay: 0.25,
      impulse: [-Math.sin(ba) * 1.6, 0, Math.cos(ba) * 1.6],
    });
  }
  // cross-stream race: A center releases B start
  scene.links.push({ from: 'A-24', to: 'B-0', delay: 0.6, impulse: [1.3, 0, -0.7] });
  // bridge ends -> chutes
  scene.links.push({ from: 'A-47', to: 'chuteA-0-0', delay: 0.25, impulse: [1.05, 0, 0.57] });
  scene.links.push({ from: 'B-47', to: 'chuteB-0-0', delay: 0.25, impulse: [1.05, 0, -0.57] });

  buildChute(scene, A2, [11, 0, 6], 'chuteA', S);
  buildChute(scene, B2, [11, 0, -6], 'chuteB', S);

  // chute-end sweep links catch any star dominoes the circulating fronts missed
  for (const starIdx of [3, 10, 17, 24]) {
    const a = (starIdx / starN) * Math.PI * 2;
    scene.links.push({
      from: starIdx % 2 === 0 ? 'chuteA-5-1' : 'chuteB-5-1',
      to: `star-${starIdx}`, delay: 0.2,
      impulse: [-Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6],
    });
  }

  scene.launcher = { origin: [-18, 8.5, -12], target: [-10.77, 3.8, -5.87], speed: 24 };
  scene.initiatorTag = 'A-0';
  return scene;
}

// ---------------------------------------------------------------------------
// 3. Kinetic Cascade Tower
// ---------------------------------------------------------------------------

export function buildTower(spacing = 1) {
  const scene = newScene('Kinetic Cascade Tower');
  const S = spacing;
  scene.camera = { theta: 0.9, phi: 0.85, radius: 24, target: [0, 2.6, 0] };
  scene.ripple = { minX: -14, minZ: -14, size: 28 };
  scene.snapDominoes = true;

  scene.statics.push({ type: 'box', pos: [0, -0.5, 0], half: [70, 0.5, 70] });

  const TIERS = 5;
  const tierCounts = [];
  const tierFirstZ = [];
  for (let k = 0; k < TIERS; k++) {
    const size = 12 - 2 * k;
    const top = k + 1;
    addBox(scene, [0, k + 0.5, 0], [size, 1.0, size], k % 2 ? 'MARBLE_DARK' : 'OBSIDIAN');
    // gold trim on the top edges
    addBox(scene, [0, top + 0.03, size / 2], [size + 0.12, 0.06, 0.12], 'GOLD', { collide: false });
    addBox(scene, [0, top + 0.03, -size / 2], [size + 0.12, 0.06, 0.12], 'GOLD', { collide: false });
    addBox(scene, [size / 2, top + 0.03, 0], [0.12, 0.06, size + 0.12], 'GOLD', { collide: false });
    addBox(scene, [-size / 2, top + 0.03, 0], [0.12, 0.06, size + 0.12], 'GOLD', { collide: false });

    // domino line along the +X edge, cascading toward +Z and off the corner
    const edgeX = size / 2 - 0.35;
    const spacingZ = 0.55 * S;
    const zCount = Math.max(3, Math.floor((size - 0.9) / spacingZ));
    const lastZ = size / 2 - 0.3;
    tierCounts.push(zCount);
    tierFirstZ.push(lastZ - (zCount - 1) * spacingZ);
    for (let i = 0; i < zCount; i++) {
      const z = lastZ - (zCount - 1 - i) * spacingZ;
      const role = i % 7 === 0 ? 'GOLD' : i % 5 === 0 ? 'COBALT' : 'IVORY';
      addDomino(scene, [edgeX, top + DOMINO_HALF_H, z], [0, 0, 1], role, `tier${k}-${i}`);
    }
  }

  // tier-to-tier handoff links (descending wave, off each corner)
  for (let k = TIERS - 1; k >= 1; k--) {
    scene.links.push({
      from: `tier${k}-${tierCounts[k] - 1}`, to: `tier${k - 1}-0`,
      delay: 0.25, impulse: [0, 0, 1.3],
    });
  }

  // catapult ramps between tiers on the -X side. The ramp box is sunk so its
  // TOP surface passes exactly through both tier-top edge points — flush
  // transitions, no lip for rolling spheres to bounce off.
  for (let k = 1; k < TIERS - 1; k++) {
    const upperSize = 12 - 2 * (k + 1);
    const edgeX = -upperSize / 2;
    const cx = edgeX - 0.447, cy = k + 1.447;
    const quat = qFromAxisAngle([0, 0, 0, 1], [0, 0, 1], Math.PI / 4);
    addBox(scene, [cx, cy, 0], [Math.SQRT2, 0.15, 1.2], 'GOLD', { quat });
  }

  // glass pillars on the tier-0 rim (dynamic, breakable bodies), clear of the
  // +X domino lines
  const pillarPos = [[-5.5, 2.5, 0], [0, 2.5, 5.5], [0, 2.5, -5.5], [5.5, 2.5, -5.5]];
  for (let i = 0; i < pillarPos.length; i++) {
    scene.pillars.push({ pos: pillarPos[i], scale: [0.6, 3.0, 0.6], role: 'GLASS', tag: `pillar-${i}` });
  }

  // ball-run: steel sphere on the top tier, held by a domino that topples
  // downhill (-X) onto it, sending it rolling down the ramps and tiers.
  scene.spheres.push({ pos: [-1.6, 5.22, 0], radius: 0.22, mass: 4, role: 'STEEL', tag: 'run-sphere' });
  // hold domino topples AWAY from the sphere's path (+X); the link below
  // sends the sphere rolling downhill (-X) once it falls.
  addDomino(scene, [-1.2, 5.0 + DOMINO_HALF_H, 0], [1, 0, 0], 'IVORY', 'run-hold');
  scene.links.push({ from: `tier4-${Math.min(2, tierCounts[4] - 1)}`, to: 'run-hold', delay: 0.4, impulse: [1.3, 0, 0] });
  // when the hold domino falls, send the sphere rolling downhill (-X)
  scene.links.push({ from: 'run-hold', to: 'run-sphere', delay: 0.15, impulse: [-6, 0, 0] });

  scene.launcher = {
    origin: [-6, 9, -10],
    target: [(12 - 2 * 4) / 2 - 0.35, 5.4, tierFirstZ[4]],
    speed: 22,
  };
  scene.initiatorTag = 'tier4-0';
  return scene;
}

export const SCENE_BUILDERS = [buildGrandSpiral, buildTwinBridges, buildTower];
export const SCENE_NAMES = ['Grand Spiral Cathedral', 'Twin Helical Bridges', 'Kinetic Cascade Tower'];

export function buildScene(index, spacing = 1) {
  const builder = SCENE_BUILDERS[clamp(index, 0, SCENE_BUILDERS.length - 1)];
  return builder(spacing);
}
