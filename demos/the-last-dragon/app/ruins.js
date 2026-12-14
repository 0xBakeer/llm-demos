import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng, srgb } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = {
  stoneWarm: srgb('#a8947a'), stonePale: srgb('#b7a58b'), stoneCool: srgb('#8a8279'), stoneDark: srgb('#70655a'),
  stoneMoss: srgb('#7d8165'), stoneChar: srgb('#5e554d'),
};
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/* ---------- stone material ---------- */
const STONE_VERT = /* glsl */`
attribute vec3 aColor;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz; vNormalW = normalize(mat3(modelMatrix) * normal); vColor = aColor; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const STONE_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vColor;
varying vec2 vUv;
${COMMON_GLSL}
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 aw = abs(N);
  vec2 buv = (aw.y > 0.55) ? vWorldPos.xz : ((aw.x > aw.z) ? vWorldPos.zy : vWorldPos.xy);
  // large ashlar blocks with staggered joints
  float blkScale = 0.32;
  vec2 bp = buv * vec2(blkScale, blkScale * 1.6);
  float row = floor(bp.y);
  bp.x += mod(row, 2.0) * 0.5 + (dq_hash12(vec2(row, 3.7)) - 0.5) * 0.12;
  vec2 f = fract(bp);
  float joint = smoothstep(0.045, 0.0, min(f.x, 1.0 - f.x)) + smoothstep(0.05, 0.0, min(f.y, 1.0 - f.y));
  joint = clamp(joint, 0.0, 1.0);
  float blockId = dq_hash12(floor(bp) + row * 3.17);
  float n1 = dq_fbm2(buv * 0.24 + 5.0);
  float n2 = dq_noise2(buv * 1.9 + 2.0);
  float grain = dq_noise3(vWorldPos * 2.3);
  vec3 albedo = vColor * (0.8 + 0.3 * blockId) * (0.86 + 0.26 * n1) * (0.9 + 0.2 * grain);
  albedo *= 1.0 - 0.42 * joint;
  // cracks & edge wear
  float crack = smoothstep(0.035, 0.0, abs(dq_noise2(buv * 0.7 + 11.0) - 0.5)) * smoothstep(0.55, 0.82, dq_fbm2(buv * 0.16 + 3.0));
  albedo *= 1.0 - 0.5 * crack;
  // weathered moss on up-facing / ledges
  float mossN = dq_fbm2(buv * 0.34 + 17.0);
  float mossW = smoothstep(0.18, 0.72, N.y * 0.85 + (mossN - 0.5) * 0.9) * smoothstep(0.38, 0.64, mossN + 0.16);
  vec3 moss = vec3(0.032, 0.062, 0.02) * (0.7 + 0.6 * n2);
  albedo = mix(albedo, moss, clamp(mossW * 0.78, 0.0, 0.82));
  // pale lichen streaks
  float lich = smoothstep(0.62, 0.86, dq_fbm2(vec2(buv.x * 0.8 + 9.0, buv.y * 0.13))) * smoothstep(0.25, 0.7, n1);
  albedo += vec3(0.075, 0.072, 0.052) * lich * 0.45;
  albedo *= 1.0 - 0.14 * uWetness;
  // bump
  float e = 0.45;
  float h0 = dq_noise3(vWorldPos * 0.65);
  vec3 gr = vec3(dq_noise3((vWorldPos + vec3(e,0,0)) * 0.65) - h0, dq_noise3((vWorldPos + vec3(0,e,0)) * 0.65) - h0, dq_noise3((vWorldPos + vec3(0,0,e)) * 0.65) - h0);
  vec3 Np = normalize(N - gr * 1.4 + vec3(0.0, -joint * 0.0, 0.0));
  float sh = dq_getShadow(vWorldPos, Np);
  float ndl = max(dot(Np, uSunDir), 0.0);
  vec3 col = albedo * (uSunColor * ndl * sh + dq_ambient(Np) * 0.96);
  // ambient occlusion from vertex colour darkening: fake with uv.y? keep simple, add cavity darkening near joints
  col *= 1.0 - 0.12 * joint;
  // wet specular
  vec3 Hh = normalize(uSunDir + V);
  float spec = pow(max(dot(Np, Hh), 0.0), mix(28.0, 90.0, uWetness));
  col += uSunColor * spec * sh * (0.06 + 0.36 * uWetness) * (0.4 + 0.6 * n1);
  col += albedo * dq_fireLight(vWorldPos, Np) * 2.2;
  col += albedo * dq_flashLight(Np) * 2.3;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

let _stoneMat = null;
export function getStoneMaterial() {
  if (_stoneMat) return _stoneMat;
  _stoneMat = new THREE.ShaderMaterial({ uniforms: attachU({}), vertexShader: STONE_VERT, fragmentShader: STONE_FRAG });
  return _stoneMat;
}

/* ---------- rune glow material ---------- */
const RUNE_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorldPos;
void main(){
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const RUNE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPos;
uniform float uTime;
uniform float uNight;
uniform float uStorm;
uniform float uFlash;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uOpacity;
uniform float uSeed;
float h12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  // glyph bands: broken runic strokes inside a band
  float gx = vUv.x * 36.0 + uSeed;
  float cell = floor(gx), fx = fract(gx);
  float r = h12(vec2(cell, 3.1 + uSeed));
  float gy = vUv.y;
  float on = step(0.28, r);
  // strokes: verticals, diagonals and crossbars per glyph
  float stroke = 0.0;
  float type = h12(vec2(cell, 11.7 + uSeed));
  float w = 0.17;
  if (type < 0.25) stroke = smoothstep(w, 0.0, abs(fx - 0.5)) * step(0.16, gy) * step(gy, 0.84);
  else if (type < 0.5) stroke = (smoothstep(w, 0.0, abs(fx - 0.28)) + smoothstep(w * 0.85, 0.0, abs(fx - 0.72))) * step(0.14, gy) * step(gy, 0.86);
  else if (type < 0.75) stroke = smoothstep(w, 0.0, abs((fx - 0.5) + (gy - 0.5) * 0.46)) + smoothstep(w * 0.85, 0.0, abs(fx - 0.5)) * step(gy, 0.5);
  else stroke = smoothstep(w, 0.0, abs(gy - 0.36)) * step(0.2, fx) * step(fx, 0.8) + smoothstep(w, 0.0, abs(fx - 0.5)) * step(0.36, gy);
  float mask = on * clamp(stroke, 0.0, 1.0) * smoothstep(0.05, 0.17, gy) * smoothstep(0.95, 0.83, gy);
  // continuous border rails
  float border = (smoothstep(0.085, 0.0, abs(gy - 0.08)) + smoothstep(0.085, 0.0, abs(gy - 0.92))) * 0.8;
  float pulse = 0.62 + 0.38 * sin(uTime * 1.6 - vUv.x * 20.0 + uSeed * 3.0);
  float energy = (mask * 1.0 + border * 0.5) * (0.7 + 0.45 * pulse);
  energy *= 0.9 + 0.8 * uNight + uStorm * 0.55 + uFlash * 2.2;
  vec3 c = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vUv.x * 19.0 + uTime * 0.45 + uSeed * 2.0));
  vec3 outc = c * energy * uOpacity * 1.5;
  gl_FragColor = vec4(outc, clamp(energy * uOpacity, 0.0, 1.0));
}`;
export function createRuneMaterial(seed = 1, opacity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uNight: U.uNight, uStorm: U.uStorm, uFlash: U.uFlash,
      uColorA: { value: new THREE.Color(0.25, 0.78, 0.95) }, uColorB: { value: new THREE.Color(0.95, 0.66, 0.26) },
      uOpacity: { value: opacity }, uSeed: { value: seed },
    },
    vertexShader: RUNE_VERT, fragmentShader: RUNE_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/* ---------- cloth banner material ---------- */
const CLOTH_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
uniform float uTime;
uniform float uWindStrength;
uniform float uWingGust;
uniform vec3 uDragonPos;
void main(){
  vUv = uv;
  vec3 p = position;
  vec4 base = modelMatrix * vec4(p, 1.0);
  float hang = 1.0 - uv.y; // 1 at hanging bottom
  float ph = base.x * 0.7 + base.z * 0.6 + base.y * 0.3;
  float w1 = sin(uTime * 2.1 + uv.y * 6.5 + ph) * 0.55 + sin(uTime * 3.7 + uv.y * 11.0 + ph * 1.7) * 0.3;
  float amp = (0.12 + 0.28 * uWindStrength) * hang * (0.45 + 0.55 * sin(3.14159 * clamp(hang, 0.0, 1.0)));
  vec3 P = p + vec3(sin(ph) * 0.0, 0.0, 0.0);
  // displacement mostly along local Z (banner normal) and a little X
  P.z += w1 * amp;
  P.x += sin(uTime * 1.4 + uv.y * 4.0 + ph) * amp * 0.25;
  vec4 wp = modelMatrix * vec4(P, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normalize(vec3(-0.25 * w1 * hang, 0.0, 1.0)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const CLOTH_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
${COMMON_GLSL}
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uEmblem;
void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  // fabric weave & wrinkles
  float weave = 0.92 + 0.08 * sin(vUv.x * 190.0) * sin(vUv.y * 260.0);
  float wr = dq_fbm2(vec2(vUv.x * 6.0, vUv.y * 12.0 + uTime * 0.2));
  vec3 base = mix(uColorA, uColorB, smoothstep(0.3, 0.85, vUv.y * 0.6 + wr * 0.5));
  // gold border and central emblem
  float border = smoothstep(0.075, 0.055, vUv.x) + smoothstep(0.925, 0.945, vUv.x) + smoothstep(0.055, 0.035, vUv.y) + smoothstep(0.955, 0.975, vUv.y);
  vec2 ep = (vUv - vec2(0.5, 0.48)) * vec2(1.0, 0.8);
  float er = length(ep);
  float ang = atan(ep.y, ep.x);
  float emblem = (smoothstep(0.07, 0.05, abs(er - 0.2 - 0.03 * sin(ang * 6.0 + 1.0)))) + smoothstep(0.05, 0.025, length(ep - vec2(0.0, 0.06))) * 0.8;
  float gold = clamp(border + emblem * 0.9, 0.0, 1.0);
  base = mix(base * weave * (0.8 + 0.35 * wr), uEmblem, gold * 0.92);
  float sh = dq_getShadow(vWorldPos, N);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 col = base * (uSunColor * (ndl * 0.9 + 0.1) * sh + dq_ambient(N) * 1.0);
  // translucent backlight through thin cloth
  float back = clamp(dot(-N, uSunDir), 0.0, 1.0);
  col += base * uSunColor * back * 0.45 * sh;
  // gold embroidery glints
  col += vec3(1.0, 0.78, 0.42) * gold * pow(max(dot(N, normalize(uSunDir + V)), 0.0), 24.0) * 1.2 * sh;
  col += base * dq_fireLight(vWorldPos, N) * 2.0;
  col += base * dq_flashLight(N) * 2.2;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;
export function createClothMaterial(a = [0.26, 0.03, 0.035], b = [0.07, 0.012, 0.022], emblem = [0.72, 0.46, 0.16]) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uWindStrength: U.uWindStrength, uWingGust: U.uWingGust, uDragonPos: U.uDragonPos,
      ...COMMON_UNIFORMS_FOR_CLOTH(),
      uColorA: { value: new THREE.Color(...a) }, uColorB: { value: new THREE.Color(...b) }, uEmblem: { value: new THREE.Color(...emblem) },
    },
    vertexShader: CLOTH_VERT, fragmentShader: CLOTH_FRAG, side: THREE.DoubleSide,
  });
}
function COMMON_UNIFORMS_FOR_CLOTH() {
  const o = {};
  for (const k of ['uCamPos', 'uSunDir', 'uSunColor', 'uSkyZenith', 'uSkyHorizon', 'uSkyGround', 'uAmbientSky', 'uAmbientGround', 'uFogColor', 'uFogSunColor', 'uFogDensity', 'uFogFalloff', 'uFogBase', 'uFlash', 'uFlashColor', 'uFlashDir', 'uFlashPos', 'uFirePos', 'uFireColor', 'uFireIntensity', 'uWetness', 'uNight', 'uWindStrength', 'uWindDir', 'uShadowReady', 'uShadowSplits', 'uShadowMat0', 'uShadowMat1', 'uShadowMat2', 'uShadow0', 'uShadow1', 'uShadow2', 'uShadowTexel', 'uShadowBias']) o[k] = U[k];
  return o;
}

/* ---------- geometry merge helpers ---------- */
function bake(geo, matrix, color) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = color[0]; c[i * 3 + 1] = color[1]; c[i * 3 + 2] = color[2]; }
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(c, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aColor'].includes(k)) g.deleteAttribute(k);
  return g;
}
export function mergeStone(parts) {
  let total = 0; const baked = [];
  for (const p of parts) { const g = bake(p.geo, p.matrix || null, p.color || col.stoneWarm); baked.push(g); total += g.attributes.position.count; }
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), uv = new Float32Array(total * 2), c = new Float32Array(total * 3);
  let o = 0;
  for (const g of baked) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); c.set(g.attributes.aColor.array, o * 3);
    o += n; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('aColor', new THREE.BufferAttribute(c, 3));
  return out;
}
const M4 = () => new THREE.Matrix4();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return M4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
}
function box(parts, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, color = col.stoneWarm) {
  parts.push({ geo: new THREE.BoxGeometry(w, h, d), matrix: mat(x, y, z, rx, ry, rz), color });
}
function cyl(parts, r1, r2, h, x, y, z, segs = 10, rx = 0, ry = 0, rz = 0, color = col.stoneWarm) {
  parts.push({ geo: new THREE.CylinderGeometry(r2, r1, h, segs, 1, false), matrix: mat(x, y, z, rx, ry, rz), color });
}
function stoneShade(rnd, base) {
  const t = rnd();
  const c = t < 0.33 ? col.stoneWarm : (t < 0.62 ? col.stonePale : (t < 0.85 ? col.stoneCool : col.stoneMoss));
  return mul3(c, 0.86 + rnd() * 0.26);
}

/* ---------- fluted column ---------- */
function makeColumn(parts, x, z, height, rnd, opts = {}) {
  const R = opts.r ?? 0.72, y0 = opts.y ?? 0;
  const c = stoneShade(rnd, col.stoneWarm);
  // plinth & torus base
  box(parts, R * 2.9, 0.5, R * 2.9, x, y0 + 0.25, z, 0, 0, 0, col.stoneCool);
  cyl(parts, R * 1.35, R * 1.2, 0.45, x, y0 + 0.72, z, 16, 0, 0, 0, col.stoneWarm);
  // fluted shaft built as stacked rings
  const H = height - 1.75, segs = 18, rings = 9;
  const pos = [], uvs = [], idx = [];
  const broken = !!opts.broken;
  for (let ir = 0; ir <= rings; ir++) {
    let ft = ir / rings, yy = y0 + 1.0 + ft * H;
    if (broken && ir === rings) ft += (rnd() - 0.5) * 0.06;
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * TAU;
      const flute = 1 - 0.085 * Math.pow(Math.abs(Math.sin(a * 6.0)), 0.7);
      const rr = R * (1 - 0.14 * ft) * flute;
      let yv = y0 + 1.0 + ft * H;
      if (broken && ir === rings) yv += Math.sin(a * 3 + x * 2.0) * 0.35 + Math.cos(a * 5 + z) * 0.22;
      pos.push(x + Math.cos(a) * rr, yv, z + Math.sin(a) * rr); uvs.push(k / segs, ft);
    }
  }
  for (let ir = 0; ir < rings; ir++) for (let k = 0; k < segs; k++) {
    const a = ir * (segs + 1) + k, b = a + 1, c2 = a + segs + 1, d = c2 + 1;
    idx.push(a, c2, b, b, c2, d);
  }
  // broken top cap
  if (broken) {
    const topCenter = pos.length / 3;
    pos.push(x, y0 + 1.0 + H, z); uvs.push(0.5, 1);
    const base = rings * (segs + 1);
    for (let k = 0; k < segs; k++) idx.push(base + k, topCenter, base + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
  parts.push({ geo: g, matrix: null, color: c });
  if (!broken) {
    // capital: echinus flare + abacus
    cyl(parts, R * 0.86, R * 1.28, 0.55, x, y0 + height - 0.52, z, 16, 0, 0, 0, col.stonePale);
    box(parts, R * 2.9, 0.42, R * 2.9, x, y0 + height - 0.09, z, 0, rnd() * 0.05, 0, col.stoneWarm);
  }
}

/* ---------- obelisk with runes ---------- */
function makeObelisk(parts, runeBands, x, z, baseY, height, w, rnd, lean = 0) {
  const c = stoneShade(rnd, col.stoneCool);
  box(parts, w * 1.7, 1.4, w * 1.7, x, baseY + 0.7, z, 0, 0, 0, col.stoneDark);
  box(parts, w * 1.35, 0.8, w * 1.35, x, baseY + 1.8, z, 0, 0, 0, col.stoneWarm);
  const shaftH = height - 3.2;
  const topW = w * 0.62;
  // tapered shaft via CylinderGeometry 4 sides rotated 45°
  const shaft = new THREE.CylinderGeometry(topW * 0.707, w * 0.707, shaftH, 4, 6);
  parts.push({ geo: shaft, matrix: mat(x, baseY + 2.2 + shaftH / 2, z, lean * 0.4, Math.PI / 4, lean * 0.3), color: c });
  // pyramidion
  const tip = new THREE.ConeGeometry(topW * 0.84, w * 1.25, 4);
  parts.push({ geo: tip, matrix: mat(x + lean * 0.42 * shaftH * 0.03, baseY + 2.2 + shaftH + w * 0.62, z, 0, Math.PI / 4, 0), color: col.stonePale });
  // rune band ribbons around shaft
  const nBands = 3;
  for (let b = 0; b < nBands; b++) {
    const yy = baseY + 4.2 + (b + 0.5) * (shaftH * 0.76 / nBands);
    const bw = lerp(w * 0.9, topW * 0.9, (yy - baseY - 2.2) / shaftH) * 1.015;
    const hh = 1.0;
    const g = new THREE.PlaneGeometry(bw, hh, 1, 1);
    for (const [ry, off] of [[0, [0, 0, bw / 2 + 0.03]], [Math.PI / 2, [bw / 2 + 0.03, 0, 0]], [Math.PI, [0, 0, -bw / 2 - 0.03]], [-Math.PI / 2, [-bw / 2 - 0.03, 0, 0]]]) {
      const mesh = new THREE.Mesh(g, runeBands.material);
      mesh.position.set(x + off[0] + lean * (yy - baseY) * 0.02, yy, z + off[2]);
      mesh.rotation.y = ry; mesh.layers.set(4); runeBands.parent.add(mesh);
    }
  }
}

/* ---------- stone ring gate (iconic portal) ---------- */
export function buildStoneRing({ radius = 16, thickness = 3.0, depth = 2.8, gap = [0.75, 1.25], segments = 30, seed = 1, runeOpacity = 1.0, withRunes = true }) {
  const rnd = rng(seed * 7717 + 5);
  const group = new THREE.Group();
  const parts = [];
  const segAng = TAU / segments;
  // base plinth
  box(parts, radius * 1.15, 2.2, depth * 2.2, 0, -radius - 0.2 + 1.1, 0, 0, 0, 0, col.stoneDark);
  box(parts, radius * 0.86, 1.3, depth * 1.7, 0, -radius - 0.2 + 2.85, 0, 0, 0, 0, col.stoneCool);
  for (let i = 0; i < segments; i++) {
    const a = (i + 0.5) * segAng;
    // gap is given in radians wrapped relative to top-right (angle from +X CCW)
    let inGap = false;
    for (let g = gap[0]; g <= gap[1]; g += segAng * 0.5) { let d = Math.abs(((a - g + Math.PI * 3) % TAU) - Math.PI); if (d < segAng * 0.5) inGap = true; }
    if (inGap) continue;
    const Rm = radius - thickness * 0.5;
    const cx = Math.cos(a) * Rm, cy = Math.sin(a) * Rm;
    const arcLen = segAng * Rm * 0.955;
    const big = (i % 5 === 0);
    const th = thickness * (big ? 1.2 : 1.0) * (0.94 + rnd() * 0.12);
    const jitter = (rnd() - 0.5) * 0.14;
    const c = stoneShade(rnd, col.stoneWarm);
    parts.push({ geo: new THREE.BoxGeometry(arcLen, th, depth * (0.92 + rnd() * 0.16)), matrix: mat(cx, cy, 0, 0, 0, a + Math.PI / 2 + jitter), color: c });
    // decorative outer keystone blocks at cardinal points
    if (big) parts.push({ geo: new THREE.BoxGeometry(arcLen * 0.72, 0.85, depth * 1.14), matrix: mat(Math.cos(a) * (radius + 0.3), Math.sin(a) * (radius + 0.3), 0, 0, 0, a + Math.PI / 2), color: stoneShade(rnd, col.stonePale) });
  }
  // extra wedge pieces around gap edges
  for (const ge of gap) {
    const a = ge; const Rm = radius - thickness * 0.5;
    const c = stoneShade(rnd, col.stoneCool);
    parts.push({ geo: new THREE.BoxGeometry(segAng * Rm * 0.9, thickness * 1.12, depth * 0.98), matrix: mat(Math.cos(a) * Rm, Math.sin(a) * Rm, 0, 0.25, 0.4, a + Math.PI / 2 + 0.2), color: c });
  }
  const stoneMesh = new THREE.Mesh(mergeStone(parts), getStoneMaterial());
  stoneMesh.layers.enable(1); stoneMesh.frustumCulled = false;
  group.add(stoneMesh);

  // rune band ribbon just inside the ring
  if (withRunes) {
    const rr = Math.max(4, radius - thickness - 0.7), width = Math.min(2.2, thickness * 0.85);
    const runeMat = createRuneMaterial(seed + 0.3, runeOpacity);
    const segs = 150; const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      let blocked = false;
      for (let g = gap[0]; g <= gap[1]; g += segAng * 0.5) { let d = Math.abs(((a - g + Math.PI * 3) % TAU) - Math.PI); if (d < segAng * 0.7) blocked = true; }
      if (blocked) { uv.push(i / segs, 0, i / segs, 1); pos.push(0, 0, 0, 0, 0, 0); continue; }
      for (const [dr, off] of [[-width / 2, 0.08], [width / 2, 0.08]]) {
        const r2 = rr + dr; pos.push(Math.cos(a) * r2, Math.sin(a) * r2, off + Math.sin(a * 6.0) * 0.05); uv.push(i / segs, dr > 0 ? 1 : 0);
      }
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx);
    const rmesh = new THREE.Mesh(rg, runeMat); rmesh.layers.set(4); rmesh.renderOrder = 6; group.add(rmesh);
    // second, thinner outer rune arc for depth
    const runeMat2 = createRuneMaterial(seed + 1.7, runeOpacity * 0.65);
    const pos2 = [], uv2 = [], idx2 = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU; let blocked = false;
      for (let g = gap[0]; g <= gap[1]; g += segAng * 0.5) { let d = Math.abs(((a - g + Math.PI * 3) % TAU) - Math.PI); if (d < segAng * 0.7) blocked = true; }
      if (blocked) { uv2.push(i / segs, 0, i / segs, 1); pos2.push(0, 0, 0, 0, 0, 0); continue; }
      for (const [dr, off] of [[-0.55, depth * 0.5 + 0.1], [0.55, depth * 0.5 + 0.1]]) { const r2 = radius + 0.42; pos2.push(Math.cos(a) * r2, Math.sin(a) * r2, off); uv2.push(i / segs, dr > 0 ? 1 : 0); }
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx2.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const rg2 = new THREE.BufferGeometry();
    rg2.setAttribute('position', new THREE.Float32BufferAttribute(pos2, 3)); rg2.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2)); rg2.setIndex(idx2);
    const rmesh2 = new THREE.Mesh(rg2, runeMat2); rmesh2.layers.set(4); rmesh2.renderOrder = 6; group.add(rmesh2);
  }
  return group;
}

/* ---------- floating rune stones ---------- */
export function buildFloatingStones({ ringRadius = 16, seed = 3, count = 7, runeBandParent = null }) {
  const rnd = rng(seed * 3331 + 9);
  const group = new THREE.Group();
  const stoneMat = getStoneMaterial();
  const runeMat = createRuneMaterial(seed + 2.2, 0.9);
  const stones = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const a = rnd() * TAU, rr = ringRadius * (0.78 + rnd() * 0.42);
    const r = 0.7 + rnd() * 1.15;
    const geo = new THREE.DodecahedronGeometry(r, 0);
    // squash & distort
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); const n = 0.78 + 0.35 * rnd(); p.setXYZ(k, x * (0.9 + rnd() * 0.25), y * 1.15, z * (0.85 + rnd() * 0.3)); }
    geo.computeVertexNormals();
    const c = stoneShade(rnd, col.stoneWarm);
    // bake stone vertex colors & attributes
    const painted = bake(geo, null, c); geo.dispose();
    const m = new THREE.Mesh(painted, stoneMat); m.layers.enable(1); g.add(m);
    // glowing crack band
    const band = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.95, r * 0.38), runeMat);
    band.position.set(0, 0.1, r * 0.74); band.layers.set(4); band.renderOrder = 6; g.add(band);
    const band2 = band.clone(); band2.position.set(0, 0.1, -r * 0.72); band2.rotation.y = Math.PI; g.add(band2);
    g.position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0);
    group.add(g);
    stones.push({ g, a, rr, yoff: (rnd() - 0.5) * 3.5, sp: (0.18 + rnd() * 0.3) * (rnd() > 0.5 ? 1 : -1), ph: rnd() * TAU, spin: (rnd() - 0.5) * 0.7 });
  }
  group.userData.stones = stones;
  group.userData.update = (t) => {
    for (const s of stones) {
      const a = s.a + t * s.sp * 0.22;
      s.g.position.set(Math.cos(a) * s.rr, Math.sin(a) * s.rr + Math.sin(t * 0.7 + s.ph) * 0.7 + s.yoff * 0.15, Math.sin(t * 0.5 + s.ph) * 0.8);
      s.g.rotation.y = t * 0.4 + s.ph; s.g.rotation.x = Math.sin(t * 0.31 + s.ph) * 0.35; s.g.rotation.z = t * s.spin * 0.25;
    }
  };
  return group;
}

/* ---------- temple / colonnade ruin kit ---------- */
export function buildRuinsKit({ seed = 1, scale = 1, variant = 'temple' } = {}) {
  const rnd = rng(seed * 5501 + 11);
  const parts = [];
  const runeGroup = new THREE.Group(); runeGroup.name = 'runes';
  const runeBands = { material: createRuneMaterial(seed + 0.7, 0.9), parent: runeGroup };
  const clothParent = new THREE.Group();
  const banners = [];
  const extra = [];

  if (variant === 'temple') {
    // --- stepped circular plaza ---
    const R = 17;
    for (let s = 0; s < 4; s++) {
      const rad = R - s * 1.7, h = 0.62, y = -2.2 + s * h + h / 2;
      cyl(parts, rad, rad, h, 0, y, 0, 48, 0, 0, 0, s % 2 ? col.stoneCool : col.stoneWarm);
    }
    // radial stone inlays (darker bands)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      parts.push({ geo: new THREE.BoxGeometry(1.1, 0.16, R * 0.72), matrix: mat(Math.cos(a) * R * 0.42, 0.25, Math.sin(a) * R * 0.42, 0, -a + Math.PI / 2, 0), color: col.stoneDark });
    }
    // plinth for gate
    const plinth = [];
    box(plinth, 24, 2.6, 7.5, 0, 1.2, -3.4, 0, 0, 0, col.stoneCool);
    box(plinth, 20, 1.3, 5.6, 0, 3.1, -3.4, 0, 0, 0, col.stoneWarm);
    for (let i = 0; i < 4; i++) box(plinth, 14 - i * 1.2, 0.42, 6.4, 0, 0.0 - i * 0.45, 2.6 + i * 1.3, 0, 0, 0, i % 2 ? col.stonePale : col.stoneWarm);
    // colonnade flanks (2 rows of 4 columns each side of the gate)
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const x = side * (13.2 + k * 4.6), z = -2.6 + (k % 2) * 1.8;
        const broken = (side > 0 && k === 3) || (side < 0 && k === 2);
        const h = broken ? 5.2 + rnd() * 2.2 : 12.5;
        makeColumn(plinth, x, z, h, rnd, { y: 1.72, r: 0.78, broken });
      }
      // surviving lintel sections
      for (let k = 0; k < 2; k++) {
        const x0 = side * (13.2 + k * 4.6), x1 = side * (13.2 + (k + 1) * 4.6);
        if (side < 0 && k === 1) continue;
        box(plinth, Math.abs(x1 - x0) + 1.8, 0.85, 2.2, (x0 + x1) / 2, 1.72 + 12.5 + 0.48, -1.7, 0, 0, 0, col.stoneWarm);
        box(plinth, Math.abs(x1 - x0) + 2.4, 0.36, 2.8, (x0 + x1) / 2, 1.72 + 12.5 + 1.06, -1.7, 0, 0, 0, col.stonePale);
      }
    }
    // fallen blocks & rubble
    for (let i = 0; i < 12; i++) {
      const a = rnd() * TAU, rr = R * (0.62 + rnd() * 0.3);
      const s = 0.8 + rnd() * 1.9;
      box(plinth, s, s * 0.7, s * 1.25, Math.cos(a) * rr, 0.42, Math.sin(a) * rr, rnd() * 0.5, rnd() * TAU, rnd() * 0.5, stoneShade(rnd, col.stoneWarm));
    }
    // obelisks flanking the approach
    for (const side of [-1, 1]) {
      makeObelisk(plinth, runeBands, side * 8.6, 6.2, 0.18, 12.5, 1.65, rnd);
      makeObelisk(plinth, runeBands, side * 8.6, -8.6, 1.72, 10.5, 1.5, rnd);
    }
    // monolith wall stubs behind gate
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        box(plinth, 3.6, 4.5 + rnd() * 2.5, 1.5, side * (10.5 + k * 4.0), 1.72 + 2.6, -11.5 + k * 0.6, 0, side * 0.15, 0, stoneShade(rnd, col.stoneCool));
      }
    }
    // banners on poles around plaza
    const clothMat = createClothMaterial();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.65, rr = R - 4.2;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      // pole & arm (dark wood/stone)
      cyl(plinth, 0.16, 0.11, 13.5, x, 0.25 + 6.75, z, 7, 0, 0, 0, col.stoneChar);
      box(plinth, 4.2, 0.16, 0.16, x + 1.8 * Math.sin(a), 13.4, z - 1.8 * Math.cos(a), 0, a, 0, col.stoneChar);
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7.0, 8, 22), clothMat);
      ban.position.set(x + 2.4 * Math.sin(a), 9.75, z - 2.4 * Math.cos(a)); ban.rotation.y = a + Math.PI * 0.5;
      ban.layers.set(4); clothParent.add(ban);
      banners.push(ban);
    }
    for (const q of plinth) extra.push(q);
  } else if (variant === 'spire') {
    // smaller cliff-top shrine: broken ring + pylons
    const R = 12;
    for (let s = 0; s < 3; s++) cyl(parts, R - s * 1.5, R - s * 1.5, 0.65, 0, -1.2 + s * 0.62, 0, 40, 0, 0, 0, s % 2 ? col.stoneCool : col.stoneWarm);
    box(extra, 18, 2.2, 6.0, 0, 0.9, -2.0, 0, 0, 0, col.stoneCool);
    makeObelisk(extra, runeBands, -6.8, 4.5, 0.25, 11.5, 1.55, rnd);
    makeObelisk(extra, runeBands, 6.8, 4.5, 0.25, 9.0, 1.45, rnd);
    for (let i = 0; i < 5; i++) { const a = rnd() * TAU, rr = R * (0.72 + rnd() * 0.2); box(extra, 1.1 + rnd() * 1.6, 0.8, 1.2 + rnd(), Math.cos(a) * rr, 0.38, Math.sin(a) * rr, rnd() * 0.4, rnd() * TAU, rnd() * 0.3, stoneShade(rnd, col.stoneWarm)); }
  } else if (variant === 'arch') {
    // aqueduct-like triple arch fragment
    const piers = [-14, -4.5, 5, 14.5];
    for (const px of piers) box(parts, 3.4, 17, 4.0, px, 6.5, 0, 0, 0, 0, stoneShade(rnd, col.stoneWarm));
    for (const [x0, x1] of [[-14, -4.5], [-4.5, 5], [5, 14.5]]) {
      const span = x1 - x0 - 3.4, cx = (x0 + x1) / 2;
      // arch ring made of wedge boxes
      const n = 9, R = span * 0.5;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (i + 0.5) / n;
        const rr = R * 0.98;
        parts.push({ geo: new THREE.BoxGeometry(R * Math.PI / n * 0.93, 1.25, 4.0), matrix: mat(cx + Math.cos(a) * rr, 12.0 + Math.sin(a) * R * 0.72 + 0.4, 0, 0, 0, a + Math.PI / 2), color: stoneShade(rnd, col.stoneWarm) });
      }
      box(parts, x1 - x0, 1.5, 4.4, cx, 18.2, 0, 0, 0, 0, col.stoneCool);
    }
    box(extra, 36, 1.6, 5.2, 0, 19.4, 0, 0, 0, 0, col.stonePale);
  }
  // combine primary parts
  const all = parts.concat(extra);
  const mesh = new THREE.Mesh(mergeStone(all), getStoneMaterial());
  mesh.layers.enable(1); mesh.frustumCulled = false;
  mesh.scale.setScalar(scale);
  runeGroup.scale.setScalar(scale); clothParent.scale.setScalar(scale);
  const group = new THREE.Group();
  group.add(mesh, runeGroup, clothParent);
  group.userData.banners = banners;
  group.userData.clothParent = clothParent;
  return group;
}

/* ---------- broken bridge ---------- */
export function buildBridge({ length = 74, width = 5.2, archSpan = 11, seed = 2, runeOpacity = 0.8, gapFrac = [0.52, 0.7] } = {}) {
  const rnd = rng(seed * 4493 + 7);
  const parts = [];
  const n = Math.round(length / archSpan);
  const step = length / n;
  const runeGroup = new THREE.Group();
  // piers
  for (let i = 0; i <= n; i++) {
    const x = -length / 2 + i * step;
    if (i === Math.ceil(n * gapFrac[0]) || i === Math.ceil(n * gapFrac[0]) + 1) continue; // collapse gap
    box(parts, 2.6, 26, width + 1.4, x, -10, 0, 0, 0, 0, stoneShade(rnd, col.stoneCool));
    box(parts, 3.3, 0.9, width + 2.0, x, 2.4, 0, 0, 0, 0, col.stoneWarm);
  }
  // arches + deck
  for (let i = 0; i < n; i++) {
    const x0 = -length / 2 + i * step, x1 = x0 + step, cx = (x0 + x1) / 2;
    const f = (cx + length / 2) / length;
    if (f > gapFrac[0] && f < gapFrac[1]) continue;
    const span = step - 2.4, R = span * 0.5;
    const N = 8;
    for (let k = 0; k < N; k++) {
      const a = Math.PI * (k + 0.5) / N, rr = R * 0.98;
      parts.push({ geo: new THREE.BoxGeometry(R * Math.PI / N * 0.92, 1.0, width + 0.6), matrix: mat(cx + Math.cos(a) * rr, 0.6 - 2.4 + Math.sin(a) * R * 0.78, 0, 0, 0, a + Math.PI / 2), color: stoneShade(rnd, col.stoneWarm) });
      // balustrade posts
      if (k % 2 === 0) parts.push({ geo: new THREE.BoxGeometry(0.55, 1.5, 0.55), matrix: mat(cx + Math.cos(a) * rr, 0.4 + 1.5, width * 0.48), color: col.stonePale });
      if (k % 2 === 0) parts.push({ geo: new THREE.BoxGeometry(0.55, 1.5, 0.55), matrix: mat(cx + Math.cos(a) * rr, 0.4 + 1.5, -width * 0.48), color: col.stonePale });
    }
    box(parts, step, 0.6, width + 0.8, cx, 0.15, 0, 0, 0, 0, col.stoneCool);
    box(parts, step, 0.35, 0.34, cx, 1.55, width * 0.46, 0, 0, 0, col.stoneWarm);
    box(parts, step, 0.35, 0.34, cx, 1.55, -width * 0.46, 0, 0, 0, col.stoneWarm);
  }
  // broken dangling section at one gap edge
  const gx = -length / 2 + Math.ceil(n * gapFrac[0]) * step;
  box(parts, 4.2, 0.6, width + 0.6, gx + 1.2, -1.5, 0, 0, 0, -0.65, col.stoneCool);
  const mesh = new THREE.Mesh(mergeStone(parts), getStoneMaterial());
  mesh.layers.enable(1); mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh, runeGroup);
  const runeMat = createRuneMaterial(seed + 2.6, runeOpacity);
  // faint runes on pier faces
  for (let i = 0; i <= n; i += 2) {
    const x = -length / 2 + i * step;
    const f = (x + length / 2) / length;
    if (f > gapFrac[0] - 0.05 && f < gapFrac[1] + 0.05) continue;
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 3.6), runeMat);
      m.position.set(x, 0.4, s * (width / 2 + 0.73)); m.rotation.y = s > 0 ? 0 : Math.PI; m.layers.set(4); runeGroup.add(m);
    }
  }
  return group;
}

/* ---------- monolith / arch fragment standalone (for central island) ---------- */
export function buildMonolithArch({ width = 26, height = 20, seed = 5, runes = true, runeOpacity = 0.9, ruin = 0.25 } = {}) {
  const rnd = rng(seed * 1213 + 3);
  const parts = [];
  const runeGroup = new THREE.Group();
  const runeMat = createRuneMaterial(seed + 1.3, runeOpacity);
  const legW = 3.4;
  // pillars from stone blocks
  for (const s of [-1, 1]) {
    const x = s * width / 2;
    const hL = height + (s > 0 ? 0 : 1.5);
    box(parts, legW * 1.5, 1.6, 5.2, x, 0.8, 0, 0, 0, 0, col.stoneDark);
    const nb = 7;
    for (let b = 0; b < nb; b++) {
      const bh = (hL - 2) / nb;
      if (ruin > 0 && b > nb - 2 && rnd() < ruin * 2.2) continue;
      box(parts, legW * (1.0 - 0.035 * b), bh * 0.95, 4.4 * (1 - 0.035 * b), x + (rnd() - 0.5) * 0.12, 1.6 + (b + 0.5) * bh, 0, 0, (rnd() - 0.5) * 0.03, 0, stoneShade(rnd, col.stoneWarm));
    }
    // top capital
    box(parts, legW * 1.45, 1.0, 5.0, x, 1.6 + hL - 0.5, 0, 0, 0, 0, col.stonePale);
    // vertical rune strips
    if (runes) for (const zs of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, hL * 0.55), runeMat);
      m.position.set(x, 1.6 + hL * 0.45, zs * 2.26); m.rotation.y = zs > 0 ? 0 : Math.PI; m.layers.set(4); runeGroup.add(m);
    }
  }
  // upper arch/lintel: stepped blocks following a flattened arch, broken on one side
  const N = 9; const arcH = 6.2;
  for (let i = 0; i < N; i++) {
    const f = (i + 0.5) / N, x = lerp(-width / 2, width / 2, f);
    if (ruin > 0 && i >= N - 2) continue;
    const yy = 1.6 + height + Math.sin(f * Math.PI) * arcH;
    const ang = Math.cos(f * Math.PI) * 0.56 * (f - 0.5) * 2.0;
    parts.push({ geo: new THREE.BoxGeometry(width / N * 1.05, 2.0, 4.0), matrix: mat(x, yy, 0, 0, 0, Math.atan2(Math.cos(f * Math.PI) * arcH * Math.PI / width, 1) * 0.7), color: stoneShade(rnd, col.stoneWarm) });
  }
  // fallen blocks
  for (let i = 0; i < 6; i++) {
    const x = (rnd() - 0.5) * width * 1.2, z = 4 + rnd() * 8;
    box(parts, 1.5 + rnd() * 2.2, 1.0 + rnd() * 1.1, 1.4 + rnd() * 1.8, x, 0.55 + rnd() * 0.6, z, rnd() * 0.5, rnd() * TAU, rnd() * 0.4, stoneShade(rnd, col.stoneWarm));
  }
  const mesh = new THREE.Mesh(mergeStone(parts), getStoneMaterial());
  mesh.layers.enable(1); mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh, runeGroup);
  return group;
}

export function buildObeliskStand({ height = 15, seed = 4, runeOpacity = 0.9 } = {}) {
  const rnd = rng(seed * 911 + 5);
  const parts = [];
  const runeGroup = new THREE.Group();
  const runeBands = { material: createRuneMaterial(seed + 0.9, runeOpacity), parent: runeGroup };
  makeObelisk(parts, runeBands, 0, 0, 0, height, 2.0, rnd);
  const mesh = new THREE.Mesh(mergeStone(parts), getStoneMaterial()); mesh.layers.enable(1); mesh.frustumCulled = false;
  const g = new THREE.Group(); g.add(mesh, runeGroup); return g;
}
