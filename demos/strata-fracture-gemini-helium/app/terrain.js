// Procedural alpine limestone canyon terrain, river channel, alpine conifers & boulders

import { clamp, createRng, fbm2D, ridged2D, smoothstep } from './math.js';

export const RIVER_Y = -6.5;
export const PLATEAU_Y = 22.0;

// Gentle natural canyon meander far upstream/downstream while staying straight near z=0
export function canyonCenterX(z) {
  const farFactor = smoothstep(26, 115, Math.abs(z));
  return farFactor * (Math.sin(z * 0.022) * 16.0 + Math.sin(z * 0.009 + 0.8) * 12.0);
}

// Base heightfield (no tectonic shift applied) — deterministic so physics & render match 1:1
export function sampleBaseHeight(x, z) {
  const cx = canyonCenterX(z);
  const dx = x - cx;
  const adx = Math.abs(dx);

  // Subtle widening further along the canyon vista
  const valleyWiden = smoothstep(28, 130, Math.abs(z)) * 10.0;
  const bridgePadMask = smoothstep(10.5, 24.0, Math.abs(z)); // Keep bridge/aqueduct corridor clean

  // Organic edge jitter (muted near the bridge corridor so abutments sit razor-flush)
  const edgeNoise = fbm2D(x * 0.045 + 3.1, z * 0.045 - 1.7, 3) * (1.2 + 3.4 * bridgePadMask);
  const eff = Math.max(0, adx + edgeNoise);

  // 1) Deep river channel & cobble banks
  let h = -11.4;
  h += smoothstep(4.5, 11.8 + valleyWiden * 0.3, eff) * 4.9; // rises to -6.5

  // 2) Lower rocky bank & terraced shelf (around |x| = 15..22, y ~ 0.8..2.8)
  const bankStep = smoothstep(11.6 + valleyWiden * 0.3, 16.8 + valleyWiden * 0.45, eff);
  h += bankStep * 8.1; // up to ~1.6

  // Natural terraced shelf plateau for bridge pylons
  const shelfMicro = (1 - smoothstep(14.5, 24.5, eff)) * bankStep * (fbm2D(x * 0.14, z * 0.14, 2) * 0.7 * bridgePadMask);
  h += shelfMicro;

  // 3) Dramatic stratified sheer limestone cliff wall (|x| = 21.5..29.5 -> rises from ~1.6 to 22.0)
  const wallT = smoothstep(21.2 + valleyWiden * 0.55, 29.8 + valleyWiden * 0.65, eff);
  // Subtle geological stair-stepping in cliff profile
  const steppedWall = wallT + 0.045 * Math.sin(wallT * Math.PI * 6.0) * wallT * (1 - wallT);
  h += steppedWall * 20.4;

  // 4) Flat upper plateau corridor near the crossing (|x| = 30..44, |z| < 14 stays right at ~22.0)
  const plateauNoise = fbm2D(x * 0.05 + 7.2, z * 0.05 + 2.4, 3) * (0.4 + 2.2 * bridgePadMask);
  h += smoothstep(29.5, 36.0, eff) * plateauNoise;

  // 5) Distant alpine mountain peaks rising beyond plateau rims & flanking the horizon
  const ridgeDist = smoothstep(42.0 + valleyWiden * 0.4, 96.0, adx);
  const mountain = ridged2D(x * 0.017 + 1.5, z * 0.017 - 0.9, 4);
  const peakHeight = ridgeDist * (14.0 + mountain * 42.0);
  // Slightly soften peaks right behind the road approach corridor near z=0
  const roadCut = 1.0 - 0.55 * (1.0 - smoothstep(7.0, 26.0, Math.abs(z))) * (1.0 - smoothstep(38.0, 62.0, adx));
  h += peakHeight * roadCut;

  // Far backdrop alpine amphitheater mountains at ends of canyon (very far z)
  const backPeak = smoothstep(95, 165, Math.abs(z)) * (ridged2D(x * 0.02 + 4.1, z * 0.02, 4) * 38.0 + 12.0);
  h += backPeak * smoothstep(9.0, 32.0, eff);

  // Clean structural seating pads right under the monuments (x corridor z in [-9, 9])
  if (Math.abs(z) < 11.5) {
    const padBlend = 1.0 - smoothstep(5.8, 11.2, Math.abs(z));
    // Bridge abutment plateau pad (|x| in [30.5, 45])
    if (adx > 29.8 && adx < 46.5) {
      const xMask = smoothstep(29.8, 31.8, adx) * (1.0 - smoothstep(42.5, 46.5, adx));
      h = h + (PLATEAU_Y - h) * xMask * padBlend * 0.95;
    }
    // Lower pylon shelf seating pad around |x| in [16.5, 20.5]
    if (adx > 16.0 && adx < 21.2) {
      const xMask = smoothstep(16.0, 17.5, adx) * (1.0 - smoothstep(19.8, 21.2, adx));
      h = h + (1.6 - h) * xMask * padBlend * 0.9;
    }
  }

  return h;
}

// Compute terrain height taking live left/right tectonic plate offsets into account
export function sampleHeightWithPlates(x, z, plateL, plateR) {
  // Choose plate matching the closest displaced side (opens a fault chasm when sheared apart!)
  const lx = x - plateL[0];
  const lz = z - plateL[2];
  const rx = x - plateR[0];
  const rz = z - plateR[2];
  const plateGap = (plateR[0] - plateL[0]) * 0.5;
  const faultCenter = (plateL[0] + plateR[0]) * 0.5;

  if (x < faultCenter) {
    if (x > plateL[0] - 0.1 && plateGap > 0.2) {
      // Exposed deep tectonic fault fissure between plates
      return -13.0;
    }
    return sampleBaseHeight(lx, lz) + plateL[1];
  } else {
    if (x < plateR[0] + 0.1 && plateGap > 0.2) {
      return -13.0;
    }
    return sampleBaseHeight(rx, rz) + plateR[1];
  }
}

export function buildTerrainMeshes() {
  const segX = 148;
  const segZ = 160;
  const halfX = 128;
  const halfZ = 158;

  // Build left plate (x <= 0) and right plate (x >= 0) so Seismic Rupture cleanly shears plates apart
  // Also include a crisp central fault skirt dropping to y=-16 along x=0 so cracks show stratified rock interior!
  function buildHalf(side) {
    const nx = Math.floor(segX / 2) + 1;
    const nz = segZ + 1;
    const positions = [];
    const normals = [];
    const plates = [];
    const indices = [];

    const eps = 0.6;
    const xStart = side < 0 ? -halfX : 0;
    const xEnd = side < 0 ? 0 : halfX;

    // Non-uniform spacing: dense detail inside canyon chasm (|x| < 48), wider on outer mountains
    const xs = new Float32Array(nx);
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1);
      if (side < 0) {
        const d = 1 - u; // 1 at outer, 0 at center
        xs[i] = -(Math.pow(d, 1.38) * halfX);
      } else {
        xs[i] = Math.pow(u, 1.38) * halfX;
      }
    }
    const zs = new Float32Array(nz);
    for (let j = 0; j < nz; j++) {
      const v = (j / (nz - 1)) * 2 - 1;
      zs[j] = Math.sign(v) * Math.pow(Math.abs(v), 1.25) * halfZ;
    }

    for (let j = 0; j < nz; j++) {
      const z = zs[j];
      for (let i = 0; i < nx; i++) {
        const x = xs[i];
        const y = sampleBaseHeight(x, z);
        const hL = sampleBaseHeight(x - eps, z);
        const hR = sampleBaseHeight(x + eps, z);
        const hD = sampleBaseHeight(x, z - eps);
        const hU = sampleBaseHeight(x, z + eps);
        let nxv = hL - hR;
        let nyv = 2 * eps;
        let nzv = hD - hU;
        const len = Math.hypot(nxv, nyv, nzv) || 1;
        nxv /= len; nyv /= len; nzv /= len;

        positions.push(x, y, z);
        normals.push(nxv, nyv, nzv);
        plates.push(side);
      }
    }

    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    // Add vertical fault skirt along x = 0 so shearing plates expose dark fractured bedrock edge
    const skirtStart = positions.length / 3;
    const edgeCol = side < 0 ? nx - 1 : 0;
    for (let j = 0; j < nz; j++) {
      const z = zs[j];
      const yTop = sampleBaseHeight(0, z);
      positions.push(0, yTop, z);
      normals.push(side < 0 ? 1 : -1, 0, 0);
      plates.push(side);
      positions.push(0, -17.0, z);
      normals.push(side < 0 ? 1 : -1, 0, 0);
      plates.push(side);
    }
    for (let j = 0; j < nz - 1; j++) {
      const a = skirtStart + j * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side < 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }

    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      plates: new Float32Array(plates),
      indices: new Uint32Array(indices),
    };
  }

  const left = buildHalf(-1);
  const right = buildHalf(1);

  // Merge both plates into one draw buffer with per-vertex aPlate attribute
  const vCountL = left.positions.length / 3;
  const positions = new Float32Array(left.positions.length + right.positions.length);
  positions.set(left.positions, 0);
  positions.set(right.positions, left.positions.length);

  const normals = new Float32Array(left.normals.length + right.normals.length);
  normals.set(left.normals, 0);
  normals.set(right.normals, left.normals.length);

  const plates = new Float32Array(left.plates.length + right.plates.length);
  plates.set(left.plates, 0);
  plates.set(right.plates, left.plates.length);

  const indices = new Uint32Array(left.indices.length + right.indices.length);
  indices.set(left.indices, 0);
  for (let i = 0; i < right.indices.length; i++) {
    indices[left.indices.length + i] = right.indices[i] + vCountL;
  }

  return { positions, normals, plates, indices };
}

export function buildRiverMesh() {
  const segX = 40;
  const segZ = 140;
  const halfZ = 160;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segZ; j++) {
    const v = j / segZ;
    const z = (v * 2 - 1) * halfZ;
    const cx = canyonCenterX(z);
    const halfW = 24.0 + smoothstep(28, 130, Math.abs(z)) * 12.0;
    for (let i = 0; i <= segX; i++) {
      const u = i / segX;
      const x = cx + (u * 2 - 1) * halfW;
      positions.push(x, RIVER_Y, z);
      uvs.push(u, v);
    }
  }

  const row = segX + 1;
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  };
}

// Scatter stylized alpine conifer trees & rocky river boulders across plateaus & banks
export function generateProps() {
  const rng = createRng(4242);
  const trees = [];
  const boulders = [];

  // Alpine conifers on plateaus & scenic side shelves (avoiding monument pads near |z| < 9)
  for (let i = 0; i < 620; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const z = (rng() * 2 - 1) * 125;
    const cx = canyonCenterX(z);
    const dist = 16.0 + Math.pow(rng(), 0.72) * 58.0;
    const x = cx + side * dist;
    const y = sampleBaseHeight(x, z);

    // Clear structural footprint corridor
    if (Math.abs(z) < 10.5 && Math.abs(x) < 47) continue;
    // Only grow on gentle alpine ledges / plateaus above water
    const sX = Math.abs(sampleBaseHeight(x + 0.9, z) - sampleBaseHeight(x - 0.9, z)) / 1.8;
    const sZ = Math.abs(sampleBaseHeight(x, z + 0.9) - sampleBaseHeight(x, z - 0.9)) / 1.8;
    const slope = Math.hypot(sX, sZ);
    if (y < 0.5 || y > 44.0 || slope > 0.68) continue;

    // Favor richer clusters using noise
    if (fbm2D(x * 0.08 + 5, z * 0.08 - 3, 2) < -0.18 && rng() < 0.7) continue;

    const scale = 0.85 + rng() * 1.15;
    const tint = 0.8 + rng() * 0.35;
    trees.push({
      x, y: y - 0.15, z,
      scale,
      rot: rng() * Math.PI * 2,
      plate: x < 0 ? -1 : 1,
      tint,
    });
  }

  // Smooth granite river boulders along canyon floor & shoreline
  for (let i = 0; i < 160; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const z = (rng() * 2 - 1) * 115;
    const cx = canyonCenterX(z);
    const x = cx + side * (8.5 + rng() * 7.8);
    const y = sampleBaseHeight(x, z);
    if (Math.abs(z) < 7.5 && Math.abs(x) < 22) continue;
    if (y < -8.2 || y > 3.2) continue;
    const s = 0.65 + rng() * 1.8;
    boulders.push({
      x, y: y + s * 0.18, z,
      sx: s * (0.85 + rng() * 0.55),
      sy: s * (0.55 + rng() * 0.45),
      sz: s * (0.85 + rng() * 0.55),
      rot: rng() * Math.PI * 2,
      plate: x < 0 ? -1 : 1,
      shade: 0.78 + rng() * 0.3,
    });
  }

  return { trees, boulders };
}

// Compute unit-tree geometry (layered conical alpine conifer with trunk)
export function createConiferGeometry() {
  const positions = [];
  const normals = [];
  const colors = [];

  function addCone(yBase, yTop, rBase, segs, colBot, colTop) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = Math.cos(a0) * rBase, z0 = Math.sin(a0) * rBase;
      const x1 = Math.cos(a1) * rBase, z1 = Math.sin(a1) * rBase;
      const am = (a0 + a1) * 0.5;
      const h = yTop - yBase;
      const nx = Math.cos(am) * h, ny = rBase * 0.72, nz = Math.sin(am) * h;
      const len = Math.hypot(nx, ny, nz) || 1;
      positions.push(x0, yBase, z0, 0, yTop, 0, x1, yBase, z1);
      normals.push(nx / len, ny / len, nz / len, nx / len, ny / len, nz / len, nx / len, ny / len, nz / len);
      colors.push(colBot[0], colBot[1], colBot[2], colTop[0], colTop[1], colTop[2], colBot[0], colBot[1], colBot[2]);
    }
  }

  // Trunk
  addCone(0.0, 2.2, 0.24, 5, [0.22, 0.14, 0.09], [0.28, 0.18, 0.11]);
  // 3 layered pine boughs
  addCone(1.1, 3.6, 1.55, 7, [0.09, 0.19, 0.11], [0.16, 0.30, 0.16]);
  addCone(2.4, 4.9, 1.22, 7, [0.10, 0.22, 0.12], [0.19, 0.34, 0.17]);
  addCone(3.6, 6.2, 0.82, 7, [0.12, 0.25, 0.13], [0.24, 0.39, 0.20]);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    vertexCount: positions.length / 3,
  };
}

// Faceted rock boulder geometry
export function createBoulderGeometry() {
  const rng = createRng(991);
  // Icosahedron-ish low-poly sphere perturbed by noise
  const t = (1 + Math.sqrt(5)) / 2;
  const verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    const j = 0.78 + rng() * 0.36;
    return [(v[0] / l) * j, (v[1] / l) * j, (v[2] / l) * j];
  });
  const faces = [
    [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
    [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
    [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
  ];
  const positions = [];
  const normals = [];
  for (const f of faces) {
    const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    vertexCount: positions.length / 3,
  };
}
