/* Assemble the archipelago, dynamic craft, clouds, landmarks and aerial tour. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const C = P.C;
  const W = global.SM.WORLD;
  const VOX = global.SM.VOX;

  function buildScene(quality) {
    const low = quality === 'low';
    const chunks = [];
    const islands = [];

    function finishGrid(g, opts) {
      opts = opts || {};
      const cs = opts.chunkSize || 32;
      const meshChunks = VOX.meshGrid(g, g.scale, cs, {
        shadows: opts.shadows !== false,
        island: opts.name || ''
      });
      for (const ch of meshChunks) chunks.push(ch);
      islands.push({ name: opts.name || '', grid: g, chunks: meshChunks });
      return g;
    }

    // ---- Hero island and viaduct ----
    const aurelia = W.buildAurelia();
    // Cathedral spire needs extra headroom; rebuild with taller grid (see world.js override below).
    finishGrid(aurelia, { name: 'Aurelia', chunkSize: 32 });
    finishGrid(W.buildViaduct(), { name: 'The Sunlit Viaduct', chunkSize: 32 });
    // Sprawling alpine citadel + watchtower + rope bridge (shared procedural builders).
    for (const part of W.buildAlpineCitadel())
      finishGrid(part.grid, { name: part.name, chunkSize: 32, shadows: part.shadows });

    // ---- Generic island constructor ----
    function addIsland(spec) {
      const scale = spec.scale || 1;
      const rVox = Math.max(6, Math.round(spec.radius / scale));
      const sx = Math.round(rVox * 2 + 10);
      const sz = sx;
      const cx = sx >> 1, cz = sz >> 1;
      const depthVox = Math.max(8, Math.round((spec.depth || spec.radius * 0.85) / scale));
      const head = Math.max(12, Math.round((spec.head || 28) / scale));
      const topY = depthVox + (spec.theme === 'underworld' ? Math.round(68 / scale) : 0) + 2;
      const sy = topY + head + 6;
      const origin = [
        spec.x - cx * scale,
        spec.y - topY * scale,
        spec.z - cz * scale
      ];
      const g = W.makeGrid(sx, sy, sz, origin, scale);
      g.topY = topY;
      const under = spec.theme === 'underworld';
      const theme = spec.theme || 'ruins';
      const biome = {
        alpine: { grass: C.snow, dirt: C.rock4, rockA: C.rock3, rockB: C.slate1, seamColor: C.ice3, seamColor2: C.ice2 },
        ember:  { grass: C.ironDark, dirt: C.iron2, rockA: C.iron, rockB: C.rock4, seamColor: C.window2, seamColor2: C.copper },
        underworld: { grass: C.aetherDeep, dirt: C.aetherDeep, rockA: C.rock4, rockB: C.slate2, seamColor: C.aether2, seamColor2: C.crystalPurple },
        garden: { grass: C.grass2, dirt: C.earth2, rockA: C.earth, rockB: C.rock2, seamColor: C.jade, seamColor2: C.oreGold },
        observatory: { grass: C.grass5, dirt: C.earth3, rockA: C.rock2, rockB: C.slate1, seamColor: C.gold2, seamColor2: C.crystalPurple },
        harbor: { grass: C.grass3, dirt: C.sand3, rockA: C.sand4, rockB: C.rock2, seamColor: C.copper, seamColor2: C.stoneLight }
      }[theme] || {};
      const surf = W.sculptIsland(g, {
        cx, cz, topY, radius: rVox, depth: depthVox, seed: spec.seed,
        rough: spec.rough !== undefined ? spec.rough : 0.17,
        under,
        rockA: biome.rockA || C.earth, rockB: biome.rockB || C.rock2,
        grass: biome.grass !== undefined ? biome.grass : C.grass,
        dirt: biome.dirt !== undefined ? biome.dirt : C.earth2,
        seamColor: biome.seamColor || C.oreGold, seamColor2: biome.seamColor2 || C.amethyst,
        caves: spec.caves === undefined ? (low ? 2 : 4) : spec.caves,
        roots: low ? 8 : Math.round(rVox * 0.35),
        topHeight: (x, z, d) => {
          const n = P.fbm2(x * 0.08, z * 0.08, spec.seed + 21, 3) - 0.5;
          return Math.round(n * Math.min(7, rVox * 0.22) + Math.max(0, d - 0.72) * -2);
        }
      });
      // Flatten a buildable plateau near the center.
      const flatR = Math.max(3, Math.round(rVox * 0.58));
      for (let z = cz - flatR; z <= cz + flatR; z++)
        for (let x = cx - flatR; x <= cx + flatR; x++) {
          if (Math.hypot(x - cx, z - cz) > flatR) continue;
          g.box(x, topY + 1, z, x, topY + Math.max(1, Math.round(head * 0.5)), z, 0);
          g.set(x, topY, z, biome.grass !== undefined ? biome.grass : C.grass);
        }
      switch (theme) {
        case 'castle': W.decorateCastleIsland(g, topY, spec.seed, { compact: scale > 1.6 || spec.radius < 28, redRoof: spec.redRoof }); break;
        case 'alpine': W.decorateAlpine(g, topY, spec.seed); break;
        case 'orchard': W.decorateOrchard(g, topY, spec.seed); break;
        case 'harbor': W.decorateHarbor(g, topY, spec.seed); break;
        case 'verdant': W.decorateVerdantPort(g, topY, spec.seed); break;
        case 'lighthouse': W.decorateLighthouse(g, topY, spec.seed); break;
        case 'observatory': W.decorateObservatory(g, topY, spec.seed); break;
        case 'ember': W.decorateEmberforge(g, topY, spec.seed); break;
        case 'garden': W.decorateGarden(g, topY, spec.seed); break;
        case 'underworld': W.decorateUnderworld(g, topY, { seed: spec.seed, depth: depthVox }); break;
        default: W.decorateRuins(g, topY, spec.seed); break;
      }
      // Small waterfall on islands that call for one.
      if (spec.waterfall) {
        const a = (spec.seed % 8) / 8 * Math.PI * 2;
        const wx = Math.round(cx + Math.cos(a) * rVox * 0.85);
        const wz = Math.round(cz + Math.sin(a) * rVox * 0.85);
        const wy = Math.round(surf.topAt[P.clamp(wz, 0, sz - 1) * sx + P.clamp(wx, 0, sx - 1)]);
        const len = Math.min(depthVox + 12, Math.round(38 / scale));
        for (let dy = 0; dy < len; dy++)
          g.set(wx, wy - dy, wz, dy > len - 8 ? C.foam : (dy % 3 === 0 ? C.water3 : C.water2));
        spec.waterfallPos = W.wpos(g, wx, wy - len, wz);
      }
      return finishGrid(g, {
        name: spec.name,
        chunkSize: scale > 2.2 ? 32 : 28,
        shadows: spec.shadows !== false
      });
    }

    // ---- Sister island at the far end of the viaduct ----
    const bellwether = W.makeGrid(58, 96, 58, [121, -40, 9], 1.0);
    W.sculptIsland(bellwether, {
      cx: 29, cz: 29, topY: 45, radius: 25, depth: 36, seed: 31,
      rockA: C.earth, rockB: C.rock2, grass: C.grass2, seamColor: C.copper, seamColor2: C.jade,
      caves: 5, roots: 16
    });
    bellwether.box(8, 45, 8, 50, 45, 50, C.grass2);
    for (let z = 10; z < 48; z++) for (let x = 10; x < 48; x++) bellwether.set(x, 45, z, ((x >> 1) + (z >> 1)) & 1 ? C.grass2 : C.grass);
    W.decorateOrchard(bellwether, 45, 32);
    // Windmill tower on the hill overlooking the viaduct.
    W.tower(bellwether, 36, 34, 46, 6, 14, { spire: false, windows: true, stone: C.ivory2 });
    bellwether.pyramidRoof(36, 34, 60, 4, 4, C.blue1, C.blue2);
    W.flag(bellwether, 36, 66, 34, 4, C.bannerRed, 1);
    const brnd = P.rng(313);
    for (let k = 0; k < 12; k++) {
      const tx = 12 + Math.floor(brnd() * 34), tz = 14 + Math.floor(brnd() * 32);
      if (bellwether.get(tx, 45, tz) === C.grass2 && bellwether.get(tx, 46, tz) === 0)
        W.autumnTree(bellwether, tx, 46, tz, 4 + Math.floor(brnd() * 2), brnd);
    }
    finishGrid(bellwether, { name: 'Bellwether Mills' });

    // ---- The Archipelago ----
    const SPECS = [
      // Near ring
      { name: 'The Whispering Orchard', x: -122, y: -14, z: -46, radius: 28, scale: 1.0, depth: 30, head: 22, seed: 201, theme: 'orchard', waterfall: true },
      { name: 'Lantern Rock', x: -96, y: 30, z: -122, radius: 17, scale: 1.0, depth: 26, head: 44, seed: 202, theme: 'lighthouse' },
      { name: 'Port Celeste', x: 198, y: -26, z: 98, radius: 32, scale: 1.15, depth: 34, head: 30, seed: 203, theme: 'harbor' },
      { name: 'The Sunlit Cleft', x: 118, y: -58, z: 96, radius: 15, scale: 1.0, depth: 24, head: 18, seed: 205, theme: 'garden', waterfall: true },
      { name: 'The Sunken Choir', x: 6, y: -176, z: 22, radius: 30, scale: 1.15, depth: 36, head: 30, seed: 206, theme: 'underworld', shadows: false },
      { name: 'Aether Shard', x: -108, y: -148, z: -84, radius: 17, scale: 1.35, depth: 28, head: 26, seed: 207, theme: 'underworld', shadows: false },
      { name: 'The Lower Choir', x: 126, y: -162, z: -104, radius: 16, scale: 1.35, depth: 26, head: 24, seed: 208, theme: 'underworld', shadows: false },
      // Mid ring
      { name: 'The Frost Spires', x: -268, y: 78, z: -238, radius: 52, scale: 1.55, depth: 48, head: 52, seed: 301, theme: 'alpine', waterfall: true },
      { name: 'The Verdant Port', x: 306, y: -8, z: -188, radius: 46, scale: 1.45, depth: 44, head: 44, seed: 302, theme: 'verdant' },
      { name: 'The Ruined Observatory', x: 148, y: 118, z: -344, radius: 38, scale: 1.35, depth: 42, head: 46, seed: 303, theme: 'observatory' },
      { name: 'Emberforge', x: -318, y: -58, z: 96, radius: 40, scale: 1.45, depth: 42, head: 40, seed: 304, theme: 'ember' },
      { name: 'Vale-Azure', x: 42, y: 50, z: -438, radius: 56, scale: 1.75, depth: 48, head: 58, seed: 305, theme: 'castle' },
      { name: 'The Crimson March', x: -430, y: 32, z: -308, radius: 46, scale: 1.75, depth: 44, head: 54, seed: 306, theme: 'castle', redRoof: true },
      { name: 'Skygarden of Sera', x: 368, y: 92, z: 64, radius: 34, scale: 1.45, depth: 36, head: 28, seed: 307, theme: 'garden' },
      { name: 'The Millstone Reach', x: -172, y: -72, z: -298, radius: 32, scale: 1.3, depth: 34, head: 26, seed: 308, theme: 'orchard', waterfall: true },
      { name: 'Watchtower Crag', x: 118, y: -96, z: -216, radius: 19, scale: 1.2, depth: 32, head: 40, seed: 309, theme: 'observatory' },
      { name: 'Shattered Aqueduct', x: -214, y: 124, z: 24, radius: 26, scale: 1.35, depth: 34, head: 30, seed: 310, theme: 'ruins' },
      { name: 'Orchard Isle of Lym', x: 236, y: 136, z: -88, radius: 30, scale: 1.35, depth: 34, head: 26, seed: 311, theme: 'orchard' },
      { name: 'Cloudhaven', x: -384, y: 102, z: -64, radius: 28, scale: 1.4, depth: 36, head: 44, seed: 312, theme: 'castle' },
      { name: 'The Bell Towers', x: 424, y: -62, z: -296, radius: 32, scale: 1.55, depth: 38, head: 48, seed: 313, theme: 'castle', redRoof: true },
      { name: 'The Deep Lantern', x: 232, y: -158, z: -196, radius: 24, scale: 1.6, depth: 32, head: 30, seed: 314, theme: 'underworld', shadows: false },
      // Far kingdoms & mountain ranges
      { name: 'The Far Crown', x: 64, y: 150, z: -780, radius: 96, scale: 2.9, depth: 68, head: 72, seed: 401, theme: 'castle' },
      { name: 'Glacier Reach', x: -550, y: 168, z: -630, radius: 90, scale: 2.7, depth: 66, head: 70, seed: 402, theme: 'alpine' },
      { name: 'Sunken Citadel', x: 630, y: -40, z: -660, radius: 74, scale: 2.5, depth: 60, head: 60, seed: 403, theme: 'castle', redRoof: true },
      { name: 'Valoria', x: -770, y: -24, z: -490, radius: 78, scale: 2.7, depth: 58, head: 62, seed: 404, theme: 'castle' },
      { name: 'The Ember Isles', x: 530, y: -112, z: -490, radius: 62, scale: 2.3, depth: 52, head: 46, seed: 405, theme: 'ember' },
      { name: 'Aether Spire', x: -130, y: -196, z: -780, radius: 56, scale: 2.5, depth: 50, head: 48, seed: 406, theme: 'underworld', shadows: false },
      { name: 'Windward Kingdom', x: 310, y: 210, z: -880, radius: 82, scale: 3.0, depth: 62, head: 66, seed: 407, theme: 'castle' },
      { name: 'The Silent Peaks', x: -920, y: 132, z: -810, radius: 98, scale: 3.2, depth: 70, head: 72, seed: 408, theme: 'alpine' },
      { name: 'Isles of the Dawn', x: 880, y: 96, z: -250, radius: 72, scale: 2.8, depth: 56, head: 44, seed: 409, theme: 'orchard' },
      { name: 'The Last Bastion', x: -40, y: -86, z: 860, radius: 62, scale: 2.6, depth: 50, head: 52, seed: 410, theme: 'ruins' },
      { name: 'The Golden Atoll', x: 680, y: 240, z: 180, radius: 58, scale: 2.4, depth: 48, head: 44, seed: 411, theme: 'garden' }
    ];
    const activeSpecs = low ? SPECS.filter((s, i) => i < 22 || i % 2 === 0) : SPECS;
    for (const spec of activeSpecs) {
      const g = addIsland(spec);
      spec.grid = g;
    }

    // ---- Small floating shards, monoliths and sky-islets ----
    const shardRnd = P.rng(99117);
    const shardCount = low ? 22 : 42;
    for (let i = 0; i < shardCount; i++) {
      const ang = shardRnd() * Math.PI * 2;
      const dist = 80 + shardRnd() * 620;
      const x = Math.round(Math.cos(ang) * dist);
      const z = Math.round(Math.sin(ang) * dist - 140);
      const y = Math.round((shardRnd() - 0.4) * 300 - 40);
      // Keep the opening sightline and the viaduct corridor clear of clutter.
      if (Math.hypot(x, z - 120) < 55 && Math.abs(y) < 60) continue;
      if (x > 10 && x < 195 && z > -10 && z < 80 && y > -70 && y < 130) continue;
      const scale = 1.2 + shardRnd() * 1.3;
      const rv = 4 + Math.floor(shardRnd() * 5);
      const sx = rv * 2 + 8, sy = rv * 2 + 34, sz = sx;
      const cx = sx >> 1, cz = sz >> 1, topY = rv * 2 + 8;
      const g = W.makeGrid(sx, sy, sz, [x - cx * scale, y - topY * scale, z - cz * scale], scale);
      W.sculptIsland(g, {
        cx, cz, topY, radius: rv, depth: rv * 2 + 4, seed: 500 + i,
        rough: 0.28, caves: 1, roots: 3,
        seamColor: shardRnd() > 0.5 ? C.oreGold : C.amethyst
      });
      if (shardRnd() > 0.55) {
        const th = 3 + Math.floor(shardRnd() * 3);
        W.tower(g, cx, cz, topY + 1, 3, th, {
          roofH: 2, windows: false, stone: C.ivory3
        });
        W.flag(g, cx, topY + th + 4, cz, 2, C.bannerRed, 1);
      } else if (shardRnd() > 0.4) {
        W.tree(g, cx, topY + 1, cz, 4, 'blossom', shardRnd);
      }
      finishGrid(g, { name: 'Sky Shard', chunkSize: 28, shadows: false });
    }

    // ---- Animated meshes: airships, windmill sails, birds ----
    function makeAirship(opt) {
      const g = new VOX.VoxelGrid(34, 18, 16);
      const stripe = opt.stripe || C.blue1, stripe2 = opt.stripe2 || C.ivory;
      const wood = C.wood2, gold = C.gold;
      const cx = 17, cy = 11, cz = 8;
      // Bulbous striped envelope (tapered ellipsoid).
      for (let x = 1; x <= 32; x++) {
        const u = (x - cx) / 15.5;
        const r = Math.sqrt(Math.max(0, 1 - u * u));
        const ry = Math.max(0, Math.round(r * 5.2)), rz = Math.max(0, Math.round(r * 5.2));
        for (let z = cz - rz; z <= cz + rz; z++)
          for (let y = cy - ry; y <= cy + ry; y++) {
            const q = ((z - cz) / Math.max(1, rz)) ** 2 + ((y - cy) / Math.max(1, ry)) ** 2;
            if (q > 1.05) continue;
            let col = ((x >> 2) & 1) ? stripe : stripe2;
            if (Math.abs(y - cy) <= 1 && (x % 5 === 0)) col = gold;
            if (y > cy + ry - 1) col = C.white;
            g.set(x, y, z, col);
          }
      }
      // Keel, ribs and gondola.
      g.box(5, cy - 7, cz - 1, 28, cy - 7, cz + 1, wood);
      for (const rx of [8, 14, 20, 26]) {
        g.box(rx, cy - 6, cz - 1, rx, cy - 4, cz + 1, C.gold2);
        g.box(rx, cy - 6, cz - 3, rx, cy - 6, cz + 3, wood);
      }
      const gy = cy - 9;
      g.box(11, gy, cz - 2, 25, gy + 2, cz + 2, C.ivory2);
      g.box(10, gy + 2, cz - 2, 26, gy + 2, cz + 2, C.redRoof);
      for (let x = 12; x <= 24; x += 3) {
        g.set(x, gy + 1, cz + 2, C.windowBright);
        g.set(x, gy + 1, cz - 2, C.windowBright);
      }
      g.box(16, gy - 1, cz - 1, 20, gy, cz + 1, wood);
      // Tail fins.
      for (let x = 26; x <= 32; x++) {
        const h = Math.round((x - 25) * 0.9);
        g.box(x, cy + 3, cz, x, cy + 3 + h, cz, stripe);
        g.box(x, cy - 3 - h, cz, x, cy - 3, cz, stripe);
        g.box(x, cy, cz + 3, x, cy, cz + 3 + h, stripe2);
        g.box(x, cy, cz - 3 - h, x, cy, cz - 3, stripe2);
      }
      // Bow lantern and pennant.
      g.set(2, cy, cz, C.windowBright);
      W.flag(g, 3, cy + 5, cz, 4, opt.banner || C.bannerRed, -1);
      const mesh = VOX.meshLocal(g, opt.scale || 1, [cx, cy, cz]);
      mesh.center = [0, 0, 0]; mesh.radius = 22 * (opt.scale || 1);
      return { mesh, grid: g };
    }

    function makePropeller() {
      const g = new VOX.VoxelGrid(3, 9, 9);
      g.box(0, 0, 0, 0, 0, 0, C.gold2);
      for (let a = 0; a < 4; a++) {
        const dx = Math.round(Math.cos(a * Math.PI / 2)), dy = Math.round(Math.sin(a * Math.PI / 2));
        for (let r = 1; r <= 4; r++) g.set(1, 4 + dy * r, 4 + dx * r, C.wood2);
      }
      return VOX.meshLocal(g, 1, [0, 4, 4]);
    }

    function makeWindmillSails() {
      const g = new VOX.VoxelGrid(3, 19, 19);
      g.box(0, 8, 8, 2, 10, 10, C.woodDark);
      for (let a = 0; a < 4; a++) {
        const ang = a * Math.PI / 2 + 0.18;
        for (let r = 2; r <= 9; r++) {
          const y = Math.round(9 + Math.sin(ang) * r), z = Math.round(9 + Math.cos(ang) * r);
          for (let t = -1; t <= 1; t++) {
            const yy = Math.round(9 + Math.sin(ang + 0.08 * t) * r);
            const zz = Math.round(9 + Math.cos(ang + 0.08 * t) * r);
            g.set(1, yy, zz, r > 7 ? C.wood2 : C.sail);
          }
        }
      }
      return VOX.meshLocal(g, 1, [1, 9, 9]);
    }

    function makeBird() {
      const g = new VOX.VoxelGrid(7, 4, 9);
      g.box(2, 1, 4, 4, 1, 4, C.ironDark);
      g.set(5, 1, 4, C.gold);
      // Wings spread in +/-Z so a rotation about local X flaps them.
      for (const s of [-1, 1]) {
        g.set(3, 2, 4 + s, C.ivory3);
        g.set(3, 2, 4 + s * 2, C.ivory3);
        g.set(2, 2, 4 + s * 3, C.ivory2);
        g.set(2, 2, 4 + s * 4, C.ivory2);
      }
      return VOX.meshLocal(g, 0.7, [3, 1, 4]);
    }

    const airshipDefs = [
      // Hero airship: sails across the upper-left sky of the opening shot.
      { name: 'Aurelia', stripe: C.blue1, stripe2: C.ivory, banner: C.bannerRed, scale: 0.85,
        center: [10, 0, -20], rx: 95, rz: 85, y: 72, speed: -0.042, phase: 2.72, amp: 4 },
      { name: 'Morningstar', stripe: C.redRoof, stripe2: C.ivory2, banner: C.bannerGold || C.gold, scale: 0.92,
        center: [90, 0, -90], rx: 120, rz: 95, y: 64, speed: 0.045, phase: 0.6, amp: 6 },
      { name: 'Celeste', stripe: C.blue3, stripe2: C.white, banner: C.bannerBlue, scale: 0.85,
        center: [-180, 0, -160], rx: 140, rz: 110, y: 98, speed: 0.04, phase: 1.8, amp: 8 },
      { name: 'Zephyr', stripe: C.tealRoof, stripe2: C.sail, banner: C.bannerPurple, scale: 0.8,
        center: [230, 0, 40], rx: 110, rz: 130, y: 34, speed: 0.05, phase: 3.4, amp: 5 },
      { name: 'Iron Heron', stripe: C.iron2, stripe2: C.sand, banner: C.bannerCrimson, scale: 0.78,
        center: [-300, 0, 60], rx: 150, rz: 120, y: -10, speed: 0.038, phase: 5.0, amp: 7 },
      { name: 'The Golden Wake', stripe: C.gold2, stripe2: C.white2, banner: C.bannerRed, scale: 0.82,
        center: [280, 0, -260], rx: 170, rz: 130, y: 120, speed: 0.036, phase: 2.1, amp: 9 },
      { name: 'Skylark', stripe: C.bannerPurple, stripe2: C.ivory, banner: C.bannerBlue, scale: 0.76,
        center: [40, 0, -430], rx: 210, rz: 150, y: 140, speed: 0.032, phase: 4.4, amp: 10 },
      { name: 'The Deep Bell', stripe: C.aetherDeep, stripe2: C.aether2, banner: C.aetherGold, scale: 0.85,
        center: [0, 0, -20], rx: 100, rz: 80, y: -136, speed: 0.05, phase: 1.1, amp: 6 },
      { name: 'Northwind', stripe: C.blue2, stripe2: C.sand, banner: C.bannerRed, scale: 0.72,
        center: [-480, 0, -380], rx: 230, rz: 180, y: 190, speed: 0.028, phase: 0.2, amp: 12 }
    ];
    const airships = airshipDefs.map(d => {
      const built = makeAirship(d);
      return Object.assign({}, d, { mesh: built.mesh });
    });
    const propellerMesh = makePropeller();
    const sailMesh = makeWindmillSails();
    const birdMesh = makeBird();

    // Windmill locations in world space (aligned to towers built on islands).
    const windmills = [
      { pos: W.wpos(bellwether, 36, 55, 34), scale: 1.1, speed: 0.8, phase: 0 }
    ];
    activeSpecs.forEach((spec, idx) => {
      if (spec.theme !== 'orchard' || !spec.grid) return;
      const g = spec.grid, sc = g.scale;
      windmills.push({
        pos: [g.origin[0] + (g.sx * 0.36) * sc, g.origin[1] + (g.topY + 11) * sc, g.origin[2] + (g.sz * 0.36) * sc],
        scale: sc * 0.9, speed: 0.55 + (idx % 5) * 0.06, phase: idx
      });
    });

    // ---- Bird flocks ----
    const birds = [];
    const birdRnd = P.rng(7711);
    const flockCenters = [
      [0, 18, 0, 42], [150, 18, -8, 36], [-122, 6, -46, 38],
      [-268, 96, -238, 60], [306, 14, -188, 55], [42, 68, -438, 70]
    ];
    for (let f = 0; f < flockCenters.length; f++) {
      const fc = flockCenters[f];
      const n = low ? 5 : 9;
      for (let i = 0; i < n; i++) {
        birds.push({
          center: [fc[0], fc[1], fc[2]], radius: fc[3] * (0.6 + birdRnd() * 0.6),
          height: (birdRnd() - 0.5) * 18, speed: 0.18 + birdRnd() * 0.14,
          phase: birdRnd() * Math.PI * 2, scale: 0.7 + birdRnd() * 0.6
        });
      }
    }

    // ---- Distant spires piercing the lower cloud sea ----
    const spireSites = [
      [240, -54, -180, 1.8, 62], [-180, -60, -260, 2.0, 70], [380, -50, -340, 2.4, 76],
      [-60, -58, -420, 2.2, 68], [520, -64, -120, 2.4, 74], [-320, -52, -80, 2.0, 64],
      [120, -60, 260, 1.8, 58], [-260, -58, 180, 2.0, 62], [430, -56, 120, 2.2, 66]
    ];
    for (let i = 0; i < spireSites.length; i++) {
      const s = spireSites[i], sc = s[3], h = Math.round(s[4] / sc);
      const sx = 16, sz = 16, sy = h + 18;
      const g = W.makeGrid(sx, sy, sz, [s[0] - sx * sc * 0.5, s[1] - (sy - 8) * sc, s[2] - sz * sc * 0.5], sc);
      const srnd = P.rng(1900 + i * 37);
      for (let dy = 0; dy < sy - 8; dy++) {
        const t = dy / (sy - 8);
        const r = Math.max(0, Math.round(5.2 * Math.pow(1 - t, 0.68) + Math.sin(dy * 0.25 + i) * 0.5));
        for (let dz = 8 - r; dz <= 8 + r; dz++)
          for (let dx = 8 - r; dx <= 8 + r; dx++) {
            if (Math.hypot(dx - 8, dz - 8) > r + 0.35) continue;
            const c = (dy % 7 === 0) ? C.rock3 : (dy > (sy - 8) * 0.78 ? C.earth4 : C.rock4);
            g.set(dx, dy, dz, c);
          }
      }
      g.box(7, sy - 8, 7, 9, sy - 5, 9, C.ivory3);
      g.pyramidRoof(8, 8, sy - 4, 2, 4, C.blue1, C.blue3);
      g.set(8, sy - 1, 8, C.windowBright);
      if (srnd() > 0.4) W.flag(g, 8, sy - 1, 8, 3, C.bannerRed, 1);
      finishGrid(g, { name: 'Cloud Spire', chunkSize: 28, shadows: false });
    }

    // ---- Sculpted, sun-edged cumulus banks breaking up the lower cloud sea ----
    const bankSites = [
      [-42, -99, 62, 22, 10, 1.35], [72, -94, 96, 26, 11, 1.4], [176, -100, 78, 24, 10, 1.45],
      [-136, -112, 118, 28, 12, 1.6], [252, -108, 150, 30, 12, 1.6], [20, -124, -24, 34, 14, 1.8],
      [-210, -126, 10, 30, 12, 1.75], [310, -120, -80, 32, 13, 1.8], [-60, -134, 220, 30, 12, 1.7],
      [140, -138, 230, 32, 13, 1.8], [-320, -118, -140, 34, 13, 1.9], [420, -130, 110, 36, 14, 2.0],
      [-160, -142, -240, 34, 13, 2.0], [260, -150, -260, 36, 14, 2.1]
    ];
    for (let i = 0; i < bankSites.length; i++) {
      const s = bankSites[i], sc = s[5];
      if (low && i > 8) continue;
      const g = W.buildCloudBank(5100 + i * 29, s[3], s[4], sc);
      g.origin = [s[0] - g.sx * sc * 0.5, s[1] - 3 * sc, s[2] - g.sz * sc * 0.5];
      finishGrid(g, { name: 'Cloud Bank', chunkSize: 32, shadows: false });
    }

    // ---- Layered distant tiny craggy islets for a sense of vast scale ----
    const irnd = P.rng(66031);
    const isletCount = low ? 18 : 34;
    for (let i = 0; i < isletCount; i++) {
      const ang = irnd() * Math.PI * 2;
      const dist = 230 + irnd() * 760;
      const x = Math.round(Math.cos(ang) * dist);
      const z = Math.round(Math.sin(ang) * dist - 150);
      if (x > -40 && x < 200 && z > -10 && z < 110) continue; // keep viaduct sky clean
      const y = Math.round(-130 + irnd() * 340);
      const sc = 1.5 + irnd() * 1.5;
      const h = Math.round(10 + irnd() * 16);
      const g = W.makeGrid(12, h + 8, 12, [x - 6 * sc, y - (h + 2) * sc, z - 6 * sc], sc);
      for (let dy = 0; dy < h; dy++) {
        const t = dy / h;
        const r = Math.max(0.6, (3.6 + Math.sin(dy * 0.42 + i) * 0.8) * Math.pow(1 - t, 0.72));
        for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++)
          for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
            if (dx * dx + dz * dz > r * r + 0.3) continue;
            const c = dy > h * 0.85 ? C.snow : (dy % 5 === 0 ? C.slate1 : C.rock3);
            g.set(6 + dx, dy, 6 + dz, c);
          }
      }
      if (irnd() > 0.65) W.flag(g, 6, h, 6, 3, irnd() > 0.5 ? C.bannerRed : C.bannerBlue, 1);
      finishGrid(g, { name: 'Distant Islet', chunkSize: 28, shadows: false });
    }

    // ---- Soft cloud puffs (billboarded, procedurally shaded) ----
    const puffs = [];
    const cloudRnd = P.rng(4242);
    function puff(x, y, z, size, tone, kind) {
      puffs.push({ x, y, z, size, tone: tone === undefined ? cloudRnd() : tone,
                   seed: cloudRnd() * 100, kind: kind || 0 });
    }
    function cloudCluster(x, y, z, radius, density, tone) {
      const n = Math.max(3, Math.round(density * (low ? 0.65 : 1)));
      for (let i = 0; i < n; i++) {
        const a = cloudRnd() * Math.PI * 2, r = Math.sqrt(cloudRnd()) * radius;
        puff(x + Math.cos(a) * r, y + (cloudRnd() - 0.5) * radius * 0.32,
             z + Math.sin(a) * r, radius * (0.42 + cloudRnd() * 0.45), tone);
      }
    }
    // Rolling cumulus banks: broad, domed, with golden sunlit tops and cool shadow pockets.
    function cumulusBank(x, y, z, radius, density, tone) {
      const n = Math.max(3, Math.round(density * (low ? 0.6 : 1)));
      for (let i = 0; i < n; i++) {
        const a = cloudRnd() * Math.PI * 2, r = Math.sqrt(cloudRnd()) * radius;
        const dome = 1 - r / radius;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        const py = y + dome * radius * 0.24 + (cloudRnd() - 0.5) * radius * 0.18;
        const size = radius * (0.42 + cloudRnd() * 0.38);
        // Upper puffs catch more golden light; lower pockets stay cool.
        const t = P.clamp(tone * 0.65 + dome * 0.35 + (cloudRnd() - 0.5) * 0.28, 0, 1);
        puff(px, py, pz, size, t, 0);
      }
    }
    // Three parallax decks far below, with deliberate blue gulfs and spires poking through.
    const layers = [
      { y: -86,  span: 900,  step: low ? 105 : 78, radius: [22, 40], density: 5, gaps: 0.26 },
      { y: -120, span: 1850, step: low ? 160 : 122, radius: [34, 60], density: 7, gaps: 0.20 },
      { y: -162, span: 2400, step: low ? 220 : 175, radius: [46, 76], density: 6, gaps: 0.24 }
    ];
    for (const L of layers) {
      for (let gx = -L.span * 0.5; gx < L.span * 0.5; gx += L.step) {
        for (let gz = -L.span * 0.5 - 120; gz < L.span * 0.5 - 120; gz += L.step) {
          const x = gx + (cloudRnd() - 0.5) * L.step * 0.8;
          const z = gz + (cloudRnd() - 0.5) * L.step * 0.8;
          const wave = P.fbm2(x * 0.0032 + 12, z * 0.0032 - 7, 601, 3);
          if (wave < L.gaps || cloudRnd() < L.gaps * 0.35) continue;
          // Leave a luminous gap in the middle distance for depth and spire silhouettes.
          if (L.y < -100 && Math.hypot(x - 180, z + 240) < 95) continue;
          const y = L.y + (wave - 0.5) * 28 + (cloudRnd() - 0.5) * 10;
          const r = P.mix(L.radius[0], L.radius[1], cloudRnd());
          cumulusBank(x, y, z, r, L.density, P.clamp(0.3 + wave * 0.75, 0, 1));
        }
      }
    }
    // Drifting mid-altitude clouds, leaving generous luminous sky gaps.
    for (let i = 0; i < (low ? 28 : 56); i++) {
      const x = (cloudRnd() - 0.5) * 1500;
      const z = (cloudRnd() - 0.5) * 1500 - 180;
      const y = -10 + cloudRnd() * 310;
      if (Math.abs(x + 30) < 140 && Math.abs(z - 20) < 120 && y > -10 && y < 110) continue;
      cloudCluster(x, y, z, 10 + cloudRnd() * 18, 4, cloudRnd());
    }
    // Cloudfall spray: rising plumes along the split cascade and a broad dissolving base.
    for (let i = 0; i < (low ? 16 : 32); i++) {
      const t = cloudRnd();
      const y = -18 - t * 70;
      const spread = 4 + t * 15;
      puff(-40 + (cloudRnd() - 0.5) * spread * 0.8 + t * 4, y,
           28 + (cloudRnd() - 0.5) * spread * 1.6, 6 + t * 11, 0.85, 1);
    }
    cumulusBank(-40, -92, 28, 30, low ? 8 : 14, 0.95);
    const mistSites = [[150, -82, 38], [-96, -48, -20], [253, -40, 66]];
    for (const ms of mistSites) {
      for (let i = 0; i < 7; i++)
        puff(ms[0] + (cloudRnd() - 0.5) * 18, ms[1] + cloudRnd() * 14,
             ms[2] + (cloudRnd() - 0.5) * 18, 9 + cloudRnd() * 10, 0.9, 1);
    }
    // Drifting fireflies framing the hanging gardens and cave on Aurelia's underside.
    for (let i = 0; i < (low ? 45 : 85); i++) {
      puff(-32 + cloudRnd() * 62, -10 - cloudRnd() * 38,
           14 + cloudRnd() * 40, 0.7 + cloudRnd() * 1.1, cloudRnd(), 3);
    }
    // Subtle aether motes around the hidden Sunken Choir.
    for (let i = 0; i < 8; i++)
      puff(6 + (cloudRnd() - 0.5) * 48, -186 + (cloudRnd() - 0.5) * 24,
           22 + (cloudRnd() - 0.5) * 48, 6 + cloudRnd() * 7, 1, 2);

    // ---- Waypoints / Landmarks ----
    const landmarks = [
      { name: 'Aurelia', hint: 'The Ivory Crown', eye: [-118, 40, 132], look: [18, 32, -6] },
      { name: 'The Viaduct', hint: 'Arches over open sky', eye: [84, 26, 98], look: [84, 8, 40] },
      { name: 'Bellwether Mills', hint: 'Turning sails', eye: [110, 32, 96], look: [152, 12, 38] },
      { name: 'Cloudspire Citadel', hint: 'Red roofs, snow crags & rope bridge', eye: [-118, 88, -104], look: [-46, 80, -186] },
      { name: 'The Verdant Port', hint: 'Copper domes, piers & docked airship', eye: [244, 38, -108], look: [306, 4, -188] },
      { name: 'Whispering Orchard', hint: 'Blossoms & waterfalls', eye: [-72, 18, 34], look: [-122, -8, -46] },
      { name: 'Port Celeste', hint: 'The sky harbor', eye: [244, 8, 168], look: [198, -20, 98] },
      { name: 'The Frost Spires', hint: 'Alpine peaks', eye: [-194, 124, -120], look: [-268, 96, -238] },
      { name: 'The Ruined Observatory', hint: 'Brass telescope', eye: [196, 156, -258], look: [148, 134, -344] },
      { name: 'Vale-Azure', hint: 'Distant blue kingdom', eye: [40, 106, -300], look: [42, 76, -438] },
      { name: 'The Sunken Choir', hint: 'Hidden beneath the clouds', eye: [-48, -142, 92], look: [6, -182, 22], secret: true }
    ];

    // ---- Art-directed looping aerial tour (eye + look-at splines) ----
    const tourKeys = [
      // 0: Opening cover shot — already gliding toward the castle.
      { t: 0,   eye: [-118, 40, 132], look: [18, 32, -6], roll: -0.02 },
      { t: 11,  eye: [-82, 32, 96],   look: [14, 32, 0], roll: 0.015 },
      // Close pass through the town and past the gatehouse.
      { t: 21,  eye: [-26, 20, 68],   look: [-2, 28, -4], roll: 0.05 },
      { t: 30,  eye: [14, 44, 30],    look: [-1, 58, -20], roll: -0.04 },
      // Sweep out along the viaduct arches.
      { t: 41,  eye: [84, 24, 98],    look: [84, 8, 40], roll: 0.03 },
      { t: 49,  eye: [146, 34, 86],   look: [92, 8, 40], roll: -0.06 },
      // Big reveal: pull back over the cloud sea & waterfall.
      { t: 60,  eye: [38, -30, 118],  look: [-12, 24, -16], roll: 0.02 },
      { t: 69,  eye: [-96, -42, 96],  look: [-38, -12, 16], roll: -0.03 },
      // Ascend to the red-and-brass alpine citadel and its rope bridge.
      { t: 76,  eye: [-114, 72, -64], look: [-46, 84, -186], roll: 0.04 },
      { t: 83,  eye: [-12, 104, -128], look: [-40, 78, -192], roll: -0.04 },
      // Sweep across the emerald port, its piers, cranes and docked airship.
      { t: 91,  eye: [176, 50, -100], look: [306, 12, -188], roll: 0.03 },
      { t: 98,  eye: [258, 22, -118], look: [306, 2, -188], roll: -0.03 },
      { t: 107, eye: [88, 92, -278],  look: [150, 132, -344], roll: 0.03 },
      { t: 116, eye: [148, 62, 36],   look: [4, 40, -8], roll: -0.02 },
      { t: 128, eye: [-118, 40, 132], look: [18, 32, -6], roll: -0.02 }
    ];

    return {
      chunks, islands, airships, propellerMesh, sailMesh, birdMesh,
      windmills, birds, puffs, landmarks, tourKeys,
      discoveryCenter: [6, -176, 22],
      bounds: { center: [0, 10, -120], radius: 1200 }
    };
  }

  // Smooth catmull-rom sampling of a keyframe track (periodic).
  function sampleTrack(keys, time, field) {
    const total = keys[keys.length - 1].t;
    let t = time % total;
    if (t < 0) t += total;
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1].t < t) i++;
    const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    const span = Math.max(0.001, k2.t - k1.t);
    const u = P.clamp((t - k1.t) / span, 0, 1);
    const u2 = u * u, u3 = u2 * u;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const a = k0[field][c], b = k1[field][c], cc = k2[field][c], d = k3[field][c];
      out[c] = 0.5 * ((2 * b) + (-a + cc) * u +
        (2 * a - 5 * b + 4 * cc - d) * u2 + (-a + 3 * b - 3 * cc + d) * u3);
    }
    return out;
  }
  function sampleRoll(keys, time) {
    const total = keys[keys.length - 1].t;
    let t = time % total; if (t < 0) t += total;
    let i = 0; while (i < keys.length - 2 && keys[i + 1].t < t) i++;
    const k1 = keys[i], k2 = keys[i + 1];
    const u = P.clamp((t - k1.t) / Math.max(0.001, k2.t - k1.t), 0, 1);
    return P.mix(k1.roll || 0, k2.roll || 0, u * u * (3 - 2 * u));
  }

  global.SM.SCENE = { buildScene, sampleTrack, sampleRoll };
})(window);
