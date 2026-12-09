// ═══════════════════════════════════════════════════════════════════════════
//  EVENT HORIZON // RELATIVISTIC SANDBOX — GLSL ES 3.00 shader sources
//
//  • Raymarched null-geodesic black hole (Schwarzschild light bending +
//    frame-dragging swirl), volumetric turbulent accretion disk with
//    relativistic Doppler beaming, photon ring, polar jets, procedural
//    Milky Way + pinpoint starfield.
//  • Point-sprite particle pass (stars / tidal debris / flashes) with a
//    thin-lens image-displacement so sandbox objects sit in true
//    perspective-matched 3D depth around the raymarched hole.
//  • Line pass for the warped spacetime fabric grid + launch preview arc.
// ═══════════════════════════════════════════════════════════════════════════

// ── Shared thin-lens displacement chunk (vertex stages) ────────────────────
const LENS_CHUNK = /* glsl */ `
// Deflect the view ray camera→P around the hole (at the origin) using a
// weak/strong-field thin-lens approximation. Returns the displaced world
// position; hide=1 means the image falls inside the shadow (captured).
vec3 lensProject(vec3 P, vec3 C, float lensK, out float hide, out float magnif) {
  vec3 d = P - C;
  float L = length(d);
  d /= max(L, 1e-6);
  hide = 0.0;
  magnif = 0.0;
  vec3 e1 = -C / max(length(C), 1e-6);      // camera → hole direction
  float cosT = dot(d, e1);
  vec3 perp = d - cosT * e1;
  float perpLen = length(perp);
  vec3 e2 = perpLen > 1e-5 ? perp / perpLen
          : normalize(cross(e1, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  float b = length(cross(C, d));            // impact parameter of the sightline
  float tca = -dot(C, d);                   // closest-approach parameter
  float between = step(0.0, tca) * step(tca, L);
  float bc = 2.598;                         // critical impact parameter 3√3/2
  if (between > 0.5 && b < bc) {
    hide = 1.0;                             // captured by the shadow
    return P;
  }
  float defl = min(2.0 * lensK / max(b, 0.45), 2.3) * between;
  magnif = between * smoothstep(bc * 1.9, bc * 0.95, b) * 1.5;
  float theta = acos(clamp(cosT, -1.0, 1.0));
  float theta2 = min(theta + defl, 3.06);
  vec3 d2 = cos(theta2) * e1 + sin(theta2) * e2;
  return C + d2 * L;
}
`;

// ── Shared noise / blackbody chunk (fragment stages) ───────────────────────
const NOISE_CHUNK = /* glsl */ `
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  float x1 = mix(n000, n100, f.x);
  float x2 = mix(n010, n110, f.x);
  float x3 = mix(n001, n101, f.x);
  float x4 = mix(n111, n011, f.x);
  float y1 = mix(x1, x2, f.y);
  float y2 = mix(x3, x4, f.y);
  return mix(y1, y2, f.z);
}
float fbm2(vec3 p) {
  float s = 0.62 * vnoise(p);
  s += 0.31 * vnoise(p * 2.13 + vec3(17.1));
  return s;
}
float fbm3(vec3 p) {
  float s = 0.55 * vnoise(p);
  s += 0.28 * vnoise(p * 2.13 + vec3(9.2));
  s += 0.14 * vnoise(p * 4.31 + vec3(23.7));
  return s;
}
// Planckian-locus approximation (Tanner-Helland style), T in Kelvin.
vec3 blackbody(float kelvin) {
  float t = clamp(kelvin, 1000.0, 40000.0) * 0.01;
  vec3 c;
  if (t <= 66.0) {
    c.r = 1.0;
    c.g = clamp((99.4708025861 * log(t) - 161.1195681661) / 255.0, 0.0, 1.0);
    if (t <= 19.0) {
      c.b = 0.0;
    } else {
      c.b = clamp((138.5177312231 * log(t - 10.0) - 305.0447927307) / 255.0, 0.0, 1.0);
    }
  } else {
    c.r = clamp(329.698727446 * pow(t - 60.0, -0.1332047592) / 255.0, 0.0, 1.0);
    c.g = clamp(288.1221695283 * pow(t - 60.0, -0.0755148492) / 255.0, 0.0, 1.0);
    c.b = 1.0;
  }
  return c;
}
`;

// ═══════════════════════════════════════════════════════════════════════════
//  PASS 1 — raymarched black hole (fullscreen triangle)
// ═══════════════════════════════════════════════════════════════════════════

export const RAYMARCH_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

in vec2 aPos;

void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const RAYMARCH_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

uniform vec2  uRes;
uniform vec3  uCamPos;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform vec3  uCamFwd;
uniform float uFocal;
uniform float uTime;        // simulation clock (disk swirl, jets, noise drift)
uniform float uSpin;        // 0 .. 0.998
uniform float uLens;         // lensing intensity
uniform float uDiskTemp;     // 0 .. 1
uniform float uDoppler;      // 0 | 1
uniform float uJets;         // 0 | 1
uniform float uJetSurge;     // 0 .. ~1.5
uniform float uSurgePhase;   // 0 .. 1 (traveling knot)
uniform float uDiskBoost;    // 1 .. ~4
uniform int   uPalette;      // 0 gold | 1 quasar | 2 crimson
uniform float uDiskIn;       // ISCO (spin dependent)
uniform float uDiskOut;
uniform float uExposure;

out vec4 outColor;

const float RS = 1.0;          // event-horizon radius (units of rs)
const float PHOTON_R = 1.5;     // photon sphere
const float BH_M = 0.5;          // mass in rs = 1 units
const int   MAX_STEPS = 288;

${NOISE_CHUNK}

// ── disk geometry helpers ─────────────────────────────────────────────────
float diskThickness(float rr) {
  return 0.045 + 0.10 * smoothstep(uDiskIn, uDiskOut, rr);
}

void paletteParams(out float tC, out vec3 tint) {
  float tMin, tMax;
  if (uPalette == 0)      { tMin = 2600.0; tMax = 8200.0;  tint = vec3(1.00, 0.84, 0.58); }
  else if (uPalette == 1) { tMin = 5600.0; tMax = 17000.0; tint = vec3(0.78, 0.89, 1.00); }
  else                    { tMin = 2200.0; tMax = 5600.0;  tint = vec3(1.00, 0.58, 0.52); }
  tC = mix(tMin, tMax, uDiskTemp);
}

// Volumetric emission of the accretion disk at sample point sp.
// rd = current ray direction (for the relativistic Doppler factor).
vec3 diskEmission(vec3 sp, vec3 rd, float rr, out float tauInc) {
  float h = diskThickness(rr);
  float vert = exp(-pow(sp.y / h, 2.0) * 1.5);
  if (vert < 0.02) { tauInc = 0.0; return vec3(0.0); }

  // Keplerian co-rotating sampling frame (differential shear)
  float omega = sqrt(BH_M / (rr * rr * rr + 1e-4));
  float ang = omega * uTime * 2.2;
  float ca = cos(ang), sa = sin(ang);
  vec2 q = vec2(ca * sp.x - sa * sp.z, sa * sp.x + ca * sp.z);
  vec3 np = vec3(q.x * 1.35, sp.y * 2.2, q.y * 1.35);
  float n = smoothstep(0.22, 0.78, fbm2(np * 2.1 + vec3(0.0, 0.0, uTime * 0.05)));

  // magneto-rotational spiral shear bands / plasma filaments
  float phi = atan(sp.z, sp.x);
  float spiral = 0.5 + 0.5 * sin(phi * 4.0 + log(rr + 0.35) * 7.0 - uTime * 0.45 + n * 5.5);
  float radial = smoothstep(uDiskIn * 0.9, uDiskIn * 1.45, rr)
               * (1.0 - smoothstep(uDiskOut * 0.5, uDiskOut, rr));
  float dens = vert * (0.30 + 0.70 * n) * (0.45 + 0.55 * spiral) * radial;
  if (dens < 0.004) { tauInc = 0.0; return vec3(0.0); }

  // thin-disk temperature profile
  float tC; vec3 tint;
  paletteParams(tC, tint);
  float T = tC * pow(uDiskIn / max(rr, uDiskIn * 0.999), 0.75);

  // relativistic Doppler beaming + gravitational redshift
  float vK = sqrt(BH_M / rr);
  vec3 vDir = normalize(cross(vec3(0.0, 1.0, 0.0), sp) + vec3(1e-5, 0.0, 0.0));
  vec3 beta = vDir * min(vK, 0.85);
  float b2 = dot(beta, beta);
  float delta = sqrt(max(1.0 - b2, 0.05)) / (1.0 + dot(beta, rd));
  float gDop = mix(1.0, delta, uDoppler);
  float gGrav = sqrt(max(0.06, 1.0 - RS / rr));
  float g = gDop * gGrav;

  vec3 col = blackbody(T * g) * mix(vec3(1.0), tint, 0.42);
  float beam = pow(clamp(g, 0.35, 1.90), 3.0);
  tauInc = dens * 4.0;
  return col * dens * beam * uDiskBoost * 2.4;
}

// ── collimated polar jets with helical magnetic plasma ────────────────────
vec3 jetEmission(vec3 p, out float tauInc) {
  tauInc = 0.0;
  float ax = abs(p.y);
  if (ax < 0.55) return vec3(0.0);
  float rad = length(p.xz);
  float coneR = 0.09 + 0.052 * ax;
  float x = rad / coneR;
  if (x > 2.2) return vec3(0.0);
  float sheath = exp(-x * x);
  float core = exp(-x * x * 3.2);
  float phi = atan(p.z, p.x);
  float sgn = p.y >= 0.0 ? 1.0 : -1.0;
  float helix = 0.65 + 0.35 * sin(phi * 2.0 + sgn * ax * 3.2 - uTime * 2.2);
  float turb = 0.55 + 0.45 * fbm2(vec3(p.xz * 2.0, ax * 1.4 - uTime * 1.0));
  float base = exp(-pow((ax - 1.1) / 1.6, 2.0));
  float knot = uJetSurge * exp(-pow((ax - mix(1.5, 13.0, uSurgePhase)) / 1.7, 2.0)) * 2.2;
  float densJ = sheath * helix * turb * (0.5 + 0.5 * base + knot);
  float fade = exp(-ax * 0.055);
  float bright = uJets * (0.42 + 1.6 * uJetSurge);
  vec3 jcol = mix(vec3(0.42, 0.62, 1.0), vec3(0.72, 0.50, 1.0), clamp(x, 0.0, 1.0));
  jcol = mix(jcol, vec3(0.90, 0.95, 1.0), core * 0.6);
  tauInc = densJ * 0.5;
  return jcol * densJ * fade * bright;
}

// ── deep-space background: Milky Way band + pinpoint starfield ────────────
vec3 starLayer(vec3 dir, float scale, float thresh, float bright) {
  vec3 p = dir * scale;
  vec3 c = floor(p);
  vec3 f = fract(p);
  vec3 h = hash33(c + 7.31);
  vec3 col = vec3(0.0);
  if (h.x > thresh) {
    vec3 sp = 0.5 + (h.yzx - 0.5) * 0.66;
    float d = length(f - sp);
    float sz = mix(0.030, 0.085, h.z);
    float star = exp(-pow(d / sz, 2.0) * 2.6);
    float temp = mix(2900.0, 13000.0, h.y * h.y);
    float amp = bright * mix(0.35, 1.5, fract(h.z * 13.7));
    col = blackbody(temp) * star * amp;
  }
  return col;
}

vec3 background(vec3 dir) {
  vec3 col = vec3(0.006, 0.008, 0.016);
  vec3 galN = normalize(vec3(0.42, 0.78, 0.46));
  float bd = dot(dir, galN);
  float band = exp(-bd * bd * 4.0);
  vec3 wp = dir * 3.1;
  float warp = fbm3(wp * 1.7 + 4.7);
  float w = fbm3(wp + warp * 1.35);
  float neb = band * (0.30 + 0.70 * w);
  vec3 nebCol = mix(vec3(0.075, 0.100, 0.250), vec3(0.240, 0.140, 0.340), w);
  nebCol = mix(nebCol, vec3(0.085, 0.220, 0.290), smoothstep(0.55, 0.95, w));
  nebCol = mix(nebCol, vec3(0.340, 0.220, 0.150), smoothstep(0.72, 1.0, w) * band * 0.7);
  col += nebCol * neb * 1.30;
  float dust = fbm3(dir * 6.3 + 11.2);
  col *= 1.0 - 0.55 * band * smoothstep(0.42, 0.78, dust);
  col += starLayer(dir, 48.0, 0.9850, 1.35);
  col += starLayer(dir, 118.0, 0.9790, 0.95);
  col += starLayer(dir, 118.0 * 2.6, 0.9820, 0.65);
  return col;
}

vec3 tonemap(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 rd = normalize(uv.x * uCamRight + uv.y * uCamUp + uFocal * uCamFwd);
  vec3 ro = uCamPos;

  vec3 pos = ro;
  vec3 dir = rd;
  vec3 hv = cross(ro, rd);
  float h2 = dot(hv, hv);

  float rMin = 1e9;
  float tau = 0.0;
  vec3 accum = vec3(0.0);
  bool captured = false;

  for (int i = 0; i < MAX_STEPS; i++) {
    float r = length(pos);
    rMin = min(rMin, r);
    if (r < RS) { captured = true; break; }
    if (r > 60.0 && dot(pos, dir) > 0.0) break;

    // adaptive step: fine near the hole, coarse in deep space
    float dt = clamp(0.014 + (r - RS) * (r - RS) * 0.005, 0.014, 0.5);

    // null-geodesic deflection:  F = -3 M h² / r⁴  (rs = 1 ⇒ -1.5 h² p / r⁵)
    float r5 = r * r * r * r * r;
    vec3 acc = (-1.5 * uLens * h2 / r5) * pos;
    // frame-dragging swirl (spin)
    vec3 swirl = (uSpin * 0.22 / (r * r * r)) * cross(vec3(0.0, 1.0, 0.0), pos);
    vec3 newDir = normalize(dir + (acc + swirl) * dt);
    vec3 p1 = pos + newDir * dt;

    // ── accretion disk: sub-step sampling whenever the segment touches slab ──
    float rr0 = length(pos.xz);
    float rr1 = length(p1.xz);
    float h0 = diskThickness(rr0);
    float h1 = diskThickness(rr1);
    bool touch0 = rr0 > uDiskIn * 0.85 && rr0 < uDiskOut && abs(pos.y) < h0 * 1.6;
    bool touch1 = rr1 > uDiskIn * 0.85 && rr1 < uDiskOut && abs(p1.y) < h1 * 1.6;
    bool crossPlane = pos.y * p1.y <= 0.0 && pos.y != p1.y;
    if (touch0 || touch1 || crossPlane) {
      float sdt = dt * 0.25;
      vec3 sp = pos;
      for (int k = 0; k < 4; k++) {
        sp += newDir * sdt;
        float rr = length(sp.xz);
        if (rr > uDiskIn * 0.88 && rr < uDiskOut) {
          float h = diskThickness(rr);
          if (abs(sp.y) < h * 1.6) {
            float tauInc;
            vec3 em = diskEmission(sp, newDir, rr, tauInc);
            accum += em * sdt;
            tau += tauInc * sdt;
          }
        }
      }
    }

    // ── polar jets ──
    if (uJets > 0.01) {
      float tauJ;
      vec3 ej = jetEmission(pos, tauJ);
      accum += ej * dt;
      tau += tauJ * dt;
    }

    pos = p1;
    dir = newDir;
    if (tau > 7.0) break;
  }

  vec3 col = accum;
  if (!captured) {
    col += background(dir) * exp(-tau);
  }

  // ── razor-sharp photon ring + secondary lensed echo ──
  float ring = exp(-pow((rMin - PHOTON_R) / 0.045, 2.0));
  float ring2 = exp(-pow((rMin - 1.34) / 0.05, 2.0)) * 0.35;
  float tC; vec3 tint;
  paletteParams(tC, tint);
  vec3 ringCol = mix(vec3(1.0, 0.92, 0.78), tint, 0.35);
  col += ringCol * (ring * 2.1 + ring2 * 0.8) * (0.75 + 0.25 * uDiskBoost);

  col *= uExposure;
  col = tonemap(col);
  col = pow(col, vec3(1.0 / 2.2));

  // gentle cinematic vignette
  vec2 vuv = gl_FragCoord.xy / uRes - 0.5;
  float vig = 1.0 - 0.55 * pow(dot(vuv, vuv) * 1.35, 1.6);
  col *= clamp(vig, 0.0, 1.0);

  outColor = vec4(col, 1.0);
}
`;

// ═══════════════════════════════════════════════════════════════════════════
//  PASS 2 — particles (stars, tidal debris, flashes): lensed point sprites
// ═══════════════════════════════════════════════════════════════════════════

export const POINT_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

in vec3 aPos;
in vec3 aColor;
in float aSize;
in float aAlpha;
in float aKind;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uLens;
uniform float uPointScale;

out vec3 vColor;
out float vAlpha;
out float vKind;

${LENS_CHUNK}

void main() {
  float hide, magnif;
  vec3 P2 = lensProject(aPos, uCamPos, uLens, hide, magnif);
  vec4 clip = uViewProj * vec4(P2, 1.0);
  gl_Position = clip;
  float ps = aSize * uPointScale / max(clip.w, 0.05);
  gl_PointSize = clamp(ps, 1.0, 380.0);
  vColor = aColor * (1.0 + magnif);
  vAlpha = aAlpha * (1.0 - hide);
  vKind = aKind;
}
`;

export const POINT_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

in vec3 vColor;
in float vAlpha;
in float vKind;
out vec4 outColor;

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(uv, uv);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  vec3 col;
  if (vKind > 1.5) {
    // horizon-crossing flash: violent white-blue flare
    float core = exp(-r2 * 6.0);
    col = (vColor * 1.4 + vec3(0.9, 0.95, 1.0)) * core * 2.4;
  } else if (vKind > 0.5) {
    // star: hot core, halo, corona ring
    float core = exp(-r2 * 16.0);
    float halo = exp(-r2 * 3.6) * 0.55;
    float corona = exp(-pow((r - 0.62) * 5.5, 2.0)) * 0.30;
    col = vColor * (halo + corona) + (vColor * 0.6 + vec3(0.55)) * core * 1.9;
  } else {
    // plasma debris: soft incandescent glow
    float core = exp(-r2 * 10.0);
    float halo = exp(-r2 * 3.2) * 0.60;
    col = vColor * (halo + core * 1.35);
  }
  outColor = vec4(col * vAlpha, 1.0);
}
`;

// ═══════════════════════════════════════════════════════════════════════════
//  PASS 3 — lines (spacetime fabric grid + slingshot preview arc)
// ═══════════════════════════════════════════════════════════════════════════

export const LINE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

in vec3 aPos;
in vec4 aColor;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uLens;
uniform float uTime;
uniform float uWellAmp;      // gravity-well depth (0 for the preview arc)
uniform float uGridAlpha;    // global grid opacity
uniform float uGridMode;     // 1 = fabric grid, 0 = preview arc
uniform int uRipCount;
uniform vec4 uRipA[8];       // xyz = origin, w = start time (sim clock)
uniform vec4 uRipB[8];       // x amp, y speed, z wavelength, w decay

out vec4 vColor;

${LENS_CHUNK}

void main() {
  vec3 P = aPos;
  float r = length(P.xz);

  // ── gravity-well funnel ──
  float wellShape = pow(2.2 / (r + 2.2), 1.25);
  P.y -= uWellAmp * wellShape;

  // ── expanding gravitational-wave rings ──
  for (int i = 0; i < 8; i++) {
    if (i >= uRipCount) break;
    float age = uTime - uRipA[i].w;
    if (age <= 0.0) continue;
    vec3 org = uRipA[i].xyz;
    float amp = uRipB[i].x;
    float speed = uRipB[i].y;
    float lambda = uRipB[i].z;
    float decay = uRipB[i].w;
    float d = distance(P.xz, org.xz);
    float x = d - speed * age;
    float env = exp(-x * x * 0.5) * exp(-age * decay) * exp(-d * 0.055) * amp;
    P.y += env * sin(x * 6.2831853 / lambda);
  }

  float holeFade = smoothstep(0.85, 1.9, r);
  float edgeFade = uGridMode > 0.5 ? (1.0 - smoothstep(11.0, 18.5, r)) : 1.0;

  float hide, magnif;
  vec3 P2 = lensProject(P, uCamPos, uLens, hide, magnif);
  gl_Position = uViewProj * vec4(P2, 1.0);

  vec3 gcol = aColor.rgb * (1.0 + magnif * 0.9);
  float ga = aColor.a * uGridAlpha * holeFade * edgeFade * (1.0 - hide);
  vColor = vec4(gcol, ga);
}
`;

export const LINE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;

in vec4 vColor;
out vec4 outColor;

void main() {
  outColor = vec4(vColor.rgb * vColor.a, 1.0);
}
`;