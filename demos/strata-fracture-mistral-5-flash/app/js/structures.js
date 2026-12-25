/* STRATA FRACTURE — procedural monumental structures and member definitions. */

import { canyonHeight } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const MATERIALS = {
  steel: {
    id: 0, color: [0.36, 0.42, 0.48], capacity: 155, stiffness: 0.84,
    width: 0.22, depth: 0.22, render: 'cube', gap: 0,
  },
  stone: {
    id: 1, color: [0.73, 0.63, 0.48], capacity: 235, stiffness: 0.93,
    width: 0.8, depth: 0.8, render: 'cube', gap: 0.035,
  },
  asphalt: {
    id: 2, color: [0.095, 0.105, 0.12], capacity: 185, stiffness: 0.9,
    width: 4.8, depth: 0.25, render: 'cube', gap: 0,
  },
  glass: {
    id: 3, color: [0.18, 0.58, 0.70], capacity: 75, stiffness: 0.72,
    width: 0.08, depth: 0.08, render: 'glass', gap: 0,
  },
  cable: {
    id: 4, color: [0.15, 0.17, 0.20], capacity: 130, stiffness: 0.96,
    width: 0.1, depth: 0.1, render: 'cylinder', gap: 0,
  },
  concrete: {
    id: 5, color: [0.52, 0.50, 0.45], capacity: 300, stiffness: 0.9,
    width: 0.8, depth: 0.8, render: 'cube', gap: 0.015,
  },
  bronze: {
    id: 6, color: [0.56, 0.35, 0.15], capacity: 220, stiffness: 0.88,
    width: 0.3, depth: 0.3, render: 'cube', gap: 0,
  },
  emissive: {
    id: 7, color: [1.0, 0.62, 0.28], capacity: 45, stiffness: 0.8,
    width: 0.12, depth: 0.12, render: 'cube', gap: 0,
  },
  terracotta: {
    id: 8, color: [0.74, 0.34, 0.20], capacity: 280, stiffness: 0.92,
    width: 0.55, depth: 0.55, render: 'cube', gap: 0.02,
  },
  water: {
    id: 3, color: [0.16, 0.70, 0.88], capacity: 35, stiffness: 0.7,
    width: 3.4, depth: 0.1, render: 'glass', gap: 0,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function varyColor(base, random, amount = 0.12) {
  /* Vary brightness, not hue: independent per-channel jitter turns masonry
     into a pink/gray/tan mosaic. */
  const f = 1 + (random() * 2 - 1) * amount;
  const j = () => 1 + (random() * 2 - 1) * amount * 0.18;
  return [
    clamp(base[0] * f * j(), 0, 1),
    clamp(base[1] * f * j(), 0, 1),
    clamp(base[2] * f * j(), 0, 1),
  ];
}

class Builder {
  constructor(name, meta, seed = 1) {
    this.name = name;
    this.meta = meta;
    this.nodes = [];
    this.beams = [];
    this.vehicles = [];
    this.random = mulberry32(seed);
  }

  node(x, y, z, opts = {}) {
    const mass = opts.mass ?? 1;
    const pinned = !!opts.pinned;
    const side = opts.side ?? (x < -2 ? -1 : x > 2 ? 1 : 0);
    this.nodes.push({
      x, y, z,
      baseX: x, baseY: y, baseZ: z,
      px: x, py: y, pz: z,
      vx: 0, vy: 0, vz: 0,
      mass,
      invMass: pinned ? 0 : 1 / Math.max(0.05, mass),
      pinned,
      side,
      windFactor: opts.windFactor ?? 1,
      tag: opts.tag || '',
      beams: [],
      pairs: [],
    });
    return this.nodes.length - 1;
  }

  beam(a, b, opts = {}) {
    if (a === b) return -1;
    const A = this.nodes[a];
    const B = this.nodes[b];
    if (!A || !B) return -1;
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const dz = B.z - A.z;
    const rest = Math.hypot(dx, dy, dz);
    if (rest < 0.015) return -1;

    const materialName = opts.material || 'steel';
    const mat = MATERIALS[materialName] || MATERIALS.steel;
    const color = opts.color || varyColor(mat.color, this.random, opts.colorVariation ?? 0.07);
    const width = opts.width ?? mat.width;
    const depth = opts.depth ?? mat.depth;
    const capacity = opts.capacity ?? mat.capacity;

    this.beams.push({
      a, b,
      rest,
      baseRest: rest,
      stiffness: opts.stiffness ?? mat.stiffness,
      baseCapacity: capacity,
      capacity,
      material: materialName,
      materialId: mat.id,
      width,
      depth,
      gap: opts.gap ?? mat.gap ?? 0,
      color,
      render: opts.render ?? mat.render,
      tag: opts.tag || '',
      breakable: opts.breakable !== false,
      visualOnly: !!opts.visualOnly,
      noRender: !!opts.noRender,
      hidden: false,
      broken: false,
      stress: 0,
      stressSigned: 0,
      load: 0,
      signedLoad: 0,
      bendLoad: 0,
      overstress: 0,
      order: 0,
      emissive: opts.emissive ?? 0,
    });
    return this.beams.length - 1;
  }

  finalize() {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }
    const span = Math.max(0.001, maxY - minY);

    for (const beam of this.beams) {
      const A = this.nodes[beam.a];
      const B = this.nodes[beam.b];
      const avgY = (A.y + B.y) * 0.5;
      beam.order = clamp(0.72 * ((avgY - minY) / span) + this.random() * 0.035, 0, 0.78);
    }

    for (let i = 0; i < this.beams.length; i++) {
      const beam = this.beams[i];
      this.nodes[beam.a].beams.push(i);
      this.nodes[beam.b].beams.push(i);
    }

    for (let ni = 0; ni < this.nodes.length; ni++) {
      const node = this.nodes[ni];
      const list = node.beams;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const b1 = this.beams[list[i]];
          const b2 = this.beams[list[j]];
          const o1 = b1.a === ni ? b1.b : b1.a;
          const o2 = b2.a === ni ? b2.b : b2.a;
          const n1 = this.nodes[o1];
          const n2 = this.nodes[o2];
          let d1x = n1.x - node.x, d1y = n1.y - node.y, d1z = n1.z - node.z;
          let d2x = n2.x - node.x, d2y = n2.y - node.y, d2z = n2.z - node.z;
          const l1 = Math.hypot(d1x, d1y, d1z) || 1;
          const l2 = Math.hypot(d2x, d2y, d2z) || 1;
          d1x /= l1; d1y /= l1; d1z /= l1;
          d2x /= l2; d2y /= l2; d2z /= l2;
          const dot = clamp(d1x * d2x + d1y * d2y + d1z * d2z, -1, 1);
          node.pairs.push({ a: list[i], b: list[j], restAngle: Math.acos(dot) });
        }
      }
    }

    return {
      name: this.name,
      meta: this.meta,
      nodes: this.nodes,
      beams: this.beams,
      vehicles: this.vehicles,
    };
  }
}

/* ------------------------------------------------------------------ */
/* 1. Canyon Suspension Bridge                                        */
/* ------------------------------------------------------------------ */

function buildBridge() {
  const meta = {
    title: 'Canyon Suspension Bridge',
    subtitle: 'Canyon Suspension Bridge · live load observatory',
    camera: { target: [0, 12, 0], distance: 74, yaw: 0.15, pitch: 0.22 },
    kind: 'bridge',
    stressGain: 8.0,
    solver: { iterations: 12, substeps: 4 },
  };
  const b = new Builder('bridge', meta, 4211);

  const deckY = 14;
  const halfWidth = 2.4;
  const lowerY = 12.15;
  const towerX = 18;
  const towerTop = 34;
  const anchorX = 27;
  const x0 = -25;
  const x1 = 25;
  const stations = 21;
  const step = (x1 - x0) / (stations - 1);

  const deck = [];
  for (let i = 0; i < stations; i++) {
    const x = x0 + i * step;
    const left = b.node(x, deckY, -halfWidth, { tag: 'deck', windFactor: 2.8, mass: 1.15, side: Math.sign(x) });
    const center = b.node(x, deckY, 0, { tag: 'deck', windFactor: 3.0, mass: 1.35, side: Math.sign(x) });
    const right = b.node(x, deckY, halfWidth, { tag: 'deck', windFactor: 2.8, mass: 1.15, side: Math.sign(x) });
    const ll = b.node(x, lowerY, -halfWidth, { tag: 'truss', windFactor: 2.1, mass: 0.75, side: Math.sign(x) });
    const lr = b.node(x, lowerY, halfWidth, { tag: 'truss', windFactor: 2.1, mass: 0.75, side: Math.sign(x) });
    deck.push({ x, left, center, right, ll, lr });
  }

  for (let i = 0; i < stations - 1; i++) {
    const A = deck[i];
    const B = deck[i + 1];
    b.beam(A.center, B.center, {
      material: 'asphalt', width: 5.0, depth: 0.28, capacity: 210,
      stiffness: 0.91, tag: 'deck',
    });
    if (i % 2 === 0) {
      /* Glowing center-line dash; visual-only so it adds no solver load. */
      b.beam(A.center, B.center, {
        material: 'emissive', width: 0.16, depth: 0.42, capacity: 40,
        tag: 'laneMark', emissive: 1.5, visualOnly: true, breakable: false,
        color: [1.0, 0.84, 0.58],
      });
    }
    b.beam(A.left, B.left, {
      material: 'steel', width: 0.24, depth: 0.38, capacity: 165, tag: 'deckEdge',
      emissive: 0.45, color: [0.62, 0.45, 0.30],
    });
    b.beam(A.right, B.right, {
      material: 'steel', width: 0.24, depth: 0.38, capacity: 165, tag: 'deckEdge',
      emissive: 0.45, color: [0.62, 0.45, 0.30],
    });
    b.beam(A.ll, B.ll, { material: 'steel', width: 0.18, depth: 0.18, capacity: 135, tag: 'truss' });
    b.beam(A.lr, B.lr, { material: 'steel', width: 0.18, depth: 0.18, capacity: 135, tag: 'truss' });

    b.beam(A.left, A.ll, { material: 'steel', width: 0.15, depth: 0.15, capacity: 120, tag: 'truss' });
    b.beam(A.right, A.lr, { material: 'steel', width: 0.15, depth: 0.15, capacity: 120, tag: 'truss' });

    if (i % 2 === 0) {
      b.beam(A.left, B.ll, { material: 'steel', width: 0.13, depth: 0.13, capacity: 115, tag: 'truss' });
      b.beam(A.right, B.lr, { material: 'steel', width: 0.13, depth: 0.13, capacity: 115, tag: 'truss' });
    } else {
      b.beam(A.ll, B.left, { material: 'steel', width: 0.13, depth: 0.13, capacity: 115, tag: 'truss' });
      b.beam(A.lr, B.right, { material: 'steel', width: 0.13, depth: 0.13, capacity: 115, tag: 'truss' });
    }
    b.beam(A.ll, B.lr, { material: 'steel', width: 0.11, depth: 0.11, capacity: 95, tag: 'truss' });
    b.beam(A.lr, B.ll, { material: 'steel', width: 0.11, depth: 0.11, capacity: 95, tag: 'truss' });
  }

  for (const st of deck) {
    b.beam(st.left, st.right, { material: 'steel', width: 0.2, depth: 0.2, capacity: 145, tag: 'deckCross' });
    b.beam(st.ll, st.lr, { material: 'steel', width: 0.14, depth: 0.14, capacity: 110, tag: 'truss' });
    b.beam(st.left, st.center, { material: 'steel', width: 0.12, depth: 0.12, capacity: 105, tag: 'deckCross' });
    b.beam(st.center, st.right, { material: 'steel', width: 0.12, depth: 0.12, capacity: 105, tag: 'deckCross' });
  }

  /* Abutments and approach ramps */
  for (const end of [0, stations - 1]) {
    const st = deck[end];
    const sx = Math.sign(st.x);
    const zs = [-halfWidth, 0, halfWidth];
    const baseNodes = zs.map((z) => b.node(
      st.x,
      canyonHeight(st.x, z) - 0.4,
      z,
      { pinned: true, tag: 'abutmentBase', side: sx, mass: 3 },
    ));
    const topNodes = [st.left, st.center, st.right];

    for (let k = 0; k < 3; k++) {
      b.beam(baseNodes[k], topNodes[k], {
        material: 'concrete', width: 1.25, depth: 1.25, capacity: 420,
        stiffness: 0.96, tag: 'abutment',
      });
    }
    b.beam(baseNodes[0], baseNodes[1], { material: 'concrete', width: 0.7, depth: 0.7, capacity: 300, tag: 'abutment' });
    b.beam(baseNodes[1], baseNodes[2], { material: 'concrete', width: 0.7, depth: 0.7, capacity: 300, tag: 'abutment' });
    b.beam(topNodes[0], topNodes[1], { material: 'concrete', width: 0.55, depth: 0.55, capacity: 260, tag: 'abutment' });
    b.beam(topNodes[1], topNodes[2], { material: 'concrete', width: 0.55, depth: 0.55, capacity: 260, tag: 'abutment' });
    b.beam(baseNodes[0], topNodes[1], { material: 'concrete', width: 0.35, depth: 0.35, capacity: 220, tag: 'abutment' });
    b.beam(baseNodes[2], topNodes[1], { material: 'concrete', width: 0.35, depth: 0.35, capacity: 220, tag: 'abutment' });

    /* Tie the lower truss chord into the abutment so the deck ends cannot fold under. */
    b.beam(st.ll, baseNodes[0], {
      material: 'concrete', width: 0.7, depth: 0.7, capacity: 340, tag: 'abutment',
    });
    b.beam(st.lr, baseNodes[2], {
      material: 'concrete', width: 0.7, depth: 0.7, capacity: 340, tag: 'abutment',
    });
    b.beam(st.ll, topNodes[1], {
      material: 'steel', width: 0.18, depth: 0.18, capacity: 220, tag: 'abutmentBrace',
    });
    b.beam(st.lr, topNodes[1], {
      material: 'steel', width: 0.18, depth: 0.18, capacity: 220, tag: 'abutmentBrace',
    });

    const farX = st.x + sx * 9.5;
    const farNodes = zs.map((z) => b.node(
      farX,
      canyonHeight(farX, z) + 0.25,
      z,
      { pinned: true, tag: 'rampEnd', side: sx, mass: 3 },
    ));
    for (let k = 0; k < 3; k++) {
      b.beam(topNodes[k], farNodes[k], {
        material: 'asphalt',
        width: k === 1 ? 5.0 : 0.3,
        depth: 0.25,
        capacity: 230,
        stiffness: 0.9,
        tag: 'ramp',
      });
    }
    b.beam(farNodes[0], farNodes[2], { material: 'steel', width: 0.25, depth: 0.25, capacity: 180, tag: 'ramp' });
  }

  /* H-pylons */
  const towerLegs = new Map();
  const nodeAtY = (leg, y) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < leg.ys.length; i++) {
      const d = Math.abs(leg.ys[i] - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return leg.nodes[best];
  };

  for (const sx of [-1, 1]) {
    const x = sx * towerX;
    for (const zs of [-1, 1]) {
      const z = zs * 2.8;
      const baseY = canyonHeight(x, z);
      const ys = [];
      for (let y = baseY; y < towerTop; y += 2.5) ys.push(y);
      ys.push(deckY, towerTop);
      ys.sort((a, c) => a - c);
      const unique = [];
      for (const y of ys) {
        if (!unique.length || Math.abs(y - unique[unique.length - 1]) > 0.05) unique.push(y);
      }
      const nodes = unique.map((y, idx) => b.node(x, y, z, {
        pinned: idx === 0,
        tag: 'tower',
        windFactor: 1.15,
        mass: 1.7,
        side: sx,
      }));
      const leg = { nodes, ys: unique, x, z, baseY: unique[0], sx, zs };
      towerLegs.set(`${sx}|${zs}`, leg);
      for (let i = 0; i < nodes.length - 1; i++) {
        b.beam(nodes[i], nodes[i + 1], {
          material: 'terracotta', width: 0.62, depth: 0.62,
          capacity: 330, stiffness: 0.94, tag: 'tower',
        });
      }
    }

    const leftLeg = towerLegs.get(`${sx}|-1`);
    const rightLeg = towerLegs.get(`${sx}|1`);
    const crossYs = [leftLeg.baseY + 3.0, deckY, leftLeg.baseY + 12.0, leftLeg.baseY + 20.0, towerTop];
    for (const y of crossYs) {
      b.beam(nodeAtY(leftLeg, y), nodeAtY(rightLeg, y), {
        material: 'steel', width: 0.3, depth: 0.3, capacity: 240, tag: 'towerCross',
      });
    }
    for (let i = 0; i < crossYs.length - 1; i++) {
      const y1 = crossYs[i];
      const y2 = crossYs[i + 1];
      b.beam(nodeAtY(leftLeg, y1), nodeAtY(rightLeg, y2), {
        material: 'steel', width: 0.16, depth: 0.16, capacity: 190, tag: 'towerBrace',
      });
      b.beam(nodeAtY(rightLeg, y1), nodeAtY(leftLeg, y2), {
        material: 'steel', width: 0.16, depth: 0.16, capacity: 190, tag: 'towerBrace',
      });
    }
    b.beam(nodeAtY(leftLeg, towerTop), nodeAtY(rightLeg, towerTop), {
      material: 'terracotta', width: 0.5, depth: 0.5, capacity: 300, tag: 'towerCross',
    });

    const stationIdx = clamp(Math.round((x - x0) / step), 0, stations - 1);
    const st = deck[stationIdx];
    for (const zs of [-1, 1]) {
      const leg = towerLegs.get(`${sx}|${zs}`);
      const legNode = nodeAtY(leg, deckY);
      const deckNode = zs < 0 ? st.left : st.right;
      b.beam(legNode, deckNode, {
        material: 'steel', width: 0.24, depth: 0.24, capacity: 220, tag: 'towerDeck',
      });
      b.beam(nodeAtY(leg, deckY + 3.2), deckNode, {
        material: 'steel', width: 0.15, depth: 0.15, capacity: 170, tag: 'towerDeck',
      });
    }
  }

  /* Main cables, side spans and suspenders */
  const mainCableNodesBySide = new Map();
  for (const zs of [-1, 1]) {
    const zC = zs * 2.8;
    const leftAnchor = b.node(-anchorX, 10.8, zC, { pinned: true, tag: 'cableAnchor', side: -1, mass: 4 });
    const rightAnchor = b.node(anchorX, 10.8, zC, { pinned: true, tag: 'cableAnchor', side: 1, mass: 4 });

    for (const anchor of [leftAnchor, rightAnchor]) {
      const A = b.nodes[anchor];
      const base = b.node(A.x, canyonHeight(A.x, A.z) - 0.5, A.z, {
        pinned: true, tag: 'anchorBase', side: Math.sign(A.x), mass: 4,
      });
      b.beam(base, anchor, {
        material: 'concrete', width: 1.7, depth: 1.7, capacity: 520,
        stiffness: 0.98, tag: 'anchorBlock',
      });
      b.beam(base, b.node(A.x + Math.sign(A.x) * 2.4, A.y - 1.2, A.z, {
        pinned: true, tag: 'anchorRock', side: Math.sign(A.x), mass: 4,
      }), {
        material: 'stone', width: 1.4, depth: 1.4, capacity: 420, tag: 'anchorRock',
      });
    }

    const leftTop = nodeAtY(towerLegs.get(`-1|${zs}`), towerTop);
    const rightTop = nodeAtY(towerLegs.get(`1|${zs}`), towerTop);

    const buildSideSpan = (anchorNode, topNode) => {
      const A = b.nodes[anchorNode];
      const B = b.nodes[topNode];
      const count = 7;
      let prev = anchorNode;
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const x = lerp(A.x, B.x, t);
        const y = lerp(A.y, B.y, t) - 1.8 * Math.sin(Math.PI * t);
        const n = b.node(x, y, zC, {
          tag: 'mainCable', windFactor: 1.7, mass: 0.5, side: Math.sign(x),
        });
        b.beam(prev, n, {
          material: 'cable', width: 0.14, depth: 0.14, capacity: 175,
          stiffness: 0.97, tag: 'mainCable',
        });
        prev = n;
      }
      b.beam(prev, topNode, {
        material: 'cable', width: 0.14, depth: 0.14, capacity: 175,
        stiffness: 0.97, tag: 'mainCable',
      });
    };
    buildSideSpan(leftAnchor, leftTop);
    buildSideSpan(rightAnchor, rightTop);

    const mainNodes = [leftTop];
    const mainCount = 25;
    for (let i = 1; i < mainCount; i++) {
      const t = i / mainCount;
      const x = lerp(-towerX, towerX, t);
      const y = 17.5 + (towerTop - 17.5) * Math.pow(x / towerX, 2);
      const n = b.node(x, y, zC, {
        tag: 'mainCable', windFactor: 1.9, mass: 0.5, side: Math.sign(x),
      });
      b.beam(mainNodes[mainNodes.length - 1], n, {
        material: 'cable', width: 0.14, depth: 0.14, capacity: 175,
        stiffness: 0.97, tag: 'mainCable',
      });
      mainNodes.push(n);
    }
    b.beam(mainNodes[mainNodes.length - 1], rightTop, {
      material: 'cable', width: 0.14, depth: 0.14, capacity: 175,
      stiffness: 0.97, tag: 'mainCable',
    });
    mainNodes.push(rightTop);
    mainCableNodesBySide.set(zs, mainNodes);

    for (let i = 1; i < stations - 1; i++) {
      const st = deck[i];
      if (Math.abs(st.x) > towerX - 0.2) continue;
      let best = mainNodes[0];
      let bestD = Infinity;
      for (const idx of mainNodes) {
        const d = Math.abs(b.nodes[idx].x - st.x);
        if (d < bestD) { bestD = d; best = idx; }
      }
      const deckNode = zs < 0 ? st.left : st.right;
      b.beam(best, deckNode, {
        material: 'cable', width: 0.055, depth: 0.055, capacity: 95,
        stiffness: 0.95, tag: 'suspender',
      });
    }
  }

  /* Backstays balance the main-cable pull and keep the pylons upright. */
  for (const sx of [-1, 1]) {
    for (const zs of [-1, 1]) {
      const zC = zs * 2.8;
      const top = nodeAtY(towerLegs.get(`${sx}|${zs}`), towerTop);
      const backX = sx * 23.2;
      const anchor = b.node(backX, 10.6, zC, {
        pinned: true, tag: 'backstayAnchor', side: sx, mass: 4,
      });
      const base = b.node(backX, canyonHeight(backX, zC) - 0.5, zC, {
        pinned: true, tag: 'backstayBase', side: sx, mass: 4,
      });
      b.beam(base, anchor, {
        material: 'concrete', width: 1.5, depth: 1.5, capacity: 560,
        stiffness: 0.98, tag: 'backstayAnchor',
      });
      b.beam(top, anchor, {
        material: 'cable', width: 0.12, depth: 0.12, capacity: 320,
        stiffness: 0.97, tag: 'backstay',
      });
    }
  }

  /* Lateral cross-cables stop the two main-cable planes from scissoring. */
  const cableSideA = mainCableNodesBySide.get(-1) || [];
  const cableSideB = mainCableNodesBySide.get(1) || [];
  const nearestCableNode = (list, x) => {
    let best = list[0];
    let bestD = Infinity;
    for (const idx of list) {
      const d = Math.abs(b.nodes[idx].x - x);
      if (d < bestD) { bestD = d; best = idx; }
    }
    return best;
  };
  for (const x of [-14, -9, -4.5, 0, 4.5, 9, 14]) {
    if (!cableSideA.length || !cableSideB.length) break;
    const a = nearestCableNode(cableSideA, x);
    const c = nearestCableNode(cableSideB, x);
    b.beam(a, c, {
      material: 'cable', width: 0.06, depth: 0.06, capacity: 160,
      stiffness: 0.96, tag: 'cableCross',
    });
  }

  meta.vehiclePath = deck.map((d) => d.center);
  meta.deckEdges = {
    left: deck.map((d) => d.left),
    center: deck.map((d) => d.center),
    right: deck.map((d) => d.right),
  };
  meta.deckMinX = x0;
  meta.deckMaxX = x1;
  meta.deckY = deckY;
  meta.deckHalfWidth = halfWidth;

  const vehicleColors = [
    [0.35, 0.92, 1.0],
    [1.0, 0.64, 0.24],
    [0.70, 1.0, 0.88],
    [1.0, 0.38, 0.28],
    [0.72, 0.78, 1.0],
  ];
  for (let i = 0; i < 5; i++) {
    b.vehicles.push({
      s: -22 + i * 11,
      speed: 3.0 + (i % 3) * 0.9,
      dir: i % 2 === 0 ? 1 : -1,
      lane: i % 2 === 0 ? -1.15 : 1.15,
      color: vehicleColors[i],
      state: 'driving',
      x: 0, y: deckY, z: 0,
      vx: 0, vy: 0, vz: 0,
      quat: [0, 0, 0, 1],
      angVel: [0, 0, 0],
      life: 0,
      respawn: 0,
      phase: i * 1.7,
    });
  }

  return b.finalize();
}

/* ------------------------------------------------------------------ */
/* 2. Roman Stone Aqueduct                                            */
/* ------------------------------------------------------------------ */

function buildAqueduct() {
  const meta = {
    title: 'Roman Stone Aqueduct',
    subtitle: 'Roman Stone Aqueduct · travertine load study',
    camera: { target: [0, 12, 0], distance: 84, yaw: 0.15, pitch: 0.24 },
    kind: 'aqueduct',
    stressGain: 3.5,
    solver: { iterations: 18, substeps: 5 },
  };
  const b = new Builder('aqueduct', meta, 8803);

  const pierXs = [-28, -21, -14, -7, 0, 7, 14, 21, 28];
  const zRows = [-1.8, 1.8];
  /* Semicircular Roman arches: rise equals the half-span (2.75). */
  const lowerSpring = 9.0;
  const lowerCrown = 11.75;
  const upperSpring = 13.5;
  const upperCrown = 16.25;
  const troughY = 18.4;

  const pierMap = new Map();
  const pierData = [];

  const keyOf = (x, z, y) => `${x.toFixed(2)}|${z.toFixed(2)}|${y.toFixed(2)}`;

  for (const x of pierXs) {
    const rowNodes = [];
    for (const z of zRows) {
      const baseY = canyonHeight(x, z);
      const ys = [baseY];
      for (let y = Math.ceil(baseY / 2) * 2; y < troughY; y += 2) ys.push(y);
      ys.push(lowerSpring, (lowerSpring + upperSpring) * 0.5, upperSpring, troughY);
      ys.sort((a, c) => a - c);
      const unique = [];
      for (const y of ys) {
        if (y < baseY - 0.01 || y > troughY + 0.01) continue;
        if (!unique.length || Math.abs(y - unique[unique.length - 1]) > 0.05) unique.push(y);
      }
      const nodes = unique.map((y, idx) => b.node(x, y, z, {
        pinned: idx === 0,
        tag: 'pier',
        windFactor: 0.65,
        mass: 2.4,
        side: Math.sign(x),
      }));
      for (let i = 0; i < unique.length; i++) {
        pierMap.set(keyOf(x, z, unique[i]), nodes[i]);
      }
      for (let i = 0; i < nodes.length - 1; i++) {
        b.beam(nodes[i], nodes[i + 1], {
          material: 'stone', width: 1.45, depth: 1.45, gap: 0.02,
          capacity: 340, stiffness: 0.95, tag: 'pier',
        });
      }
      rowNodes.push({ z, nodes, ys: unique });
    }
    pierData.push({ x, rows: rowNodes });

    const left = rowNodes[0];
    const right = rowNodes[1];
    const crossYs = [lowerSpring, (lowerSpring + upperSpring) * 0.5, upperSpring, troughY];
    for (const y of crossYs) {
      const a = pierMap.get(keyOf(x, left.z, y));
      const c = pierMap.get(keyOf(x, right.z, y));
      if (a !== undefined && c !== undefined) {
        b.beam(a, c, {
          material: 'stone', width: 0.5, depth: 0.5, capacity: 260, tag: 'pierCross',
        });
      }
    }
    const baseA = pierMap.get(keyOf(x, left.z, left.ys[0]));
    const baseC = pierMap.get(keyOf(x, right.z, right.ys[0]));
    if (baseA !== undefined && baseC !== undefined) {
      b.beam(baseA, baseC, {
        material: 'stone', width: 1.9, depth: 1.9, capacity: 420, tag: 'foundation',
      });
    }
  }

  const getPierNode = (x, z, y) => {
    const exact = pierMap.get(keyOf(x, z, y));
    if (exact !== undefined) return exact;
    let best = null;
    let bestD = Infinity;
    for (const [key, idx] of pierMap.entries()) {
      const [kx, kz, ky] = key.split('|').map(Number);
      if (Math.abs(kx - x) < 0.01 && Math.abs(kz - z) < 0.01) {
        const d = Math.abs(ky - y);
        if (d < bestD) { bestD = d; best = idx; }
      }
    }
    return best;
  };

  /* Two tiers of voussoir arches */
  const allArchRows = [];
  for (let bay = 0; bay < pierXs.length - 1; bay++) {
    const xA = pierXs[bay];
    const xB = pierXs[bay + 1];
    const mid = (xA + xB) * 0.5;
    const halfSpan = (xB - xA) * 0.5 - 0.75;
    const archRows = new Map();

    for (const z of zRows) {
      const buildArch = (springY, crownY, tag) => {
        const rise = crownY - springY;
        const count = 9;
        const nodes = [];
        for (let i = 0; i < count; i++) {
          const t = (i / (count - 1)) * Math.PI;
          const x = mid - halfSpan * Math.cos(t);
          const y = springY + rise * Math.sin(t);
          nodes.push(b.node(x, y, z, {
            tag, windFactor: 0.5, mass: 1.4, side: Math.sign(x),
          }));
        }
        for (let i = 0; i < nodes.length - 1; i++) {
          b.beam(nodes[i], nodes[i + 1], {
            material: 'stone', width: 0.88, depth: 1.18, gap: 0.03,
            capacity: 300, stiffness: 0.96, tag,
          });
        }
        const springA = getPierNode(xA, z, springY);
        const springB = getPierNode(xB, z, springY);
        if (springA !== null && springA !== undefined) {
          b.beam(springA, nodes[0], {
            material: 'stone', width: 0.72, depth: 1.05, capacity: 280, tag: 'archSpring',
          });
          const braceA = getPierNode(xA, z, springY + 2.2);
          if (braceA !== null && braceA !== undefined) {
            b.beam(nodes[0], braceA, {
              material: 'stone', width: 0.4, depth: 0.72, capacity: 250, tag: 'archSpringBrace',
            });
          }
        }
        if (springB !== null && springB !== undefined) {
          b.beam(nodes[nodes.length - 1], springB, {
            material: 'stone', width: 0.72, depth: 1.05, capacity: 280, tag: 'archSpring',
          });
          const braceB = getPierNode(xB, z, springY + 2.2);
          if (braceB !== null && braceB !== undefined) {
            b.beam(nodes[nodes.length - 1], braceB, {
              material: 'stone', width: 0.4, depth: 0.72, capacity: 250, tag: 'archSpringBrace',
            });
          }
        }
        return nodes;
      };

      const lower = buildArch(lowerSpring, lowerCrown, 'archLower');
      const upper = buildArch(upperSpring, upperCrown, 'archUpper');

      const spandrelIdx = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (const idx of spandrelIdx) {
        /* Load path between the tiers; hidden behind the solid spandrel
           masonry planks (noRender keeps the tuned physics, drops the stick). */
        b.beam(lower[idx], upper[idx], {
          material: 'stone', width: 0.3, depth: 0.66, capacity: 250, tag: 'spandrel',
          noRender: true,
        });
      }

      const topIdx = [0, 2, 4, 6, 8];
      const topNodes = topIdx.map((idx) => b.node(
        b.nodes[upper[idx]].x,
        troughY,
        z,
        { tag: 'spandrelTop', windFactor: 0.4, mass: 1.2, side: Math.sign(b.nodes[upper[idx]].x) },
      ));
      for (let i = 0; i < topIdx.length; i++) {
        b.beam(upper[topIdx[i]], topNodes[i], {
          material: 'stone', width: 0.28, depth: 0.6, capacity: 250, tag: 'spandrelTop',
          noRender: true,
        });
      }
      for (let i = 0; i < topNodes.length - 1; i++) {
        b.beam(topNodes[i], topNodes[i + 1], {
          material: 'stone', width: 0.3, depth: 0.5, capacity: 240, tag: 'spandrelChord',
        });
      }

      /* Solid spandrel and attic masonry: visual-only planks tiling the bands
         between the arch rings and the trough so the arcade reads as solid
         travertine. The tuned physics posts stay untouched underneath, and
         the planks hide automatically once the surrounding voussoirs tear
         away (follow-node mechanism in main.js). */
      const plank = (cx, y0, y1, z, widthX) => {
        const a = b.node(cx, y0, z, { pinned: true, tag: 'spandrelWall', side: Math.sign(cx) });
        const c = b.node(cx, y1, z, { pinned: true, tag: 'spandrelWall', side: Math.sign(cx) });
        b.beam(a, c, {
          material: 'stone', width: 1.1, depth: Math.max(0.2, widthX),
          capacity: 40, tag: 'spandrelWall', visualOnly: true, breakable: false,
          colorVariation: 0.04, gap: 0,
        });
      };
      for (let k = 0; k < lower.length - 1; k++) {
        const x0 = b.nodes[lower[k]].x;
        const x1 = b.nodes[lower[k + 1]].x;
        const yLow = (b.nodes[lower[k]].y + b.nodes[lower[k + 1]].y) * 0.5;
        /* Flat top at the upper springing line keeps the upper arcade openings clear. */
        plank((x0 + x1) * 0.5, yLow, upperSpring, z, Math.abs(x1 - x0));
      }
      for (let i = 0; i < topNodes.length - 1; i++) {
        const x0 = b.nodes[topNodes[i]].x;
        const x1 = b.nodes[topNodes[i + 1]].x;
        const yLow = (b.nodes[upper[topIdx[i]]].y + b.nodes[upper[topIdx[i + 1]]].y) * 0.5;
        plank((x0 + x1) * 0.5, yLow, troughY, z, Math.abs(x1 - x0));
      }

      archRows.set(z, { lower, upper, topNodes });
      allArchRows.push({ z, topNodes });
    }

    const rowA = archRows.get(zRows[0]);
    const rowB = archRows.get(zRows[1]);
    for (let idx = 0; idx <= 8; idx++) {
      const width = idx === 4 ? 0.5 : 0.3;
      b.beam(rowA.lower[idx], rowB.lower[idx], {
        material: 'stone', width, depth: width, capacity: 250, tag: 'archCross',
      });
      b.beam(rowA.upper[idx], rowB.upper[idx], {
        material: 'stone', width, depth: width, capacity: 250, tag: 'archCross',
      });
    }
    for (let i = 0; i < rowA.topNodes.length; i++) {
      b.beam(rowA.topNodes[i], rowB.topNodes[i], {
        material: 'stone', width: 0.34, depth: 0.34, capacity: 240, tag: 'archCross',
      });
    }
  }

  /* Top water trough */
  const troughStations = [];
  const troughCount = 17;
  for (let i = 0; i < troughCount; i++) {
    const x = lerp(-28, 28, i / (troughCount - 1));
    const left = b.node(x, troughY, -2.2, { tag: 'channel', windFactor: 0.4, mass: 1.8, side: Math.sign(x) });
    const center = b.node(x, troughY, 0, { tag: 'channel', windFactor: 0.4, mass: 2.0, side: Math.sign(x) });
    const right = b.node(x, troughY, 2.2, { tag: 'channel', windFactor: 0.4, mass: 1.8, side: Math.sign(x) });
    const water = b.node(x, troughY + 0.55, 0, { pinned: true, tag: 'channelWater', side: Math.sign(x) });
    troughStations.push({ x, left, center, right, water });
  }

  /* Tie the arcade top chords into the water trough. */
  for (const row of allArchRows) {
    for (const topNode of row.topNodes) {
      const x = b.nodes[topNode].x;
      let nearest = troughStations[0];
      let bestD = Infinity;
      for (const st of troughStations) {
        const d = Math.abs(st.x - x);
        if (d < bestD) { bestD = d; nearest = st; }
      }
      const sideNode = row.z < 0 ? nearest.left : nearest.right;
      b.beam(topNode, sideNode, {
        material: 'stone', width: 0.3, depth: 0.3, capacity: 250, tag: 'troughTie',
      });
    }
  }

  for (let i = 0; i < troughStations.length - 1; i++) {
    const A = troughStations[i];
    const C = troughStations[i + 1];
    b.beam(A.center, C.center, {
      material: 'stone', width: 4.6, depth: 0.36, capacity: 280, tag: 'channel',
    });
    b.beam(A.left, C.left, {
      material: 'stone', width: 0.36, depth: 1.3, capacity: 250, tag: 'channelWall',
    });
    b.beam(A.right, C.right, {
      material: 'stone', width: 0.36, depth: 1.3, capacity: 250, tag: 'channelWall',
    });
    b.beam(A.water, C.water, {
      material: 'water', width: 3.6, depth: 0.1, capacity: 30,
      tag: 'channelWater', render: 'glass', emissive: 0.35, visualOnly: true, breakable: false,
    });
  }
  for (const st of troughStations) {
    b.beam(st.left, st.right, {
      material: 'stone', width: 0.26, depth: 0.26, capacity: 220, tag: 'channelCross',
    });
    b.beam(st.left, st.center, {
      material: 'stone', width: 0.2, depth: 0.2, capacity: 200, tag: 'channelCross',
    });
    b.beam(st.center, st.right, {
      material: 'stone', width: 0.2, depth: 0.2, capacity: 200, tag: 'channelCross',
    });
  }

  for (const pier of pierData) {
    const st = troughStations.reduce((best, cur) => (
      Math.abs(cur.x - pier.x) < Math.abs(best.x - pier.x) ? cur : best
    ), troughStations[0]);
    for (const row of pier.rows) {
      const top = pierMap.get(keyOf(pier.x, row.z, troughY));
      if (top === undefined) continue;
      const sideNode = row.z < 0 ? st.left : st.right;
      b.beam(top, sideNode, {
        material: 'stone', width: 0.42, depth: 0.42, capacity: 260, tag: 'troughSupport',
      });
      b.beam(top, st.center, {
        material: 'stone', width: 0.3, depth: 0.3, capacity: 230, tag: 'troughSupport',
      });
    }
  }

  /* Cliff abutments at both ends */
  for (const sx of [-1, 1]) {
    const x = sx * 28;
    const st = troughStations[sx < 0 ? 0 : troughStations.length - 1];
    const anchorX = sx * 35;
    for (const z of [-2.2, 0, 2.2]) {
      const base = b.node(anchorX, canyonHeight(anchorX, z) - 0.4, z, {
        pinned: true, tag: 'abutmentBase', side: sx, mass: 4,
      });
      const top = b.node(anchorX, troughY, z, { pinned: true, tag: 'abutmentTop', side: sx, mass: 4 });
      b.beam(base, top, {
        material: 'concrete', width: 2.0, depth: 2.0, capacity: 620,
        stiffness: 0.98, tag: 'abutment',
      });
      const troughNode = z < 0 ? st.left : z > 0 ? st.right : st.center;
      b.beam(top, troughNode, {
        material: 'concrete', width: 1.0, depth: 1.0, capacity: 420, tag: 'abutment',
      });
    }
  }

  /* Slim the bracing so the travertine arches read cleanly instead of
     turning into a lattice. Render-only: capacity, stiffness and rest
     lengths are untouched, so the solver behaves exactly as tuned. The
     braces keep a stone tone so no steel shows in the Roman structure. */
  const BRACE_WIDTH = {
    pierCross: 0.2, archSpringBrace: 0.14,
    spandrelTop: 0.12, spandrelChord: 0.14, archCross: 0.13,
    troughTie: 0.11,
  };
  for (const beam of b.beams) {
    const w = BRACE_WIDTH[beam.tag];
    if (w === undefined) continue;
    beam.width = w;
    beam.depth = w;
    beam.gap = 0;
    beam.color = [0.50, 0.44, 0.36];
  }

  meta.channelY = troughY + 0.55;
  meta.channelMinX = -28;
  meta.channelMaxX = 28;
  meta.channelZ = 0;
  meta.troughY = troughY;

  return b.finalize();
}

/* ------------------------------------------------------------------ */
/* 3. Cantilever Cliff Tower                                          */
/* ------------------------------------------------------------------ */

function buildTower() {
  const meta = {
    title: 'Cantilever Cliff Tower',
    subtitle: 'Cantilever Cliff Tower · tension tie-back study',
    camera: { target: [8, 22, 0], distance: 90, yaw: -0.62, pitch: 0.10 },
    kind: 'tower',
    stressGain: 8.0,
    solver: { iterations: 12, substeps: 4 },
  };
  const b = new Builder('tower', meta, 15551);

  const coreX0 = 16;
  const coreX1 = 24;
  const coreZ = 3;
  const topY = 58;
  const corners = [
    [coreX0, -coreZ],
    [coreX1, -coreZ],
    [coreX1, coreZ],
    [coreX0, coreZ],
  ];
  const groundY = Math.max(...corners.map(([x, z]) => canyonHeight(x, z))) + 0.15;
  const floorLevels = [18, 26, 34, 42, 50];
  const floorLengths = [10, 16, 22, 18, 12];
  const levels = [];
  for (let y = groundY; y <= topY; y += 4) levels.push(y);
  levels.push(...floorLevels, topY);
  levels.sort((a, c) => a - c);
  const uniqueLevels = [];
  for (const y of levels) {
    if (y < groundY - 0.01 || y > topY + 0.01) continue;
    if (!uniqueLevels.length || Math.abs(y - uniqueLevels[uniqueLevels.length - 1]) > 0.05) {
      uniqueLevels.push(y);
    }
  }
  levels.length = 0;
  levels.push(...uniqueLevels);

  const coreNodes = corners.map(() => []);
  for (let ci = 0; ci < corners.length; ci++) {
    const [x, z] = corners[ci];
    const ground = b.node(x, canyonHeight(x, z) - 0.4, z, {
      pinned: true, tag: 'foundation', side: 1, mass: 5,
    });
    const base = b.node(x, groundY, z, { pinned: true, tag: 'coreBase', side: 1, mass: 5 });
    b.beam(ground, base, {
      material: 'concrete', width: 1.3, depth: 1.3, capacity: 700,
      stiffness: 0.99, tag: 'foundation',
    });
    for (const y of levels) {
      coreNodes[ci].push(b.node(x, y, z, {
        pinned: y === groundY,
        tag: 'core',
        windFactor: 1.0,
        mass: 2.2,
        side: 1,
      }));
    }
  }

  const coreNodeAt = (ci, y) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < levels.length; i++) {
      const d = Math.abs(levels[i] - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return coreNodes[ci][best];
  };

  for (let ci = 0; ci < corners.length; ci++) {
    for (let li = 0; li < levels.length - 1; li++) {
      b.beam(coreNodes[ci][li], coreNodes[ci][li + 1], {
        material: 'steel', width: 0.5, depth: 0.5, capacity: 380,
        stiffness: 0.93, tag: 'core',
      });
    }
  }

  for (let li = 0; li < levels.length; li++) {
    for (let ci = 0; ci < corners.length; ci++) {
      const next = (ci + 1) % corners.length;
      b.beam(coreNodes[ci][li], coreNodes[next][li], {
        material: 'steel', width: 0.22, depth: 0.22, capacity: 260, tag: 'coreRing',
      });
    }
  }

  for (let li = 0; li < levels.length - 1; li++) {
    for (let ci = 0; ci < corners.length; ci++) {
      const next = (ci + 1) % corners.length;
      b.beam(coreNodes[ci][li], coreNodes[next][li + 1], {
        material: 'steel', width: 0.13, depth: 0.13, capacity: 210, tag: 'coreBrace',
      });
      b.beam(coreNodes[next][li], coreNodes[ci][li + 1], {
        material: 'steel', width: 0.13, depth: 0.13, capacity: 210, tag: 'coreBrace',
      });
    }
  }

  /* Tie-back anchors bolted into the twin rock crags behind the tower (the
     crags are procedural terrain spires). Every anchor node is pinned, so the
     old load-bearing pylon stubs are replaced by compact stone anchor blocks
     that read as plates keyed into the rock face. */
  const anchorPylons = new Map();
  for (const anchorZ of [-9.5, 9.5]) {
    const anchors = [];
    for (const y of floorLevels) {
      const anchorY = y - 5;
      const anchor = b.node(36, anchorY, anchorZ, {
        pinned: true, tag: 'tieAnchor', side: 1, mass: 6,
      });
      b.beam(anchor, b.node(37.4, anchorY, anchorZ, {
        pinned: true, tag: 'anchorRock', side: 1, mass: 6,
      }), {
        material: 'stone', width: 1.5, depth: 1.5, capacity: 600,
        tag: 'anchorRock', gap: 0.02, color: [0.42, 0.38, 0.32],
      });
      anchors.push(anchor);
    }
    anchorPylons.set(anchorZ, anchors);
  }

  for (let fi = 0; fi < floorLevels.length; fi++) {
    const y = floorLevels[fi];
    const length = floorLengths[fi];
    const tipX = coreX0 - length;
    const xs = [tipX, tipX + length * 0.34, tipX + length * 0.67, coreX0];
    const stations = xs.map((x) => ({
      x,
      left: b.node(x, y, -4, { tag: 'floor', windFactor: 2.2, mass: 1.2, side: 1 }),
      center: b.node(x, y, 0, { tag: 'floor', windFactor: 2.4, mass: 1.4, side: 1 }),
      right: b.node(x, y, 4, { tag: 'floor', windFactor: 2.2, mass: 1.2, side: 1 }),
    }));

    for (let si = 0; si < stations.length - 1; si++) {
      const A = stations[si];
      const C = stations[si + 1];
      b.beam(A.left, C.left, {
        material: 'steel', width: 0.3, depth: 0.62, capacity: 220, tag: 'floor',
        color: [0.30, 0.33, 0.37],
      });
      b.beam(A.right, C.right, {
        material: 'steel', width: 0.3, depth: 0.62, capacity: 220, tag: 'floor',
        color: [0.30, 0.33, 0.37],
      });
      b.beam(A.center, C.center, {
        material: 'concrete', width: 8.0, depth: 0.34, capacity: 240, tag: 'floorSlab',
      });
      b.beam(A.left, C.right, {
        material: 'steel', width: 0.1, depth: 0.1, capacity: 150, tag: 'floorBrace',
      });
      b.beam(A.right, C.left, {
        material: 'steel', width: 0.1, depth: 0.1, capacity: 150, tag: 'floorBrace',
      });
    }
    for (const st of stations) {
      b.beam(st.left, st.right, {
        material: 'steel', width: 0.18, depth: 0.18, capacity: 190, tag: 'floorCross',
      });
      b.beam(st.left, st.center, {
        material: 'steel', width: 0.12, depth: 0.12, capacity: 160, tag: 'floorCross',
      });
      b.beam(st.center, st.right, {
        material: 'steel', width: 0.12, depth: 0.12, capacity: 160, tag: 'floorCross',
      });
    }

    const coreEdge = stations[stations.length - 1];
    for (const z of [-4, 0, 4]) {
      const floorNode = z < 0 ? coreEdge.left : z > 0 ? coreEdge.right : coreEdge.center;
      const coreA = coreNodeAt(0, y);
      const coreB = coreNodeAt(3, y);
      b.beam(floorNode, z <= 0 ? coreA : coreB, {
        material: 'steel', width: 0.2, depth: 0.2, capacity: 230, tag: 'floorCore',
      });
      if (z === 0) {
        b.beam(floorNode, coreB, {
          material: 'steel', width: 0.16, depth: 0.16, capacity: 200, tag: 'floorCore',
        });
      }
    }

    /* Glass balustrades and illuminated underside strips */
    for (const z of [-4, 4]) {
      const railNodes = stations.map((st) => b.node(st.x, y + 1.25, z, {
        tag: 'rail', windFactor: 2.6, mass: 0.4, side: 1,
      }));
      for (let si = 0; si < stations.length; si++) {
        const floorNode = z < 0 ? stations[si].left : stations[si].right;
        b.beam(floorNode, railNodes[si], {
          material: 'steel', width: 0.08, depth: 0.08, capacity: 190,
          stiffness: 0.9, tag: 'railPost',
        });
      }
      for (let si = 0; si < stations.length - 1; si++) {
        b.beam(railNodes[si], railNodes[si + 1], {
          material: 'steel', width: 0.08, depth: 0.08, capacity: 130, tag: 'rail',
          emissive: 1.15, color: [1.0, 0.70, 0.38],
        });
        const floorA = z < 0 ? stations[si].left : stations[si].right;
        const floorB = z < 0 ? stations[si + 1].left : stations[si + 1].right;
        b.beam(railNodes[si], floorB, {
          material: 'steel', width: 0.055, depth: 0.055, capacity: 140, tag: 'railBrace',
        });
        b.beam(railNodes[si + 1], floorA, {
          material: 'steel', width: 0.055, depth: 0.055, capacity: 140, tag: 'railBrace',
        });
        const panelA = b.node(stations[si].x, y + 0.62, z, {
          pinned: true, tag: 'glassPanel', side: 1,
        });
        const panelB = b.node(stations[si + 1].x, y + 0.62, z, {
          pinned: true, tag: 'glassPanel', side: 1,
        });
        b.beam(panelA, panelB, {
          material: 'glass', width: 0.06, depth: 1.12, capacity: 45,
          tag: 'glassPanel', render: 'glass', visualOnly: true, breakable: false,
          emissive: 0.3,
        });
      }
    }

    for (let si = 0; si < stations.length - 1; si++) {
      const A = stations[si];
      const C = stations[si + 1];
      for (const z of [-2, 2]) {
        const a = b.node(A.x, y - 0.24, z, { pinned: true, tag: 'light', side: 1 });
        const c = b.node(C.x, y - 0.24, z, { pinned: true, tag: 'light', side: 1 });
        b.beam(a, c, {
          material: 'emissive', width: 0.1, depth: 0.1, capacity: 40,
          tag: 'light', emissive: 2.2, visualOnly: true, breakable: false,
          color: [1.0, 0.58, 0.24],
        });
      }
    }

    /* Direct diagonal struts from the cantilever tips back into the core. */
    for (const z of [-3, 0, 3]) {
      const floorNode = z < 0 ? stations[0].left : z > 0 ? stations[0].right : stations[0].center;
      const coreA = coreNodeAt(0, y - 8);
      const coreB = coreNodeAt(3, y - 8);
      b.beam(floorNode, z <= 0 ? coreA : coreB, {
        material: 'steel', width: 0.3, depth: 0.3, capacity: 340, tag: 'strut',
      });
      if (z === 0) {
        b.beam(floorNode, coreB, {
          material: 'steel', width: 0.24, depth: 0.24, capacity: 300, tag: 'strut',
        });
      }
    }
    for (const si of [1, 2]) {
      const st = stations[si];
      for (const z of [-4, 4]) {
        const floorNode = z < 0 ? st.left : st.right;
        const coreNode = coreNodeAt(z < 0 ? 0 : 3, y - 6);
        b.beam(floorNode, coreNode, {
          material: 'steel', width: 0.18, depth: 0.18, capacity: 250, tag: 'floorStrut',
        });
      }
    }

    /* Tension tie-backs into the rock crag anchors */
    for (const z of [-4, 4]) {
      const anchorZ = z < 0 ? -9.5 : 9.5;
      const tipNode = z < 0 ? stations[0].left : stations[0].right;
      const anchor = anchorPylons.get(anchorZ)[fi];
      b.beam(tipNode, anchor, {
        material: 'cable', width: 0.13, depth: 0.13, capacity: 260,
        stiffness: 0.97, tag: 'tieback',
      });
    }
  }

  /* Glass curtain walls and interior light lines */
  for (let li = 0; li < levels.length - 1; li++) {
    const y0 = levels[li];
    const y1 = levels[li + 1];
    const midY = (y0 + y1) * 0.5;
    const panelH = Math.max(0.5, y1 - y0 - 0.5);

    const leftA = b.node(coreX0 - 0.12, midY, -coreZ + 0.2, { pinned: true, tag: 'facadeGlass', side: 1 });
    const leftB = b.node(coreX0 - 0.12, midY, coreZ - 0.2, { pinned: true, tag: 'facadeGlass', side: 1 });
    b.beam(leftA, leftB, {
      material: 'glass', width: 0.06, depth: panelH, capacity: 45,
      tag: 'facadeGlass', render: 'glass', visualOnly: true, breakable: false,
      emissive: 0.22,
    });

    const frontA = b.node(coreX0 + 0.2, midY, coreZ + 0.12, { pinned: true, tag: 'facadeGlass', side: 1 });
    const frontB = b.node(coreX1 - 0.2, midY, coreZ + 0.12, { pinned: true, tag: 'facadeGlass', side: 1 });
    b.beam(frontA, frontB, {
      material: 'glass', width: 0.06, depth: panelH, capacity: 45,
      tag: 'facadeGlass', render: 'glass', visualOnly: true, breakable: false,
      emissive: 0.22,
    });
  }

  for (const y of floorLevels) {
    for (const z of [-1.4, 1.4]) {
      const a = b.node(coreX0 + 0.5, y + 0.55, z, { pinned: true, tag: 'interiorLight', side: 1 });
      const c = b.node(coreX1 - 0.5, y + 0.55, z, { pinned: true, tag: 'interiorLight', side: 1 });
      b.beam(a, c, {
        material: 'emissive', width: 0.12, depth: 0.12, capacity: 40,
        tag: 'interiorLight', emissive: 2.4, visualOnly: true, breakable: false,
        color: [1.0, 0.66, 0.32],
      });
    }
  }

  meta.elevator = {
    x: 20,
    z: 0,
    minY: groundY + 3,
    maxY: topY - 3,
    speed: 2.4,
    phase: 0,
  };
  meta.core = { x0: coreX0, x1: coreX1, z: coreZ, topY, groundY };

  return b.finalize();
}

/* ------------------------------------------------------------------ */

export function buildStructure(name) {
  if (name === 'aqueduct') return buildAqueduct();
  if (name === 'tower') return buildTower();
  return buildBridge();
}

export const STRUCTURE_NAMES = {
  bridge: 'Canyon Suspension Bridge',
  aqueduct: 'Roman Stone Aqueduct',
  tower: 'Cantilever Cliff Tower',
};
