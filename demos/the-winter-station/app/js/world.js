/** Procedural Winter Station diorama: village front, hidden railway hall at the back. */

import { hash21, lerp } from "./math.js";
import {
  MeshBuilder,
  addBox,
  addCone,
  addCylinder,
  addDisk,
  addPrismArch,
  addQuad,
  addRoof,
  addSphere,
  addTorus,
} from "./geo.js";

export const GROUND_Y = 0.30;
export const BASE_RADIUS = 4.08;
export const HALL = {
  minX: -2.05,
  maxX: 2.05,
  minY: 0.26,
  maxY: 2.45,
  minZ: -3.05,
  maxZ: -1.28,
};

const WALNUT = [0.28, 0.16, 0.09];
const WALNUT_DARK = [0.18, 0.10, 0.06];
const BRASS = [0.78, 0.60, 0.26];
const SNOW = [0.90, 0.93, 0.97];
const SNOW_SHADE = [0.78, 0.84, 0.92];
const LOG = [0.36, 0.22, 0.12];
const LOG_DARK = [0.26, 0.15, 0.08];
const ROOF_SNOW = [0.93, 0.95, 0.98];
const WINDOW = [1.0, 0.72, 0.32];
const WINDOW_EMI = [1.15, 0.62, 0.18];
const PINE = [0.10, 0.24, 0.14];
const PINE_SNOW = [0.86, 0.91, 0.95];
const STONE = [0.46, 0.42, 0.38];
const STONE_DARK = [0.32, 0.29, 0.26];
const BRICK = [0.62, 0.46, 0.22];
const IRON = [0.16, 0.38, 0.28];
const IRON_DARK = [0.10, 0.24, 0.18];
const ICE = [0.62, 0.78, 0.88];
const ZERO = [0, 0, 0];

function mountainHeight(x, z) {
  const ridge = Math.exp(-((z + 0.02) * (z + 0.02)) / 0.16);
  const peakA = 1.15 * Math.exp(-((x + 1.48) * (x + 1.48)) / 0.34);
  const peakB = 1.48 * Math.exp(-(x * x) / 0.26);
  const peakC = 1.18 * Math.exp(-((x - 1.55) * (x - 1.55)) / 0.32);
  const peakD = 0.82 * Math.exp(-((x + 2.52) * (x + 2.52)) / 0.22);
  const peakE = 0.86 * Math.exp(-((x - 2.46) * (x - 2.46)) / 0.22);
  const crag = 0.16 * Math.sin(x * 5.4 + z * 3.1) + 0.10 * Math.sin(x * 11.0 - z * 7.4);
  const wall = 2.18 + peakA + peakB + peakC + peakD + peakE + crag;
  const falloff = Math.max(0, 1 - Math.max(0, Math.abs(x) - 3.35) / 0.55);
  const backCliff = z < -0.55 ? 0.22 * Math.max(0, -0.55 - z) : 0;
  return GROUND_Y + ridge * wall * falloff + backCliff * falloff;
}

function addMountain(b) {
  const x0 = -3.55;
  const x1 = 3.55;
  const z0 = -1.05;
  const z1 = 0.92;
  const nx = 56;
  const nz = 28;
  const idx = [];
  for (let j = 0; j <= nz; j++) {
    const row = [];
    const z = lerp(z0, z1, j / nz);
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      const y = mountainHeight(x, z);
      const yx = mountainHeight(x + 0.06, z) - mountainHeight(x - 0.06, z);
      const yz = mountainHeight(x, z + 0.06) - mountainHeight(x, z - 0.06);
      let nxv = -yx;
      let nyv = 0.12;
      let nzv = -yz;
      const len = Math.hypot(nxv, nyv, nzv) || 1;
      nxv /= len;
      nyv /= len;
      nzv /= len;
      const snowLine = 1.28 + 0.16 * Math.sin(x * 2.2);
      const rock = [0.30 + 0.08 * hash21(i, j), 0.28 + 0.04 * hash21(j, i), 0.26];
      const snowAmt = Math.min(1, Math.max(0, (y - snowLine) / 0.38));
      const col = [
        lerp(rock[0], 0.94, snowAmt),
        lerp(rock[1], 0.96, snowAmt),
        lerp(rock[2], 0.99, snowAmt),
      ];
      row.push(b.vertex(x, y, z, nxv, nyv, nzv, col, ZERO, i / nx, j / nz));
    }
    idx.push(row);
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      b.quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i]);
    }
  }

  // Dark tunnel mouth aligned with the back platform tracks.
  addBox(b, -2.85, 0.78, -3.18, 0.78, 0.98, 0.78, STONE_DARK);
  addBox(b, -2.85, 0.74, -3.18, 0.52, 0.78, 0.82, [0.05, 0.045, 0.05]);
  addBox(b, -2.85, 1.30, -3.18, 0.92, 0.16, 0.90, STONE);
  addBox(b, -2.55, 0.95, -2.55, 0.55, 1.25, 0.70, [0.34, 0.32, 0.30]);
}

function addCabin(b, x, z, w, d, h, rotHint) {
  const y = GROUND_Y;
  addBox(b, x, y + h * 0.5, z, w, h, d, LOG);
  addBox(b, x, y + h * 0.18, z, w + 0.02, 0.05, d + 0.02, LOG_DARK);
  addBox(b, x, y + h * 0.50, z, w + 0.02, 0.05, d + 0.02, LOG_DARK);
  addRoof(b, x, y + h, z, w + 0.16, 0.38, d + 0.18, ROOF_SNOW);
  addBox(b, x + w * 0.28, y + h + 0.34, z - d * 0.12, 0.10, 0.28, 0.10, STONE_DARK);
  const face = rotHint >= 0 ? 1 : -1;
  addBox(b, x - w * 0.22, y + h * 0.52, z + face * (d * 0.5 + 0.01), 0.16, 0.18, 0.03, WINDOW, WINDOW_EMI);
  addBox(b, x + w * 0.22, y + h * 0.52, z + face * (d * 0.5 + 0.01), 0.16, 0.18, 0.03, WINDOW, WINDOW_EMI);
  addBox(b, x, y + 0.16, z + face * (d * 0.5 + 0.012), 0.14, 0.30, 0.03, [0.22, 0.12, 0.07]);
}

function addChapel(b, x, z) {
  const y = GROUND_Y;
  addBox(b, x, y + 0.42, z, 0.72, 0.84, 0.58, [0.55, 0.50, 0.44]);
  addRoof(b, x, y + 0.84, z, 0.86, 0.36, 0.70, ROOF_SNOW);
  addBox(b, x, y + 1.28, z, 0.22, 0.52, 0.22, [0.50, 0.46, 0.40]);
  addCone(b, x, y + 1.54, z, 0.18, 0.34, 8, ROOF_SNOW);
  addBox(b, x, y + 1.78, z, 0.03, 0.16, 0.03, BRASS, [0.25, 0.18, 0.05]);
  addBox(b, x, y + 1.84, z, 0.12, 0.03, 0.03, BRASS, [0.25, 0.18, 0.05]);
  addBox(b, x, y + 0.46, z + 0.30, 0.16, 0.22, 0.03, WINDOW, WINDOW_EMI);
  addBox(b, x - 0.20, y + 0.50, z + 0.30, 0.10, 0.16, 0.03, WINDOW, WINDOW_EMI);
  addBox(b, x + 0.20, y + 0.50, z + 0.30, 0.10, 0.16, 0.03, WINDOW, WINDOW_EMI);
}

function addPine(b, x, z, s) {
  const y = GROUND_Y;
  addCylinder(b, x, y + 0.16 * s, z, 0.045 * s, 0.32 * s, 7, [0.24, 0.14, 0.08]);
  addCone(b, x, y + 0.22 * s, z, 0.28 * s, 0.42 * s, 8, PINE);
  addCone(b, x, y + 0.46 * s, z, 0.22 * s, 0.38 * s, 8, PINE);
  addCone(b, x, y + 0.68 * s, z, 0.15 * s, 0.32 * s, 8, PINE);
  addCone(b, x, y + 0.40 * s, z, 0.20 * s, 0.10 * s, 8, PINE_SNOW);
  addCone(b, x, y + 0.64 * s, z, 0.14 * s, 0.08 * s, 8, PINE_SNOW);
}

function addLamp(b, x, z) {
  const y = GROUND_Y;
  addCylinder(b, x, y + 0.42, z, 0.025, 0.84, 8, [0.12, 0.12, 0.13]);
  addBox(b, x, y + 0.88, z, 0.12, 0.14, 0.12, [0.18, 0.16, 0.12]);
  addSphere(b, x, y + 0.88, z, 0.055, 6, 8, [1.0, 0.82, 0.42], [1.3, 0.85, 0.28]);
  addCone(b, x, y + 0.96, z, 0.09, 0.08, 8, [0.14, 0.13, 0.12]);
}

function addTreeLights(b, x, z) {
  const y = GROUND_Y;
  addCylinder(b, x, y + 0.18, z, 0.05, 0.36, 7, [0.22, 0.12, 0.07]);
  addCone(b, x, y + 0.22, z, 0.42, 0.55, 9, [0.08, 0.28, 0.12]);
  addCone(b, x, y + 0.58, z, 0.32, 0.48, 9, [0.09, 0.32, 0.14]);
  addCone(b, x, y + 0.90, z, 0.22, 0.42, 9, [0.10, 0.34, 0.15]);
  addSphere(b, x, y + 1.34, z, 0.05, 6, 8, [1.0, 0.84, 0.28], [1.2, 0.9, 0.2]);
  const colors = [
    [1.0, 0.25, 0.22],
    [1.0, 0.82, 0.22],
    [0.25, 0.85, 0.40],
    [0.35, 0.55, 1.0],
    [1.0, 0.45, 0.75],
  ];
  for (let i = 0; i < 22; i++) {
    const a = i * 2.399;
    const t = i / 22;
    const r = 0.34 * (1 - t * 0.72);
    const yy = y + 0.34 + t * 0.92;
    const c = colors[i % colors.length];
    addSphere(b, x + Math.cos(a) * r, yy, z + Math.sin(a) * r, 0.028, 5, 6, c, [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1]);
  }
}

function addPerson(b, x, y, z, coat, hat, tall) {
  const h = tall ? 1.0 : 0.86;
  addCylinder(b, x, y + 0.16 * h, z, 0.045 * h, 0.28 * h, 7, [0.12, 0.12, 0.14]);
  addCylinder(b, x, y + 0.40 * h, z, 0.09 * h, 0.32 * h, 8, coat);
  addSphere(b, x, y + 0.62 * h, z, 0.07 * h, 6, 8, [0.86, 0.70, 0.56]);
  addCylinder(b, x, y + 0.70 * h, z, 0.075 * h, 0.05 * h, 8, hat);
  addCylinder(b, x, y + 0.78 * h, z, 0.055 * h, 0.12 * h, 8, hat);
}

function addStation(b) {
  const y = GROUND_Y;
  const zFace = -2.48;
  const zBack = -1.58;

  // Platform and rails sit toward the back rim so the train reads in front of the hall.
  addBox(b, 0.15, y + 0.05, -2.78, 4.6, 0.10, 0.62, [0.42, 0.38, 0.34]);
  addBox(b, 0.15, y + 0.11, -2.78, 4.6, 0.03, 0.64, SNOW_SHADE);
  addBox(b, -0.15, y + 0.04, -3.12, 5.3, 0.04, 0.08, [0.18, 0.18, 0.19]);
  addBox(b, -0.15, y + 0.04, -3.28, 5.3, 0.04, 0.08, [0.18, 0.18, 0.19]);
  for (let i = -10; i <= 10; i++) {
    addBox(b, i * 0.24, y + 0.025, -3.20, 0.08, 0.03, 0.28, [0.28, 0.18, 0.10]);
  }

  // Open station shell: side wings, lintel, and roof leave the arch looking into the hall.
  const hallZ = (zFace + zBack) * 0.5;
  const hallD = Math.abs(zBack - zFace);
  addBox(b, -1.38, y + 0.88, hallZ, 0.82, 1.76, hallD, STONE);
  addBox(b, 1.38, y + 0.88, hallZ, 0.82, 1.76, hallD, STONE);
  addBox(b, 0, y + 1.68, hallZ, 1.95, 0.28, hallD, STONE);
  addBox(b, 0, y + 1.90, hallZ, 3.72, 0.14, hallD + 0.12, STONE_DARK);
  addBox(b, 0, y + 2.02, hallZ, 3.40, 0.10, hallD - 0.08, SNOW);
  addPrismArch(b, 0, y, zFace - 0.02, 2.05, 1.72, 0.22, 0.22, STONE, ZERO, 20);

  // Vaulted hall interior, visible through the arch.
  addBox(b, 0, y + 0.02, -2.04, 3.20, 0.04, 0.86, [0.48, 0.36, 0.22], [0.08, 0.05, 0.02]);
  addBox(b, -1.58, y + 0.86, -2.04, 0.10, 1.68, 0.86, BRICK, [0.10, 0.06, 0.02]);
  addBox(b, 1.58, y + 0.86, -2.04, 0.10, 1.68, 0.86, BRICK, [0.10, 0.06, 0.02]);
  addBox(b, 0, y + 0.86, zBack + 0.04, 3.20, 1.68, 0.08, BRICK, [0.12, 0.07, 0.02]);

  for (let i = 0; i < 6; i++) {
    const z = lerp(zFace + 0.18, zBack - 0.14, i / 5);
    addPrismArch(b, 0, y + 0.10, z, 1.48, 1.42, 0.08, 0.09, [0.18, 0.52, 0.34], [0.04, 0.12, 0.07], 16);
    addBox(b, -0.70, y + 0.68, z, 0.06, 1.05, 0.06, IRON);
    addBox(b, 0.70, y + 0.68, z, 0.06, 1.05, 0.06, IRON);
  }
  addBox(b, 0, y + 1.52, -2.04, 1.42, 0.06, 0.78, [0.20, 0.50, 0.32], [0.04, 0.10, 0.06]);

  // Chandeliers hang low enough to read through the arch.
  for (const x of [-0.38, 0.38]) {
    addCylinder(b, x, y + 1.38, -2.18, 0.014, 0.22, 6, BRASS);
    addSphere(b, x, y + 1.24, -2.18, 0.08, 6, 8, [1.0, 0.84, 0.45], [1.45, 0.95, 0.32]);
    addSphere(b, x - 0.11, y + 1.20, -2.18, 0.04, 5, 6, [1.0, 0.82, 0.40], [1.2, 0.8, 0.25]);
    addSphere(b, x + 0.11, y + 1.20, -2.18, 0.04, 5, 6, [1.0, 0.82, 0.40], [1.2, 0.8, 0.25]);
  }
  addBox(b, -0.42, y + 0.22, -2.10, 0.42, 0.08, 0.14, [0.28, 0.16, 0.09]);
  addBox(b, 0.42, y + 0.22, -2.10, 0.42, 0.08, 0.14, [0.28, 0.16, 0.09]);

  // Clock housing on the facade above the arch, facing the back camera (-Z).
  addBox(b, 0, y + 1.92, zFace - 0.06, 0.62, 0.62, 0.08, BRASS, [0.16, 0.10, 0.03]);
  addBox(b, 0, y + 1.92, zFace - 0.11, 0.52, 0.52, 0.03, [0.96, 0.93, 0.82], [0.28, 0.24, 0.12]);

  // Platform furniture
  addLamp(b, -1.55, -2.62);
  addLamp(b, 1.70, -2.62);
  addBox(b, -0.85, y + 0.20, -2.62, 0.55, 0.08, 0.16, [0.28, 0.16, 0.09]);
  addBox(b, -0.85, y + 0.30, -2.70, 0.55, 0.16, 0.04, [0.28, 0.16, 0.09]);
  addBox(b, 0.95, y + 0.20, -2.62, 0.55, 0.08, 0.16, [0.28, 0.16, 0.09]);
  addBox(b, 0.95, y + 0.30, -2.70, 0.55, 0.16, 0.04, [0.28, 0.16, 0.09]);
  addBox(b, -1.25, y + 0.20, -2.58, 0.18, 0.16, 0.12, [0.42, 0.22, 0.10]);
  addBox(b, -1.08, y + 0.18, -2.55, 0.14, 0.12, 0.10, [0.22, 0.28, 0.18]);
  addBox(b, 1.28, y + 0.19, -2.56, 0.16, 0.14, 0.11, [0.36, 0.18, 0.10]);

  addPerson(b, -0.55, y + 0.12, -2.58, [0.22, 0.24, 0.32], [0.10, 0.10, 0.12], true);
  addPerson(b, 0.42, y + 0.12, -2.55, [0.28, 0.18, 0.14], [0.08, 0.08, 0.09], true);
  addPerson(b, 1.15, y + 0.12, -2.60, [0.18, 0.22, 0.20], [0.12, 0.10, 0.08], false);

  // Tiny explorer in a red coat, holding a lantern, waiting on the platform.
  addPerson(b, -1.42, y + 0.12, -2.70, [0.72, 0.12, 0.10], [0.18, 0.10, 0.08], false);
  addCylinder(b, -1.32, y + 0.42, -2.70, 0.012, 0.16, 6, [0.2, 0.16, 0.1]);
  addSphere(b, -1.32, y + 0.52, -2.70, 0.04, 6, 8, [1.0, 0.78, 0.32], [1.4, 0.9, 0.25]);

  // Warm spill from the hall onto the snow.
  addDisk(b, 0, y + 0.015, -2.70, 1.15, 20, [0.55, 0.38, 0.18], [0.28, 0.16, 0.05], true);
}

function addVillage(b) {
  addCabin(b, -1.85, 1.55, 0.78, 0.58, 0.52, 1);
  addCabin(b, -0.85, 2.15, 0.70, 0.54, 0.48, 1);
  addCabin(b, 1.55, 1.85, 0.82, 0.60, 0.54, 1);
  addCabin(b, 2.25, 1.15, 0.64, 0.50, 0.46, -1);
  addCabin(b, -2.35, 0.85, 0.60, 0.48, 0.44, 1);
  addChapel(b, -1.55, 0.95);
  addTreeLights(b, 1.15, 1.35);

  addDisk(b, 0.15, GROUND_Y + 0.012, 1.55, 0.92, 28, ICE, [0.04, 0.08, 0.10], true);
  addTorus(b, 0.15, GROUND_Y + 0.02, 1.55, 0.92, 0.035, 28, 6, SNOW);

  addLamp(b, -0.55, 1.15);
  addLamp(b, 0.85, 1.05);
  addLamp(b, -2.05, 1.85);
  addLamp(b, 1.95, 2.15);
  addLamp(b, 0.15, 2.45);

  const pines = [
    [-2.7, 1.7, 1.05], [-2.9, 0.9, 0.9], [-2.4, 2.3, 0.85],
    [2.7, 1.9, 1.1], [2.9, 1.1, 0.92], [2.35, 2.45, 0.8],
    [-0.2, 2.75, 0.95], [0.7, 2.85, 0.78], [-1.1, 2.7, 0.82],
    [-3.05, 0.25, 1.0], [3.1, 0.35, 1.05], [1.9, 0.55, 0.7],
    [-1.9, 0.35, 0.72],
  ];
  for (const p of pines) addPine(b, p[0], p[1], p[2]);

  // Low snow drifts
  addSphere(b, -0.4, GROUND_Y + 0.04, 2.55, 0.28, 6, 8, SNOW);
  addSphere(b, 2.4, GROUND_Y + 0.03, 0.7, 0.22, 6, 8, SNOW);
  addSphere(b, -2.6, GROUND_Y + 0.03, 1.4, 0.24, 6, 8, SNOW);
}

export function buildStaticWorld() {
  const b = new MeshBuilder();

  addCylinder(b, 0, 0.11, 0, BASE_RADIUS, 0.22, 64, WALNUT);
  addCylinder(b, 0, 0.02, 0, BASE_RADIUS + 0.02, 0.05, 64, WALNUT_DARK);
  addTorus(b, 0, 0.23, 0, BASE_RADIUS - 0.02, 0.045, 64, 10, BRASS);
  addTorus(b, 0, 0.08, 0, BASE_RADIUS + 0.01, 0.028, 64, 8, BRASS);
  addDisk(b, 0, GROUND_Y, 0, BASE_RADIUS - 0.16, 64, SNOW, ZERO, true);

  addMountain(b);
  addVillage(b);
  addStation(b);

  // Standing brass nameplate on the front snow, plus a rim plaque.
  addBox(b, 0, 0.145, BASE_RADIUS + 0.03, 1.72, 0.20, 0.06, BRASS, [0.12, 0.08, 0.03]);
  addBox(b, 0, GROUND_Y + 0.28, 3.42, 1.70, 0.36, 0.06, BRASS, [0.14, 0.09, 0.03]);
  addBox(b, -0.78, GROUND_Y + 0.16, 3.42, 0.06, 0.32, 0.06, BRASS);
  addBox(b, 0.78, GROUND_Y + 0.16, 3.42, 0.06, 0.32, 0.06, BRASS);

  return b.pack();
}

export function buildUnitMeshes() {
  const box = new MeshBuilder();
  addBox(box, 0, 0, 0, 1, 1, 1, [1, 1, 1]);
  const cyl = new MeshBuilder();
  addCylinder(cyl, 0, 0, 0, 0.5, 1, 14, [1, 1, 1]);
  const sph = new MeshBuilder();
  addSphere(sph, 0, 0, 0, 0.5, 8, 10, [1, 1, 1]);
  const cone = new MeshBuilder();
  addCone(cone, 0, -0.5, 0, 0.5, 1, 10, [1, 1, 1]);
  return {
    box: box.pack(),
    cyl: cyl.pack(),
    sph: sph.pack(),
    cone: cone.pack(),
  };
}

export function inHall(x, y, z) {
  return x > HALL.minX && x < HALL.maxX && y > HALL.minY && y < HALL.maxY && z > HALL.minZ && z < HALL.maxZ;
}

export function clockAnchor() {
  return { x: 0, y: GROUND_Y + 1.92, z: -2.62, radius: 0.255 };
}

export function nameplateAnchor() {
  return { x: 0, y: GROUND_Y + 0.28, z: 3.46, w: 1.62, h: 0.30 };
}
