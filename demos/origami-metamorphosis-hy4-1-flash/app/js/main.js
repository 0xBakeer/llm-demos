import { Builder, buildMiura, buildWaterbomb, buildSaddle, flock } from './kinematics.js';
import { Renderer } from './renderer.js';
import { createUI } from './ui.js';

const canvas = document.getElementById('stage');
const state = {
  time: 0,
  dpr: 1,
  mode: 0,
  theme: 0,
  foldPhase: 0.42,
  wind: 0.65,
  tempo: 0.60,
  autoBreathe: true,
  blueprint: false,
  flockReleased: false,
  flockBurst: 0,
  ripples: [],
  pointer: { active: false, ndc: [0, 0], world: [0, 3, 0] },
};

const renderer = new Renderer(canvas);
const builder = new Builder();
const ui = createUI(state, canvas);
const gl = renderer.gl;

let prev = performance.now();

function frame(now) {
  const dt = Math.min((now - prev) / 1000, 0.045);
  prev = now;
  state.time += dt * (0.62 + state.tempo * 0.78);
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(state.dpr);

  const cam = ui.update(dt);

  builder.clear();
  if (state.mode === 0) {
    buildMiura(builder, state);
  } else if (state.mode === 1) {
    flock.step(state, dt);
    flock.build(builder, state);
  } else if (state.mode === 2) {
    buildWaterbomb(builder, state);
  } else {
    buildSaddle(builder, state);
  }
  const geom = builder.result();

  gl.bindBuffer(gl.ARRAY_BUFFER, renderer.paperVBO);
  gl.bufferData(gl.ARRAY_BUFFER, geom.paper, gl.DYNAMIC_DRAW);

  if (geom.creaseCount > 0 && state.blueprint) {
    gl.bindBuffer(gl.ARRAY_BUFFER, renderer.creaseVBO);
    gl.bufferData(gl.ARRAY_BUFFER, geom.crease, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, renderer.creaseIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.creaseIndices, gl.DYNAMIC_DRAW);
  }

  renderer.render(state, geom, cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
