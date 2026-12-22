/**
 * Procedural flooded old canal architecture, stone arch bridge, layered clay roofs,
 * lit windows, wooden mooring pilings, willow branches, and ferryman skiff.
 */

import { mulberry32, clamp } from './math.js';

/**
 * Material tags:
 *   0 = weathered canal stone / masonry
 *   1 = dark timber / eaves / pilings / boat wood
 *   2 = clay roof tiles (ridged in fragment shader)
 *   3 = plaster / stucco wall facades
 *   4 = warm glowing paper/casement window
 *   5 = dark foliage / willow branches / cloak
 */

class MeshBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.col = [];
    this.mat = [];
    this.idx = [];
  }

  vertexCount() {
    return this.pos.length / 3;
  }

  addVert(x, y, z, nx, ny, nz, u, v, r, g, b, m) {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    this.uv.push(u, v);
    this.col.push(r, g, b);
    this.mat.push(m);
    return id;
  }

  addQuad(p0, p1, p2, p3, color, mat, uScale = 1, vScale = 1, uvOverride = null) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const u0 = uvOverride ? uvOverride[0] : 0;
    const v0 = uvOverride ? uvOverride[1] : 0;
    const u1 = uvOverride ? uvOverride[2] : uScale;
    const v1 = uvOverride ? uvOverride[3] : vScale;

    const i0 = this.addVert(p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, color[0], color[1], color[2], mat);
    const i1 = this.addVert(p1[0], p1[1], p1[2], nx, ny, nz, u1, v0, color[0], color[1], color[2], mat);
    const i2 = this.addVert(p2[0], p2[1], p2[2], nx, ny, nz, u1, v1, color[0], color[1], color[2], mat);
    const i3 = this.addVert(p3[0], p3[1], p3[2], nx, ny, nz, u0, v1, color[0], color[1], color[2], mat);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }

  addTri(p0, p1, p2, color, mat, u0 = 0, v0 = 0, u1 = 1, v1 = 0, u2 = 0.5, v2 = 1) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const i0 = this.addVert(p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, color[0], color[1], color[2], mat);
    const i1 = this.addVert(p1[0], p1[1], p1[2], nx, ny, nz, u1, v1, color[0], color[1], color[2], mat);
    const i2 = this.addVert(p2[0], p2[1], p2[2], nx, ny, nz, u2, v2, color[0], color[1], color[2], mat);
    this.idx.push(i0, i1, i2);
  }

  addBox(cx, cy, cz, sx, sy, sz, color, mat, tileScale = 1) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    // +Z
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, mat, sx * tileScale, sy * tileScale);
    // -Z
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, mat, sx * tileScale, sy * tileScale);
    // +X
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, mat, sz * tileScale, sy * tileScale);
    // -X
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, mat, sz * tileScale, sy * tileScale);
    // +Y
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, mat, sx * tileScale, sz * tileScale);
    // -Y
    this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, mat, sx * tileScale, sz * tileScale);
  }

  addCylinder(x0, y0, z0, x1, y1, z1, r0, r1, segs, color, mat, cap = true) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 1e-6;
    const ax = dx / len, ay = dy / len, az = dz / len;
    const refX = Math.abs(ay) > 0.9 ? 1 : 0;
    const refY = Math.abs(ay) > 0.9 ? 0 : 1;
    const refZ = 0;
    let ux = ay * refZ - az * refY;
    let uy = az * refX - ax * refZ;
    let uz = ax * refY - ay * refX;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ay * uz - az * uy;
    const vy = az * ux - ax * uz;
    const vz = ax * uy - ay * ux;

    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ux * ca + vx * sa;
      const ny = uy * ca + vy * sa;
      const nz = uz * ca + vz * sa;
      ring0.push(this.addVert(x0 + nx * r0, y0 + ny * r0, z0 + nz * r0, nx, ny, nz, i / segs, 0, color[0], color[1], color[2], mat));
      ring1.push(this.addVert(x1 + nx * r1, y1 + ny * r1, z1 + nz * r1, nx, ny, nz, i / segs, len, color[0], color[1], color[2], mat));
    }
    for (let i = 0; i < segs; i++) {
      this.idx.push(ring0[i], ring0[i + 1], ring1[i + 1], ring0[i], ring1[i + 1], ring1[i]);
    }
    if (cap) {
      const cTop = this.addVert(x1, y1, z1, ax, ay, az, 0.5, 0.5, color[0], color[1], color[2], mat);
      for (let i = 0; i < segs; i++) {
        this.idx.push(cTop, ring1[i], ring1[i + 1]);
      }
    }
  }

  /**
   * Curved tiled pitched roof with subtle overhanging eaves and upturned corners.
   */
  addCurvedRoof(cx, baseY, cz, widthX, depthZ, ridgeH, eaveDrop, ridgeAlongZ, color, tileColor) {
    const overhang = 0.65;
    const hx = widthX * 0.5 + overhang;
    const hz = depthZ * 0.5 + overhang;
    const steps = 6;
    const segLen = 5;

    if (ridgeAlongZ) {
      for (let side of [-1, 1]) {
        for (let iz = 0; iz < segLen; iz++) {
          const z0 = cz - hz + (iz / segLen) * (2 * hz);
          const z1 = cz - hz + ((iz + 1) / segLen) * (2 * hz);
          const tz0 = Math.abs((iz / segLen) * 2 - 1);
          const tz1 = Math.abs(((iz + 1) / segLen) * 2 - 1);
          const liftZ0 = Math.pow(tz0, 2.5) * 0.34;
          const liftZ1 = Math.pow(tz1, 2.5) * 0.34;

          for (let is = 0; is < steps; is++) {
            const u0 = is / steps;
            const u1 = (is + 1) / steps;
            // Concave curve swooping out to gentle upturned eave
            const sag0 = Math.pow(1 - u0, 1.48) * ridgeH - Math.pow(u0, 2.2) * eaveDrop;
            const sag1 = Math.pow(1 - u1, 1.48) * ridgeH - Math.pow(u1, 2.2) * eaveDrop;
            const x0 = cx + side * u0 * hx;
            const x1 = cx + side * u1 * hx;
            const y00 = baseY + sag0 + u0 * liftZ0;
            const y01 = baseY + sag0 + u0 * liftZ1;
            const y10 = baseY + sag1 + u1 * liftZ0;
            const y11 = baseY + sag1 + u1 * liftZ1;

            const p0 = [x0, y00, z0];
            const p1 = [x1, y10, z0];
            const p2 = [x1, y11, z1];
            const p3 = [x0, y01, z1];
            if (side > 0) {
              this.addQuad(p0, p3, p2, p1, tileColor, 2, 1.2, 1.2, [iz * 0.8, u0 * 2.5, (iz + 1) * 0.8, u1 * 2.5]);
            } else {
              this.addQuad(p0, p1, p2, p3, tileColor, 2, 1.2, 1.2, [iz * 0.8, u0 * 2.5, (iz + 1) * 0.8, u1 * 2.5]);
            }
          }
        }
      }
      // Roof underside fascia / ridge cap
      this.addBox(cx, baseY + ridgeH + 0.08, cz, 0.24, 0.22, depthZ + overhang * 2.15, color, 1, 0.5);
      // Gable end triangles
      for (let zSide of [-1, 1]) {
        const gz = cz + zSide * (depthZ * 0.5);
        const pL = [cx - widthX * 0.5, baseY + 0.02, gz];
        const pR = [cx + widthX * 0.5, baseY + 0.02, gz];
        const pT = [cx, baseY + ridgeH, gz];
        if (zSide > 0) {
          this.addTri(pL, pR, pT, color, 1);
        } else {
          this.addTri(pR, pL, pT, color, 1);
        }
      }
    } else {
      for (let side of [-1, 1]) {
        for (let ix = 0; ix < segLen; ix++) {
          const x0 = cx - hx + (ix / segLen) * (2 * hx);
          const x1 = cx - hx + ((ix + 1) / segLen) * (2 * hx);
          const tx0 = Math.abs((ix / segLen) * 2 - 1);
          const tx1 = Math.abs(((ix + 1) / segLen) * 2 - 1);
          const liftX0 = Math.pow(tx0, 2.5) * 0.32;
          const liftX1 = Math.pow(tx1, 2.5) * 0.32;

          for (let is = 0; is < steps; is++) {
            const u0 = is / steps;
            const u1 = (is + 1) / steps;
            const sag0 = Math.pow(1 - u0, 1.48) * ridgeH - Math.pow(u0, 2.2) * eaveDrop;
            const sag1 = Math.pow(1 - u1, 1.48) * ridgeH - Math.pow(u1, 2.2) * eaveDrop;
            const z0 = cz + side * u0 * hz;
            const z1 = cz + side * u1 * hz;
            const p0 = [x0, baseY + sag0 + u0 * liftX0, z0];
            const p1 = [x1, baseY + sag0 + u0 * liftX1, z0];
            const p2 = [x1, baseY + sag1 + u1 * liftX1, z1];
            const p3 = [x0, baseY + sag1 + u1 * liftX0, z1];
            if (side > 0) {
              this.addQuad(p0, p1, p2, p3, tileColor, 2, 1.2, 1.2, [ix * 0.8, u0 * 2.5, (ix + 1) * 0.8, u1 * 2.5]);
            } else {
              this.addQuad(p0, p3, p2, p1, tileColor, 2, 1.2, 1.2, [ix * 0.8, u0 * 2.5, (ix + 1) * 0.8, u1 * 2.5]);
            }
          }
        }
      }
      this.addBox(cx, baseY + ridgeH + 0.08, cz, widthX + overhang * 2.15, 0.22, 0.24, color, 1, 0.5);
      for (let xSide of [-1, 1]) {
        const gx = cx + xSide * (widthX * 0.5);
        const pL = [gx, baseY + 0.02, cz - depthZ * 0.5];
        const pR = [gx, baseY + 0.02, cz + depthZ * 0.5];
        const pT = [gx, baseY + ridgeH, cz];
        if (xSide > 0) {
          this.addTri(pR, pL, pT, color, 1);
        } else {
          this.addTri(pL, pR, pT, color, 1);
        }
      }
    }
  }

  toArrays() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      uvs: new Float32Array(this.uv),
      colors: new Float32Array(this.col),
      materials: new Float32Array(this.mat),
      indices: new Uint32Array(this.idx),
    };
  }
}

/**
 * Adds a gracefully curving old-canal townhouse with stone base, timber framing,
 * optional overhanging upper story, curved clay tiled roof, and curated warm windows.
 */
function addCanalHouse(mb, cfg, windowLights, eavesLanterns, rand) {
  const {
    cx, cz, baseY, widthX, depthZ, floors, faceSide,
    hasBalcony = false, ridgeAlongZ = true, litWindows = [],
    eaveLantern = false, upperOverhang = 0.28,
  } = cfg;

  const stoneCol = [0.16, 0.20, 0.28];
  const timberCol = [0.11, 0.13, 0.19];
  const plasterCol = [0.18 + rand() * 0.04, 0.22 + rand() * 0.04, 0.30 + rand() * 0.05];
  const roofCol = [0.09 + rand() * 0.02, 0.13 + rand() * 0.03, 0.22 + rand() * 0.03];
  const warmWinCol = [1.0, 0.66, 0.30];

  const floorH = 2.15 + rand() * 0.35;
  let y = baseY;

  for (let f = 0; f < floors; f++) {
    const fW = f === 0 ? widthX : widthX + (faceSide !== 0 ? upperOverhang : 0);
    const fD = depthZ + (f > 0 ? 0.15 : 0);
    const fx = cx + (f > 0 ? faceSide * upperOverhang * 0.5 : 0);
    const mat = f === 0 ? 0 : 3;
    const col = f === 0 ? stoneCol : plasterCol;

    mb.addBox(fx, y + floorH * 0.5, cz, fW, floorH, fD, col, mat, 0.55);

    // Timber belt course & corner vertical posts framing each canal facade
    mb.addBox(fx, y + floorH, cz, fW + 0.18, 0.14, fD + 0.18, timberCol, 1, 0.6);
    if (faceSide !== 0) {
      const pxF = fx + faceSide * (fW * 0.5 + 0.04);
      for (const sz of [-0.46, -0.15, 0.15, 0.46]) {
        mb.addBox(pxF, y + floorH * 0.5, cz + fD * sz, 0.08, floorH, 0.11, timberCol, 1, 0.5);
      }
    }

    // Subtle mid-tier skirt eave between stories
    if (f === 0 && floors >= 2 && faceSide !== 0) {
      const eaveX = fx + faceSide * (fW * 0.5 + 0.38);
      mb.addBox(eaveX, y + floorH - 0.12, cz, 0.85, 0.12, fD + 0.3, roofCol, 2, 1.4);
    }

    // Optional projecting timber balcony railing facing canal
    if (hasBalcony && f === 1 && faceSide !== 0) {
      const bx = fx + faceSide * (fW * 0.5 + 0.36);
      mb.addBox(bx, y + 0.08, cz, 0.72, 0.12, fD * 0.62, timberCol, 1, 0.5);
      const railX = fx + faceSide * (fW * 0.5 + 0.68);
      mb.addBox(railX, y + 0.62, cz, 0.09, 0.09, fD * 0.62, timberCol, 1, 0.5);
      for (let k = -2; k <= 2; k++) {
        mb.addBox(railX, y + 0.34, cz + k * (fD * 0.12), 0.06, 0.52, 0.06, timberCol, 1, 0.5);
      }
    }

    // Curated lit windows facing the canal (faceSide = +1 faces +X, -1 faces -X)
    if (faceSide !== 0) {
      const wx = fx + faceSide * (fW * 0.5 + 0.04);
      const winList = litWindows.filter((w) => w.floor === f);
      for (const w of winList) {
        const wz = cz + w.offsetZ;
        const wy = y + floorH * 0.52;
        const wSpan = w.w || 0.92;
        const hSpan = w.h || 1.05;
        const tint = w.tint || warmWinCol;
        const p0 = [wx, wy - hSpan * 0.5, wz - wSpan * 0.5];
        const p1 = [wx, wy - hSpan * 0.5, wz + wSpan * 0.5];
        const p2 = [wx, wy + hSpan * 0.5, wz + wSpan * 0.5];
        const p3 = [wx, wy + hSpan * 0.5, wz - wSpan * 0.5];
        if (faceSide > 0) {
          mb.addQuad(p1, p0, p3, p2, tint, 4, 1, 1);
        } else {
          mb.addQuad(p0, p1, p2, p3, tint, 4, 1, 1);
        }
        // Timber frame trim around window
        mb.addBox(wx + faceSide * 0.03, wy + hSpan * 0.5 + 0.06, wz, 0.1, 0.1, wSpan + 0.18, timberCol, 1, 0.5);
        mb.addBox(wx + faceSide * 0.03, wy - hSpan * 0.5 - 0.06, wz, 0.1, 0.1, wSpan + 0.18, timberCol, 1, 0.5);
        windowLights.push({
          x: wx + faceSide * 0.15,
          y: wy,
          z: wz,
          color: tint,
          strength: w.strength || 1.0,
          phase: rand() * Math.PI * 2,
        });
      }
    }

    y += floorH;
  }

  // Curved clay tiled roof topping the townhouse
  const roofH = 1.6 + rand() * 0.95;
  mb.addCurvedRoof(cx + faceSide * upperOverhang * 0.35, y - 0.06, cz, widthX + upperOverhang * 0.8, depthZ + 0.25, roofH, 0.22, ridgeAlongZ, timberCol, roofCol);

  // Optional tiny eaves lantern suspended near the canal edge
  if (eaveLantern && faceSide !== 0) {
    const lx = cx + faceSide * (widthX * 0.5 + upperOverhang + 0.42);
    const ly = baseY + 2.45;
    const lz = cz + (rand() - 0.5) * depthZ * 0.45;
    mb.addCylinder(lx - faceSide * 0.55, ly + 0.32, lz, lx, ly + 0.32, lz, 0.04, 0.035, 6, timberCol, 1, true);
    eavesLanterns.push({
      x: lx,
      y: ly,
      z: lz,
      radius: 0.16,
      phase: rand() * Math.PI * 2,
    });
  }
}

/**
 * Adds a delicate hanging willow tree silhouette along the bridge embankment.
 */
function addWillowCluster(mb, bx, by, bz, rand) {
  const barkCol = [0.09, 0.11, 0.16];
  const leafCol = [0.08, 0.14, 0.20];
  mb.addCylinder(bx, by, bz, bx + 0.85, by + 2.8, bz + 0.4, 0.26, 0.14, 7, barkCol, 5, true);
  mb.addCylinder(bx + 0.85, by + 2.8, bz + 0.4, bx + 2.1, by + 4.3, bz + 0.9, 0.14, 0.06, 6, barkCol, 5, true);
  mb.addCylinder(bx + 0.72, by + 2.4, bz + 0.35, bx + 1.9, by + 3.6, bz - 0.5, 0.11, 0.05, 6, barkCol, 5, true);

  for (let i = 0; i < 16; i++) {
    const t = rand();
    const ox = bx + 0.9 + t * 2.2 + (rand() - 0.5) * 1.1;
    const oy = by + 3.3 + (rand() - 0.5) * 1.4;
    const oz = bz + (rand() - 0.5) * 2.2;
    const drop = 1.6 + rand() * 2.1;
    const w = 0.09 + rand() * 0.07;
    mb.addQuad(
      [ox - w, oy, oz],
      [ox + w, oy, oz],
      [ox + w * 0.35 + 0.12, oy - drop, oz + 0.08],
      [ox - w * 0.35 + 0.12, oy - drop, oz + 0.08],
      leafCol,
      5
    );
  }
}

export function buildCanalScene() {
  const rand = mulberry32(20261222);
  const mb = new MeshBuilder();
  const windowLights = [];
  const eavesLanterns = [];

  const stoneCol = [0.15, 0.20, 0.29];
  const wetStoneCol = [0.10, 0.14, 0.22];
  const bridgeStoneCol = [0.17, 0.22, 0.32];
  const timberCol = [0.10, 0.12, 0.17];

  // Continuous left and right stone canal embankment quay walls (extended for portrait view!)
  const zNear = 28.0;
  const zFar = -31.0;
  const leftSteps = 10;
  for (let i = 0; i < leftSteps; i++) {
    const t0 = i / leftSteps;
    const t1 = (i + 1) / leftSteps;
    const z0 = zNear + (zFar - zNear) * t0;
    const z1 = zNear + (zFar - zNear) * t1;
    const xL0 = -11.6 + t0 * 3.0;
    const xL1 = -11.6 + t1 * 3.0;
    const xR0 = 12.2 - t0 * 3.4;
    const xR1 = 12.2 - t1 * 3.4;
    const quayH = 1.28;

    // Left quay face + deck
    mb.addQuad([xL0, -0.45, z0], [xL1, -0.45, z1], [xL1, quayH, z1], [xL0, quayH, z0], wetStoneCol, 0, 2.2, 0.9);
    mb.addQuad([xL0 - 9.0, quayH, z0], [xL0, quayH, z0], [xL1, quayH, z1], [xL1 - 9.0, quayH, z1], stoneCol, 0, 2.5, 2.2);
    // Coping stone ledge
    mb.addBox((xL0 + xL1) * 0.5 - 0.14, quayH + 0.09, (z0 + z1) * 0.5, 0.45, 0.18, Math.abs(z1 - z0) + 0.15, bridgeStoneCol, 0, 0.6);

    // Right quay face + deck
    mb.addQuad([xR1, -0.45, z1], [xR0, -0.45, z0], [xR0, quayH, z0], [xR1, quayH, z1], wetStoneCol, 0, 2.2, 0.9);
    mb.addQuad([xR0, quayH, z0], [xR0 + 9.0, quayH, z0], [xR1 + 9.0, quayH, z1], [xR1, quayH, z1], stoneCol, 0, 2.5, 2.2);
    mb.addBox((xR0 + xR1) * 0.5 + 0.14, quayH + 0.09, (z0 + z1) * 0.5, 0.45, 0.18, Math.abs(z1 - z0) + 0.15, bridgeStoneCol, 0, 0.6);
  }

  // Stone canal water steps descending into the water on the foreground left
  for (let s = 0; s < 5; s++) {
    mb.addBox(-10.05 + s * 0.24, 1.05 - s * 0.24, 3.6, 0.42, 0.24, 2.5, bridgeStoneCol, 0, 0.8);
  }

  // --- LEFT EDGE: Layered dark tiled canal houses receding toward the stone arch ---
  addCanalHouse(mb, {
    cx: -14.8, cz: 2.2, baseY: 1.25, widthX: 5.4, depthZ: 7.4, floors: 2,
    faceSide: 1, hasBalcony: true, ridgeAlongZ: true, eaveLantern: true,
    litWindows: [
      { floor: 0, offsetZ: -1.4, w: 0.95, h: 1.05, strength: 1.0 },
      { floor: 1, offsetZ: 1.2, w: 1.15, h: 1.1, strength: 1.15 },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: -13.6, cz: -5.6, baseY: 1.25, widthX: 4.8, depthZ: 6.2, floors: 2,
    faceSide: 1, hasBalcony: false, ridgeAlongZ: false, eaveLantern: true,
    litWindows: [
      { floor: 1, offsetZ: -0.6, w: 0.9, h: 1.0, strength: 1.1, tint: [1.0, 0.72, 0.36] },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: -13.0, cz: -12.6, baseY: 1.25, widthX: 5.0, depthZ: 6.6, floors: 2,
    faceSide: 1, hasBalcony: true, ridgeAlongZ: true, eaveLantern: false,
    litWindows: [
      { floor: 0, offsetZ: 0.9, w: 0.85, h: 0.92, strength: 0.85 },
      { floor: 1, offsetZ: -1.2, w: 0.95, h: 1.0, strength: 1.05 },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: -12.3, cz: -19.2, baseY: 1.25, widthX: 5.2, depthZ: 5.6, floors: 1,
    faceSide: 1, hasBalcony: false, ridgeAlongZ: true, eaveLantern: true,
    litWindows: [
      { floor: 0, offsetZ: 0.2, w: 0.85, h: 0.88, strength: 0.9 },
    ],
  }, windowLights, eavesLanterns, rand);

  // Deeper secondary roofline behind left canal wall for rich parallax depth
  addCanalHouse(mb, {
    cx: -19.2, cz: -10.5, baseY: 2.2, widthX: 5.6, depthZ: 8.2, floors: 2,
    faceSide: 1, ridgeAlongZ: true, litWindows: [
      { floor: 1, offsetZ: 0.5, w: 0.9, h: 0.95, strength: 0.75 },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: -18.5, cz: -20.5, baseY: 2.4, widthX: 6.0, depthZ: 7.4, floors: 2,
    faceSide: 1, ridgeAlongZ: false, litWindows: [],
  }, windowLights, eavesLanterns, rand);

  // --- RIGHT EDGE: Atmospheric dark rooflines framing the whale's head cleanly ---
  addCanalHouse(mb, {
    cx: 15.6, cz: -0.4, baseY: 1.25, widthX: 5.6, depthZ: 6.8, floors: 2,
    faceSide: -1, hasBalcony: true, ridgeAlongZ: true, eaveLantern: true,
    litWindows: [
      { floor: 0, offsetZ: -0.9, w: 0.9, h: 1.0, strength: 0.95 },
      { floor: 1, offsetZ: 1.1, w: 0.98, h: 1.08, strength: 1.15 },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: 14.3, cz: -7.8, baseY: 1.25, widthX: 5.0, depthZ: 6.0, floors: 1,
    faceSide: -1, hasBalcony: false, ridgeAlongZ: false, eaveLantern: true,
    litWindows: [
      { floor: 0, offsetZ: 0.4, w: 0.92, h: 0.95, strength: 1.0 },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: 13.7, cz: -14.8, baseY: 1.25, widthX: 5.4, depthZ: 6.8, floors: 2,
    faceSide: -1, hasBalcony: true, ridgeAlongZ: true, eaveLantern: false,
    litWindows: [
      { floor: 1, offsetZ: -0.7, w: 0.95, h: 1.02, strength: 1.1, tint: [1.0, 0.72, 0.36] },
    ],
  }, windowLights, eavesLanterns, rand);

  addCanalHouse(mb, {
    cx: 12.9, cz: -21.2, baseY: 1.25, widthX: 5.2, depthZ: 5.2, floors: 1,
    faceSide: -1, hasBalcony: false, ridgeAlongZ: true, eaveLantern: true,
    litWindows: [
      { floor: 0, offsetZ: 0.0, w: 0.82, h: 0.86, strength: 0.85 },
    ],
  }, windowLights, eavesLanterns, rand);

  // Deeper atmospheric tier on the right side
  addCanalHouse(mb, {
    cx: 19.6, cz: -12.0, baseY: 2.3, widthX: 5.8, depthZ: 8.0, floors: 2,
    faceSide: -1, ridgeAlongZ: false, litWindows: [
      { floor: 1, offsetZ: -0.8, w: 0.92, h: 0.92, strength: 0.7 },
    ],
  }, windowLights, eavesLanterns, rand);

  // --- STONE ARCH BRIDGE spanning mid-far canal (z = -21.5) ---
  const bridgeZ = -21.5;
  const bridgeDepth = 3.4;
  const archSpan = 8.4; // half-width of arch opening
  const archTopY = 3.22;
  const bridgeSegs = 28;
  const hzB = bridgeDepth * 0.5;

  for (let i = 0; i < bridgeSegs; i++) {
    const t0 = i / bridgeSegs;
    const t1 = (i + 1) / bridgeSegs;
    const x0 = -archSpan + t0 * (archSpan * 2);
    const x1 = -archSpan + t1 * (archSpan * 2);
    const nx0 = x0 / archSpan;
    const nx1 = x1 / archSpan;

    // Graceful segmental arch curve (elliptical crown rising smoothly out of piers)
    const under0 = Math.sqrt(Math.max(0, 1 - nx0 * nx0)) * archTopY;
    const under1 = Math.sqrt(Math.max(0, 1 - nx1 * nx1)) * archTopY;
    const deck0 = archTopY + 0.58 + (1 - nx0 * nx0) * 0.42;
    const deck1 = archTopY + 0.58 + (1 - nx1 * nx1) * 0.42;
    const wall0 = deck0 + 0.62;
    const wall1 = deck1 + 0.62;

    // Front spandrel wall (+Z)
    mb.addQuad([x0, under0, bridgeZ + hzB], [x1, under1, bridgeZ + hzB], [x1, deck1, bridgeZ + hzB], [x0, deck0, bridgeZ + hzB], bridgeStoneCol, 0, 1.0, 0.8);
    // Back spandrel wall (-Z)
    mb.addQuad([x1, under1, bridgeZ - hzB], [x0, under0, bridgeZ - hzB], [x0, deck0, bridgeZ - hzB], [x1, deck1, bridgeZ - hzB], bridgeStoneCol, 0, 1.0, 0.8);
    // Underside barrel vault (dark velvety shadow arch)
    mb.addQuad([x0, under0, bridgeZ - hzB], [x1, under1, bridgeZ - hzB], [x1, under1, bridgeZ + hzB], [x0, under0, bridgeZ + hzB], [0.07, 0.10, 0.16], 0, 0.8, 1.5);
    // Deck surface
    mb.addQuad([x0, deck0, bridgeZ + hzB], [x1, deck1, bridgeZ + hzB], [x1, deck1, bridgeZ - hzB], [x0, deck0, bridgeZ - hzB], stoneCol, 0, 0.8, 1.2);
    // Front & back stone parapet walls
    mb.addQuad([x0, deck0, bridgeZ + hzB + 0.08], [x1, deck1, bridgeZ + hzB + 0.08], [x1, wall1, bridgeZ + hzB + 0.08], [x0, wall0, bridgeZ + hzB + 0.08], bridgeStoneCol, 0, 0.8, 0.4);
    mb.addQuad([x0, wall0, bridgeZ + hzB + 0.08], [x1, wall1, bridgeZ + hzB + 0.08], [x1, wall1, bridgeZ + hzB - 0.14], [x0, wall0, bridgeZ + hzB - 0.14], bridgeStoneCol, 0, 0.8, 0.25);

    // Voussoir stone ring along arch curve (every 2 segments pops subtly)
    if (i % 1 === 0) {
      const mx = (x0 + x1) * 0.5;
      const mu = (under0 + under1) * 0.5 + 0.14;
      const angle = Math.atan2(under1 - under0, x1 - x0);
      mb.addBox(mx, mu, bridgeZ + hzB + 0.05, (x1 - x0) * 0.92, 0.28 + Math.abs(Math.sin(angle)) * 0.08, 0.14, [0.22, 0.27, 0.37], 0, 1.0);
    }
  }

  // Bridge stone abutments & lantern stone piers
  mb.addBox(-archSpan - 2.2, 2.05, bridgeZ, 4.4, 4.8, bridgeDepth + 0.8, stoneCol, 0, 0.5);
  mb.addBox(archSpan + 2.2, 2.05, bridgeZ, 4.4, 4.8, bridgeDepth + 0.8, stoneCol, 0, 0.5);
  for (const px of [-3.6, 3.6]) {
    const nx = px / archSpan;
    const py = archTopY + 0.58 + (1 - nx * nx) * 0.42 + 0.86;
    mb.addBox(px, py, bridgeZ + hzB - 0.02, 0.34, 0.55, 0.34, bridgeStoneCol, 0, 0.6);
    mb.addBox(px, py + 0.38, bridgeZ + hzB - 0.02, 0.52, 0.12, 0.52, timberCol, 1, 0.6);
    eavesLanterns.push({
      x: px,
      y: py + 0.18,
      z: bridgeZ + hzB + 0.04,
      radius: 0.17,
      phase: rand() * Math.PI * 2,
    });
  }

  // Distant atmospheric gables seen subtly beyond the stone arch horizon
  const farHouses = [
    { cx: -6.2, cz: -38.5, w: 6.0, d: 5.0, floors: 1 },
    { cx: -1.4, cz: -43.0, w: 5.2, d: 4.8, floors: 1 },
    { cx: 5.8, cz: -39.5, w: 6.6, d: 5.2, floors: 1 },
    { cx: -13.0, cz: -34.0, w: 6.8, d: 6.0, floors: 2 },
    { cx: 12.8, cz: -33.5, w: 6.8, d: 6.0, floors: 2 },
  ];
  for (const fh of farHouses) {
    mb.addBox(fh.cx, 1.35 * fh.floors, fh.cz, fh.w, 2.7 * fh.floors, fh.d, [0.11, 0.16, 0.27], 3, 0.4);
    mb.addCurvedRoof(fh.cx, 2.7 * fh.floors - 0.05, fh.cz, fh.w, fh.d, 1.7, 0.18, false, timberCol, [0.08, 0.13, 0.23]);
  }
  // Tiny warm distant window glints seen through the arch
  for (const [wx, wy, wz] of [[-2.1, 1.65, -40.4], [1.6, 1.35, -39.8], [3.1, 1.85, -36.9]]) {
    mb.addQuad(
      [wx - 0.35, wy - 0.32, wz],
      [wx + 0.35, wy - 0.32, wz],
      [wx + 0.35, wy + 0.32, wz],
      [wx - 0.35, wy + 0.32, wz],
      [1.0, 0.62, 0.28],
      4
    );
    windowLights.push({ x: wx, y: wy, z: wz + 0.1, color: [1.0, 0.62, 0.28], strength: 0.72, phase: rand() * Math.PI * 2 });
  }

  // Delicate willow silhouette beside the left arch abutment
  addWillowCluster(mb, -9.8, 1.25, -20.8, rand);

  // Foreground weathered wooden mooring pilings + rope curves
  const pilings = [
    [-9.2, 4.4, 2.05],
    [-8.6, 1.4, 1.68],
    [-8.3, -4.8, 1.75],
    [-7.9, -11.5, 1.55],
    [9.4, 1.8, 1.85],
    [8.9, -5.6, 1.62],
    [8.4, -12.6, 1.52],
  ];
  for (const [px, pz, ph] of pilings) {
    const leanX = (rand() - 0.5) * 0.14;
    const leanZ = (rand() - 0.5) * 0.12;
    mb.addCylinder(px, -0.5, pz, px + leanX, ph, pz + leanZ, 0.15, 0.11, 8, timberCol, 1, true);
    mb.addCylinder(px + leanX * 0.82, ph - 0.24, pz + leanZ * 0.82, px + leanX * 0.86, ph - 0.08, pz + leanZ * 0.86, 0.135, 0.135, 8, [0.18, 0.16, 0.15], 1, false);
  }
  // Rope sagging gently between first two left pilings
  for (let i = 0; i < 8; i++) {
    const t0 = i / 8, t1 = (i + 1) / 8;
    const x0 = -9.2 + (-8.6 - (-9.2)) * t0;
    const z0 = 4.4 + (1.4 - 4.4) * t0;
    const y0 = 1.42 - Math.sin(t0 * Math.PI) * 0.42;
    const x1 = -9.2 + (-8.6 - (-9.2)) * t1;
    const z1 = 4.4 + (1.4 - 4.4) * t1;
    const y1 = 1.42 - Math.sin(t1 * Math.PI) * 0.42;
    mb.addCylinder(x0, y0, z0, x1, y1, z1, 0.025, 0.025, 5, timberCol, 1, false);
  }

  return {
    mesh: mb.toArrays(),
    windowLights,
    eavesLanterns,
  };
}

/**
 * Builds the tiny wooden canal skiff + cloaked ferryman silhouette + punting pole.
 * Local origin sits at waterline center; bow points toward +Z.
 */
export function buildSkiffMesh() {
  const mb = new MeshBuilder();
  const hullDark = [0.09, 0.08, 0.11];
  const hullEdge = [0.16, 0.12, 0.13];
  const cloakCol = [0.06, 0.07, 0.11];
  const hatCol = [0.18, 0.14, 0.12];
  const poleCol = [0.15, 0.12, 0.11];

  const halfLen = 1.22;
  const segs = 12;

  for (let i = 0; i < segs; i++) {
    const t0 = (i / segs) * 2 - 1;
    const t1 = ((i + 1) / segs) * 2 - 1;
    const z0 = t0 * halfLen;
    const z1 = t1 * halfLen;
    const w0 = Math.max(0.03, Math.cos(t0 * Math.PI * 0.5) * 0.36);
    const w1 = Math.max(0.03, Math.cos(t1 * Math.PI * 0.5) * 0.36);
    const sheer0 = 0.22 + t0 * t0 * 0.22;
    const sheer1 = 0.22 + t1 * t1 * 0.22;
    const keel0 = -0.04 + Math.pow(Math.abs(t0), 2.4) * 0.18;
    const keel1 = -0.04 + Math.pow(Math.abs(t1), 2.4) * 0.18;

    for (const s of [-1, 1]) {
      const p0 = [s * w0 * 0.52, keel0, z0];
      const p1 = [s * w1 * 0.52, keel1, z1];
      const p2 = [s * w1, sheer1, z1];
      const p3 = [s * w0, sheer0, z0];
      if (s > 0) {
        mb.addQuad(p0, p1, p2, p3, hullDark, 1);
        mb.addQuad(p3, p2, p1, p0, hullEdge, 1);
      } else {
        mb.addQuad(p1, p0, p3, p2, hullDark, 1);
        mb.addQuad(p2, p3, p0, p1, hullEdge, 1);
      }
    }
    // Bottom planking
    mb.addQuad(
      [-w0 * 0.52, keel0, z0],
      [w0 * 0.52, keel0, z0],
      [w1 * 0.52, keel1, z1],
      [-w1 * 0.52, keel1, z1],
      hullDark,
      1
    );
  }

  // Interior thwart benches
  mb.addBox(0, 0.17, -0.32, 0.62, 0.05, 0.20, hullEdge, 1);
  mb.addBox(0, 0.17, 0.36, 0.58, 0.05, 0.20, hullEdge, 1);

  // Curved bamboo bow hook extending forward to hang the single warm lantern
  const hookPts = [
    [0, 0.38, 1.05],
    [0, 0.72, 1.24],
    [0, 0.96, 1.44],
    [0, 0.94, 1.62],
  ];
  for (let i = 0; i < hookPts.length - 1; i++) {
    const a = hookPts[i], b = hookPts[i + 1];
    mb.addCylinder(a[0], a[1], a[2], b[0], b[1], b[2], 0.022 - i * 0.004, 0.018 - i * 0.004, 6, poleCol, 1, false);
  }

  // Lone silhouetted ferryman gracefully leaning forward with draped cloak & arms on pole
  const px = 0.0;
  const pz = -0.34;
  const sScale = 0.88;
  // Softly flared hem / legs
  mb.addCylinder(px, 0.14, pz, px, 0.56, pz + 0.03, 0.155 * sScale, 0.105 * sScale, 10, cloakCol, 5, false);
  // Subtle waist & leaning upper torso cloak
  mb.addCylinder(px, 0.54, pz + 0.03, px, 0.96, pz + 0.09, 0.115 * sScale, 0.145 * sScale, 10, cloakCol, 5, true);
  // Soft shoulder cape drape
  mb.addCylinder(px, 0.82, pz + 0.07, px, 0.99, pz + 0.10, 0.185 * sScale, 0.115 * sScale, 10, cloakCol, 5, true);
  // Two slender arms reaching cleanly forward to grip the sculling pole
  mb.addCylinder(px + 0.13, 0.90, pz + 0.09, 0.16, 0.78, -0.02, 0.036, 0.026, 6, cloakCol, 5, true);
  mb.addCylinder(px - 0.12, 0.88, pz + 0.09, 0.08, 0.96, 0.04, 0.034, 0.024, 6, cloakCol, 5, true);
  // Neck & head gazing slightly upward toward the colossal whale
  mb.addCylinder(px, 0.98, pz + 0.10, px, 1.12, pz + 0.13, 0.068 * sScale, 0.064 * sScale, 8, cloakCol, 5, true);
  // Broad shallow conical woven sedge hat silhouette
  const hatSegs = 14;
  const apex = [px, 1.24, pz + 0.13];
  for (let i = 0; i < hatSegs; i++) {
    const a0 = (i / hatSegs) * Math.PI * 2;
    const a1 = ((i + 1) / hatSegs) * Math.PI * 2;
    const r = 0.24 * sScale;
    const p0 = [px + Math.cos(a0) * r, 1.10, pz + 0.13 + Math.sin(a0) * r];
    const p1 = [px + Math.cos(a1) * r, 1.10, pz + 0.13 + Math.sin(a1) * r];
    mb.addTri(apex, p1, p0, hatCol, 5);
    mb.addTri(apex, p0, p1, hatCol, 5);
  }
  // Long slender punting pole angled down through the ferryman's hands into the water
  mb.addCylinder(0.24, 1.48, 0.08, -0.22, -0.45, -1.62, 0.020, 0.018, 6, poleCol, 1, true);

  return {
    mesh: mb.toArrays(),
    bowLanternLocal: [0.0, 0.72, 1.62],
  };
}

/**
 * Generates subdivided canal water surface mesh.
 */
export function buildWaterMesh() {
  const nx = 68;
  const nz = 84;
  const xMin = -28.0;
  const xMax = 28.0;
  const zMin = -52.0;
  const zMax = 44.0;

  const pos = [];
  const uv = [];
  const idx = [];

  for (let iz = 0; iz <= nz; iz++) {
    const tz = iz / nz;
    // Slightly denser spacing near foreground camera for sharp wave crests
    const z = zMax + (zMin - zMax) * Math.pow(tz, 1.25);
    for (let ix = 0; ix <= nx; ix++) {
      const tx = ix / nx;
      const x = xMin + (xMax - xMin) * tx;
      pos.push(x, 0, z);
      uv.push(tx, tz);
    }
  }
  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
  };
}

/**
 * Returns default poetic positions of floating canal river lanterns (toro).
 */
export function buildRiverLanternSeeds(count = 46) {
  const rand = mulberry32(88421);
  const items = [];
  for (let i = 0; i < count; i++) {
    const lane = rand();
    let x;
    if (lane < 0.42) {
      // Left canal edge drift
      x = -9.6 + rand() * 4.4;
    } else if (lane < 0.80) {
      // Right canal edge drift
      x = 4.6 + rand() * 5.2;
    } else {
      // Sparse delicate river lanterns drifting through the center
      x = (rand() - 0.5) * 9.0;
    }
    const z = -20.5 + rand() * 31.0;
    // Keep clear of skiff footprint
    const dxS = x - 5.2;
    const dzS = z - 7.8;
    if (dxS * dxS + dzS * dzS < 2.2) {
      x -= 2.4;
    }
    items.push({
      x,
      z,
      speed: 0.14 + rand() * 0.22,
      swayPhase: rand() * Math.PI * 2,
      swayAmp: 0.18 + rand() * 0.30,
      radius: 0.095 + rand() * 0.045,
      warmth: rand(),
    });
  }
  return items;
}

/**
 * Returns ambient twilight sky dust / firefly lantern motes.
 */
export function buildSkyMotes(count = 100) {
  const rand = mulberry32(51903);
  const items = [];
  for (let i = 0; i < count; i++) {
    items.push({
      x: (rand() - 0.5) * 28.0,
      y: 0.8 + rand() * 11.5,
      z: -24.0 + rand() * 32.0,
      speedY: 0.05 + rand() * 0.14,
      driftX: (rand() - 0.5) * 0.18,
      phase: rand() * Math.PI * 2,
      radius: 0.045 + rand() * 0.055,
      brightness: clamp(0.45 + rand() * 0.65, 0.4, 1.15),
    });
  }
  return items;
}
