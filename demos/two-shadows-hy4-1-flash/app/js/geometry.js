// Geometry construction: intersection of two orthogonal silhouette extrusions.
//
// World axes:
//   x > 0 into the room, away from the left wall (plane x = 0)
//   y > 0 upward from the floor (plane y = 0)
//   z > 0 into the room, away from the right wall (plane z = 0)
//
// The left light shines along -x and projects onto x = 0; from inside the room
// increasing z appears to the LEFT on that wall, so left-wall column 0 sits at
// the largest z. The right light shines along -z onto z = 0; increasing x
// appears to the RIGHT there, so right-wall column 0 sits at the smallest x.
// Both words therefore read left-to-right without mirroring.

import { ROWS, wordMask } from './alphabet.js';
export { ROWS };

export const CELL = 0.16;
export const CENTER = 3.0;       // x/z center of both shadow bands
export const Y_CENTER = 1.56;    // vertical center of the 7-row band
export const WALL_W = 12.0;
export const WALL_H = 8.5;
export const LIGHT_NEAR = 0.0;
export const LIGHT_FAR = 10.0;
export const MAX_ANGLE_DISPLAY = 180;

export function origins(colsLeft, colsRight) {
  return {
    x0: CENTER - (colsRight * CELL) / 2,
    y0: Y_CENTER - (ROWS * CELL) / 2,
    z0: CENTER - (colsLeft * CELL) / 2,
  };
}

export function buildSceneData(leftWord, rightWord) {
  const left = wordMask(leftWord);
  const right = wordMask(rightWord);
  const colsLeft = left[0].length;
  const colsRight = right[0].length;
  const o = origins(colsLeft, colsRight);

  const leftCenters = [];
  const rightCenters = [];
  for (let r = 0; r < ROWS; r++) {
    leftCenters[r] = [];
    rightCenters[r] = [];
    const y = o.y0 + (r + 0.5) * CELL;
    for (let cl = 0; cl < colsLeft; cl++) {
      const iz = colsLeft - 1 - cl;
      leftCenters[r][cl] = [0, y, o.z0 + (iz + 0.5) * CELL];
    }
    for (let cr = 0; cr < colsRight; cr++) {
      rightCenters[r][cr] = [o.x0 + (cr + 0.5) * CELL, y, 0];
    }
  }

  return { left, right, colsLeft, colsRight, ...o, leftCenters, rightCenters };
}

// Occupancy grid: occupied[iy][ix][iz] === true
export function buildOccupancy(sceneData, layer = 0) {
  const { left, right, colsLeft, colsRight } = sceneData;
  const occ = Array.from({ length: ROWS }, () =>
    Array.from({ length: colsRight }, () => Array(colsLeft).fill(false))
  );
  for (let iy = 0; iy < ROWS; iy++) {
    if (layer !== 0 && iy !== layer - 1) continue;
    for (let ix = 0; ix < colsRight; ix++) {
      if (!right[iy][ix]) continue;
      for (let iz = 0; iz < colsLeft; iz++) {
        // left column cl corresponds to iz = colsLeft - 1 - cl
        if (left[iy][colsLeft - 1 - iz]) occ[iy][ix][iz] = true;
      }
    }
  }
  return occ;
}

const FACES = [
  // outward normal, four lattice corners (unit cube at ix,iy,iz)
  { n: [1, 0, 0], d: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], d: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], d: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], d: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], d: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], d: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

export function extractMesh(sceneData, layer = 0) {
  const occ = buildOccupancy(sceneData, layer);
  const { colsLeft, colsRight, x0, y0, z0 } = sceneData;
  const positions = [];
  const normals = [];
  const quads = [];
  const triangles = [];
  const layerCounts = new Array(ROWS).fill(0);

  function isSolid(ix, iy, iz) {
    return (
      iy >= 0 && iy < ROWS &&
      ix >= 0 && ix < colsRight &&
      iz >= 0 && iz < colsLeft &&
      occ[iy][ix][iz]
    );
  }

  for (let iy = 0; iy < ROWS; iy++) {
    for (let ix = 0; ix < colsRight; ix++) {
      for (let iz = 0; iz < colsLeft; iz++) {
        if (!occ[iy][ix][iz]) continue;
        layerCounts[iy]++;
        for (const face of FACES) {
          const nx = ix + face.d[0];
          const ny = iy + face.d[1];
          const nz = iz + face.d[2];
          if (isSolid(nx, ny, nz)) continue;
          const base = positions.length / 3;
          for (const c of face.corners) {
            positions.push(
              x0 + (ix + c[0]) * CELL,
              y0 + (iy + c[1]) * CELL,
              z0 + (iz + c[2]) * CELL
            );
            normals.push(face.n[0], face.n[1], face.n[2]);
          }
          quads.push([base, base + 1, base + 2, base + 3]);
          triangles.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    quads,
    triangles: new Uint32Array(triangles),
    voxelCount: layerCounts.reduce((a, b) => a + b, 0),
    faceCount: quads.length,
    layerCounts,
  };
}

// OBJ of the aligned (0 degree) pose. Vertices are duplicated per quad so each
// face keeps a flat normal. Separate disconnected components are ordinary in OBJ.
export function buildOBJ(mesh, leftWord, rightWord) {
  const lines = [
    '# Two Shadows - aligned pose (rotation 0 degrees)',
    `# Left wall shadow: ${leftWord}   Right wall shadow: ${rightWord}`,
    '# Voxel-grid sculpture. It may consist of separate pieces.',
    `o TwoShadows_${leftWord}_${rightWord}`,
  ];
  const p = mesh.positions;
  const n = mesh.normals;
  for (let i = 0; i < p.length; i += 3) {
    lines.push(
      `v ${p[i].toFixed(6)} ${p[i + 1].toFixed(6)} ${p[i + 2].toFixed(6)}`
    );
  }
  for (let i = 0; i < n.length; i += 3) {
    lines.push(`vn ${n[i].toFixed(6)} ${n[i + 1].toFixed(6)} ${n[i + 2].toFixed(6)}`);
  }
  mesh.quads.forEach((q, f) => {
    const k = f * 4 + 1;
    lines.push(`f ${k}//${k} ${k + 1}//${k + 1} ${k + 2}//${k + 2} ${k + 3}//${k + 3}`);
  });
  return lines.join('\n') + '\n';
}

// Column-major rotation about the vertical axis through the sculpture center.
export function rotationMatrix(deg) {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cx = CENTER;
  const cz = CENTER;
  const tx = cx - (c * cx + s * cz);
  const tz = cz - (-s * cx + c * cz);
  return new Float32Array([
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    tx, 0, tz, 1,
  ]);
}

export function rotatePoint(p, deg) {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = p[0] - CENTER;
  const dz = p[2] - CENTER;
  return [
    CENTER + c * dx + s * dz,
    p[1],
    CENTER - s * dx + c * dz,
  ];
}
