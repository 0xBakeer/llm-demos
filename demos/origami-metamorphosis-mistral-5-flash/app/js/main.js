import { Renderer } from './renderer.js';
import {
  MiuraCanopy,
  CraneFlock,
  WaterbombBloom,
  HyperbolicSaddle,
} from './origami.js';
import {
  clamp,
  lerp,
  smoothstep,
  damp,
  hexToRgb,
  normalize3,
  add3,
  sub3,
  scale3,
  cross3,
  dot3,
  lerp3,
  mat4Perspective,
  mat4LookAt,
  mat4Multiply,
} from './math.js';

/* --------------------------------------------------------------------------
   Curated palettes
   -------------------------------------------------------------------------- */

const THEMES = {
  kintsugi: {
    id: 'kintsugi',
    gallery: {
      floor: hexToRgb('#a8875f'),
      wall: hexToRgb('#c9b398'),
      ceiling: hexToRgb('#8f7658'),
      stone: hexToRgb('#a88f6f'),
      fog: hexToRgb('#c9b294'),
      sun: hexToRgb('#ffc87a'),
      ambientSky: hexToRgb('#ffe2b8'),
      ambientGround: hexToRgb('#5a422c'),
      window: hexToRgb('#ffe0a0'),
    },
    paper: {
      front: hexToRgb('#f2e6d0'),
      back: hexToRgb('#a86a18'),
      foil: hexToRgb('#ffc84a'),
      crease: hexToRgb('#7f5218'),
      edge: hexToRgb('#ffd27a'),
      foilStrength: 0.7,
      fiberStrength: 1.0,
      edgeGlow: 0.8,
      rimStrength: 1.0,
      lineAlpha: 0.35,
    },
    lines: {
      mountain: hexToRgb('#c94f3d'),
      valley: hexToRgb('#2f5fa8'),
      edge: hexToRgb('#c9a35a'),
    },
    lightDir: normalize3([-0.55, 0.8, 0.25]),
    lightIntensity: 1.15,
    exposure: 0.95,
  },
  vermilion: {
    id: 'vermilion',
    gallery: {
      floor: hexToRgb('#a89d8c'),
      wall: hexToRgb('#c9c3b7'),
      ceiling: hexToRgb('#918878'),
      stone: hexToRgb('#988a76'),
      fog: hexToRgb('#c2c9d0'),
      sun: hexToRgb('#ffedc8'),
      ambientSky: hexToRgb('#d8e4ff'),
      ambientGround: hexToRgb('#4f483e'),
      window: hexToRgb('#e8f2ff'),
    },
    paper: {
      front: hexToRgb('#f0e9dc'),
      back: hexToRgb('#162c4d'),
      foil: hexToRgb('#a82a20'),
      crease: hexToRgb('#7a241d'),
      edge: hexToRgb('#dfc49a'),
      foilStrength: 0.45,
      fiberStrength: 0.9,
      edgeGlow: 0.7,
      rimStrength: 1.0,
      lineAlpha: 0.3,
    },
    lines: {
      mountain: hexToRgb('#d94a3a'),
      valley: hexToRgb('#2b5fa8'),
      edge: hexToRgb('#b8a078'),
    },
    lightDir: normalize3([-0.45, 0.85, 0.3]),
    lightIntensity: 1.05,
    exposure: 0.9,
  },
  obsidian: {
    id: 'obsidian',
    gallery: {
      floor: hexToRgb('#191920'),
      wall: hexToRgb('#111117'),
      ceiling: hexToRgb('#08080c'),
      stone: hexToRgb('#26262e'),
      fog: hexToRgb('#0a0a10'),
      sun: hexToRgb('#9cc0ff'),
      ambientSky: hexToRgb('#18243a'),
      ambientGround: hexToRgb('#030306'),
      window: hexToRgb('#b0d4ff'),
    },
    paper: {
      front: hexToRgb('#4a4a55'),
      back: hexToRgb('#c0ccd8'),
      foil: hexToRgb('#d8f0ff'),
      crease: hexToRgb('#6f8fa8'),
      edge: hexToRgb('#7f9fbf'),
      foilStrength: 1.0,
      fiberStrength: 0.3,
      edgeGlow: 0.08,
      rimStrength: 0.15,
      lineAlpha: 0.1,
    },
    lines: {
      mountain: hexToRgb('#ff6b5a'),
      valley: hexToRgb('#6fb7ff'),
      edge: hexToRgb('#4f5f70'),
    },
    lightDir: normalize3([-0.3, 0.9, 0.2]),
    lightIntensity: 1.0,
    exposure: 0.9,
  },
};

const MODE_INFO = {
  miura: {
    index: '01',
    title: 'Miura-Ori Kinetic Canopy',
    sub: 'Rigid-fold tessellation · auxetic breath',
    phase: 0.62,
    fov: 46,
    camera: { azimuth: 0.6, elevation: 0.02, distance: 13.5, target: [0, 4.0, 0] },
  },
  crane: {
    index: '02',
    title: 'Crane Flock Awakening',
    sub: '132 washi cranes · synchronized fold & murmuration',
    phase: 0.92,
    fov: 44,
    camera: { azimuth: 0.75, elevation: 0.26, distance: 18.5, target: [0, 4.2, 0] },
  },
  waterbomb: {
    index: '03',
    title: 'Waterbomb Geodesic Bloom',
    sub: 'Auxetic dome · interlocking triangular facets',
    phase: 0.72,
    fov: 46,
    camera: { azimuth: 0.55, elevation: 0.35, distance: 13.5, target: [0, 1.9, 0] },
  },
  saddle: {
    index: '04',
    title: 'Hyperbolic Pleated Saddle',
    sub: 'Concentric accordion pleats · gravitational twist',
    phase: 0.66,
    fov: 50,
    camera: { azimuth: 0.75, elevation: 1.15, distance: 16.0, target: [0, 3.0, 0] },
  },
};

/* --------------------------------------------------------------------------
   Palette interpolation
   -------------------------------------------------------------------------- */

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = cloneValue(value[key]);
    return out;
  }
  return value;
}

function lerpValue(a, b, t) {
  if (typeof a === 'number') return lerp(a, b, t);
  if (Array.isArray(a)) {
    for (let i = 0; i < a.length; i++) a[i] = lerpValue(a[i], b[i], t);
    return a;
  }
  if (a && typeof a === 'object') {
    for (const key of Object.keys(a)) a[key] = lerpValue(a[key], b[key], t);
    return a;
  }
  return b;
}

/* --------------------------------------------------------------------------
   DOM and state
   -------------------------------------------------------------------------- */

const canvas = document.getElementById('stage');
const dock = document.getElementById('dock');
const dockToggle = document.getElementById('dock-toggle');
const phaseSlider = document.getElementById('phase');
const phaseOut = document.getElementById('phase-out');
const windSlider = document.getElementById('wind');
const windOut = document.getElementById('wind-out');
const tempoSlider = document.getElementById('tempo');
const tempoOut = document.getElementById('tempo-out');
const breatheBtn = document.getElementById('breathe');
const blueprintBtn = document.getElementById('blueprint');
const pulseBtn = document.getElementById('pulse');
const releaseBtn = document.getElementById('release');
const hideUiBtn = document.getElementById('hide-ui');
const showUiBtn = document.getElementById('show-ui');
const caption = document.getElementById('caption');
const captionIndex = document.getElementById('caption-index');
const captionTitle = document.getElementById('caption-title');
const captionSub = document.getElementById('caption-sub');
const fallback = document.getElementById('fallback');

const state = {
  mode: 'miura',
  theme: 'kintsugi',
  foldPhase: MODE_INFO.miura.phase,
  displayPhase: MODE_INFO.miura.phase,
  wind: 0.55,
  tempo: 1.0,
  autoBreathe: true,
  blueprint: false,
  released: false,
  pointer: {
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.5,
    world: [0, 2.5, 0],
    influence: 0,
    active: false,
    lastMove: -10,
  },
  pulses: [],
  time: 0,
  realTime: 0,
};

const camera = {
  azimuth: MODE_INFO.miura.camera.azimuth,
  elevation: MODE_INFO.miura.camera.elevation,
  distance: MODE_INFO.miura.camera.distance,
  azimuthGoal: MODE_INFO.miura.camera.azimuth,
  elevationGoal: MODE_INFO.miura.camera.elevation,
  distanceGoal: MODE_INFO.miura.camera.distance,
  target: [...MODE_INFO.miura.camera.target],
  targetGoal: [...MODE_INFO.miura.camera.target],
  eye: [0, 0, 0],
  forward: [0, 0, -1],
  right: [1, 0, 0],
  up: [0, 1, 0],
  viewProj: null,
  fov: (MODE_INFO.miura.fov * Math.PI) / 180,
  fovGoal: (MODE_INFO.miura.fov * Math.PI) / 180,
  near: 0.1,
  far: 120,
  lastInteraction: 0,
};

let currentPalette = cloneValue(THEMES.kintsugi);
let targetPalette = THEMES.kintsugi;

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (error) {
  console.error(error);
  if (fallback) fallback.hidden = false;
  document.body.classList.add('ready');
  throw error;
}

const modes = {
  miura: new MiuraCanopy(),
  crane: new CraneFlock(),
  waterbomb: new WaterbombBloom(),
  saddle: new HyperbolicSaddle(),
};

/* --------------------------------------------------------------------------
   UI helpers
   -------------------------------------------------------------------------- */

function updateSliderFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const pct = ((value - min) / (max - min || 1)) * 100;
  input.style.setProperty('--val', `${pct}%`);
}

function syncPhaseUI() {
  const pct = Math.round(state.foldPhase * 100);
  phaseSlider.value = String(pct);
  phaseOut.textContent = `${pct}%`;
  updateSliderFill(phaseSlider);
}

function syncWindUI() {
  const pct = Math.round(state.wind * 100);
  windSlider.value = String(pct);
  windOut.textContent = `${pct}%`;
  updateSliderFill(windSlider);
}

function syncTempoUI() {
  const pct = Math.round(state.tempo * 100);
  tempoSlider.value = String(pct);
  tempoOut.textContent = `${state.tempo.toFixed(2)}×`;
  updateSliderFill(tempoSlider);
}

function updateModeButtons() {
  for (const btn of document.querySelectorAll('[data-mode]')) {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === state.mode));
  }
}

function updateThemeButtons() {
  for (const btn of document.querySelectorAll('[data-theme]')) {
    btn.classList.toggle('active', btn.dataset.theme === state.theme);
    btn.setAttribute('aria-pressed', String(btn.dataset.theme === state.theme));
  }
}

function updateCaption() {
  const info = MODE_INFO[state.mode];
  captionIndex.textContent = info.index;
  captionTitle.textContent = info.title;
  captionSub.textContent = info.sub;
  caption.classList.remove('caption-in');
  void caption.offsetWidth;
  caption.classList.add('caption-in');
}

function updateReleaseButton() {
  const inCrane = state.mode === 'crane';
  releaseBtn.textContent = inCrane && state.released ? 'Regroup Flock' : 'Release Flock';
  releaseBtn.classList.toggle('active', inCrane && state.released);
  releaseBtn.setAttribute('aria-pressed', String(inCrane && state.released));
  releaseBtn.title = inCrane
    ? state.released
      ? 'Return the cranes to their floating lattice'
      : 'Release the cranes into a sunlit murmuration'
    : 'Switch to Crane Flock and release the flock';
}

function setMode(mode, silent = false) {
  if (!MODE_INFO[mode]) return;
  state.mode = mode;
  const info = MODE_INFO[mode];
  state.foldPhase = info.phase;
  syncPhaseUI();
  updateModeButtons();
  updateCaption();
  updateReleaseButton();

  camera.azimuthGoal = info.camera.azimuth;
  camera.elevationGoal = info.camera.elevation;
  camera.distanceGoal = info.camera.distance;
  camera.targetGoal = [...info.camera.target];
  camera.fovGoal = ((info.fov || 42) * Math.PI) / 180;
  camera.lastInteraction = state.realTime;

  if (mode === 'crane') modes.crane.setReleased(state.released);
  if (!silent) triggerPulse([0, info.camera.target[1], 0], 0.35);
}

function setTheme(theme) {
  if (!THEMES[theme]) return;
  state.theme = theme;
  targetPalette = THEMES[theme];
  document.body.dataset.theme = theme;
  updateThemeButtons();
}

function triggerPulse(origin, strength = 1) {
  state.pulses.push({
    origin: [origin[0], origin[1], origin[2]],
    start: state.time,
    strength,
  });
  if (state.pulses.length > 4) state.pulses.shift();
  if (state.mode === 'crane') modes.crane.burst(origin, strength);
}

/* --------------------------------------------------------------------------
   Pointer and camera
   -------------------------------------------------------------------------- */

let dragging = false;
let dragMoved = 0;
let dragStartTime = 0;
let lastX = 0;
let lastY = 0;
let activePointerId = null;

function updatePointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  state.pointer.x = event.clientX - rect.left;
  state.pointer.y = event.clientY - rect.top;
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  dragging = true;
  dragMoved = 0;
  dragStartTime = state.realTime;
  lastX = event.clientX;
  lastY = event.clientY;
  activePointerId = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
  updatePointerPosition(event);
  state.pointer.active = true;
  state.pointer.lastMove = state.realTime;
  camera.lastInteraction = state.realTime;
});

canvas.addEventListener('pointermove', (event) => {
  updatePointerPosition(event);
  state.pointer.active = true;
  state.pointer.lastMove = state.realTime;
  camera.lastInteraction = state.realTime;
  if (!dragging) return;
  const dx = event.clientX - lastX;
  const dy = event.clientY - lastY;
  lastX = event.clientX;
  lastY = event.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  camera.azimuthGoal -= dx * 0.005;
  camera.elevationGoal = clamp(camera.elevationGoal + dy * 0.005, -0.05, 1.25);
});

function endPointer(event) {
  if (dragging && dragMoved < 6 && state.realTime - dragStartTime < 0.35) {
    triggerPulse(state.pointer.world, 1.0);
  }
  dragging = false;
  if (activePointerId !== null && canvas.hasPointerCapture(activePointerId)) {
    canvas.releasePointerCapture(activePointerId);
  }
  activePointerId = null;
  if (event && event.pointerType !== 'mouse') state.pointer.active = false;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  state.pointer.active = false;
  dragging = false;
});

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    camera.distanceGoal = clamp(camera.distanceGoal * Math.exp(event.deltaY * 0.0012), 5.5, 18);
    camera.lastInteraction = state.realTime;
  },
  { passive: false },
);

function updateCamera(dt) {
  const idle = smoothstep(2.5, 5.0, state.realTime - camera.lastInteraction);
  const swayX = Math.sin(state.realTime * 0.12) * 0.035 * idle;
  const swayY = Math.sin(state.realTime * 0.17 + 1.3) * 0.018 * idle;

  camera.azimuth = damp(camera.azimuth, camera.azimuthGoal + swayX, 4.0, dt);
  camera.elevation = damp(camera.elevation, camera.elevationGoal + swayY, 4.0, dt);
  camera.distance = damp(camera.distance, camera.distanceGoal, 4.0, dt);
  camera.fov = damp(camera.fov, camera.fovGoal, 3.0, dt);
  camera.target = lerp3(camera.target, camera.targetGoal, 1 - Math.exp(-3.0 * dt));

  const ce = Math.cos(camera.elevation);
  const se = Math.sin(camera.elevation);
  camera.eye = [
    camera.target[0] + camera.distance * ce * Math.sin(camera.azimuth),
    camera.target[1] + camera.distance * se,
    camera.target[2] + camera.distance * ce * Math.cos(camera.azimuth),
  ];
  camera.forward = normalize3(sub3(camera.target, camera.eye));
  camera.right = normalize3(cross3(camera.forward, [0, 1, 0]));
  camera.up = cross3(camera.right, camera.forward);

  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  const aspect = width / Math.max(1, height);
  const proj = mat4Perspective(camera.fov, aspect, camera.near, camera.far);
  // Lens shift keeps the sculpture in the open gallery space beside the dock.
  proj[8] = window.innerWidth > 900 ? 0.24 : 0;
  const view = mat4LookAt(camera.eye, camera.target, [0, 1, 0]);
  camera.viewProj = mat4Multiply(proj, view);
}

function updatePointerWorld(dt) {
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  const ndcX = (state.pointer.x / Math.max(1, width)) * 2 - 1;
  const ndcY = 1 - (state.pointer.y / Math.max(1, height)) * 2;
  const tanHalf = Math.tan(camera.fov * 0.5);
  const aspect = width / Math.max(1, height);
  const rayDir = normalize3(
    add3(
      camera.forward,
      add3(
        scale3(camera.right, ndcX * tanHalf * aspect),
        scale3(camera.up, ndcY * tanHalf),
      ),
    ),
  );
  const denom = dot3(rayDir, camera.forward);
  const t =
    denom > 1e-4
      ? dot3(sub3(camera.target, camera.eye), camera.forward) / denom
      : camera.distance;
  state.pointer.world = add3(camera.eye, scale3(rayDir, Math.max(0.1, t)));

  const recentlyMoved =
    state.pointer.active && state.realTime - state.pointer.lastMove < 1.4;
  state.pointer.influence = damp(
    state.pointer.influence,
    recentlyMoved ? 1 : 0,
    3.5,
    dt,
  );
}

/* --------------------------------------------------------------------------
   UI wiring
   -------------------------------------------------------------------------- */

for (const btn of document.querySelectorAll('[data-mode]')) {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
}
for (const btn of document.querySelectorAll('[data-theme]')) {
  btn.addEventListener('click', () => setTheme(btn.dataset.theme));
}

phaseSlider.addEventListener('input', () => {
  state.foldPhase = Number(phaseSlider.value) / 100;
  phaseOut.textContent = `${Math.round(state.foldPhase * 100)}%`;
  updateSliderFill(phaseSlider);
});
windSlider.addEventListener('input', () => {
  state.wind = Number(windSlider.value) / 100;
  windOut.textContent = `${Math.round(state.wind * 100)}%`;
  updateSliderFill(windSlider);
});
tempoSlider.addEventListener('input', () => {
  state.tempo = Number(tempoSlider.value) / 100;
  tempoOut.textContent = `${state.tempo.toFixed(2)}×`;
  updateSliderFill(tempoSlider);
});

breatheBtn.addEventListener('click', () => {
  state.autoBreathe = !state.autoBreathe;
  breatheBtn.classList.toggle('active', state.autoBreathe);
  breatheBtn.setAttribute('aria-pressed', String(state.autoBreathe));
});
blueprintBtn.addEventListener('click', () => {
  state.blueprint = !state.blueprint;
  blueprintBtn.classList.toggle('active', state.blueprint);
  blueprintBtn.setAttribute('aria-pressed', String(state.blueprint));
});

pulseBtn.addEventListener('click', () => {
  const origin = state.pointer.active ? state.pointer.world : [0, camera.target[1], 0];
  triggerPulse(origin, 1.0);
});

releaseBtn.addEventListener('click', () => {
  if (state.mode !== 'crane') {
    setMode('crane');
    state.released = true;
    modes.crane.setReleased(true);
  } else {
    state.released = !state.released;
    modes.crane.setReleased(state.released);
  }
  updateReleaseButton();
});

hideUiBtn.addEventListener('click', () => {
  document.body.classList.add('ui-hidden');
  showUiBtn.focus();
});
showUiBtn.addEventListener('click', () => {
  document.body.classList.remove('ui-hidden');
});

dockToggle.addEventListener('click', () => {
  dock.classList.toggle('collapsed');
  const collapsed = dock.classList.contains('collapsed');
  dockToggle.setAttribute('aria-expanded', String(!collapsed));
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('ui-hidden')) {
    document.body.classList.remove('ui-hidden');
  }
  if ((event.key === 'h' || event.key === 'H') && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
      document.body.classList.toggle('ui-hidden');
    }
  }
});

window.addEventListener('resize', () => renderer.resize());

/* --------------------------------------------------------------------------
   Initial UI state
   -------------------------------------------------------------------------- */

document.body.dataset.theme = state.theme;
setMode('miura', true);
setTheme('kintsugi');
syncPhaseUI();
syncWindUI();
syncTempoUI();
breatheBtn.classList.toggle('active', state.autoBreathe);
breatheBtn.setAttribute('aria-pressed', String(state.autoBreathe));
blueprintBtn.classList.toggle('active', state.blueprint);
blueprintBtn.setAttribute('aria-pressed', String(state.blueprint));
updateReleaseButton();

/* --------------------------------------------------------------------------
   Animation loop
   -------------------------------------------------------------------------- */

let last = performance.now();
let firstFrame = true;

function frame(now) {
  const dtReal = Math.min((now - last) / 1000, 0.05);
  last = now;
  state.realTime += dtReal;
  const dtSim = dtReal * state.tempo;
  state.time += dtSim;

  lerpValue(currentPalette, targetPalette, 1 - Math.exp(-dtReal * 2.2));

  const breathe = state.autoBreathe ? 0.1 * Math.sin(state.time * 0.55) : 0;
  const targetPhase = clamp(state.foldPhase + breathe, 0, 1);
  state.displayPhase = damp(state.displayPhase, targetPhase, 5.0, dtReal);

  updateCamera(dtReal);
  updatePointerWorld(dtReal);

  state.pulses = state.pulses.filter((p) => state.time - p.start < 4.2);
  if (state.mode === 'crane') modes.crane.setReleased(state.released);

  const mode = modes[state.mode];
  const scene = mode.update(
    {
      phase: state.displayPhase,
      wind: state.wind,
      pointer: state.pointer.world,
      pointerInfluence: state.pointer.influence,
      pulses: state.pulses,
      time: state.time,
      dt: dtSim,
      blueprint: state.blueprint,
      released: state.released,
    },
    state.time,
    dtSim,
  );

  renderer.render({
    mesh: scene.mesh,
    lines: scene.lines,
    viewProj: camera.viewProj,
    cameraPos: camera.eye,
    palette: currentPalette,
    time: state.time,
    blueprint: state.blueprint,
    lineAlpha: currentPalette.lineAlpha,
  });

  if (firstFrame) {
    firstFrame = false;
    document.body.classList.add('ready');
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
