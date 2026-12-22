// Domino Cathedral — Main entry point & interaction controller.

import { CathedralAudio } from './audio.js';
import { OrbitalCamera } from './camera.js';
import {
  intersectRayOBB,
  intersectRayPlaneY,
  intersectRaySphere,
  unprojectRay,
  v3Add,
  v3Norm,
  v3Sub,
} from './math.js';
import { DOMINO_D, DOMINO_H, DOMINO_W, PhysicsWorld } from './physics.js';
import { CathedralRenderer } from './renderer.js';
import { PRESET_BUILDERS } from './scenes.js';
import { THEMES } from './themes.js';

const TOOL_HINTS = {
  orbit: 'Drag to orbit \u00b7 Click a domino or crystal to strike',
  draw: 'Drag across surfaces to lay live domino paths \u00b7 Right-drag orbits',
  sphere: 'Click anywhere to launch a chrome steel sphere \u00b7 Right-drag orbits',
};

const DRAW_COLORS = ['ivory', 'gold', 'cobalt', 'ruby', 'emerald'];

function init() {
  const canvas = document.getElementById('viewport');
  const fallback = document.getElementById('webgl-fallback');

  let renderer;
  try {
    renderer = new CathedralRenderer(canvas);
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    return;
  }

  const audio = new CathedralAudio();
  const world = new PhysicsWorld(audio);
  const camera = new OrbitalCamera();

  let currentPreset = 'cathedral';
  let currentTheme = 'marble';
  let currentTool = 'orbit';
  let bulletTime = false;
  let timeScale = 1.0;

  let drawActive = false;
  let drawLastPt = null;
  let drawColorIdx = 0;

  let pointerDown = false;
  let pointerButton = 0;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let dragged = false;

  // UI elements
  const dock = document.getElementById('control-dock');
  const hintEl = document.getElementById('tool-hint');
  const btnTrigger = document.getElementById('btn-trigger');
  const btnRebuild = document.getElementById('btn-rebuild');
  const btnBullet = document.getElementById('btn-bullet');
  const btnShockwave = document.getElementById('btn-shockwave');
  const btnCollapse = document.getElementById('btn-collapse');
  const btnCinematic = document.getElementById('btn-cinematic');
  const btnAudio = document.getElementById('btn-audio');
  const btnHideUi = document.getElementById('btn-hide-ui');
  const sliderGravity = document.getElementById('slider-gravity');
  const sliderSpacing = document.getElementById('slider-spacing');
  const labelGravity = document.getElementById('label-gravity');
  const labelSpacing = document.getElementById('label-spacing');

  function loadPreset(presetId, snapCam = false) {
    const builder = PRESET_BUILDERS[presetId] || PRESET_BUILDERS.cathedral;
    currentPreset = presetId;
    const data = builder();
    world.loadSceneData(data);
    renderer.loadScene(data);
    if (snapCam) camera.snapToPreset(data.defaultCamera);
    else camera.transitionToPreset(data.defaultCamera);

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === presetId);
    });
  }

  function applyTheme(themeId) {
    const th = THEMES[themeId] || THEMES.marble;
    currentTheme = th.id;
    document.body.dataset.theme = th.id;
    renderer.setTheme(th);
    document.querySelectorAll('.theme-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === th.id);
    });
  }

  function setTool(tool) {
    currentTool = tool;
    document.body.dataset.tool = tool;
    hintEl.textContent = TOOL_HINTS[tool] || '';
    document.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }

  function toggleBulletTime(force) {
    bulletTime = force !== undefined ? force : !bulletTime;
    btnBullet.setAttribute('aria-pressed', String(bulletTime));
  }

  function toggleCinematic(force) {
    const next = force !== undefined ? force : !camera.cinematic;
    camera.setCinematic(next);
    btnCinematic.setAttribute('aria-pressed', String(next));
  }

  function toggleHideUI() {
    const hidden = document.body.classList.toggle('ui-hidden');
    btnHideUi.setAttribute('aria-pressed', String(hidden));
    const lbl = btnHideUi.querySelector('.hide-label');
    if (lbl) lbl.textContent = hidden ? 'Show UI' : 'Hide UI';
  }

  function fireShockwave() {
    audio.unlock();
    const center = currentPreset === 'cathedral' ? [0, 0.2, 6.2] : [0, 0.2, 0];
    world.triggerShockwave(center);
  }

  // Bind UI controls
  btnTrigger.addEventListener('click', () => {
    audio.unlock();
    world.triggerCascade();
  });
  btnRebuild.addEventListener('click', () => {
    audio.unlock();
    world.startReverseRebuild();
  });
  btnBullet.addEventListener('click', () => toggleBulletTime());
  btnShockwave.addEventListener('click', fireShockwave);

  btnCollapse.addEventListener('click', () => {
    const collapsed = dock.classList.toggle('collapsed');
    btnCollapse.setAttribute('aria-expanded', String(!collapsed));
  });

  btnCinematic.addEventListener('click', () => toggleCinematic());

  btnAudio.addEventListener('click', () => {
    audio.unlock();
    const next = !audio.enabled;
    audio.setEnabled(next);
    btnAudio.setAttribute('aria-pressed', String(next));
  });

  btnHideUi.addEventListener('click', toggleHideUI);

  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      loadPreset(btn.dataset.preset, false);
    });
  });

  document.querySelectorAll('.theme-chip').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
  });

  sliderGravity.addEventListener('input', () => {
    const val = parseFloat(sliderGravity.value);
    world.gravityScale = val;
    labelGravity.textContent = `${val.toFixed(2).replace(/\.00$/, '.0')}\u00d7`;
  });

  sliderSpacing.addEventListener('input', () => {
    const val = parseFloat(sliderSpacing.value);
    world.spacingScale = val;
    labelSpacing.textContent = val < 0.88 ? 'Tight' : val > 1.12 ? 'Swift' : 'Balanced';
  });

  // Raycast helper returning world ray from canvas client coords
  function getRayFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    return unprojectRay(ndcX, ndcY, renderer.invVpMat);
  }

  function intersectSceneSurface(ray) {
    // Check elevated horizontal levels roughly, then floor plane y=0
    let bestHit = null;
    const tFloor = intersectRayPlaneY(ray.origin, ray.dir, 0);
    if (tFloor > 0 && tFloor < 120) {
      const hx = ray.origin[0] + ray.dir[0] * tFloor;
      const hz = ray.origin[2] + ray.dir[2] * tFloor;
      const sy = world.sampleTopSurface(hx, hz, 0);
      if (sy > 0.05) {
        const tElev = intersectRayPlaneY(ray.origin, ray.dir, sy);
        if (tElev > 0) {
          const ex = ray.origin[0] + ray.dir[0] * tElev;
          const ez = ray.origin[2] + ray.dir[2] * tElev;
          const verifyY = world.sampleTopSurface(ex, ez, 0);
          if (Math.abs(verifyY - sy) < 0.25) {
            bestHit = [ex, verifyY, ez];
          }
        }
      }
      if (!bestHit) bestHit = [hx, 0, hz];
    }
    return bestHit;
  }

  function pickAndStrike(ev) {
    const ray = getRayFromEvent(ev);
    let bestT = Infinity;
    let bestDom = null;
    let bestPillar = null;

    // Test domino OBBs
    const halfExt = [DOMINO_W * 0.56, DOMINO_H * 0.56, DOMINO_D * 0.72];
    for (const d of world.dominoes) {
      const t = intersectRayOBB(ray.origin, ray.dir, d.pos, d.quat, halfExt);
      if (t > 0 && t < bestT) {
        bestT = t;
        bestDom = d;
        bestPillar = null;
      }
    }

    // Test intact crystal pillars
    for (const pl of world.pillars) {
      if (!pl.intact) continue;
      const center = [pl.basePos[0], pl.basePos[1] + pl.height * 0.5, pl.basePos[2]];
      const t = intersectRaySphere(ray.origin, ray.dir, center, Math.max(pl.radius, pl.height * 0.42));
      if (t > 0 && t < bestT) {
        bestT = t;
        bestPillar = pl;
        bestDom = null;
      }
    }

    if (bestPillar) {
      world.shatterPillar(bestPillar, [ray.dir[0] * 6, 2.0, ray.dir[2] * 6], 7.0);
    } else if (bestDom) {
      const dot = ray.dir[0] * bestDom.fwd[0] + ray.dir[2] * bestDom.fwd[2];
      world.nudgeDomino(bestDom, (dot >= 0 ? 1 : -1) * 4.2);
    }
  }

  function layDominoAtEvent(ev) {
    const ray = getRayFromEvent(ev);
    const pt = intersectSceneSurface(ray);
    if (!pt) return;
    if (Math.hypot(pt[0], pt[2]) > world.sceneBounds + 1.0) return;

    const spacing = Math.max(0.46, Math.min(0.76, 0.57 * world.spacingScale));
    if (!drawLastPt) {
      drawLastPt = pt;
      return;
    }
    const dx = pt[0] - drawLastPt[0];
    const dz = pt[2] - drawLastPt[2];
    const dist = Math.hypot(dx, dz);
    if (dist < spacing) return;

    const yaw = Math.atan2(dx, dz);
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const steps = Math.min(12, Math.floor(dist / spacing));
    for (let s = 1; s <= steps; s++) {
      const nx = drawLastPt[0] + dirX * spacing * s;
      const nz = drawLastPt[2] + dirZ * spacing * s;
      const ny = world.sampleTopSurface(nx, nz, pt[1]);
      world.addDomino({
        pos: [nx, ny, nz],
        yaw,
        colorKey: DRAW_COLORS[drawColorIdx % DRAW_COLORS.length],
        order: world.dominoes.length,
        userDrawn: true,
      }, true);
      drawColorIdx++;
    }
    drawLastPt = [
      drawLastPt[0] + dirX * spacing * steps,
      pt[1],
      drawLastPt[2] + dirZ * spacing * steps,
    ];
    audio.playPlaceDomino();
  }

  function launchSphereAtEvent(ev) {
    const ray = getRayFromEvent(ev);
    const targetHit = intersectSceneSurface(ray);
    let dir = ray.dir;
    if (targetHit) {
      dir = v3Norm(v3Sub(targetHit, camera.eye));
    }
    const spawn = v3Add(camera.eye, [dir[0] * 3.0, dir[1] * 3.0, dir[2] * 3.0]);
    world.launchSphere(spawn, dir, 24.0);
  }

  // Pointer & wheel event handlers
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    pointerDown = true;
    pointerButton = e.button;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragged = false;
    canvas.setPointerCapture(e.pointerId);

    if (currentTool === 'draw' && e.button === 0) {
      drawActive = true;
      drawLastPt = null;
      layDominoAtEvent(e);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) dragged = true;

    if (pointerButton === 2 || currentTool === 'orbit') {
      camera.orbit(dx, dy);
    } else if (currentTool === 'draw' && drawActive && pointerButton === 0) {
      layDominoAtEvent(e);
    } else if (currentTool === 'sphere' && pointerButton === 0 && dragged) {
      camera.orbit(dx, dy);
    }
  });

  const endPointer = (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    drawActive = false;
    drawLastPt = null;

    if (!dragged && e.button === 0) {
      if (currentTool === 'orbit') {
        pickAndStrike(e);
      } else if (currentTool === 'sphere') {
        launchSphereAtEvent(e);
      }
    }
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camera.zoom(e.deltaY);
  }, { passive: false });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); audio.unlock(); world.triggerCascade(); }
    else if (k === 'b') toggleBulletTime();
    else if (k === 'r') { audio.unlock(); world.startReverseRebuild(); }
    else if (k === 's') fireShockwave();
    else if (k === 'c') toggleCinematic();
    else if (k === 'h') toggleHideUI();
    else if (k === 'm') btnAudio.click();
    else if (k === '1') loadPreset('cathedral', false);
    else if (k === '2') loadPreset('bridges', false);
    else if (k === '3') loadPreset('tower', false);
  });

  // Resize management
  const handleResize = () => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);
  handleResize();

  // Boot cleanly into Grand Spiral Cathedral & Sunlit Marble & Gold!
  applyTheme(currentTheme);
  loadPreset('cathedral', true);
  setTool('orbit');

  // Animation loop
  let lastFrame = performance.now();
  let realTime = 0;

  function frame(now) {
    const realDt = Math.min(0.05, Math.max(0.001, (now - lastFrame) * 0.001));
    lastFrame = now;
    realTime += realDt;

    // Smooth Bullet-Time ramp while camera glides freely at full 60fps
    const targetScale = bulletTime ? 0.18 : 1.0;
    timeScale += (targetScale - timeScale) * (1 - Math.exp(-8.5 * realDt));

    world.step(realDt, timeScale);
    camera.update(realDt, world);
    renderer.render(world, camera, realTime);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

init();
