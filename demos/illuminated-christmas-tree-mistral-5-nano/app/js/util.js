'use strict';
/* Small math / noise / color / procedural-texture helpers. No dependencies. */
window.XT = window.XT || {};
(function (XT) {

  // ---------------- RNG ----------------
  XT.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  XT.lerp = (a, b, t) => a + (b - a) * t;
  XT.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  XT.smoothstep = (a, b, x) => { const t = XT.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------------- vec3 ----------------
  XT.v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [XT.lerp(a[0], b[0], t), XT.lerp(a[1], b[1], t), XT.lerp(a[2], b[2], t)]
  };

  // Rotate vector v around unit axis by angle (Rodrigues).
  XT.rotateAround = function (v, axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const k = XT.v3.cross(axis, v);
    const d = XT.v3.dot(axis, v) * (1 - c);
    return [
      v[0] * c + k[0] * s + axis[0] * d,
      v[1] * c + k[1] * s + axis[1] * d,
      v[2] * c + k[2] * s + axis[2] * d
    ];
  };

  // ---------------- mat4 (column-major) ----------------
  XT.mat4 = {
    perspective(out, fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
      out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
      return out;
    },
    lookAt(out, eye, center, up) {
      const z = XT.v3.norm(XT.v3.sub(eye, center));
      const x = XT.v3.norm(XT.v3.cross(up, z));
      const y = XT.v3.cross(z, x);
      out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
      out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
      out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
      out[12] = -XT.v3.dot(x, eye); out[13] = -XT.v3.dot(y, eye); out[14] = -XT.v3.dot(z, eye); out[15] = 1;
      return out;
    }
  };

  // ---------------- noise ----------------
  XT.hash2 = function (x, y) {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  XT.noise2 = function (x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = XT.hash2(xi, yi), b = XT.hash2(xi + 1, yi);
    const c = XT.hash2(xi, yi + 1), d = XT.hash2(xi + 1, yi + 1);
    return XT.lerp(XT.lerp(a, b, u), XT.lerp(c, d, u), v);
  };
  XT.fbm2 = function (x, y) {
    let s = 0, amp = 0.5, f = 1;
    for (let i = 0; i < 4; i++) { s += amp * XT.noise2(x * f, y * f); f *= 2; amp *= 0.5; }
    return s;
  };

  // ---------------- color (sRGB hex -> linear rgb) ----------------
  XT.srgb2lin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  XT.hex = function (h) {
    const n = parseInt(h.slice(1), 16);
    return [
      XT.srgb2lin(((n >> 16) & 255) / 255),
      XT.srgb2lin(((n >> 8) & 255) / 255),
      XT.srgb2lin((n & 255) / 255)
    ];
  };
  XT.mixc = (a, b, t) => [XT.lerp(a[0], b[0], t), XT.lerp(a[1], b[1], t), XT.lerp(a[2], b[2], t)];
  XT.scalec = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  // ---------------- canvas textures ----------------
  XT.canvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };

  XT.barkTexture = function (seed) {
    const rnd = XT.rng(seed);
    const W = 256, H = 512;
    const c = XT.canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#2a1c12'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * W;
      const w = 2 + rnd() * 7;
      const dark = rnd() < 0.6;
      g.strokeStyle = dark
        ? 'rgba(12,8,5,' + (0.4 + rnd() * 0.4) + ')'
        : 'rgba(70,50,32,' + (0.3 + rnd() * 0.4) + ')';
      g.lineWidth = w;
      g.beginPath();
      let xx = x;
      g.moveTo(xx, -10);
      for (let y = 0; y <= H + 10; y += 24) { xx += (rnd() - 0.5) * 6; g.lineTo(xx, y); }
      g.stroke();
    }
    for (let i = 0; i < 2500; i++) {
      const x = rnd() * W, y = rnd() * H;
      g.fillStyle = 'rgba(' + ((20 + rnd() * 60) | 0) + ',' + ((14 + rnd() * 40) | 0) + ',' + ((8 + rnd() * 24) | 0) + ',' + (0.3 + rnd() * 0.5) + ')';
      g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 3);
    }
    return c;
  };

  // 4x2 atlas of festive wrapping papers.
  XT.wrapAtlas = function () {
    const cell = 256, W = cell * 4, H = cell * 2;
    const c = XT.canvas(W, H), g = c.getContext('2d');
    const patterns = [
      (x, y) => { // crimson + gold dots
        g.fillStyle = '#7c1224'; g.fillRect(x, y, cell, cell);
        g.fillStyle = '#d9a63c';
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.beginPath(); g.arc(x + 28 + i * 40, y + 28 + j * 40, 5, 0, 7); g.fill(); }
      },
      (x, y) => { // forest green + gold stripes
        g.fillStyle = '#14432a'; g.fillRect(x, y, cell, cell);
        g.fillStyle = '#c9a227';
        for (let i = 0; i < 8; i++) g.fillRect(x + i * 32 + 8, y, 10, cell);
      },
      (x, y) => { // ivory + red stripes
        g.fillStyle = '#efe6d0'; g.fillRect(x, y, cell, cell);
        g.fillStyle = '#a01828';
        for (let i = 0; i < 8; i++) g.fillRect(x, y + i * 32 + 8, cell, 10);
      },
      (x, y) => { // navy + snowflakes
        g.fillStyle = '#14204e'; g.fillRect(x, y, cell, cell);
        g.strokeStyle = '#dfe8ff'; g.lineWidth = 3;
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          const cx = x + 32 + i * 64, cy = y + 32 + j * 64;
          for (let k = 0; k < 3; k++) {
            const a = k * Math.PI / 3;
            g.beginPath(); g.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14); g.lineTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); g.stroke();
          }
        }
      },
      (x, y) => { // gold + red diagonal stripes
        g.fillStyle = '#c9a227'; g.fillRect(x, y, cell, cell);
        g.strokeStyle = '#8e1220'; g.lineWidth = 14;
        for (let i = -16; i < 32; i++) { g.beginPath(); g.moveTo(x + i * 32, y); g.lineTo(x + i * 32 + cell, y + cell); g.stroke(); }
      },
      (x, y) => { // red + white diagonal stripes
        g.fillStyle = '#a01828'; g.fillRect(x, y, cell, cell);
        g.strokeStyle = '#f2ece0'; g.lineWidth = 12;
        for (let i = -16; i < 32; i++) { g.beginPath(); g.moveTo(x + i * 32, y + cell); g.lineTo(x + i * 32 + cell, y); g.stroke(); }
      },
      (x, y) => { // green plaid
        g.fillStyle = '#1d5a38'; g.fillRect(x, y, cell, cell);
        g.strokeStyle = '#d9a63c'; g.lineWidth = 6;
        for (let i = 0; i < 4; i++) {
          g.beginPath(); g.moveTo(x + i * 64, y); g.lineTo(x + i * 64, y + cell); g.stroke();
          g.beginPath(); g.moveTo(x, y + i * 64); g.lineTo(x + cell, y + i * 64); g.stroke();
        }
      },
      (x, y) => { // ivory + gold dots
        g.fillStyle = '#f0e8d8'; g.fillRect(x, y, cell, cell);
        g.fillStyle = '#b8860b';
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.beginPath(); g.arc(x + 16 + i * 32, y + 16 + j * 32, 3, 0, 7); g.fill(); }
      }
    ];
    for (let i = 0; i < 8; i++) patterns[i]((i % 4) * cell, Math.floor(i / 4) * cell);
    return { canvas: c, cols: 4, rows: 2 };
  };

})(window.XT);
