/* The Skyward Marches — instant-motion camera, free flight, navigation, adaptive quality. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const SC = global.SM.SCENE;
  const COURIER = global.SM.COURIER;

  const canvas = document.getElementById('view');
  const ui = document.getElementById('ui');
  const titleEl = document.getElementById('title');
  const hintEl = document.getElementById('hint');
  const modeLabel = document.getElementById('modeLabel');
  const placeLabel = document.getElementById('placeLabel');
  const rideBtn = document.getElementById('rideBtn');
  const runBtn = document.getElementById('runBtn');
  const courierHud = document.getElementById('courierHud');
  const celebrateEl = document.getElementById('celebrate');
  const lightBtn = document.getElementById('lightBtn');
  const tourBtn = document.getElementById('tourBtn');
  const hideBtn = document.getElementById('hideBtn');
  const atlasBtn = document.getElementById('atlasBtn');
  const atlasEl = document.getElementById('atlas');
  const atlasMap = document.getElementById('atlasMap');
  const atlasClose = document.getElementById('atlasClose');
  const atlasDestinations = document.getElementById('atlasDestinations');
  const atlasNote = document.getElementById('atlasNote');
  const cloudVeil = document.getElementById('cloudVeil');
  const discoveryEl = document.getElementById('discovery');
  const fallbackEl = document.getElementById('fallback');

  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const isTouch = coarse || (navigator.maxTouchPoints > 0 && window.innerWidth < 1000);
  if (isTouch) document.body.classList.add('touch');
  const quality = isTouch ? 'low' : 'high';

  let scene, renderer;
  try {
    scene = SC.buildScene(quality);
    renderer = new global.SM.RENDER.Renderer(canvas, scene, {
      shadows: !isTouch,
      antialias: !isTouch,
      shadowSize: isTouch ? 512 : 1024
    });
  } catch (e) {
    console.error(e);
    fallbackEl.style.display = 'grid';
    return;
  }
  const chart = global.SM.ATLAS.create(atlasMap, scene);

  // ---- Camera & flight state ----
  const DAYLIGHTS = ['golden', 'noon', 'dusk', 'night'];
  const DAY_NAMES = ['Golden', 'Noon', 'Dusk', 'Night'];
  let dayIndex = 0;
  let discovered = false;
  let uiHidden = false;
  let mode = 'tour'; // tour | fly | goto | dragon
  let tourTime = 0;
  let elapsed = 0;
  let hintFaded = false;
  const baseHintHTML = hintEl.innerHTML;
  const rideHintHTML =
    'Drag / <kbd>Arrows</kbd> steer &nbsp;·&nbsp; <kbd>A</kbd>/<kbd>D</kbd> bank &nbsp;·&nbsp; ' +
    '<kbd>Space</kbd>/<kbd>C</kbd> climb &amp; dive &nbsp;·&nbsp; <kbd>Shift</kbd> boost &nbsp;·&nbsp; ' +
    '<kbd>R</kbd> courier run &nbsp;·&nbsp; <kbd>G</kbd> dismount &nbsp;·&nbsp; <kbd>T</kbd> tour';

  const cam = { pos: [-118, 40, 132], target: [18, 32, -6], fov: 0.88, roll: 0 };
  const fly = {
    pos: [-118, 40, 132], yaw: 0, pitch: 0, roll: 0,
    vel: [0, 0, 0], yawRate: 0
  };
  const dragon = {
    pos: [-110, 52, 155], yaw: 0.62, pitch: -0.05, roll: 0,
    vel: [0, 0, 0], speed: 36, bank: 0, flapPhase: 0, amp: 0.4,
    fold: 0.25, yawRate: 0, chase: null, blend: null
  };
  const run = {
    active: false, done: false, index: 0, elapsed: 0,
    prevPos: null, cue: null, cuePos: null, dist: 0, flash: 0, flashIndex: -1
  };
  let blend = null; // smooth blend from free camera back into the tour
  let voyage = null; // smooth cinematic flight to a landmark

  function dirFromAngles(yaw, pitch) {
    const cp = Math.cos(pitch);
    return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  }
  function anglesFromDir(d) {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return {
      yaw: Math.atan2(d[0] / l, -d[2] / l),
      pitch: Math.asin(P.clamp(d[1] / l, -0.999, 0.999))
    };
  }
  function setFlyFromCamera(keepMomentum) {
    fly.pos = cam.pos.slice();
    const a = anglesFromDir([cam.target[0] - cam.pos[0], cam.target[1] - cam.pos[1], cam.target[2] - cam.pos[2]]);
    fly.yaw = a.yaw; fly.pitch = a.pitch;
    fly.roll = cam.roll || 0;
    if (keepMomentum && mode === 'tour') {
      const e2 = SC.sampleTrack(scene.tourKeys, tourTime + 0.05, 'eye');
      fly.vel = [(e2[0] - cam.pos[0]) * 8, (e2[1] - cam.pos[1]) * 8, (e2[2] - cam.pos[2]) * 8];
    } else {
      fly.vel = [0, 0, 0];
    }
    mode = 'fly';
    blend = null; voyage = null;
    cloudVeil.style.opacity = '0';
    modeLabel.textContent = 'Flight';
  }

  function setRideUI(on) {
    rideBtn.textContent = on ? 'Dismount' : 'Ride';
    rideBtn.classList.toggle('active', on);
    const touchRide = document.querySelector('#touch button[data-act="ride"]');
    if (touchRide) touchRide.textContent = on ? '✕' : 'R';
    modeLabel.textContent = on ? 'Ride' : (mode === 'tour' ? 'Tour' : 'Flight');
    document.body.classList.toggle('riding', on);
    if (!on) endCourier();
  }
  function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60), d = Math.floor((sec * 10) % 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + d;
  }
  function endCourier() {
    if (!run.active && !courierHud.style.display && !celebrateEl.classList.contains('show')) return;
    run.active = false; run.done = false;
    courierHud.style.display = 'none';
    celebrateEl.classList.remove('show');
    runBtn.textContent = 'Run'; runBtn.classList.remove('active');
    renderer.streamers.length = 0;
  }
  function startCourier() {
    if (mode !== 'dragon') startRide();
    fadeHint();
    atlasEl.classList.remove('open');
    const gates = COURIER.GATES;
    const first = gates[0].normal;
    const a = anglesFromDir(first);
    dragon.pos = COURIER.LAUNCH.slice();
    dragon.yaw = a.yaw; dragon.pitch = a.pitch; dragon.roll = 0; dragon.bank = 0;
    dragon.speed = 46; dragon.flapPhase = 0; dragon.amp = 0.5; dragon.fold = 0.15; dragon.yawRate = 0;
    dragon.scale = 0.85;
    const f = dirFromAngles(dragon.yaw, dragon.pitch);
    dragon.vel = [f[0] * 46, f[1] * 46, f[2] * 46];
    dragon.chase = [
      dragon.pos[0] - f[0] * 48, dragon.pos[1] - f[1] * 48 + 13, dragon.pos[2] - f[2] * 48
    ];
    cam.pos = dragon.chase.slice();
    cam.target = [dragon.pos[0] + f[0] * 22, dragon.pos[1] + f[1] * 22 + 1.5, dragon.pos[2] + f[2] * 22];
    cam.roll = 0; cam.fov = 0.88;
    run.active = true; run.done = false; run.index = 0; run.elapsed = 0;
    run.prevPos = dragon.pos.slice(); run.cue = first; run.flash = 0;
    renderer.streamers.length = 0;
    celebrateEl.classList.remove('show');
    courierHud.style.display = 'block';
    runBtn.textContent = 'End Run'; runBtn.classList.add('active');
  }
  function toggleCourier() {
    if (run.active && !run.done) endCourier();
    else startCourier();
  }
  function startRide() {
    fadeHint();
    endCourier();
    atlasEl.classList.remove('open');
    // Launch in clear air facing the capital, steering immediately.
    dragon.pos = [-110, 52, 155];
    dragon.yaw = 0.62; dragon.pitch = -0.05; dragon.roll = 0; dragon.bank = 0;
    dragon.speed = 38; dragon.flapPhase = 0; dragon.amp = 0.46; dragon.fold = 0.2; dragon.yawRate = 0;
    dragon.scale = 0.85;
    const f = dirFromAngles(dragon.yaw, dragon.pitch);
    dragon.vel = [f[0] * 38, f[1] * 38, f[2] * 38];
    // Cut cleanly to the saddle view in clear air, facing the capital.
    dragon.chase = [
      dragon.pos[0] - f[0] * 48,
      dragon.pos[1] - f[1] * 48 + 13,
      dragon.pos[2] - f[2] * 48
    ];
    cam.pos = dragon.chase.slice();
    cam.target = [dragon.pos[0] + f[0] * 22, dragon.pos[1] + f[1] * 22 + 1.5, dragon.pos[2] + f[2] * 22];
    cam.roll = 0; cam.fov = 0.88;
    dragon.blend = null;
    mode = 'dragon';
    blend = null; voyage = null;
    setRideUI(true);
    hintEl.innerHTML = rideHintHTML;
    hintEl.classList.remove('faded');
    hintFaded = false;
    setTimeout(() => { if (mode === 'dragon') fadeHint(); }, 9000);
  }
  function exitRideUI() {
    setRideUI(false);
    hintEl.innerHTML = baseHintHTML;
    hintEl.classList.remove('faded');
    hintFaded = false;
    setTimeout(fadeHint, 5000);
  }
  function exitRide() {
    if (mode !== 'dragon') return;
    const f = dirFromAngles(dragon.yaw, dragon.pitch);
    fly.pos = cam.pos.slice();
    fly.yaw = dragon.yaw; fly.pitch = dragon.pitch; fly.roll = dragon.roll * 0.3;
    fly.vel = [f[0] * dragon.speed * 0.7, f[1] * dragon.speed * 0.7 + 3, f[2] * dragon.speed * 0.7];
    mode = 'fly';
    dragon.blend = null;
    exitRideUI();
  }
  function toggleRide() {
    if (mode === 'dragon') exitRide();
    else startRide();
  }
  function worldSolid(p) {
    for (const isl of scene.islands) {
      const g = isl.grid, sc = g.scale;
      const ox = g.origin[0], oy = g.origin[1], oz = g.origin[2];
      if (p[0] < ox || p[0] >= ox + g.sx * sc || p[1] < oy || p[1] >= oy + g.sy * sc ||
          p[2] < oz || p[2] >= oz + g.sz * sc) continue;
      const gx = ((p[0] - ox) / sc) | 0, gy = ((p[1] - oy) / sc) | 0, gz = ((p[2] - oz) / sc) | 0;
      if (g.get(gx, gy, gz) !== 0) return true;
    }
    return false;
  }
  // Pull the chase camera in before it clips into island terrain.
  function safeChasePoint(from, to) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const steps = 14;
    for (let s = 4; s <= steps; s++) {
      const t = s / steps;
      const p = [from[0] + dx * t, from[1] + dy * t, from[2] + dz * t];
      if (worldSolid(p) || worldSolid([p[0], p[1] + 1.5, p[2]]) || worldSolid([p[0], p[1] - 1.5, p[2]])) {
        const tSafe = Math.max(0.28, (s - 1.4) / steps);
        return [from[0] + dx * tSafe, from[1] + dy * tSafe + 1.0, from[2] + dz * tSafe];
      }
    }
    return to;
  }

  // Highest terrain along a travel corridor, to route journeys safely over solid ground.
  function corridorTop(from, to) {
    let highest = Math.max(from[1], to[1]);
    for (let i = 1; i < 30; i++) {
      const t = i / 30;
      const x = P.mix(from[0], to[0], t), z = P.mix(from[2], to[2], t);
      const y = P.mix(from[1], to[1], t);
      for (const dx of [-8, 0, 8]) for (const dz of [-8, 0, 8]) {
        if (!worldSolid([x + dx, y, z + dz])) continue;
        for (let probe = Math.round(y); probe <= Math.min(420, y + 200); probe += 6) {
          if (worldSolid([x + dx, probe, z + dz])) highest = Math.max(highest, probe);
          else if (probe > highest + 10) break;
        }
      }
    }
    return highest;
  }

  function fadeHint() {
    if (hintFaded) return;
    hintFaded = true;
    hintEl.classList.add('faded');
    setTimeout(() => titleEl.classList.add('faded'), 1600);
  }
  setTimeout(fadeHint, 14000);
  setTimeout(() => titleEl.classList.add('faded'), 11000);

  // ---- Inputs ----
  const keys = new Set();
  const touchHeld = { up: false, down: false, boost: false };
  let dragActive = false;
  let lastPointer = null;
  const pointers = new Map();
  let pinchStart = 0;
  let pinchBoost = 0;

  function beginFlight() {
    fadeHint();
    if (mode === 'dragon') return;
    if (mode !== 'fly') setFlyFromCamera(true);
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(k)) e.preventDefault();
    keys.add(k);
    if (k === 'g' && !e.repeat) toggleRide();
    else if (k === 'r' && !e.repeat) toggleCourier();
    else if (k === 'f' && !e.repeat && mode === 'dragon') exitRide();
    else if (k === 'd' && !e.repeat && mode !== 'dragon') cycleDaylight();
    else if (k === 't' && !e.repeat) resumeTour();
    else if (k === 'h' && !e.repeat) toggleUI();
    else if ((k === 'l' || k === 'm') && !e.repeat) toggleAtlas();
    else if (k === 'escape') { atlasEl.classList.remove('open'); if (run.active) endCourier(); }
    else if (k === '?' || k === '/') { hintEl.classList.remove('faded'); hintFaded = false; setTimeout(fadeHint, 6000); }
    else if (k >= '1' && k <= '9') {
      const idx = parseInt(k, 10) - 1;
      const list = visibleLandmarks();
      if (list[idx]) flyTo(list[idx]);
    } else if (['w', 'a', 's', 'q', 'e', 'c', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      beginFlight();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = Array.from(pointers.values());
      pinchStart = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    }
    lastPointer = { x: e.clientX, y: e.clientY };
    dragActive = true;
    beginFlight();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = Array.from(pointers.values());
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      pinchBoost = P.clamp((d - pinchStart) / 120, -0.5, 1);
      return;
    }
    if (!dragActive || (mode !== 'fly' && mode !== 'dragon') || !lastPointer) return;
    const dx = e.clientX - lastPointer.x, dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    const sens = isTouch ? 0.0052 : 0.0036;
    if (mode === 'dragon') {
      dragon.yaw += dx * sens;
      dragon.pitch = P.clamp(dragon.pitch - dy * sens, -1.2, 1.2);
      dragon.yawRate = P.clamp(dx * 0.018, -1, 1);
    } else {
      fly.yaw += dx * sens;
      fly.pitch = P.clamp(fly.pitch - dy * sens, -1.38, 1.38);
      fly.yawRate = P.clamp(dx * 0.012, -0.7, 0.7);
    }
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchBoost = 0;
    if (pointers.size === 0) { dragActive = false; lastPointer = null; }
    else lastPointer = Array.from(pointers.values())[0];
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (mode === 'dragon') {
      dragon.speed = P.clamp(dragon.speed - e.deltaY * 0.03, 14, 88);
      return;
    }
    beginFlight();
    const f = dirFromAngles(fly.yaw, fly.pitch);
    const push = P.clamp(-e.deltaY * 0.09, -30, 30);
    for (let i = 0; i < 3; i++) fly.vel[i] += f[i] * push;
  }, { passive: false });

  // Touch pad buttons.
  document.querySelectorAll('#touch button').forEach(btn => {
    const act = btn.dataset.act;
    if (act === 'up' || act === 'down' || act === 'boost') {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        touchHeld[act] = true;
        if (act !== 'boost') beginFlight();
      });
      const release = () => { touchHeld[act] = false; };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    } else {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (act === 'tour') resumeTour();
        else if (act === 'ride') toggleRide();
        else if (act === 'run') toggleCourier();
        else if (act === 'light') cycleDaylight();
        else if (act === 'atlas') toggleAtlas();
      });
    }
  });

  // ---- UI actions ----
  function cycleDaylight() {
    dayIndex = (dayIndex + 1) % DAYLIGHTS.length;
    renderer.setDaylight(DAYLIGHTS[dayIndex]);
    lightBtn.textContent = DAY_NAMES[dayIndex];
  }
  function toggleUI() {
    uiHidden = !uiHidden;
    ui.classList.toggle('hidden', uiHidden);
  }
  function resumeTour() {
    fadeHint();
    atlasEl.classList.remove('open');
    if (mode === 'tour' && !voyage) return;
    if (mode === 'dragon') exitRideUI();
    const fromEye = cam.pos.slice(), fromLook = cam.target.slice();
    mode = 'tour';
    voyage = null;
    cloudVeil.style.opacity = '0';
    tourTime = 0;
    blend = { fromEye, fromLook, t: 0, dur: 1.8 };
    modeLabel.textContent = 'Tour';
  }
  function visibleLandmarks() {
    return scene.landmarks.filter(l => !l.secret || discovered);
  }
  function buildAtlas() {
    atlasDestinations.innerHTML = '';
    const list = visibleLandmarks();
    list.forEach((l, i) => {
      const b = document.createElement('button');
      b.textContent = (i + 1) + '. ' + l.name;
      b.title = l.hint;
      b.addEventListener('click', (e) => { e.stopPropagation(); flyTo(l); });
      atlasDestinations.appendChild(b);
    });
    atlasNote.textContent = discovered
      ? 'The Sunken Choir is charted · tap a name or a map pin to travel'
      : 'Tap a name or a gold pin to travel · old charts whisper of a cavern beneath the clouds...';
    chart.draw(cam, discovered);
  }
  function toggleAtlas() {
    if (run.active && !run.done) {
      atlasNote.textContent = 'Finish or end the courier run (R) before charting a course.';
      atlasEl.classList.add('open');
      setTimeout(() => { if (atlasEl.classList.contains('open')) buildAtlas(); }, 2200);
      return;
    }
    const open = !atlasEl.classList.contains('open');
    atlasEl.classList.toggle('open', open);
    if (open) buildAtlas();
  }
  function flyTo(l) {
    if (run.active && !run.done) return;
    fadeHint();
    atlasEl.classList.remove('open');
    if (mode === 'dragon') exitRideUI();
    const fromEye = cam.pos.slice(), fromLook = cam.target.slice();
    // Route high over any terrain that the direct line would clip, with a brief cloud veil.
    const top = corridorTop(fromEye, l.eye);
    const safe = top > Math.min(fromEye[1], l.eye[1]) + 12;
    const arc = safe ? Math.max(28, top + 36 - Math.max(fromEye[1], l.eye[1])) : 14;
    voyage = {
      fromEye, fromLook, toEye: l.eye.slice(), toLook: l.look.slice(),
      t: 0, dur: 3.4 + (safe ? Math.min(2.0, arc * 0.012) : 0), arc, safe
    };
    blend = null;
    mode = 'goto';
    modeLabel.textContent = 'Voyage';
    placeLabel.textContent = l.name;
  }

  atlasMap.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const r = atlasMap.getBoundingClientRect();
    const hit = chart.hitTest((e.clientX - r.left) * atlasMap.width / r.width,
                              (e.clientY - r.top) * atlasMap.height / r.height);
    if (hit) flyTo(hit);
  });
  atlasClose.addEventListener('click', (e) => { e.stopPropagation(); atlasEl.classList.remove('open'); });
  rideBtn.addEventListener('click', toggleRide);
  runBtn.addEventListener('click', toggleCourier);
  lightBtn.addEventListener('click', cycleDaylight);
  tourBtn.addEventListener('click', resumeTour);
  hideBtn.addEventListener('click', toggleUI);
  atlasBtn.addEventListener('click', toggleAtlas);
  document.addEventListener('pointerdown', (e) => {
    if (atlasEl.classList.contains('open') && !atlasEl.contains(e.target) && e.target !== atlasBtn)
      atlasEl.classList.remove('open');
  });
  buildAtlas();

  // ---- Adaptive resolution & quality ----
  let renderScale = isTouch ? 0.85 : 1.0;
  let dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.6);
  let frameEMA = 16;
  let slowFrames = 0, fastFrames = 0;
  let adaptiveShadows = !isTouch;
  let maxDist = isTouch ? 1100 : 1800;

  function applySize() {
    const w = Math.max(1, Math.round(window.innerWidth * dpr * renderScale));
    const h = Math.max(1, Math.round(window.innerHeight * dpr * renderScale));
    renderer.resize(w, h);
  }
  applySize();
  window.addEventListener('resize', applySize);

  // ---- Main loop ----
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    elapsed += dt;
    frameEMA = frameEMA * 0.93 + (dt * 1000) * 0.07;

    // Adaptive quality: reduce resolution before dropping shadows / distant islands.
    if (frameEMA > 32) { slowFrames++; fastFrames = 0; }
    else if (frameEMA < 17) { fastFrames++; slowFrames = 0; }
    else { slowFrames = Math.max(0, slowFrames - 1); }
    if (slowFrames > 100) {
      slowFrames = 0;
      if (renderScale > 0.62) renderScale = Math.max(0.62, renderScale * 0.86);
      else if (adaptiveShadows) adaptiveShadows = false;
      else maxDist = Math.max(750, maxDist * 0.85);
      applySize();
    } else if (fastFrames > 420) {
      fastFrames = 0;
      if (renderScale < (isTouch ? 0.85 : 1.0)) {
        renderScale = Math.min(isTouch ? 0.85 : 1.0, renderScale * 1.12);
        applySize();
      } else if (!adaptiveShadows && !isTouch) {
        adaptiveShadows = true;
      }
    }

    if (mode !== 'dragon') cam.fov = 0.88;
    if (mode === 'tour') {
      tourTime += dt;
      const eye = SC.sampleTrack(scene.tourKeys, tourTime, 'eye');
      const look = SC.sampleTrack(scene.tourKeys, tourTime, 'look');
      const roll = SC.sampleRoll(scene.tourKeys, tourTime);
      if (blend) {
        blend.t += dt;
        const u = P.smoothstep(0, 1, blend.t / blend.dur);
        cam.pos = eye.map((v, i) => P.mix(blend.fromEye[i], v, u));
        cam.target = look.map((v, i) => P.mix(blend.fromLook[i], v, u));
        cam.roll = P.mix(cam.roll, roll, u);
        if (blend.t >= blend.dur) blend = null;
      } else {
        cam.pos = eye; cam.target = look; cam.roll = roll;
      }
    } else if (mode === 'goto' && voyage) {
      voyage.t += dt;
      const u = P.clamp(voyage.t / voyage.dur, 0, 1);
      const s = u * u * (3 - 2 * u);
      cam.pos = voyage.fromEye.map((v, i) => P.mix(v, voyage.toEye[i], s));
      cam.target = voyage.fromLook.map((v, i) => P.mix(v, voyage.toLook[i], s));
      cam.pos[1] += Math.sin(u * Math.PI) * (voyage.arc || 14);
      cam.roll = Math.sin(u * Math.PI) * 0.04;
      cloudVeil.style.opacity = voyage.safe
        ? String(Math.pow(Math.max(0, Math.sin(u * Math.PI)), 6) * 0.66) : '0';
      if (u >= 1) setFlyFromCamera(false);
    } else if (mode === 'fly') {
      // Keyboard steering.
      if (keys.has('arrowleft')) fly.yaw -= dt * 1.35;
      if (keys.has('arrowright')) fly.yaw += dt * 1.35;
      if (keys.has('arrowup')) fly.pitch = P.clamp(fly.pitch + dt * 1.05, -1.38, 1.38);
      if (keys.has('arrowdown')) fly.pitch = P.clamp(fly.pitch - dt * 1.05, -1.38, 1.38);
      const thrust = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
      const strafe = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      const lift = (keys.has(' ') || keys.has('e') || touchHeld.up ? 1 : 0)
                 - (keys.has('c') || keys.has('q') || keys.has('control') || touchHeld.down ? 1 : 0);
      const boost = keys.has('shift') || touchHeld.boost || pinchBoost > 0.35;
      const speed = boost ? 105 : 44;
      const fwd = dirFromAngles(fly.yaw, fly.pitch);
      const right = [Math.cos(fly.yaw), 0, Math.sin(fly.yaw)];
      const forwardSpeed = thrust > 0 ? speed : (thrust < 0 ? -speed * 0.45 : (pinchBoost > 0.5 ? 36 : 13));
      const tv = [
        fwd[0] * forwardSpeed + right[0] * strafe * (boost ? 58 : 26),
        fwd[1] * forwardSpeed + lift * (boost ? 60 : 30),
        fwd[2] * forwardSpeed + right[2] * strafe * (boost ? 58 : 26)
      ];
      const accel = (thrust || lift || strafe || boost) ? 3.4 : 1.5;
      const a = 1 - Math.exp(-dt * accel);
      for (let i = 0; i < 3; i++) fly.vel[i] += (tv[i] - fly.vel[i]) * a;
      fly.pos[0] += fly.vel[0] * dt;
      fly.pos[1] += fly.vel[1] * dt;
      fly.pos[2] += fly.vel[2] * dt;
      // Keep within the charted skies.
      fly.pos[1] = P.clamp(fly.pos[1], -270, 520);
      const rad = Math.hypot(fly.pos[0], fly.pos[2] + 120);
      if (rad > 1550) {
        const k = 1550 / rad;
        fly.pos[0] *= k; fly.pos[2] = (fly.pos[2] + 120) * k - 120;
      }
      const bank = P.clamp(-fly.yawRate * 0.11 - strafe * 0.055, -0.14, 0.14);
      fly.roll += (bank - fly.roll) * (1 - Math.exp(-dt * 4));
      fly.yawRate *= Math.exp(-dt * 7);
      cam.pos = fly.pos;
      cam.target = [fly.pos[0] + fwd[0] * 12, fly.pos[1] + fwd[1] * 12, fly.pos[2] + fwd[2] * 12];
      cam.roll = fly.roll;
    } else if (mode === 'dragon') {
      const steerYaw = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0)
                     + (keys.has('d') ? 0.45 : 0) - (keys.has('a') ? 0.45 : 0);
      const steerPitch = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0);
      dragon.yaw += steerYaw * dt * 1.45;
      dragon.pitch = P.clamp(dragon.pitch + steerPitch * dt * 1.1, -1.2, 1.2);
      const bankTarget = P.clamp((keys.has('d') ? 0.52 : 0) - (keys.has('a') ? 0.52 : 0)
                                 - dragon.yawRate * 0.35 - steerYaw * 0.18, -0.62, 0.62);
      dragon.bank += (bankTarget - dragon.bank) * (1 - Math.exp(-dt * 3.6));
      dragon.roll = dragon.bank;
      const lift = (keys.has(' ') || keys.has('e') || touchHeld.up ? 1 : 0)
                 - (keys.has('c') || keys.has('q') || keys.has('control') || touchHeld.down ? 1 : 0);
      const boost = keys.has('shift') || touchHeld.boost || pinchBoost > 0.35;
      const thrust = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
      const targetSpeed = boost ? 98 : (thrust > 0 ? 64 : (thrust < 0 ? 18 : 38));
      dragon.speed += (targetSpeed - dragon.speed) * (1 - Math.exp(-dt * (boost ? 2.6 : 1.5)));
      const fwd = dirFromAngles(dragon.yaw, dragon.pitch);
      const right = [Math.cos(dragon.yaw), 0, Math.sin(dragon.yaw)];
      const tv = [
        fwd[0] * dragon.speed + right[0] * dragon.bank * 9,
        fwd[1] * dragon.speed + lift * (boost ? 36 : 22),
        fwd[2] * dragon.speed + right[2] * dragon.bank * 9
      ];
      const a = 1 - Math.exp(-dt * 2.9);
      for (let i = 0; i < 3; i++) dragon.vel[i] += (tv[i] - dragon.vel[i]) * a;
      dragon.pos[0] += dragon.vel[0] * dt;
      dragon.pos[1] += dragon.vel[1] * dt;
      dragon.pos[2] += dragon.vel[2] * dt;
      // Soft terrain avoidance for the dragon's nose.
      const nose = [dragon.pos[0] + fwd[0] * 6, dragon.pos[1] + fwd[1] * 6, dragon.pos[2] + fwd[2] * 6];
      if (worldSolid(nose)) { dragon.pos[1] += 1.4; dragon.speed *= 0.86; }
      dragon.pos[1] = P.clamp(dragon.pos[1], -250, 500);
      const rad = Math.hypot(dragon.pos[0], dragon.pos[2] + 120);
      if (rad > 1550) {
        const k = 1550 / rad;
        dragon.pos[0] *= k; dragon.pos[2] = (dragon.pos[2] + 120) * k - 120;
      }
      // Wings beat strongly on climbs and boosts, folding into a swept glide on dives.
      const flapRate = boost ? 6.6 : (lift > 0 ? 5.6 : (lift < 0 ? 1.7 : 3.3));
      dragon.flapPhase += dt * flapRate;
      const ampTarget = boost ? 0.64 : (lift > 0 ? 0.56 : (lift < 0 ? 0.15 : 0.40));
      dragon.amp += (ampTarget - dragon.amp) * (1 - Math.exp(-dt * 3));
      const foldTarget = lift < 0 ? 0.8 : (boost ? 0.06 : (0.28 + Math.max(0, -Math.sin(dragon.flapPhase)) * 0.28));
      dragon.fold += (foldTarget - dragon.fold) * (1 - Math.exp(-dt * 3.2));
      dragon.yawRate *= Math.exp(-dt * 6);

      // Low chase camera behind and slightly above, with terrain-aware pull-in.
      const dist = 48 + (boost ? 7 : 0) - (lift < 0 ? 3 : 0);
      const height = 13 - (lift < 0 ? 2 : 0);
      const desired = [
        dragon.pos[0] - fwd[0] * dist - right[0] * dragon.bank * 3.0,
        dragon.pos[1] - fwd[1] * dist + height,
        dragon.pos[2] - fwd[2] * dist - right[2] * dragon.bank * 3.0
      ];
      const safe = safeChasePoint(dragon.pos, desired);
      if (!dragon.chase) dragon.chase = safe.slice();
      const follow = 1 - Math.exp(-dt * 6.5);
      for (let i = 0; i < 3; i++) dragon.chase[i] += (safe[i] - dragon.chase[i]) * follow;
      cam.pos = dragon.chase.slice();
      cam.target = [
        dragon.pos[0] + fwd[0] * 22 + right[0] * dragon.bank * 5,
        dragon.pos[1] + fwd[1] * 22 + 1.5,
        dragon.pos[2] + fwd[2] * 22 + right[2] * dragon.bank * 5
      ];
      cam.roll = dragon.roll * 0.32;
      cam.fov = 0.88 + (boost ? 0.10 : 0) + P.clamp((dragon.speed - 38) * 0.0007, -0.02, 0.06);
      dragon.fwd = fwd;
      dragon.boost = boost;
      dragon.scale = 0.85;

      // Optional courier run: gate passages, directional cue and finish celebration.
      if (run.active && !run.done) {
        run.elapsed += dt;
        const gates = COURIER.GATES, gate = gates[run.index], n = gate.normal;
        const p0 = run.prevPos || dragon.pos, p1 = dragon.pos;
        const d0 = (p0[0] - gate.pos[0]) * n[0] + (p0[1] - gate.pos[1]) * n[1] + (p0[2] - gate.pos[2]) * n[2];
        const d1 = (p1[0] - gate.pos[0]) * n[0] + (p1[1] - gate.pos[1]) * n[1] + (p1[2] - gate.pos[2]) * n[2];
        if (d0 < 0 && d1 >= 0) {
          const t = -d0 / Math.max(1e-4, d1 - d0);
          const ix = p0[0] + (p1[0] - p0[0]) * t;
          const iy = p0[1] + (p1[1] - p0[1]) * t;
          const iz = p0[2] + (p1[2] - p0[2]) * t;
          const along = (ix - gate.pos[0]) * n[0] + (iy - gate.pos[1]) * n[1] + (iz - gate.pos[2]) * n[2];
          const lateral = Math.hypot(ix - (gate.pos[0] + n[0] * along),
                                     iy - (gate.pos[1] + n[1] * along),
                                     iz - (gate.pos[2] + n[2] * along));
          if (lateral < COURIER.PASS_RADIUS) {
            run.flashIndex = run.index;
            run.flash = 1;
            run.index++;
            if (run.index >= gates.length) {
              run.done = true;
              renderer.burstStreamers(dragon.pos);
              celebrateEl.querySelector('.sub').textContent =
                fmtTime(run.elapsed) + ' · Press R to replay · G to dismount';
              celebrateEl.classList.add('show');
              courierHud.textContent = 'COURSE COMPLETE · ' + fmtTime(run.elapsed);
              runBtn.textContent = 'Replay'; runBtn.classList.remove('active');
            } else {
              courierHud.textContent = 'GATE ' + run.index + ' CLEARED';
            }
          }
        }
        run.prevPos = dragon.pos.slice();
        run.flash = Math.max(0, run.flash - dt * 1.5);
        const target = gates[Math.min(run.index, gates.length - 1)].pos;
        const dv = [target[0] - dragon.pos[0], target[1] - dragon.pos[1], target[2] - dragon.pos[2]];
        const dl = Math.hypot(dv[0], dv[1], dv[2]) || 1;
        run.cue = [dv[0] / dl, dv[1] / dl, dv[2] / dl];
        run.cuePos = [dragon.pos[0] + run.cue[0] * 30,
                      dragon.pos[1] + run.cue[1] * 30 + 3,
                      dragon.pos[2] + run.cue[2] * 30];
        run.dist = Math.round(dl);
        if (!run.done)
          courierHud.textContent = 'GATE ' + (run.index + 1) + '/' + gates.length +
                                   ' · ' + run.dist + ' m · ' + fmtTime(run.elapsed);
      }
    }

    // Discovery: diving beneath the cloud sea reveals the Sunken Choir.
    if (!discovered) {
      const dc = scene.discoveryCenter;
      const d = Math.hypot(cam.pos[0] - dc[0], cam.pos[1] - dc[1], cam.pos[2] - dc[2]);
      if (d < 112) {
        discovered = true;
        discoveryEl.classList.add('show');
        buildAtlas();
        setTimeout(() => discoveryEl.classList.remove('show'), 7000);
      }
    }

    // Update the tiny place label.
    if (mode !== 'goto' && Math.floor(elapsed * 2) !== Math.floor((elapsed - dt) * 2)) {
      let best = null, bestD = 125;
      for (const l of scene.landmarks) {
        const d = Math.hypot(cam.pos[0] - l.eye[0], cam.pos[1] - l.eye[1], cam.pos[2] - l.eye[2]);
        if (d < bestD) { bestD = d; best = l; }
      }
      placeLabel.textContent = best ? best.name : 'Open Sky';
    }

    if (atlasEl.classList.contains('open')) chart.draw(cam, discovered);
    renderer.render(cam, dt, {
      shadows: adaptiveShadows, maxDist, birds: true,
      dragon: mode === 'dragon' ? dragon : null,
      courier: run.active ? run : null
    });
  }

  // Expose a small diagnostic hook for local browser testing (no gameplay effect).
  global.__SKYWARD = {
    get mode() { return mode; },
    get stats() { return renderer.stats; },
    get frame() { return renderer.frameStats; },
    get frameMs() { return frameEMA; },
    get discovered() { return discovered; },
    get cam() { return cam; },
    get daylight() { return DAYLIGHTS[dayIndex]; },
    get dragon() { return dragon; },
    get wakes() { return renderer.wakes.length; },
    get courier() { return run; },
    get streamers() { return renderer.streamers.length; },
    get gates() { return COURIER.GATES; },
    get islandCenters() { return scene.islands.map(i => ({
      name: i.name,
      pos: [i.grid.origin[0] + i.grid.sx * i.grid.scale * 0.5,
            i.grid.origin[1] + (i.grid.topY || Math.floor(i.grid.sy * 0.5)) * i.grid.scale,
            i.grid.origin[2] + i.grid.sz * i.grid.scale * 0.5]
    })); },
    get airshipPos() { return scene.airships.map(a => ({ name: a.name, pos: a.currentPos })); },
    flyTo, resumeTour, cycleDaylight, toggleUI,
    setTourTime(t) { mode = 'tour'; tourTime = t; blend = null; voyage = null; },
    setDaylightNow(name) {
      const i = DAYLIGHTS.indexOf(name);
      if (i >= 0) { dayIndex = i; renderer.day = Object.assign({}, global.SM.RENDER.DAYLIGHT[name]);
        lightBtn.textContent = DAY_NAMES[i]; }
    },
    setView(eye, look) { mode = 'fly'; fly.pos = eye.slice(); blend = null; voyage = null;
      const a = anglesFromDir([look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]]);
      fly.yaw = a.yaw; fly.pitch = a.pitch; fly.vel = [0, 0, 0];
      cam.pos = eye.slice(); cam.target = look.slice(); }
  };
  requestAnimationFrame(frame);
})(window);
