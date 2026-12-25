// scenes.js — procedural builders for the three architectural presets.
// Each scene defines platforms (used both for rendering and for the analytic
// heightAt ground function), static decor, domino chains, and kinetic props.

import { Q } from './math.js';
import { MAT } from './physics.js';

// ---------- helpers ----------
export function makeHeightAt(platforms) {
  return function heightAt(x, z) {
    let h = 0;
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.shape === 'cyl') {
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz < p.r * p.r && p.top > h) h = p.top;
      } else if (p.shape === 'box') {
        const c = Math.cos(p.rotY || 0);
        const s = Math.sin(p.rotY || 0);
        const dx = x - p.x;
        const dz = z - p.z;
        const lx = c * dx - s * dz;
        const lz = s * dx + c * dz;
        if (Math.abs(lx) < p.hx && Math.abs(lz) < p.hz && p.top > h) h = p.top;
      } else if (p.shape === 'ramp') {
        const rx = x - p.x;
        const rz = z - p.z;
        const t = (rx * p.dir[0] + rz * p.dir[1]) / p.length + 0.5;
        const lat = Math.abs(rx * -p.dir[1] + rz * p.dir[0]);
        if (t > 0 && t < 1 && lat < p.width / 2) {
          const rh = p.h0 + (p.h1 - p.h0) * t;
          if (rh > h) h = rh;
        }
      }
    }
    return h;
  };
}

function walkPath(pts, spacing) {
  const out = [];
  if (pts.length < 2) return out;
  const dx0 = pts[1][0] - pts[0][0];
  const dz0 = pts[1][1] - pts[0][1];
  out.push({ x: pts[0][0], z: pts[0][1], yaw: Math.atan2(dx0, dz0) });
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0];
    const az = pts[i - 1][1];
    const dx = pts[i][0] - ax;
    const dz = pts[i][1] - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-9) continue;
    const yaw = Math.atan2(dx, dz);
    let t = 0;
    while (carry + (len - t) >= spacing) {
      const step = spacing - carry;
      t += step;
      out.push({ x: ax + dx * (t / len), z: az + dz * (t / len), yaw });
      carry = 0;
    }
    carry += len - t;
  }
  return out;
}

function spiralPoints(cx, cz, r0, r1, a0, a1, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + (a1 - a0) * t;
    const r = r0 + (r1 - r0) * t;
    pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return pts;
}

function linePoints(x0, z0, x1, z1, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
  }
  return pts;
}

function bezierPoints(p0, p1, p2, p3, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

function defaultMat(i) {
  if (i % 7 === 3) return MAT.GOLD;
  if (i % 13 === 5) return MAT.COBALT;
  if (i % 19 === 7) return MAT.RUBY;
  if (i % 27 === 11) return MAT.EMERALD;
  return MAT.IVORY;
}

function addPath(specs, pts, spacing, matFn) {
  const walk = walkPath(pts, spacing);
  for (let i = 0; i < walk.length; i++) {
    const w = walk[i];
    specs.push({ x: w.x, z: w.z, yaw: w.yaw, mat: matFn ? matFn(i) : defaultMat(i) });
  }
}

function addBox(statics, x, y, z, sx, sy, sz, rotY, mat) {
  statics.push({ geo: 'box', pos: [x, y, z], quat: Q.fromYaw(rotY || 0), scale: [sx, sy, sz], mat });
}

function addCyl(statics, x, y, z, d, h, mat) {
  statics.push({ geo: 'cyl', pos: [x, y, z], quat: Q.ident(), scale: [d, h, d], mat });
}

function platformVisuals(statics, platforms) {
  for (const p of platforms) {
    const bottom = p.bottom || 0;
    const h = p.top - bottom;
    if (h <= 0.001) continue;
    if (p.shape === 'cyl') {
      addCyl(statics, p.x, bottom + h / 2, p.z, p.r * 2, h, p.mat);
      if (p.top > 0.05) addCyl(statics, p.x, p.top + 0.018, p.z, p.r * 2 + 0.08, 0.036, MAT.GOLD);
    } else if (p.shape === 'box') {
      const q = Q.fromYaw(p.rotY || 0);
      statics.push({ geo: 'box', pos: [p.x, bottom + h / 2, p.z], quat: q, scale: [p.hx * 2, h, p.hz * 2], mat: p.mat });
      if (p.top > 0.05) {
        const c = Math.cos(p.rotY || 0);
        const s = Math.sin(p.rotY || 0);
        const edges = [
          [0, p.hz, p.hx * 2 + 0.07, 0.07],
          [0, -p.hz, p.hx * 2 + 0.07, 0.07],
          [p.hx, 0, 0.07, p.hz * 2 + 0.07],
          [-p.hx, 0, 0.07, p.hz * 2 + 0.07],
        ];
        for (const [lx, lz, sx, sz] of edges) {
          const wx = p.x + c * lx + s * lz;
          const wz = p.z - s * lx + c * lz;
          statics.push({ geo: 'box', pos: [wx, p.top + 0.02, wz], quat: q, scale: [sx, 0.04, sz], mat: MAT.GOLD });
        }
      }
    } else if (p.shape === 'ramp') {
      const slope = Math.atan2(p.h1 - p.h0, p.length);
      const yaw = Math.atan2(p.dir[0], p.dir[1]);
      const q = Q.mul(Q.fromYaw(yaw), Q.fromAxisAngle([1, 0, 0], -slope));
      const cy = (p.h0 + p.h1) / 2 - 0.08;
      statics.push({ geo: 'box', pos: [p.x, cy, p.z], quat: q, scale: [p.width, 0.16, p.length], mat: p.mat });
      const perp = [-p.dir[1], p.dir[0]];
      for (const sgn of [1, -1]) {
        statics.push({
          geo: 'box',
          pos: [p.x + perp[0] * sgn * (p.width / 2), cy + 0.13, p.z + perp[1] * sgn * (p.width / 2)],
          quat: q, scale: [0.06, 0.12, p.length], mat: MAT.GOLD,
        });
      }
    }
  }
}

function colonnade(statics, x, z0, count, spacing) {
  const tops = [];
  for (let k = 0; k < count; k++) {
    const z = z0 + k * spacing;
    addBox(statics, x, 0.18, z, 0.85, 0.36, 0.85, 0, MAT.IVORY);
    addCyl(statics, x, 0.36 + 1.5, z, 0.48, 3.0, MAT.IVORY);
    addBox(statics, x, 3.46, z, 0.72, 0.2, 0.72, 0, MAT.GOLD);
    tops.push({ z, top: 3.56 });
  }
  for (let k = 0; k < count - 1; k++) {
    const za = tops[k].z;
    const zb = tops[k + 1].z;
    const zmid = (za + zb) / 2;
    const r = (zb - za) / 2;
    const topY = Math.min(tops[k].top, tops[k + 1].top);
    const N = 9;
    for (let i = 0; i < N; i++) {
      const a = (Math.PI * i) / (N - 1);
      const y = topY + Math.sin(a) * r;
      const z = zmid + Math.cos(a) * r;
      const q = Q.fromAxisAngle([1, 0, 0], -(a + Math.PI / 2));
      statics.push({ geo: 'box', pos: [x, y, z], quat: q, scale: [0.5, 0.26, ((Math.PI * r) / (N - 1)) * 1.25], mat: MAT.IVORY });
    }
  }
  const zc = (tops[0].z + tops[tops.length - 1].z) / 2;
  const len = tops[tops.length - 1].z - tops[0].z + spacing;
  const topY = tops[0].top;
  const r = spacing / 2;
  addBox(statics, x, topY + r + 0.2, zc, 0.95, 0.4, len, 0, MAT.IVORY);
  addBox(statics, x, topY + r + 0.44, zc, 1.05, 0.08, len, 0, MAT.GOLD);
}

// Frame straddling a path with a swinging pendulum gate. Returns pendulum def.
function pendulumFrame(statics, heightAt, cx, cz, dirX, dirZ, span, clearH, pathTopY, angle0) {
  const dl = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / dl;
  const dz = dirZ / dl;
  const px = -dz;
  const pz = dx;
  const topY = pathTopY + clearH;
  for (const sgn of [1, -1]) {
    const colx = cx + px * sgn * span;
    const colz = cz + pz * sgn * span;
    const baseY = heightAt(colx, colz);
    addBox(statics, colx, baseY + 0.13, colz, 0.5, 0.26, 0.5, 0, MAT.GOLD);
    addCyl(statics, colx, (baseY + topY) / 2, colz, 0.22, Math.max(0.2, topY - baseY), MAT.GOLD);
  }
  const beamYaw = Math.atan2(px, pz);
  addBox(statics, cx, topY + 0.1, cz, 0.3, 0.2, span * 2 + 0.6, beamYaw, MAT.GOLD);
  const anchorY = topY - 0.05;
  const bobY = pathTopY + 0.75;
  return {
    anchor: [cx, anchorY, cz],
    length: Math.max(0.8, anchorY - bobY),
    dir: [dx, 0, dz],
    angle0,
    bobR: 0.26,
    mat: MAT.STEEL,
  };
}

// ---------- preset 1: Grand Spiral Cathedral ----------
function buildSpiral(spacing) {
  const platforms = [];
  const statics = [];
  const dominoSpecs = [];
  const pendulums = [];

  platforms.push({ shape: 'cyl', x: 0, z: 0, r: 5.5, top: 0.9, mat: MAT.OBSIDIAN });
  platforms.push({ shape: 'cyl', x: 0, z: 0, r: 8.0, top: 0.62, mat: MAT.OBSIDIAN });
  platforms.push({ shape: 'cyl', x: 0, z: 0, r: 10.5, top: 0.36, mat: MAT.OBSIDIAN });
  platforms.push({ shape: 'cyl', x: 0, z: 0, r: 13.0, top: 0.14, mat: MAT.OBSIDIAN });
  for (let k = 0; k < 8; k++) {
    platforms.push({ shape: 'box', x: 0, z: 6.2 + k * 1.05, hx: 2.0, hz: 0.55, top: 0.9 - (k + 1) * 0.105, rotY: 0, mat: MAT.OBSIDIAN });
  }
  platforms.push({ shape: 'ramp', x: 0, z: 15.5, dir: [0, 1], length: 1.2, width: 2.6, h0: 0, h1: 0.54, mat: MAT.OBSIDIAN });
  platforms.push({ shape: 'cyl', x: 0, z: 24.3, r: 2.9, top: 0.5, mat: MAT.OBSIDIAN });
  const heightAt = makeHeightAt(platforms);

  colonnade(statics, -15.5, -8, 8, 3.14);
  colonnade(statics, 15.5, -8, 8, 3.14);

  pendulums.push(pendulumFrame(statics, heightAt, 0, 8.5, 0, 1, 2.6, 3.2, heightAt(0, 8.5), 0.13));
  pendulums.push(pendulumFrame(statics, heightAt, 0, 11.5, 0, 1, 2.6, 3.2, heightAt(0, 11.5), -0.11));

  addBox(statics, 0, 0.24, 18.9, 0.7, 0.48, 0.7, 0, MAT.GOLD);
  addBox(statics, 0, 0.49, 18.9, 0.3, 0.14, 1.7, 0, MAT.GOLD);

  const spiral = spiralPoints(0, 0, 1.0, 4.6, -Math.PI / 2, -Math.PI / 2 + 2.25 * 2 * Math.PI, 170);
  const sc = bezierPoints([4.6, 0], [4.6, 3.0], [0.9, 4.6], [0.9, 6.2], 40);
  const stair = linePoints(0.9, 6.2, 0.9, 14.0, 40);
  const cross = bezierPoints([0.9, 14.0], [0.9, 14.9], [1.23, 15.5], [2.42, 15.31], 24);
  const outer = spiralPoints(0, 0, 15.5, 19.5, 0.45 * Math.PI, 0.45 * Math.PI - 1.15 * Math.PI, 150);
  const mainPath = [...spiral, ...sc.slice(1), ...stair.slice(1), ...cross.slice(1), ...outer.slice(1)];
  addPath(dominoSpecs, mainPath, spacing);

  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    dominoSpecs.push({
      x: Math.cos(a) * 2.1,
      z: 24.3 + Math.sin(a) * 2.1,
      yaw: Math.atan2(Math.cos(a), Math.sin(a)),
      mat: k % 2 === 0 ? MAT.GOLD : MAT.IVORY,
    });
  }

  platformVisuals(statics, platforms);
  return {
    id: 'spiral',
    name: 'Grand Spiral Cathedral',
    platforms, statics, dominoSpecs, pendulums,
    spheres: [{ pos: [0, 0.76, 21.0], vel: [0, 0, 0], radius: 0.22, respawn: true }],
    levers: [{
      pos: [0, 0.48, 18.9], dir: [0, 1], length: 5.0, width: 2.0, thick: 0.12, mass: 3,
      maxAngle: 0.22, springK: 160, springRest: -0.04, counterWeight: { t: -2.3, mass: 2.2826 },
      launchVY: 2.2, launchVF: 3.4,
    }],
    pillars: [],
    initiators: [[0, -1.0]],
    marble: { pos: [-0.7, 1.19, 5.2], vel: [0, 0, 4.5], radius: 0.22, mass: 4 },
    burstZones: [{ x: 0, z: 24.3, r: 2.6, impulse: 6.5 }],
    arenaCenter: [0, 6],
    mandala: { center: [0, 0], radius: 5.2 },
    camera: { target: [0, 1.2, 8], dist: 32, yaw: 0.6, pitch: 0.36 },
    heightAt,
  };
}

// ---------- preset 2: Twin Helical Bridges ----------
function buildHelix(spacing) {
  const platforms = [];
  const statics = [];
  const dominoSpecs = [];
  const pendulums = [];
  const initiators = [];

  function bridge(cx, cz, r, a0, a1, peakH, gapA, matFn) {
    const n = 220;
    const hAt = (a) => {
      const u = (a - a0) / (a1 - a0);
      const s = Math.cos((u - 0.5) * Math.PI);
      return 0.5 + peakH * s * s;
    };
    const gapHalf = 0.06 * Math.PI;
    const inGap = (a) => Math.abs(a - gapA) < gapHalf;
    // domino run: the wave travels a0 -> gap; the deck ends at the chute
    const runPts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      if (a > gapA - gapHalf) break;
      runPts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
    addPath(dominoSpecs, runPts, spacing, matFn);
    // deck segments up to just past the gap
    const segEvery = 4;
    for (let i = 0; i < n; i += segEvery) {
      const aA = a0 + ((a1 - a0) * i) / n;
      if (aA > gapA + gapHalf) break;
      const aB = a0 + ((a1 - a0) * Math.min(i + segEvery, n)) / n;
      const am = (aA + aB) / 2;
      if (inGap(am)) continue;
      const xA = cx + r * Math.cos(aA);
      const zA = cz + r * Math.sin(aA);
      const xB = cx + r * Math.cos(aB);
      const zB = cz + r * Math.sin(aB);
      const mx = (xA + xB) / 2;
      const mz = (zA + zB) / 2;
      const dx = xB - xA;
      const dz = zB - zA;
      const len = Math.hypot(dx, dz) || 0.01;
      const yaw = Math.atan2(dx, dz);
      const top = hAt(am);
      platforms.push({ shape: 'box', x: mx, z: mz, hx: 0.9, hz: len / 2 + 0.09, top, bottom: top - 0.26, rotY: yaw, mat: MAT.OBSIDIAN });
      if ((i / segEvery) % 2 === 0) {
        const sx = dz / len;
        const sz = -dx / len;
        for (const sgn of [1, -1]) {
          addBox(statics, mx + sx * sgn * 0.86, top + 0.26, mz + sz * sgn * 0.86, 0.07, 0.52, 0.07, yaw, MAT.GOLD);
          statics.push({
            geo: 'box', pos: [mx + sx * sgn * 0.86, top + 0.5, mz + sz * sgn * 0.86],
            quat: Q.fromYaw(yaw), scale: [0.05, 0.06, len + 0.06], mat: MAT.GOLD,
          });
        }
      }
      if ((i / segEvery) % 4 === 0 && top - 0.26 > 0.4) {
        addCyl(statics, mx, (top - 0.26) / 2, mz, 0.18, top - 0.26, MAT.OBSIDIAN);
      }
    }
    // vertical cascade chute at the gap
    const gx = cx + r * Math.cos(gapA);
    const gz = cz + r * Math.sin(gapA);
    const deckH = hAt(gapA);
    const catchTop = Math.max(0.9, deckH - 1.4);
    platforms.push({ shape: 'box', x: gx, z: gz, hx: 1.7, hz: 1.7, top: catchTop, bottom: catchTop - 0.22, rotY: 0, mat: MAT.OBSIDIAN });
    const wallH = Math.max(0.3, deckH - catchTop);
    const walls = [[1.7, 0, 0.08, 3.4], [-1.7, 0, 0.08, 3.4], [0, 1.7, 3.4, 0.08], [0, -1.7, 3.4, 0.08]];
    for (const [ox, oz, sx, sz] of walls) {
      statics.push({
        geo: 'box', pos: [gx + ox, catchTop + wallH / 2, gz + oz], quat: Q.ident(),
        scale: [sx, wallH, sz], mat: MAT.RUBY, glass: true,
      });
    }
    const dl = Math.hypot(gx, gz) || 1;
    const dirx = -gx / dl;
    const dirz = -gz / dl;
    addPath(dominoSpecs, [[gx + dirx * 0.2, gz + dirz * 0.2], [gx + dirx * 1.5, gz + dirz * 1.5]], spacing, matFn);
    addPath(dominoSpecs, [
      [gx + dirx * 2.3, gz + dirz * 2.3],
      [gx + dirx * (dl - 2.6), gz + dirz * (dl - 2.6)],
    ], spacing, matFn);
  }

  const matA = (i) => (i % 9 === 4 ? MAT.GOLD : i % 15 === 7 ? MAT.COBALT : MAT.IVORY);
  const matB = (i) => (i % 9 === 4 ? MAT.GOLD : i % 15 === 7 ? MAT.RUBY : i % 21 === 11 ? MAT.EMERALD : MAT.IVORY);

  bridge(-7, 0, 8, -0.8 * Math.PI, 0.8 * Math.PI, 3.3, 0.5 * Math.PI, matA);
  bridge(9.5, 8, 8, 0.2 * Math.PI, 1.8 * Math.PI, 2.9, 1.5 * Math.PI, matB);

  // approach platforms + initiators at bridge starts
  function approach(sx, sz, dirx, dirz, initPoint) {
    const yaw = Math.atan2(dirx, dirz);
    const cx = sx - dirx * 1.2;
    const cz = sz - dirz * 1.2;
    platforms.push({ shape: 'box', x: cx, z: cz, hx: 0.9, hz: 1.35, top: 0.5, bottom: 0.24, rotY: yaw, mat: MAT.OBSIDIAN });
    addPath(dominoSpecs, [[sx - dirx * 2.3, sz - dirz * 2.3], [sx, sz]], spacing);
    initiators.push(initPoint);
  }
  approach(-13.47, -4.70, 0.588, -0.809, [-14.88, -2.76]);
  approach(15.97, 12.70, -0.588, 0.809, [17.38, 10.76]);

  // lower tier runs, each with its own initiator
  function lowerRun(x0, z0, x1, z1) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 0.01;
    const yaw = Math.atan2(dx, dz);
    platforms.push({ shape: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: 0.9, hz: len / 2, top: 0.9, bottom: 0.62, rotY: yaw, mat: MAT.OBSIDIAN });
    addCyl(statics, x0, 0.31, z0, 0.2, 0.62, MAT.OBSIDIAN);
    addCyl(statics, x1, 0.31, z1, 0.2, 0.62, MAT.OBSIDIAN);
    addPath(dominoSpecs, [[x0 + (dx / len) * 0.4, z0 + (dz / len) * 0.4], [x1, z1]], spacing);
    const dl = Math.hypot(x1, z1) || 1;
    const dirx = -x1 / dl;
    const dirz = -z1 / dl;
    addPath(dominoSpecs, [
      [x1 + dirx * 0.4, z1 + dirz * 0.4],
      [x1 + dirx * (dl - 2.6), z1 + dirz * (dl - 2.6)],
    ], spacing);
    initiators.push([x0, z0]);
  }
  lowerRun(-13.47, 4.70, -4.5, 1.6);
  lowerRun(15.97, 3.30, 4.5, 0.8);
  lowerRun(-15.8, -6.5, -4.5, -1.6);
  lowerRun(17.5, 14.5, 4.5, 4.0);

  // central platform + inward ring
  platforms.push({ shape: 'cyl', x: 0, z: 0, r: 3.0, top: 0.12, mat: MAT.OBSIDIAN });
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    dominoSpecs.push({
      x: Math.cos(a) * 2.2, z: Math.sin(a) * 2.2,
      yaw: Math.atan2(-Math.cos(a), -Math.sin(a)),
      mat: k % 2 === 0 ? MAT.GOLD : MAT.IVORY,
    });
  }

  const heightAt = makeHeightAt(platforms);

  // pendulum gates over two lower runs
  pendulums.push(pendulumFrame(statics, heightAt, -8.99, 3.15, 0.945, -0.326, 2.2, 2.6, 0.9, 0.13));
  pendulums.push(pendulumFrame(statics, heightAt, 10.24, 2.05, -0.977, -0.213, 2.2, 2.6, 0.9, -0.12));

  platformVisuals(statics, platforms);
  return {
    id: 'helix',
    name: 'Twin Helical Bridges',
    platforms, statics, dominoSpecs, pendulums, initiators,
    spheres: [
      { pos: [1, 4.02, 0], vel: [0, 0, 0], radius: 0.22, respawn: true },
      { pos: [1.5, 3.62, 8], vel: [0, 0, 0], radius: 0.22, respawn: true },
    ],
    levers: [],
    pillars: [],
    marble: null,
    burstZones: [{ x: 0, z: 0, r: 2.4, impulse: 5.5 }],
    arenaCenter: [0, 0],
    mandala: { center: [0, 0], radius: 4.2 },
    camera: { target: [0, 1.8, 2], dist: 36, yaw: -0.75, pitch: 0.4 },
    heightAt,
  };
}

// ---------- preset 3: Kinetic Cascade Tower ----------
function buildTower(spacing) {
  const platforms = [];
  const statics = [];
  const dominoSpecs = [];
  const pendulums = [];
  const pillars = [];

  for (let k = 0; k < 5; k++) {
    const half = 6.5 - 1.05 * k;
    platforms.push({ shape: 'box', x: 0, z: 0, hx: half, hz: half, top: 0.75 * (k + 1), bottom: 0.75 * k, rotY: 0, mat: MAT.OBSIDIAN });
  }

  const a0 = -1.783 * Math.PI;
  const da = 3.25 * Math.PI;
  const r0 = 9.8;
  const dr = -5.0;
  const h0 = 0.35;
  const dh = 3.4;
  const N = 240;
  const rampPts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = a0 + da * t;
    const r = r0 + dr * t;
    rampPts.push([r * Math.cos(a), r * Math.sin(a), h0 + dh * t]);
  }
  for (let i = 0; i < N; i += 4) {
    const pA = rampPts[i];
    const pB = rampPts[Math.min(i + 4, N)];
    const mx = (pA[0] + pB[0]) / 2;
    const mz = (pA[1] + pB[1]) / 2;
    const dx = pB[0] - pA[0];
    const dz = pB[1] - pA[1];
    const len = Math.hypot(dx, dz) || 0.01;
    const yaw = Math.atan2(dx, dz);
    const top = (pA[2] + pB[2]) / 2;
    platforms.push({ shape: 'box', x: mx, z: mz, hx: 0.85, hz: len / 2 + 0.07, top, bottom: top - 0.2, rotY: yaw, mat: MAT.OBSIDIAN });
  }
  const heightAt = makeHeightAt(platforms);
  for (let i = 0; i < N; i += 12) {
    const p = rampPts[i];
    const base = heightAt(p[0], p[1]);
    const deckBottom = p[2] - 0.2;
    if (deckBottom - base > 0.25) {
      addCyl(statics, p[0], (base + deckBottom) / 2, p[1], 0.16, deckBottom - base, MAT.GOLD);
    }
  }

  // top approach: cantilever platform + smooth bezier onto the ramp head
  const topA = a0 + da;
  const topR = r0 + dr;
  const topX = topR * Math.cos(topA);
  const topZ = topR * Math.sin(topA);
  platforms.push({ shape: 'box', x: 0.3, z: -3.4, hx: 1.5, hz: 1.7, top: 3.72, bottom: 3.52, rotY: 0, mat: MAT.OBSIDIAN });
  addCyl(statics, 1.5, (1.5 + 3.52) / 2, -4.9, 0.16, 3.52 - 1.5, MAT.GOLD);
  addCyl(statics, -1.0, (1.5 + 3.52) / 2, -4.9, 0.16, 3.52 - 1.5, MAT.GOLD);
  const bez = bezierPoints([0.8, -0.8], [1.1, -2.0], [topX + 1.5, topZ], [topX, topZ], 36);

  const rampRev = rampPts.slice().reverse().map((p) => [p[0], p[1]]);
  const exit = spiralPoints(0, 0, 9.8, 14.0, a0, a0 - 1.3 * Math.PI, 130);
  const mainPath = [...bez, ...rampRev.slice(1), ...exit.slice(1)];
  addPath(dominoSpecs, mainPath, spacing);

  // floor ring
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    dominoSpecs.push({
      x: Math.cos(a) * 15.5, z: Math.sin(a) * 15.5,
      yaw: Math.atan2(-Math.cos(a), -Math.sin(a)),
      mat: k % 3 === 0 ? MAT.GOLD : MAT.IVORY,
    });
  }

  // crystal pillars in the ramp path (offset to the side, slightly ahead)
  const pillarDefs = [[0.3, 1, MAT.RUBY], [0.5, -1, MAT.EMERALD], [0.7, 1, MAT.COBALT]];
  for (const [t, side, mat] of pillarDefs) {
    const i = Math.round(t * N);
    const p = rampPts[i];
    const pNext = rampPts[Math.min(i + 2, N)];
    const dx = pNext[0] - p[0];
    const dz = pNext[1] - p[1];
    const len = Math.hypot(dx, dz) || 1;
    const px = dz / len;
    const pz = -dx / len;
    pillars.push({
      pos: [p[0] + px * side * 0.55 + (dx / len) * 0.35, p[2] - 0.05, p[1] + pz * side * 0.55 + (dz / len) * 0.35],
      radius: 0.3, height: 1.7, mat,
    });
  }
  // catapult target clusters on the floor
  pillars.push({ pos: [7.6, 0, 4.5], radius: 0.34, height: 2.3, mat: MAT.RUBY });
  pillars.push({ pos: [8.4, 0, 5.3], radius: 0.34, height: 2.3, mat: MAT.EMERALD });
  pillars.push({ pos: [6.9, 0, 5.5], radius: 0.34, height: 2.3, mat: MAT.COBALT });
  pillars.push({ pos: [-7.0, 0, -4.6], radius: 0.34, height: 2.3, mat: MAT.EMERALD });
  pillars.push({ pos: [-7.8, 0, -5.4], radius: 0.34, height: 2.3, mat: MAT.RUBY });
  pillars.push({ pos: [-6.6, 0, -5.6], radius: 0.34, height: 2.3, mat: MAT.COBALT });

  // catapult levers on tiers
  addBox(statics, 3.6, 1.59, 2.2, 0.5, 0.18, 0.5, 0, MAT.GOLD);
  addBox(statics, -2.2, 3.09, -1.5, 0.5, 0.18, 0.5, 0, MAT.GOLD);

  // ambient pendulum on tier 2
  pendulums.push(pendulumFrame(statics, heightAt, -3.5, 0.5, 1, 0, 1.8, 2.4, 2.25, 0.15));

  platformVisuals(statics, platforms);
  return {
    id: 'tower',
    name: 'Kinetic Cascade Tower',
    platforms, statics, dominoSpecs, pendulums, pillars,
    spheres: [
      { pos: [4.58, 1.94, 2.80], vel: [0, 0, 0], radius: 0.2, respawn: true },
      { pos: [-3.15, 3.44, -2.15], vel: [0, 0, 0], radius: 0.2, respawn: true },
    ],
    levers: [
      {
        pos: [3.6, 1.68, 2.2], dir: [0.853, 0.522], length: 3.0, width: 1.0, thick: 0.12, mass: 2.5,
        maxAngle: 0.4, springK: 40, springRest: -0.05, triggerR: 3.0, triggerImpulse: 3.2,
        counterWeight: { t: -1.15, mass: 2.5 }, launchVY: 4.5, launchVF: 4.5,
      },
      {
        pos: [-2.2, 3.18, -1.5], dir: [-0.826, -0.564], length: 3.0, width: 1.0, thick: 0.12, mass: 2.5,
        maxAngle: 0.4, springK: 40, springRest: -0.05, triggerR: 3.0, triggerImpulse: 3.2,
        counterWeight: { t: -1.15, mass: 2.5 }, launchVY: 4.5, launchVF: 4.5,
      },
    ],
    initiators: [[0.8, -0.8]],
    marble: null,
    arenaCenter: [0, 0],
    mandala: { center: [0, 0], radius: 9.5 },
    camera: { target: [0, 2.2, 0], dist: 30, yaw: 0.9, pitch: 0.36 },
    heightAt,
  };
}

export const PRESETS = [
  { id: 'spiral', name: 'Grand Spiral Cathedral' },
  { id: 'helix', name: 'Twin Helical Bridges' },
  { id: 'tower', name: 'Kinetic Cascade Tower' },
];

export function buildScene(id, opts = {}) {
  const spacing = (opts.spacing || 1) * 0.55;
  if (id === 'helix') return buildHelix(spacing);
  if (id === 'tower') return buildTower(spacing);
  return buildSpiral(spacing);
}
