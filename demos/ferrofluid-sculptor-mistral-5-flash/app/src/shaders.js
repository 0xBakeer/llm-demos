const COMMON = `
#define PI 3.141592653589793
#define TAU 6.283185307179586
#define MAX_SPIKES 37
#define MAX_ORBS 6
#define MAX_DROPLETS 10

float saturate(float x) { return clamp(x, 0.0, 1.0); }

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float smax(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(b, a, h) + k * h * (1.0 - h);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 toneMap(vec3 c) {
  c = aces(c * 1.12);
  return pow(c, vec3(1.0 / 2.2));
}

vec3 thinFilm(float cosTheta, float thickness) {
  float n = 1.42;
  float sinT2 = (1.0 - cosTheta * cosTheta) / (n * n);
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float opd = 2.0 * n * thickness * cosT;
  vec3 lambda = vec3(680.0, 550.0, 440.0);
  vec3 phase = TAU * opd / lambda;
  return 0.5 + 0.5 * cos(phase);
}

vec3 envColor(vec3 rd) {
  rd = normalize(rd);
  float y = rd.y;
  vec3 col = mix(vec3(0.0006, 0.0008, 0.0014), vec3(0.002, 0.003, 0.005), smoothstep(-0.6, 0.85, y));
  col += vec3(0.002, 0.004, 0.007) * exp(-abs(y) * 9.0);

  if (y > 0.015) {
    vec2 q = rd.xz / y;

    // Three narrow horizon softboxes: cool, neutral and warm reflection bands.
    float s0a = 1.0 - smoothstep(0.008, 0.030, abs(abs(q.y) - 1.55));
    float s0b = 1.0 - smoothstep(0.008, 0.030, abs(abs(q.y) - 1.88));
    float s0c = 1.0 - smoothstep(0.008, 0.030, abs(abs(q.y) - 2.22));
    // Overhead strips: sharp highlights on the spikes and visible in the room.
    float s1 = (1.0 - smoothstep(0.05, 0.16, abs(q.y - 0.42))) * (1.0 - smoothstep(1.8, 2.8, abs(q.x)));
    float s2 = (1.0 - smoothstep(0.02, 0.07, abs(q.y + 0.62))) * (1.0 - smoothstep(1.6, 2.4, abs(q.x)));
    float s3 = (1.0 - smoothstep(0.015, 0.05, abs(q.x - 0.95))) * (1.0 - smoothstep(1.4, 2.1, abs(q.y)));

    col += vec3(0.75, 0.90, 1.0) * s0a * 0.8;
    col += vec3(1.0, 0.98, 0.94) * s0b * 1.2;
    col += vec3(1.0, 0.78, 0.55) * s0c * 0.7;
    col += vec3(1.0, 0.98, 0.94) * s1 * 2.4;
    col += vec3(0.45, 0.78, 1.0) * s2 * 1.5;
    col += vec3(1.0, 0.62, 0.28) * s3 * 1.1;
  }

  vec3 cyanDir = normalize(vec3(-0.75, 0.28, -0.6));
  vec3 goldDir = normalize(vec3(0.8, 0.2, -0.55));
  col += vec3(0.02, 0.22, 0.45) * pow(max(dot(rd, cyanDir), 0.0), 26.0) * 0.18;
  col += vec3(0.55, 0.22, 0.05) * pow(max(dot(rd, goldDir), 0.0), 24.0) * 0.22;
  col += vec3(0.006, 0.009, 0.014) * pow(max(y, 0.0), 4.0) * 0.25;
  return col;
}
`;

export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Constant-index unrolling avoids a dynamic uniform-array indexing bug in
// some ANGLE/Metal fragment shader paths.
const SPIKE_LOOP = Array.from({ length: 37 }, (_, i) => `
  {
    vec4 s = uSpikes[${i}];
    if (s.z > 0.001 && s.w > 0.001) {
      vec4 tilt = uSpikeTilt[${i}];
      float sh = spikeHeight(p, s, tilt);
      h = smax(h, sh, mix(0.16, 0.05, uSharpness));
    }
  }
`).join("\n");

const ORB_LOOP = Array.from({ length: 6 }, (_, i) => `
  {
    if (uOrbCount > ${i}) {
      vec4 o = uOrbs[${i}];
      vec4 info = uOrbInfo[${i}];
      float bridge = info.y;
      if (bridge > 0.01) {
        float br = mix(0.032, 0.072, bridge) * (0.8 + 0.2 * sin(uFieldTime * 2.0 + info.z));
        vec4 s = vec4(o.x, o.z, max(o.y, 0.2), br);
        vec4 tilt = vec4(0.0, 0.0, 0.0, 1.0);
        float bh = spikeHeight(p, s, tilt);
        h = smax(h, bh, 0.07);
      }
    }
  }
`).join("\n");

export const HEIGHTMAP_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec2 vUv;
out vec4 outColor;

${COMMON}

uniform vec2 uHeightMapSize;
uniform float uWorldSize;
uniform float uHeightScale;
uniform float uTime;
uniform float uFieldTime;
uniform int uMode;
uniform float uFieldStrength;
uniform float uSharpness;
uniform float uSurge;
uniform vec3 uPointer;
uniform float uPointerActive;
uniform vec4 uSpikes[MAX_SPIKES];
uniform vec4 uSpikeTilt[MAX_SPIKES];
uniform int uSpikeCount;
uniform vec4 uOrbs[MAX_ORBS];
uniform vec4 uOrbInfo[MAX_ORBS];
uniform int uOrbCount;

float poolBaseHeight(vec2 p) {
  float r = length(p);
  float inside = 1.0 - smoothstep(2.24, 2.36, r);
  float mt = (r - 2.14) / 0.13;
  float meniscus = 0.055 * exp(-mt * mt);
  float t = uFieldTime;
  float wave = 0.0;

  if (uMode == 0) {
    wave = 0.004 * sin(r * 6.0 - t * 1.8) * exp(-r * 0.5);
    wave += 0.003 * sin(p.x * 4.0 + t * 1.2) * sin(p.y * 4.0 - t * 1.0);
  } else if (uMode == 1) {
    float a = atan(p.y, p.x);
    wave = 0.012 * sin(r * 6.0 - a * 3.5 - t * 3.0) * exp(-r * 0.35);
  } else if (uMode == 2) {
    wave = 0.003 * sin(p.x * 5.0 + t * 1.8) * sin(p.y * 5.0 - t * 1.8);
  } else {
    wave = 0.004 * sin(r * 6.0 - t * 1.4);
  }

  float st = (r - 1.0) * 0.55;
  wave += uSurge * 0.025 * sin(r * 14.0 - uTime * 8.0) * exp(-st * st);

  float base = 0.10 + (meniscus + wave) * inside;
  float pd = length(p - uPointer.xz);
  base += uPointerActive * 0.015 * exp(-pd * pd * 3.0) * sin(uFieldTime * 3.0);
  return base;
}

float spikeHeight(vec2 p, vec4 s, vec4 tilt) {
  vec2 base = s.xy;
  float h = s.z;
  float r = max(s.w, 0.001);
  vec2 lean = tilt.xy;
  float leanLen = length(lean);
  vec2 dir = leanLen > 0.0001 ? lean / leanLen : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 q = p - base;
  float along = dot(q, dir);
  float across = dot(q, perp);
  float cx = leanLen;
  float rx = r + leanLen * 0.6;
  float d;
  if (uMode == 2) {
    d = max(abs(along - cx) / max(rx, 0.001), abs(across) / r);
  } else {
    d = length(vec2((along - cx) / max(rx, 0.001), across / r));
  }
  float u = clamp(1.0 - d, 0.0, 1.0);
  float power = (uMode == 2) ? 1.0 : mix(1.0, 1.6, uSharpness);
  return h * pow(u, power);
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * (uWorldSize * 0.5);
  float r = length(p);
  float h = poolBaseHeight(p);

${SPIKE_LOOP}

${ORB_LOOP}

  float edge = 1.0 - smoothstep(2.30, 2.42, r);
  h *= edge;

  float v = clamp(h / uHeightScale, 0.0, 1.0) * 65535.0;
  float hi = floor(v / 256.0);
  float lo = v - hi * 256.0;
  outColor = vec4(hi / 255.0, lo / 255.0, clamp((h - 0.10) * 2.0, 0.0, 1.0), 1.0);
}
`;

const HEIGHT_SAMPLE = `
float decodeHeight(vec4 t) {
  float hi = floor(t.r * 255.0 + 0.5);
  float lo = floor(t.g * 255.0 + 0.5);
  return (hi * 256.0 + lo) / 65535.0 * uHeightScale;
}

float sampleHeight(vec2 uv) {
  vec2 texel = 1.0 / uHeightMapSize;
  vec2 p = clamp(uv, 0.0, 1.0) / texel - 0.5;
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 uv00 = (i + 0.5) * texel;
  vec2 uv10 = (i + vec2(1.0, 0.0) + 0.5) * texel;
  vec2 uv01 = (i + vec2(0.0, 1.0) + 0.5) * texel;
  vec2 uv11 = (i + vec2(1.0, 1.0) + 0.5) * texel;
  float h00 = decodeHeight(texture(uHeightMap, uv00));
  float h10 = decodeHeight(texture(uHeightMap, uv10));
  float h01 = decodeHeight(texture(uHeightMap, uv01));
  float h11 = decodeHeight(texture(uHeightMap, uv11));
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}
`;

export const POOL_VS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUv;

uniform mat4 uViewProj;
uniform sampler2D uHeightMap;
uniform vec2 uHeightMapSize;
uniform float uWorldSize;
uniform float uHeightScale;
uniform float uPoolScale;
uniform float uPoolYOffset;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAO;
out float vHeight;
out float vBlob;

${COMMON}
${HEIGHT_SAMPLE}

void main() {
  vec2 uv = aUv;
  float h = sampleHeight(uv);
  vec2 texel = 1.0 / uHeightMapSize;
  float hL = sampleHeight(uv - vec2(texel.x, 0.0));
  float hR = sampleHeight(uv + vec2(texel.x, 0.0));
  float hD = sampleHeight(uv - vec2(0.0, texel.y));
  float hU = sampleHeight(uv + vec2(0.0, texel.y));
  float worldPerTexel = uWorldSize / uHeightMapSize.x;
  vec3 n = normalize(vec3(hL - hR, 2.0 * worldPerTexel, hD - hU));

  float hAvg = 0.25 * (hL + hR + hD + hU);
  float cavity = clamp((hAvg - h) * 14.0, 0.0, 1.0);
  float ao = 1.0 - cavity * 0.65;

  float s = uPoolScale;
  vec3 worldPos = vec3(aPosition.x * s, h * s + uPoolYOffset, aPosition.z * s);

  vWorldPos = worldPos;
  vNormal = n;
  vUv = uv;
  vAO = ao;
  vHeight = h;
  vBlob = 0.0;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const WALL_VS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUv;
layout(location = 2) in float aTop;

uniform mat4 uViewProj;
uniform sampler2D uHeightMap;
uniform vec2 uHeightMapSize;
uniform float uWorldSize;
uniform float uHeightScale;
uniform float uPoolScale;
uniform float uPoolYOffset;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAO;
out float vHeight;
out float vBlob;

${COMMON}
${HEIGHT_SAMPLE}

void main() {
  float topH = sampleHeight(aUv);
  float y = mix(-0.12, topH, aTop);
  float s = uPoolScale;
  vec3 worldPos = vec3(aPosition.x * s, y * s + uPoolYOffset, aPosition.z * s);
  vec3 n = normalize(vec3(aPosition.x, 0.18, aPosition.z));

  vWorldPos = worldPos;
  vNormal = n;
  vUv = aUv;
  vAO = mix(0.55, 0.9, aTop);
  vHeight = y;
  vBlob = 0.0;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const BLOB_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPosition;

uniform mat4 uViewProj;
uniform vec3 uBlobCenter;
uniform float uBlobRadius;
uniform float uBlobSpikeAmp;
uniform float uBlobTime;
uniform float uFieldStrength;
uniform float uSharpness;
uniform float uLevitation;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAO;
out float vHeight;
out float vBlob;

${COMMON}

void main() {
  vec3 dir = normalize(aPosition);
  float grow = smoothstep(0.0, 1.0, uLevitation);
  float radius = uBlobRadius;
  vec3 grad = vec3(0.0);

  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float a = fi * 2.399963 + uBlobTime * 0.35;
    float b = acos(clamp(1.0 - 2.0 * (fi + 0.5) / 16.0, -1.0, 1.0));
    vec3 sd = vec3(sin(b) * cos(a), cos(b), sin(b) * sin(a));
    float d = max(dot(dir, sd), 0.0);
    float amp = uBlobSpikeAmp * (0.55 + 0.45 * sin(uBlobTime * 1.7 + fi * 1.3)) * (0.5 + uFieldStrength * 0.7);
    float exponent = mix(40.0, 110.0, uSharpness);
    float p = pow(d, exponent);
    radius += amp * p;
    grad += amp * exponent * pow(max(d, 0.0001), exponent - 1.0) * (sd - d * dir);
  }

  radius *= grow;
  grad *= grow;
  vec3 n = normalize(dir - grad / max(radius, 0.001));
  vec3 worldPos = uBlobCenter + dir * radius;

  vWorldPos = worldPos;
  vNormal = n;
  vUv = vec2(0.0);
  vAO = 0.75 + 0.25 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vHeight = radius;
  vBlob = 1.0;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const STANDARD_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAO;
out float vHeight;
out float vBlob;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  vAO = 1.0;
  vHeight = world.y;
  vBlob = 0.0;
  gl_Position = uViewProj * world;
}
`;

export const SURFACE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vAO;
in float vHeight;
in float vBlob;

uniform vec3 uCamPos;
uniform float uTime;
uniform float uFieldTime;
uniform int uSurfaceType;
uniform int uMaterial;
uniform float uPolarity;
uniform float uSurge;
uniform float uLevitation;

out vec4 outColor;

${COMMON}

vec3 shadeFluid(vec3 p, vec3 n, vec3 rd, float ao, float height) {
  vec3 V = -rd;
  float NdV = max(dot(n, V), 0.0);
  float fres = pow(1.0 - NdV, 5.0);
  vec3 R = reflect(rd, n);
  vec3 env = envColor(R);

  vec3 base;
  vec3 F0;
  vec3 envTint;
  vec3 rimCyan;
  vec3 rimGold;
  float rough;
  float irid;

  if (uMaterial == 0) {
    base = vec3(0.004, 0.006, 0.010);
    F0 = vec3(0.92);
    envTint = vec3(0.95, 0.98, 1.0);
    rimCyan = vec3(0.10, 0.52, 0.90);
    rimGold = vec3(0.95, 0.46, 0.14);
    rough = 0.035;
    irid = 0.06;
  } else if (uMaterial == 1) {
    base = vec3(0.018, 0.022, 0.030);
    F0 = vec3(0.80);
    envTint = vec3(0.90);
    rimCyan = vec3(0.18, 0.85, 0.95);
    rimGold = vec3(1.0, 0.48, 0.72);
    rough = 0.08;
    irid = 0.75;
  } else if (uMaterial == 2) {
    base = vec3(0.14, 0.075, 0.012);
    F0 = vec3(0.85, 0.55, 0.16);
    envTint = vec3(0.85, 0.65, 0.30);
    rimCyan = vec3(0.25, 0.55, 0.85);
    rimGold = vec3(1.0, 0.55, 0.12);
    rough = 0.16;
    irid = 0.12;
  } else {
    base = vec3(0.0015, 0.006, 0.030);
    F0 = vec3(0.45, 0.60, 0.85);
    envTint = vec3(0.18, 0.40, 0.85);
    rimCyan = vec3(0.05, 0.75, 1.0);
    rimGold = vec3(0.55, 0.35, 1.0);
    rough = 0.07;
    irid = 0.15;
  }

  vec3 film = vec3(1.0);
  if (irid > 0.001) {
    float thickness = 260.0
      + 150.0 * sin(p.x * 2.7 + p.z * 2.1 + uFieldTime * 0.35)
      + 110.0 * n.y
      + 70.0 * sin(p.y * 5.0 - uFieldTime * 0.5);
    film = thinFilm(NdV, thickness);
    env *= mix(vec3(1.0), film * 1.3, irid);
  }

  vec3 keyDir = normalize(vec3(-0.45, 0.85, 0.35));
  vec3 fillDir = normalize(vec3(0.75, 0.35, 0.25));
  vec3 rimDir = normalize(vec3(-0.2, 0.25, -0.9));
  vec3 Hk = normalize(keyDir + V);
  vec3 Hf = normalize(fillDir + V);
  vec3 Hr = normalize(rimDir + V);

  float specPower = mix(520.0, 90.0, rough);
  float sk = pow(max(dot(n, Hk), 0.0), specPower) * 2.5;
  float sm = pow(max(dot(n, Hk), 0.0), 64.0) * 1.0;
  float sb = pow(max(dot(n, Hk), 0.0), 16.0) * 0.18;
  float sf = pow(max(dot(n, Hf), 0.0), specPower * 0.55) * 0.9;
  float sfm = pow(max(dot(n, Hf), 0.0), 48.0) * 0.3;
  float sr = pow(max(dot(n, Hr), 0.0), specPower * 0.35) * 0.6;

  vec3 col = base * (0.12 + 0.88 * ao);
  col += vec3(0.008, 0.014, 0.024) * (0.4 + 0.6 * max(n.y, 0.0)) * ao;
  col += env * envTint * (F0 + (1.0 - F0) * fres) * (0.65 + 0.35 * ao);
  col += vec3(0.85, 0.95, 1.0) * (sk + sm + sb);
  col += vec3(1.0, 0.62, 0.28) * (sf + sfm);
  col += vec3(0.15, 0.65, 1.0) * sr;

  vec3 headH = normalize(normalize(V + vec3(0.0, 0.6, 0.0)) + V);
  float head = pow(max(dot(n, headH), 0.0), 12.0) * 0.12;
  float headSharp = pow(max(dot(n, headH), 0.0), 80.0) * 0.55;
  col += vec3(0.45, 0.60, 0.80) * head;
  col += vec3(0.85, 0.92, 1.0) * headSharp;

  vec3 goldH = normalize(normalize(vec3(0.8, 0.3, 0.2)) + V);
  float goldSharp = pow(max(dot(n, goldH), 0.0), 64.0) * 0.3;
  col += vec3(1.0, 0.55, 0.20) * goldSharp;

  col += rimCyan * pow(fres, 1.6) * 1.4;
  col += rimGold * pow(fres, 2.2) * 0.9;

  if (uMaterial == 1) {
    col += film * pow(fres, 1.5) * 0.45;
  } else if (uMaterial == 2) {
    col += vec3(1.0, 0.45, 0.08) * pow(fres, 3.0) * 0.18;
    col += vec3(0.25, 0.08, 0.01) * (0.5 + 0.5 * sin(p.y * 8.0 + uFieldTime * 2.0)) * 0.08;
  } else if (uMaterial == 3) {
    float trough = pow(1.0 - ao, 2.0) * (1.0 - smoothstep(0.08, 0.35, height));
    float flux = 0.55 + 0.45 * sin(p.x * 9.0 + p.z * 7.0 + uFieldTime * 2.5);
    col += vec3(0.0, 0.55, 1.0) * trough * flux * 1.3;
    col += vec3(0.0, 0.25, 0.8) * pow(fres, 2.0) * 0.15;
  }

  if (vBlob > 0.5) {
    col *= 0.72;
  }
  return toneMap(col);
}

vec3 shadeOrb(vec3 p, vec3 n, vec3 rd, float ao) {
  vec3 V = -rd;
  float NdV = max(dot(n, V), 0.0);
  float fres = pow(1.0 - NdV, 5.0);
  vec3 R = reflect(rd, n);
  vec3 env = envColor(R);
  vec3 tint = uPolarity > 0.0 ? vec3(0.15, 0.75, 1.0) : vec3(1.0, 0.5, 0.12);
  vec3 base = vec3(0.015, 0.018, 0.022);

  vec3 col = base * (0.2 + 0.8 * ao);
  col += env * (0.75 + 0.25 * fres);
  col += tint * pow(fres, 2.0) * 0.9;

  float band = 1.0 - smoothstep(0.0, 0.07, abs(n.y));
  col += tint * band * 0.35;
  float pole = smoothstep(0.985, 1.0, abs(n.y));
  col += tint * pole * 0.8;

  vec3 keyDir = normalize(vec3(-0.45, 0.85, 0.35));
  vec3 H = normalize(keyDir + V);
  col += vec3(0.8, 0.95, 1.0) * pow(max(dot(n, H), 0.0), 300.0) * 1.5;
  return toneMap(col);
}

vec3 shadeDish(vec3 p, vec3 n, vec3 rd, float ao) {
  vec3 V = -rd;
  float NdV = max(dot(n, V), 0.0);
  float fres = pow(1.0 - NdV, 5.0);
  vec3 R = reflect(rd, n);
  vec3 env = envColor(R);

  float ang = atan(p.z, p.x);
  float brush = 0.5 + 0.5 * sin(ang * 240.0 + sin(ang * 13.0) * 4.0 + p.y * 90.0);
  vec3 base = vec3(0.028, 0.032, 0.038) * (0.7 + 0.3 * brush);

  vec3 col = base * (0.15 + 0.85 * ao);
  col += env * vec3(0.35, 0.42, 0.50) * (0.18 + 0.82 * fres) * 0.8;

  vec3 keyDir = normalize(vec3(-0.45, 0.85, 0.35));
  vec3 H = normalize(keyDir + V);
  col += vec3(0.7, 0.85, 1.0) * pow(max(dot(n, H), 0.0), 180.0) * 0.8;

  float inner = (1.0 - smoothstep(2.35, 2.68, length(p.xz))) * smoothstep(-0.12, 0.04, p.y);
  col += vec3(0.0, 0.45, 0.9) * inner * 0.22;
  col += vec3(1.0, 0.45, 0.12) * pow(fres, 2.5) * 0.25;
  return toneMap(col);
}

vec3 shadeCoil(vec3 p, vec3 n, vec3 rd) {
  float r = length(p.xz);
  float pulse = 0.6 + 0.4 * sin(uFieldTime * 2.4 + r * 3.0);
  vec3 c = mix(vec3(0.0, 0.55, 1.0), vec3(1.0, 0.42, 0.08), smoothstep(1.7, 2.35, r));
  vec3 col = c * (0.18 + 0.25 * pulse) * (1.0 + uSurge * 1.0);
  return toneMap(col);
}

vec3 shadeProbe(vec3 p, vec3 n, vec3 rd) {
  vec3 V = -rd;
  float NdV = max(dot(n, V), 0.0);
  vec3 col = vec3(0.15, 0.8, 1.0) * (1.2 + 2.0 * pow(1.0 - NdV, 2.0));
  col += vec3(1.0) * pow(NdV, 8.0) * 0.8;
  return toneMap(col);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 rd = normalize(vWorldPos - uCamPos);
  vec3 col;

  if (uSurfaceType == 0 || uSurfaceType == 5) {
    col = shadeFluid(vWorldPos, n, rd, vAO, vHeight);
  } else if (uSurfaceType == 1) {
    col = shadeOrb(vWorldPos, n, rd, vAO);
  } else if (uSurfaceType == 2) {
    col = shadeDish(vWorldPos, n, rd, vAO);
  } else if (uSurfaceType == 3) {
    col = shadeCoil(vWorldPos, n, rd);
  } else {
    col = shadeProbe(vWorldPos, n, rd);
  }

  outColor = vec4(col, 1.0);
}
`;

export const FLOOR_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform float uTime;
uniform float uFieldTime;
uniform float uSurge;

out vec4 outColor;

${COMMON}

void main() {
  vec3 n = normalize(vNormal);
  vec3 rd = normalize(vWorldPos - uCamPos);
  vec3 V = -rd;
  float NdV = max(dot(n, V), 0.0);
  float fres = pow(1.0 - NdV, 5.0);
  vec3 R = reflect(rd, n);
  vec3 env = envColor(R);

  float r = length(vWorldPos.xz);
  float rings = 0.5 + 0.5 * sin(r * 42.0 + noise2(vWorldPos.xz * 2.5) * 3.0);
  vec3 base = vec3(0.006, 0.008, 0.012) * (0.7 + 0.3 * rings);
  vec3 col = base;
  col += env * vec3(0.30, 0.35, 0.42) * (0.08 + 0.92 * fres) * 0.18;

  float shadow = 1.0 - smoothstep(1.7, 3.6, r);
  col *= mix(1.0, 0.22, shadow);

  float pulse = 0.6 + 0.4 * sin(uFieldTime * 2.2 - r * 3.0);
  float g1 = (r - 2.82) / 0.035;
  float g2 = (r - 3.02) / 0.03;
  float glow1 = exp(-g1 * g1);
  float glow2 = exp(-g2 * g2);
  col += vec3(0.0, 0.5, 1.0) * glow1 * pulse * (0.08 + uSurge * 0.3);
  col += vec3(1.0, 0.35, 0.08) * glow2 * pulse * (0.05 + uSurge * 0.2);

  float ang = atan(vWorldPos.z, vWorldPos.x);
  float spokes = pow(max(0.0, cos(ang * 8.0)), 18.0)
    * (1.0 - smoothstep(3.5, 3.8, r))
    * smoothstep(2.75, 2.95, r);
  col += vec3(0.1, 0.4, 0.8) * spokes * 0.08;

  float dist = length(vWorldPos.xz);
  float fog = smoothstep(9.0, 24.0, dist);
  col = mix(col, vec3(0.003, 0.005, 0.009), fog * 0.9);
  float alpha = 1.0 - smoothstep(18.0, 38.0, dist);
  outColor = vec4(toneMap(col), alpha);
}
`;

export const BACKGROUND_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec2 vUv;

uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTime;

out vec4 outColor;

${COMMON}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(
    uCamForward
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * (ndc.y * uTanHalfFov)
  );

  float shimmer = 0.98 + 0.02 * sin(uTime * 0.7);
  vec3 col = envColor(rd) * 0.10 * shimmer;
  col += vec3(0.004, 0.006, 0.010);

  float halo = exp(-length(rd.xy - vec2(0.0, 0.12)) * 4.5);
  col += vec3(0.020, 0.045, 0.070) * halo * 1.2;
  col += vec3(0.01, 0.015, 0.025) * exp(-abs(rd.y) * 10.0);

  outColor = vec4(toneMap(col), 1.0);
}
`;

export const LINE_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSide;
layout(location = 3) in float aAlpha;

uniform mat4 uViewProj;

out vec3 vColor;
out float vSide;
out float vAlpha;

void main() {
  vColor = aColor;
  vSide = aSide;
  vAlpha = aAlpha;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const LINE_FS = `#version 300 es
precision highp float;
precision highp int;

in vec3 vColor;
in float vSide;
in float vAlpha;

out vec4 outColor;

void main() {
  float edge = 1.0 - abs(vSide);
  float a = smoothstep(0.0, 1.0, edge) * vAlpha;
  outColor = vec4(vColor * a, a);
}
`;

export const POST_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;

in vec2 vUv;

uniform sampler2D uScene;
uniform vec2 uResolution;

out vec4 outColor;

${COMMON}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 fxaa(sampler2D tex, vec2 uv, vec2 rcp) {
  vec3 rgbM = texture(tex, uv).rgb;
  vec3 rgbNW = texture(tex, uv + vec2(-1.0, -1.0) * rcp).rgb;
  vec3 rgbNE = texture(tex, uv + vec2(1.0, -1.0) * rcp).rgb;
  vec3 rgbSW = texture(tex, uv + vec2(-1.0, 1.0) * rcp).rgb;
  vec3 rgbSE = texture(tex, uv + vec2(1.0, 1.0) * rcp).rgb;

  float lumaM = luma(rgbM);
  float lumaNW = luma(rgbNW);
  float lumaNE = luma(rgbNE);
  float lumaSW = luma(rgbSW);
  float lumaSE = luma(rgbSE);

  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));

  if (lumaMax - lumaMin < max(0.0312, lumaMax * 0.125)) {
    return rgbM;
  }

  vec2 dir = vec2(
    -((lumaNW + lumaNE) - (lumaSW + lumaSE)),
    ((lumaNW + lumaSW) - (lumaNE + lumaSE))
  );

  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.25 * 0.125, 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * rcp;

  vec3 rgbA = 0.5 * (
    texture(tex, uv + dir * (1.0 / 3.0 - 0.5)).rgb
    + texture(tex, uv + dir * (2.0 / 3.0 - 0.5)).rgb
  );

  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(tex, uv + dir * -0.5).rgb
    + texture(tex, uv + dir * 0.5).rgb
  );

  float lumaB = luma(rgbB);
  if (lumaB < lumaMin || lumaB > lumaMax) {
    return rgbA;
  }
  return rgbB;
}

void main() {
  vec2 uv = vUv;
  vec2 texel = 1.0 / uResolution;
  vec3 color = fxaa(uScene, uv, texel);

  vec3 bloom = texture(uScene, uv + vec2(2.0, 0.0) * texel).rgb;
  bloom += texture(uScene, uv + vec2(-2.0, 0.0) * texel).rgb;
  bloom += texture(uScene, uv + vec2(0.0, 2.0) * texel).rgb;
  bloom += texture(uScene, uv + vec2(0.0, -2.0) * texel).rgb;
  bloom += texture(uScene, uv + vec2(1.5, 1.5) * texel).rgb;
  bloom += texture(uScene, uv + vec2(-1.5, 1.5) * texel).rgb;
  bloom += texture(uScene, uv + vec2(1.5, -1.5) * texel).rgb;
  bloom += texture(uScene, uv + vec2(-1.5, -1.5) * texel).rgb;
  bloom *= 0.125;
  bloom = max(bloom - 0.72, 0.0);
  color += bloom * 0.4;

  float vig = 1.0 - smoothstep(0.25, 1.15, length(uv - 0.5) * 1.35);
  color *= mix(0.62, 1.0, vig);
  color += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
