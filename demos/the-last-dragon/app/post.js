import { THREE, U, LINEAR_DEPTH_GLSL, hash2, rng, sat, clamp } from './core.js';

const FS_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const SSAO_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform vec2 uRes;
uniform float uTime;
float hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec3 viewPos(vec2 uv, out float d){
  d = texture2D(tDepth, uv).r;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = uInvProj * c;
  return v.xyz / v.w;
}
void main(){
  float d0;
  vec3 p = viewPos(vUv, d0);
  if (d0 > 0.999999) { gl_FragColor = vec4(1.0); return; }
  vec2 tx = 1.0 / uRes;
  float dr, du;
  vec3 pr = viewPos(vUv + vec2(tx.x, 0.0), dr);
  vec3 pu = viewPos(vUv + vec2(0.0, tx.y), du);
  vec3 N = normalize(cross(pr - p, pu - p));
  if (dot(N, -p) < 0.0) N = -N;
  float dist = -p.z;
  float radius = clamp(dist * 0.028, 0.7, 11.0);
  float rot = hash12(gl_FragCoord.xy + vec2(3.1, 7.7)) * 6.2831853;
  float occ = 0.0;
  const int SAMPLES = 14;
  for (int i = 0; i < SAMPLES; i++) {
    float fi = (float(i) + 0.5) / float(SAMPLES);
    float ang = rot + float(i) * 2.39996323;
    float rr = sqrt(fi);
    vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 B = cross(N, T);
    vec3 dir = normalize(T * (cos(ang) * rr) + B * (sin(ang) * rr) + N * (0.3 + 0.7 * fi));
    vec3 sp = p + dir * radius * (0.45 + 0.55 * hash12(gl_FragCoord.xy + float(i) * 13.7));
    vec4 cp = uProj * vec4(sp, 1.0);
    vec2 suv = cp.xy / cp.w * 0.5 + 0.5;
    if (suv.x < 0.001 || suv.x > 0.999 || suv.y < 0.001 || suv.y > 0.999) continue;
    float sd;
    vec3 sv = viewPos(suv, sd);
    if (sd > 0.999999) continue;
    float dz = sv.z - sp.z; // > 0: scene surface at sample is closer to the camera than the sample point
    // keep occluders in front of, and within a reasonable distance of, the fragment
    float rangeOK = 1.0 - smoothstep(radius * 2.5, radius * 5.0, abs(sv.z - p.z));
    occ += smoothstep(0.08 * radius, 0.32 * radius, dz) * rangeOK;
  }
  float ao = 1.0 - clamp((occ / float(SAMPLES)) * 1.65, 0.0, 0.82);
  gl_FragColor = vec4(vec3(ao), 1.0);
}`;

const PREFILTER_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb;
  // sample a small cross to keep fireflies under control
  vec3 c2 = texture2D(tSrc, vUv + uTexel*vec2(1.0, 0.0)).rgb;
  vec3 c3 = texture2D(tSrc, vUv + uTexel*vec2(0.0, 1.0)).rgb;
  vec3 cc = (c*2.0 + c2 + c3) * 0.25;
  float br = max(cc.r, max(cc.g, cc.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0*uKnee);
  soft = soft * soft / (4.0*uKnee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  cc = min(cc * contrib, vec3(26.0));
  gl_FragColor = vec4(cc, 1.0);
}`;

const DOWNSAMPLE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexelDst;
void main(){
  vec2 t = uTexelDst;
  vec3 a = texture2D(tSrc, vUv + t*vec2(-2.0, -2.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + t*vec2( 0.0, -2.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + t*vec2( 2.0, -2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t*vec2(-2.0,  0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + t*vec2( 2.0,  0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t*vec2(-2.0,  2.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + t*vec2( 0.0,  2.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + t*vec2( 2.0,  2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t*vec2(-1.0, -1.0)).rgb;
  vec3 k = texture2D(tSrc, vUv + t*vec2( 1.0, -1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t*vec2(-1.0,  1.0)).rgb;
  vec3 m = texture2D(tSrc, vUv + t*vec2( 1.0,  1.0)).rgb;
  vec3 col = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  gl_FragColor = vec4(col, 1.0);
}`;

const UPSAMPLE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexelSrc;
void main(){
  vec2 t = uTexelSrc;
  vec3 a = texture2D(tSrc, vUv + t*vec2(-1.0, -1.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + t*vec2( 0.0, -1.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + t*vec2( 1.0, -1.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t*vec2(-1.0,  0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + t*vec2( 1.0,  0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t*vec2(-1.0,  1.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + t*vec2( 0.0,  1.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + t*vec2( 1.0,  1.0)).rgb;
  vec3 col = e*0.25 + (b+d+f+h)*0.125 + (a+c+g+i)*0.0625;
  gl_FragColor = vec4(col, 1.0);
}`;

const GODRAY_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uSunUV;
uniform float uAspect;
uniform float uSteps;
float hash12(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 uv = vUv;
  vec2 delta = uSunUV - uv;
  float dlen = length(delta);
  float jitter = hash12(gl_FragCoord.xy * 0.71 + 3.1);
  const int STEPS = 34;
  vec2 stepv = delta / float(STEPS);
  vec2 cur = uv + stepv * jitter;
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  float decay = 1.0;
  for (int i = 0; i < STEPS; i++) {
    if (cur.x > 0.0 && cur.x < 1.0 && cur.y > 0.0 && cur.y < 1.0) {
      float d = texture2D(tDepth, cur).r;
      float sky = step(0.999995, d);
      vec3 c = texture2D(tScene, cur).rgb;
      float lum = max(c.r, max(c.g, c.b));
      // weight bright sky/cloud pixels; they are the light-scattering media
      float m = sky * smoothstep(0.28, 2.8, lum);
      // keep rays concentrated around the sun path
      float distToSun = length(cur - uSunUV);
      float fall = exp(-distToSun * 1.15);
      acc += c * (m * fall) * decay;
    }
    wsum += decay;
    decay *= 0.972;
    cur += stepv;
  }
  acc /= max(wsum, 1e-4);
  // add a secondary wide, soft pass for atmosphere
  vec3 acc2 = vec3(0.0);
  vec2 cur2 = uv + delta * (0.35 + 0.5*jitter);
  for (int i = 0; i < 14; i++) {
    if (cur2.x > 0.0 && cur2.x < 1.0 && cur2.y > 0.0 && cur2.y < 1.0) {
      float d = texture2D(tDepth, cur2).r;
      float sky = step(0.999995, d);
      vec3 c = texture2D(tScene, cur2).rgb;
      acc2 += c * sky * smoothstep(0.3, 2.4, max(c.r, max(c.g, c.b)));
    }
    cur2 += stepv * 2.2;
  }
  acc2 /= 14.0;
  acc = acc * 0.34 + acc2 * 0.06;
  gl_FragColor = vec4(acc, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
${LINEAR_DEPTH_GLSL}
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform sampler2D tGod;
uniform sampler2D tDirt;
uniform sampler2D tSSAO;
uniform vec2 uSSAOtexel;
uniform float uAOStrength;
uniform float uNear;
uniform float uFar;
uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;
uniform float uBloom;
uniform float uGodStrength;
uniform vec3 uGodColor;
uniform float uSaturation;
uniform float uVignette;
uniform float uGrain;
uniform float uChroma;
uniform float uDOFStrength;
uniform float uFocusDist;
uniform vec3 uLift;
uniform vec3 uTint;
uniform vec2 uSunUV;
uniform float uSunVisible;
uniform float uFlare;
uniform float uWarm;
uniform vec4 uFx;

float hash12(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }

vec3 aces(vec3 x){
  // ACES filmic (Stephen Hill fit)
  const mat3 ACESInput = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 ACESOutput = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  vec3 v = ACESInput * x;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(ACESOutput * (a / b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
}

void main(){
  vec2 uv = vUv;
  vec2 aspectDir = (uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
  float r2 = dot(aspectDir, aspectDir);
  // chromatic aberration (radial, subtle)
  vec2 ca = (uv - 0.5) * r2 * 0.0026 * uChroma;
  vec3 scene;
  scene.r = texture2D(tScene, uv + ca).r;
  scene.g = texture2D(tScene, uv).g;
  scene.b = texture2D(tScene, uv - ca).b;

  // depth of field (thin-lens approximation)
  float rawD = texture2D(tDepth, uv).r;
  float lin = dq_linearDepth(rawD, uNear, uFar);
  float farBlur = smoothstep(uFocusDist * 1.15, uFocusDist * 5.5 + 240.0, lin) * uDOFStrength;
  float nearBlur = (1.0 - smoothstep(uFocusDist * 0.22, uFocusDist * 0.78, lin)) * uDOFStrength * 0.62;
  float blurAmt = max(farBlur, nearBlur);
  // sky (far depth) gets maximum bokeh
  if (rawD > 0.999995) blurAmt = uDOFStrength * 0.07;
  if (blurAmt > 0.02) {
    float radius = blurAmt * 0.0115;
    vec3 acc = scene;
    float wsum = 1.0;
    float rot = hash12(gl_FragCoord.xy) * 6.2831853;
    const int TAPS = 16;
    for (int i = 0; i < TAPS; i++) {
      float fi = (float(i) + 0.5) / float(TAPS);
      float rad = sqrt(fi) * radius;
      float ang = rot + float(i) * 2.399963;
      vec2 off = vec2(cos(ang), sin(ang) * (uResolution.x / uResolution.y)) * rad;
      vec2 s = clamp(uv + off, vec2(0.001), vec2(0.999));
      vec3 c = texture2D(tScene, s).rgb;
      // bright highlights get a little extra energy (bokeh sparkle)
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float w = 1.0 + 0.55 * smoothstep(1.2, 4.5, l);
      acc += c * w; wsum += w;
    }
    scene = mix(scene, acc / wsum, smoothstep(0.0, 0.18, blurAmt));
  }

  // screen-space ambient occlusion (4-tap smoothed half-res buffer)
  if (rawD < 0.999995) {
    float ao = 0.0;
    ao += texture2D(tSSAO, uv + vec2(uSSAOtexel.x, 0.0) * 0.75).r;
    ao += texture2D(tSSAO, uv - vec2(uSSAOtexel.x, 0.0) * 0.75).r;
    ao += texture2D(tSSAO, uv + vec2(0.0, uSSAOtexel.y) * 0.75).r;
    ao += texture2D(tSSAO, uv - vec2(0.0, uSSAOtexel.y) * 0.75).r;
    ao += texture2D(tSSAO, uv + uSSAOtexel * 0.75).r;
    ao += texture2D(tSSAO, uv - uSSAOtexel * 0.75).r;
    ao += texture2D(tSSAO, uv + vec2(uSSAOtexel.x, -uSSAOtexel.y) * 0.75).r;
    ao += texture2D(tSSAO, uv + vec2(-uSSAOtexel.x, uSSAOtexel.y) * 0.75).r;
    ao /= 8.0;
    scene *= mix(1.0, ao, uAOStrength);
  }

  // bloom
  vec3 bloom = texture2D(tBloom, uv).rgb;
  scene += bloom * uBloom;

  // sun shafts
  vec3 god = texture2D(tGod, uv).rgb;
  scene += god * uGodStrength * uGodColor;

  // lens ghosts + halo + anamorphic streak driven by bloom and sun position
  if (uSunVisible > 0.001) {
    vec2 sun = uSunUV;
    vec2 gv = 0.5 + (0.5 - sun) * 0.62;
    vec3 ghost = vec3(0.0);
    // chromatic ghosts along the sun-center axis
    vec2 axis = vec2(0.5) - sun;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float k = (i == 0) ? 0.42 : (i == 1 ? 0.86 : (i == 2 ? 1.24 : (i == 3 ? 1.7 : 2.05)));
      vec2 gp = 0.5 + axis * k + vec2(sin(fi*2.1), cos(fi*1.7)) * 0.035;
      if (gp.x > 0.03 && gp.x < 0.97 && gp.y > 0.03 && gp.y < 0.97) {
        float sz = 0.02 + 0.018 * fi;
        vec3 gcol = vec3(0.0);
        for (int j = 0; j < 6; j++) {
          float a = float(j) * 1.047 + fi;
          vec2 o = vec2(cos(a), sin(a)) * sz;
          gcol += min(texture2D(tBloom, gp + o).rgb, vec3(1.4));
        }
        gcol /= 6.0;
        vec3 tint = (i == 0) ? vec3(1.0, 0.66, 0.38) : (i == 1 ? vec3(0.45, 0.72, 1.0) : (i == 2 ? vec3(0.72, 0.55, 1.0) : (i == 3 ? vec3(1.0, 0.82, 0.52) : vec3(0.42, 0.9, 0.82))));
        float edgeFade = smoothstep(0.0, 0.3, gp.x) * smoothstep(1.0, 0.7, gp.x) * smoothstep(0.0, 0.3, gp.y) * smoothstep(1.0, 0.7, gp.y);
        ghost += gcol * tint * edgeFade * (i == 0 ? 0.5 : 0.26);
      }
    }
    // soft halo around sun
    vec3 halo = vec3(0.0);
    float ha = 0.0;
    for (int j = 0; j < 10; j++) {
      float a = float(j) * 0.6283185;
      vec2 o = vec2(cos(a) * 0.11 * (uResolution.x/uResolution.y), sin(a) * 0.11);
      halo += min(texture2D(tBloom, sun + o).rgb, vec3(1.5));
    }
    halo /= 10.0;
    // anamorphic horizontal streak
    vec3 streak = vec3(0.0);
    for (int j = 1; j <= 7; j++) {
      float fj = float(j);
      vec2 off = vec2(fj * 0.016 * (uResolution.x / uResolution.y), 0.0);
      vec3 a = min(texture2D(tBloom, sun + off).rgb, vec3(1.5));
      vec3 b = min(texture2D(tBloom, sun - off).rgb, vec3(1.5));
      float w = exp(-fj * 0.34);
      streak += (a * vec3(0.45, 0.66, 1.0) + b * vec3(0.45, 0.66, 1.0)) * w;
    }
    streak *= 0.22;
    // lens dirt
    vec3 dirt = texture2D(tDirt, uv).rgb;
    vec3 dirtLit = dirt * (min(texture2D(tBloom, sun * 0.5 + 0.5).r, 1.5) + min(dot(bloom, vec3(0.33)), 1.5)) * 0.12;
    scene += (ghost * 0.85 * uFx.x + halo * vec3(1.0, 0.76, 0.52) * 0.22 * uFx.y + streak * 0.38 * uFx.z + dirtLit) * uSunVisible * uFlare * 0.024;
  }

  // exposure & filmic tone map
  vec3 col = scene * uExposure;
  col = aces(col);
  // grade
  col = col * uTint + uLift;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);
  // gentle filmic contrast
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
  col = toSRGB(col);

  // vignette
  float vr = length((uv - 0.5) * vec2(uResolution.x / uResolution.y * 0.72, 1.0));
  float vig = 1.0 - smoothstep(0.34, 1.02, vr) * uVignette * 1.65;
  col *= vec3(clamp(vig, 0.0, 1.0));
  // subtle warm halation in the shadows / edges
  // film grain (animated, slightly stronger in mids)
  vec2 gcoord = uv * uResolution;
  float gr = hash12(gcoord + fract(uTime * 7.31) * 173.0) - 0.5;
  col += gr * uGrain * (0.55 + 0.45 * smoothstep(0.0, 0.7, luma));
  // dither
  col += (hash12(gcoord + 19.7) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const FXAA_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tLDR;
uniform vec2 uTexel;
void main(){
  vec3 rgbNW = texture2D(tLDR, vUv + vec2(-1.0, -1.0)*uTexel).rgb;
  vec3 rgbNE = texture2D(tLDR, vUv + vec2( 1.0, -1.0)*uTexel).rgb;
  vec3 rgbSW = texture2D(tLDR, vUv + vec2(-1.0,  1.0)*uTexel).rgb;
  vec3 rgbSE = texture2D(tLDR, vUv + vec2( 1.0,  1.0)*uTexel).rgb;
  vec3 rgbM  = texture2D(tLDR, vUv).rgb;
  vec3 lw = vec3(0.299, 0.587, 0.114);
  float lumaNW = dot(rgbNW, lw), lumaNE = dot(rgbNE, lw), lumaSW = dot(rgbSW, lw), lumaSE = dot(rgbSE, lw), lumaM = dot(rgbM, lw);
  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  vec2 dir;
  dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));
  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.25 * 0.125, 1.0/128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (texture2D(tLDR, vUv + dir * (1.0/3.0 - 0.5)).rgb + texture2D(tLDR, vUv + dir * (2.0/3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tLDR, vUv + dir * -0.5).rgb + texture2D(tLDR, vUv + dir * 0.5).rgb);
  float lumaB = dot(rgbB, lw);
  vec3 outc = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
  gl_FragColor = vec4(outc, 1.0);
}`;

function makeLensDirt(size = 512) {
  const r = rng(4242);
  const data = new Uint8Array(size * size * 4);
  // scatter spots, bokeh rings and faint smudges
  const spots = [];
  for (let i = 0; i < 90; i++) {
    const x = r(), y = r(), rad = 0.008 + Math.pow(r(), 2.2) * 0.07;
    const a = 0.15 + r() * 0.5;
    const ring = r() > 0.55;
    spots.push({ x, y, rad, a, ring });
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let val = 0;
    for (const s of spots) {
      let dx = Math.abs(u - s.x), dy = Math.abs(v - s.y);
      if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy;
      const d = Math.sqrt(dx * dx + dy * dy) / s.rad;
      if (d < 1.2) {
        if (s.ring) val += s.a * (smooth(0.85, 0.98, d) - smooth(1.0, 1.12, d)) * 0.9;
        else val += s.a * Math.pow(sat(1 - d), 2.2);
      }
    }
    val += 0.04 * (hash2(x, y, 3) - 0.5);
    const c = sat(val) * 255;
    const i = (y * size + x) * 4;
    // warm dust tint
    data[i] = c; data[i + 1] = c * 0.86; data[i + 2] = c * 0.68; data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}
function smooth(a, b, x) { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.dirtTex = makeLensDirt(512);

    this.sceneRT = new THREE.WebGLRenderTarget(8, 8, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: true, stencilBuffer: false,
    });
    this.sceneRT.depthTexture = new THREE.DepthTexture(8, 8, THREE.UnsignedIntType);
    this.sceneRT.depthTexture.minFilter = THREE.NearestFilter;
    this.sceneRT.depthTexture.magFilter = THREE.NearestFilter;
    this.sceneRT.depthTexture.format = THREE.DepthFormat;
    this.sceneRT.texture.generateMipmaps = false;

    this.ldrRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.godRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.ssaoRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });

    const mk = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
      vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra,
    });
    this.prefilterMat = mk(PREFILTER_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.92 }, uKnee: { value: 0.5 } });
    this.downMat = mk(DOWNSAMPLE_FRAG, { tSrc: { value: null }, uTexelDst: { value: new THREE.Vector2() } });
    this.upMat = mk(UPSAMPLE_FRAG, { tSrc: { value: null }, uTexelSrc: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.ssaoMat = mk(SSAO_FRAG, { tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1280, 720) }, uTime: U.uTime });
    this.godMat = mk(GODRAY_FRAG, { tScene: { value: null }, tDepth: { value: null }, uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uSteps: { value: 34 } });
    this.compUniforms = {
      tScene: { value: null }, tDepth: { value: null }, tBloom: { value: null }, tGod: { value: null }, tDirt: { value: this.dirtTex },
      tSSAO: { value: null }, uSSAOtexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, uAOStrength: { value: 0.68 },
      uNear: { value: 0.5 }, uFar: { value: 12000 }, uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: U.uTime, uExposure: U.uExposure, uBloom: U.uBloom, uGodStrength: { value: 0.6 }, uSaturation: U.uSaturation,
      uVignette: U.uVignette, uGrain: U.uGrain, uChroma: U.uChroma, uDOFStrength: U.uDOFStrength, uFocusDist: U.uFocusDist,
      uLift: U.uLift, uTint: U.uTint, uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uSunVisible: { value: 1.0 }, uFlare: { value: 1.0 }, uWarm: { value: 0.0 },
      uGodColor: { value: new THREE.Vector3(1, 0.7, 0.4) }, uFx: { value: new THREE.Vector4(1,1,1,1) },
    };
    this.compMat = mk(COMPOSITE_FRAG, this.compUniforms);
    this.fxaaMat = mk(FXAA_FRAG, { tLDR: { value: null }, uTexel: { value: new THREE.Vector2() } });

    this.bloomMips = [];
    this.mipCount = 6;
    for (let i = 0; i < this.mipCount; i++) {
      this.bloomMips.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
    }
    this.sunUV = new THREE.Vector2(0.5, 0.5);
    this._v = new THREE.Vector3();
  }
  setSizes(sceneW, sceneH, outW, outH) {
    sceneW = Math.max(64, Math.round(sceneW)); sceneH = Math.max(36, Math.round(sceneH));
    outW = Math.max(64, Math.round(outW)); outH = Math.max(36, Math.round(outH));
    this.sceneW = sceneW; this.sceneH = sceneH; this.outW = outW; this.outH = outH;
    this.sceneRT.setSize(sceneW, sceneH);
    // RenderTarget.setSize does not resize an attached depth texture, so update it and force a rebuild
    const dt = this.sceneRT.depthTexture;
    if (dt) { dt.image.width = sceneW; dt.image.height = sceneH; dt.dispose(); this.sceneRT.dispose(); }
    this.ldrRT.setSize(outW, outH);
    this.godRT.setSize(Math.max(64, Math.round(sceneW * 0.5)), Math.max(36, Math.round(sceneH * 0.5)));
    const aw = Math.max(64, Math.round(sceneW * 0.5)), ah = Math.max(36, Math.round(sceneH * 0.5));
    this.ssaoRT.setSize(aw, ah);
    this.compUniforms.uSSAOtexel.value.set(1 / aw, 1 / ah);
    this.compUniforms.tSSAO.value = this.ssaoRT.texture;
    let w = sceneW, h = sceneH;
    for (let i = 0; i < this.mipCount; i++) {
      w = Math.max(4, Math.round(w * 0.5)); h = Math.max(4, Math.round(h * 0.5));
      this.bloomMips[i].setSize(w, h);
    }
    this.compUniforms.uResolution.value.set(outW, outH);
    this._outW = outW; this._outH = outH;
  }
  pass(material, target, clear = true) {
    const r = this.renderer;
    this.quad.material = material;
    r.setRenderTarget(target);
    const prevAuto = r.autoClear;
    r.autoClear = false;
    if (clear) r.clear(true, false, false);
    r.render(this.scene, this.cam);
    r.autoClear = prevAuto;
  }
  updateSunUV(camera) {
    const sun = U.uSunDir.value;
    const p = this._v.copy(camera.position).addScaledVector(sun, 2000);
    p.project(camera);
    const fx = camera.getWorldDirection(new THREE.Vector3());
    const facing = fx.dot(sun);
    const uvx = p.x * 0.5 + 0.5, uvy = p.y * 0.5 + 0.5;
    this.sunUV.set(uvx, uvy);
    // visible if in front and within generous screen bounds
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    let vis = facing > 0.05 ? 1 : 0;
    vis *= 1 - smooth(1.35, 2.1, edge);
    this.compUniforms.uSunUV.value.copy(this.sunUV);
    this.compUniforms.uSunVisible.value = vis;
    this.compUniforms.uFar.value = camera.far; this.compUniforms.uNear.value = camera.near;
    this.godMat.uniforms.uSunUV.value.copy(this.sunUV);
    this.godMat.uniforms.uAspect.value = camera.aspect;
    this.godMat.uniforms.uSteps.value = 34;
    this.godMat.uniforms.tScene.value = this.sceneRT.texture;
    this.godMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    return { vis, facing };
  }
  render(opts = {}) {
    const r = this.renderer;
    const camera = opts.camera;
    const sunInfo = this.updateSunUV(camera);
    const weather = opts.weather || {};
    // screen-space ambient occlusion (half resolution)
    this.ssaoMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.ssaoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
    this.ssaoMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    this.ssaoMat.uniforms.uRes.value.set(this.sceneW, this.sceneH);
    this.pass(this.ssaoMat, this.ssaoRT, true);
    // god rays source
    this.pass(this.godMat, this.godRT, true);
    // bloom prefilter
    const pre = this.prefilterMat.uniforms;
    pre.tSrc.value = this.sceneRT.texture;
    pre.uTexel.value.set(1 / this.sceneW, 1 / this.sceneH);
    pre.uThreshold.value = opts.bloomThreshold ?? 0.85;
    this.pass(this.prefilterMat, this.bloomMips[0], true);
    // downsample chain
    for (let i = 1; i < this.mipCount; i++) {
      const src = this.bloomMips[i - 1];
      this.downMat.uniforms.tSrc.value = src.texture;
      this.downMat.uniforms.uTexelDst.value.set(1 / src.width, 1 / src.height);
      this.pass(this.downMat, this.bloomMips[i], true);
    }
    // upsample + additive blend back up the chain
    for (let i = this.mipCount - 2; i >= 0; i--) {
      const src = this.bloomMips[i + 1];
      this.upMat.uniforms.tSrc.value = src.texture;
      this.upMat.uniforms.uTexelSrc.value.set(1 / src.width, 1 / src.height);
      this.pass(this.upMat, this.bloomMips[i], false);
    }
    // composite
    const cu = this.compUniforms;
    cu.tScene.value = this.sceneRT.texture; cu.tDepth.value = this.sceneRT.depthTexture;
    cu.tBloom.value = this.bloomMips[0].texture; cu.tGod.value = this.godRT.texture;
    cu.uFocusDist.value = U.uFocusDist.value;
    const fs = U.uFogSunColor.value; const fl = Math.max(fs.r, fs.g, fs.b, 1e-4);
    cu.uGodColor.value.set(fs.r/fl, fs.g/fl, fs.b/fl);
    const godBase = U.uGodRay.value;
    // fade god rays by sun facing visibility (sun behind camera → none)
    const facingVis = sunInfo.facing > 0 ? smooth(-0.05, 0.5, sunInfo.facing) : 0;
    cu.uGodStrength.value = godBase * facingVis * (opts.godBoost ?? 1.0);
    cu.uFlare.value = opts.flare ?? 1.0;
    this.pass(this.compMat, this.ldrRT, true);
    // FXAA to screen
    this.fxaaMat.uniforms.tLDR.value = this.ldrRT.texture;
    this.fxaaMat.uniforms.uTexel.value.set(1 / this.outW, 1 / this.outH);
    this.quad.material = this.fxaaMat;
    r.setRenderTarget(null);
    r.autoClear = false;
    r.clear(true, false, false);
    r.render(this.scene, this.cam);
    r.autoClear = true;
  }
  beginScene() {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.autoClear = false;
    r.clear(true, true, false);
  }
}
