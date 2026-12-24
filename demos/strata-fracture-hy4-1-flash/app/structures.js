// Procedural canyon terrain, river mesh, and three monumental engineered structures.
import {
  clamp, lerp, fbm2, noise2, terrainHeight, riverCenter, riverHalfWidth, WATER_Y,
  m4segment, m4box, m4identity
} from './math.js';
import { Physics, KIND } from './physics.js';

export const PALETTE = {
  steel:      [0.44, 0.48, 0.52],
  steelDark:  [0.26, 0.29, 0.33],
  terracotta: [0.74, 0.36, 0.24],
  concrete:   [0.68, 0.66, 0.61],
  asphalt:    [0.18, 0.20, 0.22],
  cable:      [0.28, 0.31, 0.35],
  travertine: [0.87, 0.79, 0.65],
  glass:      [0.14, 0.30, 0.36],
  bronze:     [0.58, 0.40, 0.19],
  tieback:    [0.62, 0.55, 0.42]
};

export function buildTerrain() {
  const nx = 224, nz = 224;
  const xMin = -165, xMax = 165, zMin = -185, zMax = 185;
  const verts = new Float32Array((nx + 1) * (nz + 1) * 8);
  let o = 0;
  for (let j = 0; j <= nz; j++) {
    const z = lerp(zMin, zMax, j / nz);
    for (let i = 0; i <= nx; i++) {
      const x = lerp(xMin, xMax, i / nx);
      const y = terrainHeight(x, z);
      const e = 0.65;
      const dx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
      const dz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
      let nxv = -dx, nyv = 1, nzv = -dz;
      const l = Math.hypot(nxv, nyv, nzv) || 1;
      nxv /= l; nyv /= l; nzv /= l;
      const strata = fbm2(x * 0.055 + 3.1, z * 0.055 - 8.2, 3);
      verts[o++] = x; verts[o++] = y; verts[o++] = z;
      verts[o++] = nxv; verts[o++] = nyv; verts[o++] = nzv;
      verts[o++] = strata; verts[o++] = clamp(1 - nyv, 0, 1);
    }
  }
  const idx = new Uint32Array(nx * nz * 6);
  let k = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return { vertices: verts, indices: idx };
}

export function buildWater() {
  const nz = 190, nu = 22;
  const zMin = -185, zMax = 185;
  const verts = new Float32Array((nz + 1) * (nu + 1) * 8);
  let o = 0;
  for (let j = 0; j <= nz; j++) {
    const z = lerp(zMin, zMax, j / nz);
    const mc = riverCenter(z), rw = riverHalfWidth(z);
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      verts[o++] = mc + u * rw; verts[o++] = WATER_Y; verts[o++] = z;
      verts[o++] = 0; verts[o++] = 1; verts[o++] = 0;
      verts[o++] = u; verts[o++] = z;
    }
  }
  const idx = new Uint32Array(nz * nu * 6);
  let k = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return { vertices: verts, indices: idx };
}

// ---------------------------------------------------------------------------
// 1. CANYON SUSPENSION BRIDGE
// ---------------------------------------------------------------------------
function buildBridge(phys) {
  const N = 24, SEG = 88 / N;
  const DECK_Y = 24.2, BOT_Y = 20.6, HW = 4.4;
  const stations = [];
  const cableIdx = [[], []];
  const cableY = x => {
    const px = 29.333;
    const ax = Math.abs(x);
    if (ax >= px) return lerp(64.0, 29.0, clamp((ax - px) / (44 - px), 0, 1));
    return 30.6 + (64.0 - 30.6) * Math.pow(x / px, 2);
  };

  for (let j = 0; j <= N; j++) {
    const x = -44 + j * SEG;
    const pinned = (j === 0 || j === N);
    const opts = pinned ? { pinned: true, radius: 0.5 } : { radius: 0.35 };
    const tl = phys.addNode(x, DECK_Y, -HW, 1.4, opts);
    const tr = phys.addNode(x, DECK_Y,  HW, 1.4, opts);
    const bl = phys.addNode(x, BOT_Y,  -HW, 1.0, opts);
    const br = phys.addNode(x, BOT_Y,   HW, 1.0, opts);
    const mid = phys.addNode(x, DECK_Y + 0.06, 0, 1.1, opts);
    stations.push({ x, tl, tr, bl, br, mid });
  }
  phys.deckLine = stations.map(s => s.mid);
  phys.deckSupport = new Array(N).fill(true);

  const steelBeam = (a, b, o = {}) => phys.addBeam(a, b, {
    kind: KIND.STEEL, strength: 950, comp: 5.5e-6, radius: 0.16,
    color: PALETTE.steel, shape: 'box', ...o
  });

  for (let j = 0; j < N; j++) {
    const A = stations[j], B = stations[j + 1];
    // Top & bottom chords
    steelBeam(A.tl, B.tl, { strength: 1150, rx: 0.26, rz: 0.28, color: PALETTE.steelDark });
    steelBeam(A.tr, B.tr, { strength: 1150, rx: 0.26, rz: 0.28, color: PALETTE.steelDark });
    steelBeam(A.bl, B.bl, { strength: 1250, rx: 0.24, rz: 0.26 });
    steelBeam(A.br, B.br, { strength: 1250, rx: 0.24, rz: 0.26 });
    // Vertical truss posts
    steelBeam(A.tl, A.bl, { strength: 900, rx: 0.18, rz: 0.18 });
    steelBeam(A.tr, A.br, { strength: 900, rx: 0.18, rz: 0.18 });
    // Cross & diagonal truss web
    steelBeam(A.bl, B.bl, { strength: 750, rx: 0.14, rz: 0.14 });
    steelBeam(A.br, B.br, { strength: 750, rx: 0.14, rz: 0.14 });
    steelBeam(A.bl, A.br, { strength: 780, rx: 0.16, rz: 0.16 });
    steelBeam(A.tl, A.mid, { strength: 800, rx: 0.14, rz: 0.14 });
    steelBeam(A.tr, A.mid, { strength: 800, rx: 0.14, rz: 0.14 });
    const spine = steelBeam(A.mid, B.mid, { strength: 900, rx: 0.16, rz: 0.16 });
    if (!phys.meta) phys.meta = {};
    if (!phys.meta.deckSpine) phys.meta.deckSpine = [];
    phys.meta.deckSpine[j] = spine;
    steelBeam(A.tl, B.bl, { strength: 640, rx: 0.11, rz: 0.11, color: PALETTE.steelDark });
    steelBeam(A.tr, B.br, { strength: 640, rx: 0.11, rz: 0.11, color: PALETTE.steelDark });
    steelBeam(A.bl, B.tl, { strength: 640, rx: 0.11, rz: 0.11, color: PALETTE.steelDark });
    steelBeam(A.br, B.tr, { strength: 640, rx: 0.11, rz: 0.11, color: PALETTE.steelDark });
    steelBeam(A.bl, B.br, { strength: 520, rx: 0.09, rz: 0.09, color: PALETTE.steelDark });
    steelBeam(A.br, B.bl, { strength: 520, rx: 0.09, rz: 0.09, color: PALETTE.steelDark });
    if (j % 2 === 0) steelBeam(A.tl, A.tr, { strength: 600, rx: 0.12, rz: 0.12 });
    phys.deckSupport[j] = true;
  }
  for (const key of ['tl', 'tr', 'bl', 'br', 'mid']) {
    for (let j = 1; j < N; j++) phys.addBend(stations[j - 1][key], stations[j][key], stations[j + 1][key], 2.0e-4);
  }

  // Terracotta-and-steel twin H-pylons
  const pylonStations = [4, 20];
  for (const ps of pylonStations) {
    const x = stations[ps].x;
    const levels = [];
    const baseY = terrainHeight(x, -5.0) + 0.6;
    for (let k = 0; k <= 5; k++) {
      const y = k === 0 ? baseY : lerp(DECK_Y + 2, 64.0, (k - 1) / 4);
      const fix = k <= 1;
      const l = phys.addNode(x, y, -5.0, 3.2, fix ? { pinned: true, radius: 0.7 } : { radius: 0.55 });
      const r = phys.addNode(x, y,  5.0, 3.2, fix ? { pinned: true, radius: 0.7 } : { radius: 0.55 });
      levels.push({ l, r, y });
    }
    for (let k = 0; k < 5; k++) {
      steelBeam(levels[k].l, levels[k + 1].l, { strength: 3200, comp: 3.2e-6, rx: 0.75, rz: 0.75, color: PALETTE.terracotta });
      steelBeam(levels[k].r, levels[k + 1].r, { strength: 3200, comp: 3.2e-6, rx: 0.75, rz: 0.75, color: PALETTE.terracotta });
      steelBeam(levels[k + 1].l, levels[k + 1].r, { strength: 2400, comp: 4.5e-6, rx: 0.42, rz: 0.42, color: PALETTE.terracotta });
      steelBeam(levels[k].l, levels[k + 1].r, { strength: 1200, rx: 0.16, rz: 0.16 });
      steelBeam(levels[k].r, levels[k + 1].l, { strength: 1200, rx: 0.16, rz: 0.16 });
    }
    // Fixed foundation buttresses + cliff backstay cables triangulate the pylon longitudinally
    const outward = ps === 4 ? -1 : 1;
    for (const side of ['l', 'r']) {
      const z = side === 'l' ? -5.0 : 5.0;
      const ax = x + outward * 15.0;
      const ay = terrainHeight(ax, z) + 0.6;
      const anchor = phys.addNode(ax, ay, z, 4.0, { pinned: true, radius: 0.7 });
      for (const k of [3, 4, 5]) {
        phys.addBeam(anchor, levels[k][side], {
          kind: KIND.TIEBACK, strength: 4200, comp: 6e-6, damp: 2.8,
          radius: 0.19, color: PALETTE.cable, shape: 'cyl', tag: 'backstay'
        });
      }
      for (const sx of [-6.5, 6.5]) {
        const fx = x + sx;
        const fy = terrainHeight(fx, z) + 0.4;
        const foot = phys.addNode(fx, fy, z, 4.0, { pinned: true, radius: 0.7 });
        steelBeam(foot, levels[1][side], { strength: 3800, comp: 2.5e-6, render: false });
        steelBeam(foot, levels[2][side], { strength: 3200, comp: 2.8e-6, render: false });
      }
    }
    // Fan stay cables tie upper pylon levels into the anchored deck truss (longitudinal triangulation)
    for (const [lev, span] of [[3, 3], [4, 4], [5, 5]]) {
      for (const d of [-span, span]) {
        if (ps + d < 0 || ps + d > N) continue;
        const st = stations[ps + d];
        for (const side of ['l', 'r']) {
          const deckNode = st[side === 'l' ? 'tl' : 'tr'];
          phys.addBeam(levels[lev][side], deckNode, {
            kind: KIND.CABLE, strength: 2800, comp: 6e-6, damp: 2.6,
            radius: 0.11, color: PALETTE.cable, shape: 'cyl', tag: 'stay'
          });
        }
      }
    }
    // Tie pylon legs into deck truss
    steelBeam(levels[0].l, stations[ps].tl, { strength: 1400, rx: 0.3, rz: 0.3, color: PALETTE.concrete });
    steelBeam(levels[0].r, stations[ps].tr, { strength: 1400, rx: 0.3, rz: 0.3, color: PALETTE.concrete });
    steelBeam(levels[0].l, levels[0].r, { strength: 1800, rx: 0.4, rz: 0.4, color: PALETTE.concrete });
    // Record saddle nodes for main cable
    phys.pylonTop = phys.pylonTop || {};
    phys.pylonTop[ps === 4 ? 'L' : 'R'] = levels[5];
  }

  // Sweeping parabolic main cables (49 nodes per side, aligning every 2nd with deck stations)
  const M = 48;
  for (let side = 0; side < 2; side++) {
    const z = side === 0 ? -5.0 : 5.0;
    for (let i = 0; i <= M; i++) {
      const x = -44 + i * (88 / M);
      const isPylon = (i === 8 || i === 40);
      const isAnch = (i === 0 || i === M);
      let idx;
      if (isPylon) {
        idx = (i === 8 ? phys.pylonTop.L : phys.pylonTop.R)[side === 0 ? 'l' : 'r'];
      } else {
        idx = phys.addNode(x, cableY(x), z, 0.85,
          isAnch ? { pinned: true, radius: 0.5 } : { radius: 0.3 });
      }
      cableIdx[side].push(idx);
    }
    for (let i = 0; i < M; i++) {
      phys.addBeam(cableIdx[side][i], cableIdx[side][i + 1], {
        kind: KIND.CABLE, strength: 2900, comp: 8e-6, damp: 3.2,
        radius: 0.32, color: PALETTE.cable, shape: 'cyl', tag: 'main-cable'
      });
    }
    // Vertical suspenders
    for (let j = 1; j < N; j++) {
      const ci = j * 2;
      const top = cableIdx[side][ci];
      const deck = stations[j][side === 0 ? 'tl' : 'tr'];
      phys.addBeam(top, deck, {
        kind: KIND.CABLE, strength: 620, comp: 1.2e-5, damp: 2.4,
        radius: 0.105, color: PALETTE.steelDark, shape: 'cyl', tag: 'suspender'
      });
    }
  }

  // Vehicles
  const carCols = [
    [0.95, 0.72, 0.42], [0.85, 0.36, 0.27], [0.36, 0.68, 0.70],
    [0.92, 0.90, 0.82], [0.50, 0.55, 0.62], [0.88, 0.56, 0.25]
  ];
  for (let i = 0; i < 10; i++) {
    phys.vehicles.push({
      active: true, state: 'drive', s: 1.5 + i * 2.2, dir: i % 2 === 0 ? 1 : -1,
      speed: 3.6 + (i % 4) * 0.75, x: 0, y: DECK_Y, z: i % 2 === 0 ? -1.7 : 1.7,
      px: 0, py: DECK_Y, pz: 0, vx: 0, vy: 0, vz: 0,
      yaw: 0, pitch: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0,
      color: carCols[i % carCols.length], lane: i % 2 === 0 ? -1.7 : 1.7
    });
  }
  phys.meta = {
    type: 'bridge',
    deckY: DECK_Y,
    deckSpine: phys.meta.deckSpine,
    stations,
    decorative: [
      // Massive concrete abutments embedded into canyon walls
      { x: -45.5, y: 14.5, z: 0, sx: 5.0, sy: 9.0, sz: 9.5, color: [0.50, 0.44, 0.37], kind: 0 },
      { x:  45.5, y: 14.5, z: 0, sx: 5.0, sy: 9.0, sz: 9.5, color: [0.50, 0.44, 0.37], kind: 0 }
    ],
    camTarget: [0, 28, 0], camDist: 150, camYaw: 0.48, camPitch: 0.30
  };
}

// ---------------------------------------------------------------------------
// 2. ROMAN STONE AQUEDUCT
// ---------------------------------------------------------------------------
function buildAqueduct(phys) {
  const bays = 8, bayW = 11;
  const piers = [];
  const LOWER_IMPOST = 19.5, UPPER_BASE = 26.5, TROUGH_Y = 32.0;

  for (let p = 0; p <= bays; p++) {
    const x = -44 + p * bayW;
    const ground = Math.max(terrainHeight(x, -2.4), terrainHeight(x, 2.4));
    const baseY = Math.max(-17.0, ground + 0.2);
    const cols = [];
    const levels = Math.max(3, Math.round((UPPER_BASE + 1.5 - baseY) / 4.0));
    for (let k = 0; k <= levels; k++) {
      const y = lerp(baseY, UPPER_BASE + 1.5, k / levels);
      const pinned = (k <= 1);
      const nopt = pinned ? { pinned: true, radius: 0.7, noWater: true } : { radius: 0.45, noWater: true };
      const a = phys.addNode(x - 1.0, y, -2.3, 2.4, nopt);
      const b = phys.addNode(x + 1.0, y, -2.3, 2.4, nopt);
      const c = phys.addNode(x - 1.0, y,  2.3, 2.4, nopt);
      const d = phys.addNode(x + 1.0, y,  2.3, 2.4, nopt);
      cols.push({ a, b, c, d, y });
    }
    const pier = { x, cols, baseY, vertBeams: [] };
    piers.push(pier);
    for (let k = 0; k < levels; k++) {
      const A = cols[k], B = cols[k + 1];
      for (const key of ['a', 'b', 'c', 'd']) {
        const bi = phys.addBeam(A[key], B[key], {
          kind: KIND.STONE, strength: 2400, compressStrength: 4800, comp: 3.5e-6,
          color: PALETTE.travertine, render: false, tag: 'pier'
        });
        if (key === 'a') pier.vertBeams[k] = bi;
      }
      for (const [u, v] of [['a','b'],['c','d'],['a','c'],['b','d'],['a','d'],['b','c']]) {
        phys.addBeam(B[u], B[v], {
          kind: KIND.STONE, strength: 900, compressStrength: 2200, comp: 7.5e-6,
          color: PALETTE.travertine, render: false
        });
      }
      // Internal mortar shear bracing on the vertical pier faces
      for (const [u, v] of [['a','b'],['b','a'],['a','c'],['c','a']]) {
        phys.addBeam(A[u], B[v], {
          kind: KIND.STONE, strength: 2200, compressStrength: 4400, comp: 4.0e-6, render: false
        });
      }
    }
  }

  // Voussoir arches (lower grand tier + upper slender colonnade tier)
  const archList = [];
  const makeArch = (x0, x1, baseY, rise, zHalf, voussoirs, tier) => {
    const cx = (x0 + x1) * 0.5, rx = (x1 - x0) * 0.5;
    const joints = [];
    for (let side = 0; side < 2; side++) {
      const z = side === 0 ? -zHalf : zHalf;
      const row = [];
      for (let s = 0; s <= voussoirs; s++) {
        const a = Math.PI * (1 - s / voussoirs);
        const px = cx + Math.cos(a) * rx;
        const py = baseY + Math.sin(a) * rise;
        row.push(phys.addNode(px, py, z, 1.5, { radius: 0.35 }));
      }
      joints.push(row);
      for (let s = 0; s < voussoirs; s++) {
        const shade = 0.92 + 0.14 * noise2(s * 3.1 + x0, tier * 7.7);
        const col = PALETTE.travertine.map(v => v * shade);
        phys.addBeam(row[s], row[s + 1], {
          kind: KIND.STONE, strength: 340, compressStrength: 2600, comp: 1.1e-5,
          rx: side === 0 ? zHalf * 2.05 : 0.9, rz: 0.92, color: col,
          shape: 'box', tag: 'voussoir', render: side === 0, stressScale: 1.3
        });
      }
    }
    // Hidden spandrel masonry fill triangulates each arch ring against its springings
    for (let side = 0; side < 2; side++) {
      const row = joints[side];
      phys.addBeam(row[0], row[voussoirs], {
        kind: KIND.STONE, strength: 2200, compressStrength: 4600, comp: 3.5e-6, render: false
      });
      for (let s = 1; s < voussoirs; s++) {
        phys.addBeam(row[s], row[0], {
          kind: KIND.STONE, strength: 1600, compressStrength: 3400, comp: 4.5e-6, render: false
        });
        phys.addBeam(row[s], row[voussoirs], {
          kind: KIND.STONE, strength: 1600, compressStrength: 3400, comp: 4.5e-6, render: false
        });
      }
    }
    // Transverse ties between front & back arch rings
    for (let s = 0; s <= voussoirs; s++) {
      phys.addBeam(joints[0][s], joints[1][s], {
        kind: KIND.STONE, strength: 700, compressStrength: 2000, comp: 1.0e-5,
        color: PALETTE.travertine, render: false
      });
    }
    archList.push({ x0, x1, baseY, rise, zHalf, tier, joints });
  };

  const nearestCol = (pier, y) => pier.cols.reduce((best, c) => Math.abs(c.y - y) < Math.abs(best.y - y) ? c : best, pier.cols[0]);
  const attachArch = (arch, leftPier, rightPier) => {
    const lc = nearestCol(leftPier, arch.baseY), rc = nearestCol(rightPier, arch.baseY);
    for (let side = 0; side < 2; side++) {
      const row = arch.joints[side];
      const keys = side === 0 ? ['a', 'b'] : ['c', 'd'];
      for (let k = 0; k < 2; k++) {
        phys.addBeam(row[0], lc[keys[k]], {
          kind: KIND.STONE, strength: 2400, compressStrength: 5200, comp: 3.5e-6,
          rx: 0.8, rz: 0.8, color: PALETTE.travertine, shape: 'box'
        });
        phys.addBeam(row[row.length - 1], rc[keys[k]], {
          kind: KIND.STONE, strength: 2400, compressStrength: 5200, comp: 3.5e-6,
          rx: 0.8, rz: 0.8, color: PALETTE.travertine, shape: 'box'
        });
      }
    }
  };

  for (let p = 0; p < bays; p++) {
    makeArch(piers[p].x + 1.0, piers[p + 1].x - 1.0, LOWER_IMPOST, 5.6, 2.3, 11, 0);
    makeArch(piers[p].x + 0.8, piers[p + 1].x - 0.8, UPPER_BASE, 3.4, 1.8, 9, 1);
    attachArch(archList[p * 2], piers[p], piers[p + 1]);
    attachArch(archList[p * 2 + 1], piers[p], piers[p + 1]);
  }

  // Spandrel walls & top water trough
  const troughNodes = [];
  for (let p = 0; p <= bays; p++) {
    const x = piers[p].x;
    const l = phys.addNode(x, TROUGH_Y, -2.7, 1.5, p === 0 || p === bays ? { pinned: true } : {});
    const r = phys.addNode(x, TROUGH_Y,  2.7, 1.5, p === 0 || p === bays ? { pinned: true } : {});
    const c = phys.addNode(x, TROUGH_Y - 0.5, 0, 1.5, p === 0 || p === bays ? { pinned: true } : {});
    troughNodes.push({ x, l, r, c });
    const upper = piers[p].cols[piers[p].cols.length - 1];
    for (const [a, b] of [[upper.a, l], [upper.d, r], [upper.a, c], [upper.d, c]]) {
      phys.addBeam(a, b, {
        kind: KIND.STONE, strength: 800, compressStrength: 2200, comp: 8e-6,
        rx: 0.45, rz: 0.45, color: PALETTE.travertine, shape: 'box'
      });
    }
  }
  for (let p = 0; p < bays; p++) {
    const A = troughNodes[p], B = troughNodes[p + 1];
    // Hidden spandrel fill ties upper arch ring into the horizontal trough beam
    const upperArch = archList[p * 2 + 1];
    for (let side = 0; side < 2; side++) {
      const row = upperArch.joints[side];
      for (let s = 1; s < row.length - 1; s++) {
        const end = s < row.length * 0.5 ? A : B;
        phys.addBeam(row[s], side === 0 ? end.l : end.r, {
          kind: KIND.STONE, strength: 1800, compressStrength: 3800, comp: 4.0e-6, render: false
        });
      }
    }
    for (const key of ['l', 'r', 'c']) {
      phys.addBeam(A[key], B[key], {
        kind: KIND.STONE, strength: 780, compressStrength: 2400, comp: 7e-6,
        rx: key === 'c' ? 4.4 : 0.55, rz: key === 'c' ? 0.45 : 0.55,
        color: PALETTE.travertine, shape: 'box', tag: 'trough'
      });
    }
    phys.addBeam(A.l, A.r, { kind: KIND.STONE, strength: 620, compressStrength: 1800,
      rx: 0.3, rz: 0.3, color: PALETTE.travertine, shape: 'box' });
    // Spandrel ties from lower arch crown to upper pier line
    phys.addBeam(archList[p * 2].joints[0][5], A.l, {
      kind: KIND.STONE, strength: 520, compressStrength: 1400, comp: 1.0e-5,
      rx: 0.3, rz: 0.3, color: PALETTE.travertine, shape: 'box'
    });
    phys.addBeam(archList[p * 2].joints[1][5], A.r, {
      kind: KIND.STONE, strength: 520, compressStrength: 1400, comp: 1.0e-5,
      rx: 0.3, rz: 0.3, color: PALETTE.travertine, shape: 'box'
    });
  }

  phys.meta = {
    type: 'aqueduct',
    troughNodes, archList, troughY: TROUGH_Y,
    piers,
    camTarget: [0, 18, 0], camDist: 156, camYaw: 0.36, camPitch: 0.27
  };
}

// ---------------------------------------------------------------------------
// 3. CANTILEVER CLIFF TOWER
// ---------------------------------------------------------------------------
function buildTower(phys) {
  const F = 12, DY = 6.1, BASE_Y = 18.0;
  const frontX = f => 40.0 - f * 2.65;
  const midX = f => (frontX(f) + 54.0) * 0.5;
  const ZS = [-5.4, 0, 5.4];
  const grid = [];

  for (let f = 0; f <= F; f++) {
    const y = BASE_Y + f * DY;
    const row = [];
    const xs = [frontX(f), midX(f), 54.0];
    for (let xi = 0; xi < 3; xi++) {
      const col = [];
      for (let zi = 0; zi < 3; zi++) {
        const x = xs[xi], z = ZS[zi];
        const pinned = (xi === 2) || (f === 0);
        col.push(phys.addNode(x, y, z, xi === 0 ? 1.9 : 2.5,
          pinned ? { pinned: true, radius: 0.6 } : { radius: 0.45 }));
      }
      row.push(col);
    }
    grid.push(row);
  }

  const colBeam = (a, b, o = {}) => phys.addBeam(a, b, {
    kind: KIND.STEEL, strength: 2600, compressStrength: 2800, comp: 3.8e-6,
    rx: 0.32, rz: 0.32, color: PALETTE.steel, shape: 'box', ...o
  });

  for (let f = 0; f <= F; f++) {
    const row = grid[f];
    // Floor diaphragm grid
    for (let xi = 0; xi < 3; xi++) for (let zi = 0; zi < 3; zi++) {
      if (xi < 2) colBeam(row[xi][zi], row[xi + 1][zi], { strength: 1500, rx: 0.28, rz: 0.4 });
      if (zi < 2) colBeam(row[xi][zi], row[xi][zi + 1], { strength: 1500, rx: 0.28, rz: 0.4 });
    }
    colBeam(row[0][0], row[1][1], { strength: 1000, rx: 0.14, rz: 0.14, color: PALETTE.steelDark });
    colBeam(row[0][2], row[1][1], { strength: 1000, rx: 0.14, rz: 0.14, color: PALETTE.steelDark });
    if (f === F) phys.addBend(row[1][0], row[0][0], row[0][1], 1.5e-4);
  }

  for (let f = 0; f < F; f++) {
    const A = grid[f], B = grid[f + 1];
    for (let xi = 0; xi < 3; xi++) for (let zi = 0; zi < 3; zi++) {
      colBeam(A[xi][zi], B[xi][zi], {
        strength: 2900, compressStrength: 3200, comp: 3.0e-6,
        rx: xi === 0 ? 0.46 : 0.38, rz: xi === 0 ? 0.46 : 0.38,
        color: xi === 0 ? PALETTE.steelDark : PALETTE.steel
      });
    }
    // Diagonal mega-braces across cantilever bays
    for (const zi of [0, 2]) {
      colBeam(A[0][zi], B[1][zi], { strength: 1700, rx: 0.2, rz: 0.2, color: PALETTE.steelDark });
      colBeam(A[1][zi], B[0][zi], { strength: 1700, rx: 0.2, rz: 0.2, color: PALETTE.steelDark });
      colBeam(A[1][zi], B[2][zi], { strength: 1500, rx: 0.16, rz: 0.16 });
    }
    colBeam(A[0][0], B[0][2], { strength: 1300, rx: 0.15, rz: 0.15 });
    colBeam(A[0][2], B[0][0], { strength: 1300, rx: 0.15, rz: 0.15 });
  }

  // Tension tie-back anchors embedded into the right cliff face
  const tieAnchors = [];
  for (let k = 0; k < 6; k++) {
    const ay = 24 + k * 10.5;
    tieAnchors.push(phys.addNode(62.0, ay, (k % 2 === 0 ? -4.5 : 4.5), 4.0, { pinned: true, radius: 0.8 }));
  }
  for (let f = 3; f <= F; f += 2) {
    const front = grid[f][0][f % 2 === 0 ? 0 : 2];
    const anchor = tieAnchors[Math.min(tieAnchors.length - 1, Math.floor((f - 3) / 2))];
    phys.addBeam(anchor, front, {
      kind: KIND.TIEBACK, strength: 3600, comp: 6e-6, damp: 3.0,
      radius: 0.19, color: PALETTE.tieback, shape: 'cyl', tag: 'tieback'
    });
    phys.addBeam(anchor, grid[f][1][0], {
      kind: KIND.TIEBACK, strength: 2600, comp: 7e-6, damp: 2.6,
      radius: 0.13, color: PALETTE.tieback, shape: 'cyl', tag: 'tieback'
    });
  }

  phys.meta = {
    type: 'tower', grid, F, DY, ZS,
    camTarget: [28, 46, 0], camDist: 145, camYaw: -0.50, camPitch: 0.16
  };
}

export function createStructure(type, seed = 1337) {
  const phys = new Physics(seed);
  if (type === 'aqueduct') buildAqueduct(phys);
  else if (type === 'tower') buildTower(phys);
  else buildBridge(phys);
  phys.calibration = type === 'bridge' ? 0.055 : (type === 'aqueduct' ? 0.165 : 0.95);
  return phys;
}
