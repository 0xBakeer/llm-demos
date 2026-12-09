// shaders.js — all GLSL ES 3.00 sources. Explicit precision qualifiers everywhere.

export const FS_QUAD = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  fragColor = vec4(uv, 0.0, 1.0);
}`;

// ————— gallery backdrop (screen-space gradient) —————
export const VS_BG = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = uv;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.9999, 1.0);
}`;

export const FS_BG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uGlowCol;        // theme sun tint for the backdrop glow
uniform vec3 uSunDirScreen;   // xy: sun screen position hint, z: intensity
uniform vec2 uRes;
out vec4 fragColor;
void main() {
  vec3 col = mix(uBottom, uTop, pow(vUv.y, 1.25));
  // soft warm glow where the sun sits in the frame — kept tight and faint
  // so the backdrop stays a serene gradient, never a blown-out white pool
  vec2 p = (vUv - uSunDirScreen.xy) * vec2(uRes.x / uRes.y, 1.0);
  float glow = exp(-dot(p, p) * 4.6) * uSunDirScreen.z;
  col += uGlowCol * glow * 0.10;
  // faint vertical panel seams — distant shoji screens
  float seam = smoothstep(0.006, 0.0, abs(fract(vUv.x * 9.0) - 0.5) - 0.494);
  col *= 1.0 - seam * 0.05 * (1.0 - vUv.y);
  fragColor = vec4(col, 1.0);
}`;

// ————— floor (travertine / alabaster, receives PCF shadows) —————
export const VS_FLOOR = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
out vec3 vWorld;
out vec3 vCam;
void main() {
  vWorld = aPos;
  vCam = aPos; // world space camera computed via uniform below
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

export const FS_FLOOR = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vCam;
uniform vec3 uCamPos;
uniform vec3 uFloorCol;
uniform vec3 uSunDir;      // direction TO the sun (normalized)
uniform vec3 uSunCol;
uniform vec3 uAmbient;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uExposure;
uniform mat4 uLightVP;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
uniform float uTime;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1, 0));
  float c = hash21(i + vec2(0, 1)), d = hash21(i + vec2(1, 1));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float shadowPCF(vec3 wp) {
  vec4 lp = uLightVP * vec4(wp, 1.0);
  vec3 proj = lp.xyz / lp.w;
  proj = proj * 0.5 + 0.5;
  if (proj.z >= 1.0) return 1.0;
  float bias = 0.0035;
  float s = 0.0;
  vec2 t = uShadowTexel;
  for (int i = -2; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) {
      s += texture(uShadow, vec3(proj.xy + vec2(float(i), float(j)) * t * 2.2, proj.z - bias));
    }
  }
  return s / 25.0;
}

void main() {
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);

  // travertine: broad tonal drift + fine grain + faint veining
  float grain = vnoise(vWorld.xz * 2.4) * 0.5 + vnoise(vWorld.xz * 9.0) * 0.25;
  float vein = vnoise(vec2(vWorld.x * 0.55 + vnoise(vWorld.xz * 0.8) * 2.0, vWorld.z * 2.2));
  vein = smoothstep(0.35, 0.75, vein) * 0.06;
  vec3 alb = uFloorCol * (0.94 + grain * 0.10 - vein);

  float ndl = max(dot(N, L), 0.0);
  float sh = shadowPCF(vWorld);
  sh = 0.50 + 0.50 * sh; // gallery shadows stay airy, never pitch black
  vec3 col = alb * (uAmbient * 0.55 + uSunCol * ndl * sh * 0.66);

  // gentle sheen toward camera for polished stone
  vec3 H = normalize(L + V);
  col += uSunCol * pow(max(dot(N, H), 0.0), 42.0) * sh * 0.10;

  // radial fade into fog so the gallery has no visible edge
  float d = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
  col = mix(col, uFogCol, clamp(fog, 0.0, 1.0));

  // per-theme exposure, gently rolled off so nothing clips to flat white
  col *= uExposure;
  float m = max(col.r, max(col.g, col.b));
  if (m > 0.85) {
    float over = m - 0.85;
    col *= (0.85 + 0.15 * (1.0 - exp(-over / 0.15))) / m;
  }

  fragColor = vec4(col, 1.0);
}`;

// ————— origami paper (two-sided, fibrous front / foil reverse) —————
export const VS_PAPER = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aInfo;   // x: seed, y: facet tint mix, z: crease glow, w: unused
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vInfo;
out vec4 vLightPos;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vInfo = aInfo;
  vLightPos = uLightVP * vec4(aPos, 1.0);
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

export const FS_PAPER = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vInfo;
in vec4 vLightPos;
uniform vec3 uCamPos;
uniform vec3 uFrontCol;
uniform vec3 uBackCol;
uniform vec3 uBackAltCol;
uniform float uBackSheen;
uniform vec3 uCreaseCol;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbient;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uExposure;
uniform float uTime;
uniform mat4 uLightVP;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1, 0));
  float c = hash21(i + vec2(0, 1)), d = hash21(i + vec2(1, 1));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// fibrous paper grain: stretched anisotropic noise
float paperFiber(vec2 p, float seed) {
  vec2 q = p * vec2(3.0, 26.0) + seed * 17.0;
  float f = vnoise(q) * 0.55 + vnoise(q * 3.7) * 0.3 + vnoise(q * 11.0) * 0.15;
  return f;
}

float shadowPCF(vec4 lp) {
  vec3 proj = lp.xyz / lp.w;
  proj = proj * 0.5 + 0.5;
  if (proj.z >= 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 1.0;
  float bias = 0.0028;
  float s = 0.0;
  vec2 t = uShadowTexel;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      s += texture(uShadow, vec3(proj.xy + vec2(float(i), float(j)) * t * 1.3, proj.z - bias));
    }
  }
  return s / 9.0;
}

void main() {
  float seed = vInfo.x;
  float tintMix = vInfo.y;
  float creaseGlow = vInfo.z;

  bool front = gl_FrontFacing;
  vec3 N = normalize(vNormal);
  if (!front) N = -N;

  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);

  // ——— albedo ———
  vec3 alb;
  float sheen = 0.0;
  if (front) {
    float fib = paperFiber(vWorld.xz * 1.7 + vWorld.yy * 0.9, seed);
    alb = uFrontCol * (0.94 + fib * 0.10);
    // faint warm mottling, like handmade paper
    alb *= 0.97 + 0.05 * vnoise(vWorld.xz * 0.6 + seed * 3.1);
    // per-facet tint alternation keeps the tessellation readable
    alb *= mix(vec3(1.0), vec3(1.05, 0.99, 0.90), tintMix);
  } else {
    vec3 back = mix(uBackCol, uBackAltCol, step(0.5, fract(seed * 7.31)));
    // brushed foil: fine directional streaks
    float brush = vnoise(vec2(dot(vWorld.xz, vec2(0.7, 0.7)) * 4.0, dot(vWorld.xy, vec2(-0.7, 0.7)) * 60.0) + seed * 5.0);
    alb = back * (0.88 + brush * 0.24);
    sheen = uBackSheen;
  }

  // ——— lighting ———
  float ndl = dot(N, L);
  float wrap = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);   // soft paper translucency wrap
  float sh = shadowPCF(vLightPos);

  vec3 diff = uSunCol * wrap * sh * (front ? 0.66 : 0.72);
  // hemispherical ambient: sky above, warm bounce below
  vec3 amb = mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) * uAmbient;
  // light through the sheet: thin paper glows when backlit
  float backlit = pow(clamp(-ndl, 0.0, 1.0), 1.5) * 0.28;
  vec3 trans = uSunCol * backlit * sh * vec3(1.0, 0.9, 0.72);

  vec3 col = alb * (amb + diff) + trans * alb;

  // specular: matte for paper front, anisotropic-ish sheen for foil reverse
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float specPow = mix(24.0, 90.0, sheen * 0.5);
  float spec = pow(ndh, specPow) * (0.05 + sheen * 0.5) * sh;
  // grazing-angle foil flash
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += uSunCol * spec;
  col += mix(vec3(0.0), uBackCol * 0.9 + uCreaseCol * 0.35, sheen) * fres * (front ? 0.10 : 0.42) * sh;

  // ——— crease bevel highlight ———
  // crisp luminous edge along fold boundaries; gated by the shadow term so
  // shaded facets never glow, and kept faint so ivory paper never blows out
  float pulse = 0.55 + 0.45 * sin(uTime * 2.2 + seed * 12.0);
  col += uCreaseCol * creaseGlow * (0.05 + 0.11 * pulse) * (0.45 + 0.55 * sh);

  // ——— fog ———
  float d = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
  col = mix(col, uFogCol, clamp(fog, 0.0, 1.0));

  // ——— exposure & highlight shoulder ———
  // per-theme exposure, then a soft knee above 0.82: luminous sheen and
  // gold-leaf flashes stay graded instead of clipping to flat white
  col *= uExposure;
  float m = max(col.r, max(col.g, col.b));
  if (m > 0.82) {
    float over = m - 0.82;
    col *= (0.82 + 0.18 * (1.0 - exp(-over / 0.18))) / m;
  }

  fragColor = vec4(col, 1.0);
}`;

// ————— crease blueprint overlay —————
export const VS_LINES = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;   // rgb + alpha (fold type encoded in alpha: >0.5 mountain)
uniform mat4 uProj;
uniform mat4 uView;
out vec3 vCol;
void main() {
  vCol = aCol.rgb;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

export const FS_LINES = `#version 300 es
precision highp float;
in vec3 vCol;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  fragColor = vec4(vCol, uAlpha);
}`;

// ————— depth-only pass (shadow map) —————
export const VS_DEPTH = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * vec4(aPos, 1.0);
}`;

export const FS_DEPTH = `#version 300 es
precision highp float;
void main() {
}`;

// ————— dust motes (additive points) —————
export const VS_MOTES = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aSeed;  // xyz: drift phase, w: size
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;
uniform vec3 uBeamAxis;   // direction toward the sun
uniform vec3 uBeamOrigin; // where the beam meets the floor
out float vGlow;
void main() {
  vec3 p = aPos;
  p.x += sin(uTime * 0.11 + aSeed.x * 6.28) * 0.55;
  p.y += sin(uTime * 0.07 + aSeed.y * 6.28) * 0.4 + mod(uTime * 0.05 + aSeed.z, 1.0) * 0.6;
  p.z += cos(uTime * 0.09 + aSeed.z * 6.28) * 0.55;
  vec4 vp = uView * vec4(p, 1.0);
  gl_Position = uProj * vp;
  float dist = -vp.z;
  gl_PointSize = clamp(aSeed.w * 170.0 / dist, 1.0, 4.5);
  // motes glow brightest where the sun rakes through the gallery air
  float beam = smoothstep(0.62, 0.985, dot(normalize(p - uBeamOrigin), normalize(uBeamAxis)));
  vGlow = (0.26 + beam * 0.9) * clamp(1.0 - dist / 46.0, 0.0, 1.0);
}`;

export const FS_MOTES = `#version 300 es
precision highp float;
in float vGlow;
uniform vec3 uMoteCol;
uniform float uMoteAlpha;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 3.0) * uMoteAlpha * vGlow;
  fragColor = vec4(uMoteCol * a, a);
}`;
