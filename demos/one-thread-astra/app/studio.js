import { SIZE, LIMIT, lengthInMeters, sequence, template } from './pattern.js';
import { setPattern, showLines, compare, expand, resetView } from './board.js';
import { owl } from './owl.js';
import { owlPath } from './owl-path.js';

const $ = id => document.getElementById(id);
const format = n => n.toLocaleString('en-US');
const progress = $('progress');
const sample = { path: owlPath, target: owl(SIZE) };
let path, total, line, worker;
let playing = false, animation, previousTime, fraction;
let manual = false, step = 1;
let photo, draft, sourceVersion = 0;

function fillRange(input) {
  const span = input.max - input.min;
  input.style.setProperty('--fill', (span ? (input.value - input.min) / span * 100 : 100) + '%');
}

function seek(position) {
  if (!path) return;
  line = Math.max(1, Math.min(total, position));
  progress.value = line;
  fillRange(progress);
  $('at').textContent = format(line);
  $('previous').disabled = $('restart').disabled = line === 1;
  $('next').disabled = line === total;
  if (!manual) showLines(line);
}

function tick(time) {
  if (!playing) return;
  fraction += Math.min(120, time - previousTime) * .12 * Number($('speed').value);
  previousTime = time;
  if (fraction >= 1) {
    seek(line + Math.floor(fraction));
    fraction %= 1;
  }
  if (line === total) play(false);
  else animation = requestAnimationFrame(tick);
}

function play(enable) {
  cancelAnimationFrame(animation);
  playing = enable && !manual && !!path;
  const name = playing ? 'Pause' : 'Play';
  $('play').title = name;
  $('play').setAttribute('aria-label', name);
  $('play').querySelector('use').setAttribute('href', './icons.svg#' + name.toLowerCase());
  if (!playing) return;
  if (line === total) seek(1);
  previousTime = performance.now();
  fraction = 0;
  animation = requestAnimationFrame(tick);
}

function moveTo(n) {
  play(false);
  seek(n);
}

progress.oninput = () => moveTo(+progress.value);
$('restart').onclick = () => moveTo(1);
$('previous').onclick = () => moveTo(line - 1);
$('next').onclick = () => moveTo(line + 1);
$('play').onclick = () => play(!playing);

function goToStep(n) {
  step = Math.max(1, Math.min(total + 1, n));
  const finished = step > total;
  $('step').value = Math.min(step, total);
  $('currentPin').textContent = path[step - 1];
  $('nextPin').textContent = finished ? '—' : path[step];
  $('back').disabled = step === 1;
  $('forward').querySelector('span').textContent = finished ? 'Start over' : step === total ? 'Finish' : 'Next step';
  $('windingNote').textContent = finished ? 'Pattern complete. Tie off the thread here.' :
    'Step ' + format(step) + ' of ' + format(total) + (step === 1 ? ' · Tie on at pin 0 first.' : ' · Wrap the next pin.');
  showLines(step - 1, true);
}

function winding(enable) {
  play(false);
  manual = enable;
  $('manual').hidden = !manual;
  $('preview').hidden = manual;
  $('compare').hidden = manual;
  if (manual) {
    compare(false);
    resetView();
    goToStep(step);
  } else {
    $('wind').querySelector('span').textContent = step > 1 && step <= total ? 'Resume winding' : 'Start winding';
    if (step > total) step = 1;
    seek(line);
  }
}

$('wind').onclick = () => {
  winding(true);
  $('leave').focus({ preventScroll: true });
};
$('leave').onclick = () => {
  winding(false);
  $('wind').focus({ preventScroll: true });
};
$('back').onclick = () => goToStep(step - 1);
$('forward').onclick = () => goToStep(step > total ? 1 : step + 1);
$('jump').onsubmit = event => {
  event.preventDefault();
  goToStep(+$('step').value);
  $('forward').focus({ preventScroll: true });
};

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && document.querySelector('.expanded')) {
    expand(false);
    return;
  }
  if (!path || event.target.matches('input, select')) return;
  if (event.key === ' ' && !manual && !event.target.matches('button')) play(!playing);
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    if (manual) goToStep(step + delta);
    else moveTo(line + delta);
  } else return;
  event.preventDefault();
});

function download(text, type, filename) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

$('csv').onclick = () => download(sequence(path), 'text/csv;charset=utf-8', 'one-thread-sequence.csv');
$('svg').onclick = () => download(template(), 'image/svg+xml;charset=utf-8', 'one-thread-template.svg');

function details(title, ...sections) {
  play(false);
  $('dialogTitle').textContent = title;
  for (const section of $('details').querySelectorAll('div')) section.hidden = !sections.includes(section.id);
  $('details').showModal();
  $('details').scrollTop = 0;
}
$('help').onclick = () => details('How it works', 'instructions', 'printGuide', 'measure');
$('printing').onclick = () => details('Print guide', 'printGuide');
$('estimate').onclick = () => details('Thread estimate', 'measure');
for (const modal of document.querySelectorAll('dialog')) {
  modal.addEventListener('click', event => {
    if (event.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) modal.close();
  });
}

function install(data, picture) {
  photo = picture;
  path = data.path;
  total = path.length - 1;
  step = 1;
  line = total;
  $('total').textContent = $('count').textContent = $('stepCount').textContent = format(total);
  progress.max = $('step').max = total;
  const meters = lengthInMeters(path);
  $('length').textContent = meters.toFixed(1) + ' m';
  $('length').title = meters.toFixed(3) + ' m on a 300 mm circle, excluding knots and wraps';
  $('kind').textContent = photo ? 'Your pattern' : 'Sample pattern';
  $('edit').hidden = $('restore').hidden = !photo;
  const name = photo ? photo.name : 'Great Horned Owl';
  $('name').textContent = $('name').title = name;
  setPattern(path, data.target, name);
  winding(false);
}

function stopWorker() {
  worker?.terminate();
  worker = null;
  $('busy').hidden = true;
}

function restoreSample() {
  sourceVersion++;
  stopWorker();
  install(sample, null);
}

function build(picture, target) {
  sourceVersion++;
  stopWorker();
  play(false);
  $('busy').hidden = false;
  $('status').textContent = 'Calculating pattern…';
  const task = new Worker('./worker.js', { type: 'module' });
  worker = task;
  task.onmessage = ({ data }) => {
    if (worker !== task) return;
    if (data.path) {
      stopWorker();
      if (data.path.length < 2) {
        edit(picture);
        details('Try a darker crop', 'noLines');
      } else {
        install(data, picture);
      }
    } else {
      $('status').textContent = 'Calculating pattern · ' + Math.round(100 * data.step / LIMIT) + '%';
    }
  };
  task.onerror = () => {
    if (worker !== task) return;
    stopWorker();
    $('busy').hidden = false;
    $('status').textContent = 'Could not build the pattern. Try again.';
  };
  task.postMessage(target, [target.buffer]);
}
$('cancel').onclick = stopWorker;
$('restore').onclick = restoreSample;

// The crop canvas is a preview. Extract the solver input independently at
// its exact resolution. Images and their settings only live in this tab.
function drawCrop(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { bitmap, scale, contrast } = draft;
  const size = canvas.width;
  const zoom = scale / 100 / Math.min(bitmap.width, bitmap.height);
  const w = bitmap.width * zoom, h = bitmap.height * zoom;
  const bound = (x, span) => Math.max((1 - span) / 2, Math.min((span - 1) / 2, x));
  draft.x = bound(draft.x, w);
  draft.y = bound(draft.y, h);
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, size * ((1 - w) / 2 + draft.x), size * ((1 - h) / 2 + draft.y), w * size, h * size);
  const image = ctx.getImageData(0, 0, size, size);
  const pixels = image.data;
  const result = new Uint8Array(size * size);
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 128 + (gray - 128) * contrast / 100;
    result[i / 4] = 255 - pixels[i];
  }
  ctx.putImageData(image, 0, 0);
  return result;
}

function refreshCrop() {
  for (const key of ['scale', 'contrast']) {
    $(key).value = draft[key];
    $(key + 'Label').textContent = draft[key] + '%';
    fillRange($(key));
  }
  drawCrop($('crop'));
}

function edit(picture) {
  if (path) stopWorker();
  play(false);
  draft = { ...picture };
  refreshCrop();
  if (!$('editor').open) $('editor').showModal();
}

$('edit').onclick = () => edit(photo);
$('choose').onclick = $('replace').onclick = () => {
  play(false);
  $('file').click();
};
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  $('file').value = '';
  const token = ++sourceVersion;
  if (path) stopWorker();
  try {
    if (!/^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(file.type)) throw new Error('Unsupported file');
    const bitmap = await createImageBitmap(file);
    if (sourceVersion !== token) {
      bitmap.close();
      return;
    }
    const name = file.name.replace(/\.[^.]+$/, '') || 'Your image';
    edit({ bitmap, name, scale: 100, contrast: 100, x: 0, y: 0 });
  } catch {
    if (sourceVersion === token) details('Cannot open image', 'fileError');
  }
};
$('editor').onclose = () => {
  draft = null;
  sourceVersion++;
};
$('apply').onclick = () => {
  const input = document.createElement('canvas');
  input.width = input.height = SIZE;
  const target = drawCrop(input);
  build(draft, target);
  $('editor').close();
};
for (const key of ['scale', 'contrast']) {
  $(key).oninput = () => {
    draft[key] = +$(key).value;
    refreshCrop();
  };
}

const crop = $('crop');
let drag;
crop.onpointerdown = event => {
  crop.setPointerCapture(event.pointerId);
  drag = { x: event.clientX, y: event.clientY, dx: draft.x, dy: draft.y };
};
crop.onpointermove = event => {
  if (!crop.hasPointerCapture(event.pointerId)) return;
  draft.x = drag.dx + (event.clientX - drag.x) / crop.clientWidth;
  draft.y = drag.dy + (event.clientY - drag.y) / crop.clientHeight;
  drawCrop(crop);
};
crop.onkeydown = event => {
  if (!event.key.startsWith('Arrow')) return;
  event.preventDefault();
  const amount = event.shiftKey ? .05 : .01;
  if (event.key === 'ArrowLeft') draft.x -= amount;
  if (event.key === 'ArrowRight') draft.x += amount;
  if (event.key === 'ArrowUp') draft.y -= amount;
  if (event.key === 'ArrowDown') draft.y += amount;
  drawCrop(crop);
};

restoreSample();
