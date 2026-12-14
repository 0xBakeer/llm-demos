// Inside the Loop — floating islands, cliffs, vegetation, waterfalls and drifting islets.
import * as THREE from 'three';
import {
  MAT, shared, GLSL_NOISE, makeCanvas, canvasTexture, makeGlowSprite, Kit, rbox, cyl, sphere, cone, ico, octa, torus,
  mulberry32, vnoise, fbm2, clamp, lerp, damp, TAU,
} from './core.js';

// ---------------------------------------------------------------------------
// Island terrain
// ---------------------------------------------------------------------------
export function createIsland({
  rx = 112, rz = 72, depth = 48, seed = 1, detail = 1, flat = 0.78,
  palette = { a: 0x7f9a5c, b: 0x617f55, c: 0xa3a068, rim: 0x8d9560 },
  rocks = { a: 0x9d8370, b: 0x74686f, c: 0xb29274, moss: 0x6e865a },
}) {
  const group = new THREE.Group(); group.name = 'island';
  const boundary = (th) => 1 + 0.045 * Math.sin(3 * th + seed * 1.3) + 0.032 * Math.sin(7 * th + seed * 2.1) + 0.015 * Math.sin(13 * th + seed * 0.7);
  const normRho = (x, z) => {
    const th = Math.atan2(z / rz, x / rx);
    return Math.sqrt((x / rx) ** 2 + (z / rz) ** 2) / boundary(th);
  };
  const heightAt = (x, z) => {
    const rho = normRho(x, z);
    if (rho <= flat) {
      return 0.06 * (vnoise(x * 0.08 + seed * 3.1, z * 0.08 + seed) - 0.5) * (rho / flat);
    }
    const t = clamp((rho - flat) / (1 - flat), 0, 1);
    const s = t * t * (3 - 2 * t);
    const base = 1.55 + 1.25 * fbm2(x * 0.045 + seed * 2.3, z * 0.045 + seed * 1.1, 3);
    return s * base + 0.12 * (vnoise(x * 0.3 + seed, z * 0.3) - 0.5) * t;
  };

  const cA = new THREE.Color(palette.a), cB = new THREE.Color(palette.b), cC = new THREE.Color(palette.c), cRim = new THREE.Color(palette.rim);
  const rA = new THREE.Color(rocks.a), rB = new THREE.Color(rocks.b), rC = new THREE.Color(rocks.c), rMoss = new THREE.Color(rocks.moss), rSoil = new THREE.Color(0x6b4d38);
  const col = new THREE.Color();

  // --- top surface ---------------------------------------------------------
  const ANG = 128, RINGS = detail > 0.8 ? 20 : 14;
  const pos = [], cols = [], uvs = [], idx = [];
  for (let j = 0; j <= RINGS; j++) {
    const rho = j / RINGS;
    for (let i = 0; i < ANG; i++) {
      const th = (i / ANG) * TAU;
      const b = boundary(th);
      const r = rho * b;
      const x = rx * r * Math.cos(th), z = rz * r * Math.sin(th);
      let y;
      if (rho <= flat) y = 0.06 * (vnoise(x * 0.08 + seed * 3.1, z * 0.08 + seed) - 0.5) * (rho / flat);
      else {
        const t = (rho - flat) / (1 - flat); const s = t * t * (3 - 2 * t);
        y = s * (1.55 + 1.25 * fbm2(x * 0.045 + seed * 2.3, z * 0.045 + seed * 1.1, 3)) + 0.12 * (vnoise(x * 0.3 + seed, z * 0.3) - 0.5) * t;
      }
      pos.push(x, y, z); uvs.push(x / (rx * 2), z / (rz * 2));
      const n1 = fbm2(x * 0.032 + seed * 3.7, z * 0.032 + seed * 1.9, 4);
      const n2 = vnoise(x * 0.17 + seed, z * 0.17 + 4.3);
      col.copy(cA).lerp(cB, clamp(0.15 + n1 * 0.95, 0, 1));
      col.lerp(cC, clamp((n2 - 0.52) * 1.15, 0, 0.48));
      if (rho > 0.9) col.lerp(cRim, (rho - 0.9) * 3.5 * (0.4 + n2 * 0.5));
      // slightly darker centre lawn, sun-kissed outer hills
      if (rho < flat) col.multiplyScalar(0.9 + 0.12 * n1);
      cols.push(col.r, col.g, col.b);
    }
  }
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < ANG; i++) {
      const a = j * ANG + i, b = j * ANG + (i + 1) % ANG, c = (j + 1) * ANG + i, d = (j + 1) * ANG + (i + 1) % ANG;
      idx.push(a, b, c, b, d, c);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  topGeo.setIndex(idx); topGeo.computeVertexNormals();
  const topMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.5 });
  const topMesh = new THREE.Mesh(topGeo, topMat); topMesh.receiveShadow = true; topMesh.castShadow = false;
  group.add(topMesh);

  // --- cliff underside ------------------------------------------------------
  const CA = 100, CR = 14;
  const cp = [], cc = [], ci = [];
  const rockCol = new THREE.Color();
  for (let k = 0; k <= CR; k++) {
    const t = k / CR;
    for (let i = 0; i < CA; i++) {
      const th = (i / CA) * TAU;
      const b = boundary(th) + 0.004;
      const edgeX = rx * b * Math.cos(th), edgeZ = rz * b * Math.sin(th);
      const edgeY = k === 0 ? heightAt(edgeX * 0.985, edgeZ * 0.985) - 0.08 : 0;
      const cy = k === 0 ? edgeY : 0;
      let rs = Math.pow(1 - t, 0.62);
      const wob = 1 + (k > 0 ? 0.09 * Math.sin(th * 5 + t * 9 + seed * 2.0) + 0.05 * Math.sin(th * 11 - t * 5 + seed) : 0) * Math.min(1, t * 2.5);
      rs *= wob;
      const x = rx * b * Math.cos(th) * rs;
      const z = rz * b * Math.sin(th) * rs;
      let y;
      if (k === 0) y = edgeY;
      else y = -0.25 - depth * Math.pow(t, 0.82) - 1.2 * t * (0.5 + 0.5 * Math.sin(th * 4 + t * 7 + seed * 3));
      // occasionally pull small shelves
      if (k > 1 && k < CR) y += 0.8 * Math.sin(th * 3 + t * 17 + seed) * t;
      cp.push(x, y, z);
      // strata colour
      const band = 0.5 + 0.5 * Math.sin(y * 0.34 + 1.6 * vnoise(th * 2.0 + seed, y * 0.11));
      rockCol.copy(rA).lerp(rB, band);
      rockCol.lerp(rC, clamp((Math.sin(y * 0.21 + th * 2.7 + seed) * 0.5 + 0.5 - 0.55) * 1.5, 0, 0.55));
      if (t < 0.075) rockCol.copy(rSoil).lerp(rMoss, 0.35);
      else if (t < 0.2) rockCol.lerp(rMoss, (0.2 - t) / 0.125 * 0.45);
      rockCol.multiplyScalar(0.82 - 0.25 * t);
      cc.push(rockCol.r, rockCol.g, rockCol.b);
    }
  }
  for (let k = 0; k < CR; k++) {
    for (let i = 0; i < CA; i++) {
      const a = k * CA + i, b = k * CA + (i + 1) % CA, c = (k + 1) * CA + i, d = (k + 1) * CA + (i + 1) % CA;
      ci.push(a, c, b, b, c, d);
    }
  }
  let cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
  cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  cliffGeo.setIndex(ci);
  cliffGeo = cliffGeo.toNonIndexed();
  cliffGeo.computeVertexNormals();
  const cliffMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat); cliffMesh.receiveShadow = true;
  group.add(cliffMesh);

  // --- hanging rock spires ---------------------------------------------------
  const rnd = mulberry32(seed * 991 + 3);
  const spikeGeo = new THREE.ConeGeometry(1, 1, 5);
  const spikes = new THREE.InstancedMesh(spikeGeo, new THREE.MeshStandardMaterial({ color: 0x786b70, roughness: 0.95, flatShading: true }), 20);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 20; i++) {
    const th = rnd() * TAU, t = 0.25 + rnd() * 0.48;
    const b = boundary(th), rs = Math.pow(1 - t, 0.62) * 0.82;
    const x = rx * b * Math.cos(th) * rs, z = rz * b * Math.sin(th) * rs;
    const y = -0.5 - depth * Math.pow(t, 0.82);
    const w = 1.4 + rnd() * 2.6, h = 4 + rnd() * 8;
    dummy.position.set(x, y - h * 0.35, z); dummy.rotation.set(Math.PI + (rnd() - 0.5) * 0.3, rnd() * TAU, (rnd() - 0.5) * 0.3); dummy.scale.set(w, h, w);
    dummy.updateMatrix(); spikes.setMatrixAt(i, dummy.matrix);
  }
  spikes.castShadow = false; group.add(spikes);

  // --- inlaid brass promenade --------------------------------------------------
  const ringGeo = new THREE.RingGeometry(0.742, 0.782, 160, 1);
  ringGeo.scale(rx, rz, 1); ringGeo.rotateX(-Math.PI / 2);
  const walk = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({ color: 0xcdbfa6, roughness: 0.82, metalness: 0.08, envMapIntensity: 0.45 }));
  walk.position.y = 0.085; walk.receiveShadow = true; group.add(walk);
  const inlayGeo = new THREE.TorusGeometry(1, 0.006, 8, 200);
  inlayGeo.scale(rx * 0.762, rz * 0.762, 26); inlayGeo.rotateX(-Math.PI / 2);
  const inlay = new THREE.Mesh(inlayGeo, MAT.brass); inlay.position.y = 0.12; group.add(inlay);
  const inlay2Geo = new THREE.TorusGeometry(1, 0.004, 6, 200);
  inlay2Geo.scale(rx * 0.742, rz * 0.742, 20); inlay2Geo.rotateX(-Math.PI / 2);
  const inlay2 = new THREE.Mesh(inlay2Geo, MAT.copper); inlay2.position.y = 0.115; group.add(inlay2);

  return { group, topMesh, cliffMesh, rx, rz, depth, boundary, heightAt, normRho, topMat, cliffMat, seed };
}

// ---------------------------------------------------------------------------
// Vegetation scatter (instanced)
// ---------------------------------------------------------------------------
export function scatterVegetation(island, {
  count = 90, bushCount = 120, seed = 5, allow = null,
  palette = [0x5c7d4d, 0x75935a, 0x4f6f4c, 0x98a15f, 0x83945a, 0xcaa062],
  trunkColor = 0x5d4131,
}) {
  const group = new THREE.Group(); group.name = 'vegetation';
  const rnd = mulberry32(seed * 733 + 9);
  const { rx, rz, heightAt, normRho, boundary } = island;
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const th = rnd() * TAU;
    const rho = 0.035 + Math.sqrt(rnd()) * 0.93;
    const r = rho * boundary(th) * 0.985;
    const x = rx * r * Math.cos(th), z = rz * r * Math.sin(th);
    if (normRho(x, z) > 0.945) continue;
    if (allow && !allow(x, z, rho)) continue;
    // spacing check
    let ok = true;
    for (const t of trees) { if ((t.x - x) ** 2 + (t.z - z) ** 2 < 14) { ok = false; break; } }
    if (!ok) continue;
    trees.push({ x, z, y: heightAt(x, z), rho, kind: rnd() < 0.27 ? 1 : 0, s: 0.75 + rnd() * 0.65, tone: rnd(), spin: rnd() * TAU, lean: (rnd() - 0.5) * 0.12 });
  }
  const nDec = trees.filter(t => t.kind === 0).length, nCyp = trees.length - nDec;
  const trunkGeo = new THREE.CylinderGeometry(0.13, 0.24, 1, 7);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.9 }), trees.length);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
  const dec = new THREE.InstancedMesh(canopyGeo, new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.0, flatShading: false, envMapIntensity: 0.5 }), Math.max(1, nDec));
  const cypGeo = new THREE.ConeGeometry(1, 1, 8);
  const cyp = new THREE.InstancedMesh(cypGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0, envMapIntensity: 0.45 }), Math.max(1, nCyp));
  const d = new THREE.Object3D(); const c = new THREE.Color();
  const colPal = palette.map(h => new THREE.Color(h));
  let di = 0, ci = 0;
  trees.forEach((t, i) => {
    const trunkH = (t.kind === 0 ? 1.25 : 0.9) * t.s;
    d.position.set(t.x, t.y + trunkH / 2 - 0.08, t.z); d.rotation.set(t.lean, t.spin, t.lean * 0.7); d.scale.set(t.s, trunkH, t.s); d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    if (t.kind === 0) {
      const sy = (0.95 + rnd() * 0.5) * t.s, sx = (0.95 + rnd() * 0.35) * t.s, sz = (0.95 + rnd() * 0.35) * t.s;
      d.position.set(t.x + (rnd() - 0.5) * 0.2, t.y + trunkH + sy * 0.72, t.z + (rnd() - 0.5) * 0.2);
      d.rotation.set(rnd() * 0.5, t.spin, rnd() * 0.5); d.scale.set(sx * 1.05, sy, sz * 1.05); d.updateMatrix();
      dec.setMatrixAt(di, d.matrix);
      c.copy(colPal[Math.floor(t.tone * 4) % 4] || colPal[0]); c.multiplyScalar(0.86 + rnd() * 0.28); dec.setColorAt(di, c); di++;
    } else {
      const hh = (2.2 + rnd() * 1.3) * t.s, ww = (0.56 + rnd() * 0.2) * t.s;
      d.position.set(t.x, t.y + trunkH + hh / 2 - 0.25, t.z); d.rotation.set(t.lean * 0.5, t.spin, 0); d.scale.set(ww, hh, ww); d.updateMatrix();
      cyp.setMatrixAt(ci, d.matrix);
      c.copy(colPal[2 + (t.tone > 0.5 ? 1 : 0)]).lerp(new THREE.Color(0x2f5748), 0.35); c.multiplyScalar(0.84 + rnd() * 0.25); cyp.setColorAt(ci, c); ci++;
    }
  });
  trunks.castShadow = true; trunks.receiveShadow = false; dec.castShadow = true; cyp.castShadow = true;
  dec.count = nDec; cyp.count = nCyp;
  trunks.instanceMatrix.needsUpdate = true; dec.instanceMatrix.needsUpdate = true; cyp.instanceMatrix.needsUpdate = true;
  if (dec.instanceColor) dec.instanceColor.needsUpdate = true;
  if (cyp.instanceColor) cyp.instanceColor.needsUpdate = true;
  group.add(trunks, dec, cyp);

  // bushes
  const bushGeo = new THREE.IcosahedronGeometry(1, 1);
  const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.45 }), bushCount);
  let bi = 0, bguard = 0;
  while (bi < bushCount && bguard++ < bushCount * 20) {
    const th = rnd() * TAU, rho = 0.05 + Math.sqrt(rnd()) * 0.91;
    const r = rho * boundary(th) * 0.98;
    const x = rx * r * Math.cos(th), z = rz * r * Math.sin(th);
    if (normRho(x, z) > 0.93) continue;
    if (allow && !allow(x, z, rho)) continue;
    const s = 0.34 + rnd() * 0.5;
    d.position.set(x, heightAt(x, z) + s * 0.45, z); d.rotation.set(0, rnd() * TAU, 0); d.scale.set(s * (1 + rnd() * 0.5), s * 0.8, s * (1 + rnd() * 0.4)); d.updateMatrix();
    bushes.setMatrixAt(bi, d.matrix);
    c.copy(colPal[Math.floor(rnd() * 5)]).multiplyScalar(0.82 + rnd() * 0.3).lerp(new THREE.Color(0x7c945a), 0.2); bushes.setColorAt(bi, c); bi++;
  }
  bushes.count = bi; bushes.castShadow = false; bushes.instanceMatrix.needsUpdate = true; if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  group.add(bushes);
  return group;
}

// ---------------------------------------------------------------------------
// Small hand-built tree for islets / stage dressing
// ---------------------------------------------------------------------------
export function createTree({ h = 2.4, tone = 0x6f9058, cypress = false } = {}) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(cyl(0.16, 0.25, h * 0.55, 7), new THREE.MeshStandardMaterial({ color: 0x5d4131, roughness: 0.9 }));
  trunk.position.y = h * 0.27; trunk.castShadow = true; g.add(trunk);
  const mat = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.86, envMapIntensity: 0.5 });
  if (cypress) {
    const c = new THREE.Mesh(cone(h * 0.24, h * 0.95, 8), mat); c.position.y = h * 0.72; c.castShadow = true; g.add(c);
  } else {
    const a = new THREE.Mesh(ico(h * 0.36, 2), mat); a.position.set(0, h * 0.82, 0); a.scale.set(1.05, 0.95, 1.05); a.castShadow = true; g.add(a);
    const b = new THREE.Mesh(ico(h * 0.25, 1), mat); b.position.set(h * 0.24, h * 0.67, 0.1); b.castShadow = true; g.add(b);
    const c = new THREE.Mesh(ico(h * 0.23, 1), mat); c.position.set(-h * 0.22, h * 0.7, -0.1); c.castShadow = true; g.add(c);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Waterfall with top pool, stream and mist
// ---------------------------------------------------------------------------
export function createWaterfall({ width = 4.2, height = 42, seed = 1, poolOffset = -4.8 } = {}) {
  const group = new THREE.Group(); group.name = 'waterfall';
  // top pool
  const poolMat = new THREE.MeshPhysicalMaterial({ color: 0x3f9bbd, roughness: 0.07, metalness: 0.05, clearcoat: 1.0, envMapIntensity: 1.6, transparent: true, opacity: 0.9 });
  const pool = new THREE.Mesh(cyl(width * 0.85, width * 0.72, 0.16, 36), poolMat); pool.position.set(0, 0.13, poolOffset - width * 0.35); pool.scale.z = 0.62; pool.receiveShadow = true; group.add(pool);
  const rim = new THREE.Mesh(torus(width * 0.82, 0.13, 8, 48), MAT.stone); rim.rotation.x = Math.PI / 2; rim.position.set(0, 0.14, poolOffset - width * 0.35); rim.scale.y = 0.62; rim.castShadow = true; group.add(rim);
  // stream from pool to lip
  const stream = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.7, Math.abs(poolOffset) + 0.6, 1, 4), poolMat);
  stream.rotation.x = -Math.PI / 2; stream.position.set(0, 0.16, poolOffset * 0.5 + 0.5); group.add(stream);
  // waterfall sheet (curved)
  const sheetGeo = new THREE.PlaneGeometry(width, height, 10, 36);
  {
    const p = sheetGeo.attributes.position, uv = sheetGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i); // 0..1 across
      const v = 1.0 - uv.getY(i); // 0 top .. 1 bottom
      const x = (u - 0.5) * width * (0.9 + 0.18 * Math.sin(v * 3.0));
      const y = -v * height + 0.05;
      const z = 2.2 * Math.pow(v, 1.1) + 1.8 * v * v + 0.15 * Math.sin(u * 9.0 + v * 4.0);
      p.setXYZ(i, x, y, z);
    }
    sheetGeo.computeVertexNormals();
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: shared.uTime, uSeed: { value: seed * 1.37 }, uColA: { value: new THREE.Color(0x86c9e8) }, uColB: { value: new THREE.Color(0xfff7ea) } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vWorld;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime, uSeed; uniform vec3 uColA, uColB; varying vec2 vUv; varying vec3 vWorld;
      ${GLSL_NOISE}
      void main(){
        float v = 1.0 - vUv.y; // 0 top, 1 bottom
        float x = vUv.x;
        float t = uTime * 0.9;
        float w1 = fbm2(vec2(x * 6.5 + uSeed, v * 11.0 - t * 1.6 + sin(x * 12.0) * 0.3));
        float w2 = fbm2(vec2(x * 17.0 - uSeed + 4.0, v * 28.0 - t * 3.1));
        float w3 = fbm2(vec2(x * 3.0 + 8.0, v * 6.0 - t * 0.8));
        float streaks = smoothstep(0.34, 0.72, w1 * 0.55 + w2 * 0.45 + (0.5 - abs(x - 0.5)) * 0.2);
        float aerated = smoothstep(0.3, 0.85, w3 * 0.7 + v * 0.55);
        float mask = smoothstep(0.02, 0.16, x) * smoothstep(0.98, 0.84, x);
        float topFade = smoothstep(0.0, 0.04, v);
        float botFade = 1.0 - smoothstep(0.72, 1.0, v) * 0.92;
        vec3 col = mix(uColA, uColB, clamp(streaks * 0.75 + aerated * 0.6, 0.0, 1.0));
        col *= 0.85 + w2 * 0.75 + v * 0.35;
        float edge = smoothstep(0.0, 0.26, x) * smoothstep(1.0, 0.74, x);
        float alpha = mask * edge * (0.24 + streaks * 0.72 + aerated * 0.25) * topFade * botFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const sheet = new THREE.Mesh(sheetGeo, mat); sheet.position.set(0, 0.3, 0); sheet.renderOrder = 2; group.add(sheet);
  // warm sun sparkle lip
  const lip = makeGlowSprite(0xd8f3ff, width * 1.4, 0.28); lip.position.set(0, 0.35, 0.5); group.add(lip);
  // mist particles at the base
  const N = 70, rnd = mulberry32(seed * 77 + 4);
  const mp = new Float32Array(N * 3), md = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { mp[i * 3] = (rnd() - 0.5) * width * 1.8; mp[i * 3 + 1] = -height + 1 + rnd() * 6; mp[i * 3 + 2] = 2 + rnd() * 6; md[i * 2] = rnd() * TAU; md[i * 2 + 1] = 0.5 + rnd(); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('aData', new THREE.BufferAttribute(md, 2));
  const mm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: shared.uTime, uPixelRatio: { value: 1 } },
    vertexShader: `attribute vec2 aData; uniform float uTime; uniform float uPixelRatio; varying float vA;
      void main(){
        vec3 p = position;
        float t = fract(aData.y * 0.37 + uTime * 0.085 * (0.6 + aData.y * 0.6) + aData.x * 0.01);
        p.y += t * 11.0; p.x += sin(aData.x + uTime * 0.6) * (0.5 + t * 2.0) + t * 1.5 * sin(aData.x * 3.0);
        p.z += t * 1.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = (1.0 - t) * smoothstep(0.0, 0.15, t) * 0.55;
        gl_PointSize = clamp((2.6 + aData.y * 3.2) * 26.0 * uPixelRatio / max(-mv.z, 1.0), 2.0, 90.0);
      }`,
    fragmentShader: `precision highp float; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); a *= a; gl_FragColor = vec4(vec3(0.88, 0.95, 1.05), a * vA); }`,
  });
  const mist = new THREE.Points(mg, mm); mist.frustumCulled = false; mist.renderOrder = 3; group.add(mist);
  return { group, sheet, mist, mat };
}

// ---------------------------------------------------------------------------
// Small floating islets (living sky decoration)
// ---------------------------------------------------------------------------
export function createFloatingIslet({ rx = 6, rz = 4.5, depth = 8, seed = 2, trees = 1, crystalColor = 0x8fe6ff, waterfall = false } = {}) {
  const group = new THREE.Group(); group.name = 'islet';
  const island = createIsland({
    rx, rz, depth, seed, detail: 0.5,
    palette: { a: 0x829a60, b: 0x69845a, c: 0xa5a068, rim: 0x8f9563 },
    rocks: { a: 0x998071, b: 0x766a72, c: 0xb09176, moss: 0x6c855a },
  });
  // remove heavy promenade from small islet
  island.group.children.forEach((c, i) => { if (i >= 3) c.visible = false; });
  group.add(island.group);
  const rnd = mulberry32(seed * 51 + 2);
  for (let i = 0; i < trees; i++) {
    const a = rnd() * TAU, r = 0.3 + rnd() * 0.35;
    const t = createTree({ h: 1.4 + rnd() * 1.3, tone: [0x6f9058, 0x7e9a62, 0x5c8059, 0xb99b5e][Math.floor(rnd() * 4)], cypress: rnd() < 0.35 });
    t.position.set(Math.cos(a) * rx * r, 0, Math.sin(a) * rz * r * 0.8); group.add(t);
  }
  // little crystal cluster
  const cm = new THREE.MeshStandardMaterial({ color: new THREE.Color(crystalColor).multiplyScalar(0.4), emissive: crystalColor, emissiveIntensity: 1.8, roughness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(octa(0.3 + rnd() * 0.3), cm); c.scale.y = 1.5 + rnd(); c.position.set((rnd() - 0.5) * rx * 0.7, 0.6 + rnd() * 0.4, (rnd() - 0.5) * rz * 0.5); c.rotation.z = (rnd() - 0.5) * 0.4; group.add(c);
  }
  const glow = makeGlowSprite(crystalColor, 3.4, 0.35); glow.position.set(0, 1.0, 0); group.add(glow);
  let wf = null;
  if (waterfall) {
    // tiny ribbon
    wf = createWaterfall({ width: Math.max(1.0, rx * 0.2), height: depth * 1.55, seed: seed + 2, poolOffset: -rz * 0.35 });
    wf.group.position.set(rx * 0.35, 0.15, rz * 0.55); wf.group.scale.setScalar(0.72); group.add(wf.group);
  }
  return { group, glow, crystalMat: cm, seed };
}
