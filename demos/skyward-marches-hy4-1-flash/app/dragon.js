/* The Skyward Marches — articulated voxel sky dragon (emerald scales, gold spines, warm wings). */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const C = P.C;
  const VOX = global.SM.VOX;
  const VoxelGrid = VOX.VoxelGrid;

  function mirrorX(src) {
    const g = new VoxelGrid(src.sx, src.sy, src.sz);
    for (let y = 0; y < src.sy; y++)
      for (let z = 0; z < src.sz; z++)
        for (let x = 0; x < src.sx; x++) {
          const c = src.get(x, y, z);
          if (c) g.set(src.sx - 1 - x, y, z, c);
        }
    return g;
  }

  function buildBody() {
    const g = new VoxelGrid(14, 11, 30);
    const px = 7, py = 5, pz = 16;
    // Emerald torpedo torso, broad chest tapering to the haunch.
    for (let z = -11; z <= 11; z++) {
      const t = (z + 11) / 22;
      const rw = Math.max(0.8, (t < 0.35 ? 2.2 + t * 5 : 4.2 - (t - 0.35) * 3.4));
      const rh = Math.max(0.8, (t < 0.35 ? 1.8 + t * 4 : 3.2 - (t - 0.35) * 2.6));
      for (let dy = -Math.ceil(rh); dy <= Math.ceil(rh); dy++)
        for (let dx = -Math.ceil(rw); dx <= Math.ceil(rw); dx++) {
          if ((dx * dx) / (rw * rw) + (dy * dy) / (rh * rh) > 1.05) continue;
          let c = dy < -rh * 0.45 ? C.sand2 :
                  (dy > rh * 0.5 ? C.jade2 : ((dx + dy + z) & 1 ? C.grass5 : C.grass6));
          if (dy < -rh * 0.2 && dy >= -rh * 0.45) c = C.gold2;
          g.set(px + dx, py + dy, pz + z, c);
        }
    }
    // Gold dorsal spines stepping down the back.
    for (let z = -9; z <= 10; z += 3) {
      const h = z < 4 ? 3 : 2;
      for (let k = 0; k < h; k++) g.set(px, py + 3 + k, pz + z, k === h - 1 ? C.goldLight : C.gold);
      g.set(px - 1, py + 3, pz + z, C.gold2);
      g.set(px + 1, py + 3, pz + z, C.gold2);
    }
    // Tucked legs with gold claws and shoulder sockets.
    for (const s of [-1, 1]) {
      for (const z of [-6, 7]) {
        g.box(px + s * 3, py - 3, pz + z - 1, px + s * 4, py - 1, pz + z + 1, C.grass6);
        g.set(px + s * 4, py - 4, pz + z + 1, C.goldLight);
        g.set(px + s * 3, py - 4, pz + z + 1, C.gold);
      }
      g.box(px + s * 4, py + 1, pz - 5, px + s * 4, py + 3, pz - 3, C.gold2);
    }
    return VOX.meshLocal(g, 1, [px, py, pz]);
  }

  function buildNeckHead() {
    const g = new VoxelGrid(12, 13, 18);
    const px = 6, py = 5, pz = 13;
    // S-curved neck rising from the chest.
    for (let s = 0; s <= 9; s++) {
      const z = 2 - s * 0.95;
      const y = Math.sin(s / 9 * Math.PI * 0.85) * 2.6;
      const r = Math.max(1, Math.round(2.2 - s * 0.08));
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r + 0.4) continue;
          const c = dy < -0.5 ? C.sand2 : ((dx + s) & 1 ? C.grass5 : C.mint);
          g.set(Math.round(px + dx), Math.round(py + y + dy), Math.round(pz + z), c);
        }
      if (s % 2 === 0) g.set(px, Math.round(py + y + r + 1), Math.round(pz + z), C.gold);
    }
    // Horned head and long elegant snout pointing toward -Z.
    const hy = py + 3;
    g.box(px - 2, hy - 1, pz - 11, px + 2, hy + 2, pz - 5, C.grass5);
    g.box(px - 1, hy - 1, pz - 14, px + 1, hy + 1, pz - 10, C.mint);
    g.box(px - 2, hy - 1, pz - 11, px + 2, hy - 1, pz - 5, C.sand2); // jaw
    g.set(px, hy + 2, pz - 13, C.goldLight);
    for (const s of [-1, 1]) {
      // Amber glowing eyes beneath dark brow ridges.
      g.set(px + s * 2, hy + 1, pz - 9, C.windowBright);
      g.set(px + s * 2, hy + 2, pz - 9, C.ironDark);
      // Sweeping backward gold horns.
      for (let k = 0; k < 6; k++)
        g.set(px + s * Math.round(2 + k * 0.5), hy + 3 + k, pz - 7 + k, k > 3 ? C.goldLight : C.gold);
      g.set(px + s * 2, hy, pz - 12, C.gold2); // cheek frill
    }
    // Crest spines along the crown.
    for (let z = -6; z <= 0; z += 2) g.set(px, hy + 3, pz + z, C.gold);
    return VOX.meshLocal(g, 1, [px, py, pz]);
  }

  // Right-side inner wing: continuous tapered warm sail with emerald arm bone.
  function buildInnerWing() {
    const g = new VoxelGrid(21, 7, 24);
    const pivot = [1, 2, 9];
    for (let x = 0; x <= 18; x++) {
      const t = x / 18;
      const lead = Math.round(9 - t * 6);
      const trail = Math.round(14 + t * 3 + Math.sin(t * Math.PI) * 2.5);
      const span = Math.max(1, trail - lead);
      for (let z = lead; z <= trail; z++) {
        const u = (z - lead) / span;
        const camber = Math.round(Math.sin(u * Math.PI) * 1.6);
        const c = u < 0.32 ? C.accentOrange : (u < 0.72 ? C.fruit2 : C.sand);
        for (let y = 1; y <= 1 + camber; y++) g.set(x + 1, y, z, c);
        if (u > 0.9) g.set(x + 1, 1 + camber, z, C.ivory2); // pale scalloped rim
        if (z <= lead + 1) {
          g.set(x + 1, 2 + camber, z, C.grass6);            // dark emerald leading bone
          g.set(x + 1, 3 + camber, z, C.gold2);
        }
      }
      // Two contrasting gold ribs fanning across the inner sail.
      for (const rib of [0, 9]) {
        if ((x + rib) % 9 === 0) {
          for (let z = lead + 2; z <= trail - 1; z += 2)
            g.set(x + 1, 2 + Math.round(Math.sin((z - lead) / span * Math.PI) * 1.6), z, C.gold);
        }
      }
    }
    g.box(16, 2, 2, 19, 4, 5, C.gold2); // elbow joint overlaps outer wing
    g.set(19, 5, 1, C.goldLight);       // wing claw
    return { mesh: VOX.meshLocal(g, 1, pivot),
             mirror: () => VOX.meshLocal(mirrorX(g), 1, [g.sx - 1 - pivot[0], pivot[1], pivot[2]]) };
  }

  // Right-side outer wing: broad continuous scalloped sail with splayed gold fingers.
  function buildOuterWing() {
    const g = new VoxelGrid(27, 7, 28);
    const pivot = [1, 2, 8];
    const tips = [7, 13, 19, 24];
    function trailAt(x) {
      const base = 21 - x * 0.22;
      // Smooth scalloped edge between the four finger tips.
      let notch = 0;
      for (const fx of tips) {
        const d = Math.abs(x - fx);
        if (d > 0 && d < 4) notch = Math.max(notch, Math.cos(d / 4 * Math.PI * 0.5) * 3.2);
      }
      return Math.round(base - notch);
    }
    for (let x = 0; x <= 24; x++) {
      const t = x / 24;
      const lead = Math.round(8 + t * 5);
      const trail = Math.max(lead + 2, trailAt(x));
      const span = Math.max(1, trail - lead);
      for (let z = lead; z <= trail; z++) {
        const u = (z - lead) / span;
        const camber = Math.round(Math.sin(u * Math.PI) * 1.7);
        const c = u < 0.35 ? C.accentOrange : (u < 0.75 ? C.fruit2 : C.sand);
        for (let y = 1; y <= 1 + camber; y++) g.set(x + 1, y, z, c);
        if (u > 0.9) g.set(x + 1, 1 + camber, z, C.ivory2);
        if (z <= lead + 1) {
          g.set(x + 1, 2 + camber, z, C.grass6);
          g.set(x + 1, 3 + camber, z, C.gold2);
        }
      }
    }
    // Contrasting dark-emerald & gold finger bones radiating to each scallop tip.
    for (const fx of tips) {
      const tz = trailAt(fx);
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const x = Math.round(P.mix(0, fx, t)) + 1;
        const z = Math.round(P.mix(8, tz, t));
        const y = 2 + Math.round(Math.sin(t * Math.PI) * 1.7) + (k > 18 ? 1 : 0);
        g.set(x, y, z, k > 21 ? C.goldLight : (k % 3 === 0 ? C.gold : C.grass6));
        if (k % 4 === 0) g.set(x, y + 1, z, C.gold2);
      }
    }
    return { mesh: VOX.meshLocal(g, 1, pivot),
             mirror: () => VOX.meshLocal(mirrorX(g), 1, [g.sx - 1 - pivot[0], pivot[1], pivot[2]]) };
  }

  function buildTailSegment(index) {
    const g = new VoxelGrid(9, 7, 9);
    const px = 4, py = 3, pz = 3;
    const r = Math.max(1.1, 2.5 - index * 0.32);
    for (let z = 0; z <= 5; z++) {
      const rr = Math.max(0.8, r * (1 - z * 0.07));
      for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++)
        for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
          if (dx * dx + dy * dy > rr * rr + 0.3) continue;
          const c = dy < -0.5 ? C.sand2 : ((dx + dy + z + index) & 1 ? C.grass5 : C.grass6);
          g.set(px + dx, py + dy, pz + z, c);
        }
      g.set(px, py + Math.ceil(rr) + 1, pz + z, z % 2 === 0 ? C.gold : C.goldLight);
    }
    if (index === 4) {
      // Golden tail plume and warm fin blades.
      g.box(px - 1, py - 1, pz + 6, px + 1, py + 1, pz + 8, C.gold);
      g.set(px, py + 2, pz + 9, C.goldLight);
      g.set(px - 2, py, pz + 8, C.accentOrange);
      g.set(px + 2, py, pz + 8, C.accentOrange);
    }
    return VOX.meshLocal(g, 1, [px, py, pz]);
  }

  function buildTailFin() {
    const g = new VoxelGrid(17, 13, 18);
    const px = 8, py = 6, pz = 3;
    // Strong diamond fan fin with gold spine and warm contrasting lobes.
    for (let z = 0; z <= 12; z++) {
      const w = Math.round(Math.sin(z / 12 * Math.PI) * 5.2);
      const h = Math.round(Math.sin(z / 12 * Math.PI) * 4.0);
      for (let dx = -w; dx <= w; dx++)
        for (let dy = -h; dy <= h; dy++) {
          if (Math.abs(dx) / Math.max(1, w) + Math.abs(dy) / Math.max(1, h) > 1.15) continue;
          const edge = Math.abs(dx) >= w - 1 || Math.abs(dy) >= h - 1;
          let c = edge ? C.goldLight : ((dx + dy + z) & 1 ? C.accentOrange : C.bannerCrimson);
          if (Math.abs(dx) <= 1) c = C.gold;
          g.set(px + dx, py + dy, pz + z, c);
        }
      g.set(px, py + h + 1, pz + z, C.goldLight); // dorsal gold filament
    }
    g.set(px, py, pz + 13, C.goldLight);
    return VOX.meshLocal(g, 1, [px, py, pz]);
  }

  function build() {
    const inner = buildInnerWing();
    const outer = buildOuterWing();
    return {
      body: buildBody(),
      neck: buildNeckHead(),
      wingInnerR: inner.mesh,
      wingInnerL: inner.mirror(),
      wingOuterR: outer.mesh,
      wingOuterL: outer.mirror(),
      tail: [0, 1, 2, 3, 4].map(buildTailSegment),
      fin: buildTailFin()
    };
  }

  global.SM.DRAGON = { build };
})(window);
