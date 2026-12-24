import { clamp, lerp, norm3, cross3, dot3, sub3, add3, scale3 } from './math.js';

export const MODE_NAMES = [
  'Miura-Ori Kinetic Canopy',
  'Crane Flock Awakening',
  'Waterbomb Geodesic Bloom',
  'Hyperbolic Pleated Saddle',
];

const CAMERA_PRESETS = [
  { az: 0.40, el: 0.58, dist: 17.6, target: [0, 2.4, 0], plane: 3.45 },
  { az: 0.52, el: 0.22, dist: 21.5, target: [0, 3.0, 0], plane: 2.8 },
  { az: 0.55, el: 0.28, dist: 15.0, target: [0, 2.1, 0], plane: 2.3 },
  { az: -0.36, el: 0.46, dist: 17.5, target: [0, 2.4, 0], plane: 2.5 },
];

export function createUI(state, canvas) {
  const $ = (id) => document.getElementById(id);
  const foldSlider = $('foldSlider'), windSlider = $('windSlider'), tempoSlider = $('tempoSlider');
  const foldVal = $('foldVal'), windVal = $('windVal'), tempoVal = $('tempoVal');
  const modeCaption = $('modeCaption');
  const pulseBtn = $('pulseBtn'), flockBtn = $('flockBtn');
  const breatheBtn = $('breatheBtn'), blueprintBtn = $('blueprintBtn');
  const hideUi = $('hideUi'), showUi = $('showUi');

  const setMode = (m) => {
    state.mode = m;
    modeCaption.textContent = MODE_NAMES[m];
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', +b.dataset.mode === m));
    const preset = CAMERA_PRESETS[m];
    camGoal.az = preset.az; camGoal.el = preset.el; camGoal.dist = preset.dist;
    camGoal.target = preset.target.slice();
  };
  const setTheme = (t) => {
    state.theme = t;
    document.body.classList.remove('theme-0', 'theme-1', 'theme-2');
    document.body.classList.add('theme-' + t);
    document.querySelectorAll('.theme-btn').forEach((b) => b.classList.toggle('active', +b.dataset.theme === t));
  };

  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => setMode(+b.dataset.mode)));
  document.querySelectorAll('.theme-btn').forEach((b) => b.addEventListener('click', () => setTheme(+b.dataset.theme)));

  const bindSlider = (input, label, key) => {
    input.addEventListener('input', () => {
      state[key] = +input.value / 100;
      label.textContent = input.value + '%';
    });
  };
  bindSlider(foldSlider, foldVal, 'foldPhase');
  bindSlider(windSlider, windVal, 'wind');
  bindSlider(tempoSlider, tempoVal, 'tempo');

  pulseBtn.addEventListener('click', () => triggerPulse(state.pointer.active ? state.pointer.world : [0, 2.6, 0]));
  flockBtn.addEventListener('click', () => {
    state.flockReleased = !state.flockReleased;
    flockBtn.textContent = state.flockReleased ? 'Regroup Flock' : 'Release Flock';
    if (state.mode !== 1) setMode(1);
    state.flockBurst = Math.max(state.flockBurst, 0.75);
  });
  breatheBtn.addEventListener('click', () => {
    state.autoBreathe = !state.autoBreathe;
    breatheBtn.classList.toggle('on', state.autoBreathe);
  });
  blueprintBtn.addEventListener('click', () => {
    state.blueprint = !state.blueprint;
    blueprintBtn.classList.toggle('on', state.blueprint);
  });
  hideUi.addEventListener('click', () => document.body.classList.add('ui-hidden'));
  showUi.addEventListener('click', () => document.body.classList.remove('ui-hidden'));

  function triggerPulse(pos) {
    state.ripples.push({ pos: pos.slice(), t0: state.time, strength: 1.0 });
    if (state.ripples.length > 6) state.ripples.shift();
    if (state.mode === 1) state.flockBurst = 1.0;
  }

  // ---- Damped orbit camera ----
  const camGoal = {
    az: CAMERA_PRESETS[0].az, el: CAMERA_PRESETS[0].el,
    dist: CAMERA_PRESETS[0].dist, target: CAMERA_PRESETS[0].target.slice(),
  };
  const cam = {
    az: camGoal.az, el: camGoal.el, dist: camGoal.dist,
    target: camGoal.target.slice(),
    eye: [0, 5, 12],
  };
  let dragging = false, lastX = 0, lastY = 0, lastInteract = 0;
  let downX = 0, downY = 0, moved = false;

  const setPointerFromEvent = (e) => {
    const r = canvas.getBoundingClientRect();
    state.pointer.ndc[0] = ((e.clientX - r.left) / r.width) * 2 - 1;
    state.pointer.ndc[1] = 1 - ((e.clientY - r.top) / r.height) * 2;
    state.pointer.active = true;
    lastInteract = state.time;
  };

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = false;
    lastX = downX = e.clientX; lastY = downY = e.clientY;
    lastInteract = state.time;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    setPointerFromEvent(e);
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) moved = true;
      camGoal.az -= dx * 0.0062;
      camGoal.el = clamp(camGoal.el + dy * 0.0048, 0.10, 1.32);
    }
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    if (!moved) triggerPulse(state.pointer.world);
    lastInteract = state.time;
    if (e && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { if (!dragging) state.pointer.active = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camGoal.dist = clamp(camGoal.dist * (1 + Math.sign(e.deltaY) * 0.075), 6.2, 26);
    lastInteract = state.time;
  }, { passive: false });

  setTheme(0);
  setMode(0);
  document.body.classList.add('theme-0');

  function update(dt) {
    const k = clamp(dt * 4.2, 0, 1);
    const idle = state.time - lastInteract > 2.2;
    const swayAz = idle ? Math.sin(state.time * 0.17) * 0.11 : 0;
    const swayEl = idle ? Math.sin(state.time * 0.23 + 1.2) * 0.035 : 0;
    cam.az = lerp(cam.az, camGoal.az + swayAz, k);
    cam.el = lerp(cam.el, camGoal.el + swayEl, k);
    cam.dist = lerp(cam.dist, camGoal.dist, k);
    for (let i = 0; i < 3; i++) cam.target[i] = lerp(cam.target[i], camGoal.target[i], k);
    const ce = Math.cos(cam.el), se = Math.sin(cam.el);
    cam.eye[0] = cam.target[0] + Math.sin(cam.az) * ce * cam.dist;
    cam.eye[1] = cam.target[1] + se * cam.dist;
    cam.eye[2] = cam.target[2] + Math.cos(cam.az) * ce * cam.dist;

    // Project pointer ray onto the sculpture's focal plane
    if (state.pointer.active) {
      const fwd = norm3(sub3(cam.target, cam.eye));
      const right = norm3(cross3(fwd, [0, 1, 0]));
      const up = cross3(right, fwd);
      const tanHalf = Math.tan(0.66 * 0.5);
      const aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
      const dir = norm3(add3(add3(fwd, scale3(right, state.pointer.ndc[0] * tanHalf * aspect)),
                             scale3(up, state.pointer.ndc[1] * tanHalf)));
      const planeY = CAMERA_PRESETS[state.mode].plane;
      let t = dir[1] < -0.02 ? (planeY - cam.eye[1]) / dir[1] : -1;
      if (t < 0 || t > 45) t = dot3(sub3(cam.target, cam.eye), fwd);
      const wp = add3(cam.eye, scale3(dir, clamp(t, 2, 36)));
      for (let i = 0; i < 3; i++) state.pointer.world[i] = lerp(state.pointer.world[i], wp[i], clamp(dt * 12, 0, 1));
    }
    // Prune expired click waves and decay flock burst
    while (state.ripples.length && state.time - state.ripples[0].t0 > 5.5) state.ripples.shift();
    state.flockBurst *= Math.exp(-dt * 1.6);
    return [cam.eye.slice(), cam.target.slice()];
  }

  return { update, triggerPulse, setMode, setTheme };
}
