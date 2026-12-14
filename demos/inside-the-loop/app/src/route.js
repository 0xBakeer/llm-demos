// Inside the Loop — orbital railway routes, station events, dynamic track renderer.
import * as THREE from 'three';
import {
  ORB_Y, RAIL_Y, RING_R, RING_CZ, SWITCH_Z, ENTRY_X, EXIT_X, STRAIGHT_X, ORB_START_X, ORB_END_X,
  MAT, shared, clamp, lerp, smoothstep, TAU, rbox, cyl, torus, mergeParts,
} from './core.js';

export const RING_STATIONS = Array.from({ length: 12 }, (_, i) => {
  const t = (i + 0.5) / 12;
  const phi = Math.PI / 2 - TAU * t;
  return {
    i, t, phi,
    x: RING_R * Math.cos(phi),
    z: RING_CZ + RING_R * Math.sin(phi),
    yaw: TAU * t, // local +z points radially outward
  };
});

export function ringPoint(t, y = ORB_Y) {
  const phi = Math.PI / 2 - TAU * t;
  return new THREE.Vector3(RING_R * Math.cos(phi), y, RING_CZ + RING_R * Math.sin(phi));
}

// ---------------------------------------------------------------------------
// Route — a polyline with station events, sampled by distance
// ---------------------------------------------------------------------------
export class Route {
  constructor(pts, events, meta = {}) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.length = this.cum[this.cum.length - 1];
    this.events = events.sort((a, b) => a.s - b.s);
    this.meta = meta;
  }
  sample(d) {
    d = clamp(d, 0, this.length);
    let lo = 0, hi = this.cum.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (this.cum[mid] <= d) lo = mid; else hi = mid; }
    const span = this.cum[hi] - this.cum[lo] || 1;
    const a = clamp((d - this.cum[lo]) / span, 0, 1);
    const p = this.pts[lo].clone().lerp(this.pts[hi], a);
    const i0 = Math.max(0, lo - 1), i1 = Math.min(this.pts.length - 1, hi + 1);
    const t = this.pts[i1].clone().sub(this.pts[i0]); if (t.lengthSq() < 1e-8) t.set(1, 0, 0); t.normalize();
    return { pos: p, tangent: t };
  }
  countBefore(d) {
    let n = 0;
    for (const e of this.events) { if (e.s <= d + 1e-4) n++; else break; }
    return n;
  }
  nextEvent(d) {
    for (const e of this.events) if (e.s > d + 1e-3) return e;
    return null;
  }
  lastEvent(d) {
    let last = null;
    for (const e of this.events) { if (e.s <= d + 1e-4) last = e; else break; }
    return last;
  }
}

function buildRoute(mode, loopCount = 3, y = ORB_Y, startX = ORB_START_X, endX = ORB_END_X) {
  const pts = [], events = [];
  let len = 0;
  let last = null;
  const add = (x, yy, z) => {
    const p = new THREE.Vector3(x, yy, z);
    if (last) { const d = p.distanceTo(last); if (d < 1e-4) return len; len += d; }
    pts.push(p); last = p; return len;
  };
  const addEvent = (ev) => events.push(ev);
  const zMain = SWITCH_Z;

  if (mode === 'loop') {
    // 1) entrance line: startX -> S (x = 0)
    const steps = Math.round((0 - startX) / 0.5);
    for (let k = 0; k <= steps; k++) {
      const x = startX + k * 0.5;
      const s = add(x, y, zMain);
      // entrance station events
      for (let i = 0; i < 6; i++) if (Math.abs(x - ENTRY_X[i]) < 1e-3) addEvent({ s, kind: 'entry', stationId: `E${i + 1}`, index: i, pass: 0, label: `Entrance ${i + 1}` });
    }
    // 2) circular passes
    const N = 180;
    const stationTs = RING_STATIONS.map(st => st.t);
    const ts = [];
    for (let k = 0; k <= N; k++) ts.push(k / N);
    for (const st of RING_STATIONS) ts.push(st.t);
    ts.sort((a, b) => a - b);
    const passStart = len;
    for (let p = 0; p < loopCount; p++) {
      for (let k = 0; k < ts.length; k++) {
        const t = ts[k];
        if (k === 0 && p > 0) { // ring start = junction, already at point from previous pass
          const idx = RING_STATIONS.findIndex(st => Math.abs(st.t - t) < 1e-6);
        }
        const phi = Math.PI / 2 - TAU * t;
        const x = RING_R * Math.cos(phi), z = RING_CZ + RING_R * Math.sin(phi);
        const s = add(x, y, z);
        for (const st of RING_STATIONS) {
          if (Math.abs(t - st.t) < 1e-7) addEvent({ s, kind: 'middle', stationId: `M${st.i + 1}`, index: st.i, pass: p + 1, label: `Middle workshop ${st.i + 1}` });
        }
      }
    }
    // 3) exit line: S -> endX
    const exitSteps = Math.round((endX - 0) / 0.5);
    for (let k = 0; k <= exitSteps; k++) {
      const x = k * 0.5;
      const s = add(x, y, zMain);
      for (let i = 0; i < 6; i++) if (Math.abs(x - EXIT_X[i]) < 1e-3) addEvent({ s, kind: 'exit', stationId: `X${i + 1}`, index: i, pass: 0, label: `Exit station ${i + 1}` });
    }
  } else {
    // straight / unlooped route
    // entrance line startX -> -2
    const steps = Math.round((-2 - startX) / 0.5);
    for (let k = 0; k <= steps; k++) {
      const x = startX + k * 0.5;
      const s = add(x, y, zMain);
      for (let i = 0; i < 6; i++) if (Math.abs(x - ENTRY_X[i]) < 1e-3) addEvent({ s, kind: 'entry', stationId: `E${i + 1}`, index: i, pass: 0, label: `Entrance ${i + 1}` });
    }
    // curve back to the straight middle row
    const c1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2, y, zMain), new THREE.Vector3(-13, y, 24.2), new THREE.Vector3(-24, y, 17.5),
      new THREE.Vector3(-27.5, y, 12.2), new THREE.Vector3(-27.5, y, 8.0),
    ], false, 'catmullrom', 0.5);
    for (const p of c1.getPoints(30)) add(p.x, y, p.z);
    // straight middle line (the first point is M1)
    for (let k = 0; k <= 110; k++) {
      const x = STRAIGHT_X[0] + k * 0.5;
      if (x > STRAIGHT_X[11] + 1e-4) break;
      const s = add(x, y, 8.0);
      for (let i = 0; i < 12; i++) if (Math.abs(x - STRAIGHT_X[i]) < 1e-3) addEvent({ s, kind: 'middle', stationId: `M${i + 1}`, index: i, pass: 1, label: `Middle workshop ${i + 1}` });
    }
    // curve forward to exit line
    const c2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(27.5, y, 8.0), new THREE.Vector3(27.5, y, 12.2), new THREE.Vector3(24, y, 17.5),
      new THREE.Vector3(13, y, 24.2), new THREE.Vector3(2, y, zMain),
    ], false, 'catmullrom', 0.5);
    for (const p of c2.getPoints(30)) add(p.x, y, p.z);
    // exit line 2 -> endX
    const exSteps = Math.round((endX - 2) / 0.5);
    for (let k = 0; k <= exSteps; k++) {
      const x = 2 + k * 0.5;
      const s = add(x, y, zMain);
      for (let i = 0; i < 6; i++) if (Math.abs(x - EXIT_X[i]) < 1e-3) addEvent({ s, kind: 'exit', stationId: `X${i + 1}`, index: i, pass: 0, label: `Exit station ${i + 1}` });
    }
  }
  return new Route(pts, events, { mode, loopCount });
}

export function buildLoopRoute(loopCount = 3) { return buildRoute('loop', loopCount); }
export function buildStraightRoute() { return buildRoute('straight', 1); }

// Visual track polylines (start at the gateway, wider than the orb route)
export function buildTrackPolyline(mode, y = RAIL_Y, loopCount = 1) {
  // buildRoute uses 0.5 steps and adds station events; reuse geometry points only
  const r = buildRoute(mode, loopCount, y, -86, ORB_END_X + 0.5);
  return r.pts;
}

export function resampleUniform(poly, n) {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + poly[i].distanceTo(poly[i - 1]));
  const total = cum[cum.length - 1];
  const out = []; let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * total;
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const a = clamp((d - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
    out.push(poly[j].clone().lerp(poly[j + 1], a));
  }
  return { pts: out, total };
}

// ---------------------------------------------------------------------------
// Dynamic track renderer (rails, sleepers, pillars, luminous guide line)
// ---------------------------------------------------------------------------
export class TrackRenderer {
  constructor(parent) {
    this.group = new THREE.Group(); this.group.name = 'railway';
    if (parent) parent.add(this.group);
    this.N = 260;
    this.loopBase = resampleUniform(buildTrackPolyline('loop', RAIL_Y, 1), this.N).pts;
    this.straightBase = resampleUniform(buildTrackPolyline('straight', RAIL_Y, 1), this.N).pts;
    this.GAUGE = 0.56;
    this.RAIL_W = 0.14;

    // rails geometry (2 rails in one mesh)
    const vCount = 4 * this.N;
    const railGeo = new THREE.BufferGeometry();
    const rp = new Float32Array(vCount * 3), rn = new Float32Array(vCount * 3), ruv = new Float32Array(vCount * 2), ridx = [];
    for (let i = 0; i < vCount; i++) { rn[i * 3 + 1] = 1; ruv[i * 2] = i < 2 * this.N ? 0 : 1; ruv[i * 2 + 1] = (i % this.N) / this.N; }
    for (let r = 0; r < 2; r++) {
      const base = r * 2 * this.N;
      for (let i = 0; i < this.N - 1; i++) {
        const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
        ridx.push(a, c, b, b, c, d);
      }
    }
    railGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    railGeo.setAttribute('normal', new THREE.BufferAttribute(rn, 3));
    railGeo.setAttribute('uv', new THREE.BufferAttribute(ruv, 2));
    railGeo.setIndex(ridx);
    this.railGeo = railGeo;
    this.railMat = new THREE.MeshStandardMaterial({ color: 0xf0c778, metalness: 0.96, roughness: 0.2, envMapIntensity: 1.5, side: THREE.DoubleSide, emissive: 0x3a2408, emissiveIntensity: 0.18 });
    this.rails = new THREE.Mesh(railGeo, this.railMat); this.rails.castShadow = true; this.rails.receiveShadow = false; this.rails.frustumCulled = false;
    this.group.add(this.rails);

    // luminous center line (additive shader)
    const cGeo = new THREE.BufferGeometry();
    const cp = new Float32Array(2 * this.N * 3), cuv = new Float32Array(2 * this.N * 2), cidx = [];
    for (let i = 0; i < this.N; i++) {
      cuv[i * 4] = 0; cuv[i * 4 + 1] = i / (this.N - 1);
      cuv[i * 4 + 2] = 1; cuv[i * 4 + 3] = i / (this.N - 1);
    }
    for (let i = 0; i < this.N - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; cidx.push(a, c, b, b, c, d); }
    cGeo.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    cGeo.setAttribute('uv', new THREE.BufferAttribute(cuv, 2));
    cGeo.setIndex(cidx);
    this.centerGeo = cGeo;
    this.centerMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: shared.uTime, uColor: { value: new THREE.Color(0x64ccff) }, uColorB: { value: new THREE.Color(0xffd27a) }, uBoost: { value: 1.0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        precision highp float; uniform float uTime, uBoost; uniform vec3 uColor, uColorB; varying vec2 vUv;
        void main(){
          float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float core = smoothstep(0.0, 0.8, edge);
          float pulse = pow(0.5 + 0.5 * sin(vUv.y * 190.0 - uTime * 4.2), 8.0);
          float pulse2 = pow(0.5 + 0.5 * sin(vUv.y * 71.0 - uTime * 2.1 + 1.7), 5.0);
          vec3 col = mix(uColor, uColorB, pulse * 0.65 + pulse2 * 0.35);
          float alpha = core * (0.20 + pulse * 0.75 + pulse2 * 0.28) * uBoost;
          gl_FragColor = vec4(col * (0.55 + pulse * 2.2 + pulse2 * 0.6) * alpha, alpha);
        }
      `,
    });
    this.centerLine = new THREE.Mesh(cGeo, this.centerMat); this.centerLine.frustumCulled = false; this.centerLine.renderOrder = 3;
    this.group.add(this.centerLine);

    // sleepers
    this.maxSleepers = 330;
    this.sleepers = new THREE.InstancedMesh(rbox(1.82, 0.11, 0.32, 0.04), MAT.bronze, this.maxSleepers);
    this.sleepers.frustumCulled = false; this.sleepers.castShadow = true; this.sleepers.receiveShadow = true; this.group.add(this.sleepers);
    this._dummy = new THREE.Object3D();

    // pillars (merged column geometry)
    const pillarGeo = mergeParts([
      { geo: rbox(1.25, 0.32, 1.05, 0.1), p: [0, 0.16, 0] },
      { geo: rbox(1.0, 0.22, 0.86, 0.07), p: [0, 0.43, 0] },
      { geo: cyl(0.2, 0.3, 3.55, 10), p: [0, 2.28, 0] },
      { geo: torus(0.24, 0.055, 6, 16), p: [0, 1.05, 0], r: [Math.PI / 2, 0, 0] },
      { geo: torus(0.21, 0.05, 6, 16), p: [0, 3.5, 0], r: [Math.PI / 2, 0, 0] },
      { geo: rbox(1.35, 0.26, 0.95, 0.08), p: [0, 4.19, 0] },
      { geo: rbox(0.36, 0.42, 0.3, 0.06), p: [-0.52, 4.42, 0] },
      { geo: rbox(0.36, 0.42, 0.3, 0.06), p: [0.52, 4.42, 0] },
    ]);
    this.maxPillars = 70;
    this.pillars = new THREE.InstancedMesh(pillarGeo, MAT.ceramicWarm, this.maxPillars);
    this.pillars.frustumCulled = false; this.pillars.castShadow = true; this.pillars.receiveShadow = true; this.group.add(this.pillars);

    this._pts = this.loopBase.map(p => p.clone());
    this._lastLambda = 1;
    this.setLoopness(1, true);
  }

  // blend between straight (lambda=0) and loop (lambda=1)
  setLoopness(lambda, force = false) {
    lambda = clamp(lambda, 0, 1);
    if (!force && Math.abs(lambda - this._lastLambda) < 1e-5) return;
    this._lastLambda = lambda;
    const N = this.N, pts = this._pts;
    for (let i = 0; i < N; i++) {
      pts[i].copy(this.straightBase[i]).lerp(this.loopBase[i], lambda);
    }
    this._rebuildGeometry(pts);
  }

  _rebuildGeometry(pts) {
    const N = this.N, G = this.GAUGE, W = this.RAIL_W;
    const rp = this.railGeo.attributes.position.array;
    const cp = this.centerGeo.attributes.position.array;
    const dirs = [];
    for (let i = 0; i < N; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(N - 1, i + 1)];
      const tx = next.x - prev.x, tz = next.z - prev.z;
      const l = Math.hypot(tx, tz) || 1; const dx = tx / l, dz = tz / l;
      dirs.push({ dx, dz, px: -dz, pz: dx });
    }
    // rails: for each of 2 rails, each point gets inner & outer vertex
    for (let r = 0; r < 2; r++) {
      const sign = r === 0 ? -1 : 1;
      const base = r * 2 * N;
      for (let i = 0; i < N; i++) {
        const p = pts[i], d = dirs[i];
        const cx = p.x + d.px * G * sign, cz = p.z + d.pz * G * sign;
        const y = RAIL_Y + 0.02;
        const o = (base + i * 2) * 3;
        rp[o] = cx - d.px * W * 0.5; rp[o + 1] = y; rp[o + 2] = cz - d.pz * W * 0.5;
        rp[o + 3] = cx + d.px * W * 0.5; rp[o + 4] = y; rp[o + 5] = cz + d.pz * W * 0.5;
      }
    }
    this.railGeo.attributes.position.needsUpdate = true;
    this.railGeo.computeBoundingSphere();
    // center energy strip
    const CW = 0.105;
    for (let i = 0; i < N; i++) {
      const p = pts[i], d = dirs[i];
      const y = RAIL_Y + 0.085;
      const o = i * 6; // interleaved: 2 vertices per sample (left, right)
      cp[o] = p.x - d.px * CW; cp[o + 1] = y; cp[o + 2] = p.z - d.pz * CW;
      cp[o + 3] = p.x + d.px * CW; cp[o + 4] = y; cp[o + 5] = p.z + d.pz * CW;
    }
    this.centerGeo.attributes.position.needsUpdate = true;
    this.centerGeo.computeBoundingSphere();

    // arc length
    const cum = [0];
    for (let i = 1; i < N; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = cum[N - 1];
    const sampleAt = (d) => {
      let lo = 0, hi = N - 1;
      while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
      const a = clamp((d - cum[lo]) / (cum[hi] - cum[lo] || 1), 0, 1);
      const p = pts[lo].clone().lerp(pts[hi], a);
      const i = Math.min(N - 2, Math.max(0, Math.round(lo + a))); const d0 = dirs[i];
      return { p, dx: d0.dx, dz: d0.dz };
    };
    // sleepers
    const d = this._dummy; let si = 0;
    const stepS = 1.18;
    for (let s = 0.55; s < total - 0.25 && si < this.maxSleepers; s += stepS) {
      const q = sampleAt(s);
      d.position.set(q.p.x, RAIL_Y - 0.13, q.p.z);
      d.rotation.set(0, Math.atan2(-q.dz, q.dx), 0);
      d.scale.set(1, 1, 1); d.updateMatrix(); this.sleepers.setMatrixAt(si++, d.matrix);
    }
    for (let k = si; k < this.maxSleepers; k++) { d.position.set(0, -999, 0); d.scale.set(0.001, 0.001, 0.001); d.updateMatrix(); this.sleepers.setMatrixAt(k, d.matrix); }
    this.sleepers.instanceMatrix.needsUpdate = true; this.sleepers.count = this.maxSleepers;
    // pillars
    let pi = 0;
    const stepP = 7.4;
    for (let s = 3.7; s < total - 0.8 && pi < this.maxPillars; s += stepP) {
      const q = sampleAt(s);
      d.position.set(q.p.x, 0, q.p.z); d.rotation.set(0, Math.atan2(-q.dz, q.dx), 0); d.scale.set(1, 1, 1); d.updateMatrix(); this.pillars.setMatrixAt(pi++, d.matrix);
    }
    for (let k = pi; k < this.maxPillars; k++) { d.position.set(0, -999, 0); d.scale.set(0.001, 0.001, 0.001); d.updateMatrix(); this.pillars.setMatrixAt(k, d.matrix); }
    this.pillars.instanceMatrix.needsUpdate = true; this.pillars.count = this.maxPillars;
  }

  setAccent(colorA, colorB, boost = 1) {
    this.centerMat.uniforms.uColor.value.setHex(colorA);
    this.centerMat.uniforms.uColorB.value.setHex(colorB);
    this.centerMat.uniforms.uBoost.value = boost;
  }
  setRailwayVisible(v) {
    this.rails.visible = v; this.centerLine.visible = v; this.sleepers.visible = v; this.pillars.visible = v;
  }
}
