'use strict';
// Structure builders operating on VoxelGrid, plus dynamic mesh builders.

function box(g, x0, y0, z0, x1, y1, z1, c) { g.fillBox(x0, y0, z0, x1, y1, z1, c); }

function boxHollow(g, x0, y0, z0, x1, y1, z1, c, t) {
  t = t || 1;
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const edge = (x < x0 + t || x > x1 - t || z < z0 + t || z > z1 - t || y < y0 + t || y > y1 - t);
        if (edge) g.set(x, y, z, c);
      }
    }
  }
}

function discY(g, cx, cz, y, r, c) {
  const r2 = r * r;
  for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz <= r2) g.set(x, y, z, c);
    }
  }
}

function cylY(g, cx, cz, y0, y1, r, c) {
  for (let y = y0; y <= y1; y++) discY(g, cx, cz, y, r, c);
}

function cylYHollow(g, cx, cz, y0, y1, r, c, t) {
  t = t || 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        const dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r * r && d2 >= (r - t) * (r - t)) g.set(x, y, z, c);
      }
    }
  }
}

function coneSpire(g, cx, cz, y0, height, r0, c, cTop) {
  for (let k = 0; k < height; k++) {
    const r = r0 * (1 - k / height);
    if (r < 0.4) { g.set(Math.round(cx), y0 + k, Math.round(cz), cTop || c); continue; }
    discY(g, cx, cz, y0 + k, r, (k % 3 === 2 && cTop) ? cTop : c);
  }
}

function pyramidRoof(g, x0, z0, x1, z1, y0, height, c, cEdge) {
  for (let k = 0; k < height; k++) {
    const col = (k === height - 1 && cEdge) ? cEdge : c;
    g.fillBox(x0 + k, y0 + k, z0 + k, x1 - k, y0 + k, z1 - k, col);
    if (x0 + k > x1 - k || z0 + k > z1 - k) break;
  }
}

function gableRoof(g, x0, z0, x1, z1, y0, c, axis) {
  if (axis === 'x') {
    const h = Math.floor((x1 - x0) / 2) + 1;
    for (let k = 0; k < h; k++) g.fillBox(x0 + k, y0 + k, z0, x1 - k, y0 + k, z1, c);
  } else {
    const h = Math.floor((z1 - z0) / 2) + 1;
    for (let k = 0; k < h; k++) g.fillBox(x0, y0 + k, z0 + k, x1, y0 + k, z1 - k, c);
  }
}

// alternating crenellation blocks along the perimeter of a rect at height y
function battlementRect(g, x0, z0, x1, z1, y, c) {
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const onEdge = (x === x0 || x === x1 || z === z0 || z === z1);
      if (onEdge && ((x + z) % 2 === 0)) {
        g.set(x, y, z, c);
        g.set(x, y + 1, z, c);
      }
    }
  }
}

// solid staircase rising along +z
function stairsZ(g, x0, x1, y0, z0, steps, rise, c) {
  for (let k = 0; k < steps; k++) {
    g.fillBox(x0, y0, z0 + k, x1, y0 + (k + 1) * rise, z0 + k, c);
  }
}

// carve an arched opening through a wall lying in the z direction (thickness t)
function archGate(g, cx, y0, z0, t, w, h) {
  const half = Math.floor(w / 2);
  const springY = y0 + h - half;
  for (let x = cx - half; x <= cx + half; x++) {
    for (let y = y0; y <= y0 + h; y++) {
      let open = false;
      if (y <= springY) open = true;
      else {
        const dx = x - cx, dy = y - springY;
        if (dx * dx + dy * dy <= half * half) open = true;
      }
      if (open) {
        for (let z = z0; z < z0 + t; z++) g.set(x, y, z, 0);
      }
    }
  }
}

function house(g, x, y, z, w, d, h, wallC, roofC, rng) {
  boxHollow(g, x, y, z, x + w - 1, y + h - 1, z + d - 1, wallC, 1);
  const doorX = x + Math.floor(w / 2);
  g.set(doorX, y, z + d - 1, C.woodDark);
  g.set(doorX, y + 1, z + d - 1, C.woodDark);
  // windows
  if (w >= 4) {
    g.set(x + 1, y + 2, z + d - 1, C.window);
    g.set(x + w - 2, y + 2, z + d - 1, C.window);
    g.set(x + 1, y + 2, z, C.windowHi);
  }
  if (d >= 4 && h >= 4) g.set(x, y + 2, z + Math.floor(d / 2), C.window);
  // gable roof along x
  gableRoof(g, x - 1, z - 1, x + w, z + d, y + h, roofC, 'z');
  // chimney
  if (rng() < 0.6) {
    const chx = x + 1 + Math.floor(rng() * Math.max(1, w - 2));
    const chz = z + 1 + Math.floor(rng() * Math.max(1, d - 2));
    box(g, chx, y + h, chz, chx, y + h + 3, chz, C.stoneDark);
  }
}

function tree(g, x, y, z, size, leafC, rng) {
  const trunkH = Math.max(2, Math.round(size * 0.9));
  cylY(g, x, z, y, y + trunkH, 1, C.wood);
  const r = size;
  const cy = y + trunkH + Math.floor(r * 0.4);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d2 = dx * dx + dy * dy * 1.4 + dz * dz;
        if (d2 <= r * r && rng() > 0.12) {
          const c = (dy > 0 && rng() < 0.3) ? C.leavesDark : leafC;
          g.set(x + dx, cy + dy, z + dz, c);
        }
      }
    }
  }
}

function pineTree(g, x, y, z, size, rng) {
  cylY(g, x, z, y, y + Math.floor(size * 0.5), 1, C.woodDark);
  const layers = Math.max(2, Math.floor(size * 0.8));
  for (let k = 0; k < layers; k++) {
    const r = size * (1 - k / layers) * 0.8 + 0.6;
    discY(g, x, z, y + Math.floor(size * 0.5) + k, r, (k % 2) ? C.pine : C.pineDark);
  }
  g.set(x, y + Math.floor(size * 0.5) + layers, z, C.pineDark);
}

function well(g, x, y, z) {
  cylYHollow(g, x, z, y, y + 2, 2, C.stone, 1);
  g.set(x, y + 1, z, C.water);
  box(g, x - 2, y + 3, z - 2, x - 2, y + 5, z - 2, C.woodDark);
  box(g, x + 2, y + 3, z - 2, x + 2, y + 5, z - 2, C.woodDark);
  box(g, x - 2, y + 5, z - 2, x + 2, y + 5, z - 2, C.wood);
  gableRoof(g, x - 3, z - 3, x + 3, z + 1, y + 6, C.terra, 'z');
}

function lanternPost(g, x, y, z) {
  box(g, x, y, z, x, y + 3, z, C.woodDark);
  g.set(x, y + 4, z, C.lantern);
}

function windmillTower(g, x, y, z) {
  cylYHollow(g, x, z, y, y + 12, 4, C.ivorySh, 1);
  cylY(g, x, z, y + 12, y + 14, 4, C.roofBlue);
  coneSpire(g, x, z, y + 15, 5, 4, C.roofBlue, C.roofBlue3);
  g.set(x, y + 3, z + 4, C.window);
  g.set(x, y + 7, z + 4, C.window);
  // hub axle sticking out +z
  box(g, x, y + 13, z + 4, x, y + 13, z + 6, C.woodDark);
}

function observatoryRuin(g, x, y, z, rng) {
  // broken cylindrical tower
  cylYHollow(g, x, z, y, y + 14, 6, C.stoneMid, 1);
  // carve gaps and cracks
  for (let k = 0; k < 26; k++) {
    const a = rng() * Math.PI * 2;
    const yy = y + Math.floor(rng() * 14);
    const xx = Math.round(x + Math.cos(a) * 6), zz = Math.round(z + Math.sin(a) * 6);
    for (let t = 0; t < 3; t++) g.set(xx, yy + t, zz, 0);
  }
  // partial dome
  for (let dy = 0; dy <= 5; dy++) {
    const r = 6 * Math.sqrt(Math.max(0, 1 - (dy / 6) * (dy / 6)));
    for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
      if (dx * dx + dz * dz <= r * r && dz > -2 && rng() > 0.25) g.set(x + dx, y + 15 + dy, z + dz, C.stone);
    }
  }
  // telescope sticking out
  for (let k = 0; k < 8; k++) {
    g.set(x + 2 + k, y + 12 + Math.floor(k * 0.6), z + 2 + Math.floor(k * 0.4), C.gold);
    g.set(x + 2 + k, y + 13 + Math.floor(k * 0.6), z + 2 + Math.floor(k * 0.4), C.gold);
  }
  // rubble
  for (let k = 0; k < 14; k++) {
    const a = rng() * Math.PI * 2, r = 7 + rng() * 4;
    g.set(Math.round(x + Math.cos(a) * r), y, Math.round(z + Math.sin(a) * r), rng() < 0.5 ? C.stoneDark : C.stoneMid);
  }
}

function dock(g, x, y, z, len, dirZ) {
  // wooden pier extending in +z (dirZ=1) or -z (dirZ=-1)
  for (let k = 0; k < len; k++) {
    const zz = z + dirZ * k;
    g.fillBox(x - 2, y, zz, x + 2, y, zz, C.wood);
    if (k % 4 === 0) {
      box(g, x - 2, y - 6, zz, x - 2, y - 1, zz, C.woodDark);
      box(g, x + 2, y - 6, zz, x + 2, y - 1, zz, C.woodDark);
    }
  }
}

function boat(g, x, y, z, rng) {
  const w = 3 + Math.floor(rng() * 2), l = 6 + Math.floor(rng() * 3);
  boxHollow(g, x - w, y, z - l, x + w, y + 2, z + l, C.wood, 1);
  g.fillBox(x - w + 1, y, z - l + 1, x + w - 1, y, z + l - 1, C.woodDark);
  // tapered bow
  g.set(x, y + 1, z + l + 1, C.wood);
  g.set(x, y + 1, z - l - 1, C.wood);
  // mast + sail
  const mh = 8 + Math.floor(rng() * 4);
  box(g, x, y + 3, z, x, y + 3 + mh, z, C.woodDark);
  g.fillBox(x - 2, y + 5, z, x + 2, y + 3 + mh - 1, z, C.ivoryTrim);
  g.set(x, y + 3 + mh, z, C.bannerRed);
}

function crane(g, x, y, z) {
  box(g, x, y, z, x, y + 10, z, C.woodDark);
  box(g, x, y + 10, z, x + 8, y + 10, z, C.wood);
  box(g, x + 8, y + 6, z, x + 8, y + 10, z, C.woodDark);
  g.set(x + 8, y + 5, z, C.gold);
  box(g, x - 1, y, z - 1, x + 1, y + 1, z + 1, C.stoneDark);
}

// ---- sky dragon models (nose along -Z, tail along +Z) ----

function makeDragonBodyGrid() {
  const g = new VoxelGrid(24, 22, 32);
  // torso
  for (let x = 0; x < 24; x++) for (let y = 0; y < 22; y++) for (let z = 0; z < 32; z++) {
    const dx = (x - 12) / 3.5, dy = (y - 10) / 3, dz = (z - 18) / 7;
    if (dx * dx + dy * dy + dz * dz <= 1) {
      g.set(x, y, z, noise3(x * 0.5, y * 0.5, z * 0.5, 7) > 0.5 ? C.emerald : C.emeraldDark);
    }
  }
  // neck curving up to a raised head
  for (let z = 6; z <= 12; z++) {
    const cy = 10 + (12 - z) * 0.55, r = 2.4 - (12 - z) * 0.08;
    for (let x = 0; x < 24; x++) for (let y = 0; y < 22; y++) {
      const dx = x - 12, dy = y - cy;
      if (dx * dx + dy * dy <= r * r) g.set(x, y, z, C.emerald);
    }
  }
  // head: skull and snout, raised so it shows over the shoulders
  for (let x = 0; x < 24; x++) for (let y = 0; y < 22; y++) for (let z = 0; z < 7; z++) {
    const dx = (x - 12) / 2.6, dy = (y - 15) / 2.4, dz = (z - 3.5) / 3.5;
    if (dx * dx + dy * dy + dz * dz <= 1) g.set(x, y, z, C.emerald);
  }
  box(g, 11, 13, 0, 13, 15, 3, C.emeraldDark); // snout
  // horns sweeping back (gold)
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      g.set(12 + s * (2 + Math.round(k * 0.4)), 17 + Math.round(k * 0.5), 5 + Math.round(k * 1.2), C.gold);
      if (k < 3) g.set(12 + s * (2 + Math.round(k * 0.4)), 18 + Math.round(k * 0.5), 5 + Math.round(k * 1.2), C.brass);
    }
  }
  // glowing eyes
  g.set(10, 16, 2, C.window);
  g.set(14, 16, 2, C.window);
  // gold spines along the back
  for (let z = 8; z <= 26; z += 3) {
    const top = 13 + Math.round(2 * Math.sqrt(Math.max(0, 1 - ((z - 18) / 7) * ((z - 18) / 7))));
    g.set(12, top, z, C.gold);
    g.set(12, top + 1, z, C.brass);
  }
  // hind legs with gold claws
  for (const s of [-1, 1]) {
    box(g, 12 + s * 3, 6, 22, 12 + s * 4, 9, 25, C.emeraldDark);
    g.set(12 + s * 4, 6, 26, C.gold);
    g.set(12 + s * 3, 6, 26, C.gold);
  }
  // tail base tapering into the chain
  for (let z = 26; z <= 31; z++) {
    const r = 3 * (1 - (z - 26) / 6) + 1;
    for (let x = 0; x < 24; x++) for (let y = 0; y < 22; y++) {
      const dx = x - 12, dy = y - 10;
      if (dx * dx + dy * dy <= r * r) g.set(x, y, z, C.emerald);
    }
    g.set(12, 10 + Math.round(r), z, C.gold);
  }
  return g;
}

function makeDragonTailGrid() {
  const g = new VoxelGrid(8, 8, 8);
  for (let z = 0; z < 8; z++) {
    const r = 2.2 - z * 0.12;
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      const dx = x - 4, dy = y - 4;
      if (dx * dx + dy * dy <= r * r) g.set(x, y, z, (x + y + z) % 3 === 0 ? C.emeraldDark : C.emerald);
    }
    g.set(4, 4 + Math.round(r), z, C.gold);
  }
  return g;
}

// wing silhouette in wing space (x 0..24, wrist at 13): leading edge + scalloped trailing edge
function wingColumn(x) {
  const u = x / 24;
  const lead = 2 + Math.round(u * 2);
  const base = 10 - Math.round(u * 5);
  let bump = 0;
  for (const fx of [5, 11, 17, 23]) {
    const d = Math.abs(x - fx);
    if (d <= 1) bump = Math.max(bump, 4 - d * 2);
  }
  return { lead, trail: base - 1 + bump };
}

function makeDragonWingGrid(inner) {
  // inner: wing x 0..13 (arm section); outer: wing x 10..24 (hand section, 3-column overlap at the wrist)
  const gw = inner ? 14 : 15;
  const g = new VoxelGrid(gw, 5, 14);
  const cy = 2;
  const x0 = inner ? 0 : 10;
  const fingers = [5, 11, 17, 23];
  for (let gx = 0; gx < gw; gx++) {
    const x = x0 + gx;
    if (x > 24) continue;
    const col = wingColumn(x);
    // arm bone along the leading edge
    for (let z = col.lead - 1; z <= col.lead; z++) {
      g.set(gx, cy, z, C.emeraldDark);
      g.set(gx, cy + 1, z, C.emerald);
    }
    // shoulder muscle
    if (x <= 3) {
      for (let z = col.lead - 1; z <= col.lead + 1; z++) {
        g.set(gx, cy - 1, z, C.emeraldDark);
        g.set(gx, cy + 2, z, C.emerald);
      }
    }
    // continuous tapered membrane, scalloped trailing edge
    for (let z = col.lead + 1; z <= col.trail; z++) {
      g.set(gx, cy, z, (x + z) % 4 === 0 ? C.membraneDark : C.membrane);
      g.set(gx, cy + 1, z, C.membrane);
    }
    // finger tip accents
    for (const fx of fingers) {
      if (x === fx) {
        g.set(gx, cy, col.trail, C.gold);
        g.set(gx, cy + 1, col.trail, C.gold);
      }
    }
  }
  // contrasting gold finger bones radiating from the shoulder to each finger tip
  for (const fx of fingers) {
    const fTrail = wingColumn(fx).trail;
    const steps = Math.max(Math.abs(fx - 2), Math.abs(fTrail - 2));
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const lx = Math.round(2 + t * (fx - 2));
      const lz = Math.round(2 + t * (fTrail - 2));
      if (lx >= x0 && lx < x0 + gw) {
        g.set(lx - x0, cy + 1, lz, C.gold);
        g.set(lx - x0, cy, lz, C.brass);
      }
    }
  }
  // tip claw
  if (!inner) {
    const col = wingColumn(24);
    g.set(gw - 1, cy, col.lead - 1, C.gold);
    g.set(gw - 1, cy + 1, col.lead - 1, C.gold);
  }
  return g;
}

function makeDragonTailFinGrid() {
  // vertical spade fin, one voxel thin, centered at y=6
  const g = new VoxelGrid(1, 12, 8);
  for (let z = 0; z < 8; z++) {
    const h = Math.round(4 * Math.sin((z / 7) * Math.PI));
    for (let y = 0; y < 12; y++) {
      const dy = y - 6;
      if (Math.abs(dy) <= h) {
        g.set(0, y, z, Math.abs(dy) <= 1 ? C.gold : ((y + z) % 3 === 0 ? C.membraneDark : C.membrane));
      }
    }
    if (h > 0) {
      g.set(0, 6 + h, z, C.gold);
      g.set(0, 6 - h, z, C.gold);
    }
  }
  return g;
}

function makeDistantIsletGrid() {
  // small craggy rock silhouette for distant skyline scale, centered at (11, 8, 11)
  const g = new VoxelGrid(22, 16, 22);
  for (let x = 0; x < 22; x++) for (let y = 0; y < 16; y++) for (let z = 0; z < 22; z++) {
    const dx = (x - 11) / 9, dy = (y - 8) / 6, dz = (z - 11) / 9;
    const n = fbm3(x * 0.22, y * 0.22, z * 0.22, 2, 77);
    const d = dx * dx + dy * dy + dz * dz + (n - 0.5) * 0.5;
    if (d > 1) continue;
    let c;
    if (y >= 12 && n > 0.42) c = C.moss;
    else if (y >= 10) c = C.stoneMid;
    else if (y >= 5) c = n > 0.5 ? C.stone : C.stoneDark;
    else c = C.rockDeep;
    g.set(x, y, z, c);
  }
  return g;
}

function makeHoopGrid() {  // luminous gold torus in the XY plane (normal +Z), centered at (29, 29, 3)
  const R = 26, r = 2.5, size = 59;
  const g = new VoxelGrid(size, size, 7);
  const c = 29;
  for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) for (let z = 0; z < 7; z++) {
    const dx = x - c, dy = y - c, dz = z - 3;
    const ring = Math.sqrt(dx * dx + dy * dy) - R;
    if (ring * ring + dz * dz <= r * r) g.set(x, y, z, C.hoopGold);
  }
  return g;
}

// ---- dynamic mesh builders (raw arrays) ----

function makeFlagMesh(len, height) {
  const positions = [], flags = [], indices = [];
  const nx = 8, ny = 3;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      positions.push((i / nx) * len, (j / ny) * height, 0);
      flags.push(i / nx);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  return { positions: new Float32Array(positions), flags: new Float32Array(flags), indices: new Uint16Array(indices) };
}

function makeBirdMesh() {
  const positions = [], wings = [], indices = [];
  function tri(ax, ay, az, bx, by, bz, cx, cy, cz, w) {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    wings.push(w, w, w);
    indices.push(base, base + 1, base + 2);
  }
  // right wing
  tri(0.05, 0, 0.14, 0.52, 0, -0.14, 0.05, 0, -0.14, 1);
  // left wing
  tri(-0.05, 0, 0.14, -0.05, 0, -0.14, -0.52, 0, -0.14, -1);
  // body
  tri(0, 0, 0.22, 0.06, 0, -0.12, -0.06, 0, -0.12, 0);
  return { positions: new Float32Array(positions), wings: new Float32Array(wings), indices: new Uint16Array(indices) };
}

// ---- voxel models for dynamic objects ----

function makeAirshipGrid(variant) {
  const g = new VoxelGrid(48, 24, 24);
  const cx = 22, cy = 14, cz = 12;
  const rx = 18, ry = 6, rz = 5;
  const stripeA = variant === 0 ? C.ivory : C.ivoryTrim;
  const stripeB = variant === 0 ? C.terra : C.roofBlue2;
  for (let x = 2; x < 46; x++) {
    const t = (x - cx) / rx;
    if (Math.abs(t) > 1) continue;
    const s = Math.sqrt(Math.max(0, 1 - t * t));
    const ry2 = Math.max(0.6, ry * s), rz2 = Math.max(0.6, rz * s);
    for (let y = 0; y < 24; y++) {
      for (let z = 0; z < 24; z++) {
        const dy = (y - cy) / ry2, dz = (z - cz) / rz2;
        if (dy * dy + dz * dz <= 1) {
          const stripe = Math.floor(x / 3) % 2 === 0;
          g.set(x, y, z, stripe ? stripeA : stripeB);
        }
      }
    }
  }
  // nose cap
  box(g, 40, cy - 1, cz - 1, 43, cy + 1, cz + 1, C.gold);
  // gondola
  box(g, 15, 4, 9, 29, 8, 15, C.wood);
  box(g, 15, 8, 9, 29, 8, 15, C.ivorySh);
  for (let x = 17; x <= 27; x += 3) {
    g.set(x, 6, 9, C.window);
    g.set(x, 6, 15, C.window);
  }
  g.set(22, 4, 12, C.woodDark);
  // tail fins
  box(g, 38, cy - 1, cz - 1, 44, cy + 1, cz + 1, C.woodDark);
  box(g, 40, cy, cz - 1, 45, cy + 6, cz + 1, stripeB);       // vertical fin
  box(g, 40, cy - 1, cz - 7, 45, cy + 1, cz - 5, stripeB);   // port fin
  box(g, 40, cy - 1, cz + 5, 45, cy + 1, cz + 7, stripeB);   // starboard fin
  // mast + pennant
  box(g, 22, cy + 5, cz, 22, cy + 9, cz, C.woodDark);
  g.set(23, cy + 9, cz, C.bannerRed);
  g.set(24, cy + 9, cz, C.bannerRed);
  return { grid: g, propHub: [46, cy, cz] };
}

function makePropellerGrid() {
  const g = new VoxelGrid(3, 11, 11);
  const cy = 5, cz = 5;
  g.fillBox(0, cy - 1, cz - 1, 2, cy + 1, cz + 1, C.woodDark);
  for (let b = 0; b < 3; b++) {
    const a = (b * Math.PI * 2) / 3;
    for (let r = 1; r <= 4; r++) {
      const y = Math.round(cy + r * Math.sin(a));
      const z = Math.round(cz + r * Math.cos(a));
      g.fillBox(0, y, z, 2, y, z, C.wood);
    }
  }
  return g;
}

function makeWindmillSailsGrid() {
  const g = new VoxelGrid(17, 17, 3);
  const cx = 8, cy = 8;
  g.fillBox(cx - 1, cy - 1, 0, cx + 1, cy + 1, 2, C.woodDark);
  for (let b = 0; b < 4; b++) {
    const a = (b * Math.PI) / 2;
    for (let r = 2; r <= 7; r++) {
      const x = Math.round(cx + r * Math.cos(a));
      const y = Math.round(cy + r * Math.sin(a));
      g.set(x, y, 1, C.wood);
    }
    for (let r = 3; r <= 7; r++) {
      for (let w = 1; w <= 2; w++) {
        const x = Math.round(cx + r * Math.cos(a) - w * Math.sin(a));
        const y = Math.round(cy + r * Math.sin(a) + w * Math.cos(a));
        g.set(x, y, 1, (r + w) % 2 ? C.ivory : C.bannerRed);
      }
    }
  }
  return g;
}
