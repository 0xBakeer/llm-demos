// Compact dense VoxelGrid + AO-aware Greedy Mesher + architectural builder helpers.
// Uses Uint8Array per island so islands can span miles of sky with sparse world memory.
// Produces 16-byte/vertex GPU-ready buffers:
//   aPos    (4 x Int16) : local x, y, z, packed (matClass | (emissive << 4))
//   aNormAO (4 x Int8)  : nx, ny, nz, ao (0..127)
//   aColor  (4 x Uint8) : r, g, b, alpha (normalized)

import { PALETTE, isOpaque, isWater, MAT } from './palette.js';
import { hash3 } from './math.js';

export class VoxelGrid {
  constructor(sx, sy, sz, originX = 0, originY = 0, originZ = 0, scale = 1) {
    this.sx = sx | 0;
    this.sy = sy | 0;
    this.sz = sz | 0;
    this.ox = originX;
    this.oy = originY;
    this.oz = originZ;
    this.scale = scale;
    this.data = new Uint8Array(this.sx * this.sy * this.sz);
    this.sxy = this.sx * this.sy;
    // Also track bounding box of written voxels for tighter meshing
    this.minX = this.sx; this.maxX = -1;
    this.minY = this.sy; this.maxY = -1;
    this.minZ = this.sz; this.maxZ = -1;
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  idx(x, y, z) {
    return x + this.sx * (y + this.sy * z);
  }

  get(x, y, z) {
    x |= 0; y |= 0; z |= 0;
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0;
    return this.data[x + this.sx * (y + this.sy * z)];
  }

  set(x, y, z, mat) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return;
    this.data[x + this.sx * (y + this.sy * z)] = mat;
    if (mat !== 0) {
      if (x < this.minX) this.minX = x;
      if (x > this.maxX) this.maxX = x;
      if (y < this.minY) this.minY = y;
      if (y > this.maxY) this.maxY = y;
      if (z < this.minZ) this.minZ = z;
      if (z > this.maxZ) this.maxZ = z;
    }
  }

  setIfEmpty(x, y, z, mat) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return;
    const i = x + this.sx * (y + this.sy * z);
    if (this.data[i] === 0) {
      this.data[i] = mat;
      if (x < this.minX) this.minX = x;
      if (x > this.maxX) this.maxX = x;
      if (y < this.minY) this.minY = y;
      if (y > this.maxY) this.maxY = y;
      if (z < this.minZ) this.minZ = z;
      if (z > this.maxZ) this.maxZ = z;
    }
  }

  // Convert world coordinates to local grid coords (for markers/props)
  toWorld(lx, ly, lz) {
    return [
      this.ox + lx * this.scale,
      this.oy + ly * this.scale,
      this.oz + lz * this.scale,
    ];
  }

  fillBox(x0, y0, z0, x1, y1, z1, mat) {
    const xa = Math.max(0, Math.floor(Math.min(x0, x1)));
    const xb = Math.min(this.sx - 1, Math.floor(Math.max(x0, x1)));
    const ya = Math.max(0, Math.floor(Math.min(y0, y1)));
    const yb = Math.min(this.sy - 1, Math.floor(Math.max(y0, y1)));
    const za = Math.max(0, Math.floor(Math.min(z0, z1)));
    const zb = Math.min(this.sz - 1, Math.floor(Math.max(z0, z1)));
    if (xb < xa || yb < ya || zb < za) return;
    if (mat !== 0) {
      if (xa < this.minX) this.minX = xa;
      if (xb > this.maxX) this.maxX = xb;
      if (ya < this.minY) this.minY = ya;
      if (yb > this.maxY) this.maxY = yb;
      if (za < this.minZ) this.minZ = za;
      if (zb > this.maxZ) this.maxZ = zb;
    }
    const sx = this.sx, sy = this.sy, d = this.data;
    for (let z = za; z <= zb; z++) {
      const zo = z * sy;
      for (let y = ya; y <= yb; y++) {
        let i = xa + sx * (y + zo);
        for (let x = xa; x <= xb; x++) {
          d[i++] = mat;
        }
      }
    }
  }

  hollowBox(x0, y0, z0, x1, y1, z1, mat, wall = 1) {
    const xa = Math.floor(Math.min(x0, x1));
    const xb = Math.floor(Math.max(x0, x1));
    const ya = Math.floor(Math.min(y0, y1));
    const yb = Math.floor(Math.max(y0, y1));
    const za = Math.floor(Math.min(z0, z1));
    const zb = Math.floor(Math.max(z0, z1));
    for (let z = za; z <= zb; z++) {
      for (let y = ya; y <= yb; y++) {
        for (let x = xa; x <= xb; x++) {
          const edge =
            x < xa + wall || x > xb - wall ||
            y < ya + wall || y > yb - wall ||
            z < za + wall || z > zb - wall;
          if (edge) this.set(x, y, z, mat);
        }
      }
    }
  }

  fillCylinder(cx, y0, cz, r, h, mat, hollow = false, wall = 1) {
    const r2 = r * r;
    const ri2 = hollow ? Math.max(0, (r - wall) * (r - wall)) : -1;
    const ri = Math.ceil(r);
    const ya = Math.floor(y0);
    const yb = Math.floor(y0 + h - 1);
    for (let y = ya; y <= yb; y++) {
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          const d2 = dx * dx + dz * dz;
          if (d2 <= r2 && d2 >= ri2) {
            this.set(cx + dx, y, cz + dz, mat);
          }
        }
      }
    }
  }

  fillCone(cx, y0, cz, rBase, h, mat, trimMat = 0, stepRatio = 1) {
    const ya = Math.floor(y0);
    for (let i = 0; i < h; i++) {
      const t = i / Math.max(1, h - 1);
      const r = rBase * Math.pow(1 - t, stepRatio);
      const r2 = r * r;
      const ri = Math.ceil(r);
      const m = (i === 0 && trimMat) ? trimMat : mat;
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (dx * dx + dz * dz <= r2 + 0.15) {
            this.set(cx + dx, ya + i, cz + dz, m);
          }
        }
      }
    }
  }

  fillDome(cx, y0, cz, r, mat, squashY = 0.9, hollow = false) {
    const rx = Math.ceil(r);
    const ry = Math.ceil(r * squashY);
    for (let dy = 0; dy <= ry; dy++) {
      const ny = dy / (r * squashY);
      for (let dz = -rx; dz <= rx; dz++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const nx = dx / r;
          const nz = dz / r;
          const d2 = nx * nx + ny * ny + nz * nz;
          if (d2 <= 1.04 && (!hollow || d2 >= 0.72)) {
            this.set(cx + dx, y0 + dy, cz + dz, mat);
          }
        }
      }
    }
  }

  fillSphere(cx, cy, cz, r, mat) {
    const ri = Math.ceil(r);
    const r2 = r * r;
    for (let dz = -ri; dz <= ri; dz++) {
      for (let dy = -ri; dy <= ri; dy++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (dx * dx + dy * dy + dz * dz <= r2) {
            this.set(cx + dx, cy + dy, cz + dz, mat);
          }
        }
      }
    }
  }

  carveEllipsoid(cx, cy, cz, rx, ry, rz) {
    const irx = Math.ceil(rx);
    const iry = Math.ceil(ry);
    const irz = Math.ceil(rz);
    for (let dz = -irz; dz <= irz; dz++) {
      for (let dy = -iry; dy <= iry; dy++) {
        for (let dx = -irx; dx <= irx; dx++) {
          const q = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rz * rz);
          if (q <= 1) {
            this.set(cx + dx, cy + dy, cz + dz, 0);
          }
        }
      }
    }
  }

  // Pitched gabled roof along X (axis='x') or Z (axis='z')
  addPitchedRoof(x0, y0, z0, w, d, h, mat, matAlt, gableMat, axis = 'x') {
    const halfSpan = axis === 'x' ? d * 0.5 : w * 0.5;
    for (let ly = 0; ly < h; ly++) {
      const inset = Math.floor((ly / Math.max(1, h - 1)) * (halfSpan - 0.1));
      if (axis === 'x') {
        const za = z0 + inset - (ly === 0 ? 1 : 0);
        const zb = z0 + d - 1 - inset + (ly === 0 ? 1 : 0);
        for (let x = x0 - 1; x <= x0 + w; x++) {
          for (let z = za; z <= zb; z++) {
            const onEdge = z === za || z === zb || ly === h - 1;
            const onGable = x === x0 || x === x0 + w - 1;
            if (onEdge) {
              this.set(x, y0 + ly, z, (x + ly) % 2 === 0 ? mat : (matAlt || mat));
            } else if (onGable && x >= x0 && x < x0 + w) {
              this.set(x, y0 + ly, z, gableMat);
            }
          }
        }
      } else {
        const xa = x0 + inset - (ly === 0 ? 1 : 0);
        const xb = x0 + w - 1 - inset + (ly === 0 ? 1 : 0);
        for (let z = z0 - 1; z <= z0 + d; z++) {
          for (let x = xa; x <= xb; x++) {
            const onEdge = x === xa || x === xb || ly === h - 1;
            const onGable = z === z0 || z === z0 + d - 1;
            if (onEdge) {
              this.set(x, y0 + ly, z, (z + ly) % 2 === 0 ? mat : (matAlt || mat));
            } else if (onGable && z >= z0 && z < z0 + d) {
              this.set(x, y0 + ly, z, gableMat);
            }
          }
        }
      }
    }
  }

  // Hipped pyramid roof (for square/rectangular castle towers)
  addHipRoof(x0, y0, z0, w, d, h, mat, matAlt, finialMat = MAT.GOLD) {
    for (let ly = 0; ly < h; ly++) {
      const frac = ly / Math.max(1, h);
      const ix = Math.floor(frac * (w * 0.5));
      const iz = Math.floor(frac * (d * 0.5));
      const xa = x0 + ix - (ly === 0 ? 1 : 0);
      const xb = x0 + w - 1 - ix + (ly === 0 ? 1 : 0);
      const za = z0 + iz - (ly === 0 ? 1 : 0);
      const zb = z0 + d - 1 - iz + (ly === 0 ? 1 : 0);
      if (xa > xb || za > zb) break;
      for (let z = za; z <= zb; z++) {
        for (let x = xa; x <= xb; x++) {
          const edge = x === xa || x === xb || z === za || z === zb;
          if (edge || ly === h - 1) {
            this.set(x, y0 + ly, z, (ly + x + z) % 3 === 0 && matAlt ? matAlt : mat);
          }
        }
      }
    }
    if (finialMat) {
      const cx = Math.floor(x0 + w * 0.5);
      const cz = Math.floor(z0 + d * 0.5);
      this.set(cx, y0 + h, cz, finialMat);
      this.set(cx, y0 + h + 1, cz, finialMat);
    }
  }

  // Stepped battlement crenelations around a rectangle
  addBattlements(x0, y, z0, x1, z1, mat, capMat = 0) {
    for (let x = x0; x <= x1; x++) {
      if ((x - x0) % 2 === 0 || x === x0 || x === x1) {
        this.set(x, y, z0, mat);
        this.set(x, y, z1, mat);
        if (capMat) { this.set(x, y + 1, z0, capMat); this.set(x, y + 1, z1, capMat); }
      }
    }
    for (let z = z0; z <= z1; z++) {
      if ((z - z0) % 2 === 0 || z === z0 || z === z1) {
        this.set(x0, y, z, mat);
        this.set(x1, y, z, mat);
        if (capMat) { this.set(x0, y + 1, z, capMat); this.set(x1, y + 1, z, capMat); }
      }
    }
  }

  addCylBattlements(cx, y, cz, r, mat) {
    const ri = Math.ceil(r);
    for (let dz = -ri; dz <= ri; dz++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const d = Math.hypot(dx, dz);
        if (d >= r - 1.1 && d <= r + 0.15) {
          const ang = Math.atan2(dz, dx);
          const slot = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * Math.max(8, Math.round(r * 4)));
          if (slot % 2 === 0) this.set(cx + dx, y, cz + dz, mat);
        }
      }
    }
  }

  // Draw a complete castle tower with optional spire roof, corbels, windows, and finial
  addCastleTower(cx, yBase, cz, r, height, options = {}) {
    const {
      wallMat = MAT.IVORY,
      trimMat = MAT.STONE_TRIM,
      roofMat = MAT.ROOF_BLUE,
      roofAlt = MAT.ROOF_BLUE_LIGHT,
      winMat = MAT.WIN_WARM,
      roofH = Math.round(r * 2.5 + 6),
      spire = true,
      finial = true,
      square = false,
      windows = 2,
      corbels = true,
      beacon = false,
    } = options;

    if (square) {
      const hr = Math.round(r);
      this.fillBox(cx - hr, yBase, cz - hr, cx + hr, yBase + height - 1, cz + hr, wallMat);
      // Corner quoins / trim
      for (let y = yBase; y < yBase + height; y += 2) {
        this.set(cx - hr, y, cz - hr, trimMat);
        this.set(cx + hr, y, cz - hr, trimMat);
        this.set(cx - hr, y, cz + hr, trimMat);
        this.set(cx + hr, y, cz + hr, trimMat);
      }
      if (corbels) {
        this.fillBox(cx - hr - 1, yBase + height - 2, cz - hr - 1, cx + hr + 1, yBase + height - 1, cz + hr + 1, trimMat);
        this.addBattlements(cx - hr - 1, yBase + height, cz - hr - 1, cx + hr + 1, cz + hr + 1, wallMat);
      }
      // Warm tall windows
      for (let w = 0; w < windows; w++) {
        const wy = yBase + Math.floor(((w + 0.6) / (windows + 0.4)) * (height - 4));
        for (const s of [-hr, hr]) {
          this.set(cx, wy, cz + s, winMat);
          this.set(cx, wy + 1, cz + s, winMat);
          this.set(cx + s, wy, cz, winMat);
          this.set(cx + s, wy + 1, cz, winMat);
        }
      }
      if (spire) {
        this.addHipRoof(cx - hr - 1, yBase + height + (corbels ? 1 : 0), cz - hr - 1, hr * 2 + 3, hr * 2 + 3, roofH, roofMat, roofAlt, finial ? MAT.GOLD : 0);
      }
    } else {
      this.fillCylinder(cx, yBase, cz, r, height, wallMat);
      // Subtle horizontal stone band
      this.fillCylinder(cx, yBase + Math.floor(height * 0.45), cz, r + 0.35, 1, trimMat);
      if (corbels) {
        this.fillCylinder(cx, yBase + height - 2, cz, r + 0.85, 2, trimMat);
        this.addCylBattlements(cx, yBase + height, cz, r + 0.85, wallMat);
      }
      const ir = Math.round(r);
      for (let w = 0; w < windows; w++) {
        const wy = yBase + Math.floor(((w + 0.55) / (windows + 0.35)) * (height - 4));
        for (let a = 0; a < 4; a++) {
          const ang = a * (Math.PI * 0.5) + (w % 2) * (Math.PI * 0.25);
          const wx = Math.round(cx + Math.cos(ang) * ir);
          const wz = Math.round(cz + Math.sin(ang) * ir);
          this.set(wx, wy, wz, winMat);
          if (height > 10) this.set(wx, wy + 1, wz, winMat);
        }
      }
      if (spire) {
        const ry = yBase + height + (corbels ? 1 : 0);
        this.fillCone(cx, ry, cz, r + 1.3, roofH, roofMat, roofAlt, 1.08);
        // Subtle blue accent stripe near base of cone
        if (roofH > 8) {
          this.fillCone(cx, ry + 1, cz, r + 0.9, 1, roofAlt);
        }
        if (finial) {
          const topY = ry + roofH;
          this.set(cx, topY, cz, MAT.GOLD);
          this.set(cx, topY + 1, cz, MAT.GOLD);
          if (beacon) {
            this.set(cx, topY + 2, cz, MAT.BEACON_GOLD);
            this.set(cx, topY + 3, cz, MAT.GOLD);
          } else if (roofH > 9) {
            this.set(cx, topY + 2, cz, MAT.GOLD);
          }
        }
      }
    }
  }

  // Stylized voxel trees
  addOakTree(cx, y, cz, seed = 1, leafA = MAT.LEAF_OAK, leafB = MAT.LEAF_OAK_LIGHT, trunkH = 4) {
    const h = trunkH + Math.floor(hash3(cx, y, seed) * 2);
    for (let i = 0; i < h; i++) this.set(cx, y + i, cz, MAT.BARK);
    const cr = 2.2 + hash3(seed, cz, cx) * 1.1;
    const cy = y + h;
    const ri = Math.ceil(cr);
    for (let dz = -ri; dz <= ri; dz++) {
      for (let dy = -1; dy <= ri; dy++) {
        for (let dx = -ri; dx <= ri; dx++) {
          const d = Math.hypot(dx, dy * 1.15, dz);
          const n = hash3(cx + dx, cy + dy, cz + dz + seed);
          if (d <= cr + (n - 0.5) * 0.85) {
            this.set(cx + dx, cy + dy, cz + dz, dy > 0 && n > 0.35 ? leafB : leafA);
          }
        }
      }
    }
  }

  addCypressTree(cx, y, cz, h = 8, leafA = MAT.LEAF_CYPRESS, leafB = MAT.LEAF_OAK_LIGHT) {
    this.set(cx, y, cz, MAT.BARK);
    this.set(cx, y + 1, cz, MAT.BARK);
    for (let i = 2; i < h; i++) {
      const t = (i - 2) / Math.max(1, h - 3);
      const r = t < 0.7 ? 1.15 : (t < 0.9 ? 0.65 : 0.1);
      const ri = Math.ceil(r);
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (dx * dx + dz * dz <= r * r + 0.1) {
            this.set(cx + dx, y + i, cz + dz, (i + dx + dz) % 3 === 0 ? leafB : leafA);
          }
        }
      }
    }
    this.set(cx, y + h, cz, leafA);
  }

  addPineTree(cx, y, cz, h = 9, snowy = false) {
    for (let i = 0; i < 3; i++) this.set(cx, y + i, cz, MAT.BARK);
    for (let i = 2; i < h; i++) {
      const t = (i - 2) / Math.max(1, h - 2);
      const tier = (i % 2 === 0) ? 1.0 : 0.65;
      const r = Math.max(0.4, (1 - t) * 2.8 * tier);
      const ri = Math.ceil(r);
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (dx * dx + dz * dz <= r * r + 0.2) {
            const top = snowy && t > 0.35 && (Math.abs(dx) + Math.abs(dz) > 0 || i === h - 1);
            const mat = top && i % 2 === 0 ? MAT.SNOW : ((i + dx) % 2 === 0 ? MAT.LEAF_PINE : MAT.LEAF_PINE_DARK);
            this.set(cx + dx, y + i, cz + dz, mat);
          }
        }
      }
    }
    this.set(cx, y + h, cz, snowy ? MAT.SNOW : MAT.LEAF_PINE);
  }

  addLanternPost(x, y, z, h = 3) {
    for (let i = 0; i < h; i++) this.set(x, y + i, z, MAT.IRON);
    this.set(x, y + h, z, MAT.LANTERN);
    this.set(x, y + h + 1, z, MAT.WOOD_DARK);
  }

  addHouse(x, y, z, w, d, h, options = {}) {
    const {
      wallMat = MAT.PLASTER_CREAM,
      roofMat = MAT.ROOF_TERRACOTTA,
      roofAlt = MAT.ROOF_OCHRE,
      beamMat = MAT.WOOD_DARK,
      winMat = MAT.WIN_WARM,
      axis = 'x',
      awningMat = 0,
      awningSide = 1,
    } = options;

    // Foundation plinth
    this.fillBox(x, y - 2, z, x + w - 1, y - 1, z + d - 1, MAT.COBBLESTONE);
    // Plaster body
    this.fillBox(x, y, z, x + w - 1, y + h - 1, z + d - 1, wallMat);
    // Timber corners & belt course
    for (let ly = 0; ly < h; ly++) {
      this.set(x, y + ly, z, beamMat);
      this.set(x + w - 1, y + ly, z, beamMat);
      this.set(x, y + ly, z + d - 1, beamMat);
      this.set(x + w - 1, y + ly, z + d - 1, beamMat);
    }
    if (h >= 5) {
      for (let lx = x; lx < x + w; lx++) {
        this.set(lx, y + Math.floor(h * 0.5), z, beamMat);
        this.set(lx, y + Math.floor(h * 0.5), z + d - 1, beamMat);
      }
      for (let lz = z; lz < z + d; lz++) {
        this.set(x, y + Math.floor(h * 0.5), lz, beamMat);
        this.set(x + w - 1, y + Math.floor(h * 0.5), lz, beamMat);
      }
    }
    // Windows
    const wy = y + Math.max(1, h - 2);
    for (let lx = x + 2; lx < x + w - 2; lx += 2) {
      this.set(lx, wy, z + d - 1, winMat);
      this.set(lx, wy, z, winMat);
    }
    for (let lz = z + 2; lz < z + d - 2; lz += 2) {
      this.set(x, wy, lz, winMat);
      this.set(x + w - 1, wy, lz, winMat);
    }
    // Door
    const dx = x + Math.floor(w * 0.5);
    this.set(dx, y, z + d - 1, MAT.WOOD_DARK);
    this.set(dx, y + 1, z + d - 1, MAT.WOOD_DARK);
    // Optional market awning
    if (awningMat) {
      const az = awningSide > 0 ? z + d : z - 1;
      for (let lx = x + 1; lx < x + w - 1; lx++) {
        this.set(lx, y + 2, az, lx % 2 === 0 ? awningMat : MAT.BANNER_WHITE);
      }
    }
    // Pitched roof
    const rh = Math.max(3, Math.ceil((axis === 'x' ? d : w) * 0.55));
    this.addPitchedRoof(x, y + h, z, w, d, rh, roofMat, roofAlt, wallMat, axis);
    // Small chimney
    this.set(x + 1, y + h + Math.max(1, rh - 2), z + 1, MAT.COBBLESTONE);
    this.set(x + 1, y + h + Math.max(2, rh - 1), z + 1, MAT.COBBLESTONE);
  }
}

// Compute classic 4-neighbor vertex AO value (0 = occluded .. 3 = open)
function vertexAO(side1, side2, corner) {
  if (side1 && side2) return 0;
  return 3 - (side1 + side2 + corner);
}

// AO-aware Greedy Mesher producing separate opaque and water mesh buffers.
// Each mesh object: { pos: Int16Array, normAO: Int8Array, color: Uint8Array, indices: Uint32Array, vertexCount, indexCount, bounds }
export function meshVoxelGrid(grid, skipWater = false) {
  const opaque = createBuilder();
  const water = createBuilder();

  if (grid.maxX < grid.minX) {
    return { opaque: finalizeBuilder(opaque), water: finalizeBuilder(water) };
  }

  const sx = grid.sx, sy = grid.sy, sz = grid.sz;
  const data = grid.data;
  const dims = [sx, sy, sz];
  const minB = [grid.minX, grid.minY, grid.minZ];
  const maxB = [grid.maxX, grid.maxY, grid.maxZ];

  const isSol = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return 0;
    return isOpaque(data[x + sx * (y + sy * z)]) ? 1 : 0;
  };
  const getVal = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return 0;
    return data[x + sx * (y + sy * z)];
  };

  // Sweep all 3 axes, both directions
  // Face key encodes matId + 4 AO corners (12 bits) => 20 bits fits cleanly in Int32!
  const maxPlane = Math.max(sx * sy, sy * sz, sx * sz);
  const mask = new Int32Array(maxPlane);

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const du = dims[u];
    const dv = dims[v];
    const uMin = minB[u], uMax = maxB[u];
    const vMin = minB[v], vMax = maxB[v];
    const dMin = minB[d], dMax = maxB[d];

    const x = [0, 0, 0];
    const q = [0, 0, 0];
    q[d] = 1;

    for (let pass = 0; pass < 2; pass++) {
      // pass 0 = negative face (back facing), pass 1 = positive face
      const backFace = pass === 0;
      const nSign = backFace ? -1 : 1;
      const nx = q[0] * nSign;
      const ny = q[1] * nSign;
      const nz = q[2] * nSign;

      // Neighbor slice offset
      for (let slice = dMin; slice <= dMax; slice++) {
        x[d] = slice;
        let anyFace = false;
        // Build mask for this slice
        for (let j = vMin; j <= vMax; j++) {
          x[v] = j;
          const rowOff = j * du;
          for (let i = uMin; i <= uMax; i++) {
            x[u] = i;
            const mat = getVal(x[0], x[1], x[2]);
            if (mat === 0) {
              mask[rowOff + i] = 0;
              continue;
            }
            const matW = isWater(mat);
            if (matW && skipWater) {
              mask[rowOff + i] = 0;
              continue;
            }
            const nX = x[0] + nx;
            const nY = x[1] + ny;
            const nZ = x[2] + nz;
            const nMat = getVal(nX, nY, nZ);
            // Face visible if neighbor is empty, or if opaque faces water
            let visible = false;
            if (nMat === 0) {
              visible = true;
            } else if (!matW && isWater(nMat)) {
              visible = true;
            }
            if (!visible) {
              mask[rowOff + i] = 0;
              continue;
            }

            let aoKey = 0;
            if (!matW) {
              // Sample 8 neighbors in the neighbor plane (nX, nY, nZ)
              const su = [0, 0, 0]; su[u] = 1;
              const sv = [0, 0, 0]; sv[v] = 1;
              const s_n1u = isSol(nX - su[0], nY - su[1], nZ - su[2]);
              const s_p1u = isSol(nX + su[0], nY + su[1], nZ + su[2]);
              const s_n1v = isSol(nX - sv[0], nY - sv[1], nZ - sv[2]);
              const s_p1v = isSol(nX + sv[0], nY + sv[1], nZ + sv[2]);
              const s_nn = isSol(nX - su[0] - sv[0], nY - su[1] - sv[1], nZ - su[2] - sv[2]);
              const s_pn = isSol(nX + su[0] - sv[0], nY + su[1] - sv[1], nZ + su[2] - sv[2]);
              const s_pp = isSol(nX + su[0] + sv[0], nY + su[1] + sv[1], nZ + su[2] + sv[2]);
              const s_np = isSol(nX - su[0] + sv[0], nY - su[1] + sv[1], nZ - su[2] + sv[2]);
              // 4 corners: (0,0), (1,0), (1,1), (0,1)
              const a00 = vertexAO(s_n1u, s_n1v, s_nn);
              const a10 = vertexAO(s_p1u, s_n1v, s_pn);
              const a11 = vertexAO(s_p1u, s_p1v, s_pp);
              const a01 = vertexAO(s_n1u, s_p1v, s_np);
              aoKey = a00 | (a10 << 2) | (a11 << 4) | (a01 << 6);
            } else {
              // Full bright uniform AO for water
              aoKey = 255;
            }
            mask[rowOff + i] = mat | (aoKey << 8);
            anyFace = true;
          }
        }

        if (!anyFace) continue;

        // Greedy merge rectangles inside [uMin..uMax] x [vMin..vMax]
        const planeCoord = slice + (backFace ? 0 : 1);
        for (let j = vMin; j <= vMax; j++) {
          const rowOff = j * du;
          for (let i = uMin; i <= uMax; ) {
            const key = mask[rowOff + i];
            if (key === 0) {
              i++;
              continue;
            }
            // Width along u
            let w = 1;
            while (i + w <= uMax && mask[rowOff + i + w] === key) w++;
            // Height along v
            let h = 1;
            outer: while (j + h <= vMax) {
              const rNext = (j + h) * du;
              for (let k = 0; k < w; k++) {
                if (mask[rNext + i + k] !== key) break outer;
              }
              h++;
            }
            // Clear merged mask region
            for (let l = 0; l < h; l++) {
              const rClr = (j + l) * du + i;
              for (let k = 0; k < w; k++) mask[rClr + k] = 0;
            }

            const matId = key & 0xff;
            const aoKey = key >>> 8;
            const a00 = Math.round(((aoKey & 3) / 3) * 127);
            const a10 = Math.round((((aoKey >> 2) & 3) / 3) * 127);
            const a11 = Math.round((((aoKey >> 4) & 3) / 3) * 127);
            const a01 = Math.round((((aoKey >> 6) & 3) / 3) * 127);

            const p = PALETTE[matId] || PALETTE[1];
            const packedMat = (p[3] & 15) | ((p[4] & 255) << 4);
            const dst = isWater(matId) ? water : opaque;

            const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0], v3 = [0, 0, 0];
            v0[d] = planeCoord; v0[u] = i;     v0[v] = j;
            v1[d] = planeCoord; v1[u] = i + w; v1[v] = j;
            v2[d] = planeCoord; v2[u] = i + w; v2[v] = j + h;
            v3[d] = planeCoord; v3[u] = i;     v3[v] = j + h;

            // Emit 4 verts, respecting winding order and diagonal flip for smooth AO
            const base = dst.vCount;
            pushVert(dst, v0[0], v0[1], v0[2], packedMat, nx, ny, nz, a00, p[0], p[1], p[2], p[5]);
            pushVert(dst, v1[0], v1[1], v1[2], packedMat, nx, ny, nz, a10, p[0], p[1], p[2], p[5]);
            pushVert(dst, v2[0], v2[1], v2[2], packedMat, nx, ny, nz, a11, p[0], p[1], p[2], p[5]);
            pushVert(dst, v3[0], v3[1], v3[2], packedMat, nx, ny, nz, a01, p[0], p[1], p[2], p[5]);

            const flip = (a00 + a11) < (a10 + a01);
            // Cross((u), (v)) points along +d because (d, u, v) is a right-handed cyclic permutation!
            if (!backFace) {
              if (!flip) {
                pushTri(dst, base, base + 1, base + 2);
                pushTri(dst, base, base + 2, base + 3);
              } else {
                pushTri(dst, base + 1, base + 2, base + 3);
                pushTri(dst, base + 1, base + 3, base);
              }
            } else {
              if (!flip) {
                pushTri(dst, base, base + 2, base + 1);
                pushTri(dst, base, base + 3, base + 2);
              } else {
                pushTri(dst, base + 1, base + 3, base + 2);
                pushTri(dst, base + 1, base, base + 3);
              }
            }

            i += w;
          }
        }
      }
    }
  }

  return {
    opaque: finalizeBuilder(opaque),
    water: finalizeBuilder(water),
  };
}

function createBuilder() {
  return {
    pos: [],
    norm: [],
    col: [],
    idx: [],
    vCount: 0,
    minX: Infinity, minY: Infinity, minZ: Infinity,
    maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
  };
}

function pushVert(b, x, y, z, mat, nx, ny, nz, ao, r, g, bl, a) {
  b.pos.push(x, y, z, mat);
  b.norm.push(nx, ny, nz, ao);
  b.col.push(r, g, bl, a);
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (z < b.minZ) b.minZ = z;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
  if (z > b.maxZ) b.maxZ = z;
  b.vCount++;
}

function pushTri(b, i0, i1, i2) {
  b.idx.push(i0, i1, i2);
}

function finalizeBuilder(b) {
  if (b.vCount === 0) return null;
  return {
    pos: new Int16Array(b.pos),
    norm: new Int8Array(b.norm),
    col: new Uint8Array(b.col),
    idx: b.vCount < 65535 ? new Uint16Array(b.idx) : new Uint32Array(b.idx),
    useUint32: b.vCount >= 65535,
    vertexCount: b.vCount,
    indexCount: b.idx.length,
    min: [b.minX, b.minY, b.minZ],
    max: [b.maxX, b.maxY, b.maxZ],
  };
}
