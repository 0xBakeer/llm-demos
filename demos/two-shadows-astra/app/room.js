const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const square = x => x * x;
const bell = x => Math.exp(-x * x);

// Orthographic projection. A horizontal step in X goes up and right.
// A horizontal step in Z goes down and right. The back corner is (D, -D).
export function layout(w, h, top, bottom, mesh) {
  const available = bottom - top;
  const span = Math.min(w, available * 3.42);
  const ratio = available / span;
  const [a, b] = mesh.targets.map(rows => rows[0].length);
  const tall = clamp((ratio - .46) * 2, 0, 1);
  const tilt = clamp((ratio - .111) * .98, .16, .49);
  // Limit single-letter height in landscape, and leave room for both
  // projections when the two words occupy most of the available width.
  const pitch = span * Math.min(
    clamp(.036 * ratio, .0105, .0128),
    (.226 + tall * .042) / Math.max(a, b),
    (.388 + tall * .068) / (a + b),
  );
  const vertical = Math.SQRT2 * pitch * Math.sqrt(1 - tilt * tilt);
  const radius = Math.max(.177 * span, Math.hypot(a, b) * pitch * Math.SQRT1_2 + .013 * span);
  const side = span * clamp(.055 + (ratio - .34) * .33, .042, .29);
  const distance = (.32 - tall * .01) * span;
  const wordHeight = mesh.targets[0].length * vertical;
  const fullHeight = wordHeight + side + (distance + Math.max(a, b) * pitch / 2 + radius) * tilt;
  const margin = (available - fullHeight) * (ratio < .4 ? .63 : .5);
  const base = bottom - (available - fullHeight - margin) - radius * tilt - side;
  const wallY = base - distance * tilt;
  const floor = base + side;
  return {
    w, h, span, cx: w / 2, pitch, vertical, tilt, radius, side, base, floor,
    distance, wallY, wordY: wallY - wordHeight / 2,
    corner: floor - 2 * distance * tilt,
  };
}

// A tile of deterministic value noise provides the different grain sizes
// for the plaster, the limestone display base and the floor.
const tile = new Float32Array(512 * 512);
let seed = 127;
for (let i = 0; i < tile.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  tile[i] = seed / 2147483648 - 1;
}

function noise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = i & 511;
  const b = (i + 1) & 511;
  const r = (j & 511) << 9;
  const s = ((j + 1) & 511) << 9;
  const dx = x - i;
  const dy = y - j;
  const u = tile[r + a] + dx * (tile[r + b] - tile[r + a]);
  const v = tile[s + a] + dx * (tile[s + b] - tile[s + a]);
  return u + dy * (v - u);
}

export function paintRoom(ctx, scene, lights) {
  const { w, h, span, cx, radius, tilt, corner, base, side, wordY, distance } = scene;
  const frame = ctx.createImageData(w, h);
  const pixels = frame.data;
  const textureScale = 1250 / span;
  const left = Number(lights[0]);
  const right = Number(lights[1]);
  const power = .5 * (left + right);
  const unit = span / 1280;
  const bevel = 2 * unit;
  let index = 0;

  // Screen columns have a single wall boundary and two cylinder tangents.
  const columns = [];
  for (let x = 0; x < w; x++) {
    const dx = x + .5 - cx;
    const u = Math.abs(dx) / span;
    const beam = dx < 0 ? left : right;
    const rim = radius * tilt * Math.sqrt(Math.max(0, 1 - square(dx / radius)));
    const cylindrical = Math.asin(clamp(dx / radius, -1, 1));
    columns.push({
      dx, u, beam, rim,
      seam: corner + Math.abs(dx) * tilt,
      cornerShade: 35 * Math.exp(-u * 13) + 14 * Math.exp(-u * 165),
      focus: square((u - distance / span) / .207),
      face: 136 + power * 33 + left * 56 * bell((cylindrical + .78) * 1.24)
        + right * 37 * bell((cylindrical - 1.28) * 1.72) - 16 * Math.sin(cylindrical),
    });
  }

  for (let y = .5; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = columns[x];
      const { dx, u, beam, rim, seam } = col;
      const wallEdge = (seam - y) / span;
      const dy = y - base;
      const tx = x * textureScale;
      const ty = y * textureScale;
      const grain = tile[((Math.floor(y) & 511) << 9) + (x & 511)];
      const dust = noise(tx * .38, ty * .38);
      let value, warm, yellow;
      if (Math.abs(dx) < radius && dy >= -rim && dy < rim + side) {
        const depth = dy - rim;
        const height = side - depth;
        if (depth < 0) {
          // Flat top with softly polished edges.
          value = 191 + 43 * power - 12 * dx / radius + 9 * left;
          value += 13 * bell(depth / bevel) - 4 * bell((dy + rim) / bevel);
          value -= 64 * bell(dx / (radius * .86)) * bell(dy / (radius * tilt * .9));
        } else {
          value = col.face + 10 * (height / side) - 13 * Math.exp(-height / (unit * 8));
          value += 28 * Math.exp(-depth / bevel);
          if (height < 3.6 * unit) value = 43 + 22 * (height / unit);
        }
        const pores = noise(tx * .19, ty * .35);
        value += grain * 5 + dust * 4 + 3 * pores + 4 * noise(tx * .025, ty * .087);
        if (pores > .55 && grain > .53) value -= (pores - .55) * 88;
        warm = 8;
        yellow = 21;
      } else if (wallEdge >= 0) {
        const axis = (y - wordY + (u * span - distance) * tilt) / span;
        const pool = Math.exp(-col.focus - square(axis / .15));
        const plaster = 3.6 * noise(tx * .056, ty * .056) + 3.4 * noise(tx * .014, ty * .014)
          + 2.7 * noise(tx * .163, ty * .163) + 4.1 * dust + grain * 5.2;
        value = 139 + 24 * power + 33 * beam + (dx < 0 ? 2 : -5);
        value += beam * (76 * pool + 9 * bell(axis * 5));
        value -= col.cornerShade + 5 * square(u / .5);
        value -= 24 * Math.exp(-wallEdge * 52) + 31 * Math.exp(-wallEdge * 570);
        value += .86 * plaster;
        value += 11 * bell((wallEdge - .31) * 6);
        value += 10 * beam * bell(axis * 9) * bell((u - .38) * 6);
        value -= 8 * Math.exp(-u * 10) * Math.max(0, 1 - wallEdge * 4);
        warm = 15 + beam * (5 - pool) + Math.max(0, value - 266) * .34;
        yellow = 33 + beam * (12 - pool) + Math.max(0, value - 266) * .35;
      } else {
        const fromFloor = (dy - side) / span;
        const r = Math.sqrt(dx * dx + square((dy - side) / tilt));
        const outside = Math.max(0, (r - radius) / span);
        const pool = bell((u - .38) * 4) * bell((fromFloor - .04) * 3.2);
        value = 121 + power * 52 + 39 * pool * beam - 13 * u;
        value -= 33 * Math.exp(wallEdge * 25) + 38 * Math.exp(wallEdge * 430);
        value -= 48 * Math.exp(-outside * 13) + 81 * Math.exp(-outside * 65);
        value -= 31 * Math.exp(-outside * 200);
        const falloff = Math.exp(-square(fromFloor * 20));
        value -= 39 * falloff * Math.exp(-outside * 7);
        value += 17 * bell((fromFloor - .227) * 6);
        value += 6 * noise(tx * .016, ty * .065) + 3 * noise(tx * .08, ty * .45)
          + 4 * noise(tx * .006, ty * .019) + 3.5 * dust + 5 * grain;
        warm = 14;
        yellow = 32;
      }
      pixels[index++] = value;
      pixels[index++] = value - warm;
      pixels[index++] = value - yellow;
      pixels[index++] = 255;
    }
  }
  ctx.putImageData(frame, 0, 0);
}
