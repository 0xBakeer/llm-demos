// Procedural geometry builder. Vertex layout (14 floats):
// pos(3) normal(3) uv(2) color(3) material(3: roughness, metalness, patternId)

export const PATTERN = {
  MARBLE: 0,
  OBSIDIAN: 1,
  GOLD: 2,
  PORCELAIN: 3,
  COBALT: 4,
  GEM: 5,
  FLOOR: 6,
  CRYSTAL: 7,
};

export function matPar(roughness, metalness, pattern) {
  return [roughness, metalness, pattern];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export class MeshBuilder {
  constructor() { this.data = []; }

  vertex(p, n, uv, color, mat) {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1],
      color[0], color[1], color[2], mat[0], mat[1], mat[2]);
  }

  tri(a, b, c, color, mat, uvA = [0, 0], uvB = [1, 0], uvC = [0.5, 1]) {
    const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    this.vertex(a, n, uvA, color, mat);
    this.vertex(b, n, uvB, color, mat);
    this.vertex(c, n, uvC, color, mat);
  }

  quad(a, b, c, d, color, mat, uvScale = 1) {
    const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    const u0 = [0, 0], u1 = [uvScale, 0], u2 = [uvScale, uvScale], u3 = [0, uvScale];
    this.vertex(a, n, u0, color, mat);
    this.vertex(b, n, u1, color, mat);
    this.vertex(c, n, u2, color, mat);
    this.vertex(a, n, u0, color, mat);
    this.vertex(c, n, u2, color, mat);
    this.vertex(d, n, u3, color, mat);
  }

  // Axis-aligned box rotated around Y by yaw; center (cx,cy,cz), size (sx,sy,sz)
  box(cx, cy, cz, sx, sy, sz, color, mat, yaw = 0, uvScale = 1) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const a = p(-hx, -hy, -hz), b = p(hx, -hy, -hz), cc = p(hx, hy, -hz), d = p(-hx, hy, -hz);
    const e = p(-hx, -hy, hz), f = p(hx, -hy, hz), g = p(hx, hy, hz), h = p(-hx, hy, hz);
    this.quad(e, f, g, h, color, mat, uvScale); // +Z
    this.quad(b, a, d, cc, color, mat, uvScale); // -Z
    this.quad(f, b, cc, g, color, mat, uvScale); // +X
    this.quad(a, e, h, d, color, mat, uvScale); // -X
    this.quad(d, h, g, cc, color, mat, uvScale); // +Y
    this.quad(a, b, f, e, color, mat, uvScale); // -Y
  }

  // Sloped box deck between two 3D points (top surface follows the slope)
  slab(p0, p1, width, thick, color, mat) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const horiz = Math.hypot(dx, dz) || 1;
    const rx = -dz / horiz, rz = dx / horiz; // right vector
    const hw = width * 0.5;
    const t0 = [
      [p0[0] - rx * hw, p0[1], p0[2] - rz * hw],
      [p0[0] + rx * hw, p0[1], p0[2] + rz * hw],
    ];
    const t1 = [
      [p1[0] - rx * hw, p1[1], p1[2] - rz * hw],
      [p1[0] + rx * hw, p1[1], p1[2] + rz * hw],
    ];
    const b0 = [t0[0][0], t0[0][1] - thick, t0[0][2]];
    const b0b = [t0[1][0], t0[1][1] - thick, t0[1][2]];
    const b1 = [t1[0][0], t1[0][1] - thick, t1[0][2]];
    const b1b = [t1[1][0], t1[1][1] - thick, t1[1][2]];
    this.quad(t0[0], t0[1], t1[1], t1[0], color, mat);
    this.quad(b0b, b0, b1, b1b, color, mat);
    this.quad(b0, t0[0], t1[0], b1, color, mat);
    this.quad(t0[1], b0b, b1b, t1[1], color, mat);
    this.quad(t1[0], t1[1], b1b, b1, color, mat);
    this.quad(b0, b0b, t0[1], t0[0], color, mat);
  }

  // Swept curved ribbon/deck along a polyline of center-top points
  sweep(points, width, thick, color, mat, railColor = null) {
    for (let i = 0; i < points.length - 1; i++) {
      this.slab(points[i], points[i + 1], width, thick, color, mat);
      if (railColor && i % 2 === 0) {
        const a = points[i], b = points[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const h = Math.hypot(dx, dz) || 1;
        const rx = -dz / h * width * 0.48, rz = dx / h * width * 0.48;
        const rg = matPar(0.22, 0.92, PATTERN.GOLD);
        this.box(a[0] + rx, a[1] + 0.05, a[2] + rz, 0.09, 0.14, 0.09, railColor, rg);
        this.box(a[0] - rx, a[1] + 0.05, a[2] - rz, 0.09, 0.14, 0.09, railColor, rg);
      }
    }
  }

  cylinder(cx, cy, cz, rBottom, rTop, h, segs, color, mat, capTop = true, capBottom = true) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p0 = [cx + c0 * rBottom, cy, cz + s0 * rBottom];
      const p1 = [cx + c1 * rBottom, cy, cz + s1 * rBottom];
      const p2 = [cx + c1 * rTop, cy + h, cz + s1 * rTop];
      const p3 = [cx + c0 * rTop, cy + h, cz + s0 * rTop];
      this.quad(p0, p1, p2, p3, color, mat, 1);
      if (capTop) this.tri([cx, cy + h, cz], p2, p3, color, mat);
      if (capBottom) this.tri([cx, cy, cz], p0, p1, color, mat);
    }
  }

  // Fluted classical column with base and capital
  column(cx, cy, cz, r, h, color, mat, goldColor) {
    const gm = matPar(0.2, 0.95, PATTERN.GOLD);
    this.box(cx, cy + 0.14, cz, r * 2.7, 0.28, r * 2.7, color, mat);
    this.box(cx, cy + 0.32, cz, r * 2.35, 0.1, r * 2.35, goldColor, gm);
    const flutes = 16;
    const shaftH = h - 0.85;
    for (let i = 0; i < flutes; i++) {
      const a0 = (i / flutes) * Math.PI * 2;
      const a1 = ((i + 1) / flutes) * Math.PI * 2;
      const rMod = 1 + 0.035 * Math.cos((a0 + a1) * flutes * 0.5);
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p0 = [cx + c0 * r * rMod, cy + 0.37, cz + s0 * r * rMod];
      const p1 = [cx + c1 * r * rMod, cy + 0.37, cz + s1 * r * rMod];
      const p2 = [cx + c1 * r * 0.93 * rMod, cy + 0.37 + shaftH, cz + s1 * r * 0.93 * rMod];
      const p3 = [cx + c0 * r * 0.93 * rMod, cy + 0.37 + shaftH, cz + s0 * r * 0.93 * rMod];
      this.quad(p0, p1, p2, p3, color, mat);
    }
    this.box(cx, cy + h - 0.38, cz, r * 2.4, 0.14, r * 2.4, goldColor, gm);
    this.box(cx, cy + h - 0.16, cz, r * 2.85, 0.24, r * 2.85, color, mat);
  }

  // Semicircular arch ring in the vertical plane defined by angle around Y
  arch(cx, cy, cz, radius, tube, start, end, segs, ringSegs, yaw, color, mat) {
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const at = (theta, phi, rad) => {
      const x = Math.cos(theta) * (radius + Math.cos(phi) * rad);
      const y = Math.sin(theta) * (radius + Math.cos(phi) * rad);
      const z = Math.sin(phi) * rad;
      return [cx + x * cY + z * sY, cy + y, cz - x * sY + z * cY];
    };
    for (let i = 0; i < segs; i++) {
      const t0 = start + (end - start) * (i / segs);
      const t1 = start + (end - start) * ((i + 1) / segs);
      for (let j = 0; j < ringSegs; j++) {
        const p0 = (j / ringSegs) * Math.PI * 2;
        const p1 = ((j + 1) / ringSegs) * Math.PI * 2;
        this.quad(at(t0, p0, tube), at(t1, p0, tube), at(t1, p1, tube), at(t0, p1, tube), color, mat);
      }
    }
  }

  // Flat circular disc / ring in XZ plane
  disc(cx, cy, cz, rInner, rOuter, segs, color, mat) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (rInner < 1e-5) {
        this.tri([cx, cy, cz], [cx + c1 * rOuter, cy, cz + s1 * rOuter],
          [cx + c0 * rOuter, cy, cz + s0 * rOuter], color, mat);
      } else {
        this.quad(
          [cx + c0 * rInner, cy, cz + s0 * rInner],
          [cx + c1 * rInner, cy, cz + s1 * rInner],
          [cx + c1 * rOuter, cy, cz + s1 * rOuter],
          [cx + c0 * rOuter, cy, cz + s0 * rOuter], color, mat);
      }
    }
  }

  toFloat32() { return new Float32Array(this.data); }
}

// Beveled domino mesh: local origin at bottom-center, +Y up, +Z fall direction.
// x in [-w/2, w/2], y in [0, h], z in [-t/2, t/2]. Chamfered on all edges.
export function buildBeveledDomino(w = 0.40, h = 0.86, t = 0.13, bevel = 0.018) {
  const b = new MeshBuilder();
  const hx = w * 0.5, hy = h * 0.5, hz = t * 0.5;
  const center = [0, hy, 0];

  // Chamfered box: 6 inset faces, 12 edge bevels, 8 corner chamfers.
  // Outward winding is derived automatically from the box centroid.
  const white = [1, 1, 1];
  const mat = matPar(0.16, 0.06, 0);
  const outward = (pts) => {
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const n = pts.length;
    const dir = [cx / n - center[0], cy / n - center[1], cz / n - center[2]];
    const e1 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
    const e2 = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
    const fn = cross(e1, e2);
    const d = fn[0] * dir[0] + fn[1] * dir[1] + fn[2] * dir[2];
    return d < 0 ? [pts[0], pts[pts.length - 1], ...pts.slice(1, -1).reverse()] : pts;
  };
  const oquad = (a, c, d, e) => {
    const q = outward([a, c, d, e]);
    b.quad(q[0], q[1], q[2], q[3], white, mat, 1);
  };
  const otri = (a, c, d) => {
    const q = outward([a, c, d]);
    b.tri(q[0], q[1], q[2], white, mat);
  };
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const face = (axis, uVec, vVec, hu, hv, off) => {
    const p = (u, v) => [
      center[0] + uVec[0] * u + vVec[0] * v + axis[0] * off,
      center[1] + uVec[1] * u + vVec[1] * v + axis[1] * off,
      center[2] + uVec[2] * u + vVec[2] * v + axis[2] * off,
    ];
    oquad(p(-hu, -hv), p(hu, -hv), p(hu, hv), p(-hu, hv));
  };
  face(Z, X, Y, hx - bevel, hy - bevel, hz);
  face(Z, X, Y, hx - bevel, hy - bevel, -hz);
  face(X, Z, Y, hz - bevel, hy - bevel, hx);
  face(X, Z, Y, hz - bevel, hy - bevel, -hx);
  face(Y, X, Z, hx - bevel, hz - bevel, hy);
  face(Y, X, Z, hx - bevel, hz - bevel, -hy);

  const ex = hx - bevel, ey = hy - bevel, ez = hz - bevel;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    oquad([sx * hx, hy - ey, sz * ez], [sx * ex, hy - ey, sz * hz],
      [sx * ex, hy + ey, sz * hz], [sx * hx, hy + ey, sz * ez]);
  }
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    oquad([-ex, hy + sy * hy, sz * ez], [ex, hy + sy * hy, sz * ez],
      [ex, hy + sy * ey, sz * hz], [-ex, hy + sy * ey, sz * hz]);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    oquad([sx * ex, hy + sy * hy, -ez], [sx * ex, hy + sy * hy, ez],
      [sx * hx, hy + sy * ey, ez], [sx * hx, hy + sy * ey, -ez]);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    otri([sx * hx, hy + sy * ey, sz * ez],
      [sx * ex, hy + sy * hy, sz * ez],
      [sx * ex, hy + sy * ey, sz * hz]);
  }
  return b.toFloat32();
}

export function buildSphere(r = 1, segs = 24, rings = 16) {
  const b = new MeshBuilder();
  const white = [1, 1, 1], m = matPar(0.08, 1.0, 0);
  for (let j = 0; j < rings; j++) {
    const t0 = (j / rings) * Math.PI, t1 = ((j + 1) / rings) * Math.PI;
    for (let i = 0; i < segs; i++) {
      const p0 = (i / segs) * Math.PI * 2, p1 = ((i + 1) / segs) * Math.PI * 2;
      const pt = (t, p) => [Math.sin(t) * Math.cos(p) * r, Math.cos(t) * r, Math.sin(t) * Math.sin(p) * r];
      b.quad(pt(t0, p0), pt(t1, p0), pt(t1, p1), pt(t0, p1), white, m, 1);
    }
  }
  return b.toFloat32();
}

export function buildUnitBox() {
  const b = new MeshBuilder();
  b.box(0, 0, 0, 1, 1, 1, [1, 1, 1], matPar(0.18, 0.92, PATTERN.GOLD));
  return b.toFloat32();
}

// Local pillar: radius 1, height 1, base at y=0, faceted octagonal crystal with crown.
export function buildPillarMesh() {
  const b = new MeshBuilder();
  const m = matPar(0.04, 0.15, PATTERN.CRYSTAL);
  b.cylinder(0, 0, 0, 1.0, 0.86, 0.84, 8, [1, 1, 1], m, false, false);
  b.cylinder(0, 0.84, 0, 0.86, 0.02, 0.16, 8, [1, 1, 1], m, true, false);
  return b.toFloat32();
}

export function buildCrystalShard() {
  const b = new MeshBuilder();
  const c = [1, 1, 1], m = matPar(0.06, 0.15, PATTERN.CRYSTAL);
  // Elongated faceted bipyramid, base at y=0
  const base = [
    [0, 0, 0.13], [0.11, 0, 0.06], [0.11, 0, -0.07],
    [0, 0, -0.14], [-0.1, 0, -0.06], [-0.09, 0, 0.07],
  ];
  const tip = [0.02, 0.62, 0.01];
  const tipBottom = [0, -0.10, 0];
  for (let i = 0; i < base.length; i++) {
    const a = base[i], d = base[(i + 1) % base.length];
    b.tri(a, d, tip, c, m);
    b.tri(d, a, tipBottom, c, m);
  }
  return b.toFloat32();
}

export function buildQuad() {
  return new Float32Array([
    -1, -1, 0, 0, 0, 1, 0, 0,
     1, -1, 0, 0, 0, 1, 1, 0,
     1,  1, 0, 0, 0, 1, 1, 1,
    -1, -1, 0, 0, 0, 1, 0, 0,
     1,  1, 0, 0, 0, 1, 1, 1,
    -1,  1, 0, 0, 0, 1, 0, 1,
  ]);
}

export const VERTEX_STRIDE = 14 * 4;
