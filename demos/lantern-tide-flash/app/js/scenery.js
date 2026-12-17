// Procedural canal scenery: receding rows of dark tiled-roof houses on both
// banks, low flooded boathouses framing the foreground, a stone arch bridge
// in the distance, lit windows, mooring posts, and the tiny skiff with its
// lantern. All geometry is generated, no assets.
//
// World layout: canal runs along Z (into the distance), water at y=0,
// banks at x = -11 (left) and x = +11 (right). Camera looks down -Z.

import { rng } from './glutil.js';

const WALL_A = [0.020, 0.028, 0.050];
const WALL_B = [0.030, 0.038, 0.064];
const ROOF = [0.011, 0.015, 0.028];
const STONE = [0.028, 0.036, 0.055];
const DARK = [0.006, 0.008, 0.015];
const SKIFF_COL = [0.010, 0.012, 0.020];
const PERSON_COL = [0.004, 0.005, 0.010];

class MeshBuilder {
  constructor() {
    this.data = [];
  }
  tri(a, b, c, col, flag) {
    this.data.push(...a, ...col, flag, ...b, ...col, flag, ...c, ...col, flag);
  }
  quad(a, b, c, d, col, flag) {
    this.tri(a, b, c, col, flag);
    this.tri(a, c, d, col, flag);
  }
  box(x0, y0, z0, x1, y1, z1, col, flag, skipBottom = true) {
    // +Z face
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, flag);
    // -Z face
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, flag);
    // +X face
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, flag);
    // -X face
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, flag);
    // top
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, flag);
    if (!skipBottom) {
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, flag);
    }
  }
  // Oriented box: local min/max corners mapped through a transform function.
  obox(T, x0, y0, z0, x1, y1, z1, col, flag) {
    const c = (x, y, z) => T(x, y, z);
    const p000 = c(x0, y0, z0), p100 = c(x1, y0, z0), p110 = c(x1, y1, z0), p010 = c(x0, y1, z0);
    const p001 = c(x0, y0, z1), p101 = c(x1, y0, z1), p111 = c(x1, y1, z1), p011 = c(x0, y1, z1);
    this.quad(p001, p101, p111, p011, col, flag); // +Z
    this.quad(p100, p000, p010, p110, col, flag); // -Z
    this.quad(p101, p100, p110, p111, col, flag); // +X
    this.quad(p000, p001, p011, p010, col, flag); // -X
    this.quad(p011, p111, p110, p010, col, flag); // top
    this.quad(p000, p100, p101, p001, col, flag); // bottom
  }
  result() {
    return new Float32Array(this.data);
  }
}

// One canal house on the left (side=-1) or right (side=+1) bank.
// Facade plane at x = side*11, house extends away from the canal.
function addHouse(mb, windows, rand, side, z0, z1, h, depth, opts = {}) {
  const fx = side * 11;               // facade x
  const bx = side * (11 + depth);     // back x
  const wall = rand() < 0.5 ? WALL_A : WALL_B;
  const y0 = opts.y0 || 0;
  const rh = 0.9 + rand() * 1.1;      // roof height
  const ridgeX = side * (11 + depth * 0.5);

  // facade (canal-facing wall)
  mb.quad([fx, y0, z1], [fx, y0, z0], [fx, y0 + h, z0], [fx, y0 + h, z1], wall, 0);
  // gable triangle on the facade top (ridge along Z)
  mb.tri([fx, y0 + h, z0], [fx, y0 + h, z1], [fx, y0 + h + rh, (z0 + z1) / 2], wall, 0);
  // canal-side roof slope (ridge -> facade eave)
  mb.quad(
    [ridgeX, y0 + h + rh, z0], [ridgeX, y0 + h + rh, z1],
    [fx, y0 + h, z1], [fx, y0 + h, z0], ROOF, 1,
  );
  // back roof slope
  mb.quad(
    [bx, y0 + h, z0], [bx, y0 + h, z1],
    [ridgeX, y0 + h + rh, z1], [ridgeX, y0 + h + rh, z0], ROOF, 1,
  );
  // near gable end wall (+Z)
  mb.tri([fx, y0 + h, z1], [bx, y0 + h, z1], [ridgeX, y0 + h + rh, z1], wall, 0);
  mb.quad([fx, y0, z1], [bx, y0, z1], [bx, y0 + h, z1], [fx, y0 + h, z1], wall, 0);
  if (!opts.noWindows && rand() < 0.5) {
    const k = 0.4 + rand() * 0.5;
    windows.push((fx + bx) / 2, y0 + h * 0.55, z1 + 0.05, 0.28, 0.40,
      1.0 * k, 0.66 * k, 0.34 * k, rand());
  }
  // chimney
  if (rand() < 0.45) {
    const cz = z0 + (z1 - z0) * (0.25 + rand() * 0.5);
    const cx = ridgeX + side * (rand() - 0.5) * depth * 0.4;
    mb.box(cx - 0.16, y0 + h + rh * 0.4, cz - 0.16, cx + 0.16, y0 + h + rh + 0.55, cz + 0.16, WALL_A, 0);
  }

  // lit windows on the canal facade
  if (!opts.noWindows) {
    const cols = Math.max(1, Math.floor((z1 - z0) / 1.25));
    const rows = Math.max(1, Math.floor((h - 0.6) / 1.35));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() > (opts.litP !== undefined ? opts.litP : 0.20)) continue;
        const wz = z0 + (c + 0.5) * ((z1 - z0) / cols);
        const wy = y0 + 0.9 + r * 1.35;
        if (wy > y0 + h - 0.4) continue;
        const warm = rand();
        const col = warm < 0.75
          ? [1.0, 0.66, 0.34]
          : [1.0, 0.80, 0.52];
        const k = 0.45 + rand() * 0.65;
        windows.push(
          fx - side * 0.06, wy, wz,
          0.30, 0.44,
          col[0] * k, col[1] * k, col[2] * k,
          rand(),
        );
      }
    }
  }
}

export function buildScenery(seed) {
  const rand = rng(seed);
  const mb = new MeshBuilder();
  const near = new MeshBuilder();
  const windows = [];

  // ---- receding house rows on both banks ----
  for (const side of [-1, 1]) {
    let z = 8.5;
    while (z > -78) {
      const len = 3.2 + rand() * 3.4;
      const h = 3.0 + rand() * 3.8;
      const depth = 3.5 + rand() * 2.5;
      addHouse(mb, windows, rand, side, z - len, z, h, depth);
      z -= len + 0.15 + rand() * 0.5;
    }
  }

  // ---- distant cross row closing the vista ----
  for (let x = -46; x < 46; x += 4 + rand() * 4) {
    const w = 3.5 + rand() * 3.5;
    const h = 2.5 + rand() * 2.5;
    const zF = -92 - rand() * 3;
    const zB = zF - 4;
    mb.box(x, 0, zB, x + w, h, zF, WALL_A, 0);
    // gable roof, ridge along X
    const zR = (zF + zB) / 2;
    mb.quad([x - 0.3, h, zF], [x + w + 0.3, h, zF], [x + w + 0.3, h + 1.3, zR], [x - 0.3, h + 1.3, zR], ROOF, 1);
    mb.quad([x + w + 0.3, h, zB], [x - 0.3, h, zB], [x - 0.3, h + 1.3, zR], [x + w + 0.3, h + 1.3, zR], ROOF, 1);
    mb.tri([x, h, zF], [x, h, zB], [x, h + 1.3, zR], WALL_A, 0);
    mb.tri([x + w, h, zB], [x + w, h, zF], [x + w, h + 1.3, zR], WALL_A, 0);
    if (rand() < 0.3) {
      const k = 0.4 + rand() * 0.5;
      windows.push(x + w * 0.5, 1.6 + rand() * (h - 2), zF + 0.05, 0.3, 0.42,
        1.0 * k, 0.66 * k, 0.34 * k, rand());
    }
  }

  // ---- stone arch bridge in the distance (spans the canal at z=-28) ----
  {
    const zC = -24;
    const zF = zC + 0.9;   // front face (towards camera)
    const zB = zC - 0.9;
    const rIn = 3.8, rOut = 4.75;
    const deckY = 5.2;
    const SEG = 20;
    // arch ring (front and back faces + intrados)
    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * Math.PI;
      const a1 = ((i + 1) / SEG) * Math.PI;
      const p = (r, a, z) => [Math.cos(a) * r, 0.15 + Math.sin(a) * r, z];
      // front face ring quad
      mb.quad(p(rIn, a0, zF), p(rIn, a1, zF), p(rOut, a1, zF), p(rOut, a0, zF), STONE, 2);
      // back face ring quad
      mb.quad(p(rOut, a0, zB), p(rOut, a1, zB), p(rIn, a1, zB), p(rIn, a0, zB), STONE, 2);
      // intrados (inner curve surface)
      mb.quad(p(rIn, a0, zB), p(rIn, a1, zB), p(rIn, a1, zF), p(rIn, a0, zF), STONE, 2);
      // spandrel wall above the arch up to the deck (front)
      const top0 = [Math.cos(a0) * rOut, deckY, zF];
      const top1 = [Math.cos(a1) * rOut, deckY, zF];
      mb.quad(p(rOut, a0, zF), p(rOut, a1, zF), top1, top0, STONE, 2);
    }
    // spandrel sides beyond the arch springing
    for (const sx of [-1, 1]) {
      mb.quad([sx * rOut, 0.15, zF], [sx * 11.6, 0.15, zF], [sx * 11.6, deckY, zF], [sx * rOut, deckY, zF], STONE, 2);
      mb.quad([sx * 11.6, 0.15, zB], [sx * rOut, 0.15, zB], [sx * rOut, deckY, zB], [sx * 11.6, deckY, zB], STONE, 2);
    }
    // deck slab and parapets
    mb.box(-12, deckY, zB, 12, deckY + 0.35, zF, STONE, 2);
    mb.box(-12, deckY + 0.35, zF - 0.25, 12, deckY + 0.95, zF, STONE, 2);
    mb.box(-12, deckY + 0.35, zB, 12, deckY + 0.95, zB + 0.25, STONE, 2);
    // lit windows set into the spandrel wall
    windows.push(-6.4, deckY - 0.9, zF + 0.06, 0.30, 0.44, 1.0 * 0.85, 0.68 * 0.85, 0.36 * 0.85, rand());
    windows.push(6.8, deckY - 0.9, zF + 0.06, 0.30, 0.44, 1.0 * 0.55, 0.64 * 0.55, 0.32 * 0.55, rand());
    // pier bases in the water
    for (const sx of [-1, 1]) {
      mb.box(sx * 11 - 0.7, 0, zB - 0.4, sx * 11 + 0.7, 1.2, zF + 0.4, STONE, 2);
    }
  }

  // ---- low flooded boathouses framing the foreground corners ----
  // (near mesh: drawn after the whale so they occlude correctly)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x0 = side * (5.5 + i * 2.6 + rand() * 1.2);
      const x1 = x0 + side * (2.0 + rand() * 1.6);
      const z0 = 12.5 + rand() * 4.5;
      const z1 = z0 + 2.2 + rand() * 1.8;
      const h = 1.7 + rand() * 1.5;
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
      near.box(xa, 0, z0, xb, h, z1, DARK, 0);
      // single-slope roof towards the canal
      const ridgeX = side < 0 ? xb : xa;
      const eaveX = side < 0 ? xa : xb;
      near.quad([ridgeX, h + 0.7, z0], [ridgeX, h + 0.7, z1], [eaveX, h, z1], [eaveX, h, z0], ROOF, 1);
      near.tri([xa, h, z1], [xb, h, z1], [ridgeX, h + 0.7, z1], DARK, 0);
      if (rand() < 0.7) {
        const k = 0.35 + rand() * 0.4;
        windows.push((xa + xb) / 2, h * 0.55, z1 + 0.03, 0.26, 0.36,
          1.0 * k, 0.62 * k, 0.30 * k, rand());
      }
    }
  }

  // ---- mooring posts along both banks ----
  for (const side of [-1, 1]) {
    for (let z = 6; z > -60; z -= 7 + rand() * 5) {
      const x = side * (10.2 + rand() * 0.5);
      mb.box(x - 0.09, 0, z - 0.09, x + 0.09, 1.1 + rand() * 0.5, z + 0.09, DARK, 0);
    }
  }

  const banks = mb.result();
  const nearBanks = near.result();

  // ---- the skiff with a standing figure and a pole lantern ----
  const sb = new MeshBuilder();
  const sx = 5.5, sz = 9.0, yaw = 0.55;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const T = (lx, ly, lz) => [sx + lx * cs - lz * sn, ly, sz + lx * sn + lz * cs];
  // hull: length 2.6 (local x), beam 0.95 (local z), freeboard 0.5
  const hb = 0.48, hl = 1.3, hw = 0.48;
  // bottom
  sb.quad(T(-hl, 0.06, -hw * 0.6), T(hl, 0.06, -hw * 0.6), T(hl, 0.06, hw * 0.6), T(-hl, 0.06, hw * 0.6), SKIFF_COL, 0);
  // sides
  sb.quad(T(-hl, 0.06, hw * 0.6), T(hl, 0.06, hw * 0.6), T(hl * 0.72, hb, hw), T(-hl, hb, hw), SKIFF_COL, 0);
  sb.quad(T(hl, 0.06, -hw * 0.6), T(-hl, 0.06, -hw * 0.6), T(-hl, hb, -hw), T(hl * 0.72, hb, -hw), SKIFF_COL, 0);
  // bow (pointed, +x local)
  sb.tri(T(hl, 0.06, -hw * 0.6), T(hl, 0.06, hw * 0.6), T(hl + 0.55, hb * 0.85, 0), SKIFF_COL, 0);
  sb.tri(T(hl, 0.06, hw * 0.6), T(hl * 0.72, hb, hw), T(hl + 0.55, hb * 0.85, 0), SKIFF_COL, 0);
  sb.tri(T(hl, 0.06, -hw * 0.6), T(hl + 0.55, hb * 0.85, 0), T(hl * 0.72, hb, -hw), SKIFF_COL, 0);
  // stern
  sb.quad(T(-hl, 0.06, -hw * 0.6), T(-hl, 0.06, hw * 0.6), T(-hl, hb, hw), T(-hl, hb, -hw), SKIFF_COL, 0);
  // inner floor rim
  sb.quad(T(-hl, hb, -hw), T(-hl, hb, hw), T(hl * 0.72, hb, hw), T(hl * 0.72, hb, -hw), [0.02, 0.024, 0.036], 0);
  // standing figure near the stern
  const px = -0.55, pz = 0.05;
  sb.obox(T, px - 0.09, hb, pz - 0.07, px + 0.09, hb + 0.52, pz + 0.07, PERSON_COL, 0); // legs
  sb.obox(T, px - 0.15, hb + 0.52, pz - 0.10, px + 0.15, hb + 1.02, pz + 0.10, PERSON_COL, 0); // torso
  sb.obox(T, px - 0.085, hb + 1.02, pz - 0.085, px + 0.085, hb + 1.20, pz + 0.085, PERSON_COL, 0); // head
  // arm raised towards the pole
  sb.obox(T, px + 0.10, hb + 0.85, pz - 0.05, px + 0.62, hb + 0.98, pz + 0.05, PERSON_COL, 0);
  // pole at the bow with the lantern
  sb.obox(T, 0.95, hb, -0.03, 1.01, hb + 2.15, 0.03, SKIFF_COL, 0);
  // oar trailing in the water
  sb.obox(T, -2.1, 0.05, 0.55, -0.9, 0.12, 0.68, SKIFF_COL, 0);
  const skiff = sb.result();

  // skiff lantern (drawn with the window glows so it reflects in the water)
  const lanternPos = T(0.98, hb + 2.05, 0);
  windows.push(lanternPos[0], lanternPos[1], lanternPos[2], 0.30, 0.30,
    1.0 * 1.3, 0.72 * 1.3, 0.40 * 1.3, rand());

  if (windows.length % 9 !== 0) {
    throw new Error(`window instance stride misaligned: ${windows.length} floats`);
  }

  return {
    banks,
    banksVerts: banks.length / 7,
    nearBanks,
    nearVerts: nearBanks.length / 7,
    skiff,
    skiffVerts: skiff.length / 7,
    windows: new Float32Array(windows),
    windowCount: windows.length / 9,
    skiffLantern: lanternPos,
  };
}
