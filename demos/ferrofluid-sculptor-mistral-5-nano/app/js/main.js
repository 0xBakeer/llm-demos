// FERROFLUID SCULPTOR — bootstrap, GL resources, state, render loop.
import { VS_FULLSCREEN, FS_SCENE, FS_BRIGHT, FS_BLUR, FS_COMPOSITE } from './shaders.js';
import { attachInput } from './input.js';
import { initUI } from './ui.js';

const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl2', {
  antialias: false, alpha: false, depth: false, stencil: false,
  powerPreference: 'high-performance',
});
if (!gl) {
  document.body.innerHTML =
    '<div style="color:#dbe4f0;font:14px system-ui;padding:40px">WebGL2 is required to run Ferrofluid Sculptor.</div>';
  throw new Error('WebGL2 unavailable');
}
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

const floatOK = !!gl.getExtension('EXT_color_buffer_float');

// ---------------- shared state ----------------

const state = {
  time: 0,
  mode: 0,            // 0 crown, 1 vortex, 2 lattice, 3 zero-G
  material: 0,        // 0 obsidian, 1 bismuth, 2 gold, 3 cobalt
  field: 1.0,
  sharp: 0.6,
  speed: 1.0,
  flux: false,
  surgeT: -100,
  lev: 0,
  orbs: [],           // {bx, bz, y, phase, ang, pol, pos:[x,y,z]}
  orbPolarity: 1,
  pointer: { onDish: false, target: [0, 0.34, 0] },
  attractor: [0, 0.34, 0],
  attract: 0,
  camera: {
    theta: 0.55, phi: 0.45, dist: 3.4,
    targetTheta: 0.55, targetPhi: 0.45, targetDist: 3.4,
    target: [0, 0.28, 0],
  },
  lastInteraction: performance.now(),
};

const FOV_TAN = Math.tan((50 * Math.PI / 180) / 2);

// ---------------- tiny vec3 helpers ----------------

const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a, b) => [
  a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0],
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0]/l, a[1]/l, a[2]/l];
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function cameraBasis(cam) {
  const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
  const eye = [
    cam.target[0] + cam.dist * cp * Math.sin(cam.theta),
    cam.target[1] + cam.dist * sp,
    cam.target[2] + cam.dist * cp * Math.cos(cam.theta),
  ];
  const fwd = norm(sub(cam.target, eye));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  return { eye, fwd, right, up };
}

// ---------------- actions (wired to UI + input) ----------------

const actions = {
  surge() { state.surgeT = state.time; },
  spawnOrb(x, z) {
    if (x === undefined) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.5;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }
    if (state.orbs.length >= 8) state.orbs.shift();
    state.orbPolarity = -state.orbPolarity;
    state.orbs.push({
      bx: x, bz: z,
      y: 0.55 + Math.random() * 0.25,
      phase: Math.random() * Math.PI * 2,
      ang: Math.random() * Math.PI * 2,
      pol: state.orbPolarity,
      pos: [x, 0.6, z],
    });
  },
  clearOrbs() { state.orbs.length = 0; },
};

attachInput(canvas, state, actions, cameraBasis, FOV_TAN, clamp);
initUI(state, actions);

// ---------------- GL resources ----------------

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('Shader compile error:', gl.getShaderInfoLog(sh));
    throw new Error('Shader compile failed');
  }
  return sh;
}

function makeProgram(vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(p));
    throw new Error('Program link failed');
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

const progScene = makeProgram(VS_FULLSCREEN, FS_SCENE);
const progBright = makeProgram(VS_FULLSCREEN, FS_BRIGHT);
const progBlur = makeProgram(VS_FULLSCREEN, FS_BLUR);
const progComposite = makeProgram(VS_FULLSCREEN, FS_COMPOSITE);

// fullscreen triangle
const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
const vbo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

function createTarget(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (floatOK) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) console.error('Framebuffer incomplete', w, h);
  return { tex, fbo, w, h };
}

function deleteTarget(t) {
  if (!t) return;
  gl.deleteTexture(t.tex);
  gl.deleteFramebuffer(t.fbo);
}

let sceneRT = null, bloomA = null, bloomB = null;
let W = 0, H = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  let h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  const maxPix = 2300000;
  if (w * h > maxPix) {
    const s = Math.sqrt(maxPix / (w * h));
    w = Math.max(1, Math.floor(w * s));
    h = Math.max(1, Math.floor(h * s));
  }
  if (w === W && h === H) return;
  W = w; H = h;
  canvas.width = w;
  canvas.height = h;
  deleteTarget(sceneRT); deleteTarget(bloomA); deleteTarget(bloomB);
  sceneRT = createTarget(w, h);
  bloomA = createTarget(Math.max(1, w >> 1), Math.max(1, h >> 1));
  bloomB = createTarget(Math.max(1, w >> 1), Math.max(1, h >> 1));
}
window.addEventListener('resize', resize);
resize();

// ---------------- per-frame simulation ----------------

const orbPosFlat = new Float32Array(8 * 3);
const orbPolFlat = new Float32Array(8);

function updateSim(dt) {
  state.time += dt;
  const t = state.time;
  const cam = state.camera;

  // damped camera
  const k = 1 - Math.exp(-dt * 6);
  cam.theta += (cam.targetTheta - cam.theta) * k;
  cam.phi += (cam.targetPhi - cam.phi) * k;
  cam.dist += (cam.targetDist - cam.dist) * k;

  // gentle idle drift so the sculpture is always alive
  if (performance.now() - state.lastInteraction > 8000) {
    cam.targetTheta += dt * 0.05;
  }

  // attractor probe damping
  const ka = 1 - Math.exp(-dt * 10);
  const tgt = state.pointer.onDish ? state.pointer.target : state.attractor;
  state.attractor[0] += (tgt[0] - state.attractor[0]) * ka;
  state.attractor[1] += (tgt[1] - state.attractor[1]) * ka;
  state.attractor[2] += (tgt[2] - state.attractor[2]) * ka;
  const kAt = 1 - Math.exp(-dt * 8);
  state.attract += ((state.pointer.onDish ? 1 : 0) - state.attract) * kAt;

  // zero-G levitation envelope; camera target rises with the levitating mass
  const levTarget = state.mode === 3 ? 1 : 0;
  state.lev += (levTarget - state.lev) * (1 - Math.exp(-dt * 4.0));
  cam.target[1] = 0.28 + 0.30 * state.lev;

  // orb motion: slow orbit + bob
  for (let i = 0; i < state.orbs.length; i++) {
    const o = state.orbs[i];
    o.ang += dt * 0.6;
    o.pos[0] = o.bx + Math.cos(o.ang) * 0.06;
    o.pos[2] = o.bz + Math.sin(o.ang) * 0.06;
    o.pos[1] = o.y + Math.sin(t * 1.3 + o.phase) * 0.04;
    orbPosFlat[i * 3] = o.pos[0];
    orbPosFlat[i * 3 + 1] = o.pos[1];
    orbPosFlat[i * 3 + 2] = o.pos[2];
    orbPolFlat[i] = o.pol;
  }
}

// ---------------- render loop ----------------

let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  updateSim(dt);

  const cam = state.camera;
  const { eye, fwd, right, up } = cameraBasis(cam);
  const u = progScene.u;

  // pass 1: raymarched scene -> sceneRT
  gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fbo);
  gl.viewport(0, 0, W, H);
  gl.useProgram(progScene.p);
  gl.uniform2f(u.uRes, W, H);
  gl.uniform1f(u.uTime, state.time);
  gl.uniform3fv(u.uCamPos, eye);
  gl.uniform3fv(u.uCamRight, right);
  gl.uniform3fv(u.uCamUp, up);
  gl.uniform3fv(u.uCamFwd, fwd);
  gl.uniform1f(u.uTanFov, FOV_TAN);
  gl.uniform1i(u.uMode, state.mode);
  gl.uniform1i(u.uMaterial, state.material);
  gl.uniform1f(u.uField, state.field);
  gl.uniform1f(u.uSharp, state.sharp);
  gl.uniform1f(u.uSpeed, state.speed);
  gl.uniform1f(u.uLev, state.lev);
  gl.uniform1f(u.uSurgeT, state.surgeT);
  gl.uniform1f(u.uFlux, state.flux ? 1 : 0);
  gl.uniform3fv(u.uAttractor, state.attractor);
  gl.uniform1f(u.uAttract, state.attract);
  gl.uniform1i(u.uOrbCount, state.orbs.length);
  gl.uniform3fv(u.uOrbPos, orbPosFlat);
  gl.uniform1fv(u.uOrbPol, orbPolFlat);
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // pass 2: bright extract + downsample -> bloomA
  gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
  gl.viewport(0, 0, bloomA.w, bloomA.h);
  gl.useProgram(progBright.p);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
  gl.uniform1i(progBright.u.uTex, 0);
  gl.uniform2f(progBright.u.uTexel, 1 / W, 1 / H);
  gl.uniform1f(progBright.u.uThreshold, 0.85);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // pass 3: separable Gaussian blur (H: A->B, V: B->A)
  gl.useProgram(progBlur.p);
  gl.uniform1i(progBlur.u.uTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
  gl.viewport(0, 0, bloomB.w, bloomB.h);
  gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
  gl.uniform2f(progBlur.u.uDir, 1 / bloomA.w, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
  gl.viewport(0, 0, bloomA.w, bloomA.h);
  gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
  gl.uniform2f(progBlur.u.uDir, 0, 1 / bloomA.h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // pass 4: composite -> screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.useProgram(progComposite.p);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
  gl.uniform1i(progComposite.u.uScene, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
  gl.uniform1i(progComposite.u.uBloom, 1);
  gl.uniform2f(progComposite.u.uRes, W, H);
  gl.uniform1f(progComposite.u.uTime, state.time);
  gl.uniform1f(progComposite.u.uBloomStr, 0.55);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
