import { hash3 } from './math.js';

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function material(hex, glow = 0, kind = 0) {
  return [rgb(hex), glow, kind];
}

export const M = {
  AIR: 0, GRASS: 1, GRASS_DARK: 2, DIRT: 3, ROCK: 4, ROCK_DARK: 5,
  ROCK_LIGHT: 6, GOLD_SEAM: 7, TEAL_SEAM: 8, IVORY: 9, IVORY_LIGHT: 10,
  IVORY_DARK: 11, ROOF: 12, ROOF_LIGHT: 13, ROOF_DARK: 14, WINDOW: 15,
  WOOD: 16, WOOD_LIGHT: 17, LEAF: 18, LEAF_LIGHT: 19, LEAF_DARK: 20,
  CORAL: 21, GOLD: 22, WATER: 23, FOAM: 24, CLOUD: 25, CLOUD_SHADE: 26,
  PATH: 27, BANNER_RED: 28, BANNER_GOLD: 29, BANNER_BLUE: 30, DARK: 31,
  METAL: 32, SAIL: 33, HULL: 34, HULL_RED: 35, CRYSTAL_VIOLET: 36,
  CRYSTAL_CYAN: 37, ROOT: 38, SNOW: 39, ALPINE: 40, FRUIT: 41,
  RUIN: 42, CRYSTAL_PINK: 43, DEEP: 44, SAND: 45, PLASTER: 46,
  ROOF_TEAL: 47, WHITE: 48, EMBER: 49, SHADOW: 50,
  VINE_GLOW: 51, FIREFLY: 52,
  DRAGON_EMERALD: 53, DRAGON_DARK: 54, DRAGON_LIGHT: 55,
  MEMBRANE: 56, MEMBRANE_LIGHT: 57, LEAF_SCARLET: 58, LEAF_GOLD: 59,
  CLOUD_BANK: 60, CLOUD_BANK_TOP: 61,
};

export const PALETTE = [
  [[0, 0, 0], 0, 0],
  material('#7c9b52', 0, 3), material('#466c42', 0, 3),
  material('#75604a'), material('#65717a', 0, 2), material('#3d4a58', 0, 2),
  material('#92988f', 0, 2), material('#c69a4a', 0.08, 6), material('#4f918d', 0.12, 6),
  material('#e0d0b2', 0, 2), material('#f7e8ca', 0, 2), material('#b3a28a', 0, 2),
  material('#244f7d', 0, 1), material('#3e7198', 0, 1), material('#172f52', 0, 1),
  material('#ffd58a', 1.25, 5), material('#6d4c37'), material('#a87b4f'),
  material('#4f7d48', 0, 3), material('#89a85b', 0, 3), material('#2b5238', 0, 3),
  material('#d97962'), material('#e5b65c', 0.08, 6), material('#4f96b4', 0.12, 4),
  material('#b9e2df', 0.32, 4), material('#e7efea', 0, 7), material('#b7cbd0', 0, 7),
  material('#c2b294', 0, 2), material('#c85f4c'), material('#e5b65c', 0.12, 6),
  material('#477a9e'), material('#26333d'), material('#7f8b8c', 0, 6),
  material('#efe3c7', 0, 8), material('#3c4b58', 0, 9), material('#914f43', 0, 9),
  material('#a98bd4', 0.85, 5), material('#75d5d0', 0.95, 5), material('#4b3c32'),
  material('#e4ebe6'), material('#797f8d', 0, 2), material('#e89a55'),
  material('#7e8178', 0, 2), material('#e68bb8', 0.8, 5), material('#303b4a', 0, 2),
  material('#c7b78a'), material('#e0d2b6', 0, 8), material('#34737f', 0, 1),
  material('#f4eee0', 0, 8), material('#ffb65e', 1.5, 5), material('#1d2833'),
  material('#72d6a0', 0.85, 5), material('#ffe49a', 1.6, 5),
  material('#147a52', 0.08, 6), material('#0b3f35', 0, 6), material('#39b86b', 0.12, 6),
  material('#d97845', 0.08, 8), material('#f2b35f', 0.12, 8),
  material('#c84b3c', 0, 3), material('#d9a83e', 0, 3),
  material('#e7efea', 0.12, 7), material('#f4eee0', 0.20, 7),
];

export function color(m) {
  return PALETTE[m][0];
}

export function glow(m) {
  return PALETTE[m][1];
}

export function kind(m) {
  return PALETTE[m][2];
}

function resolveMaterial(mat, x, y, z) {
  return typeof mat === 'function' ? mat(x, y, z) : mat;
}

export class VoxelGrid {
  constructor(min, max, scale = 1, origin = [0, 0, 0], chunkSize = 32) {
    this.min = min.slice();
    this.max = max.slice();
    this.scale = scale;
    this.origin = origin.slice();
    this.chunkSize = chunkSize;
    this.sx = max[0] - min[0] + 1;
    this.sy = max[1] - min[1] + 1;
    this.sz = max[2] - min[2] + 1;
    this.data = new Uint8Array(this.sx * this.sy * this.sz);
    this.listed = new Uint8Array(this.data.length);
    this.cells = [];
    this.name = '';
  }

  inside(x, y, z) {
    return x >= this.min[0] && x <= this.max[0] && y >= this.min[1] && y <= this.max[1] && z >= this.min[2] && z <= this.max[2];
  }

  index(x, y, z) {
    const lx = x - this.min[0], ly = y - this.min[1], lz = z - this.min[2];
    return lx + this.sx * (ly + this.sy * lz);
  }

  get(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!this.inside(x, y, z)) return 0;
    return this.data[this.index(x, y, z)];
  }

  set(x, y, z, mat) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!this.inside(x, y, z)) return;
    const value = resolveMaterial(mat, x, y, z);
    const i = this.index(x, y, z);
    if (value > 0 && !this.listed[i]) {
      this.listed[i] = 1;
      this.cells.push(i);
    }
    this.data[i] = value;
  }

  box(x0, y0, z0, x1, y1, z1, mat) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    for (let z = az; z <= bz; z++) {
      for (let y = ay; y <= by; y++) {
        for (let x = ax; x <= bx; x++) this.set(x, y, z, mat);
      }
    }
  }

  ellipsoid(cx, cy, cz, rx, ry, rz, mat) {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) this.set(x, y, z, mat);
        }
      }
    }
  }

  cylinder(cx, cz, y0, y1, radius, mat) {
    const r2 = radius * radius;
    for (let y = Math.floor(Math.min(y0, y1)); y <= Math.ceil(Math.max(y0, y1)); y++) {
      for (let z = Math.floor(cz - radius); z <= Math.ceil(cz + radius); z++) {
        for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
          const dx = x - cx, dz = z - cz;
          if (dx * dx + dz * dz <= r2) this.set(x, y, z, mat);
        }
      }
    }
  }

  line(a, b, mat, thickness = 0) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(1, Math.ceil(length * 2));
    const r = Math.max(0, Math.floor(thickness));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(a[0] + (b[0] - a[0]) * t);
      const y = Math.round(a[1] + (b[1] - a[1]) * t);
      const z = Math.round(a[2] + (b[2] - a[2]) * t);
      if (r === 0) this.set(x, y, z, mat);
      else this.box(x - r, y - r, z - r, x + r, y + r, z + r, mat);
    }
  }

  highest(x, z, start = this.max[1]) {
    for (let y = Math.min(start, this.max[1]); y >= this.min[1]; y--) {
      if (this.get(x, y, z)) return y;
    }
    return null;
  }

  lowest(x, z, start = this.min[1]) {
    for (let y = Math.max(start, this.min[1]); y <= this.max[1]; y++) {
      if (this.get(x, y, z)) return y;
    }
    return null;
  }

  worldCenter(x, y, z) {
    return [
      this.origin[0] + (x + 0.5) * this.scale,
      this.origin[1] + (y + 0.5) * this.scale,
      this.origin[2] + (z + 0.5) * this.scale,
    ];
  }

  solidWorld(p) {
    const x = Math.floor((p[0] - this.origin[0]) / this.scale);
    const y = Math.floor((p[1] - this.origin[1]) / this.scale);
    const z = Math.floor((p[2] - this.origin[2]) / this.scale);
    return this.get(x, y, z) !== 0;
  }
}

export const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const AO_OFFSETS = FACES.map((face) => {
  const axis = face.n.findIndex((v) => v !== 0);
  const tangents = [0, 1, 2].filter((v) => v !== axis);
  return face.c.map((corner) => {
    const du = [0, 0, 0], dv = [0, 0, 0];
    du[tangents[0]] = corner[tangents[0]] === 0 ? -1 : 1;
    dv[tangents[1]] = corner[tangents[1]] === 0 ? -1 : 1;
    return [du, dv];
  });
});

const AO_LEVELS = [0.43, 0.62, 0.81, 1.0];

export function buildVoxelMeshes(grid, chunkSize = grid.chunkSize, aoScale = 1) {
  const builders = new Map();
  const sx = grid.sx, sy = grid.sy, plane = sx * sy;
  let totalFaces = 0;

  function builderFor(x, y, z) {
    let key = 'all';
    if (chunkSize > 0) {
      const wx = grid.origin[0] + (x + 0.5) * grid.scale;
      const wy = grid.origin[1] + (y + 0.5) * grid.scale;
      const wz = grid.origin[2] + (z + 0.5) * grid.scale;
      key = `${Math.floor(wx / chunkSize)},${Math.floor(wy / chunkSize)},${Math.floor(wz / chunkSize)}`;
    }
    if (!builders.has(key)) {
      builders.set(key, {
        vertices: [], indices: [],
        min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity],
      });
    }
    return builders.get(key);
  }

  for (const index of grid.cells) {
    const mat = grid.data[index];
    if (!mat) continue;
    const x = index % sx + grid.min[0];
    const y = Math.floor(index / sx) % sy + grid.min[1];
    const z = Math.floor(index / plane) + grid.min[2];
    const pal = PALETTE[mat];
    const variation = pal[1] > 0 ? 0.96 + hash3(x, y, z, 91) * 0.08 : 0.89 + hash3(x, y, z, 91) * 0.18;

    for (let f = 0; f < 6; f++) {
      const face = FACES[f], n = face.n;
      if (grid.get(x + n[0], y + n[1], z + n[2]) !== 0) continue;
      const builder = builderFor(x, y, z);
      const baseIndex = builder.vertices.length / 12;
      const ao = [0, 0, 0, 0];
      for (let v = 0; v < 4; v++) {
        const corner = face.c[v];
        const offsets = AO_OFFSETS[f][v];
        const bx = x + n[0], by = y + n[1], bz = z + n[2];
        const du = offsets[0], dv = offsets[1];
        const side1 = grid.get(bx + du[0], by + du[1], bz + du[2]) !== 0 ? 1 : 0;
        const side2 = grid.get(bx + dv[0], by + dv[1], bz + dv[2]) !== 0 ? 1 : 0;
        const cornerSolid = grid.get(bx + du[0] + dv[0], by + du[1] + dv[1], bz + du[2] + dv[2]) !== 0 ? 1 : 0;
        const level = side1 && side2 ? 0 : 3 - (side1 + side2 + cornerSolid);
        ao[v] = 1 - (1 - AO_LEVELS[level]) * aoScale;
        const wx = grid.origin[0] + (x + corner[0]) * grid.scale;
        const wy = grid.origin[1] + (y + corner[1]) * grid.scale;
        const wz = grid.origin[2] + (z + corner[2]) * grid.scale;
        builder.vertices.push(
          wx, wy, wz,
          n[0], n[1], n[2],
          pal[0][0] * variation, pal[0][1] * variation, pal[0][2] * variation,
          ao[v], pal[1], pal[2],
        );
        builder.min[0] = Math.min(builder.min[0], wx);
        builder.min[1] = Math.min(builder.min[1], wy);
        builder.min[2] = Math.min(builder.min[2], wz);
        builder.max[0] = Math.max(builder.max[0], wx);
        builder.max[1] = Math.max(builder.max[1], wy);
        builder.max[2] = Math.max(builder.max[2], wz);
      }
      const flip = ao[0] + ao[2] > ao[1] + ao[3];
      const order = flip ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3];
      for (const i of order) builder.indices.push(baseIndex + i);
      totalFaces++;
    }
  }

  const meshes = [];
  for (const builder of builders.values()) {
    if (!builder.indices.length) continue;
    const center = [0, 1, 2].map((i) => (builder.min[i] + builder.max[i]) * 0.5);
    const radius = Math.hypot(
      builder.max[0] - builder.min[0],
      builder.max[1] - builder.min[1],
      builder.max[2] - builder.min[2],
    ) * 0.5 + grid.scale;
    meshes.push({
      vertices: new Float32Array(builder.vertices),
      indices: new Uint32Array(builder.indices),
      center, radius,
      faces: builder.indices.length / 6,
    });
  }
  return { meshes, totalFaces };
}

export function createCubeData() {
  const data = [];
  for (const face of FACES) {
    const order = [0, 1, 2, 0, 2, 3];
    for (const i of order) {
      const c = face.c[i];
      data.push(c[0] - 0.5, c[1] - 0.5, c[2] - 0.5, face.n[0], face.n[1], face.n[2]);
    }
  }
  return new Float32Array(data);
}
