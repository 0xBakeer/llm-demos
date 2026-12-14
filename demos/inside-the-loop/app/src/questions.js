// Inside the Loop — the floating Question Stage and its miniature meaning-pairs.
import * as THREE from 'three';
import {
  MAT, GLASS, Kit, rbox, box, cyl, torus, sphere, ico, octa, cone, capsule, tube, glassMat,
  crystalMat, makeGlowSprite, makeFloatingTextSprite, makeCanvas, canvasTexture, lerp, damp, clamp, TAU, C,
} from './core.js';
import { createIsland, createTree } from './island.js';
import { createBat, createWoodenBat } from './creatures.js';

export const STAGE_POS = new THREE.Vector3(0, 27.2, 46);

function mesh(geo, mat, p, r, s) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = true;
  if (p) m.position.set(p[0], p[1], p[2]);
  if (r) m.rotation.set(r[0], r[1], r[2]);
  if (s) { if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]); }
  return m;
}
function std(color, rough = 0.6, metal = 0.0, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); }
function glossy(color, rough = 0.28, extra = {}) { return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: extra.metalness ?? 0.05, clearcoat: 0.8, clearcoatRoughness: 0.12, ...extra }); }
function glowMat(color, opacity = 0.7) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); }

// ============================================================================
// Bat pair (Chapter 1 & 7)
// ============================================================================
function buildBatPair() {
  const left = new THREE.Group(), right = new THREE.Group();
  // --- left: living bat hanging from a brass-and-branch perch ---
  const kit = new Kit();
  for (const sx of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 2.1, 0.12, -0.15), new THREE.Vector3(sx * 2.6, 1.7, 0.0),
      new THREE.Vector3(sx * 3.1, 3.7, 0.08), new THREE.Vector3(sx * 2.72, 5.9, 0.12), new THREE.Vector3(sx * 2.08, 7.35, 0.2),
    ]);
    kit.add(tube(c, 0.115, 28, 8), MAT.brass, [0, 0, 0]);
    kit.add(sphere(0.23, 12, 10), MAT.brassLight, [sx * 2.1, 0.3, -0.15]);
  }
  const branch = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.62, 7.28, 0.18), new THREE.Vector3(-1.35, 7.72, 0.46), new THREE.Vector3(0, 7.58, 0.55),
    new THREE.Vector3(1.35, 7.82, 0.48), new THREE.Vector3(2.62, 7.38, 0.18),
  ]);
  kit.add(tube(branch, 0.2, 30, 9), MAT.woodDark, [0, 0, 0]);
  for (const [lx, ly, lz, sc, col] of [[-1.45, 7.98, 0.56, 0.28, MAT.leaf], [1.15, 8.08, 0.58, 0.25, MAT.leaf], [1.95, 7.7, 0.36, 0.2, MAT.ochre], [-2.15, 7.55, 0.3, 0.2, MAT.leaf], [0.35, 7.9, 0.36, 0.18, MAT.leaf]]) {
    kit.add(ico(sc, 1), col, [lx, ly, lz]);
  }
  for (const sx of [-2.18, 2.18]) {
    kit.add(cyl(0.022, 0.022, 0.62, 6), MAT.brass, [sx, 6.91, 0.22]);
    kit.add(sphere(0.2, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffd691 }), [sx, 6.55, 0.22]);
    kit.add(cone(0.27, 0.2, 12), MAT.copper, [sx, 6.86, 0.22]);
  }
  kit.build({ parent: left });
  for (const sx of [-2.18, 2.18]) { const gl = makeGlowSprite(0xffc97d, 1.9, 0.4); gl.position.set(sx, 6.55, 0.26); left.add(gl); }
  const backGlow = makeGlowSprite(0xffcf87, 8.5, 0.2); backGlow.position.set(0, 5.5, -1.6); left.add(backGlow);
  // bat
  const bat = createBat({ scale: 1.82 });
  const barY = 7.58, feetOffset = 0.5 * 1.82, zOff = 0.36 * 1.82;
  bat.group.position.set(-0.06, barY - feetOffset, 0.58 + zOff);
  left.add(bat.group);
  bat.update(0.016, 0, { pose: 0, inverted: 1, flap: false });

  // --- right: wooden baseball bat on a little display stand ---
  const k2 = new Kit();
  k2.add(cyl(1.98, 2.2, 0.42, 34), MAT.ceramic, [0, 0.21, 0]);
  k2.add(cyl(1.66, 1.78, 0.3, 34), MAT.teal, [0, 0.55, 0]);
  k2.add(torus(1.9, 0.085, 8, 42), MAT.brass, [0, 0.44, 0], [Math.PI / 2, 0, 0]);
  k2.add(rbox(2.5, 0.22, 1.9, 0.09), MAT.brass, [0, 1.18, -0.2]);
  for (const sx of [-0.78, 0.78]) {
    k2.add(cyl(0.085, 0.12, 0.72, 8), MAT.brass, [sx, 0.86, -0.2]);
    k2.add(torus(0.2, 0.06, 6, 16, Math.PI), MAT.gold, [sx, 1.3, -0.2]);
  }
  // halo ring behind
  k2.add(torus(2.55, 0.075, 8, 48), MAT.brass, [0, 3.45, -1.05]);
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2; k2.add(octa(0.14), k % 2 ? MAT.gold : MAT.brassLight, [Math.cos(a) * 2.55, 3.45 + Math.sin(a) * 2.55, -1.0]); }
  k2.build({ parent: right });
  const warmSpot = makeGlowSprite(0xffd7a0, 7.5, 0.24); warmSpot.position.set(0, 3.45, -1.35); right.add(warmSpot);
  const wood = createWoodenBat({ scale: 1.98 });
  wood.group.position.set(0.28, 1.42, 0.1); wood.group.rotation.set(0.04, 0.42, 0.3);
  right.add(wood.group);
  wood.woodMat.roughness = 0.3; wood.woodMat.envMapIntensity = 1.0;
  wood.woodMat.emissive = new THREE.Color(0x5a2c10); wood.woodMat.emissiveIntensity = 0.22;
  const woodMats = [wood.woodMat, wood.band.material];
  wood.group.traverse(o => { if (o.isMesh) { o.material.transparent = true; } });
  return { left, right, bat, wood, woodMats, rightGroup: right, leftGroup: left };
}

// ============================================================================
// Mouse pair
// ============================================================================
function buildMousePair() {
  const left = new THREE.Group(), right = new THREE.Group();
  // ---- animal mouse & cheese ----
  const board = mesh(rbox(5.8, 0.24, 4.5, 0.18), MAT.wood, [0, 0.12, 0]); left.add(board);
  const boardRim = mesh(rbox(6.0, 0.1, 4.7, 0.05), MAT.brass, [0, 0.04, 0]); left.add(boardRim);
  const fur = std(0x9c7d67, 0.88), furLight = std(0xd9bda8, 0.9), pink = std(0xeaa3a6, 0.72), dark = glossy(0x1a1218, 0.15), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mouse = new THREE.Group(); mouse.position.set(-1.05, 0, 0); left.add(mouse);
  mouse.add(mesh(sphere(0.86, 28, 20), fur, [0, 0.95, 0], [0, 0, 0], [1.05, 0.9, 1.28]));
  mouse.add(mesh(sphere(0.62, 22, 16), furLight, [0, 0.86, 0.48], [0, 0, 0], [0.92, 0.88, 0.72]));
  // tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.25, 0.55, 0.52), new THREE.Vector3(-0.75, 0.44, 1.05), new THREE.Vector3(-1.15, 0.28, 0.72),
    new THREE.Vector3(-1.0, 0.22, 0.05), new THREE.Vector3(-1.45, 0.2, -0.35),
  ]);
  mouse.add(mesh(tube(tailCurve, 0.07, 26, 8), pink));
  // paws
  for (const [px, pz] of [[-0.42, 0.72], [0.44, 0.72], [-0.5, -0.45], [0.52, -0.45]]) mouse.add(mesh(sphere(0.22, 14, 10), furLight, [px, 0.2, pz], [0, 0, 0], [1, 0.55, 1.35]));
  // head group (nibbles)
  const head = new THREE.Group(); head.position.set(0, 1.28, 0.82); mouse.add(head);
  head.add(mesh(sphere(0.6, 26, 18), fur, [0, 0.05, 0.14], [0, 0, 0], [1.02, 0.94, 1.04]));
  head.add(mesh(sphere(0.34, 20, 14), furLight, [0, -0.1, 0.68], [0, 0, 0], [0.95, 0.78, 1.15]));
  head.add(mesh(sphere(0.12, 14, 10), pink, [0, -0.05, 1.02]));
  for (const sx of [-1, 1]) {
    head.add(mesh(sphere(0.44, 20, 14), fur, [sx * 0.47, 0.55, 0.06], [0, 0, 0], [1, 1, 0.34]));
    head.add(mesh(sphere(0.3, 18, 12), pink, [sx * 0.47, 0.55, 0.13], [0, 0, 0], [1, 1, 0.22]));
    head.add(mesh(sphere(0.095, 16, 12), dark, [sx * 0.25, 0.17, 0.62]));
    head.add(mesh(sphere(0.03, 8, 6), white, [sx * 0.25 - 0.03, 0.21, 0.7]));
    for (let w = 0; w < 3; w++) {
      const wh = mesh(cyl(0.012, 0.012, 0.85, 5), std(0x4b3b33, 0.7), [sx * 0.42, -0.12 + w * 0.08, 0.86], [0, 0, sx * (1.25 + w * 0.18)]);
      wh.rotation.y = sx * (-0.25 + w * 0.15); head.add(wh);
    }
  }
  // tiny teeth
  for (const sx of [-1, 1]) { const tooth = mesh(rbox(0.1, 0.14, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.3 }), [sx * 0.08, -0.27, 0.88]); head.add(tooth); }
  // cheese wedge
  const cheeseShape = new THREE.Shape(); cheeseShape.moveTo(0, 0); cheeseShape.lineTo(2.25, 0.12); cheeseShape.lineTo(0.85, 1.62); cheeseShape.lineTo(0, 1.2); cheeseShape.closePath();
  const cheeseGeo = new THREE.ExtrudeGeometry(cheeseShape, { depth: 1.05, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  const cheeseMat = std(0xf6c548, 0.52, 0.0, { emissive: 0x3d2600, emissiveIntensity: 0.15 });
  const cheese = mesh(cheeseGeo, cheeseMat, [0.45, 0.24, 0.05], [0, -0.35, 0]); left.add(cheese);
  const holeMat = std(0xdca126, 0.7);
  for (const [hx, hy, hr] of [[0.42, 0.55, 0.2], [1.22, 0.42, 0.16], [0.78, 0.95, 0.14], [1.45, 0.22, 0.1]]) {
    left.add(mesh(cyl(hr, hr, 0.08, 18), holeMat, [hx, hy + 0.2, 0.62], [Math.PI / 2, -0.35, 0]));
  }
  left.add(mesh(sphere(0.1, 10, 8), holeMat, [0.95, 1.2, 0.25], [0, 0, 0], [1, 1, 0.4]));
  // crumb sparkles
  const crumbGlow = makeGlowSprite(0xffd27a, 3.2, 0.22); crumbGlow.position.set(1.3, 1.2, 0.8); left.add(crumbGlow);

  // ---- computer mouse ----
  const pad = mesh(rbox(6.2, 0.18, 5.0, 0.55), glossy(0x16334a, 0.5, { metalness: 0.2 }), [0, 0.09, 0]);
  pad.material.transparent = true; pad.material.opacity = 0.95; right.add(pad);
  right.add(mesh(rbox(5.2, 0.03, 4.0, 0.45), glossy(0x1a5560, 0.35, { metalness: 0.3 }), [0, 0.2, 0]));
  const comp = new THREE.Group(); comp.position.set(0, 0.2, 0); right.add(comp);
  const shell = glossy(0xf3eee4, 0.22, { clearcoat: 1 }); shell.transparent = true; shell.opacity = 0.98;
  comp.add(mesh(rbox(1.62, 0.34, 2.3, 0.55), std(0x1b2130, 0.45, 0.4), [0, 0.15, 0]));
  comp.add(mesh(sphere(0.98, 32, 22), shell, [0, 0.66, 0], [0, 0, 0], [0.96, 0.62, 1.32]));
  // buttons
  const btnMat = glossy(0xfffaf0, 0.2, { clearcoat: 1 }); btnMat.transparent = true; btnMat.opacity = 0.99;
  const btnL = mesh(rbox(0.62, 0.14, 1.12, 0.26, 3), btnMat, [-0.36, 0.68, 0.47], [0.25, 0, -0.08]); comp.add(btnL);
  const btnR = mesh(rbox(0.62, 0.14, 1.12, 0.26, 3), btnMat, [0.36, 0.68, 0.47], [0.25, 0, 0.08]); comp.add(btnR);
  comp.add(mesh(rbox(0.06, 0.1, 1.08, 0.02), std(0x39404e, 0.55), [0, 0.71, 0.46], [0.22, 0, 0]));
  // scroll wheel
  const wheel = new THREE.Group(); wheel.position.set(0, 0.95, 0.27); comp.add(wheel);
  const wheelMat = glossy(0x161b26, 0.3, { metalness: 0.4 });
  wheel.add(mesh(cyl(0.17, 0.17, 0.28, 20), wheelMat, [0, 0, 0], [0, 0, Math.PI / 2]));
  const wheelLed = new THREE.Mesh(torus(0.12, 0.028, 6, 20), new THREE.MeshBasicMaterial({ color: 0x7fe8ff })); wheelLed.rotation.y = Math.PI / 2; wheel.add(wheelLed);
  // split base LED glow strips
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x66dcff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const led1 = mesh(rbox(1.9, 0.075, 2.62, 0.62), ledMat, [0, 0.1, 0]); comp.add(led1);
  const led2 = mesh(rbox(1.55, 0.07, 2.25, 0.55), glossy(0x142434, 0.3, { metalness: 0.4 }), [0, 0.17, 0]); comp.add(led2);
  // palm logo gem
  const gemMat = crystalMat(0x79e6ff, 1.8);
  comp.add(mesh(octa(0.16), gemMat, [0, 1.08, -0.35], [0, 0, 0], [1, 0.5, 1.4]));
  const ledHalo = makeGlowSprite(0x5fd8ff, 5.5, 0.35); ledHalo.position.set(0, 0.5, 0.5); comp.add(ledHalo);
  // little click sparks
  const clickRing = new THREE.Mesh(torus(0.4, 0.03, 6, 28), ledMat.clone()); clickRing.rotation.x = Math.PI / 2; clickRing.position.set(0, 0.95, 0.55); comp.add(clickRing);

  return {
    left, right, type: 'mouse',
    update(dt, time) {
      const nib = Math.max(0, Math.sin(time * 2.4)) ** 2;
      head.rotation.x = 0.14 + nib * 0.24; head.position.y = 1.28 - nib * 0.1; mouse.position.y = Math.abs(Math.sin(time * 1.6)) * 0.04;
      mouse.rotation.y = Math.sin(time * 0.5) * 0.06;
      crumbGlow.material.opacity = 0.18 + 0.1 * Math.sin(time * 2.2);
      // computer mouse slides & clicks
      comp.position.x = Math.sin(time * 0.8) * 0.24; comp.rotation.y = Math.cos(time * 0.8) * 0.09;
      wheel.rotation.x += dt * 3.2;
      const click = Math.max(0, Math.sin(time * 1.75)) ** 12;
      btnL.position.y = 0.68 - click * 0.055; btnR.position.y = 0.68 - (Math.max(0, Math.sin(time * 1.75 + 2.0)) ** 12) * 0.05;
      const k = 0.5 + 0.5 * Math.sin(time * 0.7);
      const c1 = new THREE.Color(0x5fd8ff).lerp(new THREE.Color(0xb184ff), k).lerp(new THREE.Color(0xffc45e), Math.max(0, Math.sin(time * 0.7 + 1.4)) * 0.6);
      ledMat.color.copy(c1); wheelLed.material.color.copy(c1).offsetHSL(0.1, 0, 0.1); ledHalo.material.color.copy(c1); gemMat.emissive.copy(c1);
      ledHalo.material.opacity = 0.28 + 0.12 * Math.sin(time * 2.2);
      const ringT = (time * 0.8) % 1; clickRing.scale.setScalar(0.6 + ringT * 2.2); clickRing.material.opacity = (1 - ringT) * 0.5 * (0.4 + 0.6 * Math.abs(Math.sin(time * 1.75)));
    },
  };
}

// ============================================================================
// Bank pair
// ============================================================================
function dollarTexture() {
  const c = makeCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(100, 86, 10, 128, 128, 130);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(0.45, '#f3c25c'); g.addColorStop(1, '#b97c28');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(128, 128, 124, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8a5a1d'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(128, 128, 110, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,190,0.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(128, 128, 96, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#3d2a15'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '168px "Iowan Old Style", Palatino, Georgia, serif'; ctx.fillText('$', 128, 138);
  });
  return canvasTexture(c);
}
function buildBankPair() {
  const left = new THREE.Group(), right = new THREE.Group();
  // ---- river bank ----
  const grassMat = std(0x7f9b58, 0.92);
  left.add(mesh(cyl(4.8, 5.0, 0.52, 40), grassMat, [0, 0.26, 0], [0, 0, 0], [1, 1, 0.84]));
  // river ribbon
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x2e91ba, roughness: 0.08, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.7, transparent: true, opacity: 0.92 });
  const riverGeo = new THREE.PlaneGeometry(2.15, 9.8, 8, 24); riverGeo.rotateX(-Math.PI / 2);
  {
    const p = riverGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); const x = p.getX(i); p.setX(i, x + Math.sin(z * 0.62 + 0.4) * 0.72 + Math.sin(z * 0.3) * 0.3); p.setY(i, 0.44 + 0.025 * Math.sin(z * 2.2 + x * 4.0)); }
    riverGeo.computeVertexNormals();
  }
  const river = mesh(riverGeo, waterMat, [0, 0.02, 0]); left.add(river);
  // banks stones
  const stoneMat = std(0x9f958a, 0.9, 0.02);
  const rnd = (i) => { const s = Math.sin(i * 127.1 + 3.3) * 43758.5; return s - Math.floor(s); };
  for (let i = 0; i < 16; i++) {
    const z = -4.2 + i * 0.56; const cx = Math.sin(z * 0.62 + 0.4) * 0.72 + Math.sin(z * 0.3) * 0.3;
    for (const side of [-1, 1]) {
      const s = 0.25 + rnd(i + side * 5) * 0.26;
      left.add(mesh(ico(s, 1), stoneMat, [cx + side * (1.22 + rnd(i * 3 + side) * 0.25), 0.52, z], [rnd(i) * 3, rnd(i + 2) * 3, 0], [1.2, 0.7, 1]));
    }
  }
  // foam strips moving along the river
  const foams = [];
  for (let i = 0; i < 8; i++) {
    const fm = glowMat(0xd9f3ff, 0.5); const f = mesh(rbox(0.55, 0.03, 0.09, 0.03), fm, [0, 0.51, 0]); left.add(f); foams.push({ m: f, ph: i / 8 });
  }
  // reeds + cattails on right bank
  for (let i = 0; i < 8; i++) {
    const z = -0.2 - i * 0.36 - rnd(i) * 0.2; const x = 1.55 + Math.sin(z * 0.62 + 0.4) * 0.72 + rnd(i + 12) * 0.5;
    const h = 1.5 + rnd(i + 4) * 1.2;
    left.add(mesh(cyl(0.028, 0.04, h, 6), std(0x5c7b4a, 0.85), [x, 0.5 + h / 2, z], [0.08 * (rnd(i) - 0.5), 0, 0.14 * (rnd(i + 1) - 0.5)]));
    if (i % 2 === 0) left.add(mesh(capsule(0.09, 0.38, 4, 8), std(0x7a5234, 0.85), [x + 0.06, 0.5 + h - 0.05, z], [0, 0, 0.1]));
  }
  // tree on left bank
  const tree = createTree({ h: 4.1, tone: 0x6f9157 }); tree.position.set(-3.0, 0.5, -1.4); left.add(tree);
  const tree2 = createTree({ h: 2.4, tone: 0x88a05c, cypress: true }); tree2.position.set(-2.4, 0.5, -2.9); left.add(tree2);
  // little rowing boat
  const boat = new THREE.Group(); boat.position.set(-0.35, 0.56, 2.0); left.add(boat);
  boat.add(mesh(rbox(1.55, 0.32, 0.68, 0.3, 3), MAT.wood, [0, 0.16, 0]));
  boat.add(mesh(rbox(1.2, 0.12, 0.47, 0.18, 3), std(0x4a301d, 0.8), [0, 0.3, 0]));
  boat.add(mesh(cone(0.34, 0.6, 4), MAT.wood, [0.96, 0.16, 0], [0, 0, -Math.PI / 2], [1, 1, 0.52]));
  boat.add(mesh(cyl(0.035, 0.045, 1.9, 6), MAT.woodDark, [-0.25, 0.52, 0.55], [0.2, 0.2, 1.1]));
  boat.add(mesh(rbox(0.44, 0.05, 0.24, 0.03), MAT.woodDark, [0.62, 0.26, 1.18], [0.2, 0.2, 1.1]));
  // sparkle
  const spark = makeGlowSprite(0x9fe6ff, 3.0, 0.28); spark.position.set(0, 0.8, 1.2); left.add(spark);

  // ---- financial bank ----
  const marble = glossy(0xf0e6d6, 0.32, { clearcoat: 0.6 });
  const marbleDark = glossy(0xd9c9b2, 0.4);
  right.add(mesh(rbox(7.2, 0.42, 5.0, 0.2), MAT.stone, [0, 0.21, 0]));
  right.add(mesh(rbox(6.4, 0.36, 4.3, 0.15), marble, [0, 0.56, -0.1]));
  // front steps
  right.add(mesh(rbox(4.8, 0.24, 0.7, 0.08), marble, [0, 0.68, 2.0]));
  right.add(mesh(rbox(4.0, 0.24, 0.55, 0.08), marble, [0, 0.9, 1.72]));
  // cella
  right.add(mesh(rbox(4.7, 3.1, 3.1, 0.14), marble, [0, 2.35, -0.55]));
  right.add(mesh(rbox(4.9, 0.45, 3.3, 0.1), marbleDark, [0, 4.12, -0.55]));
  // columns
  for (const x of [-2.15, -0.72, 0.72, 2.15]) {
    right.add(mesh(cyl(0.3, 0.34, 3.25, 18), marble, [x, 2.55, 1.32]));
    right.add(mesh(rbox(0.9, 0.2, 0.9, 0.07), marble, [x, 0.86, 1.32]));
    right.add(mesh(rbox(0.88, 0.22, 0.88, 0.07), MAT.brass, [x, 4.22, 1.32]));
    right.add(mesh(torus(0.33, 0.055, 6, 16), MAT.gold, [x, 1.15, 1.32], [Math.PI / 2, 0, 0]));
  }
  // vault door
  right.add(mesh(cyl(1.05, 1.05, 0.22, 28), std(0x2a3544, 0.35, 0.8), [0, 2.5, 1.02], [Math.PI / 2, 0, 0]));
  right.add(mesh(torus(1.05, 0.12, 8, 32), MAT.brass, [0, 2.5, 1.14]));
  const vaultWheel = mesh(new THREE.TorusGeometry(0.52, 0.055, 8, 24), MAT.gold, [0, 2.5, 1.2]); right.add(vaultWheel);
  for (let k = 0; k < 3; k++) right.add(mesh(rbox(1.05, 0.055, 0.06, 0.02), MAT.gold, [0, 2.5, 1.2], [0, 0, k * Math.PI / 3]));
  // pediment
  const triShape = new THREE.Shape(); triShape.moveTo(-3.45, 0); triShape.lineTo(3.45, 0); triShape.lineTo(0, 1.65); triShape.closePath();
  const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.85, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 });
  right.add(mesh(triGeo, marble, [0, 4.4, 0.86]));
  right.add(mesh(rbox(7.0, 0.34, 1.02, 0.08), marbleDark, [0, 4.42, 1.28]));
  // roof
  right.add(mesh(rbox(5.2, 0.28, 3.6, 0.1), glossy(0x1d3a5c, 0.35, { metalness: 0.25 }), [0, 5.38, -0.4]));
  right.add(mesh(rbox(5.5, 0.12, 3.9, 0.05), MAT.brass, [0, 5.24, -0.4]));
  // coin stacks
  const goldCoin = MAT.gold;
  const stacks = [];
  for (const [sx, sz, n] of [[-2.85, 1.75, 5], [2.7, 1.85, 4], [3.2, 1.5, 2], [-3.2, 1.35, 2]]) {
    for (let k = 0; k < n; k++) right.add(mesh(cyl(0.3, 0.3, 0.085, 22), goldCoin, [sx + (k % 2) * 0.05, 0.86 + k * 0.095, sz + (k % 2) * -0.04]));
  }
  // emblem coin on the pediment (with $ texture)
  const dollarTex = dollarTexture();
  const coinFaceMat = new THREE.MeshStandardMaterial({ map: dollarTex, roughness: 0.32, metalness: 0.7, emissive: 0x5a3b0a, emissiveIntensity: 0.35 });
  const emblem = new THREE.Group(); emblem.position.set(0, 5.06, 1.9); right.add(emblem);
  emblem.add(mesh(cyl(0.62, 0.62, 0.14, 32), goldCoin, [0, 0, 0], [Math.PI / 2, 0, 0]));
  const cface = mesh(new THREE.CircleGeometry(0.6, 32), coinFaceMat, [0, 0, 0.08]); emblem.add(cface);
  // giant floating coin
  const bigCoin = new THREE.Group(); bigCoin.position.set(0, 7.5, 0.7); right.add(bigCoin);
  const sideMat = goldCoin; const faceMat = new THREE.MeshStandardMaterial({ map: dollarTex, roughness: 0.28, metalness: 0.75, emissive: 0x6a450c, emissiveIntensity: 0.4 });
  bigCoin.add(mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.24, 44, 1, false), [sideMat, faceMat, faceMat], [0, 0, 0]));
  bigCoin.add(mesh(torus(1.25, 0.09, 8, 44), MAT.brassLight, [0, 0, 0], [Math.PI / 2, 0, 0]));
  const bigGlow = makeGlowSprite(0xffd27a, 9, 0.4); bigGlow.position.set(0, 7.5, 0.5); right.add(bigGlow);
  const sparkGold = makeGlowSprite(0xffcf7a, 4.5, 0.35); sparkGold.position.set(-2.4, 2.6, 2.2); right.add(sparkGold);

  return {
    left, right, type: 'bank',
    update(dt, time) {
      // river
      foams.forEach((f, i) => {
        const u = (f.ph + time * 0.16) % 1; const z = -4.6 + u * 9.2;
        const x = Math.sin(z * 0.62 + 0.4) * 0.72 + Math.sin(z * 0.3) * 0.3 + Math.sin(i * 7.3) * 0.45;
        f.m.position.set(x, 0.5, z); f.m.material.opacity = Math.sin(Math.PI * u) * 0.55;
      });
      boat.position.y = 0.56 + Math.sin(time * 1.8 + 0.4) * 0.06; boat.rotation.z = Math.sin(time * 1.3) * 0.06; boat.rotation.y = Math.sin(time * 0.4) * 0.08; boat.position.z = 2.0 + Math.sin(time * 0.45) * 0.22;
      tree.rotation.z = Math.sin(time * 0.8) * 0.025; spark.material.opacity = 0.2 + 0.08 * Math.sin(time * 2.2);
      // bank
      vaultWheel.rotation.z = Math.sin(time * 0.6) * 0.5;
      bigCoin.rotation.y = time * 0.55; bigCoin.position.y = 7.45 + Math.sin(time * 1.2) * 0.22;
      bigGlow.material.opacity = 0.34 + 0.1 * Math.sin(time * 2.4);
      sparkGold.material.opacity = 0.22 + 0.2 * Math.max(0, Math.sin(time * 3.1)); sparkGold.scale.setScalar(3.8 + 1.2 * Math.max(0, Math.sin(time * 3.1)));
      emblem.rotation.y = Math.sin(time * 0.8) * 0.25;
    },
  };
}

// ============================================================================
// Crane pair
// ============================================================================
function buildCranePair() {
  const left = new THREE.Group(), right = new THREE.Group();
  // ---- flying crane bird ----
  // soft cloud nest / ring base
  const cloudMat = std(0xe8edf5, 0.95);
  for (const [cx, cz, s] of [[-2.2, 0.2, 1.2], [0, -0.4, 1.5], [2.4, 0.1, 1.1]]) left.add(mesh(ico(s, 2), cloudMat, [cx, 0.5 + s * 0.3, cz], [0, 0, 0], [1.5, 0.48, 1.0]));
  left.add(mesh(torus(3.4, 0.07, 6, 56), glowMat(0x9fe6ff, 0.55), [0, 0.45, 0], [Math.PI / 2, 0, 0]));
  const bird = new THREE.Group(); bird.position.set(-0.5, 4.9, 0); bird.rotation.y = -0.72; bird.scale.setScalar(1.06); left.add(bird);
  const featherMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 0.8 });
  const whiteMat = glossy(0xf8f5ee, 0.42, { clearcoat: 0.4 });
  const darkMat = std(0x2e313b, 0.6);
  const redMat = glossy(0xd63b32, 0.3, { clearcoat: 0.7 });
  bird.add(mesh(sphere(0.72, 26, 18), whiteMat, [0, 0, 0.1], [0, 0, 0], [0.95, 0.82, 1.6]));
  bird.add(mesh(sphere(0.55, 22, 16), whiteMat, [0, 0.08, 0.9], [0, 0, 0], [0.9, 0.85, 1.1]));
  // tail fan
  const tail = mesh(cone(0.6, 1.45, 6), darkMat, [0, -0.02, -1.36], [-Math.PI / 2 - 0.16, 0, 0], [0.9, 1, 0.22]); bird.add(tail);
  const tail2 = mesh(cone(0.52, 1.25, 6), whiteMat, [0, 0.02, -1.26], [-Math.PI / 2 - 0.1, 0, 0], [0.9, 1, 0.3]); bird.add(tail2);
  // legs trailing
  for (const sx of [-0.22, 0.22]) {
    bird.add(mesh(cyl(0.035, 0.045, 1.5, 6), darkMat, [sx, -0.48, -1.45], [-1.8, 0, 0]));
    bird.add(mesh(cyl(0.028, 0.035, 1.1, 6), darkMat, [sx, -0.96, -2.38], [-1.35, 0, 0]));
    for (let k = -1; k <= 1; k++) bird.add(mesh(cone(0.035, 0.34, 5), darkMat, [sx + k * 0.05, -1.12, -2.86], [-1.2, 0, k * 0.2]));
  }
  // neck (S curve)
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.25, 0.95), new THREE.Vector3(0, 1.1, 1.15), new THREE.Vector3(0, 1.72, 1.38),
    new THREE.Vector3(0, 1.88, 1.78), new THREE.Vector3(0, 1.64, 2.12),
  ]);
  const neck = mesh(tube(neckCurve, 0.18, 30, 10), whiteMat); bird.add(neck);
  const head = new THREE.Group(); head.position.set(0, 1.62, 2.18); bird.add(head);
  head.add(mesh(sphere(0.3, 22, 16), whiteMat, [0, 0, 0], [0, 0, 0], [0.95, 0.9, 1.08]));
  head.add(mesh(sphere(0.15, 16, 10), redMat, [0, 0.23, -0.03], [0, 0, 0], [1, 0.55, 1.35]));
  head.add(mesh(cone(0.095, 1.05, 10), darkMat, [0, -0.02, 0.78], [Math.PI / 2, 0, 0]));
  for (const sx of [-1, 1]) { head.add(mesh(sphere(0.05, 10, 8), darkMat, [sx * 0.2, 0.09, 0.14])); head.add(mesh(sphere(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), [sx * 0.21, 0.11, 0.18])); }

  // wings: fan-shaped with dark tips, vertex coloured
  const wingGeo = (() => {
    const span = 3.55;
    const S = new THREE.Vector2(0, 0.25);
    const F = [new THREE.Vector2(span, 0.72), new THREE.Vector2(span * 0.98, 0.08), new THREE.Vector2(span * 0.78, -0.38), new THREE.Vector2(span * 0.46, -0.52), new THREE.Vector2(0.12, -0.3)];
    const outline = [F[0].clone()];
    for (let k = 0; k < F.length - 1; k++) {
      const a = F[k], b = F[k + 1]; const mid = a.clone().add(b).multiplyScalar(0.5); const ctrl = mid.clone().lerp(S, 0.14);
      for (let i = 1; i <= 6; i++) { const t = i / 6; outline.push(a.clone().multiplyScalar((1 - t) ** 2).add(ctrl.clone().multiplyScalar(2 * (1 - t) * t)).add(b.clone().multiplyScalar(t * t))); }
    }
    const pos = [], col = [], uv = [];
    const push = (p) => { const k = clamp(p.x / span, 0, 1); const tip = clamp((k - 0.68) / 0.3, 0, 1); const c = [lerp(1.0, 0.1, tip), lerp(0.98, 0.11, tip), lerp(0.95, 0.15, tip)]; pos.push(p.x, 0, p.y); col.push(...c); uv.push(k, 0.5); };
    for (let i = 0; i < outline.length - 1; i++) { push(S); push(outline[i + 1]); push(outline[i]); }
    push(S); push(outline[outline.length - 1]); push(new THREE.Vector2(0.04, -0.16));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
  })();
  const wingR = new THREE.Group(), wingL = new THREE.Group();
  wingR.position.set(0.42, 0.22, 0.1); wingR.add(mesh(wingGeo, featherMat)); wingL.position.set(-0.42, 0.22, 0.1); wingL.scale.x = -1; wingL.add(mesh(wingGeo, featherMat));
  // arm bones
  const boneMat = glossy(0xf8f3e8, 0.5);
  const armR = mesh(cyl(0.075, 0.09, 1.12, 8), boneMat, [0.52, 0.02, 0.34], [0, 0, Math.PI / 2 - 0.15]); wingR.add(armR);
  const armL = armR.clone(); wingL.add(armL);
  bird.add(wingR, wingL);
  const birdGlow = makeGlowSprite(0xfff0d6, 8, 0.25); birdGlow.position.set(-0.4, 4.8, -1); left.add(birdGlow);
  // drifting feathers
  const feathers = [];
  for (let i = 0; i < 5; i++) { const f = mesh(rbox(0.34, 0.03, 0.1, 0.04), std(0xf8f4ea, 0.7), [0, 0, 0]); left.add(f); feathers.push({ m: f, ph: i / 5 }); }

  // ---- construction tower crane ----
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.42, metalness: 0.35, envMapIntensity: 1.0 });
  const yellowDark = new THREE.MeshStandardMaterial({ color: 0xc88a1e, roughness: 0.48, metalness: 0.35 });
  const steel = std(0x3a4250, 0.5, 0.55);
  const concrete = std(0xa9a29b, 0.9);
  right.add(mesh(rbox(3.2, 0.55, 3.2, 0.16), concrete, [0, 0.28, 0]));
  right.add(mesh(rbox(2.2, 0.3, 2.2, 0.12), std(0x8b857f, 0.9), [0, 0.68, 0]));
  // tower (lattice)
  const towerH = 9.4, towerBase = 0.8, tw = 0.46;
  const kitT = new Kit();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kitT.add(cyl(0.09, 0.11, towerH, 8), yellow, [sx * tw, towerBase + towerH / 2, sz * tw]);
  const sections = 7;
  for (let s = 0; s < sections; s++) {
    const y0 = towerBase + (s + 0.5) * (towerH / sections);
    for (const face of [0, 1, 2, 3]) {
      // horizontal + diagonals on each face
      const rot = face * Math.PI / 2;
      const place = (lx, ly, len, ang) => {
        const off = 0.0;
        const px = Math.cos(rot) * lx - Math.sin(rot) * (tw + off), pz = Math.sin(rot) * lx + Math.cos(rot) * (tw + off);
        kitT.add(box(len, 0.065, 0.065), yellowDark, [px, ly, pz], [0, rot, ang]);
      };
      const seg = towerH / sections, diag = Math.hypot(seg, tw * 2);
      const cy = towerBase + s * seg + seg / 2;
      const dir = s % 2 ? 1 : -1;
      const px = -Math.sin(rot) * (tw + 0.02), pz = Math.cos(rot) * (tw + 0.02);
      kitT.add(box(tw * 2, 0.065, 0.065), yellow, [px, towerBase + s * seg + 0.02, pz], [0, rot + Math.PI / 2, 0]);
      kitT.add(box(diag, 0.055, 0.055), yellowDark, [px, cy, pz], [0, rot + Math.PI / 2, dir * Math.atan2(seg, tw * 2)]);
    }
  }
  kitT.build({ parent: right });
  // slewing upper works
  const slew = new THREE.Group(); slew.position.set(0, towerBase + towerH, 0); right.add(slew);
  const sk = new Kit();
  sk.add(rbox(1.5, 0.34, 1.5, 0.1), yellowDark, [0, 0.17, 0]);
  // cab
  sk.add(rbox(1.5, 1.35, 1.45, 0.18), yellow, [0.38, 1.1, 0.22]);
  sk.add(rbox(1.12, 0.72, 0.08, 0.08), glossy(0x1b3e58, 0.15, { metalness: 0.35, clearcoat: 1 }), [0.52, 1.28, 0.97]);
  sk.add(rbox(1.4, 0.08, 1.36, 0.06), MAT.brass, [0.38, 1.8, 0.22]);
  // tower peak (cat head)
  sk.add(cyl(0.16, 0.3, 2.6, 8), yellow, [0, 2.85, 0]);
  sk.add(sphere(0.26, 12, 8), yellowDark, [0, 4.2, 0]);
  // jib (horizontal lattice) from x=0.8 to 9.2 at y=0.75
  const jibLen = 8.6, jx0 = 0.7, jy = 0.82;
  sk.add(box(jibLen, 0.12, 0.12), yellow, [jx0 + jibLen / 2, jy, 0.32]);
  sk.add(box(jibLen, 0.12, 0.12), yellow, [jx0 + jibLen / 2, jy, -0.32]);
  sk.add(box(jibLen, 0.1, 0.1), yellowDark, [jx0 + jibLen / 2, jy + 0.95, 0.0]);
  const bays = 11;
  for (let b = 0; b < bays; b++) {
    const x0 = jx0 + (b / bays) * jibLen, x1 = jx0 + ((b + 1) / bays) * jibLen, xm = (x0 + x1) / 2, bw = x1 - x0;
    for (const sz of [-0.32, 0.32]) {
      sk.add(box(Math.hypot(bw, 0.95), 0.055, 0.055), yellow, [xm, jy + 0.48, sz], [0, 0, (b % 2 ? 1 : -1) * Math.atan2(0.95, bw)]);
    }
    sk.add(box(0.07, 0.58, 0.64), yellowDark, [x0, jy + 0.28, 0]);
  }
  // counter-jib
  sk.add(box(2.9, 0.14, 0.58, 0.04), yellow, [-1.85, jy, 0]);
  sk.add(rbox(0.95, 1.05, 1.25, 0.1), concrete, [-2.7, jy + 0.1, 0]);
  sk.add(rbox(0.9, 0.5, 1.15, 0.08), steel, [-2.75, jy + 0.85, 0]);
  // tie bars
  for (const tx of [4.2, 8.9, -2.7]) {
    const p0 = new THREE.Vector3(0, 4.05, 0), p1 = new THREE.Vector3(tx, jy + (tx > 0 ? 0.98 : 0.35), 0);
    const mid = p0.clone().add(p1).multiplyScalar(0.5), len = p0.distanceTo(p1);
    sk.add(cyl(0.035, 0.035, len, 6), steel, [mid.x, mid.y, mid.z], [0, 0, -Math.atan2(p1.y - p0.y, p1.x - p0.x) + Math.PI / 2]);
  }
  // hoist cable drum/small details
  sk.add(cyl(0.3, 0.3, 0.5, 16), MAT.brass, [0.0, 0.72, -0.85], [Math.PI / 2, 0, 0]);
  const slewStatic = sk.build({ parent: slew });
  // warning beacon on peak
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a3c });
  const beacon = mesh(sphere(0.16, 12, 8), beaconMat, [0, 4.55, 0]); slew.add(beacon);
  const beaconGlow = makeGlowSprite(0xff6a42, 3.0, 0.4); beaconGlow.position.set(0, 4.55, 0); slew.add(beaconGlow);
  // trolley + hoist
  const trolley = new THREE.Group(); trolley.position.set(4.0, jy - 0.06, 0); slew.add(trolley);
  trolley.add(mesh(rbox(0.8, 0.28, 0.75, 0.08), yellowDark, [0, -0.02, 0]));
  const cableMat = steel;
  const cable = mesh(cyl(0.028, 0.028, 1, 6), cableMat, [0, -0.5, 0]); trolley.add(cable);
  const hookBlock = new THREE.Group(); trolley.add(hookBlock);
  hookBlock.add(mesh(rbox(0.42, 0.5, 0.3, 0.1), yellow, [0, 0, 0]));
  const hookCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(0, -0.62, 0), new THREE.Vector3(0.18, -0.82, 0), new THREE.Vector3(0.36, -0.66, 0), new THREE.Vector3(0.28, -0.5, 0)]);
  hookBlock.add(mesh(tube(hookCurve, 0.06, 16, 7), steel));
  hookBlock.add(mesh(rbox(1.05, 0.62, 0.82, 0.1), MAT.wood, [0, -1.18, 0]));
  hookBlock.add(mesh(rbox(1.12, 0.11, 0.88, 0.04), MAT.brass, [0, -1.18, 0]));
  for (const sx of [-0.42, 0.42]) hookBlock.add(mesh(cyl(0.028, 0.028, 0.5, 6), steel, [sx, -0.5, 0]));

  return {
    left, right, type: 'crane',
    update(dt, time) {
      // bird flight pose — gentle hovering with strong wing beats
      bird.position.y = 4.9 + Math.sin(time * 1.7) * 0.45; bird.rotation.z = Math.sin(time * 0.9) * 0.06; bird.rotation.y = -0.72 + Math.sin(time * 0.4) * 0.12;
      const flap = Math.sin(time * 2.6) * 0.62;
      wingR.rotation.z = 0.16 + flap + 0.12; wingR.rotation.x = Math.sin(time * 2.6 + 0.6) * 0.1;
      wingL.rotation.z = 0.16 + flap + 0.12; wingL.rotation.x = Math.sin(time * 2.6 + 0.6) * 0.1;
      head.position.y = 1.62 + Math.sin(time * 2.6 + 0.9) * 0.06; head.rotation.x = -0.08 + Math.sin(time * 1.7) * 0.08;
      birdGlow.material.opacity = 0.2 + 0.07 * Math.sin(time * 2.1);
      feathers.forEach((f, i) => {
        const u = (f.ph + time * 0.1) % 1;
        f.m.position.set(-2.6 - u * 2.4 + Math.sin(time + i) * 0.4, 3.5 - u * 2.6 + Math.sin(u * 6 + i) * 0.35, 0.8 + Math.cos(i * 2.1) * 1.1);
        f.m.rotation.set(time * 1.3 + i, time * 0.8, Math.sin(time * 1.7 + i) * 0.9); f.m.scale.setScalar(Math.sin(Math.PI * u) * 0.9 + 0.1);
        f.m.material.opacity = 1; f.m.visible = u > 0.05 && u < 0.95;
      });
      // tower crane
      slew.rotation.y = 0.3 + Math.sin(time * 0.46) * 0.48;
      const tx = 3.0 + 3.5 * (0.5 + 0.5 * Math.sin(time * 0.62 + 1.0));
      trolley.position.x = tx;
      const drop = 3.8 + 2.0 * Math.sin(time * 0.75 + 0.4);
      cable.scale.y = drop; cable.position.y = -drop / 2;
      hookBlock.position.y = -drop;
      hookBlock.rotation.z = Math.sin(time * 1.1) * 0.05;
      const blink = Math.max(0, Math.sin(time * 3.4)) ** 3;
      beaconMat.color.setRGB(1.2 + blink * 1.6, 0.22 + blink * 0.35, 0.12 + blink * 0.1);
      beaconGlow.material.opacity = 0.15 + blink * 0.65; beaconGlow.scale.setScalar(2.4 + blink * 2.2);
    },
  };
}

// ============================================================================
// Ring pair
// ============================================================================
function buildRingPair() {
  const left = new THREE.Group(), right = new THREE.Group();
  // ---- jewellery ring on a velvet cushion ----
  const cushion = glossy(0x5e2a63, 0.75, { clearcoat: 0.25 }); cushion.sheen = 1.0; cushion.sheenColor = new THREE.Color(0xc376d6); cushion.sheenRoughness = 0.6;
  left.add(mesh(rbox(3.5, 1.0, 3.1, 0.62, 4), cushion, [0, 0.5, 0]));
  left.add(mesh(torus(1.46, 0.05, 6, 36), MAT.gold, [0, 1.0, 0], [Math.PI / 2, 0, 0], [1.12, 0.95, 1]));
  for (const [sx, sz] of [[-1.7, 1.45], [1.7, 1.45], [-1.7, -1.45], [1.7, -1.45]]) left.add(mesh(sphere(0.17, 12, 8), MAT.gold, [sx, 0.18, sz]));
  // satin tuft button
  left.add(mesh(rbox(0.9, 0.16, 0.9, 0.3), MAT.brass, [0, 1.0, -0.2], [0, 0, 0], [1, 0.4, 1]));
  const ringGroup = new THREE.Group(); ringGroup.position.set(0, 2.0, 0.1); left.add(ringGroup);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xffd16e, metalness: 1.0, roughness: 0.13, envMapIntensity: 1.6 });
  ringGroup.add(mesh(torus(1.08, 0.21, 14, 56), ringMat, [0, 0, 0]));
  ringGroup.add(mesh(torus(1.08, 0.07, 8, 56), MAT.brassLight, [0, 0, 0.17]));
  // diamond setting
  const gemMat = new THREE.MeshPhysicalMaterial({ color: 0xe8f7ff, roughness: 0.04, metalness: 0.05, emissive: 0x9fdcff, emissiveIntensity: 0.85, clearcoat: 1, envMapIntensity: 2.0, transparent: true, opacity: 0.96 });
  const gem = mesh(octa(0.5), gemMat, [0, 1.33, 0], [0, 0, Math.PI / 4], [1, 1.38, 1]); ringGroup.add(gem);
  ringGroup.add(mesh(cyl(0.16, 0.28, 0.25, 8), ringMat, [0, 1.03, 0]));
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    ringGroup.add(mesh(cone(0.07, 0.48, 6), ringMat, [Math.cos(a) * 0.28, 1.3, Math.sin(a) * 0.12], [Math.sin(a) * 0.19, 0, -Math.cos(a) * 0.3]));
  }
  const gemGlow = makeGlowSprite(0xbfeeff, 4.4, 0.55); gemGlow.position.set(0, 3.35, 0.2); left.add(gemGlow);
  // sparkle star
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const sparkle = new THREE.Group(); sparkle.position.set(0.28, 3.42, 0.45); left.add(sparkle);
  sparkle.add(mesh(rbox(0.06, 1.2, 0.03, 0.02), starMat)); sparkle.add(mesh(rbox(1.2, 0.06, 0.03, 0.02), starMat));
  const smallSparkles = [];
  for (let k = 0; k < 3; k++) { const s = makeGlowSprite(0xd8f4ff, 1.8, 0.7); s.position.set(-1.5 + k * 1.5, 3.7 + (k % 2) * 0.7, 0.4); left.add(s); smallSparkles.push(s); }

  // ---- ringing rotary telephone ----
  const baseMat = glossy(0x1e5d64, 0.24, { metalness: 0.25, clearcoat: 1 });
  const blackMat = glossy(0x181c25, 0.2, { metalness: 0.35, clearcoat: 1 });
  const ivory = glossy(0xf0e7d4, 0.32, { clearcoat: 0.8 });
  right.add(mesh(rbox(3.7, 0.72, 2.8, 0.34, 4), baseMat, [0, 0.42, 0]));
  right.add(mesh(rbox(3.5, 0.18, 2.6, 0.28, 3), MAT.brass, [0, 0.82, 0]));
  right.add(mesh(rbox(2.9, 0.58, 1.9, 0.22, 3), baseMat, [0, 1.08, 0.05]));
  // rotary dial (tilted towards viewer)
  const dial = new THREE.Group(); dial.position.set(0, 1.42, 0.24); dial.rotation.x = 0.38; right.add(dial);
  dial.add(mesh(cyl(0.88, 0.92, 0.14, 36), ivory, [0, 0, 0]));
  dial.add(mesh(torus(0.88, 0.065, 8, 40), MAT.brass, [0, 0.04, 0], [Math.PI / 2, 0, 0]));
  const dialSpin = new THREE.Group(); dial.add(dialSpin);
  dialSpin.add(mesh(cyl(0.7, 0.7, 0.04, 36), glossy(0xfbf6ea, 0.3), [0, 0.085, 0]));
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * TAU + 0.4;
    dialSpin.add(mesh(cyl(0.12, 0.12, 0.05, 16), std(0x1c2029, 0.4), [Math.cos(a) * 0.5, 0.105, Math.sin(a) * 0.5]));
    const num = mesh(rbox(0.09, 0.03, 0.09, 0.02), ivory, [Math.cos(a) * 0.76, 0.105, Math.sin(a) * 0.76]); dialSpin.add(num);
  }
  dialSpin.add(mesh(cyl(0.23, 0.23, 0.06, 24), MAT.brass, [0, 0.11, 0]));
  dialSpin.add(mesh(cyl(0.14, 0.14, 0.08, 24), ivory, [0, 0.13, 0]));
  dial.add(mesh(rbox(0.14, 0.12, 0.3, 0.04), MAT.brass, [0.68, 0.14, 0.36], [0, 0.7, 0]));
  // bells + hammer + handset cradle
  for (const sx of [-1, 1]) {
    const bell = mesh(new THREE.SphereGeometry(0.42, 20, 12, 0, TAU, 0, Math.PI / 2), MAT.brassLight, [sx * 0.98, 1.32, -0.72], [0, 0, 0], [1, 0.82, 1]);
    right.add(bell);
    right.add(mesh(torus(0.43, 0.045, 6, 22), MAT.brass, [sx * 0.98, 1.32, -0.72], [Math.PI / 2, 0, 0]));
    right.add(mesh(cyl(0.1, 0.14, 0.24, 10), MAT.bronze, [sx * 0.98, 1.2, -0.72]));
    right.add(mesh(rbox(0.34, 0.24, 0.34, 0.08), MAT.brass, [sx * 1.12, 1.16, -0.15]));
  }
  const hammer = new THREE.Group(); hammer.position.set(0, 1.62, -0.78); right.add(hammer);
  hammer.add(mesh(cyl(0.035, 0.035, 0.9, 6), MAT.steel, [0, 0, 0], [0, 0, Math.PI / 2]));
  hammer.add(mesh(sphere(0.13, 12, 8), MAT.gold, [0, 0, 0.42]));
  // handset
  const handset = new THREE.Group(); handset.position.set(0, 1.98, -0.12); handset.rotation.x = -0.05; right.add(handset);
  const hsCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.28, 0.0, 0), new THREE.Vector3(-0.92, 0.34, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0.92, 0.34, 0), new THREE.Vector3(1.28, 0.0, 0)]);
  handset.add(mesh(tube(hsCurve, 0.18, 28, 12), blackMat));
  for (const sx of [-1, 1]) {
    handset.add(mesh(cyl(0.4, 0.46, 0.32, 24), blackMat, [sx * 1.32, -0.14, 0]));
    handset.add(mesh(torus(0.42, 0.045, 6, 22), MAT.brass, [sx * 1.32, -0.31, 0], [Math.PI / 2, 0, 0]));
    handset.add(mesh(sphere(0.22, 14, 10), MAT.brassLight, [sx * 1.32, 0.04, 0], [0, 0, 0], [1, 0.6, 1]));
  }
  // coiled cord
  const cordPts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60; const a = t * TAU * 7.5;
    const cx = lerp(1.1, 1.75, t) + Math.cos(a) * 0.14, cy = lerp(1.35, 0.42, t) + Math.sin(t * Math.PI) * 0.2, cz = lerp(0.35, 1.1, t) + Math.sin(a) * 0.14;
    cordPts.push(new THREE.Vector3(cx, cy, cz));
  }
  right.add(mesh(tube(new THREE.CatmullRomCurve3(cordPts), 0.035, 140, 6), blackMat));
  // ringing waves
  const waves = [];
  for (let k = 0; k < 4; k++) {
    const wm = glowMat(0xffd27a, 0.6);
    const w = mesh(torus(1.0, 0.055, 6, 56), wm, [0, 2.35, -0.4], [Math.PI / 2 - 0.35, 0, 0]); right.add(w); waves.push({ m: w, mat: wm, ph: k / 4 });
  }
  const phoneGlow = makeGlowSprite(0xffc86e, 7, 0.25); phoneGlow.position.set(0, 2.2, -0.6); right.add(phoneGlow);

  return {
    left, right, type: 'ring',
    update(dt, time) {
      // ring showcase
      ringGroup.rotation.y = Math.sin(time * 0.75) * 0.5; ringGroup.position.y = 2.0 + Math.sin(time * 1.4) * 0.08;
      const sp = Math.max(0, Math.sin(time * 2.2 + 0.4)) ** 4;
      starMat.opacity = 0.25 + sp * 0.9; sparkle.rotation.z = time * 0.4; sparkle.scale.setScalar(0.7 + sp * 0.8);
      gemMat.emissiveIntensity = 0.7 + sp * 1.4; gemGlow.material.opacity = 0.35 + sp * 0.5; gemGlow.scale.setScalar(3.8 + sp * 2.2);
      smallSparkles.forEach((s, i) => { const q = Math.max(0, Math.sin(time * 2.7 + i * 2.3)) ** 5; s.material.opacity = q * 0.9; s.scale.setScalar(1.0 + q * 1.3); });
      // ringing phone
      const ring = (Math.sin(time * 3.9) > 0.1) ? 1 : 0; // rings in bursts
      const burst = Math.max(0, Math.sin(time * 3.9)) ** 0.6;
      handset.position.x = Math.sin(time * 31) * 0.035 * burst; handset.position.y = 1.98 + Math.abs(Math.sin(time * 29)) * 0.05 * burst; handset.rotation.z = Math.sin(time * 26) * 0.045 * burst;
      hammer.rotation.y = Math.sin(time * 28) * 0.55 * burst;
      dialSpin.rotation.y = Math.sin(time * 0.5) * 0.18 - Math.max(0, Math.sin(time * 0.8)) * 0.9;
      waves.forEach((w, i) => {
        const u = (w.ph + time * 0.55) % 1;
        w.m.position.y = 2.35 + u * 0.5; w.m.scale.set(0.75 + u * 2.4, 0.75 + u * 2.4, 1);
        w.mat.opacity = Math.sin(Math.PI * u) * (0.22 + 0.55 * burst);
        w.m.visible = w.mat.opacity > 0.02;
        w.mat.color.setHex(i % 2 ? 0xffd27a : 0x9fe6ff);
      });
      phoneGlow.material.opacity = 0.14 + 0.25 * burst; phoneGlow.scale.setScalar(5.5 + burst * 2.6);
    },
  };
}

// ============================================================================
// QuestionStage
// ============================================================================
const PAIR_LABELS = {
  bat: ['A living bat', 'A wooden baseball bat'],
  mouse: ['A mouse — the animal', 'A mouse — for a computer'],
  bank: ['A river bank', 'A financial bank'],
  crane: ['A crane — the bird', 'A crane — for building'],
  ring: ['A ring you wear', 'A ringing telephone'],
};

export class QuestionStage {
  constructor(parent) {
    this.group = new THREE.Group(); this.group.name = 'questionStage';
    this.group.position.copy(STAGE_POS); if (parent) parent.add(this.group);
    this.current = 'bat';
    this.anchorX = 21.4;
    // two floating diorama plinths
    this.plinths = {};
    for (const [side, sx, seed] of [['left', -21.4, 11], ['right', 21.4, 19]]) {
      const isl = createIsland({
        rx: 6.45, rz: 5.55, depth: 5.6, seed, detail: 0.6, flat: 1.25,
        palette: { a: 0x8ea368, b: 0x748c60, c: 0xaaa571, rim: 0x999c6c },
        rocks: { a: 0xa99280, b: 0x847880, c: 0xc0a386, moss: 0x73895c },
      });
      isl.group.children.forEach((c, i) => { if (i >= 3) c.visible = false; });
      const holder = new THREE.Group(); holder.position.set(sx, 0, 0); this.group.add(holder);
      holder.add(isl.group);
      // circular display floor
      const k = new Kit();
      k.add(cyl(4.92, 5.23, 0.3, 44), MAT.ceramicWarm, [0, 0.16, 0]);
      k.add(torus(5.06, 0.11, 8, 60), MAT.brass, [0, 0.32, 0], [Math.PI / 2, 0, 0]);
      k.add(cyl(4.68, 4.68, 0.12, 44), MAT.navy, [0, 0.4, 0]);
      k.add(torus(4.05, 0.04, 6, 52), MAT.gold, [0, 0.48, 0], [Math.PI / 2, 0, 0]);
      for (let j = 0; j < 8; j++) {
        const a = j * TAU / 8 + TAU / 16;
        k.add(cyl(0.075, 0.11, 0.7, 8), MAT.brass, [Math.cos(a) * 5.02, 0.7, Math.sin(a) * 5.02]);
        k.add(sphere(0.15, 10, 8), MAT.gold, [Math.cos(a) * 5.02, 1.1, Math.sin(a) * 5.02]);
      }
      k.build({ parent: holder });
      // ornate keel + glowing crystal under the floating plinth
      const kk = new Kit();
      kk.add(torus(2.2, 0.14, 8, 30), MAT.brass, [0, -5.7, 0], [Math.PI / 2, 0, 0]);
      kk.add(cyl(0.55, 0.95, 1.1, 12), MAT.bronze, [0, -6.25, 0]);
      kk.add(cone(0.9, 1.4, 12), MAT.brass, [0, -7.5, 0], [Math.PI, 0, 0]);
      kk.build({ parent: holder });
      const pendMat = crystalMat(side === 'left' ? 0x8fe6ff : 0xffcf7a, 1.9);
      const pend = new THREE.Mesh(octa(0.5), pendMat); pend.scale.set(1, 1.7, 1); pend.position.set(0, -8.65, 0); holder.add(pend);
      const pendGlow = makeGlowSprite(side === 'left' ? 0x8fe6ff : 0xffcf7a, 3.2, 0.35); pendGlow.position.set(0, -8.65, 0); holder.add(pendGlow);
      for (let j = 0; j < 8; j++) {
        const a = j * TAU / 8 + TAU / 16;
        const gl = makeGlowSprite(0xffd08a, 1.5, 0.28); gl.position.set(Math.cos(a) * 5.02, 1.1, Math.sin(a) * 5.02); holder.add(gl);
      }
      const bg = makeGlowSprite(side === 'left' ? 0x8fdcff : 0xffd290, 10, 0.15); bg.position.set(0, 4.6, -3.0); holder.add(bg);
      this.plinths[side] = { holder, island: isl, bg, baseY: 0, phase: side === 'left' ? 0 : 1.6 };
    }
    // pairs
    this.pairs = {
      bat: buildBatPair(), mouse: buildMousePair(), bank: buildBankPair(), crane: buildCranePair(), ring: buildRingPair(),
    };
    for (const [key, p] of Object.entries(this.pairs)) {
      p.left.position.set(0, 0.52, 0); p.right.position.set(0, 0.52, 0);
      this.plinths.left.holder.add(p.left); this.plinths.right.holder.add(p.right);
      p.left.visible = key === this.current; p.right.visible = key === this.current;
    }
    this.labels = [];
    this.pairLabels = PAIR_LABELS;
    this.update(0.016, 0);
  }
  setLabels(type) { this.currentLabels = PAIR_LABELS[type] || PAIR_LABELS.bat; }
  show(type) {
    if (!this.pairs[type]) type = 'bat';
    this.current = type;
    for (const [key, p] of Object.entries(this.pairs)) { const v = key === type; p.left.visible = v; p.right.visible = v; }
    this.setLabels(type);
    this.currentLabels = PAIR_LABELS[type] || PAIR_LABELS.bat;
    if (type === 'bat') { this.setWoodOpacity(1); }
  }
  setWoodOpacity(o) {
    const p = this.pairs.bat;
    p.wood.group.visible = o > 0.015;
    p.wood.woodMat.opacity = o;
    p.wood.band.material.opacity = o;
    p.wood.group.traverse(m => { if (m.isMesh) { m.material.opacity = o; m.material.transparent = true; } });
  }
  update(dt, time, opts = {}) {
    const p = this.pairs[this.current];
    // gentle plinth bob
    this.plinths.left.holder.position.y = -0.22 + Math.sin(time * 0.5) * 0.24;
    this.plinths.right.holder.position.y = -0.22 + Math.sin(time * 0.5 + 1.7) * 0.24;
    if (this.current === 'bat') {
      const bat = p.bat;
      bat.update(dt, time, {
        pose: opts.batPose ?? 0, inverted: opts.batInverted ?? 1, flap: opts.batFlap ?? false, flapSpeed: opts.batFlapSpeed ?? 2.2,
      });
      if (p.wood.group.visible) {
        const ob = opts.woodBob ?? 1;
        p.wood.group.rotation.z = 0.3 + Math.sin(time * 0.6) * 0.025 + (opts.woodTilt || 0);
        p.wood.group.rotation.y = 0.42 + Math.sin(time * 0.4) * 0.08;
        p.wood.group.position.y = 1.42 + Math.sin(time * 0.8 + 0.5) * 0.04 * ob;
      }
    }
    if (p && p.update) p.update(dt, time, opts);
  }
}
