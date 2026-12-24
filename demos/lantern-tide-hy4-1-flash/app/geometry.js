// Procedural geometry for The Lantern Tide: whale, fins, canal, skiff, lanterns.
'use strict';

const WHALE_LENGTH = 13.6;
const REGION = { BODY: 0, FIN_NEAR: 1, FIN_FAR: 2, FLUKE: 3, EYE: 4 };

function spline(knots, x) {
  if (x <= knots[0][0]) return knots[0][1];
  const last = knots.length - 1;
  if (x >= knots[last][0]) return knots[last][1];
  let i = 0;
  while (i < last - 1 && knots[i + 1][0] < x) i++;
  const p0 = knots[Math.max(0, i - 1)][1];
  const p1 = knots[i][1];
  const p2 = knots[i + 1][1];
  const p3 = knots[Math.min(last, i + 2)][1];
  const t = (x - knots[i][0]) / (knots[i + 1][0] - knots[i][0]);
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    2 * p1 + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

const RY_KNOTS = [
  [0.00, 0.09], [0.04, 0.28], [0.10, 0.50], [0.17, 0.72], [0.25, 1.06],
  [0.33, 1.42], [0.40, 1.56], [0.49, 1.42], [0.59, 1.12], [0.71, 0.78],
  [0.82, 0.48], [0.90, 0.34], [0.96, 0.22], [1.00, 0.11],
];
const RZ_KNOTS = [
  [0.00, 0.12], [0.04, 0.40], [0.10, 0.68], [0.17, 0.94], [0.25, 1.20],
  [0.33, 1.48], [0.40, 1.56], [0.49, 1.40], [0.59, 1.08], [0.71, 0.72],
  [0.82, 0.44], [0.90, 0.34], [0.96, 0.25], [1.00, 0.12],
];

function pleatWeight(s, theta) {
  const ds = smoothstep(0.02, 0.09, s) * (1 - smoothstep(0.36, 0.48, s));
  const dt = 1 - smoothstep(0.52, 0.95, Math.abs(theta - Math.PI));
  return ds * dt;
}

// Canonical point on the humpback body, before animation deformation.
function bodyPoint(s, theta) {
  let ry = spline(RY_KNOTS, s);
  let rz = spline(RZ_KNOTS, s);
  const pleat = pleatWeight(s, theta);
  const ridges = Math.cos(14 * (theta - Math.PI));
  const pleatScale = 1 + 0.062 * ridges * pleat;
  ry *= pleatScale;
  rz *= pleatScale;

  // Rostrum tubercles along the top of the snout.
  const rostrum = (1 - smoothstep(0.08, 0.23, s)) * Math.exp(-Math.pow(theta / 0.72, 2));
  const tubercle = 0.045 * rostrum * (0.5 + 0.5 * Math.cos(s * 78));
  ry += tubercle;

  // Small swept-back dorsal hump.
  const dorsalCenter = 0.685 + 0.022 * Math.sin(theta);
  const dorsal = 0.30 * Math.exp(-Math.pow((s - dorsalCenter) / 0.028, 2))
    * Math.exp(-Math.pow(theta / 0.24, 2));
  ry += dorsal;

  // Lower jaw fullness and throat bulge.
  const jaw = 0.16 * Math.exp(-Math.pow((s - 0.19) / 0.11, 2))
    * Math.exp(-Math.pow((theta - 2.35) / 0.5, 2));
  ry += jaw;
  rz += jaw * 0.45;

  const cy = 0.11 * Math.sin(Math.PI * s * 1.05)
    - 0.13 * Math.exp(-Math.pow((s - 0.25) / 0.13, 2));
  const rx = WHALE_LENGTH * (0.5 - s);
  return [
    rx,
    cy + ry * Math.cos(theta),
    rz * Math.sin(theta),
  ];
}

// Canonical point on a pectoral fin (side = +1 near / -1 far).
function pectoralPoint(side, f, c) {
  const span = side > 0 ? 5.70 : 5.10;
  const z = side * (1.15 + span * f);
  const xLine = 2.95 - 2.15 * Math.pow(f, 1.15) - 0.20 * Math.sin(Math.PI * f);
  const scallop = 0.11 * Math.sin(Math.PI * f * 6.0) * (1 - f);
  const chord = 1.72 * Math.pow(1 - f, 0.72) + scallop + 0.07;
  const x = xLine + (0.5 - c) * chord;
  const y = -0.82 - 0.92 * Math.sin(f * 1.42) + 0.34 * Math.pow(f, 2.1)
    + 0.13 * (0.5 - c) * (1 - f);
  return [x, y, z];
}

// Canonical point on the horizontal tail flukes (side = +1 / -1).
function flukePoint(side, f, c) {
  const xRoot = WHALE_LENGTH * (0.5 - 0.90);
  const z = side * (0.18 + 4.20 * f);
  const xCenter = xRoot - 0.68 - 1.05 * Math.pow(f, 1.25);
  const chord = 2.05 * Math.pow(1 - f, 0.58) + 0.22 * Math.sin(Math.PI * f);
  let x = xCenter + (0.5 - c) * chord;
  // Central V notch in the trailing edge.
  if (f < 0.16 && c > 0.55) {
    x += 0.52 * (1 - f / 0.16) * ((c - 0.55) / 0.45);
  }
  const y = 0.02 + 0.09 * Math.sin(Math.PI * f) * (0.4 - c);
  return [x, y, z];
}

function eyeCenter(side) {
  // theta measured from +Y; eye sits just below the lateral midline.
  const theta = side > 0 ? 1.90 : (2 * Math.PI - 1.90);
  return { s: 0.18, theta, point: bodyPoint(0.18, theta) };
}

// Lantern instance layout: base(vec4: x,y,z,s), meta(vec4: size,tone,phase,region),
// extra(vec4: nx,ny,nz,seed). Ordered by Halton so any prefix stays well distributed.
function buildLanterns() {
  const rng = makeRng(20261224);
  const items = [];
  const eyes = [eyeCenter(1), eyeCenter(-1)];

  function add(p, s, region, size, tone, nrm, seed) {
    items.push({
      base: [p[0], p[1], p[2], s],
      meta: [size, tone, rng() * Math.PI * 2, region],
      extra: [nrm ? nrm[0] : 0, nrm ? nrm[1] : 1, nrm ? nrm[2] : 0, seed === undefined ? rng() : seed],
    });
  }

  // 1) Body lanterns: stratified over the whole silhouette with density shaping.
  const bodyTarget = 4800;
  let attempt = 0;
  let placed = 0;
  while (placed < bodyTarget && attempt < bodyTarget * 4) {
    attempt++;
    const s = 0.012 + halton(attempt, 2) * 0.968;
    const theta = halton(attempt, 3) * Math.PI * 2;
    const pleat = pleatWeight(s, theta);
    const ridgeGlow = Math.cos(14 * (theta - Math.PI));

    // Keep dark sockets around the eyes so the eye rings read clearly.
    let nearEye = false;
    for (const e of eyes) {
      const ds = (s - e.s) / 0.044;
      let dt = theta - e.theta;
      if (dt > Math.PI) dt -= Math.PI * 2;
      if (dt < -Math.PI) dt += Math.PI * 2;
      const dtN = dt / 0.28;
      if (ds * ds + dtN * dtN < 1.0) nearEye = true;
    }
    if (nearEye) continue;

    let density = 1.0;
    if (theta < 0.72 || theta > 5.56) density *= 1.22; // back ridge
    if (s > 0.83) density *= 0.66; // slender peduncle
    if (s < 0.10) density *= 0.90;
    if (rng() > Math.min(1, density / 1.25)) continue;

    const p = bodyPoint(s, theta);
    // Surface normal approximation for slight outward hover.
    const e = 0.004;
    const ps = bodyPoint(Math.min(0.998, s + e), theta);
    const pt = bodyPoint(s, theta + e);
    const ds = [ps[0] - p[0], ps[1] - p[1], ps[2] - p[2]];
    const dt = [pt[0] - p[0], pt[1] - p[1], pt[2] - p[2]];
    let nx = ds[1] * dt[2] - ds[2] * dt[1];
    let ny = ds[2] * dt[0] - ds[0] * dt[2];
    let nz = ds[0] * dt[1] - ds[1] * dt[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // Ensure outward orientation.
    if (nx * (p[0] - WHALE_LENGTH * (0.5 - s)) + ny * p[1] + nz * p[2] < 0) {
      nx = -nx; ny = -ny; nz = -nz;
    }
    const hover = 0.05 + rng() * 0.11;
    const pos = [p[0] + nx * hover, p[1] + ny * hover, p[2] + nz * hover];

    let tone = 0.26 + 0.36 * s + (rng() - 0.5) * 0.46;
    if (pleat > 0.08) {
      // Ridged throat: pale ivory crests alternating with deep vermilion grooves.
      tone = ridgeGlow > 0 ? 0.02 + 0.10 * rng() : 0.90 + 0.10 * rng();
    } else if (theta < 0.7 || theta > 5.58) {
      tone = 0.22 + 0.30 * rng();
    }
    let size = 0.062 + rng() * 0.044;
    if (rng() < 0.045) size *= 1.95; // hero shades reveal ribs, caps and hot core
    add(pos, s, REGION.BODY, size, clamp(tone, 0, 1), [nx, ny, nz]);
    placed++;
  }

  // 2) Pectoral fins: bright ivory-gold, denser along the scalloped leading edge.
  for (const side of [1, -1]) {
    const count = side > 0 ? 720 : 400;
    for (let i = 1; i <= count; i++) {
      const f = Math.pow(halton(i, 2), 0.78);
      const c = halton(i, 3);
      const p = pectoralPoint(side, f, c);
      const jitter = 0.045;
      p[0] += (rng() - 0.5) * jitter;
      p[1] += 0.055 + (rng() - 0.5) * jitter;
      p[2] += (rng() - 0.5) * jitter;
      const edge = c < 0.18;
      const tone = edge ? 0.04 + 0.14 * rng() : 0.22 + 0.38 * rng() + 0.20 * f;
      const size = (side > 0 ? 0.086 : 0.078) + rng() * 0.052;
      add(p, 0.29 + 0.05 * f, side > 0 ? REGION.FIN_NEAR : REGION.FIN_FAR,
        size, clamp(tone, 0, 1), [0, 1, 0]);
    }
  }

  // 3) Flukes: broad warm amber wings with bright leading edge and central notch.
  for (const side of [1, -1]) {
    const count = 600;
    for (let i = 1; i <= count; i++) {
      const f = Math.pow(halton(i, 2), 0.82);
      const c = halton(i, 3);
      const p = flukePoint(side, f, c);
      const face = i % 2 === 0 ? 1 : -1;
      p[0] += (rng() - 0.5) * 0.045;
      p[1] += face * (0.055 + rng() * 0.045);
      p[2] += (rng() - 0.5) * 0.045;
      const tone = c < 0.22 ? 0.08 + 0.18 * rng() : 0.42 + 0.40 * rng();
      add(p, 0.90 + 0.075 * f, REGION.FLUKE, 0.066 + rng() * 0.042,
        clamp(tone, 0, 1), [0, face, 0]);
    }
  }

  // 4) Eye rings: hot ivory lights circling a deep dark socket.
  for (const e of eyes) {
    const sideSign = e.theta < Math.PI ? 1 : -1;
    const socket = bodyPoint(e.s, e.theta);
    socket[2] += sideSign * 0.14;
    // aExtra.z = -1 marks a dark paper socket drawn behind the eye ring.
    add(socket, e.s, REGION.EYE, 0.33, 0.0, [0, 0.2, -1], 0.5);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rad = 0.72 + 0.28 * rng();
      const s = clamp(e.s + Math.cos(a) * 0.032 * rad, 0.02, 0.98);
      const theta = e.theta + Math.sin(a) * 0.21 * rad;
      const p = bodyPoint(s, theta);
      p[2] += sideSign * 0.21;
      const size = i % 8 === 0 ? 0.145 : 0.088 + rng() * 0.030;
      add(p, s, REGION.EYE, size, 0.02 + 0.12 * rng(), [0, 0.4, sideSign]);
    }
    const core = bodyPoint(e.s, e.theta);
    core[2] += sideSign * 0.24;
    add(core, e.s, REGION.EYE, 0.145, 0.0, [0, 0.4, sideSign]);
  }

  const count = items.length;
  const base = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  const extra = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    base.set(items[i].base, i * 4);
    meta.set(items[i].meta, i * 4);
    extra.set(items[i].extra, i * 4);
  }
  return { count, base, meta, extra };
}

// Fountain lanterns: each has a home point on the whale's back/shoulder to drift into.
function buildFountain(count) {
  const rng = makeRng(77123);
  const base = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  const extra = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const s = 0.12 + rng() * 0.48;
    const theta = (rng() - 0.5) * 1.55;
    const p = bodyPoint(s, theta);
    base[i * 4] = p[0];
    base[i * 4 + 1] = p[1] + 0.12;
    base[i * 4 + 2] = p[2];
    base[i * 4 + 3] = s;
    meta[i * 4] = 0.078 + rng() * 0.065;            // size
    meta[i * 4 + 1] = 0.12 + rng() * 0.62;          // tone
    meta[i * 4 + 2] = rng() * 2.0;                  // spawn delay
    meta[i * 4 + 3] = rng() * Math.PI * 2;          // phase
    extra[i * 4] = -0.6 - rng() * 1.5;              // velocity x (drifts back)
    extra[i * 4 + 1] = 1.55 + rng() * 1.00;         // velocity y
    extra[i * 4 + 2] = (rng() - 0.5) * 2.4;         // velocity z
    extra[i * 4 + 3] = rng();                       // seed
  }
  return { count, base, meta, extra };
}

// Quad strips for buildings, roofs, stone arch and windows.
function meshBuilder3() {
  return { pos: [], nrm: [], col: [], mat: [], idx: [] };
}

function addBox(m, x0, y0, z0, x1, y1, z1, col, mat) {
  const faces = [
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
    [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
  ];
  for (const f of faces) {
    const base = m.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      m.pos.push(...f[i]);
      m.nrm.push(...f[4]);
      m.col.push(...col);
      m.mat.push(mat);
    }
    m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function addQuad(m, a, b, c, d, n, col, mat) {
  const base = m.pos.length / 3;
  for (const p of [a, b, c, d]) {
    m.pos.push(...p);
    m.nrm.push(...n);
    m.col.push(...col);
    m.mat.push(mat);
  }
  m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildCanal() {
  const rng = makeRng(90909);
  const m = meshBuilder3();
  const lamps = [];
  const MAT = { WALL: 0, ROOF: 1, STONE: 2, WINDOW: 3, QUAY: 4, TIMBER: 5 };

  // Far canal bank: layered dark houses with tiled roofs and a few lit windows.
  let x = -25;
  while (x < 25) {
    const w = 3.0 + rng() * 2.6;
    const h = 4.0 + rng() * 4.8;
    const zFront = -10.4 - rng() * 0.8;
    const depth = 4.0 + rng() * 2.0;
    const shade = 0.82 + rng() * 0.38;
    const wallCol = [0.145 * shade, 0.195 * shade, 0.290 * shade];
    addBox(m, x, 0, zFront - depth, x + w, h, zFront, wallCol, MAT.WALL);

    // Pitched tiled roof with overhang.
    const ridgeH = 1.0 + rng() * 1.1;
    const ov = 0.35;
    const roofCol = [0.105 * shade, 0.145 * shade, 0.235 * shade];
    const z0 = zFront - depth - ov, z1 = zFront + ov;
    const zm = (z0 + z1) * 0.5;
    addQuad(m, [x - ov, h, z1], [x + w + ov, h, z1],
      [x + w + ov, h + ridgeH, zm], [x - ov, h + ridgeH, zm],
      [0, 0.8, 0.6], roofCol, MAT.ROOF);
    addQuad(m, [x + w + ov, h, z0], [x - ov, h, z0],
      [x - ov, h + ridgeH, zm], [x + w + ov, h + ridgeH, zm],
      [0, 0.8, -0.6], roofCol, MAT.ROOF);
    // Gable ends.
    addQuad(m, [x, h, zFront], [x, h, zFront - depth], [x, h + ridgeH, zm], [x, h + ridgeH, zm],
      [-1, 0, 0], wallCol, MAT.WALL);
    addQuad(m, [x + w, h, zFront - depth], [x + w, h, zFront], [x + w, h + ridgeH, zm], [x + w, h + ridgeH, zm],
      [1, 0, 0], wallCol, MAT.WALL);

    // Chimney on some roofs.
    if (rng() < 0.45) {
      const cx = x + 0.5 + rng() * (w - 1.0);
      addBox(m, cx - 0.18, h + ridgeH * 0.4, zm - 0.3,
        cx + 0.18, h + ridgeH + 0.8, zm + 0.3, wallCol, MAT.WALL);
    }

    // Windows on the canal-facing facade; a few are warmly lit.
    const floors = Math.max(1, Math.floor((h - 1.2) / 1.9));
    const cols = Math.max(1, Math.floor(w / 1.35));
    for (let fl = 0; fl < floors; fl++) {
      for (let co = 0; co < cols; co++) {
        if (rng() < 0.28) continue;
        const wx = x + (co + 0.5) * (w / cols) - 0.22;
        const wy = 1.15 + fl * 1.85;
        if (wy + 0.72 > h - 0.3) continue;
        const lit = rng() < 0.32;
        const wz = zFront + 0.025;
        addQuad(m, [wx, wy, wz], [wx + 0.44, wy, wz],
          [wx + 0.44, wy + 0.68, wz], [wx, wy + 0.68, wz],
          [0, 0, 1], lit ? [1.0, 0.64, 0.26] : [0.045, 0.070, 0.115],
          lit ? MAT.WINDOW : MAT.TIMBER);
        if (lit) {
          // Sill catches a little warm light and the window gets a soft halo.
          addBox(m, wx - 0.05, wy - 0.06, wz - 0.02, wx + 0.49, wy, wz + 0.10,
            [0.20, 0.16, 0.15], MAT.STONE);
          lamps.push([wx + 0.22, wy + 0.34, wz + 0.10, 0.19 + rng() * 0.07, 0.25 + rng() * 0.45]);
        }
      }
    }
    x += w + 0.06 + rng() * 0.28;
  }

  // Distant second layer of rooflines fading into blue haze.
  const distant = [];
  x = -30;
  while (x < 30) {
    const w = 3.5 + rng() * 3.0;
    const h = 3.0 + rng() * 4.2;
    distant.push([x, w, h, rng()]);
    x += w + 0.2;
  }
  for (const [bx, bw, bh, seed] of distant) {
    const z = -20 - seed * 4;
    const c = [0.055, 0.085, 0.145];
    addBox(m, bx, 0, z - 4, bx + bw, bh, z, c, MAT.WALL);
    addQuad(m, [bx - 0.2, bh, z + 0.2], [bx + bw + 0.2, bh, z + 0.2],
      [bx + bw * 0.5, bh + 1.2, z - 1.8], [bx + bw * 0.5, bh + 1.2, z - 1.8],
      [0, 0.8, 0.6], [0.045, 0.07, 0.12], MAT.ROOF);
  }

  // Low stone quay along the far bank with steps down to the water.
  addBox(m, -28, -0.4, -11.4, 28, 0.55, -9.8, [0.11, 0.145, 0.20], MAT.QUAY);
  for (let i = -24; i < 24; i += 2.4) {
    addBox(m, i, 0.48, -9.9, i + 0.14, 0.85, -9.75, [0.12, 0.15, 0.20], MAT.STONE);
  }

  // Stone arch bridge crossing the canal at the left third (x ≈ -10.8).
  const bx = -10.8, halfSpan = 1.35, archR = 1.08;
  const ySpring = 1.72, yTop = 3.68;
  const zNear = 1.2, zFar = -10.2;
  const stone = [0.22, 0.25, 0.30];
  const stoneDark = [0.11, 0.14, 0.20];

  // Near elevation: left and right spandrels plus the band above the arch.
  addQuad(m, [bx - halfSpan - 0.55, 0, zNear], [bx - archR, 0, zNear],
    [bx - archR, ySpring, zNear], [bx - halfSpan - 0.55, ySpring, zNear],
    [0, 0, 1], stone, MAT.STONE);
  addQuad(m, [bx + archR, 0, zNear], [bx + halfSpan + 0.55, 0, zNear],
    [bx + halfSpan + 0.55, ySpring, zNear], [bx + archR, ySpring, zNear],
    [0, 0, 1], stone, MAT.STONE);
  const segs = 18;
  for (let i = 0; i < segs; i++) {
    const a0 = Math.PI - (i / segs) * Math.PI;
    const a1 = Math.PI - ((i + 1) / segs) * Math.PI;
    const x0 = bx + Math.cos(a0) * archR, y0 = ySpring + Math.sin(a0) * archR;
    const x1 = bx + Math.cos(a1) * archR, y1 = ySpring + Math.sin(a1) * archR;
    addQuad(m, [x0, y0, zNear], [x1, y1, zNear],
      [x1, yTop, zNear], [x0, yTop, zNear], [0, 0, 1], stone, MAT.STONE);
    // Lighter voussoir ring picks out the semicircular arch against the dark canal.
    const outerR = archR + 0.20;
    const ox0 = bx + Math.cos(a0) * outerR, oy0 = ySpring + Math.sin(a0) * outerR;
    const ox1 = bx + Math.cos(a1) * outerR, oy1 = ySpring + Math.sin(a1) * outerR;
    addQuad(m, [x0, y0, zNear + 0.02], [x1, y1, zNear + 0.02],
      [ox1, oy1, zNear + 0.02], [ox0, oy0, zNear + 0.02],
      [0, 0, 1], [0.30, 0.33, 0.37], MAT.STONE);
    // Curved vault soffit running through the bridge.
    const n = [Math.cos((a0 + a1) * 0.5), Math.sin((a0 + a1) * 0.5), 0];
    addQuad(m, [x0, y0, zNear], [x0, y0, zFar],
      [x1, y1, zFar], [x1, y1, zNear], n, stoneDark, MAT.STONE);
  }
  // Vertical tunnel walls below the springline.
  addQuad(m, [bx - archR, 0, zNear], [bx - archR, 0, zFar],
    [bx - archR, ySpring, zFar], [bx - archR, ySpring, zNear],
    [1, 0, 0], stoneDark, MAT.STONE);
  addQuad(m, [bx + archR, 0, zFar], [bx + archR, 0, zNear],
    [bx + archR, ySpring, zNear], [bx + archR, ySpring, zFar],
    [-1, 0, 0], stoneDark, MAT.STONE);

  // Parapet and coping.
  addBox(m, bx - halfSpan - 0.62, yTop, zNear - 0.22,
    bx + halfSpan + 0.62, yTop + 0.52, zNear + 0.22, [0.17, 0.20, 0.25], MAT.STONE);
  addBox(m, bx - halfSpan - 0.68, yTop + 0.52, zNear - 0.28,
    bx + halfSpan + 0.68, yTop + 0.62, zNear + 0.28, [0.20, 0.23, 0.28], MAT.STONE);
  // Bridge side walls receding into the distance.
  for (const s of [-1, 1]) {
    const edgeX = bx + s * (halfSpan + 0.55);
    addQuad(m, [edgeX, 0, zNear], [edgeX, 0, zFar],
      [edgeX, yTop, zFar], [edgeX, yTop, zNear],
      [s, 0, 0], stoneDark, MAT.STONE);
  }

  // Warm lamp hanging under the arch crown, with a soft paper halo.
  addBox(m, bx - 0.09, ySpring + archR - 0.42, zNear + 0.04,
    bx + 0.09, ySpring + archR - 0.06, zNear + 0.22, [1.0, 0.68, 0.30], MAT.WINDOW);
  lamps.push([bx, ySpring + archR - 0.24, zNear + 0.25, 0.30, 0.18]);

  // A few mooring posts and a quiet string of quay lanterns.
  for (const px of [-16.5, -4.2, 8.5, 17.2]) {
    addBox(m, px - 0.10, 0, -9.75, px + 0.10, 1.05, -9.55, [0.09, 0.10, 0.13], MAT.TIMBER);
  }
  for (const lx of [-15.8, -6.4, -2.2, 3.1, 9.8, 15.4]) {
    addBox(m, lx - 0.04, 0.55, -9.68, lx + 0.04, 1.35, -9.60, [0.08, 0.09, 0.12], MAT.TIMBER);
    addBox(m, lx - 0.08, 1.18, -9.66, lx + 0.08, 1.36, -9.50, [1.0, 0.68, 0.28], MAT.WINDOW);
    lamps.push([lx, 1.27, -9.46, 0.23, 0.22]);
  }

  return {
    pos: new Float32Array(m.pos),
    nrm: new Float32Array(m.nrm),
    col: new Float32Array(m.col),
    mat: new Float32Array(m.mat),
    idx: new Uint32Array(m.idx),
    lamps,
  };
}

// Tiny skiff and figure for scale, near the lower right of the frame.
function buildSkiff() {
  const m = meshBuilder3();
  const MAT = { WALL: 0, ROOF: 1, STONE: 2, WINDOW: 3, QUAY: 4, TIMBER: 5 };
  const wood = [0.16, 0.11, 0.09];
  const dark = [0.05, 0.06, 0.09];

  // Hull built from two tapered sides and a flat bottom (local origin at water level).
  const hull = [
    [-1.15, 0.26, 0.0], [1.10, 0.28, 0.0], [0.82, 0.02, -0.30], [-0.85, 0.02, -0.30],
    [-0.85, 0.02, 0.30], [0.82, 0.02, 0.30],
  ];
  addQuad(m, hull[0], hull[1], hull[2], hull[3], [0, 0.5, -0.8], wood, MAT.TIMBER);
  addQuad(m, hull[1], hull[0], hull[4], hull[5], [0, 0.5, 0.8], wood, MAT.TIMBER);
  addQuad(m, hull[3], hull[2], hull[5], hull[4], [0, -1, 0], dark, MAT.TIMBER);
  // Gunwale rims.
  addQuad(m, [-1.18, 0.26, 0], [1.13, 0.28, 0], [1.10, 0.30, -0.06], [-1.15, 0.28, -0.06],
    [0, 1, 0], [0.22, 0.15, 0.11], MAT.TIMBER);
  addQuad(m, [1.13, 0.28, 0], [-1.18, 0.26, 0], [-1.15, 0.28, 0.06], [1.10, 0.30, 0.06],
    [0, 1, 0], [0.22, 0.15, 0.11], MAT.TIMBER);

  // Bench.
  addBox(m, -0.12, 0.14, -0.24, 0.04, 0.19, 0.24, [0.18, 0.13, 0.10], MAT.TIMBER);

  // Tiny seated figure in a dark coat.
  addBox(m, -0.22, 0.20, -0.13, 0.02, 0.60, 0.13, dark, MAT.WALL);
  addBox(m, -0.15, 0.60, -0.09, -0.01, 0.78, 0.09, [0.08, 0.07, 0.08], MAT.WALL);
  // Arm holding a small paper lantern out over the water.
  addBox(m, 0.0, 0.48, 0.06, 0.28, 0.55, 0.14, dark, MAT.WALL);
  addBox(m, 0.28, 0.34, 0.06, 0.42, 0.50, 0.20, [1.0, 0.70, 0.30], MAT.WINDOW);
  // Oar resting over the side.
  addBox(m, -0.55, 0.29, -0.42, 0.55, 0.32, 0.34, [0.15, 0.11, 0.08], MAT.TIMBER);

  return {
    pos: new Float32Array(m.pos),
    nrm: new Float32Array(m.nrm),
    col: new Float32Array(m.col),
    mat: new Float32Array(m.mat),
    idx: new Uint16Array(m.idx),
  };
}
