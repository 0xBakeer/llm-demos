// Bootstrap & interaction controller for The Skyward Marches.
// Starts directly in motion on the Atlas Cover shot with zero start screen.

import { buildWorld } from './world.js';
import { buildDynamicEntities } from './entities.js';
import { buildCloudSystem } from './clouds.js';
import { CameraController, TOUR_SHOTS } from './camera.js';
import { SkywardEngine, DAYLIGHT_PRESETS } from './engine.js';
import { COURIER_GATES } from './course.js';
import { SkyAtlas } from './atlas.js';

function boot() {
  const canvas = document.getElementById('scene');
  const hud = document.getElementById('hud');
  const restoreBtn = document.getElementById('restore-hud');
  const regionLabel = document.getElementById('region-label');
  const btnTour = document.getElementById('btn-tour');
  const tourLabel = document.getElementById('tour-label');
  const btnRide = document.getElementById('btn-ride');
  const rideLabel = document.getElementById('ride-label');
  const btnRun = document.getElementById('btn-run');
  const runLabel = document.getElementById('run-label');
  const courseHud = document.getElementById('course-hud');
  const courseCue = document.getElementById('course-cue');
  const courseCount = document.getElementById('course-count');
  const courseTime = document.getElementById('course-time');
  const courseExit = document.getElementById('course-exit');
  const courseFinish = document.getElementById('course-finish');
  const finishTime = document.getElementById('finish-time');
  const btnReplay = document.getElementById('btn-replay');
  const btnFinishExit = document.getElementById('btn-finish-exit');
  const btnAtlas = document.getElementById('btn-atlas');
  const atlasPanel = document.getElementById('atlas-panel');
  const atlasChart = document.getElementById('atlas-chart');
  const atlasList = document.getElementById('atlas-list');
  const atlasNote = document.getElementById('atlas-note');
  const atlasClose = document.getElementById('atlas-close');
  const cloudVeil = document.getElementById('cloud-veil');
  const btnLight = document.getElementById('btn-light');
  const lightLabel = document.getElementById('light-label');
  const btnHide = document.getElementById('btn-hide');
  const hint = document.getElementById('controls-hint');
  const toast = document.getElementById('discovery-toast');
  const touchUI = document.getElementById('touch-ui');
  const stickZone = document.getElementById('stick-zone');
  const stickKnob = document.getElementById('stick-knob');
  const tUp = document.getElementById('t-up');
  const tDown = document.getElementById('t-down');
  const tBoost = document.getElementById('t-boost');

  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  // Build world, dynamic entities & clouds synchronously (< ~0.5s)
  const world = buildWorld();
  const entities = buildDynamicEntities(world);
  const clouds = buildCloudSystem();

  let engine;
  try {
    engine = new SkywardEngine(canvas, world, entities, clouds);
  } catch (err) {
    document.getElementById('webgl-fallback').hidden = false;
    console.error(err);
    return;
  }

  const camera = new CameraController(world.colliders, world.secretPos);
  let uiHidden = false;
  let atlasOpen = false;
  let toastTimer = null;
  let veilTimer = null;
  const cancelCloudVeil = () => {
    clearTimeout(veilTimer);
    cloudVeil.classList.remove('active');
  };

  const triggerCloudVeil = (onMidpoint) => {
    cloudVeil.classList.add('active');
    clearTimeout(veilTimer);
    veilTimer = setTimeout(() => {
      onMidpoint();
      veilTimer = setTimeout(() => cloudVeil.classList.remove('active'), 120);
    }, 340);
  };

  const travelTo = (lm) => {
    fadeHintNow();
    const res = camera.goToLandmark(lm, triggerCloudVeil);
    if (res && res.blocked) {
      atlasNote.textContent = 'Exit Run first to travel';
      setTimeout(() => { atlasNote.textContent = 'Select a destination'; }, 2400);
      return;
    }
    setAtlasOpen(false);
  };

  const skyAtlas = new SkyAtlas(atlasChart, world, travelTo);

  const updateRegion = (name, sub) => {
    regionLabel.textContent = sub ? `${name} · ${sub}` : name;
  };
  const updateCourseUI = () => {
    const active = camera.course.active;
    const finished = camera.course.finished;
    courseHud.hidden = !active || finished || uiHidden;
    courseFinish.hidden = !active || !finished || uiHidden;
    btnRun.classList.toggle('active', active);
    runLabel.textContent = active ? 'Exit Run' : 'Run';
    courseCount.textContent = `${Math.min(camera.course.index + 1, COURIER_GATES.length)} / ${COURIER_GATES.length}`;
    if (finished) {
      finishTime.textContent = `${camera.course.elapsed.toFixed(1)}s`;
    }
  };
  camera.course.onChange = updateCourseUI;

  const updateModeUI = (mode) => {
    const touring = mode === 'tour';
    const riding = mode === 'ride';
    btnTour.classList.toggle('active', touring);
    tourLabel.textContent = touring ? 'Tour' : 'Fly';
    btnRide.classList.toggle('ride-active', riding);
    rideLabel.textContent = riding ? 'Dismount' : 'Ride';
    btnRun.hidden = !riding;
    updateCourseUI();
    if (isTouch) touchUI.hidden = touring || uiHidden;
  };

  camera.onRegionChange = updateRegion;
  camera.onModeChange = updateModeUI;
  camera.onDiscover = () => {
    renderPlaces();
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 6800);
  };

  // Fade out the tiny controls hint gracefully after ~7s (or on first interaction)
  const hintTimer = setTimeout(() => hint.classList.add('faded'), 7200);
  const fadeHintNow = () => {
    clearTimeout(hintTimer);
    hint.classList.add('faded');
  };

  // Build compact landmark list inside the Atlas panel (secret stays hidden until discovered!)
  const renderPlaces = () => {
    atlasList.innerHTML = '';
    const list = world.landmarks.filter((lm) => !lm.secret || camera.secretFound);
    list.forEach((lm, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = lm.secret ? 'place-btn secret' : 'place-btn';
      btn.setAttribute('role', 'menuitem');
      const keyHint = idx < 9 ? `${idx + 1} · ` : '';
      btn.innerHTML = `<strong>${lm.name}</strong><span>${keyHint}${lm.subtitle}</span>`;
      btn.addEventListener('click', () => travelTo(lm));
      atlasList.appendChild(btn);
    });
    skyAtlas.renderPins(camera.secretFound);
  };
  renderPlaces();

  const setAtlasOpen = (open) => {
    atlasOpen = open;
    atlasPanel.hidden = !open;
    btnAtlas.setAttribute('aria-expanded', open ? 'true' : 'false');
    btnAtlas.classList.toggle('active', open);
    if (open) {
      skyAtlas.updatePlayer(camera.pos, camera.target, camera.secretFound);
      atlasNote.textContent = camera.course.active && !camera.course.finished
        ? 'Run active · Exit Run to travel'
        : 'Select a destination';
    }
  };
  const setPlacesOpen = setAtlasOpen;

  const setUIHidden = (hidden) => {
    uiHidden = hidden;
    hud.classList.toggle('ui-hidden', hidden);
    restoreBtn.hidden = !hidden;
    if (hidden) setAtlasOpen(false);
    updateCourseUI();
    if (isTouch) touchUI.hidden = hidden || camera.mode === 'tour';
  };

  const cycleLight = () => {
    const p = engine.cycleDaylight();
    lightLabel.textContent = p.label;
    fadeHintNow();
  };

  btnTour.addEventListener('click', () => {
    fadeHintNow();
    setPlacesOpen(false);
    camera.toggleTour();
  });
  btnRide.addEventListener('click', () => {
    fadeHintNow();
    setPlacesOpen(false);
    camera.toggleRide();
  });
  const toggleRun = () => {
    fadeHintNow();
    setPlacesOpen(false);
    if (camera.course.active) camera.exitCourierRun();
    else camera.startCourierRun();
  };
  btnRun.addEventListener('click', toggleRun);
  courseExit.addEventListener('click', () => camera.exitCourierRun());
  btnReplay.addEventListener('click', () => camera.startCourierRun());
  btnFinishExit.addEventListener('click', () => camera.exitCourierRun());
  btnAtlas.addEventListener('click', (e) => {
    e.stopPropagation();
    fadeHintNow();
    setAtlasOpen(!atlasOpen);
  });
  atlasClose.addEventListener('click', () => setAtlasOpen(false));
  btnLight.addEventListener('click', cycleLight);
  btnHide.addEventListener('click', () => setUIHidden(true));
  restoreBtn.addEventListener('click', () => setUIHidden(false));

  // Close Atlas on outside click
  window.addEventListener('pointerdown', (e) => {
    if (atlasOpen && !atlasPanel.contains(e.target) && !btnAtlas.contains(e.target)) {
      setAtlasOpen(false);
    }
  });

  // Pointer drag look/steer on canvas (works seamlessly for mouse & touch!)
  let dragging = false;
  let lastX = 0, lastY = 0;
  let lookPointerId = null;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    lookPointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
    fadeHintNow();
    cancelCloudVeil();
    if (camera.mode !== 'ride') camera.enterFreeFlight();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0046 : 0.0036;
    camera.rotate(dx * sens, -dy * sens);
  });

  const endDrag = (e) => {
    if (e.pointerId !== lookPointerId) return;
    dragging = false;
    lookPointerId = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    fadeHintNow();
    camera.zoom(-e.deltaY);
  }, { passive: false });

  // Touch virtual thumbstick & climb/dive/boost buttons
  let stickId = null;
  let stickOrigin = { x: 0, y: 0 };
  const maxR = 34;

  stickZone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    stickId = e.pointerId;
    const rect = stickZone.getBoundingClientRect();
    stickOrigin = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    stickZone.setPointerCapture(e.pointerId);
    if (camera.mode !== 'ride') camera.enterFreeFlight();
    fadeHintNow();
  });
  stickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    const dx = e.clientX - stickOrigin.x;
    const dy = e.clientY - stickOrigin.y;
    const d = Math.hypot(dx, dy);
    const scale = d > maxR ? maxR / d : 1;
    const nx = dx * scale;
    const ny = dy * scale;
    stickKnob.style.transform = `translate(${nx}px, ${ny}px)`;
    camera.touchMove.x = nx / maxR;
    camera.touchMove.y = -ny / maxR;
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stickKnob.style.transform = '';
    camera.touchMove.x = 0;
    camera.touchMove.y = 0;
  };
  stickZone.addEventListener('pointerup', endStick);
  stickZone.addEventListener('pointercancel', endStick);

  const bindHold = (btn, onSet) => {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      btn.classList.add('active');
      if (camera.mode !== 'ride') camera.enterFreeFlight();
      onSet(true);
    });
    const off = () => { btn.classList.remove('active'); onSet(false); };
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', off);
  };
  bindHold(tUp, (on) => { camera.touchMove.climb = on ? 1 : 0; });
  bindHold(tDown, (on) => { camera.touchMove.climb = on ? -1 : 0; });
  bindHold(tBoost, (on) => { camera.touchMove.boost = on; });

  // Keyboard shortcuts & free flight
  window.addEventListener('keydown', (e) => {
    if (e.repeat && ['KeyT', 'KeyL', 'KeyH', 'KeyR', 'KeyG', 'KeyF', 'KeyM'].includes(e.code)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    camera.keys.add(e.code);
    if (e.code === 'KeyT') { fadeHintNow(); camera.toggleTour(); }
    else if (e.code === 'KeyG') { fadeHintNow(); setAtlasOpen(false); camera.toggleRide(); }
    else if (e.code === 'KeyF') { toggleRun(); }
    else if (e.code === 'KeyM') { fadeHintNow(); setAtlasOpen(!atlasOpen); }
    else if (e.code === 'KeyL') { cycleLight(); }
    else if (e.code === 'KeyH') { setUIHidden(!uiHidden); }
    else if (e.code === 'KeyR') { fadeHintNow(); camera.startTour(true); }
    else if (e.code === 'Escape') {
      if (atlasOpen) setAtlasOpen(false);
      else if (camera.course.active) camera.exitCourierRun();
      else if (camera.mode === 'ride') camera.enterFreeFlight();
    }
    else if (e.code.startsWith('Digit')) {
      const n = parseInt(e.code.slice(5), 10);
      const list = world.landmarks.filter((lm) => !lm.secret || camera.secretFound);
      if (n >= 1 && n <= list.length) {
        travelTo(list[n - 1]);
      }
    } else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      fadeHintNow();
      cancelCloudVeil();
    }
  });
  window.addEventListener('keyup', (e) => {
    camera.keys.delete(e.code);
  });
  window.addEventListener('blur', () => camera.keys.clear());

  // Responsive resize
  window.addEventListener('resize', () => engine.resize());

  // WebGL context-loss resilience
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Expose lightweight runtime inspector for verification
  window.__skyward = {
    getState: () => ({
      mode: camera.mode,
      pos: camera.pos.slice(),
      target: camera.target.slice(),
      tourTime: camera.tourTime,
      shot: camera.currentShotName,
      riding: camera.mode === 'ride',
      dragonPos: camera.dragon.pos.slice(),
      dragonSpeed: camera.dragon.speed,
      dragonBank: camera.dragon.bank,
      dragonFold: camera.dragon.wingFold,
      courseActive: camera.course.active,
      courseIndex: camera.course.index,
      courseFinished: camera.course.finished,
      courseElapsed: camera.course.elapsed,
      streamers: camera.course.streamers.length,
      secretFound: camera.secretFound,
      daylight: DAYLIGHT_PRESETS[engine.dayIndex].id,
      stats: engine.lastStats,
      islands: world.islands.length,
      vessels: entities.vessels.length,
    }),
    setTourTime: (t) => { camera.mode = 'tour'; camera.tourTime = t; camera.tourBlend = 1; },
    setDaylight: (i) => {
      const p = engine.setDaylight(i);
      engine.activeLight = engine.clonePreset(p);
      lightLabel.textContent = p.label;
    },
    setCamera: (pos, target, fov = 50) => {
      camera.mode = 'free';
      camera.pos = pos.slice();
      camera.target = target.slice();
      const dx = target[0] - pos[0], dy = target[1] - pos[1], dz = target[2] - pos[2];
      camera.yaw = Math.atan2(dx, -dz);
      camera.pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
      camera.fov = fov;
      updateModeUI('free');
    },
    setUIHidden,
    setPlacesOpen: setAtlasOpen,
    setAtlasOpen,
    goLandmark: (id) => {
      const lm = world.landmarks.find((l) => l.id === id);
      if (lm) travelTo(lm);
    },
    toggleRide: () => camera.toggleRide(),
    enterRide: () => camera.enterRide(),
    startRun: () => camera.startCourierRun(),
    exitRun: () => camera.exitCourierRun(),
    setDragonPos: (p, yaw = null, pitch = 0) => {
      camera.dragon.pos = p.slice();
      if (yaw !== null) camera.dragon.yaw = yaw;
      camera.dragon.pitch = pitch;
    },
    gates: COURIER_GATES.map((g) => g.pos),
    tours: TOUR_SHOTS.map((s) => s.name),
  };

  // Animation loop — starts moving immediately on Frame 1!
  let simTime = 0;
  let lastTs = performance.now();

  function frame(ts) {
    const dtMs = Math.max(1, ts - lastTs);
    const dt = Math.min(dtMs / 1000, 0.05);
    lastTs = ts;
    simTime += dt;

    camera.update(dt, world.landmarks);
    if (camera.course.active && !camera.course.finished) {
      courseTime.textContent = `${camera.course.elapsed.toFixed(1)}s`;
      const cue = camera.course.getCueAngle(camera.dragon);
      if (cue) {
        const deg = Math.atan2(cue.relYaw, Math.max(0.25, cue.pitchDiff * 0.6 + 0.6)) * (180 / Math.PI);
        courseCue.style.transform = `rotate(${Math.max(-135, Math.min(135, deg)).toFixed(1)}deg)`;
      }
    }
    if (atlasOpen) {
      skyAtlas.updatePlayer(camera.pos, camera.target, camera.secretFound);
    }
    engine.render(camera, simTime, dt);
    engine.adaptQuality(dtMs);

    requestAnimationFrame(frame);
  }

  // Render first frame synchronously before scheduling loop for zero blank flash
  camera.update(0.016, world.landmarks);
  engine.render(camera, 0.016, 0.016);
  requestAnimationFrame(frame);
}

boot();
