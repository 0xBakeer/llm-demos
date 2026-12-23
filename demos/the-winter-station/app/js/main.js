/** Interactive 360° Winter Station diorama. */

import {
  clamp,
  lerp,
  mat3FromMat4,
  mat4Identity,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  mat4TRS,
  mix3,
  smoothstep,
} from "./math.js";
import {
  createDynamicMesh,
  createMesh,
  createProgram,
  createTextureFromCanvas,
  createWhiteTexture,
  drawMesh,
  updateTextureFromCanvas,
  uploadDynamicMesh,
} from "./gl.js";
import { LIT_FS, LIT_VS, SKY_FS, SKY_VS, SNOW_FS, SNOW_VS } from "./shaders.js";
import {
  BASE_RADIUS,
  GROUND_Y,
  buildStaticWorld,
  buildUnitMeshes,
  clockAnchor,
  inHall,
  nameplateAnchor,
} from "./world.js";
import { WinterAudio } from "./audio.js";

const canvas = document.getElementById("gl");
const gl = canvas.getContext("webgl2", {
  antialias: true,
  alpha: false,
  preserveDrawingBuffer: true,
});

if (!gl) {
  document.body.innerHTML = "<p class='fail'>WebGL2 is required for The Winter Station.</p>";
  throw new Error("WebGL2 unavailable");
}

const lit = createProgram(gl, LIT_VS, LIT_FS);
const sky = createProgram(gl, SKY_VS, SKY_FS);
const snowProg = createProgram(gl, SNOW_VS, SNOW_FS);
const whiteTex = createWhiteTexture(gl);

function uploadPacked(packed) {
  return createMesh(gl, packed.interleaved, packed.indices);
}

const worldMesh = uploadPacked(buildStaticWorld());
const units = buildUnitMeshes();
const unitBox = uploadPacked(units.box);
const unitCyl = uploadPacked(units.cyl);
const unitSph = uploadPacked(units.sph);

function makeSkyDome() {
  const stacks = 16;
  const slices = 24;
  const verts = [];
  const idx = [];
  for (let y = 0; y <= stacks; y++) {
    const v = y / stacks;
    const phi = v * Math.PI;
    for (let x = 0; x <= slices; x++) {
      const u = x / slices;
      const th = u * Math.PI * 2;
      verts.push(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
    }
  }
  for (let y = 0; y < stacks; y++) {
    for (let x = 0; x < slices; x++) {
      const a = y * (slices + 1) + x;
      const b = a + slices + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}

const skyDome = makeSkyDome();

const clockCanvas = document.createElement("canvas");
clockCanvas.width = 512;
clockCanvas.height = 512;
const clockCtx = clockCanvas.getContext("2d");
const clockTex = createTextureFromCanvas(gl, clockCanvas);

const plateCanvas = document.createElement("canvas");
plateCanvas.width = 1024;
plateCanvas.height = 160;
const plateCtx = plateCanvas.getContext("2d");
drawNameplate(plateCtx);
const plateTex = createTextureFromCanvas(gl, plateCanvas);

function drawNameplate(ctx) {
  const w = plateCanvas.width;
  const h = plateCanvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#e2c36a");
  g.addColorStop(0.45, "#b8892e");
  g.addColorStop(1, "#8a6420");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(70, 42, 8, 0.7)";
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.fillStyle = "#3a2408";
  ctx.font = "700 72px Palatino, 'Palatino Linotype', Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("THE WINTER STATION", w / 2, h / 2 + 4);
  ctx.fillStyle = "rgba(255, 236, 180, 0.28)";
  ctx.fillText("THE WINTER STATION", w / 2, h / 2);
}

function drawClock(ctx, time) {
  const s = clockCanvas.width;
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = "#f4ead0";
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#8a6420";
  ctx.lineWidth = 18;
  ctx.stroke();
  ctx.fillStyle = "#2a1a0c";
  ctx.font = "700 54px Palatino, Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(String(n), s / 2 + Math.cos(a) * s * 0.34, s / 2 + Math.sin(a) * s * 0.34);
  }
  const now = new Date();
  const sec = now.getSeconds() + now.getMilliseconds() / 1000;
  const min = now.getMinutes() + sec / 60;
  const hr = (now.getHours() % 12) + min / 60;
  const hand = (ang, len, wid, col) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.fillRect(-wid / 2, -len, wid, len);
    ctx.restore();
  };
  hand((hr / 12) * Math.PI * 2, s * 0.22, 14, "#2a1a0c");
  hand((min / 60) * Math.PI * 2, s * 0.32, 10, "#3a2410");
  hand((sec / 60) * Math.PI * 2, s * 0.36, 4, "#9a2a1a");
  ctx.fillStyle = "#8a6420";
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 10, 0, Math.PI * 2);
  ctx.fill();
}

function makeTexturedQuad(facing) {
  const n = facing > 0 ? [0, 0, 1] : [0, 0, -1];
  const z = 0;
  const p = facing > 0
    ? [[-0.5, -0.5, z], [0.5, -0.5, z], [0.5, 0.5, z], [-0.5, 0.5, z]]
    : [[0.5, -0.5, z], [-0.5, -0.5, z], [-0.5, 0.5, z], [0.5, 0.5, z]];
  const uvs = facing > 0
    ? [[0, 0], [1, 0], [1, 1], [0, 1]]
    : [[0, 0], [1, 0], [1, 1], [0, 1]];
  const v = [];
  for (let i = 0; i < 4; i++) {
    v.push(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], 1, 1, 1, 0.15, 0.12, 0.06, uvs[i][0], uvs[i][1]);
  }
  return createMesh(gl, new Float32Array(v), new Uint16Array([0, 1, 2, 0, 2, 3]));
}

const plateQuad = makeTexturedQuad(1);
const clockQuad = makeTexturedQuad(-1);

const SNOW_COUNT = 900;
const snowPos = new Float32Array(SNOW_COUNT * 3);
const snowSize = new Float32Array(SNOW_COUNT);
const snowVel = new Float32Array(SNOW_COUNT);

function resetFlake(i, anywhere) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let tries = 0; tries < 8; tries++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (BASE_RADIUS - 0.35);
    x = Math.cos(a) * r;
    z = Math.sin(a) * r;
    y = anywhere ? GROUND_Y + Math.random() * 3.4 : 3.5 + Math.random() * 0.6;
    if (!inHall(x, y, z)) break;
  }
  if (inHall(x, y, z) || (z < -1.25 && z > -3.45 && Math.abs(x) < 2.15 && y < 2.5)) {
    z = 1.6;
    y = 2.8;
  }
  snowPos[i * 3] = x;
  snowPos[i * 3 + 1] = y;
  snowPos[i * 3 + 2] = z;
  snowSize[i] = 2.2 + Math.random() * 3.4;
  snowVel[i] = 0.28 + Math.random() * 0.38;
}

for (let i = 0; i < SNOW_COUNT; i++) resetFlake(i, true);

const snowVAO = gl.createVertexArray();
const snowVBO = gl.createBuffer();
const snowSBO = gl.createBuffer();
gl.bindVertexArray(snowVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, snowVBO);
gl.bufferData(gl.ARRAY_BUFFER, snowPos, gl.DYNAMIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, snowSBO);
gl.bufferData(gl.ARRAY_BUFFER, snowSize, gl.STATIC_DRAW);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);

const steam = [];
for (let i = 0; i < 18; i++) {
  steam.push({ x: 0, y: 0, z: 0, life: 0, max: 1 });
}

const state = {
  yaw: 0.10,
  pitch: 0.34,
  dist: 8.35,
  targetYaw: 0.10,
  targetPitch: 0.34,
  targetDist: 8.35,
  auto: true,
  playing: true,
  dragging: false,
  lastX: 0,
  lastY: 0,
  time: 0,
  preset: "front",
};

const audio = new WinterAudio();

const PRESETS = {
  front: { yaw: 0.10, pitch: 0.34, dist: 8.35 },
  side: { yaw: Math.PI * 0.5, pitch: 0.30, dist: 8.15 },
  back: { yaw: Math.PI, pitch: 0.28, dist: 7.85 },
  close: { yaw: 0.18, pitch: 0.24, dist: 5.05 },
};

function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  state.targetYaw = p.yaw;
  state.targetPitch = p.pitch;
  state.targetDist = p.dist;
  state.preset = name;
  state.auto = false;
  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-preset") === name);
  });
}

function cameraBasis() {
  const cy = Math.cos(state.yaw);
  const sy = Math.sin(state.yaw);
  const cp = Math.cos(state.pitch);
  const sp = Math.sin(state.pitch);
  const target = [0, 0.92, 0.05];
  const eye = [
    target[0] + sy * cp * state.dist,
    target[1] + sp * state.dist,
    target[2] + cy * cp * state.dist,
  ];
  return { eye, target };
}

function trainState(t) {
  const period = 16;
  const u = t % period;
  let x = -2.55;
  let speed = 0;
  let whistle = false;
  if (u < 5) {
    const k = smoothstep(0, 5, u);
    x = lerp(-2.55, 0.15, k);
    speed = 0.55;
    whistle = u < 0.4;
  } else if (u < 8) {
    x = 0.15;
    speed = 0;
  } else if (u < 13) {
    const k = smoothstep(8, 13, u);
    x = lerp(0.15, -2.55, k);
    speed = -0.55;
  } else {
    x = -2.55;
    speed = 0;
  }
  return { x, speed, whistle, z: -3.20, y: GROUND_Y + 0.16 };
}

function setLitUniforms(model, viewProj, eye, mood, spec, useTex, emiBoost) {
  const mvp = mat4Multiply(viewProj, model);
  gl.uniformMatrix4fv(lit.uniforms.uMVP, false, mvp);
  gl.uniformMatrix4fv(lit.uniforms.uModel, false, model);
  gl.uniformMatrix3fv(lit.uniforms.uNrmMat, false, mat3FromMat4(model));
  gl.uniform3fv(lit.uniforms.uCamPos, eye);
  gl.uniform3fv(lit.uniforms.uSunDir, mood.sunDir);
  gl.uniform3fv(lit.uniforms.uSunCol, mood.sunCol);
  gl.uniform3fv(lit.uniforms.uAmbCol, mood.ambCol);
  gl.uniform3fv(lit.uniforms.uFogCol, mood.fogCol);
  gl.uniform3fv(lit.uniforms.uFillDir, mood.fillDir);
  gl.uniform3fv(lit.uniforms.uFillCol, mood.fillCol);
  gl.uniform1f(lit.uniforms.uFogNear, 7.5);
  gl.uniform1f(lit.uniforms.uFogFar, 18.0);
  gl.uniform1f(lit.uniforms.uSpec, spec);
  gl.uniform1f(lit.uniforms.uUseTex, useTex);
  gl.uniform1f(lit.uniforms.uEmiBoost, emiBoost);
}

function drawLit(mesh, model, viewProj, eye, mood, spec, tex, emiBoost) {
  setLitUniforms(model, viewProj, eye, mood, spec, tex ? 1 : 0, emiBoost);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex || whiteTex);
  gl.uniform1i(lit.uniforms.uTex, 0);
  drawMesh(gl, mesh);
}

function moodFromYaw(yaw) {
  const front = Math.cos(yaw);
  const side = Math.abs(Math.sin(yaw));
  const back = Math.max(0, -front);
  const sunset = Math.max(0, front);
  const dusk = side * (1 - back * 0.35);
  const night = back;

  const zenith = mix3(
    mix3([0.42, 0.28, 0.48], [0.10, 0.16, 0.38], dusk),
    [0.02, 0.04, 0.12],
    night
  );
  const horizon = mix3(
    mix3([0.98, 0.62, 0.48], [0.28, 0.38, 0.62], dusk),
    [0.08, 0.12, 0.24],
    night
  );
  const sunCol = mix3(
    mix3([1.15, 0.62, 0.38], [0.45, 0.55, 0.85], dusk),
    [0.22, 0.28, 0.48],
    night
  );
  const ambCol = mix3(
    mix3([0.38, 0.26, 0.28], [0.16, 0.20, 0.32], dusk),
    [0.10, 0.12, 0.20],
    night
  );
  const fogCol = mix3(horizon, [0.07, 0.10, 0.18], night * 0.6);
  const sunDir = [
    lerp(0.55, -0.15, night),
    lerp(0.28, 0.55, night),
    lerp(0.72, -0.35, night + dusk * 0.3),
  ];
  const fillDir = [0.1, 0.2, -0.9];
  const fillCol = [0.55 * night + 0.08, 0.38 * night + 0.05, 0.16 * night + 0.04];
  return {
    zenith,
    horizon,
    sunCol,
    ambCol,
    fogCol,
    sunDir,
    fillDir,
    fillCol,
    night,
    aurora: night,
    emi: 0.85 + night * 0.7 + sunset * 0.15,
  };
}

function drawPersonMesh(viewProj, eye, mood, x, y, z, yaw, coat, lean) {
  const body = mat4TRS(x, y + 0.28, z, lean, yaw, 0, 0.16, 0.34, 0.12);
  const head = mat4TRS(x, y + 0.52, z, 0, yaw, 0, 0.13, 0.13, 0.13);
  const hat = mat4TRS(x, y + 0.62, z, 0, yaw, 0, 0.14, 0.08, 0.14);
  // Recolor by drawing with a tint via... unit meshes are white. Use a cheap trick:
  // we cannot tint without a uniform. Draw using world-like vertex colors by
  // temporarily relying on lighting of white, then overlay? Better: skip and
  // draw colored boxes from a tiny CPU rebuild. For skaters we rebuild colors
  // by using the untextured white mesh and accepting pale figures, then add
  // coat boxes built as scaled unit boxes. White figures read poorly.
  drawLit(unitCyl, body, viewProj, eye, mood, 0.1, null, mood.emi);
  drawLit(unitSph, head, viewProj, eye, mood, 0.05, null, mood.emi);
  drawLit(unitCyl, hat, viewProj, eye, mood, 0.08, null, mood.emi);
  void coat;
}

// Colored dynamic parts are rebuilt each frame into a small dynamic mesh.
const dyn = createDynamicMesh(gl, 24000, 36000);

function pushBox(buf, idx, cx, cy, cz, sx, sy, sz, col, emi, yaw) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const cyaw = Math.cos(yaw || 0);
  const syaw = Math.sin(yaw || 0);
  const faces = [
    { n: [0, 0, 1], p: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], p: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], p: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], p: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], p: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], p: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];
  for (const f of faces) {
    const base = buf.n;
    for (let k = 0; k < 4; k++) {
      const lx = f.p[k][0];
      const ly = f.p[k][1];
      const lz = f.p[k][2];
      const px = cx + lx * cyaw + lz * syaw;
      const pz = cz - lx * syaw + lz * cyaw;
      const nx = f.n[0] * cyaw + f.n[2] * syaw;
      const nz = -f.n[0] * syaw + f.n[2] * cyaw;
      buf.v.push(px, cy + ly, pz, nx, f.n[1], nz, col[0], col[1], col[2], emi[0], emi[1], emi[2], 0, 0);
      buf.n += 1;
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function pushCyl(buf, idx, cx, cy, cz, radius, height, col, emi, axis) {
  const segs = 10;
  const y0 = -height * 0.5;
  const y1 = height * 0.5;
  const rot = (x, y, z) => {
    if (axis === "x") return [cy + y, cx + x, cz + z];
    if (axis === "z") return [cx + x, cy + y, cz + z];
    return [cx + x, cy + y, cz + z];
  };
  const nrot = (x, y, z) => {
    if (axis === "x") return [y, x, z];
    return [x, y, z];
  };
  const ring0 = [];
  const ring1 = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const p0 = rot(x, y0, z);
    const p1 = rot(x, y1, z);
    const n = nrot(Math.cos(a), 0, Math.sin(a));
    ring0.push(buf.n);
    buf.v.push(p0[0], p0[1], p0[2], n[0], n[1], n[2], col[0], col[1], col[2], emi[0], emi[1], emi[2], 0, 0);
    buf.n += 1;
    ring1.push(buf.n);
    buf.v.push(p1[0], p1[1], p1[2], n[0], n[1], n[2], col[0], col[1], col[2], emi[0], emi[1], emi[2], 0, 0);
    buf.n += 1;
  }
  for (let i = 0; i < segs; i++) {
    idx.push(ring0[i], ring0[i + 1], ring1[i + 1], ring0[i], ring1[i + 1], ring1[i]);
  }
}

function rebuildDynamic(t, train) {
  const buf = { v: [], n: 0 };
  const idx = [];
  const ZERO = [0, 0, 0];

  // Skaters on the frozen pond.
  for (let i = 0; i < 3; i++) {
    const a = t * (0.55 + i * 0.08) + i * 2.1;
    const rx = 0.55 + i * 0.08;
    const rz = 0.38 + i * 0.05;
    const x = 0.15 + Math.cos(a) * rx;
    const z = 1.55 + Math.sin(a) * rz;
    const yaw = a + Math.PI * 0.5;
    const lean = 0.18;
    const coat = i === 0 ? [0.55, 0.16, 0.18] : i === 1 ? [0.16, 0.28, 0.48] : [0.18, 0.38, 0.28];
    pushBox(buf, idx, x, GROUND_Y + 0.22, z, 0.12, 0.28, 0.10, coat, ZERO, yaw);
    pushBox(buf, idx, x, GROUND_Y + 0.42, z, 0.10, 0.10, 0.10, [0.86, 0.70, 0.56], ZERO, yaw);
    pushBox(buf, idx, x, GROUND_Y + 0.50, z, 0.12, 0.06, 0.12, [0.12, 0.12, 0.14], ZERO, yaw);
    void lean;
  }

  // Steam locomotive and two red carriages.
  const lx = train.x;
  const ly = train.y;
  const lz = train.z;
  const green = [0.10, 0.46, 0.26];
  const brass = [0.82, 0.64, 0.28];
  const red = [0.70, 0.14, 0.12];
  pushCyl(buf, idx, lx, ly + 0.18, lz, 0.15, 0.58, green, ZERO, "x");
  pushBox(buf, idx, lx - 0.30, ly + 0.24, lz, 0.24, 0.32, 0.28, green, ZERO, 0);
  pushBox(buf, idx, lx + 0.24, ly + 0.30, lz, 0.09, 0.18, 0.09, [0.15, 0.15, 0.16], ZERO, 0);
  pushCyl(buf, idx, lx + 0.24, ly + 0.44, lz, 0.05, 0.18, [0.12, 0.12, 0.13], ZERO, "y");
  pushBox(buf, idx, lx, ly + 0.18, lz, 0.60, 0.045, 0.31, brass, [0.10, 0.07, 0.02], 0);
  pushBox(buf, idx, lx + 0.30, ly + 0.12, lz, 0.09, 0.12, 0.24, brass, ZERO, 0);

  const wheelR = 0.11;
  const spin = t * (train.speed >= 0 ? 1 : -1) * 7.5 + t * 2.2;
  for (const wx of [-0.18, 0.10, 0.28]) {
    pushCyl(buf, idx, lx + wx, ly - 0.01, lz + 0.15, wheelR, 0.045, [0.10, 0.10, 0.11], ZERO, "z");
    pushCyl(buf, idx, lx + wx, ly - 0.01, lz - 0.15, wheelR, 0.045, [0.10, 0.10, 0.11], ZERO, "z");
    pushCyl(buf, idx, lx + wx, ly - 0.01, lz + 0.15, wheelR * 0.45, 0.05, brass, ZERO, "z");
    pushCyl(buf, idx, lx + wx, ly - 0.01, lz - 0.15, wheelR * 0.45, 0.05, brass, ZERO, "z");
  }
  const rod = Math.sin(spin) * 0.06;
  pushBox(buf, idx, lx + 0.05 + rod, ly - 0.01, lz + 0.175, 0.40, 0.03, 0.022, brass, ZERO, 0);
  pushBox(buf, idx, lx + 0.05 + rod, ly - 0.01, lz - 0.175, 0.40, 0.03, 0.022, brass, ZERO, 0);

  for (let c = 0; c < 2; c++) {
    const cx = lx - 0.62 - c * 0.52;
    pushBox(buf, idx, cx, ly + 0.16, lz, 0.46, 0.26, 0.26, red, ZERO, 0);
    pushBox(buf, idx, cx, ly + 0.30, lz, 0.48, 0.04, 0.28, [0.42, 0.10, 0.09], ZERO, 0);
    pushBox(buf, idx, cx - 0.10, ly + 0.18, lz + 0.135, 0.10, 0.10, 0.02, [1.0, 0.78, 0.38], [0.7, 0.4, 0.12], 0);
    pushBox(buf, idx, cx + 0.10, ly + 0.18, lz + 0.135, 0.10, 0.10, 0.02, [1.0, 0.78, 0.38], [0.7, 0.4, 0.12], 0);
    pushCyl(buf, idx, cx - 0.12, ly - 0.02, lz + 0.14, 0.07, 0.035, [0.12, 0.12, 0.13], ZERO, "z");
    pushCyl(buf, idx, cx + 0.12, ly - 0.02, lz + 0.14, 0.07, 0.035, [0.12, 0.12, 0.13], ZERO, "z");
    pushCyl(buf, idx, cx - 0.12, ly - 0.02, lz - 0.14, 0.07, 0.035, [0.12, 0.12, 0.13], ZERO, "z");
    pushCyl(buf, idx, cx + 0.12, ly - 0.02, lz - 0.14, 0.07, 0.035, [0.12, 0.12, 0.13], ZERO, "z");
  }

  for (const p of steam) {
    if (p.life <= 0) continue;
    const k = p.life / p.max;
    const s = 0.05 + (1 - k) * 0.10;
    pushBox(buf, idx, p.x, p.y, p.z, s, s, s, [0.86, 0.88, 0.90], [0.08, 0.08, 0.09], 0);
  }

  const interleaved = new Float32Array(buf.v);
  const indices = new Uint32Array(idx);
  uploadDynamicMesh(gl, dyn, interleaved, indices);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function updateSnow(dt) {
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3 + 1] -= snowVel[i] * dt;
    snowPos[i * 3] += Math.sin(state.time * 0.7 + i) * 0.08 * dt;
    const x = snowPos[i * 3];
    const y = snowPos[i * 3 + 1];
    const z = snowPos[i * 3 + 2];
    if (
      y < GROUND_Y + 0.02 ||
      inHall(x, y, z) ||
      (z < -1.25 && z > -3.55 && Math.abs(x) < 2.2 && y < 3.3)
    ) {
      resetFlake(i, false);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, snowVBO);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, snowPos);
}

function updateSteam(dt, train) {
  if (Math.abs(train.speed) > 0.02 && Math.random() < 0.45) {
    const p = steam.find((s) => s.life <= 0);
    if (p) {
      p.x = train.x + 0.22;
      p.y = train.y + 0.50;
      p.z = train.z;
      p.life = 1;
      p.max = 1;
    }
  }
  for (const p of steam) {
    if (p.life <= 0) continue;
    p.life -= dt * 0.7;
    p.y += dt * 0.35;
    p.x += dt * 0.04;
  }
}

let last = performance.now();
let clockStamp = -1;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.playing) state.time += dt;

  if (state.auto && !state.dragging) {
    state.targetYaw += dt * 0.11;
    state.yaw += dt * 0.11;
  } else {
    state.yaw = lerp(state.yaw, state.targetYaw, 1 - Math.pow(0.001, dt));
  }
  state.pitch = lerp(state.pitch, state.targetPitch, 1 - Math.pow(0.001, dt));
  state.dist = lerp(state.dist, state.targetDist, 1 - Math.pow(0.001, dt));

  resize();
  const train = trainState(state.time);
  if (state.playing) {
    updateSnow(dt);
    updateSteam(dt, train);
  }
  audio.update(state.time, train);

  const sec = Math.floor(state.time * 2);
  if (sec !== clockStamp) {
    drawClock(clockCtx, state.time);
    updateTextureFromCanvas(gl, clockTex, clockCanvas);
    clockStamp = sec;
  }

  rebuildDynamic(state.time, train);

  const { eye, target } = cameraBasis();
  const aspect = canvas.width / Math.max(canvas.height, 1);
  const proj = mat4Perspective(0.78, aspect, 0.08, 60);
  const view = mat4LookAt(eye, target, [0, 1, 0]);
  const viewProj = mat4Multiply(proj, view);
  const mood = moodFromYaw(state.yaw);

  gl.clearColor(mood.horizon[0], mood.horizon[1], mood.horizon[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  // Sky
  gl.depthMask(false);
  gl.useProgram(sky.prog);
  const skyModel = mat4TRS(eye[0], eye[1], eye[2], 0, 0, 0, 28, 28, 28);
  const skyMVP = mat4Multiply(viewProj, skyModel);
  gl.uniformMatrix4fv(sky.uniforms.uMVP, false, skyMVP);
  gl.uniform3fv(sky.uniforms.uZenith, mood.zenith);
  gl.uniform3fv(sky.uniforms.uHorizon, mood.horizon);
  gl.uniform3fv(sky.uniforms.uSunDir, mood.sunDir);
  gl.uniform3fv(sky.uniforms.uSunCol, mood.sunCol);
  gl.uniform1f(sky.uniforms.uNight, mood.night);
  gl.uniform1f(sky.uniforms.uTime, state.time);
  gl.uniform1f(sky.uniforms.uAurora, mood.aurora);
  gl.bindVertexArray(skyDome.vao);
  gl.drawElements(gl.TRIANGLES, skyDome.count, gl.UNSIGNED_SHORT, 0);
  gl.depthMask(true);

  gl.useProgram(lit.prog);
  const ident = mat4Identity();
  drawLit(worldMesh, ident, viewProj, eye, mood, 0.18, null, mood.emi);

  const plate = nameplateAnchor();
  const plateModel = mat4TRS(plate.x, plate.y, plate.z, 0, 0, 0, plate.w, plate.h, 1);
  drawLit(plateQuad, plateModel, viewProj, eye, mood, 0.55, plateTex, 0.7);

  const clock = clockAnchor();
  const clockModel = mat4TRS(clock.x, clock.y, clock.z, 0, 0, 0, clock.radius * 2, clock.radius * 2, 1);
  drawLit(clockQuad, clockModel, viewProj, eye, mood, 0.2, clockTex, 1.15);

  drawLit(dyn, ident, viewProj, eye, mood, 0.28, null, mood.emi);

  // Snow stays outside the vaulted hall.
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.useProgram(snowProg.prog);
  gl.uniformMatrix4fv(snowProg.uniforms.uViewProj, false, viewProj);
  gl.uniform1f(snowProg.uniforms.uScale, Math.max(canvas.height / 420, 1.1));
  gl.bindVertexArray(snowVAO);
  gl.drawArrays(gl.POINTS, 0, SNOW_COUNT);
  gl.depthMask(true);
  gl.disable(gl.BLEND);

  requestAnimationFrame(frame);
}

function onPointerDown(e) {
  state.dragging = true;
  state.auto = false;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
}

function onPointerMove(e) {
  if (!state.dragging) return;
  const dx = e.clientX - state.lastX;
  const dy = e.clientY - state.lastY;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  state.targetYaw -= dx * 0.0055;
  state.yaw = state.targetYaw;
  state.targetPitch = clamp(state.targetPitch + dy * 0.0045, 0.12, 1.15);
  state.pitch = state.targetPitch;
}

function onPointerUp() {
  state.dragging = false;
}

canvas.addEventListener("pointerdown", onPointerDown);
canvas.addEventListener("pointermove", onPointerMove);
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", onPointerUp);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  state.targetDist = clamp(state.targetDist + e.deltaY * 0.004, 4.4, 12.5);
}, { passive: false });

document.getElementById("btn-play").addEventListener("click", () => {
  state.playing = !state.playing;
  state.auto = state.playing;
  document.getElementById("btn-play").textContent = state.playing ? "Pause" : "Play";
});

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => applyPreset(btn.getAttribute("data-preset")));
});

document.getElementById("btn-sound").addEventListener("click", () => {
  const next = !audio.enabled;
  audio.setEnabled(next);
  document.getElementById("btn-sound").textContent = next ? "Sound on" : "Sound off";
  document.getElementById("btn-sound").classList.toggle("active", next);
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    document.getElementById("btn-play").click();
  } else if (e.key === "1") applyPreset("front");
  else if (e.key === "2") applyPreset("side");
  else if (e.key === "3") applyPreset("back");
  else if (e.key === "4") applyPreset("close");
});

window.__winterStation = {
  setView(name) {
    applyPreset(name);
    const p = PRESETS[name];
    if (!p) return;
    state.yaw = p.yaw;
    state.pitch = p.pitch;
    state.dist = p.dist;
    state.targetYaw = p.yaw;
    state.targetPitch = p.pitch;
    state.targetDist = p.dist;
  },
  setTime(t) {
    state.time = t;
  },
  getState() {
    return { yaw: state.yaw, pitch: state.pitch, dist: state.dist, time: state.time, playing: state.playing };
  },
};

requestAnimationFrame(frame);
