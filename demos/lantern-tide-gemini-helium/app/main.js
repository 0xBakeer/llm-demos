/**
 * The Lantern Tide — entrypoint, camera rig, responsive framing,
 * adaptive quality controller, tactile mouse/touch interaction, and quiet UI.
 */

import {
  clamp,
  lerp,
  damp,
  mat4Create,
  mat4Perspective,
  mat4LookAt,
  mat4Multiply,
  mat4Invert,
  screenToRay,
  rayPlaneY,
} from './math.js';
import { buildCanalScene, buildSkiffMesh, buildWaterMesh, buildRiverLanternSeeds, buildSkyMotes } from './scene.js';
import { LanternSimulation } from './simulation.js';
import { LanternRenderer } from './renderer.js';

const QUALITY_TIERS = [
  { name: 'high', whaleCount: 3350, calfCount: 210, exhaleCount: 160, streamCount: 240, maxDpr: 2.0, reflScale: 0.62, bloomLevels: 3 },
  { name: 'medium', whaleCount: 2550, calfCount: 160, exhaleCount: 130, streamCount: 190, maxDpr: 1.5, reflScale: 0.50, bloomLevels: 3 },
  { name: 'low', whaleCount: 1850, calfCount: 130, exhaleCount: 95, streamCount: 140, maxDpr: 1.0, reflScale: 0.40, bloomLevels: 2 },
];

function startApp() {
  const canvas = document.getElementById('gl-canvas');
  const fallback = document.getElementById('fallback');
  const hintEl = document.getElementById('hint-text');
  const btnView = document.getElementById('btn-view');
  const labelView = document.getElementById('label-view');
  const iconZoomPlus = document.getElementById('icon-zoom-plus');
  const btnHide = document.getElementById('btn-hide');
  const restoreHotspot = document.getElementById('restore-hotspot');
  const hiddenToast = document.getElementById('hidden-toast');

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Build deterministic offline world geometry
  const sceneData = buildCanalScene();
  sceneData.riverLanterns = buildRiverLanternSeeds(46);
  sceneData.skyMotes = buildSkyMotes(96);
  const skiffData = buildSkiffMesh();
  const waterData = buildWaterMesh();

  // Start on high tier; adaptive monitor gently adjusts DPR / reflection / bloom if slow
  let tierIdx = 0;
  const sim = new LanternSimulation(QUALITY_TIERS[tierIdx], sceneData);

  let renderer;
  try {
    renderer = new LanternRenderer(canvas, sceneData, skiffData, waterData, sim);
  } catch (err) {
    console.error('WebGL2 init error:', err);
    fallback.classList.add('is-visible');
    return;
  }
  renderer.setQuality(QUALITY_TIERS[tierIdx]);

  // WebGL context loss safety
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    handleResize();
  });

  // Camera state: hero print framing vs lush close-up inspection framing
  const camera = {
    eye: new Float32Array([0.65, 3.05, 19.6]),
    target: new Float32Array([0.25, 3.15, -1.2]),
    view: mat4Create(),
    proj: mat4Create(),
    viewProj: mat4Create(),
    invViewProj: mat4Create(),
    fovDeg: 39,
    // Spherical offset controls around anchor target
    yaw: 0.0,
    yawTarget: 0.0,
    pitch: 0.0,
    pitchTarget: 0.0,
    zoom: 1.0, // 1.0 = hero wall-print wide; ~0.34 = lush close-up of ribs & eye!
    zoomTarget: 1.0,
    parallaxX: 0.0,
    parallaxY: 0.0,
    parallaxTargetX: 0.0,
    parallaxTargetY: 0.0,
    closeUp: false,
  };

  let viewW = 1280;
  let viewH = 720;
  let activeDpr = Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[tierIdx].maxDpr);

  function handleResize() {
    viewW = Math.max(1, window.innerWidth);
    viewH = Math.max(1, window.innerHeight);
    const tier = QUALITY_TIERS[tierIdx];
    activeDpr = Math.min(window.devicePixelRatio || 1, tier.maxDpr);
    renderer.resize(Math.round(viewW * activeDpr), Math.round(viewH * activeDpr));
  }
  handleResize();
  window.addEventListener('resize', handleResize);

  function updateCameraMatrices(dt, t) {
    const aspect = viewW / Math.max(1, viewH);
    // Narrow portrait screens pull back gracefully so full whale + flukes + skiff stay legible
    const portraitPull = aspect < 1.35 ? clamp(1.38 / Math.max(0.45, aspect), 1.0, 2.18) : 1.0;

    camera.yaw = damp(camera.yaw, camera.yawTarget, 5.2, dt);
    camera.pitch = damp(camera.pitch, camera.pitchTarget, 5.2, dt);
    camera.zoom = damp(camera.zoom, camera.zoomTarget, 4.4, dt);
    camera.parallaxX = damp(camera.parallaxX, camera.parallaxTargetX, 3.6, dt);
    camera.parallaxY = damp(camera.parallaxY, camera.parallaxTargetY, 3.6, dt);

    // Subtle organic camera drift so still frames breathe softly like a handheld cinema lens
    const breath = prefersReducedMotion ? 0.0 : 1.0;
    const driftX = Math.sin(t * 0.21) * 0.22 * breath;
    const driftY = Math.cos(t * 0.17) * 0.10 * breath;

    // Close-up focuses tenderly on the whale's glowing throat, eye & sweeping pectoral shoulder
    const wideTargetX = 0.22;
    const wideTargetY = 3.55;
    const wideTargetZ = -1.2;

    const closeFocus = sim.frames[18].pos; // Near head, eye, mouth & ridged throat pleats
    const closeMix = clamp((1.0 - camera.zoom) / 0.62, 0, 1);
    const tx = lerp(wideTargetX, closeFocus[0] - 0.55, closeMix);
    const ty = lerp(wideTargetY, closeFocus[1] - 0.35, closeMix);
    const tz = lerp(wideTargetZ, closeFocus[2] + 0.5, closeMix);

    camera.target[0] = tx;
    camera.target[1] = ty;
    camera.target[2] = tz;

    const baseDist = 21.8 * portraitPull * camera.zoom;
    const baseYaw = lerp(0.02, 0.28, closeMix) + camera.yaw + camera.parallaxX * 0.055;
    const basePitch = lerp(-0.005, -0.09, closeMix) + camera.pitch + camera.parallaxY * 0.032;

    const cosP = Math.cos(basePitch);
    const ex = tx + Math.sin(baseYaw) * cosP * baseDist + driftX;
    const ey = Math.max(0.75, ty + Math.sin(basePitch) * baseDist + driftY);
    const ez = tz + Math.cos(baseYaw) * cosP * baseDist;

    camera.eye[0] = ex;
    camera.eye[1] = ey;
    camera.eye[2] = ez;

    const fov = lerp(39.0, 49.0, clamp((portraitPull - 1.0) / 1.1, 0, 1));
    camera.fovDeg = fov;
    mat4Perspective(camera.proj, (fov * Math.PI) / 180, aspect, 0.25, 160.0);
    mat4LookAt(camera.view, camera.eye, camera.target, [0, 1, 0]);
    mat4Multiply(camera.viewProj, camera.proj, camera.view);
    mat4Invert(camera.invViewProj, camera.viewProj);
  }

  // --- Quiet UI Controls & Fading Hint ---
  let uiHidden = false;
  let hintDismissed = false;
  let toastTimer = null;

  function dismissHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    hintEl.classList.add('is-faded');
  }
  const autoHintTimer = window.setTimeout(dismissHint, 7600);

  function setCloseUp(enabled) {
    camera.closeUp = enabled;
    if (enabled) {
      camera.zoomTarget = 0.34;
      camera.yawTarget = 0.14;
      camera.pitchTarget = -0.04;
      btnView.classList.add('is-active');
      labelView.textContent = 'Wide view';
      iconZoomPlus.setAttribute('d', 'M5.2 7h3.6');
    } else {
      camera.zoomTarget = 1.0;
      camera.yawTarget = 0.0;
      camera.pitchTarget = 0.0;
      btnView.classList.remove('is-active');
      labelView.textContent = 'Close-up';
      iconZoomPlus.setAttribute('d', 'M7 5.2v3.6M5.2 7h3.6');
    }
    dismissHint();
  }

  function setUiHidden(hidden) {
    uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (hidden) {
      hiddenToast.classList.add('is-visible');
      toastTimer = window.setTimeout(() => {
        hiddenToast.classList.remove('is-visible');
      }, 2200);
    } else {
      hiddenToast.classList.remove('is-visible');
    }
  }

  btnView.addEventListener('click', (e) => {
    e.stopPropagation();
    setCloseUp(!camera.closeUp);
  });

  btnHide.addEventListener('click', (e) => {
    e.stopPropagation();
    setUiHidden(true);
  });

  restoreHotspot.addEventListener('click', (e) => {
    e.stopPropagation();
    setUiHidden(false);
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'h') {
      setUiHidden(!uiHidden);
    } else if (k === 'c') {
      setCloseUp(!camera.closeUp);
    } else if (k === 'r') {
      setCloseUp(false);
    } else if (k === 'escape' && uiHidden) {
      setUiHidden(false);
    }
  });

  // --- Tactile Pointer / Touch Gestures ---
  const activePointers = new Map();
  let pinchStartDist = null;
  let pinchStartZoom = 1.0;

  let pointerMode = 'none'; // 'whale' | 'orbit' | 'pending'
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let draggedDist = 0;
  let downTime = 0;
  let lastTapTime = 0;

  const rayOrigin = new Float32Array(3);
  const rayDir = new Float32Array(3);
  const prevHit = new Float32Array(3);
  const waterHit = new Float32Array(3);

  function getPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvas.setPointerCapture(e.pointerId);
    const p = getPointerPos(e);
    activePointers.set(e.pointerId, p);
    dismissHint();

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartZoom = camera.zoomTarget;
      pointerMode = 'pinch';
      sim.endWhaleSweep();
      return;
    }

    downX = lastX = p.x;
    downY = lastY = p.y;
    draggedDist = 0;
    downTime = performance.now();

    screenToRay(p.x, p.y, viewW, viewH, camera.invViewProj, rayOrigin, rayDir);
    const hit = sim.intersectWhaleRay(rayOrigin, rayDir, e.pointerType === 'touch' ? 1.85 : 1.35);
    if (hit) {
      pointerMode = 'whale';
      prevHit[0] = hit.x; prevHit[1] = hit.y; prevHit[2] = hit.z;
      canvas.classList.add('is-parting');
      sim.applyWhaleSweep(rayOrigin, rayDir, 0, 0, 0, e.pointerType === 'touch');
    } else {
      pointerMode = 'orbit';
      canvas.classList.add('is-orbiting');
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = getPointerPos(e);
    // Subtle living hover parallax when mouse drifts calmly across the print
    if (e.pointerType === 'mouse' && activePointers.size === 0) {
      camera.parallaxTargetX = (p.x / Math.max(1, viewW)) * 2 - 1;
      camera.parallaxTargetY = (p.y / Math.max(1, viewH)) * 2 - 1;
      return;
    }

    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, p);

    if (activePointers.size === 2 && pinchStartDist !== null) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = pinchStartDist / Math.max(10, dist);
      camera.zoomTarget = clamp(pinchStartZoom * ratio, 0.24, 1.35);
      camera.closeUp = camera.zoomTarget < 0.56;
      return;
    }

    const dx = p.x - lastX;
    const dy = p.y - lastY;
    lastX = p.x;
    lastY = p.y;
    draggedDist += Math.hypot(dx, dy);

    screenToRay(p.x, p.y, viewW, viewH, camera.invViewProj, rayOrigin, rayDir);

    if (pointerMode === 'whale') {
      const hit = sim.intersectWhaleRay(rayOrigin, rayDir, e.pointerType === 'touch' ? 2.1 : 1.55);
      let mvx = dx * 0.04, mvy = -dy * 0.04, mvz = 0;
      if (hit) {
        mvx = (hit.x - prevHit[0]) * 12;
        mvy = (hit.y - prevHit[1]) * 12;
        mvz = (hit.z - prevHit[2]) * 12;
        prevHit[0] = hit.x; prevHit[1] = hit.y; prevHit[2] = hit.z;
      }
      sim.applyWhaleSweep(rayOrigin, rayDir, mvx, mvy, mvz, e.pointerType === 'touch');
    } else if (pointerMode === 'orbit') {
      // Allow dragging from sky straight onto the whale to begin parting fluidly!
      const hit = sim.intersectWhaleRay(rayOrigin, rayDir, 0.85);
      if (hit && draggedDist > 12) {
        pointerMode = 'whale';
        canvas.classList.remove('is-orbiting');
        canvas.classList.add('is-parting');
        prevHit[0] = hit.x; prevHit[1] = hit.y; prevHit[2] = hit.z;
        sim.applyWhaleSweep(rayOrigin, rayDir, dx * 0.15, -dy * 0.15, 0, e.pointerType === 'touch');
      } else {
        camera.yawTarget = clamp(camera.yawTarget - dx * 0.0042, -0.78, 0.78);
        camera.pitchTarget = clamp(camera.pitchTarget + dy * 0.0028, -0.18, 0.34);
      }
    }
  });

  function onPointerRelease(e) {
    if (activePointers.has(e.pointerId)) {
      activePointers.delete(e.pointerId);
    }
    if (activePointers.size < 2) {
      pinchStartDist = null;
    }

    const p = getPointerPos(e);
    const wasTap = draggedDist < 12 && (performance.now() - downTime) < 380;

    if (pointerMode === 'whale') {
      sim.endWhaleSweep();
    }
    if (wasTap) {
      screenToRay(p.x, p.y, viewW, viewH, camera.invViewProj, rayOrigin, rayDir);
      const hitWater = rayPlaneY(rayOrigin, rayDir, 0.0, waterHit);
      const hitWhale = sim.intersectWhaleRay(rayOrigin, rayDir, 1.0);
      if (hitWater && !hitWhale) {
        sim.spawnCanalTapStream(waterHit[0], waterHit[2]);
      } else if (!hitWhale) {
        // Double-tap empty sky toggles close-up cleanly
        const now = performance.now();
        if (now - lastTapTime < 340) {
          setCloseUp(!camera.closeUp);
        }
        lastTapTime = now;
      }
    }

    if (activePointers.size === 0) {
      pointerMode = 'none';
      canvas.classList.remove('is-parting', 'is-orbiting');
    }
  }
  canvas.addEventListener('pointerup', onPointerRelease);
  canvas.addEventListener('pointercancel', onPointerRelease);

  // Wheel / trackpad zoom right up to the delicate paper shades, ribs & tassels
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    dismissHint();
    const factor = Math.exp(e.deltaY * 0.0011);
    camera.zoomTarget = clamp(camera.zoomTarget * factor, 0.24, 1.32);
    const isClose = camera.zoomTarget < 0.56;
    if (isClose !== camera.closeUp) {
      camera.closeUp = isClose;
      btnView.classList.toggle('is-active', isClose);
      labelView.textContent = isClose ? 'Wide view' : 'Close-up';
      iconZoomPlus.setAttribute('d', isClose ? 'M5.2 7h3.6' : 'M7 5.2v3.6M5.2 7h3.6');
    }
  }, { passive: false });

  // Double-click desktop shortcut to toggle close-up / hero print view
  canvas.addEventListener('dblclick', (e) => {
    const p = getPointerPos(e);
    screenToRay(p.x, p.y, viewW, viewH, camera.invViewProj, rayOrigin, rayDir);
    if (!rayPlaneY(rayOrigin, rayDir, 0.0, waterHit)) {
      setCloseUp(!camera.closeUp);
    }
  });

  // --- Adaptive Quality Monitor ---
  let emaFrameMs = 16.7;
  let slowStreak = 0;
  let lastFrameTime = performance.now();
  let frameCount = 0;

  // Initial pose matrices so frame 0 renders immediately at mid-breach
  updateCameraMatrices(0.016, 0);

  function frame(now) {
    window.requestAnimationFrame(frame);
    if (contextLost) return;

    const rawMs = now - lastFrameTime;
    lastFrameTime = now;
    const dt = clamp(rawMs * 0.001, 0.001, 0.05);

    // Track rolling frame time cleanly (ignore paused background spikes > 250ms)
    if (rawMs > 0 && rawMs < 250 && frameCount > 10) {
      emaFrameMs = lerp(emaFrameMs, rawMs, 0.06);
      if (emaFrameMs > 38 && tierIdx < QUALITY_TIERS.length - 1) {
        slowStreak++;
        if (slowStreak > 70) {
          tierIdx++;
          slowStreak = 0;
          renderer.setQuality(QUALITY_TIERS[tierIdx]);
          handleResize();
        }
      } else {
        slowStreak = Math.max(0, slowStreak - 1);
      }
    }

    sim.step(dt, prefersReducedMotion);
    updateCameraMatrices(dt, sim.simTime);
    renderer.render(camera);
    frameCount++;
  }

  // Expose read-only inspection helper for verification & screenshot capture
  window.__lanternTide = {
    getState() {
      return {
        simTime: Number(sim.simTime.toFixed(3)),
        frameCount,
        tier: QUALITY_TIERS[tierIdx].name,
        whaleLanterns: sim.activeWhaleCount,
        totalInstances: sim.instanceCount,
        exhaleEruptions: sim.exhaleEruptions,
        activeExhaleParticles: sim.exhalePool.length,
        activeStreamParticles: sim.streamPool.length,
        taps: sim.lastTapCount,
        sweepParts: sim.lastSweepParts,
        calfSeen: sim.calfSeen,
        patientWarmth: Number(sim.patientWarmth.toFixed(3)),
        uiHidden,
        closeUp: camera.closeUp,
        zoom: Number(camera.zoom.toFixed(3)),
        useHDR: renderer.useHDR,
        emaFrameMs: Number(emaFrameMs.toFixed(1)),
      };
    },
    advanceTo(targetTime) {
      const steps = Math.min(2400, Math.ceil(Math.max(0, targetTime - sim.simTime) / 0.04));
      for (let i = 0; i < steps; i++) {
        sim.step(0.04, false);
      }
      updateCameraMatrices(0.04, sim.simTime);
      renderer.render(camera);
      return window.__lanternTide.getState();
    },
    setView(opts) {
      if (opts.closeUp !== undefined) {
        setCloseUp(Boolean(opts.closeUp));
        camera.zoom = camera.zoomTarget;
        camera.yaw = camera.yawTarget;
        camera.pitch = camera.pitchTarget;
      }
      if (typeof opts.zoom === 'number') camera.zoom = camera.zoomTarget = opts.zoom;
      if (typeof opts.yaw === 'number') camera.yaw = camera.yawTarget = opts.yaw;
      if (typeof opts.pitch === 'number') camera.pitch = camera.pitchTarget = opts.pitch;
      updateCameraMatrices(0.04, sim.simTime);
      renderer.render(camera);
    },
    setUiHidden(hidden) {
      setUiHidden(Boolean(hidden));
    },
    dismissHint() {
      window.clearTimeout(autoHintTimer);
      dismissHint();
    },
  };

  window.requestAnimationFrame(frame);
}

startApp();
