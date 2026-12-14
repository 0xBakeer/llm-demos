// Inside the Loop — procedural clockwork architecture kit.
import * as THREE from 'three';
import {
  C, shared, MAT, GLASS, Kit, rbox, box, cyl, torus, sphere, ico, octa, cone, tube, capsule,
  transformGeo, mergeParts, crystalMat, makeGlowSprite, makeStationLabel, makeLabelSprite,
  canvasTexture, makeCanvas, clamp, lerp, smoothstep, damp, TAU, ORB_Y, RAIL_Y, RING_CZ, DECK_Z, DECODER_X, SWITCH_Z,
  STATION_ACCENTS,
} from './core.js';

// ---------------------------------------------------------------------------
// Shared procedural geometries
// ---------------------------------------------------------------------------
const gearCache = new Map();
export function gearGeometry(teeth = 12, hole = true, thick = 0.26) {
  const key = `${teeth}-${hole ? 1 : 0}-${thick}`;
  if (gearCache.has(key)) return gearCache.get(key);
  const shape = new THREE.Shape();
  const rootR = 0.8, tipR = 1.0;
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [
      [rootR, a - step * 0.5],
      [rootR, a - step * 0.31],
      [tipR, a - step * 0.2],
      [tipR, a + step * 0.2],
      [rootR, a + step * 0.31],
    ];
    for (let j = 0; j < pts.length; j++) {
      const x = Math.cos(pts[j][1]) * pts[j][0], y = Math.sin(pts[j][1]) * pts[j][0];
      if (i === 0 && j === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  if (hole) {
    // centre bore
    const bore = new THREE.Path(); bore.absarc(0, 0, 0.2, 0, TAU, true); shape.holes.push(bore);
    // four lightening holes
    if (teeth >= 10) {
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        const h = new THREE.Path();
        h.absarc(Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.17, 0, TAU, true);
        shape.holes.push(h);
      }
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 1, curveSegments: 6,
  });
  geo.translate(0, 0, -thick / 2);
  gearCache.set(key, geo);
  return geo;
}

export function gearRingGeometry(teeth = 30, inner = 0.84, thick = 0.24) {
  const key = `ring-${teeth}-${inner}-${thick}`;
  if (gearCache.has(key)) return gearCache.get(key);
  const shape = new THREE.Shape();
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[0.92, a - step * 0.5], [0.92, a - step * 0.3], [1.0, a - step * 0.2], [1.0, a + step * 0.2], [0.92, a + step * 0.3]];
    for (let j = 0; j < pts.length; j++) {
      const x = Math.cos(pts[j][1]) * pts[j][0], y = Math.sin(pts[j][1]) * pts[j][0];
      if (i === 0 && j === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, inner, 0, TAU, true); shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 8 });
  geo.translate(0, 0, -thick / 2);
  gearCache.set(key, geo); return geo;
}

const _accentMats = new Map();
export function accentEnamel(accent) {
  if (_accentMats.has(accent)) return _accentMats.get(accent);
  const col = new THREE.Color(accent);
  const m = new THREE.MeshPhysicalMaterial({
    color: col.clone().multiplyScalar(0.55), metalness: 0.35, roughness: 0.25,
    clearcoat: 0.85, clearcoatRoughness: 0.15, envMapIntensity: 1.0,
  });
  _accentMats.set(accent, m);
  return m;
}

function gearMesh(radius, teeth, mat = MAT.brass, thick = 0.3) {
  const m = new THREE.Mesh(gearGeometry(teeth), mat);
  m.scale.set(radius, radius, thick / 0.26 * radius * 0.8);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// Energy tube — transparent glass with luminous pulses
// ---------------------------------------------------------------------------
export function makeEnergyTube(points, radius = 0.24, color = 0x7fdcff, speed = 1, closed = false, tubular = 72) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)), closed, 'catmullrom', 0.4);
  const geo = new THREE.TubeGeometry(curve, tubular, radius, 8, closed);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: shared.uTime, uColor: { value: new THREE.Color(color) }, uSpeed: { value: speed }, uBoost: { value: 1 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime; uniform vec3 uColor; uniform float uSpeed; uniform float uBoost;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float around = vUv.x * 6.28318 * 1.0;
        float pulse = pow(0.5 + 0.5 * sin(vUv.x * 92.0 - uTime * 3.4 * uSpeed + sin(vUv.y * 12.566) * 0.6), 7.0);
        float pulse2 = pow(0.5 + 0.5 * sin(vUv.x * 37.0 + uTime * 1.7 * uSpeed + 2.0), 4.0) * 0.35;
        vec3 base = mix(uColor, vec3(1.25, 1.15, 0.95), 0.25 + 0.55 * pulse);
        vec3 col = base * (0.16 + fres * 0.95 + (pulse + pulse2) * 1.1) * uBoost;
        float alpha = clamp(0.07 + fres * 0.4 + pulse * 0.32, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return { mesh, mat, curve };
}

// ---------------------------------------------------------------------------
// Loop island stations (straddle the track, reusable physical objects)
// ---------------------------------------------------------------------------
const BODY_MATS = [MAT.ceramic, MAT.teal, MAT.navy, MAT.ochre, MAT.crimson, MAT.plum];

export function createStation({
  id, kind = 'middle', index = 0, variant = 0, accent = 0x6fd4ff, mirror = 1, hero = false, labelSub = '', labelPips = 5,
}) {
  const group = new THREE.Group();
  group.name = `station-${id}`;
  const kit = new Kit();
  const bodyMat = kind === 'entry' ? [MAT.ceramic, MAT.navy, MAT.teal, MAT.ceramicWarm, MAT.plum, MAT.ochre][variant % 6]
    : kind === 'exit' ? [MAT.plum, MAT.ochre, MAT.crimson, MAT.teal, MAT.ceramic, MAT.navy][variant % 6]
    : BODY_MATS[(variant + index) % 6];
  const enamel = accentEnamel(accent);
  const gears = [], rings = [], pivots = [];
  const top0 = 10.62;

  // --- base & side towers ------------------------------------------------
  kit.add(rbox(4.48, 0.36, 4.1, 0.16), MAT.stone, [0, 0.18, 0]);
  kit.add(rbox(4.62, 0.12, 4.24, 0.05), MAT.brass, [0, 0.42, 0]);
  kit.add(rbox(4.2, 0.16, 3.85, 0.06), MAT.ceramicWarm, [0, 0.54, 0]);
  for (const sx of [-1, 1]) {
    const px = sx * 1.76;
    // plinth + tower drums
    kit.add(rbox(1.0, 0.5, 3.35, 0.16), MAT.ceramic, [px, 0.86, 0]);
    kit.add(rbox(0.86, 2.0, 3.02, 0.26), bodyMat, [px, 2.05, 0]);
    kit.add(rbox(0.96, 0.24, 3.12, 0.08), MAT.brass, [px, 3.13, 0]);
    kit.add(rbox(0.9, 0.3, 3.05, 0.1), enamel, [px, 1.32, 0]);
    kit.add(cyl(0.34, 0.44, 1.25, 14), MAT.copper, [px, 3.86, 0]);
    kit.add(rbox(0.94, 0.28, 3.1, 0.1), MAT.brassLight, [px, 4.54, 0]);
    // balustrade knobs
    for (const bz of [-1.05, -0.35, 0.35, 1.05]) {
      kit.add(sphere(0.16, 10, 8), MAT.brass, [px, 4.82, bz]);
    }
    kit.add(cyl(0.15, 0.2, 1.25, 10), MAT.bronze, [px, 5.45, 0]);
    kit.add(sphere(0.3, 14, 10), MAT.brassLight, [px, 6.2, 0]);
    kit.add(torus(0.34, 0.055, 6, 16), MAT.gold, [px, 6.2, 0], [Math.PI / 2, 0, 0]);
    // medallion on outer front corners
    kit.add(cyl(0.31, 0.31, 0.12, 16), MAT.brass, [px, 2.52, 1.54], [Math.PI / 2, 0, 0]);
    kit.add(cyl(0.2, 0.2, 0.14, 16), enamel, [px, 2.52, 1.58], [Math.PI / 2, 0, 0]);
    // corner pillars
    for (const cz of [-1.36, 1.36]) {
      kit.add(cyl(0.09, 0.11, 2.1, 8), MAT.brass, [px + sx * 0.36, 2.05, cz]);
    }
  }

  // --- portal arch -------------------------------------------------------
  for (const sx of [-1, 1]) {
    kit.add(cyl(0.15, 0.19, 2.05, 12), MAT.brass, [sx * 2.14, 6.92, 0]);
    kit.add(sphere(0.2, 12, 8), MAT.gold, [sx * 2.14, 7.95, 0]);
    kit.add(torus(0.27, 0.06, 6, 14), MAT.copper, [sx * 2.14, 6.0, 0], [Math.PI / 2, 0, 0]);
  }
  // main arch (upper half circle)
  kit.add(torus(2.14, 0.15, 8, 34, Math.PI), MAT.brass, [0, 8.0, 0]);
  kit.add(torus(2.14, 0.07, 6, 34, Math.PI), MAT.copper, [0, 8.0, 0.48]);
  kit.add(torus(2.14, 0.07, 6, 34, Math.PI), MAT.copper, [0, 8.0, -0.48]);
  // arch keystone + studs
  kit.add(rbox(0.46, 0.62, 0.58, 0.1), MAT.gold, [0, 10.12, 0]);
  kit.add(rbox(0.3, 0.3, 0.22, 0.06), enamel, [0, 10.12, 0.32]);

  // --- roof slab ---------------------------------------------------------
  kit.add(rbox(4.72, 0.3, 2.95, 0.13), bodyMat, [0, 10.42, 0]);
  kit.add(rbox(4.86, 0.13, 3.08, 0.05), MAT.brass, [0, 10.62, 0]);
  kit.add(rbox(4.4, 0.16, 2.62, 0.06), MAT.ceramicWarm, [0, 10.74, 0]);
  // little roof brackets
  for (const sx of [-1, 1]) {
    kit.add(cyl(0.1, 0.13, 0.55, 8), MAT.copper, [sx * 2.08, top0 + 0.27, 1.02]);
    kit.add(sphere(0.15, 10, 8), MAT.brassLight, [sx * 2.08, top0 + 0.62, 1.02]);
  }

  // hanging crystal under the arch apex (bloom anchor)
  const cMat = crystalMat(accent, 1.4);
  const hangRod = new THREE.Mesh(cyl(0.035, 0.035, 0.75, 6), MAT.bronze);
  hangRod.position.set(0, 10.02, 0); group.add(hangRod);
  const crystal = new THREE.Mesh(octa(0.34), cMat);
  crystal.scale.set(1, 1.5, 1); crystal.position.set(0, 9.58, 0);
  group.add(crystal);
  const hangRing = new THREE.Mesh(torus(0.72, 0.045, 6, 28), MAT.gold);
  hangRing.position.set(0, 9.58, 0); hangRing.rotation.x = Math.PI / 2;
  group.add(hangRing);
  rings.push({ mesh: hangRing, speed: 0.9, axis: 'y', kind: 'hang' });

  // --- variant-specific crown machinery ----------------------------------
  let crystalPos = new THREE.Vector3(0, 12.4, 0);
  let labelY = 15.35;

  if (variant === 0) {
    // Orrery dome
    kit.add(cyl(1.48, 1.62, 0.34, 24), MAT.brass, [0, 10.96, 0]);
    kit.add(rbox(1.9, 0.9, 2.0, 0.3), bodyMat, [0, 11.48, 0]);
    // half-round doors / dome cap
    const dome = new THREE.SphereGeometry(1.16, 22, 12, 0, TAU, 0, Math.PI / 2);
    kit.add(dome, MAT.copper, [0, 11.92, 0], [0, 0, 0], [1, 0.95, 1]);
    for (let k = 0; k < 4; k++) {
      kit.add(torus(1.17, 0.045, 6, 16, Math.PI), MAT.brass, [0, 11.93, 0], [0, k * Math.PI / 2, 0], [1, 0.95, 1]);
    }
    kit.add(cyl(0.1, 0.14, 0.9, 10), MAT.brass, [0, 13.18, 0]);
    kit.add(sphere(0.26, 12, 10), MAT.gold, [0, 13.72, 0]);
    // little side tanks (mirrored by index)
    kit.add(capsule(0.3, 0.7, 4, 10), MAT.copper, [mirror * 1.45, 11.55, 0.2], [0, 0, mirror * 0.2]);
    kit.add(torus(0.31, 0.05, 6, 14), MAT.brass, [mirror * 1.45, 11.55, 0.2], [0, 0, mirror * 0.2]);
    crystalPos.set(0, 12.8, 0);
    labelY = 15.45;
    // front gear
    const g = gearMesh(0.78, 14, MAT.brassLight, 0.24); g.position.set(mirror * -1.22, 11.5, 1.2); group.add(g);
    gears.push({ mesh: g, speed: 0.55, dir: 1 });
  } else if (variant === 1) {
    // Gear crown
    kit.add(rbox(3.1, 2.75, 0.34, 0.22), bodyMat, [0, 12.02, -0.44]);
    kit.add(rbox(3.3, 0.2, 0.46, 0.08), MAT.brass, [0, 13.42, -0.42]);
    kit.add(cyl(0.54, 0.66, 0.42, 16), MAT.brass, [0, 10.94, 0]);
    kit.add(rbox(0.24, 2.9, 0.3, 0.1), MAT.copper, [mirror * 1.42, 12.0, -0.15]);
    const g1 = gearMesh(1.28, 20, MAT.brassLight, 0.3); g1.position.set(0, 12.05, 0.02); group.add(g1);
    const g2 = gearMesh(0.62, 10, MAT.copper, 0.24); g2.position.set(-1.38, 11.23, 0.24); group.add(g2);
    const g3 = gearMesh(0.7, 12, MAT.gold, 0.24); g3.position.set(1.38, 12.78, 0.24); group.add(g3);
    const g4 = gearMesh(0.36, 8, MAT.brass, 0.2); g4.position.set(-1.18, 13.0, 0.35); group.add(g4);
    gears.push({ mesh: g1, speed: 0.34, dir: 1 }, { mesh: g2, speed: 0.34 * 2, dir: -1 }, { mesh: g3, speed: 0.34 * 20 / 12, dir: -1 }, { mesh: g4, speed: 0.34 * 20 / 8, dir: 1 });
    kit.add(cyl(0.08, 0.1, 1.2, 8), MAT.brass, [mirror * 1.4, 13.85, -0.44]);
    kit.add(sphere(0.18, 10, 8), MAT.gold, [mirror * 1.4, 14.5, -0.44]);
    crystalPos.set(0, 12.05, 0.6);
    labelY = 15.72;
  } else if (variant === 2) {
    // Glass lantern
    kit.add(cyl(1.02, 1.22, 0.34, 22), MAT.brass, [0, 10.96, 0]);
    kit.add(cyl(1.1, 1.1, 0.1, 22), MAT.copper, [0, 11.17, 0]);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 2.15, 22, 1, true), GLASS.warm);
    glass.position.set(0, 12.22, 0); group.add(glass);
    for (let k = 0; k < 6; k++) {
      const a = k * TAU / 6;
      kit.add(cyl(0.055, 0.055, 2.2, 8), MAT.brass, [Math.cos(a) * 0.9, 12.22, Math.sin(a) * 0.9]);
    }
    kit.add(cyl(0.42, 0.98, 0.32, 22), MAT.brass, [0, 13.45, 0]);
    kit.add(cone(1.02, 0.55, 22), MAT.copper, [0, 13.88, 0]);
    kit.add(sphere(0.17, 10, 8), MAT.gold, [0, 14.27, 0]);
    const inner = new THREE.Mesh(octa(0.52), cMat); inner.scale.set(1, 1.75, 1); inner.position.set(0, 12.22, 0); group.add(inner);
    const r1 = new THREE.Mesh(torus(1.05, 0.055, 6, 30), cMat); r1.position.set(0, 11.82, 0); r1.rotation.x = Math.PI / 2 + 0.2; group.add(r1);
    const r2 = new THREE.Mesh(torus(1.05, 0.055, 6, 30), cMat); r2.position.set(0, 12.62, 0); r2.rotation.x = Math.PI / 2 - 0.25; group.add(r2);
    rings.push({ mesh: r1, speed: 1.2, axis: 'y', kind: 'orbit' }, { mesh: r2, speed: -1.0, axis: 'y', kind: 'orbit' });
    crystalPos.set(0, 12.22, 0);
    labelY = 15.72;
  } else if (variant === 3) {
    // Twin stacks + piston
    kit.add(rbox(2.8, 0.5, 1.7, 0.16), MAT.bronze, [0, 10.96, 0]);
    for (const sx of [-1, 1]) {
      const x = sx * 1.28;
      kit.add(cyl(0.34, 0.48, 2.5, 14), MAT.copper, [x, 12.22, 0], [0, 0, -sx * 0.11]);
      kit.add(torus(0.38, 0.075, 6, 16), MAT.brass, [x, 13.15, 0], [Math.PI / 2, 0, -sx * 0.11]);
      kit.add(torus(0.46, 0.08, 6, 16), MAT.brass, [x + sx * 0.05, 11.15, 0], [Math.PI / 2, 0, -sx * 0.11]);
      kit.add(cyl(0.47, 0.34, 0.28, 14), MAT.bronze, [x + sx * 0.15, 13.5, 0]);
      // rising glow rings
      for (let k = 0; k < 2; k++) {
        const rr = new THREE.Mesh(torus(0.36 - k * 0.06, 0.055, 6, 18), cMat);
        rr.position.set(x + sx * 0.17, 13.9 + k * 0.6, 0); rr.rotation.x = Math.PI / 2;
        group.add(rr);
        rings.push({ mesh: rr, speed: 1, axis: 'y', kind: 'rise', baseY: 13.75 + k * 0.35, phase: k * 0.5 + (sx > 0 ? 0.25 : 0), range: 1.5 });
      }
    }
    // piston
    const piston = new THREE.Group(); piston.position.set(0, 11.25, 0.42);
    const chamber = new THREE.Mesh(cyl(0.34, 0.4, 0.9, 14), MAT.brass); chamber.position.y = 0; piston.add(chamber);
    const rod = new THREE.Mesh(cyl(0.11, 0.11, 1.25, 10), MAT.steel); rod.position.y = 0.85; piston.add(rod);
    const cap = new THREE.Mesh(sphere(0.2, 12, 8), MAT.gold); cap.position.y = 1.48; piston.add(cap);
    piston.children.forEach(m => { m.castShadow = true; });
    group.add(piston);
    pivots.push({ obj: rod, type: 'pistonRod', baseY: 0.85, amp: 0.24, speed: 2.2 });
    crystalPos.set(0, 12.5, 0.7);
    labelY = 15.65;
  } else if (variant === 4) {
    // Observatory with telescope
    kit.add(cyl(1.42, 1.55, 0.34, 24), MAT.brass, [0, 10.96, 0]);
    kit.add(cyl(1.26, 1.36, 0.9, 24), bodyMat, [0, 11.55, 0]);
    const domeGeo = new THREE.SphereGeometry(1.22, 24, 12, 0, TAU, 0, Math.PI / 2);
    kit.add(domeGeo, MAT.ceramic, [0, 12.0, 0], [0, 0, 0], [1, 0.9, 1]);
    for (let k = 0; k < 4; k++) kit.add(torus(1.225, 0.045, 6, 16, Math.PI), MAT.brass, [0, 12.0, 0], [0, k * Math.PI / 2, 0], [1, 0.9, 1]);
    kit.add(cyl(0.12, 0.16, 0.42, 10), MAT.bronze, [0, 13.16, 0], [0, 0, 0]);
    // telescope pivot
    const piv = new THREE.Group(); piv.position.set(0, 13.25, 0);
    const scope = new THREE.Mesh(cyl(0.28, 0.36, 2.15, 16), MAT.brass);
    scope.rotation.z = Math.PI / 2 - 0.62; scope.position.set(0.62, 0.62, 0.05); scope.castShadow = true; piv.add(scope);
    const band = new THREE.Mesh(torus(0.33, 0.06, 6, 16), MAT.copper); band.rotation.x = Math.PI / 2; band.rotation.y = 0.62; band.position.set(0.34, 0.83, 0.05); piv.add(band);
    const band2 = band.clone(); band2.position.set(0.95, 0.4, 0.05); piv.add(band2);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.26, 20), cMat); lens.position.set(1.57, 1.17, 0.05); lens.rotation.y = Math.PI / 2; lens.rotation.x = -0.62; piv.add(lens);
    piv.traverse(o => { if (o.isMesh) o.castShadow = true; });
    group.add(piv);
    pivots.push({ obj: piv, type: 'telescope', speed: 0.45 });
    // orbit ring and small moon
    const or1 = new THREE.Mesh(torus(1.6, 0.045, 6, 34), cMat); or1.position.set(0, 12.95, 0); or1.rotation.x = Math.PI / 2 - 0.25; group.add(or1);
    const moon = new THREE.Mesh(sphere(0.19, 12, 8), MAT.gold); moon.position.set(1.6, 12.95, 0); group.add(moon);
    const mk = new THREE.Group(); mk.add(moon); mk.position.set(0, 12.95, 0); mk.rotation.x = -0.25; group.add(mk); mk.add(or1); or1.position.set(0, 0, 0);
    rings.push({ mesh: mk, speed: 1.1, axis: 'y', kind: 'orbit' });
    crystalPos.set(0, 12.4, 0.5);
    labelY = 15.5;
  } else {
    // Crystal spire
    kit.add(cyl(0.64, 1.18, 1.35, 16), bodyMat, [0, 11.36, 0]);
    kit.add(torus(0.7, 0.085, 8, 22), MAT.brass, [0, 12.04, 0], [Math.PI / 2, 0, 0]);
    kit.add(cyl(0.26, 0.36, 1.05, 12), MAT.copper, [0, 12.58, 0]);
    kit.add(sphere(0.26, 12, 8), MAT.gold, [0, 13.16, 0]);
    for (const sx of [-1, 1]) {
      kit.add(cyl(0.14, 0.24, 1.5, 10), MAT.brass, [sx * 0.72, 11.9, 0], [0, 0, -sx * 0.35]);
      kit.add(sphere(0.2, 10, 8), MAT.copper, [sx * 0.98, 12.63, 0]);
    }
    const topCrystal = new THREE.Mesh(octa(0.68), cMat); topCrystal.scale.set(1, 1.75, 1); topCrystal.position.set(0, 14.1, 0); group.add(topCrystal);
    const r1 = new THREE.Mesh(torus(1.12, 0.06, 6, 34), cMat); r1.position.set(0, 13.95, 0); r1.rotation.x = Math.PI / 2 + 0.35; group.add(r1);
    const r2 = new THREE.Mesh(torus(1.38, 0.035, 6, 34), MAT.brass); r2.position.set(0, 13.95, 0); r2.rotation.x = Math.PI / 2 - 0.4; group.add(r2);
    rings.push({ mesh: r1, speed: 1.1, axis: 'y', kind: 'orbit' }, { mesh: r2, speed: -0.7, axis: 'y', kind: 'orbit' });
    crystalPos.set(0, 14.1, 0);
    labelY = 16.25;
  }

  // small accent gear on the roof front for extra life
  if (variant !== 1) {
    const g = gearMesh(0.42, 10, MAT.gold, 0.2);
    g.position.set(mirror * 1.45, 11.02, 1.32); group.add(g);
    gears.push({ mesh: g, speed: 0.8, dir: mirror });
  }

  // build the merged static body
  const staticGroup = kit.build({ cast: true, receive: true, name: 'static' });
  group.add(staticGroup);

  // glow sprite
  const glow = makeGlowSprite(accent, 4.6, 0.35);
  glow.position.copy(crystalPos);
  group.add(glow);

  // floating station label
  const label = makeStationLabel(id, labelSub, accent, labelPips);
  label.position.set(0, labelY, 0.1);
  group.add(label);

  return {
    group, gears, rings, pivots, crystalMat: cMat, crystal, glow, label, crystalPos, bodyMat, enamel, accent,
    phase: (index * 1.618) % TAU,
  };
}

// ---------------------------------------------------------------------------
// The central Observatory (heart of the loop)
// ---------------------------------------------------------------------------
export function createObservatory() {
  const group = new THREE.Group(); group.name = 'observatory';
  const kit = new Kit();
  const cMat = crystalMat(0x7fe4ff, 2.2);
  const goldMat = crystalMat(0xffcf7a, 1.8);

  // stepped circular plinth
  kit.add(cyl(10.9, 11.3, 0.55, 56), MAT.stone, [0, 0.28, 0]);
  kit.add(cyl(9.9, 10.1, 0.42, 56), MAT.ceramicWarm, [0, 0.75, 0]);
  kit.add(torus(10.0, 0.12, 8, 72), MAT.brass, [0, 0.97, 0], [Math.PI / 2, 0, 0]);
  kit.add(cyl(8.4, 8.8, 0.42, 48), MAT.teal, [0, 1.16, 0]);
  kit.add(torus(8.5, 0.15, 8, 64), MAT.brassLight, [0, 1.38, 0], [Math.PI / 2, 0, 0]);
  // inlaid compass star
  for (let k = 0; k < 8; k++) {
    const a = k * TAU / 8;
    kit.add(rbox(0.26, 0.06, 1.5, 0.03), k % 2 ? MAT.brass : MAT.gold, [Math.cos(a) * 6.9, 1.5, Math.sin(a) * 6.9], [0, -a + Math.PI / 2, 0]);
  }
  // buttress ribs around the base
  for (let k = 0; k < 8; k++) {
    const a = k * TAU / 8 + TAU / 16;
    const x = Math.cos(a) * 8.7, z = Math.sin(a) * 8.7;
    kit.add(rbox(1.15, 1.9, 1.3, 0.22), MAT.ceramic, [x, 2.25, z], [0, -a + Math.PI / 2, 0]);
    kit.add(rbox(1.25, 0.22, 1.4, 0.08), MAT.brass, [x, 3.25, z], [0, -a + Math.PI / 2, 0]);
    kit.add(sphere(0.24, 10, 8), MAT.gold, [x, 3.55, z]);
  }
  // central tower
  kit.add(cyl(2.7, 3.6, 1.1, 12), MAT.stone, [0, 1.65, 0]);
  kit.add(cyl(2.0, 2.7, 2.6, 12), MAT.ceramic, [0, 3.45, 0]);
  kit.add(torus(2.25, 0.16, 8, 36), MAT.brass, [0, 3.05, 0], [Math.PI / 2, 0, 0]);
  kit.add(cyl(1.15, 1.65, 2.2, 20), MAT.copper, [0, 5.8, 0]);
  kit.add(torus(1.3, 0.14, 8, 36), MAT.brassLight, [0, 6.85, 0], [Math.PI / 2, 0, 0]);
  // glass energy cylinder under the crystal
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.9, 1.9, 20, 1, true), GLASS.blue);
  gl.position.set(0, 7.95, 0); group.add(gl);
  // pedestal cradle
  kit.add(cyl(0.62, 0.86, 0.5, 16), MAT.brass, [0, 7.15, 0]);
  // four upward arms holding the armillary
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + TAU / 8;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 2.1, 6.7, Math.sin(a) * 2.1),
      new THREE.Vector3(Math.cos(a) * 2.9, 7.4, Math.sin(a) * 2.9),
      new THREE.Vector3(Math.cos(a) * 2.2, 8.1, Math.sin(a) * 2.2),
    ]);
    kit.add(new THREE.TubeGeometry(curve, 14, 0.14, 8), MAT.brass, [0, 0, 0]);
    kit.add(sphere(0.24, 10, 8), MAT.gold, [Math.cos(a) * 2.1, 6.7, Math.sin(a) * 2.1]);
  }
  const staticGroup = kit.build({ parent: group });
  staticGroup.name = 'observatory-static';

  const center = new THREE.Group(); center.position.set(0, 9.15, 0); group.add(center);
  const crystal = new THREE.Mesh(octa(1.55), cMat); crystal.scale.set(1, 1.55, 1); center.add(crystal);
  const horn = makeGlowSprite(0x86ddff, 8.5, 0.32); horn.position.set(0, 9.15, 0); group.add(horn);

  const rings = [];
  const ringDefs = [
    { r: 5.1, t: 0.24, mat: MAT.brassLight, tilt: [0.4, 0, 0.25], spin: 0.22, n: 6, gem: goldMat },
    { r: 4.25, t: 0.17, mat: MAT.copper, tilt: [-0.65, 0.5, 0.2], spin: -0.34, n: 4, gem: cMat },
    { r: 3.45, t: 0.14, mat: MAT.brass, tilt: [1.1, 0.2, -0.4], spin: 0.46, n: 4, gem: goldMat },
    { r: 2.7, t: 0.1, mat: MAT.gold, tilt: [0.2, 1.2, 0.75], spin: -0.6, n: 3, gem: cMat },
  ];
  for (const d of ringDefs) {
    const pivot = new THREE.Group(); pivot.position.set(0, 9.15, 0);
    pivot.rotation.set(d.tilt[0], d.tilt[1], d.tilt[2]);
    const wheel = new THREE.Group();
    const tor = new THREE.Mesh(torus(d.r, d.t, 10, 80), d.mat); tor.castShadow = true; wheel.add(tor);
    for (let k = 0; k < d.n; k++) {
      const a = k * TAU / d.n;
      const gem = new THREE.Mesh(octa(0.3), d.gem);
      gem.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r, 0); wheel.add(gem);
      const collar = new THREE.Mesh(rbox(0.42, 0.26, 0.34, 0.08), MAT.brass); collar.position.copy(gem.position); collar.rotation.z = a + Math.PI / 2; wheel.add(collar);
    }
    pivot.add(wheel); center.add(pivot);
    rings.push({ pivot, wheel, speed: d.spin, wobble: 0.08 + Math.random() * 0.05, phase: Math.random() * TAU });
  }
  // base gears facing the front
  const gears = [];
  const gSpecs = [
    { x: -5.6, y: 2.65, z: 7.0, r: 1.45, teeth: 18, mat: MAT.brassLight, sp: 0.34 },
    { x: 5.35, y: 2.5, z: 7.15, r: 1.22, teeth: 16, mat: MAT.copper, sp: -0.4 },
    { x: -3.55, y: 2.15, z: 7.8, r: 0.82, teeth: 12, mat: MAT.gold, sp: -0.62 },
    { x: 3.55, y: 2.2, z: 7.85, r: 0.78, teeth: 12, mat: MAT.brass, sp: 0.62 },
  ];
  for (const s of gSpecs) {
    const g = gearMesh(s.r, s.teeth, s.mat, 0.3); g.position.set(s.x, s.y, s.z); group.add(g);
    gears.push({ mesh: g, speed: s.sp });
  }

  return { group, center, crystal, cMat, goldMat, rings, gears, glow: horn, staticGroup };
}

// ---------------------------------------------------------------------------
// The Grand Gateway
// ---------------------------------------------------------------------------
export function createGateway() {
  const group = new THREE.Group(); group.name = 'gateway';
  const kit = new Kit();
  const cMat = crystalMat(0x7fe6ff, 2.0);
  const goldC = crystalMat(0xffce7a, 1.6);

  // portal centre local (0, 7.75, 0); plane YZ
  // base pedestal under the hoop
  kit.add(rbox(2.6, 0.8, 2.4, 0.2), MAT.stone, [0, 0.4, 0]);
  kit.add(rbox(2.0, 1.5, 1.7, 0.25), MAT.ceramic, [0, 1.45, 0]);
  kit.add(rbox(2.2, 0.2, 1.9, 0.08), MAT.brass, [0, 2.3, 0]);
  kit.add(rbox(0.8, 0.5, 1.9, 0.1), MAT.teal, [0, 2.62, 0]);
  // side towers (at z=±5.55)
  for (const sz of [-1, 1]) {
    const z = sz * 5.75;
    kit.add(rbox(3.2, 0.7, 2.5, 0.2), MAT.stone, [0, 0.35, z]);
    kit.add(rbox(2.3, 5.4, 1.9, 0.34), MAT.ceramic, [0, 3.0, z]);
    kit.add(rbox(2.5, 0.32, 2.06, 0.1), MAT.brass, [0, 1.1, z]);
    kit.add(rbox(2.42, 0.3, 2.0, 0.08), MAT.brass, [0, 4.55, z]);
    kit.add(rbox(0.7, 3.1, 2.02, 0.1), MAT.teal, [0, 3.0, z]);
    kit.add(rbox(0.86, 0.24, 2.12, 0.06), MAT.gold, [0, 2.3, z]);
    kit.add(cyl(0.72, 0.9, 0.42, 16), MAT.brass, [0, 5.9, z]);
    kit.add(cone(0.82, 1.3, 16), MAT.copper, [0, 6.75, z]);
    kit.add(sphere(0.28, 12, 10), MAT.gold, [0, 7.55, z]);
    for (const sx of [-1, 1]) {
      kit.add(cyl(0.17, 0.22, 2.3, 10), MAT.brass, [sx * 1.32, 5.1, z + sz * 0.75]);
      kit.add(sphere(0.24, 12, 8), cMat, [sx * 1.32, 6.4, z + sz * 0.75]);
    }
    // curved support up to the crown
    const cv = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.4, z - sz * 0.5), new THREE.Vector3(0, 9.6, z - sz * 1.7),
      new THREE.Vector3(0, 12.2, sz * 3.7), new THREE.Vector3(0, 13.5, sz * 2.35),
    ]);
    kit.add(new THREE.TubeGeometry(cv, 24, 0.23, 8), MAT.brass, [0, 0, 0]);
    kit.add(new THREE.TubeGeometry(cv, 24, 0.1, 6), MAT.copper, [0.42, 0, 0]);
    kit.add(new THREE.TubeGeometry(cv, 24, 0.1, 6), MAT.copper, [-0.42, 0, 0]);
  }
  // crown finial
  kit.add(rbox(1.5, 0.6, 1.2, 0.16), MAT.brass, [0, 13.75, 0]);
  kit.add(cone(0.55, 1.5, 12), MAT.gold, [0, 14.8, 0]);
  kit.add(sphere(0.32, 12, 10), cMat, [0, 15.7, 0]);
  const staticGroup = kit.build({ parent: group });

  // giant halo gear rotating around the portal (plane YZ)
  const halo = new THREE.Group(); halo.position.set(0, 7.75, 0); halo.rotation.y = Math.PI / 2; group.add(halo);
  const hoop = new THREE.Mesh(torus(5.15, 0.34, 14, 72), MAT.brassLight); hoop.castShadow = true; halo.add(hoop);
  const hoopIn = new THREE.Mesh(torus(4.72, 0.13, 10, 72), MAT.copper); halo.add(hoopIn);
  // rotating teeth ring behind
  const spinGroup = new THREE.Group(); spinGroup.position.set(-0.3, 0, 0); halo.add(spinGroup);
  const teeth = new THREE.Mesh(gearRingGeometry(30, 0.845, 0.22), MAT.gold); teeth.scale.set(5.62, 5.62, 1.35); spinGroup.add(teeth);
  // gem studs rotating with the hoop
  for (let k = 0; k < 8; k++) {
    const a = k * TAU / 8 + 0.2;
    const g = new THREE.Mesh(octa(0.28), k % 2 ? cMat : goldC);
    g.position.set(Math.cos(a) * 5.15, Math.sin(a) * 5.15, 0.2); halo.add(g);
  }
  // decorative spokes? no — portal should stay open.

  // Swirling glass portal disc (plane YZ)
  const portalMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: shared.uTime, uActive: { value: 0.25 }, uColorA: { value: new THREE.Color(0x5ac8ff) }, uColorB: { value: new THREE.Color(0xffd27a) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime, uActive; uniform vec3 uColorA, uColorB; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y); }
      float fbm(vec2 p){ return 0.5*n(p) + 0.25*n(p*2.03+3.1) + 0.125*n(p*4.1+7.7) + 0.0625*n(p*8.3); }
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p); if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        vec2 q = vec2(cos(a + (1.0 - r) * 4.5 + uTime * 0.25), sin(a + (1.0 - r) * 4.5 + uTime * 0.25)) * (0.5 + r * 2.6);
        float sw = fbm(q + vec2(uTime * 0.25, -uTime * 0.18));
        float swirl = smoothstep(0.34, 0.78, sw);
        float ring = smoothstep(0.95, 0.72, r) * smoothstep(0.15, 0.45, r);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.35, 0.85, sw + r * 0.25));
        col *= (0.35 + swirl * 1.45) * uActive;
        float alpha = (0.06 + swirl * 0.5 + ring * 0.18) * uActive;
        gl_FragColor = vec4(col * alpha * 1.15, alpha);
      }
    `,
  });
  const portal = new THREE.Mesh(new THREE.CircleGeometry(4.72, 64), portalMat);
  portal.rotation.y = Math.PI / 2; portal.position.set(0, 7.75, 0); portal.renderOrder = 4;
  group.add(portal);
  const glow = makeGlowSprite(0x79ddff, 8.0, 0.24); glow.position.set(0, 7.75, 0); group.add(glow);
  // second glow facing the entry direction
  const glow2 = makeGlowSprite(0xffd08a, 5.0, 0.15); glow2.position.set(-0.7, 7.75, 0); group.add(glow2);

  return {
    group, portalMat, glow, glow2, halo, spinGroup, hoop, portal,
    update(dt, time, active = 0.3) {
      spinGroup.rotation.z -= dt * (0.08 + active * 0.35);
      halo.rotation.z += 0;
      portalMat.uniforms.uActive.value = 0.32 + active * 0.62;
      const s = 7.5 + active * 2.2 + Math.sin(time * 2.2) * 0.3;
      glow.scale.setScalar(s); glow.material.opacity = 0.16 + active * 0.22;
      glow2.material.opacity = 0.1 + active * 0.18;
    },
  };
}

// ---------------------------------------------------------------------------
// The Decoding Machine
// ---------------------------------------------------------------------------
export function createDecoder() {
  const group = new THREE.Group(); group.name = 'decoder';
  const kit = new Kit();
  const cMat = crystalMat(0x7fe4ff, 1.8);
  const goldMat = crystalMat(0xffcf78, 1.8);

  // stepped octagonal platform
  kit.add(cyl(8.2, 8.8, 0.62, 8), MAT.stone, [0, 0.31, 0]);
  kit.add(cyl(7.0, 7.5, 0.5, 8), MAT.ceramic, [0, 0.86, 0]);
  kit.add(cyl(5.8, 6.2, 0.5, 8), MAT.navy, [0, 1.36, 0]);
  for (const r of [7.15, 5.95]) kit.add(torus(r, 0.11, 8, 48), MAT.brass, [0, r === 7.15 ? 1.1 : 1.6, 0], [Math.PI / 2, 0, 0]);
  // eight ornate lamp pillars around rim
  for (let k = 0; k < 8; k++) {
    const a = k * TAU / 8 + TAU / 16;
    const x = Math.cos(a) * 7.0, z = Math.sin(a) * 7.0;
    kit.add(rbox(0.9, 1.2, 0.9, 0.16), MAT.ceramic, [x, 1.7, z], [0, -a + Math.PI / 2, 0]);
    kit.add(cyl(0.16, 0.26, 2.6, 10), MAT.brass, [x, 3.5, z]);
    kit.add(torus(0.34, 0.07, 6, 16), MAT.gold, [x, 4.2, z], [Math.PI / 2, 0, 0]);
    kit.add(octa(0.34), k % 2 ? cMat : goldMat, [x, 5.05, z]);
    // curved strut toward the gimbal
    const cv = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 4.6, z), new THREE.Vector3(x * 0.8, 6.6, z * 0.8),
      new THREE.Vector3(x * 0.56, 8.2, z * 0.56), new THREE.Vector3(x * 0.28, 8.6, z * 0.28),
    ]);
    kit.add(new THREE.TubeGeometry(cv, 20, 0.13, 8), MAT.brass, [0, 0, 0]);
  }
  // central glass column plinth under the rings
  kit.add(cyl(1.85, 2.4, 1.4, 24), MAT.brass, [0, 2.1, 0]);
  kit.add(cyl(1.5, 1.8, 0.35, 24), MAT.copper, [0, 2.95, 0]);
  const staticGroup = kit.build({ parent: group });

  // gimbal rings around the orb centre (0, 8.35, 0)
  const C0 = new THREE.Vector3(0, 8.35, 0);
  const rings = [];
  const defs = [
    { r: 5.35, t: 0.24, mat: MAT.brassLight, tilt: [0.35, 0.0, 0.18], spin: 0.42, n: 8, gem: cMat },
    { r: 4.45, t: 0.2, mat: MAT.copper, tilt: [-0.7, 0.4, 0.3], spin: -0.54, n: 6, gem: goldMat },
    { r: 3.55, t: 0.16, mat: MAT.brass, tilt: [0.9, 1.0, -0.35], spin: 0.66, n: 6, gem: cMat },
    { r: 2.62, t: 0.12, mat: MAT.gold, tilt: [0.2, 0.3, 1.2], spin: -0.8, n: 4, gem: goldMat },
  ];
  for (const d of defs) {
    const pivot = new THREE.Group(); pivot.position.copy(C0); pivot.rotation.set(d.tilt[0], d.tilt[1], d.tilt[2]); group.add(pivot);
    const wheel = new THREE.Group(); pivot.add(wheel);
    const tor = new THREE.Mesh(torus(d.r, d.t, 10, 86), d.mat); tor.castShadow = true; wheel.add(tor);
    // teeth nubs + gems around the ring
    for (let k = 0; k < d.n; k++) {
      const a = k * TAU / d.n;
      const pos = [Math.cos(a) * d.r, Math.sin(a) * d.r, 0];
      const gem = new THREE.Mesh(octa(0.3), d.gem); gem.position.set(...pos); wheel.add(gem);
      const nub = new THREE.Mesh(rbox(0.36, 0.74, 0.42, 0.08), MAT.brass); nub.position.set(Math.cos(a) * (d.r + d.t * 0.65), Math.sin(a) * (d.r + d.t * 0.65), 0); nub.rotation.z = a; wheel.add(nub);
    }
    rings.push({ pivot, wheel, speed: d.spin, phase: Math.random() * TAU });
  }
  // top crystal spire
  kit.add(cyl(0.34, 0.58, 2.2, 16), MAT.brass, [0, 14.25, 0]);
  for (let k = 0; k < 3; k++) kit.add(torus(0.45 - k * 0.06, 0.06, 6, 18), MAT.gold, [0, 13.6 + k * 0.55, 0], [Math.PI / 2, 0, 0]);
  const topCrystal = new THREE.Mesh(octa(1.05), goldMat); topCrystal.scale.set(1, 1.7, 1); topCrystal.position.set(0, 16.4, 0); group.add(topCrystal);
  const topCrystal2 = new THREE.Mesh(octa(0.62), cMat); topCrystal2.scale.set(1, 1.5, 1); topCrystal2.position.set(0, 16.4, 0); group.add(topCrystal2);
  const topSpire = new THREE.Mesh(cone(0.34, 1.3, 12), MAT.gold); topSpire.position.set(0, 18.4, 0); group.add(topSpire);
  // base gears (front)
  const gears = [];
  for (const s of [
    { x: -4.4, y: 2.95, z: 5.2, r: 1.3, teeth: 18, mat: MAT.brassLight, sp: 0.4 },
    { x: 4.4, y: 2.95, z: 5.2, r: 1.3, teeth: 18, mat: MAT.copper, sp: -0.4 },
    { x: -2.85, y: 2.65, z: 5.85, r: 0.76, teeth: 12, mat: MAT.gold, sp: -0.68 },
    { x: 2.85, y: 2.65, z: 5.85, r: 0.76, teeth: 12, mat: MAT.brass, sp: 0.68 },
  ]) {
    const g = gearMesh(s.r, s.teeth, s.mat, 0.28); g.position.set(s.x, s.y, s.z); group.add(g); gears.push({ mesh: g, speed: s.sp });
  }
  const glow = makeGlowSprite(0x8ee4ff, 10, 0.24); glow.position.copy(C0); group.add(glow);
  const glowGold = makeGlowSprite(0xffd27a, 8, 0.18); glowGold.position.set(0, 16.4, 0); group.add(glowGold);
  return { group, rings, gears, cMat, goldMat, topCrystal, topCrystal2, topSpire, glow, glowGold, center: C0, keyLightPos: new THREE.Vector3(0, 8.5, 4.0) };
}

// ---------------------------------------------------------------------------
// The Courier Deck — gates for Chapter 5
// ---------------------------------------------------------------------------
export const GATE_DEFS = [
  { open: 0.96, label: 'Gate 1', note: 'wide open' },
  { open: 0.62, label: 'Gate 2', note: 'open' },
  { open: 0.34, label: 'Gate 3', note: 'open a little' },
  { open: 0.0, label: 'Gate 4', note: 'closed' },
  { open: 0.82, label: 'Gate 5', note: 'mostly open' },
  { open: 0.46, label: 'Gate 6', note: 'half open' },
];

export function createCourier() {
  const g = new THREE.Group(); g.name = 'courier';
  const CW = 0.97;
  const body = new THREE.Mesh(rbox(1.15, 1.05, 0.95, 0.3, 3), MAT.copper); body.position.y = 0.95; g.add(body);
  const belly = new THREE.Mesh(rbox(1.2, 0.36, 1.0, 0.16, 3), MAT.brass); belly.position.y = 0.62; g.add(belly);
  const band = new THREE.Mesh(torus(0.62, 0.075, 8, 24), MAT.brassLight); band.position.y = 0.95; band.rotation.x = Math.PI / 2; band.scale.set(1.0, 0.86, 1); g.add(band);
  const head = new THREE.Mesh(sphere(0.45, 20, 14), MAT.ceramic); head.position.set(0, 1.78, 0); head.scale.set(1.06, 0.92, 0.96); g.add(head);
  const face = new THREE.Mesh(rbox(0.62, 0.3, 0.22, 0.12, 3), MAT.navy); face.position.set(0, 1.82, 0.36); g.add(face);
  const eyeGeo = sphere(0.085, 12, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xaef1ff });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.16, 1.83, 0.49); g.add(eyeL);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.16; g.add(eyeR);
  const antenna = new THREE.Mesh(cyl(0.03, 0.035, 0.72, 6), MAT.brass); antenna.position.set(0, 2.48, 0); g.add(antenna);
  const antTip = new THREE.Mesh(sphere(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a })); antTip.position.set(0, 2.86, 0); g.add(antTip);
  // arms
  const armGeo = capsule(0.11, 0.52, 4, 8);
  const armL = new THREE.Mesh(armGeo, MAT.bronze); armL.position.set(-0.72, 1.0, 0.22); armL.rotation.z = 0.95; armL.rotation.x = -0.6; g.add(armL);
  const armR = new THREE.Mesh(armGeo, MAT.bronze); armR.position.set(0.72, 1.0, 0.22); armR.rotation.z = -0.95; armR.rotation.x = -0.6; g.add(armR);
  // wheels
  const wheelGeo = cyl(0.3, 0.3, 0.22, 16);
  const wheels = [];
  for (const [wx, wz] of [[-0.46, 0.36], [0.46, 0.36], [-0.46, -0.36], [0.46, -0.36]]) {
    const w = new THREE.Mesh(wheelGeo, MAT.darkSteel); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.3, wz); g.add(w); wheels.push(w);
    const hub = new THREE.Mesh(cyl(0.11, 0.11, 0.25, 10), MAT.brass); hub.rotation.x = Math.PI / 2; hub.position.copy(w.position); g.add(hub);
  }
  // wind-up key
  const key = new THREE.Group(); key.position.set(0, 1.25, -0.58);
  const keyStem = new THREE.Mesh(cyl(0.055, 0.055, 0.5, 8), MAT.brass); keyStem.rotation.x = Math.PI / 2; key.add(keyStem);
  for (const sy of [-1, 1]) { const wing = new THREE.Mesh(torus(0.19, 0.055, 6, 14), MAT.gold); wing.position.set(sy * 0.22, 0, -0.3); key.add(wing); }
  g.add(key);
  // the glowing notebook held in front
  const book = new THREE.Group(); book.position.set(0, 1.08, 0.78); book.rotation.x = -0.5; g.add(book);
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x3a2c62, roughness: 0.4, metalness: 0.25, emissive: 0x5b3d9a, emissiveIntensity: 0.45 });
  const covL = new THREE.Mesh(rbox(0.42, 0.56, 0.06, 0.03), coverMat); covL.position.x = -0.21; book.add(covL);
  const covR = new THREE.Mesh(rbox(0.42, 0.56, 0.06, 0.03), coverMat); covR.position.x = 0.21; book.add(covR);
  const pageMat = new THREE.MeshBasicMaterial({ color: 0xffe3a2 });
  const pages = new THREE.Mesh(rbox(0.8, 0.48, 0.05, 0.02), pageMat); pages.position.z = 0.0; pages.position.y = -0.02; book.add(pages);
  const spine = new THREE.Mesh(cyl(0.055, 0.055, 0.56, 8), MAT.gold); spine.position.set(0, 0, -0.02); book.add(spine);
  const ribbon = new THREE.Mesh(box(0.06, 0.36, 0.015), new THREE.MeshBasicMaterial({ color: 0xffb85e })); ribbon.position.set(0.1, -0.32, 0.05); book.add(ribbon);
  const bookGlow = makeGlowSprite(0xffd584, 2.8, 0.65); bookGlow.position.set(0, 1.16, 0.86); g.add(bookGlow);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.scale.setScalar(CW);
  return { group: g, wheels, key, book, bookGlow, eyeMat, pageMat };
}

export function createCourierDeck() {
  const group = new THREE.Group(); group.name = 'courierDeck';
  const kit = new Kit();
  const gateX = [-18, -10.8, -3.6, 3.6, 10.8, 18];
  const gateY = 9.15, gateZ = 1.9;

  // terrace
  kit.add(rbox(54, 2.1, 10.4, 0.5, 3), MAT.stone, [0, 1.05, 0]);
  kit.add(rbox(52.4, 0.72, 9.2, 0.28, 3), MAT.ceramic, [0, 2.35, 0]);
  kit.add(rbox(50.2, 0.18, 7.8, 0.08), MAT.brass, [0, 2.78, 0]);
  kit.add(rbox(47.5, 0.12, 5.2, 0.08), MAT.crimson, [0, 2.9, 0.8]);
  kit.add(rbox(45.5, 0.07, 3.5, 0.04), MAT.navy, [0, 2.97, 0.9]);
  // front balustrade with openings at the sluices
  for (let i = 0; i <= 20; i++) {
    const x = -24 + i * 2.4;
    if (gateX.some(gx => Math.abs(x - gx) < 1.6)) continue;
    kit.add(cyl(0.1, 0.14, 1.15, 8), MAT.brass, [x, 3.5, 4.4]);
    kit.add(sphere(0.17, 10, 8), MAT.gold, [x, 4.16, 4.4]);
  }
  kit.add(rbox(46, 0.12, 0.16, 0.05), MAT.brass, [0, 4.04, 4.4]);
  // corner lamp posts
  for (const sx of [-1, 1]) {
    kit.add(cyl(0.22, 0.34, 3.6, 10), MAT.bronze, [sx * 25.2, 5.2, 3.6]);
    kit.add(torus(0.38, 0.08, 6, 16), MAT.brass, [sx * 25.2, 6.1, 3.6], [Math.PI / 2, 0, 0]);
    kit.add(sphere(0.36, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffd995 }), [sx * 25.2, 7.15, 3.6]);
    kit.add(cone(0.62, 0.5, 14), MAT.copper, [sx * 25.2, 7.68, 3.6]);
  }
  // courier overhead gantry rail
  kit.add(rbox(48, 0.22, 0.48, 0.08), MAT.brass, [0, 14.15, 1.8]);
  kit.add(rbox(47, 0.07, 0.12, 0.03), MAT.gold, [0, 14.29, 1.8]);
  for (const x of [-22.5, -14.4, -7.2, 0, 7.2, 14.4, 22.5]) {
    kit.add(cyl(0.11, 0.15, 2.0, 8), MAT.bronze, [x, 13.2, 0.9], [0.3, 0, 0]);
  }
  // step stones at the ends
  for (const sx of [-1, 1]) {
    kit.add(rbox(3.4, 1.3, 2.0, 0.3), MAT.stone, [sx * 28.2, 0.65, 0.5]);
    kit.add(rbox(2.6, 0.9, 1.5, 0.22), MAT.stone, [sx * 28.6, 1.75, 0.5]);
  }

  const gates = [];
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x0b1020 });
  for (let i = 0; i < 6; i++) {
    const gx = gateX[i];
    const accent = STATION_ACCENTS[(i * 2 + 1) % STATION_ACCENTS.length];
    const enamel = accentEnamel(accent);
    // gate housing arch
    for (const sx of [-1, 1]) {
      kit.add(rbox(0.62, 6.7, 1.6, 0.16), MAT.ceramic, [gx + sx * 2.26, 9.25, 1.0]);
      kit.add(rbox(0.72, 0.3, 1.72, 0.08), MAT.brass, [gx + sx * 2.26, 6.15, 1.0]);
      kit.add(rbox(0.72, 0.28, 1.72, 0.08), MAT.brass, [gx + sx * 2.26, 12.28, 1.0]);
      kit.add(rbox(0.22, 4.3, 1.64, 0.08), enamel, [gx + sx * 2.26, 9.25, 1.0]);
      kit.add(sphere(0.22, 12, 8), MAT.gold, [gx + sx * 2.26, 13.02, 1.0]);
    }
    // top & bottom shutter housings
    kit.add(rbox(4.95, 1.05, 2.5, 0.22), MAT.navy, [gx, 11.55, 1.0]);
    kit.add(rbox(4.95, 0.95, 2.5, 0.22), MAT.navy, [gx, 6.76, 1.0]);
    kit.add(rbox(4.6, 0.18, 2.62, 0.06), MAT.brass, [gx, 12.02, 1.0]);
    kit.add(rbox(4.6, 0.16, 2.62, 0.06), MAT.brass, [gx, 6.33, 1.0]);
    // top crest
    kit.add(rbox(2.6, 0.36, 1.4, 0.1), MAT.ceramic, [gx, 12.86, 1.0]);
    kit.add(torus(0.52, 0.12, 8, 22), i % 2 ? MAT.gold : MAT.brass, [gx, 12.86, 1.78]);
    // side piping & sluice chute into terrace
    const chute = new THREE.CatmullRomCurve3([
      new THREE.Vector3(gx, 6.32, 1.5), new THREE.Vector3(gx, 5.2, 2.6),
      new THREE.Vector3(gx, 4.1, 3.3), new THREE.Vector3(gx, 3.1, 3.1),
    ]);
    kit.add(new THREE.TubeGeometry(chute, 16, 0.28, 8), MAT.copper, [0, 0, 0]);
    kit.add(torus(0.34, 0.07, 6, 16), MAT.gold, [gx, 5.25, 2.56], [0.6, 0, 0]);
    // pressure gauge
    kit.add(cyl(0.28, 0.28, 0.12, 16), MAT.brass, [gx + 2.0, 7.6, 2.34], [Math.PI / 2, 0, 0]);
    kit.add(cyl(0.18, 0.18, 0.14, 16), MAT.ivory, [gx + 2.0, 7.6, 2.37], [Math.PI / 2, 0, 0]);
  }
  const staticGroup = kit.build({ parent: group });
  staticGroup.name = 'deck-static';

  // dynamic parts per gate
  for (let i = 0; i < 6; i++) {
    const gx = gateX[i];
    const accent = STATION_ACCENTS[(i * 2 + 1) % STATION_ACCENTS.length];
    // ring
    const ringMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xc89852), metalness: 0.95, roughness: 0.2, envMapIntensity: 1.4, emissive: accent, emissiveIntensity: 0.15 });
    const ring = new THREE.Mesh(torus(2.26, 0.23, 12, 56), ringMat); ring.position.set(gx, gateY, 2.25); ring.castShadow = true; group.add(ring);
    const innerTrim = new THREE.Mesh(torus(1.92, 0.07, 8, 48), MAT.brassLight); innerTrim.position.set(gx, gateY, 2.38); group.add(innerTrim);
    // dark interior disc
    const dark = new THREE.Mesh(new THREE.CircleGeometry(1.95, 40), darkMat); dark.position.set(gx, gateY, 1.15); group.add(dark);
    // glowing aperture
    const apMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: shared.uTime, uOpen: { value: GATE_DEFS[i].open }, uColor: { value: new THREE.Color(0xffc45e) }, uColor2: { value: new THREE.Color(0xa878ff) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        precision highp float; uniform float uTime, uOpen; uniform vec3 uColor, uColor2; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y); }
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
          float t = uTime * 0.55;
          float sw = n(p * 3.2 + vec2(t, -t * 0.6)) * 0.6 + n(p * 6.5 - vec2(t * 1.4, t)) * 0.4;
          float pulse = 0.55 + 0.45 * sin(uTime * 2.2 + p.y * 5.0);
          vec3 col = mix(uColor2, uColor, smoothstep(0.2, 0.85, sw + 0.25 * r));
          float core = smoothstep(1.0, 0.15, r);
          vec3 c = col * (0.6 + sw * 2.2) * (0.35 + uOpen * 1.65) * pulse;
          float alpha = smoothstep(1.0, 0.72, r) * (0.55 + 0.45 * sw) * (0.14 + uOpen * 0.8);
          gl_FragColor = vec4(c * alpha * 1.3, alpha);
        }
      `,
    });
    const aperture = new THREE.Mesh(new THREE.CircleGeometry(1.9, 40), apMat); aperture.position.set(gx, gateY, 1.28); aperture.renderOrder = 4; group.add(aperture);
    // shutters (top and bottom brass plates)
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0xb98643, metalness: 0.9, roughness: 0.28, envMapIntensity: 1.25 });
    const mkShutter = (sign) => {
      const grp = new THREE.Group(); grp.position.set(gx, gateY, 1.62);
      const plate = new THREE.Mesh(rbox(4.1, 1.7, 0.34, 0.12, 3), shutterMat); grp.add(plate);
      for (const yy of [-0.45, 0, 0.45]) {
        const rib = new THREE.Mesh(rbox(3.9, 0.12, 0.12, 0.05), MAT.brassLight); rib.position.set(0, yy, 0.22); grp.add(rib);
      }
      const emblem = new THREE.Mesh(cyl(0.3, 0.3, 0.15, 16), MAT.brassLight); emblem.rotation.x = Math.PI / 2; emblem.position.set(0, 0, 0.24); grp.add(emblem);
      grp.userData.sign = sign; grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
      group.add(grp);
      return grp;
    };
    const topShutter = mkShutter(1), bottomShutter = mkShutter(-1);
    // floating label
    const lab = makeLabelSprite({ id: `Gate ${i + 1}`, accent, width: 320, height: 112 });
    lab.scale.set(1.95, 0.68, 1); lab.position.set(gx, 13.0, 1.9); group.add(lab);
    // click target (invisible-ish)
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false });
    const hit = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), hitMat); hit.position.set(gx, gateY, 2.55); hit.userData.gateIndex = i; group.add(hit);
    gates.push({
      index: i, x: gx, y: gateY, baseOpen: GATE_DEFS[i].open, open: 0, targetOpen: GATE_DEFS[i].open,
      ring, ringMat, innerTrim, aperture, apMat, topShutter, bottomShutter, dark, lab, hit, accent, hover: 0, hoverTarget: 0,
      flowPhase: Math.random(), particles: [],
    });
  }

  // Courier
  const courier = createCourier();
  courier.group.position.set(-22.2, 14.42, 1.8);
  group.add(courier.group);

  // Combined particles for gate flows (one Points object)
  const PER_GATE = 26, TOTAL = PER_GATE * 6;
  const fGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(TOTAL * 3), fCol = new Float32Array(TOTAL * 3), fSize = new Float32Array(TOTAL), fAlpha = new Float32Array(TOTAL);
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  fGeo.setAttribute('aColor', new THREE.BufferAttribute(fCol, 3));
  fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));
  fGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fAlpha, 1));
  const fMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      varying vec3 vColor; varying float vAlpha;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * 300.0 / max(-mv.z, 1.0), 1.0, 46.0);
        vColor = aColor; vAlpha = aAlpha;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float; varying vec3 vColor; varying float vAlpha;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); a = a * a; gl_FragColor = vec4(vColor * 1.45, a * vAlpha); }
    `,
  });
  const flowPts = new THREE.Points(fGeo, fMat); flowPts.frustumCulled = false; flowPts.renderOrder = 5; group.add(flowPts);
  // warm glows behind gates and around courier
  gates.forEach((g, i) => {
    const glow = makeGlowSprite(0xffc35e, 4.2, 0.16); glow.position.set(g.x, gateY, 1.5); group.add(glow); g.glow = glow;
  });

  const state = { courierX: -22.2, courierDir: 1, courierWait: 0, lastGatePassed: -1 };
  const COURIER_MIN = -22.4, COURIER_MAX = 22.4;

  function update(dt, time, opts = {}) {
    const cluesOn = opts.cluesOn !== false;
    // gates
    for (const g of gates) {
      const activeTarget = cluesOn ? g.targetOpen : 0;
      g.open = damp(g.open, activeTarget, 2.9, dt);
      // breathing
      const o = clamp(g.open + (g.targetOpen > 0.02 ? Math.sin(time * 1.2 + g.index * 1.7) * 0.018 : 0), 0, 1);
      const gap = 1.82 * o;
      g.topShutter.position.y = gateY + 0.9 + gap;
      g.bottomShutter.position.y = gateY - 0.9 - gap;
      g.apMat.uniforms.uOpen.value = o;
      g.glow.material.opacity = 0.03 + o * 0.22 * (cluesOn ? 1 : 0.2);
      g.glow.scale.setScalar(3.0 + o * 2.2);
      // hover highlight
      g.hover = damp(g.hover, g.hoverTarget, 12, dt);
      const hs = 1 + g.hover * 0.06;
      g.ring.scale.setScalar(hs);
      g.ringMat.emissiveIntensity = 0.12 + g.hover * 1.3 + o * 0.25;
      g.ringMat.emissive.setHex(g.hover > 0.05 ? 0xffd27a : g.accent);
      g.ringMat.emissiveIntensity = 0.08 + g.hover * 1.1 + o * 0.18;
      g.aperture.visible = o > 0.015;
      // pulses along the aperture rim
      g.innerTrim.material = MAT.brassLight;
    }
    // courier — walks along gantry with little pauses at each gate
    const speed = 2.55;
    if (state.courierWait > 0) state.courierWait -= dt;
    else {
      state.courierX += state.courierDir * speed * dt;
      if (state.courierX >= COURIER_MAX) { state.courierX = COURIER_MAX; state.courierDir = -1; state.courierWait = 1.1; }
      if (state.courierX <= COURIER_MIN) { state.courierX = COURIER_MIN; state.courierDir = 1; state.courierWait = 0.8; }
      for (let i = 0; i < gates.length; i++) {
        const gx = gates[i].x;
        const near = Math.abs(state.courierX - gx) < 0.16;
        if (near && state.lastGatePassed !== i + 100 * state.courierDir) {
          state.lastGatePassed = i + 100 * state.courierDir;
          state.courierWait = 0.42;
          break;
        }
      }
    }
    const cg = courier.group;
    cg.position.x = state.courierX;
    cg.position.y = 14.47 + Math.sin(time * 7.0) * 0.025 + Math.abs(Math.sin(time * 9.0)) * 0.035 * (state.courierDir !== 0 ? 1 : 0);
    cg.rotation.y = state.courierDir > 0 ? 0 : Math.PI;
    courier.wheels.forEach((w, i) => { w.rotation.z -= dt * speed * 2.2 * (i % 2 ? 1 : -1) * 0.3; });
    courier.key.rotation.z = time * 2.6;
    courier.book.rotation.z = Math.sin(time * 2.1) * 0.08;
    courier.bookGlow.material.opacity = 0.45 + 0.25 * Math.sin(time * 3.1) + (cluesOn ? 0.2 : -0.2);
    const pulse = cluesOn ? (0.55 + 0.45 * Math.sin(time * 3.4)) : 0.25;
    courier.pageMat.color.setRGB(1.0 * pulse + 0.1, 0.78 * pulse + 0.08, 0.42 * pulse);
    courier.eyeMat.color.setRGB(0.45 + pulse * 0.35, 0.82 + pulse * 0.2, 1.0);

    // particle flows through each gate aperture (path: hopper above → aperture → chute → terrace)
    const gold = new THREE.Color(0xffc45e), amber = new THREE.Color(0xff9b4a), violet = new THREE.Color(0xc39bff), light = new THREE.Color(0xfff1cf);
    let p = 0;
    for (const g of gates) {
      const o = g.open;
      const active = cluesOn && o > 0.03;
      for (let k = 0; k < PER_GATE; k++, p++) {
        const ph = (g.flowPhase + k / PER_GATE + time * (0.12 + o * 0.2)) % 1;
        // path: drop from top to aperture (0..0.45), then swirl through chute (0.45..1)
        const spread = (1 - o) * 1.25 + 0.18;
        const sink = smoothstep(0.0, 0.45, ph);
        const radial = spread * (0.35 + 0.65 * Math.sin(k * 2.4 + time * 0.7) ** 2);
        const ang = k * 2.399 + time * 0.45;
        let x, y, z;
        if (ph < 0.45) {
          const u = ph / 0.45;
          const radius = lerp(2.0 + 0.25 * (k % 3), radial, smoothstep(0, 0.55, u));
          x = g.x + Math.cos(ang) * radius * 0.36;
          y = lerp(12.3, gateY + (0.5 - (k % 4) * 0.32) * o, u) + Math.sin(ang * 1.7) * 0.25 * u;
          z = lerp(2.6, 1.55, u) + Math.sin(ang) * 0.15;
          if (u < 0.15) { x = lerp(g.x + Math.cos(ang) * 0.9, x, u / 0.15); }
        } else {
          const u = (ph - 0.45) / 0.55;
          // through chute down and slightly back
          x = g.x + Math.cos(ang + u * 2.2) * 0.46 * (1 - u * 0.6);
          y = lerp(gateY - 0.4 * o, 3.15, easeInOutCubicLocal(u));
          z = 1.55 + Math.pow(u, 0.8) * 1.55 + Math.sin(ang * 2.0) * 0.22;
          if (u > 0.82) { x = lerp(x, g.x, (u - 0.82) / 0.18); y = lerp(y, 3.12, (u - 0.82) / 0.18); z = lerp(z, 3.1, (u - 0.82) / 0.18); }
        }
        // jitter
        x += Math.sin(k * 9.1 + time * 1.3) * (0.08 + 0.2 * o);
        fPos[p * 3] = x; fPos[p * 3 + 1] = y; fPos[p * 3 + 2] = z;
        const c = k % 3 === 0 ? light : (k % 3 === 1 ? gold : (g.index % 2 ? amber : violet));
        fCol[p * 3] = c.r; fCol[p * 3 + 1] = c.g; fCol[p * 3 + 2] = c.b;
        fSize[p] = active ? (0.75 + 0.65 * Math.sin(k * 3.3 + time * 2.0) ** 2) * (0.7 + 0.5 * o) : 0.001;
        let a = active ? smoothstep(0.0, 0.12, ph) * (1 - smoothstep(0.8, 1.0, ph)) * (0.55 + 0.45 * Math.sin(k + time) ** 2) : 0;
        // particles must pass through opening: scale radius down when gate is narrow
        if (active && ph < 0.45) {
          const allowed = 1.95 * o;
          const dx = x - g.x;
          if (Math.abs(dx) > allowed) { x = g.x + Math.sign(dx) * allowed; fPos[p * 3] = x; }
          if (Math.abs(y - gateY) > allowed && ph < 0.36) a *= 0.15;
        }
        fAlpha[p] = a;
      }
    }
    fGeo.attributes.position.needsUpdate = true;
    fGeo.attributes.aColor.needsUpdate = true;
    fGeo.attributes.aSize.needsUpdate = true;
    fGeo.attributes.aAlpha.needsUpdate = true;
  }
  function easeInOutCubicLocal(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  return { group, gates, courier, update, gateX, gateY, gateZ, courierState: state, flowPts };
}

// ---------------------------------------------------------------------------
// Glass elevator tower
// ---------------------------------------------------------------------------
export function createElevator() {
  const group = new THREE.Group(); group.name = 'elevator';
  const kit = new Kit();
  kit.add(rbox(4.8, 0.6, 4.6, 0.18), MAT.stone, [0, 0.3, 0]);
  kit.add(rbox(4.2, 0.35, 4.0, 0.1), MAT.brass, [0, 0.78, 0]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    kit.add(cyl(0.17, 0.22, 14.2, 10), MAT.brass, [sx * 1.65, 7.9, sz * 1.55]);
    kit.add(sphere(0.23, 10, 8), MAT.gold, [sx * 1.65, 15.15, sz * 1.55]);
  }
  kit.add(rbox(4.1, 0.5, 3.9, 0.16), MAT.copper, [0, 15.3, 0]);
  kit.add(rbox(4.5, 0.2, 4.3, 0.08), MAT.brass, [0, 15.64, 0]);
  kit.add(cone(1.2, 1.7, 4), MAT.brassLight, [0, 16.6, 0], [0, Math.PI / 4, 0]);
  kit.add(sphere(0.24, 10, 8), MAT.gold, [0, 17.62, 0]);
  // glass walls
  const gw = new THREE.Mesh(new THREE.BoxGeometry(3.1, 12.6, 0.08), GLASS.blue); gw.position.set(0, 7.8, 1.55); group.add(gw);
  const gw2 = gw.clone(); gw2.position.z = -1.55; group.add(gw2);
  const gw3 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 12.6, 2.9), GLASS.blue); gw3.position.set(1.65, 7.8, 0); group.add(gw3);
  const gw4 = gw3.clone(); gw4.position.x = -1.65; group.add(gw4);
  // pulley wheel at top
  const pulley = new THREE.Mesh(gearGeometry(12), MAT.gold); pulley.scale.setScalar(0.95); pulley.position.set(0, 14.55, 1.85); group.add(pulley);
  const cable = new THREE.Mesh(cyl(0.035, 0.035, 12.2, 6), MAT.darkSteel); cable.position.set(-0.5, 8.11, 0); group.add(cable);
  const cable2 = cable.clone(); cable2.position.x = 0.5; group.add(cable2);
  group.add(kit.build());
  // platform and cargo
  const plat = new THREE.Group();
  const slab = new THREE.Mesh(rbox(3.0, 0.3, 2.8, 0.1), MAT.brass); plat.add(slab);
  const floor = new THREE.Mesh(rbox(2.7, 0.1, 2.5, 0.04), MAT.ceramicWarm); floor.position.y = 0.2; plat.add(floor);
  const rail = new THREE.Mesh(torus(1.42, 0.06, 6, 26), MAT.gold); rail.rotation.x = Math.PI / 2; rail.position.y = 1.15; plat.add(rail);
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + TAU / 8;
    const p = new THREE.Mesh(cyl(0.045, 0.045, 1.0, 6), MAT.brass); p.position.set(Math.cos(a) * 1.42, 0.7, Math.sin(a) * 1.42); plat.add(p);
  }
  const crate = new THREE.Mesh(rbox(1.4, 1.2, 1.3, 0.16), MAT.wood); crate.position.set(0, 0.85, 0); plat.add(crate);
  const crateBand = new THREE.Mesh(rbox(1.48, 0.18, 1.38, 0.05), MAT.brass); crateBand.position.set(0, 0.9, 0); plat.add(crateBand);
  const cMat = crystalMat(0x8ae8ff, 2.0);
  const cargo = new THREE.Mesh(octa(0.46), cMat); cargo.scale.set(1, 1.4, 1); cargo.position.set(0, 1.95, 0); plat.add(cargo);
  const cglow = makeGlowSprite(0x8ae8ff, 3.2, 0.5); cglow.position.set(0, 1.95, 0); plat.add(cglow);
  plat.traverse(o => { if (o.isMesh) o.castShadow = true; });
  group.add(plat);
  return {
    group, plat, pulley, crate, cargo, cMat, cglow, cable, cable2,
    update(dt, time) {
      const y = 2.2 + (0.5 + 0.5 * Math.sin(time * 0.45)) * 9.3;
      plat.position.set(0, y, 0);
      plat.rotation.y = Math.sin(time * 0.25) * 0.06;
      pulley.rotation.z += dt * 0.8;
      pulley.rotation.x = 0;
      cglow.material.opacity = 0.4 + 0.15 * Math.sin(time * 2.5);
      cMat.emissiveIntensity = 1.6 + 0.6 * Math.sin(time * 2.5);
    },
  };
}
