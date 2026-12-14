import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng, vnoise2, srgb } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const treeCol = {
  barkA: srgb('#382b21'), barkB: srgb('#5d4b39'),
  leafDark: srgb('#142613'), leafMid: srgb('#2a451f'), leafLight: srgb('#455f2c'), leafGold: srgb('#72652f'), leafTeal: srgb('#1f3b31'),
  pineDark: srgb('#132a20'), pineMid: srgb('#234333'), pineLight: srgb('#3a5c41'),
  cypDark: srgb('#192f1d'), cypMid: srgb('#33512a'), cypLight: srgb('#5a7038'),
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/* ================================================================== */
/*  Procedural broadleaf foliage atlas (Canvas2D → CanvasTexture)       */
/* ================================================================== */
let _leafAtlas = null;
export function getLeafAtlas() {
  if (_leafAtlas) return _leafAtlas;
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const rnd = rng(7713);
  const leafPath = (len, wid) => {
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.5);
    ctx.bezierCurveTo(wid * 0.95, -len * 0.28, wid * 0.82, len * 0.2, 0, len * 0.5);
    ctx.bezierCurveTo(-wid * 0.82, len * 0.2, -wid * 0.95, -len * 0.28, 0, -len * 0.5);
    ctx.closePath();
  };
  const leafClusters = [
    { x: 0.5, y: 0.5, rx: 0.38, ry: 0.36, n: 26 },
    { x: 0.3, y: 0.34, rx: 0.22, ry: 0.2, n: 12 },
    { x: 0.71, y: 0.36, rx: 0.22, ry: 0.22, n: 13 },
    { x: 0.33, y: 0.71, rx: 0.22, ry: 0.2, n: 12 },
    { x: 0.69, y: 0.7, rx: 0.23, ry: 0.22, n: 13 },
    { x: 0.52, y: 0.16, rx: 0.15, ry: 0.12, n: 7 },
    { x: 0.5, y: 0.86, rx: 0.16, ry: 0.1, n: 6 },
  ];
  // subtle twigs behind the leaves
  ctx.lineCap = 'round';
  for (const cl of leafClusters) {
    ctx.strokeStyle = 'rgba(42,31,20,0.55)';
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 3; k++) {
      const a = rnd() * TAU, l = (0.35 + rnd() * 0.45) * S * cl.rx;
      ctx.beginPath(); ctx.moveTo(cl.x * S, cl.y * S);
      ctx.quadraticCurveTo(cl.x * S + Math.cos(a + 0.5) * l * 0.5, cl.y * S + Math.sin(a + 0.5) * l * 0.5, cl.x * S + Math.cos(a) * l, cl.y * S + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  // three passes: shadow leaves → mid leaves → sunlit top leaves
  const palettes = [
    ['#162510', '#1e2f15', '#172918'],
    ['#2a401e', '#344c23', '#264024', '#3c5227'],
    ['#4e6530', '#596f36', '#66763d', '#455e2b', '#727e45'],
  ];
  for (let pass = 0; pass < 3; pass++) {
    for (const cl of leafClusters) {
      const count = Math.round(cl.n * (pass === 0 ? 1.0 : pass === 1 ? 0.85 : 0.42));
      for (let i = 0; i < count; i++) {
        const ang = rnd() * TAU, rr = Math.pow(rnd(), 0.62);
        const px = (cl.x + Math.cos(ang) * rr * cl.rx) * S;
        const py = (cl.y + Math.sin(ang) * rr * cl.ry) * S;
        // keep all leaves inside the card so edges do not clip
        if (px < 30 || px > S - 30 || py < 30 || py > S - 30) continue;
        const len = S * (0.085 + rnd() * 0.065) * (pass === 2 ? 0.88 : 1.0);
        const wid = len * (0.36 + rnd() * 0.14);
        const rot = rnd() * TAU;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        const pal = palettes[pass];
        ctx.fillStyle = pal[Math.floor(rnd() * pal.length)];
        ctx.globalAlpha = pass === 0 ? 0.94 : 0.97;
        leafPath(len, wid);
        ctx.fill();
        // central vein + a few side veins
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = pass === 0 ? '#101c0b' : (pass === 1 ? '#243a17' : '#3c5222');
        ctx.lineWidth = Math.max(1.0, len * 0.022);
        ctx.beginPath(); ctx.moveTo(0, -len * 0.46); ctx.lineTo(0, len * 0.45); ctx.stroke();
        ctx.lineWidth = Math.max(0.7, len * 0.012);
        for (let v = 0; v < 3; v++) {
          const yy = -len * 0.22 + v * len * 0.2;
          ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(wid * 0.6, yy + len * 0.12); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(-wid * 0.6, yy + len * 0.12); ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _leafAtlas = tex;
  return tex;
}

/* ================================================================== */
/*  Geometry helpers                                                   */
/* ================================================================== */
function pushTube(pos, nrm, col, part, sway, uv, pts, radii, sides, colorA, colorB, heightRef) {
  const n = pts.length; let prevN = null; const tan = V();
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (i === 0) tan.copy(pts[1]).sub(pts[0]); else if (i === n - 1) tan.copy(pts[n - 1]).sub(pts[n - 2]); else tan.copy(pts[i + 1]).sub(pts[i - 1]);
    tan.normalize();
    let nn = !prevN ? (Math.abs(tan.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)) : prevN.clone();
    nn.addScaledVector(tan, -nn.dot(tan)); if (nn.lengthSq() < 1e-6) nn.set(1, 0, 0); nn.normalize(); prevN = nn.clone();
    const bin = V().crossVectors(tan, nn).normalize();
    const r = radii[i];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const nx = nn.x * ca + bin.x * sa, ny = nn.y * ca + bin.y * sa, nz = nn.z * ca + bin.z * sa;
      pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); nrm.push(nx, ny, nz);
      const c = mix3(colorA, colorB, clamp(p.y / heightRef + (sa * 0.5 + 0.5) * 0.3, 0, 1));
      col.push(c[0], c[1], c[2]); part.push(0); uv.push(0, 0); sway.push(clamp(p.y / heightRef, 0, 1) * 0.55);
    }
  }
  const base = (pos.length / 3) - n * sides;
  return { base, n, sides };
}
function tubeIndices(idx, base, n, sides) {
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = base + i * sides + k, b = base + i * sides + (k + 1) % sides, c = base + (i + 1) * sides + k, d = base + (i + 1) * sides + (k + 1) % sides;
    idx.push(a, c, b, b, c, d);
  }
}

let _nrmArr = null;
function nrmPush(nx, ny, nz, x, y, z, radii) {
  let ax = nx / radii[0], ay = ny / radii[1], az = nz / radii[2];
  const l = 1 / (Math.hypot(ax, ay, az) || 1);
  _nrmArr.push(ax * l, ay * l, az * l);
}
function pushBlob(pos, idx, col, part, sway, uv, center, radii, rnd, colorDark, colorLight, heightRef, detail = 1) {
  const ico = detail === 0 ? new THREE.IcosahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 1);
  const p = ico.attributes.position; const base = pos.length / 3;
  const seedA = rnd() * 10, seedB = rnd() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n1 = vnoise2(x * 1.8 + seedA, z * 1.8 + y * 1.3 + seedB, 3);
    const n2 = vnoise2(y * 2.2 + seedB, x * 2.0 - z * 1.2 + seedA, 7);
    const k = 0.8 + 0.35 * n1 + 0.16 * (n2 - 0.5);
    const px = center.x + x * radii[0] * k, py = center.y + y * radii[1] * k, pz = center.z + z * radii[2] * k;
    pos.push(px, py, pz);
    const nx = x, ny = y, nz = z; nrmPush(nx, ny, nz, x, y, z, radii);
    const shade = clamp(0.5 + 0.42 * y + (n1 - 0.5) * 0.35 + (center.y / heightRef - 0.6) * 0.5, 0, 1);
    const c = mix3(colorDark, colorLight, shade);
    col.push(c[0], c[1], c[2]); part.push(1); uv.push(0, 0); sway.push(clamp((center.y - radii[1] * 0.5) / heightRef + 0.38, 0.35, 0.98));
  }
  for (let i = 0; i < p.count; i += 3) idx.push(base + i, base + i + 1, base + i + 2);
  ico.dispose();
}

/* Individual textured leaf-cluster card with radial (crown) normals. */
function pushLeafCard(pos, nrm, col, part, sway, uv, idx, center, crownC, size, rnd, heightRef, tint, brightness) {
  const base = pos.length / 3;
  // random plane basis; bias towards the outward radial direction for a fuller silhouette
  const out = V(center.x - crownC.x, center.y - crownC.y + 0.5, center.z - crownC.z).normalize();
  const rv = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
  const n = out.clone().multiplyScalar(0.35 + rnd() * 0.5).add(rv.multiplyScalar(0.85)).normalize();
  let t = V().crossVectors(n, Math.abs(n.y) > 0.85 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
  const b = V().crossVectors(n, t).normalize();
  const roll = rnd() * TAU; const cr = Math.cos(roll), sr = Math.sin(roll);
  const t2 = t.clone().multiplyScalar(cr).addScaledVector(b, sr);
  const b2 = b.clone().multiplyScalar(cr).addScaledVector(t, -sr);
  const hw = size * 0.5, hh = size * 0.5 * (0.86 + rnd() * 0.24);
  const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
  const swayV = clamp((center.y - 0.5 - size * 0.3) / heightRef + 0.4, 0.35, 1.0);
  for (let ci = 0; ci < 4; ci++) {
    const [sx, sy, u, v] = corners[ci];
    const cup = 0.14 * size * (1 - sx * sx * 0.8);
    const px = center.x + t2.x * sx * hw + b2.x * sy * hh + n.x * cup;
    const py = center.y + t2.y * sx * hw + b2.y * sy * hh + n.y * cup;
    const pz = center.z + t2.z * sx * hw + b2.z * sy * hh + n.z * cup;
    pos.push(px, py, pz);
    // normals blend card orientation with spherical crown normal for soft volumetric lighting
    const rad = V(px - crownC.x, (py - crownC.y) * 0.85 + 1.2, pz - crownC.z).normalize();
    const nn = rad.multiplyScalar(0.72).addScaledVector(n, 0.28).normalize();
    nrm.push(nn.x, nn.y, nn.z);
    // baked tone: upper / outer faces brighter, interior & lower faces darker
    const up = (py - crownC.y) / 4.5;
    const sh = clamp((0.62 + 0.36 * up + (sx * 0.06) + (sy > 0 ? 0.1 : -0.06)) * brightness, 0.36, 1.22);
    col.push(sh * tint[0], sh * tint[1], sh * tint[2]);
    part.push(2); uv.push(u, v); sway.push(swayV + (sy > 0 ? 0.04 : -0.02));
  }
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function finalizeTree(pos, nrm, col, part, sway, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/* -------- broadleaf oak: sculpted trunk + branches + tileable leaf-cluster cards -------- */
function makeOak(seed) {
  const rnd = rng(seed * 101 + 17);
  const H = 12.2 + rnd() * 2.6;
  const pos = [], nrm = [], col = [], part = [], sway = [], uv = [], idx = [];
  _nrmArr = nrm;
  const lean = (rnd() - 0.5) * 1.2, leanZ = (rnd() - 0.5) * 1.0;
  // trunk with root flare
  const tp = [V(0, -0.3, 0), V(lean * 0.22, H * 0.2, leanZ * 0.2), V(lean * 0.62, H * 0.44, leanZ * 0.55), V(lean, H * 0.7, leanZ)];
  const tr = [0.82, 0.48, 0.35, 0.17];
  const tb = pushTube(pos, nrm, col, part, sway, uv, tp, tr, 8, treeCol.barkA, treeCol.barkB, H); tubeIndices(idx, tb.base, tb.n, tb.sides);
  const branchCount = 5 + Math.floor(rnd() * 2);
  const tips = [];
  for (let b = 0; b < branchCount; b++) {
    const a = (b / branchCount) * TAU + rnd() * 0.7;
    const y0 = H * (0.4 + rnd() * 0.24);
    const len = 3.0 + rnd() * 2.6;
    const start = V(lean * (y0 / H * 1.42), y0, leanZ * (y0 / H * 1.42));
    const mid = start.clone().add(V(Math.cos(a) * len * 0.52, len * 0.28, Math.sin(a) * len * 0.52));
    const end = start.clone().add(V(Math.cos(a) * len, len * (0.7 + rnd() * 0.4), Math.sin(a) * len));
    const tb2 = pushTube(pos, nrm, col, part, sway, uv, [start, mid, end], [0.24, 0.14, 0.045], 5, treeCol.barkA, treeCol.barkB, H);
    tubeIndices(idx, tb2.base, tb2.n, tb2.sides);
    tips.push(end);
    // secondary twig
    if (rnd() > 0.35) {
      const m2 = mid.clone().lerp(end, 0.45);
      const e2 = m2.clone().add(V((rnd() - 0.5) * 2.4, 1.0 + rnd() * 1.4, (rnd() - 0.5) * 2.4));
      const tb3 = pushTube(pos, nrm, col, part, sway, uv, [m2, m2.clone().lerp(e2, 0.5).add(V(0, 0.25, 0)), e2], [0.11, 0.07, 0.02], 4, treeCol.barkA, treeCol.barkB, H);
      tubeIndices(idx, tb3.base, tb3.n, tb3.sides); tips.push(e2);
    }
  }
  // clump centres: around branch tips & crown shell
  const crownC = V(lean * 0.85, H * 0.83, leanZ * 0.85);
  const clumps = [];
  for (const t of tips) clumps.push(V(lerp(t.x, crownC.x, 0.25) + (rnd() - 0.5) * 0.8, t.y + 0.2 + rnd() * 0.7, lerp(t.z, crownC.z, 0.25) + (rnd() - 0.5) * 0.8));
  const extra = 4;
  for (let i = 0; i < extra; i++) {
    const a = rnd() * TAU, rr = Math.pow(rnd(), 0.6) * 3.1;
    clumps.push(V(crownC.x + Math.cos(a) * rr, crownC.y + (rnd() - 0.3) * 2.9 - rr * 0.18, crownC.z + Math.sin(a) * rr));
  }
  // cards per clump: cluster of 4-5 large cards + 1-2 smaller ones
  const hueShift = rnd();
  for (let ci = 0; ci < clumps.length; ci++) {
    const c0 = clumps[ci];
    const nCards = ci < extra ? 5 : 5;
    for (let k = 0; k < nCards; k++) {
      const off = V((rnd() - 0.5) * 2.2, (rnd() - 0.5) * 1.8, (rnd() - 0.5) * 2.2);
      const center = c0.clone().add(off);
      const size = 2.45 + rnd() * 1.4 + (ci < extra ? 0.35 : 0);
      const tint = mix3([0.95, 1.0, 0.93], [1.03, 1.0, 0.84], hueShift * 0.5 + rnd() * 0.3);
      pushLeafCard(pos, nrm, col, part, sway, uv, idx, center, crownC, size, rnd, H, tint, 0.74 + rnd() * 0.2);
    }
  }
  return finalizeTree(pos, nrm, col, part, sway, uv, idx);
}

/* Low-poly invisible-in-colour canopy proxy for the shadow pass (layer 1 only). */
function makeOakShadowProxy() {
  const pos = [], nrm = [], idx = [];
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const lumps = [[0.0, 0.0, 0.0, 3.6, 2.4, 3.4], [-1.8, -0.9, 0.6, 2.6, 1.9, 2.4], [1.9, -0.7, -0.5, 2.5, 1.8, 2.6], [0.2, 1.5, 0.2, 2.4, 1.7, 2.3], [0.1, -1.2, -1.8, 2.3, 1.5, 2.2]];
  const src = ico.attributes.position; const srcIdx = ico.index;
  for (const [cx, cy, cz, sx, sy, sz] of lumps) {
    const base = pos.length / 3;
    for (let i = 0; i < src.count; i++) {
      const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
      pos.push(cx + x * sx, cy + y * sy, cz + z * sz); nrm.push(x, y, z);
    }
    const ic = srcIdx ? srcIdx.count : src.count;
    for (let i = 0; i < ic; i++) idx.push(base + (srcIdx ? srcIdx.getX(i) : i));
  }
  ico.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
  return g;
}

/* -------- tall pine / fir (opaque layered boughs) -------- */
function makePine(seed) {
  const rnd = rng(seed * 211 + 31);
  const H = 13.8 + rnd() * 3.2;
  const pos = [], nrm = [], col = [], part = [], sway = [], uv = [], idx = [];
  _nrmArr = nrm;
  const tp = [V(0, -0.3, 0), V(0, H * 0.35, 0), V(0, H * 0.72, 0)];
  const tb = pushTube(pos, nrm, col, part, sway, uv, tp, [0.44, 0.27, 0.1], 6, treeCol.barkA, treeCol.barkB, H); tubeIndices(idx, tb.base, tb.n, tb.sides);
  const tiers = 10;
  for (let t = 0; t < tiers; t++) {
    const ft = t / (tiers - 1);
    const y0 = H * (0.15 + ft * 0.77);
    const rad = (1 - ft * 0.88) * (2.45 + rnd() * 0.8) + 0.26;
    const th = (H * 0.32) * (1 - ft * 0.42) + 0.65;
    const sides = 11;
    const base = pos.length / 3;
    const rot = rnd() * TAU;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU + rot;
      const jag = 0.74 + 0.46 * rnd();
      const droop = (rnd() - 0.3) * 0.62;
      const R1 = rad * jag;
      const x = Math.cos(a) * R1, z = Math.sin(a) * R1;
      pos.push(x, y0 + droop - R1 * 0.14, z); nrm.push(x, 0.35, z); _normalizeLast(nrm);
      const cd = mix3(treeCol.pineDark, treeCol.pineMid, rnd() * 0.55);
      col.push(cd[0] * 0.82, cd[1] * 0.82, cd[2] * 0.82); part.push(1); uv.push(0, 0); sway.push(clamp((y0 - 0.4) / H + 0.36, 0.35, 0.98));
      const R2 = R1 * 0.42, y2 = y0 + th * 0.55;
      pos.push(Math.cos(a) * R2, y2, Math.sin(a) * R2); nrm.push(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5); _normalizeLast(nrm);
      const cl = mix3(treeCol.pineMid, treeCol.pineLight, rnd() * 0.55);
      col.push(cl[0], cl[1], cl[2]); part.push(1); uv.push(0, 0); sway.push(clamp((y2 - 0.2) / H + 0.36, 0.4, 1.0));
    }
    const topIdx = pos.length / 3;
    pos.push(0, y0 + th, 0); nrm.push(0, 1, 0); col.push(...treeCol.pineLight.map(v => v * 0.86)); part.push(1); uv.push(0, 0); sway.push(clamp(y0 / H + 0.44, 0.5, 1.0));
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      const o0 = base + k * 2, o1 = base + k1 * 2, m0 = o0 + 1, m1 = o1 + 1;
      idx.push(o0, o1, m0, o1, m1, m0);
      idx.push(m0, m1, topIdx);
    }
  }
  return finalizeTree(pos, nrm, col, part, sway, uv, idx);
}
function _normalizeLast(nrm) {
  const n = nrm.length; const x = nrm[n - 3], y = nrm[n - 2], z = nrm[n - 1]; const l = 1 / (Math.hypot(x, y, z) || 1);
  nrm[n - 3] = x * l; nrm[n - 2] = y * l; nrm[n - 1] = z * l;
}

/* -------- slender cypress / cedar -------- */
function makeCypress(seed) {
  const rnd = rng(seed * 307 + 11);
  const H = 13 + rnd() * 3.2;
  const pos = [], nrm = [], col = [], part = [], sway = [], uv = [], idx = [];
  _nrmArr = nrm;
  const tp = [V(0, -0.3, 0), V(0, H * 0.45, 0)];
  const tb = pushTube(pos, nrm, col, part, sway, uv, tp, [0.4, 0.14], 6, treeCol.barkA, treeCol.barkB, H); tubeIndices(idx, tb.base, tb.n, tb.sides);
  const blobs = 10;
  for (let i = 0; i < blobs; i++) {
    const f = i / (blobs - 1);
    const y = H * (0.2 + f * 0.76);
    const r = (0.45 + 1.35 * Math.sin(Math.PI * Math.pow(f, 0.8))) * (0.82 + rnd() * 0.28);
    const off = (rnd() - 0.5) * 0.55;
    const dark = mix3(treeCol.cypDark, treeCol.cypMid, rnd() * 0.35);
    const light = mix3(treeCol.cypMid, treeCol.cypLight, rnd() * 0.5);
    pushBlob(pos, idx, col, part, sway, uv, V(off, y, (rnd() - 0.5) * 0.4), [r, r * 1.55, r], rnd, dark, light, H, 0);
  }
  return finalizeTree(pos, nrm, col, part, sway, uv, idx);
}

/* ================================================================== */
/*  Tree material (bark + opaque conifers + textured leaf-cluster cards) */
/* ================================================================== */
const TREE_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aPart;
attribute float aSway;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uDragonPos;
uniform float uWingGust;
uniform float uWindStrength;
uniform vec2 uWindDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying float vPart;
varying float vTint;
varying vec2 vUv;
void main(){
  #ifdef USE_INSTANCING
    mat4 im = instanceMatrix;
  #else
    mat4 im = mat4(1.0);
  #endif
  vec4 ip = modelMatrix * im * vec4(0.0, 0.0, 0.0, 1.0);
  float ph = dot(ip.xz, vec2(0.047, 0.039));
  float t = uTime;
  float gustBase = uWindStrength * 0.62 + 0.25;
  float sway1 = sin(t * 1.15 + ph) * 0.55 + sin(t * 2.3 + ph * 2.1 + position.y * 0.22) * 0.3 + sin(t * 4.1 + ph * 3.3 + position.x * 0.3) * 0.15;
  vec2 wdir = normalize(uWindDir + vec2(0.001));
  vec3 disp = vec3(wdir.x, 0.0, wdir.y) * sway1 * gustBase * aSway * 0.42;
  disp.x += sin(t * 3.3 + ph * 2.0 + position.y * 0.6) * aSway * 0.12 * gustBase;
  disp.z += cos(t * 2.9 + ph * 2.4 + position.x * 0.5) * aSway * 0.10 * gustBase;
  vec3 toD = ip.xyz - uDragonPos;
  float dist = length(toD.xz);
  float reach = exp(-dist * dist * 0.00042);
  float ring = sin(t * 7.5 - dist * 0.15 + ph * 1.5);
  vec2 away = normalize(toD.xz + vec2(0.001));
  disp += vec3(away.x, 0.0, away.y) * (uWingGust * reach * (0.55 + 0.85 * ring) * aSway * 1.2);
  disp.y -= abs(uWingGust * reach * ring) * aSway * 0.32;
  // extra leaf flutter for alpha cards
  if (aPart > 1.5) {
    disp.x += sin(t * 5.2 + ph * 4.1 + position.y * 1.7 + position.x) * 0.09 * aSway;
    disp.z += cos(t * 4.6 + ph * 3.3 + position.x * 1.5) * 0.08 * aSway;
  }
  vec3 p = position + disp;
  vec4 wp = modelMatrix * im * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * mat3(im) * normal);
  vColor = aColor;
  vPart = aPart;
  vUv = uv;
  float th = dot(floor(ip.xz * 0.11), vec2(12.9898, 78.233));
  vTint = 0.84 + 0.34 * fract(sin(th) * 43758.5453);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const TREE_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying float vPart;
varying float vTint;
varying vec2 vUv;
${COMMON_GLSL}
uniform sampler2D uLeafTex;
uniform float uDayAmount;
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (vPart > 1.5) {
    // alpha-tested leaf-cluster card
    vec4 tex = texture2D(uLeafTex, vUv);
    if (tex.a < 0.36) discard;
    if (dot(N, V) < 0.0) N = -N;
    N = normalize(N + vec3(0.0, 0.25, 0.0));
    vec3 albedo = tex.rgb * vColor * vTint * 1.08;
    float sh = dq_getShadow(vWorldPos, N);
    float ndl = dot(N, uSunDir);
    float wrap = clamp((ndl + 0.5) / 1.5, 0.0, 1.0);
    vec3 sun = uSunColor * (wrap * 0.95 + max(ndl, 0.0) * 0.2) * mix(0.45, 1.0, sh);
    vec3 amb = dq_ambient(N) * (0.72 + 0.34 * N.y);
    float trans = pow(clamp(dot(-N, uSunDir), 0.0, 1.0), 1.25) + pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 4.0) * 0.5;
    vec3 col = albedo * (sun + amb);
    col += albedo * uSunColor * trans * 0.5 * (0.35 + 0.65 * uDayAmount);
    col += albedo * (uAmbientSky * 0.2 + uFogSunColor * 0.05);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    col += (albedo + vec3(0.02, 0.03, 0.01)) * pow(1.0 - ndv, 3.0) * (uAmbientSky * 0.28 + uSunColor * 0.12 * sh);
    col = mix(col, col * 0.84 + vec3(0.012, 0.018, 0.024), uWetness * 0.4);
    col += albedo * dq_fireLight(vWorldPos, N) * 2.2;
    col += albedo * dq_flashLight(N) * 2.0;
    col = dq_applyFog(col, vWorldPos);
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  if (dot(N, V) < 0.0) N = -N;
  vec3 albedo = vColor * vTint;
  float sh = dq_getShadow(vWorldPos, N);
  float ndl = dot(N, uSunDir);
  vec3 col;
  if (vPart > 0.5) {
    // opaque conifer / cypress foliage
    float wrap = clamp((ndl + 0.38) / 1.38, 0.0, 1.0);
    float shW = mix(1.0, sh, 0.78);
    vec3 sun = uSunColor * (wrap * 0.9 + max(ndl, 0.0) * 0.22) * shW;
    vec3 amb = dq_ambient(N) * (0.68 + 0.3 * N.y);
    float nleaf = dq_noise2(vWorldPos.xz * 0.8 + vWorldPos.y * 1.3 + vWorldPos.x * 0.3);
    albedo *= 0.8 + 0.42 * nleaf;
    col = albedo * (sun * 0.82 + amb);
    vec3 trans = albedo * uSunColor * pow(clamp(dot(-N, uSunDir), 0.0, 1.0), 1.35) * 0.42 * (0.35 + 0.65 * uDayAmount);
    col += trans * vTint;
    col += albedo * uAmbientSky * 0.24;
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    col += (albedo * 0.8 + vec3(0.03, 0.04, 0.015)) * pow(1.0 - ndv, 3.0) * (uAmbientSky * 0.3 + uSunColor * 0.14 * sh);
  } else {
    // bark
    float nb = dq_noise2(vWorldPos.xz * 1.1 + vWorldPos.y * 2.2);
    albedo *= 0.72 + 0.5 * nb;
    col = albedo * (uSunColor * max(ndl, 0.0) * sh + dq_ambient(N) * 0.95);
  }
  col = mix(col, col * 0.82 + vec3(0.015, 0.022, 0.03), uWetness * 0.45);
  col += albedo * dq_fireLight(vWorldPos, N) * 2.2;
  col += albedo * dq_flashLight(N) * 2.2;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

let _treeMat = null;
export function getTreeMaterial() {
  if (_treeMat) return _treeMat;
  _treeMat = new THREE.ShaderMaterial({
    uniforms: attachU({ uLeafTex: { value: getLeafAtlas() }, uDayAmount: U.uDayAmount }),
    vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, side: THREE.DoubleSide,
  });
  return _treeMat;
}

let _variants = null;
export function getTreeVariants() {
  if (_variants) return _variants;
  _variants = [
    { type: 'oak', geo: makeOak(1), height: 12.8, color: 0, leafy: true },
    { type: 'oak', geo: makeOak(2), height: 13.2, color: 0, leafy: true },
    { type: 'pine', geo: makePine(3), height: 14.5, color: 1, leafy: false },
    { type: 'pine', geo: makePine(4), height: 14.8, color: 1, leafy: false },
    { type: 'cypress', geo: makeCypress(5), height: 13.5, color: 2, leafy: false },
    { type: 'cypress', geo: makeCypress(6), height: 13.8, color: 2, leafy: false },
  ];
  return _variants;
}

let _proxyGeo = null, _proxyMat = null;
function getOakProxy() {
  if (!_proxyGeo) _proxyGeo = makeOakShadowProxy();
  if (!_proxyMat) _proxyMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  return { geo: _proxyGeo, mat: _proxyMat };
}

/* Scatter trees across an island and build sector-batched InstancedMeshes.
   opts: count, mix [oak, pine, cypress], exclude = [{x,z,r}] local circles, seed */
export function scatterTrees(island, parent, opts = {}) {
  const p = island.params;
  const rnd = rng((p.seed || 1) * 9187 + 43);
  const variants = getTreeVariants();
  const mat = getTreeMaterial();
  const mixWeights = opts.mix || [0.42, 0.36, 0.22];
  const area = Math.PI * p.R * p.R;
  const target = opts.count ?? Math.round(area / 1000 * (opts.density ?? 26));
  const exclude = opts.exclude || [];
  const buckets = new Map();
  const proxyBuckets = new Map();
  const sectors = 4, sectorAng = TAU / sectors;
  let placed = 0, tries = 0;
  const maxTries = target * 10;
  while (placed < target && tries < maxTries) {
    tries++;
    const rr = Math.sqrt(rnd()) * 0.93, th = rnd() * TAU;
    const rb = island.Rb(th);
    const lx = Math.cos(th) * rb * rr, lz = Math.sin(th) * rb * rr;
    const info = island.sampleTop(lx, lz);
    if (info.u > 0.93) continue;
    if (info.h < 2.5) continue;
    if (info.lakeW > 0.03 || info.riverW > 0.08) continue;
    if (info.flatW > 0.12) continue;
    const N = island.normalAt(lx, lz);
    if (N.y < 0.7) continue;
    const hN = info.h / (p.peaks.reduce((m, q) => Math.max(m, q.h), 0) + p.baseH + 1);
    if (hN > 0.62 + rnd() * 0.1) continue;
    const clump = vnoise2(lx * 0.018 + p.seed * 1.7, lz * 0.018 - p.seed, 13);
    if (clump < 0.33 + rnd() * 0.16) continue;
    let blocked = false;
    for (const ex of exclude) if (Math.hypot(lx - ex.x, lz - ex.z) < ex.r) { blocked = true; break; }
    if (blocked) continue;
    const kindR = rnd();
    const alt = clamp(hN * 1.5 + (opts.pineBias ?? 0), 0, 1);
    let w0 = mixWeights[0] * (1 - alt * 0.75), w1 = mixWeights[1] * (0.75 + alt * 1.3), w2 = mixWeights[2] * (0.65 + alt * 0.2);
    const tot = w0 + w1 + w2; let pick = kindR * tot, vi;
    if ((pick -= w0) < 0) vi = Math.floor(rnd() * 2);
    else if ((pick -= w1) < 0) vi = 2 + Math.floor(rnd() * 2);
    else vi = 4 + Math.floor(rnd() * 2);
    const v = variants[vi];
    const sc = (0.74 + rnd() * 0.62) * (opts.scale ?? 1.0) * (hN > 0.35 ? 0.82 : 1.0);
    const rotY = rnd() * TAU;
    const pos = new THREE.Vector3(p.cx + lx, p.cy + info.h - 0.25, p.cz + lz);
    const sec = Math.floor(((th + Math.PI) / TAU) * sectors) % sectors;
    const key = vi + '-' + sec;
    if (!buckets.has(key)) buckets.set(key, { vi, mats: [] });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const s = new THREE.Vector3(sc, sc * (0.9 + rnd() * 0.2), sc);
    m.compose(pos, q, s);
    buckets.get(key).mats.push(m);
    if (v.leafy) {
      if (!proxyBuckets.has(sec)) proxyBuckets.set(sec, []);
      // proxy canopy stored relative to trunk base (same instance transform, shifted up)
      const pm = new THREE.Matrix4().compose(pos, q, s);
      proxyBuckets.get(sec).push(pm);
    }
    placed++;
  }
  const meshes = [];
  for (const { vi, mats } of buckets.values()) {
    const v = variants[vi];
    const im = new THREE.InstancedMesh(v.geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.frustumCulled = true;
    if (!v.leafy) im.layers.enable(1); // opaque conifers cast shadows directly; leafy cards use proxy blobs
    else im.layers.set(0);
    im.userData.isTree = true;
    parent.add(im); meshes.push(im);
  }
  // shadow-only canopy proxies for broadleaf trees (layer 1 = shadow cameras only, offset up to the crown)
  const proxy = getOakProxy();
  for (const [sec, mats] of proxyBuckets.entries()) {
    const im = new THREE.InstancedMesh(proxy.geo, proxy.mat, mats.length);
    const off = new THREE.Matrix4().makeTranslation(0, 10.6, 0);
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i].clone().multiply(off);
      im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.frustumCulled = true;
    im.layers.set(1);
    im.userData.isTreeShadow = true;
    parent.add(im);
  }
  island.treeCount = placed; island.treeMeshes = meshes;
  return placed;
}
