// GLSL ES 3.00 shaders for the procedural atlas.
export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const NOISE = `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm2(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const LIGHT = `
vec3 litColor(vec3 base, vec3 normal, float ao, float material, vec3 world) {
  vec3 n = normalize(normal);
  float ndl = max(dot(n, u_sunDir), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 col = base * (u_ambient * (0.58 + 0.42 * sky) + u_sunColor * ndl * 0.82);
  col *= mix(0.58, 1.0, ao);
  // Cool light bounced up from the cloud sea keeps undersides readable.
  float underside = max(-n.y, 0.0);
  col += base * vec3(0.16, 0.22, 0.32) * underside * (0.35 + u_daylight * 0.65);
  if (material > 0.5 && material < 1.5) {
    // Deep blue roof tiles: staggered courses and a fine highlight on each tile.
    float row = fract(world.y * 1.35 + world.z * 0.08);
    float joint = fract((world.x + world.z) * 0.72 + floor(world.y * 1.35) * 0.5);
    col *= 0.78 + 0.22 * smoothstep(0.0, 0.18, row);
    col *= 1.0 - 0.18 * step(0.82, joint) * smoothstep(0.65, 1.0, row);
    col += vec3(0.025, 0.045, 0.075) * smoothstep(0.82, 1.0, row);
  } else if (material > 1.5 && material < 2.5) {
    // Weathered ivory stone with visible block courses.
    float course = fract(world.y * 0.72 + world.x * 0.025);
    float joint = fract((world.x + world.z) * 0.38 + floor(world.y * 0.72) * 0.5);
    col *= 0.88 + 0.12 * smoothstep(0.0, 0.16, course);
    col *= 1.0 - 0.10 * step(0.90, joint);
    col *= 0.94 + 0.12 * noise2(world.xz * 1.7 + world.y * 0.4);
  } else if (material > 2.5 && material < 3.5) {
    // Grass and moss break up the large terrain planes.
    float n = noise2(world.xz * 0.42 + world.y * 0.1);
    col *= 0.82 + 0.30 * n;
    col = mix(col, vec3(0.20, 0.34, 0.16), smoothstep(0.72, 0.95, n) * 0.22);
  } else if (material > 3.5 && material < 4.5) {
    // Timber grain.
    float grain = noise2(vec2(world.x * 0.35 + world.z * 0.35, world.y * 2.4));
    col *= 0.78 + 0.30 * grain;
  } else if (material > 4.5 && material < 5.5) {
    // Warm windows are intentionally emissive, like tiny atlas illustrations.
    float flicker = 0.94 + 0.06 * sin(u_time * 2.1 + world.x * 0.7 + world.z);
    col = base * (1.35 + u_daylight * 0.35) * flicker;
  } else if (material > 5.5 && material < 6.5) {
    // Crystal and luminous garden accents.
    float pulse = 0.82 + 0.18 * sin(u_time * 1.7 + world.y * 0.3 + world.x);
    col = base * (1.15 + pulse * 0.65);
  } else if (material > 6.5) {
    // Pennants and sails have a subtle woven stripe.
    float weave = sin((world.x + world.y + world.z) * 3.0) * 0.5 + 0.5;
    col *= 0.90 + 0.10 * weave;
  }
  float dist = length(world - u_camPos);
  float fog = 1.0 - exp(-dist * u_fogDensity);
  col = mix(col, u_fogColor, clamp(fog, 0.0, 0.94));
  return col;
}
`;

export const STATIC_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in float a_ao;
layout(location = 4) in float a_material;
uniform mat4 u_viewProj;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out float v_material;
void main() {
  v_world = a_pos;
  v_normal = a_normal;
  v_color = a_color;
  v_ao = a_ao;
  v_material = a_material;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}`;

export const STATIC_FS = `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in vec3 v_color;
in float v_ao;
in float v_material;
out vec4 fragColor;
uniform vec3 u_camPos;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_fogColor;
uniform float u_fogDensity;
uniform float u_time;
uniform float u_daylight;
${NOISE}
${LIGHT}
void main() {
  vec3 col = litColor(v_color, v_normal, v_ao, v_material, v_world);
  col = vec3(1.0) - exp(-col * 1.18);
  col = pow(max(col, vec3(0.0)), vec3(0.92));
  fragColor = vec4(col, 1.0);
}`;

export const DYNAMIC_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in mat4 a_model;
layout(location = 6) in vec3 a_color;
layout(location = 7) in vec2 a_params;
uniform mat4 u_viewProj;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out float v_material;
out float v_emissive;
void main() {
  vec4 world = a_model * vec4(a_pos, 1.0);
  v_world = world.xyz;
  v_normal = mat3(a_model) * a_normal;
  v_color = a_color;
  v_ao = 0.88;
  v_material = a_params.y;
  v_emissive = a_params.x;
  gl_Position = u_viewProj * world;
}`;

export const DYNAMIC_FS = `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in vec3 v_color;
in float v_ao;
in float v_material;
in float v_emissive;
out vec4 fragColor;
uniform vec3 u_camPos;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_fogColor;
uniform float u_fogDensity;
uniform float u_time;
uniform float u_daylight;
${NOISE}
${LIGHT}
void main() {
  float material = v_material;
  if (v_emissive > 0.5) material = 5.5;
  vec3 col = litColor(v_color, v_normal, v_ao, material, v_world);
  col = vec3(1.0) - exp(-col * 1.18);
  col = pow(max(col, vec3(0.0)), vec3(0.92));
  fragColor = vec4(col, 1.0);
}`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform mat4 u_invViewProj;
uniform vec3 u_camPos;
uniform vec3 u_sunDir;
uniform float u_time;
uniform float u_daylight;
${NOISE}
void main() {
  vec4 pn = u_invViewProj * vec4(v_uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 pf = u_invViewProj * vec4(v_uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(pf.xyz / pf.w - pn.xyz / pn.w);
  float h = dir.y;
  float day = clamp(u_daylight, 0.0, 1.0);
  vec3 zenith = mix(vec3(0.025, 0.035, 0.10), vec3(0.035, 0.20, 0.50), day);
  vec3 middle = mix(vec3(0.10, 0.12, 0.24), vec3(0.16, 0.46, 0.74), day);
  vec3 horizon = mix(vec3(0.30, 0.20, 0.28), vec3(0.98, 0.66, 0.38), day);
  vec3 col = mix(horizon, middle, smoothstep(-0.08, 0.12, h));
  col = mix(col, zenith, smoothstep(0.10, 0.65, h));
  // A low, warm sun and its broad atmospheric halo.
  float sunDot = max(dot(dir, normalize(u_sunDir)), 0.0);
  float halo = pow(sunDot, 18.0) * 0.32 + pow(sunDot, 180.0) * 0.65;
  col += mix(vec3(0.35, 0.16, 0.20), vec3(1.0, 0.62, 0.28), day) * halo;
  float disk = smoothstep(0.9992, 0.9998, sunDot);
  col += vec3(1.0, 0.82, 0.48) * disk * (0.65 + day * 0.65);
  // High, thin cloud wisps; the larger cumulus are geometry billboards.
  vec2 cp = dir.xz / max(abs(h) + 0.16, 0.08);
  float wisps = fbm2(cp * 1.25 + vec2(u_time * 0.002, 0.0));
  float band = smoothstep(0.48, 0.76, wisps) * (1.0 - smoothstep(0.05, 0.42, abs(h - 0.10)));
  col = mix(col, mix(vec3(0.20, 0.18, 0.28), vec3(0.94, 0.88, 0.76), day), band * 0.20);
  // Below the horizon is a luminous, hazy cloud sea rather than a black void.
  vec3 below = mix(vec3(0.12, 0.15, 0.25), vec3(0.56, 0.67, 0.72), day);
  float belowMask = 1.0 - smoothstep(-0.22, 0.0, h);
  col = mix(col, below, belowMask);
  // Layered cumulus: golden tops, cool pockets, and camera-dependent parallax.
  vec2 seaUV = dir.xz / max(-h, 0.10) * 1.65 + u_camPos.xz * 0.0015 + vec2(u_time * 0.002, 0.0);
  float seaNoise = fbm2(seaUV * 1.15);
  float seaDetail = noise2(seaUV * 3.4 + vec2(u_time * 0.004, 0.0));
  float seaMask = smoothstep(0.28, 0.70, seaNoise * 0.78 + seaDetail * 0.22);
  float seaShadow = smoothstep(0.42, 0.72, noise2(seaUV * 2.1 + 7.0));
  vec3 seaDeep = mix(vec3(0.12, 0.18, 0.30), vec3(0.30, 0.48, 0.62), day);
  vec3 seaMid = mix(vec3(0.24, 0.28, 0.38), vec3(0.68, 0.72, 0.68), day);
  vec3 seaGold = mix(vec3(0.48, 0.36, 0.34), vec3(1.0, 0.80, 0.46), day);
  vec3 seaColor = mix(seaDeep, seaMid, seaMask);
  seaColor = mix(seaColor, seaGold, seaMask * (1.0 - seaShadow) * 0.65);
  seaColor = mix(seaColor, seaDeep, seaShadow * 0.35);
  col = mix(col, seaColor, belowMask * (0.42 + seaMask * 0.38));
  // Sparse stars appear only in the night palette.
  vec3 sd = dir * 260.0;
  float star = step(0.9975, hash31(floor(sd))) * smoothstep(0.05, 0.35, h);
  col += vec3(0.65, 0.75, 1.0) * star * (1.0 - day) * 0.65;
  // Blue-hour aurora curtains and occasional shooting stars stay behind geometry.
  float nightAurora = 1.0 - smoothstep(0.35, 0.75, day);
  if (h > 0.04) {
    vec2 ap = vec2(atan(dir.z, dir.x) * 1.4, h * 4.0);
    float curtainNoise = fbm2(vec2(ap.x * 1.8 + u_time * 0.025, ap.y * 1.7 - u_time * 0.06));
    float ribbon = pow(max(0.0, sin(ap.x * 2.2 + curtainNoise * 5.0 + u_time * 0.12)), 3.0);
    float secondRibbon = pow(max(0.0, sin(ap.x * 3.1 - curtainNoise * 3.0 - u_time * 0.09)), 5.0);
    float vertical = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.55, 0.85, h));
    vec3 auroraColor = mix(vec3(0.04, 0.72, 0.62), vec3(0.28, 0.32, 0.72), curtainNoise);
    col += auroraColor * (ribbon * 0.85 + secondRibbon * 0.35) * vertical * nightAurora * (0.65 + curtainNoise * 0.55);
  }
  vec2 shootUV = vec2(atan(dir.z, dir.x) * 0.5, h * 2.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float phase = fract(u_time * 0.045 + fi * 0.37);
    vec2 center = vec2(-1.2 + phase * 2.4, 0.72 - fi * 0.17);
    vec2 delta = shootUV - center;
    float head = 1.0 - smoothstep(0.0, 0.035, length(delta * vec2(1.0, 2.5)));
    float tail = 1.0 - smoothstep(0.0, 0.20, length((delta + vec2(0.12, 0.025)) * vec2(1.0, 4.0)));
    float shootActive = step(phase, 0.16) * nightAurora * smoothstep(0.02, 0.15, h);
    col += vec3(0.72, 0.86, 1.0) * (head + tail * 0.35) * shootActive * 0.75;
  }
  col = vec3(1.0) - exp(-col * 1.12);
  fragColor = vec4(col, 1.0);
}`;

export const CLOUD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_center;
layout(location = 1) in vec2 a_size;
layout(location = 2) in vec3 a_color;
layout(location = 3) in float a_seed;
layout(location = 4) in vec2 a_corner;
uniform mat4 u_view;
uniform mat4 u_proj;
uniform vec3 u_camPos;
uniform float u_time;
out vec2 v_uv;
out vec3 v_color;
out float v_seed;
out float v_distance;
void main() {
  vec3 center = a_center;
  center.x += sin(u_time * 0.015 + a_seed) * 8.0;
  center.z += cos(u_time * 0.012 + a_seed) * 5.0;
  vec4 vp = u_view * vec4(center, 1.0);
  vp.xy += a_corner * a_size;
  gl_Position = u_proj * vp;
  v_uv = a_corner;
  v_color = a_color;
  v_seed = a_seed;
  v_distance = length(center - u_camPos);
}`;

export const CLOUD_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_color;
in float v_seed;
in float v_distance;
out vec4 fragColor;
uniform float u_time;
uniform float u_daylight;
uniform vec3 u_fogColor;
uniform float u_fogDensity;
${NOISE}
void main() {
  vec2 q = v_uv;
  float r = length(q);
  float n = fbm2(q * 2.7 + vec2(v_seed * 13.0, u_time * 0.008 + v_seed));
  float body = (1.0 - smoothstep(0.18, 1.0, r + (n - 0.5) * 0.42));
  float core = (1.0 - smoothstep(0.12, 0.82, r)) * (0.65 + n * 0.35);
  float lower = step(50.0, v_seed);
  float top = clamp(v_uv.y * 0.5 + 0.5, 0.0, 1.0);
  float alpha = body * (0.08 + core * (0.18 + n * 0.42) + lower * 0.10);
  vec3 shadow = mix(vec3(0.20, 0.27, 0.40), vec3(0.38, 0.46, 0.56), u_daylight);
  vec3 golden = mix(vec3(0.58, 0.42, 0.36), vec3(1.0, 0.80, 0.46), u_daylight);
  vec3 cloud = mix(shadow, golden, clamp(top * 0.72 + n * 0.28, 0.0, 1.0));
  cloud = mix(cloud, v_color, 0.22);
  cloud *= 0.72 + core * 0.35 + n * 0.12;
  float fog = 1.0 - exp(-v_distance * u_fogDensity);
  cloud = mix(cloud, u_fogColor, clamp(fog, 0.0, 0.90));
  fragColor = vec4(cloud, alpha);
}`;

export const WATER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec3 a_color;
uniform mat4 u_viewProj;
out vec3 v_world;
out vec2 v_uv;
out vec3 v_color;
void main() {
  v_world = a_pos;
  v_uv = a_uv;
  v_color = a_color;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}`;

export const WATER_FS = `#version 300 es
precision highp float;
in vec3 v_world;
in vec2 v_uv;
in vec3 v_color;
out vec4 fragColor;
uniform float u_time;
uniform vec3 u_camPos;
uniform vec3 u_fogColor;
uniform float u_fogDensity;
uniform float u_daylight;
${NOISE}
void main() {
  float flow = fract(v_uv.y * 5.0 + u_time * 0.72 + v_uv.x * 0.35);
  float streak = (1.0 - smoothstep(0.0, 0.18, abs(fract(v_uv.x * 9.0 + v_uv.y * 2.0 + u_time * 0.15) - 0.5)));
  float foam = smoothstep(0.58, 0.92, noise2(vec2(v_uv.x * 12.0, v_uv.y * 18.0 - u_time * 2.0)));
  float bottomFoam = smoothstep(0.68, 1.0, v_uv.y) * (0.55 + 0.45 * sin(v_uv.x * 18.0 - u_time * 4.0 + v_uv.y * 8.0));
  float edge = smoothstep(0.0, 0.12, v_uv.x) * (1.0 - smoothstep(0.88, 1.0, v_uv.x));
  vec3 col = mix(vec3(0.16, 0.48, 0.62), vec3(0.88, 0.97, 0.96), foam * 0.72 + streak * 0.20);
  col = mix(col, v_color, 0.28);
  col = mix(col, vec3(0.96, 1.0, 0.98), bottomFoam * 0.55);
  col *= 0.88 + 0.12 * sin(v_uv.y * 30.0 - u_time * 3.0);
  float alpha = (0.62 + foam * 0.25 + streak * 0.12 + bottomFoam * 0.18) * edge;
  float dist = length(v_world - u_camPos);
  float fog = 1.0 - exp(-dist * u_fogDensity);
  col = mix(col, u_fogColor, clamp(fog, 0.0, 0.90));
  fragColor = vec4(col, alpha);
}`;
