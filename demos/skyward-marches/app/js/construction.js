import { fbm2, hash3, noise2, rng, lerp } from './math.js';
import { M } from './voxel.js';

export function terrain(g, cx, cz, rx, rz, base, depth, seed, style = 'green') {
  for (let z = Math.floor(cz - rz - 5); z <= Math.ceil(cz + rz + 5); z++) {
    for (let x = Math.floor(cx - rx - 5); x <= Math.ceil(cx + rx + 5); x++) {
      const nx = (x - cx) / rx, nz = (z - cz) / rz;
      const r = Math.hypot(nx, nz);
      const edge = 1 + (noise2(x * 0.09, z * 0.09, seed) - 0.5) * 0.15;
      if (r > edge) continue;
      let surface = Math.round(base + (fbm2(x * 0.045, z * 0.045, seed, 3) - 0.5) * 6);
      if (style === 'alpine') surface += Math.round(Math.max(0, 1 - r) * 5);
      const bottom = Math.round(base - 7 - (1 - Math.min(r, 1)) * depth + (noise2(x * 0.11, z * 0.11, seed + 7) - 0.5) * 7);
      for (let y = bottom; y <= surface; y++) {
        const t = (y - bottom) / Math.max(1, surface - bottom);
        const taper = 0.27 + 0.73 * t;
        const ledge = Math.sin(y * 0.52 + noise2(x * 0.08, z * 0.08, seed + 3) * 5) * 0.045;
        if (r > taper + ledge && y < surface - 1) continue;
        let mat = M.ROCK;
        if (y === surface) {
          if (style === 'alpine') mat = surface > base + 3 ? M.SNOW : M.ALPINE;
          else if (style === 'sand') mat = M.SAND;
          else if (style === 'wild') mat = hash3(x, y, z, seed) > 0.45 ? M.GRASS_DARK : M.ROCK_LIGHT;
          else mat = hash3(x, y, z, seed) > 0.28 ? M.GRASS : M.GRASS_DARK;
        } else if (y > surface - 4) {
          mat = style === 'alpine' ? M.ALPINE : M.DIRT;
        } else if (y < base - depth * 0.55) {
          mat = M.DEEP;
        } else {
          const band = Math.sin(y * 0.52 + noise2(x * 0.07, z * 0.07, seed + 11) * 4);
          mat = band > 0.72 ? M.ROCK_LIGHT : (band < -0.72 ? M.ROCK_DARK : M.ROCK);
          const seam = Math.abs(Math.sin(y * 0.31 + x * 0.10 + z * 0.07));
          if (seam > 0.972 && hash3(x, y, z, seed + 23) > 0.30) mat = hash3(x, y, z, seed + 29) > 0.5 ? M.GOLD_SEAM : M.TEAL_SEAM;
        }
        g.set(x, y, z, mat);
      }
    }
  }
}

export function roots(g, cx, cz, rx, rz, seed, count = 80, maxLength = 13) {
  const random = rng(seed);
  for (let i = 0; i < count * 3 && count > 0; i++) {
    const x = Math.round(cx + (random() * 2 - 1) * rx);
    const z = Math.round(cz + (random() * 2 - 1) * rz);
    const r = Math.hypot((x - cx) / rx, (z - cz) / rz);
    if (r < 0.38 || r > 1.08) continue;
    const low = g.lowest(x, z);
    if (low === null) continue;
    const length = Math.floor(3 + random() * maxLength);
    const driftX = Math.round((random() - 0.5) * 5);
    const driftZ = Math.round((random() - 0.5) * 5);
    g.line([x, low - 1, z], [x + driftX, low - length, z + driftZ], M.ROOT, random() > 0.8 ? 1 : 0);
    if (random() > 0.55) {
      g.line([x + driftX * 0.5, low - length * 0.55, z + driftZ * 0.5],
        [x + driftX + Math.round((random() - 0.5) * 6), low - length * 0.8, z + driftZ], M.ROOT, 0);
    }
    if (random() > 0.82) g.set(x + driftX, low - length, z + driftZ, M.LEAF_DARK);
    count--;
  }
}

export function flatten(g, cx, cz, w, d, top, mat = M.GRASS) {
  for (let z = Math.floor(cz - d / 2); z <= Math.ceil(cz + d / 2); z++) {
    for (let x = Math.floor(cx - w / 2); x <= Math.ceil(cx + w / 2); x++) {
      const high = g.highest(x, z);
      if (high === null) continue;
      if (high < top) g.box(x, high + 1, z, x, top - 1, z, M.DIRT);
      if (high > top) g.box(x, top + 1, z, x, high, z, M.AIR);
      g.set(x, top, z, mat);
    }
  }
}

export function battlements(g, cx, cz, w, d, y, mat = M.IVORY) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  for (let x = x0; x <= x1; x += 3) {
    g.box(x, y, z0, x + 1, y + 2, z0 + 1, mat);
    g.box(x, y, z1 - 1, x + 1, y + 2, z1, mat);
  }
  for (let z = z0; z <= z1; z += 3) {
    g.box(x0, y, z, x0 + 1, y + 2, z + 1, mat);
    g.box(x1 - 1, y, z, x1, y + 2, z + 1, mat);
  }
}

export function terrace(g, cx, cz, w, d, bottom, top) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  g.box(x0, bottom, z0, x1, top, z1, (x, y, z) => {
    if (y === top) return M.PATH;
    const outer = x <= x0 + 1 || x >= x1 - 1 || z <= z0 + 1 || z >= z1 - 1;
    if (!outer) return M.ROCK_DARK;
    if ((y - bottom) % 6 === 0) return M.IVORY_DARK;
    return (x + z) % 7 === 0 ? M.IVORY_LIGHT : M.IVORY;
  });
  for (const x of [x0, x1]) {
    for (const z of [z0, z1]) {
      g.box(x - 1, bottom, z - 1, x + 1, top + 3, z + 1, M.IVORY_LIGHT);
      g.box(x - 1, top + 4, z - 1, x + 1, top + 4, z + 1, M.IVORY_DARK);
    }
  }
  battlements(g, cx, cz, w, d, top + 1);
}

export function stairs(g, x, z0, z1, y0, y1, width, bottom) {
  const steps = Math.max(1, Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = Math.round(lerp(z0, z1, t));
    const y = Math.round(lerp(y0, y1, t));
    g.box(Math.round(x - width / 2), bottom, z, Math.round(x + width / 2), y, z, (xx, yy) => yy === y ? M.PATH : M.IVORY);
    if (i % 3 === 0) {
      for (const side of [-1, 1]) {
        const sx = Math.round(x + side * (width / 2 + 1));
        g.box(sx, y, z, sx, y + 2, z, M.IVORY_LIGHT);
      }
    }
  }
  for (const side of [-1, 1]) {
    const sx = Math.round(x + side * (width / 2 + 1));
    g.line([sx, y0 + 3, z0], [sx, y1 + 3, z1], M.IVORY_LIGHT, 0);
  }
}

export function addFlag(ctx, g, position, mat = M.BANNER_RED, scale = 1) {
  ctx.flags.push({
    pos: g.worldCenter(position[0], position[1], position[2]),
    color: mat,
    scale: g.scale * scale,
    phase: ctx.flags.length * 1.73,
  });
}

function frontWindow(g, x, y, z, side = 1) {
  g.box(x - 1, y - 1, z, x + 1, y + 2, z, M.IVORY_DARK);
  g.box(x, y, z + side, x, y + 1, z + side, M.WINDOW);
  g.set(x, y, z + side, M.WINDOW);
  g.set(x, y + 1, z + side, M.DARK);
}

export function tower(g, cx, base, cz, radius, height, roofHeight, ctx, options = {}) {
  const mat = options.mat || M.IVORY;
  g.cylinder(cx, cz, base, base + height, radius, (x, y, z) => {
    if ((y - base) % 6 === 0) return M.IVORY_DARK;
    const quoin = Math.abs(x - cx) > radius - 1.4 && Math.abs(z - cz) > radius - 1.4;
    return quoin ? M.IVORY_LIGHT : mat;
  });
  g.cylinder(cx, cz, base + height - 1, base + height, radius + 1, M.IVORY_LIGHT);
  for (let y = base + 5; y < base + height - 2; y += 6) {
    frontWindow(g, Math.round(cx), y, Math.round(cz + radius), 1);
    frontWindow(g, Math.round(cx), y + 2, Math.round(cz - radius), -1);
    g.box(Math.round(cx + radius), y, Math.round(cz), Math.round(cx + radius), y + 1, Math.round(cz), M.WINDOW);
    g.box(Math.round(cx - radius), y, Math.round(cz), Math.round(cx - radius), y + 1, Math.round(cz), M.WINDOW);
  }
  const top = base + height;
  if (roofHeight > 0) {
    for (let layer = 0; layer <= roofHeight; layer++) {
      const r = Math.max(0.35, (radius + 1) * (1 - layer / (roofHeight + 1)));
      g.cylinder(cx, cz, top + layer, top + layer, r, (x, y, z) => {
        const tile = (layer + Math.floor(Math.atan2(z - cz, x - cx) * 4)) % 5;
        return tile === 0 ? (options.roofLight || M.ROOF_LIGHT) : (tile === 1 ? (options.roofDark || M.ROOF_DARK) : (options.roof || M.ROOF));
      });
    }
    const spire = top + roofHeight + 1;
    g.set(Math.round(cx), spire, Math.round(cz), M.GOLD);
    g.line([Math.round(cx), spire, Math.round(cz)], [Math.round(cx), spire + 4, Math.round(cz)], M.METAL, 0);
    addFlag(ctx, g, [Math.round(cx), spire + 4, Math.round(cz)], options.flag || M.BANNER_RED, options.flagScale || 0.75);
  } else {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * (radius + 0.5));
      const z = Math.round(cz + Math.sin(a) * (radius + 0.5));
      g.box(x, top + 1, z, x, top + 3, z, M.IVORY_LIGHT);
    }
  }
  return top + roofHeight;
}

export function hipRoof(g, cx, top, cz, w, d, height, mat = M.ROOF, lightMat = M.ROOF_LIGHT, darkMat = M.ROOF_DARK) {
  for (let layer = 0; layer <= height; layer++) {
    const t = layer / (height + 1);
    const hw = Math.max(0, Math.round(w / 2 * (1 - t)));
    const hd = Math.max(0, Math.round(d / 2 * (1 - t)));
    g.box(Math.round(cx - hw), top + layer, Math.round(cz - hd), Math.round(cx + hw), top + layer, Math.round(cz + hd), (x, y, z) => {
      const tile = (layer + x + z) % 6;
      return tile === 0 ? lightMat : (tile === 1 ? darkMat : mat);
    });
  }
  g.set(Math.round(cx), top + height + 1, Math.round(cz), M.GOLD);
}

export function house(g, cx, base, cz, w, d, h, seed, ctx, roofMat = M.ROOF, lightMat = M.ROOF_LIGHT, darkMat = M.ROOF_DARK) {
  const random = rng(seed);
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  g.box(x0, base, z0, x1, base + h, z1, (x, y) => (y - base) % 4 === 0 ? M.IVORY_DARK : M.PLASTER);
  for (const x of [x0, x1]) {
    for (const z of [z0, z1]) g.box(x, base, z, x, base + h, z, M.WOOD);
  }
  g.box(Math.round(cx - 1), base, z1, Math.round(cx + 1), base + 2, z1 + 1, M.WOOD);
  if (w >= 5) {
    frontWindow(g, Math.round(cx - w * 0.28), base + 2, z1, 1);
    frontWindow(g, Math.round(cx + w * 0.28), base + 2, z1, 1);
  }
  const roofHeight = Math.max(2, Math.ceil(w * 0.55));
  for (let layer = 0; layer <= roofHeight; layer++) {
    const hw = Math.max(0, Math.round(w / 2 + 1 - layer * (w / 2 + 1) / (roofHeight + 1)));
    g.box(Math.round(cx - hw), base + h + 1 + layer, z0 - 1, Math.round(cx + hw), base + h + 1 + layer, z1 + 1, (x, y, z) => {
      return (layer + x + z) % 5 === 0 ? lightMat : ((layer + z) % 7 === 0 ? darkMat : roofMat);
    });
  }
  const chimneyX = Math.round(cx + w * 0.25), chimneyZ = Math.round(cz - d * 0.2);
  const chimneyTop = base + h + roofHeight + 3;
  g.box(chimneyX, base + h, chimneyZ, chimneyX + 1, chimneyTop, chimneyZ + 1, M.ROCK_DARK);
  if (ctx.smoke && random() > 0.35) ctx.smoke.push(g.worldCenter(chimneyX, chimneyTop + 2, chimneyZ));
  return chimneyTop;
}

export function tree(g, x, base, z, scale, seed, fruit = false) {
  const random = rng(seed);
  const h = Math.round((3 + random() * 2) * scale);
  g.box(x, base, z, x, base + h, z, M.WOOD);
  const radius = (2.1 + random() * 0.8) * scale;
  g.ellipsoid(x, base + h + scale, z, radius, radius * 0.85, radius, (xx, yy, zz) => {
    if (fruit && hash3(xx, yy, zz, seed) > 0.90) return M.FRUIT;
    const n = hash3(xx, yy, zz, seed);
    return n > 0.72 ? M.LEAF_LIGHT : (n < 0.25 ? M.LEAF_DARK : M.LEAF);
  });
}

export function deciduous(g, x, base, z, scale, seed, mat) {
  const random = rng(seed);
  const h = Math.round((3.4 + random() * 1.8) * scale);
  const radius = (2.3 + random() * 0.9) * scale;
  const crown = (xx, yy, zz) => {
    const n = hash3(xx, yy, zz, seed);
    if (n > 0.84) return mat === M.LEAF_GOLD ? M.GOLD : M.CORAL;
    return n < 0.20 ? M.LEAF_DARK : mat;
  };
  g.box(x, base, z, x, base + h, z, M.WOOD);
  g.ellipsoid(x, base + h + scale, z, radius, radius * 0.88, radius, crown);
  const lobeX = x + Math.round(radius * 0.65);
  const lobeZ = z - Math.round(radius * 0.25);
  g.line([x, base + h, z], [lobeX, base + h + 1, lobeZ], M.WOOD, 0);
  g.ellipsoid(lobeX, base + h + scale * 0.35, lobeZ, radius * 0.68, radius * 0.62, radius * 0.68, crown);
}

export function windmill(g, cx, base, cz, ctx, phase = 0) {
  for (let y = 0; y <= 11; y++) {
    const r = 3.2 - y * 0.07;
    g.cylinder(cx, cz, base + y, base + y, r, (x, yy) => (yy - base) % 5 === 0 ? M.IVORY_DARK : M.PLASTER);
  }
  g.cylinder(cx, cz, base + 11, base + 12, 3.5, M.WOOD);
  for (let layer = 0; layer < 4; layer++) {
    g.cylinder(cx, cz, base + 13 + layer, base + 13 + layer, 3.5 - layer * 0.8, layer % 2 ? M.ROOF_LIGHT : M.ROOF);
  }
  g.box(Math.round(cx - 1), base, Math.round(cz + 3), Math.round(cx + 1), base + 3, Math.round(cz + 4), M.WOOD);
  g.box(Math.round(cx), base + 7, Math.round(cz + 3), Math.round(cx), base + 8, Math.round(cz + 4), M.WINDOW);
  g.line([cx, base + 10, cz], [cx, base + 10, cz + 6], M.WOOD_LIGHT, 1);
  ctx.windmills.push({
    pos: g.worldCenter(Math.round(cx), Math.round(base + 10), Math.round(cz + 6)),
    radius: 7.5 * g.scale,
    scale: g.scale,
    speed: 0.42 + phase * 0.07,
    phase,
  });
}

export function column(g, x, base, z, height, radius = 1, mat = M.RUIN) {
  g.cylinder(x, z, base, base + height, radius, mat);
  g.box(x - radius - 1, base, z - radius - 1, x + radius + 1, base + 1, z + radius + 1, mat);
  if (height > 3) g.box(x - radius - 1, base + height - 1, z - radius - 1, x + radius + 1, base + height, z + radius + 1, mat);
}

export function chalet(g, cx, base, cz, w, d, h, seed, ctx) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z1 = Math.round(cz + d / 2);
  const top = house(g, cx, base, cz, w, d, h, seed, ctx, M.BANNER_RED, M.CORAL, M.HULL_RED);
  g.box(x0 - 1, base + 2, z1 + 1, x1 + 1, base + 2, z1 + 2, M.WOOD_LIGHT);
  for (let x = x0 - 1; x <= x1 + 1; x += 2) g.box(x, base + 3, z1 + 2, x, base + 4, z1 + 2, M.WOOD);
  g.box(x0 - 1, base + 4, z1 + 2, x1 + 1, base + 4, z1 + 2, M.WOOD_LIGHT);
  for (const x of [x0 - 1, x1 + 1]) g.line([x, base + 2, z1 + 2], [x, base + h + 2, z1], M.WOOD, 0);
  return top;
}

export function fir(g, x, base, z, scale = 1, seed = 0, snow = false) {
  const height = Math.max(5, Math.round(8 * scale));
  g.box(x, base, z, x, base + height, z, M.WOOD);
  for (let layer = 0; layer < 5; layer++) {
    const y = base + 1 + Math.round(layer * height / 5);
    const radius = Math.max(0.55, (3.4 - layer * 0.62) * scale);
    const tierHeight = Math.max(1, Math.round((2.4 - layer * 0.25) * scale));
    g.cylinder(x, z, y, y + tierHeight, radius, (xx, yy, zz) => {
      const n = hash3(xx, yy, zz, seed);
      if (snow && n > 0.90) return M.SNOW;
      return n > 0.72 ? M.LEAF : M.LEAF_DARK;
    });
  }
  g.set(x, base + height + 2, z, M.LEAF_DARK);
}

export function copperDome(g, cx, base, cz, radius, height) {
  g.cylinder(cx, cz, base, base + 2, radius + 1, (x, y) => y === base + 2 ? M.GOLD_SEAM : M.PLASTER);
  for (let layer = 0; layer <= height; layer++) {
    const t = layer / (height + 1);
    const r = Math.max(0.45, radius * Math.cos(t * Math.PI / 2));
    g.cylinder(cx, cz, base + 3 + layer, base + 3 + layer, r, (x, y, z) => {
      const rib = Math.floor((Math.atan2(z - cz, x - cx) + Math.PI) * 4);
      if (rib % 4 === 0) return M.GOLD_SEAM;
      return hash3(x, y, z, 917) > 0.88 ? M.TEAL_SEAM : M.CORAL;
    });
  }
  const top = base + height + 3;
  g.line([cx, top, cz], [cx, top + 4, cz], M.GOLD_SEAM, 0);
  g.set(cx, top + 4, cz, M.GOLD);
  return top + 4;
}

export function pier(g, cx, z0, z1, base = 10) {
  const x0 = Math.round(cx - 2), x1 = Math.round(cx + 2);
  g.box(x0, base - 1, z0, x1, base, z1, M.WOOD_LIGHT);
  let index = 0;
  for (let z = z0; z <= z1; z += 4, index++) {
    for (const x of [x0, x1]) {
      g.line([x, 2, z], [x, base + 2, z], M.WOOD, 0);
      if (index % 2 === 0) g.line([x, base + 2, z], [x, base + 2, Math.min(z + 3, z1)], M.WOOD, 0);
    }
  }
}

export function marketStall(g, cx, base, cz, w, d, matA, matB) {
  const x0 = Math.round(cx - w / 2), x1 = Math.round(cx + w / 2);
  const z0 = Math.round(cz - d / 2), z1 = Math.round(cz + d / 2);
  g.box(x0, base, z0, x1, base + 1, z1, M.WOOD);
  g.box(x0, base + 2, z0, x1, base + 2, z1, M.WOOD_LIGHT);
  for (const x of [x0, x1]) {
    for (const z of [z0, z1]) g.box(x, base + 2, z, x, base + 5, z, M.WOOD);
  }
  for (let x = x0 - 1; x <= x1 + 1; x++) {
    g.box(x, base + 5, z0 - 1, x, base + 6, z1 + 1, (xx) => (xx - x0) % 2 === 0 ? matA : matB);
  }
  g.set(x0, base + 3, z0, M.FRUIT);
  g.set(x1, base + 3, z1, M.FRUIT);
}

export function crane(g, cx, base, cz, direction = 1) {
  const tipX = Math.round(cx + direction * 10);
  g.box(cx - 1, base, cz - 1, cx + 1, base + 11, cz + 1, M.WOOD);
  g.box(cx - 2, base + 10, cz - 2, cx + 2, base + 11, cz + 2, M.GOLD_SEAM);
  g.line([cx, base + 11, cz], [tipX, base + 13, cz], M.WOOD_LIGHT, 1);
  g.line([cx, base + 5, cz], [Math.round(cx + direction * 8), base + 12, cz], M.WOOD, 0);
  g.line([tipX, base + 13, cz], [tipX, base + 4, cz], M.METAL, 0);
  g.box(tipX - 1, base + 3, cz - 1, tipX + 1, base + 4, cz + 1, M.WOOD);
  g.box(Math.round(cx - direction * 3), base + 9, cz - 1, Math.round(cx - direction * 2), base + 11, cz + 1, M.ROCK_DARK);
}
