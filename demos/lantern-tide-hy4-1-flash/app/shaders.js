// GLSL ES 3.00 shader sources for The Lantern Tide.
'use strict';

// Shared whale animation so the dark body mesh and every lantern move as one animal.
const WHALE_DEFORM = `
const float PI = 3.14159265359;
const float CYCLE = 26.0;

mat3 rotX(float a) { float c = cos(a), s = sin(a);
  return mat3(1.0,0.0,0.0, 0.0,c,s, 0.0,-s,c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a);
  return mat3(c,0.0,-s, 0.0,1.0,0.0, s,0.0,c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a);
  return mat3(c,s,0.0, -s,c,0.0, 0.0,0.0,1.0); }

mat3 whaleRotation(float t) {
  float cyc = t * 6.2831853 / CYCLE;
  float yaw = -0.46 + 0.14 * sin(cyc * 0.85 + 0.35);
  float pitch = 0.105 + 0.085 * sin(cyc + 0.55);
  float roll = 0.13 + 0.10 * sin(cyc * 0.9 - 0.25);
  return rotY(yaw) * rotZ(pitch) * rotX(roll);
}

vec3 whaleOffset(float t) {
  float cyc = t * 6.2831853 / CYCLE;
  return vec3(0.35 + 0.55 * sin(cyc * 0.6 + 0.2),
              4.65 + 0.80 * sin(cyc + 1.05) + 0.18 * sin(cyc * 2.0),
              0.0);
}

vec3 whaleDeform(vec3 p, float s, float region, float t) {
  // Long pectoral fins sweep gently around their shoulders.
  if (region > 0.5 && region < 2.5) {
    float side = region < 1.5 ? 1.0 : -1.0;
    vec3 root = vec3(2.95, -0.82, side * 1.15);
    vec3 q = p - root;
    float finPh = 6.2831853 * t / 6.5;
    float lift = 0.06 + 0.16 * sin(finPh - 0.4);
    float sweep = 0.18 * sin(finPh + 0.7);
    q = rotX(side * lift) * q;
    q = rotY(sweep) * q;
    p = root + q;
  }

  // Traveling spine wave: small at the head, a powerful vertical beat at the flukes.
  float amp = 0.05 + 1.95 * pow(smoothstep(0.20, 1.0, s), 2.1);
  float bp = 6.2831853 * t / 5.4 - s * 3.4 + 4.0;
  p.y += amp * sin(bp);
  p.z += 0.16 * sin(bp * 0.65 + 0.4) * (0.3 + s);

  if (region > 2.5 && region < 3.5) {
    float fp = 0.46 * sin(bp + 0.2);
    vec3 root = vec3(-5.44, 0.0, 0.0);
    p = root + rotX(fp) * (p - root);
  }

  return whaleRotation(t) * p + whaleOffset(t);
}

vec3 eyeHome(float t) {
  // Near eye center in whale-local coordinates (s = 0.18, theta = 1.90).
  vec3 p = vec3(4.352, -0.14, 1.18);
  return whaleDeform(p, 0.18, 0.0, t);
}
`;

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.99999, 1.0);
}
`;

const BACKDROP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform float uTime;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 farP = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(farP.xyz / farP.w - uCamPos);
  float h = clamp(dir.y, -0.2, 1.0);

  vec3 zenith = vec3(0.032, 0.062, 0.145);
  vec3 mid    = vec3(0.075, 0.140, 0.260);
  vec3 horizon= vec3(0.135, 0.215, 0.340);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.72, h));

  // Whisper of vanishing twilight on the right, still firmly blue hour.
  float afterglow = exp(-pow((dir.x - 0.62) * 2.2, 2.0)) * exp(-pow((h - 0.04) * 6.0, 2.0));
  col += vec3(0.10, 0.055, 0.055) * afterglow;

  // Soft luminous mist sitting along the rooflines.
  float mist = exp(-pow((h - 0.015) * 14.0, 2.0));
  col += vec3(0.045, 0.065, 0.095) * mist;

  // A handful of barely visible stars high in the deep blue.
  vec2 sp = dir.xz / max(dir.y + 0.25, 0.1) * 18.0;
  vec2 cell = floor(sp);
  float star = step(0.9965, hash21(cell)) * smoothstep(0.25, 0.6, h);
  float twinkle = 0.65 + 0.35 * sin(uTime * 0.8 + hash21(cell) * 30.0);
  col += vec3(0.55, 0.65, 0.85) * star * twinkle * 0.35;

  fragColor = vec4(col, 1.0);
}
`;

const LANTERN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aBase;
layout(location=2) in vec4 aMeta;
layout(location=3) in vec4 aExtra;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTime;
uniform float uMode;      // 0 whale, 1 fountain, 2 tap stream, 3 skiff lamp, 4 surprise
uniform float uGlowPass;  // 0 paper shade, 1 additive halo
uniform float uMirrorY;   // >0 when rendering the compressed water reflection
uniform vec4 uHand;       // ndc.xy, active, strength
uniform vec2 uHandDir;
uniform vec4 uStrokeA[16];
uniform vec4 uStrokeB[16];
uniform vec4 uStrokeD[16]; // birth, strength, radius, unused
uniform float uSurprise;

out vec2 vUv;
out float vTone;
out float vAlpha;
out float vGlow;
out float vSeed;
out float vTilt;
out float vRegion;
out float vFacing;
out float vSocket;

${WHALE_DEFORM}

vec2 closestOnSeg(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.00001), 0.0, 1.0);
  return a + ab * t;
}

void main() {
  float size = aMeta.x;
  float tone = aMeta.y;
  float seed = aExtra.w;
  float alpha = 1.0;
  float glow = 1.0;
  float tilt = 0.0;
  float region = aMeta.w;
  vec3 wp = vec3(0.0);
  float s = aBase.w;
  vFacing = 1.0;
  vSocket = 0.0;

  if (uMode < 0.5) {
    // Individual paper shades hang from the living whale and sway like pendulums.
    wp = whaleDeform(aBase.xyz, s, region, uTime);
    tilt = 0.13 * sin(uTime * 1.65 + aMeta.z)
         + 0.06 * sin(uTime * 0.62 + s * 5.0 + seed * 4.0);
    wp += uCamRight * (0.022 * sin(uTime * 1.65 + aMeta.z));
    if (aExtra.z < -0.5) vSocket = 1.0;
    vec3 wN = whaleRotation(uTime) * aExtra.xyz;
    vFacing = dot(normalize(wN + vec3(0.0001)), normalize(uCamPos - wp));

    // Interaction: part the lanterns in screen space around the hand and its trail.
    vec4 c0 = uViewProj * vec4(wp, 1.0);
    vec2 ndc = c0.xy / c0.w;
    vec2 off = vec2(0.0);

    if (uHand.z > 0.5) {
      vec2 d = (ndc - uHand.xy) * vec2(uAspect, 1.0);
      float r = length(d);
      float fall = smoothstep(0.195, 0.0, r);
      vec2 dir = d / max(r, 0.012);
      vec2 tang = vec2(-dir.y, dir.x);
      float sw = uTime * 2.0 + seed * 6.283 + r * 9.0;
      off += (dir * 0.145 + tang * 0.090 * cos(sw)) * fall * uHand.w;
      off += uHandDir * fall * 0.040;
      glow += fall * 0.55 * uHand.w;
    }

    for (int i = 0; i < 16; i++) {
      if (uStrokeD[i].y <= 0.001) continue;
      vec2 closest = closestOnSeg(ndc, uStrokeA[i].xy, uStrokeB[i].xy);
      vec2 d = (ndc - closest) * vec2(uAspect, 1.0);
      float r = length(d);
      float rad = uStrokeD[i].z;
      float fall = smoothstep(rad, 0.0, r);
      if (fall <= 0.001) continue;
      // The opening persists, then heals head-to-tail in a warm ripple.
      float healFront = uStrokeD[i].x + 1.25 + s * 4.0;
      float healed = smoothstep(healFront - 0.45, healFront + 0.18, uTime);
      float partAmt = fall * uStrokeD[i].y * (1.0 - healed);
      vec2 dir = d / max(r, 0.012);
      vec2 tang = vec2(-dir.y, dir.x);
      float sw = uTime * 2.2 + seed * 6.283 + r * 7.0;
      off += (dir * 0.170 + tang * 0.105 * cos(sw)) * partAmt;
      glow += partAmt * 0.65;
      float ripple = exp(-pow((uTime - healFront) / 0.30, 2.0)) * fall;
      glow += ripple * 1.90;
    }

    // Convert NDC displacement into world units at this lantern's depth.
    float ndcScale = c0.w * uTanHalfFov;
    wp += uCamRight * (off.x / uAspect) * ndcScale + uCamUp * off.y * ndcScale;
    tilt += (off.x + off.y) * 0.9;

    // Patient-viewer surprise: eye flares and a slow warm wave runs head to tail.
    if (uSurprise > 0.001) {
      if (region > 3.5) glow += uSurprise * 1.6;
      float wave = exp(-pow((s - fract(uTime * 0.22)) * 6.5, 2.0));
      glow += uSurprise * wave * 0.8;
    }
  } else if (uMode < 1.5) {
    // Once per cycle, a loose fountain of lights exhales and drifts back home.
    float cyc = mod(uTime, CYCLE);
    float age = cyc - 6.8 - aMeta.z;
    if (age < 0.0 || age > 7.2) alpha = 0.0;
    vec3 blow = whaleDeform(vec3(4.352, 0.95, 0.0), 0.18, 0.0, uTime);
    vec3 home = whaleDeform(aBase.xyz, s, 0.0, uTime);
    vec3 vel = vec3(aExtra.x, aExtra.y, aExtra.z);
    vec3 p = blow + vel * age + vec3(0.0, -0.60 * age * age, 0.0);
    p += vec3(sin(age * 1.7 + aMeta.w) * 0.24,
              cos(age * 1.3 + aMeta.w) * 0.16,
              sin(age * 1.1 + seed * 6.283) * 0.24);
    float k = smoothstep(1.8, 6.7, age);
    wp = mix(p, home, k);
    alpha *= smoothstep(0.0, 0.28, age) * (1.0 - smoothstep(6.3, 7.2, age));
    tilt = 0.22 * sin(uTime * 1.9 + aMeta.w);
    glow *= 1.15;
  } else if (uMode < 2.5) {
    // Tap on the canal: a fresh stream arcs up to join the whale.
    float age = uTime - aBase.w - aExtra.z;
    if (age < 0.0 || age > 6.0) alpha = 0.0;
    vec3 origin = aBase.xyz;
    vec3 home = whaleDeform(vec3(aMeta.z, aMeta.w, aExtra.x), aExtra.y, 0.0, uTime);
    float k = smoothstep(0.0, 2.4, age);
    wp = mix(origin, home, k);
    wp.y += 3.4 * sin(k * PI) * (0.70 + 0.45 * seed);
    wp.x += sin(k * PI) * (seed - 0.5) * 1.1;
    wp += vec3(sin(age * 2.0 + seed * 6.283), 0.0, cos(age * 1.7 + seed * 6.283))
        * 0.16 * (1.0 - k);
    alpha *= smoothstep(0.0, 0.20, age) * (1.0 - smoothstep(5.0, 6.0, age));
    tilt = 0.20 * sin(uTime * 2.2 + seed * 6.283);
    glow *= 1.55;
  } else if (uMode < 3.5) {
    // Small warm lantern held by the figure in the skiff.
    wp = aBase.xyz + vec3(0.0, 0.035 * sin(uTime * 1.4 + seed), 0.02 * sin(uTime * 1.1));
    tilt = 0.12 * sin(uTime * 1.4 + seed);
    glow = 1.35;
  } else if (uMode < 4.5) {
    // Patient viewer: the skiff's lantern drifts up and touches the whale's eye.
    float st = mod(uTime - 38.0, 52.0);
    if (uTime < 38.0 || st > 12.0) alpha = 0.0;
    float k = smoothstep(0.0, 9.5, st);
    vec3 start = vec3(4.67, 0.44, 3.48);
    vec3 eye = eyeHome(uTime);
    wp = mix(start, eye, k);
    wp += vec3(sin(st * 1.15) * 0.55, 2.3 * sin(k * PI), cos(st * 0.95) * 0.45)
        * sin(k * PI);
    alpha *= smoothstep(0.0, 0.6, st) * (1.0 - smoothstep(10.5, 12.0, st));
    glow = 1.8;
    tilt = 0.18 * sin(st * 1.5);
  } else {
    // Static warm lanterns glowing in the canal windows and along the quay.
    wp = aBase.xyz;
    glow = 1.35;
    tilt = 0.05 * sin(uTime * 1.1 + seed * 6.28);
  }

  if (alpha <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    vUv = aCorner;
    vTone = tone; vGlow = glow; vSeed = seed; vTilt = tilt; vRegion = region;
    vFacing = 1.0; vSocket = 0.0;
    return;
  }

  float scale = uGlowPass > 0.5 ? 2.05 : 1.0;
  vec3 worldPos = wp + uCamRight * (aCorner.x * size * scale)
                     + uCamUp * (aCorner.y * size * 1.32 * scale);
  if (uMirrorY > 0.5) worldPos.y = -worldPos.y * 0.24;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vUv = aCorner;
  vTone = tone;
  vAlpha = alpha;
  vGlow = glow;
  vSeed = seed;
  vTilt = tilt;
  vRegion = region;
}
`;

const LANTERN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vTone;
in float vAlpha;
in float vGlow;
in float vSeed;
in float vTilt;
in float vRegion;
in float vFacing;
in float vSocket;
uniform float uTime;
uniform float uGlowPass;
out vec4 fragColor;

void main() {
  if (vAlpha <= 0.001) discard;
  float c = cos(vTilt), s = sin(vTilt);
  vec2 p = vec2(c * vUv.x - s * vUv.y, s * vUv.x + c * vUv.y);
  p.y += 0.04;

  // Far-side lights are dimmer and deeper amber, drawing real 3D volume.
  float facing = smoothstep(-0.75, 0.55, vFacing);
  float bodyDim = mix(0.48, 1.0, facing);
  float tone = clamp(vTone + (1.0 - facing) * 0.16, 0.0, 1.0);
  vec3 ivory = vec3(1.00, 0.90, 0.66);
  vec3 honey = vec3(1.00, 0.58, 0.19);
  vec3 ember = vec3(0.88, 0.26, 0.07);
  vec3 paper = mix(mix(ivory, honey, smoothstep(0.0, 0.52, tone)),
                   ember, smoothstep(0.48, 1.0, tone));
  float flicker = 1.0 + 0.055 * sin(uTime * 3.1 + vSeed * 41.0)
                      + 0.035 * sin(uTime * 7.3 + vSeed * 19.0);

  if (uGlowPass > 0.5) {
    if (vSocket > 0.5) discard;
    float d = dot(p * vec2(0.95, 0.80), p * vec2(0.95, 0.80));
    float halo = exp(-d * 3.6) * 0.064 + exp(-d * 12.0) * 0.050;
    fragColor = vec4(paper * halo * vGlow * vAlpha * flicker * bodyDim, 1.0);
    return;
  }

  // Delicate paper shade: rounded superellipse with tapered ends, ribs and caps.
  float taper = 1.0 - 0.14 * abs(p.y);
  float q = pow(abs(p.x / (0.60 * taper)), 2.5) + pow(abs(p.y / 0.70), 2.5);
  bool topCap = p.y > 0.65 && p.y < 0.77 && abs(p.x) < 0.24 * taper;
  bool botCap = p.y < -0.66 && p.y > -0.78 && abs(p.x) < 0.24 * taper;
  bool string = p.y >= 0.76 && p.y < 0.98 && abs(p.x) < 0.022;
  if (q > 1.0 && !topCap && !botCap && !string) discard;

  if (vSocket > 0.5) {
    fragColor = vec4(vec3(0.012, 0.020, 0.040), 0.96);
    return;
  }

  float shade = smoothstep(1.0, 0.18, q);
  float core = exp(-dot(p * vec2(1.25, 1.05), p * vec2(1.25, 1.05)) * 4.2);
  float ribs = pow(abs(sin(asin(clamp(p.x / (0.60 * taper), -0.99, 0.99)) * 7.0)), 22.0);
  float hoops = exp(-pow((fract((p.y + 0.70) / 0.34) - 0.5) * 20.0, 2.0)) * 0.16;

  vec3 col = paper * (0.36 + 0.42 * shade) * flicker;
  col += vec3(1.0, 0.86, 0.56) * core * (0.34 + 0.14 * vGlow);
  col *= (1.0 - 0.58 * ribs - hoops);

  // Dark wooden caps and a fine hanging thread.
  if (topCap || botCap) col = vec3(0.12, 0.075, 0.055) + paper * core * 0.14;
  if (string) col = vec3(0.16, 0.11, 0.08);

  if (vRegion > 3.5) col += vec3(0.34, 0.28, 0.14) * core; // eye lanterns
  fragColor = vec4(col * min(vGlow, 2.2) * bodyDim, vAlpha);
}
`;

const ARCH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
layout(location=3) in float aMat;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uIsSkiff;
uniform float uMirrorY;
uniform vec3 uSkiffOffset;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vCol;
out float vMat;
void main() {
  vec3 p = aPos;
  if (uIsSkiff > 0.5) {
    float ca = cos(-0.42), sa = sin(-0.42);
    p = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca) + uSkiffOffset;
    p.y += 0.038 * sin(uTime * 1.4 + 0.5) + 0.014 * sin(uTime * 2.3);
    p.z += 0.025 * sin(uTime * 1.1);
  }
  if (uMirrorY > 0.5) p.y = -p.y * 0.24;
  vWorld = p;
  vNrm = aNrm;
  vCol = aCol;
  vMat = aMat;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

const ARCH_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNrm;
in vec3 vCol;
in float vMat;
uniform vec3 uCamPos;
uniform float uTime;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 col = vCol;
  vec3 p = vWorld;
  vec3 N = normalize(vNrm);

  if (vMat > 0.5 && vMat < 1.5) {
    // Curved canal roof tiles.
    float row = floor(p.z * 2.6);
    float tx = fract(p.x * 3.4 + row * 0.5);
    float tz = fract(p.z * 2.6);
    float tile = smoothstep(0.05, 0.18, tx) * smoothstep(0.05, 0.18, tz);
    col *= 0.62 + 0.55 * tile;
    col += vec3(0.018, 0.030, 0.055) * sin(p.x * 9.0 + row) * 0.5;
  } else if (vMat > 1.5 && vMat < 2.5) {
    // Weathered dressed stone courses.
    float row = floor(p.y * 2.4);
    float bx = fract((p.x + p.z) * 0.85 + row * 0.5);
    float by = fract(p.y * 2.4);
    float mortar = smoothstep(0.03, 0.10, bx) * smoothstep(0.03, 0.10, by);
    col *= 0.72 + 0.34 * mortar;
    col *= 0.92 + 0.16 * hash(floor(vec2((p.x + p.z) * 0.85, p.y * 2.4)));
  } else if (vMat < 0.5) {
    col *= 0.90 + 0.18 * hash(floor(p.xy * 1.5));
  } else if (vMat > 2.5 && vMat < 3.5) {
    float flick = 1.0 + 0.05 * sin(uTime * 2.3 + p.x * 3.0);
    col *= 1.25 * flick;
  }

  // Blue-hour sky light plus a faint warm bounce from the lantern whale.
  float sky = 0.55 + 0.45 * max(N.y, 0.0);
  float warm = exp(-length(p - vec3(0.0, 5.0, 0.0)) * 0.055)
             * max(dot(N, normalize(vec3(0.0, 0.8, 0.6))), 0.0);
  col = col * sky + vec3(0.22, 0.105, 0.035) * warm * 0.22;

  // Deep blue atmospheric perspective.
  float fog = smoothstep(11.0, 48.0, length(uCamPos - p));
  col = mix(col, vec3(0.115, 0.190, 0.310), fog * 0.78);
  fragColor = vec4(col, 1.0);
}
`;

const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform sampler2D uReflect;
uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec4 uTaps[6]; // x, z, birth, strength
out vec4 fragColor;

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  vec2 grad = vec2(0.0);

  // Layered canal swells and fine wind ripples.
  const vec2 d0 = vec2(0.94, 0.34);
  const vec2 d1 = vec2(0.72, -0.69);
  const vec2 d2 = vec2(0.28, 0.96);
  const vec2 d3 = vec2(-0.55, 0.84);
  grad += d0 * (0.058 * 0.72 * cos(dot(p, d0) * 0.72 + t * 0.85));
  grad += d1 * (0.042 * 1.15 * cos(dot(p, d1) * 1.15 - t * 1.05));
  grad += d2 * (0.024 * 2.35 * cos(dot(p, d2) * 2.35 + t * 1.55));
  grad += d3 * (0.014 * 4.10 * cos(dot(p, d3) * 4.10 - t * 2.10));
  grad += vec2(0.008, 0.005) * 7.0 * cos(dot(p, vec2(0.9, 0.4)) * 7.0 + t * 2.6);

  // Tactile expanding rings where the viewer tapped the canal.
  for (int i = 0; i < 6; i++) {
    if (uTaps[i].w <= 0.001) continue;
    vec2 d = p - uTaps[i].xy;
    float r = length(d);
    float age = t - uTaps[i].z;
    float front = age * 2.1;
    float ring = sin((r - front) * 8.5) * exp(-abs(r - front) * 1.4)
               * exp(-age * 0.55) * uTaps[i].w;
    grad += (d / max(r, 0.05)) * ring * 0.28;
  }

  vec3 N = normalize(vec3(-grad.x * 0.72, 1.0, -grad.y * 0.72));
  vec3 V = normalize(uCamPos - vWorld);
  float fres = 0.20 + 0.72 * pow(1.0 - max(dot(N, V), 0.0), 3.0);

  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 distort = vec2(N.x, N.z) * 0.048;

  // Broken ribbons of amber: wave-masked, horizontally smeared planar reflection.
  vec2 ruv = uv;
  vec3 refl = vec3(0.0);
  float wsum = 0.0;
  float band = sin(dot(p, vec2(0.76, 0.65)) * 2.1 + t * 0.85);
  float ribbonMask = 0.18 + 0.82 * smoothstep(-0.28, 0.42, band + grad.x * 2.6);
  for (int i = -4; i <= 4; i++) {
    float fi = float(i);
    vec2 duv = ruv + distort + vec2(fi * 0.0170, -abs(fi) * 0.0038);
    vec4 s = texture(uReflect, clamp(duv, 0.001, 0.999));
    float w = exp(-fi * fi * 0.18) * (0.60 + 0.40 * sin(fi * 1.15 + t * 0.9));
    refl += s.rgb * s.a * w;
    wsum += w;
  }
  refl /= max(wsum, 0.01);
  float amber = max(refl.r - refl.b * 0.80, 0.0);

  float dist = length(p - uCamPos.xz);
  float fog = 1.0 - exp(-dist * 0.015);
  vec3 nearBlue = vec3(0.025, 0.058, 0.112);
  vec3 farBlue  = vec3(0.100, 0.170, 0.285);
  vec3 base = mix(nearBlue, farBlue, fog);

  vec3 col = base * (0.90 + 0.12 * fres) + refl * 1.55 * fres;
  col += vec3(1.0, 0.56, 0.19) * amber * 1.35 * ribbonMask * fres;
  col += vec3(0.18, 0.26, 0.42) * pow(max(dot(reflect(-normalize(vec3(0.55, 0.35, -0.75)), N), V), 0.0), 48.0) * 0.14;

  // Tap ripples catch a little blue sky light on their crests.
  float ringLight = clamp(length(grad) * 0.75 - 0.10, 0.0, 1.0);
  col += vec3(0.22, 0.33, 0.48) * ringLight * 1.10;

  col = mix(col, vec3(0.105, 0.175, 0.290), smoothstep(28.0, 68.0, dist) * 0.85);
  fragColor = vec4(col, 1.0);
}
`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  fragColor = vec4(c * smoothstep(0.42, 0.95, l), 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.2308).rgb + texture(uTex, vUv - uDir * 3.2308).rgb) * 0.070270;
  fragColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uTime;
out vec4 fragColor;

void main() {
  vec3 c = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * 0.42;
  // Gentle filmic shoulder so hot cores stay warm instead of clipping harshly.
  c = c / (1.0 + c * 0.55);
  c = pow(max(c, 0.0), vec3(0.96));
  vec2 q = vUv - 0.5;
  float vig = 1.0 - dot(q, q) * 0.42;
  c *= vig;
  float grain = fract(sin(dot(gl_FragCoord.xy + uTime * 17.0, vec2(12.9898, 78.233))) * 43758.5453);
  c += (grain - 0.5) * 0.008;
  fragColor = vec4(c, 1.0);
}
`;
