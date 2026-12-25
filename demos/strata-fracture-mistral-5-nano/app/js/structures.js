// structures.js — builders for the three monumental structures.
// Each builder populates a World (duck-typed): addNode / addMember / addVisual /
// addVehicle, then calls world.finalizeBuild() and sets world.meta.

import * as M from './math.js';

const COL = {
  steel: [0.62, 0.64, 0.68],
  darkSteel: [0.28, 0.30, 0.34],
  terra: [0.72, 0.38, 0.25],
  asphalt: [0.13, 0.13, 0.15],
  concrete: [0.70, 0.68, 0.62],
  stone: [0.78, 0.72, 0.60],
  cable: [0.30, 0.32, 0.36],
  glass: [0.95, 0.75, 0.45],
  glassDark: [0.25, 0.35, 0.45],
};

function stoneTint() {
  const v = (Math.random() - 0.5) * 0.12;
  return [COL.stone[0] + v, COL.stone[1] + v, COL.stone[2] + v * 0.8];
}

// ---------------------------------------------------------------------------
// 1. Canyon Suspension Bridge — terracotta H-pylons, parabolic main cables,
//    suspender cables, triangulated under-deck truss, asphalt deck halves,
//    concrete abutments, and tiny glowing autonomous vehicles.
// ---------------------------------------------------------------------------
export function buildBridge(w) {
  const N = 18, x0 = -34, dx = 4, deckY = 30, botY = 27.2, zE = 3;
  const cableY = (x) => 32 + 28 * Math.pow(x / 34, 2);
  const stations = [];

  // H-pylons: two columns per side (z = ±3), levels 30/40/50/60, crossbeams.
  const towerNodes = {};
  for (const sx of [-1, 1]) {
    for (const z of [-3, 3]) {
      const levels = [30, 40, 50, 60];
      const idxs = levels.map((y, li) => w.addNode(sx * 34, y, z, li === 0 || li === levels.length - 1));
      towerNodes[`${sx}_${z}`] = idxs;
      for (let li = 0; li < levels.length - 1; li++) {
        w.addMember(idxs[li], idxs[li + 1], {
          type: 'box', sx: 1.4, sz: 1.4, color: COL.terra, mat: 'concrete',
          stiff: 0.94, yieldT: 0.03, yieldC: 0.07,
        });
      }
    }
    for (const [y, li] of [[50, 2], [60, 3]]) {
      w.addMember(towerNodes[`${sx}_-3`][li], towerNodes[`${sx}_3`][li], {
        type: 'box', sx: 0.9, sz: 0.9, color: COL.steel, mat: 'steel',
      });
    }
  }

  // Deck stations.
  for (let i = 0; i < N; i++) {
    const x = x0 + i * dx;
    const isEnd = i === 0 || i === N - 1;
    const lt = w.addNode(x, deckY, -zE, isEnd);
    const rt = w.addNode(x, deckY, zE, isEnd);
    const lb = w.addNode(x, botY, -zE, isEnd);
    const rb = w.addNode(x, botY, zE, isEnd);
    let cl, cr;
    if (i === 0) { cl = towerNodes['-1_-3'][3]; cr = towerNodes['-1_3'][3]; }
    else if (i === N - 1) { cl = towerNodes['1_-3'][3]; cr = towerNodes['1_3'][3]; }
    else { cl = w.addNode(x, cableY(x), -zE, false); cr = w.addNode(x, cableY(x), zE, false); }
    for (const n of [lt, rt, lb, rb]) w.nodes[n].station = i;
    stations.push({ x, lt, rt, lb, rb, cl, cr });
  }

  // Members between stations.
  for (let i = 0; i < N - 1; i++) {
    const s = stations[i], n = stations[i + 1];
    // deck halves (wide flat boxes = asphalt road surface)
    w.addMember(s.lt, n.lt, { type: 'box', sx: 3.0, sz: 0.35, off: [0, 0, -1.5], color: COL.asphalt, mat: 'steel', stiff: 0.95, yieldT: 0.04, yieldC: 0.06 });
    w.addMember(s.rt, n.rt, { type: 'box', sx: 3.0, sz: 0.35, off: [0, 0, 1.5], color: COL.asphalt, mat: 'steel', stiff: 0.95, yieldT: 0.04, yieldC: 0.06 });
    // bottom chords
    w.addMember(s.lb, n.lb, { type: 'box', sx: 0.45, sz: 0.45, color: COL.steel, mat: 'steel' });
    w.addMember(s.rb, n.rb, { type: 'box', sx: 0.45, sz: 0.45, color: COL.steel, mat: 'steel' });
    // truss diagonals (alternating)
    if (i % 2 === 0) {
      w.addMember(s.lt, n.lb, { type: 'box', sx: 0.28, sz: 0.28, color: COL.steel });
      w.addMember(s.rt, n.rb, { type: 'box', sx: 0.28, sz: 0.28, color: COL.steel });
      w.addMember(s.lb, n.rb, { type: 'box', sx: 0.22, sz: 0.22, color: COL.darkSteel });
    } else {
      w.addMember(s.lb, n.lt, { type: 'box', sx: 0.28, sz: 0.28, color: COL.steel });
      w.addMember(s.rb, n.rt, { type: 'box', sx: 0.28, sz: 0.28, color: COL.steel });
      w.addMember(s.rb, n.lb, { type: 'box', sx: 0.22, sz: 0.22, color: COL.darkSteel });
    }
    // main cables
    w.addMember(s.cl, n.cl, { type: 'cyl', sx: 0.16, sz: 0.16, color: COL.cable, mat: 'steel', stiff: 0.75, yieldT: 0.09, yieldC: 0.09 });
    w.addMember(s.cr, n.cr, { type: 'cyl', sx: 0.16, sz: 0.16, color: COL.cable, mat: 'steel', stiff: 0.75, yieldT: 0.09, yieldC: 0.09 });
    // suspender cables
    w.addMember(s.cl, s.lt, { type: 'cyl', sx: 0.07, sz: 0.07, color: COL.cable, stiff: 0.7, yieldT: 0.1, yieldC: 0.1 });
    w.addMember(s.cr, s.rt, { type: 'cyl', sx: 0.07, sz: 0.07, color: COL.cable, stiff: 0.7, yieldT: 0.1, yieldC: 0.1 });
  }
  // verticals + bottom lateral at each station
  for (const s of stations) {
    w.addMember(s.lt, s.lb, { type: 'box', sx: 0.3, sz: 0.3, color: COL.steel });
    w.addMember(s.rt, s.rb, { type: 'box', sx: 0.3, sz: 0.3, color: COL.steel });
    w.addMember(s.lb, s.rb, { type: 'box', sx: 0.25, sz: 0.25, color: COL.darkSteel });
  }

  // concrete abutment blocks (static visuals embedded in the cliff)
  for (const sx of [-1, 1]) {
    const mdl = [], nrm = [];
    M.beamMatrices([sx * 31, 24, 0], [sx * 31, 35, 0], 12, 10, [0, 0, 0], mdl, nrm);
    w.addVisual({ fixedModel: mdl, fixedNormal: nrm, color: COL.concrete });
  }

  // vehicles
  for (let k = 0; k < 4; k++) {
    w.addVehicle({
      x: -24 + k * 16, dir: k % 2 ? -1 : 1, speed: 5 + k * 1.3,
      lane: (k % 2 ? 1 : -1) * 1.2, state: 'drive',
      pos: [0, 0, 0], vel: [0, 0, 0], rot: 0, respawn: 0, basis: null,
    });
  }

  // station -> member map for vehicle danger detection
  const stationMembers = stations.map(() => []);
  for (let mi = 0; mi < w.members.length; mi++) {
    const m = w.members[mi];
    for (const ni of [m.a, m.b]) {
      const st = w.nodes[ni].station;
      if (st !== undefined && st !== null) stationMembers[st].push(mi);
    }
  }
  w.meta = { type: 'bridge', stations, stationMembers };
  w.finalizeBuild();
}

// ---------------------------------------------------------------------------
// 2. Roman Stone Aqueduct — two tiers of voussoir arches on travertine piers,
//    with a flowing water trough along the top. Piers are rigid ladder-frame
//    columns (two chains + rungs + diagonals); arches are paired voussoir
//    rings triangulated into rigid cells.
// ---------------------------------------------------------------------------
export function buildAqueduct(w) {
  const xs = [-30, -20, -10, 0, 10, 20, 30];
  const TH = 2.0;                   // pier x-thickness
  const HW = 1.6;                   // pier half-width in z (chains at z = ±HW)
  const troughY = 48, lowSpring = 32, upSpring = 40, R = 5;
  const piers = [];

  const pierNodeNear = (x, y, z) => {
    const pier = piers.find((p) => p.x === x);
    let best = null, bd = Infinity;
    for (const idx of pier.all) {
      const p = w.nodes[idx].p;
      if (Math.abs(p[2]) > 0.01 && Math.sign(p[2]) !== Math.sign(z)) continue;
      const d = Math.abs(p[1] - y);
      if (d < bd) { bd = d; best = idx; }
    }
    return best;
  };

  // rigid ladder-frame piers
  for (const x of xs) {
    const base = M.terrainHeight(x, 0) - 1;
    const levels = [base];
    let y = base;
    while (y < troughY - 5.5) { y += 5.5; levels.push(y); }
    levels.push(troughY);
    const chains = { '-1': [], '1': [] };
    for (const s of [-1, 1]) {
      const z = s * HW;
      chains[s] = levels.map((yy, i) => w.addNode(x, yy, z, i === 0));
      for (let i = 0; i < chains[s].length - 1; i++) {
        w.addMember(chains[s][i], chains[s][i + 1], {
          type: 'box', sx: HW, sz: TH, off: [0, 0, -s * HW * 0.5],
          color: stoneTint(), mat: 'stone', stiff: 0.93,
          yieldT: 0.028, yieldC: 0.12, gap: 0.04, grp: 'pier',
        });
        if (i + 2 < chains[s].length) {
          w.addMember(chains[s][i], chains[s][i + 2], {
            stiff: 0.9, render: false, mat: 'stone', yieldT: 0.05, yieldC: 0.12, grp: 'pierbrace',
          });
        }
      }
    }
    // rungs + both diagonals per cell: rigid 3D column
    for (let i = 0; i < levels.length; i++) {
      w.addMember(chains[-1][i], chains[1][i], { stiff: 0.9, render: false, mat: 'stone', yieldT: 0.05, yieldC: 0.12, grp: 'pierbrace' });
      if (i + 1 < levels.length) {
        w.addMember(chains[-1][i], chains[1][i + 1], { stiff: 0.9, render: false, mat: 'stone', yieldT: 0.05, yieldC: 0.12, grp: 'pierbrace' });
        w.addMember(chains[1][i], chains[-1][i + 1], { stiff: 0.9, render: false, mat: 'stone', yieldT: 0.05, yieldC: 0.12, grp: 'pierbrace' });
      }
    }
    // trough center node at pier top
    const top = levels.length - 1;
    const cTop = w.addNode(x, troughY, 0, false);
    const troughOpts = { type: 'box', sx: 0.6, sz: 0.6, color: COL.stone, mat: 'stone', stiff: 0.92, yieldT: 0.025, yieldC: 0.1, grp: 'trough' };
    w.addMember(chains[-1][top], cTop, troughOpts);
    w.addMember(chains[1][top], cTop, troughOpts);
    piers.push({
      x, levels,
      all: [...chains[-1], ...chains[1], cTop],
      topL: chains[-1][top], topR: chains[1][top], topC: cTop,
    });
  }

  // two tiers of arches; each arch is a pair of voussoir rings (z = ±1.0)
  // triangulated into rigid cells so the ring cannot buckle
  for (let k = 0; k < xs.length - 1; k++) {
    const xm = (xs[k] + xs[k + 1]) / 2;
    const tierRings = [];
    for (const spring of [lowSpring, upSpring]) {
      const J = 13;
      const rings = [[], []];
      for (let r = 0; r < 2; r++) {
        const z = r === 0 ? -1.0 : 1.0;
        for (let j = 0; j <= J; j++) {
          const th = Math.PI - (j * Math.PI) / J;
          rings[r].push(w.addNode(xm + R * Math.cos(th), spring + R * Math.sin(th), z, false));
        }
        for (let j = 0; j < J; j++) {
          w.addMember(rings[r][j], rings[r][j + 1], {
            type: 'box', sx: 1.4, sz: 1.4, color: stoneTint(), mat: 'stone',
            stiff: 0.92, yieldT: 0.028, yieldC: 0.12, gap: 0.05, grp: 'arch',
          });
          // hidden skip-2 bracing keeps the ring from flexing as a chain
          if (j + 2 <= J) {
            w.addMember(rings[r][j], rings[r][j + 2], {
              stiff: 0.9, render: false, mat: 'stone', yieldT: 0.05, yieldC: 0.12, grp: 'brace',
            });
          }
        }
        // springing joints tied into the piers
        w.addMember(rings[r][0], pierNodeNear(xs[k], spring, z), { type: 'box', sx: 0.8, sz: 0.8, color: COL.stone, mat: 'stone', stiff: 0.92, yieldT: 0.04, yieldC: 0.1, grp: 'stub' });
        w.addMember(rings[r][J], pierNodeNear(xs[k + 1], spring, z), { type: 'box', sx: 0.8, sz: 0.8, color: COL.stone, mat: 'stone', stiff: 0.92, yieldT: 0.04, yieldC: 0.1, grp: 'stub' });
      }
      for (let j = 0; j <= J; j++) {
        w.addMember(rings[0][j], rings[1][j], { type: 'box', sx: 0.5, sz: 0.5, color: stoneTint(), mat: 'stone', stiff: 0.9, yieldT: 0.03, yieldC: 0.1, grp: 'cross' });
        if (j < J) {
          // both diagonals triangulate each cell into a rigid tetrahedron
          w.addMember(rings[0][j], rings[1][j + 1], { type: 'box', sx: 0.4, sz: 0.4, color: stoneTint(), mat: 'stone', stiff: 0.9, yieldT: 0.03, yieldC: 0.1, grp: 'cross' });
          w.addMember(rings[1][j], rings[0][j + 1], { type: 'box', sx: 0.4, sz: 0.4, color: stoneTint(), mat: 'stone', stiff: 0.9, yieldT: 0.03, yieldC: 0.1, grp: 'cross' });
        }
      }
      tierRings.push(rings);
    }
    // spandrel posts between the two tiers: rigidify the arch wall against roll
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j <= 13; j++) {
        w.addMember(tierRings[0][r][j], tierRings[1][r][j], { type: 'box', sx: 0.8, sz: 0.8, color: stoneTint(), mat: 'stone', stiff: 0.92, yieldT: 0.028, yieldC: 0.12, grp: 'spandrel' });
      }
    }
  }

  // trough: longitudinal beams along the pier-top chains + flowing water strip
  for (let k = 0; k < piers.length - 1; k++) {
    const a = piers[k], b = piers[k + 1];
    w.addMember(a.topL, b.topL, { type: 'box', sx: 1.6, sz: 1.0, off: [0, 0, 0.8], color: COL.stone, mat: 'stone', stiff: 0.92, yieldT: 0.025, yieldC: 0.09, grp: 'trough' });
    w.addMember(a.topR, b.topR, { type: 'box', sx: 1.6, sz: 1.0, off: [0, 0, -0.8], color: COL.stone, mat: 'stone', stiff: 0.92, yieldT: 0.025, yieldC: 0.09, grp: 'trough' });
    w.addVisual({ a: a.topC, b: b.topC, off: [0, 0.75, 0], sx: 2.4, sz: 0.22, color: [0.2, 0.5, 0.65], matType: 1 });
  }

  w.meta = { type: 'aqueduct' };
  w.finalizeBuild();
}

// ---------------------------------------------------------------------------
// 3. Cantilever Cliff Tower — brutalist terraced floors cantilevered out over
//    the abyss, exoskeleton columns, diagonal braces, tie-back anchors, and
//    illuminated glass facades.
// ---------------------------------------------------------------------------
export function buildTower(w) {
  const floors = 10, y0 = 32, dy = 3.6, xBack = 40;
  const frontX = (k) => xBack - (8 + k * 3.4);
  const yOf = (k) => y0 + k * dy;
  const colNodes = { '-5': [], '5': [] };
  for (const z of [-5, 5]) colNodes[z].push(w.addNode(xBack, 30, z, true));

  const floorNodes = [];
  for (let k = 0; k < floors; k++) {
    const y = yOf(k), fx = frontX(k);
    const back = [], front = [];
    for (const z of [-5, 0, 5]) {
      let bn;
      if (z === 0) bn = w.addNode(xBack, y, 0, false);
      else { bn = w.addNode(xBack, y, z, false); colNodes[z].push(bn); }
      back.push(bn);
      front.push(w.addNode(fx, y, z, false));
    }
    floorNodes.push({ back, front, y, fx });
  }
  for (const z of [-5, 5]) colNodes[z].push(w.addNode(xBack, 68, z, false));

  // exoskeleton columns (share floor back-edge nodes)
  for (const z of [-5, 5]) {
    const arr = colNodes[z];
    for (let i = 0; i < arr.length - 1; i++) {
      w.addMember(arr[i], arr[i + 1], { type: 'box', sx: 0.9, sz: 0.9, color: COL.steel, mat: 'steel', stiff: 0.92 });
    }
  }
  // z-y plane diagonal bracing between the two columns (rigid exoskeleton)
  const colA = colNodes['-5'], colB = colNodes['5'];
  for (let i = 0; i < colA.length - 1; i++) {
    w.addMember(colA[i], colB[i + 1], { type: 'box', sx: 0.3, sz: 0.3, color: COL.darkSteel, stiff: 0.92 });
    w.addMember(colB[i], colA[i + 1], { type: 'box', sx: 0.3, sz: 0.3, color: COL.darkSteel, stiff: 0.92 });
  }

  for (let k = 0; k < floors; k++) {
    const F = floorNodes[k];
    const offs = [1.7, 0, -1.7];
    for (let zi = 0; zi < 3; zi++) {
      w.addMember(F.back[zi], F.front[zi], {
        type: 'box', sx: 3.4, sz: 0.7, off: [0, 0, offs[zi]], color: COL.concrete,
        mat: 'concrete', stiff: 0.93, yieldT: 0.03, yieldC: 0.07,
      });
    }
    for (const arr of [F.back, F.front]) {
      w.addMember(arr[0], arr[1], { type: 'box', sx: 0.4, sz: 0.4, color: COL.steel });
      w.addMember(arr[1], arr[2], { type: 'box', sx: 0.4, sz: 0.4, color: COL.steel });
    }
    // floor joist diagonals (triangulate the slab plane)
    w.addMember(F.back[0], F.front[1], { type: 'box', sx: 0.25, sz: 0.25, color: COL.darkSteel });
    w.addMember(F.back[1], F.front[2], { type: 'box', sx: 0.25, sz: 0.25, color: COL.darkSteel });
    w.addMember(F.back[0], F.front[2], { type: 'box', sx: 0.25, sz: 0.25, color: COL.darkSteel });
    w.addMember(F.back[2], F.front[0], { type: 'box', sx: 0.25, sz: 0.25, color: COL.darkSteel });
    // diagonal braces from the column below to the floor front edge
    for (const zi of [0, 2]) {
      const z = [-5, 0, 5][zi];
      w.addMember(colNodes[z][k], F.front[zi], { type: 'box', sx: 0.35, sz: 0.35, color: COL.steel, stiff: 0.9 });
    }
    // illuminated glass facade + interior light strip (attached visuals)
    w.addVisual({ a: F.front[0], b: F.front[2], off: [0, 1.7, 0], sx: 0.12, sz: 3.2, color: COL.glass, emissive: 1 });
    w.addVisual({ a: F.back[0], b: F.front[0], off: [0, 1.7, 0], sx: 0.12, sz: 3.2, color: [0.30, 0.38, 0.48] });
    w.addVisual({ a: F.back[2], b: F.front[2], off: [0, 1.7, 0], sx: 0.12, sz: 3.2, color: [0.30, 0.38, 0.48] });
    w.addVisual({ a: F.back[1], b: F.front[1], off: [0, -0.35, 0], sx: 1.2, sz: 0.08, color: [1.0, 0.85, 0.55], emissive: 1 });
    // facade mullions: vertical members between floor edges (resist roll)
    if (k < floors - 1) {
      const G = floorNodes[k + 1];
      for (let zi = 0; zi < 3; zi++) {
        w.addMember(F.front[zi], G.front[zi], { type: 'box', sx: 0.22, sz: 0.22, color: COL.darkSteel, stiff: 0.92 });
        w.addMember(F.back[zi], G.back[zi], { type: 'box', sx: 0.22, sz: 0.22, color: COL.darkSteel, stiff: 0.92 });
      }
    }
  }

  // tie-back anchors embedded in the plateau behind the tower
  const anchors = [];
  for (const z of [-8, 8]) anchors.push(w.addNode(46, 35.5, z, true));
  const topF = floorNodes[floors - 1], midF = floorNodes[5];
  for (const zi of [0, 2]) {
    const anchor = anchors[zi === 0 ? 0 : 1];
    w.addMember(topF.front[zi], anchor, { type: 'cyl', sx: 0.1, sz: 0.1, color: COL.cable, stiff: 0.7, yieldT: 0.09, yieldC: 0.09 });
    w.addMember(midF.front[zi], anchor, { type: 'cyl', sx: 0.1, sz: 0.1, color: COL.cable, stiff: 0.7, yieldT: 0.09, yieldC: 0.09 });
  }

  // brutalist podium block
  const podModel = [], podNorm = [];
  M.beamMatrices([xBack, 30, 0], [xBack, 38, 0], 16, 12, [0, 0, 0], podModel, podNorm);
  w.addVisual({ fixedModel: podModel, fixedNormal: podNorm, color: COL.concrete });

  w.meta = { type: 'tower' };
  w.finalizeBuild();
}
