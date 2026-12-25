import { FerrofluidScene, MODES, MATERIALS } from "./scene.js";
import { Renderer } from "./renderer.js";

const canvas = document.getElementById("stage");
const modeGrid = document.getElementById("mode-grid");
const materialGrid = document.getElementById("material-grid");
const modeReadout = document.getElementById("mode-readout");
const materialReadout = document.getElementById("material-readout");
const fieldStrength = document.getElementById("field-strength");
const sharpness = document.getElementById("sharpness");
const pulseSpeed = document.getElementById("pulse-speed");
const surgeButton = document.getElementById("surge");
const spawnButton = document.getElementById("spawn-orb");
const clearButton = document.getElementById("clear-orbs");
const fluxButton = document.getElementById("toggle-flux");
const hideButton = document.getElementById("hide-ui");
const restoreButton = document.getElementById("restore-ui");
const dock = document.getElementById("dock");
const dockToggle = document.getElementById("dock-toggle");
const hint = document.getElementById("hint");
const errorPanel = document.getElementById("error-panel");
const errorMessage = document.getElementById("error-message");

let scene = null;
let renderer = null;
let modeButtons = [];
let materialButtons = [];
let uiHidden = false;
let hintTimer = 0;
let resizeTimer = 0;
let lastTime = performance.now();
let firstFrame = true;

const drag = {
  active: false,
  mode: "orbit",
  startX: 0,
  startY: 0,
  lastX: 0,
  lastY: 0,
  moved: 0,
  pointerId: -1
};

function buildUI() {
  modeGrid.innerHTML = "";
  materialGrid.innerHTML = "";
  modeButtons = [];
  materialButtons = [];

  MODES.forEach((mode, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mode-btn";
    button.dataset.index = String(index);
    button.innerHTML = `<span class="mode-index">0${index + 1}</span><span class="mode-name">${mode.name}</span>`;
    modeGrid.appendChild(button);
    modeButtons.push(button);
  });

  MATERIALS.forEach((material, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "material-btn";
    button.dataset.index = String(index);
    button.innerHTML = `<span class="swatch" style="background:${material.swatch}"></span><span class="material-name">${material.name}</span>`;
    materialGrid.appendChild(button);
    materialButtons.push(button);
  });
}

function updateSliderFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const percent = ((value - min) / (max - min)) * 100;
  input.style.setProperty("--fill", `${percent}%`);
}

function syncModeUI() {
  if (!scene) return;
  modeButtons.forEach((button, index) => {
    button.classList.toggle("active", index === scene.mode);
  });
  modeReadout.textContent = MODES[scene.mode].short;
}

function syncMaterialUI() {
  if (!scene) return;
  materialButtons.forEach((button, index) => {
    button.classList.toggle("active", index === scene.material);
  });
  materialReadout.textContent = MATERIALS[scene.material].short;
}

function syncFluxUI() {
  if (!scene) return;
  fluxButton.classList.toggle("active", scene.flux);
  fluxButton.setAttribute("aria-pressed", String(scene.flux));
}

function syncAllUI() {
  if (!scene) return;
  fieldStrength.value = String(scene.fieldStrength);
  sharpness.value = String(scene.sharpness);
  pulseSpeed.value = String(scene.pulseSpeed);
  updateSliderFill(fieldStrength);
  updateSliderFill(sharpness);
  updateSliderFill(pulseSpeed);
  syncModeUI();
  syncMaterialUI();
  syncFluxUI();
}

function pulseButton(button) {
  button.classList.remove("pulse");
  void button.offsetWidth;
  button.classList.add("pulse");
  window.setTimeout(() => button.classList.remove("pulse"), 560);
}

function setUIHidden(hidden) {
  uiHidden = hidden;
  document.body.classList.toggle("ui-hidden", hidden);
  restoreButton.hidden = !hidden;
  hideButton.setAttribute("aria-pressed", String(hidden));
}

function hideHint() {
  hint.classList.add("faded");
  window.clearTimeout(hintTimer);
}

function toggleFlux() {
  if (!scene) return;
  scene.toggleFlux();
  syncFluxUI();
  pulseButton(fluxButton);
}

function bindUI() {
  modeButtons.forEach((button, index) => {
    button.addEventListener("click", () => {
      if (!scene) return;
      scene.setMode(index);
      syncModeUI();
      hideHint();
    });
  });

  materialButtons.forEach((button, index) => {
    button.addEventListener("click", () => {
      if (!scene) return;
      scene.setMaterial(index);
      syncMaterialUI();
      hideHint();
    });
  });

  fieldStrength.addEventListener("input", () => {
    if (!scene) return;
    scene.setFieldStrength(fieldStrength.value);
    updateSliderFill(fieldStrength);
  });

  sharpness.addEventListener("input", () => {
    if (!scene) return;
    scene.setSharpness(sharpness.value);
    updateSliderFill(sharpness);
  });

  pulseSpeed.addEventListener("input", () => {
    if (!scene) return;
    scene.setPulseSpeed(pulseSpeed.value);
    updateSliderFill(pulseSpeed);
  });

  surgeButton.addEventListener("click", () => {
    if (!scene) return;
    scene.triggerSurge();
    pulseButton(surgeButton);
    hideHint();
  });

  spawnButton.addEventListener("click", () => {
    if (!scene) return;
    scene.spawnOrbRandom();
    pulseButton(spawnButton);
    hideHint();
  });

  clearButton.addEventListener("click", () => {
    if (!scene) return;
    scene.clearOrbs();
    pulseButton(clearButton);
  });

  fluxButton.addEventListener("click", toggleFlux);

  hideButton.addEventListener("click", () => setUIHidden(true));
  restoreButton.addEventListener("click", () => setUIHidden(false));

  dockToggle.addEventListener("click", () => {
    const collapsed = dock.classList.toggle("collapsed");
    dockToggle.setAttribute("aria-expanded", String(!collapsed));
  });
}

function getNdc(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
    y: 1 - ((event.clientY - rect.top) / rect.height) * 2
  };
}

function resetDrag() {
  drag.active = false;
  drag.pointerId = -1;
  canvas.classList.remove("dragging", "orbiting");
}

function bindCanvasEvents() {
  canvas.addEventListener("pointermove", (event) => {
    if (!scene) return;
    const ndc = getNdc(event);
    scene.setPointerFromNdc(ndc.x, ndc.y);

    if (!drag.active) return;

    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);

    if (drag.mode === "orbit") {
      scene.orbit(dx, dy);
      canvas.classList.add("orbiting");
    } else if (drag.mode === "attract" && !scene.isOverDish(ndc.x, ndc.y)) {
      drag.mode = "orbit";
      scene.orbit(dx, dy);
      canvas.classList.add("orbiting");
    }
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (!scene || event.button !== 0) return;
    const ndc = getNdc(event);
    const overDish = scene.isOverDish(ndc.x, ndc.y);

    drag.active = true;
    drag.mode = overDish ? "attract" : "orbit";
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.moved = 0;
    drag.pointerId = event.pointerId;

    canvas.classList.add("dragging");
    if (!overDish) canvas.classList.add("orbiting");

    scene.setPointerFromNdc(ndc.x, ndc.y);
    hideHint();

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; dragging still works without it.
    }

    event.preventDefault();
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!scene || !drag.active) return;
    const ndc = getNdc(event);

    if (
      drag.mode === "attract" &&
      drag.moved < 7 &&
      scene.isOverDish(ndc.x, ndc.y)
    ) {
      scene.spawnOrbAtPointer();
      pulseButton(spawnButton);
    }

    try {
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore capture release failures.
    }

    resetDrag();
    event.preventDefault();
  });

  canvas.addEventListener("pointercancel", () => {
    resetDrag();
  });

  canvas.addEventListener("pointerleave", () => {
    if (!scene || drag.active) return;
    scene.clearPointer();
    canvas.classList.remove("orbiting");
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      if (!scene) return;
      event.preventDefault();
      scene.zoom(event.deltaY);
      hideHint();
    },
    { passive: false }
  );

  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    showError(new Error("The WebGL context was lost. Reload the studio to recalibrate the field."));
  });
}

function bindKeyboard() {
  window.addEventListener("keydown", (event) => {
    if (!scene) return;
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === "h") {
      event.preventDefault();
      setUIHidden(!uiHidden);
    } else if (key === "f") {
      event.preventDefault();
      toggleFlux();
    } else if (event.key === " ") {
      event.preventDefault();
      scene.triggerSurge();
      pulseButton(surgeButton);
    } else if (key >= "1" && key <= "4") {
      event.preventDefault();
      scene.setMode(Number(key) - 1);
      syncModeUI();
    }
  });
}

function bindResize() {
  const handleResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!renderer || !scene) return;
      try {
        const aspect = renderer.resize();
        scene.setAspect(aspect);
      } catch (error) {
        showError(error);
      }
    }, 80);
  };

  window.addEventListener("resize", handleResize);
  window.addEventListener("orientationchange", handleResize);
}

function showError(error) {
  console.error(error);
  if (errorMessage) {
    errorMessage.textContent = error && error.message ? error.message : String(error);
  }
  if (errorPanel) {
    errorPanel.hidden = false;
  }
  document.body.classList.add("ready");
}

function loop(now) {
  const dt = Math.min(0.05, Math.max(0.0001, (now - lastTime) / 1000));
  lastTime = now;

  try {
    scene.update(dt);
    renderer.render(scene);

    if (firstFrame) {
      firstFrame = false;
      document.body.classList.add("ready");
    }
  } catch (error) {
    showError(error);
    return;
  }

  requestAnimationFrame(loop);
}

function init() {
  buildUI();

  try {
    scene = new FerrofluidScene();
    renderer = new Renderer(canvas);
    const aspect = renderer.resize();
    scene.setAspect(aspect);

    bindUI();
    bindCanvasEvents();
    bindKeyboard();
    bindResize();
    syncAllUI();

    document.addEventListener("visibilitychange", () => {
      lastTime = performance.now();
    });

    hintTimer = window.setTimeout(hideHint, 12000);
    requestAnimationFrame(loop);
  } catch (error) {
    showError(error);
  }
}

init();
