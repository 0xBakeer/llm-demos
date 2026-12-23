/** Procedural mesh builder. Vertex layout: pos3, nrm3, col3, emi3, uv2. */

import { transformDir, transformPoint } from "./math.js";

const STRIDE = 14;

export class MeshBuilder {
  constructor() {
    this.v = [];
    this.i = [];
  }

  get vertCount() {
    return this.v.length / STRIDE;
  }

  vertex(px, py, pz, nx, ny, nz, col, emi, u, v) {
    this.v.push(px, py, pz, nx, ny, nz, col[0], col[1], col[2], emi[0], emi[1], emi[2], u, v);
    return this.vertCount - 1;
  }

  tri(a, b, c) {
    this.i.push(a, b, c);
  }

  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }

  addFace(pts, nrm, col, emi, uvs) {
    const base = this.vertCount;
    for (let k = 0; k < 4; k++) {
      const p = pts[k];
      const uv = uvs ? uvs[k] : [k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0];
      this.vertex(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2], col, emi, uv[0], uv[1]);
    }
    this.quad(base, base + 1, base + 2, base + 3);
  }

  append(other, matrix) {
    const base = this.vertCount;
    const src = other.v;
    for (let i = 0; i < src.length; i += STRIDE) {
      let px = src[i];
      let py = src[i + 1];
      let pz = src[i + 2];
      let nx = src[i + 3];
      let ny = src[i + 4];
      let nz = src[i + 5];
      if (matrix) {
        const p = transformPoint(matrix, px, py, pz);
        const n = transformDir(matrix, nx, ny, nz);
        const len = Math.hypot(n[0], n[1], n[2]) || 1;
        px = p[0];
        py = p[1];
        pz = p[2];
        nx = n[0] / len;
        ny = n[1] / len;
        nz = n[2] / len;
      }
      this.v.push(
        px, py, pz, nx, ny, nz,
        src[i + 6], src[i + 7], src[i + 8],
        src[i + 9], src[i + 10], src[i + 11],
        src[i + 12], src[i + 13]
      );
    }
    for (let k = 0; k < other.i.length; k++) this.i.push(other.i[k] + base);
  }

  pack() {
    const verts = new Float32Array(this.v);
    const Index = this.vertCount > 65535 ? Uint32Array : Uint16Array;
    return { interleaved: verts, indices: new Index(this.i) };
  }
}

const ZERO = [0, 0, 0];

export function addBox(b, cx, cy, cz, sx, sy, sz, col, emi = ZERO) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const faces = [
    { n: [0, 0, 1], p: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], p: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], p: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], p: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], p: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], p: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];
  for (const f of faces) {
    const pts = f.p.map((q) => [q[0] + cx, q[1] + cy, q[2] + cz]);
    b.addFace(pts, f.n, col, emi);
  }
}

export function addCylinder(b, cx, cy, cz, radius, height, segs, col, emi = ZERO, capTop = true, capBot = true) {
  const y0 = cy - height * 0.5;
  const y1 = cy + height * 0.5;
  const ring0 = [];
  const ring1 = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    const u = i / segs;
    ring0.push(b.vertex(cx + x * radius, y0, cz + z * radius, x, 0, z, col, emi, u, 0));
    ring1.push(b.vertex(cx + x * radius, y1, cz + z * radius, x, 0, z, col, emi, u, 1));
  }
  for (let i = 0; i < segs; i++) {
    b.quad(ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]);
  }
  if (capTop) {
    const c = b.vertex(cx, y1, cz, 0, 1, 0, col, emi, 0.5, 0.5);
    const rim = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      rim.push(b.vertex(cx + Math.cos(a) * radius, y1, cz + Math.sin(a) * radius, 0, 1, 0, col, emi, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5));
    }
    for (let i = 0; i < segs; i++) b.tri(c, rim[i], rim[i + 1]);
  }
  if (capBot) {
    const c = b.vertex(cx, y0, cz, 0, -1, 0, col, emi, 0.5, 0.5);
    const rim = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      rim.push(b.vertex(cx + Math.cos(a) * radius, y0, cz + Math.sin(a) * radius, 0, -1, 0, col, emi, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5));
    }
    for (let i = 0; i < segs; i++) b.tri(c, rim[i + 1], rim[i]);
  }
}

export function addCone(b, cx, cy, cz, radius, height, segs, col, emi = ZERO) {
  const y0 = cy;
  const y1 = cy + height;
  const tip = [cx, y1, cz];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * radius, y0, cz + Math.sin(a0) * radius];
    const p1 = [cx + Math.cos(a1) * radius, y0, cz + Math.sin(a1) * radius];
    const nx = Math.cos((a0 + a1) * 0.5);
    const nz = Math.sin((a0 + a1) * 0.5);
    const ny = radius / Math.max(height, 0.001);
    const len = Math.hypot(nx, ny, nz) || 1;
    const base = b.vertCount;
    b.vertex(p0[0], p0[1], p0[2], nx / len, ny / len, nz / len, col, emi, i / segs, 0);
    b.vertex(p1[0], p1[1], p1[2], nx / len, ny / len, nz / len, col, emi, (i + 1) / segs, 0);
    b.vertex(tip[0], tip[1], tip[2], nx / len, ny / len, nz / len, col, emi, (i + 0.5) / segs, 1);
    b.tri(base, base + 1, base + 2);
  }
  const c = b.vertex(cx, y0, cz, 0, -1, 0, col, emi, 0.5, 0.5);
  const rim = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    rim.push(b.vertex(cx + Math.cos(a) * radius, y0, cz + Math.sin(a) * radius, 0, -1, 0, col, emi, 0, 0));
  }
  for (let i = 0; i < segs; i++) b.tri(c, rim[i + 1], rim[i]);
}

export function addSphere(b, cx, cy, cz, radius, stacks, slices, col, emi = ZERO) {
  const grid = [];
  for (let y = 0; y <= stacks; y++) {
    const v = y / stacks;
    const phi = v * Math.PI;
    const row = [];
    for (let x = 0; x <= slices; x++) {
      const u = x / slices;
      const th = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(th);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(th);
      row.push(b.vertex(cx + nx * radius, cy + ny * radius, cz + nz * radius, nx, ny, nz, col, emi, u, v));
    }
    grid.push(row);
  }
  for (let y = 0; y < stacks; y++) {
    for (let x = 0; x < slices; x++) {
      b.quad(grid[y][x], grid[y][x + 1], grid[y + 1][x + 1], grid[y + 1][x]);
    }
  }
}

export function addDisk(b, cx, cy, cz, radius, segs, col, emi = ZERO, up = true) {
  const ny = up ? 1 : -1;
  const c = b.vertex(cx, cy, cz, 0, ny, 0, col, emi, 0.5, 0.5);
  const rim = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    rim.push(
      b.vertex(
        cx + Math.cos(a) * radius,
        cy,
        cz + Math.sin(a) * radius,
        0, ny, 0, col, emi,
        0.5 + Math.cos(a) * 0.5,
        0.5 + Math.sin(a) * 0.5
      )
    );
  }
  for (let i = 0; i < segs; i++) {
    if (up) b.tri(c, rim[i], rim[i + 1]);
    else b.tri(c, rim[i + 1], rim[i]);
  }
}

export function addTorus(b, cx, cy, cz, radius, tube, segs, sides, col, emi = ZERO) {
  const grid = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const th = u * Math.PI * 2;
    const cxr = Math.cos(th);
    const czr = Math.sin(th);
    const row = [];
    for (let j = 0; j <= sides; j++) {
      const v = j / sides;
      const ph = v * Math.PI * 2;
      const nx = Math.cos(ph) * cxr;
      const ny = Math.sin(ph);
      const nz = Math.cos(ph) * czr;
      row.push(
        b.vertex(
          cx + (radius + tube * Math.cos(ph)) * cxr,
          cy + tube * Math.sin(ph),
          cz + (radius + tube * Math.cos(ph)) * czr,
          nx, ny, nz, col, emi, u, v
        )
      );
    }
    grid.push(row);
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      b.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
    }
  }
}

export function addRoof(b, cx, cy, cz, sx, sy, sz, col, emi = ZERO) {
  const hx = sx * 0.5;
  const hz = sz * 0.5;
  const y0 = cy;
  const y1 = cy + sy;
  const faces = [
    { p: [[-hx, y0, hz], [hx, y0, hz], [hx, y1, 0], [-hx, y1, 0]], n: [0, hz, sy] },
    { p: [[hx, y0, -hz], [-hx, y0, -hz], [-hx, y1, 0], [hx, y1, 0]], n: [0, hz, -sy] },
  ];
  for (const f of faces) {
    const len = Math.hypot(f.n[0], f.n[1], f.n[2]) || 1;
    const n = [f.n[0] / len, f.n[1] / len, f.n[2] / len];
    const pts = f.p.map((q) => [q[0] + cx, q[1], q[2] + cz]);
    b.addFace(pts, n, col, emi);
  }
  const gableL = [
    [cx - hx, y0, cz + hz],
    [cx - hx, y0, cz - hz],
    [cx - hx, y1, cz],
    [cx - hx, y1, cz],
  ];
  b.addFace(gableL, [-1, 0, 0], col, emi);
  const gableR = [
    [cx + hx, y0, cz - hz],
    [cx + hx, y0, cz + hz],
    [cx + hx, y1, cz],
    [cx + hx, y1, cz],
  ];
  b.addFace(gableR, [1, 0, 0], col, emi);
}

export function addQuad(b, pts, nrm, col, emi = ZERO, uvs) {
  b.addFace(pts, nrm, col, emi, uvs);
}

export function addPrismArch(b, cx, cy, cz, width, height, depth, thickness, col, emi, segs = 18) {
  const hw = width * 0.5;
  const inner = hw - thickness;
  const spring = cy + height - hw;
  for (let i = 0; i < segs; i++) {
    const a0 = Math.PI * (i / segs);
    const a1 = Math.PI * ((i + 1) / segs);
    const ox0 = Math.cos(a0) * hw;
    const oy0 = Math.sin(a0) * hw;
    const ox1 = Math.cos(a1) * hw;
    const oy1 = Math.sin(a1) * hw;
    const ix0 = Math.cos(a0) * inner;
    const iy0 = Math.sin(a0) * inner;
    const ix1 = Math.cos(a1) * inner;
    const iy1 = Math.sin(a1) * inner;
    const z0 = cz - depth * 0.5;
    const z1 = cz + depth * 0.5;
    const n0 = [Math.cos((a0 + a1) * 0.5), Math.sin((a0 + a1) * 0.5), 0];
    b.addFace(
      [
        [cx + ox0, spring + oy0, z1],
        [cx + ox1, spring + oy1, z1],
        [cx + ix1, spring + iy1, z1],
        [cx + ix0, spring + iy0, z1],
      ],
      [0, 0, 1],
      col,
      emi
    );
    b.addFace(
      [
        [cx + ox1, spring + oy1, z0],
        [cx + ox0, spring + oy0, z0],
        [cx + ix0, spring + iy0, z0],
        [cx + ix1, spring + iy1, z0],
      ],
      [0, 0, -1],
      col,
      emi
    );
    b.addFace(
      [
        [cx + ox0, spring + oy0, z0],
        [cx + ox1, spring + oy1, z0],
        [cx + ox1, spring + oy1, z1],
        [cx + ox0, spring + oy0, z1],
      ],
      n0,
      col,
      emi
    );
  }
  addBox(b, cx - hw + thickness * 0.5, cy + (height - hw) * 0.5, cz, thickness, height - hw, depth, col, emi);
  addBox(b, cx + hw - thickness * 0.5, cy + (height - hw) * 0.5, cz, thickness, height - hw, depth, col, emi);
}
