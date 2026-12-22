// WebGL2 GLSL 300 es shaders for The Skyward Marches.
// Linear lighting pipeline (sRGB decoded -> physical-feeling light/shadow/fog -> ACES filmic -> sRGB).
// Crafted for a lavish illustrated fantasy atlas aesthetic built from crisp colored blocks.

const COMMON_ATMOS = /* glsl */ `
vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linearToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 computeFog(vec3 color, vec3 worldPos, vec3 camPos, vec3 sunDir,
                vec3 fogColor, vec3 sunGlowColor, float fogDensity, vec3 cloudTint) {
  vec3 viewVec = worldPos - camPos;
  float dist = length(viewVec);
  vec3 V = viewVec / max(dist, 0.001);
  // Crisp foreground, luminous aerial perspective across miles of sky
  float heightFactor = exp(-max(worldPos.y + 65.0, 0.0) * 0.0042);
  float distFog = 1.0 - exp(-pow(max(dist - 90.0, 0.0) * fogDensity, 1.25));
  float mistLayer = smoothstep(-105.0, -182.0, worldPos.y);
  float f = clamp(distFog * (0.68 + 0.36 * heightFactor), 0.0, 0.86);
  float sunAmt = pow(max(dot(V, sunDir), 0.0), 5.0);
  vec3 fc = mix(fogColor, sunGlowColor, sunAmt * 0.42);
  fc = mix(fc, cloudTint, mistLayer * 0.52);
  float abyssBlend = mistLayer * 0.38 * smoothstep(80.0, 420.0, dist);
  return mix(color, fc, clamp(f + abyssBlend, 0.0, 0.90));
}
`;

export const SHADOW_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec4 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
uniform vec3 uOrigin;
uniform float uScale;
void main() {
  vec4 wp = uModel * vec4(uOrigin + aPos.xyz * uScale, 1.0);
  gl_Position = uLightVP * wp;
}
`;

export const SHADOW_FS = /* glsl */ `#version 300 es
precision mediump float;
void main() {}
`;

export const VOXEL_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec4 aPos;     // xyz local voxel, w packed (matClass | emissive<<4)
layout(location = 1) in vec4 aNormAO;  // xyz normal (-1..1), w ao (0..127)
layout(location = 2) in vec4 aColor;   // rgba normalized 0..1 (sRGB!)

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform vec3 uOrigin;
uniform float uScale;
uniform float uTime;

out vec3 vWorldPos;
out vec3 vLocalPos;
out vec3 vNormal;
out vec3 vColor;
out float vAlpha;
out float vAO;
out float vEmissive;
flat out int vMatClass;
out vec4 vShadowCoord;

void main() {
  int packed = int(aPos.w + 0.5);
  int matClass = packed & 15;
  float emissive = float((packed >> 4) & 255) / 255.0;

  vec3 lp = aPos.xyz;
  vec3 worldBase = (uModel * vec4(uOrigin + lp * uScale, 1.0)).xyz;
  if (matClass == 6 && aNormAO.y > 0.5) {
    worldBase.y += sin(worldBase.x * 0.45 + uTime * 2.1) * 0.08 + cos(worldBase.z * 0.52 - uTime * 1.6) * 0.07;
  }

  vec3 N = normalize(uNormalMat * aNormAO.xyz);
  vec4 shadowPos = uLightVP * vec4(worldBase + N * 0.55, 1.0);

  vWorldPos = worldBase;
  vLocalPos = lp;
  vNormal = N;
  vColor = aColor.rgb;
  vAlpha = aColor.a;
  float rawAO = clamp(aNormAO.w / 127.0, 0.0, 1.0);
  // Sculptural AO with lifted blue-hour floor so shadowed rock & caves never crush black
  vAO = mix(0.42, 1.0, pow(rawAO, 1.05));
  vEmissive = emissive;
  vMatClass = matClass;
  vShadowCoord = shadowPos;

  gl_Position = uVP * vec4(worldBase, 1.0);
}
`;

export const VOXEL_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vLocalPos;
in vec3 vNormal;
in vec3 vColor;
in float vAlpha;
in float vAO;
in float vEmissive;
flat in int vMatClass;
in vec4 vShadowCoord;

uniform sampler2D uShadowMap;
uniform vec2 uShadowTexel;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uFogColor;
uniform vec3 uSunGlowColor;
uniform vec3 uCloudTint;
uniform float uFogDensity;
uniform float uTime;
uniform float uNightFactor;
uniform float uShadowsEnabled;

out vec4 fragColor;

${COMMON_ATMOS}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float sampleShadow(vec4 sc, float ndotl) {
  if (uShadowsEnabled < 0.5) return 1.0;
  vec3 proj = sc.xyz / max(sc.w, 0.0001);
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z > 0.999) {
    return 1.0;
  }
  float bias = max(0.0022 * (1.0 - ndotl), 0.0006);
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * uShadowTexel).r;
      sum += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  float s = sum / 9.0;
  float edge = max(abs(proj.x - 0.5), abs(proj.y - 0.5));
  return mix(s, 1.0, smoothstep(0.42, 0.495, edge));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  float camDist = length(uCamPos - vWorldPos);

  vec3 an = abs(N);
  vec2 faceUV;
  if (an.y > 0.6) faceUV = vLocalPos.xz;
  else if (an.x > 0.6) faceUV = vLocalPos.zy;
  else faceUV = vLocalPos.xy;

  vec3 cell = floor(vLocalPos - N * 0.006);
  vec2 fuv = fract(faceUV);
  float cellRand = hash31(cell);
  float detailFade = 1.0 - smoothstep(105.0, 290.0, camDist);

  // CRITICAL: decode sRGB palette color to true linear space before lighting!
  vec3 albedo = srgbToLinear(vColor);
  float specPower = 20.0;
  float specStrength = 0.03;
  float alpha = vAlpha;
  float emissiveBoost = 0.0;

  // Handcrafted per-voxel value variation
  albedo *= mix(1.0, 0.88 + cellRand * 0.24, 0.85);

  // Crisp subtle voxel bevel shading up close
  float edgeDist = min(min(fuv.x, 1.0 - fuv.x), min(fuv.y, 1.0 - fuv.y));
  float bevelDark = smoothstep(0.0, 0.085, edgeDist);
  float microShade = mix(1.0, 0.86 + 0.14 * bevelDark, detailFade * 0.78);

  if (vMatClass == 1) {
    // Ashlar ivory masonry: subtle warm coursed brick lines
    float mortar = smoothstep(0.0, 0.06, min(fuv.y, 1.0 - fuv.y));
    float course = step(0.5, fract(cell.y * 0.5));
    float jx = fract(fuv.x + course * 0.5);
    float vJoint = smoothstep(0.0, 0.05, min(jx, 1.0 - jx));
    microShade *= mix(1.0, 0.84 + 0.16 * min(mortar, vJoint), detailFade * 0.9);
    specStrength = 0.05;
  } else if (vMatClass == 2) {
    // Deep blue glazed tiled roofs: crisp overlapping shingle shadows & glossy sheen
    float tileY = fract(fuv.y * 2.0);
    float tileX = fract(fuv.x * 2.0 + step(0.5, fract(fuv.y)) * 0.5);
    float ridge = smoothstep(0.0, 0.24, tileY) * (0.90 + 0.14 * tileX);
    microShade *= mix(1.0, 0.76 + 0.30 * ridge, detailFade * 0.95);
    specPower = 44.0;
    specStrength = 0.32;
  } else if (vMatClass == 3) {
    // Grass, vines, leaves & blossom: soft painterly stipple
    float stip = hash31(vec3(floor(faceUV * 3.0), cell.y + cell.x));
    albedo *= mix(1.0, 0.84 + stip * 0.32, detailFade * 0.7);
    specStrength = 0.02;
  } else if (vMatClass == 4) {
    // Warm glowing windows & lanterns: dark wood frame + rich amber core
    float frame = step(0.12, fuv.x) * step(fuv.x, 0.88) * step(0.12, fuv.y) * step(fuv.y, 0.88);
    float crossMull = 1.0 - (smoothstep(0.44, 0.48, fuv.x) * smoothstep(0.56, 0.52, fuv.x) +
                             smoothstep(0.44, 0.48, fuv.y) * smoothstep(0.56, 0.52, fuv.y));
    float flicker = 0.94 + 0.06 * sin(uTime * 2.3 + cellRand * 40.0);
    vec3 warmCore = mix(albedo, vec3(1.0, 0.65, 0.16), 0.35 + 0.3 * (1.0 - fuv.y));
    vec3 frameCol = vec3(0.035, 0.02, 0.012);
    albedo = mix(frameCol, warmCore, mix(1.0, frame * clamp(crossMull, 0.18, 1.0), detailFade * 0.9));
    emissiveBoost = vEmissive * flicker * mix(0.85, 2.35, uNightFactor) * mix(1.0, frame, detailFade * 0.6);
    microShade = 1.0;
  } else if (vMatClass == 5) {
    // Sky-crystals, rune stone & Skyheart astral core
    float pulse = 0.88 + 0.2 * sin(uTime * 2.6 + cellRand * 18.0 + vWorldPos.y * 0.08);
    emissiveBoost = vEmissive * pulse * mix(1.15, 2.1, uNightFactor);
    specPower = 64.0;
    specStrength = 0.55;
  } else if (vMatClass == 6) {
    // Translucent rippling water with cerulean depth & sunlit foam sparkles
    vec2 wp = vWorldPos.xz * 0.26;
    float w1 = sin(wp.x * 2.2 + uTime * 1.9 + sin(wp.y * 1.5));
    float w2 = cos(wp.y * 2.8 - uTime * 1.5 + cos(wp.x * 1.8));
    float rip = (w1 + w2) * 0.5;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 skyRefl = mix(uFogColor, vec3(0.45, 0.72, 0.96), 0.45);
    albedo = mix(albedo * (0.9 + 0.2 * rip), skyRefl, fresnel * 0.52);
    float foam = smoothstep(0.62, 0.92, rip);
    albedo = mix(albedo, vec3(0.92, 0.97, 1.0), foam * 0.35);
    specPower = 96.0;
    specStrength = 0.85;
    alpha = clamp(vAlpha + fresnel * 0.16, 0.68, 0.95);
    microShade = 1.0;
  } else if (vMatClass == 7) {
    // Gold, brass, copper & mineral ore glints
    specPower = 52.0;
    specStrength = 0.68;
    emissiveBoost = vEmissive * 0.45;
  } else if (vMatClass == 8) {
    // Woven sails, banners, awnings & balloon canvas
    float weave = sin(faceUV.x * 22.0) * 0.03 + sin(faceUV.y * 22.0) * 0.03;
    albedo *= 1.0 + weave * detailFade;
    specStrength = 0.04;
  } else if (vMatClass == 9) {
    // Crisp alpine snow & ice glint
    float sparkle = pow(hash31(floor(vWorldPos * 2.4)), 14.0) * detailFade;
    albedo += vec3(0.28) * sparkle;
    specPower = 40.0;
    specStrength = 0.28;
  } else if (vMatClass == 10) {
    // Dark basalt
    specStrength = 0.10;
  }

  albedo *= microShade;

  // Directional key sun + crisp cool shadow contrast + luminous cloud bounce
  float ndotl = max(dot(N, uSunDir), 0.0);
  float wrap = clamp((dot(N, uSunDir) + 0.12) / 1.12, 0.0, 1.0);
  float shadow = ndotl > 0.001 ? sampleShadow(vShadowCoord, ndotl) : 0.0;
  vec3 sunLight = uSunColor * mix(ndotl, wrap, 0.12) * mix(0.05, 1.0, shadow);

  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, hemi) * vAO;

  // Subtle crisp warm rim against backlit silhouettes
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4) * (0.14 + 0.2 * (1.0 - uNightFactor));
  vec3 rimLight = uSunGlowColor * rim * (0.3 + 0.7 * max(dot(-V, uSunDir), 0.0));

  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), specPower) * specStrength * shadow * (1.0 - uNightFactor * 0.65);

  vec3 color = albedo * (ambient + sunLight) + uSunColor * spec + rimLight * vAO * 0.12;

  // Subtle sunlit subsurface glow through airship sails & blossom trees
  if (vMatClass == 8 || (vMatClass == 3 && vColor.r > vColor.g * 1.18)) {
    float back = pow(max(dot(-V, uSunDir), 0.0), 2.5);
    color += albedo * uSunColor * back * 0.22 * (1.0 - uNightFactor * 0.72);
  }

  // Emissive warm lights & astral crystals
  color += albedo * emissiveBoost;

  // Subtle depth tint for the under-world Sanctuary so cyan crystals feel magical!
  float underCave = smoothstep(-78.0, -108.0, vWorldPos.y);
  color = mix(color, color * vec3(0.76, 0.88, 1.08) + vec3(0.0, 0.025, 0.04) * vAO, underCave * 0.48 * (1.0 - uNightFactor * 0.6));

  // Atmospheric aerial perspective
  color = computeFog(color, vWorldPos, uCamPos, uSunDir, uFogColor, uSunGlowColor, uFogDensity, uCloudTint);

  // Subtle magical twilight tone for the under-world Skyheart Sanctum
  if (underCave > 0.01) {
    vec3 abyssMood = color * vec3(0.45, 0.62, 0.85) + vec3(0.0, 0.03, 0.05) * vAO + albedo * vEmissive * 1.1;
    color = mix(color, abyssMood, underCave * 0.65 * (1.0 - uNightFactor * 0.55));
  }

  // Filmic tone mapping + sRGB encode
  color = acesFilm(color);
  color = linearToSrgb(color);
  fragColor = vec4(color, alpha);
}
`;

export const SKY_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vNDC;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vNDC = p * 2.0 - 1.0;
  gl_Position = vec4(vNDC, 0.9999, 1.0);
}
`;

export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNDC;

uniform mat4 uInvVP;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uAbyssColor;
uniform vec3 uSunGlowColor;
uniform float uTime;
uniform float uNightFactor;

out vec4 fragColor;

${COMMON_ATMOS}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec4 farPt = uInvVP * vec4(vNDC, 1.0, 1.0);
  vec4 nearPt = uInvVP * vec4(vNDC, -1.0, 1.0);
  vec3 dir = normalize(farPt.xyz / farPt.w - nearPt.xyz / nearPt.w);

  float y = dir.y;
  vec3 sky;
  if (y >= 0.0) {
    float t1 = smoothstep(0.0, 0.24, y);
    float t2 = smoothstep(0.18, 0.78, y);
    sky = mix(uHorizonColor, uMidSkyColor, t1);
    sky = mix(sky, uZenithColor, t2);
  } else {
    sky = mix(uHorizonColor, uAbyssColor, smoothstep(0.0, -0.38, y));
  }

  // Luminous atmospheric Mie sun scatter + crisp disc
  float sunDot = dot(dir, normalize(uSunDir));
  float wideGlow = pow(max(sunDot, 0.0), 4.5) * 0.34;
  float tightGlow = pow(max(sunDot, 0.0), 56.0) * 0.58;
  float disc = smoothstep(0.9986, 0.9994, sunDot) * (1.0 - uNightFactor * 0.96);
  sky += uSunGlowColor * (wideGlow + tightGlow) * (1.0 - uNightFactor * 0.85);
  sky += vec3(2.1, 1.85, 1.4) * disc;

  // Delicate painted high cirrus wisps
  if (y > 0.02) {
    vec2 uv = dir.xz / (y + 0.18) * 1.55 + vec2(uTime * 0.008, -uTime * 0.003);
    float w1 = vnoise(uv * 1.8);
    float w2 = vnoise(uv * 4.1 + 4.1);
    float wisp = smoothstep(0.56, 0.88, w1 * 0.62 + w2 * 0.38) *
                 smoothstep(0.02, 0.20, y) * (1.0 - smoothstep(0.58, 0.92, y));
    vec3 wispCol = mix(vec3(0.92, 0.89, 0.84), uSunGlowColor * 1.3, pow(max(sunDot, 0.0), 3.0) * 0.55);
    sky = mix(sky, wispCol, wisp * mix(0.28, 0.08, uNightFactor));
  }

  // Flowing luminous turquoise aurora curtains & occasional shooting stars in Blue Hour & Night!
  float aurFade = smoothstep(0.28, 0.72, uNightFactor);
  if (aurFade > 0.01 && y > 0.02) {
    float az = atan(dir.z, dir.x);
    // Flowing multi-fold vertical ribbon curtains arching far behind the skyline
    float wave1 = sin(az * 3.8 + uTime * 0.16 + sin(az * 2.1 - uTime * 0.09) * 1.4);
    float wave2 = sin(az * 6.4 - uTime * 0.12 + cos(az * 3.2 + uTime * 0.07) * 1.1);
    float fold1 = exp(-pow((y - (0.28 + wave1 * 0.08)) * 5.2, 2.0));
    float fold2 = exp(-pow((y - (0.36 + wave2 * 0.06)) * 6.0, 2.0));
    float rays = 0.65 + 0.35 * sin(az * 42.0 + uTime * 0.6 + wave1 * 4.0);
    float backMask = smoothstep(0.02, 0.14, y) * smoothstep(0.84, 0.38, y);
    vec3 turq = vec3(0.08, 0.92, 0.80);
    vec3 aquaViolet = vec3(0.14, 0.56, 0.94);
    vec3 curtain = (turq * fold1 * 0.85 + mix(turq, aquaViolet, 0.45) * fold2 * 0.65) * rays * backMask;
    sky += curtain * aurFade * 0.68;

    // Occasional quiet shooting stars gliding diagonally across the deep sky!
    for (int m = 0; m < 2; m++) {
      float period = 7.5 + float(m) * 4.3;
      float phase = mod(uTime + float(m) * 3.9, period);
      if (phase < 1.35) {
        float t = phase / 1.35;
        vec2 head = vec2(
          mix(-0.85 + float(m) * 0.42, 0.25 + float(m) * 0.38, t),
          mix(0.62 + float(m) * 0.08, 0.24 + float(m) * 0.04, t)
        );
        vec2 tail = head - vec2(0.16, -0.075);
        vec2 p = vec2(az / 3.14159, y);
        vec2 pa = p - tail, ba = head - tail;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(pa - ba * h);
        float streak = smoothstep(0.008, 0.001, d) * h * sin(t * 3.14159);
        sky += vec3(1.1, 1.5, 1.65) * streak * aurFade * 1.4;
      }
    }
  }

  // Stars fade in strictly after twilight dusk (prevents daytime/dusk polka dots!)
  float starFade = smoothstep(0.56, 0.92, uNightFactor);
  if (starFade > 0.01 && y > -0.04) {
    vec2 sp = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * 88.0;
    vec2 id = floor(sp);
    float r = hash21(id);
    if (r > 0.968) {
      vec2 f = fract(sp) - 0.5;
      float tw = 0.6 + 0.4 * sin(uTime * 2.4 + r * 90.0);
      float star = smoothstep(0.20, 0.02, length(f)) * tw;
      sky += mix(vec3(0.72, 0.85, 1.0), vec3(1.0, 0.85, 0.62), fract(r * 37.0)) * star * starFade * smoothstep(-0.02, 0.18, y) * 1.4;
    }
    vec3 moonDir = normalize(vec3(-0.55, 0.42, -0.72));
    float md = dot(dir, moonDir);
    if (md > 0.996) {
      float mDisc = smoothstep(0.9982, 0.9986, md);
      vec3 cutDir = normalize(moonDir + vec3(0.032, 0.015, 0.0));
      float cut = smoothstep(0.9984, 0.9988, dot(dir, cutDir));
      sky += vec3(1.5, 1.55, 1.7) * max(0.0, mDisc - cut * 0.95) * starFade;
    }
    sky += vec3(0.14, 0.24, 0.48) * pow(max(md, 0.0), 18.0) * starFade * 0.45;
  }

  fragColor = vec4(linearToSrgb(acesFilm(sky)), 1.0);
}
`;

export const CLOUD_SEA_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uVP;
uniform float uTime;
uniform vec2 uOffset;
uniform float uLayerY;
uniform float uLayerSeed;
out vec3 vWorldPos;
out float vWave;

void main() {
  vec2 xz = aPos + uOffset;
  float s = uLayerSeed;
  float h = sin(xz.x * (0.0085 + s * 0.002) + uTime * (0.09 + s * 0.03) + s * 3.1) * 11.0
          + cos(xz.y * (0.011 + s * 0.002) - uTime * (0.065 + s * 0.02) + s * 1.7) * 9.0
          + sin((xz.x + xz.y) * 0.019 + uTime * 0.11 + s) * 4.5;
  vec3 wp = vec3(xz.x, uLayerY + h, xz.y);
  vWorldPos = wp;
  vWave = h;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const CLOUD_SEA_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorldPos;
in float vWave;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uFogColor;
uniform vec3 uSunGlowColor;
uniform vec3 uCloudTint;
uniform float uFogDensity;
uniform float uTime;
uniform float uLayerSeed;
uniform float uLayerCut;   // 0 = opaque base ocean, >0 = gapped upper parallax deck
uniform float uNightFactor;
out vec4 fragColor;

${COMMON_ATMOS}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbmCloud(vec2 uv) {
  float a = n2(uv) * 0.52;
  float b = n2(uv * 2.3 + 3.7) * 0.28;
  float c = n2(uv * 5.2 + 8.3) * 0.14;
  float d = n2(uv * 10.6 + 1.9) * 0.06;
  // Crisp sculpted billowing cumulus crests instead of blurry blobs
  return smoothstep(0.18, 0.88, a + b + c + d);
}

void main() {
  float speed = 0.011 + uLayerSeed * 0.008;
  vec2 drift = vec2(uTime * speed, -uTime * (0.004 + uLayerSeed * 0.003));
  vec2 uv = vWorldPos.xz * (0.0052 + uLayerSeed * 0.0022) + drift + uLayerSeed * 7.3;

  float billows = fbmCloud(uv);
  // Wide natural sky gaps directly under Highspire/Skyheart & scattered ocean breaks so spires show & diving works!
  float heroGap = smoothstep(42.0, 145.0, length(vWorldPos.xz - vec2(0.0, 8.0)));
  float density = billows;
  float alpha = 1.0;
  if (uLayerCut > 0.01) {
    float cut = mix(0.60, uLayerCut, heroGap);
    alpha = smoothstep(cut - 0.10, cut + 0.18, billows);
    if (alpha < 0.02) discard;
    // Softly fade upper deck right around camera so diving straight through feels airy & seamless
    float camClear = smoothstep(14.0, 52.0, length(vWorldPos - uCamPos));
    alpha *= camClear * 0.88;
  }

  // Directional self-shadowing: sample sunward height for golden sunlit tops & cool shadow pockets!
  vec2 sunStep = normalize(uSunDir.xz + vec2(0.001, 0.0)) * 0.085;
  float sunBillow = fbmCloud(uv + sunStep);
  float litSlope = clamp((billows - sunBillow) * 4.2 + 0.56, 0.0, 1.0);
  float crest = clamp(billows * 0.62 + (vWave * 0.025 + 0.42) * 0.38, 0.0, 1.0);
  float topLight = clamp(litSlope * 0.65 + crest * 0.52, 0.0, 1.0);

  // Cool cerulean/violet pockets of shadow vs warm honey-golden cloud tops
  vec3 coolPocket = mix(uSkyAmbient * 0.78, vec3(0.14, 0.24, 0.48), mix(0.28, 0.52, uNightFactor));
  vec3 goldenTop = mix(uCloudTint * 1.08, uSunColor * 0.92, mix(0.46, 0.24, uNightFactor));
  vec3 col = mix(coolPocket, goldenTop, smoothstep(0.16, 0.92, topLight));
  // Subtle warm silver lining glow at thin gap edges
  if (uLayerCut > 0.01) {
    float rim = (1.0 - smoothstep(0.0, 0.55, alpha)) * 0.45;
    col += uSunGlowColor * rim * (0.45 + 0.55 * (1.0 - uNightFactor));
  }

  float dist = length(vWorldPos - uCamPos);
  vec3 V = normalize(vWorldPos - uCamPos);
  float sunScatter = pow(max(dot(V, uSunDir), 0.0), 5.0);
  col += uSunGlowColor * sunScatter * mix(0.28, 0.10, uNightFactor);
  // Crisp near-to-mid color, gentle distant atlas haze into horizon
  col = mix(col, mix(uFogColor, uSunGlowColor * 0.85, sunScatter * 0.45), smoothstep(380.0, 1850.0, dist) * 0.82);

  fragColor = vec4(linearToSrgb(acesFilm(col)), alpha);
}
`;

export const CLOUD_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aCol;
uniform mat4 uVP;
uniform vec3 uShift;
out vec3 vWorldPos;
out vec3 vNorm;
out vec3 vCol;
void main() {
  vec3 p = aPos + uShift;
  vWorldPos = p;
  vNorm = aNorm;
  vCol = aCol;
  gl_Position = uVP * vec4(p, 1.0);
}
`;

export const CLOUD_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec3 vCol;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uFogColor;
uniform vec3 uSunGlowColor;
uniform vec3 uCloudTint;
uniform float uFogDensity;
uniform float uNightFactor;
out vec4 fragColor;

${COMMON_ATMOS}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);
  float wrap = clamp((dot(N, uSunDir) + 0.42) / 1.42, 0.0, 1.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0) * 0.22;
  vec3 shadowTone = mix(uSkyAmbient * 0.85, uCloudTint * 0.52, 0.42);
  vec3 litTone = mix(uCloudTint * 0.96, uSunColor * 0.92, 0.40);
  vec3 base = srgbToLinear(vCol);
  vec3 col = base * mix(shadowTone, litTone, wrap) + uSunGlowColor * back * (1.0 - uNightFactor * 0.75);
  col = computeFog(col, vWorldPos, uCamPos, uSunDir, uFogColor, uSunGlowColor, uFogDensity * 0.78, uCloudTint);
  fragColor = vec4(linearToSrgb(acesFilm(col)), 0.92);
}
`;

export const WATERFALL_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
uniform mat4 uVP;
out vec3 vWorldPos;
out vec2 vUV;
void main() {
  vWorldPos = aPos;
  vUV = aUV;
  gl_Position = uVP * vec4(aPos, 1.0);
}
`;

export const WATERFALL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec2 vUV;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform vec3 uSunGlowColor;
uniform vec3 uCloudTint;
uniform float uFogDensity;
uniform float uTime;
out vec4 fragColor;

${COMMON_ATMOS}

void main() {
  // Three scrolling turbulent foam cascades dissolving brightly into cloud spray!
  float s1 = sin(vUV.x * 16.0 + sin(vUV.y * 9.0 - uTime * 4.2)) * 0.5 + 0.5;
  float s2 = sin(vUV.x * 32.0 - uTime * 0.55 + cos(vUV.y * 22.0 + uTime * 7.1)) * 0.5 + 0.5;
  float s3 = sin(vUV.x * 50.0 + sin(vUV.y * 38.0 - uTime * 9.4)) * 0.5 + 0.5;
  float streak = smoothstep(0.24, 0.86, s1 * 0.46 + s2 * 0.34 + s3 * 0.20);
  float lipFoam = smoothstep(0.88, 1.0, vUV.y);
  // Wide billowing white mist-foam apron toward the bottom where water crashes into clouds!
  float mistZone = smoothstep(0.36, 0.05, vUV.y);
  float bottomFade = smoothstep(0.0, 0.22, vUV.y);
  float edgeNoise = (s1 - 0.5) * 0.14;
  float edgeFade = smoothstep(0.0, 0.16, vUV.x + edgeNoise) * smoothstep(1.0, 0.84, vUV.x + edgeNoise);

  vec3 turquoise = vec3(0.08, 0.50, 0.78);
  vec3 whiteFoam = vec3(0.95, 0.98, 1.0);
  vec3 col = mix(turquoise, whiteFoam, clamp(streak * 0.68 + lipFoam * 0.92 + mistZone * 0.72, 0.0, 1.0));
  vec3 lightLift = mix(vec3(0.55, 0.70, 0.92), max(uSunColor * 0.95, vec3(0.85)), 0.72);
  col *= lightLift;
  // Blend softly toward bright luminous mist near the bottom so it never reads as a gray smudge
  col = mix(col, max(uCloudTint * 1.15, vec3(0.75, 0.82, 0.92)), mistZone * 0.55);
  col = computeFog(col, vWorldPos, uCamPos, uSunDir, uFogColor, uSunGlowColor, uFogDensity * 0.75, uCloudTint);
  float alpha = bottomFade * (0.72 + 0.24 * edgeFade + 0.22 * streak) * clamp(edgeFade + 0.24, 0.0, 1.0);
  fragColor = vec4(linearToSrgb(acesFilm(col)), clamp(alpha, 0.0, 0.96));
}
`;

export const FLAG_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aQuad;
layout(location = 1) in vec3 aAnchor;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aMeta;
uniform mat4 uVP;
uniform float uTime;
out vec3 vColor;
out float vWave;
void main() {
  float sz = aMeta.x;
  float ph = aMeta.y;
  float u = aQuad.x;
  float taper = mix(1.0, 0.32, u);
  float wave = sin(u * 6.5 - uTime * 4.4 + ph) * u * sz * 1.15;
  float lift = cos(u * 4.2 - uTime * 3.1 + ph) * u * sz * 0.28;
  vec3 wp = aAnchor + vec3(u * 5.6 * sz, aQuad.y * 2.1 * sz * taper + lift, wave);
  vColor = aColor;
  vWave = wave;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const FLAG_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vColor;
in float vWave;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
out vec4 fragColor;
${COMMON_ATMOS}
void main() {
  float shade = clamp(0.84 + vWave * 0.16, 0.55, 1.2);
  vec3 col = srgbToLinear(vColor) * mix(uSkyAmbient, uSunColor, 0.68) * shade;
  fragColor = vec4(linearToSrgb(acesFilm(col)), 1.0);
}
`;

export const SPRITE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aCenter;
layout(location = 2) in vec4 aColorAlpha;
layout(location = 3) in float aSize;
uniform mat4 uVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec2 vUV;
out vec4 vCol;
void main() {
  vec3 wp = aCenter + (uCamRight * aCorner.x + uCamUp * aCorner.y) * aSize;
  vUV = aCorner * 0.5 + 0.5;
  vCol = aColorAlpha;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vCol;
out vec4 fragColor;
void main() {
  float d = length(vUV - 0.5) * 2.0;
  float falloff = pow(max(0.0, 1.0 - d), 2.1);
  if (falloff < 0.01) discard;
  fragColor = vec4(vCol.rgb, vCol.a * falloff);
}
`;

export const BIRD_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aLocal;
layout(location = 1) in vec3 aPos;
layout(location = 2) in vec2 aYawFlap;
layout(location = 3) in float aScale;
uniform mat4 uVP;
out float vShade;
void main() {
  float flap = sin(aYawFlap.y) * abs(aLocal.z) * 0.9;
  vec3 lp = vec3(aLocal.x, aLocal.y + flap, aLocal.z) * aScale;
  float cy = cos(aYawFlap.x), sy = sin(aYawFlap.x);
  vec3 wp = aPos + vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);
  vShade = 0.72 + abs(aLocal.z) * 0.16;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const BIRD_FS = /* glsl */ `#version 300 es
precision highp float;
in float vShade;
uniform vec3 uSunColor;
out vec4 fragColor;
void main() {
  vec3 col = mix(vec3(0.06, 0.08, 0.12), uSunColor * 0.45, 0.25) * vShade;
  fragColor = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}
`;
