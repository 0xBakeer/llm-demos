import { pins, DIAMETER, SIZE } from './pattern.js';

const byId = id => document.getElementById(id);
const view = byId('view');
const threads = byId('threads');
const buffer = document.createElement('canvas');
const intermediate = document.createElement('canvas');
const hardware = byId('pins');
const original = byId('source');
const divider = byId('divider');
const split = byId('split');
const workspace = view.parentElement;

let path = [], count = 0, guide = false;
let width, height, center, radius, origin;
let zoom = 1, offset = [0, 0];
let frame, drawn = 0, dirty = true;
let comparison = false, image;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// Only the ordered pins enter the thread drawing. Coordinates are in CSS pixels.
export function drawStrands(ctx, route, start, end, cx, cy, r) {
  ctx.strokeStyle = 'rgba(14, 13, 11, .84)';
  ctx.lineWidth = Math.max(.075, 2 * r * .185 / DIAMETER);
  for (let i = start; i < end; i++) {
    const [x, y] = pins[route[i]];
    const [u, v] = pins[route[i + 1]];
    ctx.beginPath();
    ctx.moveTo(cx + r * x, cy + r * y);
    ctx.lineTo(cx + r * u, cy + r * v);
    ctx.stroke();
  }
}

function context(canvas, ratio) {
  const w = Math.round(width * ratio), h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  return ctx;
}

function disc(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawPins(cx, cy, r) {
  const ctx = context(hardware, Math.max(2, Math.min(3, devicePixelRatio)));
  ctx.clearRect(0, 0, width, height);
  const scale = clamp(r / 270, .52, 2.8);
  const size = 3.42 * scale;
  const spacing = r * 2 * Math.PI / pins.length;
  const interval = spacing > 24 ? 1 : spacing > 7 ? 5 : 10;
  const textSize = clamp(11.5 * Math.sqrt(scale), 9, 14);
  const labelRadius = r + size + textSize * 1.65;
  ctx.font = '500 ' + textSize + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // This layer contains the hardware and optional winding cue only.
  if (guide && count + 1 < path.length) {
    const [x, y] = pins[path[count]];
    const [a, b] = pins[path[count + 1]];
    ctx.beginPath();
    ctx.moveTo(cx + x * r, cy + y * r);
    ctx.lineTo(cx + a * r, cy + b * r);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fffdf3bf';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ae570d';
    ctx.stroke();
  }
  for (const [i, [u, v]] of pins.entries()) {
    const x = cx + r * u, y = cy + r * v;
    if (x < -65 || x > width + 65 || y < -65 || y > height + 65) continue;
    const label = i % interval === 0;
    if (label && !(guide && (path[count] === i || path[count + 1] === i))) {
      ctx.fillStyle = '#686051';
      ctx.fillText(i, cx + u * labelRadius, cy + v * labelRadius);
      if (interval > 1) {
        ctx.beginPath();
        ctx.moveTo(x + u * (size + 2), y + v * (size + 2));
        ctx.lineTo(x + u * (size + 6), y + v * (size + 6));
        ctx.lineWidth = .85;
        ctx.strokeStyle = '#ae986f';
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    disc(ctx, .21, .29, 1.1, 'rgba(63, 42, 18, .19)');
    const gold = ctx.createRadialGradient(-.36, -.43, .04, 0, 0, 1);
    gold.addColorStop(0, '#fff3ba');
    gold.addColorStop(.24, '#f1d599');
    gold.addColorStop(.61, '#c09148');
    gold.addColorStop(.83, '#946024');
    gold.addColorStop(1, '#70431d');
    disc(ctx, 0, 0, 1, gold);
    ctx.restore();
  }
  if (guide) {
    for (let i = 0; i <= 1 && count + i < path.length; i++) {
      const n = path[count + i];
      const [x, y] = pins[n];
      const px = cx + r * x, py = cy + r * y;
      disc(ctx, px, py, 16, '#fffef9');
      disc(ctx, px, py, 14, i ? '#9a4f15' : '#214f43');
      ctx.font = 'bold 12px Arial';
      ctx.fillStyle = 'white';
      ctx.fillText(n, px, py);
    }
  }
}

function drawOriginal(cx, cy, r) {
  if (!image) return;
  const ctx = context(original, Math.min(2, devicePixelRatio));
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

function paint() {
  frame = null;
  if (!path.length || !radius) return;
  const cx = center + offset[0], cy = origin + offset[1], r = radius * zoom;
  // Supersample the fine strands while limiting memory on large displays.
  const scale = radius < 215 ? 4 : 2;
  const ratio = Math.min(scale, Math.sqrt(5600000 / (width * height)));
  const ctx = context(buffer, ratio);
  // Repaint the final frame in one pass so incremental canvas compositing
  // cannot leave rounding differences after a seek or playback.
  if (dirty || drawn > count || count === path.length - 1) {
    ctx.clearRect(0, 0, width, height);
    drawn = 0;
  }
  drawStrands(ctx, path, drawn, count, cx, cy, r);
  const output = context(threads, Math.min(devicePixelRatio, ratio));
  output.clearRect(0, 0, width, height);
  output.imageSmoothingQuality = 'high';
  // Halve in stages even on engines with bilinear-only canvas scaling.
  if (ratio > devicePixelRatio * 2.1) {
    const half = context(intermediate, ratio / 2);
    half.clearRect(0, 0, width, height);
    half.drawImage(buffer, 0, 0, width, height);
    output.drawImage(intermediate, 0, 0, width, height);
  } else {
    output.drawImage(buffer, 0, 0, width, height);
  }
  drawn = count;
  if (dirty || guide) drawPins(cx, cy, r);
  if (dirty) drawOriginal(cx, cy, r);
  dirty = false;
}

function redraw(all = true) {
  dirty ||= all;
  if (!frame) frame = requestAnimationFrame(paint);
}

function position() {
  const room = (radius + 14) * (zoom - 1);
  offset = offset.map(t => clamp(t, -room, room));
  view.classList.toggle('magnified', zoom > 1);
  byId('reset').textContent = Math.round(100 * zoom) + '%';
  byId('less').disabled = zoom === 1;
  byId('more').disabled = zoom === 10;
  redraw();
}

function resize() {
  width = view.clientWidth;
  height = view.clientHeight;
  const compact = width < 550 || height < 400;
  const pad = compact ? 31 : 47;
  const inside = workspace.clientHeight === height;
  const reserve = inside ? clamp(100 - (width - height) * .46, 10, 78) : 0;
  center = width / 2;
  origin = (height - reserve) / 2;
  radius = Math.max(48, Math.min(center, origin) - pad);
  position();
}

function zoomTo(value, x = center, y = origin) {
  const next = clamp(value, 1, 10);
  const factor = next / zoom;
  offset[0] = factor * offset[0] + (x - center) * (1 - factor);
  offset[1] = factor * offset[1] + (y - origin) * (1 - factor);
  zoom = next;
  position();
}

function changeSplit() {
  const percent = +split.value;
  divider.style.left = percent + '%';
  original.style.clipPath = 'inset(0 ' + (100 - percent) + '% 0 0)';
  threads.style.clipPath = comparison ? 'inset(0 0 0 ' + percent + '%)' : '';
}

export function compare(enabled) {
  comparison = enabled;
  byId('comparison').hidden = original.hidden = !enabled;
  byId('compare').setAttribute('aria-pressed', enabled);
  if (enabled) split.value = 50;
  changeSplit();
  redraw();
}

export function setPattern(route, target, name) {
  path = route;
  count = path.length - 1;
  threads.setAttribute('aria-label', name + ', black thread on 160 pins');
  image = document.createElement('canvas');
  image.width = image.height = SIZE;
  const ctx = image.getContext('2d');
  const data = ctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < target.length; i++) {
    data.data.fill(255 - target[i], i * 4, i * 4 + 3);
    data.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  compare(false);
  zoomTo(1);
}

export function showLines(n, winding = false) {
  count = n;
  const changed = guide !== winding;
  guide = winding;
  redraw(changed);
}

export function resetView() {
  zoomTo(1);
}

export function expand(enabled) {
  workspace.classList.toggle('expanded', enabled);
  const button = byId('expand');
  const symbol = enabled ? 'shrink' : 'expand';
  button.querySelector('use').setAttribute('href', './icons.svg#' + symbol);
  button.title = enabled ? 'Exit expanded view' : 'Expand board';
  button.setAttribute('aria-label', button.title);
  document.querySelector('.sidebar').inert = enabled;
  document.querySelector('header').inert = enabled;
  if (enabled) view.focus({ preventScroll: true });
}

byId('compare').onclick = () => compare(!comparison);
byId('expand').onclick = () => expand(!workspace.classList.contains('expanded'));
byId('less').onclick = () => zoomTo(zoom / 1.5);
byId('more').onclick = () => zoomTo(zoom * 1.5);
byId('reset').onclick = resetView;
view.addEventListener('keydown', event => {
  if (event.target !== view) return;
  if (event.key === '+' || event.key === '=') zoomTo(zoom * 1.5);
  else if (event.key === '-') zoomTo(zoom / 1.5);
  else if (event.key === '0') zoomTo(1);
  else if (zoom > 1 && event.key.startsWith('Arrow')) {
    if (event.key === 'ArrowLeft') offset[0] += 48;
    if (event.key === 'ArrowRight') offset[0] -= 48;
    if (event.key === 'ArrowUp') offset[1] += 48;
    if (event.key === 'ArrowDown') offset[1] -= 48;
    position();
  } else return;
  event.preventDefault();
  event.stopPropagation();
});

split.oninput = changeSplit;
function slide(event) {
  const rect = view.getBoundingClientRect();
  split.value = (event.clientX - rect.left) / rect.width * 100;
  changeSplit();
}
divider.onpointerdown = event => {
  event.stopPropagation();
  divider.setPointerCapture(event.pointerId);
  split.focus({ preventScroll: true });
  slide(event);
};
divider.onpointermove = event => {
  if (divider.hasPointerCapture(event.pointerId)) slide(event);
};

view.addEventListener('wheel', event => {
  if (!event.ctrlKey && document.body.scrollHeight > innerHeight + 1 && zoom === 1 &&
      !workspace.classList.contains('expanded')) return;
  event.preventDefault();
  const rect = view.getBoundingClientRect();
  zoomTo(zoom * Math.exp(-event.deltaY * .002), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });

const pointers = new Map();
view.onpointerdown = event => {
  view.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
};
view.onpointermove = event => {
  if (!pointers.has(event.pointerId)) return;
  const [x, y] = pointers.get(event.pointerId);
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  if (pointers.size === 1 && zoom > 1) {
    offset[0] += event.clientX - x;
    offset[1] += event.clientY - y;
    position();
  } else if (pointers.size === 2) {
    const [px, py] = [...pointers].find(([id]) => id !== event.pointerId)[1];
    const rect = view.getBoundingClientRect();
    const factor = Math.hypot(event.clientX - px, event.clientY - py) / Math.max(1, Math.hypot(x - px, y - py));
    zoomTo(zoom * factor, px - rect.left, py - rect.top);
  }
};
view.onlostpointercapture = view.onpointercancel = view.onpointerup = e => pointers.delete(e.pointerId);
new ResizeObserver(resize).observe(view);
resize();
