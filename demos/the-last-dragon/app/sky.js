import { THREE, U, COMMON_GLSL, hash3, sat, clamp, lerp, smoothstep } from './core.js';

/* ------------------------------------------------------------------ */
/*  Tileable 3D cloud noise (64^3 RGBA, generated procedurally)        */
/* ------------------------------------------------------------------ */
function tileNoise3(x, y, z, period, seed) {
  let ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const P = period;
  const w = (a) => ((a % P) + P) % P;
  const x0 = w(ix), y0 = w(iy), z0 = w(iz), x1 = w(ix + 1), y1 = w(iy + 1), z1 = w(iz + 1);
  const h = (a, b, c) => hash3(a, b, c, seed);
  const n000 = h(x0, y0, z0), n100 = h(x1, y0, z0), n010 = h(x0, y1, z0), n110 = h(x1, y1, z0);
  const n001 = h(x0, y0, z1), n101 = h(x1, y0, z1), n011 = h(x0, y1, z1), n111 = h(x1, y1, z1);
  return lerp(lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy), lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy), uz);
}
function tileFbm3(x, y, z, period, oct = 4, seed = 0, gain = 0.5) {
  let a = 0.5, s = 0, n = 0, p = period;
  for (let i = 0; i < oct; i++) { s += a * tileNoise3(x * p, y * p, z * p, p, seed + i * 31); n += a; a *= gain; p *= 2; }
  return s / n;
}
function tileWorley3(x, y, z, period, seed) {
  const px = x * period, py = y * period, pz = z * period;
  const cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
  let minD = 10;
  const w = (a) => ((a % period) + period) % period;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const nx = cx + dx, ny = cy + dy, nz = cz + dz;
    const wx = w(nx), wy = w(ny), wz = w(nz);
    const jx = nx + 0.15 + 0.7 * hash3(wx, wy, wz, seed);
    const jy = ny + 0.15 + 0.7 * hash3(wx, wy, wz, seed + 7);
    const jz = nz + 0.15 + 0.7 * hash3(wx, wy, wz, seed + 13);
    const ddx = jx - px, ddy = jy - py, ddz = jz - pz;
    const d = ddx * ddx + ddy * ddy + ddz * ddz;
    if (d < minD) minD = d;
  }
  return Math.min(1, Math.sqrt(minD));
}

export function createCloudTexture(renderer, size = 64) {
  const data = new Uint8Array(size * size * size * 4);
  const inv = 1 / size;
  let idx = 0;
  for (let k = 0; k < size; k++) {
    const w = (k + 0.5) * inv;
    for (let j = 0; j < size; j++) {
      const v = (j + 0.5) * inv;
      for (let i = 0; i < size; i++) {
        const u = (i + 0.5) * inv;
        // R: billowy perlin-worley cloud shape
        const f = tileFbm3(u, v, w, 3, 4, 11, 0.52);
        const cell = 1 - tileWorley3(u, v, w, 4, 23);
        const cell2 = 1 - tileWorley3(u, v, w, 7, 41);
        let base = 0.58 * f + 0.30 * Math.pow(cell, 1.2) + 0.12 * Math.pow(cell2, 1.5);
        base = smoothstep(0.30, 0.82, base + 0.05);
        // G: medium detail
        const g = tileFbm3(u, v, w, 8, 3, 57, 0.55);
        // B: high-frequency billow detail (inverted worley)
        const b = 1 - tileWorley3(u, v, w, 9, 73);
        // A: extra high fbm
        const a = tileFbm3(u, v, w, 14, 2, 91, 0.5);
        data[idx++] = Math.round(sat(base) * 255);
        data[idx++] = Math.round(sat(clamp((g - 0.18) / 0.64, 0, 1)) * 255);
        data[idx++] = Math.round(sat(clamp((b - 0.08) / 0.8, 0, 1)) * 255);
        data[idx++] = Math.round(sat(clamp((a - 0.15) / 0.7, 0, 1)) * 255);
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Sky shader — analytic atmosphere + ray-marched volumetric clouds   */
/* ------------------------------------------------------------------ */
const SKY_VERT = /* glsl */`
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
${COMMON_GLSL}
uniform sampler3D uCloudTex;
uniform vec3 uCloudLight;
uniform vec3 uCloudShade;
uniform float uCloudCover;
uniform float uCloudLowCover;
uniform float uCloudDensity;
uniform float uCloudBase;
uniform float uCloudTop;
uniform float uCloudLowBase;
uniform float uCloudLowTop;
uniform vec2 uCloudWind;
uniform float uCloudSpeed;
uniform float uCloudQuality;
uniform float uStorm;
uniform float uStarAmount;
uniform float uMoonAmount;
uniform float uAurora;
uniform float uDayAmount;
uniform float uSkyExposure;
uniform vec3 uSkyCamPos;
uniform vec3 uSkyRight;
uniform vec3 uSkyUp;
uniform vec3 uSkyFwd;
uniform float uSkyTanHalf;
uniform float uSkyAspect;

float hg(float mu, float g){
  float g2 = g*g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0*g*mu, 1e-4), 1.5));
}

/* stars, milky way, aurora */
vec3 nightSky(vec3 dir){
  vec3 col = vec3(0.0);
  float up = smoothstep(-0.02, 0.28, dir.y);
  // two layers of tiny stars
  for (int l = 0; l < 2; l++) {
    float sc = (l == 0) ? 118.0 : 214.0;
    vec3 p = dir * sc;
    vec3 c = floor(p), f = fract(p);
    float h = dq_hash13(c + float(l)*31.7);
    vec3 jit = vec3(dq_hash13(c+1.3), dq_hash13(c+5.7), dq_hash13(c+9.1));
    float d = length(f - 0.5 - (jit - 0.5)*0.55);
    float star = smoothstep(0.9940, 0.9996, h);
    float core = smoothstep(0.11 + 0.05*h, 0.0, d);
    float tw = 0.72 + 0.28 * sin(uTime * (1.2 + h*7.0) + h*80.0);
    vec3 sc3 = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.86, 0.68), fract(h*17.3));
    col += sc3 * star * core * tw * (l == 0 ? 2.6 : 1.6) * up;
  }
  // milky way band
  vec3 bandN = normalize(vec3(0.52, 0.38, 0.76));
  float band = exp(-pow(dot(dir, bandN), 2.0) * 26.0);
  float dust = dq_fbm2(vec2(atan(dir.z, dir.x) * 3.0, dir.y * 9.0) + 4.0);
  float dust2 = dq_fbm2(vec2(atan(dir.z, dir.x) * 9.0, dir.y * 23.0) + 11.0);
  float mw = band * (0.35 + 0.65*dust) * (0.55 + 0.45*dust2);
  col += vec3(0.46, 0.56, 0.95) * mw * 0.42 * up;
  col += vec3(0.85, 0.72, 0.95) * pow(mw, 2.0) * 0.25 * up;

  // aurora curtains
  if (uAurora > 0.001 && dir.y > 0.02) {
    vec3 ac = vec3(0.0);
    for (int b = 0; b < 3; b++) {
      float fb = float(b);
      float px = (dir.x / (dir.y + 0.24)) * 1.75 + fb * 1.3 - 1.6;
      float py = (dir.z / (dir.y + 0.24)) * 1.1 + fb * 0.67 + 1.2;
      float wave = py * 0.9 + sin(px * 1.6 + uTime * 0.09 + fb*1.7) * 0.55 + dq_fbm2(vec2(py*1.5 + fb*3.0, uTime*0.035)) * 1.1;
      float ribbon = exp(-pow((wave - 1.25) * 2.5, 2.0));
      float rays = 0.42 + 0.58 * sin(px * 27.0 + fb * 2.1 + dq_fbm2(vec2(py*7.0, uTime*0.08))*5.0 + uTime*0.22);
      rays = smoothstep(0.15, 0.95, rays);
      float vfade = smoothstep(0.02, 0.2, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
      vec3 tint = mix(vec3(0.12, 0.95, 0.62), vec3(0.3, 0.32, 0.98), smoothstep(0.1, 0.62, dir.y));
      tint = mix(tint, vec3(0.65, 0.35, 0.95), smoothstep(0.45, 0.85, dir.y + (fb-1.0)*0.12));
      ac += tint * ribbon * (0.35 + rays) * vfade * (0.55 - 0.08*fb);
    }
    col += ac * uAurora * 0.72;
  }
  return col * uStarAmount;
}

/* --- cloud density & light ---------------------------------------- */
float cloudBaseShape(vec3 p, float h, float cover, float scale, float detailFreq, bool lowLayer){
  float t = uTime * uCloudSpeed;
  vec3 q = p * scale;
  q.xz += uCloudWind * t * 1.4;
  q.xz *= vec2(0.86, 1.12);
  float macro = texture(uCloudTex, q * 0.10 + vec3(0.31, 0.11, 0.53)).r;
  float macro2 = texture(uCloudTex, q * 0.235 + vec3(0.73, 0.21, 0.17)).r;
  float shape = texture(uCloudTex, q).r;
  float cov = clamp(cover * (lowLayer ? (0.72 + 0.5 * macro) : (0.34 + 1.28 * macro + (macro2 - 0.5) * 0.34)), 0.0, 1.0);
  // vertical structure: flat shaded base, billowy turrets of varying height
  float topVar = clamp(macro * 0.68 + macro2 * 0.32, 0.0, 1.0);
  float hb = smoothstep(0.0, 0.055 + 0.025 * topVar, h);
  float ht = 1.0 - smoothstep(0.24 + 0.36 * topVar + 0.16 * (1.0 - uStorm), 1.0, h);
  float grad = hb * (0.17 + 0.83 * ht);
  float base = shape * grad;
  float d = clamp((base - (1.0 - cov)) / max(cov, 0.06), 0.0, 1.0);
  // lower cloud deck joins towers into continuous cloud banks
  float deckH = smoothstep(0.0, 0.035, h) * (1.0 - smoothstep(0.09, 0.28 + 0.1 * topVar, h));
  float deck = clamp((macro * 0.56 + shape * 0.6 - (1.0 - cov * 0.84)) * 1.9, 0.0, 1.0) * deckH;
  d = max(d, deck * (lowLayer ? 0.94 : 0.72));
  // soft sub-grid erosion for wispy edges without high-frequency sparkle
  vec3 qd = q * detailFreq + vec3(0.07, 0.23, 0.11) + vec3(uCloudWind.y, 0.0, uCloudWind.x) * t * 0.9;
  float det = texture(uCloudTex, qd).g;
  d = clamp(d - (1.0 - d) * (1.0 - det) * 0.3, 0.0, 1.0);
  d *= smoothstep(0.0, 0.018, h) * (1.0 - smoothstep(0.965, 1.0, h));
  return d;
}

// cheaper density used inside the sun light-march (matches the main profile closely)
float cloudLightDensity(vec3 p, float h, float cover, float scale, bool lowLayer){
  float t = uTime * uCloudSpeed;
  vec3 q = p * scale;
  q.xz += uCloudWind * t * 1.4;
  q.xz *= vec2(0.86, 1.12);
  float macro = texture(uCloudTex, q * 0.10 + vec3(0.31, 0.11, 0.53)).r;
  float shape = texture(uCloudTex, q).r;
  float cov = clamp(cover * (lowLayer ? (0.72 + 0.5 * macro) : (0.30 + 1.36 * macro)), 0.0, 1.0);
  float topVar = macro;
  float hb = smoothstep(0.0, 0.06 + 0.025 * topVar, h);
  float ht = 1.0 - smoothstep(0.26 + 0.34 * topVar + 0.16 * (1.0 - uStorm), 1.0, h);
  float grad = hb * (0.17 + 0.83 * ht);
  float d = clamp((shape * grad - (1.0 - cov)) / max(cov, 0.06), 0.0, 1.0);
  float deckH = smoothstep(0.0, 0.035, h) * (1.0 - smoothstep(0.09, 0.28 + 0.1 * topVar, h));
  float deck = clamp((macro * 0.56 + shape * 0.6 - (1.0 - cov * 0.84)) * 1.9, 0.0, 1.0) * deckH;
  d = max(d, deck * (lowLayer ? 0.94 : 0.72));
  return d;
}

vec4 marchCloudLayer(vec3 ro, vec3 rd, float baseY, float topY, float cover, float scale, float ext, float detailFreq, int steps, bool lowLayer){
  float t0, t1;
  if (abs(rd.y) < 1e-4) {
    if (ro.y < baseY || ro.y > topY) return vec4(0.0);
    t0 = 0.0; t1 = 28000.0;
  } else {
    float ta = (baseY - ro.y) / rd.y;
    float tb = (topY - ro.y) / rd.y;
    t0 = min(ta, tb); t1 = max(ta, tb);
    t0 = max(t0, 0.0); t1 = min(t1, 28000.0);
  }
  if (t1 <= t0 + 0.5) return vec4(0.0);
  float span = t1 - t0;
  float thickness = topY - baseY;
  float jitter = dq_hash12(gl_FragCoord.xy * vec2(0.73, 0.91) + vec2(3.1, 9.7));
  float cosA = dot(rd, uSunDir);
  float phase = mix(hg(cosA, 0.66), hg(cosA, -0.16), 0.32) * 1.85 + 0.24;
  vec3 acc = vec3(0.0);
  float T = 1.0;
  float prevT = t0;
  float invSteps = 1.0 / float(steps);
  float windT = uTime * uCloudSpeed;
  for (int i = 0; i < 48; i++) {
    if (i >= steps) break;
    // quadratic distribution: denser sampling near the entry point of the layer
    float fi = (float(i) + jitter) * invSteps;
    float fp = fi;
    float t = t0 + span * fp;
    float ds = t - prevT; if (i == 0) ds = span * invSteps * 0.7;
    prevT = t;
    if (ds <= 0.0) continue;
    vec3 p = ro + rd * t;
    float h = clamp((p.y - baseY) / thickness, 0.0, 1.0);
    float d = cloudBaseShape(p, h, cover, scale, detailFreq, lowLayer);
    if (d > 0.004) {
      // light march toward the sun (4 taps, cheap density helper)
      float od = 0.0;
      float lStep = thickness * 0.135;
      vec3 pl = p;
      for (int j = 0; j < 3; j++) {
        pl += uSunDir * lStep;
        float hl = clamp((pl.y - baseY) / thickness, 0.0, 1.0);
        od += cloudLightDensity(pl, hl, cover, scale, lowLayer) * lStep;
      }
      float odE = od * ext * 1.38;
      float beer = exp(-odE);
      float ms = 0.42 * exp(-odE * 0.3) + 0.46 * exp(-odE * 0.1);
      float powder = 1.0 - 0.42 * exp(-odE * 2.2);
      float sunTrans = mix(beer, ms, 0.62) * powder;
      float hfade = smoothstep(0.0, 0.15, h) * (1.0 - smoothstep(0.75, 1.0, h) * 0.4);
      // sky ambient: cool light from above, dark base, faint warm horizon bounce
      vec3 amb = mix(uCloudShade * 1.15, uCloudLight, smoothstep(0.04, 0.9, h));
      amb += uFogSunColor * 0.035 * (1.0 - smoothstep(0.0, 0.28, h)) * (0.4 + 0.6 * uDayAmount);
      float ao = mix(0.46, 1.0, smoothstep(0.0, 0.55, h));
      amb *= ao * hfade;
      // direct warm scattering with softer multi-scatter and powder
      float edgeGlow = 1.0 - smoothstep(0.12, 0.82, d) * 0.4;
      vec3 sunTint = mix(uSunColor, vec3(dot(uSunColor, vec3(0.3333)) * 1.06), 0.38);
      vec3 sun = sunTint * phase * sunTrans * edgeGlow * 1.08 * (1.0 - uStorm * 0.55);
      // silver lining near the sun direction
      sun += sunTint * pow(max(cosA, 0.0), 10.0) * sunTrans * 0.82 * (1.0 - smoothstep(0.6, 0.97, d));
      float fl = uFlash * (0.45 + 1.9 * exp(-distance(p, uFlashPos) * 0.0011));
      sun += uFlashColor * fl * 1.9;
      amb += uFlashColor * fl * 0.38 * ao;
      vec3 lum = sun + amb;
      float sigma = d * ext * uCloudDensity;
      float tr = exp(-sigma * ds);
      float a = 1.0 - tr;
      acc += T * a * lum;
      T *= tr;
      if (T < 0.02) { T = 0.0; break; }
    }
  }
  // fade distant clouds gently into the horizon haze
  float farFade = 1.0 - smoothstep(9000.0, 30000.0, t1) * 0.62;
  return vec4(acc * farFade, (1.0 - T) * farFade);
}

void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uSkyRight * (ndc.x * uSkyAspect * uSkyTanHalf) + uSkyUp * (ndc.y * uSkyTanHalf) + uSkyFwd);
  vec3 ro = uSkyCamPos;
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  float upY = dir.y;

  /* ---------- base atmosphere ---------- */
  float up = max(upY, 0.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(clamp(up * 1.12, 0.0, 1.0), 0.44));
  vec2 dxz = normalize(dir.xz + vec2(1e-5));
  vec2 sxz = normalize(uSunDir.xz + vec2(1e-5));
  float az = dot(dxz, sxz);
  float sunSide = smoothstep(-0.35, 1.0, az);
  float hz = exp(-up * 4.6);
  // warm horizon glow toward the sun, dusky rose opposite
  col = mix(col, uFogSunColor, pow(max(az, 0.0), 2.4) * hz * 0.74 * (0.3 + 0.7 * uDayAmount));
  col += uSkyHorizon * 0.2 * hz * (1.0 - sunSide) * (1.0 - 0.5 * uDayAmount);
  // below horizon: soft haze toward cloud sea
  col = mix(col, uSkyGround, smoothstep(0.025, -0.18, upY));
  // sun/moon Mie scattering
  col += uFogSunColor * (pow(sunAmt, 9.0) * 0.27 + pow(sunAmt, 42.0) * 0.34) * (0.35 + 0.65 * uDayAmount);
  col += uSunDiskColor * (pow(sunAmt, 160.0) * 0.055 + pow(sunAmt, 800.0) * 0.16);

  // high wispy cirrus streaks (procedural 2D, cheap, adds depth behind the cumulus)
  if (upY > 0.015) {
    vec2 cuv = dir.xz / (upY + 0.16);
    cuv = cuv * vec2(0.55, 1.3) + vec2(uTime * 0.0012, uTime * 0.0005);
    float w = dq_fbm2(cuv * 1.5 + vec2(dq_fbm2(cuv * 0.7 + 3.0) * 1.5));
    float fibres = 0.55 + 0.45 * dq_noise2(cuv * vec2(2.2, 8.5) + 4.0);
    float ci = smoothstep(0.54, 0.8, w) * fibres * smoothstep(0.015, 0.2, upY) * (0.55 + 0.45 * sin(cuv.y * 3.0 + 1.0));
    vec3 ciCol = mix(uSkyHorizon * 1.15 + vec3(0.03, 0.026, 0.04), uFogSunColor * 0.86, 0.32 + 0.36 * sunSide) + uSunColor * 0.045;
    col = mix(col, ciCol, clamp(ci, 0.0, 0.42));
  }

  // tangent frame around sun/moon
  vec3 sx = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
  vec3 sy = cross(sx, uSunDir);
  vec2 suv = vec2(dot(dir, sx), dot(dir, sy)) / 0.0155;
  float srad = length(suv);

  // stars / aurora (behind clouds)
  col += nightSky(dir) * (1.0 - uStorm * 0.7);

  // moon or sun disk
  if (uMoonAmount > 0.01) {
    float mask = smoothstep(1.02, 0.93, srad);
    float maria = dq_fbm2(suv * 2.3 + 5.0) * 0.55 + dq_fbm2(suv * 5.5 + 1.3) * 0.25;
    float limb = sqrt(max(1.0 - srad*srad, 0.0));
    float crat = smoothstep(0.55, 0.68, dq_fbm2(suv*8.0 + 12.0));
    vec3 moonCol = uSunDiskColor * (0.58 + 0.7 * (maria + 0.1*crat)) * (0.72 + 0.28 * limb);
    col += moonCol * mask * uMoonAmount * 0.36;
    col += vec3(0.45, 0.58, 1.0) * (pow(sunAmt, 40.0) * 0.10 + pow(sunAmt, 380.0) * 0.4) * uMoonAmount;
  } else {
    float limb = sqrt(max(1.0 - srad*srad, 0.0));
    float disk = smoothstep(1.06, 0.88, srad);
    col += uSunDiskColor * disk * (0.7 + 0.3 * limb) * (1.0 - uStorm * 0.9);
  }

  /* ---------- volumetric high clouds ---------- */
  float q = clamp(uCloudQuality, 0.35, 1.0);
  int hiSteps = int(mix(30.0, 72.0, q));
  int loSteps = int(mix(20.0, 46.0, q));
  vec4 hi = marchCloudLayer(ro, dir, uCloudBase, uCloudTop, uCloudCover, 1.0/2550.0, 0.054, 2.0, hiSteps, false);
  col = col * (1.0 - hi.a) + hi.rgb;

  /* ---------- sky glow bleeding through clouds near sun (silver lining) ---------- */
  // (cloud lighting already includes forward scattering; this adds soft atmospheric scatter)

  /* ---------- volumetric low cloud sea ---------- */
  if (dir.y < 0.22) {
    vec4 lo = marchCloudLayer(ro, dir, uCloudLowBase, uCloudLowTop, uCloudLowCover, 1.0/1750.0, 0.1, 2.5, loSteps, true);
    // distant low clouds converge into atmospheric haze
    col = col * (1.0 - lo.a) + lo.rgb;
  }

  /* ---------- horizon haze veil: soft distant cloud haze merging sea and sky ---------- */
  {
    float bandW = exp(-pow((upY + 0.006) / 0.062, 2.0));
    float bn1 = dq_fbm2(vec2(az * 2.1 + uTime * 0.004, 2.7 + upY * 6.0));
    float bn2 = texture(uCloudTex, vec3(az * 0.3 + 0.2, 0.42, upY * 1.1 + 0.3 + uTime * 0.002)).r;
    float lit = clamp(0.34 + 0.36 * bn1 + 0.2 * smoothstep(-0.03, 0.055, upY), 0.0, 1.0);
    vec3 shadeB = uSkyZenith * 1.05 + uCloudShade * 1.7 + uFogColor * 0.25;
    vec3 litB = mix(uCloudLight * 1.55, uFogSunColor * 0.74, 0.28 + 0.36 * sunSide);
    vec3 bankCol = mix(shadeB, litB, lit);
    bankCol += uFogSunColor * pow(max(az, 0.0), 2.0) * 0.2 * (0.35 + 0.65 * sunSide) * (0.4 + 0.6 * uDayAmount);
    bankCol += uFlashColor * uFlash * 0.34;
    float alphaB = bandW * (0.42 + 0.3 * bn1 + 0.14 * bn2);
    col = mix(col, bankCol, clamp(alphaB * 0.82, 0.0, 0.78));
  }

  /* ---------- lightning ambient in sky ---------- */
  col += uFlashColor * uFlash * (0.10 + 0.22 * smoothstep(-0.15, 0.4, upY));

  // lens-flare-ish sun bloom source kept in HDR (post handles bloom)
  col *= uSkyExposure;
  // subtle vignette-free dithering
  col += (dq_hash12(gl_FragCoord.xy) - 0.5) * 0.0025;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const BLIT_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSky;
uniform vec2 uTexel;
void main(){
  // soft 9-tap upsample that cleans ray-march dithering while preserving cloud shapes
  vec2 t = uTexel * 1.95;
  vec3 c = texture2D(tSky, vUv).rgb * 0.2;
  c += (texture2D(tSky, vUv + vec2(t.x, 0.0)).rgb + texture2D(tSky, vUv - vec2(t.x, 0.0)).rgb + texture2D(tSky, vUv + vec2(0.0, t.y)).rgb + texture2D(tSky, vUv - vec2(0.0, t.y)).rgb) * 0.12;
  c += (texture2D(tSky, vUv + t * vec2(1.0, 1.0)).rgb + texture2D(tSky, vUv + t * vec2(-1.0, 1.0)).rgb + texture2D(tSky, vUv + t * vec2(1.0, -1.0)).rgb + texture2D(tSky, vUv - t).rgb) * 0.08;
  gl_FragColor = vec4(c, 1.0);
}`;

const FULL_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Sky {
  constructor(renderer) {
    this.renderer = renderer;
    this.cloudTex = createCloudTexture(renderer, 64);

    this.uniforms = {
      ...U,
      uCloudTex: { value: this.cloudTex },
      uCloudQuality: { value: 1.0 },
      uSkyCamPos: { value: new THREE.Vector3() },
      uSkyRight: { value: new THREE.Vector3(1, 0, 0) },
      uSkyUp: { value: new THREE.Vector3(0, 1, 0) },
      uSkyFwd: { value: new THREE.Vector3(0, 0, -1) },
      uSkyTanHalf: { value: 0.4 },
      uSkyAspect: { value: 16 / 9 },
    };
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.uniforms,
      depthTest: false, depthWrite: false,
    });
    this.skyScene = new THREE.Scene();
    const geo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(geo, this.skyMat);
    quad.frustumCulled = false;
    this.skyScene.add(quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // background blit used inside main scene and reflection scene
    this.rtMain = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.rtRefl = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.blitUniforms = { tSky: { value: this.rtMain.texture }, uTexel: { value: new THREE.Vector2(1 / 64, 1 / 64) } };
    this.blitMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT, fragmentShader: BLIT_FRAG, uniforms: this.blitUniforms,
      depthTest: false, depthWrite: false, fog: false,
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blitMat);
    this.bgMesh.frustumCulled = false;
    this.bgMesh.renderOrder = -1000;
    this.bgMesh.layers.set(0);
    this.currentRT = this.rtMain;
  }
  setSize(w, h) {
    const mw = Math.max(64, Math.round(w * 0.92)), mh = Math.max(36, Math.round(h * 0.92));
    const rw = Math.max(64, Math.round(w * 0.38)), rh = Math.max(36, Math.round(h * 0.38));
    this.rtMain.setSize(mw, mh);
    this.rtRefl.setSize(rw, rh);
  }
  updateCamera(camera) {
    const m = camera.matrixWorld.elements;
    const u = this.uniforms;
    u.uSkyRight.value.set(m[0], m[1], m[2]);
    u.uSkyUp.value.set(m[4], m[5], m[6]);
    u.uSkyFwd.value.set(-m[8], -m[9], -m[10]);
    u.uSkyCamPos.value.set(m[12], m[13], m[14]);
    u.uSkyTanHalf.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    u.uSkyAspect.value = camera.aspect;
  }
  render(renderer, camera, reflection = false, quality = 1.0) {
    camera.updateMatrixWorld();
    this.updateCamera(camera);
    this.uniforms.uCloudQuality.value = quality * (reflection ? 0.72 : 1.0);
    const rt = reflection ? this.rtRefl : this.rtMain;
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.render(this.skyScene, this.cam);
    renderer.autoClear = prevAuto;
    this.currentRT = rt;
    this.blitUniforms.tSky.value = rt.texture;
    this.blitUniforms.uTexel.value.set(1 / rt.width, 1 / rt.height);
  }
}
