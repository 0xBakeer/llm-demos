import { construct, toOBJ } from './geometry.js';
import { verify } from './proof.js';
import { Gallery } from './gallery.js';

const byId = id => document.getElementById(id);
const canvas = byId('gallery');
const gallery = new Gallery(canvas);
const lights = [true, true];
let mesh = construct('CODE', 'ART');
let angle = 0;
let layer = null;
let frame;
let feedbackTimer;
let drag = null;

function draw(fast = false) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => gallery.draw(mesh, angle, layer, lights, fast));
}

function resize() {
  gallery.resize(mesh);
  draw();
}

function feedback(message) {
  const box = byId('feedback');
  clearTimeout(feedbackTimer);
  box.hidden = !message;
  box.textContent = message;
  if (message) feedbackTimer = setTimeout(() => { box.hidden = true; }, 2500);
}

for (const [side, name] of ['left', 'right'].entries()) {
  const input = byId(name);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const raw = input.value;
    const valid = raw.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 6);
    const cursor = raw.slice(0, input.selectionStart).replace(/[^a-zA-Z]/g, '').length;
    if (raw !== valid) {
      input.value = valid;
      input.setSelectionRange(cursor, cursor);
    }
    input.placeholder = mesh[name];
    feedback(!valid || raw.length !== valid.length ? 'Use 1–6 letters, A–Z' : '');
    if (valid && valid !== mesh[name]) {
      mesh = side ? construct(mesh.left, valid) : construct(valid, mesh.right);
      resize();
    }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === 'Escape') input.blur();
  });
  input.addEventListener('blur', () => {
    input.value = mesh[name];
    feedback('');
  });

  const light = byId(name + '-light');
  light.addEventListener('click', () => {
    lights[side] = !lights[side];
    light.setAttribute('aria-pressed', String(lights[side]));
    draw();
  });
}

function rotate(degrees, fast = false) {
  angle = Math.round(degrees);
  if (angle > 180 || angle < -180) angle = ((angle + 180) % 360 + 360) % 360 - 180;
  byId('angle').value = angle;
  byId('degrees').value = angle + '°';
  canvas.setAttribute('aria-valuenow', angle);
  document.querySelector('.console').classList.add('touched');
  draw(fast);
}

byId('align').addEventListener('click', () => rotate(0));
byId('angle').addEventListener('input', event => rotate(Number(event.target.value), true));
byId('angle').addEventListener('change', () => draw());

canvas.addEventListener('pointerdown', event => {
  if (drag || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { start: event.clientX, angle, id: event.pointerId };
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const delta = event.clientX - drag.start;
  const scale = 200 / Math.min(780, canvas.clientWidth);
  rotate(drag.angle + delta * scale, true);
});
canvas.addEventListener('lostpointercapture', event => {
  if (drag?.id === event.pointerId) {
    drag = null;
    draw();
  }
});
canvas.addEventListener('keydown', event => {
  const step = event.shiftKey ? 10 : 1;
  const values = {
    ArrowLeft: angle - step, ArrowDown: angle - step,
    ArrowRight: angle + step, ArrowUp: angle + step, Home: 0,
  };
  if (Object.hasOwn(values, event.key)) {
    event.preventDefault();
    rotate(values[event.key]);
  }
});

function showLayer(enabled) {
  byId('slice').hidden = !enabled;
  byId('layers').setAttribute('aria-pressed', String(enabled));
  layer = enabled ? Number(byId('layer').value) - 1 : null;
  byId('layer-number').value = layer + 1;
  draw();
}

byId('layers').addEventListener('click', () => {
  showLayer(layer === null);
  if (layer !== null) byId('layer').focus({ preventScroll: true });
});
byId('layer').addEventListener('input', () => showLayer(true));
function closeLayers() {
  showLayer(false);
  byId('layers').focus({ preventScroll: true });
}
byId('all').addEventListener('click', closeLayers);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && layer !== null && !document.querySelector('dialog[open]')) closeLayers();
});

function report() {
  const results = verify(mesh, angle);
  const mismatch = results.some(({ missing, extra }) => missing || extra);
  byId('verdict').textContent = mismatch
    ? 'The shadows differ from the words at ' + angle + '°.'
    : 'All sampled cells match exactly at ' + angle + '°.';
  byId('counts').replaceChildren();
  results.forEach(({ missing, extra }, side) => {
    const row = byId('counts').insertRow();
    const columns = side ? ['Right', mesh.right] : ['Left', mesh.left];
    for (const value of [...columns, missing, extra]) row.insertCell().textContent = value;
  });
  byId('realign').hidden = angle === 0;
}
byId('proof').addEventListener('click', () => {
  report();
  byId('results').showModal();
});
byId('realign').addEventListener('click', () => {
  rotate(0);
  report();
});

// Top view in the explanation, using the current words and selected slice.
function diagram() {
  const level = layer ?? 4;
  const view = byId('diagram');
  view.width = Math.round(300 * view.clientWidth / view.clientHeight);
  const ctx = view.getContext('2d');
  ctx.clearRect(0, 0, view.width, view.height);
  const [a, b] = mesh.targets.map(rows => rows[level]);
  const unit = Math.min((view.width - 16) / (a.length + 2), (view.height - 16) / (b.length + 2));
  const ox = (view.width - (a.length + 2) * unit) / 2;
  const oy = (view.height - (b.length - 2) * unit) / 2;
  const occupied = new Set();
  for (const { layer, indices } of mesh.faces) {
    if (level !== layer || !indices.every(i => mesh.vertices[i][1] === level)) continue;
    const [x0, , z0] = mesh.vertices[indices[0]];
    const [x1, , z1] = mesh.vertices[indices[2]];
    for (let x = x0; x < x1; x++) {
      for (let z = z0; z < z1; z++) occupied.add((x + a.length / 2) * b.length + z + b.length / 2);
    }
  }
  for (let x = 0; x < a.length; x++) {
    for (let z = 0; z < b.length; z++) {
      const metal = occupied.has(x * b.length + z);
      ctx.fillStyle = metal ? '#35332f' : a[x] === '#' || b[z] === '#' ? '#ebcd97' : '#dfdad0';
      ctx.fillRect(ox + x * unit, oy + z * unit, unit - 1, unit - 1);
    }
  }
  ctx.fillStyle = '#b86808';
  for (let x = 0; x < a.length; x++) {
    if (a[x] === '#') ctx.fillRect(ox + x * unit, oy - unit * 2, unit - 1, unit);
  }
  for (let z = 0; z < b.length; z++) {
    if (b[z] === '#') ctx.fillRect(ox + (a.length + 1) * unit, oy + z * unit, unit, unit - 1);
  }
  byId('diagram-label').textContent = 'Layer ' + (level + 1) + ' from above · ' + mesh.left + ' / ' + mesh.right;
}
byId('about').addEventListener('click', () => {
  byId('guide').showModal();
  diagram();
});
const filename = () => 'two-shadows-' + mesh.left + '-' + mesh.right + '.obj';
byId('export').addEventListener('click', () => {
  byId('filename').textContent = filename();
  byId('save').showModal();
});
byId('download-obj').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([toOBJ(mesh)], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename();
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  byId('save').close();
});

for (const modal of document.querySelectorAll('dialog')) {
  modal.querySelector('.close').addEventListener('click', () => modal.close());
  modal.addEventListener('click', event => {
    if (event.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) modal.close();
  });
}

const observer = new ResizeObserver(resize);
observer.observe(canvas);
observer.observe(document.querySelector('.console'));
new ResizeObserver(() => {
  if (byId('guide').open) diagram();
}).observe(byId('diagram'));
resize();
