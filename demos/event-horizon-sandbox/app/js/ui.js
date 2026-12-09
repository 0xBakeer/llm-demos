// ═══════════════════════════════════════════════════════════════════════════
//  ui.js — control deck wiring: modes, presets, toggles, sliders, keys
// ═══════════════════════════════════════════════════════════════════════════

export function initUI(app) {
  const { state, actions } = app;
  const $ = (sel) => document.querySelector(sel);

  const canvas = $('#scene');
  const dock = $('#dock');
  const dockCollapse = $('#dock-collapse');
  const launchHint = $('#launch-hint');
  const uiRestore = $('#ui-restore');

  const modeSeg = $('#mode-seg');
  const starSeg = $('#star-seg');
  const paletteSeg = $('#palette-seg');
  const presetGrid = $('#preset-grid');
  const toggleGrid = $('#toggle-grid');

  // ── setters ──────────────────────────────────────────────────────────────
  function setMode(mode) {
    state.mode = mode;
    canvas.classList.toggle('launching', mode === 'launch');
    if (actions.onMode) actions.onMode(mode);
    sync();
  }

  function setToggle(name, value) {
    state[name] = value;
    if (name === 'hideui') {
      document.body.classList.toggle('ui-hidden', value);
      uiRestore.hidden = !value;
    }
    sync();
  }

  function setSlider(name, value) {
    state[name] = value;
    sync();
  }

  function firePreset(name) {
    const btn = presetGrid.querySelector(`[data-preset="${name}"]`);
    if (btn) {
      btn.classList.add('fired');
      setTimeout(() => btn.classList.remove('fired'), 900);
    }
    if (actions.onPreset) actions.onPreset(name);
  }

  // ── DOM sync (reflects state everywhere, incl. keyboard changes) ─────────
  function sync() {
    for (const b of modeSeg.querySelectorAll('.seg-btn')) {
      b.classList.toggle('active', b.dataset.mode === state.mode);
    }
    for (const b of starSeg.querySelectorAll('.seg-btn')) {
      b.classList.toggle('active', b.dataset.star === state.starType);
    }
    for (const b of paletteSeg.querySelectorAll('.seg-btn')) {
      b.classList.toggle('active', Number(b.dataset.palette) === state.palette);
    }
    for (const c of toggleGrid.querySelectorAll('.chip')) {
      c.setAttribute('aria-pressed', String(!!state[c.dataset.toggle]));
    }
    launchHint.hidden = state.mode !== 'launch';
    $('#v-spin').textContent = state.spin.toFixed(2);
    $('#v-lens').textContent = state.lens.toFixed(2);
    $('#v-temp').textContent = state.diskTemp.toFixed(2);
    $('#v-orb').textContent = state.orbSpeed.toFixed(2);
    $('#s-spin').value = state.spin;
    $('#s-lens').value = state.lens;
    $('#s-temp').value = state.diskTemp;
    $('#s-orb').value = state.orbSpeed;
  }

  // ── events ────────────────────────────────────────────────────────────────
  modeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (b) setMode(b.dataset.mode);
  });
  starSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (b) { state.starType = b.dataset.star; sync(); }
  });
  paletteSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (b) { state.palette = Number(b.dataset.palette); sync(); }
  });
  presetGrid.addEventListener('click', (e) => {
    const b = e.target.closest('.preset-btn');
    if (b) firePreset(b.dataset.preset);
  });
  toggleGrid.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (c) setToggle(c.dataset.toggle, !state[c.dataset.toggle]);
  });

  dockCollapse.addEventListener('click', () => {
    dock.classList.toggle('collapsed');
  });
  uiRestore.addEventListener('click', () => setToggle('hideui', false));

  const sliderMap = [
    ['s-spin', 'spin'],
    ['s-lens', 'lens'],
    ['s-temp', 'diskTemp'],
    ['s-orb', 'orbSpeed'],
  ];
  for (const [id, key] of sliderMap) {
    const el = $('#' + id);
    el.addEventListener('input', () => setSlider(key, parseFloat(el.value)));
  }

  // ── keyboard shortcuts ────────────────────────────────────────────────────
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    switch (e.key.toLowerCase()) {
      case 'h': setToggle('hideui', !state.hideui); break;
      case 'g': setToggle('grid', !state.grid); break;
      case 'j': setToggle('jets', !state.jets); break;
      case 'd': setToggle('doppler', !state.doppler); break;
      case 't': setToggle('slowmo', !state.slowmo); break;
      case 'o': setMode('orbit'); break;
      case 'l': setMode('launch'); break;
      case '1': firePreset('tde'); break;
      case '2': firePreset('binary'); break;
      case '3': firePreset('storm'); break;
      case '4': firePreset('quiescent'); break;
      case 'escape': if (state.hideui) setToggle('hideui', false); break;
      default: return;
    }
    e.preventDefault();
  });

  sync();
  return { sync, setMode, setToggle, firePreset };
}