// Procedural world generator for The Skyward Marches.
// Builds a vast sky archipelago spanning ~3 km across with:
//   - Highspire Citadel & Bellgate (4-terrace ivory castle, town, waterfall, sky cave)
//   - The Cloudspan Viaduct (sweeping 5-arch sky bridge with watch pavilions)
//   - Westmarch Bastion (twin keep, windmill, hanging cottage, cliff waterfall)
//   - Port Gale (skyship harbor, lighthouse, gantries, docks)
//   - Ambermeal Isles (Windmill Downs, wheat terraces, 3 windmills, granary)
//   - Petalfall (Blossom Orchards, pink trees, tiered pools, jade pavilion)
//   - Aetherwatch (Ruined Observatory soaring high above the clouds)
//   - 4 Distant Monumental Kingdoms: Saffron Keep, Frostcrown, Verdant Spire, Cinderforge
//   - Hidden Discovery: The Skyheart Sanctum under the Hero Island's basalt keel
//   - 30+ alpine needles, hamlet islets, watch-cairns, detached crags & horizon spires

import { MAT } from './palette.js';
import { VoxelGrid, meshVoxelGrid } from './voxel.js';
import { fbm2D, fbm3D, hash2, hash3, mulberry32, clamp } from './math.js';

export function buildWorld() {
  const islands = [];     // { id, name, grid, opaque, water, origin, scale, center, radius, keepCollision }
  const windmills = [];   // { pos: [x,y,z], dir: [dx,dz], radius, speed, color }
  const flags = [];       // { pos: [x,y,z], size, color, altColor, phase }
  const waterfalls = [];  // { pos: [x,y,z], width, height, normal: [dx,dz] }
  const smokeStacks = []; // { pos: [x,y,z], color, rate }
  const beacons = [];     // { pos: [x,y,z], color, size, nightOnly }
  const petalZones = [];  // { pos: [x,y,z], radius }
  const colliders = [];   // { cx, cy, cz, rx, ry, rz } soft ellipsoidal avoidance

  const addIsland = (id, name, grid, options = {}) => {
    const meshes = meshVoxelGrid(grid, !!options.skipWater);
    const ox = grid.ox, oy = grid.oy, oz = grid.oz, sc = grid.scale;
    const min = meshes.opaque ? meshes.opaque.min : [0, 0, 0];
    const max = meshes.opaque ? meshes.opaque.max : [grid.sx, grid.sy, grid.sz];
    const cx = ox + (min[0] + max[0]) * 0.5 * sc;
    const cy = oy + (min[1] + max[1]) * 0.5 * sc;
    const cz = oz + (min[2] + max[2]) * 0.5 * sc;
    const rx = Math.max(4, (max[0] - min[0]) * 0.5 * sc);
    const ry = Math.max(4, (max[1] - min[1]) * 0.5 * sc);
    const rz = Math.max(4, (max[2] - min[2]) * 0.5 * sc);
    const radius = Math.hypot(rx, ry, rz);

    islands.push({
      id,
      name,
      origin: [ox, oy, oz],
      scale: sc,
      center: [cx, cy, cz],
      radius,
      opaque: meshes.opaque,
      water: meshes.water,
      shadowCaster: options.shadowCaster !== false,
      farOnly: !!options.farOnly,
      grid: options.keepCollision ? grid : null,
    });
    if (options.collider !== false) {
      colliders.push({
        cx, cy: cy - ry * 0.05, cz,
        rx: rx * 0.72, ry: ry * 0.55, rz: rz * 0.72,
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Shared organic torn-from-earth island rock mass sculptor
  // ---------------------------------------------------------------------------
  function sculptIslandBody(g, cx, topY, cz, rx, rz, depth, seed, theme = 'temperate', opt = {}) {
    const pad = Math.ceil(Math.max(rx, rz)) + 8;
    const x0 = Math.max(1, Math.floor(cx - pad));
    const x1 = Math.min(g.sx - 2, Math.ceil(cx + pad));
    const z0 = Math.max(1, Math.floor(cz - pad));
    const z1 = Math.min(g.sz - 2, Math.ceil(cz + pad));
    const minY = Math.max(1, Math.floor(topY - depth));
    const flatTop = opt.flatTop !== undefined ? opt.flatTop : 0.72;
    const hillAmp = opt.hillAmp !== undefined ? opt.hillAmp : 4.5;
    const overhang = opt.overhang !== undefined ? opt.overhang : 0.25;
    const peakBias = opt.peakBias || null; // [px, pz, height, radius]

    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx;
        const dz = (z - cz) / rz;
        const dist = Math.hypot(dx, dz);
        const edgeN = fbm2D(x * 0.06 + seed, z * 0.06 - seed, 3, seed) * 0.34;
        const radial = dist + edgeN;
        if (radial > 1.02) continue;

        // Top surface elevation with plateau flatness for building + gentle hills
        let hTop = topY;
        const hNoise = fbm2D(x * 0.045 + seed * 3, z * 0.045 + seed, 3, seed + 7);
        if (radial > flatTop) {
          const drop = (radial - flatTop) / (1.02 - flatTop);
          hTop -= drop * drop * 3.5;
        }
        hTop += hNoise * hillAmp * Math.min(1, radial * 1.15);

        if (peakBias) {
          const pd = Math.hypot(x - peakBias[0], z - peakBias[1]) / peakBias[3];
          if (pd < 1) {
            hTop += Math.pow(1 - pd, 1.35) * peakBias[2];
          }
        }
        const iyTop = Math.min(g.sy - 2, Math.floor(hTop));

        // Torn-from-earth tapering underside with craggy spire ribs
        const cone = Math.pow(Math.max(0, 1 - radial * 0.94), 0.72);
        const rib = fbm2D(x * 0.095 - seed * 2, z * 0.095 + seed * 2, 3, seed + 41);
        const spireSpike = Math.pow(Math.max(0, hash2(Math.floor(x / 3) + seed, Math.floor(z / 3) - seed) - 0.55), 1.6) * 28;
        let colDepth = depth * cone * (0.68 + 0.58 * (rib * 0.5 + 0.5)) + spireSpike * cone * cone;
        if (radial < 0.25) colDepth += depth * 0.14;
        const iyBot = Math.max(minY, Math.floor(topY - colDepth));

        for (let y = iyBot; y <= iyTop; y++) {
          const dyFromTop = iyTop - y;
          const depthFrac = (topY - y) / Math.max(1, depth);

          // Overhang sculpting & underside caverns
          if (dyFromTop > 3 && overhang > 0) {
            const cn = fbm3D(x * 0.075 + seed, y * 0.09, z * 0.075 - seed, 2, seed + 99);
            const carveBias = radial > 0.68 && depthFrac > 0.08 && depthFrac < 0.55 ? 0.18 : 0;
            if (cn + carveBias > 0.62 - overhang * 0.35 && radial > 0.42) continue;
          }

          let mat = MAT.CLIFF_SLATE;
          if (dyFromTop === 0) {
            if (theme === 'alpine') {
              mat = y > topY + 6 ? MAT.SNOW : (hNoise > 0.2 ? MAT.CLIFF_SLATE : MAT.SNOW);
            } else if (theme === 'desert') {
              mat = hNoise > 0.15 ? MAT.SAND_LIGHT : MAT.SAND_ROSE;
            } else if (theme === 'volcanic') {
              mat = hNoise > 0.25 ? MAT.STONE_DARK : MAT.BASALT;
            } else if (theme === 'blossom') {
              mat = hNoise > 0.2 ? MAT.GRASS_LIGHT : MAT.GRASS;
            } else if (theme === 'farm') {
              mat = hNoise > 0.18 ? MAT.GRASS_LIGHT : MAT.GRASS;
            } else {
              mat = hNoise > 0.22 ? MAT.GRASS_LIGHT : (hNoise < -0.25 ? MAT.GRASS_DARK : MAT.GRASS);
            }
          } else if (dyFromTop <= 2) {
            if (theme === 'alpine') mat = y > topY + 4 ? MAT.SNOW : MAT.CLIFF_SLATE;
            else if (theme === 'desert') mat = MAT.SAND_GOLD;
            else if (theme === 'volcanic') mat = MAT.BASALT;
            else mat = dyFromTop === 1 ? MAT.DIRT : MAT.DIRT_DARK;
          } else {
            // Layered sedimentary cliff bands
            const band = Math.floor(y * 0.28 + Math.sin(x * 0.08 + z * 0.07) * 1.4);
            if (theme === 'desert') {
              const m = ((band % 4) + 4) % 4;
              mat = m === 0 ? MAT.SAND_ROSE : m === 1 ? MAT.SOIL_RED : m === 2 ? MAT.CLIFF_OCHRE : MAT.SAND_GOLD;
            } else if (theme === 'alpine') {
              mat = depthFrac > 0.55 ? MAT.BASALT : (band % 3 === 0 ? MAT.ICE_DARK : MAT.CLIFF_SLATE);
            } else if (theme === 'volcanic') {
              const seam = Math.abs(Math.sin((x + y * 1.5 - z) * 0.12 + seed));
              mat = seam > 0.965 && depthFrac > 0.12 ? MAT.EMBER_GLOW : (depthFrac > 0.45 ? MAT.BASALT : MAT.STONE_DARK);
            } else {
              const m = ((band % 5) + 5) % 5;
              if (depthFrac > 0.65) mat = MAT.BASALT;
              else if (m === 0) mat = MAT.CLIFF_LIME;
              else if (m === 1) mat = MAT.CLIFF_SAND;
              else if (m === 2) mat = MAT.CLIFF_OCHRE;
              else if (m === 3) mat = MAT.CLIFF_SLATE;
              else mat = MAT.CLIFF_SAND;
            }

            // Diagonal glistening mineral seams
            const seamVal = Math.sin(x * 0.14 + y * 0.23 - z * 0.11 + seed * 5);
            if (seamVal > 0.972 && theme !== 'volcanic' && radial > 0.35 && depthFrac > 0.12 && depthFrac < 0.78) {
              const rPick = hash3(x, y, z + seed);
              if (rPick > 0.55) mat = theme === 'alpine' ? MAT.CRYSTAL_CYAN : MAT.ORE_GOLD;
              else if (rPick > 0.25) mat = MAT.ORE_COPPER;
              else mat = MAT.CRYSTAL_CYAN;
            }
          }
          g.set(x, y, z, mat);
        }

        // Hanging roots & occasional ivy drapes (sparser so cliff strata read crisply!)
        if (radial > 0.68 && radial < 0.99 && theme !== 'alpine') {
          const rHash = hash2(x * 3 + seed, z * 3 - seed);
          if (rHash > 0.955) {
            const len = 4 + Math.floor(hash2(x + 17, z - 29 + seed) * (theme === 'volcanic' ? 7 : 18));
            const isVine = theme !== 'desert' && rHash > 0.978;
            const mat = isVine ? (rHash > 0.99 ? MAT.VINE_LIGHT : MAT.VINE) : (rHash > 0.966 ? MAT.ROOT : MAT.ROOT_DARK);
            const startY = iyBot;
            for (let k = 1; k <= len; k++) {
              if (startY - k < 1) break;
              g.set(x, startY - k, z, mat);
            }
          }
          // Rim drape vines from top edge (gentle accent clusters)
          if (radial > 0.84 && theme !== 'desert' && theme !== 'volcanic') {
            const vHash = hash2(x * 7 + seed, z * 5 + 3);
            if (vHash > 0.91) {
              const vLen = 3 + Math.floor((vHash - 0.91) * 70);
              const ox = Math.round(dx / Math.max(0.01, dist));
              const oz = Math.round(dz / Math.max(0.01, dist));
              if (g.get(x + ox, iyTop - 1, z + oz) === 0) {
                for (let k = 0; k < Math.min(9, vLen); k++) {
                  g.setIfEmpty(x + ox, iyTop - k, z + oz, k % 3 === 0 ? MAT.VINE_LIGHT : MAT.VINE);
                }
              }
            }
          }
        }
      }
    }
  }

  // Helper: flatten top box to a clean terrace floor
  function flattenTerrace(g, x0, z0, x1, z1, yLevel, floorMat, foundationMat = MAT.IVORY_DARK, clearH = 26) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        // Fill down until solid rock
        for (let y = yLevel - 1; y >= Math.max(2, yLevel - 18); y--) {
          if (g.get(x, y, z) !== 0) break;
          g.set(x, y, z, foundationMat);
        }
        g.set(x, yLevel, z, floorMat);
        for (let y = yLevel + 1; y <= yLevel + clearH; y++) {
          g.set(x, y, z, 0);
        }
      }
    }
  }

  // ===========================================================================
  // 1. HERO ISLAND — Highspire Citadel & Bellgate Town
  // ===========================================================================
  {
    const g = new VoxelGrid(142, 180, 130, -60, -78, -62, 1);
    // Helper mapping world coords -> local hero coords
    const wx = (x) => x + 60;
    const wy = (y) => y + 78;
    const wz = (z) => z + 62;

    // Main sculpted floating island body centered around world (4, 0, -2)
    sculptIslandBody(g, wx(4), wy(1), wz(-2), 54, 48, 70, 101, 'temperate', {
      flatTop: 0.74,
      hillAmp: 2.2,
      overhang: 0.32,
      peakBias: [wx(-4), wz(-14), 16, 26],
    });
    // Secondary rocky buttress under the castle north terrace
    sculptIslandBody(g, wx(-4), wy(15), wz(-18), 32, 26, 48, 203, 'temperate', {
      flatTop: 0.78,
      hillAmp: 1.5,
      overhang: 0.25,
    });
    // Western rocky prow meeting The Cloudspan Viaduct
    sculptIslandBody(g, wx(-40), wy(6), wz(8), 16, 16, 36, 307, 'temperate', {
      flatTop: 0.85,
      hillAmp: 0.8,
      overhang: 0.2,
    });
    // Southeastern grassy promontory framing the waterfall lip & sky dock
    sculptIslandBody(g, wx(30), wy(-1), wz(26), 19, 18, 38, 419, 'temperate', {
      flatTop: 0.82,
      hillAmp: 1.2,
      overhang: 0.28,
    });

    // Dramatic carved sea-sky cave piercing south-eastern underside + glowing crystals
    g.carveEllipsoid(wx(14), wy(-20), wz(22), 18, 10, 26);
    g.carveEllipsoid(wx(6), wy(-22), wz(6), 12, 8, 14);
    g.carveEllipsoid(wx(-20), wy(-16), wz(16), 12, 8, 18);
    // Cave mineral crystal clusters & warm explorer lanterns inside the grotto
    const caveCrystals = [
      [18, -24, 30], [22, -16, 20], [10, -25, 24], [8, -17, 12], [-18, -20, 20],
    ];
    for (const [cx, cy, cz] of caveCrystals) {
      g.fillSphere(wx(cx), wy(cy), wz(cz), 1.6, MAT.CRYSTAL_CYAN);
      g.set(wx(cx), wy(cy + 2), wz(cz), MAT.CRYSTAL_CYAN);
      g.set(wx(cx + 1), wy(cy + 1), wz(cz), MAT.CRYSTAL_GOLD);
    }
    // Small stone arched bridge inside the cave entrance
    for (let x = 2; x <= 26; x++) {
      g.set(wx(x), wy(-22), wz(30), MAT.COBBLESTONE);
      g.set(wx(x), wy(-22), wz(31), MAT.COBBLESTONE);
      g.set(wx(x), wy(-22), wz(32), MAT.COBBLESTONE);
    }
    g.addLanternPost(wx(4), wy(-21), wz(31), 2);
    g.addLanternPost(wx(24), wy(-21), wz(31), 2);

    // Glowing Hanging Gardens framing the underside cave mouth & overhangs!
    const gardenSpots = [
      // Cave arch rim framing the southern grotto opening
      [-6, -10, 36, 18, MAT.CRYSTAL_CYAN], [0, -10, 38, 22, MAT.CRYSTAL_GOLD],
      [6, -11, 39, 16, MAT.CRYSTAL_AMETHYST], [14, -10, 40, 24, MAT.CRYSTAL_CYAN],
      [21, -11, 38, 19, MAT.SHROOM_GLOW], [26, -12, 34, 21, MAT.CRYSTAL_GOLD],
      [-14, -11, 32, 20, MAT.CRYSTAL_AMETHYST], [-22, -13, 28, 18, MAT.CRYSTAL_CYAN],
      // Deeper underside hanging curtain leading eyes down to the Skyheart Sanctum
      [-10, -28, 22, 22, MAT.CRYSTAL_CYAN], [2, -30, 24, 26, MAT.SHROOM_GLOW],
      [12, -29, 20, 24, MAT.CRYSTAL_GOLD], [19, -28, 14, 20, MAT.CRYSTAL_AMETHYST],
      [-18, -28, 12, 22, MAT.CRYSTAL_GOLD], [6, -34, 10, 24, MAT.CRYSTAL_CYAN],
    ];
    for (let gi = 0; gi < gardenSpots.length; gi++) {
      const [gx, gy, gz, len, flowerMat] = gardenSpots[gi];
      for (let k = 0; k < len; k++) {
        const yy = wy(gy - k);
        if (yy < 3) break;
        const swayX = k > 8 && gi % 2 === 0 ? (k > 14 ? 1 : 0) : 0;
        const vMat = k % 4 === 0 ? MAT.SHROOM_GLOW : (k % 2 === 0 ? MAT.VINE_LIGHT : MAT.VINE);
        g.set(wx(gx + swayX), yy, wz(gz), vMat);
        // Side blossom buds along the hanging vine
        if (k > 4 && k % 6 === 0) {
          g.set(wx(gx + swayX + 1), yy, wz(gz), MAT.VINE_LIGHT);
          g.set(wx(gx + swayX + 1), yy - 1, wz(gz), flowerMat);
        }
      }
      // Pendant crystal flower lantern dangling cleanly from vine tip!
      const tipY = Math.max(4, wy(gy - len));
      const tx = wx(gx + (len > 8 && gi % 2 === 0 ? 1 : 0));
      const tz = wz(gz);
      g.set(tx, tipY, tz, flowerMat);
      g.set(tx, tipY - 1, tz, MAT.ASTRAL_CORE);
      g.set(tx + 1, tipY, tz, flowerMat);
      g.set(tx - 1, tipY, tz, flowerMat);
      g.set(tx, tipY, tz + 1, flowerMat);
      g.set(tx, tipY, tz - 1, flowerMat);
      g.set(tx, tipY - 2, tz, flowerMat);
    }

    // -----------------------------------------------------------------------
    // TERRACE 0 — Bellgate Market Town (World Y = 0..2)
    // -----------------------------------------------------------------------
    flattenTerrace(g, wx(-24), wz(14), wx(34), wz(34), wy(1), MAT.COBBLESTONE, MAT.CLIFF_LIME, 22);
    flattenTerrace(g, wx(22), wz(-14), wx(44), wz(20), wy(1), MAT.COBBLESTONE, MAT.CLIFF_LIME, 22);
    // Decorative recessed masonry buttress arches under the plaza lip
    for (let ax = -18; ax <= 18; ax += 9) {
      g.carveEllipsoid(wx(ax), wy(-6), wz(34), 2.8, 4.4, 3.0);
    }

    // Central Bellgate plaza fountain (warm limestone & sparkling teal pool)
    g.fillBox(wx(1), wy(1), wz(24), wx(9), wy(2), wz(32), MAT.MARBLE);
    g.fillBox(wx(2), wy(2), wz(25), wx(8), wy(2), wz(31), MAT.WATER_TEAL);
    g.fillBox(wx(4), wy(2), wz(27), wx(6), wy(5), wz(29), MAT.IVORY);
    g.set(wx(5), wy(6), wz(28), MAT.WATER_FOAM);
    g.set(wx(5), wy(7), wz(28), MAT.GOLD);
    // Corner planter boxes
    for (const [fx, fz] of [[-2, 23], [12, 23], [-2, 33], [12, 33]]) {
      g.fillBox(wx(fx), wy(2), wz(fz), wx(fx + 2), wy(2), wz(fz + 2), MAT.GRASS_LIGHT);
      g.set(wx(fx + 1), wy(3), wz(fz + 1), fx % 4 === 0 ? MAT.FLOWER_RED : MAT.FLOWER_GOLD);
      g.set(wx(fx), wy(3), wz(fz), MAT.FLOWER_BLUE);
    }
    // Plaza warm lantern posts
    for (const [lx, lz] of [[-4, 24], [14, 24], [-4, 32], [14, 32], [18, 36], [-10, 36]]) {
      g.addLanternPost(wx(lx), wy(2), wz(lz), 3);
    }
    // Market stalls with vivid striped awnings
    const stalls = [
      [-14, 28, MAT.BANNER_RED], [-8, 31, MAT.BANNER_GOLD],
      [15, 29, MAT.BANNER_TEAL], [22, 18, MAT.BANNER_SAFFRON],
    ];
    for (const [sx, sz, col] of stalls) {
      g.fillBox(wx(sx), wy(2), wz(sz), wx(sx + 4), wy(2), wz(sz + 2), MAT.WOOD_LIGHT);
      for (let k = 0; k < 5; k++) {
        g.set(wx(sx + k), wy(4), wz(sz), k % 2 === 0 ? col : MAT.BANNER_WHITE);
        g.set(wx(sx + k), wy(4), wz(sz + 1), k % 2 === 0 ? col : MAT.BANNER_WHITE);
        g.set(wx(sx + k), wy(3), wz(sz + 2), k % 2 === 0 ? col : MAT.BANNER_WHITE);
      }
      g.set(wx(sx), wy(3), wz(sz), MAT.WOOD_DARK);
      g.set(wx(sx + 4), wy(3), wz(sz), MAT.WOOD_DARK);
    }

    // Bustling timbered Bellgate houses framing the plaza and stepping up the sides
    const houses = [
      [-23, 18, 8, 7, 7, MAT.PLASTER_CREAM, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE, 'x', MAT.BANNER_RED],
      [-15, 16, 7, 8, 8, MAT.PLASTER_WARM, MAT.ROOF_BLUE, MAT.ROOF_BLUE_LIGHT, 'z', MAT.BANNER_GOLD],
      [-22, 27, 7, 6, 6, MAT.PLASTER_ROSE, MAT.ROOF_OCHRE, MAT.ROOF_TERRACOTTA, 'x', MAT.BANNER_TEAL],
      [11, 16, 8, 7, 7, MAT.PLASTER_SAGE, MAT.ROOF_BLUE, MAT.ROOF_BLUE_DARK, 'x', MAT.BANNER_RED],
      [20, 22, 7, 6, 6, MAT.PLASTER_CREAM, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE, 'z', 0],
      [27, 10, 8, 7, 7, MAT.PLASTER_WARM, MAT.ROOF_TEAL, MAT.ROOF_BLUE_LIGHT, 'x', MAT.BANNER_GOLD],
      [26, 0, 7, 8, 8, MAT.PLASTER_OCHRE, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE, 'z', 0],
      [34, 4, 7, 6, 6, MAT.PLASTER_ROSE, MAT.ROOF_BLUE, MAT.ROOF_BLUE_LIGHT, 'x', MAT.BANNER_SAFFRON],
      [26, -11, 8, 7, 7, MAT.PLASTER_CREAM, MAT.ROOF_OCHRE, MAT.ROOF_TERRACOTTA, 'x', 0],
      [-34, 20, 7, 7, 6, MAT.PLASTER_WARM, MAT.ROOF_BLUE, MAT.ROOF_BLUE_LIGHT, 'x', MAT.BANNER_TEAL],
      [-12, 34, 6, 5, 5, MAT.PLASTER_CREAM, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE, 'x', 0],
    ];
    for (const [hx, hz, w, d, h, wall, r1, r2, axis, awn] of houses) {
      g.addHouse(wx(hx), wy(2), wz(hz), w, d, h, {
        wallMat: wall, roofMat: r1, roofAlt: r2, axis, awningMat: awn,
      });
    }

    // Southern wooden Sky-Dock Pier jutting out over the abyss
    g.fillBox(wx(-1), wy(1), wz(38), wx(11), wy(1), wz(50), MAT.BRIDGE_PLANK);
    g.fillBox(wx(1), wy(1), wz(50), wx(9), wy(1), wz(56), MAT.BRIDGE_PLANK);
    for (const [px, pz] of [[0, 44], [10, 44], [1, 55], [9, 55]]) {
      g.fillBox(wx(px), wy(-3), wz(pz), wx(px), wy(3), wz(pz), MAT.WOOD_DARK);
    }
    g.addLanternPost(wx(1), wy(2), wz(54), 3);
    g.addLanternPost(wx(9), wy(2), wz(54), 3);
    // Support angled timber braces underneath dock
    for (let k = 0; k < 10; k++) {
      g.set(wx(1), wy(0 - k), wz(46 - k), MAT.WOOD_DARK);
      g.set(wx(9), wy(0 - k), wz(46 - k), MAT.WOOD_DARK);
    }
    flags.push({ pos: [2, 8, 55], size: 1.0, color: MAT.BANNER_BLUE, alt: MAT.BANNER_GOLD, phase: 0.4 });
    flags.push({ pos: [10, 8, 55], size: 1.0, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 1.7 });

    // -----------------------------------------------------------------------
    // TERRACE 1 — Outer Curtain Wall, Gatehouse & Grand Stairs (World Y = 10..20)
    // -----------------------------------------------------------------------
    flattenTerrace(g, wx(-34), wz(-2), wx(22), wz(15), wy(11), MAT.SLATE_FLOOR, MAT.IVORY_DARK, 24);
    // Grand stepped staircase ascending from Bellgate Plaza to the Gatehouse
    for (let step = 0; step < 10; step++) {
      const sy = wy(2 + step);
      const sz = wz(22 - step);
      g.fillBox(wx(-1), sy, sz, wx(9), sy, sz + 1, MAT.MARBLE);
      g.fillBox(wx(-1), wy(1), sz, wx(9), sy - 1, sz, MAT.IVORY_DARK);
      g.fillBox(wx(-2), sy, sz, wx(-2), sy + 1, sz, MAT.IVORY);
      g.fillBox(wx(10), sy, sz, wx(10), sy + 1, sz, MAT.IVORY);
      if (step % 4 === 0) {
        g.addLanternPost(wx(-2), sy + 2, sz, 2);
        g.addLanternPost(wx(10), sy + 2, sz, 2);
      }
    }

    // Outer Ivory Curtain Wall along South front + corners
    g.fillBox(wx(-34), wy(4), wz(12), wx(22), wy(16), wz(15), MAT.IVORY);
    // Subtle dark base plinth + trim
    g.fillBox(wx(-34), wy(4), wz(15), wx(22), wy(6), wz(15), MAT.STONE_TRIM);
    g.fillBox(wx(-34), wy(15), wz(15), wx(22), wy(15), wz(15), MAT.STONE_TRIM);
    g.addBattlements(wx(-34), wy(17), wz(12), wx(22), wz(15), MAT.IVORY);
    // Carve grand arched portcullis gatehouse entrance above the staircase
    g.fillBox(wx(1), wy(11), wz(11), wx(7), wy(18), wz(16), 0);
    g.carveEllipsoid(wx(4), wy(17), wz(14), 3.6, 3.6, 4.0);
    // Restore floor under gate arch
    g.fillBox(wx(0), wy(11), wz(11), wx(8), wy(11), wz(16), MAT.COBBLESTONE);
    // Gatehouse twin ivory drum towers with steep deep-blue tiled spires
    g.addCastleTower(wx(-3), wy(4), wz(14), 4.2, 24, { roofH: 15, windows: 3, roofMat: MAT.ROOF_BLUE, roofAlt: MAT.ROOF_BLUE_LIGHT });
    g.addCastleTower(wx(11), wy(4), wz(14), 4.2, 24, { roofH: 15, windows: 3, roofMat: MAT.ROOF_BLUE, roofAlt: MAT.ROOF_BLUE_LIGHT });
    flags.push({ pos: [-3, 45, 14], size: 1.15, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 0.0 });
    flags.push({ pos: [11, 45, 14], size: 1.15, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 1.1 });

    // Western & Eastern bastion curtain corner towers (western ties into Cloudspan Viaduct!)
    g.addCastleTower(wx(-34), wy(3), wz(12), 5.0, 26, { square: true, roofH: 14, windows: 3 });
    g.addCastleTower(wx(22), wy(3), wz(12), 4.8, 22, { roofH: 13, windows: 2 });
    flags.push({ pos: [-34, 45, 12], size: 1.15, color: MAT.BANNER_BLUE, alt: MAT.BANNER_GOLD, phase: 2.0 });

    // Viaduct abutment gate arch opening west at x = -39, y = 12, z = 12
    g.fillBox(wx(-42), wy(11), wz(8), wx(-34), wy(11), wz(16), MAT.IVORY);
    g.fillBox(wx(-42), wy(12), wz(10), wx(-31), wy(17), wz(14), 0);
    g.carveEllipsoid(wx(-36), wy(16), wz(12), 7, 3.2, 2.8);

    // -----------------------------------------------------------------------
    // TERRACE 2 — Cloister Courtyard, Gardens & Great Hall (World Y = 19..36)
    // -----------------------------------------------------------------------
    flattenTerrace(g, wx(-28), wz(-26), wx(22), wz(6), wy(20), MAT.PATH_WARM, MAT.IVORY_DARK, 28);
    // Retaining terrace wall with grand arched niches
    g.fillBox(wx(-28), wy(11), wz(5), wx(22), wy(20), wz(7), MAT.IVORY);
    for (let ax = -22; ax <= 16; ax += 8) {
      g.carveEllipsoid(wx(ax), wy(15), wz(7), 2.5, 3.6, 2.2);
      g.set(wx(ax), wy(17), wz(6), MAT.LANTERN);
    }
    g.addBattlements(wx(-28), wy(21), wz(5), wx(22), wz(7), MAT.IVORY);
    // Lush terraced lawns & cypress trees on left and right of Great Hall courtyard
    g.fillBox(wx(-24), wy(20), wz(-4), wx(-10), wy(20), wz(4), MAT.GRASS_LIGHT);
    g.fillBox(wx(8), wy(20), wz(-4), wx(18), wy(20), wz(4), MAT.GRASS_LIGHT);
    g.addCypressTree(wx(-21), wy(21), wz(1), 9);
    g.addCypressTree(wx(-14), wy(21), wz(2), 7);
    g.addCypressTree(wx(14), wy(21), wz(2), 8);
    g.addOakTree(wx(34), wy(1), wz(16), 9, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);
    // Vivid scarlet & golden deciduous foliage framing the Hero bridge approach!
    g.addOakTree(wx(-34), wy(2), wz(28), 5, MAT.LEAF_AUTUMN, MAT.WHEAT_GOLD, 4);
    g.addOakTree(wx(-39), wy(7), wz(20), 11, MAT.FLOWER_RED, MAT.ROOF_CRIMSON_LIGHT, 4);
    g.addOakTree(wx(-44), wy(7), wz(16), 19, MAT.LEAF_AUTUMN, MAT.WHEAT_GOLD, 3);
    g.addOakTree(wx(-37), wy(7), wz(1), 23, MAT.ROOF_CRIMSON_LIGHT, MAT.FLOWER_RED, 4);
    g.addOakTree(wx(-28), wy(3), wz(24), 29, MAT.LEAF_AUTUMN, MAT.FLOWER_GOLD, 3);

    // Courtyard spring basin feeding the eastern Cloudfall split cascade!
    // Keep strictly inside Terrace 2 floor (z <= 12) so nothing floats in mid-air above Bellgate!
    g.fillBox(wx(12), wy(20), wz(-14), wx(21), wy(20), wz(11), MAT.WATER_TEAL);
    // Stone waterfall chute descending smoothly to southern/eastern cliff rim (widened for Cloudfall!)
    flattenTerrace(g, wx(19), wz(14), wx(38), wz(43), wy(2), MAT.MOSS_STONE, MAT.CLIFF_SLATE, 16);
    g.fillBox(wx(20), wy(1), wz(14), wx(37), wy(2), wz(45), MAT.WATER);
    g.fillBox(wx(21), wy(2), wz(39), wx(36), wy(2), wz(45), MAT.WATER_FOAM);
    // Wet mossy rock crag jutting straight through the lip splitting Cloudfall in two!
    g.fillBox(wx(30), wy(-2), wz(39), wx(32), wy(5), wz(45), MAT.CLIFF_SLATE);
    g.fillBox(wx(30), wy(5), wz(40), wx(32), wy(6), wz(44), MAT.MOSS_STONE);
    g.set(wx(31), wy(7), wz(42), MAT.VINE_LIGHT);
    // Waterfall plunge channel cutting down through Terrace 2 retaining wall
    g.fillBox(wx(20), wy(12), wz(10), wx(26), wy(20), wz(15), 0);
    g.fillBox(wx(21), wy(10), wz(11), wx(25), wy(20), wz(12), MAT.WATER);
    g.fillBox(wx(21), wy(2), wz(12), wx(25), wy(11), wz(14), MAT.WATER_FOAM);
    // Cloudfall: sweeping wide split twin cascade plunging straight into the sunlit cloud ocean!
    waterfalls.push({ pos: [25.0, 2.2, 44.5], width: 10.6, height: 185, normal: [0, 1] });
    waterfalls.push({ pos: [35.4, 2.0, 42.6], width: 6.4, height: 185, normal: [0.18, 0.98] });
    // Upper cascade ribbon feeding the basin
    waterfalls.push({ pos: [23.5, 20.5, 13.5], width: 6.0, height: 19, normal: [0, 1] });
    // Delicate secondary slender cascade spilling off west cliff side
    g.fillBox(wx(20), wy(20), wz(-26), wx(26), wy(20), wz(-14), MAT.WATER);

    // Monumental Great Hall (West-Central Terrace 2)
    g.fillBox(wx(-20), wy(21), wz(-20), wx(6), wy(35), wz(-2), MAT.IVORY);
    // Side buttress ribs
    for (let bx = -18; bx <= 4; bx += 6) {
      g.fillBox(wx(bx), wy(21), wz(-1), wx(bx + 1), wy(33), wz(-1), MAT.STONE_TRIM);
      g.fillBox(wx(bx), wy(21), wz(-21), wx(bx + 1), wy(33), wz(-21), MAT.STONE_TRIM);
    }
    // Tall arched warm glowing hall windows
    for (let bx = -15; bx <= 1; bx += 6) {
      g.fillBox(wx(bx), wy(24), wz(-2), wx(bx + 1), wy(31), wz(-2), MAT.WIN_WARM);
      g.fillBox(wx(bx), wy(24), wz(-20), wx(bx + 1), wy(31), wz(-20), MAT.WIN_WARM);
    }
    // Steep deep-blue tiled gabled hall roof with gold ridge crest
    g.addPitchedRoof(wx(-20), wy(36), wz(-20), 27, 19, 13, MAT.ROOF_BLUE, MAT.ROOF_BLUE_LIGHT, MAT.IVORY, 'x');
    for (let rx = -20; rx <= 6; rx += 4) {
      g.set(wx(rx), wy(49), wz(-11), MAT.GOLD);
    }
    // Ornate golden Rose Window facing the opening camera (South gable / east hall face)
    g.fillCylinder(wx(-7), wy(39), wz(-2), 1, 1, MAT.GOLD);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 3.1 && d > 1.8) g.set(wx(-7 + dx), wy(29 + dy), wz(-2), MAT.GOLD);
        else if (d <= 1.8) g.set(wx(-7 + dx), wy(29 + dy), wz(-2), MAT.WIN_GOLD);
      }
    }
    // Side apse chapel turret
    g.addCastleTower(wx(8), wy(20), wz(-11), 4.2, 18, { roofH: 14, windows: 2, roofMat: MAT.ROOF_BLUE_DARK, roofAlt: MAT.ROOF_BLUE });

    // -----------------------------------------------------------------------
    // TERRACE 3 & 4 — Royal Bastion & THE CROWN SPIRE (World Y = 34..96!)
    // -----------------------------------------------------------------------
    // Massive stepped ivory keep base rising from north-west terrace
    g.fillBox(wx(-22), wy(20), wz(-34), wx(0), wy(44), wz(-14), MAT.IVORY);
    g.fillBox(wx(-23), wy(42), wz(-35), wx(1), wy(43), wz(-13), MAT.STONE_TRIM);
    g.addBattlements(wx(-23), wy(44), wz(-35), wx(1), wz(-13), MAT.IVORY);
    // Royal gallery tall windows on South & West faces
    for (let lx = -18; lx <= -4; lx += 5) {
      g.fillBox(wx(lx), wy(36), wz(-14), wx(lx + 1), wy(40), wz(-14), MAT.WIN_GOLD);
      g.fillBox(wx(lx), wy(28), wz(-14), wx(lx + 1), wy(32), wz(-14), MAT.WIN_WARM);
    }
    // 4 Flanking turret spires crowning the Royal Bastion corners
    g.addCastleTower(wx(-22), wy(30), wz(-14), 3.6, 20, { roofH: 16, windows: 2, roofMat: MAT.ROOF_BLUE, roofAlt: MAT.ROOF_BLUE_LIGHT });
    g.addCastleTower(wx(0), wy(30), wz(-14), 3.6, 24, { roofH: 18, windows: 3, roofMat: MAT.ROOF_BLUE_DARK, roofAlt: MAT.ROOF_BLUE });
    g.addCastleTower(wx(-22), wy(30), wz(-34), 3.8, 22, { roofH: 17, windows: 2 });
    g.addCastleTower(wx(0), wy(30), wz(-34), 3.2, 18, { roofH: 13, windows: 2 });

    // Central sky-bridge tower & THE GRAND CROWN SPIRE (iconic atlas silhouette!)
    g.addCastleTower(wx(-11), wy(42), wz(-24), 6.2, 26, {
      wallMat: MAT.MARBLE,
      trimMat: MAT.IVORY_DARK,
      roofMat: MAT.ROOF_BLUE,
      roofAlt: MAT.ROOF_BLUE_LIGHT,
      roofH: 24,
      windows: 4,
      beacon: true,
    });
    // Tiny flying sky-turrets sprouting from the shoulder of the Crown Spire
    for (const [ox, oz] of [[-7, 0], [7, 0], [0, -7], [0, 7]]) {
      g.fillBox(wx(-11 + Math.round(ox * 0.6)), wy(58), wz(-24 + Math.round(oz * 0.6)), wx(-11 + ox), wy(59), wz(-24 + oz), MAT.MARBLE);
      g.addCastleTower(wx(-11 + ox), wy(57), wz(-24 + oz), 2.1, 10, {
        wallMat: MAT.MARBLE,
        roofH: 11,
        windows: 1,
        corbels: false,
        roofMat: MAT.ROOF_BLUE_LIGHT,
        roofAlt: MAT.ROOF_BLUE,
      });
    }
    // Royal banners flying tall from the highest spires
    flags.push({ pos: [-11, 96, -24], size: 1.55, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 0.2 });
    flags.push({ pos: [-22, 69, -14], size: 1.15, color: MAT.BANNER_BLUE, alt: MAT.BANNER_GOLD, phase: 1.4 });
    flags.push({ pos: [0, 75, -14], size: 1.2, color: MAT.BANNER_RED, alt: MAT.BANNER_WHITE, phase: 2.3 });
    beacons.push({ pos: [-11, 94.5, -24], color: [1.0, 0.82, 0.42], size: 12, nightOnly: false });

    // Detached floating crumble shards hovering under the Hero Island
    sculptIslandBody(g, wx(-24), wy(-48), wz(-10), 8, 7, 14, 701, 'temperate', { flatTop: 0.4, hillAmp: 1 });
    sculptIslandBody(g, wx(18), wy(-54), wz(-16), 9, 8, 16, 709, 'temperate', { flatTop: 0.45, hillAmp: 1 });

    // Lush foreground cypress & blossom accent tree beside the upper courtyard
    g.addOakTree(wx(14), wy(21), wz(-20), 21, MAT.LEAF_BLOSSOM, MAT.LEAF_BLOSSOM_LIGHT, 4);

    addIsland('highspire', 'Highspire Citadel', g, { shadowCaster: true, keepCollision: false });
  }

  // ===========================================================================
  // 2. THE CLOUDSPAN VIADUCT (Sweeping 5-arch bridge crossing open sky!)
  // ===========================================================================
  {
    const g = new VoxelGrid(104, 88, 30, -138, -46, -2, 1);
    const wx = (x) => x + 138;
    const wy = (y) => y + 46;
    const wz = (z) => z + 2;

    // Viaduct runs from x=-134 (Westmarch) to x=-36 (Highspire West Gate), gentle graceful Z arc
    const deckY = 12;
    const roadZAt = (x) => {
      const t = (x - (-134)) / 98; // 0..1
      return 12 + Math.sin(t * Math.PI) * 3.8; // subtle sweeping bow toward viewer
    };

    const archCenters = [-122, -102, -82, -62, -46];
    const pierPositions = [-132, -112, -92, -72, -52];

    for (let x = -134; x <= -36; x++) {
      const cz = roadZAt(x);
      const iz = Math.round(cz);
      // Deck slab & crenelated parapet
      for (let dz = -3; dz <= 3; dz++) {
        g.set(wx(x), wy(deckY - 1), wz(iz + dz), MAT.IVORY_DARK);
        g.set(wx(x), wy(deckY), wz(iz + dz), Math.abs(dz) === 3 ? MAT.IVORY : MAT.COBBLESTONE);
        if (Math.abs(dz) === 3 && ((x & 1) === 0)) {
          g.set(wx(x), wy(deckY + 1), wz(iz + dz), MAT.IVORY);
        }
      }
      // Arch spandrel fill: thick wall directly under deck, carved out cleanly by semicircular arches!
      let minArchDist = 999;
      for (const ac of archCenters) {
        const d = Math.abs(x - ac);
        if (d < minArchDist) minArchDist = d;
      }
      const archR = x > -56 ? 6.5 : 8.5;
      if (minArchDist < archR) {
        const h = Math.sqrt(Math.max(0, archR * archR - minArchDist * minArchDist));
        const bottomArchY = deckY - 1 - (10 - h * 0.92);
        for (let y = Math.floor(bottomArchY); y <= deckY - 2; y++) {
          for (let dz = -2; dz <= 2; dz++) {
            const edge = Math.abs(dz) === 2 && y === Math.floor(bottomArchY);
            g.set(wx(x), wy(y), wz(iz + dz), edge ? MAT.STONE_TRIM : MAT.IVORY);
          }
        }
      } else {
        // Solid stone pier haunch down toward base
        for (let y = deckY - 12; y <= deckY - 2; y++) {
          for (let dz = -2; dz <= 2; dz++) {
            g.set(wx(x), wy(y), wz(iz + dz), MAT.IVORY);
          }
        }
      }
      // Warm lanterns every 14 blocks along the parapet
      if (Math.abs(x + 122) % 16 === 0 && x > -130 && x < -40) {
        g.addLanternPost(wx(x), wy(deckY + 1), wz(iz + 3), 2);
      }
    }

    // Towering piers plunging down into floating mini crags!
    for (let i = 0; i < pierPositions.length; i++) {
      const px = pierPositions[i];
      const pz = Math.round(roadZAt(px));
      const pierBot = i === 2 ? -24 : (i === 1 || i === 3 ? -16 : -10);
      for (let y = pierBot; y <= deckY - 2; y++) {
        const widen = y < -2 ? 1 : 0;
        g.fillBox(wx(px - 2 - widen), wy(y), wz(pz - 2 - widen), wx(px + 2 + widen), wy(y), wz(pz + 2 + widen), y % 7 === 0 ? MAT.STONE_TRIM : MAT.IVORY);
      }
      // Floating crag pedestal holding each soaring mid-sky pier
      if (i >= 1 && i <= 3) {
        sculptIslandBody(g, wx(px), wy(pierBot + 3), wz(pz), 7, 7, 16, 511 + i * 29, 'temperate', { flatTop: 0.6, hillAmp: 0.8 });
      }
      // Ornate deep-blue tiled watch pavilions crowning piers 1 and 3!
      if (i === 1 || i === 3) {
        g.addCastleTower(wx(px), wy(deckY), wz(pz - 4), 2.3, 9, { roofH: 8, windows: 1, corbels: false });
        g.addCastleTower(wx(px), wy(deckY), wz(pz + 4), 2.3, 9, { roofH: 8, windows: 1, corbels: false });
        flags.push({ pos: [px, deckY + 19, pz + 4], size: 0.9, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: i * 1.1 });
      }
    }

    // No single huge ellipsoid collider so you can effortlessly fly RIGHT UNDER the arches!
    addIsland('cloudspan', 'The Cloudspan Viaduct', g, { shadowCaster: true, collider: false });
  }

  // ===========================================================================
  // 3. WESTMARCH BASTION (Western Viaduct Island + Windmill + Waterfall)
  // ===========================================================================
  {
    const g = new VoxelGrid(74, 108, 72, -196, -54, -22, 1);
    const wx = (x) => x + 196;
    const wy = (y) => y + 54;
    const wz = (z) => z + 22;

    sculptIslandBody(g, wx(-156), wy(11), wz(12), 28, 25, 50, 613, 'temperate', {
      flatTop: 0.78, hillAmp: 1.8, overhang: 0.3,
    });
    flattenTerrace(g, wx(-172), wz(-4), wx(-136), wz(26), wy(12), MAT.COBBLESTONE, MAT.IVORY_DARK, 26);

    // Barbican gate tower welcoming The Cloudspan
    g.addCastleTower(wx(-144), wy(12), wz(12), 4.6, 22, { square: true, roofH: 13, windows: 3 });
    g.fillBox(wx(-149), wy(13), wz(10), wx(-135), wy(17), wz(14), 0); // Archway opening through keep
    // Twin round lookout tower & chapel
    g.addCastleTower(wx(-162), wy(12), wz(4), 4.8, 28, { roofH: 16, windows: 3 });
    g.addHouse(wx(-168), wy(13), wz(12), 10, 8, 7, { wallMat: MAT.PLASTER_CREAM, roofMat: MAT.ROOF_BLUE, roofAlt: MAT.ROOF_BLUE_LIGHT, axis: 'x' });
    // Small charming stone Windmill!
    g.fillCylinder(wx(-172), wy(12), wz(16), 3.6, 13, MAT.IVORY_DARK);
    g.fillCone(wx(-172), wy(25), wz(16), 4.1, 6, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE);
    windmills.push({ pos: [-172, 23, 20.5], dir: [0, 1], radius: 9.5, speed: 0.52, color: '#efe4cc' });
    flags.push({ pos: [-162, 57, 4], size: 1.1, color: MAT.BANNER_BLUE, alt: MAT.BANNER_GOLD, phase: 2.8 });
    // Trees & flower tufts + scarlet & golden deciduous splashes at Westmarch bridge end!
    g.addCypressTree(wx(-152), wy(13), wz(-2), 8);
    g.addOakTree(wx(-154), wy(13), wz(21), 17, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);
    g.addOakTree(wx(-140), wy(13), wz(21), 37, MAT.FLOWER_RED, MAT.ROOF_CRIMSON_LIGHT, 4);
    g.addOakTree(wx(-142), wy(13), wz(3), 43, MAT.LEAF_AUTUMN, MAT.WHEAT_GOLD, 4);
    // Secondary waterfall spilling off southern cliff lip
    g.fillBox(wx(-160), wy(11), wz(18), wx(-154), wy(12), wz(32), MAT.WATER_TEAL);
    g.fillBox(wx(-159), wy(12), wz(28), wx(-155), wy(12), wz(32), MAT.WATER_FOAM);
    waterfalls.push({ pos: [-157, 12, 32], width: 4.5, height: 185, normal: [0, 1] });

    addIsland('westmarch', 'Westmarch Bastion', g, { shadowCaster: true });
  }

  // ===========================================================================
  // 4. HIDDEN DISCOVERY — THE SKYHEART SANCTUM (Underneath Highspire!)
  // ===========================================================================
  {
    const g = new VoxelGrid(74, 52, 74, -37, -138, -33, 1);
    const wx = (x) => x + 37;
    const wy = (y) => y + 138;
    const wz = (z) => z + 33;

    // Ancient ringed sanctuary floating directly beneath Highspire's basalt keel
    sculptIslandBody(g, wx(0), wy(-114), wz(4), 26, 26, 20, 991, 'temperate', {
      flatTop: 0.9, hillAmp: 0.5, overhang: 0.2,
    });
    // Shallow mirror basin of glowing teal water in the heart of the sanctuary
    g.fillCylinder(wx(0), wy(-114), wz(4), 17, 1, MAT.WATER_TEAL);
    g.fillCylinder(wx(0), wy(-115), wz(4), 17, 1, MAT.RUNE_STONE);
    // Central sunken stone dais & glowing cyan runes
    g.fillCylinder(wx(0), wy(-114), wz(4), 6, 2, MAT.MARBLE);
    g.fillCylinder(wx(0), wy(-112), wz(4), 4, 1, MAT.RUNE_STONE);
    g.fillCylinder(wx(0), wy(-112), wz(4), 2.2, 1, MAT.CRYSTAL_CYAN);

    // 4 soaring ancient arched obelisks encircling the floating Astral Heart
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      const px = Math.round(Math.cos(a) * 14);
      const pz = Math.round(Math.sin(a) * 14 + 4);
      g.fillBox(wx(px - 2), wy(-114), wz(pz - 2), wx(px + 2), wy(-95), wz(pz + 2), MAT.MARBLE);
      g.fillBox(wx(px - 1), wy(-112), wz(pz - 1), wx(px + 1), wy(-97), wz(pz + 1), MAT.RUNE_STONE);
      g.set(wx(px), wy(-105), wz(pz + 2), MAT.CRYSTAL_CYAN);
      g.set(wx(px), wy(-105), wz(pz - 2), MAT.CRYSTAL_CYAN);
      g.set(wx(px + 2), wy(-105), wz(pz), MAT.CRYSTAL_GOLD);
      g.set(wx(px - 2), wy(-105), wz(pz), MAT.CRYSTAL_GOLD);
      g.set(wx(px), wy(-94), wz(pz), MAT.GOLD);
      g.set(wx(px), wy(-93), wz(pz), MAT.CRYSTAL_CYAN);
      // Glowing bridges connecting obelisks to central dais
      for (let t = 4; t <= 13; t++) {
        const bx = Math.round(Math.cos(a) * t);
        const bz = Math.round(Math.sin(a) * t + 4);
        g.set(wx(bx), wy(-113), wz(bz), MAT.MARBLE);
      }
    }
    // Bioluminescent mushrooms & cyan crystal clusters lining the outer ring
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const mx = Math.round(Math.cos(a) * 21);
      const mz = Math.round(Math.sin(a) * 21 + 4);
      g.fillSphere(wx(mx), wy(-112), wz(mz), i % 2 === 0 ? 1.4 : 1.0, i % 3 === 0 ? MAT.CRYSTAL_CYAN : MAT.SHROOM_GLOW);
    }
    beacons.push({ pos: [0, -101, 4], color: [0.35, 0.92, 0.98], size: 22, nightOnly: false });

    addIsland('skyheart', 'The Skyheart Sanctum', g, { shadowCaster: false, collider: false });
  }

  // ===========================================================================
  // 5. PORT GALE — Skyship Harbor & Lighthouse
  // ===========================================================================
  {
    const g = new VoxelGrid(90, 96, 86, -255, -72, 122, 1);
    const wx = (x) => x + 255;
    const wy = (y) => y + 72;
    const wz = (z) => z - 122;

    sculptIslandBody(g, wx(-210), wy(-20), wz(164), 34, 30, 48, 821, 'temperate', {
      flatTop: 0.84, hillAmp: 1.5, overhang: 0.25,
    });
    flattenTerrace(g, wx(-234), wz(144), wx(-184), wz(186), wy(-19), MAT.COBBLESTONE, MAT.CLIFF_SLATE, 24);

    // Towering red-and-ivory striped Harbor Lighthouse
    const lx = -194, lz = 152;
    for (let y = 0; y < 30; y++) {
      const r = 4.6 - y * 0.055;
      const stripe = Math.floor(y / 5) % 2 === 0 ? MAT.IVORY : MAT.BANNER_RED;
      g.fillCylinder(wx(lx), wy(-18 + y), wz(lz), r, 1, stripe);
    }
    g.fillCylinder(wx(lx), wy(12), wz(lz), 3.2, 5, MAT.LANTERN);
    g.fillCone(wx(lx), wy(17), wz(lz), 3.8, 7, MAT.ROOF_BLUE, MAT.GOLD);
    beacons.push({ pos: [lx, 14.5, lz], color: [1.0, 0.86, 0.45], size: 18, nightOnly: false });

    // Harbor warehouse & guild houses
    g.addHouse(wx(-226), wy(-18), wz(148), 14, 10, 8, { wallMat: MAT.PLASTER_WARM, roofMat: MAT.ROOF_TERRACOTTA, roofAlt: MAT.ROOF_OCHRE, axis: 'x' });
    g.addHouse(wx(-230), wy(-18), wz(164), 10, 9, 7, { wallMat: MAT.PLASTER_CREAM, roofMat: MAT.ROOF_TEAL, roofAlt: MAT.ROOF_BLUE, axis: 'z', awningMat: MAT.BANNER_GOLD });
    g.addHouse(wx(-216), wy(-18), wz(166), 9, 8, 6, { wallMat: MAT.PLASTER_SAGE, roofMat: MAT.ROOF_BLUE, roofAlt: MAT.ROOF_BLUE_LIGHT, axis: 'x', awningMat: MAT.BANNER_RED });

    // Twin protruding airship timber docking piers & gantries with cross-bracing & lanterns!
    for (const pz of [158, 174]) {
      g.fillBox(wx(-184), wy(-19), wz(pz - 3), wx(-168), wy(-19), wz(pz + 3), MAT.BRIDGE_PLANK);
      g.fillBox(wx(-184), wy(-18), wz(pz - 3), wx(-168), wy(-18), wz(pz - 3), MAT.WOOD_DARK);
      g.fillBox(wx(-184), wy(-18), wz(pz + 3), wx(-168), wy(-18), wz(pz + 3), MAT.WOOD_DARK);
      // Angled timber crane truss
      g.fillBox(wx(-172), wy(-19), wz(pz), wx(-171), wy(4), wz(pz + 1), MAT.WOOD_DARK);
      g.fillBox(wx(-175), wy(-19), wz(pz), wx(-174), wy(-8), wz(pz), MAT.WOOD);
      g.fillBox(wx(-171), wy(3), wz(pz), wx(-165), wy(3), wz(pz + 1), MAT.WOOD);
      g.fillBox(wx(-171), wy(-4), wz(pz), wx(-168), wy(-1), wz(pz), MAT.WOOD_LIGHT);
      g.set(wx(-166), wy(2), wz(pz), MAT.LANTERN);
      g.addLanternPost(wx(-182), wy(-18), wz(pz - 3), 3);
      g.addLanternPost(wx(-182), wy(-18), wz(pz + 3), 3);
      flags.push({ pos: [-171, 6, pz], size: 1.0, color: MAT.BANNER_SAFFRON, alt: MAT.BANNER_BLUE, phase: pz * 0.1 });
    }
    // Quay curb planters, trees & harbor lanterns
    g.fillBox(wx(-228), wy(-18), wz(177), wx(-212), wy(-18), wz(182), MAT.GRASS_LIGHT);
    g.addOakTree(wx(-224), wy(-17), wz(179), 31, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 3);
    g.addOakTree(wx(-215), wy(-17), wz(179), 47, MAT.LEAF_AUTUMN, MAT.WHEAT_GOLD, 3);
    g.addLanternPost(wx(-206), wy(-18), wz(160), 3);
    g.addLanternPost(wx(-206), wy(-18), wz(174), 3);
    // Colorful cargo crates stacked on the quay
    const crates = [
      [-198, 166, MAT.BANNER_RED], [-195, 168, MAT.BANNER_GOLD],
      [-192, 171, MAT.WOOD_LIGHT], [-201, 173, MAT.BANNER_TEAL],
      [-197, 172, MAT.BANNER_SAFFRON], [-205, 167, MAT.WOOD],
    ];
    for (const [cx, cz, mat] of crates) {
      g.fillBox(wx(cx), wy(-18), wz(cz), wx(cx + 2), wy(-16), wz(cz + 2), mat);
    }

    addIsland('port-gale', 'Port Gale', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 6. AMBERMEAL ISLES — Windmill Downs & Golden Wheat Terraces
  // ===========================================================================
  {
    const g = new VoxelGrid(96, 86, 86, 130, -56, 78, 1);
    const wx = (x) => x - 130;
    const wy = (y) => y + 56;
    const wz = (z) => z - 78;

    sculptIslandBody(g, wx(174), wy(-14), wz(120), 34, 30, 40, 1103, 'farm', {
      flatTop: 0.85, hillAmp: 2.0, overhang: 0.22,
    });
    // Golden wheat terraces (check both GRASS & GRASS_LIGHT!)
    for (let z = 102; z <= 138; z++) {
      for (let x = 150; x <= 200; x++) {
        const cur = g.get(wx(x), wy(-14), wz(z));
        if (cur === MAT.GRASS || cur === MAT.GRASS_LIGHT) {
          const patch = Math.sin(x * 0.14) * Math.cos(z * 0.14);
          if (patch > 0.02) {
            g.set(wx(x), wy(-14), wz(z), MAT.DIRT);
            g.set(wx(x), wy(-13), wz(z), patch > 0.36 ? MAT.WHEAT_GOLD : MAT.WHEAT);
          }
        }
      }
    }
    // 3 iconic spinning Windmills!
    const mills = [
      [164, -13, 114, 15, [0, 1], 11.5, 0.48],
      [182, -13, 108, 13, [-0.5, 0.86], 10.5, 0.62],
      [188, -13, 130, 14, [0, -1], 10.8, 0.42],
    ];
    for (const [mx, my, mz, mh, dir, rad, spd] of mills) {
      g.fillCylinder(wx(mx), wy(my), wz(mz), 4.0, mh, MAT.IVORY_DARK);
      g.fillCylinder(wx(mx), wy(my), wz(mz), 4.4, 2, MAT.STONE_TRIM);
      g.fillCone(wx(mx), wy(my + mh), wz(mz), 4.6, 7, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE);
      windmills.push({
        pos: [mx + dir[0] * 4.9, my + mh - 2, mz + dir[1] * 4.9],
        dir, radius: rad, speed: spd, color: '#f2e6cf',
      });
    }
    // Warm barn & granary cottage
    g.addHouse(wx(160), wy(-13), wz(124), 12, 9, 7, { wallMat: MAT.PLASTER_CREAM, roofMat: MAT.ROOF_TERRACOTTA, roofAlt: MAT.ROOF_OCHRE, axis: 'x' });
    g.addHouse(wx(176), wy(-13), wz(122), 8, 7, 6, { wallMat: MAT.PLASTER_OCHRE, roofMat: MAT.ROOF_OCHRE, roofAlt: MAT.ROOF_TERRACOTTA, axis: 'z' });
    // Autumn/olive trees
    g.addOakTree(wx(152), wy(-13), wz(120), 4, MAT.LEAF_AUTUMN, MAT.WHEAT_GOLD, 4);
    g.addOakTree(wx(194), wy(-13), wz(118), 8, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);
    g.addOakTree(wx(168), wy(-13), wz(136), 12, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);

    addIsland('windmills', 'Ambermeal Isles', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 7. PETALFALL — Blossom Orchards & Jade Tea Pavilion
  // ===========================================================================
  {
    const g = new VoxelGrid(78, 80, 78, 104, -14, -194, 1);
    const wx = (x) => x - 104;
    const wy = (y) => y + 14;
    const wz = (z) => z + 194;

    sculptIslandBody(g, wx(142), wy(26), wz(-155), 31, 29, 36, 1301, 'blossom', {
      flatTop: 0.8, hillAmp: 2.2, overhang: 0.28,
    });
    // Tiered reflective jade pools
    g.fillCylinder(wx(142), wy(26), wz(-155), 11, 1, MAT.WATER_TEAL);
    // Curved jade-blue Tea Pavilion
    g.fillBox(wx(137), wy(27), wz(-160), wx(147), wy(27), wz(-150), MAT.MARBLE);
    for (const [px, pz] of [[138, -159], [146, -159], [138, -151], [146, -151]]) {
      g.fillBox(wx(px), wy(28), wz(pz), wx(px), wy(33), wz(pz), MAT.BANNER_RED);
    }
    g.addHipRoof(wx(136), wy(34), wz(-161), 13, 13, 8, MAT.ROOF_TEAL, MAT.ROOF_COPPER, MAT.GOLD);
    g.set(wx(142), wy(30), wz(-155), MAT.LANTERN);
    // Vermilion Torii-style sky arch at south entry
    g.fillBox(wx(138), wy(27), wz(-136), wx(139), wy(36), wz(-135), MAT.BANNER_RED);
    g.fillBox(wx(146), wy(27), wz(-136), wx(147), wy(36), wz(-135), MAT.BANNER_RED);
    g.fillBox(wx(136), wy(35), wz(-136), wx(149), wy(36), wz(-135), MAT.BANNER_RED);
    g.fillBox(wx(135), wy(37), wz(-136), wx(150), wy(37), wz(-135), MAT.ROOF_INDIGO);

    // Grove of pink blossom voxel trees
    const blossomSpots = [
      [126, -148], [130, -162], [128, -172], [156, -164], [158, -146],
      [152, -138], [135, -142], [148, -170], [162, -156],
    ];
    blossomSpots.forEach(([bx, bz], i) => {
      g.addOakTree(wx(bx), wy(27), wz(bz), 50 + i * 7, MAT.LEAF_BLOSSOM, MAT.LEAF_BLOSSOM_LIGHT, 4);
    });
    petalZones.push({ pos: [142, 34, -155], radius: 34 });
    waterfalls.push({ pos: [142, 26, -128], width: 3.4, height: 195, normal: [0, 1] });

    addIsland('petalfall', 'Petalfall Orchards', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 8. AETHERWATCH — The Ruined Observatory High Above the Clouds!
  // ===========================================================================
  {
    const g = new VoxelGrid(70, 100, 70, 240, 62, -330, 1);
    const wx = (x) => x - 240;
    const wy = (y) => y - 62;
    const wz = (z) => z + 330;

    sculptIslandBody(g, wx(275), wy(118), wz(-295), 24, 24, 52, 1607, 'alpine', {
      flatTop: 0.72, hillAmp: 2.0, overhang: 0.35,
    });
    // Half-collapsed ivory rotunda dome
    g.fillCylinder(wx(275), wy(118), wz(-295), 14, 14, MAT.IVORY, true, 2);
    // Ruined notch carved out on south-east face revealing the glowing armillary inside!
    g.carveEllipsoid(wx(284), wy(130), wz(-286), 11, 12, 11);
    g.fillDome(wx(275), wy(132), wz(-295), 14, MAT.ROOF_BLUE_DARK, 0.95, true);
    g.carveEllipsoid(wx(282), wy(142), wz(-286), 11, 12, 11);
    // Glowing astronomical cyan runes & ancient pillar shards
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.round(275 + Math.cos(a) * 18);
      const pz = Math.round(-295 + Math.sin(a) * 18);
      const ph = 5 + (i % 3) * 4;
      g.fillBox(wx(px - 1), wy(118), wz(pz - 1), wx(px + 1), wy(118 + ph), wz(pz + 1), MAT.RUNE_STONE);
      if (i % 2 === 0) g.set(wx(px), wy(119 + ph), wz(pz), MAT.CRYSTAL_CYAN);
    }
    // Giant brass sky telescope angled out the ruined opening
    for (let k = 0; k < 18; k++) {
      const tx = Math.round(275 + k * 0.75);
      const ty = Math.round(126 + k * 0.6);
      const tz = Math.round(-295 + k * 0.65);
      g.fillSphere(wx(tx), wy(ty), wz(tz), k < 4 ? 2.4 : 1.7, k % 5 === 0 ? MAT.GOLD : MAT.BRASS);
    }
    beacons.push({ pos: [275, 134, -295], color: [0.42, 0.88, 1.0], size: 16, nightOnly: false });

    addIsland('aetherwatch', 'Aetherwatch Observatory', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 9. DISTANT KINGDOM: SAFFRON KEEP (Eastern Desert-Rose Mesa, scale=2)
  // ===========================================================================
  {
    const g = new VoxelGrid(74, 82, 68, 460, -24, 130, 2);
    const cx = 36, cz = 34, topY = 30;
    sculptIslandBody(g, cx, topY, cz, 28, 25, 28, 2003, 'desert', { flatTop: 0.8, hillAmp: 1.5 });
    g.fillBox(cx - 12, topY, cz - 10, cx + 12, topY + 12, cz + 10, MAT.SAND_LIGHT);
    g.fillBox(cx - 10, topY + 12, cz - 8, cx + 10, topY + 19, cz + 8, MAT.SAND_ROSE);
    // Golden domes!
    g.fillDome(cx, topY + 19, cz, 8.5, MAT.GOLD, 1.05);
    g.fillDome(cx - 9, topY + 12, cz + 6, 4.5, MAT.ROOF_OCHRE, 1.0);
    g.fillDome(cx + 9, topY + 12, cz - 6, 4.5, MAT.ROOF_TEAL, 1.0);
    // Slender saffron minarets
    const mins = [[cx - 14, cz - 12, 24], [cx + 14, cz - 12, 28], [cx - 14, cz + 12, 22], [cx + 14, cz + 12, 26]];
    for (const [mx, mz, mh] of mins) {
      g.addCastleTower(mx, topY, mz, 2.5, mh, {
        wallMat: MAT.SAND_LIGHT, trimMat: MAT.CLIFF_OCHRE,
        roofMat: MAT.GOLD, roofAlt: MAT.ROOF_OCHRE, roofH: 8, windows: 3, corbels: true,
      });
    }
    flags.push({ pos: [460 + cx * 2, -24 + (topY + 30) * 2, 130 + cz * 2], size: 2.0, color: MAT.BANNER_SAFFRON, alt: MAT.BANNER_BLUE, phase: 1.5 });
    beacons.push({ pos: [460 + cx * 2, -24 + (topY + 29) * 2, 130 + cz * 2], color: [1.0, 0.78, 0.35], size: 24, nightOnly: true });

    addIsland('saffron-keep', 'Saffron Keep', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 10. DISTANT KINGDOM: FROSTCROWN CITADEL (Sprawling Red & Brass Alpine Citadel, scale=2)
  // ===========================================================================
  {
    const g = new VoxelGrid(104, 108, 84, -350, 12, -640, 2);
    const ox = -350, oy = 12, oz = -640;
    const wpos = (lx, ly, lz) => [ox + lx * 2, oy + ly * 2, oz + lz * 2];

    // Multi-lobe irregular jagged snow crags (no bare round grey disk!)
    const cx = 36, cz = 38, topY = 34;
    sculptIslandBody(g, cx, topY, cz, 26, 24, 34, 3001, 'alpine', {
      flatTop: 0.45, hillAmp: 4.5, overhang: 0.3, peakBias: [cx - 4, cz - 8, 18, 16],
    });
    // Western shoulder ridge for chalets & twisting approach stair
    sculptIslandBody(g, 18, 26, 42, 16, 15, 26, 3019, 'alpine', {
      flatTop: 0.58, hillAmp: 3.0, overhang: 0.28,
    });
    // Northern spire buttress behind the main keep
    sculptIslandBody(g, 42, 40, 22, 14, 13, 30, 3037, 'alpine', {
      flatTop: 0.4, hillAmp: 5.0, overhang: 0.22, peakBias: [44, 19, 14, 10],
    });
    // Separate neighboring WATCHTOWER crag across an open sky chasm!
    const wtx = 82, wtz = 40, wty = 30;
    sculptIslandBody(g, wtx, wty, wtz, 14, 13, 30, 3061, 'alpine', {
      flatTop: 0.62, hillAmp: 3.2, overhang: 0.32,
    });

    // Stepped granite curtain walls wrapping lower, middle & upper ridges
    g.fillBox(cx - 14, topY + 2, cz - 4, cx + 14, topY + 9, cz + 12, MAT.CLIFF_SLATE);
    g.addBattlements(cx - 14, topY + 10, cz - 4, cx + 14, cz + 12, MAT.IVORY_DARK, MAT.BRASS);
    // Lower forward terrace & western gate bastion wall
    g.fillBox(18, 26, 34, 30, 32, 48, MAT.CLIFF_SLATE);
    g.addBattlements(18, 33, 34, 30, 48, MAT.IVORY_DARK);

    // Twisting switchback stone approach stair curving up the south snow slope with brass lanterns!
    for (let s = 0; s <= 12; s++) {
      const sx = 18 + s * 1.25;
      const sy = 27 + Math.floor(s * 0.6);
      const sz = 50 - (s < 7 ? 0 : (s - 7) * 2.0);
      g.fillBox(Math.round(sx) - 1, sy, Math.round(sz) - 1, Math.round(sx) + 1, sy, Math.round(sz) + 1, MAT.COBBLESTONE);
      g.fillBox(Math.round(sx), 24, Math.round(sz), Math.round(sx), sy - 1, Math.round(sz), MAT.STONE_DARK);
      if (s % 4 === 0) g.addLanternPost(Math.round(sx), sy + 1, Math.round(sz) + 1, 2);
    }
    for (let s = 0; s <= 6; s++) {
      const sx = 33 + s * 0.8;
      const sy = 34 + s;
      const sz = 40 - s * 0.9;
      g.fillBox(Math.round(sx) - 1, sy, Math.round(sz) - 1, Math.round(sx) + 1, sy, Math.round(sz) + 1, MAT.MARBLE);
      if (s === 3 || s === 6) g.addLanternPost(Math.round(sx) + 1, sy + 1, Math.round(sz), 2);
    }

    // Sheltered timber chalets tucked warmly into the lee of the stepped walls!
    const chalets = [
      [14, 27, 42, 7, 6, 5, 'x'],
      [21, 28, 37, 7, 6, 5, 'z'],
      [27, 35, 42, 7, 5, 5, 'x'],
      [38, 35, 43, 6, 5, 4, 'z'],
    ];
    for (const [hx, hy, hz, w, d, h, axis] of chalets) {
      g.addHouse(hx, hy, hz, w, d, h, {
        wallMat: MAT.PLASTER_CREAM, roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT,
        beamMat: MAT.WOOD_DARK, axis,
      });
    }

    // Sprawling Deep-Red & Brass Alpine Citadel Keep!
    g.fillBox(cx - 10, topY + 9, cz - 12, cx + 10, topY + 24, cz + 4, MAT.IVORY_DARK);
    // Brass cornice band & battlements
    g.fillBox(cx - 11, topY + 22, cz - 13, cx + 11, topY + 23, cz + 5, MAT.BRASS);
    g.addBattlements(cx - 11, topY + 24, cz - 13, cx + 11, cz + 5, MAT.CLIFF_SLATE, MAT.GOLD);
    // Steep crimson gabled Great Hall roof with brass ridge
    g.addPitchedRoof(cx - 9, topY + 24, cz - 11, 19, 15, 11, MAT.ROOF_CRIMSON, MAT.ROOF_CRIMSON_LIGHT, MAT.IVORY_DARK, 'x');
    for (let rx = cx - 9; rx <= cx + 9; rx += 3) g.set(rx, topY + 35, cz - 4, MAT.GOLD);
    // Tall glowing hall windows
    for (let bx = cx - 6; bx <= cx + 6; bx += 4) {
      g.fillBox(bx, topY + 14, cz + 4, bx + 1, topY + 19, cz + 4, MAT.WIN_GOLD);
      g.fillBox(bx, topY + 14, cz - 12, bx + 1, topY + 19, cz - 12, MAT.WIN_WARM);
    }

    // Varied flanking crimson-and-brass turrets + towering Main Beacon Keep!
    g.addCastleTower(cx - 10, topY + 9, cz - 11, 3.8, 24, {
      wallMat: MAT.IVORY_DARK, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT, roofH: 15, windows: 3,
    });
    g.addCastleTower(cx + 10, topY + 9, cz - 9, 4.0, 22, {
      wallMat: MAT.CLIFF_SLATE, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT, roofH: 14, windows: 3,
    });
    g.addCastleTower(cx - 12, topY + 6, cz + 8, 3.4, 18, {
      wallMat: MAT.CLIFF_SLATE, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON_LIGHT, roofAlt: MAT.ROOF_CRIMSON, roofH: 12, windows: 2,
    });
    g.addCastleTower(cx + 12, topY + 6, cz + 6, 3.6, 20, {
      wallMat: MAT.IVORY_DARK, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT, roofH: 13, windows: 2,
    });
    // Crown Brass Beacon Spire soaring into the clouds!
    g.addCastleTower(cx, topY + 14, cz - 5, 5.2, 32, {
      wallMat: MAT.MARBLE, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT, roofH: 18, windows: 4, beacon: true,
    });
    // Brass brazier lantern cage beside the main spire
    g.fillBox(cx + 6, topY + 46, cz + 1, cx + 8, topY + 48, cz + 3, MAT.BEACON_GOLD);
    g.fillBox(cx + 6, topY + 45, cz + 1, cx + 8, topY + 45, cz + 3, MAT.BRASS);
    beacons.push({ pos: wpos(cx, topY + 66, cz - 5), color: [1.0, 0.72, 0.34], size: 34, nightOnly: false });
    beacons.push({ pos: wpos(cx + 7, topY + 47, cz + 2), color: [1.0, 0.62, 0.24], size: 18, nightOnly: false });
    flags.push({ pos: wpos(cx, topY + 68, cz - 5), size: 2.2, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 0.5 });

    // Neighboring Watchtower across the chasm (red-and-brass crown!)
    g.addCastleTower(wtx, wty + 1, wtz, 4.2, 22, {
      wallMat: MAT.CLIFF_SLATE, trimMat: MAT.BRASS,
      roofMat: MAT.ROOF_CRIMSON, roofAlt: MAT.ROOF_CRIMSON_LIGHT, roofH: 14, windows: 3, beacon: true,
    });
    flags.push({ pos: wpos(wtx, wty + 40, wtz), size: 1.7, color: MAT.BANNER_RED, alt: MAT.BANNER_GOLD, phase: 1.9 });
    beacons.push({ pos: wpos(wtx, wty + 39, wtz), color: [1.0, 0.74, 0.36], size: 20, nightOnly: false });

    // Sagging Catenary Rope Bridge spanning the open sky chasm (x = 50..76)!
    for (let x = 50; x <= 76; x++) {
      const t = (x - 50) / 26;
      const sag = Math.round(Math.sin(t * Math.PI) * 3.4);
      const by = 36 - sag;
      // Timber plank walkway
      g.set(x, by, 39, MAT.BRIDGE_PLANK);
      g.set(x, by, 40, MAT.BRIDGE_PLANK);
      g.set(x, by, 41, MAT.BRIDGE_PLANK);
      // Catenary suspension ropes on both sides
      const ropeY = 41 - Math.round(Math.sin(t * Math.PI) * 3.6);
      g.set(x, ropeY, 38, MAT.WOOD_LIGHT);
      g.set(x, ropeY, 42, MAT.WOOD_LIGHT);
      if (x % 4 === 0) {
        for (let py = by; py <= ropeY; py++) {
          g.set(x, py, 38, MAT.WOOD_DARK);
          g.set(x, py, 42, MAT.WOOD_DARK);
        }
      }
    }
    // Rope bridge tower anchor posts
    for (const ax of [50, 76]) {
      g.fillBox(ax, 36, 38, ax, 43, 38, MAT.WOOD_DARK);
      g.fillBox(ax, 36, 42, ax, 43, 42, MAT.WOOD_DARK);
      g.set(ax, 43, 38, MAT.LANTERN);
      g.set(ax, 43, 42, MAT.LANTERN);
    }

    // Lush snow-dusted alpine firs framing every ridge & crag!
    const firSpots = [
      [11, 27, 46, 11], [15, 27, 34, 10], [24, 27, 49, 9], [31, 34, 52, 10],
      [42, 34, 51, 11], [48, 33, 46, 9], [28, 35, 26, 12], [50, 35, 28, 10],
      [45, 41, 18, 12], [35, 41, 16, 11], [76, 30, 34, 10], [88, 30, 36, 11],
      [84, 30, 46, 9], [78, 30, 46, 10],
    ];
    for (const [px, py, pz, ph] of firSpots) {
      g.addPineTree(px, py, pz, ph, true);
    }
    // Frozen crystal icicle veil draping off south snow face
    g.fillBox(cx - 2, topY - 22, cz + 19, cx + 2, topY + 2, cz + 21, MAT.ICE);

    addIsland('frostcrown', 'Frostcrown Citadel', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 11. DISTANT KINGDOM: VERDANT PORT (Flourishing Green Copper-Dome Sky-Port, scale=2)
  // ===========================================================================
  {
    const g = new VoxelGrid(100, 84, 88, -660, -40, -236, 2);
    const ox = -660, oy = -40, oz = -236;
    const wpos = (lx, ly, lz) => [ox + lx * 2, oy + ly * 2, oz + lz * 2];
    const cx = 36, cz = 42, topY = 26;

    // Lush emerald terraced harbor island
    sculptIslandBody(g, cx, topY, cz, 30, 29, 26, 4007, 'blossom', { flatTop: 0.84, hillAmp: 1.8 });
    flattenTerrace(g, 24, 24, 58, 62, topY, MAT.COBBLESTONE, MAT.IVORY_DARK, 28);

    // Grand Customs House rotunda crowned by gleaming verdigris COPPER DOME!
    g.fillCylinder(34, topY + 1, 34, 11, 10, MAT.MARBLE);
    g.fillCylinder(34, topY + 1, 34, 11.4, 2, MAT.IVORY_DARK);
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      g.fillBox(
        Math.round(34 + Math.cos(ang) * 10.5), topY + 4, Math.round(34 + Math.sin(ang) * 10.5),
        Math.round(34 + Math.cos(ang) * 10.5), topY + 8, Math.round(34 + Math.sin(ang) * 10.5),
        MAT.WIN_WARM
      );
    }
    g.fillDome(34, topY + 11, 34, 11.5, MAT.ROOF_COPPER, 0.95);
    g.fillBox(33, topY + 22, 33, 35, topY + 25, 35, MAT.GOLD);

    // Twin copper-domed Guild Warehouses flanking the harbor square!
    for (const [wx, wz, dMat] of [[24, 48, MAT.COPPER], [46, 26, MAT.ROOF_COPPER]]) {
      g.fillBox(wx - 6, topY + 1, wz - 5, wx + 6, topY + 8, wz + 5, MAT.IVORY);
      g.fillBox(wx - 4, topY + 3, wz + 5, wx + 4, topY + 6, wz + 5, MAT.WIN_GOLD);
      g.fillDome(wx, topY + 9, wz, 5.5, dMat, 0.92);
      g.set(wx, topY + 15, wz, MAT.GOLD);
    }

    // Lush emerald Sky-Tree garden terrace behind the customs rotunda!
    g.fillBox(14, topY, 22, 26, topY, 42, MAT.GRASS_LIGHT);
    g.fillCylinder(19, topY + 1, 30, 3.0, 15, MAT.BARK);
    g.fillSphere(19, topY + 19, 30, 9.0, MAT.LEAF_EMERALD);
    g.fillSphere(14, topY + 16, 33, 6.0, MAT.LEAF_OAK_LIGHT);
    g.fillSphere(23, topY + 17, 27, 5.5, MAT.LEAF_EMERALD);
    g.addOakTree(18, topY + 1, 56, 31, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);
    g.addOakTree(46, topY + 1, 58, 43, MAT.LEAF_EMERALD, MAT.LEAF_OAK_LIGHT, 4);

    // Vibrant striped market awnings lining the harbor promenade!
    const awnings = [
      [34, 48, MAT.BANNER_RED], [42, 48, MAT.BANNER_SAFFRON],
      [50, 48, MAT.BANNER_TEAL], [34, 56, MAT.BANNER_GOLD],
      [42, 56, MAT.BANNER_BLUE],
    ];
    for (const [ax, az, col] of awnings) {
      g.fillBox(ax, topY + 1, az, ax + 5, topY + 1, az + 3, MAT.WOOD_LIGHT);
      for (let kx = 0; kx < 6; kx++) {
        for (let kz = 0; kz < 4; kz++) {
          g.set(ax + kx, topY + 4 - Math.floor(kz * 0.3), az + kz, kx % 2 === 0 ? col : MAT.BANNER_WHITE);
        }
      }
      g.fillBox(ax, topY + 1, az, ax, topY + 3, az, MAT.WOOD_DARK);
      g.fillBox(ax + 5, topY + 1, az, ax + 5, topY + 3, az, MAT.WOOD_DARK);
    }

    // 3 LONG Timber Boarding Piers jutting far into open sky (+X & +Z)!
    const piers = [
      [58, 34, 92, 40], // Main East Boarding Pier (docked airship moors right beside here!)
      [58, 46, 86, 51], // Secondary East Cargo Pier
    ];
    for (const [x0, z0, x1, z1] of piers) {
      g.fillBox(x0, topY, z0, x1, topY, z1, MAT.BRIDGE_PLANK);
      g.fillBox(x0, topY - 1, z0, x1, topY - 1, z1, MAT.WOOD_DARK);
      for (let px = x0 + 4; px <= x1; px += 8) {
        g.fillBox(px, topY - 5, z0, px, topY + 2, z0, MAT.WOOD_DARK);
        g.fillBox(px, topY - 5, z1, px, topY + 2, z1, MAT.WOOD_DARK);
        g.set(px, topY + 3, z0, MAT.LANTERN);
        g.set(px, topY + 3, z1, MAT.LANTERN);
      }
      // Tall timber & brass Harbor Crane with boom & cargo sling!
      const cxP = x1 - 6, czP = z0 + 2;
      g.fillBox(cxP, topY + 1, czP, cxP + 1, topY + 16, czP + 1, MAT.WOOD_DARK);
      g.fillBox(cxP, topY + 15, czP, cxP + 8, topY + 16, czP, MAT.WOOD);
      g.fillBox(cxP + 1, topY + 10, czP, cxP + 4, topY + 14, czP, MAT.BRASS);
      for (let ry = topY + 6; ry < topY + 15; ry++) g.set(cxP + 7, ry, czP, MAT.WOOD_LIGHT);
      g.fillBox(cxP + 6, topY + 4, czP - 1, cxP + 8, topY + 5, czP + 1, MAT.BANNER_SAFFRON);
      flags.push({ pos: wpos(cxP, topY + 18, czP), size: 1.9, color: MAT.BANNER_TEAL, alt: MAT.BANNER_GOLD, phase: czP * 0.2 });
    }
    // Third Southern Pier jutting toward Highspire!
    g.fillBox(30, topY, 62, 36, topY, 82, MAT.BRIDGE_PLANK);
    for (let pz = 66; pz <= 80; pz += 7) {
      g.fillBox(30, topY - 4, pz, 30, topY + 2, pz, MAT.WOOD_DARK);
      g.fillBox(36, topY - 4, pz, 36, topY + 2, pz, MAT.WOOD_DARK);
      g.set(30, topY + 3, pz, MAT.LANTERN);
      g.set(36, topY + 3, pz, MAT.LANTERN);
    }
    // Stacked cargo crates along quay
    for (const [qx, qz, col] of [[56, 31, MAT.BANNER_RED], [56, 42, MAT.BANNER_GOLD], [58, 43, MAT.BANNER_TEAL], [48, 43, MAT.WOOD_LIGHT]]) {
      g.fillBox(qx, topY + 1, qz, qx + 2, topY + 3, qz + 2, col);
    }
    beacons.push({ pos: wpos(34, topY + 25, 34), color: [0.52, 0.96, 0.78], size: 26, nightOnly: false });

    addIsland('verdant-spire', 'Verdant Port', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 12. DISTANT KINGDOM: CINDERFORGE BASTION (Southern Sky-Foundry, scale=2)
  // ===========================================================================
  {
    const g = new VoxelGrid(74, 80, 74, 40, -96, 520, 2);
    const cx = 37, cz = 37, topY = 26;
    sculptIslandBody(g, cx, topY, cz, 29, 27, 24, 5009, 'volcanic', { flatTop: 0.82, hillAmp: 2.0 });
    // Industrial forge halls, copper domes & tall smokestack chimneys
    g.fillBox(cx - 12, topY, cz - 9, cx + 12, topY + 11, cz + 9, MAT.STONE_DARK);
    g.fillBox(cx - 10, topY + 2, cz + 9, cx - 6, topY + 6, cz + 9, MAT.EMBER_GLOW);
    g.fillBox(cx + 6, topY + 2, cz + 9, cx + 10, topY + 6, cz + 9, MAT.EMBER_GLOW);
    g.fillDome(cx, topY + 11, cz, 8.5, MAT.COPPER, 0.95);
    // Twin towering iron/brass foundry stacks venting soft drifting puffs
    for (const sx of [cx - 13, cx + 13]) {
      g.fillCylinder(sx, topY, cz - 10, 3.0, 24, MAT.IRON);
      g.fillCylinder(sx, topY + 22, cz - 10, 3.6, 2, MAT.BRASS);
      smokeStacks.push({ pos: [40 + sx * 2, -96 + (topY + 25) * 2, 520 + (cz - 10) * 2], color: [0.85, 0.78, 0.74] });
    }
    beacons.push({ pos: [40 + cx * 2, -96 + (topY + 14) * 2, 520 + cz * 2], color: [1.0, 0.56, 0.25], size: 28, nightOnly: false });

    addIsland('cinderforge', 'Cinderforge Bastion', g, { shadowCaster: false });
  }

  // ===========================================================================
  // 13. 32+ SUPPORTING ISLES, ALPINE PEAKS, HAMLETS, WATCHTOWERS & HORIZON RING
  // ===========================================================================
  const rng = mulberry32(424242);
  const supportSpecs = [
    // Mid-ground charming scenic islets framing sky corridors (NOT blocking opening frame!)
    { x: 96, y: 12, z: -48, rx: 14, rz: 13, d: 24, sc: 1, theme: 'temperate', prop: 'tower' },
    { x: -118, y: 42, z: -125, rx: 18, rz: 15, d: 34, sc: 1, theme: 'alpine', prop: 'pine' },
    { x: 65, y: 58, z: -190, rx: 16, rz: 16, d: 38, sc: 1, theme: 'alpine', prop: 'shrine' },
    { x: -62, y: -36, z: 145, rx: 12, rz: 12, d: 22, sc: 1, theme: 'temperate', prop: 'cottage' },
    { x: 108, y: -38, z: 188, rx: 14, rz: 13, d: 24, sc: 1, theme: 'farm', prop: 'mill' },
    { x: 255, y: 6, z: 22, rx: 15, rz: 14, d: 26, sc: 1, theme: 'temperate', prop: 'tower' },
    { x: -290, y: 14, z: 45, rx: 17, rz: 15, d: 30, sc: 1, theme: 'temperate', prop: 'cottage' },
    { x: 220, y: 46, z: -102, rx: 15, rz: 14, d: 28, sc: 1, theme: 'blossom', prop: 'blossom' },
    { x: -85, y: 24, z: -265, rx: 18, rz: 17, d: 38, sc: 1, theme: 'alpine', prop: 'pine' },
    { x: 190, y: -32, z: 260, rx: 16, rz: 14, d: 24, sc: 1, theme: 'farm', prop: 'cottage' },
    { x: -340, y: -18, z: 280, rx: 18, rz: 17, d: 30, sc: 1, theme: 'temperate', prop: 'tower' },
    { x: 35, y: -48, z: 320, rx: 17, rz: 16, d: 26, sc: 1, theme: 'temperate', prop: 'cottage' },
    { x: -165, y: 62, z: -340, rx: 19, rz: 18, d: 44, sc: 1.5, theme: 'alpine', prop: 'pine' },
    { x: 385, y: 18, z: 115, rx: 20, rz: 18, d: 34, sc: 1.5, theme: 'desert', prop: 'tower' },
    { x: 340, y: -10, z: -180, rx: 19, rz: 17, d: 36, sc: 1.5, theme: 'blossom', prop: 'blossom' },
    { x: -420, y: 26, z: -40, rx: 20, rz: 18, d: 36, sc: 1.5, theme: 'temperate', prop: 'tower' },
    { x: -390, y: 60, z: -360, rx: 22, rz: 20, d: 48, sc: 1.8, theme: 'alpine', prop: 'pine' },
    { x: 420, y: 80, z: -380, rx: 20, rz: 18, d: 46, sc: 1.8, theme: 'alpine', prop: 'shrine' },
    // Small scenic floating crags & shards framing altitude depth
    { x: -78, y: -42, z: -56, rx: 9, rz: 9, d: 18, sc: 1, theme: 'temperate', prop: 'tree' },
    { x: 74, y: 28, z: 42, rx: 9, rz: 8, d: 18, sc: 1, theme: 'temperate', prop: 'tree' },
    { x: -185, y: -44, z: 75, rx: 10, rz: 9, d: 20, sc: 1, theme: 'temperate', prop: 'tree' },
    { x: 88, y: -58, z: -115, rx: 10, rz: 10, d: 20, sc: 1, theme: 'temperate', prop: 'tree' },
    // Far outer horizon archipelago ring (giving true atlas depth miles out!)
    { x: 820, y: 92, z: -240, rx: 24, rz: 22, d: 40, sc: 2.8, theme: 'desert', prop: 'peak' },
    { x: 790, y: 55, z: 540, rx: 24, rz: 22, d: 36, sc: 2.6, theme: 'desert', prop: 'peak' },
    { x: -780, y: 120, z: -580, rx: 24, rz: 22, d: 46, sc: 3.0, theme: 'alpine', prop: 'peak' },
    { x: -840, y: 40, z: 320, rx: 24, rz: 22, d: 38, sc: 2.8, theme: 'temperate', prop: 'peak' },
    { x: 180, y: 145, z: -860, rx: 24, rz: 22, d: 48, sc: 3.0, theme: 'alpine', prop: 'peak' },
    { x: -380, y: -20, z: 860, rx: 24, rz: 22, d: 38, sc: 2.8, theme: 'volcanic', prop: 'peak' },
    { x: 520, y: -15, z: 760, rx: 22, rz: 20, d: 34, sc: 2.6, theme: 'volcanic', prop: 'peak' },
    { x: -580, y: 95, z: -860, rx: 22, rz: 20, d: 42, sc: 2.8, theme: 'alpine', prop: 'peak' },
    { x: 920, y: 20, z: 160, rx: 20, rz: 18, d: 32, sc: 2.8, theme: 'desert', prop: 'peak' },
    { x: -940, y: 78, z: -180, rx: 22, rz: 20, d: 38, sc: 3.0, theme: 'alpine', prop: 'peak' },
    // Tall sea-stack rocky spires poking majestically straight through the lower rolling cumulus sea!
    { x: -245, y: -76, z: -175, rx: 14, rz: 14, d: 68, sc: 2.0, theme: 'alpine', prop: 'peak' },
    { x: 240, y: -64, z: -210, rx: 13, rz: 13, d: 72, sc: 2.0, theme: 'temperate', prop: 'peak' },
    { x: 420, y: -72, z: 320, rx: 15, rz: 14, d: 68, sc: 2.2, theme: 'desert', prop: 'peak' },
    { x: -460, y: -58, z: 185, rx: 16, rz: 15, d: 74, sc: 2.2, theme: 'temperate', prop: 'peak' },
    { x: 18, y: -86, z: -420, rx: 15, rz: 14, d: 70, sc: 2.4, theme: 'alpine', prop: 'peak' },
    { x: -165, y: -82, z: 420, rx: 14, rz: 13, d: 66, sc: 2.2, theme: 'volcanic', prop: 'peak' },
    // Far-horizon tiny craggy islet layers adding vast skyline scale across the cloud ocean
    { x: 520, y: 124, z: -620, rx: 10, rz: 9, d: 24, sc: 2.0, theme: 'alpine', prop: 'peak' },
    { x: -640, y: 142, z: -380, rx: 10, rz: 9, d: 26, sc: 2.0, theme: 'alpine', prop: 'peak' },
    { x: 680, y: 12, z: -120, rx: 11, rz: 9, d: 22, sc: 1.9, theme: 'temperate', prop: 'peak' },
    { x: -110, y: 98, z: -880, rx: 12, rz: 11, d: 28, sc: 2.4, theme: 'alpine', prop: 'peak' },
    { x: 420, y: 86, z: -840, rx: 11, rz: 10, d: 24, sc: 2.2, theme: 'alpine', prop: 'peak' },
    { x: -490, y: 18, z: -620, rx: 10, rz: 9, d: 22, sc: 1.8, theme: 'alpine', prop: 'peak' },
    { x: 640, y: 16, z: 420, rx: 11, rz: 10, d: 24, sc: 2.0, theme: 'desert', prop: 'peak' },
    { x: -660, y: 28, z: 480, rx: 10, rz: 9, d: 22, sc: 1.8, theme: 'temperate', prop: 'peak' },
  ];

  supportSpecs.forEach((sp, i) => {
    const padX = Math.ceil(sp.rx * 1.4 + 6);
    const padZ = Math.ceil(sp.rz * 1.4 + 6);
    const sy = Math.ceil(sp.d + 36);
    const g = new VoxelGrid(padX * 2, sy, padZ * 2, sp.x - padX * sp.sc, sp.y - (sp.d + 2) * sp.sc, sp.z - padZ * sp.sc, sp.sc);
    const lx = padX, ly = sp.d + 2, lz = padZ;
    const isPeak = sp.prop === 'peak';
    sculptIslandBody(g, lx, ly, lz, sp.rx, sp.rz, sp.d, 6000 + i * 37, sp.theme, {
      flatTop: isPeak ? 0.3 : 0.72,
      hillAmp: isPeak ? 6.0 : 2.2,
      overhang: isPeak ? 0.15 : 0.25,
      peakBias: isPeak ? [lx, lz, 20, sp.rx * 0.75] : null,
    });

    if (sp.prop === 'tower') {
      g.addCastleTower(lx, ly, lz, 3.2, 13, {
        roofH: 9, windows: 2,
        wallMat: sp.theme === 'desert' ? MAT.SAND_LIGHT : MAT.IVORY,
        roofMat: sp.theme === 'desert' ? MAT.ROOF_OCHRE : MAT.ROOF_BLUE,
      });
      if (sp.sc <= 1.5) {
        flags.push({
          pos: [sp.x, sp.y + 23 * sp.sc, sp.z],
          size: 0.9 * sp.sc, color: sp.theme === 'desert' ? MAT.BANNER_SAFFRON : MAT.BANNER_RED,
          alt: MAT.BANNER_GOLD, phase: i * 0.7,
        });
      }
    } else if (sp.prop === 'cottage') {
      g.addHouse(lx - 4, ly + 1, lz - 3, 8, 7, 6, {
        wallMat: i % 2 === 0 ? MAT.PLASTER_CREAM : MAT.PLASTER_WARM,
        roofMat: i % 2 === 0 ? MAT.ROOF_TERRACOTTA : MAT.ROOF_BLUE,
        roofAlt: i % 2 === 0 ? MAT.ROOF_OCHRE : MAT.ROOF_BLUE_LIGHT,
      });
      g.addOakTree(lx + 7, ly + 1, lz + 4, i, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 4);
    } else if (sp.prop === 'mill') {
      g.fillCylinder(lx, ly, lz, 3.4, 12, MAT.IVORY_DARK);
      g.fillCone(lx, ly + 12, lz, 3.9, 6, MAT.ROOF_TERRACOTTA, MAT.ROOF_OCHRE);
      windmills.push({
        pos: [sp.x, sp.y + 10 * sp.sc, sp.z + 4.4 * sp.sc],
        dir: [0, 1], radius: 9.2 * sp.sc, speed: 0.45 + rng() * 0.25, color: '#f2e6cf',
      });
    } else if (sp.prop === 'blossom') {
      g.addOakTree(lx - 3, ly + 1, lz - 2, i + 11, MAT.LEAF_BLOSSOM, MAT.LEAF_BLOSSOM_LIGHT, 4);
      g.addOakTree(lx + 4, ly + 1, lz + 3, i + 23, MAT.LEAF_BLOSSOM, MAT.LEAF_BLOSSOM_LIGHT, 3);
      petalZones.push({ pos: [sp.x, sp.y + 6 * sp.sc, sp.z], radius: 18 * sp.sc });
    } else if (sp.prop === 'pine') {
      g.addPineTree(lx - 4, ly + 2, lz, 10, true);
      g.addPineTree(lx + 4, ly + 1, lz - 3, 9, true);
      g.addPineTree(lx + 1, ly + 1, lz + 5, 8, false);
    } else if (sp.prop === 'shrine') {
      g.fillCylinder(lx, ly, lz, 5, 2, MAT.MARBLE);
      for (const [ox, oz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        g.fillBox(lx + ox, ly + 2, lz + oz, lx + ox, ly + 8, lz + oz, MAT.MARBLE);
      }
      g.fillDome(lx, ly + 8, lz, 4.5, MAT.ROOF_TEAL, 0.9);
      g.set(lx, ly + 4, lz, MAT.CRYSTAL_CYAN);
    } else if (sp.prop === 'tree') {
      g.addOakTree(lx, ly + 1, lz, i + 5, MAT.LEAF_OAK, MAT.LEAF_OAK_LIGHT, 3);
    }

    addIsland(`isle-${i}`, `Sky Islet ${i + 1}`, g, {
      shadowCaster: false,
      farOnly: sp.sc >= 2.5,
      collider: sp.sc < 2.5,
    });
  });

  // Landmark catalog for seamless navigation & tour targeting
  const landmarks = [
    { id: 'highspire', name: 'Highspire', subtitle: 'The Ivory Citadel', pos: [-94, 48, 162], target: [0, 28, -4], secret: false },
    { id: 'westmarch', name: 'Cloudspan', subtitle: 'Viaduct & Westmarch', pos: [-98, 22, 92], target: [-102, 16, 14], secret: false },
    { id: 'port-gale', name: 'Port Gale', subtitle: 'Skyship Harbor', pos: [-112, 16, 255], target: [-198, -6, 162], secret: false },
    { id: 'windmills', name: 'Ambermeal', subtitle: 'Windmill Downs', pos: [112, 18, 206], target: [176, -4, 120], secret: false },
    { id: 'petalfall', name: 'Petalfall', subtitle: 'Blossom Orchards', pos: [92, 54, -84], target: [142, 32, -155], secret: false },
    { id: 'aetherwatch', name: 'Observatory', subtitle: 'Aetherwatch Spire', pos: [338, 146, -214], target: [275, 128, -295], secret: false },
    { id: 'saffron-keep', name: 'Saffron Keep', subtitle: 'Eastern Kingdom', pos: [418, 92, 318], target: [532, 62, 198], secret: false },
    { id: 'frostcrown', name: 'Frostcrown', subtitle: 'Red & Brass Citadel', pos: [-168, 162, -418], target: [-256, 108, -562], secret: false },
    { id: 'verdant-spire', name: 'Verdant Port', subtitle: 'Green Copper Harbor', pos: [-436, 62, -34], target: [-546, 26, -152], secret: false },
    { id: 'cinderforge', name: 'Cinderforge', subtitle: 'Basalt Foundry', pos: [204, 18, 704], target: [114, -22, 594], secret: false },
    { id: 'skyheart', name: 'Skyheart', subtitle: 'The Sunken Sanctum', pos: [0, -96, 48], target: [0, -104, 4], secret: true },
  ];

  return {
    islands,
    windmills,
    flags,
    waterfalls,
    smokeStacks,
    beacons,
    petalZones,
    colliders,
    landmarks,
    secretPos: [0, -106, 4],
    skyheartCenter: [0, -102, 4],
    observatoryCenter: [275, 134, -295],
  };
}
