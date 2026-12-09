// ui.js — corner dock wiring: modes, themes, sliders, toggles, actions.

export function initUI(state, hooks) {
  const $ = (id) => document.getElementById(id);

  // ——— architecture modes ———
  const modeBtns = Array.from(document.querySelectorAll('.mode'));
  for (const btn of modeBtns) {
    btn.addEventListener('click', () => {
      const m = parseInt(btn.dataset.mode, 10);
      if (m === state.mode) return;
      for (const b of modeBtns) b.classList.toggle('active', b === btn);
      hooks.setMode(m);
    });
  }

  // ——— themes ———
  const themeBtns = Array.from(document.querySelectorAll('.theme'));
  for (const btn of themeBtns) {
    btn.addEventListener('click', () => {
      const t = parseInt(btn.dataset.theme, 10);
      for (const b of themeBtns) b.classList.toggle('active', b === btn);
      hooks.setTheme(t);
    });
  }

  // ——— fold phase ———
  const fold = $('fold'), foldVal = $('fold-val');
  fold.addEventListener('input', () => {
    state.foldBase = fold.value / 100;
    foldVal.textContent = fold.value + '%';
  });

  // ——— auto-breathe ———
  $('breathe').addEventListener('change', (e) => { state.breathe = e.target.checked; });

  // ——— wind / ripple ———
  const wind = $('wind'), windVal = $('wind-val');
  wind.addEventListener('input', () => {
    state.wind = wind.value / 100;
    windVal.textContent = state.wind.toFixed(1);
  });

  // ——— tempo ———
  const tempo = $('tempo'), tempoVal = $('tempo-val');
  tempo.addEventListener('input', () => {
    state.tempo = tempo.value / 100;
    tempoVal.textContent = state.tempo.toFixed(1);
  });

  // ——— actions ———
  $('pulse').addEventListener('click', hooks.pulse);

  const flockBtn = $('flock');
  flockBtn.addEventListener('click', hooks.flockToggle);

  $('blueprint').addEventListener('change', (e) => { state.blueprint = e.target.checked; });

  // ——— dock collapse / hide UI ———
  $('dock-toggle').addEventListener('click', () => $('dock').classList.toggle('collapsed'));
  $('ui-hide').addEventListener('click', () => document.body.classList.add('ui-hidden'));
  $('ui-restore').addEventListener('click', () => document.body.classList.remove('ui-hidden'));

  return {
    setFlockLabel(released) {
      flockBtn.textContent = released ? 'Regroup Flock' : 'Release Flock';
    },
    setModeActive(m) {
      for (const b of modeBtns) b.classList.toggle('active', parseInt(b.dataset.mode, 10) === m);
    },
  };
}