// Shared simulation state + per-frame physics easing for FERROFLUID SCULPTOR.

export const MAX_ORBS = 8;

export const state = {
  // field modes: 0 Rosensweig Crown, 1 Spiral Vortex, 2 Crystalline Lattice, 3 Zero-G
  mode: 0,
  prevMode: 0,
  modeTrans: 1,          // 0..1 crossfade progress
  modeTransDur: 0.7,

  // materials: 0 Obsidian Mercury, 1 Iridescent Bismuth, 2 Molten Gold, 3 Plasma Cobalt
  mat: 0,
  prevMat: 0,
  matTrans: 1,
  matTransDur: 0.45,

  // sliders
  field: 1.0,
  sharp: 0.72,
  pulse: 1.0,

  // eased slider values fed to the shader
  fieldE: 1.0,
  sharpE: 0.72,
  pulseE: 1.0,

  // EM surge envelope
  surge: 0,
  surgeT: 0,

  // flux line overlay
  flux: true,
  fluxE: 1,

  // pointer / attractor probe
  pointer: { x: 0, y: 0, inside: false, down: false },
  probe: { x: 0, y: 1.02, z: 0, on: 0 },

  // camera orbit
  cam: {
    yaw: 0.62,
    pitch: 0.42,
    dist: 5.6,
    yawV: 0,
    pitchV: 0,
    distTarget: 5.6,
    target: [0, 0.86, 0],
  },

  // magnetic orbs: {x,y,z, pol, phase, radius, speed, height, born}
  orbs: [],
  orbUniform: new Float32Array(MAX_ORBS * 4),

  // smoothed dipole anchor for flux lines
  dipole: { x: 0, y: 1.02, z: 0 },

  time: 0,
  dragging: false,
};

const ease = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export function setMode(m) {
  if (m === state.mode) return;
  state.prevMode = state.mode;
  state.mode = m;
  state.modeTrans = 0;
}

export function setMaterial(m) {
  if (m === state.mat) return;
  state.prevMat = state.mat;
  state.mat = m;
  state.matTrans = 0;
}

export function triggerSurge() {
  state.surge = 1;
  state.surgeT = 0;
}

export function spawnOrb(x, z, pol) {
  if (state.orbs.length >= MAX_ORBS) state.orbs.shift();
  const a = Math.atan2(z, x) + (Math.random() - 0.5) * 0.8;
  state.orbs.push({
    x, y: 0, z,
    pol,
    phase: Math.random() * Math.PI * 2,
    radius: Math.min(1.35, Math.hypot(x, z) * (0.85 + Math.random() * 0.3) + 0.15),
    speed: (0.25 + Math.random() * 0.4) * (Math.random() < 0.5 ? -1 : 1),
    height: 1.28 + Math.random() * 0.5,
    born: state.time,
  });
}

export function clearOrbs() {
  state.orbs.length = 0;
}

// Called once per frame with delta seconds.
export function updateState(dt) {
  state.time += dt;

  // slider easing
  state.fieldE = ease(state.fieldE, state.field, 8, dt);
  state.sharpE = ease(state.sharpE, state.sharp, 8, dt);
  state.pulseE = ease(state.pulseE, state.pulse, 8, dt);

  // mode / material crossfades
  if (state.modeTrans < 1) {
    state.modeTrans = Math.min(1, state.modeTrans + dt / state.modeTransDur);
  }
  if (state.matTrans < 1) {
    state.matTrans = Math.min(1, state.matTrans + dt / state.matTransDur);
  }

  // surge envelope: fast attack, slow decay
  if (state.surge > 0) {
    state.surge = Math.max(0, state.surge - dt * 0.55);
    state.surgeT += dt;
  }

  // flux overlay easing
  state.fluxE = ease(state.fluxE, state.flux ? 1 : 0, 6, dt);

  // probe follows pointer target (set by main.js raycast) with smoothing
  const p = state.probeTarget || { x: 0, y: 1.02, z: 0, on: 0 };
  state.probe.x = ease(state.probe.x, p.x, 10, dt);
  state.probe.y = ease(state.probe.y, p.y, 10, dt);
  state.probe.z = ease(state.probe.z, p.z, 10, dt);
  state.probe.on = ease(state.probe.on, p.on, 8, dt);

  // dipole anchor for flux lines: probe when active, else dish centre
  const anchorOn = state.probe.on;
  state.dipole.x = ease(state.dipole.x, state.probe.x * anchorOn, 5, dt);
  state.dipole.y = ease(state.dipole.y, 0.78 + (state.probe.y - 0.78) * anchorOn, 5, dt);
  state.dipole.z = ease(state.dipole.z, state.probe.z * anchorOn, 5, dt);

  // orb orbital motion
  for (const o of state.orbs) {
    o.phase += o.speed * dt;
    const r = o.radius + Math.sin(state.time * 0.7 + o.phase * 2.0) * 0.06;
    o.x = Math.cos(o.phase) * r;
    o.z = Math.sin(o.phase) * r;
    o.y = o.height + Math.sin(state.time * 1.3 + o.phase) * 0.07;
  }

  // pack orb uniforms: xyz + polarity
  const u = state.orbUniform;
  for (let i = 0; i < MAX_ORBS; i++) {
    const o = state.orbs[i];
    if (o) {
      u[i * 4] = o.x;
      u[i * 4 + 1] = o.y;
      u[i * 4 + 2] = o.z;
      u[i * 4 + 3] = o.pol;
    } else {
      u[i * 4] = 0;
      u[i * 4 + 1] = -50; // park far away
      u[i * 4 + 2] = 0;
      u[i * 4 + 3] = 0;
    }
  }

  // camera inertia
  const c = state.cam;
  c.yaw += c.yawV * dt;
  c.pitch += c.pitchV * dt;
  const damp = Math.exp(-3.2 * dt);
  c.yawV *= damp;
  c.pitchV *= damp;
  c.dist = ease(c.dist, c.distTarget, 7, dt);
  c.pitch = Math.min(1.32, Math.max(0.06, c.pitch));
}