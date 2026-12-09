// geometry.js — procedural mesh builders. Every mesh is {pos, nor, idx}
// with Float32Array positions/normals and Uint32Array indices.

import { V3, Q4, M4 } from './math.js';

function newMesh() { return { pos: [], nor: [], idx: [] }; }

function pushPoly(mesh, verts, hint) {
  // verts: array of [x,y,z]; hint: expected outward normal. Computes face
  // normal via Newell and flips winding if needed.
  const n = verts.length;
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
    verts = verts.slice().reverse();
    nx = -nx; ny = -ny; nz = -nz;
  }
  const base = mesh.pos.length / 3;
  for (const v of verts) { mesh.pos.push(v[0], v[1], v[2]); mesh.nor.push(nx, ny, nz); }
  for (let i = 1; i < n - 1; i++) mesh.idx.push(base, base + i, base + i + 1);
}

// Chamfered (beveled) box: 6 faces + 12 edge chamfers + 8 corner triangles.
export function chamferedBox(w = 1, h = 1, d = 1, c = 0.04) {
  const A = w / 2, B = h / 2, C = d / 2;
  c = Math.min(c, A * 0.45, B * 0.45, C * 0.45);
  const mesh = newMesh();
  const P = {};
  const key = (sx, sy, sz) => `${sx > 0 ? 1 : 0}${sy > 0 ? 1 : 0}${sz > 0 ? 1 : 0}`;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    P[key(sx, sy, sz)] = {
      pa: [sx * A, sy * (B - c), sz * (C - c)],
      pb: [sx * (A - c), sy * B, sz * (C - c)],
      pc: [sx * (A - c), sy * (B - c), sz * C],
    };
  }
  const K = (sx, sy, sz) => P[key(sx, sy, sz)];
  // 6 faces
  pushPoly(mesh, [K(1, 1, 1).pa, K(1, 1, -1).pa, K(1, -1, -1).pa, K(1, -1, 1).pa], [1, 0, 0]);
  pushPoly(mesh, [K(-1, 1, 1).pa, K(-1, 1, -1).pa, K(-1, -1, -1).pa, K(-1, -1, 1).pa], [-1, 0, 0]);
  pushPoly(mesh, [K(-1, 1, 1).pb, K(1, 1, 1).pb, K(1, 1, -1).pb, K(-1, 1, -1).pb], [0, 1, 0]);
  pushPoly(mesh, [K(-1, -1, 1).pb, K(1, -1, 1).pb, K(1, -1, -1).pb, K(-1, -1, -1).pb], [0, -1, 0]);
  pushPoly(mesh, [K(-1, -1, 1).pc, K(1, -1, 1).pc, K(1, 1, 1).pc, K(-1, 1, 1).pc], [0, 0, 1]);
  pushPoly(mesh, [K(-1, -1, -1).pc, K(1, -1, -1).pc, K(1, 1, -1).pc, K(-1, 1, -1).pc], [0, 0, -1]);
  // 12 edge chamfers
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pushPoly(mesh, [K(sx, 1, sz).pa, K(sx, 1, sz).pc, K(sx, -1, sz).pc, K(sx, -1, sz).pa], [sx, 0, sz]);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    pushPoly(mesh, [K(sx, sy, 1).pa, K(sx, sy, 1).pb, K(sx, sy, -1).pb, K(sx, sy, -1).pa], [sx, sy, 0]);
  }
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pushPoly(mesh, [K(-1, sy, sz).pb, K(-1, sy, sz).pc, K(1, sy, sz).pc, K(1, sy, sz).pb], [0, sy, sz]);
  }
  // 8 corner triangles
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pushPoly(mesh, [K(sx, sy, sz).pa, K(sx, sy, sz).pb, K(sx, sy, sz).pc], [sx, sy, sz]);
  }
  return finalize(mesh);
}

export function uvSphere(radius = 0.5, wSeg = 20, hSeg = 14) {
  const mesh = newMesh();
  for (let y = 0; y <= hSeg; y++) {
    const phi = (y / hSeg) * Math.PI;
    for (let x = 0; x <= wSeg; x++) {
      const theta = (x / wSeg) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      mesh.pos.push(nx * radius, ny * radius, nz * radius);
      mesh.nor.push(nx, ny, nz);
    }
  }
  const row = wSeg + 1;
  for (let y = 0; y < hSeg; y++) {
    for (let x = 0; x < wSeg; x++) {
      const a = y * row + x, b = a + 1, c = a + row, d = c + 1;
      if (y !== 0) mesh.idx.push(a, c, b);
      if (y !== hSeg - 1) mesh.idx.push(b, c, d);
    }
  }
  return finalize(mesh);
}

// Cylinder / disc along Y, centered at origin.
export function cylinder(rTop = 0.5, rBot = 0.5, h = 1, segs = 24, caps = true) {
  const mesh = newMesh();
  const hb = h / 2;
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const ct = Math.cos(t), st = Math.sin(t);
    // side quads as two triangles via pushPoly per segment
    const t2 = ((i + 1) / segs) * Math.PI * 2;
    const c2 = Math.cos(t2), s2 = Math.sin(t2);
    const mx = (ct + c2) * 0.5, mz = (st + s2) * 0.5;
    const nrm = [mx, 0, mz];
    const ll = Math.hypot(nrm[0], nrm[2]) || 1;
    nrm[0] /= ll; nrm[2] /= ll;
    pushPoly(mesh, [
      [ct * rBot, -hb, st * rBot], [c2 * rBot, -hb, s2 * rBot],
      [c2 * rTop, hb, s2 * rTop], [ct * rTop, hb, st * rTop],
    ], nrm);
  }
  if (caps) {
    if (rTop > 1e-4) pushPoly(mesh, Array.from({ length: segs }, (_, i) => {
      const t = (i / segs) * Math.PI * 2; return [Math.cos(t) * rTop, hb, Math.sin(t) * rTop];
    }).reverse(), [0, 1, 0]);
    if (rBot > 1e-4) pushPoly(mesh, Array.from({ length: segs }, (_, i) => {
      const t = (i / segs) * Math.PI * 2; return [Math.cos(t) * rBot, -hb, Math.sin(t) * rBot];
    }), [0, -1, 0]);
  }
  return finalize(mesh);
}

// Sweep a rectangular profile along a polyline path.
// path: [{p:V3, up?:V3}] — up defaults to world up. Profile is centered on the
// path point, width along side = normalize(cross(up, tangent)), height along up'.
export function sweepRect(path, width, height, capEnds = true) {
  const mesh = newMesh();
  const n = path.length;
  const rings = [];
  const tan = new V3(), side = new V3(), up2 = new V3(), tmp = new V3();
  for (let i = 0; i < n; i++) {
    const cur = path[i].p;
    const prev = path[Math.max(0, i - 1)].p;
    const next = path[Math.min(n - 1, i + 1)].p;
    tan.copy(next).sub(prev);
    if (tan.len2() < 1e-10) tan.set(0, 0, 1);
    tan.normalize();
    const upRef = path[i].up || new V3(0, 1, 0);
    // V3.cross(a, b) writes a × b into this — pass both operands explicitly.
    side.cross(upRef, tan);
    if (side.len2() < 1e-8) { side.set(1, 0, 0); }
    side.normalize();
    up2.cross(tan, side).normalize();
    const hw = width * 0.5, hh = height * 0.5;
    const ring = [];
    for (const [sw, sh] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ring.push([
        cur.x + side.x * hw * sw + up2.x * hh * sh,
        cur.y + side.y * hw * sw + up2.y * hh * sh,
        cur.z + side.z * hw * sw + up2.z * hh * sh,
      ]);
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let e = 0; e < 4; e++) {
      const e2 = (e + 1) % 4;
      const cx = (r0[e][0] + r1[e][0] + r1[e2][0] + r0[e2][0]) * 0.25;
      const cy = (r0[e][1] + r1[e][1] + r1[e2][1] + r0[e2][1]) * 0.25;
      const cz = (r0[e][2] + r1[e][2] + r1[e2][2] + r0[e2][2]) * 0.25;
      pushPoly(mesh, [r0[e], r1[e], r1[e2], r0[e2]], [cx, cy, cz]);
    }
  }
  if (capEnds) {
    // end caps: hint = outward tangent direction. Ring points are plain
    // [x,y,z] arrays, so build the V3s component-wise — V3.copy() reads
    // v.x/v.y/v.z off an array and would yield NaN hints.
    const a0 = rings[0][0], a1 = rings[1][0];
    const t0 = new V3(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]).neg();
    const b0 = rings[n - 2][0], b1 = rings[n - 1][0];
    const t1 = new V3(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]);
    pushPoly(mesh, rings[0].slice().reverse(), t0.toArray());
    pushPoly(mesh, rings[n - 1], t1.toArray());
  }
  return finalize(mesh);
}

// Arch: semicircular band in a vertical plane. planeAxis: 'x' (arch spans X,
// rises in Y) or 'z'. Returns geometry centered so that springing points are
// at y=0 and the crown is at y=R.
export function arch(R = 3, bandW = 0.5, bandH = 0.6, segs = 22, planeAxis = 'x') {
  const path = [];
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI;
    const cx = Math.cos(t), cy = Math.sin(t);
    if (planeAxis === 'x') {
      path.push({ p: new V3(cx * R, cy * R, 0), up: new V3(cx, cy, 0) });
    } else {
      path.push({ p: new V3(0, cy * R, cx * R), up: new V3(0, cy, cx) });
    }
  }
  return sweepRect(path, bandW, bandH, true);
}

export function finalize(mesh) {
  return {
    pos: new Float32Array(mesh.pos),
    nor: new Float32Array(mesh.nor),
    idx: new Uint32Array(mesh.idx),
  };
}

// Merge a list of {mesh, mat: M4} into one mesh.
export function mergeMeshes(list) {
  const out = { pos: [], nor: [], idx: [] };
  for (const item of list) {
    const m = item.mat;
    const base = out.pos.length / 3;
    const p = item.mesh.pos, n = item.mesh.nor;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (m) {
        const mm = m.m;
        out.pos.push(
          mm[0] * x + mm[4] * y + mm[8] * z + mm[12],
          mm[1] * x + mm[5] * y + mm[9] * z + mm[13],
          mm[2] * x + mm[6] * y + mm[10] * z + mm[14]
        );
        const nx = n[i], ny = n[i + 1], nz = n[i + 2];
        let tx = mm[0] * nx + mm[4] * ny + mm[8] * nz;
        let ty = mm[1] * nx + mm[5] * ny + mm[9] * nz;
        let tz = mm[2] * nx + mm[6] * ny + mm[10] * nz;
        const l = Math.hypot(tx, ty, tz) || 1;
        out.nor.push(tx / l, ty / l, tz / l);
      } else {
        out.pos.push(x, y, z);
        out.nor.push(n[i], n[i + 1], n[i + 2]);
      }
    }
    for (const ix of item.mesh.idx) out.idx.push(base + ix);
  }
  return {
    pos: new Float32Array(out.pos),
    nor: new Float32Array(out.nor),
    idx: new Uint32Array(out.idx),
  };
}

// Transform helper used by scene visual builders.
export function trs(pos, yaw = 0, scale = null) {
  const q = new Q4().fromYawPitch(yaw, 0);
  return M4.compose(new V3(pos[0], pos[1], pos[2]), q, scale || 1);
}