// geometry.js — procedural mesh generators. Each returns
// { positions: Float32Array (interleaved px,py,pz, nx,ny,nz), indices: Uint32Array }.
// Meshes are unit-sized (centered at origin, extents ~1) and scaled per instance.
// Backface culling is disabled by the renderer, so winding is not critical;
// normals are authored explicitly per face region.

function pushVertex(pos, nx, ny, nz, x, y, z) {
  pos.push(x, y, z, nx, ny, nz);
}

// Chamfered (precision-beveled) box: 6 inset face quads + 12 edge bevel quads
// + 8 corner triangles. Half extent 0.5, bevel fraction b of the half extent.
export function createBeveledBox(b = 0.09) {
  const h = 0.5;
  const i = h - b; // inset distance from each edge
  const pos = [];
  const idx = [];
  let vi = 0;

  const faceDefs = [
    // normal, and two tangent axes
    { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], d: h },
    { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], d: -h },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], d: h },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], d: -h },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], d: h },
    { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0], d: -h },
  ];

  // Face quads
  for (const f of faceDefs) {
    const base = vi;
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const x = f.n[0] * f.d + f.u[0] * su * i + f.v[0] * sv * i;
        const y = f.n[1] * f.d + f.u[1] * su * i + f.v[1] * sv * i;
        const z = f.n[2] * f.d + f.u[2] * su * i + f.v[2] * sv * i;
        pushVertex(pos, f.n[0], f.n[1], f.n[2], x, y, z);
        vi++;
      }
    }
    // quad (0,1,2,3) with order (-u,-v),(-u,+v),(+u,-v),(+u,+v)
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  // Edge bevel quads: for each pair of adjacent faces sharing an edge.
  // Edge is identified by the two non-zero normal components.
  const edgeDefs = [];
  for (let a = 0; a < 3; a++) {
    for (let b2 = a + 1; b2 < 3; b2++) {
      for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
          const n = [0, 0, 0];
          n[a] = sa; n[b2] = sb;
          const c = 3 - a - b2; // remaining axis
          for (const sc of [-1, 1]) {
            edgeDefs.push({ n, a, b2, c, sa, sb, sc });
          }
        }
      }
    }
  }
  for (const ed of edgeDefs) {
    // quad corners: on face A side and face B side, at both ends of axis c
    const nl = Math.SQRT1_2;
    const nx = ed.n[0] * nl, ny = ed.n[1] * nl, nz = ed.n[2] * nl;
    const base = vi;
    for (const sc of [-1, 1]) {
      for (const side of [0, 1]) {
        const p = [0, 0, 0];
        p[ed.a] = ed.sa * h;
        p[ed.b2] = side === 0 ? ed.sb * i : ed.sa * i;
        if (side === 0) p[ed.a] = ed.sa * h, p[ed.b2] = ed.sb * i;
        else p[ed.a] = ed.sa * i, p[ed.b2] = ed.sb * h;
        p[ed.c] = sc * i;
        pushVertex(pos, nx, ny, nz, p[0], p[1], p[2]);
        vi++;
      }
    }
    // verts: 0=(c-,A), 1=(c-,B), 2=(c+,A), 3=(c+,B)
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  // Corner triangles
  const cl = 1 / Math.sqrt(3);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const base = vi;
        const corners = [
          [sx * h, sy * i, sz * i],
          [sx * i, sy * h, sz * i],
          [sx * i, sy * i, sz * h],
        ];
        for (const c of corners) {
          pushVertex(pos, sx * cl, sy * cl, sz * cl, c[0], c[1], c[2]);
          vi++;
        }
        idx.push(base, base + 1, base + 2);
      }
    }
  }

  return {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  };
}

// Unit cylinder along Y: radius 0.5, height 1.
export function createCylinder(segments = 28) {
  const pos = [];
  const idx = [];
  let vi = 0;
  const h = 0.5, r = 0.5;
  for (let s = 0; s < segments; s++) {
    const a0 = (s / segments) * Math.PI * 2;
    const a1 = ((s + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r;
    const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
    const nx0 = Math.cos(a0), nz0 = Math.sin(a0);
    const nx1 = Math.cos(a1), nz1 = Math.sin(a1);
    const base = vi;
    pushVertex(pos, nx0, 0, nz0, x0, -h, z0); vi++;
    pushVertex(pos, nx1, 0, nz1, x1, -h, z1); vi++;
    pushVertex(pos, nx0, 0, nz0, x0, h, z0); vi++;
    pushVertex(pos, nx1, 0, nz1, x1, h, z1); vi++;
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  // caps (triangle fan around center vertices)
  for (const top of [true, false]) {
    const y = top ? h : -h;
    const ny = top ? 1 : -1;
    const center = vi;
    pushVertex(pos, 0, ny, 0, 0, y, 0); vi++;
    const ringStart = vi;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      pushVertex(pos, 0, ny, 0, Math.cos(a) * r, y, Math.sin(a) * r); vi++;
    }
    for (let s = 0; s < segments; s++) {
      if (top) idx.push(center, ringStart + s, ringStart + s + 1);
      else idx.push(center, ringStart + s + 1, ringStart + s);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

// Unit UV sphere, radius 0.5.
export function createSphere(segments = 28, rings = 18) {
  const pos = [];
  const idx = [];
  let vi = 0;
  const r = 0.5;
  for (let y = 0; y <= rings; y++) {
    const v = y / rings;
    const phi = v * Math.PI;
    const sy = Math.cos(phi), sr = Math.sin(phi);
    for (let x = 0; x <= segments; x++) {
      const u = x / segments;
      const theta = u * Math.PI * 2;
      const nx = sr * Math.cos(theta), ny = sy, nz = sr * Math.sin(theta);
      pushVertex(pos, nx, ny, nz, nx * r, ny * r, nz * r);
      vi++;
    }
  }
  for (let y = 0; y < rings; y++) {
    for (let x = 0; x < segments; x++) {
      const a = y * (segments + 1) + x;
      const b = a + segments + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

// Irregular crystalline shard (elongated tetrahedron-ish), unit size.
export function createShard() {
  const verts = [
    [0.0, 0.62, 0.0],
    [0.42, -0.3, 0.18],
    [-0.36, -0.34, 0.3],
    [0.05, -0.42, -0.44],
    [-0.12, 0.1, 0.1],
  ];
  const faces = [
    [0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2], [0, 4, 1], [0, 2, 4], [0, 3, 4], [1, 4, 3], [2, 4, 3], [1, 2, 4],
  ];
  const pos = [];
  const idx = [];
  let vi = 0;
  for (const f of faces) {
    const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    // orient normal away from centroid
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    if (nx * cx + ny * cy + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const p of [a, b, c]) {
      pushVertex(pos, nx, ny, nz, p[0], p[1], p[2]);
      vi++;
    }
    idx.push(vi - 3, vi - 2, vi - 1);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

// Large ground plane in XZ at y=0.
export function createPlane(size = 240) {
  const h = size / 2;
  const pos = new Float32Array([
    -h, 0, -h, 0, 1, 0,
     h, 0, -h, 0, 1, 0,
     h, 0,  h, 0, 1, 0,
    -h, 0,  h, 0, 1, 0,
  ]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  return { positions: pos, indices };
}
