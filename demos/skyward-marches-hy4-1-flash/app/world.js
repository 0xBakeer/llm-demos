/* The Skyward Marches — procedural floating archipelago, kingdoms, and living details. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const C = P.C;
  const VOX = global.SM.VOX;
  const VoxelGrid = VOX.VoxelGrid;

  function makeGrid(sx, sy, sz, origin, scale) {
    const g = new VoxelGrid(sx, sy, sz, origin);
    g.scale = scale || 1;
    return g;
  }
  function wpos(g, x, y, z) {
    return [g.origin[0] + x * g.scale, g.origin[1] + y * g.scale, g.origin[2] + z * g.scale];
  }

  // ---------------------------------------------------------------------------
  // Torn-earth island mass: stratified cliffs, overhangs, caves, roots, seams.
  // ---------------------------------------------------------------------------
  function sculptIsland(g, opt) {
    const sx = g.sx, sy = g.sy, sz = g.sz;
    const cx = opt.cx !== undefined ? opt.cx : sx / 2;
    const cz = opt.cz !== undefined ? opt.cz : sz / 2;
    const topY = opt.topY;
    const radius = opt.radius;
    const depth = opt.depth || radius * 0.95;
    const seed = opt.seed || 1;
    const under = !!opt.under;
    const rockA = opt.rockA || C.earth, rockB = opt.rockB || C.rock2;
    const grass = opt.grass !== undefined ? opt.grass : C.grass;
    const dirt = opt.dirt !== undefined ? opt.dirt : C.earth2;
    const seamColor = opt.seamColor || C.oreGold;
    const seamColor2 = opt.seamColor2 || C.amethyst;
    const rough = opt.rough !== undefined ? opt.rough : 0.16;
    const topHeight = opt.topHeight || (() => 0);
    const caveCount = opt.caves === undefined ? 4 : opt.caves;

    const topAt = new Float32Array(sx * sz);
    const edgeAt = new Float32Array(sx * sz);
    const bottomAt = new Float32Array(sx * sz);
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const dx = x - cx, dz = z - cz;
        const ang = Math.atan2(dz, dx);
        // Lobed, ragged silhouette with multi-frequency noise.
        const lobe = 1 + rough * (P.fbm2(Math.cos(ang) * 2.2 + 10, Math.sin(ang) * 2.2 + 10, seed, 3) - 0.5) * 2.0
                       + 0.09 * Math.sin(ang * 3 + seed) + 0.06 * Math.cos(ang * 5 - seed * 0.7);
        const r = radius * lobe;
        const d = Math.hypot(dx, dz);
        const i = z * sx + x;
        edgeAt[i] = d / Math.max(1, r);
        if (edgeAt[i] > 1.03) { topAt[i] = -999; bottomAt[i] = -999; continue; }
        const th = topY + Math.round(topHeight(x, z, d / r));
        const taper = Math.pow(Math.max(0, 1 - edgeAt[i] * 0.92), 0.68);
        const jag = (P.fbm2(x * 0.09, z * 0.09, seed + 300, 3) - 0.5) * depth * 0.24;
        const bottom = under
          ? th + depth * taper + jag
          : th - depth * taper + jag;
        topAt[i] = th;
        bottomAt[i] = bottom;
      }
    }

    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const i = z * sx + x;
        const th = Math.round(topAt[i]), bh = Math.round(bottomAt[i]);
        if (th < -900) continue;
        const lo = Math.min(th, bh), hi = Math.max(th, bh);
        for (let y = lo; y <= hi; y++) {
          const rel = under ? (y - th) : (th - y);
          // Overhang bulge at certain strata for torn-earth ledges.
          const strata = P.fbm2(x * 0.12 + y * 0.05, z * 0.12 - y * 0.04, seed + 55, 2);
          if (rel > 2 && rel < depth * 0.8 && edgeAt[i] > 0.72 + strata * 0.28) continue;
          let col;
          if (rel <= 0) {
            col = (opt.surfaceColor !== undefined) ? opt.surfaceColor : grass;
            const n = P.fbm2(x * 0.15, z * 0.15, seed + 9, 2);
            if (col === C.grass && n > 0.66) col = C.grass2;
            else if (col === C.grass && n < 0.32) col = C.grass3;
          } else if (rel <= 2) {
            col = (rel === 1) ? dirt : ((P.hash01(x, y, z, seed) > 0.45) ? dirt : C.earth3);
          } else {
            const band = Math.sin(y * 0.42 + P.fbm2(x * 0.08, z * 0.08, seed + 17, 2) * 3.2);
            if (band > 0.55) col = rockA;
            else if (band < -0.45) col = rockB;
            else col = P.hash01(x, y, z, seed + 41) > 0.75 ? C.stoneLight : (band > 0 ? rockA : rockB);
            // Mineral veins on cliff strata.
            const vein = Math.sin(x * 0.17 + y * 0.31 + Math.cos(z * 0.14) * 2.4 + seed);
            const vein2 = Math.sin(z * 0.21 - y * 0.26 + x * 0.08 + seed * 2);
            if (Math.abs(vein) < 0.055 && rel > 4 && rel < depth * 0.78) col = seamColor;
            else if (Math.abs(vein2) < 0.045 && rel > 6 && rel < depth * 0.7) col = seamColor2;
          }
          g.set(x, y, z, col);
        }
      }
    }

    // Caves punched into the cliff faces.
    const rnd = P.rng(seed * 7919 + 13);
    for (let c = 0; c < caveCount; c++) {
      const ang = rnd() * Math.PI * 2;
      const rr = radius * (0.62 + rnd() * 0.26);
      const x = Math.round(cx + Math.cos(ang) * rr);
      const z = Math.round(cz + Math.sin(ang) * rr);
      const i = P.clamp(z, 0, sz - 1) * sx + P.clamp(x, 0, sx - 1);
      const th = Math.round(topAt[i]);
      if (th < -900) continue;
      const y = Math.round(th - (under ? -1 : 1) * (5 + rnd() * Math.min(16, depth * 0.38)));
      const rx = 2.5 + rnd() * 3.5, ry = 2 + rnd() * 3.5, rz = 2.5 + rnd() * 3.5;
      for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++)
        for (let dz = -Math.ceil(rz); dz <= Math.ceil(rz); dz++)
          for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
            const q = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rz * rz);
            if (q < 0.85 + P.hash01(x + dx, y + dy, z + dz, seed + c) * 0.3)
              g.set(x + dx, y + dy, z + dz, 0);
          }
    }

    // Hanging roots and mossy tendrils from the underside rim.
    const roots = opt.roots === undefined ? Math.round(radius * 0.55) : opt.roots;
    for (let r = 0; r < roots; r++) {
      const ang = rnd() * Math.PI * 2;
      const rr = radius * (0.55 + rnd() * 0.42);
      const x = Math.round(cx + Math.cos(ang) * rr);
      const z = Math.round(cz + Math.sin(ang) * rr);
      const i = P.clamp(z, 0, sz - 1) * sx + P.clamp(x, 0, sx - 1);
      const th = Math.round(topAt[i]), bh = Math.round(bottomAt[i]);
      if (th < -900) continue;
      const start = under ? bh - 1 : Math.min(th - 1, bh + 4);
      const len = 3 + Math.floor(rnd() * Math.min(16, depth * 0.35));
      const dir = under ? -1 : 1;
      for (let k = 0; k < len; k++) {
        const y = start + dir * k;
        if (y < 0 || y >= sy) break;
        const rx = x + (k > 4 ? Math.round(Math.sin(k * 0.35 + r) * 0.7) : 0);
        g.set(rx, y, z, k < 2 ? C.woodDark : (rnd() > 0.7 ? C.earth4 : C.wood));
      }
    }
    return { topAt, edgeAt, bottomAt };
  }

  // ---------------------------------------------------------------------------
  // Architectural primitives
  // ---------------------------------------------------------------------------
  function tree(g, x, y, z, size, style, rnd) {
    const wood = style === 'snow' ? C.woodDark : C.wood;
    const leaf = style === 'snow' ? C.snow :
                 style === 'orchard' ? C.orchard :
                 style === 'autumn' ? C.fruit2 :
                 style === 'blossom' ? C.flowerPink : C.grass3;
    const leaf2 = style === 'snow' ? C.ice :
                  style === 'orchard' ? C.grass2 :
                  style === 'autumn' ? C.fruit :
                  style === 'blossom' ? C.flowerPink : C.grass5;
    const h = size || 5;
    g.box(x, y, z, x, y + h - 1, z, wood);
    const cr = Math.max(1, Math.round(h * 0.42));
    for (let dy = -1; dy <= 2; dy++) {
      const r = Math.max(0, cr - Math.abs(dy - 0.5) * 0.8);
      for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++)
        for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
          if (dx * dx + dz * dz > r * r + 0.4) continue;
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          const c = rnd() > 0.72 ? leaf2 : leaf;
          g.set(x + dx, y + h - 1 + dy, z + dz, c);
        }
    }
    if (style === 'orchard' && rnd() > 0.35) {
      g.set(x + 1, y + h, z, C.fruit2); g.set(x - 1, y + h - 1, z + 1, C.fruit);
    }
  }

  function pine(g, x, y, z, h, rnd) {
    g.box(x, y, z, x, y + h - 2, z, C.woodDark);
    for (let dy = 1; dy <= h; dy++) {
      const r = Math.max(0, Math.round((h - dy) * 0.38));
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dz) > r + 1) continue;
          let c = (dy >= h - 2 || rnd() > 0.78) ? C.snow : (rnd() > 0.5 ? C.grass5 : C.grass6);
          g.set(x + dx, y + dy, z + dz, c);
        }
    }
  }

  function house(g, x, y, z, w, d, h, roofStyle, rnd, opt) {
    opt = opt || {};
    const wall = opt.wall || (rnd() > 0.55 ? C.ivory2 : (rnd() > 0.5 ? C.sand : C.ivory3));
    const trim = opt.trim || C.wood;
    const roof = opt.roof || (rnd() > 0.65 ? C.redRoof : (rnd() > 0.3 ? C.blue1 : C.blue2));
    g.box(x, y, z, x + w - 1, y + h - 1, z + d - 1, wall);
    // Corner timber posts and horizontal bands.
    g.box(x, y, z, x, y + h - 1, z, trim);
    g.box(x + w - 1, y, z, x + w - 1, y + h - 1, z, trim);
    g.box(x, y, z + d - 1, x, y + h - 1, z + d - 1, trim);
    g.box(x + w - 1, y, z + d - 1, x + w - 1, y + h - 1, z + d - 1, trim);
    if (h >= 4) {
      g.box(x, y + h - 1, z, x + w - 1, y + h - 1, z, trim);
      g.box(x, y + h - 1, z + d - 1, x + w - 1, y + h - 1, z + d - 1, trim);
    }
    // Door and glowing windows.
    const doorX = x + (w >> 1);
    g.box(doorX, y, z + d - 1, doorX, y + 1, z + d - 1, C.woodDark);
    for (let wy = y + 2; wy < y + h - 1; wy += 2) {
      if (d >= 4) {
        g.set(x + 1, wy, z + d - 1, C.window);
        if (w >= 5) g.set(x + w - 2, wy, z + d - 1, C.window2);
      }
      if (w >= 4) g.set(x + w - 1, wy, z + 1, C.window);
      if (w >= 5 && d >= 4) g.set(x, wy, z + d - 2, C.window);
    }
    // Steep pitched roof with overhanging eaves.
    const rh = Math.max(2, Math.floor(Math.min(w, d) * 0.65));
    g.gableRoof(x - 1, x + w, z - 1, z + d, y + h, rh, d >= w, roof, C.gold2);
    // Chimney.
    if (rnd() > 0.4) {
      const chx = x + 1 + Math.floor(rnd() * Math.max(1, w - 2));
      const chz = z + 1 + Math.floor(rnd() * Math.max(1, d - 2));
      g.box(chx, y + h + 1, chz, chx, y + h + rh + 1, chz, C.ivory4);
      g.box(chx, y + h + rh + 1, chz, chx, y + h + rh + 2, chz, C.iron2);
    }
  }

  function flag(g, x, y, z, height, color, dir) {
    g.box(x, y, z, x, y + height, z, C.gold2);
    g.set(x, y + height + 1, z, C.goldLight);
    const dx = dir || 1;
    for (let i = 1; i <= 4; i++) {
      const hh = Math.max(1, 3 - Math.floor(i / 2));
      for (let k = 0; k < hh; k++)
        g.set(x + dx * i, y + height - k, z, k === hh - 1 && i > 2 ? 0 : (i === 3 ? C.gold : color));
    }
  }

  function tower(g, cx, cz, y0, w, h, opt) {
    opt = opt || {};
    const stone = opt.stone || C.ivory;
    const roof = opt.roof || C.blue1;
    const roofH = opt.roofH || Math.round(w * 1.15);
    const x0 = cx - Math.floor(w / 2), x1 = cx + Math.floor((w - 1) / 2);
    const z0 = cz - Math.floor(w / 2), z1 = cz + Math.floor((w - 1) / 2);
    g.box(x0, y0, z0, x1, y0 + h - 1, z1, stone);
    // Corner quoins & cornice.
    const q = opt.quoin || C.ivory4;
    for (let yy = y0; yy < y0 + h; yy += 3) {
      g.set(x0, yy, z0, q); g.set(x1, yy, z0, q);
      g.set(x0, yy, z1, q); g.set(x1, yy, z1, q);
    }
    g.box(x0 - 1, y0 + h - 1, z0 - 1, x1 + 1, y0 + h - 1, z1 + 1, q);
    // Battlements or roof.
    if (opt.battlement) {
      for (let xx = x0 - 1; xx <= x1 + 1; xx += 2) {
        g.set(xx, y0 + h, z0 - 1, stone); g.set(xx, y0 + h, z1 + 1, stone);
      }
      for (let zz = z0 - 1; zz <= z1 + 1; zz += 2) {
        g.set(x0 - 1, y0 + h, zz, stone); g.set(x1 + 1, y0 + h, zz, stone);
      }
    }
    // Warm lancet windows on all four sides.
    if (opt.windows !== false) {
      for (let yy = y0 + 3; yy < y0 + h - 3; yy += 5) {
        const zc = (z0 + z1) >> 1, xc = (x0 + x1) >> 1;
        g.set(xc, yy, z1, C.window); g.set(xc, yy + 1, z1, C.window2);
        g.set(xc, yy, z0, C.window); g.set(xc, yy + 1, z0, C.window2);
        g.set(x1, yy, zc, C.window); g.set(x1, yy + 1, zc, C.window2);
        g.set(x0, yy, zc, C.window); g.set(x0, yy + 1, zc, C.window2);
      }
    }
    if (opt.spire !== false) {
      const ry = y0 + h;
      if (opt.round) {
        g.pyramidRoof(cx, cz, ry, Math.floor(w / 2) + 1, roofH, roof, C.blue3);
      } else {
        g.pyramidRoof(cx, cz, ry, Math.floor(w / 2) + 1, roofH, roof, C.blue2);
      }
      // Golden finial and pennant.
      g.box(cx, ry + roofH, cz, cx, ry + roofH + 3, cz, C.gold);
      if (opt.flag !== false) flag(g, cx, ry + roofH + 3, cz, 4, opt.banner || C.bannerRed, 1);
    }
  }

  function battlements(g, x0, z0, x1, z1, y, stone) {
    for (let x = x0; x <= x1; x += 2) {
      g.set(x, y, z0, stone); g.set(x, y, z1, stone);
    }
    for (let z = z0 + 1; z < z1; z += 2) {
      g.set(x0, y, z, stone); g.set(x1, y, z, stone);
    }
  }

  function windowsOnWall(g, x0, y0, z0, x1, y1, z1, step, face, wallStone) {
    // face: 'x+' 'x-' 'z+' 'z-'
    for (let y = y0; y <= y1; y += step) {
      if (face === 'z+') for (let x = x0 + 2; x <= x1 - 2; x += 4) {
        g.set(x, y, z1, C.window); g.set(x, y + 1, z1, C.window2);
      }
      if (face === 'z-') for (let x = x0 + 2; x <= x1 - 2; x += 4) {
        g.set(x, y, z0, C.window); g.set(x, y + 1, z0, C.window2);
      }
      if (face === 'x+') for (let z = z0 + 2; z <= z1 - 2; z += 4) {
        g.set(x1, y, z, C.window); g.set(x1, y + 1, z, C.window2);
      }
      if (face === 'x-') for (let z = z0 + 2; z <= z1 - 2; z += 4) {
        g.set(x0, y, z, C.window); g.set(x0, y + 1, z, C.window2);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // CLOUDFALL: a broad split cascade dissolving into the lower cloud sea
  // ---------------------------------------------------------------------------
  function buildCloudfall(g, cx, cz, topY) {
    const wx0 = cx - 40, wz0 = cz + 28; // world (-40, 0, 28)
    const rnd = P.rng(6061);
    // Broad spillway feeding the falls.
    for (let dz = -5; dz <= 5; dz++)
      for (let dx = -3; dx <= 2; dx++)
        g.set(wx0 + dx, topY, wz0 + dz, Math.abs(dz) > 3 ? C.water2 : C.water3);
    const len = 90; // reaches world y = -90, the upper rolling cumulus deck
    for (let dy = 0; dy < len; dy++) {
      const y = topY - dy;
      const drift = Math.round(Math.sin(dy * 0.11) * 1.4 + dy * 0.045);
      const halfW = Math.round(4 + Math.min(2, dy / 28) + Math.sin(dy * 0.19) * 0.7);
      // Main sheet, broken by ledges into lively white ribbons.
      for (let dz = -halfW; dz <= halfW; dz++) {
        let gap = false;
        if (dy > 16 && dy < 42 && Math.abs(dz) >= 2 && Math.abs(dz) <= 3 && ((dy + dz * 3) % 8 < 2)) gap = true;
        if (dy >= 44 && Math.abs(dz) === 1 && (dy % 9) < 3) gap = true;
        if (gap) continue;
        const x = wx0 + drift + (Math.abs(dz) > 2 ? Math.sign(dz) : 0);
        const z = wz0 + dz + Math.round(Math.sin(dy * 0.08 + dz) * 0.6);
        const foam = dy > 52 || Math.abs(dz) >= halfW - 1 || rnd() > 0.46;
        g.set(x, y, z, foam ? C.foam : (rnd() > 0.5 ? C.water2 : C.water3));
        if (dy > 28 && rnd() > 0.76) g.set(x + (dz >= 0 ? 1 : -1), y, z, C.foam);
      }
      // Two diverging side cascades peeling off stepped rock ledges.
      for (const side of [-1, 1]) {
        const start = side < 0 ? 18 : 32;
        if (dy < start) continue;
        const sd = dy - start;
        const arm = Math.round(5 + Math.min(9, sd * 0.24));
        const z = wz0 + side * arm;
        const x = wx0 + drift + side * Math.round(sd * 0.06);
        const w = sd > 46 ? 1 : 2;
        for (let t = -w; t <= w; t++) {
          if (sd < 22 && rnd() < 0.14) continue;
          g.set(x, y - (sd > 40 ? 1 : 0), z + t, rnd() > 0.32 ? C.foam : C.water3);
        }
      }
      // Rock ledges that split the flow.
      if (dy === 17 || dy === 31 || dy === 46)
        for (let dz = -6; dz <= 6; dz++)
          if (Math.abs(dz) === 2 || Math.abs(dz) === 4)
            g.set(wx0 + drift, y + 1, wz0 + dz, C.rock3);
    }
    // Wide foam fan dissolving into the cumulus sea.
    const baseY = topY - len;
    for (let dz = -15; dz <= 15; dz++)
      for (let dx = -12; dx <= 12; dx++) {
        if (Math.hypot(dx, dz * 0.8) < 11 + rnd() * 3)
          g.set(wx0 + dx, baseY - Math.round(rnd() * 3), wz0 + dz,
                rnd() > 0.42 ? C.foam : C.snow);
      }
  }

  // ---------------------------------------------------------------------------
  // GLOWING HANGING GARDENS framing a cave on the underside of Aurelia
  // ---------------------------------------------------------------------------
  function buildHangingGardens(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = 60, cz = 60;
    // Illuminated cave mouth on the south cliff underside.
    const caveX = cx + 6, caveY = topY - 15, caveZ = cz + 37;
    for (let dy = -6; dy <= 6; dy++)
      for (let dz = -7; dz <= 7; dz++)
        for (let dx = -6; dx <= 6; dx++) {
          const q = (dx * dx) / 34 + (dy * dy) / 30 + (dz * dz) / 46;
          if (q < 1 + (rnd() - 0.5) * 0.25) g.set(caveX + dx, caveY + dy, caveZ + dz, 0);
        }
    // Glowing crystal rim around the cave opening.
    for (let a = 0; a < 36; a++) {
      const th = a / 36 * Math.PI * 2;
      const x = Math.round(caveX + Math.cos(th) * 5.5);
      const y = Math.round(caveY + Math.sin(th) * 5.0);
      const z = caveZ + 6;
      if (g.get(x, y, z) === 0)
        g.set(x, y, z, a % 4 === 0 ? C.aetherGold : (a % 3 === 0 ? C.aetherViolet : C.aether));
      g.set(x, y - 1, z + 1, a % 3 === 0 ? C.aether2 : C.aether);
      if (a % 6 === 0) {
        // Pendant crystal flowers hanging across the cave mouth.
        for (let k = 0; k < 6; k++)
          if (g.get(x, y - 2 - k, z + 1) === 0)
            g.set(x, y - 2 - k, z + 1, k % 2 ? C.aether : C.jade2);
        g.set(x, y - 8, z + 1, C.aetherGold);
        g.set(x - 1, y - 8, z + 1, C.aether2);
        g.set(x + 1, y - 8, z + 1, C.aetherViolet);
        g.set(x, y - 8, z + 2, C.aether2);
      }
    }
    // Warm inner heart of the cave.
    for (let k = 0; k < 9; k++) {
      const x = caveX + Math.round((rnd() - 0.5) * 6);
      const y = caveY + Math.round((rnd() - 0.5) * 5);
      const z = caveZ - 1 - Math.floor(rnd() * 4);
      if (g.get(x, y, z) === 0) g.set(x, y, z, k % 3 === 0 ? C.aetherGold : C.aether2);
    }
    // Luminous vines & pendant crystal flowers clinging to the torn-earth underside.
    let gardens = 0;
    for (let z = cz + 10; z < cz + 48 && gardens < 58; z++) {
      for (let x = cx - 36; x < cx + 36 && gardens < 58; x++) {
        for (let y = topY - 38; y < topY - 4 && gardens < 58; y++) {
          const c = g.get(x, y, z);
          if (!c || (c >= C.aether && c <= C.aetherDeep)) continue;
          const outZ = g.get(x, y, z + 1) === 0;
          const outY = g.get(x, y - 1, z) === 0;
          if (!outZ && !outY) continue;
          if (rnd() > 0.018) continue;
          gardens++;
          const vx = x, vz = outZ ? z + 1 : z;
          g.set(x, y, z, c === C.grass ? C.mint : C.grass4); // mossy anchor
          const len = 5 + Math.floor(rnd() * 11);
          const phase = rnd() * 6.28;
          for (let k = 0; k < len; k++) {
            const px = vx + Math.round(Math.sin(k * 0.32 + phase) * 0.8);
            const py = y - 1 - k, pz = vz + (outZ ? Math.round(k * 0.08) : 0);
            if (g.get(px, py, pz) !== 0) break;
            const vine = (k % 4 === 0) ? C.aether2 : ((k % 3 === 0) ? C.jade2 : C.aether);
            g.set(px, py, pz, vine);
            if (k > 1 && k % 3 === 0 && g.get(px + 1, py, pz) === 0)
              g.set(px + 1, py, pz, rnd() > 0.5 ? C.mint : C.flowerPink);
          }
          // Pendant crystal flower at the tip of the vine.
          const tx = vx + Math.round(Math.sin((len - 1) * 0.32 + phase) * 0.8);
          const ty = y - 1 - len, tz = vz + (outZ ? Math.round(len * 0.08) : 0);
          if (g.get(tx, ty, tz) === 0) {
            g.set(tx, ty, tz, C.aetherGold);
            g.set(tx - 1, ty, tz, C.aether2);
            g.set(tx + 1, ty, tz, C.aetherViolet);
            g.set(tx, ty - 1, tz, C.crystalCyan);
            g.set(tx, ty, tz + 1, C.aether2);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // HERO ISLAND: The Ivory Crown of Aurelia
  // ---------------------------------------------------------------------------
  function buildAurelia() {
    const scale = 1.0;
    const g = makeGrid(120, 206, 120, [-60, -90, -60], scale);
    const cx = 60, cz = 60, topY = 90; // world y = 0 at grid y = 90
    const rnd = P.rng(12345);

    const surf = sculptIsland(g, {
      cx, cz, topY, radius: 49, depth: 44, seed: 11, rough: 0.14,
      rockA: C.earth, rockB: C.rock2, grass: C.grass,
      seamColor: C.oreGold, seamColor2: C.amethyst, caves: 7, roots: 34,
      topHeight: (x, z, d) => {
        const h = Math.round((P.fbm2(x * 0.055, z * 0.055, 77, 3) - 0.5) * 3.6);
        const shelf = (x > cx + 20 && Math.abs(z - cz) < 22) ? -2 : 0;
        return h + shelf;
      }
    });

    // Flatten castle plateau and town terraces.
    g.box(cx - 32, topY + 1, cz - 32, cx + 30, topY + 6, cz + 18, 0);
    g.box(cx - 32, topY, cz - 32, cx + 30, topY, cz + 18, C.pave);
    // Paved plaza pattern.
    for (let z = cz - 32; z <= cz + 18; z++)
      for (let x = cx - 32; x <= cx + 30; x++) {
        if (((x >> 1) + (z >> 1)) & 1) g.set(x, topY, z, C.sand2);
        if (P.hash01(x, topY, z, 3) > 0.93) g.set(x, topY, z, C.ivory3);
      }

    // River channel feeding the great waterfall on the SW cliff.
    const riverY = topY;
    for (let t = 0; t < 36; t++) {
      const rx = cx - 6 - Math.round(t * 0.85 + Math.sin(t * 0.18) * 3);
      const rz = cz + 6 + Math.round(t * 0.7 + Math.cos(t * 0.2) * 2);
      for (let w = -2; w <= 2; w++) {
        g.set(rx + w, riverY, rz, Math.abs(w) <= 1 ? C.water2 : C.water);
        g.set(rx + w, riverY - 1, rz, C.slate2);
      }
      if (t % 3 === 0) {
        g.set(rx - 3, riverY, rz, C.grass2);
        g.set(rx + 3, riverY, rz, C.grass2);
      }
    }

    // --- THE MONUMENTAL IVORY CASTLE, climbing four terraces ---
    const base = topY + 1; // y = 57 => world y = 1
    // Terrace 1: lower bailey / gatehouse wall
    const t1x0 = cx - 27, t1x1 = cx + 25, t1z0 = cz - 30, t1z1 = cz + 8;
    g.box(t1x0, base, t1z0, t1x1, base + 5, t1z1, C.ivory2);
    g.box(t1x0, base + 6, t1z0, t1x1, base + 6, t1z1, C.pave);
    // Retaining wall face details, buttresses, crenellations.
    for (let x = t1x0; x <= t1x1; x += 5) {
      g.box(x, base, t1z1, x, base + 7, t1z1, C.ivory3);
      g.set(x, base + 7, t1z1, C.ivory);
    }
    battlements(g, t1x0, t1z1, t1x1, t1z1, base + 7, C.ivory);
    battlements(g, t1x0, t1z0, t1x1, t1z0, base + 7, C.ivory);
    windowsOnWall(g, t1x0, base + 2, t1z1, t1x1, base + 4, t1z1, 4, 'z+');
    // Grand arched gatehouse on the south face.
    const gx = cx - 2;
    g.box(gx - 7, base, t1z1 - 1, gx + 7, base + 12, t1z1 + 4, C.ivory);
    g.carveArchZ(t1z1 - 2, t1z1 + 5, base, gx - 3, gx + 3, 3, 6);
    g.box(gx - 2, base, t1z1 + 3, gx + 2, base + 5, t1z1 + 4, C.woodDark); // portcullis
    for (let y = base + 1; y <= base + 5; y += 2) g.box(gx - 2, y, t1z1 + 4, gx + 2, y, t1z1 + 4, C.iron);
    g.box(gx - 8, base + 13, t1z1 - 2, gx + 8, base + 13, t1z1 + 5, C.ivory4);
    battlements(g, gx - 8, t1z1 - 2, gx + 8, t1z1 + 5, base + 14, C.ivory);
    windowsOnWall(g, gx - 7, base + 8, t1z1 + 4, gx + 7, base + 11, t1z1 + 4, 3, 'z+');
    // Gatehouse flanking towers.
    tower(g, gx - 8, t1z1 + 2, base, 7, 16, { roofH: 9, banner: C.bannerRed });
    tower(g, gx + 8, t1z1 + 2, base, 7, 16, { roofH: 9, banner: C.bannerBlue });
    // Gatehouse banners.
    flag(g, gx - 4, base + 14, t1z1 + 5, 5, C.bannerRed, 1);
    flag(g, gx + 4, base + 14, t1z1 + 5, 5, C.bannerBlue, -1);

    // Broad stone stairs from town to gatehouse.
    for (let s = 0; s < 6; s++) {
      g.box(gx - 4 + s, base - 1 - s, t1z1 + 5 + s, gx + 4 - s, base - 1 - s, t1z1 + 10 + s, C.ivory3);
    }

    // Corner towers of terrace 1.
    tower(g, t1x0 + 1, t1z1 - 1, base, 7, 14, { roofH: 8, spire: true, banner: C.bannerBlue });
    tower(g, t1x1 - 1, t1z1 - 1, base, 7, 14, { roofH: 8, spire: true, banner: C.bannerCrimson });
    tower(g, t1x0 + 1, t1z0 + 1, base, 7, 18, { roofH: 10, banner: C.bannerRed });
    tower(g, t1x1 - 1, t1z0 + 1, base, 7, 18, { roofH: 10, banner: C.bannerRed });

    // Terrace 2: great hall & upper courtyard
    const t2y = base + 7;
    const t2x0 = cx - 20, t2x1 = cx + 18, t2z0 = cz - 28, t2z1 = cz - 2;
    g.box(t2x0, t2y, t2z0, t2x1, t2y + 6, t2z1, C.ivory);
    g.box(t2x0, t2y + 7, t2z0, t2x1, t2y + 7, t2z1, C.pave);
    battlements(g, t2x0, t2z1, t2x1, t2z1, t2y + 8, C.ivory);
    windowsOnWall(g, t2x0, t2y + 2, t2z1, t2x1, t2y + 5, t2z1, 4, 'z+');
    windowsOnWall(g, t2x0, t2y + 2, t2z0, t2x1, t2y + 5, t2z0, 4, 'z-');
    // Grand hall along west side of terrace 2.
    g.box(t2x0 + 2, t2y + 8, t2z0 + 3, t2x0 + 12, t2y + 17, t2z1 - 3, C.ivory);
    g.gableRoof(t2x0 + 1, t2x0 + 13, t2z0 + 2, t2z1 - 2, t2y + 18, 8, true, C.blue1, C.gold2);
    windowsOnWall(g, t2x0 + 2, t2y + 10, t2z1 - 3, t2x0 + 12, t2y + 15, t2z1 - 3, 4, 'z+');
    windowsOnWall(g, t2x0 + 12, t2y + 10, t2z0 + 3, t2x0 + 12, t2y + 15, t2z1 - 3, 4, 'x+');
    // Colonnade / cloister along east side.
    for (let z = t2z0 + 3; z <= t2z1 - 3; z += 4) {
      g.box(t2x1 - 4, t2y + 8, z, t2x1 - 4, t2y + 12, z, C.ivory3);
      g.box(t2x1 - 4, t2y + 13, z, t2x1 - 1, t2y + 13, z, C.ivory2);
    }
    g.box(t2x1 - 1, t2y + 8, t2z0 + 3, t2x1 - 1, t2y + 12, t2z1 - 3, C.ivory3);
    // Courtyard fountain & heraldic tiles.
    const fcx = cx + 4, fcz = cz - 14;
    g.box(fcx - 2, t2y + 8, fcz - 2, fcx + 2, t2y + 8, fcz + 2, C.ivory4);
    g.box(fcx - 1, t2y + 9, fcz - 1, fcx + 1, t2y + 9, fcz + 1, C.water2);
    g.box(fcx, t2y + 10, fcz, fcx, t2y + 12, fcz, C.gold);
    g.set(fcx, t2y + 13, fcz, C.water3);
    // Twin staircases ascending to terrace 3.
    for (let s = 0; s < 7; s++) {
      g.box(cx - 2 + s, t2y + 8 + s, t2z1 - 3 - s, cx + 2 + s, t2y + 8 + s, t2z1 - 1 - s, C.ivory3);
    }
    tower(g, t2x1 - 1, t2z1 - 1, t2y, 7, 18, { roofH: 11, banner: C.bannerRed });
    tower(g, t2x0 + 1, t2z0 + 1, t2y, 7, 22, { roofH: 13, banner: C.bannerBlue });

    // Terrace 3: cathedral keep
    const t3y = t2y + 15;
    const t3x0 = cx - 14, t3x1 = cx + 12, t3z0 = cz - 26, t3z1 = cz - 10;
    g.box(t3x0, t3y, t3z0, t3x1, t3y + 8, t3z1, C.ivory);
    g.box(t3x0, t3y + 9, t3z0, t3x1, t3y + 9, t3z1, C.pave);
    battlements(g, t3x0, t3z1, t3x1, t3z1, t3y + 10, C.ivory);
    windowsOnWall(g, t3x0, t3y + 3, t3z1, t3x1, t3y + 7, t3z1, 4, 'z+');
    // Central cathedral tower — the crown of the skyline.
    const kx = cx - 1, kz = cz - 20;
    g.box(kx - 7, t3y + 10, kz - 7, kx + 7, t3y + 40, kz + 7, C.white);
    for (let yy = t3y + 10; yy <= t3y + 40; yy += 6) {
      g.box(kx - 7, yy, kz - 7, kx + 7, yy, kz + 7, C.ivory4);
    }
    // Corner pinnacles around the central tower.
    for (const sx2 of [-1, 1]) for (const sz2 of [-1, 1]) {
      const px = kx + sx2 * 8, pz = kz + sz2 * 8;
      g.box(px - 1, t3y + 10, pz - 1, px + 1, t3y + 31, pz + 1, C.ivory);
      g.pyramidRoof(px, pz, t3y + 32, 2, 7, C.blue2, C.blue3);
      g.set(px, t3y + 40, pz, C.goldLight);
    }
    // Tall stained-glass lancets and rose window on south facade.
    for (const wx of [-4, 0, 4]) {
      g.box(kx + wx, t3y + 15, kz + 7, kx + wx, t3y + 25, kz + 7, C.windowBright);
      g.box(kx + wx - 1, t3y + 15, kz + 7, kx + wx - 1, t3y + 25, kz + 7, C.ivory4);
    }
    g.box(kx - 2, t3y + 30, kz + 7, kx + 2, t3y + 34, kz + 7, C.window);
    g.set(kx, t3y + 32, kz + 7, C.windowBright);
    for (const wz of [-4, 0, 4]) {
      g.box(kx + 7, t3y + 15, kz + wz, kx + 7, t3y + 25, kz + wz, C.window);
      g.box(kx - 7, t3y + 15, kz + wz, kx - 7, t3y + 25, kz + wz, C.window);
    }
    // Cathedral spire: steep deep blue tiled roof + gold finial + grand pennant.
    const spireBase = t3y + 41;
    g.box(kx - 8, spireBase - 1, kz - 8, kx + 8, spireBase - 1, kz + 8, C.gold2);
    g.pyramidRoof(kx, kz, spireBase, 9, 26, C.blue0, C.blue1);
    g.box(kx, spireBase + 27, kz, kx, spireBase + 32, kz, C.gold);
    g.set(kx, spireBase + 33, kz, C.goldLight);
    flag(g, kx, spireBase + 31, kz, 6, C.bannerRed, 1);

    // Asymmetric flanking spires for a memorable skyline.
    tower(g, cx + 9, cz - 24, t3y + 9, 7, 27, { roofH: 17, banner: C.bannerBlue });
    tower(g, cx - 12, cz - 14, t3y + 9, 6, 22, { roofH: 14, banner: C.bannerCrimson });
    tower(g, cx + 8, cz - 13, t3y + 9, 5, 16, { roofH: 11, banner: C.bannerRed });
    tower(g, cx - 24, cz - 24, t2y + 7, 6, 20, { roofH: 12, banner: C.bannerPurple });

    // Flying buttresses & arches around the cathedral.
    for (let s = 0; s < 3; s++) {
      const yy = t3y + 12 + s * 7;
      g.box(kx - 11 - s, yy, kz - 2, kx - 8, yy + 1, kz + 2, C.ivory3);
      g.box(kx + 8, yy, kz - 2, kx + 11 + s, yy + 1, kz + 2, C.ivory3);
    }

    // --- BUSTLING TOWN below the castle ---
    const townZ0 = cz + 10, townZ1 = cz + 40, townX0 = cx - 36, townX1 = cx + 36;
    // Cobbled high street winding through town.
    for (let z = townZ0; z <= townZ1; z++) {
      const sx3 = cx + Math.round(Math.sin(z * 0.14) * 6);
      g.box(sx3 - 2, topY, z, sx3 + 2, topY, z, ((z >> 1) & 1) ? C.pave : C.sand2);
    }
    g.box(cx - 30, topY, cz + 22, cx + 28, topY, cz + 25, C.pave);
    // Houses lining lanes and market square.
    let attempts = 0;
    let placed = 0;
    while (placed < 76 && attempts < 1100) {
      attempts++;
      const hx = townX0 + Math.floor(rnd() * (townX1 - townX0 - 7));
      const hz = townZ0 + Math.floor(rnd() * (townZ1 - townZ0 - 6));
      const w = 4 + Math.floor(rnd() * 4), d = 4 + Math.floor(rnd() * 4);
      if (hx + w > townX1 || hz + d > townZ1) continue;
      if (surf.edgeAt[hz * g.sx + hx] > 0.94 || surf.edgeAt[(hz + d) * g.sx + hx + w] > 0.94) continue;
      // Check clearance.
      let clear = true;
      for (let z = hz - 1; z <= hz + d && clear; z++)
        for (let x = hx - 1; x <= hx + w; x++) {
          const c = g.get(x, topY + 1, z);
          if (c !== 0 && c !== C.grass && c !== C.grass2 && c !== C.grass3 && c !== C.pave && c !== C.sand2) { clear = false; break; }
        }
      if (!clear) continue;
      const th = surf.topAt[hz * g.sx + hx];
      if (Math.abs(th - topY) > 3) continue;
      g.box(hx, topY, hz, hx + w - 1, topY, hz + d - 1, C.pave);
      house(g, hx, topY + 1, hz, w, d, 3 + Math.floor(rnd() * 4), 0, rnd);
      placed++;
    }
    // Market square with striped awnings, fountain, lanterns.
    const mx = cx + 12, mz = cz + 24;
    g.box(mx - 7, topY, mz - 4, mx + 7, topY, mz + 4, C.pave);
    for (let k = -2; k <= 2; k += 2) {
      const ax = mx + k;
      g.box(ax - 1, topY + 1, mz - 2, ax + 1, topY + 1, mz + 2, (k === 0 ? C.bannerRed : C.bannerBlue));
      for (const cx2 of [ax - 1, ax + 1]) for (const cz2 of [mz - 2, mz + 2])
        g.box(cx2, topY + 1, cz2, cx2, topY + 3, cz2, C.wood);
      g.set(ax, topY + 2, mz, C.fruit);
    }
    for (let k = 0; k < 16; k++) {
      const lx = townX0 + Math.floor(rnd() * (townX1 - townX0));
      const lz = townZ0 + Math.floor(rnd() * (townZ1 - townZ0));
      if (g.get(lx, topY, lz) === C.grass || g.get(lx, topY, lz) === C.pave) {
        g.box(lx, topY + 1, lz, lx, topY + 3, lz, C.iron2);
        g.set(lx, topY + 4, lz, C.windowBright);
      }
    }
    // Trees & gardens in remaining green areas.
    for (let k = 0; k < 90; k++) {
      const tx = 12 + Math.floor(rnd() * (g.sx - 24));
      const tz = 12 + Math.floor(rnd() * (g.sz - 24));
      if (surf.edgeAt[tz * g.sx + tx] > 0.92) continue;
      if (g.get(tx, topY + 1, tz) !== 0 || g.get(tx, topY, tz) !== C.grass && g.get(tx, topY, tz) !== C.grass2) continue;
      if (tx > t1x0 - 3 && tx < t1x1 + 3 && tz > t1z0 - 3 && tz < t1z1 + 3) continue;
      tree(g, tx, topY + 1, tz, 4 + Math.floor(rnd() * 3), rnd() > 0.75 ? 'blossom' : 'leaf', rnd);
    }
    // Scarlet and golden deciduous splashes framing the approach to the viaduct.
    let autumn = 0;
    for (let k = 0; k < 420 && autumn < 30; k++) {
      const tx = cx + 12 + Math.floor(rnd() * 36);
      const tz = cz + 10 + Math.floor(rnd() * 36);
      if (surf.edgeAt[tz * g.sx + tx] > 0.95) continue;
      const ground = g.get(tx, topY, tz);
      if (ground !== C.grass && ground !== C.grass2 && ground !== C.grass3) continue;
      if (g.get(tx, topY + 1, tz) !== 0) continue;
      autumnTree(g, tx, topY + 1, tz, 5 + Math.floor(rnd() * 3), rnd);
      autumn++;
    }

    // --- CLOUDFALL & GLOWING HANGING GARDENS ---
    buildCloudfall(g, cx, cz, topY);
    buildHangingGardens(g, topY, 8842);

    // Mooring mast & tiny landing dock on the east edge for airships.
    g.box(cx + 42, topY - 1, cz - 14, cx + 48, topY - 1, cz - 8, C.wood2);
    g.box(cx + 45, topY, cz - 11, cx + 45, topY + 14, cz - 11, C.gold2);
    g.set(cx + 45, topY + 15, cz - 11, C.windowBright);
    flag(g, cx + 45, topY + 13, cz - 11, 4, C.bannerBlue, 1);

    return g;
  }

  // ---------------------------------------------------------------------------
  // THE SWEEPING ARCHED VIADUCT
  // ---------------------------------------------------------------------------
  function buildViaduct() {
    // From Aurelia's south-east rim (world x≈30, y≈6, z≈40) to Bellwether Isle (x≈150, z≈40).
    const sx = 104, sy = 92, sz = 14;
    const g = makeGrid(sx, sy, sz, [28, -50, 33], 1.0);
    const deckY = 56; // world y = 6
    const pierBottoms = 12; // world y = -38, plunging toward the cloud sea
    function deckAt(x) {
      const t = x / (sx - 1);
      return deckY + Math.round(Math.sin(t * Math.PI) * 5);
    }
    // Slim deck, parapets, crenellations, and lanterns.
    for (let x = 0; x < sx; x++) {
      const y = deckAt(x);
      g.box(x, y - 1, 3, x, y, 10, C.pave);
      g.box(x, y - 2, 3, x, y - 2, 10, C.ivory4);
      for (const z of [2, 11]) {
        g.set(x, y + 1, z, C.ivory);
        if (x % 4 === 0) g.set(x, y + 2, z, C.ivory2);
        if (x % 12 === 0) g.set(x, y + 3, z, C.windowBright);
      }
    }
    // Tall slender piers with flared plinths and pointed pier arches.
    const pierXs = [6, 27, 48, 69, 90];
    for (let p = 0; p < pierXs.length; p++) {
      const px = pierXs[p], py = deckAt(px);
      // Slender tapered pier with stone courses, tapering to a pointed foot.
      for (let y = pierBottoms - 6; y <= py - 2; y++) {
        const t = P.clamp((y - pierBottoms + 6) / (py - pierBottoms + 4), 0, 1);
        const rx = Math.max(0, Math.round(t * 1.6));
        const rz = Math.max(0, Math.round(t * 2.2));
        const c = (y % 9 === 0) ? C.ivory4 : ((y % 3 === 0) ? C.ivory3 : C.ivory2);
        g.box(px - rx, y, 6 - rz, px + rx, y, 7 + rz, c);
      }
      g.box(px - 2, py - 4, 3, px + 2, py - 3, 10, C.ivory4); // cornice
      // Small lancet window and warm lantern niches down the pier face.
      for (let y = py - 19; y <= py - 12; y++) {
        const w = Math.max(0, Math.round(Math.sin((y - py + 19) / 7 * Math.PI) * 0.9));
        g.box(px - w, y, 5, px + w, y, 8, 0);
      }
      for (let y = py - 28; y > pierBottoms + 6; y -= 9) g.set(px, y, 8, C.window);
      // Sweeping open arch to the next pier: thick rib + thin spandrel band only.
      if (p < pierXs.length - 1) {
        const nx2 = pierXs[p + 1];
        for (let x = px + 2; x <= nx2 - 2; x++) {
          const t = (x - px) / (nx2 - px);
          const dy = deckAt(x);
          // True arch: void rises toward midspan, spandrel is thinnest at the crown.
          const archY = Math.max(pierBottoms + 6,
            dy - 24 + Math.round(20 * Math.pow(Math.sin(t * Math.PI), 0.62)));
          for (let y = archY; y <= dy - 3; y++) {
            if (y <= archY + 2) {
              g.box(x, y, 3, x, y, 10, y === archY ? C.ivory4 : C.ivory2);
            } else {
              g.set(x, y, 3, C.ivory2); g.set(x, y, 10, C.ivory2);
              if (y >= dy - 6) { g.set(x, y, 4, C.ivory3); g.set(x, y, 9, C.ivory3); }
            }
          }
        }
      }
    }
    // Gate towers at both ends.
    tower(g, 4, 6, deckY + 1, 7, 10, { roofH: 7, windows: true });
    tower(g, sx - 5, 6, deckAt(sx - 5) + 1, 7, 10, { roofH: 7, windows: true });
    flag(g, 4, deckY + 19, 6, 4, C.bannerRed, 1);
    return g;
  }

  // ---------------------------------------------------------------------------
  // REUSABLE THEMED KINGDOM / ISLAND GENERATORS
  // ---------------------------------------------------------------------------
  function decorateCastleIsland(g, topY, seed, opt) {
    opt = opt || {};
    const rnd = P.rng(seed);
    const cx = Math.floor(g.sx / 2), cz = Math.floor(g.sz / 2);
    const n = opt.compact ? 1 : 0;
    const stone = opt.redRoof ? C.ivory2 : C.ivory;
    const roof = opt.redRoof ? C.redRoof : C.blue1;
    const wallY = topY + 1;
    const w = 15 - n * 3, d = 13 - n * 2;
    const x0 = cx - Math.floor(w / 2), z0 = cz - Math.floor(d / 2);
    g.box(x0 - 2, topY, z0 - 2, x0 + w + 1, topY, z0 + d + 1, C.pave);
    g.box(x0, wallY, z0, x0 + w, wallY + 6, z0 + d, stone);
    battlements(g, x0, z0 + d, x0 + w, z0 + d, wallY + 7, C.ivory);
    // Keep.
    const ky = wallY + 7;
    g.box(cx - 4, ky, cz - 4, cx + 4, ky + 10, cz + 4, C.white);
    g.gableRoof(cx - 5, cx + 5, cz - 5, cz + 5, ky + 11, 6, true, roof, C.gold2);
    windowsOnWall(g, cx - 4, ky + 3, cz + 4, cx + 4, ky + 8, cz + 4, 4, 'z+');
    // Four varied spires.
    tower(g, x0, z0 + d, wallY, 5, 12, { roofH: 8, roof, stone, banner: C.bannerRed });
    tower(g, x0 + w, z0 + d, wallY, 5, 10, { roofH: 7, roof, stone, banner: C.bannerBlue });
    tower(g, x0, z0, wallY, 5, 15, { roofH: 9, roof, stone });
    tower(g, x0 + w, z0, wallY, 5, 14, { roofH: 10, roof, stone });
    tower(g, cx, cz - 2, ky + 10, 4, 8, { roofH: 9, roof, banner: C.bannerGold || C.gold2 });
    flag(g, cx, ky + 27, cz - 2, 4, C.bannerCrimson, 1);
    // Village around the castle.
    for (let i = 0; i < (opt.compact ? 6 : 16); i++) {
      const hx = cx - 18 + Math.floor(rnd() * 36);
      const hz = cz - 18 + Math.floor(rnd() * 36);
      if (hx > x0 - 3 && hx < x0 + w + 3 && hz > z0 - 3 && hz < z0 + d + 3) continue;
      if (g.get(hx, topY, hz) === 0 || g.get(hx, topY + 1, hz) !== 0) continue;
      house(g, hx, topY + 1, hz, 4 + Math.floor(rnd() * 2), 4, 3 + Math.floor(rnd() * 2), 0, rnd);
    }
    for (let i = 0; i < 24; i++) {
      const tx = 5 + Math.floor(rnd() * (g.sx - 10)), tz = 5 + Math.floor(rnd() * (g.sz - 10));
      if (g.get(tx, topY, tz) === C.grass && g.get(tx, topY + 1, tz) === 0)
        tree(g, tx, topY + 1, tz, 4 + Math.floor(rnd() * 2), 'leaf', rnd);
    }
  }

  function decorateAlpine(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Jagged snowy peaks.
    for (let i = 0; i < 3; i++) {
      const px = cx + Math.round((rnd() - 0.5) * g.sx * 0.4);
      const pz = cz + Math.round((rnd() - 0.5) * g.sz * 0.4);
      const h = 14 + Math.floor(rnd() * 12);
      for (let dy = 0; dy < h; dy++) {
        const r = Math.max(0, Math.round((h - dy) * 0.48));
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) + Math.abs(dz) > r + (rnd() > 0.7 ? 1 : 0)) continue;
            const y = topY + 1 + dy;
            if (g.get(px + dx, y, pz + dz) !== 0) continue;
            let c = dy > h * 0.58 ? C.snow : (dy > h * 0.35 ? C.ice2 : C.rock3);
            if (dy < h * 0.5 && rnd() > 0.85) c = C.slate1;
            g.set(px + dx, y, pz + dz, c);
          }
      }
    }
    // Mountain chapel & pine forest.
    const chx = cx + Math.floor(g.sx * 0.24), chz = cz + Math.floor(g.sz * 0.12);
    g.box(chx - 2, topY + 1, chz - 3, chx + 2, topY + 5, chz + 3, C.ivory);
    g.gableRoof(chx - 3, chx + 3, chz - 4, chz + 4, topY + 6, 5, true, C.blue1, C.gold2);
    g.set(chx, topY + 3, chz + 3, C.windowBright);
    tower(g, chx, chz - 3, topY + 6, 3, 6, { roofH: 5, windows: false });
    for (let i = 0; i < 60; i++) {
      const tx = 4 + Math.floor(rnd() * (g.sx - 8)), tz = 4 + Math.floor(rnd() * (g.sz - 8));
      if (g.get(tx, topY, tz) === C.grass && g.get(tx, topY + 1, tz) === 0)
        pine(g, tx, topY + 1, tz, 5 + Math.floor(rnd() * 5), rnd);
    }
    // Glacial waterfall.
    for (let dy = 0; dy < 22; dy++)
      g.box(cx + 2, topY - dy, cz + Math.floor(g.sz * 0.35), cx + 3, topY - dy, cz + Math.floor(g.sz * 0.35) + 1,
            dy > 15 ? C.foam : C.water3);
  }

  function decorateOrchard(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Terraced orchard rows.
    for (let z = 6; z < g.sz - 6; z += 5) {
      for (let x = 6; x < g.sx - 6; x += 5) {
        if (g.get(x, topY, z) === 0 || g.get(x, topY + 1, z) !== 0) continue;
        if (rnd() > 0.22) tree(g, x, topY + 1, z, 4 + Math.floor(rnd() * 2), rnd() > 0.5 ? 'orchard' : 'blossom', rnd);
      }
    }
    // Half-timbered farmstead & windmill tower (sails are a separate animated mesh).
    house(g, cx - 4, topY + 1, cz - 3, 7, 6, 5, 0, rnd, { roof: C.redRoof });
    house(g, cx + 6, topY + 1, cz - 2, 5, 5, 4, 0, rnd);
    g.box(cx - 12, topY + 1, cz + 5, cx - 8, topY + 12, cz + 9, C.ivory2);
    g.pyramidRoof(cx - 10, cz + 7, topY + 13, 3, 4, C.blue1, C.blue2);
    g.set(cx - 10, topY + 9, cz + 9, C.window);
    // Stone fences and hay bales.
    for (let x = cx + 3; x < cx + 15; x++) g.set(x, topY + 1, cz + 12, C.stoneLight);
    for (let i = 0; i < 5; i++) g.box(cx + 4 + i * 2, topY + 1, cz + 10, cx + 5 + i * 2, topY + 2, cz + 11, C.gold);
  }

  function decorateHarbor(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Inner basin filled with water and stone docks.
    const bz = cz + Math.floor(g.sz * 0.18);
    g.box(cx - 12, topY - 2, bz - 8, cx + 12, topY, bz + 8, C.water2);
    for (let x = cx - 12; x <= cx + 12; x++) {
      g.set(x, topY, bz - 9, C.pave);
      g.set(x, topY, bz + 9, C.pave);
      if (x % 6 === 0) { g.box(x, topY + 1, bz - 9, x, topY + 3, bz - 9, C.wood); g.set(x, topY + 4, bz - 9, C.windowBright); }
    }
    // Lighthouse on the point.
    const lx = cx + Math.floor(g.sx * 0.28), lz = cz - Math.floor(g.sz * 0.2);
    g.box(lx - 2, topY + 1, lz - 2, lx + 2, topY + 14, lz + 2, C.ivory);
    for (let y = topY + 2; y < topY + 14; y += 4) g.box(lx - 2, y, lz - 2, lx + 2, y, lz + 2, C.redRoof);
    g.box(lx - 2, topY + 15, lz - 2, lx + 2, topY + 17, lz + 2, C.windowBright);
    g.pyramidRoof(lx, lz, topY + 18, 3, 4, C.redRoof, C.redRoof2);
    // warehouses and airship mooring tower.
    for (let i = 0; i < 8; i++) {
      const hx = cx - 16 + Math.floor(rnd() * 32), hz = cz - 16 + Math.floor(rnd() * 16);
      if (g.get(hx, topY, hz) === 0 || g.get(hx, topY + 1, hz) !== 0) continue;
      house(g, hx, topY + 1, hz, 5, 5, 4, 0, rnd, { roof: C.tealRoof });
    }
    tower(g, cx - 12, cz + 4, topY + 1, 5, 16, { roofH: 7, banner: C.bannerBlue });
  }

  function decorateObservatory(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Ruined circular colonnade with broken dome.
    const r = 8;
    for (let a = 0; a < 16; a++) {
      if (a === 3 || a === 4 || a === 10 || a === 11) continue; // collapsed sections
      const th = a / 16 * Math.PI * 2;
      const x = Math.round(cx + Math.cos(th) * r), z = Math.round(cz + Math.sin(th) * r);
      const h = 7 + (a % 3 === 0 ? 3 : 0) - (rnd() > 0.75 ? 3 : 0);
      g.box(x, topY + 1, z, x, topY + h, z, C.ivory3);
      g.set(x, topY + h + 1, z, C.ivory2);
    }
    g.box(cx - 3, topY + 1, cz - 3, cx + 3, topY + 6, cz + 3, C.ivory2);
    // Tilted giant brass telescope tube pointing at the heavens.
    for (let t = 0; t < 16; t++) {
      const x = cx + Math.round(t * 0.7), y = topY + 8 + Math.round(t * 0.85), z = cz - Math.round(t * 0.25);
      const rr = t > 11 ? 2 : 1;
      g.box(x - rr, y - rr, z - rr, x + rr, y + rr, z + rr, t % 4 === 0 ? C.gold : C.gold2);
      if (t === 15) g.box(x - 2, y - 2, z - 2, x + 2, y + 2, z + 2, C.windowBright);
    }
    // Broken dome ribs & floating stone fragments.
    for (let a = 0; a < 9; a++) {
      const th = a / 9 * Math.PI * 2;
      for (let k = 0; k < 6; k++) {
        const rr = r - k * 0.8, yy = topY + 9 + k * 2;
        const x = Math.round(cx + Math.cos(th) * rr), z = Math.round(cz + Math.sin(th) * rr);
        if (a === 2 || a === 3) continue;
        g.set(x, yy, z, k > 3 ? C.gold2 : C.ivory);
      }
    }
    for (let i = 0; i < 14; i++) {
      const x = cx + Math.round((rnd() - 0.5) * g.sx * 0.8);
      const z = cz + Math.round((rnd() - 0.5) * g.sz * 0.8);
      const y = topY + 8 + Math.floor(rnd() * 14);
      g.box(x, y, z, x + 1 + (rnd() > 0.6 ? 1 : 0), y + 1, z + 1, C.ivory3);
    }
    // Aether crystals in the rubble.
    for (let i = 0; i < 10; i++) {
      const x = cx + Math.round((rnd() - 0.5) * 14), z = cz + Math.round((rnd() - 0.5) * 14);
      g.box(x, topY + 1, z, x, topY + 2 + Math.floor(rnd() * 3), z, C.aether2);
    }
  }

  function decorateEmberforge(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Basalt citadel, forges and glowing lava vents.
    g.box(cx - 9, topY + 1, cz - 8, cx + 9, topY + 9, cz + 8, C.ironDark);
    g.box(cx - 6, topY + 10, cz - 5, cx + 6, topY + 14, cz + 5, C.iron2);
    g.pyramidRoof(cx, cz, topY + 15, 7, 7, C.redRoof2, C.ironDark);
    for (let i = 0; i < 6; i++) {
      const sx2 = cx - 10 + i * 4, sz2 = cz + 8 + (i % 2) * 2;
      g.box(sx2, topY + 1, sz2, sx2 + 1, topY + 12 + Math.floor(rnd() * 6), sz2 + 1, C.iron);
      g.box(sx2, topY + 12, sz2, sx2 + 1, topY + 13, sz2 + 1, C.window2);
    }
    for (let i = 0; i < 14; i++) {
      const x = 4 + Math.floor(rnd() * (g.sx - 8)), z = 4 + Math.floor(rnd() * (g.sz - 8));
      if (g.get(x, topY, z) !== 0) {
        g.set(x, topY, z, rnd() > 0.45 ? C.window2 : C.copper);
        g.set(x, topY + 1, z, C.window);
      }
    }
    flag(g, cx, topY + 22, cz, 5, C.bannerCrimson, 1);
  }

  function decorateRuins(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Broken arches and standing stones.
    for (let a = 0; a < 8; a++) {
      const x = cx + Math.round((rnd() - 0.5) * g.sx * 0.55);
      const z = cz + Math.round((rnd() - 0.5) * g.sz * 0.55);
      const h = 3 + Math.floor(rnd() * 7);
      g.box(x, topY + 1, z, x, topY + h, z, C.ivory3);
      if (rnd() > 0.5) g.box(x + 1, topY + h, z, x + 3, topY + h, z, C.ivory2);
      g.set(x, topY + h + 1, z, C.moss || C.grass3);
    }
    for (let i = 0; i < 10; i++) {
      const x = 5 + Math.floor(rnd() * (g.sx - 10)), z = 5 + Math.floor(rnd() * (g.sz - 10));
      if (g.get(x, topY, z) === C.grass) tree(g, x, topY + 1, z, 4 + Math.floor(rnd() * 2), 'blossom', rnd);
    }
  }

  function decorateGarden(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Formal sky garden: hedges, flower beds, marble gazebo, reflecting pool.
    g.box(cx - 7, topY, cz - 5, cx + 7, topY, cz + 5, C.water2);
    g.box(cx - 8, topY + 1, cz - 6, cx + 8, topY + 1, cz - 6, C.ivory3);
    g.box(cx - 8, topY + 1, cz + 6, cx + 8, topY + 1, cz + 6, C.ivory3);
    for (const px of [cx - 8, cx + 8]) for (const pz of [cz - 6, cz + 6]) {
      g.box(px, topY + 2, pz, px, topY + 6, pz, C.ivory);
      g.set(px, topY + 7, pz, C.gold);
    }
    g.box(cx - 8, topY + 7, cz - 6, cx + 8, topY + 7, cz + 6, C.blue1);
    g.pyramidRoof(cx, cz, topY + 8, 9, 5, C.blue0, C.blue2);
    for (let i = 0; i < 45; i++) {
      const x = 4 + Math.floor(rnd() * (g.sx - 8)), z = 4 + Math.floor(rnd() * (g.sz - 8));
      if (g.get(x, topY, z) === C.grass && g.get(x, topY + 1, z) === 0)
        g.set(x, topY + 1, z, rnd() > 0.5 ? C.flowerPink : C.flowerGold);
    }
  }

  function decorateUnderworld(g, topY, opt) {
    const rnd = P.rng(opt.seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // An inverted crystal cathedral: hollow arches, hanging lantern spires and bell rings.
    const depth = Math.min(34, Math.max(22, opt.depth || 26));
    for (let dy = 1; dy <= depth; dy++) {
      const y = topY - dy;
      const r = Math.round(11 * (1 - dy / (depth + 6)));
      // Four glowing corner buttresses.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const bx = cx + sx * r, bz = cz + sz * r;
        g.box(bx - 1, y, bz - 1, bx + 1, y, bz + 1, dy % 5 === 0 ? C.aetherGold : C.aetherDeep);
      }
      // Pointed arches spanning between buttresses.
      if (dy < depth - 4) {
        const arch = Math.round(Math.sin(dy / depth * Math.PI) * 3);
        for (let t = -r; t <= r; t++) {
          if (Math.abs(t) < arch) continue;
          g.set(cx + t, y, cz - r, C.aether);
          g.set(cx + t, y, cz + r, C.aether);
          g.set(cx - r, y, cz + t, C.aether);
          g.set(cx + r, y, cz + t, C.aether);
        }
      }
    }
    // Central hanging lantern spire with stacked glowing tiers.
    g.box(cx - 3, topY - depth + 4, cz - 3, cx + 3, topY - 1, cz + 3, C.aetherDeep);
    for (let dy = 2; dy <= depth - 2; dy += 4)
      g.box(cx - 3, topY - dy, cz - 3, cx + 3, topY - dy, cz + 3, C.aether2);
    g.invertedRoof(cx, cz, topY - depth, 4, 14, C.aether, C.aetherGold);
    g.set(cx, topY - depth - 15, cz, C.aetherGold);
    // Six slender inverted crystal spires around the nave.
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * 15), z = Math.round(cz + Math.sin(a) * 15);
      const h = 12 + Math.floor(rnd() * 10);
      g.box(x, topY - h, z, x, topY - 1, z, C.aetherDeep);
      g.invertedRoof(x, z, topY - h, 2, 7, i % 2 ? C.aetherViolet : C.aether2, C.aether);
      g.set(x, topY - h - 8, z, C.aetherGold);
    }
    // Floating bell rings suspended below the cathedral.
    for (const ry of [topY - depth - 22, topY - depth - 30]) {
      for (let a = 0; a < 16; a++) {
        const th = a / 16 * Math.PI * 2;
        const x = Math.round(cx + Math.cos(th) * 7), z = Math.round(cz + Math.sin(th) * 7);
        g.set(x, ry + Math.round(Math.sin(th * 2) * 1.5), z, a % 4 === 0 ? C.aetherGold : C.aether2);
      }
    }
    // Rune ring on the upper platform and a slender beacon rising toward the cloud sea.
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * 13), z = Math.round(cz + Math.sin(a) * 13);
      g.box(x, topY + 1, z, x, topY + 3, z, C.aetherDeep);
      g.set(x, topY + 4, z, C.aetherGold);
    }
    for (let y = topY + 1; y <= topY + 22; y += 2)
      g.set(cx, y, cz, (y % 6 === 1) ? C.aetherGold : C.aether);
    for (let i = 0; i < 24; i++) {
      const x = 4 + Math.floor(rnd() * (g.sx - 8)), z = 4 + Math.floor(rnd() * (g.sz - 8));
      g.set(x, topY, z, rnd() > 0.4 ? C.aether : C.aetherViolet);
    }
  }

  // ---------------------------------------------------------------------------
  // GRAND KINGDOM #1: Cloudspire Citadel (alpine, red & brass) + watchtower + rope bridge
  // ---------------------------------------------------------------------------
  function snowCrag(g, cx, cz, y0, half, height, seed) {
    const rnd = P.rng(seed);
    const ax = cx + Math.round((rnd() - 0.5) * half * 0.8);
    const az = cz + Math.round((rnd() - 0.5) * half * 0.8);
    for (let dy = 0; dy <= height; dy++) {
      const t = dy / height;
      const r = Math.max(0, Math.round(half * Math.pow(1 - t, 0.72) + (P.hash01(dy, seed, 7, 3) - 0.5) * 1.3));
      const px = Math.round(P.mix(cx, ax, t)), pz = Math.round(P.mix(cz, az, t));
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dz) > r + (rnd() > 0.75 ? 1 : 0)) continue;
          let c = dy > height * 0.72 ? C.snow : (dy > height * 0.45 ? C.ice : C.rock3);
          if (dy < height * 0.5 && rnd() > 0.82) c = C.slate2;
          g.set(px + dx, y0 + dy, pz + dz, c);
        }
    }
  }

  function buildAlpineCitadel() {
    // Main citadel island at world (-46, 56, -186).
    const g = makeGrid(88, 170, 88, [-90, -42, -230], 1.0);
    const cx = 44, cz = 44, topY = 98; // world y = 56 at grid y = 98
    const rnd = P.rng(7701);
    const surf = sculptIsland(g, {
      cx, cz, topY, radius: 31, depth: 46, seed: 771, rough: 0.28,
      rockA: C.rock3, rockB: C.slate1, grass: C.snow, dirt: C.rock4,
      seamColor: C.ice3, seamColor2: C.copper, caves: 4, roots: 8,
      topHeight: (x, z, d) => Math.round((P.fbm2(x * 0.12, z * 0.12, 771, 3) - 0.5) * 5 + Math.max(0, d - 0.68) * -3)
    });
    // Flatten the stepped citadel terraces.
    for (let z = cz - 24; z <= cz + 22; z++)
      for (let x = cx - 23; x <= cx + 23; x++) {
        if (Math.hypot(x - cx, z - cz) > 23) continue;
        g.box(x, topY + 1, z, x, topY + 58, z, 0);
        g.set(x, topY, z, ((x >> 1) + (z >> 1)) & 1 ? C.snow : C.ice);
      }
    // Irregular snow crags around the rim and behind the keep.
    const crags = [
      [cx - 24, cz - 14, 9, 30], [cx + 20, cz - 20, 8, 34], [cx - 6, cz - 26, 8, 27],
      [cx + 25, cz + 6, 7, 22], [cx - 26, cz + 12, 7, 21], [cx + 8, cz + 23, 6, 18],
      [cx - 15, cz + 24, 5, 17]
    ];
    for (let i = 0; i < crags.length; i++)
      snowCrag(g, crags[i][0], crags[i][1], topY + 1, crags[i][2], crags[i][3], 8100 + i * 19);

    // Stepped curtain walls: deep red coping, brass bands, ivory stone.
    function curtain(x0, z0, x1, z1, y, h, gate) {
      g.box(x0, y, z0, x1, y + h - 1, z0, C.ivory3);
      g.box(x0, y, z1, x1, y + h - 1, z1, C.ivory3);
      g.box(x0, y, z0, x0, y + h - 1, z1, C.ivory2);
      g.box(x1, y, z0, x1, y + h - 1, z1, C.ivory2);
      for (let yy = y + 2; yy < y + h; yy += 4) {
        g.box(x0, yy, z0, x1, yy, z0, C.bronze);
        g.box(x0, yy, z1, x1, yy, z1, C.bronze);
      }
      g.box(x0 - 1, y + h, z0 - 1, x1 + 1, y + h, z0 - 1, C.redRoof2);
      g.box(x0 - 1, y + h, z1 + 1, x1 + 1, y + h, z1 + 1, C.redRoof2);
      battlements(g, x0 - 1, z1 + 1, x1 + 1, z1 + 1, y + h + 1, C.ivory4);
      windowsOnWall(g, x0, y + 2, z1, x1, y + h - 2, z1, 5, 'z+');
      if (gate) {
        const gx = Math.round((x0 + x1) / 2);
        g.carveArchZ(z1 - 2, z1 + 2, y, gx - 3, gx + 3, 3, 6);
        g.box(gx - 3, y + 7, z1 + 1, gx + 3, y + 9, z1 + 2, C.redRoof);
      }
    }
    // Lower bailey.
    const l0 = topY + 1;
    curtain(cx - 20, cz - 18, cx + 18, cz + 12, l0, 8, true);
    for (const [tx, tz, h, rh] of [
      [cx - 20, cz + 12, 15, 9], [cx + 18, cz + 12, 17, 10],
      [cx - 20, cz - 18, 20, 12], [cx + 18, cz - 18, 21, 12]
    ]) {
      tower(g, tx, tz, l0, 7, h, { roof: C.redRoof, roofH: rh, stone: C.ivory2, banner: C.bannerCrimson });
      g.box(tx - 4, l0 + h + 2, tz - 4, tx + 4, l0 + h + 2, tz + 4, C.gold2);
    }
    // Mid terrace with red-roofed great hall.
    const m0 = topY + 10;
    g.box(cx - 14, l0 + 9, cz - 13, cx + 11, l0 + 9, cz + 5, C.pave);
    curtain(cx - 14, cz - 13, cx + 11, cz + 5, m0, 7, true);
    g.box(cx - 11, m0 + 8, cz - 11, cx - 1, m0 + 17, cz + 1, C.ivory);
    g.gableRoof(cx - 12, cx, cz - 12, cz + 2, m0 + 18, 8, true, C.redRoof, C.gold);
    windowsOnWall(g, cx - 11, m0 + 10, cz + 1, cx - 1, m0 + 15, cz + 1, 4, 'z+');
    for (const tx of [cx - 14, cx + 11])
      tower(g, tx, cz + 5, m0, 6, 15, { roof: C.plumRoof, roofH: 9, banner: C.bannerRed });
    // Upper keep with steep red roof, brass cupola & towering beacon flame.
    const u0 = topY + 19;
    g.box(cx - 7, m0 + 8, cz - 10, cx + 4, m0 + 8, cz + 1, C.pave);
    g.box(cx - 6, u0, cz - 9, cx + 3, u0 + 22, cz, C.white);
    for (let yy = u0; yy <= u0 + 22; yy += 5) g.box(cx - 6, yy, cz - 9, cx + 3, yy, cz, C.gold2);
    g.gableRoof(cx - 7, cx + 4, cz - 10, cz + 1, u0 + 23, 11, true, C.redRoof2, C.gold);
    g.box(cx - 1, u0 + 36, cz - 5, cx - 1, u0 + 41, cz - 5, C.bronze);
    g.box(cx - 2, u0 + 42, cz - 6, cx, u0 + 44, cz - 4, C.windowBright);
    g.set(cx - 1, u0 + 45, cz - 5, C.goldLight);
    flag(g, cx - 1, u0 + 44, cz - 5, 5, C.bannerCrimson, 1);
    // Beacon on the highest north-east snow crag.
    const bx = crags[1][0], bz = crags[1][1], by = topY + 1 + crags[1][3];
    g.box(bx - 2, by - 2, bz - 2, bx + 2, by + 5, bz + 2, C.iron2);
    g.box(bx - 3, by + 6, bz - 3, bx + 3, by + 7, bz + 3, C.gold2);
    g.box(bx - 2, by + 8, bz - 2, bx + 2, by + 10, bz + 2, C.windowBright);
    g.box(bx - 3, by + 11, bz - 3, bx + 3, by + 12, bz + 3, C.redRoof2);
    // Twisting switchback approach up the south face.
    const legs = [
      [[cx + 22, cz + 22, l0], [cx - 6, cz + 22, l0 + 6]],
      [[cx - 6, cz + 22, l0 + 6], [cx - 6, cz + 16, l0 + 10]],
      [[cx - 6, cz + 16, l0 + 10], [cx - 22, cz + 16, l0 + 15]],
      [[cx - 22, cz + 16, l0 + 15], [cx - 22, cz + 2, l0 + 20]]
    ];
    for (const leg of legs) {
      const a = leg[0], b = leg[1];
      const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[2] - a[2]));
      for (let s = 0; s <= steps; s++) {
        const t = s / Math.max(1, steps);
        const x = Math.round(P.mix(a[0], b[0], t));
        const z = Math.round(P.mix(a[2], b[2], t));
        const y = Math.round(P.mix(a[1] + 1, b[1] + 1, t));
        g.box(x - 1, y, z - 1, x + 1, y, z + 1, (s & 1) ? C.pave : C.sand2);
        g.set(x - 2, y + 1, z - 2, C.ivory4); g.set(x + 2, y + 1, z + 2, C.ivory4);
        if (s % 6 === 0) g.set(x + 2, y + 2, z + 2, C.windowBright);
      }
    }
    // Sheltered chalets & firs tucked between the crags.
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2, r = 19 + rnd() * 9;
      const hx = Math.round(cx + Math.cos(a) * r), hz = Math.round(cz + Math.sin(a) * r);
      if (!g.inside(hx, topY + 2, hz) || g.get(hx, topY + 1, hz) !== 0) continue;
      const w = 4 + Math.floor(rnd() * 3), d = 4 + Math.floor(rnd() * 2);
      g.box(hx, topY + 1, hz, hx + w, topY + 1, hz + d, C.stoneLight);
      house(g, hx, topY + 2, hz, w, d, 3 + Math.floor(rnd() * 2), 0, rnd,
            { wall: C.ivory3, trim: C.woodDark, roof: rnd() > 0.5 ? C.redRoof2 : C.redRoof });
    }
    for (let i = 0; i < 75; i++) {
      const a = rnd() * Math.PI * 2, r = 16 + rnd() * 14;
      const tx = Math.round(cx + Math.cos(a) * r), tz = Math.round(cz + Math.sin(a) * r);
      if (!g.inside(tx, topY + 1, tz) || g.get(tx, topY + 1, tz) !== 0 || g.get(tx, topY, tz) !== C.snow) continue;
      pine(g, tx, topY + 1, tz, 5 + Math.floor(rnd() * 5), rnd);
    }

    // Neighboring watchtower crag at world (26, 48, -206).
    const wg = makeGrid(26, 94, 26, [13, 4, -219], 1.0);
    const wx = 13, wz = 13, wy = 44;
    sculptIsland(wg, {
      cx: wx, cz: wz, topY: wy, radius: 9, depth: 26, seed: 772, rough: 0.3,
      rockA: C.rock3, rockB: C.slate1, grass: C.snow, dirt: C.rock4,
      seamColor: C.ice3, seamColor2: C.copper, caves: 1, roots: 3
    });
    wg.box(wx - 6, wy, wz - 6, wx + 6, wy, wz + 6, C.snow);
    tower(wg, wx, wz, wy + 1, 7, 24, { roof: C.redRoof, roofH: 10, stone: C.ivory2, banner: C.bannerCrimson });
    wg.box(wx - 4, wy + 12, wz - 4, wx + 4, wy + 13, wz + 4, C.gold2); // landing balcony
    flag(wg, wx, wy + 38, wz, 4, C.bannerRed, 1);

    // Suspended rope bridge between the citadel rim and the watchtower.
    const bg = makeGrid(44, 28, 28, [-20, 46, -214], 1.0);
    for (let x = 5; x <= 40; x++) {
      const t = (x - 5) / 35;
      const z = Math.round(P.mix(28, 10, t));
      const y = Math.round(P.mix(16, 14, t) - Math.sin(t * Math.PI) * 5);
      bg.box(x, y, z - 1, x, y, z + 1, (x & 1) ? C.plank : C.wood2);
      if (x % 5 === 0 || x === 5 || x === 40) {
        for (const rz of [z - 2, z + 2]) {
          bg.box(x, y, rz, x, y + 2, rz, C.woodDark);
          bg.set(x, y + 3, rz, (x % 10 === 0) ? C.windowBright : C.wood);
        }
      }
      bg.set(x, y + 2, z - 2, C.wood);
      bg.set(x, y + 2, z + 2, C.wood);
    }
    return [
      { grid: g, name: 'Cloudspire Citadel', shadows: true },
      { grid: wg, name: 'Citadel Watchtower', shadows: true },
      { grid: bg, name: 'Citadel Rope Bridge', shadows: false }
    ];
  }

  // ---------------------------------------------------------------------------
  // GRAND KINGDOM #2: The Verdant Port (copper domes, piers, cranes, docked airship)
  // ---------------------------------------------------------------------------
  function copperDome(g, cx, cz, y0, half, height) {
    for (let dy = 0; dy <= height; dy++) {
      const t = dy / height;
      const r = Math.max(0, Math.round(half * Math.sqrt(Math.max(0, 1 - t * t))));
      const col = (dy % 3 === 0) ? C.gold2 : ((dy % 2 === 0) ? C.jade2 : C.copper);
      g.box(cx - r, y0 + dy, cz - r, cx + r, y0 + dy, cz + r, col);
      if (r > 0) {
        g.set(cx - r, y0 + dy, cz, C.gold);
        g.set(cx + r, y0 + dy, cz, C.gold);
        g.set(cx, y0 + dy, cz - r, C.gold);
        g.set(cx, y0 + dy, cz + r, C.gold);
      }
    }
    g.box(cx, y0 + height + 1, cz, cx, y0 + height + 3, cz, C.gold);
    g.set(cx, y0 + height + 4, cz, C.goldLight);
  }

  function dockedAirship(g, x, y, z) {
    // Moored striped vessel, bow along +X, ~19x8x7 voxels.
    for (let dx = -9; dx <= 9; dx++) {
      const u = dx / 9.5, r = Math.sqrt(Math.max(0, 1 - u * u));
      const ry = Math.max(0, Math.round(r * 3.4)), rz = Math.max(0, Math.round(r * 3.4));
      for (let dz = -rz; dz <= rz; dz++)
        for (let dy = -ry; dy <= ry; dy++) {
          if ((dz * dz) / Math.max(1, rz * rz) + (dy * dy) / Math.max(1, ry * ry) > 1.05) continue;
          let c = ((dx >> 1) & 1) ? C.jade2 : C.sail;
          if (dy > ry - 1) c = C.white;
          if (dx % 5 === 0 && Math.abs(dy) <= 1) c = C.gold;
          g.set(x + dx, y + dy, z + dz, c);
        }
    }
    g.box(x - 5, y - 5, z - 2, x + 4, y - 4, z + 2, C.ivory2);
    g.box(x - 6, y - 4, z - 2, x + 5, y - 4, z + 2, C.redRoof);
    for (let dx = -4; dx <= 3; dx += 2) {
      g.set(x + dx, y - 5, z + 2, C.windowBright);
      g.set(x + dx, y - 5, z - 2, C.windowBright);
    }
    // Tail fins and mooring lines to the pier below.
    for (let dx = 7; dx <= 9; dx++) {
      g.set(x + dx, y + 3, z, C.copper); g.set(x + dx, y - 4, z, C.copper);
      g.set(x + dx, y, z + 3, C.jade); g.set(x + dx, y, z - 3, C.jade);
    }
    for (const mx of [x - 3, x + 3]) {
      for (let dy = y - 6; dy > y - 14; dy--) g.set(mx, dy, z + 2, C.woodDark);
    }
    flag(g, x - 7, y + 2, z, 4, C.bannerBlue, -1);
  }

  function decorateVerdantPort(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Sheltered emerald harbor basin & stone quays.
    g.box(cx - 15, topY - 2, cz + 5, cx + 13, topY, cz + 19, C.water2);
    for (let x = cx - 15; x <= cx + 13; x++) {
      g.set(x, topY, cz + 4, C.pave);
      if (x % 4 === 0) g.set(x, topY + 1, cz + 4, C.woodDark);
    }
    for (let z = cz + 5; z <= cz + 19; z++) {
      g.set(cx - 16, topY, z, C.pave); g.set(cx + 14, topY, z, C.pave);
    }
    // Three long timber boarding piers reaching out over open sky.
    for (const px of [cx - 10, cx, cx + 10]) {
      for (let z = cz + 18; z <= cz + 31; z++) {
        g.box(px - 1, topY + 1, z, px + 1, topY + 1, z, (z & 1) ? C.plank : C.wood2);
        if ((z - cz) % 5 === 0) {
          g.box(px - 1, topY - 9, z, px - 1, topY, z, C.woodDark);
          g.box(px + 1, topY - 9, z, px + 1, topY, z, C.woodDark);
          g.set(px - 1, topY + 3, z, C.iron2); g.set(px - 1, topY + 4, z, C.windowBright);
          g.set(px + 1, topY + 3, z, C.iron2); g.set(px + 1, topY + 4, z, C.windowBright);
        }
      }
      g.box(px - 2, topY + 2, cz + 31, px + 2, topY + 2, cz + 31, C.wood);
    }
    // Harbor cranes with angled booms, counterweights and hanging cargo.
    for (const [crx, crz, dir] of [[cx - 14, cz + 14, 1], [cx + 13, cz + 16, -1]]) {
      g.box(crx, topY + 1, crz, crx, topY + 15, crz, C.woodDark);
      g.box(crx - 1, topY + 14, crz, crx + 1, topY + 15, crz, C.gold2);
      for (let k = 1; k <= 10; k++) {
        g.set(crx + dir * k, topY + 15 + Math.round(k * 0.35), crz, C.wood2);
        if (k % 3 === 0) g.set(crx + dir * k, topY + 16 + Math.round(k * 0.35), crz, C.wood);
      }
      g.box(crx - dir * 3, topY + 11, crz, crx - dir * 2, topY + 13, crz, C.stoneLight);
      g.box(crx + dir * 9, topY + 7, crz, crx + dir * 9, topY + 17, crz, C.iron);
      g.box(crx + dir * 8, topY + 6, crz - 1, crx + dir * 10, topY + 8, crz + 1, C.gold);
    }
    // Copper-domed customs hall, warehouses and gate cupola.
    g.box(cx - 15, topY + 1, cz - 12, cx - 5, topY + 8, cz - 2, C.ivory2);
    copperDome(g, cx - 10, cz - 7, topY + 9, 5, 6);
    windowsOnWall(g, cx - 15, topY + 3, cz - 2, cx - 5, topY + 7, cz - 2, 4, 'z+');
    for (const [dx, dz, s, h] of [[cx + 9, cz - 12, 4, 5], [cx + 15, cz + 1, 3, 4]]) {
      g.box(dx - s, topY + 1, dz - s, dx + s, topY + 6, dz + s, C.ivory3);
      copperDome(g, dx, dz, topY + 7, s, h);
      g.set(dx, topY + 3, dz + s, C.windowBright);
    }
    g.box(cx - 17, topY + 1, cz + 1, cx - 13, topY + 12, cz + 5, C.sand2);
    copperDome(g, cx - 15, cz + 3, topY + 13, 3, 4);
    // Bright market stalls along the quay.
    for (let i = 0; i < 10; i++) {
      const sx = cx - 12 + i * 3;
      const awning = [C.bannerRed, C.bannerBlue, C.flowerGold, C.ivory, C.bannerCrimson][i % 5];
      g.box(sx, topY + 1, cz + 1, sx + 2, topY + 2, cz + 3, C.wood);
      g.box(sx, topY + 4, cz, sx + 2, topY + 4, cz + 4, awning);
      g.set(sx + 1, topY + 3, cz + 4, (i % 2) ? C.fruit : C.flowerPink);
      g.set(sx + 1, topY + 5, cz + 2, (i % 3 === 0) ? C.bannerRed : C.ivory);
      for (const px of [sx, sx + 2]) g.box(px, topY + 1, cz, px, topY + 3, cz, C.woodDark);
    }
    // A docked airship moored above the central boarding pier.
    dockedAirship(g, cx + 4, topY + 16, cz + 25);
    // Flourishing green terraces, orchards, flowers and cypresses.
    for (let i = 0; i < 44; i++) {
      const tx = 5 + Math.floor(rnd() * (g.sx - 10)), tz = 5 + Math.floor(rnd() * (cz - 2));
      if (g.get(tx, topY, tz) !== C.grass && g.get(tx, topY, tz) !== C.grass2) continue;
      if (g.get(tx, topY + 1, tz) !== 0) continue;
      tree(g, tx, topY + 1, tz, 4 + Math.floor(rnd() * 3),
           rnd() > 0.55 ? 'orchard' : (rnd() > 0.5 ? 'blossom' : 'leaf'), rnd);
    }
    for (let i = 0; i < 40; i++) {
      const fx = 5 + Math.floor(rnd() * (g.sx - 10)), fz = 5 + Math.floor(rnd() * (g.sz - 10));
      if (g.get(fx, topY, fz) === C.grass && g.get(fx, topY + 1, fz) === 0)
        g.set(fx, topY + 1, fz, rnd() > 0.5 ? C.flowerPink : C.flowerGold);
    }
  }

  function decorateLighthouse(g, topY, seed) {
    const rnd = P.rng(seed);
    const cx = g.sx >> 1, cz = g.sz >> 1;
    // Tall red-and-ivory banded lighthouse with a golden lantern room.
    for (let dy = 0; dy <= 22; dy++) {
      const r = Math.max(1, Math.round(3.6 - dy * 0.09));
      const c = (Math.floor(dy / 4) & 1) ? C.redRoof : C.ivory;
      g.box(cx - r, topY + 1 + dy, cz - r, cx + r, topY + 1 + dy, cz + r, c);
      if (dy % 4 === 1) g.set(cx + r, topY + 1 + dy, cz, C.window);
      if (dy % 5 === 2) g.set(cx - r, topY + 1 + dy, cz, C.window2);
    }
    g.box(cx - 4, topY + 24, cz - 4, cx + 4, topY + 25, cz + 4, C.gold2);
    g.box(cx - 2, topY + 26, cz - 2, cx + 2, topY + 29, cz + 2, C.windowBright);
    g.pyramidRoof(cx, cz, topY + 30, 3, 5, C.redRoof2, C.gold);
    flag(g, cx, topY + 36, cz, 4, C.bannerRed, 1);
    // Keeper's cottage and a windblown pine.
    house(g, cx - 10, topY + 1, cz + 4, 5, 4, 4, 0, rnd, { roof: C.blue1 });
    pine(g, cx + 8, topY + 1, cz - 5, 6, rnd);
  }

  // Scarlet & golden deciduous tree for the bridge approach and town edges.
  function autumnTree(g, x, y, z, size, rnd) {
    const h = size || 5 + Math.floor(rnd() * 3);
    g.box(x, y, z, x, y + h - 2, z, C.wood);
    const primary = rnd() > 0.48 ? C.scarlet : C.goldLeaf;
    const secondary = primary === C.scarlet ? C.goldLeaf : C.fruit2;
    const r = Math.max(2, Math.round(h * 0.44));
    for (let dy = -1; dy <= 2; dy++) {
      const rr = Math.max(0, r - Math.abs(dy - 0.5) * 0.8);
      for (let dz = -Math.ceil(rr); dz <= Math.ceil(rr); dz++)
        for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
          if (dx * dx + dz * dz > rr * rr + 0.5) continue;
          const c = rnd() > 0.84 ? C.bannerCrimson : (rnd() > 0.68 ? secondary : primary);
          g.set(x + dx, y + h - 2 + dy, z + dz, c);
        }
    }
  }

  // Sculpted cumulus bank with a warm sunlit crown and cool shadowed underside.
  function buildCloudBank(seed, radius, thickness, scale) {
    const r = Math.round(radius), h = Math.round(thickness);
    const sx = r * 2 + 6, sy = h + 9, sz = sx;
    const g = makeGrid(sx, sy, sz, [0, 0, 0], scale);
    const cx = sx >> 1, cz = sz >> 1, base = 3;
    const rnd = P.rng(seed);
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const d = Math.hypot(x - cx, z - cz) / r;
        if (d >= 1.0) continue;
        const dome = Math.pow(Math.max(0, 1 - d * d), 0.52) * h;
        const jag = (P.fbm2(x * 0.17, z * 0.17, seed, 3) - 0.5) * h * 0.4;
        const top = Math.max(2, Math.round(dome + jag));
        for (let dy = 0; dy <= top; dy++) {
          let c;
          if (dy >= top - 1) c = (dy === top && rnd() > 0.45) ? C.white : C.cloud;
          else if (dy > top * 0.58) c = C.cloud2;
          else c = dy < top * 0.3 ? C.ice3 : C.cloud3;
          g.set(x, base + dy, z, c);
        }
      }
    return g;
  }

  global.SM.WORLD = {
    makeGrid, wpos, sculptIsland, tree, pine, house, flag, tower, battlements,
    autumnTree, buildCloudBank,
    windowsOnWall, buildAurelia, buildViaduct, buildAlpineCitadel,
    decorateCastleIsland, decorateAlpine, decorateOrchard, decorateHarbor,
    decorateObservatory, decorateEmberforge, decorateRuins, decorateGarden,
    decorateUnderworld, decorateVerdantPort, decorateLighthouse, copperDome, dockedAirship
  };
})(window);
