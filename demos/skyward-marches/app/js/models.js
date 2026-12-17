import { M, VoxelGrid } from './voxel.js';

function rail(grid, x0, x1, y, z, mat = M.WOOD_LIGHT) {
  grid.line([x0, y, z], [x1, y, z], mat, 0);
  for (let x = x0; x <= x1; x += 3) grid.box(x, y - 2, z, x, y, z, mat);
}

function airship() {
  const g = new VoxelGrid([-27, -10, -14], [27, 27, 14], 1, [0, 0, 0], 0);
  g.ellipsoid(0, 0, 0, 18, 4, 5, (x, y) => y < -1 ? M.HULL : (y > 2 ? M.WOOD_LIGHT : M.HULL_RED));
  g.box(-13, 1, -5, 14, 1, 5, M.GOLD);
  g.box(-12, 4, -4, 13, 5, 4, M.WOOD_LIGHT);
  rail(g, -12, 13, 7, -4);
  rail(g, -12, 13, 7, 4);
  g.box(-6, 5, -3, 6, 10, 3, M.PLASTER);
  g.box(-7, 11, -4, 7, 11, 4, M.ROOF_DARK);
  g.box(-6, 12, -3, 6, 12, 3, M.ROOF);
  g.box(-4, 13, -2, 4, 13, 2, M.ROOF_LIGHT);
  for (let x = -4; x <= 4; x += 3) {
    g.box(x, 7, 3, x + 1, 9, 3, M.WINDOW);
    g.box(x, 7, -3, x + 1, 9, -3, M.WINDOW);
  }
  g.box(6, 7, -1, 6, 9, 1, M.WINDOW);
  g.box(-7, 6, -1, -6, 9, 1, M.WOOD);
  g.ellipsoid(0, 18, 0, 19, 6, 6, (x) => {
    const band = Math.floor((x + 22) / 4) % 5;
    return band === 0 ? M.ROOF : (band === 2 ? M.BANNER_GOLD : M.SAIL);
  });
  g.ellipsoid(18, 18, 0, 3, 3, 3, M.GOLD);
  g.box(-20, 17, -1, -14, 25, 1, M.ROOF);
  g.box(-20, 24, -2, -15, 25, 2, M.BANNER_RED);
  g.box(-20, 17, -8, -14, 19, 8, M.ROOF_LIGHT);
  g.box(-21, 18, -8, -19, 19, 8, M.BANNER_GOLD);
  for (const x of [-11, 10]) {
    for (const z of [-4, 4]) {
      g.line([x, 5, z], [x * 0.75, 13, z * 0.55], M.METAL, 0);
    }
  }
  g.line([-15, 4, 0], [-15, 13, 0], M.WOOD, 0);
  g.line([13, 4, 0], [14, 13, 0], M.WOOD, 0);
  for (const z of [-6, 6]) {
    g.box(-20, -1, z - 1, -17, 2, z + 1, M.METAL);
    g.box(-19, 0, z, -18, 1, z, M.GOLD);
  }
  g.box(15, 3, -1, 20, 4, 1, M.WOOD_LIGHT);
  g.box(19, 4, -1, 21, 6, 1, M.BANNER_RED);
  return g;
}

function sailer() {
  const g = new VoxelGrid([-22, -8, -13], [23, 25, 13], 1, [0, 0, 0], 0);
  g.ellipsoid(0, 0, 0, 16, 3, 4, (x, y) => y < 0 ? M.HULL : M.HULL_RED);
  g.box(-12, 3, -4, 13, 4, 4, M.WOOD_LIGHT);
  g.box(-13, 2, -4, 14, 2, 4, M.GOLD);
  rail(g, -11, 12, 6, -4);
  rail(g, -11, 12, 6, 4);
  g.box(-5, 4, -3, 3, 8, 3, M.PLASTER);
  g.box(-6, 9, -4, 4, 9, 4, M.ROOF);
  for (let x = -3; x <= 1; x += 3) {
    g.box(x, 6, 3, x + 1, 7, 3, M.WINDOW);
    g.box(x, 6, -3, x + 1, 7, -3, M.WINDOW);
  }
  for (const mast of [-7, 6]) {
    g.line([mast, 4, 0], [mast, 22, 0], M.WOOD, 0);
    g.line([mast, 20, -7], [mast, 20, 7], M.WOOD_LIGHT, 0);
    g.box(mast, 9, -6, mast, 19, 6, (x, y, z) => {
      if ((y + Math.abs(z)) % 5 === 0) return M.BANNER_GOLD;
      return Math.abs(z) > 4 && y < 12 ? M.SAIL : M.WHITE;
    });
    g.box(mast + 1, 9, -5, mast + 1, 18, 5, M.SAIL);
    g.line([mast, 21, 0], [mast - 8, 4, -4], M.METAL, 0);
    g.line([mast, 21, 0], [mast + 8, 4, 4], M.METAL, 0);
  }
  g.line([12, 4, 0], [21, 8, 0], M.WOOD_LIGHT, 0);
  g.box(18, 8, -1, 21, 11, 1, M.BANNER_RED);
  g.box(-17, 4, -1, -13, 8, 1, M.ROOF);
  return g;
}

function skiff() {
  const g = new VoxelGrid([-14, -6, -9], [15, 20, 9], 1, [0, 0, 0], 0);
  g.ellipsoid(0, 0, 0, 11, 2, 3, M.HULL_RED);
  g.box(-8, 2, -3, 9, 3, 3, M.WOOD_LIGHT);
  g.box(-3, 3, -2, 3, 6, 2, M.PLASTER);
  g.box(-4, 7, -3, 4, 7, 3, M.ROOF_TEAL);
  g.box(-1, 4, 2, 1, 5, 2, M.WINDOW);
  g.line([0, 3, 0], [0, 17, 0], M.WOOD, 0);
  g.ellipsoid(-1, 14, 0, 8, 4, 4, (x) => Math.floor((x + 10) / 3) % 2 ? M.SAIL : M.ROOF_TEAL);
  g.line([-6, 3, -2], [-5, 11, -2], M.METAL, 0);
  g.line([6, 3, 2], [5, 11, 2], M.METAL, 0);
  g.box(-9, 13, -1, -6, 18, 1, M.BANNER_GOLD);
  g.box(8, 3, -1, 13, 4, 1, M.WOOD_LIGHT);
  return g;
}

export function buildShipModels() {
  return { airship: airship(), sailer: sailer(), skiff: skiff() };
}
