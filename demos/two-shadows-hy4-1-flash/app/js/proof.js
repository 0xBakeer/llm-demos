// Independent verification: parse the final mesh / exported OBJ and cast rays
// from every shadow cell center on both walls along each light direction.
// Nothing here shares the geometry builder's occupancy lookup.

import { ALPHABET, ROWS, validateAlphabet } from './alphabet.js';
import { buildSceneData, extractMesh, buildOBJ, rotatePoint } from './geometry.js';

// Parse OBJ positions, normals and polygon faces (supports v, v/vt, v//vn).
export function parseOBJ(text) {
  const verts = [];
  const faces = [];
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      verts.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const idx = parts.slice(1).map((token) => {
        const v = Number(token.split('/')[0]);
        return v < 0 ? verts.length + v : v - 1;
      });
      if (idx.every((i) => Number.isInteger(i) && i >= 0 && i < verts.length)) {
        faces.push(idx);
      }
    }
  }
  return { verts, faces };
}

// Flatten polygons into triangles with axis-aligned bounds for fast rejection.
export function prepareTriangles(tris) {
  // tris: array of [p0, p1, p2] points or { verts, faces } from parseOBJ
  let list = tris;
  if (tris && tris.verts && tris.faces) {
    list = [];
    for (const face of tris.faces) {
      for (let k = 1; k + 1 < face.length; k++) {
        list.push([tris.verts[face[0]], tris.verts[face[k]], tris.verts[face[k + 1]]]);
      }
    }
  }
  const coords = new Float64Array(list.length * 9);
  const bounds = new Float64Array(list.length * 6);
  for (let t = 0; t < list.length; t++) {
    const tri = list[t];
    const c = t * 9;
    const b = t * 6;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let k = 0; k < 3; k++) {
      const p = tri[k];
      coords[c + k * 3] = p[0];
      coords[c + k * 3 + 1] = p[1];
      coords[c + k * 3 + 2] = p[2];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    bounds[b] = minX; bounds[b + 1] = minY; bounds[b + 2] = minZ;
    bounds[b + 3] = maxX; bounds[b + 4] = maxY; bounds[b + 5] = maxZ;
  }
  return { coords, bounds, count: list.length };
}

export function trianglesFromMesh(mesh) {
  const p = mesh.positions;
  const idx = mesh.triangles;
  const list = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    list.push([
      [p[a], p[a + 1], p[a + 2]],
      [p[b], p[b + 1], p[b + 2]],
      [p[c], p[c + 1], p[c + 2]],
    ]);
  }
  return list;
}

// Moller-Trumbore, double-sided, ray origin on the wall pointing into the room.
function hitAny(ox, oy, oz, axis, prepared) {
  const { coords, bounds, count } = prepared;
  // axis 0: ray +x (fixed y,z); axis 2: ray +z (fixed x,y)
  const fixedA = axis === 0 ? oy : ox;
  const fixedB = axis === 0 ? oz : oy;
  const offA = axis === 0 ? 1 : 0;
  const offB = axis === 0 ? 2 : 1;
  const eps = 1e-9;

  for (let t = 0; t < count; t++) {
    const b = t * 6;
    if (fixedA < bounds[b + offA] - eps || fixedA > bounds[b + 3 + offA] + eps) continue;
    if (fixedB < bounds[b + offB] - eps || fixedB > bounds[b + 3 + offB] + eps) continue;

    const c = t * 9;
    const ax = coords[c], ay = coords[c + 1], az = coords[c + 2];
    const bx = coords[c + 3], by = coords[c + 4], bz = coords[c + 5];
    const cx = coords[c + 6], cy = coords[c + 7], cz = coords[c + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    // d = unit vector along `axis`; h = d x e2
    const dx = axis === 0 ? 1 : 0;
    const dz = axis === 2 ? 1 : 0;
    const hx = -dz * e2y;
    const hy = dz * e2x - dx * e2z;
    const hz = dx * e2y;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < eps) continue;
    const inv = 1 / det;
    const sx = ox - ax, sy = oy - ay, sz = oz - az;
    const u = (sx * hx + sy * hy + sz * hz) * inv;
    if (u < -eps || u > 1 + eps) continue;
    // q = s x e1
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dz * qz) * inv;
    if (v < -eps || u + v > 1 + eps) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (dist > eps) return true;
  }
  return false;
}

export function rasterizeProjections(trianglesOrPrepared, sceneData, angleDeg = 0) {
  const prepared = trianglesOrPrepared.coords
    ? trianglesOrPrepared
    : prepareTriangles(trianglesOrPrepared);

  let coords = prepared.coords;
  let bounds = prepared.bounds;
  if (angleDeg !== 0) {
    const count = prepared.count;
    coords = new Float64Array(count * 9);
    bounds = new Float64Array(count * 6);
    for (let t = 0; t < count; t++) {
      const src = prepared.coords;
      const dst = t * 9;
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let k = 0; k < 3; k++) {
        const p = rotatePoint([src[t * 9 + k * 3], src[t * 9 + k * 3 + 1], src[t * 9 + k * 3 + 2]], angleDeg);
        coords[dst + k * 3] = p[0];
        coords[dst + k * 3 + 1] = p[1];
        coords[dst + k * 3 + 2] = p[2];
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2];
        if (p[2] > maxZ) maxZ = p[2];
      }
      const b = t * 6;
      bounds[b] = minX; bounds[b + 1] = minY; bounds[b + 2] = minZ;
      bounds[b + 3] = maxX; bounds[b + 4] = maxY; bounds[b + 5] = maxZ;
    }
  }

  const rotated = { coords, bounds, count: prepared.count };
  function countWall(centers, target, axis) {
    let missing = 0, extra = 0;
    const projected = [];
    for (let r = 0; r < ROWS; r++) {
      projected[r] = [];
      for (let c = 0; c < centers[r].length; c++) {
        const p = centers[r][c];
        const hit = hitAny(p[0], p[1], p[2], axis, rotated);
        projected[r][c] = hit;
        if (target[r][c] && !hit) missing++;
        if (!target[r][c] && hit) extra++;
      }
    }
    return { missing, extra, projected };
  }

  const left = countWall(sceneData.leftCenters, sceneData.left, 0);
  const right = countWall(sceneData.rightCenters, sceneData.right, 2);
  return {
    left,
    right,
    totalMissing: left.missing + right.missing,
    totalExtra: left.extra + right.extra,
  };
}

// End-to-end check for one pair: build mesh -> export OBJ -> parse OBJ ->
// rasterize at 0 deg, 37 deg, and restored 0 deg.
export function verifyPair(leftWord, rightWord) {
  const scene = buildSceneData(leftWord, rightWord);
  const mesh = extractMesh(scene, 0);
  const obj = buildOBJ(mesh, leftWord, rightWord);
  const parsed = parseOBJ(obj);
  const prepared = prepareTriangles(parsed);
  const aligned = rasterizeProjections(prepared, scene, 0);
  const turned = rasterizeProjections(prepared, scene, 37);
  const restored = rasterizeProjections(prepared, scene, 0);
  return {
    pair: `${leftWord} / ${rightWord}`,
    triangles: prepared.count,
    objFaces: parsed.faces.length,
    objVertices: parsed.verts.length,
    aligned,
    turned,
    restored,
    pass:
      aligned.totalMissing === 0 && aligned.totalExtra === 0 &&
      restored.totalMissing === 0 && restored.totalExtra === 0 &&
      turned.totalMissing + turned.totalExtra > 0,
  };
}

export function runProof() {
  const alphabetOK = validateAlphabet();
  const pairs = ['CODE/ART', 'LIGHT/DARK', 'I/W'].map((s) => {
    const [l, r] = s.split('/');
    return verifyPair(l, r);
  });
  return {
    alphabetOK,
    lettersChecked: ALPHABET.length,
    pairs,
    pass: alphabetOK && pairs.every((p) => p.pass),
  };
}
