// UI dock bindings and keyboard shortcuts for Ferrofluid Sculptor.

function updateSliderFill(input) {
  const min = parseFloat(input.min);
  const max = parseFloat(input.max);
  const val = parseFloat(input.value);
  const pct = ((val - min) / Math.max(max - min, 1e-6)) * 100;
  input.style.setProperty('--pct', `${pct.toFixed(1)}%`);
}

export function bindUI(sim) {
  const hud = document.getElementById('hud');
  const dock = document.getElementById('control-dock');
  const btnCollapse = document.getElementById('btn-collapse');
  const btnHideUI = document.getElementById('btn-hide-ui');
  const btnRestoreUI = document.getElementById('btn-restore-ui');
  const modeBtns = Array.from(document.querySelectorAll('.pill-btn[data-mode]'));
  const matBtns = Array.from(document.querySelectorAll('.mat-btn[data-material]'));
  const slStrength = document.getElementById('sl-strength');
  const slSharpness = document.getElementById('sl-sharpness');
  const slSpeed = document.getElementById('sl-speed');
  const btnSurge = document.getElementById('btn-surge');
  const btnSpawnOrb = document.getElementById('btn-spawn-orb');
  const btnPolarity = document.getElementById('btn-polarity');
  const btnClearOrbs = document.getElementById('btn-clear-orbs');
  const btnFlux = document.getElementById('btn-flux');

  let uiHidden = false;

  const syncPolarityUI = () => {
    const isNorth = sim.nextPolarity > 0;
    btnPolarity.textContent = isNorth ? 'N' : 'S';
    btnPolarity.classList.toggle('is-north', isNorth);
    btnPolarity.classList.toggle('is-south', !isNorth);
    btnPolarity.title = isNorth ? 'Next orb polarity: North (click to toggle)' : 'Next orb polarity: South (click to toggle)';
  };

  const setMode = (m) => {
    sim.mode = m;
    for (const b of modeBtns) {
      b.classList.toggle('active', Number(b.dataset.mode) === m);
    }
    sim.addRipple(0, 0, 0.72);
  };

  const setMaterial = (mat) => {
    sim.material = mat;
    for (const b of matBtns) {
      b.classList.toggle('active', Number(b.dataset.material) === mat);
    }
  };

  const toggleFlux = () => {
    sim.showFlux = !sim.showFlux;
    btnFlux.classList.toggle('is-on', sim.showFlux);
    btnFlux.setAttribute('aria-pressed', String(sim.showFlux));
  };

  const triggerSurge = () => {
    sim.triggerSurge();
    btnSurge.classList.remove('is-pulsing');
    void btnSurge.offsetWidth;
    btnSurge.classList.add('is-pulsing');
  };

  const setUIHidden = (hide) => {
    uiHidden = hide;
    hud.classList.toggle('is-hidden', hide);
    btnRestoreUI.hidden = !hide;
  };

  // Mode buttons
  for (const b of modeBtns) {
    b.addEventListener('click', () => setMode(Number(b.dataset.mode)));
  }

  // Material buttons
  for (const b of matBtns) {
    b.addEventListener('click', () => setMaterial(Number(b.dataset.material)));
  }

  // Sliders
  const bindSlider = (el, onVal) => {
    updateSliderFill(el);
    el.addEventListener('input', () => {
      updateSliderFill(el);
      onVal(parseFloat(el.value));
    });
  };
  bindSlider(slStrength, (v) => { sim.strength = v; });
  bindSlider(slSharpness, (v) => { sim.sharpness = v; });
  bindSlider(slSpeed, (v) => { sim.pulseSpeed = v; });

  // Actions
  btnSurge.addEventListener('click', triggerSurge);
  btnSpawnOrb.addEventListener('click', () => {
    sim.spawnSmartOrb();
    syncPolarityUI();
  });
  btnPolarity.addEventListener('click', () => {
    sim.nextPolarity = -sim.nextPolarity;
    syncPolarityUI();
  });
  btnClearOrbs.addEventListener('click', () => sim.clearOrbs());
  btnFlux.addEventListener('click', toggleFlux);

  // Collapse & Hide UI
  btnCollapse.addEventListener('click', () => {
    const collapsed = dock.classList.toggle('is-collapsed');
    btnCollapse.setAttribute('aria-expanded', String(!collapsed));
    btnCollapse.title = collapsed ? 'Expand controls' : 'Collapse controls';
  });
  btnHideUI.addEventListener('click', () => setUIHidden(true));
  btnRestoreUI.addEventListener('click', () => setUIHidden(false));

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const key = e.key.toLowerCase();
    if (key === ' ') {
      e.preventDefault();
      triggerSurge();
    } else if (key === 'h') {
      setUIHidden(!uiHidden);
    } else if (key === 'f') {
      toggleFlux();
    } else if (key === 'o') {
      sim.spawnSmartOrb();
      syncPolarityUI();
    } else if (key === 'c') {
      sim.clearOrbs();
    } else if (key === '1' || key === '2' || key === '3' || key === '4') {
      setMode(Number(key) - 1);
    } else if (key === 'q') {
      setMaterial(0);
    } else if (key === 'w') {
      setMaterial(1);
    } else if (key === 'e') {
      setMaterial(2);
    } else if (key === 'r') {
      setMaterial(3);
    }
  });

  syncPolarityUI();

  return {
    syncPolarityUI,
    setMode,
    setMaterial,
    toggleFlux,
    triggerSurge,
    setUIHidden
  };
}
