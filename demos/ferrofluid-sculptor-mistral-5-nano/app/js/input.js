// FERROFLUID SCULPTOR — pointer / wheel interaction.
// Hover + drag over the dish glides the magnetic attractor probe.
// Click (without drag) spawns a persistent magnet orb.
// Drag outside the dish orbits the camera with damping; wheel zooms.

const DISH_R = 1.0;
const PICK_PLANE_Y = 0.05;

export function attachInput(canvas, state, actions, cameraBasis, fovTan, clamp) {
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const { eye, fwd, right, up } = cameraBasis(state.camera);
    const aspect = rect.width / rect.height;
    let rd = [
      fwd[0] + right[0] * nx * aspect * fovTan + up[0] * ny * fovTan,
      fwd[1] + right[1] * nx * aspect * fovTan + up[1] * ny * fovTan,
      fwd[2] + right[2] * nx * aspect * fovTan + up[2] * ny * fovTan,
    ];
    const l = Math.hypot(rd[0], rd[1], rd[2]) || 1;
    rd = [rd[0] / l, rd[1] / l, rd[2] / l];
    if (rd[1] > -1e-3) return null; // ray parallel / upward: no pool hit
    const t = (PICK_PLANE_Y - eye[1]) / rd[1];
    if (t < 0) return null;
    const x = eye[0] + rd[0] * t;
    const z = eye[2] + rd[2] * t;
    if (Math.hypot(x, z) > DISH_R * 1.02) return null;
    return { x, z };
  }

  let drag = null;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const hit = pick(e.clientX, e.clientY);
    drag = {
      x: e.clientX, y: e.clientY,
      t: performance.now(),
      mode: hit ? 'probe' : 'orbit',
      moved: 0,
      hit,
    };
    state.lastInteraction = performance.now();
    if (hit) {
      state.pointer.onDish = true;
      state.pointer.target = [hit.x, 0.34, hit.z];
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    state.lastInteraction = performance.now();
    const hit = pick(e.clientX, e.clientY);
    state.pointer.onDish = !!hit;
    if (hit) state.pointer.target = [hit.x, 0.34, hit.z];

    if (drag && drag.mode === 'orbit') {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      state.camera.targetTheta -= dx * 0.005;
      state.camera.targetPhi = clamp(state.camera.targetPhi + dy * 0.005, 0.08, 1.35);
      drag.x = e.clientX;
      drag.y = e.clientY;
    } else if (drag) {
      drag.moved = Math.max(drag.moved,
        Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (drag && drag.mode === 'probe' && drag.moved < 6 &&
        performance.now() - drag.t < 500) {
      const hit = pick(e.clientX, e.clientY) || drag.hit;
      if (hit) actions.spawnOrb(hit.x, hit.z);
    }
    drag = null;
  });

  canvas.addEventListener('pointerleave', () => {
    state.pointer.onDish = false;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.camera.targetDist = clamp(
      state.camera.targetDist * Math.exp(e.deltaY * 0.001), 1.7, 6.0);
    state.lastInteraction = performance.now();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}
