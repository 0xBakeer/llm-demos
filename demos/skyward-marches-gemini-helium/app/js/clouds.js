// Sculpted fluffy terraced voxel cumulus clouds carefully kept low & wide
// so the castle spires, Cloudspan arches, and distant kingdoms stay razor-clear.

import { mulberry32 } from './math.js';

function appendBox(pos, norm, col, x0, y0, z0, x1, y1, z1, tint) {
  const faces = [
    { n: [0, 1, 0], c: [1.0, 0.99, 0.97], v: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] },
    { n: [0, -1, 0], c: [0.74, 0.80, 0.90], v: [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]] },
    { n: [1, 0, 0], c: [0.95, 0.94, 0.92], v: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
    { n: [-1, 0, 0], c: [0.86, 0.88, 0.92], v: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]] },
    { n: [0, 0, 1], c: [0.93, 0.93, 0.93], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
    { n: [0, 0, -1], c: [0.84, 0.87, 0.92], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
  ];
  for (const f of faces) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const p = f.v[k];
      pos.push(p[0], p[1], p[2]);
      norm.push(f.n[0], f.n[1], f.n[2]);
      col.push(f.c[0] * tint, f.c[1] * tint, f.c[2] * tint);
    }
  }
}

// Sculpt a charming flat-bottomed stepped cumulus cloud with soft rounded crown puffs
function appendCloudCluster(outPos, outNorm, outCol, cx, cy, cz, scale, seed) {
  const rng = mulberry32(seed);
  // Wide soft base pillows (2-3 stepped lobes)
  const lobes = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < lobes; i++) {
    const px = (i === 0 ? 0 : (rng() - 0.5) * 2.2) * scale;
    const pz = (i === 0 ? 0 : (rng() - 0.5) * 1.4) * scale;
    const sx = (0.55 + rng() * 0.45) * scale;
    const sz = (0.48 + rng() * 0.42) * scale;
    const baseH = (0.18 + rng() * 0.14) * scale;
    const tint = 0.95 + rng() * 0.05;
    // Flat bottom base tier
    appendBox(outPos, outNorm, outCol, cx + px - sx, cy, cz + pz - sz, cx + px + sx, cy + baseH, cz + pz + sz, tint);
    // Stepped rounded middle tier
    const s2x = sx * 0.72, s2z = sz * 0.72, h2 = baseH * 1.65;
    appendBox(outPos, outNorm, outCol, cx + px - s2x, cy + baseH, cz + pz - s2z, cx + px + s2x, cy + h2, cz + pz + s2z, tint);
    // Delicate billowy crown tuft
    if (rng() > 0.25) {
      const s3x = sx * 0.42, s3z = sz * 0.42, h3 = h2 + (0.14 + rng() * 0.14) * scale;
      appendBox(outPos, outNorm, outCol, cx + px - s3x, cy + h2, cz + pz - s3z, cx + px + s3x, cy + h3, cz + pz + s3z, 1.0);
    }
  }
}

export function buildCloudSystem() {
  const rng = mulberry32(777333);
  const layerA = { pos: [], norm: [], col: [], speed: [1.8, 0, -0.5] };
  const layerB = { pos: [], norm: [], col: [], speed: [1.0, 0, 0.35] };

  // Hand-placed picturesque lower clouds cradling waterfalls & distant valleys
  // Deliberately kept BELOW castle horizon line so luminous blue sky shines behind the spires!
  // Sculpted sun-edged drifting cloud banks breaking up the lower cloud sea with crisp terraced volume
  const framedClouds = [
    [-112, -92, 42, 24],
    [-68, -104, 58, 26],
    [-156, -84, 18, 22],
    [-82, -112, -24, 28],
    [-28, -126, 88, 26],
    [68, -138, 102, 26],
    [138, -112, 54, 25],
    [210, -108, -18, 24],
    [-205, -116, 76, 26],
    [-265, -98, -12, 24],
    [-155, -128, -115, 28],
    [-40, -136, -155, 26],
    [118, -132, -135, 28],
    [205, -126, -145, 26],
    [285, -118, 92, 28],
    [-315, -122, 128, 26],
  ];
  framedClouds.forEach(([x, y, z, s], i) => {
    const dst = i % 2 === 0 ? layerA : layerB;
    appendCloudCluster(dst.pos, dst.norm, dst.col, x, y, z, s, 1000 + i * 19);
  });

  // Ring of 48 soft cumulus banks drifting far across miles of sky
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2 + (rng() - 0.5) * 0.2;
    const dist = 360 + rng() * 960;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    // Keep most clouds swirling low below the floating islands; a few delicate high banks far off
    const y = rng() > 0.2 ? (-162 + rng() * 88) : (128 + rng() * 115);
    // Keep opening castle backdrop corridor crystal clear
    if (z < -120 && z > -550 && Math.abs(x) < 260 && y > -40) continue;
    const s = 18 + rng() * 24;
    const dst = i % 2 === 0 ? layerA : layerB;
    appendCloudCluster(dst.pos, dst.norm, dst.col, x, y, z, s, 2000 + i * 31);
  }

  const pack = (layer) => ({
    pos: new Float32Array(layer.pos),
    norm: new Float32Array(layer.norm),
    col: new Float32Array(layer.col),
    count: layer.pos.length / 3,
    speed: layer.speed,
  });

  return {
    layerA: pack(layerA),
    layerB: pack(layerB),
  };
}
