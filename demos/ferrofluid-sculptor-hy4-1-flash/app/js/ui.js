// Control dock, keyboard shortcuts, and 3D pointer interaction.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function setupUI(canvas, sim) {
  const $ = (id) => document.getElementById(id);
  const body = document.body;

  const dock = $('dock');
  const modeGrid = $('mode-grid');
  const materialGrid = $('material-grid');
  const showUiBtn = $('show-ui');
  const fluxBtn = $('btn-flux');

  function selectMode(idx) {
    sim.setMode(idx);
    for (const el of modeGrid.querySelectorAll('.chip'))
      el.classList.toggle('active', Number(el.dataset.mode) === idx);
  }
  function selectMaterial(idx) {
    sim.setMaterial(idx);
    for (const el of materialGrid.querySelectorAll('.chip'))
      el.classList.toggle('active', Number(el.dataset.material) === idx);
  }
  function setFlux(on) {
    sim.fluxEnabled = on;
    fluxBtn.classList.toggle('active', on);
  }
  function setHidden(hidden) {
    body.classList.toggle('ui-hidden', hidden);
  }
  function setPolarity(pol) {
    sim.polarity = pol;
    $('pol-n').classList.toggle('active', pol > 0);
    $('pol-s').classList.toggle('active', pol < 0);
  }

  modeGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (btn) selectMode(Number(btn.dataset.mode));
  });
  materialGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (btn) selectMaterial(Number(btn.dataset.material));
  });

  $('btn-surge').addEventListener('click', () => sim.triggerSurge());
  $('btn-spawn').addEventListener('click', () => {
    const a = Math.random() * Math.PI * 2;
    const r = 0.7 + Math.random() * 1.5;
    sim.spawnOrb(Math.cos(a) * r, Math.sin(a) * r, 1.50 + Math.random() * 0.42);
  });
  $('btn-clear').addEventListener('click', () => sim.clearOrbs());
  fluxBtn.addEventListener('click', () => setFlux(!sim.fluxEnabled));
  $('pol-n').addEventListener('click', () => setPolarity(1));
  $('pol-s').addEventListener('click', () => setPolarity(-1));

  $('btn-hide').addEventListener('click', () => setHidden(true));
  showUiBtn.addEventListener('click', () => setHidden(false));
  $('btn-collapse').addEventListener('click', () => dock.classList.toggle('collapsed'));

  function bindSlider(id, outId, prop) {
    const input = $(id), out = $(outId);
    const sync = () => {
      sim[prop] = parseFloat(input.value);
      out.textContent = sim[prop].toFixed(2);
    };
    input.addEventListener('input', sync);
    sync();
  }
  bindSlider('s-field', 'o-field', 'field');
  bindSlider('s-sharp', 'o-sharp', 'sharp');
  bindSlider('s-speed', 'o-speed', 'speed');

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Space') { e.preventDefault(); sim.triggerSurge(); }
    else if (e.key === 'h' || e.key === 'H') setHidden(!body.classList.contains('ui-hidden'));
    else if (e.key === 'Escape') setHidden(false);
    else if (e.key === 'f' || e.key === 'F') setFlux(!sim.fluxEnabled);
    else if (e.key === 'c' || e.key === 'C') sim.clearOrbs();
    else if (e.key === 'm' || e.key === 'M') selectMaterial((sim.material + 1) % 4);
    else if (e.key >= '1' && e.key <= '4') selectMode(Number(e.key) - 1);
  });

  // --- Ray-plane intersection in screen space for probe placement ---
  const TAN_HALF_FOV = Math.tan(46 * Math.PI / 360);

  function dishHit(clientX, clientY) {
    const nx = (clientX / window.innerWidth) * 2 - 1;
    const ny = 1 - (clientY / window.innerHeight) * 2;
    const aspect = window.innerWidth / window.innerHeight;
    const dx = nx * aspect * TAN_HALF_FOV;
    const dy = ny * TAN_HALF_FOV;
    const cam = sim.camera;
    const rd = [
      dx * cam.right[0] + dy * cam.up[0] + cam.forward[0],
      dx * cam.right[1] + dy * cam.up[1] + cam.forward[1],
      dx * cam.right[2] + dy * cam.up[2] + cam.forward[2],
    ];
    const planeY = sim.mode === 3 ? 1.35 : 0.22;
    if (rd[1] > -0.002) return null;
    const t = (planeY - cam.pos[1]) / rd[1];
    if (t <= 0) return null;
    const x = cam.pos[0] + rd[0] * t;
    const z = cam.pos[2] + rd[2] * t;
    const lim = sim.mode === 3 ? 2.45 : 3.55;
    if (Math.hypot(x, z) > lim) return null;
    return { x, z };
  }

  const drag = { active: false, kind: null, startX: 0, startY: 0, lastX: 0, lastY: 0, t0: 0, moved: 0 };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvas.setPointerCapture(e.pointerId);
    drag.active = true;
    drag.startX = drag.lastX = e.clientX;
    drag.startY = drag.lastY = e.clientY;
    drag.t0 = performance.now();
    drag.moved = 0;
    const hit = dishHit(e.clientX, e.clientY);
    drag.kind = hit ? 'probe' : 'orbit';
    if (drag.kind === 'orbit') {
      sim.camera.dragging = true;
      canvas.classList.add('orbiting');
      sim.setProbeTarget(sim.probe.x, sim.probe.y, sim.probe.z, 0);
    } else {
      sim.setProbeTarget(hit.x, 0.78, hit.z, 1);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active) {
      const hit = dishHit(e.clientX, e.clientY);
      if (hit) sim.setProbeTarget(hit.x, sim.mode === 3 ? 1.65 : 0.96, hit.z, 1);
      else sim.setProbeTarget(sim.probe.x, sim.probe.y, sim.probe.z, 0);
      return;
    }
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.moved += Math.hypot(dx, dy);
    const dt = Math.max(0.008, (performance.now() - drag.t0) / 1000);
    if (drag.kind === 'orbit') {
      sim.addOrbit(dx, dy, dt);
    } else {
      const hit = dishHit(e.clientX, e.clientY);
      if (hit) sim.setProbeTarget(hit.x, sim.mode === 3 ? 1.55 : 0.66, hit.z, 1);
      else sim.setProbeTarget(sim.probe.x, sim.probe.y, sim.probe.z, 0);
    }
  });

  function endDrag(e) {
    if (!drag.active) return;
    const wasProbe = drag.kind === 'probe';
    const isClick = drag.moved < 8 && performance.now() - drag.t0 < 480;
    if (wasProbe && isClick) {
      const hit = dishHit(e.clientX, e.clientY);
      if (hit) sim.spawnOrb(hit.x, hit.z, sim.mode === 3 ? 2.05 : 1.62, sim.polarity);
    }
    drag.active = false;
    drag.kind = null;
    sim.camera.dragging = false;
    canvas.classList.remove('orbiting');
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    if (!drag.active) sim.setProbeTarget(sim.probe.x, sim.probe.y, sim.probe.z, 0);
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    sim.addZoom(clamp(e.deltaY, -180, 180));
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return { selectMode, selectMaterial, setFlux, setHidden, setPolarity };
}
