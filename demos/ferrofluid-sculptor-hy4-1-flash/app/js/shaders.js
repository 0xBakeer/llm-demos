// All GLSL ES 3.00 shaders for FERROFLUID SCULPTOR.
// Explicit precision qualifiers on every stage.

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
precision highp int;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const RAYMARCH_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uResolution;
uniform vec2  uJitter;
uniform float uTime;
uniform vec3  uCamPos;
uniform mat3  uCamBasis;      // columns: right, up, forward
uniform float uTanHalfFov;
uniform mat4  uViewProj;
uniform int   uMode;
uniform int   uPrevMode;
uniform float uModeMix;
uniform int   uMaterial;
uniform int   uPrevMaterial;
uniform float uMatMix;
uniform float uField;
uniform float uSharp;
uniform float uSpeed;
uniform float uSurgeAmp;
uniform float uSurgeRadius;
uniform vec4  uOrbs[8];       // xyz position, w polarity (+1 N, -1 S)
uniform int   uOrbCount;
uniform vec4  uProbe;         // xyz position, w activity
uniform float uFlux;

const float PI = 3.14159265359;
const float DISH_R = 3.02;
const float FLOOR_Y = -0.56;

// -----------------------------------------------------------------------------
// Math & SDF primitives
// -----------------------------------------------------------------------------
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba);
  float rr = r1 - r2;
  float a2 = l2 - rr * rr;
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  float x2 = dot(pa, pa) * l2 - y * y;
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

float sdCappedCylinder(vec3 p, float h, float r) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

// Triangular lattice: returns nearest lattice site to p (site spacing 1.0).
vec2 hexNearest(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  return p - (dot(a, a) < dot(b, b) ? a : b);
}

// -----------------------------------------------------------------------------
// Pool surface capillary height field
// -----------------------------------------------------------------------------
float poolHeight(vec2 q, int mode) {
  float r = length(q);
  float t = uTime * uSpeed;
  float men = 0.088 * smoothstep(2.30, 3.10, r);
  float w1 = 0.022 * sin(r * 5.4 - t * 3.0) * exp(-r * 0.34);
  float w2 = 0.012 * sin(q.x * 6.7 + t * 2.1) * cos(q.y * 6.1 - t * 1.7);
  float sg = uSurgeAmp * 0.19 * exp(-pow((r - uSurgeRadius) * 2.0, 2.0))
           * sin((r - uSurgeRadius) * 10.5);
  float pr = length(q - uProbe.xz);
  float pw = uProbe.w * 0.052 * sin(pr * 9.0 - t * 5.0) * exp(-pr * 1.15);
  float h = 0.105 + men + (w1 + w2) * (0.45 + 0.55 * uField) + sg + pw;
  if (mode == 1) {
    float a = atan(q.y, q.x) + t * 0.85 - r * 0.88;
    h += 0.135 * uField * pow(0.5 + 0.5 * sin(a * 4.0 + r * 2.2), 2.0)
       * smoothstep(3.10, 0.20, r);
  } else if (mode == 2) {
    h += 0.07 * uField * sin(q.x * 2.9) * cos(q.y * 2.9) * cos(t * 1.9)
       * smoothstep(3.10, 0.20, r);
  }
  return h;
}

// -----------------------------------------------------------------------------
// Levitating / pinching-off chrome droplets
// -----------------------------------------------------------------------------
float addDroplets(float d, vec3 p, int mode) {
  if (mode == 3) {
    if (length(p - vec3(0.0, 1.42, 0.0)) > 2.75) return d;
  } else if (p.y > 2.85 || length(p.xz) > 2.85) {
    return d;
  }
  float t = uTime * uSpeed;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float a = t * (0.36 + 0.085 * fi) * (mode == 1 ? 1.7 : 1.0) + fi * 1.83;
    float orbR = 0.95 + 0.46 * sin(fi * 2.17) + 0.22 * uField;
    float cyc = 0.5 + 0.5 * sin(t * 1.15 + fi * 1.27);
    float lift = 0.10 + (1.30 + 0.35 * uField) * cyc * cyc;
    float sz = (0.067 + 0.036 * sin(fi * 1.61 + 0.7)) * (0.75 + 0.35 * uField);
    vec3 dp;
    if (mode == 3) {
      float inc = fi * 1.05 + t * 0.32;
      vec3 dir = vec3(cos(a) * sin(inc), cos(inc), sin(a) * sin(inc));
      dp = vec3(0.0, 1.42, 0.0) + dir * (1.05 + 0.65 * cyc);
    } else {
      float h = poolHeight(vec2(cos(a), sin(a)) * orbR, mode);
      dp = vec3(cos(a) * orbR, h + lift, sin(a) * orbR);
    }
    // Stretch along the direction of motion / field gradient
    vec3 rad = vec3(sz * 0.84, sz * (1.10 + 0.55 * cyc), sz * 0.84);
    float dd = sdEllipsoid(p - dp, rad);
    d = smin(d, dd, 0.13);
  }
  return d;
}

// -----------------------------------------------------------------------------
// Magnetic orb liquid-metal bridges
// -----------------------------------------------------------------------------
float addOrbBridges(float d, vec3 p, int mode) {
  if (p.y > 2.45) return d;
  for (int k = 0; k < 8; k++) {
    if (k >= uOrbCount) break;
    vec3 o = uOrbs[k].xyz;
    float pol = uOrbs[k].w;
    if (pol < 0.0) continue;
    float r = length(o.xz);
    if (r > 3.05) continue;
    float hb = poolHeight(o.xz, mode);
    float span = o.y - hb - 0.14;
    if (span < 0.04 || span > 2.1) continue;
    vec3 base = vec3(o.x, hb - 0.07, o.z);
    vec3 tip = vec3(o.x, o.y - 0.09, o.z);
    float br = mix(0.235, 0.075, clamp(span / 2.1, 0.0, 1.0)) * (0.7 + 0.4 * uField);
    float cd = sdRoundCone(p, base, tip, br, 0.028);
    d = smin(d, cd, 0.19);
  }
  return d;
}

// -----------------------------------------------------------------------------
// Mode 0 & 1: Rosensweig hexagonal crown / Spiral vortex
// -----------------------------------------------------------------------------
float fluidHexCrown(vec3 p, int mode) {
  float r = length(p.xz);
  float h = poolHeight(p.xz, mode);
  float d = length(max(vec2(p.y - h, r - DISH_R), 0.0))
          + min(max(p.y - h, r - DISH_R), 0.0) - 0.078;
  d = max(d, -p.y - 0.34);

  float spacing = mix(0.70, 0.54, uSharp);
  vec2 c0 = hexNearest(p.xz / spacing);
  // Nearest hexagonal site + its six nearest neighbours
  vec2 centers[7];
  centers[0] = c0;
  centers[1] = c0 + vec2( 1.0,  0.0);
  centers[2] = c0 + vec2(-1.0,  0.0);
  centers[3] = c0 + vec2( 0.5,  0.8660254);
  centers[4] = c0 + vec2(-0.5,  0.8660254);
  centers[5] = c0 + vec2( 0.5, -0.8660254);
  centers[6] = c0 + vec2(-0.5, -0.8660254);

  for (int i = 0; i < 7; i++) {
    vec2 wc = centers[i] * spacing;
    float cr = length(wc);
    if (cr > 3.14) continue;
    float env = smoothstep(3.04, 2.20, cr);
    float dip = 0.34 + 0.98 * exp(-cr * cr * 0.135);

    vec2 toProbe = uProbe.xz - wc;
    float pd2 = dot(toProbe, toProbe);
    float pull = uProbe.w * 2.0 * exp(-pd2 * 0.88);
    vec2 tilt = toProbe * (uProbe.w * 0.40 * exp(-pd2 * 0.65));

    float orbPull = 0.0;
    for (int k = 0; k < 8; k++) {
      if (k >= uOrbCount) break;
      vec3 o = uOrbs[k].xyz;
      vec2 dv = o.xz - wc;
      float od2 = dot(dv, dv);
      float g = exp(-od2 * 0.95);
      float pol = uOrbs[k].w;
      orbPull += g * (pol > 0.0 ? 1.35 : 0.80);
      tilt += dv * (g * (pol > 0.0 ? 0.36 : -0.30));
    }

    float sr = abs(cr - uSurgeRadius);
    float surge = uSurgeAmp * 1.35 * exp(-sr * sr * 2.0);
    float phase = hash21(floor(centers[i] + 0.5)) * 6.28318;
    float breath = 0.80 + 0.20 * sin(uTime * uSpeed * 2.15 + cr * 2.0 + phase);
    float H = (0.16 + uField * (dip + pull + orbPull) * 0.90 * breath + surge) * env;

    if (mode == 1) {
      float a = atan(wc.y, wc.x) - uTime * uSpeed * 0.85 + cr * 0.85;
      float ridge = pow(0.5 + 0.5 * sin(a * 4.0), 1.65);
      H *= (0.52 + 0.90 * ridge);
      tilt += vec2(-wc.y, wc.x) * (0.17 * uField);
    }
    H = max(H, 0.045);
    float r1 = mix(0.185, 0.112, uSharp) * (0.80 + 0.22 * clamp(H, 0.0, 2.0));
    float r2 = mix(0.036, 0.010, uSharp);
    vec3 dir = normalize(vec3(tilt.x, 1.0, tilt.y));
    vec3 base = vec3(wc.x, h - 0.10, wc.y);
    vec3 tip = base + dir * (H + 0.10);
    d = smin(d, sdRoundCone(p, base, tip, r1, r2), 0.155);
  }
  d = addOrbBridges(d, p, mode);
  return addDroplets(d, p, mode);
}

// -----------------------------------------------------------------------------
// Mode 2: Crystalline standing-wave lattice of chrome pyramids
// -----------------------------------------------------------------------------
float sdPyramidCone(vec3 p, vec3 base, float H, float w, float sharp) {
  vec3 q = p - base;
  float y = clamp(q.y, 0.0, H);
  float rad = w * pow(max(1.0 - y / H, 0.0), mix(0.92, 1.28, sharp));
  rad = sqrt(rad * rad + 0.008 * 0.008);
  vec2 a = abs(q.xz) - vec2(rad);
  float d2 = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0);
  float dy = max(-q.y, q.y - H);
  return length(max(vec2(d2, dy), 0.0)) + min(max(d2, dy), 0.0) - 0.022;
}

float fluidLattice(vec3 p) {
  float r = length(p.xz);
  float h = poolHeight(p.xz, 2);
  float d = length(max(vec2(p.y - h, r - DISH_R), 0.0))
          + min(max(p.y - h, r - DISH_R), 0.0) - 0.078;
  d = max(d, -p.y - 0.34);

  float spacing = mix(0.74, 0.58, uSharp);
  vec2 c0 = floor(p.xz / spacing + 0.5);
  float t = uTime * uSpeed;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = c0 + vec2(float(i), float(j));
      vec2 wc = cell * spacing;
      float cr = length(wc);
      if (cr > 3.12) continue;
      float env = smoothstep(3.02, 2.15, cr);
      float inter = 0.45 + 0.55 * cos(wc.x * 1.85) * cos(wc.y * 1.85);
      float phase = hash21(cell + 13.7) * 6.28318;
      float breath = 0.72 + 0.28 * sin(t * 2.6 + phase + cr * 0.9);
      float pd2 = dot(uProbe.xz - wc, uProbe.xz - wc);
      float pull = uProbe.w * 1.55 * exp(-pd2 * 0.85);
      float orbPull = 0.0;
      for (int k = 0; k < 8; k++) {
        if (k >= uOrbCount) break;
        vec2 dv = uOrbs[k].xz - wc;
        orbPull += exp(-dot(dv, dv) * 1.0) * 1.10;
      }
      float sr = abs(cr - uSurgeRadius);
      float surge = uSurgeAmp * 1.25 * exp(-sr * sr * 2.0);
      float H = (0.18 + uField * (0.55 + 1.05 * inter + pull + orbPull) * breath + surge) * env;
      float w = mix(0.235, 0.155, uSharp) * (0.85 + 0.18 * clamp(H, 0.0, 2.0));
      vec3 base = vec3(wc.x, h - 0.09, wc.y);
      d = smin(d, sdPyramidCone(p, base, H + 0.09, w, uSharp), 0.13);
    }
  }
  d = addOrbBridges(d, p, 2);
  return addDroplets(d, p, 2);
}

// -----------------------------------------------------------------------------
// Mode 3: Zero-G levitating spiked liquid-metal sphere
// -----------------------------------------------------------------------------
float fluidZeroG(vec3 p) {
  float t = uTime * uSpeed;
  vec3 c = vec3(0.0, 1.42 + 0.11 * sin(t * 1.25), 0.0);
  c.xz += uProbe.xz * (uProbe.w * 0.10);
  float rad = 0.78 + 0.055 * uField * sin(t * 1.9);
  vec3 q = p - c;
  vec3 n = normalize(q + vec3(1e-5));
  float und = 0.055 * sin(n.x * 7.0 + t * 2.0) * sin(n.y * 6.0 - t * 1.6) * sin(n.z * 7.0 + t * 1.7);
  float d = length(q) - rad + und * (0.4 + 0.6 * uField);

  const float PHI = 1.6180339;
  vec3 dirs[12];
  dirs[0]  = normalize(vec3( 0.0,  1.0,  PHI));
  dirs[1]  = normalize(vec3( 0.0, -1.0,  PHI));
  dirs[2]  = normalize(vec3( 0.0,  1.0, -PHI));
  dirs[3]  = normalize(vec3( 0.0, -1.0, -PHI));
  dirs[4]  = normalize(vec3( 1.0,  PHI,  0.0));
  dirs[5]  = normalize(vec3(-1.0,  PHI,  0.0));
  dirs[6]  = normalize(vec3( 1.0, -PHI,  0.0));
  dirs[7]  = normalize(vec3(-1.0, -PHI,  0.0));
  dirs[8]  = normalize(vec3( PHI,  0.0,  1.0));
  dirs[9]  = normalize(vec3(-PHI,  0.0,  1.0));
  dirs[10] = normalize(vec3( PHI,  0.0, -1.0));
  dirs[11] = normalize(vec3(-PHI,  0.0, -1.0));

  vec3 probeDir = normalize(vec3(uProbe.x - c.x, 0.85, uProbe.z - c.z));
  for (int i = 0; i < 12; i++) {
    vec3 dir = normalize(dirs[i] + 0.04 * vec3(sin(t + float(i)), cos(t * 0.8 + float(i)), sin(t * 0.7)));
    float align = max(dot(dir, probeDir), 0.0);
    float breath = 0.75 + 0.25 * sin(t * 2.2 + float(i) * 1.73);
    float H = (0.36 + uField * (0.54 + uProbe.w * 1.25 * pow(align, 3.0)) * breath);
    H += uSurgeAmp * 0.85;
    vec3 base = c + dir * (rad - 0.13);
    vec3 tip = c + dir * (rad + H);
    float r1 = mix(0.175, 0.105, uSharp);
    float r2 = mix(0.034, 0.009, uSharp);
    d = smin(d, sdRoundCone(p, base, tip, r1, r2), 0.17);
  }
  // Orb attraction: small satellite blobs pulled toward pinned magnets
  for (int k = 0; k < 8; k++) {
    if (k >= uOrbCount) break;
    vec3 o = uOrbs[k].xyz;
    vec3 mid = mix(c, o, 0.62);
    d = smin(d, sdEllipsoid(p - mid, vec3(0.12, 0.12, 0.12)), 0.16);
  }
  return addDroplets(d, p, 3);
}

float mapFluidMode(vec3 p, int mode) {
  if (mode == 0 || mode == 1) return fluidHexCrown(p, mode);
  if (mode == 2) return fluidLattice(p);
  return fluidZeroG(p);
}

float mapFluid(vec3 p) {
  if (uModeMix >= 0.999) return mapFluidMode(p, uMode);
  float a = mapFluidMode(p, uPrevMode);
  float b = mapFluidMode(p, uMode);
  return mix(a, b, uModeMix);
}

// -----------------------------------------------------------------------------
// Containment dish, magnetic orbs & studio floor
// -----------------------------------------------------------------------------
float mapDish(vec3 p) {
  float rim = max(sdCappedCylinder(p - vec3(0.0, -0.15, 0.0), 0.23, 3.52),
                 -sdCappedCylinder(p - vec3(0.0, -0.15, 0.0), 0.34, 3.13));
  float base = sdCappedCylinder(p - vec3(0.0, -0.36, 0.0), 0.065, 3.46);
  return min(rim - 0.018, base - 0.014);
}

float mapOrbs(vec3 p, out float polarity) {
  float d = 1e5;
  polarity = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= uOrbCount) break;
    float r = length(p - uOrbs[k].xyz) - 0.185;
    if (r < d) { d = r; polarity = uOrbs[k].w; }
  }
  if (uProbe.w > 0.001) {
    float rp = length(p - uProbe.xyz) - 0.115 * (0.4 + 0.6 * uProbe.w);
    if (rp < d) { d = rp; polarity = 2.0; }
  }
  return d;
}

vec2 mapScene(vec3 p) {
  vec2 res = vec2(mapFluid(p), 1.0);
  float dd = mapDish(p);
  if (dd < res.x) res = vec2(dd, 2.0);
  float pol;
  float dobs = mapOrbs(p, pol);
  if (dobs < res.x) res = vec2(dobs, pol > 1.5 ? 3.2 : (pol < 0.0 ? 3.5 : 3.0));
  float fl = p.y - FLOOR_Y;
  if (fl < res.x) res = vec2(fl, 4.0);
  return res;
}

// Conservative bounding volume to skip expensive detail far away
float mapBound(vec3 p) {
  vec2 dc = abs(vec2(length(p.xz), p.y - 0.92)) - vec2(3.80, 2.35);
  float b = length(max(dc, 0.0)) + min(max(dc.x, dc.y), 0.0);
  if (uMode == 3 || uPrevMode == 3) {
    b = min(b, length(p - vec3(0.0, 1.42, 0.0)) - 2.35);
  }
  for (int k = 0; k < 8; k++) {
    if (k >= uOrbCount) break;
    b = min(b, length(p - uOrbs[k].xyz) - 0.25);
  }
  if (uProbe.w > 0.001) b = min(b, length(p - uProbe.xyz) - 0.18);
  return b;
}

// -----------------------------------------------------------------------------
// Raymarching, normals, ambient occlusion, soft shadows
// -----------------------------------------------------------------------------
vec2 march(vec3 ro, vec3 rd, float tMax) {
  float t = 0.02;
  float mat = 0.0;
  for (int i = 0; i < 160; i++) {
    vec3 p = ro + rd * t;
    float cb = min(mapBound(p), p.y - FLOOR_Y);
    if (cb > 0.18) {
      t += cb * 0.90;
    } else {
      vec2 h = mapScene(p);
      // Half-pixel fattened hit threshold: analytically antialiases razor-thin silhouettes
      float px = t * uTanHalfFov * 2.0 / uResolution.y;
      if (h.x < max(0.0008, px * 0.62)) { mat = h.y; break; }
      t += max(h.x * 0.48, px * 0.12);
    }
    if (t > tMax) break;
  }
  return vec2(t, mat);
}

vec3 calcNormal(vec3 p, float mat) {
  const vec2 e = vec2(0.0024, -0.0024);
  if (mat > 0.5 && mat < 1.5) {
    return normalize(
      e.xyy * mapFluid(p + e.xyy) +
      e.yyx * mapFluid(p + e.yyx) +
      e.yxy * mapFluid(p + e.yxy) +
      e.xxx * mapFluid(p + e.xxx)
    );
  }
  return normalize(
    e.xyy * mapScene(p + e.xyy).x +
    e.yyx * mapScene(p + e.yyx).x +
    e.yxy * mapScene(p + e.yxy).x +
    e.xxx * mapScene(p + e.xxx).x
  );
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0, sca = 1.0;
  for (int i = 0; i < 3; i++) {
    float h = 0.045 + 0.135 * float(i);
    float d = mapFluidMode(p + n * h, uMode);
    occ += (h - d) * sca;
    sca *= 0.68;
  }
  return clamp(1.0 - 2.5 * occ, 0.14, 1.0);
}

float softShadow(vec3 ro, vec3 rd, float maxT) {
  float res = 1.0, t = 0.06;
  for (int i = 0; i < 10; i++) {
    float h = mapFluidMode(ro + rd * t, uMode);
    res = min(res, 11.0 * h / t);
    t += clamp(h, 0.045, 0.42);
    if (res < 0.025 || t > maxT) break;
  }
  return clamp(res, 0.0, 1.0);
}

// -----------------------------------------------------------------------------
// Procedural studio PBR environment (overhead softboxes + cool/warm rims)
// -----------------------------------------------------------------------------
float softbox(vec2 uv, vec2 center, vec2 halfSize, float feather) {
  vec2 q = abs(uv - center) - halfSize;
  return 1.0 - smoothstep(-feather, feather, max(q.x, q.y));
}

vec3 studioEnv(vec3 d) {
  vec3 col = mix(vec3(0.005, 0.007, 0.012), vec3(0.018, 0.024, 0.034),
                 smoothstep(-0.35, 0.85, d.y));
  // Ceiling softbox strips, projected onto plane y = 3.6
  if (d.y > 0.04) {
    vec2 uv = d.xz / d.y * 3.6;
    float s1 = softbox(uv, vec2(-1.65, -0.45), vec2(0.20, 5.2), 0.34);
    float s2 = softbox(uv, vec2( 1.80, -0.20), vec2(0.16, 4.8), 0.30);
    float s3 = softbox(uv, vec2( 0.00,  1.35), vec2(1.85, 0.26), 0.36);
    float s4 = softbox(uv, vec2(-3.55,  1.80), vec2(0.14, 2.4), 0.28);
    col += vec3(1.00, 0.99, 0.97) * s1 * 6.4;
    col += vec3(0.88, 0.96, 1.00) * s2 * 4.6;
    col += vec3(0.96, 0.98, 1.00) * s3 * 2.3;
    col += vec3(0.62, 0.90, 1.00) * s4 * 2.0;
  }
  // Cool cyan rim panel (left-back)
  float cyan = pow(max(dot(d, normalize(vec3(-0.86, 0.22, -0.46))), 0.0), 15.0);
  col += vec3(0.12, 0.78, 1.15) * cyan * 2.6;
  // Warm gold rim panel (right-back)
  float gold = pow(max(dot(d, normalize(vec3( 0.88, 0.18, -0.42))), 0.0), 13.0);
  col += vec3(1.20, 0.66, 0.24) * gold * 2.0;
  // Induction coil underglow near horizon
  float under = smoothstep(0.12, -0.30, d.y);
  col += vec3(0.02, 0.24, 0.34) * under * under * (0.35 + 0.4 * uField);
  return col;
}

// -----------------------------------------------------------------------------
// Curated liquid-metal materials
// -----------------------------------------------------------------------------
struct Material {
  vec3 base;
  vec3 f0;
  float rough;
  float irid;
  float glow;
  vec3 glowCol;
  vec3 rimCol;
};

Material materialPreset(int id) {
  Material m;
  if (id == 0) { // Obsidian Mercury
    m.base = vec3(0.006, 0.008, 0.012);
    m.f0 = vec3(0.34, 0.37, 0.42);
    m.rough = 0.032; m.irid = 0.0; m.glow = 0.0;
    m.glowCol = vec3(0.0); m.rimCol = vec3(0.40, 0.78, 1.0);
  } else if (id == 1) { // Iridescent Bismuth
    m.base = vec3(0.022, 0.018, 0.032);
    m.f0 = vec3(0.44, 0.42, 0.52);
    m.rough = 0.045; m.irid = 1.0; m.glow = 0.03;
    m.glowCol = vec3(0.35, 0.14, 0.62);
    m.rimCol = vec3(0.45, 0.85, 1.0);
  } else if (id == 2) { // Molten Gold
    m.base = vec3(0.13, 0.072, 0.016);
    m.f0 = vec3(0.96, 0.66, 0.24);
    m.rough = 0.055; m.irid = 0.0; m.glow = 0.16;
    m.glowCol = vec3(1.0, 0.42, 0.06);
    m.rimCol = vec3(1.0, 0.64, 0.22);
  } else { // Plasma Cobalt
    m.base = vec3(0.006, 0.022, 0.075);
    m.f0 = vec3(0.32, 0.54, 0.94);
    m.rough = 0.040; m.irid = 0.14; m.glow = 0.42;
    m.glowCol = vec3(0.06, 0.76, 1.0);
    m.rimCol = vec3(0.16, 0.90, 1.0);
  }
  return m;
}

Material currentMaterial() {
  Material a = materialPreset(uPrevMaterial);
  Material b = materialPreset(uMaterial);
  Material m;
  float k = smoothstep(0.0, 1.0, uMatMix);
  m.base = mix(a.base, b.base, k);
  m.f0 = mix(a.f0, b.f0, k);
  m.rough = mix(a.rough, b.rough, k);
  m.irid = mix(a.irid, b.irid, k);
  m.glow = mix(a.glow, b.glow, k);
  m.glowCol = mix(a.glowCol, b.glowCol, k);
  m.rimCol = mix(a.rimCol, b.rimCol, k);
  return m;
}

vec3 thinFilm(float cosTheta, float thickness) {
  float sinT2 = max(0.0, 1.0 - cosTheta * cosTheta);
  float opd = 2.0 * thickness * sqrt(max(0.08, 1.0 - sinT2 / 2.25));
  vec3 phase = 6.28318 * opd / vec3(0.66, 0.54, 0.44) + vec3(0.0, 2.1, 4.2);
  return 0.5 + 0.5 * cos(phase);
}

vec3 ggxSpec(vec3 n, vec3 v, vec3 l, float rough, vec3 f0) {
  vec3 h = normalize(v + l);
  float ndh = max(dot(n, h), 0.0);
  float ndv = max(dot(n, v), 0.001);
  float ndl = max(dot(n, l), 0.0);
  float a = max(rough * rough, 0.0009);
  float a2 = a * a;
  float den = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * den * den + 1e-6);
  float gv = ndv / (ndv * (1.0 - a) + a);
  float gl = ndl / (ndl * (1.0 - a) + a);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  return D * gv * gl * F * ndl;
}

vec3 shadeFluid(vec3 p, vec3 n, vec3 rd, Material m) {
  vec3 v = -rd;
  vec3 r = reflect(rd, n);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 5.0);
  float ao = calcAO(p, n);

  vec3 keyDir = normalize(vec3(-0.42, 0.90, 0.14));
  float sh = softShadow(p + n * 0.012, keyDir, 2.8);
  float direct = 0.42 + 0.58 * sh;

  vec3 env = studioEnv(r);
  vec3 F = m.f0 + (vec3(1.0) - m.f0) * fres;
  vec3 col = m.base * (0.4 + 0.6 * ao) + env * F * (0.92 + 0.08 * ao) * direct;

  // Crisp studio softbox direct highlights
  vec3 l1 = normalize(vec3(-0.55, 0.80, 0.25));
  vec3 l2 = normalize(vec3( 0.72, 0.62, -0.30));
  vec3 l3 = normalize(vec3(-0.80, 0.28, -0.54));
  col += ggxSpec(n, v, l1, m.rough * 1.45, F) * vec3(5.2, 5.1, 5.0) * sh;
  col += ggxSpec(n, v, l2, m.rough * 1.65, F) * vec3(2.1, 2.5, 2.8);
  col += ggxSpec(n, v, l3, m.rough * 1.85, F) * vec3(0.35, 1.5, 2.2);

  // Thin-film spectral interference along spike curvature
  if (m.irid > 0.001) {
    float thick = 0.62 + 0.34 * sin(p.y * 3.1 + p.x * 1.7 - p.z * 1.3)
                + 0.16 * sin(p.y * 7.2 + uTime * uSpeed * 0.6);
    vec3 film = thinFilm(ndv, thick);
    col += film * env * m.irid * (0.52 + 0.48 * fres) * 0.85;
  }

  // Magnetic trough luminescence (molten gold / plasma cobalt)
  if (m.glow > 0.001) {
    float trough = smoothstep(0.55, 0.06, p.y) * (1.0 - fres);
    float pulse = 0.78 + 0.22 * sin(uTime * uSpeed * 2.4);
    col += m.glowCol * m.glow * (trough * 0.85 + fres * 0.45) * pulse * (0.5 + 0.5 * uField);
  }

  // Studio rim brilliance
  float rim = pow(1.0 - ndv, 3.4) * ao;
  col += m.rimCol * rim * (0.18 + 0.22 * uField);

  // Electromagnetic surge flash along spike tips
  col += vec3(0.35, 0.85, 1.0) * uSurgeAmp * smoothstep(0.35, 1.5, p.y) * 0.28;
  return col;
}

vec3 shadeDish(vec3 p, vec3 n, vec3 rd) {
  vec3 v = -rd;
  vec3 r = reflect(rd, n);
  float rlen = length(p.xz);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  // Radial brushed titanium grain
  float ang = atan(p.z, p.x);
  float brush = 0.5 + 0.5 * sin(rlen * 165.0 + sin(ang * 3.0) * 0.4);
  float groove = 0.5 + 0.5 * sin(rlen * 42.0);
  vec3 base = vec3(0.028, 0.034, 0.043) * (0.86 + 0.14 * brush) * (0.92 + 0.08 * groove);
  vec3 env = studioEnv(r);
  float fres = pow(1.0 - ndv, 4.0);
  vec3 col = base + env * (vec3(0.16, 0.19, 0.23) + 0.45 * fres) * 0.55;
  col += ggxSpec(n, v, normalize(vec3(-0.55, 0.80, 0.25)), 0.19, vec3(0.30)) * vec3(1.8) * 0.4;

  // Induction coil seams glowing beneath the titanium lip
  float coil = 0.0;
  coil += exp(-pow((rlen - 3.48) * 26.0, 2.0)) * smoothstep(0.02, -0.18, p.y);
  coil += exp(-pow((rlen - 3.62) * 18.0, 2.0)) * smoothstep(-0.20, -0.40, p.y);
  float pulse = 0.75 + 0.25 * sin(uTime * uSpeed * 3.0);
  col += vec3(0.10, 0.72, 1.0) * coil * pulse * (0.35 + 0.65 * uField + uSurgeAmp);
  return col;
}

vec3 shadeOrb(vec3 p, vec3 n, vec3 rd, float pol) {
  vec3 v = -rd;
  vec3 r = reflect(rd, n);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 4.0);
  vec3 tint = pol > 1.5 ? vec3(0.70, 0.95, 1.0)
            : (pol < 0.0 ? vec3(1.0, 0.72, 0.35) : vec3(0.35, 0.90, 1.0));
  vec3 col = vec3(0.015, 0.02, 0.028) + studioEnv(r) * (vec3(0.55) + 0.45 * fres);
  col += ggxSpec(n, v, normalize(vec3(-0.55, 0.80, 0.25)), 0.05, vec3(0.65)) * vec3(4.0);
  // Equatorial luminous flux ring
  float band = exp(-pow(n.y * 7.5, 2.0));
  col += tint * band * (0.95 + 0.4 * sin(uTime * 4.0)) * (0.7 + 0.5 * uField);
  col += tint * fres * 0.45;
  return col;
}

vec3 shadeFloor(vec3 p, vec3 n, vec3 rd) {
  float rad = length(p.xz);
  vec3 v = -rd;
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  vec3 col = vec3(0.007, 0.009, 0.013);
  // Soft reflection of overhead strips on polished obsidian floor
  vec3 r = reflect(rd, n);
  col += studioEnv(r) * (0.025 + 0.10 * pow(1.0 - ndv, 3.0));
  // Induction coil halos beneath the containment dish
  float halo = exp(-pow((rad - 3.52) * 2.4, 2.0)) * 0.30;
  halo += exp(-pow((rad - 2.60) * 1.1, 2.0)) * 0.10;
  halo += exp(-pow((rad - 1.45) * 1.6, 2.0)) * 0.05;
  float ring = exp(-pow((rad - 3.68) * 12.0, 2.0)) * 0.55;
  col += vec3(0.06, 0.55, 0.78) * (halo + ring) * (0.45 + 0.55 * uField + uSurgeAmp);
  // Soft contact shadow beneath the dish and seamless horizon falloff
  col *= mix(0.25, 1.0, smoothstep(2.9, 4.4, rad));
  col = mix(col, vec3(0.006, 0.009, 0.014),
            1.0 - exp(-max(0.0, rad - 3.2) * 0.46));
  return col;
}

void main() {
  vec2 fc = gl_FragCoord.xy + uJitter;
  vec2 uv = (fc / uResolution) * 2.0 - 1.0;
  uv.x *= uResolution.x / uResolution.y;
  vec3 rd = normalize(uCamBasis * vec3(uv * uTanHalfFov, 1.0));
  vec3 ro = uCamPos;

  vec2 hit = march(ro, rd, 28.0);
  vec3 col;
  if (hit.y > 0.5) {
    vec3 p = ro + rd * hit.x;
    vec3 n = calcNormal(p, hit.y);
    if (hit.y < 1.5) {
      col = shadeFluid(p, n, rd, currentMaterial());
    } else if (hit.y < 2.5) {
      col = shadeDish(p, n, rd);
    } else if (hit.y < 4.0) {
      col = shadeOrb(p, n, rd, hit.y - 3.0);
    } else {
      col = shadeFloor(p, n, rd);
    }
    // Atmospheric depth fade into the obsidian studio backdrop
    col = mix(col, vec3(0.006, 0.009, 0.014), 1.0 - exp(-hit.x * 0.015));
    vec4 clip = uViewProj * vec4(p, 1.0);
    gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
  } else {
    float sky = smoothstep(0.0, 0.55, rd.y);
    col = vec3(0.006, 0.009, 0.014)
        + vec3(0.007, 0.014, 0.024) * sky
        + studioEnv(rd) * 0.032 * sky;
    gl_FragDepth = 1.0;
  }
  fragColor = vec4(col, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Magnetic dipole flux ribbons (additive, depth-tested against raymarch)
// -----------------------------------------------------------------------------
export const FLUX_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec4 aLine;   // xyz dipole center, w field-line shell L
layout(location = 1) in vec4 aInfo;   // x azimuth, y arc parameter, z ribbon side, w intensity

uniform mat4  uViewProj;
uniform float uTime;
uniform float uSpeed;
uniform float uField;
uniform vec2  uResolution;
uniform vec4  uProbe;
uniform float uFlux;
uniform int   uMode;

out float vSide;
out float vGlow;

vec3 dipolePoint(vec3 c, float L, float phi, float s) {
  float th = mix(0.10, 3.04159, s);
  float sn = sin(th);
  float r = L * sn * sn;
  return c + vec3(r * sn * cos(phi), r * cos(th), r * sn * sin(phi));
}

void main() {
  float phi = aInfo.x + uTime * uSpeed * 0.075;
  vec3 c = aLine.xyz;
  float L = abs(aLine.w);
  float inten = aInfo.w;
  if (aLine.w < 0.0) {
    c = uProbe.xyz;
    L = abs(aLine.w) * 0.40;
    inten *= uProbe.w * 1.35;
  } else if (uMode == 3) {
    c = vec3(0.0, 1.42, 0.0);
    L *= 0.62;
    inten *= 0.85;
  }
  // Gently tilt the dipole axis toward the interactive probe
  vec3 axis = normalize(vec3(uProbe.x * uProbe.w * 0.22, 1.0, uProbe.z * uProbe.w * 0.22));
  vec3 k = normalize(cross(vec3(0.0, 1.0, 0.0), axis) + vec3(1e-5, 0.0, 0.0));
  float ca = clamp(axis.y, -1.0, 1.0), sa = sqrt(max(0.0, 1.0 - ca * ca));
  float tr = 1.0 - ca;
  mat3 R = mat3(
    ca + k.x*k.x*tr,      k.x*k.y*tr - k.z*sa,  k.x*k.z*tr + k.y*sa,
    k.y*k.x*tr + k.z*sa,  ca + k.y*k.y*tr,      k.y*k.z*tr - k.x*sa,
    k.z*k.x*tr - k.y*sa,  k.z*k.y*tr + k.x*sa,  ca + k.z*k.z*tr
  );
  vec3 pos = R * dipolePoint(c, L, phi, aInfo.y);
  vec3 pos2 = R * dipolePoint(c, L, phi, min(aInfo.y + 0.006, 1.0));

  vec4 clip0 = uViewProj * vec4(pos, 1.0);
  vec4 clip1 = uViewProj * vec4(pos2, 1.0);
  vec2 ndc0 = clip0.xy / clip0.w;
  vec2 ndc1 = clip1.xy / clip1.w;
  vec2 dir = normalize((ndc1 - ndc0) * uResolution + vec2(1e-5));
  vec2 perp = vec2(-dir.y, dir.x);
  float widthPx = 1.9 + 1.4 * aInfo.w;
  clip0.xy += perp * aInfo.z * widthPx / uResolution * 2.0 * clip0.w;
  clip0.z -= 0.0012 * clip0.w; // bias toward camera so lines graze the fluid cleanly

  gl_Position = clip0;
  vSide = aInfo.z;
  float wave = 0.55 + 0.45 * sin(aInfo.y * 18.0 - uTime * uSpeed * 3.4 + aInfo.x * 2.0);
  vGlow = inten * uFlux * uField * wave * smoothstep(0.0, 0.08, aInfo.y) * smoothstep(1.0, 0.92, aInfo.y);
}
`;

export const FLUX_FRAG = `#version 300 es
precision highp float;
precision highp int;

in float vSide;
in float vGlow;
out vec4 fragColor;

void main() {
  float g = exp(-vSide * vSide * 4.2);
  vec3 col = mix(vec3(0.12, 0.62, 1.0), vec3(0.55, 0.94, 1.0), g);
  fragColor = vec4(col * g * vGlow * 0.42, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Bloom bright-pass, separable blur, final composite + FXAA + ACES
// -----------------------------------------------------------------------------
export const TEMPORAL_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uCur;
uniform sampler2D uHist;
uniform vec2 uTexel;
uniform float uWeight;

void main() {
  vec3 c = texture(uCur, vUv).rgb;
  vec3 lo = c, hi = c;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 s = texture(uCur, vUv + vec2(float(x), float(y)) * uTexel).rgb;
      lo = min(lo, s);
      hi = max(hi, s);
    }
  }
  vec3 h = clamp(texture(uHist, vUv).rgb, lo, hi);
  fragColor = vec4(mix(c, h, uWeight), 1.0);
}
`;

export const BRIGHT_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(0.75, 1.9, lum);
  fragColor = vec4(c * k, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uTexel;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 sampleTone(vec2 uv) {
  vec3 hdr = texture(uScene, uv).rgb + texture(uBloom, uv).rgb * 0.62;
  return aces(hdr * 1.05);
}

void main() {
  vec2 t = uTexel;
  vec3 m  = sampleTone(vUv);
  vec3 nw = sampleTone(vUv + vec2(-t.x,  t.y));
  vec3 ne = sampleTone(vUv + vec2( t.x,  t.y));
  vec3 sw = sampleTone(vUv + vec2(-t.x, -t.y));
  vec3 se = sampleTone(vUv + vec2( t.x, -t.y));

  float lw = dot(m, vec3(0.299, 0.587, 0.114));
  float lnw = dot(nw, vec3(0.299, 0.587, 0.114));
  float lne = dot(ne, vec3(0.299, 0.587, 0.114));
  float lsw = dot(sw, vec3(0.299, 0.587, 0.114));
  float lse = dot(se, vec3(0.299, 0.587, 0.114));
  float lmin = min(lw, min(min(lnw, lne), min(lsw, lse)));
  float lmax = max(lw, max(max(lnw, lne), max(lsw, lse)));
  float range = lmax - lmin;

  vec3 col = m;
  if (range > max(0.055, lmax * 0.11)) {
    vec2 grad = vec2(
      -lnw - lne + lsw + lse,
       lnw - lne + lsw - lse
    );
    float dirReduce = 1.0 / (1.0 + 0.25 * (abs(grad.x) + abs(grad.y)));
    vec2 dir = grad * dirReduce;
    vec2 uv1 = vUv + dir * t * 0.55;
    vec2 uv2 = vUv - dir * t * 0.55;
    vec3 a = sampleTone(uv1);
    vec3 b = sampleTone(uv2);
    float la = dot(a, vec3(0.299, 0.587, 0.114));
    float lb = dot(b, vec3(0.299, 0.587, 0.114));
    col = (la >= lmin && la <= lmax && lb >= lmin && lb <= lmax)
        ? (a + b) * 0.5 : m;
  }

  // Gallery vignette
  vec2 q = vUv * 2.0 - 1.0;
  float vig = 1.0 - 0.30 * dot(q * vec2(0.86, 0.95), q * vec2(0.86, 0.95));
  col *= clamp(vig, 0.45, 1.0);

  // Subtle dither to eliminate gradient banding
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += dither / 255.0;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
