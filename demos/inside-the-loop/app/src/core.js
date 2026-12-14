// Inside the Loop — core utilities, palette, materials, procedural textures.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Shared uniforms + palette
// ---------------------------------------------------------------------------
export const shared = {
  uTime: { value: 0 },
  uXray: { value: 0 },
};

export const C = {
  ivory: 0xf7eedf,
  gold: 0xe8bd7a,
  goldBright: 0xffdca0,
  sun: 0xffd7a3,
  skyTop: 0x1f3670,
  skyMid: 0x6b9cd2,
  horizon: 0xffd3a6,
  fog: 0xb9c8df,
  azure: 0x58c8ff,
  cyan: 0x7de8ff,
  violet: 0xa982ff,
  purple: 0x8f62ff,
  amber: 0xffb45e,
  rose: 0xff8da8,
  mint: 0x8af2cf,
  teal: 0x1d5d62,
  brass: 0xd0a05a,
  copper: 0xc07046,
  bronze: 0x6d4b2c,
  ceramic: 0xeadfc9,
  stone: 0xa99c8d,
  grass: 0x849b5c,
  dark: 0x141a25,
};

export const PASS_COLORS = [0x58c8ff, 0xb184ff, 0xffd794, 0x74f2d0, 0xff9fca];
export const PASS_COLORS_DARK = [0x2a9cff, 0x8a5cff, 0xffb45e, 0x3bd9b4, 0xff7cb8];
export const GOLD = 0xffc45e;

export const RAIL_Y = 5.0;
export const ORB_Y = 7.55;
export const RING_R = 30;
export const RING_CZ = -4.5;
export const SWITCH_Z = 25.5;
export const RING_START_Z = RING_CZ + RING_R; // 25.5
export const ENTRY_X = [-66, -55, -44, -33, -22, -11];
export const EXIT_X = [11, 22, 33, 44, 55, 66];
export const STRAIGHT_X = Array.from({ length: 12 }, (_, i) => -27.5 + i * 5);
export const LOOP_CENTER = new THREE.Vector3(0, 0, 0);
export const LINEAR_CENTER = new THREE.Vector3(-270, -6, 0);
export const LINEAR_N = 48;
export const LINEAR_SPACING = 4.7;
export const LINEAR_START_X = LINEAR_CENTER.x - (LINEAR_N * LINEAR_SPACING) / 2 + LINEAR_SPACING / 2;
export const GATEWAY_X = -86;
export const DECODER_X = 93;
export const DECK_Z = 57.5;
export const ORB_START_X = -80;
export const ORB_END_X = 90.5;

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const saturate = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = saturate((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
// frame-rate independent damping
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));
export const dampAngle = (cur, target, lambda, dt) => {
  let d = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-lambda * dt));
};
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}
export const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
export const rbox = (w, h, d, r = 0.12, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.05, h / 2.05, d / 2.05));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 20, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const torus = (r, t = 0.14, rs = 10, ts = 40, arc = TAU) => new THREE.TorusGeometry(r, t, rs, ts, arc);
export const sphere = (r, ws = 24, hs = 16) => new THREE.SphereGeometry(r, ws, hs);
export const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const octa = (r) => new THREE.OctahedronGeometry(r, 0);
export const cone = (r, h, seg = 16) => new THREE.ConeGeometry(r, h, seg);
export const tube = (curve, r, ts = 48, rs = 8, closed = false) => new THREE.TubeGeometry(curve, ts, r, rs, closed);
export const capsule = (r, len, cs = 6, rs = 12) => new THREE.CapsuleGeometry(r, len, cs, rs);

export function mat4(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'XYZ'));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(p[0], p[1], p[2]), q,
    new THREE.Vector3(typeof s === 'number' ? s : s[0], typeof s === 'number' ? s : s[1], typeof s === 'number' ? s : s[2])
  );
}
export function transformGeo(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(mat4(p, r, s));
  return g;
}
// Merge a list of {geo, p, r, s} into one geometry
export function mergeParts(parts) {
  const geos = [];
  for (const part of parts) {
    let g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.p || part.r || part.s) g.applyMatrix4(mat4(part.p || [0, 0, 0], part.r || [0, 0, 0], part.s || [1, 1, 1]));
    // normalise attributes to position / normal / uv
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const n = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 3));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    geos.push(g);
  }
  if (!geos.length) return null;
  const out = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  return out;
}

// ---------------------------------------------------------------------------
// GLSL shared chunks
// ---------------------------------------------------------------------------
export const GLSL_NOISE = /* glsl */`
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash31(vec3 p3){ p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise2(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), u.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), u.x), u.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.0-2.0*f);
  float a = mix(mix(hash31(i), hash31(i+vec3(1,0,0)), u.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), u.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm2(vec2 p){
  float s = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for(int i=0;i<5;i++){ s += a * vnoise2(p); p = m * p; a *= 0.5; }
  return s;
}
float fbm3(vec3 p){
  float s = 0.0, a = 0.5;
  for(int i=0;i<4;i++){ s += a * vnoise3(p); p = p * 2.02 + vec3(11.3, 7.1, 3.7); a *= 0.5; }
  return s;
}
`;

// ---------------------------------------------------------------------------
// Procedural canvas textures
// ---------------------------------------------------------------------------
export function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  return c;
}
export function canvasTexture(canvas, { srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

let _radialTex = null;
export function getRadialTexture() {
  if (_radialTex) return _radialTex;
  const c = makeCanvas(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  _radialTex = canvasTexture(c, { srgb: false });
  return _radialTex;
}

export function makeGlowSprite(color = 0xffffff, scale = 4, opacity = 0.7) {
  const m = new THREE.SpriteMaterial({
    map: getRadialTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(scale);
  return s;
}

export function woodTexture(seed = 1) {
  const rand = mulberry32(seed);
  const c = makeCanvas(512, 1024, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#9a5a2c'); g.addColorStop(0.35, '#c8874a'); g.addColorStop(0.62, '#b8763c'); g.addColorStop(1, '#8d4d26');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 170; i++) {
      const x0 = rand() * w;
      const amp = 4 + rand() * 16, freq = 0.006 + rand() * 0.012, ph = rand() * 10;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 16) {
        const x = x0 + Math.sin(y * freq + ph) * amp + Math.sin(y * 0.03 + ph * 2) * 2;
        if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rand() > 0.5 ? `rgba(70,34,12,${0.06 + rand() * 0.16})` : `rgba(255,205,140,${0.04 + rand() * 0.1})`;
      ctx.lineWidth = 0.7 + rand() * 2.6; ctx.stroke();
    }
    // a couple of knots
    for (let k = 0; k < 3; k++) {
      const kx = 120 + rand() * 270, ky = 220 + rand() * 600;
      for (let r = 4; r < 26; r += 4) {
        ctx.beginPath(); ctx.ellipse(kx, ky, r * 0.55, r * 1.5, 0, 0, TAU);
        ctx.strokeStyle = `rgba(64,30,10,${0.22 - r * 0.006})`; ctx.lineWidth = 1.6; ctx.stroke();
      }
    }
  });
  const t = canvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Enamel station plaques, label sprites, floating signs
export function makeLabelSprite({ id, subtitle = '', accent = 0xe8bd7a, pips = 0, width = 384, height = 144, scale = 1 }) {
  const accentCss = '#' + new THREE.Color(accent).getHexString();
  const c = makeCanvas(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const pad = 10;
    // enamel plate
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
    grad.addColorStop(0, 'rgba(22,31,48,0.94)'); grad.addColorStop(1, 'rgba(8,13,24,0.94)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 30); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = accentCss;
    ctx.beginPath(); ctx.roundRect(pad + 2, pad + 2, w - pad * 2 - 4, h - pad * 2 - 4, 28); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,240,215,0.28)';
    ctx.beginPath(); ctx.roundRect(pad + 7, pad + 7, w - pad * 2 - 14, h - pad * 2 - 14, 23); ctx.stroke();
    // text
    ctx.fillStyle = '#fff4e2';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${subtitle ? 54 : 62}px "Iowan Old Style", Palatino, Georgia, serif`;
    const ty = subtitle ? h * 0.43 : h * 0.5;
    ctx.fillText(id, w / 2, ty - (pips ? 8 : 0));
    if (subtitle) {
      ctx.font = '600 17px system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
      ctx.fillStyle = accentCss;
      ctx.letterSpacing = '4px';
      ctx.fillText(subtitle.toUpperCase(), w / 2, h * 0.72);
      ctx.letterSpacing = '0px';
    }
  });
  const tex = canvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(3.1 * scale, 3.1 * scale * (height / width), 1);
  sp.renderOrder = 6;
  return sp;
}

// Dynamic station label with pass pips (5 dots, lit up to `lit`).
export function makeStationLabel(id, subtitle, accent, maxPips = 5) {
  // We draw at 2x for crispness and update only when the pip count changes.
  const tex = new THREE.CanvasTexture(document.createElement('canvas'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const accentCss = '#' + new THREE.Color(accent).getHexString();
  const state = { lit: -1, maxPips };
  function redraw(lit) {
    const c = tex.image; c.width = 512; c.height = 208;
    const ctx = c.getContext('2d'); const w = 512, h = 208;
    ctx.clearRect(0, 0, w, h);
    const pad = 12;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
    const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
    grad.addColorStop(0, 'rgba(20,30,48,0.95)'); grad.addColorStop(1, 'rgba(7,12,23,0.95)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 38); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 4; ctx.strokeStyle = accentCss;
    ctx.beginPath(); ctx.roundRect(pad + 2, pad + 2, w - pad * 2 - 4, h - pad * 2 - 4, 36); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,240,215,0.28)';
    ctx.beginPath(); ctx.roundRect(pad + 10, pad + 10, w - pad * 2 - 20, h - pad * 2 - 20, 29); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff5e6';
    ctx.font = '68px "Iowan Old Style", Palatino, Georgia, serif';
    ctx.fillText(id, w / 2, 78);
    if (subtitle) {
      ctx.font = '600 17px system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
      ctx.fillStyle = accentCss; ctx.letterSpacing = '5px';
      ctx.fillText(subtitle.toUpperCase(), w / 2, 126);
      ctx.letterSpacing = '0px';
    }
    // pips
    const n = maxPips, spacing = 30, start = w / 2 - ((n - 1) * spacing) / 2, py = 166;
    for (let i = 0; i < n; i++) {
      const x = start + i * spacing;
      ctx.beginPath(); ctx.arc(x, py, 8, 0, TAU);
      if (i < lit) { ctx.fillStyle = accentCss; ctx.shadowColor = accentCss; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0; }
      else { ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    tex.needsUpdate = true;
    state.lit = lit;
  }
  redraw(0);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.98, 0.81, 1);
  sp.renderOrder = 8;
  sp.userData.setLit = (n) => { n = clamp(n, 0, maxPips); if (n !== state.lit) redraw(n); };
  return sp;
}

// Floating answer / chapter words as sprites in the air.
export function makeFloatingTextSprite(text, {
  width = 1024, height = 256, fontSize = 110, color = '#fff2dc', sub = '', accent = '#f3c987',
  italic = false, weight = 400, worldWidth = 24, glow = 'rgba(255,196,110,0.55)', plate = false, depthTest = true,
} = {}) {
  const c = makeCanvas(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    if (plate) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 8;
      const g = ctx.createLinearGradient(0, 24, 0, h - 24);
      g.addColorStop(0, 'rgba(14,22,42,0.86)'); g.addColorStop(1, 'rgba(6,11,23,0.9)');
      ctx.fillStyle = g;
      const padX = Math.round(w * 0.09), padY = Math.round(h * 0.09), r = Math.round(h * 0.3);
      ctx.beginPath(); ctx.roundRect(padX, padY, w - padX * 2, h - padY * 2, r); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,220,160,0.55)';
      ctx.beginPath(); ctx.roundRect(padX + 2, padY + 2, w - padX * 2 - 4, h - padY * 2 - 4, r - 2); ctx.stroke();
      ctx.restore();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = glow; ctx.shadowBlur = plate ? 26 : 42;
    ctx.fillStyle = color;
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${fontSize}px "Iowan Old Style", Palatino, Georgia, serif`;
    ctx.fillText(text, w / 2, sub ? h * (plate ? 0.435 : 0.42) : h * 0.5);
    ctx.shadowBlur = 0;
    if (sub) {
      ctx.font = '600 25px system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
      ctx.fillStyle = accent; ctx.letterSpacing = '8px';
      ctx.fillText(sub.toUpperCase(), w / 2, h * (plate ? 0.775 : 0.8));
      ctx.letterSpacing = '0px';
    }
  });
  const tex = canvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest, opacity: 1 });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(worldWidth, worldWidth * (height / width), 1);
  sp.renderOrder = 9;
  return sp;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
function pbr(color, metalness, roughness, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}
function glossy(color, roughness, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: extra.metalness ?? 0.05, roughness,
    clearcoat: extra.clearcoat ?? 0.7, clearcoatRoughness: extra.clearcoatRoughness ?? 0.12,
    ...extra,
  });
}
export const MAT = {
  brass: pbr(0xd4a65e, 0.95, 0.24, { envMapIntensity: 1.35 }),
  brassLight: pbr(0xf1cf8e, 0.95, 0.18, { envMapIntensity: 1.45 }),
  gold: pbr(0xffd27a, 1.0, 0.16, { envMapIntensity: 1.5 }),
  copper: pbr(0xc8784c, 0.92, 0.28, { envMapIntensity: 1.3 }),
  copperDark: pbr(0x8d4b2e, 0.88, 0.36, { envMapIntensity: 1.15 }),
  bronze: pbr(0x685036, 0.86, 0.42, { envMapIntensity: 1.0 }),
  steel: pbr(0x5e6878, 0.85, 0.38, { envMapIntensity: 1.05 }),
  darkSteel: pbr(0x272d3a, 0.82, 0.42, { envMapIntensity: 0.9 }),
  ceramic: glossy(0xeee2cc, 0.32, { clearcoat: 0.62 }),
  ceramicWarm: glossy(0xe6cfae, 0.4, { clearcoat: 0.5 }),
  ivory: glossy(0xf8f1e4, 0.25, { clearcoat: 0.55 }),
  stone: pbr(0xa99e90, 0.05, 0.88, { envMapIntensity: 0.5 }),
  stoneDark: pbr(0x726b66, 0.05, 0.92, { envMapIntensity: 0.45 }),
  brick: pbr(0xb48268, 0.02, 0.88),
  teal: glossy(0x195b60, 0.22, { metalness: 0.35, clearcoat: 0.9 }),
  navy: glossy(0x16243f, 0.25, { metalness: 0.35, clearcoat: 0.85 }),
  crimson: glossy(0x8f3630, 0.24, { metalness: 0.3, clearcoat: 0.85 }),
  ochre: glossy(0xc8913e, 0.28, { metalness: 0.3, clearcoat: 0.8 }),
  plum: glossy(0x4f2d6e, 0.26, { metalness: 0.35, clearcoat: 0.85 }),
  wood: pbr(0x84552f, 0.0, 0.68, { envMapIntensity: 0.6 }),
  woodDark: pbr(0x4c301d, 0.0, 0.72, { envMapIntensity: 0.5 }),
  rubber: pbr(0x1e222a, 0.0, 0.8),
  leaf: pbr(0x5f7e4a, 0.0, 0.86),
  ground: pbr(0x839b5c, 0.0, 0.95),
  white: pbr(0xfffdf8, 0.0, 0.55, { envMapIntensity: 0.8 }),
  eye: new THREE.MeshBasicMaterial({ color: 0x9fe8ff }),
  eyeWarm: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
};

export const STATION_ACCENTS = [
  0x6fd4ff, 0xffc86e, 0xb28cff, 0x7ff0cc, 0xff9b8a, 0xffd98e,
  0x8ac9ff, 0xc79bff, 0x7de8d1, 0xffb072, 0xf3a7cf, 0xa6e6ff,
  0xffdf9c, 0x8ce7c8, 0xc4a0ff, 0xffab8e,
];

export function glassMat(color = 0x9fe3ff, opacity = 0.2, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 0.0, roughness: 0.045, transparent: true, opacity,
    clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 2.1, side: THREE.DoubleSide,
    depthWrite: false, ...extra,
  });
}
export const GLASS = {
  blue: glassMat(0x9fe3ff, 0.2),
  teal: glassMat(0x8fe8dd, 0.2),
  warm: glassMat(0xffdfae, 0.2),
  clear: glassMat(0xeaf6ff, 0.13),
  violet: glassMat(0xcbb0ff, 0.2),
};

export function crystalMat(color, intensity = 1.6) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.35),
    emissive: color, emissiveIntensity: intensity, roughness: 0.18, metalness: 0.15,
    envMapIntensity: 1.2,
  });
}

// ---------------------------------------------------------------------------
// Mesh kit: collect static geometry by material and merge
// ---------------------------------------------------------------------------
export class Kit {
  constructor() { this.parts = new Map(); }
  add(geo, mat, p, r, s) {
    let arr = this.parts.get(mat);
    if (!arr) { arr = []; this.parts.set(mat, arr); }
    arr.push({ geo, p, r, s });
    return this;
  }
  build({ cast = true, receive = true, parent = null, name = '' } = {}) {
    const group = new THREE.Group(); group.name = name;
    for (const [mat, parts] of this.parts) {
      const g = mergeParts(parts);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      group.add(mesh);
    }
    if (parent) parent.add(group);
    return group;
  }
}

// rounded rectangle path helper for canvas
export function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

// Compose world matrix from position/yaw and return function to apply
export function place(obj, x, y, z, ry = 0, rx = 0, rz = 0) {
  obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); return obj;
}
