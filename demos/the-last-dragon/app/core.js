import * as THREE from './three.module.js';
export { THREE };

/* ------------------------------------------------------------------ */
/*  Math helpers                                                       */
/* ------------------------------------------------------------------ */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = (v) => clamp(v, 0, 1);
export const smoothstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;
export const fract = (x) => x - Math.floor(x);
export const rad = (d) => (d * Math.PI) / 180;

export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function dampAngle(a, b, lambda, dt) { return a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt)); }

/* deterministic RNG */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* hash helpers */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function hash3(x, y, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2246822519) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* value noise 2D, optional tile period */
export function vnoise2(x, y, seed = 0, period = 0) {
  let ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  let ix1 = ix + 1, iy1 = iy + 1;
  if (period) { ix = ((ix % period) + period) % period; iy = ((iy % period) + period) % period; ix1 = (ix + 1) % period; iy1 = (iy + 1) % period; }
  const a = hash2(ix, iy, seed), b = hash2(ix1, iy, seed), c = hash2(ix, iy1, seed), d = hash2(ix1, iy1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm2(x, y, oct = 4, seed = 0, lac = 2.02, gain = 0.5) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise2(x, y, seed + i * 17); n += a; x *= lac; y *= lac; a *= gain; }
  return s / n;
}
export function ridged2(x, y, oct = 4, seed = 0) {
  let a = 0.5, s = 0, n = 0, prev = 1;
  for (let i = 0; i < oct; i++) {
    let v = vnoise2(x, y, seed + i * 23); v = 1 - Math.abs(v * 2 - 1); v *= v;
    s += a * v * prev; n += a; prev = v; x *= 2.03; y *= 2.03; a *= 0.5;
  }
  return s / n;
}
export function vnoise3(x, y, z, seed = 0, period = 0) {
  let ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let ix1, iy1, iz1;
  if (period) {
    const P = period;
    ix = ((ix % P) + P) % P; iy = ((iy % P) + P) % P; iz = ((iz % P) + P) % P;
    ix1 = (ix + 1) % P; iy1 = (iy + 1) % P; iz1 = (iz + 1) % P;
  } else { ix1 = ix + 1; iy1 = iy + 1; iz1 = iz + 1; }
  const h = (a, b, c) => hash3(a, b, c, seed);
  const x00 = lerp(h(ix, iy, iz), h(ix1, iy, iz), ux);
  const x10 = lerp(h(ix, iy1, iz), h(ix1, iy1, iz), ux);
  const x01 = lerp(h(ix, iy, iz1), h(ix1, iy, iz1), ux);
  const x11 = lerp(h(ix, iy1, iz1), h(ix1, iy1, iz1), ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
}
export function fbm3(x, y, z, oct = 4, seed = 0) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise3(x, y, z, seed + i * 19); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s / n;
}

/* colour helper: sRGB hex -> linear rgb triple */
const _c = new THREE.Color();
export function srgb(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }
export function scaleRGB(c, s) { return [c[0] * s, c[1] * s, c[2] * s]; }
export function mixRGB(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

/* ------------------------------------------------------------------ */
/*  Global shared uniforms                                             */
/* ------------------------------------------------------------------ */
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C3 = (r = 0, g = 0, b = 0) => new THREE.Color(r, g, b);

export const U = {
  uTime: { value: 0 },
  uCamPos: { value: V3() },
  uSceneRes: { value: new THREE.Vector2(1280, 720) },
  uAspect: { value: 16 / 9 },
  uSunDir: { value: V3(-0.45, 0.23, -0.86).normalize() },
  uSunColor: { value: C3(3.4, 2.1, 1.05) },
  uSunDiskColor: { value: C3(8, 6, 3.5) },
  uSkyZenith: { value: C3(0.03, 0.11, 0.28) },
  uSkyHorizon: { value: C3(0.9, 0.5, 0.28) },
  uSkyGround: { value: C3(0.28, 0.22, 0.22) },
  uAmbientSky: { value: C3(0.3, 0.4, 0.6) },
  uAmbientGround: { value: C3(0.27, 0.2, 0.15) },
  uFogColor: { value: C3(0.62, 0.42, 0.32) },
  uFogSunColor: { value: C3(1.2, 0.75, 0.4) },
  uFogDensity: { value: 0.00042 },
  uFogFalloff: { value: 0.0009 },
  uFogBase: { value: 0 },
  uFlash: { value: 0 },
  uFlashColor: { value: C3(0.65, 0.8, 1.0) },
  uFlashDir: { value: V3(0.3, 0.6, -0.7).normalize() },
  uFlashPos: { value: V3(1200, 500, -1800) },
  uFirePos: { value: V3(0, 0, 0) },
  uFireColor: { value: C3(1.0, 0.45, 0.12) },
  uFireIntensity: { value: 0 },
  uWetness: { value: 0 },
  uNight: { value: 0 },
  uWindStrength: { value: 0.5 },
  uWindDir: { value: new THREE.Vector2(0.85, 0.52) },
  uDragonPos: { value: V3(0, 300, 0) },
  uWingGust: { value: 0 },
  uShadowMat0: { value: new THREE.Matrix4() },
  uShadowMat1: { value: new THREE.Matrix4() },
  uShadowMat2: { value: new THREE.Matrix4() },
  uShadow0: { value: null },
  uShadow1: { value: null },
  uShadow2: { value: null },
  uShadowTexel: { value: new THREE.Vector3(1 / 2048, 1 / 2048, 1 / 2048) },
  uShadowBias: { value: new THREE.Vector3(0.0011, 0.0016, 0.0024) },
  uShadowSplits: { value: new THREE.Vector3(62, 270, 1350) },
  uShadowReady: { value: 0 },
  // cloud / sky parameters (shared with sky + post)
  uCloudCover: { value: 0.5 },
  uCloudLowCover: { value: 0.78 },
  uCloudDensity: { value: 1.0 },
  uCloudBase: { value: 640 },
  uCloudTop: { value: 1240 },
  uCloudLowBase: { value: -70 },
  uCloudLowTop: { value: 36 },
  uCloudWind: { value: new THREE.Vector2(0.0036, 0.0014) },
  uCloudSpeed: { value: 1.0 },
  uStorm: { value: 0.0 },
  uStarAmount: { value: 0.0 },
  uMoonAmount: { value: 0.0 },
  uAurora: { value: 0.0 },
  uDayAmount: { value: 1.0 },
  uSkyExposure: { value: 1.0 },
  uCloudLight: { value: C3(1.0, 0.7, 0.46) },
  uCloudShade: { value: C3(0.2, 0.27, 0.4) },
  // post
  uExposure: { value: 1.0 },
  uBloom: { value: 0.55 },
  uGodRay: { value: 0.55 },
  uSaturation: { value: 1.08 },
  uVignette: { value: 0.34 },
  uGrain: { value: 0.028 },
  uChroma: { value: 0.5 },
  uDOFStrength: { value: 0.45 },
  uFocusDist: { value: 50 },
  uLift: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
  uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
};

export function attachU(extra = {}) { return { ...U, ...extra }; }

/* ------------------------------------------------------------------ */
/*  Environment / time-of-day presets                                  */
/* ------------------------------------------------------------------ */
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const WEATHER_ORDER = ['golden', 'storm', 'moonlit'];
export const WEATHER_LABEL = { golden: 'Golden Hour', storm: 'Thunderstorm', moonlit: 'Moonlit' };

export const PRESETS = {
  golden: {
    sunDir: norm([0.63, 0.30, -0.51]),
    sunColor: [3.24, 2.1, 1.27],
    sunDiskColor: [11.0, 6.9, 3.6],
    skyZenith: [0.023, 0.071, 0.185],
    skyHorizon: [0.305, 0.24, 0.285],
    skyGround: [0.075, 0.07, 0.085],
    ambientSky: scaleRGB(srgb('#819bc0'), 0.56),
    ambientGround: scaleRGB(srgb('#7a5944'), 0.5),
    fogColor: [0.215, 0.235, 0.325],
    fogSunColor: [1.0, 0.58, 0.33],
    fogDensity: 0.000235, fogFalloff: 0.00088, fogBase: 0,
    cloudCover: 0.6, cloudLowCover: 0.9, cloudDensity: 1.0,
    cloudBase: 535, cloudTop: 1280, cloudLowBase: -185, cloudLowTop: 238,
    cloudWind: [0.0042, 0.0015], cloudSpeed: 1.0,
    storm: 0.0, star: 0.0, moon: 0.0, aurora: 0.0, day: 1.0,
    wetness: 0.0, night: 0.0, wind: 0.45,
    exposure: 0.94, bloom: 0.16, godray: 0.58, saturation: 1.02, vignette: 0.32,
    chroma: 0.22, dof: 0.14, grain: 0.018,
    tint: [1.012, 1.0, 0.988], lift: [0.0, 0.0, 0.001],
    skyExposure: 1.0, cloudLight: [0.115, 0.145, 0.235], cloudShade: [0.014, 0.025, 0.064],
    rain: 0.0,
  },
  storm: {
    sunDir: norm([0.32, 0.42, -0.62]),
    sunColor: scaleRGB([0.68, 0.78, 0.92], 0.82),
    sunDiskColor: [0, 0, 0],
    skyZenith: [0.03, 0.041, 0.056],
    skyHorizon: [0.115, 0.135, 0.16],
    skyGround: [0.058, 0.07, 0.088],
    ambientSky: scaleRGB(srgb('#8198b3'), 0.8),
    ambientGround: scaleRGB(srgb('#4b5a69'), 0.6),
    fogColor: [0.155, 0.177, 0.205],
    fogSunColor: [0.24, 0.265, 0.3],
    fogDensity: 0.0005, fogFalloff: 0.00072, fogBase: 0,
    cloudCover: 0.9, cloudLowCover: 0.96, cloudDensity: 1.32,
    cloudBase: 500, cloudTop: 1220, cloudLowBase: -150, cloudLowTop: 190,
    cloudWind: [0.0085, 0.0032], cloudSpeed: 2.1,
    storm: 1.0, star: 0.0, moon: 0.0, aurora: 0.0, day: 0.55,
    wetness: 1.0, night: 0.1, wind: 1.15,
    exposure: 1.26, bloom: 0.22, godray: 0.08, saturation: 0.9, vignette: 0.38,
    chroma: 0.25, dof: 0.15, grain: 0.02,
    tint: [0.98, 1.0, 1.03], lift: [0.0, 0.002, 0.005],
    skyExposure: 1.0, cloudLight: [0.21, 0.242, 0.292], cloudShade: [0.03, 0.038, 0.052],
    rain: 1.0,
  },
  moonlit: {
    sunDir: norm([0.42, 0.46, -0.78]),
    sunColor: scaleRGB([0.52, 0.68, 1.0], 1.1),
    sunDiskColor: scaleRGB([0.84, 0.9, 1.0], 4.0),
    skyZenith: [0.006, 0.014, 0.044],
    skyHorizon: [0.043, 0.072, 0.148],
    skyGround: [0.02, 0.03, 0.055],
    ambientSky: scaleRGB(srgb('#46639f'), 0.56),
    ambientGround: scaleRGB(srgb('#17223a'), 0.5),
    fogColor: [0.02, 0.033, 0.068],
    fogSunColor: [0.13, 0.185, 0.36],
    fogDensity: 0.00042, fogFalloff: 0.0008, fogBase: 0,
    cloudCover: 0.42, cloudLowCover: 0.76, cloudDensity: 0.85,
    cloudBase: 560, cloudTop: 1280, cloudLowBase: -150, cloudLowTop: 180,
    cloudWind: [0.003, 0.0012], cloudSpeed: 0.65,
    storm: 0.0, star: 1.0, moon: 1.0, aurora: 0.72, day: 0.0,
    wetness: 0.22, night: 1.0, wind: 0.32,
    exposure: 1.42, bloom: 0.26, godray: 0.22, saturation: 0.98, vignette: 0.4,
    chroma: 0.25, dof: 0.16, grain: 0.02,
    tint: [0.94, 0.985, 1.06], lift: [0.0, 0.001, 0.005],
    skyExposure: 1.0, cloudLight: [0.085, 0.122, 0.23], cloudShade: [0.007, 0.012, 0.03],
    rain: 0.0,
  },
};

function clonePreset(p) {
  const o = {};
  for (const k in p) o[k] = Array.isArray(p[k]) ? p[k].slice() : p[k];
  return o;
}

export class Mood {
  constructor() {
    this.mode = 'golden';
    this.cur = clonePreset(PRESETS.golden);
    this.from = clonePreset(PRESETS.golden);
    this.to = PRESETS.golden;
    this.t = 1;
    this.duration = 4.6;
    this.rain = 0;
  }
  setMode(name, instant = false) {
    if (!PRESETS[name]) return;
    this.mode = name;
    if (instant) { this.cur = clonePreset(PRESETS[name]); this.from = clonePreset(PRESETS[name]); this.t = 1; }
    else { this.from = clonePreset(this.cur); this.to = PRESETS[name]; this.t = 0; }
  }
  update(dt) {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const k = this.t * this.t * (3 - 2 * this.t);
      for (const key in this.to) {
        const a = this.from[key], b = this.to[key];
        if (Array.isArray(a)) {
          const out = this.cur[key];
          for (let i = 0; i < a.length; i++) out[i] = lerp(a[i], b[i], k);
        } else this.cur[key] = lerp(a, b, k);
      }
    }
    this.apply();
  }
  apply() {
    const c = this.cur;
    const s = c.sunDir; const l = Math.hypot(s[0], s[1], s[2]) || 1;
    U.uSunDir.value.set(s[0] / l, s[1] / l, s[2] / l);
    const setC = (u, a, mul = 1) => u.value.setRGB(a[0] * mul, a[1] * mul, a[2] * mul);
    setC(U.uSunColor, c.sunColor); setC(U.uSunDiskColor, c.sunDiskColor);
    setC(U.uSkyZenith, c.skyZenith); setC(U.uSkyHorizon, c.skyHorizon); setC(U.uSkyGround, c.skyGround);
    setC(U.uAmbientSky, c.ambientSky); setC(U.uAmbientGround, c.ambientGround);
    setC(U.uFogColor, c.fogColor); setC(U.uFogSunColor, c.fogSunColor);
    U.uFogDensity.value = c.fogDensity; U.uFogFalloff.value = c.fogFalloff; U.uFogBase.value = c.fogBase;
    U.uCloudCover.value = c.cloudCover; U.uCloudLowCover.value = c.cloudLowCover; U.uCloudDensity.value = c.cloudDensity;
    U.uCloudBase.value = c.cloudBase; U.uCloudTop.value = c.cloudTop; U.uCloudLowBase.value = c.cloudLowBase; U.uCloudLowTop.value = c.cloudLowTop;
    U.uCloudWind.value.set(c.cloudWind[0], c.cloudWind[1]); U.uCloudSpeed.value = c.cloudSpeed;
    U.uStorm.value = c.storm; U.uStarAmount.value = c.star; U.uMoonAmount.value = c.moon; U.uAurora.value = c.aurora;
    U.uDayAmount.value = c.day; U.uWetness.value = c.wetness; U.uNight.value = c.night; U.uWindStrength.value = c.wind;
    U.uExposure.value = c.exposure; U.uBloom.value = c.bloom; U.uGodRay.value = c.godray; U.uSaturation.value = c.saturation;
    U.uVignette.value = c.vignette; U.uChroma.value = c.chroma; U.uDOFStrength.value = c.dof; U.uGrain.value = c.grain;
    U.uTint.value.set(c.tint[0], c.tint[1], c.tint[2]); U.uLift.value.set(c.lift[0], c.lift[1], c.lift[2]);
    U.uSkyExposure.value = c.skyExposure;
    U.uCloudLight.value.set(c.cloudLight[0], c.cloudLight[1], c.cloudLight[2]);
    U.uCloudShade.value.set(c.cloudShade[0], c.cloudShade[1], c.cloudShade[2]);
    this.rain = c.rain;
  }
}

/* ------------------------------------------------------------------ */
/*  Common GLSL                                                        */
/* ------------------------------------------------------------------ */
export const COMMON_UNIFORMS_GLSL = /* glsl */`
uniform float uTime;
uniform vec3 uCamPos;
uniform vec2 uSceneRes;
uniform float uAspect;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSunDiskColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyGround;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform float uFogBase;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform vec3 uFlashDir;
uniform vec3 uFlashPos;
uniform vec3 uFirePos;
uniform vec3 uFireColor;
uniform float uFireIntensity;
uniform float uWetness;
uniform float uNight;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uShadowReady;
uniform vec3 uShadowSplits;
uniform mat4 uShadowMat0;
uniform mat4 uShadowMat1;
uniform mat4 uShadowMat2;
uniform sampler2D uShadow0;
uniform sampler2D uShadow1;
uniform sampler2D uShadow2;
uniform vec3 uShadowTexel;
uniform vec3 uShadowBias;
`;

export const COMMON_GLSL = /* glsl */`
${COMMON_UNIFORMS_GLSL}
const float PI = 3.14159265359;
float dq_hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float dq_hash13(vec3 p){ p = fract(p*vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec2 dq_hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float dq_noise2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(dq_hash12(i), dq_hash12(i+vec2(1,0)), f.x), mix(dq_hash12(i+vec2(0,1)), dq_hash12(i+vec2(1,1)), f.x), f.y);
}
float dq_noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float n000 = dq_hash13(i), n100 = dq_hash13(i+vec3(1,0,0)), n010 = dq_hash13(i+vec3(0,1,0)), n110 = dq_hash13(i+vec3(1,1,0));
  float n001 = dq_hash13(i+vec3(0,0,1)), n101 = dq_hash13(i+vec3(1,0,1)), n011 = dq_hash13(i+vec3(0,1,1)), n111 = dq_hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y), mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}
float dq_fbm2(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*dq_noise2(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return s; }
float dq_fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*dq_noise3(p); p=p*2.02+vec3(11.3,7.7,5.1); a*=0.5; } return s; }

vec3 dq_ambient(vec3 N){ return mix(uAmbientGround, uAmbientSky, clamp(N.y*0.5+0.5, 0.0, 1.0)); }
vec3 dq_fogColor(vec3 dir){ float sd = clamp(dot(dir, uSunDir), 0.0, 1.0); return mix(uFogColor, uFogSunColor, pow(sd, 4.0)); }

float dq_shadowTap(sampler2D smap, mat4 m, vec3 wp, vec3 N, float nb, float bias, float texel){
  vec4 sp = m * vec4(wp + N*nb, 1.0);
  vec3 p = sp.xyz*0.5+0.5;
  if (p.x<0.003 || p.x>0.997 || p.y<0.003 || p.y>0.997 || p.z>1.0 || p.z<0.0) return 1.0;
  float sum = 0.0;
  float ref = p.z - bias;
  for (int x=-1; x<=1; x++) for (int y=-1; y<=1; y++) {
    float d = texture(smap, p.xy + vec2(float(x), float(y))*texel).r;
    sum += step(ref, d);
  }
  return sum/9.0;
}
float dq_getShadow(vec3 wp, vec3 N){
  if (uShadowReady < 0.5) return 1.0;
  float d = distance(wp, uCamPos);
  float ndl = clamp(dot(N, uSunDir)*0.6+0.4, 0.0, 1.0);
  if (d < uShadowSplits.x) return dq_shadowTap(uShadow0, uShadowMat0, wp, N, 0.03, uShadowBias.x * (1.6 - ndl), uShadowTexel.x);
  if (d < uShadowSplits.y) return dq_shadowTap(uShadow1, uShadowMat1, wp, N, 0.14, uShadowBias.y * (1.6 - ndl), uShadowTexel.y);
  if (d < uShadowSplits.z) return dq_shadowTap(uShadow2, uShadowMat2, wp, N, 0.62, uShadowBias.z * (1.6 - ndl), uShadowTexel.z);
  return 1.0;
}

vec3 dq_applyFog(vec3 color, vec3 wp){
  vec3 v = wp - uCamPos; float dist = length(v); vec3 dir = v / max(dist, 1e-4);
  float h = max(wp.y - uFogBase, 0.0);
  float dens = uFogDensity * exp(-h * uFogFalloff);
  float f = 1.0 - exp(-dist * dens);
  f = clamp(f, 0.0, 0.965);
  vec3 fc = dq_fogColor(dir) + uFlashColor * uFlash * 0.42;
  return mix(color, fc, f);
}

vec3 dq_fireLight(vec3 wp, vec3 N){
  vec3 d = uFirePos - wp;
  float d2 = dot(d, d);
  float att = uFireIntensity / (1.0 + d2*0.006 + d2*d2*0.000035);
  return uFireColor * att * (max(dot(N, normalize(d)), 0.0) + 0.12);
}
vec3 dq_flashLight(vec3 N){
  return uFlashColor * uFlash * (0.22 + 0.78 * max(dot(N, uFlashDir), 0.0));
}
float dq_fresnel(float ndv, float power){ return pow(clamp(1.0 - ndv, 0.0, 1.0), power); }
vec3 dq_fresnelSchlick(float f0, float ndv){ float f = pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); return vec3(f0) + (1.0 - f0) * f; }
`;

/* linearise perspective depth from depth texture */
export const LINEAR_DEPTH_GLSL = /* glsl */`
float dq_linearDepth(float d, float near, float far){
  float z = d * 2.0 - 1.0;
  return (2.0 * near * far) / (far + near - z * (far - near));
}
`;

/* shared helpers for GPU-side small noise texture etc. */
export function makeDataTexture2D(size, fn, { repeat = true, srgb: isSRGB = false } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = fn(x / size, y / size, x, y);
    const i = (y * size + x) * 4;
    data[i] = Math.round(sat(c[0]) * 255); data[i + 1] = Math.round(sat(c[1]) * 255);
    data[i + 2] = Math.round(sat(c[2]) * 255); data[i + 3] = Math.round(sat(c[3] ?? 1) * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function disposeDeep(obj) {
  obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
}
