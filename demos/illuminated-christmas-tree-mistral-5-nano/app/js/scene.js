'use strict';
/* Procedural world: tree, fairy lights, ornaments, gifts, snow ground, distant scenery.
   Everything is generated in code; no external assets. */
(function (XT) {
  const V = XT.v3;

  // ================= Mesh builder (interleaved: pos3 nrm3 col3 uv2 baked3 phase1) =================
  function MB() { this.pos = []; this.nrm = []; this.col = []; this.uv = []; this.phase = []; this.idx = []; this.baked = null; }
  MB.prototype.vert = function (p, n, c, uv, phase) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 0);
    this.uv.push(uv[0], uv[1]);
    this.phase.push(phase !== undefined ? phase : 0);
    return this.pos.length / 3 - 1;
  };
  MB.prototype.quad = function (a, b, c, d) { this.idx.push(a, b, c, a, c, d); };
  MB.prototype.build = function () {
    const n = this.pos.length / 3;
    const data = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      data[o] = this.pos[i * 3]; data[o + 1] = this.pos[i * 3 + 1]; data[o + 2] = this.pos[i * 3 + 2];
      data[o + 3] = this.nrm[i * 3]; data[o + 4] = this.nrm[i * 3 + 1]; data[o + 5] = this.nrm[i * 3 + 2];
      data[o + 6] = this.col[i * 4]; data[o + 7] = this.col[i * 4 + 1]; data[o + 8] = this.col[i * 4 + 2]; data[o + 9] = this.col[i * 4 + 3];
      data[o + 10] = this.uv[i * 2]; data[o + 11] = this.uv[i * 2 + 1];
      if (this.baked) { data[o + 12] = this.baked[i * 3]; data[o + 13] = this.baked[i * 3 + 1]; data[o + 14] = this.baked[i * 3 + 2]; }
      data[o + 15] = this.phase[i];
    }
    return { data, indices: new Uint32Array(this.idx), count: this.idx.length };
  };

  // ================= primitives =================
  function addSphere(mb, center, radius, color, segs, rings, scale, phase) {
    scale = scale || [1, 1, 1];
    const base = mb.pos.length / 3;
    for (let y = 0; y <= rings; y++) {
      const v = y / rings, phi = v * Math.PI;
      for (let x = 0; x <= segs; x++) {
        const u = x / segs, theta = u * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(theta), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(theta);
        const p = [center[0] + nx * radius * scale[0], center[1] + ny * radius * scale[1], center[2] + nz * radius * scale[2]];
        const n = V.norm([nx / scale[0], ny / scale[1], nz / scale[2]]);
        mb.vert(p, n, color, [u, v], phase);
      }
    }
    for (let y = 0; y < rings; y++) for (let x = 0; x < segs; x++) {
      const a = base + y * (segs + 1) + x, b = a + segs + 1;
      mb.quad(a, b, b + 1, a + 1);
    }
  }

  function addBox(mb, center, size, rotY, color, uvRect) {
    const sx = size[0], sy = size[1], sz = size[2];
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const rot = p => [center[0] + p[0] * c - p[2] * s, center[1] + p[1], center[2] + p[0] * s + p[2] * c];
    const nrot = n => [n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c];
    const faces = [
      { n: [0, 0, 1], verts: [[-sx / 2, -sy / 2, sz / 2], [sx / 2, -sy / 2, sz / 2], [sx / 2, sy / 2, sz / 2], [-sx / 2, sy / 2, sz / 2]] },
      { n: [0, 0, -1], verts: [[sx / 2, -sy / 2, -sz / 2], [-sx / 2, -sy / 2, -sz / 2], [-sx / 2, sy / 2, -sz / 2], [sx / 2, sy / 2, -sz / 2]] },
      { n: [1, 0, 0], verts: [[sx / 2, -sy / 2, sz / 2], [sx / 2, -sy / 2, -sz / 2], [sx / 2, sy / 2, -sz / 2], [sx / 2, sy / 2, sz / 2]] },
      { n: [-1, 0, 0], verts: [[-sx / 2, -sy / 2, -sz / 2], [-sx / 2, -sy / 2, sz / 2], [-sx / 2, sy / 2, sz / 2], [-sx / 2, sy / 2, -sz / 2]] },
      { n: [0, 1, 0], verts: [[-sx / 2, sy / 2, sz / 2], [sx / 2, sy / 2, sz / 2], [sx / 2, sy / 2, -sz / 2], [-sx / 2, sy / 2, -sz / 2]] },
      { n: [0, -1, 0], verts: [[-sx / 2, -sy / 2, -sz / 2], [sx / 2, -sy / 2, -sz / 2], [sx / 2, -sy / 2, sz / 2], [-sx / 2, -sy / 2, sz / 2]] }
    ];
    const uv = uvRect || [0, 0, 1, 1];
    for (const f of faces) {
      const base = mb.pos.length / 3;
      const n = nrot(f.n);
      const uvs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
      for (let i = 0; i < 4; i++) mb.vert(rot(f.verts[i]), n, color, uvs[i]);
      mb.quad(base, base + 1, base + 2, base + 3);
    }
  }

  function addTube(mb, pts, radius, sides, color, uvScale) {
    const rings = [];
    let prevN = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const t = V.norm(i < pts.length - 1 ? V.sub(pts[i + 1], p) : V.sub(p, pts[i - 1]));
      let n;
      if (prevN) n = V.norm(V.sub(prevN, V.scale(t, V.dot(prevN, t))));
      else n = V.norm(V.cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      prevN = n;
      const b = V.norm(V.cross(t, n));
      const r = typeof radius === 'function' ? radius(i / (pts.length - 1)) : radius;
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2;
        const dir = V.add(V.scale(n, Math.cos(a)), V.scale(b, Math.sin(a)));
        ring.push(mb.vert(V.add(p, V.scale(dir, r)), dir, color, [i / (pts.length - 1) * (uvScale || 1), k / sides]));
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i + 1][k];
      mb.quad(a, b, rings[i + 1][k + 1], rings[i][k + 1]);
    }
  }

  function addCone(mb, base, dir, length, radius, sides, color) {
    dir = V.norm(dir);
    const n0 = V.norm(V.cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const b0 = V.norm(V.cross(dir, n0));
    const ring = [];
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * Math.PI * 2;
      const radial = V.add(V.scale(n0, Math.cos(a)), V.scale(b0, Math.sin(a)));
      ring.push(mb.vert(V.add(base, V.scale(radial, radius)), V.norm(V.add(V.scale(radial, length), V.scale(dir, radius))), color, [k / sides, 0]));
    }
    const apex = mb.vert(V.add(base, V.scale(dir, length)), dir, color, [0.5, 1]);
    for (let k = 0; k < sides; k++) mb.idx.push(ring[k], ring[k + 1], apex);
  }

  function addStar(mb, center, outerR, innerR, thickness, points, color, rotY) {
    const poly = [];
    for (let i = 0; i < points * 2; i++) {
      const a = i / (points * 2) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      poly.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const rot = p => [center[0] + p[0] * c + p[2] * s, center[1] + p[1], center[2] - p[0] * s + p[2] * c];
    const nrot = n => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c];
    const th = thickness / 2;
    for (const side of [1, -1]) {
      const n = nrot([0, 0, side]);
      const ci = mb.vert(rot([0, 0, side * th]), n, color, [0.5, 0.5]);
      const ring = [];
      for (const p of poly) ring.push(mb.vert(rot([p[0], p[1], side * th]), n, color, [p[0] / outerR * 0.5 + 0.5, p[1] / outerR * 0.5 + 0.5]));
      for (let i = 0; i < ring.length; i++) mb.idx.push(ci, ring[i], ring[(i + 1) % ring.length]);
    }
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i], p1 = poly[(i + 1) % poly.length];
      const e0 = rot([p0[0], p0[1], th]), e1 = rot([p1[0], p1[1], th]);
      const e2 = rot([p1[0], p1[1], -th]), e3 = rot([p0[0], p0[1], -th]);
      const edge = V.norm(V.sub(e1, e0));
      const nrm = V.norm(V.cross(edge, [0, 0, 1]));
      const a = mb.vert(e0, nrm, color, [0, 0]), b = mb.vert(e1, nrm, color, [1, 0]);
      const c2 = mb.vert(e2, nrm, color, [1, 1]), d = mb.vert(e3, nrm, color, [0, 1]);
      mb.quad(a, b, c2, d);
    }
  }

  function addTorus(mb, center, R, r, color, rotX, rotY) {
    const segU = 12, segV = 6;
    const cx = Math.cos(rotX), sx = Math.sin(rotX), cy = Math.cos(rotY), sy = Math.sin(rotY);
    const rot = p => {
      const y1 = p[1] * cx - p[2] * sx, z1 = p[1] * sx + p[2] * cx;
      return [center[0] + p[0] * cy + z1 * sy, center[1] + y1, center[2] - p[0] * sy + z1 * cy];
    };
    const nrot = n => {
      const y1 = n[1] * cx - n[2] * sx, z1 = n[1] * sx + n[2] * cx;
      return V.norm([n[0] * cy + z1 * sy, y1, -n[0] * sy + z1 * cy]);
    };
    const base = mb.pos.length / 3;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU * Math.PI * 2;
      for (let j = 0; j <= segV; j++) {
        const v = j / segV * Math.PI * 2;
        const p = [(R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)];
        const n = [Math.cos(v) * Math.cos(u), Math.sin(v), Math.cos(v) * Math.sin(u)];
        mb.vert(rot(p), nrot(n), color, [i / segU, j / segV]);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = base + i * (segV + 1) + j, b = a + segV + 1;
      mb.quad(a, b, b + 1, a + 1);
    }
  }

  function addRibbon(mb, pts, width, color, hint) {
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const t = V.norm(i < pts.length - 1 ? V.sub(pts[i + 1], p) : V.sub(p, pts[i - 1]));
      const side = V.norm(V.cross(t, hint));
      const n = V.norm(V.cross(side, t));
      const a = mb.vert(V.add(p, V.scale(side, -width / 2)), n, color, [0, i / (pts.length - 1)]);
      const b = mb.vert(V.add(p, V.scale(side, width / 2)), n, color, [1, i / (pts.length - 1)]);
      rings.push([a, b]);
    }
    for (let i = 0; i < rings.length - 1; i++) mb.quad(rings[i][0], rings[i][1], rings[i + 1][1], rings[i + 1][0]);
  }

  // ================= 3D needles =================
  const NEEDLE_GREENS = [XT.hex('#1e3d24'), XT.hex('#2c5232'), XT.hex('#3a6a3e'), XT.hex('#2a4f42')];
  const SNOW_LINEAR = XT.hex('#e8f0fa');
  function emitNeedle(mb, p, tan, perp0, t, ao, rnd, tipFan) {
    const roll = rnd() * Math.PI * 2;
    const perp = XT.rotateAround(perp0, tan, roll);
    let dir = V.add(V.scale(perp, 0.6), V.scale(tan, 0.25 + rnd() * 0.45));
    dir = V.norm(V.add(dir, [0, tipFan ? 0.05 : -0.18 - rnd() * 0.18, 0]));
    const len = 0.08 + rnd() * 0.12;
    const base = V.add(p, V.add(V.scale(perp, 0.015 + rnd() * 0.03), V.scale(tan, (rnd() - 0.5) * 0.12)));
    const tip = V.add(base, V.scale(dir, len));
    let side = V.cross(dir, tan);
    if (V.len(side) < 0.01) side = V.cross(dir, [0, 1, 0]);
    side = V.norm(side);
    const w = 0.012 + rnd() * 0.014;
    const n = V.norm(V.cross(dir, side));
    const g = NEEDLE_GREENS[(rnd() * NEEDLE_GREENS.length) | 0];
    const k = ao * (0.75 + rnd() * 0.5);
    let col = [g[0] * k, g[1] * k, g[2] * k];
    // snow frosting on outer, upward-pointing needles
    if (t > 0.65 && dir[1] > 0.22 && rnd() < 0.55) {
      const snowAmt = XT.smoothstep(0.65, 1.0, t) * (0.25 + 0.35 * rnd());
      col = XT.mixc(col, SNOW_LINEAR, snowAmt);
    }
    const i0 = mb.vert(V.sub(base, V.scale(side, w)), n, col, [0, 0], rnd());
    const i1 = mb.vert(V.add(base, V.scale(side, w)), n, col, [1, 0], rnd());
    const i2 = mb.vert(tip, n, col, [0.5, 1], rnd());
    mb.idx.push(i0, i1, i2);
  }

  // ================= baked lighting from all bulbs + star =================
  XT.bakeLighting = function (meshes, bulbs, star) {
    const CELL = 1.4, R = 2.6, R2 = R * R;
    const minX = -7, minY = -1, minZ = -7;
    const nx = Math.ceil(14 / CELL) + 1, ny = Math.ceil(13 / CELL) + 1, nz = nx;
    const head = new Int32Array(nx * ny * nz).fill(-1);
    const next = new Int32Array(bulbs.length);
    const cellOf = (x, y, z) => {
      const cx = Math.floor((x - minX) / CELL), cy = Math.floor((y - minY) / CELL), cz = Math.floor((z - minZ) / CELL);
      if (cx < 0 || cy < 0 || cz < 0 || cx >= nx || cy >= ny || cz >= nz) return -1;
      return (cz * ny + cy) * nx + cx;
    };
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i];
      const c = cellOf(b.pos[0], b.pos[1], b.pos[2]);
      if (c >= 0) { next[i] = head[c]; head[c] = i; }
    }
    const RANGE = 2;
    for (const m of meshes) {
      const mb = m.mb;
      if (!mb || !mb.pos.length) continue;
      const n = mb.pos.length / 3;
      mb.baked = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const px = mb.pos[i * 3], py = mb.pos[i * 3 + 1], pz = mb.pos[i * 3 + 2];
        const nx_ = mb.nrm[i * 3], ny_ = mb.nrm[i * 3 + 1], nz_ = mb.nrm[i * 3 + 2];
        let sr = 0, sg = 0, sb = 0;
        const cx = Math.floor((px - minX) / CELL), cy = Math.floor((py - minY) / CELL), cz = Math.floor((pz - minZ) / CELL);
        for (let dz = -RANGE; dz <= RANGE; dz++) for (let dy = -RANGE; dy <= RANGE; dy++) for (let dx = -RANGE; dx <= RANGE; dx++) {
          const gx = cx + dx, gy = cy + dy, gz = cz + dz;
          if (gx < 0 || gy < 0 || gz < 0 || gx >= nx || gy >= ny || gz >= nz) continue;
          let bi = head[(gz * ny + gy) * nx + gx];
          while (bi !== -1) {
            const b = bulbs[bi];
            const lx = b.pos[0] - px, ly = b.pos[1] - py, lz = b.pos[2] - pz;
            const d2 = lx * lx + ly * ly + lz * lz;
            if (d2 <= R2) {
              const inv = 1 / Math.sqrt(d2 + 1e-6);
              const ndl = 0.30 + 0.70 * Math.max(0, (nx_ * lx + ny_ * ly + nz_ * lz) * inv);
              const att = b.intensity / (1 + d2 / 0.85);
              sr += b.color[0] * att * ndl; sg += b.color[1] * att * ndl; sb += b.color[2] * att * ndl;
            }
            bi = next[bi];
          }
        }
        // star light (wider reach) — but not on the star topper itself
        if (m.name !== 'star') {
          const lx = star.pos[0] - px, ly = star.pos[1] - py, lz = star.pos[2] - pz;
          const d2 = lx * lx + ly * ly + lz * lz;
          const inv = 1 / Math.sqrt(d2 + 1e-6);
          const ndl = 0.30 + 0.70 * Math.max(0, (nx_ * lx + ny_ * ly + nz_ * lz) * inv);
          const att = star.intensity / (1 + d2 / 2.2);
          sr += star.color[0] * att * ndl; sg += star.color[1] * att * ndl; sb += star.color[2] * att * ndl;
        }
        // smooth saturation (no hard clamp plateau)
        const sat = v => 0.55 * v / (1 + v);
        mb.baked[i * 3] = sat(sr * 0.22);
        mb.baked[i * 3 + 1] = sat(sg * 0.22);
        mb.baked[i * 3 + 2] = sat(sb * 0.22);
      }
    }
  };

  // ================= scene =================
  XT.buildScene = function () {
    const rnd = XT.rng(20241225);
    const H = 9.0;
    const scene = {
      meshes: [], bulbs: [], star: null, heroLights: [],
      snow: null, distantLights: [], glowData: [], treeHeight: H, groundHeight: null
    };

    // snow terrain height field
    const gh = (x, z) => {
      const r = Math.hypot(x, z);
      let h = (XT.fbm2(x * 0.11 + 13.7, z * 0.11 + 7.3) - 0.5) * 0.9;
      h += 0.28 * Math.exp(-r * r / 10.0);
      h += 0.05 * Math.sin(x * 0.9 + 1.3) * Math.cos(z * 0.8);
      return h - 0.12;
    };
    scene.groundHeight = gh;
    const y0 = gh(0, 0);
    scene.baseY = y0;

    const radiusAt = y => { const t = XT.clamp(y / H, 0, 1); return 3.35 * Math.pow(1 - t, 0.78) + 0.10; };

    const mk = (name, program, material) => {
      const m = { name, program, material, mb: new MB() };
      scene.meshes.push(m);
      return m;
    };
    const needles = mk('needles', 'solid', { spec: 0.15, shine: 12, env: 0.05, bakedScale: 1.45 });
    const gloss = mk('baubles', 'solid', { spec: 1.1, shine: 90, env: 0.7 });
    const metal = mk('metal', 'solid', { spec: 1.2, shine: 120, env: 0.7 });
    const satin = mk('ribbon', 'solid', { spec: 0.6, shine: 40, env: 0.25 });
    const giftMesh = mk('gifts', 'solid', { tex: 'wrap', spec: 0.35, shine: 30, env: 0.2 });
    const barkMesh = mk('bark', 'solid', { tex: 'bark', spec: 0.15, shine: 20, env: 0.05 });
    const candyMesh = mk('candy', 'solid', { stripe: true, spec: 0.8, shine: 60, env: 0.4 });
    const glassMesh = mk('icicles', 'solid', { spec: 1.4, shine: 150, env: 1.0, emissive: [0.02, 0.03, 0.05] });
    const coneMesh = mk('pinecones', 'solid', { pattern: true, spec: 0.2, shine: 16, env: 0.1 });
    const starMesh = mk('star', 'solid', { emissive: [1.15, 0.80, 0.32], spec: 0.5, shine: 60, env: 0.4 });
    const snowSolid = mk('snowsolid', 'solid', { spec: 0.1, shine: 8, env: 0.05 });
    const distantMesh = mk('distant', 'solid', { spec: 0.0, shine: 4, env: 0.0 });

    // ---- trunk ----
    {
      const sides = 14, rows = 26, mb = barkMesh.mb;
      const ringStart = mb.pos.length / 3;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows, y = y0 + t * (H - 0.15);
        const r = 0.30 * (1 - t) + 0.045;
        for (let i = 0; i <= sides; i++) {
          const a = i / sides * Math.PI * 2;
          mb.vert([Math.cos(a) * r, y, Math.sin(a) * r], V.norm([Math.cos(a), 0.15, Math.sin(a)]), [0.9, 0.85, 0.8], [i / sides * 3, t * 6]);
        }
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
        const a = ringStart + j * (sides + 1) + i, b = a + sides + 1;
        mb.quad(a, b, b + 1, a + 1);
      }
    }

    // ---- branches + foliage cards ----
    const branches = [];
    const tierCount = 20;
    const yBottom = y0 + 0.35, yTop = y0 + H - 0.75;
    for (let ti = 0; ti < tierCount; ti++) {
      const ft = ti / (tierCount - 1);
      const y = XT.lerp(yBottom, yTop, ft) + (rnd() - 0.5) * 0.18;
      const count = Math.round(XT.lerp(18, 6, ft));
      const angleOffset = ti * 2.39996;
      for (let j = 0; j < count; j++) {
        const ang = angleOffset + j * Math.PI * 2 / count + (rnd() - 0.5) * 0.25;
        const L = radiusAt(y - y0) * (0.85 + rnd() * 0.35);
        let droop = 0.22 + rnd() * 0.25;
        droop = Math.min(droop, Math.max(0.05, (y - y0 - 0.05) / L));
        const dir = [Math.cos(ang), 0, Math.sin(ang)];
        const P0 = [dir[0] * 0.10, y, dir[2] * 0.10];
        const P1 = [P0[0] + dir[0] * L * 0.45, y + L * 0.10, P0[2] + dir[2] * L * 0.45];
        const P2 = [P0[0] + dir[0] * L, y - L * droop, P0[2] + dir[2] * L];
        const pts = [], tans = [];
        const N = 9;
        for (let k = 0; k <= N; k++) {
          const t = k / N, mt = 1 - t;
          pts.push([
            mt * mt * P0[0] + 2 * mt * t * P1[0] + t * t * P2[0],
            mt * mt * P0[1] + 2 * mt * t * P1[1] + t * t * P2[1],
            mt * mt * P0[2] + 2 * mt * t * P1[2] + t * t * P2[2]
          ]);
          tans.push(V.norm([
            2 * mt * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]),
            2 * mt * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]),
            2 * mt * (P1[2] - P0[2]) + 2 * t * (P2[2] - P1[2])
          ]));
        }
        branches.push({ pts, tans, tier: ft });

        // 3D needles along the bough
        const M = 42;
        for (let k = 1; k < N; k++) {
          const t = k / N;
          const p = pts[k], tan = tans[k];
          let perp0 = V.cross(tan, [0, 1, 0]);
          if (V.len(perp0) < 0.01) perp0 = V.cross(tan, [1, 0, 0]);
          perp0 = V.norm(perp0);
          const ao = (0.42 + 0.58 * t) * (0.72 + 0.28 * (1 - ft));
          for (let m = 0; m < M; m++) emitNeedle(needles.mb, p, tan, perp0, t, ao, rnd, false);
        }
        // tip fan
        {
          const p = pts[N], tan = tans[N];
          let perp0 = V.cross(tan, [0, 1, 0]);
          if (V.len(perp0) < 0.01) perp0 = V.cross(tan, [1, 0, 0]);
          perp0 = V.norm(perp0);
          for (let m = 0; m < 110; m++) emitNeedle(needles.mb, p, tan, perp0, 1.0, 0.95, rnd, true);
        }
      }
    }

    // ---- fairy lights ----
    const bulbPalette = [
      { c: XT.hex('#fff1d6'), w: 0.34 },
      { c: XT.hex('#ffc46b'), w: 0.27 },
      { c: XT.hex('#ff9e40'), w: 0.16 },
      { c: XT.hex('#ff4d5e'), w: 0.07 },
      { c: XT.hex('#5b8cff'), w: 0.06 },
      { c: XT.hex('#ffd98a'), w: 0.10 }
    ];
    const pickBulbColor = () => {
      let r = rnd(), acc = 0;
      for (const p of bulbPalette) { acc += p.w; if (r <= acc) return p.c; }
      return bulbPalette[0].c;
    };
    const addBulb = (pos, color) => {
      scene.bulbs.push({
        pos, color,
        intensity: 0.5 + rnd() * 0.6,
        size: 0.030 + rnd() * 0.022,
        phase: rnd(),
        speed: 1.2 + rnd() * 2.2
      });
    };
    for (let s = 0; s < 2; s++) {
      const turns = 6.5 + s * 1.8, phase = s * 2.4 + 0.7;
      const N = 300;
      for (let k = 0; k <= N; k++) {
        const u = k / N;
        const y = y0 + XT.lerp(0.9, H - 0.45, u);
        const ang = phase + u * turns * Math.PI * 2;
        const rr = radiusAt(y - y0) * (1.0 + 0.10 * Math.sin(u * turns * Math.PI * 2 * 2.3 + s * 3.0)) + 0.10;
        addBulb([Math.cos(ang) * rr, y + 0.10 * Math.sin(u * 40 + s), Math.sin(ang) * rr], pickBulbColor());
      }
    }
    for (let i = 0; i < 170; i++) { // tucked inside branches
      const br = branches[(rnd() * branches.length) | 0];
      const k = 1 + ((rnd() * (br.pts.length - 2)) | 0);
      const p = br.pts[k];
      addBulb([p[0] + (rnd() - 0.5) * 0.22, p[1] + (rnd() - 0.5) * 0.18, p[2] + (rnd() - 0.5) * 0.22], pickBulbColor());
    }
    for (let i = 0; i < 90; i++) { // along outer tips
      const br = branches[(rnd() * branches.length) | 0];
      const p = br.pts[br.pts.length - 1];
      addBulb([p[0] + (rnd() - 0.5) * 0.15, p[1] + (rnd() - 0.5) * 0.12, p[2] + (rnd() - 0.5) * 0.15], pickBulbColor());
    }

    // ---- star topper ----
    const starPos = [0, y0 + H - 0.05, 0];
    scene.star = { pos: starPos, color: XT.hex('#ffd98a'), intensity: 1.8 };
    addStar(starMesh.mb, starPos, 0.52, 0.21, 0.14, 5, [1.0, 0.78, 0.38], 0);
    addStar(starMesh.mb, starPos, 0.52, 0.21, 0.14, 5, [1.0, 0.78, 0.38], Math.PI / 2);
    addTube(barkMesh.mb, [[0, y0 + H - 0.6, 0], [0, starPos[1] - 0.4, 0]], 0.03, 6, [0.9, 0.85, 0.8]);

    // ---- baubles ----
    const baublePalette = [XT.hex('#a01828'), XT.hex('#d4a03c'), XT.hex('#aab4c4'), XT.hex('#1a2a6e'), XT.hex('#14664a')];
    for (let i = 0; i < 64; i++) {
      const br = branches[(rnd() * branches.length) | 0];
      const k = 3 + ((rnd() * (br.pts.length - 4)) | 0);
      const t = k / (br.pts.length - 1);
      if (t < 0.35) continue;
      const attach = br.pts[k];
      const drop = 0.10 + rnd() * 0.16;
      const r = 0.085 + rnd() * 0.075;
      const c = baublePalette[(rnd() * baublePalette.length) | 0];
      const bc = [attach[0], attach[1] - drop - r, attach[2]];
      addTube(metal.mb, [attach, [bc[0], bc[1] + r * 0.9, bc[2]]], 0.007, 4, XT.hex('#8a6a3a'));
      addSphere(metal.mb, [bc[0], bc[1] + r * 0.95, bc[2]], r * 0.22, XT.hex('#c9a227'), 6, 4);
      addSphere(gloss.mb, bc, r, c, 14, 10);
    }

    // ---- golden beaded garland ----
    {
      const turns = 5.5, phase = 4.1;
      const N = 240;
      let prev = null;
      for (let k = 0; k <= N; k++) {
        const u = k / N;
        const y = y0 + XT.lerp(1.1, H - 0.7, u);
        const ang = phase + u * turns * Math.PI * 2;
        const rr = radiusAt(y - y0) * 0.99 + 0.08;
        const p = [Math.cos(ang) * rr, y, Math.sin(ang) * rr];
        if (prev) {
          const d = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
          const steps = Math.max(1, Math.round(d / 0.16));
          for (let s = 1; s <= steps; s++) {
            const q = [XT.lerp(prev[0], p[0], s / steps), XT.lerp(prev[1], p[1], s / steps), XT.lerp(prev[2], p[2], s / steps)];
            addSphere(metal.mb, q, 0.028, XT.hex('#e8b84a'), 6, 4);
          }
        }
        prev = p;
      }
    }

    // ---- ribbon swags (span horizontally between same-tier boughs) ----
    {
      const byTier = new Map();
      for (const br of branches) {
        const key = Math.round(br.tier * 20);
        if (!byTier.has(key)) byTier.set(key, []);
        byTier.get(key).push(br);
      }
      const tiers = [...byTier.values()];
      let made = 0, tries = 0;
      while (made < 10 && tries < 300) {
        tries++;
        const arr = tiers[(rnd() * tiers.length) | 0];
        if (arr.length < 2) continue;
        const a = arr[(rnd() * arr.length) | 0];
        const b = arr[(rnd() * arr.length) | 0];
        if (a === b) continue;
        const angA = Math.atan2(a.pts[8][2], a.pts[8][0]), angB = Math.atan2(b.pts[8][2], b.pts[8][0]);
        let dAng = Math.abs(angA - angB) % (Math.PI * 2);
        if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
        if (dAng < 1.0) continue;
        const pA = a.pts[8], pB = b.pts[8];
        const sag = 0.3 + rnd() * 0.3;
        const pts = [];
        const M = 14;
        for (let k = 0; k <= M; k++) {
          const u = k / M;
          pts.push([
            XT.lerp(pA[0], pB[0], u),
            XT.lerp(pA[1], pB[1], u) - sag * Math.sin(u * Math.PI),
            XT.lerp(pA[2], pB[2], u)
          ]);
        }
        const outward = V.norm([(pA[0] + pB[0]) / 2, 0, (pA[2] + pB[2]) / 2]);
        const col = made % 2 === 0 ? XT.hex('#b01830') : XT.hex('#d9a63c');
        addRibbon(satin.mb, pts, 0.09, col, outward);
        made++;
      }
    }

    // ---- pinecones ----
    for (let i = 0; i < 24; i++) {
      const br = branches[(rnd() * branches.length) | 0];
      const k = br.pts.length - 1 - ((rnd() * 3) | 0);
      const p = br.pts[k];
      const c = [p[0], p[1] - 0.10, p[2]];
      addSphere(coneMesh.mb, c, 0.10, XT.hex('#4a2f1a'), 8, 6, [1, 1.5, 1]);
      addTube(coneMesh.mb, [[p[0], p[1], p[2]], [c[0], c[1] + 0.14, c[2]]], 0.012, 4, XT.hex('#3a2414'));
    }

    // ---- golden bells ----
    for (let i = 0; i < 16; i++) {
      const br = branches[(rnd() * branches.length) | 0];
      const k = 3 + ((rnd() * (br.pts.length - 4)) | 0);
      const p = br.pts[k];
      const c = [p[0], p[1] - 0.13, p[2]];
      addSphere(metal.mb, c, 0.055, XT.hex('#d9a63c'), 10, 8, [1, 0.9, 1]);
      addCone(metal.mb, [c[0], c[1] - 0.05, c[2]], [0, -1, 0], 0.05, 0.06, 10, XT.hex('#c9962e'));
      addTube(metal.mb, [p, [c[0], c[1] + 0.05, c[2]]], 0.006, 4, XT.hex('#8a6a3a'));
    }

    // ---- candy canes ----
    for (let i = 0; i < 9; i++) {
      const br = branches[(rnd() * branches.length) | 0];
      const k = 4 + ((rnd() * (br.pts.length - 5)) | 0);
      const p = br.pts[k];
      const dir = V.norm([p[0], 0, p[2]]);
      const side = V.norm(V.cross(dir, [0, 1, 0]));
      const pts = [];
      for (let s = 0; s <= 6; s++) {
        const u = s / 6;
        pts.push([p[0] - dir[0] * 0.02, p[1] - 0.05 - u * 0.30, p[2] - dir[2] * 0.02]);
      }
      const cx = p[0], cy = p[1] - 0.35, cz = p[2];
      for (let s = 1; s <= 6; s++) {
        const a = s / 6 * Math.PI;
        pts.push([cx + Math.sin(a) * 0.07 * side[0], cy + (1 - Math.cos(a)) * 0.07, cz + Math.sin(a) * 0.07 * side[2]]);
      }
      addTube(candyMesh.mb, pts, 0.026, 8, [1, 1, 1], 1);
    }

    // ---- glass icicles ----
    for (let i = 0; i < 28; i++) {
      const br = branches[(rnd() * branches.length) | 0];
      const k = 2 + ((rnd() * (br.pts.length - 3)) | 0);
      const p = br.pts[k];
      addCone(glassMesh.mb, [p[0], p[1] - 0.02, p[2]], [0, -1, 0], 0.08 + rnd() * 0.16, 0.016 + rnd() * 0.02, 6, XT.hex('#a8c8f0'));
    }

    // ---- gifts ----
    scene.wrapAtlas = XT.wrapAtlas();
    for (let i = 0; i < 13; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 1.6 + rnd() * 2.4;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const w = 0.34 + rnd() * 0.42, d = 0.34 + rnd() * 0.42, h = 0.24 + rnd() * 0.36;
      const gy = gh(x, z);
      const cy = gy + h / 2 - 0.02;
      const rot = rnd() * Math.PI * 2;
      const cell = (rnd() * 8) | 0;
      const u0 = (cell % 4) / 4, v0 = Math.floor(cell / 4) / 2;
      const uvRect = [u0 + 0.002, v0 + 0.002, u0 + 0.248, v0 + 0.498];
      addBox(giftMesh.mb, [x, cy, z], [w, h, d], rot, [1, 1, 1], uvRect);
      const rc = rnd() < 0.5 ? XT.hex('#b01830') : XT.hex('#d9a63c');
      const bandW = 0.055;
      addBox(satin.mb, [x, cy, z], [w + 0.012, h + 0.012, bandW], rot, rc);
      addBox(satin.mb, [x, cy, z], [bandW, h + 0.012, d + 0.012], rot, rc);
      const topY = cy + h / 2 + 0.02;
      addTorus(satin.mb, [x, topY, z], 0.075, 0.022, rc, Math.PI * 0.45, rot);
      addTorus(satin.mb, [x, topY, z], 0.075, 0.022, rc, -Math.PI * 0.45, rot + Math.PI / 2);
      addSphere(satin.mb, [x, topY + 0.01, z], 0.035, rc, 8, 6);
      addSphere(snowSolid.mb, [x, gy + 0.01, z], Math.max(w, d) * 0.45, XT.hex('#dfe8f5'), 10, 6, [1, 0.22, 1]);
    }

    // ---- snow ground ----
    {
      const SIZE = 220, SEG = 160;
      const mb = new MB();
      const base = XT.hex('#f4f4f2');
      for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) {
        const x = (i / SEG - 0.5) * SIZE, z = (j / SEG - 0.5) * SIZE;
        const y = gh(x, z);
        const e = 0.35;
        const hx = gh(x + e, z) - gh(x - e, z), hz = gh(x, z + e) - gh(x, z - e);
        const n = V.norm([-hx / (2 * e), 1, -hz / (2 * e)]);
        const tint = 0.92 + 0.12 * XT.noise2(x * 0.7 + 3, z * 0.7 + 9);
        mb.vert([x, y, z], n, XT.scalec(base, tint), [0, 0], rnd());
      }
      for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
        const a = j * (SEG + 1) + i, b = a + SEG + 1;
        mb.quad(a, b, b + 1, a + 1);
      }
      scene.meshes.push({ name: 'ground', program: 'ground', material: { bakedScale: 0.35 }, mb });
    }

    // ---- distant snowy pines ----
    for (let i = 0; i < 40; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 35 + rnd() * 25;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const gy = gh(x, z);
      const h = 1.8 + rnd() * 2.4;
      const dark = XT.hex('#081210');
      const snowc = XT.hex('#46536e');
      for (let cI = 0; cI < 3; cI++) {
        const t = cI / 3;
        const cy = gy + h * (0.05 + t * 0.28);
        const cr = h * 0.22 * (1 - t * 0.55);
        const ch = h * 0.45;
        addCone(distantMesh.mb, [x, cy, z], [0, 1, 0], ch, cr, 7, XT.mixc(dark, snowc, 0.15 + t * 0.25));
      }
    }

    // ---- far-off village lights ----
    for (let i = 0; i < 80; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = 34 + rnd() * 20;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const y = gh(x, z) + 0.25 + rnd() * 0.9;
      const warm = [XT.hex('#ffb060'), XT.hex('#ffd9a0'), XT.hex('#ff8a50')][(rnd() * 3) | 0];
      scene.distantLights.push({ pos: [x, y, z], color: warm, size: 0.08 + rnd() * 0.10, phase: rnd() });
    }

    // ---- falling snow ----
    {
      const COUNT = 1200;
      const flakes = new Float32Array(COUNT * 6);
      for (let i = 0; i < COUNT; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 11;
        const o = i * 6;
        flakes[o] = Math.cos(a) * r;
        flakes[o + 1] = rnd() * 11;
        flakes[o + 2] = Math.sin(a) * r;
        flakes[o + 3] = rnd();
        flakes[o + 4] = rnd();
        flakes[o + 5] = rnd();
      }
      scene.snow = { data: flakes, count: COUNT };
    }

    // ---- glow sprites (bulbs, star, village) ----
    for (const b of scene.bulbs) {
      scene.glowData.push({ c: b.pos, col: XT.scalec(b.color, b.intensity * 1.0), size: 0.08 + b.size * 1.0, phase: b.phase });
    }
    scene.glowData.push({ c: starPos, col: XT.scalec(XT.hex('#ffd98a'), 1.0), size: 0.9, phase: 0.3 });
    for (const dl of scene.distantLights) {
      scene.glowData.push({ c: dl.pos, col: XT.scalec(dl.color, 1.0), size: dl.size * 1.2, phase: dl.phase });
    }

    // ---- hero dynamic lights for specular glints ----
    const hero = [{ pos: scene.star.pos, color: XT.scalec(scene.star.color, 1.0) }];
    const mids = scene.bulbs.filter(b => b.pos[1] > y0 + 1.5 && b.pos[1] < y0 + H - 1.5);
    mids.sort((a, b) => Math.atan2(a.pos[2], a.pos[0]) - Math.atan2(b.pos[2], b.pos[0]));
    for (let i = 0; i < 7; i++) {
      const b = mids[Math.floor(i * mids.length / 7)];
      hero.push({ pos: b.pos, color: XT.scalec(b.color, b.intensity * 0.5) });
    }
    scene.heroLights = hero.slice(0, 8);

    // ---- bake light into vertices, then build final buffers ----
    XT.bakeLighting(scene.meshes, scene.bulbs, scene.star);
    for (const m of scene.meshes) m.built = m.mb.build();
    return scene;
  };

})(window.XT);
