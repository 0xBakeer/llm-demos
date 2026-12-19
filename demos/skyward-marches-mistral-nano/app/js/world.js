// Procedural voxel kingdom. Every visible form is generated here from blocks.
import { clamp, smooth, v3 } from './math.js';

export const PALETTE = {
  ivory: [1.0, 0.88, 0.68],
  ivoryLight: [1.0, 0.95, 0.78],
  stone: [0.62, 0.61, 0.54],
  stoneDark: [0.35, 0.36, 0.34],
  blue: [0.055, 0.14, 0.34],
  blueLight: [0.10, 0.28, 0.52],
  blueDark: [0.035, 0.075, 0.22],
  gold: [0.95, 0.62, 0.20],
  window: [1.0, 0.55, 0.16],
  wood: [0.32, 0.18, 0.10],
  woodLight: [0.52, 0.31, 0.15],
  grass: [0.30, 0.52, 0.22],
  grassLight: [0.48, 0.68, 0.28],
  soil: [0.38, 0.25, 0.16],
  rock: [0.32, 0.30, 0.29],
  rockLight: [0.46, 0.42, 0.36],
  root: [0.25, 0.15, 0.09],
  leaf: [0.16, 0.38, 0.20],
  leafLight: [0.30, 0.55, 0.25],
  snow: [0.88, 0.91, 0.86],
  water: [0.20, 0.55, 0.68],
  crystal: [0.25, 0.85, 0.78],
  violet: [0.55, 0.32, 0.75],
  red: [0.65, 0.20, 0.16],
  deepRed: [0.42, 0.10, 0.10],
  scarlet: [0.82, 0.16, 0.10],
  goldLeaf: [0.95, 0.62, 0.12],
  brass: [0.72, 0.45, 0.16],
  copper: [0.72, 0.32, 0.18],
  fir: [0.10, 0.28, 0.18],
  emerald: [0.05, 0.42, 0.28],
  emeraldLight: [0.12, 0.65, 0.38],
  emeraldDark: [0.025, 0.20, 0.16],
  membrane: [0.85, 0.32, 0.16],
  cream: [0.92, 0.84, 0.65],
  dark: [0.10, 0.12, 0.14],
};

const shade = (c, f) => [clamp(c[0] * f, 0, 1), clamp(c[1] * f, 0, 1), clamp(c[2] * f, 0, 1)];
const hash = (x, y, z, seed = 0) => {
  let n = Math.imul((x | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((y | 0) + seed, 0xc2b2ae35) ^ Math.imul((z | 0) ^ 0x27d4eb2f, 0x165667b1);
  n ^= n >>> 15;
  n = Math.imul(n, 0x2c1b3c6d);
  n ^= n >>> 12;
  return (n >>> 0) / 4294967296;
};
const keyOf = (x, y, z) => `${x},${y},${z}`;

export class MeshBuilder {
  constructor() {
    this.vertices = [];
    this.indices = [];
  }

  face(corners, normal, color, ao = 0.88, material = 2) {
    const start = this.vertices.length / 11;
    for (const p of corners) this.vertices.push(p[0], p[1], p[2], normal[0], normal[1], normal[2], color[0], color[1], color[2], ao, material);
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  box(x, y, z, sx, sy, sz, color, material = 2, ao = 0.88) {
    const x0 = x - sx / 2, x1 = x + sx / 2;
    const y0 = y - sy / 2, y1 = y + sy / 2;
    const z0 = z - sz / 2, z1 = z + sz / 2;
    const faces = [
      { n: [1, 0, 0], c: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
      { n: [-1, 0, 0], c: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]] },
      { n: [0, 1, 0], c: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] },
      { n: [0, -1, 0], c: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
      { n: [0, 0, 1], c: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
      { n: [0, 0, -1], c: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
    ];
    faces.forEach((f, i) => {
      const variation = 0.94 + hash(Math.round(x * 3), Math.round(y * 3), Math.round(z * 3) + i, 17) * 0.12;
      this.face(f.c, f.n, shade(color, variation), ao, material);
    });
  }

  build() {
    return {
      vertices: new Float32Array(this.vertices),
      indices: new Uint32Array(this.indices),
    };
  }
}

function topAt(island, x, z) {
  const n = hash(Math.round(x * 0.35), Math.round(z * 0.35), island.seed, 4) - 0.5;
  return island.top + n * island.rough;
}

function bottomAt(island, x, z) {
  const n = hash(Math.round(x * 0.22), Math.round(z * 0.22), island.seed, 8) - 0.5;
  return island.top - island.depth + n * island.depth * 0.18;
}

function terrainColor(island, x, y, z, top) {
  const depth = top - y;
  const h = hash(Math.round(x), Math.round(y), Math.round(z), island.seed);
  if (depth < 1.6) {
    if (island.kind === 'alpine-citadel') return h > 0.42 ? PALETTE.snow : PALETTE.rockLight;
    if (island.kind === 'green-port') return h > 0.58 ? PALETTE.grassLight : PALETTE.grass;
    return h > 0.72 ? PALETTE.grassLight : PALETTE.grass;
  }
  if (depth < 4.2) return shade(PALETTE.soil, 0.82 + h * 0.30);
  if ((Math.round(y) + island.seed) % 13 === 0 && h > 0.42) return h > 0.72 ? PALETTE.crystal : [0.55, 0.34, 0.20];
  if (h > 0.78) return PALETTE.rockLight;
  return shade(PALETTE.rock, 0.78 + h * 0.38);
}

function addTerrain(builder, island, step = 1) {
  const occupied = new Map();
  const minX = Math.floor((island.x - island.r) / step) * step;
  const maxX = Math.ceil((island.x + island.r) / step) * step;
  const minZ = Math.floor((island.z - island.r) / step) * step;
  const maxZ = Math.ceil((island.z + island.r) / step) * step;
  const minY = Math.floor((island.top - island.depth * 1.2) / step) * step;
  const maxY = Math.ceil((island.top + island.rough) / step) * step;
  const gx = (x) => Math.round((x - island.x) / step);
  const gy = (y) => Math.round((y - island.top) / step);
  const gz = (z) => Math.round((z - island.z) / step);
  for (let x = minX; x <= maxX; x += step) {
    for (let z = minZ; z <= maxZ; z += step) {
      const dx = x - island.x, dz = z - island.z;
      const top = topAt(island, x, z);
      const bottom = bottomAt(island, x, z);
      for (let y = Math.floor(bottom / step) * step; y <= top; y += step) {
        const t = clamp((y - bottom) / Math.max(1, top - bottom), 0, 1);
        const angle = Math.atan2(dz, dx);
        const profile = 0.18 + 0.82 * Math.pow(t, 0.32);
        const overhang = 1 + 0.065 * Math.sin(y * 0.31 + angle * 3 + island.seed) + 0.035 * Math.sin(angle * 7 - y * 0.17);
        const radius = island.r * profile * overhang;
        if (dx * dx + dz * dz > radius * radius) continue;
        // Small irregular voids become caves and overhangs in the cliff face.
        const cave = y < top - 4 && y > bottom + 4 && hash(gx(x), gy(y), gz(z), island.seed + 31) > 0.982;
        if (cave) continue;
        occupied.set(keyOf(gx(x), gy(y), gz(z)), { x, y, z, top });
      }
    }
  }
  const directions = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ];
  const faceCorners = (x, y, z, d, h) => {
    const x0 = x - h, x1 = x + h, y0 = y - h, y1 = y + h, z0 = z - h, z1 = z + h;
    if (d[0] === 1) return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
    if (d[0] === -1) return [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]];
    if (d[1] === 1) return [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]];
    if (d[1] === -1) return [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    if (d[2] === 1) return [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    return [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]];
  };
  for (const v of occupied.values()) {
    const x = gx(v.x), y = gy(v.y), z = gz(v.z);
    const color = terrainColor(island, v.x, v.y, v.z, v.top);
    for (const d of directions) {
      if (occupied.has(keyOf(x + d[0], y + d[1], z + d[2]))) continue;
      let ao = 0.94;
      // A compact three-sample ambient-occlusion bake around each exposed face.
      const tangent = d[0] !== 0 ? [[0, 1, 0], [0, 0, 1]] : d[1] !== 0 ? [[1, 0, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
      const nx = x + d[0], ny = y + d[1], nz = z + d[2];
      const a = occupied.has(keyOf(nx + tangent[0][0], ny + tangent[0][1], nz + tangent[0][2]));
      const b = occupied.has(keyOf(nx + tangent[1][0], ny + tangent[1][1], nz + tangent[1][2]));
      const c = occupied.has(keyOf(nx + tangent[0][0] + tangent[1][0], ny + tangent[0][1] + tangent[1][1], nz + tangent[0][2] + tangent[1][2]));
      ao = clamp(1 - (a ? 0.16 : 0) - (b ? 0.16 : 0) - (c ? 0.12 : 0), 0.48, 1);
      const material = v.top - v.y < 1.6 ? 3 : (v.y % 13 === 0 ? 6 : 2);
      builder.face(faceCorners(v.x, v.y, v.z, d, step / 2), d, color, ao, material);
    }
  }
  // Hanging roots and a few bright mineral veins make the underside feel torn.
  const rootCount = island.r > 35 ? 42 : 12;
  for (let i = 0; i < rootCount; i++) {
    const a = hash(i, island.seed, 2, 9) * Math.PI * 2;
    const rr = island.r * (0.55 + hash(i, 4, island.seed, 3) * 0.38);
    const x = island.x + Math.cos(a) * rr;
    const z = island.z + Math.sin(a) * rr;
    const y = island.top - island.depth * (0.35 + hash(i, 8, 2, 5) * 0.45);
    const len = 3 + hash(i, 3, 7, island.seed) * 10;
    builder.box(x, y - len / 2, z, step * 0.45, len, step * 0.45, PALETTE.root, 4, 0.72);
  }
}

function addWindow(builder, x, y, z, side = 'front', scale = 1) {
  if (side === 'front' || side === 'back') {
    const zz = z + (side === 'front' ? 0.18 : -0.18);
    builder.box(x, y, zz, 1.35 * scale, 2.0 * scale, 0.32, PALETTE.stoneDark, 2, 0.72);
    builder.box(x, y, zz + (side === 'front' ? 0.18 : -0.18), 0.78 * scale, 1.35 * scale, 0.16, PALETTE.window, 4, 1);
  } else {
    const xx = x + (side === 'right' ? 0.18 : -0.18);
    builder.box(xx, y, z, 0.32, 2.0 * scale, 1.35 * scale, PALETTE.stoneDark, 2, 0.72);
    builder.box(xx + (side === 'right' ? 0.18 : -0.18), y, z, 0.16, 1.35 * scale, 0.78 * scale, PALETTE.window, 4, 1);
  }
}

function addBattlements(builder, x, y, z, w, d, color = PALETTE.ivory) {
  const nx = Math.max(2, Math.floor(w / 2.4));
  const nz = Math.max(2, Math.floor(d / 2.4));
  for (let i = 0; i <= nx; i++) {
    const xx = x - w / 2 + (w * i) / nx;
    builder.box(xx, y, z - d / 2, 0.9, 1.5, 0.9, color, 2, 0.9);
    builder.box(xx, y, z + d / 2, 0.9, 1.5, 0.9, color, 2, 0.9);
  }
  for (let i = 1; i < nz; i++) {
    const zz = z - d / 2 + (d * i) / nz;
    builder.box(x - w / 2, y, zz, 0.9, 1.5, 0.9, color, 2, 0.9);
    builder.box(x + w / 2, y, zz, 0.9, 1.5, 0.9, color, 2, 0.9);
  }
}

function addRoof(builder, x, y, z, w, d, levels = 7, color = PALETTE.blue) {
  for (let k = 0; k < levels; k++) {
    const f = 1 - k / (levels + 0.5);
    builder.box(x, y + k * 1.45, z, Math.max(0.8, w * f), 1.65, Math.max(0.8, d * f), k % 2 ? color : PALETTE.blueLight, 1, 0.92);
  }
  builder.box(x, y + levels * 1.45 + 0.8, z, 0.45, 2.2, 0.45, PALETTE.gold, 2, 1);
}

function addTower(world, builder, x, z, baseY, height, radius, options = {}) {
  const color = options.color || PALETTE.ivory;
  builder.box(x, baseY + height / 2, z, radius * 2, height, radius * 2, color, 2, 0.9);
  // Corner buttresses and a slightly wider crown give a chunky silhouette.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    builder.box(x + sx * radius * 0.88, baseY + height * 0.48, z + sz * radius * 0.88, 1.1, height * 0.92, 1.1, shade(color, 0.88), 2, 0.82);
  }
  builder.box(x, baseY + height - 0.5, z, radius * 2.35, 1.2, radius * 2.35, PALETTE.ivoryLight, 2, 0.95);
  addBattlements(builder, x, baseY + height + 0.8, z, radius * 2.25, radius * 2.25, color);
  for (let y = baseY + 4; y < baseY + height - 2; y += 5.2) {
    addWindow(builder, x, y, z + radius, 'front', options.windowScale || 1);
    addWindow(builder, x + radius, y, z, 'right', options.windowScale || 1);
    if (options.detail !== false) addWindow(builder, x, y, z - radius, 'back', options.windowScale || 1);
  }
  const roofLevels = options.roofLevels || Math.max(5, Math.round(height / 5));
  addRoof(builder, x, baseY + height + 1.8, z, radius * 2.15, radius * 2.15, roofLevels, options.roof || PALETTE.blue);
  if (options.flag !== false) {
    world.flags.push({ x, y: baseY + height + roofLevels * 1.45 + 2.2, z, color: options.flagColor || PALETTE.gold, scale: options.flagScale || 1, phase: x * 0.17 + z * 0.11 });
  }
}

function addHouse(world, builder, x, z, baseY, w = 6, d = 7, h = 5, color = PALETTE.cream, roof = PALETTE.blue) {
  builder.box(x, baseY + h / 2, z, w, h, d, color, 2, 0.88);
  builder.box(x, baseY + 0.3, z + d / 2 + 0.05, 1.5, 2.8, 0.25, PALETTE.wood, 4, 0.8);
  addWindow(builder, x - w * 0.28, baseY + h * 0.62, z + d / 2, 'front', 0.65);
  addWindow(builder, x + w * 0.28, baseY + h * 0.62, z + d / 2, 'front', 0.65);
  const levels = Math.max(3, Math.round(w / 2));
  for (let k = 0; k < levels; k++) {
    const f = 1 - k / (levels + 0.3);
    builder.box(x, baseY + h + k * 1.1, z, Math.max(1, w * f), 1.25, d + 1.2, k % 2 ? roof : PALETTE.blueLight, 1, 0.9);
  }
  builder.box(x + w * 0.28, baseY + h + 2.5, z - d * 0.2, 1.1, 4, 1.1, PALETTE.stoneDark, 2, 0.8);
}

function addTree(builder, x, y, z, scale = 1, autumn = false) {
  builder.box(x, y + 2 * scale, z, 0.8 * scale, 4 * scale, 0.8 * scale, PALETTE.wood, 4, 0.8);
  const scarlet = autumn === 'scarlet';
  const leaf = scarlet ? PALETTE.scarlet : autumn ? PALETTE.goldLeaf : PALETTE.leaf;
  const accent = scarlet ? PALETTE.red : autumn ? PALETTE.goldLeaf : PALETTE.leafLight;
  builder.box(x, y + 5 * scale, z, 3.8 * scale, 3.2 * scale, 3.8 * scale, leaf, 3, 0.9);
  builder.box(x - 1.2 * scale, y + 6.2 * scale, z + 0.4 * scale, 2.2 * scale, 2.2 * scale, 2.2 * scale, accent, 3, 0.95);
  builder.box(x + 1.1 * scale, y + 5.8 * scale, z - 0.8 * scale, 2.0 * scale, 2.0 * scale, 2.0 * scale, leaf, 3, 0.85);
}

function addStairs(builder, x, z, baseY, width, steps, rise = 1.1, run = 1.5) {
  for (let i = 0; i < steps; i++) {
    builder.box(x, baseY + i * rise, z + i * run, width, rise + 0.25, run + 0.15, i % 2 ? PALETTE.stone : PALETTE.ivory, 2, 0.9);
  }
}

function addViaduct(world, builder) {
  const start = -48, end = -154, z = 2, deckY = 18;
  const arches = 5, span = (end - start) / arches;
  // Deck and its pale parapets sweep across open sky.
  builder.box((start + end) / 2, deckY, z, Math.abs(end - start) + 8, 2.2, 7, PALETTE.ivory, 2, 0.92);
  builder.box((start + end) / 2, deckY + 2.1, z - 3.1, Math.abs(end - start) + 8, 1.2, 0.8, PALETTE.ivoryLight, 2, 0.9);
  builder.box((start + end) / 2, deckY + 2.1, z + 3.1, Math.abs(end - start) + 8, 1.2, 0.8, PALETTE.ivoryLight, 2, 0.9);
  for (let i = 0; i <= arches; i++) {
    const x = start + i * span;
    builder.box(x, deckY - 10, z, 4.5, 20, 8, PALETTE.stone, 2, 0.82);
    builder.box(x, deckY - 19, z, 7, 3, 10, PALETTE.stoneDark, 2, 0.75);
  }
  for (let i = 0; i < arches; i++) {
    const cx = start + (i + 0.5) * span;
    const radius = Math.abs(span) * 0.43;
    for (let j = 0; j <= 18; j++) {
      const a = Math.PI * j / 18;
      const x = cx + Math.cos(a) * radius;
      const y = deckY - 3 - Math.sin(a) * radius;
      builder.box(x, y, z, 1.5, 1.5, 7.5, j % 3 ? PALETTE.ivory : PALETTE.stone, 2, 0.86);
    }
  }
  for (let x = start + 5; x < end; x += 12) {
    world.flags.push({ x, y: deckY + 4, z: z + 3.2, color: x % 24 ? PALETTE.gold : PALETTE.red, scale: 0.65, phase: x });
  }
}

function addCastle(world, builder) {
  // Broad terraces climb toward the rear of the near island.
  builder.box(0, 8, -2, 50, 4, 42, PALETTE.stone, 2, 0.9);
  builder.box(0, 12, -7, 40, 4, 32, PALETTE.ivory, 2, 0.92);
  builder.box(0, 16, -13, 30, 4, 24, PALETTE.ivoryLight, 2, 0.94);
  builder.box(0, 20, -19, 20, 4, 17, PALETTE.ivory, 2, 0.94);
  addBattlements(builder, 0, 11, -2, 49, 41);
  addBattlements(builder, 0, 15, -7, 39, 31);
  addBattlements(builder, 0, 19, -13, 29, 23);
  // Gatehouse, courtyard and the long processional stair.
  builder.box(0, 13, 17, 13, 10, 7, PALETTE.ivory, 2, 0.92);
  builder.box(0, 10.2, 21, 5, 5, 1, PALETTE.wood, 4, 0.8);
  addBattlements(builder, 0, 18.5, 17, 13, 7);
  addRoof(builder, -5, 19, 17, 5, 6, 5, PALETTE.blue);
  addRoof(builder, 5, 19, 17, 5, 6, 5, PALETTE.blue);
  addStairs(builder, 0, 25, 8, 7, 10, 0.85, 1.25);
  builder.box(0, 12.2, 3, 15, 0.5, 12, PALETTE.stone, 2, 0.95);
  // The keep and its varied skyline.
  addTower(world, builder, 0, -18, 22, 31, 7.5, { roofLevels: 9, flagScale: 1.35, windowScale: 1.15 });
  addTower(world, builder, -13, -7, 14,  30, 5.5, { roofLevels: 8, flagColor: PALETTE.red });
  addTower(world, builder, 13, -7, 14, 39, 5.5, { roofLevels: 9, flagColor: PALETTE.gold });
  addTower(world, builder, -10, -23, 22, 25, 4.5, { roofLevels: 7, flag: false });
  addTower(world, builder, 11, -24, 22, 29, 4.5, { roofLevels: 8, flagColor: PALETTE.red, flag: false });
  // Side walls, turrets and warm courtyard windows.
  for (const x of [-18, 18]) {
    builder.box(x, 15, -5, 3, 14, 25, PALETTE.ivory, 2, 0.88);
    addBattlements(builder, x, 22.5, -5, 3, 25);
    addWindow(builder, x, 16, 7, x < 0 ? 'left' : 'right', 0.8);
  }
  for (let i = 0; i < 5; i++) {
    addWindow(builder, -6 + i * 3, 27 + (i % 2) * 5, -10.5, 'front', 0.8);
  }
  // Courtyard trees, market awnings and tiny colorful stalls.
  addTree(builder, -10, 12, 5, 0.65, true);
  addTree(builder, 10, 12, 4, 0.65, false);
  for (let i = 0; i < 4; i++) {
    const x = -9 + i * 6;
    builder.box(x, 13.2, 8, 3.8, 0.5, 3, i % 2 ? PALETTE.red : PALETTE.gold, 7, 0.9);
    builder.box(x, 12.2, 8, 3.2, 1.8, 2.4, PALETTE.woodLight, 4, 0.85);
  }
  // A bustling town nestled below the castle.
  const houses = [
    [-31, 25, 7, 7, 6, PALETTE.cream], [-20, 31, 6, 8, 5, [0.72, 0.55, 0.38]],
    [-7, 34, 7, 7, 6, PALETTE.ivory], [7, 34, 6, 8, 5, [0.65, 0.48, 0.36]],
    [22, 29, 7, 7, 6, PALETTE.cream], [32, 22, 6, 8, 5, [0.76, 0.62, 0.42]],
    [-34, 12, 6, 7, 5, [0.62, 0.48, 0.36]], [34, 9, 6, 7, 5, PALETTE.cream],
  ];
  houses.forEach((h, i) => addHouse(world, builder, h[0], h[1], 8, h[2], h[3], h[4], h[5], i % 3 === 0 ? PALETTE.red : PALETTE.blue));
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    addTree(builder, Math.cos(a) * (28 + (i % 3) * 5), 8, Math.sin(a) * 25 + 5, 0.55 + (i % 2) * 0.15, i % 5 === 0);
  }
  // Scarlet and golden deciduous trees line the bridge approach.
  const approachTrees = [
    [-34, 20, 'scarlet'], [-41, 13, 'gold'], [-48, 5, 'scarlet'],
    [-52, -4, 'gold'], [-37, 3, 'gold'], [-29, 10, 'scarlet'],
  ];
  approachTrees.forEach((tree, i) => addTree(builder, tree[0], 8, tree[1], 0.62 + (i % 2) * 0.12, tree[2]));
  // A small mill on the near island's western shoulder.
  world.windmills.push({ x: - 30 - 8, y: 10, z: 18, scale: 0.85, phase: 0.4 });
  builder.box(-38, 15, 18, 6, 14, 6, PALETTE.ivory, 2, 0.9);
  addRoof(builder, -38, 22, 18, 7, 7, 4, PALETTE.blue);
  // Cave mouth and mineral seams on the front cliff.
  builder.box(0, -3, 49, 10, 8, 2, PALETTE.dark, 2, 0.55);
  builder.box(-5, -5, 50, 1.2, 5, 1, PALETTE.crystal, 6, 1);
  builder.box(5, -7, 50, 1.0, 4, 1, PALETTE.violet, 6, 1);
  // Luminous vines and pendant flowers frame the cave from below.
  for (let i = 0; i < 14; i++) {
    const x = -21 + i * 3.2;
    const z = 49 + (i % 3) * 1.2;
    const len = 8 + (i % 4) * 3;
    const y = -7 - (i % 2) * 2;
    builder.box(x, y - len / 2, z, 0.55, len, 0.55, i % 3 ? PALETTE.leafLight : PALETTE.crystal, 6, 1);
    builder.box(x, y - len, z, 1.8, 1.8, 1.8, i % 2 ? PALETTE.crystal : PALETTE.violet, 6, 1);
    builder.box(x - 1.2, y - len - 0.8, z, 1.1, 1.1, 1.1, PALETTE.gold, 6, 1);
    builder.box(x + 1.2, y - len - 0.8, z, 1.1, 1.1, 1.1, PALETTE.crystal, 6, 1);
  }
}

function addAlpine(builder, island) {
  const { x, z, top, r } = island;
  for (let i = 0; i < 5; i++) {
    const px = x + (i - 2) * r * 0.28;
    const pz = z + (i % 2 ? 1 : -1) * r * 0.18;
    const h = r * (0.45 + (i % 3) * 0.12);
    for (let k = 0; k < 7; k++) {
      const f = 1 - k / 8;
      builder.box(px, top + k * h / 7, pz, r * 0.42 * f, h / 7 + 0.5, r * 0.42 * f, k > 4 ? PALETTE.snow : (k % 2 ? PALETTE.rock : PALETTE.rockLight), 2, 0.85);
    }
  }
}

function addObservatory(world, builder, island) {
  const { x, z, top, r } = island;
  builder.box(x, top + 7, z, r * 0.42, 14, r * 0.42, PALETTE.stone, 2, 0.82);
  builder.box(x, top + 14, z, r * 0.52, 2, r * 0.52, PALETTE.ivory, 2, 0.9);
  // Broken dome: only a few stepped arcs remain.
  for (let i = 0; i < 7; i++) {
    const a = i * 0.42;
    builder.box(x + Math.cos(a) * r * 0.22, top + 16 + Math.sin(a) * r * 0.18, z, 2.2, 2.2, 2.2, i % 2 ? PALETTE.stoneDark : PALETTE.ivory, 2, 0.8);
  }
  builder.box(x + r * 0.18, top + 18, z, r * 0.65, 1.2, 1.2, PALETTE.gold, 2, 0.9);
  addWindow(builder, x, top + 7, z + r * 0.21, 'front', 0.8);
  world.flags.push({ x, y: top + 20, z, color: PALETTE.violet, scale: 0.8, phase: 2 });
}

function addHarbor(world, builder, island) {
  const { x, z, top, r } = island;
  builder.box(x, top + 0.5, z + r * 0.25, r * 1.1, 1, r * 0.55, PALETTE.water, 3, 0.95);
  for (let i = 0; i < 5; i++) {
    const px = x - r * 0.4 + i * r * 0.2;
    builder.box(px, top + 2, z + r * 0.55, 1.2, 4, r * 0.65, PALETTE.wood, 4, 0.85);
  }
  for (let i = 0; i < 3; i++) {
    const bx = x - r * 0.25 + i * r * 0.25;
    builder.box(bx, top + 2.5, z + r * 0.35, 5, 1.5, 2.5, i % 2 ? PALETTE.red : PALETTE.cream, 4, 0.9);
    builder.box(bx, top + 5, z + r * 0.35, 0.4, 5, 0.4, PALETTE.wood, 4, 0.8);
  }
  addHouse(world, builder, x - r * 0.25, z - r * 0.2, top + 1, 6, 6, 5, PALETTE.cream, PALETTE.red);
}

function addOrchard(world, builder, island) {
  const { x, z, top, r } = island;
  for (let row = -2; row <= 2; row++) {
    for (let col = -2; col <= 2; col++) {
      addTree(builder, x + col * r * 0.18, top + 1, z + row * r * 0.18, 0.55, (row + col) % 4 === 0);
    }
  }
  world.windmills.push({ x: x + r * 0.35, y: top + 2, z: z - r * 0.25, scale: 0.75, phase: island.seed });
  builder.box(x + r * 0.35, top + 7, z - r * 0.25, 5, 12, 5, PALETTE.ivory, 2, 0.9);
  addRoof(builder, x + r * 0.35, top + 13, z - r * 0.25, 6, 6, 4, PALETTE.blue);
}

function addGarden(world, builder, island) {
  const { x, z, top, r } = island;
  // The hidden reward: a luminous hanging garden beneath the kingdom.
  for (let i = 0; i < 28; i++) {
    const a = i * 2.39;
    const rr = r * (0.25 + (i % 5) * 0.12);
    const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    const len = 8 + (i % 5) * 3;
    builder.box(px, top - len / 2, pz, 0.65, len, 0.65, i % 3 ? PALETTE.leafLight : PALETTE.crystal, 6, 1);
    builder.box(px, top - len, pz, 1.8, 1.8, 1.8, i % 2 ? PALETTE.crystal : PALETTE.violet, 6, 1);
    builder.box(px - 1.1, top - len - 0.7, pz, 1.0, 1.0, 1.0, PALETTE.gold, 6, 1);
    builder.box(px + 1.1, top - len - 0.7, pz, 1.0, 1.0, 1.0, PALETTE.crystal, 6, 1);
  }
  for (let k = 0; k < 9; k++) {
    const f = 1 - k / 10;
    builder.box(x, top + 2 + k * 2.2, z, r * 0.62 * f, 2.4, r * 0.62 * f, k % 2 ? PALETTE.crystal : PALETTE.violet, 6, 1);
  }
  builder.box(x, top + 18, z, 1.2, 5, 1.2, PALETTE.gold, 6, 1);
  world.discovery.position = [x, top + 4, z];
}

function addFir(builder, x, y, z, scale = 1, snow = false) {
  builder.box(x, y + 2 * scale, z, 0.7 * scale, 4 * scale, 0.7 * scale, PALETTE.wood, 4, 0.8);
  for (let k = 0; k < 3; k++) {
    const w = (4.2 - k * 0.9) * scale;
    builder.box(x, y + (3.5 + k * 2) * scale, z, w, 2.5 * scale, w, k % 2 ? PALETTE.fir : PALETTE.leaf, 3, 0.9);
    if (snow && k === 2) builder.box(x, y + 8 * scale, z, w * 0.65, 0.7 * scale, w * 0.65, PALETTE.snow, 3, 1);
  }
}

function addSnowCrag(builder, x, y, z, scale, seed) {
  for (let k = 0; k < 7; k++) {
    const f = 1 - k / 9;
    const ox = Math.sin(k * 1.7 + seed) * scale * 1.3;
    const oz = Math.cos(k * 1.3 + seed) * scale * 1.1;
    builder.box(x + ox, y + k * 3.2 * scale, z + oz, 9 * scale * f, 3.5 * scale, 8 * scale * f, k > 4 ? PALETTE.snow : (k % 2 ? PALETTE.rock : PALETTE.rockLight), 2, 0.88);
  }
}

function addCopperDome(builder, x, y, z, radius, levels = 5) {
  for (let k = 0; k < levels; k++) {
    const f = 1 - k / (levels + 1);
    builder.box(x, y + k * 1.3, z, radius * 2 * f, 1.5, radius * 2 * f, k % 2 ? PALETTE.copper : PALETTE.brass, 1, 0.92);
  }
  builder.box(x, y + levels * 1.3 + 1, z, 0.5, 2, 0.5, PALETTE.gold, 2, 1);
}

function addRopeBridge(builder, x1, y1, z1, x2, y2, z2) {
  const segments = 18;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 4;
    const z = z1 + (z2 - z1) * t;
    builder.box(x, y, z, 2.4, 0.35, 3.4, PALETTE.woodLight, 4, 0.85);
    for (const side of [-1, 1]) builder.box(x, y + 1.1, z + side * 1.5, 2.5, 0.18, 0.18, PALETTE.root, 4, 0.8);
  }
}

function addAlpineCitadel(world, builder, island) {
  const { x, z, top, r, seed } = island;
  // Irregular snow crags make the citadel grow out of the mountain.
  for (let i = 0; i < 6; i++) {
    const a = i * 1.7 + seed;
    const rr = r * (0.55 + (i % 2) * 0.15);
    addSnowCrag(builder, x + Math.cos(a) * rr, top + 1, z + Math.sin(a) * rr, 0.8 + (i % 3) * 0.15, seed + i);
  }
  // A tall keep, offset towers, and stepped curtain walls.
  addTower(world, builder, x, z - r * 0.12, top + 3, r * 0.75, r * 0.11, { roof: PALETTE.deepRed, roofLevels: 9, flag: true, flagColor: PALETTE.brass, windowScale: 1.1 });
  addTower(world, builder, x - r * 0.28, z + r * 0.05, top + 2, r * 0.48, r * 0.08, { roof: PALETTE.brass, roofLevels: 7, flagColor: PALETTE.deepRed, detail: false });
  addTower(world, builder, x + r * 0.28, z - r * 0.18, top + 2, r * 0.58, r * 0.075, { roof: PALETTE.deepRed, roofLevels: 8, flag: false, detail: false });
  for (const side of [-1, 1]) {
    builder.box(x + side * r * 0.38, top + 5, z, r * 0.12, 8, r * 0.75, PALETTE.stone, 2, 0.9);
    addBattlements(builder, x + side * r * 0.38, top + 9, z, r * 0.12, r * 0.75);
  }
  builder.box(x, top + 4, z + r * 0.38, r * 0.75, 7, 3, PALETTE.ivory, 2, 0.9);
  addBattlements(builder, x, top + 8, z + r * 0.38, r * 0.75, 3);
  // A twisting processional approach climbs through the walls.
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const px = x + Math.sin(t * Math.PI * 2) * r * 0.22;
    const pz = z + r * 0.62 - t * r * 0.48;
    const py = top + 1 + t * 10;
    builder.box(px, py, pz, 5, 1.2, 3, i % 2 ? PALETTE.stone : PALETTE.ivory, 2, 0.9);
  }
  // Sheltered chalets with deep red and brass roofs.
  for (let i = 0; i < 6; i++) {
    const px = x + (i % 3 - 1) * r * 0.28;
    const pz = z + r * 0.25 + Math.floor(i / 3) * r * 0.22;
    addHouse(world, builder, px, pz, top + 1, 6, 7, 5, i % 2 ? PALETTE.cream : PALETTE.ivory, i % 2 ? PALETTE.deepRed : PALETTE.brass);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 2.1 + seed;
    addFir(builder, x + Math.cos(a) * r * 0.72, top + 1, z + Math.sin(a) * r * 0.72, 0.65 + (i % 3) * 0.12, i % 4 === 0);
  }
  // Beacon and a rope bridge to a neighboring watchtower.
  builder.box(x - r * 0.42, top + 12, z - r * 0.25, 3, 20, 3, PALETTE.stone, 2, 0.9);
  builder.box(x - r * 0.42, top + 23, z - r * 0.25, 3, 3, 3, PALETTE.gold, 6, 1);
  addRoof(builder, x - r * 0.42, top + 25, z - r * 0.25, 4, 4, 4, PALETTE.deepRed);
  const wx = x + r * 0.68, wz = z - r * 0.05;
  addTower(world, builder, wx, wz, top + 2, 18, 3, { roof: PALETTE.deepRed, roofLevels: 5, flag: false, detail: false });
  addRopeBridge(builder, x + r * 0.35, top + 12, z, wx - 3, top + 12, wz);
}

function addGreenPort(world, builder, island) {
  const { x, z, top, r } = island;
  // A green harbor basin with long boarding piers.
  builder.box(x, top + 0.5, z + r * 0.35, r * 1.25, 1, r * 0.65, PALETTE.water, 3, 0.95);
  for (let i = 0; i < 3; i++) {
    const px = x + (i - 1) * r * 0.32;
    builder.box(px, top + 2, z + r * 0.65, 2.5, 1.2, r * 1.1, PALETTE.woodLight, 4, 0.9);
    for (let j = 0; j < 5; j++) builder.box(px, top + 1, z + r * 0.2 + j * r * 0.18, 0.5, 4, 0.5, PALETTE.wood, 4, 0.8);
  }
  // Copper-domed warehouses and bright market awnings.
  for (let i = 0; i < 3; i++) {
    const bx = x + (i - 1) * r * 0.3;
    const bz = z - r * 0.25;
    builder.box(bx, top + 5, bz, 10, 8, 10, PALETTE.cream, 2, 0.9);
    addCopperDome(builder, bx, top + 9, bz, 5, 5);
  }
  const awningColors = [PALETTE.red, PALETTE.gold, PALETTE.blueLight, PALETTE.cream];
  for (let i = 0; i < 6; i++) {
    const ax = x + (i % 3 - 1) * r * 0.22;
    const az = z + r * 0.05 + Math.floor(i / 3) * r * 0.18;
    builder.box(ax, top + 3, az, 6, 0.5, 4, awningColors[i % awningColors.length], 7, 0.9);
    builder.box(ax, top + 1.5, az, 5, 2, 3, PALETTE.woodLight, 4, 0.85);
  }
  // Two dockside cranes with booms, ropes, and gold hooks.
  for (let i = 0; i < 2; i++) {
    const cx = x + (i ? 1 : -1) * r * 0.42;
    const cz = z + r * 0.95;
    builder.box(cx, top + 7, cz, 1.2, 14, 1.2, PALETTE.wood, 4, 0.85);
    builder.box(cx + (i ? -4 : 4), top + 13, cz, 10, 1, 1, PALETTE.woodLight, 4, 0.85);
    builder.box(cx + (i ? -8 : 8), top + 8, cz, 0.25, 10, 0.25, PALETTE.root, 4, 0.8);
    builder.box(cx + (i ? -8 : 8), top + 3, cz, 1.2, 1.2, 1.2, PALETTE.gold, 2, 0.9);
  }
  for (let i = 0; i < 14; i++) {
    const a = i * 2.2;
    const px = x + Math.cos(a) * r * 0.72;
    const pz = z + Math.sin(a) * r * 0.62 - r * 0.15;
    if (i % 3 === 0) addFir(builder, px, top + 1, pz, 0.65, false);
    else addTree(builder, px, top + 1, pz, 0.55, i % 5 === 0);
  }
  // Reuse the airship builder for a docked vessel at the port.
  world.airships.push({ cx: x, cy: top + 24, cz: z + r * 0.55, rx: 0, rz: 0, speed: 0, phase: 0, scale: 0.85, hue: 1 });
}

function addTinyIslet(builder, x, y, z, scale, seed) {
  for (let k = 0; k < 5; k++) {
    const f = 1 - k / 6;
    builder.box(x + Math.sin(k + seed) * scale, y + k * 2.2 * scale, z + Math.cos(k * 1.3 + seed) * scale, 8 * scale * f, 2.4 * scale, 7 * scale * f, k > 2 ? PALETTE.snow : (k % 2 ? PALETTE.rock : PALETTE.rockLight), 2, 0.85);
  }
  if (seed % 2) addRoof(builder, x, y + 11 * scale, z, 3 * scale, 3 * scale, 3, PALETTE.blue);
}

function addLowerSpire(builder, x, y, z, scale, seed) {
  // Small, distant silhouettes rise through gaps in the lower cloud sea.
  for (let k = 0; k < 6; k++) {
    const f = 1 - k / 8;
    builder.box(x, y + k * 4 * scale, z, 9 * scale * f, 4.3 * scale, 9 * scale * f, k % 2 ? PALETTE.rock : PALETTE.rockLight, 2, 0.88);
  }
  builder.box(x, y + 25 * scale, z, 5 * scale, 12 * scale, 5 * scale, PALETTE.ivory, 2, 0.92);
  builder.box(x, y + 15 * scale, z + 2.6 * scale, scale, 2 * scale, 0.3, PALETTE.window, 4, 1);
  addRoof(builder, x, y + 31 * scale, z, 6 * scale, 6 * scale, 4, seed % 2 ? PALETTE.blue : PALETTE.blueLight);
}

export class World {
  constructor() {
    this.chunks = [];
    this.clouds = [];
    this.cloudBanks = [];
    this.waterfalls = [];
    this.airships = [];
    this.windmills = [];
    this.flags = [];
    this.birds = [];
    this.landmarks = [];
    this.discovery = { position: [0, -65, -25], radius: 42, found: false };
    this.dragon = { active: false, position: [85, 42, 115], yaw: 0, pitch: 0, roll: 0, speed: 30, phase: 0, vertical: 0, boost: false, membraneVertices: [] };
    this.generate();
    this.setupCourse();
  }

  setupCourse() {
    const start = [85, 42, 115];
    const forward = v3.normalize(v3.sub([0, 28, 0], start));
    const positions = [
      v3.add(start, v3.scale(forward, 38)),
      [-20, 45, 45],
      [-85, 42, 15],
      [-145, 48, -25],
      [-80, 65, -70],
      [0, 100, -65],
      [70, 75, -20],
      [85, 42, 60],
    ];
    const gates = positions.map((position, i) => {
      const next = positions[Math.min(i + 1, positions.length - 1)];
      const previous = positions[Math.max(0, i - 1)];
      const direction = i === 0 ? forward : v3.normalize(v3.sub(i === positions.length - 1 ? position : next, i === positions.length - 1 ? previous : position));
      return { position, direction, radius: 20, passed: false, pulse: 0 };
    });
    this.course = {
      active: false,
      completed: false,
      gateIndex: 0,
      startTime: 0,
      elapsed: 0,
      previousPosition: null,
      gates,
      streamers: [],
      celebrationTime: 0,
    };
  }

  addChunk(name, center, radius, build) {
    const builder = new MeshBuilder();
    build(builder);
    const data = builder.build();
    this.chunks.push({ name, center, radius, ...data });
  }

  generate() {
    const near = { x: 0, z: 0, top: 6, depth: 48, r: 52, rough: 2.2, seed: 11, kind: 'castle' };
    this.near = near;
    this.addChunk('near-terrain', [0, -10, 0], 82, (b) => addTerrain(b, near, 1));
    this.addChunk('near-castle', [0, 25, 0],  60, (b) => addCastle(this, b));
    this.addViaductChunk();
    this.addWaterfall(20, 7, 49, 26, -92);
    this.addClouds();
    this.addFleet();
    this.addBirds();
    this.addLandmarks();
    this.addTour();

    const islands = [
      { x: -160, z: -8, top: 18, depth:  30, r: 28, rough: 2, seed: 21, kind: 'castle' },
      { x: -420, z: -260, top: 72, depth: 62, r: 54, rough: 4, seed: 32, kind: 'alpine-citadel' },
      { x: 350, z: -420, top: 112, depth:  70, r: 62, rough: 5, seed: 43, kind: 'castle' },
      { x: -700, z: -650, top: 38, depth: 85, r: 76, rough: 7, seed: 54, kind: 'alpine' },
      { x: 650, z: -700, top: 28, depth:  60, r: 68, rough: 4, seed: 65, kind: 'green-port' },
      { x: 100, z: -900, top: 152, depth: 72, r: 58, rough: 5, seed: 76, kind: 'observatory' },
      { x: -250, z: -500, top: -42, depth:  40, r: 44, rough: 3, seed: 87, kind: 'garden' },
      { x: 520, z: 180, top: 62, depth: 55, r: 48, rough: 4, seed: 98, kind: 'orchard' },
      { x: -520, z: 260, top: 96, depth: 68, r: 52, rough: 5, seed: 109, kind: 'mill' },
      { x: 850, z: -180, top: 145, depth: 80, r:  60, rough: 6, seed: 120, kind: 'alpine' },
      { x: -900, z: -100, top: 120, depth: 70, r: 58, rough: 5, seed: 131, kind: 'castle' },
      { x: 250, z: 520, top: 20, depth: 48, r: 42, rough: 3, seed: 142, kind: 'town' },
      { x: -180, z: 620, top: 135, depth: 65, r: 48, rough: 5, seed: 153, kind: 'town' },
      { x: 1050, z: -850, top: 65, depth: 90, r: 82, rough: 7, seed: 164, kind: 'alpine' },
      { x: -1100, z: -900, top: 25, depth: 75, r: 72, rough: 6, seed: 175, kind: 'harbor' },
      { x: 1250, z: 300, top: 180, depth: 85, r: 65, rough: 6, seed: 186, kind: 'castle' },
      { x: -1250, z: 500, top: 155, depth: 80, r: 70, rough: 6, seed: 197, kind: 'orchard' },
      { x: 50, z: -1350, top: 210, depth: 100, r: 90, rough: 8, seed: 208, kind: 'castle' },
      { x: -650, z: -1250, top: -20, depth: 55, r: 48, rough: 4, seed: 219, kind: 'garden' },
      { x: 750, z: -1250, top: 95, depth: 65, r: 55, rough: 5, seed: 230, kind: 'mill' },
      { x: 1450, z: -500, top: 40, depth: 70, r: 60, rough: 5, seed: 241, kind: 'town' },
      { x: -1450, z: -400, top: 190, depth: 90, r: 75, rough: 7, seed: 252, kind: 'alpine' },
      { x: 300, z: 1050, top: 75, depth: 60, r: 52, rough: 4, seed: 263, kind: 'orchard' },
      { x: -350, z: 1100, top: 30, depth: 55, r: 46, rough: 4, seed: 274, kind: 'harbor' },
      { x: 0, z: -65, top: -58, depth:  30, r:  30, rough: 2, seed: 285, kind: 'garden' },
    ];
    this.islands = islands;
    islands.forEach((island, i) => {
      // Distant islands use larger voxels; the near island keeps fine detail.
      const step = island.r > 35 ? 4 : 3;
      this.addChunk(`island-${i}`, [island.x, island.top - island.depth * 0.35, island.z], island.r * 1.35 + island.depth * 0.4, (b) => {
        addTerrain(b, island, step);
        this.addDistantFeatures(b, island);
      });
    });
    // Distant spires remain visible through the lower cloud banks.
    this.addChunk('lower-spire-0', [-125, -82, -35],  40, (b) => addLowerSpire(b, -125, -108, -35, 1.15, 1));
    this.addChunk('lower-spire-1', [95, -88, -190], 45, (b) => addLowerSpire(b, 95, -112, -190, 1.35, 2));
    this.addChunk('lower-spire-2', [-310, -92, -360], 55, (b) => addLowerSpire(b, -310, -118, -360, 1.55, 3));
    this.addChunk('lower-spire-3', [280, -82, -520], 60, (b) => addLowerSpire(b, 280, -108, -520, 1.65, 4));
    const tinyIslets = [
      [-520, 35, -620, 0.7, 1], [420, 70, -780, 0.8, 2],
      [-850, 110, -1050, 0.9, 3], [850, 25, -1150, 0.75, 4],
      [120, 145, -1450, 1.0, 5], [-1100, 55, -1350, 0.85, 6],
    ];
    tinyIslets.forEach((islet, i) => {
      this.addChunk(`far-islet-${i}`, [islet[0], islet[1], islet[2]], 30 * islet[3] + 20, (b) => addTinyIslet(b, islet[0], islet[1], islet[2], islet[3], islet[4]));
    });
    // A second, lower garden is deliberately easy to miss while flying below.
    this.discovery.position = [0, -48, -65];
  }

  addViaductChunk() {
    this.addChunk('sky-viaduct', [-100, 10, 2],  70, (b) => addViaduct(this, b));
  }

  addDistantFeatures(builder, island) {
    const { x, z, top, r, kind, seed } = island;
    if (kind === 'alpine-citadel') {
      addAlpineCitadel(this, builder, island);
    } else if (kind === 'green-port') {
      addGreenPort(this, builder, island);
    } else if (kind === 'castle') {
      const roof = seed % 3 === 0 ? PALETTE.deepRed : (seed % 3 === 1 ? PALETTE.brass : PALETTE.blue);
      addTower(this, builder, x - r * 0.22, z, top + 2, r * 0.55, Math.max(3, r * 0.10), { roof, roofLevels: 6, flag: r > 50, flagScale: 0.8, detail: false });
      addTower(this, builder, x + r * 0.22, z - r * 0.12, top + 2, r * 0.72, Math.max(3, r * 0.11), { roof, roofLevels: 7, flag: r > 50, flagScale: 0.8, detail: false });
      builder.box(x, top + 5, z + r * 0.18, r * 0.65, 8, r * 0.35, PALETTE.ivory, 2, 0.9);
      addBattlements(builder, x, top + 9, z + r * 0.18, r * 0.65, r * 0.35);
      for (let i = 0; i < 4; i++) addHouse(this, builder, x - r * 0.35 + i * r * 0.22, z + r * 0.42, top + 1, 5, 6, 4, i % 2 ? PALETTE.cream : PALETTE.ivory, i % 2 ? PALETTE.red : PALETTE.blue);
    } else if (kind === 'alpine') {
      addAlpine(builder, island);
    } else if (kind === 'observatory') {
      addObservatory(this, builder, island);
    } else if (kind === 'harbor') {
      addHarbor(this, builder, island);
    } else if (kind === 'orchard') {
      addOrchard(this, builder, island);
    } else if (kind === 'mill') {
      addOrchard(this, builder, island);
      addHouse(this, builder, x - r * 0.25, z + r * 0.2, top + 1, 7, 7, 6, PALETTE.cream, PALETTE.red);
    } else if (kind === 'garden') {
      if (island === this.islands?.[6] || seed === 87 || seed === 219 || seed === 285) addGarden(this, builder, island);
      else for (let i = 0; i < 8; i++) addTree(builder, x + (i % 4 - 1.5) * r * 0.2, top + 1, z + (Math.floor(i / 4) - 0.5) * r * 0.25, 0.6, true);
    } else {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + seed;
        addHouse(this, builder, x + Math.cos(a) * r * 0.35, z + Math.sin(a) * r * 0.35, top + 1, 5 + (i % 2), 6, 4 + (i % 3), i % 2 ? PALETTE.cream : PALETTE.ivory, i % 3 ? PALETTE.blue : PALETTE.red);
      }
      for (let i = 0; i < 5; i++) addTree(builder, x + (i - 2) * r * 0.18, top + 1, z - r * 0.35, 0.55, i % 3 === 0);
    }
    // Sparse trees and rocks keep even the smallest islands inhabited.
    if (kind !== 'alpine' && kind !== 'garden' && kind !== 'alpine-citadel' && kind !== 'green-port') {
      for (let i = 0; i < 5; i++) {
        const a = seed + i * 1.7;
        addTree(builder, x + Math.cos(a) * r * 0.65, top + 1, z + Math.sin(a) * r * 0.65, 0.45 + (i % 2) * 0.15, i % 4 === 0);
      }
    }
  }

  addWaterfall(x, top, z, width, bottom) {
    const vertices = [], indices = [];
    const ribbons = [-0.30, 0.30];
    ribbons.forEach((offset, ribbonIndex) => {
      const start = vertices.length / 8;
      const segments = 32;
      const w = width * (ribbonIndex ? 0.52 : 0.58);
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const y = top + (bottom - top) * t;
        const sway = Math.sin(t * 5 + ribbonIndex) * 1.2 * t;
        const cx = x + offset * width + sway;
        vertices.push(cx - w / 2, y, z + t * 3, 0, t, 0.20, 0.55, 0.68);
        vertices.push(cx + w / 2, y, z + t * 3, 1, t, 0.20, 0.55, 0.68);
        if (i < segments) {
          const a = start + i * 2;
          indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
        }
      }
    });
    this.waterfalls.push({ vertices: new Float32Array(vertices), indices: new Uint32Array(indices) });
    // Broad white foam and spray dissolve into the cloud sea.
    for (let i = 0; i < 18; i++) {
      this.clouds.push({
        x: x + (i - 8.5) * width * 0.12,
        y: bottom + 3 + (i % 4) * 3,
        z: z + 5 + (i % 3) * 4,
        w: 12 + (i % 4) * 5,
        h: 6 + (i % 3) * 3,
        color: [0.96, 0.98, 0.94],
        seed: 100 + i * 0.37,
      });
    }
  }

  addClouds() {
    // Overlapping puffs form broad cumulus banks, with open sky between them.
    for (let i = 0; i < 36; i++) {
      const a = hash(i, 2, 8, 4) * Math.PI * 2;
      const rr = 150 + hash(i, 5, 1, 7) * 650;
      const cx = Math.cos(a) * rr;
      const cz = Math.sin(a) * rr + 80;
      const cy = -108 - hash(i, 7, 3, 2) * 38;
      for (let j = 0; j < 3; j++) {
        const ox = (j - 1) * (18 + hash(i, j, 2, 5) * 18);
        const oz = (hash(i, j, 8, 3) - 0.5) * 28;
        this.clouds.push({
          x: cx + ox, y: cy + (j === 1 ? 5 : 0), z: cz + oz,
          w:  30 + hash(i, j, 9, 2) * 55,
          h: 10 + hash(i, j, 4, 8) * 15,
          color: [0.88, 0.88, 0.82], seed: 100 + hash(i, j, 1, 9) * 20 + j,
        });
      }
    }
    // A nearer, lower layer gives the bridge and waterfall real parallax.
    for (let i = 0; i < 8; i++) {
      const cx = -145 + (i % 4) * 82 + (hash(i, 2, 4, 6) - 0.5) * 24;
      const cz = -35 + Math.floor(i / 4) * 105 + (hash(i, 5, 1, 8) - 0.5) * 30;
      const cy = -72 - (i % 3) * 11;
      for (let j = 0; j < 3; j++) {
        this.clouds.push({
          x: cx + (j - 1) * 22,
          y: cy + (j === 1 ? 6 : 0),
          z: cz + (hash(i, j, 7, 2) - 0.5) * 24,
          w: 38 + hash(i, j, 3, 9) * 42,
          h: 13 + hash(i, j, 6, 4) * 12,
          color: [0.94, 0.88, 0.74],
          seed: 100 + i * 3 + j,
        });
      }
    }
    // Higher wisps stay far away and frame the kingdom without covering it.
    for (let i = 0; i < 22; i++) {
      const a = hash(i, 11, 2, 8) * Math.PI * 2;
      const rr = 350 + hash(i, 3, 7, 2) * 900;
      this.clouds.push({ x: Math.cos(a) * rr, y: 25 + hash(i, 5, 4, 9) * 140, z: Math.sin(a) * rr - 100, w: 18 + hash(i, 8, 1, 3) * 40, h: 6 + hash(i, 2, 6, 4) * 12, color: [0.90, 0.88, 0.80], seed: hash(i, 6, 2, 1) * 20 });
    }
    const banks = [
      [-130, -72, 30, 42, 8, 24], [-40, -82, 95, 55, 10, 30],
      [110, -92, -30, 48, 9, 26], [-260, -98, -170, 70, 12, 38],
      [280, -105, -320, 80, 14, 44], [-520, -90, -420, 65, 11, 36],
      [520, -80, -650, 75, 13, 40],
    ];
    banks.forEach((bank, i) => this.cloudBanks.push({ x: bank[0], y: bank[1], z: bank[2], w: bank[3], h: bank[4], d: bank[5], seed: i * 1.7 }));
  }

  addFleet() {
    this.airships = [
      { cx: 110, cy: 65, cz: 40, rx: 90, rz: 18, speed: 0.055, phase: 1.57, scale: 1.25, hue: 0 },
      { cx: -180, cy: 72, cz: -80, rx: 100, rz: 55, speed: -0.035, phase: 1.4, scale: 0.85, hue: 1 },
      { cx: 330, cy: 125, cz: -350, rx: 130, rz: 70, speed: 0.028, phase: 3.2, scale: 1.0, hue: 2 },
      { cx: -520, cy: 45, cz: 180, rx: 120, rz: 60, speed: -0.025, phase: 4.1, scale: 0.75, hue: 0 },
      { cx: 700, cy: 80, cz: -650, rx: 150, rz: 80, speed: 0.022, phase: 2.2, scale: 0.9, hue: 1 },
      { cx: 0, cy: -25, cz: -400, rx: 180, rz: 90, speed: 0.018, phase: 5.0, scale: 0.65, hue: 2 },
    ];
  }

  addBirds() {
    for (let i = 0; i < 28; i++) {
      this.birds.push({ cx: (hash(i, 2, 3, 4) - 0.5) * 500, cy: 25 + hash(i, 4, 5, 6) * 100, cz: (hash(i, 7, 8, 9) - 0.5) * 500, rx: 30 + hash(i, 1, 2, 3) * 100, rz: 25 + hash(i, 3, 4, 5) * 80, speed: 0.10 + hash(i, 6, 7, 8) * 0.12, phase: hash(i, 9, 1, 2) * 6.28, scale: 0.35 + hash(i, 2, 4, 6) * 0.35 });
    }
  }

  addLandmarks() {
    this.landmarks = [
      { name: 'Ivory Castle', short: 'Castle', position: [0,  30, 0], camera: [ 90,  60, 125], target: [0, 30, 0] },
      { name: 'Sky Viaduct', short: 'Viaduct', position: [-100, 18, 2], camera: [-35,  40, 105], target: [-100, 18, 2] },
      { name: 'Cloudfall', short: 'Falls', position: [20, -25, 52], camera: [ 70, 25, 125], target: [20, -25, 52] },
      { name: 'Ruined Observatory', short: 'Observatory', position: [100, 165, -900], camera: [160, 195, -820], target: [100, 165, -900] },
      { name: 'Hanging Garden', short: 'Garden', position: [0, -48, -65], camera: [50, -35, 55], target: [0, -48, -65], hidden: true },
      { name: 'Alpine Citadel', short: 'Alpine', position: [-420, 100, -260], camera: [-260, 125, -140], target: [-420, 100, -260] },
      { name: 'Green Port', short: 'Port', position: [650, 45, -700], camera: [500, 95, -500], target: [650, 45, -700] },
    ];
  }

  addTour() {
    this.tour = [
      { p: [125, 82, 185], t: [0, 18, 0], duration: 12 },
      { p: [ 60, 48, 95], t: [0, 30, 0], duration: 10 },
      { p: [-35,  40, 105], t: [-100, 18, 2], duration: 12 },
      { p: [ 70, 25, 125], t: [20, -25, 52], duration: 12 },
      { p: [125, 95, -85], t: [0, 20, 0], duration: 14 },
      { p: [-180, 100, -160], t: [-420, 72, -260], duration: 14 },
      { p: [-260, 125, -140], t: [-420, 100, -260], duration: 10 },
      { p: [500, 95, -500], t: [650, 45, -700], duration: 14 },
      { p: [50, -35, 55], t: [0, -48, -65], duration: 12 },
      { p: [180, 65, 180], t: [0, 25, 0], duration: 14 },
    ];
    this.tourDuration = this.tour.reduce((sum, k) => sum + k.duration, 0);
  }

  sampleTour(time) {
    let t = ((time % this.tourDuration) + this.tourDuration) % this.tourDuration;
    let index = 0;
    while (index < this.tour.length - 1 && t > this.tour[index].duration) {
      t -= this.tour[index].duration;
      index++;
    }
    const n = this.tour.length;
    const current = this.tour[index];
    const next = this.tour[(index + 1) % n];
    const u = clamp(t / current.duration, 0, 1);
    const e = smooth(u);
    const mixVec = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
    return {
      position: mixVec(current.p, next.p),
      target: mixVec(current.t, next.t),
      index,
      u,
    };
  }

  getStats() {
    let vertices = 0, triangles = 0;
    for (const c of this.chunks) {
      vertices += c.vertices.length / 11;
      triangles += c.indices.length / 3;
    }
    return { islands: this.islands.length + 1, chunks: this.chunks.length, vertices, triangles, clouds: this.clouds.length, airships: this.airships.length, birds: this.birds.length };
  }
}
