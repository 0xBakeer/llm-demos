// shaders.js — all GLSL ES 3.00 sources, written from scratch.
// No external libraries, no textures: every visual is procedural.

// ---------------------------------------------------------------------------
// Fullscreen triangle (gl_VertexID trick, no VBO needed)
// ---------------------------------------------------------------------------
export const BH_VERT = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Black hole raymarcher: null-geodesic deflection, volumetric accretion disk,
// Doppler beaming, polar jets, procedural Milky Way + starfield, photon ring.
// Units: Schwarzschild radius RS = 1, mass M = 0.5, c = 1.
// ---------------------------------------------------------------------------
export const BH_FRAG = `#version 300 es
precision highp float;
precision highp int;

out vec4 fragColor;

uniform vec2  uResolution;
uniform float uTime;        // simulation clock (waves, twinkle)
uniform float uDiskTime;    // disk advection clock
uniform vec3  uCamPos;
uniform vec3  uCamForward;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uTanFov;
uniform float uAspect;
uniform float uLensing;     // deflection strength multiplier (~1 = physical)
uniform float uSpin;        // 0..1 frame-dragging / ISCO shrink
uniform float uDiskInner;
uniform float uDiskOuter;
uniform float uDiskTemp;    // 0..1 temperature slider
uniform int   uPalette;     // 0 gold, 1 blue-white, 2 crimson
uniform float uDoppler;     // 0 or 1
uniform float uDiskBoost;   // >= 1, flare ups from accretion events
uniform float uJetsOn;      // 0 or 1
uniform float uJetStrength;

const float RS = 1.0;
const float M_BH = 0.5;
const float ESCAPE_R = 70.0;
const int   MAX_STEPS = 300;

// ------------------------- hash / value noise ------------------------------
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 w = fract(p);
  w = w * w * (3.0 - 2.0 * w);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, w.x), mix(n010, n110, w.x), w.y),
    mix(mix(n001, n101, w.x), mix(n011, n111, w.x), w.y),
    w.z);
}

float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}

float fbm4(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(3.1, 1.7, 9.2);
    a *= 0.5;
  }
  return s;
}

// ------------------------- palettes ----------------------------------------
vec3 paletteColor(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c;
  if (uPalette == 0) {
    // Gargantua Gold
    c = mix(vec3(0.45, 0.08, 0.01), vec3(1.00, 0.42, 0.08), smoothstep(0.0, 0.5, t));
    c = mix(c, vec3(1.00, 0.85, 0.55), smoothstep(0.5, 0.85, t));
    c = mix(c, vec3(1.00, 0.98, 0.92), smoothstep(0.85, 1.0, t));
  } else if (uPalette == 1) {
    // Quasar Blue-White
    c = mix(vec3(0.02, 0.05, 0.25), vec3(0.15, 0.35, 0.95), smoothstep(0.0, 0.5, t));
    c = mix(c, vec3(0.55, 0.75, 1.00), smoothstep(0.5, 0.85, t));
    c = mix(c, vec3(0.92, 0.96, 1.00), smoothstep(0.85, 1.0, t));
  } else {
    // Crimson Singularity
    c = mix(vec3(0.20, 0.005, 0.01), vec3(0.85, 0.06, 0.03), smoothstep(0.0, 0.5, t));
    c = mix(c, vec3(1.00, 0.30, 0.10), smoothstep(0.5, 0.85, t));
    c = mix(c, vec3(1.00, 0.75, 0.45), smoothstep(0.85, 1.0, t));
  }
  return c;
}

// ------------------------- accretion disk ----------------------------------
// Volumetric slab around y = 0. Differential Keplerian rotation shears the
// noise field into spiral MRI filaments; relativistic Doppler beaming + 
// gravitational redshift modulate temperature and intensity.
void sampleDisk(vec3 p, vec3 d, float stepLen, inout vec3 col, inout float trans) {
  float r = length(p.xz);
  if (r < uDiskInner * 0.85 || r > uDiskOuter * 1.1) return;
  float h = 0.035 + 0.03 * r;
  float vy = p.y / h;
  if (vy * vy > 9.0) return;
  float vert = exp(-vy * vy * 2.2);
  float env = smoothstep(uDiskInner * 0.85, uDiskInner * 1.25, r)
            * (1.0 - smoothstep(uDiskOuter * 0.70, uDiskOuter * 1.05, r));
  if (env <= 0.001) return;

  // co-rotating coordinates: differential rotation winds spiral shear bands
  float omega = sqrt(M_BH) / pow(r, 1.5);
  omega *= 1.0 + uSpin * 1.2 / (r * r + 0.5); // frame dragging near the hole
  float phi = atan(p.z, p.x);
  float a = phi - uDiskTime * omega + 3.2 * log(r);
  float rr = r * 1.7;
  vec3 q = vec3(cos(a) * rr, sin(a) * rr, p.y * 9.0 + uDiskTime * 0.09);

  float n1 = fbm3(q * 1.5);
  float n2 = fbm3(q * 5.0 + vec3(7.3, 1.2, 4.4));
  float fil = pow(clamp(1.0 - abs(2.0 * n1 - 1.0), 0.0, 1.0), 3.5);  // ridged filaments
  float fil2 = pow(clamp(1.0 - abs(2.0 * n2 - 1.0), 0.0, 1.0), 3.0); // fine strands
  float density = env * vert * (0.10 + 1.05 * fil) * (0.25 + 0.95 * fil2);
  if (density <= 0.002) return;

  // Shakura-Sunyaev-ish temperature profile T ~ r^-3/4
  float t = pow(uDiskInner / r, 0.75);
  t *= 0.55 + 0.75 * uDiskTemp;

  // relativistic Doppler beaming + gravitational redshift
  float g = 1.0;
  if (uDoppler > 0.5) {
    vec3 tv = normalize(vec3(-p.z, 0.0, p.x)); // prograde orbital direction
    float beta = min(0.92, sqrt(M_BH / r) * (1.0 + 0.25 * uSpin / r));
    float gamma = 1.0 / sqrt(1.0 - beta * beta);
    float cosT = dot(tv * beta, -d);           // velocity toward the camera
    g = 1.0 / (gamma * (1.0 - cosT));
    g *= sqrt(max(1.0 - RS / r, 0.05));        // gravitational redshift
  }

  float tObs = clamp(t * g, 0.0, 1.0);
  vec3 emis = paletteColor(tObs);
  float bright = (0.22 + 1.8 * t * t) * pow(g, 3.0) * uDiskBoost;
  col += trans * emis * bright * density * stepLen * 1.3;
  trans *= exp(-density * stepLen * 2.6);
}

// ------------------------- polar jets --------------------------------------
// Collimated helical magnetic plasma streams along the spin (y) axis.
void sampleJet(vec3 p, float stepLen, inout vec3 col, inout float trans) {
  if (uJetsOn < 0.5 || uJetStrength <= 0.001) return;
  float ay = abs(p.y);
  if (ay < 0.6 || ay > 10.0) return;
  float rho = length(p.xz);
  float w = 0.07 + 0.045 * ay;
  if (rho > w * 3.0) return;
  float radial = exp(-rho * rho / (w * w));
  float env = smoothstep(0.6, 1.5, ay) * (1.0 - smoothstep(6.5, 10.0, ay));
  float ang = atan(p.z, p.x);
  float helix = 0.5 + 0.5 * sin(ang * 2.0 + ay * 2.2 - uDiskTime * 0.9 + rho * 16.0);
  float n = fbm3(p * vec3(2.5, 0.9, 2.5) + vec3(0.0, -uDiskTime * 0.35, 0.0));
  float jet = radial * env * (0.3 + 0.7 * helix) * (0.35 + 0.9 * n) * uJetStrength;
  vec3 jcol = mix(vec3(0.30, 0.45, 1.0), vec3(0.85, 0.92, 1.0), radial);
  col += trans * jcol * jet * stepLen * 1.1;
  trans *= exp(-jet * stepLen * 0.7);
}

// ------------------------- deep space background ---------------------------
vec3 starLayer(vec3 d, float scale, float thresh, float size, float gain) {
  vec3 p = d * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  if (h < thresh) return vec3(0.0);
  vec3 off = (hash33(id) - 0.5) * 0.6;
  float dist = length(f - off);
  float bright = pow(hash13(id + 11.7), 6.0);
  float star = smoothstep(size, 0.0, dist) * (0.25 + bright * 2.5) * gain;
  vec3 tint = mix(vec3(0.55, 0.65, 1.0), vec3(1.0, 0.82, 0.55), hash13(id + 3.1));
  tint = mix(tint, vec3(1.0), 0.25);
  float tw = 0.85 + 0.15 * sin(uTime * 0.7 + h * 120.0);
  return tint * star * tw;
}

vec3 background(vec3 d) {
  vec3 col = vec3(0.004, 0.006, 0.016);
  // Milky Way band with domain-warped nebulae and dust lanes
  vec3 galN = normalize(vec3(0.45, 0.75, 0.35));
  float bd = dot(d, galN) * 2.8;
  float band = exp(-bd * bd);
  vec3 wp = d * 2.5;
  float warp = fbm3(wp * 2.0 + vec3(1.3, 4.1, 7.7));
  float n = fbm4(d * 3.5 + warp * 1.6);
  float dust = fbm3(d * 11.0 + vec3(5.0));
  vec3 neb = mix(vec3(0.015, 0.02, 0.05), vec3(0.09, 0.04, 0.20), n);
  neb += vec3(0.04, 0.10, 0.16) * pow(n, 3.0);
  neb += vec3(0.16, 0.07, 0.20) * pow(max(n - 0.55, 0.0), 2.0) * 2.0;
  neb *= 0.35 + 0.9 * band;
  neb *= 1.0 - 0.75 * smoothstep(0.4, 0.7, dust) * band;
  col += neb;
  col += starLayer(d,  90.0, 0.965, 0.10, 1.6);
  col += starLayer(d, 220.0, 0.900, 0.07, 0.9);
  col += starLayer(d, 520.0, 0.820, 0.05, 0.5);
  return col;
}

// ------------------------- main geodesic march -----------------------------
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  vec3 d = normalize(uCamForward
    + uCamRight * (uv.x * 2.0 * uTanFov)
    + uCamUp    * (uv.y * 2.0 * uTanFov));

  vec3 pos = uCamPos;
  vec3 hv = cross(pos, d);
  float h2 = dot(hv, hv);              // conserved angular momentum squared
  vec3 col = vec3(0.0);
  float trans = 1.0;
  float wind = 0.0;                    // winding angle near the photon sphere
  bool captured = false;
  bool escaped = false;

  for (int i = 0; i < MAX_STEPS; i++) {
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    if (r < RS * 1.01) { captured = true; break; }
    if (r > ESCAPE_R && dot(pos, d) > 0.0) { escaped = true; break; }

    float dt = clamp(0.14 * r, 0.04, 1.1);
    if (abs(pos.y) < 1.0 && r < uDiskOuter * 1.3) dt = min(dt, 0.12);
    if (r < 3.0) dt = min(dt, 0.10);

    // null-geodesic deflection in Schwarzschild geometry (Cartesian form)
    vec3 acc = -1.5 * uLensing * h2 * pos / (r2 * r2 * r);
    vec3 newPos = pos + d * dt + 0.5 * acc * dt * dt;
    vec3 newD = d + acc * dt;
    newD *= inversesqrt(dot(newD, newD));

    vec3 mid = 0.5 * (pos + newPos);
    float stepLen = length(newPos - pos);
    if (trans > 0.03) {
      sampleDisk(mid, newD, stepLen, col, trans);
      sampleJet(mid, stepLen, col, trans);
    }
    if (r < 2.6) wind += stepLen / r;

    pos = newPos;
    d = newD;
    if (trans < 0.02) break;
  }

  if (escaped) col += trans * background(d);
  else if (!captured) col += trans * background(d) * 0.6;

  // razor-sharp photon ring at the critical impact parameter + lensed echo
  float b = sqrt(h2);
  float bCrit = 2.598 * uLensing;
  float rb = (b - bCrit) / 0.045;
  float re = (b - bCrit * 1.10) / 0.06;
  float ring = exp(-rb * rb) * (0.5 + 0.5 * smoothstep(1.5, 5.0, wind));
  float echo = exp(-re * re) * 0.25;
  vec3 ringCol = paletteColor(0.95) * 1.4 + vec3(0.25);
  col += ringCol * (ring + echo) * (0.25 + 0.75 * trans) * uDiskBoost * 0.7;

  // filmic tonemap + gamma + subtle vignette
  col = vec3(1.0) - exp(-col);
  col = pow(col, vec3(0.4545));
  vec2 q = gl_FragCoord.xy / uResolution;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.18);

  fragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Instanced billboard particles (stars + TDE plasma). Additive blending.
// Manual occlusion against the black-hole shadow (no depth buffer).
// ---------------------------------------------------------------------------
export const PARTICLE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;   // static quad [-1..1]
layout(location = 1) in vec3 aPos;      // per-instance world position
layout(location = 2) in vec3 aColor;    // per-instance color
layout(location = 3) in float aSize;    // per-instance world-space half-size
layout(location = 4) in float aSeed;    // >0.5 marks bright stars (spikes)

uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform float uShadowR;

out vec2 vUv;
out vec3 vColor;
out float vSeed;
out float vOccl;

void main() {
  vec4 viewPos = uView * vec4(aPos, 1.0);
  viewPos.xy += aCorner * aSize;        // screen-aligned billboard
  gl_Position = uProj * viewPos;

  vUv = aCorner;
  vColor = aColor;
  vSeed = aSeed;

  // fade out instances hidden behind the event-horizon shadow
  vec3 L = aPos - uCamPos;
  float tca = dot(-uCamPos, L) / max(dot(L, L), 1e-6);
  float occl = 1.0;
  if (tca > 0.0 && tca < 1.0) {
    float d = length(uCamPos + L * tca);
    occl = smoothstep(uShadowR * 0.90, uShadowR * 1.08, d);
  }
  vOccl = occl;
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vColor;
in float vSeed;
in float vOccl;

uniform float uTime;
out vec4 fragColor;

void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float d2 = d * d;
  float core = exp(-d2 * 16.0);
  float glow = exp(-d2 * 3.5) * 0.45;
  vec2 a = abs(vUv);
  float spikes = (exp(-a.x * 18.0) * exp(-a.y * 2.0)
                + exp(-a.y * 18.0) * exp(-a.x * 2.0)) * 0.30 * step(0.5, vSeed);
  float tw = 0.92 + 0.08 * sin(uTime * 0.9 + vSeed * 40.0);
  vec3 col = vColor * (core * 1.7 + glow + spikes) * tw * vOccl;
  fragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Warped spacetime fabric grid: gravity-well funnel + gravitational-wave
// ripples (up to 8 concurrent wave packets), cyan -> violet, additive.
// ---------------------------------------------------------------------------
export const GRID_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;      // flat grid in the y = 0 plane

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uWellDepth;
uniform float uRippleT[8];
uniform float uRippleA[8];
uniform float uShadowR;

out vec3 vColor;
out float vAlpha;

void main() {
  vec3 p = aPos;
  float r = length(p.xz);

  // gravity well funnel
  float well = -uWellDepth * (1.0 / (0.30 * r + 1.0) - 0.033);

  // expanding gravitational-wave rings
  float rip = 0.0;
  for (int i = 0; i < 8; i++) {
    float age = uTime - uRippleT[i];
    if (uRippleA[i] > 0.001 && age > 0.0 && age < 40.0) {
      float front = age * 1.1;
      float x = r - front;
      rip += uRippleA[i] * sin(x * 1.3) * exp(-x * x * 0.02) * exp(-age * 0.07);
    }
  }
  p.y += well + rip;

  gl_Position = uViewProj * vec4(p, 1.0);

  vColor = mix(vec3(0.20, 0.85, 1.0), vec3(0.55, 0.30, 1.0), smoothstep(2.0, 24.0, r));
  float fade = (1.0 - smoothstep(20.0, 30.0, r)) * smoothstep(1.2, 2.2, r);
  vAlpha = fade * (0.05 + 0.35 * abs(rip) + 0.12 * exp(-r * 0.22));

  // occlusion behind the shadow
  vec3 L = p - uCamPos;
  float tca = dot(-uCamPos, L) / max(dot(L, L), 1e-6);
  if (tca > 0.0 && tca < 1.0) {
    float d = length(uCamPos + L * tca);
    vAlpha *= smoothstep(uShadowR * 0.88, uShadowR * 1.08, d);
  }
}
`;

export const GRID_FRAG = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;
void main() {
  fragColor = vec4(vColor * vAlpha, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Slingshot trajectory preview arc (dynamic line strip, flowing dash pulse)
// ---------------------------------------------------------------------------
export const ARC_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aT;
uniform mat4 uViewProj;
out float vT;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  vT = aT;
}
`;

export const ARC_FRAG = `#version 300 es
precision highp float;
in float vT;
uniform float uTime;
uniform vec3 uColor;
out vec4 fragColor;
void main() {
  float pulse = 0.55 + 0.45 * sin(vT * 60.0 - uTime * 3.0);
  float a = (1.0 - vT) * pulse;
  fragColor = vec4(uColor * a * 2.2, 1.0);
}
`;
