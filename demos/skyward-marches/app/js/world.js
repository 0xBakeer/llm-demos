import { rng, hash3, lerp, V } from './math.js';
import { M, VoxelGrid, color } from './voxel.js';
import { buildNearWorld } from './near.js';
import { buildShipModels } from './models.js';
import {
  terrain, roots, flatten, terrace, tower, hipRoof, house, tree,
  windmill, column, battlements, addFlag, chalet, fir, copperDome, pier, marketStall, crane,
} from './construction.js';

const SPECS = [
  { name: 'Westwood Orchards', pos: [-170, 45, -90], scale: 2, r: 24, type: 'orchard', seed: 21 },
  { name: 'Highreach Citadel', pos: [210, 95, -170], scale: 1.8, r: 28, type: 'citadel', seed: 22 },
  { name: 'Emberharbor', pos: [-280, 15, 150], scale: 2, r: 30, type: 'harbor', seed: 23 },
  { name: 'The Ruined Observatory', pos: [330, 55, 170], scale: 2, r: 25, type: 'observatory', seed: 24 },
  { name: 'The Old Cider Mill', pos: [-520, 260, -520], scale: 3, r: 24, type: 'mill', seed: 25 },
  { name: 'Crown Beyond Clouds', pos: [470, 150, -390], scale: 3, r: 28, type: 'castle', seed: 26 },
  { name: 'The Sunken Archive', pos: [-480, -45, 330], scale: 3, r: 25, type: 'crystal', seed: 27 },
  { name: 'Northwind Peaks', pos: [40, 300, -480], scale: 3, r: 22, type: 'alpine', seed: 28 },
  { name: 'Vesper Keep', pos: [-120, 150, 280], scale: 2, r: 20, type: 'castle', seed: 29 },
  { name: 'The Amethyst Deep', pos: [380, -40, -80], scale: 2, r: 20, type: 'crystal', seed: 30 },
  { name: 'Saffron Mill', pos: [-350, 190, 40], scale: 2, r: 22, type: 'mill', seed: 31 },
  { name: 'Copperhaven', pos: [560, 60, 280], scale: 3, r: 26, type: 'port', seed: 32 },
  { name: 'Westermark', pos: [-920, 30, -460], scale: 3, r: 30, type: 'castle', seed: 33 },
  { name: 'The Broken Causeway', pos: [180, -90, 420], scale: 3, r: 24, type: 'ruins', seed: 34 },
  { name: 'Hollow Star', pos: [-80, -120, -420], scale: 3, r: 22, type: 'crystal', seed: 35 },
  { name: 'The White Sentinel', pos: [650, 180, -180], scale: 3, r: 25, type: 'alpine', seed: 36, castle: true },
  { name: 'Rosery Town', pos: [-680, 140, 420], scale: 3, r: 28, type: 'town', seed: 37 },
  { name: 'Aerie of Bells', pos: [420, 240, 450], scale: 3, r: 22, type: 'castle', seed: 38 },
  { name: 'Cloudmill Rest', pos: [-220, 320, -520], scale: 3, r: 20, type: 'mill', seed: 39 },
  { name: 'The Hanging Gardens', pos: [40, 60, 520], scale: 2, r: 18, type: 'garden', seed: 40 },
  { name: 'Kingless Court', pos: [-540, -100, -420], scale: 3, r: 24, type: 'ruins', seed: 41 },
  { name: 'Farwater', pos: [740, 20, 40], scale: 3, r: 24, type: 'harbor', seed: 42 },
  { name: 'The Pale Crown', pos: [-760, 220, -40], scale: 3, r: 26, type: 'alpine', seed: 43, castle: true },
  { name: 'The Lower Constellation', pos: [260, -140, -540], scale: 3, r: 20, type: 'crystal', seed: 44 },
  { name: 'Mossbell', pos: [-300, 20, 580], scale: 3, r: 24, type: 'town', seed: 45 },
  { name: 'The Far Ruin', pos: [600, -80, 550], scale: 3, r: 22, type: 'ruins', seed: 46 },
  { name: 'The First Step', pos: [0, 340, -600], scale: 2, r: 15, type: 'garden', seed: 47 },
  { name: 'The Far Needle', pos: [-360, 110, -720], scale: 2, r: 8, type: 'crag', seed: 48 },
  { name: 'Eastwind Crag', pos: [520, 210, -820], scale: 3, r: 9, type: 'crag', seed: 49 },
  { name: 'The Blue Tooth', pos: [-260, 170, -980], scale: 3, r: 7, type: 'crag', seed: 50 },
  { name: 'Horizon Fang', pos: [780, 120, -1050], scale: 4, r: 10, type: 'crag', seed: 51 },
  { name: 'The Last Step', pos: [-820, 110, -980], scale: 3, r: 9, type: 'crag', seed: 52 },
  { name: 'Vesper Needle', pos: [220, 280, -1180], scale: 4, r: 7, type: 'crag', seed: 53 },
];

function crag(g, cx, cz, base, height, radius, seed) {
  for (let y = 0; y <= height; y++) {
    const t = y / (height + 1);
    const r = Math.max(0.55, radius * (1 - t) * (0.90 + Math.sin(y * 1.7 + seed) * 0.10));
    const ox = Math.round(Math.sin(y * 0.43 + seed) * 1.4 * t);
    const oz = Math.round(Math.cos(y * 0.37 + seed) * 1.2 * t);
    g.cylinder(cx + ox, cz + oz, base + y, base + y, r, (x, yy, z) => {
      const n = hash3(x, yy, z, seed);
      if (y > height * 0.62 || n > 0.86) return M.SNOW;
      if (n < 0.18) return M.ROCK_DARK;
      return (yy + seed) % 5 === 0 ? M.ROCK_LIGHT : M.ALPINE;
    });
  }
  g.ellipsoid(cx, base + height, cz, 1.8, 1.2, 1.8, M.SNOW);
}

function citadelStep(g, cx, cz, w, d, bottom, top) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  g.box(x0, bottom, z0, x1, top, z1, (x, y, z) => {
    if (y === top) return M.PATH;
    const outer = x <= x0 + 1 || x >= x1 - 1 || z <= z0 + 1 || z >= z1 - 1;
    if (!outer) return M.ROCK_DARK;
    if ((y - bottom) % 6 === 0) return M.IVORY_DARK;
    return (x + z) % 4 === 0 ? M.ROCK_LIGHT : M.PLASTER;
  });
  g.box(x0, top, z1, x1, top, z1, M.GOLD_SEAM);
  battlements(g, cx, cz, w, d, top + 1, M.ROCK_LIGHT);
}

function citadelTower(g, ctx, x, base, z, radius, height, roofHeight, flag = M.BANNER_GOLD) {
  return tower(g, x, base, z, radius, height, roofHeight, ctx, {
    mat: M.PLASTER, roof: M.BANNER_RED, roofLight: M.CORAL, roofDark: M.HULL_RED,
    flag, flagScale: 0.65,
  });
}

function highreachCitadel(g, spec, ctx) {
  flatten(g, -24, 2, 11, 10, 12, M.SNOW);
  flatten(g, 23, 10, 11, 10, 12, M.SNOW);
  terrain(g, 2, 27, 18, 12, 6, 12, spec.seed + 60, 'alpine');
  roots(g, 2, 27, 18, 12, spec.seed + 61, 16, 8);
  const crags = [
    [-23, -12, 24, 7], [20, -15, 28, 7], [-25, 18, 18, 6],
    [25, 22, 20, 6], [0, -25, 26, 7], [32, -2, 10, 5],
  ];
  crags.forEach(([x, z, height, radius], i) => crag(g, x, z, 8, height, radius, spec.seed * 10 + i));

  citadelStep(g, 0, 4, 36, 28, 8, 14);
  citadelStep(g, 0, 1, 26, 20, 14, 22);
  citadelStep(g, 0, -3, 18, 14, 22, 30);

  const approach = [
    [-4, 9, 38], [8, 10, 34], [18, 11, 28], [10, 12, 23],
    [-6, 13, 22], [0, 14, 18], [-10, 16, 14], [-10, 19, 8],
    [0, 22, 6], [10, 24, 5], [10, 27, 1], [6, 30, 3],
  ];
  for (let i = 0; i < approach.length; i++) {
    const p = approach[i];
    g.box(p[0] - 2, p[1], p[2] - 2, p[0] + 2, p[1] + 3, p[2] + 2, M.AIR);
    if (i > 0) {
      const q = approach[i - 1];
      for (const lift of [2, 3]) g.line([q[0], q[1] + lift, q[2]], [p[0], p[1] + lift, p[2]], M.AIR, 2);
      g.line(q, p, M.PATH, 1);
    } else g.line(p, p, M.PATH, 1);
    if (p[1] > 10) g.line([p[0], 8, p[2]], [p[0], p[1] - 1, p[2]], M.ROCK_DARK, 0);
    if (i % 2 === 0) {
      const x = p[0] + 2;
      g.line([x, p[1], p[2]], [x, p[1] + 3, p[2]], M.GOLD_SEAM, 0);
      g.set(x, p[1] + 3, p[2], M.EMBER);
    }
  }

  citadelTower(g, ctx, -17, 14, -9, 2.3, 10, 5);
  citadelTower(g, ctx, 17, 14, -9, 2.3, 10, 5, M.BANNER_RED);
  citadelTower(g, ctx, -4, 14, 17, 1.8, 7, 4, M.BANNER_RED);
  citadelTower(g, ctx, 4, 14, 17, 1.8, 7, 4);
  g.box(-2, 15, 16, 2, 19, 18, M.AIR);
  g.box(-3, 20, 17, 3, 20, 18, M.GOLD_SEAM);
  citadelTower(g, ctx, -12, 22, -8, 2, 8, 4, M.BANNER_RED);
  citadelTower(g, ctx, 12, 22, -8, 2, 8, 4);

  g.box(-6, 31, -8, 6, 39, -1, (x, y) => (y - 31) % 4 === 0 ? M.IVORY_DARK : M.PLASTER);
  for (const x of [-4, 0, 4]) g.box(x, 34, -1, x, 36, 0, M.WINDOW);
  g.box(-6, 39, -8, 6, 39, -1, M.GOLD_SEAM);
  hipRoof(g, 0, 40, -4, 15, 11, 6, M.BANNER_RED, M.CORAL, M.HULL_RED);
  citadelTower(g, ctx, -7, 31, -8, 2.2, 13, 6, M.BANNER_RED);
  citadelTower(g, ctx, 7, 31, -8, 2.2, 16, 6);
  const beaconTop = citadelTower(g, ctx, 0, 31, 2, 2.6, 18, 0);
  g.cylinder(0, 2, beaconTop + 1, beaconTop + 2, 2, M.GOLD_SEAM);
  g.box(-1, beaconTop + 3, 1, 1, beaconTop + 4, 3, M.EMBER);
  ctx.smoke.push(g.worldCenter(0, beaconTop + 7, 2));

  chalet(g, -24, 12, 2, 7, 6, 4, 2201, ctx);
  chalet(g, 23, 12, 10, 7, 6, 5, 2202, ctx);
  chalet(g, 12, 14, 14, 6, 5, 4, 2203, ctx);
  citadelTower(g, ctx, 32, 19, -2, 3, 12, 5, M.BANNER_RED);

  const firSites = [
    [-27, -8], [-19, -15], [16, -18], [24, -11], [-28, 16], [-20, 22],
    [28, 18], [22, 26], [-8, -24], [6, -25],
  ];
  firSites.forEach(([x, z], i) => {
    const high = g.highest(x, z, 55);
    if (high !== null && high < 45) fir(g, x, high + 1, z, 0.70 + (i % 3) * 0.12, 2300 + i, true);
  });

  g.box(12, 23, -4, 14, 26, 0, M.AIR);
  g.box(29, 24, -3, 31, 27, -1, M.AIR);
  let previous = null;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = Math.round(lerp(13, 31, t));
    const y = Math.round(24 - Math.sin(t * Math.PI) * 2);
    g.box(x, y, -4, x, y, 0, M.WOOD_LIGHT);
    const rails = [[x, y + 2, -5], [x, y + 2, 1]];
    if (previous) {
      for (let side = 0; side < 2; side++) g.line(previous[side], rails[side], M.ROOT, 0);
    }
    if (i % 4 === 0) {
      for (const z of [-5, 1]) g.line([x, y, z], [x, y + 2, z], M.WOOD, 0);
    }
    previous = rails;
  }
  for (const z of [-5, 1]) g.box(13, 24, z, 13, 28, z, M.GOLD_SEAM);
  addFlag(ctx, g, [13, 29, -5], M.BANNER_GOLD, 0.55);
}

function skylineCrag(g, spec) {
  const r = spec.r;
  const peaks = [
    [-r * 0.25, r * 0.08, r * 0.75, r * 0.28],
    [r * 0.22, -r * 0.18, r * 0.95, r * 0.24],
    [0, r * 0.30, r * 0.55, r * 0.22],
  ];
  peaks.forEach(([x, z, height, radius], index) => {
    crag(g, Math.round(x), Math.round(z), 8, Math.round(height + spec.seed % 3), Math.max(1.2, radius), spec.seed * 10 + index);
  });
}

function alpine(g, spec, ctx) {
  const r = spec.r;
  const peaks = [[-r * 0.28, 0, r * 0.55], [r * 0.25, r * 0.12, r * 0.72], [0, -r * 0.28, r * 0.48]];
  peaks.forEach(([x, z, h], i) => {
    const height = Math.round(h + (spec.seed % 5));
    for (let y = 0; y <= height; y++) {
      const radius = Math.max(0.5, r * 0.33 * (1 - y / (height + 1)));
      g.cylinder(Math.round(x), Math.round(z), 8 + y, 8 + y, radius, (xx, yy, zz) => {
        if (y > height * 0.68) return (xx + zz + y) % 4 === 0 ? M.ALPINE : M.SNOW;
        return (yy + xx) % 6 === 0 ? M.ROCK_DARK : M.ALPINE;
      });
    }
    if (i === 1 && spec.castle) tower(g, Math.round(x), 8 + height + 1, Math.round(z), 2.2, 8, 5, ctx, { flag: M.BANNER_BLUE, flagScale: 0.6 });
  });
  if (spec.castle) {
    terrace(g, 0, 0, r * 0.75, r * 0.55, 6, 12);
    tower(g, 0, 13, 0, 3, 17, 9, ctx, { flag: M.BANNER_GOLD });
    tower(g, -r * 0.22, 13, 0, 2.2, 11, 6, ctx, { flag: M.BANNER_RED, flagScale: 0.6 });
  } else {
    for (let i = 0; i < 8; i++) tree(g, Math.round((i % 4 - 1.5) * r * 0.18), 9, Math.round((Math.floor(i / 4) - 0.5) * r * 0.2), 0.5, spec.seed * 10 + i);
  }
}

function castle(g, spec, ctx) {
  const r = spec.r;
  flatten(g, 0, 0, r * 1.25, r, 9, M.GRASS_DARK);
  terrace(g, 0, 0, r * 1.1, r * 0.82, 5, 13);
  g.box(-r * 0.28, 14, -r * 0.18, r * 0.28, 23, r * 0.18, M.IVORY);
  hipRoof(g, 0, 24, 0, r * 0.55, r * 0.35, 7, M.ROOF);
  tower(g, 0, 14, 0, 3.4, 22, 11, ctx, { flag: M.BANNER_GOLD });
  tower(g, -r * 0.38, 14, r * 0.18, 2.6, 14, 8, ctx, { flag: M.BANNER_RED, flagScale: 0.65 });
  tower(g, r * 0.38, 14, r * 0.18, 2.6, 18, 0, ctx, { flag: M.BANNER_BLUE, flagScale: 0.65 });
  tower(g, 0, 14, -r * 0.32, 2.4, 12, 7, ctx, { flag: M.BANNER_RED, flagScale: 0.6 });
  battlements(g, 0, 0, r * 0.65, r * 0.42, 24, M.IVORY_LIGHT);
  for (const side of [-1, 1]) house(g, Math.round(side * r * 0.55), 10, Math.round(r * 0.42), 5, 5, 4, spec.seed + side, ctx, M.ROOF_TEAL);
}

function orchard(g, spec, ctx, millOnly = false) {
  const r = spec.r;
  flatten(g, 0, 0, r * 1.3, r, 9, M.GRASS);
  for (let z = -Math.floor(r * 0.55); z <= r * 0.55; z += 5) {
    for (let x = -Math.floor(r * 0.65); x <= r * 0.65; x += 5) {
      if (Math.abs(x) < 5 && Math.abs(z) < 5) continue;
      tree(g, Math.round(x), 10, Math.round(z), 0.48, spec.seed * 100 + x * 7 + z, true);
      if ((x + z) % 3 === 0) g.set(Math.round(x + 2), 10, Math.round(z), M.CORAL);
    }
  }
  windmill(g, Math.round(r * 0.42), 10, Math.round(-r * 0.28), ctx, spec.seed * 0.17);
  house(g, -4, 10, 2, 7, 6, 5, spec.seed * 3, ctx, M.ROOF_TEAL);
  if (!millOnly) {
    house(g, Math.round(-r * 0.45), 10, Math.round(r * 0.35), 6, 5, 4, spec.seed * 4, ctx);
    g.box(-2, 10, -r * 0.7, 2, 10, r * 0.7, M.PATH);
  }
}

function harbor(g, spec, ctx) {
  const r = spec.r;
  flatten(g, 0, 0, r * 1.2, r * 0.9, 9, M.SAND);
  for (let i = 0; i < 5; i++) {
    const x = Math.round((i - 2) * r * 0.25);
    house(g, x, 10, Math.round(-r * 0.25), 6, 5, 4 + i % 3, spec.seed * 10 + i, ctx, i % 2 ? M.ROOF_TEAL : M.ROOF);
  }
  g.line([0, 10, Math.round(r * 0.25)], [0, 10, Math.round(r * 1.35)], M.WOOD_LIGHT, 1);
  g.line([Math.round(-r * 0.45), 10, Math.round(r * 0.85)], [Math.round(r * 0.45), 10, Math.round(r * 0.85)], M.WOOD_LIGHT, 1);
  for (const z of [r * 0.45, r * 0.85, r * 1.25]) {
    for (const x of [-r * 0.35, r * 0.35]) g.line([Math.round(x), 2, Math.round(z)], [Math.round(x), 12, Math.round(z)], M.WOOD, 0);
  }
  const lx = Math.round(r * 0.48), lz = Math.round(-r * 0.25);
  tower(g, lx, 10, lz, 2.5, 17, 0, ctx, { flag: M.BANNER_RED, flagScale: 0.55, mat: M.PLASTER });
  g.box(lx - 1, 28, lz - 1, lx + 1, 30, lz + 1, M.EMBER);
  g.box(lx - 2, 31, lz - 2, lx + 2, 31, lz + 2, M.ROOF_DARK);
  for (let i = 0; i < 6; i++) g.box(Math.round(-r * 0.6 + i * 3), 10, Math.round(r * 0.55), Math.round(-r * 0.6 + i * 3) + 1, 11, Math.round(r * 0.55) + 1, M.WOOD);
}

function domedHall(g, ctx, cx, base, cz, w, d, h, radius, height, seed) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  g.box(x0, base, z0, x1, base + h, z1, (x, y) => (y - base) % 4 === 0 ? M.IVORY_DARK : M.PLASTER);
  for (let x = x0 + 2; x < x1 - 1; x += 3) g.box(x, base + 2, z1, x + 1, base + 3, z1 + 1, M.WINDOW);
  g.box(Math.round(cx - 1), base, z1, Math.round(cx + 1), base + 3, z1 + 1, M.WOOD);
  g.box(x0, base + h, z0, x1, base + h, z1, M.GOLD_SEAM);
  const spire = copperDome(g, cx, base + h + 1, cz, radius, height);
  addFlag(ctx, g, [Math.round(cx), spire, Math.round(cz)], seed % 2 ? M.BANNER_GOLD : M.BANNER_RED, 0.55);
}

function greenPort(g, spec, ctx) {
  flatten(g, 0, -4, 44, 30, 10, M.GRASS);
  flatten(g, 0, 14, 48, 8, 10, M.SAND);
  domedHall(g, ctx, 0, 10, -8, 16, 12, 7, 6, 6, spec.seed);
  domedHall(g, ctx, -15, 10, -3, 9, 8, 5, 4, 4, spec.seed + 1);
  domedHall(g, ctx, 15, 10, -5, 10, 8, 5, 4, 5, spec.seed + 2);
  const houses = [[-21, -14], [21, -15], [-23, 5], [23, 3], [-9, -18], [10, -19]];
  houses.forEach(([x, z], i) => house(g, x, 10, z, 6, 5, 4 + (i % 2), 2500 + i, ctx, M.ROOF_TEAL));

  const stallColors = [
    [M.CORAL, M.WHITE], [M.BANNER_GOLD, M.WHITE], [M.ROOF_TEAL, M.WHITE],
    [M.BANNER_RED, M.BANNER_GOLD], [M.CORAL, M.BANNER_GOLD],
  ];
  const stalls = [[-17, 12], [-8, 14], [0, 12], [8, 14], [17, 12]];
  stalls.forEach(([x, z], i) => marketStall(g, x, 10, z, 5, 3, stallColors[i][0], stallColors[i][1]));

  for (const x of [-14, 0, 14]) pier(g, x, 16, 38, 10);
  g.box(-16, 9, 31, 16, 10, 33, M.WOOD_LIGHT);
  for (const x of [-16, 16]) {
    for (const z of [31, 33]) g.line([x, 2, z], [x, 12, z], M.WOOD, 0);
  }
  crane(g, -14, 11, 25, 1);
  crane(g, 14, 11, 28, -1);

  for (const z of [24, 36]) {
    g.box(-15, 10, z, -13, 13, z, M.WOOD);
    g.line([-14, 13, z], [-8, 16, z], M.ROOT, 0);
  }
  g.line([-14, 11, 30], [-8, 17, 28], M.WOOD_LIGHT, 1);
  g.line([-14, 14, 30], [-8, 20, 28], M.GOLD_SEAM, 0);

  const greenSites = [[-25, -3], [25, -4], [-14, -15], [14, -14], [-4, 4], [5, 5], [-20, 18], [20, 18]];
  greenSites.forEach(([x, z], i) => {
    const high = g.highest(x, z, 40);
    if (high !== null && high < 20) tree(g, x, high + 1, z, 0.75 + (i % 3) * 0.12, 2600 + i, i % 3 === 0);
  });
  for (const [i, x] of [-14, 0, 14].entries()) {
    g.line([x, 10, 38], [x, 17, 38], M.GOLD_SEAM, 0);
    addFlag(ctx, g, [x, 17, 38], i % 2 ? M.BANNER_GOLD : M.BANNER_RED, 0.50);
  }
}

function observatory(g, spec, ctx) {
  const r = spec.r;
  flatten(g, 0, 0, r * 1.25, r, 9, M.RUIN);
  const radius = r * 0.48;
  const points = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    if ((i >= 3 && i <= 5) || i === 11) { points.push(null); continue; }
    const x = Math.round(Math.cos(a) * radius), z = Math.round(Math.sin(a) * radius);
    const h = 6 + (i * 7 % 5);
    column(g, x, 10, z, h, 1, M.RUIN);
    points.push([x, 10 + h, z]);
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (a && b && i % 3 !== 0) g.line(a, b, M.RUIN, 0);
  }
  const domeR = r * 0.42;
  g.ellipsoid(0, 17, 0, domeR, domeR * 0.72, domeR, M.RUIN);
  g.ellipsoid(0, 17, 0, Math.max(1, domeR - 1.2), domeR * 0.72 - 1.2, Math.max(1, domeR - 1.2), M.AIR);
  g.box(-Math.ceil(domeR + 2), Math.floor(17 - domeR), -Math.ceil(domeR + 2), Math.ceil(domeR + 2), 16, Math.ceil(domeR + 2), M.AIR);
  g.box(-Math.ceil(domeR + 2), 17, 0, Math.ceil(domeR + 2), Math.ceil(17 + domeR), Math.ceil(domeR + 2), M.AIR);
  g.cylinder(0, 0, 16, 17, domeR, M.RUIN);
  g.cylinder(0, 0, 16, 17, Math.max(1, domeR - 1), M.AIR);
  for (const azimuth of [Math.PI, Math.PI * 1.33, Math.PI * 1.66, Math.PI * 2]) {
    let previous = null;
    for (let step = 0; step <= 12; step++) {
      const polar = step / 12 * Math.PI * 0.5;
      const radius = domeR * Math.cos(polar);
      const point = [Math.round(Math.cos(azimuth) * radius), Math.round(17 + domeR * 0.72 * Math.sin(polar)), Math.round(Math.sin(azimuth) * radius)];
      if (previous) g.line(previous, point, M.IVORY_DARK, 0);
      previous = point;
    }
  }
  g.line([-2, 17, 0], [Math.round(r * 0.38), Math.round(17 + r * 0.42), Math.round(r * 0.18)], M.METAL, 1);
  g.ellipsoid(Math.round(r * 0.38), Math.round(17 + r * 0.42), Math.round(r * 0.18), 1.2, 1.2, 1.2, M.CRYSTAL_CYAN);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    g.set(Math.round(Math.cos(a) * r * 0.7), 10, Math.round(Math.sin(a) * r * 0.7), i % 2 ? M.CRYSTAL_VIOLET : M.GOLD_SEAM);
  }
}

function ruins(g, spec, ctx, crystal = false) {
  const r = spec.r;
  const random = rng(spec.seed * 91);
  flatten(g, 0, 0, r, r * 0.8, 9, crystal ? M.GRASS_DARK : M.RUIN);
  for (let i = 0; i < 14; i++) {
    const x = Math.round((random() - 0.5) * r * 1.25);
    const z = Math.round((random() - 0.5) * r);
    const h = 3 + Math.floor(random() * 10);
    column(g, x, 10, z, h, random() > 0.7 ? 2 : 1, crystal ? M.ROCK_DARK : M.RUIN);
    if (random() > 0.55) g.line([x, 10 + h, z], [x + Math.round((random() - 0.5) * 8), 10 + h, z + Math.round((random() - 0.5) * 8)], M.RUIN, 0);
  }
  for (const side of [-1, 1]) {
    const x = side * Math.round(r * 0.35);
    column(g, x, 10, 0, 10, 1, M.RUIN);
  }
  g.line([-Math.round(r * 0.35), 20, 0], [-2, 24, 0], M.RUIN, 1);
  g.line([2, 24, 0], [Math.round(r * 0.35), 20, 0], M.RUIN, 1);
  if (crystal) {
    g.ellipsoid(0, -5, 0, r * 0.42, 8, r * 0.35, M.AIR);
    for (let i = 0; i < 12; i++) {
      const x = Math.round((random() - 0.5) * r);
      const z = Math.round((random() - 0.5) * r * 0.8);
      const y = Math.round(-12 + random() * 15);
      const mat = i % 4 === 0 ? M.CRYSTAL_PINK : (i % 2 ? M.CRYSTAL_CYAN : M.CRYSTAL_VIOLET);
      g.ellipsoid(x, y, z, 0.8 + random() * 0.7, 1.5 + random() * 2, 0.8 + random() * 0.7, mat);
    }
    for (let i = 0; i < 3; i++) g.ellipsoid(Math.round((random() - 0.5) * r), Math.round(-28 - random() * 12), Math.round((random() - 0.5) * r), 1.5, 2, 1.5, M.CRYSTAL_VIOLET);
  }
}

function town(g, spec, ctx, garden = false) {
  const r = spec.r;
  flatten(g, 0, 0, r * 1.25, r, 9, garden ? M.GRASS : M.PATH);
  const random = rng(spec.seed * 17);
  for (let i = 0; i < (garden ? 4 : 10); i++) {
    const x = Math.round((random() - 0.5) * r * 1.2);
    const z = Math.round((random() - 0.5) * r * 0.8);
    if (garden) tree(g, x, 10, z, 0.65, spec.seed * 30 + i, true);
    else house(g, x, 10, z, 5 + Math.floor(random() * 3), 5, 4 + Math.floor(random() * 3), spec.seed * 30 + i, ctx, i % 3 ? M.ROOF : M.ROOF_TEAL);
  }
  if (!garden) tower(g, 0, 10, 0, 3, 15, 8, ctx, { flag: M.BANNER_GOLD });
  else {
    windmill(g, Math.round(r * 0.35), 10, 0, ctx, spec.seed * 0.1);
    for (let i = 0; i < 20; i++) g.set(Math.round((random() - 0.5) * r), 10, Math.round((random() - 0.5) * r), i % 2 ? M.CORAL : M.BANNER_GOLD);
  }
}

function makeDistant(spec, ctx) {
  const r = spec.r;
  const g = new VoxelGrid([-r - 14, -46, -r - 14], [r + 14, 62, r + 14], spec.scale, spec.pos, 96);
  g.name = spec.name;
  const style = (spec.type === 'alpine' || spec.type === 'citadel' || spec.type === 'crag') ? 'alpine' : (spec.type === 'harbor' ? 'sand' : (spec.type === 'crystal' ? 'wild' : 'green'));
  terrain(g, 0, 0, r, r * 0.78, 8, 24, spec.seed, style);
  roots(g, 0, 0, r, r * 0.78, spec.seed * 13, 14, 8);
  if (spec.type === 'citadel') highreachCitadel(g, spec, ctx);
  else if (spec.type === 'crag') skylineCrag(g, spec);
  else if (spec.type === 'alpine') alpine(g, spec, ctx);
  else if (spec.type === 'castle') castle(g, spec, ctx);
  else if (spec.type === 'orchard') orchard(g, spec, ctx);
  else if (spec.type === 'mill') orchard(g, spec, ctx, true);
  else if (spec.type === 'port') greenPort(g, spec, ctx);
  else if (spec.type === 'harbor') harbor(g, spec, ctx);
  else if (spec.type === 'observatory') observatory(g, spec, ctx);
  else if (spec.type === 'ruins') ruins(g, spec, ctx, false);
  else if (spec.type === 'crystal') ruins(g, spec, ctx, true);
  else if (spec.type === 'town') town(g, spec, ctx, false);
  else town(g, spec, ctx, true);
  if (['orchard', 'harbor', 'garden', 'castle'].includes(spec.type) && spec.seed % 2 === 0) {
    ctx.waterfalls.push({
      pos: g.worldCenter(Math.round(r * 0.55), 10, Math.round(r * 0.5)),
      length: 34 * spec.scale, width: 2.5 * spec.scale, count: 70,
      drift: [4 * spec.scale, 7 * spec.scale], phase: spec.seed,
    });
  }
  if (spec.seed % 3 === 0) ctx.cloudSeeds.push({ pos: [spec.pos[0], spec.pos[1] - 38 * spec.scale, spec.pos[2]], radius: r * spec.scale * 0.8, count: 7, kind: 0 });
  ctx.grids.push(g);
  return g;
}

function makeCloudBanks() {
  return [
    { pos: [-298, -170, 0], rx: 85, rz: 55, height: 27, step: 11, seed: 11, phase: 0.2, drift: 15 },
    { pos: [-599, -160, -183], rx: 107, rz: 69, height: 34, step: 13, seed: 12, phase: 1.1, drift: 18 },
    { pos: [113, -140, -443], rx: 91, rz: 59, height: 33, step: 11, seed: 13, phase: 2.0, drift: 16 },
    { pos: [-236, -190, -633], rx: 104, rz: 67, height: 34, step: 13, seed: 14, phase: 2.8, drift: 20 },
    { pos: [114, -180, -257], rx: 88, rz: 57, height: 26, step: 11, seed: 15, phase: 3.7, drift: 14 },
    { pos: [-75, -190, -105], rx: 84, rz: 54, height: 23, step: 11, seed: 16, phase: 4.5, drift: 12 },
    { pos: [-704, -190, -586], rx: 114, rz: 74, height: 34, step: 14, seed: 17, phase: 5.2, drift: 22 },
    { pos: [-120, -190, -939], rx: 123, rz: 80, height: 34, step: 15, seed: 18, phase: 5.9, drift: 24 },
    { pos: [680, -140, 450], rx: 80, rz: 52, height: 28, step: 10, seed: 19, phase: 0.7, drift: 16 },
    { pos: [400, -170, 560], rx: 95, rz: 60, height: 30, step: 12, seed: 20, phase: 1.8, drift: 18 },
    { pos: [-500, -150, 50], rx: 75, rz: 48, height: 26, step: 10, seed: 21, phase: 2.9, drift: 14 },
    { pos: [380, -150, -420], rx: 85, rz: 55, height: 28, step: 11, seed: 22, phase: 4.1, drift: 17 },
  ];
}

function makeClouds(ctx) {
  const random = rng(424242);
  const clouds = [];
  function puff(pos, size, alpha, kindValue = 0, tint = 0) {
    clouds.push({
      pos, size,
      color: tint ? color(M.CLOUD_SHADE) : color(M.CLOUD),
      alpha,
      phase: random() * Math.PI * 2,
      speed: 0.025 + random() * 0.045,
      kind: kindValue,
    });
  }
  for (const seed of ctx.cloudSeeds) {
    for (let i = 0; i < seed.count; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * seed.radius;
      const pos = [seed.pos[0] + Math.cos(a) * r, seed.pos[1] + (random() - 0.5) * seed.radius * 0.35, seed.pos[2] + Math.sin(a) * r];
      const s = seed.radius * (0.35 + random() * 0.55);
      puff(pos, [s * 1.5, s * 0.55], 0.10 + random() * 0.16, seed.kind, random() > 0.75 ? 1 : 0);
    }
  }
  for (const pos of ctx.smoke) {
    for (let i = 0; i < 3; i++) puff([pos[0] + i * 1.5, pos[1] + i * 2.2, pos[2]], [2.5 + i, 1.8 + i * 0.5], 0.14 - i * 0.025, 0, 1);
  }
  for (let i = 0; i < 28; i++) {
    const pos = [(random() - 0.5) * 1500, -90 + random() * 330, (random() - 0.5) * 1500];
    const s = 25 + random() * 55;
    puff(pos, [s * 1.8, s * 0.42], 0.035 + random() * 0.075, 0, random() > 0.8 ? 1 : 0);
  }
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    puff([Math.cos(a) * 8, -22 + Math.sin(a * 2) * 2, Math.sin(a) * 8], [3, 2], 0.10, 1, i % 2);
  }
  return clouds;
}

function shipRoutes() {
  const mooring = [536, 104, 370];
  return [
    { type: 'airship', scale: 0.75, speed: 0.010, phase: 0.00, points: [[110, 86, -5], [-30, 88, 80], [-150, 72, 15], [0, 68, -100], [170, 80, -45]] },
    { type: 'sailer', scale: 0.62, speed: 0.013, phase: 0.42, points: [[-90, 48, 65], [20, 52, 95], [115, 48, 45], [65, 44, -65], [-75, 46, -55]] },
    { type: 'skiff', scale: 1.35, speed: 0.014, phase: 0.15, points: [[-220, 70, -50], [-170, 82, -130], [-105, 68, -105], [-120, 58, -35], [-205, 62, -20]] },
    { type: 'airship', scale: 1.25, speed: 0.009, phase: 0.05, points: [[280, 185, -80], [370, 200, -240], [425, 175, -160], [355, 160, -40], [275, 168, -20]] },
    { type: 'sailer', scale: 1.85, speed: 0.011, phase: 0.28, points: [[-345, 42, 115], [-260, 50, 205], [-205, 38, 145], [-245, 30, 85], [-325, 34, 75]] },
    { type: 'skiff', scale: 1.2, speed: 0.016, phase: 0.72, points: [[430, 130, -110], [500, 150, -20], [520, 120, -90], [460, 110, -170], [390, 120, -180]] },
    { type: 'airship', scale: 2.25, speed: 0.008, phase: 0.38, points: [[390, 195, -350], [500, 215, -445], [565, 180, -355], [480, 165, -300], [385, 175, -295]] },
    { type: 'sailer', scale: 1.9, speed: 0.010, phase: 0.81, points: [[-540, -5, 300], [-455, 10, 385], [-405, -15, 315], [-465, -30, 260], [-545, -20, 245]] },
    { type: 'skiff', scale: 2.2, speed: 0.012, phase: 0.05, points: [[500, 95, 250], [610, 115, 330], [650, 85, 245], [575, 70, 205], [490, 80, 195]] },
    { type: 'airship', scale: 0.9, speed: 0, phase: 0, forward: [0, 0, 1], points: [mooring, mooring, mooring, mooring] },
  ];
}

export function buildWorld() {
  const ctx = {
    grids: [], flags: [], windmills: [], smoke: [], waterfalls: [],
    villagers: [], cloudSeeds: [], fireflies: [], gardenLight: [0, -38, 26],
    rootstar: null, nearGrid: null,
  };
  buildNearWorld(ctx);
  ctx.grids.unshift(ctx.nearGrid);
  for (const spec of SPECS) makeDistant(spec, ctx);
  const landmarks = [
    { name: 'Ivory Crown', pos: [145, 108, 178], target: [0, 55, -8] },
    { name: 'The Skybridge', pos: [176, 72, 68], target: [86, 39, -2] },
    { name: 'Cloudfall', pos: [-88, 12, 96], target: [-36, -18, 43] },
    { name: 'Westwood Orchards', pos: [-85, 92, 15], target: [-170, 62, -90] },
    { name: 'Highreach Citadel', pos: [280, 185, -45], target: [220, 148, -170] },
    { name: 'The Ruined Observatory', pos: [415, 105, 260], target: [330, 82, 170] },
    { name: 'Copperhaven', pos: [400, 150, 420], target: [550, 115, 335] },
    { name: 'Rootstar Hollow', pos: ctx.rootstar.view, target: ctx.rootstar.target, hidden: true },
  ];
  return {
    grids: ctx.grids,
    shipModels: buildShipModels(),
    flags: ctx.flags,
    windmills: ctx.windmills,
    waterfalls: ctx.waterfalls,
    villagers: ctx.villagers,
    fireflies: ctx.fireflies,
    gardenLight: ctx.gardenLight,
    clouds: makeClouds(ctx),
    cloudBanks: makeCloudBanks(),
    ships: shipRoutes(),
    landmarks,
    rootstar: ctx.rootstar,
    islandCount: ctx.grids.length,
  };
}
