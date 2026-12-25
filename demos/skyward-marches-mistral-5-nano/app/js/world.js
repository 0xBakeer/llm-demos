'use strict';
// World assembly: island generation, the main castle island, viaduct and all surroundings.

function cutTerrace(g, x0, z0, x1, z1, yT, floorA, floorB) {
  const H = g.h;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      let top = -1;
      for (let y = H - 1; y >= 0; y--) { if (g.get(x, y, z)) { top = y; break; } }
      if (top < 0) continue;
      for (let y = yT + 1; y <= top; y++) g.set(x, y, z, 0);
      const fillBottom = Math.min(yT - 14, top);
      for (let y = Math.max(0, fillBottom); y <= yT; y++) {
        let c;
        if (y === yT) c = ((Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0) ? floorA : floorB;
        else if (y > yT - 3) c = C.ivorySh;
        else c = C.stoneMid;
        g.set(x, y, z, c);
      }
    }
  }
}

function buildMainIsland(rng) {
  const W = 108, H = 152, D = 108;
  const g = new VoxelGrid(W, H, D);
  const seed = 1234;
  const cx = 54, cz = 54;

  // ---- terrain ----
  for (let x = 0; x < W; x++) {
    for (let z = 0; z < D; z++) {
      const dx = (x - cx) / 48, dz = (z - cz) / 48;
      const ang = Math.atan2(dz, dx);
      const edge = 1 + 0.24 * (noise2(Math.cos(ang) * 2 + 5, Math.sin(ang) * 2 + 5, seed) - 0.5) * 2;
      const r = Math.sqrt(dx * dx + dz * dz) * edge;
      if (r > 1) continue;
      const backRise = 30 * smoothstep(74, 14, z);
      let topY = 62 + backRise + (fbm2(x * 0.08, z * 0.08, 3, seed + 7) - 0.5) * 6 - r * r * 5;
      const bottomY = topY - 52 * Math.pow(1 - r, 1.3) - fbm3(x * 0.1, 0, z * 0.1, 2, seed + 3) * 6;
      const yTop = Math.min(H - 2, Math.floor(topY));
      const yBot = Math.max(1, Math.floor(bottomY));
      for (let y = yBot; y <= yTop; y++) {
        const below = yTop - y;
        let c;
        if (below === 0) {
          const n = noise2(x * 0.2, z * 0.2, seed + 9);
          c = n < 0.33 ? C.grassDark : (n > 0.66 ? C.grassLight : C.grass);
        } else if (below <= 3) {
          c = below === 1 ? C.dirt : C.dirtDark;
        } else {
          const band = noise3(x * 0.15, y * 0.15, z * 0.15, seed + 11);
          if (below > 30) c = band > 0.5 ? C.rockDeep : C.bedrock;
          else c = band > 0.66 ? C.stoneDark : (band > 0.33 ? C.stoneMid : C.stone);
        }
        if (below > 5 && fbm3(x * 0.11, y * 0.11, z * 0.11, 3, seed + 21) > 0.63) c = 0;
        if (r > 0.8 && fbm3(x * 0.2, y * 0.2, z * 0.2, 2, seed + 31) > 0.6) c = 0;
        if (c !== 0 && below > 8) {
          const seam = fbm3(x * 0.22 + 40, y * 0.22, z * 0.22, 2, seed + 41);
          if (seam > 0.47 && seam < 0.5) {
            const mc = noise3(x * 0.3, y * 0.3, z * 0.3, seed + 51);
            c = mc < 0.33 ? C.copper : (mc < 0.66 ? C.emerald : C.amethyst);
          }
        }
        g.set(x, y, z, c);
      }
    }
  }

  // ---- terraces ----
  cutTerrace(g, 20, 64, 90, 98, 62, C.stone, C.stoneMid);       // town
  cutTerrace(g, 26, 40, 84, 64, 72, C.ivory, C.ivorySh);        // lower bailey
  cutTerrace(g, 32, 22, 78, 40, 82, C.ivory, C.ivorySh);        // upper bailey
  cutTerrace(g, 40, 10, 70, 22, 92, C.ivoryTrim, C.ivory);      // keep terrace

  // ---- deciduous splashes around the bridge approach (east edge) ----
  const approach = [[88, 40], [97, 51], [83, 57], [101, 37], [92, 63], [78, 44], [104, 48], [86, 34]];
  for (let i = 0; i < approach.length; i++) {
    const ax = approach[i][0], az = approach[i][1];
    let ty = -1;
    for (let y = H - 2; y > 0; y--) { if (g.get(ax, y, az)) { ty = y; break; } }
    if (ty < 0) continue;
    const leaf = i % 3 === 0 ? C.leafScarlet : (i % 3 === 1 ? C.leavesGold : C.leavesGoldLight);
    tree(g, ax, ty + 1, az, 3, leaf, rng);
    if (i % 2 === 0) tree(g, ax + 3, ty + 1, az + 4, 2, C.leafScarletDark, rng);
  }

  const flags = [];

  // ---- lower bailey: stepped curtain walls ----
  box(g, 28, 72, 42, 82, 80, 43, C.ivory);
  box(g, 28, 72, 61, 82, 80, 62, C.ivory);
  box(g, 28, 72, 42, 29, 80, 62, C.ivory);
  box(g, 81, 72, 42, 82, 80, 62, C.ivory);
  // stepped buttresses give the curtain wall an irregular skyline
  for (let x = 30; x <= 80; x += 6) {
    const h = 2 + Math.floor(noise2(x * 0.3, 7, 5) * 5);
    box(g, x, 80, 42, x + 1, 80 + h, 44, C.ivorySh);
    box(g, x, 80, 60, x + 1, 80 + h, 62, C.ivorySh);
    if (h > 3) g.set(x, 81 + h, 43, C.brass);
  }
  for (let z = 44; z <= 60; z += 6) {
    const h = 2 + Math.floor(noise2(z * 0.3, 11, 5) * 5);
    box(g, 28, 80, z, 30, 80 + h, z + 1, C.ivorySh);
    box(g, 80, 80, z, 82, 80 + h, z + 1, C.ivorySh);
  }
  battlementRect(g, 28, 42, 82, 62, 81, C.ivoryTrim);
  // gate gap + arch
  for (let x = 52; x <= 60; x++) for (let y = 72; y <= 82; y++) for (let z = 61; z <= 62; z++) g.set(x, y, z, 0);
  archGate(g, 56, 72, 61, 2, 8, 9);
  // gatehouse towers (deep red roofs, brass rings)
  for (const tx of [50, 62]) {
    cylY(g, tx, 61, 72, 88, 3, C.ivory);
    cylY(g, tx, 61, 89, 89, 3, C.brass);
    coneSpire(g, tx, 61, 90, 6, 3, C.deepRed, C.brass);
    g.set(tx, 78, 64, C.window);
    g.set(tx, 84, 64, C.windowHi);
    flags.push({ pos: [tx, 96, 61], rotY: tx < 56 ? -0.6 : 0.6, len: 3.5, h: 2, color: C.bannerRed });
  }
  // corner towers
  for (const t of [[30, 44], [80, 44], [30, 60], [80, 60]]) {
    cylY(g, t[0], t[1], 72, 86, 4, C.ivory);
    cylY(g, t[0], t[1], 87, 87, 4, C.brass);
    coneSpire(g, t[0], t[1], 88, 7, 4, C.deepRed, C.brass);
    g.set(t[0], 80, t[1] + 4, C.window);
  }
  // sheltered chalets against the courtyard walls
  house(g, 32, 72, 45, 5, 4, 5, C.ivorySh, C.deepRedDark, rng);
  house(g, 76, 72, 45, 5, 4, 5, C.sand, C.deepRed, rng);
  house(g, 33, 72, 56, 4, 4, 4, C.ivorySh, C.terraDark, rng);
  // longhouses in courtyard
  boxHollow(g, 40, 72, 46, 52, 78, 56, C.ivorySh, 1);
  gableRoof(g, 39, 45, 53, 57, 79, C.deepRedDark, 'z');
  boxHollow(g, 60, 72, 46, 72, 78, 56, C.ivorySh, 1);
  gableRoof(g, 59, 45, 73, 57, 79, C.deepRed, 'z');
  for (let x = 42; x <= 50; x += 4) g.set(x, 75, 56, C.window);
  for (let x = 62; x <= 70; x += 4) g.set(x, 75, 56, C.window);
  well(g, 56, 72, 50);
  // firs in the courtyard corners
  pineTree(g, 31, 72, 47, 4, rng);
  pineTree(g, 79, 72, 47, 4, rng);
  pineTree(g, 31, 72, 58, 3, rng);
  // stairs lower -> upper (rise toward -z)
  for (let z = 39; z <= 49; z++) box(g, 52, 72, z, 60, 72 + (49 - z), z, C.ivoryTrim);
  // twisting approach: switchback stair from the town up to the gate
  for (let x = 36; x <= 52; x++) {
    const h = 62 + Math.round((52 - x) / 16 * 5);
    box(g, x, 62, 68, x, h, 70, C.ivoryTrim);
  }
  box(g, 36, 62, 64, 42, 67, 70, C.ivoryTrim);
  for (let x = 36; x <= 52; x++) {
    const h = 67 + Math.round((x - 36) / 16 * 5);
    box(g, x, 62, 64, x, h, 66, C.ivoryTrim);
  }

  // ---- upper bailey ----
  battlementRect(g, 32, 22, 78, 40, 83, C.ivoryTrim);
  // great hall (deep red roof, brass ridge)
  boxHollow(g, 38, 82, 24, 62, 90, 36, C.ivory, 1);
  gableRoof(g, 37, 23, 63, 37, 91, C.deepRed, 'z');
  box(g, 50, 98, 29, 50, 98, 31, C.brass);
  for (let x = 40; x <= 60; x += 4) { g.set(x, 86, 36, C.window); g.set(x, 86, 24, C.windowHi); }
  g.set(50, 82, 36, C.woodDark); g.set(50, 83, 36, C.woodDark);
  // chapel tower
  cylY(g, 70, 30, 82, 102, 4, C.ivory);
  cylY(g, 70, 30, 103, 103, 4, C.brass);
  coneSpire(g, 70, 30, 104, 10, 4, C.deepRed, C.brass);
  g.set(70, 90, 34, C.window); g.set(70, 96, 34, C.windowHi);
  flags.push({ pos: [70, 114, 30], rotY: 0.3, len: 4, h: 2.5, color: C.bannerBlue });
  // corner turrets
  for (const t of [[34, 24], [76, 24], [34, 38], [76, 38]]) {
    cylY(g, t[0], t[1], 82, 94, 3, C.ivory);
    coneSpire(g, t[0], t[1], 95, 6, 3, C.deepRed, C.brass);
  }
  // stairs upper -> keep
  for (let z = 21; z <= 31; z++) box(g, 52, 82, z, 60, 82 + (31 - z), z, C.ivoryTrim);
  // sheltered chalets + firs on the upper bailey
  house(g, 33, 82, 26, 4, 4, 4, C.ivorySh, C.deepRedDark, rng);
  house(g, 72, 82, 35, 4, 4, 4, C.sand, C.deepRed, rng);
  pineTree(g, 35, 82, 36, 4, rng);
  pineTree(g, 75, 82, 24, 4, rng);
  tree(g, 36, 82, 30, 3, C.leaves, rng);
  tree(g, 74, 82, 26, 3, C.leavesGold, rng);

  // ---- keep ----
  for (let y = 92; y <= 118; y += 6) {
    const c = (((y - 92) / 6) % 2 === 0) ? C.ivory : C.ivorySh;
    boxHollow(g, 46, y, 12, 64, Math.min(118, y + 5), 20, c, 2);
  }
  // brass band at the keep crown
  boxHollow(g, 45, 118, 11, 65, 119, 21, C.brass, 1);
  // keep corner turrets
  for (const t of [[46, 12], [64, 12], [46, 20], [64, 20]]) {
    cylY(g, t[0], t[1], 92, 124, 2, C.ivory);
    coneSpire(g, t[0], t[1], 125, 7, 2, C.deepRed, C.brass);
  }
  battlementRect(g, 46, 12, 64, 20, 119, C.ivoryTrim);
  // windows
  for (const y of [98, 104, 110, 116]) {
    for (let x = 48; x <= 62; x += 4) { g.set(x, y, 20, C.window); g.set(x, y, 12, C.windowHi); }
    for (let z = 14; z <= 18; z += 2) { g.set(46, y, z, C.window); g.set(64, y, z, C.windowHi); }
  }
  // entrance + steps
  archGate(g, 55, 92, 19, 2, 6, 8);
  for (let k = 0; k < 3; k++) box(g, 51, 92, 21 + k, 59, 92 + k, 21 + k, C.ivoryTrim);
  // keep roof + spire (deep red, brass edges)
  pyramidRoof(g, 46, 12, 64, 20, 119, 12, C.deepRed, C.brass);
  coneSpire(g, 55, 16, 123, 9, 3, C.deepRed, C.brass);
  cylY(g, 55, 16, 131, 138, 1, C.ivoryTrim);
  g.set(55, 139, 16, C.gold);
  box(g, 54, 140, 15, 56, 143, 17, C.woodDark);
  flags.push({ pos: [55, 144, 16], rotY: 0.1, len: 4, h: 2.5, color: C.bannerRed });

  // ---- alpine snow crags around the citadel ----
  const crags = [[40, 6], [70, 6], [30, 16], [80, 16], [24, 30], [86, 30], [36, 4], [74, 4]];
  for (const cg of crags) {
    let base = -1;
    for (let y = H - 1; y >= 0; y--) { if (g.get(cg[0], y, cg[1])) { base = y; break; } }
    if (base < 0) continue;
    const hgt = 10 + Math.floor(rng() * 16);
    for (let k = 0; k < hgt; k++) {
      const r = Math.max(0, 4 * (1 - k / hgt) + 0.5 + (noise2(k * 0.5 + cg[0], cg[1], 13) - 0.5) * 1.5);
      discY(g, cg[0], cg[1], base + 1 + k, r, k > hgt - 5 ? C.snow : (k % 3 === 0 ? C.stoneDark : C.stoneMid));
    }
    g.set(cg[0], base + 1 + hgt, cg[1], C.snow);
  }
  // firs beside the keep
  for (let k = 0; k < 8; k++) {
    const x = (rng() < 0.5 ? 42 + Math.floor(rng() * 4) : 65 + Math.floor(rng() * 4));
    const z = 12 + Math.floor(rng() * 8);
    if (g.get(x, 92, z) && g.get(x, 93, z) === 0) pineTree(g, x, 93, z, 3 + Math.floor(rng() * 2), rng);
  }
  // ---- beacon on a crag behind the keep ----
  let beaconBase = -1;
  for (let y = H - 1; y >= 0; y--) { if (g.get(55, y, 8)) { beaconBase = y; break; } }
  if (beaconBase < 0) beaconBase = 92;
  cylY(g, 55, 8, beaconBase, beaconBase + 20, 3, C.stoneMid);
  cylY(g, 55, 8, beaconBase + 21, beaconBase + 21, 4, C.brass);
  for (let k = 0; k < 4; k++) discY(g, 55, 8, beaconBase + 22 + k, 3 - k, k < 2 ? C.fire : C.gold);
  g.set(55, beaconBase + 26, 8, C.fire);

  // ---- town ----
  // streets stay clear; houses in blocks
  const blocks = [
    [22, 66, 32, 76], [38, 66, 50, 76], [62, 66, 74, 76], [78, 66, 88, 76],
    [22, 84, 32, 96], [38, 84, 50, 96], [62, 84, 74, 96], [78, 84, 88, 96],
  ];
  const roofColors = [C.terra, C.terraDark, C.roofBlue2, C.wood, C.terra];
  const wallColors = [C.ivorySh, C.sand, C.stone, C.ivory];
  for (const b of blocks) {
    for (let z = b[1] + 1; z <= b[3] - 4; z += 7) {
      for (let x = b[0] + 1; x <= b[2] - 4; x += 6) {
        if (rng() < 0.22) continue;
        const w = 4 + Math.floor(rng() * 3), d = 4 + Math.floor(rng() * 3);
        const h = 5 + Math.floor(rng() * 4);
        const hx = x + Math.floor(rng() * 2), hz = z + Math.floor(rng() * 2);
        if (hx + w > 26 && hx < 46 && hz + d > 82 && hz < 98) continue; // keep the lake clear
        if (hx + w > 34 && hx < 54 && hz + d > 63 && hz < 72) continue; // keep the switchback clear
        if (hx + w > b[2] + 2 || hz + d > b[3] + 2) continue;
        house(g, hx, 62, hz, w, d, h, wallColors[Math.floor(rng() * wallColors.length)], roofColors[Math.floor(rng() * roofColors.length)], rng);
      }
    }
  }
  // market square stalls
  for (const s of [[64, 68], [70, 68], [64, 74], [70, 74]]) {
    box(g, s[0], 62, s[1], s[0] + 3, 62, s[1] + 2, C.wood);
    for (let k = 0; k < 4; k++) g.set(s[0] + k, 65, s[1] + (k % 2), k % 2 ? C.ivory : C.bannerRed);
    g.set(s[0] + 1, 63, s[1] + 1, C.gold);
  }
  well(g, 56, 62, 86);
  // lanterns along main street
  for (let x = 24; x <= 88; x += 10) lanternPost(g, x, 62, 80);
  // town trees
  tree(g, 24, 62, 78, 3, C.leaves, rng);
  tree(g, 86, 62, 90, 3, C.leavesGold, rng);
  tree(g, 48, 62, 94, 2, C.leaves, rng);

  // scatter trees and rocks on the open grass slopes
  for (let k = 0; k < 30; k++) {
    const x = 6 + Math.floor(rng() * (W - 12)), z = 6 + Math.floor(rng() * (D - 12));
    let top = -1;
    for (let y = H - 1; y >= 0; y--) { if (g.get(x, y, z)) { top = y; break; } }
    if (top < 0) continue;
    const c = g.get(x, top, z);
    if (c !== C.grass && c !== C.grassDark && c !== C.grassLight) continue;
    if (x >= 20 && x <= 90 && z >= 64 && z <= 98) continue;
    if (x >= 26 && x <= 84 && z >= 40 && z <= 64) continue;
    if (x >= 32 && x <= 78 && z >= 22 && z <= 40) continue;
    if (x >= 40 && x <= 70 && z >= 10 && z <= 22) continue;
    if (x >= 26 && x <= 46 && z >= 82 && z <= 98) continue;
    if (x >= 30 && x <= 42 && z >= 96 && z <= 107) continue;
    if (rng() < 0.6) tree(g, x, top + 1, z, 2 + Math.floor(rng() * 2), rng() < 0.3 ? C.leavesGold : C.leaves, rng);
    else {
      g.set(x, top + 1, z, C.stoneMid);
      if (rng() < 0.5) g.set(x + 1, top + 1, z, C.stoneDark);
    }
  }

  // ---- lake on the town terrace + waterfall channel to the true coastline ----
  for (let x = 26; x <= 46; x++) {
    for (let z = 84; z <= 96; z++) {
      for (let y = 58; y <= 66; y++) g.set(x, y, z, 0);
      for (let y = 58; y <= 61; y++) g.set(x, y, z, y === 61 ? C.waterLite : C.water);
    }
  }
  // basin rim
  for (let x = 25; x <= 47; x++) { g.set(x, 62, 83, C.sand); g.set(x, 62, 97, C.sand); }
  for (let z = 83; z <= 97; z++) { g.set(25, 62, z, C.sand); g.set(47, 62, z, C.sand); }
  // find the natural coast along the channel columns
  let edgeZ = 0;
  for (let x = 30; x <= 42; x++) {
    for (let z = 107; z >= 96; z--) {
      let solid = false;
      for (let y = 50; y <= 66; y++) { if (g.get(x, y, z)) { solid = true; break; } }
      if (solid) { if (z > edgeZ) edgeZ = z; break; }
    }
  }
  if (edgeZ < 98) edgeZ = 98;
  // channel from the lake to the coast
  for (let x = 30; x <= 42; x++) {
    for (let z = 97; z <= edgeZ + 1; z++) {
      for (let y = 58; y <= 66; y++) g.set(x, y, z, 0);
      for (let y = 58; y <= 61; y++) g.set(x, y, z, y === 61 ? C.waterLite : C.water);
    }
  }
  // spill lip: water cascading over the edge
  for (let x = 30; x <= 42; x++) {
    for (let y = 50; y <= 61; y++) {
      if (noise2(x * 1.7, y * 1.3, 7) > 0.25) g.set(x, y, edgeZ + 1, y > 58 ? C.waterLite : C.water);
    }
    g.set(x, 62, edgeZ + 1, C.snow);
  }
  const waterfall = { x: 36, y: 61, z: edgeZ + 2, width: 24, height: 61 + 200 + 10, axis: 'z' };

  // ---- hanging gardens on the underside (the discovery) ----
  // cave mouth carved into the thick underside
  for (let x = 32; x <= 58; x++) {
    for (let z = 60; z <= 84; z++) {
      for (let y = 18; y <= 46; y++) {
        const dx = (x - 45) / 13, dz = (z - 72) / 12, dy = (y - 32) / 15;
        if (dx * dx + dz * dz + dy * dy < 1 && noise3(x * 0.3, y * 0.3, z * 0.3, 77) > 0.32) g.set(x, y, z, 0);
      }
    }
  }
  // luminous vines with pendant crystal flowers hanging from the underside
  for (let k = 0; k < 54; k++) {
    const x = 22 + Math.floor(rng() * 44), z = 58 + Math.floor(rng() * 46);
    let y0 = -1;
    for (let y = 0; y < H; y++) { if (g.get(x, y, z)) { y0 = y; break; } }
    if (y0 < 4 || y0 > 66) continue;
    const len = 3 + Math.floor(rng() * 10);
    const vc = rng() < 0.4 ? C.crystal : (rng() < 0.5 ? C.emerald : C.crystalPink);
    for (let j = 1; j <= len; j++) {
      if (rng() < 0.22) continue;
      g.set(x, y0 - j, z, vc);
    }
    if (rng() < 0.75) {
      const fy = y0 - len - 1;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) + Math.abs(dz) <= 1 && rng() < 0.85) g.set(x + dx, fy, z + dz, rng() < 0.5 ? C.crystal : C.crystalPink);
      }
      g.set(x, fy - 1, z, C.crystal);
    }
  }

  // ---- hanging roots and stalactites below ----
  for (let k = 0; k < 60; k++) {
    const x = 6 + Math.floor(rng() * (W - 12)), z = 6 + Math.floor(rng() * (D - 12));
    let y0 = -1;
    for (let y = 0; y < H; y++) { if (g.get(x, y, z)) { y0 = y; break; } }
    if (y0 < 2) continue;
    const len = 2 + Math.floor(rng() * 9);
    for (let j = 1; j <= len; j++) {
      if (rng() < 0.3) continue;
      g.set(x, y0 - j, z, C.root);
    }
  }
  for (let k = 0; k < 14; k++) {
    const x = 20 + Math.floor(rng() * (W - 40)), z = 20 + Math.floor(rng() * (D - 40));
    let y0 = -1;
    for (let y = 0; y < H; y++) { if (g.get(x, y, z)) { y0 = y; break; } }
    if (y0 < 8) continue;
    const len = 6 + Math.floor(rng() * 14);
    for (let j = 1; j <= len; j++) {
      const c = j > len * 0.6 ? C.rockDeep : C.stoneDark;
      g.set(x, y0 - j, z, c);
      if (j < len * 0.5 && rng() < 0.5) { g.set(x + 1, y0 - j, z, c); g.set(x, y0 - j, z + 1, c); }
    }
  }

  return { grid: g, flags, waterfall };
}

function buildViaduct(rng) {
  const W = 170, H = 48, D = 26;
  const g = new VoxelGrid(W, H, D);
  const zOff = 13;
  function deckY(x) { return 44 - Math.round((8 * x) / (W - 1)); }
  function zc(x) { return zOff + Math.round(6 * Math.sin((x / (W - 1)) * Math.PI)); }
  for (let x = 0; x < W; x++) {
    const dy = deckY(x), z = zc(x);
    box(g, x, dy - 2, z - 5, x, dy, z + 5, C.ivory);
    box(g, x, dy + 1, z - 5, x, dy + 2, z - 4, C.ivoryTrim);
    box(g, x, dy + 1, z + 4, x, dy + 2, z + 5, C.ivoryTrim);
    if (x % 2 === 0) { g.set(x, dy + 3, z - 5, C.ivoryTrim); g.set(x, dy + 3, z + 5, C.ivoryTrim); }
  }
  const span = 16;
  for (let px = 8; px < W - 6; px += span) {
    const dy = deckY(px), z = zc(px);
    const bottom = 2 + Math.floor(rng() * 8);
    for (let y = bottom; y <= dy - 3; y++) {
      const t = (y - bottom) / Math.max(1, dy - 3 - bottom);
      const halfW = 2 + Math.round(2 * t);
      box(g, px - halfW, y, z - 4, px + halfW, y, z + 4, y < bottom + 4 ? C.stoneDark : C.stoneMid);
    }
    for (let k = 0; k < 5; k++) {
      const y = bottom - 1 - k;
      const halfW = Math.max(0, 3 - k);
      box(g, px - halfW, y, z - halfW, px + halfW, y, z + halfW, C.stoneDark);
    }
  }
  for (let px = 8; px < W - 6 - span; px += span) {
    const cx = px + span / 2;
    const r = span / 2 - 2;
    for (let x = px + 2; x <= px + span - 2; x++) {
      const dy = deckY(x), z = zc(x);
      const springY = dy - 13;
      const dx = x - cx;
      const archH = Math.sqrt(Math.max(0, r * r - dx * dx));
      const wallBottom = Math.floor(springY + archH);
      for (let y = wallBottom; y <= dy - 3; y++) box(g, x, y, z - 3, x, y, z + 3, C.ivory);
    }
  }
  return { grid: g };
}

// generic island generator
function makeIslandGrid(rng, o) {
  const g = new VoxelGrid(o.w, o.h, o.d);
  const cx = o.w / 2, cz = o.d / 2;
  const seed = o.seed;
  for (let x = 0; x < o.w; x++) {
    for (let z = 0; z < o.d; z++) {
      const dx = (x - cx) / o.rx, dz = (z - cz) / o.rz;
      const ang = Math.atan2(dz, dx);
      const edge = 1 + 0.24 * (noise2(Math.cos(ang) * 2 + 5, Math.sin(ang) * 2 + 5, seed) - 0.5) * 2;
      const r = Math.sqrt(dx * dx + dz * dz) * edge;
      if (r > 1) continue;
      let topY = o.topY + (fbm2(x * 0.09, z * 0.09, 3, seed + 7) - 0.5) * (o.topNoise || 5) - r * r * (o.dome || 5);
      const bottomY = topY - o.depth * Math.pow(1 - r, 1.25) - fbm3(x * 0.1, 0, z * 0.1, 2, seed + 3) * 6;
      const yTop = Math.min(o.h - 2, Math.floor(topY));
      const yBot = Math.max(1, Math.floor(bottomY));
      for (let y = yBot; y <= yTop; y++) {
        const below = yTop - y;
        let c;
        if (below === 0) {
          if (o.style === 'snow') c = noise2(x * 0.2, z * 0.2, seed + 9) < 0.5 ? C.snow : C.snowSh;
          else if (o.style === 'rock') c = noise2(x * 0.2, z * 0.2, seed + 9) < 0.5 ? C.stone : C.stoneMid;
          else if (o.style === 'dark') c = noise2(x * 0.2, z * 0.2, seed + 9) < 0.5 ? C.caveDark : C.obsidian;
          else c = noise2(x * 0.2, z * 0.2, seed + 9) < 0.33 ? C.grassDark : (noise2(x * 0.2, z * 0.2, seed + 9) > 0.66 ? C.grassLight : C.grass);
        } else if (below <= 3) {
          c = o.style === 'snow' ? C.stoneMid : (o.style === 'dark' ? C.obsidian : C.dirt);
        } else {
          const band = noise3(x * 0.15, y * 0.15, z * 0.15, seed + 11);
          if (below > o.depth * 0.55) c = band > 0.5 ? C.rockDeep : C.bedrock;
          else if (o.style === 'dark') c = band > 0.5 ? C.obsidian : C.caveDark;
          else c = band > 0.66 ? C.stoneDark : (band > 0.33 ? C.stoneMid : C.stone);
        }
        if (below > 4 && fbm3(x * 0.11, y * 0.11, z * 0.11, 3, seed + 21) > (o.cave || 0.64)) c = 0;
        if (r > 0.8 && fbm3(x * 0.2, y * 0.2, z * 0.2, 2, seed + 31) > 0.62) c = 0;
        if (c !== 0 && below > 8 && o.style !== 'dark') {
          const seam = fbm3(x * 0.22 + 40, y * 0.22, z * 0.22, 2, seed + 41);
          if (seam > 0.47 && seam < 0.5) {
            const mc = noise3(x * 0.3, y * 0.3, z * 0.3, seed + 51);
            c = mc < 0.33 ? C.copper : (mc < 0.66 ? C.emerald : C.amethyst);
          }
        }
        g.set(x, y, z, c);
      }
    }
  }
  // hanging roots / spikes
  const nRoots = o.roots === undefined ? 24 : o.roots;
  for (let k = 0; k < nRoots; k++) {
    const x = 3 + Math.floor(rng() * (o.w - 6)), z = 3 + Math.floor(rng() * (o.d - 6));
    let y0 = -1;
    for (let y = 0; y < o.h; y++) { if (g.get(x, y, z)) { y0 = y; break; } }
    if (y0 < 2) continue;
    const len = 2 + Math.floor(rng() * 8);
    for (let j = 1; j <= len; j++) { if (rng() < 0.35) continue; g.set(x, y0 - j, z, o.style === 'dark' ? C.obsidian : C.root); }
  }
  return g;
}

function buildSatelliteIsland(rng) {
  const g = makeIslandGrid(rng, { w: 64, h: 64, d: 64, rx: 28, rz: 28, topY: 40, depth: 26, style: 'grass', seed: 777, cave: 0.66, roots: 16 });
  // gate outpost where the viaduct lands (local ~ (14, 40, 32))
  boxHollow(g, 8, 40, 26, 20, 48, 38, C.ivory, 1);
  archGate(g, 14, 40, 37, 2, 6, 7);
  coneSpire(g, 10, 28, 49, 6, 3, C.roofBlue, C.roofBlue3);
  coneSpire(g, 18, 28, 49, 6, 3, C.roofBlue, C.roofBlue3);
  g.set(14, 44, 38, C.window);
  battlementRect(g, 8, 26, 20, 38, 49, C.ivoryTrim);
  tree(g, 40, 40, 20, 3, C.leaves, rng);
  tree(g, 46, 40, 44, 3, C.leavesGold, rng);
  tree(g, 30, 40, 48, 2, C.leaves, rng);
  // scarlet and gold deciduous splashes at the east bridge landing
  for (const [ax, az, leaf, sz] of [[52, 30, C.leafScarlet, 3], [56, 44, C.leavesGoldLight, 2], [44, 54, C.leafScarletDark, 2]]) {
    let ty = -1;
    for (let y = 62; y > 0; y--) { if (g.get(ax, y, az)) { ty = y; break; } }
    if (ty > 0) tree(g, ax, ty + 1, az, sz, leaf, rng);
  }
  return { grid: g };
}

function buildAlpineIsland(rng, seed) {
  const g = makeIslandGrid(rng, { w: 56, h: 76, d: 56, rx: 22, rz: 22, topY: 46, depth: 44, style: 'snow', seed, cave: 0.66, roots: 20, topNoise: 8, dome: 10 });
  // rocky spire
  for (let k = 0; k < 16; k++) {
    const r = 7 * (1 - k / 16);
    discY(g, 28, 28, 47 + k, r, k > 10 ? C.snow : C.stoneMid);
  }
  g.set(28, 63, 28, C.snow);
  for (let k = 0; k < 5; k++) pineTree(g, 14 + Math.floor(rng() * 28), 46, 14 + Math.floor(rng() * 28), 4 + Math.floor(rng() * 3), rng);
  // tiny shrine
  boxHollow(g, 24, 46, 34, 32, 50, 40, C.stone, 1);
  pyramidRoof(g, 23, 33, 33, 41, 51, 4, C.roofBlue2, C.roofBlue3);
  return { grid: g };
}

function buildOrchardIsland(rng) {
  const g = makeIslandGrid(rng, { w: 56, h: 40, d: 56, rx: 26, rz: 26, topY: 30, depth: 22, style: 'grass', seed: 4242, cave: 0.7, roots: 12 });
  for (let z = 12; z <= 44; z += 8) {
    for (let x = 12; x <= 44; x += 8) {
      tree(g, x, 30, z, 3 + Math.floor(rng() * 2), rng() < 0.4 ? C.leavesGold : C.leaves, rng);
    }
  }
  // fence
  for (let x = 10; x <= 46; x++) { if (x % 2 === 0) { g.set(x, 30, 10, C.woodDark); g.set(x, 31, 10, C.woodDark); } g.set(x, 31, 10, C.wood); }
  return { grid: g };
}

function buildMillIsland(rng) {
  const g = makeIslandGrid(rng, { w: 56, h: 56, d: 56, rx: 26, rz: 26, topY: 32, depth: 24, style: 'grass', seed: 909, cave: 0.7, roots: 12 });
  windmillTower(g, 28, 32, 28);
  house(g, 36, 32, 36, 6, 5, 6, C.ivorySh, C.terra, rng);
  tree(g, 16, 32, 40, 3, C.leaves, rng);
  return { grid: g, mill: { local: [28, 45, 34] } }; // sails hub at local (28, 45, 34), axis +z
}

function buildPortIsland(rng) {
  const g = makeIslandGrid(rng, { w: 64, h: 56, d: 64, rx: 28, rz: 28, topY: 30, depth: 24, style: 'grass', seed: 5150, cave: 0.7, roots: 14 });
  // upper terrace with the copper-domed hall
  cutTerrace(g, 20, 20, 44, 36, 36, C.ivory, C.ivorySh);
  boxHollow(g, 24, 36, 24, 40, 44, 32, C.ivory, 1);
  for (let k = 0; k < 8; k++) {
    const r = 8 * Math.sqrt(Math.max(0, 1 - (k / 8) * (k / 8)));
    discY(g, 32, 28, 45 + k, r, k % 2 ? C.copperDome : C.copperDomeLight);
  }
  g.set(32, 53, 28, C.brass);
  // smaller copper domes
  for (const d of [[22, 24], [42, 24], [22, 34], [42, 34]]) {
    cylY(g, d[0], d[1], 36, 42, 3, C.ivorySh);
    for (let k = 0; k < 5; k++) discY(g, d[0], d[1], 43 + k, 3 * Math.sqrt(Math.max(0, 1 - (k / 5) * (k / 5))), C.copperDome);
    g.set(d[0], 48, d[1], C.brass);
  }
  // market square with bright awnings
  for (const s of [[12, 38], [18, 38], [24, 38], [12, 44], [18, 44], [24, 44]]) {
    box(g, s[0], 30, s[1], s[0] + 3, 30, s[1] + 2, C.wood);
    const stripe = s[0] % 3 === 0 ? C.bannerRed : (s[0] % 3 === 1 ? C.bannerBlue : C.gold);
    for (let k = 0; k < 4; k++) g.set(s[0] + k, 33, s[1] + (k % 2), k % 2 ? C.ivory : stripe);
    g.set(s[0] + 1, 31, s[1] + 1, C.gold);
  }
  // long boarding piers over the +z edge
  dock(g, 20, 30, 56, 22, 1);
  dock(g, 34, 30, 56, 26, 1);
  dock(g, 46, 30, 56, 18, 1);
  // cranes
  crane(g, 52, 30, 50);
  crane(g, 12, 30, 52);
  // houses
  house(g, 16, 30, 48, 6, 5, 6, C.ivorySh, C.copperDomeDark, rng);
  house(g, 40, 30, 48, 5, 5, 5, C.sand, C.terra, rng);
  // greenery
  tree(g, 10, 30, 30, 3, C.leaves, rng);
  tree(g, 50, 30, 30, 3, C.leavesGold, rng);
  pineTree(g, 56, 30, 44, 4, rng);
  tree(g, 8, 30, 44, 2, C.leaves, rng);
  // lanterns along the quay
  for (let x = 12; x <= 52; x += 8) lanternPost(g, x, 30, 54);
  return { grid: g, docked: [184, 22, 516] };
}

function buildWatchtowerIslet(rng) {
  const g = makeIslandGrid(rng, { w: 40, h: 40, d: 40, rx: 16, rz: 16, topY: 30, depth: 18, style: 'grass', seed: 3131, cave: 0.72, roots: 8 });
  // watchtower
  cylYHollow(g, 20, 20, 30, 46, 3, C.ivory, 1);
  cylY(g, 20, 20, 47, 47, 3, C.brass);
  coneSpire(g, 20, 20, 48, 7, 3, C.deepRed, C.brass);
  g.set(20, 36, 23, C.window);
  g.set(20, 42, 23, C.windowHi);
  battlementRect(g, 17, 17, 23, 23, 47, C.ivoryTrim);
  pineTree(g, 10, 30, 28, 3, rng);
  tree(g, 30, 30, 12, 2, C.leaves, rng);
  return { grid: g };
}

function buildRopeBridge() {
  const W = 92, H = 26, D = 58;
  const g = new VoxelGrid(W, H, D);
  const A = [2, 20, 50], B = [76, 10, 28];
  const dx = B[0] - A[0], dz = B[2] - A[2];
  const len = Math.hypot(dx, dz);
  const px = -dz / len, pz = dx / len;
  const steps = Math.round(len / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = A[0] + dx * t, z = A[2] + dz * t;
    const y = A[1] + (B[1] - A[1]) * t - Math.sin(Math.PI * t) * 8;
    const xi = Math.round(x), zi = Math.round(z), yi = Math.round(y);
    for (let w = -2; w <= 2; w++) g.set(Math.round(xi + px * w), yi, Math.round(zi + pz * w), C.wood);
    for (const s of [-2, 2]) {
      g.set(Math.round(xi + px * s), yi, Math.round(zi + pz * s), C.woodDark);
      g.set(Math.round(xi + px * s), yi + 2, Math.round(zi + pz * s), C.woodDark);
    }
  }
  return { grid: g };
}

function buildObservatoryIsland(rng) {
  const g = makeIslandGrid(rng, { w: 56, h: 60, d: 56, rx: 26, rz: 26, topY: 34, depth: 28, style: 'rock', seed: 6161, cave: 0.66, roots: 16 });
  observatoryRuin(g, 28, 34, 28, rng);
  pineTree(g, 12, 34, 40, 5, rng);
  pineTree(g, 44, 34, 14, 4, rng);
  return { grid: g };
}

function buildKingdomIsland(rng, seed, scale) {
  const w = Math.round(72 * scale), h = Math.round(70 * scale), d = w;
  const g = makeIslandGrid(rng, { w, h, d, rx: w * 0.42, rz: d * 0.42, topY: Math.round(34 * scale), depth: Math.round(30 * scale), style: 'grass', seed, cave: 0.68, roots: 20 });
  const cx = Math.floor(w / 2), cz = Math.floor(d / 2);
  const ty = Math.round(34 * scale);
  // castle cluster
  const towers = [[cx - 8, cz - 6], [cx + 8, cz - 6], [cx, cz + 6], [cx - 10, cz + 8], [cx + 10, cz + 8]];
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    const th = 14 + Math.floor(rng() * 10);
    cylY(g, t[0], t[1], ty, ty + th, 4, C.ivory);
    coneSpire(g, t[0], t[1], ty + th + 1, 8, 4, C.roofBlue, C.roofBlue3);
    for (let y = ty + 4; y < ty + th; y += 5) g.set(t[0], y, t[1] + 4, C.window);
  }
  boxHollow(g, cx - 12, ty, cz - 10, cx + 12, ty + 8, cz + 10, C.ivorySh, 1);
  battlementRect(g, cx - 12, cz - 10, cx + 12, cz + 10, ty + 9, C.ivoryTrim);
  pyramidRoof(g, cx - 4, cz - 4, cx + 4, cz + 4, ty + 8, 6, C.roofBlue, C.roofBlue3);
  for (let k = 0; k < 6; k++) tree(g, cx - 16 + Math.floor(rng() * 32), ty, cz - 16 + Math.floor(rng() * 32), 3, C.leaves, rng);
  return { grid: g };
}

function buildIslet(rng, kind, seed) {
  const size = 24 + Math.floor(rng() * 20);
  const g = makeIslandGrid(rng, {
    w: size, h: size, d: size, rx: size * 0.42, rz: size * 0.42,
    topY: Math.round(size * 0.55), depth: Math.round(size * 0.5),
    style: kind === 'rock' ? 'rock' : 'grass', seed, cave: 0.7, roots: 8,
  });
  const cx = Math.floor(size / 2), cz = Math.floor(size / 2);
  const ty = Math.round(size * 0.55);
  if (kind === 'trees') {
    tree(g, cx, ty, cz, 3, C.leaves, rng);
    if (rng() < 0.6) tree(g, cx + 4, ty, cz + 3, 2, C.leavesGold, rng);
  } else if (kind === 'arch') {
    // natural rock arch
    for (let k = 0; k < 8; k++) {
      g.set(cx - 3, ty + k, cz, C.stoneMid);
      g.set(cx + 3, ty + k, cz, C.stoneMid);
    }
    for (let x = cx - 3; x <= cx + 3; x++) g.set(x, ty + 8, cz, C.stone);
  } else if (kind === 'ruin') {
    const rc = rng() < 0.5 ? C.stoneMid : C.ivorySh;
    boxHollow(g, cx - 3, ty, cz - 3, cx + 3, ty + 6, cz + 3, rc, 1);
    g.set(cx, ty + 3, cz + 3, 0);
    if (rng() < 0.5) coneSpire(g, cx, cz, ty + 7, 4, 3, C.deepRedDark, C.brass);
    else { g.set(cx - 2, ty + 7, cz - 2, rc); g.set(cx + 2, ty + 7, cz + 2, rc); }
  }
  return { grid: g };
}

function buildUnderIsland(rng, seed, skyheart) {
  const size = skyheart ? 76 : 52;
  const g = makeIslandGrid(rng, {
    w: size, h: 72, d: size, rx: size * 0.42, rz: size * 0.42,
    topY: 34, depth: 30, style: 'dark', seed, cave: 0.6, roots: 10,
  });
  const cx = Math.floor(size / 2), cz = Math.floor(size / 2);
  // crystal clusters
  const n = skyheart ? 7 : 4;
  for (let k = 0; k < n; k++) {
    const a = rng() * Math.PI * 2, r = skyheart ? 6 + rng() * 10 : 4 + rng() * 8;
    const x = Math.round(cx + Math.cos(a) * r), z = Math.round(cz + Math.sin(a) * r);
    const hgt = skyheart ? 10 + Math.floor(rng() * 14) : 5 + Math.floor(rng() * 8);
    const c1 = rng() < 0.5 ? C.crystal : C.crystalPink;
    for (let y = 0; y < hgt; y++) {
      const rr = Math.max(0, 2 - Math.floor(y / 3));
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz <= rr * rr + 1) g.set(x + dx, 34 + y, z + dz, y > hgt - 3 ? C.crystal : c1);
      }
    }
  }
  if (skyheart) {
    // central grand crystal
    for (let y = 0; y < 26; y++) {
      const rr = Math.max(0, 4 - Math.floor(y / 5));
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz <= rr * rr + 1) g.set(cx + dx, 34 + y, cz + dz, y > 20 ? C.crystal : C.amethyst);
      }
    }
    // cavern arch over the crystal
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI;
      const x = Math.round(cx + Math.cos(a) * 16), y = 34 + Math.round(Math.sin(a) * 16);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) g.set(x + dx, y, cz + dz, C.obsidian);
    }
  }
  return { grid: g };
}

function buildSpire(rng, seed) {
  const W = 24, H = 160, D = 24;
  const g = new VoxelGrid(W, H, D);
  const cx = 12, cz = 12;
  for (let y = 0; y < H; y++) {
    const t = y / H;
    let r = 10 * Math.pow(1 - t, 0.8) + 1.5;
    r += (noise2(y * 0.2, seed, 3) - 0.5) * 3;
    if (r < 0.6) r = 0.6;
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz <= r * r) {
          const band = noise3(x * 0.3, y * 0.15, z * 0.3, seed + 5);
          let c = band > 0.6 ? C.stoneDark : (band > 0.3 ? C.stoneMid : C.rockDeep);
          if (y > H - 14) c = C.snow;
          g.set(x, y, z, c);
        }
      }
    }
  }
  return { grid: g };
}

function buildWorld() {
  const rng = mulberry32(20240607);
  const islands = [];
  const flags = [];
  const waterfalls = [];
  const mills = [];
  const landmarks = [];

  // main island
  const main = buildMainIsland(rng);
  islands.push({ grid: main.grid, offset: [0, 0, 0], name: 'main' });
  for (const f of main.flags) flags.push(f);
  waterfalls.push(main.waterfall);

  // viaduct + satellite island
  const viaduct = buildViaduct(rng);
  islands.push({ grid: viaduct.grid, offset: [92, 22, 34], name: 'viaduct' });
  const sat = buildSatelliteIsland(rng);
  islands.push({ grid: sat.grid, offset: [248, 18, 15], name: 'satellite' });

  // alpine peaks
  const alps = [
    { off: [-420, 60, -260], seed: 11 },
    { off: [520, 140, -420], seed: 22 },
    { off: [-700, 180, 300], seed: 33 },
  ];
  for (const a of alps) {
    const isl = buildAlpineIsland(rng, a.seed);
    islands.push({ grid: isl.grid, offset: a.off, name: 'alpine' });
  }

  // orchard, mill, harbor, observatory
  const orchard = buildOrchardIsland(rng);
  islands.push({ grid: orchard.grid, offset: [380, 30, 260], name: 'orchard' });
  const mill = buildMillIsland(rng);
  islands.push({ grid: mill.grid, offset: [-300, 20, 220], name: 'mill' });
  mills.push({ pos: [-300 + mill.mill.local[0], 20 + mill.mill.local[1], 220 + mill.mill.local[2]], axis: 'z' });
  const port = buildPortIsland(rng);
  islands.push({ grid: port.grid, offset: [150, -20, 420], name: 'port' });
  const watch = buildWatchtowerIslet(rng);
  islands.push({ grid: watch.grid, offset: [150, 40, -20], name: 'watchtower' });
  const bridge = buildRopeBridge();
  islands.push({ grid: bridge.grid, offset: [80, 60, 0], name: 'ropebridge' });
  const obs = buildObservatoryIsland(rng);
  islands.push({ grid: obs.grid, offset: [-520, 90, -60], name: 'observatory' });

  // distant kingdoms
  const kingdoms = [
    { off: [-750, 130, -620], seed: 101, scale: 1.0 },
    { off: [1300, 220, -700], seed: 202, scale: 1.1 },
    { off: [200, 260, -1500], seed: 303, scale: 1.2 },
  ];
  for (const k of kingdoms) {
    const isl = buildKingdomIsland(rng, k.seed, k.scale);
    islands.push({ grid: isl.grid, offset: k.off, name: 'kingdom' });
  }

  // under-world islands (below the cloud sea)
  const skyheart = buildUnderIsland(rng, 808, true);
  islands.push({ grid: skyheart.grid, offset: [300, -330, -300], name: 'skyheart' });
  const under2 = buildUnderIsland(rng, 909, false);
  islands.push({ grid: under2.grid, offset: [-600, -300, 400], name: 'under2' });

  // scattered islets
  const isletKinds = ['trees', 'rock', 'arch', 'ruin', 'trees'];
  let placed = 0, guard = 0;
  while (placed < 34 && guard < 800) {
    guard++;
    const a = rng() * Math.PI * 2;
    const r = 420 + rng() * 2000;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = -120 + rng() * 460;
    if (Math.abs(x) < 380 && Math.abs(z) < 380 && y > -60 && y < 160) continue;
    const kind = isletKinds[Math.floor(rng() * isletKinds.length)];
    const isl = buildIslet(rng, kind, Math.floor(rng() * 100000));
    const size = isl.grid.w;
    islands.push({ grid: isl.grid, offset: [Math.round(x - size / 2), Math.round(y), Math.round(z - size / 2)], name: 'islet' });
    placed++;
  }

  // distant spires poking up through the cloud sea
  const spireSpots = [
    [-900, -150, -700], [1100, -170, -400], [-1400, -160, 600], [600, -180, 1200],
    [-500, -155, 1400], [1600, -175, 800], [-1800, -165, -300], [300, -185, -1800],
  ];
  for (const s of spireSpots) {
    const spire = buildSpire(rng, Math.floor(rng() * 100000));
    islands.push({ grid: spire.grid, offset: [s[0], s[1] - 160, s[2]], name: 'spire' });
  }

  // landmarks for quick navigation
  const wf0 = waterfalls[0];
  landmarks.push({ key: '1', name: 'Ivory Castle', pos: [120, 100, 170], look: [54, 95, 30] });
  landmarks.push({ key: '2', name: 'Sky Viaduct', pos: [170, 85, 110], look: [210, 62, 47] });
  landmarks.push({ key: '3', name: 'Cloudfall', pos: [wf0.x + 40, wf0.y - 4, wf0.z + 62], look: [wf0.x, wf0.y - 55, wf0.z] });
  landmarks.push({ key: '4', name: 'Airship Fleet', pos: [150, 115, 160], look: [56, 96, 56] });
  landmarks.push({ key: '5', name: 'Ruined Observatory', pos: [-440, 125, 20], look: [-492, 120, -32] });
  landmarks.push({ key: '6', name: 'The Skyheart', pos: [336, -240, -170], look: [338, -296, -264] });
  landmarks.push({ key: '7', name: 'Copper Port', pos: [240, 45, 545], look: [182, 14, 452] });

  // airship routes (closed loops)
  const airshipRoutes = [
    { points: [[196, 100, 56], [56, 110, 196], [-84, 96, 56], [56, 88, -84]], count: 3, speed: 0.016 },
    { points: [[280, 120, 47], [700, 170, -300], [1200, 150, -600], [900, 110, 300], [300, 120, 200]], count: 2, speed: 0.010 },
    { points: [[100, 40, 90], [280, 35, 100], [460, 60, 160], [280, 45, 240]], count: 2, speed: 0.013 },
  ];

  // bird flocks
  const birdFlocks = [
    { center: [54, 122, 16], radius: 30, count: 14, speed: 0.5 },
    { center: [54, 92, 54], radius: 95, count: 16, speed: 0.32 },
    { center: [-392, 130, -232], radius: 42, count: 10, speed: 0.4 },
  ];

  const discovery = {
    pos: [338, -296, -264],
    radius: 80,
    triggered: false,
  };

  return {
    islands, flags, waterfalls, mills, landmarks, airshipRoutes, birdFlocks, discovery,
    cloudSeaY: -200,
    port: { docked: port.docked },
  };
}
