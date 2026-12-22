// Procedural canvas-based PBR textures (marble, obsidian, brushed metal, domino relief, mandala mosaic).

function hash2(ix, iy) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(x, y, period) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u, v, baseFreq, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u * freq, v * freq, freq) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function uploadTexture(gl, canvas, { repeat = true, aniso = true } = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (aniso) {
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
      const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

function makeMarbleCanvas(size = 256, { dark = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = tileableFbm(u + 0.13, v + 0.27, 4, 4);
      const w2 = tileableFbm(u + w1 * 0.42, v - w1 * 0.36, 4, 4);
      const fine = tileableFbm(u, v, 16, 2);

      // Sharp hairline veins via abs(sin)
      const phase = (u * 2.0 + v * 1.0 + w2 * 3.1) * Math.PI * 2;
      const primary = Math.pow(1.0 - Math.abs(Math.sin(phase)), 10.0);
      const secondary = Math.pow(1.0 - Math.abs(Math.sin(phase * 2.0 + w1 * 4.0)), 14.0) * 0.55;
      const vein = Math.min(1.0, primary + secondary);

      let r, g, b, rough;
      if (!dark) {
        const base = 0.90 + (w2 - 0.5) * 0.14 + (fine - 0.5) * 0.04;
        r = base - vein * 0.24;
        g = base - 0.015 - vein * 0.28;
        b = base - 0.035 - vein * 0.33;
        rough = 0.14 + vein * 0.22 + (1 - fine) * 0.06;
      } else {
        const base = 0.72 + (w2 - 0.5) * 0.22 + (fine - 0.5) * 0.07;
        r = base + vein * 0.45;
        g = base + vein * 0.34;
        b = base + vein * 0.18;
        rough = 0.08 + vein * 0.16 + fine * 0.05;
      }

      const i = (y * size + x) * 4;
      d[i + 0] = Math.max(0, Math.min(255, Math.round(r * 255)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      d[i + 3] = Math.max(0, Math.min(255, Math.round(rough * 255)));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeBrushedMetalCanvas(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowJitter = tileableValueNoise(0.5, v * 64, 64);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const streak = tileableValueNoise(u * 6, v * 128, 128) * 0.65 + rowJitter * 0.35;
      const val = 0.86 + (streak - 0.5) * 0.24;
      const rough = 0.18 + (1 - streak) * 0.18;
      const i = (y * size + x) * 4;
      d[i + 0] = Math.round(val * 255);
      d[i + 1] = Math.round(val * 255);
      d[i + 2] = Math.round(val * 255);
      d[i + 3] = Math.round(rough * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeMandalaFloorCanvas(size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.46;

  // Store inlay mask in white+alpha so shader tints it per theme (gold / neon amber / cobalt)
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';

  // Concentric architectural tile rings
  const rings = [0.06, 0.11, 0.18, 0.24, 0.32, 0.41, 0.52, 0.66, 0.80, 0.94, 0.99];
  rings.forEach((f, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, R * f, 0, Math.PI * 2);
    ctx.lineWidth = idx === 2 || idx === 5 || idx === 9 ? 3.5 : 1.7;
    ctx.stroke();
  });

  // Outer fine stone slab radial lines
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? R * 0.11 : R * 0.52;
    const r1 = R * 0.99;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineWidth = major ? 2.2 : 1.0;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.42)';
    ctx.stroke();
  }

  // Cathedral rose-window petal arcs
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const px = cx + Math.cos(a) * R * 0.32;
    const py = cy + Math.sin(a) * R * 0.32;
    ctx.beginPath();
    ctx.arc(px, py, R * 0.125, a + Math.PI * 0.65, a + Math.PI * 1.35);
    ctx.lineWidth = 2.0;
    ctx.stroke();
  }

  // Inner 12-pointed geometric compass star
  for (let layer = 0; layer < 2; layer++) {
    const pts = 12;
    const outer = layer === 0 ? R * 0.24 : R * 0.175;
    const inner = layer === 0 ? R * 0.11 : R * 0.085;
    const offset = layer * (Math.PI / pts);
    ctx.beginPath();
    for (let i = 0; i <= pts * 2; i++) {
      const a = (i / (pts * 2)) * Math.PI * 2 + offset;
      const rr = i % 2 === 0 ? outer : inner;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = layer === 0 ? 2.4 : 1.6;
    ctx.stroke();
  }

  // Subtle geometric squares rotated 45 deg
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((k * Math.PI) / 4);
    const s = R * 0.44;
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.strokeRect(-s, -s, s * 2, s * 2);
    ctx.restore();
  }

  // Center jewel medallion dot
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.025, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function makeDominoEmblemCanvas(size = 256) {
  // Subtle cathedral filigree arch border + small golden center lozenge stored in RGBA (alpha = inlay mask)
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const pad = 26;
  const w = size - pad * 2;
  const h = size - pad * 2;

  // Fine recessed double border
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 6;
  ctx.strokeRect(pad, pad, w, h);

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.strokeRect(pad + 12, pad + 12, w - 24, h - 24);

  // Horizontal golden divider line (classic domino elegance)
  const midY = size * 0.5;
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.moveTo(pad + 16, midY);
  ctx.lineTo(size - pad - 16, midY);
  ctx.stroke();

  // Upper & lower pointed cathedral diamond emblems
  const drawDiamond = (cy, rx, ry) => {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, cy - ry);
    ctx.lineTo(size * 0.5 + rx, cy);
    ctx.lineTo(size * 0.5, cy + ry);
    ctx.lineTo(size * 0.5 - rx, cy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  };

  drawDiamond(size * 0.28, 22, 32);
  drawDiamond(size * 0.72, 22, 32);

  // Fine corner dots
  const corners = [
    [pad + 24, pad + 24],
    [size - pad - 24, pad + 24],
    [pad + 24, size - pad - 24],
    [size - pad - 24, size - pad - 24],
  ];
  for (const [x, y] of corners) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fill();
  }

  return canvas;
}

export function createProceduralTextures(gl) {
  const marbleLight = uploadTexture(gl, makeMarbleCanvas(256, { dark: false }));
  const marbleDark = uploadTexture(gl, makeMarbleCanvas(256, { dark: true }));
  const brushed = uploadTexture(gl, makeBrushedMetalCanvas(256));
  const mandala = uploadTexture(gl, makeMandalaFloorCanvas(1024), { repeat: false });
  const dominoEmblem = uploadTexture(gl, makeDominoEmblemCanvas(256), { repeat: false });

  // Dynamic floor glow-ripple canvas updated smoothly by physics
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 256;
  glowCanvas.height = 256;
  const glowCtx = glowCanvas.getContext('2d');
  glowCtx.fillStyle = '#000';
  glowCtx.fillRect(0, 0, 256, 256);

  const glowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, glowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glowCanvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);

  return {
    marbleLight,
    marbleDark,
    brushed,
    mandala,
    dominoEmblem,
    glowCanvas,
    glowCtx,
    glowTex,
  };
}
