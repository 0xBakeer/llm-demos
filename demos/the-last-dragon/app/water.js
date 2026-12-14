import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ================================================================== */
/*  Planar reflection helper                                           */
/* ================================================================== */
export class LakeReflection {
  constructor(waterY, width = 512, height = 320) {
    this.waterY = waterY;
    this.rt = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: true, stencilBuffer: false,
    });
    this.rt.texture.generateMipmaps = false;
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(0);
    this.matrix = new THREE.Matrix4();
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this._p = V(); this._t = V(); this._u = V(); this._f = V();
  }
  setSize(w, h) { this.rt.setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h))); }
  update(camera) {
    const W = this.waterY;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const px = e[12], py = e[13], pz = e[14];
    const rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6];
    const fx = -e[8], fy = -e[9], fz = -e[10];
    const c = this.cam;
    c.position.set(px, 2 * W - py, pz);
    this._t.set(px + fx * 10, 2 * W - (py + fy * 10), pz + fz * 10);
    c.up.set(ux, -uy, uz);
    c.lookAt(this._t);
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = camera.far;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.matrix.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    return c;
  }
}

/* ================================================================== */
/*  Lake water                                                         */
/* ================================================================== */
const WATER_VERT = /* glsl */`
varying vec3 vWorldPos;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const WATER_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec2 vUv;
${COMMON_GLSL}
uniform sampler2D tRefl;
uniform mat4 uReflMatrix;
uniform vec3 uWaterDeep;
uniform vec3 uWaterShallow;
uniform float uReflOn;
uniform float uStir; // extra turbulence near river outlet (uv coords)
uniform float uStorm;
void main(){
  vec3 V = normalize(uCamPos - vWorldPos);
  vec2 p = vWorldPos.xz * 0.105;
  float t = uTime;
  // layered waves for normal
  float e = 0.11;
  float w1 = dq_noise2(p + vec2(t * 0.17, t * 0.11));
  float w1x = dq_noise2(p + vec2(e, 0.0) + vec2(t * 0.17, t * 0.11));
  float w1z = dq_noise2(p + vec2(0.0, e) + vec2(t * 0.17, t * 0.11));
  vec2 p2 = p * 2.6 + vec2(-t * 0.23, t * 0.19);
  float w2 = dq_noise2(p2);
  float w2x = dq_noise2(p2 + vec2(e, 0.0));
  float w2z = dq_noise2(p2 + vec2(0.0, e));
  vec2 p3 = p * 6.5 + vec2(t * 0.4, -t * 0.31);
  float w3 = dq_noise2(p3);
  vec2 grad = vec2(w1x - w1, w1z - w1) * 3.3 + vec2(w2x - w2, w2z - w2) * 1.5 + vec2(dq_noise2(p3 + vec2(e, 0.0)) - w3, dq_noise2(p3 + vec2(0.0, e)) - w3) * 0.55;
  grad *= 1.0 + uWetness * 1.15 + uStorm * 0.7;
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  // reflection lookup via the mirrored camera
  vec4 rp = uReflMatrix * vec4(vWorldPos + vec3(N.x, 0.0, N.z) * 2.2, 1.0);
  vec2 ruv = rp.xy / max(rp.w, 1e-4) * 0.5 + 0.5 + N.xz * 0.032;
  vec3 refl = texture2D(tRefl, clamp(ruv, vec2(0.002), vec2(0.998))).rgb;
  float inb = step(0.0, ruv.x) * step(ruv.x, 1.0) * step(0.0, ruv.y) * step(ruv.y, 1.0);
  inb *= uReflOn;
  vec3 skyFallback = mix(uFogColor, uSkyHorizon, 0.5) + uFogSunColor * 0.28;
  refl = mix(skyFallback, refl, inb);
  float ndv = max(dot(N, V), 0.0);
  float F = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
  // water body colour
  float shallow = clamp(vUv.x * 0.85 + (w1 - 0.5) * 0.3, 0.0, 1.0);
  vec3 body = mix(uWaterDeep, uWaterShallow, smoothstep(0.35, 1.0, shallow) * 0.55 + 0.12);
  vec3 light = uAmbientSky * 0.85 + uSunColor * max(uSunDir.y, 0.0) * 0.42;
  vec3 col = mix(body * light * 1.8, refl, clamp(F * 0.96 + 0.03, 0.0, 1.0));
  // sun & moon glints
  vec3 Hh = normalize(uSunDir + V);
  float glint = pow(max(dot(N, Hh), 0.0), 380.0) * 3.2 + pow(max(dot(N, Hh), 0.0), 48.0) * 0.22;
  float sh = dq_getShadow(vWorldPos + vec3(0.0, 0.2, 0.0), vec3(0.0, 1.0, 0.0));
  col += uSunColor * glint * (0.45 + 0.55 * sh) * (0.7 + 0.5 * uWetness);
  // shore foam: vUv.x goes 0 center -> 1 rim
  float foamN = dq_fbm2(vWorldPos.xz * 0.42 + t * 0.22) * 0.65 + dq_noise2(vWorldPos.xz * 1.8 - t * 0.35) * 0.35;
  float rim = smoothstep(0.86, 0.985, vUv.x + (foamN - 0.5) * 0.12);
  float foam = smoothstep(0.52, 0.82, foamN + 0.12 * sin(vUv.y * 60.0)) * rim * 0.42;
  // gentle animated inlet ripples
  float inlet = smoothstep(0.16, 0.0, abs(vUv.y - uStir)) * smoothstep(0.55, 0.8, vUv.x);
  foam += inlet * smoothstep(0.35, 0.72, dq_noise2(vWorldPos.xz * 1.1 + vec2(t * 0.7, -t * 0.5))) * 0.9;
  vec3 foamCol = (uSunColor * 0.55 + uAmbientSky * 0.9 + uFogSunColor * 0.2) * vec3(0.82, 0.9, 0.94);
  col = mix(col, foamCol, clamp(foam, 0.0, 0.72) * 0.9);
  // fire glow & lightning glints
  vec3 fd = uFirePos - vWorldPos; float fdist = length(fd);
  float fSpec = pow(max(dot(N, normalize(V + normalize(fd))), 0.0), 60.0) * uFireIntensity * exp(-fdist * 0.018);
  col += uFireColor * fSpec * 3.5;
  col += uFlashColor * uFlash * (0.12 + 0.5 * F) * 1.6;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createWaterMaterial(refl) {
  return new THREE.ShaderMaterial({
    uniforms: attachU({
      tRefl: { value: refl.rt.texture }, uReflMatrix: { value: refl.matrix },
      uWaterDeep: { value: new THREE.Color(0.008, 0.032, 0.04) }, uWaterShallow: { value: new THREE.Color(0.03, 0.095, 0.085) },
      uReflOn: { value: 1.0 }, uStir: { value: 0.0 },
    }),
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
  });
}

/* irregular elliptical lake mesh. center world (x, waterY, z), radii (rx, rz), rotation rot */
export function createLakeMesh({ cx, waterY, cz, rx, rz, rot = 0, seed = 1, material }) {
  const rings = 18, segs = 72, pos = [], uv = [], idx = [];
  const rnd = rng(seed * 211 + 7);
  const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let ir = 0; ir <= rings; ir++) {
    const fr = ir / rings;
    for (let is = 0; is < segs; is++) {
      const th = (is / segs) * TAU;
      const wob = 1 + 0.07 * Math.sin(3 * th + ph[0]) + 0.045 * Math.sin(5 * th + ph[1]) + 0.03 * Math.sin(8 * th + ph[2]);
      const rr = Math.pow(fr, 0.95) * wob;
      const lx = Math.cos(th) * rx * rr, lz = Math.sin(th) * rz * rr;
      const wx = cx + lx * cr - lz * sr, wz = cz + lx * sr + lz * cr;
      pos.push(wx, waterY, wz);
      uv.push(fr, is / segs);
    }
  }
  for (let ir = 0; ir < rings; ir++) for (let is = 0; is < segs; is++) {
    const is1 = (is + 1) % segs;
    const a = ir * segs + is, b = ir * segs + is1, c = (ir + 1) * segs + is, d = (ir + 1) * segs + is1;
    if (ir > 0) idx.push(a, b, c);
    idx.push(b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.layers.set(4); mesh.renderOrder = 1;
  return mesh;
}

/* ================================================================== */
/*  White-water river & waterfall                                      */
/* ================================================================== */
const FLOW_VERT = /* glsl */`
uniform float uTime;
uniform float uSeed;
varying vec3 vWorldPos;
varying vec2 vUv;
void main(){
  vec3 p = position;
  vUv = uv;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const RIVER_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec2 vUv;
${COMMON_GLSL}
uniform float uSeed;
void main(){
  float t = uTime;
  float across = vUv.x * 2.0 - 1.0;
  // flowing foam streaks along v (downstream)
  vec2 q = vec2(vUv.x * 5.0 + uSeed, vUv.y * 7.0 - t * 1.35);
  float n1 = dq_fbm2(q * vec2(1.0, 2.2));
  float n2 = dq_noise2(q * vec2(3.0, 6.0) + 4.0);
  float streak = dq_fbm2(vec2(vUv.x * 11.0 + uSeed * 2.0, vUv.y * 3.2 - t * 1.9));
  float foam = smoothstep(0.42, 0.74, n1 * 0.55 + streak * 0.5 + n2 * 0.14);
  foam += smoothstep(0.7, 1.0, abs(across)) * 0.35; // bank ripples
  vec3 deep = vec3(0.025, 0.095, 0.09), shallow = vec3(0.09, 0.2, 0.19);
  vec3 base = mix(deep, shallow, n1);
  vec3 N = normalize(vec3(across * 0.5, 0.85, 0.25));
  float sh = dq_getShadow(vWorldPos, N);
  vec3 col = base * (uAmbientSky * 0.95 + uSunColor * (0.32 + 0.38 * max(dot(N, uSunDir), 0.0)) * (0.4 + 0.6 * sh));
  vec3 foamCol = (uSunColor * 0.62 + uAmbientSky * 1.05 + uFogSunColor * 0.2) * vec3(0.86, 0.94, 0.98);
  col = mix(col, foamCol, clamp(foam, 0.0, 0.96));
  float glint = pow(max(dot(N, normalize(uSunDir + normalize(uCamPos - vWorldPos))), 0.0), 42.0);
  col += uSunColor * glint * smoothstep(0.35, 0.7, foam) * 2.2 * sh;
  col += base * dq_fireLight(vWorldPos, N) * 2.0 + foamCol * uFlashColor * uFlash * 0.8;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createRiverMesh({ pts, cx, cy, cz, waterYs, halfWidths, material, seed = 1 }) {
  const n = pts.length, cols = 5;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const pn = pts[Math.min(n - 1, i + 1)], pp = pts[Math.max(0, i - 1)];
    let tx = pn[0] - pp[0], tz = pn[1] - pp[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    for (let k = 0; k < cols; k++) {
      const v = k / (cols - 1) * 2 - 1;
      const hw = halfWidths[i];
      pos.push(cx + p[0] + nx * hw * v, cy + waterYs[i] + 0.28 - Math.abs(v) * 0.35, cz + p[1] + nz * hw * v);
      uv.push(k / (cols - 1), i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < cols - 1; k++) {
    const a = i * cols + k, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.layers.set(0); mesh.frustumCulled = false;
  return mesh;
}

const FALL_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying vec2 vUv;
${COMMON_GLSL}
uniform float uSeed;
uniform float uLength;
void main(){
  float t = uTime;
  float u0 = vUv.x, v = vUv.y; // v=0 lip -> 1 base
  float wob = sin(v * 8.5 + uSeed * 2.3 + t * 1.15) * 0.035 + sin(v * 19.0 - t * 2.1 + uSeed) * 0.02;
  float u = u0 + wob * smoothstep(0.02, 0.35, v);
  float across = u * 2.0 - 1.0;
  // fast falling streaks
  float streak = dq_fbm2(vec2(u * 9.0 + uSeed * 2.0 + sin(v * 8.0 + t * 1.2) * 0.25, v * 3.2 - t * 2.5));
  float streak2 = dq_noise2(vec2(u * 26.0 + uSeed, v * 9.0 - t * 4.6));
  float turb = dq_fbm2(vec2(u * 4.5 + uSeed, v * 5.0 - t * 1.5 + 3.0));
  float core = smoothstep(0.3, 0.7, streak * 0.58 + streak2 * 0.28 + turb * 0.34);
  core *= 0.72 + 0.28 * smoothstep(0.25, 0.75, streak2);
  // sheet breaks into wisps as it falls
  float edge = smoothstep(0.0, 0.2 + 0.12 * v, 1.0 - abs(across)) * (0.66 + 0.34 * smoothstep(0.2, 0.8, turb + streak));
  float wisps = smoothstep(0.0, 0.32, edge + (streak2 - 0.5) * 0.3 * v);
  float alpha = wisps * (0.2 + 0.5 * core * core) * (1.0 - smoothstep(0.55, 1.0, v) * 0.86) * (1.0 - smoothstep(0.78, 1.0, abs(across)) * 0.82);
  alpha += smoothstep(0.72, 1.0, v) * 0.16 * wisps; // misty tail
  vec3 N = normalize(vec3(across * 0.35, 0.35, 0.85));
  vec3 aqua = vec3(0.045, 0.13, 0.15);
  vec3 foamCol = (uSunColor * 0.45 + uAmbientSky * 0.85 + uFogSunColor * 0.18) * vec3(0.82, 0.92, 0.96);
  vec3 col = mix(aqua * (uAmbientSky * 1.05 + uSunColor * 0.2), foamCol, clamp(core * 0.68 + 0.07, 0.0, 0.82));
  float ndv = 0.6;
  float sh = dq_getShadow(vWorldPos, N);
  col *= 0.4 + 0.6 * sh;
  col += foamCol * uFlashColor * uFlash * 0.6 + foamCol * uFireColor * uFireIntensity * 0.015;
  // bright sun sparkle on the falling water
  col += uSunColor * smoothstep(0.8, 0.97, streak2) * 0.38;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.97));
}`;

export function createFlowMaterial(frag, seed, extra = {}) {
  return new THREE.ShaderMaterial({
    uniforms: attachU({ uSeed: { value: seed }, uLength: { value: 200 }, ...extra }),
    vertexShader: FLOW_VERT, fragmentShader: frag,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}
export function createRiverMaterial(seed) {
  return new THREE.ShaderMaterial({ uniforms: attachU({ uSeed: { value: seed } }), vertexShader: FLOW_VERT, fragmentShader: RIVER_FRAG, side: THREE.DoubleSide });
}

/* waterfall ribbon. lip: world Vector3, dir: unit Vector3 in XZ pointing outward, width, length, seed */
export function createWaterfall({ lip, dir, width = 8, length = 220, drift = 14, seed = 1, layers = 2 }) {
  layers = Math.max(layers, 4);
  const group = new THREE.Group();
  const rnd = rng(seed * 417 + 3);
  const meshes = [];
  for (let li = 0; li < layers; li++) {
    const ns = 46, nw = 9;
    const pos = [], uv = [], idx = [];
    const wLayer = [1.0, 0.78, 0.6, 1.28][li] ?? 0.7;
    const w0 = width * wLayer * (0.92 + rnd() * 0.16);
    const lateral = (rnd() - 0.5) * width * (li === 3 ? 1.5 : 0.8);
    const dr = drift * (li === 0 ? 1.0 : (li === 3 ? 1.45 : (1.15 + rnd() * 0.3)));
    const zoff = li === 0 ? 0.0 : (rnd() - 0.5) * width * 1.2;
    const px = -dir.z, pz = dir.x;
    for (let i = 0; i <= ns; i++) {
      const s = i / ns;
      const y = lip.y - length * s;
      const out = dr * Math.pow(s, 0.68) + 2.2 * Math.sqrt(s);
      const widthS = w0 * (1.0 + 1.9 * Math.pow(s, 0.82));
      const cx = lip.x + dir.x * out + px * (lateral * s + zoff * s);
      const cz = lip.z + dir.z * out + pz * (lateral * s + zoff * s);
      for (let k = 0; k <= nw; k++) {
        const v = k / nw - 0.5;
        const arc = -v * v * widthS * 0.32;
        pos.push(cx + px * (v * widthS), y - Math.abs(v) * widthS * 0.05, cz + pz * (v * widthS) + arc * 0.0);
        uv.push(k / nw, s);
      }
    }
    for (let i = 0; i < ns; i++) for (let k = 0; k < nw; k++) {
      const a = i * (nw + 1) + k, b = a + 1, c = a + nw + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = createFlowMaterial(FALL_FRAG, seed * 1.3 + li * 2.7 + rnd(), { uLength: { value: length } });
    if (li === 3) mat.uniforms.uSeed.value += 17.0;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.layers.set(0); mesh.renderOrder = 2 + li;
    group.add(mesh); meshes.push(mesh);
  }
  return group;
}
