// shaders/instanced.js — instanced mesh shaders (shadow depth pass + lit pass).
// Instance layout (stride 24 floats):
//   0..15  model matrix (column-major)
//   16..19 base color rgba
//   20..23 params: roughness, metalness, emissive, pattern id

import { COMMON } from './common.js';

const INSTANCED_ATTRIBS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 iM0;
layout(location = 3) in vec4 iM1;
layout(location = 4) in vec4 iM2;
layout(location = 5) in vec4 iM3;
layout(location = 6) in vec4 iColor;
layout(location = 7) in vec4 iParams;
`;

export const SHADOW_VERT = `#version 300 es
precision highp float;
${INSTANCED_ATTRIBS}
uniform mat4 uLightVP;
void main() {
  mat4 model = mat4(iM0, iM1, iM2, iM3);
  gl_Position = uLightVP * model * vec4(aPos, 1.0);
}
`;

export const SHADOW_FRAG = `#version 300 es
precision highp float;
void main() {}
`;

export const INSTANCED_VERT = `#version 300 es
precision highp float;
${INSTANCED_ATTRIBS}
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out vec4 vParams;
out vec4 vShadowCoord;
void main() {
  mat4 model = mat4(iM0, iM1, iM2, iM3);
  vec4 world = model * vec4(aPos, 1.0);
  vWorldPos = world.xyz;
  mat3 nm = transpose(inverse(mat3(model)));
  vNormal = normalize(nm * aNormal);
  vColor = iColor.rgb;
  vParams = iParams;
  vShadowCoord = uLightVP * world;
  gl_Position = uViewProj * world;
}
`;

export const INSTANCED_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in vec4 vParams;
in vec4 vShadowCoord;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform sampler2D uShadowMap;
out vec4 fragColor;
${COMMON}
void main() {
  vec3 albedo = vColor;
  float rough = vParams.x;
  float metal = vParams.y;
  float emis = vParams.z;
  int pattern = int(vParams.w + 0.5);
  vec3 wp = vWorldPos;

  if (pattern == 1) {
    // marble veins
    float n = fbm(wp * 1.7);
    float vein = abs(sin((wp.x * 0.8 + wp.z * 0.6 + wp.y * 0.35 + n * 3.0) * 4.0));
    vein = smoothstep(0.0, 0.35, vein);
    albedo *= mix(0.70, 1.06, vein);
    rough = mix(rough + 0.12, rough, vein);
  } else if (pattern == 2) {
    // brushed metal streaks
    float streak = vnoise(vec3(wp.x * 60.0, wp.y * 3.0, wp.z * 60.0));
    albedo *= 0.85 + 0.30 * streak;
    rough = clamp(rough + (streak - 0.5) * 0.15, 0.05, 1.0);
  } else if (pattern == 3) {
    // obsidian cloudiness
    float n = fbm(wp * 3.0);
    albedo *= 0.78 + 0.44 * n;
  } else if (pattern == 4) {
    // ceramic speckle
    float sp = hash13(floor(wp * 90.0));
    albedo *= 0.94 + 0.12 * sp;
  }

  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - wp);
  float shadow = sampleShadowPCF(uShadowMap, vShadowCoord, 0.0022);
  vec3 col = shadeSurface(N, V, albedo, rough, metal, shadow,
                          uSunDir, uSunColor, uSkyColor, uGroundColor, wp);

  // emissive pulse (neon amber accents)
  col += albedo * emis * (0.85 + 0.15 * sin(uTime * 2.0 + wp.x * 3.0 + wp.z * 2.0));

  // fake glass fresnel
  if (pattern == 5) {
    float NdotV = max(dot(N, V), 0.0);
    float fres = pow(1.0 - NdotV, 3.0);
    col += albedo * fres * 0.9;
  }

  col = applyFog(col, wp, uCamPos, uSunDir, uSunColor, uFogColor, uFogDensity);
  col = acesTonemap(col);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;
