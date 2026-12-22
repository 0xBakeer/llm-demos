// Event Horizon // Relativistic Sandbox — WebGL2 multi-pass HDR orchestrator & interaction controller.

import {
  clamp,
  lerp,
  v3Add,
  v3Cross,
  v3Dot,
  v3Len,
  v3Normalize,
  v3Scale,
  v3Sub,
  mat4Perspective,
  mat4LookAt,
  mat4Multiply,
  buildCameraBasis,
  buildRolledUp,
  unprojectRay,
  intersectPlane,
} from './math.js';

import {
  FULLSCREEN_VERT,
  BLACK_HOLE_FRAG,
  BLOOM_EXTRACT_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
  GRID_VERT,
  GRID_FRAG,
  STAR_VERT,
  STAR_FRAG,
  PARTICLE_VERT,
  PARTICLE_FRAG,
  JET_VERT,
  JET_FRAG,
  TRAJ_VERT,
  TRAJ_FRAG,
} from './shaders.js';

import {
  createEmptyVAO,
  createQuadVAO,
  createSpacetimeGridVAO,
  createPolarJetVAO,
  createParticleVAO,
  createTrajectoryVAO,
} from './geometry.js';

import {
  RelativisticSandbox,
  MAX_PARTICLES,
  MAX_TRAJ_POINTS,
  STAR_SPECS,
} from './physics.js';

const PALETTE_INDEX = { gold: 0, quasar: 1, crimson: 2 };
const FOV_RAD = (44 * Math.PI) / 180;

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`[${label}] ${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}:VS`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}:FS`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown program link error';
    gl.deleteProgram(prog);
    throw new Error(`[${label}] ${info}`);
  }
  return prog;
}

function createRenderTarget(gl, width, height, useFloat, withDepth) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const internalFormat = useFloat ? gl.RGBA16F : gl.RGBA8;
  const type = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  let depthRb = null;
  if (withDepth) {
    depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
  }

  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);

  if (!complete) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    return null;
  }

  return { fbo, tex, depthRb, width, height };
}

function disposeTarget(gl, target) {
  if (!target) return;
  if (target.fbo) gl.deleteFramebuffer(target.fbo);
  if (target.tex) gl.deleteTexture(target.tex);
  if (target.depthRb) gl.deleteRenderbuffer(target.depthRb);
}

class EventHorizonApp {
  constructor() {
    this.canvas = document.getElementById('gl-canvas');
    this.gl = this.canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!this.gl) {
      document.getElementById('fallback-error').hidden = false;
      throw new Error('WebGL2 context unavailable');
    }

    const gl = this.gl;
    this.floatExt = gl.getExtension('EXT_color_buffer_float');
    this.halfFloatExt = gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('EXT_float_blend');
    this.useFloatHDR = Boolean(this.floatExt || this.halfFloatExt);

    this.sandbox = new RelativisticSandbox();

    // Camera state (damped spherical orbit + subtle horizon roll)
    this.cam = {
      yaw: -0.26,
      pitch: 0.22,
      roll: -0.14,
      dist: 24.4,
      targetYaw: -0.26,
      targetPitch: 0.22,
      targetRoll: -0.14,
      targetDist: 24.4,
      idleDriftPause: 0.0,
      pos: [0, 0, 24.4],
      basis: { forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] },
    };

    // View & control parameters
    this.state = {
      mode: 'orbit',
      starType: 'blue_supergiant',
      palette: 'gold',
      showGrid: false,
      gridOpacity: 0.0,
      showJets: true,
      jetPower: 1.0,
      doppler: true,
      dopplerValue: 1.0,
      slowMo: false,
      spin: 0.78,
      orbitalSpeed: 1.0,
      diskTemp: 1.0,
      uiHidden: false,
    };

    // Pointer / slingshot state
    this.pointer = {
      active: false,
      id: null,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      launchPos: null,
      launchVel: null,
    };

    // Viewport & render targets
    this.canvasW = 1;
    this.canvasH = 1;
    this.renderW = 1;
    this.renderH = 1;
    this.pixelRatio = 1;
    this.sceneRT = null;
    this.bloomA1 = null;
    this.bloomB1 = null;
    this.bloomA2 = null;
    this.bloomB2 = null;

    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.viewProjMat = new Float32Array(16);

    this.initPrograms();
    this.initGeometry();
    this.initUI();
    this.initInput();
    this.resize();

    // Auto-collapse dock on compact viewports so the black hole breathes freely
    if (window.innerWidth < 760) {
      this.setDockCollapsed(true);
    }

    this.lastFrameMs = performance.now();
    this.boundLoop = this.renderFrame.bind(this);
    requestAnimationFrame(this.boundLoop);
  }

  initPrograms() {
    const gl = this.gl;
    this.progBH = createProgram(gl, FULLSCREEN_VERT, BLACK_HOLE_FRAG, 'BlackHole');
    this.progExtract = createProgram(gl, FULLSCREEN_VERT, BLOOM_EXTRACT_FRAG, 'BloomExtract');
    this.progBlur = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, 'Blur');
    this.progComposite = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, 'Composite');
    this.progGrid = createProgram(gl, GRID_VERT, GRID_FRAG, 'SpacetimeGrid');
    this.progStar = createProgram(gl, STAR_VERT, STAR_FRAG, 'StarSprite');
    this.progParticle = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG, 'Particles');
    this.progJet = createProgram(gl, JET_VERT, JET_FRAG, 'PolarJets');
    this.progTraj = createProgram(gl, TRAJ_VERT, TRAJ_FRAG, 'TrajectoryArc');

    this.locBH = {
      res: gl.getUniformLocation(this.progBH, 'uResolution'),
      camPos: gl.getUniformLocation(this.progBH, 'uCamPos'),
      camRight: gl.getUniformLocation(this.progBH, 'uCamRight'),
      camUp: gl.getUniformLocation(this.progBH, 'uCamUp'),
      camFwd: gl.getUniformLocation(this.progBH, 'uCamFwd'),
      tanHalfFov: gl.getUniformLocation(this.progBH, 'uTanHalfFov'),
      viewProj: gl.getUniformLocation(this.progBH, 'uViewProj'),
      time: gl.getUniformLocation(this.progBH, 'uTime'),
      spin: gl.getUniformLocation(this.progBH, 'uSpin'),
      diskTemp: gl.getUniformLocation(this.progBH, 'uDiskTemp'),
      doppler: gl.getUniformLocation(this.progBH, 'uDoppler'),
      jetPower: gl.getUniformLocation(this.progBH, 'uJetPower'),
      burst: gl.getUniformLocation(this.progBH, 'uBurst'),
      palette: gl.getUniformLocation(this.progBH, 'uPalette'),
      hotSpotAngle: gl.getUniformLocation(this.progBH, 'uHotSpotAngle'),
      hotSpotRadius: gl.getUniformLocation(this.progBH, 'uHotSpotRadius'),
      hotSpotIntensity: gl.getUniformLocation(this.progBH, 'uHotSpotIntensity'),
      hdrEncode: gl.getUniformLocation(this.progBH, 'uHdrEncode'),
    };

    this.locExtract = {
      sceneTex: gl.getUniformLocation(this.progExtract, 'uSceneTex'),
      threshold: gl.getUniformLocation(this.progExtract, 'uThreshold'),
      hdrDecode: gl.getUniformLocation(this.progExtract, 'uHdrDecode'),
    };

    this.locBlur = {
      tex: gl.getUniformLocation(this.progBlur, 'uTex'),
      dir: gl.getUniformLocation(this.progBlur, 'uDirection'),
    };

    this.locComp = {
      sceneTex: gl.getUniformLocation(this.progComposite, 'uSceneTex'),
      bloom1: gl.getUniformLocation(this.progComposite, 'uBloom1'),
      bloom2: gl.getUniformLocation(this.progComposite, 'uBloom2'),
      hdrDecode: gl.getUniformLocation(this.progComposite, 'uHdrDecode'),
      exposure: gl.getUniformLocation(this.progComposite, 'uExposure'),
      burst: gl.getUniformLocation(this.progComposite, 'uBurst'),
      time: gl.getUniformLocation(this.progComposite, 'uTime'),
    };

    this.locGrid = {
      viewProj: gl.getUniformLocation(this.progGrid, 'uViewProj'),
      time: gl.getUniformLocation(this.progGrid, 'uTime'),
      spin: gl.getUniformLocation(this.progGrid, 'uSpin'),
      opacity: gl.getUniformLocation(this.progGrid, 'uOpacity'),
      waves: gl.getUniformLocation(this.progGrid, 'uWaves[0]'),
      hdrEncode: gl.getUniformLocation(this.progGrid, 'uHdrEncode'),
    };

    this.locStar = {
      viewProj: gl.getUniformLocation(this.progStar, 'uViewProj'),
      camPos: gl.getUniformLocation(this.progStar, 'uCamPos'),
      camRight: gl.getUniformLocation(this.progStar, 'uCamRight'),
      camUp: gl.getUniformLocation(this.progStar, 'uCamUp'),
      camFwd: gl.getUniformLocation(this.progStar, 'uCamFwd'),
      starPos: gl.getUniformLocation(this.progStar, 'uStarPos'),
      stretchDir: gl.getUniformLocation(this.progStar, 'uStretchDir'),
      stretch: gl.getUniformLocation(this.progStar, 'uStretch'),
      radius: gl.getUniformLocation(this.progStar, 'uRadius'),
      color: gl.getUniformLocation(this.progStar, 'uColor'),
      intensity: gl.getUniformLocation(this.progStar, 'uIntensity'),
      hdrEncode: gl.getUniformLocation(this.progStar, 'uHdrEncode'),
    };

    this.locPart = {
      viewProj: gl.getUniformLocation(this.progParticle, 'uViewProj'),
      camPos: gl.getUniformLocation(this.progParticle, 'uCamPos'),
      viewportH: gl.getUniformLocation(this.progParticle, 'uViewportHeight'),
      pixelRatio: gl.getUniformLocation(this.progParticle, 'uPixelRatio'),
      hdrEncode: gl.getUniformLocation(this.progParticle, 'uHdrEncode'),
    };

    this.locJet = {
      viewProj: gl.getUniformLocation(this.progJet, 'uViewProj'),
      time: gl.getUniformLocation(this.progJet, 'uTime'),
      jetPower: gl.getUniformLocation(this.progJet, 'uJetPower'),
      burst: gl.getUniformLocation(this.progJet, 'uBurst'),
      palette: gl.getUniformLocation(this.progJet, 'uPalette'),
      hdrEncode: gl.getUniformLocation(this.progJet, 'uHdrEncode'),
    };

    this.locTraj = {
      viewProj: gl.getUniformLocation(this.progTraj, 'uViewProj'),
      hdrEncode: gl.getUniformLocation(this.progTraj, 'uHdrEncode'),
    };
  }

  initGeometry() {
    const gl = this.gl;
    this.emptyVAO = createEmptyVAO(gl);
    this.quadMesh = createQuadVAO(gl);
    this.gridMesh = createSpacetimeGridVAO(gl);
    this.jetMesh = createPolarJetVAO(gl);
    this.particleMesh = createParticleVAO(gl, MAX_PARTICLES);
    this.trajMesh = createTrajectoryVAO(gl, MAX_TRAJ_POINTS);
  }

  rebuildRenderTargets() {
    const gl = this.gl;
    disposeTarget(gl, this.sceneRT);
    disposeTarget(gl, this.bloomA1);
    disposeTarget(gl, this.bloomB1);
    disposeTarget(gl, this.bloomA2);
    disposeTarget(gl, this.bloomB2);

    // Try float HDR first; fallback cleanly to scaled RGBA8 if unavailable
    let useFloat = this.useFloatHDR;
    let sceneRT = createRenderTarget(gl, this.renderW, this.renderH, useFloat, true);
    if (!sceneRT && useFloat) {
      useFloat = false;
      this.useFloatHDR = false;
      sceneRT = createRenderTarget(gl, this.renderW, this.renderH, false, true);
    }
    this.sceneRT = sceneRT;
    this.hdrEncode = useFloat ? 1.0 : 0.24;
    this.hdrDecode = useFloat ? 1.0 : 1.0 / 0.24;

    const w1 = Math.max(1, Math.floor(this.renderW / 2));
    const h1 = Math.max(1, Math.floor(this.renderH / 2));
    const w2 = Math.max(1, Math.floor(this.renderW / 4));
    const h2 = Math.max(1, Math.floor(this.renderH / 4));

    this.bloomA1 = createRenderTarget(gl, w1, h1, useFloat, false);
    this.bloomB1 = createRenderTarget(gl, w1, h1, useFloat, false);
    this.bloomA2 = createRenderTarget(gl, w2, h2, useFloat, false);
    this.bloomB2 = createRenderTarget(gl, w2, h2, useFloat, false);
  }

  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvasW = Math.floor(cssW * this.pixelRatio);
    this.canvasH = Math.floor(cssH * this.pixelRatio);

    this.canvas.width = this.canvasW;
    this.canvas.height = this.canvasH;

    // Cap internal raymarch buffer around 1600px wide for silky high-DPI frame rates
    const maxW = 1600;
    const renderScale = Math.min(this.pixelRatio, maxW / cssW, 1.35);
    this.renderW = Math.max(320, Math.floor(cssW * renderScale));
    this.renderH = Math.max(200, Math.floor(cssH * renderScale));

    this.rebuildRenderTargets();
  }

  setDockCollapsed(collapsed) {
    const dock = document.getElementById('control-dock');
    const btn = document.getElementById('dock-collapse-btn');
    dock.classList.toggle('collapsed', collapsed);
    btn.setAttribute('aria-expanded', String(!collapsed));
  }

  setMode(mode) {
    this.state.mode = mode;
    document.body.dataset.mode = mode;
    document.getElementById('mode-orbit').classList.toggle('active', mode === 'orbit');
    document.getElementById('mode-slingshot').classList.toggle('active', mode === 'slingshot');

    const hint = document.getElementById('interaction-hint');
    if (mode === 'slingshot') {
      hint.innerHTML = 'Pull back anywhere to aim &amp; launch &middot; Release to slingshot';
    } else {
      hint.innerHTML = 'Drag to orbit &middot; Scroll to zoom';
      this.sandbox.clearTrajectoryPreview();
    }
    this.updateSlingshotLabel();
  }

  updateSlingshotLabel() {
    const spec = STAR_SPECS[this.state.starType] || STAR_SPECS.blue_supergiant;
    document.getElementById('slingshot-label').textContent =
      `Aiming ${spec.label} — drag & release to launch`;
  }

  setPalette(pal) {
    this.state.palette = pal;
    document.body.dataset.palette = pal;
    document.querySelectorAll('.palette-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.palette === pal);
    });
  }

  applyPreset(preset) {
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === preset);
    });

    this.sandbox.applyPreset(preset);
    this.cam.idleDriftPause = 1.5;

    if (preset === 'tde') {
      this.cam.targetYaw = -0.32;
      this.cam.targetPitch = 0.28;
      this.cam.targetRoll = -0.10;
      this.cam.targetDist = 24.6;
      this.state.showJets = true;
      document.getElementById('toggle-jets').checked = true;
    } else if (preset === 'binary') {
      this.cam.targetYaw = -0.24;
      this.cam.targetPitch = 0.42;
      this.cam.targetRoll = -0.06;
      this.cam.targetDist = 26.2;
      // Show warped spacetime fabric automatically so gravitational wave ripples shine
      this.state.showGrid = true;
      document.getElementById('toggle-grid').checked = true;
    } else if (preset === 'storm') {
      this.cam.targetYaw = 0.14;
      this.cam.targetPitch = 0.30;
      this.cam.targetRoll = -0.12;
      this.cam.targetDist = 27.0;
      this.state.showJets = true;
      document.getElementById('toggle-jets').checked = true;
    } else {
      this.cam.targetYaw = -0.26;
      this.cam.targetPitch = 0.22;
      this.cam.targetRoll = -0.14;
      this.cam.targetDist = 24.4;
    }
  }

  setUIHidden(hidden) {
    this.state.uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
  }

  resetCamera() {
    this.cam.targetYaw = -0.26;
    this.cam.targetPitch = 0.22;
    this.cam.targetRoll = -0.14;
    this.cam.targetDist = 24.4;
    this.cam.idleDriftPause = 0.0;
  }

  initUI() {
    const dock = document.getElementById('control-dock');
    document.getElementById('dock-collapse-btn').addEventListener('click', () => {
      this.setDockCollapsed(!dock.classList.contains('collapsed'));
    });

    document.getElementById('mode-orbit').addEventListener('click', () => this.setMode('orbit'));
    document.getElementById('mode-slingshot').addEventListener('click', () => this.setMode('slingshot'));

    document.querySelectorAll('.star-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.state.starType = chip.dataset.star;
        document.querySelectorAll('.star-chip').forEach((c) => {
          c.classList.toggle('active', c === chip);
        });
        this.updateSlingshotLabel();
      });
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.applyPreset(btn.dataset.preset));
    });

    document.getElementById('toggle-grid').addEventListener('change', (e) => {
      this.state.showGrid = e.target.checked;
    });
    document.getElementById('toggle-jets').addEventListener('change', (e) => {
      this.state.showJets = e.target.checked;
    });
    document.getElementById('toggle-doppler').addEventListener('change', (e) => {
      this.state.doppler = e.target.checked;
    });
    document.getElementById('toggle-slowmo').addEventListener('change', (e) => {
      this.state.slowMo = e.target.checked;
    });

    document.getElementById('slider-spin').addEventListener('input', (e) => {
      this.state.spin = parseFloat(e.target.value);
      this.sandbox.spin = this.state.spin;
    });
    document.getElementById('slider-speed').addEventListener('input', (e) => {
      this.state.orbitalSpeed = parseFloat(e.target.value);
    });
    document.getElementById('slider-temp').addEventListener('input', (e) => {
      this.state.diskTemp = parseFloat(e.target.value);
    });

    document.querySelectorAll('.palette-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setPalette(btn.dataset.palette));
    });

    document.getElementById('hide-ui-btn').addEventListener('click', () => this.setUIHidden(true));
    document.getElementById('restore-ui-btn').addEventListener('click', () => this.setUIHidden(false));
    document.getElementById('reset-cam-btn').addEventListener('click', () => this.resetCamera());

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'h') this.setUIHidden(!this.state.uiHidden);
      else if (k === 'g') {
        this.state.showGrid = !this.state.showGrid;
        document.getElementById('toggle-grid').checked = this.state.showGrid;
      } else if (k === 'j') {
        this.state.showJets = !this.state.showJets;
        document.getElementById('toggle-jets').checked = this.state.showJets;
      } else if (k === 'd') {
        this.state.doppler = !this.state.doppler;
        document.getElementById('toggle-doppler').checked = this.state.doppler;
      } else if (k === ' ') {
        e.preventDefault();
        this.state.slowMo = !this.state.slowMo;
        document.getElementById('toggle-slowmo').checked = this.state.slowMo;
      } else if (k === '1') this.applyPreset('tde');
      else if (k === '2') this.applyPreset('binary');
      else if (k === '3') this.applyPreset('storm');
      else if (k === '4') this.applyPreset('quiescent');
    });
  }

  // Maps screen pointer coords to a 3D launch point on a slightly tilted orbital plane facing the view
  screenToLaunchPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / Math.max(rect.height, 1)) * 2;
    const aspect = rect.width / Math.max(rect.height, 1);
    const ray = unprojectRay(nx, ny, aspect, FOV_RAD, this.cam.basis);

    // Intersect plane gently pitched (~28°) between equatorial disk and camera view
    const planeNormal = v3Normalize([
      -this.cam.basis.forward[0] * 0.28,
      0.92,
      -this.cam.basis.forward[2] * 0.28,
    ]);
    let hit = intersectPlane(this.cam.pos, ray, planeNormal, 0.0);
    if (!hit) {
      hit = intersectPlane(this.cam.pos, ray, v3Scale(this.cam.basis.forward, -1), 0.0);
    }
    if (!hit) return [6.5, 0.6, 4.0];

    const dist = v3Len(hit);
    if (dist < 3.4) {
      v3Scale(v3Normalize(hit), 3.4, hit);
    } else if (dist > 13.5) {
      v3Scale(v3Normalize(hit), 13.5, hit);
    }
    return hit;
  }

  computeLaunchVelocity(startPos, startX, startY, currX, currY) {
    const rect = this.canvas.getBoundingClientRect();
    const dx = (startX - currX) / Math.max(rect.height * 0.34, 100);
    const dy = (currY - startY) / Math.max(rect.height * 0.34, 100);
    const dragMag = Math.hypot(dx, dy);

    if (dragMag < 0.03) {
      // Gentle default tangential velocity if user taps without pulling
      const r = Math.hypot(startPos[0], startPos[2]);
      return [(startPos[2] / Math.max(r, 0.5)) * 0.85, 0.05, (-startPos[0] / Math.max(r, 0.5)) * 0.85];
    }

    const scale = clamp(dragMag * 1.45, 0.2, 2.35) / dragMag;
    const vx = this.cam.basis.right[0] * dx * scale + this.cam.basis.up[0] * dy * scale;
    const vy = this.cam.basis.right[1] * dx * scale + this.cam.basis.up[1] * dy * scale;
    const vz = this.cam.basis.right[2] * dx * scale + this.cam.basis.up[2] * dy * scale;
    return [vx, vy, vz];
  }

  initInput() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.canvas.setPointerCapture(e.pointerId);
      this.pointer.active = true;
      this.pointer.id = e.pointerId;
      this.pointer.startX = e.clientX;
      this.pointer.startY = e.clientY;
      this.pointer.currX = e.clientX;
      this.pointer.currY = e.clientY;

      if (this.state.mode === 'slingshot') {
        const pos = this.screenToLaunchPoint(e.clientX, e.clientY);
        const vel = this.computeLaunchVelocity(pos, e.clientX, e.clientY, e.clientX, e.clientY);
        this.pointer.launchPos = pos;
        this.pointer.launchVel = vel;
        this.sandbox.updateTrajectoryPreview(pos, vel);
      } else {
        this.cam.idleDriftPause = 4.5;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pointer.active || e.pointerId !== this.pointer.id) return;
      const dx = e.clientX - this.pointer.currX;
      const dy = e.clientY - this.pointer.currY;
      this.pointer.currX = e.clientX;
      this.pointer.currY = e.clientY;

      if (this.state.mode === 'orbit') {
        this.cam.targetYaw -= dx * 0.0056;
        this.cam.targetPitch = clamp(this.cam.targetPitch + dy * 0.0048, -1.36, 1.36);
        this.cam.idleDriftPause = 4.5;
      } else if (this.pointer.launchPos) {
        const vel = this.computeLaunchVelocity(
          this.pointer.launchPos,
          this.pointer.startX,
          this.pointer.startY,
          e.clientX,
          e.clientY
        );
        this.pointer.launchVel = vel;
        this.sandbox.updateTrajectoryPreview(this.pointer.launchPos, vel);
      }
    });

    const endPointer = (e) => {
      if (!this.pointer.active || e.pointerId !== this.pointer.id) return;
      if (this.state.mode === 'slingshot' && this.pointer.launchPos && this.pointer.launchVel) {
        this.sandbox.spawnStar(this.state.starType, this.pointer.launchPos, this.pointer.launchVel, {
          stripScale: 1.5,
          radiusScale: 1.05,
        });
        this.sandbox.emitWave(this.pointer.launchPos[0], this.pointer.launchPos[2], 0.35);
        this.sandbox.clearTrajectoryPreview();
      }
      this.pointer.active = false;
      this.pointer.id = null;
      this.pointer.launchPos = null;
      this.pointer.launchVel = null;
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.targetDist = clamp(this.cam.targetDist + e.deltaY * 0.015, 10.0, 40.0);
      this.cam.idleDriftPause = 3.5;
    }, { passive: false });
  }

  updateCamera(realDt) {
    if (this.cam.idleDriftPause > 0) {
      this.cam.idleDriftPause = Math.max(0, this.cam.idleDriftPause - realDt);
    } else if (!this.pointer.active && this.state.mode === 'orbit') {
      this.cam.targetYaw += realDt * 0.036;
    }

    const damp = 1.0 - Math.exp(-realDt * 7.2);
    this.cam.yaw = lerp(this.cam.yaw, this.cam.targetYaw, damp);
    this.cam.pitch = lerp(this.cam.pitch, this.cam.targetPitch, damp);
    this.cam.roll = lerp(this.cam.roll, this.cam.targetRoll, damp);
    this.cam.dist = lerp(this.cam.dist, this.cam.targetDist, damp);

    const cp = Math.cos(this.cam.pitch);
    const sp = Math.sin(this.cam.pitch);
    const sy = Math.sin(this.cam.yaw);
    const cy = Math.cos(this.cam.yaw);

    this.cam.pos[0] = this.cam.dist * cp * sy;
    this.cam.pos[1] = this.cam.dist * sp;
    this.cam.pos[2] = this.cam.dist * cp * cy;

    const rolledUp = buildRolledUp(this.cam.yaw, this.cam.pitch, this.cam.roll);
    const target = [0, 0, 0];
    this.cam.basis = buildCameraBasis(this.cam.pos, target, rolledUp);

    const aspect = this.renderW / Math.max(this.renderH, 1);
    mat4Perspective(FOV_RAD, aspect, 0.25, 160.0, this.projMat);
    mat4LookAt(this.cam.pos, target, rolledUp, this.viewMat);
    mat4Multiply(this.projMat, this.viewMat, this.viewProjMat);
  }

  renderFrame(nowMs) {
    const gl = this.gl;
    const rawDt = Math.min((nowMs - this.lastFrameMs) * 0.001, 0.05);
    this.lastFrameMs = nowMs;

    const timeScale = (this.state.slowMo ? 0.2 : 1.0) * this.state.orbitalSpeed;
    const simDt = Math.max(0.0005, rawDt * timeScale);

    // Smooth visual transitions for toggles
    const uiEase = 1.0 - Math.exp(-rawDt * 6.5);
    this.state.gridOpacity = lerp(this.state.gridOpacity, this.state.showGrid ? 1.0 : 0.0, uiEase);
    this.state.jetPower = lerp(this.state.jetPower, this.state.showJets ? 1.0 : 0.0, uiEase);
    this.state.dopplerValue = lerp(this.state.dopplerValue, this.state.doppler ? 1.0 : 0.0, uiEase);

    this.updateCamera(rawDt);
    this.sandbox.step(simDt, this.state.showJets);

    const palIdx = PALETTE_INDEX[this.state.palette] ?? 0;
    const tanHalfFov = Math.tan(FOV_RAD * 0.5);

    // ----- PASS 1: Raymarched Black Hole + Milky Way + Einstein Lensing + Accretion Disk -----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneRT.fbo);
    gl.viewport(0, 0, this.renderW, this.renderH);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.progBH);
    gl.uniform2f(this.locBH.res, this.renderW, this.renderH);
    gl.uniform3fv(this.locBH.camPos, this.cam.pos);
    gl.uniform3fv(this.locBH.camRight, this.cam.basis.right);
    gl.uniform3fv(this.locBH.camUp, this.cam.basis.up);
    gl.uniform3fv(this.locBH.camFwd, this.cam.basis.forward);
    gl.uniform1f(this.locBH.tanHalfFov, tanHalfFov);
    gl.uniformMatrix4fv(this.locBH.viewProj, false, this.viewProjMat);
    gl.uniform1f(this.locBH.time, this.sandbox.simTime);
    gl.uniform1f(this.locBH.spin, this.state.spin);
    gl.uniform1f(this.locBH.diskTemp, this.state.diskTemp);
    gl.uniform1f(this.locBH.doppler, this.state.dopplerValue);
    gl.uniform1f(this.locBH.jetPower, this.state.jetPower);
    gl.uniform1f(this.locBH.burst, this.sandbox.burst);
    gl.uniform1i(this.locBH.palette, palIdx);
    gl.uniform1f(this.locBH.hotSpotAngle, this.sandbox.hotSpotAngle);
    gl.uniform1f(this.locBH.hotSpotRadius, this.sandbox.hotSpotRadius);
    gl.uniform1f(this.locBH.hotSpotIntensity, this.sandbox.hotSpotIntensity);
    gl.uniform1f(this.locBH.hdrEncode, this.hdrEncode);

    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Depth-tested additive overlays (front passes over shadow; back occludes behind shadow!)
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    // ----- PASS 2: 3D Warped Spacetime Fabric Grid -----
    if (this.state.gridOpacity > 0.01) {
      gl.useProgram(this.progGrid);
      gl.uniformMatrix4fv(this.locGrid.viewProj, false, this.viewProjMat);
      gl.uniform1f(this.locGrid.time, this.sandbox.simTime);
      gl.uniform1f(this.locGrid.spin, this.state.spin);
      gl.uniform1f(this.locGrid.opacity, this.state.gridOpacity);
      gl.uniform4fv(this.locGrid.waves, this.sandbox.waveUniformData);
      gl.uniform1f(this.locGrid.hdrEncode, this.hdrEncode);

      gl.bindVertexArray(this.gridMesh.vao);
      gl.drawArrays(gl.LINES, 0, this.gridMesh.count);
    }

    // ----- PASS 3: 3D Helical Polar Jet Filaments -----
    if (this.state.jetPower > 0.01) {
      gl.useProgram(this.progJet);
      gl.uniformMatrix4fv(this.locJet.viewProj, false, this.viewProjMat);
      gl.uniform1f(this.locJet.time, this.sandbox.simTime);
      gl.uniform1f(this.locJet.jetPower, this.state.jetPower);
      gl.uniform1f(this.locJet.burst, this.sandbox.burst);
      gl.uniform1i(this.locJet.palette, palIdx);
      gl.uniform1f(this.locJet.hdrEncode, this.hdrEncode);

      gl.bindVertexArray(this.jetMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.jetMesh.count);
    }

    // ----- PASS 4: GPU Tidal Disruption Plasma Particles & Crystalline Debris -----
    gl.useProgram(this.progParticle);
    gl.uniformMatrix4fv(this.locPart.viewProj, false, this.viewProjMat);
    gl.uniform3fv(this.locPart.camPos, this.cam.pos);
    gl.uniform1f(this.locPart.viewportH, this.renderH);
    gl.uniform1f(this.locPart.pixelRatio, this.renderH / Math.max(window.innerHeight, 1));
    gl.uniform1f(this.locPart.hdrEncode, this.hdrEncode);

    gl.bindVertexArray(this.particleMesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleMesh.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sandbox.particleData);
    gl.drawArrays(gl.POINTS, 0, MAX_PARTICLES);

    // ----- PASS 5: Stretched Volumetric Star Cores & Coronas -----
    if (this.sandbox.stars.length > 0) {
      gl.useProgram(this.progStar);
      gl.uniformMatrix4fv(this.locStar.viewProj, false, this.viewProjMat);
      gl.uniform3fv(this.locStar.camPos, this.cam.pos);
      gl.uniform3fv(this.locStar.camRight, this.cam.basis.right);
      gl.uniform3fv(this.locStar.camUp, this.cam.basis.up);
      gl.uniform3fv(this.locStar.camFwd, this.cam.basis.forward);
      gl.uniform1f(this.locStar.hdrEncode, this.hdrEncode);
      gl.bindVertexArray(this.quadMesh.vao);

      for (const s of this.sandbox.stars) {
        const sizeScale = s.radius * (0.52 + 0.48 * clamp(s.health, 0.15, 1.0));
        gl.uniform3f(this.locStar.starPos, s.x, s.y, s.z);
        gl.uniform3fv(this.locStar.stretchDir, s.stretchDir);
        gl.uniform1f(this.locStar.stretch, s.stretch);
        gl.uniform1f(this.locStar.radius, sizeScale);
        gl.uniform3fv(this.locStar.color, s.color);
        gl.uniform1f(this.locStar.intensity, s.intensity * (0.7 + 0.45 * Math.min(s.stretch - 1.0, 2.0)));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // ----- PASS 6: Slingshot Aiming Preview Arc (always visible guide + glowing trajectory beads) -----
    if (this.sandbox.trajCount > 1) {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.progTraj);
      gl.uniformMatrix4fv(this.locTraj.viewProj, false, this.viewProjMat);
      gl.uniform1f(this.locTraj.hdrEncode, this.hdrEncode);

      gl.bindVertexArray(this.trajMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trajMesh.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sandbox.trajData.subarray(0, this.sandbox.trajCount * 7));
      gl.drawArrays(gl.LINE_STRIP, 0, this.sandbox.trajCount);

      // Glowing bead markers along the trajectory arc + brighter ghost star at launch anchor
      gl.useProgram(this.progStar);
      gl.uniformMatrix4fv(this.locStar.viewProj, false, this.viewProjMat);
      gl.uniform3fv(this.locStar.camPos, this.cam.pos);
      gl.uniform3fv(this.locStar.camRight, this.cam.basis.right);
      gl.uniform3fv(this.locStar.camUp, this.cam.basis.up);
      gl.uniform3fv(this.locStar.camFwd, this.cam.basis.forward);
      gl.uniform1f(this.locStar.hdrEncode, this.hdrEncode);
      gl.uniform3f(this.locStar.stretchDir, 1, 0, 0);
      gl.uniform1f(this.locStar.stretch, 1.0);
      gl.bindVertexArray(this.quadMesh.vao);

      for (let i = 4; i < this.sandbox.trajCount; i += 5) {
        const b = i * 7;
        const alpha = this.sandbox.trajData[b + 6];
        gl.uniform3f(this.locStar.starPos, this.sandbox.trajData[b], this.sandbox.trajData[b + 1], this.sandbox.trajData[b + 2]);
        gl.uniform1f(this.locStar.radius, 0.085);
        gl.uniform3f(this.locStar.color, this.sandbox.trajData[b + 3], this.sandbox.trajData[b + 4], this.sandbox.trajData[b + 5]);
        gl.uniform1f(this.locStar.intensity, 1.15 * alpha);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      if (this.pointer.launchPos) {
        const spec = STAR_SPECS[this.state.starType] || STAR_SPECS.blue_supergiant;
        gl.uniform3fv(this.locStar.starPos, this.pointer.launchPos);
        gl.uniform1f(this.locStar.radius, spec.radius * 1.25);
        gl.uniform3fv(this.locStar.color, spec.color);
        gl.uniform1f(this.locStar.intensity, 2.25);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // ----- PASS 7: Dual-Level Separable Gaussian Bloom -----
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVAO);

    // Threshold extract -> bloomA1
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA1.fbo);
    gl.viewport(0, 0, this.bloomA1.width, this.bloomA1.height);
    gl.useProgram(this.progExtract);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
    gl.uniform1i(this.locExtract.sceneTex, 0);
    gl.uniform1f(this.locExtract.threshold, 0.94);
    gl.uniform1f(this.locExtract.hdrDecode, this.hdrDecode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Blur Level 1 (H -> V)
    gl.useProgram(this.progBlur);
    gl.uniform1i(this.locBlur.tex, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB1.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA1.tex);
    gl.uniform2f(this.locBlur.dir, 1.0 / this.bloomA1.width, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA1.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB1.tex);
    gl.uniform2f(this.locBlur.dir, 0.0, 1.0 / this.bloomA1.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Blur Level 2 (wide glow halo)
    gl.viewport(0, 0, this.bloomA2.width, this.bloomA2.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB2.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA1.tex);
    gl.uniform2f(this.locBlur.dir, 1.6 / this.bloomA2.width, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA2.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB2.tex);
    gl.uniform2f(this.locBlur.dir, 0.0, 1.6 / this.bloomA2.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Second wide pass on level 2 for silky Interstellar corona
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB2.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA2.tex);
    gl.uniform2f(this.locBlur.dir, 2.4 / this.bloomA2.width, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA2.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB2.tex);
    gl.uniform2f(this.locBlur.dir, 0.0, 2.4 / this.bloomA2.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ----- PASS 8: Final Composite + ACES Filmic Tone Mapping -----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvasW, this.canvasH);
    gl.useProgram(this.progComposite);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
    gl.uniform1i(this.locComp.sceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA1.tex);
    gl.uniform1i(this.locComp.bloom1, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA2.tex);
    gl.uniform1i(this.locComp.bloom2, 2);

    gl.uniform1f(this.locComp.hdrDecode, this.hdrDecode);
    gl.uniform1f(this.locComp.exposure, 0.92);
    gl.uniform1f(this.locComp.burst, this.sandbox.burst);
    gl.uniform1f(this.locComp.time, this.sandbox.simTime);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    requestAnimationFrame(this.boundLoop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    new EventHorizonApp();
  } catch (err) {
    console.error('Event Horizon initialization failed:', err);
    const el = document.getElementById('fallback-error');
    if (el) el.hidden = false;
  }
});
