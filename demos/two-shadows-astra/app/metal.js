// Orthographic software rasterizer. All of the mesh faces are parallelograms.
// The two local coordinates on each face also give distances to machined edges.
const invSqrt2 = Math.SQRT1_2;
const sampleDirections = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

function buffers(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return {
    ctx, width, height,
    image: ctx.createImageData(width, height),
    depth: new Float32Array(width * height),
    faceId: new Uint16Array(width * height),
    light: new Float32Array(width * height),
  };
}

function drawFace(a, b, d, buffer, id, shades, lights, pitch) {
  const ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z;
  const bx = d.x - a.x, by = d.y - a.y, bz = d.z - a.z;
  const det = ax * by - ay * bx;
  if (det >= -.0001) return;
  const { width, height, depth, faceId, light } = buffer;
  const xStart = Math.max(0, Math.ceil(a.x + Math.min(0, ax) + Math.min(0, bx)));
  const xEnd = Math.min(width, Math.ceil(a.x + Math.max(0, ax) + Math.max(0, bx)));
  const yStart = Math.max(0, Math.ceil(a.y + Math.min(0, ay) + Math.min(0, by)));
  const yEnd = Math.min(height, Math.ceil(a.y + Math.max(0, ay) + Math.max(0, by)));

  // Outward normal in screen space, with depth increasing toward the viewer.
  const length = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
  const nx = (az * by - ay * bz) / length;
  const ny = (ax * bz - az * bx) / length;
  const nz = -det / length;
  const up = ny < -.5;
  const tilt = buffer.tilt;
  const horiz = nz * Math.sqrt(1 - tilt * tilt) + ny * tilt;
  const fromLeft = Math.max(0, (horiz + nx) * invSqrt2) * (lights[0] ? 1 : 0);
  const fromRight = Math.max(0, (horiz - nx) * invSqrt2) * (lights[1] ? 1 : 0);
  const sky = (Number(lights[0]) + Number(lights[1])) / 2;
  const reflection = Math.pow(Math.max(0, 1 - Math.abs(nx + .87)), 16);
  const diffuse = up ? 69 + sky * 63 : 14 + 12 * fromLeft + 50 * fromRight + reflection * 54;
  const variation = 4 * Math.sin(id * 264.271) + 2 * Math.cos(id * 45.653);
  const base = diffuse + variation;
  shades[id] = { nx, ny, nz };
  const uScale = -det / Math.hypot(bx, by);
  const vScale = -det / Math.hypot(ax, ay);
  const bevel = Math.max(1, pitch * .088);
  const horizontalA = Math.abs(ax) > Math.abs(ay);

  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const u = ((x - a.x) * by - (y - a.y) * bx) / det;
      if (u < -1e-6 || u > 1.000001) continue;
      const v = ((y - a.y) * ax - (x - a.x) * ay) / det;
      if (v < -1e-6 || v > 1.000001) continue;
      const offset = y * width + x;
      const z = a.z + az * u + bz * v;
      if (z <= depth[offset]) continue;
      depth[offset] = z;
      faceId[offset] = id;

      const eu = Math.min(u, 1 - u) * uScale;
      const ev = Math.min(v, 1 - v) * vScale;
      const edge = Math.min(eu, ev);
      let value = base + (v - .5) * 5 + (u - .5) * 4;
      if (up) value += 22 * Math.cos(z / pitch * .22) + 16 * (1 - u);
      if (edge < bevel) {
        const verticalEdge = eu < ev ? horizontalA : !horizontalA;
        const ridge = eu < ev ? ax * (.5 - u) : bx * (.5 - v);
        const gleam = up ? (ridge < 0 ? 105 : -48) : verticalEdge ? (ridge < 0 ? 98 : -15) : -10;
        value += gleam * (1 - edge / bevel) * (.6 + .4 * sky);
      }
      light[offset] = value;
    }
  }
}

function finish(buffer, shades, pitch) {
  const { width, height, depth, light, faceId, image } = buffer;
  const pixels = image.data;
  const taps = [];
  for (const distance of [.42, 1.58, 4.1]) {
    const radius = Math.max(1, Math.round(pitch * distance));
    for (const [i, j] of sampleDirections) {
      const dx = i * radius;
      const dy = j * radius;
      taps.push({ dx, dy, offset: dy * width + dx, d2: dx * dx + dy * dy });
    }
  }
  let random = 543;
  for (let i = 0; i < width * height; i++) {
    const id = faceId[i];
    if (!id) {
      pixels[4 * i + 3] = 0;
      continue;
    }
    const { nx, ny, nz } = shades[id];
    const x = i % width;
    const z = depth[i];
    // Nearby surfaces above this tangent plane occlude ambient light.
    let occlusion = 0;
    for (let k = 0; k < taps.length; k++) {
      const t = taps[k];
      const j = i + t.offset;
      if (!faceId[j] || faceId[j] === id || x + t.dx < 0 || x + t.dx >= width) continue;
      const dz = depth[j] - z;
      const dot = nx * t.dx + ny * t.dy + nz * dz;
      if (dot > 0) occlusion += dot / Math.sqrt(t.d2 + dz * dz);
    }
    random = Math.imul(random, 16807) >>> 0;
    const grain = (random / 4294967296 - .5) * 12;
    const val = Math.max(10, light[i] * Math.max(.23, 1 - occlusion * .095)) + grain;
    pixels[i * 4] = val * 1.02;
    pixels[i * 4 + 1] = val;
    pixels[i * 4 + 2] = val * .98;
    pixels[i * 4 + 3] = 255;
  }
  buffer.ctx.putImageData(image, 0, 0);
}

export class Metal {
  draw(ctx, scene, vertices, faces, lights, fast) {
    const { cx, base, radius, tilt, vertical, pitch, span } = scene;
    const quality = fast ? Math.min(1.25, 830 / span) : Math.min(2, 2870 / span);
    const w = Math.ceil(2 * radius * quality) + 4;
    const h = Math.ceil((2 * radius * tilt + 9 * vertical) * quality) + 4;
    const key = fast ? 'preview' : 'detail';
    if (!this[key] || this[key].width !== w || this[key].height !== h) {
      this[key] = buffers(w, h);
    }
    const buffer = this[key];
    buffer.depth.fill(-Infinity);
    buffer.faceId.fill(0);
    buffer.tilt = tilt;
    const left = cx - w / (2 * quality);
    const top = base + radius * tilt + 2 / quality - h / quality;
    const cos = Math.sqrt(1 - tilt * tilt);
    const screen = vertices.map(([x, y, z]) => ({
      x: (cx - left + (x + z) * pitch) * quality - .5,
      y: (base - top + (z - x) * pitch * tilt - y * vertical) * quality - .5,
      z: ((z - x) * pitch * cos + y * pitch * Math.SQRT2 * tilt) * quality,
    }));
    const shades = [];
    for (const { indices, id } of faces) {
      const [a, b, , d] = indices;
      drawFace(screen[a], screen[b], screen[d], buffer, id, shades, lights, pitch * quality);
    }
    finish(buffer, shades, pitch * quality);
    ctx.drawImage(buffer.ctx.canvas, left, top, w / quality, h / quality);
  }
}
