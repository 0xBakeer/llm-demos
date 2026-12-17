// ui.js — binds the corner dock controls to the shared params object.

export function initUI(params, callbacks) {
  const $ = (id) => document.getElementById(id);

  function updateSeg(seg, activeBtn) {
    for (const b of seg.querySelectorAll('button')) {
      b.classList.toggle('active', b === activeBtn);
    }
  }

  // interaction mode
  const modeSeg = $('mode-seg');
  modeSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    params.mode = btn.dataset.mode;
    updateSeg(modeSeg, btn);
    callbacks.onModeChange(params.mode);
  });

  // launch payload type
  const typeSeg = $('type-seg');
  typeSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-type]');
    if (!btn) return;
    params.starType = btn.dataset.type;
    updateSeg(typeSeg, btn);
  });

  // cosmic event presets
  $('presets').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-preset]');
    if (btn) callbacks.onPreset(btn.dataset.preset);
  });

  // disk palette
  const palSeg = $('palette-seg');
  palSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-pal]');
    if (!btn) return;
    params.palette = parseInt(btn.dataset.pal, 10);
    updateSeg(palSeg, btn);
  });

  // toggles
  $('tg-grid').addEventListener('change', (e) => { params.grid = e.target.checked; });
  $('tg-jets').addEventListener('change', (e) => { params.jets = e.target.checked; });
  $('tg-doppler').addEventListener('change', (e) => { params.doppler = e.target.checked; });
  $('tg-time').addEventListener('change', (e) => { params.timeDilation = e.target.checked; });
  $('tg-hide').addEventListener('change', (e) => { callbacks.onHideUI(e.target.checked); });

  // sliders
  $('sl-spin').addEventListener('input', (e) => { params.spin = parseFloat(e.target.value); });
  $('sl-temp').addEventListener('input', (e) => { params.diskTemp = parseFloat(e.target.value); });
  $('sl-speed').addEventListener('input', (e) => { params.orbitalSpeed = parseFloat(e.target.value); });

  // collapsible dock
  const dock = $('dock');
  const collapseBtn = $('collapse-btn');
  collapseBtn.addEventListener('click', () => {
    dock.classList.toggle('collapsed');
    collapseBtn.textContent = dock.classList.contains('collapsed') ? '+' : '–';
  });

  // restore affordance + keyboard shortcut
  $('restore-ui').addEventListener('click', () => callbacks.onHideUI(false));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') {
      callbacks.onHideUI(!document.body.classList.contains('hidden-ui'));
    }
  });

  return {
    setHidden(hidden) {
      document.body.classList.toggle('hidden-ui', hidden);
      $('tg-hide').checked = hidden;
    },
    setMode(mode) {
      params.mode = mode;
      updateSeg(modeSeg, modeSeg.querySelector(`[data-mode="${mode}"]`));
      callbacks.onModeChange(mode);
    },
    setOrbitalSpeed(v) {
      params.orbitalSpeed = v;
      $('sl-speed').value = String(v);
    },
    setHint(text) {
      $('hint').textContent = text;
    },
  };
}
