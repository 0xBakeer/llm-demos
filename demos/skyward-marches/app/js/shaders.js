export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.0, 1.0);
}
`;

const NOISE = `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
  float v = noise2(p) * 0.65;
  p = p * 2.03 + vec2(11.7, 5.2);
  v += noise2(p) * 0.35;
  return v;
}
float fbm3(vec2 p) {
  float v = noise2(p) * 0.57;
  p = p * 2.03 + vec2(11.7, 5.2);
  v += noise2(p) * 0.28;
  p = p * 2.01 + vec2(7.3, 9.1);
  v += noise2(p) * 0.15;
  return v;
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 fragColor;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uTanFov;
uniform float uAspect;
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uLowerColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uAurora;
${NOISE}
void main() {
  vec3 dir = normalize(uForward + uRight * (vNdc.x * uTanFov * uAspect) + uUp * (vNdc.y * uTanFov));
  float h = dir.y;
  vec3 col = mix(uHorizonColor, uTopColor, smoothstep(-0.12, 0.22, h));
  col = mix(uLowerColor, col, smoothstep(-0.42, 0.015, h));
  float sd = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sd, 420.0) * 1.1 + pow(sd, 14.0) * 0.16);
  col += uSunColor * smoothstep(0.99935, 0.99972, sd) * 1.25;
  if (h > -0.08) {
    vec2 cloudPos = dir.xz / (0.18 + abs(h)) * 1.4;
    float cloud = fbm2(cloudPos + vec2(uTime * 0.003, 0.0));
    float wisps = smoothstep(0.52, 0.78, cloud) * exp(-abs(h) * 5.5);
    col = mix(col, uHorizonColor * 1.08 + vec3(0.05), wisps * 0.24);
  }
  if (uAurora > 0.001 && h > 0.015) {
    float azimuth = atan(dir.z, dir.x);
    float flow = azimuth * 3.2 + sin(azimuth * 1.4 + uTime * 0.025) * 0.6;
    float ribbon = exp(-abs(h - (0.20 + 0.07 * sin(flow + uTime * 0.018))) * 11.0);
    float ribbon2 = exp(-abs(h - (0.38 + 0.05 * sin(flow * 0.7 - uTime * 0.014))) * 18.0) * 0.45;
    float strands = noise2(vec2(flow * 9.0 + sin(h * 9.0 + uTime * 0.02) * 0.4, h * 2.0 - uTime * 0.008));
    strands = smoothstep(0.20, 0.86, strands);
    float fade = smoothstep(0.01, 0.10, h) * (1.0 - smoothstep(0.65, 0.90, h));
    vec3 auroraColor = mix(vec3(0.03, 0.55, 0.48), vec3(0.18, 0.95, 0.82), strands);
    col += auroraColor * (ribbon + ribbon2) * (0.30 + 0.70 * strands) * fade * uAurora * 0.38;

    float shootingStar = 0.0;
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float period = 23.0 + fi * 14.0;
      float clock = uTime + fi * 11.7;
      float id = floor(clock / period);
      float t = clock - id * period;
      float random = hash21(vec2(id + fi * 19.0, fi + 3.7));
      vec2 start = vec2(mix(-0.95, 0.35, random), mix(0.30, 0.88, fract(random * 7.13)));
      vec2 velocity = normalize(vec2(mix(0.75, 1.25, fract(random * 11.7)), mix(-0.82, -0.38, fract(random * 5.31))));
      vec2 head = start + velocity * t * 1.35;
      vec2 delta = vNdc - head;
      float along = dot(delta, velocity);
      float across = dot(delta, vec2(-velocity.y, velocity.x));
      float trail = exp(-abs(across) * 105.0) * smoothstep(-0.42, 0.0, along)
        * (1.0 - smoothstep(0.0, 0.025, along)) * exp(-max(-along, 0.0) * 4.0);
      float headLight = exp(-dot(delta, delta) * 650.0);
      float envelope = smoothstep(0.0, 0.07, t) * (1.0 - smoothstep(0.50, 0.82, t));
      shootingStar += (headLight * 1.1 + trail * 0.42) * envelope * step(0.52, random);
    }
    col += vec3(0.70, 0.90, 1.0) * shootingStar * uAurora * smoothstep(0.02, 0.15, h);
  }
  float grain = hash21(gl_FragCoord.xy) - 0.5;
  col += grain * 0.012;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const STATIC_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aAO;
layout(location = 4) in float aGlow;
layout(location = 5) in float aMaterial;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vAO;
out float vGlow;
out float vMaterial;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor;
  vAO = aAO;
  vGlow = aGlow;
  vMaterial = aMaterial;
  gl_Position = uViewProj * world;
}
`;

const FRAG_COMMON = `
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uAmbient;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform float uGlowBoost;
uniform vec2 uResolution;
uniform vec4 uRootLight;
uniform vec3 uRootColor;
uniform vec4 uGardenLight;
uniform vec3 uGardenColor;
vec3 shadeSurface(vec3 baseColor, vec3 normal, vec3 world, float aoValue, float glowValue, float materialKind) {
  vec3 N = normalize(normal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - world);
  vec3 col = baseColor;
  if (materialKind > 0.5 && materialKind < 1.5) {
    float row = fract((world.y + world.x * 0.13 + world.z * 0.13) * 1.35);
    float joint = fract((world.x + world.z) * 0.85 + floor(world.y * 1.35) * 0.5);
    col *= 0.88 + 0.12 * smoothstep(0.0, 0.24, row);
    col *= 1.0 - 0.10 * step(0.86, joint);
  } else if (materialKind > 1.5 && materialKind < 2.5) {
    float course = fract(world.y * 0.5 + (world.x + world.z) * 0.07);
    col *= 0.94 + course * 0.06;
  } else if (materialKind > 2.5 && materialKind < 3.5) {
    col *= 0.94 + 0.06 * sin(world.x * 2.3 + world.y * 1.7 + world.z);
  } else if (materialKind > 3.5 && materialKind < 4.5) {
    float ripple = sin(world.y * 2.4 - uTime * 3.2 + world.x * 0.7) * 0.5 + 0.5;
    col *= 0.88 + ripple * 0.20;
  } else if (materialKind > 7.5 && materialKind < 8.5) {
    col *= 0.97 + 0.03 * sin(world.x + world.y * 0.7);
  }
  float ndl = max(dot(N, L), 0.0);
  float wrap = max(dot(N, L) * 0.5 + 0.5, 0.0);
  float hemi = 0.5 + 0.5 * N.y;
  float ao = 0.34 + 0.66 * aoValue;
  vec3 lighting = vec3(uAmbient * (0.54 + 0.46 * hemi)) * vec3(0.78, 0.86, 1.0) + uSunColor * (ndl * 0.92 + wrap * 0.08);
  col *= lighting * ao;
  vec3 rootDelta = uRootLight.xyz - world;
  float rootDistance = length(rootDelta);
  if (rootDistance < 35.0) {
    float rootAttenuation = exp(-rootDistance * rootDistance * 0.018) * uRootLight.w;
    float rootDiffuse = 0.35 + 0.65 * max(dot(N, normalize(rootDelta + vec3(0.0001))), 0.0);
    float rootMaterial = materialKind > 4.5 && materialKind < 5.5 ? 0.35 : 1.0;
    col += baseColor * uRootColor * rootAttenuation * rootDiffuse * rootMaterial;
  }
  vec3 gardenDelta = uGardenLight.xyz - world;
  float gardenDistance = length(gardenDelta);
  if (gardenDistance < 50.0) {
    float gardenAttenuation = exp(-gardenDistance * gardenDistance * 0.008) * uGardenLight.w;
    float gardenDiffuse = 0.45 + 0.55 * max(dot(N, normalize(gardenDelta + vec3(0.0001))), 0.0);
    float gardenMaterial = materialKind > 4.5 && materialKind < 5.5 ? 0.45 : 1.0;
    col += baseColor * uGardenColor * gardenAttenuation * gardenDiffuse * gardenMaterial;
  }
  vec3 H = normalize(L + V);
  float specular = 0.0;
  if ((materialKind > 3.5 && materialKind < 4.5) || (materialKind > 5.5 && materialKind < 6.5)) {
    float specularPower = materialKind > 5.5 && materialKind < 6.5 ? 42.0 : 24.0;
    specular = pow(max(dot(N, H), 0.0), specularPower);
  }
  col += uSunColor * specular * (materialKind > 5.5 && materialKind < 6.5 ? 0.22 : 0.055);
  float flicker = 0.94 + 0.06 * sin(uTime * 1.7 + world.x * 0.7 + world.z * 0.4);
  col += baseColor * glowValue * uGlowBoost * flicker;
  float dist = length(uCamPos - world);
  float fogDistance = dist * uFogDensity;
  float fog = 1.0 - exp(-fogDistance * sqrt(fogDistance));
  float low = (1.0 - smoothstep(-95.0, -15.0, world.y)) * 0.20;
  fog = clamp(fog + low, 0.0, 0.94);
  vec3 fogTint = uFogColor * (0.92 + 0.08 * max(N.y, 0.0));
  col = mix(col, fogTint, fog);
  vec2 q = gl_FragCoord.xy / max(uResolution, vec2(1.0)) - 0.5;
  col *= 1.0 - dot(q, q) * 0.30;
  return clamp(col, 0.0, 1.0);
}
`;

export const STATIC_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vAO;
in float vGlow;
in float vMaterial;
out vec4 fragColor;
${FRAG_COMMON}
void main() {
  vec3 col = shadeSurface(vColor, vNormal, vWorld, vAO, vGlow, vMaterial);
  fragColor = vec4(col, 1.0);
}
`;

export const DYNAMIC_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 iPosition;
layout(location = 3) in vec3 iScale;
layout(location = 4) in vec4 iColor;
layout(location = 5) in vec3 iRotation;
layout(location = 6) in vec2 iParams;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vAlpha;
out float vGlow;
out float vMaterial;
vec3 rotateEuler(vec3 p, vec3 r) {
  vec3 s = sin(r), c = cos(r);
  p = vec3(p.x, c.x * p.y - s.x * p.z, s.x * p.y + c.x * p.z);
  p = vec3(c.y * p.x + s.y * p.z, p.y, -s.y * p.x + c.y * p.z);
  p = vec3(c.z * p.x - s.z * p.y, s.z * p.x + c.z * p.y, p.z);
  return p;
}
void main() {
  vec3 world = iPosition + rotateEuler(aPosition * iScale, iRotation);
  vWorld = world;
  vNormal = rotateEuler(aNormal, iRotation);
  vColor = iColor.rgb;
  vAlpha = iColor.a;
  vGlow = iParams.x;
  vMaterial = iParams.y;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

export const DYNAMIC_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vAlpha;
in float vGlow;
in float vMaterial;
out vec4 fragColor;
uniform float uPass;
${FRAG_COMMON}
void main() {
  if (uPass < 0.5 && vAlpha < 0.995) discard;
  if (uPass > 0.5 && vAlpha >= 0.995) discard;
  vec3 col = shadeSurface(vColor, vNormal, vWorld, 0.92, vGlow, vMaterial);
  fragColor = vec4(col, vAlpha);
}
`;

export const CLOUD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aCenter;
layout(location = 1) in vec2 aSize;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec3 aParams;
layout(location = 4) in vec2 aCorner;
uniform mat4 uViewProj;
uniform vec3 uCameraRight;
uniform vec3 uCameraUp;
uniform float uTime;
uniform float uDiscovery;
out vec2 vUv;
out vec4 vColor;
out float vPhase;
out float vKind;
void main() {
  vec3 center = aCenter;
  center.x += sin(uTime * aParams.y + aParams.x) * 18.0;
  center.z += cos(uTime * aParams.y * 0.73 + aParams.x) * 8.0;
  vec3 world = center + uCameraRight * (aCorner.x * aSize.x) + uCameraUp * (aCorner.y * aSize.y);
  vUv = aCorner;
  vColor = aColor;
  vColor.a *= mix(1.0, mix(0.30, 2.1, uDiscovery), step(0.5, aParams.z));
  vPhase = aParams.x;
  vKind = aParams.z;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

export const CLOUD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
in float vPhase;
in float vKind;
out vec4 fragColor;
uniform vec3 uFogColor;
uniform vec3 uSunColor;
uniform float uTime;
void main() {
  float r = length(vUv);
  float n = 0.5 + 0.5 * sin(vUv.x * 4.0 + vPhase + uTime * 0.025) * sin(vUv.y * 5.0 - vPhase);
  float soft = 1.0 - smoothstep(0.18, 1.0, r + (n - 0.5) * 0.18);
  float alpha = soft * vColor.a * (0.78 + n * 0.22);
  if (alpha < 0.003) discard;
  vec3 col = mix(vColor.rgb, uFogColor, 0.16) + uSunColor * 0.055;
  if (vKind > 0.5) col = mix(col, vec3(0.40, 0.85, 0.92), 0.32);
  fragColor = vec4(col, alpha);
}
`;

export const CLOUD_SEA_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform float uSize;
out vec3 vWorld;
void main() {
  vec3 world = vec3(uCenter.x + aCorner.x * uSize, uCenter.y, uCenter.z + aCorner.y * uSize);
  vWorld = world;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

export const CLOUD_SEA_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
out vec4 fragColor;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uWarmColor;
uniform vec3 uFogColor;
uniform vec3 uCoolColor;
uniform float uTime;
uniform float uLayer;
${NOISE}
void main() {
  float scale = mix(0.0020, 0.0030, uLayer);
  vec2 drift = vec2(uTime * mix(0.0060, -0.0042, uLayer), uTime * mix(0.0028, 0.0044, uLayer));
  vec2 p = vWorld.xz * scale + drift + vec2(uLayer * 19.0, uLayer * 7.0);
  float broad = fbm3(p * 0.85);
  float lobes = fbm2(p * 4.2 + vec2(broad * 2.3, -broad * 1.4));
  float h = broad * 0.68 + lobes * 0.32;
  float threshold = mix(0.42, 0.45, uLayer);
  float coverage = smoothstep(threshold - 0.05, threshold + 0.05, h);
  vec2 sunFlat = normalize(uSunDir.xz + vec2(0.0001));
  float ahead = noise2(p * 1.6 + sunFlat * 0.65 + vec2(8.1, 2.4));
  float light = clamp(0.54 + (h - ahead) * 3.4, 0.10, 1.0);
  float n0 = noise2(p * 5.2 + vec2(lobes));
  float nx = noise2(p * 5.2 + vec2(lobes) + vec2(0.075, 0.0));
  float ny = noise2(p * 5.2 + vec2(lobes) + vec2(0.0, 0.075));
  vec2 gradient = vec2(nx - n0, ny - n0);
  float rimLight = clamp(dot(gradient, sunFlat) * 14.0 + 0.12, 0.0, 1.0);
  float tops = smoothstep(threshold + 0.03, threshold + 0.20, h);
  float rim = exp(-abs(h - (threshold + 0.025)) * 38.0);
  float body = smoothstep(threshold, threshold + 0.16, h);
  vec3 col = mix(uCoolColor * 0.55, uFogColor * 0.98, body * 0.58);
  col = mix(col, uWarmColor, tops * (0.55 + 0.45 * light) * 0.95);
  col += uWarmColor * rim * rimLight * 0.20;
  col *= 0.72 + 0.38 * light;
  col = mix(col, uCoolColor * 0.62, (1.0 - body) * 0.28);
  float dist = length(vWorld - uCamPos);
  float fog = 1.0 - exp(-dist * 0.00065);
  col = mix(col, uFogColor, fog * 0.58);
  vec3 dir = normalize(vWorld - uCamPos);
  float edge = 1.0 - smoothstep(1500.0, 2250.0, length(vWorld.xz - uCamPos.xz));
  float horizon = mix(0.58, 1.0, 1.0 - smoothstep(-0.35, -0.04, dir.y));
  float core = smoothstep(threshold + 0.02, threshold + 0.13, h);
  float alpha = coverage * edge * horizon * mix(0.86, 0.98, core) * mix(0.90, 0.96, uLayer) * 0.52;
  if (alpha < 0.008) discard;
  fragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
`;
