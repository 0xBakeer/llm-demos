// FERROFLUID SCULPTOR — collapsible corner dock wiring.
// No telemetry, no counters: just the sculpture controls.

export function initUI(state, actions) {
  const dock = document.getElementById('ui-dock');

  function setActive(selector, btn) {
    document.querySelectorAll(selector).forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  }

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = Number(btn.dataset.mode);
      setActive('[data-mode]', btn);
    });
  });

  document.querySelectorAll('[data-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.material = Number(btn.dataset.mat);
      setActive('[data-mat]', btn);
    });
  });

  document.getElementById('btn-surge').addEventListener('click', actions.surge);
  document.getElementById('btn-spawn').addEventListener('click', () => actions.spawnOrb());
  document.getElementById('btn-clear').addEventListener('click', actions.clearOrbs);

  const fluxBtn = document.getElementById('btn-flux');
  fluxBtn.addEventListener('click', () => {
    state.flux = !state.flux;
    fluxBtn.classList.toggle('active', state.flux);
  });

  function bindSlider(id, valId, key, digits) {
    const sld = document.getElementById(id);
    const val = document.getElementById(valId);
    sld.addEventListener('input', () => {
      state[key] = Number(sld.value);
      val.textContent = state[key].toFixed(digits);
    });
  }
  bindSlider('sld-field', 'val-field', 'field', 2);
  bindSlider('sld-sharp', 'val-sharp', 'sharp', 2);
  bindSlider('sld-speed', 'val-speed', 'speed', 2);

  document.getElementById('dock-toggle').addEventListener('click', () => {
    dock.classList.toggle('collapsed');
  });

  function hideUI() { document.body.classList.add('ui-hidden'); }
  function showUI() { document.body.classList.remove('ui-hidden'); }
  document.getElementById('btn-hide').addEventListener('click', hideUI);
  document.getElementById('ui-restore').addEventListener('click', showUI);

  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'h' || e.key === 'H') {
      document.body.classList.toggle('ui-hidden');
    } else if (e.code === 'Space') {
      e.preventDefault();
      actions.surge();
    } else if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      state.mode = idx;
      const btn = document.querySelector(`[data-mode="${idx}"]`);
      if (btn) setActive('[data-mode]', btn);
    }
  });
}
