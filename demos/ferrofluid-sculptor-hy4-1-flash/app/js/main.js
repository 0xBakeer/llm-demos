import { Simulation } from './physics.js';
import { Renderer } from './renderer.js';
import { setupUI } from './ui.js';

const canvas = document.getElementById('stage');
const sim = new Simulation();
setupUI(canvas, sim);

const renderer = new Renderer(canvas, sim);
window.__ferrofluid = { sim, renderer };

window.addEventListener('resize', () => renderer.resize());

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  sim.update(dt);
  renderer.render(dt * 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
