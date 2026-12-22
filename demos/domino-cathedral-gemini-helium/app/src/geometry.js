// Procedural 3D mesh builders (beveled dominoes, arches, fluted columns, viaducts, crystals, shards).

import { mulberry32, v3Cross, v3Norm, v3Sub } from './math.js';

function finalizeMesh(positions, normals, uvs, indices) {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: indices.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices),
    indexType: indices.length > 65535 ? 'uint32' : 'uint16',
  };
}

// Compute crisp flat face normals for faceted geometry (crystals & shards)
function toFlatShaded(positions, indices) {
  const fp = [];
  const fn = [];
  const fu = [];
  const fi = [];
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const a = [positions[i0], positions[i0 + 1], positions[i0 + 2]];
    const b = [positions[i1], positions[i1 + 1], positions[i1 + 2]];
    const c = [positions[i2], positions[i2 + 1], positions[i2 + 2]];
    const n = v3Norm(v3Cross(v3Sub(b, a), v3Sub(c, a)));
    const base = fp.length / 3;
    fp.push(...a, ...b, ...c);
    fn.push(...n, ...n, ...n);
    fu.push(0, 0, 1, 0, 0.5, 1);
    fi.push(base, base + 1, base + 2);
  }
  return finalizeMesh(fp, fn, fu, fi);
}

// Precision rounded/beveled box centered at (0,0,0) with crisp chamfer highlights and planar face UVs.
// If emblemUV = true, front/back faces (+Z/-Z) map cleanly [0..1] for filigree domino embossing.
export function createBeveledBox(w, h, d, radius = 0.04, bevelSegs = 2, emblemUV = false) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;
  const r = Math.min(radius, hw * 0.42, hh * 0.42, hd * 0.42);
  const iw = hw - r;
  const ih = hh - r;
  const id = hd - r;

  // Build 1D rounded-profile coordinates along a cube inflated by radius r
  const steps = Math.max(2, bevelSegs * 2 + 2);
  // Start with a subdivided cube, then project each vertex onto the rounded-box SDF surface
  const N = steps * 2;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const faces = [
    { dir: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], isFB: true },
    { dir: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0], isFB: true },
    { dir: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0], isFB: false },
    { dir: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0], isFB: false },
    { dir: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1], isFB: false },
    { dir: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1], isFB: false },
  ];

  // Sample grid skewed slightly near edges so flat interior uses big clean quads and bevels get dense curves
  const sampleCoord = (t) => {
    // t in [-1, 1]
    const s = Math.sign(t);
    const a = Math.abs(t);
    return s * (1 - Math.pow(1 - a, 1.85));
  };

  for (const face of faces) {
    const base = positions.length / 3;
    for (let iy = 0; iy <= N; iy++) {
      const ty = sampleCoord((iy / N) * 2 - 1);
      for (let ix = 0; ix <= N; ix++) {
        const tx = sampleCoord((ix / N) * 2 - 1);
        const cx = (face.dir[0] + face.right[0] * tx + face.up[0] * ty) * hw;
        const cy = (face.dir[1] + face.right[1] * tx + face.up[1] * ty) * hh;
        const cz = (face.dir[2] + face.right[2] * tx + face.up[2] * ty) * hd;

        // Clamp to inner box, push radially out by bevel radius r
        const qx = Math.max(-iw, Math.min(iw, cx));
        const qy = Math.max(-ih, Math.min(ih, cy));
        const qz = Math.max(-id, Math.min(id, cz));

        let dx = cx - qx;
        let dy = cy - qy;
        let dz = cz - qz;
        const len = Math.hypot(dx, dy, dz);
        if (len > 1e-6) {
          dx /= len; dy /= len; dz /= len;
        } else {
          dx = face.dir[0]; dy = face.dir[1]; dz = face.dir[2];
        }

        const px = qx + dx * r;
        const py = qy + dy * r;
        const pz = qz + dz * r;
        positions.push(px, py, pz);
        normals.push(dx, dy, dz);

        if (emblemUV) {
          if (face.isFB) {
            uvs.push((px * (face.dir[2] > 0 ? 1 : -1)) / w + 0.5, py / h + 0.5);
          } else {
            // Put non-emblem sides in clean empty corner pixel of filigree texture
            uvs.push(0.01, 0.01);
          }
        } else {
          // World-proportioned tiling UV for veined marble
          if (Math.abs(face.dir[1]) > 0.5) {
            uvs.push(px * 0.25, pz * 0.25);
          } else if (Math.abs(face.dir[0]) > 0.5) {
            uvs.push(pz * 0.25, py * 0.25);
          } else {
            uvs.push(px * 0.25, py * 0.25);
          }
        }
      }
    }

    const row = N + 1;
    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const a = base + iy * row + ix;
        const b = a + 1;
        const c = a + row;
        const dIdx = c + 1;
        indices.push(a, b, dIdx, a, dIdx, c);
      }
    }
  }

  return finalizeMesh(positions, normals, uvs, indices);
}

export function createBeveledDomino(w = 0.50, h = 1.25, d = 0.19) {
  return createBeveledBox(w, h, d, 0.036, 2, true);
}

export function createSphere(radius = 0.5, latSegs = 24, lonSegs = 32) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let y = 0; y <= latSegs; y++) {
    const v = y / latSegs;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let x = 0; x <= lonSegs; x++) {
      const u = x / lonSegs;
      const theta = u * Math.PI * 2;
      const nx = sinP * Math.cos(theta);
      const ny = cosP;
      const nz = sinP * Math.sin(theta);
      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
    }
  }

  const row = lonSegs + 1;
  for (let y = 0; y < latSegs; y++) {
    for (let x = 0; x < lonSegs; x++) {
      const a = y * row + x;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      if (y !== 0) indices.push(a, b, c);
      if (y !== latSegs - 1) indices.push(b, d, c);
    }
  }
  return finalizeMesh(positions, normals, uvs, indices);
}

export function createCylinder(rTop = 0.5, rBot = 0.5, h = 1.0, segs = 24, capped = true) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const hh = h * 0.5;
  const slope = (rBot - rTop) / h;

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const nl = Math.hypot(ca, slope, sa) || 1;
    const nx = ca / nl;
    const ny = slope / nl;
    const nz = sa / nl;

    positions.push(ca * rTop, hh, sa * rTop);
    normals.push(nx, ny, nz);
    uvs.push(u * 2, h * 0.35);

    positions.push(ca * rBot, -hh, sa * rBot);
    normals.push(nx, ny, nz);
    uvs.push(u * 2, 0);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  if (capped) {
    // Top cap
    const tc = positions.length / 3;
    positions.push(0, hh, 0); normals.push(0, 1, 0); uvs.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      positions.push(Math.cos(a) * rTop, hh, Math.sin(a) * rTop);
      normals.push(0, 1, 0);
      uvs.push(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5);
    }
    for (let i = 0; i < segs; i++) indices.push(tc, tc + i + 2, tc + i + 1);

    // Bottom cap
    const bc = positions.length / 3;
    positions.push(0, -hh, 0); normals.push(0, -1, 0); uvs.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      positions.push(Math.cos(a) * rBot, -hh, Math.sin(a) * rBot);
      normals.push(0, -1, 0);
      uvs.push(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5);
    }
    for (let i = 0; i < segs; i++) indices.push(bc, bc + i + 1, bc + i + 2);
  }
  return finalizeMesh(positions, normals, uvs, indices);
}

// Neoclassical fluted marble column with subtle entasis curve
export function createFlutedColumn(radius = 0.55, height = 6.0, flutes = 16) {
  const segs = flutes * 3;
  const stacks = 12;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const hh = height * 0.5;

  for (let iy = 0; iy <= stacks; iy++) {
    const v = iy / stacks;
    const y = -hh + v * height;
    // Classic slight entasis taper
    const entasis = 1.0 - 0.14 * Math.pow(v, 1.35) + 0.03 * Math.sin(v * Math.PI);
    const endFade = Math.sin(Math.min(1, Math.min(v, 1 - v) * 8) * Math.PI * 0.5);
    for (let ix = 0; ix <= segs; ix++) {
      const u = ix / segs;
      const a = u * Math.PI * 2;
      const fluteWave = Math.cos(a * flutes);
      const fluteDepth = 0.065 * endFade * Math.max(0, fluteWave);
      const r = radius * entasis * (1.0 - fluteDepth);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * r, y, sa * r);
      const dAngle = 0.15 * endFade * Math.sin(a * flutes);
      const nx = ca - sa * dAngle;
      const nz = sa + ca * dAngle;
      const nl = Math.hypot(nx, nz) || 1;
      normals.push(nx / nl, 0, nz / nl);
      uvs.push(u * 2, v * 2.5);
    }
  }

  const row = segs + 1;
  for (let iy = 0; iy < stacks; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }
  return finalizeMesh(positions, normals, uvs, indices);
}

// Curved Roman/Gothic colonnade arch rib in XY plane spanning X=[-span/2, span/2], rising from Y=0
export function createArchRib(span = 4.2, thickness = 0.55, depth = 0.72, segs = 22) {
  const innerR = span * 0.5 - thickness * 0.5;
  const outerR = span * 0.5 + thickness * 0.5;
  const hd = depth * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // Push quad face helper
  const pushQuad = (a, b, c, d, n, uScale = 0.3) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    normals.push(...n, ...n, ...n, ...n);
    uvs.push(0, 0, uScale, 0, uScale, uScale, 0, uScale);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI;
    const a1 = ((i + 1) / segs) * Math.PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const i0 = [c0 * innerR, s0 * innerR];
    const i1 = [c1 * innerR, s1 * innerR];
    const o0 = [c0 * outerR, s0 * outerR];
    const o1 = [c1 * outerR, s1 * outerR];

    // Front (+Z)
    pushQuad([i0[0], i0[1], hd], [o0[0], o0[1], hd], [o1[0], o1[1], hd], [i1[0], i1[1], hd], [0, 0, 1]);
    // Back (-Z)
    pushQuad([o0[0], o0[1], -hd], [i0[0], i0[1], -hd], [i1[0], i1[1], -hd], [o1[0], o1[1], -hd], [0, 0, -1]);
    // Outer ring
    const am = (a0 + a1) * 0.5;
    pushQuad([o0[0], o0[1], hd], [o0[0], o0[1], -hd], [o1[0], o1[1], -hd], [o1[0], o1[1], hd], [Math.cos(am), Math.sin(am), 0]);
    // Inner soffit ring
    pushQuad([i0[0], i0[1], -hd], [i0[0], i0[1], hd], [i1[0], i1[1], hd], [i1[0], i1[1], -hd], [-Math.cos(am), -Math.sin(am), 0]);
  }
  return finalizeMesh(positions, normals, uvs, indices);
}

// Extrude a swept 3D ribbon deck along sampled points [{pos:[x,y,z], dir:[dx,dy,dz]}]
// with cross-section (width, thickness, optional side curbs).
export function createSweptDeck(samples, width = 1.6, thickness = 0.36, curbH = 0.0, curbW = 0.16) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const profile = curbH > 0.001
    ? [
        [-width * 0.5 - curbW, -thickness],
        [width * 0.5 + curbW, -thickness],
        [width * 0.5 + curbW, curbH],
        [width * 0.5, curbH],
        [width * 0.5, 0],
        [-width * 0.5, 0],
        [-width * 0.5, curbH],
        [-width * 0.5 - curbW, curbH],
      ]
    : [
        [-width * 0.5, -thickness],
        [width * 0.5, -thickness],
        [width * 0.5, 0],
        [-width * 0.5, 0],
      ];

  const worldUp = [0, 1, 0];
  let distAcc = 0;

  const frames = samples.map((s, idx) => {
    const f = v3Norm(s.dir);
    let right = v3Cross(f, worldUp);
    const rl = Math.hypot(right[0], right[1], right[2]);
    right = rl > 1e-4 ? [right[0] / rl, right[1] / rl, right[2] / rl] : [1, 0, 0];
    const up = v3Norm(v3Cross(right, f));
    if (idx > 0) {
      distAcc += Math.hypot(
        s.pos[0] - samples[idx - 1].pos[0],
        s.pos[1] - samples[idx - 1].pos[1],
        s.pos[2] - samples[idx - 1].pos[2]
      );
    }
    return { pos: s.pos, right, up, dist: distAcc };
  });

  const pn = profile.length;
  // Build flat-normal quad strips per profile segment so edges stay crisp!
  for (let p = 0; p < pn; p++) {
    const a = profile[p];
    const b = profile[(p + 1) % pn];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const el = Math.hypot(ex, ey) || 1;
    // Outward 2D normal for CCW profile
    const nx2 = ey / el;
    const ny2 = -ex / el;

    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i];
      const f1 = frames[i + 1];
      const mkPt = (f, px, py) => [
        f.pos[0] + f.right[0] * px + f.up[0] * py,
        f.pos[1] + f.right[1] * px + f.up[1] * py,
        f.pos[2] + f.right[2] * px + f.up[2] * py,
      ];
      const p0 = mkPt(f0, a[0], a[1]);
      const p1 = mkPt(f0, b[0], b[1]);
      const p2 = mkPt(f1, b[0], b[1]);
      const p3 = mkPt(f1, a[0], a[1]);
      const n0 = v3Norm([
        f0.right[0] * nx2 + f0.up[0] * ny2,
        f0.right[1] * nx2 + f0.up[1] * ny2,
        f0.right[2] * nx2 + f0.up[2] * ny2,
      ]);
      const base = positions.length / 3;
      positions.push(...p0, ...p1, ...p2, ...p3);
      normals.push(...n0, ...n0, ...n0, ...n0);
      uvs.push(0, f0.dist * 0.28, el * 0.35, f0.dist * 0.28, el * 0.35, f1.dist * 0.28, 0, f1.dist * 0.28);
      // Verify CCW winding matches outward normal n0
      const gn = v3Cross(v3Sub(p1, p0), v3Sub(p2, p0));
      const dot = gn[0] * n0[0] + gn[1] * n0[1] + gn[2] * n0[2];
      if (dot >= 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  // Cap both ends
  const capEnd = (f, flip) => {
    const cx = f.pos[0];
    const cy = f.pos[1] - thickness * 0.5;
    const cz = f.pos[2];
    const d = flip ? v3Sub(frames[1].pos, frames[0].pos) : v3Sub(frames[frames.length - 1].pos, frames[frames.length - 2].pos);
    const n = v3Norm(flip ? [-d[0], -d[1], -d[2]] : d);
    const base = positions.length / 3;
    positions.push(cx, cy, cz);
    normals.push(...n);
    uvs.push(0.5, 0.5);
    for (let p = 0; p < pn; p++) {
      const pt = [
        f.pos[0] + f.right[0] * profile[p][0] + f.up[0] * profile[p][1],
        f.pos[1] + f.right[1] * profile[p][0] + f.up[1] * profile[p][1],
        f.pos[2] + f.right[2] * profile[p][0] + f.up[2] * profile[p][1],
      ];
      positions.push(...pt);
      normals.push(...n);
      uvs.push(profile[p][0] * 0.3 + 0.5, profile[p][1] * 0.3 + 0.5);
    }
    for (let p = 0; p < pn; p++) {
      const i1 = base + 1 + p;
      const i2 = base + 1 + ((p + 1) % pn);
      if (flip) indices.push(base, i2, i1);
      else indices.push(base, i1, i2);
    }
  };
  capEnd(frames[0], true);
  capEnd(frames[frames.length - 1], false);

  return finalizeMesh(positions, normals, uvs, indices);
}

// Faceted hexagonal crystal pillar / obelisk centered at (0,0,0)
export function createCrystalPillar(radius = 0.42, height = 2.6, sides = 6) {
  const positions = [];
  const indices = [];
  const hh = height * 0.5;
  const shoulder = hh * 0.72;

  // Base center (0), Shoulder ring (1..sides), Top apex (sides+1), Base ring (sides+2..2*sides+1)
  positions.push(0, -hh, 0); // 0 bottom center
  positions.push(0, hh, 0);  // 1 top apex

  const bStart = 2;
  const sStart = 2 + sides;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rb = radius * (i % 2 === 0 ? 1.0 : 0.90);
    const rs = radius * 0.86 * (i % 2 === 0 ? 1.02 : 0.91);
    positions.push(Math.cos(a) * rb, -hh, Math.sin(a) * rb);
  }
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + 0.08;
    const rs = radius * 0.88 * (i % 2 === 0 ? 1.02 : 0.91);
    positions.push(Math.cos(a) * rs, shoulder, Math.sin(a) * rs);
  }

  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    // Side wall (CCW outward)
    indices.push(bStart + i, sStart + ni, bStart + ni);
    indices.push(bStart + i, sStart + i, sStart + ni);
    // Pointed crown (CCW outward)
    indices.push(sStart + i, 1, sStart + ni);
    // Bottom cap (CCW facing -Y)
    indices.push(0, bStart + i, bStart + ni);
  }
  return toFlatShaded(positions, indices);
}

// Irregular faceted crystalline glass shard for shattering pillars
export function createCrystalShard(seed = 1, size = 0.28) {
  const rng = mulberry32(seed);
  const sides = 5;
  const positions = [];
  const indices = [];
  const len = size * (1.2 + rng() * 0.9);
  const rad = size * (0.45 + rng() * 0.4);

  positions.push((rng() - 0.5) * size * 0.2, len * 0.65, (rng() - 0.5) * size * 0.2);
  positions.push((rng() - 0.5) * size * 0.2, -len * 0.55, (rng() - 0.5) * size * 0.2);

  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const r = rad * (0.65 + rng() * 0.55);
    const y = (rng() - 0.5) * len * 0.35;
    positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    indices.push(0, 2 + ni, 2 + i);
    indices.push(1, 2 + i, 2 + ni);
  }
  return toFlatShaded(positions, indices);
}

export function createTorus(majorR = 1.0, minorR = 0.08, majorSegs = 48, minorSegs = 14) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= majorSegs; i++) {
    const u = i / majorSegs;
    const theta = u * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    for (let j = 0; j <= minorSegs; j++) {
      const v = j / minorSegs;
      const phi = v * Math.PI * 2;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const r = majorR + minorR * cp;
      positions.push(ct * r, minorR * sp, st * r);
      normals.push(ct * cp, sp, st * cp);
      uvs.push(u * 4, v);
    }
  }
  const row = minorSegs + 1;
  for (let i = 0; i < majorSegs; i++) {
    for (let j = 0; j < minorSegs; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  return finalizeMesh(positions, normals, uvs, indices);
}

export function createPlane(size = 120) {
  const h = size * 0.5;
  return finalizeMesh(
    [-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h],
    [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 2, 1, 0, 3, 2]
  );
}

// Open-ended tapered cone for volumetric sunbeam god rays
export function createLightShaft(topR = 0.85, botR = 3.2, height = 22, segs = 20) {
  return createCylinder(topR, botR, height, segs, false);
}

// Unit diamond quad/octahedron for sparkle dust particles
export function createSparkGem() {
  const positions = [
    0, 1, 0,
    0, -1, 0,
    0.55, 0, 0,
    0, 0, 0.55,
    -0.55, 0, 0,
    0, 0, -0.55,
  ];
  const indices = [
    0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 2, 5,
    1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 2,
  ];
  return toFlatShaded(positions, indices);
}
