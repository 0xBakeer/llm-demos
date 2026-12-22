// GLSL ES 3.00 Shaders and Curated Paper/Lighting Themes

export const THEMES = {
  kintsugi: {
    id: 'kintsugi',
    // True linear-space values (post-ACES + 1/2.2 gamma produces luminous warm Kyoto gallery)
    bgTop: [0.56, 0.50, 0.41],
    bgBottom: [0.76, 0.69, 0.57],
    floorColor: [0.64, 0.56, 0.45],
    floorVein: [0.46, 0.39, 0.30],
    sunColor: [1.0, 0.87, 0.64],
    sunIntensity: 1.95,
    sunDir: [-0.62, 0.54, 0.57],
    skyColor: [0.68, 0.64, 0.58],
    groundBounce: [0.48, 0.36, 0.21],
    ambientStrength: 0.34,
    fogColor: [0.70, 0.63, 0.52],
    fogDensity: 0.015,
    paperFront: [0.88, 0.82, 0.69], // Warm luminous ivory Washi
    paperFrontRough: 0.90,
    paperBackA: [0.78, 0.50, 0.11], // Rich brushed 24k gold leaf
    paperBackB: [0.92, 0.66, 0.21], // Warm champagne antique gold
    backMetal: 0.90,
    backRough: 0.22,
    creaseGold: [1.0, 0.78, 0.30],
    creaseGoldMix: 0.78,
    pulseColor: [1.0, 0.82, 0.34],
    translucency: [0.96, 0.72, 0.34],
    beamColor: [1.0, 0.84, 0.52],
    beamOpacity: 0.048,
    moteColor: [1.0, 0.84, 0.46],
    shadowTint: [0.22, 0.17, 0.12],
    shadowStrength: 0.62,
    edgeTint: [0.24, 0.17, 0.08],
    blueprintMountain: [0.72, 0.10, 0.05],
    blueprintValley: [0.05, 0.18, 0.52],
    blueprintBorder: [0.18, 0.14, 0.10],
    bounceGlow: [0.88, 0.58, 0.18],
    exposure: 0.96,
    isDark: 0.0,
  },
  washi: {
    id: 'washi',
    bgTop: [0.49, 0.55, 0.64],
    bgBottom: [0.71, 0.73, 0.74],
    floorColor: [0.62, 0.62, 0.60],
    floorVein: [0.45, 0.47, 0.49],
    sunColor: [1.0, 0.94, 0.85],
    sunIntensity: 1.88,
    sunDir: [-0.56, 0.58, 0.59],
    skyColor: [0.58, 0.66, 0.78],
    groundBounce: [0.44, 0.38, 0.34],
    ambientStrength: 0.36,
    fogColor: [0.66, 0.68, 0.70],
    fogDensity: 0.015,
    paperFront: [0.90, 0.88, 0.82], // Crisp off-white kozo Washi
    paperFrontRough: 0.92,
    paperBackA: [0.58, 0.055, 0.038], // Deep lacquer vermilion
    paperBackB: [0.025, 0.075, 0.24], // Deep botanical indigo
    backMetal: 0.16,
    backRough: 0.30,
    creaseGold: [0.88, 0.78, 0.62],
    creaseGoldMix: 0.26,
    pulseColor: [0.92, 0.22, 0.14],
    translucency: [0.95, 0.62, 0.48],
    beamColor: [1.0, 0.94, 0.84],
    beamOpacity: 0.042,
    moteColor: [0.98, 0.88, 0.72],
    shadowTint: [0.14, 0.17, 0.25],
    shadowStrength: 0.58,
    edgeTint: [0.11, 0.13, 0.18],
    blueprintMountain: [0.74, 0.07, 0.04],
    blueprintValley: [0.04, 0.17, 0.58],
    blueprintBorder: [0.12, 0.14, 0.18],
    bounceGlow: [0.68, 0.18, 0.14],
    exposure: 0.96,
    isDark: 0.0,
  },
  obsidian: {
    id: 'obsidian',
    bgTop: [0.008, 0.011, 0.018],
    bgBottom: [0.032, 0.042, 0.062],
    floorColor: [0.026, 0.032, 0.045],
    floorVein: [0.058, 0.072, 0.095],
    sunColor: [0.82, 0.93, 1.0],
    sunIntensity: 2.35,
    sunDir: [-0.58, 0.60, 0.55],
    skyColor: [0.13, 0.19, 0.29],
    groundBounce: [0.045, 0.065, 0.098],
    ambientStrength: 0.24,
    fogColor: [0.022, 0.028, 0.042],
    fogDensity: 0.022,
    paperFront: [0.038, 0.043, 0.055], // Deep matte charcoal sumi paper
    paperFrontRough: 0.86,
    paperBackA: [0.68, 0.76, 0.86], // Luminous brushed silver foil
    paperBackB: [0.22, 0.58, 0.78], // Pale icy cyan anodized foil
    backMetal: 0.95,
    backRough: 0.19,
    creaseGold: [0.62, 0.86, 1.0],
    creaseGoldMix: 0.72,
    pulseColor: [0.38, 0.82, 1.0],
    translucency: [0.16, 0.34, 0.52],
    beamColor: [0.56, 0.80, 1.0],
    beamOpacity: 0.075,
    moteColor: [0.70, 0.90, 1.0],
    shadowTint: [0.005, 0.008, 0.015],
    shadowStrength: 0.78,
    edgeTint: [0.30, 0.45, 0.58],
    blueprintMountain: [1.0, 0.22, 0.16],
    blueprintValley: [0.18, 0.58, 1.0],
    blueprintBorder: [0.52, 0.62, 0.72],
    bounceGlow: [0.24, 0.58, 0.82],
    exposure: 1.06,
    isDark: 1.0,
  },
};

export const SHADOW_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightViewProj;
void main() {
  gl_Position = uLightViewProj * vec4(aPos, 1.0);
}
`;

export const SHADOW_FRAG = `#version 300 es
precision highp float;
void main() {
  // Depth written automatically
}
`;

const COMMON_GLSL = `
vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float sampleShadowPCF(sampler2DShadow shadowMap, vec4 lightClip, float texelSize, float bias) {
  vec3 proj = lightClip.xyz / lightClip.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
    return 1.0;
  }
  float d = proj.z - bias;
  // Soft 9-tap Poisson-ish disc with hardware bilinear PCF per tap
  vec2 offs[9];
  offs[0] = vec2( 0.00,  0.00);
  offs[1] = vec2(-1.25, -0.55);
  offs[2] = vec2( 1.25,  0.55);
  offs[3] = vec2(-0.55,  1.25);
  offs[4] = vec2( 0.55, -1.25);
  offs[5] = vec2(-1.95,  0.90);
  offs[6] = vec2( 1.95, -0.90);
  offs[7] = vec2( 0.90,  1.95);
  offs[8] = vec2(-0.90, -1.95);

  float sum = 0.0;
  for (int i = 0; i < 9; i++) {
    sum += texture(shadowMap, vec3(proj.xy + offs[i] * texelSize, d));
  }
  return sum / 9.0;
}
`;

export const GALLERY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aKind; // 0 = floor, 1 = curved gallery wall

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vKind;
out vec4 vLightClip;

void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  vUv = aUv;
  vKind = aKind;
  vLightClip = uLightViewProj * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const GALLERY_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

uniform sampler2DShadow uShadowMap;
uniform float uShadowTexel;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uBgTop;
uniform vec3 uBgBottom;
uniform vec3 uFloorColor;
uniform vec3 uFloorVein;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uShadowTint;
uniform float uShadowStrength;
uniform vec3 uBounceGlow;
uniform float uIsDark;
uniform float uExposure;
uniform vec3 uSculptureCenter;
uniform float uBounceRadius;
uniform float uTime;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vKind;
in vec4 vLightClip;

out vec4 fragColor;

${COMMON_GLSL}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float dist = length(uCamPos - vWorldPos);

  vec3 col;
  if (vKind < 0.5) {
    // Pale travertine / warm alabaster gallery floor
    vec2 fp = vWorldPos.xz;
    float largeVein = fbm(fp * vec2(0.28, 0.82) + vec2(3.1, -1.7));
    float fineVein = fbm(fp * vec2(0.95, 2.8) + largeVein * 1.4);
    float pores = noise2(fp * 26.0) * 0.035;
    float veinMix = smoothstep(0.32, 0.78, largeVein * 0.65 + fineVein * 0.35);
    vec3 stone = mix(uFloorColor, uFloorVein, veinMix * 0.62) - pores * mix(0.28, 0.08, uIsDark);

    // Subtle Kyoto stone slab joints
    vec2 slabUv = fp / 3.6;
    vec2 tileId = floor(slabUv);
    vec2 cell = abs(fract(slabUv) - 0.5);
    float tileVar = (hash21(tileId) - 0.5) * 0.025;
    float seam = smoothstep(0.493, 0.499, max(cell.x, cell.y));
    stone += tileVar;
    stone = mix(stone, stone * mix(0.84, 0.58, uIsDark), seam * 0.65);

    // Soft window sun pool falling diagonally across the gallery floor
    vec2 poolCenter = vec2(-1.6, 0.2);
    float pool = exp(-dot(fp - poolCenter, (fp - poolCenter) * vec2(0.022, 0.035)));
    float shadow = sampleShadowPCF(uShadowMap, vLightClip, uShadowTexel, 0.0011);

    float ndl = max(dot(N, L), 0.0);
    vec3 sunTerm = uSunColor * (0.58 + 0.42 * uSunIntensity) * ndl * (0.48 + 0.56 * pool);
    vec3 lit = stone * (mix(0.46, 0.22, uIsDark) + sunTerm * mix(0.22, 1.0, shadow));

    // Apply rich tinted architectural shadow
    float shadowMask = (1.0 - shadow) * uShadowStrength;
    lit = mix(lit, stone * uShadowTint * mix(1.45, 0.85, uIsDark), shadowMask * mix(0.72, 0.88, uIsDark));

    // Subtle warm bounced gold/foil radiance beneath the floating origami sculpture
    float dSc = length(fp - uSculptureCenter.xz) / max(uBounceRadius, 2.0);
    float bounce = exp(-dSc * dSc * 1.45) * (0.35 + 0.65 * shadow);
    lit += uBounceGlow * bounce * mix(0.085, 0.16, uIsDark);

    // Soft specular sheen on honed travertine stone
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), mix(34.0, 52.0, uIsDark));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    lit += uSunColor * spec * shadow * mix(0.05, 0.14, uIsDark);
    lit += mix(uBgBottom, uBounceGlow, 0.25) * fres * mix(0.05, 0.12, uIsDark);

    // Seamless Kyoto museum infinity cyclorama fade into horizon wall!
    float rFloor = length(fp);
    float coveFade = smoothstep(11.5, 22.2, rFloor);
    col = mix(lit, uBgBottom, coveFade);
  } else {
    // Seamless luminous curved architectural cyclorama wall
    float h = clamp(vWorldPos.y / 22.0, 0.0, 1.0);
    vec3 grad = mix(uBgBottom, uBgTop, smoothstep(0.04, 0.78, h));

    // Subtle architectural shoji daylight wash on the left-rear gallery wall
    float angle = atan(vWorldPos.z, vWorldPos.x);
    float windowWash = exp(-pow(angle + 2.15, 2.0) * 2.4) * smoothstep(0.05, 0.45, h) * (1.0 - smoothstep(0.72, 1.0, h));
    float verticalMullion = 0.88 + 0.12 * smoothstep(0.05, 0.2, abs(sin(angle * 18.0)));
    float bandSlat = 0.94 + 0.06 * smoothstep(0.04, 0.22, abs(sin(vWorldPos.y * 1.4)));
    float drift = 0.96 + 0.04 * sin(uTime * 0.22 + vWorldPos.x * 0.1);
    grad += uSunColor * windowWash * verticalMullion * bandSlat * drift * mix(0.14, 0.20, uIsDark);

    // Very soft plaster grain
    float plaster = (noise2(vWorldPos.xy * 1.8) - 0.5) * 0.010;
    grad += plaster;

    col = grad;
  }

  // Atmospheric gallery depth haze (gentle on foreground, soft on horizon)
  float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45));
  col = mix(col, uFogColor, clamp(fogAmt * 0.45, 0.0, 0.62));

  // Subtle screen-edge dark gallery vignette in Obsidian mode, warm airy fade in daylight
  col *= uExposure;
  col = acesToneMap(col);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;

export const PAPER_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aEdgeDist; // barycentric mask; >0.5 encodes interior diagonal
layout(location = 4) in vec3 aMeta;     // x: foldSharpness, y: pieceHash, z: backTintMix

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec3 vEdgeDist;
out vec3 vMeta;
out vec4 vLightClip;

void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  vUv = aUv;
  vEdgeDist = aEdgeDist;
  vMeta = aMeta;
  vLightClip = uLightViewProj * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const PAPER_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

uniform sampler2DShadow uShadowMap;
uniform float uShadowTexel;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyColor;
uniform vec3 uGroundBounce;
uniform float uAmbientStrength;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uPaperFront;
uniform float uPaperFrontRough;
uniform vec3 uPaperBackA;
uniform vec3 uPaperBackB;
uniform float uBackMetal;
uniform float uBackRough;
uniform vec3 uCreaseGold;
uniform float uCreaseGoldMix;
uniform vec3 uPulseColor;
uniform vec3 uTranslucency;
uniform vec3 uEdgeTint;
uniform float uIsDark;
uniform float uExposure;

uniform vec3 uPulseOrigin;
uniform float uPulseRadius;
uniform float uPulseStrength;
uniform vec3 uPointerPos;
uniform float uPointerStrength;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec3 vEdgeDist;
in vec3 vMeta;
in vec4 vLightClip;

out vec4 fragColor;

${COMMON_GLSL}

void main() {
  vec3 rawN = normalize(vNormal);
  bool frontFace = gl_FrontFacing;
  vec3 N = frontFace ? rawN : -rawN;
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 Lfill = normalize(vec3(0.62, 0.34, -0.71));
  float dist = length(uCamPos - vWorldPos);

  // Procedural kozo Washi paper fibers (locked to paper UVs!)
  vec2 uv = vUv * 24.0 + vMeta.y * 13.7;
  float fiberA = noise2(vec2(uv.x * 1.4, uv.y * 9.2));
  float fiberB = noise2(vec2(uv.x * 8.6 + 2.3, uv.y * 1.3));
  float grain = fbm(uv * 0.65);
  float fleck = smoothstep(0.90, 0.96, noise2(uv * 2.1 + 7.1));
  float paperTex = mix(grain, (fiberA + fiberB) * 0.5, 0.55);

  // Fine normal perturbation from paper fibers
  vec3 tangent = normalize(cross(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), N));
  vec3 bitangent = cross(N, tangent);
  float bumpAmt = frontFace ? 0.045 : mix(0.038, 0.025, uBackMetal);
  N = normalize(N + (tangent * (fiberA - 0.5) + bitangent * (fiberB - 0.5)) * bumpAmt);

  // Real fold edge distance (interior quad diagonals carry large offset so they stay hidden)
  float minEdge = min(vEdgeDist.x, min(vEdgeDist.y, vEdgeDist.z));
  float edgeWidth = max(fwidth(minEdge) * 0.92, 0.0018);
  float creaseMask = 1.0 - smoothstep(0.0, edgeWidth * 1.45, minEdge);
  float innerAO = smoothstep(0.0, 0.11, minEdge);

  // Soft self-shadowing across folded pleats and cranes
  float shadow = sampleShadowPCF(uShadowMap, vLightClip, uShadowTexel, 0.0024);
  float ndlRaw = dot(N, L);
  float ndl = max(ndlRaw, 0.0);
  float wrapNdl = max((ndlRaw + 0.14) / 1.14, 0.0);
  float ndlFill = max(dot(N, Lfill), 0.0);
  float ndv = max(dot(N, V), 0.001);

  // Environment hemisphere reflection gradient
  vec3 R = reflect(-V, N);
  float hemi = 0.5 + 0.5 * N.y;
  float reflHemi = 0.5 + 0.5 * R.y;
  vec3 ambientEnv = mix(uGroundBounce, uSkyColor, hemi);
  vec3 reflEnv = mix(uGroundBounce * 0.85, uSkyColor * 1.18, smoothstep(0.05, 0.95, reflHemi));
  // Subtle gallery window highlight reflected on metallic foil
  float winSpec = pow(max(dot(R, normalize(vec3(-0.72, 0.45, 0.52))), 0.0), 10.0);
  reflEnv += uSunColor * winSpec * 0.72;

  vec3 baseColor;
  vec3 finalLit;

  if (frontFace) {
    // Matte luminous fibrous Washi paper front
    vec3 tintVar = mix(vec3(0.97, 0.96, 0.94), vec3(1.02, 1.0, 0.97), vMeta.y);
    baseColor = uPaperFront * tintVar * (0.94 + 0.11 * paperTex);
    baseColor = mix(baseColor, baseColor * mix(0.84, 1.35, uIsDark), fleck * 0.18);

    // Subtle crease recess occlusion on folded valleys
    float foldOcc = mix(0.84, 1.0, innerAO) * (1.0 - vMeta.x * 0.08 * (1.0 - innerAO));
    baseColor *= foldOcc;

    vec3 diff = baseColor * (
      uSunColor * uSunIntensity * wrapNdl * (0.34 + 0.66 * shadow) +
      uSkyColor * ndlFill * 0.28 +
      ambientEnv * uAmbientStrength
    );

    // Delicate paper subsurface translucency when morning sunlight hits the back
    float backLight = pow(max(dot(V, -L), 0.0), 2.6) * max(-ndlRaw + 0.25, 0.0);
    float sideGlow = pow(1.0 - ndv, 2.2) * 0.28;
    vec3 sss = uTranslucency * (backLight * 0.62 + sideGlow * 0.22) * uSunIntensity * (0.35 + 0.65 * shadow);

    // Soft matte Fresnel sheen on paper fibers
    vec3 H = normalize(L + V);
    float matteSpec = pow(max(dot(N, H), 0.0), 16.0) * (1.0 - uPaperFrontRough * 0.65);
    float fres = pow(1.0 - ndv, 4.0) * 0.12;
    vec3 spec = uSunColor * matteSpec * 0.22 * shadow + ambientEnv * fres;

    finalLit = diff + sss + spec;
  } else {
    // Rich contrasting reverse face: brushed gold leaf / vermilion & indigo lacquer / silver-cyan foil
    vec3 backPalette = mix(uPaperBackA, uPaperBackB, clamp(vMeta.z + (vMeta.y - 0.5) * 0.18, 0.0, 1.0));
    float brushStreak = 0.88 + 0.22 * noise2(vec2(vUv.x * 38.0 + vMeta.y * 5.0, vUv.y * 3.5));
    backPalette *= mix(0.92 + 0.14 * paperTex, brushStreak, uBackMetal);

    // Anisotropic-like brushed highlight for metallic leaf
    float metal = uBackMetal;
    vec3 F0 = mix(vec3(0.045), backPalette, metal);
    float fres = pow(1.0 - ndv, 5.0);
    vec3 F = F0 + (max(vec3(1.0 - uBackRough), F0) - F0) * fres;

    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float roughExp = mix(110.0, 18.0, uBackRough);
    float specD = pow(ndh, roughExp) * (roughExp * 0.045 + 0.35);

    vec3 Hfill = normalize(Lfill + V);
    float specFill = pow(max(dot(N, Hfill), 0.0), roughExp * 0.55) * 0.45;

    // Slight anisotropic streak shimmer along V-axis
    float aniso = pow(1.0 - abs(dot(H, tangent)), 6.0) * metal * 0.22;

    vec3 kd = (1.0 - F) * (1.0 - metal * 0.82);
    vec3 diff = kd * backPalette * (
      uSunColor * uSunIntensity * wrapNdl * (0.36 + 0.64 * shadow) +
      ambientEnv * (uAmbientStrength * 1.15) +
      uSkyColor * ndlFill * 0.26
    );
    vec3 spec = F * (
      uSunColor * uSunIntensity * (specD + aniso) * (0.38 + 0.62 * shadow) +
      uSkyColor * specFill +
      reflEnv * mix(0.28, 0.92, metal)
    );

    // Slight lacquer/foil edge rim glint
    float foldShade = mix(0.87, 1.0, innerAO);
    finalLit = (diff + spec) * foldShade;
  }

  // Crisp beveled crease edge highlight along every true origami fold!
  float bevelLit = 0.58 + 0.42 * max(dot(rawN, L), 0.0) + 0.50 * pow(1.0 - ndv, 2.2);
  vec3 creaseColor = mix(mix(uEdgeTint, uCreaseGold, uCreaseGoldMix), uCreaseGold * 1.18, creaseMask * 0.65);
  finalLit = mix(finalLit, creaseColor * bevelLit * (0.58 + 0.36 * uSunIntensity * 0.55), creaseMask * mix(0.42, 0.56, uIsDark));

  // Travelling Harmonic Fold Wave Pulse golden/cyan sheen
  if (uPulseStrength > 0.001) {
    float pd = length(vWorldPos.xz - uPulseOrigin.xz);
    float ring = exp(-pow((pd - uPulseRadius) / 1.15, 2.0)) * uPulseStrength;
    float edgeBoost = mix(0.32, 1.35, creaseMask);
    finalLit += uPulseColor * ring * edgeBoost * (0.42 + 0.58 * (frontFace ? 0.65 : 1.0));
  }

  // Soft warm cursor-proximity light bloom on nearby facets
  if (uPointerStrength > 0.001) {
    float ptrDist = length(vWorldPos - uPointerPos);
    float ptrGlow = exp(-ptrDist * ptrDist * 0.14) * uPointerStrength;
    finalLit += uCreaseGold * ptrGlow * mix(0.08, 0.24, creaseMask);
  }

  // Subtle aerial gallery haze
  float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
  finalLit = mix(finalLit, uFogColor, clamp(fogAmt * 0.35, 0.0, 0.45));

  finalLit *= uExposure;
  finalLit = acesToneMap(finalLit);
  finalLit = pow(finalLit, vec3(1.0 / 2.2));
  fragColor = vec4(finalLit, 1.0);
}
`;

export const CREASE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in float aType; // +1 mountain, -1 valley, 0 border
layout(location = 2) in float aSeq;  // distance along crease for subtle dashed valley styling

uniform mat4 uViewProj;
out float vType;
out float vSeq;

void main() {
  vType = aType;
  vSeq = aSeq;
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  // Subtle depth bias toward camera so crisp blueprint lines never z-fight
  clip.z -= 0.00055 * clip.w;
  gl_Position = clip;
}
`;

export const CREASE_FRAG = `#version 300 es
precision highp float;

uniform vec3 uMountainColor;
uniform vec3 uValleyColor;
uniform vec3 uBorderColor;
uniform float uAlpha;

in float vType;
in float vSeq;

out vec4 fragColor;

void main() {
  vec3 col;
  float alpha = uAlpha;
  if (vType > 0.5) {
    // Mountain fold: crisp solid vermilion line
    col = uMountainColor;
  } else if (vType < -0.5) {
    // Valley fold: cobalt architectural dashed crease line
    float dash = smoothstep(0.32, 0.42, fract(vSeq * 4.5));
    if (dash < 0.25) discard;
    col = uValleyColor;
    alpha *= 0.92;
  } else {
    col = uBorderColor;
    alpha *= 0.72;
  }
  fragColor = vec4(col, alpha);
}
`;

export const BEAM_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
uniform mat4 uViewProj;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const BEAM_FRAG = `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
in vec2 vUv;
out vec4 fragColor;
void main() {
  float across = sin(vUv.x * 3.14159265);
  across = pow(max(across, 0.0), 2.1);
  float along = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
  float shimmer = 0.88 + 0.12 * sin(vUv.x * 9.0 + uTime * 0.25);
  float a = across * along * shimmer * uOpacity;
  fragColor = vec4(uColor * a, a);
}
`;

export const MOTE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in float aSeed;

uniform mat4 uViewProj;
uniform float uPixelRatio;
uniform float uTime;

out float vAlpha;

void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  float dist = max(clip.w, 1.0);
  gl_PointSize = clamp((aSize * uPixelRatio * 28.0) / dist, 1.5, 11.0);
  float twinkle = 0.55 + 0.45 * sin(uTime * 1.15 + aSeed * 19.3);
  vAlpha = twinkle * smoothstep(28.0, 4.0, dist);
}
`;

export const MOTE_FRAG = `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
in float vAlpha;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = dot(c, c);
  if (r > 0.25) discard;
  float soft = pow(max(1.0 - r * 4.0, 0.0), 2.2);
  float a = soft * vAlpha * uOpacity;
  fragColor = vec4(uColor * a, a);
}
`;
