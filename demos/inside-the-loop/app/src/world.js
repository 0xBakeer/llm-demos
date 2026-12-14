// Inside the Loop — assembling the living miniature world.
import * as THREE from 'three';
import {
  MAT, Kit, rbox, cyl, sphere, torus, octa, cone, makeGlowSprite, makeFloatingTextSprite, makeCanvas, canvasTexture,
  mulberry32, lerp, clamp, damp, smoothstep, TAU, C, LINEAR_CENTER, STATION_ACCENTS,
} from './core.js';
import { createSky, SUN_DIR } from './sky.js';
import { createIsland, scatterVegetation, createWaterfall, createFloatingIslet, createTree } from './island.js';
import { createRobot, createSkyCourier, createBat } from './creatures.js';
import { LoopFactory, LinearFactory } from './factory.js';
import { QuestionStage, STAGE_POS } from './questions.js';

// ---------------------------------------------------------------------------
// Sky couriers & wind-up robot workers
// ---------------------------------------------------------------------------
class AmbientLife {
  constructor() {
    this.robots = [];
    this.couriers = [];
    this.clock = 0;
  }
  addRobot(island, desc) {
    const bot = createRobot({ variant: desc.variant ?? 0, tool: desc.tool ?? 0, scale: desc.scale ?? 1.3 });
    island.group.add(bot.group);
    const r = { bot, island, ...desc, yaw: desc.baseYaw || 0, walk: 0, phase: desc.phase ?? Math.random() * TAU };
    if (desc.kind === 'line') {
      r.mx = (desc.x0 + desc.x1) / 2; r.mz = (desc.z0 + desc.z1) / 2; r.hx = (desc.x1 - desc.x0) / 2; r.hz = (desc.z1 - desc.z0) / 2;
      r.len = Math.hypot(desc.x1 - desc.x0, desc.z1 - desc.z0);
    }
    this.robots.push(r); return r;
  }
  addCourier(island, desc) {
    const c = createSkyCourier({ phase: desc.phase || 0, color: desc.color || 0x9fe6ff, scale: desc.scale ?? 1.35 });
    island.group.add(c.group);
    this.couriers.push({ c, island, ...desc });
    return c;
  }
  update(dt, time) {
    for (const r of this.robots) {
      const bot = r.bot; let x = r.x, z = r.z, vx = 0, vz = 0, walk = 0;
      if (r.kind === 'line') {
        const ph = time * (r.speed || 0.3) + r.phase;
        const s = Math.sin(ph), c = Math.cos(ph);
        x = r.mx + r.hx * s; z = r.mz + r.hz * s;
        vx = r.hx * c; vz = r.hz * c; walk = Math.abs(c) > 0.25 ? 1 : 0;
        if (c < 0) { vx = -vx; vz = -vz; }
        if (Math.hypot(vx, vz) > 1e-4) r.yaw = Math.atan2(vx, vz);
      } else if (r.kind === 'circle') {
        const a = (r.a0 || 0) + time * r.speed;
        x = r.cx + Math.cos(a) * r.r; z = r.cz + Math.sin(a) * r.r;
        const dir = Math.sign(r.speed || 1); vx = -Math.sin(a) * dir; vz = Math.cos(a) * dir;
        r.yaw = Math.atan2(vx, vz); walk = 1;
      } else {
        // idle: face around, occasionally wave / inspect
        r.yaw = (r.baseYaw || 0) + Math.sin(time * 0.45 + r.phase) * 0.32;
        walk = 0;
      }
      const ground = r.island.heightAt(x, z);
      const step = time * 7.5 + r.phase;
      bot.group.position.set(x, ground + Math.abs(Math.sin(step)) * 0.07 * walk + (r.kind === 'idle' ? Math.sin(time * 1.6 + r.phase) * 0.025 : 0), z);
      bot.group.rotation.y = r.yaw;
      // limbs
      bot.legL.rotation.x = Math.sin(step) * 0.62 * walk;
      bot.legR.rotation.x = -Math.sin(step) * 0.62 * walk;
      const wave = r.kind === 'idle' ? Math.sin(time * 3.0 + r.phase) * 0.55 : 0;
      bot.armL.rotation.x = -Math.sin(step) * 0.45 * walk;
      bot.armL.rotation.z = r.kind === 'idle' ? -0.25 - wave * 0.9 : -0.18;
      bot.armR.rotation.x = r.tool === 0 ? -0.55 + Math.sin(time * 2.5 + r.phase) * 0.3 * (r.kind === 'idle' ? 1 : 0.35) : Math.sin(step) * 0.28 * walk * 0.6;
      bot.head.rotation.y = Math.sin(time * 0.8 + r.phase) * 0.32;
      bot.head.rotation.x = Math.sin(time * 1.1 + r.phase * 0.7) * 0.08;
      bot.key.rotation.z += dt * (1.2 + walk * 2.2);
      const pulse = 0.75 + 0.35 * Math.sin(time * 3.2 + r.phase);
      bot.eyeMat.color.setRGB(0.55 * pulse + 0.2, 0.82 * pulse + 0.15, 1.0 * pulse + 0.1);
    }
    for (const q of this.couriers) {
      const c = q.c, dir = q.dir || 1;
      const ang = (q.phase || 0) + time * (q.speed || 0.2) * dir;
      const x = (q.cx || 0) + Math.cos(ang) * q.rx;
      const z = (q.cz || 0) + Math.sin(ang) * q.rz;
      const y = q.cy + Math.sin(time * 0.9 + (q.phase || 0) * 2.0) * (q.bob ?? 1.2) + Math.sin(ang * 2.0) * 0.8;
      const dx = -Math.sin(ang) * q.rx * dir, dz = Math.cos(ang) * q.rz * dir;
      const targetYaw = Math.atan2(dx, dz);
      c.group.position.set(x, y, z);
      c.group.rotation.y = damp(c.group.rotation.y, targetYaw, 4, dt);
      c.group.rotation.z = Math.sin(time * 0.8 + (q.phase || 0)) * 0.16;
      c.group.rotation.x = Math.sin(time * 1.3 + (q.phase || 0) * 1.7) * 0.07;
      const flap = 0.14 + Math.sin(time * 24 + (q.phase || 0) * 3.0) * 0.62;
      c.wingR.rotation.z = flap + 0.12; c.wingL.rotation.z = -flap - 0.12;
      c.wingR.rotation.x = Math.sin(time * 24 + 0.6) * 0.12; c.wingL.rotation.x = c.wingR.rotation.x;
      c.note.rotation.x = Math.sin(time * 2.2 + (q.phase || 0)) * 0.3; c.note.rotation.z = Math.sin(time * 1.7 + (q.phase || 0)) * 0.22;
      c.glow.material.opacity = 0.35 + 0.2 * Math.sin(time * 3.0 + (q.phase || 0));
    }
  }
}

function createLampPost(scale = 1) {
  const g = new THREE.Group();
  const k = new Kit();
  k.add(rbox(0.5, 0.24, 0.5, 0.08), MAT.stone, [0, 0.12, 0]);
  k.add(cyl(0.1, 0.16, 3.5, 10), MAT.bronze, [0, 1.95, 0]);
  k.add(torus(0.16, 0.055, 6, 16), MAT.brass, [0, 0.55, 0], [Math.PI / 2, 0, 0]);
  k.add(cyl(0.3, 0.12, 0.26, 12), MAT.brass, [0, 3.72, 0]);
  k.add(cyl(0.26, 0.3, 0.5, 12, true), MAT.brass, [0, 3.5, 0]);
  k.add(cone(0.44, 0.38, 12), MAT.copper, [0, 4.25, 0]);
  k.add(sphere(0.09, 8, 6), MAT.gold, [0, 4.5, 0]);
  k.build({ parent: g });
  const bulb = new THREE.Mesh(sphere(0.29, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffd995 })); bulb.position.y = 3.58; g.add(bulb);
  const gl = makeGlowSprite(0xffc87a, 3.0, 0.45); gl.position.y = 3.6; g.add(gl);
  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------
// WordFlux — the glowing words of the opening question become pieces of information
// ---------------------------------------------------------------------------
function createWordFlux(scene) {
  const group = new THREE.Group(); group.name = 'wordFlux'; group.visible = false; scene.add(group);
  const target = new THREE.Vector3(-86, 7.9, 25.5);
  const texts = ['A', 'bat', 'is', 'hanging', 'upside', 'down', 'in', 'a', 'cave', 'What', 'kind', 'of', 'bat', 'is', 'it', '?'];
  const rnd = mulberry32(991);
  const items = [];
  // glowing glyph sprites arranged like two drifting lines of the question
  texts.forEach((txt, i) => {
    const isQ = txt === '?';
    const accent = isQ ? 'rgba(255,196,110,0.95)' : (i % 3 === 1 ? 'rgba(150,220,255,0.9)' : 'rgba(255,205,150,0.88)');
    const col = isQ ? '#ffe3a8' : (i % 3 === 1 ? '#dff4ff' : '#fff2dd');
    const fs = txt.length > 5 ? 104 : 128;
    const c = makeCanvas(640, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = accent; ctx.shadowBlur = 32;
      ctx.fillStyle = col;
      ctx.font = `${isQ || txt.length < 4 && i % 2 ? 'italic ' : ''}400 ${fs}px "Iowan Old Style", Palatino, Georgia, serif`;
      ctx.fillText(txt, w / 2, h / 2);
    });
    const tex = canvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const sp = new THREE.Sprite(mat);
    const line = i < 8 ? 0 : 1; const k = i % 8;
    const x = (k - 3.5) * 5.0 + (line ? 2.4 : -1.2) + (rnd() - 0.5) * 1.6;
    const y = 42.6 - line * 4.8 + (rnd() - 0.5) * 1.3;
    const z = 45 + rnd() * 7;
    const start = new THREE.Vector3(x, y, z);
    const c1 = new THREE.Vector3(x - 14 - rnd() * 10, y + 7 + rnd() * 7, z + 8 + rnd() * 4);
    const c2 = new THREE.Vector3(target.x + 22 + rnd() * 10, target.y + 8 + rnd() * 9, target.z + 15 + rnd() * 9);
    const wScale = txt.length > 5 ? 5.6 : 3.0;
    sp.userData.aspect = wScale * 2 / 5.6; sp.renderOrder = 9;
    group.add(sp);
    items.push({ sp, start, c1, c2, delay: (line ? 0.06 : 0.0) + (k / 8) * 0.14 + rnd() * 0.04, dur: 0.56 + rnd() * 0.08, swirl: rnd() * 3.0, baseScale: wScale, aspect: 2.0, glyph: true, seed: rnd() * 10 });
  });
  // smaller pieces of light mingling with the words
  for (let i = 0; i < 72; i++) {
    const col = i % 4 === 0 ? 0xffd27a : (i % 4 === 1 ? 0xb99cff : 0x8fe6ff);
    const mat = new THREE.SpriteMaterial({ map: makeGlowSprite(col, 1, 1).material.map, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const sp = new THREE.Sprite(mat);
    const x = -20 + rnd() * 40, y = 36.5 + rnd() * 8.5, z = 43 + rnd() * 11;
    const start = new THREE.Vector3(x, y, z);
    const c1 = new THREE.Vector3(x - 12 - rnd() * 12, y + 6 + rnd() * 9, z + 8 + rnd() * 5);
    const c2 = new THREE.Vector3(target.x + 18 + rnd() * 14, target.y + 6 + rnd() * 10, target.z + 12 + rnd() * 12);
    const sc = 0.6 + rnd() * 1.25; sp.scale.set(sc, sc, 1);
    group.add(sp);
    items.push({ sp, start, c1, c2, delay: rnd() * 0.30, dur: 0.5 + rnd() * 0.14, swirl: rnd() * 6.0, baseScale: sc, aspect: 1.0, glyph: false, seed: rnd() * 20 });
  }
  const _p = new THREE.Vector3();
  return {
    group, items, active: false,
    update(dt, time, progress, active) {
      group.visible = active;
      if (!active) return;
      for (const it of items) {
        const p = progress;
        const u = (p - it.delay) / it.dur;
        const s = it.start;
        if (u <= 0) {
          it.sp.position.set(s.x + Math.sin(time * 0.7 + it.seed) * 0.35, s.y + Math.sin(time * 1.1 + it.seed * 1.7) * 0.4, s.z + Math.cos(time * 0.6 + it.seed) * 0.25);
          it.sp.material.opacity = smoothstep(0.0, 0.08, p) * (it.glyph ? 0.95 : 0.8);
          if (it.glyph) { const sc = it.baseScale * 0.74; it.sp.scale.set(sc, sc * 0.42, 1); }
          continue;
        }
        const uu = clamp(u, 0, 1);
        const k = uu, mk = 1 - k;
        _p.set(0, 0, 0).addScaledVector(s, mk * mk * mk).addScaledVector(it.c1, 3 * mk * mk * k).addScaledVector(it.c2, 3 * mk * k * k).addScaledVector(target, k * k * k);
        const swirlR = (1 - k) * (it.glyph ? 1.0 : 2.2);
        const ang = k * (it.glyph ? 6.0 : 9.0) + it.swirl + time * 1.2;
        _p.y += Math.cos(ang) * swirlR * (it.glyph ? 0.6 : 1.0); _p.z += Math.sin(ang) * swirlR * 0.8;
        it.sp.position.copy(_p);
        const fadeIn = smoothstep(0.0, 0.08, uu), fadeOut = 1 - smoothstep(0.86, 1.0, uu);
        it.sp.material.opacity = Math.min(fadeIn, fadeOut) * (it.glyph ? 1.0 : 0.9);
        if (it.glyph) {
          const sc = it.baseScale * lerp(0.74, 0.18, smoothstep(0.0, 0.95, uu));
          it.sp.scale.set(sc, sc * 0.42, 1);
        } else { const sc = it.baseScale * (1 - smoothstep(0.4, 1.0, uu) * 0.72); it.sp.scale.set(sc, sc, 1); }
        if (u >= 1) it.sp.material.opacity = 0;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------
export function createWorld(scene, renderer) {
  const world = {};
  const sky = createSky(scene, renderer); world.sky = sky;

  // --- lighting -------------------------------------------------------------
  scene.fog = new THREE.FogExp2(0x92a3c8, 0.00026);
  scene.environmentIntensity = 0.45;
  const hemi = new THREE.HemisphereLight(0xa9c8ff, 0xcf9f7e, 0.76); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd2a0, 3.0);
  sun.position.set(-378, 178, -322); sun.target.position.set(-130, 2, 0); scene.add(sun.target); scene.add(sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.near = 40; sun.shadow.camera.far = 1150;
  sun.shadow.camera.left = -370; sun.shadow.camera.right = 370;
  sun.shadow.camera.top = 270; sun.shadow.camera.bottom = -270;
  sun.shadow.bias = -0.00045; sun.shadow.normalBias = 0.35; sun.shadow.radius = 2.2;
  sun.shadow.camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight(0x93b6ff, 0.8); fill.position.set(170, 120, 300); fill.target.position.set(-80, 4, 0); scene.add(fill.target); scene.add(fill);
  const frontWarm = new THREE.DirectionalLight(0xffdcb5, 0.28); frontWarm.position.set(-40, 80, 260); frontWarm.target.position.set(0, 5, 10); scene.add(frontWarm.target); scene.add(frontWarm);
  world.lights = { hemi, sun, fill, frontWarm };

  // accent point lights (cheap, no shadows)
  const mkPoint = (color, intensity, dist, pos) => { const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(...pos); scene.add(l); return l; };
  world.accentLights = {
    observatory: mkPoint(0x72dbff, 150, 42, [0, 13, -4.5]),
    decoder: mkPoint(0xffcf7a, 120, 34, [93, 11.5, 29]),
    gateway: mkPoint(0x79dcff, 85, 30, [-84, 10, 28]),
    deck: mkPoint(0xffc46a, 95, 32, [0, 12.5, 58]),
    stage: mkPoint(0xffd6a0, 260, 46, [0, 31.4, 57]),
  };

  // --- loop island ------------------------------------------------------------
  const loopIsland = createIsland({
    rx: 114, rz: 74, depth: 52, seed: 3, flat: 0.88, detail: 1,
    palette: { a: 0x829c5f, b: 0x637f56, c: 0xa6a36a, rim: 0x93a064 },
    rocks: { a: 0x9f8572, b: 0x75696f, c: 0xb59476, moss: 0x6f875c },
  });
  loopIsland.group.children.forEach((c, i) => { if (i >= 3 && i <= 5) c.visible = false; }); // keep the circular railway as the one unmistakable ring
  loopIsland.group.position.set(0, 0, 0); scene.add(loopIsland.group); world.loopIsland = loopIsland;

  const allowLoop = (x, z, rho) => {
    if (z > 44.5 && Math.abs(x) < 34) return false;               // courier deck & apron
    if (Math.hypot(x - 53, z - 44) < 8.5) return false;            // elevator
    if (x < -54 && z > 47) return false;                           // waterfall pool
    if (z > 16.5 && z < 34.5 && Math.abs(x) < 108) return false;   // main line, gateway, decoder
    const dr = Math.hypot(x, z + 4.5);
    if (dr < 36.5) return false;                                   // ring + workshops + glass ring
    if (Math.hypot(x + 86, z - 25.5) < 12) return false;
    if (Math.hypot(x - 93, z - 25.5) < 14) return false;
    if (x > 34 && z > 34 && Math.hypot(x - 55, z - 44) < 11) return false;
    return true;
  };
  loopIsland.group.add(scatterVegetation(loopIsland, { count: 112, bushCount: 150, seed: 7, allow: allowLoop }));

  // waterfall, lamps, islets on loop island
  const wfLoop = createWaterfall({ width: 4.6, height: 46, seed: 3, poolOffset: -5.4 });
  wfLoop.group.position.set(-67, 0.05, 59.0); loopIsland.group.add(wfLoop.group); world.wfLoop = wfLoop;
  // second small fall at the back-right for side views
  const wfLoop2 = createWaterfall({ width: 3.0, height: 38, seed: 8, poolOffset: -4.0 });
  wfLoop2.group.position.set(88, 0.05, -47.5); wfLoop2.group.rotation.y = 0.18; wfLoop2.group.scale.setScalar(0.82); loopIsland.group.add(wfLoop2.group);

  const lampAngles = [0.72, 0.95, 2.18, 2.42, 2.88, 3.42, 3.82, 4.25, 4.72, 5.25, 5.72, 6.02];
  for (const a of lampAngles) {
    const x = Math.cos(a) * 114 * 0.762, z = Math.sin(a) * 74 * 0.762;
    if (Math.abs(x) < 33 && z > 0) continue;
    if (Math.abs(z - 25.5) < 6 && Math.abs(x) < 100) continue;
    const lamp = createLampPost(1.08); lamp.position.set(x, loopIsland.heightAt(x, z) + 0.02, z); loopIsland.group.add(lamp);
  }
  // extra lamps flanking the courier deck & gateway
  for (const [lx, lz] of [[-31, 51.5], [31, 51.5], [-92, 34.5], [80.5, 36.5], [-24, 68.5], [24, 68.5]]) {
    const lamp = createLampPost(1.12); lamp.position.set(lx, Math.max(0, loopIsland.heightAt(lx, lz)), lz); loopIsland.group.add(lamp);
  }

  const loopIslets = [];
  const addLoopIslet = (cfg, base, amp = 1.5, speed = 0.32, phase = 0) => {
    const isl = createFloatingIslet(cfg); isl.group.position.set(...base); loopIsland.group.add(isl.group);
    loopIslets.push({ isl, base: new THREE.Vector3(...base), amp, speed, phase });
  };
  addLoopIslet({ rx: 6.4, rz: 4.8, depth: 9, seed: 31, trees: 2, waterfall: true, crystalColor: 0x8fe6ff }, [-142, 21, -38], 1.7, 0.3, 0.4);
  addLoopIslet({ rx: 4.4, rz: 3.4, depth: 7, seed: 32, trees: 1, crystalColor: 0xffcf7a }, [131, 20, -36], 1.4, 0.36, 2.1);
  addLoopIslet({ rx: 7.8, rz: 5.2, depth: 11, seed: 33, trees: 2, crystalColor: 0xb89aff }, [-28, 24, -102], 1.8, 0.27, 4.2);
  addLoopIslet({ rx: 5.0, rz: 3.8, depth: 8, seed: 34, trees: 1, waterfall: true, crystalColor: 0xffcf7a }, [156, 22, 118], 1.5, 0.34, 1.2);
  world.loopIslets = loopIslets;
  world.wfLoop2 = wfLoop2;

  // --- linear island ------------------------------------------------------------
  const linearIsland = createIsland({
    rx: 136, rz: 58, depth: 46, seed: 23, flat: 0.9, detail: 1,
    palette: { a: 0x8a9c62, b: 0x6b8258, c: 0xb0a36a, rim: 0x9a9a68 },
    rocks: { a: 0xa18672, b: 0x776a70, c: 0xb89678, moss: 0x75875d },
  });
  linearIsland.group.children.forEach((c, i) => { if (i >= 3 && i <= 5) c.visible = false; }); // no circular promenade on the straight-line island
  linearIsland.group.position.copy(LINEAR_CENTER); scene.add(linearIsland.group); world.linearIsland = linearIsland;

  const allowLinear = (x, z, rho) => {
    if (Math.abs(z) < 8.8 && x > -133 && x < 135) return false; // station corridor + gateway + terminus
    if (x < -48 && z > 42) return false; // waterfall
    return true;
  };
  linearIsland.group.add(scatterVegetation(linearIsland, {
    count: 66, bushCount: 85, seed: 12, allow: allowLinear,
    palette: [0x5f7f51, 0x7b965b, 0x55724f, 0xa3a261, 0x8d995b, 0xd0a15c],
  }));
  const wfLin = createWaterfall({ width: 3.8, height: 42, seed: 9, poolOffset: -4.8 });
  wfLin.group.position.set(-55, 0.05, 52.6); linearIsland.group.add(wfLin.group); world.wfLin = wfLin;
  for (const a of [0.58, 0.9, 1.15, 2.0, 2.3, 3.85, 4.2, 5.55, 5.85]) {
    const x = Math.cos(a) * 136 * 0.762, z = Math.sin(a) * 58 * 0.762;
    if (Math.abs(z) < 6.2) continue;
    const lamp = createLampPost(1.08); lamp.position.set(x, linearIsland.heightAt(x, z) + 0.02, z); linearIsland.group.add(lamp);
  }
  const linIslets = [];
  const addLinIslet = (cfg, base, amp = 1.4, speed = 0.3, phase = 0) => {
    const isl = createFloatingIslet(cfg); isl.group.position.set(...base); linearIsland.group.add(isl.group);
    linIslets.push({ isl, base: new THREE.Vector3(...base), amp, speed, phase });
  };
  addLinIslet({ rx: 5.4, rz: 4.0, depth: 8, seed: 41, trees: 1, crystalColor: 0x8fe6ff }, [-156, 12, 38], 1.5, 0.33, 1.7);
  addLinIslet({ rx: 4.2, rz: 3.2, depth: 7, seed: 42, trees: 1, crystalColor: 0xffcf7a }, [150, 16, -28], 1.3, 0.29, 3.1);
  addLinIslet({ rx: 6.2, rz: 4.4, depth: 9, seed: 43, trees: 2, waterfall: true, crystalColor: 0xc39bff }, [32, 17, 70], 1.6, 0.31, 0.2);
  world.linIslets = linIslets;

  // --- factories & stage ------------------------------------------------------
  world.loop = new LoopFactory(loopIsland);
  world.linear = new LinearFactory(linearIsland);
  world.questionStage = new QuestionStage(scene);
  world.questionStage.group.visible = false;

  // comparison titles (shown in Chapter 6 only)
  world.compareLabels = [
    makeFloatingTextSprite('A longer factory', { width: 1100, height: 310, fontSize: 112, sub: '48 different workshops', worldWidth: 46, plate: true, depthTest: false, glow: 'rgba(255,196,110,0.4)' }),
    makeFloatingTextSprite('Inkling 2 Mini', { width: 1100, height: 310, fontSize: 112, italic: true, sub: '24 workshops · 48 visits', worldWidth: 46, plate: true, depthTest: false, glow: 'rgba(140,220,255,0.45)' }),
  ];
  world.compareLabels[0].position.set(LINEAR_CENTER.x, 15.5, 47);
  world.compareLabels[1].position.set(0, 19.5, 55);
  world.compareLabels.forEach(s => { s.material.opacity = 0; s.visible = false; s.renderOrder = 12; scene.add(s); });

  // hero flying bat (Chapter 7)
  const heroBat = createBat({ scale: 1.92, membraneColor: 0x8c4f6c, bodyColor: 0x67435e }); heroBat.group.visible = false;
  const heroGlow = makeGlowSprite(0xffd08a, 1.9, 0.28); heroGlow.position.set(0, -0.4, 0); heroBat.group.add(heroGlow); heroBat.glow = heroGlow;
  scene.add(heroBat.group); world.heroBat = heroBat;
  world.wordFlux = createWordFlux(scene);

  // stage / ambient life
  world.questionStage.group.visible = false;
  const life = new AmbientLife();
  // loop robots
  const R = (desc) => life.addRobot(loopIsland, desc);
  R({ kind: 'line', x0: -41, z0: 50.5, x1: -32, z1: 50.5, speed: 0.34, phase: 0.3, tool: 0, variant: 0 });
  R({ kind: 'line', x0: 33, z0: 49.5, x1: 42, z1: 49.5, speed: 0.31, phase: 1.4, tool: 3, variant: 1 });
  R({ kind: 'idle', x: 4.6, z: 31.2, baseYaw: 0.2, tool: 2, variant: 2, phase: 0.4 });
  R({ kind: 'circle', cx: 0, cz: -4.5, r: 14.8, a0: 0.5, speed: 0.055, tool: 0, variant: 3, phase: 1.1 });
  R({ kind: 'idle', x: -78.8, z: 33.8, baseYaw: 0.85, tool: 3, variant: 4, phase: 2.2 });
  R({ kind: 'idle', x: 81.8, z: 35.4, baseYaw: -0.45, tool: 4, variant: 5, phase: 0.8 });
  R({ kind: 'line', x0: -56, z0: 31.8, x1: -48, z1: 31.8, speed: 0.3, phase: 1.2, tool: 1, variant: 5 });
  R({ kind: 'line', x0: 46, z0: 31.4, x1: 54, z1: 31.4, speed: 0.28, phase: 2.1, tool: 2, variant: 0 });
  R({ kind: 'idle', x: 45.6, z: 41.2, baseYaw: 0.65, tool: 2, variant: 2, phase: 1.6 });
  R({ kind: 'line', x0: 66, z0: 48, x1: 77, z1: 48, speed: 0.26, phase: 0.8, tool: 0, variant: 1 });
  R({ kind: 'circle', cx: 0, cz: -4.5, r: 15.6, a0: 3.4, speed: 0.048, tool: 4, variant: 4, phase: 2.8 });
  // linear robots (local coords around 0 on linear island)
  const RL = (desc) => life.addRobot(linearIsland, desc);
  RL({ kind: 'line', x0: -58, z0: 9.8, x1: -46, z1: 9.8, speed: 0.3, phase: 0.2, tool: 0, variant: 0 });
  RL({ kind: 'line', x0: -14, z0: 10.0, x1: -2, z1: 10.0, speed: 0.28, phase: 1.5, tool: 1, variant: 2 });
  RL({ kind: 'line', x0: 34, z0: 9.6, x1: 46, z1: 9.6, speed: 0.31, phase: 2.6, tool: 2, variant: 3 });
  RL({ kind: 'idle', x: 64, z: 11.2, baseYaw: -0.4, tool: 4, variant: 5, phase: 0.9 });
  RL({ kind: 'line', x0: -104, z0: 11.0, x1: -94, z1: 11.0, speed: 0.27, phase: 3.0, tool: 3, variant: 1 });
  RL({ kind: 'idle', x: 82, z: 10.6, baseYaw: 0.3, tool: 0, variant: 4, phase: 1.9 });
  RL({ kind: 'circle', cx: 104, cz: -1.5, r: 13, a0: 1.0, speed: 0.07, tool: 2, variant: 2, phase: 0.5 });
  // sky couriers — loop
  const Cq = (desc) => life.addCourier(loopIsland, desc);
  Cq({ cx: 0, cy: 22, cz: -4, rx: 39, rz: 39, speed: 0.2, dir: 1, phase: 0.2, color: 0x9fe6ff });
  Cq({ cx: 0, cy: 15, cz: 18, rx: 65, rz: 36, speed: 0.15, dir: -1, phase: 2.4, color: 0xffd18a });
  Cq({ cx: -48, cy: 18, cz: 28, rx: 22, rz: 13, speed: 0.27, dir: 1, phase: 1.1, color: 0x9fe6ff });
  Cq({ cx: 52, cy: 24, cz: 2, rx: 25, rz: 30, speed: 0.24, dir: -1, phase: 3.3, color: 0xc4a4ff });
  Cq({ cx: -78, cy: 17, cz: 26, rx: 12, rz: 9, speed: 0.33, dir: 1, phase: 4.2, color: 0xffd18a });
  Cq({ cx: 83, cy: 21, cz: 22, rx: 17, rz: 15, speed: 0.28, dir: -1, phase: 0.9, color: 0x9fe6ff });
  Cq({ cx: 0, cy: 32, cz: -28, rx: 58, rz: 22, speed: 0.13, dir: 1, phase: 5.1, color: 0xffd18a });
  Cq({ cx: 12, cy: 17.5, cz: 47, rx: 36, rz: 8, speed: 0.21, dir: 1, phase: 2.0, color: 0xc4f4ff });
  // sky couriers — linear (local coords centered)
  const CqL = (desc) => life.addCourier(linearIsland, desc);
  CqL({ cx: 0, cy: 16, cz: 0, rx: 98, rz: 24, speed: 0.16, dir: 1, phase: 0.4, color: 0x9fe6ff });
  CqL({ cx: -56, cy: 20, cz: 4, rx: 34, rz: 18, speed: 0.23, dir: -1, phase: 2.0, color: 0xffd18a });
  CqL({ cx: 58, cy: 21, cz: -2, rx: 36, rz: 20, speed: 0.24, dir: 1, phase: 3.7, color: 0xc4a4ff });
  CqL({ cx: 0, cy: 27, cz: -12, rx: 82, rz: 18, speed: 0.12, dir: -1, phase: 1.3, color: 0xffd18a });
  CqL({ cx: 100, cy: 17, cz: 0, rx: 16, rz: 13, speed: 0.3, dir: 1, phase: 4.6, color: 0x9fe6ff });
  world.life = life;

  // badge glows already included in props
  world.update = (dt, time, camera, opts = {}) => {
    sky.update(dt, camera);
    life.update(dt, time);
    // islets bob
    for (const it of loopIslets) {
      it.isl.group.position.y = it.base.y + Math.sin(time * it.speed + it.phase) * it.amp;
      it.isl.group.rotation.y = Math.sin(time * it.speed * 0.4 + it.phase) * 0.12;
      it.isl.glow.material.opacity = 0.3 + 0.1 * Math.sin(time * 2.0 + it.phase);
    }
    for (const it of linIslets) {
      it.isl.group.position.y = it.base.y + Math.sin(time * it.speed + it.phase) * it.amp;
      it.isl.group.rotation.y = Math.sin(time * it.speed * 0.4 + it.phase) * 0.12;
      it.isl.glow.material.opacity = 0.3 + 0.1 * Math.sin(time * 2.0 + it.phase);
    }
  };
  return world;
}
