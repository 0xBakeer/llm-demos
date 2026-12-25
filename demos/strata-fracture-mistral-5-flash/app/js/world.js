/* STRATA FRACTURE — procedural alpine canyon, river and scenery. */

export const WATER_Y = -9.2;
export const RIVER_HALF_WIDTH = 9.2;
export const WORLD_BOUNDS = { minX: -85, maxX: 85, minZ: -145, maxZ: 145 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash2(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}

export function fbm2(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let px = x;
  let pz = z;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2(px, pz);
    px = px * 2.03 + 17.1;
    pz = pz * 2.03 + 9.2;
    amp *= 0.5;
  }
  return value;
}

export function canyonCenter(z) {
  return 1.8 * Math.sin(z * 0.045) + 0.7 * Math.sin(z * 0.11 + 1.3);
}

export function canyonHeight(x, z) {
  const cx = canyonCenter(z);
  const ax = Math.abs(x - cx);

  const plateau = 8.4
    + 1.5 * fbm2(x * 0.045 + 11.3, z * 0.045 - 4.7, 4)
    + 0.6 * noise2(x * 0.14, z * 0.14 + 8.1);

  const t = smoothstep(9.0, 14.0, ax);
  let h = -10.8 + (plateau + 10.8) * Math.pow(t, 0.45);

  const cliffMask = smoothstep(9.0, 10.2, ax) * (1.0 - smoothstep(14.0, 17.0, ax));
  const terrace = Math.floor(h * 1.5) / 1.5;
  h = h * (1.0 - 0.58 * cliffMask) + terrace * (0.58 * cliffMask);

  h += (noise2(x * 0.42 + 3.1, z * 0.42 - 1.7) - 0.5) * 2.8 * cliffMask;
  h += (noise2(x * 0.13 - 2.0, z * 0.13 + 5.0) - 0.5) * 3.6 * smoothstep(12.0, 22.0, ax);
  h += (noise2(x * 0.62, z * 0.62 + 9.0) - 0.5) * 1.1 * cliffMask;
  h -= 1.8 * Math.exp(-Math.pow((x - cx) / 5.0, 2));
  h += (fbm2(x * 0.02 + 4.0, z * 0.02 - 3.0, 3) - 0.5) * 6.0 * smoothstep(20.0, 48.0, ax);

  return h;
}

export function terrainNormal(x, z, eps = 0.45) {
  const hL = canyonHeight(x - eps, z);
  const hR = canyonHeight(x + eps, z);
  const hD = canyonHeight(x, z - eps);
  const hU = canyonHeight(x, z + eps);
  const nx = -(hR - hL) / (2 * eps);
  const nz = -(hU - hD) / (2 * eps);
  const len = Math.hypot(nx, 1, nz) || 1;
  return [nx / len, 1 / len, nz / len];
}

export function isInRiver(x, z) {
  return Math.abs(x - canyonCenter(z)) < RIVER_HALF_WIDTH;
}

export function riverDistance(x, z) {
  return Math.abs(x - canyonCenter(z));
}

function buildSpire(positions, normals, tints, indices, cx, cz, radius, height, seed) {
  const sides = 13;
  const levels = 12;
  const baseY = canyonHeight(cx, cz) - 1.5;
  const start = positions.length / 3;
  const phase = seed * 7.13;

  for (let level = 0; level <= levels; level++) {
    const t = level / levels;
    const y = baseY + height * t;
    const taper = 1.0 - Math.pow(t, 0.76) * 0.86;
    const wobble = 0.55 + 0.8 * noise2(seed * 3.1 + t * 4.7, seed * 1.7 - t * 2.3);
    const ledge = 0.78 + 0.44 * (Math.floor(noise2(seed * 5.3 + t * 9.1, seed * 2.7) * 4) / 3);
    const r = Math.max(0.3, radius * taper * wobble * ledge);
    const ox = Math.sin(t * 5.1 + phase) * radius * 0.22 * t;
    const oz = Math.cos(t * 4.3 + phase * 1.7) * radius * 0.2 * t;
    for (let side = 0; side < sides; side++) {
      const a = (side / sides) * Math.PI * 2 + phase * 0.11;
      const rr = r * (0.72 + 0.52 * noise2(side * 1.7 + seed, level * 2.3 + seed));
      const x = cx + ox + Math.cos(a) * rr;
      const z = cz + oz + Math.sin(a) * rr;
      positions.push(x, y, z);
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      const ny = 0.18 + 0.24 * (1 - t);
      const len = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / len, ny / len, nz / len);
      tints.push(noise2(x * 0.4 + seed, z * 0.4 - seed));
    }
  }

  for (let level = 0; level < levels; level++) {
    for (let side = 0; side < sides; side++) {
      const next = (side + 1) % sides;
      const a = start + level * sides + side;
      const b = start + level * sides + next;
      const c = start + (level + 1) * sides + side;
      const d = start + (level + 1) * sides + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const tip = positions.length / 3;
  positions.push(cx, baseY + height + radius * 0.18, cz);
  normals.push(0, 1, 0);
  tints.push(0.55);
  const topStart = start + levels * sides;
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    indices.push(topStart + side, tip, topStart + next);
  }
}

export function buildTerrainMesh() {
  const nx = 240;
  const nz = 200;
  const minX = WORLD_BOUNDS.minX;
  const maxX = WORLD_BOUNDS.maxX;
  const minZ = WORLD_BOUNDS.minZ;
  const maxZ = WORLD_BOUNDS.maxZ;
  const dx = (maxX - minX) / nx;
  const dz = (maxZ - minZ) / nz;

  const positions = [];
  const normals = [];
  const tints = [];
  const indices = [];

  for (let iz = 0; iz <= nz; iz++) {
    const z = minZ + iz * dz;
    for (let ix = 0; ix <= nx; ix++) {
      const x = minX + ix * dx;
      const y = canyonHeight(x, z);
      const n = terrainNormal(x, z, 0.5);
      positions.push(x, y, z);
      normals.push(n[0], n[1], n[2]);
      tints.push(noise2(x * 0.71 + 5.2, z * 0.67 - 3.4));
    }
  }

  const row = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const spires = [
    [-42, -98, 7.5, 30, 1.3],
    [49, -112, 9.0, 38, 2.7],
    [-64, 38, 8.0, 25, 4.1],
    [67, 58, 10.0, 33, 5.9],
    [-36, 112, 6.5, 21, 7.2],
    [39, 126, 7.5, 28, 8.8],
    [-73, -22, 9.5, 24, 10.4],
    [74, -38, 8.5, 27, 12.1],
    [-30, -58, 4.2, 13, 13.7],
    [33, 76, 4.8, 15, 15.3],
    /* Twin crags behind the cantilever tower: the tie-back anchors bolt into these. */
    [36, -9.5, 5.5, 44, 17.9],
    [36, 9.5, 5.5, 44, 19.3],
  ];
  for (const [x, z, r, h, seed] of spires) {
    buildSpire(positions, normals, tints, indices, x, z, r, h, seed);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    tints: new Float32Array(tints),
    indices: new Uint32Array(indices),
  };
}

export function buildWaterMesh() {
  const nx = 30;
  const nz = 280;
  const minZ = WORLD_BOUNDS.minZ;
  const maxZ = WORLD_BOUNDS.maxZ;
  const dz = (maxZ - minZ) / nz;
  const positions = [];
  const indices = [];

  for (let iz = 0; iz <= nz; iz++) {
    const z = minZ + iz * dz;
    const cx = canyonCenter(z);
    for (let ix = 0; ix <= nx; ix++) {
      const localX = -RIVER_HALF_WIDTH + (ix / nx) * RIVER_HALF_WIDTH * 2;
      positions.push(cx + localX, WATER_Y, z);
    }
  }

  const row = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
  };
}

export function buildScenery() {
  const bushes = [];
  const rocks = [];
  let seed = 9127;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 420 && bushes.length < 110; i++) {
    const x = (rand() * 2 - 1) * 72;
    const z = (rand() * 2 - 1) * 132;
    const ax = Math.abs(x - canyonCenter(z));
    if (ax < 23) continue;
    const y = canyonHeight(x, z);
    if (y < 6.2) continue;
    const n = terrainNormal(x, z, 0.8);
    if (n[1] < 0.82) continue;
    const r = 0.22 + rand() * 0.48;
    bushes.push({
      x, y: y + r * 0.35, z,
      sx: r * (1.4 + rand() * 1.2),
      sy: r * (0.7 + rand() * 0.6),
      sz: r * (1.4 + rand() * 1.2),
      color: [0.16 + rand() * 0.08, 0.22 + rand() * 0.1, 0.12 + rand() * 0.06],
      rot: rand() * Math.PI * 2,
    });
  }

  for (let i = 0; i < 160 && rocks.length < 42; i++) {
    const x = (rand() * 2 - 1) * 70;
    const z = (rand() * 2 - 1) * 130;
    const ax = Math.abs(x - canyonCenter(z));
    if (ax < 20) continue;
    const y = canyonHeight(x, z);
    if (y < 5.5) continue;
    const n = terrainNormal(x, z, 0.8);
    if (n[1] < 0.72) continue;
    const r = 0.35 + rand() * 1.1;
    rocks.push({
      x, y: y + r * 0.25, z,
      sx: r * (1.0 + rand() * 0.9),
      sy: r * (0.55 + rand() * 0.55),
      sz: r * (1.0 + rand() * 0.9),
      color: [0.34 + rand() * 0.12, 0.27 + rand() * 0.1, 0.2 + rand() * 0.08],
      rot: rand() * Math.PI * 2,
    });
  }

  return { bushes, rocks };
}
