/* Voxel storage, procedural sculpting primitives, and ambient-occlusion face mesher. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const C = P.C;

  // Face definitions: outward normal + 4 corners in counter-clockwise order.
  const FACES = [
    { d: [ 1, 0, 0], corners: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
    { d: [-1, 0, 0], corners: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]] },
    { d: [ 0, 1, 0], corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
    { d: [ 0,-1, 0], corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
    { d: [ 0, 0, 1], corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
    { d: [ 0, 0,-1], corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] }
  ];
  const AO_LEVEL = [0.54, 0.71, 0.86, 1.0];
  const FACE_SHADE = [0.92, 0.86, 1.03, 0.64, 0.95, 0.82];

  // Material classification inferred from palette index.
  // 0 solid, 1 emissive window, 2 water, 3 cloth wave, 4 aether glow
  const MAT = new Uint8Array(128);
  for (let i = 28; i <= 30; i++) MAT[i] = 1;
  for (let i = 72; i <= 75; i++) MAT[i] = 2;
  for (let i = 31; i <= 34; i++) MAT[i] = 3;
  MAT[C.sail] = 3;
  for (let i = 87; i <= 91; i++) MAT[i] = 4; // vivid aether glow

  class VoxelGrid {
    constructor(sx, sy, sz, origin) {
      this.sx = sx; this.sy = sy; this.sz = sz;
      this.origin = origin || [0, 0, 0]; // world position of voxel (0,0,0) corner
      this.data = new Uint8Array(sx * sy * sz);
      this.count = 0;
    }
    idx(x, y, z) { return (y * this.sz + z) * this.sx + x; }
    inside(x, y, z) {
      return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
    }
    get(x, y, z) {
      if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0;
      return this.data[(y * this.sz + z) * this.sx + x];
    }
    set(x, y, z, c) {
      x |= 0; y |= 0; z |= 0;
      if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return;
      const i = (y * this.sz + z) * this.sx + x;
      const old = this.data[i];
      if (old === 0 && c !== 0) this.count++;
      else if (old !== 0 && c === 0) this.count--;
      this.data[i] = c;
    }
    box(x0, y0, z0, x1, y1, z1, c) {
      if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
      if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
      if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
      x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); z0 = Math.max(0, z0 | 0);
      x1 = Math.min(this.sx - 1, x1 | 0); y1 = Math.min(this.sy - 1, y1 | 0); z1 = Math.min(this.sz - 1, z1 | 0);
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const row = (y * this.sz + z) * this.sx;
          for (let x = x0; x <= x1; x++) {
            const i = row + x;
            if (this.data[i] === 0 && c !== 0) this.count++;
            else if (this.data[i] !== 0 && c === 0) this.count--;
            this.data[i] = c;
          }
        }
      }
    }
    hollowBox(x0, y0, z0, x1, y1, z1, wall, c, floor, roof) {
      this.box(x0, y0, z0, x1, y0 + wall - 1, z1, c);
      this.box(x0, y1 - wall + 1, z0, x1, y1, z1, c);
      this.box(x0, y0, z0, x0 + wall - 1, y1, z1, c);
      this.box(x1 - wall + 1, y0, z0, x1, y1, z1, c);
      if (floor) this.box(x0 + wall, y0, z0 + wall, x1 - wall, y0, z1 - wall, floor);
      if (roof) this.box(x0 + wall, y1, z0 + wall, x1 - wall, y1, z1 - wall, roof);
    }
    // Stepped pyramid/conical roof with deep blue tiles.
    pyramidRoof(cx, cz, y0, half, height, c, cAlternate) {
      for (let dy = 0; dy <= height; dy++) {
        const r = Math.max(0, Math.round(half * (1 - dy / (height + 0.6))));
        const col = (cAlternate && (dy & 1)) ? cAlternate : c;
        this.box(cx - r, y0 + dy, cz - r, cx + r, y0 + dy, cz + r, col);
      }
    }
    invertedRoof(cx, cz, yTop, half, height, c, cAlternate) {
      for (let dy = 0; dy <= height; dy++) {
        const r = Math.max(0, Math.round(half * (1 - dy / (height + 0.6))));
        const col = (cAlternate && (dy & 1)) ? cAlternate : c;
        this.box(cx - r, yTop - dy, cz - r, cx + r, yTop - dy, cz + r, col);
      }
    }
    gableRoof(x0, x1, z0, z1, y0, height, alongZ, c, trim) {
      const span = alongZ ? (z1 - z0) : (x1 - x0);
      const half = Math.ceil(span / 2);
      // Solid pitched roof body: slopes up toward the ridge.
      for (let y = y0; y <= y0 + height; y++) {
        const t = (y - y0) / Math.max(1, height);
        const shrink = Math.round((1 - t) * half * 0.9);
        if (alongZ) {
          const a = x0 + shrink, b = x1 - shrink;
          if (a <= b) this.box(a, y, z0, b, y, z1, c);
          if (trim && (y === y0 || y === y0 + height)) {
            this.box(a, y, z0, b, y, z0, trim);
            this.box(a, y, z1, b, y, z1, trim);
          }
        } else {
          const a = z0 + shrink, b = z1 - shrink;
          if (a <= b) this.box(x0, y, a, x1, y, b, c);
          if (trim && (y === y0 || y === y0 + height)) {
            this.box(x0, y, a, x0, y, b, trim);
            this.box(x1, y, a, x1, y, b, trim);
          }
        }
      }
    }
    // Round or pointed arch cutout along an axis (carves air).
    carveArchX(x0, x1, yBase, z0, z1, width, height) {
      const zc = (z0 + z1) / 2;
      for (let y = yBase; y <= yBase + height; y++) {
        const t = (y - yBase) / Math.max(1, height);
        const half = Math.max(0, Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * width));
        this.box(x0, y, Math.round(zc - half), x1, y, Math.round(zc + half), 0);
      }
    }
    carveArchZ(z0, z1, yBase, x0, x1, width, height) {
      const xc = (x0 + x1) / 2;
      for (let y = yBase; y <= yBase + height; y++) {
        const t = (y - yBase) / Math.max(1, height);
        const half = Math.max(0, Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * width));
        this.box(Math.round(xc - half), y, z0, Math.round(xc + half), y, z1, 0);
      }
    }
    // Exposed face counter for diagnostics.
    exposedFaces() {
      let n = 0;
      for (let y = 0; y < this.sy; y++)
        for (let z = 0; z < this.sz; z++)
          for (let x = 0; x < this.sx; x++) {
            const c = this.get(x, y, z);
            if (!c) continue;
            for (let f = 0; f < 6; f++) {
              const d = FACES[f].d;
              if (!this.get(x + d[0], y + d[1], z + d[2])) n++;
            }
          }
      return n;
    }
  }

  // Pack vertices into 16 bytes: int16 pos(3) + pad, u8 color(4 incl AO), i8 normal(3)+mat.
  function newBucket() {
    return { p: [], c: [], n: [], idx: [], nv: 0 };
  }
  function pushFace(bucket, g, x, y, z, colorIdx, face, chunkOrigin, scale) {
    const d = face.d;
    const base = bucket.nv;
    const nOct = [d[0], d[1], d[2]];
    const mat = MAT[colorIdx] || 0;
    const col = P.varyColor(colorIdx, x, y, z, colorIdx >= 72 && colorIdx <= 77 ? 7 : 12);
    const dir = face.d;

    for (let k = 0; k < 4; k++) {
      const corner = face.corners[k];
      const vx = x + corner[0], vy = y + corner[1], vz = z + corner[2];
      // Ambient occlusion from the three neighbors one step along the face normal.
      let side1 = 0, side2 = 0, diag = 0;
      let t1 = -1, t2 = -1;
      for (let a = 0; a < 3; a++) {
        if (dir[a] === 0) { if (t1 < 0) t1 = a; else t2 = a; }
      }
      const baseX = x + dir[0], baseY = y + dir[1], baseZ = z + dir[2];
      const s1 = [baseX, baseY, baseZ], s2 = [baseX, baseY, baseZ], cr = [baseX, baseY, baseZ];
      s1[t1] += corner[t1] ? 1 : -1;
      s2[t2] += corner[t2] ? 1 : -1;
      cr[t1] = s1[t1]; cr[t2] = s2[t2];
      side1 = g.get(s1[0], s1[1], s1[2]) ? 1 : 0;
      side2 = g.get(s2[0], s2[1], s2[2]) ? 1 : 0;
      diag  = g.get(cr[0], cr[1], cr[2]) ? 1 : 0;
      const ao = (side1 && side2) ? 0 : (3 - (side1 + side2 + diag));
      const shade = AO_LEVEL[ao] * FACE_SHADE[face === FACES[0] ? 0 : face === FACES[1] ? 1 :
                     face === FACES[2] ? 2 : face === FACES[3] ? 3 : face === FACES[4] ? 4 : 5];
      const fx = (vx - chunkOrigin[0]) * 8;
      const fy = (vy - chunkOrigin[1]) * 8;
      const fz = (vz - chunkOrigin[2]) * 8;
      bucket.p.push(fx, fy, fz);
      bucket.c.push(
        Math.min(255, Math.round(col[0] * shade)),
        Math.min(255, Math.round(col[1] * shade)),
        Math.min(255, Math.round(col[2] * shade)),
        ao
      );
      bucket.n.push(nOct[0], nOct[1], nOct[2], mat);
      bucket.nv++;
    }
    bucket.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function packBucket(bucket, worldOrigin, scale) {
    const nv = bucket.nv;
    if (!nv) return null;
    const bytes = new ArrayBuffer(nv * 16);
    const p16 = new Int16Array(bytes);
    const c8 = new Uint8Array(bytes);
    const p = bucket.p, c = bucket.c, n = bucket.n;
    for (let i = 0; i < nv; i++) {
      p16[i * 8] = p[i * 3];
      p16[i * 8 + 1] = p[i * 3 + 1];
      p16[i * 8 + 2] = p[i * 3 + 2];
      const o = i * 16;
      c8[o + 6] = c[i * 4]; c8[o + 7] = c[i * 4 + 1];
      c8[o + 8] = c[i * 4 + 2]; c8[o + 9] = c[i * 4 + 3];
      const ni = i * 4;
      c8[o + 10] = n[ni]; c8[o + 11] = n[ni + 1];
      c8[o + 12] = n[ni + 2]; c8[o + 13] = n[ni + 3];
    }
    const use32 = nv > 65535;
    const idx = use32 ? new Uint32Array(bucket.idx) : new Uint16Array(bucket.idx);
    // Bounding sphere in world space: chunk origin + half-size cube.
    const cx = worldOrigin[0] + 16 * scale;
    const cy = worldOrigin[1] + 16 * scale;
    const cz = worldOrigin[2] + 16 * scale;
    return {
      vbo: bytes, ibo: idx.buffer, indexType: use32 ? global.WebGL2RenderingContext.UNSIGNED_INT : global.WebGL2RenderingContext.UNSIGNED_SHORT,
      vertexCount: nv, indexCount: bucket.idx.length,
      origin: worldOrigin, scale: scale / 8,
      center: [cx, cy, cz], radius: Math.sqrt(3) * 32 * scale + 2,
      shadows: true
    };
  }

  // Mesh an entire grid into fixed-size spatial chunks for frustum/distance culling.
  function meshGrid(grid, worldScale, chunkVoxels, opts) {
    opts = opts || {};
    const cs = chunkVoxels || 32;
    const nx = Math.ceil(grid.sx / cs), ny = Math.ceil(grid.sy / cs), nz = Math.ceil(grid.sz / cs);
    const buckets = new Map();
    const data = grid.data;
    const sx = grid.sx, sy = grid.sy, sz = grid.sz;
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        const row = (y * sz + z) * sx;
        for (let x = 0; x < sx; x++) {
          const c = data[row + x];
          if (!c) continue;
          const bx = (x / cs) | 0, by = (y / cs) | 0, bz = (z / cs) | 0;
          const key = (by * nz + bz) * nx + bx;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = newBucket();
            bucket.chunkOrigin = [bx * cs, by * cs, bz * cs];
            buckets.set(key, bucket);
          }
          for (let f = 0; f < 6; f++) {
            const face = FACES[f], d = face.d;
            if (!grid.get(x + d[0], y + d[1], z + d[2])) {
              pushFace(bucket, grid, x, y, z, c, face, bucket.chunkOrigin, worldScale);
            }
          }
        }
      }
    }
    const chunks = [];
    for (const bucket of buckets.values()) {
      const co = bucket.chunkOrigin;
      const wo = [
        grid.origin[0] + co[0] * worldScale,
        grid.origin[1] + co[1] * worldScale,
        grid.origin[2] + co[2] * worldScale
      ];
      const packed = packBucket(bucket, wo, worldScale);
      if (packed) {
        packed.shadows = opts.shadows !== false;
        packed.island = opts.island || null;
        chunks.push(packed);
      }
    }
    return chunks;
  }

  // Mesh into a single local-space drawable (for animated airships, windmill sails, birds).
  function meshLocal(grid, worldScale, originVoxel) {
    const o = originVoxel || [grid.sx / 2, grid.sy / 2, grid.sz / 2];
    const bucket = newBucket();
    const data = grid.data, sx = grid.sx, sy = grid.sy, sz = grid.sz;
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        const row = (y * sz + z) * sx;
        for (let x = 0; x < sx; x++) {
          const c = data[row + x];
          if (!c) continue;
          for (let f = 0; f < 6; f++) {
            const face = FACES[f], d = face.d;
            if (!grid.get(x + d[0], y + d[1], z + d[2]))
              pushFace(bucket, grid, x, y, z, c, face, o, worldScale);
          }
        }
      }
    }
    return packBucket(bucket, [0, 0, 0], worldScale);
  }

  global.SM.VOX = { VoxelGrid, meshGrid, meshLocal, FACES, MAT };
})(window);
