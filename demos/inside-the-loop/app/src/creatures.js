// Inside the Loop — tiny robots, flying couriers, the living bat and the wooden bat.
import * as THREE from 'three';
import {
  MAT, GLASS, Kit, rbox, box, cyl, torus, sphere, ico, octa, cone, capsule, glassMat,
  crystalMat, makeGlowSprite, woodTexture, clamp, lerp, damp, TAU,
} from './core.js';

// ---------------------------------------------------------------------------
// Wind-up robot workers
// ---------------------------------------------------------------------------
export function createRobot({ variant = 0, tool = 0, scale = 1.25 } = {}) {
  const group = new THREE.Group(); group.name = 'robot';
  const bodyMat = [MAT.copper, MAT.brass, MAT.teal, MAT.ceramic, MAT.navy, MAT.ochre][variant % 6];
  const trimMat = variant % 2 ? MAT.brassLight : MAT.gold;

  // torso (merged)
  const kb = new Kit();
  kb.add(rbox(0.84, 0.8, 0.64, 0.27, 3), bodyMat, [0, 1.05, 0]);
  kb.add(torus(0.39, 0.07, 8, 22), trimMat, [0, 1.48, 0], [Math.PI / 2, 0, 0]);
  kb.add(rbox(0.46, 0.34, 0.08, 0.1), MAT.brass, [0, 1.06, 0.3]);
  kb.add(cyl(0.1, 0.1, 0.08, 12), trimMat, [0, 1.06, 0.35], [Math.PI / 2, 0, 0]);
  kb.add(rbox(0.5, 0.42, 0.24, 0.1), MAT.bronze, [0, 1.12, -0.38]);
  kb.add(cyl(0.07, 0.07, 0.2, 8), MAT.bronze, [0, 1.12, -0.54], [Math.PI / 2, 0, 0]);
  kb.add(rbox(0.28, 0.12, 0.3, 0.05), trimMat, [-0.43, 1.35, 0]);
  kb.add(rbox(0.28, 0.12, 0.3, 0.05), trimMat, [0.43, 1.35, 0]);
  kb.add(cyl(0.18, 0.2, 0.16, 14), MAT.bronze, [0, 1.55, 0]);
  const body = kb.build({ parent: group });

  // head
  const head = new THREE.Group(); head.position.set(0, 1.7, 0); group.add(head);
  const kh = new Kit();
  kh.add(sphere(0.36, 22, 16), MAT.ceramic, [0, 0.08, 0], [0, 0, 0], [1.06, 0.95, 0.98]);
  kh.add(rbox(0.5, 0.24, 0.18, 0.09, 3), MAT.navy, [0, 0.09, 0.27]);
  kh.add(cyl(0.028, 0.035, 0.36, 6), MAT.brass, [0, 0.52, 0]);
  kh.add(sphere(0.085, 10, 8), trimMat, [0, 0.73, 0]);
  kh.add(torus(0.19, 0.045, 6, 16), trimMat, [0, 0.39, 0], [Math.PI / 2, 0, 0]);
  kh.add(rbox(0.5, 0.07, 0.1, 0.03), trimMat, [0, 0.33, 0.28]);
  kh.build({ parent: head });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xaef1ff });
  const eyeGeo = sphere(0.066, 12, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.13, 0.1, 0.36); head.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat); eyeR.position.set(0.13, 0.1, 0.36); head.add(eyeR);

  // legs
  const mkLeg = (sx) => {
    const g = new THREE.Group(); g.position.set(sx * 0.24, 0.66, 0);
    const k = new Kit();
    k.add(capsule(0.12, 0.24, 4, 10), MAT.bronze, [0, -0.22, 0]);
    k.add(rbox(0.3, 0.15, 0.42, 0.07, 3), trimMat, [0, -0.54, 0.08]);
    k.build({ parent: g }); group.add(g); return g;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  // arms
  const mkArm = (sx) => {
    const g = new THREE.Group(); g.position.set(sx * 0.52, 1.34, 0);
    const k = new Kit();
    k.add(capsule(0.095, 0.4, 4, 8), MAT.bronze, [sx * 0.08, -0.27, 0]);
    k.add(sphere(0.145, 12, 8), MAT.ceramic, [sx * 0.11, -0.55, 0]);
    k.build({ parent: g }); group.add(g); return g;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  armL.rotation.z = -0.18; armR.rotation.z = 0.18;

  // tool for the right hand
  let toolObj = null;
  if (tool === 0) {
    // broom
    const k = new Kit();
    k.add(cyl(0.03, 0.035, 1.75, 6), MAT.wood, [0, -0.55, 0.45], [-0.55, 0, 0]);
    k.add(rbox(0.42, 0.16, 0.3, 0.08), MAT.ochre, [0, -1.34, 1.05], [-0.55, 0, 0]);
    k.add(rbox(0.46, 0.08, 0.34, 0.04), MAT.brass, [0, -1.22, 0.95], [-0.55, 0, 0]);
    toolObj = k.build({ parent: armR });
  } else if (tool === 1) {
    // wrench
    const k = new Kit();
    k.add(cyl(0.055, 0.07, 0.62, 8), MAT.steel, [0.12, -0.76, 0.2], [-0.3, 0, 0]);
    k.add(torus(0.17, 0.07, 8, 16, Math.PI * 1.45), MAT.steel, [0.12, -1.08, 0.29], [0.3 + Math.PI / 2, 0, 0]);
    toolObj = k.build({ parent: armR });
  } else if (tool === 2) {
    // lantern
    const g = new THREE.Group(); g.position.set(0.14, -0.6, 0.05); armR.add(g);
    const k = new Kit();
    k.add(torus(0.1, 0.03, 6, 14, Math.PI), MAT.brass, [0, -0.02, 0]);
    k.add(cyl(0.12, 0.15, 0.06, 12), MAT.brass, [0, -0.14, 0]);
    k.add(cyl(0.11, 0.11, 0.3, 12, true), GLASS.warm, [0, -0.31, 0]);
    k.add(cyl(0.15, 0.12, 0.06, 12), MAT.brass, [0, -0.48, 0]);
    k.build({ parent: g });
    const bulb = new THREE.Mesh(sphere(0.08, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd489 })); bulb.position.set(0, -0.31, 0); g.add(bulb);
    const gl = makeGlowSprite(0xffc677, 1.4, 0.65); gl.position.set(0, -0.31, 0); g.add(gl);
    toolObj = g;
  } else if (tool === 3) {
    // little pennant
    const k = new Kit();
    k.add(cyl(0.025, 0.03, 1.65, 6), MAT.brass, [0.1, -0.25, 0.05]);
    k.add(rbox(0.5, 0.32, 0.025, 0.02), MAT.crimson, [0.36, 0.28, 0.05]);
    k.add(sphere(0.07, 8, 6), MAT.gold, [0.1, 0.59, 0.05]);
    toolObj = k.build({ parent: armR });
  } else {
    // glowing crystal
    const k = new Kit();
    k.add(cyl(0.04, 0.06, 0.4, 6), MAT.brass, [0.12, -0.76, 0.1]);
    k.build({ parent: armR });
    const c = new THREE.Mesh(octa(0.16), crystalMat(0x8fe6ff, 2.0)); c.position.set(0.12, -0.43, 0.1); armR.add(c);
    const gl = makeGlowSprite(0x86ddff, 1.1, 0.5); gl.position.copy(c.position); armR.add(gl);
    toolObj = c;
  }

  // wind-up key
  const key = new THREE.Group(); key.position.set(0, 1.12, -0.62); group.add(key);
  const ks = new THREE.Mesh(cyl(0.05, 0.05, 0.36, 8), MAT.brass); ks.rotation.x = Math.PI / 2; key.add(ks);
  for (const sy of [-1, 1]) {
    const w = new THREE.Mesh(torus(0.16, 0.045, 6, 14), MAT.gold); w.position.set(sy * 0.18, 0, -0.2); key.add(w);
  }
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  group.scale.setScalar(scale);
  return { group, head, legL, legR, armL, armR, key, eyeMat, toolObj, baseHeadY: 1.7 };
}

// ---------------------------------------------------------------------------
// Flying courier — tiny brass dragonfly carrying a glowing note
// ---------------------------------------------------------------------------
export function createSkyCourier({ phase = 0, color = 0x9fe6ff, scale = 1.25 } = {}) {
  const group = new THREE.Group(); group.name = 'skyCourier';
  const kit = new Kit();
  kit.add(capsule(0.16, 0.55, 4, 10), MAT.copper, [0, 0, 0], [Math.PI / 2, 0, 0]);
  kit.add(sphere(0.19, 16, 12), MAT.ceramic, [0, 0.04, 0.5]);
  kit.add(rbox(0.3, 0.14, 0.2, 0.06), MAT.navy, [0, 0.05, 0.62]);
  kit.add(cone(0.11, 0.72, 10), MAT.brass, [0, 0, -0.64], [-Math.PI / 2, 0, 0]);
  kit.add(torus(0.17, 0.05, 6, 16), MAT.brassLight, [0, 0, 0.24], [Math.PI / 2, 0, 0]);
  kit.add(torus(0.115, 0.04, 6, 14), MAT.gold, [0, 0, -0.2], [Math.PI / 2, 0, 0]);
  kit.add(cyl(0.025, 0.035, 0.25, 6), MAT.brass, [0, 0.2, 0.52]);
  kit.add(sphere(0.06, 8, 6), MAT.gold, [0, 0.34, 0.52]);
  // saddle + note under body
  kit.add(rbox(0.34, 0.12, 0.4, 0.05), MAT.leather || MAT.bronze, [0, -0.16, 0.02]);
  kit.build({ parent: group });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8 });
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(sphere(0.045, 8, 6), eyeMat); e.position.set(sx * 0.08, 0.08, 0.69); group.add(e); }
  // wings (glass, additive)
  const wingMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const mkSide = (sx) => {
    const g = new THREE.Group(); g.position.set(sx * 0.07, 0.14, 0.02);
    const big = new THREE.Mesh(rbox(0.98, 0.028, 0.34, 0.02), wingMat); big.position.set(sx * 0.5, 0, 0.06); big.rotation.y = sx * 0.14; g.add(big);
    const small = new THREE.Mesh(rbox(0.62, 0.028, 0.24, 0.02), wingMat); small.position.set(sx * 0.31, -0.015, -0.28); small.rotation.y = sx * -0.12; g.add(small);
    const spar = new THREE.Mesh(cyl(0.018, 0.026, 0.9, 5), MAT.brass); spar.rotation.z = Math.PI / 2; spar.position.set(sx * 0.46, 0.015, 0.06); g.add(spar);
    group.add(g); return g;
  };
  const wingL = mkSide(-1), wingR = mkSide(1);
  // dangling glowing note
  const note = new THREE.Group(); note.position.set(0, -0.26, 0.0);
  const paper = new THREE.Mesh(rbox(0.38, 0.26, 0.035, 0.02), new THREE.MeshStandardMaterial({ color: 0xffe8b8, emissive: 0xffb955, emissiveIntensity: 0.85, roughness: 0.5 })); note.add(paper);
  const seal = new THREE.Mesh(cyl(0.06, 0.06, 0.04, 10), MAT.crimson); seal.rotation.x = Math.PI / 2; seal.position.z = 0.03; note.add(seal);
  group.add(note);
  const glow = makeGlowSprite(0xffcd7a, 1.7, 0.5); glow.position.set(0, -0.26, 0.05); group.add(glow);
  group.scale.setScalar(scale);
  group.userData = { phase };
  group.traverse(o => { if (o.isMesh && o.material !== wingMat) o.castShadow = true; });
  return { group, wingL, wingR, note, glow, wingMat, eyeMat };
}

// ---------------------------------------------------------------------------
// The living bat
// ---------------------------------------------------------------------------
function buildWingGeometry(span = 1.2) {
  const S = new THREE.Vector2(0, 0.2); // shoulder root in XZ (x outward, z chord)
  const F = [
    new THREE.Vector2(span, 0.3),
    new THREE.Vector2(span * 0.95, -0.2),
    new THREE.Vector2(span * 0.62, -0.66),
    new THREE.Vector2(span * 0.32, -0.58),
    new THREE.Vector2(0.06, -0.26),
  ];
  // build outline: concave scallops between finger tips
  const outline = [];
  outline.push(F[0].clone());
  for (let k = 0; k < F.length - 1; k++) {
    const a = F[k], b = F[k + 1];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const ctrl = mid.clone().lerp(S, 0.36);
    const N = 10;
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const p = a.clone().multiplyScalar((1 - t) * (1 - t)).add(ctrl.clone().multiplyScalar(2 * (1 - t) * t)).add(b.clone().multiplyScalar(t * t));
      outline.push(p);
    }
  }
  // triangles fan around S, plus close via root
  const pos = [], uv = [];
  const pushTri = (p1, p2, p3) => {
    for (const p of [p1, p2, p3]) { pos.push(p.x, 0, p.y); uv.push(p.x / span, (p.y + 0.7) / 1.1); }
  };
  for (let i = 0; i < outline.length - 1; i++) pushTri(S, outline[i + 1], outline[i]);
  // trailing root triangle
  const last = outline[outline.length - 1];
  pushTri(S, last, new THREE.Vector2(0.04, -0.14));
  pushTri(S, new THREE.Vector2(0.04, -0.14), new THREE.Vector2(0.06, 0.26));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return { geo: g, fingers: F, shoulder: S };
}

export function createBat({ scale = 1.45, membraneColor = 0x6e405a, bodyColor = 0x4a3048 } = {}) {
  const group = new THREE.Group(); group.name = 'bat';
  const rig = new THREE.Group(); group.add(rig); // flip upside-down here

  const furMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.86, metalness: 0.0 });
  const furLight = new THREE.MeshStandardMaterial({ color: 0x8a665d, roughness: 0.9 });
  const earMat = new THREE.MeshStandardMaterial({ color: 0x3b2638, roughness: 0.8 });
  const earInner = new THREE.MeshStandardMaterial({ color: 0xc4818b, roughness: 0.7, side: THREE.DoubleSide });
  const membraneMat = new THREE.MeshPhysicalMaterial({
    color: membraneColor, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide,
    transparent: true, opacity: 0.93, clearcoat: 0.4, clearcoatRoughness: 0.4, envMapIntensity: 1.1,
    emissive: new THREE.Color(0x2a1033), emissiveIntensity: 0.35,
  });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xd9b58e, roughness: 0.5, metalness: 0.15 });
  const eyeAmber = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff9a2e, emissiveIntensity: 1.2, roughness: 0.2 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x120a12 });

  // body
  const body = new THREE.Mesh(sphere(0.42, 28, 20), furMat); body.scale.set(0.95, 1.05, 1.45); rig.add(body);
  const chest = new THREE.Mesh(sphere(0.33, 22, 16), furLight); chest.scale.set(0.85, 1.05, 1.0); chest.position.set(0, -0.07, 0.22); rig.add(chest);
  // neck ruff
  const ruff = new THREE.Mesh(torus(0.31, 0.12, 10, 26), furLight); ruff.position.set(0, 0.2, 0.42); ruff.rotation.x = Math.PI / 2 - 0.2; rig.add(ruff);
  // head
  const head = new THREE.Group(); head.position.set(0, 0.3, 0.58); rig.add(head);
  const skull = new THREE.Mesh(sphere(0.31, 26, 18), furMat); skull.scale.set(1.03, 0.95, 0.98); head.add(skull);
  const snout = new THREE.Mesh(sphere(0.16, 18, 12), furLight); snout.scale.set(0.95, 0.72, 1.25); snout.position.set(0, -0.06, 0.26); head.add(snout);
  const nose = new THREE.Mesh(sphere(0.055, 12, 8), new THREE.MeshStandardMaterial({ color: 0x2a1a24, roughness: 0.4 })); nose.position.set(0, -0.03, 0.42); head.add(nose);
  // ears — big, tall, slightly flattened cones with inner ear
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(cone(0.17, 0.58, 14), earMat); ear.position.set(sx * 0.19, 0.43, -0.02); ear.rotation.z = -sx * 0.26; ear.rotation.x = -0.1; ear.scale.set(1, 1, 0.55); head.add(ear);
    const inner = new THREE.Mesh(cone(0.105, 0.4, 12), earInner); inner.position.set(sx * 0.185, 0.4, 0.045); inner.rotation.z = -sx * 0.26; inner.rotation.x = -0.1; inner.scale.set(1, 1, 0.4); head.add(inner);
    const eye = new THREE.Mesh(sphere(0.075, 16, 12), eyeAmber); eye.position.set(sx * 0.155, 0.07, 0.245); head.add(eye);
    const pupil = new THREE.Mesh(sphere(0.04, 12, 8), pupilMat); pupil.position.set(sx * 0.155, 0.07, 0.3); pupil.scale.set(0.72, 1.15, 0.6); head.add(pupil);
    const glint = new THREE.Mesh(sphere(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(sx * 0.135, 0.1, 0.33); head.add(glint);
    // tiny fangs
    const fang = new THREE.Mesh(cone(0.022, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.3 })); fang.position.set(sx * 0.055, -0.15, 0.35); fang.rotation.x = Math.PI; head.add(fang);
  }
  // feet (claws) at the back-bottom for hanging
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(cyl(0.035, 0.045, 0.28, 8), furMat); leg.position.set(sx * 0.16, -0.42, -0.28); leg.rotation.x = 0.5; rig.add(leg);
    for (let k = -1; k <= 1; k++) {
      const claw = new THREE.Mesh(cone(0.028, 0.12, 6), boneMat); claw.position.set(sx * 0.16 + k * 0.05, -0.52, -0.39); claw.rotation.x = 2.3; claw.rotation.z = k * 0.3; rig.add(claw);
    }
  }
  // tail membrane
  const tail = new THREE.Mesh(cyl(0.035, 0.08, 0.55, 8), furMat); tail.position.set(0, -0.12, -0.72); tail.rotation.x = Math.PI / 2 - 0.28; rig.add(tail);

  // wings (one geometry, left wing is mirrored by its parent group's negative X scale)
  const wingSpan = 1.28;
  const { geo: wingGeoR, fingers } = buildWingGeometry(wingSpan);
  const wingGeo = wingGeoR;
  // add vertex colors to membrane (darker near bones / root)
  {
    const geo = wingGeoR;
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), k = clamp(x / wingSpan, 0, 1);
      const shade = 0.55 + 0.45 * k;
      col[i * 3] = shade; col[i * 3 + 1] = shade * 0.9; col[i * 3 + 2] = shade * 1.02;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  membraneMat.vertexColors = true;

  // finger bones as thin curves on the right wing (mirrored for left via group scale)
  const boneParts = [];
  const lines = [fingers[0], fingers[1], fingers[2], fingers[3], fingers[4]];
  for (const f of lines) {
    const mid = f.clone().multiplyScalar(0.52); mid.y += 0.06; // slight arch upward in XZ plane -> y is actually up
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.03, 0.2), new THREE.Vector3(mid.x, 0.09, mid.y * 0 + mid.x * 0 + (mid.y)),
      new THREE.Vector3(f.x, 0.035, f.y),
    ]);
    // correct curve: Vector3 x, y(up), z(chord)
    const c2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.03, 0.2),
      new THREE.Vector3(mid.x, 0.08, (f.y + 0.2) * 0.5 + 0.03),
      new THREE.Vector3(f.x, 0.035, f.y),
    ]);
    const tubeGeo = new THREE.TubeGeometry(c2, 14, 0.024, 6);
    boneParts.push({ geo: tubeGeo });
  }
  const boneGeo = (() => {
    // merge via Kit-like approach
    const arr = boneParts.map(b => b.geo.index ? b.geo.toNonIndexed() : b.geo.clone());
    let total = 0; for (const g of arr) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let o = 0;
    for (const g of arr) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  })();

  const mkwing = (side) => {
    const root = new THREE.Group(); root.position.set(side * 0.27, 0.12, 0.16);
    if (side < 0) root.scale.x = -1.0;
    const mesh = new THREE.Mesh(wingGeoR, membraneMat); mesh.castShadow = true; root.add(mesh);
    const armBone = new THREE.Mesh(cyl(0.04, 0.045, 0.62, 7), boneMat); armBone.rotation.z = Math.PI / 2; armBone.rotation.x = 0.0; armBone.position.set(spanOffset(0.32), 0.035, 0.2 + 0.0); armBone.position.z = 0.2; root.add(armBone);
    const bones = new THREE.Mesh(boneGeo, boneMat); bones.castShadow = true; root.add(bones);
    // thumb claw
    const claw = new THREE.Mesh(cone(0.04, 0.16, 7), boneMat); claw.position.set(spanOffset(0.07), 0.04, 0.3); claw.rotation.x = -1.1; root.add(claw);
    rig.add(root); return root;
  };
  function spanOffset(x) { return x; }
  const wingR = mkwing(1), wingL = mkwing(-1);
  // root.scale.x=-1 on left flips geometry but rotation signs must be mirrored manually.

  rig.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  group.scale.setScalar(scale);

  // Pose / animation
  const api = {
    group, rig, head, wingL, wingR, membraneMat, eyeAmber,
    // pose 0 = folded/hanging, 1 = spread/flying
    pose: 0, flap: 0, orientation: 0, // 0 hanging inverted, 1 upright
    update(dt, time, { pose = 0, flap = false, inverted = 1, flapSpeed = 2.4, glide = 0 } = {}) {
      api.pose = damp(api.pose, pose, 3.4, dt);
      api.orientation = damp(api.orientation, inverted, 3.2, dt);
      const p = api.pose;
      // inverted: 1 = upside down
      rig.rotation.z = api.orientation * Math.PI;
      rig.rotation.x = (1 - p) * 0.08 + Math.sin(time * 1.3) * 0.025 * (1 - p);
      // wing pose blending: folded (rotation.y sweep back + z droop) → open
      const t = time;
      const f = (flap && p > 0.5) ? Math.sin(t * flapSpeed * 2.5) : Math.sin(t * 1.2) * 0.12;
      const openZ = 0.08 + f * (0.62 - glide * 0.25);
      const openY = 0.12 - Math.cos(t * flapSpeed * 2.5) * 0.2 * (flap ? 1 : 0) - glide * 0.1;
      const foldZR = -1.22, foldYR = 1.15;
      // The left wing's parent group has scale.x = -1, so the same local rotations mirror symmetrically.
      const flutter = (1 - p) * Math.sin(t * 2.1 + 0.4) * 0.22;
      wingR.rotation.set(0, lerp(foldYR, openY, p) - flutter * 0.8, lerp(foldZR, openZ, p) + flutter * 0.55, 'YXZ');
      wingL.rotation.set(0, lerp(foldYR, openY, p) - flutter * 0.8, lerp(foldZR, openZ, p) + flutter * 0.55, 'YXZ');
      // body bob
      rig.position.y = Math.sin(t * 2.4) * 0.025;
      head.rotation.x = Math.sin(t * 0.9) * 0.05 + (1 - p) * 0.22;
      head.rotation.y = Math.sin(t * 0.6 + 1.2) * 0.08 * (1 - p);
      api.eyeAmber.emissiveIntensity = 1.0 + 0.45 * Math.sin(t * 2.8) + p * 0.5;
    },
  };
  return api;
}

// ---------------------------------------------------------------------------
// Wooden baseball bat
// ---------------------------------------------------------------------------
export function createWoodenBat({ scale = 0.95 } = {}) {
  const group = new THREE.Group(); group.name = 'woodenBat';
  const tex = woodTexture(7);
  const woodMat = new THREE.MeshPhysicalMaterial({
    map: tex, color: 0xffffff, roughness: 0.34, metalness: 0.0, clearcoat: 0.75, clearcoatRoughness: 0.2, envMapIntensity: 0.8,
  });
  const profile = [
    [0.0, 0.0], [0.15, 0.0], [0.18, 0.045], [0.155, 0.095], [0.105, 0.15],
    [0.102, 0.3], [0.112, 0.55], [0.132, 0.82], [0.19, 1.05], [0.262, 1.26],
    [0.305, 1.48], [0.322, 1.72], [0.326, 1.94], [0.318, 2.13], [0.285, 2.27],
    [0.21, 2.37], [0.11, 2.42], [0.0, 2.43],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const lathe = new THREE.LatheGeometry(profile, 40);
  const bat = new THREE.Mesh(lathe, woodMat); bat.castShadow = true; group.add(bat);
  // brand band + gold pinstripes
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x243653, roughness: 0.35, metalness: 0.3 });
  const band = new THREE.Mesh(cyl(0.325, 0.326, 0.16, 40, true), bandMat); band.position.y = 1.78; group.add(band);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4cf86, metalness: 0.9, roughness: 0.25 });
  for (const y of [1.68, 1.88, 0.2, 0.24]) {
    const ring = new THREE.Mesh(torus(y > 1 ? 0.323 : 0.112, 0.012, 6, 40), goldMat); ring.rotation.x = Math.PI / 2; ring.position.y = y; group.add(ring);
  }
  // little star emblem on band
  const star = new THREE.Mesh(octa(0.05), goldMat); star.scale.set(1, 1, 0.35); star.position.set(0, 1.78, 0.328); group.add(star);
  group.scale.setScalar(scale);
  // pivot at center for spinning
  group.position.y = 0;
  return { group, bat, woodMat, band };
}
