import { FerrofluidSimulation } from './physics.js';
import { FerrofluidRenderer } from './renderer.js';
import { bindUI } from './ui.js';

function init() {
  const canvas = document.getElementById('gl-canvas');
  const fallback = document.getElementById('fallback-msg');

  let renderer;
  const sim = new FerrofluidSimulation();

  try {
    renderer = new FerrofluidRenderer(canvas);
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    return;
  }

  const ui = bindUI(sim);

  // Subtle opening pulse so spikes bloom dramatically on arrival
  sim.triggerSurge();
  sim.surgeEnergy = 0.38;

  // Pointer & camera orbit state
  let pointerMode = null; // null | 'probe' | 'orbit'
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let movedDist = 0;
  const activeTouches = new Map();
  let lastPinchDist = 0;

  const toNDC = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / Math.max(rect.height, 1)) * 2;
    return [nx, ny];
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    activeTouches.set(e.pointerId, [e.clientX, e.clientY]);
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      lastPinchDist = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      pointerMode = 'pinch';
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    movedDist = 0;

    const [nx, ny] = toNDC(e.clientX, e.clientY);
    const forceOrbit = e.button === 1 || e.button === 2 || e.shiftKey || e.altKey;
    const pick = sim.updateProbe(nx, ny, !forceOrbit);

    if (!forceOrbit && pick.hit) {
      pointerMode = 'probe';
      canvas.classList.add('is-over-dish');
    } else {
      pointerMode = 'orbit';
      sim.clearProbe();
      canvas.classList.add('is-orbiting');
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, [e.clientX, e.clientY]);
    }

    if (pointerMode === 'pinch' && activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      const dist = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      if (lastPinchDist > 0) {
        sim.zoom((lastPinchDist - dist) * 4.5);
      }
      lastPinchDist = dist;
      return;
    }

    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    if (pointerMode === 'orbit') {
      movedDist += Math.hypot(dx, dy);
      sim.orbit(-dx * 0.0058, dy * 0.0052);
      return;
    }

    const [nx, ny] = toNDC(e.clientX, e.clientY);
    if (pointerMode === 'probe') {
      movedDist += Math.hypot(dx, dy);
      sim.updateProbe(nx, ny, true);
      canvas.classList.add('is-over-dish');
    } else {
      const pick = sim.updateProbe(nx, ny, false);
      canvas.classList.toggle('is-over-dish', pick.hit);
    }
  });

  const endPointer = (e) => {
    activeTouches.delete(e.pointerId);
    if (pointerMode === 'probe' && movedDist < 7 && e.button === 0) {
      const [nx, ny] = toNDC(e.clientX, e.clientY);
      const pick = sim.pickDish(nx, ny);
      if (pick.hit) {
        sim.spawnOrb(pick.x, sim.mode === 3 ? pick.y + 0.12 : 0.98, pick.z);
        ui.syncPolarityUI();
      }
    }
    if (activeTouches.size < 2) {
      lastPinchDist = 0;
    }
    if (activeTouches.size === 0) {
      pointerMode = null;
      sim.probePressGoal = 0;
      canvas.classList.remove('is-orbiting');
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => {
    if (!pointerMode) {
      sim.clearProbe();
      canvas.classList.remove('is-over-dish');
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    sim.zoom(e.deltaY);
  }, { passive: false });

  // Resize handling
  const onResize = () => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  // Clean animation loop (zero visible timers or FPS readouts)
  let lastNow = performance.now();
  let slowFrames = 0;
  let fastFrames = 0;
  let rafId = 0;

  const frame = (now) => {
    const dt = (now - lastNow) * 0.001;
    lastNow = now;

    // Gentle invisible resolution governor only if frames consistently drop under ~28fps
    if (dt > 0.036 && renderer.renderScale > 0.72) {
      slowFrames++;
      fastFrames = 0;
      if (slowFrames > 28) {
        renderer.renderScale = Math.max(0.72, renderer.renderScale - 0.12);
        renderer.resize(window.innerWidth, window.innerHeight);
        slowFrames = 0;
      }
    } else if (dt < 0.020 && renderer.renderScale < 1.0) {
      fastFrames++;
      slowFrames = 0;
      if (fastFrames > 90) {
        renderer.renderScale = Math.min(1.0, renderer.renderScale + 0.08);
        renderer.resize(window.innerWidth, window.innerHeight);
        fastFrames = 0;
      }
    }

    sim.step(dt);
    renderer.render(sim);
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(rafId);
    renderer.dispose();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
