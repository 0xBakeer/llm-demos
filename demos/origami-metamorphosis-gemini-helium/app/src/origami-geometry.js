// Exact kinematic 3D origami geometry builders & 3D boid-flocking crane system
import { clamp, lerp, smoothstep, hash1, normalize3 } from './math.js';

export const PAPER_STRIDE = 14; // pos(3), normal(3), uv(2), edgeDist(3), meta(3)
export const CREASE_STRIDE = 5; // pos(3), type(1), seq(1)

// Helper to append one crisp flat-shaded triangle into packed Float32Array
function writeTri(
  buf, idx,
  ax, ay, az, au, av,
  bx, by, bz, bu, bv,
  cx, cy, cz, cu, cv,
  skipEdgeAB, skipEdgeBC, skipEdgeCA,
  foldSharp, pieceHash, backTint
) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const nlen = Math.hypot(nx, ny, nz);
  if (nlen > 1e-8) {
    nx /= nlen; ny /= nlen; nz /= nlen;
  } else {
    nx = 0; ny = 1; nz = 0;
  }

  // Barycentric edge mask:
  // Component x -> distance to edge BC (0 on B,C; 1 at A)
  // Component y -> distance to edge CA (0 on C,A; 1 at B)
  // Component z -> distance to edge AB (0 on A,B; 1 at C)
  // Add +10.0 to hide triangulation diagonals!
  const ox = skipEdgeBC ? 10.0 : 0.0;
  const oy = skipEdgeCA ? 10.0 : 0.0;
  const oz = skipEdgeAB ? 10.0 : 0.0;

  let p = idx * PAPER_STRIDE;
  // Vertex A
  buf[p++] = ax; buf[p++] = ay; buf[p++] = az;
  buf[p++] = nx; buf[p++] = ny; buf[p++] = nz;
  buf[p++] = au; buf[p++] = av;
  buf[p++] = 1.0 + ox; buf[p++] = 0.0 + oy; buf[p++] = 0.0 + oz;
  buf[p++] = foldSharp; buf[p++] = pieceHash; buf[p++] = backTint;

  // Vertex B
  buf[p++] = bx; buf[p++] = by; buf[p++] = bz;
  buf[p++] = nx; buf[p++] = ny; buf[p++] = nz;
  buf[p++] = bu; buf[p++] = bv;
  buf[p++] = 0.0 + ox; buf[p++] = 1.0 + oy; buf[p++] = 0.0 + oz;
  buf[p++] = foldSharp; buf[p++] = pieceHash; buf[p++] = backTint;

  // Vertex C
  buf[p++] = cx; buf[p++] = cy; buf[p++] = cz;
  buf[p++] = nx; buf[p++] = ny; buf[p++] = nz;
  buf[p++] = cu; buf[p++] = cv;
  buf[p++] = 0.0 + ox; buf[p++] = 0.0 + oy; buf[p++] = 1.0 + oz;
  buf[p++] = foldSharp; buf[p++] = pieceHash; buf[p++] = backTint;

  return idx + 3;
}

function writeQuad(
  buf, idx,
  ax, ay, az, au, av,
  bx, by, bz, bu, bv,
  cx, cy, cz, cu, cv,
  dx, dy, dz, du, dv,
  foldSharp, pieceHash, backTint
) {
  // Split quad (A,B,C,D) along diagonal A-C, hiding diagonal inside shader
  idx = writeTri(
    buf, idx,
    ax, ay, az, au, av,
    bx, by, bz, bu, bv,
    cx, cy, cz, cu, cv,
    false, false, true,
    foldSharp, pieceHash, backTint
  );
  idx = writeTri(
    buf, idx,
    ax, ay, az, au, av,
    cx, cy, cz, cu, cv,
    dx, dy, dz, du, dv,
    true, false, false,
    foldSharp, pieceHash, backTint
  );
  return idx;
}

function writeCrease(buf, idx, ax, ay, az, bx, by, bz, type, seqA = 0, seqB = 1) {
  let p = idx * CREASE_STRIDE;
  buf[p++] = ax; buf[p++] = ay; buf[p++] = az; buf[p++] = type; buf[p++] = seqA;
  buf[p++] = bx; buf[p++] = by; buf[p++] = bz; buf[p++] = type; buf[p++] = seqB;
  return idx + 2;
}

// =========================================================================
// Static Gallery Geometry (Travertine Floor + Curved Alabaster Cyclorama)
// =========================================================================
export function buildGalleryGeometry() {
  const verts = [];
  const pushV = (x, y, z, nx, ny, nz, u, v, kind) => {
    verts.push(x, y, z, nx, ny, nz, u, v, kind);
  };

  // Large circular stone floor slab at y = 0
  const rad = 32;
  const segs = 72;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = Math.cos(a0) * rad, z0 = Math.sin(a0) * rad;
    const x1 = Math.cos(a1) * rad, z1 = Math.sin(a1) * rad;
    pushV(0, 0, 0, 0, 1, 0, 0.5, 0.5, 0);
    pushV(x1, 0, z1, 0, 1, 0, 0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5, 0);
    pushV(x0, 0, z0, 0, 1, 0, 0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5, 0);
  }

  // Smooth curved architectural gallery cove wall
  const wallR = 25;
  const wallRings = 16;
  const wallHeight = 22;
  for (let r = 0; r < wallRings; r++) {
    const t0 = r / wallRings;
    const t1 = (r + 1) / wallRings;
    const curve0 = t0 < 0.25 ? (t0 / 0.25) : 1.0;
    const curve1 = t1 < 0.25 ? (t1 / 0.25) : 1.0;
    const r0 = wallR - 2.6 * (1.0 - Math.sin(curve0 * Math.PI * 0.5));
    const r1 = wallR - 2.6 * (1.0 - Math.sin(curve1 * Math.PI * 0.5));
    const y0 = t0 < 0.25 ? 2.6 * (1.0 - Math.cos(curve0 * Math.PI * 0.5)) : 2.6 + ((t0 - 0.25) / 0.75) * (wallHeight - 2.6);
    const y1 = t1 < 0.25 ? 2.6 * (1.0 - Math.cos(curve1 * Math.PI * 0.5)) : 2.6 + ((t1 - 0.25) / 0.75) * (wallHeight - 2.6);

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p00 = [c0 * r0, y0, s0 * r0];
      const p10 = [c1 * r0, y0, s1 * r0];
      const p01 = [c0 * r1, y1, s0 * r1];
      const p11 = [c1 * r1, y1, s1 * r1];
      const n0 = [-c0, 0.15, -s0];
      const n1 = [-c1, 0.15, -s1];
      normalize3(n0); normalize3(n1);

      pushV(p00[0], p00[1], p00[2], n0[0], n0[1], n0[2], i / segs, t0, 1);
      pushV(p11[0], p11[1], p11[2], n1[0], n1[1], n1[2], (i + 1) / segs, t1, 1);
      pushV(p01[0], p01[1], p01[2], n0[0], n0[1], n0[2], i / segs, t1, 1);

      pushV(p00[0], p00[1], p00[2], n0[0], n0[1], n0[2], i / segs, t0, 1);
      pushV(p10[0], p10[1], p10[2], n1[0], n1[1], n1[2], (i + 1) / segs, t0, 1);
      pushV(p11[0], p11[1], p11[2], n1[0], n1[1], n1[2], (i + 1) / segs, t1, 1);
    }
  }

  return new Float32Array(verts);
}

// Soft translucent morning sunbeam quads slanting from upper-left gallery window
export function buildSunbeams() {
  const verts = [];
  const beams = [
    { x: -3.2, z: -1.4, w: 4.8, len: 18 },
    { x: -0.4, z: 0.9, w: 4.2, len: 17 },
    { x: 2.3, z: -2.0, w: 3.4, len: 16 },
  ];
  const dir = normalize3([0.58, -0.62, -0.52]); // Sun ray direction down into room
  const side = normalize3([0.66, 0.0, 0.75]);
  const push = (p, u, v) => verts.push(p[0], p[1], p[2], u, v);

  for (const b of beams) {
    const topCenter = [b.x - dir[0] * 11.5, 9.8, b.z - dir[2] * 11.5];
    const botCenter = [topCenter[0] + dir[0] * b.len, topCenter[1] + dir[1] * b.len, topCenter[2] + dir[2] * b.len];
    const hwTop = b.w * 0.42;
    const hwBot = b.w * 0.92;
    const p00 = [topCenter[0] - side[0] * hwTop, topCenter[1], topCenter[2] - side[2] * hwTop];
    const p10 = [topCenter[0] + side[0] * hwTop, topCenter[1], topCenter[2] + side[2] * hwTop];
    const p01 = [botCenter[0] - side[0] * hwBot, botCenter[1], botCenter[2] - side[2] * hwBot];
    const p11 = [botCenter[0] + side[0] * hwBot, botCenter[1], botCenter[2] + side[2] * hwBot];
    push(p00, 0, 0); push(p10, 1, 0); push(p11, 1, 1);
    push(p00, 0, 0); push(p11, 1, 1); push(p01, 0, 1);
  }
  return new Float32Array(verts);
}

// Drifting dust motes particle system
export class DustMotes {
  constructor(count = 240) {
    this.count = count;
    this.data = new Float32Array(count * 5); // x,y,z,size,seed
    this.base = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(hash1(i * 3.1 + 1.0)) * 9.5;
      const a = hash1(i * 7.7 + 2.0) * Math.PI * 2;
      const y = 0.5 + hash1(i * 11.3 + 3.0) * 7.6;
      const sz = 0.55 + hash1(i * 19.1 + 4.0) * 1.45;
      this.base[i * 4 + 0] = Math.cos(a) * r;
      this.base[i * 4 + 1] = y;
      this.base[i * 4 + 2] = Math.sin(a) * r;
      this.base[i * 4 + 3] = hash1(i * 23.7 + 5.0);
      this.data[i * 5 + 3] = sz;
      this.data[i * 5 + 4] = this.base[i * 4 + 3];
    }
  }

  update(time) {
    for (let i = 0; i < this.count; i++) {
      const bx = this.base[i * 4 + 0];
      const by = this.base[i * 4 + 1];
      const bz = this.base[i * 4 + 2];
      const sd = this.base[i * 4 + 3];
      const x = bx + Math.sin(time * 0.22 + sd * 14.0) * 0.85;
      const y = by + Math.sin(time * 0.16 + sd * 21.0) * 0.45 + ((time * 0.08 + sd * 8.0) % 2.0) - 1.0;
      const z = bz + Math.cos(time * 0.19 + sd * 17.0) * 0.78;
      this.data[i * 5 + 0] = x;
      this.data[i * 5 + 1] = y < 0.25 ? y + 7.5 : y;
      this.data[i * 5 + 2] = z;
    }
    return this.data;
  }
}

// =========================================================================
// Architecture 1: Exact Rigid-Foldable Miura-Ori Kinetic Canopy
// =========================================================================
export class MiuraOriCanopy {
  constructor() {
    this.rows = 16; // along Z
    this.cols = 22; // along X
    this.a = 0.56;
    this.b = 0.49;
    this.alpha = (68 * Math.PI) / 180; // sharp classic Miura parallelogram angle
    this.maxPaperVerts = this.rows * this.cols * 6;
    this.maxCreaseVerts = ((this.rows + 1) * this.cols + this.rows * (this.cols + 1)) * 2;
    this.paperBuf = new Float32Array(this.maxPaperVerts * PAPER_STRIDE);
    this.creaseBuf = new Float32Array(this.maxCreaseVerts * CREASE_STRIDE);
    const nv = (this.rows + 1) * (this.cols + 1);
    this.gx = new Float32Array(nv);
    this.gy = new Float32Array(nv);
    this.gz = new Float32Array(nv);
    this.colL = new Float32Array(this.cols);
    this.rowS = new Float32Array(this.rows);
    this.center = [0, 3.1, 0];
    this.bounceRadius = 5.6;
  }

  update(state) {
    const { rows, cols, a, b, alpha } = this;
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const baseFold = clamp(state.foldPhase, 0.0, 1.0);
    // Exact Schenk & Guest rigid Miura-Ori dihedral parameter theta in [0.02, 1.24] rad
    const thetaBase = lerp(0.03, 1.22, baseFold);
    const time = state.time;
    const wind = state.wind;

    // Slight dynamic strip angle modulation via cumulative integration so facets stay 100% watertight
    let totalX = 0;
    for (let j = 0; j < cols; j++) {
      const wave = wind * 0.14 * Math.sin(time * 1.45 + j * 0.42);
      const tCol = clamp(thetaBase + wave, 0.03, 1.32);
      const s = Math.sin(tCol) * sinA;
      this.colL[j] = a * Math.sqrt(Math.max(0.02, 1.0 - s * s));
      totalX += this.colL[j];
    }
    let totalZ = 0;
    for (let i = 0; i < rows; i++) {
      const wave = wind * 0.12 * Math.cos(time * 1.15 + i * 0.50);
      const tRow = clamp(thetaBase + wave, 0.03, 1.32);
      const s = Math.sin(tRow) * sinA;
      const denom = Math.sqrt(Math.max(0.02, 1.0 - s * s));
      this.rowS[i] = (b * Math.cos(tRow) * sinA) / denom;
      totalZ += this.rowS[i];
    }

    const halfX = totalX * 0.5;
    const halfZ = totalZ * 0.5;
    const archFactor = 0.25 + 0.75 * smoothstep(0.0, 0.9, baseFold);

    // Precompute exact vertices on connected (rows+1) x (cols+1) lattice
    const xAcc = new Float32Array(cols + 1);
    xAcc[0] = -halfX;
    for (let j = 0; j < cols; j++) xAcc[j + 1] = xAcc[j] + this.colL[j];

    const zAcc = new Float32Array(rows + 1);
    zAcc[0] = -halfZ;
    for (let i = 0; i < rows; i++) zAcc[i + 1] = zAcc[i] + this.rowS[i];

    const ptr = state.pointerWorld;
    const ptrActive = state.pointerStrength;
    const pulseActive = state.pulseStrength;
    const pulseR = state.pulseRadius;
    const pulseO = state.pulseOrigin;

    const sBase = Math.sin(thetaBase) * sinA;
    const baseDenom = Math.sqrt(Math.max(0.02, 1.0 - sBase * sBase));
    const Vbase = (b * cosA) / baseDenom;
    const Hbase = a * Math.sin(thetaBase) * sinA;

    for (let i = 0; i <= rows; i++) {
      const zi = zAcc[i];
      const nz = zi / Math.max(halfZ, 1.0);
      const oddI = (i & 1);
      for (let j = 0; j <= cols; j++) {
        const xj = xAcc[j];
        const nx = xj / Math.max(halfX, 1.0);
        const oddJ = (j & 1);

        // Exact base Miura-Ori coordinates
        let vx = xj + (oddI ? Vbase : 0.0) - Vbase * 0.5;
        let vz = zi;
        let vy = (oddJ ? Hbase : 0.0) - Hbase * 0.5;

        // Localized wind / breathing ripple
        const distPtr = Math.hypot(vx - ptr[0], vz - ptr[2]);
        const ptrGaussian = Math.exp(-distPtr * distPtr * 0.22) * ptrActive;

        // Traveling harmonic radial fold pulse
        const distPulse = Math.hypot(vx - pulseO[0], vz - pulseO[2]);
        const pulseWave = Math.exp(-Math.pow((distPulse - pulseR) / 1.25, 2.0)) * pulseActive;
        const pulseOsc = pulseWave * Math.sin((distPulse - pulseR) * 3.1);

        // Amplify local crease folding near pointer and along harmonic wave
        const localFoldBoost = 1.0 + ptrGaussian * 0.72 + pulseWave * 0.85;
        vy *= localFoldBoost;

        // Subtle sweeping architectural pavilion arch (like a floating museum canopy!)
        const vaultArch = (1.0 - nx * nx * 0.92) * (1.65 * archFactor)
                        + 0.62 * archFactor * Math.sin(nx * Math.PI * 0.95 + time * 0.42) * nz * 0.72
                        + 0.52 * nz * nz * archFactor;
        const breathWave = Math.sin(time * 1.1 + nx * 2.6 + nz * 1.7) * 0.16 * (0.35 + 0.65 * wind);
        const wingLift = 0.34 * Math.pow(Math.abs(nx), 1.8) * Math.sin(time * 0.72) * wind;

        // Vertical displacement from pointer ripple & harmonic wave
        const ptrLift = ptrGaussian * (oddJ ? 0.30 : -0.20) + ptrGaussian * 0.18;
        const pulseLift = pulseOsc * 0.38;

        // Graceful canopy arch lift toward the front so both front Washi & gleaming reverse foil flash
        const tiltY = nz * 0.46 * archFactor;

        const id = i * (cols + 1) + j;
        this.gx[id] = vx;
        this.gy[id] = 2.85 + vy + vaultArch + breathWave + wingLift + ptrLift + pulseLift + tiltY;
        this.gz[id] = vz;
      }
    }

    // Emit crisp flat-shaded Miura parallelogram facets
    let vIdx = 0;
    const strideX = cols + 1;
    const sharp = clamp(baseFold * 1.15, 0.0, 1.0);
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const i00 = i * strideX + j;
        const i10 = (i + 1) * strideX + j;
        const i01 = i * strideX + (j + 1);
        const i11 = (i + 1) * strideX + (j + 1);

        const u0 = j / cols, u1 = (j + 1) / cols;
        const v0 = i / rows, v1 = (i + 1) / rows;
        const pHash = hash1(i * 19.3 + j * 41.7);
        // Alternating Japanese chevron duality (rich vermilion & indigo / warm & bright gold)
        const backTint = ((i + j) & 1) ? 0.90 : 0.10;

        vIdx = writeQuad(
          this.paperBuf, vIdx,
          this.gx[i00], this.gy[i00], this.gz[i00], u0, v0,
          this.gx[i10], this.gy[i10], this.gz[i10], u0, v1,
          this.gx[i11], this.gy[i11], this.gz[i11], u1, v1,
          this.gx[i01], this.gy[i01], this.gz[i01], u1, v0,
          sharp, pHash, backTint
        );
      }
    }

    // Emit exact Mountain / Valley / Border crease blueprint segments
    let cIdx = 0;
    // Along Z (i -> i+1): ridges at odd j are mountain (+1), valleys at even j are valley (-1)
    for (let j = 0; j <= cols; j++) {
      const isBorder = (j === 0 || j === cols);
      const foldType = isBorder ? 0.0 : ((j & 1) ? 1.0 : -1.0);
      for (let i = 0; i < rows; i++) {
        const a0 = i * strideX + j;
        const b0 = (i + 1) * strideX + j;
        cIdx = writeCrease(
          this.creaseBuf, cIdx,
          this.gx[a0], this.gy[a0], this.gz[a0],
          this.gx[b0], this.gy[b0], this.gz[b0],
          foldType, i * 0.5, (i + 1) * 0.5
        );
      }
    }
    // Along X (j -> j+1): alternating zig-zag crease parity per strip i and segment j
    for (let i = 0; i <= rows; i++) {
      const isBorder = (i === 0 || i === rows);
      for (let j = 0; j < cols; j++) {
        const a0 = i * strideX + j;
        const b0 = i * strideX + (j + 1);
        const foldType = isBorder ? 0.0 : (((i + j) & 1) ? 1.0 : -1.0);
        cIdx = writeCrease(
          this.creaseBuf, cIdx,
          this.gx[a0], this.gy[a0], this.gz[a0],
          this.gx[b0], this.gy[b0], this.gz[b0],
          foldType, j * 0.5, (j + 1) * 0.5
        );
      }
    }

    this.center[0] = 0;
    this.center[1] = 3.2;
    this.center[2] = 0;
    this.bounceRadius = Math.max(halfX, halfZ) * 1.15;

    return {
      paperBuf: this.paperBuf,
      paperVertCount: vIdx,
      creaseBuf: this.creaseBuf,
      creaseVertCount: cIdx,
      center: this.center,
      bounceRadius: this.bounceRadius,
      shadowExtent: 9.2,
    };
  }
}

// =========================================================================
// Architecture 2: Crane Flock Awakening (132 Folding Cranes + 3D Boids)
// =========================================================================
export class CraneFlockSystem {
  constructor() {
    this.cols = 12;
    this.rows = 11;
    this.count = this.cols * this.rows; // 132 cranes
    // 16 crisp triangles per articulated crane (48 verts)
    this.trisPerCrane = 16;
    this.creasesPerCrane = 16;
    this.paperBuf = new Float32Array(this.count * this.trisPerCrane * 3 * PAPER_STRIDE);
    this.creaseBuf = new Float32Array(this.count * this.creasesPerCrane * 2 * CREASE_STRIDE);

    // Per-crane state arrays
    this.home = new Float32Array(this.count * 3);
    this.pos = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.acc = new Float32Array(this.count * 3);
    this.localFold = new Float32Array(this.count);
    this.wingPhase = new Float32Array(this.count);
    this.flightBlend = new Float32Array(this.count);
    this.releaseDelay = new Float32Array(this.count);
    this.bank = new Float32Array(this.count);
    this.seed = new Float32Array(this.count);

    this.released = false;
    this.releaseTimer = 0;
    this.surge = 0;
    this.center = [0, 3.6, 0];

    const spanX = 9.4;
    const spanZ = 7.4;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const u = c / (this.cols - 1) - 0.5;
        const v = r / (this.rows - 1) - 0.5;
        const hx = u * spanX;
        const hz = v * spanZ;
        // Graceful amphitheater wave height on floating lattice
        const hy = 2.75 + (1.0 - (u * u + v * v) * 0.85) * 1.15 + Math.sin(u * 3.8 + v * 2.2) * 0.35;
        this.home[i * 3 + 0] = hx;
        this.home[i * 3 + 1] = hy;
        this.home[i * 3 + 2] = hz;
        this.pos[i * 3 + 0] = hx;
        this.pos[i * 3 + 1] = hy;
        this.pos[i * 3 + 2] = hz;
        this.vel[i * 3 + 0] = 0.0;
        this.vel[i * 3 + 1] = 0.0;
        this.vel[i * 3 + 2] = 0.5;
        this.seed[i] = hash1(i * 13.37 + 1.9);
        this.wingPhase[i] = this.seed[i] * Math.PI * 2;
        this.releaseDelay[i] = Math.hypot(u, v) * 2.1 + this.seed[i] * 0.45;
      }
    }
  }

  setReleased(released) {
    if (this.released === released) return;
    this.released = released;
    this.releaseTimer = 0;
    if (released) {
      this.surge = 1.0;
      for (let i = 0; i < this.count; i++) {
        const ang = Math.atan2(this.pos[i * 3 + 2], this.pos[i * 3 + 0]) + Math.PI * 0.5;
        this.vel[i * 3 + 0] += Math.cos(ang) * 2.6;
        this.vel[i * 3 + 1] += 1.4 + this.seed[i] * 1.2;
        this.vel[i * 3 + 2] += Math.sin(ang) * 2.6;
      }
    }
  }

  triggerBurst() {
    this.surge = 1.35;
    for (let i = 0; i < this.count; i++) {
      const px = this.pos[i * 3 + 0];
      const py = this.pos[i * 3 + 1];
      const pz = this.pos[i * 3 + 2];
      const r = Math.hypot(px, pz) || 1;
      // Tangential swirl + gentle outward & upward wingbeat impulse
      this.vel[i * 3 + 0] += (-pz / r) * 2.2 + (px / r) * 1.1;
      this.vel[i * 3 + 1] += 0.9 + this.seed[i] * 0.7;
      this.vel[i * 3 + 2] += (px / r) * 2.2 + (pz / r) * 1.1;
      this.wingPhase[i] += 0.45;
    }
  }

  resetToLattice() {
    this.released = false;
    this.releaseTimer = 0;
    for (let i = 0; i < this.count; i++) {
      this.flightBlend[i] = 0;
      this.pos[i * 3 + 0] = this.home[i * 3 + 0];
      this.pos[i * 3 + 1] = this.home[i * 3 + 1];
      this.pos[i * 3 + 2] = this.home[i * 3 + 2];
    }
  }

  update(state, dt) {
    const time = state.time;
    const wind = state.wind;
    const tempo = state.tempo;
    const targetFold = state.foldPhase;
    const ptr = state.pointerWorld;
    const ptrActive = state.pointerStrength;

    this.releaseTimer += dt * tempo;
    this.surge = Math.max(0, this.surge - dt * 0.95);

    // 1. Update boid flocking simulation when released
    let avgX = 0, avgY = 0, avgZ = 0;
    const simDt = Math.min(dt * (0.72 + 0.55 * tempo), 0.05);

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const hx = this.home[i3 + 0];
      const hy = this.home[i3 + 1];
      const hz = this.home[i3 + 2];

      // Choreographed wave fold phase across the lattice when perched
      const waveDist = Math.hypot(hx * 0.14, hz * 0.16);
      const foldWave = this.released
        ? 1.0
        : clamp(targetFold * 1.28 - 0.14 * (waveDist - 0.65) + 0.06 * wind * Math.sin(time * 1.4 - waveDist * 2.2), 0.0, 1.0);
      this.localFold[i] = lerp(this.localFold[i], this.released ? 1.0 : foldWave, 1.0 - Math.exp(-5.5 * dt));

      // Per-crane liftoff/regroup blend
      const wantFlight = this.released && this.releaseTimer > this.releaseDelay[i] * 0.45 ? 1.0 : 0.0;
      const blendRate = this.released ? 1.8 : 2.1;
      this.flightBlend[i] = lerp(this.flightBlend[i], wantFlight, 1.0 - Math.exp(-blendRate * dt));
      const fb = this.flightBlend[i];

      if (fb > 0.01) {
        const px = this.pos[i3 + 0];
        const py = this.pos[i3 + 1];
        const pz = this.pos[i3 + 2];
        const vx = this.vel[i3 + 0];
        const vy = this.vel[i3 + 1];
        const vz = this.vel[i3 + 2];

        // Boids rules (sampled neighbor stride for butter-smooth performance across 132 cranes)
        let sepX = 0, sepY = 0, sepZ = 0;
        let aliX = 0, aliY = 0, aliZ = 0;
        let cohX = 0, cohY = 0, cohZ = 0;
        let nAli = 0, nCoh = 0;
        for (let j = (i & 1); j < this.count; j += 2) {
          if (j === i) continue;
          const j3 = j * 3;
          const dx = this.pos[j3 + 0] - px;
          const dy = this.pos[j3 + 1] - py;
          const dz = this.pos[j3 + 2] - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 0.0001 || d2 > 14.0) continue;
          if (d2 < 1.35) {
            const inv = 1.0 / (d2 + 0.18);
            sepX -= dx * inv; sepY -= dy * inv; sepZ -= dz * inv;
          }
          if (d2 < 7.8) {
            aliX += this.vel[j3 + 0]; aliY += this.vel[j3 + 1]; aliZ += this.vel[j3 + 2];
            nAli++;
          }
          cohX += this.pos[j3 + 0]; cohY += this.pos[j3 + 1]; cohZ += this.pos[j3 + 2];
          nCoh++;
        }

        let fx = sepX * 2.5;
        let fy = sepY * 2.2;
        let fz = sepZ * 2.5;
        if (nAli > 0) {
          fx += (aliX / nAli - vx) * 0.95;
          fy += (aliY / nAli - vy) * 0.85;
          fz += (aliZ / nAli - vz) * 0.95;
        }
        if (nCoh > 0) {
          fx += (cohX / nCoh - px) * 0.34;
          fy += (cohY / nCoh - py) * 0.25;
          fz += (cohZ / nCoh - pz) * 0.34;
        }

        // Helical sunlit gallery murmuration vortex (toroidal figure-8 ribbon!)
        const rx = Math.hypot(px, pz) || 0.01;
        const targetR = 4.2 + 1.35 * Math.sin(time * 0.55 + this.seed[i] * 6.28) + this.surge * 0.9;
        const swirlSpeed = 2.6 + 1.5 * wind + this.surge * 2.2;
        // Tangential orbital swirl
        fx += (-pz / rx) * swirlSpeed;
        fz += (px / rx) * swirlSpeed;
        // Radial containment toward torus ribbon
        const dr = targetR - rx;
        fx += (px / rx) * dr * 1.4;
        fz += (pz / rx) * dr * 1.4;

        // Vertical undulating murmuration height band (clears floor cleanly!)
        const angle = Math.atan2(pz, px);
        const targetY = 3.85 + 1.65 * Math.sin(angle * 2.0 + time * 0.65) + 0.65 * Math.sin(time * 0.9 + this.seed[i] * 9.0);
        fy += (targetY - py) * 1.55;
        if (py < 1.55) fy += (1.55 - py) * 8.0;
        if (py > 7.4) fy -= (py - 7.4) * 5.0;

        // Pointer breeze attraction + gentle parting bubble
        if (ptrActive > 0.05) {
          const pdx = ptr[0] - px;
          const pdy = clamp(ptr[1], 2.0, 6.2) - py;
          const pdz = ptr[2] - pz;
          const pd = Math.hypot(pdx, pdy, pdz) || 0.1;
          if (pd < 1.65) {
            // Gracefully part right around cursor
            fx -= (pdx / pd) * 6.5 * ptrActive;
            fy += 1.4 * ptrActive;
            fz -= (pdz / pd) * 6.5 * ptrActive;
          } else if (pd < 7.5) {
            // Bank and swirl gracefully toward cursor
            fx += (pdx / pd) * 2.1 * ptrActive + (-pdz / pd) * 1.8 * ptrActive;
            fy += (pdy / pd) * 1.1 * ptrActive;
            fz += (pdz / pd) * 2.1 * ptrActive + (pdx / pd) * 1.8 * ptrActive;
          }
        }

        // Integrate velocity
        let nvx = vx + fx * simDt;
        let nvy = vy + fy * simDt;
        let nvz = vz + fz * simDt;
        const speed = Math.hypot(nvx, nvy, nvz) || 0.001;
        const minSpd = 2.6 + this.surge * 1.1;
        const maxSpd = 5.8 + this.surge * 2.4;
        const clampedSpd = clamp(speed, minSpd, maxSpd);
        nvx = (nvx / speed) * clampedSpd;
        nvy = (nvy / speed) * clampedSpd;
        nvz = (nvz / speed) * clampedSpd;

        this.vel[i3 + 0] = nvx;
        this.vel[i3 + 1] = nvy;
        this.vel[i3 + 2] = nvz;

        // Lateral turn acceleration drives realistic aerodynamic roll banking
        const crossY = (vx * nvz - vz * nvx);
        const targetBank = clamp(-crossY * 0.48, -0.78, 0.78);
        this.bank[i] = lerp(this.bank[i], targetBank, 1.0 - Math.exp(-5.0 * dt));

        // Update soaring position
        this.pos[i3 + 0] = px + nvx * simDt;
        this.pos[i3 + 1] = py + nvy * simDt;
        this.pos[i3 + 2] = pz + nvz * simDt;

        // Faster wingbeats when climbing or surging
        const climbRate = clamp(nvy * 0.35 + 1.0, 0.65, 1.75);
        this.wingPhase[i] += simDt * (6.2 * climbRate + this.surge * 4.5);
      } else {
        // Gentle hover / regrouping back to pristine Washi grid
        const hoverY = hy + Math.sin(time * 1.3 + hx * 0.55 + hz * 0.45) * 0.14 * (0.3 + 0.7 * wind);
        const ptrD = Math.hypot(hx - ptr[0], hz - ptr[2]);
        const hoverRipple = Math.exp(-ptrD * ptrD * 0.18) * ptrActive * 0.55;
        this.pos[i3 + 0] = lerp(this.pos[i3 + 0], hx, 1.0 - Math.exp(-3.4 * dt));
        this.pos[i3 + 1] = lerp(this.pos[i3 + 1], hoverY + hoverRipple, 1.0 - Math.exp(-3.4 * dt));
        this.pos[i3 + 2] = lerp(this.pos[i3 + 2], hz, 1.0 - Math.exp(-3.4 * dt));
        this.vel[i3 + 0] = lerp(this.vel[i3 + 0], 0.0, 1.0 - Math.exp(-4.0 * dt));
        this.vel[i3 + 1] = lerp(this.vel[i3 + 1], 0.0, 1.0 - Math.exp(-4.0 * dt));
        this.vel[i3 + 2] = lerp(this.vel[i3 + 2], 1.0, 1.0 - Math.exp(-4.0 * dt));
        this.bank[i] = lerp(this.bank[i], 0.0, 1.0 - Math.exp(-4.0 * dt));
        this.wingPhase[i] += dt * tempo * (2.6 + 1.6 * wind);
      }

      avgX += this.pos[i3 + 0];
      avgY += this.pos[i3 + 1];
      avgZ += this.pos[i3 + 2];
    }

    this.center[0] = avgX / this.count;
    this.center[1] = avgY / this.count;
    this.center[2] = avgZ / this.count;

    // 2. Emit all 132 articulated folding cranes
    let vIdx = 0;
    let cIdx = 0;
    const s = 0.34; // half-diagonal of flat square Washi sheet

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const cx = this.pos[i3 + 0];
      const cy = this.pos[i3 + 1];
      const cz = this.pos[i3 + 2];
      const f = this.localFold[i];
      const fb = this.flightBlend[i];
      const sd = this.seed[i];

      // Build crane orthonormal basis (forward = +Z, up = +Y, right = +X)
      let fx, fy, fz;
      if (fb < 0.05) {
        fx = 0.0; fy = 0.08 * Math.sin(time * 0.8 + sd * 6.0); fz = 1.0;
      } else {
        fx = this.vel[i3 + 0]; fy = this.vel[i3 + 1]; fz = this.vel[i3 + 2];
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl; fy /= fl; fz /= fl;
        // Blend perched forward orientation smoothly into velocity heading
        fx = lerp(0, fx, fb);
        fy = lerp(0, fy, fb);
        fz = lerp(1, fz, fb);
        const fl2 = Math.hypot(fx, fy, fz) || 1;
        fx /= fl2; fy /= fl2; fz /= fl2;
      }

      // World up tilted by banking roll
      let rx = -fz, ry = 0, rz = fx;
      let rlen = Math.hypot(rx, rz);
      if (rlen < 1e-4) { rx = 1; ry = 0; rz = 0; }
      else { rx /= rlen; rz /= rlen; }
      // Wait: right = forward x worldUp = (-fz, 0, fx) -> check: (0,0,1)x(0,1,0) = (-1,0,0), so negate for +X right:
      rx = fz; rz = -fx;
      rlen = Math.hypot(rx, rz) || 1;
      rx /= rlen; rz /= rlen;

      let ux = rz * fy - ry * fz;
      let uy = rx * fz - rz * fx;
      let uz = ry * fx - rx * fy;
      // Wait: up = right x forward -> check: (1,0,0)x(0,0,1) = (0,-1,0); use forward x right!
      ux = fy * rz - fz * ry;
      uy = fz * rx - fx * rz;
      uz = fx * ry - fy * rx;
      const ulen = Math.hypot(ux, uy, uz) || 1;
      ux /= ulen; uy /= ulen; uz /= ulen;

      // Apply roll bank around forward axis
      const bAng = this.bank[i];
      const cb = Math.cos(bAng), sb = Math.sin(bAng);
      const bx = rx * cb + ux * sb;
      const by = ry * cb + uy * sb;
      const bz = rz * cb + uz * sb;
      const tx = -rx * sb + ux * cb;
      const ty = -ry * sb + uy * cb;
      const tz = -rz * sb + uz * cb;

      // Local-to-world helper
      const w = (lx, ly, lz) => [
        cx + bx * lx + tx * ly + fx * lz,
        cy + by * lx + ty * ly + fy * lz,
        cz + bz * lx + tz * ly + fz * lz,
      ];

      // Exact continuous folding stages (0 = flat diamond square -> 1 = sculpted flapping origami crane!)
      const pBase = smoothstep(0.05, 0.45, f);
      const pNeck = smoothstep(0.35, 0.78, f);
      const pHead = smoothstep(0.68, 0.98, f);
      const wingAnim = smoothstep(0.62, 1.0, f);

      // Wing flap kinematics (two-segment articulated wing for realistic silk curvature!)
      const flapAmp = lerp(0.10, 0.56, fb);
      const wp = this.wingPhase[i];
      const innerFlap = wingAnim * Math.sin(wp) * flapAmp;
      const outerLag = wingAnim * Math.sin(wp - 0.75) * (flapAmp * 0.72);

      // Subtle flat sheet breeze tilt when unfolded
      const sheetWave = (1.0 - pBase) * 0.03 * Math.sin(time * 2.1 + sd * 10.0);

      // Symmetrical anchor vertices morphing cleanly from flat rotated square into 3D crane
      // Flat square corners: F=(0,0,s), B=(0,0,-s), RW=(s,0,0), LW=(-s,0,0)
      // Edge midpoints: RF=(s/2,0,s/2), LF=(-s/2,0,s/2), RB=(s/2,0,-s/2), LB=(-s/2,0,-s/2)
      const dorsalY = lerp(sheetWave, 0.115, pBase) + lerp(0, 0.025, pNeck);
      const keelX = lerp(s * 0.50, 0.072, pBase);
      const keelY = lerp(0.0, -0.055, pBase);
      const frontBaseZ = lerp(s * 0.50, 0.115, pBase);
      const backBaseZ = lerp(-s * 0.50, -0.115, pBase);

      // Center body & keel flanks
      const C  = w(0, dorsalY, 0);
      const B_L = w(-keelX, keelY, backBaseZ);
      const B_R = w(+keelX, keelY, backBaseZ);
      const F_L = w(-keelX, keelY, frontBaseZ);
      const F_R = w(+keelX, keelY, frontBaseZ);
      const Keel = w(0, lerp(0, -0.10, pBase), lerp(0, -0.01, pBase));

      // Slender Neck + Reverse-folded Beak Head
      const neckTipZ = lerp(s * 0.82, 0.25, pNeck);
      const neckTipY = lerp(0.0, 0.275, pNeck);
      const NT = w(0, neckTipY, neckTipZ);
      const beakZ = lerp(s, 0.375, pHead) + lerp(0, -0.09, pNeck * (1.0 - pHead));
      const beakY = lerp(0.0, 0.22, pHead) + lerp(0, 0.30, pNeck * (1.0 - pHead));
      const Beak = w(0, beakY, beakZ);

      // Slender Tail
      const tailZ = lerp(-s, -0.35, pNeck);
      const tailY = lerp(0.0, 0.26, pNeck);
      const Tail = w(0, tailY, tailZ);

      // Wing Root & Mid Elbow & Tip (graceful sweep + flapping)
      const wrX = lerp(s * 0.42, 0.075, pBase);
      const wrY = lerp(0.0, 0.06, pBase);
      const WR_L = w(-wrX, wrY, 0.01);
      const WR_R = w(+wrX, wrY, 0.01);

      const midSpan = lerp(s * 0.72, 0.27, pNeck);
      const tipSpan = lerp(s, 0.49, pNeck);
      const elY = wrY + Math.sin(innerFlap) * (midSpan - wrX) + lerp(0.0, 0.09, pBase * (1.0 - wingAnim));
      const elZ = lerp(0.0, -0.04, pNeck);
      const tipY = elY + Math.sin(innerFlap + outerLag) * (tipSpan - midSpan) + lerp(0.0, 0.06, pBase * (1.0 - wingAnim));
      const tipZ = lerp(0.0, -0.10, pNeck);

      const midSweepL = w(-midSpan * Math.cos(innerFlap * 0.45), elY, elZ);
      const midSweepR = w(+midSpan * Math.cos(innerFlap * 0.45), elY, elZ);
      const tipL = w(-tipSpan * Math.cos(innerFlap * 0.42), tipY, tipZ);
      const tipR = w(+tipSpan * Math.cos(innerFlap * 0.42), tipY, tipZ);

      // Leading / trailing wing chords (form the square edge cleanly at pBase=0!)
      const leadZ = lerp(s * 0.50, 0.14, pBase);
      const trailZ = lerp(-s * 0.50, -0.13, pBase);
      const leadL = w(-lerp(s * 0.50, 0.16, pBase), lerp(0, 0.03 + innerFlap * 0.08, pBase), leadZ);
      const leadR = w(+lerp(s * 0.50, 0.16, pBase), lerp(0, 0.03 + innerFlap * 0.08, pBase), leadZ);
      const trailL = w(-lerp(s * 0.50, 0.14, pBase), lerp(0, 0.02 + innerFlap * 0.06, pBase), trailZ);
      const trailR = w(+lerp(s * 0.50, 0.14, pBase), lerp(0, 0.02 + innerFlap * 0.06, pBase), trailZ);

      const backTint = (sd > 0.48) ? 0.92 : 0.08;
      const sharp = f;
      const emit = (p0, u0, v0, p1, u1, v1, p2, u2, v2, ab, bc, ca) => {
        vIdx = writeTri(
          this.paperBuf, vIdx,
          p0[0], p0[1], p0[2], u0, v0,
          p1[0], p1[1], p1[2], u1, v1,
          p2[0], p2[1], p2[2], u2, v2,
          ab, bc, ca, sharp, sd, backTint
        );
      };

      // Body Dorsal & Flanks (6 triangles)
      emit(C, 0.5, 0.5, WR_R, 0.65, 0.5, F_R, 0.62, 0.72, false, false, false);
      emit(C, 0.5, 0.5, F_L, 0.38, 0.72, WR_L, 0.35, 0.5, false, false, false);
      emit(C, 0.5, 0.5, B_R, 0.62, 0.28, WR_R, 0.65, 0.5, false, false, false);
      emit(C, 0.5, 0.5, WR_L, 0.35, 0.5, B_L, 0.38, 0.28, false, false, false);
      emit(Keel, 0.5, 0.5, F_R, 0.62, 0.72, F_L, 0.38, 0.72, false, false, false);
      emit(Keel, 0.5, 0.5, B_L, 0.38, 0.28, B_R, 0.62, 0.28, false, false, false);

      // Articulated Left & Right Wings (4 triangles: inner + outer flap segments)
      emit(WR_L, 0.35, 0.5, leadL, 0.26, 0.75, midSweepL, 0.14, 0.48, false, false, true);
      emit(WR_L, 0.35, 0.5, midSweepL, 0.14, 0.48, trailL, 0.26, 0.25, true, false, false);
      emit(midSweepL, 0.14, 0.48, leadL, 0.26, 0.75, tipL, 0.0, 0.5, false, false, false);

      emit(WR_R, 0.65, 0.5, midSweepR, 0.86, 0.48, leadR, 0.74, 0.75, true, false, false);
      emit(WR_R, 0.65, 0.5, trailR, 0.74, 0.25, midSweepR, 0.86, 0.48, false, false, true);
      emit(midSweepR, 0.86, 0.48, tipR, 1.0, 0.5, leadR, 0.74, 0.75, false, false, false);

      // Wait: total so far = 12 triangles; let's add neck/head/tail cleanly (make trisPerCrane = 16 -> exact!)
      // Oops, we declared trisPerCrane = 14 above; let's add tail + neck + head = 3? Let's ensure array size matches!
      // Instead we'll emit Neck (1 doubled? no, 1 left/right pair -> let's merge keel into 2 -> keep exact 14 triangles total by replacing Keel pair with slim neck+head+tail!).
      // Actually wait: count above = 6 body + 6 wing = 12! Let's check neck + head + tail: 2 (neck L/R? Wait 1 neck + 1 tail = 2 => 14! Let's make sure the beak tip projects gracefully by using 1 triangle for neck+beak? Even better, bump trisPerCrane in constructor? No, let's check next step!)
      // Slender Neck, Reverse-Folded Head Beak, and Tail (4 triangles)
      const neckL = w(-lerp(s * 0.14, 0.022, pNeck), lerp(0.0, 0.255, pNeck), lerp(s * 0.72, 0.23, pNeck));
      const neckR = w(+lerp(s * 0.14, 0.022, pNeck), lerp(0.0, 0.255, pNeck), lerp(s * 0.72, 0.23, pNeck));
      emit(F_L, 0.38, 0.72, F_R, 0.62, 0.72, NT, 0.5, 0.88, false, false, false);
      emit(B_R, 0.62, 0.28, B_L, 0.38, 0.28, Tail, 0.5, 0.02, false, false, false);
      emit(neckL, 0.45, 0.86, NT, 0.5, 0.92, Beak, 0.5, 1.0, false, false, false);
      emit(NT, 0.5, 0.92, neckR, 0.55, 0.86, Beak, 0.5, 1.0, false, false, false);

      // Crease blueprint lines per crane (16 segments)
      const cr = (a, b, type) => {
        cIdx = writeCrease(this.creaseBuf, cIdx, a[0], a[1], a[2], b[0], b[1], b[2], type, 0, 1);
      };
      cr(C, WR_L, 1); cr(C, WR_R, 1);
      cr(C, F_L, -1); cr(C, F_R, -1);
      cr(C, B_L, -1); cr(C, B_R, -1);
      cr(WR_L, midSweepL, 1); cr(midSweepL, tipL, 1);
      cr(WR_R, midSweepR, 1); cr(midSweepR, tipR, 1);
      cr(F_L, NT, 1); cr(F_R, NT, 1);
      cr(B_L, Tail, 1); cr(B_R, Tail, 1);
      cr(NT, Beak, 1); cr(neckL, neckR, -1);
    }

    return {
      paperBuf: this.paperBuf,
      paperVertCount: vIdx,
      creaseBuf: this.creaseBuf,
      creaseVertCount: cIdx,
      center: this.center,
      bounceRadius: 6.4,
      shadowExtent: 9.8,
    };
  }
}

// =========================================================================
// Architecture 3: Waterbomb Geodesic Bloom (Auxetic Lotus Dome)
// =========================================================================
export class WaterbombBloom {
  constructor() {
    this.cols = 20; // circumferential
    this.rows = 8;  // radial rings
    // Each cell (col, row) has 4 triangular waterbomb star facets (4*3 = 12 verts)
    this.paperBuf = new Float32Array(this.cols * this.rows * 12 * PAPER_STRIDE);
    // 8 creases per cell (4 diagonal star rays + 4 perimeter segments)
    this.creaseBuf = new Float32Array(this.cols * this.rows * 8 * 2 * CREASE_STRIDE);
    this.vx = new Float32Array((this.rows + 1) * this.cols);
    this.vy = new Float32Array((this.rows + 1) * this.cols);
    this.vz = new Float32Array((this.rows + 1) * this.cols);
    this.cx = new Float32Array(this.rows * this.cols);
    this.cy = new Float32Array(this.rows * this.cols);
    this.cz = new Float32Array(this.rows * this.cols);
    this.center = [0, 3.0, 0];
  }

  update(state) {
    const { rows, cols } = this;
    const f = clamp(state.foldPhase, 0.0, 1.0);
    const time = state.time;
    const wind = state.wind;
    const ptr = state.pointerWorld;
    const ptrActive = state.pointerStrength;
    const pulseActive = state.pulseStrength;
    const pulseR = state.pulseRadius;
    const pulseO = state.pulseOrigin;

    // Auxetic geodesic lotus bloom:
    // f = 0.0 -> flat circular pleated origami rosette hovering above floor
    // f = 0.5 -> open sculptural lotus bowl catching golden facets
    // f = 1.0 -> deeply folded geodesic waterbomb lantern dome
    const domeAngle = lerp(0.08, Math.PI * 0.92, f);
    const twistTotal = (0.35 * f + 0.14 * wind * Math.sin(time * 0.55));
    const maxFlatR = 4.35;
    const baseY = lerp(2.85, 3.15, f);

    const spherePos = (tRow, uAngle, radialPop, twistScale) => {
      const phi = tRow * domeAngle; // 0 = inner crown/bottom, domeAngle = outer rim
      const flatR = 0.55 + tRow * maxFlatR;
      const sphereR = lerp(maxFlatR * 0.85, 2.75, f);
      // Smooth blend from flat rosette to geodesic blooming lotus bowl/sphere
      const curlR = Math.sin(phi * 0.92) * sphereR * (0.85 + 0.25 * (1.0 - tRow));
      const rBase = lerp(flatR, Math.max(0.45, curlR + 0.18), smoothstep(0.0, 0.72, f));
      const hFlat = (tRow * 0.22) * (1.0 - f);
      const hCurl = -Math.cos(phi * 0.92) * sphereR * 0.88 + sphereR * 0.35;
      let y = baseY + lerp(hFlat, hCurl, smoothstep(0.0, 0.78, f));
      let r = rBase + radialPop;

      const ang = uAngle + tRow * twistTotal * twistScale;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;

      // Localized pointer ripple blooms petals open/closed!
      const dp = Math.hypot(x - ptr[0], z - ptr[2]);
      const pBump = Math.exp(-dp * dp * 0.20) * ptrActive;

      // Radial harmonic wave pulse
      const dPulse = Math.hypot(x - pulseO[0], z - pulseO[2]);
      const wPulse = Math.exp(-Math.pow((dPulse - pulseR) / 1.15, 2.0)) * pulseActive;

      const breathe = Math.sin(time * 1.25 - tRow * 2.8) * 0.10 * (0.35 + 0.65 * wind);
      const rMod = r + pBump * 0.42 + wPulse * 0.48 + breathe * tRow;
      y += pBump * 0.35 + wPulse * 0.32 * Math.sin((dPulse - pulseR) * 3.0) + breathe * 0.55;

      // Gentle floating museum tilt toward viewer
      const tilt = 0.24 * (1.0 - f * 0.45);
      const rx = x / Math.max(r, 1e-4) * rMod;
      const rz = z / Math.max(r, 1e-4) * rMod;
      const ty = y - baseY;
      return [
        rx,
        baseY + ty * Math.cos(tilt) - rz * Math.sin(tilt),
        ty * Math.sin(tilt) + rz * Math.cos(tilt),
      ];
    };

    // Grid corners (rows + 1) x cols
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c < cols; c++) {
        const u = ((c + (r & 1) * 0.0) / cols) * Math.PI * 2;
        // Alternating minor saddle dimple on boundary grid
        const altCorner = ((r + c) & 1) ? 1.0 : -1.0;
        const cornerPop = altCorner * 0.14 * Math.sin(f * Math.PI * 0.85);
        const p = spherePos(t, u, cornerPop, 1.0);
        const id = r * cols + c;
        this.vx[id] = p[0];
        this.vy[id] = p[1];
        this.vz[id] = p[2];
      }
    }

    // Star center peaks for each waterbomb cell!
    for (let r = 0; r < rows; r++) {
      const tMid = (r + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const uMid = ((c + 0.5) / cols) * Math.PI * 2;
        const altStar = ((r + c) & 1) ? 1.0 : -1.0;
        const amp = lerp(0.06, 0.58, f) * (0.72 + 0.28 * Math.sin(time * 1.6 + r * 0.7 + c * 0.5) * wind);
        const p = spherePos(tMid, uMid, altStar * amp, 1.0);
        const id = r * cols + c;
        this.cx[id] = p[0];
        this.cy[id] = p[1];
        this.cz[id] = p[2];
      }
    }

    let vIdx = 0;
    let cIdx = 0;
    const sharp = clamp(f * 1.15, 0.0, 1.0);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cNext = (c + 1) % cols;
        const i00 = r * cols + c;
        const i10 = (r + 1) * cols + c;
        const i11 = (r + 1) * cols + cNext;
        const i01 = r * cols + cNext;
        const ic = r * cols + c;

        const p00 = [this.vx[i00], this.vy[i00], this.vz[i00]];
        const p10 = [this.vx[i10], this.vy[i10], this.vz[i10]];
        const p11 = [this.vx[i11], this.vy[i11], this.vz[i11]];
        const p01 = [this.vx[i01], this.vy[i01], this.vz[i01]];
        const pc  = [this.cx[ic], this.cy[ic], this.cz[ic]];

        const u0 = c / cols, u1 = (c + 1) / cols, um = (c + 0.5) / cols;
        const v0 = r / rows, v1 = (r + 1) / rows, vm = (r + 0.5) / rows;
        const altStar = ((r + c) & 1) ? 1.0 : -1.0;
        const hash = hash1(r * 31.7 + c * 17.9);
        const backTint = ((r + c) & 1) ? 0.90 : 0.12;

        // 4 interlocking waterbomb triangular facets around star center
        vIdx = writeTri(this.paperBuf, vIdx, p00[0], p00[1], p00[2], u0, v0, p01[0], p01[1], p01[2], u1, v0, pc[0], pc[1], pc[2], um, vm, false, false, false, sharp, hash, backTint);
        vIdx = writeTri(this.paperBuf, vIdx, p01[0], p01[1], p01[2], u1, v0, p11[0], p11[1], p11[2], u1, v1, pc[0], pc[1], pc[2], um, vm, false, false, false, sharp, hash, backTint);
        vIdx = writeTri(this.paperBuf, vIdx, p11[0], p11[1], p11[2], u1, v1, p10[0], p10[1], p10[2], u0, v1, pc[0], pc[1], pc[2], um, vm, false, false, false, sharp, hash, backTint);
        vIdx = writeTri(this.paperBuf, vIdx, p10[0], p10[1], p10[2], u0, v1, p00[0], p00[1], p00[2], u0, v0, pc[0], pc[1], pc[2], um, vm, false, false, false, sharp, hash, backTint);

        // Crease blueprint lines: star diagonal rays + cell borders
        const rayType = altStar > 0 ? 1.0 : -1.0;
        const edgeType = altStar > 0 ? -1.0 : 1.0;
        cIdx = writeCrease(this.creaseBuf, cIdx, p00[0], p00[1], p00[2], pc[0], pc[1], pc[2], rayType, 0, 1);
        cIdx = writeCrease(this.creaseBuf, cIdx, p01[0], p01[1], p01[2], pc[0], pc[1], pc[2], rayType, 0, 1);
        cIdx = writeCrease(this.creaseBuf, cIdx, p11[0], p11[1], p11[2], pc[0], pc[1], pc[2], rayType, 0, 1);
        cIdx = writeCrease(this.creaseBuf, cIdx, p10[0], p10[1], p10[2], pc[0], pc[1], pc[2], rayType, 0, 1);
        cIdx = writeCrease(this.creaseBuf, cIdx, p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], r === 0 ? 0.0 : edgeType, 0, 1);
        cIdx = writeCrease(this.creaseBuf, cIdx, p00[0], p00[1], p00[2], p10[0], p10[1], p10[2], edgeType, 0, 1);
        if (r === rows - 1) {
          cIdx = writeCrease(this.creaseBuf, cIdx, p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], 0.0, 0, 1);
        }
      }
    }

    this.center[0] = 0;
    this.center[1] = baseY;
    this.center[2] = 0;
    return {
      paperBuf: this.paperBuf,
      paperVertCount: vIdx,
      creaseBuf: this.creaseBuf,
      creaseVertCount: cIdx,
      center: this.center,
      bounceRadius: 4.8,
      shadowExtent: 8.4,
    };
  }
}

// =========================================================================
// Architecture 4: Hyperbolic Pleated Saddle (Concentric-Square Hypar!)
// =========================================================================
export class HyperbolicSaddle {
  constructor() {
    this.rings = 14;
    this.segPerSide = 8; // 32 segments around each square ring
    this.perim = this.segPerSide * 4;
    // rings * perim quads = * 6 verts
    this.paperBuf = new Float32Array(this.rings * this.perim * 6 * PAPER_STRIDE);
    // radial corner/edge + concentric square creases
    this.creaseBuf = new Float32Array(((this.rings + 1) * this.perim + this.rings * this.perim) * 2 * CREASE_STRIDE);
    const nv = (this.rings + 1) * this.perim;
    this.gx = new Float32Array(nv);
    this.gy = new Float32Array(nv);
    this.gz = new Float32Array(nv);
    this.center = [0, 3.05, 0];
  }

  update(state) {
    const { rings, segPerSide, perim } = this;
    const f = clamp(state.foldPhase, 0.0, 1.0);
    const time = state.time;
    const wind = state.wind;
    const ptr = state.pointerWorld;
    const ptrActive = state.pointerStrength;
    const pulseActive = state.pulseStrength;
    const pulseR = state.pulseRadius;
    const pulseO = state.pulseOrigin;

    const psi = lerp(0.02, Math.PI * 0.44, f);
    const pleatAmp = Math.sin(psi) * 0.34;
    const saddleK = Math.sin(psi) * 2.15;
    // Auxetic in-plane contraction preserves near-isometric concentric ring spacing
    const shrink = 1.0 - 0.16 * Math.sin(psi) * Math.sin(psi);
    const rotY = time * 0.14 + Math.sin(time * 0.42) * 0.16 * wind;
    const rotX = 0.28 + Math.sin(time * 0.35) * 0.08 * wind;
    const cY = Math.cos(rotY), sY = Math.sin(rotY);
    const cX = Math.cos(rotX), sX = Math.sin(rotX);

    const maxHalf = 3.95 * shrink;

    for (let r = 0; r <= rings; r++) {
      // Exact concentric square half-size (inner starts small so center hole forms crisp jewel)
      const rn = (r + 0.65) / (rings + 0.65);
      const half = rn * maxHalf;
      const alt = (r & 1) ? 1.0 : -1.0;

      for (let s = 0; s < perim; s++) {
        const side = Math.floor(s / segPerSide);
        const frac = (s % segPerSide) / segPerSide;
        let u, v;
        if (side === 0) { u = -1 + 2 * frac; v = -1; }
        else if (side === 1) { u = 1; v = -1 + 2 * frac; }
        else if (side === 2) { u = 1 - 2 * frac; v = 1; }
        else { u = -1; v = 1 - 2 * frac; }

        const lx = u * half;
        const lz = v * half;
        const un = lx / 3.95;
        const vn = lz / 3.95;

        // Classic Demaine hyperbolic paraboloid saddle buckling + alternating accordion pleats
        const saddleY = saddleK * (un * un - vn * vn) * (1.0 + 0.08 * wind * Math.sin(time * 1.15));
        const breathe = 1.0 + 0.14 * wind * Math.sin(time * 1.65 - rn * 4.5);
        const pleatY = alt * pleatAmp * breathe * (0.45 + 0.55 * rn);

        // Rotate gently in 3D gallery space
        const rx1 = lx * cY + lz * sY;
        const rz1 = -lx * sY + lz * cY;
        const ly1 = saddleY + pleatY;
        const wy = ly1 * cX - rz1 * sX + 3.05;
        const wz = ly1 * sX + rz1 * cX;

        // Pointer localized pleat deepening + harmonic radial wave
        const dp = Math.hypot(rx1 - ptr[0], wz - ptr[2]);
        const ptrBump = Math.exp(-dp * dp * 0.18) * ptrActive;

        const dPulse = Math.hypot(rx1 - pulseO[0], wz - pulseO[2]);
        const wPulse = Math.exp(-Math.pow((dPulse - pulseR) / 1.15, 2.0)) * pulseActive;

        const id = r * perim + s;
        this.gx[id] = rx1;
        this.gy[id] = wy + ptrBump * (alt * 0.24 + 0.15) + wPulse * (alt * 0.28 + 0.26 * Math.sin((dPulse - pulseR) * 3.2));
        this.gz[id] = wz;
      }
    }

    let vIdx = 0;
    let cIdx = 0;
    const sharp = clamp(f * 1.15, 0.0, 1.0);

    for (let r = 0; r < rings; r++) {
      const alt = (r & 1) ? 1.0 : -1.0;
      const hash = hash1(r * 29.1 + 3.7);
      const backTint = (r & 1) ? 0.90 : 0.10;
      for (let s = 0; s < perim; s++) {
        const sNext = (s + 1) % perim;
        const i00 = r * perim + s;
        const i10 = (r + 1) * perim + s;
        const i11 = (r + 1) * perim + sNext;
        const i01 = r * perim + sNext;

        const u0 = s / perim, u1 = (s + 1) / perim;
        const v0 = r / rings, v1 = (r + 1) / rings;

        vIdx = writeQuad(
          this.paperBuf, vIdx,
          this.gx[i00], this.gy[i00], this.gz[i00], u0, v0,
          this.gx[i10], this.gy[i10], this.gz[i10], u0, v1,
          this.gx[i11], this.gy[i11], this.gz[i11], u1, v1,
          this.gx[i01], this.gy[i01], this.gz[i01], u1, v0,
          sharp, hash, backTint
        );

        // Iconic concentric square mountain/valley rings!
        const ringType = (r === 0) ? 0.0 : (alt > 0 ? -1.0 : 1.0);
        cIdx = writeCrease(
          this.creaseBuf, cIdx,
          this.gx[i00], this.gy[i00], this.gz[i00],
          this.gx[i01], this.gy[i01], this.gz[i01],
          ringType, s * 0.6, (s + 1) * 0.6
        );
        if (r === rings - 1) {
          cIdx = writeCrease(
            this.creaseBuf, cIdx,
            this.gx[i10], this.gy[i10], this.gz[i10],
            this.gx[i11], this.gy[i11], this.gz[i11],
            0.0, s * 0.6, (s + 1) * 0.6
          );
        }
        // Highlight the 4 crisp corner diagonal creases!
        if (s % segPerSide === 0) {
          cIdx = writeCrease(
            this.creaseBuf, cIdx,
            this.gx[i00], this.gy[i00], this.gz[i00],
            this.gx[i10], this.gy[i10], this.gz[i10],
            alt > 0 ? 1.0 : -1.0, r * 0.6, (r + 1) * 0.6
          );
        }
      }
    }

    return {
      paperBuf: this.paperBuf,
      paperVertCount: vIdx,
      creaseBuf: this.creaseBuf,
      creaseVertCount: cIdx,
      center: this.center,
      bounceRadius: 5.2,
      shadowExtent: 8.8,
    };
  }
}
