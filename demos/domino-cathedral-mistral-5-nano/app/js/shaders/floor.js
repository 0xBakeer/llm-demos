// shaders/floor.js — marble floor with the golden kinetic mosaic lightmap.

import { COMMON } from './common.js';

export const FLOOR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vWorldPos;
out vec3 vNormal;
out vec4 vShadowCoord;
void main() {
  vec4 world = vec4(aPos, 1.0);
  vWorldPos = world.xyz;
  vNormal = aNormal;
  vShadowCoord = uLightVP * world;
  gl_Position = uViewProj * world;
}
`;

export const FLOOR_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec4 vShadowCoord;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uFloorBase;
uniform vec3 uFloorVein;
uniform vec3 uFloorLine;
uniform vec3 uGlowColor;
uniform vec4 uRippleRect; // minX, minZ, sizeX, sizeZ
uniform sampler2D uRipple;
uniform sampler2D uShadowMap;
out vec4 fragColor;
${COMMON}
void main() {
  vec3 wp = vWorldPos;

  // large marble tiles with veins
  vec2 cell = wp.xz / 2.4;
  vec2 g = abs(fract(cell) - 0.5);
  float line = smoothstep(0.465, 0.5, max(g.x, g.y));
  float n = fbm(vec3(wp.x * 0.55, 0.0, wp.z * 0.55));
  float vein = smoothstep(0.0, 0.42, abs(sin((wp.x + wp.z * 0.8 + n * 4.0) * 1.6)));
  vec3 albedo = mix(uFloorBase, uFloorVein, vein * 0.55);
  albedo = mix(albedo, uFloorLine, line * 0.5);

  // golden mosaic lightmap painted by falling dominoes
  vec2 ruv = (wp.xz - uRippleRect.xy) / uRippleRect.zw;
  float glow = 0.0;
  if (ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
    glow = texture(uRipple, ruv).r;
  }
  vec3 emissive = uGlowColor * glow * 1.9;

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - wp);
  float shadow = sampleShadowPCF(uShadowMap, vShadowCoord, 0.0022);
  vec3 col = shadeSurface(N, V, albedo, 0.22, 0.0, shadow,
                          uSunDir, uSunColor, uSkyColor, uGroundColor, wp);
  col += emissive;

  col = applyFog(col, wp, uCamPos, uSunDir, uSunColor, uFogColor, uFogDensity);
  col = acesTonemap(col);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;
