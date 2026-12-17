import { V, clamp, basisFromAngles } from './math.js';
import { M } from './voxel.js';

export function dragonBasis(ride) {
  const base = basisFromAngles(ride.angles.yaw, ride.angles.pitch);
  const c = Math.cos(ride.bank), s = Math.sin(ride.bank);
  return {
    forward: base.forward,
    right: V.add(V.scale(base.right, c), V.scale(base.up, -s)),
    up: V.add(V.scale(base.up, c), V.scale(base.right, s)),
  };
}

function oriented(box, position, scale, mat, xAxis, zAxis, alpha = 1, glowOverride = null, kindOverride = null) {
  const z = V.norm(zAxis);
  let x = V.sub(xAxis, V.scale(z, V.dot(xAxis, z)));
  if (V.len(x) < 0.0001) x = V.cross([0, 1, 0], z);
  x = V.norm(x);
  let y = V.norm(V.cross(z, x));
  x = V.norm(V.cross(y, z));
  const yaw = Math.atan2(-x[2], Math.hypot(x[0], x[1]));
  const pitch = Math.atan2(y[2], z[2]);
  const roll = Math.atan2(x[1], x[0]);
  box(position, scale, mat, [pitch, yaw, roll], alpha, glowOverride, kindOverride);
}

export function segment(box, a, b, width, depth, mat, alpha = 1, glowOverride = null, kindOverride = null) {
  const delta = V.sub(b, a);
  const length = V.len(delta);
  if (length < 0.001) return;
  const direction = V.scale(delta, 1 / length);
  let x = V.cross([0, 1, 0], direction);
  if (V.len(x) < 0.0001) x = [1, 0, 0];
  oriented(box, V.scale(V.add(a, b), 0.5), [width, depth, length], mat, x, direction, alpha, glowOverride, kindOverride);
}

function membrane(box, a, b, c, d, mat) {
  const point = (u, v) => {
    const leading = V.lerp(a, b, u);
    const trailing = V.lerp(d, c, u);
    return V.lerp(leading, trailing, v);
  };
  const spanSteps = 3, chordSteps = 2;
  for (let i = 0; i < spanSteps; i++) {
    for (let j = 0; j < chordSteps; j++) {
      const u0 = i / spanSteps, u1 = (i + 1) / spanSteps;
      const v0 = j / chordSteps, v1 = (j + 1) / chordSteps;
      const u = (u0 + u1) * 0.5, v = (v0 + v1) * 0.5;
      const span = V.sub(point(u1, v), point(u0, v));
      const chord = V.sub(point(u, v1), point(u, v0));
      const spanLength = V.len(span), chordLength = V.len(chord);
      if (spanLength < 0.001 || chordLength < 0.001) continue;
      const cellMat = (i + j) % 4 === 0 ? M.MEMBRANE_LIGHT : mat;
      oriented(box, point(u, v), [chordLength * 1.12, 0.16, spanLength * 1.12], cellMat, chord, span);
    }
  }
}

export function buildDragon(addBox, ride, time) {
  let parts = 0;
  const box = (...args) => { parts++; addBox(...args); };
  const { forward, right, up } = dragonBasis(ride);
  const P = (f = 0, r = 0, u = 0) => V.add(ride.pos, V.add(V.scale(forward, f), V.add(V.scale(right, r), V.scale(up, u))));

  const widths = [2.1, 2.8, 3.3, 3.5, 3.1, 2.4];
  for (let i = 0; i < widths.length; i++) {
    const f = -6 + i * 2.3;
    const u = Math.sin(i * 0.8) * 0.35;
    const w = widths[i];
    const center = P(f, 0, u);
    oriented(box, center, [w, w * 0.78, 3.0], i % 2 ? M.DRAGON_EMERALD : M.DRAGON_DARK, right, forward);
    oriented(box, P(f, 0, u + w * 0.43), [w * 0.68, 0.28, 1.55], i % 2 ? M.DRAGON_LIGHT : M.DRAGON_EMERALD, right, forward);
    for (const side of [-1, 1]) {
      oriented(box, P(f, side * w * 0.82, u + 0.1), [0.38, 0.65, 1.45], i % 2 ? M.DRAGON_EMERALD : M.DRAGON_LIGHT, right, forward);
    }
    const spineBase = P(f - 0.35, 0, u + w * 0.52);
    const spineTip = V.add(spineBase, V.add(V.scale(up, 0.8 + (i % 3) * 0.25), V.scale(forward, -0.45)));
    segment(box, spineBase, spineTip, 0.34, 0.34, M.GOLD);
  }

  const neck = [];
  for (let i = 0; i < 5; i++) {
    const f = 5 + i * 2.1, u = 1.4 + i * 0.95;
    const point = P(f, 0, u);
    neck.push(point);
    if (i > 0) segment(box, neck[i - 1], point, 1.9 - i * 0.16, 1.55 - i * 0.13, i % 2 ? M.DRAGON_EMERALD : M.DRAGON_DARK);
    if (i % 2 === 0) segment(box, P(f, 0, u + 0.8), P(f - 0.5, 0, u + 1.8), 0.30, 0.30, M.GOLD);
  }

  oriented(box, P(15, 0, 5.9), [2.8, 2.0, 3.8], M.DRAGON_EMERALD, right, forward);
  oriented(box, P(18, 0, 5.3), [2.1, 1.25, 2.6], M.DRAGON_LIGHT, right, forward);
  oriented(box, P(17.8, 0, 4.55), [2.0, 0.55, 2.4], M.DRAGON_DARK, right, forward);
  for (const side of [-1, 1]) {
    oriented(box, P(16, side * 1.42, 6.5), [0.42, 0.42, 0.42], M.EMBER, right, forward, 1, 1.8, 5);
    oriented(box, P(15.7, side * 1.35, 7.0), [0.75, 0.25, 0.8], M.GOLD, right, forward);
    oriented(box, P(19.1, side * 0.65, 5.8), [0.24, 0.24, 0.24], M.DARK, right, forward);
    const hornBase = P(14, side * 1.1, 7.1);
    const hornMid = P(12.3, side * 1.8, 8.8);
    const hornTip = P(10.2, side * 2.2, 10.0);
    segment(box, hornBase, hornMid, 0.55, 0.55, M.IVORY_LIGHT);
    segment(box, hornMid, hornTip, 0.32, 0.32, M.GOLD);
    segment(box, P(13.8, side * 1.3, 6.4), P(11, side * 3.2, 7.2), 1.1, 0.18, M.MEMBRANE);
  }
  for (const f of [12.5, 14, 15.5]) segment(box, P(f, 0, 7.0), P(f - 0.8, 0, 8.2), 0.32, 0.32, M.GOLD);

  const tail = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const f = -6 - t * 24;
    const r = Math.sin(t * 4.5 - time * 1.8) * t * 7.5;
    const u = -t * 1.2 + Math.sin(t * 3.5 - time * 1.5) * t * 2.8;
    const point = P(f, r, u);
    tail.push(point);
    if (i > 0) {
      const width = 1.8 * (1 - t) + 0.25;
      segment(box, tail[i - 1], point, width, width * 0.8, i % 2 ? M.DRAGON_EMERALD : M.DRAGON_DARK);
      if (i % 2 === 0) {
        const base = V.add(point, V.scale(up, width * 0.45));
        segment(box, base, V.add(base, V.scale(up, 0.35 + (1 - t) * 0.65)), 0.25, 0.25, M.GOLD);
      }
    }
  }
  const tailTip = tail[tail.length - 1];
  const tailDirection = V.norm(V.sub(tailTip, tail[tail.length - 2]));
  const tailSide = V.norm(V.cross([0, 1, 0], tailDirection));
  const finRoot = V.add(tailTip, V.scale(tailDirection, -2.5));
  const finMid = V.add(tailTip, V.scale(tailDirection, 0.5));
  const finEnd = V.add(tailTip, V.scale(tailDirection, 4.5));
  segment(box, finRoot, finEnd, 0.34, 0.34, M.GOLD);
  for (const side of [-1, 1]) {
    const outerA = V.add(tailTip, V.add(V.scale(tailSide, side * 4.5), V.scale(tailDirection, -0.5)));
    const outerB = V.add(tailTip, V.add(V.scale(tailSide, side * 2.8), V.scale(tailDirection, 2.2)));
    const inner = V.add(tailTip, V.add(V.scale(tailSide, side * 0.8), V.scale(tailDirection, -2)));
    membrane(box, finRoot, finMid, outerA, inner, side > 0 ? M.MEMBRANE : M.MEMBRANE_LIGHT);
    membrane(box, finMid, finEnd, outerB, outerA, M.MEMBRANE_LIGHT);
    segment(box, finRoot, outerA, 0.22, 0.22, M.GOLD);
    segment(box, outerA, outerB, 0.20, 0.20, M.GOLD_SEAM);
    segment(box, outerB, finEnd, 0.18, 0.18, M.GOLD);
  }

  const beat = Math.sin(ride.wingPhase);
  const fold = 0.5 + 0.5 * Math.cos(ride.wingPhase);
  const span = 1 - fold * 0.30;
  const lift = beat * (5.5 + ride.boost * 3.0);
  for (const side of [-1, 1]) {
    const shoulder = P(3, side * 2.4, 1.4);
    const elbow = P(1 + fold * 3, side * 11 * span, 4.5 + lift * 0.45 + fold);
    const wrist = P(-2 + fold * 8, side * 21 * span, 4.5 + lift * 0.8 + fold * 2);
    const tip = P(-8 + fold * 13, side * 32 * span, 2.5 + lift + fold * 3);
    const root = P(-6, side * 2.0, -0.5);
    const teElbow = V.add(elbow, V.add(V.scale(forward, -7), V.scale(up, -2.8)));
    const teWrist = V.add(wrist, V.add(V.scale(forward, -8), V.scale(up, -3.2)));
    const teTip = V.add(tip, V.add(V.scale(forward, -3), V.scale(up, -1.5)));

    segment(box, shoulder, elbow, 1.15, 1.0, M.DRAGON_DARK);
    segment(box, elbow, wrist, 0.85, 0.75, M.DRAGON_EMERALD);
    segment(box, wrist, tip, 0.50, 0.45, M.DRAGON_LIGHT);
    oriented(box, elbow, [1.5, 1.5, 1.5], M.DRAGON_LIGHT, right, forward);
    oriented(box, wrist, [1.1, 1.1, 1.1], M.GOLD, right, forward);

    const leadingPoints = [shoulder, elbow, wrist, tip];
    const trailingPoints = [root, teElbow, teWrist, teTip];
    const leading = [shoulder], trailing = [root];
    const scallop = [1.0, 0.82, 0.94, 0.78, 1.0, 0.84, 0.93, 0.80, 1.0, 0.86];
    for (let section = 0; section < 3; section++) {
      for (let step = 1; step <= 3; step++) {
        const t = step / 3;
        const lead = V.lerp(leadingPoints[section], leadingPoints[section + 1], t);
        const trail = V.lerp(trailingPoints[section], trailingPoints[section + 1], t);
        const index = leading.length;
        leading.push(lead);
        trailing.push(V.lerp(lead, trail, scallop[index]));
      }
    }
    for (let i = 0; i < leading.length - 1; i++) {
      membrane(box, leading[i], leading[i + 1], trailing[i + 1], trailing[i], i % 2 ? M.MEMBRANE_LIGHT : M.MEMBRANE);
      segment(box, trailing[i], trailing[i + 1], 0.16, 0.16, M.GOLD_SEAM);
      if (i > 0) segment(box, leading[i], trailing[i], i % 3 === 0 ? 0.24 : 0.17, 0.17, i % 2 ? M.GOLD_SEAM : M.IVORY_LIGHT);
    }
    segment(box, leading[leading.length - 1], trailing[trailing.length - 1], 0.20, 0.20, M.GOLD_SEAM);
    segment(box, wrist, V.add(wrist, V.add(V.scale(forward, 2.2), V.scale(up, 0.3))), 0.35, 0.35, M.IVORY_LIGHT);
  }

  oriented(box, P(-1, 0, 2.6), [4.0, 0.35, 4.4], M.MEMBRANE, right, forward);
  oriented(box, P(-1, 0, 4.4), [1.25, 1.8, 1.0], M.BANNER_RED, right, forward);
  oriented(box, P(-0.4, 0, 6.0), [0.85, 0.85, 0.85], M.SAND, right, forward);
  oriented(box, P(-0.5, 0, 6.5), [0.95, 0.35, 0.95], M.DARK, right, forward);
  oriented(box, P(0.05, 0, 6.1), [0.95, 0.25, 0.25], M.GOLD, right, forward);
  for (const side of [-1, 1]) {
    segment(box, P(0.2, side * 0.75, 4.9), P(4, side * 1.2, 3.4), 0.35, 0.35, M.SAND);
    segment(box, P(-1, side * 0.65, 3.7), P(1.2, side * 1.4, 3.0), 0.45, 0.45, M.DARK);
  }
  let scarfPrevious = P(-1.2, 0, 5.5);
  for (let i = 1; i <= 4; i++) {
    const scarf = P(-1.2 - i * 1.4, Math.sin(time * 4 + i * 0.9) * i * 0.35, 5.5 - i * 0.25);
    segment(box, scarfPrevious, scarf, 0.65 - i * 0.08, 0.20, i % 2 ? M.BANNER_GOLD : M.CORAL);
    scarfPrevious = scarf;
  }

  for (const particle of ride.wake) {
    const distance = V.dist(particle.pos, ride.cameraPos || ride.pos);
    if (distance < 10) continue;
    const nearFade = clamp((distance - 10) / 18, 0, 1);
    const fade = clamp(particle.life / particle.maxLife, 0, 1);
    const size = particle.size * (0.65 + fade * 0.55);
    box(particle.pos, [size, size * 0.65, size * 1.25], particle.gold ? M.GOLD : M.FOAM,
      [particle.phase + time, particle.phase * 0.7, 0], fade * nearFade * 0.45, particle.gold ? 1.2 : 0.75, 5);
  }
  return parts;
}
