// shaders/post.js — particles, ripple lightmap stamps/fade, bloom and composite.

import { FULLSCREEN_VERT } from './common.js';

export { FULLSCREEN_VERT };

export const PARTICLE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in float aSize;
uniform mat4 uViewProj;
uniform float uPointScale;
out vec4 vColor;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  float dist = max(0.2, clip.w);
  gl_PointSize = clamp(aSize * uPointScale / dist, 1.0, 72.0);
  vColor = aColor;
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float a = smoothstep(0.5, 0.08, d);
  fragColor = vec4(vColor.rgb * vColor.a * a, 1.0);
}
`;

// Ripple stamp: rendered as points into the lightmap FBO (additive).
export const STAMP_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aStrength;
uniform vec4 uRect; // minX, minZ, sizeX, sizeZ
uniform float uTexSize;
uniform float uRadius;
out float vStrength;
void main() {
  vec2 uv = (aPos.xz - uRect.xy) / uRect.zw;
  vec2 clip = uv * 2.0 - 1.0;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = 2.0 * uRadius / uRect.z * uTexSize;
  vStrength = aStrength;
}
`;

export const STAMP_FRAG = `#version 300 es
precision highp float;
in float vStrength;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float petals = pow(0.5 + 0.5 * cos(ang * 10.0), 3.0);
  float core = smoothstep(0.55, 0.0, r);
  float ring = smoothstep(0.62, 0.78, r) * smoothstep(1.0, 0.85, r);
  float petalMask = petals * smoothstep(1.0, 0.25, r) * smoothstep(0.1, 0.35, r);
  float a = (core * 0.9 + ring * 0.7 + petalMask * 0.55) * vStrength;
  vec3 gold = vec3(1.0, 0.72, 0.30);
  fragColor = vec4(gold * a, a);
}
`;

export const FADE_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uPrev;
uniform float uFade;
out vec4 fragColor;
void main() {
  fragColor = texture(uPrev, vUV) * uFade;
}
`;

export const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(0.62, 1.0, l);
  fragColor = vec4(c * k, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
  vec3 sum = texture(uTex, vUV).rgb * 0.227027;
  sum += texture(uTex, vUV + uDir * 1.3846).rgb * 0.316216;
  sum += texture(uTex, vUV - uDir * 1.3846).rgb * 0.316216;
  sum += texture(uTex, vUV + uDir * 3.2308).rgb * 0.070270;
  sum += texture(uTex, vUV - uDir * 3.2308).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
out vec4 fragColor;
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  vec3 b = texture(uBloom, vUV).rgb;
  c += b * uBloomStrength;
  vec2 q = vUV - 0.5;
  float vig = smoothstep(0.95, 0.35, length(q));
  c *= mix(0.80, 1.0, vig);
  c = mix(c, c * vec3(1.05, 1.0, 0.93), 0.5);
  fragColor = vec4(c, 1.0);
}
`;
