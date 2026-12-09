// GLSL ES 3.00 shader sources for FERROFLUID SCULPTOR.
// Scene pass: real-time SDF raymarching of the ferrofluid pool, Rosensweig spike
// lattices, magnetic orbs, probe, dish, coils and studio environment.
// Post pass: FXAA + ACES tonemap + vignette + grain.

export const SCENE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;

out vec2 vUv;

void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const SCENE_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uRes;
uniform float uTime;
uniform vec3  uCamPos;
uniform mat3  uCamBasis;   // columns: right, up, forward
uniform float uTanFov;

uniform float uMode;       // current field mode
uniform float uPrevMode;   // previous field mode
uniform float uTrans;      // mode crossfade 0..1
uniform float uMat;         // current material
uniform float uPrevMat;    // previous material
uniform float uMatTrans;   // material crossfade 0..1

uniform float uField;      // field strength 0..2
uniform float uSharp;      // spike sharpness 0..1
uniform float uPulse;      // harmonic pulse speed 0..3
uniform float uSurge;     // EM surge envelope 0..1
uniform float uSurgeT;    // seconds since surge
uniform float uFlux;      // flux line overlay 0..1

uniform int   uOrbCount;
uniform vec4  uOrbs[8];    // xyz position, w polarity (+1 N / -1 S)
uniform vec4  uProbe;       // xyz attractor probe, w visibility
uniform vec3  uDipole;      // flux-line dipole anchor

#define PI  3.141592653589793
#define TAU 6.283185307179586

const float POOL_R   = 1.92;
const float POOL_TOP = 0.80;
const float DISH_R   = 2.24;

const vec3 KEY_DIR  = vec3(-0.28, 0.93, 0.24); // normalized overhead softbox
const vec3 KEY_COL  = vec3(1.00, 0.97, 0.92) * 3.0;
const vec3 RIMC_DIR = vec3(-0.85, 0.30, -0.45);
const vec3 RIMC_COL = vec3(0.24, 0.72, 1.00) * 1.5;
const vec3 RIMG_DIR = vec3( 0.90, 0.26, -0.38);
const vec3 RIMG_COL = vec3(1.00, 0.64, 0.26) * 1.35;

// ---------------------------------------------------------------- utilities

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdRoundCyl(vec3 p, float r, float h, float rd) {
  vec2 d = vec2(length(p.xz) - (r - rd), abs(p.y) - (h - rd));
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rd;
}

float sdTorus(vec3 p, float R, float r) {
  vec2 q = vec2(length(p.xz) - R, p.y);
  return length(q) - r;
}

float sdCappedCone(vec3 p, float h, float r1, float r2) {
  vec2 q = vec2(length(p.xz), p.y);
  vec2 k1 = vec2(r2, h);
  vec2 k2 = vec2(r2 - r1, 2.0 * h);
  vec2 ca = vec2(q.x - min(q.x, (q.y < 0.0) ? r1 : r2), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}

float sdOcta(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

// Rigid-frame capped cone leaning along the given axis (distance-preserving tilt).
float tiltedCone(vec3 p, vec3 basePos, vec3 axis, float H, float rb, float rt) {
  vec3 b1 = normalize(cross(vec3(0.0, 0.0, 1.0), axis));
  vec3 b2 = cross(axis, b1);
  vec3 q = p - (basePos + axis * (H * 0.5));
  vec3 q2 = vec3(dot(q, b1), dot(q, axis), dot(q, b2));
  return sdCappedCone(q2, H * 0.5, rb, rt);
}

// Two nearest centres of a hex lattice (input space already scaled).
void hexCells(vec2 p, out vec2 c1, out vec2 c2) {
  vec2 sp = vec2(1.0, 1.7320508);
  vec2 ha = mod(p, sp) - 0.5 * sp;
  vec2 hb = mod(p - 0.5 * sp, sp) - 0.5 * sp;
  if (dot(ha, ha) < dot(hb, hb)) { c1 = p - ha; c2 = p - hb; }
  else                            { c1 = p - hb; c2 = p - ha; }
}

// ---------------------------------------------------------------- magnetics

// Accumulated magnetic pull on the pool at (xz, y).
// Returns (tiltX, tiltZ, boost, dimple).
vec4 attractField(vec2 xz, float y) {
  vec2 tilt = vec2(0.0);
  float boost = 0.0;
  float dimple = 0.0;

  if (uProbe.w > 0.001) {
    vec2 d = uProbe.xz - xz;
    float dy = uProbe.y - y;
    float d2 = dot(d, d) + dy * dy * 0.5;
    float w = max(0.0, 1.0 - d2 * 1.15);
    w *= w;
    tilt += d * w * uProbe.w;
    boost += w * 1.2 * uProbe.w;
  }

  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 o = uOrbs[i];
    vec2 d = o.xz - xz;
    float dy = o.y - y;
    float d2 = dot(d, d) + dy * dy * 0.6;
    float w = max(0.0, 1.0 - d2 * 0.9);
    w *= w;
    if (o.w > 0.0) {
      tilt += d * w;
      boost += w * 1.45;
    } else {
      dimple += w * 0.6;
    }
  }
  return vec4(tilt, boost, dimple);
}

// ---------------------------------------------------------------- ferrofluid

// Disk-mode fluid: pool + hex/square spike lattices (modes 0..2).
float fluidDisc(vec3 p, float mode) {
  float pulse = uTime * (0.8 + uPulse * 1.6);
  float r = length(p.xz);

  // base pool with surface-tension meniscus
  vec3 pp = p - vec3(0.0, POOL_TOP - 0.07, 0.0);
  float d = sdRoundCyl(pp, POOL_R, 0.07, 0.055);

  // gentle capillary ripple across the pool
  d += 0.0045 * sin(r * 20.0 - pulse * 2.4) * (1.0 - smoothstep(POOL_R * 0.35, POOL_R, r));

  vec4 af = attractField(p.xz, p.y);
  float boost = min(af.z, 2.6);

  // south-polarity orbs carve smooth dimples (smooth subtraction)
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 o = uOrbs[i];
    if (o.w < 0.0) {
      vec3 dp = p - (o.xyz - vec3(0.0, 0.5, 0.0));
      float bowl = length(dp) - 0.6;
      d = -smin(-d, bowl, 0.2);
    }
  }

  // EM surge shockwave ringing across the dish
  float sx = (r - uSurgeT * 2.3) * 2.4;
  float shock = uSurge * exp(-sx * sx) * 1.6;

  float sharpK = mix(0.3, 1.0, uSharp);
  float rt = mix(0.045, 0.005, sharpK);
  float y0 = POOL_TOP - 0.10;

  if (mode > 1.5) {
    // ---- Crystalline Lattice: square grid of breathing chrome pyramids ----
    float cs = 0.46;
    vec2 g = p.xz / cs;
    vec2 c0 = floor(g + 0.5) * cs;
    vec2 off = p.xz - c0;
    vec2 c1 = c0 + vec2(
      sign(off.x) * cs * step(abs(off.y), abs(off.x)),
      sign(off.y) * cs * step(abs(off.x), abs(off.y))
    );
    float wave = 0.5 + 0.5 * sin(c0.x * 2.2 + pulse * 1.1) * sin(c0.y * 2.2 - pulse * 0.8);
    float H = (0.16 + uField * 0.42) * (0.45 + 0.55 * wave) * (1.0 + boost * 0.8 + shock);
    float bend = clamp(boost * 0.3, 0.0, 0.3);
    vec3 axis = normalize(vec3(af.xy.x * bend, 1.0, af.xy.y * bend));

    float cd = 1e5;
    vec2 csList[2];
    csList[0] = c0;
    csList[1] = c1;
    for (int j = 0; j < 2; j++) {
      vec3 basePos = vec3(csList[j].x, y0, csList[j].y);
      vec3 b1 = normalize(cross(vec3(0.0, 0.0, 1.0), axis));
      vec3 b2 = cross(axis, b1);
      vec3 q = p - (basePos + axis * (H * 0.42));
      vec3 q2 = vec3(dot(q, b1), dot(q, axis), dot(q, b2));
      float pyr = sdOcta(vec3(q2.x * 1.35, q2.y, q2.z * 1.35), H * 0.55) / 1.25;
      cd = min(cd, pyr);
    }
    // spikes die out smoothly at the pool rim
    float edgeFade = 1.0 - smoothstep(POOL_R - 0.5, POOL_R + 0.02, r);
    cd = mix(1e3, cd, edgeFade);
    d = smin(d, cd, 0.015);
  } else {
    // ---- Rosensweig Crown / Spiral Vortex: hex spike lattice ----
    vec2 g = p.xz;
    float spin = 0.0;
    float spiralMod = 1.0;
    if (mode > 0.5) {
      float ang = atan(p.z, p.x);
      spin = r * 0.9 + uTime * (0.5 + uPulse * 1.0);
      float cs = cos(spin), sn = sin(spin);
      g = vec2(cs * g.x - sn * g.y, sn * g.x + cs * g.y);
      spiralMod = 0.55 + 0.45 * (0.5 + 0.5 * sin(ang * 5.0 - r * 5.5 + pulse * 2.0));
    }

    vec2 c1, c2;
    hexCells(g / 0.33, c1, c2);
    // central crown profile: towering core, calm rim
    float prof = 0.42 + 0.58 * exp(-r * r * 0.45);
    float H = (0.26 + uField * 0.62) * (0.78 + 0.22 * sin(pulse * 1.6 - r * 2.4)) * spiralMod * prof;
    H *= 1.0 + boost * 1.05 + shock;
    H = max(H, 0.02);
    float rb = mix(0.14, 0.065, sharpK);
    float bend = clamp(boost * 0.42, 0.0, 0.45);
    vec3 axis = normalize(vec3(af.xy.x * bend, 1.0, af.xy.y * bend));

    float cd = 1e5;
    for (int j = 0; j < 2; j++) {
      vec2 c = (j == 0) ? c1 : c2;
      vec2 cw = c * 0.33;
      if (mode > 0.5) {
        float ti = -spin;
        float cs = cos(ti), sn = sin(ti);
        cw = vec2(cs * cw.x - sn * cw.y, sn * cw.x + cs * cw.y);
      }
      float hv = 0.82 + 0.36 * sin(cw.x * 2.3 + pulse * 0.9) * sin(cw.y * 1.9 - pulse * 0.6);
      vec3 basePos = vec3(cw.x, y0, cw.y);
      cd = min(cd, tiltedCone(p, basePos, axis, H * hv, rb, rt));
    }
    // spikes die out smoothly at the pool rim
    float edgeFade = 1.0 - smoothstep(POOL_R - 0.5, POOL_R + 0.02, r);
    cd = mix(1e3, cd, edgeFade);
    d = smin(d, cd, 0.015);

    // orbiting liquid satellites in the vortex
    if (mode > 0.5) {
      for (int s = 0; s < 3; s++) {
        float sa = uTime * (0.6 + uPulse * 0.5) + float(s) * 2.094;
        vec3 sc = vec3(cos(sa) * 1.35, 1.05 + 0.12 * sin(uTime * 1.3 + float(s)), sin(sa) * 1.35);
        float ds = length(p - sc) - 0.09;
        d = smin(d, ds, 0.06);
      }
    }
  }

  return d;
}

// Zero-G fluid: hovering, morphing, radially spiked liquid-metal sphere.
float fluidZeroG(vec3 p) {
  float pulse = uTime * (0.8 + uPulse * 1.6);
  vec3 c = vec3(0.0, 2.05 + 0.06 * sin(pulse * 0.7), 0.0);
  float r0 = 0.72 * (1.0 + 0.035 * sin(pulse * 1.25));

  vec3 v = p - c;
  float rl = length(v);
  vec3 n = v / max(rl, 1e-4);

  // angular hex lattice via dominant-axis projection
  vec3 an = abs(n);
  vec2 uv;
  if (an.x >= an.y && an.x >= an.z) uv = vec2(n.z, n.y) / an.x;
  else if (an.y >= an.z)            uv = vec2(n.x, n.z) / an.y;
  else                              uv = vec2(n.x, n.y) / an.z;
  uv *= 2.6;

  vec2 c1, c2;
  hexCells(uv, c1, c2);
  float dmin = min(length(uv - c1), length(uv - c2));
  float f = max(0.0, 1.0 - dmin / 0.66);
  float spike = pow(f, mix(1.5, 0.5, uSharp));

  // spikes grow toward active magnets
  float align = 0.0;
  if (uProbe.w > 0.001) {
    vec3 ad = normalize(uProbe.xyz - c + vec3(0.0, 1e-4, 0.0));
    align += pow(max(0.0, dot(n, ad)), 5.0) * 1.5 * uProbe.w;
  }
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 o = uOrbs[i];
    if (o.w > 0.0) {
      vec3 od = normalize(o.xyz - c + vec3(0.0, 1e-4, 0.0));
      align += pow(max(0.0, dot(n, od)), 6.0);
    }
  }

  float amp = (0.10 + uField * 0.20) * (0.8 + 0.2 * sin(pulse * 1.8)) * (1.0 + uSurge * 1.1);
  float h = r0 + amp * spike * (1.0 + align * 0.6)
          + 0.025 * sin(n.x * 5.0 + pulse) * sin(n.y * 4.0 - pulse * 0.7);
  return rl - h;
}

float fluidSDF(vec3 p) {
  if (uTrans < 0.999) {
    float a = (uPrevMode > 2.5) ? fluidZeroG(p) : fluidDisc(p, uPrevMode);
    float b = (uMode > 2.5) ? fluidZeroG(p) : fluidDisc(p, uMode);
    return mix(a, b, smoothstep(0.0, 1.0, uTrans));
  }
  return (uMode > 2.5) ? fluidZeroG(p) : fluidDisc(p, uMode);
}

// ---------------------------------------------------------------- scene map

vec2 map(vec3 p) {
  float d = p.y;          // dark studio floor
  float m = 1.0;

  // pedestal
  float dPed = sdRoundCyl(p - vec3(0.0, 0.30, 0.0), 0.30, 0.30, 0.06);
  if (dPed < d) { d = dPed; m = 2.0; }

  // induction coils glowing beneath the dish: pedestal rings + outer stator
  for (int i = 0; i < 3; i++) {
    float cy = 0.16 + float(i) * 0.15;
    float dc = sdTorus(p - vec3(0.0, cy, 0.0), 0.44, 0.026);
    if (dc < d) { d = dc; m = 3.0; }
  }
  float dSt1 = sdTorus(p - vec3(0.0, 0.46, 0.0), 2.30, 0.022);
  if (dSt1 < d) { d = dSt1; m = 3.0; }
  float dSt2 = sdTorus(p - vec3(0.0, 0.33, 0.0), 2.44, 0.018);
  if (dSt2 < d) { d = dSt2; m = 3.0; }

  // brushed-titanium containment dish + rim
  float ddish = sdRoundCyl(p - vec3(0.0, 0.62, 0.0), DISH_R, 0.10, 0.05);
  float drim = sdTorus(p - vec3(0.0, 0.735, 0.0), 2.16, 0.05);
  float dd = min(ddish, drim);
  if (dd < d) { d = dd; m = 2.0; }

  // ferrofluid (with mode crossfade)
  float fd = fluidSDF(p);

  // magnetic orbs, smoothly merged into the fluid for liquid-metal bridges
  float dOrb = 1e5;
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    dOrb = min(dOrb, length(p - uOrbs[i].xyz) - 0.155);
  }
  float dFluid = smin(fd, dOrb, 0.09);
  if (dFluid < d) { d = dFluid; m = (dOrb < fd + 0.001) ? 5.0 : 4.0; }

  // attractor probe + flux rings
  if (uProbe.w > 0.001) {
    float dp = length(p - uProbe.xyz) - 0.055;
    if (dp < d) { d = dp; m = 6.0; }

    vec3 rp = p - uProbe.xyz;
    float r1 = sdTorus(rp, 0.15, 0.008);
    if (r1 < d) { d = r1; m = 7.0; }

    float ca = cos(1.05), sa = sin(1.05);
    vec3 q2 = vec3(rp.x, rp.y * ca - rp.z * sa, rp.y * sa + rp.z * ca);
    float cs = cos(uTime * 1.7), ss = sin(uTime * 1.7);
    q2 = vec3(q2.x * cs - q2.z * ss, q2.y, q2.x * ss + q2.z * cs);
    float r2 = sdTorus(q2, 0.20, 0.007);
    if (r2 < d) { d = r2; m = 7.0; }
  }

  return vec2(d, m);
}

// ---------------------------------------------------------------- marching

vec2 march(vec3 ro, vec3 rd) {
  // bounding sphere around the whole sculpture
  vec3 bc = vec3(0.0, 1.0, 0.0);
  float br = 3.6;
  vec3 oc = ro - bc;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - br * br;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0, -1.0);
  h = sqrt(h);
  float t0 = max(0.0, -b - h);
  float t1 = -b + h;
  if (t1 < 0.0) return vec2(-1.0, -1.0);

  float t = t0;
  float m = -1.0;
  for (int i = 0; i < 110; i++) {
    vec2 dm = map(ro + rd * t);
    if (dm.x < 0.0009 * max(t, 1.0)) { m = dm.y; break; }
    t += dm.x * 0.75;
    if (t > t1) break;
  }
  if (t > t1) m = -1.0;
  return vec2(t, m);
}

vec3 calcNormal(vec3 p, float t) {
  float e = 0.0006 * max(t, 1.0);
  vec2 h = vec2(1.0, -1.0) * 0.5773 * e;
  return normalize(
    h.xyy * map(p + h.xyy).x +
    h.yyx * map(p + h.yyx).x +
    h.yxy * map(p + h.yxy).x +
    h.xxx * map(p + h.xxx).x
  );
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float hr = 0.02 + 0.11 * float(i);
    float d = map(p + n * hr).x;
    occ += (hr - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.2 * occ, 0.0, 1.0);
}

float softShadow(vec3 ro, vec3 rd, float mint, float maxt, float k) {
  float res = 1.0;
  float t = mint;
  for (int i = 0; i < 22; i++) {
    float d = map(ro + rd * t).x;
    res = min(res, k * d / t);
    t += clamp(d, 0.02, 0.25);
    if (res < 0.005 || t > maxt) break;
  }
  return clamp(res, 0.0, 1.0);
}

// ---------------------------------------------------------------- studio env

vec3 envLight(vec3 rd) {
  float up = rd.y * 0.5 + 0.5;
  vec3 col = mix(vec3(0.006, 0.008, 0.013), vec3(0.020, 0.030, 0.048), pow(up, 1.6));
  col += vec3(0.015, 0.026, 0.038) * exp(-abs(rd.y) * 7.0) * 0.25;

  // sculptural overhead softbox strips (broad enough to mirror in liquid metal)
  float s1y = (rd.y - 0.82) * 5.5;
  float s1x = (rd.x + 0.15) * 1.6;
  float s2y = (rd.y - 0.74) * 6.5;
  float s2x = (rd.x - 0.55) * 2.2;
  float strip1 = exp(-s1y * s1y) * exp(-s1x * s1x);
  float strip2 = exp(-s2y * s2y) * exp(-s2x * s2x);
  col += vec3(1.00, 0.98, 0.94) * strip1 * 5.5;
  col += vec3(0.90, 0.95, 1.00) * strip2 * 3.2;
  // soft ceiling wash the liquid mirror can pick up
  col += vec3(0.09, 0.11, 0.13) * smoothstep(0.3, 0.8, rd.y) * 0.25;

  // cool-cyan rim (left-back) and warm-gold rim (right-back), tight lobes
  col += vec3(0.10, 0.55, 0.85) * pow(max(0.0, dot(rd, normalize(vec3(-0.8, 0.25, -0.5)))), 32.0) * 0.5;
  col += vec3(1.00, 0.62, 0.22) * pow(max(0.0, dot(rd, normalize(vec3(0.85, 0.20, -0.4)))), 32.0) * 0.45;

  col *= mix(0.25, 1.0, smoothstep(-0.4, 0.1, rd.y));
  return col;
}

vec3 lightContrib(vec3 n, vec3 v, vec3 l, vec3 lcol, vec3 albedo, float rough, float metal, float shadow, float ao) {
  float ndl = max(dot(n, l), 0.0);
  if (ndl <= 0.0) return vec3(0.0);
  vec3 h = normalize(v + l);
  float ndh = max(dot(n, h), 0.0);
  float a = rough * rough;
  float a2 = a * a;
  float dd = ndh * ndh * (a2 - 1.0) + 1.0;
  float spec = a2 / (PI * dd * dd + 1e-5);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  float fres = pow(1.0 - max(dot(h, v), 0.0), 5.0);
  vec3 fr = F0 + (1.0 - F0) * fres;
  vec3 diff = albedo * (1.0 - metal) * (1.0 / PI);
  return (diff + fr * spec) * lcol * ndl * shadow * ao;
}

// ---------------------------------------------------------------- materials

void fluidMat(float m, vec3 p, vec3 n, vec3 v, float ao,
              out vec3 albedo, out float rough, out vec3 emissive) {
  float trough = (1.0 - smoothstep(0.74, 0.86, p.y)) * (1.0 - ao * 0.6);
  if (m < 0.5) {
    // Obsidian Mercury
    albedo = vec3(0.26, 0.28, 0.31);
    rough = 0.055;
    emissive = vec3(0.0);
  } else if (m < 1.5) {
    // Iridescent Bismuth
    albedo = vec3(0.24, 0.25, 0.28);
    rough = 0.09;
    emissive = vec3(0.0);
  } else if (m < 2.5) {
    // Molten Gold
    albedo = vec3(1.00, 0.71, 0.27);
    rough = 0.11;
    emissive = vec3(1.00, 0.42, 0.08) * (0.05 + 0.16 * trough);
  } else {
    // Plasma Cobalt
    albedo = vec3(0.14, 0.28, 0.72);
    rough = 0.08;
    emissive = vec3(0.12, 0.75, 1.00) * 0.55 * trough;
  }
}

vec3 shadeSurface(vec3 p, vec3 n, vec3 rd, float m, float t) {
  vec3 v = -rd;
  float ao = calcAO(p, n);
  float shadow = softShadow(p + n * 0.012, KEY_DIR, 0.03, 7.0, 9.0);
  vec3 col = vec3(0.0);

  if (m > 3.5 && m < 4.5) {
    // ---------------- ferrofluid ----------------
    float mt = smoothstep(0.0, 1.0, uMatTrans);
    vec3 albA, albB, emA, emB;
    float rA, rB;
    fluidMat(uPrevMat, p, n, v, ao, albA, rA, emA);
    fluidMat(uMat, p, n, v, ao, albB, rB, emB);
    vec3 albedo = mix(albA, albB, mt);
    float rough = mix(rA, rB, mt);
    vec3 emissive = mix(emA, emB, mt);

    float biA = (uPrevMat > 0.5 && uPrevMat < 1.5) ? 1.0 : 0.0;
    float biB = (uMat > 0.5 && uMat < 1.5) ? 1.0 : 0.0;
    float iridW = mix(biA, biB, mt);

    col += lightContrib(n, v, KEY_DIR, KEY_COL, albedo, rough, 1.0, shadow, ao);
    col += lightContrib(n, v, RIMC_DIR, RIMC_COL, albedo, rough, 1.0, 1.0, ao);
    col += lightContrib(n, v, RIMG_DIR, RIMG_COL, albedo, rough, 1.0, 1.0, ao);
    col += albedo * vec3(0.35, 0.40, 0.46) * (0.5 + 0.5 * n.y) * ao * 0.9;

    // liquid-mirror environment reflection with Fresnel edge brilliance
    vec3 refl = envLight(reflect(rd, n));
    float ndv = max(dot(n, v), 0.0);
    vec3 F = albedo + (vec3(1.0) - albedo) * pow(1.0 - ndv, 5.0);
    vec3 reflCol = refl * F * ao * (1.0 - rough * 0.35);

    if (iridW > 0.001) {
      // thin-film interference shifting along spike curvature
      float ph = (1.0 - ndv) * 2.4 + p.y * 1.7
               + 0.3 * sin(p.x * 5.5 + uTime * 0.7) * sin(p.z * 5.0 - uTime * 0.5);
      vec3 film = 0.5 + 0.5 * cos(TAU * ph * 0.42 + vec3(0.0, 2.094, 4.188));
      reflCol = mix(reflCol, reflCol * film * 1.9 + film * 0.04, iridW);
    }
    col += reflCol;
    col += emissive;

  } else if (m > 4.5 && m < 5.5) {
    // ---------------- magnet orb ----------------
    float pol = 1.0;
    float best = 1e5;
    vec3 oPos = vec3(0.0, -50.0, 0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= uOrbCount) break;
      float dd = length(p - uOrbs[i].xyz);
      if (dd < best) { best = dd; pol = uOrbs[i].w; oPos = uOrbs[i].xyz; }
    }
    vec3 albedo = vec3(0.25);
    col += lightContrib(n, v, KEY_DIR, KEY_COL, albedo, 0.04, 1.0, shadow, ao);
    col += lightContrib(n, v, RIMC_DIR, RIMC_COL, albedo, 0.04, 1.0, 1.0, ao);
    col += lightContrib(n, v, RIMG_DIR, RIMG_COL, albedo, 0.04, 1.0, 1.0, ao);
    vec3 refl = envLight(reflect(rd, n));
    float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    col += refl * fres * ao * 1.15;
    vec3 polCol = (pol > 0.0) ? vec3(0.30, 0.78, 1.00) : vec3(1.00, 0.34, 0.72);
    float band = exp(-abs(p.y - oPos.y) * 30.0);
    col += polCol * band * 0.6;
    col += polCol * pow(1.0 - max(dot(n, v), 0.0), 2.5) * 0.45;
    col += polCol * 0.08;

  } else if (m > 5.5) {
    // ---------------- probe + flux rings ----------------
    float core = (m < 6.5) ? 1.0 : 0.0;
    vec3 base = vec3(0.50, 0.85, 1.15);
    col += base * (2.2 * core + 0.45) * (0.7 + 0.3 * sin(uTime * 3.0));
    col += vec3(1.0) * core * 0.5;

  } else if (m > 2.5 && m < 3.5) {
    // ---------------- induction coils ----------------
    float rrC = length(p.xz);
    int ci = (rrC > 1.0)
      ? ((p.y > 0.40) ? 0 : 1)
      : int(clamp((p.y - 0.10) / 0.15, 0.0, 2.0));
    vec3 ccol = (ci == 1) ? vec3(0.85, 0.50, 0.15) : vec3(0.15, 0.55, 0.85);
    float cpulse = 0.5 + 0.5 * sin(uTime * (1.4 + uPulse * 1.2) + float(ci) * 2.2);
    vec3 albedo = vec3(0.05);
    col += lightContrib(n, v, KEY_DIR, KEY_COL, albedo, 0.4, 0.6, shadow, ao) * 0.5;
    col += ccol * cpulse * (0.6 + uField * 0.8 + uSurge * 2.2) * 0.3;

  } else if (m > 1.5 && m < 2.5) {
    // ---------------- dish / pedestal : brushed titanium ----------------
    float ang = atan(p.z, p.x);
    float brush = 0.5 + 0.5 * sin(ang * 120.0 + length(p.xz) * 30.0);
    vec3 albedo = vec3(0.115, 0.120, 0.135) * (0.90 + 0.18 * brush);
    float rough = 0.30 + 0.12 * brush;
    col += lightContrib(n, v, KEY_DIR, KEY_COL, albedo, rough, 0.85, shadow, ao);
    col += lightContrib(n, v, RIMC_DIR, RIMC_COL, albedo, rough, 0.85, 1.0, ao);
    col += lightContrib(n, v, RIMG_DIR, RIMG_COL, albedo, rough, 0.85, 1.0, ao);
    vec3 refl = envLight(reflect(rd, n));
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    col += refl * fres * 0.65 * ao;

  } else {
    // ---------------- studio floor ----------------
    vec3 albedo = vec3(0.013, 0.014, 0.017);
    col += lightContrib(n, v, KEY_DIR, KEY_COL, albedo, 0.55, 0.2, shadow, ao);
    col += lightContrib(n, v, RIMC_DIR, RIMC_COL, albedo, 0.55, 0.2, 1.0, ao) * 0.6;
    col += lightContrib(n, v, RIMG_DIR, RIMG_COL, albedo, 0.55, 0.2, 1.0, ao) * 0.6;
    float rr = length(p.xz);
    col += vec3(0.05, 0.22, 0.40) * exp(-rr * 0.9) * (0.12 + uField * 0.18 + uSurge * 0.5);
    vec3 refl = envLight(reflect(rd, n));
    col += refl * 0.05 * pow(1.0 - max(dot(n, v), 0.0), 3.0);
    // fade into the studio backdrop
    float fogF = 1.0 - exp(-rr * rr * 0.03);
    col = mix(col, envLight(rd) * 0.6, fogF);
  }

  return col;
}

// ---------------------------------------------------------------- flux lines

vec3 fluxGlow(vec3 p) {
  if (uFlux < 0.01) return vec3(0.0);
  vec3 toP = p - uDipole;
  float s = toP.y;
  vec3 perp = vec3(toP.x, 0.0, toP.z);
  float r = length(perp);
  if (r < 1e-3) return vec3(0.0);

  vec3 viewD = normalize(uCamPos - p);
  vec3 pn = cross(vec3(0.0, 1.0, 0.0), viewD);
  float pnL = length(pn);
  if (pnL < 1e-4) return vec3(0.0);
  pn /= pnL;
  float planeD = abs(dot(perp, pn));

  float theta = atan(r, s);
  float st = sin(theta);
  float L = r / (st * st + 1e-3);

  float glow = 0.0;
  for (int k = 0; k < 4; k++) {
    float Lk = 0.38 + 0.42 * float(k);
    float x = (L - Lk) / 0.085;
    glow += exp(-x * x);
  }
  glow *= exp(-planeD * planeD * 26.0);
  glow *= exp(-r * 0.30) * (1.0 - smoothstep(1.2, 3.2, r));
  return vec3(0.25, 0.72, 1.00) * glow * 0.26 * uFlux;
}

float rayPointDist(vec3 ro, vec3 rd, vec3 pt) {
  vec3 w = pt - ro;
  float tca = dot(w, rd);
  if (tca < 0.0) return 1e5;
  return length(w - rd * tca);
}

// ---------------------------------------------------------------- main

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 rd = normalize(
    uv.x * 2.0 * uTanFov * uCamBasis[0] +
    uv.y * 2.0 * uTanFov * uCamBasis[1] +
    uCamBasis[2]
  );
  vec3 ro = uCamPos;

  vec2 hit = march(ro, rd);
  vec3 col;
  if (hit.y > -0.5 && hit.x > 0.0) {
    vec3 p = ro + rd * hit.x;
    vec3 n = calcNormal(p, hit.x);
    col = shadeSurface(p, n, rd, hit.y, hit.x);
    col += fluxGlow(p);
  } else {
    col = envLight(rd);
    col += fluxGlow(ro + rd * 5.5);
  }

  // probe halo
  if (uProbe.w > 0.001) {
    float d = rayPointDist(ro, rd, uProbe.xyz);
    col += vec3(0.45, 0.80, 1.10) * exp(-d * d * 1400.0) * 0.55 * uProbe.w;
  }

  // orb halos
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 o = uOrbs[i];
    float d = rayPointDist(ro, rd, o.xyz);
    vec3 hc = (o.w > 0.0) ? vec3(0.30, 0.75, 1.00) : vec3(1.00, 0.35, 0.75);
    col += hc * exp(-d * d * 2200.0) * 0.22;
  }

  fragColor = vec4(col, 1.0);
}
`;

export const POST_VS = SCENE_VS;

export const POST_FS = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;

out vec4 fragColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec3 fxaa(vec2 uv, vec2 inv) {
  vec3 rgbNW = texture(uTex, uv + vec2(-1.0, -1.0) * inv).rgb;
  vec3 rgbNE = texture(uTex, uv + vec2( 1.0, -1.0) * inv).rgb;
  vec3 rgbSW = texture(uTex, uv + vec2(-1.0,  1.0) * inv).rgb;
  vec3 rgbSE = texture(uTex, uv + vec2( 1.0,  1.0) * inv).rgb;
  vec3 rgbM  = texture(uTex, uv).rgb;

  vec3 luma = vec3(0.299, 0.587, 0.114);
  float lumaNW = dot(rgbNW, luma);
  float lumaNE = dot(rgbNE, luma);
  float lumaSW = dot(rgbSW, luma);
  float lumaSE = dot(rgbSE, luma);
  float lumaM  = dot(rgbM, luma);
  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));

  vec2 dir;
  dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.25 * 0.125, 1e-4);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, -8.0, 8.0) * inv;

  vec3 rgbA = 0.5 * (
    texture(uTex, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(uTex, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(uTex, uv + dir * -0.5).rgb +
    texture(uTex, uv + dir *  0.5).rgb);

  float lumaB = dot(rgbB, luma);
  return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 inv = 1.0 / uRes;

  vec3 col = fxaa(uv, inv);

  // ACES tonemap
  col = aces(col * 1.05);

  // gentle saturation lift
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.08);

  // vignette
  vec2 q = uv - 0.5;
  col *= 1.0 - dot(q, q) * 0.55;

  // fine grain
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.012;

  fragColor = vec4(col, 1.0);
}
`;