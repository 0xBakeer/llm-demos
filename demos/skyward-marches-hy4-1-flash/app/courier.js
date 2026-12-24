/* Optional dragon courier run: luminous gold hoops across open sky. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const C = P.C;
  const VOX = global.SM.VOX;
  const VoxelGrid = VOX.VoxelGrid;

  const RAW = [
    [-150, 72, 175],  // 1 open sky approach
    [-72,  54, 108],  // 2 swoop past Aurelia's town
    [ 22,  44,  88],  // 3 sweep south of the viaduct
    [112,  36,  76],  // 4 past the viaduct arches
    [162,  64,  -8],  // 5 climb around the east shore
    [ 86, 104, -94],  // 6 circle north of the castle spires
    [-62,  96, -76],  // 7 around the west towers
    [-108, 70,  42],  // 8 return over open sky
    [-164, 78, 130]   // 9 finish
  ];
  function norm(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  const GATES = RAW.map((pos, i) => {
    const prev = RAW[Math.max(0, i - 1)], next = RAW[Math.min(RAW.length - 1, i + 1)];
    const d = (i === 0) ? [next[0] - pos[0], next[1] - pos[1], next[2] - pos[2]]
                        : [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]];
    return { pos, normal: norm(d) };
  });
  const LAUNCH = [-225, 84, 240];
  const RADIUS = 44;
  const PASS_RADIUS = 40;

  // Shared luminous voxel hoop mesh (ring lies in local XY, faces local -Z).
  function buildHoopMesh() {
    const scale = 2.75;
    const g = new VoxelGrid(36, 36, 6);
    const cx = 18, cy = 18, cz = 3, r = 16;
    for (let a = 0; a < 240; a++) {
      const th = a / 240 * Math.PI * 2;
      const x = Math.round(cx + Math.cos(th) * r);
      const y = Math.round(cy + Math.sin(th) * r);
      for (let dz = 2; dz <= 4; dz++)
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++) {
            const d = Math.hypot(dx, dy);
            if (d > 1.45 || (dx === 0 && dy === 0 && dz !== 3)) continue;
            let c = (a % 20 < 3) ? C.windowBright : (dz === 3 ? C.goldLight : C.gold);
            if (a % 60 < 5) c = (a < 60 || a > 180) ? C.bannerBlue : C.bannerCrimson;
            g.set(x + dx, y + dy, dz, c);
          }
    }
    return VOX.meshLocal(g, scale, [cx, cy, cz]);
  }

  // Shared golden directional chevron pointing toward the next gate.
  function buildChevronMesh() {
    const g = new VoxelGrid(11, 7, 9);
    const px = 5, py = 3, pz = 5;
    for (let s = 0; s <= 4; s++) {
      g.set(px - s, py, pz - s, s > 2 ? C.goldLight : C.gold);
      g.set(px + s, py, pz - s, s > 2 ? C.goldLight : C.gold);
      g.set(px - s, py + 1, pz - s, C.windowBright);
      g.set(px + s, py + 1, pz - s, C.windowBright);
      g.set(px, py, pz - s - 1, C.goldLight);
    }
    return VOX.meshLocal(g, 1, [px, py, pz]);
  }

  global.SM.COURIER = { GATES, LAUNCH, RADIUS, PASS_RADIUS, buildHoopMesh, buildChevronMesh, norm };
})(window);
