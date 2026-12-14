import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng, sat, hash2 } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ================================================================== */
/*  Soft billboard mist clusters                                       */
/* ================================================================== */
const MIST_VERT = /* glsl */`
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
attribute float aSeed;
attribute float aAlpha;
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vSeed;
varying float vAlpha;
varying float vShadeY;
void main(){
  #ifdef USE_INSTANCING
    mat4 im = instanceMatrix;
  #else
    mat4 im = mat4(1.0);
  #endif
  vec3 center = (modelMatrix * vec4(im[3].xyz, 1.0)).xyz;
  float scale = length(im[0].xyz) * length(modelMatrix[0].xyz);
  float t = uTime;
  // slow internal drift & billow
  vec2 wd = normalize(uWindDir + 0.001);
  vec3 drift = vec3(wd.x, 0.0, wd.y) * (t * (0.5 + uWindStrength * 2.4) * (0.4 + 0.6 * fract(aSeed * 7.3)));
  drift.y += sin(t * 0.25 + aSeed * 30.0) * 1.8;
  center += drift;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float rot = sin(t * 0.12 + aSeed * 21.0) * 0.25;
  vec2 p = position.xy;
  vec2 pr = vec2(p.x * cos(rot) - p.y * sin(rot), p.x * sin(rot) + p.y * cos(rot));
  float s = scale * (1.0 + 0.05 * sin(t * 0.4 + aSeed * 13.0));
  vec3 wp = center + right * pr.x * s + up * pr.y * s;
  vUv = uv; vWorldPos = wp; vSeed = aSeed; vAlpha = aAlpha; vShadeY = position.y + 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const MIST_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vSeed;
varying float vAlpha;
varying float vShadeY;
${COMMON_GLSL}
uniform float uBright;
uniform vec3 uTint;
void main(){
  vec2 pc = vUv * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.05) discard;
  float t = uTime;
  vec2 np = pc * 1.55 + vec2(vSeed * 17.0, vSeed * 9.0);
  float n1 = dq_fbm2(np + vec2(t * 0.035, t * 0.02));
  float n2 = dq_fbm2(np * 2.3 - vec2(t * 0.05, -t * 0.03) + 4.0);
  float n3 = dq_fbm2(np * 3.7 + vec2(-t * 0.045, t * 0.03) + 9.0);
  float mask = smoothstep(1.02, 0.1, r + (n1 - 0.5) * 0.78 + (n2 - 0.5) * 0.4 + (n3 - 0.5) * 0.22);
  float alpha = mask * smoothstep(0.3, 0.72, n1 * 0.55 + n2 * 0.36 + n3 * 0.22) * vAlpha;
  if (alpha < 0.004) discard;
  // light scattering approximation: warm sun-facing top, cool shaded base
  float lit = clamp(0.4 + (vShadeY - 0.5) * 0.6 + (n2 - 0.5) * 0.35 + 0.15 * dot(normalize(pc), normalize(uSunDir.xy + 0.001)), 0.0, 1.0);
  vec3 shadeC = mix(uFogColor * 0.55 + uSkyZenith * 0.3, uAmbientSky * 0.7, 0.4) * 0.85;
  vec3 litC = uSunColor * 0.32 + uFogSunColor * 0.42 + uAmbientSky * 0.28;
  vec3 col = mix(shadeC, litC, smoothstep(0.15, 0.95, lit));
  col = mix(col, col * uTint, 0.55);
  col *= uBright;
  col += uFlashColor * uFlash * (0.45 + 0.5 * lit) * 2.3;
  vec3 fd = uFirePos - vWorldPos; float fdist = length(fd);
  col += uFireColor * uFireIntensity * exp(-fdist * 0.03) * 0.22 * lit;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
}`;

export class MistCluster {
  constructor({ puffs, seed = 1, brightness = 1.0, tint = [1, 1, 1], opacity = 0.55 }) {
    const n = puffs.length;
    const g = new THREE.PlaneGeometry(1, 1);
    const seeds = new Float32Array(n), alphas = new Float32Array(n);
    const rnd = rng(seed * 611 + 3);
    const mesh = new THREE.InstancedMesh(g, null, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const p = puffs[i];
      const size = p.size * (0.82 + rnd() * 0.36);
      seeds[i] = rnd(); alphas[i] = (p.alpha ?? opacity) * (0.75 + rnd() * 0.4);
      m.makeScale(size, size, size); m.setPosition(p.x, p.y, p.z);
      mesh.setMatrixAt(i, m);
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: attachU({ uBright: { value: brightness }, uTint: { value: new THREE.Color(...tint) } }),
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    mesh.material = this.material;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false; mesh.layers.set(4); mesh.renderOrder = 7;
    this.mesh = mesh;
  }
}

/* ================================================================== */
/*  Atmospheric motes + leaves                                         */
/* ================================================================== */
const MOTE_VERT = /* glsl */`
attribute float aType;
attribute float aSize;
attribute float aSeed;
uniform float uTime;
uniform float uStorm;
uniform vec3 uCamPos;
uniform float uPointScale;
varying float vType;
varying float vSeed;
varying float vFade;
varying float vDist;
void main(){
  float t = uTime;
  vec3 vol = vec3(155.0, 88.0, 155.0);
  vec3 drift = vec3(0.85, 0.16, 0.5) * (0.55 + uStorm * 1.9);
  if (aType > 0.5) drift = vec3(1.5, -1.1, 0.7) * (0.7 + uStorm * 2.2);
  vec3 adv = vec3(t * drift.x, t * drift.y, t * drift.z);
  vec3 sw = vec3(sin(t * 0.42 + aSeed * 23.0), sin(t * 0.31 + aSeed * 17.0) * 0.65, cos(t * 0.36 + aSeed * 11.0)) * vec3(1.7, 0.8, 1.5);
  vec3 rel = mod(position * vol + adv + sw - uCamPos, vol) - vol * 0.5;
  vec3 wp = uCamPos + rel;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  float sz = aSize * (aType < 0.5 ? 0.5 : 0.34);
  gl_PointSize = clamp(sz * uPointScale / max(dist, 1.2), 1.2, 18.0);
  vType = aType; vSeed = aSeed; vDist = dist;
  float dl = length(rel);
  vFade = smoothstep(4.0, 14.0, dist) * (1.0 - smoothstep(vol.x * 0.36, vol.x * 0.52, dl));
}`;
const MOTE_FRAG = /* glsl */`
precision highp float;
varying float vType;
varying float vSeed;
varying float vFade;
varying float vDist;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform vec3 uFlashColor;
uniform float uFlash;
uniform float uNight;
uniform float uStorm;
uniform float uDay;
uniform float uTime;
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.0) discard;
  vec3 col;
  if (vType < 0.5) {
    // sunlit pollen / firefly motes
    float glow = pow(max(1.0 - r, 0.0), 2.3) * 0.8 + smoothstep(0.3, 0.0, r) * 1.3;
    float tw = 0.55 + 0.45 * sin(uTime * (1.8 + vSeed * 3.0) + vSeed * 60.0);
    vec3 warm = vec3(1.0, 0.78, 0.42) * (uSunColor * 0.24 + 0.22) * (0.5 + 0.5 * uDay);
    vec3 nightC = mix(vec3(0.3, 1.0, 0.78), vec3(0.55, 0.62, 1.0), fract(vSeed * 5.3)) * 1.9;
    col = mix(warm, nightC, clamp(uNight * 1.1, 0.0, 1.0)) * glow * tw;
    col *= (0.45 + 0.55 * uDay) * (1.0 - uStorm * 0.35) + uNight * 0.55;
  } else {
    // drifting ash / cinders
    float glow = smoothstep(1.0, 0.2, r);
    col = vec3(0.55, 0.52, 0.5) * (uAmbientSky * 0.6 + uSunColor * 0.08 + 0.06) * glow * (0.25 + uStorm * 0.5);
    col += vec3(1.0, 0.36, 0.1) * glow * step(0.902, fract(vSeed * 13.7)) * 0.9;
  }
  col += vec3(0.7, 0.8, 1.0) * uFlashColor * uFlash * 0.18;
  float opacity = vFade * (vType < 0.5 ? 0.85 : 0.7);
  gl_FragColor = vec4(col * opacity, 1.0);
}`;

const LEAF_VERT = /* glsl */`
attribute float aSize;
attribute float aSeed;
attribute float aType;
uniform float uTime;
uniform float uStorm;
uniform vec3 uCamPos;
uniform float uPointScale;
varying float vSeed;
varying float vFade;
varying float vDist;
void main(){
  float t = uTime;
  vec3 vol = vec3(118.0, 66.0, 118.0);
  vec3 drift = vec3(1.15, -0.85, 0.55) * (0.5 + uStorm * 1.8);
  vec3 adv = vec3(t * drift.x, t * drift.y, t * drift.z);
  float sw = sin(t * 1.1 + aSeed * 30.0);
  vec3 rel = mod(position * vol + adv + vec3(sw * 2.2, sin(t * 1.7 + aSeed * 19.0) * 1.1, cos(t * 1.3 + aSeed * 11.0) * 1.8) - uCamPos, vol) - vol * 0.5;
  vec3 wp = uCamPos + rel;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPointScale / max(dist, 1.5), 2.0, 30.0);
  vSeed = aSeed; vDist = dist;
  vFade = smoothstep(8.0, 20.0, dist) * (1.0 - smoothstep(vol.x * 0.3, vol.x * 0.46, length(rel)));
}`;
const LEAF_FRAG = /* glsl */`
precision highp float;
varying float vSeed;
varying float vFade;
varying float vDist;
uniform float uTime;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform float uDay;
uniform float uFlash;
uniform vec3 uFlashColor;
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float ang = vSeed * 31.0 + uTime * (1.6 + fract(vSeed * 7.1) * 2.4);
  float c = cos(ang), s = sin(ang);
  vec2 q = vec2(c * pc.x - s * pc.y, s * pc.x + c * pc.y);
  // leaf silhouette (pointed ellipse, slight curl)
  float w = 0.42 * sqrt(max(0.0, 1.0 - q.y * q.y)) * (0.7 + 0.3 * cos(q.y * 2.0 + 0.4));
  float leaf = smoothstep(w, w - 0.06, abs(q.x));
  if (leaf < 0.02) discard;
  float vein = smoothstep(0.035, 0.0, abs(q.x)) * 0.45 + smoothstep(0.025, 0.0, abs(q.y)) * 0.0;
  vec3 cA = mix(vec3(0.22, 0.28, 0.07), vec3(0.42, 0.25, 0.06), fract(vSeed * 5.1));
  vec3 cB = mix(vec3(0.08, 0.12, 0.03), vec3(0.25, 0.3, 0.07), fract(vSeed * 3.3));
  vec3 alb = mix(cB, cA, 0.5 + 0.5 * q.y);
  alb = mix(alb, alb * 0.6, vein);
  vec3 col = alb * (uSunColor * 0.42 * (0.35 + 0.65 * uDay) + uAmbientSky * 0.9);
  col += alb * uFlashColor * uFlash * 0.8;
  float alpha = leaf * vFade * 0.95;
  gl_FragColor = vec4(col, alpha);
}`;

export class AtmosphereParticles {
  constructor(scene, { motes = 2300, leaves = 130, seed = 5 } = {}) {
    const rnd = rng(seed * 733 + 11);
    // ------ motes / ash ------
    const n = motes;
    const base = new Float32Array(n * 3), aType = new Float32Array(n), aSize = new Float32Array(n), aSeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      base[i * 3] = rnd(); base[i * 3 + 1] = rnd(); base[i * 3 + 2] = rnd();
      aType[i] = rnd() < 0.26 ? 1 : 0; aSize[i] = 0.5 + Math.pow(rnd(), 2.0) * 1.7; aSeed[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(base, 3));
    g.setAttribute('aType', new THREE.BufferAttribute(aType, 1)); g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    this.moteUniforms = {
      uTime: U.uTime, uStorm: U.uStorm, uCamPos: U.uCamPos, uPointScale: { value: 700 }, uDay: U.uDayAmount, uNight: U.uNight,
      uSunColor: U.uSunColor, uAmbientSky: U.uAmbientSky, uFlashColor: U.uFlashColor, uFlash: U.uFlash,
    };
    this.moteMat = new THREE.ShaderMaterial({
      uniforms: this.moteUniforms, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.motes = new THREE.Points(g, this.moteMat);
    this.motes.frustumCulled = false; this.motes.layers.set(4); this.motes.renderOrder = 9;
    scene.add(this.motes);
    // ------ leaves ------
    const nl = leaves;
    const lb = new Float32Array(nl * 3), lSize = new Float32Array(nl), lSeed = new Float32Array(nl), lType = new Float32Array(nl).fill(2);
    for (let i = 0; i < nl; i++) { lb[i * 3] = rnd(); lb[i * 3 + 1] = rnd(); lb[i * 3 + 2] = rnd(); lSize[i] = 0.8 + rnd() * 1.4; lSeed[i] = rnd(); }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lb, 3)); lg.setAttribute('aType', new THREE.BufferAttribute(lType, 1));
    lg.setAttribute('aSize', new THREE.BufferAttribute(lSize, 1)); lg.setAttribute('aSeed', new THREE.BufferAttribute(lSeed, 1));
    this.leafUniforms = {
      uTime: U.uTime, uStorm: U.uStorm, uCamPos: U.uCamPos, uPointScale: { value: 700 }, uDay: U.uDayAmount,
      uSunColor: U.uSunColor, uAmbientSky: U.uAmbientSky, uFlash: U.uFlash, uFlashColor: U.uFlashColor,
    };
    this.leafMat = new THREE.ShaderMaterial({
      uniforms: this.leafUniforms, vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    });
    this.leaves = new THREE.Points(lg, this.leafMat);
    this.leaves.frustumCulled = false; this.leaves.layers.set(4); this.leaves.renderOrder = 8;
    scene.add(this.leaves);
  }
  setProjection(height, camera) {
    const s = height * 0.5 * camera.projectionMatrix.elements[5];
    this.moteUniforms.uPointScale.value = s * 0.75;
    this.leafUniforms.uPointScale.value = s * 0.9;
  }
}

/* ================================================================== */
/*  Rain                                                               */
/* ================================================================== */
const RAIN_VERT = /* glsl */`
attribute float aSeed;
uniform float uTime;
uniform vec3 uCamPos;
uniform float uStorm;
uniform float uRainAmount;
uniform float uPointScale;
varying float vSeed;
varying float vFade;
void main(){
  float t = uTime;
  vec3 vol = vec3(110.0, 75.0, 110.0);
  vec3 drift = vec3(7.5, -58.0, 3.5) * (0.75 + 0.25 * fract(aSeed * 11.0));
  vec3 adv = vec3(t * drift.x, t * drift.y, t * drift.z);
  vec3 rel = mod(position * vol + adv - uCamPos, vol) - vol * 0.5;
  vec3 wp = uCamPos + rel;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(24.0 * uPointScale / max(dist, 1.0) * (0.7 + 0.5 * fract(aSeed * 5.3)), 2.0, 44.0);
  vSeed = aSeed;
  vFade = smoothstep(1.0, 6.0, dist) * (1.0 - smoothstep(vol.x * 0.34, vol.x * 0.5, length(rel)));
}`;
const RAIN_FRAG = /* glsl */`
precision highp float;
varying float vSeed;
varying float vFade;
uniform float uRainAmount;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform vec3 uFlashColor;
uniform float uFlash;
uniform float uTime;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  // slanted streak inside the point sprite
  float shear = p.y * 0.24 + (fract(vSeed * 7.7) - 0.5) * 0.05;
  float line = smoothstep(0.045, 0.005, abs(p.x + shear));
  float ends = smoothstep(0.5, 0.36, abs(p.y));
  float a = line * ends * vFade * uRainAmount;
  if (a < 0.01) discard;
  vec3 col = (vec3(0.55, 0.66, 0.8) * (uAmbientSky * 1.2 + 0.08) + uSunColor * 0.05) * 0.55;
  col += uFlashColor * uFlash * 1.4;
  gl_FragColor = vec4(col, a * 0.38);
}`;

export class RainSystem {
  constructor(scene, { count = 2600, seed = 9 } = {}) {
    const rnd = rng(seed * 97 + 5);
    const base = new Float32Array(count * 3), aSeed = new Float32Array(count);
    for (let i = 0; i < count; i++) { base[i * 3] = rnd(); base[i * 3 + 1] = rnd(); base[i * 3 + 2] = rnd(); aSeed[i] = rnd(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    this.uniforms = {
      uTime: U.uTime, uCamPos: U.uCamPos, uStorm: U.uStorm, uRainAmount: { value: 0 },
      uPointScale: { value: 900 }, uSunColor: U.uSunColor, uAmbientSky: U.uAmbientSky, uFlashColor: U.uFlashColor, uFlash: U.uFlash,
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.layers.set(4); this.points.renderOrder = 10;
    scene.add(this.points);
  }
  update(rainAmt, height, camera) {
    this.uniforms.uRainAmount.value = rainAmt;
    this.points.visible = rainAmt > 0.01;
    this.uniforms.uPointScale.value = height * 0.5 * camera.projectionMatrix.elements[5] * 0.75;
  }
}

/* ================================================================== */
/*  Lightning                                                          */
/* ================================================================== */
function jaggedPath(a, b, rnd, iters = 5, disp = 0.22) {
  let pts = [a.clone(), b.clone()];
  let d = disp;
  for (let it = 0; it < iters; it++) {
    const np = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const mid = p.clone().lerp(q, 0.5 + (rnd() - 0.5) * 0.2);
      const len = p.distanceTo(q);
      mid.x += (rnd() - 0.5) * len * d; mid.z += (rnd() - 0.5) * len * d; mid.y += (rnd() - 0.5) * len * d * 0.35;
      np.push(p, mid);
    }
    np.push(pts[pts.length - 1]); pts = np; d *= 0.62;
  }
  return pts;
}
export class LightningSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.layers.set(4); scene.add(this.group);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uIntensity: { value: 0 }, uColor: { value: new THREE.Color(0.62, 0.8, 1.0) } },
      vertexShader: `attribute float aB; varying float vB; void main(){ vB = aB; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0); }`,
      fragmentShader: `precision highp float; varying float vB; uniform float uIntensity; uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor * vB * uIntensity * 1.9, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.bolts = [];
    this.timer = 3.0; this.elapsed = 99; this.active = false; this.flash = 0; this.pulses = [];
    this.outPos = V(); this.outDir = V();
    this._impact = null;
  }
  trigger(camera, forward, intensity = 1.0, specificTarget = null) {
    // build a lightning bolt in front of the camera, striking a far point
    const rnd = rng((Math.random() * 1e9) | 0);
    const dir = forward ? forward.clone() : new THREE.Vector3();
    dir.y = 0; dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const dist = 700 + rnd() * 900;
    const lateral = (rnd() - 0.5) * 900;
    const target = specificTarget ? specificTarget.clone() : camera.position.clone().addScaledVector(dir, dist).addScaledVector(side, lateral);
    target.y = 160 + rnd() * 160;
    const start = target.clone(); start.x += (rnd() - 0.5) * 350; start.z += (rnd() - 0.5) * 350; start.y = 980 + rnd() * 160;
    const pts = jaggedPath(start, target, rnd, 5, 0.24);
    // branches
    const branches = [];
    const nb = 3 + Math.floor(rnd() * 4);
    for (let b = 0; b < nb; b++) {
      const i = 4 + Math.floor(rnd() * (pts.length - 10));
      const p = pts[i];
      const bp = p.clone().add(new THREE.Vector3((rnd() - 0.5) * 300, -80 - rnd() * 220, (rnd() - 0.5) * 300));
      branches.push(jaggedPath(p, bp, rnd, 3, 0.3));
    }
    // build camera-facing ribbon geometry
    const camPos = camera.position;
    const pos = [], aB = [], idx = [];
    const addPath = (path, width, bright) => {
      const base = pos.length / 3;
      for (let i = 0; i < path.length; i++) {
        const p = path[i];
        const pn = path[Math.min(path.length - 1, i + 1)], pp = path[Math.max(0, i - 1)];
        const tan = _t.copy(pn).sub(pp).normalize();
        const toCam = _v.copy(camPos).sub(p).normalize();
        const side = _u.crossVectors(tan, toCam).normalize();
        const w = width * (0.45 + 0.75 * Math.sin(Math.PI * (i + 0.5) / path.length));
        pos.push(p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
        pos.push(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
        aB.push(bright, bright);
      }
      for (let i = 0; i < path.length - 1; i++) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    };
    addPath(pts, 2.6, 1.0);
    for (const b of branches) addPath(b, 1.2, 0.55);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(aB, 1)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; mesh.layers.set(4); mesh.renderOrder = 12;
    this.group.add(mesh);
    this.bolts.push(mesh);
    this.timer = 4.5 + rnd() * 5.5;
    this.elapsed = 0;
    this.pulses = [{ t: 0.0, a: 0.9 * intensity }, { t: 0.075, a: 0.55 * intensity }, { t: 0.18, a: 0.72 * intensity }, { t: 0.32, a: 0.3 * intensity }];
    this._impact = target;
  }
  update(dt, { stormActive, camera, forward, allowAuto = true, forceTrigger = false }) {
    if (forceTrigger) this.trigger(camera, forward, 1.0);
    if (stormActive && allowAuto) {
      this.timer -= dt;
      if (this.timer <= 0.6 && !this._warned) { this._warned = true; }
      if (this.timer <= 0) this.trigger(camera, forward, 1.0);
    }
    this.elapsed += dt;
    let flash = 0;
    for (const p of this.pulses) {
      const dtp = this.elapsed - p.t;
      if (dtp >= 0 && dtp < 0.5) flash += p.a * Math.exp(-dtp * 17.0) + p.a * 0.15 * Math.exp(-dtp * 5.0);
    }
    if (this.pulses.length && this.elapsed > 0.9) this.pulses = [];
    this.flash = flash;
    U.uFlash.value = Math.min(0.5, flash * 0.2);
    if (this._impact) {
      U.uFlashPos.value.copy(this._impact);
      U.uFlashDir.value.copy(this._impact).sub(camera.position).normalize().add(V(0, 0.25, 0)).normalize();
    }
    for (const m of this.bolts) m.visible = flash > 0.01;
    this.mat.uniforms.uIntensity.value = Math.min(6.0, 0.5 + flash * 2.6);
    // clean up expired bolts
    if (this.elapsed > 1.1 && this.bolts.length) {
      for (const m of this.bolts) { this.group.remove(m); m.geometry.dispose(); }
      this.bolts.length = 0;
    }
  }
}
const _t = V(), _v = V(), _u = V();

/* ================================================================== */
/*  Fire breath system                                                 */
/* ================================================================== */
const FIRE_POINT_VERT = /* glsl */`
attribute float aSize;
attribute float aSeed;
attribute float aLife;
attribute float aTemp;
uniform float uPointScale;
varying float vSeed;
varying float vLife;
varying float vTemp;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 1.0);
  gl_PointSize = min(aSize * uPointScale / dist, 250.0);
  vSeed = aSeed; vLife = aLife; vTemp = aTemp;
}`;
const FIRE_POINT_FRAG = /* glsl */`
precision highp float;
varying float vSeed;
varying float vLife;
varying float vTemp;
uniform float uTime;
float hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<4;i++){ s+=a*noise2(p); p=p*2.03+vec2(13.1,7.7); a*=0.5; } return s; }
vec3 blackbody(float t){
  t = clamp(t, 0.0, 1.35);
  vec3 c = mix(vec3(0.2, 0.016, 0.002), vec3(0.95, 0.2, 0.022), smoothstep(0.0, 0.5, t));
  c = mix(c, vec3(2.05, 0.82, 0.16), smoothstep(0.44, 0.88, t));
  c = mix(c, vec3(2.8, 1.85, 0.7), smoothstep(0.86, 1.3, t));
  return c;
}
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.02) discard;
  float t = uTime;
  vec2 q = pc * 1.7 + vec2(vSeed * 19.0, vSeed * 7.0);
  float n1 = fbm2(q + vec2(0.0, -t * 1.9));
  float n2 = fbm2(q * 2.2 + vec2(t * 0.8, -t * 2.6) + 3.7);
  float shape = smoothstep(1.02, 0.1, r + (n1 - 0.5) * 0.8 + (n2 - 0.5) * 0.3);
  if (shape < 0.012) discard;
  // erode edges into licks and tongues
  float lick = smoothstep(0.28, 0.62, n1 * 0.72 + n2 * 0.38 - r * 0.22);
  shape *= 0.35 + 0.65 * lick;
  float core = smoothstep(0.62, 0.0, r) * (0.45 + 0.55 * n2);
  float life = clamp(vLife, 0.0, 1.0);
  float temp = vTemp * (1.0 - life * 0.95) + core * 0.32 * (1.0 - life * 0.8);
  temp += (n1 - 0.5) * 0.3 - (1.0 - lick) * 0.2;
  vec3 col = blackbody(temp);
  float fade = smoothstep(0.0, 0.07, life) * (1.0 - smoothstep(0.48, 1.0, life));
  float alpha = shape * fade * 0.9;
  gl_FragColor = vec4(col * alpha, alpha);
}`;
const SMOKE_VERT = /* glsl */`
attribute float aSize;
attribute float aSeed;
attribute float aLife;
attribute float aTemp;
uniform float uPointScale;
varying float vSeed;
varying float vLife;
varying float vTemp;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uPointScale / max(-mv.z, 1.0), 250.0);
  vSeed = aSeed; vLife = aLife; vTemp = aTemp;
}`;
const SMOKE_FRAG = /* glsl */`
precision highp float;
varying float vSeed;
varying float vLife;
varying float vTemp;
uniform float uTime;
uniform vec3 uFireColor;
uniform float uFireIntensity;
uniform vec3 uAmbientSky;
uniform vec3 uSunColor;
uniform vec3 uFlashColor;
uniform float uFlash;
float hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<3;i++){ s+=a*noise2(p); p=p*2.03+vec2(9.1,5.7); a*=0.5; } return s; }
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.02) discard;
  float t = uTime;
  vec2 q = pc * 1.5 + vec2(vSeed * 13.0, vSeed * 5.0);
  float n1 = fbm2(q + vec2(0.0, -t * 0.9));
  float n2 = fbm2(q * 2.2 + vec2(t * 0.35, -t * 0.6) + 2.3);
  float shape = smoothstep(1.02, 0.12, r + (n1 - 0.5) * 0.75 + (n2 - 0.5) * 0.3);
  if (shape < 0.015) discard;
  float life = clamp(vLife, 0.0, 1.0);
  float fade = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.45, 1.0, life));
  float warm = (1.0 - smoothstep(0.0, 0.42, life)) * vTemp;
  vec3 cool = vec3(0.055, 0.052, 0.055) * (uAmbientSky * 1.4 + uSunColor * 0.12 + 0.12);
  vec3 hot = uFireColor * (2.6 + 2.0 * n2) * (0.55 + 0.45 * n1);
  vec3 col = mix(cool, hot, clamp(warm * 1.1, 0.0, 1.0));
  col += uFlashColor * uFlash * cool * 3.5;
  float alpha = shape * fade * (0.2 + 0.3 * smoothstep(0.3, 0.85, n1 + n2 * 0.4));
  gl_FragColor = vec4(col, alpha * 0.8);
}`;
const EMBER_VERT = /* glsl */`
attribute float aSize;
attribute float aSeed;
attribute float aLife;
uniform float uPointScale;
varying float vLife;
varying float vSeed;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPointScale / max(-mv.z, 1.0), 1.5, 22.0);
  vLife = aLife; vSeed = aSeed;
}`;
const EMBER_FRAG = /* glsl */`
precision highp float;
varying float vLife;
varying float vSeed;
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.0) discard;
  float glow = pow(max(1.0 - r, 0.0), 2.2) + smoothstep(0.28, 0.0, r) * 1.6;
  float tw = 0.65 + 0.35 * sin(vSeed * 50.0 + vLife * 40.0);
  vec3 col = mix(vec3(4.2, 2.0, 0.7), vec3(3.8, 0.95, 0.15), smoothstep(0.0, 0.45, vLife));
  col = mix(col, vec3(1.5, 0.2, 0.03), smoothstep(0.45, 1.0, vLife));
  float fade = (1.0 - smoothstep(0.6, 1.0, vLife)) * smoothstep(0.0, 0.05, vLife);
  gl_FragColor = vec4(col * glow * tw * fade, 1.0);
}`;

const JET_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const JET_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uPower;
uniform float uSeed;
float hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x), f.y); }
float fbm2(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<4;i++){ s+=a*noise2(p); p=p*2.03+vec2(13.1,7.7); a*=0.5; } return s; }
vec3 blackbody(float t){
  t = clamp(t, 0.0, 1.3);
  vec3 c = mix(vec3(0.38, 0.03, 0.004), vec3(1.25, 0.27, 0.03), smoothstep(0.0, 0.5, t));
  c = mix(c, vec3(2.25, 0.95, 0.21), smoothstep(0.45, 0.9, t));
  c = mix(c, vec3(2.9, 1.95, 0.78), smoothstep(0.9, 1.3, t));
  return c;
}
void main(){
  float t = uTime;
  float u = vUv.x, v = vUv.y; // v=0 at mouth, 1 far
  float across = v * 2.0 - 1.0;
  float width = mix(0.10, 0.60, pow(u, 0.55)); // flame envelope (normalized across coordinate u is across here)
  // vUv: x across 0..1, y along 0..1 (0 mouth, 1 end)
  float along = vUv.y;
  float ac = vUv.x * 2.0 - 1.0;
  float env = mix(0.10, 0.78, pow(along, 0.62));
  float n1 = fbm2(vec2(vUv.x * 3.2 + uSeed, along * 4.2 - t * 3.3));
  float n2 = fbm2(vec2(vUv.x * 8.0 - uSeed, along * 10.0 - t * 6.5) + 3.0);
  float turb = n1 * 0.65 + n2 * 0.35;
  float edge = smoothstep(env, env * 0.25, abs(ac) + (turb - 0.5) * 0.55 * along);
  float fadeEnd = 1.0 - smoothstep(0.55, 1.0, along + (turb - 0.5) * 0.25);
  float fadeStart = smoothstep(0.0, 0.05, along);
  float core = smoothstep(env * 0.65, 0.0, abs(ac) + (turb - 0.5) * 0.22) * (0.6 + 0.4 * n2);
  float shape = edge * fadeEnd * fadeStart;
  if (shape < 0.01) discard;
  float temp = (1.0 - along * 0.72) * (0.52 + 0.3 * core) + core * 0.2 + (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.12;
  vec3 col = blackbody(temp) * shape * (0.34 + 0.6 * core);
  gl_FragColor = vec4(col * uPower, shape * 0.55);
}`;

export class FireSystem {
  constructor(scene, { maxFlames = 340, maxSmoke = 100, maxEmbers = 340, seed = 7 } = {}) {
    this.scene = scene;
    this.active = false; this.strength = 0; this.flameAcc = 0; this.smokeAcc = 0; this.emberAcc = 0;
    this._pos = V(); this._dir = V(); this._vel = V(); this.pointScale = 700;
    this.max = { flames: maxFlames, smoke: maxSmoke, embers: maxEmbers };
    // --- flame particles ---
    this.flames = this._makePool(maxFlames, FIRE_POINT_VERT, FIRE_POINT_FRAG, THREE.AdditiveBlending, 11);
    this.smoke = this._makePool(maxSmoke, SMOKE_VERT, SMOKE_FRAG, THREE.NormalBlending, 10);
    this.embers = this._makePool(maxEmbers, EMBER_VERT, EMBER_FRAG, THREE.AdditiveBlending, 12);
    this.flameU = { uTime: U.uTime, uPointScale: { value: 700 } };
    this.smokeU = { uPointScale: { value: 700 }, uTime: U.uTime, uFireColor: U.uFireColor, uFireIntensity: U.uFireIntensity, uAmbientSky: U.uAmbientSky, uSunColor: U.uSunColor, uFlashColor: U.uFlashColor, uFlash: U.uFlash };
    this.emberU = { uPointScale: { value: 700 } };
    // --- jet ribbons ---
    this.jetGroup = new THREE.Group(); this.jetGroup.layers.set(4); scene.add(this.jetGroup);
    this.jetMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPower: { value: 1 }, uSeed: { value: 1 } },
      vertexShader: JET_VERT, fragmentShader: JET_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.jets = [];
    const jetLayers = 3;
    for (let i = 0; i < jetLayers; i++) {
      const geo = new THREE.PlaneGeometry(1, 1, 1, 10);
      // taper/bend shape: plane along local +Y? We'll map geometry: x across, y along 0..1 from mouth
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) { const py = p.getY(k) + 0.5; p.setY(k, py); }
      const m = new THREE.Mesh(geo, this.jetMat.clone()); m.material.uniforms.uTime = U.uTime;
      m.material.uniforms.uSeed.value = i * 3.7 + 0.4; m.material.uniforms.uPower.value = 1; m.material.uniforms.uTime = U.uTime;
      m.frustumCulled = false; m.layers.set(4); m.renderOrder = 11; m.visible = false; m.rotation.order = 'YXZ';
      this.jetGroup.add(m); this.jets.push(m);
    }
    this.jetTime = 0;
    this.lightFlicker = 0;
  }
  _makePool(max, vert, frag, blending, renderOrder) {
    const pos = new Float32Array(max * 3), aSize = new Float32Array(max), aSeed = new Float32Array(max), aLife = new Float32Array(max), aTemp = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    g.setAttribute('aLife', new THREE.BufferAttribute(aLife, 1)); g.setAttribute('aTemp', new THREE.BufferAttribute(aTemp, 1));
    return { geo: g, pos, aSize, aSeed, aLife, aTemp, count: 0, max, list: [] };
  }
  _makeMesh(pool, vert, frag, blending, renderOrder) { return null; }
  _ensureMeshes() {
    if (this._meshes) return;
    const mk = (pool, vert, frag, uniforms, blending, ro) => {
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending });
      const pts = new THREE.Points(pool.geo, mat); pts.frustumCulled = false; pts.layers.set(4); pts.renderOrder = ro; this.scene.add(pts);
      return { pts, mat };
    };
    this.flameM = mk(this.flames, FIRE_POINT_VERT, FIRE_POINT_FRAG, this.flameU, THREE.AdditiveBlending, 11);
    this.smokeM = mk(this.smoke, SMOKE_VERT, SMOKE_FRAG, this.smokeU, THREE.NormalBlending, 10);
    this.emberM = mk(this.embers, EMBER_VERT, EMBER_FRAG, this.emberU, THREE.AdditiveBlending, 12);
    this._meshes = true;
  }
  _spawn(pool, p, v, life, size, temp, seed, extra = {}) {
    if (pool.list.length >= pool.max) pool.list.shift();
    pool.list.push({ p: p.clone(), v: v.clone(), age: 0, life, size, temp, seed, ...extra });
  }
  update(dt, { firing, mouthPos, mouthDir, dragonVel, charge = 0 }) {
    this._ensureMeshes();
    const ps = this.pointScale;
    this.flameU.uPointScale.value = ps; this.smokeU.uPointScale.value = ps; this.emberU.uPointScale.value = ps;
    const rnd = Math.random;
    // smooth activation
    const target = firing ? 1 : 0;
    this.strength += (target - this.strength) * (1 - Math.exp(-(firing ? 12 : 6) * dt));
    if (this.strength < 0.01 && !firing) this.strength = 0;
    this.active = this.strength > 0.03;
    const dir = this._dir.copy(mouthDir).normalize();
    const mp = this._pos.copy(mouthPos);
    const dvel = this._vel.copy(dragonVel || _zero);
    // ---------- emission ----------
    if (firing && this.strength > 0.12) {
      const rate = 215 * this.strength;
      this.flameAcc += rate * dt; this.smokeAcc += 52 * dt; this.emberAcc += 185 * dt;
      const origin = mp.clone().addScaledVector(dir, 1.2);
      while (this.flameAcc >= 1) {
        this.flameAcc -= 1;
        const v = dir.clone().multiplyScalar(115 + rnd() * 85);
        v.addScaledVector(dvel, 0.6);
        v.x += (rnd() - 0.5) * 22; v.y += (rnd() - 0.5) * 18 + 2.5; v.z += (rnd() - 0.5) * 22;
        const p = origin.clone().addScaledVector(dir, rnd() * 3.5);
        p.x += (rnd() - 0.5) * 1.1; p.y += (rnd() - 0.5) * 1.1; p.z += (rnd() - 0.5) * 1.1;
        this._spawn(this.flames, p, v, 0.55 + rnd() * 0.52, 2.5 + rnd() * 4.4, 0.74 + rnd() * 0.4, rnd(), { drag: 0.82 + rnd() * 0.46, rise: 3.5 + rnd() * 4.0, swirl: 2.4 + rnd() * 4.4 });
      }
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        const v = dir.clone().multiplyScalar(44 + rnd() * 28).addScaledVector(dvel, 0.42);
        v.x += (rnd() - 0.5) * 12; v.y += 4 + rnd() * 7; v.z += (rnd() - 0.5) * 12;
        const p = origin.clone().addScaledVector(dir, 18 + rnd() * 34);
        p.x += (rnd() - 0.5) * 4; p.y += (rnd() - 0.5) * 3; p.z += (rnd() - 0.5) * 4;
        this._spawn(this.smoke, p, v, 1.3 + rnd() * 1.2, 5.5 + rnd() * 6, 0.6 + rnd() * 0.36, rnd(), { drag: 1.0, rise: 7.0 + rnd() * 4.0, grow: 13 + rnd() * 13, swirl: rnd() * 4.5 + 2.0 });
      }
      while (this.emberAcc >= 1) {
        this.emberAcc -= 1;
        const v = dir.clone().multiplyScalar(95 + rnd() * 125).addScaledVector(dvel, 0.55);
        v.x += (rnd() - 0.5) * 38; v.y += (rnd() - 0.5) * 28 + 5; v.z += (rnd() - 0.5) * 38;
        const p = origin.clone().addScaledVector(dir, rnd() * 5);
        this._spawn(this.embers, p, v, 1.0 + rnd() * 1.4, 0.5 + rnd() * 0.65, 1.0, rnd(), { drag: 0.42 + rnd() * 0.4, rise: 1.5 + rnd() * 4.5, swirl: 3.0 + rnd() * 6.5, grav: 5.5 });
      }
    }
    // ---------- simulate ----------
    const simulate = (pool, isLeaf, isSmoke) => {
      const list = pool.list;
      let w = 0;
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        q.age += dt;
        if (q.age >= q.life) continue;
        const lf = q.age / q.life;
        const sw = q.swirl || 3;
        // drag, turbulence, buoyancy
        const k = Math.exp(-(q.drag || 1) * dt);
        q.v.x *= k; q.v.z *= k; q.v.y = q.v.y * k + (q.rise || 4) * dt * (isSmoke ? 1.0 : 0.7);
        q.v.x += Math.sin(q.p.y * 0.16 + q.seed * 30 + q.age * sw) * 18 * dt;
        q.v.z += Math.cos(q.p.x * 0.14 + q.seed * 21 + q.age * sw * 0.8) * 18 * dt;
        q.v.y += Math.sin(q.p.x * 0.1 + q.age * sw * 0.6 + q.seed * 9) * 8 * dt - (q.grav || 0) * dt;
        q.p.addScaledVector(q.v, dt);
        list[w++] = q;
      }
      list.length = w;
      pool.count = w;
      for (let i = 0; i < w; i++) {
        const q = list[i]; const lf = q.age / q.life;
        pool.pos[i * 3] = q.p.x; pool.pos[i * 3 + 1] = q.p.y; pool.pos[i * 3 + 2] = q.p.z;
        pool.aSeed[i] = q.seed; pool.aLife[i] = lf; pool.aTemp[i] = q.temp;
        let sz = q.size;
        if (isSmoke) sz = q.size + q.grow * Math.pow(lf, 0.7);
        else if (!isLeaf) sz = q.size * (0.68 + lf * 1.5);
        pool.aSize[i] = sz;
      }
      pool.geo.setDrawRange(0, w);
      for (const key of ['position', 'aSize', 'aSeed', 'aLife', 'aTemp']) pool.geo.attributes[key].needsUpdate = true;
    };
    simulate(this.flames, false, false);
    simulate(this.smoke, false, true);
    simulate(this.embers, true, false);
    // ---------- jet ribbons ----------
    this.jetTime += dt;
    const power = this.strength;
    for (let i = 0; i < this.jets.length; i++) {
      const m = this.jets[i];
      m.visible = power > 0.05;
      if (!m.visible) continue;
      const len = (46 + i * 15) * (0.58 + 0.42 * power);
      const wid = (5.6 + i * 2.6) * (0.72 + 0.3 * power);
      // orient mesh local +Y along emission direction with camera-facing roll
      const camPos = _camPosRef || ( _camPosRef = V() );
      camPos.copy(U.uCamPos.value);
      const mid = _jm.copy(mp).addScaledVector(dir, len * 0.5);
      const toCam = _jc.copy(camPos).sub(mid).normalize();
      const side = _js.crossVectors(dir, toCam).normalize();
      const up = _ju.crossVectors(side, dir).normalize();
      const roll = (i - 1) * 0.55 + Math.sin(this.jetTime * 6 + i) * 0.12;
      const s2 = side.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
      const u2 = new THREE.Vector3().crossVectors(s2, dir).normalize();
      // orient mesh: local X across the flame, local Y along the jet, local Z = X × Y
      const zAxis = new THREE.Vector3().crossVectors(s2, dir).normalize();
      const basis = new THREE.Matrix4().makeBasis(s2, dir, zAxis);
      m.matrixAutoUpdate = true;
      m.position.set(mp.x + dir.x * 0.8, mp.y + dir.y * 0.8, mp.z + dir.z * 0.8);
      m.quaternion.setFromRotationMatrix(basis);
      m.scale.set(wid, len, 1.0);
      m.material.uniforms.uPower.value = power * (i === 1 ? 0.42 : 0.26);
      m.material.uniforms.uSeed.value = i * 3.7 + 0.4 + Math.floor(this.jetTime * 14) * 0.13;
    }
    // ---------- dynamic lighting ----------
    this.lightFlicker = 0.8 + 0.2 * Math.sin(U.uTime.value * 31.0) * Math.sin(U.uTime.value * 17.0 + 1.3);
    U.uFirePos.value.copy(mp).addScaledVector(dir, 12 + 24 * this.strength);
    const glowI = charge * 1.2 + this.strength * 5.2 * this.lightFlicker;
    U.uFireIntensity.value = glowI;
  }
}
const _zero = V(0, 0, 0);
let _camPosRef = null;
const _jm = V(), _jc = V(), _js = V(), _ju = V();
