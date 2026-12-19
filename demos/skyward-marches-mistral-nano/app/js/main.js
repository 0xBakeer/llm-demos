import { World, PALETTE } from './world.js';
import { Renderer } from './renderer.js';
import { clamp, lerp, smooth, v3 } from './math.js';

const canvas = document.getElementById('stage');
const fallback = document.getElementById('fallback');
const modeLabel = document.getElementById('mode-label');
const toast = document.getElementById('toast');
const dayButton = document.getElementById('day-button');
const rideButton = document.getElementById('ride-button');
const courierButton = document.getElementById('courier-button');
const courseCue = document.getElementById('course-cue');
const atlas = document.getElementById('atlas');
const atlasMap = document.getElementById('atlas-map');
const atlasDestinations = document.getElementById('atlas-destinations');
const atlasContext = atlasMap.getContext('2d');
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
let world;
let renderer;

try {
  world = new World();
  renderer = new Renderer(canvas, world);
} catch (error) {
  fallback.hidden = false;
  canvas.style.display = 'none';
  console.error(error);
}

if (renderer) {
  const state = {
    mode: 'tour',
    tourTime: 0,
    time: 0,
    daylight: 0.82,
    dayIndex: 0,
    camera: { position: [125, 82, 185], target: [0, 18, 0], fov: (coarsePointer ? 55 : 48) * Math.PI / 180, time: 0 },
    yaw: 0,
    pitch: 0,
    velocity: [0, 0, 0],
    renderScale: coarsePointer ? 0.65 : 0.75,
    quality: 1,
    paused: false,
    discovered: false,
    cameraCollision: false,
    atlasOpen: false,
    transition: null,
    landmarkCursor: 0,
    nav: null,
  };
  const keys = new Set();
  const virtual = new Set();
  const dayPalettes = [
    { value: 0.82, label: 'Golden hour' },
    { value: 0.42, label: 'Blue hour' },
    { value: 0.08, label: 'Night' },
    { value: 1.0, label: 'Daylight' },
  ];
  let dragging = false;
  let dragX = 0;
  let dragY = 0;
  let dragDistance = 0;
  let toastTimer = 0;
  let lastFrame = performance.now();
  let frameAverage = 16;
  let frameCount = 0;
  let lastStats = { drawCalls: 0, triangles: 0, visibleChunks: 0, dynamicInstances: 0 };

  const opening = world.sampleTour(0);
  state.camera.position = opening.position;
  state.camera.target = opening.target;

  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, state.renderScale);
  }
  resize();
  window.addEventListener('resize', resize);

  function setModeLabel(text) {
    modeLabel.textContent = text;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 5200);
  }

  function forwardVector() {
    const cp = Math.cos(state.pitch);
    return [cp * Math.cos(state.yaw), Math.sin(state.pitch), -cp * Math.sin(state.yaw)];
  }

  function dragonForward(d) {
    const cp = Math.cos(d.pitch);
    return [cp * Math.cos(d.yaw), Math.sin(d.pitch), -cp * Math.sin(d.yaw)];
  }

  function rideCameraTargets(d) {
    const forward = dragonForward(d);
    const right = v3.normalize([-forward[2], 0, forward[0]]);
    const desired = v3.add(d.position, v3.add(v3.scale(forward, -46), [0, 12, 0]));
    desired[0] += right[0] * d.roll * 10;
    desired[2] += right[2] * d.roll * 10;
    const target = v3.add(d.position, v3.add(v3.scale(forward, 28), [0, 2, 0]));
    return { desired, target };
  }

  function collisionSafeCamera(origin, desired) {
    const direction = v3.sub(desired, origin);
    const a = v3.dot(direction, direction);
    if (a < 0.001) return { position: desired, collided: false };
    let safeT = 1;
    for (const chunk of world.chunks) {
      const radius = chunk.radius * 0.62;
      const oc = v3.sub(origin, chunk.center);
      const c = v3.dot(oc, oc) - radius * radius;
      if (c < 0) continue;
      const b = 2 * v3.dot(oc, direction);
      const discriminant = b * b - 4 * a * c;
      if (discriminant < 0) continue;
      const t = (-b - Math.sqrt(discriminant)) / (2 * a);
      if (t > 0.04 && t < safeT) safeT = Math.max(0.08, t - 0.06);
    }
    return { position: v3.lerp(origin, desired, safeT), collided: safeT < 1 };
  }

  function setRideCamera(dt, immediate = false) {
    const d = world.dragon;
    const { desired, target } = rideCameraTargets(d);
    const safe = collisionSafeCamera(d.position, desired);
    state.cameraCollision = safe.collided;
    if (immediate) {
      state.camera.position = safe.position;
      state.camera.target = target;
    } else {
      const response = 1 - Math.exp(-dt * 7);
      state.camera.position = v3.lerp(state.camera.position, safe.position, response);
      state.camera.target = v3.lerp(state.camera.target, target, response);
    }
  }

  function clearCourse() {
    const course = world.course;
    course.active = false;
    course.completed = false;
    course.gateIndex = 0;
    course.elapsed = 0;
    course.previousPosition = null;
    course.streamers = [];
    for (const gate of course.gates) {
      gate.passed = false;
      gate.pulse = 0;
    }
    document.body.classList.remove('course-active');
    courseCue.textContent = '';
    courierButton.textContent = 'Courier run';
    courierButton.setAttribute('aria-label', 'Start dragon courier run');
  }

  function startCourse() {
    closeAtlas();
    if (state.mode !== 'ride') rideDragon();
    const course = world.course;
    course.active = true;
    course.completed = false;
    course.gateIndex = 0;
    course.startTime = state.time;
    course.elapsed = 0;
    course.previousPosition = [...world.dragon.position];
    course.streamers = [];
    course.celebrationTime = 0;
    for (const gate of course.gates) {
      gate.passed = false;
      gate.pulse = 0;
    }
    document.body.classList.add('course-active');
    courierButton.textContent = 'Exit run';
    courierButton.setAttribute('aria-label', 'Exit dragon courier run');
    setModeLabel('DRAGON COURIER');
    showToast('Courier run · follow the gold hoops · C replay · X exit');
  }

  function exitCourse() {
    if (!world.course.active) return;
    clearCourse();
    showToast('Courier run ended · normal riding');
  }

  function completeCourse() {
    const course = world.course;
    course.completed = true;
    course.elapsed = state.time - course.startTime;
    course.celebrationTime = state.time;
    const origin = course.gates[course.gates.length - 1].position;
    const colors = [PALETTE.gold, PALETTE.red, PALETTE.crystal, PALETTE.violet, PALETTE.cream];
    course.streamers = Array.from({ length: 72 }, (_, i) => {
      const angle = i * 2.39;
      const speed = 8 + (i % 7) * 2;
      return {
        origin: [...origin],
        velocity: [Math.cos(angle) * speed, 8 + (i % 5) * 2, Math.sin(angle) * speed],
        color: colors[i % colors.length],
        size: 0.5 + (i % 3) * 0.25,
        phase: i * 0.37,
      };
    });
    courierButton.textContent = 'Replay run';
    courierButton.setAttribute('aria-label', 'Replay dragon courier run');
    showToast(`Courier complete · ${course.elapsed.toFixed(1)}s · C replay · X exit`);
  }

  function updateCourse(dt) {
    const course = world.course;
    if (!course.active) return;
    for (const gate of course.gates) gate.pulse = Math.max(0, gate.pulse - dt * 1.5);
    course.elapsed = state.time - course.startTime;
    if (course.completed) {
      courseCue.textContent = `Courier complete · ${course.elapsed.toFixed(1)}s · C replay · X exit`;
      return;
    }
    const gate = course.gates[course.gateIndex];
    if (!gate) return;
    const dragon = world.dragon;
    if (course.previousPosition) {
      const previous = course.previousPosition;
      const previousDistance = v3.dot(v3.sub(previous, gate.position), gate.direction);
      const currentDistance = v3.dot(v3.sub(dragon.position, gate.position), gate.direction);
      if (previousDistance < 0 && currentDistance >= 0) {
        const t = previousDistance / (previousDistance - currentDistance);
        const hit = v3.lerp(previous, dragon.position, t);
        const offset = v3.sub(hit, gate.position);
        const axial = v3.dot(offset, gate.direction);
        const radial = v3.length(v3.sub(offset, v3.scale(gate.direction, axial)));
        if (radial <= gate.radius * 1.25) {
          gate.passed = true;
          gate.pulse = 1;
          course.gateIndex++;
          if (course.gateIndex >= course.gates.length) completeCourse();
        }
      }
    }
    course.previousPosition = [...dragon.position];
    if (course.completed) return;
    const next = course.gates[course.gateIndex];
    const toNext = v3.sub(next.position, dragon.position);
    const distance = v3.length(toNext);
    const forward = dragonForward(dragon);
    const right = v3.normalize([-forward[2], 0, forward[0]]);
    const side = v3.dot(toNext, right);
    const arrow = Math.abs(side) > 5 ? (side > 0 ? '↗' : '↖') : (toNext[1] > 5 ? '↑' : '↓');
    courseCue.textContent = `Hoop ${course.gateIndex + 1}/${course.gates.length} · ${distance.toFixed(0)}m ${arrow} · ${course.elapsed.toFixed(1)}s`;
  }

  function stopDragon() {
    clearCourse();
    document.body.classList.remove('ride-active');
    world.dragon.active = false;
    world.dragon.boost = false;
    rideButton.textContent = 'Ride';
    rideButton.setAttribute('aria-label', 'Ride dragon');
  }

  function rideDragon() {
    if (state.mode === 'ride') {
      dismountDragon();
      return;
    }
    if (state.transition) cancelTransition();
    closeAtlas();
    const d = world.dragon;
    const position = [85, 42, 115];
    const forward = v3.normalize(v3.sub([0, 28, 0], position));
    d.active = true;
    document.body.classList.add('ride-active');
    d.position = position;
    d.yaw = Math.atan2(-forward[2], forward[0]);
    d.pitch = Math.asin(clamp(forward[1], -1, 1));
    d.roll = 0;
    d.speed = 32;
    d.phase = 0;
    d.vertical = 0;
    d.boost = false;
    state.mode = 'ride';
    state.nav = null;
    keys.clear();
    virtual.clear();
    state.camera.fov = (coarsePointer ? 60 : 55) * Math.PI / 180;
    rideButton.textContent = 'Dismount';
    rideButton.setAttribute('aria-label', 'Dismount dragon');
    setModeLabel('DRAGON RIDE · G TO DISMOUNT');
    setRideCamera(0, true);
    showToast('Dragon ride · WASD or drag to steer · Shift to boost');
  }

  function dismountDragon() {
    const d = world.dragon;
    if (state.mode === 'ride') {
      const forward = dragonForward(d);
      state.camera.position = [...d.position];
      state.camera.target = d.position.map((v, i) => v + forward[i] * 60);
      state.yaw = d.yaw;
      state.pitch = d.pitch;
      state.velocity = forward.map((v) => v * d.speed * 0.45);
      state.mode = 'free';
      state.camera.fov = (coarsePointer ? 55 : 48) * Math.PI / 180;
      setModeLabel('FREE FLIGHT · DISMOUNTED');
    }
    stopDragon();
  }

  function toggleRide() {
    if (state.mode === 'ride') dismountDragon();
    else rideDragon();
  }

  function updateRide(dt) {
    const d = world.dragon;
    const left = keys.has('KeyA') || keys.has('ArrowLeft') || virtual.has('left');
    const right = keys.has('KeyD') || keys.has('ArrowRight') || virtual.has('right');
    const forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') || virtual.has('forward') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const vertical = (keys.has('KeyQ') || virtual.has('climb') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0) - (virtual.has('dive') ? 1 : 0);
    const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || virtual.has('boost');
    const turn = (left ? 1 : 0) - (right ? 1 : 0);
    d.yaw += turn * dt * 1.15;
    d.vertical = vertical;
    d.pitch = clamp(d.pitch + vertical * dt * 0.85 - (forwardInput < 0 ? dt * 0.18 : 0), -1.1, 1.1);
    d.roll = lerp(d.roll, turn * 0.55, 1 - Math.exp(-dt * 5));
    const targetSpeed = boost ? 78 : (forwardInput < 0 ? 18 : (forwardInput > 0 ? 46 : 32));
    d.speed = lerp(d.speed, targetSpeed, 1 - Math.exp(-dt * 2.5));
    d.phase += dt * (boost ? 11 : 5.5);
    d.boost = boost;
    const forward = dragonForward(d);
    for (let i = 0; i < 3; i++) d.position[i] += forward[i] * d.speed * dt;
    d.position[1] += vertical * 7 * dt;
    d.position[0] = clamp(d.position[0], -2200, 2200);
    d.position[1] = clamp(d.position[1], -180, 350);
    d.position[2] = clamp(d.position[2], -2200, 2200);
    setRideCamera(dt);
  }

  function enterFree() {
    if (state.transition) cancelTransition();
    closeAtlas();
    if (state.mode === 'ride') {
      dismountDragon();
      setModeLabel('FREE FLIGHT');
      return;
    }
    if (state.mode === 'tour') {
      const forward = v3.normalize(v3.sub(state.camera.target, state.camera.position));
      state.yaw = Math.atan2(-forward[2], forward[0]);
      state.pitch = Math.asin(clamp(forward[1], -1, 1));
      state.velocity = forward.map((v) => v * 18);
    }
    state.mode = 'free';
    state.nav = null;
    state.camera.fov = (coarsePointer ? 55 : 48) * Math.PI / 180;
    setModeLabel('FREE FLIGHT');
  }

  function resumeTour(reset = false) {
    if (state.transition) cancelTransition();
    closeAtlas();
    if (reset) state.tourTime = 0;
    stopDragon();
    state.mode = 'tour';
    state.nav = null;
    state.camera.fov = (coarsePointer ? 55 : 48) * Math.PI / 180;
    setModeLabel('AERIAL TOUR');
  }

  function visibleLandmarks() {
    return world.landmarks
      .map((landmark, index) => ({ ...landmark, index }))
      .filter((landmark) => !landmark.hidden || world.discovery.found);
  }

  function pathBlocked(from, to) {
    const direction = v3.sub(to, from);
    const a = v3.dot(direction, direction);
    if (a < 0.001) return false;
    for (const chunk of world.chunks) {
      const radius = chunk.radius * 0.58;
      const oc = v3.sub(from, chunk.center);
      const c = v3.dot(oc, oc) - radius * radius;
      if (c < 0) return true;
      const b = 2 * v3.dot(oc, direction);
      const discriminant = b * b - 4 * a * c;
      if (discriminant < 0) continue;
      const t = (-b - Math.sqrt(discriminant)) / (2 * a);
      if (t > 0.02 && t < 0.98) return true;
    }
    return false;
  }

  function openAtlas() {
    if (state.transition) cancelTransition();
    state.atlasOpen = true;
    atlas.hidden = false;
    document.body.classList.add('atlas-open');
    renderAtlasDestinations();
    drawAtlas();
  }

  function closeAtlas() {
    state.atlasOpen = false;
    atlas.hidden = true;
    document.body.classList.remove('atlas-open');
  }

  function toggleAtlas() {
    if (state.atlasOpen) closeAtlas();
    else openAtlas();
  }

  function drawAtlas() {
    const ctx = atlasContext;
    const w = atlasMap.width, h = atlasMap.height;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#1b3b58');
    gradient.addColorStop(1, '#102a43');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    const minX = -1500, maxX = 1500, minZ = -1400, maxZ = 1200;
    const scale = Math.min((w - 80) / (maxX - minX), (h - 80) / (maxZ - minZ));
    const ox = (w - (maxX - minX) * scale) / 2;
    const oy = (h - (maxZ - minZ) * scale) / 2;
    const project = (p) => [ox + (p[0] - minX) * scale, oy + (maxZ - p[2]) * scale];
    ctx.strokeStyle = 'rgba(238, 215, 164, .10)';
    ctx.lineWidth = 1;
    for (let x = -1500; x <= 1500; x += 500) {
      const a = project([x, 0, minZ]), b = project([x, 0, maxZ]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    for (let z = -1000; z <= 1000; z += 500) {
      const a = project([minX, 0, z]), b = project([maxX, 0, z]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    const islands = [world.near, ...world.islands].filter((island) => !island.kind || island.kind !== 'garden' || world.discovery.found);
    islands.forEach((island, index) => {
      const center = project([island.x, 0, island.z]);
      const radius = Math.max(3, island.r * scale);
      ctx.beginPath();
      for (let k = 0; k < 18; k++) {
        const angle = k / 18 * Math.PI * 2;
        const rr = radius * (0.82 + 0.18 * Math.sin(k * 2.3 + island.seed + index));
        const x = center[0] + Math.cos(angle) * rr;
        const y = center[1] + Math.sin(angle) * rr * 0.72;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = island.kind === 'alpine-citadel' ? '#71847e' : island.kind === 'green-port' ? '#3f7655' : island.kind === 'garden' ? '#65517c' : '#52705f';
      ctx.fill();
      ctx.strokeStyle = 'rgba(238, 215, 164, .48)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const landmark of visibleLandmarks()) {
      const p = project(landmark.position);
      ctx.beginPath(); ctx.arc(p[0], p[1], landmark.hidden ? 6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = landmark.hidden ? '#c39be8' : '#f2cf82'; ctx.fill();
      ctx.fillStyle = '#fff0c9';
      ctx.font = '12px Georgia, serif';
      ctx.fillText(landmark.short || landmark.name, p[0], p[1] - 12);
    }
    const playerPosition = state.mode === 'ride' ? world.dragon.position : state.camera.position;
    const player = project(playerPosition);
    const px = clamp(player[0], 12, w - 12), py = clamp(player[1], 12, h - 12);
    ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff3c4'; ctx.fill();
    ctx.fillStyle = '#fff3c4'; ctx.font = 'bold 11px Arial, sans-serif'; ctx.fillText('YOU', px, py + 20);
    // Elegant compass rose.
    const cx = w - 58, cy = 58;
    ctx.strokeStyle = '#e7c98e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - 36); ctx.lineTo(cx, cy + 36); ctx.moveTo(cx - 36, cy); ctx.lineTo(cx + 36, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - 25); ctx.lineTo(cx + 7, cy); ctx.lineTo(cx, cy + 25); ctx.lineTo(cx - 7, cy); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#f7dfa4'; ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('N', cx, cy - 43); ctx.fillText('S', cx, cy + 43); ctx.fillText('E', cx + 43, cy); ctx.fillText('W', cx - 43, cy);
  }

  function renderAtlasDestinations() {
    atlasDestinations.replaceChildren();
    for (const landmark of visibleLandmarks()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'atlas-destination';
      button.textContent = landmark.name;
      button.addEventListener('click', () => navigate(landmark.index));
      atlasDestinations.appendChild(button);
    }
  }

  function navigate(index) {
    const landmark = world.landmarks[index];
    if (!landmark) return;
    if (world.course.active) {
      showToast('Courier run active · press X to exit before traveling');
      return;
    }
    if (state.transition) cancelTransition();
    closeAtlas();
    stopDragon();
    state.camera.fov = (coarsePointer ? 55 : 48) * Math.PI / 180;
    const fromPosition = [...state.camera.position];
    const fromTarget = [...state.camera.target];
    const toPosition = [...landmark.camera];
    const toTarget = [...landmark.target];
    const blocked = pathBlocked(fromPosition, toPosition);
    const distance = v3.length(v3.sub(toPosition, fromPosition));
    if (blocked || distance > 500) {
      state.mode = 'transition';
      state.nav = null;
      state.transition = {
        start: state.time,
        duration: 1.6,
        fromPosition,
        fromTarget,
        toPosition,
        toTarget,
        name: landmark.name,
        switched: false,
      };
      document.body.classList.add('cloud-transition-active');
      setModeLabel(`CLOUD PASSAGE · ${landmark.name.toUpperCase()}`);
    } else {
      state.mode = 'navigate';
      state.transition = null;
      state.nav = {
        start: state.time,
        duration: clamp(distance / 180, 1.2, 3.2),
        fromPosition,
        fromTarget,
        toPosition,
        toTarget,
        name: landmark.name,
      };
      setModeLabel(`APPROACH · ${landmark.name.toUpperCase()}`);
    }
  }

  function navigateDestination(index) {
    const destinations = visibleLandmarks();
    const landmark = destinations[index];
    if (landmark) navigate(landmark.index);
  }

  function cycleLandmark() {
    const destinations = visibleLandmarks();
    if (!destinations.length) return;
    const landmark = destinations[state.landmarkCursor % destinations.length];
    state.landmarkCursor = (state.landmarkCursor + 1) % destinations.length;
    navigate(landmark.index);
  }

  function cancelTransition() {
    if (!state.transition) return;
    state.transition = null;
    state.mode = 'free';
    state.nav = null;
    document.body.classList.remove('cloud-transition-active');
    const forward = v3.normalize(v3.sub(state.camera.target, state.camera.position));
    state.yaw = Math.atan2(-forward[2], forward[0]);
    state.pitch = Math.asin(clamp(forward[1], -1, 1));
    state.velocity = forward.map((v) => v * 12);
    setModeLabel('FREE FLIGHT · ROUTE CANCELLED');
  }

  function updateTransition() {
    const transition = state.transition;
    if (!transition) return;
    const u = smooth((state.time - transition.start) / transition.duration);
    if (u >= 0.5 && !transition.switched) {
      state.camera.position = [...transition.toPosition];
      state.camera.target = [...transition.toTarget];
      transition.switched = true;
    }
    if (u >= 1) {
      state.transition = null;
      state.mode = 'free';
      document.body.classList.remove('cloud-transition-active');
      const forward = v3.normalize(v3.sub(state.camera.target, state.camera.position));
      state.yaw = Math.atan2(-forward[2], forward[0]);
      state.pitch = Math.asin(clamp(forward[1], -1, 1));
      state.velocity = forward.map((v) => v * 12);
      setModeLabel(`ARRIVED · ${transition.name.toUpperCase()}`);
    }
  }

  function cycleDay() {
    state.dayIndex = (state.dayIndex + 1) % dayPalettes.length;
    state.daylight = dayPalettes[state.dayIndex].value;
    dayButton.textContent = dayPalettes[state.dayIndex].label;
  }

  function toggleUI() {
    document.body.classList.toggle('ui-hidden');
  }

  function checkDiscovery() {
    const d = world.discovery;
    if (d.found) return;
    const distance = v3.length(v3.sub(state.camera.position, d.position));
    if (distance < d.radius) {
      d.found = true;
      state.discovered = true;
      document.body.classList.add('discovered');
      showToast('Discovery · The Hanging Garden — a secret beneath the Marches');
    }
  }

  function updateNavigation() {
    const nav = state.nav;
    if (!nav) return;
    const u = smooth((state.time - nav.start) / nav.duration);
    state.camera.position = v3.lerp(nav.fromPosition, nav.toPosition, u);
    state.camera.target = v3.lerp(nav.fromTarget, nav.toTarget, u);
    if (u >= 1) {
      state.mode = 'free';
      state.nav = null;
      const forward = v3.normalize(v3.sub(state.camera.target, state.camera.position));
      state.yaw = Math.atan2(-forward[2], forward[0]);
      state.pitch = Math.asin(clamp(forward[1], -1, 1));
      state.velocity = forward.map((v) => v * 12);
      setModeLabel('FREE FLIGHT');
    }
  }

  function updateFree(dt) {
    const left = keys.has('KeyA') || keys.has('ArrowLeft') || virtual.has('left');
    const right = keys.has('KeyD') || keys.has('ArrowRight') || virtual.has('right');
    const forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') || virtual.has('forward') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const vertical = (keys.has('KeyQ') || virtual.has('climb') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0) - (virtual.has('dive') ? 1 : 0);
    const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || virtual.has('boost');
    state.yaw += ((left ? 1 : 0) - (right ? 1 : 0)) * dt * 1.35;
    const forward = forwardVector();
    const rightVector = v3.normalize([-forward[2], 0, forward[0]]);
    const speed = boost ? 62 : 25;
    const desired = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      desired[i] = forward[i] * forwardInput * speed + rightVector[i] * 0 + [0, 1, 0][i] * vertical * speed * 0.72;
    }
    const response = 1 - Math.exp(-dt * (forwardInput || vertical ? 4.5 : 2.2));
    for (let i = 0; i < 3; i++) state.velocity[i] = lerp(state.velocity[i], desired[i], response);
    for (let i = 0; i < 3; i++) state.camera.position[i] += state.velocity[i] * dt;
    state.camera.position[0] = clamp(state.camera.position[0], -2200, 2200);
    state.camera.position[1] = clamp(state.camera.position[1], -180, 350);
    state.camera.position[2] = clamp(state.camera.position[2], -2200, 2200);
    const look = forwardVector();
    state.camera.target = state.camera.position.map((v, i) => v + look[i] * 60);
  }

  const flightKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape') {
      if (state.atlasOpen) closeAtlas();
      else if (state.transition) cancelTransition();
      else if (state.mode === 'navigate') {
        enterFree();
        setModeLabel('FREE FLIGHT · ROUTE CANCELLED');
      }
      return;
    }
    if (state.atlasOpen && (flightKeys.has(event.code) || event.code === 'KeyG' || event.code === 'KeyC')) closeAtlas();
    if (state.transition && flightKeys.has(event.code)) cancelTransition();
    if (flightKeys.has(event.code)) {
      if (state.mode !== 'free' && state.mode !== 'ride') enterFree();
      keys.add(event.code);
      event.preventDefault();
    }
    if (event.code === 'KeyM') toggleAtlas();
    if (event.code === 'KeyG') toggleRide();
    if (event.code === 'KeyC') {
      closeAtlas();
      startCourse();
    }
    if (event.code === 'KeyX') exitCourse();
    if (event.code === 'KeyT' || event.code === 'KeyR') resumeTour(true);
    if (event.code === 'KeyF') enterFree();
    if (event.code === 'KeyL') cycleLandmark();
    if (event.code === 'KeyK') cycleDay();
    if (event.code === 'KeyH') toggleUI();
    if (/^Digit[1-6]$/.test(event.code)) navigateDestination(Number(event.code.slice(-1)) - 1);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    if (state.transition) cancelTransition();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true;
    dragDistance = 0;
    dragX = event.clientX;
    dragY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragX;
    const dy = event.clientY - dragY;
    dragDistance += Math.abs(dx) + Math.abs(dy);
    if (dragDistance > 3 && state.mode !== 'free' && state.mode !== 'ride') enterFree();
    if (state.mode === 'free') {
      state.yaw -= dx * 0.004;
      state.pitch = clamp(state.pitch - dy * 0.004, -1.35, 1.35);
    } else if (state.mode === 'ride') {
      world.dragon.yaw -= dx * 0.004;
      world.dragon.pitch = clamp(world.dragon.pitch - dy * 0.004, -1.1, 1.1);
    }
    dragX = event.clientX;
    dragY = event.clientY;
  });
  const endDrag = (event) => {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  document.querySelectorAll('[data-landmark]').forEach((button) => {
    button.addEventListener('click', () => navigate(Number(button.dataset.landmark)));
  });
  document.getElementById('atlas-button').addEventListener('click', toggleAtlas);
  document.getElementById('atlas-close').addEventListener('click', closeAtlas);
  document.getElementById('tour-button').addEventListener('click', () => resumeTour(true));
  dayButton.addEventListener('click', cycleDay);
  document.getElementById('ride-button').addEventListener('click', toggleRide);
  courierButton.addEventListener('click', () => {
    if (world.course.active && !world.course.completed) exitCourse();
    else startCourse();
  });
  document.getElementById('hide-ui').addEventListener('click', toggleUI);
  document.getElementById('show-ui').addEventListener('click', toggleUI);
  document.querySelectorAll('[data-flight]').forEach((button) => {
    const action = button.dataset.flight;
    const start = (event) => {
      event.preventDefault();
      if (state.transition) cancelTransition();
      if (state.mode !== 'free' && state.mode !== 'ride') enterFree();
      virtual.add(action);
      button.setPointerCapture(event.pointerId);
    };
    const stop = (event) => {
      event.preventDefault();
      virtual.delete(action);
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener('pointerdown', start);
    button.addEventListener('pointerup', stop);
    button.addEventListener('pointercancel', stop);
  });

  function frame(now) {
    const dt = Math.min(0.10, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    frameAverage = lerp(frameAverage, dt * 1000, 0.045);
    if (!state.paused) {
      state.time += dt;
      if (state.mode === 'tour') {
        state.tourTime += dt;
        const shot = world.sampleTour(state.tourTime);
        state.camera.position = shot.position;
        state.camera.target = shot.target;
      } else if (state.mode === 'transition') {
        updateTransition();
      } else if (state.mode === 'navigate') {
        updateNavigation();
      } else if (state.mode === 'ride') {
        updateRide(dt);
        updateCourse(dt);
      } else {
        updateFree(dt);
      }
      checkDiscovery();
    }
    state.camera.time = state.time;
    lastStats = renderer.render(state.camera, state.daylight, state.quality);
    frameCount++;
    if (state.atlasOpen && frameCount % 6 === 0) drawAtlas();
    // Adaptive resolution keeps phones and software-rendered browsers responsive.
    if (!state.paused && frameCount % 30 === 0) {
      if (frameAverage > 34 && state.renderScale > 0.50) {
        state.renderScale = Math.max(0.50, state.renderScale - 0.10);
        resize();
      } else if (frameAverage < 20 && state.renderScale < 1) {
        state.renderScale = Math.min(1, state.renderScale + 0.05);
        resize();
      }
    }
    requestAnimationFrame(frame);
  }

  window.__skyward = {
    ready: true,
    worldStats: world.getStats(),
    getState: () => ({
      mode: state.mode,
      time: state.time,
      tourTime: state.tourTime,
      daylight: state.daylight,
      position: [...state.camera.position],
      target: [...state.camera.target],
      discovered: state.discovered,
      rideActive: state.mode === 'ride',
      dragonPosition: [...world.dragon.position],
      dragonYaw: world.dragon.yaw,
      dragonSpeed: world.dragon.speed,
      dragonBoost: world.dragon.boost,
      cameraCollision: state.cameraCollision,
      courseActive: world.course.active,
      courseCompleted: world.course.completed,
      courseGate: world.course.gateIndex,
      courseGateCount: world.course.gates.length,
      courseElapsed: world.course.elapsed,
      atlasOpen: state.atlasOpen,
      transitionActive: !!state.transition,
      renderScale: state.renderScale,
      ...lastStats,
    }),
    setTourTime: (time) => {
      stopDragon();
      state.camera.fov = (coarsePointer ? 55 : 48) * Math.PI / 180;
      state.mode = 'tour';
      state.tourTime = time;
      const shot = world.sampleTour(time);
      state.camera.position = shot.position;
      state.camera.target = shot.target;
      setModeLabel('AERIAL TOUR');
    },
    setPaused: (paused) => { state.paused = !!paused; },
    setDaylight: (value) => { state.daylight = clamp(value, 0, 1); },
    setRenderScale: (value) => { state.renderScale = clamp(value, 0.5, 1); resize(); },
    navigate: (index) => navigate(index),
    resumeTour: () => resumeTour(true),
    enterFree: () => enterFree(),
    toggleRide: () => toggleRide(),
    startCourse: () => startCourse(),
    exitCourse: () => exitCourse(),
    toggleAtlas: () => toggleAtlas(),
    closeAtlas: () => closeAtlas(),
    navigateDestination: (index) => navigateDestination(index),
    alignDragonToGate: () => {
      const course = world.course;
      if (!course.active || course.completed) return;
      const gate = course.gates[course.gateIndex];
      const dragon = world.dragon;
      const forward = v3.normalize(gate.direction);
      dragon.position = v3.sub(gate.position, v3.scale(forward, 14));
      dragon.yaw = Math.atan2(-forward[2], forward[0]);
      dragon.pitch = Math.asin(clamp(forward[1], -1, 1));
      dragon.roll = 0;
      dragon.speed = 32;
      dragon.vertical = 0;
      course.previousPosition = [...dragon.position];
      setRideCamera(0, true);
    },
    teleport: (position, target) => {
      stopDragon();
      state.mode = 'free';
      state.nav = null;
      state.camera.position = [...position];
      state.camera.target = target.every((v, i) => Math.abs(v - position[i]) < 0.001) ? [position[0] + 1, position[1], position[2]] : [...target];
      setModeLabel('FREE FLIGHT');
    },
  };
  requestAnimationFrame(frame);
}
