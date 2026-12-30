import { pins, COUNT, SIZE, LIMIT } from './pattern.js';

const GAP = 11;
const clamp = t => Math.max(0, Math.min(1, t));

// Rasterize once per undirected chord. Walk the longer axis and apportion
// the thread between the two neighboring pixels on the shorter axis.
function chord(a, b) {
  const points = [pins[a], pins[b]].map(pair => pair.map(t => (t + 1) * SIZE / 2 - .5));
  let [[x, y], [u, v]] = points;
  const steep = Math.abs(v - y) > Math.abs(u - x);
  if (steep) [x, y, u, v] = [y, x, v, u];
  if (x > u) [x, y, u, v] = [u, v, x, y];
  const slope = (v - y) / (u - x);
  const weight = Math.sqrt(1 + slope * slope);
  const pixels = [], values = [];
  for (let i = Math.ceil(x); i <= u; i++) {
    const z = y + (i - x) * slope;
    const j = Math.floor(z);
    const f = z - j;
    const idx = steep ? i * SIZE + j : j * SIZE + i;
    if (j >= 0) {
      pixels.push(idx);
      values.push(weight * (1 - f));
    }
    if (j + 1 < SIZE) {
      pixels.push(idx + (steep ? 1 : SIZE));
      values.push(weight * f);
    }
  }
  return {
    pixels: new Uint16Array(pixels),
    values: new Float32Array(values),
    scale: Math.pow((u - x) * weight, -.6),
    used: 0
  };
}

function candidates() {
  const table = Array.from({ length: COUNT }, () => new Array(COUNT));
  for (let a = 0; a < COUNT; a++) {
    for (let b = a + GAP; b < COUNT && b - a <= COUNT - GAP; b++) {
      table[a][b] = table[b][a] = chord(a, b);
    }
  }
  return table;
}

// Separable box filter for local contrast.
function blur(input, vertical) {
  const output = new Float32Array(input.length);
  const stride = vertical ? SIZE : 1;
  for (let i = 0; i < input.length; i++) {
    const pos = vertical ? Math.floor(i / SIZE) : i % SIZE;
    const start = Math.max(-14, -pos);
    const end = Math.min(14, SIZE - 1 - pos);
    let sum = 0;
    for (let k = start; k <= end; k++) sum += input[i + k * stride];
    output[i] = sum / (end - start + 1);
  }
  return output;
}

// Work in optical density. Boost local detail to compensate for the veil
// of extra thread that must cross light areas on its way to the pins.
function prepare(target, owl) {
  const soft = blur(blur(target, false), true);
  const residual = new Float32Array(target.length);
  const weights = new Float32Array(target.length);
  for (let i = 0; i < target.length; i++) {
    const x = Math.abs((i % SIZE + .5) * 2 / SIZE - 1);
    const y = (Math.floor(i / SIZE) + .5) * 2 / SIZE - 1;
    const r = Math.hypot(x, y);
    const tone = target[i] / 255;
    const detail = (target[i] - soft[i]) / 255;
    weights[i] = Math.max(.02, Math.min(1, (1 - r) / .28));
    if (owl) {
      // Give the owl's small facial features extra importance in the fit.
      const eye = Math.hypot(x - .319, y + .082);
      const bill = Math.hypot(x * 1.6, (y - .087) * 1.12);
      const brow = Math.hypot((x - .4) * .68, (y + .38 + (x - .4) * .5) * 1.2);
      const face = clamp((.27 - Math.min(eye, bill)) / .08);
      weights[i] = weights[i] * (1 + 4 * face + 1.5 * clamp((.27 - brow) / .11));
      residual[i] = (tone - .5) * 3.2 + .54 + detail * .95;
      residual[i] += .62 * clamp((.315 - bill) / .09) * (tone - .48);
      residual[i] += clamp((.125 - eye) / .02) * 2.2 * tone;
      residual[i] += 2.5 * clamp((.209 - eye) / .025) * (tone - .7);
      const glint = Math.hypot(i % SIZE < SIZE / 2 ? x - .361 : x - .277, y + .127);
      weights[i] *= 1 + 3 * clamp((.053 - glint) / .024);
      residual[i] += 2.5 * clamp((.17 - Math.hypot(x, y - .22)) / .1) * (tone - .66);
    } else {
      residual[i] = (tone - .5) * 1.25 + .55 + detail * .86;
    }
  }
  return { residual, weights };
}

export function solve(target, owl = false, report = () => {}) {
  const { residual, weights } = prepare(target, owl);
  const light = new Float32Array(target.length).fill(1);
  const alpha = .07;
  const table = candidates();
  const path = [0];
  let improvement = 0, peak = 0, bestCount = 0;
  for (let step = 0; step < LIMIT; step++) {
    const lines = table[path[step]];
    let best = -Infinity;
    let next = -1;
    // Ascending order and strict comparison break ties by lower pin number.
    for (let b = 0; b < COUNT; b++) {
      const line = lines[b];
      if (!line || line.used >= 4 || b === path[step - 1]) continue;
      const { pixels, values } = line;
      let gain = 0;
      for (let k = 0; k < pixels.length; k++) {
        const idx = pixels[k];
        const delta = values[k] * light[idx];
        // Weighted decrease in squared error, divided by the common 2*alpha.
        gain += (residual[idx] - alpha * .5 * delta) * delta * weights[idx];
      }
      const score = gain * line.scale;
      if (score > best) {
        best = score;
        next = b;
      }
    }
    if (next === -1) break;
    path.push(next);
    const line = lines[next];
    const { pixels, values } = line;
    for (let k = 0; k < pixels.length; k++) {
      const idx = pixels[k];
      const change = values[k] * light[idx] * alpha;
      residual[idx] -= change;
      light[idx] -= change * .43;
    }
    line.used++;
    // A light crop may need much less than the budget. A slightly worse
    // step can lead to a much better one, so keep the best prefix overall.
    improvement += best / line.scale;
    if (improvement > peak) {
      peak = improvement;
      bestCount = step + 1;
    }

    if (step % 120 === 0) report(step);
  }
  return path.slice(0, bestCount + 1);
}
