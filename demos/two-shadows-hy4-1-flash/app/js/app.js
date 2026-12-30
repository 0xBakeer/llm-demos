import { sanitizeWord, validateAlphabet, ROWS } from './alphabet.js';
import {
  CELL, CENTER, Y_CENTER, buildSceneData, buildOccupancy, extractMesh,
  buildOBJ, rotationMatrix,
} from './geometry.js';
import {
  parseOBJ, prepareTriangles, trianglesFromMesh, rasterizeProjections,
  verifyPair, runProof,
} from './proof.js';
import { GalleryRenderer, computeCamera } from './renderer.js';

const $ = (id) => document.getElementById(id);
const el = {
  canvas: $('gallery'),
  leftInput: $('leftInput'),
  rightInput: $('rightInput'),
  leftAccepted: $('leftAccepted'),
  rightAccepted: $('rightAccepted'),
  leftDot: $('leftDot'),
  rightDot: $('rightDot'),
  alignBtn: $('alignBtn'),
  angleSlider: $('angleSlider'),
  angleOut: $('angleOut'),
  angleBadge: $('angleBadge'),
  leftLightBtn: $('leftLightBtn'),
  rightLightBtn: $('rightLightBtn'),
  layerSlider: $('layerSlider'),
  layerOut: $('layerOut'),
  layerCard: $('layerCard'),
  layerTitle: $('layerTitle'),
  layerCount: $('layerCount'),
  layerCanvas: $('layerCanvas'),
  verifyBtn: $('verifyBtn'),
  objBtn: $('objBtn'),
  status: $('status'),
  verifyPanel: $('verifyPanel'),
  verifyResult: $('verifyResult'),
  closeVerifyBtn: $('closeVerifyBtn'),
};

const state = {
  leftWord: 'CODE',
  rightWord: 'ART',
  angle: 0,
  leftOn: true,
  rightOn: true,
  layer: 0,
  scene: null,
  mesh: null,
  alphabetOK: validateAlphabet(),
};

let renderer = null;
let pendingFrame = false;
let note = '';

function wrapAngle(a) {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

function setStatus(text) {
  note = text || '';
  if (note) {
    el.status.textContent = note;
  } else {
    el.status.textContent =
      'Drag to rotate · double-click or Align for a single-tap reset · 1–6 uppercase letters per wall';
  }
}

function requestRender() {
  if (pendingFrame) return;
  pendingFrame = true;
  requestAnimationFrame(() => {
    pendingFrame = false;
    render();
  });
}

function render() {
  if (!renderer || !state.scene || !state.mesh) return;
  const aspect = el.canvas.clientWidth / Math.max(1, el.canvas.clientHeight);
  const cam = computeCamera(aspect, state.scene);
  if (!cam) return;
  renderer.render({
    model: rotationMatrix(state.angle),
    vp: cam.vp,
    eye: cam.eye,
    leftOn: state.leftOn,
    rightOn: state.rightOn,
  });
}

function updateAngleUI() {
  const shown = Math.round(state.angle);
  el.angleSlider.value = String(shown);
  const text = `${shown > 0 ? '+' : ''}${shown}°`;
  el.angleOut.textContent = text;
  el.angleBadge.textContent = text;
}

function updateLightUI() {
  el.leftLightBtn.classList.toggle('on', state.leftOn);
  el.rightLightBtn.classList.toggle('on', state.rightOn);
  el.leftLightBtn.setAttribute('aria-pressed', String(state.leftOn));
  el.rightLightBtn.setAttribute('aria-pressed', String(state.rightOn));
  el.leftDot.classList.toggle('on', state.leftOn);
  el.rightDot.classList.toggle('on', state.rightOn);
}

function updateLayerUI() {
  el.layerSlider.value = String(state.layer);
  el.layerOut.textContent = state.layer === 0 ? 'All' : `${state.layer} / 7`;
  el.layerCard.hidden = state.layer === 0;
  if (state.layer !== 0) drawLayerCard();
}

function drawLayerCard() {
  const canvas = el.layerCanvas;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ebe1d2';
  ctx.fillRect(0, 0, W, H);

  const { left, right } = state.scene;
  const rows = left.length;
  const colsL = left[0].length;
  const colsR = right[0].length;
  const r = state.layer - 1;
  const occ = buildOccupancy(state.scene, state.layer);
  const cell = Math.min(142 / colsR, 142 / colsL);
  const gw = colsR * cell;
  const gh = colsL * cell;
  const ox = Math.round((W - gw) / 2) + 6;
  const oy = 22;

  el.layerTitle.textContent = `Layer ${state.layer} of ${rows}`;
  el.layerCount.textContent = `${state.mesh.voxelCount} voxels`;

  // Grid: horizontal = x (right wall row), vertical = z (left wall row, first letter at top)
  for (let iz = 0; iz < colsL; iz++) {
    for (let ix = 0; ix < colsR; ix++) {
      const x = ox + ix * cell;
      const y = oy + iz * cell;
      ctx.fillStyle = occ[r][ix][iz] ? '#342d26' : '#f6efe4';
      ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
      ctx.strokeStyle = '#ddd0be';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x + 0.25, y + 0.25, cell - 0.5, cell - 0.5);
    }
  }
  // Ink ticks from each target row.
  ctx.fillStyle = '#9b6b3a';
  for (let iz = 0; iz < colsL; iz++) {
    if (left[r][colsL - 1 - iz]) ctx.fillRect(ox - 8, oy + iz * cell + 1, 5, Math.max(2, cell - 2));
  }
  for (let ix = 0; ix < colsR; ix++) {
    if (right[r][ix]) ctx.fillRect(ox + ix * cell + 1, oy + gh + 5, Math.max(2, cell - 2), 5);
  }
  ctx.fillStyle = '#6e6254';
  ctx.font = '9px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('left row', 4, 12);
  ctx.fillText('right row →', ox + gw - 56, oy + gh + 22);
}

function rebuild() {
  const left = sanitizeWord(el.leftInput.value);
  const right = sanitizeWord(el.rightInput.value);
  el.leftAccepted.textContent = left || '—';
  el.rightAccepted.textContent = right || '—';
  el.leftAccepted.classList.toggle('empty', !left);
  el.rightAccepted.classList.toggle('empty', !right);

  if (!left || !right) {
    setStatus('Type 1–6 letters A–Z for each wall; showing the last complete pair.');
    return;
  }

  const rawL = el.leftInput.value.toUpperCase();
  const rawR = el.rightInput.value.toUpperCase();
  if (rawL !== left || rawR !== right) {
    setStatus(`Accepted ${left} / ${right} (uppercase A–Z, at most 6 letters per side).`);
  } else {
    setStatus('');
  }

  state.leftWord = left;
  state.rightWord = right;
  state.scene = buildSceneData(left, right);
  state.mesh = extractMesh(state.scene, state.layer);
  renderer.setMesh(state.mesh);
  updateLayerUI();
  requestRender();
}

function setAngle(deg) {
  state.angle = wrapAngle(deg);
  updateAngleUI();
  requestRender();
}

function align() {
  setAngle(0);
}

function setLight(side, on) {
  if (side === 'left') state.leftOn = Boolean(on);
  else if (side === 'right') state.rightOn = Boolean(on);
  updateLightUI();
  requestRender();
}

function setLayer(n) {
  const clamped = Math.max(0, Math.min(ROWS, Math.round(n)));
  state.layer = clamped;
  state.mesh = extractMesh(state.scene, clamped);
  renderer.setMesh(state.mesh);
  updateLayerUI();
  requestRender();
}

function downloadOBJ() {
  const mesh = extractMesh(state.scene, 0);
  const obj = buildOBJ(mesh, state.leftWord, state.rightWord);
  const blob = new Blob([obj], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `two-shadows-${state.leftWord}-${state.rightWord}.obj`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function renderVerification() {
  const current = verifyPair(state.leftWord, state.rightWord);
  const all = runProof();
  const pass = all.pass && current.pass;
  const rows = [current, ...all.pairs.filter((p) => p.pair !== current.pair)];

  const body = rows.map((p) => {
    const ok = p.pass;
    return `<tr>
      <td>${p.pair}</td>
      <td class="${p.aligned.totalMissing === 0 ? 'ok' : 'warn'}">${p.aligned.totalMissing}</td>
      <td class="${p.aligned.totalExtra === 0 ? 'ok' : 'warn'}">${p.aligned.totalExtra}</td>
      <td>${p.turned.totalMissing}</td>
      <td>${p.turned.totalExtra}</td>
      <td class="${p.restored.totalMissing === 0 && p.restored.totalExtra === 0 ? 'ok' : 'warn'}">${p.restored.totalMissing} / ${p.restored.totalExtra}</td>
      <td class="${ok ? 'ok' : 'warn'}">${ok ? 'PASS' : 'FAIL'}</td>
    </tr>`;
  }).join('');

  el.verifyResult.innerHTML = `
    <p class="verify-summary ${pass ? 'pass' : 'fail'}">
      ${pass ? 'PASS' : 'FAIL'} · ${all.lettersChecked}/26 letters have ink on every row (${all.alphabetOK ? 'feasible' : 'broken'});
      0° aligned exact, 37° distorted, reset exact.
    </p>
    <table class="verify-table">
      <thead><tr>
        <th>Words</th><th>0° miss</th><th>0° extra</th><th>37° miss</th>
        <th>37° extra</th><th>Reset miss/extra</th><th>Result</th>
      </tr></thead>
      <tbody>${body}</tbody>
    </table>
    <p class="verify-extra">OBJ parsed back: ${current.objVertices} vertices, ${current.objFaces} faces,
      ${current.triangles} triangles. Left wall = +x rays, right wall = +z rays.</p>
  `;
}

function openVerify() {
  renderVerification();
  el.verifyPanel.hidden = false;
  el.closeVerifyBtn.focus();
}

// --- Input wiring ---

el.leftInput.addEventListener('input', rebuild);
el.rightInput.addEventListener('input', rebuild);
el.alignBtn.addEventListener('click', align);
el.angleSlider.addEventListener('input', (e) => setAngle(Number(e.target.value)));
el.leftLightBtn.addEventListener('click', () => setLight('left', !state.leftOn));
el.rightLightBtn.addEventListener('click', () => setLight('right', !state.rightOn));
el.layerSlider.addEventListener('input', (e) => setLayer(Number(e.target.value)));
el.objBtn.addEventListener('click', downloadOBJ);
el.verifyBtn.addEventListener('click', openVerify);
el.closeVerifyBtn.addEventListener('click', () => {
  el.verifyPanel.hidden = true;
  el.verifyBtn.focus();
});

// Pointer drag rotates around the vertical axis; tap/double-click can align.
let drag = null;
let lastTap = 0;
el.canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  drag = { id: e.pointerId, startX: e.clientX, startAngle: state.angle, moved: 0 };
  el.canvas.setPointerCapture(e.pointerId);
  el.canvas.classList.add('dragging');
});
el.canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.startX;
  drag.moved = Math.max(drag.moved, Math.abs(dx));
  if (drag.moved > 2) setAngle(drag.startAngle + dx * 0.45);
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const wasTap = drag.moved < 6;
  drag = null;
  el.canvas.classList.remove('dragging');
  if (wasTap) {
    const now = performance.now();
    if (e.detail >= 2 || now - lastTap < 340) {
      align();
      lastTap = 0;
    } else {
      lastTap = now;
    }
  }
}
el.canvas.addEventListener('pointerup', endDrag);
el.canvas.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el.verifyPanel.hidden) {
    el.verifyPanel.hidden = true;
    el.verifyBtn.focus();
    return;
  }
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const step = e.shiftKey ? 15 : 5;
  switch (e.key) {
    case 'ArrowLeft': setAngle(state.angle - step); e.preventDefault(); break;
    case 'ArrowRight': setAngle(state.angle + step); e.preventDefault(); break;
    case '0': case 'r': case 'R': align(); break;
    case '1': setLight('left', !state.leftOn); break;
    case '2': setLight('right', !state.rightOn); break;
    case '[': setLayer(state.layer - 1); break;
    case ']': setLayer(state.layer + 1); break;
    case 'v': case 'V': openVerify(); break;
    default: break;
  }
});

window.addEventListener('resize', requestRender);

// --- Boot ---

try {
  renderer = new GalleryRenderer(el.canvas);
  rebuild();
} catch (err) {
  console.error(err);
  setStatus('WebGL2 could not start on this device: ' + err.message);
}

// Inspection and verification API (all local, deterministic).
window.TwoShadows = {
  setWords(left, right) {
    el.leftInput.value = left;
    el.rightInput.value = right;
    rebuild();
    return this.getWords();
  },
  getWords() {
    return {
      left: state.leftWord,
      right: state.rightWord,
      acceptedLeft: el.leftAccepted.textContent,
      acceptedRight: el.rightAccepted.textContent,
      alphabetOK: state.alphabetOK,
    };
  },
  setAngle,
  getAngle: () => state.angle,
  align,
  setLight,
  getLights: () => ({ left: state.leftOn, right: state.rightOn }),
  setLayer,
  getLayer: () => state.layer,
  getScene: () => state.scene,
  getMesh() {
    return extractMesh(state.scene, 0);
  },
  getOBJ() {
    return buildOBJ(extractMesh(state.scene, 0), state.leftWord, state.rightWord);
  },
  rasterizeCurrent(angleDeg = state.angle, layer = state.layer) {
    const mesh = extractMesh(state.scene, layer);
    const prepared = prepareTriangles(trianglesFromMesh(mesh));
    return rasterizeProjections(prepared, state.scene, angleDeg);
  },
  rasterizeOBJ(obj, leftWord, rightWord, angleDeg = 0) {
    const scene = buildSceneData(leftWord, rightWord);
    return rasterizeProjections(prepareTriangles(parseOBJ(obj)), scene, angleDeg);
  },
  verifyPair,
  runProof,
  constants: { CELL, CENTER, Y_CENTER, ROWS },
};
