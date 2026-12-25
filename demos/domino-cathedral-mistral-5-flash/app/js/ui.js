// ui.js — wires the corner dock controls to handler callbacks.

import { PRESETS } from './scenes.js';
import { THEMES, THEME_ORDER } from './themes.js';

export function initUI(h) {
  const $ = (id) => document.getElementById(id);
  const dock = $('dock');
  const body = $('dock-body');
  const collapseBtn = $('dock-collapse');
  let collapsed = false;
  collapseBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    body.style.display = collapsed ? 'none' : '';
    collapseBtn.textContent = collapsed ? '+' : '–';
  });

  $('btn-trigger').addEventListener('click', h.onTrigger);
  const bulletBtn = $('btn-bullet');
  bulletBtn.addEventListener('click', h.onBullet);
  $('btn-rebuild').addEventListener('click', h.onRebuild);
  $('btn-shock').addEventListener('click', h.onShock);

  const pills = Array.from(document.querySelectorAll('.mode-pill'));
  for (const p of pills) p.addEventListener('click', () => h.onMode(p.dataset.mode));

  const presetSel = $('preset-select');
  for (const p of PRESETS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    presetSel.appendChild(opt);
  }
  presetSel.addEventListener('change', () => h.onPreset(presetSel.value));

  const themeSel = $('theme-select');
  for (const id of THEME_ORDER) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = THEMES[id].label;
    themeSel.appendChild(opt);
  }
  themeSel.addEventListener('change', () => h.onTheme(themeSel.value));

  const grav = $('gravity');
  const gravVal = $('gravity-val');
  grav.addEventListener('input', () => {
    gravVal.textContent = Number(grav.value).toFixed(2) + '×';
    h.onGravity(Number(grav.value));
  });
  const spacing = $('spacing');
  const spacingVal = $('spacing-val');
  spacing.addEventListener('input', () => {
    spacingVal.textContent = Number(spacing.value).toFixed(2) + '×';
  });
  spacing.addEventListener('change', () => h.onSpacing(Number(spacing.value)));

  const cineBtn = $('btn-cinematic');
  cineBtn.addEventListener('click', h.onCinematic);
  const soundBtn = $('btn-sound');
  soundBtn.addEventListener('click', h.onSound);
  $('btn-hide').addEventListener('click', h.onHideUI);
  $('show-ui').addEventListener('click', h.onShowUI);

  return {
    setBullet(b) { bulletBtn.classList.toggle('active', b); },
    setCinematic(b) { cineBtn.classList.toggle('active', b); },
    setSound(muted) {
      soundBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
      soundBtn.classList.toggle('active', !muted);
    },
    setMode(m) {
      for (const p of pills) p.classList.toggle('active', p.dataset.mode === m);
    },
    setPreset(id) { presetSel.value = id; },
    setTheme(id) { themeSel.value = id; },
    setHidden(hidden) {
      dock.style.display = hidden ? 'none' : '';
      $('title').style.display = hidden ? 'none' : '';
      $('show-ui').style.display = hidden ? 'block' : 'none';
    },
  };
}
