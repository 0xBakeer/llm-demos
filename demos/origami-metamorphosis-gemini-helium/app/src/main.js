// Origami Metamorphosis — Application Controller, Interaction & Animation Loop
import { clamp, damp, unprojectRay, intersectRayPlaneY } from './math.js';
import {
  MiuraOriCanopy,
  CraneFlockSystem,
  WaterbombBloom,
  HyperbolicSaddle,
} from './origami-geometry.js';
import { OrigamiRenderer } from './renderer.js';

const MODE_INFO = {
  miura: {
    subtitle: 'Miura-Ori Kinetic Canopy',
    cam: { yaw: -0.46, pitch: 0.33, dist: 13.8, targetY: 2.95, offsetX: 0.78 },
    defaultFold: 0.62,
  },
  cranes: {
    subtitle: 'Crane Flock Awakening',
    cam: { yaw: 0.28, pitch: 0.29, dist: 16.6, targetY: 3.55, offsetX: 0.85 },
    defaultFold: 0.94,
  },
  waterbomb: {
    subtitle: 'Waterbomb Geodesic Bloom',
    cam: { yaw: -0.24, pitch: 0.52, dist: 12.4, targetY: 2.95, offsetX: 0.72 },
    defaultFold: 0.58,
  },
  saddle: {
    subtitle: 'Hyperbolic Pleated Saddle',
    cam: { yaw: 0.54, pitch: 0.44, dist: 13.8, targetY: 2.95, offsetX: 0.78 },
    defaultFold: 0.68,
  },
};

function init() {
  const canvas = document.getElementById('gl-canvas');
  const fallback = document.getElementById('fallback-notice');

  let renderer;
  try {
    renderer = new OrigamiRenderer(canvas);
  } catch (err) {
    console.error('Origami Metamorphosis initialization error:', err);
    fallback.hidden = false;
    return;
  }

  // Architectures
  const architectures = {
    miura: new MiuraOriCanopy(),
    cranes: new CraneFlockSystem(),
    waterbomb: new WaterbombBloom(),
    saddle: new HyperbolicSaddle(),
  };

  // Simulation & Interaction State
  const state = {
    mode: 'miura',
    theme: 'kintsugi',
    time: 0,
    foldPhase: MODE_INFO.miura.defaultFold,
    userFold: MODE_INFO.miura.defaultFold,
    autoBreathe: true,
    breathePhase: 0.28,
    wind: 0.65,
    tempo: 1.0,
    showBlueprint: false,
    uiHidden: false,
    dockCollapsed: false,

    // Pointer world ripple state
    pointerNdcX: 0,
    pointerNdcY: 0,
    pointerInside: false,
    pointerWorld: [0, 3.0, 0],
    pointerTarget: [0, 3.0, 0],
    pointerStrength: 0,
    pointerTargetStrength: 0,

    // Harmonic radial click pulse
    pulseOrigin: [0, 3.0, 0],
    pulseRadius: 0,
    pulseStrength: 0,

    // Camera eye vector passed to shaders
    camEye: [0, 6, 12],
  };

  // Smooth damped orbit camera
  const cam = {
    yaw: MODE_INFO.miura.cam.yaw,
    pitch: MODE_INFO.miura.cam.pitch,
    dist: MODE_INFO.miura.cam.dist,
    targetYaw: MODE_INFO.miura.cam.yaw,
    targetPitch: MODE_INFO.miura.cam.pitch,
    targetDist: MODE_INFO.miura.cam.dist,
    targetY: MODE_INFO.miura.cam.targetY,
    goalTargetY: MODE_INFO.miura.cam.targetY,
    offsetX: MODE_INFO.miura.cam.offsetX,
    goalOffsetX: MODE_INFO.miura.cam.offsetX,
    idleTime: 0,
    dragging: false,
    dragMoved: 0,
    lastX: 0,
    lastY: 0,
  };

  // DOM References
  const modeSubtitle = document.getElementById('mode-subtitle');
  const modeBtns = Array.from(document.querySelectorAll('.mode-btn'));
  const themeBtns = Array.from(document.querySelectorAll('.theme-btn'));
  const foldSlider = document.getElementById('fold-slider');
  const foldValue = document.getElementById('fold-value');
  const windSlider = document.getElementById('wind-slider');
  const windValue = document.getElementById('wind-value');
  const tempoSlider = document.getElementById('tempo-slider');
  const tempoValue = document.getElementById('tempo-value');
  const breatheToggle = document.getElementById('breathe-toggle');
  const blueprintToggle = document.getElementById('blueprint-toggle');
  const pulseBtn = document.getElementById('pulse-btn');
  const flockBtn = document.getElementById('flock-btn');
  const flockBtnLabel = document.getElementById('flock-btn-label');
  const dock = document.getElementById('control-dock');
  const collapseBtn = document.getElementById('collapse-btn');
  const hideUiBtn = document.getElementById('hide-ui-btn');
  const restoreUiBtn = document.getElementById('restore-ui-btn');
  const hint = document.getElementById('interaction-hint');

  let interacted = false;
  function markInteracted() {
    if (!interacted) {
      interacted = true;
      hint.classList.add('faded');
    }
  }

  function updateCameraFramingForDock() {
    const info = MODE_INFO[state.mode].cam;
    const isNarrow = window.innerWidth <= 720;
    const shifted = !isNarrow && !state.uiHidden && !state.dockCollapsed;
    cam.goalOffsetX = shifted ? info.offsetX : 0.0;
  }

  function updateFlockLabel() {
    const isReleased = architectures.cranes.released;
    if (state.mode === 'cranes' && isReleased) {
      flockBtnLabel.textContent = 'Regroup Flock';
    } else {
      flockBtnLabel.textContent = 'Release Flock';
    }
  }

  function setMode(modeId) {
    if (!architectures[modeId] || state.mode === modeId) return;
    state.mode = modeId;
    const info = MODE_INFO[modeId];
    modeSubtitle.textContent = info.subtitle;
    modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === modeId));

    // Smooth cinematic re-framing
    cam.targetYaw = info.cam.yaw;
    cam.targetPitch = info.cam.pitch;
    cam.targetDist = info.cam.dist;
    cam.goalTargetY = info.cam.targetY;
    updateCameraFramingForDock();

    // Update default fold smoothly when entering a new sculpture
    state.userFold = info.defaultFold;
    state.foldPhase = info.defaultFold;
    if (modeId === 'cranes') {
      state.breathePhase = 1.15;
    }
    foldSlider.value = (state.foldPhase * 100).toFixed(1);
    foldValue.textContent = `${Math.round(state.foldPhase * 100)}%`;
    updateFlockLabel();

    // Subtle arrival fold wave
    triggerPulse(0, info.cam.targetY, 0, 0.72);
  }

  function setTheme(themeId) {
    state.theme = themeId;
    document.body.dataset.theme = themeId;
    renderer.setTheme(themeId);
    themeBtns.forEach((b) => b.classList.toggle('active', b.dataset.theme === themeId));
  }

  function triggerPulse(ox = 0, oy = 3.0, oz = 0, strength = 1.0) {
    state.pulseOrigin[0] = ox;
    state.pulseOrigin[1] = oy;
    state.pulseOrigin[2] = oz;
    state.pulseRadius = 0.05;
    state.pulseStrength = strength;
    if (state.mode === 'cranes') {
      architectures.cranes.triggerBurst();
    }
  }

  function toggleFlock() {
    markInteracted();
    const cranes = architectures.cranes;
    if (state.mode !== 'cranes') {
      setMode('cranes');
      cranes.resetToLattice();
      // Fold cleanly before lifting into murmuration
      state.userFold = 0.96;
      state.foldPhase = 0.88;
      foldSlider.value = '96';
      foldValue.textContent = '96%';
      cranes.setReleased(true);
    } else {
      cranes.setReleased(!cranes.released);
      if (!cranes.released) {
        state.userFold = 0.78;
        foldSlider.value = '78';
        foldValue.textContent = '78%';
      }
    }
    updateFlockLabel();
    triggerPulse(0, 3.2, 0, 0.95);
  }

  function toggleBlueprint() {
    state.showBlueprint = !state.showBlueprint;
    blueprintToggle.classList.toggle('active', state.showBlueprint);
    blueprintToggle.setAttribute('aria-pressed', String(state.showBlueprint));
  }

  function toggleBreathe() {
    state.autoBreathe = !state.autoBreathe;
    breatheToggle.classList.toggle('active', state.autoBreathe);
    breatheToggle.setAttribute('aria-pressed', String(state.autoBreathe));
  }

  function setUiHidden(hidden) {
    state.uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    updateCameraFramingForDock();
  }

  function setCollapsed(collapsed) {
    state.dockCollapsed = collapsed;
    dock.classList.toggle('collapsed', collapsed);
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    collapseBtn.title = collapsed ? 'Expand panel' : 'Collapse panel';
    updateCameraFramingForDock();
  }

  // Bind UI Events
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      markInteracted();
      setMode(btn.dataset.mode);
    });
  });

  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      markInteracted();
      setTheme(btn.dataset.theme);
    });
  });

  foldSlider.addEventListener('input', () => {
    markInteracted();
    const v = parseFloat(foldSlider.value) / 100;
    state.userFold = v;
    state.foldPhase = v;
    foldValue.textContent = `${Math.round(v * 100)}%`;
    // Pause auto-breathe when user manually scrubs so scrubber stays strictly tactile
    if (state.autoBreathe) {
      state.autoBreathe = false;
      breatheToggle.classList.remove('active');
      breatheToggle.setAttribute('aria-pressed', 'false');
    }
  });

  windSlider.addEventListener('input', () => {
    markInteracted();
    state.wind = parseFloat(windSlider.value) / 100;
    windValue.textContent = `${Math.round(state.wind * 100)}%`;
  });

  tempoSlider.addEventListener('input', () => {
    markInteracted();
    state.tempo = parseFloat(tempoSlider.value);
    tempoValue.innerHTML = `${state.tempo.toFixed(1)}&times;`;
  });

  breatheToggle.addEventListener('click', () => {
    markInteracted();
    toggleBreathe();
  });

  blueprintToggle.addEventListener('click', () => {
    markInteracted();
    toggleBlueprint();
  });

  pulseBtn.addEventListener('click', () => {
    markInteracted();
    triggerPulse(0, cam.targetY, 0, 1.15);
  });

  flockBtn.addEventListener('click', toggleFlock);
  collapseBtn.addEventListener('click', () => setCollapsed(!state.dockCollapsed));
  hideUiBtn.addEventListener('click', () => setUiHidden(true));
  restoreUiBtn.addEventListener('click', () => setUiHidden(false));

  // Pointer Orbit, Hover Ripple & Click Wave
  const rayOrigin = [0, 0, 0];
  const rayDir = [0, 0, 0];
  const rayHit = [0, 0, 0];
  let invVP = null;

  function updatePointerRay(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    state.pointerNdcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    state.pointerNdcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
    if (invVP) {
      unprojectRay(state.pointerNdcX, state.pointerNdcY, invVP, rayOrigin, rayDir);
      if (intersectRayPlaneY(rayOrigin, rayDir, cam.targetY, rayHit)) {
        state.pointerTarget[0] = clamp(rayHit[0], -7.5, 7.5);
        state.pointerTarget[1] = cam.targetY;
        state.pointerTarget[2] = clamp(rayHit[2], -7.5, 7.5);
        state.pointerTargetStrength = 1.0;
      } else {
        state.pointerTargetStrength = 0.0;
      }
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    markInteracted();
    cam.dragging = true;
    cam.dragMoved = 0;
    cam.lastX = e.clientX;
    cam.lastY = e.clientY;
    cam.idleTime = 0;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
    updatePointerRay(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointermove', (e) => {
    state.pointerInside = true;
    updatePointerRay(e.clientX, e.clientY);
    if (cam.dragging) {
      const dx = e.clientX - cam.lastX;
      const dy = e.clientY - cam.lastY;
      cam.dragMoved += Math.hypot(dx, dy);
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      cam.targetYaw -= dx * 0.0062;
      cam.targetPitch = clamp(cam.targetPitch + dy * 0.0052, 0.08, 1.38);
      cam.idleTime = 0;
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!cam.dragging) return;
    cam.dragging = false;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (cam.dragMoved < 6) {
      // Crisp tap/click sends a harmonic fold wave pulse from click point!
      updatePointerRay(e.clientX, e.clientY);
      triggerPulse(state.pointerTarget[0], state.pointerTarget[1], state.pointerTarget[2], 1.15);
    }
  });

  canvas.addEventListener('pointerleave', () => {
    state.pointerInside = false;
    state.pointerTargetStrength = 0.0;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    markInteracted();
    cam.targetDist = clamp(cam.targetDist + e.deltaY * 0.0085, 6.2, 22.0);
    cam.idleTime = 0;
  }, { passive: false });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === '1') { markInteracted(); setMode('miura'); }
    else if (k === '2') { markInteracted(); setMode('cranes'); }
    else if (k === '3') { markInteracted(); setMode('waterbomb'); }
    else if (k === '4') { markInteracted(); setMode('saddle'); }
    else if (k === ' ') { e.preventDefault(); markInteracted(); triggerPulse(0, cam.targetY, 0, 1.15); }
    else if (k === 'b') { markInteracted(); toggleBlueprint(); }
    else if (k === 'a') { markInteracted(); toggleBreathe(); }
    else if (k === 'f') { toggleFlock(); }
    else if (k === 'h') { setUiHidden(!state.uiHidden); }
  });

  window.addEventListener('resize', () => {
    renderer.resize();
    updateCameraFramingForDock();
  });

  // Expose minimal clean read-only state hook for automated diagnostics
  window.__origamiState = () => ({
    mode: state.mode,
    theme: state.theme,
    foldPhase: Number(state.foldPhase.toFixed(3)),
    blueprint: state.showBlueprint,
    cranesReleased: architectures.cranes.released,
  });

  updateCameraFramingForDock();

  // Gentle opening fold pulse
  setTimeout(() => {
    triggerPulse(0, cam.targetY, 0, 0.55);
  }, 450);

  // Main RequestAnimationFrame Loop
  let lastNow = performance.now();
  function frame(now) {
    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    state.time += dt * state.tempo;

    // Auto-Breathe continuous kinematic cycle
    if (state.autoBreathe) {
      state.breathePhase += dt * state.tempo * 0.48;
      if (state.mode === 'cranes') {
        if (architectures.cranes.released) {
          state.foldPhase = damp(state.foldPhase, 1.0, 4.0, dt);
        } else {
          // Graceful cycle from flat sheets (0.04) to sculpted cranes (0.98)
          const c = 0.5 + 0.5 * Math.sin(state.breathePhase * 0.85);
          state.foldPhase = 0.05 + 0.93 * Math.pow(c, 0.72);
        }
      } else if (state.mode === 'miura') {
        state.foldPhase = 0.50 + 0.34 * Math.sin(state.breathePhase);
      } else if (state.mode === 'waterbomb') {
        state.foldPhase = 0.52 + 0.38 * Math.sin(state.breathePhase * 0.9);
      } else {
        state.foldPhase = 0.56 + 0.34 * Math.sin(state.breathePhase * 0.85);
      }
      foldSlider.value = (state.foldPhase * 100).toFixed(1);
      foldValue.textContent = `${Math.round(state.foldPhase * 100)}%`;
    } else {
      state.foldPhase = damp(state.foldPhase, state.userFold, 8.0, dt);
    }

    // Damped pointer ripple & harmonic wave expansion
    state.pointerWorld[0] = damp(state.pointerWorld[0], state.pointerTarget[0], 11.0, dt);
    state.pointerWorld[1] = damp(state.pointerWorld[1], state.pointerTarget[1], 11.0, dt);
    state.pointerWorld[2] = damp(state.pointerWorld[2], state.pointerTarget[2], 11.0, dt);
    state.pointerStrength = damp(state.pointerStrength, state.pointerInside ? state.pointerTargetStrength : 0.0, 6.0, dt);

    if (state.pulseStrength > 0.002) {
      state.pulseRadius += dt * (4.6 + state.tempo * 2.2);
      state.pulseStrength *= Math.exp(-dt * 0.95);
    } else {
      state.pulseStrength = 0;
    }

    // Smooth camera orbit + subtle living studio sway when idle
    cam.idleTime += dt;
    const swayAmt = Math.min(Math.max((cam.idleTime - 1.2) / 3.0, 0.0), 1.0);
    const swayYaw = Math.sin(state.time * 0.16) * 0.11 * swayAmt;
    const swayPitch = Math.sin(state.time * 0.11 + 1.2) * 0.025 * swayAmt;

    cam.yaw = damp(cam.yaw, cam.targetYaw + swayYaw, 4.2, dt);
    cam.pitch = damp(cam.pitch, clamp(cam.targetPitch + swayPitch, 0.08, 1.38), 4.2, dt);
    cam.dist = damp(cam.dist, cam.targetDist, 4.5, dt);
    cam.targetY = damp(cam.targetY, cam.goalTargetY, 3.8, dt);
    cam.offsetX = damp(cam.offsetX, cam.goalOffsetX, 3.6, dt);

    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    // Offset camera target slightly along camera-right axis so hero sits centered in left-open viewport
    const rightX = Math.cos(cam.yaw);
    const rightZ = -Math.sin(cam.yaw);
    const target = [rightX * cam.offsetX, cam.targetY, rightZ * cam.offsetX];
    const eye = [
      target[0] + Math.sin(cam.yaw) * cp * cam.dist,
      target[1] + sp * cam.dist,
      target[2] + Math.cos(cam.yaw) * cp * cam.dist,
    ];
    state.camEye[0] = eye[0];
    state.camEye[1] = eye[1];
    state.camEye[2] = eye[2];

    invVP = renderer.updateCamera(eye, target);

    // Update active origami architecture geometry
    const active = architectures[state.mode];
    const mesh = active.update(state, dt);

    // Render full sunlit gallery scene
    renderer.render(mesh, state, dt);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

init();
