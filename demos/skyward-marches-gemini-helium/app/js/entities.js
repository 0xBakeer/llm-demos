// Dynamic animated voxel entities for The Skyward Marches:
//   - Fleet of 13 detailed flying vessels (Imperial Airships, Merchant Brigantines,
//     Royal Scout Cutters, Agile Sky-Skiffs) on closed orbital/trade routes
//   - Animated windmill sails anchored to world.windmills
//   - Waving castle pennants & harbor banners anchored to world.flags
//   - Rotating Observatory Armillary Sphere & hidden Skyheart Astral Orrery
//   - Soaring articulated voxel bird flocks circling thermal spires
//   - Animated waterfall sheets, mist plumes, foundry steam, petals & rising Skyheart motes

import { VoxelGrid, meshVoxelGrid } from './voxel.js';
import { MAT } from './palette.js';
import { mulberry32, catmullRom3, v3Norm } from './math.js';

// Build reusable high-detail voxel mesh for an Imperial Airship (heading +X)
// Scale = 0.50 with origin = (-25, -14, -10) => world origin offset (-12.5, -7.0, -5.0)
function buildImperialAirshipMesh(accentBalloon, accentBanner) {
  const g = new VoxelGrid(52, 34, 22, -25, -14, -10, 0.50);
  const cz = 10;

  // Solid, sleekly-tapered cream-and-crimson ribbed envelope (centered around y = 21)
  for (let x = 4; x <= 46; x++) {
    const t = (x - 25) / 21.5; // -1..1
    const profile = Math.pow(Math.max(0, 1 - t * t), 0.56);
    if (profile < 0.1) continue;
    const rz = 6.2 * profile;
    const ry = 5.6 * profile;
    const isBand = Math.abs(x - 25) === 1 || Math.abs(x - 14) <= 1 || Math.abs(x - 37) <= 1;
    const isGoldBelt = Math.abs(x - 25) === 0;
    const ri = Math.ceil(rz);
    const ryi = Math.ceil(ry);
    for (let dz = -ri; dz <= ri; dz++) {
      for (let dy = -ryi; dy <= ryi; dy++) {
        const q = (dz * dz) / Math.max(0.1, rz * rz) + (dy * dy) / Math.max(0.1, ry * ry);
        if (q <= 1.0) {
          let mat = MAT.BALLOON_CREAM;
          if (isGoldBelt) mat = MAT.BALLOON_GOLD;
          else if (isBand) mat = accentBalloon;
          else if (Math.abs(dy) <= 1 && Math.abs(dz) > rz * 0.78 && Math.abs(t) < 0.72) mat = MAT.BALLOON_GOLD;
          else if (dy <= -ry * 0.68 && Math.abs(dz) < rz * 0.55) mat = MAT.IVORY_DARK;
          g.set(x, 21 + dy, cz + dz, mat);
        }
      }
    }
  }
  // Pointed gilded bow cap & stern brass rudder cone
  g.fillBox(47, 20, cz - 1, 48, 22, cz + 1, MAT.GOLD);
  g.set(49, 21, cz, MAT.GOLD);
  g.fillBox(2, 20, cz, 3, 22, cz, MAT.BRASS);
  // Sweeping aerodynamic cruciform tail fins (crisp crimson & gold trim)
  for (let dx = 0; dx < 8; dx++) {
    const h = Math.max(2, 7 - Math.floor(dx * 0.65));
    for (let dy = -h; dy <= h; dy++) {
      const m = Math.abs(dy) === h ? MAT.GOLD : accentBalloon;
      g.set(4 + dx, 21 + dy, cz, m);
      if (Math.abs(dy) <= 5) g.set(4 + dx, 21, cz + dy, m);
    }
  }
  // Delicate thin rigging cables connecting envelope equator to gondola rail
  for (const rx of [16, 21, 26, 31, 36]) {
    for (let y = 10; y <= 16; y++) {
      g.set(rx, y, cz - 3, MAT.WOOD_DARK);
      g.set(rx, y, cz + 3, MAT.WOOD_DARK);
    }
  }
  // Sculpted mahogany sky-galleon hull with gracefully curved sheer & bowsprit
  for (let x = 11; x <= 40; x++) {
    const t = (x - 25.5) / 15.0;
    const hw = Math.max(0.7, 3.8 * (1 - t * t * 0.72));
    const hi = Math.round(hw);
    for (let dz = -hi; dz <= hi; dz++) {
      g.set(x, 6, cz + dz, MAT.WOOD_DARK);
      g.set(x, 7, cz + dz, Math.abs(dz) === hi ? MAT.WOOD : MAT.BRIDGE_PLANK);
      if (Math.abs(dz) === hi) {
        g.set(x, 8, cz + dz, x % 4 === 0 ? MAT.GOLD : MAT.WOOD_LIGHT);
        g.set(x, 9, cz + dz, MAT.WOOD);
      }
    }
  }
  // Raised ornate prow & golden bowsprit pointing proudly forward (+X)
  for (let k = 0; k < 5; k++) {
    g.set(41 + k, 8 + Math.floor(k * 0.6), cz, k > 2 ? MAT.GOLD : MAT.WOOD_DARK);
  }
  g.set(45, 11, cz, MAT.LANTERN);
  // Elevated stern quarterdeck & warm glowing captain's cabin windows
  g.fillBox(11, 8, cz - 3, 19, 11, cz + 3, MAT.WOOD);
  g.fillBox(11, 12, cz - 3, 19, 12, cz + 3, MAT.ROOF_BLUE);
  g.set(11, 10, cz - 1, MAT.WIN_GOLD);
  g.set(11, 10, cz + 1, MAT.WIN_GOLD);
  for (const wx of [13, 16]) {
    g.set(wx, 10, cz - 3, MAT.WIN_WARM);
    g.set(wx, 10, cz + 3, MAT.WIN_WARM);
  }
  // Midship cabin & bright banner canopy
  g.fillBox(23, 8, cz - 2, 30, 10, cz + 2, MAT.WOOD_LIGHT);
  g.fillBox(23, 11, cz - 2, 30, 11, cz + 2, accentBanner);
  // Side brass propulsion pods
  for (const s of [-5, 5]) {
    g.fillBox(18, 8, cz + s, 23, 9, cz + s, MAT.BRASS);
    g.set(17, 8, cz + s, MAT.GOLD);
    g.set(24, 8, cz + s, MAT.COPPER);
  }
  // Underside warm lantern glow
  g.set(14, 5, cz, MAT.LANTERN);
  g.set(36, 5, cz, MAT.LANTERN);

  return meshVoxelGrid(g, true).opaque;
}

// Build Merchant Brigantine (cargo skyship)
function buildMerchantMesh(balloonMat, trimMat) {
  const g = new VoxelGrid(28, 22, 14, -14, -8, -7, 0.72);
  const cz = 7;
  for (let x = 3; x <= 24; x++) {
    const t = (x - 13.5) / 11;
    const p = Math.sqrt(Math.max(0, 1 - t * t));
    if (p < 0.16) continue;
    const rx = 4.6 * p, ry = 4.0 * p;
    for (let dz = -Math.ceil(rx); dz <= Math.ceil(rx); dz++) {
      for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
        const q = (dz * dz) / (rx * rx) + (dy * dy) / (ry * ry);
        if (q <= 1 && q >= 0.45) {
          g.set(x, 14 + dy, cz + dz, x % 5 === 0 ? trimMat : balloonMat);
        }
      }
    }
  }
  for (const rx of [9, 14, 19]) {
    for (let y = 7; y <= 11; y++) {
      g.set(rx, y, cz - 2, MAT.WOOD_DARK);
      g.set(rx, y, cz + 2, MAT.WOOD_DARK);
    }
  }
  g.fillBox(7, 4, cz - 2, 20, 6, cz + 2, MAT.WOOD);
  g.fillBox(9, 7, cz - 1, 13, 8, cz + 1, MAT.BANNER_SAFFRON);
  g.fillBox(15, 7, cz - 1, 18, 7, cz + 1, MAT.BANNER_TEAL);
  g.set(21, 6, cz, MAT.LANTERN);
  g.set(6, 6, cz, MAT.WIN_WARM);
  return meshVoxelGrid(g, true).opaque;
}

// Build agile winged Sky-Skiff (sail boat gliding on sky-crystals!)
function buildSkiffMesh(sailMat) {
  const g = new VoxelGrid(18, 16, 12, -9, -4, -6, 0.62);
  const cz = 6;
  // Sleek timber boat hull
  for (let x = 2; x <= 15; x++) {
    const t = (x - 8.5) / 7;
    const hw = Math.max(0.5, 2.2 * (1 - t * t));
    for (let dz = -Math.round(hw); dz <= Math.round(hw); dz++) {
      g.set(x, 3, cz + dz, MAT.WOOD_DARK);
      g.set(x, 4, cz + dz, MAT.WOOD_LIGHT);
    }
  }
  // Glowing sky-crystal keel stone holding it aloft!
  g.set(8, 2, cz, MAT.CRYSTAL_CYAN);
  g.set(9, 2, cz, MAT.CRYSTAL_CYAN);
  // Mast & curved lateen canvas sail
  g.fillBox(9, 4, cz, 9, 13, cz, MAT.WOOD_DARK);
  for (let y = 7; y <= 13; y++) {
    const span = Math.max(1, Math.round((y - 6) * 0.6));
    for (let dx = -span; dx <= 2; dx++) {
      g.set(9 + dx, y, cz, y % 3 === 0 ? MAT.BANNER_WHITE : sailMat);
    }
  }
  // Small glowing bow lantern
  g.set(16, 5, cz, MAT.LANTERN);
  return meshVoxelGrid(g, true).opaque;
}

// Build reusable spinning windmill 4-blade sail mesh (centered at origin, facing +Z)
function buildWindmillSailMesh() {
  const g = new VoxelGrid(26, 26, 4, -13, -13, -1, 0.9);
  const c = 13;
  g.fillBox(c - 1, c - 1, 0, c + 1, c + 1, 2, MAT.WOOD_DARK);
  // 4 lattice arms + warm cream canvas sails
  const armLen = 11;
  for (let i = 2; i <= armLen; i++) {
    // +Y arm
    g.set(c, c + i, 1, MAT.WOOD_DARK);
    if (i >= 4) { g.set(c + 1, c + i, 1, MAT.BALLOON_CREAM); g.set(c + 2, c + i, 1, i % 3 === 0 ? MAT.BANNER_GOLD : MAT.BALLOON_CREAM); }
    // -Y arm
    g.set(c, c - i, 1, MAT.WOOD_DARK);
    if (i >= 4) { g.set(c - 1, c - i, 1, MAT.BALLOON_CREAM); g.set(c - 2, c - i, 1, i % 3 === 0 ? MAT.BANNER_GOLD : MAT.BALLOON_CREAM); }
    // +X arm
    g.set(c + i, c, 1, MAT.WOOD_DARK);
    if (i >= 4) { g.set(c + i, c - 1, 1, MAT.BALLOON_CREAM); g.set(c + i, c - 2, 1, i % 3 === 0 ? MAT.BANNER_GOLD : MAT.BALLOON_CREAM); }
    // -X arm
    g.set(c - i, c, 1, MAT.WOOD_DARK);
    if (i >= 4) { g.set(c - i, c + 1, 1, MAT.BALLOON_CREAM); g.set(c - i, c + 2, 1, i % 3 === 0 ? MAT.BANNER_GOLD : MAT.BALLOON_CREAM); }
  }
  return meshVoxelGrid(g, true).opaque;
}

// Build radiant glowing Skyheart Crystal Core (octahedral voxel jewel!)
function buildSkyheartCoreMesh() {
  const g = new VoxelGrid(18, 22, 18, -9, -11, -9, 0.85);
  const c = 9, cy = 11;
  for (let dy = -7; dy <= 7; dy++) {
    const r = (1 - Math.abs(dy) / 7.5) * 4.8;
    const ri = Math.ceil(r);
    for (let dz = -ri; dz <= ri; dz++) {
      for (let dx = -ri; dx <= ri; dx++) {
        if (Math.abs(dx) + Math.abs(dz) <= r + 0.3) {
          const edge = Math.abs(dx) + Math.abs(dz) > r - 0.8;
          g.set(c + dx, cy + dy, c + dz, edge ? MAT.CRYSTAL_CYAN : MAT.ASTRAL_CORE);
        }
      }
    }
  }
  return meshVoxelGrid(g, true).opaque;
}

// Build rotating golden brass gimbal ring (for both Observatory & Skyheart)
function buildArmillaryRingMesh(radius = 12, mat = MAT.GOLD, accent = MAT.CRYSTAL_CYAN) {
  const size = Math.ceil(radius * 2 + 5);
  const mid = Math.floor(size * 0.5);
  const g = new VoxelGrid(size, 4, size, -mid, -2, -mid, 0.85);
  const ri = Math.ceil(radius);
  for (let dz = -ri; dz <= ri; dz++) {
    for (let dx = -ri; dx <= ri; dx++) {
      const d = Math.hypot(dx, dz);
      if (d >= radius - 1.1 && d <= radius + 0.2) {
        const cardinal = (Math.abs(dx) <= 1 || Math.abs(dz) <= 1);
        g.set(mid + dx, 1, mid + dz, cardinal ? accent : mat);
        g.set(mid + dx, 2, mid + dz, mat);
      }
    }
  }
  return meshVoxelGrid(g, true).opaque;
}

export function buildDynamicEntities(world) {
  // Shared vessel meshes
  const imperialCrimson = buildImperialAirshipMesh(MAT.BALLOON_RED, MAT.BANNER_RED);
  const imperialBlue = buildImperialAirshipMesh(MAT.BALLOON_BLUE, MAT.BANNER_BLUE);
  const merchantGold = buildMerchantMesh(MAT.BALLOON_GOLD, MAT.BANNER_RED);
  const merchantTeal = buildMerchantMesh(MAT.BALLOON_TEAL, MAT.BALLOON_GOLD);
  const skiffRed = buildSkiffMesh(MAT.BANNER_RED);
  const skiffGold = buildSkiffMesh(MAT.BANNER_GOLD);
  const skiffBlue = buildSkiffMesh(MAT.BANNER_BLUE);
  const windmillMesh = buildWindmillSailMesh();
  const skyheartCore = buildSkyheartCoreMesh();
  const ringLarge = buildArmillaryRingMesh(11, MAT.GOLD, MAT.CRYSTAL_CYAN);
  const ringMed = buildArmillaryRingMesh(8.2, MAT.BRASS, MAT.CRYSTAL_GOLD);
  const ringObs = buildArmillaryRingMesh(9.0, MAT.BRASS, MAT.CRYSTAL_CYAN);

  // Hand-directed flight routes! Note: Vessel 0 ("The Sovereign") starts at t=0
  // right inside our Atlas Cover opening shot crossing the luminous sky gap!
  const vessels = [
    {
      name: 'The Sovereign',
      mesh: imperialCrimson,
      scale: 1.48,
      period: 96,
      tOffset: 0.0,
      bobAmp: 0.9,
      // Opens broadside across the right luminous sky gap for an iconic atlas cover silhouette!
      route: [
        [38, 48, 54],
        [72, 52, 82],
        [98, 38, 22],
        [74, 34, -48],
        [-38, 48, -96],
        [-148, 26, -42],
        [-138, 30, 56],
        [-64, 46, 72],
      ],
    },
    {
      name: 'Cloudbearer',
      mesh: imperialBlue,
      scale: 1.24,
      period: 112,
      tOffset: 0.14,
      bobAmp: 1.1,
      route: [
        [-188, 22, 118],
        [-112, 48, 212],
        [82, 24, 184],
        [240, 38, 96],
        [205, 58, -110],
        [-25, 76, -210],
        [-225, 42, -135],
        [-258, 12, 28],
      ],
    },
    {
      name: 'Amber Trader',
      mesh: merchantGold,
      scale: 1.18,
      period: 120,
      tOffset: 0.05,
      bobAmp: 0.9,
      route: [
        [115, 4, 162],
        [295, 22, 198],
        [465, 56, 205],
        [445, 72, 118],
        [242, 34, 46],
        [92, 12, 92],
      ],
    },
    {
      name: 'Gale Merchant',
      mesh: merchantTeal,
      scale: 1.15,
      period: 132,
      tOffset: 0.35,
      bobAmp: 0.9,
      route: [
        [-162, -6, 225],
        [-42, -16, 365],
        [88, -12, 490],
        [168, 4, 412],
        [52, -10, 260],
        [-125, -4, 185],
      ],
    },
    {
      name: 'Frost Patrol',
      mesh: imperialBlue,
      scale: 1.1,
      period: 138,
      tOffset: 0.22,
      bobAmp: 0.8,
      route: [
        [-130, 126, -380],
        [-260, 142, -490],
        [-140, 134, -640],
        [60, 128, -510],
        [185, 138, -320],
        [45, 118, -260],
      ],
    },
    {
      name: 'Verdant Courier',
      mesh: merchantTeal,
      scale: 1.18,
      period: 126,
      tOffset: 0.55,
      bobAmp: 1.0,
      route: [
        [-280, 16, 85],
        [-445, 36, -30],
        [-510, 52, -145],
        [-380, 48, -195],
        [-245, 22, -40],
      ],
    },
    // Docked Merchant Airship gently bobbing alongside Verdant Port's long east boarding pier (shared mesh!)
    {
      name: 'Verdant Berth',
      mesh: merchantGold,
      scale: 1.72,
      docked: true,
      dockPos: [-494, 29, -182],
      dockYaw: 0.0,
      bobAmp: 0.85,
      tOffset: 0.4,
    },
    // 6 nimble Sky-Skiffs darting around towns, docks, and blossom orchards
    { name: 'Skiff I', mesh: skiffRed, scale: 1.0, period: 42, tOffset: 0.0, bobAmp: 0.7, route: [[10, 10, 68], [52, 8, 52], [44, 16, -24], [-68, 22, -26], [-82, 16, 52], [-28, 12, 72]] },
    { name: 'Skiff II', mesh: skiffGold, scale: 1.0, period: 48, tOffset: 0.3, bobAmp: 0.7, route: [[-155, -8, 150], [-110, 4, 118], [-62, 6, 88], [-120, -2, 178]] },
    { name: 'Skiff III', mesh: skiffBlue, scale: 0.96, period: 54, tOffset: 0.15, bobAmp: 0.8, route: [[110, 42, -110], [182, 46, -155], [160, 40, -205], [96, 38, -162]] },
    { name: 'Skiff IV', mesh: skiffGold, scale: 0.95, period: 50, tOffset: 0.6, bobAmp: 0.65, route: [[140, 2, 145], [202, 4, 138], [218, -2, 92], [156, 2, 88]] },
    { name: 'Skiff V', mesh: skiffRed, scale: 1.0, period: 60, tOffset: 0.45, bobAmp: 0.75, route: [[225, 138, -255], [308, 148, -270], [312, 140, -335], [242, 136, -328]] },
    { name: 'Skiff VI', mesh: skiffBlue, scale: 1.0, period: 66, tOffset: 0.8, bobAmp: 0.7, route: [[-128, -2, 34], [-178, 22, 22], [-186, 20, -28], [-120, 22, -10]] },
    // One mysterious tiny golden ferry gliding quietly beneath Highspire near the cavern lip!
    { name: 'Abyssal Ferry', mesh: skiffGold, scale: 1.05, period: 58, tOffset: 0.1, bobAmp: 0.6, route: [[28, -88, 36], [42, -92, -18], [-32, -88, -22], [-34, -92, 34]] },
  ];

  // Sample closed Catmull-Rom spline route
  const sampleRoute = (route, u) => {
    const n = route.length;
    const f = (((u % 1) + 1) % 1) * n;
    const i = Math.floor(f);
    const t = f - i;
    const p0 = route[(i - 1 + n) % n];
    const p1 = route[i];
    const p2 = route[(i + 1) % n];
    const p3 = route[(i + 2) % n];
    return catmullRom3(p0, p1, p2, p3, t);
  };

  // Compute position, yaw, pitch, roll at time t for a vessel
  const getVesselTransform = (v, t) => {
    if (v.docked) {
      return {
        pos: [v.dockPos[0], v.dockPos[1] + Math.sin(t * 1.15 + v.tOffset) * v.bobAmp, v.dockPos[2]],
        yaw: v.dockYaw + Math.sin(t * 0.45) * 0.03,
        pitch: Math.sin(t * 0.8 + 1.1) * 0.025,
        roll: Math.sin(t * 0.95) * 0.04,
      };
    }
    const u = (t / v.period + v.tOffset) % 1;
    const p = sampleRoute(v.route, u);
    const pNext = sampleRoute(v.route, u + 0.004);
    const pAhead = sampleRoute(v.route, u + 0.014);
    const dx = pNext[0] - p[0], dy = pNext[1] - p[1], dz = pNext[2] - p[2];
    const dx2 = pAhead[0] - pNext[0], dz2 = pAhead[2] - pNext[2];
    const yaw = Math.atan2(-dz, dx); // mesh faces +X
    const yawAhead = Math.atan2(-dz2, dx2);
    let dyaw = yawAhead - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const horiz = Math.hypot(dx, dz) || 1;
    const pitch = Math.atan2(dy, horiz) * 0.45 + Math.sin(t * 0.8 + v.tOffset * 20) * 0.025;
    const roll = Math.max(-0.22, Math.min(0.22, dyaw * 1.4)) + Math.sin(t * 1.1 + v.tOffset * 13) * 0.03;
    const bob = Math.sin(t * 1.3 + v.tOffset * 17) * v.bobAmp;
    return { pos: [p[0], p[1] + bob, p[2]], yaw, pitch, roll };
  };

  // Bird flocks circling thermals around the Crown Spire, Cloudspan, and Alpine Peaks
  const rng = mulberry32(998877);
  const birds = [];
  const flockCenters = [
    { c: [-11, 86, -18], r: 34, count: 16, ySpan: 12 },
    { c: [-88, 34, 18], r: 28, count: 12, ySpan: 8 },
    { c: [34, 24, 38], r: 22, count: 10, ySpan: 14 },
    { c: [142, 48, -152], r: 28, count: 10, ySpan: 10 },
    { c: [275, 148, -295], r: 32, count: 12, ySpan: 12 },
    { c: [-202, 18, 165], r: 30, count: 10, ySpan: 10 },
  ];
  for (const fl of flockCenters) {
    for (let i = 0; i < fl.count; i++) {
      birds.push({
        cx: fl.c[0], cy: fl.c[1] + (rng() - 0.5) * fl.ySpan, cz: fl.c[2],
        r: fl.r * (0.65 + rng() * 0.75),
        speed: (0.28 + rng() * 0.25) * (rng() > 0.5 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        flapSpeed: 6.5 + rng() * 3.5,
        scale: 0.75 + rng() * 0.45,
      });
    }
  }

  // Particle emitters data (mist plumes, petals, golden Sanctuary motes, foundry steam)
  const particles = [];
  // Lush billowing white Cloudfall spray & foam plumes dissolving into the rolling cloud sea
  for (const wf of world.waterfalls) {
    if (wf.height > 40) {
      const isHero = wf.width >= 6.0;
      const baseCount = isHero ? 26 : 16;
      for (let i = 0; i < baseCount; i++) {
        particles.push({
          kind: 'mist',
          ox: wf.pos[0] + (rng() - 0.5) * wf.width * 2.8,
          oy: wf.pos[1] - wf.height + 14 + rng() * 68,
          oz: wf.pos[2] + (rng() - 0.5) * 18,
          phase: rng(),
          speed: 0.14 + rng() * 0.12,
          size: (isHero ? 22 : 15) + rng() * (isHero ? 24 : 16),
          col: [1.0, 0.99, 0.96],
        });
      }
      // Mid-cascade drifting spray veil
      for (let i = 0; i < (isHero ? 14 : 6); i++) {
        particles.push({
          kind: 'mist',
          ox: wf.pos[0] + (rng() - 0.5) * wf.width * 1.4,
          oy: wf.pos[1] - 18 - rng() * (wf.height * 0.6),
          oz: wf.pos[2] + 2 + rng() * 6,
          phase: rng(),
          speed: 0.24 + rng() * 0.14,
          size: 8 + rng() * 11,
          col: [0.98, 0.99, 1.0],
        });
      }
      // Upper lip splash droplets
      for (let i = 0; i < (isHero ? 12 : 6); i++) {
        particles.push({
          kind: 'mist',
          ox: wf.pos[0] + (rng() - 0.5) * wf.width * 1.15,
          oy: wf.pos[1] - 5 + rng() * 7,
          oz: wf.pos[2] + 1 + rng() * 4,
          phase: rng(),
          speed: 0.36 + rng() * 0.2,
          size: 5 + rng() * 6,
          col: [1.0, 1.0, 1.0],
        });
      }
    }
  }
  // Cinderforge warm steam puffs
  for (const st of world.smokeStacks) {
    for (let i = 0; i < 12; i++) {
      particles.push({
        kind: 'smoke',
        ox: st.pos[0] + (rng() - 0.5) * 6,
        oy: st.pos[1],
        oz: st.pos[2] + (rng() - 0.5) * 6,
        phase: rng(),
        speed: 0.08 + rng() * 0.07,
        size: 10 + rng() * 16,
        col: st.color,
      });
    }
  }
  // Drifting pink blossom petals over Petalfall Orchards
  for (const pz of world.petalZones) {
    for (let i = 0; i < 24; i++) {
      particles.push({
        kind: 'petal',
        ox: pz.pos[0] + (rng() - 0.5) * pz.radius * 2,
        oy: pz.pos[1] + (rng() - 0.3) * 18,
        oz: pz.pos[2] + (rng() - 0.5) * pz.radius * 2,
        phase: rng(),
        speed: 0.1 + rng() * 0.08,
        size: 0.9 + rng() * 0.7,
        col: rng() > 0.4 ? [0.96, 0.68, 0.78] : [0.99, 0.85, 0.9],
      });
    }
  }
  // Mysterious rising golden/cyan astral motes ascending from the hidden Skyheart Sanctum!
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const rad = rng() * 24;
    particles.push({
      kind: 'mote',
      ox: Math.cos(a) * rad,
      oy: -112,
      oz: 4 + Math.sin(a) * rad,
      phase: rng(),
      speed: 0.06 + rng() * 0.05,
      size: 1.4 + rng() * 1.6,
      col: rng() > 0.45 ? [0.45, 0.95, 1.0] : [1.0, 0.86, 0.48],
    });
  }
  // Drifting golden-emerald & cyan fireflies swirling through the glowing hanging gardens!
  for (let i = 0; i < 64; i++) {
    const isCave = i < 38;
    particles.push({
      kind: 'firefly',
      ox: isCave ? (-22 + rng() * 52) : ((rng() - 0.5) * 44),
      oy: isCave ? (-48 + rng() * 38) : (-78 + rng() * 32),
      oz: isCave ? (10 + rng() * 34) : (4 + (rng() - 0.5) * 42),
      phase: rng(),
      speed: 1.8 + rng() * 2.4,
      size: 1.1 + rng() * 1.3,
      col: rng() > 0.4 ? [0.85, 1.0, 0.46] : (rng() > 0.45 ? [0.45, 0.98, 0.96] : [1.0, 0.84, 0.36]),
    });
  }

  return {
    vessels,
    getVesselTransform,
    windmillMesh,
    skyheartCore,
    ringLarge,
    ringMed,
    ringObs,
    birds,
    particles,
  };
}
