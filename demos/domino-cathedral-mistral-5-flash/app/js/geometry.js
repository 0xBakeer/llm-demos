// geometry.js — procedural mesh builders. No external assets.
// Mesh geometries: { positions: Float32Array (xyz), normals: Float32Array, indices: Uint16Array }
// Flat geometries (quad/disc): { positions: Float32Array (xy), indices: Uint16Array }

import { clamp } from './math.js';

function roundedBox(half = 0.5, r = 0.07, seg = 4) {
  const inner = half - r;
  const positions = [];
  const normals = [];
  const indices = [];
  const faces = [
    { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
    { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, -1] },
    { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
    { n: [0, -1, 0], u: [0, 0, 1], v: [-1, 0, 0] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { n: [0, 0, -1], u: [1, 0, 0], v: [0, -1, 0] },
  ];
  for (const f of faces) {
    const base = positions.length / 3;
    for (let i = 0; i <= seg; i++) {
      for (let j = 0; j <= seg; j++) {
        const a = (i / seg) * 2 - 1;
        const b = (j / seg) * 2 - 1;
        const p = [
          f.n[0] * half + f.u[0] * a * half + f.v[0] * b * half,
          f.n[1] * half + f.u[1] * a * half + f.v[1] * b * half,
          f.n[2] * half + f.u[2] * a * half + f.v[2] * b * half,
        ];
        const q = [
          clamp(p[0], -inner, inner),
          clamp(p[1], -inner, inner),
          clamp(p[2], -inner, inner),
        ];
        const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        const dl = Math.hypot(d[0], d[1], d[2]);
        let surf, nrm;
        if (dl > 1e-9) {
          nrm = [d[0] / dl, d[1] / dl, d[2] / dl];
          surf = [q[0] + nrm[0] * r, q[1] + nrm[1] * r, q[2] + nrm[2] * r];
        } else {
          nrm = f.n;
          surf = p;
        }
        positions.push(surf[0], surf[1], surf[2]);
        normals.push(nrm[0], nrm[1], nrm[2]);
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < seg; j++) {
        const a = base + i * (seg + 1) + j;
        const b = a + 1;
        const c = a + seg + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function box() {
  const h = 0.5;
  const faces = [
    { n: [1, 0, 0], v: [[h, -h, -h], [h, h, -h], [h, h, h], [h, -h, h]] },
    { n: [-1, 0, 0], v: [[-h, -h, h], [-h, h, h], [-h, h, -h], [-h, -h, -h]] },
    { n: [0, 1, 0], v: [[-h, h, -h], [-h, h, h], [h, h, h], [h, h, -h]] },
    { n: [0, -1, 0], v: [[-h, -h, h], [-h, -h, -h], [h, -h, -h], [h, -h, h]] },
    { n: [0, 0, 1], v: [[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]] },
    { n: [0, 0, -1], v: [[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]] },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((f, fi) => {
    const base = fi * 4;
    for (const v of f.v) {
      positions.push(v[0], v[1], v[2]);
      normals.push(f.n[0], f.n[1], f.n[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function sphere(slices = 24, stacks = 16) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let y = 0; y <= stacks; y++) {
    const v = y / stacks;
    const phi = v * Math.PI;
    for (let x = 0; x <= slices; x++) {
      const u = x / slices;
      const theta = u * Math.PI * 2;
      const px = Math.sin(phi) * Math.cos(theta);
      const py = Math.cos(phi);
      const pz = Math.sin(phi) * Math.sin(theta);
      positions.push(px, py, pz);
      normals.push(px, py, pz);
    }
  }
  for (let y = 0; y < stacks; y++) {
    for (let x = 0; x < slices; x++) {
      const a = y * (slices + 1) + x;
      const b = a + slices + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function cylinder(seg = 28) {
  const positions = [];
  const normals = [];
  const indices = [];
  const h = 0.5;
  // side
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    positions.push(cx * 0.5, -h, cz * 0.5);
    normals.push(cx, 0, cz);
    positions.push(cx * 0.5, h, cz * 0.5);
    normals.push(cx, 0, cz);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  // caps
  for (const top of [true, false]) {
    const y = top ? h : -h;
    const ny = top ? 1 : -1;
    const center = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, ny, 0);
    const rimStart = positions.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      positions.push(Math.cos(a) * 0.5, y, Math.sin(a) * 0.5);
      normals.push(0, ny, 0);
    }
    for (let i = 0; i < seg; i++) {
      if (top) indices.push(center, rimStart + i, rimStart + i + 1);
      else indices.push(center, rimStart + i + 1, rimStart + i);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function tetra() {
  const verts = [
    [1, 1, 1],
    [-1, -1, 1],
    [-1, 1, -1],
    [1, -1, -1],
  ].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [(v[0] / l) * 0.7, (v[1] / l) * 0.7, (v[2] / l) * 0.7];
  });
  const faces = [
    [0, 1, 2],
    [0, 3, 1],
    [0, 2, 3],
    [1, 3, 2],
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((f, fi) => {
    const a = verts[f[0]];
    const b = verts[f[1]];
    const c = verts[f[2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    // ensure normal points outward (away from origin)
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    if (n[0] * cx + n[1] * cy + n[2] * cz < 0) {
      n = [-n[0], -n[1], -n[2]];
    }
    const base = fi * 3;
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      normals.push(n[0], n[1], n[2]);
    }
    indices.push(base, base + 1, base + 2);
  });
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function quad2D() {
  return {
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

function disc2D(seg = 48) {
  const positions = [0, 0];
  const indices = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    positions.push(Math.cos(a), Math.sin(a));
  }
  for (let i = 1; i <= seg; i++) {
    indices.push(0, i, i + 1);
  }
  return { positions: new Float32Array(positions), indices: new Uint16Array(indices) };
}

export function buildGeometries() {
  return {
    domino: roundedBox(0.5, 0.075, 4),
    box: box(),
    sphere: sphere(24, 16),
    cyl: cylinder(28),
    tetra: tetra(),
    quad: quad2D(),
    disc: disc2D(48),
  };
}
