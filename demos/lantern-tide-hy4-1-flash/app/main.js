// WebGL2 renderer, interaction and adaptive quality for The Lantern Tide.
'use strict';

(function () {
  const canvas = document.getElementById('stage');
  const ui = document.getElementById('ui');
  const hint = document.getElementById('hint');
  const hideBtn = document.getElementById('hideBtn');
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: true, powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) {
    document.body.style.background = '#0b1830';
    return;
  }

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function program(vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
    }
    const cache = {};
    return {
      p,
      u(name) {
        if (!(name in cache)) cache[name] = gl.getUniformLocation(p, name);
        return cache[name];
      },
    };
  }

  const progs = {
    backdrop: program(FULLSCREEN_VS, BACKDROP_FS),
    lantern: program(LANTERN_VS, LANTERN_FS),
    arch: program(ARCH_VS, ARCH_FS),
    water: program(WATER_VS, WATER_FS),
    bright: program(FULLSCREEN_VS, BRIGHT_FS),
    blur: program(FULLSCREEN_VS, BLUR_FS),
    composite: program(FULLSCREEN_VS, COMPOSITE_FS),
  };

  function buffer(target, data, usage) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage || gl.STATIC_DRAW);
    return b;
  }

  function attrib(loc, size, buf, type, stride, offset, divisor) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    if (type === gl.FLOAT) {
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride || 0, offset || 0);
    } else {
      gl.vertexAttribIPointer(loc, size, type, stride || 0, offset || 0);
    }
    if (divisor) gl.vertexAttribDivisor(loc, divisor);
  }

  // Canal architecture and skiff.
  const canal = buildCanal();
  const canalVAO = gl.createVertexArray();
  gl.bindVertexArray(canalVAO);
  attrib(0, 3, buffer(gl.ARRAY_BUFFER, canal.pos), gl.FLOAT);
  attrib(1, 3, buffer(gl.ARRAY_BUFFER, canal.nrm), gl.FLOAT);
  attrib(2, 3, buffer(gl.ARRAY_BUFFER, canal.col), gl.FLOAT);
  attrib(3, 1, buffer(gl.ARRAY_BUFFER, canal.mat), gl.FLOAT);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer(gl.ELEMENT_ARRAY_BUFFER, canal.idx));
  const canalIndexCount = canal.idx.length;

  const skiff = buildSkiff();
  const skiffVAO = gl.createVertexArray();
  gl.bindVertexArray(skiffVAO);
  attrib(0, 3, buffer(gl.ARRAY_BUFFER, skiff.pos), gl.FLOAT);
  attrib(1, 3, buffer(gl.ARRAY_BUFFER, skiff.nrm), gl.FLOAT);
  attrib(2, 3, buffer(gl.ARRAY_BUFFER, skiff.col), gl.FLOAT);
  attrib(3, 1, buffer(gl.ARRAY_BUFFER, skiff.mat), gl.FLOAT);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer(gl.ELEMENT_ARRAY_BUFFER, skiff.idx));
  const skiffIndexCount = skiff.idx.length;

  // Water plane, extending well past the camera so portrait framing stays covered.
  const waterVerts = new Float32Array([
    -180, 0, -140,  180, 0, -140,  180, 0, 70,
    -180, 0, -140,  180, 0, 70,   -180, 0, 70,
  ]);
  const waterVAO = gl.createVertexArray();
  gl.bindVertexArray(waterVAO);
  attrib(0, 3, buffer(gl.ARRAY_BUFFER, waterVerts), gl.FLOAT);

  // Shared instancing helper for every kind of lantern.
  const quadBuf = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  function lanternVAO(base, meta, extra) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    attrib(0, 2, quadBuf, gl.FLOAT);
    const b = buffer(gl.ARRAY_BUFFER, base, gl.DYNAMIC_DRAW);
    const m = buffer(gl.ARRAY_BUFFER, meta, gl.DYNAMIC_DRAW);
    const e = buffer(gl.ARRAY_BUFFER, extra, gl.DYNAMIC_DRAW);
    attrib(1, 4, b, gl.FLOAT, 0, 0, 1);
    attrib(2, 4, m, gl.FLOAT, 0, 0, 1);
    attrib(3, 4, e, gl.FLOAT, 0, 0, 1);
    return { vao, b, m, e };
  }

  const whaleLanterns = buildLanterns();
  const staticLantern = lanternVAO(whaleLanterns.base, whaleLanterns.meta, whaleLanterns.extra);
  const fountainData = buildFountain(520);
  const fountainLantern = lanternVAO(fountainData.base, fountainData.meta, fountainData.extra);

  // Tap streams pool: 12 simultaneous streams of 110 lights.
  const STREAM_SLOTS = 12, STREAM_SIZE = 110, STREAM_TOTAL = STREAM_SLOTS * STREAM_SIZE;
  const streamBase = new Float32Array(STREAM_TOTAL * 4);
  const streamMeta = new Float32Array(STREAM_TOTAL * 4);
  const streamExtra = new Float32Array(STREAM_TOTAL * 4);
  const streamObj = lanternVAO(streamBase, streamMeta, streamExtra);
  let streamCursor = 0;

  // Warm halos on canal windows, quay lamps and the stone arch lantern.
  const lampList = canal.lamps;
  const lampBase = new Float32Array(lampList.length * 4);
  const lampMeta = new Float32Array(lampList.length * 4);
  const lampExtra = new Float32Array(lampList.length * 4);
  const lampRng = makeRng(4242);
  for (let i = 0; i < lampList.length; i++) {
    const [lx, ly, lz, lsize, ltone] = lampList[i];
    lampBase[i * 4] = lx; lampBase[i * 4 + 1] = ly; lampBase[i * 4 + 2] = lz;
    lampBase[i * 4 + 3] = 0;
    lampMeta[i * 4] = lsize; lampMeta[i * 4 + 1] = ltone;
    lampMeta[i * 4 + 2] = 0; lampMeta[i * 4 + 3] = 5;
    lampExtra[i * 4 + 3] = lampRng();
  }
  const canalLamps = lanternVAO(lampBase, lampMeta, lampExtra);

  // The single warm paper lantern held by the figure in the skiff.
  const skiffLamp = lanternVAO(
    new Float32Array([4.67, 0.44, 3.48, 0.7]),
    new Float32Array([0.115, 0.22, 0, 0]),
    new Float32Array([0, 0, 0, 0.31])
  );
  // And its rising counterpart for the patient-viewer surprise.
  const surpriseLamp = lanternVAO(
    new Float32Array([4.67, 0.44, 3.48, 0.0]),
    new Float32Array([0.15, 0.05, 0, 4]),
    new Float32Array([0, 0, 0, 0.57])
  );

  // Render targets.
  function makeTarget(w, h, depth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { fb, tex, rb, w, h };
  }
  function resizeTarget(t, w, h) {
    if (t.w === w && t.h === h) return;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (t.rb) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    }
    t.w = w; t.h = h;
  }
  let sceneT = makeTarget(2, 2, true);
  let reflectT = makeTarget(2, 2, true);
  let bloomA = makeTarget(2, 2, false);
  let bloomB = makeTarget(2, 2, false);

  const QUALITY = [
    { lanterns: 0.46, reflect: 0.28, bloom: 0.16, dpr: 1.0 },
    { lanterns: 0.72, reflect: 0.38, bloom: 0.20, dpr: 1.25 },
    { lanterns: 1.00, reflect: 0.50, bloom: 0.25, dpr: 1.5 },
  ];
  let quality = (window.innerWidth < 900 || (navigator.hardwareConcurrency || 8) <= 4) ? 1 : 2;
  let viewW = 2, viewH = 2, cssW = 2, cssH = 2, aspect = 16 / 9;

  function resize() {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY[quality].dpr);
    let w = Math.round(cssW * dpr);
    let h = Math.round(cssH * dpr);
    const maxPixels = 1700000;
    if (w * h > maxPixels) {
      const k = Math.sqrt(maxPixels / (w * h));
      w = Math.round(w * k); h = Math.round(h * k);
    }
    viewW = w; viewH = h;
    aspect = cssW / cssH;
    canvas.width = w; canvas.height = h;
    const q = QUALITY[quality];
    resizeTarget(sceneT, w, h);
    resizeTarget(reflectT, Math.max(2, Math.round(w * q.reflect)), Math.max(2, Math.round(h * q.reflect)));
    resizeTarget(bloomA, Math.max(2, Math.round(w * q.bloom)), Math.max(2, Math.round(h * q.bloom)));
    resizeTarget(bloomB, bloomA.w, bloomA.h);
  }
  window.addEventListener('resize', resize);
  resize();

  // Camera and projection. Slightly above the water so the flukes spread in 3D.
  const camPos = [0.4, 5.05, 19.6];
  const camTarget = [0.0, 3.75, 0.0];
  const FOV = 38 * Math.PI / 180;
  const TAN_HALF_FOV = Math.tan(FOV * 0.5);
  let proj, view, viewProj, invViewProj, camRight, camUp;

  function updateCamera() {
    // Pull back on narrow screens so the whole animal always stays in frame.
    camPos[2] = clamp(24.0 / Math.max(aspect, 0.35), 19.6, 62);
    camTarget[1] = 3.75 + (camPos[2] - 19.6) * 0.015;
    proj = M4.perspective(FOV, aspect, 0.15, 220);
    view = M4.lookAt(camPos, camTarget, [0, 1, 0]);
    viewProj = M4.multiply(proj, view);
    invViewProj = M4.invert(viewProj);
    camRight = [view[0], view[4], view[8]];
    camUp = [view[1], view[5], view[9]];
  }
  updateCamera();

  // Interaction state.
  const strokes = Array.from({ length: 16 }, () => ({
    ax: 0, ay: 0, bx: 0, by: 0, birth: -100, strength: 0, radius: 0.15,
  }));
  let strokeCursor = 0;
  const strokeA = new Float32Array(16 * 4);
  const strokeB = new Float32Array(16 * 4);
  const strokeD = new Float32Array(16 * 4);
  const hand = new Float32Array([0, 0, 0, 0]);
  const handDir = new Float32Array([0, 0]);
  const taps = new Float32Array(6 * 4);
  let tapCursor = 0;
  let down = false, downX = 0, downY = 0, downTime = 0, moved = 0;
  let lastX = 0, lastY = 0, lastSample = 0;
  let hintFaded = false;

  function fadeHint() {
    if (!hintFaded) { hintFaded = true; hint.classList.add('faded'); }
  }
  setTimeout(fadeHint, 9500);

  function toNdc(ev) {
    const r = canvas.getBoundingClientRect();
    return [
      ((ev.clientX - r.left) / r.width) * 2 - 1,
      1 - ((ev.clientY - r.top) / r.height) * 2,
    ];
  }

  function rayToWater(nx, ny) {
    const near = unproject(nx, ny, -1);
    const far = unproject(nx, ny, 1);
    const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
    if (dir[1] >= -0.005) return [clamp(near[0] * 0.4, -12, 12), 2.0];
    const k = -near[1] / dir[1];
    return [clamp(near[0] + dir[0] * k, -16, 16), clamp(near[2] + dir[2] * k, -8.5, 11)];
  }
  function unproject(x, y, z) {
    const m = invViewProj;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [cx / cw, cy / cw, cz / cw];
  }

  function pushStroke(ax, ay, bx, by, strength, t) {
    const s = strokes[strokeCursor];
    s.ax = ax; s.ay = ay; s.bx = bx; s.by = by;
    s.birth = t; s.strength = strength; s.radius = 0.17 + 0.06 * strength;
    strokeCursor = (strokeCursor + 1) % strokes.length;
  }

  function spawnStream(wx, wz, t) {
    const slot = streamCursor;
    streamCursor = (streamCursor + 1) % STREAM_SLOTS;
    const rng = makeRng(Math.floor(t * 9871) + slot * 7919 + 13);
    const start = slot * STREAM_SIZE;
    for (let i = 0; i < STREAM_SIZE; i++) {
      const idx = (start + i) * 4;
      const a = rng() * Math.PI * 2;
      const rad = 0.08 + Math.sqrt(rng()) * 0.55;
      streamBase[idx] = wx + Math.cos(a) * rad;
      streamBase[idx + 1] = 0.06 + rng() * 0.12;
      streamBase[idx + 2] = wz + Math.sin(a) * rad;
      streamBase[idx + 3] = t; // birth
      const s = 0.08 + rng() * 0.76;
      const theta = rng() * Math.PI * 2;
      const home = bodyPoint(s, theta);
      streamMeta[idx] = 0.105 + rng() * 0.065; // size
      streamMeta[idx + 1] = 0.06 + rng() * 0.52; // tone
      streamMeta[idx + 2] = home[0];
      streamMeta[idx + 3] = home[1];
      streamExtra[idx] = home[2];
      streamExtra[idx + 1] = s;
      streamExtra[idx + 2] = i * 0.004 + rng() * 0.18; // stagger
      streamExtra[idx + 3] = rng();
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, streamObj.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, start * 4 * 4,
      streamBase.subarray(start * 4, (start + STREAM_SIZE) * 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, streamObj.m);
    gl.bufferSubData(gl.ARRAY_BUFFER, start * 4 * 4,
      streamMeta.subarray(start * 4, (start + STREAM_SIZE) * 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, streamObj.e);
    gl.bufferSubData(gl.ARRAY_BUFFER, start * 4 * 4,
      streamExtra.subarray(start * 4, (start + STREAM_SIZE) * 4));

    const tp = tapCursor;
    tapCursor = (tapCursor + 1) % 6;
    taps[tp * 4] = wx; taps[tp * 4 + 1] = wz;
    taps[tp * 4 + 2] = t; taps[tp * 4 + 3] = 1.0;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    fadeHint();
    canvas.setPointerCapture(ev.pointerId);
    const [x, y] = toNdc(ev);
    down = true; downX = x; downY = y; downTime = clock;
    moved = 0; lastX = x; lastY = y; lastSample = clock;
    hand[0] = x; hand[1] = y; hand[2] = 1; hand[3] = 0.75;
  });
  canvas.addEventListener('pointermove', (ev) => {
    const [x, y] = toNdc(ev);
    if (!down) { hand[2] = 0; return; }
    const dx = (x - lastX) * aspect, dy = y - lastY;
    const d = Math.hypot(dx, dy);
    moved += d;
    hand[0] = x; hand[1] = y; hand[2] = 1;
    handDir[0] = dx; handDir[1] = dy;
    hand[3] = clamp(0.75 + d * 2.5, 0.75, 1.35);
    if (clock - lastSample > 0.045 || d > 0.028) {
      pushStroke(lastX, lastY, x, y, clamp(0.45 + d * 4.0, 0.45, 1.3), clock);
      lastX = x; lastY = y; lastSample = clock;
    }
  });
  function pointerUp(ev) {
    if (!down) return;
    const [x, y] = toNdc(ev);
    const quick = (clock - downTime) < 0.4 && moved < 0.026;
    if (quick) {
      const [wx, wz] = rayToWater(x, y);
      if (y < 0.08) spawnStream(wx, wz, clock);
      else pushStroke(x, y, x, y, 0.9, clock);
    }
    down = false;
    hand[2] = 0; hand[3] = 0;
  }
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', () => { down = false; hand[2] = 0; });

  let uiHidden = false;
  function toggleUi() {
    uiHidden = !uiHidden;
    ui.classList.toggle('hidden', uiHidden);
  }
  hideBtn.addEventListener('click', toggleUi);
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'h' || ev.key === 'H') toggleUi();
  });
  let lastTapTime = -10;
  canvas.addEventListener('pointerdown', (ev) => {
    const r = canvas.getBoundingClientRect();
    const corner = (ev.clientX - r.left) > r.width - 90 && (ev.clientY - r.top) < 90;
    if (corner && clock - lastTapTime < 0.4) toggleUi();
    lastTapTime = corner ? clock : -10;
  });

  // Geometry-unpicking helpers for uniform arrays.
  function packStrokes(t) {
    for (let i = 0; i < 16; i++) {
      const s = strokes[i];
      const o = i * 4;
      strokeA[o] = s.ax; strokeA[o + 1] = s.ay; strokeA[o + 2] = 0; strokeA[o + 3] = 0;
      strokeB[o] = s.bx; strokeB[o + 1] = s.by; strokeB[o + 2] = 0; strokeB[o + 3] = 0;
      const alive = (t - s.birth) < 9.0 ? s.strength : 0;
      strokeD[o] = s.birth; strokeD[o + 1] = alive; strokeD[o + 2] = s.radius; strokeD[o + 3] = 0;
    }
  }

  let clock = 0;
  const startMs = performance.now();
  let lastMs = startMs;
  let emaFrame = 16.7, qualityHold = 0;

  function surpriseLevel(t) {
    if (t < 38) return 0;
    const st = (t - 38) % 52;
    if (st > 12) return 0;
    const arrive = Math.exp(-Math.pow((st - 9.5) / 1.4, 2));
    return clamp(Math.exp(-Math.pow((st - 9.8) / 2.4, 2)) * 1.15 + arrive * 0.85, 0, 1.6);
  }

  function drawLanternPass(vp, t, surprise, mirror) {
    const P = progs.lantern;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u('uViewProj'), false, vp);
    gl.uniform1f(P.u('uMirrorY'), mirror ? 1 : 0);
    gl.uniform3fv(P.u('uCamPos'), camPos);
    gl.uniform3fv(P.u('uCamRight'), camRight);
    gl.uniform3fv(P.u('uCamUp'), camUp);
    gl.uniform1f(P.u('uTanHalfFov'), TAN_HALF_FOV);
    gl.uniform1f(P.u('uAspect'), aspect);
    gl.uniform1f(P.u('uTime'), t);
    gl.uniform4fv(P.u('uHand'), hand);
    gl.uniform2fv(P.u('uHandDir'), handDir);
    gl.uniform4fv(P.u('uStrokeA'), strokeA);
    gl.uniform4fv(P.u('uStrokeB'), strokeB);
    gl.uniform4fv(P.u('uStrokeD'), strokeD);
    gl.uniform1f(P.u('uSurprise'), surprise);

    const count = Math.floor(whaleLanterns.count * QUALITY[quality].lanterns);
    const modes = [
      [staticLantern, 0, count],
      [fountainLantern, 1, fountainData.count],
      [streamObj, 2, STREAM_TOTAL],
      [skiffLamp, 3, 1],
      [surpriseLamp, 4, 1],
      [canalLamps, 5, lampList.length],
    ];
    for (const glow of [0, 1]) {
      gl.uniform1f(P.u('uGlowPass'), glow);
      if (glow === 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
      } else {
        gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        gl.depthMask(false);
      }
      for (const [obj, mode, n] of modes) {
        gl.uniform1f(P.u('uMode'), mode);
        gl.bindVertexArray(obj.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      }
    }
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  function drawArchPass(vp, t, isSkiff, mirror) {
    const P = progs.arch;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u('uViewProj'), false, vp);
    gl.uniform1f(P.u('uMirrorY'), mirror ? 1 : 0);
    gl.uniform3fv(P.u('uCamPos'), camPos);
    gl.uniform1f(P.u('uTime'), t);
    gl.uniform1f(P.u('uIsSkiff'), isSkiff ? 1 : 0);
    gl.uniform3f(P.u('uSkiffOffset'), 4.30, 0.0, 3.55);
    if (isSkiff) {
      gl.bindVertexArray(skiffVAO);
      gl.drawElements(gl.TRIANGLES, skiffIndexCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.bindVertexArray(canalVAO);
      gl.drawElements(gl.TRIANGLES, canalIndexCount, gl.UNSIGNED_INT, 0);
    }
  }

  function render(t) {
    packStrokes(t);
    const surprise = surpriseLevel(t);

    // 1) Compressed planar reflection of lanterns and architecture.
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectT.fb);
    gl.viewport(0, 0, reflectT.w, reflectT.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    // Only the lights reflect: clean broken ribbons of amber on deep blue water.
    drawLanternPass(viewProj, t, surprise, true);

    // 2) Main scene.
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneT.fb);
    gl.viewport(0, 0, sceneT.w, sceneT.h);
    gl.clearColor(0.03, 0.06, 0.13, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(progs.backdrop.p);
    gl.uniformMatrix4fv(progs.backdrop.u('uInvViewProj'), false, invViewProj);
    gl.uniform3fv(progs.backdrop.u('uCamPos'), camPos);
    gl.uniform1f(progs.backdrop.u('uTime'), t);
    gl.bindVertexArray(waterVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawArchPass(viewProj, t, false, false);
    drawArchPass(viewProj, t, true, false);

    gl.useProgram(progs.water.p);
    gl.uniformMatrix4fv(progs.water.u('uViewProj'), false, viewProj);
    gl.uniform3fv(progs.water.u('uCamPos'), camPos);
    gl.uniform1f(progs.water.u('uTime'), t);
    gl.uniform2f(progs.water.u('uResolution'), sceneT.w, sceneT.h);
    gl.uniform4fv(progs.water.u('uTaps'), taps);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, reflectT.tex);
    gl.uniform1i(progs.water.u('uReflect'), 0);
    gl.bindVertexArray(waterVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    drawLanternPass(viewProj, t, surprise, false);

    // 3) Bloom: bright pass then separable blur.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fb);
    gl.viewport(0, 0, bloomA.w, bloomA.h);
    gl.useProgram(progs.bright.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneT.tex);
    gl.uniform1i(progs.bright.u('uScene'), 0);
    gl.bindVertexArray(waterVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(progs.blur.p);
    for (let pass = 0; pass < 2; pass++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fb);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform2f(progs.blur.u('uDir'), (1.4 + pass * 1.6) / bloomA.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fb);
      gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
      gl.uniform2f(progs.blur.u('uDir'), 0, (1.4 + pass * 1.6) / bloomA.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 4) Final composite to the screen.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, viewW, viewH);
    gl.useProgram(progs.composite.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneT.tex);
    gl.uniform1i(progs.composite.u('uScene'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
    gl.uniform1i(progs.composite.u('uBloom'), 1);
    gl.uniform1f(progs.composite.u('uTime'), t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame() {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastMs) / 1000));
    lastMs = now;
    clock = (now - startMs) / 1000;
    render(clock);

    // Adaptive performance: adjust lantern density and target resolution gently.
    emaFrame = emaFrame * 0.94 + (dt * 1000) * 0.06;
    qualityHold += dt;
    if (qualityHold > 2.0) {
      if (emaFrame > 29 && quality > 0) {
        quality--; resize(); qualityHold = 0; emaFrame = 18;
      } else if (emaFrame < 14 && quality < 2) {
        quality++; resize(); qualityHold = 0; emaFrame = 18;
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
