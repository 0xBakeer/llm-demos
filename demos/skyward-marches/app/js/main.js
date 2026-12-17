import {
  V, clamp, lerp, smooth, smoother, rng, mat4, identity, multiply,
  perspective, lookAt, composeBasis, transformPoint, transformDir,
  cameraAngles, basisFromAngles, frustumPlanes, outsideFrustum, catmull,
} from './math.js';
import { M, VoxelGrid, color, glow, kind, buildVoxelMeshes, createCubeData } from './voxel.js';
import { buildWorld } from './world.js';
import { buildDragon, dragonBasis, segment as dragonSegment } from './dragon.js';
import { createAtlas } from './atlas.js';
import { createProgram, uniforms, buffer, attribute } from './gl.js';
import * as SH from './shaders.js';

const canvas = document.getElementById('stage');
const fallback = document.getElementById('fallback');
const coarse = matchMedia('(pointer: coarse)').matches;
const gl = canvas.getContext('webgl2', {
  antialias: false,
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});
if (!gl) {
  fallback.style.display = 'flex';
  throw new Error('WebGL2 unavailable');
}

const params = new URLSearchParams(location.search);
const fixedQuality = params.has('q');
const noAdapt = params.get('noadapt') === '1';
let paused = params.get('pause') === '1';
let simT = Math.max(0, parseFloat(params.get('t')) || 0);
let tourT = simT;

const programs = {
  sky: createProgram(gl, SH.FULLSCREEN_VS, SH.SKY_FS),
  static: createProgram(gl, SH.STATIC_VS, SH.STATIC_FS),
  dynamic: createProgram(gl, SH.DYNAMIC_VS, SH.DYNAMIC_FS),
  cloud: createProgram(gl, SH.CLOUD_VS, SH.CLOUD_FS),
  cloudSea: createProgram(gl, SH.CLOUD_SEA_VS, SH.CLOUD_SEA_FS),
};
const u = {
  sky: uniforms(gl, programs.sky),
  static: uniforms(gl, programs.static),
  dynamic: uniforms(gl, programs.dynamic),
  cloud: uniforms(gl, programs.cloud),
  cloudSea: uniforms(gl, programs.cloudSea),
};
const fullscreenVAO = gl.createVertexArray();

function uploadMesh(desc) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  buffer(gl, desc.vertices);
  attribute(gl, 0, 3, 48, 0);
  attribute(gl, 1, 3, 48, 12);
  attribute(gl, 2, 3, 48, 24);
  attribute(gl, 3, 1, 48, 36);
  attribute(gl, 4, 1, 48, 40);
  attribute(gl, 5, 1, 48, 44);
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, desc.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: desc.indices.length, center: desc.center, radius: desc.radius, faces: desc.faces };
}

const cloudBankMeshes = [];
const cloudBankModel = mat4();
let cloudBankParts = 0, cloudBankFaces = 0;
const generationStart = performance.now();
const world = buildWorld();
const chunks = [];
let totalFaces = 0;
for (const grid of world.grids) {
  const built = buildVoxelMeshes(grid);
  totalFaces += built.totalFaces;
  for (const desc of built.meshes) {
    chunks.push({ ...uploadMesh(desc), grid: grid.name });
  }
}
const shipMeshes = {};
for (const [type, grid] of Object.entries(world.shipModels)) {
  const built = buildVoxelMeshes(grid, 0);
  shipMeshes[type] = built.meshes.map(uploadMesh);
  totalFaces += built.totalFaces;
}
for (const bank of world.cloudBanks) {
  const grid = buildCloudBankGrid(bank);
  const built = buildVoxelMeshes(grid, 0, 0.55);
  cloudBankMeshes.push({ bank, meshes: built.meshes.map(uploadMesh) });
  cloudBankParts += grid.cells.length;
  cloudBankFaces += built.totalFaces;
  totalFaces += built.totalFaces;
}
const generationMs = performance.now() - generationStart;

const MAX_BOXES = 6000;
const BOX_FLOATS = 15;
const boxData = new Float32Array(MAX_BOXES * BOX_FLOATS);
let boxCount = 0;
const boxVAO = gl.createVertexArray();
gl.bindVertexArray(boxVAO);
buffer(gl, createCubeData());
attribute(gl, 0, 3, 24, 0);
attribute(gl, 1, 3, 24, 12);
const boxVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, boxVBO);
gl.bufferData(gl.ARRAY_BUFFER, boxData.byteLength, gl.DYNAMIC_DRAW);
attribute(gl, 2, 3, 60, 0, 1);
attribute(gl, 3, 3, 60, 12, 1);
attribute(gl, 4, 4, 60, 24, 1);
attribute(gl, 5, 3, 60, 40, 1);
attribute(gl, 6, 2, 60, 52, 1);
gl.bindVertexArray(null);

function addBox(position, scale, mat, rotation = [0, 0, 0], alpha = 1, glowOverride = null, kindOverride = null) {
  if (boxCount >= MAX_BOXES) return;
  const c = typeof mat === 'number' ? color(mat) : mat;
  const g = glowOverride === null ? (typeof mat === 'number' ? glow(mat) : 0) : glowOverride;
  const k = kindOverride === null ? (typeof mat === 'number' ? kind(mat) : 0) : kindOverride;
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  const o = boxCount * BOX_FLOATS;
  boxData[o] = position[0]; boxData[o + 1] = position[1]; boxData[o + 2] = position[2];
  boxData[o + 3] = s[0]; boxData[o + 4] = s[1]; boxData[o + 5] = s[2];
  boxData[o + 6] = c[0]; boxData[o + 7] = c[1]; boxData[o + 8] = c[2]; boxData[o + 9] = alpha;
  boxData[o + 10] = rotation[0]; boxData[o + 11] = rotation[1]; boxData[o + 12] = rotation[2];
  boxData[o + 13] = g; boxData[o + 14] = k;
  boxCount++;
}

const cloudStride = 12;
const cloudData = new Float32Array(world.clouds.length * cloudStride);
world.clouds.forEach((cloud, i) => {
  const o = i * cloudStride;
  cloudData.set(cloud.pos, o);
  cloudData.set(cloud.size, o + 3);
  cloudData.set(cloud.color, o + 5);
  cloudData[o + 8] = cloud.alpha;
  cloudData[o + 9] = cloud.phase;
  cloudData[o + 10] = cloud.speed;
  cloudData[o + 11] = cloud.kind;
});
const cloudVAO = gl.createVertexArray();
gl.bindVertexArray(cloudVAO);
buffer(gl, cloudData);
attribute(gl, 0, 3, 48, 0, 1);
attribute(gl, 1, 2, 48, 12, 1);
attribute(gl, 2, 4, 48, 20, 1);
attribute(gl, 3, 3, 48, 36, 1);
buffer(gl, new Float32Array([
  -1, -1, 1, -1, 1, 1,
  -1, -1, 1, 1, -1, 1,
]));
attribute(gl, 4, 2, 8, 0, 0);
gl.bindVertexArray(null);

const cloudSeaVAO = gl.createVertexArray();
gl.bindVertexArray(cloudSeaVAO);
buffer(gl, new Float32Array([
  -1, -1, 1, -1, 1, 1,
  -1, -1, 1, 1, -1, 1,
]));
attribute(gl, 0, 2, 8, 0, 0);
gl.bindVertexArray(null);

const quality = {
  scale: fixedQuality ? clamp(parseFloat(params.get('q')) || 1, 0.45, 1.25) : (coarse ? 0.85 : 1.0),
  cloudFraction: 0.85,
  particleFraction: 0.85,
  maxDistance: 2200,
};

function resize() {
  const dprCap = coarse ? 1.25 : 1.5;
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  const cw = Math.max(2, canvas.clientWidth), ch = Math.max(2, canvas.clientHeight);
  let w = Math.max(2, Math.floor(cw * dpr * quality.scale));
  let h = Math.max(2, Math.floor(ch * dpr * quality.scale));
  const maxPixels = coarse ? 1500000 : 2800000;
  if (w * h > maxPixels) {
    const k = Math.sqrt(maxPixels / (w * h));
    w = Math.floor(w * k); h = Math.floor(h * k);
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
  }
}
window.addEventListener('resize', resize);
resize();

const DAYLIGHT = [
  {
    name: 'Golden hour', top: [0.20, 0.44, 0.68], horizon: [0.95, 0.75, 0.54], lower: [0.16, 0.30, 0.43],
    fog: [0.58, 0.70, 0.78], sunColor: [1.0, 0.80, 0.55], sunDir: [-0.48, 0.72, 0.38],
    cloudWarm: [1.0, 0.72, 0.38],
    ambient: 0.44, glowBoost: 0.65, fogDensity: 0.0010, aurora: 0.0,
  },
  {
    name: 'High day', top: [0.20, 0.48, 0.75], horizon: [0.72, 0.84, 0.90], lower: [0.28, 0.46, 0.60],
    fog: [0.62, 0.76, 0.84], sunColor: [1.0, 0.96, 0.86], sunDir: [0.35, 0.82, 0.30],
    cloudWarm: [1.0, 0.93, 0.74],
    ambient: 0.54, glowBoost: 0.35, fogDensity: 0.00085, aurora: 0.0,
  },
  {
    name: 'Blue hour', top: [0.025, 0.065, 0.16], horizon: [0.18, 0.29, 0.43], lower: [0.055, 0.12, 0.22],
    fog: [0.13, 0.23, 0.35], sunColor: [0.45, 0.62, 1.0], sunDir: [-0.35, 0.50, -0.45],
    cloudWarm: [0.95, 0.46, 0.24],
    ambient: 0.34, glowBoost: 1.35, fogDensity: 0.00105, aurora: 1.0,
  },
  {
    name: 'Rose dawn', top: [0.22, 0.30, 0.52], horizon: [0.94, 0.52, 0.36], lower: [0.20, 0.23, 0.36],
    fog: [0.48, 0.48, 0.60], sunColor: [1.0, 0.55, 0.32], sunDir: [-0.72, 0.38, 0.25],
    cloudWarm: [1.0, 0.55, 0.32],
    ambient: 0.42, glowBoost: 0.90, fogDensity: 0.0010, aurora: 0.0,
  },
];
function copyLight(source) {
  return {
    ...source,
    top: source.top.slice(), horizon: source.horizon.slice(), lower: source.lower.slice(),
    fog: source.fog.slice(), sunColor: source.sunColor.slice(), sunDir: source.sunDir.slice(),
    cloudWarm: source.cloudWarm.slice(),
  };
}
let daylightIndex = clamp(parseInt(params.get('light')) || 0, 0, DAYLIGHT.length - 1);
let daylightTarget = DAYLIGHT[daylightIndex];
let daylightCurrent = copyLight(daylightTarget);

const TOURS = [
  { name: 'Ivory Crown', duration: 14, from: [142, 104, 178], to: [118, 88, 148], targetFrom: [10, 35, -5], targetTo: [0, 43, -12], fov: 50, roll: -0.018 },
  { name: 'The Skybridge', duration: 11, from: [178, 68, 72], to: [112, 52, 38], targetFrom: [90, 38, -4], targetTo: [80, 38, -8], fov: 52, roll: -0.045 },
  { name: 'The Ivory Stair', duration: 13, from: [58, 48, 82], to: [28, 108, 52], targetFrom: [0, 60, -18], targetTo: [0, 78, -24], fov: 50, roll: 0.035 },
  { name: 'Cloudfall', duration: 12, from: [-82, 38, 100], to: [-58, -42, 78], targetFrom: [-35, 5, 43], targetTo: [-42, -48, 50], fov: 55, roll: 0.075 },
  { name: 'The Hanging Gardens', duration: 11, from: [-45, -68, 58], to: [28, -62, 38], targetFrom: [0, -32, 22], targetTo: [0, -24, 2], fov: 58, roll: -0.055 },
  { name: 'Highreach Citadel', duration: 12, from: [70, 230, 20], to: [265, 175, -55], targetFrom: [210, 145, -170], targetTo: [225, 148, -170], fov: 50, roll: 0.025 },
  { name: 'Crown Beyond Clouds', duration: 12, from: [290, 260, -70], to: [360, 250, -300], targetFrom: [470, 160, -390], targetTo: [470, 160, -390], fov: 52, roll: -0.025 },
  { name: 'Westwood Orchards', duration: 10, from: [-90, 90, 10], to: [-140, 75, -40], targetFrom: [-170, 60, -90], targetTo: [-170, 62, -90], fov: 50, roll: -0.04 },
  { name: 'The Ruined Observatory', duration: 12, from: [420, 110, 260], to: [370, 85, 220], targetFrom: [330, 82, 170], targetTo: [330, 82, 170], fov: 48, roll: 0.03 },
  { name: 'Copperhaven', duration: 13, from: [395, 150, 415], to: [475, 135, 440], targetFrom: [545, 115, 325], targetTo: [555, 118, 340], fov: 52, roll: -0.035 },
  { name: 'The Atlas Revealed', duration: 16, from: [260, 180, 280], to: [142, 104, 178], targetFrom: [0, 60, 0], targetTo: [10, 35, -5], fov: 50, roll: -0.02 },
];
const tourDuration = TOURS.reduce((sum, shot) => sum + shot.duration, 0);
let tourIndex = 0;
let mode = params.get('free') === '1' ? 'free' : 'tour';
let cameraPos = TOURS[0].from.slice();
let cameraTarget = TOURS[0].targetFrom.slice();
let freePos = cameraPos.slice();
let freeAngles = cameraAngles(cameraPos, cameraTarget);
let velocity = [0, 0, 0];
let navigation = null;
let atlasOpen = false;
let atlasDestinations = [];
let currentLandmark = 0;
let currentRoll = 0;
let fov = TOURS[0].fov * Math.PI / 180;
let boostPulse = 0;
let touchCruise = false;
let touchClimb = 0;
let discovered = false;
let discoveryStarted = -100;
let discoveryAmount = 0;
let uiHidden = false;
let toastUntil = -1;
let drawCalls = 0;

const RIDE_LAUNCH = [150, 128, 190];
const ride = {
  pos: RIDE_LAUNCH.slice(), angles: cameraAngles(RIDE_LAUNCH, [0, 58, 0]),
  speed: 20, vertical: 0, bank: 0, wingPhase: 2.6, boost: 0,
  wake: [], wakeAccumulator: 0, parts: 0,
  cameraPos: RIDE_LAUNCH.slice(), cameraTarget: [0, 58, 0],
};

const COURIER_POINTS = [
  [115, 110, 135], [70, 95, 80], [105, 78, 20],
  [160, 115, -20], [245, 160, -70], [315, 190, -190],
];
function makeCourierGates() {
  return COURIER_POINTS.map((center, i) => {
    const incoming = i > 0 ? V.norm(V.sub(center, COURIER_POINTS[i - 1])) : null;
    const outgoing = i < COURIER_POINTS.length - 1 ? V.norm(V.sub(COURIER_POINTS[i + 1], center)) : null;
    const normal = incoming && outgoing ? V.norm(V.add(incoming, outgoing)) : (incoming || outgoing);
    return { center: center.slice(), normal, radius: 24, flash: 0 };
  });
}
const courier = {
  active: false, complete: false, elapsed: 0, finishTime: 0, nextGate: 0,
  gates: makeCourierGates(), start: [0, 0, 0], streamers: [], parts: 0,
};
courier.start = V.add(courier.gates[0].center, V.scale(courier.gates[0].normal, -42));

const view = mat4(), projection = mat4(), viewProj = mat4(), identityMatrix = mat4();
let planes = [];
let cameraForward = [0, 0, -1], cameraRight = [1, 0, 0], cameraUp = [0, 1, 0];
const shipStates = [];

const keys = new Set();
const touchButtons = { climb: false, dive: false, boost: false };
const pointers = new Map();
let lookDX = 0, lookDY = 0;
let twoFingerY = null;
let lastTap = 0, lastTapX = 0, lastTapY = 0;

const toast = document.getElementById('toast');
const discoveryElement = document.getElementById('discovery');
const modeName = document.getElementById('mode-name');
const placeName = document.getElementById('place-name');
const altitude = document.getElementById('altitude');
const rideButton = document.getElementById('ride-button');
const courierButton = document.getElementById('courier-button');
const courierArrow = document.getElementById('courier-arrow');
const courierText = document.getElementById('courier-text');
const atlasButton = document.getElementById('atlas-button');
const atlasPanel = document.getElementById('atlas-panel');
const atlasMap = document.getElementById('atlas-map');
const atlasList = document.getElementById('atlas-destinations');
const atlasPosition = document.getElementById('atlas-position');
const atlasClose = document.getElementById('atlas-close');
const atlasCancel = document.getElementById('atlas-cancel');
const cloudTransition = document.getElementById('cloud-transition');
const atlasChart = createAtlas(world);
let atlasPreviousFocus = null;
let rideButtonRiding = null;
let courierButtonState = '';

function showToast(text, duration = 2.5) {
  toast.textContent = text;
  toast.classList.add('visible');
  toastUntil = simT + duration;
}

function setUIHidden(hidden) {
  if (hidden && atlasOpen) closeAtlas();
  uiHidden = hidden;
  document.body.classList.toggle('ui-hidden', hidden);
}

function setCloudOpacity(value) {
  cloudTransition.style.opacity = String(clamp(value, 0, 1));
}

function hideCloudTransition() {
  setCloudOpacity(0);
}

function updateAtlasPosition() {
  if (!atlasOpen) return;
  const point = atlasChart.project(cameraPos);
  const player = document.getElementById('atlas-player');
  if (player) {
    const heading = Math.atan2(cameraForward[0], -cameraForward[2]) * 180 / Math.PI;
    player.setAttribute('transform', `translate(${point[0].toFixed(2)} ${point[1].toFixed(2)}) rotate(${heading.toFixed(2)})`);
  }
  atlasPosition.textContent = `X ${Math.round(cameraPos[0])} · Z ${Math.round(cameraPos[2])} · ALT ${Math.round(cameraPos[1])}`;
  atlasCancel.hidden = !navigation;
}

function selectAtlasDestination(index) {
  const destination = atlasDestinations.find(entry => entry.index === index);
  if (!destination) return;
  for (const element of atlasMap.querySelectorAll('.atlas-destination')) {
    element.classList.toggle('selected', Number(element.dataset.landmark) === index);
  }
  for (const element of atlasList.querySelectorAll('button')) {
    element.classList.toggle('selected', Number(element.dataset.landmark) === index);
  }
  const route = document.getElementById('atlas-route');
  if (route) {
    const from = atlasChart.project(cameraPos);
    route.setAttribute('x1', from[0].toFixed(2));
    route.setAttribute('y1', from[1].toFixed(2));
    route.setAttribute('x2', destination.viewPoint[0].toFixed(2));
    route.setAttribute('y2', destination.viewPoint[1].toFixed(2));
    route.style.display = 'inline';
  }
}

function renderAtlas() {
  const model = atlasChart.render(discovered, cameraPos, cameraForward);
  atlasDestinations = model.destinations;
  atlasMap.innerHTML = model.svg;
  atlasList.innerHTML = atlasDestinations.map(destination =>
    `<button class="atlas-destination-button" type="button" data-landmark="${destination.index}"><span>${destination.index + 1}</span>${destination.name}</button>`,
  ).join('');
  for (const element of atlasMap.querySelectorAll('[data-landmark]')) {
    const index = Number(element.dataset.landmark);
    element.addEventListener('click', () => goLandmark(index));
    element.addEventListener('mouseenter', () => selectAtlasDestination(index));
    element.addEventListener('focus', () => selectAtlasDestination(index));
    element.addEventListener('keydown', event => {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        event.stopPropagation();
        goLandmark(index);
      }
    });
  }
  for (const element of atlasList.querySelectorAll('button')) {
    const index = Number(element.dataset.landmark);
    element.addEventListener('click', () => goLandmark(index));
    element.addEventListener('mouseenter', () => selectAtlasDestination(index));
    element.addEventListener('focus', () => selectAtlasDestination(index));
  }
  updateAtlasPosition();
}

function openAtlas() {
  if (courier.active) {
    showToast('Courier active · J to leave before opening Atlas');
    return;
  }
  if (atlasOpen) { closeAtlas(); return; }
  if (uiHidden) setUIHidden(false);
  atlasOpen = true;
  atlasPreviousFocus = document.activeElement;
  atlasPanel.hidden = false;
  atlasButton.setAttribute('aria-expanded', 'true');
  document.body.classList.add('atlas-open');
  renderAtlas();
  update(0);
  atlasClose.focus();
}

function closeAtlas() {
  if (!atlasOpen) return;
  atlasOpen = false;
  atlasPanel.hidden = true;
  atlasButton.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('atlas-open');
  if (atlasPreviousFocus && atlasPreviousFocus.isConnected) atlasPreviousFocus.focus();
  update(0);
}

function toggleAtlas() {
  if (atlasOpen) closeAtlas();
  else openAtlas();
}

function formatCourierTime(seconds) {
  return `${seconds.toFixed(1)}s`;
}

function updateCourierUI() {
  if (!courier.active) return;
  courierArrow.style.opacity = courier.complete ? '0' : '1';
  if (courier.complete) {
    courierText.textContent = `FINISH ${formatCourierTime(courier.finishTime)} · J REPLAY · G EXIT`;
    return;
  }
  const gate = courier.gates[courier.nextGate];
  const toGate = V.sub(gate.center, cameraPos);
  const angle = Math.atan2(V.dot(toGate, cameraRight), V.dot(toGate, cameraForward));
  const distance = Math.round(V.dist(ride.pos, gate.center));
  courierArrow.style.transform = `rotate(${angle}rad)`;
  courierText.textContent = `GATE ${courier.nextGate + 1}/${courier.gates.length} · ${formatCourierTime(courier.elapsed)} · ${distance}m`;
}

function updateModeUI() {
  const riding = mode === 'ride';
  modeName.textContent = navigation ? 'Navigating' : (courier.active ? (courier.complete ? 'Courier complete' : 'Dragon courier') : (mode === 'tour' ? 'Aerial tour' : (riding ? 'Dragon ride' : 'Free flight')));
  if (courier.active) placeName.textContent = courier.complete ? `Finish · ${formatCourierTime(courier.finishTime)}` : `Gate ${courier.nextGate + 1} of ${courier.gates.length}`;
  else if (mode === 'tour') placeName.textContent = TOURS[tourIndex].name;
  else if (navigation) placeName.textContent = world.landmarks[navigation.landmark].name;
  else {
    let nearest = null, nearestDistance = Infinity;
    for (let i = 0; i < world.landmarks.length; i++) {
      const landmark = world.landmarks[i];
      if (landmark.hidden && !discovered) continue;
      const d = V.dist(cameraPos, landmark.target);
      if (d < nearestDistance) { nearestDistance = d; nearest = landmark; }
    }
    placeName.textContent = nearest && nearestDistance < 190 ? nearest.name : 'The open sky';
  }
  if (rideButtonRiding !== riding) {
    rideButton.innerHTML = riding ? 'Dismount <span>G</span>' : 'Ride <span>G</span>';
    rideButton.title = riding ? 'Dismount the dragon (G) · J for courier' : 'Ride the sky dragon (G) · J for courier';
    rideButton.setAttribute('aria-pressed', String(riding));
    rideButtonRiding = riding;
  }
  const courierState = courier.active ? (courier.complete ? 'replay' : 'leave') : 'start';
  if (courierButtonState !== courierState) {
    courierButton.innerHTML = courierState === 'replay' ? 'Replay <span>J</span>' : (courierState === 'leave' ? 'Leave <span>J</span>' : 'Courier <span>J</span>');
    courierButton.title = courierState === 'replay' ? 'Replay the courier run (J)' : (courierState === 'leave' ? 'Leave the courier run (J)' : 'Start the dragon courier run (J)');
    courierButton.setAttribute('aria-pressed', String(courier.active));
    courierButtonState = courierState;
  }
  rideButton.classList.toggle('active', riding);
  courierButton.classList.toggle('active', courier.active);
  document.body.classList.toggle('riding', riding);
  document.body.classList.toggle('courier', courier.active);
  document.body.classList.toggle('courier-complete', courier.active && courier.complete);
  altitude.textContent = String(Math.round(cameraPos[1])).padStart(3, '0');
  updateCourierUI();
  if (simT > toastUntil) toast.classList.remove('visible');
  if (discovered && simT - discoveryStarted > 9) discoveryElement.classList.remove('visible');
  updateAtlasPosition();
}

function clearCourier() {
  courier.active = false;
  courier.complete = false;
  courier.elapsed = 0;
  courier.finishTime = 0;
  courier.nextGate = 0;
  courier.streamers.length = 0;
  courier.parts = 0;
  for (const gate of courier.gates) gate.flash = 0;
}

function startCourier() {
  if (atlasOpen) closeAtlas();
  hideCloudTransition();
  if (mode !== 'ride') enterRide();
  courier.active = true;
  courier.complete = false;
  courier.elapsed = 0;
  courier.finishTime = 0;
  courier.nextGate = 0;
  courier.streamers.length = 0;
  for (const gate of courier.gates) gate.flash = 0;
  ride.pos = courier.start.slice();
  ride.angles = cameraAngles(courier.start, courier.gates[0].center);
  ride.speed = 20;
  ride.vertical = 0;
  ride.bank = 0;
  ride.wingPhase = 2.6;
  ride.boost = 0;
  ride.wake.length = 0;
  ride.wakeAccumulator = 0;
  mode = 'ride';
  navigation = null;
  lookDX = 0;
  lookDY = 0;
  touchClimb = 0;
  boostPulse = 0;
  resetRideCamera();
  showToast('Courier run · follow the gold hoops · J to leave', 3.5);
  update(0);
}

function stopCourier() {
  if (!courier.active) return;
  clearCourier();
  showToast('Courier left · normal riding · J to restart', 2.5);
  update(0);
}

function toggleCourier() {
  if (courier.active && !courier.complete) stopCourier();
  else startCourier();
}

function completeCourier() {
  courier.complete = true;
  courier.finishTime = courier.elapsed;
  const random = rng(7305);
  const colors = [M.BANNER_RED, M.BANNER_GOLD, M.CRYSTAL_CYAN, M.CRYSTAL_PINK, M.DRAGON_LIGHT, M.MEMBRANE_LIGHT];
  const finish = courier.gates[courier.gates.length - 1].center;
  for (let i = 0; i < 140; i++) {
    const direction = V.norm([random() - 0.5, random() - 0.5, random() - 0.5]);
    const origin = i % 2 ? ride.pos : finish;
    const speed = 8 + random() * 18;
    const life = 2.2 + random() * 1.8;
    courier.streamers.push({
      pos: V.add(origin, V.scale(direction, 2 + random() * 4)),
      vel: V.add(V.scale(direction, speed), [0, 5 + random() * 5, 0]),
      life, maxLife: life, size: 0.22 + random() * 0.45,
      spin: random() * Math.PI * 2, color: colors[i % colors.length],
    });
  }
  showToast(`Course complete · ${formatCourierTime(courier.finishTime)} · J replay · G exit`, 6);
}

function updateCourier(dt, previousPos) {
  if (!courier.active) return;
  for (const gate of courier.gates) gate.flash = Math.max(0, gate.flash - dt * 1.25);
  for (let i = courier.streamers.length - 1; i >= 0; i--) {
    const particle = courier.streamers[i];
    particle.life -= dt;
    if (particle.life <= 0) { courier.streamers.splice(i, 1); continue; }
    particle.pos = V.add(particle.pos, V.scale(particle.vel, dt));
    particle.vel = V.add(V.scale(particle.vel, Math.exp(-dt * 0.35)), [0, -4 * dt, 0]);
  }
  if (courier.complete) return;
  courier.elapsed += dt;
  const gate = courier.gates[courier.nextGate];
  const previousSide = V.dot(V.sub(previousPos, gate.center), gate.normal);
  const currentSide = V.dot(V.sub(ride.pos, gate.center), gate.normal);
  if (previousSide !== currentSide && previousSide * currentSide <= 0) {
    const t = previousSide / (previousSide - currentSide);
    const crossing = V.lerp(previousPos, ride.pos, t);
    if (V.dist(crossing, gate.center) <= gate.radius) {
      const cleared = courier.nextGate + 1;
      gate.flash = 1;
      courier.nextGate++;
      if (courier.nextGate >= courier.gates.length) completeCourier();
      else showToast(`Gate ${cleared} / ${courier.gates.length} cleared · ${formatCourierTime(courier.elapsed)}`, 1.2);
    }
  }
}

function enterRide() {
  if (atlasOpen) closeAtlas();
  hideCloudTransition();
  clearCourier();
  ride.pos = RIDE_LAUNCH.slice();
  ride.angles = cameraAngles(RIDE_LAUNCH, [0, 58, 0]);
  ride.speed = 20;
  ride.vertical = 0;
  ride.bank = 0;
  ride.wingPhase = 2.6;
  ride.boost = 0;
  ride.wake.length = 0;
  ride.wakeAccumulator = 0;
  mode = 'ride';
  navigation = null;
  lookDX = 0;
  lookDY = 0;
  touchClimb = 0;
  boostPulse = 0;
  resetRideCamera();
  showToast('Dragon ride · WASD steer · Space/C lift/dive · Shift boost · J courier · G dismount', 4.5);
  update(0);
}

function dismountRide() {
  if (atlasOpen) closeAtlas();
  hideCloudTransition();
  if (mode !== 'ride') return;
  const basis = basisFromAngles(ride.angles.yaw, ride.angles.pitch);
  const candidates = [
    V.add(ride.pos, [0, 12, 0]),
    V.add(ride.pos, V.add(V.scale(basis.forward, -14), [0, 10, 0])),
    V.add(ride.pos, V.add(V.scale(basis.right, 12), [0, 8, 0])),
    V.add(ride.pos, [0, 24, 0]),
    V.add(ride.pos, [0, 38, 0]),
  ];
  let safe = candidates[candidates.length - 1];
  for (const candidate of candidates) {
    if (!collides(candidate)) { safe = candidate; break; }
  }
  freePos = safe;
  freeAngles = { yaw: ride.angles.yaw, pitch: ride.angles.pitch };
  velocity = V.scale(basis.forward, Math.max(8, ride.speed * 0.55));
  mode = 'free';
  navigation = null;
  cameraPos = freePos.slice();
  cameraTarget = V.add(cameraPos, basis.forward);
  currentRoll = 0;
  fov = 59 * Math.PI / 180;
  ride.wake.length = 0;
  clearCourier();
  showToast('Dismounted · free flight · R tour · G ride', 3.5);
  update(0);
}

function toggleRide() {
  if (mode === 'ride') dismountRide();
  else enterRide();
}

function switchToFree() {
  if (atlasOpen) closeAtlas();
  if (mode === 'ride') { dismountRide(); return; }
  if (navigation) { cancelNavigation(); return; }
  hideCloudTransition();
  if (mode !== 'free') {
    freePos = cameraPos.slice();
    freeAngles = cameraAngles(cameraPos, cameraTarget);
    velocity = V.scale(cameraForward, 9);
  }
  mode = 'free';
  navigation = null;
  updateModeUI();
}

function resumeTour() {
  if (atlasOpen) closeAtlas();
  hideCloudTransition();
  const wasRiding = mode === 'ride';
  const wasCourier = courier.active;
  mode = 'tour';
  navigation = null;
  ride.wake.length = 0;
  clearCourier();
  showToast(wasCourier ? 'Courier left · aerial tour' : (wasRiding ? 'Dragon dismounted · aerial tour' : 'Aerial tour resumed'));
  update(0);
}

function changeDaylight() {
  daylightIndex = (daylightIndex + 1) % DAYLIGHT.length;
  daylightTarget = DAYLIGHT[daylightIndex];
  showToast(daylightTarget.name);
}

const JOURNEY_OFFSETS = [
  [0, 0, 0], [1.25, 0, 0], [-1.25, 0, 0], [0, 1.25, 0],
  [0, -1.25, 0], [0, 0, 1.25], [0, 0, -1.25],
];

function clearJourneyPoint(position) {
  for (const offset of JOURNEY_OFFSETS) {
    if (collides(V.add(position, offset))) return false;
  }
  return true;
}

function safeJourneyPoint(position) {
  const candidate = position.slice();
  for (let attempt = 0; attempt < 7; attempt++) {
    if (clearJourneyPoint(candidate)) return candidate;
    candidate[1] += 12;
  }
  return candidate;
}

function journeyIsClear(from, to) {
  // Half a near-world voxel keeps thin walls from falling between samples.
  const steps = Math.max(1, Math.ceil(V.dist(from, to) / 0.5));
  for (let step = 0; step <= steps; step++) {
    if (!clearJourneyPoint(V.lerp(from, to, step / steps))) return false;
  }
  return true;
}

function cancelNavigation() {
  if (!navigation) { hideCloudTransition(); return; }
  navigation = null;
  hideCloudTransition();
  freePos = cameraPos.slice();
  freeAngles = cameraAngles(cameraPos, cameraTarget);
  velocity = V.scale(cameraForward, 4);
  mode = 'free';
  showToast('Journey canceled · you have control');
  updateModeUI();
}

function updateCloudJourney(dt) {
  navigation.phaseT += dt;
  if (navigation.phase === 'out') {
    const amount = clamp(navigation.phaseT / 0.42, 0, 1);
    setCloudOpacity(smoother(amount));
    if (amount >= 1) {
      cameraPos = navigation.toPos.slice();
      cameraTarget = navigation.toTarget.slice();
      freePos = cameraPos.slice();
      freeAngles = cameraAngles(cameraPos, cameraTarget);
      velocity = [0, 0, 0];
      currentRoll = 0;
      navigation.phase = 'hold';
      navigation.phaseT = 0;
      setCloudOpacity(1);
    }
  } else if (navigation.phase === 'hold') {
    setCloudOpacity(1);
    if (navigation.phaseT >= 0.16) {
      navigation.phase = 'in';
      navigation.phaseT = 0;
    }
  } else {
    const amount = clamp(navigation.phaseT / 0.47, 0, 1);
    setCloudOpacity(1 - smoother(amount));
    if (amount >= 1) {
      const name = world.landmarks[navigation.landmark].name;
      navigation = null;
      hideCloudTransition();
      velocity = V.scale(V.norm(V.sub(cameraTarget, cameraPos)), 4);
      showToast(`${name} · you have control`, 1.8);
      updateModeUI();
    }
  }
}

function goLandmark(index) {
  const landmark = world.landmarks[index];
  if (!landmark) return;
  if (courier.active) {
    showToast('Courier active · J to leave before using Atlas travel');
    return;
  }
  if (landmark.hidden && !discovered) {
    showToast('An uncharted signal stirs beneath the roots');
    return;
  }
  if (atlasOpen) closeAtlas();
  if (mode !== 'free') switchToFree();
  hideCloudTransition();
  const toPos = safeJourneyPoint(landmark.pos);
  const kind = journeyIsClear(cameraPos, toPos) ? 'direct' : 'cloud';
  navigation = {
    fromPos: cameraPos.slice(), fromTarget: cameraTarget.slice(),
    toPos, toTarget: landmark.target.slice(),
    t: 0, phaseT: 0, kind, phase: kind === 'cloud' ? 'out' : 'direct',
    duration: kind === 'cloud' ? 1.05 : clamp(V.dist(cameraPos, toPos) / 95, 1.8, 4.2),
    landmark: index,
  };
  currentLandmark = index;
  showToast(kind === 'cloud' ? `Cloud passage · ${landmark.name}` : landmark.name);
  updateModeUI();
}

function cycleLandmark() {
  for (let step = 1; step <= world.landmarks.length; step++) {
    const index = (currentLandmark + step) % world.landmarks.length;
    const landmark = world.landmarks[index];
    if (!landmark.hidden || discovered) { goLandmark(index); return; }
  }
}

function collides(position) {
  for (const grid of world.grids) if (grid.solidWorld(position)) return true;
  return false;
}

function updateFree(dt) {
  if (navigation && navigation.kind === 'cloud') {
    updateCloudJourney(dt);
    return;
  }
  if (navigation) {
    navigation.t += dt / navigation.duration;
    const t = smoother(navigation.t);
    cameraPos = V.lerp(navigation.fromPos, navigation.toPos, t);
    cameraTarget = V.lerp(navigation.fromTarget, navigation.toTarget, t);
    currentRoll = Math.sin(t * Math.PI) * 0.055;
    fov = lerp(fov, 52 * Math.PI / 180, 1 - Math.exp(-dt * 3));
    if (navigation.t >= 1) {
      freePos = cameraPos.slice();
      freeAngles = cameraAngles(cameraPos, cameraTarget);
      velocity = V.scale(V.norm(V.sub(cameraTarget, cameraPos)), 4);
      navigation = null;
      updateModeUI();
    }
    return;
  }

  const arrowYaw = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const arrowPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  freeAngles.yaw += arrowYaw * dt * 1.25 + lookDX * 0.0042;
  freeAngles.pitch = clamp(freeAngles.pitch + arrowPitch * dt * 1.05 - lookDY * 0.0035, -1.45, 1.45);
  lookDX = 0; lookDY = 0;
  const basis = basisFromAngles(freeAngles.yaw, freeAngles.pitch);
  let thrust = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  let vertical = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0);
  vertical += (touchButtons.climb ? 1 : 0) - (touchButtons.dive ? 1 : 0) + touchClimb;
  vertical = clamp(vertical, -1, 1);
  const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchButtons.boost || boostPulse > 0;
  if (touchCruise && thrust === 0 && strafe === 0 && Math.abs(vertical) < 0.01) thrust = 0.28;
  const speed = 23 * (boosting ? 2.35 : 1);
  const desired = V.add(
    V.add(V.scale(basis.forward, thrust * speed + (thrust === 0 ? 2.0 : 0)), V.scale(basis.right, strafe * speed * 0.72)),
    [0, vertical * speed * 0.78, 0],
  );
  const response = 1 - Math.exp(-dt * (boosting ? 5.5 : 3.8));
  velocity = V.lerp(velocity, desired, response);
  const delta = V.scale(velocity, dt);
  const next = freePos.slice();
  const steps = Math.max(1, Math.ceil(V.len(delta) / 1.5));
  for (let step = 0; step < steps; step++) {
    for (let axis = 0; axis < 3; axis++) {
      const candidate = next.slice();
      candidate[axis] += delta[axis] / steps;
      if (!collides(candidate)) next[axis] = candidate[axis];
      else velocity[axis] *= -0.08;
    }
  }
  next[0] = clamp(next[0], -1150, 1150);
  next[1] = clamp(next[1], -230, 430);
  next[2] = clamp(next[2], -1150, 1150);
  freePos = next;
  cameraPos = freePos.slice();
  cameraTarget = V.add(cameraPos, basis.forward);
  currentRoll = lerp(currentRoll, -strafe * 0.075, 1 - Math.exp(-dt * 4));
  const portraitBoost = canvas.width / Math.max(1, canvas.height) < 1 ? 0.20 : 0;
  const targetFov = (59 + (boosting ? 8 : 0)) * Math.PI / 180 + portraitBoost;
  fov = lerp(fov, targetFov, 1 - Math.exp(-dt * 4));
  boostPulse = Math.max(0, boostPulse - dt);
  touchClimb *= Math.exp(-dt * 4);
}

function rideCameraGoals() {
  const basis = dragonBasis(ride);
  const aspect = canvas.width / Math.max(1, canvas.height);
  const portrait = aspect < 1.2 ? 1 + (1.2 - aspect) * 1.25 : 1;
  const speedPull = clamp((ride.speed - 20) / 36, 0, 1);
  const back = (46 + speedPull * 6 + ride.boost * 3) * portrait;
  const flatForward = V.norm([basis.forward[0], 0, basis.forward[2]]);
  const desired = V.add(ride.pos, V.add(V.scale(flatForward, -back), [0, 14 * Math.sqrt(portrait), 0]));
  const target = V.add(ride.pos, V.add(V.scale(flatForward, 26), [0, 3 + basis.forward[1] * 9, 0]));
  return { basis, desired: V.add(desired, V.scale(basis.right, 6 + ride.bank * 4)), target, speedPull, aspect };
}

function resetRideCamera() {
  const goals = rideCameraGoals();
  ride.cameraPos = goals.desired;
  ride.cameraTarget = goals.target;
  cameraPos = goals.desired.slice();
  cameraTarget = goals.target.slice();
  currentRoll = 0;
  fov = 62 * Math.PI / 180;
}

function collisionAwareCamera(origin, desired) {
  const delta = V.sub(desired, origin);
  const distance = V.len(delta);
  const direction = V.norm(delta);
  let allowed = distance;
  for (let d = 3; d < distance; d += 1.5) {
    if (collides(V.add(origin, V.scale(direction, d)))) {
      allowed = Math.max(2.5, d - 2.5);
      break;
    }
  }
  return V.add(origin, V.scale(direction, allowed));
}

function updateRideCamera(dt) {
  const goals = rideCameraGoals();
  const origin = V.add(ride.pos, [0, 4, 0]);
  const safe = collisionAwareCamera(origin, goals.desired);
  const response = dt === 0 ? 1 : 1 - Math.exp(-dt * 5.5);
  ride.cameraPos = V.lerp(ride.cameraPos, safe, response);
  ride.cameraTarget = V.lerp(ride.cameraTarget, goals.target, dt === 0 ? 1 : 1 - Math.exp(-dt * 7));
  if (collides(ride.cameraPos)) ride.cameraPos = safe;
  cameraPos = ride.cameraPos.slice();
  cameraTarget = ride.cameraTarget.slice();
  currentRoll = lerp(currentRoll, ride.bank * 0.24, response);
  const targetFov = (62 + ride.boost * 7 + goals.speedPull * 3) * Math.PI / 180 + (goals.aspect < 1 ? 0.12 : 0);
  fov = dt === 0 ? targetFov : lerp(fov, targetFov, 1 - Math.exp(-dt * 4));
}

function updateRideWake(dt, basis) {
  for (let i = ride.wake.length - 1; i >= 0; i--) {
    const particle = ride.wake[i];
    particle.life -= dt;
    if (particle.life <= 0) { ride.wake.splice(i, 1); continue; }
    particle.pos = V.add(particle.pos, V.scale(particle.vel, dt));
  }
  if (dt <= 0) return;
  ride.wakeAccumulator += dt * (ride.boost * 46 + Math.max(0, ride.speed - 36) * 1.2);
  while (ride.wakeAccumulator >= 1 && ride.wake.length < 90) {
    ride.wakeAccumulator -= 1;
    const index = ride.wake.length;
    const wing = index % 3 !== 0;
    const side = index % 2 ? 1 : -1;
    const jitter = Math.sin(simT * 19 + index * 2.17);
    const origin = wing
      ? V.add(ride.pos, V.add(V.scale(basis.right, side * 24), V.add(V.scale(basis.forward, -5), V.scale(basis.up, 2))))
      : V.add(ride.pos, V.add(V.scale(basis.forward, -30), V.scale(basis.up, -1)));
    const pos = V.add(origin, V.add(V.scale(basis.right, jitter * 1.5), V.scale(basis.up, Math.cos(simT * 17 + index) * 1.2)));
    const life = 0.45 + (index % 5) * 0.06;
    ride.wake.push({
      pos, life, maxLife: life, size: 0.20 + (index % 4) * 0.07,
      phase: index * 1.73, gold: index % 4 === 0,
      vel: V.add(V.scale(basis.forward, -4), V.add(V.scale(basis.right, jitter), [0, 1.5, 0])),
    });
  }
  if (ride.wake.length >= 90) ride.wakeAccumulator = 0;
}

function updateRide(dt) {
  const arrowYaw = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const arrowPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  const steer = clamp((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + arrowYaw, -1, 1);
  let vertical = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0);
  vertical += (touchButtons.climb ? 1 : 0) - (touchButtons.dive ? 1 : 0) + touchClimb;
  vertical = clamp(vertical, -1, 1);
  const lookYaw = lookDX * 0.0035;
  const lookPitch = lookDY;
  ride.angles.yaw += steer * dt * 1.15 + lookYaw;
  ride.angles.pitch = clamp(ride.angles.pitch + (arrowPitch * 0.85 + vertical * 0.72) * dt - lookPitch * 0.003, -1.05, 1.05);
  lookDX = 0;
  lookDY = 0;
  if (dt > 0 && vertical === 0 && arrowPitch === 0 && lookPitch === 0) {
    ride.angles.pitch = lerp(ride.angles.pitch, 0, 1 - Math.exp(-dt * 0.18));
  }
  const targetBank = clamp(steer * 0.72 + lookYaw * 7, -0.85, 0.85);
  ride.bank = lerp(ride.bank, targetBank, 1 - Math.exp(-dt * 5));

  const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchButtons.boost || boostPulse > 0;
  ride.boost = lerp(ride.boost, boosting ? 1 : 0, 1 - Math.exp(-dt * 4));
  let thrust = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  if (touchCruise && thrust === 0) thrust = 0.35;
  const basis = dragonBasis(ride);
  const dive = Math.max(0, -basis.forward[1]);
  const targetSpeed = clamp(20 + thrust * 8 + ride.boost * 26 + dive * 20, 10, 56);
  ride.speed = lerp(ride.speed, targetSpeed, 1 - Math.exp(-dt * (boosting ? 3.8 : 2.3)));
  ride.vertical = lerp(ride.vertical, -1.1 + vertical * 10, 1 - Math.exp(-dt * 3.2));
  ride.wingPhase += dt * (2.4 + ride.boost * 4.5 + ride.speed * 0.025);

  const velocity = V.add(V.scale(basis.forward, ride.speed), [0, ride.vertical, 0]);
  const delta = V.scale(velocity, dt);
  const next = ride.pos.slice();
  const steps = Math.max(1, Math.ceil(V.len(delta) / 1.25));
  let hit = false;
  for (let step = 0; step < steps; step++) {
    for (let axis = 0; axis < 3; axis++) {
      const candidate = next.slice();
      candidate[axis] += delta[axis] / steps;
      const nose = V.add(candidate, V.scale(basis.forward, 5));
      if (!collides(candidate) && !collides(nose)) next[axis] = candidate[axis];
      else hit = true;
    }
  }
  if (hit) {
    ride.speed *= 0.72;
    ride.vertical = Math.max(ride.vertical, 3);
    ride.angles.pitch = Math.max(ride.angles.pitch, 0.18);
    ride.boost *= 0.5;
  }
  const bounded = [clamp(next[0], -1150, 1150), clamp(next[1], -225, 425), clamp(next[2], -1150, 1150)];
  if (bounded[1] !== next[1]) { ride.vertical *= -0.2; ride.angles.pitch *= 0.5; }
  if (bounded[0] !== next[0] || bounded[2] !== next[2]) ride.speed *= 0.7;
  ride.pos = bounded;

  boostPulse = Math.max(0, boostPulse - dt);
  touchClimb *= Math.exp(-dt * 4);
  updateRideWake(dt, basis);
  updateRideCamera(dt);
}

function updateTour(dt) {
  tourT = (tourT + dt) % tourDuration;
  let start = 0;
  tourIndex = 0;
  for (let i = 0; i < TOURS.length; i++) {
    if (tourT >= start && tourT < start + TOURS[i].duration) { tourIndex = i; break; }
    start += TOURS[i].duration;
  }
  const shot = TOURS[tourIndex];
  const local = clamp((tourT - start) / shot.duration, 0, 1);
  const t = smoother(local);
  cameraPos = V.lerp(shot.from, shot.to, t);
  cameraTarget = V.lerp(shot.targetFrom, shot.targetTo, t);
  cameraPos[0] += Math.sin(tourT * 0.31) * 0.65;
  cameraPos[1] += Math.sin(tourT * 0.43) * 0.45;
  currentRoll = shot.roll * Math.sin(local * Math.PI);
  const aspect = canvas.width / Math.max(1, canvas.height);
  if (aspect < 1.25) {
    const dolly = Math.min(1.7, 1 + (1.25 - aspect) * 0.72);
    cameraPos = V.add(cameraTarget, V.scale(V.sub(cameraPos, cameraTarget), dolly));
  }
  if (dt === 0) fov = shot.fov * Math.PI / 180;
  else fov = lerp(fov, shot.fov * Math.PI / 180, 1 - Math.exp(-dt * 2.5));
}

function updateCamera(dt) {
  if (mode === 'tour') updateTour(dt);
  else if (mode === 'ride') updateRide(dt);
  else updateFree(dt);
  lookAt(view, cameraPos, cameraTarget, currentRoll);
  const aspect = canvas.width / Math.max(1, canvas.height);
  perspective(projection, fov, aspect, 0.35, 2300);
  multiply(viewProj, projection, view);
  planes = frustumPlanes(viewProj);
  cameraRight = [view[0], view[4], view[8]];
  cameraUp = [view[1], view[5], view[9]];
  cameraForward = [-view[2], -view[6], -view[10]];
}

function updateDaylight(dt) {
  const t = 1 - Math.exp(-dt * 2.2);
  for (const key of ['top', 'horizon', 'lower', 'fog', 'sunColor', 'sunDir', 'cloudWarm']) {
    daylightCurrent[key] = V.lerp(daylightCurrent[key], daylightTarget[key], t);
  }
  daylightCurrent.sunDir = V.norm(daylightCurrent.sunDir);
  for (const key of ['ambient', 'glowBoost', 'fogDensity', 'aurora']) {
    daylightCurrent[key] = lerp(daylightCurrent[key], daylightTarget[key], t);
  }
}

function updateShips(time) {
  shipStates.length = 0;
  for (const route of world.ships) {
    const t = time * route.speed + route.phase;
    const position = catmull(route.points, t);
    const ahead = catmull(route.points, t + 0.002);
    const forward = route.forward ? V.norm(route.forward) : V.norm(V.sub(ahead, position));
    if (route.speed !== 0) position[1] += Math.sin(time * 0.72 + route.phase * 19) * 1.25;
    const roll = route.speed === 0 ? 0 : Math.sin(time * 0.41 + route.phase * 23) * 0.075;
    const model = composeBasis(mat4(), forward, position, route.scale, roll);
    shipStates.push({
      route, position, forward, model, roll,
      yaw: Math.atan2(-forward[2], forward[0]),
    });
  }
}

const birdRandom = rng(6654);
const birds = Array.from({ length: 32 }, (_, i) => ({
  center: i < 22 ? [0, 82, 0] : (i % 2 ? [210, 135, -170] : [-170, 72, -90]),
  radius: 45 + birdRandom() * 115,
  height: (birdRandom() - 0.5) * 45,
  phase: birdRandom() * Math.PI * 2,
  speed: 0.10 + birdRandom() * 0.13,
  size: 0.65 + birdRandom() * 0.75,
}));

for (const fall of world.waterfalls) {
  const random = rng(Math.floor(1000 + fall.phase * 97 + fall.pos[0] * 13));
  fall.particles = Array.from({ length: fall.count }, () => ({
    phase: random(), side: random() - 0.5, speed: 0.75 + random() * 0.5,
    size: 0.45 + random() * 0.85, foam: random() > 0.67, spray: random() > 0.70,
  }));
}

function buildCourier(addBox, time) {
  let parts = 0;
  const box = (...args) => { parts++; addBox(...args); };
  for (let index = 0; index < courier.gates.length; index++) {
    const gate = courier.gates[index];
    const next = index === courier.nextGate && !courier.complete;
    const passed = index < courier.nextGate;
    const flashing = gate.flash > 0;
    const radius = gate.radius * (flashing ? 1 + (1 - gate.flash) * 0.45 : 1);
    const rotation = flashing ? (1 - gate.flash) * 0.65 : 0;
    const alpha = flashing ? gate.flash : (next ? 0.90 : (passed ? 0.08 : 0.22));
    const glow = flashing ? 1.8 : (next ? 1.1 + Math.sin(time * 4) * 0.25 : 0.25);
    const mat = flashing ? M.FIREFLY : (next ? M.GOLD : (passed ? M.GOLD_SEAM : M.BANNER_GOLD));
    let u = V.cross([0, 1, 0], gate.normal);
    if (V.len(u) < 0.001) u = [1, 0, 0];
    u = V.norm(u);
    const v = V.norm(V.cross(gate.normal, u));
    for (let j = 0; j < 24; j++) {
      const a0 = j / 24 * Math.PI * 2 + rotation;
      const a1 = (j + 1) / 24 * Math.PI * 2 + rotation;
      const point = (a, r) => V.add(gate.center, V.add(V.scale(u, Math.cos(a) * r), V.scale(v, Math.sin(a) * r)));
      dragonSegment(box, point(a0, radius), point(a1, radius), next ? 0.72 : 0.46, next ? 0.72 : 0.46, mat, alpha, glow, 6);
      if (j % 3 === 0) {
        const sparkRadius = radius + (flashing ? (1 - gate.flash) * 8 : 0);
        box(point(a0, sparkRadius), next ? 0.55 : 0.32, M.FIREFLY, [time * 1.5 + a0, a0 * 0.7, 0], alpha, 1.4, 5);
      }
    }
  }
  for (const particle of courier.streamers) {
    const fade = clamp(particle.life / particle.maxLife, 0, 1);
    box(particle.pos, [particle.size * 0.55, particle.size * 0.55, particle.size * 2.4], particle.color,
      [particle.spin + time * 4, particle.spin * 0.7 + time * 3, particle.spin], fade * 0.9, 0.65, 5);
  }
  return parts;
}

function buildCloudBankGrid(bank) {
  const step = Math.max(6, Math.round(bank.step * 0.75));
  const height = bank.height * 1.65;
  const nx = Math.ceil(bank.rx / step), ny = Math.ceil(height * 1.15 / step), nz = Math.ceil(bank.rz / step);
  const grid = new VoxelGrid([-nx, -1, -nz], [nx, ny, nz], step, [0, 0, 0], 0);
  const lobes = [
    { x: -bank.rx * 0.30, z: bank.rz * 0.05, rx: bank.rx * 0.58, rz: bank.rz * 0.65, y: height * 0.38, ry: height * 0.38 },
    { x: bank.rx * 0.32, z: bank.rz * 0.15, rx: bank.rx * 0.52, rz: bank.rz * 0.60, y: height * 0.34, ry: height * 0.34 },
    { x: bank.rx * 0.02, z: -bank.rz * 0.30, rx: bank.rx * 0.46, rz: bank.rz * 0.48, y: height * 0.65, ry: height * 0.45 },
  ];
  function inside(x, y, z) {
    const warp = 1 + 0.04 * Math.sin(x * 0.11 + bank.seed) * Math.sin(z * 0.09 - bank.seed);
    for (const lobe of lobes) {
      const dx = (x - lobe.x) / lobe.rx, dy = (y - lobe.y) / lobe.ry, dz = (z - lobe.z) / lobe.rz;
      if ((dx * dx + dy * dy + dz * dz) * warp < 1) return true;
    }
    return false;
  }
  for (let ix = -nx; ix <= nx; ix++) {
    const x = ix * step;
    for (let iy = -1; iy <= ny; iy++) {
      const y = iy * step;
      for (let iz = -nz; iz <= nz; iz++) {
        const z = iz * step;
        if (!inside(x, y, z)) continue;
        const top = !inside(x, y + step, z);
        const mat = top ? M.CLOUD_BANK_TOP : (y < height * 0.12 ? M.CLOUD_SHADE : M.CLOUD_BANK);
        grid.set(ix, iy, iz, mat);
      }
    }
  }
  return grid;
}

function buildDynamic(time) {
  boxCount = 0;
  for (const flag of world.flags) {
    const s = flag.scale;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const wave = Math.sin(time * 2.4 + flag.phase + i * 0.72) * s * 0.38 * t;
      addBox(
        [flag.pos[0] + (i + 0.5) * s * 0.88, flag.pos[1] - s * 0.75 - t * s * 0.32, flag.pos[2] + wave],
        [s * 0.92, s * (1.45 - t * 0.55), s * 0.18],
        flag.color, [0, 0, wave * 0.08],
      );
    }
  }

  for (const mill of world.windmills) {
    const angle = time * mill.speed + mill.phase;
    const r = mill.radius, s = mill.scale;
    for (let arm = 0; arm < 4; arm++) {
      const a = angle + arm * Math.PI / 2;
      const direction = [Math.cos(a), Math.sin(a), 0];
      const perpendicular = [-Math.sin(a), Math.cos(a), 0];
      addBox(V.add(mill.pos, V.scale(direction, r * 0.48)), [r * 0.96, 0.32 * s, 0.32 * s], M.WOOD, [0, 0, a]);
      for (let panel = 0; panel < 3; panel++) {
        const along = r * (0.43 + panel * 0.18);
        const pos = V.add(mill.pos, V.add(V.scale(direction, along), V.scale(perpendicular, r * 0.13)));
        addBox(pos, [r * 0.15, r * 0.24, 0.22 * s], panel % 2 ? M.SAIL : M.WHITE, [0, 0, a]);
      }
    }
    addBox(mill.pos, 1.1 * s, M.METAL);
  }

  for (const bird of birds) {
    const a = time * bird.speed + bird.phase;
    const position = [
      bird.center[0] + Math.cos(a) * bird.radius,
      bird.center[1] + bird.height + Math.sin(a * 2.1) * 8,
      bird.center[2] + Math.sin(a) * bird.radius,
    ];
    const forward = V.norm([-Math.sin(a), 0, Math.cos(a)]);
    const side = V.norm(V.cross([0, 1, 0], forward));
    const yaw = Math.atan2(-forward[2], forward[0]);
    const flap = Math.sin(time * 6.5 + bird.phase) * 0.55;
    const s = bird.size;
    addBox(position, [1.35 * s, 0.42 * s, 0.42 * s], M.DARK, [0, yaw, 0]);
    for (const sign of [-1, 1]) {
      addBox(V.add(position, V.scale(side, sign * 1.05 * s)), [0.55 * s, 0.16 * s, 1.75 * s], M.IVORY_LIGHT, [flap * sign, yaw, 0]);
    }
  }

  for (const fall of world.waterfalls) {
    const count = Math.floor(fall.particles.length * quality.particleFraction);
    for (let i = 0; i < count; i++) {
      const p = fall.particles[i];
      const t = (time * 0.20 * p.speed + p.phase + fall.phase * 0.07) % 1;
      const spread = fall.width * (0.45 + t * 0.9);
      const spray = p.spray ? Math.max(0, (t - 0.55) / 0.45) : 0;
      const position = [
        fall.pos[0] + fall.drift[0] * t * t + p.side * spread * (1 + spray * 0.8) + Math.sin(time * 1.7 + i) * (0.35 + spray * 2.2),
        fall.pos[1] - t * fall.length + spray * 4,
        fall.pos[2] + fall.drift[1] * t * t + p.side * spread * 0.35 + Math.cos(time * 1.3 + i) * spray * 1.8,
      ];
      const fade = t > 0.78 ? (1 - t) / 0.22 : 1;
      const s = p.size * (0.75 + t * 0.65) * (1 - spray * 0.45);
      addBox(position, [s * fall.width * (p.foam ? 0.38 : 0.30), s * (1.2 + t * 2.0), s * fall.width * 0.24],
        p.foam || spray > 0.2 ? M.FOAM : M.WATER, [0, 0, 0], (0.40 + 0.45 * (1 - t)) * fade, spray > 0.2 ? 0.45 : 0.24, 4);
    }
    if (fall.width >= 8) {
      const foamCount = Math.max(4, Math.floor(18 * quality.particleFraction));
      for (let i = 0; i < foamCount; i++) {
        const t = (time * 0.42 + i / foamCount + fall.phase * 0.11) % 1;
        const side = (i % 9) / 8 - 0.5;
        const position = [
          fall.pos[0] + side * fall.width * 1.5 + fall.drift[0] * t * 0.08,
          fall.pos[1] + 0.6 + Math.sin(time * 3 + i) * 0.25,
          fall.pos[2] + t * 5 + fall.drift[1] * t * 0.08,
        ];
        addBox(position, [fall.width * 0.16, 0.35 + (i % 3) * 0.12, 1.1 + t * 1.8],
          i % 3 ? M.FOAM : M.WHITE, [0, 0, 0], 0.82 * (1 - t * 0.55), 0.38, 4);
      }
    }
  }

  for (const person of world.villagers) {
    const a = time * person.speed + person.phase;
    const x = person.x + Math.sin(a) * 4, z = person.z + Math.cos(a * 0.7) * 2;
    const step = Math.sin(time * 5 + person.phase) * 0.35;
    addBox([x, person.y + 1.1, z], [0.55, 1.1, 0.45], person.color);
    addBox([x, person.y + 1.9, z], [0.43, 0.43, 0.43], M.SAND);
    addBox([x - 0.16, person.y + 0.35, z], [0.17, 0.65, 0.20], M.DARK, [step, 0, 0]);
    addBox([x + 0.16, person.y + 0.35, z], [0.17, 0.65, 0.20], M.DARK, [-step, 0, 0]);
  }

  for (const ship of shipStates) {
    if (ship.route.type !== 'airship' || ship.route.speed === 0) continue;
    for (const side of [-1, 1]) {
      const hub = transformPoint(ship.model, [-19, 0.5, side * 6]);
      for (const blade of [0, Math.PI / 2]) {
        addBox(hub, [0.32 * ship.route.scale, 3.8 * ship.route.scale, 0.32 * ship.route.scale], M.METAL,
          [time * 8 + blade + ship.route.phase * 10, ship.yaw, ship.roll]);
      }
    }
  }

  for (const firefly of world.fireflies) {
    const a = time * firefly.speed + firefly.phase;
    const position = [
      firefly.pos[0] + Math.cos(a) * firefly.radius,
      firefly.pos[1] + Math.sin(a * 1.7) * 2.5,
      firefly.pos[2] + Math.sin(a * 0.83) * firefly.radius,
    ];
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + firefly.phase * 3);
    addBox(position, 0.16 + pulse * 0.16, M.FIREFLY, [a * 0.2, a * 0.3, 0], 0.35 + pulse * 0.65, 1.4 + pulse, 5);
  }

  const root = world.rootstar.pos;
  const floatY = Math.sin(time * 1.25) * 0.6;
  const crystalY = root[1] + 0.5 + floatY;
  const crystalGlow = 0.45 + discoveryAmount * 0.55;
  addBox([root[0], crystalY, root[2]], [0.85, 0.75, 0.85], M.CRYSTAL_CYAN,
    [0, time * 0.41, 0], 0.90, crystalGlow, 5);
  addBox([root[0], crystalY + 0.75, root[2]], [0.60, 0.85, 0.60], M.CRYSTAL_CYAN,
    [0, time * 0.41, 0.12], 0.90, crystalGlow, 5);
  addBox([root[0], crystalY + 1.45, root[2]], [0.32, 0.55, 0.32], M.CRYSTAL_VIOLET,
    [time * 0.23, time * 0.41, 0.78], 0.90, crystalGlow, 5);
  for (let i = 0; i < 3; i++) {
    const a = time * 0.55 + i * Math.PI * 2 / 3;
    addBox([root[0] + Math.cos(a) * 3, root[1] + Math.sin(a * 1.7) * 1.5, root[2] + Math.sin(a) * 3],
      [0.35, 0.85, 0.35], i % 2 ? M.CRYSTAL_VIOLET : M.CRYSTAL_PINK, [a, a * 0.7, 0], 0.80, 0.5, 5);
  }
  if (discoveryAmount > 0.005) {
    for (let i = 0; i < 54; i++) {
      const a = i * 2.39996 + time * (0.12 + (i % 5) * 0.025);
      const radius = 2 + (i % 9) * 0.8;
      const position = [root[0] + Math.cos(a) * radius, root[1] - 6 + (i % 17) * 0.75 + Math.sin(time + i) * 0.8, root[2] + Math.sin(a) * radius];
      const alpha = discoveryAmount * (0.30 + 0.45 * (0.5 + 0.5 * Math.sin(time * 2 + i)));
      addBox(position, 0.20 + (i % 4) * 0.09, i % 3 === 0 ? M.CRYSTAL_PINK : M.CRYSTAL_CYAN,
        [a, a * 0.5, 0], alpha, 1.0, 5);
    }
  }
  ride.parts = 0;
  if (mode === 'ride') ride.parts = buildDragon(addBox, ride, time);
  courier.parts = 0;
  if (courier.active) courier.parts = buildCourier(addBox, time);
}

function updateDiscovery(dt) {
  if (!discovered && mode === 'free' && !navigation && V.dist(cameraPos, world.rootstar.pos) < 19) {
    discovered = true;
    discoveryStarted = simT;
    currentLandmark = world.landmarks.length - 1;
    discoveryElement.classList.add('visible');
    updateModeUI();
  }
  discoveryAmount = lerp(discoveryAmount, discovered ? 1 : 0, 1 - Math.exp(-dt * 1.8));
}

function update(dt) {
  const previousRidePos = ride.pos.slice();
  updateDaylight(dt);
  updateCamera(dt);
  if (courier.active) updateCourier(dt, previousRidePos);
  updateShips(simT);
  updateDiscovery(dt);
  buildDynamic(simT);
  updateModeUI();
}

function setCommon(uniformSet) {
  gl.uniformMatrix4fv(uniformSet.uViewProj, false, viewProj);
  gl.uniform3fv(uniformSet.uCamPos, cameraPos);
  gl.uniform3fv(uniformSet.uSunDir, daylightCurrent.sunDir);
  gl.uniform3fv(uniformSet.uSunColor, daylightCurrent.sunColor);
  gl.uniform1f(uniformSet.uAmbient, daylightCurrent.ambient);
  gl.uniform3fv(uniformSet.uFogColor, daylightCurrent.fog);
  gl.uniform1f(uniformSet.uFogDensity, daylightCurrent.fogDensity);
  gl.uniform1f(uniformSet.uTime, simT);
  gl.uniform1f(uniformSet.uGlowBoost, daylightCurrent.glowBoost);
  gl.uniform2f(uniformSet.uResolution, canvas.width, canvas.height);
  gl.uniform4f(uniformSet.uRootLight, world.rootstar.pos[0], world.rootstar.pos[1] + 1, world.rootstar.pos[2], 0.28 + discoveryAmount * 1.15);
  gl.uniform3f(uniformSet.uRootColor, 0.36, 0.83, 0.92);
  gl.uniform4f(uniformSet.uGardenLight, world.gardenLight[0], world.gardenLight[1], world.gardenLight[2], 1.15 + discoveryAmount * 0.35);
  gl.uniform3f(uniformSet.uGardenColor, 0.40, 0.82, 0.62);
}

function drawMesh(mesh, model = identityMatrix) {
  gl.uniformMatrix4fv(u.static.uModel, false, model);
  gl.bindVertexArray(mesh.vao);
  gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  drawCalls++;
}

function render() {
  drawCalls = 0;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.depthMask(true);
  gl.clearColor(daylightCurrent.horizon[0], daylightCurrent.horizon[1], daylightCurrent.horizon[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(programs.sky);
  gl.uniform3fv(u.sky.uForward, cameraForward);
  gl.uniform3fv(u.sky.uRight, cameraRight);
  gl.uniform3fv(u.sky.uUp, cameraUp);
  gl.uniform1f(u.sky.uTanFov, Math.tan(fov / 2));
  gl.uniform1f(u.sky.uAspect, canvas.width / Math.max(1, canvas.height));
  gl.uniform3fv(u.sky.uTopColor, daylightCurrent.top);
  gl.uniform3fv(u.sky.uHorizonColor, daylightCurrent.horizon);
  gl.uniform3fv(u.sky.uLowerColor, daylightCurrent.lower);
  gl.uniform3fv(u.sky.uSunColor, daylightCurrent.sunColor);
  gl.uniform3fv(u.sky.uSunDir, daylightCurrent.sunDir);
  gl.uniform1f(u.sky.uTime, simT);
  gl.uniform1f(u.sky.uAurora, daylightCurrent.aurora);
  gl.bindVertexArray(fullscreenVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  drawCalls++;

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.frontFace(gl.CCW);
  gl.useProgram(programs.static);
  setCommon(u.static);
  gl.uniformMatrix4fv(u.static.uModel, false, identityMatrix);
  for (const chunk of chunks) {
    if (V.dist(cameraPos, chunk.center) > quality.maxDistance + chunk.radius) continue;
    if (outsideFrustum(planes, chunk.center, chunk.radius)) continue;
    gl.bindVertexArray(chunk.vao);
    gl.drawElements(gl.TRIANGLES, chunk.count, gl.UNSIGNED_INT, 0);
    drawCalls++;
  }
  for (const entry of cloudBankMeshes) {
    const bank = entry.bank;
    const driftX = (Math.sin(simT * 0.025 + bank.phase) - Math.sin(bank.phase)) * bank.drift;
    const driftZ = (Math.cos(simT * 0.018 + bank.phase) - Math.cos(bank.phase)) * bank.drift * 0.55;
    const origin = [bank.pos[0] + driftX, bank.pos[1], bank.pos[2] + driftZ];
    identity(cloudBankModel);
    cloudBankModel[12] = origin[0];
    cloudBankModel[13] = origin[1];
    cloudBankModel[14] = origin[2];
    for (const mesh of entry.meshes) {
      const center = [origin[0] + mesh.center[0], origin[1] + mesh.center[1], origin[2] + mesh.center[2]];
      if (V.dist(cameraPos, center) > quality.maxDistance + mesh.radius) continue;
      if (outsideFrustum(planes, center, mesh.radius)) continue;
      drawMesh(mesh, cloudBankModel);
    }
  }
  for (const ship of shipStates) {
    const center = transformPoint(ship.model, [0, 8, 0]);
    if (outsideFrustum(planes, center, 42 * ship.route.scale)) continue;
    for (const mesh of shipMeshes[ship.route.type]) drawMesh(mesh, ship.model);
  }

  gl.useProgram(programs.dynamic);
  setCommon(u.dynamic);
  gl.bindBuffer(gl.ARRAY_BUFFER, boxVBO);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, boxData.subarray(0, boxCount * BOX_FLOATS));
  gl.bindVertexArray(boxVAO);
  gl.uniform1f(u.dynamic.uPass, 0);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, boxCount);
  drawCalls++;

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  gl.uniform1f(u.dynamic.uPass, 1);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, boxCount);
  drawCalls++;

  gl.useProgram(programs.cloudSea);
  gl.uniformMatrix4fv(u.cloudSea.uViewProj, false, viewProj);
  gl.uniform3fv(u.cloudSea.uCamPos, cameraPos);
  gl.uniform3fv(u.cloudSea.uSunDir, daylightCurrent.sunDir);
  gl.uniform3fv(u.cloudSea.uWarmColor, daylightCurrent.cloudWarm);
  gl.uniform3fv(u.cloudSea.uFogColor, daylightCurrent.fog);
  gl.uniform3fv(u.cloudSea.uCoolColor, [
    0.08 + daylightCurrent.top[0] * 0.45,
    0.12 + daylightCurrent.top[1] * 0.45,
    0.20 + daylightCurrent.top[2] * 0.45,
  ]);
  gl.uniform1f(u.cloudSea.uTime, simT);
  gl.uniform1f(u.cloudSea.uSize, 2400);
  gl.bindVertexArray(cloudSeaVAO);
  const seaLevels = [-190, -125].sort((a, b) => Math.abs(cameraPos[1] - b) - Math.abs(cameraPos[1] - a));
  for (const level of seaLevels) {
    gl.uniform3f(u.cloudSea.uCenter, cameraPos[0], level, cameraPos[2]);
    gl.uniform1f(u.cloudSea.uLayer, level === -125 ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    drawCalls++;
  }

  gl.useProgram(programs.cloud);
  gl.uniformMatrix4fv(u.cloud.uViewProj, false, viewProj);
  gl.uniform3fv(u.cloud.uCameraRight, cameraRight);
  gl.uniform3fv(u.cloud.uCameraUp, cameraUp);
  gl.uniform1f(u.cloud.uTime, simT);
  gl.uniform1f(u.cloud.uDiscovery, discoveryAmount);
  gl.uniform3fv(u.cloud.uFogColor, daylightCurrent.fog);
  gl.uniform3fv(u.cloud.uSunColor, daylightCurrent.sunColor);
  gl.bindVertexArray(cloudVAO);
  const cloudCount = Math.floor(world.clouds.length * quality.cloudFraction);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cloudCount);
  drawCalls++;

  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}

function markManual() {
  if (atlasOpen) closeAtlas();
  if (mode !== 'ride') switchToFree();
}

window.addEventListener('keydown', (event) => {
  const controlled = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  if (atlasOpen && (event.code === 'Space' || event.code === 'Enter') && event.target.closest?.('button, [role="button"]')) return;
  if (controlled.includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) markManual();
  if (event.repeat) return;
  if (event.code === 'KeyR') resumeTour();
  else if (event.code === 'KeyM') toggleAtlas();
  else if (event.code === 'KeyL') cycleLandmark();
  else if (event.code === 'KeyN') changeDaylight();
  else if (event.code === 'KeyH') setUIHidden(!uiHidden);
  else if (event.code === 'KeyF') switchToFree();
  else if (event.code === 'KeyG') toggleRide();
  else if (event.code === 'KeyJ') toggleCourier();
  else if (event.code === 'Escape') {
    if (atlasOpen) closeAtlas();
    else if (navigation) cancelNavigation();
    else if (courier.active) stopCourier();
    else if (uiHidden) setUIHidden(false);
  }
  else if (/^Digit[1-8]$/.test(event.code)) goLandmark(parseInt(event.code.slice(5)) - 1);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); pointers.clear(); });

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* capture is optional */ }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, time: performance.now(), type: event.pointerType });
  if (pointers.size === 2) {
    const list = [...pointers.values()];
    twoFingerY = (list[0].y + list[1].y) * 0.5;
  }
  markManual();
});

canvas.addEventListener('pointermove', (event) => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const dx = event.clientX - previous.x, dy = event.clientY - previous.y;
  previous.x = event.clientX; previous.y = event.clientY;
  if (pointers.size === 1) {
    lookDX += dx; lookDY += dy;
    if (event.pointerType === 'touch') touchCruise = true;
    markManual();
  } else if (pointers.size === 2) {
    const list = [...pointers.values()];
    const averageY = (list[0].y + list[1].y) * 0.5;
    if (twoFingerY !== null) touchClimb = clamp(touchClimb - (averageY - twoFingerY) * 0.045, -1, 1);
    twoFingerY = averageY;
    touchCruise = true;
  }
});

function endPointer(event) {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  pointers.delete(event.pointerId);
  if (pointers.size < 2) twoFingerY = null;
  if (previous.type === 'touch') {
    const movement = Math.hypot(event.clientX - previous.startX, event.clientY - previous.startY);
    const duration = performance.now() - previous.time;
    const now = performance.now();
    if (movement < 10 && duration < 350) {
      if (now - lastTap < 330 && Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 35) {
        if (uiHidden) setUIHidden(false);
        else { boostPulse = 1.25; touchCruise = true; markManual(); showToast('Boost'); }
        lastTap = 0;
      } else {
        lastTap = now; lastTapX = event.clientX; lastTapY = event.clientY;
      }
    }
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('dblclick', () => {
  if (uiHidden) setUIHidden(false);
  else { boostPulse = 1.0; markManual(); }
});
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  boostPulse = Math.max(boostPulse, 0.45);
  markManual();
}, { passive: false });

for (const button of document.querySelectorAll('[data-touch]')) {
  const name = button.dataset.touch;
  const release = () => { touchButtons[name] = false; button.classList.remove('active'); };
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    touchButtons[name] = true;
    button.classList.add('active');
    try { button.setPointerCapture(event.pointerId); } catch (_) { /* capture is optional */ }
    markManual();
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
}

document.getElementById('tour-button').addEventListener('click', resumeTour);
document.getElementById('ride-button').addEventListener('click', toggleRide);
document.getElementById('courier-button').addEventListener('click', toggleCourier);
atlasButton.addEventListener('click', toggleAtlas);
atlasClose.addEventListener('click', closeAtlas);
atlasCancel.addEventListener('click', cancelNavigation);
document.getElementById('light-button').addEventListener('click', changeDaylight);
document.getElementById('hide-button').addEventListener('click', () => setUIHidden(true));

let frames = 0;
let running = false;
let raf = 0;
let last = performance.now();
let frameTimes = [];
let lastAdapt = 0;

function adapt(raw, now) {
  if (noAdapt || fixedQuality) return;
  frameTimes.push(Math.min(raw, 0.25));
  if (frameTimes.length > 55) frameTimes.shift();
  if (frameTimes.length < 55 || now - lastAdapt < 2800) return;
  const average = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
  if (average > 0.027) {
    if (quality.scale > 0.60) {
      quality.scale = Math.max(0.60, quality.scale - 0.10);
      resize();
    } else if (quality.cloudFraction > 0.45) quality.cloudFraction = Math.max(0.45, quality.cloudFraction - 0.15);
    else if (quality.particleFraction > 0.50) quality.particleFraction = Math.max(0.50, quality.particleFraction - 0.15);
    else quality.maxDistance = Math.max(1250, quality.maxDistance - 250);
    lastAdapt = now;
    frameTimes = [];
  } else if (average < 0.018 && quality.scale < 1.0) {
    quality.scale = Math.min(1.0, quality.scale + 0.05);
    resize();
    lastAdapt = now;
    frameTimes = [];
  }
}

function frame(now) {
  if (!running) return;
  const raw = Math.max(0.0001, (now - last) / 1000);
  last = now;
  const dt = Math.min(raw, 0.12);
  const amount = atlasOpen ? 0 : dt;
  simT += amount;
  update(amount);
  render();
  frames++;
  adapt(raw, now);
  raf = requestAnimationFrame(frame);
}

function startLoop() {
  if (running) return;
  running = true;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(raf);
}

window.__skyward = {
  ready: false,
  get frames() { return frames; },
  pause() { paused = true; stopLoop(); },
  resume() { paused = false; startLoop(); },
  step(dt, draw = true) {
    const amount = atlasOpen ? 0 : clamp(dt, 0, 0.12);
    simT += amount;
    update(amount);
    if (draw) { render(); frames++; }
  },
  setTime(t) {
    simT = Math.max(0, t); tourT = simT;
    update(0); render(); frames++;
  },
  setCamera(position, target) {
    if (atlasOpen) closeAtlas();
    hideCloudTransition();
    mode = 'free'; navigation = null;
    clearCourier();
    freePos = position.slice();
    freeAngles = cameraAngles(position, target);
    velocity = [0, 0, 0];
    update(0); render(); frames++;
  },
  landmark(index) { goLandmark(index); },
  atlas: toggleAtlas,
  tour: resumeTour,
  ride: toggleRide,
  courier: toggleCourier,
  daylight(index) { daylightIndex = clamp(index, 0, DAYLIGHT.length - 1); daylightTarget = DAYLIGHT[daylightIndex]; },
  info() {
    return {
      frames, simT, mode, tourIndex, tourDuration, camera: cameraPos.slice(),
      forward: cameraForward.slice(), velocity: velocity.slice(), fov,
      islands: world.islandCount, chunks: chunks.length, faces: totalFaces,
      ships: shipStates.length, flags: world.flags.length, windmills: world.windmills.length,
      clouds: world.clouds.length, cloudBanks: world.cloudBanks.length,
      cloudBankVoxels: cloudBankParts, cloudBankFaces,
      boxes: boxCount, drawCalls, generationMs,
      quality: { ...quality }, discovered, daylight: daylightTarget.name, aurora: daylightCurrent.aurora,
      canvas: [canvas.width, canvas.height], uiHidden,
      atlasOpen,
      atlasDestinations: atlasOpen ? atlasDestinations.map(destination => ({ index: destination.index, name: destination.name })) : [],
      navigation: navigation ? {
        kind: navigation.kind, phase: navigation.phase, landmark: navigation.landmark,
        t: navigation.t, phaseT: navigation.phaseT,
      } : null,
      cloudOpacity: Number(cloudTransition.style.opacity) || 0,
      ride: mode === 'ride' ? {
        pos: ride.pos.slice(), yaw: ride.angles.yaw, pitch: ride.angles.pitch,
        speed: ride.speed, vertical: ride.vertical, bank: ride.bank,
        boost: ride.boost, wingPhase: ride.wingPhase,
        wake: ride.wake.length, parts: ride.parts,
      } : null,
      rideButton: rideButton.textContent.trim(),
      courierButton: courierButton.textContent.trim(),
      courierText: courierText.textContent,
      courier: courier.active ? {
        active: courier.active, complete: courier.complete,
        elapsed: courier.elapsed, finishTime: courier.finishTime,
        nextGate: courier.nextGate, total: courier.gates.length,
        start: courier.start.slice(), streamers: courier.streamers.length, parts: courier.parts,
        gates: courier.gates.map(gate => ({
          center: gate.center.slice(), normal: gate.normal.slice(), radius: gate.radius, flash: gate.flash,
        })),
      } : null,
    };
  },
};

if (params.get('ui') === '0') setUIHidden(true);
update(0);
render();
frames++;
window.__skyward.ready = true;
if (!paused) startLoop();
