import { lerp, rng, V } from './math.js';
import { M, VoxelGrid } from './voxel.js';
import {
  terrain, roots, flatten, terrace, stairs, tower, hipRoof, house,
  tree, deciduous, windmill, battlements, addFlag, column,
} from './construction.js';

function gatehouse(g, ctx) {
  tower(g, -7, 26, 25, 3.2, 12, 7, ctx, { flag: M.BANNER_GOLD, flagScale: 0.65 });
  tower(g, 7, 26, 25, 3.2, 15, 8, ctx, { flag: M.BANNER_RED, flagScale: 0.65 });
  g.box(-5, 26, 23, 5, 36, 26, (x, y) => y % 5 === 0 ? M.IVORY_DARK : M.IVORY);
  battlements(g, 0, 24.5, 11, 4, 37, M.IVORY_LIGHT);
  for (let z = 22; z <= 28; z++) {
    for (let x = -3; x <= 3; x++) {
      const arch = 30 + Math.floor(Math.sqrt(Math.max(0, 10 - x * x)));
      for (let y = 26; y <= arch; y++) g.set(x, y, z, M.AIR);
    }
  }
  for (const x of [-2, 0, 2]) g.box(x, 31, 27, x, 35, 27, M.METAL);
  g.box(-4, 35, 22, 4, 36, 22, M.IVORY_LIGHT);
  g.box(-1, 33, 21, 1, 34, 21, M.WINDOW);
}

function greatHouses(g, ctx) {
  g.box(-17, 38, -17, 17, 52, 3, (x, y, z) => {
    if (y % 6 === 0) return M.IVORY_DARK;
    return Math.abs(x) === 17 || z === 3 || z === -17 ? M.IVORY : M.ROCK_DARK;
  });
  battlements(g, 0, -7, 36, 22, 53, M.IVORY_LIGHT);
  hipRoof(g, 0, 54, -7, 31, 18, 10, M.ROOF);
  for (let x = -12; x <= 12; x += 6) {
    g.box(x, 43, 3, x + 2, 46, 4, M.WINDOW);
    g.box(x, 43, 4, x + 2, 43, 4, M.IVORY_DARK);
  }
  g.box(-2, 38, 3, 2, 43, 4, M.WOOD);
  g.box(-1, 41, 4, 1, 42, 4, M.WINDOW);

  g.box(-13, 50, -25, 13, 66, -9, (x, y, z) => {
    if (y % 5 === 0) return M.IVORY_DARK;
    return Math.abs(x) === 13 || z === -9 || z === -25 ? M.IVORY_LIGHT : M.ROCK_DARK;
  });
  hipRoof(g, 0, 67, -17, 25, 16, 10, M.ROOF_DARK);
  for (let x = -9; x <= 9; x += 6) g.box(x, 57, -9, x + 2, 61, -8, M.WINDOW);
  battlements(g, 0, -17, 28, 18, 67, M.IVORY);

  g.box(-9, 60, -32, 9, 82, -18, (x, y, z) => {
    if (y % 6 === 0) return M.IVORY_DARK;
    return Math.abs(x) === 9 || z === -18 || z === -32 ? M.IVORY : M.ROCK_DARK;
  });
  hipRoof(g, 0, 83, -25, 17, 13, 11, M.ROOF);
  for (let y = 65; y <= 77; y += 6) {
    for (const x of [-5, 3]) g.box(x, y, -18, x + 2, y + 2, -17, M.WINDOW);
  }
  g.box(-2, 60, -18, 2, 66, -17, M.WOOD);
  g.box(-1, 64, -17, 1, 65, -17, M.WINDOW);

  tower(g, -25, 38, -7, 4, 24, 12, ctx, { flag: M.BANNER_BLUE });
  tower(g, 25, 38, -7, 4, 18, 0, ctx, { flag: M.BANNER_GOLD });
  tower(g, -17, 50, -17, 3.5, 25, 13, ctx, { flag: M.BANNER_RED });
  tower(g, 17, 50, -17, 3.5, 30, 9, ctx, { flag: M.BANNER_GOLD, roof: M.ROOF_TEAL });
  tower(g, -11, 60, -33, 3, 29, 14, ctx, { flag: M.BANNER_BLUE, flagScale: 0.9 });
  tower(g, 11, 60, -17, 3, 23, 0, ctx, { flag: M.BANNER_RED });
  tower(g, 0, 60, -25, 4.2, 35, 16, ctx, { flag: M.BANNER_GOLD, flagScale: 1.2, roof: M.ROOF_DARK });
}

function courtyard(g, ctx) {
  for (const side of [-1, 1]) {
    const x = side * 27;
    tree(g, x, 27, 12, 0.75, 300 + side);
    tree(g, x * 0.75, 39, -2, 0.65, 310 + side);
    for (let z = 4; z <= 20; z += 8) {
      g.line([x, 27, z], [x, 31, z], M.METAL, 0);
      g.set(x, 32, z, M.EMBER);
    }
    g.box(side * 20 - 3, 27, 18, side * 20 + 3, 29, 22, M.WOOD);
    g.box(side * 20 - 4, 30, 17, side * 20 + 4, 30, 23, side > 0 ? M.BANNER_RED : M.BANNER_GOLD);
  }
  for (const x of [-12, 12]) {
    column(g, x, 51, -5, 5, 1, M.IVORY_DARK);
    g.set(x, 57, -5, M.CRYSTAL_CYAN);
  }
}

function town(g, ctx) {
  const random = rng(7727);
  const plots = [];
  for (const z of [38, 49]) {
    for (let x = -45; x <= 45; x += 11) if (Math.abs(x) > 7) plots.push([x, z]);
  }
  for (const x of [-50, 49]) {
    for (const z of [4, 17, 30, 42]) plots.push([x, z]);
  }
  let index = 0;
  for (const [x, z] of plots) {
    if (x > 38 && z > 5 && z < 24) continue;
    const high = g.highest(x, z, 35);
    if (high === null || high < 17 || high > 27) continue;
    const w = 6 + Math.floor(random() * 3), d = 5 + Math.floor(random() * 3);
    const h = 4 + Math.floor(random() * 4);
    house(g, x, high + 1, z, w, d, h, 800 + index, ctx, index % 5 === 0 ? M.ROOF_TEAL : M.ROOF);
    if (random() > 0.45) tree(g, x + 5, high + 1, z - 3, 0.55, 900 + index, index % 3 === 0);
    index++;
  }
  for (let x = -48; x <= 48; x += 12) {
    if (Math.abs(x) < 7) continue;
    g.line([x, 23, 43], [x, 26, 43], M.METAL, 0);
    g.set(x, 27, 43, M.EMBER);
  }
  for (const side of [-1, 1]) {
    const x = side * 19;
    g.box(x - 3, 23, 38, x + 3, 25, 41, M.WOOD_LIGHT);
    g.box(x - 4, 26, 37, x + 4, 26, 42, side > 0 ? M.CORAL : M.BANNER_GOLD);
    g.box(x - 3, 27, 38, x + 3, 27, 41, side > 0 ? M.CORAL : M.BANNER_GOLD);
    for (let i = 0; i < 4; i++) g.set(x - 2 + i * 2, 26, 42, M.FRUIT);
  }
  const coatColors = [M.CORAL, M.BANNER_BLUE, M.BANNER_GOLD, M.IVORY_LIGHT, M.ROOF_TEAL];
  for (let i = 0; i < 22; i++) {
    ctx.villagers.push({
      x: -44 + random() * 88,
      z: 35 + random() * 17,
      y: 23,
      phase: random() * Math.PI * 2,
      speed: 0.25 + random() * 0.45,
      color: coatColors[i % coatColors.length],
    });
  }
  for (const [x, z, s] of [[-54, 35, 0.8], [54, 39, 0.75], [-42, 54, 0.7], [38, 53, 0.7], [-29, 31, 0.65], [30, 32, 0.65]]) {
    const high = g.highest(x, z, 34);
    if (high !== null) tree(g, x, high + 1, z, s, 1200 + x + z, true);
  }
}

function caves(g) {
  g.ellipsoid(43, 0, 33, 13, 8, 12, M.AIR);
  g.ellipsoid(-30, -14, 25, 11, 7, 13, M.AIR);
  g.ellipsoid(0, -22, 0, 11, 7, 11, M.AIR);
  g.line([0, -70, 0], [0, -17, 0], M.AIR, 2);
  g.line([0, -22, 0], [-12, -15, 16], M.AIR, 2);
  g.line([-12, -15, 16], [14, -4, 40], M.AIR, 2);
  const random = rng(9881);
  for (let i = 0; i < 32; i++) {
    const a = random() * Math.PI * 2;
    const r = 6 + random() * 2;
    const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
    const y = Math.round(-28 + random() * 2);
    const mat = i % 4 === 0 ? M.CRYSTAL_PINK : (i % 2 ? M.CRYSTAL_CYAN : M.CRYSTAL_VIOLET);
    g.ellipsoid(x, y + 1.2, z, 0.6 + random() * 0.6, 1 + random() * 1.5, 0.6 + random() * 0.6, mat);
  }
  g.cylinder(0, 0, -30, -27, 3, M.RUIN);
  g.cylinder(0, 0, -27, -26, 4, M.IVORY_DARK);
  g.line([0, -32, 0], [0, -24, 0], M.AIR, 2);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    g.set(Math.round(Math.cos(a) * 8), -28, Math.round(Math.sin(a) * 8), i % 2 ? M.CRYSTAL_CYAN : M.GOLD);
  }
  for (const [cx, cy, cz] of [[43, -5, 34], [-30, -19, 26]]) {
    for (let i = 0; i < 8; i++) {
      const x = Math.round(cx + (random() - 0.5) * 12);
      const z = Math.round(cz + (random() - 0.5) * 10);
      const y = Math.round(cy + random() * 3);
      const mat = i % 4 === 0 ? M.CRYSTAL_CYAN : (i % 2 ? M.TEAL_SEAM : M.GOLD_SEAM);
      g.ellipsoid(x, y + 1.5, z, 0.8, 1.2 + random() * 1.5, 0.8, mat);
    }
  }
}

function viaductPoint(t) {
  return [
    lerp(44, 126, t),
    lerp(35, 40, t) + Math.sin(Math.PI * t) * 4,
    lerp(14, -22, t) + Math.sin(Math.PI * t) * 10,
  ];
}

function viaduct(g) {
  const spans = 5;
  const piers = [];
  for (let i = 0; i <= spans; i++) {
    const t = i / spans;
    const p = viaductPoint(t);
    const x = Math.round(p[0]), z = Math.round(p[2]);
    const ground = g.highest(x, z, 45);
    const bottom = ground !== null && (i === 0 || i === spans) ? ground - 2 : Math.round(p[1] - 25 - (i % 2) * 7);
    g.line([x, bottom, z], [x, Math.round(p[1]) - 1, z], M.IVORY, 2);
    g.line([x, bottom - 7, z], [x, bottom + 2, z], M.IVORY_DARK, 1);
    g.box(x - 3, Math.round(p[1]) - 2, z - 3, x + 3, Math.round(p[1]), z + 3, M.IVORY_LIGHT);
    g.line([x + 3, Math.round(p[1]), z], [x + 3, Math.round(p[1]) + 4, z], M.METAL, 0);
    g.set(x + 3, Math.round(p[1]) + 5, z, M.EMBER);
    piers.push(p);
  }
  for (let s = 0; s < spans; s++) {
    const t0 = s / spans, t1 = (s + 1) / spans;
    const a = viaductPoint(t0), b = viaductPoint(t1);
    const spring = Math.min(a[1], b[1]) - 10;
    for (let j = 0; j <= 18; j++) {
      const u = j / 18;
      const p = viaductPoint(lerp(t0, t1, u));
      const arch = spring + Math.sin(Math.PI * u) * 9;
      g.line([Math.round(p[0]), Math.round(arch), Math.round(p[2])],
        [Math.round(p[0]), Math.round(p[1]) - 2, Math.round(p[2])], M.IVORY, 2);
    }
  }
  let previous = null;
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    const p = viaductPoint(t);
    const before = viaductPoint(Math.max(0, t - 0.002));
    const after = viaductPoint(Math.min(1, t + 0.002));
    const tangent = V.norm(V.sub(after, before));
    const perp = V.norm([-tangent[2], 0, tangent[0]]);
    const left = V.add(p, V.scale(perp, 3.2));
    const right = V.sub(p, V.scale(perp, 3.2));
    if (previous) {
      g.line(previous.p, p, M.PATH, 2);
      g.line(previous.left, left, M.IVORY_LIGHT, 0);
      g.line(previous.right, right, M.IVORY_LIGHT, 0);
      if (i % 5 === 0) {
        for (const q of [left, right]) g.box(Math.round(q[0]), Math.round(q[1]) + 2, Math.round(q[2]), Math.round(q[0]), Math.round(q[1]) + 3, Math.round(q[2]), M.IVORY);
      }
    }
    previous = {
      p: [Math.round(p[0]), Math.round(p[1]), Math.round(p[2])],
      left: [Math.round(left[0]), Math.round(left[1]) + 2, Math.round(left[2])],
      right: [Math.round(right[0]), Math.round(right[1]) + 2, Math.round(right[2])],
    };
  }
}

function bridgeGroves(g) {
  const sites = [
    [33, 9, 0.78, M.LEAF_SCARLET], [48, 18, 0.82, M.LEAF_GOLD],
    [57, 9, 0.74, M.LEAF_SCARLET], [39, 27, 0.76, M.LEAF_GOLD],
    [48, 27, 0.70, M.LEAF_SCARLET], [109, -35, 0.72, M.LEAF_GOLD],
    [118, -41, 0.78, M.LEAF_SCARLET], [136, -41, 0.74, M.LEAF_GOLD],
    [142, -35, 0.70, M.LEAF_SCARLET], [148, -29, 0.68, M.LEAF_GOLD],
  ];
  sites.forEach(([x, z, scale, mat], index) => {
    const high = g.highest(x, z, 38);
    if (high === null || high < 17 || high > 28) return;
    deciduous(g, x, high + 1, z, scale, 3100 + index * 17, mat);
  });
}

function satellite(g, ctx) {
  flatten(g, 126, -22, 32, 27, 26, M.GRASS);
  tower(g, 126, 27, -24, 4, 14, 8, ctx, { flag: M.BANNER_BLUE, roof: M.ROOF_TEAL });
  tower(g, 137, 27, -17, 2.5, 8, 0, ctx, { flag: M.BANNER_GOLD, flagScale: 0.6 });
  house(g, 116, 27, -17, 7, 6, 5, 2001, ctx, M.ROOF_TEAL);
  for (const [x, z] of [[113, -28], [132, -35], [142, -27], [119, -7]]) {
    const high = g.highest(x, z, 35);
    if (high !== null) tree(g, x, high + 1, z, 0.7, 2100 + x, true);
  }
  g.box(119, 27, -30, 134, 27, -28, M.PATH);
  for (let x = 120; x <= 133; x += 4) {
    g.set(x, 28, -30, M.CORAL);
    g.set(x + 1, 28, -30, M.BANNER_GOLD);
  }
}

function waterfall(g, ctx) {
  g.line([-23, 23, 27], [-35, 23, 36], M.WATER, 1);
  g.line([-35, 23, 36], [-45, 23, 41], M.WATER, 1);
  g.line([-35, 23, 36], [-26, 23, 43], M.WATER, 1);
  g.line([-45, 22, 41], [-47, 17, 46], M.WATER, 1);
  g.line([-26, 22, 43], [-24, 17, 48], M.WATER, 1);
  g.line([-35, 22, 38], [-35, 17, 45], M.WATER, 1);
  for (let x = -49; x <= -21; x++) {
    for (let z = 39; z <= 49; z++) {
      const nx = (x + 35) / 14, nz = (z - 44) / 5;
      if (nx * nx + nz * nz < 1) g.set(x, 23, z, (x + z) % 4 === 0 ? M.FOAM : M.WATER);
    }
  }
  ctx.waterfalls.push(
    { pos: [-46, 22, 45], length: 118, width: 10, count: 220, drift: [-15, 13], phase: 0.2 },
    { pos: [-25, 22, 47], length: 104, width: 9, count: 210, drift: [11, 15], phase: 1.7 },
    { pos: [-35, 22, 44], length: 112, width: 5, count: 100, drift: [-2, 11], phase: 3.1 },
  );
  ctx.cloudSeeds.push({ pos: [-35, -105, 55], radius: 34, count: 26, kind: 0 });
  ctx.cloudSeeds.push({ pos: [0, -105, 5], radius: 48, count: 18, kind: 0 });
}

function hangingGardens(g, ctx) {
  const random = rng(6042);
  let planted = 0;
  for (let i = 0; i < 140 && planted < 24; i++) {
    const x = Math.round((random() - 0.5) * 72);
    const z = Math.round(4 + random() * 38);
    const low = g.lowest(x, z);
    if (low === null || low > 0 || low < -58) continue;
    const length = Math.round(7 + random() * 13);
    const endX = x + Math.round((random() - 0.5) * 6);
    const endZ = z + Math.round((random() - 0.5) * 6);
    const endY = low - length;
    if (endY < -70) continue;
    g.ellipsoid(x, low + 1, z, 2.5, 1.2, 2.5, (xx, yy, zz) => (xx + yy + zz) % 5 === 0 ? M.VINE_GLOW : M.LEAF_DARK);
    g.line([x, low, z], [endX, endY, endZ], (xx, yy) => yy % 4 === 0 ? M.VINE_GLOW : M.ROOT, 0);
    for (let y = low - 3; y > endY; y -= 4) {
      const t = (low - y) / length;
      const vx = Math.round(lerp(x, endX, t)), vz = Math.round(lerp(z, endZ, t));
      g.set(vx + 1, y, vz, M.LEAF);
      g.set(vx, y, vz + 1, y % 8 === 0 ? M.VINE_GLOW : M.LEAF_DARK);
    }
    const petal = [M.CRYSTAL_CYAN, M.CRYSTAL_PINK, M.CRYSTAL_VIOLET][planted % 3];
    g.ellipsoid(endX, endY, endZ, 1.3, 1.8, 1.3, petal);
    g.set(endX, endY - 2, endZ, M.FIREFLY);
    for (let j = 0; j < 2; j++) {
      ctx.fireflies.push({
        pos: [endX + (random() - 0.5) * 5, endY - 2 - random() * 5, endZ + (random() - 0.5) * 5],
        phase: random() * Math.PI * 2,
        radius: 1.5 + random() * 3,
        speed: 0.35 + random() * 0.45,
      });
    }
    planted++;
  }
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2;
    ctx.fireflies.push({
      pos: [Math.cos(a) * 12, -30 - (i % 5) * 3, 18 + Math.sin(a) * 10],
      phase: a, radius: 2 + (i % 3), speed: 0.30 + (i % 4) * 0.08,
    });
  }
  ctx.gardenLight = [0, -38, 26];
}

export function buildNearWorld(ctx) {
  const g = new VoxelGrid([-88, -74, -84], [154, 124, 84], 1, [0, 0, 0], 48);
  g.name = 'Ivory Crown and the Skybridge';
  terrain(g, 0, 0, 62, 50, 20, 58, 101, 'green');
  terrain(g, 126, -22, 25, 21, 26, 30, 102, 'green');
  flatten(g, 0, -5, 82, 72, 20, M.GRASS_DARK);
  flatten(g, 0, 43, 102, 22, 22, M.PATH);
  caves(g);
  roots(g, 0, 0, 62, 50, 511, 105, 15);
  roots(g, 126, -22, 25, 21, 512, 32, 10);

  terrace(g, 0, 4, 76, 52, 16, 26);
  terrace(g, 0, -7, 60, 40, 26, 38);
  terrace(g, 0, -17, 44, 30, 38, 50);
  terrace(g, 0, -25, 30, 22, 50, 60);
  stairs(g, 0, 44, 30, 22, 26, 9, 20);
  stairs(g, 0, 30, 13, 26, 38, 8, 24);
  stairs(g, 0, 13, -2, 38, 50, 7, 36);
  stairs(g, 0, -2, -14, 50, 60, 6, 48);
  gatehouse(g, ctx);
  greatHouses(g, ctx);
  courtyard(g, ctx);
  town(g, ctx);
  satellite(g, ctx);
  bridgeGroves(g);
  viaduct(g);
  waterfall(g, ctx);
  hangingGardens(g, ctx);

  const millBase = g.highest(-45, 5, 35) || 20;
  windmill(g, -45, millBase + 1, 5, ctx, 0.3);
  const millBase2 = g.highest(48, 40, 35) || 22;
  windmill(g, 48, millBase2 + 1, 40, ctx, 1.7);
  addFlag(ctx, g, [-30, 34, 22], M.BANNER_RED, 0.8);
  g.line([-30, 27, 22], [-30, 34, 22], M.METAL, 0);
  addFlag(ctx, g, [31, 45, 4], M.BANNER_GOLD, 0.8);
  g.line([31, 38, 4], [31, 45, 4], M.METAL, 0);

  ctx.rootstar = { pos: [0, -22, 0], view: [0, -40, 0], target: [0, -22, 0] };
  ctx.nearGrid = g;
  return g;
}
