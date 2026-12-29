import { layout, paintRoom } from './room.js';
import { Metal } from './metal.js';

// Cast parallel rays onto each wall. On the left wall a ray preserves X
// and Y. On the right it preserves Z and Y. Project the light-facing quads
// with consistent winding so that overlaps are filled only once.
function cast(ctx, scene, vertices, faces, side) {
  const { pitch, vertical, tilt, cx, distance, wallY } = scene;
  const axis = side === 0 ? 0 : 2;
  const sign = side === 0 ? -1 : 1;
  const path = new Path2D();
  const center = cx + sign * distance;
  for (const { indices } of faces) {
    const a = vertices[indices[0]];
    const b = vertices[indices[1]];
    const d = vertices[indices[3]];
    const area = (b[axis] - a[axis]) * (d[1] - a[1]) - (d[axis] - a[axis]) * (b[1] - a[1]);
    if (area <= 1e-8) continue;
    for (let j = 0; j < indices.length; j++) {
      const v = vertices[indices[j]];
      const u = v[axis] * pitch;
      const x = center + u;
      const y = wallY + sign * tilt * u - v[1] * vertical;
      if (j === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.closePath();
  }
  ctx.save();
  const halfWidth = scene.radius * Math.SQRT1_2;
  const pad = 5 + scene.span * .005;
  const rise = tilt * halfWidth + pad;
  ctx.beginPath();
  ctx.rect(center - halfWidth - pad, wallY - rise - vertical * 9,
    (halfWidth + pad) * 2, rise * 2 + vertical * 9);
  ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  // Put the unblurred silhouette outside the frame. Only its penumbra
  // is composited on the plaster. Shadow blur is in screen pixels.
  ctx.translate(-scene.w, 0);
  ctx.shadowOffsetX = scene.w;
  ctx.shadowColor = '#39332d';
  ctx.shadowBlur = Math.max(.85, scene.span * .002);
  ctx.fill(path);
  ctx.restore();
}

// Soft contact shadows on the stone from the surrounding gallery light.
function contact(ctx, scene, vertices, faces) {
  const { cx, radius, base, pitch, tilt } = scene;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, base, radius, radius * tilt, 0, 0, 2 * Math.PI);
  ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  const low = new Path2D();
  const all = new Path2D();
  for (const { indices, layer } of faces) {
    if (!indices.every(i => vertices[i][1] === layer)) continue;
    const footprint = new Path2D();
    for (const index of indices) {
      const [x, , z] = vertices[index];
      footprint.lineTo(cx + (x + z) * pitch, base + (z - x) * pitch * tilt);
    }
    footprint.closePath();
    all.addPath(footprint);
    if (!layer) low.addPath(footprint);
  }
  for (const [path, blur, color] of [
    [all, 1.25, '#8e8176'], [low, .65, '#5c5148'], [low, .15, '#494238'],
  ]) {
    ctx.fillStyle = color;
    ctx.filter = 'blur(' + pitch * blur + 'px)';
    ctx.fill(path);
  }
  ctx.restore();
}

export class Gallery {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.room = document.createElement('canvas');
    this.metal = new Metal();
  }

  resize(mesh) {
    const { clientWidth, clientHeight } = this.canvas;
    const scale = Math.min(window.devicePixelRatio || 1, 2, 2200 / clientWidth, 1900 / clientHeight);
    const w = Math.round(clientWidth * scale);
    const h = Math.round(clientHeight * scale);
    const origin = this.canvas.getBoundingClientRect().top;
    const top = (document.querySelector('header').getBoundingClientRect().bottom - origin) * scale;
    const bottom = (document.querySelector('.above').getBoundingClientRect().top - origin) * scale;
    const scene = layout(w, h, top, bottom, mesh);
    const key = JSON.stringify(scene);
    if (this.key !== key) {
      this.key = key;
      this.scene = scene;
      this.canvas.width = this.room.width = w;
      this.canvas.height = this.room.height = h;
      this.lighting = null;
    }
  }

  draw(mesh, angle, layer, lights, fast) {
    const { scene, ctx } = this;
    const lighting = lights.join();
    if (lighting !== this.lighting) {
      paintRoom(this.room.getContext('2d'), scene, lights);
      this.lighting = lighting;
    }
    const radians = angle * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const vertices = mesh.vertices.map(([x, y, z]) => [x * cos + z * sin, y, z * cos - x * sin]);
    const faces = layer === null ? mesh.faces : mesh.faces.filter(f => f.layer === layer);
    ctx.drawImage(this.room, 0, 0);
    for (const side of [0, 1]) {
      if (lights[side]) cast(ctx, scene, vertices, faces, side);
    }
    contact(ctx, scene, vertices, faces);
    this.metal.draw(ctx, scene, vertices, faces, lights, fast);
  }
}
