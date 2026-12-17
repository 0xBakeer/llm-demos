// All GLSL ES 3.00 shader sources for The Lantern Tide.
// Zero dependencies; everything procedural.

export const WAKE_MAX = 20;

const NOISE = `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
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
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

// ---------------------------------------------------------------- fullscreen
export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------- sky
// Shared sky body: used by the reflection pass and the composite pass.
export const SKY_BODY = `
vec3 skyColor(vec3 dir, float time, vec3 glowDir) {
  float h = dir.y;
  vec3 zenith = vec3(0.012, 0.022, 0.065);
  vec3 mid = vec3(0.035, 0.065, 0.140);
  vec3 horizon = vec3(0.130, 0.170, 0.260);
  vec3 warm = vec3(0.62, 0.32, 0.15);

  float t = clamp(h, 0.0, 1.0);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, t));
  col = mix(col, zenith, smoothstep(0.18, 0.70, t));

  // last amber light low on the horizon, down-canal
  vec3 flat_ = normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-5));
  vec3 glowF = normalize(vec3(glowDir.x, 0.0, glowDir.z) + vec3(1e-5));
  float az = max(dot(flat_, glowF), 0.0);
  float band = exp(-pow((h - 0.015) / 0.075, 2.0)) * pow(az, 4.0);
  col += warm * band * 0.80;

  // below horizon fades to deep water-dark
  col = mix(col, vec3(0.015, 0.028, 0.048), smoothstep(0.0, -0.10, h));

  // stars
  vec3 sd = dir * 220.0;
  vec3 cell = floor(sd);
  float rnd = hash31(cell);
  vec3 f = fract(sd) - 0.5;
  float star = smoothstep(0.14, 0.0, length(f)) * step(0.9972, rnd) * smoothstep(0.04, 0.25, h);
  col += vec3(0.75, 0.82, 1.0) * star * (0.45 + 0.55 * sin(time * 1.3 + rnd * 40.0)) * 0.55;

  // thin cloud wisps near the horizon
  vec2 cp = dir.xz / max(h + 0.12, 0.04);
  float cl = fbm(cp * 1.6 + vec2(time * 0.004, 0.0));
  float wisp = smoothstep(0.52, 0.78, cl) * smoothstep(0.30, 0.04, abs(h - 0.05));
  col += vec3(0.045, 0.060, 0.095) * wisp;

  return col;
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform mat4 u_invViewProj;
uniform vec3 u_camPos;
uniform float u_time;
uniform vec3 u_glowDir;
${NOISE}
${SKY_BODY}
void main() {
  vec4 pn = u_invViewProj * vec4(v_uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 pf = u_invViewProj * vec4(v_uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(pf.xyz / pf.w - pn.xyz / pn.w);
  fragColor = vec4(skyColor(dir, u_time, u_glowDir), 1.0);
}
`;

// ---------------------------------------------------------------- scenery mesh
export const SCENERY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_color;
layout(location = 2) in float a_flag;
uniform mat4 u_viewProj;
out vec3 v_color;
out float v_flag;
out vec3 v_world;
void main() {
  v_color = a_color;
  v_flag = a_flag;
  v_world = a_pos;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}
`;

export const SCENERY_FS = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_flag;
in vec3 v_world;
out vec4 fragColor;
uniform vec3 u_camPos;
uniform vec3 u_fogColor;
${NOISE}
void main() {
  vec3 col = v_color;
  // roof tiles: subtle rows and staggered joints
  if (v_flag > 0.5 && v_flag < 1.5) {
    float row = fract(v_world.y * 4.5 + v_world.z * 0.35);
    float joint = fract((v_world.x + v_world.z) * 2.2 + floor(v_world.y * 4.5) * 0.5);
    col *= 0.80 + 0.20 * smoothstep(0.0, 0.22, row);
    col *= 1.0 - 0.14 * step(0.5, joint) * smoothstep(0.75, 1.0, row);
  } else if (v_flag > 1.5) {
    // stone: mottled blocks
    float m = vnoise(v_world.xz * 3.0 + v_world.y * 2.0);
    col *= 0.85 + 0.30 * m;
    float course = fract(v_world.y * 2.2);
    col *= 0.88 + 0.12 * smoothstep(0.0, 0.15, course);
  } else {
    // plaster walls: faint vertical weathering
    col *= 0.92 + 0.08 * vnoise(vec2(v_world.x * 2.0, v_world.y * 0.7));
  }
  float dist = length(v_world - u_camPos);
  float fogF = 1.0 - exp(-dist * 0.014);
  col = mix(col, u_fogColor, clamp(fogF, 0.0, 0.92));
  fragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- windows (additive glows)
export const WINDOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_center;
layout(location = 1) in vec2 a_size;
layout(location = 2) in vec3 a_color;
layout(location = 3) in float a_seed;
layout(location = 4) in vec2 a_corner;
uniform mat4 u_view;
uniform mat4 u_proj;
out vec2 v_uv;
out vec3 v_color;
out float v_seed;
void main() {
  vec4 vp = u_view * vec4(a_center, 1.0);
  vp.xy += a_corner * a_size;
  gl_Position = u_proj * vp;
  v_uv = a_corner;
  v_color = a_color;
  v_seed = a_seed;
}
`;

export const WINDOW_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_color;
in float v_seed;
out vec4 fragColor;
uniform float u_time;
void main() {
  vec2 q = abs(v_uv);
  float d = length(max(q - 0.55, 0.0));
  float win = smoothstep(0.45, 0.05, d);
  // muntin cross
  float cross_ = 1.0 - 0.55 * max(step(0.90, q.x), step(0.90, q.y)) * win;
  float halo = smoothstep(2.4, 0.7, length(v_uv)) * 0.16;
  float flick = 0.85 + 0.15 * sin(u_time * (1.3 + v_seed * 2.0) + v_seed * 40.0);
  float a = (win * cross_ + halo) * flick;
  fragColor = vec4(v_color * a, a);
}
`;

// ---------------------------------------------------------------- lantern whale
export const LANTERN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a_body;   // u, theta, radFactor, kind (0 body, 1 core, 2 eye)
layout(location = 1) in vec4 a_fin;    // finId, fu, fv, aux
layout(location = 2) in vec4 a_look;   // size, phase, hue, bright
layout(location = 3) in vec2 a_corner;

uniform mat4 u_view;
uniform mat4 u_proj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_time;
uniform float u_swimT;
uniform float u_beatAmp;
uniform float u_beatFreq;
uniform float u_beatPhase;
uniform float u_rollAmp;
uniform float u_finSweep;
uniform float u_finSweepFar;
uniform float u_finFwd;
uniform float u_flukePitch;
uniform float u_flukeSweep;
uniform float u_scale;
uniform float u_brightness;
uniform vec4 u_wake[${WAKE_MAX}];
uniform int u_wakeCount;
uniform float u_healT;
uniform float u_exhaleGlow;
uniform float u_eyeBlink;
uniform float u_pxScale;

out vec2 v_uv;
out vec3 v_color;
out float v_alpha;
out float v_seed;
out float v_px;

const float PI = 3.14159265;

vec3 spinePos(float u) {
  float x = mix(-8.0, 8.0, u);
  float tailW = pow(smoothstep(0.12, 1.0, u), 1.5);
  float amp = u_beatAmp * tailW;
  float ph = 2.0 * PI * (u * 1.25 - u_swimT * u_beatFreq) + u_beatPhase;
  float y = amp * sin(ph);
  float z = 0.30 * amp * sin(ph * 0.5 + 1.3) * smoothstep(0.35, 1.0, u);
  return vec3(x, y, z);
}

vec3 spineTangent(float u) {
  float e = 0.012;
  return normalize(spinePos(min(u + e, 1.0)) - spinePos(max(u - e, 0.0)));
}

float bodyRadius(float u) {
  float snout = smoothstep(0.0, 0.15, u);
  float g = sin(PI * clamp(pow(u, 0.62), 0.0, 1.0));
  float r = 1.55 * pow(max(g, 0.0), 0.85);
  r *= mix(1.0, 0.15, smoothstep(0.55, 0.97, u));
  r = mix(r, 0.85, (1.0 - snout) * (1.0 - smoothstep(0.0, 0.15, u)));
  return max(r, 0.06);
}

// frame at u: returns tangent T, lateral B, up N (before roll)
void spineFrame(float u, out vec3 T, out vec3 B, out vec3 N) {
  T = spineTangent(u);
  B = normalize(cross(T, vec3(0.0, 1.0, 0.0)));
  N = normalize(cross(B, T));
}

vec3 bodyPoint(float u, float theta, float rad, float phase, float size, out vec3 nrm) {
  vec3 S = spinePos(u);
  vec3 T, B, N;
  spineFrame(u, T, B, N);
  float roll = u_rollAmp * sin(2.0 * PI * (u * 0.7 - u_swimT * u_beatFreq * 0.6) + 0.9)
             * smoothstep(0.05, 0.5, u);
  float cr = cos(roll), sr = sin(roll);
  vec3 N2 = N * cr + B * sr;
  vec3 B2 = B * cr - N * sr;

  float r = bodyRadius(u);
  // ventral throat pleats
  float belly = smoothstep(0.25, 0.75, -cos(theta));
  float pleatMask = belly * (1.0 - smoothstep(0.30, 0.42, u)) * smoothstep(0.02, 0.09, u);
  r *= 1.0 + 0.055 * cos(theta * 18.0) * pleatMask;
  r *= rad;

  vec3 off = N2 * (cos(theta) * r) + B2 * (sin(theta) * r * 0.92);
  // dorsal hump
  float dorsal = smoothstep(0.50, 0.57, u) * (1.0 - smoothstep(0.65, 0.72, u))
               * (1.0 - smoothstep(0.12, 0.55, abs(theta)));
  off += N2 * (0.42 * dorsal * rad);

  nrm = normalize(N2 * cos(theta) + B2 * sin(theta) + vec3(1e-5));

  // gentle pendulum sway per lantern
  vec3 sway = (N2 * sin(u_time * 1.6 + phase * 6.28)
            + B2 * cos(u_time * 1.25 + phase * 4.1)) * (0.04 + 0.06 * size);
  return S + off + sway;
}

vec3 finPoint(int finId, float fu, float fv, float phase, float size, out vec3 nrm) {
  if (finId == 1 || finId == 2) {
    float side = (finId == 1) ? 1.0 : -1.0;
    float uA = 0.27;
    float thetaA = side * 1.35;
    vec3 dummy;
    vec3 root = bodyPoint(uA, thetaA, 1.0, phase, size, dummy);
    vec3 T, B, N;
    spineFrame(uA, T, B, N);
    float sweep = (finId == 1) ? u_finSweep : u_finSweepFar;
    // rest direction: out to the side, swept back along the flank, angled down
    vec3 d0 = normalize(B * side * 0.30 + T * 0.82 - N * 0.50);
    // fore-aft sweep around the vertical axis N (visible across the screen)
    float cs = cos(sweep), ss = sin(sweep);
    vec3 d = d0 * cs + cross(N, d0) * ss + N * dot(N, d0) * (1.0 - cs);
    // roll around the body axis T (swings the tip towards/away from camera)
    float cf = cos(u_finFwd), sf = sin(u_finFwd);
    d = d * cf + cross(T, d) * sf + T * dot(T, d) * (1.0 - cf);
    d = normalize(d);
    float finLen = 5.0;
    vec3 C = root + d * (finLen * fu) - N * (0.10 * fu * fu) - T * (0.10 * fu * fu);
    vec3 nf = normalize(cross(d, T) + vec3(0.0, 0.001, 0.0));
    vec3 chordDir = normalize(cross(nf, d));
    float chord = (1.30 * pow(max(1.0 - fu, 0.0), 0.6) + 0.12) * smoothstep(0.0, 0.10, fu + 0.02);
    vec3 P = C + chordDir * (fv * chord * 0.5);
    P += nf * (0.05 * sin(fu * 40.0) * smoothstep(0.6, 1.0, fv));
    // pendulum
    P += (nf * sin(u_time * 1.4 + phase * 5.0) + chordDir * cos(u_time * 1.1 + phase * 3.0))
       * (0.03 + 0.05 * size) * fu;
    nrm = nf;
    return P;
  } else {
    // flukes (finId == 3): tail fan, swept so the span gains screen width
    float uF = 0.86;
    vec3 S = spinePos(uF);
    vec3 T, B, N;
    spineFrame(uF, T, B, N);
    float span = 3.8;
    float cp = cos(u_flukePitch), sp = sin(u_flukePitch);
    vec3 chordAxis = normalize(T * cp + N * sp);
    vec3 spanAxis = normalize(B * cos(u_flukeSweep) + T * sin(u_flukeSweep));
    float x = fv;
    float ax = abs(x);
    float chord = 1.35 * (1.0 - 0.55 * ax) + 0.12;
    chord *= 1.0 - 0.18 * pow(abs(sin(x * 9.0)), 3.0) * smoothstep(0.2, 0.9, ax);
    float cpos = (fu - 0.35) * chord;
    vec3 P = S + spanAxis * (x * span) + chordAxis * cpos;
    P += N * (0.25 * ax * ax);
    P -= chordAxis * (0.25 * exp(-x * x * 40.0));
    P += (N * sin(u_time * 1.5 + phase * 5.0)) * (0.03 + 0.05 * size);
    nrm = normalize(cross(spanAxis, chordAxis));
    return P;
  }
}

vec3 eyePoint(float theta, vec3 off, out vec3 nrm) {
  float u = 0.075;
  vec3 dummy;
  vec3 c = bodyPoint(u, theta, 1.02, 0.0, 0.1, dummy);
  vec3 T, B, N;
  spineFrame(u, T, B, N);
  nrm = normalize(N * cos(theta) + B * sin(theta) + vec3(1e-5));
  return c + N * off.x + B * off.y + T * off.z;
}

void main() {
  float u = a_body.x;
  float theta = a_body.y;
  float rad = a_body.z;
  float kind = a_body.w;
  float size = a_look.x;
  float phase = a_look.y;

  vec3 P;
  vec3 nrm;
  if (kind > 1.5) {
    P = eyePoint(theta, a_fin.yzw, nrm);
  } else if (a_fin.x > 0.5) {
    P = finPoint(int(a_fin.x + 0.5), a_fin.y, a_fin.z, phase, size, nrm);
  } else {
    float r = (kind > 0.5) ? rad * 0.55 : rad;
    P = bodyPoint(u, theta, r, phase, size, nrm);
  }

  vec3 world = (u_model * vec4(P * u_scale, 1.0)).xyz;
  vec3 wn = normalize(mat3(u_model) * nrm);
  vec3 viewDir = normalize(u_camPos - world);
  float facing = dot(wn, viewDir);
  float dim = 0.30 + 0.70 * smoothstep(-0.35, 0.55, facing);
  if (kind > 0.5 && kind < 1.5) dim = max(dim, 0.80);   // hot core glows through
  if (kind > 1.5) dim *= u_eyeBlink;

  // ---- wake parting (world space, hand-fixed current) ----
  float push = 0.0;
  vec3 pushDir = vec3(0.0);
  for (int i = 0; i < ${WAKE_MAX} - 1; i++) {
    if (i >= u_wakeCount - 1) break;
    vec4 wa = u_wake[i];
    vec4 wb = u_wake[i + 1];
    float strength = max(wa.w, wb.w);
    if (strength < 0.01) continue;
    vec3 ab = wb.xyz - wa.xyz;
    float tt = clamp(dot(world - wa.xyz, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    vec3 c = wa.xyz + ab * tt;
    vec3 d = world - c;
    float dist = length(d);
    float R = 2.4 * u_scale;
    if (dist < R && dist > 1e-3) {
      float f = 1.0 - dist / R;
      f = f * f * strength;
      pushDir += (d / dist) * f;
      vec3 sw = cross(normalize(ab + vec3(1e-5)), d / dist);
      pushDir += sw * f * 0.9;
      push = max(push, f);
    }
  }
  world += pushDir * (1.7 * u_scale);

  // ---- heal ripple traveling head to tail ----
  float rip = 0.0;
  if (u_healT >= 0.0) {
    float front = u_healT * 0.5;
    float du = u - front;
    rip = exp(-du * du / 0.0035) * exp(-u_healT * 0.45);
    vec3 outward = normalize(world - u_model[3].xyz + vec3(1e-4));
    world += outward * rip * (1.1 * u_scale);
  }

  // ---- exhale surge near the blowhole ----
  float blow = exp(-pow((u - 0.05) / 0.05, 2.0)) * smoothstep(0.2, 0.9, cos(theta));
  float glow = u_exhaleGlow * blow;

  // ---- color ----
  vec3 warmA = vec3(1.0, 0.55, 0.20);
  vec3 warmB = vec3(1.0, 0.80, 0.52);
  vec3 warmC = vec3(1.0, 0.38, 0.14);
  vec3 col = mix(warmA, warmB, a_look.z);
  col = mix(col, warmC, smoothstep(0.65, 1.0, a_look.z) * 0.7);
  if (kind > 0.5 && kind < 1.5) col = mix(col, vec3(1.0, 0.86, 0.62), 0.45);
  if (kind > 1.5) col = vec3(1.0, 0.94, 0.80);

  float bright = a_look.w * u_brightness * dim;
  bright *= 1.0 + push * 1.6 + rip * 2.2 + glow * 2.5;
  bright *= 0.88 + 0.12 * sin(u_time * 2.1 + phase * 43.0);

  // ---- billboard ----
  vec4 vp = u_view * vec4(world, 1.0);
  float wsize = size * u_scale;
  vp.xy += a_corner * wsize;
  gl_Position = u_proj * vp;

  v_uv = a_corner;
  v_color = col;
  v_alpha = bright;
  v_seed = phase;
  float dist = length(world - u_camPos);
  v_px = wsize * u_pxScale / max(dist, 0.1);
}
`;

export const LANTERN_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_color;
in float v_alpha;
in float v_seed;
in float v_px;
out vec4 fragColor;
uniform float u_time;
void main() {
  vec2 uv = v_uv;
  // barrel silhouette (paper lantern / chochin)
  vec2 q = abs(uv);
  float d = pow(pow(q.x, 2.2) + pow(q.y * 0.92, 2.2), 1.0 / 2.2);
  float edge = smoothstep(1.0, 0.86, d);
  float detail = smoothstep(6.0, 14.0, v_px);
  // horizontal bamboo ribs
  float rib = sin(uv.y * 16.0 + v_seed * 6.28);
  float ribs = 1.0 - 0.38 * detail * smoothstep(0.70, 1.0, abs(rib));
  // faint vertical wires
  float wire = sin(uv.x * 10.0 + v_seed * 3.0);
  float wires = 1.0 - 0.12 * detail * smoothstep(0.80, 1.0, abs(wire));
  // dark wooden caps top and bottom
  float caps = smoothstep(0.70, 0.95, abs(uv.y));
  // hot core
  float core = smoothstep(0.75, 0.0, d);
  vec3 col = v_color * (0.55 + 0.45 * core);
  col *= ribs * wires;
  col *= 1.0 - 0.55 * caps * detail;
  col += vec3(1.0, 0.85, 0.60) * pow(core, 3.0) * 0.50;
  // soft outer halo
  float halo = smoothstep(1.6, 0.95, length(uv)) * 0.10;
  float a = (edge + halo) * v_alpha;
  a *= 0.92 + 0.08 * sin(u_time * 2.6 + v_seed * 51.0);
  fragColor = vec4(col * a, a);
}
`;

// ---------------------------------------------------------------- particles (CPU-driven lights)
export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec4 a_look;   // size, seed, hue, alpha
layout(location = 2) in vec2 a_corner;
uniform mat4 u_view;
uniform mat4 u_proj;
uniform vec3 u_camPos;
uniform float u_pxScale;
out vec2 v_uv;
out vec3 v_color;
out float v_alpha;
out float v_seed;
out float v_px;
void main() {
  vec4 vp = u_view * vec4(a_pos, 1.0);
  vp.xy += a_corner * a_look.x;
  gl_Position = u_proj * vp;
  vec3 warmA = vec3(1.0, 0.62, 0.28);
  vec3 warmB = vec3(1.0, 0.85, 0.60);
  v_color = mix(warmA, warmB, a_look.z);
  v_uv = a_corner;
  v_alpha = a_look.w;
  v_seed = a_look.y;
  float dist = length(a_pos - u_camPos);
  v_px = a_look.x * u_pxScale / max(dist, 0.1);
}
`;

// ---------------------------------------------------------------- composite: sky + water
export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_reflTex;
uniform mat4 u_invViewProj;
uniform mat4 u_viewProjR;
uniform vec3 u_camPos;
uniform float u_time;
uniform vec3 u_whalePos;
uniform vec3 u_fogColor;
uniform vec3 u_glowDir;
uniform vec4 u_ripples[8];
uniform int u_rippleCount;
${NOISE}
${SKY_BODY}

void main() {
  vec2 uv = v_uv;
  vec4 pn = u_invViewProj * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 pf = u_invViewProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(pf.xyz / pf.w - pn.xyz / pn.w);
  vec3 ro = u_camPos;

  if (dir.y > -0.002) {
    fragColor = vec4(skyColor(dir, u_time, u_glowDir), 1.0);
    return;
  }
  float t = -ro.y / dir.y;
  if (t < 0.0 || t > 500.0) {
    fragColor = vec4(skyColor(dir, u_time, u_glowDir), 1.0);
    return;
  }
  vec3 hit = ro + dir * t;
  vec2 p = hit.xz;
  float tm = u_time;

  // wave field: directional swells + chop
  vec2 grad = vec2(0.0);
  vec2 d1 = normalize(vec2(1.0, 0.35));
  vec2 d2 = normalize(vec2(-0.4, 1.0));
  vec2 d3 = normalize(vec2(0.7, -0.8));
  vec2 d4 = normalize(vec2(-0.9, -0.3));
  float k1 = 0.55, k2 = 0.9, k3 = 1.7, k4 = 3.1;
  float a1 = 0.050, a2 = 0.035, a3 = 0.018, a4 = 0.009;
  grad += d1 * (a1 * k1 * cos(dot(p, d1) * k1 + tm * 0.9));
  grad += d2 * (a2 * k2 * cos(dot(p, d2) * k2 + tm * 1.3 + 1.7));
  grad += d3 * (a3 * k3 * cos(dot(p, d3) * k3 + tm * 2.1 + 4.2));
  grad += d4 * (a4 * k4 * cos(dot(p, d4) * k4 + tm * 3.0 + 2.3));
  // noise chop
  float e = 0.35;
  float n0 = fbm(p * 0.9 + vec2(tm * 0.10, tm * 0.06));
  float nx = fbm((p + vec2(e, 0.0)) * 0.9 + vec2(tm * 0.10, tm * 0.06));
  float nz = fbm((p + vec2(0.0, e)) * 0.9 + vec2(tm * 0.10, tm * 0.06));
  grad += vec2(nx - n0, nz - n0) / e * 0.05;

  // interaction ripples
  for (int i = 0; i < 8; i++) {
    if (i >= u_rippleCount) break;
    vec4 rp = u_ripples[i];
    float age = tm - rp.z;
    if (age < 0.0 || age > 7.0) continue;
    vec2 d = p - rp.xy;
    float r = length(d) + 1e-4;
    float front = age * 2.4;
    float ring = exp(-pow((r - front) / 0.55, 2.0)) * exp(-age * 0.55) * rp.w;
    grad += (d / r) * ring * 0.55 * sin((r - front) * 5.0);
  }

  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = normalize(ro - hit);
  float fres = pow(1.0 - max(dot(V, n), 0.0), 4.0);
  fres = mix(0.03, 1.0, fres);

  // planar reflection with wave distortion -> broken ribbons
  vec4 rp4 = u_viewProjR * vec4(hit, 1.0);
  vec2 ruv = rp4.xy / max(rp4.w, 1e-4) * 0.5 + 0.5;
  ruv += vec2(n.x * 1.3, n.z * 1.6) * 0.042;
  float valid = step(0.0, rp4.w);
  vec3 refl = texture(u_reflTex, clamp(ruv, 0.001, 0.999)).rgb * 0.4;
  refl += texture(u_reflTex, clamp(ruv + vec2(0.0, 0.006), 0.001, 0.999)).rgb * 0.2;
  refl += texture(u_reflTex, clamp(ruv - vec2(0.0, 0.006), 0.001, 0.999)).rgb * 0.2;
  refl += texture(u_reflTex, clamp(ruv + vec2(0.005, 0.0), 0.001, 0.999)).rgb * 0.1;
  refl += texture(u_reflTex, clamp(ruv - vec2(0.005, 0.0), 0.001, 0.999)).rgb * 0.1;
  refl *= valid;

  vec3 deep = mix(vec3(0.010, 0.030, 0.055), vec3(0.028, 0.065, 0.105), smoothstep(0.0, 70.0, t));
  vec3 col = mix(deep, refl * vec3(0.95, 0.98, 1.05), fres * 0.78);

  // warm specular from the whale itself
  vec3 L = normalize(u_whalePos - hit);
  vec3 H = normalize(L + V);
  float ndh = max(dot(n, H), 0.0);
  col += vec3(1.0, 0.62, 0.30) * pow(ndh, 90.0) * 1.1;
  col += vec3(1.0, 0.50, 0.22) * pow(ndh, 14.0) * 0.10;

  // sparse glints
  float sp = vnoise(p * 7.0 + vec2(tm * 0.6, -tm * 0.4));
  col += vec3(1.0, 0.78, 0.48) * smoothstep(0.88, 0.97, sp) * 0.045;

  // distance fog into the horizon blue
  float fogF = 1.0 - exp(-t * 0.009);
  col = mix(col, u_fogColor * 0.75, fogF * 0.9);

  fragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- bloom + final
export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  fragColor = vec4(c * smoothstep(0.45, 0.85, l), 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
uniform vec2 u_dir;      // texel-sized step
void main() {
  vec3 c = texture(u_tex, v_uv).rgb * 0.227;
  c += texture(u_tex, v_uv + u_dir * 1.3846).rgb * 0.316;
  c += texture(u_tex, v_uv - u_dir * 1.3846).rgb * 0.316;
  c += texture(u_tex, v_uv + u_dir * 3.2308).rgb * 0.070;
  c += texture(u_tex, v_uv - u_dir * 3.2308).rgb * 0.070;
  fragColor = vec4(c, 1.0);
}
`;

export const FINAL_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_mainTex;
uniform sampler2D u_bloomTex;
uniform float u_time;
uniform vec2 u_res;
uniform float u_bloom;
${NOISE}
void main() {
  vec3 c = texture(u_mainTex, v_uv).rgb;
  vec3 b = texture(u_bloomTex, v_uv).rgb;
  c += b * u_bloom;
  // soft highlight rolloff
  c = vec3(1.0) - exp(-c * 1.35);
  // vignette
  vec2 q = (v_uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  float vig = smoothstep(1.15, 0.30, length(q) * 1.35);
  c *= mix(0.66, 1.0, vig);
  // fine grain
  float g = hash21(v_uv * u_res + fract(u_time) * 913.0);
  c += (g - 0.5) * 0.018;
  // gentle warm lift in highlights, cool shadows
  c = mix(c, c * vec3(0.92, 0.97, 1.08), 0.35 * (1.0 - smoothstep(0.0, 0.4, dot(c, vec3(0.33)))));
  fragColor = vec4(c, 1.0);
}
`;
