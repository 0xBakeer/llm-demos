/* ============================================================
   structures.js — the three monuments as physics lattices
   nodes + members (springs) + render blocks + vehicles
   ============================================================ */
import { vdist } from './core.js';

/* material presets: cap = failure force, tCap = tension-only cap, k = stiffness */
export const MAT = {
  steel:    { col: [0.56, 0.59, 0.63], cap: 15000, tCap: 15000, k: 6800, damp: 34 },
  cable:    { col: [0.30, 0.32, 0.37], cap: 19000, tCap: 19000, k: 5600, damp: 26, tension: true, cyl: true },
  susp:     { col: [0.36, 0.38, 0.42], cap: 8500,  tCap: 8500,  k: 3400, damp: 22, tension: true, cyl: true },
  terra:    { col: [0.74, 0.44, 0.30], cap: 32000, tCap: 32000, k: 9200, damp: 55 },
  concrete: { col: [0.64, 0.65, 0.66], cap: 28000, tCap: 28000, k: 8600, damp: 50 },
  masonry:  { col: [0.83, 0.77, 0.63], cap: 24000, tCap: 6000,  k: 9500, damp: 60 },
  glass:    { col: [0.50, 0.72, 0.86], cap: 520,   tCap: 520,   k: 2600, damp: 12 },
  strut:    { col: [0.60, 0.62, 0.66], cap: 11500, tCap: 11500, k: 7400, damp: 30 },
  asphalt:  { col: [0.17, 0.18, 0.20] },
  bronze:   { col: [0.72, 0.49, 0.24] },
  water:    { col: [0.20, 0.60, 0.64] },
};

function maker() {
  const nodes = [], members = [], blocks = [], vehicles = [];
  const api = {
    nodes, members, blocks, vehicles,
    N(x, y, z, o = {}) {
      nodes.push({
        p: [x, y, z], invM: o.fixed ? 0 : (o.invM ?? 0.2),
        fixed: !!o.fixed, ground: !!o.ground, exposed: !!o.exposed,
        brace: o.brace || 0,
        asm: ((nodes.length * 2654435761) >>> 0) % 997 / 997,
      });
      return nodes.length - 1;
    },
    M(a, b, mat, r, o = {}) {
      const m = MAT[mat];
      members.push({
        a, b, rest: vdist(nodes[a].p, nodes[b].p),
        type: mat, r, sx: o.sx ?? r * 2, sz: o.sz ?? r * 2,
        col: o.col ?? m.col,
        cap: (o.cap ?? m.cap), tCap: (o.tCap ?? m.tCap ?? m.cap),
        k: o.k ?? m.k, damp: o.damp ?? m.damp,
        tension: !!m.tension, cyl: !!m.cyl, hide: !!o.hide,
        broken: false, dmg: 0, stress: 0, bend: 0,
      });
      return members.length - 1;
    },
    /* span block: box stretched between two nodes; w across (local x), h vertical (local z) */
    span(a, b, w, h, col, flags = 0, off = [0, 0]) {
      blocks.push({ t: 'span', a, b, w, h, col, flags, off });
    },
    /* axis-aligned box block */
    box(p, wx, wy, wz, col, flags = 0) {
      blocks.push({ t: 'box', p, wx, wy, wz, col, flags });
    },
    /* oriented block at a node (voussoirs): dir = tangent, sx = depth(z), sz = radial, sy = length */
    orient(node, dir, sx, sy, sz, col, flags = 0) {
      blocks.push({ t: 'orient', node, dir, sx, sy, sz, col, flags });
    },
  };
  return api;
}

/* ============================================================
   1 — CANYON SUSPENSION BRIDGE
   ============================================================ */
function buildBridge() {
  const B = maker();
  const { N, M, span, box } = B;
  const DY = 35, BY = 31.6, EY = 35.2;

  /* deck spine (vehicles ride this chain) */
  const spine = [];
  for (let i = 0; i <= 22; i++) spine.push(N(-55 + 5 * i, DY, 0, { invM: 0, fixed: true, exposed: true }));
  /* top + bottom chord edges */
  const topL = [], topR = [], botL = [], botR = [];
  for (let i = 0; i <= 22; i++) {
    const x = -55 + 5 * i;
    topL.push(N(x, EY, -5, { invM: 1 / 4, exposed: true }));
    topR.push(N(x, EY, 5, { invM: 1 / 4, exposed: true }));
    botL.push(N(x, BY, -5, { invM: 1 / 3 }));
    botR.push(N(x, BY, 5, { invM: 1 / 3 }));
  }
  /* deck members */
  const spineMembers = [];
  for (let i = 0; i < 22; i++) {
    spineMembers.push(M(spine[i], spine[i + 1], 'steel', 0.42, { sx: 0.9, sz: 0.5 }));
    M(topL[i], topL[i + 1], 'steel', 0.3);
    M(topR[i], topR[i + 1], 'steel', 0.3);
    M(botL[i], botL[i + 1], 'steel', 0.3);
    M(botR[i], botR[i + 1], 'steel', 0.3);
    if (i % 2 === 0) {
      M(botL[i], botR[i + 1], 'steel', 0.16, { hide: true });
      M(botR[i], botL[i + 1], 'steel', 0.16, { hide: true });
    }
  }
  for (let i = 0; i <= 22; i++) {
    M(spine[i], topL[i], 'steel', 0.24, { hide: true });
    M(spine[i], topR[i], 'steel', 0.24, { hide: true });
    M(topL[i], botL[i], 'steel', 0.2);
    M(topR[i], botR[i], 'steel', 0.2);
    if (i < 22) {
      const flip = i % 2 === 0;
      M(flip ? topL[i] : botL[i], flip ? botL[i + 1] : topL[i + 1], 'steel', 0.18);
      M(flip ? topR[i] : botR[i], flip ? botR[i + 1] : topR[i + 1], 'steel', 0.18);
    }
  }
  /* deck slabs (asphalt) */
  for (let i = 0; i < 22; i++) span(spine[i], spine[i + 1], 10.4, 0.55, MAT.asphalt.col, 0, [0, 0.62]);

  /* towers — terracotta H-pylons */
  const towerLegs = {};
  for (const sx of [-35, 35]) {
    const legN = {};
    for (const sz of [-7, 7]) {
      const key = sx + ',' + sz;
      legN[key] = [];
      const ys = [12, 30, 42, 54, 64];
      for (let j = 0; j < ys.length; j++) {
        legN[key].push(N(sx, ys[j], sz, { invM: 0, fixed: true, ground: j === 0 }));
      }
      for (let j = 0; j < 4; j++) M(legN[key][j], legN[key][j + 1], 'terra', 1.05, { sx: 2.3, sz: 2.3 });
    }
    towerLegs[sx] = legN;
    const L = legN[sx + ',-7'], R = legN[sx + ',7'];
    M(L[3], R[3], 'steel', 0.5, { sx: 1.1, sz: 1.1 });
    M(L[4], R[4], 'steel', 0.5, { sx: 1.1, sz: 1.1 });
    M(L[3], R[4], 'steel', 0.32);
    M(R[3], L[4], 'steel', 0.32);
    /* leg-to-deck links */
    const si = spine[(sx + 55) / 5];
    M(L[1], si, 'steel', 0.3, { hide: true });
    M(R[1], si, 'steel', 0.3, { hide: true });
    /* foundation + saddle blocks */
    box([sx, 12.5, -7], 5, 4, 5, MAT.concrete.col);
    box([sx, 12.5, 7], 5, 4, 5, MAT.concrete.col);
    box([sx, 64.8, -7], 2.6, 1.6, 2.6, MAT.terra.col);
    box([sx, 64.8, 7], 2.6, 1.6, 2.6, MAT.terra.col);
  }

  /* main cables — parabolic main span + straight side spans */
  const cableY = x => Math.abs(x) <= 35 ? 39.5 + 24.5 * (x / 35) * (x / 35)
    : 64 - (Math.abs(x) - 35) * (27 / 17);
  const cableAt = {};   // x -> node index, per side
  for (const sz of [-6, 6]) {
    const chain = [];
    const xs = [-52, -43.5, -35];
    for (let x = -30; x <= 30; x += 5) xs.push(x);
    xs.push(35, 43.5, 52);
    for (const x of xs) {
      const n = N(x, cableY(x), sz, { invM: 0, fixed: true, ground: Math.abs(x) === 52 });
      chain.push(n);
      cableAt[x + ',' + sz] = n;
    }
    for (let i = 0; i < chain.length - 1; i++) M(chain[i], chain[i + 1], 'cable', 0.17);
    /* anchor blocks at both ends */
    box([-52, 35.5, sz], 4.5, 5, 3.5, MAT.concrete.col);
    box([52, 35.5, sz], 4.5, 5, 3.5, MAT.concrete.col);
  }
  /* suspenders */
  for (let x = -30; x <= 30; x += 5) {
    const ei = (x + 55) / 5;
    M(cableAt[x + ',-6'], topL[ei], 'susp', 0.09);
    M(cableAt[x + ',6'], topR[ei], 'susp', 0.09);
  }

  /* cable saddles: transfer main-cable tension into the tower legs */
  for (const sx of [-35, 35]) {
    for (const sz of [-6, 6]) {
      const legTop = towerLegs[sx][sx + ',' + (sz < 0 ? -7 : 7)][4];
      M(legTop, cableAt[sx + ',' + sz], 'steel', 0.3, { hide: true });
    }
  }

  /* abutments in the road cut */
  box([-53, 33.4, 0], 9, 3.2, 12.5, MAT.concrete.col);
  box([53, 33.4, 0], 9, 3.2, 12.5, MAT.concrete.col);

  /* vehicles */
  const vcols = [[0.92, 0.92, 0.94], [0.85, 0.22, 0.18], [0.16, 0.62, 0.62], [0.95, 0.75, 0.15],
    [0.75, 0.77, 0.8], [0.95, 0.5, 0.15], [0.25, 0.4, 0.85], [0.9, 0.86, 0.75], [0.3, 0.65, 0.35]];
  for (let i = 0; i < 9; i++) {
    B.vehicles.push({
      s: 6 + i * 12.4, lane: i % 2 === 0 ? -2.2 : 2.2,
      speed: 9 + (i * 3.7) % 6, col: vcols[i], phase: i * 1.7,
      alive: true, dir: i % 2 === 0 ? 1 : -1,
    });
  }

  return {
    kind: 'bridge', name: 'Canyon Suspension Bridge',
    nodes: B.nodes, members: B.members, blocks: B.blocks, vehicles: B.vehicles,
    spine, spineMembers, deckLen: 110,
  };
}

/* ============================================================
   2 — ROMAN STONE AQUEDUCT
   ============================================================ */
function buildAqueduct() {
  const B = maker();
  const { N, M, span, box, orient } = B;
  const piersX = [-35, -21, -7, 7, 21, 35];
  const found = [7, -4, -7.6, -7.6, -4, 7];      // pier bed heights along the corridor
  const levels = [9, 14, 19, 24, 29, 34, 39];
  const springY = [9, 19, 29];
  const R = 5.5;
  const CHAN_Y = 41.6;

  /* pier node stacks */
  const pierN = piersX.map((x, pi) => {
    const col = [];
    col.push(N(x, found[pi], 0, { invM: 0, fixed: true, ground: true }));
    for (const y of levels) col.push(N(x, y, 0, { invM: 1 / 5, brace: 900 }));
    const pierM = [];
    for (let j = 0; j < col.length - 1; j++) pierM.push(M(col[j], col[j + 1], 'masonry', 0.8, { hide: true }));
    /* pier body blocks (linked to their joint members for stress tinting) */
    for (let j = 1; j < col.length; j++) {
      const y0 = B.nodes[col[j - 1]].p[1], y1 = B.nodes[col[j]].p[1];
      if (y1 - y0 < 0.5) continue;
      const tint = 0.92 + 0.16 * (((pi * 7 + j * 13) % 10) / 10);
      box([x, (y0 + y1) / 2, 0], 3.4, y1 - y0, 4.4,
        [MAT.masonry.col[0] * tint, MAT.masonry.col[1] * tint, MAT.masonry.col[2] * tint]);
      B.blocks[B.blocks.length - 1].m = pierM[j - 1];
    }
    box([x, CHAN_Y - 1.4, 0], 4.2, 1.2, 5, MAT.masonry.col);
    return col;
  });
  const pierNode = (pi, y) => {
    const col = pierN[pi];
    for (let j = 1; j < col.length; j++) if (Math.abs(B.nodes[col[j]].p[1] - y) < 0.01) return col[j];
    return col[col.length - 1];
  };
  /* massive end abutments merging into the cliffs */
  box([-38, 25, 0], 5.5, 33, 6.5, [0.78, 0.72, 0.58]);
  box([38, 25, 0], 5.5, 33, 6.5, [0.78, 0.72, 0.58]);

  /* arch tiers */
  const bayC = [-28, -14, 0, 14, 28];
  const vousIdx = [];
  for (let t = 0; t < 3; t++) {
    const ys = springY[t];
    for (let bi = 0; bi < 5; bi++) {
      const xc = bayC[bi];
      const piL = piersX.indexOf(xc - 7), piR = piersX.indexOf(xc + 7);
      const ring = [];
      const NV = 11;
      const b0 = B.blocks.length;
      for (let v = 0; v < NV; v++) {
        const th = (12 + v * (156 / (NV - 1))) * Math.PI / 180;
        const px = xc - R * Math.cos(th), py = ys + R * Math.sin(th);
        const n = N(px, py, 0, { invM: 1 / 4.5, brace: 70 });
        ring.push(n);
        const tan = [Math.sin(th), Math.cos(th), 0];
        const tint = 0.9 + 0.2 * (((bi * 31 + t * 17 + v * 7) % 12) / 12);
        orient(n, tan, 3.6, 1.75, 1.55,
          [MAT.masonry.col[0] * tint, MAT.masonry.col[1] * tint, MAT.masonry.col[2] * tint]);
      }
      const ringM = [];
      for (let v = 0; v < NV - 1; v++) ringM.push(M(ring[v], ring[v + 1], 'masonry', 0.5, { hide: true }));
      /* skip chords: turn the ring into a rigid polygonal truss (bending stiffness) */
      for (let v = 0; v + 2 < NV; v++) M(ring[v], ring[v + 2], 'masonry', 0.4, { hide: true });
      for (let v = 0; v < NV; v++) B.blocks[b0 + v].m = ringM[Math.min(v, ringM.length - 1)];
      /* haunches into piers */
      const belowL = ys === springY[0] ? pierN[piL][0] : pierNode(piL, ys - 5);
      const belowR = ys === springY[0] ? pierN[piR][0] : pierNode(piR, ys - 5);
      M(ring[0], pierNode(piL, ys), 'masonry', 0.6, { hide: true });
      M(ring[NV - 1], pierNode(piR, ys), 'masonry', 0.6, { hide: true });
      M(ring[0], belowL, 'masonry', 0.5, { hide: true });
      M(ring[NV - 1], belowR, 'masonry', 0.5, { hide: true });
      vousIdx.push({ t, bi, ring });

      /* spandrel up to next tier */
      const crown = ring[5];
      if (t < 2) {
        const ny = springY[t + 1];
        const sn = N(xc, ny - 0.5, 0, { invM: 1 / 4, brace: 70 });
        M(crown, sn, 'masonry', 0.55, { hide: true });
        M(sn, pierNode(piL, ny), 'masonry', 0.5, { hide: true });
        M(sn, pierNode(piR, ny), 'masonry', 0.5, { hide: true });
      }
    }
  }

  /* top channel (specus) */
  const chanX = [-35, -28, -21, -14, -7, 0, 7, 14, 21, 28, 35];
  const chan = chanX.map(x => N(x, CHAN_Y, 0, { invM: 1 / 3, exposed: true, brace: 60 }));
  const chanSegs = [];
  for (let i = 0; i < chan.length - 1; i++) {
    const mi = M(chan[i], chan[i + 1], 'masonry', 0.5, { hide: true });
    chanSegs.push({ m: mi, a: chan[i], b: chan[i + 1], x: (chanX[i] + chanX[i + 1]) / 2 });
    /* trough: floor + two walls */
    span(chan[i], chan[i + 1], 3.8, 0.7, [0.72, 0.66, 0.54], 0, [0, -0.75]);
    span(chan[i], chan[i + 1], 0.55, 1.5, [0.76, 0.70, 0.58], 0, [-1.9, 0.1]);
    span(chan[i], chan[i + 1], 0.55, 1.5, [0.76, 0.70, 0.58], 0, [1.9, 0.1]);
    /* flowing water surface (hidden once this span breaches) */
    span(chan[i], chan[i + 1], 3.1, 0.22, MAT.water.col, 5, [0, -0.28]);
    B.blocks[B.blocks.length - 1].mHide = mi;
  }
  /* channel supports */
  for (let i = 0; i < chan.length; i++) {
    const x = chanX[i];
    const pi = piersX.indexOf(x);
    if (pi >= 0) M(pierNode(pi, 39), chan[i], 'masonry', 0.5, { hide: true });
  }
  for (const v of vousIdx) {
    if (v.t === 2) {
      const xc = bayC[v.bi];
      let ci = -1;
      for (let j = 0; j < chanX.length; j++) if (chanX[j] === xc) ci = j;
      M(v.ring[5], chan[ci], 'masonry', 0.5, { hide: true });
    }
  }

  return {
    kind: 'aqueduct', name: 'Roman Stone Aqueduct',
    nodes: B.nodes, members: B.members, blocks: B.blocks, vehicles: [],
    channel: { nodes: chan, segs: chanSegs },
  };
}

/* ============================================================
   3 — CANTILEVER CLIFF TOWER
   ============================================================ */
function buildTower() {
  const B = maker();
  const { N, M, span, box } = B;
  const CX = 50, BASE = 35, FH = 6, NF = 12;

  /* cliff tie-back anchors (embedded in the cut slope / plateau) */
  const anchors = [];
  for (const sz of [-1, 1]) {
    anchors.push(N(57, 42, 15 * sz, { invM: 0, fixed: true, ground: true }));
    anchors.push(N(62, 50, 19 * sz, { invM: 0, fixed: true, ground: true }));
  }

  const floors = [];
  for (let i = 0; i < NF; i++) {
    const y = BASE + FH * i;
    const c = 8 + 1.9 * i;
    const core = N(CX, y, 0, { invM: i === 0 ? 0 : 1 / 400, fixed: i === 0, ground: i === 0, brace: i === 0 ? 0 : 800 });
    const midL = N(CX - c / 2, y, -5, { invM: 1 / 400, exposed: true });
    const midR = N(CX - c / 2, y, 5, { invM: 1 / 400, exposed: true });
    const tipL = N(CX - c, y, -5.5, { invM: 1 / 400, exposed: true });
    const tipR = N(CX - c, y, 5.5, { invM: 1 / 400, exposed: true });
    const tipC = N(CX - c, y, 0, { invM: 1 / 400, exposed: true });
    floors.push({ core, midL, midR, tipL, tipR, tipC, y, c });

    /* slab frame */
    M(core, midL, 'steel', 0.34); M(core, midR, 'steel', 0.34);
    M(midL, midR, 'steel', 0.3);
    M(midL, tipL, 'steel', 0.32); M(midR, tipR, 'steel', 0.32);
    M(tipL, tipR, 'steel', 0.3);
    M(midL, tipC, 'steel', 0.22, { hide: true });
    M(midR, tipC, 'steel', 0.22, { hide: true });
    /* slab + glass bands */
    const lit = ((i * 37) % 10) / 10;
    const glow = lit > 0.25 ? 0.55 + 0.45 * lit : 0.1;
    span(core, tipC, 11.8, 0.7, [0.58, 0.59, 0.6], 0, [0, 0.35]);
    span(tipL, tipR, 11.6, 4.7, [1.0 * glow, 0.82 * glow, 0.5 * glow], 1, [0, 2.65]);
    span(midL, tipL, 0.5, 4.7, [0.9 * glow, 0.74 * glow, 0.46 * glow], 1, [0, 2.65]);
    span(midR, tipR, 0.5, 4.7, [0.9 * glow, 0.74 * glow, 0.46 * glow], 1, [0, 2.65]);
  }

  /* core column */
  for (let i = 0; i < NF - 1; i++) M(floors[i].core, floors[i + 1].core, 'concrete', 1.5, { sx: 3.4, sz: 3.4 });
  /* raking struts under each cantilever */
  for (let i = 0; i < NF - 1; i++) {
    M(floors[i].core, floors[i + 1].tipL, 'strut', 0.5);
    M(floors[i].core, floors[i + 1].tipR, 'strut', 0.5);
  }
  /* tension tie-backs into the cliff */
  const tb = [[11, 0], [10, 0], [7, 1]];
  for (const [fi, ai] of tb) {
    const f = floors[fi];
    M(f.tipL, anchors[ai * 2], 'cable', 0.15);
    M(f.tipR, anchors[ai * 2 + 1], 'cable', 0.15);
  }
  /* crown mast + beacon */
  const mast = N(CX, BASE + FH * NF + 7, 0, { invM: 1 / 4, brace: 200 });
  M(floors[NF - 1].core, mast, 'steel', 0.3);
  box([CX, BASE + FH * NF + 7.6, 0], 1.2, 1.2, 1.2, [1, 0.35, 0.25], 1);
  /* podium */
  box([CX, 33.6, 0], 15, 3.4, 15, MAT.concrete.col);
  box([CX, BASE + FH * NF + 1.2, 0], 4.4, 2.4, 4.4, MAT.concrete.col);

  return {
    kind: 'tower', name: 'Cantilever Cliff Tower',
    nodes: B.nodes, members: B.members, blocks: B.blocks, vehicles: [],
  };
}

export function buildStructure(kind) {
  if (kind === 'aqueduct') return buildAqueduct();
  if (kind === 'tower') return buildTower();
  return buildBridge();
}