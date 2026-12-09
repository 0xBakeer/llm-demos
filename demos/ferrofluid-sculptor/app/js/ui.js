// Corner-dock UI wiring: modes, materials, actions, sliders, hide/collapse.

import {
  state,
  setMode,
  setMaterial,
  triggerSurge,
  spawnOrb,
  clearOrbs,
} from './state.js';

function setActiveIn(gridId, btn) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  grid.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
  if (btn) btn.classList.add('is-active');
}

function bindSlider(inputId, valueId, apply) {
  const input = document.getElementById(inputId);
  const label = document.getElementById(valueId);
  if (!input) return;
  const sync = () => {
    const v = Number(input.value);
    apply(v);
    if (label) label.textContent = v.toFixed(2);
  };
  input.addEventListener('input', sync);
  sync();
}

export function initUI() {
  const dock = document.getElementById('dock');
  const toggle = document.getElementById('dock-toggle');
  const restore = document.getElementById('ui-restore');

  toggle.addEventListener('click', () => {
    const collapsed = dock.classList.toggle('collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Expand control dock' : 'Collapse control dock');
  });

  // ---- field modes ----
  const modeGrid = document.getElementById('mode-grid');
  const selectMode = (m) => {
    setMode(m);
    const btn = modeGrid.querySelector(`[data-mode="${m}"]`);
    setActiveIn('mode-grid', btn);
  };
  modeGrid.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => selectMode(Number(btn.dataset.mode)));
  });

  // ---- materials ----
  const matGrid = document.getElementById('mat-grid');
  const selectMat = (m) => {
    setMaterial(m);
    const btn = matGrid.querySelector(`[data-mat="${m}"]`);
    setActiveIn('mat-grid', btn);
  };
  matGrid.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => selectMat(Number(btn.dataset.mat)));
  });

  // ---- actions ----
  document.getElementById('btn-surge').addEventListener('click', triggerSurge);

  document.getElementById('btn-spawn').addEventListener('click', () => {
    const a = Math.random() * Math.PI * 2;
    const r = 0.45 + Math.random() * 0.95;
    spawnOrb(Math.cos(a) * r, Math.sin(a) * r, Math.random() < 0.5 ? 1 : -1);
  });

  document.getElementById('btn-clear').addEventListener('click', clearOrbs);

  const fluxBtn = document.getElementById('btn-flux');
  fluxBtn.addEventListener('click', () => {
    state.flux = !state.flux;
    fluxBtn.classList.toggle('is-active', state.flux);
    fluxBtn.setAttribute('aria-pressed', String(state.flux));
  });

  // ---- sliders ----
  bindSlider('sl-field', 'val-field', (v) => { state.field = v; });
  bindSlider('sl-sharp', 'val-sharp', (v) => { state.sharp = v; });
  bindSlider('sl-pulse', 'val-pulse', (v) => { state.pulse = v; });

  // ---- hide / restore UI ----
  const hideUi = () => {
    document.body.classList.add('ui-hidden');
    restore.hidden = false;
  };
  const showUi = () => {
    document.body.classList.remove('ui-hidden');
    restore.hidden = true;
  };
  document.getElementById('btn-hide').addEventListener('click', hideUi);
  restore.addEventListener('click', showUi);

  // ---- keyboard shortcuts ----
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key >= '1' && e.key <= '4') {
      selectMode(Number(e.key) - 1);
    } else if (e.key >= 'q' && e.key <= 'q') {
      // reserved
    } else if (e.key === ' ') {
      e.preventDefault();
      triggerSurge();
    } else if (e.key === 'h' || e.key === 'H') {
      if (document.body.classList.contains('ui-hidden')) showUi();
      else hideUi();
    } else if (e.key === 'f' || e.key === 'F') {
      fluxBtn.click();
    } else if (e.key === 'o' || e.key === 'O') {
      const a = Math.random() * Math.PI * 2;
      const r = 0.45 + Math.random() * 0.95;
      spawnOrb(Math.cos(a) * r, Math.sin(a) * r, Math.random() < 0.5 ? 1 : -1);
    }
  });
}