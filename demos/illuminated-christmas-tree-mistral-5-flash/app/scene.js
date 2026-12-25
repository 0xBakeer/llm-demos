(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Illuminated Christmas Tree — native WebGL 2, procedural everything.
  // ---------------------------------------------------------------------------

  const canvas = document.getElementById('scene');
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  });

  if (!gl) {
    document.body.style.background = 'radial-gradient(circle at 50% 42%, #17243d 0%, #070b16 48%, #03050d 100%)';
    return;
  }

  const TAU = Math.PI * 2;
  const PI = Math.PI;
  const MAX_LIGHTS = 20;

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm3 = (a) => {
    const l = len3(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  function makeRng(seed) {
    let s = seed >>> 0;
    return function rng() {
      s += 0x6D2B79F5;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rng = makeRng(0x51F15EED);
  const rand = () => rng();
  const randRange = (a, b) => a + (b - a) * rng();
  const randInt = (a, b) => Math.floor(randRange(a, b + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];

  function hash2(x, y) {
    let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  function noise2(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }

  function fbm2(x, y, octaves = 4) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      value += amp * noise2(x * freq, y * freq);
      freq *= 2.03;
      amp *= 0.5;
    }
    return value;
  }

  function catmullRom(points, samplesPerSegment = 8) {
    if (points.length < 2) return points.slice();
    const out = [];
    const pts = [points[0], ...points, points[points.length - 1]];
    for (let i = 1; i < pts.length - 2; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2];
      for (let s = 0; s < samplesPerSegment; s++) {
        const t = s / samplesPerSegment;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3)
        ]);
      }
    }
    out.push(points[points.length - 1].slice());
    return out;
  }

  function cubicBezier(p0, p1, p2, p3, samples = 12) {
    const out = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const u = 1 - t;
      out.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        u * u * u * p0[2] + 3 * u * u * t * p1[2] + 3 * u * t * t * p2[2] + t * t * t * p3[2]
      ]);
    }
    return out;
  }

  function curveTangent(points, i) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    return norm3(sub3(b, a));
  }

  function cumulativeLengths(points) {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + len3(sub3(points[i], points[i - 1])));
    }
    return lengths;
  }

  function pointAtLength(points, lengths, target) {
    const total = lengths[lengths.length - 1];
    const d = clamp(target, 0, total);
    let i = 1;
    while (i < lengths.length && lengths[i] < d) i++;
    if (i >= lengths.length) return points[points.length - 1].slice();
    const t = (d - lengths[i - 1]) / Math.max(0.00001, lengths[i] - lengths[i - 1]);
    return lerp3(points[i - 1], points[i], t);
  }

  // ---------------------------------------------------------------------------
  // Small column-major matrix helpers.
  // ---------------------------------------------------------------------------

  function mat4Perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }

  function mat4LookAt(eye, center, up) {
    const z = norm3(sub3(eye, center));
    const x = norm3(cross3(up, z));
    const y = cross3(z, x);
    const out = new Float32Array(16);
    out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
    out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
    out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
    out[12] = -dot3(x, eye);
    out[13] = -dot3(y, eye);
    out[14] = -dot3(z, eye);
    out[15] = 1;
    return out;
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4RotationY(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new Float32Array([
      c, 0, -s, 0,
      0, 1, 0, 0,
      s, 0, c, 0,
      0, 0, 0, 1
    ]);
  }

  function mat4Translation(x, y, z) {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      x, y, z, 1
    ]);
  }

  // ---------------------------------------------------------------------------
  // GL helpers.
  // ---------------------------------------------------------------------------

  const extColorFloat = gl.getExtension('EXT_color_buffer_float');
  const extFloatBlend = gl.getExtension('EXT_float_blend');
  const extAniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const useFloatTargets = !!extColorFloat;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile failed: ' + log);
    }
    return shader;
  }

  function createProgram(vsSource, fsSource) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSource);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error('Program link failed: ' + log);
    }
    const uniforms = new Map();
    return {
      program,
      use() { gl.useProgram(program); },
      loc(name) {
        if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
        return uniforms.get(name);
      }
    };
  }

  function createTextureFromCanvas(source, options = {}) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, options.flipY !== false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (extAniso) {
      const max = gl.getParameter(extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // ---------------------------------------------------------------------------
  // Procedural textures: feathery spruce sprays, snow frosting, and bark.
  // ---------------------------------------------------------------------------

  function makeFoliageTextures() {
    const S = 512;
    const colorCanvas = makeCanvas(S, S);
    const snowCanvas = makeCanvas(S, S);
    const ctx = colorCanvas.getContext('2d');
    const sctx = snowCanvas.getContext('2d');
    const r = makeRng(0xA11CE);
    const rr = (a, b) => a + (b - a) * r();
    const cx = S * 0.5;
    const cy = S * 0.5;

    ctx.clearRect(0, 0, S, S);
    sctx.clearRect(0, 0, S, S);
    ctx.lineCap = 'round';
    sctx.lineCap = 'round';

    const greens = [
      '#05170e', '#082012', '#0b2a18', '#0f341e', '#133f25',
      '#184a2c', '#1e5633', '#25623a', '#2d6e42', '#0d2e1c', '#092416'
    ];
    const snowBlues = ['#dce9ff', '#c9dcff', '#eef6ff', '#b9d2f2', '#ffffff'];

    // Soft dark heart so overlapping tufts read as volume, not separate cards.
    const heart = ctx.createRadialGradient(cx, cy, 8, cx, cy, 165);
    heart.addColorStop(0.0, 'rgba(5, 22, 13, 0.04)');
    heart.addColorStop(0.45, 'rgba(8, 31, 18, 0.02)');
    heart.addColorStop(1.0, 'rgba(7, 26, 15, 0.0)');
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.arc(cx, cy, 165, 0, TAU);
    ctx.fill();

    for (let i = 0; i < 320; i++) {
      const ang = r() * TAU;
      const rad = rr(0, 120);
      ctx.globalAlpha = rr(0.008, 0.025);
      ctx.fillStyle = greens[Math.floor(r() * greens.length)];
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, rr(5, 26), rr(2, 9), ang, 0, TAU);
      ctx.fill();
    }

    function needle(angle, startR, length, width, alpha, color, snow) {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const x0 = cx + ca * startR;
      const y0 = cy + sa * startR;
      const x1 = cx + ca * (startR + length);
      const y1 = cy + sa * (startR + length);
      const bend = rr(-0.18, 0.18) * length;
      const mx = (x0 + x1) * 0.5 + Math.cos(angle + PI * 0.5) * bend;
      const my = (y0 + y1) * 0.5 + Math.sin(angle + PI * 0.5) * bend;

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(mx, my, x1, y1);
      ctx.stroke();

      if (snow) {
        sctx.globalAlpha = alpha * rr(0.45, 0.95);
        sctx.strokeStyle = snowBlues[Math.floor(r() * snowBlues.length)];
        sctx.lineWidth = width + rr(0.3, 1.1);
        sctx.beginPath();
        sctx.moveTo(x0, y0 - 1.5);
        sctx.quadraticCurveTo(mx, my - 1.8, x1, y1 - 1.6);
        sctx.stroke();
      }
    }

    // Radial needle tuft: no long central stem, just a feathery bottlebrush.
    for (let i = 0; i < 1500; i++) {
      const angle = r() * TAU;
      const startR = rr(0, 34);
      const length = rr(45, 215) * (1.0 - 0.18 * (startR / 34));
      const width = rr(0.6, 1.8);
      const alpha = rr(0.30, 0.82);
      const color = greens[Math.floor(r() * greens.length)];
      const snow = Math.sin(angle) < -0.12 && r() < 0.70;
      needle(angle, startR, length, width, alpha, color, snow);

      const branches = r() < 0.72 ? 2 : 1;
      for (let b = 0; b < branches; b++) {
        const bt = rr(0.35, 0.78);
        const bx = cx + Math.cos(angle) * (startR + length * bt);
        const by = cy + Math.sin(angle) * (startR + length * bt);
        const ba = angle + rr(-0.55, 0.55);
        const bl = length * rr(0.18, 0.42);
        const bStart = Math.hypot(bx - cx, by - cy);
        needle(ba, bStart, bl, width * rr(0.5, 0.9), alpha * rr(0.55, 0.95), color, snow && r() < 0.55);
      }
    }

    // Fine bright tips.
    for (let i = 0; i < 320; i++) {
      const angle = r() * TAU;
      const startR = rr(30, 95);
      const length = rr(25, 105);
      needle(angle, startR, length, rr(0.6, 1.4), rr(0.45, 0.9), greens[Math.floor(r() * greens.length)], Math.sin(angle) < -0.1 && r() < 0.8);
    }

    // Snow resting on the upper half of the tuft.
    for (let i = 0; i < 100; i++) {
      const angle = rr(PI * 1.05, PI * 1.95);
      const rad = rr(35, 190);
      sctx.globalAlpha = rr(0.20, 0.60);
      sctx.fillStyle = snowBlues[Math.floor(r() * snowBlues.length)];
      sctx.beginPath();
      sctx.ellipse(cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad, rr(2, 9), rr(1, 3.5), angle, 0, TAU);
      sctx.fill();
    }

    ctx.globalAlpha = 1;
    sctx.globalAlpha = 1;

    // Directional bough spray for the main branches: fine needles, no solid heart.
    const BW = 1024;
    const BH = 256;
    const boughColorCanvas = makeCanvas(BW, BH);
    const boughSnowCanvas = makeCanvas(BW, BH);
    const bctx = boughColorCanvas.getContext('2d');
    const bsctx = boughSnowCanvas.getContext('2d');
    bctx.clearRect(0, 0, BW, BH);
    bsctx.clearRect(0, 0, BW, BH);
    bctx.lineCap = 'round';
    bsctx.lineCap = 'round';
    const bx0 = 24;
    const bx1 = BW - 24;
    const by = BH * 0.5;

    bctx.globalAlpha = 0.50;
    bctx.strokeStyle = 'rgba(54, 36, 22, 0.9)';
    bctx.lineWidth = 2.0;
    bctx.beginPath();
    bctx.moveTo(bx0, by);
    bctx.bezierCurveTo(BW * 0.3, by - 2, BW * 0.7, by + 2, bx1, by);
    bctx.stroke();

    for (let i = 0; i < 760; i++) {
      const t = Math.pow(r(), 0.90);
      const x = bx0 + t * (bx1 - bx0);
      const y = by + Math.sin(t * 8.0) * 3.0;
      const side = r() < 0.5 ? -1 : 1;
      const angle = side * rr(0.15, 1.25);
      const len = rr(15, 82) * (1.0 - 0.35 * t);
      bctx.globalAlpha = rr(0.025, 0.075);
      bctx.strokeStyle = greens[Math.floor(r() * greens.length)];
      bctx.lineWidth = rr(2, 6);
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.quadraticCurveTo(
        x + Math.cos(angle) * len * 0.5,
        y + Math.sin(angle) * len * 0.5,
        x + Math.cos(angle) * len,
        y + Math.sin(angle) * len
      );
      bctx.stroke();
    }

    function boughNeedle(x, y, angle, len, width, alpha, color, snow) {
      const x2 = x + Math.cos(angle) * len;
      const y2 = y + Math.sin(angle) * len;
      const mx = x + Math.cos(angle) * len * 0.5;
      const my = y + Math.sin(angle) * len * 0.5 + Math.sin(angle) * 2.5;
      bctx.globalAlpha = alpha;
      bctx.strokeStyle = color;
      bctx.lineWidth = width;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.quadraticCurveTo(mx, my, x2, y2);
      bctx.stroke();
      if (snow) {
        bsctx.globalAlpha = alpha * rr(0.40, 0.90);
        bsctx.strokeStyle = snowBlues[Math.floor(r() * snowBlues.length)];
        bsctx.lineWidth = width + rr(0.3, 1.0);
        bsctx.beginPath();
        bsctx.moveTo(x, y - 1.2);
        bsctx.quadraticCurveTo(mx, my - 1.5, x2, y2 - 1.3);
        bsctx.stroke();
      }
    }

    for (let i = 0; i < 2500; i++) {
      const t = Math.pow(r(), 0.88);
      const x = bx0 + t * (bx1 - bx0);
      const y = by + Math.sin(t * 8.0) * 3.0;
      const side = r() < 0.5 ? -1 : 1;
      const angle = side * rr(0.22, 1.18);
      const taper = 1.0 - 0.38 * t;
      const len = rr(24, 108) * taper * (0.75 + 0.25 * Math.sin(t * PI));
      const width = rr(0.9, 2.4);
      const alpha = rr(0.45, 0.95);
      const color = greens[Math.floor(r() * greens.length)];
      const snow = side < 0 && r() < 0.62;
      boughNeedle(x, y, angle, len, width, alpha, color, snow);

      const branches = r() < 0.75 ? 2 : 1;
      for (let b = 0; b < branches; b++) {
        const bt = rr(0.35, 0.80);
        const bx = x + Math.cos(angle) * len * bt;
        const byy = y + Math.sin(angle) * len * bt;
        const ba = angle + side * rr(0.20, 0.70) * (r() < 0.5 ? -1 : 1);
        const bl = len * rr(0.20, 0.45);
        boughNeedle(bx, byy, ba, bl, width * rr(0.5, 0.9), alpha * rr(0.55, 0.90), color, snow && r() < 0.55);
      }
    }

    for (let i = 0; i < 520; i++) {
      const t = rr(0.45, 1.0);
      const x = bx0 + t * (bx1 - bx0);
      const y = by + Math.sin(t * 8.0) * 3.0;
      const side = r() < 0.5 ? -1 : 1;
      const angle = side * rr(0.15, 1.0);
      const len = rr(18, 70) * (1.0 - 0.30 * t);
      boughNeedle(x, y, angle, len, rr(0.8, 1.8), rr(0.55, 1.0), greens[Math.floor(r() * greens.length)], side < 0 && r() < 0.80);
    }

    for (let i = 0; i < 190; i++) {
      const t = rr(0.10, 0.98);
      const x = bx0 + t * (bx1 - bx0);
      const y = by - rr(15, 88) * (1.0 - 0.25 * t);
      bsctx.globalAlpha = rr(0.25, 0.70);
      bsctx.fillStyle = snowBlues[Math.floor(r() * snowBlues.length)];
      bsctx.beginPath();
      bsctx.ellipse(x, y, rr(2, 8), rr(1, 3), rr(-0.4, 0.4), 0, TAU);
      bsctx.fill();
    }

    bctx.globalAlpha = 1;
    bsctx.globalAlpha = 1;

    return {
      color: createTextureFromCanvas(colorCanvas, { flipY: true }),
      snow: createTextureFromCanvas(snowCanvas, { flipY: true }),
      boughColor: createTextureFromCanvas(boughColorCanvas, { flipY: true }),
      boughSnow: createTextureFromCanvas(boughSnowCanvas, { flipY: true })
    };
  }

  function makeBarkTexture() {
    const W = 256;
    const H = 512;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    const r = makeRng(0xBA44);
    const rr = (a, b) => a + (b - a) * r();

    ctx.fillStyle = '#24150e';
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 150; i++) {
      const x = rr(-20, W + 20);
      const w = rr(1, 9);
      const shade = Math.floor(rr(18, 74));
      ctx.strokeStyle = `rgba(${shade + 22}, ${Math.floor(shade * 0.62) + 8}, ${Math.floor(shade * 0.38) + 4}, ${rr(0.18, 0.62)})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, -10);
      for (let y = 0; y <= H + 20; y += 24) {
        ctx.lineTo(x + Math.sin(y * 0.035 + i) * rr(2, 8) + rr(-2, 2), y);
      }
      ctx.stroke();
    }

    for (let i = 0; i < 70; i++) {
      const x = rr(0, W);
      const y = rr(0, H);
      ctx.strokeStyle = `rgba(8, 4, 2, ${rr(0.25, 0.7)})`;
      ctx.lineWidth = rr(1, 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rr(-18, 18), y + rr(8, 42));
      ctx.stroke();
    }

    for (let i = 0; i < 900; i++) {
      const v = Math.floor(rr(30, 100));
      ctx.fillStyle = `rgba(${v}, ${Math.floor(v * 0.62)}, ${Math.floor(v * 0.4)}, ${rr(0.08, 0.3)})`;
      ctx.fillRect(rr(0, W), rr(0, H), rr(1, 3), rr(1, 5));
    }

    return createTextureFromCanvas(c, { flipY: true, repeat: true });
  }

  const foliageTextures = makeFoliageTextures();
  const barkTexture = makeBarkTexture();

  // ---------------------------------------------------------------------------
  // Geometry construction helpers. Everything is generated at runtime.
  // ---------------------------------------------------------------------------

  function newArrays() {
    return { pos: [], norm: [], uv: [], col: [] };
  }

  function pushVert(a, p, n, uv, c) {
    a.pos.push(p[0], p[1], p[2]);
    a.norm.push(n[0], n[1], n[2]);
    a.uv.push(uv[0], uv[1]);
    a.col.push(c[0], c[1], c[2]);
  }

  function faceNormal(p0, p1, p2) {
    return norm3(cross3(sub3(p1, p0), sub3(p2, p0)));
  }

  function addTri(a, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2, c0, c1, c2) {
    pushVert(a, p0, n0, uv0, c0);
    pushVert(a, p1, n1, uv1, c1);
    pushVert(a, p2, n2, uv2, c2);
  }

  function addQuad(a, p0, p1, p2, p3, n0, n1, n2, n3, uv0, uv1, uv2, uv3, c0, c1, c2, c3) {
    addTri(a, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2, c0, c1, c2);
    addTri(a, p0, p2, p3, n0, n2, n3, uv0, uv2, uv3, c0, c2, c3);
  }

  function addTube(a, points, radii, sides, color, opts = {}) {
    const n = points.length;
    if (n < 2) return;
    const lengths = cumulativeLengths(points);
    const total = Math.max(0.00001, lengths[n - 1]);
    const rings = [];
    let prevSide = null;

    for (let i = 0; i < n; i++) {
      const t = curveTangent(points, i);
      let side;
      if (prevSide) {
        side = sub3(prevSide, mul3(t, dot3(prevSide, t)));
        if (len3(side) < 0.0001) side = cross3(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
        side = norm3(side);
      } else {
        const ref = Math.abs(t[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
        side = norm3(cross3(t, ref));
      }
      const up = norm3(cross3(side, t));
      prevSide = side;
      const ring = [];
      const radius = typeof radii === 'function' ? radii(i / (n - 1)) : (Array.isArray(radii) ? radii[i] : radii);
      for (let j = 0; j < sides; j++) {
        const ang = (j / sides) * TAU;
        const nrm = norm3(add3(mul3(side, Math.cos(ang)), mul3(up, Math.sin(ang))));
        const p = add3(points[i], mul3(nrm, radius));
        const uv = [j / sides, (lengths[i] / total) * (opts.vScale || 1)];
        const c = typeof color === 'function' ? color(i / (n - 1), j / sides) : color;
        ring.push({ p, n: nrm, uv, c });
      }
      rings.push(ring);
    }

    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const j2 = (j + 1) % sides;
        const A = rings[i][j];
        const B = rings[i][j2];
        const C = rings[i + 1][j2];
        const D = rings[i + 1][j];
        addQuad(a, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.uv, B.uv, C.uv, D.uv, A.c, B.c, C.c, D.c);
      }
    }

    if (opts.capStart) {
      const t = curveTangent(points, 0);
      const c = typeof color === 'function' ? color(0, 0) : color;
      const center = points[0];
      for (let j = 0; j < sides; j++) {
        const j2 = (j + 1) % sides;
        const A = rings[0][j];
        const B = rings[0][j2];
        addTri(a, center, B.p, A.p, mul3(t, -1), mul3(t, -1), mul3(t, -1), [0.5, 0.5], B.uv, A.uv, c, B.c, A.c);
      }
    }
    if (opts.capEnd) {
      const t = curveTangent(points, n - 1);
      const c = typeof color === 'function' ? color(1, 0) : color;
      const center = points[n - 1];
      for (let j = 0; j < sides; j++) {
        const j2 = (j + 1) % sides;
        const A = rings[n - 1][j];
        const B = rings[n - 1][j2];
        addTri(a, center, A.p, B.p, t, t, t, [0.5, 0.5], A.uv, B.uv, c, A.c, B.c);
      }
    }
  }

  function addSphere(a, center, radius, segs, rings, color) {
    const grid = [];
    for (let lat = 0; lat <= rings; lat++) {
      const theta = (lat / rings) * PI;
      const sy = Math.cos(theta);
      const sr = Math.sin(theta);
      const row = [];
      for (let lon = 0; lon <= segs; lon++) {
        const phi = (lon / segs) * TAU;
        const n = [sr * Math.cos(phi), sy, sr * Math.sin(phi)];
        row.push({
          p: add3(center, mul3(n, radius)),
          n,
          uv: [lon / segs, lat / rings],
          c: typeof color === 'function' ? color(lat / rings, lon / segs) : color
        });
      }
      grid.push(row);
    }
    for (let lat = 0; lat < rings; lat++) {
      for (let lon = 0; lon < segs; lon++) {
        const A = grid[lat][lon];
        const B = grid[lat][lon + 1];
        const C = grid[lat + 1][lon + 1];
        const D = grid[lat + 1][lon];
        addQuad(a, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.uv, B.uv, C.uv, D.uv, A.c, B.c, C.c, D.c);
      }
    }
  }

  function rotateYPoint(p, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
  }

  function addBox(a, center, size, rotY, color, uvScale = 1) {
    const hx = size[0] * 0.5;
    const hy = size[1] * 0.5;
    const hz = size[2] * 0.5;
    const faces = [
      { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] }
    ];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const f of faces) {
      const n = rotateYPoint(f.n, rotY);
      const ps = f.v.map((p) => add3(center, rotateYPoint(p, rotY)));
      const cs = typeof color === 'function' ? color(f.n) : color;
      addQuad(
        a,
        ps[0], ps[1], ps[2], ps[3],
        n, n, n, n,
        [uvs[0][0] * uvScale, uvs[0][1] * uvScale],
        [uvs[1][0] * uvScale, uvs[1][1] * uvScale],
        [uvs[2][0] * uvScale, uvs[2][1] * uvScale],
        [uvs[3][0] * uvScale, uvs[3][1] * uvScale],
        cs, cs, cs, cs
      );
    }
  }

  function addLathe(a, profile, segs, color, capBottom = false, capTop = false) {
    const rings = [];
    for (let i = 0; i < profile.length; i++) {
      const prev = profile[Math.max(0, i - 1)];
      const next = profile[Math.min(profile.length - 1, i + 1)];
      const dr = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const nl = Math.hypot(dy, dr) || 1;
      const nr = dy / nl;
      const ny = -dr / nl;
      const ring = [];
      for (let j = 0; j <= segs; j++) {
        const phi = (j / segs) * TAU;
        const cp = Math.cos(phi);
        const sp = Math.sin(phi);
        const n = norm3([nr * cp, ny, nr * sp]);
        ring.push({
          p: [profile[i][0] * cp, profile[i][1], profile[i][0] * sp],
          n,
          uv: [j / segs, i / (profile.length - 1)],
          c: typeof color === 'function' ? color(i / (profile.length - 1), j / segs) : color
        });
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const A = rings[i][j];
        const B = rings[i][j + 1];
        const C = rings[i + 1][j + 1];
        const D = rings[i + 1][j];
        addQuad(a, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.uv, B.uv, C.uv, D.uv, A.c, B.c, C.c, D.c);
      }
    }
    if (capBottom) {
      const c = typeof color === 'function' ? color(0, 0) : color;
      const center = [0, profile[0][1], 0];
      for (let j = 0; j < segs; j++) {
        const A = rings[0][j];
        const B = rings[0][j + 1];
        addTri(a, center, B.p, A.p, [0, -1, 0], [0, -1, 0], [0, -1, 0], [0.5, 0.5], B.uv, A.uv, c, B.c, A.c);
      }
    }
    if (capTop) {
      const c = typeof color === 'function' ? color(1, 0) : color;
      const center = [0, profile[profile.length - 1][1], 0];
      const last = rings[rings.length - 1];
      for (let j = 0; j < segs; j++) {
        const A = last[j];
        const B = last[j + 1];
        addTri(a, center, A.p, B.p, [0, 1, 0], [0, 1, 0], [0, 1, 0], [0.5, 0.5], A.uv, B.uv, c, A.c, B.c);
      }
    }
  }

  function starPerimeter(outerR, innerR, points = 5) {
    const out = [];
    for (let i = 0; i < points * 2; i++) {
      const ang = -PI / 2 + (i / (points * 2)) * TAU;
      const r = i % 2 === 0 ? outerR : innerR;
      out.push([Math.cos(ang) * r, Math.sin(ang) * r, 0]);
    }
    return out;
  }

  function addStar(a, outerR, innerR, thickness, color, rotY = 0) {
    const per = starPerimeter(outerR, innerR, 5).map((p) => rotateYPoint(p, rotY));
    const frontZ = thickness * 0.32;
    const backZ = -thickness * 0.32;
    const frontCenter = rotateYPoint([0, 0, thickness], rotY);
    const backCenter = rotateYPoint([0, 0, -thickness], rotY);
    const front = per.map((p) => [p[0], p[1], frontZ]);
    const back = per.map((p) => [p[0], p[1], backZ]);
    const c = color;

    for (let i = 0; i < per.length; i++) {
      const j = (i + 1) % per.length;
      let n = faceNormal(frontCenter, front[i], front[j]);
      if (n[2] < 0) n = mul3(n, -1);
      addTri(a, frontCenter, front[i], front[j], n, n, n, [0.5, 0.5], [0, 0], [1, 0], c, c, c);

      n = faceNormal(backCenter, back[j], back[i]);
      if (n[2] > 0) n = mul3(n, -1);
      addTri(a, backCenter, back[j], back[i], n, n, n, [0.5, 0.5], [0, 0], [1, 0], c, c, c);

      const sn = faceNormal(front[i], back[i], back[j]);
      addQuad(a, front[i], back[i], back[j], front[j], sn, sn, sn, sn, [0, 0], [0, 1], [1, 1], [1, 0], c, c, c, c);
    }
  }

  function addRibbonDrape(a, points, width, color, upHint = [0, 1, 0]) {
    if (points.length < 2) return;
    const lengths = cumulativeLengths(points);
    const total = Math.max(0.00001, lengths[lengths.length - 1]);
    const rows = [];
    for (let i = 0; i < points.length; i++) {
      const t = curveTangent(points, i);
      let side0 = cross3(t, upHint);
      if (len3(side0) < 0.001) side0 = cross3(t, [1, 0, 0]);
      side0 = norm3(side0);
      const n0 = norm3(cross3(side0, t));
      const twist = Math.sin((i / Math.max(1, points.length - 1)) * PI * 2.0 + 0.7) * 0.85;
      const side = norm3(add3(mul3(side0, Math.cos(twist)), mul3(n0, Math.sin(twist))));
      const n = norm3(cross3(side, t));
      const w = typeof width === 'function' ? width(i / (points.length - 1)) : width;
      const c = typeof color === 'function' ? color(i / (points.length - 1)) : color;
      const u = lengths[i] / total;
      rows.push({
        l: add3(points[i], mul3(side, -w * 0.5)),
        r: add3(points[i], mul3(side, w * 0.5)),
        n,
        uvL: [u, 0],
        uvR: [u, 1],
        c
      });
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const A = rows[i];
      const B = rows[i + 1];
      addQuad(a, A.l, A.r, B.r, B.l, A.n, A.n, B.n, B.n, A.uvL, A.uvR, B.uvR, B.uvL, A.c, A.c, B.c, B.c);
    }
  }

  function addRibbonLoop(a, center, rx, ry, planeAngle, width, color) {
    const e1 = [Math.cos(planeAngle), 0, Math.sin(planeAngle)];
    const e2 = [0, 1, 0];
    const pts = [];
    const N = 28;
    for (let i = 0; i <= N; i++) {
      const ang = (i / N) * TAU;
      pts.push(add3(center, add3(mul3(e1, Math.cos(ang) * rx), mul3(e2, Math.sin(ang) * ry))));
    }
    const rows = [];
    for (let i = 0; i < pts.length; i++) {
      const t = curveTangent(pts, i);
      let radial = sub3(pts[i], center);
      radial = sub3(radial, mul3(t, dot3(radial, t)));
      if (len3(radial) < 0.0001) radial = e1;
      radial = norm3(radial);
      const n = norm3(cross3(radial, t));
      const w = typeof width === 'function' ? width(i / (pts.length - 1)) : width;
      rows.push({
        l: add3(pts[i], mul3(radial, -w * 0.5)),
        r: add3(pts[i], mul3(radial, w * 0.5)),
        n,
        uvL: [i / (pts.length - 1), 0],
        uvR: [i / (pts.length - 1), 1],
        c: color
      });
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const A = rows[i];
      const B = rows[i + 1];
      addQuad(a, A.l, A.r, B.r, B.l, A.n, A.n, B.n, B.n, A.uvL, A.uvR, B.uvR, B.uvL, A.c, A.c, B.c, B.c);
    }
  }

  function addPineconeMesh(a) {
    const brown = [0.20, 0.10, 0.045];
    const brownLight = [0.36, 0.20, 0.09];
    for (let row = 0; row < 6; row++) {
      const y = -0.20 + row * 0.072;
      const radius = 0.145 * (1 - row / 7.2) + 0.018;
      const count = 7;
      const offset = row * 0.47;
      for (let i = 0; i < count; i++) {
        const ang = offset + (i / count) * TAU;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const base = [ca * radius, y, sa * radius];
        const tip = [ca * (radius + 0.065), y - 0.035, sa * (radius + 0.065)];
        const left = [Math.cos(ang - 0.32) * radius * 0.82, y + 0.025, Math.sin(ang - 0.32) * radius * 0.82];
        const right = [Math.cos(ang + 0.32) * radius * 0.82, y + 0.025, Math.sin(ang + 0.32) * radius * 0.82];
        const n = norm3([ca, 0.45, sa]);
        const c = row % 2 === 0 ? brown : brownLight;
        addTri(a, base, left, tip, n, n, n, [0, 0], [0.3, 0.5], [0.6, 1], c, c, c);
        addTri(a, base, tip, right, n, n, n, [0, 0], [0.6, 1], [1, 0.5], c, c, c);
      }
    }
    addTube(a, [[0, -0.23, 0], [0, 0.24, 0]], [0.025, 0.012], 5, [0.16, 0.08, 0.035], { capStart: true, capEnd: true });
  }

  function addBellMesh(a) {
    const gold = [0.82, 0.52, 0.13];
    const profile = [
      [0.20, 0.00], [0.235, 0.035], [0.225, 0.085], [0.18, 0.16],
      [0.125, 0.235], [0.08, 0.30], [0.055, 0.345], [0.0, 0.36]
    ];
    addLathe(a, profile, 18, gold, false, true);
    addSphere(a, [0, 0.025, 0], 0.052, 10, 7, [0.55, 0.32, 0.07]);
    const loop = [];
    for (let i = 0; i <= 18; i++) {
      const ang = (i / 18) * TAU;
      loop.push([Math.cos(ang) * 0.045, 0.385 + Math.sin(ang) * 0.045, 0]);
    }
    addTube(a, loop, 0.012, 5, gold, { capStart: true, capEnd: true });
  }

  function addCandyCaneMesh(a) {
    const ctrl = [
      [0, 0, 0], [0, 0.28, 0], [0, 0.56, 0], [0.015, 0.76, 0],
      [0.10, 0.88, 0], [0.23, 0.90, 0], [0.33, 0.82, 0], [0.36, 0.68, 0]
    ];
    const pts = catmullRom(ctrl, 7);
    const radii = pts.map((_, i) => {
      const t = i / (pts.length - 1);
      return 0.038 * (1 - 0.35 * smoothstep(0.82, 1.0, t)) * (1 - 0.25 * smoothstep(0.0, 0.08, t));
    });
    addTube(a, pts, radii, 8, [0.92, 0.92, 0.88], { capStart: true, capEnd: true, vScale: 1 });
  }

  function addIcicleMesh(a) {
    const pts = [
      [0, 0, 0], [0.012, -0.18, 0.004], [0.02, -0.42, 0.008],
      [0.012, -0.68, 0.004], [0, -1.0, 0]
    ];
    const radii = [0.055, 0.045, 0.032, 0.016, 0.001];
    addTube(a, pts, radii, 6, [0.72, 0.86, 1.0], { capStart: true, capEnd: true });
  }

  function addDistantPine(a, x, z, height, radius, seed) {
    const r = makeRng(seed);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const baseY = groundHeight(x, z) - 0.05;
    const layers = 9;
    const dark = [0.025, 0.055, 0.045];
    const mid = [0.035, 0.075, 0.060];
    const snow = [0.34, 0.44, 0.58];
    for (let layer = 0; layer < layers; layer++) {
      const t = layer / (layers - 1);
      const y = baseY + t * height * 0.82;
      const lr = radius * Math.pow(1 - t, 0.82) * rr(0.82, 1.12) + 0.08;
      const lh = height * rr(0.14, 0.22);
      const segs = 12;
      const bottom = [];
      const top = [];
      for (let j = 0; j < segs; j++) {
        const ang = (j / segs) * TAU + layer * 0.31;
        const jag = rr(0.72, 1.18);
        bottom.push([x + Math.cos(ang) * lr * jag, y + rr(-0.08, 0.08), z + Math.sin(ang) * lr * jag]);
        top.push([x + Math.cos(ang) * lr * 0.28, y + lh, z + Math.sin(ang) * lr * 0.28]);
      }
      for (let j = 0; j < segs; j++) {
        const j2 = (j + 1) % segs;
        const c0 = layer % 2 === 0 ? dark : mid;
        const c1 = mix3(c0, snow, rr(0.25, 0.60));
        const n = norm3([bottom[j][0] - x, 0.4, bottom[j][2] - z]);
        addTri(a, bottom[j], bottom[j2], top[j2], n, n, n, [0, 0], [1, 0], [1, 1], c0, c0, c1);
        addTri(a, bottom[j], top[j2], top[j], n, n, n, [0, 0], [1, 1], [0, 1], c0, c1, c1);
      }
    }
    const tipY = baseY + height * 0.98;
    addTri(a, [x - 0.08, tipY - height * 0.12, z], [x + 0.08, tipY - height * 0.12, z], [x, tipY, z], [0, 0.4, 0], [0, 0.4, 0], [0, 1, 0], [0, 0], [1, 0], [0.5, 1], dark, dark, snow);
  }

  // ---------------------------------------------------------------------------
  // The winter clearing and the spruce itself.
  // ---------------------------------------------------------------------------

  function groundHeight(x, z) {
    const r = Math.hypot(x, z);
    let h = 0.10 * fbm2(x * 0.16 + 7.3, z * 0.16 - 2.1, 4);
    h += 0.035 * fbm2(x * 0.55 - 3.0, z * 0.55 + 8.0, 3);
    h += 0.30 * Math.exp(-(r * r) / (6.0 * 6.0));
    h += 0.12 * Math.exp(-Math.pow((r - 4.8) / 3.0, 2)) * (0.55 + 0.45 * Math.sin(Math.atan2(z, x) * 3.0 + 1.2));
    h += 0.05 * Math.sin(x * 0.7) * Math.cos(z * 0.6) * smoothstep(8, 20, r);
    return h - 0.08;
  }

  function groundNormal(x, z) {
    const e = 0.14;
    const hL = groundHeight(x - e, z);
    const hR = groundHeight(x + e, z);
    const hD = groundHeight(x, z - e);
    const hU = groundHeight(x, z + e);
    return norm3([hL - hR, 2 * e, hD - hU]);
  }

  const TREE_Y0 = groundHeight(0, 0);
  const TREE_HEIGHT = 10.8;
  const STAR_Y = TREE_Y0 + 11.0;

  function treeEnvelope(localY) {
    const t = clamp((localY - 0.7) / (10.4 - 0.7), 0, 1);
    return 0.22 + 4.75 * Math.pow(1 - t, 0.78);
  }

  const scene = {
    ground: newArrays(),
    bark: newArrays(),
    core: newArrays(),
    distant: newArrays(),
    ribbons: newArrays(),
    star: newArrays(),
    foliage: [],
    boughs: [],
    needles: [],
    ornaments: [],
    gifts: [],
    pinecones: [],
    bells: [],
    canes: [],
    icicles: [],
    bulbs: [],
    snow: [],
    threads: [],
    lightProbes: [],
    branchSamples: [],
    twigSamples: [],
    stats: {}
  };

  function buildGround() {
    const a = scene.ground;
    const N = 300;
    const extent = 110;
    const step = (extent * 2) / N;
    const white = [1, 1, 1];
    for (let i = 0; i < N; i++) {
      const x0 = -extent + i * step;
      const x1 = x0 + step;
      for (let j = 0; j < N; j++) {
        const z0 = -extent + j * step;
        const z1 = z0 + step;
        const p00 = [x0, groundHeight(x0, z0), z0];
        const p10 = [x1, groundHeight(x1, z0), z0];
        const p11 = [x1, groundHeight(x1, z1), z1];
        const p01 = [x0, groundHeight(x0, z1), z1];
        const n00 = groundNormal(x0, z0);
        const n10 = groundNormal(x1, z0);
        const n11 = groundNormal(x1, z1);
        const n01 = groundNormal(x0, z1);
        addQuad(
          a, p00, p10, p11, p01,
          n00, n10, n11, n01,
          [x0 * 0.08, z0 * 0.08], [x1 * 0.08, z0 * 0.08], [x1 * 0.08, z1 * 0.08], [x0 * 0.08, z1 * 0.08],
          white, white, white, white
        );
      }
    }
  }

  function rotateAroundAxis(v, axis, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return add3(
      add3(mul3(v, c), mul3(cross3(axis, v), s)),
      mul3(axis, dot3(axis, v) * (1 - c))
    );
  }

  function axesFromEuler(rx, ry, rz, sx, sy, sz) {
    function rot(p) {
      let x = p[0], y = p[1], z = p[2];
      let c = Math.cos(rx), s = Math.sin(rx);
      let ny = y * c - z * s;
      let nz = y * s + z * c;
      y = ny; z = nz;
      c = Math.cos(ry); s = Math.sin(ry);
      let nx = x * c + z * s;
      nz = -x * s + z * c;
      x = nx; z = nz;
      c = Math.cos(rz); s = Math.sin(rz);
      nx = x * c - y * s;
      ny = x * s + y * c;
      return [nx, ny, z];
    }
    return {
      x: mul3(rot([1, 0, 0]), sx),
      y: mul3(rot([0, 1, 0]), sy),
      z: mul3(rot([0, 0, 1]), sz)
    };
  }

  const foliageTints = [
    [0.64, 0.80, 0.68],
    [0.74, 0.88, 0.74],
    [0.58, 0.74, 0.66],
    [0.84, 0.84, 0.74],
    [0.64, 0.78, 0.86],
    [0.70, 0.80, 0.62]
  ];

  const needleColors = [
    [0.013, 0.045, 0.020],
    [0.018, 0.065, 0.031],
    [0.022, 0.085, 0.039],
    [0.016, 0.058, 0.041],
    [0.026, 0.098, 0.044],
    [0.010, 0.039, 0.026],
    [0.019, 0.071, 0.052]
  ];

  function addNeedlesAlongCurve(points, length, tierT, isTwig, scale = 1) {
    const spacing = isTwig ? 0.035 : 0.045;
    const count = Math.max(4, Math.round(length / spacing));
    for (let i = 0; i < count; i++) {
      const s = (i + 0.5) / count;
      const idx = clamp(Math.floor(s * (points.length - 1)), 0, points.length - 1);
      const p = points[idx];
      const tan = curveTangent(points, idx);
      const radial = Math.hypot(p[0], p[2]);
      const env = Math.max(0.1, treeEnvelope(p[1] - TREE_Y0));
      const outward = clamp(radial / env, 0, 1.35);

      let side = cross3(tan, [0, 1, 0]);
      if (len3(side) < 0.01) side = [1, 0, 0];
      side = norm3(side);
      const up2 = norm3(cross3(side, tan));
      const outwardDir = norm3([p[0], 0, p[2]]);
      const per = isTwig ? 3 : 4;

      for (let k = 0; k < per; k++) {
        const phi = rand() * TAU;
        const radialDir = add3(mul3(side, Math.cos(phi)), mul3(up2, Math.sin(phi)));
        let dir = norm3(add3(
          add3(mul3(radialDir, randRange(0.65, 1.0)), mul3(tan, randRange(0.05, 0.35))),
          mul3(outwardDir, randRange(0.05, 0.30))
        ));
        dir = norm3(add3(dir, [0, randRange(-0.25, 0.25), 0]));

        const len = (isTwig ? randRange(0.08, 0.18) : randRange(0.12, 0.24)) * scale;
        const wid = randRange(0.018, 0.038);
        let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
        if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
        sideN = norm3(sideN);
        const snow = clamp(
          (dir[1] > 0 ? 0.12 : 0.0) + outward * 0.22 * rand() + randRange(-0.06, 0.10),
          0, 0.55
        );
        const baseColor = pick(needleColors);
        const color = [
          baseColor[0] * randRange(0.80, 1.20),
          baseColor[1] * randRange(0.80, 1.20),
          baseColor[2] * randRange(0.80, 1.20)
        ];
        scene.needles.push({
          base: p,
          dir,
          side: sideN,
          length: len,
          width: wid,
          snow,
          bend: randRange(0.10, 0.40),
          color
        });
      }
    }
  }

  function buildTree() {
    const bark = scene.bark;
    const barkColor = (u, v) => {
      const n = 0.78 + 0.42 * hash2(u * 17.3 + 2.0, v * 9.1 + 5.0);
      return [n, n * 0.91, n * 0.82];
    };

    // Trunk: a gently leaning, tapered column with deep bark.
    const trunkPts = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const y = TREE_Y0 + lerp(-0.35, 10.55, u);
      trunkPts.push([
        Math.sin(u * 5.2 + 0.4) * 0.055 * (1 - u * 0.5),
        y,
        Math.cos(u * 4.1 + 1.1) * 0.045 * (1 - u * 0.5)
      ]);
    }
    addTube(bark, trunkPts, (u) => lerp(0.46, 0.035, Math.pow(u, 0.72)), 22, barkColor, { vScale: 7.0, capStart: true });

    // Root flares disappearing into the snow.
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * TAU + randRange(-0.2, 0.2);
      const reach = randRange(0.8, 1.55);
      const end = [Math.cos(ang) * reach, groundHeight(Math.cos(ang) * reach, Math.sin(ang) * reach) + 0.02, Math.sin(ang) * reach];
      const mid = [Math.cos(ang) * reach * 0.45, TREE_Y0 + 0.10, Math.sin(ang) * reach * 0.45];
      const pts = catmullRom([[0, TREE_Y0 - 0.12, 0], mid, end], 5);
      addTube(bark, pts, (u) => lerp(0.17, 0.025, u), 6, barkColor, { vScale: 2.0, capEnd: true });
    }

    const tiers = 14;
    for (let tier = 0; tier < tiers; tier++) {
      const t = tier / (tiers - 1);
      const localY = lerp(1.45, 9.95, t) + randRange(-0.10, 0.10);
      const env = treeEnvelope(localY);
      const count = Math.max(5, Math.round(lerp(16, 7, t) + randRange(-1, 1)));
      const angleOffset = tier * 2.399963 + randRange(-0.22, 0.22);

      for (let b = 0; b < count; b++) {
        const angle = angleOffset + (b / count) * TAU + randRange(-0.13, 0.13);
        const length = env * randRange(0.82, 1.24) * (1 - 0.08 * t);
        const startR = 0.14 + 0.10 * (1 - t);
        const start = [Math.cos(angle) * startR, TREE_Y0 + localY, Math.sin(angle) * startR];
        const droop = lerp(0.72, 0.24, t) * randRange(0.72, 1.28);
        const upward = lerp(0.26, 0.06, t) * randRange(0.55, 1.35);
        const bend = randRange(-0.20, 0.20);
        const a1 = angle + bend * 0.35;
        const a2 = angle + bend * 0.85;
        const a3 = angle + bend * 1.25;
        const p1 = [start[0] + Math.cos(a1) * length * 0.30, start[1] + upward, start[2] + Math.sin(a1) * length * 0.30];
        const p2 = [start[0] + Math.cos(a2) * length * 0.68, start[1] + upward * 0.34 - droop * 0.30, start[2] + Math.sin(a2) * length * 0.68];
        const p3 = [start[0] + Math.cos(a3) * length, start[1] - droop, start[2] + Math.sin(a3) * length];
        const pts = cubicBezier(start, p1, p2, p3, 11);

        addTube(bark, pts, (u) => lerp(0.072 * (1 - 0.35 * t), 0.010, u), 5, barkColor, { vScale: 2.4 });

        for (let i = 0; i < pts.length; i += 2) {
          scene.branchSamples.push({
            pos: pts[i],
            tangent: curveTangent(pts, i),
            localY: pts[i][1] - TREE_Y0,
            radial: Math.hypot(pts[i][0], pts[i][2]),
            tier: t,
            branchLength: length
          });
        }

        addNeedlesAlongCurve(pts, length, t, false);

        const twigCount = Math.max(3, Math.round(lerp(9, 4, t) + randRange(-1, 1)));
        for (let k = 0; k < twigCount; k++) {
          const s = randRange(0.20, 0.94);
          const idx = clamp(Math.floor(s * (pts.length - 1)), 1, pts.length - 2);
          const base = pts[idx];
          const tan = curveTangent(pts, idx);
          let side = cross3(tan, [0, 1, 0]);
          if (len3(side) < 0.01) side = [Math.cos(angle + PI / 2), 0, Math.sin(angle + PI / 2)];
          side = norm3(side);
          const sideSign = k % 2 === 0 ? 1 : -1;
          const twigLen = length * randRange(0.15, 0.34) * (1.12 - s * 0.38);
          const dir = norm3(add3(
            add3(mul3(tan, 0.35), mul3(side, sideSign * randRange(0.65, 1.05))),
            [0, randRange(-0.30, -0.04), 0]
          ));
          const tp0 = base;
          const tp1 = add3(base, add3(mul3(dir, twigLen * 0.45), [0, 0.045, 0]));
          const tp2 = add3(base, add3(mul3(dir, twigLen * 0.80), [0, -0.055, 0]));
          const tp3 = add3(base, add3(mul3(dir, twigLen), [0, -0.12 - randRange(0, 0.12), 0]));
          const tpts = cubicBezier(tp0, tp1, tp2, tp3, 5);
          addTube(bark, tpts, (u) => lerp(0.021, 0.0035, u), 4, barkColor, { vScale: 1.4 });
          for (let i = 0; i < tpts.length; i++) {
            scene.twigSamples.push({
              pos: tpts[i],
              tangent: curveTangent(tpts, i),
              localY: tpts[i][1] - TREE_Y0,
              radial: Math.hypot(tpts[i][0], tpts[i][2]),
              tier: t
            });
          }
          addNeedlesAlongCurve(tpts, twigLen, t, true);
        }
      }
    }

    // Inner filler needles block see-through gaps behind the outer shell.
    for (let i = 0; i < 18000; i++) {
      const localY = randRange(1.0, 10.2);
      const env = treeEnvelope(localY);
      const angle = rand() * TAU;
      const r = env * randRange(0.40, 0.72);
      const p = [Math.cos(angle) * r, TREE_Y0 + localY, Math.sin(angle) * r];
      const outwardDir = norm3([p[0], 0, p[2]]);
      for (let k = 0; k < 2; k++) {
        const dir = norm3(add3(
          mul3(outwardDir, randRange(0.30, 0.90)),
          [randRange(-0.45, 0.45), randRange(-0.40, 0.30), randRange(-0.45, 0.45)]
        ));
        const len = randRange(0.08, 0.16);
        const wid = randRange(0.012, 0.024);
        let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
        if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
        sideN = norm3(sideN);
        const baseColor = pick(needleColors);
        scene.needles.push({
          base: p, dir, side: sideN, length: len, width: wid,
          snow: 0.0, bend: randRange(0.15, 0.45),
          color: [
            baseColor[0] * randRange(0.55, 0.85),
            baseColor[1] * randRange(0.55, 0.85),
            baseColor[2] * randRange(0.55, 0.85)
          ]
        });
      }
    }

    // Dense low boughs around the skirt.
    for (let i = 0; i < 12000; i++) {
      const localY = randRange(1.10, 3.00);
      const env = treeEnvelope(localY);
      const angle = rand() * TAU;
      const r = env * randRange(0.72, 1.04);
      const p = [Math.cos(angle) * r, TREE_Y0 + localY, Math.sin(angle) * r];
      const outward = norm3([p[0], 0, p[2]]);
      for (let k = 0; k < 3; k++) {
        const dir = norm3(add3(
          mul3(outward, randRange(0.40, 1.00)),
          [randRange(-0.40, 0.40), randRange(-0.70, -0.10), randRange(-0.40, 0.40)]
        ));
        const len = randRange(0.10, 0.24);
        const wid = randRange(0.016, 0.034);
        let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
        if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
        sideN = norm3(sideN);
        const baseColor = pick(needleColors);
        const snow = dir[1] > 0.10 && rand() < 0.30 ? randRange(0.20, 0.50) : 0.0;
        scene.needles.push({
          base: p, dir, side: sideN, length: len, width: wid,
          snow, bend: randRange(0.20, 0.55),
          color: [
            baseColor[0] * randRange(0.90, 1.25),
            baseColor[1] * randRange(0.90, 1.25),
            baseColor[2] * randRange(0.90, 1.25)
          ]
        });
      }
    }

    // Low sweeping skirt boughs that settle over the gifts.
    for (let i = 0; i < 44; i++) {
      const angle = (i / 34) * TAU + randRange(-0.08, 0.08);
      const localY = randRange(1.05, 1.95);
      const env = treeEnvelope(localY);
      const length = env * randRange(0.92, 1.18);
      const startR = 0.16;
      const start = [Math.cos(angle) * startR, TREE_Y0 + localY, Math.sin(angle) * startR];
      const droop = randRange(1.05, 1.75);
      const upward = randRange(0.10, 0.30);
      const bend = randRange(-0.25, 0.25);
      const a1 = angle + bend * 0.30;
      const a2 = angle + bend * 0.80;
      const a3 = angle + bend * 1.20;
      const p1 = [start[0] + Math.cos(a1) * length * 0.28, start[1] + upward, start[2] + Math.sin(a1) * length * 0.28];
      const p2 = [start[0] + Math.cos(a2) * length * 0.65, start[1] + upward * 0.30 - droop * 0.35, start[2] + Math.sin(a2) * length * 0.65];
      const tipX = start[0] + Math.cos(a3) * length;
      const tipZ = start[2] + Math.sin(a3) * length;
      const tipY = Math.max(groundHeight(tipX, tipZ) + 0.18, start[1] - droop);
      const p3 = [tipX, tipY, tipZ];
      const pts = cubicBezier(start, p1, p2, p3, 13);
      addTube(bark, pts, (u) => lerp(0.060, 0.008, u), 5, barkColor, { vScale: 2.0 });
      addNeedlesAlongCurve(pts, length, 0, false, 1.25);
      for (let si = 0; si < pts.length; si += 2) {
        scene.branchSamples.push({
          pos: pts[si],
          tangent: curveTangent(pts, si),
          localY: pts[si][1] - TREE_Y0,
          radial: Math.hypot(pts[si][0], pts[si][2]),
          tier: 0,
          branchLength: length
        });
      }
      for (let k = 3; k < pts.length; k += 2) {
        const p = pts[k];
        const outward = norm3([p[0], 0, p[2]]);
        for (let n = 0; n < 6; n++) {
          const dir = norm3(add3(
            mul3(outward, randRange(0.30, 0.90)),
            [randRange(-0.50, 0.50), randRange(-0.90, -0.20), randRange(-0.50, 0.50)]
          ));
          const len = randRange(0.10, 0.24);
          const wid = randRange(0.014, 0.030);
          let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
          if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
          sideN = norm3(sideN);
          const baseColor = pick(needleColors);
          scene.needles.push({
            base: p, dir, side: sideN, length: len, width: wid,
            snow: randRange(0.0, 0.25), bend: randRange(0.20, 0.50),
            color: [
              baseColor[0] * randRange(0.80, 1.20),
              baseColor[1] * randRange(0.80, 1.20),
              baseColor[2] * randRange(0.80, 1.20)
            ]
          });
        }
      }
    }

    // Hanging fringe that softens the bottom edge of the inner mass.
    for (let i = 0; i < 1200; i++) {
      const angle = rand() * TAU;
      const localY = randRange(1.55, 2.35);
      const env = treeEnvelope(localY);
      const r = env * randRange(0.82, 1.05);
      const p = [Math.cos(angle) * r, TREE_Y0 + localY, Math.sin(angle) * r];
      const outward = norm3([p[0], 0, p[2]]);
      for (let k = 0; k < 4; k++) {
        const dir = norm3(add3(
          mul3(outward, randRange(0.20, 0.80)),
          [randRange(-0.40, 0.40), randRange(-1.00, -0.30), randRange(-0.40, 0.40)]
        ));
        const len = randRange(0.08, 0.20);
        const wid = randRange(0.012, 0.026);
        let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
        if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
        sideN = norm3(sideN);
        const baseColor = pick(needleColors);
        scene.needles.push({
          base: p, dir, side: sideN, length: len, width: wid,
          snow: randRange(0.0, 0.20), bend: randRange(0.20, 0.55),
          color: [
            baseColor[0] * randRange(0.80, 1.20),
            baseColor[1] * randRange(0.80, 1.20),
            baseColor[2] * randRange(0.80, 1.20)
          ]
        });
      }
    }

    // Inner filler sprays keep the tree from looking hollow between whorls.
    for (let i = 0; i < 50; i++) {
      const localY = randRange(1.1, 9.5);
      const env = treeEnvelope(localY);
      const angle = rand() * TAU;
      const reach = env * randRange(0.18, 0.62);
      const start = [Math.cos(angle) * 0.12, TREE_Y0 + localY, Math.sin(angle) * 0.12];
      const end = [Math.cos(angle) * reach, TREE_Y0 + localY - randRange(0.08, 0.55), Math.sin(angle) * reach];
      const mid = lerp3(start, end, 0.5);
      mid[1] += randRange(0.08, 0.22);
      const pts = catmullRom([start, mid, end], 4);
      addTube(bark, pts, (u) => lerp(0.026, 0.004, u), 4, barkColor, { vScale: 1.0 });
      addNeedlesAlongCurve(pts, len3(sub3(end, start)), localY / 10.8, true, 0.62);
    }

    // Dense fine needle fur over the inner mass: the primary foliage surface.
    for (let i = 0; i < 65000; i++) {
      const localY = randRange(0.95, 10.30);
      const tierPhase = Math.cos((localY - 1.45) * 9.61);
      if (tierPhase < -0.15 && rand() > 0.45) continue;
      const env = treeEnvelope(localY);
      const angle = rand() * TAU;
      const r = env * randRange(0.70, 1.06);
      const p = [Math.cos(angle) * r, TREE_Y0 + localY, Math.sin(angle) * r];
      const outwardDir = norm3([p[0], 0, p[2]]);
      const sprigDir = norm3(add3(
        mul3(outwardDir, randRange(0.50, 1.0)),
        [randRange(-0.30, 0.30), randRange(-0.50, 0.10), randRange(-0.30, 0.30)]
      ));
      for (let k = 0; k < 3; k++) {
        const dir = norm3(add3(sprigDir, [randRange(-0.35, 0.35), randRange(-0.25, 0.25), randRange(-0.35, 0.35)]));
        const len = randRange(0.08, 0.18);
        const wid = randRange(0.014, 0.030);
        let sideN = cross3(dir, [randRange(-1, 1), randRange(-1, 1), randRange(-1, 1)]);
        if (len3(sideN) < 0.01) sideN = cross3(dir, [0, 1, 0]);
        sideN = norm3(sideN);
        const baseColor = pick(needleColors);
        const radialFrac = r / Math.max(env, 0.001);
        let snow = 0.0;
        if (dir[1] > 0.05 && radialFrac > 0.82) snow = randRange(0.35, 0.75);
        else if (dir[1] > 0.15 && rand() < 0.25) snow = randRange(0.10, 0.35);
        scene.needles.push({
          base: p,
          dir,
          side: sideN,
          length: len,
          width: wid,
          snow,
          bend: randRange(0.15, 0.55),
          color: [
            baseColor[0] * randRange(0.75, 1.25),
            baseColor[1] * randRange(0.75, 1.25),
            baseColor[2] * randRange(0.75, 1.25)
          ]
        });
      }
    }
  }

  function buildCore() {
    const a = scene.core;
    const rings = 32;
    const segs = 28;
    const y0 = 1.85;
    const y1 = 10.35;
    const grid = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const localY = lerp(y0, y1, t);
      const env = treeEnvelope(localY);
      const tierBulge = 1.0 + 0.12 * Math.cos((localY - 1.45) * 9.61);
      const baseR = env * 0.68 * (0.92 + 0.08 * Math.sin(t * 9.0)) * tierBulge;
      const row = [];
      for (let j = 0; j <= segs; j++) {
        const ang = (j / segs) * TAU;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const n1 = noise2(ca * 2.3 + t * 4.0 + 10.0, sa * 2.3 + t * 3.0 - 4.0);
        const n2 = noise2(ca * 5.0 - t * 7.0, sa * 5.0 + t * 6.0);
        const r = baseR * (0.74 + 0.46 * n1 + 0.18 * n2);
        const y = TREE_Y0 + localY + 0.06 * Math.sin(ang * 4.0 + t * 8.0);
        const p = [ca * r, y, sa * r];
        const n = norm3([ca + 0.22 * (n1 - 0.5), 0.42 + 0.20 * (n2 - 0.5), sa + 0.22 * (n1 - 0.5)]);
        const shade = 0.55 + 0.45 * n1;
        const c = mix3([0.004, 0.012, 0.007], [0.012, 0.030, 0.015], shade);
        row.push({ p, n, c, uv: [j / segs, t] });
      }
      grid.push(row);
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const A = grid[i][j];
        const B = grid[i][j + 1];
        const C = grid[i + 1][j + 1];
        const D = grid[i + 1][j];
        addQuad(a, A.p, B.p, C.p, D.p, A.n, B.n, C.n, D.n, A.uv, B.uv, C.uv, D.uv, A.c, B.c, C.c, D.c);
      }
    }
    const top = grid[rings];
    const topCenter = [0, TREE_Y0 + y1 + 0.10, 0];
    const topN = [0, 1, 0];
    const topC = [0.020, 0.060, 0.030];
    for (let j = 0; j < segs; j++) {
      addTri(a, topCenter, top[j].p, top[j + 1].p, topN, topN, topN, [0.5, 1], top[j].uv, top[j + 1].uv, topC, top[j].c, top[j + 1].c);
    }
  }

  // ---------------------------------------------------------------------------
  // Fairy lights, heirloom ornaments, garlands, ribbons, gifts, and small joys.
  // ---------------------------------------------------------------------------

  function pickBulbColor(probe = false) {
    const r = rand();
    if (probe) {
      if (r < 0.68) return { color: [1.0, 0.48, 0.12], intensity: randRange(0.90, 1.50) };
      if (r < 0.84) return { color: [1.0, 0.82, 0.60], intensity: randRange(0.80, 1.30) };
      if (r < 0.92) return { color: [1.0, 0.05, 0.08], intensity: randRange(0.60, 1.00) };
      if (r < 0.97) return { color: [0.10, 0.28, 1.0], intensity: randRange(0.50, 0.90) };
      return { color: [1.0, 0.30, 0.03], intensity: randRange(0.70, 1.20) };
    }
    if (r < 0.74) return { color: [1.0, 0.38, 0.06], intensity: randRange(1.2, 2.0) };
    if (r < 0.84) return { color: [1.0, 0.72, 0.42], intensity: randRange(1.0, 1.6) };
    if (r < 0.92) return { color: [1.0, 0.03, 0.05], intensity: randRange(1.1, 1.8) };
    if (r < 0.97) return { color: [0.08, 0.22, 1.0], intensity: randRange(0.8, 1.4) };
    return { color: [1.0, 0.25, 0.02], intensity: randRange(1.1, 1.8) };
  }

  function buildFairyLights() {
    const strands = [
      { y0: 1.55, y1: 9.15, turns: 2.55, rf: 0.78, phase: 0.35 },
      { y0: 2.10, y1: 8.65, turns: 3.10, rf: 0.88, phase: 2.10 },
      { y0: 1.35, y1: 7.80, turns: 2.20, rf: 0.72, phase: 4.05 },
      { y0: 2.75, y1: 9.45, turns: 2.80, rf: 1.06, phase: 1.20 },
      { y0: 1.75, y1: 8.90, turns: 3.35, rf: 1.13, phase: 3.30 },
      { y0: 3.15, y1: 9.75, turns: 2.40, rf: 1.00, phase: 5.10 },
      { y0: 1.45, y1: 7.20, turns: 2.05, rf: 1.10, phase: 0.80 }
    ];

    strands.forEach((strand, si) => {
      const pts = [];
      const N = 190;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const localY = lerp(strand.y0, strand.y1, t) + 0.18 * Math.sin(t * TAU * 2 + strand.phase);
        const env = treeEnvelope(localY);
        let r = env * strand.rf * (0.82 + 0.18 * Math.sin(t * TAU * 3 + strand.phase));
        r += 0.22 * Math.sin(t * TAU * 4 + strand.phase * 1.7);
        const ang = strand.phase + t * TAU * strand.turns;
        pts.push([Math.cos(ang) * r, TREE_Y0 + localY, Math.sin(ang) * r]);
      }
      const lengths = cumulativeLengths(pts);
      const total = lengths[lengths.length - 1];
      const spacing = randRange(0.28, 0.40);
      for (let d = 0; d < total; d += spacing) {
        const p = pointAtLength(pts, lengths, d);
        const bc = pickBulbColor(false);
        scene.bulbs.push({
          center: p,
          color: bc.color,
          size: randRange(0.13, 0.22),
          phase: rand() * TAU,
          speed: randRange(0.7, 2.1),
          core: randRange(0.18, 0.26),
          intensity: bc.intensity * randRange(1.40, 2.00)
        });
      }

      if (si < 2) {
        for (const t of [0.20, 0.50, 0.80]) {
          const p = pointAtLength(pts, lengths, t * total);
          const bc = pickBulbColor(true);
          scene.lightProbes.push({ pos: p, color: bc.color, intensity: bc.intensity });
        }
      }
    });

    const innerProbeDefs = [
      { a: 0.30, y: 2.20, r: 1.00 },
      { a: 1.80, y: 4.20, r: 1.40 },
      { a: 3.40, y: 6.20, r: 1.10 }
    ];
    for (const d of innerProbeDefs) {
      scene.lightProbes.push({
        pos: [Math.cos(d.a) * d.r, TREE_Y0 + d.y, Math.sin(d.a) * d.r],
        color: [1.0, 0.50, 0.14],
        intensity: randRange(5.0, 7.0)
      });
    }
    const extraProbeDefs = [
      { a: 0.90, y: 3.20, r: 0.80 },
      { a: 4.40, y: 6.20, r: 0.90 }
    ];
    for (const d of extraProbeDefs) {
      scene.lightProbes.push({
        pos: [Math.cos(d.a) * d.r, TREE_Y0 + d.y, Math.sin(d.a) * d.r],
        color: [1.0, 0.55, 0.18],
        intensity: randRange(4.0, 6.0)
      });
    }

    // Extra clusters tucked into the outer tips.
    const tips = scene.branchSamples.filter((s) => s.radial > 2.4 && s.localY > 0.8 && s.localY < 9.5);
    for (let i = 0; i < 220; i++) {
      const s = pick(tips);
      const count = randInt(3, 5);
      for (let k = 0; k < count; k++) {
        const bc = pickBulbColor(false);
        scene.bulbs.push({
          center: add3(s.pos, [randRange(-0.10, 0.10), randRange(-0.10, 0.08), randRange(-0.10, 0.10)]),
          color: bc.color,
          size: randRange(0.10, 0.17),
          phase: rand() * TAU,
          speed: randRange(0.8, 2.2),
          core: randRange(0.18, 0.26),
          intensity: bc.intensity * randRange(1.20, 1.80)
        });
      }
    }
  }

  const ornamentPalette = [
    { color: [0.45, 0.012, 0.030], metal: 0.25, rough: 0.10 },
    { color: [0.85, 0.52, 0.14], metal: 0.95, rough: 0.12 },
    { color: [0.62, 0.68, 0.78], metal: 0.95, rough: 0.10 },
    { color: [0.015, 0.055, 0.28], metal: 0.30, rough: 0.08 },
    { color: [0.008, 0.22, 0.09], metal: 0.25, rough: 0.10 },
    { color: [0.55, 0.12, 0.22], metal: 0.35, rough: 0.12 }
  ];

  function addThread(a, b, color = [0.85, 0.60, 0.22]) {
    scene.threads.push({ a, b, color });
  }

  function buildOrnaments() {
    const candidates = scene.branchSamples.filter((s) => s.radial > 2.4 && s.localY > 1.20 && s.localY < 9.15);
    for (let i = 0; i < 120; i++) {
      const s = pick(candidates);
      const pal = ornamentPalette[(i + randInt(0, ornamentPalette.length - 1)) % ornamentPalette.length];
      const radius = (i % 15 === 0 ? randRange(0.28, 0.34) : randRange(0.13, 0.23));
      const hang = randRange(0.18, 0.50);
      const outward = norm3([s.pos[0], 0, s.pos[2]]);
      const center = add3(add3(s.pos, [0, -hang - radius, 0]), mul3(outward, randRange(0.0, 0.06)));
      const top = add3(center, [0, radius * 1.02, 0]);
      scene.ornaments.push({
        center,
        scale: [radius, radius * randRange(0.96, 1.08), radius],
        color: pal.color,
        metal: pal.metal,
        rough: pal.rough,
        phase: rand() * TAU,
        variation: rand()
      });
      addThread(s.pos, top);
      scene.ornaments.push({
        center: top,
        scale: [0.032, 0.032, 0.032],
        color: [0.90, 0.60, 0.18],
        metal: 0.92,
        rough: 0.18,
        phase: rand() * TAU,
        variation: rand()
      });
    }
  }

  function buildBeadedGarlands() {
    const defs = [
      { y: 2.05, a0: 0.20, a1: 1.55, sag: 0.55, rf: 0.94 },
      { y: 3.15, a0: 1.80, a1: 3.25, sag: 0.66, rf: 0.92 },
      { y: 4.30, a0: 3.50, a1: 5.00, sag: 0.58, rf: 0.90 },
      { y: 5.45, a0: 5.20, a1: 6.65, sag: 0.50, rf: 0.88 },
      { y: 6.60, a0: 0.80, a1: 2.25, sag: 0.46, rf: 0.86 },
      { y: 7.60, a0: 2.80, a1: 4.15, sag: 0.40, rf: 0.84 },
      { y: 8.45, a0: 4.60, a1: 5.95, sag: 0.34, rf: 0.82 }
    ];
    for (const d of defs) {
      const r0 = treeEnvelope(d.y) * (d.rf + 0.12);
      const r1 = treeEnvelope(d.y + randRange(-0.18, 0.18)) * (d.rf + 0.12);
      const p0 = [Math.cos(d.a0) * r0, TREE_Y0 + d.y, Math.sin(d.a0) * r0];
      const p2 = [Math.cos(d.a1) * r1, TREE_Y0 + d.y + randRange(-0.18, 0.18), Math.sin(d.a1) * r1];
      const mid = lerp3(p0, p2, 0.5);
      mid[1] -= d.sag;
      mid[0] *= 1.04;
      mid[2] *= 1.04;
      const pts = catmullRom([p0, mid, p2], 16);
      const lengths = cumulativeLengths(pts);
      const total = lengths[lengths.length - 1];
      for (let dist = 0; dist < total; dist += 0.072) {
        const p = pointAtLength(pts, lengths, dist);
        const gold = rand() < 0.88;
        scene.ornaments.push({
          center: p,
          scale: [randRange(0.022, 0.034), randRange(0.022, 0.034), randRange(0.022, 0.034)],
          color: gold ? [0.92, 0.62, 0.18] : [0.95, 0.82, 0.58],
          metal: 0.92,
          rough: 0.18,
          phase: rand() * TAU,
          variation: rand()
        });
      }
    }
  }

  function buildRibbonSwags() {
    const defs = [
      { y: 3.05, a0: 0.55, a1: 2.05, sag: 0.82, width: 0.11, color: [0.30, 0.008, 0.018] },
      { y: 4.35, a0: 2.35, a1: 3.85, sag: 0.72, width: 0.10, color: [0.45, 0.25, 0.06] },
      { y: 5.55, a0: 4.15, a1: 5.55, sag: 0.64, width: 0.11, color: [0.30, 0.008, 0.018] },
      { y: 6.75, a0: 5.85, a1: 0.95, sag: 0.55, width: 0.09, color: [0.45, 0.25, 0.06] },
      { y: 7.85, a0: 1.35, a1: 2.75, sag: 0.46, width: 0.09, color: [0.30, 0.008, 0.018] }
    ];
    for (const d of defs) {
      const r0 = treeEnvelope(d.y) * 1.06;
      const r1 = treeEnvelope(d.y + randRange(-0.15, 0.15)) * 1.06;
      const p0 = [Math.cos(d.a0) * r0, TREE_Y0 + d.y, Math.sin(d.a0) * r0];
      const p2 = [Math.cos(d.a1) * r1, TREE_Y0 + d.y + randRange(-0.15, 0.15), Math.sin(d.a1) * r1];
      const mid = lerp3(p0, p2, 0.5);
      mid[1] -= d.sag;
      mid[0] *= 1.06;
      mid[2] *= 1.06;
      const pts = catmullRom([p0, mid, p2], 18);
      addRibbonDrape(scene.ribbons, pts, d.width, d.color);
    }
  }

  function buildGifts() {
    const specs = [
      { a: 0.10, r: 3.00, w: 1.15, h: 0.78, d: 0.92, c1: [0.42, 0.012, 0.022], c2: [0.92, 0.66, 0.22], pat: 0, rot: 0.15, ribbon: [0.85, 0.58, 0.18] },
      { a: 0.52, r: 3.70, w: 0.82, h: 0.62, d: 0.78, c1: [0.012, 0.15, 0.055], c2: [0.88, 0.72, 0.32], pat: 1, rot: -0.35, ribbon: [0.90, 0.70, 0.30] },
      { a: 0.95, r: 2.80, w: 0.72, h: 0.52, d: 0.72, c1: [0.72, 0.66, 0.52], c2: [0.55, 0.03, 0.05], pat: 2, rot: 0.50, ribbon: [0.55, 0.03, 0.05] },
      { a: 1.38, r: 4.10, w: 1.00, h: 0.72, d: 0.86, c1: [0.012, 0.03, 0.13], c2: [0.90, 0.68, 0.25], pat: 3, rot: -0.20, ribbon: [0.90, 0.68, 0.25] },
      { a: 1.82, r: 3.30, w: 0.90, h: 0.66, d: 0.90, c1: [0.62, 0.36, 0.07], c2: [0.90, 0.86, 0.72], pat: 4, rot: 0.35, ribbon: [0.55, 0.03, 0.05] },
      { a: 2.25, r: 4.40, w: 1.20, h: 0.82, d: 1.00, c1: [0.45, 0.02, 0.04], c2: [0.85, 0.70, 0.35], pat: 5, rot: -0.50, ribbon: [0.85, 0.70, 0.35] },
      { a: 2.70, r: 2.90, w: 0.75, h: 0.55, d: 0.70, c1: [0.012, 0.16, 0.06], c2: [0.90, 0.75, 0.35], pat: 1, rot: 0.25, ribbon: [0.90, 0.75, 0.35] },
      { a: 3.12, r: 3.90, w: 0.95, h: 0.70, d: 0.80, c1: [0.70, 0.64, 0.50], c2: [0.50, 0.02, 0.04], pat: 2, rot: -0.30, ribbon: [0.50, 0.02, 0.04] },
      { a: 3.55, r: 2.70, w: 0.68, h: 0.50, d: 0.68, c1: [0.012, 0.03, 0.12], c2: [0.90, 0.70, 0.30], pat: 3, rot: 0.40, ribbon: [0.90, 0.70, 0.30] },
      { a: 3.98, r: 4.50, w: 1.10, h: 0.78, d: 0.95, c1: [0.55, 0.03, 0.05], c2: [0.90, 0.75, 0.40], pat: 0, rot: -0.15, ribbon: [0.90, 0.75, 0.40] },
      { a: 4.42, r: 3.20, w: 0.85, h: 0.62, d: 0.85, c1: [0.60, 0.34, 0.06], c2: [0.90, 0.86, 0.72], pat: 4, rot: 0.30, ribbon: [0.50, 0.02, 0.04] },
      { a: 4.85, r: 4.00, w: 1.00, h: 0.70, d: 0.90, c1: [0.012, 0.15, 0.055], c2: [0.90, 0.72, 0.32], pat: 5, rot: -0.40, ribbon: [0.90, 0.72, 0.32] },
      { a: 5.28, r: 2.90, w: 0.72, h: 0.54, d: 0.72, c1: [0.42, 0.012, 0.022], c2: [0.90, 0.70, 0.30], pat: 1, rot: 0.20, ribbon: [0.90, 0.70, 0.30] },
      { a: 5.72, r: 3.60, w: 0.90, h: 0.64, d: 0.82, c1: [0.70, 0.64, 0.50], c2: [0.50, 0.02, 0.04], pat: 2, rot: -0.25, ribbon: [0.50, 0.02, 0.04] },
      { a: 6.10, r: 4.30, w: 1.05, h: 0.74, d: 0.90, c1: [0.012, 0.03, 0.13], c2: [0.90, 0.68, 0.25], pat: 3, rot: 0.45, ribbon: [0.90, 0.68, 0.25] },
      { a: 0.25, r: 4.85, w: 1.45, h: 1.00, d: 1.15, c1: [0.55, 0.020, 0.040], c2: [0.95, 0.72, 0.28], pat: 5, rot: 0.20, ribbon: [0.95, 0.72, 0.28] },
      { a: 5.85, r: 4.75, w: 1.30, h: 0.90, d: 1.05, c1: [0.015, 0.040, 0.16], c2: [0.92, 0.70, 0.28], pat: 3, rot: -0.30, ribbon: [0.60, 0.025, 0.045] },
      { a: 2.95, r: 5.00, w: 1.20, h: 0.85, d: 1.00, c1: [0.015, 0.18, 0.070], c2: [0.90, 0.84, 0.68], pat: 1, rot: 0.40, ribbon: [0.92, 0.70, 0.28] }
    ];

    const boxes = [];
    function addGift(spec, baseY, stackIndex = -1) {
      const rr = spec.r + 0.45;
      const x = Math.cos(spec.a) * rr;
      const z = Math.sin(spec.a) * rr;
      let footY = groundHeight(x, z);
      if (baseY === null) {
        const hw = spec.w * 0.5;
        const hd = spec.d * 0.5;
        const cr = Math.cos(spec.rot);
        const sr = Math.sin(spec.rot);
        footY = Infinity;
        for (const [dx, dz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
          const wx = x + dx * cr - dz * sr;
          const wz = z + dx * sr + dz * cr;
          footY = Math.min(footY, groundHeight(wx, wz));
        }
      }
      const y0 = baseY === null ? footY - 0.08 : baseY;
      const center = [x, y0 + spec.h * 0.5, z];
      const topY = y0 + spec.h;
      const box = { center, size: [spec.w, spec.h, spec.d], topY, spec };
      boxes.push(box);
      scene.gifts.push({
        center,
        size: [spec.w, spec.h, spec.d],
        rotY: spec.rot,
        color1: spec.c1,
        color2: spec.c2,
        pattern: spec.pat,
        rough: randRange(0.32, 0.52),
        snow: randRange(0.35, 0.85),
        phase: rand() * TAU
      });

      const bandW = Math.min(spec.w, spec.d) * randRange(0.14, 0.20);
      addBox(scene.ribbons, center, [bandW, spec.h + 0.035, spec.d + 0.035], spec.rot, spec.ribbon);
      addBox(scene.ribbons, center, [spec.w + 0.035, spec.h + 0.035, bandW], spec.rot, spec.ribbon);

      const bowCenter = [x, topY + 0.035, z];
      for (let k = 0; k < 4; k++) {
        const ang = spec.rot + k * (PI / 4) + randRange(-0.12, 0.12);
        const off = [Math.cos(ang) * 0.035, randRange(0.0, 0.035), Math.sin(ang) * 0.035];
        addRibbonLoop(
          scene.ribbons,
          add3(bowCenter, off),
          randRange(0.22, 0.34),
          randRange(0.14, 0.22),
          ang,
          randRange(0.10, 0.14),
          spec.ribbon
        );
      }
      addSphere(scene.ribbons, bowCenter, 0.045, 8, 6, spec.ribbon);
      for (let k = 0; k < 2; k++) {
        const ang = spec.rot + (k === 0 ? 0.55 : PI + 0.55);
        const dir = [Math.cos(ang), 0, Math.sin(ang)];
        const tail = [
          bowCenter,
          add3(add3(bowCenter, mul3(dir, 0.12)), [0, -0.16, 0]),
          add3(add3(bowCenter, mul3(dir, 0.22)), [0, -0.34, 0]),
          add3(add3(bowCenter, mul3(dir, 0.18)), [0, -0.48, 0])
        ];
        addRibbonDrape(scene.ribbons, catmullRom(tail, 5), 0.10, spec.ribbon);
      }
      return box;
    }

    for (const spec of specs) addGift(spec, null);
    addGift({ a: 0.10, r: 3.00, w: 0.62, h: 0.42, d: 0.58, c1: [0.70, 0.64, 0.50], c2: [0.55, 0.03, 0.05], pat: 2, rot: 0.7, ribbon: [0.55, 0.03, 0.05] }, boxes[0].topY);
    addGift({ a: 2.25, r: 4.40, w: 0.66, h: 0.46, d: 0.62, c1: [0.012, 0.03, 0.13], c2: [0.90, 0.68, 0.25], pat: 3, rot: -0.2, ribbon: [0.90, 0.68, 0.25] }, boxes[5].topY);
    addGift({ a: 3.98, r: 4.50, w: 0.60, h: 0.40, d: 0.56, c1: [0.012, 0.15, 0.055], c2: [0.90, 0.75, 0.35], pat: 1, rot: 0.5, ribbon: [0.90, 0.75, 0.35] }, boxes[9].topY);
  }

  function buildSmallDetails() {
    const branchCandidates = scene.branchSamples.filter((s) => s.radial > 1.4 && s.localY > 1.4 && s.localY < 8.6);
    const outerCandidates = scene.branchSamples.filter((s) => s.radial > 2.1 && s.localY > 1.3 && s.localY < 8.8);

    for (let i = 0; i < 9; i++) {
      const s = pick(branchCandidates);
      const scale = randRange(0.72, 1.18);
      const ax = axesFromEuler(randRange(-0.25, 0.25), rand() * TAU, randRange(-0.25, 0.25), scale, scale, scale);
      scene.pinecones.push({
        center: add3(s.pos, [0, 0.055, 0]),
        axisX: ax.x, axisY: ax.y, axisZ: ax.z,
        color: [0.24, 0.12, 0.05],
        params: [randRange(0.45, 0.95), rand() * TAU, 0, 0]
      });
    }

    for (let i = 0; i < 7; i++) {
      const s = pick(branchCandidates);
      const scale = randRange(0.78, 1.18);
      const ax = axesFromEuler(randRange(-0.12, 0.12), rand() * TAU, randRange(-0.12, 0.12), scale, scale, scale);
      const center = add3(s.pos, [0, -0.30 * scale, 0]);
      scene.bells.push({
        center,
        axisX: ax.x, axisY: ax.y, axisZ: ax.z,
        color: [0.88, 0.56, 0.14],
        params: [0.92, 0.18, rand() * TAU, 0.25]
      });
      addThread(s.pos, add3(center, [0, 0.39 * scale, 0]));
    }

    for (let i = 0; i < 5; i++) {
      const s = pick(outerCandidates);
      const scale = randRange(0.78, 1.15);
      const ax = axesFromEuler(randRange(-0.10, 0.10), rand() * TAU, randRange(-0.10, 0.10), scale, scale, scale);
      scene.canes.push({
        center: add3(s.pos, [0, -0.88 * scale, 0]),
        axisX: ax.x, axisY: ax.y, axisZ: ax.z,
        color: [0.92, 0.92, 0.88],
        params: [randRange(7.0, 9.0), rand() * TAU, 0, 0]
      });
    }

    for (let i = 0; i < 28; i++) {
      const s = pick(outerCandidates);
      const length = randRange(0.18, 0.58);
      const width = randRange(0.65, 1.25);
      const ax = axesFromEuler(randRange(-0.16, 0.16), rand() * TAU, randRange(-0.16, 0.16), width, length, width);
      scene.icicles.push({
        center: add3(s.pos, [0, -0.015, 0]),
        axisX: ax.x, axisY: ax.y, axisZ: ax.z,
        color: [0.70, 0.86, 1.0],
        params: [rand() * TAU, 0, 0, 0]
      });
    }
  }

  function buildStar() {
    const gold = [0.95, 0.62, 0.16];
    const goldLight = [1.0, 0.78, 0.30];
    addStar(scene.star, 0.92, 0.38, 0.18, gold, 0);
    addStar(scene.star, 0.92, 0.38, 0.18, gold, PI / 2);
    addTube(scene.star, [[0, -0.95, 0], [0, -0.12, 0]], [0.055, 0.012], 6, gold, { capStart: true, capEnd: true });
    addSphere(scene.star, [0, 0, 0], 0.14, 14, 10, goldLight);

    scene.bulbs.push({
      center: [0, STAR_Y, 0],
      color: [1.0, 0.62, 0.20],
      size: 3.2,
      phase: 0.4,
      speed: 0.55,
      core: 0.0,
      intensity: 0.45
    });

    for (let i = 0; i < 34; i++) {
      const ang = rand() * TAU;
      const rad = randRange(0.40, 1.70);
      const y = STAR_Y + randRange(-0.7, 0.9);
      const warm = rand() < 0.7;
      scene.bulbs.push({
        center: [Math.cos(ang) * rad, y, Math.sin(ang) * rad],
        color: warm ? [1.0, 0.70, 0.28] : [1.0, 0.90, 0.70],
        size: randRange(0.05, 0.12),
        phase: rand() * TAU,
        speed: randRange(0.8, 2.4),
        core: randRange(0.10, 0.18),
        intensity: randRange(0.8, 2.0)
      });
    }

    scene.lightProbes.push({ pos: [0, STAR_Y, 0], color: [1.0, 0.62, 0.22], intensity: 10.0 });
    scene.lightProbes.push({ pos: [0, TREE_Y0 + 1.8, 0], color: [1.0, 0.42, 0.12], intensity: 9.0 });
  }

  // ---------------------------------------------------------------------------
  // Distant tree line, far-off village lights, and falling snow.
  // ---------------------------------------------------------------------------

  function buildDistantWorld() {
    const a = scene.distant;
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * TAU + randRange(-0.08, 0.08);
      const radius = randRange(42, 78);
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      const height = randRange(3.5, 9.0) * (radius > 60 ? 1.10 : 1.0);
      const width = randRange(1.0, 2.2);
      addDistantPine(a, x, z, height, width, 0x1000 + i * 97);
    }

    // A handful of tiny dark cottages with warm windows at the tree line.
    for (let i = 0; i < 9; i++) {
      const ang = rand() * TAU;
      const radius = randRange(50, 70);
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      const y = groundHeight(x, z);
      const w = randRange(0.7, 1.4);
      const h = randRange(0.5, 1.0);
      const d = randRange(0.7, 1.3);
      const rot = rand() * TAU;
      addBox(a, [x, y + h * 0.5, z], [w, h, d], rot, [0.008, 0.012, 0.026]);
      const windows = randInt(2, 4);
      for (let k = 0; k < windows; k++) {
        const wx = x + Math.cos(rot) * randRange(-w * 0.35, w * 0.35) + Math.cos(rot + PI / 2) * (d * 0.52);
        const wz = z + Math.sin(rot) * randRange(-w * 0.35, w * 0.35) + Math.sin(rot + PI / 2) * (d * 0.52);
        scene.bulbs.push({
          center: [wx, y + h * randRange(0.35, 0.7), wz],
          color: rand() < 0.8 ? [1.0, 0.52, 0.16] : [1.0, 0.78, 0.42],
          size: randRange(0.22, 0.40),
          phase: rand() * TAU,
          speed: randRange(0.15, 0.45),
          core: 0.16,
          intensity: randRange(1.0, 1.8)
        });
      }
    }

    // A few isolated warm lights farther out in the snow.
    for (let i = 0; i < 22; i++) {
      const ang = rand() * TAU;
      const radius = randRange(48, 72);
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      scene.bulbs.push({
        center: [x, groundHeight(x, z) + randRange(0.25, 1.6), z],
        color: rand() < 0.75 ? [1.0, 0.48, 0.12] : [1.0, 0.72, 0.34],
        size: randRange(0.20, 0.36),
        phase: rand() * TAU,
        speed: randRange(0.1, 0.35),
        core: 0.18,
        intensity: randRange(0.8, 1.5)
      });
    }
  }

  function buildSnowfall() {
    for (let i = 0; i < 2600; i++) {
      const ang = rand() * TAU;
      const radius = Math.sqrt(rand()) * 27.0;
      const big = rand() < 0.16;
      scene.snow.push({
        seed: [Math.cos(ang) * radius, rand() * 18.0, Math.sin(ang) * radius],
        size: big ? randRange(0.050, 0.100) : randRange(0.022, 0.055),
        speed: randRange(0.22, 0.68),
        phase: rand() * TAU,
        drift: randRange(0.08, 0.48)
      });
    }
  }

  function buildEverything() {
    buildGround();
    buildTree();
    buildCore();
    buildFairyLights();
    buildOrnaments();
    buildBeadedGarlands();
    buildRibbonSwags();
    buildGifts();
    buildSmallDetails();
    buildStar();
    buildDistantWorld();
    buildSnowfall();

    if (scene.lightProbes.length > MAX_LIGHTS) {
      scene.lightProbes = scene.lightProbes.slice(0, MAX_LIGHTS);
    }

    scene.stats = {
      foliageCards: scene.foliage.length,
      boughCards: scene.boughs.length,
      needles: scene.needles.length,
      bulbs: scene.bulbs.length,
      ornamentsAndBeads: scene.ornaments.length,
      gifts: scene.gifts.length,
      pinecones: scene.pinecones.length,
      bells: scene.bells.length,
      candyCanes: scene.canes.length,
      icicles: scene.icicles.length,
      snowflakes: scene.snow.length,
      branchSamples: scene.branchSamples.length,
      twigSamples: scene.twigSamples.length,
      lightProbes: scene.lightProbes.length,
      groundTriangles: scene.ground.pos.length / 9,
      barkTriangles: scene.bark.pos.length / 9,
      distantTriangles: scene.distant.pos.length / 9,
      ribbonTriangles: scene.ribbons.pos.length / 9,
      starTriangles: scene.star.pos.length / 9
    };
  }

  buildEverything();

  // ---------------------------------------------------------------------------
  // GLSL. Shared lighting, atmosphere, and material functions.
  // ---------------------------------------------------------------------------

  const GLSL_HEAD = '#version 300 es\nprecision highp float;\n';
  const GLSL_CONST = 'const float PI = 3.141592653589793;\nconst float TAU = 6.283185307179586;\n';

  const VERT_UNIFORMS = `
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform vec2 uTanFov;
uniform float uTime;
`;

  const FRAG_UNIFORMS = VERT_UNIFORMS + `
uniform vec3 uAmbient;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTreeBaseY;
uniform vec4 uLightPos[20];
uniform vec3 uLightColor[20];
uniform int uLightCount;
`;

  const COMMON_FUNCS = `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

vec3 envColor(vec3 R) {
  float h = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(vec3(0.010, 0.018, 0.045), vec3(0.060, 0.100, 0.200), h);
  float ang = atan(R.z, R.x);
  float warm = exp(-abs(R.y) * 3.5) * (0.55 + 0.45 * sin(ang * 5.0 + 1.3));
  col += vec3(0.55, 0.24, 0.07) * warm * 0.45;
  float band = pow(max(0.0, sin(ang * 9.0 + R.y * 7.0)), 14.0);
  col += vec3(1.0, 0.55, 0.18) * band * 0.35;
  return col;
}

vec3 applyFog(vec3 col, vec3 P) {
  float d = length(uCamPos - P);
  float f = smoothstep(16.0, 95.0, d);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}

vec3 directDiffuse(vec3 P, vec3 N, vec3 base, float wrapAmt) {
  vec3 col = vec3(0.0);
  for (int i = 0; i < 20; i++) {
    if (i >= uLightCount) break;
    vec3 Lv = uLightPos[i].xyz - P;
    float d2 = dot(Lv, Lv);
    vec3 L = Lv * inversesqrt(max(d2, 0.0001));
    float att = uLightPos[i].w / (1.0 + d2 * 1.10);
    float ndl = max((dot(N, L) + wrapAmt) / (1.0 + wrapAmt), 0.0);
    col += uLightColor[i] * att * base * ndl;
  }
  return col;
}

vec3 directSpecular(vec3 P, vec3 N, vec3 V, float rough, float metal) {
  vec3 col = vec3(0.0);
  for (int i = 0; i < 20; i++) {
    if (i >= uLightCount) break;
    vec3 Lv = uLightPos[i].xyz - P;
    float d2 = dot(Lv, Lv);
    vec3 L = Lv * inversesqrt(max(d2, 0.0001));
    float att = uLightPos[i].w / (1.0 + d2 * 1.10);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), mix(6.0, 180.0, 1.0 - rough));
    col += uLightColor[i] * att * spec * mix(0.06, 1.0, metal);
  }
  return col;
}
`;

  // ---------------------------------------------------------------------------
  // Vertex shaders.
  // ---------------------------------------------------------------------------

  const FULLSCREEN_VS = GLSL_HEAD + `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const SIMPLE_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vUv = aUv;
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;


  const NEEDLE_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec3 iBase;
layout(location = 3) in vec3 iDir;
layout(location = 4) in vec3 iSide;
layout(location = 5) in vec4 iParams;
layout(location = 6) in vec3 iColor;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out float vSnow;
out float vPhase;
void main() {
  vec3 dir = normalize(iDir);
  vec3 side = normalize(iSide);
  float t = aPos.x;
  vec3 p = iBase + dir * (t * iParams.x) + side * (aPos.y * iParams.y * (1.0 - 0.85 * t));
  p.y -= t * t * iParams.w * iParams.x;
  vec3 N = normalize(cross(dir, side) + vec3(0.0, 0.35, 0.0));
  vWorld = p;
  vNormal = N;
  vUv = aUv;
  vColor = iColor;
  vSnow = iParams.z;
  vPhase = iParams.w;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const NEEDLE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in float vSnow;
in float vPhase;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor * mix(0.55, 1.15, smoothstep(0.0, 1.0, vUv.x));
  float tip = smoothstep(0.40, 1.0, vUv.x);
  vec3 snowCol = vec3(0.55, 0.64, 0.78);
  base = mix(base, snowCol, clamp(vSnow * tip * 1.20, 0.0, 0.65));

  vec3 col = base * (uAmbient * 0.75 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.30);
  col += directDiffuse(vWorld, N, base, 0.40) * 1.90;
  col += directSpecular(vWorld, N, V, 0.60, 0.0) * 0.15;

  float radial = length(vWorld.xz);
  float glow = exp(-radial * 0.20) * smoothstep(10.8, 0.8, vWorld.y);
  col += base * vec3(1.0, 0.45, 0.12) * glow * 1.35;
  float canopy = exp(-radial * 0.14) * smoothstep(10.8, 0.6, vWorld.y - uTreeBaseY);
  col += base * vec3(1.6, 0.8, 0.3) * (0.05 + 0.15 * canopy);
  col += vec3(0.006, 0.003, 0.001) * canopy;

  float tier = 0.5 + 0.5 * cos((vWorld.y - uTreeBaseY - 1.45) * 9.61);
  col *= mix(0.80, 1.0, smoothstep(0.0, 0.75, tier));
  float under = smoothstep(-0.25, 0.65, N.y);
  col *= mix(0.65, 1.0, under);
  vec3 radialDir = normalize(vec3(vWorld.x, 0.0, vWorld.z) + vec3(0.0001));
  float outwardFace = dot(N, radialDir);
  col *= mix(0.75, 1.0, smoothstep(-0.55, 0.75, outwardFace));
  float heightGrad = smoothstep(1.0, 10.5, vWorld.y - uTreeBaseY);
  col *= mix(0.70, 1.05, heightGrad);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col += vec3(0.008, 0.016, 0.035) * rim;

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const FOLIAGE_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iCenter;
layout(location = 2) in vec3 iAxisU;
layout(location = 3) in vec3 iAxisV;
layout(location = 4) in vec2 iSize;
layout(location = 5) in vec3 iTint;
layout(location = 6) in vec4 iParams;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vTint;
out float vSnow;
out float vPhase;
out vec3 vCenter;
out float vVariation;
void main() {
  vec3 axisU = normalize(iAxisU);
  vec3 axisV = normalize(iAxisV);
  vec3 N = normalize(cross(axisU, axisV));
  float bend = iParams.z;
  vec3 p = iCenter + axisU * (aCorner.x * iSize.x) + axisV * (aCorner.y * iSize.y);
  p += N * sin((aCorner.x + 0.5) * PI) * bend;
  p += axisV * sin(uTime * 0.55 + iParams.y) * 0.006 * (aCorner.x + 0.5);
  vWorld = p;
  vNormal = N;
  vUv = vec2(aCorner.x + 0.5, aCorner.y + 0.5);
  vTint = iTint;
  vSnow = iParams.x;
  vPhase = iParams.y;
  vCenter = iCenter;
  vVariation = iParams.w;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const ORNAMENT_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 iCenter;
layout(location = 4) in vec3 iScale;
layout(location = 5) in vec3 iColor;
layout(location = 6) in vec4 iParams;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out vec4 vParams;
void main() {
  vec3 p = iCenter + aPos * iScale;
  vec3 N = normalize(aNormal / max(iScale, vec3(0.0001)));
  vWorld = p;
  vNormal = N;
  vUv = aUv;
  vColor = iColor;
  vParams = iParams;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const GIFT_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 iCenter;
layout(location = 4) in vec3 iSize;
layout(location = 5) in float iRotY;
layout(location = 6) in vec3 iColor1;
layout(location = 7) in vec3 iColor2;
layout(location = 8) in vec4 iParams;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vLocal;
out vec3 vColor1;
out vec3 vColor2;
out vec4 vParams;
void main() {
  vec3 p = aPos * iSize;
  float c = cos(iRotY);
  float s = sin(iRotY);
  p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) + iCenter;
  vec3 n = aNormal / max(iSize, vec3(0.0001));
  n = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);
  vWorld = p;
  vNormal = normalize(n);
  vUv = aUv;
  vLocal = aPos;
  vColor1 = iColor1;
  vColor2 = iColor2;
  vParams = iParams;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const DETAIL_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec3 iCenter;
layout(location = 5) in vec3 iAxisX;
layout(location = 6) in vec3 iAxisY;
layout(location = 7) in vec3 iAxisZ;
layout(location = 8) in vec3 iColor;
layout(location = 9) in vec4 iParams;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out vec4 vParams;
void main() {
  vec3 p = iCenter + iAxisX * aPos.x + iAxisY * aPos.y + iAxisZ * aPos.z;
  vec3 N = normalize(iAxisX * aNormal.x + iAxisY * aNormal.y + iAxisZ * aNormal.z);
  vWorld = p;
  vNormal = N;
  vUv = aUv;
  vColor = aColor;
  vParams = iParams;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const STAR_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNormal;
void main() {
  vec3 center = (uModel * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 p = center + uCamRight * aPos.x + uCamUp * aPos.y - uCamForward * aPos.z;
  vWorld = p;
  vNormal = normalize(uCamRight * aNormal.x + uCamUp * aNormal.y - uCamForward * aNormal.z);
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const BULB_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iCenter;
layout(location = 2) in vec3 iColor;
layout(location = 3) in float iSize;
layout(location = 4) in vec4 iParams;
out vec2 vUv;
out vec3 vColor;
out vec4 vParams;
void main() {
  vec3 p = iCenter + (uCamRight * aCorner.x + uCamUp * aCorner.y) * iSize;
  vUv = aCorner * 2.0;
  vColor = iColor;
  vParams = iParams;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const SNOW_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iSeed;
layout(location = 2) in vec4 iParams;
out vec2 vUv;
out float vAlpha;
out float vWarm;
out float vPhase;
void main() {
  float y = mod(iSeed.y - uTime * iParams.y, 18.0) - 1.0;
  vec3 p = vec3(
    iSeed.x + sin(uTime * 0.24 + iParams.z) * iParams.w,
    y,
    iSeed.z + cos(uTime * 0.19 + iParams.z * 1.3) * iParams.w
  );
  float dist = length(uCamPos - p);
  float fade = smoothstep(0.7, 2.8, dist) * (1.0 - smoothstep(32.0, 48.0, dist));
  p += (uCamRight * aCorner.x + uCamUp * aCorner.y) * iParams.x;
  float treeDist = length(p.xz);
  float warm = exp(-treeDist * 0.16) * smoothstep(13.0, 2.0, p.y);
  vUv = aCorner * 2.0;
  vAlpha = fade;
  vWarm = clamp(warm, 0.0, 1.0);
  vPhase = iParams.z;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

  const THREAD_VS = GLSL_HEAD + GLSL_CONST + VERT_UNIFORMS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
out vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Fragment shaders: sky, snow, bark, and foliage.
  // ---------------------------------------------------------------------------

  const SKY_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uCamForward + uCamRight * (ndc.x * uTanFov.x) + uCamUp * (ndc.y * uTanFov.y));
  float h = clamp(dir.y, -0.2, 1.0);
  vec3 zenith = vec3(0.0015, 0.0030, 0.010);
  vec3 mid = vec3(0.005, 0.010, 0.026);
  vec3 horizon = vec3(0.014, 0.024, 0.055);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.25, h));
  col = mix(col, zenith, smoothstep(0.18, 0.85, h));

  float glow = exp(-abs(dir.y) * 14.0);
  float ang = atan(dir.z, dir.x);
  col += vec3(0.045, 0.018, 0.007) * glow * (0.45 + 0.55 * fbm2(vec2(ang * 2.0, dir.y * 8.0)));
  col += vec3(0.008, 0.020, 0.045) * exp(-abs(dir.y - 0.08) * 8.0);

  vec2 sph = vec2(ang / TAU + 0.5, asin(clamp(dir.y, -1.0, 1.0)) / PI + 0.5);
  float stars = 0.0;
  for (int layer = 0; layer < 3; layer++) {
    float scale = 90.0 + float(layer) * 110.0;
    vec2 g = sph * vec2(scale, scale * 0.55);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h1 = hash21(id + float(layer) * 17.3);
    if (h1 > 0.975) {
      vec2 off = (vec2(hash21(id + 1.7), hash21(id + 4.2)) - 0.5) * 0.7;
      float d = length(f - off);
      float bright = smoothstep(0.10, 0.0, d) * (0.4 + 0.6 * hash21(id + 8.1));
      float tw = 0.75 + 0.25 * sin(uTime * (0.5 + hash21(id + 3.3) * 1.5) + h1 * 30.0);
      stars += bright * tw * (1.0 - float(layer) * 0.22);
      if (h1 > 0.997) {
        stars += exp(-abs(f.x - off.x) * 28.0) * exp(-abs(f.y - off.y) * 3.0) * 0.10;
        stars += exp(-abs(f.y - off.y) * 28.0) * exp(-abs(f.x - off.x) * 3.0) * 0.10;
      }
    }
  }
  col += vec3(0.75, 0.85, 1.0) * stars * 0.85;

  float band = exp(-pow((dir.y - 0.22 * sin(ang * 1.7 + 0.6)) / 0.16, 2.0));
  col += vec3(0.020, 0.032, 0.060) * band * fbm2(sph * vec2(18.0, 9.0)) * 0.35;
  float aurora = exp(-pow((dir.y - 0.16 - 0.04 * sin(ang * 2.3 + 1.0)) / 0.09, 2.0));
  float auroraNoise = fbm2(sph * vec2(10.0, 5.0) + vec2(uTime * 0.01, 0.0));
  col += vec3(0.015, 0.055, 0.045) * aurora * auroraNoise * 0.80;
  outColor = vec4(col, 1.0);
}
`;


  const CORE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float ang = atan(vWorld.z, vWorld.x);
  float localY = vWorld.y - uTreeBaseY;
  float bumpA = noise2(vec2(ang * 55.0, localY * 38.0)) - 0.5;
  float bumpB = noise2(vec2(ang * 23.0 + 7.0, localY * 17.0 - 3.0)) - 0.5;
  N = normalize(N + vec3(bumpA * 0.35, bumpB * 0.25, bumpA * 0.35));
  float macro = fbm2(vec2(ang * 2.2, localY * 1.4));
  float meso = noise2(vec2(ang * 12.0, localY * 8.0));
  float fine = noise2(vec2(ang * 42.0, localY * 30.0));
  float tier = 0.5 + 0.5 * cos((localY - 1.45) * 9.61 + macro * 2.5);
  float streak = noise2(vec2(ang * 80.0, localY * 18.0));

  vec3 base = vColor * (0.50 + 0.60 * macro) * (0.60 + 0.60 * meso) * (0.70 + 0.50 * fine) * (0.70 + 0.60 * streak);
  base *= mix(0.65, 1.0, smoothstep(0.0, 0.75, tier));

  vec3 col = base * (uAmbient * 0.65 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.30);
  col += directDiffuse(vWorld, N, base, 0.30) * 0.90;
  float inner = exp(-length(vWorld.xz) * 0.22) * smoothstep(10.5, 1.0, vWorld.y);
  col += base * vec3(1.0, 0.45, 0.12) * inner * 0.35;
  col += base * vec3(1.2, 0.6, 0.2) * (0.03 + 0.08 * inner);

  float snow = smoothstep(0.30, 0.90, N.y) * 0.15 * (0.4 + 0.6 * fine);
  vec3 snowCol = vec3(0.35, 0.45, 0.60) * (uAmbient * 1.2 + uMoonColor * 0.5 + directDiffuse(vWorld, N, vec3(1.0), 0.2));
  col = mix(col, snowCol, snow);

  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col += vec3(0.008, 0.016, 0.035) * rim;

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const GROUND_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float n = fbm2(vWorld.xz * 0.35);
  float n2 = noise2(vWorld.xz * 2.7);
  vec3 base = mix(vec3(0.08, 0.13, 0.24), vec3(0.34, 0.42, 0.58), n * 0.65 + n2 * 0.35);
  base *= 0.75 + 0.25 * fbm2(vWorld.xz * 1.7 + 4.0);

  vec3 col = base * (uAmbient * 0.75 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.38);
  col += directDiffuse(vWorld, N, base, 0.15);
  col += directSpecular(vWorld, N, V, 0.55, 0.0) * vec3(0.35, 0.45, 0.65);

  float r = length(vWorld.xz);
  float pool = exp(-r * r * 0.055);
  float poolAng = atan(vWorld.z, vWorld.x);
  vec3 poolCol = mix(vec3(1.0, 0.45, 0.12), vec3(0.95, 0.22, 0.10), 0.5 + 0.5 * sin(poolAng * 3.0 + 0.7));
  float poolNoise = 0.70 + 0.30 * fbm2(vWorld.xz * 1.3 + 3.0);
  col += poolCol * pool * 0.30 * poolNoise;
  vec2 qRed = vWorld.xz - vec2(2.8, 1.2);
  vec2 qBlue = vWorld.xz - vec2(-2.2, 2.6);
  col += vec3(0.90, 0.08, 0.06) * exp(-dot(qRed, qRed) * 0.9) * 0.10;
  col += vec3(0.10, 0.25, 0.90) * exp(-dot(qBlue, qBlue) * 0.9) * 0.08;
  col += vec3(0.20, 0.30, 0.65) * exp(-r * r * 0.020) * 0.04;

  vec2 cell = floor(vWorld.xz * 34.0);
  vec2 f = fract(vWorld.xz * 34.0) - 0.5;
  float h = hash21(cell);
  vec2 off = (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.7;
  float d = length(f - off);
  float glint = smoothstep(0.09, 0.0, d) * step(0.84, h);
  float viewGlint = pow(max(dot(reflect(-V, N), normalize(uMoonDir + vec3(0.25, 0.1, 0.15))), 0.0), 36.0);
  float tw = 0.55 + 0.45 * sin(uTime * 1.7 + h * 40.0);
  col += vec3(0.75, 0.88, 1.0) * glint * (0.35 + viewGlint * 3.5) * tw;
  col += directSpecular(vWorld, N, V, 0.18, 0.0) * vec3(1.0, 0.55, 0.20) * 0.35;

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const BARK_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
uniform sampler2D uBark;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 tex = texture(uBark, vec2(vUv.x * 3.0, vUv.y * 2.0)).rgb;
  vec3 base = tex * vColor * vec3(1.10, 0.95, 0.85);
  float snow = smoothstep(0.35, 0.90, N.y) * (0.35 + 0.65 * noise2(vWorld.xz * 3.0 + vWorld.y));
  vec3 col = base * (uAmbient * 0.8 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.4);
  col += directDiffuse(vWorld, N, base, 0.10);
  col += directSpecular(vWorld, N, V, 0.70, 0.0) * 0.15;
  vec3 snowCol = vec3(0.62, 0.74, 0.92) * (uAmbient * 1.2 + uMoonColor * 0.5 + directDiffuse(vWorld, N, vec3(1.0), 0.2));
  col = mix(col, snowCol, clamp(snow * 0.55, 0.0, 0.75));
  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const FOLIAGE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
uniform sampler2D uFoliage;
uniform sampler2D uSnowTex;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vTint;
in float vSnow;
in float vPhase;
in vec3 vCenter;
in float vVariation;
out vec4 outColor;
void main() {
  vec4 tex = texture(uFoliage, vUv);
  if (tex.a < 0.06) discard;
  vec4 snowTex = texture(uSnowTex, vUv);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = tex.rgb * vTint;

  float radial = length(vCenter.xz);
  float ao = mix(0.42, 1.0, smoothstep(0.4, 4.8, radial));
  ao *= mix(0.62, 1.0, smoothstep(0.4, 9.5, vCenter.y));
  float variation = 0.88 + 0.24 * hash21(vCenter.xz * 7.0 + vCenter.y);
  base *= variation;

  vec3 col = base * (uAmbient * ao + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.35 * ao);
  col += directDiffuse(vWorld, N, base, 0.35) * ao * 2.4;
  float innerGlow = exp(-radial * 0.55) * smoothstep(10.5, 1.0, vCenter.y);
  col += base * vec3(1.0, 0.42, 0.10) * innerGlow * 0.40;
  col += directSpecular(vWorld, N, V, 0.72, 0.0) * vec3(0.25, 0.35, 0.25) * 0.35;

  float back = pow(max(dot(-N, V), 0.0), 2.0);
  col += base * vec3(1.0, 0.45, 0.12) * back * 0.16;

  float snowMask = clamp(snowTex.a * vSnow * 1.35, 0.0, 1.0);
  vec3 snowLight = uAmbient * 1.4 + uMoonColor * 0.8 + directDiffuse(vWorld, N, vec3(1.0), 0.25);
  vec3 snowCol = vec3(0.72, 0.82, 0.98) * snowLight;
  col = mix(col, snowCol, snowMask * 0.35);

  col += vec3(0.35, 0.55, 0.90) * pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.06;
  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Fragment shaders: ornaments, gifts, ribbons, small details, star, lights.
  // ---------------------------------------------------------------------------

  const ORNAMENT_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float metal = vParams.x;
  float rough = vParams.y;
  float ndv = max(dot(N, V), 0.0);
  vec3 R = reflect(-V, N);
  vec3 env = envColor(R);
  vec3 base = vColor;

  vec3 keyDir = normalize(vec3(-0.45, 0.75, 0.55));
  float key = max(dot(N, keyDir), 0.0);
  float moon = max(dot(N, uMoonDir), 0.0);
  vec3 col = base * (uAmbient * 0.35 + uMoonColor * moon * 0.55 + vec3(1.0, 0.55, 0.20) * key * 0.85);
  col += base * vec3(1.0, 0.45, 0.12) * 0.06;
  col += directDiffuse(vWorld, N, base, 0.05) * (1.0 - metal * 0.85) * 0.22;
  col += directSpecular(vWorld, N, V, rough, metal) * (0.35 + metal * 1.40);

  vec3 H = normalize(keyDir + V);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, H), 0.0), 260.0) * 5.0;
  vec3 H2 = normalize(uMoonDir + V);
  col += vec3(0.75, 0.85, 1.0) * pow(max(dot(N, H2), 0.0), 180.0) * 2.0;

  float fres = pow(1.0 - ndv, 3.0);
  col += env * mix(0.18, 1.00, metal) * (0.30 + 0.70 * fres);
  col += env * base * metal * 0.60;
  col *= mix(0.25, 1.0, smoothstep(0.0, 0.80, ndv));

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const GIFT_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vLocal;
in vec3 vColor1;
in vec3 vColor2;
in vec4 vParams;
out vec4 outColor;

vec3 wrappingPattern(vec2 uv, vec3 local, float pat, vec3 c1, vec3 c2) {
  vec3 base = c1;
  if (pat < 0.5) {
    base *= 0.90 + 0.20 * noise2(local.xy * 24.0 + local.z * 13.0);
  } else if (pat < 1.5) {
    float s = smoothstep(0.42, 0.50, abs(fract((local.x + local.z) * 9.0) - 0.5));
    base = mix(base, c2, s * 0.80);
  } else if (pat < 2.5) {
    vec2 g = fract(uv * 6.0) - 0.5;
    float d = length(g);
    base = mix(base, c2, smoothstep(0.20, 0.13, d));
  } else if (pat < 3.5) {
    vec2 g = fract(uv * 5.0) - 0.5;
    float d = length(g);
    float star = smoothstep(0.14, 0.0, d);
    star += smoothstep(0.035, 0.0, abs(g.x)) * smoothstep(0.20, 0.0, abs(g.y));
    star += smoothstep(0.035, 0.0, abs(g.y)) * smoothstep(0.20, 0.0, abs(g.x));
    base = mix(base, c2, clamp(star, 0.0, 1.0));
  } else if (pat < 4.5) {
    float s = step(0.5, fract((uv.x + uv.y) * 5.0));
    base = mix(base, c2, s * 0.75);
  } else {
    float a = step(0.5, fract(uv.x * 6.0));
    float b = step(0.5, fract(uv.y * 6.0));
    base = mix(base, c2, max(a, b) * 0.55);
  }
  return base;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = wrappingPattern(vUv, vLocal, vParams.x, vColor1, vColor2);
  base *= 0.92 + 0.16 * noise2(vLocal.xy * 40.0 + vLocal.z * 17.0);

  vec3 col = base * (uAmbient * 0.9 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.45);
  col += directDiffuse(vWorld, N, base, 0.10) * 2.00;
  col += directSpecular(vWorld, N, V, vParams.y, 0.0) * 0.80;

  float snow = smoothstep(0.45, 0.90, N.y) * vParams.z * (0.45 + 0.55 * noise2(vLocal.xz * 12.0));
  vec3 snowCol = vec3(0.72, 0.82, 0.98) * (uAmbient * 1.3 + uMoonColor * 0.6 + directDiffuse(vWorld, N, vec3(1.0), 0.2));
  col = mix(col, snowCol, clamp(snow * 0.55, 0.0, 0.65));

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const RIBBON_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor;
  float edge = smoothstep(0.40, 0.50, abs(vUv.y - 0.5));
  base = mix(base, vec3(0.95, 0.70, 0.28), edge * 0.25);
  base *= 0.86 + 0.14 * sin(vUv.x * 90.0 + vUv.y * 8.0);

  vec3 col = base * (uAmbient * 0.9 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.5);
  col += directDiffuse(vWorld, N, base, 0.15);
  float sheen = pow(max(dot(N, normalize(V + uMoonDir)), 0.0), 24.0);
  col += vec3(1.0, 0.78, 0.42) * sheen * 0.35;
  col += directSpecular(vWorld, N, V, 0.25, 0.35) * 0.55;

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const PINECONE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor * (0.80 + 0.40 * noise2(vUv * 18.0));
  vec3 col = base * (uAmbient * 0.8 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.4);
  col += directDiffuse(vWorld, N, base, 0.20);
  col += directSpecular(vWorld, N, V, 0.65, 0.0) * 0.20;

  float snow = smoothstep(0.25, 0.85, N.y) * vParams.x * (0.40 + 0.60 * noise2(vWorld.xz * 8.0));
  vec3 snowCol = vec3(0.72, 0.82, 0.98) * (uAmbient * 1.3 + uMoonColor * 0.6 + directDiffuse(vWorld, N, vec3(1.0), 0.2));
  col = mix(col, snowCol, clamp(snow * 0.70, 0.0, 0.80));

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const BELL_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor;
  vec3 env = envColor(reflect(-V, N));
  float metal = vParams.x;
  float rough = vParams.y;

  vec3 col = base * (uAmbient * 0.7 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.5);
  col += directDiffuse(vWorld, N, base, 0.05) * 0.45;
  col += directSpecular(vWorld, N, V, rough, metal) * 1.5;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += env * fres * mix(0.35, 1.2, metal);
  col += env * base * 0.55;
  col += base * vParams.w * (0.55 + 0.45 * sin(uTime * 1.5 + vParams.z));

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const CANE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  float stripe = step(0.5, fract(vUv.y * vParams.x));
  vec3 base = mix(vec3(0.72, 0.018, 0.028), vec3(0.95, 0.93, 0.88), stripe);
  base *= vColor;

  vec3 col = base * (uAmbient * 0.9 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.5);
  col += directDiffuse(vWorld, N, base, 0.10);
  col += directSpecular(vWorld, N, V, 0.18, 0.0) * 0.9;
  vec3 H = normalize(uMoonDir + V);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, H), 0.0), 90.0) * 0.7;

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const ICICLE_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - abs(dot(N, V)), 2.0);
  vec3 col = vec3(0.20, 0.35, 0.55) * 0.25 + vec3(0.65, 0.85, 1.0) * fres * 0.8;
  col += directSpecular(vWorld, N, V, 0.08, 0.0) * 2.0;
  vec3 H = normalize(uMoonDir + V);
  col += vec3(1.0) * pow(max(dot(N, H), 0.0), 120.0) * 2.0;
  float alpha = 0.18 + fres * 0.55;
  outColor = vec4(col, alpha);
}
`;

  const STAR_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vec3(1.0, 0.62, 0.16);
  vec3 env = envColor(reflect(-V, N));

  vec3 col = base * (uAmbient * 0.8 + uMoonColor * 0.5);
  col += directDiffuse(vWorld, N, base, 0.10) * 0.8;
  col += directSpecular(vWorld, N, V, 0.16, 0.9) * 1.2;
  col += env * base * 0.5;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col += vec3(1.0, 0.72, 0.28) * fres * 0.8;
  col += vec3(1.0, 0.62, 0.18) * (0.34 + 0.10 * sin(uTime * 1.7));

  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  const BULB_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec2 vUv;
in vec3 vColor;
in vec4 vParams;
out vec4 outColor;
void main() {
  vec2 uv = vUv;
  float r = length(uv);
  if (r > 1.0) discard;
  float tw = 0.72 + 0.28 * sin(uTime * vParams.y + vParams.x) + 0.08 * sin(uTime * vParams.y * 2.3 + vParams.x * 1.7);
  tw = clamp(tw, 0.35, 1.25);
  float halo = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r));
  float core = 0.0;
  if (vParams.z > 0.001) core = smoothstep(vParams.z, vParams.z * 0.12, r);
  float flare = exp(-abs(uv.x) * 22.0) * exp(-abs(uv.y) * 2.8) + exp(-abs(uv.y) * 22.0) * exp(-abs(uv.x) * 2.8);
  float a = halo * 0.65 + core * 0.75 + flare * 0.08 * core;
  vec3 col = vColor * (a * vParams.w * tw);
  outColor = vec4(col, 1.0);
}
`;

  const SNOW_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec2 vUv;
in float vAlpha;
in float vWarm;
in float vPhase;
out vec4 outColor;
void main() {
  vec2 uv = vUv;
  float r = length(uv);
  if (r > 1.0) discard;
  float soft = smoothstep(1.0, 0.0, r);
  soft *= soft;
  float spikes = exp(-abs(uv.x) * 16.0) * exp(-abs(uv.y) * 2.2) + exp(-abs(uv.y) * 16.0) * exp(-abs(uv.x) * 2.2);
  float a = clamp(soft * 0.55 + spikes * 0.10, 0.0, 1.0) * vAlpha;
  vec3 cool = vec3(0.72, 0.84, 1.0);
  vec3 warm = vec3(1.0, 0.72, 0.38);
  vec3 col = mix(cool, warm, vWarm) * (0.75 + 0.35 * sin(uTime * 1.3 + vPhase));
  outColor = vec4(col, a * 0.95);
}
`;

  const THREAD_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + `
in vec3 vColor;
out vec4 outColor;
void main() {
  outColor = vec4(vColor * 0.8, 0.75);
}
`;

  const DISTANT_FS = GLSL_HEAD + GLSL_CONST + FRAG_UNIFORMS + COMMON_FUNCS + `
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 col = vColor * (uAmbient * 1.2 + uMoonColor * max(dot(N, uMoonDir), 0.0) * 0.5);
  col += vec3(0.035, 0.055, 0.10) * pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col = applyFog(col, vWorld);
  outColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // HDR bloom and final filmic composite.
  // ---------------------------------------------------------------------------

  const BRIGHT_FS = GLSL_HEAD + `
uniform sampler2D uTex;
uniform float uThreshold;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  float knee = 0.6;
  float soft = clamp(l - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 0.0001);
  float contrib = max(soft, l - uThreshold) / max(l, 0.0001);
  outColor = vec4(c * contrib, 1.0);
}
`;

  const DOWN_FS = GLSL_HEAD + `
uniform sampler2D uTex;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  c += texture(uTex, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  c += texture(uTex, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  c += texture(uTex, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  outColor = vec4(c * 0.25, 1.0);
}
`;

  const BLUR_FS = GLSL_HEAD + `
uniform sampler2D uTex;
uniform vec2 uDir;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.2308).rgb + texture(uTex, vUv - uDir * 3.2308).rgb) * 0.070270;
  outColor = vec4(c, 1.0);
}
`;

  const GLOW_FS = GLSL_HEAD + `
uniform mat4 uViewProj;
uniform vec3 uGlowCenter;
uniform vec2 uResolution;
uniform vec3 uGlowColor;
uniform float uGlowIntensity;
uniform float uGlowScale;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 clip = uViewProj * vec4(uGlowCenter, 1.0);
  vec2 ndc = clip.xy / max(clip.w, 0.0001);
  vec2 p = vUv * 2.0 - 1.0;
  vec2 d = p - ndc;
  d.x *= uResolution.x / max(uResolution.y, 1.0);
  d.y *= 0.72;
  d /= max(uGlowScale, 0.001);
  float r = length(d);
  float glow = exp(-r * r * 3.2);
  glow *= 0.82 + 0.18 * sin(r * 18.0 + uGlowCenter.y * 2.0);
  vec3 col = uGlowColor * glow * uGlowIntensity;
  outColor = vec4(col, 1.0);
}
`;

  const COMPOSITE_FS = GLSL_HEAD + `
uniform sampler2D uScene;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uTime;
uniform vec2 uResolution;
in vec2 vUv;
out vec4 outColor;

vec3 aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom0, vUv).rgb * 0.36;
  bloom += texture(uBloom1, vUv).rgb * 0.28;
  bloom += texture(uBloom2, vUv).rgb * 0.22;
  bloom += texture(uBloom3, vUv).rgb * 0.14;

  vec3 col = scene + bloom * uBloomStrength;
  col *= uExposure;
  col = aces(col);

  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col * vec3(0.92, 0.97, 1.10), col * vec3(1.05, 1.00, 0.94), smoothstep(0.15, 0.80, l));
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));

  float vig = smoothstep(1.25, 0.35, length(vUv - 0.5) * 1.35);
  col *= mix(0.78, 1.0, vig);

  float grain = hash21(vUv * uResolution + uTime * 13.0) - 0.5;
  col += grain * 0.012;
  outColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Compile programs.
  // ---------------------------------------------------------------------------

  const programs = {
    sky: createProgram(FULLSCREEN_VS, SKY_FS),
    ground: createProgram(SIMPLE_VS, GROUND_FS),
    core: createProgram(SIMPLE_VS, CORE_FS),
    bark: createProgram(SIMPLE_VS, BARK_FS),
    foliage: createProgram(FOLIAGE_VS, FOLIAGE_FS),
    needle: createProgram(NEEDLE_VS, NEEDLE_FS),
    ornament: createProgram(ORNAMENT_VS, ORNAMENT_FS),
    gift: createProgram(GIFT_VS, GIFT_FS),
    ribbon: createProgram(SIMPLE_VS, RIBBON_FS),
    pinecone: createProgram(DETAIL_VS, PINECONE_FS),
    bell: createProgram(DETAIL_VS, BELL_FS),
    cane: createProgram(DETAIL_VS, CANE_FS),
    icicle: createProgram(DETAIL_VS, ICICLE_FS),
    star: createProgram(STAR_VS, STAR_FS),
    bulb: createProgram(BULB_VS, BULB_FS),
    snow: createProgram(SNOW_VS, SNOW_FS),
    thread: createProgram(THREAD_VS, THREAD_FS),
    distant: createProgram(SIMPLE_VS, DISTANT_FS),
    bright: createProgram(FULLSCREEN_VS, BRIGHT_FS),
    glow: createProgram(FULLSCREEN_VS, GLOW_FS),
    down: createProgram(FULLSCREEN_VS, DOWN_FS),
    blur: createProgram(FULLSCREEN_VS, BLUR_FS),
    composite: createProgram(FULLSCREEN_VS, COMPOSITE_FS)
  };

  // ---------------------------------------------------------------------------
  // Upload geometry and instance data.
  // ---------------------------------------------------------------------------

  function createMeshFromArrays(arrays, attribDefs, count) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const built = [];
    for (const def of attribDefs) {
      const source = def.data || arrays[def.key];
      const data = source instanceof Float32Array ? source : new Float32Array(source);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(def.loc);
      gl.vertexAttribPointer(def.loc, def.size, gl.FLOAT, false, 0, 0);
      built.push({ loc: def.loc, size: def.size, buffer });
    }
    gl.bindVertexArray(null);
    return { vao, count, attribs: built };
  }

  function createInstancedMesh(base, instanceData, instanceAttribs) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const a of base.attribs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer);
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, 0, 0);
    }
    const strideFloats = instanceAttribs.reduce((sum, a) => sum + a.size, 0);
    const strideBytes = strideFloats * 4;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.STATIC_DRAW);
    let offset = 0;
    for (const a of instanceAttribs) {
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, strideBytes, offset);
      gl.vertexAttribDivisor(a.loc, 1);
      offset += a.size * 4;
    }
    gl.bindVertexArray(null);
    return {
      vao,
      count: base.count,
      instanceCount: instanceData.length / strideFloats,
      buffer
    };
  }

  const quadBase = createMeshFromArrays(
    {
      corner: [
        -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
        -0.5, -0.5, 0.5, 0.5, -0.5, 0.5
      ]
    },
    [{ loc: 0, size: 2, key: 'corner' }],
    6
  );

  const sphereArrays = newArrays();
  addSphere(sphereArrays, [0, 0, 0], 1, 28, 20, [1, 1, 1]);
  const sphereBase = createMeshFromArrays(
    sphereArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' }
    ],
    sphereArrays.pos.length / 3
  );

  const boxArrays = newArrays();
  addBox(boxArrays, [0, 0, 0], [1, 1, 1], 0, [1, 1, 1]);
  const boxBase = createMeshFromArrays(
    boxArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' }
    ],
    boxArrays.pos.length / 3
  );

  const pineconeArrays = newArrays();
  addPineconeMesh(pineconeArrays);
  const pineconeBase = createMeshFromArrays(
    pineconeArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' },
      { loc: 3, size: 3, key: 'col' }
    ],
    pineconeArrays.pos.length / 3
  );

  const bellArrays = newArrays();
  addBellMesh(bellArrays);
  const bellBase = createMeshFromArrays(
    bellArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' },
      { loc: 3, size: 3, key: 'col' }
    ],
    bellArrays.pos.length / 3
  );

  const caneArrays = newArrays();
  addCandyCaneMesh(caneArrays);
  const caneBase = createMeshFromArrays(
    caneArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' },
      { loc: 3, size: 3, key: 'col' }
    ],
    caneArrays.pos.length / 3
  );

  const icicleArrays = newArrays();
  addIcicleMesh(icicleArrays);
  const icicleBase = createMeshFromArrays(
    icicleArrays,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' },
      { loc: 3, size: 3, key: 'col' }
    ],
    icicleArrays.pos.length / 3
  );

  const simpleAttribs = [
    { loc: 0, size: 3, key: 'pos' },
    { loc: 1, size: 3, key: 'norm' },
    { loc: 2, size: 2, key: 'uv' },
    { loc: 3, size: 3, key: 'col' }
  ];

  const groundMesh = createMeshFromArrays(scene.ground, simpleAttribs, scene.ground.pos.length / 3);
  const barkMesh = createMeshFromArrays(scene.bark, simpleAttribs, scene.bark.pos.length / 3);
  const coreMesh = createMeshFromArrays(scene.core, simpleAttribs, scene.core.pos.length / 3);
  const distantMesh = createMeshFromArrays(scene.distant, simpleAttribs, scene.distant.pos.length / 3);
  const ribbonMesh = createMeshFromArrays(scene.ribbons, simpleAttribs, scene.ribbons.pos.length / 3);
  const starMesh = createMeshFromArrays(
    scene.star,
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'norm' },
      { loc: 2, size: 2, key: 'uv' }
    ],
    scene.star.pos.length / 3
  );

  const threadPos = [];
  const threadCol = [];
  for (const t of scene.threads) {
    threadPos.push(t.a[0], t.a[1], t.a[2], t.b[0], t.b[1], t.b[2]);
    threadCol.push(t.color[0], t.color[1], t.color[2], t.color[0], t.color[1], t.color[2]);
  }
  const threadMesh = createMeshFromArrays(
    { pos: threadPos, col: threadCol },
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 3, key: 'col' }
    ],
    threadPos.length / 3
  );

  function makeFoliageData(list) {
    const data = new Float32Array(list.length * 18);
    list.forEach((f, i) => {
      const o = i * 18;
      data.set(f.center, o);
      data.set(f.axisU, o + 3);
      data.set(f.axisV, o + 6);
      data.set(f.size, o + 9);
      data.set(f.tint, o + 11);
      data[o + 14] = f.snow;
      data[o + 15] = f.phase;
      data[o + 16] = f.bend;
      data[o + 17] = f.variation;
    });
    return data;
  }
  const foliageAttribs = [
    { loc: 1, size: 3 },
    { loc: 2, size: 3 },
    { loc: 3, size: 3 },
    { loc: 4, size: 2 },
    { loc: 5, size: 3 },
    { loc: 6, size: 4 }
  ];
  const foliageMesh = createInstancedMesh(quadBase, makeFoliageData(scene.foliage), foliageAttribs);
  const boughMesh = createInstancedMesh(quadBase, makeFoliageData(scene.boughs), foliageAttribs);

  const ornamentData = new Float32Array(scene.ornaments.length * 13);
  scene.ornaments.forEach((o, i) => {
    const p = i * 13;
    ornamentData.set(o.center, p);
    ornamentData.set(o.scale, p + 3);
    ornamentData.set(o.color, p + 6);
    ornamentData[p + 9] = o.metal;
    ornamentData[p + 10] = o.rough;
    ornamentData[p + 11] = o.phase;
    ornamentData[p + 12] = o.variation;
  });
  const ornamentMesh = createInstancedMesh(sphereBase, ornamentData, [
    { loc: 3, size: 3 },
    { loc: 4, size: 3 },
    { loc: 5, size: 3 },
    { loc: 6, size: 4 }
  ]);

  const giftData = new Float32Array(scene.gifts.length * 17);
  scene.gifts.forEach((g, i) => {
    const p = i * 17;
    giftData.set(g.center, p);
    giftData.set(g.size, p + 3);
    giftData[p + 6] = g.rotY;
    giftData.set(g.color1, p + 7);
    giftData.set(g.color2, p + 10);
    giftData[p + 13] = g.pattern;
    giftData[p + 14] = g.rough;
    giftData[p + 15] = g.snow;
    giftData[p + 16] = g.phase;
  });
  const giftMesh = createInstancedMesh(boxBase, giftData, [
    { loc: 3, size: 3 },
    { loc: 4, size: 3 },
    { loc: 5, size: 1 },
    { loc: 6, size: 3 },
    { loc: 7, size: 3 },
    { loc: 8, size: 4 }
  ]);

  function makeDetailData(list) {
    const data = new Float32Array(list.length * 19);
    list.forEach((d, i) => {
      const p = i * 19;
      data.set(d.center, p);
      data.set(d.axisX, p + 3);
      data.set(d.axisY, p + 6);
      data.set(d.axisZ, p + 9);
      data.set(d.color, p + 12);
      data.set(d.params, p + 15);
    });
    return data;
  }

  const detailAttribs = [
    { loc: 4, size: 3 },
    { loc: 5, size: 3 },
    { loc: 6, size: 3 },
    { loc: 7, size: 3 },
    { loc: 8, size: 3 },
    { loc: 9, size: 4 }
  ];

  const pineconeMesh = createInstancedMesh(pineconeBase, makeDetailData(scene.pinecones), detailAttribs);
  const bellMesh = createInstancedMesh(bellBase, makeDetailData(scene.bells), detailAttribs);
  const caneMesh = createInstancedMesh(caneBase, makeDetailData(scene.canes), detailAttribs);
  const icicleMesh = createInstancedMesh(icicleBase, makeDetailData(scene.icicles), detailAttribs);

  const bulbData = new Float32Array(scene.bulbs.length * 11);
  scene.bulbs.forEach((b, i) => {
    const p = i * 11;
    bulbData.set(b.center, p);
    bulbData.set(b.color, p + 3);
    bulbData[p + 6] = b.size;
    bulbData[p + 7] = b.phase;
    bulbData[p + 8] = b.speed;
    bulbData[p + 9] = b.core;
    bulbData[p + 10] = b.intensity;
  });
  const bulbMesh = createInstancedMesh(quadBase, bulbData, [
    { loc: 1, size: 3 },
    { loc: 2, size: 3 },
    { loc: 3, size: 1 },
    { loc: 4, size: 4 }
  ]);

  const snowData = new Float32Array(scene.snow.length * 7);
  scene.snow.forEach((s, i) => {
    const p = i * 7;
    snowData.set(s.seed, p);
    snowData[p + 3] = s.size;
    snowData[p + 4] = s.speed;
    snowData[p + 5] = s.phase;
    snowData[p + 6] = s.drift;
  });
  const snowMesh = createInstancedMesh(quadBase, snowData, [
    { loc: 1, size: 3 },
    { loc: 2, size: 4 }
  ]);


  const needleBase = createMeshFromArrays(
    {
      pos: [0, -0.5, 0, 0, 0.5, 0, 1, 0, 0],
      uv: [0, 0, 0, 1, 1, 0.5]
    },
    [
      { loc: 0, size: 3, key: 'pos' },
      { loc: 1, size: 2, key: 'uv' }
    ],
    3
  );

  const needleData = new Float32Array(scene.needles.length * 16);
  scene.needles.forEach((n, i) => {
    const o = i * 16;
    needleData.set(n.base, o);
    needleData.set(n.dir, o + 3);
    needleData.set(n.side, o + 6);
    needleData[o + 9] = n.length;
    needleData[o + 10] = n.width;
    needleData[o + 11] = n.snow;
    needleData[o + 12] = n.bend;
    needleData.set(n.color, o + 13);
  });
  const needleMesh = createInstancedMesh(needleBase, needleData, [
    { loc: 2, size: 3 },
    { loc: 3, size: 3 },
    { loc: 4, size: 3 },
    { loc: 5, size: 4 },
    { loc: 6, size: 3 }
  ]);

  const fsVao = gl.createVertexArray();

  // ---------------------------------------------------------------------------
  // Render targets, camera, and the frame loop.
  // ---------------------------------------------------------------------------

  const params = new URLSearchParams(location.search);
  function numParam(name) {
    if (!params.has(name)) return null;
    const v = parseFloat(params.get(name));
    return Number.isFinite(v) ? v : null;
  }
  const FIXED_T = numParam('t');
  const AZ_OVERRIDE = numParam('az');
  const DIST_OVERRIDE = numParam('dist');
  const CAM_Y_OVERRIDE = numParam('camY');
  const TARGET_Y_OVERRIDE = numParam('targetY');
  const FOV_OVERRIDE = numParam('fov');
  const SCALE_OVERRIDE = numParam('scale');
  const FREEZE = params.get('freeze') === '1';

  let sceneTarget = null;
  let bloomLevels = [];
  let renderW = 1;
  let renderH = 1;
  let targetFloat = false;

  function createTarget(w, h, float, withDepth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (float) {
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

    let depth = null;
    if (withDepth) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      if (depth) gl.deleteRenderbuffer(depth);
      return null;
    }
    return { fbo, tex, depth, w, h, float };
  }

  function destroyTarget(t) {
    if (!t) return;
    gl.deleteFramebuffer(t.fbo);
    gl.deleteTexture(t.tex);
    if (t.depth) gl.deleteRenderbuffer(t.depth);
  }

  function buildTargets(w, h, float) {
    const scene = createTarget(w, h, float, true);
    if (!scene) return null;
    const levels = [];
    let bw = Math.max(1, Math.floor(w / 2));
    let bh = Math.max(1, Math.floor(h / 2));
    for (let i = 0; i < 4; i++) {
      const a = createTarget(bw, bh, float, false);
      const b = createTarget(bw, bh, float, false);
      if (!a || !b) {
        if (a) destroyTarget(a);
        if (b) destroyTarget(b);
        destroyTarget(scene);
        for (const l of levels) {
          destroyTarget(l.a);
          destroyTarget(l.b);
        }
        return null;
      }
      levels.push({ w: bw, h: bh, a, b });
      bw = Math.max(1, Math.floor(bw / 2));
      bh = Math.max(1, Math.floor(bh / 2));
    }
    return { scene, levels, float };
  }

  function destroyTargets() {
    if (sceneTarget) destroyTarget(sceneTarget);
    sceneTarget = null;
    for (const l of bloomLevels) {
      destroyTarget(l.a);
      destroyTarget(l.b);
    }
    bloomLevels = [];
  }

  function createTargets(w, h) {
    destroyTargets();
    let built = buildTargets(w, h, useFloatTargets);
    if (!built && useFloatTargets) built = buildTargets(w, h, false);
    if (!built) throw new Error('Unable to create WebGL render targets');
    sceneTarget = built.scene;
    bloomLevels = built.levels;
    targetFloat = built.float;
  }

  function resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    let scale = SCALE_OVERRIDE !== null ? SCALE_OVERRIDE : Math.min(1.5, Math.max(1, dpr));
    const maxPixels = 5200000;
    if (cssW * cssH * scale * scale > maxPixels) {
      scale = Math.sqrt(maxPixels / (cssW * cssH));
    }
    scale = Math.max(1, scale);
    const w = Math.max(1, Math.floor(cssW * scale));
    const h = Math.max(1, Math.floor(cssH * scale));
    if (canvas.width !== w || canvas.height !== h || !sceneTarget) {
      canvas.width = w;
      canvas.height = h;
      renderW = w;
      renderH = h;
      createTargets(w, h);
    }
  }

  const BASE_FOV = (44 * PI) / 180;

  function computeCamera(time) {
    const aspect = canvas.width / Math.max(1, canvas.height);
    const fov = FOV_OVERRIDE !== null ? (FOV_OVERRIDE * PI) / 180 : BASE_FOV;
    const targetY = TARGET_Y_OVERRIDE !== null ? TARGET_Y_OVERRIDE : TREE_Y0 + 5.15;
    const halfH = 7.4;
    const halfW = 6.0;
    const tanHalf = Math.tan(fov * 0.5);
    let dist = Math.max(halfH / tanHalf, halfW / (tanHalf * aspect)) * 1.07;
    dist = clamp(dist, 12, 48);

    const angle = AZ_OVERRIDE !== null ? AZ_OVERRIDE : 0.7 + time * 0.06;
    const radius = DIST_OVERRIDE !== null ? DIST_OVERRIDE : dist * (1 + 0.012 * Math.sin(time * 0.17));
    const camY = CAM_Y_OVERRIDE !== null
      ? CAM_Y_OVERRIDE
      : targetY + 0.85 + Math.sin(time * 0.085) * 0.85 + Math.sin(time * 0.031 + 1.1) * 0.28;

    const eye = [Math.sin(angle) * radius, camY, Math.cos(angle) * radius];
    const target = [0, targetY, 0];
    const forward = norm3(sub3(target, eye));
    const right = norm3(cross3(forward, [0, 1, 0]));
    const up = cross3(right, forward);
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const proj = mat4Perspective(fov, aspect, 0.05, 140);
    const viewProj = mat4Multiply(proj, view);

    return {
      eye,
      target,
      forward,
      right,
      up,
      fov,
      aspect,
      view,
      proj,
      viewProj,
      radius,
      angle,
      tanX: Math.tan(fov * 0.5) * aspect,
      tanY: Math.tan(fov * 0.5)
    };
  }

  const AMBIENT = [0.030, 0.045, 0.080];
  const MOON_DIR = norm3([-0.45, 0.75, 0.35]);
  const MOON_COLOR = [0.12, 0.18, 0.32];
  const FOG_COLOR = [0.010, 0.018, 0.040];
  const FOG_DENSITY = 0.018;

  const lightPosArray = new Float32Array(MAX_LIGHTS * 4);
  const lightColorArray = new Float32Array(MAX_LIGHTS * 3);
  scene.lightProbes.forEach((p, i) => {
    if (i >= MAX_LIGHTS) return;
    lightPosArray[i * 4] = p.pos[0];
    lightPosArray[i * 4 + 1] = p.pos[1];
    lightPosArray[i * 4 + 2] = p.pos[2];
    lightPosArray[i * 4 + 3] = p.intensity;
    lightColorArray[i * 3] = p.color[0];
    lightColorArray[i * 3 + 1] = p.color[1];
    lightColorArray[i * 3 + 2] = p.color[2];
  });
  const LIGHT_COUNT = Math.min(MAX_LIGHTS, scene.lightProbes.length);

  function setCommon(prog, camera, time) {
    prog.use();
    gl.uniformMatrix4fv(prog.loc('uViewProj'), false, camera.viewProj);
    gl.uniform3fv(prog.loc('uCamPos'), camera.eye);
    gl.uniform3fv(prog.loc('uCamRight'), camera.right);
    gl.uniform3fv(prog.loc('uCamUp'), camera.up);
    gl.uniform3fv(prog.loc('uCamForward'), camera.forward);
    gl.uniform2f(prog.loc('uTanFov'), camera.tanX, camera.tanY);
    gl.uniform1f(prog.loc('uTime'), time);
    gl.uniform3fv(prog.loc('uAmbient'), AMBIENT);
    gl.uniform3fv(prog.loc('uMoonDir'), MOON_DIR);
    gl.uniform3fv(prog.loc('uMoonColor'), MOON_COLOR);
    gl.uniform3fv(prog.loc('uFogColor'), FOG_COLOR);
    gl.uniform1f(prog.loc('uFogDensity'), FOG_DENSITY);
    gl.uniform1f(prog.loc('uTreeBaseY'), TREE_Y0);
    gl.uniform1i(prog.loc('uLightCount'), LIGHT_COUNT);
    gl.uniform4fv(prog.loc('uLightPos'), lightPosArray);
    gl.uniform3fv(prog.loc('uLightColor'), lightColorArray);
  }

  function bindTexture(unit, tex, name, prog) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.loc(name), unit);
  }

  function drawMesh(mesh) {
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function drawInstanced(mesh) {
    gl.bindVertexArray(mesh.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, mesh.instanceCount);
  }

  function drawFullscreen() {
    gl.bindVertexArray(fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function blurTarget(src, dst, w, h, dx, dy) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, w, h);
    programs.blur.use();
    bindTexture(0, src.tex, 'uTex', programs.blur);
    gl.uniform2f(programs.blur.loc('uDir'), dx / w, dy / h);
    drawFullscreen();
  }

  function renderBloom() {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);

    const l0 = bloomLevels[0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, l0.a.fbo);
    gl.viewport(0, 0, l0.w, l0.h);
    programs.bright.use();
    bindTexture(0, sceneTarget.tex, 'uTex', programs.bright);
    gl.uniform1f(programs.bright.loc('uThreshold'), 0.62);
    drawFullscreen();

    blurTarget(l0.a, l0.b, l0.w, l0.h, 1, 0);
    blurTarget(l0.b, l0.a, l0.w, l0.h, 0, 1);

    for (let i = 1; i < bloomLevels.length; i++) {
      const prev = bloomLevels[i - 1];
      const cur = bloomLevels[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, cur.a.fbo);
      gl.viewport(0, 0, cur.w, cur.h);
      programs.down.use();
      bindTexture(0, prev.a.tex, 'uTex', programs.down);
      gl.uniform2f(programs.down.loc('uTexel'), 1 / prev.w, 1 / prev.h);
      drawFullscreen();
      blurTarget(cur.a, cur.b, cur.w, cur.h, 1, 0);
      blurTarget(cur.b, cur.a, cur.w, cur.h, 0, 1);
    }
  }

  let lastCamera = null;
  let lastTime = 0;

  function render(time, camera) {
    lastCamera = camera;
    lastTime = time;

    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
    gl.viewport(0, 0, renderW, renderH);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);

    // Sky.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    programs.sky.use();
    setCommon(programs.sky, camera, time);
    drawFullscreen();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // Opaque world.
    programs.ground.use();
    setCommon(programs.ground, camera, time);
    drawMesh(groundMesh);

    programs.distant.use();
    setCommon(programs.distant, camera, time);
    drawMesh(distantMesh);

    // Atmospheric warmth around the tree and star.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    programs.glow.use();
    setCommon(programs.glow, camera, time);
    gl.uniform2f(programs.glow.loc('uResolution'), renderW, renderH);
    gl.uniform3f(programs.glow.loc('uGlowCenter'), 0, TREE_Y0 + 5.2, 0);
    gl.uniform3f(programs.glow.loc('uGlowColor'), 1.0, 0.48, 0.14);
    gl.uniform1f(programs.glow.loc('uGlowIntensity'), 0.10);
    gl.uniform1f(programs.glow.loc('uGlowScale'), 1.0);
    drawFullscreen();
    gl.uniform3f(programs.glow.loc('uGlowCenter'), 0, STAR_Y, 0);
    gl.uniform3f(programs.glow.loc('uGlowColor'), 1.0, 0.72, 0.30);
    gl.uniform1f(programs.glow.loc('uGlowIntensity'), 0.14);
    gl.uniform1f(programs.glow.loc('uGlowScale'), 0.32);
    drawFullscreen();
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    programs.bark.use();
    setCommon(programs.bark, camera, time);
    bindTexture(0, barkTexture, 'uBark', programs.bark);
    drawMesh(barkMesh);

    programs.core.use();
    setCommon(programs.core, camera, time);
    drawMesh(coreMesh);

    programs.needle.use();
    setCommon(programs.needle, camera, time);
    drawInstanced(needleMesh);

    programs.ornament.use();
    setCommon(programs.ornament, camera, time);
    drawInstanced(ornamentMesh);

    programs.gift.use();
    setCommon(programs.gift, camera, time);
    drawInstanced(giftMesh);

    programs.ribbon.use();
    setCommon(programs.ribbon, camera, time);
    drawMesh(ribbonMesh);

    programs.pinecone.use();
    setCommon(programs.pinecone, camera, time);
    drawInstanced(pineconeMesh);

    programs.bell.use();
    setCommon(programs.bell, camera, time);
    drawInstanced(bellMesh);

    programs.cane.use();
    setCommon(programs.cane, camera, time);
    drawInstanced(caneMesh);

    programs.star.use();
    setCommon(programs.star, camera, time);
    const starModel = mat4Translation(0, STAR_Y, 0);
    gl.uniformMatrix4fv(programs.star.loc('uModel'), false, starModel);
    drawMesh(starMesh);

    // Transparent and additive layers.
    gl.enable(gl.BLEND);
    gl.depthMask(false);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    programs.icicle.use();
    setCommon(programs.icicle, camera, time);
    drawInstanced(icicleMesh);

    programs.thread.use();
    setCommon(programs.thread, camera, time);
    gl.bindVertexArray(threadMesh.vao);
    gl.drawArrays(gl.LINES, 0, threadMesh.count);

    gl.blendFunc(gl.ONE, gl.ONE);
    programs.bulb.use();
    setCommon(programs.bulb, camera, time);
    drawInstanced(bulbMesh);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    programs.snow.use();
    setCommon(programs.snow, camera, time);
    drawInstanced(snowMesh);

    gl.disable(gl.BLEND);
    gl.depthMask(true);

    renderBloom();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    programs.composite.use();
    bindTexture(0, sceneTarget.tex, 'uScene', programs.composite);
    for (let i = 0; i < bloomLevels.length; i++) {
      bindTexture(i + 1, bloomLevels[i].a.tex, 'uBloom' + i, programs.composite);
    }
    gl.uniform1f(programs.composite.loc('uExposure'), 1.28);
    gl.uniform1f(programs.composite.loc('uBloomStrength'), 1.05);
    gl.uniform1f(programs.composite.loc('uTime'), time);
    gl.uniform2f(programs.composite.loc('uResolution'), canvas.width, canvas.height);
    drawFullscreen();
    gl.depthMask(true);
  }

  window.addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());

  resize();

  const startTime = performance.now();
  function frame(now) {
    const elapsed = (now - startTime) / 1000;
    const time = FIXED_T !== null ? FIXED_T : elapsed;
    const camera = computeCamera(time);
    render(time, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__tree = {
    stats: scene.stats,
    getState: () => ({
      time: lastTime,
      angle: lastCamera ? lastCamera.angle : null,
      radius: lastCamera ? lastCamera.radius : null,
      eye: lastCamera ? lastCamera.eye : null,
      target: lastCamera ? lastCamera.target : null,
      fov: lastCamera ? lastCamera.fov : null,
      aspect: lastCamera ? lastCamera.aspect : null,
      renderW,
      renderH,
      targetFloat,
      lightCount: LIGHT_COUNT,
      glError: gl.getError()
    })
  };
})();
