// main.js — bootstrap: WebGL2 setup, camera, input, render loop, UI, adaptive quality.
import {
  clamp, smoothstep, TAU,
  vadd, vsub, vscale, vdot, vcross, vlen, vnorm,
  mat4Perspective, mat4LookAt, mulberry32,
} from './util.js';
import { WhaleField, WHALE, LANTERN_VS, LANTERN_FS } from './whale.js';
import {
  buildWorld, FOG, SKY_VS, SKY_FS, WATER_VS, WATER_FS, SOLID_VS, SOLID_FS, TONE_VS, TONE_FS,
} from './world.js';

const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl2', {
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error('shader: ' + gl.getShaderInfoLog(s));
  }
  return s;
}

function makeProgram(vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(p));
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

function init() {
  if (!gl) {
    document.getElementById('fallback').style.display = 'block';
    return;
  }

  // ---------- quality levels ----------
  const QUALITY = [
    { lanterns: 9000, scale: 1.0 },
    { lanterns: 6500, scale: 0.85 },
    { lanterns: 4200, scale: 0.7 },
    { lanterns: 2600, scale: 0.6 },
  ];
  let qLevel = 0;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(renderer)) qLevel = 2;
  } catch (e) { /* renderer info unavailable */ }

  // ---------- field and world ----------
  const field = new WhaleField(9000);
  const world = buildWorld(777);

  // ---------- programs ----------
  const skyProg = makeProgram(SKY_VS, SKY_FS);
  const waterProg = makeProgram(WATER_VS, WATER_FS);
  const solidProg = makeProgram(SOLID_VS, SOLID_FS);
  const lanternProg = makeProgram(LANTERN_VS, LANTERN_FS);
  const toneProg = makeProgram(TONE_VS, TONE_FS);

  // ---------- geometry buffers ----------
  const skyVAO = gl.createVertexArray();

  const waterBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -350, -350, 350, -350, -350, 350,
    350, -350, -350, 350, -350, 350, 350, 350,
  ]), gl.STATIC_DRAW);
  const waterVAO = gl.createVertexArray();
  gl.bindVertexArray(waterVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const solidBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, solidBuf);
  gl.bufferData(gl.ARRAY_BUFFER, world.data, gl.STATIC_DRAW);
  const solidVAO = gl.createVertexArray();
  gl.bindVertexArray(solidVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, solidBuf);
  const stride = 13 * 4;
  const attrs = [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 3, 36], [4, 1, 48]];
  for (const [loc, size, off] of attrs) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
  }

  function instAttrib(loc, data, size, usage) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, 1);
    return b;
  }

  const lanternVAO = gl.createVertexArray();
  gl.bindVertexArray(lanternVAO);
  instAttrib(0, field.rest, 3);
  instAttrib(1, field.color, 3);
  instAttrib(2, field.params, 4);
  instAttrib(3, field.flags, 2);
  instAttrib(4, field.pend, 3);
  const lanternOffBuf = instAttrib(5, field.offset, 3, gl.DYNAMIC_DRAW);

  const zeros2 = new Float32Array(field.pMax * 2);
  const zeros3 = new Float32Array(field.pMax * 3);
  const partVAO = gl.createVertexArray();
  gl.bindVertexArray(partVAO);
  const partPosBuf = instAttrib(0, field.pPos, 3, gl.DYNAMIC_DRAW);
  const partColBuf = instAttrib(1, field.pColor, 3, gl.DYNAMIC_DRAW);
  const partParamBuf = instAttrib(2, field.pParams, 4, gl.DYNAMIC_DRAW);
  instAttrib(3, zeros2, 2);
  instAttrib(4, zeros3, 3);
  instAttrib(5, zeros3, 3);

  gl.bindVertexArray(null);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(FOG.color[0], FOG.color[1], FOG.color[2], 1);

  // ---------- offscreen scene target + tonemap blit ----------
  const floatOK = !!gl.getExtension('EXT_color_buffer_float');
  const sceneTex = gl.createTexture();
  const sceneFBO = gl.createFramebuffer();
  const depthRB = gl.createRenderbuffer();
  let fboW = 0, fboH = 0;
  function allocFBO(w, h) {
    if (w === fboW && h === fboH) return;
    fboW = w; fboH = h;
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    if (floatOK) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  }
  const toneVAO = gl.createVertexArray();

  // ---------- camera ----------
  const cam = {
    target: [3.3, 7.5, -14],
    basePos: [3.3, 5.5, 27],
    followX: 3.3,
    focus: [3.3, 7.5, -14],
    panTarget: [3.3, 7.5, -14],
    zoom: 1,
    zoomTarget: 1,
    pos: [3.3, 5.5, 27],
    fwd: [0, 0, -1],
    right: [1, 0, 0],
    up: [0, 1, 0],
    tanH: 0.6,
    tanV: 0.36,
  };
  let view = mat4LookAt(cam.basePos, cam.target, [0, 1, 0]);
  let proj = mat4Perspective(0.7, 16 / 9, 0.5, 600);
  let viewProj = new Float32Array(16);

  function mat4Mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function updateCamera(t, dt) {
    // soft follow: the camera glides with the whale so it stays composed;
    // when zoomed in, the focus eases toward the cursor's point on the whale plane
    cam.followX += (field.whalePos[0] * 0.55 - cam.followX) * Math.min(1, dt * 0.4);
    const followT = [cam.followX, 6.2, -14];
    const blend = clamp((1.0 - cam.zoom) / 0.55, 0, 1);
    const desired = [
      followT[0] + (cam.panTarget[0] - followT[0]) * blend,
      followT[1] + (cam.panTarget[1] - followT[1]) * blend,
      followT[2] + (cam.panTarget[2] - followT[2]) * blend,
    ];
    cam.focus = [
      cam.focus[0] + (desired[0] - cam.focus[0]) * Math.min(1, dt * 3),
      cam.focus[1] + (desired[1] - cam.focus[1]) * Math.min(1, dt * 3),
      cam.focus[2] + (desired[2] - cam.focus[2]) * Math.min(1, dt * 3),
    ];
    cam.target = cam.focus;
    cam.basePos = [cam.focus[0], cam.focus[1] - 1.8, cam.focus[2] + 41];
    const intro = 1 + 0.10 * (1 - smoothstep(0, 6, t));
    cam.zoom += (cam.zoomTarget - cam.zoom) * Math.min(1, dt * 4);
    const z = cam.zoom * intro;
    const dir = vnorm(vsub(cam.target, cam.basePos));
    const dist = vlen(vsub(cam.target, cam.basePos)) * z;
    const sway = [0.35 * Math.sin(t * 0.05), 0.18 * Math.sin(t * 0.07 + 1.0), 0];
    cam.pos = vadd(vsub(cam.target, vscale(dir, dist)), sway);
    cam.fwd = dir;
    cam.right = vnorm(vcross(dir, [0, 1, 0]));
    cam.up = vcross(cam.right, dir);
    view = mat4LookAt(cam.pos, cam.target, [0, 1, 0]);
    const aspect = canvas.width / Math.max(1, canvas.height);
    const hFov = 2 * Math.atan(Math.tan((40 * Math.PI) / 360) * (16 / 9));
    let vFov = 2 * Math.atan(Math.tan(hFov / 2) / aspect);
    vFov = clamp(vFov, (30 * Math.PI) / 180, (78 * Math.PI) / 180);
    proj = mat4Perspective(vFov, aspect, 0.5, 600);
    cam.tanH = Math.tan(hFov / 2);
    cam.tanV = Math.tan(vFov / 2);
    viewProj = mat4Mul(proj, view);
  }

  function pointerRay(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const dir = vnorm(vadd(cam.fwd, vadd(vscale(cam.right, ndcX * cam.tanH), vscale(cam.up, ndcY * cam.tanV))));
    return { origin: cam.pos.slice(), dir };
  }

  // ---------- input ----------
  const pointers = new Map();
  let primaryId = null;
  let sweeping = false;
  let pinchDist = 0;
  const hintEl = document.getElementById('hint');
  let hintHidden = false;

  function hideHint() {
    if (hintHidden) return;
    hintHidden = true;
    hintEl.classList.add('faded');
  }

  function planePointAt(clientX, clientY) {
    const ray = pointerRay(clientX, clientY);
    const denom = vdot(ray.dir, cam.fwd);
    if (Math.abs(denom) < 1e-4) return null;
    const t = vdot(vsub(field.whalePos, ray.origin), cam.fwd) / denom;
    if (t < 2 || t > 300) return null;
    return vadd(ray.origin, vscale(ray.dir, t));
  }

  function updateHand(clientX, clientY) {
    const p = planePointAt(clientX, clientY);
    if (!p) return;
    field.hand.pos = p;
    field.hand.camFwd = cam.fwd.slice();
    field.hand.active = true;
  }

  function handleTap(clientX, clientY) {
    const ray = pointerRay(clientX, clientY);
    // water hit (whatever is in front wins)
    let tWater = Infinity, hit = null;
    if (ray.dir[1] < -1e-4) {
      tWater = -ray.origin[1] / ray.dir[1];
      if (tWater > 0) hit = vadd(ray.origin, vscale(ray.dir, tWater));
    }
    // whale closest approach
    const toC = vsub(field.whalePos, ray.origin);
    const along = vdot(toC, ray.dir);
    let dWhale = Infinity, closest = null;
    if (along > 0) {
      closest = vadd(ray.origin, vscale(ray.dir, along));
      dWhale = vlen(vsub(closest, field.whalePos));
    }
    if (hit && tWater < along && Math.abs(hit[0]) < 34 && hit[2] > -70 && hit[2] < 40) {
      field.spawnStream(hit);
      field.noteInteraction();
      return;
    }
    if (dWhale < 4.5 && closest) {
      field.partPulse(closest, 3.2);
      field.noteInteraction();
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, {
      x: e.clientX, y: e.clientY,
      startX: e.clientX, startY: e.clientY,
      startT: performance.now(), moved: 0,
    });
    if (pointers.size === 1) {
      primaryId = e.pointerId;
      sweeping = false;
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
    hideHint();
    field.noteInteraction();
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.moved += Math.hypot(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist > 0 && d > 0) {
        cam.zoomTarget = clamp(cam.zoomTarget * (pinchDist / d), 0.45, 1.8);
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        const p = planePointAt(mx, my);
        if (p) cam.panTarget = p;
      }
      pinchDist = d;
      sweeping = true;
      return;
    }
    if (e.pointerId === primaryId && p.moved > 6) {
      sweeping = true;
      updateHand(e.clientX, e.clientY);
    }
  });

  function endPointer(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (e.pointerId === primaryId) {
      const quick = performance.now() - p.startT < 450 && p.moved < 8;
      if (!sweeping && quick) {
        handleTap(e.clientX, e.clientY);
      } else if (sweeping) {
        field.startHeal();
      }
      field.hand.active = false;
      sweeping = false;
      primaryId = pointers.size > 0 ? [...pointers.keys()][0] : null;
    }
    pinchDist = 0;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.zoomTarget = clamp(cam.zoomTarget * Math.exp(e.deltaY * 0.0012), 0.45, 1.8);
    const p = planePointAt(e.clientX, e.clientY);
    if (p) cam.panTarget = p;
    field.noteInteraction();
  }, { passive: false });

  const uiToggle = document.getElementById('ui-toggle');
  const uiDot = document.getElementById('ui-dot');
  function toggleUI() {
    document.body.classList.toggle('ui-hidden');
  }
  uiToggle.addEventListener('click', toggleUI);
  uiDot.addEventListener('click', () => document.body.classList.remove('ui-hidden'));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') toggleUI();
  });

  // ---------- resize / adaptive resolution ----------
  let renderScale = QUALITY[qLevel].scale;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(canvas.clientWidth * dpr * renderScale));
    const h = Math.max(2, Math.floor(canvas.clientHeight * dpr * renderScale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      allocFBO(w, h);
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function applyQuality() {
    renderScale = QUALITY[qLevel].scale;
    resize();
  }

  // ---------- UI timers ----------
  const titleEl = document.getElementById('title');
  let titleFaded = false;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    hintEl.textContent = 'sweep through the whale · tap the water';
  }

  // ---------- main loop ----------
  let last = performance.now();
  let t = 0;
  let emaDt = 1 / 60;
  let qualityTimer = 0;
  const glowPosArr = field.glowPos;
  const glowColArr = field.glowCol;

  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    t += dt;
    emaDt = emaDt * 0.95 + dt * 0.05;

    updateCamera(t, dt);
    field.updateMotion(t, dt, cam.pos);
    field.updateDynamics(dt);
    field.updateParticles(dt);
    field.computeGlowSamples();

    // adaptive quality
    qualityTimer += dt;
    if (qualityTimer > 2.5) {
      qualityTimer = 0;
      if (emaDt > 0.024 && qLevel < QUALITY.length - 1) {
        qLevel++; applyQuality();
      } else if (emaDt < 0.013 && qLevel > 0) {
        qLevel--; applyQuality();
      }
    }

    // UI fades
    if (!titleFaded && t > 6.5) {
      titleFaded = true;
      titleEl.classList.add('faded');
    }
    if (!hintHidden && t > 10) hideHint();

    const intro = smoothstep(0, 1.8, t);
    const waveW = TAU / WHALE.beatPeriod;

    // ---- render (into offscreen target) ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.viewport(0, 0, fboW, fboH);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProg.p);
    gl.uniform1f(skyProg.u.uTime, t);
    gl.uniform1f(skyProg.u.uAspect, canvas.width / Math.max(1, canvas.height));
    gl.uniform3fv(skyProg.u.uHorizon, FOG.horizon);
    gl.bindVertexArray(skyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // opaque world
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(solidProg.p);
    gl.uniformMatrix4fv(solidProg.u.uViewProj, false, viewProj);
    gl.uniform3fv(solidProg.u.uCamPos, cam.pos);
    gl.uniform3fv(solidProg.u.uFogColor, FOG.color);
    gl.uniform1f(solidProg.u.uFogDensity, FOG.density);
    gl.bindVertexArray(solidVAO);
    gl.drawArrays(gl.TRIANGLES, 0, world.vertexCount);

    // water
    gl.useProgram(waterProg.p);
    gl.uniformMatrix4fv(waterProg.u.uViewProj, false, viewProj);
    gl.uniform3fv(waterProg.u.uCamPos, cam.pos);
    gl.uniform1f(waterProg.u.uTime, t);
    gl.uniform3fv(waterProg.u.uFogColor, FOG.color);
    gl.uniform1f(waterProg.u.uFogDensity, FOG.density);
    gl.uniform3fv(waterProg.u.uHorizon, FOG.horizon);
    gl.uniform3fv(waterProg.u.uGlowPos, glowPosArr);
    gl.uniform3fv(waterProg.u.uGlowCol, glowColArr);
    gl.bindVertexArray(waterVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // lanterns (additive)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(lanternProg.p);
    gl.uniformMatrix4fv(lanternProg.u.uView, false, view);
    gl.uniformMatrix4fv(lanternProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(lanternProg.u.uWhale, false, field.whaleMatrix);
    gl.uniform1f(lanternProg.u.uTime, t);
    gl.uniform1f(lanternProg.u.uEyeGlow, field.eyeGlow);
    gl.uniform1f(lanternProg.u.uHalfL, WHALE.halfL);
    gl.uniform1f(lanternProg.u.uLen, WHALE.len);
    gl.uniform1f(lanternProg.u.uTailAmp, WHALE.tailAmp);
    gl.uniform1f(lanternProg.u.uWaveK, WHALE.waveK);
    gl.uniform1f(lanternProg.u.uWaveW, waveW);
    gl.uniform1f(lanternProg.u.uFinFlap, field.finFlap);
    gl.uniform1f(lanternProg.u.uFinSweep, field.finSweep);
    gl.uniform1f(lanternProg.u.uShoulderX, 8 - WHALE.shoulderU * WHALE.len);
    gl.uniform1f(lanternProg.u.uShoulderZ, 1.85 * 0.75);
    gl.uniform1f(lanternProg.u.uViewportH, canvas.height);
    gl.uniform1f(lanternProg.u.uIntro, intro);
    gl.uniform1f(lanternProg.u.uWorldSpace, 0.0);
    gl.bindVertexArray(lanternVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, lanternOffBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, field.offset.subarray(0, field.count * 3));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, QUALITY[qLevel].lanterns);

    // particles (additive, world space)
    gl.uniform1f(lanternProg.u.uWorldSpace, 1.0);
    gl.bindVertexArray(partVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, partPosBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, field.pPos.subarray(0, field.pActive * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, partColBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, field.pColor.subarray(0, field.pActive * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, partParamBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, field.pParams.subarray(0, field.pActive * 4));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, field.pActive);

    gl.bindVertexArray(null);

    // ---- tonemap blit to the canvas ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(toneProg.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(toneProg.u.uScene, 0);
    gl.uniform2f(toneProg.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(toneProg.u.uExposure, 0.40);
    gl.bindVertexArray(toneVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // debug handle for local testing (read-only, harmless in production)
  window.__lantern = {
    field,
    whalePos: () => field.whalePos.slice(),
    whaleFwd: () => field.whaleFwd.slice(),
    camPos: () => cam.pos.slice(),
    project(p) {
      const m = viewProj;
      const x = p[0], y = p[1], z = p[2];
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (cx / cw * 0.5 + 0.5) * rect.width,
        y: rect.top + (0.5 - cy / cw * 0.5) * rect.height,
      };
    },
  };
}

init();
