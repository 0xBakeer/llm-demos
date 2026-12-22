// Parametric monumental structure builders for STRATA FRACTURE
// All structures anchor cleanly to the terrain heightfield & left/right tectonic plates.

import { clamp } from './math.js';
import { PLATEAU_Y, sampleBaseHeight } from './terrain.js';

export const MAT = {
  STONE: 0,
  STEEL: 1,
  TERRACOTTA: 2,
  ASPHALT: 3,
  CONCRETE: 4,
  GLASS: 5,
  INTERIOR: 6,
  CABLE: 7,
  BRONZE: 8,
  BEACON: 9,
};

export const SHAPE = {
  BOX: 0,
  CYLINDER: 1,
  WEDGE: 2,
};

// Lightweight builder collecting nodes, structural members, vehicles, water channels, and decorative static blocks
class StructureBuilder {
  constructor(id, title, subtitle) {
    this.id = id;
    this.title = title;
    this.subtitle = subtitle;
    this.nodes = [];
    this.members = [];
    this.decorBoxes = []; // non-failing rock-embedded foundations / road markings
    this.vehicles = [];
    this.waterChannel = null; // { nodeIndices: [], width, height }
    this.deckLanePairs = []; // [{ aL, aR, bL, bR, x0, x1 }] for vehicles
    this.nodeAttachments = []; // [{ node, offY, sx, sy, sz, color, mat }] moves live with node!
    this.glassBays = []; // [{ bL, bR, tL, tR, origW, origH, isLit, side }] crisp vertical facade bays
    this.pendulumPivot = [0, 48, 13];
    this.pendulumLength = 24;
    this.cameraPreset = {
      theta: 0.48,
      phi: 0.30,
      radius: 82,
      target: [0, 17, 0],
    };
  }

  addNode(x, y, z, mass = 1.0, pin = 0, radius = 0.25) {
    // pin: 0=free, 1=left tectonic plate anchor, 2=right tectonic plate anchor
    const idx = this.nodes.length;
    this.nodes.push({
      x, y, z,
      px: x, py: y, pz: z,
      rx: x, ry: y, rz: z, // rest position
      vx: 0, vy: 0, vz: 0,
      mass,
      invMass: pin === 0 ? 1 / Math.max(0.05, mass) : 0,
      pin,
      radius,
      hitFlash: 0,
    });
    return idx;
  }

  addMember(a, b, opts = {}) {
    if (a === b) return -1;
    const na = this.nodes[a];
    const nb = this.nodes[b];
    const dx = nb.x - na.x;
    const dy = nb.y - na.y;
    const dz = nb.z - na.z;
    const restLen = Math.hypot(dx, dy, dz);
    if (restLen < 1e-4) return -1;

    const kind = opts.kind || 'steel';
    const isCable = kind === 'cable' || kind === 'suspender' || kind === 'tieback';
    const member = {
      a, b,
      restLen,
      kind,
      shape: opts.shape ?? (isCable ? SHAPE.CYLINDER : SHAPE.BOX),
      mat: opts.mat ?? MAT.STEEL,
      color: opts.color || [0.46, 0.50, 0.54],
      width: opts.width ?? 0.35,   // cross-section width (local X/Z)
      depth: opts.depth ?? (opts.width ?? 0.35), // cross-section depth
      tensionOnly: opts.tensionOnly ?? isCable,
      compliance: opts.compliance ?? 0.000018,
      damping: opts.damping ?? 0.06,
      yieldT: opts.yieldT ?? 650,     // tension yield force threshold
      yieldC: opts.yieldC ?? 650,     // compression yield force threshold
      breakable: opts.breakable ?? true,
      invisible: opts.invisible ?? false,
      visualScale: opts.visualScale ?? 1.0,
      stress: 0,          // signed ratio (+tension, -compression)
      absStress: 0,       // smoothed 0..2 ratio for glow
      bendStress: 0,
      lambda: 0,
      broken: false,
      breakAge: 0,
      overloadTimer: 0,
      flash: 0,
      // Optional orientation hint for wide rectangular beams/slabs/voussoirs
      upHint: opts.upHint || [0, 1, 0],
      // Optional length extension beyond node-to-node for solid visual overlap
      lenPad: opts.lenPad ?? 0.0,
      // Optional group ID (e.g. 'trough', 'deck', 'glass')
      group: opts.group || '',
      // Optional stress baseline multiplier for natural rest display
      troughOrder: opts.troughOrder ?? -1,
      restDir: [dx / restLen, dy / restLen, dz / restLen],
      buildDelay: opts.buildDelay ?? clamp((na.y + nb.y) * 0.009 + Math.abs(na.x + nb.x) * 0.004, 0, 0.85),
    };
    const idx = this.members.length;
    this.members.push(member);
    return idx;
  }

  addDecorBox(cx, cy, cz, sx, sy, sz, color, mat, plate = 0, rotY = 0) {
    this.decorBoxes.push({ cx, cy, cz, sx, sy, sz, color, mat, plate, rotY });
  }

  finalize() {
    return {
      id: this.id,
      title: this.title,
      subtitle: this.subtitle,
      nodes: this.nodes,
      members: this.members,
      decorBoxes: this.decorBoxes,
      vehicles: this.vehicles,
      waterChannel: this.waterChannel,
      deckLanePairs: this.deckLanePairs,
      nodeAttachments: this.nodeAttachments,
      glassBays: this.glassBays,
      pendulumPivot: this.pendulumPivot,
      pendulumLength: this.pendulumLength,
      cameraPreset: this.cameraPreset,
    };
  }
}

// =========================================================================
// 1. CANYON SUSPENSION BRIDGE (default)
// =========================================================================
export function buildSuspensionBridge() {
  const b = new StructureBuilder(
    'suspension',
    'Canyon Suspension Bridge',
    'Canyon Suspension Bridge'
  );
  b.cameraPreset = {
    theta: 0.42,
    phi: 0.19,
    radius: 75,
    target: [0, 18.0, 0],
  };
  b.pendulumPivot = [0, 48.0, 18.0];
  b.pendulumLength = 27.0;

  const deckY = 22.2;
  const trussBottomY = 19.6;
  const halfW = 4.3;
  const pylonX = 18.5;
  const pylonBaseY = 1.6;
  const pylonTopY = 43.2;
  const anchorX = 41.0;
  const spanX = 33.0;
  const bays = 22; // 3m per bay from -33 to +33
  const dx = (spanX * 2) / bays;

  const terracotta = [0.74, 0.27, 0.16];
  const terracottaDark = [0.58, 0.20, 0.12];
  const steelDark = [0.27, 0.31, 0.35];
  const steelLight = [0.42, 0.47, 0.52];
  const cableCol = [0.21, 0.24, 0.28];
  const asphaltCol = [0.16, 0.17, 0.19];
  const concreteCol = [0.64, 0.62, 0.57];
  const railCol = [0.80, 0.78, 0.73];

  // Solid concrete cliff abutments & cable gravity anchorages embedded deep into plateaus
  for (const side of [-1, 1]) {
    const plate = side < 0 ? -1 : 1;
    // Main abutment block on cliff edge
    b.addDecorBox(side * 36.2, 20.0, 0, 8.2, 5.2, halfW * 2 + 3.2, concreteCol, MAT.CONCRETE, plate);
    // Wing walls
    b.addDecorBox(side * 39.2, 21.8, halfW + 1.8, 5.8, 2.4, 1.4, concreteCol, MAT.CONCRETE, plate);
    b.addDecorBox(side * 39.2, 21.8, -(halfW + 1.8), 5.8, 2.4, 1.4, concreteCol, MAT.CONCRETE, plate);
    // Approach road slab continuing onto plateau
    b.addDecorBox(side * 44.0, 22.15, 0, 14.0, 0.55, halfW * 2 + 0.6, asphaltCol, MAT.ASPHALT, plate);
    // Center dashed approach line
    for (let k = 0; k < 3; k++) {
      b.addDecorBox(side * (37.5 + k * 4.0), 22.46, 0, 1.8, 0.04, 0.22, [0.95, 0.78, 0.32], MAT.CONCRETE, plate);
    }
    // Concrete cable anchorage blocks (left & right cable lanes)
    for (const zSide of [-1, 1]) {
      b.addDecorBox(side * (anchorX + 1.6), 23.0, zSide * halfW, 5.4, 4.2, 2.8, concreteCol, MAT.CONCRETE, plate);
    }
    // Pylon caisson pedestals reaching firmly into shelf bedrock
    const caissonBase = sampleBaseHeight(side * pylonX, 0) - 3.8;
    const caissonH = 2.6 - caissonBase;
    b.addDecorBox(side * pylonX, caissonBase + caissonH * 0.5, 0, 4.6, caissonH, halfW * 2 + 4.4, concreteCol, MAT.CONCRETE, plate);
    // Concrete plinth bumpers around water/shelf edges
    b.addDecorBox(side * pylonX, 2.7, -halfW, 3.6, 1.4, 3.0, [0.58, 0.56, 0.52], MAT.CONCRETE, plate);
    b.addDecorBox(side * pylonX, 2.7, halfW, 3.6, 1.4, 3.0, [0.58, 0.56, 0.52], MAT.CONCRETE, plate);
  }

  // Twin Towering Terracotta H-Pylons
  const pylonNodes = { [-1]: { [-1]: [], [1]: [] }, [1]: { [-1]: [], [1]: [] } };
  const pylonLevels = [2.4, 8.6, 14.8, trussBottomY, deckY, 28.8, 35.8, pylonTopY];

  for (const side of [-1, 1]) {
    const pin = side < 0 ? 1 : 2;
    const px = side * pylonX;

    for (let li = 0; li < pylonLevels.length; li++) {
      const y = pylonLevels[li];
      const isBase = li === 0;
      const nL = b.addNode(px, y, -halfW, 5.5, isBase ? pin : 0, 0.85);
      const nR = b.addNode(px, y, halfW, 5.5, isBase ? pin : 0, 0.85);
      pylonNodes[side][-1].push(nL);
      pylonNodes[side][1].push(nR);

      // Vertical leg steel box columns (taper gracefully higher up)
      if (li > 0) {
        const taper = 1.0 - li * 0.045;
        const pL = pylonNodes[side][-1][li - 1];
        const pR = pylonNodes[side][1][li - 1];
        const colW = 1.55 * taper;
        const colD = 1.35 * taper;
        b.addMember(pL, nL, {
          kind: 'pylon', mat: MAT.TERRACOTTA, color: terracotta,
          width: colW, depth: colD, lenPad: 0.4,
          yieldT: 4200, yieldC: 5800, compliance: 0.000004, damping: 0.14,
          buildDelay: li * 0.06,
        });
        b.addMember(pR, nR, {
          kind: 'pylon', mat: MAT.TERRACOTTA, color: terracotta,
          width: colW, depth: colD, lenPad: 0.4,
          yieldT: 4200, yieldC: 5800, compliance: 0.000004, damping: 0.14,
          buildDelay: li * 0.06,
        });
        // Diagonal cross-bracing between lower legs (below deck) and upper portal frame
        if (li === 1 || li === 2 || li === 6 || li === 7) {
          b.addMember(pL, nR, {
            kind: 'pylon', mat: MAT.TERRACOTTA, color: terracottaDark,
            width: 0.46, depth: 0.42, yieldT: 2200, yieldC: 2400, compliance: 0.000009, damping: 0.12,
            buildDelay: li * 0.065,
          });
          b.addMember(pR, nL, {
            kind: 'pylon', mat: MAT.TERRACOTTA, color: terracottaDark,
            width: 0.46, depth: 0.42, yieldT: 2200, yieldC: 2400, compliance: 0.000009, damping: 0.12,
            buildDelay: li * 0.065,
          });
        }
      }

      // Horizontal portal struts (leave road clearance between trussBottomY and 28.8!)
      if (li === 1 || li === 2 || li === 3 || li === 5 || li === 6 || li === 7) {
        const strutH = li === 7 ? 1.2 : li === 3 ? 1.15 : 0.92;
        b.addMember(nL, nR, {
          kind: 'pylon', mat: MAT.TERRACOTTA, color: li === 7 ? terracottaDark : terracotta,
          width: strutH, depth: 1.05, lenPad: 0.5,
          yieldT: 3200, yieldC: 3600, compliance: 0.000006, damping: 0.12,
          buildDelay: li * 0.062,
        });
      }
      // Subtle warm aviation beacon tips & cable saddles attached LIVE to pylon peak nodes!
      if (li === pylonLevels.length - 1) {
        b.nodeAttachments.push(
          { node: nL, offY: 0.22, sx: 1.9, sy: 0.72, sz: 1.45, color: steelDark, mat: MAT.STEEL },
          { node: nR, offY: 0.22, sx: 1.9, sy: 0.72, sz: 1.45, color: steelDark, mat: MAT.STEEL },
          { node: nL, offY: 1.05, sx: 0.44, sy: 0.58, sz: 0.44, color: [1.0, 0.30, 0.16], mat: MAT.BEACON },
          { node: nR, offY: 1.05, sx: 0.44, sy: 0.58, sz: 0.44, color: [1.0, 0.30, 0.16], mat: MAT.BEACON }
        );
      }
    }

    // Subtle longitudinal anchor tie braces anchoring pylon top slightly forward/back in Z-plane to base? No — main cables hold X!
    // Deep rock-pinned caisson shear struts stabilizing the tall H-pylon legs rigidly along X!
    const baseShelfL = b.addNode(px - side * 3.6, 2.2, -halfW, 2.0, pin);
    const baseShelfR = b.addNode(px - side * 3.6, 2.2, halfW, 2.0, pin);
    const outShelfL = b.addNode(px + side * 3.6, 2.2, -halfW, 2.0, pin);
    const outShelfR = b.addNode(px + side * 3.6, 2.2, halfW, 2.0, pin);
    for (const [sn, pn] of [
      [baseShelfL, pylonNodes[side][-1][1]],
      [outShelfL, pylonNodes[side][-1][1]],
      [baseShelfR, pylonNodes[side][1][1]],
      [outShelfR, pylonNodes[side][1][1]],
      [baseShelfL, pylonNodes[side][-1][3]],
      [outShelfL, pylonNodes[side][-1][3]],
      [baseShelfR, pylonNodes[side][1][3]],
      [outShelfR, pylonNodes[side][1][3]],
    ]) {
      b.addMember(sn, pn, {
        kind: 'pylon', mat: MAT.STEEL, color: steelDark,
        width: 0.44, depth: 0.44, yieldT: 3200, yieldC: 4200, compliance: 0.000004, damping: 0.14,
        invisible: pn === pylonNodes[side][-1][3] || pn === pylonNodes[side][1][3], buildDelay: 0.04,
      });
    }
    // Cross deck-height longitudinal shear brace anchoring pylon deck portal cleanly
    b.addMember(pylonNodes[side][-1][0], pylonNodes[side][1][1], { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 2600, yieldC: 3600, compliance: 0.000005, damping: 0.14, invisible: true });
    b.addMember(pylonNodes[side][1][0], pylonNodes[side][-1][1], { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 2600, yieldC: 3600, compliance: 0.000005, damping: 0.14, invisible: true });
    // Upper portal diagonal stiffness & flexural spine (prevents hinged tower folding while still yielding/breaking under Laser/Quake/Meteor!)
    b.addMember(pylonNodes[side][-1][4], pylonNodes[side][1][5], { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 2600, yieldC: 3200, compliance: 0.000006, damping: 0.14, invisible: true });
    b.addMember(pylonNodes[side][1][4], pylonNodes[side][-1][5], { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 2600, yieldC: 3200, compliance: 0.000006, damping: 0.14, invisible: true });
    // Longitudinal bending-moment stiffness proxy representing solid steel box tower bolted into concrete caisson
    for (const zS of [-1, 1]) {
      const bL = zS < 0 ? baseShelfL : baseShelfR;
      const bO = zS < 0 ? outShelfL : outShelfR;
      const topN = pylonNodes[side][zS][7];
      b.addMember(bL, topN, { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 1800, yieldC: 1800, compliance: 0.000008, damping: 0.18, invisible: true });
      b.addMember(bO, topN, { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 1800, yieldC: 1800, compliance: 0.000008, damping: 0.18, invisible: true });
      // Also triangulate Z-axis across pylon height so wind twists deck without folding towers flat
      b.addMember(pylonNodes[side][zS][2], pylonNodes[side][zS][6], { kind: 'pylon', mat: MAT.STEEL, width: 0.3, depth: 0.3, yieldT: 2400, yieldC: 2400, compliance: 0.000006, damping: 0.16, invisible: true });
    }
  }

  // Deck & Under-Deck Warren Truss (from -33 to +33)
  const topL = [], topR = [], botL = [], botR = [];
  for (let i = 0; i <= bays; i++) {
    const x = -spanX + i * dx;
    const isEndL = x <= -29.5;
    const isEndR = x >= 29.5;
    const pin = isEndL ? 1 : isEndR ? 2 : 0;

    // Slight graceful arch camber across deck (+0.75m at center)
    const u = x / spanX;
    const camber = (1 - u * u) * 0.72;
    const dy = deckY + camber;
    const by = trussBottomY + camber;

    // Reuse pylon nodes where deck passes right through pylons? Keep deck hung cleanly via suspenders & lateral bumper ties
    const tL = b.addNode(x, dy, -halfW, 1.35, pin, 0.35);
    const tR = b.addNode(x, dy, halfW, 1.35, pin, 0.35);
    const bL = b.addNode(x, by, -halfW, 1.05, pin, 0.32);
    const bR = b.addNode(x, by, halfW, 1.05, pin, 0.32);
    topL.push(tL); topR.push(tR); botL.push(bL); botR.push(bR);

    // Truss verticals & cross floor beams
    b.addMember(tL, bL, {
      kind: 'truss', mat: MAT.STEEL, color: steelDark,
      width: 0.28, depth: 0.28, yieldT: 880, yieldC: 760, compliance: 0.000012, damping: 0.08,
      group: 'truss', buildDelay: 0.25 + Math.abs(u) * 0.2,
    });
    b.addMember(tR, bR, {
      kind: 'truss', mat: MAT.STEEL, color: steelDark,
      width: 0.28, depth: 0.28, yieldT: 880, yieldC: 760, compliance: 0.000012, damping: 0.08,
      group: 'truss', buildDelay: 0.25 + Math.abs(u) * 0.2,
    });
    // Cross bottom strut
    b.addMember(bL, bR, {
      kind: 'truss', mat: MAT.STEEL, color: steelLight,
      width: 0.30, depth: 0.30, yieldT: 900, yieldC: 850, compliance: 0.000012, damping: 0.08,
      group: 'truss', buildDelay: 0.26 + Math.abs(u) * 0.2,
    });
    // Cross top floor beam (deck support edge)
    b.addMember(tL, tR, {
      kind: 'deck', mat: MAT.STEEL, color: steelDark,
      width: 0.42, depth: 0.55, yieldT: 1100, yieldC: 1100, compliance: 0.000009, damping: 0.09,
      group: 'deck', buildDelay: 0.28 + Math.abs(u) * 0.2,
    });

    // Attach bridge deck gently to pylon deck-level cross beam when right at pylon X
    if (Math.abs(x + pylonX) < 0.8 || Math.abs(x - pylonX) < 0.8) {
      const side = x < 0 ? -1 : 1;
      const pDeckL = pylonNodes[side][-1][4];
      const pDeckR = pylonNodes[side][1][4];
      const pBotL = pylonNodes[side][-1][3];
      const pBotR = pylonNodes[side][1][3];
      b.addMember(pDeckL, tL, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.38, depth: 0.38, yieldT: 950, yieldC: 950, compliance: 0.000008, damping: 0.1,
      });
      b.addMember(pDeckR, tR, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.38, depth: 0.38, yieldT: 950, yieldC: 950, compliance: 0.000008, damping: 0.1,
      });
      b.addMember(pBotL, bL, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.36, depth: 0.36, yieldT: 900, yieldC: 900, compliance: 0.000008, damping: 0.1,
      });
      b.addMember(pBotR, bR, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.36, depth: 0.36, yieldT: 900, yieldC: 900, compliance: 0.000008, damping: 0.1,
      });
    }

    if (i > 0) {
      // Longitudinal chords
      b.addMember(topL[i - 1], tL, {
        kind: 'deck', mat: MAT.TERRACOTTA, color: terracotta,
        width: 0.42, depth: 0.48, lenPad: 0.12, yieldT: 1200, yieldC: 1250, compliance: 0.000009, damping: 0.08,
        group: 'deck', buildDelay: 0.28 + Math.abs(u) * 0.2,
      });
      b.addMember(topR[i - 1], tR, {
        kind: 'deck', mat: MAT.TERRACOTTA, color: terracotta,
        width: 0.42, depth: 0.48, lenPad: 0.12, yieldT: 1200, yieldC: 1250, compliance: 0.000009, damping: 0.08,
        group: 'deck', buildDelay: 0.28 + Math.abs(u) * 0.2,
      });
      b.addMember(botL[i - 1], bL, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.34, depth: 0.34, lenPad: 0.1, yieldT: 980, yieldC: 980, compliance: 0.000010, damping: 0.08,
        group: 'truss', buildDelay: 0.26 + Math.abs(u) * 0.2,
      });
      b.addMember(botR[i - 1], bR, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.34, depth: 0.34, lenPad: 0.1, yieldT: 980, yieldC: 980, compliance: 0.000010, damping: 0.08,
        group: 'truss', buildDelay: 0.26 + Math.abs(u) * 0.2,
      });

      // Side Warren diagonal trusses
      if (i % 2 === 0) {
        b.addMember(topL[i - 1], bL, {
          kind: 'truss', mat: MAT.STEEL, color: steelLight,
          width: 0.22, depth: 0.22, yieldT: 720, yieldC: 650, compliance: 0.000012, damping: 0.07,
          group: 'truss', buildDelay: 0.3 + Math.abs(u) * 0.2,
        });
        b.addMember(topR[i - 1], bR, {
          kind: 'truss', mat: MAT.STEEL, color: steelLight,
          width: 0.22, depth: 0.22, yieldT: 720, yieldC: 650, compliance: 0.000012, damping: 0.07,
          group: 'truss', buildDelay: 0.3 + Math.abs(u) * 0.2,
        });
      } else {
        b.addMember(botL[i - 1], tL, {
          kind: 'truss', mat: MAT.STEEL, color: steelLight,
          width: 0.22, depth: 0.22, yieldT: 720, yieldC: 650, compliance: 0.000012, damping: 0.07,
          group: 'truss', buildDelay: 0.3 + Math.abs(u) * 0.2,
        });
        b.addMember(botR[i - 1], tR, {
          kind: 'truss', mat: MAT.STEEL, color: steelLight,
          width: 0.22, depth: 0.22, yieldT: 720, yieldC: 650, compliance: 0.000012, damping: 0.07,
          group: 'truss', buildDelay: 0.3 + Math.abs(u) * 0.2,
        });
      }

      // Deck diagonal plan bracing (prevents horizontal twisting until gale/rupture)
      b.addMember(topL[i - 1], tR, {
        kind: 'deck', mat: MAT.ASPHALT, color: asphaltCol,
        width: halfW * 1.05, depth: 0.42, lenPad: 0.0,
        yieldT: 1150, yieldC: 1150, compliance: 0.000011, damping: 0.09,
        invisible: true, group: 'deck',
      });
      // Visual full-width asphalt deck slab segment driven via top center average -> use a single wide beam per bay!
      // Actually store deckLanePairs so renderer draws crisp asphalt slab + lane striping + guardrails riding live on the nodes!
      b.addMember(botL[i - 1], bR, {
        kind: 'truss', mat: MAT.STEEL, color: steelDark,
        width: 0.16, depth: 0.16, yieldT: 600, yieldC: 550, compliance: 0.000014, damping: 0.07,
        group: 'truss', buildDelay: 0.31 + Math.abs(u) * 0.2,
      });

      b.deckLanePairs.push({
        aL: topL[i - 1],
        aR: topR[i - 1],
        bL: tL,
        bR: tR,
        x0: x - dx,
        x1: x,
        halfW,
        broken: false,
        color: asphaltCol,
        railColor: railCol,
      });
    }
  }

  // Sweeping Parabolic Main Suspension Cables & Vertical Suspenders
  const cableSagY = 25.0; // lowest dip at x=0
  for (const zSide of [-1, 1]) {
    const z = zSide * halfW;
    // Left anchor -> Left pylon -> Right pylon -> Right anchor
    const anchorL = b.addNode(-anchorX, 23.8, z, 2.0, 1, 0.3);
    const anchorR = b.addNode(anchorX, 23.8, z, 2.0, 2, 0.3);
    const pTopL = pylonNodes[-1][zSide][pylonLevels.length - 1];
    const pTopR = pylonNodes[1][zSide][pylonLevels.length - 1];

    // Left backstay (taut parabolic catenary supported directly by side-span suspenders!)
    const backSegs = 4;
    let prev = anchorL;
    for (let s = 1; s < backSegs; s++) {
      const f = s / backSegs;
      const cx = -anchorX + (-pylonX + anchorX) * f;
      const cy = 23.8 + (pylonTopY - 23.8) * f;
      const cn = b.addNode(cx, cy, z, 0.35, 0, 0.28);
      b.addMember(prev, cn, {
        kind: 'cable', mat: MAT.CABLE, color: cableCol,
        width: 0.44, depth: 0.44, lenPad: 0.25,
        tensionOnly: true, yieldT: 1850, yieldC: 9999,
        compliance: 0.000004, damping: 0.06, group: 'cable',
        buildDelay: 0.48 + (1 - f) * 0.14,
      });
      // Vertical suspender hanging down to nearest left side-span deck node!
      const nearestDeckIdx = clamp(Math.round((cx + spanX) / dx), 1, bays - 1);
      if (Math.abs((-spanX + nearestDeckIdx * dx) - cx) < 3.6 && -spanX + nearestDeckIdx * dx < -pylonX - 1.5) {
        const deckNode = zSide < 0 ? topL[nearestDeckIdx] : topR[nearestDeckIdx];
        b.addMember(cn, deckNode, {
          kind: 'suspender', mat: MAT.CABLE, color: [0.58, 0.62, 0.66],
          width: 0.12, depth: 0.12, tensionOnly: true,
          yieldT: 640, yieldC: 9999, compliance: 0.000008, damping: 0.06, group: 'suspender',
          buildDelay: 0.62,
        });
      }
      prev = cn;
    }
    b.addMember(prev, pTopL, {
      kind: 'cable', mat: MAT.CABLE, color: cableCol,
      width: 0.44, depth: 0.44, lenPad: 0.25,
      tensionOnly: true, yieldT: 1850, yieldC: 9999,
      compliance: 0.000004, damping: 0.06, group: 'cable',
      buildDelay: 0.56,
    });

    // Main center span parabolic cable aligned right above deck bay nodes!
    prev = pTopL;
    for (let i = 0; i <= bays; i++) {
      const x = -spanX + i * dx;
      if (x <= -pylonX + 0.5 || x >= pylonX - 0.5) continue;
      const u = x / pylonX;
      const cy = cableSagY + (pylonTopY - cableSagY) * (u * u);
      const cn = b.addNode(x, cy, z, 0.72, 0, 0.3);
      b.addMember(prev, cn, {
        kind: 'cable', mat: MAT.CABLE, color: cableCol,
        width: 0.48, depth: 0.48, lenPad: 0.28,
        tensionOnly: true, yieldT: 1380, yieldC: 9999,
        compliance: 0.000005, damping: 0.035, group: 'cable',
        buildDelay: 0.58 + Math.abs(u) * 0.08,
      });
      // Vertical suspender down to deck chord node
      const deckNode = zSide < 0 ? topL[i] : topR[i];
      b.addMember(cn, deckNode, {
        kind: 'suspender', mat: MAT.CABLE, color: [0.58, 0.62, 0.66],
        width: 0.12, depth: 0.12,
        tensionOnly: true, yieldT: 540, yieldC: 9999,
        compliance: 0.000010, damping: 0.045, group: 'suspender',
        buildDelay: 0.66 + Math.abs(u) * 0.08,
      });
      prev = cn;
    }
    b.addMember(prev, pTopR, {
      kind: 'cable', mat: MAT.CABLE, color: cableCol,
      width: 0.48, depth: 0.48, lenPad: 0.28,
      tensionOnly: true, yieldT: 1380, yieldC: 9999,
      compliance: 0.000005, damping: 0.035, group: 'cable',
      buildDelay: 0.62,
    });

    // Right backstay (taut straight multi-segment cable supported by side-span suspenders!)
    prev = pTopR;
    for (let s = 1; s < backSegs; s++) {
      const f = s / backSegs;
      const cx = pylonX + (anchorX - pylonX) * f;
      const cy = pylonTopY + (23.8 - pylonTopY) * f;
      const cn = b.addNode(cx, cy, z, 0.35, 0, 0.28);
      b.addMember(prev, cn, {
        kind: 'cable', mat: MAT.CABLE, color: cableCol,
        width: 0.44, depth: 0.44, lenPad: 0.25,
        tensionOnly: true, yieldT: 1850, yieldC: 9999,
        compliance: 0.000004, damping: 0.06, group: 'cable',
        buildDelay: 0.48 + f * 0.14,
      });
      const nearestDeckIdx = clamp(Math.round((cx + spanX) / dx), 1, bays - 1);
      if (Math.abs((-spanX + nearestDeckIdx * dx) - cx) < 3.6 && -spanX + nearestDeckIdx * dx > pylonX + 1.5) {
        const deckNode = zSide < 0 ? topL[nearestDeckIdx] : topR[nearestDeckIdx];
        b.addMember(cn, deckNode, {
          kind: 'suspender', mat: MAT.CABLE, color: [0.58, 0.62, 0.66],
          width: 0.12, depth: 0.12, tensionOnly: true,
          yieldT: 640, yieldC: 9999, compliance: 0.000008, damping: 0.06, group: 'suspender',
          buildDelay: 0.62,
        });
      }
      prev = cn;
    }
    b.addMember(prev, anchorR, {
      kind: 'cable', mat: MAT.CABLE, color: cableCol,
      width: 0.44, depth: 0.44, lenPad: 0.25,
      tensionOnly: true, yieldT: 1850, yieldC: 9999,
      compliance: 0.000004, damping: 0.06, group: 'cable',
      buildDelay: 0.56,
    });
  }

  // Autonomous tiny glowing articulated vehicles cruising smoothly both lanes!
  const carPalette = [
    [0.92, 0.90, 0.84],
    [0.86, 0.34, 0.25],
    [0.24, 0.48, 0.68],
    [0.94, 0.72, 0.26],
    [0.32, 0.38, 0.43],
    [0.88, 0.86, 0.82],
    [0.30, 0.58, 0.56],
  ];
  for (let v = 0; v < 7; v++) {
    const dir = v % 2 === 0 ? 1 : -1;
    b.vehicles.push({
      x: -30 + v * 9.5,
      laneZ: dir > 0 ? 1.85 : -1.85,
      dir,
      speed: (4.6 + (v % 3) * 1.15) * dir,
      color: carPalette[v % carPalette.length],
      length: v % 4 === 0 ? 3.2 : 2.15, // articulated van/truck mix
      width: 1.05,
      height: v % 4 === 0 ? 1.18 : 0.74,
      detached: false,
      px: 0, py: deckY + 0.8, pz: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      avx: 0, avy: 0, avz: 0,
      grounded: false,
      splashed: false,
    });
  }

  return b.finalize();
}

// =========================================================================
// 2. ROMAN STONE AQUEDUCT (3-tiered travertine masonry + waterfalls!)
// =========================================================================
export function buildRomanAqueduct() {
  const b = new StructureBuilder(
    'aqueduct',
    'Roman Stone Aqueduct',
    'Roman Stone Aqueduct'
  );
  b.cameraPreset = {
    theta: 0.42,
    phi: 0.22,
    radius: 86,
    target: [0, 16.5, 0],
  };
  b.pendulumPivot = [0, 49.0, 16.0];
  b.pendulumLength = 24.0;

  const travertine = [0.79, 0.72, 0.58];
  const travertineWarm = [0.74, 0.65, 0.50];
  const travertineDark = [0.62, 0.55, 0.44];
  const keystoneCol = [0.85, 0.78, 0.63];

  const halfZ = 2.6;
  const troughY = 30.8;

  // Massive sculpted cliff tunnel portals framing the ends of the aqueduct
  for (const side of [-1, 1]) {
    const plate = side < 0 ? -1 : 1;
    b.addDecorBox(side * 37.5, 25.5, 0, 8.2, 13.5, 7.6, travertineDark, MAT.STONE, plate);
    b.addDecorBox(side * 38.2, 32.8, 0, 9.5, 1.8, 8.6, travertine, MAT.STONE, plate);
    // Flanking approach water channel on plateau
    b.addDecorBox(side * 44.0, 31.3, 0, 12.0, 1.6, 3.8, travertineWarm, MAT.STONE, plate);
  }

  // Build helper for stone masonry vertical piers (front+back double leaf for solid thickness!)
  function addPierColumn(x, yBot, ySpring, yTop, zHalf, widthX, segs, pinSide, matColor, delayBase) {
    const ys = [];
    for (let i = 0; i <= segs; i++) {
      ys.push(yBot + (ySpring - yBot) * (i / segs));
    }
    ys.push(yTop);
    const nodesF = [];
    const nodesB = [];
    for (let i = 0; i < ys.length; i++) {
      const t = i / (ys.length - 1);
      const y = ys[i];
      // Embed cliff-flank piers (|x| >= 30) firmly into limestone canyon walls!
      const isPin = pinSide > 0 && (i === 0 || Math.abs(x) >= 30.0);
      const nf = b.addNode(x, y, zHalf, 2.4, isPin ? pinSide : 0, 0.65);
      const nb = b.addNode(x, y, -zHalf, 2.4, isPin ? pinSide : 0, 0.65);
      nodesF.push(nf);
      nodesB.push(nb);
      if (i > 0) {
        b.addMember(nodesF[i - 1], nf, {
          kind: 'pier', mat: MAT.STONE, color: matColor,
          width: widthX, depth: zHalf * 1.15, lenPad: 0.25,
          yieldT: 480, yieldC: 3400, compliance: 0.000006, damping: 0.16,
          buildDelay: delayBase + t * 0.12,
        });
        b.addMember(nodesB[i - 1], nb, {
          kind: 'pier', mat: MAT.STONE, color: matColor,
          width: widthX, depth: zHalf * 1.15, lenPad: 0.25,
          yieldT: 480, yieldC: 3400, compliance: 0.000006, damping: 0.16,
          buildDelay: delayBase + t * 0.12,
        });
        // Cross shear ties
        b.addMember(nf, nb, {
          kind: 'pier', mat: MAT.STONE, color: travertineDark,
          width: widthX * 0.72, depth: 0.72,
          yieldT: 540, yieldC: 2800, compliance: 0.000008, damping: 0.15,
          invisible: true,
        });
        b.addMember(nodesF[i - 1], nb, {
          kind: 'pier', mat: MAT.STONE, color: travertineDark,
          width: 0.3, depth: 0.3, yieldT: 420, yieldC: 2400, compliance: 0.000009, damping: 0.16,
          invisible: true,
        });
      }
      if (i === 0) {
        b.addMember(nf, nb, {
          kind: 'pier', mat: MAT.STONE, color: travertineDark,
          width: widthX * 1.2, depth: 0.85,
          yieldT: 600, yieldC: 3200, compliance: 0.000006, damping: 0.16,
          invisible: true,
        });
      }
    }
    return { F: nodesF, B: nodesB };
  }

  // Helper to build a true interlocking wedge-voussoir arch between two springer node pairs!
  function addVoussoirArch(x0, x1, ySpring, radiusY, zHalf, segs, leftF, leftB, rightF, rightB, blockThick, delayBase) {
    const cx = (x0 + x1) * 0.5;
    const rx = (x1 - x0) * 0.5;
    let prevF = leftF;
    let prevB = leftB;
    const archNodesF = [leftF];
    const archNodesB = [leftB];

    for (let s = 1; s < segs; s++) {
      const a = Math.PI - (s / segs) * Math.PI; // PI (left) -> 0 (right)
      const ax = cx + Math.cos(a) * rx;
      const ay = ySpring + Math.sin(a) * radiusY;
      const nf = b.addNode(ax, ay, zHalf, 1.45, 0, 0.45);
      const nb = b.addNode(ax, ay, -zHalf, 1.45, 0, 0.45);
      archNodesF.push(nf);
      archNodesB.push(nb);
      const isKey = s === Math.floor(segs / 2) || s === Math.ceil(segs / 2);
      b.addMember(prevF, nf, {
        kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE,
        color: isKey ? keystoneCol : (s % 2 === 0 ? travertine : travertineWarm),
        width: blockThick * (isKey ? 1.22 : 1.0),
        depth: zHalf * 1.18,
        lenPad: 0.35,
        yieldT: 1350, yieldC: 3800, compliance: 0.000005, damping: 0.16,
        group: 'arch', buildDelay: delayBase + Math.sin(a) * 0.1,
      });
      b.addMember(prevB, nb, {
        kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE,
        color: isKey ? keystoneCol : (s % 2 === 0 ? travertine : travertineWarm),
        width: blockThick * (isKey ? 1.22 : 1.0),
        depth: zHalf * 1.18,
        lenPad: 0.35,
        yieldT: 1350, yieldC: 3800, compliance: 0.000005, damping: 0.16,
        group: 'arch', buildDelay: delayBase + Math.sin(a) * 0.1,
      });
      b.addMember(nf, nb, {
        kind: 'pier', mat: MAT.STONE, color: travertineDark,
        width: blockThick * 0.85, depth: 0.65,
        yieldT: 980, yieldC: 3200, compliance: 0.000006, damping: 0.16,
        invisible: true,
      });
      prevF = nf;
      prevB = nb;
    }
    b.addMember(prevF, rightF, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: blockThick, depth: zHalf * 1.18, lenPad: 0.35,
      yieldT: 1350, yieldC: 3800, compliance: 0.000005, damping: 0.16,
      group: 'arch', buildDelay: delayBase,
    });
    b.addMember(prevB, rightB, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: blockThick, depth: zHalf * 1.18, lenPad: 0.35,
      yieldT: 1350, yieldC: 3800, compliance: 0.000005, damping: 0.16,
      group: 'arch', buildDelay: delayBase,
    });

    return { F: archNodesF.concat([rightF]), B: archNodesB.concat([rightB]) };
  }

  // ---- TIER 1: Monumental Riverbed Piers & Wide Arches (y up to 11.4) ----
  const t1Xs = [-33.5, -22.5, -9.5, 9.5, 22.5, 33.5];
  const t1YTop = 11.4;
  const t1YSpring = 4.2;
  const t1Piers = t1Xs.map((px) => {
    const groundY = Math.min(sampleBaseHeight(px, 0) - 2.6, px === -9.5 || px === 9.5 ? -10.8 : -0.5);
    const pinSide = px < 0 ? 1 : 2;
    const h = t1YSpring - groundY;
    // Solid stone plinth foundation block anchored straight into bedrock
    b.addDecorBox(px, groundY + 1.8, 0, 3.6, 3.8, halfZ * 2.55, travertineDark, MAT.STONE, pinSide === 1 ? -1 : 1);
    const segs = Math.max(1, Math.round(h / 5.0));
    return addPierColumn(px, groundY + 1.6, t1YSpring, t1YTop, halfZ * 0.92, 2.7, segs, pinSide, travertine, 0.02);
  });

  // Connect Tier 1 arches & cornice deck beam
  const t1DeckF = [], t1DeckB = [];
  for (let i = 0; i < t1Xs.length - 1; i++) {
    const x0 = t1Xs[i], x1 = t1Xs[i + 1];
    const pL = t1Piers[i], pR = t1Piers[i + 1];
    const springIdxL = Math.max(1, pL.F.length - 2);
    const springIdxR = Math.max(1, pR.F.length - 2);
    const topL_F = pL.F[pL.F.length - 1], topL_B = pL.B[pL.B.length - 1];
    const topR_F = pR.F[pR.F.length - 1], topR_B = pR.B[pR.B.length - 1];

    if (i === 0) { t1DeckF.push(topL_F); t1DeckB.push(topL_B); }
    t1DeckF.push(topR_F); t1DeckB.push(topR_B);

    const span = x1 - x0;
    const segs = span > 15 ? 8 : 6;
    const springY = (b.nodes[pL.F[springIdxL]].y + b.nodes[pR.F[springIdxR]].y) * 0.5;
    const rise = Math.max(3.6, (t1YTop - 1.1) - springY);
    const arch = addVoussoirArch(
      x0, x1, springY, rise,
      halfZ * 0.88, segs,
      pL.F[springIdxL], pL.B[springIdxL],
      pR.F[springIdxR], pR.B[springIdxR],
      1.35, 0.16
    );
    // Spandrel cornice stones tying arch crown solidly up to Tier 1 walkway cornice
    const midIdx = Math.floor(arch.F.length / 2);
    const midTopF = b.addNode((x0 + x1) * 0.5, t1YTop, halfZ * 0.92, 1.8, 0, 0.5);
    const midTopB = b.addNode((x0 + x1) * 0.5, t1YTop, -halfZ * 0.92, 1.8, 0, 0.5);
    b.addMember(topL_F, midTopF, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 1.05, depth: halfZ * 1.15, lenPad: 0.4,
      yieldT: 460, yieldC: 3000, compliance: 0.000006, damping: 0.14, buildDelay: 0.24,
    });
    b.addMember(midTopF, topR_F, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 1.05, depth: halfZ * 1.15, lenPad: 0.4,
      yieldT: 460, yieldC: 3000, compliance: 0.000006, damping: 0.14, buildDelay: 0.24,
    });
    b.addMember(topL_B, midTopB, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 1.05, depth: halfZ * 1.15, lenPad: 0.4,
      yieldT: 460, yieldC: 3000, compliance: 0.000006, damping: 0.14, buildDelay: 0.24,
    });
    b.addMember(midTopB, topR_B, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 1.05, depth: halfZ * 1.15, lenPad: 0.4,
      yieldT: 460, yieldC: 3000, compliance: 0.000006, damping: 0.14, buildDelay: 0.24,
    });
    b.addMember(midTopF, midTopB, {
      kind: 'cornice', mat: MAT.STONE, color: travertineDark, width: 0.7, depth: 0.7,
      yieldT: 400, yieldC: 2600, compliance: 0.000008, damping: 0.14, invisible: true,
    });
    // Spandrel vertical load-transfer columns from EVERY arch voussoir up to cornice!
    for (let k = 1; k < arch.F.length - 1; k++) {
      const targetF = k < midIdx ? topL_F : k > midIdx ? topR_F : midTopF;
      const targetB = k < midIdx ? topL_B : k > midIdx ? topR_B : midTopB;
      const show = k === midIdx || k === Math.max(1, midIdx - 2) || k === Math.min(arch.F.length - 2, midIdx + 2);
      b.addMember(arch.F[k], targetF, {
        kind: 'pier', mat: MAT.STONE, color: travertineWarm,
        width: 0.85, depth: halfZ * 0.9, yieldT: 520, yieldC: 2800, compliance: 0.000006, damping: 0.14,
        invisible: !show, buildDelay: 0.22,
      });
      b.addMember(arch.B[k], targetB, {
        kind: 'pier', mat: MAT.STONE, color: travertineWarm,
        width: 0.85, depth: halfZ * 0.9, yieldT: 520, yieldC: 2800, compliance: 0.000006, damping: 0.14,
        invisible: !show, buildDelay: 0.22,
      });
      if (k !== midIdx) {
        b.addMember(arch.F[k], midTopF, {
          kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65,
          yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: true,
        });
        b.addMember(arch.B[k], midTopB, {
          kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65,
          yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: true,
        });
      }
    }
    b.addMember(arch.F[midIdx], arch.B[midIdx], { kind: 'pier', mat: MAT.STONE, width: 0.6, depth: 0.6, yieldT: 480, yieldC: 2600, compliance: 0.000006, damping: 0.14, invisible: true });
    // Longitudinal tension-ring cornice tie + rock springer thrust brace
    b.addMember(pL.F[springIdxL], pR.F[springIdxR], {
      kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4,
      yieldT: 1600, yieldC: 3200, compliance: 0.000005, damping: 0.15, invisible: true,
    });
    b.addMember(pL.B[springIdxL], pR.B[springIdxR], {
      kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4,
      yieldT: 1600, yieldC: 3200, compliance: 0.000005, damping: 0.15, invisible: true,
    });
    b.addMember(pL.F[springIdxL], arch.F[midIdx], {
      kind: 'pier', mat: MAT.STONE, color: travertine, width: 0.5, depth: 0.5,
      yieldT: 980, yieldC: 3200, compliance: 0.000006, damping: 0.15, invisible: true,
    });
    b.addMember(arch.F[midIdx], pR.F[springIdxR], {
      kind: 'pier', mat: MAT.STONE, color: travertine, width: 0.5, depth: 0.5,
      yieldT: 980, yieldC: 3200, compliance: 0.000006, damping: 0.15, invisible: true,
    });
  }

  // ---- TIER 2: Middle Arcade (7 graceful arches from y=11.4 to y=22.4) ----
  const t2YTop = 22.4;
  const t2Count = 7;
  const t2X0 = -33.5;
  const t2Step = (33.5 - (-33.5)) / t2Count;
  const t2Cols = [];
  for (let i = 0; i <= t2Count; i++) {
    const x = t2X0 + i * t2Step;
    const isEdge = i === 0 || i === t2Count;
    const pin = i === 0 ? 1 : i === t2Count ? 2 : 0;
    const baseF = b.addNode(x, t1YTop, halfZ * 0.78, 1.5, pin, 0.45);
    const baseB = b.addNode(x, t1YTop, -halfZ * 0.78, 1.5, pin, 0.45);
    const midF = b.addNode(x, 16.5, halfZ * 0.78, 1.4, 0, 0.45);
    const midB = b.addNode(x, 16.5, -halfZ * 0.78, 1.4, 0, 0.45);
    const topF = b.addNode(x, t2YTop, halfZ * 0.78, 1.45, 0, 0.45);
    const topB = b.addNode(x, t2YTop, -halfZ * 0.78, 1.45, 0, 0.45);
    // Anchor base firmly to nearest Tier 1 deck node!
    if (!isEdge) {
      let best = 0, bestD = 999;
      for (let j = 0; j < t1Xs.length; j++) {
        const d = Math.abs(t1Xs[j] - x);
        if (d < bestD) { bestD = d; best = j; }
      }
      b.addMember(t1DeckF[best], baseF, {
        kind: 'pier', mat: MAT.STONE, color: travertineDark, width: 1.5, depth: 1.2,
        yieldT: 480, yieldC: 3200, compliance: 0.000005, damping: 0.14, invisible: true,
      });
      b.addMember(t1DeckB[best], baseB, {
        kind: 'pier', mat: MAT.STONE, color: travertineDark, width: 1.5, depth: 1.2,
        yieldT: 480, yieldC: 3200, compliance: 0.000005, damping: 0.14, invisible: true,
      });
      // Tie adjacent Tier 1 piers as well so weight distributes authentically
      if (best > 0 && x < t1Xs[best]) {
        b.addMember(t1DeckF[best - 1], baseF, { kind: 'pier', mat: MAT.STONE, width: 0.5, depth: 0.5, yieldT: 460, yieldC: 2800, compliance: 0.000006, damping: 0.14, invisible: true });
        b.addMember(t1DeckB[best - 1], baseB, { kind: 'pier', mat: MAT.STONE, width: 0.5, depth: 0.5, yieldT: 460, yieldC: 2800, compliance: 0.000006, damping: 0.14, invisible: true });
      }
      if (best < t1Xs.length - 1 && x > t1Xs[best]) {
        b.addMember(t1DeckF[best + 1], baseF, { kind: 'pier', mat: MAT.STONE, width: 0.5, depth: 0.5, yieldT: 460, yieldC: 2800, compliance: 0.000006, damping: 0.14, invisible: true });
        b.addMember(t1DeckB[best + 1], baseB, { kind: 'pier', mat: MAT.STONE, width: 0.5, depth: 0.5, yieldT: 460, yieldC: 2800, compliance: 0.000006, damping: 0.14, invisible: true });
      }
    }
    for (const [n0, n1] of [[baseF, midF], [midF, topF], [baseB, midB], [midB, topB]]) {
      b.addMember(n0, n1, {
        kind: 'pier', mat: MAT.STONE, color: travertine,
        width: 1.65, depth: halfZ * 0.95, lenPad: 0.28,
        yieldT: 390, yieldC: 2600, compliance: 0.000007, damping: 0.14, buildDelay: 0.34,
      });
    }
    b.addMember(baseF, baseB, { kind: 'pier', mat: MAT.STONE, width: 1.1, depth: 0.8, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: true });
    b.addMember(topF, topB, { kind: 'pier', mat: MAT.STONE, width: 1.1, depth: 0.8, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: true });
    // Solid transverse Z-shear bracing inside masonry pier thickness (prevents lateral domino tipping!)
    b.addMember(baseF, midB, { kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4, yieldT: 520, yieldC: 2600, compliance: 0.000006, damping: 0.15, invisible: true });
    b.addMember(baseB, midF, { kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4, yieldT: 520, yieldC: 2600, compliance: 0.000006, damping: 0.15, invisible: true });
    b.addMember(midF, topB, { kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4, yieldT: 520, yieldC: 2600, compliance: 0.000006, damping: 0.15, invisible: true });
    b.addMember(midB, topF, { kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4, yieldT: 520, yieldC: 2600, compliance: 0.000006, damping: 0.15, invisible: true });
    t2Cols.push({ baseF, baseB, midF, midB, topF, topB, x });
  }

  for (let i = 0; i < t2Count; i++) {
    const L = t2Cols[i], R = t2Cols[i + 1];
    const arch = addVoussoirArch(L.x, R.x, 16.5, 4.6, halfZ * 0.74, 5, L.midF, L.midB, R.midF, R.midB, 0.95, 0.42);
    const mid = Math.floor(arch.F.length / 2);
    b.addMember(L.topF, R.topF, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 0.88, depth: halfZ * 1.05, lenPad: 0.4,
      yieldT: 380, yieldC: 2400, compliance: 0.000007, damping: 0.13, buildDelay: 0.48,
    });
    b.addMember(L.topB, R.topB, {
      kind: 'cornice', mat: MAT.STONE, color: keystoneCol,
      width: 0.88, depth: halfZ * 1.05, lenPad: 0.4,
      yieldT: 380, yieldC: 2400, compliance: 0.000007, damping: 0.13, buildDelay: 0.48,
    });
    // Spandrel stone masonry tying EVERY Tier 2 arch voussoir up to the horizontal cornice!
    for (let k = 1; k < arch.F.length - 1; k++) {
      const targetF = k <= mid ? L.topF : R.topF;
      const targetB = k <= mid ? L.topB : R.topB;
      const isMid = k === mid;
      b.addMember(arch.F[k], targetF, { kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: !isMid, buildDelay: 0.45 });
      b.addMember(arch.B[k], targetB, { kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, invisible: !isMid, buildDelay: 0.45 });
      if (isMid) {
        b.addMember(arch.F[k], R.topF, { kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, buildDelay: 0.45 });
        b.addMember(arch.B[k], R.topB, { kind: 'pier', mat: MAT.STONE, color: travertineWarm, width: 0.65, depth: 0.65, yieldT: 480, yieldC: 2400, compliance: 0.000006, damping: 0.14, buildDelay: 0.45 });
      }
    }
    // Cross-tie arch crown front-to-back & add diagonal spandrel shear bracing
    b.addMember(arch.F[mid], arch.B[mid], { kind: 'pier', mat: MAT.STONE, width: 0.5, depth: 0.5, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.14, invisible: true });
    b.addMember(L.baseF, R.midF, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 460, yieldC: 2200, compliance: 0.000007, damping: 0.14, invisible: true });
    b.addMember(R.baseF, L.midF, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 460, yieldC: 2200, compliance: 0.000007, damping: 0.14, invisible: true });
    b.addMember(L.baseB, R.midB, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 460, yieldC: 2200, compliance: 0.000007, damping: 0.14, invisible: true });
    b.addMember(R.baseB, L.midB, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 460, yieldC: 2200, compliance: 0.000007, damping: 0.14, invisible: true });
  }

  // ---- TIER 3: Upper Colonnade Arcade + Flowing Stone Water Trough ----
  const t3Count = 14;
  const t3Step = (33.5 - (-33.5)) / t3Count;
  const t3Cols = [];
  const troughNodesF = [];
  const troughNodesB = [];

  for (let i = 0; i <= t3Count; i++) {
    const x = -33.5 + i * t3Step;
    const pin = i === 0 ? 1 : i === t3Count ? 2 : 0;
    const baseF = b.addNode(x, t2YTop, halfZ * 0.65, 0.9, pin, 0.35);
    const baseB = b.addNode(x, t2YTop, -halfZ * 0.65, 0.9, pin, 0.35);
    const topF = b.addNode(x, troughY, halfZ * 0.65, 1.0, pin, 0.38);
    const topB = b.addNode(x, troughY, -halfZ * 0.65, 1.0, pin, 0.38);

    // Connect onto Tier 2 cornice
    if (i > 0 && i < t3Count) {
      const k2 = Math.floor(i / 2);
      const t2L = t2Cols[k2];
      const t2R = t2Cols[Math.min(t2Count, k2 + 1)];
      if (i % 2 === 0) {
        b.addMember(t2L.topF, baseF, { kind: 'pier', mat: MAT.STONE, width: 0.9, depth: 0.9, yieldT: 360, yieldC: 2200, compliance: 0.000006, damping: 0.14, invisible: true });
        b.addMember(t2L.topB, baseB, { kind: 'pier', mat: MAT.STONE, width: 0.9, depth: 0.9, yieldT: 360, yieldC: 2200, compliance: 0.000006, damping: 0.14, invisible: true });
      } else {
        b.addMember(t2L.topF, baseF, { kind: 'pier', mat: MAT.STONE, width: 0.6, depth: 0.6, yieldT: 300, yieldC: 2000, compliance: 0.000007, damping: 0.14, invisible: true });
        b.addMember(t2R.topF, baseF, { kind: 'pier', mat: MAT.STONE, width: 0.6, depth: 0.6, yieldT: 300, yieldC: 2000, compliance: 0.000007, damping: 0.14, invisible: true });
        b.addMember(t2L.topB, baseB, { kind: 'pier', mat: MAT.STONE, width: 0.6, depth: 0.6, yieldT: 300, yieldC: 2000, compliance: 0.000007, damping: 0.14, invisible: true });
        b.addMember(t2R.topB, baseB, { kind: 'pier', mat: MAT.STONE, width: 0.6, depth: 0.6, yieldT: 300, yieldC: 2000, compliance: 0.000007, damping: 0.14, invisible: true });
      }
    }

    // Slender colonnade piers
    b.addMember(baseF, topF, {
      kind: 'pier', mat: MAT.STONE, color: travertine,
      width: 0.92, depth: 0.95, lenPad: 0.25,
      yieldT: 280, yieldC: 1900, compliance: 0.000008, damping: 0.13, buildDelay: 0.56,
    });
    b.addMember(baseB, topB, {
      kind: 'pier', mat: MAT.STONE, color: travertine,
      width: 0.92, depth: 0.95, lenPad: 0.25,
      yieldT: 280, yieldC: 1900, compliance: 0.000008, damping: 0.13, buildDelay: 0.56,
    });
    b.addMember(topF, topB, {
      kind: 'trough', mat: MAT.STONE, color: travertineDark,
      width: 0.65, depth: 0.72, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13,
    });
    // Solid transverse Z-shear bracing inside upper colonnade piers
    b.addMember(baseF, baseB, { kind: 'pier', mat: MAT.STONE, width: 0.4, depth: 0.4, yieldT: 460, yieldC: 2000, compliance: 0.000006, damping: 0.14, invisible: true });
    b.addMember(baseF, topB, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.14, invisible: true });
    b.addMember(baseB, topF, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.14, invisible: true });
    t3Cols.push({ baseF, baseB, topF, topB, x });
    troughNodesF.push(topF);
    troughNodesB.push(topB);
  }

  // Upper arches & water specus channel walls
  const troughMemberIndices = [];
  for (let i = 0; i < t3Count; i++) {
    const L = t3Cols[i], R = t3Cols[i + 1];
    // Curved arch stone crown node
    const cx = (L.x + R.x) * 0.5;
    const crownF = b.addNode(cx, troughY - 0.5, halfZ * 0.65, 0.7, 0, 0.35);
    const crownB = b.addNode(cx, troughY - 0.5, -halfZ * 0.65, 0.7, 0, 0.35);
    b.addMember(L.baseF, crownF, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: 0.65, depth: 0.95, lenPad: 0.2,
      yieldT: 780, yieldC: 1850, compliance: 0.000006, damping: 0.14, group: 'arch', buildDelay: 0.64,
    });
    b.addMember(crownF, R.baseF, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: 0.65, depth: 0.95, lenPad: 0.2,
      yieldT: 780, yieldC: 1850, compliance: 0.000006, damping: 0.14, group: 'arch', buildDelay: 0.64,
    });
    b.addMember(L.baseB, crownB, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: 0.65, depth: 0.95, lenPad: 0.2,
      yieldT: 780, yieldC: 1850, compliance: 0.000006, damping: 0.14, group: 'arch', buildDelay: 0.64,
    });
    b.addMember(crownB, R.baseB, {
      kind: 'voussoir', shape: SHAPE.WEDGE, mat: MAT.STONE, color: travertineWarm,
      width: 0.65, depth: 0.95, lenPad: 0.2,
      yieldT: 780, yieldC: 1850, compliance: 0.000006, damping: 0.14, group: 'arch', buildDelay: 0.64,
    });
    // Water trough side walls (front & back parapets holding the blue river aloft!)
    const mF = b.addMember(L.topF, R.topF, {
      kind: 'trough', mat: MAT.STONE, color: keystoneCol,
      width: 1.55, depth: 0.72, lenPad: 0.35,
      yieldT: 780, yieldC: 2000, compliance: 0.000006, damping: 0.13,
      group: 'trough', troughOrder: i, buildDelay: 0.72,
    });
    const mB = b.addMember(L.topB, R.topB, {
      kind: 'trough', mat: MAT.STONE, color: keystoneCol,
      width: 1.55, depth: 0.72, lenPad: 0.35,
      yieldT: 780, yieldC: 2000, compliance: 0.000006, damping: 0.13,
      group: 'trough', troughOrder: i, buildDelay: 0.72,
    });
    b.addMember(L.topF, R.topB, {
      kind: 'trough', mat: MAT.STONE, color: travertineDark, width: 0.45, depth: 0.45,
      yieldT: 780, yieldC: 2000, compliance: 0.000006, damping: 0.13, invisible: true,
      group: 'trough', troughOrder: i,
    });
    // Spandrel shear struts transferring upper arch & trough dead load straight into Tier 2/3 piers!
    b.addMember(crownF, L.topF, { kind: 'pier', mat: MAT.STONE, width: 0.45, depth: 0.45, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    b.addMember(crownF, R.topF, { kind: 'pier', mat: MAT.STONE, width: 0.45, depth: 0.45, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    b.addMember(crownB, L.topB, { kind: 'pier', mat: MAT.STONE, width: 0.45, depth: 0.45, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    b.addMember(crownB, R.topB, { kind: 'pier', mat: MAT.STONE, width: 0.45, depth: 0.45, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    b.addMember(L.baseF, R.topF, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    b.addMember(L.baseB, R.topB, { kind: 'pier', mat: MAT.STONE, width: 0.35, depth: 0.35, yieldT: 480, yieldC: 2200, compliance: 0.000006, damping: 0.13, invisible: true });
    troughMemberIndices.push({ left: L.topF, right: R.topF, backL: L.topB, backR: R.topB, mF, mB, idx: i });
  }

  b.waterChannel = {
    segments: troughMemberIndices,
    width: halfZ * 1.15,
    yOffset: 0.55,
  };

  return b.finalize();
}

// =========================================================================
// 3. CANTILEVER CLIFF TOWER (dramatic brutalist steel-and-glass overhang!)
// =========================================================================
export function buildCantileverTower() {
  const b = new StructureBuilder(
    'cantilever',
    'Cantilever Cliff Tower',
    'Cantilever Cliff Tower'
  );
  b.cameraPreset = {
    theta: 0.52,
    phi: 0.24,
    radius: 78,
    target: [-6, 25.5, 0],
  };
  b.pendulumPivot = [12.0, 52.0, 16.0];
  b.pendulumLength = 25.0;

  const concrete = [0.68, 0.66, 0.62];
  const concreteDark = [0.46, 0.45, 0.43];
  const steelDark = [0.19, 0.22, 0.26];
  const steelAccent = [0.76, 0.34, 0.20];
  const cableCol = [0.22, 0.26, 0.31];
  const glassCol = [0.10, 0.22, 0.34];
  const interiorCol = [1.0, 0.56, 0.14];

  // Solid rock-embedded concrete foundation core & counter-balance deadman block on left cliff plateau
  b.addDecorBox(-36.5, 19.6, 0, 14.5, 9.2, 13.0, concreteDark, MAT.CONCRETE, -1);
  b.addDecorBox(-32.2, 23.0, 0, 6.2, 3.2, 11.4, concrete, MAT.CONCRETE, -1);
  // Concrete plinth embedded deep into sheer vertical cliff wall & shelf bedrock (zero floating bottom!)
  b.addDecorBox(-27.0, 10.5, 0, 11.2, 26.5, 11.0, concreteDark, MAT.CONCRETE, -1);

  // Rear cliff anchor shear mast nodes (x = -33..-26, pinned to left tectonic plate)
  const mastXs = [-33.0, -25.0];
  const levels = [
    { y: 18.0, minX: -25.0, maxX: -8.0, zHalf: 4.8 },
    { y: 23.2, minX: -25.0, maxX: -1.5, zHalf: 5.0 },
    { y: 28.4, minX: -25.0, maxX: 5.0,  zHalf: 5.2 },
    { y: 33.6, minX: -25.0, maxX: 11.0, zHalf: 5.4 },
    { y: 38.8, minX: -25.0, maxX: 13.0, zHalf: 5.0 },
    { y: 44.0, minX: -25.0, maxX: 7.0,  zHalf: 4.2 }, // stepped rooftop penthouse
  ];

  // Rear concrete counter-anchor mast nodes (pinned into cliff rock!)
  const anchorRearL = b.addNode(-41.5, 22.8, -5.2, 4.0, 1, 0.7);
  const anchorRearR = b.addNode(-41.5, 22.8, 5.2, 4.0, 1, 0.7);
  b.addDecorBox(-42.0, 22.4, -5.2, 3.4, 3.6, 3.0, concrete, MAT.CONCRETE, -1);
  b.addDecorBox(-42.0, 22.4, 5.2, 3.4, 3.6, 3.0, concrete, MAT.CONCRETE, -1);

  // Build structural bays across X: [-33, -25, -17, -9, -1, 7, 13]
  const bayXs = [-33.0, -25.0, -17.0, -9.0, -1.0, 7.0, 13.0];
  const grid = levels.map(() => bayXs.map(() => null));

  for (let li = 0; li < levels.length; li++) {
    const lv = levels[li];
    for (let xi = 0; xi < bayXs.length; xi++) {
      const x = bayXs[xi];
      // Include rear mast columns at -33 and -25 across all levels, plus cantilevered bays within lv.maxX
      if (x > lv.maxX + 0.1) continue;
      const zHalf = lv.zHalf;
      // Pin rock-anchored nodes cleanly to left cliff plate (-33 at y<=23.2 and -25 at y<=18.0)
      const pin = (x <= -32.5 && li <= 1) || (x <= -24.5 && li === 0) ? 1 : 0;
      const nF = b.addNode(x, lv.y, zHalf, 1.85, pin, 0.45);
      const nB = b.addNode(x, lv.y, -zHalf, 1.85, pin, 0.45);
      grid[li][xi] = { F: nF, B: nB, x, y: lv.y, zHalf };
    }
  }

  // Deep cliff rock knee-brace base socket at (-23.0, 11.2)
  const cliffFootF = b.addNode(-24.2, 11.2, 4.8, 3.0, 1, 0.65);
  const cliffFootB = b.addNode(-24.2, 11.2, -4.8, 3.0, 1, 0.65);

  // Connect horizontal slabs, vertical columns, steel V-bracing, glass facades, and warm interior lights
  for (let li = 0; li < levels.length; li++) {
    for (let xi = 0; xi < bayXs.length; xi++) {
      const cur = grid[li][xi];
      if (!cur) continue;

      // Transverse floor tie
      b.addMember(cur.F, cur.B, {
        kind: 'slab', mat: MAT.CONCRETE, color: concrete,
        width: 0.72, depth: 0.72, yieldT: 1350, yieldC: 1650, compliance: 0.000007, damping: 0.1,
        group: 'slab', buildDelay: li * 0.1,
      });

      // Horizontal cantilevered floor plate edge beams
      if (xi > 0 && grid[li][xi - 1]) {
        const prev = grid[li][xi - 1];
        b.addMember(prev.F, cur.F, {
          kind: 'slab', mat: MAT.CONCRETE, color: concrete,
          width: 0.92, depth: 0.85, lenPad: 0.35,
          yieldT: 1450, yieldC: 1750, compliance: 0.000006, damping: 0.1,
          group: 'slab', buildDelay: li * 0.1 + xi * 0.03,
        });
        b.addMember(prev.B, cur.B, {
          kind: 'slab', mat: MAT.CONCRETE, color: concrete,
          width: 0.92, depth: 0.85, lenPad: 0.35,
          yieldT: 1450, yieldC: 1750, compliance: 0.000006, damping: 0.1,
          group: 'slab', buildDelay: li * 0.1 + xi * 0.03,
        });
        // Floor diaphragm diagonal brace
        b.addMember(prev.F, cur.B, {
          kind: 'slab', mat: MAT.STEEL, color: steelDark, width: 0.35, depth: 0.35,
          yieldT: 1200, yieldC: 1200, compliance: 0.000008, damping: 0.1, invisible: true,
        });
      }

      // Vertical columns up to level above
      if (li > 0 && grid[li - 1][xi]) {
        const bot = grid[li - 1][xi];
        const isCore = xi <= 1;
        b.addMember(bot.F, cur.F, {
          kind: 'column', mat: isCore ? MAT.CONCRETE : MAT.STEEL,
          color: isCore ? concreteDark : steelDark,
          width: isCore ? 1.45 : 0.72, depth: isCore ? 1.25 : 0.72, lenPad: 0.28,
          yieldT: isCore ? 2600 : 1250, yieldC: isCore ? 3400 : 1450,
          compliance: 0.000005, damping: 0.12, buildDelay: li * 0.1,
        });
        b.addMember(bot.B, cur.B, {
          kind: 'column', mat: isCore ? MAT.CONCRETE : MAT.STEEL,
          color: isCore ? concreteDark : steelDark,
          width: isCore ? 1.45 : 0.72, depth: isCore ? 1.25 : 0.72, lenPad: 0.28,
          yieldT: isCore ? 2600 : 1250, yieldC: isCore ? 3400 : 1450,
          compliance: 0.000005, damping: 0.12, buildDelay: li * 0.1,
        });
        // Core lateral brace
        b.addMember(bot.F, cur.B, {
          kind: 'truss', mat: MAT.STEEL, color: steelDark,
          width: 0.32, depth: 0.32, yieldT: 1150, yieldC: 1150, compliance: 0.000008, damping: 0.11,
          invisible: isCore ? false : true,
        });

        // Diagonal mega-trusses + Glass curtain wall + Warm illuminated interior offices!
        if (xi > 0 && grid[li - 1][xi - 1] && grid[li][xi - 1]) {
          const bL = grid[li - 1][xi - 1];
          const tL = grid[li][xi - 1];

          // Real primary diagonal steel shear mega-brace (carries cantilever load back to cliff core!)
          const isOuterOverhang = xi >= 2;
          b.addMember(tL.F, bot.F, {
            kind: 'truss', mat: MAT.STEEL, color: isOuterOverhang ? steelAccent : steelDark,
            width: isOuterOverhang ? 0.56 : 0.48, depth: 0.56,
            yieldT: 1320, yieldC: 1450, compliance: 0.000007, damping: 0.09,
            buildDelay: li * 0.1 + 0.06,
          });
          b.addMember(tL.B, bot.B, {
            kind: 'truss', mat: MAT.STEEL, color: isOuterOverhang ? steelAccent : steelDark,
            width: isOuterOverhang ? 0.56 : 0.48, depth: 0.56,
            yieldT: 1320, yieldC: 1450, compliance: 0.000007, damping: 0.09,
            buildDelay: li * 0.1 + 0.06,
          });
          // Cross tension diagonal in rear concrete core
          if (!isOuterOverhang) {
            b.addMember(bL.F, cur.F, {
              kind: 'truss', mat: MAT.STEEL, color: steelDark, width: 0.44, depth: 0.44,
              yieldT: 1600, yieldC: 1700, compliance: 0.000006, damping: 0.11,
            });
            b.addMember(bL.B, cur.B, {
              kind: 'truss', mat: MAT.STEEL, color: steelDark, width: 0.44, depth: 0.44,
              yieldT: 1600, yieldC: 1700, compliance: 0.000006, damping: 0.11,
            });
          }

          // Sleek vertical rectangular curtain glass facade bays & recessed warm illuminated interior rooms!
          if (xi >= 1) {
            const bayW = Math.abs(cur.x - bL.x);
            const bayH = Math.abs(cur.y - bL.y);
            // Front (+Z) facade bay
            b.glassBays.push({
              bL: bL.F, bR: bot.F, tL: tL.F, tR: cur.F,
              origW: bayW, origH: bayH,
              isLit: ((xi + li) % 2 === 0 || (xi >= 3 && li >= 2)),
              depthSign: 1,
              color: glassCol,
              litColor: interiorCol,
              broken: false,
            });
            // Back (-Z) facade bay
            b.glassBays.push({
              bL: bL.B, bR: bot.B, tL: tL.B, tR: cur.B,
              origW: bayW, origH: bayH,
              isLit: ((xi + li + 1) % 2 === 0 || (xi >= 4 && li >= 1)),
              depthSign: -1,
              color: glassCol,
              litColor: interiorCol,
              broken: false,
            });
          }
        }
      }

      // Dramatic Cantilever Underbelly Compression Knee-Braces stepping out from cliff wall!
      if (li >= 1 && li <= 4 && xi >= 2 && !grid[li - 1][xi]) {
        const innerPrev = grid[li - 1][xi - 1];
        if (innerPrev) {
          b.addMember(innerPrev.F, cur.F, {
            kind: 'truss', mat: MAT.TERRACOTTA, color: steelAccent,
            width: 0.68, depth: 0.68, lenPad: 0.25,
            yieldT: 1550, yieldC: 1950, compliance: 0.000006, damping: 0.09,
            buildDelay: li * 0.1 + 0.02,
          });
          b.addMember(innerPrev.B, cur.B, {
            kind: 'truss', mat: MAT.TERRACOTTA, color: steelAccent,
            width: 0.68, depth: 0.68, lenPad: 0.25,
            yieldT: 1550, yieldC: 1950, compliance: 0.000006, damping: 0.09,
            buildDelay: li * 0.1 + 0.02,
          });
        }
      }
    }
  }

  // Lower cliff wall massive compression struts bracing the cantilevered belly directly against limestone!
  if (grid[0][2]) {
    b.addMember(cliffFootF, grid[0][2].F, {
      kind: 'truss', mat: MAT.STEEL, color: steelDark,
      width: 0.92, depth: 0.92, yieldT: 1800, yieldC: 2800, compliance: 0.000005, damping: 0.11,
    });
    b.addMember(cliffFootB, grid[0][2].B, {
      kind: 'truss', mat: MAT.STEEL, color: steelDark,
      width: 0.92, depth: 0.92, yieldT: 1800, yieldC: 2800, compliance: 0.000005, damping: 0.11,
    });
  }
  if (grid[0][3]) {
    b.addMember(cliffFootF, grid[0][3].F, {
      kind: 'truss', mat: MAT.TERRACOTTA, color: steelAccent,
      width: 0.85, depth: 0.85, yieldT: 1700, yieldC: 2600, compliance: 0.000006, damping: 0.1,
    });
    b.addMember(cliffFootB, grid[0][3].B, {
      kind: 'truss', mat: MAT.TERRACOTTA, color: steelAccent,
      width: 0.85, depth: 0.85, yieldT: 1700, yieldC: 2600, compliance: 0.000006, damping: 0.1,
    });
  }

  // High-tension diagonal cliff TIE-BACK ANCHOR CABLES (rear counterstays + sweeping nose stays!)
  // Rear mast pinned tops pulled down-and-left into bedrock deadman anchors!
  const mastTopL = grid[5][0].F;
  const mastTopR = grid[5][0].B;
  const mastMidL = grid[4][0].F;
  const mastMidR = grid[4][0].B;

  b.addMember(anchorRearR, mastTopL, {
    kind: 'tieback', mat: MAT.CABLE, color: cableCol,
    width: 0.44, depth: 0.44, tensionOnly: true,
    yieldT: 1750, yieldC: 9999, compliance: 0.000005, damping: 0.05, group: 'tieback',
  });
  b.addMember(anchorRearL, mastTopR, {
    kind: 'tieback', mat: MAT.CABLE, color: cableCol,
    width: 0.44, depth: 0.44, tensionOnly: true,
    yieldT: 1750, yieldC: 9999, compliance: 0.000005, damping: 0.05, group: 'tieback',
  });
  b.addMember(anchorRearR, mastMidL, {
    kind: 'tieback', mat: MAT.CABLE, color: cableCol,
    width: 0.34, depth: 0.34, tensionOnly: true,
    yieldT: 1450, yieldC: 9999, compliance: 0.000006, damping: 0.05, group: 'tieback',
  });
  b.addMember(anchorRearL, mastMidR, {
    kind: 'tieback', mat: MAT.CABLE, color: cableCol,
    width: 0.34, depth: 0.34, tensionOnly: true,
    yieldT: 1450, yieldC: 9999, compliance: 0.000006, damping: 0.05, group: 'tieback',
  });

  // Forward high-tension suspension tie-backs fanning from the rock-anchored spire apex out to cantilevered nose!
  const spireApexF = b.addNode(-25.0, 50.2, 4.2, 1.4, 0, 0.4);
  const spireApexB = b.addNode(-25.0, 50.2, -4.2, 1.4, 0, 0.4);
  b.addMember(grid[5][1].F, spireApexF, { kind: 'column', mat: MAT.STEEL, color: steelDark, width: 0.85, depth: 0.85, yieldT: 2200, yieldC: 2600, compliance: 0.000005, damping: 0.1 });
  b.addMember(grid[5][1].B, spireApexB, { kind: 'column', mat: MAT.STEEL, color: steelDark, width: 0.85, depth: 0.85, yieldT: 2200, yieldC: 2600, compliance: 0.000005, damping: 0.1 });
  b.addMember(spireApexF, spireApexB, { kind: 'truss', mat: MAT.STEEL, color: steelDark, width: 0.55, depth: 0.55, yieldT: 1800, yieldC: 2000, compliance: 0.000006, damping: 0.1 });
  b.addMember(anchorRearR, spireApexF, { kind: 'tieback', mat: MAT.CABLE, color: cableCol, width: 0.48, depth: 0.48, tensionOnly: true, yieldT: 2100, yieldC: 9999, compliance: 0.000005, damping: 0.04, group: 'tieback' });
  b.addMember(anchorRearL, spireApexB, { kind: 'tieback', mat: MAT.CABLE, color: cableCol, width: 0.48, depth: 0.48, tensionOnly: true, yieldT: 2100, yieldC: 9999, compliance: 0.000005, damping: 0.04, group: 'tieback' });
  // Red beacons attached live atop spire nodes
  b.nodeAttachments.push(
    { node: spireApexF, offY: 0.85, sx: 0.42, sy: 0.65, sz: 0.42, color: [1.0, 0.30, 0.16], mat: MAT.BEACON },
    { node: spireApexB, offY: 0.85, sx: 0.42, sy: 0.65, sz: 0.42, color: [1.0, 0.30, 0.16], mat: MAT.BEACON }
  );

  // Diagonal tension stay cables connecting spire apex straight to the dramatic cantilevered outer floors!
  const stayTargets = [
    [4, 6], [4, 5], [3, 6], [3, 5], [2, 4],
  ];
  for (const [li, xi] of stayTargets) {
    const tgt = grid[li][xi];
    if (!tgt) continue;
    b.addMember(spireApexF, tgt.F, {
      kind: 'tieback', mat: MAT.CABLE, color: [0.32, 0.36, 0.41],
      width: 0.24, depth: 0.24, tensionOnly: true,
      yieldT: 920, yieldC: 9999, compliance: 0.000006, damping: 0.04, group: 'tieback',
    });
    b.addMember(spireApexB, tgt.B, {
      kind: 'tieback', mat: MAT.CABLE, color: [0.32, 0.36, 0.41],
      width: 0.24, depth: 0.24, tensionOnly: true,
      yieldT: 920, yieldC: 9999, compliance: 0.000006, damping: 0.04, group: 'tieback',
    });
  }

  // Stepped rooftop warm architectural lantern strip attached live to penthouse roof!
  b.nodeAttachments.push(
    { node: grid[5][0].F, offY: 0.65, sx: 1.3, sy: 0.52, sz: 0.8, color: [1.0, 0.72, 0.32], mat: MAT.INTERIOR },
    { node: grid[5][0].B, offY: 0.65, sx: 1.3, sy: 0.52, sz: 0.8, color: [1.0, 0.72, 0.32], mat: MAT.INTERIOR }
  );

  return b.finalize();
}

export function createStructureById(id) {
  switch (id) {
    case 'aqueduct': return buildRomanAqueduct();
    case 'cantilever': return buildCantileverTower();
    case 'suspension':
    default: return buildSuspensionBridge();
  }
}
