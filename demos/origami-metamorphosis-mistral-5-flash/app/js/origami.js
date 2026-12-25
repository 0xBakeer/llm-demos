import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  damp,
  add3,
  sub3,
  scale3,
  dot3,
  cross3,
  normalize3,
  length3,
  distance3,
  lerp3,
  rotateAroundAxis,
  hash2,
  mulberry32,
} from './math.js';

/* --------------------------------------------------------------------------
   Dynamic mesh builders
   -------------------------------------------------------------------------- */

export class MeshBuilder {
  constructor(capacity = 60000) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.normals = new Float32Array(capacity * 3);
    this.papers = new Float32Array(capacity * 4);
    this.tints = new Float32Array(capacity);
    this.count = 0;
  }

  reset() {
    this.count = 0;
  }

  ensure(extra) {
    if (this.count + extra <= this.capacity) return;
    let next = this.capacity;
    while (next < this.count + extra) next *= 2;
    const positions = new Float32Array(next * 3);
    const normals = new Float32Array(next * 3);
    const papers = new Float32Array(next * 4);
    const tints = new Float32Array(next);
    positions.set(this.positions);
    normals.set(this.normals);
    papers.set(this.papers);
    tints.set(this.tints);
    this.positions = positions;
    this.normals = normals;
    this.papers = papers;
    this.tints = tints;
    this.capacity = next;
  }

  pushVertex(p, n, paper, tint) {
    const i = this.count++;
    const i3 = i * 3;
    const i4 = i * 4;
    this.positions[i3] = p[0];
    this.positions[i3 + 1] = p[1];
    this.positions[i3 + 2] = p[2];
    this.normals[i3] = n[0];
    this.normals[i3 + 1] = n[1];
    this.normals[i3 + 2] = n[2];
    this.papers[i4] = paper[0];
    this.papers[i4 + 1] = paper[1];
    this.papers[i4 + 2] = paper[2];
    this.papers[i4 + 3] = paper[3];
    this.tints[i] = tint;
  }

  addTriangleBary(p0, p1, p2, frontHint, tint = 1) {
    this.ensure(3);
    let a = p0;
    let b = p1;
    let c = p2;
    let n = normalize3(cross3(sub3(b, a), sub3(c, a)));
    if (dot3(n, frontHint) < 0) {
      const tb = b;
      b = c;
      c = tb;
      n = scale3(n, -1);
    }
    this.pushVertex(a, n, [1, 0, 0, 1], tint);
    this.pushVertex(b, n, [0, 1, 0, 1], tint);
    this.pushVertex(c, n, [0, 0, 1, 1], tint);
  }

  addTriangleUV(p0, p1, p2, uv0, uv1, uv2, frontHint, tint = 1) {
    this.ensure(3);
    let a = p0;
    let b = p1;
    let c = p2;
    let ua = uv0;
    let ub = uv1;
    let uc = uv2;
    let n = normalize3(cross3(sub3(b, a), sub3(c, a)));
    if (dot3(n, frontHint) < 0) {
      const tb = b;
      b = c;
      c = tb;
      const tu = ub;
      ub = uc;
      uc = tu;
      n = scale3(n, -1);
    }
    this.pushVertex(a, n, [ua[0], ua[1], 0, 0], tint);
    this.pushVertex(b, n, [ub[0], ub[1], 0, 0], tint);
    this.pushVertex(c, n, [uc[0], uc[1], 0, 0], tint);
  }

  addQuad(p0, p1, p2, p3, frontHint, tint = 1) {
    this.ensure(6);
    let a = p0;
    let b = p1;
    let c = p2;
    let d = p3;
    const n = normalize3(cross3(sub3(b, a), sub3(c, a)));
    if (dot3(n, frontHint) < 0) {
      b = p3;
      c = p2;
      d = p1;
    }
    this.addTriangleUV(a, b, c, [0, 0], [1, 0], [1, 1], frontHint, tint);
    this.addTriangleUV(a, c, d, [0, 0], [1, 1], [0, 1], frontHint, tint);
  }

  finish() {
    return {
      positions: this.positions,
      normals: this.normals,
      papers: this.papers,
      tints: this.tints,
      count: this.count,
    };
  }
}

export class LineBuilder {
  constructor(capacity = 60000) {
    this.capacity = capacity;
    this.data = new Float32Array(capacity * 10);
    this.count = 0;
  }

  reset() {
    this.count = 0;
  }

  ensure(extra) {
    if (this.count + extra <= this.capacity) return;
    let next = this.capacity;
    while (next < this.count + extra) next *= 2;
    const data = new Float32Array(next * 10);
    data.set(this.data);
    this.data = data;
    this.capacity = next;
  }

  pushVertex(pos, other, side, sign, type, alpha) {
    const i = this.count++;
    const o = i * 10;
    this.data[o] = pos[0];
    this.data[o + 1] = pos[1];
    this.data[o + 2] = pos[2];
    this.data[o + 3] = other[0];
    this.data[o + 4] = other[1];
    this.data[o + 5] = other[2];
    this.data[o + 6] = side;
    this.data[o + 7] = sign;
    this.data[o + 8] = type;
    this.data[o + 9] = alpha;
  }

  addSegment(a, b, type = 2, alpha = 1) {
    if (distance3(a, b) < 1e-7) return;
    this.ensure(6);
    // A(-), B(+), C(+), D(-) around the ribbon.
    this.pushVertex(a, b, -1, 1, type, alpha);
    this.pushVertex(a, b, 1, 1, type, alpha);
    this.pushVertex(b, a, 1, -1, type, alpha);
    this.pushVertex(a, b, -1, 1, type, alpha);
    this.pushVertex(b, a, 1, -1, type, alpha);
    this.pushVertex(b, a, -1, -1, type, alpha);
  }

  finish() {
    return { data: this.data, count: this.count };
  }
}

/* --------------------------------------------------------------------------
   Shared field helpers
   -------------------------------------------------------------------------- */

function read3(arr, index, out) {
  const i = index * 3;
  out[0] = arr[i];
  out[1] = arr[i + 1];
  out[2] = arr[i + 2];
  return out;
}

function write3(arr, index, v) {
  const i = index * 3;
  arr[i] = v[0];
  arr[i + 1] = v[1];
  arr[i + 2] = v[2];
}

export function pulseWave(pos, pulses, time) {
  let wave = 0;
  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    const age = time - p.start;
    if (age < 0 || age > 4.2) continue;
    const d = distance3(pos, p.origin);
    const env = Math.exp(-age * 1.15) * Math.exp(-d * 0.22);
    wave += Math.sin(d * 3.6 - age * 7.0) * env * p.strength;
  }
  return wave;
}

function pointerFalloff(pos, pointer, influence, sigma = 1.7) {
  if (influence <= 0.001) return 0;
  const d = distance3(pos, pointer);
  return Math.exp(-(d * d) / (2 * sigma * sigma)) * influence;
}

/* --------------------------------------------------------------------------
   01 — Miura-Ori Kinetic Canopy
   Exact rigid-fold Miura parameterisation:
     x = i b cos(phi) + (j odd ? a cos(alpha)/cos(phi) : 0)
     y = j a sqrt(1 - cos^2(alpha)/cos^2(phi))
     z = (i odd ? b sin(phi) : 0)
   Every face remains a congruent parallelogram for any phi.
   -------------------------------------------------------------------------- */

export class MiuraCanopy {
  constructor() {
    this.cols = 26;
    this.rows = 15;
    this.a = 0.42;
    this.b = 0.44;
    this.alpha = (62 * Math.PI) / 180;
    this.phiMax = this.alpha * 0.85;
    this.scale = 0.95;
    this.baseY = 4.8;
    this.mesh = new MeshBuilder(30000);
    this.lines = new LineBuilder(30000);
    const n = (this.cols + 1) * (this.rows + 1);
    this.base = new Float32Array(n * 3);
    this.final = new Float32Array(n * 3);
    this._v = Array.from({ length: 12 }, () => [0, 0, 0]);
  }

  index(i, j) {
    return j * (this.cols + 1) + i;
  }

  localPosition(i, j, phi, out) {
    const cp = Math.cos(phi);
    const k = Math.cos(this.alpha) / cp;
    const uy = Math.sqrt(Math.max(0, 1 - k * k));
    out[0] = i * this.b * cp + (j % 2 ? this.a * k : 0);
    out[1] = j * this.a * uy;
    out[2] = i % 2 ? this.b * Math.sin(phi) : 0;
    return out;
  }

  worldFromLocal(x, y, z, out) {
    const s = this.scale;
    const wx = x * s;
    const wz = -y * s;
    let wy = this.baseY + z * s * 2.2;
    const nx = wx / 5.8;
    wy += 0.3 * Math.max(0, 1 - nx * nx) + 0.09 * Math.cos(wz * 0.55);

    const cy = this.baseY;
    const tiltZ = -0.18;
    const tiltX = 0.38;
    const dx = wx;
    const dy = wy - cy;
    const rx = dx * Math.cos(tiltZ) - dy * Math.sin(tiltZ);
    const ry = dx * Math.sin(tiltZ) + dy * Math.cos(tiltZ);
    const rz = wz;
    const ry2 = ry * Math.cos(tiltX) - rz * Math.sin(tiltX);
    const rz2 = ry * Math.sin(tiltX) + rz * Math.cos(tiltX);
    out[0] = rx;
    out[1] = cy + ry2;
    out[2] = rz2;
    return out;
  }

  update(state, time) {
    this.mesh.reset();
    this.lines.reset();

    const basePhi = state.phase * this.phiMax;
    const tmp = this._v[0];
    const world = this._v[1];

    for (let j = 0; j <= this.rows; j++) {
      for (let i = 0; i <= this.cols; i++) {
        this.localPosition(i, j, basePhi, tmp);
        this.worldFromLocal(tmp[0], tmp[1], tmp[2], world);
        write3(this.base, this.index(i, j), world);
      }
    }

    const bp = this._v[2];
    const fp = this._v[3];
    for (let j = 0; j <= this.rows; j++) {
      for (let i = 0; i <= this.cols; i++) {
        const idx = this.index(i, j);
        read3(this.base, idx, bp);
        const d = distance3(bp, state.pointer);
        const g = pointerFalloff(bp, state.pointer, state.pointerInfluence, 1.7);
        const ripple = Math.sin(d * 4.2 - time * 5.0) * g * state.wind * 0.2;
        const pw = pulseWave(bp, state.pulses, time);
        const phi = clamp(basePhi + ripple + pw * 0.1, 0, this.alpha * 0.97);
        this.localPosition(i, j, phi, tmp);
        this.worldFromLocal(tmp[0], tmp[1], tmp[2], fp);
        fp[1] += (ripple * 0.22 + pw * 0.05) * this.scale;
        write3(this.final, idx, fp);
      }
    }

    const p00 = this._v[4];
    const p10 = this._v[5];
    const p11 = this._v[6];
    const p01 = this._v[7];
    const b00 = this._v[8];
    const b10 = this._v[9];
    const b01 = this._v[10];
    const hint = this._v[11];

    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        read3(this.final, this.index(i, j), p00);
        read3(this.final, this.index(i + 1, j), p10);
        read3(this.final, this.index(i + 1, j + 1), p11);
        read3(this.final, this.index(i, j + 1), p01);
        read3(this.base, this.index(i, j), b00);
        read3(this.base, this.index(i + 1, j), b10);
        read3(this.base, this.index(i, j + 1), b01);
        const n = normalize3(cross3(sub3(b10, b00), sub3(b01, b00)));
        const sign = n[1] < 0 ? -1 : 1;
        hint[0] = n[0] * sign;
        hint[1] = n[1] * sign;
        hint[2] = n[2] * sign;
        if (length3(hint) < 1e-5) {
          hint[0] = 0;
          hint[1] = 1;
          hint[2] = 0;
        }
        const tint = 0.94 + 0.1 * hash2(i, j);
        this.mesh.addQuad(p00, p10, p11, p01, hint, tint);
      }
    }

    const a = this._v[0];
    const b = this._v[1];
    for (let j = 0; j <= this.rows; j++) {
      for (let i = 0; i <= this.cols; i++) {
        if (i < this.cols) {
          read3(this.final, this.index(i, j), a);
          read3(this.final, this.index(i + 1, j), b);
          this.lines.addSegment(a, b, (i + j) % 2 === 0 ? 0 : 1, 1);
        }
        if (j < this.rows) {
          read3(this.final, this.index(i, j), a);
          read3(this.final, this.index(i, j + 1), b);
          this.lines.addSegment(a, b, i % 2 === 0 ? 1 : 0, 1);
        }
      }
    }

    const cables = [
      [0, 0, -6.4, 13.0, -3.4],
      [this.cols, 0, 6.4, 13.0, -3.4],
      [0, this.rows, -6.4, 13.0, 3.4],
      [this.cols, this.rows, 6.4, 13.0, 3.4],
      [Math.floor(this.cols / 2), 0, 0, 13.2, -3.8],
      [Math.floor(this.cols / 2), this.rows, 0, 13.2, 3.8],
      [0, Math.floor(this.rows / 2), -6.8, 13.1, 0],
      [this.cols, Math.floor(this.rows / 2), 6.8, 13.1, 0],
      [Math.floor(this.cols / 4), 0, -3.2, 13.3, -3.6],
      [Math.floor((this.cols * 3) / 4), this.rows, 3.2, 13.3, 3.6],
    ];
    for (const [i, j, tx, ty, tz] of cables) {
      read3(this.final, this.index(i, j), a);
      b[0] = tx;
      b[1] = ty;
      b[2] = tz;
      this.lines.addSegment(a, b, 2, 0.7);
    }

    return { mesh: this.mesh.finish(), lines: this.lines.finish() };
  }
}

/* --------------------------------------------------------------------------
   02 — Crane Flock Awakening
   -------------------------------------------------------------------------- */

export class CraneFlock {
  constructor() {
    this.cols = 12;
    this.rows = 11;
    this.count = this.cols * this.rows;
    this.mesh = new MeshBuilder(90000);
    this.lines = new LineBuilder(100000);
    this.released = false;
    this.flightBlend = 0;
    this.wasFlying = false;
    this.rng = mulberry32(0x0c4a9e);
    this.cranes = [];
    this.initCranes();
    this.initTemplate();
    const n = this.template.verts.length;
    this.local = new Float32Array(n * 3);
    this.world = new Float32Array(n * 3);
    this._v = Array.from({ length: 12 }, () => [0, 0, 0]);
  }

  initCranes() {
    const spacingX = 1.05;
    const spacingZ = 0.95;
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const x = (col - (this.cols - 1) / 2) * spacingX;
        const z = (row - (this.rows - 1) / 2) * spacingZ;
        const y = 3.4 + 0.14 * Math.sin(col * 0.55 + row * 0.4) + 0.04 * this.rng();
        const phase = this.rng() * TAU;
        const scale = 0.46 + 0.06 * this.rng();
        const tint = 0.9 + 0.18 * this.rng();
        const delay = 0.05 + 0.2 * (Math.hypot(x, z) / 6.0) + 0.05 * this.rng();
        this.cranes.push({
          home: [x, y, z],
          pos: [x, y, z],
          vel: [0, 0, 0],
          phase,
          scale,
          tint,
          delay,
          flapPhase: this.rng() * TAU,
          flightForward: [0, 0, 1],
          prevYaw: 0,
          bank: 0,
          burst: 0,
          renderPos: [x, y, z],
          right: [1, 0, 0],
          up: [0, 1, 0],
          forward: [0, 0, 1],
        });
      }
    }
  }

  initTemplate() {
    const verts = [];
    const add = (flat, part, delay = 0, tuck = null) => {
      verts.push({ flat, part, delay, tuck });
      return verts.length - 1;
    };

    const BW = 0.2;
    const BL = 0.35;
    const WING = 0.9;
    const NECK = 0.65;
    const TAIL = 0.65;
    const NW = 0.2;
    const TW = 0.2;
    const NECK_MID = 0.55;
    const TAIL_MID = 0.55;

    const B0 = add([-BW, 0, -BL], 'body', 0);
    const B1 = add([BW, 0, -BL], 'body', 0);
    const B2 = add([BW, 0, BL], 'body', 0);
    const B3 = add([-BW, 0, BL], 'body', 0);
    const C = add([0, 0, 0], 'bodyCenter', 0);

    const W0 = add([-BW, 0, -BL], 'wingL', 0.12);
    const W1 = add([-BW, 0, BL], 'wingL', 0.12);
    const WM = add([-WING * 0.55, 0, BL * 0.55], 'wingL', 0.12);
    const WT = add([-WING, 0, -0.15], 'wingL', 0.12);

    const R0 = add([BW, 0, -BL], 'wingR', 0.12);
    const R1 = add([BW, 0, BL], 'wingR', 0.12);
    const RM = add([WING * 0.55, 0, BL * 0.55], 'wingR', 0.12);
    const RT = add([WING, 0, -0.15], 'wingR', 0.12);

    const N0 = add([-NW, 0, BL], 'neckLower', 0.28);
    const N1 = add([NW, 0, BL], 'neckLower', 0.28);
    const M0 = add([-NW * 0.65, 0, BL + NECK * NECK_MID], 'neckLower', 0.28);
    const M1 = add([NW * 0.65, 0, BL + NECK * NECK_MID], 'neckLower', 0.28);
    const NT0 = add([-NW * 0.35, 0, BL + NECK], 'neckUpper', 0.28);
    const NT1 = add([NW * 0.35, 0, BL + NECK], 'neckUpper', 0.28);

    const H0 = add([-NW * 0.45, 0, BL + NECK], 'head', 0.45);
    const H1 = add([NW * 0.45, 0, BL + NECK], 'head', 0.45);
    const H2 = add([0, 0, BL + NECK + 0.3], 'head', 0.45);

    const TA0 = add([-TW, 0, -BL], 'tail', 0.22);
    const TA1 = add([TW, 0, -BL], 'tail', 0.22);
    const TAM0 = add([-TW * 1.4, 0, -BL - TAIL * TAIL_MID], 'tail', 0.22);
    const TAM1 = add([TW * 1.4, 0, -BL - TAIL * TAIL_MID], 'tail', 0.22);
    const TAT = add([0, 0, -BL - TAIL], 'tail', 0.22);

    const CFR1 = add([WING * 0.55, 0, BL * 0.55], 'cornerFR', 0, [BW * 0.35, -0.14, BL * 0.35]);
    const CFR2 = add([NW * 0.65, 0, BL + NECK * NECK_MID], 'cornerFR', 0, [0, -0.14, BL * 0.75]);
    const CFL1 = add([-WING * 0.55, 0, BL * 0.55], 'cornerFL', 0, [-BW * 0.35, -0.14, BL * 0.35]);
    const CFL2 = add([-NW * 0.65, 0, BL + NECK * NECK_MID], 'cornerFL', 0, [0, -0.14, BL * 0.75]);
    const CBR1 = add([WING, 0, -0.15], 'cornerBR', 0, [BW * 0.35, -0.14, -BL * 0.35]);
    const CBR2 = add([TW * 1.4, 0, -BL - TAIL * TAIL_MID], 'cornerBR', 0, [0, -0.14, -BL * 0.75]);
    const CBL1 = add([-WING, 0, -0.15], 'cornerBL', 0, [-BW * 0.35, -0.14, -BL * 0.35]);
    const CBL2 = add([-TW * 1.4, 0, -BL - TAIL * TAIL_MID], 'cornerBL', 0, [0, -0.14, -BL * 0.75]);

    const faces = [
      [B0, B1, C], [B1, B2, C], [B2, B3, C], [B3, B0, C],
      [W0, W1, WM], [W0, WM, WT],
      [R0, R1, RM], [R0, RM, RT],
      [N0, N1, M1], [N0, M1, M0],
      [M0, M1, NT1], [M0, NT1, NT0],
      [H0, H1, H2],
      [TA0, TA1, TAM1], [TA0, TAM1, TAM0], [TAM0, TAM1, TAT],
      [B2, CFR1, CFR2], [B3, CFL1, CFL2],
      [B1, CBR1, CBR2], [B0, CBL1, CBL2],
    ];

    const lines = [
      [B0, B1, 2], [B1, B2, 2], [B2, B3, 2], [B3, B0, 2],
      [C, B0, 0], [C, B1, 1], [C, B2, 0], [C, B3, 1],
      [W0, W1, 0], [W1, WM, 2], [WM, WT, 2], [WT, W0, 2], [W0, WM, 1],
      [R0, R1, 0], [R1, RM, 2], [RM, RT, 2], [RT, R0, 2], [R0, RM, 1],
      [N0, N1, 1], [N0, M0, 2], [N1, M1, 2], [M0, M1, 0],
      [M0, NT0, 2], [NT0, NT1, 2], [NT1, M1, 2],
      [H0, H1, 0], [H0, H2, 2], [H1, H2, 2],
      [TA0, TA1, 0], [TA0, TAM0, 2], [TAM0, TAT, 2], [TAT, TAM1, 2], [TAM1, TA1, 2],
      [CFR1, CFR2, 3], [CFL1, CFL2, 3], [CBR1, CBR2, 3], [CBL1, CBL2, 3],
    ];

    this.template = {
      verts,
      faces,
      lines,
      BW,
      BL,
      WING,
      NECK,
      TAIL,
      NW,
      TW,
      NECK_MID,
      TAIL_MID,
      B0, B1, B2, B3, C,
      W0, W1, WM, WT,
      R0, R1, RM, RT,
      N0, N1, M0, M1, NT0, NT1,
      H0, H1, H2,
      TA0, TA1, TAM0, TAM1, TAT,
      CFR1, CFR2, CFL1, CFL2,
      CBR1, CBR2, CBL1, CBL2,
    };
  }

  setReleased(value) {
    if (value === this.released) return;
    this.released = value;
    if (value) {
      for (const c of this.cranes) {
        c.pos[0] = c.home[0];
        c.pos[1] = c.home[1];
        c.pos[2] = c.home[2];
        const rl = Math.hypot(c.home[0], c.home[2]) || 1;
        c.vel[0] = (-c.home[2] / rl) * (1.1 + this.rng() * 0.5);
        c.vel[1] = 0.55 + this.rng() * 0.5;
        c.vel[2] = (c.home[0] / rl) * (1.1 + this.rng() * 0.5);
        c.flightForward = normalize3(c.vel);
        c.prevYaw = Math.atan2(c.flightForward[0], c.flightForward[2]);
        c.bank = 0;
      }
      this.wasFlying = true;
    }
  }

  burst(origin, strength = 1) {
    for (const c of this.cranes) {
      const dx = c.pos[0] - origin[0];
      const dy = c.pos[1] - origin[1];
      const dz = c.pos[2] - origin[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 5.5 && d > 1e-4) {
        const w = (1 - d / 5.5) * strength;
        c.vel[0] += (dx / d) * w * 2.2;
        c.vel[1] += (dy / d) * w * 1.2 + w * 0.8;
        c.vel[2] += (dz / d) * w * 2.2;
        c.burst = Math.min(1.6, c.burst + w * 1.2);
      }
    }
  }

  updateBoids(dt, time, state) {
    const cranes = this.cranes;
    const n = cranes.length;
    for (let i = 0; i < n; i++) {
      const c = cranes[i];
      let fx = 0;
      let fy = 0;
      let fz = 0;
      let alignX = 0;
      let alignY = 0;
      let alignZ = 0;
      let cohX = 0;
      let cohY = 0;
      let cohZ = 0;
      let neighbors = 0;

      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = cranes[j];
        const dx = c.pos[0] - o.pos[0];
        const dy = c.pos[1] - o.pos[1];
        const dz = c.pos[2] - o.pos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 2.25 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const w = (1.5 - d) / 1.5;
          fx += (dx / d) * w * 1.8;
          fy += (dy / d) * w * 1.8;
          fz += (dz / d) * w * 1.8;
        }
        if (d2 < 6.76) {
          alignX += o.vel[0];
          alignY += o.vel[1];
          alignZ += o.vel[2];
          cohX += o.pos[0];
          cohY += o.pos[1];
          cohZ += o.pos[2];
          neighbors++;
        }
      }

      if (neighbors > 0) {
        alignX /= neighbors;
        alignY /= neighbors;
        alignZ /= neighbors;
        cohX /= neighbors;
        cohY /= neighbors;
        cohZ /= neighbors;
        fx += (alignX - c.vel[0]) * 0.35;
        fy += (alignY - c.vel[1]) * 0.35;
        fz += (alignZ - c.vel[2]) * 0.35;
        fx += (cohX - c.pos[0]) * 0.12;
        fy += (cohY - c.pos[1]) * 0.12;
        fz += (cohZ - c.pos[2]) * 0.12;
      }

      const angle = time * 0.5 + c.phase * 0.15;
      const targetR = 4.2 + 1.0 * Math.sin(time * 0.23 + c.phase);
      const targetY = 4.2 + 1.8 * Math.sin(time * 0.31 + c.phase * 1.7);
      const tx = Math.cos(angle) * targetR;
      const tz = Math.sin(angle) * targetR;
      fx += (tx - c.pos[0]) * 0.35;
      fy += (targetY - c.pos[1]) * 0.45;
      fz += (tz - c.pos[2]) * 0.35;

      const rl = Math.hypot(c.pos[0], c.pos[2]);
      if (rl > 0.1) {
        const tx2 = -c.pos[2] / rl;
        const tz2 = c.pos[0] / rl;
        fx += tx2 * 1.6;
        fz += tz2 * 1.6;
        const inward = (rl - 4.2) * 0.14;
        fx -= (c.pos[0] / rl) * inward;
        fz -= (c.pos[2] / rl) * inward;
      }

      if (state.pointerInfluence > 0.01) {
        const dx = c.pos[0] - state.pointer[0];
        const dy = c.pos[1] - state.pointer[1];
        const dz = c.pos[2] - state.pointer[2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 4.0 && d > 1e-4) {
          const w = (1 - d / 4.0) * state.pointerInfluence * state.wind;
          const sign = Math.sin(time * 0.8 + c.phase) > 0 ? 1 : -1;
          fx += (dx / d) * sign * w * 1.4;
          fy += (dy / d) * sign * w * 0.8;
          fz += (dz / d) * sign * w * 1.4;
          const tl = Math.hypot(dx, dz);
          if (tl > 1e-4) {
            fx += (-dz / tl) * w * 1.1;
            fz += (dx / tl) * w * 1.1;
          }
        }
      }

      if (c.pos[0] > 8.0) fx -= (c.pos[0] - 8.0) * 1.2;
      if (c.pos[0] < -8.0) fx -= (c.pos[0] + 8.0) * 1.2;
      if (c.pos[2] > 8.0) fz -= (c.pos[2] - 8.0) * 1.2;
      if (c.pos[2] < -8.0) fz -= (c.pos[2] + 8.0) * 1.2;
      if (c.pos[1] < 2.5) fy += (2.5 - c.pos[1]) * 2.0;
      if (c.pos[1] > 8.5) fy -= (c.pos[1] - 8.5) * 2.0;

      c.vel[0] += fx * dt * 1.6;
      c.vel[1] += fy * dt * 1.6;
      c.vel[2] += fz * dt * 1.6;
      const damping = Math.exp(-0.55 * dt);
      c.vel[0] *= damping;
      c.vel[1] *= damping;
      c.vel[2] *= damping;

      let speed = Math.hypot(c.vel[0], c.vel[1], c.vel[2]);
      if (speed > 3.0) {
        const s = 3.0 / speed;
        c.vel[0] *= s;
        c.vel[1] *= s;
        c.vel[2] *= s;
        speed = 3.0;
      } else if (speed < 0.4 && speed > 1e-5) {
        const s = 0.4 / speed;
        c.vel[0] *= s;
        c.vel[1] *= s;
        c.vel[2] *= s;
        speed = 0.4;
      }

      c.pos[0] += c.vel[0] * dt;
      c.pos[1] += c.vel[1] * dt;
      c.pos[2] += c.vel[2] * dt;

      if (speed > 0.05) {
        c.flightForward = normalize3(c.vel);
        const yaw = Math.atan2(c.flightForward[0], c.flightForward[2]);
        let turn = yaw - c.prevYaw;
        while (turn > Math.PI) turn -= TAU;
        while (turn < -Math.PI) turn += TAU;
        const bankTarget = clamp(-turn * 2.5, -0.65, 0.65);
        c.bank = damp(c.bank, bankTarget, 4.0, dt);
        c.prevYaw = yaw;
      }
    }
  }

  rotateWing(p, hingeX, angle) {
    const rx = p[0] - hingeX;
    const ry = p[1];
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [hingeX + rx * c - ry * s, rx * s + ry * c, p[2]];
  }

  rotateNeck(p, angle) {
    const BL = this.template.BL;
    const ry = p[1];
    const rz = p[2] - BL;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [p[0], ry * c - rz * s, ry * s + rz * c + BL];
  }

  rotateTail(p, angle) {
    const BL = this.template.BL;
    const ry = p[1];
    const rz = p[2] + BL;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [p[0], ry * c - rz * s, ry * s + rz * c - BL];
  }

  rotateXAt(p, oy, oz, angle) {
    const ry = p[1] - oy;
    const rz = p[2] - oz;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [p[0], oy + ry * c - rz * s, oz + ry * s + rz * c];
  }

  computeLocal(crane, fold, flap) {
    const t = this.template;
    const local = this.local;
    const wingT = smoothstep(0.12, 0.62, fold);
    const neckT = smoothstep(0.28, 0.78, fold);
    const headT = smoothstep(0.45, 0.95, fold);
    const tailT = smoothstep(0.22, 0.72, fold);
    const bodyT = smoothstep(0.0, 0.5, fold);
    const tuck = smoothstep(0.0, 0.35, fold);

    const wingAngleL = -0.42 * wingT - flap * wingT;
    const wingAngleR = 0.42 * wingT + flap * wingT;
    const neckAngle1 = -0.75 * neckT;
    const neckAngle2 = -0.55 * neckT;
    const headAngle = 1.5 * headT;
    const tailAngle = 0.9 * tailT;

    const midFlatZ = t.BL + t.NECK * t.NECK_MID;
    const tipFlatZ = t.BL + t.NECK;
    const mid1 = this.rotateNeck([0, 0, midFlatZ], neckAngle1);
    const tip1 = this.rotateNeck([0, 0, tipFlatZ], neckAngle1);
    const tip2 = this.rotateXAt(tip1, mid1[1], mid1[2], neckAngle2);

    for (let i = 0; i < t.verts.length; i++) {
      const v = t.verts[i];
      let p = v.flat;
      switch (v.part) {
        case 'body':
          break;
        case 'bodyCenter':
          p = [p[0], 0.12 * bodyT, p[2]];
          break;
        case 'wingL':
          p = this.rotateWing(p, -t.BW, wingAngleL);
          break;
        case 'wingR':
          p = this.rotateWing(p, t.BW, wingAngleR);
          break;
        case 'neckLower':
          p = this.rotateNeck(p, neckAngle1);
          break;
        case 'neckUpper': {
          const q1 = this.rotateNeck(p, neckAngle1);
          p = this.rotateXAt(q1, mid1[1], mid1[2], neckAngle2);
          break;
        }
        case 'head': {
          const q1 = this.rotateNeck(p, neckAngle1);
          const q2 = this.rotateXAt(q1, mid1[1], mid1[2], neckAngle2);
          p = this.rotateXAt(q2, tip2[1], tip2[2], headAngle);
          break;
        }
        case 'tail':
          p = this.rotateTail(p, tailAngle);
          break;
        case 'cornerFR':
        case 'cornerFL':
        case 'cornerBR':
        case 'cornerBL':
          p = [
            lerp(p[0], v.tuck[0], tuck),
            lerp(p[1], v.tuck[1], tuck),
            lerp(p[2], v.tuck[2], tuck),
          ];
          break;
        default:
          break;
      }
      local[i * 3] = p[0];
      local[i * 3 + 1] = p[1];
      local[i * 3 + 2] = p[2];
    }
  }

  computeWorld(crane) {
    const local = this.local;
    const world = this.world;
    const s = crane.scale;
    const rp = crane.renderPos;
    const r = crane.right;
    const u = crane.up;
    const f = crane.forward;
    for (let i = 0; i < this.template.verts.length; i++) {
      const lx = local[i * 3] * s;
      const ly = local[i * 3 + 1] * s;
      const lz = local[i * 3 + 2] * s;
      world[i * 3] = rp[0] + r[0] * lx + u[0] * ly + f[0] * lz;
      world[i * 3 + 1] = rp[1] + r[1] * lx + u[1] * ly + f[1] * lz;
      world[i * 3 + 2] = rp[2] + r[2] * lx + u[2] * ly + f[2] * lz;
    }
  }

  localToWorld(crane, p, out) {
    const s = crane.scale;
    const lx = p[0] * s;
    const ly = p[1] * s;
    const lz = p[2] * s;
    out[0] = crane.renderPos[0] + crane.right[0] * lx + crane.up[0] * ly + crane.forward[0] * lz;
    out[1] = crane.renderPos[1] + crane.right[1] * lx + crane.up[1] * ly + crane.forward[1] * lz;
    out[2] = crane.renderPos[2] + crane.right[2] * lx + crane.up[2] * ly + crane.forward[2] * lz;
    return out;
  }

  buildCrane(crane, fold) {
    const t = this.template;
    const world = this.world;
    const p0 = this._v[0];
    const p1 = this._v[1];
    const p2 = this._v[2];
    const a = this._v[3];
    const b = this._v[4];

    for (const face of t.faces) {
      read3(world, face[0], p0);
      read3(world, face[1], p1);
      read3(world, face[2], p2);
      this.mesh.addTriangleBary(p0, p1, p2, crane.up, crane.tint);
    }

    for (const line of t.lines) {
      read3(world, line[0], a);
      read3(world, line[1], b);
      const alpha = line[2] === 3 ? 1 - smoothstep(0.05, 0.45, fold) : 1;
      this.lines.addSegment(a, b, line[2], alpha);
    }

    const ghostT = smoothstep(0.0, 0.3, fold);
    const ghostAlpha = 1 - smoothstep(0.0, 0.35, fold);
    if (ghostAlpha > 0.01) {
      const corners = [
        [-1.05, 0, -1.05],
        [1.05, 0, -1.05],
        [1.05, 0, 1.05],
        [-1.05, 0, 1.05],
      ];
      const gp = this._v[5];
      const gq = this._v[6];
      for (let i = 0; i < 4; i++) {
        const c0 = corners[i];
        const c1 = corners[(i + 1) % 4];
        const l0 = [lerp(c0[0], 0, ghostT), 0, lerp(c0[2], 0, ghostT)];
        const l1 = [lerp(c1[0], 0, ghostT), 0, lerp(c1[2], 0, ghostT)];
        this.localToWorld(crane, l0, gp);
        this.localToWorld(crane, l1, gq);
        this.lines.addSegment(gp, gq, 3, ghostAlpha);
      }
    }
  }

  update(state, time, dt) {
    const targetBlend = this.released ? 1 : 0;
    this.flightBlend = damp(this.flightBlend, targetBlend, 2.0, dt);
    if (this.flightBlend > 0.001 || this.released) {
      this.updateBoids(dt, time, state);
      this.wasFlying = true;
    }
    if (!this.released && this.flightBlend < 0.001 && this.wasFlying) {
      for (const c of this.cranes) {
        c.pos[0] = c.home[0];
        c.pos[1] = c.home[1];
        c.pos[2] = c.home[2];
        c.vel[0] = 0;
        c.vel[1] = 0;
        c.vel[2] = 0;
        c.bank = 0;
      }
      this.wasFlying = false;
    }

    this.mesh.reset();
    this.lines.reset();

    for (const c of this.cranes) {
      c.burst *= Math.exp(-2.2 * dt);
      const foldBase = smoothstep(c.delay, c.delay + 0.55, state.phase);
      const fold = Math.max(foldBase, smoothstep(0, 0.6, this.flightBlend));
      const flapSpeed = 5.5 + 4.5 * this.flightBlend;
      const flap =
        (0.08 + 0.45 * this.flightBlend) * Math.sin(time * flapSpeed + c.flapPhase) +
        c.burst * 0.45 * Math.sin(time * 18 + c.flapPhase);

      const homeBob = [
        c.home[0],
        c.home[1] + 0.05 * Math.sin(time * 0.8 + c.phase),
        c.home[2],
      ];
      const renderPos = lerp3(homeBob, c.pos, this.flightBlend);
      const homeForward = normalize3([0.12 * Math.sin(c.phase), 0, 1]);
      const flightForward = c.flightForward || homeForward;
      const forward = normalize3(lerp3(homeForward, flightForward, this.flightBlend));
      let up = rotateAroundAxis([0, 1, 0], forward, c.bank * this.flightBlend);
      let right = normalize3(cross3(up, forward));
      if (length3(right) < 0.1) right = [1, 0, 0];
      up = cross3(forward, right);

      c.renderPos = renderPos;
      c.right = right;
      c.up = up;
      c.forward = forward;

      this.computeLocal(c, fold, flap);
      this.computeWorld(c);
      this.buildCrane(c, fold);
    }

    return { mesh: this.mesh.finish(), lines: this.lines.finish() };
  }
}

/* --------------------------------------------------------------------------
   03 — Waterbomb Geodesic Bloom
   -------------------------------------------------------------------------- */

export class WaterbombBloom {
  constructor() {
    this.rows = 14;
    this.cols = 48;
    this.baseRadius = 2.7;
    this.topRadius = 2.4;
    this.height = 1.8;
    this.twist = 0.5;
    this.petals = 8;
    this.lift = 0.7;
    this.mesh = new MeshBuilder(60000);
    this.lines = new LineBuilder(80000);
    this.corners = new Float32Array((this.rows + 1) * this.cols * 3);
    this.baseCorners = new Float32Array((this.rows + 1) * this.cols * 3);
    this.centers = new Float32Array(this.rows * this.cols * 3);
    this._v = Array.from({ length: 18 }, () => [0, 0, 0]);
  }

  cornerIndex(i, j) {
    return i * this.cols + ((j % this.cols) + this.cols) % this.cols;
  }

  surfaceBase(i, j, phase, time, out) {
    const v = i / this.rows;
    const u = (j / this.cols) * TAU;
    const twist = this.twist * phase * (0.15 + 0.85 * v) + time * 0.04;
    const angle = u + twist;
    const profile =
      lerp(this.baseRadius, this.topRadius, smoothstep(0, 1, v)) +
      0.15 * Math.sin(v * Math.PI);
    const petal = Math.sin(angle * this.petals + time * 0.5);
    const petalMask = smoothstep(0.25, 1, v);
    const radius =
      profile * (1 + 0.04 * phase * petal * petalMask) +
      0.6 * phase * smoothstep(0.5, 1, v);
    const y =
      this.height * v * (1 - 0.02 * phase) +
      0.05 * phase * petal * petalMask +
      this.lift;
    out[0] = Math.cos(angle) * radius;
    out[1] = y;
    out[2] = Math.sin(angle) * radius;
    return out;
  }

  update(state, time) {
    this.mesh.reset();
    this.lines.reset();

    const base = this._v[0];
    const final = this._v[1];
    const radial = this._v[2];

    for (let i = 0; i <= this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        this.surfaceBase(i, j, state.phase, time, base);
        const idx = this.cornerIndex(i, j);
        write3(this.baseCorners, idx, base);
        const d = distance3(base, state.pointer);
        const g = pointerFalloff(base, state.pointer, state.pointerInfluence, 1.8);
        radial[0] = base[0];
        radial[1] = 0.25;
        radial[2] = base[2];
        const rl = length3(radial);
        if (rl > 1e-5) {
          radial[0] /= rl;
          radial[1] /= rl;
          radial[2] /= rl;
        } else {
          radial[0] = 0;
          radial[1] = 1;
          radial[2] = 0;
        }
        const disp =
          g * state.wind * 0.12 * Math.sin(d * 3.2 - time * 4.2) +
          pulseWave(base, state.pulses, time) * 0.08;
        final[0] = base[0] + radial[0] * disp;
        final[1] =
          base[1] +
          radial[1] * disp +
          g * state.wind * 0.05 * Math.sin(d * 2.6 - time * 3.1);
        final[2] = base[2] + radial[2] * disp;
        write3(this.corners, idx, final);
      }
    }

    const b00 = this._v[3];
    const b10 = this._v[4];
    const b11 = this._v[5];
    const b01 = this._v[6];
    const c00 = this._v[7];
    const c10 = this._v[8];
    const c11 = this._v[9];
    const c01 = this._v[10];
    const center = this._v[11];
    const centerBase = this._v[12];
    const normal = this._v[13];
    const outRadial = this._v[14];
    const cf = this._v[15];

    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        const j2 = (j + 1) % this.cols;
        const i00 = this.cornerIndex(i, j);
        const i10 = this.cornerIndex(i + 1, j);
        const i11 = this.cornerIndex(i + 1, j2);
        const i01 = this.cornerIndex(i, j2);
        read3(this.baseCorners, i00, b00);
        read3(this.baseCorners, i10, b10);
        read3(this.baseCorners, i11, b11);
        read3(this.baseCorners, i01, b01);
        read3(this.corners, i00, c00);
        read3(this.corners, i10, c10);
        read3(this.corners, i11, c11);
        read3(this.corners, i01, c01);

        centerBase[0] = (b00[0] + b10[0] + b11[0] + b01[0]) * 0.25;
        centerBase[1] = (b00[1] + b10[1] + b11[1] + b01[1]) * 0.25;
        centerBase[2] = (b00[2] + b10[2] + b11[2] + b01[2]) * 0.25;
        center[0] = (c00[0] + c10[0] + c11[0] + c01[0]) * 0.25;
        center[1] = (c00[1] + c10[1] + c11[1] + c01[1]) * 0.25;
        center[2] = (c00[2] + c10[2] + c11[2] + c01[2]) * 0.25;

        const n = normalize3(cross3(sub3(b10, b00), sub3(b01, b00)));
        outRadial[0] = centerBase[0];
        outRadial[1] = 0.25;
        outRadial[2] = centerBase[2];
        if (dot3(n, outRadial) < 0) {
          normal[0] = -n[0];
          normal[1] = -n[1];
          normal[2] = -n[2];
        } else {
          normal[0] = n[0];
          normal[1] = n[1];
          normal[2] = n[2];
        }
        if (length3(normal) < 1e-5) {
          normal[0] = 0;
          normal[1] = 1;
          normal[2] = 0;
        }

        const v = i / this.rows;
        const cellAngle =
          (j / this.cols) * TAU +
          this.twist * state.phase * (0.15 + 0.85 * v) +
          time * 0.04;
        const petalWave = Math.sin(cellAngle * this.petals + time * 0.5 + v * 2.0);
        let amp =
          state.phase *
          0.002 *
          (0.5 + 0.5 * petalWave) *
          (1 - 0.5 * smoothstep(0.7, 1, v));
        const d = distance3(center, state.pointer);
        const g = pointerFalloff(center, state.pointer, state.pointerInfluence, 1.6);
        amp += g * state.wind * 0.1 * Math.sin(d * 4 - time * 5);
        amp += pulseWave(center, state.pulses, time) * 0.06;

        cf[0] = center[0] + normal[0] * amp;
        cf[1] = center[1] + normal[1] * amp;
        cf[2] = center[2] + normal[2] * amp;
        write3(this.centers, i * this.cols + j, cf);

        const tint = 0.94 + 0.1 * hash2(i, j);
        this.mesh.addTriangleBary(c00, c10, cf, normal, tint);
        this.mesh.addTriangleBary(c10, c11, cf, normal, tint);
        this.mesh.addTriangleBary(c11, c01, cf, normal, tint);
        this.mesh.addTriangleBary(c01, c00, cf, normal, tint);
      }
    }

    // A small folded gold stamen at the heart of the bloom.
    const stamenSegments = 10;
    const stamenBaseY = this.lift + 0.3;
    const stamenTipY = this.lift + 1.0;
    const stamenRadius = 0.45;
    const stamenHint = [0, -1, 0];
    const stamenPoints = [];
    for (let s = 0; s < stamenSegments; s++) {
      const angle = (s / stamenSegments) * TAU + time * 0.1;
      stamenPoints.push([
        Math.cos(angle) * stamenRadius,
        stamenBaseY,
        Math.sin(angle) * stamenRadius,
      ]);
    }
    const stamenTip = [0, stamenTipY, 0];
    for (let s = 0; s < stamenSegments; s++) {
      const p0 = stamenPoints[s];
      const p1 = stamenPoints[(s + 1) % stamenSegments];
      this.mesh.addTriangleBary(p0, p1, stamenTip, stamenHint, 1.1);
      this.lines.addSegment(p0, p1, 2, 0.65);
      this.lines.addSegment(p0, stamenTip, s % 2 === 0 ? 0 : 1, 0.55);
    }

    const a = this._v[0];
    const b = this._v[1];
    for (let i = 0; i <= this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        read3(this.corners, this.cornerIndex(i, j), a);
        read3(this.corners, this.cornerIndex(i, j + 1), b);
        this.lines.addSegment(a, b, (i + j) % 2 === 0 ? 0 : 1, 1);
      }
    }
    for (let j = 0; j < this.cols; j++) {
      for (let i = 0; i < this.rows; i++) {
        read3(this.corners, this.cornerIndex(i, j), a);
        read3(this.corners, this.cornerIndex(i + 1, j), b);
        this.lines.addSegment(a, b, (i + j) % 2 === 0 ? 1 : 0, 1);
      }
    }
    for (let i = 0; i < this.rows; i++) {
      for (let j = 0; j < this.cols; j++) {
        const j2 = (j + 1) % this.cols;
        read3(this.centers, i * this.cols + j, center);
        const type = (i + j) % 2 === 0 ? 0 : 1;
        const ids = [
          this.cornerIndex(i, j),
          this.cornerIndex(i + 1, j),
          this.cornerIndex(i + 1, j2),
          this.cornerIndex(i, j2),
        ];
        for (const id of ids) {
          read3(this.corners, id, a);
          this.lines.addSegment(a, center, type, 0.7);
        }
      }
    }

    return { mesh: this.mesh.finish(), lines: this.lines.finish() };
  }
}

/* --------------------------------------------------------------------------
   04 — Hyperbolic Pleated Saddle
   -------------------------------------------------------------------------- */

export class HyperbolicSaddle {
  constructor() {
    this.rings = 24;
    this.segPerSide = 10;
    this.perimeter = this.segPerSide * 4;
    this.size = 4.0;
    this.saddleHeight = 1.8;
    this.centerY = 3.0;
    this.twist = 0.08;
    this.mesh = new MeshBuilder(60000);
    this.lines = new LineBuilder(60000);
    const n = (this.rings + 1) * this.perimeter;
    this.ring = new Float32Array(n * 3);
    this.baseRing = new Float32Array(n * 3);
    this.center = new Float32Array(3);
    this.baseCenter = new Float32Array(3);
    this._v = Array.from({ length: 16 }, () => [0, 0, 0]);
  }

  ringIndex(k, j) {
    return k * this.perimeter + ((j % this.perimeter) + this.perimeter) % this.perimeter;
  }

  squarePoint(t, r, out) {
    const side = Math.floor(t) % 4;
    const f = t - Math.floor(t);
    let x;
    let z;
    if (side === 0) {
      x = -1 + 2 * f;
      z = -1;
    } else if (side === 1) {
      x = 1;
      z = -1 + 2 * f;
    } else if (side === 2) {
      x = 1 - 2 * f;
      z = 1;
    } else {
      x = -1;
      z = 1 - 2 * f;
    }
    out[0] = x * r * this.size;
    out[1] = z * r * this.size;
    return out;
  }

  update(state, time) {
    this.mesh.reset();
    this.lines.reset();

    const globalYaw = time * 0.03;
    const sq = this._v[0];
    const basePos = this._v[1];
    const finalPos = this._v[2];

    for (let k = 0; k <= this.rings; k++) {
      const r = 0.08 + 0.92 * (k / this.rings);
      for (let j = 0; j < this.perimeter; j++) {
        const t = (j / this.perimeter) * 4;
        this.squarePoint(t, r, sq);
        const bx = sq[0];
        const bz = sq[1];
        const baseY = this.saddleHeight * ((bx / this.size) ** 2 - (bz / this.size) ** 2);

        const angle =
          globalYaw +
          this.twist * state.phase * (0.25 + 0.75 * r) +
          0.08 * Math.sin(time * 0.3 + k * 0.15);
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const px = bx * ca - bz * sa;
        const pz = bx * sa + bz * ca;

        basePos[0] = px;
        basePos[1] = this.centerY + baseY;
        basePos[2] = pz;

        const d = distance3(basePos, state.pointer);
        const g = pointerFalloff(basePos, state.pointer, state.pointerInfluence, 1.8);
        const pleatAmp =
          0.07 * state.phase * (0.75 + 0.25 * Math.sin(time * 0.7 + k * 0.2));
        const ringSign = k % 2 === 0 ? 1 : -1;
        let pleat = pleatAmp * ringSign * (0.25 + 0.75 * r);
        pleat += 0.08 * state.phase * Math.sin(j * 0.5 + time * 0.4) * r;
        pleat += g * state.wind * 0.2 * Math.sin(d * 4 - time * 5);
        pleat += pulseWave(basePos, state.pulses, time) * 0.1;

        finalPos[0] = px;
        finalPos[1] = this.centerY + baseY + pleat;
        finalPos[2] = pz;
        write3(this.ring, this.ringIndex(k, j), finalPos);
        write3(this.baseRing, this.ringIndex(k, j), basePos);
      }
    }

    this.baseCenter[0] = 0;
    this.baseCenter[1] = this.centerY;
    this.baseCenter[2] = 0;
    this.center[0] = 0;
    this.center[1] = this.centerY + 0.05 * state.phase * Math.sin(time * 0.8);
    this.center[2] = 0;

    const p00 = this._v[3];
    const p10 = this._v[4];
    const p11 = this._v[5];
    const p01 = this._v[6];
    const b00 = this._v[7];
    const b10 = this._v[8];
    const b01 = this._v[9];
    const hint = this._v[10];

    for (let k = 0; k < this.rings; k++) {
      for (let j = 0; j < this.perimeter; j++) {
        const j2 = (j + 1) % this.perimeter;
        read3(this.ring, this.ringIndex(k, j), p00);
        read3(this.ring, this.ringIndex(k + 1, j), p10);
        read3(this.ring, this.ringIndex(k + 1, j2), p11);
        read3(this.ring, this.ringIndex(k, j2), p01);
        read3(this.baseRing, this.ringIndex(k, j), b00);
        read3(this.baseRing, this.ringIndex(k + 1, j), b10);
        read3(this.baseRing, this.ringIndex(k, j2), b01);
        const n = normalize3(cross3(sub3(b10, b00), sub3(b01, b00)));
        const sign = n[1] < 0 ? -1 : 1;
        hint[0] = n[0] * sign;
        hint[1] = n[1] * sign;
        hint[2] = n[2] * sign;
        if (length3(hint) < 1e-5) {
          hint[0] = 0;
          hint[1] = 1;
          hint[2] = 0;
        }
        const tint = 0.93 + 0.1 * hash2(k, j);
        this.mesh.addQuad(p00, p10, p11, p01, hint, tint);
      }
    }

    const centerP = this._v[11];
    const r0 = this._v[12];
    const r1 = this._v[13];
    centerP[0] = this.center[0];
    centerP[1] = this.center[1];
    centerP[2] = this.center[2];
    hint[0] = 0;
    hint[1] = 1;
    hint[2] = 0;
    for (let j = 0; j < this.perimeter; j++) {
      const j2 = (j + 1) % this.perimeter;
      read3(this.ring, this.ringIndex(0, j), r0);
      read3(this.ring, this.ringIndex(0, j2), r1);
      this.mesh.addTriangleBary(centerP, r0, r1, hint, 0.96);
    }

    const a = this._v[0];
    const b = this._v[1];
    for (let k = 0; k <= this.rings; k++) {
      for (let j = 0; j < this.perimeter; j++) {
        read3(this.ring, this.ringIndex(k, j), a);
        read3(this.ring, this.ringIndex(k, j + 1), b);
        this.lines.addSegment(a, b, (k + j) % 2 === 0 ? 0 : 1, 1);
      }
    }
    for (let j = 0; j < this.perimeter; j++) {
      for (let k = 0; k < this.rings; k++) {
        read3(this.ring, this.ringIndex(k, j), a);
        read3(this.ring, this.ringIndex(k + 1, j), b);
        this.lines.addSegment(a, b, (k + j) % 2 === 0 ? 1 : 0, 1);
      }
    }
    centerP[0] = this.center[0];
    centerP[1] = this.center[1];
    centerP[2] = this.center[2];
    for (let j = 0; j < this.perimeter; j++) {
      read3(this.ring, this.ringIndex(0, j), a);
      this.lines.addSegment(centerP, a, j % 2 === 0 ? 0 : 1, 1);
    }

    return { mesh: this.mesh.finish(), lines: this.lines.finish() };
  }
}
