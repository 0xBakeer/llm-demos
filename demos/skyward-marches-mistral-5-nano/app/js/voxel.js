'use strict';
// Palette, voxel grid and greedy mesher with per-vertex ambient occlusion.

const PAL = [null]; // index 0 = empty
function defPal(r, g, b, e) { PAL.push({ c: [r, g, b], e: e ? 1 : 0 }); return PAL.length - 1; }

const C = {
  grass: defPal(120, 180, 66),
  grassDark: defPal(86, 140, 46),
  grassLight: defPal(150, 202, 86),
  dirt: defPal(141, 110, 74),
  dirtDark: defPal(109, 82, 54),
  stone: defPal(168, 162, 152),
  stoneMid: defPal(143, 138, 130),
  stoneDark: defPal(110, 106, 99),
  rockDeep: defPal(74, 70, 64),
  bedrock: defPal(53, 50, 46),
  ivory: defPal(242, 229, 201),
  ivorySh: defPal(221, 206, 176),
  ivoryTrim: defPal(248, 237, 214),
  roofBlue: defPal(27, 54, 122),
  roofBlue2: defPal(38, 76, 158),
  roofBlue3: defPal(50, 94, 176),
  window: defPal(255, 179, 71, 1),
  windowHi: defPal(255, 210, 122, 1),
  terra: defPal(181, 84, 47),
  terraDark: defPal(143, 63, 36),
  wood: defPal(122, 82, 48),
  woodDark: defPal(90, 61, 34),
  leaves: defPal(78, 138, 58),
  leavesDark: defPal(58, 107, 44),
  leavesGold: defPal(201, 138, 46),
  leavesGoldLight: defPal(224, 170, 64),
  leafScarlet: defPal(198, 60, 46),
  leafScarletDark: defPal(158, 42, 34),
  snow: defPal(242, 245, 248),
  snowSh: defPal(223, 231, 238),
  water: defPal(63, 127, 191),
  waterLite: defPal(95, 159, 216),
  sand: defPal(216, 196, 143),
  root: defPal(74, 53, 36),
  copper: defPal(201, 111, 58),
  emerald: defPal(58, 166, 122),
  amethyst: defPal(138, 95, 192),
  crystal: defPal(127, 232, 255, 1),
  gold: defPal(232, 182, 74),
  bannerRed: defPal(192, 57, 43),
  bannerBlue: defPal(46, 95, 163),
  caveDark: defPal(42, 38, 34),
  moss: defPal(106, 143, 63),
  pine: defPal(47, 93, 52),
  pineDark: defPal(36, 74, 42),
  crystalPink: defPal(255, 127, 208, 1),
  lantern: defPal(255, 207, 110, 1),
  obsidian: defPal(40, 36, 48),
  ice: defPal(190, 220, 235),
  deepRed: defPal(150, 46, 42),
  deepRedDark: defPal(110, 32, 30),
  deepRedLight: defPal(178, 60, 52),
  brass: defPal(190, 150, 70),
  copperDome: defPal(79, 157, 138),
  copperDomeDark: defPal(58, 122, 106),
  copperDomeLight: defPal(102, 184, 164),
  fire: defPal(255, 140, 40, 1),
  emeraldDark: defPal(38, 122, 88),
  membrane: defPal(214, 122, 74),
  membraneDark: defPal(176, 92, 54),
  hoopGold: defPal(255, 205, 100, 1),
};

class VoxelGrid {
  constructor(w, h, d) {
    this.w = w; this.h = h; this.d = d;
    this.data = new Uint8Array(w * h * d);
  }
  index(x, y, z) { return x + this.w * (z + this.d * y); }
  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d; }
  get(x, y, z) {
    if (!this.inside(x, y, z)) return 0;
    return this.data[this.index(x, y, z)];
  }
  set(x, y, z, c) {
    if (!this.inside(x, y, z)) return;
    this.data[this.index(x, y, z)] = c;
  }
  fillBox(x0, y0, z0, x1, y1, z1, c) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) this.set(x, y, z, c);
      }
    }
  }
}

const AO_LEVELS = [0.5, 0.68, 0.85, 1.0];

// face directions: n = normal axis, u/v = plane axes chosen so u x v = n (CCW from outside)
const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], sign: 1 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], sign: -1 },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], sign: 1 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], sign: -1 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], sign: 1 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], sign: -1 },
];

function axisIndex(a) { return a[0] !== 0 ? 0 : (a[1] !== 0 ? 1 : 2); }

// Greedy-mesh a VoxelGrid. offset = world translation baked into positions.
// Returns typed arrays: positions (float32), normals (int8), colors (uint8 rgba), indices (uint32).
function meshGrid(grid, offset) {
  const W = grid.w, H = grid.h, D = grid.d, data = grid.data;
  const dims = [W, H, D];
  function get(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return 0;
    return data[x + W * (z + D * y)];
  }

  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  let vcount = 0;

  const c = [0, 0, 0], cn = [0, 0, 0], su = [0, 0, 0], sv = [0, 0, 0], sd = [0, 0, 0];
  const ao = [0, 0, 0, 0];

  for (let f = 0; f < 6; f++) {
    const face = FACES[f];
    const nA = axisIndex(face.n), uA = axisIndex(face.u), vA = axisIndex(face.v);
    const dimN = dims[nA], dimU = dims[uA], dimV = dims[vA];
    const sign = face.sign;

    const maskColor = new Int16Array(dimU * dimV);
    const maskAO = new Uint8Array(dimU * dimV * 4);
    const visited = new Uint8Array(dimU * dimV);

    for (let s = 0; s < dimN; s++) {
      maskColor.fill(0);
      visited.fill(0);
      let any = false;
      for (let i = 0; i < dimU; i++) {
        for (let j = 0; j < dimV; j++) {
          c[nA] = s; c[uA] = i; c[vA] = j;
          const solid = get(c[0], c[1], c[2]);
          if (!solid) continue;
          cn[nA] = s + sign; cn[uA] = i; cn[vA] = j;
          if (get(cn[0], cn[1], cn[2]) !== 0) continue;
          const layer = s + sign;
          for (let k = 0; k < 4; k++) {
            const du = (k === 1 || k === 2) ? 1 : 0;
            const dv = (k >= 2) ? 1 : 0;
            su[nA] = layer; su[uA] = i + (du ? 1 : -1); su[vA] = j + (dv ? 0 : -1);
            sv[nA] = layer; sv[uA] = i + (du ? 0 : -1); sv[vA] = j + (dv ? 1 : -1);
            sd[nA] = layer; sd[uA] = i + (du ? 1 : -1); sd[vA] = j + (dv ? 1 : -1);
            const s1 = get(su[0], su[1], su[2]) ? 1 : 0;
            const s2 = get(sv[0], sv[1], sv[2]) ? 1 : 0;
            const sc = get(sd[0], sd[1], sd[2]) ? 1 : 0;
            ao[k] = (s1 && s2) ? 0 : 3 - (s1 + s2 + sc);
          }
          const mi = i + j * dimU;
          maskColor[mi] = solid;
          maskAO[mi * 4] = ao[0]; maskAO[mi * 4 + 1] = ao[1]; maskAO[mi * 4 + 2] = ao[2]; maskAO[mi * 4 + 3] = ao[3];
          any = true;
        }
      }
      if (!any) continue;

      for (let j = 0; j < dimV; j++) {
        for (let i = 0; i < dimU; ) {
          const mi = i + j * dimU;
          if (visited[mi] || maskColor[mi] === 0) { i++; continue; }
          const color = maskColor[mi];
          const a0 = maskAO[mi * 4], a1 = maskAO[mi * 4 + 1], a2 = maskAO[mi * 4 + 2], a3 = maskAO[mi * 4 + 3];
          let w = 1;
          while (i + w < dimU) {
            const nmi = (i + w) + j * dimU;
            if (visited[nmi] || maskColor[nmi] !== color) break;
            if (maskAO[nmi * 4] !== a0 || maskAO[nmi * 4 + 1] !== a1 || maskAO[nmi * 4 + 2] !== a2 || maskAO[nmi * 4 + 3] !== a3) break;
            w++;
          }
          let h = 1;
          heightLoop: while (j + h < dimV) {
            for (let k = 0; k < w; k++) {
              const cmi = (i + k) + (j + h) * dimU;
              if (visited[cmi] || maskColor[cmi] !== color) break heightLoop;
              if (maskAO[cmi * 4] !== a0 || maskAO[cmi * 4 + 1] !== a1 || maskAO[cmi * 4 + 2] !== a2 || maskAO[cmi * 4 + 3] !== a3) break heightLoop;
            }
            h++;
          }
          for (let jj = 0; jj < h; jj++) {
            for (let ii = 0; ii < w; ii++) visited[(i + ii) + (j + jj) * dimU] = 1;
          }
          const faceCoord = sign > 0 ? s + 1 : s;
          const pal = PAL[color];
          const e = pal.e ? 255 : 0;
          const base = vcount;
          const aoCell = [
            [i, j, 0],
            [i + w - 1, j, 1],
            [i + w - 1, j + h - 1, 2],
            [i, j + h - 1, 3],
          ];
          const cornerUV = [[i, j], [i + w, j], [i + w, j + h], [i, j + h]];
          for (let k = 0; k < 4; k++) {
            const p = [0, 0, 0];
            p[nA] = faceCoord; p[uA] = cornerUV[k][0]; p[vA] = cornerUV[k][1];
            positions.push(p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]);
            normals.push(face.n[0], face.n[1], face.n[2]);
            const m2 = aoCell[k][0] + aoCell[k][1] * dimU;
            const bright = AO_LEVELS[maskAO[m2 * 4 + aoCell[k][2]]];
            colors.push(
              Math.round(pal.c[0] * bright),
              Math.round(pal.c[1] * bright),
              Math.round(pal.c[2] * bright),
              e
            );
            vcount++;
          }
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          i += w;
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Int8Array(normals),
    colors: new Uint8Array(colors),
    indices: new Uint32Array(indices),
    vertexCount: vcount,
  };
}
