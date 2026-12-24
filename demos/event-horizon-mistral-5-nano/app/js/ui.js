// ui.js — compact collapsible control dock. Pure DOM, no frameworks.
// The dock never displays FPS, frame times, or simulation telemetry.

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createUI(root, state, actions) {
  const dock = el('div');
  dock.id = 'dock';

  // ---- header
  const header = el('div', 'dock-header');
  const title = el('div', 'dock-title', 'EVENT HORIZON');
  title.appendChild(el('span', null, 'RELATIVISTIC SANDBOX'));
  const collapseBtn = el('button', 'icon-btn', '−');
  collapseBtn.title = 'Collapse';
  collapseBtn.addEventListener('click', () => {
    const collapsed = dock.classList.toggle('collapsed');
    collapseBtn.textContent = collapsed ? '+' : '−';
  });
  header.appendChild(title);
  header.appendChild(collapseBtn);
  dock.appendChild(header);

  const body = el('div', 'dock-body');

  // ---- mode
  const modeSec = el('div', 'section');
  modeSec.appendChild(el('div', 'section-label', 'Interaction Mode'));
  const modeRow = el('div', 'btn-row');
  const btnOrbit = el('button', 'btn active', 'Orbit Camera');
  const btnLaunch = el('button', 'btn', 'Slingshot Star');
  btnOrbit.addEventListener('click', () => actions.setMode('orbit'));
  btnLaunch.addEventListener('click', () => actions.setMode('launch'));
  modeRow.appendChild(btnOrbit);
  modeRow.appendChild(btnLaunch);
  modeSec.appendChild(modeRow);

  // star type picker (shown in launch mode)
  const typeRow = el('div', 'btn-row');
  typeRow.style.marginTop = '6px';
  typeRow.style.display = 'none';
  const typeButtons = {};
  for (const [key, label] of [['red','Red Giant'],['blue','Blue Supergiant'],['neutron','Neutron Star']]){
    const b = el('button', 'btn' + (state.starType === key ? ' active' : ''), label);
    b.addEventListener('click', () => actions.setStarType(key));
    typeButtons[key] = b;
    typeRow.appendChild(b);
  }
  modeSec.appendChild(typeRow);
  body.appendChild(modeSec);

  // ---- presets
  const presetSec = el('div', 'section');
  presetSec.appendChild(el('div', 'section-label', 'Cosmic Events'));
  const presetGrid = el('div', 'btn-row');
  const presets = [
    ['tde', 'Tidal Disruption'],
    ['binary', 'Binary Star Dance'],
    ['storm', 'Accretion Storm'],
    ['quiescent', 'Quiescent Gargantua'],
  ];
  for (const [key, label] of presets){
    const b = el('button', 'btn preset', label);
    b.id = 'preset-' + key;
    b.addEventListener('click', () => actions.preset(key));
    presetGrid.appendChild(b);
  }
  presetSec.appendChild(presetGrid);
  body.appendChild(presetSec);

  // ---- toggles
  const toggleSec = el('div', 'section');
  toggleSec.appendChild(el('div', 'section-label', 'Physics & Optics'));
  const toggles = [
    ['showGrid', 'Spacetime Grid', 'tg-grid'],
    ['showJets', 'Polar Jets', 'tg-jets'],
    ['doppler', 'Doppler Beaming', 'tg-doppler'],
    ['timeDilation', 'Time Dilation (0.2x)', 'tg-dilation'],
  ];
  const toggleInputs = {};
  for (const [key, label, id] of toggles){
    const row = el('label', 'toggle-row');
    row.appendChild(el('span', 'lbl', label));
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = !!state[key];
    input.addEventListener('change', () => actions.setToggle(key, input.checked));
    const sw = el('span', 'switch');
    row.appendChild(input);
    row.appendChild(sw);
    toggleSec.appendChild(row);
    toggleInputs[key] = input;
  }
  body.appendChild(toggleSec);

  // ---- sliders
  const sliderSec = el('div', 'section');
  sliderSec.appendChild(el('div', 'section-label', 'Parameters'));
  const sliders = [
    ['spin', 'Black Hole Spin', 0, 1, 0.01],
    ['lensing', 'Lensing Intensity', 0.3, 1.6, 0.01],
    ['diskTemp', 'Disk Temperature', 0.5, 1.6, 0.01],
    ['orbitSpeed', 'Orbital Speed', 0.2, 4.0, 0.05],
  ];
  const sliderInputs = {};
  for (const [key, label, min, max, step] of sliders){
    const row = el('div', 'slider-row');
    const head = el('div', 'slider-head');
    head.appendChild(el('span', null, label));
    const val = el('span', 'val');
    head.appendChild(val);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = min; input.max = max; input.step = step;
    input.value = state[key];
    const fmt = () => { val.textContent = Number(state[key]).toFixed(2); };
    fmt();
    input.addEventListener('input', () => {
      actions.setSlider(key, parseFloat(input.value));
      fmt();
    });
    row.appendChild(head);
    row.appendChild(input);
    sliderSec.appendChild(row);
    sliderInputs[key] = { input, fmt };
  }
  body.appendChild(sliderSec);

  // ---- palette
  const palSec = el('div', 'section');
  palSec.appendChild(el('div', 'section-label', 'Disk Palette'));
  const palRow = el('div', 'btn-row');
  const palButtons = [];
  [['Gargantua Gold',0],['Quasar Blue-White',1],['Crimson Singularity',2]].forEach(([label, idx]) => {
    const b = el('button', 'btn swatch' + (state.palette === idx ? ' active' : ''), label);
    b.addEventListener('click', () => actions.setPalette(idx));
    palButtons[idx] = b;
    palRow.appendChild(b);
  });
  palSec.appendChild(palRow);
  body.appendChild(palSec);

  // ---- footer
  const footer = el('div', 'dock-footer');
  footer.innerHTML = 'Drag to orbit · Scroll to zoom<br>H hides UI · 1–4 cosmic events';
  body.appendChild(footer);

  dock.appendChild(body);
  root.appendChild(dock);

  // restore pill (visible when UI hidden)
  const restore = el('button', null, 'SHOW UI');
  restore.id = 'restore-ui';
  restore.addEventListener('click', () => actions.hideUI(false));
  root.appendChild(restore);

  // launch-mode hint pill
  const hint = el('div', null, 'DRAG TO AIM · RELEASE TO SLINGSHOT');
  hint.id = 'launch-hint';
  root.appendChild(hint);

  // hide-UI button lives in the header area — small power-style button
  const hideBtn = el('button', 'icon-btn', '×');
  hideBtn.id = 'hide-ui';
  hideBtn.title = 'Hide UI (H)';
  hideBtn.style.marginLeft = '6px';
  header.insertBefore(hideBtn, collapseBtn);
  hideBtn.addEventListener('click', () => actions.hideUI(true));

  // ---- sync function called by main when state changes externally
  function sync() {
    btnOrbit.classList.toggle('active', state.mode === 'orbit');
    btnLaunch.classList.toggle('active', state.mode === 'launch');
    typeRow.style.display = state.mode === 'launch' ? 'flex' : 'none';
    for (const k of Object.keys(typeButtons)){
      typeButtons[k].classList.toggle('active', state.starType === k);
    }
    for (const [key,, ] of toggles) toggleInputs[key].checked = !!state[key];
    for (const [key] of sliders){
      sliderInputs[key].input.value = state[key];
      sliderInputs[key].fmt();
    }
    palButtons.forEach((b, i) => b.classList.toggle('active', state.palette === i));
    dock.classList.toggle('hidden', state.uiHidden);
    restore.classList.toggle('visible', state.uiHidden);
    hint.classList.toggle('visible', state.mode === 'launch' && !state.uiHidden);
  }

  return { sync };
}
